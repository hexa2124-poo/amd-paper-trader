import { TradeDirection } from '../strategy/types';

export type OrderStatus = 'PROPOSED' | 'OPEN' | 'TP1_PARTIAL' | 'CLOSED';
export type CloseReason = 'TP' | 'SL' | 'MANUAL' | 'SESSION_END';

export interface PaperTrade {
  id: string;
  instrumentId: string;
  symbol: string;
  utcDateKey: string;
  direction: TradeDirection;
  status: OrderStatus;
  openedAt: number;
  closedAt: number | null;
  entryPrice: number;
  fillEntryPrice: number; // entry adjusted for spread/slippage
  stopLoss: number;
  initialStopLoss: number;
  tp1: number;
  tp2: number;
  quantity: number;
  remainingQuantity: number;
  riskPct: number;
  riskCoins: number;
  potentialRewardCoins: number;
  usdInrAtOpen: number;
  usdInrAtClose: number | null;
  slippagePct: number;
  tp1Hit: boolean;
  tp1FillPrice: number | null;
  realizedPnlCoins: number;
  unrealizedPnlCoins: number;
  totalPnlCoins: number;
  rMultiple: number;
  closeReason: CloseReason | null;
  closePrice: number | null;
  slMovedToBreakeven: boolean;
  notes?: string;
}

export interface PaperAccountState {
  startingBalanceCoins: number;
  balanceCoins: number; // realized equity
  riskPctPerTrade: number;
  maxDailyLossPct: number;
  usdInrRate: number;
  trades: PaperTrade[];
  lastUpdatedAt: number;
}

export interface SizingPreview {
  quantity: number;
  riskCoins: number;
  potentialRewardTp1Coins: number;
  potentialRewardTp2Coins: number;
  potentialRewardWeightedCoins: number;
  notionalUsd: number;
  notionalInrCoins: number;
  slDistanceUsd: number;
  slDistanceInrCoins: number;
  fillEntryPrice: number;
}

export interface PortfolioStats {
  totalTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRatePct: number;
  avgR: number;
  expectancyCoins: number;
  expectancyR: number;
  totalNetPnlCoins: number;
  grossProfitCoins: number;
  grossLossCoins: number;
  profitFactor: number;
  maxDrawdownCoins: number;
  maxDrawdownPct: number;
  equityCurve: Array<{ time: number; balanceCoins: number; tradeId: string; pnlCoins: number }>;
}
