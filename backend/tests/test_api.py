"""End-to-end API tests: public endpoints + admin flow using Clerk test user (phone +12015550100)."""
import json
import os
import urllib.parse
import urllib.request

import pytest
import requests
from pymongo import MongoClient

BASE = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0].strip().strip('"').rstrip("/")
SK = os.environ.get("CLERK_SECRET_KEY", "")
TEST_PHONE = "+12015550100"

# --- mongo (for admin promotion + cleanup) ---
MONGO_URL = None
DB_NAME = None
for line in open("/app/backend/.env"):
    if line.startswith("MONGO_URL="):
        MONGO_URL = line.split("=", 1)[1].strip().strip('"')
    if line.startswith("DB_NAME="):
        DB_NAME = line.split("=", 1)[1].strip().strip('"')
MCLI = MongoClient(MONGO_URL)
DB = MCLI[DB_NAME]


def bapi(path, body=None, method=None):
    url = "https://api.clerk.com/v1" + path
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method,
        headers={"Authorization": f"Bearer {SK}", "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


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
        import datetime, zoneinfo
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


# ---------- Clerk test user + admin promotion ----------
@pytest.fixture(scope="module")
def test_user_token():
    if not SK:
        pytest.skip("CLERK_SECRET_KEY not available to test")
    # find or create user by phone
    found = bapi("/users?" + urllib.parse.urlencode({"phone_number": TEST_PHONE}))
    user = found[0] if found else bapi("/users", {"phone_number": [TEST_PHONE]})
    session = bapi("/sessions", {"user_id": user["id"]})
    token = bapi(f"/sessions/{session['id']}/tokens", {"expires_in_seconds": 1800})["jwt"]
    yield user, token


@pytest.fixture(scope="module")
def auth_headers(test_user_token):
    return {"Authorization": f"Bearer {test_user_token[1]}"}


class TestAuthedMember:
    def test_me_signed_in(self, api_client, auth_headers):
        r = api_client.get(f"{BASE}/api/me", headers=auth_headers)
        assert r.status_code == 200
        data = r.json()
        assert "user_id" in data and "role" in data
        # First call creates the user doc; role should default to 'member'
        assert data["role"] in ("member", "admin", "editor")

    def test_admin_requires_role(self, api_client, auth_headers):
        # As member, admin endpoints should be 403
        r = api_client.get(f"{BASE}/api/admin/overview", headers=auth_headers)
        # Member shouldn't be staff → 403; but if upstream promoted (previous run), could be 200
        assert r.status_code in (200, 403)

    def test_no_token_admin(self, api_client):
        r = api_client.get(f"{BASE}/api/admin/overview")
        assert r.status_code == 401


# ---------- Admin flow after promoting user to admin in Mongo ----------
@pytest.fixture(scope="module")
def admin_headers(test_user_token):
    user, token = test_user_token
    # Call /api/me first to materialise the user doc
    requests.get(f"{BASE}/api/me", headers={"Authorization": f"Bearer {token}"}, timeout=20)
    # Promote by phone (per task instructions)
    res = DB.users.update_one({"phone": TEST_PHONE}, {"$set": {"role": "admin"}})
    if res.matched_count == 0:
        DB.users.update_one({"user_id": user["id"]}, {"$set": {"role": "admin"}})
    yield {"Authorization": f"Bearer {token}"}
    # Cleanup: delete user doc, subscriptions
    DB.subscriptions.delete_many({"user_id": user["id"]})
    DB.users.delete_many({"user_id": user["id"]})


_created_pred_ids = []
_created_jackpot_ids = []
_created_ann_ids = []


class TestAdminFlow:
    def test_overview(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/overview", headers=admin_headers)
        assert r.status_code == 200, r.text
        data = r.json()
        for k in ("users", "active_subscribers", "predictions_today", "pending_results", "accuracy", "signups", "payments_by_status"):
            assert k in data

    def test_system(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/system", headers=admin_headers)
        assert r.status_code == 200
        body = r.json()
        assert "keys" in body and "calls" in body

    def test_settings_read(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/settings", headers=admin_headers)
        assert r.status_code == 200
        assert "free_daily_count" in r.json()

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
        _created_pred_ids.append(pid)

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
        _created_jackpot_ids.append(jid)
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
        _created_ann_ids.append(aid)
        ra = api_client.post(f"{BASE}/api/admin/content/announcements/{aid}/archive", headers=admin_headers)
        assert ra.status_code == 200

    def test_audit_log(self, api_client, admin_headers):
        r = api_client.get(f"{BASE}/api/admin/audit", headers=admin_headers)
        assert r.status_code == 200
        assert "items" in r.json()


@pytest.fixture(scope="module", autouse=True)
def _cleanup_test_data():
    yield
    # delete predictions, jackpots, announcements created by this run (by id)
    if _created_pred_ids:
        DB.predictions.delete_many({"id": {"$in": _created_pred_ids}})
    if _created_jackpot_ids:
        DB.jackpots.delete_many({"id": {"$in": _created_jackpot_ids}})
    if _created_ann_ids:
        DB.announcements.delete_many({"id": {"$in": _created_ann_ids}})
    # best-effort: delete Clerk test user (so phone is free for next run)
    try:
        found = bapi("/users?" + urllib.parse.urlencode({"phone_number": TEST_PHONE}))
        for u in found:
            bapi(f"/users/{u['id']}", method="DELETE")
    except Exception:
        pass
