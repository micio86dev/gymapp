// Keeps the screen on while a workout is open, so the rest countdown stays visible.
// The lock is released by the system when the page is hidden, so it is requested again on return.
// Where the Wake Lock API is missing or refused, nothing happens: the timer still works from timestamps.

import { shouldRequestWakeLock } from '../lib/wake-lock-policy';

let sentinel: WakeLockSentinel | null = null;
// A request in flight. Stored, so two quick visibility changes cannot both acquire a lock and drop one.
let pending: Promise<void> | null = null;
let listening = false;

function request(): Promise<void> {
  const allowed = shouldRequestWakeLock({
    supported: typeof navigator !== 'undefined' && 'wakeLock' in navigator,
    visible: document.visibilityState === 'visible',
    holding: sentinel !== null,
    requestInFlight: pending !== null,
  });
  if (!allowed) return Promise.resolve();
  pending = navigator.wakeLock
    .request('screen')
    .then((lock) => {
      sentinel = lock;
      lock.addEventListener('release', () => {
        sentinel = null;
      });
    })
    .catch(() => {
      // Refused (battery saver, no user activation): the app keeps working without it.
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

// Call once when a workout is open. Safe to call again.
export function keepScreenOnDuringWorkout(): void {
  void request();
  if (listening) return;
  listening = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void request();
  });
}
