import base64
import os
import re
from datetime import datetime, timedelta

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, field_validator

from core import current_member, db, get_settings, hit, client_ip, new_id, notify, now, now_iso, rate_limit

from sms import receipt_sms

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
        await db.api_calls.insert_one({"provider": "payhero", "endpoint": path, "status": 0, "ok": False, "at": now_iso()})
        raise HTTPException(502, "Payment provider unreachable, please try again")
    await db.api_calls.insert_one({"provider": "payhero", "endpoint": path, "status": r.status_code, "ok": r.is_success, "at": now_iso()})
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


async def activate(payment: dict, actor: str = "payment") -> dict | None:
    """Idempotently turn a verified payment into subscription time (renewals extend the current expiry)."""
    p = await db.payments.find_one_and_update({"id": payment["id"], "activated": {"$ne": True}, "status": "success"},
                                              {"$set": {"activated": True}})
    if not p:
        return None
    pkg = await db.packages.find_one({"id": p["package_id"]}, {"_id": 0})
    latest = await db.subscriptions.find_one({"user_id": p["user_id"], "package_id": pkg["id"], "expires_at": {"$gt": now_iso()},
                                              "revoked": {"$ne": True}}, sort=[("expires_at", -1)])
    start = datetime.fromisoformat(latest["expires_at"]) if latest else now()
    sub = {"id": new_id(), "user_id": p["user_id"], "package_id": pkg["id"], "package": pkg["name"], "sports": pkg["sports"],
           "starts_at": start.isoformat(), "expires_at": (start + timedelta(days=int(pkg["days"]))).isoformat(),
           "payment_id": p["id"], "source": actor, "created_at": now_iso()}
    await db.subscriptions.insert_one(dict(sub))
    await notify(p["user_id"], "Premium activated", f"{pkg['name']} is active until {sub['expires_at'][:16].replace('T', ' ')} UTC.")
    await receipt_sms(p, sub)
    return sub


async def _mark(payment: dict, status: dict):
    st = (status.get("status") or "").upper()
    if st == "SUCCESS":
        if int(float(status.get("amount") or 0)) < int(payment["amount"]):
            await db.payments.update_one({"id": payment["id"]}, {"$set": {"status": "failed", "failure": "Amount mismatch"}})
            return
        code = status.get("provider_reference") or status.get("third_party_reference")
        await db.payments.update_one({"id": payment["id"], "status": {"$ne": "success"}},
                                     {"$set": {"status": "success", "mpesa_code": code, "verified_at": now_iso()}})
        await activate({**payment, "status": "success"})
    elif st == "FAILED":
        await db.payments.update_one({"id": payment["id"], "status": "queued"}, {"$set": {"status": "failed", "failure": "Cancelled or failed"}})


class StkIn(BaseModel):
    package_id: str
    phone: str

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
    if not pkg or int(pkg["price"]) <= 0:
        raise HTTPException(400, "Unknown package")
    return pkg


@router.get("/payments/methods")
async def methods():
    """Payment options for the checkout: STK push plus the account's channel details for manual payment."""
    out = {"stk": False, "manual": None}
    try:
        cid = await channel_id()
        body = await payhero("GET", "/api/v2/payment_channels", params={"is_active": "true"})
    except HTTPException:
        return out
    out["stk"] = True
    for ch in body.get("payment_channels") or []:
        if int(ch.get("id", 0)) == cid:
            out["manual"] = {"type": ch.get("channel_type"), "short_code": ch.get("short_code"),
                             "account_number": ch.get("account_number"), "name": ch.get("description")}
    return out


@router.post("/payments/stk", dependencies=[Depends(rate_limit("stk", 4, 60))])
async def stk(body: StkIn, request: Request, member: dict = Depends(current_member)):
    pkg = await _package(body.package_id)
    if not hit(f"stk-phone:{body.phone}", 5, 3600):
        raise HTTPException(429, "Too many payment attempts for this number. Try again later.")
    pid = new_id()
    host = request.headers.get("x-forwarded-host") or request.headers.get("host")
    pay = {"id": pid, "user_id": member["user_id"], "phone": body.phone, "package_id": pkg["id"], "package": pkg["name"],
           "amount": int(pkg["price"]), "method": "stk", "status": "queued", "created_at": now_iso(), "ip": client_ip(request)}
    await db.payments.insert_one(dict(pay))
    try:
        res = await payhero("POST", "/api/v2/payments", json={
            "amount": int(pkg["price"]), "phone_number": body.phone, "channel_id": await channel_id(), "provider": "m-pesa",
            "external_reference": pid, "customer_name": member.get("name") or "Odds Arena member",
            "callback_url": f"https://{host}/api/pay/payhero/{os.environ['CALLBACK_SECRET']}"})
    except HTTPException:
        await db.payments.update_one({"id": pid}, {"$set": {"status": "failed", "failure": "Could not start"}})
        raise
    await db.payments.update_one({"id": pid}, {"$set": {"reference": res.get("reference"), "checkout_request_id": res.get("CheckoutRequestID")}})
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
    if int(float(status.get("amount") or 0)) < int(pkg["price"]):
        raise HTTPException(400, f"Amount paid is less than KSh {pkg['price']}")
    pay = {"id": new_id(), "user_id": member["user_id"], "phone": status.get("phone_number"), "package_id": pkg["id"],
           "package": pkg["name"], "amount": int(pkg["price"]), "paid_amount": status.get("amount"), "method": "manual_code",
           "status": "success", "mpesa_code": body.code, "reference": status.get("reference"), "created_at": now_iso(),
           "verified_at": now_iso()}
    try:
        await db.payments.insert_one(dict(pay))
    except Exception:
        raise HTTPException(409, "This M-Pesa code has already been used")
    sub = await activate(pay)
    return {"status": "success", "subscription": sub and {k: sub[k] for k in ("package", "expires_at")}}


@router.get("/payments/{pid}")
async def payment_status(pid: str, member: dict = Depends(current_member)):
    p = await db.payments.find_one({"id": pid, "user_id": member["user_id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    age = (now() - datetime.fromisoformat(p["created_at"])).total_seconds()
    if p["status"] == "queued" and p.get("reference") and age > 15:
        try:
            await _mark(p, await payhero("GET", "/api/v2/transaction-status", params={"reference": p["reference"]}))
        except HTTPException:
            pass
        p = await db.payments.find_one({"id": pid}, {"_id": 0})
    if p["status"] == "queued" and age > 600:
        await db.payments.update_one({"id": pid, "status": "queued"}, {"$set": {"status": "failed", "failure": "Timed out"}})
        p["status"] = "failed"
    return {k: p.get(k) for k in ("id", "status", "package", "amount", "mpesa_code", "failure", "created_at")}


@router.post("/pay/payhero/{secret}")
async def callback(secret: str, request: Request):
    if secret != os.environ["CALLBACK_SECRET"]:
        raise HTTPException(404)
    body = await request.json()
    resp = body.get("response") or {}
    ref = resp.get("User_Reference") or resp.get("ExternalReference")
    pay = await db.payments.find_one({"id": ref}, {"_id": 0}) if ref else None
    await db.webhook_events.insert_one({"provider": "payhero", "payment_id": ref, "status": body.get("status"), "at": now_iso()})
    if not pay or pay["status"] != "queued":
        return {"received": True}
    lookup = pay.get("reference")
    if not lookup:
        await _mark(pay, {"status": "FAILED"})
        return {"received": True}
    try:
        await _mark(pay, await payhero("GET", "/api/v2/transaction-status", params={"reference": lookup}))
    except HTTPException:
        pass
    return {"received": True}


async def reconcile_queued():
    """Background check for payments whose callback never arrived."""
    cutoff = (now() - timedelta(seconds=30)).isoformat()
    for p in await db.payments.find({"status": "queued", "created_at": {"$lt": cutoff}, "reference": {"$ne": None}}, {"_id": 0}).to_list(50):
        try:
            await _mark(p, await payhero("GET", "/api/v2/transaction-status", params={"reference": p["reference"]}))
        except HTTPException:
            continue
