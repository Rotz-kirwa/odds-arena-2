import base64
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, field_validator

PLANS = {
    "football": {"name": "Football Daily", "price": 50, "days": 1, "sports": ["football"]},
    "basketball": {"name": "Basketball Daily", "price": 40, "days": 1, "sports": ["basketball"]},
    "jackpot": {"name": "Jackpot Daily", "price": 60, "days": 1, "sports": ["jackpots"]},
    "weekly": {"name": "Weekly All-Access", "price": 500, "days": 7, "sports": ["football", "basketball", "jackpots"]},
    "monthly": {"name": "Monthly All-Access", "price": 1000, "days": 30, "sports": ["football", "basketball", "jackpots"]},
}


def normalize_phone(value: str) -> str:
    digits = re.sub(r"\D", "", value or "")
    if digits.startswith("0"):
        digits = "254" + digits[1:]
    if not re.fullmatch(r"254[17]\d{8}", digits):
        raise ValueError("Use a Kenyan number such as 0712345678")
    return digits


class PayRequest(BaseModel):
    phone: str
    plan_id: str

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return normalize_phone(v)


def build_router(db):
    r = APIRouter(prefix="/api")

    def cfg():
        keys = ["DARAJA_CONSUMER_KEY", "DARAJA_CONSUMER_SECRET", "DARAJA_PASSKEY", "DARAJA_SHORTCODE", "DARAJA_BASE_URL"]
        vals = {k: os.environ.get(k) for k in keys}
        if not all(vals.values()):
            raise HTTPException(503, "M-Pesa is not configured yet")
        return vals

    async def token(c):
        async with httpx.AsyncClient(timeout=15) as h:
            res = await h.get(f"{c['DARAJA_BASE_URL']}/oauth/v1/generate", params={"grant_type": "client_credentials"},
                              auth=(c["DARAJA_CONSUMER_KEY"], c["DARAJA_CONSUMER_SECRET"]))
            res.raise_for_status()
            return res.json()["access_token"]

    @r.get("/plans")
    async def plans():
        return [{"id": k, **v} for k, v in PLANS.items()]

    @r.post("/payments/stk")
    async def start(body: PayRequest, request: Request):
        plan = PLANS.get(body.plan_id)
        if not plan:
            raise HTTPException(400, "Unknown plan")
        c = cfg()
        ts = datetime.now(ZoneInfo("Africa/Nairobi")).strftime("%Y%m%d%H%M%S")
        pw = base64.b64encode(f"{c['DARAJA_SHORTCODE']}{c['DARAJA_PASSKEY']}{ts}".encode()).decode()
        host = request.headers.get("x-forwarded-host") or request.headers.get("host")
        callback = f"https://{host}/api/pay/hook/{os.environ['CALLBACK_SECRET']}"
        pid = str(uuid.uuid4())
        await db.payments.insert_one({"id": pid, "phone": body.phone, "plan_id": body.plan_id, "amount": plan["price"],
                                      "status": "initiated", "created_at": datetime.now(timezone.utc).isoformat()})
        payload = {"BusinessShortCode": int(c["DARAJA_SHORTCODE"]), "Password": pw, "Timestamp": ts,
                   "TransactionType": "CustomerPayBillOnline", "Amount": plan["price"], "PartyA": body.phone,
                   "PartyB": int(c["DARAJA_SHORTCODE"]), "PhoneNumber": body.phone, "CallBackURL": callback,
                   "AccountReference": "OddsArena", "TransactionDesc": plan["name"][:13]}
        try:
            tk = await token(c)
            async with httpx.AsyncClient(timeout=20) as h:
                res = await h.post(f"{c['DARAJA_BASE_URL']}/mpesa/stkpush/v1/processrequest", json=payload,
                                   headers={"Authorization": f"Bearer {tk}"})
            data = res.json()
        except Exception:
            await db.payments.update_one({"id": pid}, {"$set": {"status": "failed_to_start"}})
            raise HTTPException(502, "Unable to reach M-Pesa, please try again")
        if res.status_code >= 400 or data.get("ResponseCode") != "0":
            await db.payments.update_one({"id": pid}, {"$set": {"status": "failed_to_start"}})
            raise HTTPException(502, data.get("errorMessage") or "M-Pesa rejected the request")
        await db.payments.update_one({"id": pid}, {"$set": {"status": "pending", "checkout_request_id": data.get("CheckoutRequestID")}})
        return {"status": "pending", "checkout_request_id": data.get("CheckoutRequestID")}

    @r.post("/pay/hook/{secret}")
    async def hook(secret: str, request: Request):
        if secret != os.environ["CALLBACK_SECRET"]:
            raise HTTPException(404)
        cb = (await request.json()).get("Body", {}).get("stkCallback", {})
        cid = cb.get("CheckoutRequestID")
        pay = await db.payments.find_one({"checkout_request_id": cid}, {"_id": 0}) if cid else None
        if not pay or pay["status"] in ("completed", "failed"):
            return {"ResultCode": 0, "ResultDesc": "Accepted"}
        items = {i.get("Name"): i.get("Value") for i in cb.get("CallbackMetadata", {}).get("Item", [])}
        ok = cb.get("ResultCode") == 0 and items.get("MpesaReceiptNumber")
        await db.payments.update_one({"checkout_request_id": cid}, {"$set": {
            "status": "completed" if ok else "failed", "result_description": cb.get("ResultDesc"),
            "receipt": items.get("MpesaReceiptNumber")}})
        if ok:
            plan = PLANS[pay["plan_id"]]
            now = datetime.now(timezone.utc)
            await db.subscriptions.update_one({"checkout_request_id": cid}, {"$setOnInsert": {
                "checkout_request_id": cid, "phone": pay["phone"], "plan_id": pay["plan_id"], "sports": plan["sports"],
                "starts_at": now.isoformat(), "expires_at": (now + timedelta(days=plan["days"])).isoformat()}}, upsert=True)
        return {"ResultCode": 0, "ResultDesc": "Accepted"}

    @r.get("/payments/{checkout_id}")
    async def status(checkout_id: str):
        p = await db.payments.find_one({"checkout_request_id": checkout_id}, {"_id": 0, "status": 1, "receipt": 1, "result_description": 1, "plan_id": 1})
        if not p:
            raise HTTPException(404, "Payment not found")
        return p

    @r.get("/access/{phone}")
    async def access(phone: str):
        try:
            ph = normalize_phone(phone)
        except ValueError as e:
            raise HTTPException(400, str(e))
        now = datetime.now(timezone.utc).isoformat()
        subs = await db.subscriptions.find({"phone": ph, "expires_at": {"$gt": now}}, {"_id": 0, "plan_id": 1, "sports": 1, "expires_at": 1}).to_list(50)
        return {"phone": ph, "active": bool(subs), "plans": subs}

    return r
