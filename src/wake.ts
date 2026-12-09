import type { WakeState } from './view.ts';

let sentinel: WakeLockSentinel | null = null;

export async function setWakeLock(on: boolean): Promise<WakeState> {
  if (!on) {
    try {
      await sentinel?.release();
    } catch {
      /* Already released. */
    }
    sentinel = null;
    return 'off';
  }
  if (!('wakeLock' in navigator)) return 'unsupported';
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => {
      sentinel = null;
    });
    return 'on';
  } catch {
    return 'denied';
  }
}

export function bindWakeResume(getWanted: () => boolean, onChange: (state: WakeState) => void): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && getWanted()) {
      void setWakeLock(true).then(onChange);
    }
  });
}

export function buzz(enabled: boolean, pattern: number | number[] = 12): void {
  if (!enabled || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* Some browsers block vibration without a user gesture, or entirely. */
  }
}

export async function askPersistentStorage(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* Persistence is a hint. The game still lives in IndexedDB. */
  }
}
