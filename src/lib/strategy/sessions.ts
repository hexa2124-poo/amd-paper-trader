import { StrategyConfig } from '@config/strategy';
import { getSessionBoundsForUtcDay, getUtcDateKey } from '../utils/time';
import { Candle, SessionBounds } from './types';

export interface PartitionedDayCandles {
  utcDateKey: string;
  bounds: SessionBounds;
  asiaCandles: Candle[];
  londonCandles: Candle[];
  nyCandles: Candle[];
  nyEntryCandles: Candle[];
  postAsiaCandles: Candle[];
  previousDayHigh: number | null;
  previousDayLow: number | null;
}

export function getDaySessionBounds(utcDateKey: string, config: StrategyConfig): SessionBounds {
  const asia = getSessionBoundsForUtcDay(utcDateKey, config.sessions.asia, config.sessionMode);
  const london = getSessionBoundsForUtcDay(utcDateKey, config.sessions.london, config.sessionMode);
  const ny = getSessionBoundsForUtcDay(utcDateKey, config.sessions.newYork, config.sessionMode);
  const nyEntry = getSessionBoundsForUtcDay(
    utcDateKey,
    config.sessions.nyEntryWindow,
    config.sessionMode
  );

  return {
    utcDateKey,
    asiaStartMs: asia.startMs,
    asiaEndMs: asia.endMs,
    londonStartMs: london.startMs,
    londonEndMs: london.endMs,
    nyStartMs: ny.startMs,
    nyEndMs: ny.endMs,
    nyEntryStartMs: nyEntry.startMs,
    nyEntryEndMs: nyEntry.endMs,
  };
}

export function partitionCandlesForDay(
  candles: Candle[],
  utcDateKey: string,
  config: StrategyConfig
): PartitionedDayCandles {
  const bounds = getDaySessionBounds(utcDateKey, config);

  const [yStr, mStr, dStr] = utcDateKey.split('-');
  const dayStartMs = Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr), 0, 0, 0);
  const prevDayKey = getUtcDateKey(dayStartMs - 12 * 60 * 60_000);
  const prevBounds = getDaySessionBounds(prevDayKey, config);

  const asiaCandles: Candle[] = [];
  const londonCandles: Candle[] = [];
  const nyCandles: Candle[] = [];
  const nyEntryCandles: Candle[] = [];
  const postAsiaCandles: Candle[] = [];

  let prevHigh: number | null = null;
  let prevLow: number | null = null;

  for (const c of candles) {
    if (c.time >= prevBounds.asiaStartMs && c.time < bounds.asiaStartMs) {
      prevHigh = prevHigh === null ? c.high : Math.max(prevHigh, c.high);
      prevLow = prevLow === null ? c.low : Math.min(prevLow, c.low);
    }
    if (c.time >= bounds.asiaStartMs && c.time < bounds.asiaEndMs) {
      asiaCandles.push(c);
    }
    if (c.time >= bounds.londonStartMs && c.time < bounds.londonEndMs) {
      londonCandles.push(c);
    }
    if (c.time >= bounds.nyStartMs && c.time < bounds.nyEndMs) {
      nyCandles.push(c);
    }
    if (c.time >= bounds.nyEntryStartMs && c.time < bounds.nyEntryEndMs) {
      nyEntryCandles.push(c);
    }
    if (c.time >= bounds.londonStartMs && c.time < bounds.nyEndMs) {
      postAsiaCandles.push(c);
    }
  }

  return {
    utcDateKey,
    bounds,
    asiaCandles,
    londonCandles,
    nyCandles,
    nyEntryCandles,
    postAsiaCandles,
    previousDayHigh: prevHigh,
    previousDayLow: prevLow,
  };
}
