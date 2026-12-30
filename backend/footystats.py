import asyncio
import logging
import os
import random
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx

from core import db, get_settings, new_id, now, now_iso, seal
from fixtures import satisfies
from reporting import metrics

log = logging.getLogger("footystats")
BASE = "https://api.football-data-api.com"


class FootyError(Exception):
    pass


async def fs_get(path: str, params: dict, cache_ttl: int = 0) -> dict:
    key = os.environ.get("FOOTYSTATS_API_KEY")
    if not key:
        raise FootyError("FOOTYSTATS_API_KEY is not set")
    ck = f"{path}?{sorted(params.items())}"
    if cache_ttl:
        hit = await db.api_cache.find_one({"key": ck, "expires": {"$gt": now()}}, {"_id": 0})
        if hit:
            return hit["payload"]
    last = "unknown error"
    for attempt in range(4):
        t0 = time.monotonic()
        status, remaining = 0, None
        try:
            async with httpx.AsyncClient(base_url=BASE, timeout=20) as c:
                r = await c.get(path, params={**params, "key": key})
            status = r.status_code
            body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
            remaining = (body.get("metadata") or {}).get("request_remaining")
            ok = r.status_code < 400 and body.get("success") is not False
            last = body.get("message") or f"HTTP {r.status_code}"
        except (httpx.HTTPError, ValueError) as e:
            ok, last = False, type(e).__name__
        await db.api_calls.insert_one({"provider": "footystats", "endpoint": path, "status": status, "ok": ok,
                                       "ms": round((time.monotonic() - t0) * 1000), "remaining": remaining,
                                       "error": None if ok else last, "at": now()})
        if ok:
            if cache_ttl:
                exp = now() + timedelta(seconds=cache_ttl)
                await db.api_cache.update_one({"key": ck}, {"$set": {"payload": body, "expires": exp}}, upsert=True)
            return body
        if status in (400, 401, 403, 404):
            break
        await asyncio.sleep(min(30, 2 ** attempt + random.random()))
    raise FootyError(last)


async def league_names() -> dict:
    body = await fs_get("/league-list", {"chosen_leagues_only": "true"}, cache_ttl=86400)
    out = {}
    for lg in body.get("data") or []:
        name = lg.get("name") or lg.get("league_name")
        for s in lg.get("season") or []:
            if s.get("id"):
                out[int(s["id"])] = (name, lg.get("country"))
    return out


def _f(v):
    try:
        v = float(v)
        return v if v > 0 else None
    except (TypeError, ValueError):
        return None


def candidates(m: dict) -> list:
    """Each market with a probability taken directly from FootyStats data (no invented numbers)."""
    out = []
    pot = [("O1.5", "Over 1.5 goals", "o15_potential", "odds_ft_over15"),
           ("O2.5", "Over 2.5 goals", "o25_potential", "odds_ft_over25"),
           ("U2.5", "Under 2.5 goals", "u25_potential", "odds_ft_under25"),
           ("U3.5", "Under 3.5 goals", "u35_potential", "odds_ft_under35"),
           ("GG", "Both teams to score: Yes", "btts_potential", "odds_btts_yes")]
    for pick, label, field, odds_f in pot:
        p = _f(m.get(field))
        if p is not None and p <= 100:
            mk = "Both teams to score" if pick == "GG" else "Over/Under goals"
            out.append({"pick": pick, "label": label, "market": mk, "probability": p, "odds": _f(m.get(odds_f)),
                        "basis": f"FootyStats pre-match {field.replace('_', ' ')} (historical frequency for both teams)"})
    btts = _f(m.get("btts_potential"))
    if btts is not None and btts < 100:
        out.append({"pick": "NG", "label": "Both teams to score: No", "market": "Both teams to score",
                    "probability": 100 - btts, "odds": _f(m.get("odds_btts_no")),
                    "basis": "Complement of FootyStats BTTS potential"})
    o1, ox, o2 = _f(m.get("odds_ft_1")), _f(m.get("odds_ft_x") or m.get("odds_ft_X")), _f(m.get("odds_ft_2"))
    if o1 and ox and o2 and min(o1, ox, o2) > 1:
        inv = [1 / o1, 1 / ox, 1 / o2]
        s = sum(inv)
        p1, px, p2 = (x / s * 100 for x in inv)
        basis = "Bookmaker-implied probability from FootyStats 1X2 odds, margin removed"
        for pick, label, mk, p, od in [("1", f"{m.get('home_name') or 'Home'} to win", "Match winner", p1, o1),
                                       ("2", f"{m.get('away_name') or 'Away'} to win", "Match winner", p2, o2),
                                       ("1X", "Home or draw", "Double chance", p1 + px, None),
                                       ("X2", "Away or draw", "Double chance", p2 + px, None),
                                       ("12", "Home or away (no draw)", "Double chance", p1 + p2, None)]:
            out.append({"pick": pick, "label": label, "market": mk, "probability": p, "odds": od, "basis": basis})
    return out


def highlights(m: dict) -> list:
    h = []
    if _f(m.get("pre_match_home_ppg")) or _f(m.get("pre_match_away_ppg")):
        h.append(f"Points per game before kick-off: home {m.get('pre_match_home_ppg')} vs away {m.get('pre_match_away_ppg')}")
    for f, lbl in [("btts_potential", "BTTS potential"), ("o25_potential", "Over 2.5 potential"),
                   ("o15_potential", "Over 1.5 potential"), ("avg_potential", "Average goals potential")]:
        if _f(m.get(f)):
            h.append(f"{lbl}: {m.get(f)}{'' if f == 'avg_potential' else '%'}")
    if _f(m.get("odds_ft_1")):
        h.append(f"1X2 odds: {m.get('odds_ft_1')} / {m.get('odds_ft_x') or m.get('odds_ft_X')} / {m.get('odds_ft_2')}")
    if _f(m.get("corners_potential")):
        h.append(f"Corners potential: {m.get('corners_potential')}")
    return h


def analysis_text(m: dict, best: dict, home: str, away: str) -> str:
    parts = [f"{best['label']} carries a {best['probability']}% probability ({best['basis'].lower()})."]
    if _f(m.get("pre_match_home_ppg")) and _f(m.get("pre_match_away_ppg")):
        parts.append(f"{home} average {m['pre_match_home_ppg']} points per game against {m['pre_match_away_ppg']} for {away} going into this fixture.")
    if _f(m.get("btts_potential")) and _f(m.get("o25_potential")):
        parts.append(f"Both teams have scored in {m['btts_potential']}% and Over 2.5 landed in {m['o25_potential']}% of the relevant matches.")
    return " ".join(parts)


async def fetch_and_generate() -> dict:
    """Fetch upcoming fixtures, compute markets and store predictions with probability >= threshold."""
    st = await get_settings()
    tz = ZoneInfo(st["footystats_timezone"])
    leagues = {}
    try:
        leagues = await league_names()
    except FootyError as e:
        log.warning("league list failed: %s", e)
    created = skipped = scanned = 0
    for offset in range(0, int(st["fetch_days_ahead"]) + 1):
        day = (datetime.now(tz) + timedelta(days=offset)).date().isoformat()
        page, max_page = 1, 1
        while page <= max_page:
            body = await fs_get("/todays-matches", {"date": day, "timezone": st["footystats_timezone"], "page": page}, cache_ttl=1800)
            max_page = int((body.get("pager") or {}).get("max_page") or 1)
            for m in body.get("data") or []:
                scanned += 1
                if m.get("status") not in (None, "incomplete") or not m.get("date_unix"):
                    continue
                cands = [c for c in candidates(m) if c["probability"] >= st["min_probability"]]
                if not cands:
                    skipped += 1
                    continue
                best = max(cands, key=lambda c: (c["probability"], c["odds"] or 0))
                for candidate in cands:
                    candidate["probability"] = round(candidate["probability"], 1)
                home = m.get("home_name") or f"Team {m.get('homeID')}"
                away = m.get("away_name") or f"Team {m.get('awayID')}"
                lg = leagues.get(int(m.get("competition_id") or 0), (None, None))
                kick = datetime.fromtimestamp(int(m["date_unix"]), timezone.utc)
                if kick <= now():
                    continue
                doc = {
                    "id": new_id(), "sport": "football", "source": "footystats", "external_id": str(m["id"]),
                    "league": lg[0] or "Football", "country": lg[1], "home": home, "away": away,
                    "kickoff": kick.isoformat(), "date": kick.astimezone(tz).date().isoformat(),
                    "market": best["market"], "probability": best["probability"], "tier": "premium",
                    "status": "published" if st["auto_publish"] else "draft", "result": "pending",
                    "secret": seal({"pick": best["pick"], "label": best["label"], "odds": best["odds"],
                                    "basis": best["basis"], "analysis": analysis_text(m, best, home, away),
                                    "highlights": highlights(m),
                                    "alternatives": sorted((c for c in cands if c is not best), key=lambda c: -c["probability"])[:3]}),
                    "created_at": now_iso(), "updated_at": now_iso(), "created_by": "footystats",
                }
                res = await db.predictions.update_one({"source": "footystats", "external_id": doc["external_id"]},
                                                      {"$setOnInsert": doc}, upsert=True)
                if not res.upserted_id:
                    await db.predictions.update_one({"source": "footystats", "external_id": doc["external_id"],
                        "result": "pending", "staff_edited": {"$ne": True}, "kickoff": {"$gt": now_iso()}},
                        {"$set": {k: doc[k] for k in ("date", "kickoff", "league", "home", "away", "updated_at")}})
                created += 1 if res.upserted_id else 0
            page += 1
        await assign_free_tier(day, st["free_daily_count"])
    summary = {"scanned": scanned, "created": created, "below_threshold": skipped, "at": now_iso()}
    await db.meta.update_one({"key": "footystats_last_run"}, {"$set": summary}, upsert=True)
    return summary


async def assign_free_tier(day: str, count: int):
    """Top N auto predictions of the day are free; staff edits (tier_locked) are respected."""
    auto = await db.predictions.find({"sport": "football", "date": day, "source": "footystats", "status": "published", "tier_locked": {"$ne": True}},
                                     {"_id": 0, "id": 1}).sort("probability", -1).to_list(None)
    ids = [p["id"] for p in auto]
    await db.predictions.update_many({"id": {"$in": ids[:count]}}, {"$set": {"tier": "free"}})
    await db.predictions.update_many({"id": {"$in": ids[count:]}}, {"$set": {"tier": "premium"}})


async def settle_footystats(limit: int = 40) -> dict:
    from core import unseal
    cutoff = (now() - timedelta(hours=2, minutes=15)).isoformat()
    pending = await db.predictions.find({"source": "footystats", "result": "pending", "kickoff": {"$lt": cutoff}},
                                        {"_id": 0}).sort([("last_check", 1), ("kickoff", 1)]).to_list(limit)
    settled = 0
    for p in pending:
        await db.predictions.update_one({"id": p["id"]}, {"$set": {"last_check": now_iso()}})
        try:
            body = await fs_get("/match", {"match_id": p["external_id"]})
        except FootyError:
            continue
        d = body.get("data") or {}
        if isinstance(d, list):
            d = d[0] if d else {}
        if d.get("status") != "complete":
            continue
        fields = unseal(p.get("secret"))
        pick = fields.get("pick")
        try:
            scores = [d.get(k) for k in ("homeGoalCount", "awayGoalCount")]
            if not pick or any(not str(x).isdigit() for x in scores):
                raise ValueError
            h, a = map(int, map(str, scores))
            result = "won" if satisfies(pick, h, a) else "lost"
        except (TypeError, ValueError):
            await db.predictions.update_one({"id": p["id"], "result": "pending"},
                                            {"$set": {"result": "review_required"}})
            continue
        await db.predictions.update_one({"id": p["id"], "result": "pending"},
                                        {"$set": {"result": result, "metrics": metrics(fields, result), "ft": f"{h} - {a}", "settled_at": now_iso()}})
        settled += 1
    return {"checked": len(pending), "settled": settled}
