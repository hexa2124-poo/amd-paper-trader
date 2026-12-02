# AMD Paper Trader

A mobile-first, installable Progressive Web App (PWA) for daily educational paper trading using the **AMD (Accumulation → Manipulation → Distribution)** session strategy across **Asia**, **London**, and **New York** sessions — powered 100% by free, zero-key public market data APIs.

> **Disclaimer**: Educational paper-trading tool. Not financial advice. Past performance and backtests do not guarantee future results.

## What It Does
- **Tracks 3 default markets side-by-side**: `BTC/USDT` (real-time via Binance Vision WS/REST with Bybit & Kraken fallbacks), `EUR/USD`, and `XAU/USD` Gold (`GC=F` / `XAUUSD=X`, ~15–20s delayed via Yahoo Finance). Watchlist customizable up to 6 instruments.
- **Automated AMD State Machine (`src/lib/strategy/`)**:
  - **A (Accumulation — Asia `00:00–07:00 UTC` / `05:30–12:30 IST`)**: Locks Asia High/Low, validates range height against ATR(14), and computes a 50-bin **Fixed Range Volume Profile** (`POC`, `VAH`, `VAL`).
  - **M (Manipulation — London `07:00–12:00 UTC` / `12:30–17:30 IST`)**: Detects Judas-swing liquidity sweeps beyond Asia High/Low followed by a reclaim close back inside the range.
  - **D (Distribution — NY Entry Window `12:30–16:00 UTC` / `18:00–21:30 IST`)**: Proposes Entry (`BOS` or `POC_RETEST`), Stop Loss (`POC`, `SWEEP_EXTREME`, or `ATR`), and Take Profit (`TP1` partial + breakeven, `TP2` at `3R` or `PDH/PDL`) with red/green Risk/Reward overlays on TradingView `lightweight-charts`.
- **Paisa-Accurate Paper Trading Engine (`src/lib/paper/`)**:
  - `1 Coin = ₹1 (INR)` starting at `₹1,00,000.00`, sized by risk % per trade converted at the live `USD/INR` FX rate (`open.er-api.com` / `frankfurter.dev`).
  - Simulates spread/slippage and conservative SL-first intra-candle fills. Persists locally in IndexedDB with CSV & JSON export.
- **Multi-Modal Alerts**: Synthesized Web Audio tones, Vibration API patterns, Service Worker notifications, Screen Wake Lock toggle, and in-app alert drawer.
- **Pages**: `/` (Dashboard), `/trades` (Open positions, history, equity curve, stats), `/market` (Session breakdown, sanitized RSS news, economic calendar, Fear & Greed), `/backtest` (Real-data historical runner), `/replay` (Step-by-step candle learning simulator), `/settings`.

## Screenshots
Screenshots captured from the live production deployment are saved in `docs/screenshots/`:
- `docs/screenshots/desktop-dashboard.png`
- `docs/screenshots/mobile-dashboard.png`

## Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000`. Zero API keys are needed.

### Available Scripts
- `npm run dev` — Start Next.js dev server
- `npm run build` / `npm run start` — Production build & start
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript strict check
- `npm run test` / `npm run test:coverage` — Vitest unit suite (91%+ coverage on strategy & paper engine)
- `npm run test:api` — Vitest API route tests with mocked `fetch`
- `npm run test:live` — Real-network API smoke test
- `npm run backtest` — Real-data >=30-day CLI backtest across BTC/EUR/Gold
- `npm run test:e2e` — Playwright desktop & mobile E2E suite
- `npm run verify` — Runs `lint`, `typecheck`, `test`, `test:api`, and `build`

## Environment Variables (All Optional)
See `.env.example`. The app works with **zero** environment variables.
- `TWELVE_DATA_API_KEY`: Optional free fallback for Forex/Gold.
- `NEXT_PUBLIC_ENABLE_PHASE2_PUSH` + VAPID/Upstash vars: Optional Phase 2 server push (see [docs/PHASE2_PUSH.md](docs/PHASE2_PUSH.md)).

## Strategy & Data Documentation
- [docs/STRATEGY.md](docs/STRATEGY.md) — Plain-language AMD walkthrough, thresholds, Volume Profile proxy explanation, DST handling
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) — Free APIs, limits, fallback chains, caching
- [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md) — All default decisions
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md) — Unit, API, live smoke, E2E, and honest backtest results

## Known Limitations
1. **Delayed Forex/Gold Data**: Yahoo Finance chart data is unofficial and ~15–20 seconds delayed. Crypto uses real-time Binance WebSocket (with Bybit/Kraken REST fallback).
2. **Volume Profile on Spot FX**: Spot FX has no centralized volume; tick/range activity proxy is used for Forex/Gold (noted in UI tooltip).
3. **Background Alerts**: Without Phase 2 Web Push enabled, alerts run in the browser/PWA and require the app/PWA to stay open (use **Keep screen awake** in Settings during NY window).
4. **iOS Vibration**: iOS Safari does not support the Web Vibration API; iOS falls back to sound + notification.

## Install as PWA & Enable Alerts on Mobile
- **Android (Chrome)**: Open the live URL → tap browser menu (`⋮`) → **Install app** / **Add to Home screen** → open the installed app → tap **Enable Alerts** in the header and grant Notification permission.
- **iPhone / iPad (Safari, iOS 16.4+)**: Open the live URL in Safari → tap **Share** (`↑`) → **Add to Home Screen** → launch from Home Screen → tap **Enable Alerts** and allow notifications (sound + banner active; vibration not exposed by iOS WebKit).
