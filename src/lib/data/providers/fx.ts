import { fetchWithTimeoutAndRetry, UpstreamFetchError } from '../normalize';
import { fetchYahooChart } from './yahoo';

export async function fetchUsdInrFromOpenEr(): Promise<number> {
  const url = 'https://open.er-api.com/v6/latest/USD';
  const res = await fetchWithTimeoutAndRetry(url, 'open-er-api', { timeoutMs: 8000, retries: 1 });
  const data = (await res.json()) as {
    result?: string;
    rates?: Record<string, number>;
  };

  const inr = data.rates?.INR;
  if (data.result !== 'success' || typeof inr !== 'number' || !Number.isFinite(inr)) {
    throw new UpstreamFetchError('open.er-api missing INR rate', 'open-er-api');
  }
  return inr;
}

export async function fetchUsdInrFromFrankfurter(): Promise<number> {
  const url = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR';
  const res = await fetchWithTimeoutAndRetry(url, 'frankfurter', { timeoutMs: 8000, retries: 1 });
  const data = (await res.json()) as {
    rates?: Record<string, number>;
  };

  const inr = data.rates?.INR;
  if (typeof inr !== 'number' || !Number.isFinite(inr)) {
    throw new UpstreamFetchError('frankfurter missing INR rate', 'frankfurter');
  }
  return inr;
}

export async function fetchUsdInrFromYahoo(): Promise<number> {
  const chart = await fetchYahooChart('INR=X', '1h', '5d');
  if (!Number.isFinite(chart.regularMarketPrice) || chart.regularMarketPrice <= 0) {
    throw new UpstreamFetchError('Yahoo INR=X invalid rate', 'yahoo');
  }
  return chart.regularMarketPrice;
}
