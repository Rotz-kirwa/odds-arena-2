"""Authenticated, streamed JSON snapshots. Restore only to a fresh staging database."""
import asyncio
import gzip
import os
import uuid
from pathlib import Path

import json
from database import Database, UNIQUE, encode as serialize
from cryptography.fernet import Fernet

COLLECTIONS = tuple(c for c in UNIQUE if c not in {"leases", "rate_limits", "api_cache"})


def directory():
    return Path(os.getenv("BACKUP_DIR", str(Path(__file__).parent / "backups")))


def cipher():
    if not os.getenv("BACKUP_KEY") or os.getenv("BACKUP_KEY") == os.getenv("PREDICTION_ENC_KEY"):
        raise RuntimeError("A separate BACKUP_KEY is required")
    return Fernet(os.environ["BACKUP_KEY"].encode())


def encode(key, snapshot, index, collection, doc):
    record = serialize(dict(snapshot=snapshot, index=index, collection=collection, doc=doc)).encode()
    return key.encrypt(gzip.compress(record)) + b"\n"


def records(path):
    key = cipher()
    snapshot = None
    with Path(path).open("rb") as stream:
        for index, line in enumerate(stream):
            payload = gzip.decompress(key.decrypt(line.strip()))
            if payload.startswith(b'{"'):
                record = json.loads(payload)
            else:
                from bson import BSON
                from bson.codec_options import CodecOptions
                from import_mongo import normalize
                record = normalize(BSON(payload).decode(codec_options=CodecOptions(tz_aware=True)))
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
    if os.getenv("VERCEL"):
        raise RuntimeError("Run backups on a worker with durable storage")
    key = cipher()
    root = directory()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    token = uuid.uuid4().hex
    path = root / f"backup-{now():%Y%m%d-%H%M%S}-{token}.oa"
    temp = path.with_suffix(".part")
    index = 0
    try:
        with os.fdopen(os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as stream:
            async with db.transaction(isolation="repeatable_read", readonly=True):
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
    snapshots = [{"file": p.name, "size": p.stat().st_size}
                 for p in sorted(root.glob("backup-*.oa"), reverse=True)[:7]]
    await db.meta.update_one({"key": "backup_list"}, {"$set": {"entries": snapshots}}, upsert=True)
    return path.name


async def restore(path, url):
    count = verify(path)
    target = Database(url, "arena_restore_" + uuid.uuid4().hex)
    async with target.transaction():
        await target.initialize(fresh=True)
        for collection, doc in records(path):
            await target[collection].insert_one(doc)
        actual = sum([await target[c].count_documents({}) for c in COLLECTIONS])
        if actual != count:
            raise RuntimeError("Incomplete restore")
    return target


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("file")
    parser.add_argument("--restore-to-new-schema", action="store_true")
    args = parser.parse_args()
    if args.restore_to_new_schema:
        print(asyncio.run(restore(args.file, os.environ["RESTORE_DATABASE_URL"])).schema)
    else:
        print(verify(args.file), "verified records")
