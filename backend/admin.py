import os
import re
from datetime import datetime, timedelta, timezone
from typing import Literal, get_args
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from admin_access import admin_accounts
from core import (staff_change, active_filter, FOOTBALL_MAX_DAYS, IN_ENV, audit, db, deleted_member_key, get_settings, new_id, notify, now, now_iso, rate_limit,
                  require_role, seal, unseal)
from fixtures import satisfies
from reporting import metrics, payment_total, visible
from jobs import enqueue

router = APIRouter(prefix="/api/admin")
TZ = ZoneInfo("Africa/Nairobi")
ADMIN = require_role("admin")
SECRET_FIELDS = ("pick", "label", "odds", "basis", "analysis", "highlights", "alternatives")


class AdminEmail(BaseModel):
    email: str = Field(min_length=3, max_length=254)


@router.post("/auth/check", dependencies=[Depends(rate_limit("admin-email", 10, 600))])
async def check_email(body: AdminEmail):
    accounts = admin_accounts()
    if not accounts:
        raise HTTPException(503, "Admin sign-in is not configured")
    if not body.email.isascii() or body.email.strip().lower() not in accounts.values():
        raise HTTPException(403, "Use an authorized admin email")
    return {"allowed": True}


# ---------- public views (also used by server.py) ----------
def view_prediction(p: dict, sports: set, full: bool = False) -> dict:
    # Older imports may still carry a free tier. Always enforce access by sport.
    locked = p["sport"] not in sports
    out = {k: p.get(k) for k in ("id", "sport", "league", "country", "home", "away", "kickoff", "date", "market", "tier",
                                 "result", "ft", "source", "home_logo", "away_logo", "league_logo")}
    out.update(tier="premium", locked=locked)
    if locked:
        return out
    s = unseal(p.get("secret"))
    out.update({"probability": p.get("probability"), "pick": s.get("pick"), "label": s.get("label"), "odds": s.get("odds")})
    out["highlights"] = s.get("highlights") or []
    if s.get("recent_form"):
        out["recent_form"] = True
    if full:
        out.update({k: s.get(k) for k in ("basis", "analysis", "alternatives")})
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
    return {k: j.get(k) for k in ("id", "provider", "name", "prize", "opens_at", "closes_at", "tier", "result_summary")} | {"locked": locked, "fixtures": fx}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


async def page(col, q: dict, sort, skip: int, limit: int, proj=None):
    total = await db[col].count_documents(q)
    items = await db[col].find(q, proj or {"_id": 0}).sort(*sort).skip(skip).limit(limit).to_list(limit)
    return {"total": total, "items": items}


# ---------- overview / analytics ----------
@router.get("/overview")
async def overview(member: dict = Depends(ADMIN)):
    since = (now() - timedelta(days=29)).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    end = now().astimezone(TZ).date()
    period = {"$gte": (end - timedelta(days=29)).isoformat(), "$lte": end.isoformat()}
    rev_by_day: dict = {}
    by_pkg: dict = {}
    if member["role"] == "admin":
        for p in await db.payments.report({"status": "success", "created_at": {"$gte": since}},
                "left(body->>'created_at',10) AS day, body->>'package' AS pkg, sum((body->>'amount')::numeric) AS value",
                "GROUP BY 1, 2"):
            d, pkg = p["day"], p["pkg"]
            rev_by_day[d] = rev_by_day.get(d, 0) + p["value"]
            by_pkg[pkg] = by_pkg.get(pkg, 0) + p["value"]
    signups = dict(await db.users.report({**IN_ENV, "created_at": {"$gte": since}},
                                         "left(body->>'created_at',10), count(*)", "GROUP BY 1"))
    days = [(now() - timedelta(days=i)).date().isoformat() for i in range(29, -1, -1)]
    acc = {}
    totals = await db.predictions.report({"date": period, "result": {"$in": ["won", "lost"]}, **visible()},
        "body->>'sport' AS sport, count(*) FILTER (WHERE body->>'result'='won') AS wins, count(*) AS settled",
        "GROUP BY 1")
    by_sport = {r["sport"]: (r["wins"], r["settled"] - r["wins"]) for r in totals}
    for sp in ("football", "basketball"):
        w, losses = by_sport.get(sp, (0, 0))
        acc[sp] = {"won": w, "lost": losses, "accuracy": round(w / (w + losses) * 100) if w + losses else None}
    statuses = ("success", "queued", "failed")
    payments = dict(await db.payments.report({"created_at": {"$gte": since}, "status": {"$in": list(statuses)}},
                                             "body->>'status', count(*)", "GROUP BY 1"))
    out = {
        "users": await db.users.count_documents(IN_ENV),
        "awaiting_access": await db.payments.count_documents({"status": "success", "$or": [{"activated": {"$ne": True}}, {"fulfillment": "review"}]}),
        "active_subscribers": (await db.subscriptions.report(active_filter(), "count(DISTINCT body->'user_id')"))[0][0],
        "predictions_today": await db.predictions.count_documents({"date": end.isoformat(), **visible()}),
        "pending_results": await db.predictions.count_documents({"result": "pending", "kickoff": {"$lt": now_iso()}, **visible()}),
        "accuracy": acc, "signups": [{"day": d[5:], "n": signups.get(d, 0)} for d in days],
        "payments_by_status": {s: payments.get(s, 0) for s in statuses},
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
    tier: Literal["premium"] = "premium"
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
    tier: Literal["premium"] = "premium"
    status: Literal["draft", "published", "archived"] | None = None
    publish_at: datetime | None = None


class ResultIn(Strict):
    ft: str | None = Field(None, pattern=r"^\d{1,3}\s*-\s*\d{1,3}$")
    result: Literal["won", "lost", "void", "pending"] | None = None


@router.get("/predictions")
async def list_predictions(sport: str | None = None, status: str | None = None, result: str | None = None, source: str | None = None,
                           date: str | None = None, q: str | None = None, skip: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=200),
                           member: dict = Depends(ADMIN)):
    f: dict = {k: v for k, v in {"sport": sport, "status": status, "result": result, "source": source, "date": date}.items() if v}
    if q:
        f["$or"] = [{"home": {"$contains": q}}, {"away": {"$contains": q}}, {"league": {"$contains": q}}]
    data = await page("predictions", f, ("kickoff", -1), skip, limit)
    for p in data["items"]:
        fields = unseal(p.pop("secret", None))
        p.update({k: fields.get(k) for k in SECRET_FIELDS})
    return data


def _split(d: dict):
    sec = {k: d.pop(k) for k in SECRET_FIELDS if k in d}
    if "kickoff" in d and d["kickoff"]:
        d["date"] = d["kickoff"].astimezone(TZ).date().isoformat()
        d["kickoff"] = d["kickoff"].astimezone(timezone.utc).isoformat()
    if d.get("publish_at"):
        d["publish_at"] = d["publish_at"].astimezone(timezone.utc).isoformat()
    return d, sec


@router.post("/predictions")
async def create_prediction(body: PredIn, member: dict = Depends(ADMIN)):
    d, sec = _split(body.model_dump())
    doc = {**d, "id": new_id(), "source": "manual", "result": "pending", "secret": seal(sec),
           "created_by": member["user_id"], "created_at": now_iso(), "updated_at": now_iso()}
    await db.predictions.insert_one(dict(doc))
    await audit(member, "prediction.create", doc["id"], {"sport": d["sport"], "match": f"{d['home']} vs {d['away']}"})
    return {"id": doc["id"]}


@router.patch("/predictions/{pid}")
async def update_prediction(pid: str, body: PredPatch, member: dict = Depends(ADMIN)):
    p = await db.predictions.find_one({"id": pid}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    d, sec = _split(body.model_dump(exclude_unset=True))
    if p.get("result") in ("won", "lost") and sec:
        original = unseal(p.get("secret"))
        if any(original.get(k) != v for k, v in sec.items()):
            raise HTTPException(409, "Reopen the result before changing a settled pick")
    upd = {**d, "updated_at": now_iso(), "staff_edited": True}
    for key in ("home", "away", "league"):
        if key in d and d[key] != p.get(key):
            upd[key + "_logo"] = None
    if sec:
        original = unseal(p.get("secret"))
        if not original:
            raise HTTPException(409, "Cannot edit unreadable prediction")
        upd["secret"] = seal({**original, **sec})
    await db.predictions.update_one({"id": pid}, {"$set": upd})
    await db.analyses.delete_one({"match_id": pid})
    await audit(member, "prediction.update", pid, {"fields": sorted(list(d) + list(sec))})
    return {"ok": True}


@router.post("/predictions/{pid}/result")
async def set_result(pid: str, body: ResultIn, member: dict = Depends(ADMIN)):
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
    if "result" not in upd:
        raise HTTPException(422, "Enter a score or result")
    fields = unseal(p.get("secret"))
    if upd["result"] in ("won", "lost") and not fields.get("pick"):
        raise HTTPException(409, "Unreadable pick")
    upd["metrics"] = metrics(fields, upd["result"])
    if upd["result"] == "pending":
        upd.update(ft=None, settled_at=None)
    await db.predictions.update_one({"id": pid}, {"$set": upd})
    await audit(member, "prediction.result", pid, {"previous": p.get("result"), "previous_ft": p.get("ft"), "ft": upd.get("ft"), "result": upd.get("result")})
    return {"ok": True, "result": upd.get("result")}


# ---------- jackpots ----------
JackpotProvider = Literal["sportpesa", "betika", "mozzart"]
JACKPOT_PROVIDERS = get_args(JackpotProvider)


def infer_provider(name: str) -> str | None:
    """Only identify older tickets when exactly one provider is named."""
    compact = re.sub(r"[^a-z]", "", name.lower()).replace("mozart", "mozzart")
    matches = [key for key in JACKPOT_PROVIDERS if key in compact]
    return matches[0] if len(matches) == 1 else None


class JFixture(Strict):
    home: str = Field(min_length=1, max_length=80)
    away: str = Field(min_length=1, max_length=80)
    league: str = ""
    kickoff: str = ""
    pick: str = Field(min_length=1, max_length=6)
    insight: str = Field("", max_length=320)
    odds: float | None = Field(None, gt=1, le=1000)
    ft: str | None = None
    outcome: Literal["pending", "won", "lost", "void"] = "pending"


class JackpotIn(Strict):
    provider: JackpotProvider | None = None
    name: str = Field(min_length=1, max_length=80)
    prize: str = Field("", max_length=60)
    opens_at: str = ""
    closes_at: str = ""
    tier: Literal["free", "premium"] = "premium"
    status: Literal["draft", "published", "archived"] = "draft"
    result_summary: str = Field("", max_length=120)
    fixtures: list[JFixture] = Field(min_length=1, max_length=30)

    @field_validator("opens_at", "closes_at")
    @classmethod
    def schedule_time(cls, value):
        if not value:
            return ""
        try:
            stamp = datetime.fromisoformat(value)
        except ValueError:
            raise ValueError("Enter a valid date and time")
        if not stamp.tzinfo:
            raise ValueError("Include a time zone for jackpot dates")
        return stamp.astimezone(timezone.utc).isoformat()

    @model_validator(mode="after")
    def valid_window(self):
        if self.opens_at and self.closes_at and self.opens_at >= self.closes_at:
            raise ValueError("Closing time must be after opening time")
        return self


def _jdoc(body: JackpotIn) -> dict:
    d = body.model_dump()
    if not body.provider:
        d["provider"] = infer_provider(body.name)
    # An analyst's explanation can reveal the pick, so protect both together.
    picks = [{"pick": f.pop("pick"), "odds": f.pop("odds"), "insight": f.pop("insight").strip()}
             for f in d["fixtures"]]
    if not d["result_summary"] and all(f["outcome"] != "pending" for f in d["fixtures"]):
        d["result_summary"] = " · ".join(f"{sum(f['outcome'] == key for f in d['fixtures'])} {key}" for key in ("won", "lost", "void"))
    return {**d, "secret": seal({"picks": picks}), "updated_at": now_iso()}


@router.get("/jackpots")
async def list_jackpots(provider: JackpotProvider | None = None, member: dict = Depends(ADMIN)):
    query: dict = {"status": {"$ne": "archived"}}
    if provider:
        query["provider"] = provider
    items = await db.jackpots.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)
    out = []
    for j in items:
        picks = unseal(j.pop("secret", None)).get("picks", [])
        j["fixtures"] = [{**f, **(picks[i] if i < len(picks) else {})} for i, f in enumerate(j["fixtures"])]
        out.append(j)
    return out


@router.post("/jackpots")
async def create_jackpot(body: JackpotIn, member: dict = Depends(ADMIN)):
    doc = {**_jdoc(body), "id": new_id(), "created_at": now_iso(), "created_by": member["user_id"]}
    await db.jackpots.insert_one(dict(doc))
    await audit(member, "jackpot.create", doc["id"], {"name": body.name})
    return {"id": doc["id"]}


@router.put("/jackpots/{jid}")
async def update_jackpot(jid: str, body: JackpotIn, member: dict = Depends(ADMIN)):
    async with db.transaction() as conn:
        await db.lock(conn, "jackpot:" + jid)
        current = await db.jackpots.find_one({"id": jid})
        if not current:
            raise HTTPException(404, "Jackpot not found")
        # Older editors may omit the provider or opening time when recording results.
        changes = body.model_dump()
        for field in ("provider", "opens_at", "closes_at"):
            if field not in body.model_fields_set and field in current:
                changes[field] = current[field]
        try:
            doc = _jdoc(JackpotIn.model_validate(changes))
        except ValidationError as exc:
            raise HTTPException(422, exc.errors()[0]["msg"])
        await db.jackpots.update_one({"id": jid}, {"$set": doc})
        await db.analyses.delete_one({"match_id": f"jackpot:{jid}"})
        await audit(member, "jackpot.update", jid, {"status": body.status})
    return {"ok": True}


@router.delete("/jackpots/{jid}")
async def delete_jackpot(jid: str, member: dict = Depends(ADMIN)):
    async with db.transaction() as conn:
        await db.lock(conn, "jackpot:" + jid)
        ticket = await db.jackpots.find_one({"id": jid})
        if not ticket:
            raise HTTPException(404, "Jackpot not found")
        await db.jackpots.delete_one({"id": jid})
        await db.analyses.delete_one({"match_id": f"jackpot:{jid}"})
        await audit(member, "jackpot.delete", jid, {"name": ticket["name"], "provider": ticket.get("provider")})
    return {"ok": True}


# ---------- users & subscriptions ----------
@router.get("/users")
async def list_users(q: str | None = None, role: str | None = None, skip: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=200), admin: dict = Depends(ADMIN)):
    f: dict = dict(IN_ENV)
    admins = admin_accounts()
    if role == "admin":
        f["user_id"] = {"$in": list(admins)}
    elif role == "member" and admins:
        f["user_id"] = {"$nin": list(admins)}
    if q:
        f["$or"] = [{"email": {"$contains": q}}, {"phone": {"$contains": q}}, {"name": {"$contains": q}}]
    data = await page("users", f, ("created_at", -1), skip, limit)
    ids = [u["user_id"] for u in data["items"]]
    subs = await db.subscriptions.find({"user_id": {"$in": ids}, **active_filter()}, {"_id": 0}).to_list(None)
    for u in data["items"]:
        u["can_delete"] = u["user_id"] != admin["user_id"] and u["user_id"] not in admins and u.get("role") != "admin"
        u["role"] = "admin" if u["user_id"] in admins else "member"
        u["subscriptions"] = [s for s in subs if s["user_id"] == u["user_id"]]
    data["roles"] = ["member", "admin"]
    return data


@router.get("/users/{user_id}/subscriptions")
async def subscription_history(user_id: str, skip: int = Query(0, ge=0), admin: dict = Depends(ADMIN)):
    if not await db.users.find_one({"user_id": user_id, **IN_ENV}):
        raise HTTPException(404, "User not found")
    return await page("subscriptions", {"user_id": user_id}, ("created_at", -1), skip, 10)


class DisableIn(Strict):
    disabled: bool


@router.patch("/users/{user_id}/status")
async def set_disabled(user_id: str, body: DisableIn, admin: dict = Depends(ADMIN)):
    async with staff_change(admin):
        if user_id == admin["user_id"]:
            raise HTTPException(409, "You can't disable yourself")
        changed = await db.users.update_one({"user_id": user_id, **IN_ENV}, {"$set": {"disabled": body.disabled}})
        if not changed.matched_count:
            raise HTTPException(404, "User not found")
        await audit(admin, "user.disable" if body.disabled else "user.enable", user_id)
        return {"ok": True}


@router.delete("/users/{user_id}")
async def delete_user(user_id: str, admin: dict = Depends(ADMIN)):
    if user_id == admin["user_id"] or user_id in admin_accounts():
        raise HTTPException(409, "Admin accounts cannot be deleted")
    async with staff_change(admin), db.transaction() as conn:
        key = deleted_member_key(user_id)
        await db.lock(conn, key)
        target = {"user_id": user_id, **IN_ENV}
        user = await db.users.find_one(target)
        if not user:
            raise HTTPException(404, "User not found")
        if user.get("role") == "admin":
            raise HTTPException(409, "Admin accounts cannot be deleted")
        if user.get("auth_provider") == "onfon" and user.get("phone"):
            from phone_auth import digest, enabled
            if enabled():
                await db.lock(conn, "member-phone:" + digest(user["phone"]))
        stamp = now_iso()
        await db.meta.insert_one({"key": key, "deleted_at": stamp})
        await db.leases.delete_many({"user_id": user_id})
        await db.notifications.delete_many({"user_id": user_id})
        await db.subscriptions.update_many(
            {"user_id": user_id, "revoked": {"$ne": True}, "expires_at": {"$gt": stamp}},
            {"$set": {"revoked": True, "revoked_at": stamp}, "$unset": {"sms_due": ""}})
        await db.users.delete_one(target)
        await audit(admin, "user.delete", user_id)
    return {"ok": True}


class GrantIn(Strict):
    package_id: str
    days: int | None = Field(None, ge=1, le=366)
    reason: str = Field(min_length=3, max_length=200)


@router.post("/users/{user_id}/grant")
async def grant(user_id: str, body: GrantIn, admin: dict = Depends(ADMIN)):
    pkg = await db.packages.find_one({"id": body.package_id}, {"_id": 0})
    if not pkg or not pkg["sports"]:
        raise HTTPException(404, "Not found")
    days = body.days or int(pkg["days"]) or 1
    sub = {"id": new_id(), "user_id": user_id, "package_id": pkg["id"], "package": pkg["name"], "sports": pkg["sports"],
           "starts_at": now_iso(), "expires_at": (now() + timedelta(days=days)).isoformat(), "source": "admin",
           "granted_by": admin["user_id"], "reason": body.reason, "created_at": now_iso()}
    sub["sms_due"] = sub["starts_at"]
    async with db.transaction() as conn:
        await db.lock(conn, deleted_member_key(user_id))
        if not await db.users.find_one({"user_id": user_id, **IN_ENV}):
            raise HTTPException(404, "Not found")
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
async def list_payments(status: str | None = None, method: str | None = None, q: str | None = None, skip: int = Query(0, ge=0),
                        start: str | None = None, end: str | None = None, limit: int = Query(50, ge=1, le=200), admin: dict = Depends(ADMIN)):
    f: dict = {k: v for k, v in {"status": status, "method": method}.items() if v}
    if q:
        f["$or"] = [{"phone": {"$contains": q}}, {"mpesa_code": q.upper()}, {"reference": q}, {"user_id": q}]
    if start or end:
        try:
            bounds = {}
            if start:
                bounds["$gte"] = datetime.strptime(start, "%Y-%m-%d").replace(tzinfo=TZ).astimezone(timezone.utc).isoformat()
            if end:
                bounds["$lt"] = (datetime.strptime(end, "%Y-%m-%d").replace(tzinfo=TZ) + timedelta(days=1)).astimezone(timezone.utc).isoformat()
            f["created_at"] = bounds
        except ValueError:
            raise HTTPException(422, "Enter a valid calendar date")
    data = await page("payments", f, ("created_at", -1), skip, limit, {"_id": 0, "ip": 0})
    data["sum_success"] = await payment_total(f)
    return data


@router.post("/payments/{pid}/verify")
async def reverify(pid: str, admin: dict = Depends(ADMIN)):
    from payments import _mark, payhero
    p = await db.payments.find_one({"id": pid}, {"_id": 0})
    if not p or not (p.get("reference") or p.get("mpesa_code")):
        raise HTTPException(404, "No provider reference to check")
    st = await payhero("GET", "/api/v2/transaction-status", params={"reference": p.get("reference") or p["mpesa_code"]})
    if p["status"] == "success":
        from fulfillment import activate
        from payments import hosted_receipt, verified_code
        if p.get("method") == "stk":
            verified_code(st, p["amount"], p.get("phone"), p.get("channel"), p)
        elif p.get("method") == "hosted":
            hosted_receipt(p, st)
        elif st.get("status") != "SUCCESS" or not p.get("mpesa_code") or p["mpesa_code"] not in (
                st.get("third_party_reference"), st.get("provider_reference")):
            raise HTTPException(409, "Provider verification failed")
        if not await activate(p):
            raise HTTPException(409, "Review package terms before granting access")
    else:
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

    @model_validator(mode="after")
    def validate_paid(self):
        if self.price and (not self.days or not self.sports or len(set(self.sports)) != len(self.sports)):
            raise ValueError("Paid plans need a positive duration and distinct sports")
        return self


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


CONTENT: dict[str, type[Strict]] = {"announcements": AnnIn, "posts": PostIn}


async def content_input(kind, request):
    try:
        return CONTENT[kind].model_validate(await request.json())
    except (ValidationError, ValueError):
        raise HTTPException(422, "Check the content fields and length limits")


@router.get("/content/{kind}")
async def list_content(kind: Literal["announcements", "posts"], member: dict = Depends(ADMIN)):
    return await db[kind].find({"archived": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).to_list(200)


@router.post("/content/{kind}")
async def create_content(kind: Literal["announcements", "posts"], request: Request, member: dict = Depends(ADMIN)):
    body = await content_input(kind, request)
    doc = {**body.model_dump(), "id": new_id(), "created_at": now_iso(), "created_by": member["user_id"]}
    await db[kind].insert_one(dict(doc))
    await audit(member, f"{kind}.create", doc["id"], {"title": doc["title"]})
    return {"id": doc["id"]}


@router.put("/content/{kind}/{cid}")
async def update_content(kind: Literal["announcements", "posts"], cid: str, request: Request, member: dict = Depends(ADMIN)):
    body = await content_input(kind, request)
    if (await db[kind].update_one({"id": cid}, {"$set": {**body.model_dump(), "updated_at": now_iso()}})).matched_count == 0:
        raise HTTPException(404, "Not found")
    await audit(member, f"{kind}.update", cid)
    return {"ok": True}


@router.post("/content/{kind}/{cid}/archive")
async def archive_content(kind: Literal["announcements", "posts"], cid: str, member: dict = Depends(ADMIN)):
    await db[kind].update_one({"id": cid}, {"$set": {"archived": True, "active": False, "published": False}})
    await audit(member, f"{kind}.archive", cid)
    return {"ok": True}


# ---------- settings, API monitor, jobs, backups, audit ----------
class SettingsIn(Strict):
    free_daily_count: Literal[0] = 0
    min_probability: int | None = Field(None, ge=70, le=99)
    payhero_channel_id: int | None = None
    fetch_days_ahead: int | None = Field(None, ge=0, le=3)
    football_days_ahead: int | None = Field(None, ge=0, le=FOOTBALL_MAX_DAYS)
    auto_publish: bool | None = None


@router.get("/settings")
async def read_settings(admin: dict = Depends(ADMIN)):
    return await get_settings()


@router.patch("/settings")
async def write_settings(body: SettingsIn, admin: dict = Depends(ADMIN)):
    upd = body.model_dump(exclude_unset=True)
    if any(v is None and k != "payhero_channel_id" for k, v in upd.items()):
        raise HTTPException(422, "Settings cannot be empty")
    await db.settings.update_one({"key": "general"}, {"$set": upd}, upsert=True)
    await audit(admin, "settings.update", "general", upd)
    return await get_settings()


@router.get("/system")
async def system(admin: dict = Depends(ADMIN)):
    since = now() - timedelta(hours=24)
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
    return {"jobs": await db.cron_runs.find({}, {"_id": 0, "lease": 0}).sort("at", -1).to_list(20),
            "keys": {**{k: bool(os.environ.get(k)) for k in ("FOOTYSTATS_API_KEY", "PAYHERO_CHANNEL_ID", "EMERGENT_LLM_KEY", "PREDICTION_ENC_KEY")},
                     "PAYHERO_AUTH": bool(os.getenv("PAYHERO_BASIC_TOKEN") or
                                         (os.getenv("PAYHERO_API_USERNAME") and os.getenv("PAYHERO_API_PASSWORD")))},
            "calls": calls, "channels": [{k: c.get(k) for k in ("id", "channel_type", "short_code", "account_number", "description", "is_active")} for c in channels],
            "channels_error": ch_err, "meta": meta,
            "recent_errors": await db.api_calls.find({"ok": False}, {"_id": 0}).sort("at", -1).to_list(15)}


@router.post("/jobs/{job}")
async def run_job(job: str, request: Request, admin: dict = Depends(ADMIN)):
    jobs = request.app.state.jobs
    if job not in jobs:
        raise HTTPException(404, "Unknown job")
    run_id = new_id()
    await enqueue(job, run_id)
    await audit(admin, "job.queued", job, {"run_id": run_id})
    return {"accepted": True, "run_id": run_id}


def separate_backup_worker():
    # The web service cannot access the persistent disk mounted on the worker.
    return bool(os.getenv("VERCEL")) or os.getenv("RUN_WORKER", "1") != "1"


@router.get("/backups")
async def list_backups(admin: dict = Depends(ADMIN)):
    if separate_backup_worker():
        inventory = await db.meta.find_one({"key": "backup_list"})
        return (inventory or {}).get("entries", [])
    from recovery import directory
    return [{"file": p.name, "size": p.stat().st_size} for p in sorted(directory().glob("backup-*.oa"), reverse=True)]


@router.post("/backups")
async def make_backup(request: Request, admin: dict = Depends(ADMIN)):
    if separate_backup_worker():
        return await run_job("backup", request, admin)
    name = await request.app.state.backup()
    await audit(admin, "backup.create", name)
    return {"file": name}


@router.get("/audit")
async def audit_logs(q: str | None = None, skip: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=200), admin: dict = Depends(ADMIN)):
    f: dict = {"$or": [{"action": {"$contains": q}}, {"actor": {"$contains": q}}, {"target": q}]} if q else {}
    return await page("audit_logs", f, ("at", -1), skip, limit)
