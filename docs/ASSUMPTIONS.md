# Assumptions & Design Defaults

All ambiguous specifications have been resolved with the sensible defaults below. Every strategy and trading threshold is configurable in `config/strategy.ts` and editable in `/settings`.

## 1. Project Root & Naming
- The workspace directory (`d:\N Webaap`) serves directly as the `amd-paper-trader` project root (`"name": "amd-paper-trader"` in `package.json`).

## 2. "3 Markets / 3 Sessions" Interpretation
- The three levels/phases of the AMD model correspond to the **3 daily trading sessions** (Asia, London, New York).
- Alongside the 3 sessions, the default watchlist tracks **3 instruments side-by-side**:
  1. `BTCUSDT` (BTC/USDT — Crypto, 24/7 real-time via Binance WS/REST, fallback Bybit/Kraken)
  2. `EURUSD` (EUR/USD — Forex, Yahoo `EURUSD=X`, ~15–20s delayed)
  3. `XAUUSD` (XAU/USD — Gold, Yahoo `GC=F` primary / `XAUUSD=X` fallback, ~15–20s delayed)
- Users can customize the watchlist in `/settings` up to **6 instruments** maximum to stay within free API rate limits.

## 3. Session Windows & DST Handling
- **Default session boundaries (UTC)** and **IST (UTC+05:30, no DST)** display equivalents:
  - **Asia (Accumulation)**: `00:00–07:00 UTC` (`05:30–12:30 IST`)
  - **London (Manipulation)**: `07:00–12:00 UTC` (`12:30–17:30 IST`)
  - **New York (Distribution)**: `12:00–20:00 UTC` (`17:30–01:30 IST` next calendar day)
  - **NY Entry Window**: `12:30–16:00 UTC` (`18:00–21:30 IST`)
- **Timezone-aware & DST mode**: `config/strategy.ts` supports both fixed UTC session definitions (default, matching standard institutional FX/crypto killzone references) and optional IANA local-market session mapping (`Asia/Tokyo`, `Europe/London`, `America/New_York`) via `Intl.DateTimeFormat`. In fixed-UTC mode, IST is always UTC+5:30; when IANA DST-aware mode is enabled in Settings, London and NY boundaries shift by 1 hour during UK BST / US EDT while Asia (Tokyo has no DST) stays fixed.

## 4. Strategy Thresholds & Defaults (`config/strategy.ts`)
Because the reference AMD video is visual without hardcoded numeric parameters, the following sensible defaults are used and exposed in `/settings`:
- **Base evaluation timeframe**: `5m` candles (user can view `1m`, `5m`, `15m`, `1h` on chart; strategy engine evaluates on `5m` by default for intraday precision and ~5–60 day free historical coverage).
- **ATR period**: `14` candles (`ATR(14)` using Wilder's RMA on 5m candles).
- **Asia Range Validity**:
  - `minRangeATR = 1.5` (range height must be at least 1.5 × ATR(14) to avoid dead/illiquid chop)
  - `maxRangeATR = 18.0` (range height must be at most 18 × ATR(14) to avoid already-expanded news days)
  - Minimum candles in Asia session required: `12` (1 hour of 5m data)
- **Volume Profile (Asia Fixed Range)**:
  - `volumeProfileBins = 50` price buckets spanning `[asiaLow, asiaHigh]`.
  - Each candle's volume is distributed uniformly across the price bins overlapped by `[candle.low, candle.high]` (if `high === low`, 100% goes to the containing bin).
  - **POC**: midpoint price of the bin with maximum volume.
  - **Value Area (70%)**: standard Market Profile expansion outward from the POC bin, adding whichever adjacent bin (above or below) has greater volume until cumulative volume >= `70%` of total Asia volume (`VAH` = top of highest included bin, `VAL` = bottom of lowest included bin).
  - **Volume Proxy**: Crypto uses true traded base volume; Forex & Gold use provider tick/proxy volume (explicitly noted in UI tooltip and `docs/STRATEGY.md`). If all candles report `0` volume (common on some FX feeds), candle range (`high - low`) + 1 tick is used as a range-based activity proxy with a clear indicator.
- **London Manipulation (Sweep) Detection**:
  - `minSweepPct = 0.05` (5% of Asia range height) OR `minSweepATR = 0.2` × ATR(14), whichever is greater, measured by wick (`low < asiaLow - threshold` for bullish sweep; `high > asiaHigh + threshold` for bearish sweep).
  - If London sweeps **both** sides before NY without reclaiming cleanly, the later/deeper sweep side is tracked unless both sides exceed `maxSweepATR = 4.0` (choppy expansion → invalidated).
- **Reclaim Confirmation**:
  - Bullish reclaim: after a London sweep below `asiaLow`, a candle closes strictly above `asiaLow` (inside `[asiaLow, asiaHigh]`, or above `asiaLow` without invalidating above `asiaHigh` before NY).
  - Bearish reclaim: after a London sweep above `asiaHigh`, a candle closes strictly below `asiaHigh`.
  - Reclaim can occur during London or early NY before the entry window closes.
- **Entry Modes (`entryMode`)**:
  - `"BOS"` (default): Break of Structure — first candle inside the NY entry window (`12:30–16:00 UTC`) after reclaim that closes above the highest high of the pullback/sweep-reclaim swing (specifically, the last swing lower-high before reclaim for longs; mirror last higher-low for shorts), with fallback to closing beyond the reclaim candle's high/low if no prior internal swing exists.
  - `"POC_RETEST"`: Price pulls back to touch or cross the Asia `POC` (within `0.15 × ATR(14)` tolerance) inside the NY entry window and closes in the trade direction (`close > open` for long, `close < open` for short).
- **Stop Loss Modes (`slMode`)**:
  - `"POC"` (default, "nearer of POC with ATR buffer or sweep extreme"): Computes `pocStop = POC - 0.5 * ATR` (long) and `sweepStop = sweepLow - 0.25 * ATR` (long), then selects the valid SL that is strictly on the protective side of Entry and **nearer** to Entry (tighter valid risk, matching the video's tight red risk box near POC while remaining safe if Entry is below POC). Mirror for shorts.
  - `"SWEEP_EXTREME"`: `sweepLow - 0.25 * ATR` (long) / `sweepHigh + 0.25 * ATR` (short).
  - `"ATR"`: `entry - 1.5 * ATR` (long) / `entry + 1.5 * ATR` (short).
  - **Invariant**: `assert` in `levels.ts` guarantees `SL < Entry` for longs and `SL > Entry` for shorts; if no valid SL exists, the setup is skipped/invalidated.
- **Take Profit Modes & Partial Exit**:
  - `TP1`: Opposite boundary of the Asia range (`asiaHigh` for longs, `asiaLow` for shorts), provided it offers positive reward (`TP1 > Entry` for longs). If Entry is already beyond `asiaHigh`, `TP1 = Entry + 1.5 * risk`.
  - `TP2` (`tp2Mode`): `"RR"` (default `rrTarget = 3.0` × risk) or `"PDH_PDL"` (Previous Day High / Previous Day Low if further than `minRR * risk`, else `rrTarget * risk`).
  - **Partial TP1 + Breakeven**: Enabled by default (`partialTp1 = true`, `tp1ClosePct = 0.5`, `moveSlToBeOnTp1 = true`). Closing 50% at TP1 locks in profit and moves SL on the remaining 50% to Entry (adjusted for entry slippage).
- **Risk & Quality Filters**:
  - `minRR = 2.0` (measured against the primary target: `TP2` when `partialTp1` is enabled or `TP1` if single-target mode, ensuring at least `2.0R` potential; specifically `rrToTp2 >= minRR` and if `partialTp1` is disabled, `rrToTp1 >= minRR`). Wait: to keep the filter strict and honest, we evaluate `effectiveRR` (weighted average RR if partial TP1 is on, or TP2 RR) — actually, let's check both clearly: default `effectiveRR >= minRR` (with `TP1` at Asia High/Low and `TP2` at `3R`, a 50/50 split gives `(rrTp1 + 3.0) / 2`; to ensure strict compliance with the video's large reward zone, if `TP1` is close to entry we check `tp2RR >= minRR` AND `tp1RR >= 1.0`, or if `partialTp1 = false` then `tpTargetRR >= minRR`). We will document this exact formula in `docs/STRATEGY.md`.
  - `maxTradesPerInstrumentPerDay = 1`
  - `maxDailyLossPct = 3.0` (3% of day-start balance; blocks new proposals for the rest of the UTC day once reached).

## 5. Paper Trading, FX, Spread & Slippage
- **Starting Balance**: `100,000.00 Coins` (`₹1,00,000.00`).
- **Default Risk per Trade**: `1.0%` of current balance.
- **Instrument Quote → INR Conversion**:
  - All 3 default instruments (`BTCUSDT`, `EURUSD`, `XAUUSD`) are quoted in USD/USDT (1 USDT assumed ≈ 1 USD for paper FX conversion, or fetched if needed; we use live `USD/INR` from `open.er-api.com` / `frankfurter.dev` / Yahoo `INR=X`).
  - `Quantity = riskCoins / (slDistanceUSD * usdInrRate)`.
  - Minimum notional / precision: crypto up to 6 decimals, forex/gold up to 4 decimals (lots/units displayed clearly).
- **Spread & Slippage Defaults**:
  - Configurable in `/settings`:
    - `BTCUSDT`: `0.02%` half-spread/slippage per side (`2 bps`)
    - `EURUSD`: `0.01%` (`1 bp`, ~1 pip)
    - `XAUUSD`: `0.02%` (`2 bps`, ~$0.50)
  - Entry fills worse by `slippagePct`; exit fills worse by `slippagePct` (except SL already incorporates worst-case fill, or slippage applies consistently to simulated execution).
- **Conservative Intra-Candle Fill Rule**:
  - When evaluating a candle where both `SL` and `TP1/TP2` fall within `[candle.low, candle.high]`, **SL is assumed hit first** (`conservativeSlFirst = true` in Settings).

## 6. Backtest Data Horizon
- **Binance (`BTCUSDT`)**: Supports paginating 5m or 15m klines backward up to 30–60+ days cleanly with zero API key.
- **Yahoo Finance (`EURUSD=X`, `GC=F`)**: Free chart API supports `interval=5m` up to `60d` (`range=60d` works for `5m` and `15m` on Yahoo v8 chart, or `15m` up to `60d`). Our backtest runner uses `15m` (or `5m` when available up to 60d) for at least **30–45 days** of real historical candles.
- If a backtest has `< 30` closed setups over the fetched range, the UI prominently displays a low-sample-size warning.

## 7. Security & Phase 2 Scope
- All Phase 2 true background Web Push code (`/api/cron/scan`) is gated behind `NEXT_PUBLIC_ENABLE_PHASE2_PUSH=true` and documented in `docs/PHASE2_PUSH.md`, keeping the default MVP 100% key-free and zero-DB.

