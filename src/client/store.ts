// Domain actions on the device. Every mutation goes through putLocal, so it is persisted,
// queued for sync and visible offline. Reads join the flat IndexedDB stores into views.

import type { ImportPlan } from '../lib/csv';
import { putLocal, putLocalMany, readAll, readOne, ENTITY_STORE, type EntityName, type SyncRecord } from './idb';
import { t } from './i18n';
import { backupSchema, ENTITY_SCHEMAS } from '../lib/schemas';
import { planRestoreRecord } from '../lib/records';
import { startWorkoutRecords } from '../lib/workout-plan';
import { ImportError } from '../lib/csv';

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
}

export interface RoutineRow {
  id: string;
  name: string;
  notes: string | null;
  exercises: RoutineExerciseRow[];
}

type Alive<T extends { deletedAt: number | null }> = T[];
const alive = <T extends { deletedAt: number | null }>(rows: T[]): Alive<T> => rows.filter((r) => r.deletedAt === null);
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

function stripSync<T extends object>(row: T): T {
  const { updatedAt: _u, deletedAt: _d, ...rest } = row as T & SyncRecord;
  void _u;
  void _d;
  return rest as T;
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

export async function loadWorkout(db: IDBDatabase, id: string): Promise<WorkoutRow | undefined> {
  return (await loadWorkouts(db)).find((w) => w.id === id);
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
export function addExercise(
  db: IDBDatabase,
  workout: WorkoutRow,
  name: string,
  restSeconds: number | null = null,
): Promise<void> {
  return inWriteOrder(async () => {
    const current = await loadWorkout(db, workout.id);
    await putLocal(db, 'workoutExercise', {
      id: newId(),
      workoutId: workout.id,
      name: name.trim(),
      position: current?.exercises.length ?? 0,
      notes: null,
      restSeconds,
      deletedAt: null,
      updatedAt: 0,
    });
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

// New sets copy weight, reps and band from the previous set: the usual gym flow.
// Runs inside the write queue: the position and the copied values come from the stored sets at write time.
async function addSetLocal(db: IDBDatabase, workoutId: string, workoutExerciseId: string): Promise<void> {
  const current = (await loadWorkout(db, workoutId))?.exercises.find((e) => e.id === workoutExerciseId);
  const position = current?.sets.length ?? 0;
  const prev = current?.sets.at(-1) ?? null;
  await putLocal(db, 'workoutSet', {
    id: newId(),
    workoutId,
    workoutExerciseId,
    position,
    weightKg: prev?.weightKg ?? null,
    reps: prev?.reps ?? null,
    distanceM: null,
    durationSec: null,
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
  patch: Partial<Pick<SetRow, 'weightKg' | 'reps' | 'assistance' | 'completed' | 'notes'>>,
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

async function applyImportNow(db: IDBDatabase, plan: ImportPlan): Promise<ImportResult> {
  // Read once; counters below track positions in memory (no re-reads per row).
  const workouts = await loadWorkouts(db);
  const knownSetKeys = await existingSetKeys(db);
  let setsSkipped = 0;
  const byKey = new Map(workouts.filter((w) => w.importKey).map((w) => [w.importKey as string, w]));
  // A workout the user deleted keeps its key: an import never brings it back, even from a plan made before the delete.
  const deletedKeys = new Set(
    (await readAll<SyncRecord & { importKey: string | null }>(db, 'workouts'))
      .filter((w) => w.deletedAt !== null && w.importKey !== null)
      .map((w) => w.importKey as string),
  );
  let workoutsCreated = 0;
  let setsAdded = 0;

  for (const draft of plan.workouts) {
    const existing = byKey.get(draft.importKey);
    if (!existing && deletedKeys.has(draft.importKey)) {
      setsSkipped += draft.sets.length;
      continue;
    }
    const workoutId = existing?.id ?? newId();
    if (!existing) {
      await putLocal(db, 'workout', {
        id: workoutId,
        name: draft.name,
        routineId: null,
        status: 'finished',
        startedAt: draft.startedAt,
        endedAt: draft.startedAt,
        elapsedMs: 0,
        bodyweightKg: null,
        notes: null,
        importKey: draft.importKey,
        deletedAt: null,
        updatedAt: 0,
      });
      workoutsCreated++;
    }

    // Exercises are matched by name inside the workout; positions follow file order.
    const exerciseIds = new Map<string, string>((existing?.exercises ?? []).map((e) => [e.name, e.id]));
    const exercisePositions = new Map<string, number>((existing?.exercises ?? []).map((e) => [e.id, e.sets.length]));
    let nextExercisePosition = existing?.exercises.length ?? 0;

    for (const set of draft.sets) {
      if (knownSetKeys.has(set.importKey)) {
        setsSkipped++;
        continue;
      }
      knownSetKeys.add(set.importKey);
      let exerciseId = exerciseIds.get(set.exerciseName);
      if (!exerciseId) {
        exerciseId = newId();
        exerciseIds.set(set.exerciseName, exerciseId);
        exercisePositions.set(exerciseId, 0);
        await putLocal(db, 'workoutExercise', {
          id: exerciseId,
          workoutId,
          name: set.exerciseName,
          position: nextExercisePosition++,
          notes: null,
          deletedAt: null,
          updatedAt: 0,
        });
      }
      const position = exercisePositions.get(exerciseId) ?? 0;
      exercisePositions.set(exerciseId, position + 1);
      await putLocal(db, 'workoutSet', {
        id: newId(),
        workoutId,
        workoutExerciseId: exerciseId,
        position,
        weightKg: set.weightKg,
        reps: set.reps,
        distanceM: set.distanceM,
        durationSec: set.durationSec,
        assistance: null,
        completed: set.completed ?? true,
        notes: set.notes,
        importKey: set.importKey,
        deletedAt: null,
        updatedAt: 0,
      });
      setsAdded++;
    }
  }
  return { workoutsCreated, setsAdded, setsSkipped };
}

// ---------- Backup ----------

// Full JSON backup of every local record, including soft-deleted ones.
export async function exportJson(db: IDBDatabase): Promise<string> {
  const stores = ['routines', 'routineExercises', 'workouts', 'workoutExercises', 'workoutSets'] as const;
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
