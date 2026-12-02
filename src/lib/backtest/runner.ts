import { InstrumentDefinition } from '@config/instruments';
import { StrategyConfig } from '@config/strategy';
import { closeTradeManually, evaluateTradeOnCandle } from '../paper/fills';
import { createInitialAccountState, getDailyAccountContext, openPaperTrade } from '../paper/account';
import { computePortfolioStats } from '../paper/stats';
import { PaperAccountState, PaperTrade, PortfolioStats } from '../paper/types';
import { evaluateAmdDay } from '../strategy/stateMachine';
import { getDaySessionBounds } from '../strategy/sessions';
import { Candle, StrategyEvaluation } from '../strategy/types';
import { addCoins } from '../utils/money';
import { getUtcDateKey } from '../utils/time';

export interface BacktestDayResult {
  utcDateKey: string;
  evaluation: StrategyEvaluation;
  trade: PaperTrade | null;
  dayStartMs: number;
  dayEndMs: number;
}

export interface BacktestResult {
  instrumentId: string;
  symbol: string;
  daysAnalyzed: number;
  setupsTriggered: number;
  sampleSizeWarning: boolean;
  startingBalanceCoins: number;
  endingBalanceCoins: number;
  usdInrRate: number;
  stats: PortfolioStats;
  trades: PaperTrade[];
  days: BacktestDayResult[];
}

/**
 * Runs the pure AMD strategy & paper trading fill engine over historical candles.
 */
export function runBacktest(params: {
  instrument: InstrumentDefinition;
  candles: Candle[];
  config: StrategyConfig;
  startingBalanceCoins?: number;
  riskPctPerTrade?: number;
  usdInrRate?: number;
  slippagePct?: number;
}): BacktestResult {
  const {
    instrument,
    candles,
    config,
    startingBalanceCoins = 100_000,
    riskPctPerTrade = 1.0,
    usdInrRate = 84.5,
    slippagePct = instrument.defaultSlippagePct,
  } = params;

  const sorted = [...candles].sort((a, b) => a.time - b.time);
  let account: PaperAccountState = {
    ...createInitialAccountState(startingBalanceCoins),
    riskPctPerTrade,
    maxDailyLossPct: config.maxDailyLossPct,
    usdInrRate,
  };

  const dayKeySet = new Set<string>();
  for (const c of sorted) {
    dayKeySet.add(getUtcDateKey(c.time));
  }
  const dayKeys = Array.from(dayKeySet).sort();

  const dayResults: BacktestDayResult[] = [];
  const allTrades: PaperTrade[] = [];

  for (const dayKey of dayKeys) {
    const bounds = getDaySessionBounds(dayKey, config);
    const dayCandles = sorted.filter(
      (c) => c.time >= bounds.asiaStartMs && c.time < bounds.nyEndMs
    );
    if (dayCandles.length === 0) continue;

    // Context candles include prior day for ATR & PDH/PDL
    const contextCandles = sorted.filter((c) => c.time < bounds.nyEndMs);
    const entryWindowCandles = dayCandles.filter(
      (c) => c.time >= bounds.nyEntryStartMs && c.time < bounds.nyEntryEndMs
    );

    let dayTrade: PaperTrade | null = null;
    let finalEval: StrategyEvaluation | null = null;

    for (const candle of entryWindowCandles) {
      const ctx = getDailyAccountContext(account, instrument.id, dayKey);
      const evaluation = evaluateAmdDay({
        candles: contextCandles,
        nowMs: candle.time,
        config,
        utcDateKey: dayKey,
        accountContext: ctx,
      });
      finalEval = evaluation;

      if (evaluation.setupReady && evaluation.levels && !dayTrade) {
        try {
          const opened = openPaperTrade({
            account,
            instrument,
            levels: evaluation.levels,
            utcDateKey: dayKey,
            openedAt: candle.time,
            usdInrRate,
            slippagePct,
            config,
            notes: `Backtest ${evaluation.entrySignal?.mode ?? 'BOS'}`,
          });
          account = opened.account;
          dayTrade = opened.trade;
          break;
        } catch {
          // Position size rounded to zero; skip
        }
      }

      if (evaluation.state === 'INVALIDATED') {
        break;
      }
    }

    if (!finalEval) {
      const evalTime = Math.min(bounds.nyEndMs - 1, dayCandles[dayCandles.length - 1]!.time);
      finalEval = evaluateAmdDay({
        candles: contextCandles,
        nowMs: evalTime,
        config,
        utcDateKey: dayKey,
        accountContext: getDailyAccountContext(account, instrument.id, dayKey),
      });
    }

    // Simulate candle-by-candle fills for any opened trade through end of NY session
    if (dayTrade) {
      const postEntryCandles = dayCandles.filter((c) => c.time > dayTrade!.openedAt);
      for (const c of postEntryCandles) {
        const res = evaluateTradeOnCandle(dayTrade, c, usdInrRate, config);
        dayTrade = res.trade;
        if (res.balanceDeltaCoins !== 0) {
          account = {
            ...account,
            balanceCoins: addCoins(account.balanceCoins, res.balanceDeltaCoins),
          };
        }
        if (dayTrade.status === 'CLOSED') break;
      }

      if (dayTrade.status !== 'CLOSED') {
        const lastCandle = dayCandles[dayCandles.length - 1]!;
        const closed = closeTradeManually(
          dayTrade,
          lastCandle.close,
          lastCandle.time,
          usdInrRate,
          'SESSION_END'
        );
        dayTrade = closed.trade;
        account = {
          ...account,
          balanceCoins: addCoins(account.balanceCoins, closed.balanceDeltaCoins),
        };
      }

      // Sync trade into account & results
      account = {
        ...account,
        trades: account.trades.map((t) => (t.id === dayTrade!.id ? dayTrade! : t)),
      };
      allTrades.push(dayTrade);

      // Refresh evaluation at end of day showing IN_TRADE/CLOSED
      finalEval = evaluateAmdDay({
        candles: contextCandles,
        nowMs: bounds.nyEndMs - 1,
        config,
        utcDateKey: dayKey,
        accountContext: getDailyAccountContext(account, instrument.id, dayKey),
      });
    }

    dayResults.push({
      utcDateKey: dayKey,
      evaluation: finalEval,
      trade: dayTrade,
      dayStartMs: bounds.asiaStartMs,
      dayEndMs: bounds.nyEndMs,
    });
  }

  const stats = computePortfolioStats(allTrades, startingBalanceCoins);

  return {
    instrumentId: instrument.id,
    symbol: instrument.symbol,
    daysAnalyzed: dayResults.length,
    setupsTriggered: allTrades.length,
    sampleSizeWarning: allTrades.length < 30,
    startingBalanceCoins,
    endingBalanceCoins: account.balanceCoins,
    usdInrRate,
    stats,
    trades: allTrades,
    days: dayResults,
  };
}
