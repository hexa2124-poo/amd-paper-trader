import { BacktestResult } from './runner';

export interface BacktestSummaryRow {
  instrumentId: string;
  symbol: string;
  daysAnalyzed: number;
  setupsTriggered: number;
  winRatePct: number;
  avgR: number;
  expectancyCoins: number;
  profitFactor: number;
  maxDrawdownPct: number;
  netPnlCoins: number;
  sampleSizeWarning: boolean;
}

export function summarizeBacktest(result: BacktestResult): BacktestSummaryRow {
  return {
    instrumentId: result.instrumentId,
    symbol: result.symbol,
    daysAnalyzed: result.daysAnalyzed,
    setupsTriggered: result.setupsTriggered,
    winRatePct: result.stats.winRatePct,
    avgR: result.stats.avgR,
    expectancyCoins: result.stats.expectancyCoins,
    profitFactor: result.stats.profitFactor,
    maxDrawdownPct: result.stats.maxDrawdownPct,
    netPnlCoins: result.stats.totalNetPnlCoins,
    sampleSizeWarning: result.sampleSizeWarning,
  };
}
