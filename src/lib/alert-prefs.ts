// End-of-rest alert preferences. Pure: parsing a stored value never throws and never trusts its shape.

export interface AlertPrefs {
  sound: boolean;
  vibrate: boolean;
}

export const DEFAULT_ALERT_PREFS: AlertPrefs = { sound: true, vibrate: true };

// Anything that is not a well-formed { sound, vibrate } object falls back to the defaults, field by field.
export function parseAlertPrefs(raw: unknown): AlertPrefs {
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_ALERT_PREFS };
  const value = raw as Record<string, unknown>;
  return {
    sound: typeof value.sound === 'boolean' ? value.sound : DEFAULT_ALERT_PREFS.sound,
    vibrate: typeof value.vibrate === 'boolean' ? value.vibrate : DEFAULT_ALERT_PREFS.vibrate,
  };
}

// Share of the rest that is still left, from 0 (finished) to 1 (just started). Clamped, never NaN.
export function restProgress(remainingMs: number, totalMs: number): number {
  if (!Number.isFinite(remainingMs) || !Number.isFinite(totalMs) || totalMs <= 0) return 0;
  return Math.min(1, Math.max(0, remainingMs / totalMs));
}

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface AlertChannels {
  tone: boolean;
  // Vibration through the device API (screen on)
  vibrateDevice: boolean;
  // Vibration carried by the notification (works with the screen locked)
  vibrateInNotification: boolean;
  notification: boolean;
}

// Which channels fire at the end of a rest. The notification is shown only when permission is granted, and
// then it carries the vibration, so the device is never asked to vibrate twice for the same alert.
export function alertChannels(prefs: AlertPrefs, permission: NotificationPermissionState): AlertChannels {
  const notification = permission === 'granted';
  return {
    tone: prefs.sound,
    vibrateDevice: prefs.vibrate && !notification,
    vibrateInNotification: prefs.vibrate && notification,
    notification,
  };
}

// Flips one channel and returns new preferences. The input is never changed.
export function togglePref(prefs: AlertPrefs, key: keyof AlertPrefs): AlertPrefs {
  return { ...prefs, [key]: !prefs[key] };
}

// stroke-dashoffset for the rest ring: 0 when the ring is full, the full circumference when it is empty.
export function ringOffset(remainingMs: number, totalMs: number, circumference: number): number {
  return circumference * (1 - restProgress(remainingMs, totalMs));
}
