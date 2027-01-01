"""Shared member welcome and optional WhatsApp delivery."""
import os
import re

import httpx
import requests
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from starlette.concurrency import run_in_threadpool

import core
from clerk_auth import public_origin
from core import current_member, db, now_iso, rate_limit
from database import DuplicateKeyError

router = APIRouter(prefix="/api/me/welcome")
WELCOME_TITLE = "🎯 WELCOME TO ODDSARENA AI!"
PLAN_ICONS = {
    "daily-football": "⚽", "daily-basketball": "🏀", "daily-jackpot": "🎰",
    "weekly": "🔥", "monthly": "👑",
}


async def plan_summary(*, multiline: bool = False) -> str:
    plans = await db.packages.find({"active": True}, {"_id": 0}).sort("sort", 1).to_list(50)
    entries: list[str] = []
    for plan in plans:
        name = " ".join(str(plan.get("name") or "").split())
        price, days = plan.get("price"), plan.get("days")
        if not name or not isinstance(price, int) or price < 0:
            continue
        if price and (not isinstance(days, int) or days <= 0):
            continue
        slug = plan.get("slug")
        if multiline:
            if slug == "daily-jackpot" and name == "Jackpot Premium Package":
                name = "Jackpot Premium"
            entry = f"{PLAN_ICONS.get(slug, '•')} {name} — KSh {price:,}"
            if price:
                duration = "24 Hours" if days == 1 else f"{days} Days"
                entry += f" ({duration})"
        else:
            # The approved WhatsApp template takes a single-line parameter.
            entry = name if name.lower() == "free" and not price else f"{name} KSh {price:,}"
            if price:
                entry += f" for {days} day{'s' if days != 1 else ''}"
            if slug == "monthly" and plan.get("sports") == core.SPORTS:
                entry += " (our top tier)"
        if len(", ".join([*entries, entry])) > 450:
            entries.append("more plans on our pricing page")
            break
        entries.append(entry)
    return ("\n" if multiline else ", ").join(entries) or "Visit the pricing page for current availability"


async def welcome_text() -> str:
    plans = await plan_summary(multiline=True)
    return (
        "Your account is ready! 🚀\n\n"
        "OddsArena combines powerful AI models, advanced prediction algorithms and real-time sports "
        "intelligence to analyse matches, calculate probabilities and identify high-value betting opportunities.\n\n"
        "⚡ CHOOSE YOUR PREDICTION PLAN\n\n"
        f"{plans}\n\n"
        "🤖 POWERED BY ADVANCED AI\n"
        "Our AI analyses historical data, team performance, statistical patterns and betting markets to "
        "generate intelligent match predictions, probability insights and detailed analysis.\n\n"
        "Access smarter sports insights. Make data-driven decisions.\n\n"
        "🌐 https://oddsarena.pro\n\n"
        "OddsArena AI — Intelligence Behind Every Prediction."
    )


async def welcome_sms() -> str:
    return f"{WELCOME_TITLE}\n\n{await welcome_text()}"


def configured() -> bool:
    try:
        public_origin()
    except (HTTPException, ValueError):
        return False
    return bool(os.getenv("WHATSAPP_ACCESS_TOKEN", "").strip()
                and re.fullmatch(r"[0-9]+", os.getenv("WHATSAPP_PHONE_NUMBER_ID", ""))
                and re.fullmatch(r"[a-z0-9_]+", os.getenv("WHATSAPP_WELCOME_TEMPLATE", "")))


def event_key(member):
    return "whatsapp:welcome:" + member["user_id"]


@router.get("")
async def welcome(member: dict = Depends(current_member)):
    log = await db.sms_log.find_one({"event_key": event_key(member)})
    return {"title": WELCOME_TITLE, "message": await welcome_text(), "available": configured(),
            "status": log["status"] if log else None}


class OptIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    consent: StrictBool
    phone: str = Field(pattern=r"^\+[1-9][0-9]{7,14}$")


@router.post("/whatsapp", dependencies=[Depends(rate_limit("welcome", 10, 60))])
async def send_welcome(body: OptIn, member: dict = Depends(current_member)):
    if not body.consent:
        raise HTTPException(400, "Please confirm you want one WhatsApp welcome message.")
    if not configured():
        raise HTTPException(503, "WhatsApp is unavailable. Your account is ready.")
    origin = public_origin()
    key = event_key(member)
    existing = await db.sms_log.find_one({"event_key": key})
    if existing:
        return {"status": existing["status"]}
    # The phone session already loaded its verified member from the database.
    if member.get("auth_provider") == "onfon":
        phone = member.get("phone")
    else:
        try:
            profile = await run_in_threadpool(core._clerk_profile, member["user_id"])
        except requests.RequestException:
            raise HTTPException(503, "Could not verify your number. Please try again.")
        phone = profile.get("phone")
    if not phone or phone != body.phone:
        raise HTTPException(409, "Verify this number in your account before requesting a message.")
    template = os.environ["WHATSAPP_WELCOME_TEMPLATE"]
    params = [{"type": "text", "text": value} for value in (await plan_summary(), origin)]
    payload = {"messaging_product": "whatsapp", "to": phone[1:], "type": "template",
               "template": {"name": template, "language": {"code": os.getenv("WHATSAPP_LANGUAGE", "en_US")},
                            "components": [{"type": "body", "parameters": params}]}}
    try:
        await db.sms_log.insert_one({"event_key": key, "status": "sending", "at": now_iso(),
                                     "template": template, "to": "****" + phone[-4:],
                                     "consent": "one_time_whatsapp_welcome_v1"})
    except DuplicateKeyError:
        log = await db.sms_log.find_one({"event_key": key})
        return {"status": log["status"]}

    # A network timeout can follow acceptance. Do not submit it a second time.
    status = "unknown"
    message_id = None
    try:
        url = f"https://graph.facebook.com/v27.0/{os.environ['WHATSAPP_PHONE_NUMBER_ID']}/messages"
        async with httpx.AsyncClient(timeout=12) as client:
            response = await client.post(url, json=payload, headers={
                "Authorization": "Bearer " + os.environ["WHATSAPP_ACCESS_TOKEN"]})
        if response.is_success:
            message_id = response.json()["messages"][0]["id"]
            if message_id:
                status = "accepted"
        elif 400 <= response.status_code < 500:
            status = "rejected"
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        pass
    await db.sms_log.update_one({"event_key": key}, {"$set": {"status": status, "message_id": message_id}})
    return {"status": status}
