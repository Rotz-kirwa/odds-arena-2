# Odds Arena — PRD

## Original problem statement
Iteration 1: "analyse those images shared, create me a site called oddsarena which predicts sport, majorly football, basketball and jackpot... create me only the frontend part the ui/ux only as of now... they should be looking exactly as the images shared with all those pages included."
Iteration 4 (current): upgrade to a production platform: admin dashboard (users, subscriptions, predictions, payments, content, results, analytics, settings, search/filters/charts/activity logs/roles); automated FootyStats football predictions (only >=70% statistically defensible probability, no fabricated stats, analysis + highlights, duplicate prevention, scheduling, caching, retries, monitoring); premium encryption & access control; manual basketball + jackpots; PayHero payments (STK, paybill/till/bank channels, callbacks, verification, renewals, history); configurable Free/Daily/Weekly/Monthly packages; production readiness (auth, RBAC, migrations, rate limits, validation, encryption, monitoring, notifications, background jobs, backups, audit logs).
Choices: bootstrap admin from ADMIN_EMAIL; members sign in with phone number.

## Architecture
- Backend FastAPI: server.py (public API, cron, migrations, backups), core.py (DB, roles admin/editor/member, Fernet seal/unseal, rate limiting, audit, notifications, settings), footystats.py (client with retries/caching/api_calls log, market engine, settlement), payments.py (PayHero STK, M-Pesa code verification, callback + status verification, activation/renewal), admin.py (all /api/admin routes), clerk_auth.py (Emergent Clerk).
- Auth: Clerk (email for admin, phone SMS for members). Role read from DB every request.
- Crons (.emergent/crons.yml): footystats-fetch every 4h, settle-results hourly, maintenance 03:00 (expiry reminders + backup to backend/backups, keeps 7).
- Frontend: React + Clerk; pages Home, Predictions, Match, Jackpots, Results, Pricing (PayDialog), Account, Admin (/admin/* tabs), Blog (posts from API), Sign-in/Sign-up.

## Implemented
- 2026-12-13: UI pages, mobile polish
- 2026-12-26: Full platform upgrade above. Verified: FootyStats engine on real FootyStats sample match (example key), premium lock (no pick/analysis in public responses), idempotent activation, admin auth 401s, phone sign-in, admin dashboard create prediction, admin unlocks premium.

## Pending / Backlog
- 2026-12-29: FootyStats verified live (6 real predictions, dedupe OK, premium locked). PayHero verified end-to-end with real KSh 1 STK to owner's phone: callback -> transaction-status verification -> subscription activated (test records removed). Channel details are kept in the payment provider account. Auth reads username/password or extracts Basic token from saved text. httpx logs silenced (key in URL).
- 2026-12-29: Win Streak badge on Results (/api/stats.streak = consecutive recent days where 70%+ picks won more than lost; shown at >=2). Africa's Talking SMS (backend/sms.py): receipt on activation, expiry reminder in maintenance cron; idempotent via sms_log.event_key; inactive until AT_USERNAME + AT_API_KEY (+ optional AT_SENDER_ID) are added. Removed fake "251 settled" fallback on Results.
- 2026-12-29: Standalone admin module at /app/frontend/src/admin (own Clerk provider, shell, styles, kit; mounted /admin outside public Layout; README explains moving to own project; cross-domain Clerk sign-in limitation). Predictions page auto-jumps to next day with tips (/api/predictions next_date). fetch_days_ahead set to 3. Today-empty cause: user's FootyStats chosen leagues (41) are mostly off-season in Dec; only Scotland plays — user must add in-season leagues in FootyStats dashboard.
- P1: Ask user to re-save PayHero secret as clean token (current saved values are pasted text containing the token).
- P1: Off-site backups (pod disk may be ephemeral in production); SMS/email notifications (in-app only now).
- P2: Jackpot result auto-summary, league filter on Predictions page.
