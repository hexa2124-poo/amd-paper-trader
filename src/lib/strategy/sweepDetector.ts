import { StrategyConfig } from '@config/strategy';
import { AsiaRange, Candle, SweepEvent } from './types';

export interface SweepDetectionResult {
  sweep: SweepEvent | null;
  invalidReason: string | null;
}

/**
 * Detects a London-session liquidity sweep ("Judas swing") beyond Asia High or Asia Low.
 * - Sweeping below Asia Low sets a LONG bias (bullish AMD).
 * - Sweeping above Asia High sets a SHORT bias (bearish AMD).
 */
export function detectLondonSweep(
  londonCandles: Candle[],
  asiaRange: AsiaRange,
  config: StrategyConfig
): SweepDetectionResult {
  if (!asiaRange.isValid || londonCandles.length === 0) {
    return { sweep: null, invalidReason: null };
  }

  const minBreach = Math.max(
    asiaRange.height * config.minSweepPct,
    asiaRange.atrAtLock * config.minSweepATR
  );
  const maxBreach = asiaRange.atrAtLock * config.maxSweepATR;

  let firstLongSweep: SweepEvent | null = null;
  let firstShortSweep: SweepEvent | null = null;
  let extremeLow = Infinity;
  let extremeHigh = -Infinity;

  for (let i = 0; i < londonCandles.length; i++) {
    const c = londonCandles[i]!;
    const lowBreach = asiaRange.low - c.low;
    const highBreach = c.high - asiaRange.high;

    if (lowBreach >= minBreach) {
      if (c.low < extremeLow) extremeLow = c.low;
      if (!firstLongSweep) {
        firstLongSweep = {
          direction: 'LONG',
          sweepTime: c.time,
          sweepExtreme: c.low,
          breachAmount: lowBreach,
          breachPctOfRange: asiaRange.height > 0 ? lowBreach / asiaRange.height : 0,
          breachInAtr: asiaRange.atrAtLock > 0 ? lowBreach / asiaRange.atrAtLock : 0,
          candleIndex: i,
        };
      } else if (c.low < firstLongSweep.sweepExtreme) {
        firstLongSweep.sweepExtreme = c.low;
        firstLongSweep.breachAmount = asiaRange.low - c.low;
        firstLongSweep.breachPctOfRange =
          asiaRange.height > 0 ? (asiaRange.low - c.low) / asiaRange.height : 0;
        firstLongSweep.breachInAtr =
          asiaRange.atrAtLock > 0 ? (asiaRange.low - c.low) / asiaRange.atrAtLock : 0;
      }
    }

    if (highBreach >= minBreach) {
      if (c.high > extremeHigh) extremeHigh = c.high;
      if (!firstShortSweep) {
        firstShortSweep = {
          direction: 'SHORT',
          sweepTime: c.time,
          sweepExtreme: c.high,
          breachAmount: highBreach,
          breachPctOfRange: asiaRange.height > 0 ? highBreach / asiaRange.height : 0,
          breachInAtr: asiaRange.atrAtLock > 0 ? highBreach / asiaRange.atrAtLock : 0,
          candleIndex: i,
        };
      } else if (c.high > firstShortSweep.sweepExtreme) {
        firstShortSweep.sweepExtreme = c.high;
        firstShortSweep.breachAmount = c.high - asiaRange.high;
        firstShortSweep.breachPctOfRange =
          asiaRange.height > 0 ? (c.high - asiaRange.high) / asiaRange.height : 0;
        firstShortSweep.breachInAtr =
          asiaRange.atrAtLock > 0 ? (c.high - asiaRange.high) / asiaRange.atrAtLock : 0;
      }
    }
  }

  if (
    firstLongSweep &&
    firstShortSweep &&
    firstLongSweep.breachAmount > maxBreach &&
    firstShortSweep.breachAmount > maxBreach
  ) {
    return {
      sweep: null,
      invalidReason: 'Both sides of Asia range swept excessively (> maxSweepATR)',
    };
  }

  if (firstLongSweep && firstShortSweep) {
    // Prefer whichever sweep occurred first cleanly; if simultaneous, pick the larger sweep
    const chosen =
      firstLongSweep.sweepTime < firstShortSweep.sweepTime
        ? firstLongSweep
        : firstShortSweep.sweepTime < firstLongSweep.sweepTime
          ? firstShortSweep
          : firstLongSweep.breachAmount >= firstShortSweep.breachAmount
            ? firstLongSweep
            : firstShortSweep;
    return { sweep: chosen, invalidReason: null };
  }

  const chosen = firstLongSweep ?? firstShortSweep;
  if (chosen && maxBreach > 0 && chosen.breachAmount > maxBreach) {
    return {
      sweep: null,
      invalidReason: `Sweep exceeded maxSweepATR (${chosen.breachInAtr.toFixed(2)}x > ${config.maxSweepATR}x)`,
    };
  }

  return { sweep: chosen, invalidReason: null };
}
