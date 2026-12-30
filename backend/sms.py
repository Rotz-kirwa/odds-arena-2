"""Africa's Talking SMS: payment receipts and plan-expiry reminders. Silently off until AT_USERNAME/AT_API_KEY exist."""
import logging
import os
import re
from datetime import datetime, timedelta, timezone

import httpx
from database import DuplicateKeyError

from core import db, now_iso, now

AT_URL = "https://api.africastalking.com/version1/messaging/bulk"
EAT = timezone(timedelta(hours=3))
log = logging.getLogger("sms")


def kenya_number(phone: str | None) -> str | None:
    digits = re.sub(r"\D", "", phone or "")
    if re.fullmatch(r"0[17]\d{8}", digits):
        digits = "254" + digits[1:]
    return f"+{digits}" if re.fullmatch(r"254[17]\d{8}", digits) else None


def eat_time(iso: str) -> str:
    return datetime.fromisoformat(iso).astimezone(EAT).strftime("%d %b %Y %H:%M")


async def send_sms(event_key: str, phone: str | None, message: str) -> str:
    """Send once per event_key. Returns the outcome stored in sms_log."""
    user, key = os.environ.get("AT_USERNAME", "").strip(), os.environ.get("AT_API_KEY", "").strip()
    to = kenya_number(phone)
    if not (user and key and to):
        return "skipped"
    try:
        await db.sms_log.insert_one({"event_key": event_key, "to": to[:7] + "****" + to[-2:], "status": "sending", "at": now_iso()})
    except DuplicateKeyError:
        previous = await db.sms_log.find_one_and_update(
            {"event_key": event_key, "status": {"$nin": ["sending", "sent"]}, "attempts": {"$ne": 3}},
            {"$set": {"status": "sending"}, "$inc": {"attempts": 1}})
        if not previous:
            return "duplicate"
    payload = {"username": user, "phoneNumbers": [to], "message": message, "enqueue": 1}
    if os.environ.get("AT_SENDER_ID", "").strip():
        payload["senderId"] = os.environ["AT_SENDER_ID"].strip()
    status, msg_id = "failed", None
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0, connect=5.0)) as c:
            r = await c.post(AT_URL, json=payload, headers={"apiKey": key, "Accept": "application/json"})
        recipients = ((r.json().get("SMSMessageData") or {}).get("Recipients") or []) if r.is_success else []
        rec = recipients[0] if recipients else {}
        code = int(rec.get("statusCode") or 0)
        status = "sent" if code in (100, 101, 102) else f"rejected:{rec.get('status') or r.status_code}"
        msg_id = rec.get("messageId")
    except (httpx.HTTPError, ValueError) as e:
        status = f"error:{type(e).__name__}"
    await db.api_calls.insert_one({"provider": "africastalking", "endpoint": "messaging/bulk", "ok": status == "sent", "at": now()})
    await db.sms_log.update_one({"event_key": event_key}, {"$set": {"status": status, "message_id": msg_id}})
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
