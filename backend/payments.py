import base64
import hmac
from decimal import Decimal, InvalidOperation
from database import DuplicateKeyError
from fulfillment import activate, snapshot, deliver_receipts
from clerk_auth import public_origin
import os
import re
from datetime import datetime, timedelta

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from core import current_member, db, get_settings, hit, client_ip, new_id, now, now_iso, rate_limit



PAYHERO = "https://backend.payhero.co.ke"
router = APIRouter(prefix="/api")


def normalize_phone(value: str) -> str:
    digits = re.sub(r"\D", "", value or "")
    if digits.startswith("254"):
        digits = "0" + digits[3:]
    if not re.fullmatch(r"0[17]\d{8}", digits):
        raise ValueError("Use a Kenyan number such as 0712345678")
    return digits


def _auth() -> str:
    """PayHero Basic auth: a clean username/password pair, or the Basic token (also found inside pasted dashboard text)."""
    user, pwd = (os.environ.get(k, "").strip() for k in ("PAYHERO_API_USERNAME", "PAYHERO_API_PASSWORD"))
    if user and pwd and not re.search(r"\s", user + pwd):
        return "Basic " + base64.b64encode(f"{user}:{pwd}".encode()).decode()
    for key in ("PAYHERO_BASIC_TOKEN", "PAYHERO_API_PASSWORD", "PAYHERO_API_USERNAME"):
        words = [w.strip(".,:;\"'") for w in os.environ.get(key, "").split()]
        tokens = [w for w in words if len(w) > 40 and re.fullmatch(r"[A-Za-z0-9+/]+=*", w)]
        if tokens:
            return f"Basic {max(tokens, key=len)}"
    raise HTTPException(503, "Payments are not configured yet")


async def payhero(method: str, path: str, **kw) -> dict:
    try:
        async with httpx.AsyncClient(base_url=PAYHERO, timeout=25) as c:
            r = await c.request(method, path, headers={"Authorization": _auth(), "Content-Type": "application/json"}, **kw)
    except httpx.HTTPError:
        await db.api_calls.insert_one({"provider": "payhero", "endpoint": path, "status": 0, "ok": False, "at": now()})
        raise HTTPException(502, "Payment provider unreachable, please try again")
    await db.api_calls.insert_one({"provider": "payhero", "endpoint": path, "status": r.status_code, "ok": r.is_success, "at": now()})
    try:
        body = r.json()
    except ValueError:
        body = {}
    if r.status_code in (401, 403):
        raise HTTPException(503, "Payment provider rejected our credentials")
    if r.is_error:
        raise HTTPException(404 if r.status_code == 404 else 502, body.get("error_message") or "Payment provider error")
    return body


async def channel_id() -> int:
    st = await get_settings()
    cid = st.get("payhero_channel_id") or os.environ.get("PAYHERO_CHANNEL_ID")
    if not cid:
        raise HTTPException(503, "Payments are not configured yet")
    return int(cid)


def verified_code(status, price, phone, channel, order=None):
    """Validate the authenticated status response, never the callback payload."""
    code = str(status.get("provider_reference") or status.get("third_party_reference") or "").upper()
    try:
        valid = (status.get("status", "").upper() == "SUCCESS"
                 and status.get("success") is not False
                 and str(status.get("provider", "")).lower() == "m-pesa"
                 and str(status.get("currency", "KES")).upper() == "KES"
                 and Decimal(str(status["amount"])) == Decimal(price)
                 and normalize_phone(status["phone_number"]) == normalize_phone(phone)
                 and str(status.get("channel_id", channel)) == str(channel)
                 and re.fullmatch(r"[A-Z0-9]{8,12}", code))
        if order:
            valid = valid and status.get("reference") == order["reference"] and (
                not status.get("external_reference") or str(status["external_reference"]) == order["id"])
        else:
            when = datetime.fromisoformat(status["transaction_date"])
            merchant = os.getenv("PAYHERO_MERCHANT")
            valid = valid and timedelta(minutes=-5) <= now() - when <= timedelta(hours=24) and (
                status.get("channel_id") is not None or (merchant and status.get("merchant") == merchant))
    except (KeyError, InvalidOperation, ValueError, TypeError):
        valid = False
    if not valid:
        raise HTTPException(409, "Payment details require review. Check the amount and verified phone.")
    return code


async def _mark(payment: dict, status: dict):
    st = (status.get("status") or "").upper()
    pid = payment["id"]
    if st == "SUCCESS":
        try:
            code = verified_code(status, payment["amount"], payment["phone"], payment.get("channel"), payment)
            await db.payments.update_one({"id": pid, "status": {"$ne": "success"}},
                {"$set": {"status": "success", "mpesa_code": code, "verified_at": now_iso(), "fulfillment": "pending"},
                 "$unset": {"failure": ""}})
        except (DuplicateKeyError, HTTPException):
            await db.payments.update_one({"id": pid, "status": {"$ne": "success"}},
                {"$set": {"status": "review", "failure": "Transaction needs verification"}})
            return
        await activate(payment)
    elif st == "FAILED":
        await db.payments.update_one({"id": pid, "status": {"$in": ["queued", "review"]}},
            {"$set": {"status": "failed", "failure": "Cancelled or failed"}, "$unset": {"open_checkout": ""}})


class StkIn(BaseModel):
    package_id: str
    phone: str
    checkout_id: str = Field(default_factory=new_id, pattern=r"^[a-f0-9-]{32,36}$")

    @field_validator("phone")
    @classmethod
    def _p(cls, v):
        return normalize_phone(v)


class CodeIn(BaseModel):
    package_id: str
    code: str

    @field_validator("code")
    @classmethod
    def _c(cls, v):
        v = v.strip().upper()
        if not re.fullmatch(r"[A-Z0-9]{8,12}", v):
            raise ValueError("Enter the M-Pesa code from your SMS, e.g. UL3PB4DAYY")
        return v


async def _package(pid: str) -> dict:
    pkg = await db.packages.find_one({"id": pid, "active": True}, {"_id": 0})
    if not pkg or int(pkg["price"]) <= 0 or pkg["days"] < 1 or not pkg["sports"]:
        raise HTTPException(400, "Unknown package")
    return pkg


@router.get("/payments/methods")
async def methods():
    """Payment options for the checkout: STK push plus the account's channel details for manual payment."""
    out: dict = {"stk": False, "manual": None}
    try:
        cid = await channel_id()
        cache_key = "channels:" + str(cid)
        cached = await db.api_cache.find_one({"key": cache_key, "expires": {"$gt": now()}})
        if cached:
            return cached["payload"]
        body = await payhero("GET", "/api/v2/payment_channels", params={"is_active": "true"})
    except HTTPException:
        return out

    for ch in body.get("payment_channels") or []:
        if int(ch.get("id", 0)) == cid:
            out["stk"] = True
            out["manual"] = {"type": ch.get("channel_type"), "short_code": ch.get("short_code"),
                             "account_number": ch.get("account_number"), "name": ch.get("description")}
    await db.api_cache.update_one({"key": cache_key}, {"$set": {"payload": out, "expires": now() + timedelta(minutes=5)}}, upsert=True)
    return out


@router.post("/payments/stk", dependencies=[Depends(rate_limit("stk", 4, 60))])
async def stk(body: StkIn, request: Request, member: dict = Depends(current_member)):
    pkg = await _package(body.package_id)
    if not await hit(f"stk-phone:{body.phone}", 5, 3600):
        raise HTTPException(429, "Too many payment attempts for this number. Try again later.")
    pid = new_id()
    origin = public_origin()
    cid = await channel_id()
    if not os.getenv("CALLBACK_SECRET"):
        raise HTTPException(503, "Payments unavailable")
    pay = {"id": pid, "user_id": member["user_id"], "phone": body.phone, "package_id": pkg["id"], "package": pkg["name"],
           "open_checkout": member["user_id"] + ":" + pkg["id"],
           "checkout_id": body.checkout_id, "plan": snapshot(pkg), "channel": cid,
           "amount": int(pkg["price"]), "method": "stk", "status": "queued", "created_at": now_iso(), "ip": client_ip(request)}
    try:
        await db.payments.insert_one(dict(pay))
    except DuplicateKeyError:
        old = await db.payments.find_one({"user_id": member["user_id"], "checkout_id": body.checkout_id})
        if not old:
            old = await db.payments.find_one({"open_checkout": pay["open_checkout"], "user_id": member["user_id"]})
        if not old or old["package_id"] != pkg["id"] or old["phone"] != body.phone:
            raise HTTPException(409, "Checkout does not match")
        return {"id": old["id"], "status": old["status"]}
    try:
        res = await payhero("POST", "/api/v2/payments", json={
            "amount": int(pkg["price"]), "phone_number": body.phone, "channel_id": cid, "provider": "m-pesa",
            "external_reference": pid, "customer_name": member.get("name") or "Odds Arena member",
            "callback_url": f"{origin}/api/pay/payhero/{os.environ['CALLBACK_SECRET']}"})
    except HTTPException as exc:
        # An ambiguous timeout must not initiate a second charge.
        if exc.status_code in (502, 504):
            await db.payments.update_one({"id": pid}, {"$set": {"status": "review", "failure": "Awaiting provider confirmation"}})
            return {"id": pid, "status": "review"}
        await db.payments.update_one({"id": pid}, {"$set": {"status": "failed", "failure": "Could not start"}, "$unset": {"open_checkout": ""}})
        raise
    await db.payments.update_one({"id": pid, "reference": None}, {"$set": {
        "reference": res.get("reference"), "checkout_request_id": res.get("CheckoutRequestID")}})
    return {"id": pid, "status": "queued"}


@router.post("/payments/verify-code", dependencies=[Depends(rate_limit("code", 5, 60))])
async def verify_code(body: CodeIn, member: dict = Depends(current_member)):
    pkg = await _package(body.package_id)
    if await db.payments.find_one({"mpesa_code": body.code}):
        raise HTTPException(409, "This M-Pesa code has already been used")
    try:
        status = await payhero("GET", "/api/v2/transaction-status", params={"reference": body.code})
    except HTTPException as e:
        if e.status_code == 404:
            raise HTTPException(404, "We could not find that payment. Check the code and try again.")
        raise
    if (status.get("status") or "").upper() != "SUCCESS":
        raise HTTPException(400, "That payment is not successful")
    cid = await channel_id()
    code = verified_code(status, pkg["price"], member.get("phone"), cid)
    original = await db.payments.find_one({"id": str(status.get("external_reference")), "method": "stk"})
    if original and code == body.code and original["user_id"] == member["user_id"] and original["package_id"] == pkg["id"]:
        if not status.get("reference") or (original.get("reference") and original["reference"] != status["reference"]):
            raise HTTPException(409, "Provider reference mismatch")
        original["reference"] = status["reference"]
        await db.payments.update_one({"id": original["id"], "reference": None}, {"$set": {"reference": original["reference"]}})
        await _mark(original, status)
        if await db.subscriptions.find_one({"payment_id": original["id"]}):
            return {"status": "success"}
        raise HTTPException(409, "Payment needs review")
    if code != body.code or status.get("CheckoutRequestID") or await db.payments.find_one(
            {"$or": [{"id": str(status.get("external_reference"))}, {"reference": str(status.get("reference"))}]}):
        raise HTTPException(409, "Use the original checkout for this payment")
    pay = {"plan": snapshot(pkg), "channel": cid, "fulfillment": "pending", "id": new_id(), "user_id": member["user_id"], "phone": status.get("phone_number"), "package_id": pkg["id"],
           "package": pkg["name"], "amount": int(pkg["price"]), "paid_amount": status.get("amount"), "method": "manual_code",
           "status": "success", "mpesa_code": body.code, "reference": status.get("reference"), "created_at": now_iso(),
           "verified_at": now_iso()}
    try:
        await db.payments.insert_one(dict(pay))
    except DuplicateKeyError:
        raise HTTPException(409, "This M-Pesa code has already been used")
    sub = await activate(pay)
    if not sub:
        raise HTTPException(409, "Payment received, access pending review")
    return {"status": "success", "subscription": sub and {k: sub[k] for k in ("package", "expires_at")}}


@router.get("/payments/{pid}")
async def payment_status(pid: str, member: dict = Depends(current_member)):
    p = await db.payments.find_one({"id": pid, "user_id": member["user_id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    age = (now() - datetime.fromisoformat(p["created_at"])).total_seconds()
    if p["status"] in ("queued", "review") and p.get("reference") and age > 15 and await hit(f"verify:{pid}", 6, 60):
        try:
            await _mark(p, await payhero("GET", "/api/v2/transaction-status", params={"reference": p["reference"]}))
        except HTTPException:
            pass
        p = await db.payments.find_one({"id": pid}, {"_id": 0}) or p
    if p.get("fulfillment") == "review":
        p["status"] = "review"
    if p["status"] == "success" and not p.get("activated"):
        if not await activate(p):
            p["status"] = "review"
    return {k: p.get(k) for k in ("id", "status", "package", "amount", "mpesa_code", "failure", "created_at")}


@router.post("/pay/payhero/{secret}")
async def callback(secret: str, request: Request):
    if not os.getenv("CALLBACK_SECRET") or not hmac.compare_digest(secret.encode(), os.environ["CALLBACK_SECRET"].encode()):
        raise HTTPException(404)
    body = await request.json()
    if not isinstance(body, dict) or not isinstance(body.get("response"), dict):
        raise HTTPException(400, "Invalid event")
    resp = body["response"]
    ref = resp.get("User_Reference") or resp.get("ExternalReference")
    if not isinstance(ref, str):
        raise HTTPException(400, "Invalid reference")
    pay = await db.payments.find_one({"id": ref}, {"_id": 0}) if ref else None
    await db.webhook_events.insert_one({"provider": "payhero", "payment_id": ref, "status": str(body.get("status"))[:40], "at": now()})
    if not pay or pay["status"] == "success":
        return {"received": True}
    lookup = pay.get("reference")
    if not lookup:
        await db.payments.update_one({"id": ref}, {"$set": {"callback_received": True}})
        return {"received": True}
    try:
        await _mark(pay, await payhero("GET", "/api/v2/transaction-status", params={"reference": lookup}))
    except HTTPException:
        pass
    return {"received": True}


async def reconcile_queued():
    """Background check for payments whose callback never arrived."""
    cutoff = (now() - timedelta(seconds=30)).isoformat()
    # Legacy success flags alone cannot prove a subscription was inserted.
    async with db.connection() as conn:
        legacy = await conn.fetch(f"""
            SELECT p.body->>'id' AS id FROM {db.payments.name} p
            WHERE p.body @> '{{"status":"success","activated":true}}' AND NOT p.body ? 'fulfillment'
            AND NOT EXISTS (SELECT 1 FROM {db.subscriptions.name} s
                            WHERE s.body->'payment_id' = p.body->'id') LIMIT 100
        """)
    for orphan in legacy:
        await db.payments.update_one({"id": orphan["id"]}, {"$set": {"fulfillment": "review"}})
    pending = {"$or": [{"status": "success", "activated": {"$ne": True}},
                        {"status": {"$in": ["queued", "review"]}, "created_at": {"$lt": cutoff}}]}
    for p in await db.payments.find(pending).sort("checked_at", 1).limit(100).to_list(100):
        await db.payments.update_one({"id": p["id"]}, {"$set": {"checked_at": now_iso()}})
        try:
            if p["status"] == "success":
                await activate(p)
            elif p.get("reference"):
                await _mark(p, await payhero("GET", "/api/v2/transaction-status", params={"reference": p["reference"]}))
            if p["created_at"] < (now() - timedelta(minutes=10)).isoformat():
                await db.payments.update_one({"id": p["id"], "status": "queued"}, {"$set": {"status": "review"}})
        except HTTPException:
            continue
    await deliver_receipts()
