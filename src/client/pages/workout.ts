import { getApp } from '../app';
import { h, byId, toast } from '../dom';
import { keepScreenOnDuringWorkout } from '../wake-lock';
import { togglePref, type AlertPrefs } from '../../lib/alert-prefs';
import { syncAccordion, toggleAccordion, type AccordionState } from '../../lib/exercise-accordion';
import { artFor } from '../../lib/exercise-art';
import { openExerciseDetail } from '../exercise-detail-sheet';
import { lastCompletedSet, nextPendingExercise, previousSetFor } from '../../lib/workout-assist';
import { exerciseKey, resolveTypedName } from '../../lib/exercise-names';
import { isAlreadyIn } from '../../lib/exercise-availability';
import { openExerciseSheet, type SheetPick } from '../exercise-sheet';
import { t } from '../i18n';
import { clampRestSeconds, parseNumber } from '../../lib/numbers';
import { EXERCISE_KINDS, parseKind, resolveKind, setSeconds, type ExerciseKind } from '../../lib/exercise-kind';
import { readOne, ValidationError, type SyncRecord } from '../idb';
import { loadAlertPrefs, requestNotifications, saveAlertPrefs, unlockAudio } from '../alerts';
import { notifyRestChanged } from '../rest-bar';
import { FALLBACK_REST_MS, restMsForSet, routineRestSecondsFor } from '../../lib/rest';
import { planRoutineChanges, type RoutineChanges, type WorkoutSession } from '../../lib/routine-changes';
import { previousSummary, setsRepsLabel } from '../../lib/workout-assist';
import { deleteStep } from '../../lib/home-actions';
import {
  addExercise,
  addSet,
  deleteSet,
  deleteWorkout,
  loadExerciseNames,
  loadRoutines,
  loadWorkout,
  loadWorkouts,
  renameWorkoutExercise,
  saveRoutine,
  setExerciseKind,
  setExerciseRest,
  toggleSetDone,
  updateSet,
  updateWorkout,
  type ExerciseDraft,
  type ExerciseRow,
  type SetRow,
} from '../store';
import { loadSetStopwatch, startSetStopwatch, stopSetStopwatch, type SetStopwatch } from '../set-stopwatch';
import {
  clearRest,
  loadClock,
  loadSession,
  saveClock,
  saveRest,
  saveSession,
  setActiveWorkoutId,
} from '../timers-store';
import {
  formatDuration,
  restRestartWith,
  workoutClockFinish,
  workoutClockPause,
  workoutClockResume,
  workoutClockRestore,
  workoutElapsedMs,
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

  // Stopwatch of the set being held right now, if any. Restored from storage, so a reload keeps it running.
  let stopwatch: SetStopwatch | null = isActive ? await loadSetStopwatch(db, id) : null;
  let stopwatchTimeEl: HTMLElement | null = null;
  let stopwatchBusy = false;

  // The rest timer is not drawn here: it lives in the top bar (client/rest-bar.ts) on every page.

  // ---- Static skeleton ----
  const clockEl = h('strong', { class: 'big-time', 'aria-live': 'off' }, formatDuration(0));
  const clockBtn = h('button', { class: 'btn secondary', type: 'button', onclick: toggleClock });
  const finishBtn = h('button', { class: 'btn danger', type: 'button', onclick: finish }, t('workout.finish'));
  // Alert preferences: sound and vibration are chosen separately and remembered on this device.
  let alertPrefs: AlertPrefs = loadAlertPrefs();
  const prefToggle = (key: keyof AlertPrefs, label: 'workout.sound' | 'workout.vibration'): HTMLButtonElement => {
    const btn = h(
      'button',
      {
        class: 'btn secondary alert-toggle',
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
  let accordion: AccordionState = new Map();
  // Earlier finished workouts supply the ghost values (last time's numbers) shown as placeholders.
  const history = (await loadWorkouts(db)).filter((w) => w.id !== id);
  const nextCard = h('section', { class: 'card next-card', 'aria-live': 'polite' });
  const undoBtn = h('button', { class: 'btn secondary block', type: 'button', onclick: undoLastSet }, t('workout.undo'));
  // Replacements and planned sets/reps of this workout. Kept on this device until the workout finishes.
  let session: WorkoutSession = await loadSession(db, id);
  // Shown at finish when this workout changed the routine. Hidden until then; nothing is written before a confirmation.
  const routineConfirm = h('section', { class: 'card routine-confirm' });
  routineConfirm.hidden = true;

  root.replaceChildren(
    h(
      'section',
      { class: 'card timers' },
      h('div', { class: 'row between' }, h('span', { class: 'label' }, t('workout.time')), clockEl),
      h('div', { class: 'row' }, clockBtn, finishBtn),
      h('div', { class: 'row wrap' }, prefToggle('sound', 'workout.sound'), prefToggle('vibrate', 'workout.vibration')),
    ),
    h('section', { class: 'card' }, h('label', {}, t('workout.bodyWeight'), bodyweight)),
    nextCard,
    exerciseList,
    undoBtn,
    h('section', { class: 'card' }, h('button', { class: 'btn block', type: 'button', onclick: () => void openAdd() }, t('workout.addExercise'))),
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
    accordion = syncAccordion(accordion, workout!.exercises);
    exerciseList.replaceChildren(...workout!.exercises.map((ex) => exerciseCard(ex)));
    if (workout!.exercises.length === 0) {
      exerciseList.append(h('p', { class: 'muted' }, t('workout.emptyHint')));
    }
  }

  // Target from the routine, the note, and last time's values, shown above the set rows.
  // The routine exercise this workout exercise stands for: the origin of a replacement, or the one with the same name.
  function routineExerciseFor(ex: ExerciseRow) {
    const swap = session.swaps.find((s) => s.workoutExerciseId === ex.id);
    if (swap) return routineForWorkout?.exercises.find((e) => e.id === swap.routineExerciseId);
    return routineForWorkout?.exercises.find((e) => exerciseKey(e.name) === exerciseKey(ex.name));
  }

  function exerciseMeta(ex: ExerciseRow): HTMLElement {
    const target = routineExerciseFor(ex);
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
      { separator: t('common.separator'), times: t('common.times'), kg: t('unit.kg'), seconds: t('unit.seconds'), setPrefix: t('workout.setPrefix') },
    );
    if (last) lines.push(h('p', { class: 'muted last-time' }, t('workout.lastTime', { values: last })));
    return h('div', { class: 'exercise-meta' }, ...lines);
  }

  function kindOf(ex: ExerciseRow): ExerciseKind {
    const target = routineExerciseFor(ex);
    // After a replacement the routine exercise is a different one: its type and target say nothing about this name.
    const same = target && exerciseKey(target.name) === exerciseKey(ex.name) ? target : undefined;
    return resolveKind(ex.kind ?? same?.kind, ex.name, same?.targetReps);
  }

  function exerciseKindSelect(ex: ExerciseRow): HTMLSelectElement {
    const select = h(
      'select',
      { 'aria-label': `${ex.name}${t('common.separator')}${t('exercise.kind')}` },
      EXERCISE_KINDS.map((kind) => h('option', { value: kind }, t(`exercise.kind.${kind}`))),
    ) as HTMLSelectElement;
    select.value = kindOf(ex);
    select.addEventListener('change', () => {
      const kind = parseKind(select.value);
      if (!kind) return;
      void mutate(async () => {
        if (ex.sets.some((s) => s.id === stopwatch?.setId)) await stopStopwatch();
        await setExerciseKind(db, ex, kind);
        await reload();
      });
    });
    return select;
  }

  function exerciseCard(ex: ExerciseRow): HTMLElement {
    const open = accordion.get(ex.id)?.open ?? true;
    const toggle = h('button', { class: 'exercise-toggle', type: 'button', 'aria-expanded': String(open) }, ex.name);
    const body = h('div', { class: 'exercise-body' });
    body.hidden = !open;
    // The whole header is the tap target; a tap on the button bubbles up to it.
    const onToggle = (): void => {
      accordion = toggleAccordion(accordion, ex.id);
      const nowOpen = accordion.get(ex.id)?.open ?? true;
      body.hidden = !nowOpen;
      toggle.setAttribute('aria-expanded', String(nowOpen));
    };
    body.append(...exerciseBody(ex));
    return h(
      'section',
      { class: 'card exercise' },
      h(
        'div',
        { class: 'exercise-head', onclick: onToggle },
        h('img', {
          class: 'exercise-art',
          src: artFor(ex.name).src,
          alt: t('art.alt', { exercise: ex.name }),
          width: 72,
          height: 72,
          loading: 'lazy',
          decoding: 'async',
        }),
        h('h3', {}, toggle),
        h('span', { class: 'exercise-progress muted' }, `${ex.sets.filter((s) => s.completed).length}/${ex.sets.length}`),
      ),
      body,
    );
  }

  function exerciseBody(ex: ExerciseRow): HTMLElement[] {
    return [
      exerciseMeta(ex),
      h('button', { class: 'btn secondary block', type: 'button', onclick: () => void openExerciseDetail(db, engine, ex.name) }, t('detail.open')),
      h('button', { class: 'btn secondary block', type: 'button', onclick: () => void openReplace(ex) }, t('exercise.replace')),
      h('label', { class: 'inline exercise-rest' }, t('workout.exerciseRest') + ' ', exerciseRestInput(ex)),
      h('label', { class: 'inline exercise-kind' }, t('exercise.kind') + ' ', exerciseKindSelect(ex)),
      h(
        'div',
        { class: 'set-head' },
        h('span', {}, t('workout.setHeaderNumber')),
        h('span', {}, t('workout.setHeaderKg')),
        h('span', {}, t(kindOf(ex) === 'time' ? 'workout.setHeaderSeconds' : 'workout.setHeaderReps')),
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
    ];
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

  async function stopStopwatch(complete = false): Promise<boolean> {
    const recorded = await stopSetStopwatch(db, id!, Date.now(), { complete });
    stopwatch = null;
    return recorded;
  }

  // The only place a rest starts: a set was completed, by its tick or by stopping its stopwatch.
  // A new countdown even if one is running: the completed set's own rest replaces the old one.
  async function onSetCompleted(ex: ExerciseRow, s: SetRow): Promise<void> {
    await saveRest(db, restRestartWith(await restMsFor(ex, s), Date.now()));
    notifyRestChanged();
  }

  // One tap starts the set from zero, the next tap stops it and stores the seconds.
  async function toggleStopwatch(ex: ExerciseRow, s: SetRow): Promise<void> {
    if (stopwatchBusy) return;
    stopwatchBusy = true;
    // Both need the tap itself, so they run before anything is awaited.
    unlockAudio();
    void requestNotifications();
    try {
      if (stopwatch?.setId === s.id) {
        if (await stopStopwatch(true)) await onSetCompleted(ex, s);
      }
      else stopwatch = await startSetStopwatch(db, id!, s.id, Date.now());
      void engine.sync();
    } catch {
      toast(t('error.couldNotSave'));
    } finally {
      stopwatchBusy = false;
    }
    await reload();
  }

  function stopwatchButton(ex: ExerciseRow, s: SetRow, index: number, recorded: number | null): HTMLElement {
    const running = stopwatch?.setId === s.id;
    const time = h('strong', { class: 'set-stopwatch-time' }, formatDuration(running ? Date.now() - stopwatch!.startedAt : (recorded ?? 0) * 1000));
    if (running) stopwatchTimeEl = time;
    const action = running ? 'workout.stopwatchStop' : recorded === null ? 'workout.stopwatchStart' : 'workout.stopwatchRestart';
    return h(
      'button',
      {
        class: `btn block set-stopwatch ${running ? 'running' : 'secondary'}`,
        type: 'button',
        'aria-label': t('aria.setField', { exercise: ex.name, n: index + 1, field: t(action) }),
        onclick: () => void toggleStopwatch(ex, s),
      },
      h('span', {}, t(action)),
      time,
    );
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
    // A timed exercise logs seconds in durationSec; seconds typed as reps before the type existed are still shown.
    const timed = kindOf(ex) === 'time';
    const current = timed ? setSeconds(s) : s.reps;
    const previous = ghost ? (timed ? setSeconds(ghost) : ghost.reps) : null;
    const reps = h('input', {
      type: 'text',
      inputmode: 'numeric',
      'aria-label': t('aria.setField', { exercise: ex.name, n: index + 1, field: t(timed ? 'aria.seconds' : 'aria.reps') }),
      value: current ?? '',
      placeholder: previous !== null ? String(previous) : '',
      // While the stopwatch runs, stopping it writes this field: typing would be overwritten.
      disabled: stopwatch?.setId === s.id,
      oninput: (e: Event) => {
        const typed = parseNumber((e.target as HTMLInputElement).value);
        editSet(s, timed ? { durationSec: typed, reps: null } : { reps: typed });
      },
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
          if (stopwatch?.setId === s.id) await stopStopwatch();
          await deleteSet(db, s);
          await reload();
        }),
      },
      t('glyph.remove'),
    );
    const row = h('div', { class: 'set-row' }, h('span', { class: 'idx' }, index + 1), weight, reps, band, done, remove);
    if (!timed || !isActive) return row;
    return h('div', { class: 'set-timed' }, row, stopwatchButton(ex, s, index, current));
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
    // Ticking a set that is still being timed is the same as stopping it: it is already done, so no toggle.
    let stoppedDone = false;
    if (stopwatch?.setId === s.id) {
      unlockAudio();
      try {
        stoppedDone = await stopStopwatch(true);
      } catch {
        toast(t('error.couldNotSave'));
        return;
      }
    }
    const nowDone = stoppedDone || await toggleSetDone(db, s.id).catch(() => {
      toast(t('error.couldNotSave'));
      return null;
    });
    if (nowDone === null) return;
    void engine.sync();
    if (nowDone) {
      // Completing a set starts the rest countdown automatically, for this exercise's rest.
      unlockAudio();
      void requestNotifications();
      await onSetCompleted(ex, s);
    }
    await reload();
  }

  // The same exercise modal as the routine editor. Sets and reps are planned for the routine, offered at finish.
  async function openAdd(): Promise<void> {
    const knownNames = await loadExerciseNames(db);
    openExerciseSheet({
      mode: 'add',
      knownNames,
      usedNames: workout!.exercises.map((e) => e.name),
      onPick: ({ name, sets, reps, rest }: SheetPick) => void addFromSheet(name, sets, reps, rest, knownNames),
    });
  }

  async function addFromSheet(
    typed: string,
    sets: number | null,
    reps: string | null,
    rest: number | null,
    knownNames: readonly string[],
  ): Promise<void> {
    // A near duplicate of a name already in use is added under that spelling, and the user is told so.
    const { name, near } = resolveTypedName(typed, knownNames);
    if (isAlreadyIn(name, workout!.exercises.map((e) => e.name))) {
      toast(t('exercise.alreadyAdded', { name }));
      return;
    }
    let newId: string;
    try {
      newId = await addExercise(db, workout!, name, rest);
    } catch (err) {
      toast(err instanceof ValidationError ? t('error.invalidValue') : t('error.couldNotSave'));
      return;
    }
    if (sets !== null || reps !== null) {
      session = { ...session, targets: [...session.targets, { workoutExerciseId: newId, targetSets: sets, targetReps: reps }] };
      try {
        await saveSession(db, id!, session);
      } catch {
        toast(t('error.couldNotSave'));
      }
    }
    if (near) toast(t('workout.useExisting', { name: near }));
    void engine.sync();
    await reload();
  }

  async function openReplace(ex: ExerciseRow): Promise<void> {
    const knownNames = await loadExerciseNames(db);
    const others = (): string[] => workout!.exercises.filter((e) => e.id !== ex.id).map((e) => e.name);
    openExerciseSheet({
      mode: 'replace',
      knownNames,
      usedNames: others(),
      onPick: ({ name }: SheetPick) => {
        const resolved = resolveTypedName(name, knownNames).name;
        if (isAlreadyIn(resolved, others())) {
          toast(t('exercise.alreadyAdded', { name: resolved }));
          return;
        }
        void replaceExercise(ex, resolved);
      },
    });
  }

  // The name changes on this workout exercise now. The routine changes only after the user confirms at finish.
  async function replaceExercise(ex: ExerciseRow, name: string): Promise<void> {
    if (exerciseKey(name) === exerciseKey(ex.name)) return;
    const routineEx = routineExerciseFor(ex);
    const next: WorkoutSession = {
      ...session,
      swaps: routineEx
        ? [...session.swaps.filter((s) => s.workoutExerciseId !== ex.id), { workoutExerciseId: ex.id, routineExerciseId: routineEx.id, name }]
        : session.swaps,
    };
    // The session is written first: if the rename then fails, the previous session is written back, so the swap is never half kept.
    const previous = session;
    try {
      await saveSession(db, id!, next);
      await renameWorkoutExercise(db, ex, name);
    } catch {
      try {
        await saveSession(db, id!, previous);
      } catch {
        // Nothing more can be done here: the next finish reads whatever was stored.
      }
      toast(t('error.couldNotSave'));
      return;
    }
    session = next;
    void engine.sync();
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
    if (stopwatch) {
      try {
        await stopStopwatch();
      } catch {
        toast(t('error.couldNotSave'));
        return;
      }
      await reload();
    }
    const latest = await loadWorkout(db, id!);
    const changes = routineForWorkout && latest ? planRoutineChanges(routineForWorkout, latest.exercises, session.swaps) : null;
    if (changes && (changes.added.length > 0 || changes.restChanged.length > 0 || changes.replaced.length > 0)) {
      showRoutineConfirm(changes);
      return;
    }
    await finishWorkout(null);
  }

  function showRoutineConfirm(changes: RoutineChanges): void {
    const lines = [
      ...changes.replaced.map((c) => h('li', {}, t('workout.routineReplaceLine', { from: c.from, to: c.to }))),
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
      const renamed = new Map(changes.replaced.map((c) => [c.routineExerciseId, c.to]));
      const exercises: ExerciseDraft[] = r.exercises.map((e) => ({
        id: e.id,
        name: renamed.get(e.id) ?? e.name,
        targetSets: e.targetSets,
        targetReps: e.targetReps,
        notes: e.notes,
        restSeconds: changes.restChanged.find((c) => c.routineExerciseId === e.id)?.to ?? e.restSeconds,
        suggestedWeightKg: e.suggestedWeightKg,
        band: e.band,
        kind: renamed.has(e.id) ? null : e.kind,
      }));
      for (const a of changes.added) {
        const planned = session.targets.find((x) => x.workoutExerciseId === a.workoutExerciseId);
        exercises.push({
          name: a.name,
          targetSets: planned?.targetSets ?? null,
          targetReps: planned?.targetReps ?? null,
          notes: null,
          restSeconds: a.restSeconds,
          suggestedWeightKg: null,
          band: null,
          kind: a.kind,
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
    // The replacements and planned sets/reps were offered (or declined) above: they do not outlive the workout.
    session = { swaps: [], targets: [] };
    await saveSession(db, id!, session);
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

  // ---- Rendering of the workout clock from timestamps (never from counters) ----
  function tick(): void {
    const now = Date.now();
    clockEl.textContent = formatDuration(workoutElapsedMs(clock, now));
    clockBtn.textContent = clock.status === 'running' ? t('workout.pause') : t('workout.resume');
    clockBtn.disabled = !isActive;
    finishBtn.disabled = !isActive;
    if (stopwatch && stopwatchTimeEl) stopwatchTimeEl.textContent = formatDuration(now - stopwatch.startedAt);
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
