import { describe, expect, it } from 'vitest';
import { getInstrumentById } from '@config/instruments';
import { DEFAULT_STRATEGY_CONFIG, StrategyConfig } from '@config/strategy';
import { buildSyntheticAmdDay } from '@fixtures/synthetic/days';
import {
  computePortfolioStats,
  createInitialAccountState,
  evaluateTradeOnCandle,
  getDailyAccountContext,
  markToMarketTrade,
  openPaperTrade,
} from '@/lib/paper';
import { calculatePositionSizing } from '@/lib/paper/sizing';
import { evaluateAmdDay } from '@/lib/strategy';
import { calculateAtrSeries, getLatestAtr } from '@/lib/strategy/atr';
import { calculateLevels } from '@/lib/strategy/levels';
import { detectLondonSweep } from '@/lib/strategy/sweepDetector';
import { Candle } from '@/lib/strategy/types';
import { computeVolumeProfile } from '@/lib/strategy/volumeProfile';

describe('Comprehensive Strategy & Paper Engine Branch Coverage', () => {
  it('covers all AMD state machine phases from WAITING_ASIA to CLOSED', () => {
    const { candles, utcDateKey } = buildSyntheticAmdDay('BULLISH', '2025-05-14', 100);

    // 1. Mid-Asia -> WAITING_ASIA
    const midAsia = evaluateAmdDay({
      candles,
      nowMs: Date.UTC(2025, 4, 14, 3, 0, 0),
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });
    expect(midAsia.state).toBe('WAITING_ASIA');
    expect(midAsia.phase).toBe('ACCUMULATION');

    // 2. Early London before sweep -> ASIA_RANGE_LOCKED
    const preSweep = evaluateAmdDay({
      candles,
      nowMs: Date.UTC(2025, 4, 14, 7, 30, 0),
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });
    expect(preSweep.state).toBe('ASIA_RANGE_LOCKED');

    // 3. Immediately after sweep candle (08:45 UTC) before reclaim -> LONDON_SWEEP_DETECTED
    const afterSweep = evaluateAmdDay({
      candles,
      nowMs: Date.UTC(2025, 4, 14, 8, 50, 0),
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });
    expect(afterSweep.state).toBe('LONDON_SWEEP_DETECTED');

    // 4. After reclaim (09:00 UTC) before NY entry window -> RECLAIM_CONFIRMED
    const afterReclaim = evaluateAmdDay({
      candles,
      nowMs: Date.UTC(2025, 4, 14, 11, 0, 0),
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });
    expect(afterReclaim.state).toBe('RECLAIM_CONFIRMED');

    // 5. Open trade context -> IN_TRADE
    const inTrade = evaluateAmdDay({
      candles,
      nowMs: Date.UTC(2025, 4, 14, 13, 0, 0),
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
      accountContext: {
        tradesTakenTodayForInstrument: 1,
        dailyPnlCoins: 0,
        dayStartBalanceCoins: 100_000,
        hasOpenTradeForInstrument: true,
        hasClosedTradeTodayForInstrument: false,
      },
    });
    expect(inTrade.state).toBe('IN_TRADE');

    // 6. Closed trade context -> CLOSED
    const closed = evaluateAmdDay({
      candles,
      nowMs: Date.UTC(2025, 4, 14, 15, 0, 0),
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
      accountContext: {
        tradesTakenTodayForInstrument: 1,
        dailyPnlCoins: 1500,
        dayStartBalanceCoins: 100_000,
        hasOpenTradeForInstrument: false,
        hasClosedTradeTodayForInstrument: true,
      },
    });
    expect(closed.state).toBe('CLOSED');

    // 7. Invalid Asia range (empty candles after Asia) -> INVALIDATED
    const noAsia = evaluateAmdDay({
      candles: [],
      nowMs: Date.UTC(2025, 4, 14, 10, 0, 0),
      config: DEFAULT_STRATEGY_CONFIG,
      utcDateKey,
    });
    expect(noAsia.state).toBe('INVALIDATED');
  });

  it('triggers POC_RETEST entry mode for both LONG and SHORT', () => {
    const pocConfig: StrategyConfig = {
      ...DEFAULT_STRATEGY_CONFIG,
      entryMode: 'POC_RETEST',
      pocRetestToleranceATR: 0.8,
    };

    const bull = buildSyntheticAmdDay('BULLISH', '2025-05-14', 100);
    // Inject a bullish candle touching POC (~100) at 12:40 UTC
    const targetTime = Date.UTC(2025, 4, 14, 12, 40, 0);
    const bullModified = bull.candles.map((c) =>
      c.time === targetTime
        ? { ...c, open: 99.7, low: 99.6, high: 100.5, close: 100.4 }
        : c
    );
    const bullEval = evaluateAmdDay({
      candles: bullModified,
      nowMs: targetTime,
      config: pocConfig,
      utcDateKey: bull.utcDateKey,
    });
    expect(bullEval.entrySignal?.mode).toBe('POC_RETEST');
    expect(bullEval.direction).toBe('LONG');

    const bear = buildSyntheticAmdDay('BEARISH', '2025-05-14', 100);
    const bearModified = bear.candles.map((c) =>
      c.time === targetTime
        ? { ...c, open: 100.3, high: 100.4, low: 99.5, close: 99.6 }
        : c
    );
    const bearEval = evaluateAmdDay({
      candles: bearModified,
      nowMs: targetTime,
      config: pocConfig,
      utcDateKey: bear.utcDateKey,
    });
    expect(bearEval.entrySignal?.mode).toBe('POC_RETEST');
    expect(bearEval.direction).toBe('SHORT');
  });

  it('handles sweep invalidation when maxSweepATR is exceeded on one or both sides', () => {
    const asiaRange = {
      high: 102,
      low: 98,
      mid: 100,
      height: 4,
      candleCount: 40,
      atrAtLock: 1,
      heightInAtr: 4,
      isValid: true,
    };

    const singleOvershoot: Candle[] = [
      { time: 1000, open: 98, high: 98.5, low: 91, close: 97, volume: 100 },
    ];
    const res1 = detectLondonSweep(singleOvershoot, asiaRange, DEFAULT_STRATEGY_CONFIG);
    expect(res1.sweep).toBeNull();
    expect(res1.invalidReason).toContain('maxSweepATR');

    const bothOvershoot: Candle[] = [
      { time: 1000, open: 98, high: 98.5, low: 92, close: 97, volume: 100 },
      { time: 2000, open: 101, high: 108, low: 100, close: 101, volume: 100 },
    ];
    const res2 = detectLondonSweep(bothOvershoot, asiaRange, DEFAULT_STRATEGY_CONFIG);
    expect(res2.sweep).toBeNull();
    expect(res2.invalidReason).toContain('Both sides');
  });

  it('handles edge cases in ATR, VolumeProfile, and Levels (ATR SL, partialTp1=false, SHORT)', () => {
    expect(getLatestAtr([], 14)).toBe(0);
    expect(calculateAtrSeries([{ time: 1, open: 10, high: 12, low: 9, close: 11, volume: 1 }], 14)).toEqual([3]);

    expect(computeVolumeProfile([], 50, 0.7)).toBeNull();
    const flatVp = computeVolumeProfile(
      [{ time: 1, open: 100, high: 100, low: 100, close: 100, volume: 0 }],
      20,
      0.7
    );
    expect(flatVp?.poc).toBe(100);

    const shortAtrRes = calculateLevels({
      direction: 'SHORT',
      entryPrice: 99,
      asiaRange: {
        high: 102,
        low: 98,
        mid: 100,
        height: 4,
        candleCount: 40,
        atrAtLock: 1,
        heightInAtr: 4,
        isValid: true,
      },
      volumeProfile: { poc: 100, vah: 101, val: 99, totalVolume: 100, usedRangeProxy: false, bins: [] },
      sweep: {
        direction: 'SHORT',
        sweepTime: 1000,
        sweepExtreme: 103,
        breachAmount: 1,
        breachPctOfRange: 0.25,
        breachInAtr: 1,
        candleIndex: 5,
      },
      atr: 1,
      previousDayHigh: 104,
      previousDayLow: 92,
      config: { ...DEFAULT_STRATEGY_CONFIG, slMode: 'ATR', partialTp1: false },
    });
    expect(shortAtrRes.levels?.slSource).toBe('ATR');
    expect(shortAtrRes.levels?.stopLoss).toBe(100.5);
  });

  it('covers paper daily context, markToMarket, breakeven stop after TP1, and loss/drawdown stats', () => {
    const inst = getInstrumentById('XAUUSD')!;
    let acc = createInitialAccountState(100_000);
    const opened = openPaperTrade({
      account: acc,
      instrument: inst,
      levels: {
        direction: 'SHORT',
        entry: 2500,
        stopLoss: 2510,
        tp1: 2485,
        tp2: 2470,
        riskDistance: 10,
        rewardTp1Distance: 15,
        rewardTp2Distance: 30,
        rrTp1: 1.5,
        rrTp2: 3,
        effectiveRR: 2.25,
        meetsMinRR: true,
        slSource: 'POC',
      },
      utcDateKey: '2025-05-14',
      openedAt: 1000,
      usdInrRate: 85,
      slippagePct: 0,
      config: DEFAULT_STRATEGY_CONFIG,
    });
    acc = opened.account;

    const ctx = getDailyAccountContext(acc, 'XAUUSD', '2025-05-14');
    expect(ctx.hasOpenTradeForInstrument).toBe(true);
    expect(ctx.tradesTakenTodayForInstrument).toBe(1);

    const mtm = markToMarketTrade(opened.trade, 2495, 85);
    expect(mtm.unrealizedPnlCoins).toBeGreaterThan(0);

    // Hit TP1 then reverse to hit breakeven SL
    const tp1Res = evaluateTradeOnCandle(
      opened.trade,
      { time: 2000, open: 2498, high: 2502, low: 2484, close: 2486, volume: 50 },
      85,
      DEFAULT_STRATEGY_CONFIG
    );
    expect(tp1Res.trade.status).toBe('TP1_PARTIAL');

    const beRes = evaluateTradeOnCandle(
      tp1Res.trade,
      { time: 3000, open: 2486, high: 2501, low: 2485, close: 2499, volume: 50 },
      85,
      DEFAULT_STRATEGY_CONFIG
    );
    expect(beRes.trade.status).toBe('CLOSED');
    expect(beRes.events[0]?.type).toBe('BREAKEVEN_SL_HIT');

    // Also test a losing trade for drawdown & profit factor
    const lossTrade = {
      ...beRes.trade,
      id: 'loss-1',
      totalPnlCoins: -1000,
      realizedPnlCoins: -1000,
      rMultiple: -1,
    };
    const stats = computePortfolioStats([beRes.trade, lossTrade], 100_000);
    expect(stats.losses).toBe(1);
    expect(stats.maxDrawdownCoins).toBeGreaterThan(0);
    expect(stats.profitFactor).toBeGreaterThan(0);

    // Zero balance sizing guard
    const zeroSizing = calculatePositionSizing({
      balanceCoins: 0,
      riskPct: 1,
      direction: 'LONG',
      entryPrice: 100,
      stopLoss: 95,
      tp1: 110,
      tp2: 115,
      usdInrRate: 85,
      slippagePct: 0,
      qtyDecimals: 2,
      partialTp1: true,
      tp1ClosePct: 0.5,
    });
    expect(zeroSizing.quantity).toBe(0);
  });
});
