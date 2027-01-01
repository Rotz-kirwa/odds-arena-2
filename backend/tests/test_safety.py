from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import HTTPException

import clerk_auth
import core
import footystats
import payments
import recovery
import server


@pytest.mark.parametrize("secret,away", [("invalid", 0), (None, None)])
async def test_review_ungradeable(isolated, monkeypatch, secret, away):
    await isolated.predictions.insert_one(dict(id="x", external_id="x", source="footystats", kickoff="2020",
        result="pending", secret=secret or core.seal({"pick": "1"})))
    monkeypatch.setattr(footystats, "fs_get", AsyncMock(return_value={"data": {
        "status": "complete", "homeGoalCount": 1, "awayGoalCount": away}}))
    await footystats.settle_footystats()
    assert (await isolated.predictions.find_one())["result"] == "review_required"


async def test_restore_integrity(isolated, tmp_path):
    await isolated.users.insert_one({"name": "private-user"})
    path = tmp_path / await recovery.backup()
    assert b"private-user" not in path.read_bytes()
    target = await recovery.restore(path, isolated.options["dsn"])
    assert (await target.users.find_one())["name"] == "private-user"
    path.write_bytes(path.read_bytes().splitlines(keepends=True)[0])
    with pytest.raises(ValueError):
        recovery.verify(path)


def test_session_origin(monkeypatch):
    monkeypatch.setattr(clerk_auth, "_jwks_client", Mock())
    monkeypatch.setattr(clerk_auth.jwt, "decode", lambda *a, **kw: {"azp": "https://foreign.test"})
    with pytest.raises(HTTPException):
        clerk_auth.verify_session_token("test")


def test_early_callback_and_duplicate_checkout(api_client, monkeypatch, isolated):
    server.app.dependency_overrides[core.current_member] = lambda: {"user_id": "m", "role": "member"}
    seen = []

    async def provider(method, path, **kw):
        if path.endswith("/payment_channels"):
            return {"payment_channels": [{"id": 8, "is_active": True, "account_id": 42, "channel_type": "bank"}]}
        if method == "POST":
            seen.append(kw["json"])
            pid = kw["json"]["external_reference"]
            request = Mock(json=AsyncMock(return_value={"response": {"User_Reference": pid}}))
            assert await payments.callback("local", request) == {"received": True}
            return {"reference": "provider"}
        return {"reference": "provider", "provider": "m-pesa", "phone_number": "0712345678",
                "amount": 50, "provider_reference": "AB12345678", "status": "SUCCESS"}

    monkeypatch.setattr(payments, "payhero", provider)
    package = next(p for p in api_client.get("/api/packages").json() if p["price"] == 50)
    body = dict(package_id=package["id"], phone="0712345678", checkout_id="a"*32)
    pid = api_client.post("/api/payments/stk", json=body).json()["id"]
    assert api_client.post("/api/payments/stk", json=body).json()["id"] == pid
    assert api_client.post("/api/payments/stk", json={**body, "checkout_id": "b"*32}).json()["id"] == pid
    assert len(seen) == 1
    assert api_client.get("/api/payments/" + pid).json()["status"] == "queued"
    for _ in range(2):
        assert api_client.post("/api/pay/payhero/local", json={"response": {"User_Reference": pid}}).is_success
    assert api_client.get("/api/payments/" + pid).json()["status"] == "success"


@pytest.mark.parametrize("field,bad", [("phone_number", "0799999999"), ("channel_id", 7), ("amount", 49),
                                      ("currency", "USD"), ("transaction_date", "2020-01-01T00:00:00Z")])
def test_payment_binding(field, bad):
    data = dict(status="SUCCESS", provider="m-pesa", phone_number="0712345678", amount=50,
                channel_id=8, provider_reference="AB12345678", transaction_date=core.now_iso())
    assert payments.verified_code(data, 50, "0712345678", 8)
    with pytest.raises(HTTPException):
        payments.verified_code({**data, field: bad}, 50, "0712345678", 8)

async def test_staff_lease_and_revalidation(isolated):
    actor = {"user_id": "u", "role": "admin"}
    await isolated.users.insert_one(dict(actor))
    async with core.staff_change(actor):
        with pytest.raises(HTTPException) as conflict:
            async with core.staff_change(actor):
                pytest.fail("overlapping staff changes")
        assert conflict.value.status_code == 409
    await isolated.users.update_one({"user_id": "u"}, {"$set": {"disabled": True}})
    with pytest.raises(HTTPException) as disabled:
        async with core.staff_change(actor):
            pytest.fail("disabled admin")
    assert disabled.value.status_code == 403


async def test_environment_boundary(isolated):
    await isolated.users.insert_one({"user_id": "other", "env": "live", "role": "admin"})
    with pytest.raises(HTTPException):
        await core.current_member({"user_id": "other"})


def test_cors(api_client):
    for origin, expected in [("https://example.test", 200), ("https://foreign.test", 400)]:
        assert api_client.options("/api/me", headers={"Origin": origin,
            "Access-Control-Request-Method": "GET"}).status_code == expected


async def test_postgres_retention(isolated):
    from retention import prune
    await isolated.api_calls.insert_one({"at": core.now_iso()})
    await isolated.api_calls.insert_one({"at": "2001-01-01T00:00:00+00:00"})
    await isolated.api_calls.insert_one({"at": "invalid"})
    assert (await prune(isolated))["api_calls"] == 1
    assert await isolated.api_calls.count_documents({}) == 3
    assert (await prune(isolated, apply=True))["api_calls"] == 1
    assert await isolated.api_calls.count_documents({}) == 2
