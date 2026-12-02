import { AlertEventType } from './sound';

export const VIBRATION_PATTERNS: Record<AlertEventType, number[]> = {
  SETUP_READY: [120, 60, 120],
  ENTRY_FILLED: [180, 80, 180],
  TP1_HIT: [140, 60, 220],
  TP_HIT: [150, 70, 150, 70, 300],
  SL_HIT: [400, 120, 400],
  MANUAL_CLOSE: [100],
  DAILY_LOSS_LIMIT: [500, 150, 500],
  SESSION_SOON: [90, 50, 90],
};

export function isVibrationSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function triggerVibration(event: AlertEventType): number[] | null {
  const pattern = VIBRATION_PATTERNS[event];
  if (!isVibrationSupported()) return null;
  try {
    navigator.vibrate(pattern);
    return pattern;
  } catch {
    return null;
  }
}
