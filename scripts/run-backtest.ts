import fs from 'node:fs';
import { getInstrumentById } from '../config/instruments';
import { DEFAULT_STRATEGY_CONFIG } from '../config/strategy';
import { summarizeBacktest } from '../src/lib/backtest/metrics';
import { runBacktest } from '../src/lib/backtest/runner';
import { getCandles, getUsdInrRate } from '../src/lib/data/router';

async function main(): Promise<void> {
  const fx = await getUsdInrRate().catch(() => ({ rate: 84.5, source: 'fallback' }));
  console.log(`Running >=30-day real-data backtests at USD/INR = ₹${fx.rate.toFixed(2)} (${fx.source})\n`);

  const ids = ['BTCUSDT', 'EURUSD', 'XAUUSD'];
  const summaries = [];

  for (const id of ids) {
    const inst = getInstrumentById(id)!;
    const candleRes = await getCandles(id, '15m', '45d');
    const bt = runBacktest({
      instrument: inst,
      candles: candleRes.candles,
      config: DEFAULT_STRATEGY_CONFIG,
      startingBalanceCoins: 100_000,
      riskPctPerTrade: 1.0,
      usdInrRate: fx.rate,
      slippagePct: inst.defaultSlippagePct,
    });
    const summary = summarizeBacktest(bt);
    summaries.push({
      ...summary,
      source: candleRes.source,
      candlesCount: candleRes.candles.length,
    });
    console.log(
      `${inst.symbol}: ${bt.daysAnalyzed} days, ${bt.setupsTriggered} setups, WinRate=${bt.stats.winRatePct}%, AvgR=${bt.stats.avgR}R, PF=${bt.stats.profitFactor}, MaxDD=${bt.stats.maxDrawdownPct}%, NetPnl=₹${bt.stats.totalNetPnlCoins}`
    );

    // Save sample fixture from real data for BTCUSDT and EURUSD if missing
    if (id === 'BTCUSDT') {
      fs.writeFileSync(
        'fixtures/btc_5m_sample.json',
        JSON.stringify(candleRes.candles.slice(-200), null, 2)
      );
    } else if (id === 'EURUSD') {
      fs.writeFileSync(
        'fixtures/eurusd_5m_sample.json',
        JSON.stringify(candleRes.candles.slice(-200), null, 2)
      );
    }
  }

  fs.writeFileSync('fixtures/backtest-latest.json', JSON.stringify(summaries, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

