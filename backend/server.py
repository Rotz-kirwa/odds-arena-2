import asyncio
import hmac
import logging
import os
from contextlib import suppress
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from fastapi import APIRouter, BackgroundTasks, FastAPI, HTTPException, Query, Request
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, IndexModel, UpdateOne
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from emergentintegrations.llm.chat import LlmChat, StreamDone, TextDelta, UserMessage  # noqa: E402
from fixtures import generate_day, settle  # noqa: E402
from payments import build_router  # noqa: E402

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")

INDEXES = {
    "matches": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                IndexModel([("date", ASCENDING), ("sport", ASCENDING)], name="date_sport"),
                IndexModel([("status", ASCENDING), ("date", ASCENDING)], name="status_date")],
    "analyses": [IndexModel([("match_id", ASCENDING)], name="match_id", unique=True)],
    "payments": [IndexModel([("checkout_request_id", ASCENDING)], name="checkout", sparse=True)],
    "subscriptions": [IndexModel([("checkout_request_id", ASCENDING)], name="checkout", unique=True),
                      IndexModel([("phone", ASCENDING), ("expires_at", ASCENDING)], name="phone_exp")],
    "cron_runs": [IndexModel([("run_id", ASCENDING)], name="run_id", unique=True)],
}
SPORTS = ["football", "basketball", "jackpots"]
PUBLIC = {"_id": 0, "h2h": 0, "form_home": 0, "form_away": 0}


def today() -> date:
    return datetime.now(ZoneInfo("Africa/Nairobi")).date()


async def ensure_indexes():
    for col, models in INDEXES.items():
        for m in models:
            try:
                await db[col].create_indexes([m])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", col, m.document["name"], exc)


async def refresh_fixtures():
    t = today()
    ops = []
    for offset in range(-14, 6):
        d = t + timedelta(days=offset)
        for sport in SPORTS:
            for m in generate_day(d, sport):
                ops.append(UpdateOne({"id": m["id"]}, {"$setOnInsert": m}, upsert=True))
    if ops:
        await db.matches.bulk_write(ops, ordered=False)
    pending = await db.matches.find({"status": "pending", "date": {"$lt": t.isoformat()}}, {"_id": 0}).to_list(5000)
    if pending:
        await db.matches.bulk_write([UpdateOne({"id": m["id"]}, {"$set": settle(m)}) for m in pending], ordered=False)
    await db.meta.update_one({"key": "last_refresh"}, {"$set": {"at": datetime.now(timezone.utc).isoformat()}}, upsert=True)
    logger.info("fixtures refreshed, settled %d", len(pending))


app = FastAPI()
api = APIRouter(prefix="/api")


@api.get("/")
async def root():
    return {"message": "Odds Arena API"}


@api.get("/matches")
async def matches(sport: str = Query("football"), day: str | None = Query(None, alias="date")):
    if sport not in SPORTS:
        raise HTTPException(400, "Unknown sport")
    d = day or today().isoformat()
    items = await db.matches.find({"sport": sport, "date": d}, PUBLIC).sort("time", 1).to_list(100)
    counts = {s: await db.matches.count_documents({"sport": s, "date": d}) for s in SPORTS}
    return {"date": d, "today": today().isoformat(), "items": items, "counts": counts}


@api.get("/matches/{match_id}")
async def match_detail(match_id: str):
    m = await db.matches.find_one({"id": match_id}, {"_id": 0})
    if not m:
        raise HTTPException(404, "Match not found")
    return m


@api.get("/matches/{match_id}/analysis")
async def match_analysis(match_id: str):
    cached = await db.analyses.find_one({"match_id": match_id}, {"_id": 0})
    if cached:
        return cached
    m = await db.matches.find_one({"id": match_id}, {"_id": 0})
    if not m:
        raise HTTPException(404, "Match not found")
    prompt = (
        f"{m['sport'].title()} match: {m['home']} vs {m['away']} ({m['league']}), kick-off {m['date']} {m['time']}.\n"
        f"Our model pick: {m['pick']} (predicted score {m['score']}), confidence {m['conf']}%, odds {m['odds']}.\n"
        f"{m['home']} last 5: {''.join(m['form_home'])}. {m['away']} last 5: {''.join(m['form_away'])}.\n"
        f"Head-to-head: " + "; ".join(f"{h['home']} {h['score']} {h['away']}" for h in m["h2h"]) + ".\n"
        "Write the reasoning behind this pick in 3 short paragraphs (max 130 words total): form, head-to-head, and the key risk. "
        "Plain text, no headings, no markdown, no betting guarantees."
    )
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"analysis-{match_id}",
                   system_message="You are a concise, responsible sports analyst for Odds Arena.").with_model("anthropic", "claude-sonnet-4-6")
    text = ""
    try:
        async for ev in chat.stream_message(UserMessage(text=prompt)):
            if isinstance(ev, TextDelta):
                text += ev.content
            elif isinstance(ev, StreamDone):
                break
    except Exception as exc:
        logger.error("analysis failed: %s", exc)
        raise HTTPException(503, "AI analysis is unavailable right now")
    doc = {"match_id": match_id, "text": text.strip(), "created_at": datetime.now(timezone.utc).isoformat()}
    await db.analyses.update_one({"match_id": match_id}, {"$setOnInsert": doc}, upsert=True)
    return doc


@api.get("/results")
async def results(f: str = Query("all", alias="filter"), limit: int = Query(40, le=200)):
    q = {"status": {"$in": ["won", "lost"]}}
    if f in ("won", "lost"):
        q["status"] = f
    elif f in SPORTS:
        q["sport"] = f
    items = await db.matches.find(q, PUBLIC).sort([("date", -1), ("time", -1)]).limit(limit).to_list(limit)
    return {"items": items}


@api.get("/stats")
async def stats():
    since = (today() - timedelta(days=30)).isoformat()
    settled = await db.matches.find({"status": {"$in": ["won", "lost"]}, "date": {"$gte": since}}, {"_id": 0, "date": 1, "status": 1, "odds": 1}).to_list(5000)
    won = sum(1 for m in settled if m["status"] == "won")
    lost = len(settled) - won
    pending = await db.matches.count_documents({"status": "pending", "date": today().isoformat()})
    profit = sum((m["odds"] - 1) if m["status"] == "won" else -1 for m in settled)
    by_day = {}
    for m in settled:
        w, n = by_day.get(m["date"], (0, 0))
        by_day[m["date"]] = (w + (m["status"] == "won"), n + 1)
    trend = [{"day": d[5:], "acc": round(w / n * 100)} for d, (w, n) in sorted(by_day.items())]
    return {"won": won, "lost": lost, "pending": pending, "accuracy": round(won / len(settled) * 100) if settled else 0,
            "avg_odds": round(sum(m["odds"] for m in settled) / len(settled), 2) if settled else 0,
            "roi": round(profit / len(settled) * 100, 1) if settled else 0, "trend": trend}


@api.post("/cron/daily-refresh")
async def cron_daily_refresh(request: Request, background: BackgroundTasks):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    auth = request.headers.get("authorization", "")
    if not auth.startswith("Bearer ") or not hmac.compare_digest(auth[7:], os.environ["WEBHOOK_CRON_SECRET"]):
        raise HTTPException(401, "Unauthorized")
    try:
        body = await request.json()
    except Exception:
        body = None
    if body is not None and not isinstance(body, dict):
        raise HTTPException(400, "Invalid body")
    run_id = request.headers.get("x-webhook-id") or (body or {}).get("run_id") or datetime.now(timezone.utc).isoformat()
    res = await db.cron_runs.update_one({"run_id": run_id}, {"$setOnInsert": {"run_id": run_id, "at": datetime.now(timezone.utc).isoformat()}}, upsert=True)
    if res.upserted_id is not None:
        background.add_task(refresh_fixtures)
    return {"accepted": True, "duplicate": res.upserted_id is None}


app.include_router(api)
app.include_router(build_router(db))
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
                   allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
async def startup():
    await ensure_indexes()
    app.state.boot = asyncio.create_task(refresh_fixtures())


@app.on_event("shutdown")
async def shutdown():
    app.state.boot.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.boot
    client.close()
