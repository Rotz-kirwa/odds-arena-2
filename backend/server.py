import asyncio
from contextlib import asynccontextmanager, suppress
import hmac
import logging
import os
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from pymongo import ASCENDING, DESCENDING, IndexModel  # noqa: E402
from starlette.middleware.cors import CORSMiddleware  # noqa: E402

from reporting import backfill, statistics, visible  # noqa: E402
from jobs import enqueue, worker  # noqa: E402
from clerk_auth import clerk_router, allowed_origins  # noqa: E402
from core import (active_filter, STAFF, active_sports, client, client_ip, current_member, db, hit, new_id,  # noqa: E402
                  now, now_iso, optional_member, rate_limit, unseal)
from footystats import fetch_and_generate, settle_footystats  # noqa: E402
from recovery import backup  # noqa: E402
from payments import reconcile_queued, router as pay_router  # noqa: E402
from admin import router as admin_router, view_prediction, view_jackpot  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
log = logging.getLogger("server")
logging.getLogger("httpx").setLevel(logging.WARNING)
TZ = ZoneInfo("Africa/Nairobi")

INDEXES = {
    "users": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
              IndexModel([("email", ASCENDING)], name="email", unique=True, partialFilterExpression={"email": {"$type": "string"}})],
    "predictions": [IndexModel([("status", 1), ("date", 1), ("kickoff", 1)], name="day_schedule"),
                    IndexModel([("status", 1), ("result", 1), ("date", 1)], name="stats"),
                    IndexModel([("id", ASCENDING)], name="id", unique=True),
                    IndexModel([("source", ASCENDING), ("external_id", ASCENDING)], name="ext", unique=True,
                               partialFilterExpression={"external_id": {"$type": "string"}}),
                    IndexModel([("sport", ASCENDING), ("date", ASCENDING), ("status", ASCENDING)], name="sport_date"),
                    IndexModel([("result", ASCENDING), ("kickoff", ASCENDING)], name="result_kick")],
    "jackpots": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "packages": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "payments": [IndexModel([("open_checkout", 1)], name="open_checkout", unique=True,
                           partialFilterExpression={"open_checkout": {"$type": "string"}}),
                 IndexModel([("status", 1), ("activated", 1), ("fulfillment", 1)], name="fulfillment"),
                 IndexModel([("user_id", 1), ("checkout_id", 1)], name="checkout", unique=True,
                           partialFilterExpression={"checkout_id": {"$type": "string"}}),
                 IndexModel([("id", ASCENDING)], name="id", unique=True),
                 IndexModel([("mpesa_code", ASCENDING)], name="code", unique=True, partialFilterExpression={"mpesa_code": {"$type": "string"}}),
                 IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_time"),
                 IndexModel([("status", ASCENDING), ("created_at", ASCENDING)], name="status_time")],
    "subscriptions": [IndexModel([("user_id", 1), ("package_id", 1), ("expires_at", -1)], name="last_expiry"),
                      IndexModel([("user_id", 1), ("package_id", 1), ("sequence", 1)], name="renewal_slot",
                                 unique=True, partialFilterExpression={"sequence": {"$type": "number"}}),
                      IndexModel([("user_id", ASCENDING), ("expires_at", ASCENDING)], name="user_exp"),
                      IndexModel([("payment_id", ASCENDING)], name="payment", unique=True, partialFilterExpression={"payment_id": {"$type": "string"}})],
    "notifications": [IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_time")],
    "audit_logs": [IndexModel([("at", DESCENDING)], name="at")],
    "api_calls": [IndexModel([("provider", 1), ("ok", 1), ("at", -1)], name="health"), IndexModel([("at", ASCENDING)], name="ttl", expireAfterSeconds=30 * 86400)],
    "leases": [IndexModel([("expires", 1)], expireAfterSeconds=0)],
    "rate_limits": [IndexModel([("expires", 1)], expireAfterSeconds=0)],
    "webhook_events": [IndexModel([("at", 1)], expireAfterSeconds=90 * 86400)],
    "api_cache": [IndexModel([("expires", 1)], expireAfterSeconds=0), IndexModel([("key", ASCENDING)], name="key", unique=True)],
    "analyses": [IndexModel([("match_id", ASCENDING)], name="match_id", unique=True)],
    "cron_runs": [IndexModel([("state", 1), ("due", 1)]), IndexModel([("expires", 1)], expireAfterSeconds=0), IndexModel([("run_id", ASCENDING)], name="run_id", unique=True)],
    "sms_log": [IndexModel([("event_key", ASCENDING)], name="event_key", unique=True)],
}

SPORTS = ["football", "basketball", "jackpots"]
DEFAULT_PACKAGES = [
    {"slug": "free", "name": "Free", "price": 0, "days": 0, "sports": [], "features": ["Daily free football tips", "Results history"], "sort": 0},
    {"slug": "daily-football", "name": "Football Daily", "price": 50, "days": 1, "sports": ["football"], "features": ["All premium football predictions", "Match analysis & highlights"], "sort": 1},
    {"slug": "daily-basketball", "name": "Basketball Daily", "price": 40, "days": 1, "sports": ["basketball"], "features": ["Premium basketball predictions", "NBA & international"], "sort": 2},
    {"slug": "daily-jackpot", "name": "Jackpot Daily", "price": 60, "days": 1, "sports": ["jackpots"], "features": ["Premium jackpot tickets", "Expert selections"], "sort": 3},
    {"slug": "weekly", "name": "Weekly All-Access", "price": 500, "days": 7, "sports": SPORTS, "features": ["Football + Basketball + Jackpots", "Priority support"], "sort": 4, "badge": "BEST VALUE"},
    {"slug": "monthly", "name": "Monthly All-Access", "price": 1000, "days": 30, "sports": SPORTS, "features": ["Football + Basketball + Jackpots", "VIP support", "Exclusive tips"], "sort": 5},
]


async def migrate():
    for col, models in INDEXES.items():
        for m in models:
            try:
                opts = dict(m.document)
                await db[col].create_index(list(opts.pop("key").items()), **opts)
            except Exception:
                log.error("Index setup failed for %s.%s", col, m.document["name"])
                raise
    if not await db.meta.find_one({"key": "migration_v2"}):
        # v2: legacy demo `matches` collection is no longer read; old Daraja records are archived, not deleted.
        await db.payments.update_many({"user_id": {"$exists": False}}, {"$set": {"archived": True, "status": "legacy"}})
        await db.meta.insert_one({"key": "migration_v2", "at": now_iso()})
    if await db.packages.count_documents({}) == 0:
        for p in DEFAULT_PACKAGES:
            await db.packages.update_one({"_id": "default:" + str(p["slug"])},
                {"$setOnInsert": {"id": new_id(), "active": True, "created_at": now_iso(), **p}}, upsert=True)


    if not await db.meta.find_one({"key": "reporting_v1"}):
        await backfill()
        await db.meta.update_one({"key": "reporting_v1"}, {"$set": {"at": now_iso()}}, upsert=True)


@asynccontextmanager
async def lifespan(app):
    await migrate()
    task = asyncio.create_task(worker(JOBS))
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        client.close()


app = FastAPI(title="Odds Arena API", lifespan=lifespan)
api = APIRouter(prefix="/api")


@app.middleware("http")
async def global_limit(request: Request, call_next):
    if request.url.path.startswith("/api/") and not request.url.path.startswith(("/api/cron", "/api/pay/", "/api/__clerk")):
        if not await hit(f"global:{client_ip(request)}", 300, 60):
            return JSONResponse({"detail": "Too many requests"}, status_code=429)
    try:
        return await call_next(request)
    except Exception:
        log.error("Unhandled API error on %s", request.scope.get("route", "unknown"))
        return JSONResponse({"detail": "Something went wrong"}, status_code=500)


def today() -> str:
    return datetime.now(TZ).date().isoformat()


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
            "unread": unread, "staff": member["role"] in STAFF}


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
    return await db.packages.find({"active": True}, {"_id": 0}).sort("sort", 1).to_list(50)


@api.get("/announcements")
async def announcements():
    return await db.announcements.find({"active": True}, {"_id": 0, "created_by": 0}).sort("created_at", -1).to_list(5)


@api.get("/posts")
async def posts():
    return await db.posts.find({"published": True}, {"_id": 0, "created_by": 0}).sort("created_at", -1).to_list(50)


@api.get("/predictions")
async def predictions(request: Request, sport: str = Query("football"), day: str | None = Query(None, alias="date")):
    if sport not in ("football", "basketball", "all"):
        raise HTTPException(400, "Unknown sport")
    member = await optional_member(request)
    sports = await active_sports(member)
    d = day or today()
    q = {"date": d, "status": "published", "publish_at": {"$not": {"$gt": now_iso()}}}
    selected = {"$in": ["football", "basketball"]} if sport == "all" else sport
    items = await db.predictions.find({**q, "sport": selected}, {"_id": 0}).sort("kickoff", 1).to_list(None)
    counts = {s: await db.predictions.count_documents({**q, "sport": s}) for s in ("football", "basketball")}
    counts["jackpots"] = await db.jackpots.count_documents({"status": "published"})
    nxt = None
    if not items:
        doc = await db.predictions.find_one({"date": {"$gt": d}, "sport": selected, "status": "published",
                                             "publish_at": {"$not": {"$gt": now_iso()}}}, {"_id": 0, "date": 1}, sort=[("date", 1)])
        nxt = doc and doc["date"]
    return {"date": d, "today": today(), "items": [view_prediction(p, sports) for p in items], "counts": counts,
            "premium": sorted(sports), "next_date": nxt}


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
    cached = await db.analyses.find_one({"match_id": pid}, {"_id": 0})
    if cached:
        return cached
    prompt = (f"{p['sport']} match {p['home']} vs {p['away']} ({p['league']}). Pick: {v['label']} with {v['probability']}% "
              f"probability ({v.get('basis')}). Facts: " + "; ".join(v.get("highlights") or []) +
              ". Using ONLY these facts, write 2 short paragraphs (max 110 words) explaining the pick and the main risk. "
              "Do not invent statistics, injuries or news. Plain text.")
    if not os.environ.get("EMERGENT_LLM_KEY"):
        raise HTTPException(503, "AI summaries unavailable")
    try:
        from emergentintegrations.llm.chat import LlmChat, StreamDone, TextDelta, UserMessage
    except ImportError:
        raise HTTPException(503, "AI summaries unavailable")
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"pred-{pid}",
                   system_message="You are a careful, responsible sports analyst.").with_model("anthropic", "claude-sonnet-4-6")
    text = ""
    try:
        async for ev in chat.stream_message(UserMessage(text=prompt)):
            if isinstance(ev, TextDelta):
                text += ev.content
            elif isinstance(ev, StreamDone):
                break
    except Exception as exc:
        log.error("ai failed: %s", exc)
        raise HTTPException(503, "AI write-up is unavailable right now")
    doc = {"match_id": pid, "text": text.strip(), "created_at": now_iso()}
    await db.analyses.update_one({"match_id": pid}, {"$setOnInsert": doc}, upsert=True)
    return doc


@api.get("/jackpots")
async def jackpots(request: Request):
    sports = await active_sports(await optional_member(request))
    items = await db.jackpots.find({"status": "published"}, {"_id": 0}).sort("closes_at", -1).to_list(20)
    return [view_jackpot(j, sports) for j in items]


@api.get("/results")
async def results(f: str = Query("all", alias="filter"), limit: int = Query(50, ge=1, le=200), skip: int = Query(0, ge=0)):
    if f == "jackpots":
        qj = {"status": "published", "fixtures": {"$not": {"$elemMatch": {"outcome": "pending"}}}}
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
        out.append({k: p.get(k) for k in ("id", "sport", "league", "home", "away", "kickoff", "date", "ft", "result", "probability", "market")}
                   | {"pick": s.get("pick"), "label": s.get("label"), "odds": s.get("odds")})
    return {"items": out, "total": await db.predictions.count_documents(q)}


@api.get("/stats")
async def stats():
    return await statistics(today())


async def job_fetch():
    return await fetch_and_generate()


async def job_settle():
    try:
        return await settle_footystats()
    finally:
        await reconcile_queued()


async def job_maintenance():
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
    if not auth.startswith("Bearer ") or not hmac.compare_digest(auth[7:], os.environ["WEBHOOK_CRON_SECRET"]):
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
    await db.command("ping")
    return {"ready": True}


app.state.jobs = JOBS
app.state.backup = backup
app.include_router(api)
app.include_router(clerk_router)
app.include_router(pay_router)
app.include_router(admin_router)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=sorted(allowed_origins()),
                   allow_methods=["GET", "PATCH", "POST", "PUT", "DELETE", "OPTIONS"],
                   allow_headers=["Authorization", "Content-Type", "X-Clerk-Auth-Version"])
