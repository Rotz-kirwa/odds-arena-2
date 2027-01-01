import asyncio
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from fastapi import HTTPException

import core
import server
import welcome

PHONE = "+12015550110"
BODY = {"consent": True, "phone": PHONE}
URL = "/api/me/welcome"


@pytest.fixture
def member(api_client, monkeypatch):
    server.app.dependency_overrides[core.require_user] = lambda: {"user_id": "new"}
    monkeypatch.setattr(core, "_clerk_profile", lambda uid: {"is_admin": False, "phone": PHONE})
    return api_client


@pytest.fixture
def sender(monkeypatch):
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "test_token")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "1234")
    monkeypatch.setenv("WHATSAPP_WELCOME_TEMPLATE", "arena_welcome")
    client = MagicMock()
    post = AsyncMock(return_value=httpx.Response(200, json={"messages": [{"id": "msg"}]}))
    client.return_value.__aenter__.return_value.post = post
    monkeypatch.setattr(welcome.httpx, "AsyncClient", client)
    return post


def test_new_account_welcomed_once_without_provider(member, isolated):
    for _ in range(2):
        guide = member.get(URL).json()
        assert not guide["available"]
        assert guide["title"] == "🎯 WELCOME TO ODDSARENA AI!"
        assert "👑 Monthly All-Access — KSh 1,000 (30 Days)" in guide["message"]
        assert "Free (free)" not in guide["message"]
    assert member.post(URL + "/whatsapp", json=BODY).status_code == 503
    notes = asyncio.run(isolated.notifications.find({"user_id": "new"}).to_list(5))
    assert len(notes) == 1 and notes[0]["body"] == guide["message"]
    assert notes[0]["title"] == guide["title"]
    assert asyncio.run(isolated.sms_log.count_documents({})) == 0


async def test_email_only_cannot_create_a_member_but_existing_accounts_work(monkeypatch, isolated):
    monkeypatch.setattr(core, "_clerk_profile", lambda uid: {"is_admin": False, "email": "user@example.org"})
    with pytest.raises(HTTPException) as denied:
        await core.current_member({"user_id": "email"})
    assert denied.value.status_code == 409
    assert not await isolated.users.find_one({"user_id": "email"})
    await isolated.users.insert_one({"user_id": "existing", "role": "member", "env": core.ENV})
    assert (await core.current_member({"user_id": "existing"}))["role"] == "member"


async def test_concurrent_phone_registration_creates_one_notice(monkeypatch, isolated):
    monkeypatch.setattr(core, "_clerk_profile", lambda uid: {"is_admin": False, "phone": PHONE})
    profiles = await asyncio.gather(*(core.current_member({"user_id": "verified"}) for _ in range(3)))
    assert all(p["role"] == "member" and p["phone"] == PHONE for p in profiles)
    assert await isolated.notifications.count_documents({"user_id": "verified"}) == 1


def test_only_verified_opt_in(member, sender, monkeypatch):
    assert member.get(URL).json()["available"]
    for body, status in [({**BODY, "consent": False}, 400), ({"phone": PHONE}, 422),
                         ({**BODY, "phone": "+12015550111"}, 409)]:
        assert member.post(URL + "/whatsapp", json=body).status_code == status
    monkeypatch.setattr(core, "_clerk_profile", lambda uid: {"email": "test@example.org"})
    assert member.post(URL + "/whatsapp", json=BODY).status_code == 409
    sender.assert_not_awaited()


def test_send_once_with_active_prices(member, isolated, sender):
    asyncio.run(isolated.packages.update_one({"slug": "weekly"}, {"$set": {"price": 845}}))
    asyncio.run(isolated.packages.update_one({"slug": "monthly"}, {"$set": {"active": False}}))
    message = member.get(URL).json()["message"]
    assert "🔥 Weekly All-Access — KSh 845 (7 Days)" in message and "Monthly" not in message
    for _ in range(2):
        assert member.post(URL + "/whatsapp", json=BODY).json() == {"status": "accepted"}
    assert member.get(URL).json()["status"] == "accepted"
    sender.assert_awaited_once()
    payload = sender.await_args.kwargs["json"]
    assert payload["to"] == PHONE[1:]
    assert payload["template"]["name"] == "arena_welcome"
    prices, link = payload["template"]["components"][0]["parameters"]
    assert "KSh 845 for 7 days" in prices["text"] and "Monthly" not in prices["text"]
    assert link["text"] == "https://example.test"
    log = asyncio.run(isolated.sms_log.find_one({"event_key": "whatsapp:welcome:new"}))
    assert log["consent"] and PHONE not in str(log)


@pytest.mark.parametrize("expected", ["unknown", "rejected"])
def test_provider_failure_does_not_duplicate_or_lock_account(member, sender, expected):
    if expected == "unknown":
        sender.side_effect = httpx.ReadTimeout("timeout")
    else:
        sender.return_value = httpx.Response(400)
    for _ in range(2):
        assert member.post(URL + "/whatsapp", json=BODY).json() == {"status": expected}
    sender.assert_awaited_once()
    assert member.get("/api/me").status_code == 200


def test_unauthenticated_cannot_send(api_client, sender):
    assert api_client.post(URL + "/whatsapp", json=BODY).status_code == 401
    sender.assert_not_awaited()
