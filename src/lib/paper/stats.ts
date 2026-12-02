import Decimal from 'decimal.js';
import { addCoins, roundCoins } from '../utils/money';
import { PaperTrade, PortfolioStats } from './types';

export function computePortfolioStats(
  trades: PaperTrade[],
  startingBalanceCoins: number
): PortfolioStats {
  const closed = trades
    .filter((t) => t.status === 'CLOSED')
    .sort((a, b) => (a.closedAt ?? a.openedAt) - (b.closedAt ?? b.openedAt));

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let totalR = 0;
  let netPnl = 0;

  let equity = startingBalanceCoins;
  let peakEquity = startingBalanceCoins;
  let maxDrawdownCoins = 0;
  let maxDrawdownPct = 0;

  const equityCurve: PortfolioStats['equityCurve'] = [];

  for (const t of closed) {
    const pnl = roundCoins(t.totalPnlCoins);
    netPnl = addCoins(netPnl, pnl);
    totalR += t.rMultiple;

    if (pnl > 0.01) {
      wins += 1;
      grossProfit = addCoins(grossProfit, pnl);
    } else if (pnl < -0.01) {
      losses += 1;
      grossLoss = addCoins(grossLoss, Math.abs(pnl));
    } else {
      breakevens += 1;
    }

    equity = addCoins(equity, pnl);
    if (equity > peakEquity) peakEquity = equity;

    const dd = Math.max(0, roundCoins(peakEquity - equity));
    if (dd > maxDrawdownCoins) {
      maxDrawdownCoins = dd;
      maxDrawdownPct =
        peakEquity > 0
          ? new Decimal(dd).div(peakEquity).times(100).toDecimalPlaces(2).toNumber()
          : 0;
    }

    equityCurve.push({
      time: t.closedAt ?? t.openedAt,
      balanceCoins: equity,
      tradeId: t.id,
      pnlCoins: pnl,
    });
  }

  const totalTrades = closed.length;
  const winRatePct =
    totalTrades > 0
      ? new Decimal(wins).div(totalTrades).times(100).toDecimalPlaces(2).toNumber()
      : 0;
  const avgR =
    totalTrades > 0 ? new Decimal(totalR).div(totalTrades).toDecimalPlaces(2).toNumber() : 0;
  const expectancyCoins =
    totalTrades > 0 ? new Decimal(netPnl).div(totalTrades).toDecimalPlaces(2).toNumber() : 0;

  const profitFactor =
    grossLoss > 0
      ? new Decimal(grossProfit).div(grossLoss).toDecimalPlaces(2).toNumber()
      : grossProfit > 0
        ? 99.99
        : 0;

  return {
    totalTrades,
    wins,
    losses,
    breakevens,
    winRatePct,
    avgR,
    expectancyCoins,
    expectancyR: avgR,
    totalNetPnlCoins: netPnl,
    grossProfitCoins: grossProfit,
    grossLossCoins: grossLoss,
    profitFactor,
    maxDrawdownCoins,
    maxDrawdownPct,
    equityCurve,
  };
}
