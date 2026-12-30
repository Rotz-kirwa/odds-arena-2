"""Authenticated, streamed BSON snapshots. Restore only to a fresh staging database."""
import asyncio
import gzip
import os
import uuid
from pathlib import Path

from bson import BSON
from cryptography.fernet import Fernet

COLLECTIONS = ("users", "packages", "payments", "subscriptions", "predictions", "jackpots",
               "announcements", "posts", "settings", "audit_logs", "notifications", "sms_log",
               "meta", "webhook_events", "analyses")


def directory():
    return Path(os.getenv("BACKUP_DIR", str(Path(__file__).parent / "backups")))


def cipher():
    if not os.getenv("BACKUP_KEY") or os.getenv("BACKUP_KEY") == os.getenv("PREDICTION_ENC_KEY"):
        raise RuntimeError("A separate BACKUP_KEY is required")
    return Fernet(os.environ["BACKUP_KEY"].encode())


def encode(key, snapshot, index, collection, doc):
    record = BSON.encode(dict(snapshot=snapshot, index=index, collection=collection, doc=doc))
    return key.encrypt(gzip.compress(record)) + b"\n"


def records(path):
    key = cipher()
    snapshot = None
    with Path(path).open("rb") as stream:
        for index, line in enumerate(stream):
            record = BSON(gzip.decompress(key.decrypt(line.strip()))).decode()
            snapshot = snapshot or record["snapshot"]
            if record["snapshot"] != snapshot or record["index"] != index:
                raise ValueError("Invalid record order")
            if record["collection"] == "end":
                if stream.read(1):
                    raise ValueError("Trailing data")
                return
            if record["collection"] not in COLLECTIONS:
                raise ValueError("Unexpected collection")
            yield record["collection"], record["doc"]
    raise ValueError("Incomplete backup")


def verify(path):
    return sum(1 for _ in records(path))


async def backup():
    from core import db, now, now_iso
    key = cipher()
    root = directory()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    token = uuid.uuid4().hex
    path = root / f"backup-{now():%Y%m%d-%H%M%S}-{token}.oa"
    temp = path.with_suffix(".part")
    index = 0
    try:
        with os.fdopen(os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as stream:
            for collection in COLLECTIONS:
                async for doc in db[collection].find({}):
                    stream.write(await asyncio.to_thread(encode, key, token, index, collection, doc))
                    index += 1
            stream.write(encode(key, token, index, "end", {}))
            stream.flush()
            await asyncio.to_thread(os.fsync, stream.fileno())
        if await asyncio.to_thread(verify, temp) != index:
            raise RuntimeError("Snapshot verification failed")
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
    for old in sorted(root.glob("backup-*.oa"))[:-7]:
        old.unlink(missing_ok=True)
    await db.meta.update_one({"key": "last_backup"}, {"$set": {"file": path.name, "at": now_iso(), "records": index}}, upsert=True)
    return path.name


def restore(path, client):
    count = verify(path)
    name = "arena_restore_" + uuid.uuid4().hex
    if name in client.list_database_names():
        raise ValueError("Restore target already exists")
    for collection, doc in records(path):
        client[name][collection].insert_one(doc)
    if sum(client[name][c].count_documents({}) for c in COLLECTIONS) != count:
        raise RuntimeError("Incomplete restore")
    return name


if __name__ == "__main__":
    import argparse
    from pymongo import MongoClient
    parser = argparse.ArgumentParser()
    parser.add_argument("file")
    parser.add_argument("--restore-to-new-database", action="store_true")
    args = parser.parse_args()
    client: MongoClient
    if args.restore_to_new_database:
        with MongoClient(os.environ["RESTORE_MONGO_URL"]) as client:
            print(restore(args.file, client))
    else:
        print(verify(args.file), "verified records")
