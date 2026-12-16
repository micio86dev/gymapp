// Domain actions on the device. Every mutation goes through putLocal, so it is persisted,
// queued for sync and visible offline. Reads join the flat IndexedDB stores into views.

import type { ExerciseKind } from '../lib/exercise-kind';
import { putLocal, putLocalMany, readAll, readByIndex, readOne, ENTITY_STORE, type EntityName, type SyncRecord } from './idb';
import { t } from './i18n';
import { backupSchema, ENTITY_SCHEMAS, type ExerciseDetailRecord } from '../lib/schemas';
import { findDetail } from '../lib/exercise-details';
import { alive, nextSetPosition, planRestoreRecord, stripSync } from '../lib/records';
import { planImportWrites } from '../lib/import-writes';
import { startWorkoutRecords } from '../lib/workout-plan';
import { ImportError, type ImportPlan } from '../lib/csv';

export interface SetRow {
  id: string;
  workoutId: string;
  workoutExerciseId: string;
  position: number;
  weightKg: number | null;
  reps: number | null;
  distanceM: number | null;
  durationSec: number | null;
  assistance: string | null;
  completed: boolean;
  notes: string | null;
  importKey: string | null;
}

export interface ExerciseRow {
  id: string;
  workoutId: string;
  name: string;
  position: number;
  notes: string | null;
  // Rest between sets for this exercise in this workout, in seconds (null = routine or default)
  restSeconds: number | null;
  // How the exercise is measured (null or missing = resolved from the routine target and the name)
  kind?: ExerciseKind | null;
  sets: SetRow[];
}

export interface WorkoutRow {
  id: string;
  name: string;
  routineId: string | null;
  status: 'active' | 'finished';
  startedAt: number;
  endedAt: number | null;
  elapsedMs: number;
  bodyweightKg: number | null;
  notes: string | null;
  importKey: string | null;
  exercises: ExerciseRow[];
}

export interface RoutineExerciseRow {
  id: string;
  routineId: string;
  name: string;
  position: number;
  targetSets: number | null;
  targetReps: string | null;
  notes: string | null;
  restSeconds: number | null;
  suggestedWeightKg: number | null;
  band: string | null;
  kind?: ExerciseKind | null;
}

export interface RoutineRow {
  id: string;
  name: string;
  notes: string | null;
  exercises: RoutineExerciseRow[];
}

const newId = () => crypto.randomUUID();

export async function loadRoutines(db: IDBDatabase): Promise<RoutineRow[]> {
  const [routines, exercises] = await Promise.all([
    readAll<SyncRecord & { name: string; notes: string | null }>(db, 'routines'),
    readAll<SyncRecord & RoutineExerciseRow>(db, 'routineExercises'),
  ]);
  const liveExercises = alive(exercises).sort((a, b) => a.position - b.position);
  return alive(routines)
    .map((r) => ({
      id: r.id,
      name: r.name,
      notes: r.notes,
      exercises: liveExercises.filter((e) => e.routineId === r.id).map(stripSync),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Every exercise name the user has used, from routines and workouts (live records only). Used for suggestions.
export async function loadExerciseNames(db: IDBDatabase): Promise<string[]> {
  const [routines, workouts] = await Promise.all([loadRoutines(db), loadWorkouts(db)]);
  return [
    ...routines.flatMap((r) => r.exercises.map((e) => e.name)),
    ...workouts.flatMap((w) => w.exercises.map((e) => e.name)),
  ];
}

export async function loadWorkouts(db: IDBDatabase): Promise<WorkoutRow[]> {
  const [workouts, exercises, sets] = await Promise.all([
    readAll<SyncRecord & WorkoutRow>(db, 'workouts'),
    readAll<SyncRecord & ExerciseRow>(db, 'workoutExercises'),
    readAll<SyncRecord & SetRow>(db, 'workoutSets'),
  ]);
  const liveSets = alive(sets).sort((a, b) => a.position - b.position);
  const liveExercises = alive(exercises).sort((a, b) => a.position - b.position);
  return alive(workouts)
    .map((w) => ({
      ...stripSync(w),
      exercises: liveExercises
        .filter((e) => e.workoutId === w.id)
        .map((e) => ({
          ...stripSync(e),
          sets: liveSets.filter((s) => s.workoutExerciseId === e.id).map(stripSync),
        })),
    }))
    .sort((a, b) => b.startedAt - a.startedAt);
}

// Reads one workout through the workoutId index: only its own exercises and sets, not the whole history.
export async function loadWorkout(db: IDBDatabase, id: string): Promise<WorkoutRow | undefined> {
  const workout = await readOne<SyncRecord & WorkoutRow>(db, 'workouts', id);
  if (!workout || workout.deletedAt !== null) return undefined;
  const [exercises, sets] = await Promise.all([
    readByIndex<SyncRecord & ExerciseRow>(db, 'workoutExercises', 'workoutId', id),
    readByIndex<SyncRecord & SetRow>(db, 'workoutSets', 'workoutId', id),
  ]);
  const liveSets = alive(sets).sort((a, b) => a.position - b.position);
  const liveExercises = alive(exercises).sort((a, b) => a.position - b.position);
  return {
    ...stripSync(workout),
    exercises: liveExercises.map((e) => ({
      ...stripSync(e),
      sets: liveSets.filter((s) => s.workoutExerciseId === e.id).map(stripSync),
    })),
  };
}

// Names of every exercise in the history, for the near-duplicate check. Reads exercise rows only, not sets.
export async function workoutExerciseNames(db: IDBDatabase): Promise<string[]> {
  const exercises = await readAll<SyncRecord & ExerciseRow>(db, 'workoutExercises');
  return alive(exercises).map((e) => e.name);
}

// Every imported key counts, including soft-deleted sets, so a deleted row is not re-added on re-import.
export async function existingSetKeys(db: IDBDatabase): Promise<Set<string>> {
  const sets = await readAll<SyncRecord & SetRow>(db, 'workoutSets');
  return new Set(sets.map((s) => s.importKey).filter((k): k is string => Boolean(k)));
}

// Flips a set's completed flag. The new value is decided on the STORED row inside the write queue, so two
// quick taps cannot both compute the same value from a stale view and leave the set unchanged.
export function toggleSetDone(db: IDBDatabase, setId: string): Promise<boolean> {
  return inWriteOrder(async () => {
    const stored = await readOne<SyncRecord & SetRow>(db, 'workoutSets', setId);
    if (!stored) return false;
    const done = !stored.completed;
    await putLocal(db, 'workoutSet', { ...stored, completed: done, updatedAt: 0 } as SyncRecord);
    return done;
  });
}

// ---------- Routines ----------

export interface ExerciseDraft {
  id?: string;
  name: string;
  targetSets: number | null;
  targetReps: string | null;
  notes: string | null;
  restSeconds: number | null;
  suggestedWeightKg: number | null;
  band: string | null;
  kind?: ExerciseKind | null;
}

// Writes a routine's exercise list: changed/new rows are queued; removed rows are soft-deleted.
async function writeRoutineExercises(db: IDBDatabase, routineId: string, drafts: ExerciseDraft[]): Promise<void> {
  const existing = (await readAll<SyncRecord & RoutineExerciseRow>(db, 'routineExercises')).filter(
    (e) => e.routineId === routineId && e.deletedAt === null,
  );
  const keep = new Set(drafts.map((d) => d.id).filter(Boolean));
  for (const old of existing) {
    if (!keep.has(old.id)) {
      await putLocal(db, 'routineExercise', { ...old, deletedAt: Date.now() });
    }
  }
  for (let position = 0; position < drafts.length; position++) {
    const d = drafts[position];
    await putLocal(db, 'routineExercise', {
      id: d.id ?? newId(),
      routineId,
      name: d.name.trim(),
      position,
      targetSets: d.targetSets,
      targetReps: d.targetReps,
      notes: d.notes,
      restSeconds: d.restSeconds,
      suggestedWeightKg: d.suggestedWeightKg,
      band: d.band,
      // Left out when unknown (a row pulled by an older client), so saving it does not clear the server's value.
      ...(d.kind !== undefined ? { kind: d.kind } : {}),
      deletedAt: null,
      updatedAt: 0,
    } as SyncRecord);
  }
}

export async function saveRoutine(
  db: IDBDatabase,
  input: { id?: string; name: string; notes: string | null; exercises: ExerciseDraft[] },
): Promise<string> {
  const id = input.id ?? newId();
  await putLocal(db, 'routine', { id, name: input.name.trim(), notes: input.notes, deletedAt: null, updatedAt: 0 });
  await writeRoutineExercises(db, id, input.exercises);
  return id;
}

export async function duplicateRoutine(db: IDBDatabase, routine: RoutineRow): Promise<string> {
  return saveRoutine(db, {
    name: t('routines.copy', { name: routine.name }),
    notes: routine.notes,
    exercises: routine.exercises.map((e) => ({
      name: e.name,
      targetSets: e.targetSets,
      targetReps: e.targetReps,
      notes: e.notes,
      restSeconds: e.restSeconds,
      suggestedWeightKg: e.suggestedWeightKg,
      band: e.band,
      kind: e.kind,
    })),
  });
}

export async function deleteRoutine(db: IDBDatabase, id: string): Promise<void> {
  const routine = (await readAll<SyncRecord & { name: string; notes: string | null }>(db, 'routines')).find(
    (r) => r.id === id,
  );
  if (!routine) return;
  await putLocal(db, 'routine', { ...routine, deletedAt: Date.now(), updatedAt: 0 } as SyncRecord);
}

// Undo for a routine delete. Its exercises were never removed, so restoring the routine brings them back too.
export async function restoreRoutine(db: IDBDatabase, id: string): Promise<void> {
  const routine = (await readAll<SyncRecord & { name: string; notes: string | null }>(db, 'routines')).find(
    (r) => r.id === id,
  );
  if (!routine) return;
  await putLocal(db, 'routine', { ...routine, deletedAt: null, updatedAt: 0 } as SyncRecord);
}

// ---------- Workouts ----------

export async function startWorkout(db: IDBDatabase, routine: RoutineRow | null): Promise<string> {
  // The records are planned in lib (pure), then written in one transaction: no reads of the history, one commit.
  const now = Date.now();
  const workoutId = newId();
  const records = startWorkoutRecords({
    routine,
    defaultName: t('workout.defaultName'),
    workoutId,
    newId,
    now,
  });
  await putLocalMany(
    db,
    records.map((r) => ({ entity: r.entity, record: r.record as SyncRecord })),
    now,
  );
  return workoutId;
}

// The position is read inside the write queue, so two quick taps get two positions, not the same one.
// Resolves to the id of the new workout exercise, so the caller can attach its planned sets and reps.
export function addExercise(
  db: IDBDatabase,
  workout: WorkoutRow,
  name: string,
  restSeconds: number | null = null,
): Promise<string> {
  return inWriteOrder(async () => {
    const current = await loadWorkout(db, workout.id);
    const id = newId();
    await putLocal(db, 'workoutExercise', {
      id,
      workoutId: workout.id,
      name: name.trim(),
      position: current?.exercises.length ?? 0,
      notes: null,
      restSeconds,
      deletedAt: null,
      updatedAt: 0,
    });
    return id;
  });
}

// Replaces the name of one workout exercise. Stored on the workout exercise only: the routine is not touched here.
export function renameWorkoutExercise(db: IDBDatabase, exercise: ExerciseRow, name: string): Promise<void> {
  return inWriteOrder(async () => {
    const stored = await readOne<SyncRecord & ExerciseRow>(db, 'workoutExercises', exercise.id);
    if (!stored || stored.deletedAt !== null) return;
    await putLocal(db, 'workoutExercise', { ...stored, name: name.trim(), kind: null, updatedAt: 0 } as SyncRecord);
  });
}

// Rest for one exercise of this workout. Stored on the workout exercise only: the routine is not touched here.
export function setExerciseRest(db: IDBDatabase, exercise: ExerciseRow, restSeconds: number | null): Promise<void> {
  return inWriteOrder(async () => {
    const stored = await readOne<SyncRecord & ExerciseRow>(db, 'workoutExercises', exercise.id);
    if (!stored || stored.deletedAt !== null) return;
    await putLocal(db, 'workoutExercise', { ...stored, restSeconds, updatedAt: 0 } as SyncRecord);
  });
}

// How one exercise of this workout is measured. Stored on the workout exercise only.
export function setExerciseKind(db: IDBDatabase, exercise: ExerciseRow, kind: ExerciseKind): Promise<void> {
  return inWriteOrder(async () => {
    const stored = await readOne<SyncRecord & ExerciseRow>(db, 'workoutExercises', exercise.id);
    if (!stored || stored.deletedAt !== null) return;
    await putLocal(db, 'workoutExercise', { ...stored, kind, updatedAt: 0 } as SyncRecord);
  });
}

// New sets copy weight, reps, duration and band from the previous set: the usual gym flow.
// Runs inside the write queue: the position and the copied values come from the stored sets at write time.
async function addSetLocal(db: IDBDatabase, workoutId: string, workoutExerciseId: string): Promise<void> {
  const current = (await loadWorkout(db, workoutId))?.exercises.find((e) => e.id === workoutExerciseId);
  // After a deleted set the count is one short of the highest position: use the highest position + 1.
  const position = current ? nextSetPosition(current.sets) : 0;
  const prev = current?.sets.at(-1) ?? null;
  await putLocal(db, 'workoutSet', {
    id: newId(),
    workoutId,
    workoutExerciseId,
    position,
    weightKg: prev?.weightKg ?? null,
    reps: prev?.reps ?? null,
    distanceM: null,
    durationSec: prev?.durationSec ?? null,
    assistance: prev?.assistance ?? null,
    completed: false,
    notes: null,
    importKey: null,
    deletedAt: null,
    updatedAt: 0,
  });
}

export function addSet(db: IDBDatabase, workoutId: string, exercise: ExerciseRow): Promise<void> {
  return inWriteOrder(() => addSetLocal(db, workoutId, exercise.id));
}

// Edits to the device store run one at a time. A read-merge-write is two transactions, so without this
// queue two quick edits to different fields could each merge onto the same stored state and lose one.
let pendingWrites: Promise<unknown> = Promise.resolve();
function inWriteOrder<T>(fn: () => Promise<T>): Promise<T> {
  const run = pendingWrites.then(fn, fn);
  pendingWrites = run.catch(() => undefined);
  return run;
}

// Merges the patch onto the STORED row, never onto the snapshot the view was drawn from: a stale snapshot
// would overwrite values typed since it was read (for example reps typed, then the set ticked as done).
export function updateSet(
  db: IDBDatabase,
  set: SetRow,
  patch: Partial<Pick<SetRow, 'weightKg' | 'reps' | 'durationSec' | 'assistance' | 'completed' | 'notes'>>,
): Promise<void> {
  return inWriteOrder(async () => {
    const stored = await readOne<SyncRecord & SetRow>(db, 'workoutSets', set.id);
    if (!stored) return;
    await putLocal(db, 'workoutSet', { ...stored, ...patch, updatedAt: 0 } as SyncRecord);
  });
}

export function deleteSet(db: IDBDatabase, set: SetRow): Promise<void> {
  return inWriteOrder(async () => {
    const stored = await readOne<SyncRecord & SetRow>(db, 'workoutSets', set.id);
    if (!stored || stored.deletedAt !== null) return;
    await putLocal(db, 'workoutSet', { ...stored, deletedAt: Date.now(), updatedAt: 0 } as SyncRecord);
  });
}

export function updateWorkout(
  db: IDBDatabase,
  workout: WorkoutRow,
  patch: Partial<Pick<WorkoutRow, 'bodyweightKg' | 'notes' | 'elapsedMs' | 'status' | 'endedAt'>>,
): Promise<void> {
  return inWriteOrder(async () => {
    const stored = await readOne<SyncRecord & WorkoutRow>(db, 'workouts', workout.id);
    if (!stored) return;
    await putLocal(db, 'workout', { ...stored, ...patch, updatedAt: 0 } as SyncRecord);
  });
}

export function deleteWorkout(db: IDBDatabase, workout: WorkoutRow): Promise<void> {
  return inWriteOrder(async () => {
    const stored = await readOne<SyncRecord & WorkoutRow>(db, 'workouts', workout.id);
    if (!stored || stored.deletedAt !== null) return;
    await putLocal(db, 'workout', { ...stored, deletedAt: Date.now(), updatedAt: 0 } as SyncRecord);
  });
}

// Soft-deletes every finished workout (the history). Each deletion is queued like any other edit,
// so the server and the other devices remove them too. Returns how many were deleted.
export async function deleteAllFinishedWorkouts(db: IDBDatabase): Promise<number> {
  const finished = (await loadWorkouts(db)).filter((w) => w.status === 'finished');
  for (const workout of finished) await deleteWorkout(db, workout);
  return finished.length;
}

// ---------- CSV import ----------

export interface ImportResult {
  workoutsCreated: number;
  setsAdded: number;
  // Sets whose key was already stored when the apply ran: reported, never inserted again
  setsSkipped: number;
}

// Applies an import plan. Sets whose key already exists were filtered out by planGymDayImport,
// so re-running the same import adds nothing. Existing workouts with the same key receive new sets.
// Runs in the write queue. Workouts and sets are matched against the STORED rows at write time, so a second
// apply of the same plan (a double tap, or a sync that landed in between) adds nothing and reports the skips.
export function applyImport(db: IDBDatabase, plan: ImportPlan): Promise<ImportResult> {
  return inWriteOrder(() => applyImportNow(db, plan));
}

// Reads what is stored, plans the writes (pure, in lib/import-writes), then stores them in order.
async function applyImportNow(db: IDBDatabase, plan: ImportPlan): Promise<ImportResult> {
  const workouts = await loadWorkouts(db);
  const knownSetKeys = await existingSetKeys(db);
  // A workout the user deleted keeps its key: an import never brings it back, even from a plan made before the delete.
  const deletedKeys = new Set(
    (await readAll<SyncRecord & { importKey: string | null }>(db, 'workouts'))
      .filter((w) => w.deletedAt !== null && w.importKey !== null)
      .map((w) => w.importKey as string),
  );
  const planned = planImportWrites({
    plan,
    existing: workouts.map((w) => ({
      id: w.id,
      importKey: w.importKey,
      exercises: w.exercises.map((e) => ({ id: e.id, name: e.name, nextSetPosition: nextSetPosition(e.sets) })),
    })),
    knownSetKeys,
    deletedKeys,
    newId,
  });
  for (const write of planned.writes) await putLocal(db, write.entity, write.record as SyncRecord);
  return { workoutsCreated: planned.workoutsCreated, setsAdded: planned.setsAdded, setsSkipped: planned.setsSkipped };
}

// ---------- Backup ----------

// Full JSON backup of every local record, including soft-deleted ones.
export async function exportJson(db: IDBDatabase): Promise<string> {
  const stores = ['routines', 'routineExercises', 'workouts', 'workoutExercises', 'workoutSets', 'exerciseDetails'] as const;
  const data: Record<string, unknown[]> = {};
  for (const s of stores) data[s] = await readAll(db, s);
  return JSON.stringify({ format: 'gymapp-backup', version: 1, exportedAt: Date.now(), data }, null, 2);
}

export interface RestoreResult {
  applied: number;
  duplicates: number;
  keptNewer: number;
  invalid: number;
}

// Restores a gymapp JSON backup. Each record is validated, then applied only if it is not older than
// the local copy (last write wins). Applied records are queued so they reach the server.
export async function restoreJson(db: IDBDatabase, text: string): Promise<RestoreResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ImportError('not_backup');
  }
  const parsedBackup = backupSchema.safeParse(parsed);
  if (!parsedBackup.success) throw new ImportError('not_backup');
  const backup = parsedBackup.data;
  const map: Array<[string, EntityName]> = [
    ['routines', 'routine'],
    ['routineExercises', 'routineExercise'],
    ['workouts', 'workout'],
    ['workoutExercises', 'workoutExercise'],
    ['workoutSets', 'workoutSet'],
    ['exerciseDetails', 'exerciseDetail'],
  ];
  const result: RestoreResult = { applied: 0, duplicates: 0, keptNewer: 0, invalid: 0 };
  for (const [store, entity] of map) {
    for (const raw of backup.data[store] ?? []) {
      const checked = ENTITY_SCHEMAS[entity].safeParse(raw);
      if (!checked.success) {
        result.invalid++;
        continue;
      }
      const record = checked.data as SyncRecord;
      const local = await readOne<SyncRecord>(db, ENTITY_STORE[entity], record.id);
      const decision = planRestoreRecord(local?.updatedAt, record.updatedAt);
      if (decision === 'duplicate') {
        // Same version already on the device: nothing to write, nothing to queue.
        result.duplicates++;
        continue;
      }
      if (decision === 'keptNewer') {
        result.keptNewer++;
        continue;
      }
      await putLocal(db, entity, record, record.updatedAt);
      result.applied++;
    }
  }
  return result;
}

// ---------- Exercise details (description, video, GIF) ----------

export async function loadExerciseDetails(db: IDBDatabase): Promise<ExerciseDetailRecord[]> {
  return alive(await readAll<ExerciseDetailRecord & SyncRecord>(db, 'exerciseDetails'));
}

export interface ExerciseDetailPatch {
  // The text for one language; the other languages are left as they are.
  description?: [locale: 'en' | 'it' | 'es', text: string | null];
  videoUrl?: string | null;
  gifUrl?: string | null;
}

const DESCRIPTION_FIELDS = { en: 'descriptionEn', it: 'descriptionIt', es: 'descriptionEs' } as const;

// Updates the detail shown for this exercise name, or creates one when the name has none yet.
export async function saveExerciseDetail(db: IDBDatabase, name: string, patch: ExerciseDetailPatch): Promise<void> {
  const current = findDetail(name, await loadExerciseDetails(db));
  const { description, ...links } = patch;
  await putLocal(db, 'exerciseDetail', {
    ...(current ?? { id: newId(), name, aliases: [], descriptionEn: null, descriptionIt: null, descriptionEs: null, videoUrl: null, gifUrl: null, deletedAt: null }),
    ...links,
    ...(description ? { [DESCRIPTION_FIELDS[description[0]]]: description[1] } : {}),
    updatedAt: 0,
  } as SyncRecord);
}
