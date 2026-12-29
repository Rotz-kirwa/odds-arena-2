import os
from datetime import datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from core import (IN_ENV, RANK, ROLES, STAFF, audit, db, effective_role, get_settings, new_id, notify, now, now_iso,
                  require_role, seal, unseal)
from fixtures import satisfies

router = APIRouter(prefix="/api/admin")
TZ = ZoneInfo("Africa/Nairobi")
ADMIN = require_role("admin")
STAFF_DEP = require_role(*STAFF)
SECRET_FIELDS = ("pick", "label", "odds", "basis", "analysis", "highlights", "alternatives")


# ---------- public views (also used by server.py) ----------
def view_prediction(p: dict, sports: set, full: bool = False) -> dict:
    locked = p.get("tier") == "premium" and p["sport"] not in sports
    out = {k: p.get(k) for k in ("id", "sport", "league", "country", "home", "away", "kickoff", "date", "market", "tier",
                                 "result", "ft", "source")}
    out["locked"] = locked
    if locked:
        return out
    s = unseal(p.get("secret"))
    out.update({"probability": p.get("probability"), "pick": s.get("pick"), "label": s.get("label"), "odds": s.get("odds")})
    if full:
        out.update({k: s.get(k) for k in ("basis", "analysis", "highlights", "alternatives")})
    return out


def view_jackpot(j: dict, sports: set) -> dict:
    locked = j.get("tier") == "premium" and "jackpots" not in sports
    picks = [] if locked else unseal(j.get("secret")).get("picks", [])
    fx = []
    for i, f in enumerate(j.get("fixtures", [])):
        row = {k: f.get(k) for k in ("home", "away", "league", "kickoff", "ft", "outcome")}
        if not locked and i < len(picks):
            row.update(picks[i])
        fx.append(row)
    return {k: j.get(k) for k in ("id", "name", "prize", "closes_at", "tier", "result_summary")} | {"locked": locked, "fixtures": fx}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


async def page(col, q: dict, sort, skip: int, limit: int, proj=None):
    total = await db[col].count_documents(q)
    items = await db[col].find(q, proj or {"_id": 0}).sort(*sort).skip(skip).limit(limit).to_list(limit)
    return {"total": total, "items": items}


# ---------- overview / analytics ----------
@router.get("/overview")
async def overview(member: dict = Depends(STAFF_DEP)):
    since = (now() - timedelta(days=30)).isoformat()
    pays = await db.payments.find({"status": "success", "created_at": {"$gte": since}}, {"_id": 0, "amount": 1, "created_at": 1, "package": 1}).to_list(20000)
    rev_by_day, by_pkg = {}, {}
    for p in pays:
        d = p["created_at"][:10]
        rev_by_day[d] = rev_by_day.get(d, 0) + p["amount"]
        by_pkg[p["package"]] = by_pkg.get(p["package"], 0) + p["amount"]
    users = await db.users.find({**IN_ENV, "created_at": {"$gte": since}}, {"_id": 0, "created_at": 1}).to_list(20000)
    signups = {}
    for u in users:
        signups[u["created_at"][:10]] = signups.get(u["created_at"][:10], 0) + 1
    days = [(now() - timedelta(days=i)).date().isoformat() for i in range(29, -1, -1)]
    acc = {}
    for sp in ("football", "basketball"):
        w = await db.predictions.count_documents({"sport": sp, "result": "won", "status": "published"})
        l = await db.predictions.count_documents({"sport": sp, "result": "lost", "status": "published"})
        acc[sp] = {"won": w, "lost": l, "accuracy": round(w / (w + l) * 100) if w + l else None}
    out = {
        "users": await db.users.count_documents(IN_ENV),
        "active_subscribers": len(await db.subscriptions.distinct("user_id", {"expires_at": {"$gt": now_iso()}, "revoked": {"$ne": True}})),
        "predictions_today": await db.predictions.count_documents({"date": datetime.now(TZ).date().isoformat(), "status": "published"}),
        "pending_results": await db.predictions.count_documents({"result": "pending", "kickoff": {"$lt": now_iso()}, "status": "published"}),
        "accuracy": acc, "signups": [{"day": d[5:], "n": signups.get(d, 0)} for d in days],
        "payments_by_status": {s: await db.payments.count_documents({"status": s, "created_at": {"$gte": since}}) for s in ("success", "queued", "failed")},
    }
    if member["role"] == "admin":
        out.update({"revenue_30d": sum(rev_by_day.values()), "revenue": [{"day": d[5:], "ksh": rev_by_day.get(d, 0)} for d in days],
                    "revenue_by_package": by_pkg})
    return out


# ---------- predictions ----------
class PredIn(Strict):
    sport: Literal["football", "basketball"]
    league: str = Field(min_length=1, max_length=80)
    home: str = Field(min_length=1, max_length=80)
    away: str = Field(min_length=1, max_length=80)
    kickoff: datetime
    market: str = Field(min_length=1, max_length=60)
    pick: str = Field(min_length=1, max_length=12)
    label: str = Field(min_length=1, max_length=120)
    probability: float | None = Field(None, ge=0, le=100)
    odds: float | None = Field(None, gt=1, le=1000)
    analysis: str = Field("", max_length=3000)
    highlights: list[str] = Field(default_factory=list, max_length=12)
    tier: Literal["free", "premium"] = "premium"
    status: Literal["draft", "published"] = "draft"
    publish_at: datetime | None = None


class PredPatch(Strict):
    league: str | None = None
    home: str | None = None
    away: str | None = None
    kickoff: datetime | None = None
    market: str | None = None
    pick: str | None = None
    label: str | None = None
    probability: float | None = Field(None, ge=0, le=100)
    odds: float | None = Field(None, gt=1, le=1000)
    analysis: str | None = Field(None, max_length=3000)
    highlights: list[str] | None = None
    tier: Literal["free", "premium"] | None = None
    status: Literal["draft", "published", "archived"] | None = None
    publish_at: datetime | None = None


class ResultIn(Strict):
    ft: str | None = Field(None, pattern=r"^\d{1,3}\s*-\s*\d{1,3}$")
    result: Literal["won", "lost", "void", "pending"] | None = None


@router.get("/predictions")
async def list_predictions(sport: str | None = None, status: str | None = None, result: str | None = None, source: str | None = None,
                           date: str | None = None, q: str | None = None, skip: int = 0, limit: int = Query(50, le=200),
                           member: dict = Depends(STAFF_DEP)):
    f = {k: v for k, v in {"sport": sport, "status": status, "result": result, "source": source, "date": date}.items() if v}
    if q:
        f["$or"] = [{"home": {"$regex": q, "$options": "i"}}, {"away": {"$regex": q, "$options": "i"}}, {"league": {"$regex": q, "$options": "i"}}]
    data = await page("predictions", f, ("kickoff", -1), skip, limit)
    data["items"] = [{**{k: v for k, v in p.items() if k != "secret"}, **{k: unseal(p.get("secret")).get(k) for k in SECRET_FIELDS}} for p in data["items"]]
    return data


def _split(d: dict):
    sec = {k: d.pop(k) for k in SECRET_FIELDS if k in d}
    if "kickoff" in d and d["kickoff"]:
        d["date"] = d["kickoff"].astimezone(TZ).date().isoformat()
        d["kickoff"] = d["kickoff"].isoformat()
    if d.get("publish_at"):
        d["publish_at"] = d["publish_at"].isoformat()
    return d, sec


@router.post("/predictions")
async def create_prediction(body: PredIn, member: dict = Depends(STAFF_DEP)):
    d, sec = _split(body.model_dump())
    doc = {**d, "id": new_id(), "source": "manual", "result": "pending", "secret": seal(sec), "tier_locked": True,
           "created_by": member["user_id"], "created_at": now_iso(), "updated_at": now_iso()}
    await db.predictions.insert_one(dict(doc))
    await audit(member, "prediction.create", doc["id"], {"sport": d["sport"], "match": f"{d['home']} vs {d['away']}"})
    return {"id": doc["id"]}


@router.patch("/predictions/{pid}")
async def update_prediction(pid: str, body: PredPatch, member: dict = Depends(STAFF_DEP)):
    p = await db.predictions.find_one({"id": pid}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    d, sec = _split(body.model_dump(exclude_unset=True))
    upd = {**d, "updated_at": now_iso()}
    if "tier" in d:
        upd["tier_locked"] = True
    if sec:
        upd["secret"] = seal({**unseal(p.get("secret")), **sec})
    await db.predictions.update_one({"id": pid}, {"$set": upd})
    await audit(member, "prediction.update", pid, {"fields": sorted(list(d) + list(sec))})
    return {"ok": True}


@router.post("/predictions/{pid}/result")
async def set_result(pid: str, body: ResultIn, member: dict = Depends(STAFF_DEP)):
    p = await db.predictions.find_one({"id": pid}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    upd = {"settled_at": now_iso(), "settled_by": member["user_id"]}
    if body.ft:
        h, a = (int(x) for x in body.ft.replace(" ", "").split("-"))
        upd["ft"] = f"{h} - {a}"
        if not body.result:
            try:
                upd["result"] = "won" if satisfies(unseal(p.get("secret")).get("pick", ""), h, a) else "lost"
            except ValueError:
                raise HTTPException(400, "This pick can't be graded automatically; choose won or lost")
    if body.result:
        upd["result"] = body.result
    await db.predictions.update_one({"id": pid}, {"$set": upd})
    await audit(member, "prediction.result", pid, {"ft": upd.get("ft"), "result": upd.get("result")})
    return {"ok": True, "result": upd.get("result")}


# ---------- jackpots ----------
class JFixture(Strict):
    home: str = Field(min_length=1, max_length=80)
    away: str = Field(min_length=1, max_length=80)
    league: str = ""
    kickoff: str = ""
    pick: str = Field(min_length=1, max_length=6)
    odds: float | None = Field(None, gt=1, le=1000)
    ft: str | None = None
    outcome: Literal["pending", "won", "lost", "void"] = "pending"


class JackpotIn(Strict):
    name: str = Field(min_length=1, max_length=80)
    prize: str = Field("", max_length=60)
    closes_at: str = ""
    tier: Literal["free", "premium"] = "premium"
    status: Literal["draft", "published", "archived"] = "draft"
    result_summary: str = Field("", max_length=120)
    fixtures: list[JFixture] = Field(min_length=1, max_length=30)


def _jdoc(body: JackpotIn) -> dict:
    d = body.model_dump()
    picks = [{"pick": f.pop("pick"), "odds": f.pop("odds")} for f in d["fixtures"]]
    return {**d, "secret": seal({"picks": picks}), "updated_at": now_iso()}


@router.get("/jackpots")
async def list_jackpots(member: dict = Depends(STAFF_DEP)):
    items = await db.jackpots.find({"status": {"$ne": "archived"}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    out = []
    for j in items:
        picks = unseal(j.pop("secret", None)).get("picks", [])
        j["fixtures"] = [{**f, **(picks[i] if i < len(picks) else {})} for i, f in enumerate(j["fixtures"])]
        out.append(j)
    return out


@router.post("/jackpots")
async def create_jackpot(body: JackpotIn, member: dict = Depends(STAFF_DEP)):
    doc = {**_jdoc(body), "id": new_id(), "created_at": now_iso(), "created_by": member["user_id"]}
    await db.jackpots.insert_one(dict(doc))
    await audit(member, "jackpot.create", doc["id"], {"name": body.name})
    return {"id": doc["id"]}


@router.put("/jackpots/{jid}")
async def update_jackpot(jid: str, body: JackpotIn, member: dict = Depends(STAFF_DEP)):
    if (await db.jackpots.update_one({"id": jid}, {"$set": _jdoc(body)})).matched_count == 0:
        raise HTTPException(404, "Not found")
    await audit(member, "jackpot.update", jid, {"status": body.status})
    return {"ok": True}


# ---------- users & subscriptions ----------
@router.get("/users")
async def list_users(q: str | None = None, role: str | None = None, skip: int = 0, limit: int = Query(50, le=200), admin: dict = Depends(ADMIN)):
    f = dict(IN_ENV)
    if role:
        f["role"] = role
    if q:
        f["$or"] = [{"email": {"$regex": q, "$options": "i"}}, {"phone": {"$regex": q}}, {"name": {"$regex": q, "$options": "i"}}]
    data = await page("users", f, ("created_at", -1), skip, limit)
    ids = [u["user_id"] for u in data["items"]]
    subs = await db.subscriptions.find({"user_id": {"$in": ids}, "expires_at": {"$gt": now_iso()}, "revoked": {"$ne": True}}, {"_id": 0}).to_list(1000)
    for u in data["items"]:
        u["role"] = effective_role(u.get("role"))
        u["subscriptions"] = [s for s in subs if s["user_id"] == u["user_id"]]
    data["roles"] = [r for r in ROLES if RANK[r] <= RANK[admin["role"]]]
    return data


class RoleIn(Strict):
    role: str


@router.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(ADMIN)):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(403, "Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(404, "Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(409, "Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    await audit(admin, "user.role", user_id, {"role": body.role})
    return {"user_id": user_id, "role": body.role}


class DisableIn(Strict):
    disabled: bool


@router.patch("/users/{user_id}/status")
async def set_disabled(user_id: str, body: DisableIn, admin: dict = Depends(ADMIN)):
    if user_id == admin["user_id"]:
        raise HTTPException(409, "You can't disable yourself")
    await db.users.update_one({"user_id": user_id, **IN_ENV}, {"$set": {"disabled": body.disabled}})
    await audit(admin, "user.disable" if body.disabled else "user.enable", user_id)
    return {"ok": True}


class GrantIn(Strict):
    package_id: str
    days: int | None = Field(None, ge=1, le=366)
    reason: str = Field(min_length=3, max_length=200)


@router.post("/users/{user_id}/grant")
async def grant(user_id: str, body: GrantIn, admin: dict = Depends(ADMIN)):
    pkg = await db.packages.find_one({"id": body.package_id}, {"_id": 0})
    if not pkg or not await db.users.find_one({"user_id": user_id}):
        raise HTTPException(404, "Not found")
    days = body.days or int(pkg["days"]) or 1
    sub = {"id": new_id(), "user_id": user_id, "package_id": pkg["id"], "package": pkg["name"], "sports": pkg["sports"],
           "starts_at": now_iso(), "expires_at": (now() + timedelta(days=days)).isoformat(), "source": "admin",
           "granted_by": admin["user_id"], "reason": body.reason, "created_at": now_iso()}
    await db.subscriptions.insert_one(dict(sub))
    await notify(user_id, "Premium granted", f"{pkg['name']} added for {days} day(s).")
    await audit(admin, "subscription.grant", user_id, {"package": pkg["name"], "days": days, "reason": body.reason})
    return {"id": sub["id"]}


@router.post("/subscriptions/{sid}/revoke")
async def revoke(sid: str, admin: dict = Depends(ADMIN)):
    if (await db.subscriptions.update_one({"id": sid}, {"$set": {"revoked": True, "revoked_at": now_iso()}})).matched_count == 0:
        raise HTTPException(404, "Not found")
    await audit(admin, "subscription.revoke", sid)
    return {"ok": True}


# ---------- payments ----------
@router.get("/payments")
async def list_payments(status: str | None = None, method: str | None = None, q: str | None = None, skip: int = 0,
                        limit: int = Query(50, le=200), admin: dict = Depends(ADMIN)):
    f = {k: v for k, v in {"status": status, "method": method}.items() if v}
    if q:
        f["$or"] = [{"phone": {"$regex": q}}, {"mpesa_code": q.upper()}, {"reference": q}, {"user_id": q}]
    data = await page("payments", f, ("created_at", -1), skip, limit, {"_id": 0, "ip": 0})
    data["sum_success"] = sum(p["amount"] for p in await db.payments.find({**f, "status": "success"}, {"_id": 0, "amount": 1}).to_list(50000))
    return data


@router.post("/payments/{pid}/verify")
async def reverify(pid: str, admin: dict = Depends(ADMIN)):
    from payments import _mark, payhero
    p = await db.payments.find_one({"id": pid}, {"_id": 0})
    if not p or not (p.get("reference") or p.get("mpesa_code")):
        raise HTTPException(404, "No provider reference to check")
    st = await payhero("GET", "/api/v2/transaction-status", params={"reference": p.get("reference") or p["mpesa_code"]})
    if p["status"] == "failed" and (st.get("status") or "").upper() == "SUCCESS":
        await db.payments.update_one({"id": pid}, {"$set": {"status": "queued"}})
        p["status"] = "queued"
    if p["status"] == "queued":
        await _mark(p, st)
    await audit(admin, "payment.verify", pid, {"provider_status": st.get("status")})
    return {"provider_status": st.get("status"), "payment": await db.payments.find_one({"id": pid}, {"_id": 0, "ip": 0})}


# ---------- packages ----------
class PackageIn(Strict):
    name: str = Field(min_length=1, max_length=60)
    price: int = Field(ge=0, le=1_000_000)
    days: int = Field(ge=0, le=366)
    sports: list[Literal["football", "basketball", "jackpots"]] = []
    features: list[str] = Field(default_factory=list, max_length=10)
    active: bool = True
    sort: int = 0
    badge: str | None = None


@router.get("/packages")
async def all_packages(admin: dict = Depends(ADMIN)):
    return await db.packages.find({}, {"_id": 0}).sort("sort", 1).to_list(100)


@router.post("/packages")
async def create_package(body: PackageIn, admin: dict = Depends(ADMIN)):
    doc = {**body.model_dump(), "id": new_id(), "slug": new_id()[:8], "created_at": now_iso()}
    await db.packages.insert_one(dict(doc))
    await audit(admin, "package.create", doc["id"], {"name": body.name, "price": body.price})
    return {"id": doc["id"]}


@router.put("/packages/{pkid}")
async def update_package(pkid: str, body: PackageIn, admin: dict = Depends(ADMIN)):
    if (await db.packages.update_one({"id": pkid}, {"$set": body.model_dump()})).matched_count == 0:
        raise HTTPException(404, "Not found")
    await audit(admin, "package.update", pkid, {"price": body.price, "days": body.days, "active": body.active})
    return {"ok": True}


# ---------- content ----------
class AnnIn(Strict):
    title: str = Field(min_length=1, max_length=100)
    body: str = Field("", max_length=600)
    level: Literal["info", "promo", "warning"] = "info"
    active: bool = True


class PostIn(Strict):
    title: str = Field(min_length=1, max_length=140)
    category: str = Field("Football", max_length=30)
    excerpt: str = Field("", max_length=300)
    body: str = Field("", max_length=20000)
    cover: str = Field("", max_length=500)
    published: bool = False


CONTENT = {"announcements": AnnIn, "posts": PostIn}


@router.get("/content/{kind}")
async def list_content(kind: Literal["announcements", "posts"], member: dict = Depends(STAFF_DEP)):
    return await db[kind].find({"archived": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).to_list(200)


@router.post("/content/{kind}")
async def create_content(kind: Literal["announcements", "posts"], request: Request, member: dict = Depends(STAFF_DEP)):
    body = CONTENT[kind].model_validate(await request.json())
    doc = {**body.model_dump(), "id": new_id(), "created_at": now_iso(), "created_by": member["user_id"]}
    await db[kind].insert_one(dict(doc))
    await audit(member, f"{kind}.create", doc["id"], {"title": body.title})
    return {"id": doc["id"]}


@router.put("/content/{kind}/{cid}")
async def update_content(kind: Literal["announcements", "posts"], cid: str, request: Request, member: dict = Depends(STAFF_DEP)):
    body = CONTENT[kind].model_validate(await request.json())
    if (await db[kind].update_one({"id": cid}, {"$set": {**body.model_dump(), "updated_at": now_iso()}})).matched_count == 0:
        raise HTTPException(404, "Not found")
    await audit(member, f"{kind}.update", cid)
    return {"ok": True}


@router.post("/content/{kind}/{cid}/archive")
async def archive_content(kind: Literal["announcements", "posts"], cid: str, member: dict = Depends(STAFF_DEP)):
    await db[kind].update_one({"id": cid}, {"$set": {"archived": True, "active": False, "published": False}})
    await audit(member, f"{kind}.archive", cid)
    return {"ok": True}


# ---------- settings, API monitor, jobs, backups, audit ----------
class SettingsIn(Strict):
    free_daily_count: int | None = Field(None, ge=0, le=50)
    min_probability: int | None = Field(None, ge=70, le=99)
    payhero_channel_id: int | None = None
    fetch_days_ahead: int | None = Field(None, ge=0, le=3)
    auto_publish: bool | None = None


@router.get("/settings")
async def read_settings(admin: dict = Depends(ADMIN)):
    return await get_settings()


@router.patch("/settings")
async def write_settings(body: SettingsIn, admin: dict = Depends(ADMIN)):
    upd = body.model_dump(exclude_unset=True)
    await db.settings.update_one({"key": "general"}, {"$set": upd}, upsert=True)
    await audit(admin, "settings.update", "general", upd)
    return await get_settings()


@router.get("/system")
async def system(admin: dict = Depends(ADMIN)):
    since = (now() - timedelta(hours=24)).isoformat()
    calls = {}
    for prov in ("footystats", "payhero"):
        ok = await db.api_calls.count_documents({"provider": prov, "ok": True, "at": {"$gte": since}})
        bad = await db.api_calls.count_documents({"provider": prov, "ok": False, "at": {"$gte": since}})
        last = await db.api_calls.find_one({"provider": prov}, {"_id": 0}, sort=[("at", -1)])
        calls[prov] = {"ok_24h": ok, "errors_24h": bad, "last": last}
    channels, ch_err = [], None
    try:
        from payments import payhero
        channels = (await payhero("GET", "/api/v2/payment_channels", params={"is_active": "true"})).get("payment_channels", [])
    except HTTPException as e:
        ch_err = e.detail
    meta = {m["key"]: m for m in await db.meta.find({"key": {"$in": ["footystats_last_run", "footystats_last_error", "last_backup"]}}, {"_id": 0}).to_list(10)}
    return {"keys": {k: bool(os.environ.get(k)) for k in ("FOOTYSTATS_API_KEY", "PAYHERO_BASIC_TOKEN", "PAYHERO_CHANNEL_ID", "EMERGENT_LLM_KEY", "PREDICTION_ENC_KEY")},
            "calls": calls, "channels": [{k: c.get(k) for k in ("id", "channel_type", "short_code", "account_number", "description", "is_active")} for c in channels],
            "channels_error": ch_err, "meta": meta,
            "recent_errors": await db.api_calls.find({"ok": False}, {"_id": 0}).sort("at", -1).to_list(15)}


@router.post("/jobs/{job}")
async def run_job(job: str, request: Request, admin: dict = Depends(ADMIN)):
    jobs = request.app.state.jobs
    if job not in jobs:
        raise HTTPException(404, "Unknown job")
    await jobs[job]()
    await audit(admin, "job.run", job)
    return {"ok": True, "meta": await db.meta.find({}, {"_id": 0}).to_list(20)}


@router.get("/backups")
async def list_backups(admin: dict = Depends(ADMIN)):
    from server import BACKUP_DIR
    return [{"file": p.name, "size": p.stat().st_size} for p in sorted(BACKUP_DIR.glob("backup-*.json.gz"), reverse=True)] if BACKUP_DIR.exists() else []


@router.post("/backups")
async def make_backup(request: Request, admin: dict = Depends(ADMIN)):
    name = await request.app.state.backup()
    await audit(admin, "backup.create", name)
    return {"file": name}


@router.get("/audit")
async def audit_logs(q: str | None = None, skip: int = 0, limit: int = Query(50, le=200), admin: dict = Depends(ADMIN)):
    f = {"$or": [{"action": {"$regex": q, "$options": "i"}}, {"actor": {"$regex": q, "$options": "i"}}, {"target": q}]} if q else {}
    return await page("audit_logs", f, ("at", -1), skip, limit)
