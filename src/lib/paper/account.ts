import { InstrumentDefinition } from '@config/instruments';
import { StrategyConfig } from '@config/strategy';
import { DailyAccountContext, ProposedLevels } from '../strategy/types';
import { addCoins, roundCoins } from '../utils/money';
import { calculatePositionSizing } from './sizing';
import { PaperAccountState, PaperTrade } from './types';

export function createInitialAccountState(startingBalanceCoins = 100_000): PaperAccountState {
  return {
    startingBalanceCoins: roundCoins(startingBalanceCoins),
    balanceCoins: roundCoins(startingBalanceCoins),
    riskPctPerTrade: 1.0,
    maxDailyLossPct: 3.0,
    usdInrRate: 84.5,
    trades: [],
    lastUpdatedAt: Date.now(),
  };
}

export function getDailyAccountContext(
  account: PaperAccountState,
  instrumentId: string,
  utcDateKey: string
): DailyAccountContext {
  const todayTrades = account.trades.filter((t) => t.utcDateKey === utcDateKey);
  const instTodayTrades = todayTrades.filter((t) => t.instrumentId === instrumentId);

  let dailyPnlCoins = 0;
  for (const t of todayTrades) {
    dailyPnlCoins = addCoins(dailyPnlCoins, t.totalPnlCoins);
  }

  // Day-start balance = current balance minus today's realized PnL
  let todayRealized = 0;
  for (const t of todayTrades) {
    todayRealized = addCoins(todayRealized, t.realizedPnlCoins);
  }
  const dayStartBalanceCoins = Math.max(1, addCoins(account.balanceCoins, -todayRealized));

  return {
    tradesTakenTodayForInstrument: instTodayTrades.length,
    dailyPnlCoins,
    dayStartBalanceCoins,
    hasOpenTradeForInstrument: instTodayTrades.some(
      (t) => t.status === 'OPEN' || t.status === 'TP1_PARTIAL'
    ),
    hasClosedTradeTodayForInstrument: instTodayTrades.some((t) => t.status === 'CLOSED'),
  };
}

export function openPaperTrade(params: {
  account: PaperAccountState;
  instrument: InstrumentDefinition;
  levels: ProposedLevels;
  utcDateKey: string;
  openedAt: number;
  usdInrRate: number;
  slippagePct: number;
  config: StrategyConfig;
  notes?: string;
}): { account: PaperAccountState; trade: PaperTrade } {
  const {
    account,
    instrument,
    levels,
    utcDateKey,
    openedAt,
    usdInrRate,
    slippagePct,
    config,
    notes,
  } = params;

  const sizing = calculatePositionSizing({
    balanceCoins: account.balanceCoins,
    riskPct: account.riskPctPerTrade,
    direction: levels.direction,
    entryPrice: levels.entry,
    stopLoss: levels.stopLoss,
    tp1: levels.tp1,
    tp2: levels.tp2,
    usdInrRate,
    slippagePct,
    qtyDecimals: instrument.qtyDecimals,
    partialTp1: config.partialTp1,
    tp1ClosePct: config.tp1ClosePct,
  });

  if (sizing.quantity <= 0) {
    throw new Error('Calculated position size is zero');
  }

  const trade: PaperTrade = {
    id: `${instrument.id}-${utcDateKey}-${openedAt}`,
    instrumentId: instrument.id,
    symbol: instrument.symbol,
    utcDateKey,
    direction: levels.direction,
    status: 'OPEN',
    openedAt,
    closedAt: null,
    entryPrice: levels.entry,
    fillEntryPrice: sizing.fillEntryPrice,
    stopLoss: levels.stopLoss,
    initialStopLoss: levels.stopLoss,
    tp1: levels.tp1,
    tp2: levels.tp2,
    quantity: sizing.quantity,
    remainingQuantity: sizing.quantity,
    riskPct: account.riskPctPerTrade,
    riskCoins: sizing.riskCoins,
    potentialRewardCoins: sizing.potentialRewardWeightedCoins,
    usdInrAtOpen: usdInrRate,
    usdInrAtClose: null,
    slippagePct,
    tp1Hit: false,
    tp1FillPrice: null,
    realizedPnlCoins: 0,
    unrealizedPnlCoins: 0,
    totalPnlCoins: 0,
    rMultiple: 0,
    closeReason: null,
    closePrice: null,
    slMovedToBreakeven: false,
    notes,
  };

  return {
    account: {
      ...account,
      usdInrRate,
      trades: [trade, ...account.trades],
      lastUpdatedAt: openedAt,
    },
    trade,
  };
}
