"""Passwordless member access via Onfon. Staff and existing Clerk identities stay separate."""
import hashlib
import hmac
import os
import secrets
from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field

import sms
import subscriber_sms
from clerk_auth import allowed_origins, phone_cookie
from core import ENV, IN_ENV, db, hit, new_id, notify, now, now_iso, rate_limit
from welcome import WELCOME_TITLE, welcome_text

router = APIRouter(prefix="/api/phone")
SESSION_SECONDS = 12 * 3600


def enabled():
    return sms.configured() and len(os.getenv("ONFON_OTP_SECRET", "").strip()) >= 32


def trusted(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    if request.headers.get("origin") not in allowed_origins():
        raise HTTPException(403, "Untrusted origin")


class Number(BaseModel):
    model_config = ConfigDict(extra="forbid")
    phone: str = Field(min_length=8, max_length=32)


class Attempt(Number):
    challenge: str = Field(pattern=r"^[0-9a-f]{32}$")
    code: str = Field(pattern=r"^[0-9]{6}$")
    embedded: bool = False


def session_cookie(response: Response, name: str, token: str, *, embedded: bool = False):
    # Only a loopback preview inside another site needs a partitioned cookie.
    # Keep the production and standalone site cookies first-party only.
    partition = embedded and name == "oa_phone_dev"
    response.set_cookie(name, token, max_age=SESSION_SECONDS if token else 0,
                        httponly=True, secure=partition or name.startswith("__Host-"),
                        samesite="none" if partition else "strict", path="/")
    if partition:
        # Python before 3.14 cannot serialize Partitioned via SimpleCookie.
        key, value = response.raw_headers[-1]
        response.raw_headers[-1] = (key, value + b"; Partitioned")


def checked_phone(body: Number) -> str:
    if not enabled():
        raise HTTPException(503, "SMS verification is temporarily unavailable. Please try again later.")
    number = sms.destination(body.phone)
    if not number:
        raise HTTPException(422, "Use a supported mobile number with its country code.")
    return number


def digest(value: str) -> str:
    return hmac.digest(os.environ["ONFON_OTP_SECRET"].strip().encode(), value.encode(), "sha256").hex()


def session_id(token: str) -> str:
    return f"phone-session:{ENV}:" + hashlib.sha256(token.encode()).hexdigest()


async def session_member(token: str) -> dict:
    session = await db.leases.find_one({"_id": session_id(token), "expires": {"$gt": now()}})
    if not session or not enabled():
        raise HTTPException(401, "Please sign in again.")
    user = await db.users.find_one({"user_id": session["user_id"], "env": ENV, "auth_provider": "onfon",
                                    "role": "member", "disabled": {"$ne": True}}, {"_id": 0})
    if not user:
        raise HTTPException(403, "Account unavailable")
    return user


@router.post("/send", dependencies=[Depends(trusted), Depends(rate_limit("phone-send", 6, 600))])
async def send(body: Number):
    phone = checked_phone(body)
    key = f"phone-code:{ENV}:" + digest(phone)
    if not await hit(key, 5, 3600):
        raise HTTPException(429, "Too many codes requested. Try again later.")
    challenge = new_id()
    code = f"{secrets.randbelow(1_000_000):06d}"
    async with db.transaction() as conn:
        await db.lock(conn, key)
        if await db.leases.find_one({"_id": key, "retry": {"$gt": now()}}):
            raise HTTPException(429, "Wait a minute before requesting another code.")
        if not await hit("phone-sms-budget:" + ENV, 100, 3600):
            raise HTTPException(429, "SMS is temporarily unavailable. Try again later.")
        await db.leases.update_one({"_id": key}, {"$set": {
            "challenge": challenge, "proof": digest(challenge + ":" + code), "attempts": 0,
            "retry": now() + timedelta(seconds=60), "expires": now() + timedelta(minutes=5),
        }}, upsert=True)
    status = await sms.send_sms("login:" + challenge, phone,
                                f"Odds Arena verification code: {code}. Expires in 5 minutes. Do not share it.")
    if status != "sent":
        await db.leases.delete_one({"_id": key, "challenge": challenge})
        raise HTTPException(503, "Couldn’t confirm the SMS request. Please try again later.")
    return {"challenge": challenge}


async def consume(body: Attempt, phone: str):
    key = f"phone-code:{ENV}:" + digest(phone)
    # Failed attempts must commit even though the HTTP response is an error.
    async with db.transaction() as conn:
        await db.lock(conn, key)
        entry = await db.leases.find_one_and_update(
            {"_id": key, "challenge": body.challenge, "expires": {"$gt": now()}, "attempts": {"$lt": 5}},
            {"$inc": {"attempts": 1}})
        if entry and hmac.compare_digest(entry["proof"], digest(body.challenge + ":" + body.code)):
            await db.leases.delete_one({"_id": key})
            return
    raise HTTPException(400, "Invalid or expired code. Check your code or request another.")


@router.post("/verify", dependencies=[Depends(trusted), Depends(rate_limit("phone-verify", 25, 600))])
async def verify(body: Attempt, request: Request, response: Response, background: BackgroundTasks):
    phone = checked_phone(body)
    await consume(body, phone)
    token = secrets.token_urlsafe(32)
    async with db.transaction() as conn:
        await db.lock(conn, "member-phone:" + digest(phone))
        # Never attach a new phone session to an existing Clerk or staff account.
        users = await db.users.find({"phone": phone, **IN_ENV}).to_list(2)
        created = not users
        if users:
            member = users[0]
            if (len(users) != 1 or member.get("auth_provider") != "onfon" or member.get("role") != "member"
                    or member.get("disabled") or member.get("env") != ENV):
                raise HTTPException(409, "Use the original sign-in method for this account or contact support.")
            uid = member["user_id"]
            await db.users.update_one({"user_id": uid}, {"$set": {"last_seen": now_iso(), "profile_at": now_iso()}})
        else:
            uid = "sms_" + new_id()
            await db.users.insert_one({"user_id": uid, "phone": phone, "auth_provider": "onfon",
                                       "role": "member", "env": ENV, "profile_at": now_iso(), "welcome_due": now_iso(),
                                       "created_at": now_iso(), "last_seen": now_iso()})
            await notify(uid, WELCOME_TITLE, await welcome_text())
        old = request.cookies.get(phone_cookie(request))
        if old:
            await db.leases.delete_one({"_id": session_id(old)})
        await db.leases.insert_one({"_id": session_id(token), "user_id": uid,
                                    "expires": now() + timedelta(seconds=SESSION_SECONDS)})
    session_cookie(response, phone_cookie(request), token, embedded=body.embedded)
    if created and subscriber_sms.enabled():
        # The account and session have committed. SMS delivery must not delay sign-in.
        background.add_task(subscriber_sms.welcome_after_signup, uid)
    return {"created": created, "user_id": uid}


@router.post("/logout", dependencies=[Depends(trusted)])
async def logout(request: Request, response: Response):
    name = phone_cookie(request)
    token = request.cookies.get(name)
    if token:
        await db.leases.delete_one({"_id": session_id(token)})
    session_cookie(response, name, "")
    if name == "oa_phone_dev":
        session_cookie(response, name, "", embedded=True)
    return {"ok": True}
