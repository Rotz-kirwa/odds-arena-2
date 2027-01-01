"""Public provider summaries and admin listings share ticket assignments."""
import asyncio
from datetime import timedelta

import core
import server
import subscriber_sms


def ticket(provider, name, **fields):
    return {
        "provider": provider, "name": name, "status": "published", "tier": "premium",
        "prize": "KSh 100,000", "closes_at": (core.now() + timedelta(hours=3)).isoformat(),
        "fixtures": [{"home": "A", "away": "B", "pick": "1X", "insight": "Protected reasoning"}],
        **fields,
    }


def test_three_provider_categories(api_client, admin_headers):
    by_provider = {}
    for key in ("sportpesa", "betika", "mozzart"):
        result = api_client.post("/api/admin/jackpots", json=ticket(key, "Weekend"))
        assert result.status_code == 200
        by_provider[key] = result.json()["id"]
        assert api_client.post("/api/admin/jackpots", json=ticket(key, "Future", status="draft")).is_success
    previews = api_client.get("/api/jackpots/providers").json()
    assert set(previews) == set(by_provider)
    for key, tid in by_provider.items():
        assert previews[key]["id"] == tid and previews[key]["games"] == 1
        assert set(previews[key]) == {"id", "name", "games", "closes_at", "prize"}
        public = api_client.get(f"/api/jackpots?provider={key}").json()
        assert len(public) == 1 and public[0]["provider"] == key and public[0]["locked"]
        assert "pick" not in public[0]["fixtures"][0] and "insight" not in public[0]["fixtures"][0]
        staff = api_client.get(f"/api/admin/jackpots?provider={key}").json()
        assert {item["status"] for item in staff} == {"draft", "published"}
        assert all(item["provider"] == key for item in staff)
    assert api_client.get("/api/jackpots?provider=other").status_code == 422
    assert api_client.post("/api/admin/jackpots", json=ticket("other", "Test")).status_code == 422


def test_move_and_archive_publish_flow(api_client, admin_headers):
    body = ticket("betika", "Weekend")
    tid = api_client.post("/api/admin/jackpots", json=body).json()["id"]
    path = f"/api/admin/jackpots/{tid}"
    body["provider"] = "mozzart"
    assert api_client.put(path, json=body).is_success
    assert api_client.get("/api/jackpots?provider=betika").json() == []
    assert list(api_client.get("/api/jackpots/providers").json()) == ["mozzart"]
    body["status"] = "archived"
    assert api_client.put(path, json=body).is_success
    assert api_client.get("/api/jackpots/providers").json() == {}
    assert api_client.get("/api/jackpots?provider=mozzart").json() == []


def test_previews_skip_closed_settled_and_draft_rounds(api_client, admin_headers):
    def create(**fields):
        return api_client.post("/api/admin/jackpots", json=ticket("sportpesa", "Round", **fields)).json()["id"]
    create(closes_at=(core.now() - timedelta(hours=1)).isoformat())
    create(status="draft")
    create(fixtures=[{"home": "A", "away": "B", "pick": "1", "outcome": "won"}])
    assert not api_client.get("/api/jackpots/providers").json()
    undated = create(closes_at="")
    assert api_client.get("/api/jackpots/providers").json()["sportpesa"]["id"] == undated
    create()
    soon = create(closes_at=(core.now() + timedelta(hours=1)).isoformat())
    assert api_client.get("/api/jackpots/providers").json()["sportpesa"]["id"] == soon


def test_recognizable_legacy_names_only(isolated):
    for ident, name in (("sportpesa", "Sport Pesa Mega"), ("betika", "BETIKA"),
                        ("mozzart", "Mozart Bet"), ("unclear", "Weekend")):
        asyncio.run(isolated.jackpots.insert_one({"id": ident, "name": name}))
    asyncio.run(server.migrate())
    asyncio.run(server.migrate())
    for doc in asyncio.run(isolated.jackpots.find().to_list(None)):
        assert doc.get("provider") == (None if doc["id"] == "unclear" else doc["id"])


def test_jackpot_window_gates_previews_picks_sms_and_results(api_client, admin_headers, monkeypatch):
    start = core.now().astimezone(server.TZ).replace(hour=10, minute=0, second=0, microsecond=0)
    end = start + timedelta(hours=2)
    body = ticket("betika", "Midday", opens_at=start.isoformat(), closes_at=end.isoformat())
    path = "/api/admin/jackpots"
    jid = api_client.post(path, json=body).json()["id"]
    saved = api_client.get(path).json()[0]
    assert saved["opens_at"] == start.astimezone(core.timezone.utc).isoformat()
    for at, active in [(start - timedelta(seconds=1), False), (start, True), (end, False)]:
        monkeypatch.setattr(server, "now", lambda: at)
        assert bool(api_client.get("/api/jackpots?provider=betika").json()) == active
        assert bool(api_client.get("/api/jackpots/providers").json()) == active
        assert api_client.get(f"/api/jackpots/{jid}/ai").status_code == (403 if active else 404)
        assert api_client.get("/api/predictions").json()["counts"]["jackpots"] == int(active)
        assert ("jackpots" in asyncio.run(subscriber_sms.selections(at))) == active
    body["fixtures"][0]["outcome"] = "won"
    body.pop("opens_at")
    assert api_client.put(f"{path}/{jid}", json=body).is_success
    assert api_client.get(path).json()[0]["opens_at"] == saved["opens_at"]
    assert api_client.get("/api/results?filter=jackpots").json()["total"] == 1
    monkeypatch.setattr(server, "now", lambda: start - timedelta(seconds=1))
    assert api_client.get("/api/results?filter=jackpots").json()["total"] == 0


def test_schedule_validation_and_delete(api_client, admin_headers, isolated):
    path = "/api/admin/jackpots"
    body = ticket("mozzart", "Weekend")
    for opening in ("invalid", "2029-01-01T08:00", body["closes_at"], (core.now() + timedelta(days=1)).isoformat()):
        assert api_client.post(path, json={**body, "opens_at": opening}).status_code == 422
    jid = api_client.post(path, json=body).json()["id"]
    body.update(name="Extended weekend", opens_at=core.now().isoformat())
    assert api_client.put(f"{path}/{jid}", json=body).is_success
    assert api_client.get("/api/jackpots/providers").json()["mozzart"]["name"] == body["name"]
    asyncio.run(isolated.analyses.insert_one({"match_id": "jackpot:" + jid}))
    assert api_client.delete(f"{path}/{jid}").is_success
    assert api_client.delete(f"{path}/{jid}").status_code == 404
    assert api_client.get(path).json() == []
    assert api_client.get("/api/jackpots").json() == []
    assert api_client.get("/api/jackpots/providers").json() == {}
    assert not asyncio.run(isolated.analyses.find_one({"match_id": "jackpot:" + jid}))
    assert asyncio.run(isolated.audit_logs.find_one({"action": "jackpot.delete", "target": jid}))


def test_scheduled_preview_only_shows_fixtures_until_open(api_client, admin_headers, monkeypatch):
    start = core.now() + timedelta(hours=2)
    end = start + timedelta(hours=4)
    for title, offset, status in [("Later", 2, "published"), ("Next", 0, "published"), ("Draft", -1, "draft")]:
        body = ticket("betika", title, opens_at=(start + timedelta(hours=offset)).isoformat(),
                      closes_at=end.isoformat(), status=status, result_summary="Private summary")
        assert api_client.post("/api/admin/jackpots", json=body).is_success

    async def subscribed(_member):
        return {"jackpots"}

    monkeypatch.setattr(server, "active_sports", subscribed)
    path = "/api/jackpots?include_upcoming=true"
    summary = "/api/jackpots/providers?include_upcoming=true"
    assert api_client.get(path + "&provider=sportpesa").json() == []
    preview, = api_client.get(path).json()
    assert preview == api_client.get(path + "&provider=betika").json()[0]
    assert preview["name"] == "Next" and preview["scheduled"] and preview["locked"]
    assert preview["fixtures"] == [{"home": "A", "away": "B", "kickoff": ""}]
    assert not {"secret", "_id", "result_summary", "created_by"}.intersection(preview)
    assert api_client.get(summary).json()["betika"]["scheduled"]
    monkeypatch.setattr(server, "now", lambda: start)
    live, later = api_client.get(path).json()
    assert not live["locked"] and live["fixtures"][0]["pick"] == "1X"
    assert later["scheduled"] and later["locked"]
    assert api_client.get(summary).json()["betika"]["name"] == "Next"
    monkeypatch.setattr(server, "now", lambda: end)
    assert api_client.get(path).json() == []
    assert api_client.get(summary).json() == {}


def test_jackpot_delete_requires_admin(api_client):
    assert api_client.delete("/api/admin/jackpots/private").status_code in (401, 403)
