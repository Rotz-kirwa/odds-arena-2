from datetime import timedelta
from unittest.mock import AsyncMock

import core
import footystats
import jobs
import reporting
import server


async def test_reporting(isolated):
    for i, (day, result, odds) in enumerate([("10", "won", 2), ("09", "lost", 2),
                                             ("07", "won", 3), ("02", "won", None)]):
        await isolated.predictions.insert_one({"id": str(i), "date": "2026-11-" + day, "result": result,
            "probability": 78, "secret": core.seal({"pick": "1", "odds": odds}), "status": "published"})
    await reporting.backfill()
    stats = await reporting.statistics("2026-11-10")
    assert stats["streak"]["days"] == 1 and stats["accuracy"] == 75
    assert stats["roi"] == 66.67 and stats["priced"] == 3
    assert (await reporting.statistics("2026-11-12"))["streak"]["days"] == 0
    await isolated.predictions.delete_one({"id": "1"})
    assert (await reporting.statistics("2026-11-10"))["streak"]["days"] == 1


def test_threshold_before_rounding():
    assert footystats.candidates({"o15_potential": 69.96})[0]["probability"] < 70


def test_hidden_until_published(api_client, isolated):
    import asyncio
    asyncio.run(isolated.predictions.insert_one({"id": "later", "status": "published", "publish_at": "2099"}))
    assert api_client.get("/api/predictions/later").status_code == 404
    assert api_client.get("/api/predictions/later/ai").status_code == 404


async def test_distributed_limits(isolated):
    assert await core.hit("key", 1, 60)
    assert not await core.hit("key", 1, 60)
    assert await core.hit("other", 1, 60)


async def test_job_recovery(isolated):
    await server.migrate()
    assert await jobs.enqueue("x", "one")
    assert not await jobs.enqueue("x", "one")
    assert await jobs.run_once({"x": AsyncMock(side_effect=RuntimeError)})
    assert (await isolated.cron_runs.find_one())["state"] == "queued"
    await isolated.cron_runs.update_one({}, {"$set": {"state": "running", "due": core.now()-timedelta(hours=1)}})
    assert await jobs.run_once({"x": AsyncMock(return_value={"n": 1})})
    assert (await isolated.cron_runs.find_one())["state"] == "done"
    assert not await jobs.run_once({})
