import { getApp } from '../app';
import { h, byId } from '../dom';
import { unlockAudio, requestNotifications } from '../alerts';
import {
  deleteRoutine,
  duplicateRoutine,
  loadRoutines,
  loadWorkouts,
  restoreRoutine,
  startWorkout,
  type RoutineRow,
  type WorkoutRow,
} from '../store';
import { clearRest, getActiveWorkoutId, saveClock, setActiveWorkoutId } from '../timers-store';
import { workoutClockStart } from '../../lib/timers';
import { currentStreak, pullUpBests, workoutsThisWeek } from '../../lib/summary';
import {
  askDelete,
  cancelDelete,
  deleted,
  initialHomeActions,
  starting,
  startFailed,
  undone,
  type HomeActionState,
} from '../../lib/home-actions';
import { formatDate, t } from '../i18n';
import { toast } from '../dom';
import { exerciseThumb } from '../exercise-thumb';
import { openExerciseDetail } from '../exercise-detail-sheet';

const FREE_WORKOUT = '__free__';

export async function mountToday(): Promise<void> {
  const { db, engine } = await getApp();
  const root = byId('today');

  // Until the first load finishes, show placeholders: never a blank screen or a false "no routines".
  let loaded = false;
  // Routines whose exercise list is open. The page repaints after every sync, and the list must stay open.
  const openLists = new Set<string>();
  // Confirm-then-undo for routine delete, and progress for starts. The rules live in lib/home-actions.
  let home: HomeActionState = initialHomeActions;

  async function render(): Promise<void> {
    if (!loaded) root.replaceChildren(skeleton());
    const [routines, workouts, activeId] = await Promise.all([loadRoutines(db), loadWorkouts(db), getActiveWorkoutId(db)]);
    loaded = true;
    const active = activeId ? workouts.find((w) => w.id === activeId && w.status === 'active') : undefined;
    const now = Date.now();
    root.replaceChildren();

    root.append(summaryCard(workouts, now));
    if (active) root.append(activeCard(active));

    if (home.undoId !== null) {
      root.append(
        h(
          'section',
          { class: 'card', role: 'status' },
          h('span', {}, t('routines.deleted')),
          h('button', { class: 'btn secondary', type: 'button', onclick: undoDelete }, t('routines.undo')),
        ),
      );
    }
    root.append(h('h2', { class: 'section' }, t('today.routines')));
    root.append(h('a', { class: 'btn block', href: '/routines?new=1' }, t('routines.new')));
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

  function summaryCard(workouts: WorkoutRow[], now: number): HTMLElement {
    const bests = pullUpBests(workouts);
    const chip = (label: string, value: string, detail?: string) =>
      h('div', { class: 'chip' }, h('span', { class: 'label' }, label), h('strong', {}, value), ...(detail ? [h('span', { class: 'muted' }, detail)] : []));
    return h(
      'section',
      { class: 'summary', 'aria-label': t('home.summaryLabel') },
      chip(t('home.week'), String(workoutsThisWeek(workouts, now))),
      chip(t('home.streak'), String(currentStreak(workouts, now))),
      bests.unassisted === null
        ? chip(t('home.pullUpBest'), t('home.pullUpNone'))
        : chip(t('home.pullUpBest'), String(bests.unassisted.reps), formatDate(bests.unassisted.date)),
      bests.withWeight === null
        ? chip(t('home.pullUpWeighted'), t('home.pullUpNone'))
        : chip(t('home.pullUpWeighted'), `${bests.withWeight.reps}${t('common.separator')}${bests.withWeight.weightKg} ${t('unit.kg')}`, formatDate(bests.withWeight.date)),
    );
  }

  function skeleton(): HTMLElement {
    return h(
      'div',
      { class: 'stack', 'aria-busy': 'true', 'aria-label': t('home.loading') },
      h('div', { class: 'skeleton summary-skeleton' }),
      h('div', { class: 'skeleton card-skeleton' }),
      h('div', { class: 'skeleton card-skeleton' }),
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
    const sets = routine.exercises.reduce((sum, e) => sum + (e.targetSets ?? 0), 0);
    return h(
      'section',
      { class: 'card routine-card' },
      h('strong', { class: 'routine-name' }, routine.name),
      h('div', { class: 'row wrap thumbs' }, ...routine.exercises.map((e) => exerciseThumb(e.name, 56))),
      h(
        'span',
        { class: 'muted' },
        routine.exercises.length === 0
          ? t('today.noExercises')
          : t('home.summary', { exercises: routine.exercises.length, sets }),
      ),
      routine.exercises.length > 0 ? exerciseList(routine) : null,
      h(
        'button',
        { class: 'btn start block', type: 'button', disabled: blocked || home.startingId !== null, onclick: () => start(routine) },
        home.startingId === routine.id ? t('today.starting') : t('today.start'),
      ),
      h(
        'a',
        { class: 'btn secondary block', href: `/routines?id=${encodeURIComponent(routine.id)}` },
        t('routines.edit'),
      ),
      routineActions(routine),
    );
  }

  // Every exercise of the routine, each one opening its video and how-to description.
  function exerciseList(routine: RoutineRow): HTMLElement {
    const list = h(
      'details',
      { class: 'disclosure', open: openLists.has(routine.id) },
      h('summary', {}, t('detail.list')),
      h(
        'div',
        { class: 'exercise-links' },
        routine.exercises.map((e) =>
          h('button', { class: 'btn secondary exercise-link', type: 'button', onclick: () => void openExerciseDetail(db, engine, e.name) }, exerciseThumb(e.name, 40), h('span', {}, e.name)),
        ),
      ),
    );
    list.addEventListener('toggle', () => {
      if (list.open) openLists.add(routine.id);
      else openLists.delete(routine.id);
    });
    return list;
  }

  function routineActions(routine: RoutineRow): HTMLElement {
    if (home.confirmingId === routine.id) {
      return h(
        'div',
        { class: 'stack' },
        h('span', { class: 'muted' }, t('routines.deleteConfirm', { name: routine.name })),
        h(
          'div',
          { class: 'row wrap' },
          h('button', { class: 'btn danger', type: 'button', onclick: () => removeRoutine(routine) }, t('routines.deleteYes')),
          h(
            'button',
            { class: 'btn secondary', type: 'button', onclick: () => { home = cancelDelete(home); void render(); } },
            t('routines.cancel'),
          ),
        ),
      );
    }
    return h(
      'div',
      { class: 'row wrap' },
      h('button', { class: 'btn secondary', type: 'button', onclick: () => copyRoutine(routine) }, t('routines.duplicate')),
      h(
        'button',
        { class: 'btn danger', type: 'button', onclick: () => { home = askDelete(home, routine.id); void render(); } },
        t('routines.delete'),
      ),
    );
  }

  async function copyRoutine(routine: RoutineRow): Promise<void> {
    try {
      await duplicateRoutine(db, routine);
    } catch {
      toast(t('error.couldNotSave'));
      return;
    }
    void engine.sync();
    await render();
  }

  async function removeRoutine(routine: RoutineRow): Promise<void> {
    try {
      await deleteRoutine(db, routine.id);
    } catch {
      toast(t('error.couldNotSave'));
      return;
    }
    home = deleted(home, routine.id);
    void engine.sync();
    await render();
  }

  async function undoDelete(): Promise<void> {
    if (home.undoId === null) return;
    try {
      await restoreRoutine(db, home.undoId);
    } catch {
      toast(t('error.couldNotSave'));
      return;
    }
    home = undone(home);
    void engine.sync();
    await render();
  }

  async function start(routine: RoutineRow | null): Promise<void> {
    // A second tap while a start is running does nothing, so one tap never creates two workouts.
    if (home.startingId !== null) return;
    // Audio and notification permission must be requested from a user gesture.
    unlockAudio();
    void requestNotifications();
    // Immediate feedback: the pressed button reads "Starting…". The repaint is not awaited, so it never delays the write.
    home = starting(home, routine?.id ?? FREE_WORKOUT);
    void render();
    try {
      const id = await startWorkout(db, routine);
      await Promise.all([saveClock(db, id, workoutClockStart(Date.now())), clearRest(db)]);
      await setActiveWorkoutId(db, id);
      void engine.sync();
      window.location.href = `/workout?id=${encodeURIComponent(id)}`;
    } catch {
      // A failed start must never be silent: the user sees why nothing opened.
      home = startFailed(home);
      await render();
      toast(t('error.couldNotStart'));
    }
  }

  await render();
  // The first sync can finish after this page painted (new device): repaint when it does.
  engine.subscribe((s) => {
    if (s.state === 'synced') void render();
  });
}
