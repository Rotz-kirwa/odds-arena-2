import json
import os
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone

import requests
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, HTTPException, Request
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool

from clerk_auth import require_user

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]

# Highest first; keep `admin`.
ROLES = ["admin", "editor", "member"]
DEFAULT_ROLE = "member"
RETIRED_ROLES = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}
STAFF = ("admin", "editor")
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}
SPORTS = ["football", "basketball", "jackpots"]


def now() -> datetime:
    return datetime.now(timezone.utc)


def now_iso() -> str:
    return now().isoformat()


def new_id() -> str:
    return uuid.uuid4().hex


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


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
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    return {
        "email": emails[0]["email_address"].lower() if emails else None,
        "phone": phones[0]["phone_number"] if phones else None,
        "name": " ".join(x for x in [u.get("first_name"), u.get("last_name")] if x) or None,
        "is_admin": any(e["email_address"].lower() in admins for e in emails),
    }


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):
        prof = await run_in_threadpool(_clerk_profile, uid)
        role = "admin" if prof.pop("is_admin") else DEFAULT_ROLE
        contact = {k: v for k, v in prof.items() if v}
        try:
            member = await db.users.find_one_and_update(
                {"user_id": uid},
                {"$setOnInsert": {"user_id": uid, "created_at": now_iso()}, "$set": {"role": role, **contact}},
                upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
        except DuplicateKeyError:
            member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member.get("disabled"):
        raise HTTPException(403, "Account disabled")
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    await db.users.update_one({"user_id": uid}, {"$set": {"last_seen": now_iso()}})
    return {**member, "env": ENV, "role": effective_role(member["role"])}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(403, "Not allowed")
        return member
    return check


async def optional_member(request: Request) -> dict | None:
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer ") and not request.cookies.get("__session"):
        return None
    try:
        return await current_member(require_user(request))
    except HTTPException:
        return None


async def active_sports(member: dict | None) -> set:
    if not member:
        return set()
    if member["role"] in STAFF:
        return set(SPORTS)
    subs = await db.subscriptions.find({"user_id": member["user_id"], "expires_at": {"$gt": now_iso()}, "revoked": {"$ne": True}},
                                       {"_id": 0, "sports": 1}).to_list(50)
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
DEFAULT_SETTINGS = {"free_daily_count": 2, "min_probability": 70, "payhero_channel_id": None,
                    "footystats_timezone": "Africa/Nairobi", "fetch_days_ahead": 1, "auto_publish": True}


async def get_settings() -> dict:
    doc = await db.settings.find_one({"key": "general"}, {"_id": 0}) or {}
    s = {**DEFAULT_SETTINGS, **{k: v for k, v in doc.items() if k != "key"}}
    s["min_probability"] = max(70, int(s["min_probability"]))
    return s


# ---------- rate limiting ----------
_hits: dict = defaultdict(deque)


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "?")


def hit(key: str, limit: int, window: float) -> bool:
    q, t = _hits[key], time.monotonic()
    while q and t - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        return False
    q.append(t)
    return True


def rate_limit(bucket: str, limit: int, window: float = 60):
    async def dep(request: Request):
        if not hit(f"{bucket}:{client_ip(request)}", limit, window):
            raise HTTPException(429, "Too many requests, please slow down")
    return dep
