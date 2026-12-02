import Decimal from 'decimal.js';
import { StrategyConfig } from '@config/strategy';
import { Candle, TradeDirection } from '../strategy/types';
import { roundCoins } from '../utils/money';
import { applySlippage } from './sizing';
import { CloseReason, PaperTrade } from './types';

export interface FillEvent {
  type: 'TP1_HIT' | 'TP2_HIT' | 'SL_HIT' | 'BREAKEVEN_SL_HIT';
  price: number;
  time: number;
  realizedDeltaCoins: number;
}

export interface FillEvaluationResult {
  trade: PaperTrade;
  events: FillEvent[];
  balanceDeltaCoins: number;
}

export function computeLegPnlCoins(params: {
  direction: TradeDirection;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  usdInrRate: number;
}): number {
  const { direction, entryPrice, exitPrice, quantity, usdInrRate } = params;
  const diff =
    direction === 'LONG'
      ? new Decimal(exitPrice).minus(entryPrice)
      : new Decimal(entryPrice).minus(exitPrice);
  return roundCoins(diff.times(quantity).times(usdInrRate));
}

export function markToMarketTrade(
  trade: PaperTrade,
  markPrice: number,
  usdInrRate: number
): PaperTrade {
  if (trade.status === 'CLOSED') return trade;
  const unrealized = computeLegPnlCoins({
    direction: trade.direction,
    entryPrice: trade.fillEntryPrice,
    exitPrice: markPrice,
    quantity: trade.remainingQuantity,
    usdInrRate,
  });
  const totalPnlCoins = roundCoins(new Decimal(trade.realizedPnlCoins).plus(unrealized));
  const rMultiple =
    trade.riskCoins > 0
      ? new Decimal(totalPnlCoins).div(trade.riskCoins).toDecimalPlaces(2).toNumber()
      : 0;
  return {
    ...trade,
    unrealizedPnlCoins: unrealized,
    totalPnlCoins,
    rMultiple,
  };
}

/**
 * Evaluates a single candle against an OPEN or TP1_PARTIAL paper trade.
 * Uses high/low bounds; if both SL and TP are hit in the same candle and conservativeSlFirst is true,
 * SL takes precedence.
 */
export function evaluateTradeOnCandle(
  trade: PaperTrade,
  candle: Candle,
  usdInrRate: number,
  config: Pick<StrategyConfig, 'partialTp1' | 'tp1ClosePct' | 'moveSlToBeOnTp1' | 'conservativeSlFirst'>
): FillEvaluationResult {
  if (trade.status === 'CLOSED' || trade.status === 'PROPOSED') {
    return { trade, events: [], balanceDeltaCoins: 0 };
  }

  let updated = { ...trade };
  const events: FillEvent[] = [];
  let balanceDeltaCoins = 0;

  const isLong = updated.direction === 'LONG';
  const slTouched = isLong ? candle.low <= updated.stopLoss : candle.high >= updated.stopLoss;
  const tp1Touched =
    !updated.tp1Hit &&
    config.partialTp1 &&
    (isLong ? candle.high >= updated.tp1 : candle.low <= updated.tp1);
  const tp2Touched = isLong ? candle.high >= updated.tp2 : candle.low <= updated.tp2;

  // Conservative rule: if SL and any TP touch in the same candle, SL hits first
  if (slTouched && (config.conservativeSlFirst || (!tp1Touched && !tp2Touched))) {
    const exitPrice = applySlippage(
      updated.stopLoss,
      updated.direction,
      'EXIT',
      updated.slippagePct
    );
    const legPnl = computeLegPnlCoins({
      direction: updated.direction,
      entryPrice: updated.fillEntryPrice,
      exitPrice,
      quantity: updated.remainingQuantity,
      usdInrRate,
    });
    const realized = roundCoins(new Decimal(updated.realizedPnlCoins).plus(legPnl));
    const rMult =
      updated.riskCoins > 0
        ? new Decimal(realized).div(updated.riskCoins).toDecimalPlaces(2).toNumber()
        : 0;
    const isBe = updated.slMovedToBreakeven && Math.abs(updated.stopLoss - updated.fillEntryPrice) < 1e-8;

    events.push({
      type: isBe ? 'BREAKEVEN_SL_HIT' : 'SL_HIT',
      price: exitPrice,
      time: candle.time,
      realizedDeltaCoins: legPnl,
    });

    updated = {
      ...updated,
      status: 'CLOSED',
      closedAt: candle.time,
      remainingQuantity: 0,
      realizedPnlCoins: realized,
      unrealizedPnlCoins: 0,
      totalPnlCoins: realized,
      rMultiple: rMult,
      closeReason: 'SL',
      closePrice: exitPrice,
      usdInrAtClose: usdInrRate,
    };
    balanceDeltaCoins = roundCoins(new Decimal(balanceDeltaCoins).plus(legPnl));
    return { trade: updated, events, balanceDeltaCoins };
  }

  // Check TP1 partial exit
  if (tp1Touched && !updated.tp1Hit && config.partialTp1) {
    const closeQty = new Decimal(updated.quantity)
      .times(config.tp1ClosePct)
      .toDecimalPlaces(6, Decimal.ROUND_DOWN)
      .toNumber();
    const effectiveCloseQty = Math.min(updated.remainingQuantity, Math.max(0, closeQty));
    const tp1Exit = applySlippage(updated.tp1, updated.direction, 'EXIT', updated.slippagePct);
    const legPnl = computeLegPnlCoins({
      direction: updated.direction,
      entryPrice: updated.fillEntryPrice,
      exitPrice: tp1Exit,
      quantity: effectiveCloseQty,
      usdInrRate,
    });

    const newRemaining = new Decimal(updated.remainingQuantity).minus(effectiveCloseQty).toNumber();
    const newRealized = roundCoins(new Decimal(updated.realizedPnlCoins).plus(legPnl));

    events.push({
      type: 'TP1_HIT',
      price: tp1Exit,
      time: candle.time,
      realizedDeltaCoins: legPnl,
    });

    updated = {
      ...updated,
      status: newRemaining <= 0 ? 'CLOSED' : 'TP1_PARTIAL',
      tp1Hit: true,
      tp1FillPrice: tp1Exit,
      remainingQuantity: newRemaining,
      realizedPnlCoins: newRealized,
      stopLoss: config.moveSlToBeOnTp1 ? updated.fillEntryPrice : updated.stopLoss,
      slMovedToBreakeven: config.moveSlToBeOnTp1,
    };
    balanceDeltaCoins = roundCoins(new Decimal(balanceDeltaCoins).plus(legPnl));

    if (newRemaining <= 0) {
      const rMult =
        updated.riskCoins > 0
          ? new Decimal(newRealized).div(updated.riskCoins).toDecimalPlaces(2).toNumber()
          : 0;
      updated = {
        ...updated,
        status: 'CLOSED',
        closedAt: candle.time,
        unrealizedPnlCoins: 0,
        totalPnlCoins: newRealized,
        rMultiple: rMult,
        closeReason: 'TP',
        closePrice: tp1Exit,
        usdInrAtClose: usdInrRate,
      };
      return { trade: updated, events, balanceDeltaCoins };
    }
  }

  // Check TP2 (or full TP if partialTp1 is disabled)
  if (tp2Touched && updated.remainingQuantity > 0) {
    const tp2Exit = applySlippage(updated.tp2, updated.direction, 'EXIT', updated.slippagePct);
    const legPnl = computeLegPnlCoins({
      direction: updated.direction,
      entryPrice: updated.fillEntryPrice,
      exitPrice: tp2Exit,
      quantity: updated.remainingQuantity,
      usdInrRate,
    });
    const totalRealized = roundCoins(new Decimal(updated.realizedPnlCoins).plus(legPnl));
    const rMult =
      updated.riskCoins > 0
        ? new Decimal(totalRealized).div(updated.riskCoins).toDecimalPlaces(2).toNumber()
        : 0;

    events.push({
      type: 'TP2_HIT',
      price: tp2Exit,
      time: candle.time,
      realizedDeltaCoins: legPnl,
    });

    updated = {
      ...updated,
      status: 'CLOSED',
      closedAt: candle.time,
      remainingQuantity: 0,
      realizedPnlCoins: totalRealized,
      unrealizedPnlCoins: 0,
      totalPnlCoins: totalRealized,
      rMultiple: rMult,
      closeReason: 'TP',
      closePrice: tp2Exit,
      usdInrAtClose: usdInrRate,
    };
    balanceDeltaCoins = roundCoins(new Decimal(balanceDeltaCoins).plus(legPnl));
    return { trade: updated, events, balanceDeltaCoins };
  }

  // If neither SL nor TP triggered, update mark-to-market at candle close
  updated = markToMarketTrade(updated, candle.close, usdInrRate);
  return { trade: updated, events, balanceDeltaCoins };
}

export function closeTradeManually(
  trade: PaperTrade,
  closePrice: number,
  closeTime: number,
  usdInrRate: number,
  reason: Extract<CloseReason, 'MANUAL' | 'SESSION_END'> = 'MANUAL'
): { trade: PaperTrade; balanceDeltaCoins: number } {
  if (trade.status === 'CLOSED') {
    return { trade, balanceDeltaCoins: 0 };
  }
  const execPrice = applySlippage(closePrice, trade.direction, 'EXIT', trade.slippagePct);
  const legPnl = computeLegPnlCoins({
    direction: trade.direction,
    entryPrice: trade.fillEntryPrice,
    exitPrice: execPrice,
    quantity: trade.remainingQuantity,
    usdInrRate,
  });
  const totalRealized = roundCoins(new Decimal(trade.realizedPnlCoins).plus(legPnl));
  const rMult =
    trade.riskCoins > 0
      ? new Decimal(totalRealized).div(trade.riskCoins).toDecimalPlaces(2).toNumber()
      : 0;

  return {
    trade: {
      ...trade,
      status: 'CLOSED',
      closedAt: closeTime,
      remainingQuantity: 0,
      realizedPnlCoins: totalRealized,
      unrealizedPnlCoins: 0,
      totalPnlCoins: totalRealized,
      rMultiple: rMult,
      closeReason: reason,
      closePrice: execPrice,
      usdInrAtClose: usdInrRate,
    },
    balanceDeltaCoins: legPnl,
  };
}
