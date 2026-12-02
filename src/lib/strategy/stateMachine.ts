import { StrategyConfig } from '@config/strategy';
import { getUtcDateKey } from '../utils/time';
import { computeAsiaRange } from './asiaRange';
import { getLatestAtr } from './atr';
import { detectEntrySignal } from './entryModes';
import { calculateLevels } from './levels';
import { detectReclaim } from './reclaim';
import { partitionCandlesForDay } from './sessions';
import { detectLondonSweep } from './sweepDetector';
import {
  AmdPhase,
  Candle,
  DailyAccountContext,
  FilterCheck,
  StrategyEvaluation,
  StrategyState,
} from './types';
import { computeVolumeProfile } from './volumeProfile';

const DEFAULT_ACCOUNT_CONTEXT: DailyAccountContext = {
  tradesTakenTodayForInstrument: 0,
  dailyPnlCoins: 0,
  dayStartBalanceCoins: 100_000,
  hasOpenTradeForInstrument: false,
  hasClosedTradeTodayForInstrument: false,
};

/**
 * Pure AMD strategy state machine evaluator for a given UTC day and candle history.
 * Used identically across Live Dashboard, Replay, Backtest, Server Cron, and Unit Tests.
 */
export function evaluateAmdDay(params: {
  candles: Candle[];
  nowMs: number;
  config: StrategyConfig;
  utcDateKey?: string;
  accountContext?: DailyAccountContext;
}): StrategyEvaluation {
  const { candles, nowMs, config } = params;
  const utcDateKey = params.utcDateKey ?? getUtcDateKey(nowMs);
  const accountCtx = params.accountContext ?? DEFAULT_ACCOUNT_CONTEXT;

  const sortedCandles = [...candles].sort((a, b) => a.time - b.time);
  const upToNow = sortedCandles.filter((c) => c.time <= nowMs);
  const partitioned = partitionCandlesForDay(upToNow, utcDateKey, config);
  const { bounds, asiaCandles, londonCandles, nyEntryCandles, postAsiaCandles } = partitioned;

  const candlesUpToAsiaEnd = upToNow.filter((c) => c.time < bounds.asiaEndMs);
  const atrAtAsiaLock = getLatestAtr(candlesUpToAsiaEnd, config.atrPeriod);
  const currentAtr = getLatestAtr(upToNow, config.atrPeriod) || atrAtAsiaLock;

  const filters: FilterCheck[] = [];

  // Risk guard checks
  const maxDailyLossCoins = (accountCtx.dayStartBalanceCoins * config.maxDailyLossPct) / 100;
  const dailyLossLimitHit = accountCtx.dailyPnlCoins <= -Math.abs(maxDailyLossCoins);
  const maxTradesReached =
    accountCtx.tradesTakenTodayForInstrument >= config.maxTradesPerInstrumentPerDay;

  filters.push({
    id: 'daily_loss',
    label: `Daily loss limit (< ${config.maxDailyLossPct}%)`,
    passed: !dailyLossLimitHit,
    detail: dailyLossLimitHit
      ? `Blocked: daily loss limit (${maxDailyLossCoins.toFixed(0)} Coins) reached`
      : 'Within daily risk limit',
  });

  filters.push({
    id: 'max_trades',
    label: `Max ${config.maxTradesPerInstrumentPerDay} trade/day`,
    passed: !maxTradesReached,
    detail: maxTradesReached
      ? `Already took ${accountCtx.tradesTakenTodayForInstrument} trade today`
      : 'Available for today',
  });

  // Step 1: Accumulation (Asia)
  const asiaRange = computeAsiaRange(asiaCandles, atrAtAsiaLock, config);
  const volumeProfile =
    asiaCandles.length > 0
      ? computeVolumeProfile(asiaCandles, config.volumeProfileBins, config.valueAreaPct)
      : null;

  if (nowMs < bounds.asiaEndMs) {
    filters.push({
      id: 'asia_range',
      label: 'Asia session range locked',
      passed: false,
      detail: `Accumulating Asia candles (${asiaCandles.length} so far)`,
    });
    return {
      utcDateKey,
      state: 'WAITING_ASIA',
      phase: 'ACCUMULATION',
      direction: null,
      sessionBounds: bounds,
      atr: currentAtr,
      previousDayHigh: partitioned.previousDayHigh,
      previousDayLow: partitioned.previousDayLow,
      asiaRange,
      volumeProfile,
      sweep: null,
      reclaim: null,
      entrySignal: null,
      levels: null,
      filters,
      skipReason: null,
      setupReady: false,
    };
  }

  if (!asiaRange || !asiaRange.isValid || !volumeProfile) {
    const reason = asiaRange?.invalidReason ?? 'No Asia session candles available';
    filters.push({
      id: 'asia_range',
      label: 'Valid Asia range (ATR bounds)',
      passed: false,
      detail: reason,
    });
    return {
      utcDateKey,
      state: 'INVALIDATED',
      phase: 'STANDBY',
      direction: null,
      sessionBounds: bounds,
      atr: currentAtr,
      previousDayHigh: partitioned.previousDayHigh,
      previousDayLow: partitioned.previousDayLow,
      asiaRange,
      volumeProfile,
      sweep: null,
      reclaim: null,
      entrySignal: null,
      levels: null,
      filters,
      skipReason: reason,
      setupReady: false,
    };
  }

  filters.push({
    id: 'asia_range',
    label: 'Valid Asia range (ATR bounds)',
    passed: true,
    detail: `Height ${asiaRange.heightInAtr.toFixed(2)}x ATR (${asiaRange.candleCount} candles)`,
  });

  // Step 2: Manipulation (London sweep)
  const sweepResult = detectLondonSweep(londonCandles, asiaRange, config);
  if (sweepResult.invalidReason) {
    filters.push({
      id: 'london_sweep',
      label: 'London liquidity sweep',
      passed: false,
      detail: sweepResult.invalidReason,
    });
    return {
      utcDateKey,
      state: 'INVALIDATED',
      phase: 'MANIPULATION',
      direction: null,
      sessionBounds: bounds,
      atr: currentAtr,
      previousDayHigh: partitioned.previousDayHigh,
      previousDayLow: partitioned.previousDayLow,
      asiaRange,
      volumeProfile,
      sweep: null,
      reclaim: null,
      entrySignal: null,
      levels: null,
      filters,
      skipReason: sweepResult.invalidReason,
      setupReady: false,
    };
  }

  const sweep = sweepResult.sweep;
  if (!sweep) {
    const londonOver = nowMs >= bounds.londonEndMs;
    const reason = londonOver ? 'No London sweep beyond Asia High/Low' : null;
    filters.push({
      id: 'london_sweep',
      label: 'London liquidity sweep',
      passed: false,
      detail: reason ?? 'Watching London for sweep beyond Asia range',
    });
    return {
      utcDateKey,
      state: londonOver ? 'INVALIDATED' : 'ASIA_RANGE_LOCKED',
      phase: londonOver ? 'STANDBY' : 'MANIPULATION',
      direction: null,
      sessionBounds: bounds,
      atr: currentAtr,
      previousDayHigh: partitioned.previousDayHigh,
      previousDayLow: partitioned.previousDayLow,
      asiaRange,
      volumeProfile,
      sweep: null,
      reclaim: null,
      entrySignal: null,
      levels: null,
      filters,
      skipReason: reason,
      setupReady: false,
    };
  }

  filters.push({
    id: 'london_sweep',
    label: 'London liquidity sweep',
    passed: true,
    detail: `${sweep.direction === 'LONG' ? 'Swept Asia Low' : 'Swept Asia High'} by ${(sweep.breachPctOfRange * 100).toFixed(1)}% (${sweep.breachInAtr.toFixed(2)}x ATR)`,
  });

  // Step 3: Reclaim confirmation (close back inside Asia range)
  const reclaim = detectReclaim(postAsiaCandles, asiaRange, sweep, bounds.nyEntryEndMs);
  if (!reclaim) {
    const windowOver = nowMs >= bounds.nyEntryEndMs;
    const reason = windowOver ? 'No reclaim back inside Asia range (possible real breakout)' : null;
    filters.push({
      id: 'reclaim',
      label: 'Price reclaimed inside Asia range',
      passed: false,
      detail: reason ?? 'Waiting for candle close back inside Asia range',
    });
    return {
      utcDateKey,
      state: windowOver ? 'INVALIDATED' : 'LONDON_SWEEP_DETECTED',
      phase: 'MANIPULATION',
      direction: sweep.direction,
      sessionBounds: bounds,
      atr: currentAtr,
      previousDayHigh: partitioned.previousDayHigh,
      previousDayLow: partitioned.previousDayLow,
      asiaRange,
      volumeProfile,
      sweep,
      reclaim: null,
      entrySignal: null,
      levels: null,
      filters,
      skipReason: reason,
      setupReady: false,
    };
  }

  filters.push({
    id: 'reclaim',
    label: 'Price reclaimed inside Asia range',
    passed: true,
    detail: `Confirmed ${reclaim.direction} reclaim at ${reclaim.reclaimPrice.toFixed(4)}`,
  });

  // Step 4: Distribution (NY Entry Window)
  const inEntryWindow = nowMs >= bounds.nyEntryStartMs && nowMs < bounds.nyEntryEndMs;
  const entryWindowClosed = nowMs >= bounds.nyEntryEndMs;

  if (accountCtx.hasOpenTradeForInstrument) {
    filters.push({
      id: 'entry_window',
      label: 'NY entry trigger & R:R check',
      passed: true,
      detail: 'Position currently open',
    });
  } else if (accountCtx.hasClosedTradeTodayForInstrument) {
    filters.push({
      id: 'entry_window',
      label: 'NY entry trigger & R:R check',
      passed: true,
      detail: 'Trade completed for today',
    });
  }

  const entrySignal = detectEntrySignal(
    postAsiaCandles,
    nyEntryCandles,
    asiaRange,
    volumeProfile,
    sweep,
    reclaim,
    currentAtr,
    config
  );

  let levels = null;
  let levelsRejectReason: string | null = null;
  if (entrySignal) {
    const res = calculateLevels({
      direction: entrySignal.direction,
      entryPrice: entrySignal.entryPrice,
      asiaRange,
      volumeProfile,
      sweep,
      atr: currentAtr,
      previousDayHigh: partitioned.previousDayHigh,
      previousDayLow: partitioned.previousDayLow,
      config,
    });
    levels = res.levels;
    levelsRejectReason = res.rejectReason;
  }

  let state: StrategyState;
  let phase: AmdPhase = 'DISTRIBUTION';
  let skipReason: string | null = null;

  if (accountCtx.hasOpenTradeForInstrument) {
    state = 'IN_TRADE';
  } else if (accountCtx.hasClosedTradeTodayForInstrument) {
    state = 'CLOSED';
  } else if (dailyLossLimitHit || maxTradesReached) {
    state = 'INVALIDATED';
    skipReason = dailyLossLimitHit
      ? `Daily loss limit (${config.maxDailyLossPct}%) reached`
      : `Max ${config.maxTradesPerInstrumentPerDay} trade/day reached`;
  } else if (!inEntryWindow && !entryWindowClosed) {
    state = 'RECLAIM_CONFIRMED';
    phase = 'MANIPULATION';
  } else if (entrySignal && levels && levels.meetsMinRR) {
    state = 'ENTRY_WINDOW';
  } else if (entrySignal && levelsRejectReason) {
    state = 'INVALIDATED';
    skipReason = levelsRejectReason;
  } else if (entryWindowClosed) {
    state = 'INVALIDATED';
    skipReason = 'NY entry window closed without valid entry trigger';
  } else {
    state = 'ENTRY_WINDOW';
  }

  if (!accountCtx.hasOpenTradeForInstrument && !accountCtx.hasClosedTradeTodayForInstrument) {
    filters.push({
      id: 'entry_trigger',
      label: `NY entry (${config.entryMode})`,
      passed: Boolean(entrySignal),
      detail: entrySignal
        ? entrySignal.reason
        : inEntryWindow
          ? `Watching NY window for ${config.entryMode} trigger`
          : entryWindowClosed
            ? 'NY entry window ended'
            : 'Waiting for NY entry window to open',
    });

    filters.push({
      id: 'min_rr',
      label: `Min Reward:Risk (>= ${config.minRR.toFixed(1)}R)`,
      passed: Boolean(levels && levels.meetsMinRR),
      detail: levels
        ? `Effective R:R = ${levels.effectiveRR.toFixed(2)}R (TP1 ${levels.rrTp1.toFixed(2)}R, TP2 ${levels.rrTp2.toFixed(2)}R)`
        : 'Pending entry trigger',
    });
  }

  const setupReady =
    state === 'ENTRY_WINDOW' &&
    Boolean(entrySignal) &&
    Boolean(levels?.meetsMinRR) &&
    !dailyLossLimitHit &&
    !maxTradesReached &&
    !accountCtx.hasOpenTradeForInstrument &&
    !accountCtx.hasClosedTradeTodayForInstrument;

  return {
    utcDateKey,
    state,
    phase,
    direction: sweep.direction,
    sessionBounds: bounds,
    atr: currentAtr,
    previousDayHigh: partitioned.previousDayHigh,
    previousDayLow: partitioned.previousDayLow,
    asiaRange,
    volumeProfile,
    sweep,
    reclaim,
    entrySignal,
    levels,
    filters,
    skipReason,
    setupReady,
  };
}
