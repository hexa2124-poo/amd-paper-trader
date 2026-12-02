import { Candle } from '../../strategy/types';
import {
  CandleInterval,
  fetchWithTimeoutAndRetry,
  normalizeCandles,
  rangeToMs,
  UpstreamFetchError,
} from '../normalize';

const BASE_URL = 'https://api.kraken.com/0/public';

function toKrakenInterval(interval: CandleInterval): number {
  switch (interval) {
    case '1m':
      return 1;
    case '5m':
      return 5;
    case '15m':
      return 15;
    case '1h':
      return 60;
  }
}

export async function fetchKrakenCandles(
  pair: string,
  interval: CandleInterval,
  range: string
): Promise<Candle[]> {
  const kInt = toKrakenInterval(interval);
  const startMs = Date.now() - rangeToMs(range);
  const sinceSec = Math.floor(startMs / 1000);
  const url = `${BASE_URL}/OHLC?pair=${encodeURIComponent(pair)}&interval=${kInt}&since=${sinceSec}`;

  const res = await fetchWithTimeoutAndRetry(url, 'kraken', { timeoutMs: 8000, retries: 1 });
  const data = (await res.json()) as {
    error?: string[];
    result?: Record<string, unknown>;
  };

  if ((data.error && data.error.length > 0) || !data.result) {
    throw new UpstreamFetchError(`Kraken error: ${data.error?.join(', ') ?? 'no result'}`, 'kraken');
  }

  const pairKey = Object.keys(data.result).find((k) => k !== 'last');
  const rows = pairKey ? data.result[pairKey] : null;
  if (!Array.isArray(rows)) {
    throw new UpstreamFetchError('Kraken OHLC missing rows', 'kraken');
  }

  const parsed: Candle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7) continue;
    parsed.push({
      time: Number(row[0]) * 1000,
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[6]),
    });
  }

  return normalizeCandles(parsed);
}

export async function fetchKrakenQuote(pair: string): Promise<{
  price: number;
  changePct24h: number;
  high24h: number;
  low24h: number;
}> {
  const url = `${BASE_URL}/Ticker?pair=${encodeURIComponent(pair)}`;
  const res = await fetchWithTimeoutAndRetry(url, 'kraken', { timeoutMs: 8000, retries: 1 });
  const data = (await res.json()) as {
    error?: string[];
    result?: Record<string, Record<string, unknown>>;
  };

  if ((data.error && data.error.length > 0) || !data.result) {
    throw new UpstreamFetchError('Kraken ticker error', 'kraken');
  }

  const firstKey = Object.keys(data.result)[0];
  const entry = firstKey ? data.result[firstKey] : undefined;
  const cArr = entry?.c as unknown[] | undefined;
  const hArr = entry?.h as unknown[] | undefined;
  const lArr = entry?.l as unknown[] | undefined;
  const open24 = Number(entry?.o);
  const price = Number(cArr?.[0]);

  if (!Number.isFinite(price)) {
    throw new UpstreamFetchError('Kraken ticker missing last price', 'kraken');
  }

  const changePct24h =
    Number.isFinite(open24) && open24 > 0 ? ((price - open24) / open24) * 100 : 0;

  return {
    price,
    changePct24h,
    high24h: Number(hArr?.[1]) || price,
    low24h: Number(lArr?.[1]) || price,
  };
}
