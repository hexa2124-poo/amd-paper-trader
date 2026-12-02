import { afterEach, describe, expect, it, vi } from 'vitest';
import { dispatchAlertEvent } from '@/lib/notify/events';
import { SOUND_PATTERNS } from '@/lib/notify/sound';
import { VIBRATION_PATTERNS } from '@/lib/notify/vibrate';
import { DEFAULT_NOTIFICATION_SETTINGS } from '@/lib/paper/store';

describe('Notifications: Sound + Vibration + ServiceWorker Notification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('maps ENTRY_FILLED and TP_HIT to distinct sound & vibration patterns and calls SW showNotification', async () => {
    const vibrateMock = vi.fn().mockReturnValue(true);
    const showNotificationMock = vi.fn().mockResolvedValue(undefined);
    const oscStartMock = vi.fn();
    const oscStopMock = vi.fn();

    class MockAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: oscStartMock,
          stop: oscStopMock,
        };
      }
      createGain() {
        return {
          gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
        };
      }
    }

    vi.stubGlobal('window', {
      AudioContext: MockAudioContext,
      Notification: { permission: 'granted' },
    });
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('navigator', {
      vibrate: vibrateMock,
      serviceWorker: {
        getRegistration: vi.fn().mockResolvedValue({
          showNotification: showNotificationMock,
        }),
      },
    });

    const entryRes = await dispatchAlertEvent({
      type: 'ENTRY_FILLED',
      title: 'Entry Filled',
      body: 'Long BTC',
      instrumentId: 'BTCUSDT',
      tradeId: 't1',
      settings: { ...DEFAULT_NOTIFICATION_SETTINGS, pushEnabled: true },
    });

    expect(entryRes.soundSteps).toEqual(SOUND_PATTERNS.ENTRY_FILLED);
    expect(entryRes.vibrationPattern).toEqual(VIBRATION_PATTERNS.ENTRY_FILLED);
    expect(vibrateMock).toHaveBeenCalledWith(VIBRATION_PATTERNS.ENTRY_FILLED);
    expect(oscStartMock).toHaveBeenCalledTimes(SOUND_PATTERNS.ENTRY_FILLED.length);
    expect(entryRes.notificationSent).toBe(true);
    expect(showNotificationMock).toHaveBeenCalledWith(
      'Entry Filled',
      expect.objectContaining({
        requireInteraction: true,
        vibrate: VIBRATION_PATTERNS.ENTRY_FILLED,
      })
    );

    const tpRes = await dispatchAlertEvent({
      type: 'TP_HIT',
      title: 'TP Hit',
      body: '+₹2500',
      settings: { ...DEFAULT_NOTIFICATION_SETTINGS, pushEnabled: true },
    });

    expect(tpRes.soundSteps).toEqual(SOUND_PATTERNS.TP_HIT);
    expect(tpRes.vibrationPattern).toEqual(VIBRATION_PATTERNS.TP_HIT);
    expect(tpRes.soundSteps).not.toEqual(entryRes.soundSteps);
  });

  it('gracefully skips vibration when navigator.vibrate is unavailable (e.g. iOS Safari)', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', {});

    const res = await dispatchAlertEvent({
      type: 'SL_HIT',
      title: 'SL Hit',
      body: 'Stopped out',
      settings: { ...DEFAULT_NOTIFICATION_SETTINGS, soundEnabled: false, pushEnabled: false },
    });

    expect(res.vibrationPattern).toBeNull();
    expect(res.entry.type).toBe('SL_HIT');
  });
});
