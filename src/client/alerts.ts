// End-of-rest alert: vibration, a short tone and (when allowed) a system notification.
//
// Android Chrome rules this respects:
// - Audio can only start after a user gesture, so the rest bar unlocks it on any tap, on every page.
// - Vibration needs prior user activation too, and is silently ignored when the page is hidden
//   in some builds, so the notification is the fallback that works with the screen locked.
// - When the screen is locked the JS timer may be frozen; on return the timer state is recomputed
//   from timestamps and the alert fires then (see timers-store.ts).

import { t } from './i18n';
import { alertChannels, DEFAULT_ALERT_PREFS, parseAlertPrefs, type AlertPrefs, type NotificationPermissionState } from '../lib/alert-prefs';

const PREFS_KEY = 'gymapp.alerts';

export function loadAlertPrefs(): AlertPrefs {
  try {
    return parseAlertPrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_ALERT_PREFS };
  }
}

export function saveAlertPrefs(prefs: AlertPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Not persisted: the choice lasts for this page only.
  }
}

let audio: AudioContext | null = null;

export function unlockAudio(): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    // Audio is optional; vibration and notifications still work.
  }
}

export async function requestNotifications(): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  try {
    await Notification.requestPermission();
  } catch {
    // Ignored: the user can still rely on sound and vibration.
  }
}

import { REST_TONE, restTonePulses } from '../lib/rest-tone';

function tone(): void {
  if (!audio || audio.state !== 'running') return;
  const now = audio.currentTime;
  for (const pulse of restTonePulses()) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = REST_TONE.wave;
    osc.frequency.value = REST_TONE.frequencyHz;
    const start = now + pulse.startS;
    const end = start + pulse.durationS;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(REST_TONE.peak, start + 0.02);
    gain.gain.setValueAtTime(REST_TONE.peak, end - 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(end + 0.02);
  }
}

function permissionState(): NotificationPermissionState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

export async function alertRestFinished(prefs: AlertPrefs = loadAlertPrefs()): Promise<void> {
  const visible = typeof document !== 'undefined' && document.visibilityState === 'visible';
  const channels = alertChannels(prefs, permissionState(), visible);
  if (channels.tone) tone();
  if (channels.vibrateDevice) {
    try {
      navigator.vibrate?.([400, 200, 400, 200, 400]);
    } catch {
      // Not supported: ignore.
    }
  }
  if (channels.notification) {
    try {
      const reg = await navigator.serviceWorker?.ready;
      // No service worker means no notification: treated as a failure so the device fallback below runs.
      if (!reg) throw new Error('no service worker');
      await reg.showNotification(t('alert.restFinished'), {
        body: t('alert.restBody'),
        tag: 'rest-timer',
        vibrate: channels.vibrateInNotification ? [400, 200, 400, 200, 400] : [],
        renotify: true,
        icon: '/icon.svg',
      } as NotificationOptions);
    } catch {
      // The notification carried the vibration and failed, so the device vibrates instead, if the user wants it.
      if (channels.vibrateInNotification) {
        try {
          navigator.vibrate?.([400, 200, 400, 200, 400]);
        } catch {
          // Not supported: ignore.
        }
      }
    }
  }
}
