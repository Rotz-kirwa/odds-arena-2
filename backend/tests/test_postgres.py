"""Integration tests against an isolated PostgreSQL cluster."""
import asyncio
import uuid
from datetime import datetime, timedelta
from unittest.mock import Mock

from bson import ObjectId
import pytest

import core
import jobs
import payments
import server
import worker
from database import Database, DuplicateKeyError
from import_mongo import DryRun, transfer


def test_connection_settings():
    assert Database("postgresql://dpg-internal/db").options["ssl"] == "require"
    assert Database("postgresql://db.example.test/db").options["ssl"] == "verify-full"
    with pytest.raises(ValueError):
        Database("mongodb://localhost/db")
    with pytest.raises(ValueError):
        Database("postgresql:///db", "wrong.schema")


async def test_pricing_upgrade_preserves_plan_id_and_later_edits(isolated):
    await isolated.packages.insert_one({"slug": "free", "id": "free", "price": 0, "active": True})
    await isolated.packages.insert_one({"slug": "daily-jackpot", "id": "daily", "price": 60,
                                        "active": True, "days": 1, "sports": ["jackpots"]})
    await server.migrate()
    assert (await payments._package("daily"))["price"] == 30
    assert not await isolated.packages.find_one({"id": "free", "active": True})
    await isolated.packages.update_one({"id": "daily"}, {"$set": {"price": 60}})
    await server.migrate()
    assert (await payments._package("daily"))["price"] == 60


async def test_migration_is_atomic_and_preserves_ids_and_ciphertext(cluster):
    target = Database(cluster, "migration_" + uuid.uuid4().hex)
    source = Mock()
    source.list_collection_names.return_value = ["predictions"]
    source.__getitem__ = Mock(return_value=source)
    row = {"_id": ObjectId(), "id": "p", "secret": core.seal({"pick": "1"}), "created": core.now()}
    source.find.return_value = [row]
    source.count_documents.return_value = 1
    with pytest.raises(DryRun):
        await transfer(source, target)
    assert await transfer(source, target, apply=True) == {"predictions": 1}
    saved = await target.predictions.find_one()
    assert saved["_id"] == str(row["_id"]) and saved["created"] == row["created"].isoformat()
    assert saved["secret"] == row["secret"] and core.unseal(saved["secret"]) == {"pick": "1"}
    from asyncpg import DuplicateSchemaError
    with pytest.raises(DuplicateSchemaError):
        await transfer(source, target, apply=True)
    source.list_collection_names.return_value.append("unknown")
    with pytest.raises(ValueError):
        await transfer(source, target, apply=True)


async def test_projection_failure_rolls_back_grant(isolated, monkeypatch):
    row = {"id": "a", "user_id": "m", "package_id": "plan", "status": "success",
           "plan": {"name": "Day", "days": 1, "sports": ["football"]}}
    await isolated.payments.insert_one(row)

    async def fail(*args, **kwargs):
        raise RuntimeError("write failed")

    with monkeypatch.context() as patch:
        patch.setattr(type(isolated.payments), "update_one", fail)
        with pytest.raises(RuntimeError):
            await payments.activate(row)
    assert await isolated.subscriptions.count_documents({}) == 0
    await payments.activate(row)
    assert await isolated.subscriptions.count_documents({}) == 1


async def test_import_rejects_disappearing_rows_and_rolls_back(cluster):
    target = Database(cluster, "migration_" + uuid.uuid4().hex)
    source = Mock()
    source.list_collection_names.return_value = ["users"]
    source.__getitem__ = Mock(return_value=source)
    source.find.side_effect = [[{"_id": "a", "user_id": "u"}], []]
    source.count_documents.return_value = 1
    with pytest.raises(ValueError, match="count changed"):
        await transfer(source, target, apply=True)
    await target.initialize(fresh=True)
    assert await target.users.count_documents({}) == 0


async def test_scheduler_slots_are_unique_and_follow_nairobi_time(isolated):
    assert worker.SCHEDULES.keys() == server.JOBS.keys()
    stamp = datetime.fromisoformat("2026-12-31T00:09:59+00:00")
    await asyncio.gather(worker.schedule_due(stamp), worker.schedule_due(stamp))
    assert await isolated.cron_runs.count_documents({}) == 5
    assert await isolated.cron_runs.find_one({"run_id": "schedule:backup:2026-12-30T03:10:00+03:00"})
    assert await isolated.cron_runs.find_one({"run_id": "schedule:maintenance:2026-12-31T03:00:00+03:00"})
    await worker.schedule_due(stamp + timedelta(seconds=1))
    assert await isolated.cron_runs.count_documents({}) == 7
    assert await isolated.cron_runs.count_documents({"job": "backup"}) == 2
    assert await isolated.cron_runs.count_documents({"job": "reconcile"}) == 2
    await worker.schedule_due(stamp + timedelta(hours=5))
    assert await isolated.cron_runs.count_documents({}) == 10


def test_vercel_enqueues_and_worker_reports_backup(api_client, admin_headers, monkeypatch):
    with monkeypatch.context() as deployment:
        deployment.setenv("VERCEL", "1")
        assert api_client.post("/api/cron/backup").status_code == 401
        for duplicate in (False, True):
            response = api_client.post("/api/cron/backup", headers={"Authorization": "Bearer local"},
                                       json={"run_id": "scheduled-backup"})
            assert response.json() == {"accepted": True, "duplicate": duplicate}
    assert asyncio.run(jobs.run_once(server.JOBS))
    monkeypatch.setenv("VERCEL", "1")
    inventory = api_client.get("/api/admin/backups").json()
    assert len(inventory) == 1 and inventory[0]["size"] > 0


async def test_concurrent_uniqueness_and_rate_limits(isolated):
    await isolated.start()
    try:
        writes = await asyncio.gather(*(isolated.payments.insert_one(
            {"id": str(i), "mpesa_code": "AB12345678"}) for i in range(8)), return_exceptions=True)
        assert sum(isinstance(r, DuplicateKeyError) for r in writes) == 7
        counts = await asyncio.gather(*(isolated.increment_limit("same", core.now()) for _ in range(10)))
        assert sorted(counts) == list(range(1, 11))
        calls = []

        async def handle():
            calls.append(True)
            await asyncio.sleep(0.01)

        await jobs.enqueue("one", "id")
        await asyncio.gather(*(jobs.run_once({"one": handle}) for _ in range(5)))
        assert len(calls) == 1
    finally:
        await isolated.close()


async def test_literal_search_and_null(isolated):
    term = "a%'_A"
    await isolated.users.insert_one({"user_id": "1", "name": term, "email": None})
    await isolated.users.insert_one({"user_id": "2", "name": "A_other", "email": None})
    assert await isolated.users.count_documents({"name": {"$contains": term.lower()}}) == 1
    assert await isolated.users.count_documents({"env": {"$in": [None, "preview"]}}) == 2
    assert await isolated.users.count_documents({"email": None}) == 2


@pytest.mark.parametrize("host", ["VERCEL", "RENDER"])
def test_public_routing_and_backup_queue(api_client, admin_headers, monkeypatch, host):
    assert api_client.get("/api").json() == api_client.get("/api/").json()
    assert api_client.get("/api/ready").json() == {"ready": True}
    monkeypatch.setenv(host, "1")
    monkeypatch.setenv("RUN_WORKER", "0" if host == "RENDER" else "1")
    response = api_client.post("/api/admin/backups", headers=admin_headers)
    assert response.json()["accepted"]
    assert api_client.get("/api/admin/backups", headers=admin_headers).json() == []
    with monkeypatch.context() as worker_env:
        worker_env.delenv("VERCEL", raising=False)
        assert asyncio.run(jobs.run_once(server.JOBS))
    assert len(api_client.get("/api/admin/backups", headers=admin_headers).json()) == 1
