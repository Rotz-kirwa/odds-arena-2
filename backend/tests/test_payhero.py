from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi import HTTPException

import core
import payments
import server


@pytest.fixture
def checkout(api_client, monkeypatch):
    member = {"user_id": "member", "phone": "+254712345678"}
    server.app.dependency_overrides[core.current_member] = lambda: member
    package = next(p for p in api_client.get("/api/packages").json() if p["price"] == 50)
    body = {"package_id": package["id"], "checkout_id": "c" * 32}
    channel = {"id": 8, "account_id": 42, "channel_type": "bank", "is_active": True,
               "account_number": "private", "short_code": "private"}
    status = {"success": True, "status": "SUCCESS", "provider": "m-pesa", "amount": 50,
              "provider_reference": "AB12345678", "reference": "provider-ref", "phone_number": "0712345678"}
    posts = []

    async def provider(method, path, **kw):
        if path.endswith("/payment_channels"):
            return {"payment_channels": [channel]}
        if method == "POST":
            posts.append(kw["json"])
            return {"reference": "provider-ref", "status": "QUEUED", "success": True}
        assert path.endswith("/transaction-status")
        return status

    monkeypatch.setattr(payments, "payhero", provider)
    return body, channel, status, posts, member


def test_channel_options(api_client, checkout, monkeypatch):
    methods = api_client.get("/api/payments/methods").json()
    assert methods == {"stk": True, "manual": {"type": "bank"}, "hosted": False}
    monkeypatch.setenv("PAYHERO_LIPWA_HANDLE", "evil.example/path")
    assert not api_client.get("/api/payments/methods").json()["hosted"]
    monkeypatch.setenv("PAYHERO_LIPWA_HANDLE", "example-business")
    assert api_client.get("/api/payments/methods").json()["hosted"]


@pytest.mark.parametrize("bad", [{"id": 9}, {"account_id": 99}, {"is_active": False}])
def test_wrong_channel_blocks_charge(api_client, checkout, bad):
    body, channel, _, posts, _ = checkout
    channel.update(bad)
    assert api_client.get("/api/payments/methods").status_code == 503
    assert api_client.post("/api/payments/stk", json={**body, "phone": "0712345678"}).status_code == 503
    assert not posts


def test_stk_without_public_callback(api_client, checkout, monkeypatch):
    body, _, status, posts, _ = checkout
    monkeypatch.delenv("PUBLIC_ORIGIN")
    response = api_client.post("/api/payments/stk", json={**body, "phone": "+254712345678", "amount": 1})
    pid = response.json()["id"]
    assert len(posts) == 1 and "callback_url" not in posts[0]
    assert posts[0]["amount"] == 50 and posts[0]["channel_id"] == 8
    assert posts[0]["provider"] == "m-pesa" and posts[0]["external_reference"] == pid
    status["external_reference"] = pid
    claim = {**body, "code": "AB12345678"}
    assert api_client.post("/api/payments/verify-code", json=claim).json()["status"] == "success"
    assert api_client.post("/api/payments/verify-code", json=claim).status_code == 409
    assert api_client.get("/api/payments/" + pid).json()["status"] == "success"


def test_hosted_receipt_binding(api_client, checkout, monkeypatch):
    body, _, status, posts, member = checkout
    assert api_client.post("/api/payments/hosted", json=body).status_code == 503
    monkeypatch.setenv("PAYHERO_LIPWA_HANDLE", "example-business")
    order = api_client.post("/api/payments/hosted", json=body).json()
    assert api_client.post("/api/payments/hosted", json=body).json() == order
    link = urlsplit(order["url"])
    assert link.netloc == "lipwa.link" and link.path == "/example-business"
    assert parse_qs(link.query) == {"amount": ["50"], "channel_id": ["8"], "reference": [order["id"]]}
    path = "/api/payments/" + order["id"] + "/confirm"
    claim = {"reference": "AB12345678"}
    member["user_id"] = "other"
    assert api_client.post(path, json=claim).status_code == 404
    member["user_id"] = "member"
    assert api_client.post(path, json=claim).status_code == 409
    status["external_reference"] = order["id"]
    for bad in ({"amount": 1}, {"channel_id": 55}, {"account_id": 2}, {"status": "FAILED"},
                {"currency": "USD"}, {"provider": "unknown"}, {"provider_reference": "OTHER12345"}):
        with pytest.raises(HTTPException):
            payments.hosted_receipt({"reference": claim["reference"], "id": order["id"], "amount": 50,
                                     "channel": 8, "account": "42"}, {**status, **bad})
    for _ in range(2):
        assert api_client.post(path, json=claim).json()["status"] == "success"
    assert not posts


def test_leave_hosted_then_stk(api_client, checkout, monkeypatch):
    body, _, _, posts, _ = checkout
    monkeypatch.setenv("PAYHERO_LIPWA_HANDLE", "example-business")
    pid = api_client.post("/api/payments/hosted", json=body).json()["id"]
    stk = {**body, "checkout_id": "a" * 32, "phone": "0712345678"}
    assert api_client.post("/api/payments/stk", json=stk).status_code == 409
    assert api_client.post("/api/payments/" + pid + "/leave").json()["status"] == "failed"
    assert api_client.post("/api/payments/stk", json=stk).json()["status"] == "queued"
    assert len(posts) == 1
