'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { PortfolioStats } from '@/lib/paper/types';
import { formatCoinsInr } from '@/lib/utils/money';

export function StatsCards({
  stats,
  balanceCoins,
  equityCoins,
}: {
  stats: PortfolioStats;
  balanceCoins: number;
  equityCoins: number;
}) {
  const items = [
    {
      label: 'Account Balance',
      value: formatCoinsInr(balanceCoins),
      sub: `Equity: ${formatCoinsInr(equityCoins)}`,
    },
    {
      label: 'Win Rate',
      value: `${stats.winRatePct.toFixed(1)}%`,
      sub: `${stats.wins}W / ${stats.losses}L (${stats.totalTrades} closed)`,
    },
    {
      label: 'Avg R / Profit Factor',
      value: `${stats.avgR >= 0 ? '+' : ''}${stats.avgR.toFixed(2)}R`,
      sub: `PF: ${stats.profitFactor.toFixed(2)}`,
    },
    {
      label: 'Max Drawdown',
      value: `${stats.maxDrawdownPct.toFixed(2)}%`,
      sub: formatCoinsInr(stats.maxDrawdownCoins),
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => (
        <Card key={item.label}>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className="mt-1 text-lg font-bold text-foreground">{item.value}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{item.sub}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
