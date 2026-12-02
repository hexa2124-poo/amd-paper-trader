'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getInstrumentById } from '@config/instruments';
import { CandleInterval, MarketQuote } from '@/lib/data/normalize';
import { Candle } from '@/lib/strategy/types';
import { useAppStore } from './useAppStore';

export interface LiveMarketFeedState {
  candles: Candle[];
  quote: MarketQuote | null;
  source: string;
  delayed: boolean;
  delayNote: string;
  lastUpdatedAt: number | null;
  loading: boolean;
  unavailable: boolean;
  reconnecting: boolean;
  stale: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useLiveCandles(
  instrumentId: string,
  interval: CandleInterval = '5m',
  range = '3d'
): LiveMarketFeedState {
  const [candles, setCandles] = useState<Candle[]>([]);
  const [quote, setQuote] = useState<MarketQuote | null>(null);
  const [source, setSource] = useState<string>('Connecting...');
  const [delayed, setDelayed] = useState<boolean>(false);
  const [delayNote, setDelayNote] = useState<string>('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [unavailable, setUnavailable] = useState<boolean>(false);
  const [reconnecting, setReconnecting] = useState<boolean>(false);
  const [stale, setStale] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const processLiveCandleForTrades = useAppStore((s) => s.processLiveCandleForTrades);
  const updateLiveMarkPrice = useAppStore((s) => s.updateLiveMarkPrice);

  const lastTickAtRef = useRef<number>(Date.now());
  const inst = getInstrumentById(instrumentId);

  const fetchSnapshot = useCallback(async () => {
    try {
      const [candlesRes, quoteRes] = await Promise.all([
        fetch(`/api/candles?symbol=${encodeURIComponent(instrumentId)}&interval=${interval}&range=${range}`),
        fetch(`/api/quote?symbol=${encodeURIComponent(instrumentId)}`),
      ]);

      if (!candlesRes.ok) {
        const body = (await candlesRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `HTTP ${candlesRes.status}`);
      }

      const cData = (await candlesRes.json()) as {
        candles: Candle[];
        source: string;
        delayed: boolean;
        delayNote: string;
        fetchedAt: number;
      };

      setCandles(cData.candles);
      setSource(cData.source);
      setDelayed(cData.delayed);
      setDelayNote(cData.delayNote);
      setUnavailable(false);
      setError(null);
      setLastUpdatedAt(Date.now());
      lastTickAtRef.current = Date.now();
      setStale(false);

      const latestCandle = cData.candles[cData.candles.length - 1];
      if (latestCandle) {
        void processLiveCandleForTrades(instrumentId, latestCandle);
      }

      if (quoteRes.ok) {
        const qData = (await quoteRes.json()) as MarketQuote;
        setQuote(qData);
        updateLiveMarkPrice(instrumentId, qData.price);
      } else if (latestCandle) {
        updateLiveMarkPrice(instrumentId, latestCandle.close);
      }
    } catch (err) {
      setUnavailable(true);
      setError(err instanceof Error ? err.message : 'Data unavailable');
    } finally {
      setLoading(false);
    }
  }, [instrumentId, interval, range, processLiveCandleForTrades, updateLiveMarkPrice]);

  // Initial load + periodic REST refresh (15s for FX/Gold, 25s safety sync for Crypto)
  useEffect(() => {
    setLoading(true);
    void fetchSnapshot();
    const pollMs = inst?.assetClass === 'crypto' ? 25_000 : 15_000;
    const timer = setInterval(() => {
      void fetchSnapshot();
    }, pollMs);
    return () => clearInterval(timer);
  }, [fetchSnapshot, inst?.assetClass]);

  // Live Binance WebSocket for crypto with exponential backoff & 30s stale detection
  useEffect(() => {
    if (!inst || inst.assetClass !== 'crypto' || !inst.providers.binance) {
      setReconnecting(false);
      return;
    }

    let ws: WebSocket | null = null;
    let closedByUser = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const binanceSym = inst.providers.binance.toLowerCase();
    const streamUrl = `wss://data-stream.binance.vision/ws/${binanceSym}@kline_${interval}`;

    const connect = () => {
      if (closedByUser) return;
      try {
        ws = new WebSocket(streamUrl);
        ws.onopen = () => {
          attempt = 0;
          setReconnecting(false);
          setStale(false);
          lastTickAtRef.current = Date.now();
        };

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(String(event.data)) as {
              k?: {
                t: number;
                o: string;
                h: string;
                l: string;
                c: string;
                v: string;
              };
            };
            const k = payload.k;
            if (!k) return;

            const liveCandle: Candle = {
              time: k.t,
              open: Number(k.o),
              high: Number(k.h),
              low: Number(k.l),
              close: Number(k.c),
              volume: Number(k.v),
            };

            lastTickAtRef.current = Date.now();
            setLastUpdatedAt(Date.now());
            setStale(false);
            setUnavailable(false);
            setSource('Binance Vision WS');
            setDelayed(false);
            setDelayNote('Crypto: real-time');

            setCandles((prev) => {
              if (prev.length === 0) return [liveCandle];
              const last = prev[prev.length - 1]!;
              if (last.time === liveCandle.time) {
                const next = [...prev];
                next[next.length - 1] = liveCandle;
                return next;
              }
              if (liveCandle.time > last.time) {
                return [...prev.slice(-1499), liveCandle];
              }
              return prev;
            });

            setQuote((prev) =>
              prev
                ? { ...prev, price: liveCandle.close, source: 'Binance Vision WS', fetchedAt: Date.now() }
                : {
                    instrumentId,
                    symbol: inst.symbol,
                    price: liveCandle.close,
                    changePct24h: 0,
                    source: 'Binance Vision WS',
                    delayed: false,
                    delayNote: 'Crypto: real-time',
                    fetchedAt: Date.now(),
                  }
            );

            updateLiveMarkPrice(instrumentId, liveCandle.close);
            void processLiveCandleForTrades(instrumentId, liveCandle);
          } catch {
            // ignore malformed WS frame
          }
        };

        ws.onerror = () => {
          ws?.close();
        };

        ws.onclose = () => {
          if (closedByUser) return;
          setReconnecting(true);
          const delayMs = Math.min(30_000, 1000 * Math.pow(2, attempt));
          attempt += 1;
          reconnectTimer = setTimeout(connect, delayMs);
        };
      } catch {
        setReconnecting(true);
      }
    };

    connect();

    const staleChecker = setInterval(() => {
      if (Date.now() - lastTickAtRef.current > 30_000) {
        setStale(true);
      }
    }, 5_000);

    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(staleChecker);
      ws?.close();
    };
  }, [inst, instrumentId, interval, processLiveCandleForTrades, updateLiveMarkPrice]);

  return {
    candles,
    quote,
    source,
    delayed,
    delayNote,
    lastUpdatedAt,
    loading,
    unavailable,
    reconnecting,
    stale,
    error,
    refresh: fetchSnapshot,
  };
}
