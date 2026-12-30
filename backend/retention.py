"""Prune only expired operational rows, with an explicit opt-in."""
from database import RETENTION


async def prune(db, apply=False):
    counts = {}
    async with db.transaction() as conn:
        for name in RETENTION:
            table = db[name].name
            predicate = "purge_at <= now()"
            if apply:
                result = await conn.execute(f"DELETE FROM {table} WHERE {predicate}")
                counts[name] = int(result.split()[-1])
            else:
                counts[name] = await conn.fetchval(f"SELECT count(*) FROM {table} WHERE {predicate}")
    return counts


if __name__ == "__main__":
    import argparse
    import asyncio
    from core import db
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply-expiry", action="store_true")
    print(asyncio.run(prune(db, parser.parse_args().apply_expiry)))
