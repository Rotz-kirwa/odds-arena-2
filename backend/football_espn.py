"""Short-range football supplement. All three prices must come from one book."""
import asyncio
import logging
import os
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx

from badges import fixture_badges, image_url
from core import db, get_settings, new_id, now, now_iso, seal, unseal
from fixtures import american_price, football_pair, satisfies
from reporting import metrics

log = logging.getLogger(__name__)
TZ = ZoneInfo("Africa/Nairobi")
BOARD = "https://site.api.espn.com/apis/site/v2/sports/soccer/{}/scoreboard"
LEAGUES = {
    "eng.1": "England", "eng.2": "England", "esp.1": "Spain", "esp.2": "Spain",
    "ita.1": "Italy", "fra.1": "France", "ger.1": "Germany", "ned.1": "Netherlands",
    "por.1": "Portugal", "ksa.1": "Saudi Arabia", "aus.1": "Australia",
    "ken.1": "Kenya", "rsa.1": "South Africa",
}


def enabled():
    return os.getenv("ESPN_FOOTBALL_ENABLED", "1") == "1"


async def load(client, league, day):
    try:
        response = await client.get(BOARD.format(league), params={"dates": day.strftime("%Y%m%d"), "limit": 200})
        response.raise_for_status()
        board = response.json()
        info = next(item for item in board["leagues"] if item.get("slug") == league)
        logo = next((obj["href"] for obj in info.get("logos") or [] if obj.get("href")), "")
        badge = image_url(logo.replace("http://", "https://"), "https://a.espncdn.com/i/leaguelogos/soccer/500/")
        return [(event, info["name"], badge) for event in board["events"]]
    except (httpx.HTTPError, KeyError, TypeError, ValueError, StopIteration, AttributeError) as exc:
        log.warning("Football scoreboard %s %s unavailable (%s)", league, day, type(exc).__name__)
        return None


def prices(comp):
    for book in comp.get("odds") or []:
        try:
            lines = book["moneyline"]
            values = [american_price(lines[side]) for side in ("home", "draw", "away")]
            if all(1 < value <= 1000 for value in values):
                return values, (book.get("provider") or {}).get("name") or "Bookmaker"
        except (ValueError, TypeError, KeyError, OverflowError):
            continue
    return None


def prediction(event, league, logo, slug, stamp, settings):
    comp = event["competitions"][0]
    kickoff = datetime.fromisoformat(event["date"]).astimezone(timezone.utc)
    if kickoff <= stamp or event["status"]["type"]["name"] != "STATUS_SCHEDULED" or not comp.get("timeValid", True):
        return None
    quote = prices(comp)
    if not quote:
        return None
    values, book = quote
    total = sum(1 / price for price in values)
    chances = [100 / price / total for price in values]
    sides = {c["homeAway"]: c for c in comp["competitors"]}
    home, away = (sides[key]["team"]["displayName"] for key in ("home", "away"))
    # A double chance covers two mutually exclusive outcomes. Never display a
    # single-outcome price as the odds for the double chance.
    excluded = min(range(3), key=chances.__getitem__)
    probability = 100 - chances[excluded]
    if probability < settings["min_probability"]:
        return None
    pick, label, risk = [("X2", "Draw or away win", f"{home} win"),
                         ("12", "Home or away win", "a draw"),
                         ("1X", "Home win or draw", f"{away} win")][excluded]
    basis = f"{book} 1X2 odds via ESPN, adjusted to remove the bookmaker margin."
    highlights = [f"{home} {chances[0]:.1f}% · Draw {chances[1]:.1f}% · {away} {chances[2]:.1f}%",
                  "1X2 odds · " + " / ".join(f"{v:.2f}" for v in values)]
    for key, name in (("home", home), ("away", away)):
        record = next((r.get("summary") for r in sides[key].get("records") or [] if r.get("type") == "total"), None)
        if record:
            highlights.append(f"{name} · Season record {record}")
    prefix = "https://a.espncdn.com/i/teamlogos/soccer/500/"
    badges = fixture_badges(image_url(sides["home"]["team"].get("logo"), prefix),
                            image_url(sides["away"]["team"].get("logo"), prefix), logo)
    return {"id": new_id(), "source": "espn", "sport": "football", "external_id": "soccer:" + str(event["id"]),
            "espn_league": slug, "league": league, "country": LEAGUES[slug], "home": home, "away": away, **badges,
            "date": kickoff.astimezone(TZ).date().isoformat(), "kickoff": kickoff.isoformat(),
            "status": "published" if settings["auto_publish"] else "draft", "result": "pending",
            "tier": "premium", "market": "Double chance", "probability": round(probability, 1),
            "created_at": stamp.isoformat(), "updated_at": stamp.isoformat(),
            "secret": seal({"pick": pick, "label": label, "basis": basis, "odds": None, "highlights": highlights,
                            "analysis": f"{label} covers an estimated {probability:.1f}% of outcomes in normal time. "
                                        f"The remaining {chances[excluded]:.1f}% represents {risk}. {basis}"})}


async def settle(saved, event):
    status = event["status"]["type"]
    if status["name"] in {"STATUS_CANCELED", "STATUS_CANCELLED", "STATUS_POSTPONED", "STATUS_ABANDONED"}:
        changes = {"result": "void"}
    elif status["name"] == "STATUS_FULL_TIME" and status.get("completed") is True:
        sides = {c["homeAway"]: c for c in event["competitions"][0]["competitors"]}
        h, a = (int(sides[key]["score"]) for key in ("home", "away"))
        fields = unseal(saved["secret"])
        if min(h, a) < 0 or not fields.get("pick"):
            return
        result = "won" if satisfies(fields["pick"], h, a) else "lost"
        changes = {"result": result, "ft": f"{h} - {a}", "metrics": metrics(fields, result)}
    else:
        return
    await db.predictions.update_one({"id": saved["id"], "result": "pending", "secret": saved["secret"]},
                                    {"$set": {**changes, "settled_at": now_iso()}})


async def refresh(*, results_only=False):
    settings = await get_settings()
    stamp = now()
    today = stamp.astimezone(TZ).date()
    last = today + timedelta(days=min(2, settings["football_days_ahead"]))
    pending = await db.predictions.find({"source": "espn", "sport": "football", "result": "pending",
                                         "status": "published"}).to_list(None)
    saved = {row["external_id"]: row for row in pending}
    # ESPN's calendar can put an early Nairobi fixture on the preceding US date.
    boards: set[tuple[str, date]] = set()
    if not results_only and enabled():
        first = stamp.astimezone(ZoneInfo("America/New_York")).date()
        boards.update((slug, first + timedelta(days=i)) for slug in LEAGUES for i in range((last - first).days + 1))
    for row in pending:
        if row.get("espn_league") in LEAGUES and row["kickoff"] <= stamp.isoformat():
            boards.add((row["espn_league"], date.fromisoformat(row["board_date"])))
    if not boards:
        return
    async with httpx.AsyncClient(timeout=15, limits=httpx.Limits(max_connections=4)) as client:
        requests = sorted(boards)
        responses = await asyncio.gather(*(load(client, *key) for key in requests))
    proposals = {}
    for (slug, day), events in zip(requests, responses):
        for event, league, logo in events or []:
            try:
                existing = saved.get("soccer:" + str(event["id"]))
                if existing:
                    await settle(existing, event)
                    continue
                if results_only or not enabled():
                    continue
                doc = prediction(event, league, logo, slug, now(), settings)
                if doc and today.isoformat() <= doc["date"] <= last.isoformat():
                    doc["board_date"] = day.isoformat()
                    proposals[doc["external_id"]] = doc
            except (KeyError, TypeError, IndexError, ValueError, AttributeError):
                continue
    async with db.transaction() as conn:
        await db.lock(conn, "football-supplement")
        rows = await db.predictions.find({"sport": "football", "date": {"$gte": today.isoformat(), "$lte": last.isoformat()}},
                                         {"home": 1, "away": 1, "date": 1}).to_list(None)
        seen = {(p["date"], football_pair(p)) for p in rows}
        for doc in proposals.values():
            key = (doc["date"], football_pair(doc))
            if key in seen or doc["kickoff"] <= now_iso():
                continue
            seen.add(key)
            await db.predictions.update_one({"source": "espn", "external_id": doc["external_id"]},
                                            {"$setOnInsert": doc}, upsert=True)
        if not results_only and any(response is not None for response in responses):
            await db.meta.update_one({"key": "espn_football"}, {"$set": {"at": now_iso()}}, upsert=True)
