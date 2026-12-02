'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { FastForward, Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { getInstrumentById } from '@config/instruments';
import { buildSyntheticAmdDay } from '@fixtures/synthetic/days';
import { CandleChart } from '@/components/chart/CandleChart';
import { SetupPanel } from '@/components/dashboard/SetupPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select } from '@/components/ui/inputs';
import { useAppStore } from '@/hooks/useAppStore';
import {
  closeTradeManually,
  evaluateTradeOnCandle,
  getDailyAccountContext,
  openPaperTrade,
} from '@/lib/paper';
import { PaperTrade } from '@/lib/paper/types';
import { evaluateAmdDay } from '@/lib/strategy';
import { Candle } from '@/lib/strategy/types';
import { addCoins, formatCoinsInr } from '@/lib/utils/money';
import { formatIstTime, formatUtcTime } from '@/lib/utils/time';

type ReplayPreset =
  | 'SYNTHETIC_BULLISH'
  | 'SYNTHETIC_BEARISH'
  | 'SYNTHETIC_NO_SWEEP'
  | 'LIVE_RECENT';

export default function ReplayPage() {
  const strategyConfig = useAppStore((s) => s.strategyConfig);
  const account = useAppStore((s) => s.account);
  const theme = useAppStore((s) => s.theme);
  const emitAlert = useAppStore((s) => s.emitAlert);

  const [preset, setPreset] = useState<ReplayPreset>('SYNTHETIC_BULLISH');
  const [symbol, setSymbol] = useState<string>('BTCUSDT');
  const [allCandles, setAllCandles] = useState<Candle[]>([]);
  const [utcDateKey, setUtcDateKey] = useState<string>('2025-05-14');
  const [cursor, setCursor] = useState<number>(60);
  const [playing, setPlaying] = useState<boolean>(false);
  const [replayTrade, setReplayTrade] = useState<PaperTrade | null>(null);
  const [replayBalance, setReplayBalance] = useState<number>(account.balanceCoins);
  const [applyToRealAccount, setApplyToRealAccount] = useState<boolean>(true);

  const takePaperTrade = useAppStore((s) => s.takePaperTrade);
  const processLiveCandleForTrades = useAppStore((s) => s.processLiveCandleForTrades);

  // Load selected preset candles
  useEffect(() => {
    setPlaying(false);
    setReplayTrade(null);
    setReplayBalance(account.balanceCoins);

    if (preset === 'LIVE_RECENT') {
      fetch(`/api/candles?symbol=${encodeURIComponent(symbol)}&interval=5m&range=2d`)
        .then((r) => r.json())
        .then((data: { candles?: Candle[] }) => {
          const c = data.candles ?? [];
          setAllCandles(c);
          if (c.length > 0) {
            const lastKey = new Date(c[c.length - 1]!.time).toISOString().slice(0, 10);
            setUtcDateKey(lastKey);
            setCursor(Math.min(c.length, 80));
          }
        })
        .catch(() => undefined);
      return;
    }

    const scenario =
      preset === 'SYNTHETIC_BULLISH'
        ? 'BULLISH'
        : preset === 'SYNTHETIC_BEARISH'
          ? 'BEARISH'
          : 'NO_SWEEP';
    const syn = buildSyntheticAmdDay(scenario, '2025-05-14', 100);
    setAllCandles(syn.candles);
    setUtcDateKey(syn.utcDateKey);
    // Start right near end of Asia (warm-up 20 + ~70 Asia candles)
    setCursor(90);
  }, [account.balanceCoins, preset, symbol]);

  const visibleCandles = useMemo(() => allCandles.slice(0, cursor), [allCandles, cursor]);
  const currentCandle = visibleCandles[visibleCandles.length - 1];
  const nowMs = currentCandle?.time ?? Date.now();

  const inst = getInstrumentById(preset === 'LIVE_RECENT' ? symbol : 'XAUUSD')!;

  const evaluation = useMemo(() => {
    const ctx = getDailyAccountContext(
      { ...account, balanceCoins: replayBalance, trades: replayTrade ? [replayTrade] : [] },
      inst.id,
      utcDateKey
    );
    return evaluateAmdDay({
      candles: visibleCandles,
      nowMs,
      config: strategyConfig,
      utcDateKey,
      accountContext: ctx,
    });
  }, [account, inst.id, nowMs, replayBalance, replayTrade, strategyConfig, utcDateKey, visibleCandles]);

  // Step forward 1 candle
  const stepOne = React.useCallback(async () => {
    if (cursor >= allCandles.length) {
      setPlaying(false);
      return;
    }

    const nextIdx = cursor + 1;
    const nextCandles = allCandles.slice(0, nextIdx);
    const nextBar = nextCandles[nextCandles.length - 1]!;
    setCursor(nextIdx);

    // 1. Evaluate open replay trade against new candle
    if (replayTrade && replayTrade.status !== 'CLOSED') {
      const res = evaluateTradeOnCandle(
        replayTrade,
        nextBar,
        account.usdInrRate,
        strategyConfig
      );
      setReplayTrade(res.trade);
      if (res.balanceDeltaCoins !== 0) {
        setReplayBalance((b) => addCoins(b, res.balanceDeltaCoins));
      }
      if (applyToRealAccount) {
        await processLiveCandleForTrades(inst.id, nextBar);
      }
      for (const ev of res.events) {
        await emitAlert({
          type: ev.type === 'TP2_HIT' ? 'TP_HIT' : ev.type === 'TP1_HIT' ? 'TP1_HIT' : 'SL_HIT',
          title: `Replay ${ev.type}: ${inst.symbol}`,
          body: `Price ${ev.price.toFixed(2)} • P&L ${formatCoinsInr(res.trade.totalPnlCoins, true)}`,
          instrumentId: inst.id,
        });
      }
      return;
    }

    // 2. Check if setup triggers on this bar
    if (!replayTrade) {
      const ev = evaluateAmdDay({
        candles: nextCandles,
        nowMs: nextBar.time,
        config: strategyConfig,
        utcDateKey,
      });
      if (ev.setupReady && ev.levels) {
        const opened = openPaperTrade({
          account: { ...account, balanceCoins: replayBalance },
          instrument: inst,
          levels: ev.levels,
          utcDateKey,
          openedAt: nextBar.time,
          usdInrRate: account.usdInrRate,
          slippagePct: inst.defaultSlippagePct,
          config: strategyConfig,
          notes: `Replay ${preset}`,
        });
        setReplayTrade(opened.trade);
        if (applyToRealAccount) {
          await takePaperTrade({
            instrumentId: inst.id,
            levels: ev.levels,
            utcDateKey,
            openedAt: nextBar.time,
            notes: `Replay ${preset}`,
          });
        } else {
          await emitAlert({
            type: 'ENTRY_FILLED',
            title: `Replay Entry: ${inst.symbol} ${ev.levels.direction}`,
            body: `Entry ${ev.levels.entry.toFixed(2)} • SL ${ev.levels.stopLoss.toFixed(2)} • TP2 ${ev.levels.tp2.toFixed(2)}`,
            instrumentId: inst.id,
          });
        }
      }
    }
  }, [
    account,
    allCandles,
    applyToRealAccount,
    cursor,
    emitAlert,
    inst,
    preset,
    processLiveCandleForTrades,
    replayBalance,
    replayTrade,
    strategyConfig,
    takePaperTrade,
    utcDateKey,
  ]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      void stepOne();
    }, 180);
    return () => clearInterval(id);
  }, [playing, stepOne]);

  const handleRunToEnd = async () => {
    setPlaying(false);
    let localTrade = replayTrade;
    let localBal = replayBalance;

    for (let i = cursor + 1; i <= allCandles.length; i++) {
      const slice = allCandles.slice(0, i);
      const bar = slice[slice.length - 1]!;
      if (localTrade && localTrade.status !== 'CLOSED') {
        const res = evaluateTradeOnCandle(localTrade, bar, account.usdInrRate, strategyConfig);
        localTrade = res.trade;
        if (res.balanceDeltaCoins !== 0) localBal = addCoins(localBal, res.balanceDeltaCoins);
        if (applyToRealAccount) {
          await processLiveCandleForTrades(inst.id, bar);
        }
        for (const ev of res.events) {
          await emitAlert({
            type: ev.type === 'TP2_HIT' ? 'TP_HIT' : ev.type === 'TP1_HIT' ? 'TP1_HIT' : 'SL_HIT',
            title: `Replay ${ev.type}: ${inst.symbol}`,
            body: `Net P&L ${formatCoinsInr(localTrade.totalPnlCoins, true)}`,
            instrumentId: inst.id,
          });
        }
      } else if (!localTrade) {
        const ev = evaluateAmdDay({
          candles: slice,
          nowMs: bar.time,
          config: strategyConfig,
          utcDateKey,
        });
        if (ev.setupReady && ev.levels) {
          const opened = openPaperTrade({
            account: { ...account, balanceCoins: localBal },
            instrument: inst,
            levels: ev.levels,
            utcDateKey,
            openedAt: bar.time,
            usdInrRate: account.usdInrRate,
            slippagePct: inst.defaultSlippagePct,
            config: strategyConfig,
            notes: `Replay ${preset}`,
          });
          localTrade = opened.trade;
          if (applyToRealAccount) {
            await takePaperTrade({
              instrumentId: inst.id,
              levels: ev.levels,
              utcDateKey,
              openedAt: bar.time,
              notes: `Replay ${preset}`,
            });
          }
        }
      }
    }

    if (localTrade && localTrade.status !== 'CLOSED' && allCandles.length > 0) {
      const lastBar = allCandles[allCandles.length - 1]!;
      const closed = closeTradeManually(
        localTrade,
        lastBar.close,
        lastBar.time,
        account.usdInrRate,
        'SESSION_END'
      );
      localTrade = closed.trade;
      localBal = addCoins(localBal, closed.balanceDeltaCoins);
    }

    setCursor(allCandles.length);
    setReplayTrade(localTrade);
    setReplayBalance(localBal);
  };

  const handleReset = () => {
    setPlaying(false);
    setReplayTrade(null);
    setReplayBalance(account.balanceCoins);
    setCursor(Math.min(90, allCandles.length));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">AMD Candle-by-Candle Replay</h1>
          <p className="text-xs text-muted-foreground">
            Step through Asia → London → New York to see how sweeps, reclaims, and entries unfold.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Badge variant="outline">
            Replay Balance: <strong>{formatCoinsInr(replayBalance)}</strong>
          </Badge>
          {currentCandle && (
            <Badge variant="secondary">
              {formatIstTime(currentCandle.time)} ({formatUtcTime(currentCandle.time)})
            </Badge>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="w-56">
            <label className="mb-1 block text-xs font-medium">Replay Scenario</label>
            <Select
              aria-label="Replay scenario"
              value={preset}
              onChange={(e) => setPreset(e.target.value as ReplayPreset)}
            >
              <option value="SYNTHETIC_BULLISH">Learning Fixture: Bullish AMD Day</option>
              <option value="SYNTHETIC_BEARISH">Learning Fixture: Bearish AMD Day</option>
              <option value="SYNTHETIC_NO_SWEEP">Learning Fixture: No Sweep Day</option>
              <option value="LIVE_RECENT">Recent Real Market Day</option>
            </Select>
          </div>

          {preset === 'LIVE_RECENT' && (
            <div className="w-36">
              <label className="mb-1 block text-xs font-medium">Instrument</label>
              <Select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
                <option value="BTCUSDT">BTC/USDT</option>
                <option value="EURUSD">EUR/USD</option>
                <option value="XAUUSD">XAU/USD</option>
              </Select>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={playing ? 'secondary' : 'default'}
              size="sm"
              onClick={() => setPlaying(!playing)}
              data-testid="replay-play-btn"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? 'Pause' : 'Auto Play'}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void stepOne()}
              disabled={cursor >= allCandles.length}
              data-testid="replay-step-btn"
            >
              <StepForward className="h-3.5 w-3.5" />
              <span>Step +1</span>
            </Button>

            <Button
              variant="success"
              size="sm"
              onClick={() => void handleRunToEnd()}
              disabled={cursor >= allCandles.length}
              data-testid="replay-finish-btn"
            >
              <FastForward className="h-3.5 w-3.5" />
              <span>Run Day to End</span>
            </Button>

            <Button variant="ghost" size="sm" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </Button>
          </div>

          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={applyToRealAccount}
              onChange={(e) => setApplyToRealAccount(e.target.checked)}
            />
            <span>Record replay trades to Paper Account</span>
          </label>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <CandleChart
            candles={visibleCandles}
            evaluation={evaluation}
            openTrade={replayTrade}
            interval="5m"
            priceDecimals={inst.priceDecimals}
            theme={theme}
          />
        </div>
        <div>
          <SetupPanel
            instrument={inst}
            evaluation={evaluation}
            openTrade={replayTrade}
            livePrice={currentCandle?.close}
          />
        </div>
      </div>
    </div>
  );
}

