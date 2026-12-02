import { Candle } from '../../strategy/types';
import {
  CandleInterval,
  fetchWithTimeoutAndRetry,
  normalizeCandles,
  UpstreamFetchError,
} from '../normalize';

const BASE_URL = 'https://api.twelvedata.com';

function toTwelveDataInterval(interval: CandleInterval): string {
  switch (interval) {
    case '1m':
      return '1min';
    case '5m':
      return '5min';
    case '15m':
      return '15min';
    case '1h':
      return '1h';
  }
}

export function hasTwelveDataKey(): boolean {
  return Boolean(process.env.TWELVE_DATA_API_KEY?.trim());
}

export async function fetchTwelveDataCandles(
  symbol: string,
  interval: CandleInterval,
  outputsize = 500
): Promise<Candle[]> {
  const apiKey = process.env.TWELVE_DATA_API_KEY?.trim();
  if (!apiKey) {
    throw new UpstreamFetchError('TWELVE_DATA_API_KEY not configured', 'twelvedata');
  }

  const tdInt = toTwelveDataInterval(interval);
  const url = `${BASE_URL}/time_series?symbol=${encodeURIComponent(symbol)}&interval=${tdInt}&outputsize=${outputsize}&timezone=UTC&apikey=${encodeURIComponent(apiKey)}`;

  const res = await fetchWithTimeoutAndRetry(url, 'twelvedata', { timeoutMs: 8000, retries: 0 });
  const data = (await res.json()) as {
    status?: string;
    message?: string;
    values?: Array<{
      datetime: string;
      open: string;
      high: string;
      low: string;
      close: string;
      volume?: string;
    }>;
  };

  if (data.status === 'error' || !Array.isArray(data.values)) {
    throw new UpstreamFetchError(data.message ?? 'TwelveData returned error', 'twelvedata');
  }

  const parsed: Candle[] = data.values.map((v) => ({
    time: Date.parse(`${v.datetime.replace(' ', 'T')}Z`),
    open: Number(v.open),
    high: Number(v.high),
    low: Number(v.low),
    close: Number(v.close),
    volume: v.volume ? Number(v.volume) : 0,
  }));

  return normalizeCandles(parsed);
}
