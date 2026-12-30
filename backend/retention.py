"""Opt-in migration. Native expiry fields allow MongoDB TTL deletion."""
import argparse
import asyncio
from datetime import datetime, timezone


async def migrate_retention(db, apply=False):
    for name, field in (("api_calls", "at"), ("api_cache", "expires"), ("webhook_events", "at")):
        valid = invalid = 0
        async for row in db[name].find({field: {"$type": "string"}}, {field: 1}):
            try:
                parsed = datetime.fromisoformat(row[field])
                if not parsed.tzinfo:
                    raise ValueError
            except ValueError:
                invalid += 1
                continue
            valid += 1
            if apply:
                await db[name].update_one({"_id": row["_id"], field: row[field]},
                                          {"$set": {field: parsed.astimezone(timezone.utc)}})
        print(name, "eligible", valid, "invalid (unchanged)", invalid)


if __name__ == "__main__":
    from core import db
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply-expiry", action="store_true",
                        help="Convert dates and enable TTL, including deletion of expired records")
    asyncio.run(migrate_retention(db, parser.parse_args().apply_expiry))
