# OddsArena

React 19 on Vercel and FastAPI on Render with PostgreSQL. Public routes include match picks, jackpots, results, pricing and accounts. The dashboard runs exclusively in the separate `admin/` checkout at [localhost:3001](http://localhost:3001/). Old `/admin` links on the public site return to the homepage. See [migration and deployment](MIGRATION.md) for the PostgreSQL import, frontend, API and worker setup. The [remediation report](AUDIT_REMEDIATION.md) describes the earlier MongoDB release.

## Development and checks

Use Python 3.12 on Linux and Node 22 with Yarn Classic 1.22.22. Install PostgreSQL server binaries including `pg_config`, `initdb` and `pg_ctl`. Run from the project root in a new virtual environment as a non-root user. The tests start temporary clusters on private Unix sockets and block outbound TCP connections. They require no service credentials.

```sh
python -m pip install -r backend/requirements-dev.txt
(cd backend && python -m pytest -q && ruff check --isolated --select E4,E7,E9,F . && mypy --ignore-missing-imports --check-untyped-defs --allow-untyped-globals *.py)
(cd frontend && yarn install --frozen-lockfile --ignore-scripts && yarn lint && CI=true yarn test --watchAll=false --runInBand)
(cd frontend && GENERATE_SOURCEMAP=false yarn build && node tests/admin-browser.cjs)
python -m playwright install chromium
python tests/browser.py
python tests/pwa.py
```

Set `CHROME_BIN` to use an installed Chrome. Browser tests intercept requests to an isolated test origin. The admin component harness is compiled outside the production output. Use a build with frontend URL overrides unset for these tests.

For development use a separate local PostgreSQL database and preview keys. Start the API with `cd backend && RUN_WORKER=0 uvicorn server:app --no-access-log` and the frontend with `cd frontend && yarn start`. Leave the React API overrides unset so the dev server forwards `/api` to `127.0.0.1:8000`. Check `http://localhost:3000/api/ready` to verify the entire route to PostgreSQL. Include `http://localhost:3000` in `CORS_ORIGINS` for this setup. The runtime uses `backend/requirements.txt`. The optional hosted AI adapter requires its private registry and `requirements-ai.txt`.

### Restart the existing Linux development environment

If you already have the private PostgreSQL cluster in `~/.local/share/odds-arena-2/pg`, the Python environment in `backend/.venv` and frontend dependencies installed, run `bash scripts/start-local.sh` from the project root. This starts the database, API and frontend as user services and checks the API through port 3000. It uses the existing cluster and leaves its contents intact. The services run independently of the terminal and restart on failure during the user session. Run the command again after a reboot.

Check status with `systemctl --user is-active odds-arena-{db,api,web}`. To stop the services, run `systemctl --user stop odds-arena-{web,api,db}`.

## App installation and branding

Visitors see an installation notice on public pages. Dismissing it hides it for the rest of that tab’s session. Test the [installable app](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) on localhost or an HTTPS origin. The [iPhone installation steps](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) are available from Safari’s Share menu.

The service worker caches the offline page and brand artwork only. Bump the cache version in `frontend/public/sw.js` when updating these files. The PWA browser test runs a temporary loopback server to simulate network interruptions.

The SVG originals are in `frontend/public/brand`. After changing the crest, run `cd frontend && node scripts/export-icons.cjs` with Inkscape and ImageMagick installed. Commit the generated icons with the original artwork.

## Predictions

Set `FOOTYSTATS_API_KEY` in the backend environment only. The standalone API checks [FootyStats](https://footystats.org/api/documentations/todays-matches-matches-by-day) at startup and hourly. Change the competitions in [FootyStats API settings](https://footystats.org/api/u/api-settings). The admin System page reports coverage and controls the football window separately from basketball. Football covers today plus up to 30 days in Nairobi by default. Dates more than three days away are cached for six hours. Set `FOOTYSTATS_AUTO_REFRESH=0` if a separate scheduler already runs both football import and settlement.

Picks use pre-match frequencies and margin-adjusted odds with a minimum of 70%. Only fixtures without usable markets can fall back to [FootyStats recent team stats](https://footystats.org/api/documentations/team-last-5-6-10-stats). Both teams must have a ten-game sample with a match within 120 days. The displayed historical rate averages each team’s observed frequency for the same market. For example, nine out of ten and seven out of ten give 80%. This is not a calibrated chance of winning. Team lookups are cached for 12 hours and capped at 60 different teams per import. Previously published picks retain their original analysis.

Basketball runs independently. The API checks ESPN every 30 minutes for NBA, WNBA and men's and women's Division I college games with two-sided moneylines. Set `SCOREBOARD_AUTO_REFRESH=0` to disable the import and result updates. Both background tasks require a running backend process.

With automatic publishing enabled, the first qualifying set of pre-game prices from a single bookmaker is saved for each Nairobi date. The basketball jackpot requires at least 80% margin-adjusted implied probability per pick and combined decimal odds of at least 3.00 before rounding. A stricter admin threshold still applies. The combined estimate multiplies the individual probabilities assuming independence. Days without a qualifying combination have no ticket. Prices can move after publication.

Basketball and jackpot subscribers can read the ticket and insights under Basketball. The API returns it in `/api/predictions?sport=basketball&date=YYYY-MM-DD`. All finished tickets are public under `/api/results?filter=basketball-jackpots`. Postponed and canceled games count as void at 1.00. A ticket with only void games is void. Ticket outcomes are tracked separately from individual pick statistics and manual jackpots.

The homepage and Predictions page use `/api/predictions?sport=football&upcoming=true&days_ahead=2` to show the remaining games today and the next two Nairobi dates. Each day starts with one fixture per league. Full calendar restores the configured longer window. Fans can filter by league, search for a country, choose a specific date or sort by kick-off.

ESPN supplements the next three football dates in the same hourly refresh. Each extra pick uses one bookmaker’s full home, draw and away moneyline, normalized to remove the margin. Double-chance estimates sum two outcomes. Single-win odds are never shown as double-chance prices. Football and basketball picks require access to the corresponding sport. Settled results remain public. Games are settled from the original provider. Set `ESPN_FOOTBALL_ENABLED=0` to stop adding new ESPN football picks as FootyStats coverage expands. Pending ESPN picks still receive result checks.

## Daily football news

The Blog page lists recent football articles from the free [Football365](https://www.football365.com/feed) and [TEAMtalk](https://www.teamtalk.com/feed) RSS feeds. Cards show the publisher, headline, a short preview, publication time and a thumbnail when available. Each article opens at its original source. Predictions and manually published articles remain separate.

The API checks for new articles every 30 minutes and at midnight in Nairobi. PostgreSQL retains today and the previous five days by publication date. After downtime the server requests older feed pages when available. It retries unavailable sources after ten minutes while continuing to show cached articles. Set `BLOG_AUTO_REFRESH=0` to disable background polling and refresh only on requests to `/api/blog/news`. No key or paid worker is required.

## Subscriber SMS

After a new member verifies their number by SMS, the API submits the welcome
through the configured Onfon sender ID immediately after returning the sign-in
response. The worker picks up pending welcomes if the first attempt fails.
The OddsArena AI welcome includes the service overview, current plan prices
and durations, an explanation of the analysis and https://oddsarena.pro.
The emojis use Unicode, so the full welcome may be billed as multiple SMS segments. Signing in again does
not trigger a second welcome.

An active subscription sends the tier and a short selection of published picks. A one-day
plan sends one selection. Longer plans send a selection on activation and at
each Nairobi midnight until expiry. Renewals start when the prior grant ends.
The scheduler checks again each minute if picks are unavailable. After downtime
it sends only the current day's available picks.

The message prioritizes premium picks and higher confidence. It includes up to
three match picks for one sport, or one selection per available sport for a
mixed plan, within the message budget. Jackpot selections follow the published
ticket order for the next open ticket closing today. The full list stays in the
app. Onfon may bill multiple SMS segments for longer messages.

Keep one API or worker process running continuously with `RUN_SUBSCRIBER_SMS=1`
and the same PostgreSQL database, prediction key and Clerk settings. Restart
after changing private settings. A sleeping service can only catch up on wake.
Supply all four [Onfon SMS settings](https://www.docs.onfonmedia.co.ke/rest/sms/)
to the sending service. The AccessKey header is separate from the API key.
Keep the OTP secret stable across API replicas. The SMS log stores a masked
destination and provider result. An accepted submission is not a carrier
delivery confirmation. Ambiguous submissions are not resent automatically.

## Configuration

Members can use `/sign-in-code` to sign in with a one-time code or `/forgot-password` to change a forgotten password. Both flows use Clerk directly. Enable email codes and phone codes for the corresponding identifiers in Clerk. Phone delivery depends on the [SMS allowlist](WHATSAPP.md#international-registration). A successful password reset requests sign-out on other devices. Keep `frontend/src/components/auth/passwordPolicy.js` aligned with the Clerk password minimum.

Never put private credentials in browser environment variables or tracked files. Configure separate service credentials and databases for each environment.

| Setting | Purpose |
|---|---|
| `RENDER_API_ORIGIN` | Vercel build setting for the Render web service's HTTPS origin, without `/api`. |
| `DATABASE_URL`, `DATABASE_SCHEMA` | Dedicated PostgreSQL connection URL and schema (default `oddsarena`). Initial setup creates the schema, tables and indexes. |
| `RUN_WORKER`, `RUN_SCHEDULER`, `ENABLE_RETENTION` | Local API consumer, standalone worker scheduling, operational expiry. See [worker setup](MIGRATION.md). |
| `PUBLIC_ORIGIN` | Trusted HTTPS application origin for Clerk relay and payment callbacks. No path. |
| `CORS_ORIGINS` | Comma-separated explicit browser origins including local development if used. Wildcards are ignored. |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_ISSUER` | Configure matching Clerk instance and expected issuer. Require MFA for staff in Clerk. |
| `ADMIN_ORIGIN` | Exact production admin origin, `https://truetips.co.ke`. Live admin tokens must originate there. |
| `ADMIN_ACCOUNTS` | Private server JSON mapping exactly two Clerk IDs to their authorized primary emails, e.g. `{"user_a":"a@example.com","user_b":"b@example.com"}`. Reserve the addresses in the matching Clerk environment and enable email codes as a first factor. Each sign-in requires email code verification. |
| `PREDICTION_ENC_KEY` | Existing Fernet key. Never replace without a tested re-encryption migration. |
| `BACKUP_KEY`, `BACKUP_DIR` | Separate Fernet key and private durable mount. Escrow both keys separately. |
| `PAYHERO_ACCOUNT_ID`, `PAYHERO_CHANNEL_ID` | PayHero account and active M-Pesa collection channel. These are distinct IDs. |
| `PAYHERO_LIPWA_HANDLE` | Optional public business handle from the verified Lipwa page. Enables hosted M-Pesa checkout. Omit for direct STK only. |
| `PAYHERO_MERCHANT` | Exact verified merchant name for separate manual payments when the status response omits a channel. Without it, manual transfer instructions stay hidden. |
| `PAYHERO_BASIC_TOKEN` or `PAYHERO_API_USERNAME` and `PAYHERO_API_PASSWORD` | Payment service authentication. Use a clean token or pair. |
| `CALLBACK_SECRET`, `WEBHOOK_CRON_SECRET` | Separate random webhook secrets. Redact callback paths at ingress, APM and access logs. |
| `FOOTYSTATS_API_KEY`, `EMERGENT_LLM_KEY` | Fixture feed and optional written summaries. |
| `ONFON_API_KEY`, `ONFON_CLIENT_ID`, `ONFON_ACCESS_KEY`, `ONFON_SENDER_ID` | [Onfon Media Bulk SMS](https://www.docs.onfonmedia.co.ke/rest/sms/) credentials and approved sender for the backend and receipt/reminder worker. |
| `RUN_SUBSCRIBER_SMS` | Defaults to 1 on a configured API or worker. Set to 0 to pause subscriber texts on that process. |
| `ONFON_OTP_SECRET` | Separate random secret of at least 32 characters on the API service. Enables passwordless member access only when the four Onfon settings are present. |
| `ONFON_COUNTRY_CODES` | Optional comma-separated calling codes approved for delivery, e.g. `254,256`. If omitted, all international numbers can be submitted. Confirm routes and charges with Onfon. |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WELCOME_TEMPLATE`, `WHATSAPP_LANGUAGE` | Optional Meta Cloud API sender. See [phone sign-up and the WhatsApp welcome](WHATSAPP.md) for settings and the template. |
| `REACT_APP_BACKEND_URL`, `REACT_APP_ADMIN_API_URL` | Direct API overrides for local development or standalone clients. Leave unset on Vercel. |
| `REACT_APP_ADMIN_SITE_URL` | Optional public site link for a standalone admin client. |

Configure Uvicorn's trusted proxy IPs explicitly. Keep the backend inaccessible directly behind the reverse proxy. Use HTTPS and disable or sanitize request logging for callback paths. Restrict the application database credential and review third-party browser scripts before handling customer data.

## Data and operations

* Startup awaits uniqueness indexes, default package seeding and the initial settled-outcome backfill. Check duplicate data on a restored copy before rollout. Never drop an existing unique index to bypass startup errors. Schedule initial backfill with enough time for historical records.
* PostgreSQL serializes renewals per user and package. Each subscription grant and its payment activation flag commit together. A unique payment identifier prevents duplicate grants. Check the dashboard for unfulfilled payments, review provider status and grant only after verification. Legacy orphans go to review. Do not automatically repay or submit another prompt after an ambiguous response.
* Direct M-Pesa prompts use the [PayHero STK API](https://docs.payhero.co.ke/docs/post-initiate-mpesa-stk-push-request). Set both `PUBLIC_ORIGIN` and `CALLBACK_SECRET` for callbacks and route `/api/pay/payhero/` to the API. Local checkout can poll without a callback. Schedule the reconcile job for closed browsers.
* [Lipwa checkout](https://docs.payhero.co.ke/docs/lipwa-link) opens in a new tab. Enter the M-Pesa receipt back in Odds Arena. The server checks the [transaction status](https://docs.payhero.co.ke/docs/get-transaction-status), order reference, amount, provider and receipt before granting access. Confirm the live account echoes the order ID as `external_reference` before rollout. Never use a browser redirect as proof of payment.
* Separate manual payment claims require the same verified phone, exact amount, verified M-Pesa reference, channel or merchant match and a timestamp within 24 hours. Validate these assumptions in an approved provider test account.
* The Render API enqueues jobs in PostgreSQL. Run the worker separately with durable storage. Runs have a 20-minute lease and 1100-second attempt timeout. Delivery is at least once. Monitor `/api/ready`, queued jobs, failed SMS deliveries and snapshot age. Alert routing is external.
* Operational tables have a `purge_at` column. API logs retain 30 days, webhook events and finished jobs retain 90 before eligibility. Run `python backend/retention.py` to count eligible rows. Its explicit `--apply-expiry` flag deletes them. Setting `ENABLE_RETENTION=1` on the worker also enables deletion during maintenance. Back up and approve retention first.
* Financial and entitlement timestamps remain ISO UTC strings for compatibility. Results use Nairobi calendar dates. ROI uses a one-unit stake per won/lost pick with recorded decimal odds above one. A gap breaks a win streak. No claim of predictive calibration is implied.

## Backup and recovery

Use encrypted storage on a separate failure domain and monitor backups. The worker streams compressed, authenticated JSON records from a repeatable-read transaction. It keeps seven local `.oa` snapshots. Use managed PostgreSQL backups for point-in-time recovery. Install `requirements-migration.txt` for legacy BSON snapshots.

1. Supply the snapshot key via the secret manager and run `python backend/recovery.py FILE` to validate every record without database access.
2. With approval, set `RESTORE_DATABASE_URL` to an isolated PostgreSQL staging instance and run `python backend/recovery.py FILE --restore-to-new-schema`. This creates a fresh schema, checks record counts and prints its name. Never direct recovery at production.
3. With outbound integrations and scheduling disabled, verify indexes, payment-to-subscription parity, role counts and decryption using the corresponding prediction key. Review failed or outstanding work separately. The restore does not switch live traffic.
4. Obtain explicit approval before any cutover, infrastructure change or live payment test.
