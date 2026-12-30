# OddsArena remediation

Baseline a39aa55. Source comparison against the audit found unchanged business logic. No live payment, infrastructure or production data operations. Evidence is local unless specified.

| Phase | Verified finding groups | State |
|---|---|---|
| P0 | C1–C5, package entitlements, identity and origin boundaries, incorrect grading, unsafe fixture cleanup, backups | Local checks passed, external verification pending |
| P1 | Probability, marketing, reporting, timestamps, durable scheduling, rate limits, audit | Local checks passed, see limits below |
| P2 | Public interactions, admin workflows, accessible states and responsive design | Local browser and API checks passed |
| P3 | Services, query caching, route splitting, dependencies, CI and documentation | Local gates passed, staging outstanding |

## P0 evidence

* C1/C2 — backend/fulfillment.py, payments.py, server.py. Subscription insert is the atomic grant. Payment id and renewal sequence uniqueness prevent duplicate or overlapping paid grants. Activation flag is a repairable projection. Snapshot plan terms at checkout. Legacy flagged orphans go to review to avoid silently resurrecting historical access.
* C3/C4 — payments.py and admin.py use server-side PayHero status, exact KES amount, order/phone binding, reference uniqueness, a 24-hour manual window and channel or configured merchant. Early callbacks remain retryable. Ambiguous provider timeouts require review if no reference can be recovered. Confirm response fields with approved provider staging before release.
* C5 — PayDialog.jsx and Pricing.jsx use per-account/plan checkout identity, serial polling, unmount cancellation and persistent confirmation. Browser storage must be available.
* core.py, clerk_auth.py, server.py and admin.py — start-aware access, trusted configured origins, isolated relay, required claims, restricted role changes and awaited index setup. Separate preview/live databases, trusted proxy configuration, Clerk MFA and redacted ingress logs remain deployment requirements.
* footystats.py — incomplete score or unreadable pick goes to manual review. recovery.py — authenticated streamed BSON, separate backup key, verified restore to new database only. Off-host archival, key escrow and point-in-time consistency remain operational requirements.
* tests/conftest.py, test_api.py, test_billing.py, test_safety.py, pytest.ini — removed process credential discovery and external fixtures. In-memory adapter only, network blocked. First five billing regressions failed before changes. 37 tests now pass, Ruff E4/E7/E9/F and mypy pass. Frontend production build passed with a Tailwind ambiguity warning. Initial gzip JS 363.48 kB. No live database, provider or deployment checks.
* components/PayDialog.test.jsx — both React regression tests passed with fake timers. Success survives profile refresh, duplicate submit is suppressed and close/reopen resumes the original order.

## P1 evidence

* reporting.py, footystats.py, admin.py, server.py, tests/test_reporting.py. Full Mongo grouping, 30 calendar days, priced pick denominator, streak gaps, scheduled visibility, correction audit and one decryption per staff row. Historical priced outcomes backfilled on first start. Automated threshold precedes rounding. Upcoming fixture times refresh, original published picks remain fixed. Missing results rotate through the queue.
* jobs.py, core.py, payments.py, server.py, sms.py, .emergent/crons.yml. Shared counters with expiring keys, queued leases and retry, separate backup and reconciliation triggers, failed SMS retry on receipt processing. Native dates for new TTL data. Existing operational dates need an explicit retention migration. Other timestamps remain ISO for compatibility. Worker recovery tested with simulated lease expiry. Production scheduler and real Mongo TTL timing untested.
* Home, About, Layout, Results, Predictions, Match, Pricing, admin Overview/System and public/index.html. Removed unsupported promotional figures and session replay, added report denominators and job status. 42 backend and two frontend tests passed plus Python lint, mypy and production build (362.98 kB initial JS).

## P2 evidence

* pages/Predictions, Results, Match, Jackpots, Account, Auth, Pricing, Blog and Home, components/Navbar, auth/ClerkAuthProvider, lib/api, lib/me, index.css. Search and league filters for the selected day, sport tabs, top picks, history, dates, persistent local favourites, real jackpot outcomes, keyboard dialogs, mobile rows, account notices and plan history. Removed the demo newsletter form because no mail service exists.
* admin/Shell, ui, admin.css, pages/Predictions, Payments, System, Users, backend/admin.py and server.py. Pagination, confirmation prompts, calendar filters, correction workflow and subscription timeline. tests/test_workflows.py covers API behavior. 45 backend and two React tests, Python lint, mypy and production build passed (363.78 kB JS). tests/browser.py passed public smoke checks at 390 and 1440 px in Chrome with intercepted empty API responses and sign-in disabled. No real Clerk, payment or private data involved.

## P3 implementation and follow-up checks

* Shared query factory in frontend/src/admin/lib/client.js with per-identity query keys, cancellation, short-lived public cache, independent clients and debounced staff search. lib/api.js, lib/me.js, admin/lib/api.js and admin/lib/session.jsx now use the same request strategy. Sensitive query data is discarded when no components observe it. App.js and admin/AdminApp.jsx split routes. index.js already provided the query client.
* backend/jobs.py, reporting.py, recovery.py, fulfillment.py and retention.py isolate high-risk workflows. admin.py groups revenue and signups, scopes 30-day accuracy and removes repeated field decryption. server.py awaits startup, creates operational indexes and exposes readiness. core.py refreshes contacts, throttles last-seen writes and serializes staff changes. Clients must still use distinct databases per environment.
* frontend/package.json, yarn.lock, eslint.config.js and backend/requirements*.txt separate pinned runtime and developer dependencies. Removed unused direct client libraries including SWR, dayjs and lodash. Retained the shared UI library and dependencies still imported there. The existing hosted AI adapter remains pinned separately and is unavailable in the local package index. Its transitive tree has not been validated.
* .github/workflows/checks.yml, README.md and frontend/src/admin/README.md document setup, isolated checks, storage, retention, restoration and staging gates. memory/PRD.md no longer displays the owner's email or bank details. Earlier Git history is unchanged. .gitignore excludes snapshots.
* tests/browser.py and frontend/tests/admin-browser.cjs + admin-view.jsx exercised navigation at 390 and 1440 px, including the mobile admin drawer and prediction sheet. The admin harness mounts real components with empty intercepted responses outside the production build. Clerk login, populated tables, real checkout and low-bandwidth conditions still require staging.
* Later hardening covers multiple checkout ids for one open order, recovered checkout from Account, admin staff-change serialization, origin rejection, environment mismatch, expiry conversion and failed provider review. Billing, auth and reporting tests use isolated local adapters.

## Deferred operations and residual findings

| Finding | Status and remaining evidence |
|---|---|
| Live provider compatibility, timeout without reference, manual account match | Staging required. Ambiguous payments stay under review. Legacy orphans require provider recheck and review of original package terms. |
| Real Mongo concurrency, migration and latency | In-memory regression coverage only. Test on a restored production-sized database before rollout. No legacy TTL conversion executed. |
| Backup durability and restore objectives | Local authenticated restore tested. Durable off-site storage, independent key custody and production-size restore drill pending. |
| Identity and operational security | Confirm Clerk issuer, MFA, cookies, trusted proxy chain, secret redaction and separate live/preview stores externally. No penetration test or CVE certification. |
| Statistical claims | Unsupported figures removed. Historical frequency and implied odds are estimates. Calibration and historical backtesting need representative data. Automated refresh preserves published selections. |
| Job operations | Queue retry and expired lease verified. Scheduled trigger registration, alert routing, SMS delivery and service-level objectives require deployment validation. |
| Product enhancements | Newsletter removed pending a consent-aware delivery service. Bulk editing/grading, advanced analytics, downloadable financial exports and full history beyond existing capped public lists remain follow-up work. Favourites are device-local. |
| Accessibility and visual QA | Programmatic keyboard and viewport checks are partial. Real device, screen reader and dense populated-state checks remain. |
| Developer tooling | No TypeScript migration. JS checked with ESLint, React tests and optimized compilation. CI workflow checked locally, not on a hosted runner. |

## Final local run

* Python 3.12 in an isolated virtual environment. pip check passed. pytest with two workers passed 49 tests. The run emitted 516 warnings, predominantly dependency deprecations from the Mongo test adapter. Ruff E4/E7/E9/F and mypy across 13 application modules passed.
* Node 22.24 and Yarn 1.22.22. Frozen offline installation with scripts disabled, ESLint, both Jest checkout tests and CI-mode production build passed. Main gzipped JS fell from 363.48 kB in P0 to 208.93 kB after splitting, a 42.5% reduction in that file. Additional route chunks load separately. No claim about measured page latency.
* Chrome public and component-harness checks passed at both widths after the final production build. git diff --check passed. No production operation, real transaction, real SMS or remote database access was performed.
