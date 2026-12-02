'use client';

import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useAppStore } from '@/hooks/useAppStore';
import { formatCoinsInr } from '@/lib/utils/money';
import {
  formatCountdown,
  formatIstTime,
  formatUtcTime,
  getNextSessionCountdown,
} from '@/lib/utils/time';

export function SessionClock() {
  const strategyConfig = useAppStore((s) => s.strategyConfig);
  const account = useAppStore((s) => s.account);
  const usdInrSource = useAppStore((s) => s.usdInrSource);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (nowMs === null) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 text-xs">
        <span className="text-muted-foreground">Loading session clock...</span>
      </div>
    );
  }

  const info = getNextSessionCountdown(nowMs, strategyConfig);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Clock className="h-3.5 w-3.5 text-primary" />
        <span className="font-semibold text-foreground">{formatIstTime(nowMs)}</span>
        <span className="text-muted-foreground">({formatUtcTime(nowMs)})</span>
        <Badge
          variant={
            info.currentSession === 'ASIA'
              ? 'default'
              : info.currentSession === 'LONDON'
                ? 'warning'
                : info.currentSession === 'NEW_YORK'
                  ? 'success'
                  : 'secondary'
          }
        >
          Session: {info.currentSession.replace('_', ' ')}
        </Badge>
        <span className="text-muted-foreground">
          Next ({info.nextSession.replace('_', ' ')}):{' '}
          <strong className="text-foreground">{formatCountdown(info.msUntilNext)}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span>
          Balance:{' '}
          <strong className="text-foreground">{formatCoinsInr(account.balanceCoins)}</strong>
        </span>
        <span className="text-muted-foreground" title={`Source: ${usdInrSource}`}>
          USD/INR: <strong className="text-foreground">₹{account.usdInrRate.toFixed(2)}</strong>
        </span>
      </div>
    </div>
  );
}

