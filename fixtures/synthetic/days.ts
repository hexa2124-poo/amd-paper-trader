import { Candle } from '@/lib/strategy/types';

/**
 * Generates deterministic 5m candles for a full UTC day (plus 14 prior warm-up candles)
 * matching a classic AMD scenario for learning Replay and deterministic tests.
 */
export function buildSyntheticAmdDay(
  scenario: 'BULLISH' | 'BEARISH' | 'NO_SWEEP' | 'FAILED_RECLAIM' | 'OUTSIDE_WINDOW',
  utcDateKey = '2025-05-14',
  basePrice = 100
): { candles: Candle[]; utcDateKey: string } {
  const [yStr, mStr, dStr] = utcDateKey.split('-');
  const dayStartMs = Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr), 0, 0, 0);
  const stepMs = 5 * 60_000;
  const candles: Candle[] = [];

  // 20 warm-up candles from previous NY session for ATR(14) (~1.0 range per candle) and PDH/PDL
  for (let i = 20; i >= 1; i--) {
    const t = dayStartMs - i * stepMs;
    const o = basePrice + (i % 2 === 0 ? -0.4 : 0.4);
    const c = basePrice + (i % 2 === 0 ? 0.4 : -0.4);
    candles.push({
      time: t,
      open: o,
      high: Math.max(o, c) + 0.35,
      low: Math.min(o, c) - 0.35,
      close: c,
      volume: 100,
    });
  }

  // Asia session: 00:00 - 07:00 UTC (84 x 5m candles)
  // Consolidate cleanly between ~98.0 (Asia Low) and ~102.0 (Asia High), centered at POC ~100.0
  for (let idx = 0; idx < 84; idx++) {
    const t = dayStartMs + idx * stepMs;
    const wave = Math.sin(idx * 0.45) * 1.4;
    const o = basePrice + wave;
    const c = basePrice + Math.sin((idx + 1) * 0.45) * 1.4;
    // Concentrate extra volume around POC ~100.0
    const distFromPoc = Math.abs((o + c) / 2 - basePrice);
    const vol = distFromPoc < 0.6 ? 500 : 120;
    const high = idx === 20 ? basePrice + 2.0 : Math.max(o, c) + 0.3;
    const low = idx === 45 ? basePrice - 2.0 : Math.min(o, c) - 0.3;
    candles.push({
      time: t,
      open: o,
      high: Math.min(basePrice + 2.0, high),
      low: Math.max(basePrice - 2.0, low),
      close: c,
      volume: vol,
    });
  }

  // Asia High = 102.0, Asia Low = 98.0, height = 4.0, POC ~ 100.0
  // London session: 07:00 - 12:00 UTC (idx 84..143)
  for (let idx = 84; idx < 144; idx++) {
    const t = dayStartMs + idx * stepMs;
    let o = basePrice;
    let h = basePrice + 0.5;
    let l = basePrice - 0.5;
    let c = basePrice;

    if (scenario === 'BULLISH' || scenario === 'OUTSIDE_WINDOW') {
      if (idx < 105) {
        // Drift down toward Asia Low
        o = basePrice - 0.8;
        c = basePrice - 1.2;
        h = o + 0.3;
        l = c - 0.3;
      } else if (idx === 105) {
        // Judas sweep below Asia Low (98.0 -> 96.8)
        o = basePrice - 1.5;
        l = basePrice - 3.2;
        h = o + 0.2;
        c = basePrice - 2.4;
      } else if (idx < 108) {
        // Stay below Asia Low before reclaim
        o = basePrice - 2.4;
        c = basePrice - 2.2;
        h = basePrice - 2.05;
        l = basePrice - 2.6;
      } else if (idx === 108) {
        // Reclaim candle closes back inside > 98.0
        o = basePrice - 2.1;
        l = basePrice - 2.3;
        c = basePrice - 1.1; // 98.9 > 98.0
        h = basePrice - 0.9;
      } else if (idx > 108) {
        // Higher low / consolidation near POC before NY
        o = basePrice - 1.2;
        c = basePrice - 1.0;
        h = basePrice - 0.85;
        l = basePrice - 1.4;
      }
    } else if (scenario === 'BEARISH') {
      if (idx < 105) {
        o = basePrice + 0.8;
        c = basePrice + 1.2;
        h = c + 0.3;
        l = o - 0.3;
      } else if (idx === 105) {
        // Judas sweep above Asia High (102.0 -> 103.2)
        o = basePrice + 1.5;
        h = basePrice + 3.2;
        l = o - 0.2;
        c = basePrice + 2.4;
      } else if (idx < 108) {
        // Stay above Asia High before reclaim
        o = basePrice + 2.4;
        c = basePrice + 2.2;
        l = basePrice + 2.05;
        h = basePrice + 2.6;
      } else if (idx === 108) {
        // Reclaim back inside < 102.0
        o = basePrice + 2.1;
        h = basePrice + 2.3;
        c = basePrice + 1.1; // 101.1 < 102.0
        l = basePrice + 0.9;
      } else if (idx > 108) {
        o = basePrice + 1.2;
        c = basePrice + 1.0;
        h = basePrice + 1.4;
        l = basePrice + 0.85;
      }
    } else if (scenario === 'NO_SWEEP') {
      // Stays strictly inside [98.3, 101.7]
      o = basePrice - 0.4;
      c = basePrice + 0.4;
      h = basePrice + 1.5;
      l = basePrice - 1.5;
    } else if (scenario === 'FAILED_RECLAIM') {
      // Sweeps below Asia Low and keeps breaking down without closing back inside
      if (idx === 105) {
        o = basePrice - 1.5;
        l = basePrice - 3.0;
        h = o + 0.2;
        c = basePrice - 2.5;
      } else if (idx > 105) {
        o = basePrice - 2.5;
        c = basePrice - 2.8;
        h = basePrice - 2.2;
        l = basePrice - 3.2;
      }
    }

    candles.push({ time: t, open: o, high: h, low: l, close: c, volume: 180 });
  }

  // New York session: 12:00 - 20:00 UTC (idx 144..239)
  // NY Entry Window: 12:30 - 16:00 UTC (idx 150..191)
  for (let idx = 144; idx < 240; idx++) {
    const t = dayStartMs + idx * stepMs;
    let o = basePrice;
    let h = basePrice + 0.4;
    let l = basePrice - 0.4;
    let c = basePrice;

    if (scenario === 'BULLISH') {
      if (idx < 154) {
        // Pre-entry consolidation inside range near POC
        o = basePrice - 1.1;
        c = basePrice - 0.9;
        h = basePrice - 0.7;
        l = basePrice - 1.3;
      } else if (idx === 154) {
        // BOS entry trigger at 12:50 UTC: closes above swing high while SL near POC gives > 2.5R to TP2
        o = basePrice - 0.9;
        l = basePrice - 1.0;
        c = basePrice + 0.35; // 100.35
        h = basePrice + 0.45;
      } else if (idx > 154 && idx < 175) {
        // Distribution expansion toward TP1 (102.0) and TP2 (>104)
        const step = (idx - 154) * 0.25;
        o = basePrice + 0.35 + step;
        c = o + 0.25;
        h = c + 0.15;
        l = o - 0.1;
      } else if (idx >= 175) {
        o = basePrice + 5.5;
        c = basePrice + 5.7;
        h = basePrice + 5.9;
        l = basePrice + 5.3;
      }
    } else if (scenario === 'BEARISH') {
      if (idx < 154) {
        o = basePrice + 1.1;
        c = basePrice + 0.9;
        h = basePrice + 1.3;
        l = basePrice + 0.7;
      } else if (idx === 154) {
        // BOS entry short trigger closing below swing low
        o = basePrice + 0.9;
        h = basePrice + 1.0;
        c = basePrice - 0.35; // 99.65
        l = basePrice - 0.45;
      } else if (idx > 154 && idx < 175) {
        const step = (idx - 154) * 0.25;
        o = basePrice - 0.35 - step;
        c = o - 0.25;
        l = c - 0.15;
        h = o + 0.1;
      } else if (idx >= 175) {
        o = basePrice - 5.5;
        c = basePrice - 5.7;
        l = basePrice - 5.9;
        h = basePrice - 5.3;
      }
    } else if (scenario === 'OUTSIDE_WINDOW') {
      if (idx < 195) {
        o = basePrice - 1.1;
        c = basePrice - 1.0;
        h = basePrice - 0.85;
        l = basePrice - 1.3;
      } else {
        // Breaks out AFTER 16:00 UTC entry window closes
        o = basePrice - 0.9;
        c = basePrice + 1.5;
        h = basePrice + 1.8;
        l = basePrice - 1.0;
      }
    } else if (scenario === 'FAILED_RECLAIM') {
      o = basePrice - 2.8;
      c = basePrice - 3.0;
      h = basePrice - 2.6;
      l = basePrice - 3.3;
    } else {
      o = basePrice - 0.3;
      c = basePrice + 0.3;
      h = basePrice + 1.1;
      l = basePrice - 1.1;
    }

    candles.push({ time: t, open: o, high: h, low: l, close: c, volume: 240 });
  }

  return { candles, utcDateKey };
}
