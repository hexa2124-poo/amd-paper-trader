# AMD (Accumulation → Manipulation → Distribution) Strategy Guide

## 1. Plain-Language Overview
The AMD day-trading model structures each 24-hour trading day into three distinct behavioral phases aligned with the three major global trading sessions:

1. **A — Accumulation (Asia Session: 00:00–07:00 UTC | 05:30–12:30 IST)**
   - Liquidity is typically lower and price consolidates in a sideways range.
   - We mark **Asia High**, **Asia Low**, and compute a **Fixed Range Volume Profile** (50 price bins) over the Asia candles to identify:
     - **POC (Point of Control)**: the price level with the highest traded/tick volume.
     - **VAH / VAL (Value Area High / Low)**: the price zone containing 70% of Asia session volume around the POC.

2. **M — Manipulation (London Session: 07:00–12:00 UTC | 12:30–17:30 IST)**
   - Often called a **"Judas Swing"**, price makes a false breakout beyond one boundary of the Asia range to trigger stop-losses and sweep resting liquidity, then snaps back inside.
   - **Bullish day**: London sweeps below **Asia Low**, then a candle closes back inside/above `asiaLow` (**Reclaim**).
   - **Bearish day**: London sweeps above **Asia High**, then a candle closes back inside/below `asiaHigh` (**Reclaim**).
   - If price breaks out and *never* reclaims inside the Asia range, it is treated as a real breakout and **no AMD trade** is proposed.

3. **D — Distribution (New York Session: 12:00–20:00 UTC | 17:30–01:30 IST)**
   - Inside the **NY Entry Window (12:30–16:00 UTC | 18:00–21:30 IST)**, once Manipulation and Reclaim are confirmed, price tends to expand toward the opposite side of the Asia range and beyond.
   - The strategy waits for a clean entry trigger, sizes the position using exact risk % in Coins/INR, and sets a tight protective Stop Loss near the POC or sweep extreme with a large Take Profit zone.

---

## 2. State Machine
Each instrument progresses independently each UTC trading day:

```
WAITING_ASIA
  → ASIA_RANGE_LOCKED
  → LONDON_SWEEP_DETECTED
  → RECLAIM_CONFIRMED
  → ENTRY_WINDOW
  → IN_TRADE
  → CLOSED | INVALIDATED
```

- **INVALIDATED** occurs if:
  - Asia has fewer than `minAsiaCandles` (default `12` on 5m).
  - Asia range height (`asiaHigh - asiaLow`) fails the ATR(14) bounds (`minRangeATR = 1.5` to `maxRangeATR = 18.0`).
  - Both sides of Asia are violently swept beyond `maxSweepATR` (`4.0 × ATR`), indicating erratic expansion.
  - The NY entry window ends without a valid entry signal.
  - Daily loss limit (`3%`) or max trades per instrument per day (`1`) is already reached.

---

## 3. Exact Rules & Default Thresholds (`config/strategy.ts`)

| Rule | Default | Description |
|---|---|---|
| `atrPeriod` | `14` | Wilder's RMA ATR computed across available 5m candles |
| `minRangeATR` / `maxRangeATR` | `1.5` / `18.0` | Valid Asia range height bounds relative to ATR(14) |
| `volumeProfileBins` | `50` | Number of uniform price bins between Asia Low and Asia High |
| `valueAreaPct` | `0.70` | 70% Value Area expansion outward from POC bin |
| `minSweepPct` / `minSweepATR` | `5%` / `0.2 ATR` | Minimum breach beyond Asia High/Low required to count as a sweep |
| `entryMode` | `BOS` | `BOS` = Break of Structure (close beyond last internal swing); `POC_RETEST` = pullback to POC ± `0.15 ATR` with directional candle |
| `slMode` | `POC` | `POC` = nearer valid stop between `POC ± 0.5 ATR` and `SweepExtreme ± 0.25 ATR`; also supports `SWEEP_EXTREME` and `ATR` (`1.5 ATR`) |
| `tp2Mode` | `RR` | `RR` = `rrTarget` (default `3.0R`); `PDH_PDL` = Previous Day High/Low if >= `minRR` |
| `minRR` | `2.0` | Minimum Reward:Risk required (`TP2 R:R >= 2.0`, and `TP1 R:R >= 0.8` when partial TP1 is enabled; or `TP1 R:R >= 2.0` when partial TP1 is off) |
| `partialTp1` | `true` (`50%`) | Exits 50% at TP1 (opposite Asia boundary) and moves SL to breakeven |
| `conservativeSlFirst` | `true` | If both SL and TP are hit inside the same candle, SL is assumed first |

---

## 4. Volume Profile & Forex/Gold Proxy Note
- **Crypto (BTC/USDT, ETH/USDT, SOL/USDT)**: Uses real traded base volume reported by Binance / Bybit / Kraken.
- **Forex & Gold (EUR/USD, XAU/USD, GBP/USD, USD/JPY)**: Spot FX has no centralized order book or exchange volume. Yahoo Finance provides tick/futures proxy volume (`GC=F` has futures volume; `EURUSD=X` often reports `0` or tick counts). When a session's candles all report `0` volume, the Volume Profile automatically uses each candle's true range (`high - low`) as an activity-weighted proxy so POC/VAH/VAL remain meaningful.

## 5. Session Timezones & DST Handling
- By default (`sessionMode = "UTC_FIXED"`), sessions use fixed UTC windows and convert every timestamp to **IST (UTC+05:30, India does not observe DST)**.
- Users can switch to `IANA_DST` in `/settings`, which evaluates Asia (`Asia/Tokyo`, no DST), London (`Europe/London`, GMT/BST), and New York (`America/New_York`, EST/EDT) in their native local clocks so session opens automatically adjust for UK/US Daylight Saving Time.
- **Crypto caveat**: Crypto trades 24/7 globally; while session liquidity patterns still exist around London/NY opens, AMD sweeps are historically cleaner on Forex and Gold.

