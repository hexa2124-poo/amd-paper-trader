import { getCandles, getQuote, getUsdInrRate, getProviderHealthReport } from '../src/lib/data/router';
import { Candle } from '../src/lib/strategy/types';

function assertOhlcSanity(candles: Candle[], label: string): void {
  if (candles.length === 0) {
    throw new Error(`${label}: candles array is empty`);
  }
  for (const c of candles) {
    if (c.low > c.open || c.low > c.close || c.high < c.open || c.high < c.close || c.low > c.high) {
      throw new Error(`${label}: OHLC sanity failed at ${new Date(c.time).toISOString()}`);
    }
  }
}

async function run(): Promise<void> {
  console.log('=== AMD Paper Trader: Live Network Smoke Test ===\n');
  const now = Date.now();

  const fx = await getUsdInrRate();
  if (fx.rate < 50 || fx.rate > 150) {
    throw new Error(`USD/INR out of bounds: ${fx.rate}`);
  }
  console.log(`[PASS] USD/INR = ₹${fx.rate.toFixed(2)} (source: ${fx.source})`);

  const targets = [
    { id: 'BTCUSDT', maxAgeMs: 15 * 60_000 },
    { id: 'EURUSD', maxAgeMs: 72 * 3600_000 }, // allows weekends/holidays
    { id: 'XAUUSD', maxAgeMs: 72 * 3600_000 },
  ];

  for (const t of targets) {
    const res = await getCandles(t.id, '5m', '5d');
    assertOhlcSanity(res.candles, t.id);
    const last = res.candles[res.candles.length - 1]!;
    const ageMs = now - last.time;
    if (ageMs > t.maxAgeMs) {
      throw new Error(`${t.id} latest candle too stale (${Math.round(ageMs / 60_000)}m old)`);
    }
    const quote = await getQuote(t.id);
    console.log(
      `[PASS] ${t.id}: ${res.candles.length} candles | Price ${quote.price} | Source: ${res.source} | Latest bar age: ${Math.round(ageMs / 1000)}s`
    );
  }

  console.log('\nProvider Health:', JSON.stringify(getProviderHealthReport(), null, 2));
}

run().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});

