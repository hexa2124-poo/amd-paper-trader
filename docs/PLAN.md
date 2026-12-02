# AMD Paper Trader — Architecture & Execution Plan

## 1. Product Overview
**AMD Paper Trader** is a mobile-first, installable Progressive Web App (PWA) for daily educational paper trading using the **AMD (Accumulation → Manipulation → Distribution)** day-trading model across three daily market sessions: **Asia**, **London**, and **New York**.

- **Zero required API keys / Zero paid services**: All market data, FX rates, news, economic calendar, and crypto sentiment use free public endpoints with server-side caching, fallback providers, and graceful degradation.
- **Currency & Paper Account**: Virtual currency is **Coins**, where `1 Coin = ₹1 (INR)`. Starting balance is `100,000 Coins (₹1,00,000)` using exact decimal/integer minor-unit arithmetic (`decimal.js`) to eliminate floating-point drift. All non-INR P&L is converted to INR via live USD/INR (or cross-rate) with the exact FX rate recorded on every trade.
- **No fabricated data**: If an upstream source fails, the UI displays an explicit `Data unavailable / delayed` badge with provider health and timestamps; mock data exists strictly inside `tests/` and `fixtures/`.

## 2. Gate Execution Order
1. **Plan**: `docs/PLAN.md` and `docs/ASSUMPTIONS.md`.
2. **Scaffold**: `package.json`, `tsconfig.json`, `next.config.mjs`, `tailwind.config.ts`, `vercel.json`, `vitest.config.ts`, `playwright.config.ts`, `.env.example`, `config/`, `public/` (PWA manifest, service worker, generated 192/512 PNG icons), `src/` folders, `docs/STRATEGY.md`, `docs/DATA_SOURCES.md`, `docs/PHASE2_PUSH.md`.
3. **Core Logic (Strategy & Paper Engine first)**:
   - `src/lib/utils/`: `time.ts` (UTC/IST & IANA timezone session math), `money.ts` (`decimal.js` paisa-accurate math), `cache.ts` (in-memory TTL + request deduplication).
   - `src/lib/strategy/`: pure functions (`sessions.ts`, `atr.ts`, `asiaRange.ts`, `volumeProfile.ts`, `sweepDetector.ts`, `reclaim.ts`, `entryModes.ts`, `levels.ts`, `stateMachine.ts`, `index.ts`) with zero React/fetch dependencies.
   - `src/lib/paper/`: `sizing.ts`, `fills.ts`, `account.ts`, `stats.ts`, `store.ts` (IndexedDB via `idb` + JSON export/import).
   - `src/lib/backtest/`: `runner.ts`, `metrics.ts` running the exact same strategy & fill functions over historical candles.
4. **Data Providers & Next.js API Routes**:
   - `src/lib/data/`: `normalize.ts`, `providers/` (`binance.ts`, `bybit.ts`, `kraken.ts`, `yahoo.ts`, `twelvedata.ts`, `fx.ts`), `router.ts` (fallbacks, retries, 8s timeout, health status & latency tracking).
   - `src/app/api/*`: `candles`, `quote`, `fx`, `news`, `calendar`, `sentiment`, `health`, and Phase 2 `cron/scan` (behind feature flag). All query parameters validated with `zod`, sanitized RSS output, light in-memory rate limiting.
5. **UI, Charts & Notifications**:
   - Pages: `/` (Dashboard), `/trades`, `/market`, `/backtest`, `/replay`, `/settings`.
   - TradingView `lightweight-charts` candlestick chart with session boxes, Asia High/Low, POC/VAH/VAL, sweep & reclaim markers, Entry/SL/TP risk/reward zones, open-position P&L line, and WebSocket live crypto streaming (`wss://data-stream.binance.vision`) with exponential backoff + stale-data detection.
   - Notifications: Web Audio API tone synthesizer (`sound.ts`), Vibration API with feature detection (`vibrate.ts`), Service Worker `showNotification` (`push.ts`), Screen Wake Lock (`wakeLock.ts`), in-app toast & alert log drawer.
6. **Test & Verify**:
   - Unit tests (`vitest`) targeting >= 85% coverage on `src/lib/strategy` and `src/lib/paper`.
   - API route tests with mocked `fetch`.
   - Live network smoke test (`npm run test:live`) and real-data >= 30-day backtest report (`docs/TEST_REPORT.md`).
   - Playwright E2E tests (mobile + desktop viewports) and PWA / Lighthouse checks.
   - `npm run verify` (`lint + typecheck + test + test:api + build`) green.
7. **Deploy & Live Verification**:
   - Initialize git repo, commit in logical steps, deploy to Vercel production (`npx vercel --prod`), run Playwright smoke test against live URL, capture mobile & desktop screenshots in `docs/screenshots/`, and print Final Report.

## 3. Architecture Decisions
- **Framework**: Next.js 14 App Router (`next@14.2.x`) + React 18 for maximum stability with `lightweight-charts`, `playwright`, and Vercel Hobby deployment.
- **Pure Strategy Core**: `src/lib/strategy/` accepts normalized `Candle[]`, `StrategyConfig`, and `DailyAccountState`, returning deterministic `StrategyEvaluation` objects usable identically in live dashboard ticks, `/replay`, `/backtest`, `/api/cron/scan`, and Vitest unit tests.
- **Exact Financial Math**: `decimal.js` handles all price-to-INR conversions, risk-based quantity sizing, partial TP1 closes, spread/slippage deductions, and paisa-level rounding (`0.01` Coin = 1 paisa).
- **Safe Concurrency & Rate Limits**: API routes implement 8s `AbortController` timeouts, exponential backoff on transient failures, single-flight in-memory request deduplication, TTL caches, and per-IP sliding-window rate limits.

