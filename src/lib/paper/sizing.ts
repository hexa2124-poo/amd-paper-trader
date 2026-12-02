import Decimal from 'decimal.js';
import { TradeDirection } from '../strategy/types';
import { roundCoins } from '../utils/money';
import { SizingPreview } from './types';

Decimal.set({ precision: 24, rounding: Decimal.ROUND_HALF_UP });

/**
 * Applies half-spread / slippage to entry or exit execution price.
 * Entry: LONG pays higher, SHORT sells lower.
 * Exit: LONG sells lower, SHORT buys higher.
 */
export function applySlippage(
  price: number,
  direction: TradeDirection,
  side: 'ENTRY' | 'EXIT',
  slippagePct: number
): number {
  const p = new Decimal(price);
  const s = new Decimal(Math.max(0, slippagePct));
  const worseHigher =
    (direction === 'LONG' && side === 'ENTRY') ||
    (direction === 'SHORT' && side === 'EXIT');
  const factor = worseHigher ? new Decimal(1).plus(s) : new Decimal(1).minus(s);
  return p.times(factor).toNumber();
}

/**
 * Computes exact position sizing in Coins (INR) given account balance, risk %, SL distance, and USD/INR rate.
 */
export function calculatePositionSizing(params: {
  balanceCoins: number;
  riskPct: number;
  direction: TradeDirection;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  usdInrRate: number;
  slippagePct: number;
  qtyDecimals: number;
  partialTp1: boolean;
  tp1ClosePct: number;
}): SizingPreview {
  const {
    balanceCoins,
    riskPct,
    direction,
    entryPrice,
    stopLoss,
    tp1,
    tp2,
    usdInrRate,
    slippagePct,
    qtyDecimals,
    partialTp1,
    tp1ClosePct,
  } = params;

  const safeBalance = new Decimal(Math.max(0, balanceCoins));
  const safeRiskPct = new Decimal(Math.max(0.01, riskPct)).div(100);
  const targetRiskCoins = safeBalance.times(safeRiskPct);

  const fillEntry = applySlippage(entryPrice, direction, 'ENTRY', slippagePct);
  const slExitWithSlip = applySlippage(stopLoss, direction, 'EXIT', slippagePct);
  const slDistUsd = new Decimal(fillEntry).minus(slExitWithSlip).abs();
  const safeUsdInr = new Decimal(Math.max(1, usdInrRate));

  if (slDistUsd.lte(0) || safeBalance.lte(0)) {
    return {
      quantity: 0,
      riskCoins: 0,
      potentialRewardTp1Coins: 0,
      potentialRewardTp2Coins: 0,
      potentialRewardWeightedCoins: 0,
      notionalUsd: 0,
      notionalInrCoins: 0,
      slDistanceUsd: 0,
      slDistanceInrCoins: 0,
      fillEntryPrice: fillEntry,
    };
  }

  const slDistInrPerUnit = slDistUsd.times(safeUsdInr);
  const rawQty = targetRiskCoins.div(slDistInrPerUnit);
  const quantity = rawQty.toDecimalPlaces(qtyDecimals, Decimal.ROUND_DOWN).toNumber();

  const qtyDec = new Decimal(quantity);
  const actualRiskCoins = roundCoins(qtyDec.times(slDistInrPerUnit));

  const tp1Exit = applySlippage(tp1, direction, 'EXIT', slippagePct);
  const tp2Exit = applySlippage(tp2, direction, 'EXIT', slippagePct);

  const tp1DeltaUsd =
    direction === 'LONG'
      ? new Decimal(tp1Exit).minus(fillEntry)
      : new Decimal(fillEntry).minus(tp1Exit);
  const tp2DeltaUsd =
    direction === 'LONG'
      ? new Decimal(tp2Exit).minus(fillEntry)
      : new Decimal(fillEntry).minus(tp2Exit);

  const rewardTp1Coins = roundCoins(qtyDec.times(tp1DeltaUsd).times(safeUsdInr));
  const rewardTp2Coins = roundCoins(qtyDec.times(tp2DeltaUsd).times(safeUsdInr));

  const weightedRewardCoins = partialTp1
    ? roundCoins(
        new Decimal(rewardTp1Coins)
          .times(tp1ClosePct)
          .plus(new Decimal(rewardTp2Coins).times(1 - tp1ClosePct))
      )
    : rewardTp2Coins;

  const notionalUsd = qtyDec.times(fillEntry).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  const notionalInrCoins = roundCoins(new Decimal(notionalUsd).times(safeUsdInr));

  return {
    quantity,
    riskCoins: actualRiskCoins,
    potentialRewardTp1Coins: rewardTp1Coins,
    potentialRewardTp2Coins: rewardTp2Coins,
    potentialRewardWeightedCoins: weightedRewardCoins,
    notionalUsd,
    notionalInrCoins,
    slDistanceUsd: slDistUsd.toNumber(),
    slDistanceInrCoins: roundCoins(slDistInrPerUnit),
    fillEntryPrice: fillEntry,
  };
}
