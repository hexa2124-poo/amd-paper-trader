'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { getInstrumentById, InstrumentDefinition } from '@config/instruments';
import { CandleChart } from '@/components/chart/CandleChart';
import { DataStatus } from '@/components/dashboard/DataStatus';
import { InstrumentCard } from '@/components/dashboard/InstrumentCard';
import { SessionClock } from '@/components/dashboard/SessionClock';
import { SetupPanel } from '@/components/dashboard/SetupPanel';
import { LiveMarketFeedState, useLiveCandles } from '@/hooks/useLiveCandles';
import { useAppStore } from '@/hooks/useAppStore';
import { useStrategy } from '@/hooks/useStrategy';
import { CandleInterval } from '@/lib/data/normalize';
import { StrategyEvaluation } from '@/lib/strategy/types';

function InstrumentCardSlot({
  instrument,
  interval,
  selected,
  onSelect,
  onSnapshot,
}: {
  instrument: InstrumentDefinition;
  interval: CandleInterval;
  selected: boolean;
  onSelect: () => void;
  onSnapshot: (id: string, feed: LiveMarketFeedState, evaluation: StrategyEvaluation) => void;
}) {
  const feed = useLiveCandles(instrument.id, selected ? interval : '5m', '3d');
  const evaluation = useStrategy(instrument.id, feed.candles);

  const notifications = useAppStore((s) => s.notifications);
  const emitAlert = useAppStore((s) => s.emitAlert);
  const takePaperTrade = useAppStore((s) => s.takePaperTrade);

  const notifiedSetupKeyRef = useRef<string | null>(null);
  const autoTakenKeyRef = useRef<string | null>(null);

  useEffect(() => {
    onSnapshot(instrument.id, feed, evaluation);
  }, [evaluation, feed, instrument.id, onSnapshot]);

  // Emit Setup Ready alert & optional auto-take once per instrument/day
  useEffect(() => {
    if (!evaluation.setupReady || !evaluation.levels) return;
    const key = `${instrument.id}:${evaluation.utcDateKey}`;
    if (notifiedSetupKeyRef.current !== key) {
      notifiedSetupKeyRef.current = key;
      void emitAlert({
        type: 'SETUP_READY',
        title: `Setup Ready: ${instrument.symbol} ${evaluation.levels.direction}`,
        body: `Entry ${evaluation.levels.entry.toFixed(instrument.priceDecimals)} • R:R ${evaluation.levels.effectiveRR.toFixed(2)}`,
        instrumentId: instrument.id,
        url: '/',
      });
    }
    if (notifications.autoTakeTrades && autoTakenKeyRef.current !== key) {
      autoTakenKeyRef.current = key;
      void takePaperTrade({
        instrumentId: instrument.id,
        levels: evaluation.levels,
        utcDateKey: evaluation.utcDateKey,
        notes: 'Auto-taken by strategy engine',
      });
    }
  }, [
    emitAlert,
    evaluation,
    instrument.id,
    instrument.priceDecimals,
    instrument.symbol,
    notifications.autoTakeTrades,
    takePaperTrade,
  ]);

  return (
    <InstrumentCard
      instrument={instrument}
      feed={feed}
      evaluation={evaluation}
      selected={selected}
      onSelect={onSelect}
    />
  );
}

export default function DashboardPage() {
  const watchlist = useAppStore((s) => s.watchlist);
  const theme = useAppStore((s) => s.theme);
  const account = useAppStore((s) => s.account);
  const notifications = useAppStore((s) => s.notifications);

  const [selectedId, setSelectedId] = useState<string>(watchlist[0] ?? 'BTCUSDT');
  const [interval, setInterval] = useState<CandleInterval>('5m');
  const [snapshots, setSnapshots] = useState<
    Record<string, { feed: LiveMarketFeedState; evaluation: StrategyEvaluation }>
  >({});

  useEffect(() => {
    if (!watchlist.includes(selectedId) && watchlist[0]) {
      setSelectedId(watchlist[0]);
    }
  }, [selectedId, watchlist]);

  const handleSnapshot = React.useCallback(
    (id: string, feed: LiveMarketFeedState, evaluation: StrategyEvaluation) => {
      setSnapshots((prev) => ({
        ...prev,
        [id]: { feed, evaluation },
      }));
    },
    []
  );

  const instruments = watchlist
    .map((id) => getInstrumentById(id))
    .filter((i): i is InstrumentDefinition => Boolean(i));

  const activeInst =
    getInstrumentById(selectedId) ?? instruments[0] ?? getInstrumentById('BTCUSDT')!;
  const activeSnapshot = snapshots[activeInst.id];

  const openTrade =
    account.trades.find(
      (t) =>
        t.instrumentId === activeInst.id &&
        (t.status === 'OPEN' || t.status === 'TP1_PARTIAL')
    ) ?? null;

  return (
    <div className="space-y-4">
      <SessionClock />

      {!notifications.keepScreenAwake && (
        <div className="flex items-start gap-2 rounded-xl border border-border/80 bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <span>
            Live browser mode: strategy alerts fire reliably while this app/PWA is open. Browsers
            may suspend sleeping background tabs — enable &quot;Keep screen awake&quot; in Settings
            during NY Entry Window if needed.
          </span>
        </div>
      )}

      {/* Watchlist Instrument Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {instruments.map((inst) => (
          <InstrumentCardSlot
            key={inst.id}
            instrument={inst}
            interval={interval}
            selected={inst.id === activeInst.id}
            onSelect={() => setSelectedId(inst.id)}
            onSnapshot={handleSnapshot}
          />
        ))}
      </div>

      {/* Main Chart + Setup Panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {activeSnapshot ? (
            <CandleChart
              candles={activeSnapshot.feed.candles}
              evaluation={activeSnapshot.evaluation}
              openTrade={openTrade}
              interval={interval}
              onIntervalChange={setInterval}
              priceDecimals={activeInst.priceDecimals}
              theme={theme}
            />
          ) : (
            <div className="flex h-[420px] items-center justify-center rounded-xl border bg-card text-xs text-muted-foreground">
              Loading market candles for {activeInst.symbol}...
            </div>
          )}
        </div>

        <div>
          {activeSnapshot ? (
            <SetupPanel
              instrument={activeInst}
              evaluation={activeSnapshot.evaluation}
              openTrade={openTrade}
              livePrice={
                activeSnapshot.feed.quote?.price ??
                activeSnapshot.feed.candles[activeSnapshot.feed.candles.length - 1]?.close
              }
            />
          ) : (
            <div className="flex h-[420px] items-center justify-center rounded-xl border bg-card text-xs text-muted-foreground">
              Evaluating AMD setup...
            </div>
          )}
        </div>
      </div>

      <DataStatus />
    </div>
  );
}

