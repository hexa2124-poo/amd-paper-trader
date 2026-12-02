'use client';

import React, { useEffect, useRef } from 'react';
import {
  CandlestickData,
  ColorType,
  createChart,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  SeriesMarker,
  Time,
} from 'lightweight-charts';
import { CandleInterval } from '@/lib/data/normalize';
import { PaperTrade } from '@/lib/paper/types';
import { Candle, StrategyEvaluation } from '@/lib/strategy/types';
import { syncLevelLines } from './LevelLines';
import { drawSessionBoxes } from './SessionBoxes';
import { drawTradeZonesAndProfile } from './TradeZones';

interface CandleChartProps {
  candles: Candle[];
  evaluation: StrategyEvaluation | null;
  openTrade: PaperTrade | null;
  interval: CandleInterval;
  onIntervalChange?: (interval: CandleInterval) => void;
  priceDecimals?: number;
  theme: 'dark' | 'light';
  height?: number;
}

const INTERVALS: CandleInterval[] = ['1m', '5m', '15m', '1h'];

export function CandleChart({
  candles,
  evaluation,
  openTrade,
  interval,
  onIntervalChange,
  priceDecimals = 2,
  theme,
  height = 420,
}: CandleChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const latestPropsRef = useRef({ evaluation, openTrade, theme });

  latestPropsRef.current = { evaluation, openTrade, theme };

  const redrawOverlay = () => {
    const canvas = overlayRef.current;
    const chart = chartRef.current;
    const series = seriesRef.current;
    const container = containerRef.current;
    if (!canvas || !chart || !series || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = container.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w <= 0 || h <= 0) return;

    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const { evaluation: ev, openTrade: tr, theme: th } = latestPropsRef.current;
    drawSessionBoxes({
      ctx,
      chart,
      bounds: ev?.sessionBounds ?? null,
      height: h,
      width: w,
      isDark: th === 'dark',
    });
    drawTradeZonesAndProfile({
      ctx,
      chart,
      series,
      evaluation: ev,
      openTrade: tr,
      width: w,
    });
    ctx.restore();
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isDark = theme === 'dark';
    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0b101b' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#334155',
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(51,65,85,0.28)' : 'rgba(203,213,225,0.5)' },
        horzLines: { color: isDark ? 'rgba(51,65,85,0.28)' : 'rgba(203,213,225,0.5)' },
      },
      crosshair: { mode: 1 },
      rightPriceScale: {
        borderColor: isDark ? '#1e293b' : '#cbd5e1',
      },
      timeScale: {
        borderColor: isDark ? '#1e293b' : '#cbd5e1',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const series = chart.addCandlestickSeries({
      upColor: '#10b981',
      downColor: '#f43f5e',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
      priceFormat: {
        type: 'price',
        precision: priceDecimals,
        minMove: Math.pow(10, -priceDecimals),
      },
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const unsubRange = () => {
      redrawOverlay();
    };
    chart.timeScale().subscribeVisibleTimeRangeChange(unsubRange);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) {
          chart.applyOptions({ width: w, height });
          redrawOverlay();
        }
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.timeScale().unsubscribeVisibleTimeRangeChange(unsubRange);
      priceLinesRef.current = [];
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [height, priceDecimals, theme]);

  // Update candle data & markers
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    const formatted: CandlestickData<Time>[] = candles.map((c) => ({
      time: Math.floor(c.time / 1000) as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    series.setData(formatted);

    const markers: SeriesMarker<Time>[] = [];
    if (evaluation?.sweep) {
      markers.push({
        time: Math.floor(evaluation.sweep.sweepTime / 1000) as Time,
        position: evaluation.sweep.direction === 'LONG' ? 'belowBar' : 'aboveBar',
        color: '#f59e0b',
        shape: evaluation.sweep.direction === 'LONG' ? 'arrowUp' : 'arrowDown',
        text: 'SWEEP',
      });
    }
    if (evaluation?.reclaim) {
      markers.push({
        time: Math.floor(evaluation.reclaim.reclaimTime / 1000) as Time,
        position: evaluation.reclaim.direction === 'LONG' ? 'belowBar' : 'aboveBar',
        color: '#38bdf8',
        shape: 'circle',
        text: 'RECLAIM',
      });
    }
    if (evaluation?.entrySignal) {
      markers.push({
        time: Math.floor(evaluation.entrySignal.entryTime / 1000) as Time,
        position: evaluation.entrySignal.direction === 'LONG' ? 'belowBar' : 'aboveBar',
        color: '#10b981',
        shape: evaluation.entrySignal.direction === 'LONG' ? 'arrowUp' : 'arrowDown',
        text: evaluation.entrySignal.direction === 'LONG' ? 'ENTRY ▲' : 'ENTRY ▼',
      });
    }

    markers.sort((a, b) => Number(a.time) - Number(b.time));
    series.setMarkers(markers);

    priceLinesRef.current = syncLevelLines({
      series,
      existingLines: priceLinesRef.current,
      evaluation,
      openTrade,
    });

    requestAnimationFrame(redrawOverlay);
  }, [candles, evaluation, openTrade]);

  return (
    <div className="relative w-full overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs">
        <div className="flex items-center gap-1">
          {INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => onIntervalChange?.(iv)}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                interval === iv
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent'
              }`}
            >
              {iv}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-indigo-400" /> Asia
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-amber-400" /> London / POC
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" /> NY / TP
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-rose-400" /> SL Zone
          </span>
        </div>
      </div>

      <div className="relative w-full" style={{ height }}>
        <div ref={containerRef} className="h-full w-full" />
        <canvas
          ref={overlayRef}
          className="pointer-events-none absolute inset-0 z-10"
        />
      </div>
    </div>
  );
}

