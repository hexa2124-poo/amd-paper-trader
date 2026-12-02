import { SessionMode, SessionWindow, StrategyConfig } from '@config/strategy';

export type SessionName = 'ASIA' | 'LONDON' | 'NEW_YORK' | 'OUTSIDE';

const IST_TIMEZONE = 'Asia/Kolkata';

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  const key = timeZone;
  let fmt = formatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    formatterCache.set(key, fmt);
  }
  return fmt;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  minutesOfDay: number;
  dateStr: string;
}

export function getZonedParts(tsMs: number, timeZone: string): ZonedParts {
  const parts = getFormatter(timeZone).formatToParts(new Date(tsMs));
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = Number(map.year ?? 1970);
  const month = Number(map.month ?? 1);
  const day = Number(map.day ?? 1);
  const rawHour = Number(map.hour ?? 0);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute ?? 0);
  const second = Number(map.second ?? 0);
  const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    minutesOfDay: hour * 60 + minute,
    dateStr,
  };
}

/**
 * Returns the UTC trading date string (YYYY-MM-DD) for a timestamp in milliseconds.
 */
export function getUtcDateKey(tsMs: number): string {
  const d = new Date(tsMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getUtcMinutesOfDay(tsMs: number): number {
  const d = new Date(tsMs);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function isTimestampInWindow(
  tsMs: number,
  window: SessionWindow,
  mode: SessionMode
): boolean {
  if (mode === 'UTC_FIXED') {
    const mins = getUtcMinutesOfDay(tsMs);
    return mins >= window.startMinutesUtc && mins < window.endMinutesUtc;
  }
  const parts = getZonedParts(tsMs, window.ianaZone);
  const start = window.localStartHour * 60 + window.localStartMinute;
  const end = window.localEndHour * 60 + window.localEndMinute;
  return parts.minutesOfDay >= start && parts.minutesOfDay < end;
}

export function formatUtcTime(tsMs: number): string {
  const d = new Date(tsMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} UTC`;
}

export function formatIstTime(tsMs: number, includeDate = false): string {
  const p = getZonedParts(tsMs, IST_TIMEZONE);
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  if (includeDate) {
    return `${p.dateStr} ${hh}:${mm} IST`;
  }
  return `${hh}:${mm} IST`;
}

export function formatIstShort(tsMs: number): string {
  return formatIstTime(tsMs, false);
}

export function formatUtcMinutesToIstLabel(utcMinutes: number): string {
  const base = Date.UTC(2025, 0, 1, 0, utcMinutes, 0);
  const p = getZonedParts(base, IST_TIMEZONE);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')} IST`;
}

export function getSessionBoundsForUtcDay(
  utcDateKey: string,
  window: SessionWindow,
  mode: SessionMode
): { startMs: number; endMs: number } {
  const [yStr, mStr, dStr] = utcDateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dayStartMs = Date.UTC(y, m - 1, d, 0, 0, 0);

  if (mode === 'UTC_FIXED') {
    return {
      startMs: dayStartMs + window.startMinutesUtc * 60_000,
      endMs: dayStartMs + window.endMinutesUtc * 60_000,
    };
  }

  // In IANA_DST mode, scan the 24h UTC day in 15-min increments to locate local session bounds
  let startMs = dayStartMs + window.startMinutesUtc * 60_000;
  let endMs = dayStartMs + window.endMinutesUtc * 60_000;
  let foundStart = false;
  for (let offsetMin = 0; offsetMin < 24 * 60; offsetMin += 15) {
    const t = dayStartMs + offsetMin * 60_000;
    const inside = isTimestampInWindow(t, window, 'IANA_DST');
    if (inside && !foundStart) {
      startMs = t;
      foundStart = true;
    } else if (!inside && foundStart) {
      endMs = t;
      break;
    }
  }
  return { startMs, endMs };
}

export function getNextSessionCountdown(
  nowMs: number,
  config: StrategyConfig
): {
  currentSession: SessionName;
  nextSession: Exclude<SessionName, 'OUTSIDE'>;
  msUntilNext: number;
  minutesUntilNext: number;
} {
  const todayKey = getUtcDateKey(nowMs);
  const tomorrowKey = getUtcDateKey(nowMs + 24 * 60 * 60_000);

  const asia = getSessionBoundsForUtcDay(todayKey, config.sessions.asia, config.sessionMode);
  const london = getSessionBoundsForUtcDay(todayKey, config.sessions.london, config.sessionMode);
  const ny = getSessionBoundsForUtcDay(todayKey, config.sessions.newYork, config.sessionMode);
  const nextAsia = getSessionBoundsForUtcDay(tomorrowKey, config.sessions.asia, config.sessionMode);

  let currentSession: SessionName = 'OUTSIDE';
  if (nowMs >= asia.startMs && nowMs < asia.endMs) currentSession = 'ASIA';
  else if (nowMs >= london.startMs && nowMs < london.endMs) currentSession = 'LONDON';
  else if (nowMs >= ny.startMs && nowMs < ny.endMs) currentSession = 'NEW_YORK';

  const candidates: Array<{ name: Exclude<SessionName, 'OUTSIDE'>; startMs: number }> = [
    { name: 'ASIA', startMs: asia.startMs },
    { name: 'LONDON', startMs: london.startMs },
    { name: 'NEW_YORK', startMs: ny.startMs },
    { name: 'ASIA', startMs: nextAsia.startMs },
  ];

  const next = candidates.find((c) => c.startMs > nowMs) ?? candidates[3]!;
  const msUntilNext = Math.max(0, next.startMs - nowMs);
  return {
    currentSession,
    nextSession: next.name,
    msUntilNext,
    minutesUntilNext: Math.ceil(msUntilNext / 60_000),
  };
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}
