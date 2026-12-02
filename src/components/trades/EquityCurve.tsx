'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PortfolioStats } from '@/lib/paper/types';
import { formatCoinsInr } from '@/lib/utils/money';

export function EquityCurve({
  curve,
  startingBalanceCoins,
}: {
  curve: PortfolioStats['equityCurve'];
  startingBalanceCoins: number;
}) {
  const points = [
    { balanceCoins: startingBalanceCoins },
    ...curve.map((c) => ({ balanceCoins: c.balanceCoins })),
  ];

  const values = points.map((p) => p.balanceCoins);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);

  const width = 600;
  const height = 180;
  const pad = 16;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((p.balanceCoins - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const latest = values[values.length - 1] ?? startingBalanceCoins;
  const isUp = latest >= startingBalanceCoins;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle>Equity Curve (Coins / INR)</CardTitle>
        <span className={`text-xs font-bold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
          {formatCoinsInr(latest)}
        </span>
      </CardHeader>
      <CardContent>
        {curve.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">
            Equity curve will plot once trades are closed.
          </p>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-44 w-full overflow-visible"
            role="img"
            aria-label="Account equity curve"
          >
            <polyline
              fill="none"
              stroke={isUp ? '#10b981' : '#f43f5e'}
              strokeWidth="2.5"
              points={coords.join(' ')}
            />
          </svg>
        )}
      </CardContent>
    </Card>
  );
}

