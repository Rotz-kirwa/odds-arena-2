import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import core
import football_espn
import server


def event_at(kickoff):
    return {
        "id": "12", "date": kickoff.isoformat(), "status": {"type": {"name": "STATUS_SCHEDULED"}},
        "competitions": [{"competitors": [
            {"homeAway": "away", "team": {"displayName": "West Ham United"}},
            {"homeAway": "home", "team": {"displayName": "Chelsea",
                                          "logo": "https://a.espncdn.com/i/teamlogos/soccer/500/363.png"}},
        ], "odds": [{"provider": {"name": "Test"}, "moneyline": {
            side: {"close": {"odds": price}} for side, price in [("home", "-120"), ("draw", "+300"), ("away", "+400")]
        }}]}],
    }


def test_window_prices_and_settlement(api_client, isolated, monkeypatch):
    monkeypatch.setenv("ESPN_FOOTBALL_ENABLED", "1")
    day = core.now().astimezone(football_espn.TZ).date() + timedelta(days=2)
    kick = datetime(day.year, day.month, day.day, 12, tzinfo=timezone.utc)
    event = event_at(kick)
    async def load(client, slug, requested):
        return [(event, "Premier League", None)] if slug == "eng.1" and requested == day else []
    monkeypatch.setattr(football_espn, "load", load)
    asyncio.run(football_espn.refresh())
    asyncio.run(football_espn.refresh())
    path = "/api/predictions?sport=football&upcoming=true&days_ahead="
    assert not api_client.get(path + "1").json()["items"]
    preview, = api_client.get(path + "2").json()["items"]
    assert preview["locked"] and "pick" not in preview
    monkeypatch.setattr(server, "active_sports", AsyncMock(return_value={"football"}))
    row, = api_client.get(path + "2").json()["items"]
    assert row["date"] == day.isoformat() and row["source"] == "espn"
    assert row["pick"] == "1X" and row["probability"] == 79.9 and row["odds"] is None
    assert row["home_logo"].endswith("/363.png") and "Draw" in row["highlights"][0]
    assert api_client.get("/api/predictions?sport=basketball&date=" + day.isoformat()).json()["items"] == []
    monkeypatch.setattr(football_espn, "now", lambda: kick + timedelta(days=3))
    monkeypatch.setenv("ESPN_FOOTBALL_ENABLED", "0")
    event["status"]["type"] = {"name": "STATUS_FULL_TIME", "completed": True}
    for team in event["competitions"][0]["competitors"]:
        team["score"] = "1"
    asyncio.run(football_espn.refresh(results_only=True))
    final, = api_client.get("/api/results?filter=football").json()["items"]
    assert final["id"] == row["id"] and final["result"] == "won" and final["ft"] == "1 - 1"


def test_primary_pick_wins_and_missing_prices_are_skipped(isolated, monkeypatch):
    monkeypatch.setenv("ESPN_FOOTBALL_ENABLED", "1")
    kick = core.now() + timedelta(days=1)
    day = kick.astimezone(football_espn.TZ).date()
    event = event_at(kick)
    async def load(client, slug, requested):
        return [(event, "Premier League", None)] if slug == "eng.1" and requested == day else []
    monkeypatch.setattr(football_espn, "load", load)
    asyncio.run(isolated.predictions.insert_one({
        "id": "primary", "source": "footystats", "status": "published", "sport": "football",
        "home": "Chelsea FC", "away": "West Ham Utd", "date": day.isoformat(), "kickoff": kick.isoformat(),
    }))
    asyncio.run(football_espn.refresh())
    assert asyncio.run(isolated.predictions.count_documents({})) == 1
    event["competitions"][0]["odds"][0]["moneyline"].pop("draw")
    assert football_espn.prediction(event, "League", None, "eng.1", core.now(), core.DEFAULT_SETTINGS) is None
