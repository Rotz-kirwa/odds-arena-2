# Vercel frontend, Render API and PostgreSQL

## Deployment plan

Vercel builds and serves the React app. A [Vercel rewrite](https://vercel.com/docs/rewrites) forwards `/api` and its subpaths to the FastAPI web service on Render. This includes the admin API, Clerk relay, payment callbacks and cron requests. Browser clients use the site's own origin. The backend and optional worker share a PostgreSQL database. Neither Blueprint provisions a database.

**Release controls.** Connecting a Git branch to Vercel or pushing to a connected branch can start a deployment. Both [Render Blueprints](https://render.com/docs/blueprint-spec) disable automatic code deployments. Creating or syncing a Blueprint can still launch services. Review the target environment before doing either.

### Render web service

1. Choose a dedicated PostgreSQL database for the environment. The web service initializes an empty schema and seeds default packages at startup. For an import, complete the offline procedure below **before starting either service** against that schema.
2. Use `render.yaml` at the repository root. It runs Python 3.12 from `backend/`, installs `requirements.txt`, binds Uvicorn to Render's `PORT` and checks `/api/ready`. The [free instance](https://render.com/docs/free) can sleep when idle. Use an always-on instance for time-sensitive callbacks.
3. Set `DATABASE_URL`, `PREDICTION_ENC_KEY` and `PUBLIC_ORIGIN` in Render. The public origin is the stable HTTPS **frontend** address without a path. Use a fresh Fernet key for a new test environment and the original key for imported predictions. Secret values configured on Vercel do not automatically reach Render.
4. Keep `RUN_WORKER=0` on this web service. For staff access, configure the Clerk test instance, expected issuer and bootstrap admin email. Use `CORS_ORIGINS` for additional explicit frontend origins. See [configuration](README.md#configuration) for PayHero, FootyStats, SMS and optional integrations. Keep production credentials out of previews.

### Vercel frontend

1. Use the repository root, Node 22 and the **Other** framework preset. Remove old service and build overrides. [Dynamic project configuration](https://vercel.com/docs/project-configuration/vercel-ts) in `vercel.mjs` installs and builds under `frontend/` and publishes `frontend/build`.
2. Set `RENDER_API_ORIGIN` in each target environment to its Render web service HTTPS URL without `/api`, for example `https://your-service.onrender.com`. Leave `REACT_APP_BACKEND_URL` and `REACT_APP_ADMIN_API_URL` unset. The build fails if the origin is missing or the client overrides conflict with the proxy. Keep backend credentials on Render.
3. After an authorized release, check `/api/ready` on both hosts for HTTP 200 and `{"ready":true}`. Check that `/api/packages` returns JSON and both pricing tabs show the matching plans. An unknown API path must return JSON with status 404. Verify that `/admin/users` returns to the homepage on the public site. On the standalone admin host, refresh `/users` and verify staff sign-in with test credentials.
4. Before enabling payments, confirm the provider can reach the callback under `PUBLIC_ORIGIN` without a deployment login. Check log redaction and trusted proxy settings on both hosts. Readiness alone does not check authentication, background work or provider connectivity.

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

The optional `render-worker.yaml` defines a **paid** background worker and persistent disk. Review costs before creating it. It runs `python worker.py` from `backend/`. Supply the same database, schema, prediction key, frontend origin and provider settings as the API, plus a separate `BACKUP_KEY`. The disk stores encrypted backups at `/var/data/backups`. The web service reads backup inventory from PostgreSQL. Without a worker, queued jobs and backup requests remain pending.

The worker consumes pending jobs as soon as it starts. The Blueprint sets `RUN_SCHEDULER=0` until the environment is ready. Set it to `1` on the worker to schedule these jobs in Africa/Nairobi time. The scheduler checks every 30 seconds and enqueues the most recent due slot for each job on startup. The database deduplicates scheduled slots across restarts and multiple workers.

| Job | Schedule |
|---|---|
| Payment reconciliation | Every five minutes |
| FootyStats fetch | Every four hours from midnight |
| Result settlement | Hourly at minute 20 |
| Expiry reminders and optional retention | 03:00 daily |
| Encrypted backup | 03:10 daily |

If retaining an external scheduler, leave `RUN_SCHEDULER` unset. Use the POST paths in `.emergent/crons.yml` with a bearer `WEBHOOK_CRON_SECRET` and a stable `x-webhook-id` per occurrence. Running both schedulers can duplicate work. For local development, `RUN_WORKER=0` disables the API's built-in consumer. It is always disabled on Vercel.
