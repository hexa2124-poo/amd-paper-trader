import { AlertLogEntry, NotificationSettings } from '../paper/store';
import { showAppNotification } from './push';
import { AlertEventType, playAlertSound, ToneStep } from './sound';
import { triggerVibration } from './vibrate';

export interface DispatchAlertResult {
  entry: AlertLogEntry;
  soundSteps: ToneStep[] | null;
  vibrationPattern: number[] | null;
  notificationSent: boolean;
}

export async function dispatchAlertEvent(params: {
  type: AlertEventType;
  title: string;
  body: string;
  instrumentId?: string;
  tradeId?: string;
  url?: string;
  tag?: string;
  settings: NotificationSettings;
}): Promise<DispatchAlertResult> {
  const { type, title, body, instrumentId, tradeId, url, tag, settings } = params;

  const soundSteps = settings.soundEnabled
    ? playAlertSound(type, settings.volume, settings.tonePreset)
    : null;

  const vibrationPattern = settings.vibrationEnabled ? triggerVibration(type) : null;

  const notificationSent = settings.pushEnabled
    ? await showAppNotification({
        event: type,
        title,
        body,
        tag: tag ?? `${type}-${instrumentId ?? 'all'}-${tradeId ?? Date.now()}`,
        url: url ?? (tradeId ? '/trades' : '/'),
      })
    : false;

  const entry: AlertLogEntry = {
    id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    time: Date.now(),
    type,
    title,
    body,
    instrumentId,
    tradeId,
  };

  return {
    entry,
    soundSteps,
    vibrationPattern,
    notificationSent,
  };
}

