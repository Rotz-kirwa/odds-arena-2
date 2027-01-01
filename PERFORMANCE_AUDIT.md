# Odds Arena performance audit

1 January 2027 · Local production builds · Public site, API, PostgreSQL and standalone admin

## Results at a glance

The median optimized mobile Lighthouse score was **95** across three runs, up from a baseline of 60. The mobile homepage transferred 43% fewer bytes in Lighthouse. A new browser can use the public Predictions link while React and the session check load. The API returned the six-match homepage preview in 822 compressed bytes, down from 31,844. Overall API p95 stayed near 28 ms.

These measurements describe the tested builds on this machine. The public domain returned HTTP 404 and PageSpeed Insights returned HTTP 429. Hosted release performance remains unverified.

### Lighthouse 12.8.2

The benchmark preceded a small saved-route correction for early reloads. The original mobile and desktop runs and the final desktop run were each measured once. The final mobile column gives per-metric medians. All used the same headless Chrome executable, an HTTP production-build proxy, fresh profiles, first-party assets and the standard simulated mobile or desktop preset. Third-party HTTPS requests were blocked in both builds. The analytics scripts, Clerk and remote logo servers could add work on a live deployment.

| Metric | Mobile before | Mobile after | Desktop before | Desktop after |
| --- | ---: | ---: | ---: | ---: |
| Performance score | 60 | 95 | 96 | 99 |
| First contentful paint, ms | 1,387 | 1,068 | 394 | 298 |
| Largest contentful paint, ms | 5,504 | 2,262 | 1,339 | 971 |
| Total blocking time, ms | 771 | 214 | 34 | 20 |
| Cumulative layout shift | 0.0011 | 0.0011 | 0 | 0.00001 |
| Speed Index, ms | 3,141 | 2,073 | 1,088 | 580 |
| Transfer, bytes | 862,266 | 490,754 | 862,266 | 497,260 |
| Simulated first byte, ms | 457 | 456 | 124 | 126 |

Final mobile runs in order were 96 points at 2.26 s LCP, 89 points at 2.27 s LCP, 95 points at 2.11 s LCP. The targets were 90 points, LCP below 2.5 s, CLS below 0.1 and TTFB below 800 ms. All three mobile LCPs met the target. One mobile run fell a point short of 90 with about 390 ms of main-thread blocking. The main JS entry fell from 266.76 to 219.65 kB gzip. The original page also fetched a separate home chunk.

### Chrome DevTools and Web Vitals

An independent mobile trace used a 390 × 835 viewport, fourfold CPU throttling, 100 ms latency, 200,000 B/s download and 95,000 B/s upload. The service worker was disabled to isolate browser caching. Transfer totals below exclude the HTML document. A repeat visit used the same profile. DevTools used applied throttling while Lighthouse used a simulation, so their absolute numbers differ.

| Measurement | Cold before | Cold after | Repeat before | Repeat after |
| --- | ---: | ---: | ---: | ---: |
| Hero content in DOM, ms | 2,704 | 599 | 926 | 193 |
| Interactive React hero in DOM, ms | 2,704 | 2,685 | 926 | 596 |
| LCP, ms | 5,000 | 804 | 2,780 | 832 |
| HTML first byte, ms | 103 | 103 | 103 | 102 |
| Longest recorded input event, ms | 184 | 184 | 128 | 136 |
| Resource transfer, bytes | 841,583 | 432,029 | 37,340 | 5,545 |

The optimized cold trace started the session check at 171 ms and the hero image at 168 ms. The browser recorded 4 app API requests on first load and 4 on repeat, compared with five previously. The remaining requests cover configuration, announcements, provider summaries and the football preview.

The separate web-vitals 6.2.3 test measured taps on the mobile menu and Predictions. Lab INP was 160 ms cold and 128 / 168 ms on repeats before, then **168 ms cold and 136 / 160 ms on repeats**. The target is under 200 ms. The median of the three scripted samples stayed at 160 ms. They cannot establish field INP. Cold CLS across that navigation changed from 0.1740 to 0.00248, including the transition to the fixture list. The homepage-only Lighthouse CLS is reported separately.

## Root causes and changes

**Startup path.** The browser previously parsed a third-party script, requested remote styles and fonts, loaded the React bundle, waited for authentication settings, then requested the lazy home route. The hero image only started downloading after that sequence. The headline and actions also had timed entrance effects. On the throttled cold trace the session request started at 2,081 ms, the hero JPEG at 2,496 ms and the home API reads around 2,720 ms. The local HTML response arrived at 103 ms. Most of the wait was in the browser.

The production HTML now includes a static rendering of the shared headline, artwork, targets and public links. The template activates only on Home and respects saved preview routes. It clears a stale navigation bookmark immediately on a direct visit to Home. This fixes a return to Sign up when reloading before React starts. React replaces it with the interactive page. The browser can follow the Predictions link before the main bundle arrives. A same-origin session check, responsive hero preload and local display font start early. The template starts React after the first rendering opportunity on visible top-level home visits. Other routes skip that handoff. Authentication and account-specific links wait for session resolution. The sign-in page, payment flow, desktop scroll library and charts load separately. Navigation keeps its surrounding layout during route changes. Pointer and keyboard intent can warm the Predictions code without requesting paid data.

**Artwork and layout.** Responsive WebP variants reduce the hero from roughly 107 kB to 27 or 61 kB. The three card files together fell from about 367 kB to 71 kB. The original artwork remains available. The site serves licensed local Archivo and Figtree variable fonts. Below-fold images have lower priority. Mobile avoids the desktop record-card request. The initial headline and controls are visible without a reveal delay. The mobile menu uses one CSS animation for its links. Chrome traced a later layout shift to the footer and trust bar moving while the prediction list loaded. The loading state now reserves space for incoming rows.

**Football.** The home screen previously downloaded 61 fixtures to show six. Its new query returns up to six, ordered by Nairobi day, one per league first, then kickoff. The two-day lookahead and complete calendar remain available on Predictions. The standard list reuses rows to compute the selected sport count and preserves existing filtering and pagination behavior. Guest prediction list queries exclude the encrypted field in PostgreSQL. Every response still passes through the access-controlled view. FootyStats uses one HTTP client per import or settlement job with a five-second connection timeout. Existing fixture metadata is read by page so unchanged, settled or staff-edited records can skip unnecessary sealing and writes. The per-team, league and fixture caches remain in place.

**Basketball and jackpots.** The scoreboard importer looks up existing fixtures by kickoff in one batch under its transaction lock and matches team pairs in memory. Jackpot provider cards use a single metadata and game-count query, without retrieving encrypted picks. Open rounds take precedence over scheduled previews. Full tickets retain the existing publication windows and access checks. The jackpot list remains capped at 20 open tickets. Results keep server-side pagination with a 200-row maximum. The full football calendar still loads the selected range for client-side search, sorting and league filters. Large calendar growth warrants a coordinated server filter and pagination change.

**News and AI.** Same-day stale news can be served immediately while the existing refresh lease coordinates a background update. Empty caches and day rollover still wait for feeds. The archive and retry behavior are preserved. Match and ticket AI remain opt-in, access-checked and keyed by prompt fingerprint. Generation has a 30-second timeout and a statistical fallback. Opening Home launches no LLM call.

**Accounts and payments.** Session checks and protected reads remain server-authoritative. Shared public queries skip token acquisition. Identity-specific query keys are kept separate. No shared cache stores user profiles, subscription decisions, payment records, predictions or ticket responses. The client loads the payment dialog only when a plan has been selected. Payment status verification, receipt matching, idempotent fulfillment and callback handling remain in place. The small payment typing changes make the existing validation conditions explicit. No money, OTP or messaging provider was used for a test transaction.

**Admin.** The overview groups four per-sport counts into one SQL statement and three payment-status counts into one. PostgreSQL counts distinct active subscribers. User lists request grant packages only when a user is opened. The standalone Overview route fell from 148.00 kB gzip to 38.76 kB, with a separate 109.53 kB chart chunk loaded when its data is ready. The dashboard can display KPIs while charts load. The total code for an opened chart is similar.

## API and load measurements

Local FastAPI with PostgreSQL, HTTP keep-alive, one warm-up then the median of seven anonymous GETs per route. Body sizes are observed HTTP payload bytes, excluding headers. News refreshed during the audit. Its final uncompressed body was 89,135 bytes. The homepage rows use the old full request for the baseline and the new preview for the final measurement.

| Route | Before ms | After ms | Before bytes | After bytes |
| --- | ---: | ---: | ---: | ---: |
| Homepage football | 11.13 | 6.81 | 31,844 | 822 |
| Upcoming football | 10.85 | 11.67 | 31,844 | 4,320 |
| Basketball | 6.50 | 7.77 | 2,920 | 771 |
| Jackpot summary | 6.63 | 5.25 | 634 | 634 |
| Jackpots | 4.47 | 6.78 | 3,332 | 862 |
| Results | 4.99 | 6.46 | 568 | 568 |
| Stats | 4.16 | 3.54 | 175 | 175 |
| Packages | 3.34 | 4.91 | 1,969 | 768 |
| News | 7.82 | 10.78 | 88,023 | 24,252 |
| Session configuration | 3.47 | 4.02 | 185 | 185 |

Eight concurrent visitors each read ten routes with 80–140 ms between reads. All 80 requests succeeded in each run. Before and after, median latency was 8.88 and 9.12 ms, p95 was 28.46 and 28.43 ms, maximum was 37.48 and 39.97 ms, and elapsed time was 1.51 and 1.54 seconds. Several local medians rose by 0.55–2.96 ms. Compression adds CPU work and the samples are small. These data establish a transfer-size improvement and effectively flat p95. They do not establish higher throughput or hosted capacity.

## PostgreSQL

PostgreSQL 16.16 had 189 predictions and three jackpots in the measured local data. Tables use JSONB bodies, generated primary keys, and expression indexes. The asyncpg pool opens zero to four connections per process with a 12-second acquisition timeout. Local PostgreSQL allows 100 connections. Production capacity must include every web replica and worker, migrations, and other clients. A single connection is reused inside a transaction. Concurrent work should use separate connections and keep provider I/O outside write locks.

- Read-only `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` showed a 0.809 ms sequential scan and sort returning 61 rows on the original home query. The new ranking query scanned the same 61 qualifying records and returned six in 1.520 ms. Its top-N sort used 32 kB. The extra database work reduces application decoding, transfer and supporting queries. Stats and the fixture lookup used indexes at 0.044 and 0.039 ms. The three-ticket table used a small sequential scan.
- A temporary 20,000-row table reproduced the prediction expression indexes. Adding a candidate index on sport, status, result and kickoff left the planner using the existing index. The 114-row upcoming sample took 0.424 ms before and 0.448 ms after, with the same 19 local hits and five reads. The temporary table dropped on commit.
- No permanent index, schema, data migration or pool-limit change was required. Review production plans with the actual league and history distribution before increasing connection limits or adding write overhead.

## Caching, hosting and operational limits

- Vercel gets a one-year immutable policy for hashed static files, a one-day policy with an hour of stale revalidation for artwork, and revalidation for the manifest, service worker and index. Existing Render rewrites remain. The service worker still stores only the offline document and three branding files. It bypasses API requests.
- The API sets short public TTLs on successful anonymous reads of stats, announcements and packages (15 seconds), posts and news (30 seconds). Authorization, cookie and Set-Cookie responses bypass that policy. Other app responses use private no-store, with Clerk relay headers left to the relay. A day-aware, locked in-process stats snapshot lasts ten seconds. The UI reuses a small allowlist of public query data for 30 seconds. Edits to these public resources may take a short time to appear. Gzip targets selected reads of at least 1,024 bytes at level four.
- The Render blueprint specifies the free API service, manual deployment, a readiness check and `RUN_WORKER=0`. A sleeping process, a cold database connection, external feeds, OTP, payment and Clerk calls can still affect the first dynamic response. The static homepage remains useful while these services start. Confirm the separate worker or scheduling arrangement for recurring jobs before launch.
- No Redis instance, paid tier, extra replica or new runtime service was provisioned. There is no new infrastructure charge from these changes. No public deployment, DNS change, payment, or Git push was made. Existing environment settings and credentials remain outside the report.
- The public domain returned HTTP 404 during the check. Google's PageSpeed Insights API returned HTTP 429 (quota exhausted). The tested build is local. No public PageSpeed score, real-user p75, edge hit rate, Render wake-up latency or production concurrency figure is available. Once a release is authorized, deploy the API before the frontend, confirm the domain serves the intended build, then verify anonymous and signed-in cache headers, real third-party scripts, hot and cold starts, and field Web Vitals. A slow-API test should also cover active accounts and paid provider callbacks in a provider sandbox.

## Reproduction and checks

The baseline used a production build of the supplied working tree, including the existing uncommitted page edits. The comparison used a separate output directory for each build. Both were served from loopback with SPA fallback, gzip, immutable hashed assets and a same-origin proxy to FastAPI. The measurements are single-machine laboratory observations. Site-wide specifications such as p75 INP need real user traffic.

- Both production builds completed. ESLint passed and all 27 frontend unit tests passed. Ruff and mypy passed for the backend. All 154 backend tests passed using isolated PostgreSQL, with three warnings. Added coverage for guest and paid preview ordering, limits, cache exclusions, gzip and background news refresh.
- Browser checks exercised the early home links with the bundle paused, a slow account-config response, public navigation, preview reload, international phone entry, verification and session recovery, direct checkout, dashboard, jackpot operations, results, news, installation, offline cache isolation, interrupted downloads and recovery. Public and admin component checks ran at 390 and 1,440 pixels. Browser flow tests used local fixtures. Timing runs used the real local read endpoints. Real Clerk logins, live SMS delivery, card availability and live settlement are outside these tests.
- To repeat, build with `cd frontend && GENERATE_SOURCEMAP=false npm run build`. Serve the production directory on loopback with SPA fallback, gzip and a proxy for `/api`. Run `CHROME_BIN=/usr/bin/google-chrome python tests/performance.py --port 3572` from the repository root with Playwright installed and the port adjusted to the local proxy. This records Chrome resource timings, Web Performance API metrics, the longest observed interaction and API route counts, with no response bodies. For the Lighthouse comparison use the performance category, a fresh profile, `--blocked-url-patterns='https://*'` and the default mobile preset or `--preset=desktop`. The HTTPS block is only for an HTTP loopback origin. Do not use it to evaluate a public site.
- Chrome recorded repeat-visit requests restarting during a session transition in an intermediate build. Shared queries now stay in flight while the session provider mounts. Identity-dependent reads wait for the initial configuration and active account lookup. In the final cold and repeat waterfalls the four mobile home API paths each appeared once. There can still be deliberate retries on upstream failures and revalidation when an identity changes or an existing query expires.
- The public app uses React with CRA and CRACO. Static generation is confined to the public home content. A Next.js migration, a new data store or wholesale dependency replacement would introduce unrelated deployment and compatibility changes. The largest remaining frontend cost is the main bundle, including React, routing, Clerk and animation support. The 219.65 kB gzip entry still takes appreciable CPU on constrained hardware. The new flow exposes useful links earlier while retaining the existing application. In seven Home → Predictions → Home cycles, Chrome recorded 986–987 DOM nodes and 248–250 listeners after collection. The JS heap grew from 5.78 to 6.97 MiB, with 0.08 MiB growth over the last two cycles. This short run showed stable node and listener counts and cannot rule out a longer-term leak. Clerk reported a script load failure as expected with external requests blocked. There was no long-duration heap or production soak test. The desktop scroll effect cleans up pending imports and instances on unmount.

## File map

| Area | Files |
| --- | --- |
| Entry and static generation | `frontend/craco.config.js`, `frontend/public/index.html`, `frontend/src/App.js`, `frontend/src/homePreview.jsx`, `frontend/src/components/HeroContent.jsx` |
| Page and navigation | Under `frontend/src`, `pages/Home.jsx`, `pages/Predictions.jsx`, `components/{Layout,BottomNav,Navbar,JackpotProviders,Checkout}.jsx`, `lib/{navigation,routes}.js`, `index.css`, `data/mock.js` |
| Browser data and identity | Under `frontend/src`, `admin/lib/client.js`, `lib/me.js`, `components/auth/ClerkAuthProvider.jsx` |
| Artwork and typography | `frontend/public/assets/hero*.webp`, `frontend/public/assets/card-*-480.webp`, `frontend/src/fonts/*.woff2`, `frontend/public/licenses/*-LICENSE.txt` |
| Admin | `Overview.jsx`, `Trends.jsx`, `Users.jsx` under both `admin/src/pages` in the separate repository and `frontend/src/admin/pages` in the component harness |
| API and data | Under `backend`, `server.py`, `admin.py`, `database.py`, `footystats.py`, `scoreboard.py`, `blog_news.py`, plus typing and validation cleanup in `reporting.py`, `basketball_ticket.py`, `football_espn.py` and `payments.py` |
| Deployment and verification | `vercel.mjs`, `backend/tests/test_api.py`, `backend/tests/test_prediction_feeds.py`, `backend/tests/test_blog_news.py`, `tests/browser.py`, `tests/performance.py` |
