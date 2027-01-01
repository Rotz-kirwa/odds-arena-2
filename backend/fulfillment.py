"""One immutable payment_id grant is the authoritative fulfillment record.

A per-plan transaction lock orders renewals and commits the payment projection
with its grant.
"""
from datetime import datetime, timedelta


from core import db, deleted_member_key, new_id, now, now_iso


def snapshot(pkg):
    return {k: pkg[k] for k in ("id", "name", "days", "sports")}


async def activate(payment, actor="payment"):
    async with db.transaction() as conn:
        return await _grant(conn, payment, actor)


async def _grant(conn, payment, actor):
    p = await db.payments.find_one({"id": payment["id"], "status": "success"})
    if not p:
        return None
    key = {"user_id": p["user_id"], "package_id": p["package_id"]}
    member_key = deleted_member_key(p["user_id"])
    await db.lock(conn, member_key)
    if await db.meta.find_one({"key": member_key}):
        # A late payment needs staff review. It cannot restore a deleted account.
        await db.payments.update_one({"id": p["id"], "activated": {"$ne": True}}, {"$set": {"fulfillment": "review"}})
        return None
    await db.lock(conn, "renewal:" + key["user_id"] + ":" + key["package_id"])
    grant = await db.subscriptions.find_one({"payment_id": p["id"]}, {"_id": 0})
    if not grant:
        plan = p.get("plan") or await db.packages.find_one({"id": key["package_id"]})
        if not plan or plan["days"] < 1 or not plan["sports"]:
            await db.payments.update_one({"id": p["id"]}, {"$set": {"fulfillment": "review"}})
            return None
        head = await db.subscriptions.find_one(key, sort=[("sequence", -1)])
        latest = await db.subscriptions.find_one(
            {**key, "revoked": {"$ne": True}, "expires_at": {"$gt": now_iso()}},
            sort=[("expires_at", -1)])
        start = datetime.fromisoformat(latest["expires_at"]) if latest else now()
        grant = {**key, "id": new_id(), "payment_id": p["id"], "package": plan["name"],
                 "sequence": (head or {}).get("sequence", 0) + 1, "sports": plan["sports"],
                 "starts_at": start.isoformat(), "sms_due": start.isoformat(), "expires_at": (start + timedelta(days=plan["days"])).isoformat(),
                 "source": actor, "created_at": now_iso()}
        await db.subscriptions.insert_one(grant.copy())
    await db.payments.update_one({"id": p["id"]}, {"$set": {"activated": True, "fulfillment": "granted"}, "$unset": {"open_checkout": ""}})
    return grant


async def deliver_receipts():
    from sms import receipt_sms
    pending = {"fulfillment": "granted", "receipt_sent": {"$ne": True}, "receipt_skipped": {"$ne": True}}
    for p in await db.payments.find(pending).limit(100).to_list(100):
        sub = await db.subscriptions.find_one({"payment_id": p["id"]})
        if not sub:
            continue
        async with db.transaction() as conn:
            key = deleted_member_key(p["user_id"])
            await db.lock(conn, key)
            if await db.meta.find_one({"key": key}):
                await db.payments.update_one({"id": p["id"]}, {"$set": {"receipt_skipped": True}})
                continue
            await db.notifications.update_one({"_id": "receipt-" + p["id"]}, {"$setOnInsert": {
                "user_id": p["user_id"], "id": new_id(), "read": False, "title": "Premium activated",
                "body": f"{sub['package']} until {sub['expires_at'][:16].replace('T', ' ')} UTC.",
                "created_at": now_iso()}}, upsert=True)
        outcome = await receipt_sms(p, sub)
        if outcome in ("sent", "skipped", "duplicate"):
            await db.payments.update_one({"id": p["id"]}, {"$set": {"receipt_sent": True}})
