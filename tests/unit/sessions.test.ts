import { describe, expect, it } from 'vitest';
import { DEFAULT_STRATEGY_CONFIG } from '@config/strategy';
import {
  formatIstTime,
  formatUtcTime,
  getNextSessionCountdown,
  getSessionBoundsForUtcDay,
  getUtcDateKey,
  isTimestampInWindow,
} from '@/lib/utils/time';

describe('sessions & timezone utilities', () => {
  it('converts UTC timestamps accurately to IST (+05:30) and handles day rollover', () => {
    // 2025-05-14 20:00 UTC == 2025-05-15 01:30 IST
    const ts = Date.UTC(2025, 4, 14, 20, 0, 0);
    expect(getUtcDateKey(ts)).toBe('2025-05-14');
    expect(formatUtcTime(ts)).toBe('20:00 UTC');
    expect(formatIstTime(ts, true)).toBe('2025-05-15 01:30 IST');
  });

  it('classifies Asia, London, and NY session boundaries in UTC_FIXED mode', () => {
    const asiaStart = Date.UTC(2025, 4, 14, 0, 0, 0);
    const asiaLastMin = Date.UTC(2025, 4, 14, 6, 59, 0);
    const londonStart = Date.UTC(2025, 4, 14, 7, 0, 0);
    const nyEntryStart = Date.UTC(2025, 4, 14, 12, 30, 0);
    const nyEnd = Date.UTC(2025, 4, 14, 20, 0, 0);

    expect(isTimestampInWindow(asiaStart, DEFAULT_STRATEGY_CONFIG.sessions.asia, 'UTC_FIXED')).toBe(true);
    expect(isTimestampInWindow(asiaLastMin, DEFAULT_STRATEGY_CONFIG.sessions.asia, 'UTC_FIXED')).toBe(true);
    expect(isTimestampInWindow(londonStart, DEFAULT_STRATEGY_CONFIG.sessions.asia, 'UTC_FIXED')).toBe(false);
    expect(isTimestampInWindow(londonStart, DEFAULT_STRATEGY_CONFIG.sessions.london, 'UTC_FIXED')).toBe(true);
    expect(isTimestampInWindow(nyEntryStart, DEFAULT_STRATEGY_CONFIG.sessions.nyEntryWindow, 'UTC_FIXED')).toBe(true);
    expect(isTimestampInWindow(nyEnd, DEFAULT_STRATEGY_CONFIG.sessions.newYork, 'UTC_FIXED')).toBe(false);
  });

  it('shifts London/NY bounds during DST in IANA_DST mode', () => {
    const winterBounds = getSessionBoundsForUtcDay(
      '2025-01-15',
      DEFAULT_STRATEGY_CONFIG.sessions.london,
      'IANA_DST'
    );
    const summerBounds = getSessionBoundsForUtcDay(
      '2025-07-15',
      DEFAULT_STRATEGY_CONFIG.sessions.london,
      'IANA_DST'
    );
    // In winter London 08:00 local = 08:00 UTC; in summer (BST UTC+1) 08:00 local = 07:00 UTC
    expect(new Date(winterBounds.startMs).getUTCHours()).toBe(8);
    expect(new Date(summerBounds.startMs).getUTCHours()).toBe(7);
  });

  it('computes countdown to the next session across midnight UTC', () => {
    const lateUtc = Date.UTC(2025, 4, 14, 22, 0, 0);
    const countdown = getNextSessionCountdown(lateUtc, DEFAULT_STRATEGY_CONFIG);
    expect(countdown.currentSession).toBe('OUTSIDE');
    expect(countdown.nextSession).toBe('ASIA');
    expect(countdown.minutesUntilNext).toBe(120);
  });
});
