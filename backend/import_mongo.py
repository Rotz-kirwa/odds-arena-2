"""Offline import from a read-only, quiescent MongoDB snapshot into a fresh PostgreSQL schema."""
import argparse
import asyncio
import os
import sys

from bson import ObjectId
from pymongo import MongoClient

from database import Database, UNIQUE, encode


def normalize(value):
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, list):
        return [normalize(v) for v in value]
    if isinstance(value, dict):
        return {k: normalize(v) for k, v in value.items()}
    return value


async def transfer(source, target, apply=False):
    names = sorted(source.list_collection_names())
    if not names or set(names) - UNIQUE.keys():
        raise ValueError("Empty source or unmapped collections. Review source before importing.")
    counts = {}
    async with target.transaction():
        await target.initialize(fresh=True)
        for name in names:
            count = 0
            for row in source[name].find({}):
                doc = normalize(row)
                if not isinstance(doc.get("_id"), (str, int)):
                    raise TypeError("Unsupported primary key")
                await target[name].insert_one(doc)
                count += 1
            if count != source[name].count_documents({}) or count != await target[name].count_documents({}):
                raise ValueError("Counts changed during import")
            counts[name] = count
        # Verify values against a second pass. Keep the source offline until cutover.
        async with target.connection() as conn:
            for name in names:
                verified = 0
                for row in source[name].find({}):
                    doc = normalize(row)
                    if not await conn.fetchval(f"SELECT body=$2::jsonb FROM {target[name].name} WHERE pk=$1",
                                               str(doc["_id"]), encode(doc)):
                        raise ValueError("Source data changed during import")
                    verified += 1
                if verified != counts[name] or source[name].count_documents({}) != verified:
                    raise ValueError("Source count changed during verification")
        if sorted(source.list_collection_names()) != names:
            raise ValueError("Source collections changed during import")
        if not apply:
            raise DryRun(counts)
    return counts


class DryRun(Exception):
    """Rollback the complete schema even when all verification succeeds."""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="commit into a new schema, never merge or overwrite")
    args = parser.parse_args()
    try:
        db = Database(os.environ["DATABASE_URL"], os.getenv("DATABASE_SCHEMA", "oddsarena"))
        client: MongoClient
        with MongoClient(os.environ["SOURCE_MONGO_URL"], tz_aware=True, serverSelectionTimeoutMS=5000) as client:
            result = asyncio.run(transfer(client[os.environ["SOURCE_DB_NAME"]], db, args.apply))
            print("Verified and committed", result)
    except DryRun as preview:
        print("Verified and rolled back", preview.args[0])
    except Exception as exc:
        sys.exit("Import failed (" + type(exc).__name__ + "). Check source, unique keys and fresh target.")
