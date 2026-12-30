import core
import server


def test_all_sports_and_jackpots(api_client, admin_headers):
    for sport in ("football", "basketball"):
        r = api_client.post("/api/admin/predictions", json={
            "home": "A", "away": "B", "league": "Cup", "sport": sport, "market": "Winner", "pick": "1",
            "label": "Home", "status": "published", "kickoff": "2027-01-01T15:00:00+03:00"})
        assert r.is_success
    rows = api_client.get("/api/predictions?sport=all&date=2027-01-01").json()["items"]
    assert len(rows) == 2 and all("pick" not in row and row["locked"] for row in rows)
    for outcome in ("won", "pending"):
        assert api_client.post("/api/admin/jackpots", json={"name": "Cup", "status": "published",
            "fixtures": [{"home": "A", "away": "B", "pick": "1", "outcome": outcome}]}).is_success
    assert api_client.get("/api/results?filter=jackpots").json()["total"] == 1


def test_payment_filters(api_client, admin_headers):
    response = api_client.get("/api/admin/payments?status=failed&start=2026-11-01&end=2026-11-02&q=%2B254")
    assert response.is_success and response.json()["sum_success"] == 0
    assert api_client.get("/api/admin/payments?start=bad").status_code == 422


def test_notice_scope(api_client):
    import asyncio
    server.app.dependency_overrides[core.current_member] = lambda: {"user_id": "m", "role": "member"}
    asyncio.run(core.notify("m", "One", "Text"))
    rows = api_client.get("/api/me/notifications").json()
    assert not rows[0]["read"]
    assert not api_client.get("/api/me/notifications").json()[0]["read"]
    api_client.post("/api/me/notifications/" + rows[0]["id"] + "/read")
    assert api_client.get("/api/me/notifications").json()[0]["read"]
