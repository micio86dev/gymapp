// The rest timer lives in the top bar of every page, so it stays visible while the user adds sets or scrolls.
// This module owns the rest state on the page: it recomputes from timestamps (never counts ticks), fires the
// end-of-rest alert once per countdown, and reloads the stored state when a workout changes it.
import { h } from './dom';
import { t } from './i18n';
import { alertRestFinished, unlockAudio } from './alerts';
import { loadRestAndCheck, saveRest } from './timers-store';
import {
  REST_EXTRA_MS,
  formatDuration,
  restAddTime,
  restPause,
  restRemainingMs,
  restReset,
  restResume,
  restStart,
  restTick,
  type RestTimer,
} from '../lib/timers';

// Dispatched on the window by any page that changes the rest timer, so the bar reloads the stored state.
export const REST_CHANGED = 'gymapp:rest-changed';

export function notifyRestChanged(): void {
  window.dispatchEvent(new Event(REST_CHANGED));
}

export async function mountRestBar(db: IDBDatabase, root: HTMLElement): Promise<void> {
  let rest: RestTimer = (await loadRestAndCheck(db)).state;

  const timeEl = h('strong', { class: 'rest-bar-time', 'aria-live': 'off' }, '');
  const toggleBtn = h('button', { class: 'btn rest-bar-btn', type: 'button', onclick: toggle }, '');
  const plusBtn = h('button', { class: 'btn secondary rest-bar-btn', type: 'button', onclick: plus }, t('workout.plus30'));
  const resetBtn = h('button', { class: 'btn secondary rest-bar-btn', type: 'button', onclick: reset }, t('workout.reset'));
  root.replaceChildren(h('span', { class: 'label' }, t('workout.rest')), timeEl, toggleBtn, plusBtn, resetBtn);

  // Alert once per countdown. The state is saved first, so a reload cannot fire the same alert again.
  async function checkAndAlert(): Promise<void> {
    const check = restTick(rest, Date.now());
    if (!check.fire) return;
    rest = check.state;
    await saveRest(db, rest);
    void alertRestFinished();
  }

  function render(now: number = Date.now()): void {
    const remaining = rest.status === 'idle' ? rest.durationMs : restRemainingMs(rest, now);
    timeEl.textContent = formatDuration(remaining);
    toggleBtn.textContent =
      rest.status === 'running' ? t('workout.pause') : rest.status === 'paused' ? t('workout.resume') : t('workout.startRest');
  }

  async function persist(): Promise<void> {
    await saveRest(db, rest);
    render();
  }

  async function toggle(): Promise<void> {
    const now = Date.now();
    if (rest.status === 'running') rest = restPause(rest, now);
    else if (rest.status === 'paused') rest = restResume(rest, now);
    else rest = restStart(rest, now);
    await persist();
  }

  async function plus(): Promise<void> {
    rest = restAddTime(rest, Date.now(), REST_EXTRA_MS);
    await persist();
  }

  async function reset(): Promise<void> {
    rest = restReset(rest);
    await persist();
  }

  // Reloads the stored state: used after a workout changed the timer, and when the page is shown again
  // (the phone may have been locked while the countdown ran).
  async function reload(): Promise<void> {
    const loaded = await loadRestAndCheck(db);
    rest = loaded.state;
    if (loaded.fire) {
      await saveRest(db, rest);
      void alertRestFinished();
    }
    render();
  }

  // Every page load starts with no audio context, so any tap unlocks it (a rest may already be running).
  document.addEventListener('click', unlockAudio, { capture: true });
  window.addEventListener(REST_CHANGED, () => void reload());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void reload();
  });
  window.setInterval(() => {
    render();
    void checkAndAlert();
  }, 1000);
  render();
}
