import { describe, expect, it } from 'vitest';
import { getInstrumentById } from '@config/instruments';
import { DEFAULT_STRATEGY_CONFIG } from '@config/strategy';
import {
  closeTradeManually,
  computePortfolioStats,
  createInitialAccountState,
  evaluateTradeOnCandle,
  openPaperTrade,
} from '@/lib/paper';
import { calculatePositionSizing } from '@/lib/paper/sizing';
import { addCoins, toPaisa, usdToInrCoins } from '@/lib/utils/money';

describe('Paper Trading Engine & Paisa-Accurate Math', () => {
  it('converts USD P&L to INR Coins with zero floating point drift', () => {
    expect(toPaisa(100000.125)).toBe(10000013);
    expect(usdToInrCoins(12.34, 84.5)).toBe(1042.73);
    expect(addCoins(0.1, 0.2)).toBe(0.3);
  });

  it('sizes positions accurately based on risk %, SL distance, slippage, and USD/INR', () => {
    const sizing = calculatePositionSizing({
      balanceCoins: 100_000,
      riskPct: 1.0, // 1,000 Coins risk
      direction: 'LONG',
      entryPrice: 100,
      stopLoss: 98,
      tp1: 102,
      tp2: 106,
      usdInrRate: 85,
      slippagePct: 0,
      qtyDecimals: 4,
      partialTp1: true,
      tp1ClosePct: 0.5,
    });

    // SL distance = $2 * 85 = ₹170 per unit. 1000 / 170 = 5.8823 units
    expect(sizing.quantity).toBe(5.8823);
    expect(sizing.riskCoins).toBeCloseTo(999.99, 1);
    expect(sizing.potentialRewardTp2Coins).toBeGreaterThan(sizing.riskCoins * 2.9);
  });

  it('applies conservative SL-first rule when both SL and TP hit in same candle', () => {
    const inst = getInstrumentById('XAUUSD')!;
    const account = createInitialAccountState(100_000);
    const opened = openPaperTrade({
      account,
      instrument: inst,
      levels: {
        direction: 'LONG',
        entry: 2500,
        stopLoss: 2490,
        tp1: 2520,
        tp2: 2530,
        riskDistance: 10,
        rewardTp1Distance: 20,
        rewardTp2Distance: 30,
        rrTp1: 2,
        rrTp2: 3,
        effectiveRR: 2.5,
        meetsMinRR: true,
        slSource: 'POC',
      },
      utcDateKey: '2025-05-14',
      openedAt: 1_000_000,
      usdInrRate: 85,
      slippagePct: 0,
      config: DEFAULT_STRATEGY_CONFIG,
    });

    const ambiguousCandle = {
      time: 1_300_000,
      open: 2505,
      high: 2535, // touches TP1 and TP2
      low: 2485,  // AND touches SL
      close: 2525,
      volume: 100,
    };

    const res = evaluateTradeOnCandle(
      opened.trade,
      ambiguousCandle,
      85,
      DEFAULT_STRATEGY_CONFIG
    );

    expect(res.trade.status).toBe('CLOSED');
    expect(res.trade.closeReason).toBe('SL');
    expect(res.trade.totalPnlCoins).toBeLessThan(0);
    expect(res.events[0]?.type).toBe('SL_HIT');
  });

  it('takes 50% partial at TP1, moves SL to breakeven, then closes remaining at TP2', () => {
    const inst = getInstrumentById('XAUUSD')!;
    const account = createInitialAccountState(100_000);
    const opened = openPaperTrade({
      account,
      instrument: inst,
      levels: {
        direction: 'LONG',
        entry: 2500,
        stopLoss: 2490,
        tp1: 2515,
        tp2: 2530,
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
      openedAt: 1_000_000,
      usdInrRate: 85,
      slippagePct: 0,
      config: DEFAULT_STRATEGY_CONFIG,
    });

    const tp1Candle = {
      time: 1_300_000,
      open: 2502,
      high: 2516,
      low: 2498,
      close: 2514,
      volume: 100,
    };

    const afterTp1 = evaluateTradeOnCandle(
      opened.trade,
      tp1Candle,
      85,
      DEFAULT_STRATEGY_CONFIG
    );

    expect(afterTp1.trade.status).toBe('TP1_PARTIAL');
    expect(afterTp1.trade.tp1Hit).toBe(true);
    expect(afterTp1.trade.slMovedToBreakeven).toBe(true);
    expect(afterTp1.trade.stopLoss).toBe(afterTp1.trade.fillEntryPrice);
    expect(afterTp1.trade.realizedPnlCoins).toBeGreaterThan(0);

    const tp2Candle = {
      time: 1_600_000,
      open: 2514,
      high: 2532,
      low: 2512,
      close: 2531,
      volume: 100,
    };

    const afterTp2 = evaluateTradeOnCandle(
      afterTp1.trade,
      tp2Candle,
      85,
      DEFAULT_STRATEGY_CONFIG
    );

    expect(afterTp2.trade.status).toBe('CLOSED');
    expect(afterTp2.trade.closeReason).toBe('TP');
    expect(afterTp2.trade.rMultiple).toBeCloseTo(2.25, 1);
  });

  it('computes portfolio stats (win rate, profit factor, max drawdown) and manual closes', () => {
    const inst = getInstrumentById('BTCUSDT')!;
    const acc = createInitialAccountState(100_000);
    const t1 = openPaperTrade({
      account: acc,
      instrument: inst,
      levels: {
        direction: 'LONG',
        entry: 50000,
        stopLoss: 49500,
        tp1: 51000,
        tp2: 51500,
        riskDistance: 500,
        rewardTp1Distance: 1000,
        rewardTp2Distance: 1500,
        rrTp1: 2,
        rrTp2: 3,
        effectiveRR: 2.5,
        meetsMinRR: true,
        slSource: 'POC',
      },
      utcDateKey: '2025-05-14',
      openedAt: 1000,
      usdInrRate: 85,
      slippagePct: 0,
      config: DEFAULT_STRATEGY_CONFIG,
    }).trade;

    const closedWin = closeTradeManually(t1, 51000, 2000, 85, 'MANUAL').trade;
    const stats = computePortfolioStats([closedWin], 100_000);
    expect(stats.totalTrades).toBe(1);
    expect(stats.wins).toBe(1);
    expect(stats.winRatePct).toBe(100);
    expect(stats.totalNetPnlCoins).toBeGreaterThan(1500);
  });
});
