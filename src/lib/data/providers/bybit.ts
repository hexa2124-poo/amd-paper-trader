import { Candle } from '../../strategy/types';
import {
  CandleInterval,
  fetchWithTimeoutAndRetry,
  normalizeCandles,
  rangeToMs,
  UpstreamFetchError,
} from '../normalize';

const BASE_URL = 'https://api.bybit.com/v5/market';

function toBybitInterval(interval: CandleInterval): string {
  switch (interval) {
    case '1m':
      return '1';
    case '5m':
      return '5';
    case '15m':
      return '15';
    case '1h':
      return '60';
  }
}

export async function fetchBybitCandles(
  symbol: string,
  interval: CandleInterval,
  range: string
): Promise<Candle[]> {
  const bybitInt = toBybitInterval(interval);
  const start = Date.now() - rangeToMs(range);
  const url = `${BASE_URL}/kline?category=spot&symbol=${encodeURIComponent(symbol)}&interval=${bybitInt}&limit=1000`;

  const res = await fetchWithTimeoutAndRetry(url, 'bybit', { timeoutMs: 8000, retries: 1 });
  const data = (await res.json()) as {
    retCode?: number;
    result?: { list?: unknown[] };
  };

  if (data.retCode !== 0 || !Array.isArray(data.result?.list)) {
    throw new UpstreamFetchError('Bybit kline malformed response', 'bybit');
  }

  const parsed: Candle[] = [];
  for (const row of data.result.list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    parsed.push({
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    });
  }

  return normalizeCandles(parsed).filter((c) => c.time >= start);
}

export async function fetchBybitQuote(symbol: string): Promise<{
  price: number;
  changePct24h: number;
  high24h: number;
  low24h: number;
}> {
  const url = `${BASE_URL}/tickers?category=spot&symbol=${encodeURIComponent(symbol)}`;
  const res = await fetchWithTimeoutAndRetry(url, 'bybit', { timeoutMs: 8000, retries: 1 });
  const data = (await res.json()) as {
    retCode?: number;
    result?: { list?: Array<Record<string, unknown>> };
  };

  const ticker = data.result?.list?.[0];
  const price = Number(ticker?.lastPrice);
  if (data.retCode !== 0 || !Number.isFinite(price)) {
    throw new UpstreamFetchError('Bybit ticker malformed response', 'bybit');
  }

  return {
    price,
    changePct24h: (Number(ticker?.price24hPcnt) || 0) * 100,
    high24h: Number(ticker?.highPrice24h) || price,
    low24h: Number(ticker?.lowPrice24h) || price,
  };
}
