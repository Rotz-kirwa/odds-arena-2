# Odds Arena — PRD

## Original problem statement
"analyse those images shared , create me a ste callled oddsarena which predicts sport , majorly football,basketball, and jackpot , the , create me only te frontned part the ui/ux only as of now . use . they should be lloking exactly as the images shared will all those pages included . the shared image should be a lead of how te expectation of the ui/ux of the site should look"
Extra: "include all the pages that are there in the navigation bar of the shared images". Prices in KSh. AI-generated artwork.
Iteration 2: Real predictions data (daily auto update), M-Pesa payments for plans, Match detail page with form, H2H and AI reasoning.
Choices: keep sample data for fixtures (no provider yet), Daraja STK push (default), plan linked to phone number only, Claude Sonnet 4.6 (default).

## Architecture
- Frontend: React (CRA) + Tailwind + framer-motion + lenis + recharts; src/lib/api.js (useApi with mock fallback)
- Backend: FastAPI + MongoDB. server.py (matches, analysis, results, stats, cron), fixtures.py (sample fixture generator + settlement), payments.py (Daraja STK push, callback, access by phone)
- Cron: .emergent/crons.yml daily-refresh 05:00 Africa/Nairobi -> POST /api/cron/daily-refresh (bearer WEBHOOK_CRON_SECRET)
- AI reasoning: emergentintegrations, anthropic claude-sonnet-4-6, cached in `analyses`

## Implemented
- 2026-12-13: All UI pages (Home, Predictions, Jackpots, Results, Pricing, About, Blog, Login, Join), mobile nav
- 2026-12-13: Backend daily fixtures (SAMPLE generator, 14 days history + 5 days ahead, auto-settled results), live stats/ROI/trend, Match detail page (/match/:id) with form, H2H, AI reasoning; M-Pesa STK push flow (awaiting Daraja keys), phone-based plan access; callback tested with simulated payload

## Backlog
- P0: Daraja consumer key/secret/passkey (sandbox, then live shortcode); real fixtures/odds provider (API-Football)
- P1: Lock premium tips by phone access; real auth; Jackpots page from API
- P2: Blog article pages, search, notifications
