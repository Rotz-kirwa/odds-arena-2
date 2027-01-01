"""Aggregate published outcomes over Nairobi calendar days."""
from datetime import date, timedelta, timezone

from core import db, now_iso, unseal


def visible():
    return {"status": "published", "publish_at": {"$not": {"$gt": now_iso()}}}


def published_jackpots(stamp, *, include_closed=False):
    """Ticket windows are UTC, inclusive at opening and exclusive at closing."""
    at = stamp.astimezone(timezone.utc).isoformat()
    query: dict = {"status": "published", "opens_at": {"$not": {"$gt": at}}}
    if not include_closed:
        query["$or"] = [{"closes_at": None}, {"closes_at": ""}, {"closes_at": {"$gt": at}}]
    return query


def metrics(pick, result):
    odds = pick.get("odds")
    priced = isinstance(odds, (int, float)) and 1 < odds <= 1000 and result in ("won", "lost")
    return {"priced": int(priced), "decimal_odds": odds if priced else 0,
            "profit": (odds - 1 if result == "won" else -1) if priced else 0}


async def backfill():
    # Idempotent online migration, compare-and-set against simultaneous edits.
    async for p in db.predictions.find({"result": {"$in": ["won", "lost"]}, "metrics": {"$exists": False}}):
        fields = unseal(p.get("secret"))
        if fields.get("pick"):
            await db.predictions.update_one({"_id": p["_id"], "secret": p["secret"], "result": p["result"]},
                                            {"$set": {"metrics": metrics(fields, p["result"])}})


async def statistics(today):
    end = date.fromisoformat(today)
    since = (end - timedelta(days=29)).isoformat()
    query = {**visible(), "result": {"$in": ["won", "lost"]}, "date": {"$gte": since, "$lte": today}}
    groups = await db.predictions.report(query, """
        body->>'date' AS _id, count(*) AS count,
        count(*) FILTER (WHERE body->>'result' = 'won') AS wins,
        sum(CASE WHEN (body->>'probability')::numeric >= 70
                 THEN CASE WHEN body->>'result' = 'won' THEN 1 ELSE -1 END ELSE 0 END) AS strong,
        coalesce(sum((body#>>'{metrics,priced}')::int), 0) AS priced,
        coalesce(sum((body#>>'{metrics,decimal_odds}')::float8), 0) AS odds,
        coalesce(sum((body#>>'{metrics,profit}')::float8), 0) AS profit
    """, "GROUP BY 1 ORDER BY 1")

    def total(field):
        return sum(row[field] for row in groups)

    won, n, priced = total("wins"), total("count"), total("priced")
    days = {row["_id"]: row["strong"] for row in groups}
    current = end if today in days else end - timedelta(days=1)
    streak = 0
    while days.get(current.isoformat(), 0) > 0:
        streak += 1
        current -= timedelta(days=1)
    return {"won": won, "lost": n - won, "settled": n, "priced": priced,
            "pending": await db.predictions.count_documents({**visible(), "result": "pending", "date": today}),
            "accuracy": round(100 * won / n, 1) if n else None,
            "avg_odds": round(total("odds") / priced, 2) if priced else None,
            "roi": round(100 * total("profit") / priced, 2) if priced else None,
            "streak": {"days": streak, "since": (current + timedelta(days=1)).isoformat() if streak else None},
            "trend": [{"day": r["_id"][5:], "acc": round(100 * r["wins"] / r["count"])} for r in groups]}


async def payment_total(q):
    result = await db.payments.report({"$and": [q, {"status": "success"}]},
                                      "coalesce(sum((body->>'amount')::numeric), 0)")
    return result[0][0]
