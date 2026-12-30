# PostgreSQL and Vercel

## Preview from GitHub

Use the repository root for the Vercel project. The root `vercel.json` defines two [Vercel services](https://vercel.com/docs/services/routing). FastAPI handles `/api` and `/api/*`. React handles other paths, including direct visits to `/admin/users`. Leave the frontend API URL overrides unset for same-origin requests.

1. Confirm the project, branch and deployment environment before connecting Git. Connecting a production branch can trigger an immediate release. Keep the migration branch separate from the production branch. A fresh project may require a first Production deployment before accepting previews.
2. Set a dedicated Preview `DATABASE_URL` and a fresh Preview `PREDICTION_ENC_KEY` in the project. Use a pooled PostgreSQL URL for HTTP traffic. Verify the environment scopes in Vercel. Keep real customer data, production credentials and backups out of previews. See [configuration](README.md#configuration) for optional services.
3. For an empty preview, startup initializes PostgreSQL and seeds the default packages. For an import, complete the offline procedure below **before starting either service** against that schema.
4. Check that `/api/ready` returns HTTP 200 and `{"ready":true}`, `/api/packages` returns JSON, and both pricing tabs show the corresponding plans. An unknown API path must return JSON with status 404. Refresh a nested admin URL and verify staff sign-in with a test Clerk instance. Database readiness does not check the worker or payment provider.

## Offline MongoDB import

Use Python 3.12 and install `backend/requirements-migration.txt`. Provide a read-only `SOURCE_MONGO_URL` and `SOURCE_DB_NAME` from a frozen snapshot. Set `DATABASE_URL` to a direct connection to an isolated PostgreSQL target and choose a **new** `DATABASE_SCHEMA`. Use lowercase letters, digits and underscores, starting with a letter or underscore. The importer reads process environment variables.

Run the verification first.

```sh
python backend/import_mongo.py
```

The default run creates the schema inside a transaction, copies and verifies rows, reports collection counts and rolls back. It rejects an existing schema, unmapped collections, duplicate unique keys and unsupported field types. ObjectIds become strings and timezone-aware dates become UTC ISO strings. Keep the source frozen for both passes. A second pass cannot detect every possible concurrent edit.

After reviewing counts and confirming the target, commit the import with `python backend/import_mongo.py --apply`. An error rolls back the transaction. Never drop an occupied schema to retry. Use a new schema and investigate the error.

Use the matching original prediction key when serving migrated ciphertext. Keep external deliveries, retention and scheduled work off until you verify roles, active subscription dates, payment links, sample decryption and outstanding jobs. Validate backups and test recovery before switching traffic. Keep the source snapshot for rollback. After new writes arrive, reconcile differences before any rollback.

## Background work

Run `python backend/worker.py` as a persistent process outside Vercel with the same database, schema, prediction key and application configuration as its API. Supply a separate `BACKUP_KEY` and a durable private `BACKUP_DIR`. Keep the worker off in previews unless using isolated provider test accounts. Vercel queues work in PostgreSQL and reads backup inventory from there. A queued request can sit pending until a worker runs.

Set `RUN_SCHEDULER=1` on the standalone worker to schedule these jobs in Africa/Nairobi time. The scheduler checks every 30 seconds and enqueues the most recent due slot for each job on startup. The database deduplicates scheduled slots across restarts and multiple workers.

| Job | Schedule |
|---|---|
| Payment reconciliation | Every five minutes |
| FootyStats fetch | Every four hours from midnight |
| Result settlement | Hourly at minute 20 |
| Expiry reminders and optional retention | 03:00 daily |
| Encrypted backup | 03:10 daily |

If retaining an external scheduler, leave `RUN_SCHEDULER` unset. Use the POST paths in `.emergent/crons.yml` with a bearer `WEBHOOK_CRON_SECRET` and a stable `x-webhook-id` per occurrence. Running both schedulers can duplicate work. For local development, `RUN_WORKER=0` disables the API's built-in consumer. It is always disabled on Vercel.
