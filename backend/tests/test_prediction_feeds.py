import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import core
import footystats
import scoreboard
import server
from badges import footystats_badge, nba_badge


def assert_premium_preview(row):
    assert row["locked"] and row["tier"] == "premium"
    assert not {"secret", "pick", "label", "odds", "probability", "highlights",
                "analysis", "basis", "alternatives"}.intersection(row)


def test_legacy_free_pick_requires_access_to_its_sport(api_client, isolated, monkeypatch):
    asyncio.run(isolated.predictions.insert_one({
        "id": "legacy", "sport": "football", "status": "published", "tier": "free",
        "probability": 80, "secret": core.seal({"pick": "1", "analysis": "Home form"}),
    }))
    path = "/api/predictions/legacy"
    assert_premium_preview(api_client.get(path).json())
    assert api_client.get(path + "/ai").status_code == 403
    monkeypatch.setattr(server, "active_sports", AsyncMock(return_value={"basketball"}))
    assert_premium_preview(api_client.get(path).json())
    monkeypatch.setattr(server, "active_sports", AsyncMock(return_value={"football"}))
    row = api_client.get(path).json()
    assert not row["locked"] and row["pick"] == "1" and row["analysis"] == "Home form"


def test_badges_restrict_urls_to_provider_assets():
    assert footystats_badge("teams/a.png", "teams") == "https://cdn.footystats.org/img/teams/a.png"
    for invalid in (None, "", "teams/../test.png", "teams/a.png?key=bad", "https://example.com/teams/a.png"):
        assert footystats_badge(invalid, "teams") is None
    assert nba_badge("https://example.com/i/teamlogos/nba/500/scoreboard/sa.png") is None


def test_missing_football_stats_use_complete_recent_samples_only(api_client, isolated, monkeypatch):
    date = (core.now().astimezone(server.TZ).date() + timedelta(days=2)).isoformat()
    kick = datetime.fromisoformat(date).replace(hour=12, tzinfo=timezone.utc)
    looked_up = []

    async def fetch(client, path, params, cache_ttl):
        if path == "/league-list":
            return {"data": [{"name": "Primera División", "country": "Argentina", "season": [{"id": 99}]}]}
        if path == "/lastx":
            team = params["team_id"]
            looked_up.append(team)
            stats = {"seasonMatchesPlayed_overall": 9 if team == 3 else 10, "seasonOver15Num_overall": 7,
                     "seasonOver25Num_overall": 5, "seasonOver35Num_overall": 1 if team == 1 else 3}
            return {"data": [{"id": team, "last_x_match_num": 10, "stats": stats,
                              "last_updated_match_timestamp": (core.now() - timedelta(days=200 if team == 4 else 1)).timestamp()}]}
        if params["date"] != date:
            return {"data": []}
        return {"data": [{"id": i, "date_unix": kick.timestamp(), "competition_id": 99,
                          "homeID": 1, "awayID": i, "o15_potential": 69 if i == 5 else 0}
                         for i in [2, 3, 4, 5]]}

    monkeypatch.setattr(footystats, "fs_get", fetch)
    result = asyncio.run(footystats.fetch_and_generate())
    assert result["form_qualified"] == 1 and result["missing_data"] == 2 and result["below_threshold"] == 1
    assert looked_up == [1, 2, 3, 4]
    monkeypatch.setattr(server, "active_sports", AsyncMock(return_value={"football"}))
    rows = api_client.get("/api/predictions?sport=football&upcoming=true").json()["items"]
    assert len(rows) == 1 and rows[0]["recent_form"] and rows[0]["country"] == "Argentina"
    assert rows[0]["probability"] == 80 and rows[0]["pick"] == "U3.5" and rows[0]["odds"] is None
    assert "9/10" in rows[0]["highlights"][0] and "7/10" in rows[0]["highlights"][0]


def test_upcoming_football_spans_leagues_dates_and_pages(api_client, isolated, monkeypatch):
    today = core.now().astimezone(server.TZ).date()
    calls = []

    async def fetch(client, path, params, cache_ttl):
        if path == "/league-list":
            return {"data": [{"name": name, "country": country, "season": [{"id": i}]}
                             for i, name, country in [(1, "Premiership", "Scotland"),
                                (2, "League Cup", "England"), (3, "Primera División", "Argentina")]]}
        offset = (datetime.fromisoformat(params["date"]).date() - today).days
        page = params["page"]
        calls.append((offset, page, cache_ttl))
        if offset not in (2, 20, 30):
            return {"data": []}
        kick = datetime.fromisoformat(params["date"]).replace(hour=12, tzinfo=timezone.utc)
        competition = {2: 1, 20: 2, 30: 3}[offset]
        return {"pager": {"max_page": 2 if offset == 20 else 1},
                "data": [{"id": offset * 10 + page, "competition_id": competition, "date_unix": kick.timestamp(),
                          "home_name": "Home", "away_name": "Away", "o15_potential": 85}]}

    monkeypatch.setattr(footystats, "fs_get", fetch)
    asyncio.run(isolated.settings.insert_one({"key": "general", "free_daily_count": 1}))
    result = asyncio.run(footystats.fetch_and_generate())
    assert result["created"] == 4 and result["selected_leagues"] == result["qualifying_leagues"] == 3
    assert (20, 2, 21600) in calls and (2, 1, 1800) in calls
    assert asyncio.run(footystats.fetch_and_generate())["created"] == 0
    path = "/api/predictions?sport=football&upcoming=true"
    rows = api_client.get(path).json()["items"]
    assert [r["country"] for r in rows] == ["Scotland", "England", "England", "Argentina"]
    for row in rows:
        assert_premium_preview(row)
    assert api_client.get(path + "&date=" + today.isoformat()).status_code == 400
    assert api_client.get("/api/predictions?sport=basketball&upcoming=true").status_code == 400
    for row, change in zip(rows, [{"status": "draft"}, {"kickoff": "2020"}, {"result": "won"}]):
        asyncio.run(isolated.predictions.update_one({"id": row["id"]}, {"$set": change}))
    assert [r["country"] for r in api_client.get(path).json()["items"]] == ["Argentina"]
    asyncio.run(isolated.settings.update_one({"key": "general"}, {"$set": {"football_days_ahead": 7}}))
    assert api_client.get(path).json()["items"] == []
    calls.clear()
    asyncio.run(footystats.fetch_and_generate())
    assert max(day for day, _, _ in calls) == 7


def test_separate_feeds_and_calendar(api_client, monkeypatch):
    day = core.now().astimezone(server.TZ).date() + timedelta(days=2)
    kick = datetime(day.year, day.month, day.day, 12, tzinfo=timezone.utc)
    date = day.isoformat()

    cdn = "https://cdn.footystats.org/img/"
    images = {}

    async def fetch(client, path, params, cache_ttl):
        if path == "/league-list":
            return {"data": [{"name": "League", "image": cdn + "competitions/league.png", "season": [{"id": 3}]}]}
        assert path == "/todays-matches"
        if params["date"] != date:
            return {"data": []}
        return {"data": [{"id": i, "date_unix": kick.timestamp(), "competition_id": 3, **images,
                          "home_name": f"Home {i}", "away_name": "Away", "o15_potential": pct}
                         for i, pct in enumerate([92, 81, 70, 69])]}

    monkeypatch.setattr(footystats, "fs_get", fetch)
    assert asyncio.run(footystats.fetch_and_generate())["created"] == 3
    images.update(home_image="teams/home.png", away_image=cdn + "teams/away.png")
    assert asyncio.run(footystats.fetch_and_generate())["created"] == 0
    event = {"id": "1", "date": kick.isoformat(), "status": {"type": {"name": "STATUS_SCHEDULED", "state": "pre"}},
             "competitions": [{"competitors": [{"homeAway": side, "team": {"displayName": side}}
                                               for side in ("home", "away")],
                               "odds": [{"moneyline": {"home": {"close": {"odds": "-400"}},
                                                       "away": {"close": {"odds": "+350"}}}}]}]}

    async def board(client, requested):
        return [event] if requested == day else []

    monkeypatch.setattr(scoreboard, "load_board", board)
    assert asyncio.run(scoreboard.refresh())["qualified"] == 1
    upcoming = api_client.get("/api/predictions?sport=football").json()
    assert upcoming["next_date"] == date
    assert upcoming["available_dates"] == [date]
    previews = api_client.get(f"/api/predictions?date={date}&sport=all").json()["items"]
    assert len(previews) == 4
    for row in previews:
        assert_premium_preview(row)
    monkeypatch.setattr(server, "active_sports", AsyncMock(return_value={"football", "basketball"}))
    rows = api_client.get(f"/api/predictions?date={date}&sport=football").json()["items"]
    assert len(rows) == 3 and all(r["source"] == "footystats" and r["sport"] == "football" for r in rows)
    assert sorted(r["probability"] for r in rows) == [70, 81, 92]
    for row in rows:
        assert row["home_logo"] == cdn + "teams/home.png"
        assert row["away_logo"] == cdn + "teams/away.png"
        assert row["league_logo"] == cdn + "competitions/league.png"
        assert row["pick"] == "O1.5" and row["highlights"]
    basketball = api_client.get(f"/api/predictions?date={date}&sport=basketball").json()["items"]
    assert len(basketball) == 1
    assert basketball[0]["source"] == "espn" and basketball[0]["sport"] == "basketball"
    assert basketball[0]["pick"] == "1" and basketball[0]["highlights"]
    nba = "https://a.espncdn.com/i/teamlogos/"
    event["league_logo"] = nba + "leagues/500/nba.png"
    for side in event["competitions"][0]["competitors"]:
        side["team"]["logo"] = nba + "nba/500/scoreboard/" + side["homeAway"] + ".png"
    asyncio.run(scoreboard.refresh())
    event["status"]["type"] = {"name": "STATUS_FINAL", "state": "post"}
    for side, score in zip(event["competitions"][0]["competitors"], ["115", "103"]):
        side["score"] = score
    asyncio.run(scoreboard.refresh())
    assert api_client.get("/api/predictions/" + basketball[0]["id"]).json()["result"] == "won"
    final = api_client.get("/api/results?filter=basketball").json()["items"][0]
    assert final["home_logo"] == nba + "nba/500/scoreboard/home.png"
    assert final["away_logo"] == nba + "nba/500/scoreboard/away.png"
    assert final["league_logo"] == event["league_logo"]
    assert all(r["result"] == "pending" for r in api_client.get(f"/api/predictions?date={date}").json()["items"])


def test_home_preview_order_limit_and_access(api_client, isolated, monkeypatch):
    day = (core.now().astimezone(server.TZ).date() + timedelta(days=1)).isoformat()

    async def seed():
        for idx, league in enumerate("AABBCDEF"):
            await isolated.predictions.insert_one({
                "id": str(idx), "league": league, "sport": "football", "status": "published",
                "date": day, "kickoff": f"{day}T1{idx}:00:00+00:00", "result": "pending",
                "secret": core.seal({"pick": "2", "highlights": ["Analysis"]}),
            })

    asyncio.run(seed())
    path = "/api/predictions?sport=football&upcoming=true&days_ahead=2&preview=true"
    guest = api_client.get(path, headers={"Accept-Encoding": "gzip"})
    assert guest.headers["content-encoding"] == "gzip"
    assert guest.headers["cache-control"] == "private, no-store"
    assert [row["id"] for row in guest.json()["items"]] == list("024567")
    for row in guest.json()["items"]:
        assert_premium_preview(row)
    monkeypatch.setattr(server, "active_sports", AsyncMock(return_value={"football"}))
    paid = api_client.get(path)
    assert paid.headers["cache-control"] == "private, no-store"
    assert all(row["pick"] == "2" for row in paid.json()["items"])
    assert api_client.get("/api/predictions?preview=true").status_code == 400
