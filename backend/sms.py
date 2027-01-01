"""Onfon Media Bulk SMS for transactional messages and phone verification."""
import logging
import os
import re
from datetime import datetime, timedelta, timezone

import httpx
from database import DuplicateKeyError

from core import db, now_iso, now

ONFON_URL = "https://api.onfonmedia.co.ke/v1/sms/SendBulkSMS"
EAT = timezone(timedelta(hours=3))
log = logging.getLogger("sms")


def configured() -> bool:
    return all(os.getenv("ONFON_" + k, "").strip() for k in ("API_KEY", "CLIENT_ID", "ACCESS_KEY", "SENDER_ID"))


def destination(phone: str | None) -> str | None:
    number = re.sub(r"[\s()-]", "", phone or "")
    if re.fullmatch(r"0[17][0-9]{8}", number):
        number = "+254" + number[1:]
    elif re.fullmatch(r"254[17][0-9]{8}", number):
        number = "+" + number
    if not re.fullmatch(r"\+[1-9][0-9]{7,14}", number):
        return None
    if number.startswith("+254") and not re.fullmatch(r"\+254[17][0-9]{8}", number):
        return None
    allowed = [x.strip().lstrip("+") for x in os.getenv("ONFON_COUNTRY_CODES", "").split(",") if x.strip()]
    if allowed and not any(code.isdigit() and number.startswith("+" + code) for code in allowed):
        return None
    return number


def eat_time(iso: str) -> str:
    return datetime.fromisoformat(iso).astimezone(EAT).strftime("%d %b %Y %H:%M")


async def send_sms(event_key: str, phone: str | None, message: str) -> str:
    """Send once per event_key. Returns the outcome stored in sms_log."""
    to = destination(phone)
    if not (configured() and to):
        return "skipped"
    try:
        await db.sms_log.insert_one({"event_key": event_key, "provider": "onfon", "to": "****" + to[-4:],
                                     "status": "sending", "at": now_iso()})
    except DuplicateKeyError:
        previous = await db.sms_log.find_one_and_update(
            {"event_key": event_key, "status": "rejected", "attempts": {"$ne": 3}},
            {"$set": {"status": "sending", "provider": "onfon"}, "$inc": {"attempts": 1}})
        if not previous:
            return "duplicate"
    payload = {"SenderId": os.environ["ONFON_SENDER_ID"].strip(),
               "ApiKey": os.environ["ONFON_API_KEY"].strip(),
               "ClientId": os.environ["ONFON_CLIENT_ID"].strip(),
               "MessageParameters": [{"Number": to[1:], "Text": message}]}
    # Never blindly repeat a request that might already have been accepted.
    status, msg_id = "unknown", None
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0, connect=5.0)) as c:
            r = await c.post(ONFON_URL, json=payload, headers={"AccessKey": os.environ["ONFON_ACCESS_KEY"].strip()})
        if r.is_success:
            data = r.json()
            if str(data["ErrorCode"]) not in ("0", "000"):
                status = "rejected"
            else:
                recipient = data["Data"][0]
                if (str(recipient["MobileNumber"]).lstrip("+") == to[1:] and
                        isinstance(recipient["MessageId"], str) and recipient["MessageId"].strip()):
                    status, msg_id = "sent", recipient["MessageId"]
        elif 400 <= r.status_code < 500:
            status = "rejected"
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        pass
    await db.sms_log.update_one({"event_key": event_key}, {"$set": {"status": status, "message_id": msg_id}})
    await db.api_calls.insert_one({"provider": "onfon", "endpoint": "sms/SendBulkSMS", "ok": status == "sent", "at": now()})
    if status != "sent":
        log.warning("sms %s: %s", event_key, status)
    return status


async def member_phone(user_id: str, fallback: str | None = None) -> str | None:
    if fallback:
        return fallback
    u = await db.users.find_one({"user_id": user_id}, {"_id": 0, "phone": 1}) or {}
    if u.get("phone"):
        return u["phone"]
    p = await db.payments.find_one({"user_id": user_id, "status": "success"}, {"_id": 0, "phone": 1}, sort=[("created_at", -1)])
    return (p or {}).get("phone")


async def receipt_sms(payment: dict, sub: dict):
    phone = await member_phone(payment["user_id"], payment.get("phone"))
    code = payment.get("mpesa_code") or payment["id"][:10].upper()
    return await send_sms(f"receipt:{payment['id']}", phone,
                   f"Odds Arena: payment received. KSh {payment['amount']} for {sub['package']}, M-Pesa ref {code}. "
                   f"Premium active until {eat_time(sub['expires_at'])}. Thank you!")


async def reminder_sms(sub: dict):
    from clerk_auth import public_origin
    phone = await member_phone(sub["user_id"])
    await send_sms(f"expiry:{sub['id']}", phone,
                   f"Odds Arena: your {sub['package']} plan ends {eat_time(sub['expires_at'])}. "
                   f"Renew at {public_origin()}/pricing to keep your premium tips.")
