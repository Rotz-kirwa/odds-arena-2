"""Isolated FastAPI route coverage."""
import core
import server

BASE = ""
# ---------- Public endpoints ----------
class TestPublic:
    def test_root(self, api_client):
        r = api_client.get(f"{BASE}/api/")
        assert r.status_code == 200
        assert "message" in r.json()

    def test_packages(self, api_client):
        r = api_client.get(f"{BASE}/api/packages")
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list) and len(data) > 0
        assert all("name" in p and "price" in p and "_id" not in p for p in data)
        prices = {p["slug"]: p["price"] for p in data}
        assert prices["daily-jackpot"] == 30
        assert "free" not in prices

    def test_announcements(self, api_client):
        r = api_client.get(f"{BASE}/api/announcements")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_results(self, api_client):
        r = api_client.get(f"{BASE}/api/results")
        assert r.status_code == 200
        assert "items" in r.json()

    def test_stats(self, api_client):
        r = api_client.get(f"{BASE}/api/stats")
        assert r.status_code == 200
        body = r.json()
        assert "won" in body and "lost" in body and "streak" in body

    def test_jackpots(self, api_client):
        r = api_client.get(f"{BASE}/api/jackpots")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_predictions_today(self, api_client):
        import datetime
        import zoneinfo
        today = datetime.datetime.now(zoneinfo.ZoneInfo("Africa/Nairobi")).date().isoformat()
        r = api_client.get(f"{BASE}/api/predictions?sport=football&date={today}")
        assert r.status_code == 200
        body = r.json()
        assert body["date"] == today
        assert "items" in body and "next_date" in body and "counts" in body
        # If today empty, next_date must be a date string or None
        if not body["items"]:
            assert body["next_date"] is None or len(body["next_date"]) == 10

    def test_predictions_bad_sport(self, api_client):
        r = api_client.get(f"{BASE}/api/predictions?sport=tennis")
        assert r.status_code == 400

    def test_me_requires_auth(self, api_client):
        r = api_client.get(f"{BASE}/api/me")
        assert r.status_code == 401


def test_member_denied(api_client):
    server.app.dependency_overrides[core.current_member] = lambda: {"user_id": "member", "role": "member"}
    assert api_client.get("/api/admin/overview").status_code == 403
    assert api_client.get("/api/admin/users").status_code == 403


def test_no_token_admin(api_client):
    assert api_client.get("/api/admin/overview").status_code == 401


class TestAdminFlow:
    def test_overview(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/overview", headers=admin_headers)
        assert r.status_code == 200, r.text
        data = r.json()
        for k in ("users", "active_subscribers", "predictions_today", "pending_results", "accuracy", "signups", "payments_by_status"):
            assert k in data

    def test_settings_read(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/settings", headers=admin_headers)
        assert r.status_code == 200
        assert r.json()["free_daily_count"] == 0
        assert api_client.patch(f"{BASE}/api/admin/settings", headers=admin_headers,
                                json={"free_daily_count": 1}).status_code == 422

    def test_list_packages_admin(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/packages", headers=admin_headers)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_users_list(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/users", headers=admin_headers)
        assert r.status_code == 200
        assert "items" in r.json() and "roles" in r.json()

    def test_payments_list(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/payments", headers=admin_headers)
        assert r.status_code == 200
        assert "items" in r.json() and "sum_success" in r.json()

    def test_create_pred_and_publish(self, api_client, admin_headers):
        payload = {
            "sport": "basketball", "league": "TEST_NBA",
            "home": "TEST_Lakers", "away": "TEST_Celtics",
            "kickoff": "2026-12-31T20:00:00+03:00",
            "market": "Match winner", "pick": "1", "label": "TEST_Lakers to win",
            "probability": 72, "odds": 1.8, "analysis": "test", "highlights": ["a", "b"],
            "tier": "premium", "status": "draft",
        }
        r = api_client.post(f"{BASE}/api/admin/predictions", json=payload, headers=admin_headers)
        assert r.status_code == 200, r.text
        pid = r.json()["id"]

        # Publish
        rp = api_client.patch(f"{BASE}/api/admin/predictions/{pid}",
                              json={"status": "published"}, headers=admin_headers)
        assert rp.status_code == 200

        # Verify via list
        rl = api_client.get(f"{BASE}/api/admin/predictions?q=TEST_Lakers", headers=admin_headers)
        assert rl.status_code == 200
        items = rl.json()["items"]
        assert any(p["id"] == pid and p["status"] == "published" for p in items)

        # Grade via result win
        rg = api_client.post(f"{BASE}/api/admin/predictions/{pid}/result",
                             json={"result": "won"}, headers=admin_headers)
        assert rg.status_code == 200
        assert rg.json()["result"] == "won"

        # Archive (cleanup soft)
        ra = api_client.patch(f"{BASE}/api/admin/predictions/{pid}",
                              json={"status": "archived"}, headers=admin_headers)
        assert ra.status_code == 200

    def test_create_jackpot(self, api_client, admin_headers):
        payload = {
            "name": "TEST_Mega Jackpot", "prize": "KSh 1,000,000",
            "closes_at": "2026-12-31T18:00:00+03:00",
            "tier": "premium", "status": "draft",
            "fixtures": [
                {"home": "TEST_A", "away": "TEST_B", "league": "L1", "kickoff": "", "pick": "1", "odds": 2.1},
                {"home": "TEST_C", "away": "TEST_D", "league": "L1", "kickoff": "", "pick": "X", "odds": 3.0},
            ],
        }
        r = api_client.post(f"{BASE}/api/admin/jackpots", json=payload, headers=admin_headers)
        assert r.status_code == 200, r.text
        jid = r.json()["id"]
        # Update
        payload["status"] = "archived"
        ru = api_client.put(f"{BASE}/api/admin/jackpots/{jid}", json=payload, headers=admin_headers)
        assert ru.status_code == 200

    def test_announcement_create_archive(self, api_client, admin_headers):
        r = api_client.post(f"{BASE}/api/admin/content/announcements",
                            json={"title": "TEST_Announce", "body": "hello", "level": "info", "active": True},
                            headers=admin_headers)
        assert r.status_code == 200, r.text
        aid = r.json()["id"]
        ra = api_client.post(f"{BASE}/api/admin/content/announcements/{aid}/archive", headers=admin_headers)
        assert ra.status_code == 200

    def test_audit_log(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/audit", headers=admin_headers)
        assert r.status_code == 200
        assert "items" in r.json()


def test_shared_cache_only_for_public_anonymous_reads(api_client):
    for url in ["/api/stats", "/api/packages", "/api/announcements", "/api/posts"]:
        assert api_client.get(url).headers["cache-control"].startswith("public, max-age=")
        for headers in ({"Cookie": "preference=test"}, {"Authorization": "Bearer dummy"}):
            assert api_client.get(url, headers=headers).headers["cache-control"] == "private, no-store"
    for url in ["/api/clerk/config", "/api/me", "/api/me/payments", "/api/jackpots",
                "/api/predictions", "/api/predictions?days_ahead=-1"]:
        assert api_client.get(url).headers["cache-control"] == "private, no-store"
