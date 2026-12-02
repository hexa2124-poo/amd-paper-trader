'use client';

import React from 'react';
import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';
import { InstrumentDefinition } from '@config/instruments';
import { Badge } from '@/components/ui/badge';
import { LiveMarketFeedState } from '@/hooks/useLiveCandles';
import { StrategyEvaluation } from '@/lib/strategy/types';
import { formatPrice } from '@/lib/utils/money';
import { formatIstTime } from '@/lib/utils/time';

interface InstrumentCardProps {
  instrument: InstrumentDefinition;
  feed: LiveMarketFeedState;
  evaluation: StrategyEvaluation;
  selected: boolean;
  onSelect: () => void;
}

export function InstrumentCard({
  instrument,
  feed,
  evaluation,
  selected,
  onSelect,
}: InstrumentCardProps) {
  const latestCandle = feed.candles[feed.candles.length - 1];
  const livePrice = feed.quote?.price ?? latestCandle?.close;
  const changePct = feed.quote?.changePct24h ?? 0;
  const isUp = changePct >= 0;

  return (
    <button
      type="button"
      onClick={onSelect}
      data-testid={`instrument-card-${instrument.id}`}
      className={`w-full rounded-xl border p-3 text-left transition-all ${
        selected
          ? 'border-primary bg-primary/10 ring-1 ring-primary'
          : 'bg-card hover:border-primary/50'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold text-foreground">{instrument.symbol}</span>
            <Badge variant="outline" className="text-[10px]">
              {instrument.assetClass}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">{instrument.displayName}</p>
        </div>

        <Badge
          variant={
            evaluation.setupReady
              ? 'success'
              : evaluation.state === 'INVALIDATED'
                ? 'destructive'
                : evaluation.state === 'LONDON_SWEEP_DETECTED' ||
                    evaluation.state === 'RECLAIM_CONFIRMED'
                  ? 'warning'
                  : 'secondary'
          }
        >
          {evaluation.state.replace(/_/g, ' ')}
        </Badge>
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        {feed.unavailable || livePrice === undefined ? (
          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Data unavailable</span>
          </div>
        ) : (
          <span className="text-lg font-bold tracking-tight text-foreground">
            {formatPrice(livePrice, instrument.priceDecimals)}
          </span>
        )}

        {livePrice !== undefined && !feed.unavailable && (
          <span
            className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
              isUp ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isUp ? (
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {isUp ? '▲ +' : '▼ '}
              {changePct.toFixed(2)}%
            </span>
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[10px] text-muted-foreground">
        <span className="truncate">
          {feed.reconnecting || feed.stale
            ? 'Reconnecting…'
            : feed.delayed
              ? `${feed.source} (~15–20s delayed)`
              : feed.source}
        </span>
        <span>
          {feed.lastUpdatedAt ? formatIstTime(feed.lastUpdatedAt) : 'Waiting…'}
        </span>
      </div>
    </button>
  );
}

