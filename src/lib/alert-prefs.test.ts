import { describe, expect, it } from 'vitest';
import { alertChannels, DEFAULT_ALERT_PREFS, parseAlertPrefs, restProgress, ringOffset, togglePref } from './alert-prefs';

describe('parseAlertPrefs', () => {
  it('uses the defaults for a missing or malformed value', () => {
    expect(parseAlertPrefs(null)).toEqual(DEFAULT_ALERT_PREFS);
    expect(parseAlertPrefs('nope')).toEqual(DEFAULT_ALERT_PREFS);
    expect(parseAlertPrefs({ sound: 'yes' })).toEqual(DEFAULT_ALERT_PREFS);
  });
  it('keeps a stored boolean and defaults only the missing field', () => {
    expect(parseAlertPrefs({ sound: false })).toEqual({ sound: false, vibrate: true });
    expect(parseAlertPrefs({ sound: false, vibrate: false })).toEqual({ sound: false, vibrate: false });
  });
});

describe('restProgress', () => {
  it('is the remaining share of the rest', () => {
    expect(restProgress(60_000, 120_000)).toBe(0.5);
    expect(restProgress(120_000, 120_000)).toBe(1);
  });
  it('is clamped to 0..1 and never NaN', () => {
    expect(restProgress(-5_000, 120_000)).toBe(0);
    expect(restProgress(200_000, 120_000)).toBe(1);
    expect(restProgress(10, 0)).toBe(0);
    expect(restProgress(Number.NaN, 120_000)).toBe(0);
  });
});

describe('parseAlertPrefs edge cases', () => {
  it('treats arrays and null fields as malformed', () => {
    expect(parseAlertPrefs([])).toEqual(DEFAULT_ALERT_PREFS);
    expect(parseAlertPrefs({ sound: null, vibrate: 0 })).toEqual(DEFAULT_ALERT_PREFS);
  });
});

describe('alertChannels', () => {
  it('follows the stored sound choice', () => {
    expect(alertChannels({ sound: false, vibrate: false }, 'denied').tone).toBe(false);
    expect(alertChannels({ sound: true, vibrate: false }, 'denied').tone).toBe(true);
  });
  it('vibrates once: in the notification when it is shown, on the device otherwise', () => {
    const granted = alertChannels(DEFAULT_ALERT_PREFS, 'granted');
    expect(granted).toMatchObject({ vibrateInNotification: true, vibrateDevice: false });
    const denied = alertChannels(DEFAULT_ALERT_PREFS, 'denied');
    expect(denied).toMatchObject({ vibrateInNotification: false, vibrateDevice: true });
  });
  it('with the page on screen the device vibrates even if a notification is shown', () => {
    const visible = alertChannels(DEFAULT_ALERT_PREFS, 'granted', true);
    expect(visible).toMatchObject({ notification: true, vibrateInNotification: false, vibrateDevice: true });
    const off = alertChannels({ sound: true, vibrate: false }, 'granted', true);
    expect(off.vibrateDevice || off.vibrateInNotification).toBe(false);
  });
  it('no vibration at all when the user turned it off', () => {
    const off = alertChannels({ sound: true, vibrate: false }, 'granted');
    expect(off.vibrateDevice || off.vibrateInNotification).toBe(false);
  });
  it('sends a notification only when permission is granted', () => {
    for (const permission of ['denied', 'default', 'unsupported'] as const) {
      expect(alertChannels(DEFAULT_ALERT_PREFS, permission).notification).toBe(false);
    }
  });
});

describe('togglePref', () => {
  it('flips only the chosen channel and leaves the input untouched', () => {
    const before = { sound: true, vibrate: true };
    expect(togglePref(before, 'sound')).toEqual({ sound: false, vibrate: true });
    expect(before).toEqual({ sound: true, vibrate: true });
  });
  it('flipping twice returns to the start', () => {
    expect(togglePref(togglePref(DEFAULT_ALERT_PREFS, 'vibrate'), 'vibrate')).toEqual(DEFAULT_ALERT_PREFS);
  });
});

describe('ringOffset', () => {
  it('is zero when the rest is full and the whole circumference when it is empty', () => {
    expect(ringOffset(120_000, 120_000, 100)).toBe(0);
    expect(ringOffset(0, 120_000, 100)).toBe(100);
    expect(ringOffset(60_000, 120_000, 100)).toBe(50);
  });
});
