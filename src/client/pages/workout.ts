import { getApp } from '../app';
import { h, byId, toast, svgEl } from '../dom';
import { keepScreenOnDuringWorkout } from '../wake-lock';
import { ringOffset, togglePref, type AlertPrefs } from '../../lib/alert-prefs';
import { artFor } from '../../lib/exercise-art';
import { lastCompletedSet, nextPendingExercise, previousSetFor } from '../../lib/workout-assist';
import { nearDuplicateOf } from '../../lib/exercise-names';
import { t } from '../i18n';
import { clampRestSeconds, parseNumber } from '../../lib/numbers';
import { readOne, ValidationError, type SyncRecord } from '../idb';
import { alertRestFinished, loadAlertPrefs, requestNotifications, saveAlertPrefs, unlockAudio } from '../alerts';
import { FALLBACK_REST_MS, restMsForSet, routineRestSecondsFor } from '../../lib/rest';
import { planRoutineChanges, type RoutineChanges } from '../../lib/routine-changes';
import { previousSummary, setsRepsLabel } from '../../lib/workout-assist';
import { deleteStep } from '../../lib/home-actions';
import {
  addExercise,
  addSet,
  deleteSet,
  deleteWorkout,
  loadRoutines,
  loadWorkout,
  loadWorkouts,
  saveRoutine,
  setExerciseRest,
  toggleSetDone,
  updateSet,
  updateWorkout,
  type ExerciseDraft,
  type ExerciseRow,
  type SetRow,
} from '../store';
import {
  clearRest,
  loadClock,
  loadRestAndCheck,
  saveClock,
  saveRest,
  setActiveWorkoutId,
} from '../timers-store';
import {
  REST_EXTRA_MS,
  formatDuration,
  restAddTime,
  restPause,
  restRemainingMs,
  restReset,
  restResume,
  restRestartWith,
  restStart,
  restTick,
  workoutClockFinish,
  workoutClockPause,
  workoutClockResume,
  workoutClockRestore,
  workoutElapsedMs,
  type RestTimer,
  type WorkoutClock,
} from '../../lib/timers';


export async function mountWorkout(): Promise<void> {
  const { db, engine } = await getApp();
  const id = new URLSearchParams(location.search).get('id');
  const root = byId('workout');
  if (!id) {
    window.location.href = '/';
    return;
  }

  let workout = await loadWorkout(db, id);
  if (!workout) {
    root.replaceChildren(h('p', { class: 'muted' }, t('workout.notFound')));
    return;
  }
  const isActive = workout.status === 'active';

  // Workout clock: stored per workout; rebuilt from the workout record if the meta entry is missing.
  let clock: WorkoutClock = (await loadClock(db, id)) ?? workoutClockRestore(workout);

  // Rest timer is device-wide. Restored from storage and checked for an alert that came due while away.
  const restLoaded = await loadRestAndCheck(db);
  let rest: RestTimer = restLoaded.state;
  if (restLoaded.fire) void alertRestFinished();
  await saveRest(db, rest);

  // ---- Static skeleton ----
  const clockEl = h('strong', { class: 'big-time', 'aria-live': 'off' }, formatDuration(0));
  const clockBtn = h('button', { class: 'btn secondary', type: 'button', onclick: toggleClock });
  const finishBtn = h('button', { class: 'btn danger', type: 'button', onclick: finish }, t('workout.finish'));
  const restEl = h('strong', { class: 'big-time rest-time' }, formatDuration(rest.durationMs));
  // Progress ring around the rest countdown: the arc shrinks as the rest runs out.
  const RING_R = 52;
  const RING_C = 2 * Math.PI * RING_R;
  const ringArc = svgEl('circle', {
    cx: 60,
    cy: 60,
    r: RING_R,
    fill: 'none',
    stroke: 'var(--accent)',
    'stroke-width': 8,
    'stroke-linecap': 'round',
    'stroke-dasharray': RING_C,
    'stroke-dashoffset': 0,
  });
  const ring = svgEl(
    'svg',
    { viewBox: '0 0 120 120', class: 'rest-ring', 'aria-hidden': 'true' },
    svgEl('circle', { cx: 60, cy: 60, r: RING_R, fill: 'none', stroke: 'var(--surface-2)', 'stroke-width': 8 }),
    ringArc,
  );
  // Alert preferences: sound and vibration are chosen separately and remembered on this device.
  let alertPrefs: AlertPrefs = loadAlertPrefs();
  const prefToggle = (key: keyof AlertPrefs, label: 'workout.sound' | 'workout.vibration'): HTMLButtonElement => {
    const btn = h(
      'button',
      {
        class: 'btn secondary',
        type: 'button',
        onclick: () => {
          alertPrefs = togglePref(alertPrefs, key);
          saveAlertPrefs(alertPrefs);
          btn.setAttribute('aria-pressed', String(alertPrefs[key]));
        },
      },
      t(label),
    ) as HTMLButtonElement;
    btn.setAttribute('aria-pressed', String(alertPrefs[key]));
    return btn;
  };
  const restPrimary = h('button', { class: 'btn', type: 'button', onclick: restToggle });
  const restReset_ = h('button', { class: 'btn secondary', type: 'button', onclick: restResetClick }, t('workout.reset'));
  const restPlus = h('button', { class: 'btn secondary', type: 'button', onclick: restPlusClick }, t('workout.plus30'));
  const bodyweight = h('input', {
    type: 'text',
    inputmode: 'decimal',
    placeholder: t('workout.bodyWeightPlaceholder'),
    'aria-label': t('workout.bodyWeight'),
    onchange: async (e: Event) => {
      const value = parseNumber((e.target as HTMLInputElement).value);
      await mutate(() => updateWorkout(db, workout!, { bodyweightKg: value }));
    },
  }) as HTMLInputElement;
  bodyweight.value = workout.bodyweightKg?.toString() ?? '';
  const notes = h('textarea', {
    rows: 2,
    placeholder: t('workout.notesPlaceholder'),
    'aria-label': t('workout.notesPlaceholder'),
    oninput: () => scheduleNotesSave(),
    onchange: () => void saveNotes(),
  }) as HTMLTextAreaElement;
  notes.value = workout.notes ?? '';
  // Live save: the note is stored shortly after typing, and again when the screen locks or the page is hidden.
  let savedNotes: string | null = workout.notes ?? null;
  let notesTimer: number | undefined;
  async function saveNotes(): Promise<void> {
    window.clearTimeout(notesTimer);
    const value = notes.value.trim() || null;
    if (value === savedNotes) return;
    savedNotes = value;
    await mutate(() => updateWorkout(db, workout!, { notes: value }));
  }
  function scheduleNotesSave(): void {
    window.clearTimeout(notesTimer);
    notesTimer = window.setTimeout(() => void saveNotes(), 400);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void saveNotes();
  });
  window.addEventListener('pagehide', () => void saveNotes());
  // The routine this workout came from: its exercises carry the target sets, reps, rest and notes.
  const routineForWorkout = workout.routineId
    ? (await loadRoutines(db)).find((r) => r.id === workout!.routineId)
    : undefined;
  const exerciseList = h('div', { class: 'stack' });
  // Earlier finished workouts supply the ghost values (last time's numbers) shown as placeholders.
  const history = (await loadWorkouts(db)).filter((w) => w.id !== id);
  const nextCard = h('section', { class: 'card next-card', 'aria-live': 'polite' });
  const undoBtn = h('button', { class: 'btn secondary block', type: 'button', onclick: undoLastSet }, t('workout.undo'));
  const newExerciseInput = h('input', { type: 'text', placeholder: t('workout.addExercise'), 'aria-label': t('workout.addExercise') }) as HTMLInputElement;
  const newExerciseRest = h('input', {
    type: 'number',
    inputmode: 'numeric',
    min: 5,
    placeholder: t('workout.restDefaultPlaceholder'),
    'aria-label': t('workout.newExerciseRestAria'),
  }) as HTMLInputElement;
  // Shown at finish when this workout changed the routine. Hidden until then; nothing is written before a confirmation.
  const routineConfirm = h('section', { class: 'card routine-confirm' });
  routineConfirm.hidden = true;

  root.replaceChildren(
    h(
      'section',
      { class: 'card timers' },
      h('div', { class: 'row between' }, h('span', { class: 'label' }, t('workout.time')), clockEl),
      h('div', { class: 'row' }, clockBtn, finishBtn),
      h('hr'),
      h('div', { class: 'row between' }, h('span', { class: 'label' }, t('workout.rest')), h('div', { class: 'rest-dial' }, ring, restEl)),
      h('div', { class: 'row wrap' }, restPrimary, restPlus, restReset_),
      h('div', { class: 'row wrap' }, prefToggle('sound', 'workout.sound'), prefToggle('vibrate', 'workout.vibration')),
      h(
        'label',
        { class: 'inline' },
        t('workout.restSeconds') + ' ',
        h('input', {
          type: 'number',
          inputmode: 'numeric',
          min: 5,
          value: Math.round(rest.durationMs / 1000),
          'aria-label': t('workout.restSecondsAria'),
          onchange: async (e: Event) => {
            const seconds = clampRestSeconds(Number((e.target as HTMLInputElement).value));
            rest = restReset({ ...rest, durationMs: seconds * 1000 });
            await saveRest(db, rest);
            tick();
          },
        }),
      ),
    ),
    h('section', { class: 'card' }, h('label', {}, t('workout.bodyWeight'), bodyweight)),
    nextCard,
    exerciseList,
    undoBtn,
    h(
      'section',
      { class: 'card' },
      h(
        'div',
        { class: 'row wrap' },
        newExerciseInput,
        newExerciseRest,
        h('button', { class: 'btn', type: 'button', onclick: addEx }, t('workout.add')),
      ),
    ),
    routineConfirm,
    h('section', { class: 'card' }, h('label', {}, t('workout.notes'), notes)),
    h('section', { class: 'card' }, h('button', { class: 'btn danger block', type: 'button', onclick: (e: Event) => armDelete(e.currentTarget as HTMLButtonElement) }, t('workout.delete'))),
  );

  // ---- Actions ----
  async function reload(): Promise<void> {
    workout = (await loadWorkout(db, id!)) ?? workout;
    renderExercises();
  }

  async function mutate(fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
      void engine.sync();
    } catch (err) {
      toast(err instanceof ValidationError ? t('error.invalidValue') : t('error.couldNotSave'));
    }
  }

  function renderExercises(): void {
    const next = nextPendingExercise(workout!.exercises);
    nextCard.replaceChildren(
      h('span', { class: 'label' }, t('workout.next')),
      h('strong', {}, next ? next.name : t('workout.allDone')),
    );
    undoBtn.disabled = lastCompletedSet(workout!.exercises) === null;
    exerciseList.replaceChildren(...workout!.exercises.map((ex) => exerciseCard(ex)));
    if (workout!.exercises.length === 0) {
      exerciseList.append(h('p', { class: 'muted' }, t('workout.emptyHint')));
    }
  }

  // Target from the routine, the note, and last time's values, shown above the set rows.
  function exerciseMeta(ex: ExerciseRow): HTMLElement {
    const target = routineForWorkout?.exercises.find((e) => e.name === ex.name);
    const targetText = setsRepsLabel(target?.targetSets ?? null, target?.targetReps ?? null, t('common.times'));
    const lines: HTMLElement[] = [];
    if (target) {
      lines.push(
        h(
          'p',
          { class: 'muted target' },
          t('workout.target', {
            target: targetText ?? t('workout.noValue'),
            rest: target.restSeconds ?? t('workout.noValue'),
          }),
        ),
      );
    }
    const note = ex.notes ?? target?.notes ?? null;
    if (note) lines.push(h('p', { class: 'muted exercise-note' }, note));
    const last = previousSummary(
      ex.sets.map((_, i) => previousSetFor(history, ex.name, i)),
      { separator: t('common.separator'), times: t('common.times'), kg: t('unit.kg'), setPrefix: t('workout.setPrefix') },
    );
    if (last) lines.push(h('p', { class: 'muted last-time' }, t('workout.lastTime', { values: last })));
    return h('div', { class: 'exercise-meta' }, ...lines);
  }

  function exerciseCard(ex: ExerciseRow): HTMLElement {
    return h(
      'section',
      { class: 'card exercise' },
      h(
        'div',
        { class: 'exercise-head' },
        h('img', {
          class: 'exercise-art',
          src: artFor(ex.name).src,
          alt: t('art.alt', { exercise: ex.name }),
          width: 72,
          height: 72,
          loading: 'lazy',
          decoding: 'async',
        }),
        h('h3', {}, ex.name),
      ),
      exerciseMeta(ex),
      h('label', { class: 'inline exercise-rest' }, t('workout.exerciseRest') + ' ', exerciseRestInput(ex)),
      h(
        'div',
        { class: 'set-head' },
        h('span', {}, t('workout.setHeaderNumber')),
        h('span', {}, t('workout.setHeaderKg')),
        h('span', {}, t('workout.setHeaderReps')),
        h('span', {}, t('workout.setHeaderBand')),
        h('span', {}, t('workout.setHeaderDone')),
        h('span', {}, ''),
      ),
      ...ex.sets.map((s, i) => setRow(ex, s, i)),
      h(
        'button',
        {
          class: 'btn secondary block',
          type: 'button',
          onclick: () => mutate(async () => {
            await addSet(db, workout!.id, ex);
            await reload();
          }),
        },
        t('workout.addSet'),
      ),
    );
  }

  // Writes one set field as it is typed: stored at once, synced after a short pause.
  function editSet(s: SetRow, patch: Parameters<typeof updateSet>[2]): void {
    updateSet(db, s, patch).then(
      () => scheduleSync(),
      () => toast(t('error.couldNotSave')),
    );
  }

  let syncTimer: number | undefined;
  function scheduleSync(): void {
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => void engine.sync(), 800);
  }

  // Un-completes the most recently completed set. Its values stay, so a mistaken tick costs one tap.
  async function undoLastSet(): Promise<void> {
    const last = lastCompletedSet(workout!.exercises);
    if (!last) return;
    try {
      await toggleSetDone(db, last.id);
    } catch {
      toast(t('error.couldNotSave'));
      return;
    }
    void engine.sync();
    await reload();
  }

  function setRow(ex: ExerciseRow, s: SetRow, index: number): HTMLElement {
    const ghost = previousSetFor(history, ex.name, index);
    const weight = h('input', {
      type: 'text',
      inputmode: 'decimal',
      'aria-label': t('aria.setField', { exercise: ex.name, n: index + 1, field: t('aria.weight') }),
      value: s.weightKg ?? '',
      placeholder: ghost?.weightKg !== null && ghost?.weightKg !== undefined ? String(ghost.weightKg) : '',
      // Saved while typing: a refresh mid-set keeps every digit. No re-render, so focus stays put.
      oninput: (e: Event) => editSet(s, { weightKg: parseNumber((e.target as HTMLInputElement).value) }),
    }) as HTMLInputElement;
    const reps = h('input', {
      type: 'text',
      inputmode: 'numeric',
      'aria-label': t('aria.setField', { exercise: ex.name, n: index + 1, field: t('aria.reps') }),
      value: s.reps ?? '',
      placeholder: ghost?.reps !== null && ghost?.reps !== undefined ? String(ghost.reps) : '',
      oninput: (e: Event) => editSet(s, { reps: parseNumber((e.target as HTMLInputElement).value) }),
    }) as HTMLInputElement;
    const band = h('input', {
      type: 'text',
      placeholder: t('workout.bandPlaceholder'),
      'aria-label': t('aria.setField', { exercise: ex.name, n: index + 1, field: t('aria.band') }),
      value: s.assistance ?? '',
      oninput: (e: Event) => {
        const v = (e.target as HTMLInputElement).value.trim();
        editSet(s, { assistance: v === '' ? null : v });
      },
    }) as HTMLInputElement;
    const done = h(
      'button',
      {
        class: `check ${s.completed ? 'on' : ''}`,
        type: 'button',
        'aria-pressed': s.completed ? 'true' : 'false',
        'aria-label': t('aria.setField', { exercise: ex.name, n: index + 1, field: t('aria.done') }),
        onclick: () => completeSet(ex, s),
      },
      s.completed ? t('glyph.done') : '',
    );
    const remove = h(
      'button',
      {
        class: 'icon danger',
        type: 'button',
        'aria-label': t('aria.setField', { exercise: ex.name, n: index + 1, field: t('aria.delete') }),
        onclick: () => mutate(async () => {
          await deleteSet(db, s);
          await reload();
        }),
      },
      t('glyph.remove'),
    );
    return h('div', { class: 'set-row' }, h('span', { class: 'idx' }, index + 1), weight, reps, band, done, remove);
  }

  // Rest per exercise, typed on the card. Empty means no rest of its own: the routine rest or the default applies.
  function exerciseRestInput(ex: ExerciseRow): HTMLInputElement {
    const routineRest = routineRestSecondsFor(routineForWorkout, ex.name);
    return h('input', {
      type: 'number',
      inputmode: 'numeric',
      min: 5,
      value: ex.restSeconds ?? '',
      placeholder: String(routineRest ?? FALLBACK_REST_MS / 1000),
      'aria-label': t('workout.exerciseRestAria', { exercise: ex.name }),
      onchange: async (e: Event) => {
        const typed = parseNumber((e.target as HTMLInputElement).value);
        const seconds = typed === null ? null : clampRestSeconds(typed);
        try {
          await setExerciseRest(db, ex, seconds);
        } catch {
          // Not saved: the row keeps its old rest in memory too, so the next set uses what is stored.
          toast(t('error.couldNotSave'));
          return;
        }
        ex.restSeconds = seconds;
        void engine.sync();
      },
    }) as HTMLInputElement;
  }

  // The rest for a set: this exercise's rest in the workout, then the routine rest, then band or default.
  // Both are read from storage: they may have been typed after this row was drawn, so the row's copy can be stale.
  async function restMsFor(ex: ExerciseRow, s: SetRow): Promise<number> {
    const stored = await readOne<SyncRecord & SetRow>(db, 'workoutSets', s.id);
    const storedEx = await readOne<SyncRecord & ExerciseRow>(db, 'workoutExercises', ex.id);
    return restMsForSet({
      exerciseRestSeconds: (storedEx ?? ex).restSeconds,
      routineRestSeconds: routineRestSecondsFor(routineForWorkout, ex.name),
      band: (stored ?? s).assistance,
    });
  }

  async function completeSet(ex: ExerciseRow, s: SetRow): Promise<void> {
    const nowDone = await toggleSetDone(db, s.id).catch(() => {
      toast(t('error.couldNotSave'));
      return null;
    });
    if (nowDone === null) return;
    void engine.sync();
    if (nowDone) {
      // Completing a set starts the rest countdown automatically, for this exercise's rest.
      unlockAudio();
      void requestNotifications();
      // A new countdown even if one is running: the completed set's own rest replaces the old countdown.
      rest = restRestartWith(await restMsFor(ex, s), Date.now());
      await saveRest(db, rest);
      tick();
    }
    await reload();
  }

  async function addEx(): Promise<void> {
    const typed = newExerciseInput.value.trim();
    if (!typed) return;
    // A near duplicate of an exercise already in the history uses that spelling, and the user is told so:
    // no second spelling of the same exercise is created silently.
    const known = (await loadWorkouts(db)).flatMap((w) => w.exercises.map((e) => e.name));
    const near = nearDuplicateOf(typed, known);
    const name = near ?? typed;
    // The typed name stays in the box until the save succeeds, so a failed save does not lose it.
    const typedRest = parseNumber(newExerciseRest.value);
    const restSeconds = typedRest === null ? null : clampRestSeconds(typedRest);
    await mutate(() => addExercise(db, workout!, name, restSeconds));
    newExerciseInput.value = '';
    newExerciseRest.value = '';
    if (near) toast(t('workout.useExisting', { name: near }));
    await reload();
  }

  // ---- Workout clock ----
  async function toggleClock(): Promise<void> {
    if (!isActive) return;
    const now = Date.now();
    clock = clock.status === 'running' ? workoutClockPause(clock, now) : workoutClockResume(clock, now);
    await saveClock(db, id!, clock);
    await mutate(() => updateWorkout(db, workout!, { elapsedMs: workoutElapsedMs(clock, now) }));
    tick();
  }

  // Finish asks once about routine changes made in this workout (added exercises, new rests). Nothing is written before a yes.
  async function finish(): Promise<void> {
    if (!isActive) return;
    const latest = await loadWorkout(db, id!);
    const changes = routineForWorkout && latest ? planRoutineChanges(routineForWorkout, latest.exercises) : null;
    if (changes && (changes.added.length > 0 || changes.restChanged.length > 0)) {
      showRoutineConfirm(changes);
      return;
    }
    await finishWorkout(null);
  }

  function showRoutineConfirm(changes: RoutineChanges): void {
    const lines = [
      ...changes.added.map((a) =>
        h('li', {}, t('workout.routineAddLine', { name: a.name, rest: a.restSeconds ?? t('workout.noValue') })),
      ),
      ...changes.restChanged.map((c) =>
        h('li', {}, t('workout.routineRestLine', { name: c.name, from: c.from ?? t('workout.noValue'), to: c.to })),
      ),
    ];
    routineConfirm.replaceChildren(
      h('p', { class: 'label' }, t('workout.routineUpdateTitle')),
      h('ul', {}, ...lines),
      h(
        'div',
        { class: 'row wrap' },
        h('button', { class: 'btn', type: 'button', onclick: () => void finishWorkout(changes) }, t('workout.routineUpdateYes')),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => void finishWorkout(null) }, t('workout.routineUpdateNo')),
        h(
          'button',
          {
            class: 'btn secondary',
            type: 'button',
            onclick: () => {
              routineConfirm.hidden = true;
            },
          },
          t('workout.routineUpdateCancel'),
        ),
      ),
    );
    routineConfirm.hidden = false;
  }

  // Writes the routine changes (only when confirmed), then closes the workout.
  async function finishWorkout(changes: RoutineChanges | null): Promise<void> {
    if (!isActive) return;
    if (changes && routineForWorkout) {
      const r = routineForWorkout;
      const exercises: ExerciseDraft[] = r.exercises.map((e) => ({
        id: e.id,
        name: e.name,
        targetSets: e.targetSets,
        targetReps: e.targetReps,
        notes: e.notes,
        restSeconds: changes.restChanged.find((c) => c.routineExerciseId === e.id)?.to ?? e.restSeconds,
        suggestedWeightKg: e.suggestedWeightKg,
        band: e.band,
      }));
      for (const a of changes.added) {
        exercises.push({
          name: a.name,
          targetSets: null,
          targetReps: null,
          notes: null,
          restSeconds: a.restSeconds,
          suggestedWeightKg: null,
          band: null,
        });
      }
      try {
        await saveRoutine(db, { id: r.id, name: r.name, notes: r.notes, exercises });
      } catch {
        // The routine was not changed: the workout stays active so the user can retry or finish without updating.
        toast(t('error.couldNotSave'));
        return;
      }
    }
    const now = Date.now();
    // The clock is stored only after the workout itself is saved: a failed save leaves both still active.
    const finishedClock = workoutClockFinish(clock, now);
    try {
      await updateWorkout(db, workout!, {
        status: 'finished',
        endedAt: now,
        elapsedMs: workoutElapsedMs(finishedClock, now),
      });
    } catch (err) {
      // Not saved: the workout stays active so the user can retry, instead of leaving it half closed.
      toast(err instanceof ValidationError ? t('error.invalidValue') : t('error.couldNotSave'));
      return;
    }
    clock = finishedClock;
    await saveClock(db, id!, clock);
    await setActiveWorkoutId(db, null);
    await clearRest(db);
    void engine.sync();
    window.location.href = '/';
  }

  // Deleting is two taps: the first asks for confirmation on the button, and it re-arms itself after a few seconds.
  let disarmTimer: number | undefined;
  function armDelete(button: HTMLButtonElement): void {
    if (deleteStep(button.dataset.armed === 'yes') === 'arm') {
      button.dataset.armed = 'yes';
      button.textContent = t('workout.deleteConfirm');
      window.clearTimeout(disarmTimer);
      disarmTimer = window.setTimeout(() => {
        button.dataset.armed = 'no';
        button.textContent = t('workout.delete');
      }, 4000);
      return;
    }
    void removeWorkout();
  }

  async function removeWorkout(): Promise<void> {
    try {
      await deleteWorkout(db, workout!);
    } catch {
      // Not deleted: stay on the workout and say so, instead of sending the user away as if it worked.
      toast(t('error.couldNotSave'));
      return;
    }
    void engine.sync();
    await setActiveWorkoutId(db, null);
    await clearRest(db);
    window.location.href = '/';
  }

  // ---- Rest controls ----
  async function restToggle(): Promise<void> {
    const now = Date.now();
    if (rest.status === 'running') rest = restPause(rest, now);
    else if (rest.status === 'paused') rest = restResume(rest, now);
    else rest = restStart(rest, now);
    await saveRest(db, rest);
    tick();
  }

  async function restResetClick(): Promise<void> {
    rest = restReset(rest);
    await saveRest(db, rest);
    tick();
  }

  async function restPlusClick(): Promise<void> {
    rest = restAddTime(rest, Date.now(), REST_EXTRA_MS);
    await saveRest(db, rest);
    tick();
  }

  // ---- Rendering of timers from timestamps (never from counters) ----
  function tick(): void {
    const now = Date.now();
    clockEl.textContent = formatDuration(workoutElapsedMs(clock, now));
    clockBtn.textContent = clock.status === 'running' ? t('workout.pause') : t('workout.resume');
    clockBtn.disabled = !isActive;
    finishBtn.disabled = !isActive;

    const check = restTick(rest, now);
    if (check.fire) {
      rest = check.state;
      void saveRest(db, rest);
      void alertRestFinished();
    }
    const remaining = restRemainingMs(rest, now);
    restEl.textContent = formatDuration(remaining);
    ringArc.setAttribute('stroke-dashoffset', String(ringOffset(remaining, rest.durationMs + rest.extraMs, RING_C)));
    restPrimary.textContent =
      rest.status === 'running' ? t('workout.pause') : rest.status === 'paused' ? t('workout.resume') : t('workout.startRest');
    restPlus.disabled = false;
  }

  // Refresh immediately when the user returns (screen unlock, app switch back, page reload).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshFromStorage();
  });
  window.addEventListener('pageshow', () => void refreshFromStorage());

  async function refreshFromStorage(): Promise<void> {
    const stored = await loadRestAndCheck(db);
    rest = stored.state;
    if (stored.fire) void alertRestFinished();
    await saveRest(db, rest);
    tick();
  }

  if (isActive) keepScreenOnDuringWorkout();
  renderExercises();
  tick();
  const interval = window.setInterval(tick, 250);
  window.addEventListener('pagehide', () => window.clearInterval(interval));
  if (!isActive) {
    // Finished workouts are read-only for timers.
    clockBtn.disabled = true;
    finishBtn.disabled = true;
  }
  void saveClock(db, id, clock);
}
