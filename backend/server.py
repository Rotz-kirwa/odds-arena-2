import asyncio
from contextlib import asynccontextmanager, suppress
import hmac
import json
from time import monotonic
import logging
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from starlette.middleware.cors import CORSMiddleware  # noqa: E402
from starlette.middleware.gzip import GZipMiddleware  # noqa: E402

import deep_analysis  # noqa: E402
import scoreboard  # noqa: E402
import football_espn  # noqa: E402
import basketball_ticket  # noqa: E402
import subscriber_sms  # noqa: E402
from reporting import backfill, published_jackpots, statistics, visible  # noqa: E402
from jobs import enqueue, worker  # noqa: E402
from clerk_auth import clerk_router, allowed_origins  # noqa: E402
from core import (active_filter, FOOTBALL_MAX_DAYS, STAFF, active_sports, client_ip, current_member, db, get_settings, hit, new_id,  # noqa: E402
                  now, now_iso, optional_member, rate_limit, unseal)
from footystats import fetch_and_generate, refresh_football, settle_footystats  # noqa: E402
from recovery import backup  # noqa: E402
from payments import reconcile_queued, router as pay_router  # noqa: E402
from admin import JACKPOT_PROVIDERS, JackpotProvider, infer_provider, router as admin_router, view_prediction, view_jackpot  # noqa: E402
from welcome import router as welcome_router  # noqa: E402
from phone_auth import router as phone_router  # noqa: E402
from blog_news import refresh_news, router as blog_router  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
log = logging.getLogger("server")
logging.getLogger("httpx").setLevel(logging.WARNING)
TZ = ZoneInfo("Africa/Nairobi")

SPORTS = ["football", "basketball", "jackpots"]
FOOTBALL_FEATURES = [
    "All Premium Football Predictions",
    "Detailed Match Analysis & Highlights",
    "Advanced AI Deep Analysis",
    "90%+ AI Confidence-Filtered Picks",
    "Daily Predictions & Performance Tracking",
]
BASKETBALL_FEATURES = [
    "All Premium Basketball Predictions",
    "In-Depth Game Analysis",
    "Player & Team Performance Insights",
    "Over/Under & Point Spread Predictions",
    "Expert-Curated Daily Pick",
]
JACKPOT_NAME = "Jackpot Premium Package"
JACKPOT_FEATURES = [
    "Betika, SportPesa & Mozzart Jackpot Predictions",
    "Advanced AI Insights & Deep Analysis",
    "Detailed Match-by-Match Breakdown",
    "Multi-Outcome Probability Analysis",
    "Expert-Curated Jackpot Selections",
]
DEFAULT_PACKAGES = [
    {"slug": "daily-football", "name": "Football Daily", "price": 50, "days": 1, "sports": ["football"], "features": FOOTBALL_FEATURES, "sort": 1},
    {"slug": "daily-basketball", "name": "Basketball Daily", "price": 40, "days": 1, "sports": ["basketball"], "features": BASKETBALL_FEATURES, "sort": 2},
    {"slug": "daily-jackpot", "name": JACKPOT_NAME, "price": 30, "days": 1, "sports": ["jackpots"], "features": JACKPOT_FEATURES, "sort": 3},
    {"slug": "weekly", "name": "Weekly All-Access", "price": 500, "days": 7, "sports": SPORTS, "features": ["Football + Basketball + Jackpots", "Priority support"], "sort": 4, "badge": "BEST VALUE"},
    {"slug": "monthly", "name": "Monthly All-Access", "price": 1000, "days": 30, "sports": SPORTS, "features": ["Football + Basketball + Jackpots", "VIP support", "Exclusive tips"], "sort": 5},
]


async def migrate():
    async with db.transaction() as conn:
        await db.initialize()
        await db.lock(conn, "startup")
        await seed()


async def seed():
    if not await db.meta.find_one({"key": "premium_predictions_v1"}):
        await db.predictions.update_many({"tier": "free", "sport": {"$in": ["football", "basketball"]}},
                                         {"$set": {"tier": "premium"}})
        await db.settings.update_one({"key": "general"}, {"$set": {"free_daily_count": 0}})
        await db.meta.insert_one({"key": "premium_predictions_v1", "at": now_iso()})
    if not await db.meta.find_one({"key": "migration_v2"}):
        # v2: legacy demo `matches` collection is no longer read; old Daraja records are archived, not deleted.
        await db.payments.update_many({"user_id": {"$exists": False}}, {"$set": {"archived": True, "status": "legacy"}})
        await db.meta.insert_one({"key": "migration_v2", "at": now_iso()})
    if await db.packages.count_documents({}) == 0:
        for p in DEFAULT_PACKAGES:
            await db.packages.update_one({"_id": "default:" + str(p["slug"])},
                {"$setOnInsert": {"id": new_id(), "active": True, "created_at": now_iso(), **p}}, upsert=True)


    if not await db.meta.find_one({"key": "pricing_v1"}):
        # Upgrade existing catalogs once, preserving subsequent admin edits and payment history.
        await db.packages.update_one({"slug": "daily-jackpot", "price": 60}, {"$set": {"price": 30}})
        await db.packages.update_one({"slug": "free", "price": 0}, {"$set": {"active": False}})
        await db.meta.insert_one({"key": "pricing_v1", "at": now_iso()})

    if not await db.meta.find_one({"key": "football_features_v2"}):
        # Only upgrade the original catalog copy. Preserve custom features and prices.
        await db.packages.update_one(
            {"slug": "daily-football", "sports": ["football"],
             "features": ["All premium football predictions", "Match analysis & highlights"]},
            {"$set": {"features": FOOTBALL_FEATURES}},
        )
        await db.meta.insert_one({"key": "football_features_v2", "at": now_iso()})

    if not await db.meta.find_one({"key": "basketball_jackpot_copy_v1"}):
        await db.packages.update_one(
            {"slug": "daily-basketball", "sports": ["basketball"],
             "features": ["Premium basketball predictions", "NBA & international"]},
            {"$set": {"features": BASKETBALL_FEATURES}},
        )
        await db.packages.update_one(
            {"slug": "daily-jackpot", "sports": ["jackpots"],
             "features": ["Premium jackpot tickets", "Expert selections"]},
            {"$set": {"features": JACKPOT_FEATURES}},
        )
        await db.packages.update_one(
            {"slug": "daily-jackpot", "name": "Jackpot Daily", "sports": ["jackpots"]},
            {"$set": {"name": JACKPOT_NAME}},
        )
        await db.meta.insert_one({"key": "basketball_jackpot_copy_v1", "at": now_iso()})

    if not await db.meta.find_one({"key": "jackpot_providers_v1"}):
        async for ticket in db.jackpots.find({"provider": None}, {"id": 1, "name": 1}):
            provider = infer_provider(ticket.get("name", ""))
            if provider:
                await db.jackpots.update_one({"id": ticket["id"], "provider": None}, {"$set": {"provider": provider}})
        await db.meta.insert_one({"key": "jackpot_providers_v1", "at": now_iso()})

    if not await db.meta.find_one({"key": "reporting_v1"}):
        await backfill()
        await db.meta.update_one({"key": "reporting_v1"}, {"$set": {"at": now_iso()}}, upsert=True)


@asynccontextmanager
async def lifespan(app):
    await db.start()
    app.state.stats_lock = asyncio.Lock()
    app.state.stats_snapshot = None
    tasks = []
    try:
        await migrate()
        if not os.getenv("VERCEL") and os.getenv("RUN_WORKER", "1") == "1":
            tasks.append(asyncio.create_task(worker(JOBS)))
        if not os.getenv("VERCEL") and os.getenv("BLOG_AUTO_REFRESH", "1") == "1":
            tasks.append(asyncio.create_task(refresh_news()))
        if not os.getenv("VERCEL") and subscriber_sms.enabled():
            tasks.append(asyncio.create_task(subscriber_sms.run()))
        if not os.getenv("VERCEL") and scoreboard.enabled():
            tasks.append(asyncio.create_task(scoreboard.run()))
        if (not os.getenv("VERCEL") and (os.getenv("FOOTYSTATS_API_KEY") or football_espn.enabled())
                and os.getenv("FOOTYSTATS_AUTO_REFRESH", "1") == "1"):
            tasks.append(asyncio.create_task(refresh_football()))
        yield
    finally:
        for task in tasks:
            task.cancel()
        for task in tasks:
            with suppress(asyncio.CancelledError):
                await task
        await db.close()


app = FastAPI(title="Odds Arena API", lifespan=lifespan)
api = APIRouter(prefix="/api")

# Only identity-independent GETs are eligible for shared caching.
PUBLIC_TTL = {"/api/stats": 15, "/api/announcements": 15, "/api/posts": 30,
              "/api/blog/news": 30, "/api/packages": 15}
COMPRESS = {*PUBLIC_TTL, "/api/results", "/api/predictions", "/api/jackpots", "/api/jackpots/providers"}


class ReadCompression(GZipMiddleware):
    async def __call__(self, scope, receive, send):
        if scope.get("method") == "GET" and scope.get("path") in COMPRESS:
            await super().__call__(scope, receive, send)
        else:
            await self.app(scope, receive, send)


app.add_middleware(ReadCompression, minimum_size=1024, compresslevel=4)


@app.middleware("http")
async def global_limit(request: Request, call_next):
    if request.url.path.startswith("/api/") and not request.url.path.startswith(("/api/cron", "/api/pay/", "/api/__clerk")):
        if not await hit(f"global:{client_ip(request)}", 300, 60):
            return JSONResponse({"detail": "Too many requests"}, status_code=429,
                                headers={"Cache-Control": "private, no-store"})
    try:
        response = await call_next(request)
    except Exception:
        log.error("Unhandled API error on %s", request.scope.get("route", "unknown"))
        response = JSONResponse({"detail": "Something went wrong"}, status_code=500)
    ttl = PUBLIC_TTL.get(request.url.path)
    if (ttl and request.method == "GET" and response.status_code == 200
            and "authorization" not in request.headers and "cookie" not in request.headers
            and "set-cookie" not in response.headers):
        response.headers["Cache-Control"] = f"public, max-age={ttl}, s-maxage={ttl}"
    elif not request.url.path.startswith("/api/__clerk/"):
        response.headers["Cache-Control"] = "private, no-store"
    return response


def today() -> str:
    return datetime.now(TZ).date().isoformat()


@api.get("", include_in_schema=False)
@api.get("/")
async def root():
    return {"message": "Odds Arena API"}


@api.get("/me")
async def me(member: dict = Depends(current_member)):
    subs = await db.subscriptions.find({"user_id": member["user_id"], **active_filter()},
                                       {"_id": 0}).sort("expires_at", -1).to_list(None)
    unread = await db.notifications.count_documents({"user_id": member["user_id"], "read": False})
    return {"user_id": member["user_id"], "role": member["role"], "email": member.get("email"), "phone": member.get("phone"),
            "name": member.get("name"), "subscriptions": subs, "sports": sorted({s for x in subs for s in x["sports"]}),
            "unread": unread, "staff": member["role"] in STAFF, "sms_picks": subscriber_sms.enabled()}


@api.get("/me/payments")
async def my_payments(member: dict = Depends(current_member)):
    return await db.payments.find({"user_id": member["user_id"]}, {"_id": 0, "ip": 0, "checkout_id": 0, "open_checkout": 0}).sort("created_at", -1).to_list(100)


@api.get("/me/notifications")
async def my_notifications(member: dict = Depends(current_member)):
    items = await db.notifications.find({"user_id": member["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return items


@api.post("/me/notifications/{nid}/read")
async def read_notice(nid: str, member: dict = Depends(current_member)):
    await db.notifications.update_one({"user_id": member["user_id"], "id": nid}, {"$set": {"read": True}})
    return {"ok": True}


@api.get("/me/subscriptions")
async def history(member: dict = Depends(current_member)):
    return await db.subscriptions.find({"user_id": member["user_id"]},
        {"_id": 0, "reason": 0, "granted_by": 0}).sort("created_at", -1).to_list(100)


@api.get("/packages")
async def packages():
    plans = await db.packages.find({"active": True}, {"_id": 0}).sort("sort", 1).to_list(50)
    available = deep_analysis.configured()
    return [deep_analysis.public_package(plan, available) for plan in plans]


@api.get("/announcements")
async def announcements():
    return await db.announcements.find({"active": True}, {"_id": 0, "created_by": 0}).sort("created_at", -1).to_list(5)


@api.get("/posts")
async def posts():
    return await db.posts.find({"published": True}, {"_id": 0, "created_by": 0}).sort("created_at", -1).to_list(50)


async def football_preview(query: dict, sports: set):
    # Match the site's leaguePreview order and return only the six homepage rows.
    columns = "body" if "football" in sports else "body - 'secret' AS body"
    rows = await db.predictions.report(query, columns, """
        ORDER BY body->'date',
          (row_number() OVER (
              PARTITION BY body->'date', coalesce(body->>'country',''), coalesce(body->>'league','')
              ORDER BY body->'kickoff', pk) > 1),
          body->'kickoff', pk LIMIT 6""")
    return {"items": [view_prediction(json.loads(row["body"]), sports) for row in rows]}


@api.get("/predictions")
async def predictions(request: Request, sport: str = Query("football"), day: str | None = Query(None, alias="date"),
                      upcoming: bool = False, days_ahead: int = Query(FOOTBALL_MAX_DAYS, ge=0, le=FOOTBALL_MAX_DAYS),
                      preview: bool = False):
    if sport not in ("football", "basketball", "all"):
        raise HTTPException(400, "Unknown sport")
    if upcoming and (day or sport != "football"):
        raise HTTPException(400, "Upcoming football cannot be combined with a date or another sport")
    if preview and not upcoming:
        raise HTTPException(400, "Preview requires upcoming football")
    member = await optional_member(request)
    sports = await active_sports(member)
    d = day or today()
    published = visible()
    base = now().astimezone(TZ).date()
    horizon = min(days_ahead, (await get_settings())["football_days_ahead"]) if upcoming else 5
    end = (base + timedelta(days=horizon)).isoformat()
    q = {"date": d, **published}
    if upcoming:
        q = {**published, "date": {"$gte": d, "$lte": end}, "result": "pending", "kickoff": {"$gt": now_iso()}}
        if preview:
            return await football_preview({**q, "sport": "football"}, sports)
    selected = {"$in": ["football", "basketball"]} if sport == "all" else sport
    projection = {"_id": 0} if sports else {"_id": 0, "secret": 0}
    items = await db.predictions.find({**q, "sport": selected}, projection).sort("kickoff", 1).to_list(None)
    counts = {s: sum(p["sport"] == s for p in items) if sport in ("all", s)
              else await db.predictions.count_documents({**q, "sport": s}) for s in ("football", "basketball")}
    counts["jackpots"] = await db.jackpots.count_documents(published_jackpots(now()))
    nxt = None
    if not items and not upcoming:
        doc = await db.predictions.find_one({"date": {"$gt": d}, "sport": selected, **published},
                                            {"_id": 0, "date": 1}, sort=[("date", 1)])
        nxt = doc and doc["date"]
    week = {"$gte": (base - timedelta(days=1)).isoformat(), "$lte": (base + timedelta(days=5)).isoformat()}
    dates = await db.predictions.distinct("date", {**published, "sport": selected, "date": week})
    key = "scoreboard" if sport == "basketball" else {"$in": ["footystats_last_run", "espn_football"]}
    feed = await db.meta.find_one({"key": key}, {"_id": 0, "at": 1}, sort=[("at", -1)])
    response = {"date": d, "today": today(), "items": [view_prediction(p, sports) for p in items], "counts": counts,
                "premium": sorted(sports), "next_date": nxt, "available_dates": sorted(dates), "updated": (feed or {}).get("at")}
    if sport == "basketball":
        ticket = await db.meta.find_one({"key": f"{basketball_ticket.KIND}:{d}"})
        response["ticket"] = basketball_ticket.view(ticket, sports) if ticket else None
    return response


@api.get("/predictions/{pid}")
async def prediction(pid: str, request: Request):
    p = await db.predictions.find_one({"id": pid, **visible()}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Prediction not found")
    return view_prediction(p, await active_sports(await optional_member(request)), full=True)


@api.get("/predictions/{pid}/ai", dependencies=[Depends(rate_limit("ai", 10, 60))])
async def prediction_ai(pid: str, request: Request):
    p = await db.predictions.find_one({"id": pid, **visible()}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Prediction not found")
    v = view_prediction(p, await active_sports(await optional_member(request)), full=True)
    if v["locked"]:
        raise HTTPException(403, "Premium required")
    facts = {k: v.get(k) for k in ("sport", "league", "home", "away", "market", "pick", "label", "odds",
                                   "probability", "basis", "analysis", "highlights", "alternatives")}
    return await deep_analysis.analyse(pid, facts, deep_analysis.match_breakdown(v))


@api.get("/jackpots/{jid}/ai", dependencies=[Depends(rate_limit("ai", 10, 60))])
async def jackpot_ai(jid: str, request: Request):
    ticket = await db.jackpots.find_one({"id": jid, **published_jackpots(now())}, {"_id": 0})
    if not ticket:
        raise HTTPException(404, "Ticket not found")
    view = view_jackpot(ticket, await active_sports(await optional_member(request)))
    if view["locked"]:
        raise HTTPException(403, "Premium required")
    fixtures = [{k: f.get(k) for k in ("home", "away", "league", "pick", "odds", "insight")} for f in view["fixtures"]]
    return await deep_analysis.analyse(f"jackpot:{jid}", {"fixtures": fixtures}, deep_analysis.ticket_breakdown(view))


async def upcoming_jackpots(stamp: datetime, provider: JackpotProvider | None = None):
    """Preview the next published round per provider without reading premium content."""
    previews: dict[str, dict] = {}
    query = {"status": "published", "opens_at": {"$gt": stamp.astimezone(timezone.utc).isoformat()},
             "provider": provider or {"$in": list(JACKPOT_PROVIDERS)},
             "fixtures": {"$elemMatch": {"outcome": "pending"}}}
    fields = {k: 1 for k in ("id", "name", "provider", "tier", "prize", "opens_at", "closes_at", "fixtures")}
    fields["_id"] = 0
    async for ticket in db.jackpots.find(query, fields).sort("opens_at", 1):
        key = ticket["provider"]
        if key in previews:
            continue
        fixtures = [{k: f.get(k) for k in ("home", "away", "kickoff")} for f in ticket["fixtures"]]
        previews[key] = {**ticket, "fixtures": fixtures, "scheduled": True, "locked": True}
        if provider or len(previews) == len(JACKPOT_PROVIDERS):
            break
    return previews


@api.get("/jackpots/providers")
async def jackpot_providers(include_upcoming: bool = False):
    """Prefer open tickets, falling back to a scheduled preview when requested."""
    previews: dict[str, dict] = {}
    stamp = now()
    query = {**published_jackpots(stamp), "provider": {"$in": list(JACKPOT_PROVIDERS)},
             "fixtures": {"$elemMatch": {"outcome": "pending"}}}
    if include_upcoming:
        query.pop("opens_at")
    rows = await db.jackpots.report(query, """
        body->>'provider' AS provider, body->>'id' AS id, body->>'name' AS name,
        body->>'prize' AS prize, body->>'opens_at' AS opens_at, body->>'closes_at' AS closes_at,
        jsonb_array_length(body->'fixtures') AS games""",
        "ORDER BY nullif(body->>'closes_at','') ASC NULLS LAST, pk")
    for row in rows:
        card = dict(row)
        provider = card.pop("provider")
        opening = card.pop("opens_at")
        current = previews.get(provider)
        if current and not current.get("scheduled"):
            continue
        try:
            if card["closes_at"] and datetime.fromisoformat(card["closes_at"]) <= stamp:
                continue
            if opening and datetime.fromisoformat(opening) > stamp:
                if not include_upcoming or (current and current["opens_at"] <= opening):
                    continue
                card.update(scheduled=True, opens_at=opening)
        except (TypeError, ValueError):
            continue
        previews[provider] = card
    return previews


@api.get("/jackpots")
async def jackpots(request: Request, provider: JackpotProvider | None = None, include_upcoming: bool = False):
    sports = await active_sports(await optional_member(request))
    stamp = now()
    query = published_jackpots(stamp)
    if provider:
        query["provider"] = provider
    items = await db.jackpots.find(query, {"_id": 0}).sort("closes_at", -1).to_list(20)
    tickets = [view_jackpot(j, sports) for j in items]
    if include_upcoming:
        tickets.extend((await upcoming_jackpots(stamp, provider)).values())
    return tickets


@api.get("/results")
async def results(f: str = Query("all", alias="filter"), limit: int = Query(50, ge=1, le=200), skip: int = Query(0, ge=0)):
    if f == "basketball-jackpots":
        finished = {"kind": basketball_ticket.KIND, "result": {"$in": ["won", "lost", "void"]}}
        tickets = await db.meta.find(finished).sort("date", -1).skip(skip).to_list(limit)
        return {"items": [basketball_ticket.view(t, set()) for t in tickets],
                "total": await db.meta.count_documents(finished)}
    if f == "jackpots":
        qj = {**published_jackpots(now(), include_closed=True), "fixtures": {"$not": {"$elemMatch": {"outcome": "pending"}}}}
        tickets = await db.jackpots.find(qj, {"_id": 0}).sort("closes_at", -1).skip(skip).to_list(limit)
        return {"items": [view_jackpot(j, {"jackpots"}) for j in tickets], "total": await db.jackpots.count_documents(qj)}
    if f not in ("all", "won", "lost", "football", "basketball"):
        raise HTTPException(400, "Invalid results filter")
    q = {**visible(), "result": {"$in": ["won", "lost"]}}
    if f in ("won", "lost"):
        q["result"] = f
    elif f in ("football", "basketball"):
        q["sport"] = f
    items = await db.predictions.find(q, {"_id": 0}).sort("kickoff", -1).skip(skip).limit(limit).to_list(limit)
    out = []
    for p in items:  # settled results are public: reveal the pick after the match
        s = unseal(p.get("secret"))
        out.append({k: p.get(k) for k in ("id", "sport", "league", "home", "away", "kickoff", "date", "ft", "result",
                                           "probability", "market", "home_logo", "away_logo", "league_logo")}
                   | {"pick": s.get("pick"), "label": s.get("label"), "odds": s.get("odds")})
    return {"items": out, "total": await db.predictions.count_documents(q)}


@api.get("/stats")
async def stats(request: Request):
    state = request.app.state
    async with state.stats_lock:
        day = today()
        snapshot = state.stats_snapshot
        if snapshot and snapshot[0] == day and snapshot[1] > monotonic():
            return snapshot[2]
        result = await statistics(day)
        state.stats_snapshot = (day, monotonic() + 10, result)
        return result


async def job_fetch():
    try:
        return await fetch_and_generate()
    finally:
        await football_espn.refresh()


async def job_settle():
    try:
        await football_espn.refresh(results_only=True)
        return await settle_footystats()
    finally:
        await reconcile_queued()


async def job_maintenance():
    if os.getenv("ENABLE_RETENTION") == "1":
        from retention import prune
        await prune(db, apply=True)
    soon = (now() + timedelta(hours=24)).isoformat()
    for s in await db.subscriptions.find({"revoked": {"$ne": True}, "expires_at": {"$gt": now_iso(), "$lt": soon}, "reminded": {"$ne": True}}, {"_id": 0}).to_list(500):
        if await db.subscriptions.find_one({"user_id": s["user_id"], "package_id": s["package_id"],
                                             "revoked": {"$ne": True}, "expires_at": {"$gt": s["expires_at"]}}):
            continue
        from core import notify
        from sms import reminder_sms
        await notify(s["user_id"], "Plan expiring soon", f"{s['package']} ends {s['expires_at'][:16].replace('T', ' ')} UTC. Renew to keep premium tips.")
        await db.subscriptions.update_one({"id": s["id"]}, {"$set": {"reminded": True}})
        await reminder_sms(s)


JOBS = {"backup": backup, "reconcile": reconcile_queued, "footystats-fetch": job_fetch, "settle-results": job_settle, "maintenance": job_maintenance}


@api.post("/cron/{job}")
async def cron(job: str, request: Request):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    auth = request.headers.get("authorization", "")
    secret = os.getenv("WEBHOOK_CRON_SECRET")
    if not secret or not auth.startswith("Bearer ") or not hmac.compare_digest(auth[7:].encode(), secret.encode()):
        raise HTTPException(401, "Unauthorized")
    if job not in JOBS:
        raise HTTPException(404, "Unknown job")
    try:
        body = await request.json()
    except Exception:
        body = None
    if body is not None and not isinstance(body, dict):
        raise HTTPException(400, "Invalid body")
    run_id = request.headers.get("x-webhook-id") or (body or {}).get("run_id") or f"{job}-{now_iso()}"
    if not isinstance(run_id, str) or len(run_id) > 200:
        raise HTTPException(400, "Invalid run identifier")
    accepted = await enqueue(job, f"{job}:{run_id}")
    return {"accepted": True, "duplicate": not accepted}


@api.get("/ready")
async def ready():
    async with db.connection() as conn:
        await conn.fetchval(f"SELECT 1 FROM {db.packages.name} LIMIT 1")
    return {"ready": True}


app.state.jobs = JOBS
app.state.backup = backup
app.include_router(api)
app.include_router(welcome_router)
app.include_router(phone_router)
app.include_router(blog_router)
app.include_router(clerk_router)
app.include_router(pay_router)
app.include_router(admin_router)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=sorted(allowed_origins()),
                   allow_methods=["GET", "PATCH", "POST", "PUT", "DELETE", "OPTIONS"],
                   allow_headers=["Authorization", "Content-Type", "X-Clerk-Auth-Version"])
