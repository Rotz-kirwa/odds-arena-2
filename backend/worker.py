"""Run the durable job consumer outside short-lived HTTP functions."""
import asyncio
import logging
import os
from datetime import timedelta

from server import JOBS, TZ, db, enqueue, migrate, now, worker
import subscriber_sms

# Nairobi time, as in .emergent/crons.yml. Each period is anchored to
# midnight plus its offset. Resume only the latest slot after downtime.
SCHEDULES = {
    "footystats-fetch": (timedelta(hours=4), timedelta()),
    "settle-results": (timedelta(hours=1), timedelta(minutes=20)),
    "maintenance": (timedelta(days=1), timedelta(hours=3)),
    "backup": (timedelta(days=1), timedelta(hours=3, minutes=10)),
    "reconcile": (timedelta(minutes=5), timedelta()),
}


async def schedule_due(stamp):
    local = stamp.astimezone(TZ)
    midnight = local.replace(hour=0, minute=0, second=0, microsecond=0)
    slots = {}
    for job, (period, offset) in SCHEDULES.items():
        anchor = midnight + offset
        due = anchor + ((local - anchor) // period) * period
        slots[f"schedule:{job}:{due.isoformat()}"] = job
    existing = await db.cron_runs.distinct("run_id", {"run_id": {"$in": list(slots)}})
    for run_id, job in slots.items():
        if run_id not in existing:
            # Concurrent workers are protected by the unique run_id index.
            await enqueue(job, run_id)


async def scheduler():
    while True:
        try:
            await schedule_due(now())
        except Exception:
            logging.exception("Could not enqueue scheduled jobs")
        await asyncio.sleep(30)


async def main():
    if os.getenv("VERCEL") or not os.getenv("BACKUP_DIR"):
        raise RuntimeError("A persistent worker with BACKUP_DIR is required")
    await db.start()
    try:
        await migrate()
        async with asyncio.TaskGroup() as tasks:
            if os.getenv("RUN_SCHEDULER") == "1":
                tasks.create_task(scheduler())
            if subscriber_sms.enabled():
                tasks.create_task(subscriber_sms.run())
            tasks.create_task(worker(JOBS))
    finally:
        await db.close()


if __name__ == "__main__":
    asyncio.run(main())
