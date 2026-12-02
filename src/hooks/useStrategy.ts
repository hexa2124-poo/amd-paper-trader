'use client';

import { useMemo } from 'react';
import { getDailyAccountContext } from '@/lib/paper';
import { evaluateAmdDay } from '@/lib/strategy';
import { Candle, StrategyEvaluation } from '@/lib/strategy/types';
import { useAppStore } from './useAppStore';

export function useStrategy(
  instrumentId: string,
  candles: Candle[],
  nowMs?: number
): StrategyEvaluation {
  const strategyConfig = useAppStore((s) => s.strategyConfig);
  const account = useAppStore((s) => s.account);

  const effectiveNow = useMemo(() => {
    if (nowMs !== undefined) return nowMs;
    const latestCandle = candles[candles.length - 1];
    return latestCandle ? Math.max(Date.now(), latestCandle.time) : Date.now();
  }, [candles, nowMs]);

  return useMemo(() => {
    const utcDateKey = new Date(effectiveNow).toISOString().slice(0, 10);
    const accountContext = getDailyAccountContext(account, instrumentId, utcDateKey);

    return evaluateAmdDay({
      candles,
      nowMs: effectiveNow,
      config: strategyConfig,
      utcDateKey,
      accountContext,
    });
  }, [account, candles, effectiveNow, instrumentId, strategyConfig]);
}

