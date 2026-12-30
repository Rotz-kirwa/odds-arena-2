"""Aggregate published outcomes over Nairobi calendar days."""
from datetime import date, timedelta

from core import db, now_iso, unseal


def visible():
    return {"status": "published", "publish_at": {"$not": {"$gt": now_iso()}}}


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
    groups = await db.predictions.aggregate([
        {"$match": query},
        {"$group": {"_id": "$date", "count": {"$sum": 1},
                    "wins": {"$sum": {"$cond": [{"$eq": ["$result", "won"]}, 1, 0]}},
                    "strong": {"$sum": {"$cond": [{"$gte": [{"$ifNull": ["$probability", 0]}, 70]},
                                                    {"$cond": [{"$eq": ["$result", "won"]}, 1, -1]}, 0]}},
                    "priced": {"$sum": "$metrics.priced"}, "odds": {"$sum": "$metrics.decimal_odds"},
                    "profit": {"$sum": "$metrics.profit"}}}, {"$sort": {"_id": 1}}
    ]).to_list(None)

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
    result = await db.payments.aggregate([
        {"$match": {"$and": [q, {"status": "success"}]}},
        {"$group": {"_id": None, "value": {"$sum": "$amount"}}}
    ]).to_list(1)
    return result[0]["value"] if result else 0
