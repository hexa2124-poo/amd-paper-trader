'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Play,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { InstrumentDefinition } from '@config/instruments';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/inputs';
import { useAppStore } from '@/hooks/useAppStore';
import { calculatePositionSizing } from '@/lib/paper/sizing';
import { PaperTrade } from '@/lib/paper/types';
import { StrategyEvaluation } from '@/lib/strategy/types';
import { formatCoinsInr, formatPrice } from '@/lib/utils/money';

interface SetupPanelProps {
  instrument: InstrumentDefinition;
  evaluation: StrategyEvaluation;
  openTrade: PaperTrade | null;
  livePrice?: number;
}

export function SetupPanel({
  instrument,
  evaluation,
  openTrade,
  livePrice,
}: SetupPanelProps) {
  const account = useAppStore((s) => s.account);
  const strategyConfig = useAppStore((s) => s.strategyConfig);
  const notifications = useAppStore((s) => s.notifications);
  const slippageOverrides = useAppStore((s) => s.slippageOverrides);
  const updateNotificationSettings = useAppStore((s) => s.updateNotificationSettings);
  const takePaperTrade = useAppStore((s) => s.takePaperTrade);
  const manualCloseTrade = useAppStore((s) => s.manualCloseTrade);
  const [submitting, setSubmitting] = useState(false);

  const slippagePct = slippageOverrides[instrument.id] ?? instrument.defaultSlippagePct;

  const sizing =
    evaluation.levels && !openTrade
      ? calculatePositionSizing({
          balanceCoins: account.balanceCoins,
          riskPct: account.riskPctPerTrade,
          direction: evaluation.levels.direction,
          entryPrice: evaluation.levels.entry,
          stopLoss: evaluation.levels.stopLoss,
          tp1: evaluation.levels.tp1,
          tp2: evaluation.levels.tp2,
          usdInrRate: account.usdInrRate,
          slippagePct,
          qtyDecimals: instrument.qtyDecimals,
          partialTp1: strategyConfig.partialTp1,
          tp1ClosePct: strategyConfig.tp1ClosePct,
        })
      : null;

  const handleTakeTrade = async () => {
    if (!evaluation.levels) return;
    setSubmitting(true);
    try {
      await takePaperTrade({
        instrumentId: instrument.id,
        levels: evaluation.levels,
        utcDateKey: evaluation.utcDateKey,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="h-full" data-testid="setup-panel">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <span>AMD Setup</span>
            <Badge
              variant={
                evaluation.phase === 'ACCUMULATION'
                  ? 'default'
                  : evaluation.phase === 'MANIPULATION'
                    ? 'warning'
                    : evaluation.phase === 'DISTRIBUTION'
                      ? 'success'
                      : 'secondary'
              }
            >
              {evaluation.phase}
            </Badge>
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            {instrument.symbol} • UTC Day {evaluation.utcDateKey}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Auto-take</span>
          <Switch
            aria-label="Auto-take valid setups"
            checked={notifications.autoTakeTrades}
            onCheckedChange={(v) => updateNotificationSettings({ autoTakeTrades: v })}
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-4 text-xs">
        {instrument.assetClass !== 'crypto' && (
          <div className="flex items-start gap-2 rounded-lg border border-border/80 bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span>
              {instrument.volumeNote}. Session AMD works cleanest on Forex & Gold; Crypto runs 24/7.
            </span>
          </div>
        )}

        {/* Asia & Volume Profile levels */}
        {evaluation.asiaRange && (
          <div className="grid grid-cols-3 gap-2 rounded-lg border bg-background/50 p-2.5">
            <div>
              <span className="text-[10px] text-muted-foreground">Asia High</span>
              <p className="font-semibold">
                {formatPrice(evaluation.asiaRange.high, instrument.priceDecimals)}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-muted-foreground">
                POC {evaluation.volumeProfile?.usedRangeProxy ? '(Range proxy)' : ''}
              </span>
              <p className="font-semibold text-amber-400">
                {evaluation.volumeProfile
                  ? formatPrice(evaluation.volumeProfile.poc, instrument.priceDecimals)
                  : '—'}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-muted-foreground">Asia Low</span>
              <p className="font-semibold">
                {formatPrice(evaluation.asiaRange.low, instrument.priceDecimals)}
              </p>
            </div>
          </div>
        )}

        {/* Filter Checklist */}
        <div className="space-y-1.5">
          <p className="font-semibold text-foreground">Strategy Filters</p>
          <ul className="space-y-1.5">
            {evaluation.filters.map((f) => (
              <li
                key={f.id}
                className="flex items-start gap-2 rounded-md border border-border/50 bg-background/40 px-2.5 py-1.5"
              >
                {f.passed ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">{f.label}</p>
                  <p className="text-[11px] text-muted-foreground">{f.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Skip / Invalidation Reason */}
        {evaluation.skipReason && !openTrade && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{evaluation.skipReason}</span>
          </div>
        )}

        {/* Active Open Trade Summary */}
        {openTrade && (
          <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/10 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold text-foreground">
                {openTrade.direction === 'LONG' ? (
                  <TrendingUp className="h-4 w-4 text-emerald-400" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-rose-400" />
                )}
                OPEN {openTrade.direction} ({openTrade.status})
              </span>
              <span
                className={`text-sm font-bold ${
                  openTrade.totalPnlCoins >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatCoinsInr(openTrade.totalPnlCoins, true)} ({openTrade.rMultiple}R)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                Fill: <strong>{formatPrice(openTrade.fillEntryPrice, instrument.priceDecimals)}</strong>
              </div>
              <div>
                Qty: <strong>{openTrade.quantity}</strong>
              </div>
              <div className="text-rose-400">
                SL: <strong>{formatPrice(openTrade.stopLoss, instrument.priceDecimals)}</strong>
                {openTrade.slMovedToBreakeven ? ' (BE)' : ''}
              </div>
              <div className="text-emerald-400">
                TP2: <strong>{formatPrice(openTrade.tp2, instrument.priceDecimals)}</strong>
              </div>
            </div>
            <Button
              variant="destructive"
              size="sm"
              className="w-full"
              onClick={() => manualCloseTrade(openTrade.id, livePrice ?? openTrade.fillEntryPrice)}
            >
              Close Position Manually
            </Button>
          </div>
        )}

        {/* Proposed Trade Ticket */}
        {!openTrade && evaluation.levels && sizing && (
          <div className="space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-foreground">
                {evaluation.levels.direction === 'LONG' ? (
                  <TrendingUp className="h-4 w-4 text-emerald-400" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-rose-400" />
                )}
                Proposed {evaluation.levels.direction}
              </span>
              <Badge variant={evaluation.levels.meetsMinRR ? 'success' : 'destructive'}>
                {evaluation.levels.effectiveRR.toFixed(2)}R
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <span className="text-muted-foreground">Entry</span>
                <p className="font-semibold">
                  {formatPrice(evaluation.levels.entry, instrument.priceDecimals)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">
                  SL ({evaluation.levels.slSource})
                </span>
                <p className="font-semibold text-rose-400">
                  {formatPrice(evaluation.levels.stopLoss, instrument.priceDecimals)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">TP1 (Asia Opp.)</span>
                <p className="font-semibold text-emerald-400">
                  {formatPrice(evaluation.levels.tp1, instrument.priceDecimals)} (
                  {evaluation.levels.rrTp1.toFixed(1)}R)
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">TP2 Target</span>
                <p className="font-semibold text-emerald-400">
                  {formatPrice(evaluation.levels.tp2, instrument.priceDecimals)} (
                  {evaluation.levels.rrTp2.toFixed(1)}R)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t pt-2 text-[11px]">
              <div>
                <span className="text-muted-foreground">Qty / Lots</span>
                <p className="font-bold">{sizing.quantity}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Risk ({account.riskPctPerTrade}%)</span>
                <p className="font-bold text-rose-400">{formatCoinsInr(sizing.riskCoins)}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Est. Reward</span>
                <p className="font-bold text-emerald-400">
                  {formatCoinsInr(sizing.potentialRewardWeightedCoins)}
                </p>
              </div>
            </div>

            <Button
              variant="success"
              size="lg"
              className="w-full"
              disabled={!evaluation.setupReady || sizing.quantity <= 0 || submitting}
              onClick={handleTakeTrade}
              data-testid="take-paper-trade-btn"
            >
              <Play className="h-4 w-4" />
              <span>Take Paper Trade</span>
            </Button>
          </div>
        )}

        <div className="flex items-start gap-1.5 border-t pt-2 text-[10px] text-muted-foreground">
          <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" />
          <span>
            Educational paper-trading tool. Not financial advice. Past performance and backtests do
            not guarantee future results.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

