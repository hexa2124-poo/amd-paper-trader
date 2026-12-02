import { StrategyConfig } from '@config/strategy';
import {
  AsiaRange,
  ProposedLevels,
  SweepEvent,
  TradeDirection,
  VolumeProfile,
} from './types';

export function assertValidStopSide(
  direction: TradeDirection,
  entry: number,
  stopLoss: number
): void {
  if (!Number.isFinite(entry) || !Number.isFinite(stopLoss)) {
    throw new Error('Entry and Stop Loss must be finite numbers');
  }
  if (direction === 'LONG' && stopLoss >= entry) {
    throw new Error(`Invalid LONG stop loss (${stopLoss}) >= entry (${entry})`);
  }
  if (direction === 'SHORT' && stopLoss <= entry) {
    throw new Error(`Invalid SHORT stop loss (${stopLoss}) <= entry (${entry})`);
  }
}

export function calculateLevels(params: {
  direction: TradeDirection;
  entryPrice: number;
  asiaRange: AsiaRange;
  volumeProfile: VolumeProfile;
  sweep: SweepEvent;
  atr: number;
  previousDayHigh: number | null;
  previousDayLow: number | null;
  config: StrategyConfig;
}): { levels: ProposedLevels | null; rejectReason: string | null } {
  const {
    direction,
    entryPrice,
    asiaRange,
    volumeProfile,
    sweep,
    atr,
    previousDayHigh,
    previousDayLow,
    config,
  } = params;

  const safeAtr = atr > 0 ? atr : asiaRange.atrAtLock;

  const pocStop =
    direction === 'LONG'
      ? volumeProfile.poc - config.pocSlBufferATR * safeAtr
      : volumeProfile.poc + config.pocSlBufferATR * safeAtr;

  const sweepStop =
    direction === 'LONG'
      ? sweep.sweepExtreme - config.sweepSlBufferATR * safeAtr
      : sweep.sweepExtreme + config.sweepSlBufferATR * safeAtr;

  const atrStop =
    direction === 'LONG'
      ? entryPrice - config.atrSlMultiplier * safeAtr
      : entryPrice + config.atrSlMultiplier * safeAtr;

  let stopLoss: number | null = null;
  let slSource: 'POC' | 'SWEEP_EXTREME' | 'ATR' = config.slMode;

  if (config.slMode === 'POC') {
    const validStops: Array<{ price: number; source: 'POC' | 'SWEEP_EXTREME' }> = [];
    if (direction === 'LONG') {
      if (pocStop < entryPrice) validStops.push({ price: pocStop, source: 'POC' });
      if (sweepStop < entryPrice) validStops.push({ price: sweepStop, source: 'SWEEP_EXTREME' });
      if (validStops.length > 0) {
        // Nearer to entry for LONG = higher price
        validStops.sort((a, b) => b.price - a.price);
        stopLoss = validStops[0]!.price;
        slSource = validStops[0]!.source;
      }
    } else {
      if (pocStop > entryPrice) validStops.push({ price: pocStop, source: 'POC' });
      if (sweepStop > entryPrice) validStops.push({ price: sweepStop, source: 'SWEEP_EXTREME' });
      if (validStops.length > 0) {
        // Nearer to entry for SHORT = lower price
        validStops.sort((a, b) => a.price - b.price);
        stopLoss = validStops[0]!.price;
        slSource = validStops[0]!.source;
      }
    }
  } else if (config.slMode === 'SWEEP_EXTREME') {
    if (
      (direction === 'LONG' && sweepStop < entryPrice) ||
      (direction === 'SHORT' && sweepStop > entryPrice)
    ) {
      stopLoss = sweepStop;
      slSource = 'SWEEP_EXTREME';
    }
  } else {
    if (
      (direction === 'LONG' && atrStop < entryPrice) ||
      (direction === 'SHORT' && atrStop > entryPrice)
    ) {
      stopLoss = atrStop;
      slSource = 'ATR';
    }
  }

  if (stopLoss === null) {
    return {
      levels: null,
      rejectReason: 'No valid Stop Loss on the protective side of Entry',
    };
  }

  assertValidStopSide(direction, entryPrice, stopLoss);

  const riskDistance = Math.abs(entryPrice - stopLoss);
  if (riskDistance <= 0) {
    return { levels: null, rejectReason: 'Zero SL risk distance' };
  }

  // TP1 = opposite side of Asia range (or 1.5R fallback if entry is already beyond Asia boundary)
  let tp1 = direction === 'LONG' ? asiaRange.high : asiaRange.low;
  if (direction === 'LONG' && tp1 <= entryPrice) {
    tp1 = entryPrice + 1.5 * riskDistance;
  } else if (direction === 'SHORT' && tp1 >= entryPrice) {
    tp1 = entryPrice - 1.5 * riskDistance;
  }

  // TP2 = rrTarget * risk or Previous Day High/Low if further than minRR
  const rrTp2Target =
    direction === 'LONG'
      ? entryPrice + config.rrTarget * riskDistance
      : entryPrice - config.rrTarget * riskDistance;

  let tp2 = rrTp2Target;
  if (config.tp2Mode === 'PDH_PDL') {
    if (direction === 'LONG' && previousDayHigh !== null && previousDayHigh > entryPrice) {
      const pdhRR = (previousDayHigh - entryPrice) / riskDistance;
      if (pdhRR >= config.minRR) tp2 = previousDayHigh;
    } else if (direction === 'SHORT' && previousDayLow !== null && previousDayLow < entryPrice) {
      const pdlRR = (entryPrice - previousDayLow) / riskDistance;
      if (pdlRR >= config.minRR) tp2 = previousDayLow;
    }
  }

  // Ensure TP2 is never closer than TP1
  if (direction === 'LONG' && tp2 <= tp1) {
    tp2 = Math.max(tp1 + riskDistance * 0.5, rrTp2Target);
  } else if (direction === 'SHORT' && tp2 >= tp1) {
    tp2 = Math.min(tp1 - riskDistance * 0.5, rrTp2Target);
  }

  const rewardTp1Distance = Math.abs(tp1 - entryPrice);
  const rewardTp2Distance = Math.abs(tp2 - entryPrice);
  const rrTp1 = rewardTp1Distance / riskDistance;
  const rrTp2 = rewardTp2Distance / riskDistance;

  const effectiveRR = config.partialTp1
    ? config.tp1ClosePct * rrTp1 + (1 - config.tp1ClosePct) * rrTp2
    : rrTp2;

  const meetsMinRR = effectiveRR >= config.minRR;

  return {
    levels: {
      direction,
      entry: entryPrice,
      stopLoss,
      tp1,
      tp2,
      riskDistance,
      rewardTp1Distance,
      rewardTp2Distance,
      rrTp1,
      rrTp2,
      effectiveRR,
      meetsMinRR,
      slSource,
    },
    rejectReason: meetsMinRR
      ? null
      : `Setup skipped: RR too low (${effectiveRR.toFixed(2)}R < ${config.minRR.toFixed(1)}R)`,
  };
}
