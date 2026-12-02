export type AlertEventType =
  | 'SETUP_READY'
  | 'ENTRY_FILLED'
  | 'TP1_HIT'
  | 'TP_HIT'
  | 'SL_HIT'
  | 'MANUAL_CLOSE'
  | 'DAILY_LOSS_LIMIT'
  | 'SESSION_SOON';

export interface ToneStep {
  freq: number;
  durationMs: number;
  delayMs: number;
  type: OscillatorType;
}

export const SOUND_PATTERNS: Record<AlertEventType, ToneStep[]> = {
  SETUP_READY: [
    { freq: 587.33, durationMs: 110, delayMs: 0, type: 'sine' },
    { freq: 880, durationMs: 160, delayMs: 120, type: 'sine' },
  ],
  ENTRY_FILLED: [
    { freq: 523.25, durationMs: 100, delayMs: 0, type: 'triangle' },
    { freq: 659.25, durationMs: 100, delayMs: 110, type: 'triangle' },
    { freq: 783.99, durationMs: 180, delayMs: 220, type: 'triangle' },
  ],
  TP1_HIT: [
    { freq: 659.25, durationMs: 120, delayMs: 0, type: 'sine' },
    { freq: 987.77, durationMs: 200, delayMs: 130, type: 'sine' },
  ],
  TP_HIT: [
    { freq: 523.25, durationMs: 100, delayMs: 0, type: 'sine' },
    { freq: 659.25, durationMs: 100, delayMs: 100, type: 'sine' },
    { freq: 783.99, durationMs: 100, delayMs: 200, type: 'sine' },
    { freq: 1046.5, durationMs: 260, delayMs: 300, type: 'sine' },
  ],
  SL_HIT: [
    { freq: 349.23, durationMs: 180, delayMs: 0, type: 'sawtooth' },
    { freq: 246.94, durationMs: 260, delayMs: 190, type: 'sawtooth' },
  ],
  MANUAL_CLOSE: [{ freq: 440, durationMs: 140, delayMs: 0, type: 'sine' }],
  DAILY_LOSS_LIMIT: [
    { freq: 392, durationMs: 160, delayMs: 0, type: 'square' },
    { freq: 311.13, durationMs: 160, delayMs: 180, type: 'square' },
    { freq: 261.63, durationMs: 280, delayMs: 360, type: 'square' },
  ],
  SESSION_SOON: [{ freq: 740, durationMs: 130, delayMs: 0, type: 'sine' }],
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export async function unlockAudioContext(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }
  return ctx.state === 'running';
}

export function playAlertSound(
  event: AlertEventType,
  volume = 0.6,
  preset: 'classic' | 'chime' | 'crisp' = 'classic'
): ToneStep[] {
  const steps = SOUND_PATTERNS[event];
  const ctx = getAudioContext();
  if (!ctx || volume <= 0) return steps;

  const pitchScale = preset === 'chime' ? 1.12 : preset === 'crisp' ? 1.25 : 1;
  const clampedVol = Math.min(1, Math.max(0.01, volume)) * 0.22;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => undefined);
  }

  const now = ctx.currentTime;
  for (const step of steps) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = preset === 'chime' ? 'sine' : step.type;
    osc.frequency.setValueAtTime(step.freq * pitchScale, now + step.delayMs / 1000);

    const startSec = now + step.delayMs / 1000;
    const endSec = startSec + step.durationMs / 1000;
    gain.gain.setValueAtTime(0.0001, startSec);
    gain.gain.exponentialRampToValueAtTime(clampedVol, startSec + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, endSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startSec);
    osc.stop(endSec + 0.02);
  }

  return steps;
}
