# OddsArena

React 19 and FastAPI with PostgreSQL. Public routes include match picks, jackpots, results, pricing and accounts. The dashboard lives under `/admin`. See [migration and deployment](MIGRATION.md) for the PostgreSQL import, Vercel preview and worker setup. The [remediation report](AUDIT_REMEDIATION.md) describes the earlier MongoDB release.

## Development and checks

Use Python 3.12 on Linux and Node 22 with Yarn Classic 1.22.22. Install PostgreSQL server binaries including `pg_config`, `initdb` and `pg_ctl`. Run from the project root in a new virtual environment as a non-root user. The tests start temporary clusters on private Unix sockets and block outbound TCP connections. They require no service credentials.

```sh
python -m pip install -r backend/requirements-dev.txt
(cd backend && python -m pytest -q && ruff check --isolated --select E4,E7,E9,F . && mypy --ignore-missing-imports --check-untyped-defs --allow-untyped-globals *.py)
(cd frontend && yarn install --frozen-lockfile --ignore-scripts && yarn lint && CI=true yarn test --watchAll=false --runInBand)
(cd frontend && GENERATE_SOURCEMAP=false yarn build && node tests/admin-browser.cjs)
python -m playwright install chromium
python tests/browser.py
```

Set `CHROME_BIN` to use an installed Chrome. Browser tests intercept requests to an isolated test origin. The admin component harness is compiled outside the production output. Use a build with frontend URL overrides unset for these tests.

For development use a separate local PostgreSQL database and preview keys. Start the API with `cd backend && RUN_WORKER=0 uvicorn server:app --no-access-log` and the frontend with `cd frontend && REACT_APP_BACKEND_URL=http://localhost:8000 yarn start`. Include `http://localhost:3000` in `CORS_ORIGINS` for this setup. The runtime uses `backend/requirements.txt`. The optional hosted AI adapter requires its private registry and `requirements-ai.txt`.

## Configuration

Never put private credentials in browser environment variables or tracked files. Configure separate service credentials and databases for each environment.

| Setting | Purpose |
|---|---|
| `DATABASE_URL`, `DATABASE_SCHEMA` | Dedicated PostgreSQL connection URL and schema (default `oddsarena`). Initial setup creates the schema, tables and indexes. |
| `RUN_WORKER`, `RUN_SCHEDULER`, `ENABLE_RETENTION` | Local API consumer, standalone worker scheduling, operational expiry. See [worker setup](MIGRATION.md). |
| `PUBLIC_ORIGIN` | Trusted HTTPS application origin for Clerk relay and payment callbacks. No path. |
| `CORS_ORIGINS` | Comma-separated explicit browser origins including local development if used. Wildcards are ignored. |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_ISSUER` | Configure matching Clerk instance and expected issuer. Require MFA for staff in Clerk. |
| `ADMIN_EMAIL` | Comma-separated verified bootstrap identities. Manage existing roles in the dashboard. |
| `PREDICTION_ENC_KEY` | Existing Fernet key. Never replace without a tested re-encryption migration. |
| `BACKUP_KEY`, `BACKUP_DIR` | Separate Fernet key and private durable mount. Escrow both keys separately. |
| `PAYHERO_CHANNEL_ID`, `PAYHERO_MERCHANT` | Merchant channel and exact provider merchant name for manual status responses lacking a channel. |
| `PAYHERO_BASIC_TOKEN` or `PAYHERO_API_USERNAME` and `PAYHERO_API_PASSWORD` | Payment service authentication. Use a clean token or pair. |
| `CALLBACK_SECRET`, `WEBHOOK_CRON_SECRET` | Separate random webhook secrets. Redact callback paths at ingress, APM and access logs. |
| `FOOTYSTATS_API_KEY`, `EMERGENT_LLM_KEY` | Fixture feed and optional written summaries. |
| `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID` | Optional Africa's Talking SMS integration. |
| `REACT_APP_BACKEND_URL`, `REACT_APP_ADMIN_API_URL`, `REACT_APP_ADMIN_SITE_URL` | Public browser endpoints. Same origin is the default. |

Configure Uvicorn's trusted proxy IPs explicitly. Keep the backend inaccessible directly behind the reverse proxy. Use HTTPS and disable or sanitize request logging for callback paths. Restrict the application database credential and review third-party browser scripts before handling customer data.

## Data and operations

* Startup awaits uniqueness indexes, default package seeding and the initial settled-outcome backfill. Check duplicate data on a restored copy before rollout. Never drop an existing unique index to bypass startup errors. Schedule initial backfill with enough time for historical records.
* PostgreSQL serializes renewals per user and package. Each subscription grant and its payment activation flag commit together. A unique payment identifier prevents duplicate grants. Check the dashboard for unfulfilled payments, review provider status and grant only after verification. Legacy orphans go to review. Do not automatically repay or submit another prompt after an ambiguous response.
* Manual payment claims require the same verified phone, exact amount, verified M-Pesa reference, channel or merchant match and a timestamp within 24 hours. Validate these assumptions in an approved provider test account. Confirm the provider returns the original reference and external order ID for STK requests.
* Vercel enqueues jobs in PostgreSQL. Run the worker separately with durable storage. Runs have a 20-minute lease and 1100-second attempt timeout. Delivery is at least once. Monitor `/api/ready`, queued jobs, failed SMS deliveries and snapshot age. Alert routing is external.
* Operational tables have a `purge_at` column. API logs retain 30 days, webhook events and finished jobs retain 90 before eligibility. Run `python backend/retention.py` to count eligible rows. Its explicit `--apply-expiry` flag deletes them. Setting `ENABLE_RETENTION=1` on the worker also enables deletion during maintenance. Back up and approve retention first.
* Financial and entitlement timestamps remain ISO UTC strings for compatibility. Results use Nairobi calendar dates. ROI uses a one-unit stake per won/lost pick with recorded decimal odds above one. A gap breaks a win streak. No claim of predictive calibration is implied.

## Backup and recovery

Use encrypted storage on a separate failure domain and monitor backups. The worker streams compressed, authenticated JSON records from a repeatable-read transaction. It keeps seven local `.oa` snapshots. Use managed PostgreSQL backups for point-in-time recovery. Install `requirements-migration.txt` for legacy BSON snapshots.

1. Supply the snapshot key via the secret manager and run `python backend/recovery.py FILE` to validate every record without database access.
2. With approval, set `RESTORE_DATABASE_URL` to an isolated PostgreSQL staging instance and run `python backend/recovery.py FILE --restore-to-new-schema`. This creates a fresh schema, checks record counts and prints its name. Never direct recovery at production.
3. With outbound integrations and scheduling disabled, verify indexes, payment-to-subscription parity, role counts and decryption using the corresponding prediction key. Review failed or outstanding work separately. The restore does not switch live traffic.
4. Obtain explicit approval before any cutover, infrastructure change or live payment test.
