import asyncio
import hashlib
import logging
import os
import random
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx
import football_espn

from badges import fixture_badges, footystats_badge
from core import FOOTBALL_MAX_DAYS, db, get_settings, new_id, now, now_iso, seal
from fixtures import football_pair, satisfies
from reporting import metrics

log = logging.getLogger("footystats")
BASE = "https://api.football-data-api.com"


class FootyError(Exception):
    pass


async def fs_get(client: httpx.AsyncClient, path: str, params: dict, cache_ttl: int = 0) -> dict:
    key = os.environ.get("FOOTYSTATS_API_KEY")
    if not key:
        raise FootyError("FOOTYSTATS_API_KEY is not set")
    ck = f"{hashlib.sha256(key.encode()).hexdigest()[:16]}:{path}?{sorted(params.items())}"
    if cache_ttl:
        hit = await db.api_cache.find_one({"key": ck, "expires": {"$gt": now()}}, {"_id": 0})
        if hit:
            return hit["payload"]
    last = "unknown error"
    for attempt in range(4):
        t0 = time.monotonic()
        status, remaining = 0, None
        try:
            r = await client.get(path, params={**params, "key": key})
            status = r.status_code
            body = r.json()
            if not isinstance(body, dict) or "data" not in body:
                raise ValueError("Invalid FootyStats response")
            remaining = (body.get("metadata") or {}).get("request_remaining")
            ok = r.is_success and body.get("success") is not False
            last = f"FootyStats request failed (HTTP {r.status_code})"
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
        if status in (400, 401, 403, 404, 429):
            break
        if attempt < 3:
            await asyncio.sleep(min(30, 2 ** attempt + random.random()))
    raise FootyError(last)


async def league_names(client: httpx.AsyncClient) -> dict:
    body = await fs_get(client, "/league-list", {"chosen_leagues_only": "true"}, cache_ttl=3600)
    out = {}
    for lg in body.get("data") or []:
        name = lg.get("name") or lg.get("league_name")
        for s in lg.get("season") or []:
            if s.get("id"):
                out[int(s["id"])] = (name, lg.get("country"), footystats_badge(lg.get("image"), "competitions"))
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


async def last_ten(client: httpx.AsyncClient, team_id: int) -> dict | None:
    body = await fs_get(client, "/lastx", {"team_id": team_id}, cache_ttl=43200)
    stamp = now().timestamp()
    for row in body.get("data") or []:
        if not isinstance(row, dict) or row.get("id") != team_id or row.get("last_x_match_num") != 10:
            continue
        stats = row.get("stats")
        last = _f(row.get("last_updated_match_timestamp"))
        if (isinstance(stats, dict) and stats.get("seasonMatchesPlayed_overall") == 10
                and last and stamp - 120 * 86400 <= last < stamp):
            return stats
    return None


def form_candidates(home: dict, away: dict) -> list:
    """Use the mean of the two observed rates, without inventing missing odds."""
    for stats in (home, away):
        over15, over25, over35 = (stats.get(f"seasonOver{line}Num_overall") for line in (15, 25, 35))
        if type(over15) is not int or type(over25) is not int or type(over35) is not int:
            return []
        if not (0 <= over35 <= over25 <= over15 <= 10) or not over15:
            return []
    fields = [
        ("O1.5", "Over 1.5 goals", "seasonOver15Num_overall"),
        ("O2.5", "Over 2.5 goals", "seasonOver25Num_overall"),
        ("U2.5", "Under 2.5 goals", "seasonOver25Num_overall"),
        ("U3.5", "Under 3.5 goals", "seasonOver35Num_overall"),
        ("GG", "Both teams to score: Yes", "seasonBTTS_overall"),
        ("NG", "Both teams to score: No", "seasonBTTS_overall"),
    ]
    out = []
    for pick, label, field in fields:
        a, b = home.get(field), away.get(field)
        if type(a) is not int or type(b) is not int or not (0 <= a <= 10 and 0 <= b <= 10):
            continue
        if pick.startswith("U") or pick == "NG":
            a, b = 10 - a, 10 - b
        out.append({"pick": pick, "label": label, "probability": (a + b) * 5, "odds": None,
                    "market": "Both teams to score" if pick in ("GG", "NG") else "Over/Under goals",
                    "basis": f"FootyStats last 10 matches per team. Home team {a}/10, away team {b}/10."})
    return out


def highlights(m: dict) -> list:
    h = []
    if _f(m.get("pre_match_home_ppg")) and _f(m.get("pre_match_away_ppg")):
        h.append(f"Points per game before kick-off: home {m.get('pre_match_home_ppg')} vs away {m.get('pre_match_away_ppg')}")
    for f, lbl in [("btts_potential", "BTTS potential"), ("o25_potential", "Over 2.5 potential"),
                   ("o15_potential", "Over 1.5 potential"), ("avg_potential", "Average goals potential")]:
        if _f(m.get(f)):
            h.append(f"{lbl}: {m.get(f)}{'' if f == 'avg_potential' else '%'}")
    if _f(m.get("odds_ft_1")) and _f(m.get("odds_ft_x") or m.get("odds_ft_X")) and _f(m.get("odds_ft_2")):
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
    async with httpx.AsyncClient(base_url=BASE, timeout=httpx.Timeout(20, connect=5)) as client:
        return await _generate(client)


async def _generate(client: httpx.AsyncClient) -> dict:
    st = await get_settings()
    tz = ZoneInfo(st["footystats_timezone"])
    leagues = {}
    try:
        leagues = await league_names(client)
    except FootyError as e:
        log.warning("league list failed: %s", e)
    created = skipped = scanned = missing = form_count = 0
    team_form: dict[int, dict | None] = {}
    form_available = True
    qualifying = set()
    start = now().astimezone(tz).date()
    horizon = min(FOOTBALL_MAX_DAYS, int(st["football_days_ahead"]))
    # Preserve the original pick if a newly enabled league covers an already published game.
    supplements = await db.predictions.find({"sport": "football", "source": "espn",
        "status": "published", "kickoff": {"$gt": now_iso()}}, {"date": 1, "home": 1, "away": 1}).to_list(None)
    published = {(p["date"], football_pair(p)) for p in supplements}
    for offset in range(horizon + 1):
        day = (start + timedelta(days=offset)).isoformat()
        # Refresh near-term matches hourly. Cache the longer calendar across syncs.
        ttl = 1800 if offset <= 3 else 21600
        page, max_page = 1, 1
        while page <= max_page:
            body = await fs_get(client, "/todays-matches", {"date": day, "timezone": st["footystats_timezone"], "page": page}, cache_ttl=ttl)
            max_page = int((body.get("pager") or {}).get("max_page") or 1)
            fixtures = body.get("data") or []
            ids = [str(m["id"]) for m in fixtures if m.get("id") is not None]
            stored = await db.predictions.find({"source": "footystats", "external_id": {"$in": ids}},
                                               {"_id": 0, "secret": 0}).to_list(None) if ids else []
            known = {p["external_id"]: p for p in stored}
            for m in fixtures:
                scanned += 1
                if m.get("status") not in (None, "incomplete") or not m.get("date_unix") or m.get("id") is None:
                    continue
                kick = datetime.fromtimestamp(int(m["date_unix"]), timezone.utc)
                if kick <= now():
                    continue
                markets = candidates(m)
                use_form = not markets
                if use_form and form_available:
                    # Bound extra requests and reuse teams that play again in this window.
                    teams = (m.get("homeID"), m.get("awayID"))
                    if all(type(t) is int and t > 0 for t in teams) and teams[0] != teams[1]:
                        try:
                            for team in teams:
                                if team not in team_form and len(team_form) < 60:
                                    team_form[team] = await last_ten(client, team)
                        except FootyError:
                            form_available = False
                        home_form, away_form = (team_form.get(t) for t in teams)
                        if home_form and away_form:
                            markets = form_candidates(home_form, away_form)
                if not markets:
                    missing += 1
                    continue
                cands = [c for c in markets if c["probability"] >= st["min_probability"]]
                if not cands:
                    skipped += 1
                    continue
                best = max(cands, key=lambda c: (c["probability"], c["odds"] or 0))
                for candidate in cands:
                    candidate["probability"] = round(candidate["probability"], 1)
                home = m.get("home_name") or f"Team {m.get('homeID')}"
                away = m.get("away_name") or f"Team {m.get('awayID')}"
                competition = int(m.get("competition_id") or 0)
                lg = leagues.get(competition, (m.get("league_name"), m.get("country"), None))
                logos = fixture_badges(footystats_badge(m.get("home_image"), "teams"),
                                       footystats_badge(m.get("away_image"), "teams"), lg[2])
                if kick <= now():
                    continue
                if use_form:
                    form_count += 1
                    analysis = (f"{best['label']} occurred at an average rate of {best['probability']}% "
                                f"across the two teams’ recent games. {best['basis']} "
                                "This historical rate does not account for the next opponent or lineup changes.")
                    evidence = [best["basis"], "Historical frequency, not a guaranteed outcome."]
                else:
                    analysis = analysis_text(m, best, home, away)
                    evidence = highlights(m)
                qualifying.add(competition)
                doc = {
                    "id": new_id(), "sport": "football", "source": "footystats", "external_id": str(m["id"]),
                    "league": lg[0] or (f"Competition {competition}" if competition else "Football"),
                    "country": lg[1], "home": home, "away": away, **logos,
                    "kickoff": kick.isoformat(), "date": kick.astimezone(tz).date().isoformat(),
                    "market": best["market"], "probability": best["probability"], "tier": "premium",
                    "status": "published" if st["auto_publish"] else "draft", "result": "pending",
                    "created_at": now_iso(), "updated_at": now_iso(), "created_by": "footystats",
                }
                if (doc["date"], football_pair(doc)) in published:
                    continue
                fields = ["date", "kickoff", "home", "away", *logos]
                if lg[0]:
                    fields.extend(["league", "country"])
                previous = known.get(doc["external_id"])
                if previous and (previous.get("staff_edited") or previous.get("result") != "pending"
                                 or all(previous.get(k) == doc[k] for k in fields)):
                    continue
                doc["secret"] = seal({"pick": best["pick"], "label": best["label"], "odds": best["odds"],
                                    "basis": best["basis"], "analysis": analysis, "highlights": evidence,
                                    "recent_form": use_form,
                                    "alternatives": sorted((c for c in cands if c is not best), key=lambda c: -c["probability"])[:3]})
                res = await db.predictions.update_one({"source": "footystats", "external_id": doc["external_id"]},
                                                      {"$setOnInsert": doc}, upsert=True)
                if not res.upserted_id:
                    fields.append("updated_at")
                    await db.predictions.update_one({"source": "footystats", "external_id": doc["external_id"],
                        "result": "pending", "staff_edited": {"$ne": True}, "kickoff": {"$gt": now_iso()}},
                        {"$set": {k: doc[k] for k in fields}})
                created += 1 if res.upserted_id else 0
            page += 1
    summary = {"scanned": scanned, "created": created, "below_threshold": skipped, "at": now_iso(),
               "days_ahead": horizon, "selected_leagues": len(set(leagues.values())), "qualifying_leagues": len(qualifying),
               "missing_data": missing, "form_qualified": form_count}
    await db.meta.update_one({"key": "footystats_last_run"}, {"$set": summary}, upsert=True)
    return summary


async def settle_footystats(limit: int = 40) -> dict:
    async with httpx.AsyncClient(base_url=BASE, timeout=httpx.Timeout(20, connect=5)) as client:
        return await _settle(client, limit)


async def _settle(client: httpx.AsyncClient, limit: int) -> dict:
    from core import unseal
    cutoff = (now() - timedelta(hours=2, minutes=15)).isoformat()
    pending = await db.predictions.find({"source": "footystats", "result": "pending", "kickoff": {"$lt": cutoff}},
                                        {"_id": 0}).sort([("last_check", 1), ("kickoff", 1)]).to_list(limit)
    settled = 0
    for p in pending:
        await db.predictions.update_one({"id": p["id"]}, {"$set": {"last_check": now_iso()}})
        try:
            body = await fs_get(client, "/match", {"match_id": p["external_id"]})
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


async def refresh_football():
    """Keep the standalone API populated when there is no scheduled worker."""
    while True:
        delay = 3600
        try:
            if os.getenv("FOOTYSTATS_API_KEY"):
                await fetch_and_generate()
                await settle_footystats()
        except FootyError as exc:
            log.warning("Football sync unavailable (%s)", exc)
            await db.meta.update_one({"key": "footystats_last_error"},
                                     {"$set": {"at": now_iso(), "error": str(exc)}}, upsert=True)
            delay = 900
        except Exception as exc:
            log.warning("Football sync failed (%s)", type(exc).__name__)
            delay = 900
        try:
            await football_espn.refresh()
        except Exception:
            log.exception("ESPN football refresh failed")
            delay = 900
        await asyncio.sleep(delay)
