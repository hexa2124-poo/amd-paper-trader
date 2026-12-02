import { StrategyConfig } from '@config/strategy';
import { AsiaRange, Candle } from './types';

export function computeAsiaRange(
  asiaCandles: Candle[],
  atrAtLock: number,
  config: StrategyConfig
): AsiaRange | null {
  if (asiaCandles.length === 0) {
    return null;
  }

  let high = -Infinity;
  let low = Infinity;
  for (const c of asiaCandles) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
  }

  const height = Math.max(0, high - low);
  const mid = (high + low) / 2;
  const safeAtr = atrAtLock > 0 ? atrAtLock : height > 0 ? height / 4 : 1;
  const heightInAtr = safeAtr > 0 ? height / safeAtr : 0;

  let isValid = true;
  let invalidReason: string | undefined;

  if (asiaCandles.length < config.minAsiaCandles) {
    isValid = false;
    invalidReason = `Insufficient Asia candles (${asiaCandles.length}/${config.minAsiaCandles})`;
  } else if (height <= 0) {
    isValid = false;
    invalidReason = 'Asia range has zero height';
  } else if (heightInAtr < config.minRangeATR) {
    isValid = false;
    invalidReason = `Asia range too narrow (${heightInAtr.toFixed(2)}x ATR < ${config.minRangeATR}x)`;
  } else if (heightInAtr > config.maxRangeATR) {
    isValid = false;
    invalidReason = `Asia range too wide (${heightInAtr.toFixed(2)}x ATR > ${config.maxRangeATR}x)`;
  }

  return {
    high,
    low,
    mid,
    height,
    candleCount: asiaCandles.length,
    atrAtLock: safeAtr,
    heightInAtr,
    isValid,
    invalidReason,
  };
}
