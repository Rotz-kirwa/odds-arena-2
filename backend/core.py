import json
from contextlib import asynccontextmanager
import os
import time
import uuid
import hashlib
from datetime import datetime, timedelta, timezone

import requests
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, HTTPException, Request
from database import Database, DuplicateKeyError
from starlette.concurrency import run_in_threadpool

from admin_access import admin_accounts, verify_admin
from clerk_auth import phone_cookie, require_user

db = Database(os.environ["DATABASE_URL"], os.getenv("DATABASE_SCHEMA", "oddsarena"))

DEFAULT_ROLE = "member"
STAFF = ("admin",)
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}
SPORTS = ["football", "basketball", "jackpots"]


def now() -> datetime:
    return datetime.now(timezone.utc)


def now_iso() -> str:
    return now().isoformat()


def new_id() -> str:
    return uuid.uuid4().hex


# ---------- encryption of protected prediction content ----------
def _fernet() -> Fernet:
    return Fernet(os.environ["PREDICTION_ENC_KEY"].encode())


def seal(data: dict) -> str:
    return _fernet().encrypt(json.dumps(data).encode()).decode()


def unseal(token: str | None) -> dict:
    if not token:
        return {}
    try:
        return json.loads(_fernet().decrypt(token.encode()))
    except InvalidToken:
        return {}


# ---------- users / roles ----------
def _clerk_profile(user_id: str) -> dict:
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    u = r.json()
    emails = [e for e in u.get("email_addresses", []) if (e.get("verification") or {}).get("status") == "verified"]
    phones = [p for p in u.get("phone_numbers", []) if (p.get("verification") or {}).get("status") == "verified"]
    return {
        "email": emails[0]["email_address"].lower() if emails else None,
        "phone": phones[0]["phone_number"] if phones else None,
        "name": " ".join(x for x in [u.get("first_name"), u.get("last_name")] if x) or None,
    }


def deleted_member_key(uid: str) -> str:
    return f"deleted-member:{ENV}:{uid}"


async def current_member(user: dict = Depends(require_user)) -> dict:
    if "phone_session" in user:
        from phone_auth import session_member
        return await session_member(user["phone_session"])
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member and member.get("env") not in (ENV, None):
        raise HTTPException(403, "Account unavailable")
    if member and member.get("disabled"):
        raise HTTPException(403, "Account disabled")
    admin_email = admin_accounts().get(uid)
    if admin_email:
        await run_in_threadpool(verify_admin, user, admin_email)
        if not member or member.get("role") != "admin" or member.get("email") != admin_email:
            try:
                member = await db.users.find_one_and_update(
                    {"user_id": uid, **IN_ENV, "disabled": {"$ne": True}},
                    {"$setOnInsert": {"created_at": now_iso()},
                     "$set": {"env": ENV, "role": "admin", "email": admin_email, "profile_at": now_iso()}},
                    upsert=True, return_document=True, projection={"_id": 0})
            except DuplicateKeyError:
                raise HTTPException(403, "Account unavailable") from None
    elif member is None or not member.get("role"):
        # An existing Clerk session must not recreate a deleted app profile.
        if await db.meta.find_one({"key": deleted_member_key(uid)}):
            raise HTTPException(403, "Account unavailable")
        prof = await run_in_threadpool(_clerk_profile, uid)
        if member is None and not prof.get("phone"):
            raise HTTPException(409, "New members must verify a mobile number.")
        contact = {**{k: v for k, v in prof.items() if v}, "profile_at": now_iso()}
        try:
            async with db.transaction() as conn:
                await db.lock(conn, deleted_member_key(uid))
                if await db.meta.find_one({"key": deleted_member_key(uid)}):
                    raise HTTPException(403, "Account unavailable")
                result = await db.users.update_one(
                    {"user_id": uid, **IN_ENV, "role": {"$in": [None, ""]}},
                    {"$setOnInsert": {"created_at": now_iso(), "env": ENV, "welcome_due": now_iso()},
                     "$set": {"role": DEFAULT_ROLE, **contact}}, upsert=True)
                member = {k: v for k, v in result.after.items() if k != "_id"}
                if result.upserted_id:
                    from welcome import WELCOME_TITLE, welcome_text
                    await notify(uid, WELCOME_TITLE, await welcome_text())
        except DuplicateKeyError:
            member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if not member or member.get("env") not in (None, ENV):
        raise HTTPException(403, "Account unavailable")
    if member.get("disabled"):
        raise HTTPException(403, "Account disabled")
    if not admin_email and member.get("profile_at", "") < (now() - timedelta(hours=1)).isoformat():
        try:
            profile = await run_in_threadpool(_clerk_profile, uid)
            profile["profile_at"] = now_iso()
            await db.users.update_one({"user_id": uid}, {"$set": profile})
            member.update(profile)
        except (requests.RequestException, DuplicateKeyError):
            # Never use stale ownership data to approve a manual payment.
            member["phone"] = None
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    if not member.get("last_seen") or (now() - datetime.fromisoformat(member["last_seen"])).total_seconds() > 300:
        await db.users.update_one({"user_id": uid}, {"$set": {"last_seen": now_iso()}})
    # A stored role alone never confers access, including legacy editors and removed admins.
    return {**member, "env": ENV, "role": "admin" if admin_email else DEFAULT_ROLE}


@asynccontextmanager
async def staff_change(actor):
    """Serialize changes and revalidate the acting admin inside the lease."""
    token = new_id()
    key = f"staff:{ENV}"
    try:
        await db.leases.find_one_and_update({"_id": key, "expires": {"$lte": now()}},
            {"$set": {"token": token, "expires": now() + timedelta(minutes=2)}}, upsert=True)
    except DuplicateKeyError:
        raise HTTPException(409, "Another staff change is in progress")
    try:
        if not await db.users.find_one({"user_id": actor["user_id"], "role": "admin",
                                       "disabled": {"$ne": True}, **IN_ENV}):
            raise HTTPException(403, "Staff access changed")
        yield
    finally:
        await db.leases.delete_one({"_id": key, "token": token})


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(403, "Not allowed")
        return member
    return check


async def optional_member(request: Request) -> dict | None:
    auth = request.headers.get("authorization", "")
    if (not auth.lower().startswith("bearer ") and not request.cookies.get("__session")
            and not request.cookies.get(phone_cookie(request))):
        return None
    try:
        return await current_member(await run_in_threadpool(require_user, request))
    except HTTPException:
        return None


def active_filter():
    stamp = now_iso()
    return {"starts_at": {"$not": {"$gt": stamp}}, "expires_at": {"$gt": stamp}, "revoked": {"$ne": True}}


async def active_sports(member: dict | None) -> set:
    if not member:
        return set()
    if member["role"] in STAFF:
        return set(SPORTS)
    subs = await db.subscriptions.find({"user_id": member["user_id"], **active_filter()},
                                       {"_id": 0, "sports": 1}).to_list(None)
    return {s for sub in subs for s in sub.get("sports", [])}


# ---------- audit + notifications ----------
async def audit(actor: dict | None, action: str, target: str = "", details: dict | None = None):
    await db.audit_logs.insert_one({
        "id": new_id(), "actor_id": (actor or {}).get("user_id", "system"),
        "actor": (actor or {}).get("email") or (actor or {}).get("phone") or "system",
        "action": action, "target": target, "details": details or {}, "at": now_iso()})


async def notify(user_id: str, title: str, body: str):
    await db.notifications.insert_one({"id": new_id(), "user_id": user_id, "title": title, "body": body,
                                       "read": False, "created_at": now_iso()})


# ---------- settings ----------
FOOTBALL_MAX_DAYS = 30
DEFAULT_SETTINGS = {"free_daily_count": 0, "min_probability": 70, "payhero_channel_id": None,
                    "footystats_timezone": "Africa/Nairobi", "fetch_days_ahead": 3,
                    "football_days_ahead": FOOTBALL_MAX_DAYS, "auto_publish": True}


async def get_settings() -> dict:
    doc = await db.settings.find_one({"key": "general"}, {"_id": 0}) or {}
    s = {**DEFAULT_SETTINGS, **{k: v for k, v in doc.items() if k != "key"}}
    s["min_probability"] = max(70, int(s["min_probability"]))
    s["free_daily_count"] = 0  # Compatibility with older admin clients.
    return s


# ---------- rate limiting ----------



def client_ip(request: Request) -> str:
    return request.client.host if request.client else "?"


async def hit(key: str, limit: int, window: float) -> bool:
    bucket = int(time.time() // window)
    digest = hashlib.sha256(key.encode()).hexdigest()
    count = await db.increment_limit(f"{digest}:{bucket}", now() + timedelta(seconds=window * 2))
    return count <= limit


def rate_limit(bucket: str, limit: int, window: float = 60):
    async def dep(request: Request):
        if not await hit(f"{bucket}:{client_ip(request)}", limit, window):
            raise HTTPException(429, "Too many requests, please slow down")
    return dep
