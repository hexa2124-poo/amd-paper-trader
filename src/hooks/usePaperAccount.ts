'use client';

import { useMemo } from 'react';
import { computePortfolioStats } from '@/lib/paper';
import { addCoins } from '@/lib/utils/money';
import { useAppStore } from './useAppStore';

export function usePaperAccount() {
  const account = useAppStore((s) => s.account);
  const strategyConfig = useAppStore((s) => s.strategyConfig);
  const usdInrSource = useAppStore((s) => s.usdInrSource);
  const usdInrUpdatedAt = useAppStore((s) => s.usdInrUpdatedAt);
  const takePaperTrade = useAppStore((s) => s.takePaperTrade);
  const manualCloseTrade = useAppStore((s) => s.manualCloseTrade);
  const resetAccount = useAppStore((s) => s.resetAccount);

  const openTrades = useMemo(
    () => account.trades.filter((t) => t.status === 'OPEN' || t.status === 'TP1_PARTIAL'),
    [account.trades]
  );

  const closedTrades = useMemo(
    () => account.trades.filter((t) => t.status === 'CLOSED'),
    [account.trades]
  );

  const unrealizedPnlCoins = useMemo(
    () => openTrades.reduce((acc, t) => addCoins(acc, t.unrealizedPnlCoins), 0),
    [openTrades]
  );

  const equityCoins = useMemo(
    () => addCoins(account.balanceCoins, unrealizedPnlCoins),
    [account.balanceCoins, unrealizedPnlCoins]
  );

  const stats = useMemo(
    () => computePortfolioStats(account.trades, account.startingBalanceCoins),
    [account.trades, account.startingBalanceCoins]
  );

  return {
    account,
    strategyConfig,
    usdInrSource,
    usdInrUpdatedAt,
    openTrades,
    closedTrades,
    unrealizedPnlCoins,
    equityCoins,
    stats,
    takePaperTrade,
    manualCloseTrade,
    resetAccount,
  };
}
