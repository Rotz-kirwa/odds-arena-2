# OddsArena

React 19 and FastAPI with MongoDB. Public routes include match picks, jackpots, results, pricing and accounts. The dashboard lives under `/admin`. See [remediation evidence](AUDIT_REMEDIATION.md) for verification and limitations.

## Development and checks

Use Python 3.12 on Linux and Node 22 with Yarn Classic 1.22.22. Run from the project root in a new virtual environment. The tests replace the database before importing the API and block outbound TCP connections. They require no service credentials.

```sh
python -m pip install -r backend/requirements-dev.txt
(cd backend && python -m pytest -q && ruff check --isolated --select E4,E7,E9,F . && mypy --ignore-missing-imports --check-untyped-defs --allow-untyped-globals *.py)
(cd frontend && yarn install --frozen-lockfile --ignore-scripts && yarn lint && CI=true yarn test --watchAll=false --runInBand)
(cd frontend && GENERATE_SOURCEMAP=false yarn build && node tests/admin-browser.cjs)
python -m playwright install chromium
python tests/browser.py
```

Set `CHROME_BIN` to use an installed Chrome. Browser tests intercept requests to an isolated test origin. The admin component harness is compiled outside the production output. Use a build with frontend URL overrides unset for these tests.

For application development use a separate local Mongo database and preview keys. Start the API with `cd backend && uvicorn server:app --no-access-log` and the frontend with `cd frontend && yarn start`. The existing hosted AI integration uses the deployment registry package in `backend/requirements.txt`. The open-source runtime can run without it using `requirements-core.txt`. Missing AI configuration returns 503 only for AI summaries.

## Configuration

Never put private credentials in browser environment variables or tracked files. Configure separate service credentials and databases for each environment.

| Setting | Purpose |
|---|---|
| `MONGO_URL`, `DB_NAME` | Dedicated MongoDB database. The startup role must be able to create indexes. |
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
* Subscription creation is the atomic fulfillment boundary. A unique payment identifier and ordered package grants handle retry and contention on standalone Mongo. Success and receipt flags are separate projections. Check the dashboard for unfulfilled payments, review provider status and grant only after verification. Legacy orphans go to review. Do not automatically repay or submit another prompt after an ambiguous response.
* Manual payment claims require the same verified phone, exact amount, verified M-Pesa reference, channel or merchant match and a timestamp within 24 hours. Validate these assumptions in an approved provider test account. Confirm the provider returns the original reference and external order ID for STK requests.
* The persistent job worker runs inside the API lifecycle. Cron definitions live in `.emergent/crons.yml`. Confirm all five triggers and authorization in staging. Runs have a 20-minute lease, 1100-second attempt timeout and up to four attempts. Delivery is at least once. Inspect the admin system page for failures. Monitor `/api/ready`, stale successful runs, growing review queues, failed SMS deliveries and snapshot age. Alert routing is external.
* New cache, API log, webhook and job expiry fields use native dates. API logs retain 30 days, webhook events and finished jobs retain 90. Existing strings are left in place. With a separately approved database environment, `python backend/retention.py` counts eligible legacy dates. Its explicit `--apply-expiry` option enables MongoDB expiry and can cause deletion. Back up and approve retention first. Do not run it as part of CI.
* Financial and entitlement timestamps remain ISO UTC strings for compatibility. Results use Nairobi calendar dates. ROI uses a one-unit stake per won/lost pick with recorded decimal odds above one. A gap breaks a win streak. No claim of predictive calibration is implied.

## Backup and recovery

Use encrypted storage on a separate failure domain and monitor backups. With no mount the local directory does not protect against host loss. New backups use authenticated, ordered, compressed BSON records and a completion marker. Only the latest seven verified local `.oa` snapshots are retained. Older legacy gzip files are left untouched. Snapshots are logical exports across collections and are not point-in-time consistent. Keep managed MongoDB snapshots for point-in-time recovery.

1. Supply the snapshot key via the secret manager and run `python backend/recovery.py FILE` to validate every record without database access.
2. With approval, set `RESTORE_MONGO_URL` to an isolated staging instance and run `python backend/recovery.py FILE --restore-to-new-database`. This creates a fresh database and checks record counts. Never direct recovery at production.
3. With outbound integrations and scheduling disabled, verify indexes, payment-to-subscription parity, role counts and decryption using the corresponding prediction key. Review failed or outstanding work separately. The restore does not switch live traffic.
4. Obtain explicit approval before any cutover, infrastructure change or live payment test.
