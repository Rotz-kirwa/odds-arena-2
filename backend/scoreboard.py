"""Basketball only. The football importers run separately."""
import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx

import basketball_ticket
from badges import fixture_badges, image_url, nba_badge
from core import db, get_settings, new_id, now, now_iso, seal, unseal
from fixtures import american_price, satisfies
from reporting import metrics

log = logging.getLogger(__name__)
TZ = ZoneInfo("Africa/Nairobi")
BOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/{}/scoreboard"
LEAGUES = {"nba": "NBA", "wnba": "WNBA", "mens-college-basketball": "NCAA Men",
           "womens-college-basketball": "NCAA Women"}


def enabled():
    return os.getenv("SCOREBOARD_AUTO_REFRESH", "1") == "1"


def event_badges(event):
    teams = {c["homeAway"]: c["team"] for c in event["competitions"][0]["competitors"]}

    def badge(side):
        logo = teams[side].get("logo")
        if event.get("league", "NBA") == "NBA":
            return nba_badge(logo)
        folder = "wnba" if event["league"] == "WNBA" else "ncaa"
        prefix = f"https://a.espncdn.com/i/teamlogos/{folder}/500/"
        return image_url(logo, prefix) or image_url(logo, prefix + "scoreboard/")

    logo = event.get("league_logo")
    return fixture_badges(badge("home"), badge("away"),
                          image_url(logo, "https://a.espncdn.com/i/teamlogos/leagues/500/") or
                          image_url(logo, "https://a.espncdn.com/redesign/assets/img/icons/"))


def pick_for(event, stamp, settings):
    comp = event["competitions"][0]
    kickoff = datetime.fromisoformat(event["date"]).astimezone(timezone.utc)
    if kickoff <= stamp or event["status"]["type"]["name"] != "STATUS_SCHEDULED" or not comp.get("timeValid", True):
        return None
    sides = {c["homeAway"]: c for c in comp["competitors"]}
    home, away = (sides[side]["team"]["displayName"] for side in ("home", "away"))
    book = next((b for b in comp.get("odds") or [] if b and b.get("moneyline")), None)
    if not book:
        return None
    outcomes = ("home", "away")
    lines = book["moneyline"]
    if not all((lines.get(k, {}).get("close") or {}).get("odds") for k in outcomes):
        return None
    prices = [american_price(lines[k]) for k in outcomes]
    total = sum(1 / price for price in prices)
    probs = [100 / price / total for price in prices]
    markets = [(probs[0], "1", f"{home} to win", prices[0]), (probs[1], "2", f"{away} to win", prices[1])]
    best, pick, label, odds = max(markets, key=lambda m: m[0])
    if best < settings["min_probability"]:
        return None
    provider = (book.get("provider") or {}).get("name")
    breakdown = [f"{home} {probs[0]:.1f}%", f"{away} {probs[1]:.1f}%"]
    highlights = [" · ".join(breakdown)]
    for side, team in [("home", home), ("away", away)]:
        c = sides[side]
        record = next((r["summary"] for r in c.get("records") or [] if r.get("type") == "total" and r.get("summary")), "")
        if record:
            highlights.append(f"{team} · Season record {record}")
    excluded = away if pick == "1" else home
    basis = f"{provider or 'Market'} odds via ESPN, normalized to remove the bookmaker margin"
    analysis = (f"{basis}, imply a {best:.1f}% chance for {home if pick == '1' else away}. "
                f"{excluded} have a {100 - best:.1f}% chance of an upset.")
    return {"id": new_id(), "external_id": str(event["id"]), "sport": "basketball", "source": "espn", **event_badges(event),
            "league": event.get("league", "NBA"), "home": home, "away": away,
            "date": kickoff.astimezone(TZ).date().isoformat(), "kickoff": kickoff.isoformat(),
            "market": "Match winner", "probability": round(best, 1),
            "tier": "premium", "result": "pending", "status": "published" if settings["auto_publish"] else "draft",
            "created_at": stamp.isoformat(), "updated_at": stamp.isoformat(),
            "secret": seal({"pick": pick, "label": label, "basis": basis, "analysis": analysis,
                            "book": provider, "confidence": best, "price": odds,
                            "odds": round(odds, 2), "highlights": highlights})}


def final_score(event):
    status = event["status"]["type"]
    if status["name"] in ("STATUS_CANCELED", "STATUS_CANCELLED", "STATUS_POSTPONED"):
        return None
    if status["name"] != "STATUS_FINAL" or status.get("completed") is False:
        return False
    scores = {c["homeAway"]: int(c["score"]) for c in event["competitions"][0]["competitors"]}
    h, a = scores["home"], scores["away"]
    return (h, a) if h != a and min(h, a) >= 0 else False


async def settle(event, score):
    query = {"source": "espn", "sport": "basketball", "external_id": str(event["id"]), "result": "pending", "status": "published"}
    saved = await db.predictions.find_one(query)
    if not saved:
        return
    if score is None:
        await db.predictions.update_one(query, {"$set": {"result": "void", "settled_at": now_iso()}})
        return
    fields = unseal(saved["secret"])
    h, a = score
    result = "won" if satisfies(fields["pick"], h, a) else "lost"
    await db.predictions.update_one({**query, "secret": saved["secret"]}, {"$set": {
        "result": result, "metrics": metrics(fields, result), "ft": f"{h} - {a}", "settled_at": now_iso()}})


async def load_league(client, day, slug):
    try:
        params = {"dates": day.strftime("%Y%m%d"), "limit": 500}
        if "college" in slug:
            params["groups"] = 50
        response = await client.get(BOARD.format(slug), params=params)
        response.raise_for_status()
        board = response.json()
        events = board["events"]
        if isinstance(events, list):
            league_logo = next((logo.get("href") for league in board.get("leagues") or []
                                for logo in league.get("logos") or []
                                if logo.get("href")), None)
            return [{**event, "league_logo": league_logo, "league": LEAGUES[slug]}
                    for event in events if isinstance(event, dict)]
    except (httpx.HTTPError, KeyError, ValueError, TypeError) as exc:
        log.warning("%s scoreboard %s unavailable (%s)", slug, day, type(exc).__name__)
    return None


async def load_board(client, day):
    boards = await asyncio.gather(*(load_league(client, day, slug) for slug in LEAGUES))
    if all(board is None for board in boards):
        return None
    return [event for board in boards if board for event in board]


async def refresh():
    settings = await get_settings()
    today = now().astimezone(TZ).date()
    last = today + timedelta(days=settings["fetch_days_ahead"])
    # A US slate may be a day behind Nairobi. Retry older unresolved slates after downtime.
    dates = {today + timedelta(days=i) for i in range(-1, settings["fetch_days_ahead"] + 1)}
    unresolved = await db.predictions.distinct("date", {"sport": "basketball", "source": "espn",
        "status": "published", "result": "pending", "date": {"$lt": today.isoformat()}})
    unresolved += await db.meta.distinct("date", {"kind": basketball_ticket.KIND, "result": "pending"})
    for day in sorted(set(unresolved), reverse=True)[:7]:
        d = datetime.fromisoformat(day).date()
        dates.update([d, d - timedelta(days=1)])
    async with httpx.AsyncClient(timeout=15, limits=httpx.Limits(max_connections=4)) as client:
        boards = await asyncio.gather(*(load_board(client, day) for day in dates))
    stamp = now()
    candidates: dict[str, dict] = {}
    finals = {}
    existing = {p["external_id"]: p for p in await db.predictions.find({
        "sport": "basketball", "source": "espn", "date": {"$gte": min(dates).isoformat(), "$lte": last.isoformat()}
    }, {"external_id": 1, "home_logo": 1, "away_logo": 1, "league_logo": 1}).to_list(None) if p.get("external_id")}
    for events in boards:
        for event in events or []:
            try:
                scheduled = event["status"]["type"]["state"] == "pre"
                saved = existing.get(str(event["id"]))
                score = final_score(event)
                if score is not False:
                    finals[str(event["id"])] = score
                    if saved:
                        await settle(event, score)
                if saved:
                    logos = {k: v for k, v in event_badges(event).items() if saved.get(k) != v}
                    if logos:
                        await db.predictions.update_one({"source": "espn", "external_id": str(event["id"]),
                                                         "staff_edited": {"$ne": True}}, {"$set": logos})
                if not scheduled or score is not False:
                    continue
                doc = pick_for(event, stamp, settings)
                if doc and today.isoformat() <= doc["date"] <= last.isoformat():
                    candidates[doc["external_id"]] = doc
            except (KeyError, IndexError, ValueError, TypeError, AttributeError):
                continue
    async with db.transaction() as conn:
        await db.lock(conn, "scoreboard-import")
        fixtures = await db.predictions.find(
            {"sport": "basketball", "kickoff": {"$in": sorted({p["kickoff"] for p in candidates.values()})}},
            {"home": 1, "away": 1, "kickoff": 1}).to_list(None) if candidates else []
        seen = {(p.get("home"), p.get("away"), p.get("kickoff")) for p in fixtures}
        for doc in candidates.values():
            # Never rewrite a published forecast with later odds or override a staff pick.
            key = (doc["home"], doc["away"], doc["kickoff"])
            if key in seen:
                continue
            await db.predictions.update_one({"source": "espn", "external_id": doc["external_id"]},
                                            {"$setOnInsert": doc}, upsert=True)
            seen.add(key)
        await basketball_ticket.settle(finals)
        await basketball_ticket.publish(candidates)
        result = {"at": now_iso(), "boards": sum(b is not None for b in boards), "qualified": len(candidates)}
        await db.meta.update_one({"key": "scoreboard"}, {"$set": result}, upsert=True)
    return result


async def run():
    while True:
        try:
            result = await refresh()
        except Exception:
            log.exception("Scoreboard refresh failed")
            result = None
        await asyncio.sleep(1800 if result and result["boards"] else 180)
