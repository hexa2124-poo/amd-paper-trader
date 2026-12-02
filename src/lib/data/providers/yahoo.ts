import { Candle } from '../../strategy/types';
import {
  CandleInterval,
  fetchWithTimeoutAndRetry,
  normalizeCandles,
  UpstreamFetchError,
} from '../normalize';

const BASE_URL = 'https://query1.finance.yahoo.com/v8/finance/chart';

function clampYahooRange(interval: CandleInterval, requestedRange: string): string {
  const m = /^(\d+)d$/.exec(requestedRange.trim());
  const days = m ? Number(m[1]) : 5;
  if (interval === '1m') return `${Math.min(7, Math.max(1, days))}d`;
  if (interval === '5m' || interval === '15m') return `${Math.min(59, Math.max(1, days))}d`;
  return `${Math.min(720, Math.max(1, days))}d`;
}

export async function fetchYahooChart(
  yahooSymbol: string,
  interval: CandleInterval,
  range: string
): Promise<{
  candles: Candle[];
  regularMarketPrice: number;
  previousClose: number;
  high24h: number;
  low24h: number;
}> {
  const yRange = clampYahooRange(interval, range);
  const url = `${BASE_URL}/${encodeURIComponent(yahooSymbol)}?interval=${interval}&range=${yRange}&includePrePost=true`;

  const res = await fetchWithTimeoutAndRetry(url, 'yahoo', { timeoutMs: 8000, retries: 1 });
  const payload = (await res.json()) as {
    chart?: {
      error?: { description?: string } | null;
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          previousClose?: number;
        };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
    };
  };

  if (payload.chart?.error || !payload.chart?.result?.[0]) {
    throw new UpstreamFetchError(
      `Yahoo error: ${payload.chart?.error?.description ?? 'empty chart result'}`,
      'yahoo'
    );
  }

  const result = payload.chart.result[0];
  const timestamps = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0];
  if (!quote || timestamps.length === 0) {
    throw new UpstreamFetchError('Yahoo returned empty quotes', 'yahoo');
  }

  const parsed: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i];

    if (
      ts == null ||
      o == null ||
      h == null ||
      l == null ||
      c == null ||
      !Number.isFinite(o) ||
      !Number.isFinite(c)
    ) {
      continue;
    }

    parsed.push({
      time: ts * 1000,
      open: o,
      high: h,
      low: l,
      close: c,
      volume: v != null && Number.isFinite(v) ? v : 0,
    });
  }

  const candles = normalizeCandles(parsed);
  if (candles.length === 0) {
    throw new UpstreamFetchError('Yahoo returned no valid OHLC bars', 'yahoo');
  }

  const latest = candles[candles.length - 1]!;
  const metaPrice = result.meta?.regularMarketPrice;
  const regularMarketPrice =
    metaPrice != null && Number.isFinite(metaPrice) ? metaPrice : latest.close;
  const prevClose =
    result.meta?.previousClose ??
    result.meta?.chartPreviousClose ??
    candles[0]!.open;

  const lastDayCutoff = latest.time - 24 * 3600_000;
  const recent = candles.filter((c) => c.time >= lastDayCutoff);
  const high24h = recent.reduce((m, c) => Math.max(m, c.high), latest.high);
  const low24h = recent.reduce((m, c) => Math.min(m, c.low), latest.low);

  return {
    candles,
    regularMarketPrice,
    previousClose: prevClose,
    high24h,
    low24h,
  };
}
