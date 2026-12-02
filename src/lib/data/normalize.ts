import { Candle } from '../strategy/types';

export type CandleInterval = '1m' | '5m' | '15m' | '1h';

export type ProviderId =
  | 'binance'
  | 'bybit'
  | 'kraken'
  | 'yahoo'
  | 'twelvedata'
  | 'open-er-api'
  | 'frankfurter';

export interface MarketQuote {
  instrumentId: string;
  symbol: string;
  price: number;
  changePct24h: number;
  high24h?: number;
  low24h?: number;
  source: string;
  delayed: boolean;
  delayNote: string;
  fetchedAt: number;
}

export interface CandlesResult {
  instrumentId: string;
  symbol: string;
  interval: CandleInterval;
  candles: Candle[];
  source: string;
  delayed: boolean;
  delayNote: string;
  fetchedAt: number;
  cached: boolean;
  stale: boolean;
}

export interface FxRateResult {
  pair: 'USD/INR';
  rate: number;
  source: string;
  fetchedAt: number;
  cached: boolean;
  stale: boolean;
}

export type ProviderStatus = 'OK' | 'DEGRADED' | 'DOWN' | 'UNCONFIGURED';

export interface ProviderHealthEntry {
  provider: ProviderId;
  status: ProviderStatus;
  latencyMs: number | null;
  lastCheckedAt: number | null;
  lastSuccessAt: number | null;
  lastError: string | null;
}

export class UpstreamFetchError extends Error {
  constructor(
    message: string,
    public readonly provider: ProviderId,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = 'UpstreamFetchError';
  }
}

const DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent': 'AMD-Paper-Trader/1.0 (+https://github.com/amd-paper-trader)',
  Accept: 'application/json, text/plain, */*',
};

export async function fetchWithTimeoutAndRetry(
  url: string,
  provider: ProviderId,
  options: {
    timeoutMs?: number;
    retries?: number;
    headers?: Record<string, string>;
  } = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetries = options.retries ?? 1;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { ...DEFAULT_HEADERS, ...(options.headers ?? {}) },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timer);

      // Do not retry regional blocks or client auth errors; immediately fall back
      if (response.status === 451 || response.status === 403 || response.status === 401) {
        throw new UpstreamFetchError(
          `${provider} returned HTTP ${response.status}`,
          provider,
          response.status
        );
      }

      if (!response.ok) {
        throw new UpstreamFetchError(
          `${provider} returned HTTP ${response.status}`,
          provider,
          response.status
        );
      }

      return response;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;

      if (
        err instanceof UpstreamFetchError &&
        (err.statusCode === 451 || err.statusCode === 403 || err.statusCode === 401)
      ) {
        throw err;
      }

      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 250 * Math.pow(2, attempt)));
      }
    }
  }

  if (lastError instanceof UpstreamFetchError) {
    throw lastError;
  }
  const msg = lastError instanceof Error ? lastError.message : 'Unknown network error';
  throw new UpstreamFetchError(`${provider}: ${msg}`, provider);
}

export function normalizeCandles(candles: Candle[]): Candle[] {
  const seen = new Map<number, Candle>();
  for (const c of candles) {
    if (
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close)
    ) {
      continue;
    }
    const fixedHigh = Math.max(c.high, c.open, c.close);
    const fixedLow = Math.min(c.low, c.open, c.close);
    seen.set(c.time, {
      time: c.time,
      open: c.open,
      high: fixedHigh,
      low: fixedLow,
      close: c.close,
      volume: Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0,
    });
  }
  return Array.from(seen.values()).sort((a, b) => a.time - b.time);
}

export function intervalToMs(interval: CandleInterval): number {
  switch (interval) {
    case '1m':
      return 60_000;
    case '5m':
      return 5 * 60_000;
    case '15m':
      return 15 * 60_000;
    case '1h':
      return 60 * 60_000;
  }
}

export function rangeToMs(range: string): number {
  const m = /^(\d+)([dh])$/.exec(range.trim());
  if (!m) return 5 * 24 * 60 * 60_000;
  const count = Number(m[1]);
  const unit = m[2];
  return unit === 'h' ? count * 3600_000 : count * 86_400_000;
}
