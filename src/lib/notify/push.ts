import { AlertEventType } from './sound';
import { VIBRATION_PATTERNS } from './vibrate';

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return reg;
  } catch {
    return null;
  }
}

export async function showAppNotification(params: {
  event: AlertEventType;
  title: string;
  body: string;
  tag: string;
  url?: string;
}): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const requireInteraction =
    params.event === 'ENTRY_FILLED' ||
    params.event === 'TP_HIT' ||
    params.event === 'SL_HIT' ||
    params.event === 'TP1_HIT';

  const options: NotificationOptions & { vibrate?: number[] } = {
    body: params.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: params.tag,
    requireInteraction,
    vibrate: VIBRATION_PATTERNS[params.event],
    data: { url: params.url ?? '/trades' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(params.title, options);
        return true;
      }
    }
    new Notification(params.title, options);
    return true;
  } catch {
    return false;
  }
}
