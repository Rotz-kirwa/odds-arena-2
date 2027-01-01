import asyncio
from datetime import datetime, timedelta, timezone

import basketball_ticket as tickets
import core
import scoreboard


def test_ticket_thresholds_use_distinct_games_one_book_and_unrounded_prices():
    pool = [dict(price=1.2, confidence=80, external_id=str(i), kickoff=str(i), book="One") for i in range(7)]
    assert tickets.choose(pool[:6]) is None  # 1.20 ** 6 = 2.985984
    for change in ({"price": 1.004}, {"external_id": "1"}, {"confidence": 79.99}, {"book": "Two"}):
        assert tickets.choose(pool[:6] + [pool[6] | change]) is None
    selection = tickets.choose(pool)
    assert selection["odds"] == 3.58
    assert selection["estimate"] == 21


def test_daily_ticket_is_frozen_private_then_public_with_finals(api_client, isolated, monkeypatch):
    day = core.now().astimezone(scoreboard.TZ).date() + timedelta(days=1)
    kickoff = datetime(day.year, day.month, day.day, 12, tzinfo=timezone.utc)
    events = []
    for i in range(7):
        events.append({
            "id": str(i), "date": kickoff.isoformat(), "league": "NCAA Men" if i % 2 else "NBA",
            "status": {"type": {"name": "STATUS_SCHEDULED", "state": "pre"}},
            "competitions": [{
                "competitors": [{"homeAway": side, "team": {"displayName": side + str(i)},
                                 "records": [{"type": "total", "summary": "15-3"}]} for side in ("home", "away")],
                "odds": [{"provider": {"name": "One"}, "moneyline": {
                    "home": {"close": {"odds": "-500"}}, "away": {"close": {"odds": "+400"}}}}],
            }],
        })

    async def board(client, requested):
        return events if requested == day else []

    monkeypatch.setattr(scoreboard, "load_board", board)
    url = f"/api/predictions?sport=basketball&date={day}"
    archive = "/api/results?filter=basketball-jackpots"
    asyncio.run(scoreboard.refresh())
    ticket = api_client.get(url).json()["ticket"]
    assert ticket["count"] == 7 and ticket["locked"] and ticket["odds"] == 3.58
    assert "legs" not in ticket and "secret" not in ticket
    saved = asyncio.run(isolated.meta.find_one({"kind": tickets.KIND}))
    assert tickets.view(saved, {"football"})["locked"]
    assert not tickets.view(saved, {"jackpots"})["locked"]
    leg = tickets.view(saved, {"basketball"})["legs"][0]
    assert leg["probability"] >= 80 and "One" in leg["analysis"] and "15-3" in leg["highlights"][1]
    events[0]["competitions"][0]["odds"][0]["moneyline"]["home"]["close"]["odds"] = "-1000"
    asyncio.run(scoreboard.refresh())
    assert api_client.get(url).json()["ticket"] == ticket
    for i, event in enumerate(events[:-1]):
        event["status"]["type"] = {"name": "STATUS_FINAL", "state": "post", "completed": True}
        teams = event["competitions"][0]["competitors"]
        teams[0]["score"], teams[1]["score"] = ("85", "91") if i == 1 else ("95", "90")
    asyncio.run(scoreboard.refresh())
    assert api_client.get(archive).json()["total"] == 0
    events[-1]["status"]["type"] = {"name": "STATUS_POSTPONED", "state": "pre"}
    asyncio.run(scoreboard.refresh())
    result = api_client.get(archive).json()
    assert result["total"] == 1
    final = result["items"][0]
    assert final == api_client.get(url).json()["ticket"]
    assert not final["locked"] and final["result"] == "lost" and final["settled_odds"] == 2.99
    assert final["legs"][0]["odds"] == 1.2 and final["legs"][0]["result"] == "won"
    assert final["legs"][1]["ft"] == "85 - 91" and final["legs"][1]["result"] == "lost"
    assert final["legs"][-1]["result"] == "void"
    assert api_client.get("/api/results?filter=jackpots").json()["total"] == 0
