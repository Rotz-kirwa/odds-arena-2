# Odds Arena — PRD

## Original problem statement
"analyse those images shared , create me a ste callled oddsarena which predicts sport , majorly football,basketball, and jackpot , the , create me only te frontned part the ui/ux only as of now . use . they should be lloking exactly as the images shared will all those pages included . the shared image should be a lead of how te expectation of the ui/ux of the site should look"
Extra: "include all the pages that are there in the navigation bar of the shared images". Prices in KSh. AI-generated artwork.

## Architecture
- Frontend only: React (CRA) + Tailwind + framer-motion + lenis + react-fast-marquee + recharts
- All data is MOCK in /app/frontend/src/data/mock.js; no backend calls
- Images generated and stored in /app/frontend/public/assets

## Pages (implemented 2026-12-13)
- Home: masked line-reveal hero, 3D tilt/parallax art, floating stat cards, sport cards, Today's Top Matches, editorial marquee, How it works, trust bar, CTA
- Predictions: sidebar filters, date tabs, sport tabs (football/basketball/jackpots), table with confidence rings, favourites, load more, right rail (AI accuracy, top leagues, top picks, premium)
- Jackpots: Mega (17) & Midweek (13) slips with 1/X/2 pick builder
- Results: stats, accuracy chart, filterable results table
- Pricing: Daily / All-Access toggle, 5 plan cards in KSh
- About Us, Blog (featured, categories, newsletter), Login, Join Now (demo only)
- Mobile: bottom nav + full-screen menu

## Backlog
- P0: Real auth, real prediction data API, payments (M-Pesa)
- P1: Match detail page, profile/coins page, notifications
- P2: Blog article pages, search
