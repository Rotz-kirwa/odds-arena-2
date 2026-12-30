"""Persistent job leases shared by API workers, including after restarts."""
import asyncio
import logging
from datetime import timedelta

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from core import db, new_id, now, now_iso

log = logging.getLogger(__name__)


async def enqueue(job, run_id):
    try:
        await db.cron_runs.insert_one({"job": job, "run_id": run_id, "state": "queued", "attempts": 0,
                                       "due": now(), "at": now_iso()})
    except DuplicateKeyError:
        return False
    return True


async def run_once(handlers):
    token = new_id()
    row = await db.cron_runs.find_one_and_update(
        {"state": {"$in": ["queued", "running"]}, "due": {"$lte": now()}},
        {"$set": {"state": "running", "lease": token, "due": now() + timedelta(minutes=20),
                  "started": now_iso()}, "$inc": {"attempts": 1}},
        sort=[("due", 1)], return_document=ReturnDocument.AFTER)
    if not row:
        return False
    try:
        result = await asyncio.wait_for(handlers[row["job"]](), timeout=1100)
        fields = {"state": "done", "completed": now_iso(), "result": result, "error": None}
    except Exception as exc:
        log.error("Job %s failed (%s)", row["job"], type(exc).__name__)
        fields = {"state": "failed" if row["attempts"] >= 4 else "queued",
                  "due": now() + timedelta(seconds=30 * 2 ** min(5, row["attempts"])),
                  "error": type(exc).__name__}
    if fields["state"] in ("done", "failed"):
        fields["expires"] = now() + timedelta(days=90)
    await db.cron_runs.update_one({"_id": row["_id"], "lease": token}, {"$set": fields})
    return True


async def worker(handlers):
    while True:
        try:
            if await run_once(handlers):
                continue
        except Exception as exc:
            log.error("Job worker unavailable (%s)", type(exc).__name__)
        await asyncio.sleep(3)
