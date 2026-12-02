import { Candle } from '../../strategy/types';
import {
  CandleInterval,
  fetchWithTimeoutAndRetry,
  intervalToMs,
  normalizeCandles,
  rangeToMs,
  UpstreamFetchError,
} from '../normalize';

const BASE_URL = 'https://data-api.binance.vision/api/v3';

export async function fetchBinanceCandles(
  symbol: string,
  interval: CandleInterval,
  range: string
): Promise<Candle[]> {
  const intervalMs = intervalToMs(interval);
  const totalMs = rangeToMs(range);
  const now = Date.now();
  const targetStart = now - totalMs;
  const maxBatches = 5;

  const all: Candle[] = [];
  let endTime = now;

  for (let batch = 0; batch < maxBatches; batch++) {
    const url = `${BASE_URL}/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=1000&endTime=${endTime}`;
    const res = await fetchWithTimeoutAndRetry(url, 'binance', { timeoutMs: 8000, retries: 1 });
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) {
      throw new UpstreamFetchError('Binance returned non-array klines', 'binance');
    }
    if (raw.length === 0) break;

    const parsed: Candle[] = [];
    for (const row of raw) {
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

    all.push(...parsed);
    const oldestTime = parsed[0]?.time ?? endTime;
    if (oldestTime <= targetStart || raw.length < 1000) break;
    endTime = oldestTime - intervalMs;
  }

  return normalizeCandles(all).filter((c) => c.time >= targetStart);
}

export async function fetchBinanceQuote(symbol: string): Promise<{
  price: number;
  changePct24h: number;
  high24h: number;
  low24h: number;
}> {
  const url = `${BASE_URL}/ticker/24hr?symbol=${encodeURIComponent(symbol)}`;
  const res = await fetchWithTimeoutAndRetry(url, 'binance', { timeoutMs: 8000, retries: 1 });
  const data = (await res.json()) as Record<string, unknown>;
  const price = Number(data.lastPrice);
  if (!Number.isFinite(price)) {
    throw new UpstreamFetchError('Binance ticker missing lastPrice', 'binance');
  }
  return {
    price,
    changePct24h: Number(data.priceChangePercent) || 0,
    high24h: Number(data.highPrice) || price,
    low24h: Number(data.lowPrice) || price,
  };
}
