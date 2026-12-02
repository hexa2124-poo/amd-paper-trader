'use client';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

let activeSentinel: WakeLockSentinelLike | null = null;

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export async function acquireWakeLock(): Promise<boolean> {
  if (!isWakeLockSupported()) return false;
  try {
    const wl = (navigator as unknown as {
      wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    }).wakeLock;
    activeSentinel = await wl.request('screen');
    return true;
  } catch {
    return false;
  }
}

export async function releaseWakeLock(): Promise<void> {
  if (activeSentinel && !activeSentinel.released) {
    try {
      await activeSentinel.release();
    } catch {
      // ignore
    }
  }
  activeSentinel = null;
}
