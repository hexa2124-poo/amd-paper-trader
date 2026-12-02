import { describe, expect, it } from 'vitest';
import { DEFAULT_STRATEGY_CONFIG, StrategyConfig } from '@config/strategy';
import { buildSyntheticAmdDay } from '@fixtures/synthetic/days';
import { evaluateAmdDay } from '@/lib/strategy';
import { assertValidStopSide, calculateLevels } from '@/lib/strategy/levels';

describe('AMD Strategy Engine (State Machine + Levels)', () => {
  it('detects a valid LONG setup on bullish AMD fixture day', () => {
    const { candles, utcDateKey } = buildSyntheticAmdDay('BULLISH', '2025-05-14', 100);
    // Evaluate at 12:50 UTC (candle index 154 inside NY entry window)
    const entryCandle = candles.find(
      (c) => c.time === Date.UTC(2025, 4, 14, 12, 50, 0)
    )!;
    const evaluation = evaluateAmdDay({
      candles,
      nowMs: entryCandle.time,
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });

    expect(evaluation.state).toBe('ENTRY_WINDOW');
    expect(evaluation.direction).toBe('LONG');
    expect(evaluation.sweep).not.toBeNull();
    expect(evaluation.reclaim).not.toBeNull();
    expect(evaluation.entrySignal).not.toBeNull();
    expect(evaluation.levels).not.toBeNull();
    expect(evaluation.levels!.stopLoss).toBeLessThan(evaluation.levels!.entry);
    expect(evaluation.levels!.tp1).toBeGreaterThan(evaluation.levels!.entry);
    expect(evaluation.levels!.tp2).toBeGreaterThan(evaluation.levels!.tp1);
    expect(evaluation.levels!.meetsMinRR).toBe(true);
    expect(evaluation.setupReady).toBe(true);
  });

  it('detects a valid SHORT setup on bearish AMD fixture day', () => {
    const { candles, utcDateKey } = buildSyntheticAmdDay('BEARISH', '2025-05-14', 100);
    const entryTime = Date.UTC(2025, 4, 14, 12, 50, 0);

    const evaluation = evaluateAmdDay({
      candles,
      nowMs: entryTime,
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });

    expect(evaluation.state).toBe('ENTRY_WINDOW');
    expect(evaluation.direction).toBe('SHORT');
    expect(evaluation.levels).not.toBeNull();
    expect(evaluation.levels!.stopLoss).toBeGreaterThan(evaluation.levels!.entry);
    expect(evaluation.levels!.tp1).toBeLessThan(evaluation.levels!.entry);
    expect(evaluation.levels!.tp2).toBeLessThan(evaluation.levels!.tp1);
    expect(evaluation.setupReady).toBe(true);
  });

  it('proposes NO trade on a no-sweep day', () => {
    const { candles, utcDateKey } = buildSyntheticAmdDay('NO_SWEEP', '2025-05-14', 100);
    const endOfNyEntry = Date.UTC(2025, 4, 14, 15, 55, 0);

    const evaluation = evaluateAmdDay({
      candles,
      nowMs: endOfNyEntry,
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });

    expect(evaluation.state).toBe('INVALIDATED');
    expect(evaluation.sweep).toBeNull();
    expect(evaluation.setupReady).toBe(false);
  });

  it('proposes NO trade when London sweeps but never reclaims inside range', () => {
    const { candles, utcDateKey } = buildSyntheticAmdDay('FAILED_RECLAIM', '2025-05-14', 100);
    const endOfNy = Date.UTC(2025, 4, 14, 16, 30, 0);

    const evaluation = evaluateAmdDay({
      candles,
      nowMs: endOfNy,
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });

    expect(evaluation.sweep).not.toBeNull();
    expect(evaluation.reclaim).toBeNull();
    expect(evaluation.state).toBe('INVALIDATED');
    expect(evaluation.setupReady).toBe(false);
  });

  it('proposes NO trade when breakout happens after NY entry window closes', () => {
    const { candles, utcDateKey } = buildSyntheticAmdDay('OUTSIDE_WINDOW', '2025-05-14', 100);
    const afterWindow = Date.UTC(2025, 4, 14, 17, 0, 0);

    const evaluation = evaluateAmdDay({
      candles,
      nowMs: afterWindow,
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });

    expect(evaluation.sweep).not.toBeNull();
    expect(evaluation.reclaim).not.toBeNull();
    expect(evaluation.entrySignal).toBeNull();
    expect(evaluation.state).toBe('INVALIDATED');
    expect(evaluation.setupReady).toBe(false);
  });

  it('skips setup when RR < minRR and asserts SL side invariants', () => {
    expect(() => assertValidStopSide('LONG', 100, 101)).toThrow();
    expect(() => assertValidStopSide('SHORT', 100, 99)).toThrow();
    expect(() => assertValidStopSide('LONG', 100, 99)).not.toThrow();

    const strictConfig: StrategyConfig = {
      ...DEFAULT_STRATEGY_CONFIG,
      minRR: 5.0,
      rrTarget: 2.0,
    };
    const { candles, utcDateKey } = buildSyntheticAmdDay('BULLISH', '2025-05-14', 100);
    const entryTime = Date.UTC(2025, 4, 14, 12, 50, 0);

    const evaluation = evaluateAmdDay({
      candles,
      nowMs: entryTime,
      config: strictConfig,
      utcDateKey,
    });

    expect(evaluation.setupReady).toBe(false);
    expect(evaluation.skipReason).toContain('RR too low');
  });

  it('supports SWEEP_EXTREME, ATR SL modes, and PDH_PDL TP2 mode', () => {
    const res = calculateLevels({
      direction: 'LONG',
      entryPrice: 100.5,
      asiaRange: {
        high: 102,
        low: 98,
        mid: 100,
        height: 4,
        candleCount: 84,
        atrAtLock: 0.6,
        heightInAtr: 6.6,
        isValid: true,
      },
      volumeProfile: {
        poc: 100,
        vah: 101,
        val: 99,
        totalVolume: 1000,
        usedRangeProxy: false,
        bins: [],
      },
      sweep: {
        direction: 'LONG',
        sweepTime: 1000,
        sweepExtreme: 97,
        breachAmount: 1,
        breachPctOfRange: 0.25,
        breachInAtr: 1.6,
        candleIndex: 10,
      },
      atr: 0.6,
      previousDayHigh: 109,
      previousDayLow: 96,
      config: {
        ...DEFAULT_STRATEGY_CONFIG,
        slMode: 'SWEEP_EXTREME',
        tp2Mode: 'PDH_PDL',
      },
    });

    expect(res.levels).not.toBeNull();
    expect(res.levels!.slSource).toBe('SWEEP_EXTREME');
    expect(res.levels!.tp2).toBe(109);
    expect(res.levels!.stopLoss).toBeLessThan(100.5);
  });

  it('blocks new setups once daily loss limit is reached', () => {
    const { candles, utcDateKey } = buildSyntheticAmdDay('BULLISH', '2025-05-14', 100);
    const entryTime = Date.UTC(2025, 4, 14, 12, 50, 0);

    const evaluation = evaluateAmdDay({
      candles,
      nowMs: entryTime,
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
      accountContext: {
        tradesTakenTodayForInstrument: 0,
        dailyPnlCoins: -3100,
        dayStartBalanceCoins: 100_000,
        hasOpenTradeForInstrument: false,
        hasClosedTradeTodayForInstrument: false,
      },
    });

    expect(evaluation.state).toBe('INVALIDATED');
    expect(evaluation.setupReady).toBe(false);
    expect(evaluation.skipReason).toContain('Daily loss limit');
  });
});
