'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { getInstrumentById } from '@config/instruments';
import { EconCalendar } from '@/components/market/EconCalendar';
import { NewsFeed } from '@/components/market/NewsFeed';
import { SentimentCard } from '@/components/market/SentimentCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/inputs';
import { useAppStore } from '@/hooks/useAppStore';
import { partitionCandlesForDay } from '@/lib/strategy/sessions';
import { Candle } from '@/lib/strategy/types';
import { formatPrice } from '@/lib/utils/money';
import { getUtcDateKey } from '@/lib/utils/time';

function computeSessionMetrics(candles: Candle[]) {
  if (candles.length === 0) return null;
  let high = -Infinity;
  let low = Infinity;
  for (const c of candles) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
  }
  const open = candles[0]!.open;
  const close = candles[candles.length - 1]!.close;
  const movePct = open > 0 ? ((close - open) / open) * 100 : 0;
  return { high, low, range: high - low, movePct, count: candles.length };
}

export default function MarketPage() {
  const watchlist = useAppStore((s) => s.watchlist);
  const strategyConfig = useAppStore((s) => s.strategyConfig);
  const [symbol, setSymbol] = useState<string>(watchlist[0] ?? 'BTCUSDT');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/candles?symbol=${encodeURIComponent(symbol)}&interval=5m&range=2d`)
      .then(async (r) => {
        if (!r.ok) return null;
        return (await r.json()) as { candles?: Candle[] };
      })
      .then((res) => {
        if (active && res?.candles) setCandles(res.candles);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbol]);

  const inst = getInstrumentById(symbol);
  const decimals = inst?.priceDecimals ?? 2;

  const sessionSummary = useMemo(() => {
    const todayKey = getUtcDateKey(Date.now());
    const p = partitionCandlesForDay(candles, todayKey, strategyConfig);
    return [
      { name: 'Asia (Accumulation)', metrics: computeSessionMetrics(p.asiaCandles) },
      { name: 'London (Manipulation)', metrics: computeSessionMetrics(p.londonCandles) },
      { name: 'New York (Distribution)', metrics: computeSessionMetrics(p.nyCandles) },
    ];
  }, [candles, strategyConfig]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Market Intelligence</h1>
          <p className="text-xs text-muted-foreground">
            Session movement breakdown, RSS headlines, economic calendar, and crypto sentiment.
          </p>
        </div>

        <div className="w-48">
          <Select
            aria-label="Select market instrument"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
          >
            {watchlist.map((id) => {
              const item = getInstrumentById(id);
              return (
                <option key={id} value={id}>
                  {item?.symbol ?? id}
                </option>
              );
            })}
          </Select>
        </div>
      </div>

      {/* Session-by-session movement summary */}
      <Card>
        <CardHeader>
          <CardTitle>Today&apos;s Session Summary ({inst?.symbol ?? symbol})</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-xs text-muted-foreground">Computing session statistics...</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {sessionSummary.map((s) => (
                <div key={s.name} className="rounded-lg border bg-background/50 p-3 text-xs">
                  <p className="font-semibold text-foreground">{s.name}</p>
                  {s.metrics ? (
                    <div className="mt-2 space-y-1">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">High / Low</span>
                        <span>
                          {formatPrice(s.metrics.high, decimals)} /{' '}
                          {formatPrice(s.metrics.low, decimals)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Range</span>
                        <span>{formatPrice(s.metrics.range, decimals)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Net Move</span>
                        <span
                          className={
                            s.metrics.movePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          {s.metrics.movePct >= 0 ? '▲ +' : '▼ '}
                          {s.metrics.movePct.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-muted-foreground">Session not started or no data</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <SentimentCard />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <NewsFeed symbol={symbol} />
        <EconCalendar />
      </div>
    </div>
  );
}

