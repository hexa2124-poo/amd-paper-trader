import { AsiaRange, Candle, ReclaimEvent, SweepEvent } from './types';

/**
 * Confirms manipulation when price closes back inside the Asia range after a London sweep.
 * - LONG bias: candle closes back > asiaRange.low (and <= asiaRange.high).
 * - SHORT bias: candle closes back < asiaRange.high (and >= asiaRange.low).
 */
export function detectReclaim(
  postAsiaCandles: Candle[],
  asiaRange: AsiaRange,
  sweep: SweepEvent,
  nyEntryEndMs: number
): ReclaimEvent | null {
  for (let i = 0; i < postAsiaCandles.length; i++) {
    const c = postAsiaCandles[i]!;
    if (c.time < sweep.sweepTime) continue;
    if (c.time >= nyEntryEndMs) break;

    if (sweep.direction === 'LONG') {
      if (c.close > asiaRange.low && c.close <= asiaRange.high) {
        return {
          direction: 'LONG',
          reclaimTime: c.time,
          reclaimPrice: c.close,
          candleIndex: i,
        };
      }
    } else {
      if (c.close < asiaRange.high && c.close >= asiaRange.low) {
        return {
          direction: 'SHORT',
          reclaimTime: c.time,
          reclaimPrice: c.close,
          candleIndex: i,
        };
      }
    }
  }
  return null;
}
