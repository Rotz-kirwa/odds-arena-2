import base64
import hmac
from decimal import Decimal, InvalidOperation
from database import DuplicateKeyError
from fulfillment import activate, snapshot, deliver_receipts
from clerk_auth import public_origin
import os
import re
from datetime import datetime, timedelta
from urllib.parse import urlencode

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
    """Never use a lone password as an authorization token."""
    user, pwd = (os.environ.get(k, "").strip() for k in ("PAYHERO_API_USERNAME", "PAYHERO_API_PASSWORD"))
    if user and pwd and not re.search(r"\s", user + pwd):
        return "Basic " + base64.b64encode(f"{user}:{pwd}".encode()).decode()
    token = os.getenv("PAYHERO_BASIC_TOKEN", "").strip().removeprefix("Basic ").strip()
    if re.fullmatch(r"[A-Za-z0-9+/]+=*", token):
        return f"Basic {token}"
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
    if r.status_code == 404:
        raise HTTPException(404, "Payment not found")
    if r.status_code in (400, 422):
        raise HTTPException(400, "PayHero declined this request. Check the number and try again.")
    if not r.is_success or not isinstance(body, dict):
        raise HTTPException(502, "Payment provider error")
    return body


async def channel_id() -> int:
    st = await get_settings()
    cid = st.get("payhero_channel_id") or os.environ.get("PAYHERO_CHANNEL_ID")
    if cid is None or not str(cid).isdigit() or int(cid) <= 0:
        raise HTTPException(503, "Payments are not configured yet")
    return int(cid)


def verified_code(status, price, phone, channel, order=None):
    """Validate the authenticated status response, never the callback payload."""
    code = str(status.get("provider_reference") or status.get("third_party_reference") or "").upper()
    try:
        valid = (str(status.get("status", "")).upper() == "SUCCESS"
                 and status.get("success") is not False
                 and str(status.get("provider", "")).lower() == "m-pesa"
                 and str(status.get("currency", "KES")).upper() == "KES"
                 and Decimal(str(status["amount"])) == Decimal(price)
                 and normalize_phone(str(status["phone_number"])) == normalize_phone(phone)
                 and str(status.get("channel_id", channel)) == str(channel)
                 and re.fullmatch(r"[A-Z0-9]{8,12}", code) is not None)
        if order:
            valid = valid and status.get("reference") == order["reference"] and (
                not status.get("external_reference") or str(status["external_reference"]) == order["id"])
            if order.get("checkout_request_id") and status.get("CheckoutRequestID"):
                valid = valid and order["checkout_request_id"] == status["CheckoutRequestID"]
        else:
            when = datetime.fromisoformat(status["transaction_date"])
            merchant = os.getenv("PAYHERO_MERCHANT")
            valid = valid and timedelta(minutes=-5) <= now() - when <= timedelta(hours=24) and (
                status.get("channel_id") is not None or (bool(merchant) and status.get("merchant") == merchant))
    except (KeyError, InvalidOperation, ValueError, TypeError, AttributeError):
        valid = False
    if not valid:
        raise HTTPException(409, "Payment details require review. Check the amount and verified phone.")
    return code


def hosted_receipt(payment, status):
    """Only the authenticated status API can bind a Lipwa receipt to an order."""
    provider = str(status.get("provider") or "").strip().lower()
    reference = status.get("reference")
    code = str(status.get("provider_reference") or status.get("third_party_reference") or "").upper()
    try:
        valid = (status.get("success") is True and status.get("status") == "SUCCESS"
                 and isinstance(reference, str) and reference
                 and payment["reference"] in (reference, code)
                 and status.get("external_reference") == payment["id"]
                 and str(status.get("channel_id", payment["channel"])) == str(payment["channel"])
                 and str(status.get("account_id", payment["account"])) == payment["account"]
                 and str(status.get("currency", "KES")).upper() == "KES"
                 and Decimal(str(status["amount"])) == Decimal(payment["amount"])
                 and provider in ("m-pesa", "mpesa")
                 and re.fullmatch(r"[A-Z0-9]{8,12}", code))
    except (KeyError, InvalidOperation, ValueError, TypeError):
        valid = False
    if not valid:
        raise HTTPException(409, "PayHero could not confirm this payment for your order.")
    return {"provider": "M-Pesa", "reference": reference, "mpesa_code": code}


async def _mark(payment: dict, status: dict):
    st = str(status.get("status") or "").upper()
    pid = payment["id"]
    if st == "SUCCESS":
        try:
            if payment.get("method") == "hosted":
                receipt = hosted_receipt(payment, status)
            else:
                receipt = {"mpesa_code": verified_code(status, payment["amount"], payment["phone"], payment.get("channel"), payment)}
            await db.payments.update_one({"id": pid, "status": {"$ne": "success"}},
                {"$set": {"status": "success", **receipt, "verified_at": now_iso(), "fulfillment": "pending"},
                 "$unset": {"failure": ""}})
        except (DuplicateKeyError, HTTPException):
            await db.payments.update_one({"id": pid, "status": {"$ne": "success"}},
                {"$set": {"status": "review", "failure": "Transaction needs verification"}})
            return
        await activate(payment)
    elif st == "FAILED":
        await db.payments.update_one({"id": pid, "status": {"$in": ["queued", "review"]}},
            {"$set": {"status": "failed", "failure": "Cancelled or failed"}, "$unset": {"open_checkout": ""}})


class CheckoutIn(BaseModel):
    package_id: str
    checkout_id: str = Field(default_factory=new_id, pattern=r"^[a-f0-9-]{32,36}$")


class StkIn(CheckoutIn):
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


class ReferenceIn(BaseModel):
    reference: str = Field(pattern=r"^[a-zA-Z0-9_-]{6,100}$")


async def _package(pid: str) -> dict:
    pkg = await db.packages.find_one({"id": pid, "active": True}, {"_id": 0})
    if not pkg or int(pkg["price"]) <= 0 or pkg["days"] < 1 or not pkg["sports"]:
        raise HTTPException(400, "Unknown package")
    return pkg


def lipwa_handle():
    handle = os.getenv("PAYHERO_LIPWA_HANDLE", "").strip()
    return handle if re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", handle) and not handle.isdigit() else None


def hosted_link(order):
    handle = lipwa_handle()
    if not handle or not order["account"] or order["account"] != os.getenv("PAYHERO_ACCOUNT_ID"):
        raise HTTPException(503, "PayHero hosted checkout is unavailable")
    query = urlencode({"amount": order["amount"], "reference": order["id"], "channel_id": order["channel"]})
    return f"https://lipwa.link/{handle}?{query}"


async def active_channel():
    cid = await channel_id()
    account = os.getenv("PAYHERO_ACCOUNT_ID", "").strip()
    cache_key = f"payhero:active:{account}:{cid}"
    cached = await db.api_cache.find_one({"key": cache_key, "expires": {"$gt": now()}})
    if cached:
        return cached["payload"]
    body = await payhero("GET", "/api/v2/payment_channels", params={"is_active": "true"})
    for ch in body.get("payment_channels") or []:
        if (str(ch.get("id")) == str(cid) and ch.get("is_active") is True
                and (not account or str(ch.get("account_id")) == account)
                and ch.get("channel_type") in ("bank", "till", "paybill")):
            channel = {"id": cid, "type": ch["channel_type"], "short_code": ch.get("short_code"),
                       "account_number": ch.get("account_number")}
            await db.api_cache.update_one({"key": cache_key}, {"$set": {
                "payload": channel, "expires": now() + timedelta(minutes=5)}}, upsert=True)
            return channel
    raise HTTPException(503, "No active PayHero channel is configured")


@router.get("/payments/methods")
async def methods(member: dict = Depends(current_member)):
    channel = await active_channel()
    # Manual instructions require a verified payer and a merchant match when
    # PayHero omits the channel from its transaction-status response.
    manual = None
    try:
        normalize_phone(member.get("phone") or "")
        manual = {"type": channel["type"]}
        if os.getenv("PAYHERO_MERCHANT") and channel["short_code"]:
            manual.update(short_code=channel["short_code"], account_number=channel["account_number"])
    except ValueError:
        pass
    return {"stk": True, "manual": manual, "hosted": bool(lipwa_handle() and os.getenv("PAYHERO_ACCOUNT_ID"))}


@router.post("/payments/hosted", dependencies=[Depends(rate_limit("hosted", 5, 60))])
async def hosted(body: CheckoutIn, member: dict = Depends(current_member)):
    pkg = await _package(body.package_id)
    channel = await active_channel()
    pay = {"id": new_id(), "user_id": member["user_id"], "phone": member.get("phone"),
           "package_id": pkg["id"], "package": pkg["name"], "plan": snapshot(pkg),
           "amount": int(pkg["price"]), "account": os.getenv("PAYHERO_ACCOUNT_ID"),
           "channel": channel["id"], "method": "hosted", "status": "queued",
           "checkout_id": body.checkout_id, "created_at": now_iso(),
           "open_checkout": member["user_id"] + ":" + pkg["id"]}
    url = hosted_link(pay)
    try:
        await db.payments.insert_one(pay.copy())
    except DuplicateKeyError:
        old = await db.payments.find_one({"user_id": member["user_id"], "checkout_id": body.checkout_id})
        if not old:
            old = await db.payments.find_one({"open_checkout": pay["open_checkout"]})
        if not old or old["package_id"] != pkg["id"] or old["method"] != "hosted":
            raise HTTPException(409, "Check your existing checkout in payment history.")
        pay = old
        url = hosted_link(pay) if pay["status"] == "queued" else None
    return {"id": pay["id"], "status": pay["status"], "url": url}


async def confirm_hosted(pay, reference):
    status = await payhero("GET", "/api/v2/transaction-status", params={"reference": reference})
    candidate = {**pay, "reference": reference}
    hosted_receipt(candidate, status)
    await _mark(candidate, status)


@router.post("/payments/{pid}/confirm", dependencies=[Depends(rate_limit("confirm", 5, 60))])
async def confirm(pid: str, body: ReferenceIn, member: dict = Depends(current_member)):
    pay = await db.payments.find_one({"id": pid, "user_id": member["user_id"], "method": "hosted"})
    if not pay:
        raise HTTPException(404, "Checkout not found")
    if pay["status"] != "success":
        await confirm_hosted(pay, body.reference)
    return await payment_status(pid, member)


@router.post("/payments/{pid}/leave")
async def leave_hosted(pid: str, member: dict = Depends(current_member)):
    # Leaving a hosted link never cancels a transfer with PayHero. A late
    # verified receipt must still be able to activate this order.
    await db.payments.update_one({"id": pid, "user_id": member["user_id"], "method": "hosted",
                                  "status": {"$in": ["queued", "review"]}, "reference": None},
                                 {"$set": {"status": "failed", "failure": "Checkout closed"},
                                  "$unset": {"open_checkout": ""}})
    return await payment_status(pid, member)


@router.post("/payments/stk", dependencies=[Depends(rate_limit("stk", 4, 60))])
async def stk(body: StkIn, request: Request, member: dict = Depends(current_member)):
    pkg = await _package(body.package_id)
    if not await hit(f"stk-phone:{body.phone}", 5, 3600):
        raise HTTPException(429, "Too many payment attempts for this number. Try again later.")
    pid = new_id()
    cid = (await active_channel())["id"]
    callback_url = None
    if os.getenv("PUBLIC_ORIGIN") and os.getenv("CALLBACK_SECRET"):
        callback_url = f"{public_origin()}/api/pay/payhero/{os.environ['CALLBACK_SECRET']}"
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
        if not old or old["method"] != "stk" or old["package_id"] != pkg["id"] or old["phone"] != body.phone:
            raise HTTPException(409, "Checkout does not match")
        return {"id": old["id"], "status": old["status"]}
    try:
        res = await payhero("POST", "/api/v2/payments", json={
            "amount": int(pkg["price"]), "phone_number": body.phone, "channel_id": cid, "provider": "m-pesa",
            "external_reference": pid, "customer_name": member.get("name") or "Odds Arena member",
            **({"callback_url": callback_url} if callback_url else {})})
        if res.get("success") is False or res.get("status") == "FAILED":
            raise HTTPException(400, "PayHero could not start the payment. Check the number and try again.")
        if not isinstance(res.get("reference"), str) or not res["reference"].strip():
            raise HTTPException(502, "Missing payment reference")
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
    original = await db.payments.find_one({"id": str(status.get("external_reference")), "method": {"$in": ["stk", "hosted"]}})
    if original and original["user_id"] == member["user_id"] and original["package_id"] == pkg["id"]:
        if original["method"] == "hosted":
            original["reference"] = body.code
            hosted_receipt(original, status)
        else:
            if not status.get("reference") or (original.get("reference") and original["reference"] != status["reference"]):
                raise HTTPException(409, "Provider reference mismatch")
            original["reference"] = status["reference"]
            if verified_code(status, original["amount"], original["phone"], original["channel"], original) != body.code:
                raise HTTPException(409, "Receipt mismatch")
            await db.payments.update_one({"id": original["id"], "reference": None}, {"$set": {"reference": original["reference"]}})
        await _mark(original, status)
        if await db.subscriptions.find_one({"payment_id": original["id"]}):
            return {"status": "success"}
        raise HTTPException(409, "Payment needs review")
    code = verified_code(status, pkg["price"], member.get("phone"), cid)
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
    out = {k: p.get(k) for k in ("id", "method", "status", "package", "amount", "mpesa_code", "failure", "created_at")}
    if p.get("method") == "hosted" and p["status"] == "queued" and lipwa_handle():
        out["url"] = hosted_link(p)
    return out


@router.post("/pay/payhero/{secret}")
async def callback(secret: str, request: Request):
    if not os.getenv("CALLBACK_SECRET") or not hmac.compare_digest(secret.encode(), os.environ["CALLBACK_SECRET"].encode()):
        raise HTTPException(404)
    body = await request.json()
    if not isinstance(body, dict):
        raise HTTPException(400, "Invalid event")
    resp = body.get("response") or {}
    if not isinstance(resp, dict):
        raise HTTPException(400, "Invalid event")
    ref = resp.get("User_Reference") or resp.get("ExternalReference") or body.get("user_reference")
    if not isinstance(ref, str):
        raise HTTPException(400, "Invalid reference")
    pay = await db.payments.find_one({"id": ref}, {"_id": 0}) if ref else None
    await db.webhook_events.insert_one({"provider": "payhero", "payment_id": ref, "status": str(body.get("status"))[:40], "at": now()})
    if not pay or pay["status"] == "success":
        return {"received": True}
    if pay.get("method") == "hosted":
        reference = resp.get("Transaction_Reference") or body.get("reference")
        if isinstance(reference, str) and re.fullmatch(r"[a-zA-Z0-9_-]{6,100}", reference):
            await confirm_hosted(pay, reference)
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
