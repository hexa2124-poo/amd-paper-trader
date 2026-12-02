'use client';

import React, { useState } from 'react';
import { AlertTriangle, Play, RefreshCw } from 'lucide-react';
import { getInstrumentById, INSTRUMENT_CATALOG } from '@config/instruments';
import { CandleChart } from '@/components/chart/CandleChart';
import { EquityCurve } from '@/components/trades/EquityCurve';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/inputs';
import { useAppStore } from '@/hooks/useAppStore';
import { BacktestDayResult, BacktestResult, runBacktest } from '@/lib/backtest/runner';
import { CandleInterval } from '@/lib/data/normalize';
import { Candle } from '@/lib/strategy/types';
import { formatCoinsInr } from '@/lib/utils/money';

export default function BacktestPage() {
  const strategyConfig = useAppStore((s) => s.strategyConfig);
  const account = useAppStore((s) => s.account);
  const theme = useAppStore((s) => s.theme);
  const slippageOverrides = useAppStore((s) => s.slippageOverrides);

  const [instrumentId, setInstrumentId] = useState<string>('BTCUSDT');
  const [daysRange, setDaysRange] = useState<string>('35d');
  const [interval, setInterval] = useState<CandleInterval>('15m');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [allCandles, setAllCandles] = useState<Candle[]>([]);
  const [selectedDay, setSelectedDay] = useState<BacktestDayResult | null>(null);

  const handleRun = async () => {
    const inst = getInstrumentById(instrumentId);
    if (!inst) return;
    setRunning(true);
    setError(null);
    setSelectedDay(null);

    try {
      const res = await fetch(
        `/api/candles?symbol=${encodeURIComponent(instrumentId)}&interval=${interval}&range=${daysRange}`
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Failed to fetch historical candles');
      }
      const data = (await res.json()) as { candles: Candle[] };
      setAllCandles(data.candles);

      const bt = runBacktest({
        instrument: inst,
        candles: data.candles,
        config: strategyConfig,
        startingBalanceCoins: account.startingBalanceCoins,
        riskPctPerTrade: account.riskPctPerTrade,
        usdInrRate: account.usdInrRate,
        slippagePct: slippageOverrides[inst.id] ?? inst.defaultSlippagePct,
      });
      setResult(bt);
      const firstTradeDay = bt.days.find((d) => d.trade !== null) ?? bt.days[bt.days.length - 1];
      if (firstTradeDay) setSelectedDay(firstTradeDay);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest failed');
    } finally {
      setRunning(false);
    }
  };

  const inst = getInstrumentById(instrumentId);

  const dayChartCandles = selectedDay
    ? allCandles.filter(
        (c) =>
          c.time >= selectedDay.dayStartMs - 4 * 3600_000 &&
          c.time <= selectedDay.dayEndMs + 2 * 3600_000
      )
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Historical AMD Backtester</h1>
          <p className="text-xs text-muted-foreground">
            Runs the exact strategy engine over real historical candles with spread &amp; slippage.
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="w-44">
            <label className="mb-1 block text-xs font-medium">Instrument</label>
            <Select value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
              {INSTRUMENT_CATALOG.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.symbol}
                </option>
              ))}
            </Select>
          </div>

          <div className="w-32">
            <label className="mb-1 block text-xs font-medium">Candle Interval</label>
            <Select
              value={interval}
              onChange={(e) => setInterval(e.target.value as CandleInterval)}
            >
              <option value="5m">5m</option>
              <option value="15m">15m</option>
            </Select>
          </div>

          <div className="w-36">
            <label className="mb-1 block text-xs font-medium">History Window</label>
            <Select value={daysRange} onChange={(e) => setDaysRange(e.target.value)}>
              <option value="30d">Last 30 days</option>
              <option value="35d">Last 35 days</option>
              <option value="45d">Last 45 days</option>
              <option value="55d">Last 55 days</option>
            </Select>
          </div>

          <Button onClick={handleRun} disabled={running}>
            {running ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            <span>{running ? 'Running...' : 'Run Backtest'}</span>
          </Button>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <>
          {result.sampleSizeWarning && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Small sample warning: only <strong>{result.setupsTriggered}</strong> trades triggered
                (below 30). Results may not be statistically reliable.
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Card>
              <CardContent className="p-3">
                <p className="text-[11px] text-muted-foreground">Days / Setups</p>
                <p className="text-base font-bold">
                  {result.daysAnalyzed}d / {result.setupsTriggered}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <p className="text-[11px] text-muted-foreground">Win Rate</p>
                <p className="text-base font-bold">{result.stats.winRatePct.toFixed(1)}%</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <p className="text-[11px] text-muted-foreground">Avg R / Expectancy</p>
                <p className="text-base font-bold">
                  {result.stats.avgR >= 0 ? '+' : ''}
                  {result.stats.avgR.toFixed(2)}R
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <p className="text-[11px] text-muted-foreground">Profit Factor</p>
                <p className="text-base font-bold">{result.stats.profitFactor.toFixed(2)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <p className="text-[11px] text-muted-foreground">Max Drawdown</p>
                <p className="text-base font-bold text-rose-400">
                  {result.stats.maxDrawdownPct.toFixed(2)}%
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3">
                <p className="text-[11px] text-muted-foreground">Net P&L (₹)</p>
                <p
                  className={`text-base font-bold ${
                    result.stats.totalNetPnlCoins >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatCoinsInr(result.stats.totalNetPnlCoins, true)}
                </p>
              </CardContent>
            </Card>
          </div>

          <EquityCurve
            curve={result.stats.equityCurve}
            startingBalanceCoins={result.startingBalanceCoins}
          />

          {selectedDay && dayChartCandles.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold">
                Day Chart Replay: {selectedDay.utcDateKey} ({selectedDay.evaluation.state})
              </p>
              <CandleChart
                candles={dayChartCandles}
                evaluation={selectedDay.evaluation}
                openTrade={selectedDay.trade}
                interval={interval}
                priceDecimals={inst?.priceDecimals ?? 2}
                theme={theme}
                height={360}
              />
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Per-Day Breakdown (Click any day to inspect on chart)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">UTC Date</th>
                      <th className="py-2 pr-3">State / Reason</th>
                      <th className="py-2 pr-3">Bias</th>
                      <th className="py-2 pr-3">Outcome</th>
                      <th className="py-2">P&L (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {result.days.map((d) => (
                      <tr
                        key={d.utcDateKey}
                        onClick={() => setSelectedDay(d)}
                        className={`cursor-pointer hover:bg-accent/50 ${
                          selectedDay?.utcDateKey === d.utcDateKey ? 'bg-primary/10' : ''
                        }`}
                      >
                        <td className="py-2 pr-3 font-medium">{d.utcDateKey}</td>
                        <td className="py-2 pr-3 text-muted-foreground">
                          {d.trade ? `Trade (${d.trade.closeReason})` : d.evaluation.skipReason ?? d.evaluation.state}
                        </td>
                        <td className="py-2 pr-3">
                          {d.evaluation.direction ? (
                            <Badge variant={d.evaluation.direction === 'LONG' ? 'success' : 'destructive'}>
                              {d.evaluation.direction}
                            </Badge>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2 pr-3">{d.trade ? `${d.trade.rMultiple}R` : 'No trade'}</td>
                        <td className="py-2 font-semibold">
                          {d.trade ? (
                            <span
                              className={
                                d.trade.totalPnlCoins >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }
                            >
                              {formatCoinsInr(d.trade.totalPnlCoins, true)}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

