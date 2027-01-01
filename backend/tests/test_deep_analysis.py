import asyncio
from datetime import timedelta
from unittest.mock import AsyncMock

import pytest

import core
import deep_analysis
import server


def test_analysis_in_each_package(api_client):
    packages = api_client.get("/api/packages").json()
    assert len(packages) == 5
    for plan in packages:
        assert sum(f.casefold() in deep_analysis.ANALYSIS_LABELS for f in plan["features"]) == 1
        if plan["slug"] == "daily-football":
            assert plan["features"] == [
                "All Premium Football Predictions",
                "Detailed Match Analysis & Highlights",
                "Advanced AI Deep Analysis",
                "90%+ AI Confidence-Filtered Picks",
                "Daily Predictions & Performance Tracking",
            ]
        else:
            assert "90%+ AI Confidence-Filtered Picks" not in plan["features"]
        if plan["slug"] == "daily-basketball":
            assert plan["features"] == server.BASKETBALL_FEATURES
        if plan["slug"] == "daily-jackpot":
            assert plan["name"] == "Jackpot Premium Package"
            assert plan["features"] == server.JACKPOT_FEATURES
        assert not plan["ai_available"]


@pytest.fixture
def selections(isolated, monkeypatch):
    monkeypatch.setattr(server, "optional_member", AsyncMock(return_value={"role": "member", "user_id": "demo"}))
    for sport in ("football", "basketball"):
        asyncio.run(isolated.predictions.insert_one({
            "id": sport, "sport": sport, "source": "manual", "home": "East", "away": "West",
            "status": "published", "tier": "premium", "market": "Winner", "probability": 60,
            "secret": core.seal({"label": "East to win", "pick": "1", "odds": 2.0}),
        }))
    asyncio.run(isolated.jackpots.insert_one({
        "id": "ticket", "status": "published", "tier": "premium", "fixtures": [{"home": "A", "away": "B"}],
        "secret": core.seal({"picks": [{"pick": "X", "odds": 2.5}]}),
    }))
    return isolated


@pytest.mark.parametrize("package", server.DEFAULT_PACKAGES, ids=lambda plan: plan["slug"])
def test_scope_and_offline_breakdown(api_client, selections, package):
    asyncio.run(selections.subscriptions.insert_one({
        "user_id": "demo", "sports": package["sports"], "starts_at": core.now_iso(),
        "expires_at": (core.now() + timedelta(days=package["days"])).isoformat(),
    }))
    for sport in ("football", "basketball", "jackpots"):
        path = "/api/jackpots/ticket/ai" if sport == "jackpots" else f"/api/predictions/{sport}/ai"
        response = api_client.get(path)
        if sport not in package["sports"]:
            assert response.status_code == 403
        else:
            assert response.status_code == 200
            assert response.json()["kind"] == "statistics"
            assert ("40.0%" if sport == "jackpots" else "50.0%") in response.json()["text"]


def test_ticket_cache_checks_access_and_reacts_to_edits(api_client, selections, monkeypatch):
    url = "/api/jackpots/ticket/ai"
    generator = AsyncMock(side_effect=["First", "Revised", TimeoutError()])
    monkeypatch.setattr(deep_analysis, "configured", lambda: True)
    monkeypatch.setattr(deep_analysis, "generate", generator)
    access = {"jackpots"}
    monkeypatch.setattr(server, "active_sports", AsyncMock(return_value=access))
    for _ in range(2):
        assert api_client.get(url).json() == {"kind": "ai", "text": "First"}
    generator.assert_awaited_once()
    access.clear()
    assert api_client.get(url).status_code == 403
    access.add("jackpots")
    for pick, expected in [("1", "ai"), ("2", "statistics")]:
        secret = core.seal({"picks": [{"pick": pick}]})
        asyncio.run(selections.jackpots.update_one({"id": "ticket"}, {"$set": {"secret": secret}}))
        assert api_client.get(url).json()["kind"] == expected
    asyncio.run(selections.jackpots.update_one({"id": "ticket"}, {"$set": {"status": "draft"}}))
    assert api_client.get(url).status_code == 404


def test_jackpot_insights_follow_pick_access_and_edits(api_client, admin_headers, isolated, monkeypatch):
    access = set()
    monkeypatch.setattr(server, "active_sports", AsyncMock(return_value=access))
    fixtures = [
        {"home": "A", "away": "B", "pick": "1X", "insight": "The hosts have held their shape well."},
        {"home": "C", "away": "D", "pick": "X2", "insight": "The visitors defend well on the road."},
        {"home": "E", "away": "F", "pick": "12", "insight": "Both teams attack late in games."},
    ]
    payload = {"name": "Test Cup", "status": "published", "tier": "premium", "fixtures": fixtures}
    response = api_client.post("/api/admin/jackpots", json=payload)
    assert response.is_success
    jid = response.json()["id"]
    stored = asyncio.run(isolated.jackpots.find_one({"id": jid}))
    assert all("insight" not in row and "pick" not in row for row in stored["fixtures"])
    locked = api_client.get("/api/jackpots").json()[0]
    assert locked["locked"] and all("insight" not in row and "pick" not in row for row in locked["fixtures"])
    assert api_client.get(f"/api/jackpots/{jid}/ai").status_code == 403

    access.add("jackpots")
    for path in ("/api/jackpots", "/api/admin/jackpots"):
        rows = api_client.get(path).json()[0]["fixtures"]
        assert [(f["pick"], f["insight"]) for f in rows] == [(f["pick"], f["insight"]) for f in fixtures]
    breakdown = api_client.get(f"/api/jackpots/{jid}/ai").json()["text"]
    for text in ("a home win or draw", "a draw or away win", "a win for either side", fixtures[0]["insight"]):
        assert text in breakdown
    fixtures[0]["insight"] = "Updated match insight."
    fixtures[1].pop("insight")
    assert api_client.put(f"/api/admin/jackpots/{jid}", json=payload).is_success
    rows = api_client.get("/api/jackpots").json()[0]["fixtures"]
    assert rows[0]["insight"] == fixtures[0]["insight"] and not rows[1]["insight"]
    fixtures[0]["insight"] = "a" * 321
    assert api_client.put(f"/api/admin/jackpots/{jid}", json=payload).status_code == 422
