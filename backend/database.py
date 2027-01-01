"""PostgreSQL tables with JSONB payloads for lossless application fields.
Identifiers are restricted and filter values are always bound parameters.
"""
import json
import re
import uuid
from contextlib import asynccontextmanager
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from urllib.parse import urlsplit

import asyncpg
from asyncpg import UniqueViolationError as DuplicateKeyError

__all__ = ["Database", "DuplicateKeyError"]

UNIQUE = {
    "users": ("user_id", "email"), "packages": ("id",), "jackpots": ("id",),
    "predictions": ("id", "source external_id"),
    "payments": ("id", "mpesa_code", "open_checkout", "user_id checkout_id"),
    "subscriptions": ("id", "payment_id", "user_id package_id sequence"),
    "settings": ("key",), "meta": ("key",), "analyses": ("match_id",),
    "sms_log": ("event_key",), "cron_runs": ("run_id",), "api_cache": ("key",),
    "announcements": ("id",), "posts": ("id",), "notifications": ("id",),
    "audit_logs": (), "webhook_events": (), "leases": (), "rate_limits": (),
    "api_calls": (), "matches": (),
}
INDEXES = {
    "users": ("created_at",), "notifications": ("user_id created_at",),
    "payments": ("status created_at", "user_id created_at", "fulfillment", "reference"),
    "predictions": ("status date kickoff", "status result date", "sport date status", "result kickoff"),
    "subscriptions": ("user_id package_id expires_at", "user_id expires_at"),
    "api_calls": ("provider ok at",), "cron_runs": ("state due",), "audit_logs": ("at",),
}
RETENTION = {"api_calls": ("at", 30), "webhook_events": ("at", 90),
             **{name: ("expires", 0) for name in ("api_cache", "rate_limits", "leases", "cron_runs")}}


def encode(value):
    def convert(v):
        if isinstance(v, datetime) and v.tzinfo:
            return v.astimezone(timezone.utc).isoformat()
        raise TypeError("Unsupported field or timestamp without time zone")
    return json.dumps(value, default=convert, allow_nan=False, sort_keys=True)


def expiry(table, doc):
    if table in RETENTION:
        key, days = RETENTION[table]
        value = doc.get(key)
        if isinstance(value, str):
            try:
                value = datetime.fromisoformat(value)
            except ValueError:
                return None
        if isinstance(value, datetime) and value.tzinfo:
            return value + timedelta(days=days)
    return None


def identifier(name):
    if not re.fullmatch("[a-z_][a-z0-9_]{0,62}", name):
        raise ValueError("Invalid identifier")
    return name


def field(key):
    return f"(body->'{identifier(key)}')"


def ordering(sort):
    if not sort:
        return ""
    terms = [field(k) + (" DESC NULLS LAST" if d < 0 else " ASC NULLS FIRST") for k, d in sort]
    return " ORDER BY " + ", ".join([*terms, "pk"])


class Filter:
    def __init__(self, query):
        self.args: list = []
        self.sql = self.where(query or {})

    def bind(self, value):
        self.args.append(encode(value))
        return "$%d::jsonb" % len(self.args)

    def where(self, query):
        clauses = []
        for key, value in query.items():
            if key in ("$and", "$or"):
                joiner = " AND " if key == "$and" else " OR "
                clauses.append("(" + joiner.join(self.where(q) for q in value) + ")")
            else:
                clauses.append(self.compare(key, value))
        return "(" + " AND ".join(clauses) + ")" if clauses else "TRUE"

    def compare(self, key, value):
        col = field(key)
        if not isinstance(value, dict):
            if value is None:
                return f"({col} IS NULL OR {col} = 'null'::jsonb)"
            return f"{col} = {self.bind(value)}"
        parts = []
        ops = {"$gt": ">", "$gte": ">=", "$lt": "<", "$lte": "<="}
        for op, v in value.items():
            if op in ops:
                arg = self.bind(v)
                parts.append(f"({col} {ops[op]} {arg} AND jsonb_typeof({col}) = jsonb_typeof({arg}))")
            elif op == "$ne":
                parts.append(f"({self.compare(key, v)}) IS NOT TRUE")
            elif op in ("$in", "$nin"):
                choices = " OR ".join(self.compare(key, i) for i in v) or "FALSE"
                parts.append(f"({choices}) IS " + ("NOT TRUE" if op == "$nin" else "TRUE"))
            elif op == "$exists":
                parts.append(f"{col} IS " + ("NOT NULL" if v else "NULL"))
            elif op == "$not":
                parts.append(f"({self.compare(key, v)}) IS NOT TRUE")
            elif op == "$elemMatch":
                parts.append(f"{col} @> {self.bind([v])}")
            elif op == "$contains":
                self.args.append(v)
                arg = "$%d::text" % len(self.args)
                parts.append(f"strpos(lower(body->>'{key}'), lower({arg})) > 0")
            else:
                raise ValueError("Unknown filter")
        return "(" + " AND ".join(parts) + ")"


def project(doc, projection):
    if not doc or not projection:
        return doc
    keep = {k for k, include in projection.items() if include}
    if keep:
        if projection.get("_id", 1):
            keep.add("_id")
        return {k: v for k, v in doc.items() if k in keep}
    return {k: v for k, v in doc.items() if k not in projection}


class Query:
    def __init__(self, table, query, projection):
        self.table, self.filter, self.projection = table, Filter(query), projection
        self.order, self.offset = "", 0
        self.maximum: int | None = None

    def sort(self, key, direction=1):
        self.order = ordering(key if isinstance(key, list) else [(key, direction)])
        return self

    def skip(self, count):
        self.offset = int(count)
        return self

    def limit(self, count):
        self.maximum = int(count)
        return self

    def select(self, count=None):
        n = self.maximum if count is None else min(count, self.maximum or count)
        limit = "" if n is None else f" LIMIT {int(n)}"
        columns = "body - 'secret' AS body" if self.projection and self.projection.get("secret") == 0 else "body"
        return f"SELECT {columns} FROM {self.table.name} WHERE {self.filter.sql}{self.order}{limit} OFFSET {self.offset}"

    async def to_list(self, count=None):
        async with self.table.db.connection() as conn:
            rows = await conn.fetch(self.select(count), *self.filter.args)
        return [project(json.loads(row["body"]), self.projection) for row in rows]

    async def __aiter__(self):
        async with self.table.db.connection() as conn, conn.transaction():
            async for row in conn.cursor(self.select(), *self.filter.args):
                yield project(json.loads(row["body"]), self.projection)


class Table:
    def __init__(self, db, name):
        self.db = db
        self.name = f'{db.schema}."{name}"'
        self.key = name

    def find(self, query=None, projection=None):
        return Query(self, query, projection)

    async def find_one(self, query=None, projection=None, sort=None):
        q = self.find(query, projection)
        q.order = ordering(sort)
        rows = await q.to_list(1)
        return rows[0] if rows else None

    async def report(self, query, columns, suffix=""):
        # Only internal SQL constants are accepted for columns and suffix.
        cond = Filter(query)
        async with self.db.connection() as conn:
            return await conn.fetch(f"SELECT {columns} FROM {self.name} WHERE {cond.sql} {suffix}", *cond.args)

    async def distinct(self, key, query):
        rows = await self.report(query, f"DISTINCT {field(key)} AS value")
        return [json.loads(r["value"]) for r in rows if r["value"]]

    async def count_documents(self, query):
        return (await self.report(query, "count(*)"))[0][0]

    async def insert_one(self, doc):
        row = {"_id": uuid.uuid4().hex, **doc}
        async with self.db.connection() as conn:
            await conn.execute(f"INSERT INTO {self.name} (body, purge_at) VALUES ($1, $2)",
                               encode(row), expiry(self.key, row))
        return row["_id"]

    async def change(self, query, update, upsert=False, sort=None, many=False):
        if update.keys() - {"$set", "$setOnInsert", "$inc", "$unset"}:
            raise ValueError("Unknown update")
        cond = Filter(query)
        limit = "" if many else " LIMIT 1"
        lock = " FOR UPDATE" + (" SKIP LOCKED" if self.key == "cron_runs" and sort else "")
        async with self.db.transaction() as conn:
            key = {k: v for k, v in query.items() if not isinstance(v, dict)}
            if upsert:
                # Serialize missing-row races on the logical key, including expired leases.
                await self.db.lock(conn, self.key + encode(key))
            rows = await conn.fetch(f"SELECT body FROM {self.name} WHERE {cond.sql}"
                                    f"{ordering(sort)}{limit}{lock}", *cond.args)
            before = after = inserted = None
            if rows or upsert:
                for row in rows or [None]:
                    before = json.loads(row["body"]) if row else None
                    after = before.copy() if before else {**key, **update.get("$setOnInsert", {})}
                    after.update(update.get("$set", {}))
                    for k, delta in update.get("$inc", {}).items():
                        after[k] = after.get(k, 0) + delta
                    for k in update.get("$unset", {}):
                        after.pop(k, None)
                    if before is None:
                        after["_id"] = inserted = await self.insert_one(after)
                    elif before != after:
                        await conn.execute(f"UPDATE {self.name} SET body=$1, purge_at=$2 WHERE pk=$3",
                                           encode(after), expiry(self.key, after), str(before["_id"]))
            return SimpleNamespace(matched_count=len(rows), upserted_id=inserted, before=before, after=after)

    async def update_one(self, query, update, upsert=False):
        return await self.change(query, update, upsert)

    async def update_many(self, query, update):
        return await self.change(query, update, many=True)

    async def find_one_and_update(self, query, update, upsert=False, projection=None, return_document=False, sort=None):
        result = await self.change(query, update, upsert, sort)
        return project(result.after if return_document else result.before, projection)

    async def delete_one(self, query):
        cond = Filter(query)
        async with self.db.connection() as conn:
            await conn.execute(f"DELETE FROM {self.name} WHERE pk IN "
                               f"(SELECT pk FROM {self.name} WHERE {cond.sql} LIMIT 1 FOR UPDATE)", *cond.args)

    async def delete_many(self, query):
        if not query:
            raise ValueError("A deletion filter is required")
        cond = Filter(query)
        async with self.db.connection() as conn:
            await conn.execute(f"DELETE FROM {self.name} WHERE {cond.sql}", *cond.args)


class Database:
    def __init__(self, url, schema="oddsarena"):
        self.schema = identifier(schema)
        parsed = urlsplit(url)
        if parsed.scheme not in ("postgres", "postgresql") or not parsed.path.strip("/"):
            raise ValueError("A PostgreSQL DATABASE_URL is required")
        self.options = dict(dsn=url, statement_cache_size=0, timeout=10, command_timeout=60)
        host = parsed.hostname
        if host and host not in ("localhost", "127.0.0.1", "::1"):
            self.options["ssl"] = "require" if host.startswith("dpg-") and "." not in host else "verify-full"
        self.pool: asyncpg.Pool | None = None
        self.current: ContextVar = ContextVar("postgres_transaction", default=None)

    def __getitem__(self, name):
        if name not in UNIQUE:
            raise KeyError(name)
        return Table(self, name)

    def __getattr__(self, name):
        if name in UNIQUE:
            return self[name]
        raise AttributeError(name)

    async def start(self):
        self.pool = await asyncpg.create_pool(**self.options, min_size=0, max_size=4)

    async def close(self):
        if self.pool:
            await self.pool.close()
            self.pool = None

    @asynccontextmanager
    async def connection(self):
        if self.current.get() is not None:
            yield self.current.get()
        elif self.pool:
            async with self.pool.acquire(timeout=12) as conn:
                yield conn
        else:
            conn = await asyncpg.connect(**self.options)
            try:
                yield conn
            finally:
                await conn.close()

    @asynccontextmanager
    async def transaction(self, **kwargs):
        async with self.connection() as conn, conn.transaction(**kwargs):
            token = self.current.set(conn)
            try:
                yield conn
            finally:
                self.current.reset(token)

    async def lock(self, conn, key):
        await conn.execute("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", self.schema + ":" + key)

    async def increment_limit(self, key, expires):
        row = encode({"_id": key, "count": 1, "expires": expires})
        async with self.connection() as conn:
            return await conn.fetchval(f"""
                INSERT INTO {self.rate_limits.name} AS r (body, purge_at) VALUES ($1, $2)
                ON CONFLICT (pk) DO UPDATE SET body =
                    jsonb_set(r.body, '{{count}}', to_jsonb((r.body->>'count')::int + 1))
                RETURNING (body->>'count')::int
            """, row, expires)

    async def initialize(self, fresh=False):
        async with self.transaction() as conn:
            await self.lock(conn, "schema")
            if not fresh and await conn.fetchval("SELECT to_regclass($1)", self.schema + ".schema_v1"):
                return
            create = "CREATE SCHEMA " if fresh else "CREATE SCHEMA IF NOT EXISTS "
            statements = [create + self.schema]
            for name, keys in UNIQUE.items():
                table = self[name].name
                statements.append(f"""CREATE TABLE {table} (
                    body jsonb NOT NULL, purge_at timestamptz,
                    pk text GENERATED ALWAYS AS (body->>'_id') STORED PRIMARY KEY)""")
                if name in RETENTION:
                    statements.append(f"CREATE INDEX ON {table} (purge_at) WHERE purge_at IS NOT NULL")
                for unique, specs in (("UNIQUE", keys), ("", INDEXES.get(name, ()))):
                    for spec in specs:
                        columns = ", ".join(field(k) for k in spec.split())
                        where = f" WHERE {field(spec.split()[-1])} <> 'null'::jsonb" if unique else ""
                        statements.append(f"CREATE {unique} INDEX ON {table} ({columns}){where}")
            statements.append(f"CREATE TABLE {self.schema}.schema_v1 (installed_at timestamptz DEFAULT now())")
            await conn.execute(";\n".join(statements))
