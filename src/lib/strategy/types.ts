export interface Candle {
  /** Unix timestamp in milliseconds (candle open time) */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type TradeDirection = 'LONG' | 'SHORT';

export type AmdPhase = 'ACCUMULATION' | 'MANIPULATION' | 'DISTRIBUTION' | 'STANDBY';

export type StrategyState =
  | 'WAITING_ASIA'
  | 'ASIA_RANGE_LOCKED'
  | 'LONDON_SWEEP_DETECTED'
  | 'RECLAIM_CONFIRMED'
  | 'ENTRY_WINDOW'
  | 'IN_TRADE'
  | 'CLOSED'
  | 'INVALIDATED';

export interface SessionBounds {
  utcDateKey: string;
  asiaStartMs: number;
  asiaEndMs: number;
  londonStartMs: number;
  londonEndMs: number;
  nyStartMs: number;
  nyEndMs: number;
  nyEntryStartMs: number;
  nyEntryEndMs: number;
}

export interface AsiaRange {
  high: number;
  low: number;
  mid: number;
  height: number;
  candleCount: number;
  atrAtLock: number;
  heightInAtr: number;
  isValid: boolean;
  invalidReason?: string;
}

export interface VolumeProfileBin {
  index: number;
  low: number;
  high: number;
  mid: number;
  volume: number;
}

export interface VolumeProfile {
  poc: number;
  vah: number;
  val: number;
  totalVolume: number;
  usedRangeProxy: boolean;
  bins: VolumeProfileBin[];
}

export interface SweepEvent {
  direction: TradeDirection; // LONG if swept below Asia Low, SHORT if swept above Asia High
  sweepTime: number;
  sweepExtreme: number; // lowest low (LONG) or highest high (SHORT)
  breachAmount: number;
  breachPctOfRange: number;
  breachInAtr: number;
  candleIndex: number;
}

export interface ReclaimEvent {
  direction: TradeDirection;
  reclaimTime: number;
  reclaimPrice: number; // close price back inside range
  candleIndex: number;
}

export interface EntrySignal {
  direction: TradeDirection;
  mode: 'BOS' | 'POC_RETEST';
  entryTime: number;
  entryPrice: number;
  candleIndex: number;
  reason: string;
}

export interface ProposedLevels {
  direction: TradeDirection;
  entry: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  riskDistance: number;
  rewardTp1Distance: number;
  rewardTp2Distance: number;
  rrTp1: number;
  rrTp2: number;
  effectiveRR: number;
  meetsMinRR: boolean;
  slSource: 'POC' | 'SWEEP_EXTREME' | 'ATR';
}

export interface FilterCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface DailyAccountContext {
  tradesTakenTodayForInstrument: number;
  dailyPnlCoins: number;
  dayStartBalanceCoins: number;
  hasOpenTradeForInstrument: boolean;
  hasClosedTradeTodayForInstrument: boolean;
}

export interface StrategyEvaluation {
  utcDateKey: string;
  state: StrategyState;
  phase: AmdPhase;
  direction: TradeDirection | null;
  sessionBounds: SessionBounds;
  atr: number;
  previousDayHigh: number | null;
  previousDayLow: number | null;
  asiaRange: AsiaRange | null;
  volumeProfile: VolumeProfile | null;
  sweep: SweepEvent | null;
  reclaim: ReclaimEvent | null;
  entrySignal: EntrySignal | null;
  levels: ProposedLevels | null;
  filters: FilterCheck[];
  skipReason: string | null;
  setupReady: boolean;
}
