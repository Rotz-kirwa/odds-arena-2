"""Durable subscriber SMS. Account and subscription writes commit before delivery."""
import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from starlette.concurrency import run_in_threadpool

import core
import sms
from core import ENV, db, now, unseal
from reporting import published_jackpots, visible
from welcome import welcome_sms

TZ = ZoneInfo("Africa/Nairobi")
log = logging.getLogger("subscriber_sms")


def next_midnight(stamp):
    local = stamp.astimezone(TZ)
    return (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


def clean(text):
    return " ".join(str(text or "").split())


def local_time(value):
    try:
        dt = datetime.fromisoformat(value)
        return dt.astimezone(TZ) if dt.tzinfo else None
    except (TypeError, ValueError):
        return None


async def selections(stamp):
    """Build one shared daily selection per sport, without logging or storing decrypted picks."""
    day = stamp.astimezone(TZ).date()
    groups: dict[str, list[str]] = {}
    for sport in ("football", "basketball"):
        query = {**visible(), "sport": sport, "date": day.isoformat(), "result": "pending",
                 "kickoff": {"$gt": stamp.isoformat()}}
        # Prefer premium picks, then the highest published confidence.
        rows = await db.predictions.find(query).sort([("tier", -1), ("probability", -1), ("kickoff", 1)]).to_list(None)
        for row in rows:
            start = local_time(row.get("kickoff"))
            if not start or start <= stamp or start.date() != day:
                continue
            details = unseal(row.get("secret"))
            pick = clean(details.get("label") or details.get("pick"))
            if not pick:
                continue
            text = f"{start:%H:%M} {clean(row.get('home'))} v {clean(row.get('away'))}: {pick}"
            if len(text) > 110:
                continue
            groups.setdefault(sport, []).append(text)
            if len(groups[sport]) == 3:
                break

    for ticket in await db.jackpots.find(published_jackpots(stamp)).sort("closes_at", 1).to_list(None):
        closes = local_time(ticket.get("closes_at"))
        if not closes or closes <= stamp or closes.date() != day:
            continue
        fixtures = ticket.get("fixtures", [])
        picks = [clean(p.get("pick")) for p in unseal(ticket.get("secret")).get("picks", [])]
        if not picks or len(picks) != len(fixtures) or not all(picks):
            continue
        if any(f.get("outcome") != "pending" for f in fixtures):
            continue
        groups["jackpots"] = [f"{clean(ticket['name'])} closes {closes:%H:%M}: " + " ".join(picks)]
        break
    return groups


def digest(sub, groups, stamp):
    """Keep a digest compact and never cut a pick or jackpot sequence in half."""
    parts = [f"Odds Arena - {clean(sub['package'])} | {stamp.astimezone(TZ):%d %b} EAT"]
    selected = [s for s in core.SPORTS if s in sub["sports"] and groups.get(s)]
    # Reserve room for the numbered ticket and at least one pick from each sport.
    for sport in reversed(selected):
        lines = groups[sport][:1 if len(selected) > 1 else 3]
        for line in lines:
            item = f"{sport.title()}: {line}"
            if len("\n".join([*parts, item])) <= 435:
                parts.append(item)
    if len(parts) == 1:
        return None
    return "\n".join([*parts, "More in the app. 18+ only."])


async def verified_number(user):
    # A different person can pay for a subscription. Never use the checkout
    # phone or a previous payment as the destination for membership details.
    phone = sms.destination(user.get("phone"))
    if not phone:
        return None
    if user.get("auth_provider") == "onfon":
        return phone
    profile = await run_in_threadpool(core._clerk_profile, user["user_id"])
    return phone if phone == sms.destination(profile.get("phone")) else None


async def schedule_existing():
    """Enroll existing multi-day subscriptions at their next midnight, without a retroactive welcome."""
    stamp = now()
    query = {"sms_due": {"$exists": False}, "revoked": {"$ne": True}, "expires_at": {"$gt": stamp.isoformat()}}
    for sub in await db.subscriptions.find(query).to_list(None):
        start = local_time(sub.get("starts_at"))
        expiry = local_time(sub.get("expires_at"))
        if not start or not expiry:
            continue
        if start > stamp:
            fields = {"sms_due": start.astimezone(timezone.utc).isoformat()}
        elif expiry - start > timedelta(days=1):
            fields = {"sms_due": next_midnight(stamp).isoformat(), "sms_started": True}
        else:
            continue
        await db.subscriptions.update_one({"id": sub["id"], **query}, {"$set": fields})


async def handoff(event, phone, text):
    status = await sms.send_sms(event, phone, text)
    if status == "duplicate":
        # A different worker may still be in flight. Let its result determine retries.
        row = await db.sms_log.find_one({"event_key": event})
        return bool(row and (row["status"] in ("sent", "unknown") or
                             (row["status"] == "rejected" and row.get("attempts", 0) >= 3)))
    return status in ("sent", "unknown")


async def welcome(user):
    phone = await verified_number(user)
    if not phone:
        return
    if await handoff(f"welcome:{ENV}:{user['user_id']}", phone, await welcome_sms()):
        await db.users.update_one({"user_id": user["user_id"]}, {"$unset": {"welcome_due": ""}})


async def welcome_after_signup(uid):
    """Submit immediately, keeping the durable worker as a fallback."""
    try:
        user = await db.users.find_one({"user_id": uid, "env": ENV, "auth_provider": "onfon",
                                        "welcome_due": {"$exists": True}, "disabled": {"$ne": True}})
        if user:
            await welcome(user)
    except Exception as exc:
        log.warning("Immediate welcome failed (%s)", type(exc).__name__)


async def deliver(sub, groups, stamp):
    message = digest(sub, groups, stamp)
    if not message and sub.get("sms_started"):
        return
    user = await db.users.find_one({"user_id": sub["user_id"], "env": ENV, "disabled": {"$ne": True}})
    if not user:
        return
    phone = await verified_number(user)
    if not phone:
        return
    start = datetime.fromisoformat(sub["starts_at"])
    expiry = datetime.fromisoformat(sub["expires_at"])
    daily = expiry - start <= timedelta(days=1)
    day = stamp.astimezone(TZ).date().isoformat()
    midnight = next_midnight(stamp)
    has_picks = bool(message)
    if message:
        slot = "once" if daily else day
        event = f"picks:{ENV}:{sub['id']}:{slot}"
    else:
        event = f"tier:{ENV}:{sub['id']}"
        message = (f"Odds Arena: {clean(sub['package'])} is active until {sms.eat_time(sub['expires_at'])} EAT. "
                   "We'll text your picks when published. 18+ only.")
    # Recheck after any network/profile work and before releasing premium content.
    current = now()
    if current >= midnight or not await db.subscriptions.find_one({
        "id": sub["id"], "revoked": {"$ne": True}, "starts_at": {"$lte": current.isoformat()},
        "expires_at": {"$gt": current.isoformat()}, "sms_due": sub["sms_due"],
    }):
        return
    if not await handoff(event, phone, message):
        return
    update: dict = {"sms_started": True}
    if has_picks:
        update["sms_due"] = (expiry if daily else min(expiry, midnight)).isoformat()
    await db.subscriptions.update_one({"id": sub["id"], "sms_due": sub["sms_due"]}, {"$set": update})


async def dispatch():
    if not sms.configured():
        return
    stamp = now()
    pending = {"env": ENV, "welcome_due": {"$gt": (stamp - timedelta(days=1)).isoformat()},
               "disabled": {"$ne": True}}
    for user in await db.users.find(pending).to_list(None):
        try:
            await welcome(user)
        except Exception as exc:
            log.warning("Welcome delivery failed (%s)", type(exc).__name__)

    stamp = now()
    due = {"sms_due": {"$lte": stamp.isoformat()}, "expires_at": {"$gt": stamp.isoformat()},
           "starts_at": {"$lte": stamp.isoformat()}, "revoked": {"$ne": True}}
    subs = await db.subscriptions.find(due).sort("sms_due", 1).to_list(None)
    if not subs:
        return
    groups = await selections(stamp)

    async def send_one(sub):
        try:
            await deliver(sub, groups, stamp)
        except Exception as exc:
            log.warning("Subscription delivery failed (%s)", type(exc).__name__)

    for index in range(0, len(subs), 5):
        await asyncio.gather(*(send_one(sub) for sub in subs[index:index + 5]))


async def run():
    """Wake on minute boundaries, including midnight. PostgreSQL holds all due times."""
    first_run = True
    while True:
        try:
            if first_run:
                await schedule_existing()
                first_run = False
            await dispatch()
        except Exception as exc:
            log.error("Subscriber SMS unavailable (%s)", type(exc).__name__)
        await asyncio.sleep(60 - now().timestamp() % 60)


def enabled():
    return os.getenv("RUN_SUBSCRIBER_SMS", "1") == "1" and sms.configured()
