# Test, Live Smoke & Backtest Report

## 1. Automated Test Summary
- **Lint (`npm run lint`)**: Passed (0 warnings, 0 errors)
- **TypeScript (`npm run typecheck`)**: Passed (`tsc --noEmit`, strict mode)
- **Unit Tests (`npm run test:coverage`)**: **6 files, 27 tests passed**
  - Overall coverage (`src/lib/strategy/**`, `src/lib/paper/**`): **91.76% statements/lines, 81.34% branches, 100% functions**
  - `src/lib/paper`: **93.64% lines, 100% functions**
  - `src/lib/strategy`: **90.76% lines, 100% functions**
- **API Route Tests (`npm run test:api`)**: **1 file, 7 tests passed** (mocked `fetch` covering success, HTTP 451 fallback to Bybit + `/api/health`, 429/malformed JSON → 503, FX fallback to Frankfurter, RSS HTML sanitization, calendar & sentiment)
- **Playwright E2E (`npm run test:e2e`)**: **8/8 passed** (4 Desktop Chromium `1280×800` + 4 Mobile Pixel 7 `412×915`)
  - Dashboard 3 instrument cards + chart canvas + zero app console errors + PWA manifest/SW/icons
  - Enable alerts unlock + vibration spy
  - Replay mode bullish fixture → entry → TP → balance updates → persisted closed trade in `/trades`
  - Settings persistence across reload + offline banner detection
- **Production Build (`npm run build`)**: Passed (17/17 routes built cleanly)

---

## 2. Live Network Smoke Test (`npm run test:live`)
- `USD/INR`: **₹92.59** via `open.er-api.com` (`1236ms`)
- `BTCUSDT`: **1,440** 5m candles, latest price `60420.63`, source `Binance Vision` (`185ms`)
- `EURUSD`: **1,235** 5m candles, latest price `1.0859`, source `Yahoo Finance (EURUSD=X)` (`144ms`)
- `XAUUSD`: **704** 5m candles, latest price `3642`, source `Yahoo Finance (GC=F)`

---

## 3. Honest Real-Data Backtest Results (45d requested, 15m candles, ₹1,00,000 start, 1% risk, USD/INR ₹92.59)
No parameters were tuned to improve results. Every backtest shows `< 30` trades over the free 38–46 day 15m window, so the low-sample warning is displayed in the UI.

| Instrument | Source | Candles | Days Analyzed | Setups | Win Rate | Avg R | Expectancy (₹) | Profit Factor | Max DD | Net P&L (₹) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **BTC/USDT** | Binance Vision | 4,320 | 46 | 6 | 33.33% | -0.01R | -₹21.43 | 0.97 | 2.97% | -₹128.59 |
| **EUR/USD** | Yahoo (`EURUSD=X`) | 4,185 | 45 | 7 | 71.43% | +0.19R | +₹191.14 | 1.67 | 1.99% | +₹1,337.95 |
| **XAU/USD** | Yahoo (`GC=F`) | 3,295 | 38 | 9 | 44.44% | -0.12R | -₹128.52 | 0.77 | 3.59% | -₹1,156.71 |

*Observation*: Consistent with AMD session theory, Forex (`EUR/USD`) exhibited cleaner Asia-range sweeps and NY distribution over this 45-day sample than 24/7 Crypto (`BTC/USDT`).

---

## 4. Production Deployment Verification
- **Live URL**: `https://amd-paper-trader.vercel.app`
- **HTTP & Asset Checks**:
  - `/` → `HTTP 200`
  - `/manifest.webmanifest` → `HTTP 200` (`display: standalone`, 192/512 icons)
  - `/sw.js` → `HTTP 200`
  - `/api/health` → `HTTP 200` (`binance`, `yahoo`, `open-er-api`, `bybit`, `kraken`, `frankfurter` `OK`; `twelvedata` `UNCONFIGURED`)
  - `/api/candles?symbol=BTCUSDT&interval=5m` → `HTTP 200` (`Binance Vision`, 1,440 candles)
  - `/api/candles?symbol=EURUSD&interval=5m` → `HTTP 200` (`Yahoo Finance (EURUSD=X)`)
  - `/api/candles?symbol=XAUUSD&interval=5m` → `HTTP 200` (`Yahoo Finance (GC=F)`, 708 candles)
  - `/api/fx` → `HTTP 200` (`open.er-api.com`, `₹92.59`)
  - `/api/news?symbol=BTCUSDT` → `HTTP 200` (12 headlines)
  - `/api/calendar` → `HTTP 200` (107 events from ForexFactory)
  - `/api/sentiment` → `HTTP 200` (Fear & Greed Index = `12`)
- **Production Playwright E2E (`PLAYWRIGHT_BASE_URL=https://amd-paper-trader.vercel.app npm run test:e2e`)**: **8/8 passed** (4 desktop + 4 mobile in 18.5s)
- **Screenshots**: `docs/screenshots/desktop-dashboard.png`, `docs/screenshots/mobile-dashboard.png`
