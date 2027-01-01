import asyncio
import json

import pytest
import requests

import admin_access
import core
import server

ADMINS = {"user_a": "first@example.test", "user_b": "second@example.test"}


@pytest.fixture
def access(api_client, monkeypatch):
    monkeypatch.setenv("ADMIN_ACCOUNTS", json.dumps(ADMINS))
    user = {"user_id": "user_a", "session_id": "sess_1"}
    server.app.dependency_overrides[core.require_user] = lambda: user
    records = {
        "sessions": {"id": "sess_1", "user_id": "user_a", "client_id": "client_1", "status": "active"},
        "clients": {"session_ids": ["sess_1"], "last_active_session_id": "sess_1",
                    "last_authentication_strategy": "email_code"},
        "users": {"id": "user_a", "primary_email_address_id": "email_1", "email_addresses": [
            {"id": "email_1", "email_address": ADMINS["user_a"], "verification": {"status": "verified"}}]},
    }
    monkeypatch.setattr(admin_access, "_get", lambda client, resource, identifier: records[resource])
    return user, records


def test_check_only_configured_addresses(api_client, access, monkeypatch):
    path = "/api/admin/auth/check"
    for address in ADMINS.values():
        assert api_client.post(path, json={"email": address.upper()}).json() == {"allowed": True}
    for address in ["other@example.test", "first+alias@example.test", "first@example.test.invalid"]:
        assert api_client.post(path, json={"email": address}).status_code == 403
    for value in ("", "{}", '{"user_a":"first@example.test"}', json.dumps({**ADMINS, "user_c": "third@example.test"})):
        monkeypatch.setenv("ADMIN_ACCOUNTS", value)
        assert api_client.post(path, json={"email": "first@example.test"}).status_code == 503


def test_delete_member(api_client, access, isolated):
    import fulfillment

    async def setup():
        await isolated.users.insert_one({"user_id": "target", "env": core.ENV, "role": "member",
                                         "phone": "+254712345678", "auth_provider": "onfon"})
        for uid in ("target", "other"):
            for _ in range(2):
                await core.notify(uid, "Notice", "Hello")
                await isolated.leases.insert_one({"user_id": uid, "expires": core.now()})
        await isolated.subscriptions.insert_one({"id": "active", "user_id": "target", "payment_id": "original",
            "starts_at": "2020", "expires_at": "2099", "sms_due": "2025"})
        await isolated.payments.insert_one({"id": "original", "user_id": "target", "status": "success",
            "amount": 50, "package_id": "daily", "activated": True, "fulfillment": "granted"})
        await isolated.payments.insert_one({"id": "paid", "user_id": "target", "status": "success",
                                            "amount": 50, "package_id": "daily"})

    asyncio.run(setup())
    path = "/api/admin/users/target"
    listing = api_client.get("/api/admin/users").json()["items"]
    assert {row["user_id"]: row["can_delete"] for row in listing} == {"user_a": False, "target": True}
    assert api_client.delete(path).json() == {"ok": True}
    assert api_client.delete(path).status_code == 404
    assert api_client.get("/api/admin/users?role=member").json()["total"] == 0

    async def check():
        assert not await isolated.users.find_one({"user_id": "target"})
        for table in (isolated.notifications, isolated.leases):
            assert await table.count_documents({"user_id": "target"}) == 0
            assert await table.count_documents({"user_id": "other"}) == 2
        sub = await isolated.subscriptions.find_one({"id": "active"})
        assert sub["revoked"] and "sms_due" not in sub
        assert await isolated.audit_logs.count_documents({"action": "user.delete", "target": "target"}) == 1
        payment = await isolated.payments.find_one({"id": "paid"})
        assert payment["amount"] == 50
        assert await fulfillment.activate(payment) is None
        assert (await isolated.payments.find_one({"id": "paid"}))["fulfillment"] == "review"
        assert await fulfillment.activate({"id": "original"}) is None
        await fulfillment.deliver_receipts()
        original = await isolated.payments.find_one({"id": "original"})
        assert original["fulfillment"] == "granted" and original["receipt_skipped"]
        assert not await isolated.notifications.find_one({"user_id": "target"})
        assert await isolated.subscriptions.count_documents({"user_id": "target"}) == 1

    asyncio.run(check())
    access[0]["user_id"] = "target"
    assert api_client.get("/api/me").status_code == 403


def test_delete_protects_admins_and_other_environments(api_client, access, isolated):
    for uid, role, env, status in [
        ("user_a", "admin", core.ENV, 409), ("user_b", "member", core.ENV, 409),
        ("staff", "admin", core.ENV, 409), ("elsewhere", "member", "other", 404),
    ]:
        if uid != "user_a":
            asyncio.run(isolated.users.insert_one({"user_id": uid, "role": role, "env": env}))
        assert api_client.delete("/api/admin/users/" + uid).status_code == status
        assert asyncio.run(isolated.users.find_one({"user_id": uid}))
    server.app.dependency_overrides[core.current_member] = lambda: {"user_id": "member", "role": "member"}
    assert api_client.delete("/api/admin/users/staff").status_code == 403


@pytest.mark.parametrize("uid", ADMINS)
def test_verified_admin_flow(api_client, access, uid):
    user, records = access
    user["user_id"] = records["sessions"]["user_id"] = records["users"]["id"] = uid
    records["users"]["email_addresses"][0]["email_address"] = ADMINS[uid]
    me = api_client.get("/api/me").json()
    assert me["role"] == "admin" and me["staff"] and me["email"] == ADMINS[uid]
    assert api_client.get("/api/admin/overview").status_code == 200
    assert api_client.get("/api/admin/users?role=admin").json()["total"] == 1
    assert api_client.get("/api/admin/users?role=member").json()["total"] == 0
    assert api_client.patch("/api/admin/users/third/role", json={"role": "admin"}).status_code in (404, 405)
    records["clients"]["last_authentication_strategy"] = "oauth_google"
    assert api_client.get("/api/admin/users").status_code == 403


@pytest.mark.parametrize("role", ["editor", "admin"])
def test_stale_staff_denied(api_client, access, isolated, role):
    user, _ = access
    user["user_id"] = "old"
    asyncio.run(isolated.users.insert_one({"user_id": "old", "role": role, "profile_at": core.now_iso(),
                                           "email": ADMINS["user_a"]}))
    assert not api_client.get("/api/me").json()["staff"]
    assert api_client.get("/api/admin/overview").status_code == 403
    assert api_client.get("/api/admin/users").status_code == 403


@pytest.mark.parametrize("resource,changes", [
    ("clients", {"last_authentication_strategy": "password"}),
    ("clients", {"last_authentication_strategy": "oauth_google"}),
    ("clients", {"last_authentication_strategy": None}),
    ("clients", {"session_ids": ["sess_1", "sess_2"]}),
    ("sessions", {"status": "revoked"}),
    ("sessions", {"user_id": "user_b"}),
    ("sessions", {"actor": {"sub": "other"}}),
    ("users", {"banned": True}),
    ("users", {"email_addresses": [{"id": "email_1", "email_address": "other@example.test", "verification": {"status": "verified"}}]}),
    ("users", {"email_addresses": [{"id": "email_1", "email_address": ADMINS["user_a"], "verification": {"status": "unverified"}}]}),
])
def test_admin_verification_fails_closed(api_client, access, resource, changes):
    _, records = access
    records[resource].update(changes)
    assert api_client.get("/api/admin/overview").status_code == 403


def test_no_cached_admin_fallback(api_client, access, monkeypatch):
    assert api_client.get("/api/me").status_code == 200

    def unavailable(*args):
        raise requests.Timeout()

    monkeypatch.setattr(admin_access, "_get", unavailable)
    assert api_client.get("/api/admin/overview").status_code == 503


def test_live_admin_requires_production_origin(api_client, access, monkeypatch):
    user, _ = access
    monkeypatch.setenv("CLERK_PUBLISHABLE_KEY", "pk_live_fixture")
    monkeypatch.setenv("ADMIN_ORIGIN", "https://admin.example.test")
    assert api_client.get("/api/admin/overview").status_code == 403
    user["claims"] = {"azp": "https://example.test"}
    assert api_client.get("/api/admin/overview").status_code == 403
    user["claims"] = {"azp": "https://admin.example.test"}
    assert api_client.get("/api/admin/overview").status_code == 200


def test_disabled_admin_cannot_sign_in(api_client, access, isolated):
    asyncio.run(isolated.users.insert_one({"user_id": "user_a", "role": "admin", "disabled": True}))
    assert api_client.get("/api/admin/users").status_code == 403
