import { StrategyConfig } from '@config/strategy';
import {
  AsiaRange,
  Candle,
  EntrySignal,
  ReclaimEvent,
  SweepEvent,
  VolumeProfile,
} from './types';

/**
 * Searches inside the NY Entry Window for the first valid entry trigger after reclaim:
 * - BOS: close beyond the swing structure formed between sweep and reclaim/pullback.
 * - POC_RETEST: price retests Asia POC within tolerance and closes in trade direction.
 */
export function detectEntrySignal(
  postAsiaCandles: Candle[],
  nyEntryCandles: Candle[],
  asiaRange: AsiaRange,
  volumeProfile: VolumeProfile,
  sweep: SweepEvent,
  reclaim: ReclaimEvent,
  atr: number,
  config: StrategyConfig
): EntrySignal | null {
  if (nyEntryCandles.length === 0) return null;

  const tolerance = atr * config.pocRetestToleranceATR;

  if (config.entryMode === 'POC_RETEST') {
    for (let i = 0; i < nyEntryCandles.length; i++) {
      const c = nyEntryCandles[i]!;
      if (c.time < reclaim.reclaimTime) continue;

      if (sweep.direction === 'LONG') {
        const touchedPoc =
          c.low <= volumeProfile.poc + tolerance && c.high >= volumeProfile.poc - tolerance;
        const bullishClose = c.close > c.open && c.close > asiaRange.low;
        if (touchedPoc && bullishClose) {
          return {
            direction: 'LONG',
            mode: 'POC_RETEST',
            entryTime: c.time,
            entryPrice: c.close,
            candleIndex: i,
            reason: `Bullish candle after POC (${volumeProfile.poc.toFixed(2)}) retest in NY window`,
          };
        }
      } else {
        const touchedPoc =
          c.high >= volumeProfile.poc - tolerance && c.low <= volumeProfile.poc + tolerance;
        const bearishClose = c.close < c.open && c.close < asiaRange.high;
        if (touchedPoc && bearishClose) {
          return {
            direction: 'SHORT',
            mode: 'POC_RETEST',
            entryTime: c.time,
            entryPrice: c.close,
            candleIndex: i,
            reason: `Bearish candle after POC (${volumeProfile.poc.toFixed(2)}) retest in NY window`,
          };
        }
      }
    }
    return null;
  }

  // Default: BOS (Break of Structure)
  // Identify the reference swing level formed from the reclaim candle up to before the breakout candle.
  const preEntryCandles = postAsiaCandles.filter(
    (c) => c.time >= reclaim.reclaimTime && c.time < nyEntryCandles[0]!.time
  );

  let bosTargetLong = -Infinity;
  let bosTargetShort = Infinity;

  for (const c of preEntryCandles) {
    if (c.high > bosTargetLong) bosTargetLong = c.high;
    if (c.low < bosTargetShort) bosTargetShort = c.low;
  }

  for (let i = 0; i < nyEntryCandles.length; i++) {
    const c = nyEntryCandles[i]!;
    if (c.time < reclaim.reclaimTime) continue;

    if (c.time === reclaim.reclaimTime || (!Number.isFinite(bosTargetLong) && sweep.direction === 'LONG') || (!Number.isFinite(bosTargetShort) && sweep.direction === 'SHORT')) {
      if (c.high > bosTargetLong) bosTargetLong = c.high;
      if (c.low < bosTargetShort) bosTargetShort = c.low;
      continue;
    }

    if (sweep.direction === 'LONG') {
      if (Number.isFinite(bosTargetLong) && c.close > bosTargetLong) {
        return {
          direction: 'LONG',
          mode: 'BOS',
          entryTime: c.time,
          entryPrice: c.close,
          candleIndex: i,
          reason: `Break of Structure: closed above swing high ${bosTargetLong.toFixed(4)}`,
        };
      }
      if (c.high > bosTargetLong && c.close <= bosTargetLong) {
        bosTargetLong = c.high;
      }
    } else {
      if (Number.isFinite(bosTargetShort) && c.close < bosTargetShort) {
        return {
          direction: 'SHORT',
          mode: 'BOS',
          entryTime: c.time,
          entryPrice: c.close,
          candleIndex: i,
          reason: `Break of Structure: closed below swing low ${bosTargetShort.toFixed(4)}`,
        };
      }
      if (c.low < bosTargetShort && c.close >= bosTargetShort) {
        bosTargetShort = c.low;
      }
    }
  }

  return null;
}
