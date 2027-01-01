"""A single immutable basketball selection per Nairobi day, separate from manual jackpots."""
from collections import defaultdict
from decimal import Decimal
from math import prod

from core import db, now_iso, seal, unseal
from fixtures import satisfies
from reporting import visible

KIND = "basketball_ticket"
MIN_ODDS = Decimal("3.00")
MIN_PROBABILITY = 80


def choose(offers):
    """Use one bookmaker and the fewest distinct games that reach the target."""
    books = defaultdict(list)
    for offer in offers:
        if offer["confidence"] >= MIN_PROBABILITY and offer["price"] > 1 and offer["book"]:
            books[offer["book"]].append(offer)
    options = []
    for pool in books.values():
        legs = []
        seen = set()
        combined = Decimal(1)
        for leg in sorted(pool, key=lambda x: (-x["price"], -x["confidence"], x["external_id"])):
            if leg["external_id"] in seen:
                continue
            seen.add(leg["external_id"])
            legs.append(leg)
            combined *= Decimal(str(leg["price"]))
            if combined >= MIN_ODDS:
                options.append((legs, combined, prod(p["confidence"] / 100 for p in legs)))
                break
    if not options:
        return None
    legs, price, chance = min(options, key=lambda option: (len(option[0]), -option[2]))
    return {"odds": float(round(price, 2)), "estimate": round(100 * chance, 1),
            "book": legs[0]["book"], "legs": sorted(legs, key=lambda p: p["kickoff"])}


async def publish(candidates):
    # Use current quotes only, never stitch together prices from different refreshes.
    groups = defaultdict(list)
    for doc in candidates.values():
        if doc["status"] == "published" and doc["probability"] >= MIN_PROBABILITY:
            groups[doc["date"]].append(doc)
    for day, docs in groups.items():
        key = f"{KIND}:{day}"
        if await db.meta.find_one({"key": key}):
            continue
        query = {**visible(), "date": day, "source": "espn", "sport": "basketball",
                 "staff_edited": {"$ne": True}, "result": "pending", "kickoff": {"$gt": now_iso()}}
        saved = {p["external_id"]: p for p in await db.predictions.find(query).to_list(None)}
        offers = []
        for doc in docs:
            row = saved.get(doc["external_id"])
            if not row or any(row[k] != doc[k] for k in ("home", "away", "kickoff")):
                continue
            fields = unseal(doc["secret"])
            if not fields or fields["pick"] != unseal(row["secret"]).get("pick"):
                continue
            offers.append({k: doc.get(k) for k in ("external_id", "home", "away", "kickoff", "league",
                                                   "home_logo", "away_logo", "probability")} |
                          {**fields, "result": "pending"})
        ticket = choose(offers)
        if not ticket:
            continue
        closes = ticket["legs"][0]["kickoff"]
        stamp = now_iso()
        if closes <= stamp:
            continue
        await db.meta.update_one({"key": key}, {"$setOnInsert": {
            "kind": KIND, "date": day, "created_at": stamp, "closes_at": closes, "result": "pending",
            "count": len(ticket["legs"]), "odds": ticket["odds"], "estimate": ticket["estimate"],
            "book": ticket["book"], "secret": seal({"legs": ticket["legs"]}),
        }}, upsert=True)


async def settle(finals):
    if not finals:
        return
    query = {"kind": KIND, "result": "pending"}
    for doc in await db.meta.find(query).to_list(None):
        legs = unseal(doc["secret"]).get("legs", [])
        changed = False
        for leg in legs:
            eid = leg["external_id"]
            if leg["result"] != "pending" or eid not in finals:
                continue
            changed = True
            if finals[eid] is None:
                leg["result"] = "void"
            else:
                home, away = finals[eid]
                leg["ft"] = f"{home} - {away}"
                leg["result"] = "won" if satisfies(leg["pick"], home, away) else "lost"
        if not changed:
            continue
        updates: dict = {"secret": seal({"legs": legs})}
        results = {leg["result"] for leg in legs}
        if "pending" not in results:
            updates["result"] = "lost" if "lost" in results else "won" if "won" in results else "void"
            updates["settled_at"] = now_iso()
            updates["settled_odds"] = round(prod(leg["price"] for leg in legs if leg["result"] != "void"), 2)
        await db.meta.update_one({"key": doc["key"], "secret": doc["secret"]}, {"$set": updates})


def view(doc, sports):
    locked = doc["result"] == "pending" and not sports.intersection({"basketball", "jackpots"})
    out = {k: doc.get(k) for k in ("date", "created_at", "closes_at", "count", "odds", "estimate",
                                    "book", "result", "settled_at", "settled_odds")}
    out["locked"] = locked
    if not locked:
        out["legs"] = [{k: leg.get(k) for k in ("home", "away", "league", "kickoff", "home_logo", "away_logo",
                                                 "label", "probability", "odds", "analysis", "highlights", "result", "ft")}
                       for leg in unseal(doc["secret"]).get("legs", [])]
    return out
