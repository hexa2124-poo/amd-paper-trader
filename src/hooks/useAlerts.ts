'use client';

import { useCallback, useEffect } from 'react';
import {
  registerAppServiceWorker,
  requestNotificationPermission,
} from '@/lib/notify/push';
import { playAlertSound, unlockAudioContext } from '@/lib/notify/sound';
import { triggerVibration } from '@/lib/notify/vibrate';
import { acquireWakeLock, releaseWakeLock } from '@/lib/notify/wakeLock';
import { useAppStore } from './useAppStore';

export function useAlerts() {
  const alertsUnlocked = useAppStore((s) => s.alertsUnlocked);
  const setAlertsUnlocked = useAppStore((s) => s.setAlertsUnlocked);
  const notifications = useAppStore((s) => s.notifications);
  const updateNotificationSettings = useAppStore((s) => s.updateNotificationSettings);
  const alertLog = useAppStore((s) => s.alertLog);
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const alertDrawerOpen = useAppStore((s) => s.alertDrawerOpen);
  const setAlertDrawerOpen = useAppStore((s) => s.setAlertDrawerOpen);
  const emitAlert = useAppStore((s) => s.emitAlert);

  const enableAlerts = useCallback(async () => {
    await registerAppServiceWorker();
    await unlockAudioContext();
    const perm = await requestNotificationPermission();
    updateNotificationSettings({ pushEnabled: perm === 'granted' });
    playAlertSound('SETUP_READY', notifications.volume, notifications.tonePreset);
    triggerVibration('SETUP_READY');
    setAlertsUnlocked(true);
    await emitAlert({
      type: 'SETUP_READY',
      title: 'Alerts Enabled',
      body: `Sound active${perm === 'granted' ? ' • Push notifications active' : ' • Push permission not granted'}`,
    });
  }, [
    emitAlert,
    notifications.tonePreset,
    notifications.volume,
    setAlertsUnlocked,
    updateNotificationSettings,
  ]);

  useEffect(() => {
    if (notifications.keepScreenAwake) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && notifications.keepScreenAwake) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void releaseWakeLock();
    };
  }, [notifications.keepScreenAwake]);

  return {
    alertsUnlocked,
    notifications,
    alertLog,
    toasts,
    alertDrawerOpen,
    setAlertDrawerOpen,
    dismissToast,
    enableAlerts,
    emitAlert,
  };
}
