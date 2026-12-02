import { describe, expect, it } from 'vitest';
import { DEFAULT_STRATEGY_CONFIG } from '@config/strategy';
import { computeAsiaRange } from '@/lib/strategy/asiaRange';
import { computeVolumeProfile } from '@/lib/strategy/volumeProfile';
import { Candle } from '@/lib/strategy/types';

describe('asiaRange & volumeProfile', () => {
  it('computes Asia High/Low and rejects ranges outside ATR bounds', () => {
    const candles: Candle[] = Array.from({ length: 15 }, (_, i) => ({
      time: i * 300_000,
      open: 100,
      high: 105,
      low: 100,
      close: 102,
      volume: 10,
    }));

    const valid = computeAsiaRange(candles, 2.0, DEFAULT_STRATEGY_CONFIG);
    expect(valid).not.toBeNull();
    expect(valid!.high).toBe(105);
    expect(valid!.low).toBe(100);
    expect(valid!.heightInAtr).toBe(2.5);
    expect(valid!.isValid).toBe(true);

    // Too narrow: height 5 with ATR 5 => 1.0x < 1.5x
    const narrow = computeAsiaRange(candles, 5.0, DEFAULT_STRATEGY_CONFIG);
    expect(narrow!.isValid).toBe(false);
    expect(narrow!.invalidReason).toContain('too narrow');

    // Too wide: height 5 with ATR 0.1 => 50x > 18x
    const wide = computeAsiaRange(candles, 0.1, DEFAULT_STRATEGY_CONFIG);
    expect(wide!.isValid).toBe(false);
    expect(wide!.invalidReason).toContain('too wide');

    // Insufficient candles
    const tooFew = computeAsiaRange(candles.slice(0, 5), 2.0, DEFAULT_STRATEGY_CONFIG);
    expect(tooFew!.isValid).toBe(false);
    expect(tooFew!.invalidReason).toContain('Insufficient');
  });

  it('computes POC and 70% Value Area (VAH/VAL) on known volume input', () => {
    // 10 candles: heavy volume concentrated around 104-106 inside [100, 110]
    const candles: Candle[] = [
      { time: 1, open: 100, high: 102, low: 100, close: 101, volume: 10 },
      { time: 2, open: 108, high: 110, low: 108, close: 109, volume: 10 },
      { time: 3, open: 104.5, high: 105.5, low: 104.5, close: 105, volume: 1000 },
      { time: 4, open: 104.6, high: 105.4, low: 104.6, close: 105.1, volume: 1000 },
    ];

    const vp = computeVolumeProfile(candles, 20, 0.7);
    expect(vp).not.toBeNull();
    expect(vp!.usedRangeProxy).toBe(false);
    expect(vp!.poc).toBeGreaterThanOrEqual(104.4);
    expect(vp!.poc).toBeLessThanOrEqual(105.6);
    expect(vp!.vah).toBeGreaterThanOrEqual(vp!.poc);
    expect(vp!.val).toBeLessThanOrEqual(vp!.poc);
    expect(vp!.vah - vp!.val).toBeLessThan(4); // concentrated value area
  });

  it('falls back cleanly to range proxy when feed reports zero volume', () => {
    const candles: Candle[] = [
      { time: 1, open: 1.1, high: 1.102, low: 1.099, close: 1.101, volume: 0 },
      { time: 2, open: 1.101, high: 1.103, low: 1.1, close: 1.102, volume: 0 },
    ];
    const vp = computeVolumeProfile(candles, 20, 0.7);
    expect(vp).not.toBeNull();
    expect(vp!.usedRangeProxy).toBe(true);
    expect(vp!.poc).toBeGreaterThan(1.099);
    expect(vp!.poc).toBeLessThan(1.103);
  });
});
