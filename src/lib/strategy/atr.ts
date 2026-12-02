import { Candle } from './types';

/**
 * Computes True Range for candle i given previous candle i-1.
 */
export function computeTrueRange(current: Candle, previous?: Candle): number {
  if (!previous) {
    return Math.max(0, current.high - current.low);
  }
  const hl = current.high - current.low;
  const hc = Math.abs(current.high - previous.close);
  const lc = Math.abs(current.low - previous.close);
  return Math.max(hl, hc, lc);
}

/**
 * Computes Wilder's RMA ATR series and returns the latest ATR value.
 * Falls back to simple mean of available True Ranges when fewer than `period` candles exist.
 */
export function calculateAtrSeries(candles: Candle[], period = 14): number[] {
  if (candles.length === 0) return [];
  const safePeriod = Math.max(1, period);
  const trs: number[] = candles.map((c, idx) =>
    computeTrueRange(c, idx > 0 ? candles[idx - 1] : undefined)
  );

  const atr: number[] = new Array<number>(candles.length).fill(0);
  if (candles.length <= safePeriod) {
    let sum = 0;
    for (let i = 0; i < trs.length; i++) {
      sum += trs[i] ?? 0;
      atr[i] = sum / (i + 1);
    }
    return atr;
  }

  let initialSum = 0;
  for (let i = 0; i < safePeriod; i++) {
    initialSum += trs[i] ?? 0;
    atr[i] = initialSum / (i + 1);
  }
  let prevAtr = initialSum / safePeriod;
  atr[safePeriod - 1] = prevAtr;

  for (let i = safePeriod; i < trs.length; i++) {
    const currTr = trs[i] ?? prevAtr;
    prevAtr = (prevAtr * (safePeriod - 1) + currTr) / safePeriod;
    atr[i] = prevAtr;
  }
  return atr;
}

export function getLatestAtr(candles: Candle[], period = 14): number {
  const series = calculateAtrSeries(candles, period);
  return series.length > 0 ? (series[series.length - 1] ?? 0) : 0;
}
