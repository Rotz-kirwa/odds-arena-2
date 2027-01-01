import asyncio
import re
from datetime import timedelta
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

import core
import phone_auth
import sms

ORIGIN = {"Origin": "https://example.test"}
PHONE = "+254712345678"
SEND = "/api/phone/send"
VERIFY = "/api/phone/verify"


@pytest.fixture
def gateway(monkeypatch):
    for setting in ("API_KEY", "CLIENT_ID", "ACCESS_KEY", "SENDER_ID"):
        monkeypatch.setenv("ONFON_" + setting, "test-" + setting)
    monkeypatch.setenv("ONFON_OTP_SECRET", "x" * 32)
    client = MagicMock()

    async def accept(url, json, headers):
        number = json["MessageParameters"][0]["Number"]
        return httpx.Response(200, json={"ErrorCode": 0, "ErrorDescription": "Success",
                                         "Data": [{"MobileNumber": number, "MessageId": "accepted"}]})

    post = AsyncMock(side_effect=accept)
    client.return_value.__aenter__.return_value.post = post
    monkeypatch.setattr(sms.httpx, "AsyncClient", client)
    return post


def challenge(client, gateway, number=PHONE):
    sent = client.post(SEND, headers=ORIGIN, json={"phone": number})
    assert sent.status_code == 200, sent.text
    text = gateway.await_args.kwargs["json"]["MessageParameters"][0]["Text"]
    code = re.search(r"\b[0-9]{6}\b", text).group()
    return {**sent.json(), "phone": number, "code": code}


def test_disabled_without_credentials(api_client):
    assert api_client.get("/api/clerk/config").json()["onfon"] is False
    assert api_client.post(SEND, headers=ORIGIN, json={"phone": PHONE}).status_code == 503


@pytest.mark.parametrize("base,embedded,partitioned", [
    ("http://localhost:3000", True, True),
    ("http://localhost:3000", False, False),
    ("https://example.test", True, False),
])
def test_session_cookie_after_code(api_client, gateway, base, embedded, partitioned):
    body = challenge(api_client, gateway)
    result = api_client.post(base + VERIFY, headers=ORIGIN, json={**body, "embedded": embedded})
    assert result.status_code == 200
    cookie = result.headers["set-cookie"].lower()
    assert "httponly" in cookie and "path=/" in cookie
    assert ("partitioned" in cookie) == partitioned
    assert ("samesite=none" in cookie) == partitioned
    if partitioned or base.startswith("https"):
        assert "secure" in cookie
    if not partitioned:
        assert "samesite=strict" in cookie
    logged_out = api_client.post(base + "/api/phone/logout", headers=ORIGIN)
    if partitioned:
        assert any("Partitioned" in header and "Max-Age=0" in header
                   for header in logged_out.headers.get_list("set-cookie"))


def test_onfon_account_lifecycle(api_client, gateway, isolated):
    assert api_client.get("/api/clerk/config").json()["onfon"] is True
    body = challenge(api_client, gateway, "0712 345 678")
    assert gateway.await_args.args[0] == "https://api.onfonmedia.co.ke/v1/sms/SendBulkSMS"
    request = gateway.await_args.kwargs
    assert request["json"]["MessageParameters"][0]["Number"] == PHONE[1:]
    assert request["json"]["ClientId"] == "test-CLIENT_ID"
    assert request["json"]["SenderId"] == "test-SENDER_ID"
    assert request["json"]["ApiKey"] == "test-API_KEY"
    assert request["headers"]["AccessKey"] == "test-ACCESS_KEY"
    row = asyncio.run(isolated.sms_log.find_one({"event_key": "login:" + body["challenge"]}))
    assert row["message_id"] == "accepted" and row["to"] == "****5678"
    assert "Text" not in row and "code" not in row
    assert api_client.post(SEND, headers=ORIGIN, json={"phone": PHONE}).status_code == 429
    gateway.assert_awaited_once()
    assert api_client.post(VERIFY, headers=ORIGIN, json={**body, "phone": "+254711111111"}).status_code == 400
    result = api_client.post(VERIFY, headers=ORIGIN, json=body)
    assert result.json()["created"] is True
    cookie = result.headers["set-cookie"].lower()
    assert all(k in cookie for k in ("secure", "httponly", "samesite=strict"))
    assert api_client.post(VERIFY, headers=ORIGIN, json=body).status_code == 400
    me = api_client.get("/api/me").json()
    assert me["phone"] == PHONE and me["role"] == "member" and not me["staff"]
    assert api_client.get("/api/admin/users").status_code == 403
    assert api_client.get("/api/me/notifications").json()[0]["title"] == "🎯 WELCOME TO ODDSARENA AI!"
    assert api_client.post("/api/phone/logout", headers=ORIGIN).status_code == 200
    assert api_client.get("/api/me").status_code == 401

    again = challenge(api_client, gateway)
    assert api_client.post(VERIFY, headers=ORIGIN, json=again).json() == {"created": False, "user_id": me["user_id"]}
    assert len(api_client.get("/api/me/notifications").json()) == 1
    asyncio.run(isolated.users.update_one({"user_id": me["user_id"]}, {"$set": {"disabled": True}}))
    assert api_client.get("/api/me").status_code == 403


def test_invalid_expired_and_exhausted_codes(api_client, gateway, isolated):
    assert api_client.post(SEND, json={"phone": PHONE}).status_code == 403
    assert api_client.post(SEND, headers=ORIGIN, json={"phone": "x" * 10}).status_code == 422
    gateway.assert_not_awaited()
    body = challenge(api_client, gateway)
    wrong = "000000" if body["code"] != "000000" else "111111"
    for _ in range(5):
        assert api_client.post(VERIFY, headers=ORIGIN, json={**body, "code": wrong}).status_code == 400
    assert api_client.post(VERIFY, headers=ORIGIN, json=body).status_code == 400
    body = challenge(api_client, gateway, "+447700900123")
    asyncio.run(isolated.leases.update_one({"challenge": body["challenge"]},
                                           {"$set": {"expires": core.now() - timedelta(minutes=1)}}))
    assert api_client.post(VERIFY, headers=ORIGIN, json=body).status_code == 400
    assert asyncio.run(isolated.users.count_documents({})) == 0


@pytest.mark.parametrize("role", ["admin", "member"])
def test_no_linking_existing_clerk_account(api_client, gateway, isolated, role):
    asyncio.run(isolated.users.insert_one({"user_id": "original", "role": role, "phone": PHONE}))
    body = challenge(api_client, gateway)
    assert api_client.post(VERIFY, headers=ORIGIN, json=body).status_code == 409
    assert api_client.get("/api/me").status_code == 401
    assert asyncio.run(isolated.users.count_documents({})) == 1


def test_provider_rejection_creates_no_session(api_client, gateway, isolated):
    gateway.side_effect = None
    gateway.return_value = httpx.Response(200, json={"ErrorCode": 101})
    assert api_client.post(SEND, headers=ORIGIN, json={"phone": PHONE}).status_code == 503
    assert asyncio.run(isolated.leases.count_documents({})) == 0
    assert api_client.get("/api/me").status_code == 401


async def test_intl_receipts_duplicates_and_ambiguous_response(isolated, gateway, monkeypatch):
    payment = {"id": "receipt", "phone": "+44 7700 900123", "amount": 100, "user_id": "m"}
    sub = {"package": "Daily", "expires_at": core.now_iso()}
    assert await sms.receipt_sms(payment, sub) == "sent"
    assert await sms.receipt_sms(payment, sub) == "duplicate"
    assert gateway.await_args.kwargs["json"]["MessageParameters"][0]["Number"] == "447700900123"
    gateway.side_effect = httpx.ReadTimeout("timeout")
    assert await sms.send_sms("slow", PHONE, "hello") == "unknown"
    assert await sms.send_sms("slow", PHONE, "hello") == "duplicate"
    assert gateway.await_count == 2
    monkeypatch.setenv("ONFON_COUNTRY_CODES", "254, 256")
    assert sms.destination("+447700900123") is None
    assert sms.destination("254712345678") == PHONE


async def test_only_one_challenge_consumer(isolated, gateway):
    body = phone_auth.Attempt(phone=PHONE, challenge="a" * 32, code="012345")
    key = "phone-code:" + core.ENV + ":" + phone_auth.digest(PHONE)
    await isolated.leases.insert_one({"_id": key, "expires": core.now() + timedelta(seconds=30),
                                      "attempts": 0, "challenge": body.challenge,
                                      "proof": phone_auth.digest(body.challenge + ":" + body.code)})
    results = await asyncio.gather(*(phone_auth.consume(body, PHONE) for _ in range(3)), return_exceptions=True)
    assert results.count(None) == 1


def test_new_mobile_account_gets_one_welcome(api_client, gateway, isolated):
    import subscriber_sms
    body = challenge(api_client, gateway)
    gateway.reset_mock()
    assert api_client.post(VERIFY, headers=ORIGIN, json=body).json()["created"]
    gateway.assert_awaited_once()
    asyncio.run(subscriber_sms.dispatch())
    asyncio.run(subscriber_sms.dispatch())
    gateway.assert_awaited_once()
    request = gateway.await_args.kwargs
    assert request["json"]["SenderId"] == "test-SENDER_ID"
    note = api_client.get("/api/me/notifications").json()[0]
    expected = f"{note['title']}\n\n{note['body']}"
    assert request["json"]["MessageParameters"] == [{"Number": PHONE[1:], "Text": expected}]
    assert expected.startswith("🎯 WELCOME TO ODDSARENA AI!\n\nYour account is ready! 🚀\n\n")
    assert "OddsArena combines powerful AI models" in expected
    assert (
        "⚡ CHOOSE YOUR PREDICTION PLAN\n\n"
        "⚽ Football Daily — KSh 50 (24 Hours)\n"
        "🏀 Basketball Daily — KSh 40 (24 Hours)\n"
        "🎰 Jackpot Premium — KSh 30 (24 Hours)\n"
        "🔥 Weekly All-Access — KSh 500 (7 Days)\n"
        "👑 Monthly All-Access — KSh 1,000 (30 Days)\n\n"
        "🤖 POWERED BY ADVANCED AI\nOur AI analyses historical data"
    ) in expected
    assert expected.endswith(
        "Access smarter sports insights. Make data-driven decisions.\n\n"
        "🌐 https://oddsarena.pro\n\nOddsArena AI — Intelligence Behind Every Prediction."
    )
    assert expected.count("https://oddsarena.pro") == 1
    assert "Mark as read" not in expected
    assert not asyncio.run(isolated.users.find_one({"welcome_due": {"$exists": True}}))
    assert api_client.post("/api/phone/logout", headers=ORIGIN).status_code == 200
    body = challenge(api_client, gateway)
    gateway.reset_mock()
    assert not api_client.post(VERIFY, headers=ORIGIN, json=body).json()["created"]
    asyncio.run(subscriber_sms.dispatch())
    gateway.assert_not_awaited()


def test_welcome_rejection_does_not_block_login_and_worker_recovers(api_client, gateway, isolated):
    import subscriber_sms
    body = challenge(api_client, gateway)
    gateway.reset_mock()
    accept = gateway.side_effect
    gateway.side_effect = None
    gateway.return_value = httpx.Response(200, json={"ErrorCode": 101})
    result = api_client.post(VERIFY, headers=ORIGIN, json=body)
    uid = result.json()["user_id"]
    assert api_client.get("/api/me").json()["user_id"] == uid
    assert asyncio.run(isolated.users.find_one({"user_id": uid, "welcome_due": {"$exists": True}}))
    gateway.assert_awaited_once()
    gateway.side_effect = accept
    asyncio.run(subscriber_sms.dispatch())
    asyncio.run(subscriber_sms.dispatch())
    assert gateway.await_count == 2
    assert not asyncio.run(isolated.users.find_one({"user_id": uid, "welcome_due": {"$exists": True}}))


async def test_new_clerk_account_welcome_checks_phone(isolated, gateway, monkeypatch):
    import subscriber_sms
    monkeypatch.setattr(core, "_clerk_profile", lambda uid: {"phone": PHONE})
    await core.current_member({"user_id": "clerk_user"})
    monkeypatch.setattr(core, "_clerk_profile", lambda uid: {"phone": "+254711111111"})
    await subscriber_sms.dispatch()
    gateway.assert_not_awaited()
    monkeypatch.setattr(core, "_clerk_profile", lambda uid: {"phone": PHONE})
    await subscriber_sms.dispatch()
    gateway.assert_awaited_once()


@pytest.fixture
def clock(monkeypatch):
    from datetime import datetime
    import fulfillment
    import subscriber_sms
    value = [datetime.fromisoformat("2027-01-01T18:30:00+00:00")]
    for mod in (core, fulfillment, subscriber_sms):
        monkeypatch.setattr(mod, "now", lambda: value[0])
    return value


async def purchase(db, days=1, sports=None, pid="paid"):
    import fulfillment
    if not await db.users.find_one({"user_id": "reader"}):
        await db.users.insert_one({"user_id": "reader", "env": core.ENV, "auth_provider": "onfon", "phone": PHONE})
    payment = {"id": pid, "user_id": "reader", "package_id": "plan", "phone": "0711111111",
               "status": "success", "amount": 30, "created_at": core.now_iso(),
               "plan": {"name": f"Tier {days}", "days": days, "sports": sports or ["football"]}}
    await db.payments.insert_one(payment.copy())
    return await fulfillment.activate(payment)


async def fixture(db, name, **overrides):
    import subscriber_sms
    kick = core.now() + timedelta(hours=1)
    await db.predictions.insert_one({
        "id": name, "home": name, "away": "United", "kickoff": kick.isoformat(),
        "date": kick.astimezone(subscriber_sms.TZ).date().isoformat(), "sport": "football",
        "status": "published", "result": "pending", "tier": "premium", "probability": 92,
        "secret": core.seal({"pick": "1", "label": "Home win"}), **overrides,
    })


async def test_daily_only_included_picks_once_at_verified_number(isolated, gateway, clock):
    import subscriber_sms
    import fulfillment
    await purchase(isolated)
    await fulfillment.activate({"id": "paid"})
    await fixture(isolated, "Rovers")
    await fixture(isolated, "Hidden", status="draft")
    await fixture(isolated, "Delayed", publish_at=(core.now() + timedelta(minutes=30)).isoformat())
    await fixture(isolated, "Settled", result="won")
    await fixture(isolated, "Late", kickoff=(core.now() - timedelta(minutes=2)).isoformat())
    await fixture(isolated, "Bulls", sport="basketball")
    await asyncio.gather(subscriber_sms.dispatch(), subscriber_sms.dispatch())
    gateway.assert_awaited_once()
    message = gateway.await_args.kwargs["json"]["MessageParameters"][0]
    assert message["Number"] == PHONE[1:]
    assert "Tier 1" in message["Text"] and "Rovers v United: Home win" in message["Text"]
    assert all(x not in message["Text"] for x in ("Hidden", "Delayed", "Settled", "Late", "Bulls"))
    clock[0] = subscriber_sms.next_midnight(clock[0])
    await fixture(isolated, "Tomorrow")
    await subscriber_sms.dispatch()
    gateway.assert_awaited_once()


@pytest.mark.parametrize("days", [7, 30])
async def test_midnight_and_catch_up(isolated, gateway, clock, days):
    import subscriber_sms
    sub = await purchase(isolated, days, ["football", "basketball", "jackpots"])
    await fixture(isolated, "Evening")
    await subscriber_sms.dispatch()
    midnight = subscriber_sms.next_midnight(clock[0])
    assert midnight.hour == 21 and midnight.day == 1
    clock[0] = midnight - timedelta(seconds=1)
    await subscriber_sms.dispatch()
    gateway.assert_awaited_once()
    clock[0] = midnight
    await subscriber_sms.dispatch()
    gateway.assert_awaited_once()  # no picks yet
    clock[0] += timedelta(minutes=3)
    await fixture(isolated, "Second")
    await fixture(isolated, "Stars", sport="basketball")
    await isolated.jackpots.insert_one({"id": "j", "name": "Saturday", "status": "published",
        "closes_at": (clock[0] + timedelta(hours=9)).isoformat(), "fixtures": [{"outcome": "pending"}]*2,
        "secret": core.seal({"picks": [{"pick": "1"}, {"pick": "X"}]})})
    await subscriber_sms.dispatch()
    await subscriber_sms.dispatch()
    assert gateway.await_count == 2
    msg = gateway.await_args.kwargs["json"]["MessageParameters"][0]["Text"]
    assert "02 Jan" in msg and "Evening" not in msg
    assert all(x in msg for x in ("Stars", "Second", "Saturday", "1 X"))
    clock[0] += timedelta(days=2)
    await fixture(isolated, "Catchup")
    await subscriber_sms.dispatch()
    assert gateway.await_count == 3
    assert "Catchup" in gateway.await_args.kwargs["json"]["MessageParameters"][0]["Text"]
    await isolated.subscriptions.update_one({"id": sub["id"]}, {"$set": {"revoked": True}})
    clock[0] += timedelta(days=1)
    await fixture(isolated, "Revoked")
    await subscriber_sms.dispatch()
    assert gateway.await_count == 3


async def test_wait_for_picks_and_renewal(isolated, gateway, clock):
    import subscriber_sms
    await purchase(isolated)
    await purchase(isolated, pid="renewal")
    await subscriber_sms.dispatch()
    await subscriber_sms.dispatch()
    gateway.assert_awaited_once()
    assert "Tier 1 is active" in gateway.await_args.kwargs["json"]["MessageParameters"][0]["Text"]
    await fixture(isolated, "Today")
    await subscriber_sms.dispatch()
    assert gateway.await_count == 2
    clock[0] += timedelta(days=1)
    await fixture(isolated, "Renewed")
    await subscriber_sms.dispatch()
    assert gateway.await_count == 3
    assert "Renewed" in gateway.await_args.kwargs["json"]["MessageParameters"][0]["Text"]
    clock[0] += timedelta(days=1)
    await subscriber_sms.dispatch()
    assert gateway.await_count == 3


async def test_disabled_missing_phone_and_rejected_sms(isolated, gateway, clock):
    import subscriber_sms
    await purchase(isolated)
    await fixture(isolated, "City")
    await isolated.users.update_one({"user_id": "reader"}, {"$set": {"disabled": True}})
    await subscriber_sms.dispatch()
    await isolated.users.update_one({"user_id": "reader"}, {"$set": {"disabled": False, "phone": None}})
    await subscriber_sms.dispatch()
    gateway.assert_not_awaited()
    await isolated.users.update_one({"user_id": "reader"}, {"$set": {"phone": PHONE}})
    accept = gateway.side_effect
    gateway.side_effect = None
    gateway.return_value = httpx.Response(200, json={"ErrorCode": 101})
    await subscriber_sms.dispatch()
    gateway.side_effect = accept
    await subscriber_sms.dispatch()
    await subscriber_sms.dispatch()
    assert gateway.await_count == 2


async def test_existing_multiday_subscription_starts_next_midnight(isolated, gateway, clock):
    import subscriber_sms
    sub = await purchase(isolated, days=30)
    await isolated.subscriptions.update_one({"id": sub["id"]}, {"$unset": {"sms_due": ""}})
    await subscriber_sms.schedule_existing()
    await subscriber_sms.schedule_existing()
    await fixture(isolated, "Morning")
    await subscriber_sms.dispatch()
    gateway.assert_not_awaited()
    clock[0] = subscriber_sms.next_midnight(clock[0])
    await fixture(isolated, "Night")
    await subscriber_sms.dispatch()
    gateway.assert_awaited_once()
    assert "Night" in gateway.await_args.kwargs["json"]["MessageParameters"][0]["Text"]


async def test_no_sms_without_access_key(isolated, gateway, clock, monkeypatch):
    import subscriber_sms
    sub = await purchase(isolated)
    await fixture(isolated, "City")
    monkeypatch.delenv("ONFON_ACCESS_KEY")
    assert not subscriber_sms.enabled()
    await subscriber_sms.dispatch()
    gateway.assert_not_awaited()
    assert (await isolated.subscriptions.find_one({"id": sub["id"]}))["sms_due"] == sub["starts_at"]


async def test_admin_grant_sms_and_closed_ticket(api_client, admin_headers, isolated, gateway):
    import subscriber_sms
    await isolated.users.insert_one({"user_id": "reader", "env": core.ENV, "auth_provider": "onfon", "phone": PHONE})
    pkg = await isolated.packages.find_one({"slug": "daily-jackpot"})
    result = api_client.post("/api/admin/users/reader/grant", json={"package_id": pkg["id"], "reason": "test grant"})
    assert result.status_code == 200
    await isolated.jackpots.insert_one({"id": "closed", "name": "Closed", "status": "published",
        "closes_at": (core.now() - timedelta(minutes=5)).isoformat(), "fixtures": [{"outcome": "pending"}],
        "secret": core.seal({"picks": [{"pick": "X"}]})})
    await subscriber_sms.dispatch()
    gateway.assert_awaited_once()
    message = gateway.await_args.kwargs["json"]["MessageParameters"][0]["Text"]
    assert pkg["name"] in message and "Closed" not in message
