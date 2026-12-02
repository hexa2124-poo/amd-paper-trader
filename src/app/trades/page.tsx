'use client';

import React from 'react';
import { EquityCurve } from '@/components/trades/EquityCurve';
import { HistoryTable } from '@/components/trades/HistoryTable';
import { PositionsTable } from '@/components/trades/PositionsTable';
import { StatsCards } from '@/components/trades/StatsCards';
import { usePaperAccount } from '@/hooks/usePaperAccount';
import { PaperTrade } from '@/lib/paper/types';

export default function TradesPage() {
  const { account, openTrades, closedTrades, equityCoins, stats, manualCloseTrade } =
    usePaperAccount();

  const handleClose = async (trade: PaperTrade) => {
    try {
      const res = await fetch(`/api/quote?symbol=${encodeURIComponent(trade.instrumentId)}`);
      if (res.ok) {
        const q = (await res.json()) as { price?: number };
        if (typeof q.price === 'number') {
          await manualCloseTrade(trade.id, q.price);
          return;
        }
      }
    } catch {
      // Fallback to fill price if offline
    }
    await manualCloseTrade(trade.id, trade.fillEntryPrice);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Paper Trades & Performance</h1>
          <p className="text-xs text-muted-foreground">
            1 Coin = ₹1 (INR) • Active FX Rate: ₹{account.usdInrRate.toFixed(2)} / USD
          </p>
        </div>
      </div>

      <StatsCards
        stats={stats}
        balanceCoins={account.balanceCoins}
        equityCoins={equityCoins}
      />

      <EquityCurve
        curve={stats.equityCurve}
        startingBalanceCoins={account.startingBalanceCoins}
      />

      <PositionsTable trades={openTrades} onClose={handleClose} />

      <HistoryTable trades={closedTrades} />
    </div>
  );
}

