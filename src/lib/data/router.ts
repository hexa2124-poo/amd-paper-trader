import { getInstrumentById, InstrumentDefinition } from '@config/instruments';
import { withCacheAndDedupe } from '../utils/cache';
import {
  CandleInterval,
  CandlesResult,
  FxRateResult,
  MarketQuote,
  ProviderHealthEntry,
  ProviderId,
} from './normalize';
import { fetchBinanceCandles, fetchBinanceQuote } from './providers/binance';
import { fetchBybitCandles, fetchBybitQuote } from './providers/bybit';
import {
  fetchUsdInrFromFrankfurter,
  fetchUsdInrFromOpenEr,
  fetchUsdInrFromYahoo,
} from './providers/fx';
import { fetchKrakenCandles, fetchKrakenQuote } from './providers/kraken';
import { fetchTwelveDataCandles, hasTwelveDataKey } from './providers/twelvedata';
import { fetchYahooChart } from './providers/yahoo';

const healthMap = new Map<ProviderId, ProviderHealthEntry>();

function initHealth(provider: ProviderId): ProviderHealthEntry {
  const existing = healthMap.get(provider);
  if (existing) return existing;
  const entry: ProviderHealthEntry = {
    provider,
    status: provider === 'twelvedata' && !hasTwelveDataKey() ? 'UNCONFIGURED' : 'OK',
    latencyMs: null,
    lastCheckedAt: null,
    lastSuccessAt: null,
    lastError: null,
  };
  healthMap.set(provider, entry);
  return entry;
}

function recordSuccess(provider: ProviderId, latencyMs: number): void {
  const now = Date.now();
  healthMap.set(provider, {
    provider,
    status: latencyMs > 4000 ? 'DEGRADED' : 'OK',
    latencyMs,
    lastCheckedAt: now,
    lastSuccessAt: now,
    lastError: null,
  });
}

function recordFailure(provider: ProviderId, err: unknown): void {
  const prev = initHealth(provider);
  const now = Date.now();
  const msg = err instanceof Error ? err.message : 'Unknown error';
  healthMap.set(provider, {
    ...prev,
    status: prev.lastSuccessAt && now - prev.lastSuccessAt < 5 * 60_000 ? 'DEGRADED' : 'DOWN',
    lastCheckedAt: now,
    lastError: msg,
  });
}

async function timedCall<T>(provider: ProviderId, fn: () => Promise<T>): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    recordSuccess(provider, Date.now() - start);
    return result;
  } catch (err) {
    recordFailure(provider, err);
    throw err;
  }
}

export function getProviderHealthReport(): ProviderHealthEntry[] {
  const all: ProviderId[] = [
    'binance',
    'bybit',
    'kraken',
    'yahoo',
    'twelvedata',
    'open-er-api',
    'frankfurter',
  ];
  return all.map((p) => initHealth(p));
}

export function clearProviderHealth(): void {
  healthMap.clear();
}

function resolveInstrument(symbolOrId: string): InstrumentDefinition {
  const found = getInstrumentById(symbolOrId);
  if (!found) {
    throw new Error(`Unsupported instrument: ${symbolOrId}`);
  }
  return found;
}

export async function getCandles(
  symbolOrId: string,
  interval: CandleInterval,
  range = '5d'
): Promise<CandlesResult> {
  const inst = resolveInstrument(symbolOrId);
  const cacheKey = `candles:${inst.id}:${interval}:${range}`;
  const ttlMs = inst.assetClass === 'crypto' ? 10_000 : 15_000;

  const { data, cached, stale, storedAt } = await withCacheAndDedupe(cacheKey, ttlMs, async () => {
    const errors: string[] = [];

    if (inst.assetClass === 'crypto') {
      if (inst.providers.binance) {
        try {
          const candles = await timedCall('binance', () =>
            fetchBinanceCandles(inst.providers.binance!, interval, range)
          );
          if (candles.length > 0) {
            return {
              instrumentId: inst.id,
              symbol: inst.symbol,
              interval,
              candles,
              source: 'Binance Vision',
              delayed: false,
              delayNote: 'Crypto: real-time',
            };
          }
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'Binance failed');
        }
      }

      if (inst.providers.bybit) {
        try {
          const candles = await timedCall('bybit', () =>
            fetchBybitCandles(inst.providers.bybit!, interval, range)
          );
          if (candles.length > 0) {
            return {
              instrumentId: inst.id,
              symbol: inst.symbol,
              interval,
              candles,
              source: 'Bybit Public (fallback)',
              delayed: false,
              delayNote: 'Crypto: real-time (Bybit fallback)',
            };
          }
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'Bybit failed');
        }
      }

      if (inst.providers.kraken) {
        try {
          const candles = await timedCall('kraken', () =>
            fetchKrakenCandles(inst.providers.kraken!, interval, range)
          );
          if (candles.length > 0) {
            return {
              instrumentId: inst.id,
              symbol: inst.symbol,
              interval,
              candles,
              source: 'Kraken Public (fallback)',
              delayed: false,
              delayNote: 'Crypto: real-time (Kraken fallback)',
            };
          }
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'Kraken failed');
        }
      }
    }

    // Forex / Gold / Crypto last-resort Yahoo
    const yahooSymbols = [inst.providers.yahoo, inst.providers.yahooFallback].filter(
      (s): s is string => Boolean(s)
    );
    for (const ySym of yahooSymbols) {
      try {
        const chart = await timedCall('yahoo', () => fetchYahooChart(ySym, interval, range));
        if (chart.candles.length > 0) {
          return {
            instrumentId: inst.id,
            symbol: inst.symbol,
            interval,
            candles: chart.candles,
            source: `Yahoo Finance (${ySym})`,
            delayed: true,
            delayNote: 'Forex/Gold data: ~15–20 s delayed (free source)',
          };
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Yahoo ${ySym} failed`);
      }
    }

    // Optional Twelve Data fallback if user supplied a free key
    if (inst.providers.twelvedata && hasTwelveDataKey()) {
      try {
        const candles = await timedCall('twelvedata', () =>
          fetchTwelveDataCandles(inst.providers.twelvedata!, interval)
        );
        if (candles.length > 0) {
          return {
            instrumentId: inst.id,
            symbol: inst.symbol,
            interval,
            candles,
            source: 'Twelve Data',
            delayed: true,
            delayNote: 'Delayed free API fallback',
          };
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'TwelveData failed');
      }
    }

    throw new Error(`All candle providers failed for ${inst.id}: ${errors.join(' | ')}`);
  });

  return {
    ...data,
    fetchedAt: storedAt,
    cached,
    stale,
  };
}

export async function getQuote(symbolOrId: string): Promise<MarketQuote> {
  const inst = resolveInstrument(symbolOrId);
  const cacheKey = `quote:${inst.id}`;
  const ttlMs = inst.assetClass === 'crypto' ? 5_000 : 15_000;

  const { data, storedAt } = await withCacheAndDedupe(cacheKey, ttlMs, async () => {
    const errors: string[] = [];

    if (inst.assetClass === 'crypto') {
      if (inst.providers.binance) {
        try {
          const q = await timedCall('binance', () => fetchBinanceQuote(inst.providers.binance!));
          return {
            instrumentId: inst.id,
            symbol: inst.symbol,
            ...q,
            source: 'Binance Vision',
            delayed: false,
            delayNote: 'Crypto: real-time',
          };
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'Binance quote failed');
        }
      }

      if (inst.providers.bybit) {
        try {
          const q = await timedCall('bybit', () => fetchBybitQuote(inst.providers.bybit!));
          return {
            instrumentId: inst.id,
            symbol: inst.symbol,
            ...q,
            source: 'Bybit Public (fallback)',
            delayed: false,
            delayNote: 'Crypto: real-time (Bybit fallback)',
          };
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'Bybit quote failed');
        }
      }

      if (inst.providers.kraken) {
        try {
          const q = await timedCall('kraken', () => fetchKrakenQuote(inst.providers.kraken!));
          return {
            instrumentId: inst.id,
            symbol: inst.symbol,
            ...q,
            source: 'Kraken Public (fallback)',
            delayed: false,
            delayNote: 'Crypto: real-time (Kraken fallback)',
          };
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'Kraken quote failed');
        }
      }
    }

    const yahooSymbols = [inst.providers.yahoo, inst.providers.yahooFallback].filter(
      (s): s is string => Boolean(s)
    );
    for (const ySym of yahooSymbols) {
      try {
        const chart = await timedCall('yahoo', () => fetchYahooChart(ySym, '5m', '2d'));
        const changePct24h =
          chart.previousClose > 0
            ? ((chart.regularMarketPrice - chart.previousClose) / chart.previousClose) * 100
            : 0;
        return {
          instrumentId: inst.id,
          symbol: inst.symbol,
          price: chart.regularMarketPrice,
          changePct24h,
          high24h: chart.high24h,
          low24h: chart.low24h,
          source: `Yahoo Finance (${ySym})`,
          delayed: true,
          delayNote: 'Forex/Gold data: ~15–20 s delayed (free source)',
        };
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Yahoo ${ySym} failed`);
      }
    }

    throw new Error(`All quote providers failed for ${inst.id}: ${errors.join(' | ')}`);
  });

  return {
    ...data,
    fetchedAt: storedAt,
  };
}

export async function getUsdInrRate(): Promise<FxRateResult> {
  const { data, cached, stale, storedAt } = await withCacheAndDedupe(
    'fx:USDINR',
    10 * 60_000,
    async () => {
      const errors: string[] = [];
      try {
        const rate = await timedCall('open-er-api', fetchUsdInrFromOpenEr);
        return { rate, source: 'open.er-api.com' };
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'open-er-api failed');
      }

      try {
        const rate = await timedCall('frankfurter', fetchUsdInrFromFrankfurter);
        return { rate, source: 'Frankfurter (ECB)' };
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'frankfurter failed');
      }

      try {
        const rate = await timedCall('yahoo', fetchUsdInrFromYahoo);
        return { rate, source: 'Yahoo Finance (INR=X)' };
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'yahoo INR=X failed');
      }

      throw new Error(`All USD/INR providers failed: ${errors.join(' | ')}`);
    }
  );

  return {
    pair: 'USD/INR',
    rate: data.rate,
    source: data.source,
    fetchedAt: storedAt,
    cached,
    stale,
  };
}
