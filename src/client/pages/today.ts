import { getApp } from '../app';
import { h, byId } from '../dom';
import { unlockAudio, requestNotifications } from '../alerts';
import { loadRoutines, loadWorkouts, startWorkout, type RoutineRow, type WorkoutRow } from '../store';
import { getActiveWorkoutId, saveClock, setActiveWorkoutId } from '../timers-store';
import { workoutClockStart } from '../../lib/timers';
import { t } from '../i18n';
import { toast } from '../dom';

export async function mountToday(): Promise<void> {
  const { db, engine } = await getApp();
  const root = byId('today');

  async function render(): Promise<void> {
    const [routines, workouts, activeId] = await Promise.all([loadRoutines(db), loadWorkouts(db), getActiveWorkoutId(db)]);
    const active = activeId ? workouts.find((w) => w.id === activeId && w.status === 'active') : undefined;
    root.replaceChildren();

    if (active) root.append(activeCard(active));

    root.append(h('h2', { class: 'section' }, t('today.routines')));
    if (routines.length === 0) {
      root.append(h('p', { class: 'muted' }, t('today.noRoutines')));
    }
    for (const routine of routines) {
      root.append(routineCard(routine, active !== undefined));
    }

    root.append(
      h(
        'button',
        { class: 'btn secondary block', type: 'button', disabled: active !== undefined, onclick: () => start(null) },
        t('today.freeWorkout'),
      ),
    );
  }

  function activeCard(w: WorkoutRow): HTMLElement {
    return h(
      'a',
      { class: 'card active-card', href: `/workout?id=${encodeURIComponent(w.id)}` },
      h('span', { class: 'label' }, t('today.inProgress')),
      h('strong', {}, w.name),
      h('span', { class: 'muted' }, t('today.resume')),
    );
  }

  function routineCard(routine: RoutineRow, blocked: boolean): HTMLElement {
    return h(
      'div',
      { class: 'card' },
      h('strong', {}, routine.name),
      h('span', { class: 'muted' }, routine.exercises.map((e) => e.name).join(' · ') || t('today.noExercises')),
      h(
        'button',
        { class: 'btn block', type: 'button', disabled: blocked, onclick: () => start(routine) },
        t('today.start'),
      ),
    );
  }

  async function start(routine: RoutineRow | null): Promise<void> {
    // Audio and notification permission must be requested from a user gesture.
    unlockAudio();
    void requestNotifications();
    try {
      const id = await startWorkout(db, routine);
      await saveClock(db, id, workoutClockStart(Date.now()));
      await setActiveWorkoutId(db, id);
      void engine.sync();
      window.location.href = `/workout?id=${encodeURIComponent(id)}`;
    } catch {
      // A failed start must never be silent: the user sees why nothing opened.
      toast(t('error.couldNotStart'));
    }
  }

  await render();
  // The first sync can finish after this page painted (new device): repaint when it does.
  engine.subscribe((s) => {
    if (s.state === 'synced') void render();
  });
}
