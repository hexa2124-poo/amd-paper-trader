export type EntryMode = 'BOS' | 'POC_RETEST';
export type SlMode = 'POC' | 'SWEEP_EXTREME' | 'ATR';
export type Tp2Mode = 'RR' | 'PDH_PDL';
export type SessionMode = 'UTC_FIXED' | 'IANA_DST';

export interface SessionWindow {
  startMinutesUtc: number; // minutes from 00:00 UTC
  endMinutesUtc: number;   // minutes from 00:00 UTC
  ianaZone: string;
  localStartHour: number;
  localStartMinute: number;
  localEndHour: number;
  localEndMinute: number;
}

export interface StrategyConfig {
  sessionMode: SessionMode;
  sessions: {
    asia: SessionWindow;
    london: SessionWindow;
    newYork: SessionWindow;
    nyEntryWindow: SessionWindow;
  };
  atrPeriod: number;
  minAsiaCandles: number;
  minRangeATR: number;
  maxRangeATR: number;
  volumeProfileBins: number;
  valueAreaPct: number;
  minSweepPct: number;
  minSweepATR: number;
  maxSweepATR: number;
  entryMode: EntryMode;
  pocRetestToleranceATR: number;
  slMode: SlMode;
  pocSlBufferATR: number;
  sweepSlBufferATR: number;
  atrSlMultiplier: number;
  tp2Mode: Tp2Mode;
  rrTarget: number;
  minRR: number;
  partialTp1: boolean;
  tp1ClosePct: number;
  moveSlToBeOnTp1: boolean;
  maxTradesPerInstrumentPerDay: number;
  maxDailyLossPct: number;
  conservativeSlFirst: boolean;
}

export const DEFAULT_STRATEGY_CONFIG: StrategyConfig = {
  sessionMode: 'UTC_FIXED',
  sessions: {
    // Asia: 00:00 - 07:00 UTC (05:30 - 12:30 IST)
    asia: {
      startMinutesUtc: 0,
      endMinutesUtc: 7 * 60,
      ianaZone: 'Asia/Tokyo',
      localStartHour: 9,
      localStartMinute: 0,
      localEndHour: 16,
      localEndMinute: 0,
    },
    // London: 07:00 - 12:00 UTC (12:30 - 17:30 IST)
    london: {
      startMinutesUtc: 7 * 60,
      endMinutesUtc: 12 * 60,
      ianaZone: 'Europe/London',
      localStartHour: 8,
      localStartMinute: 0,
      localEndHour: 13,
      localEndMinute: 0,
    },
    // New York: 12:00 - 20:00 UTC (17:30 - 01:30 IST next day)
    newYork: {
      startMinutesUtc: 12 * 60,
      endMinutesUtc: 20 * 60,
      ianaZone: 'America/New_York',
      localStartHour: 8,
      localStartMinute: 0,
      localEndHour: 16,
      localEndMinute: 0,
    },
    // NY Entry Window: 12:30 - 16:00 UTC (18:00 - 21:30 IST)
    nyEntryWindow: {
      startMinutesUtc: 12 * 60 + 30,
      endMinutesUtc: 16 * 60,
      ianaZone: 'America/New_York',
      localStartHour: 8,
      localStartMinute: 30,
      localEndHour: 12,
      localEndMinute: 0,
    },
  },
  atrPeriod: 14,
  minAsiaCandles: 12,
  minRangeATR: 1.5,
  maxRangeATR: 18.0,
  volumeProfileBins: 50,
  valueAreaPct: 0.7,
  minSweepPct: 0.05,
  minSweepATR: 0.2,
  maxSweepATR: 4.0,
  entryMode: 'BOS',
  pocRetestToleranceATR: 0.15,
  slMode: 'POC',
  pocSlBufferATR: 0.5,
  sweepSlBufferATR: 0.25,
  atrSlMultiplier: 1.5,
  tp2Mode: 'RR',
  rrTarget: 3.0,
  minRR: 2.0,
  partialTp1: true,
  tp1ClosePct: 0.5,
  moveSlToBeOnTp1: true,
  maxTradesPerInstrumentPerDay: 1,
  maxDailyLossPct: 3.0,
  conservativeSlFirst: true,
};

