import asyncio
from unittest.mock import AsyncMock

import pytest
from pydantic import ValidationError

import admin
import core
import payments
import server


async def order(db, pid):
    p = dict(id=pid, mpesa_code=pid, checkout_id=pid, package_id="p", user_id="m", amount=50, status="success",
             plan=dict(id="p", days=1, name="Daily", sports=["football"]), created_at=core.now_iso())
    await db.payments.insert_one(p.copy())
    return p


async def test_fulfillment_retry(isolated, monkeypatch):
    await server.migrate()
    p = await order(isolated, "one")
    with monkeypatch.context() as mp:
        mp.setattr(type(isolated.subscriptions), "insert_one", AsyncMock(side_effect=RuntimeError))
        with pytest.raises(RuntimeError):
            await payments.activate(p)
    await payments.activate(p)
    await payments.activate(p)
    assert await isolated.subscriptions.count_documents({"payment_id": "one"}) == 1
    assert (await isolated.payments.find_one({"id": "one"}))["activated"]


async def test_concurrent_extensions(isolated, monkeypatch):
    await server.migrate()
    first = await order(isolated, "one")
    other = await order(isolated, "two")
    insert = type(isolated.subscriptions).insert_one

    async def racing(self, doc):
        await asyncio.sleep(0)
        return await insert(self, doc)

    monkeypatch.setattr(type(isolated.subscriptions), "insert_one", racing)
    await asyncio.gather(*(payments.activate(p) for p in [first, first, other]))
    rows = await isolated.subscriptions.find().sort("starts_at", 1).to_list(None)
    assert len(rows) == 2 and rows[0]["expires_at"] == rows[1]["starts_at"]


@pytest.mark.parametrize("days,sports", [(0, ["football"]), (1, [])])
def test_bad_plan(days, sports):
    with pytest.raises(ValidationError):
        admin.PackageIn(name="Daily", days=days, sports=sports, price=50)


async def test_future_entitlements(isolated):
    await isolated.subscriptions.insert_one(dict(user_id="m", starts_at="2099", expires_at="2100", sports=["football"]))
    assert not await core.active_sports({"user_id": "m", "role": "member"})

async def test_lost_projection_repaired(isolated):
    await server.migrate()
    p = await order(isolated, "retry")
    sub = await payments.activate(p)
    await isolated.payments.update_one({"id": "retry"}, {"$unset": {"activated": "", "fulfillment": ""}})
    await payments.reconcile_queued()
    assert (await isolated.payments.find_one())["activated"]
    assert (await isolated.subscriptions.find_one())["id"] == sub["id"]
    assert await isolated.subscriptions.count_documents({}) == 1


async def test_legacy_orphan_review(isolated):
    await server.migrate()
    await order(isolated, "old")
    await isolated.payments.update_one({"id": "old"}, {"$set": {"activated": True}})
    await payments.reconcile_queued()
    assert (await isolated.payments.find_one())["fulfillment"] == "review"
