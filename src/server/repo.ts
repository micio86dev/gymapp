import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as t from '../db/schema';
import {
  type EntityName,
  type RoutineRecord,
  type RoutineExerciseRecord,
  type WorkoutRecord,
  type WorkoutExerciseRecord,
  type WorkoutSetRecord,
  uuidSchema,
} from '../lib/schemas';
import type { ExerciseKind } from '../lib/exercise-kind';
import { tombstone, writeRecord } from './sync';
import { exerciseProgression, type HistorySet, type ExerciseProgression } from '../lib/progression';

// Thrown for invalid input; the API maps it to 400 and missing records to 404.
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Validates a record and writes it with the server clock, so REST writes win LWW.
function save(db: Db, entity: EntityName, data: Record<string, unknown>): void {
  const result = writeRecord(db, entity, { ...data, updatedAt: Date.now() });
  if (result.status === 'invalid') throw new ApiError(400, result.error ?? 'invalid record');
}

function softDelete(db: Db, entity: EntityName, id: string): void {
  if (!tombstone(db, entity, id, Date.now())) throw new ApiError(404, `${entity} not found`);
}

// ---------- Routines ----------

export interface RoutineView extends RoutineRecord {
  exercises: RoutineExerciseRecord[];
}

function loadRoutines(db: Db, onlyId?: string): RoutineView[] {
  const routines = db
    .select()
    .from(t.routines)
    .where(
      onlyId
        ? and(eq(t.routines.id, onlyId), isNull(t.routines.deletedAt))
        : isNull(t.routines.deletedAt),
    )
    .orderBy(asc(t.routines.name))
    .all();
  const exercises = db
    .select()
    .from(t.routineExercises)
    .where(isNull(t.routineExercises.deletedAt))
    .orderBy(asc(t.routineExercises.position))
    .all();
  return routines.map((r) => ({
    ...r,
    exercises: exercises.filter((e) => e.routineId === r.id),
  }));
}

export function listRoutines(db: Db): RoutineView[] {
  return loadRoutines(db);
}

export function getRoutine(db: Db, id: string): RoutineView {
  const found = loadRoutines(db, id)[0];
  if (!found) throw new ApiError(404, 'routine not found');
  return found;
}

export interface ExerciseInput {
  id?: string;
  name: string;
  targetSets?: number | null;
  targetReps?: string | null;
  notes?: string | null;
  restSeconds?: number | null;
  suggestedWeightKg?: number | null;
  band?: string | null;
  // Omitted = keep the stored kind; null = back to automatic.
  kind?: ExerciseKind | null;
}

// Replaces the exercise list of a routine. Exercises not present anymore are soft-deleted.
function writeRoutineExercises(db: Db, routineId: string, exercises: ExerciseInput[]): void {
  const existing = db
    .select()
    .from(t.routineExercises)
    .where(and(eq(t.routineExercises.routineId, routineId), isNull(t.routineExercises.deletedAt)))
    .all();
  // An exercise id that belongs to another routine is refused: saving it would move that exercise here.
  for (const e of exercises) {
    if (!e.id) continue;
    // The API validates bodies with Zod already; the repo checks the id again before it reaches the database.
    if (!uuidSchema.safeParse(e.id).success) throw new ApiError(400, 'invalid exercise id');
    const owner = db.select({ routineId: t.routineExercises.routineId }).from(t.routineExercises).where(eq(t.routineExercises.id, e.id)).get();
    if (owner && owner.routineId !== routineId) throw new ApiError(400, 'exercise id belongs to another routine');
  }
  const keep = new Set(exercises.map((e) => e.id).filter(Boolean) as string[]);
  for (const old of existing) {
    if (!keep.has(old.id)) softDelete(db, 'routineExercise', old.id);
  }
  exercises.forEach((e, position) => {
    save(db, 'routineExercise', {
      id: e.id ?? randomUUID(),
      routineId,
      name: e.name,
      position,
      targetSets: e.targetSets ?? null,
      targetReps: e.targetReps ?? null,
      notes: e.notes ?? null,
      restSeconds: e.restSeconds ?? null,
      suggestedWeightKg: e.suggestedWeightKg ?? null,
      band: e.band ?? null,
      kind: e.kind,
      deletedAt: null,
    });
  });
}

// Routine and exercises are written in one transaction: an invalid exercise leaves nothing behind.
export function createRoutine(
  db: Db,
  input: { id?: string; name: string; notes?: string | null; exercises?: ExerciseInput[] },
): RoutineView {
  const id = input.id ?? randomUUID();
  return db.transaction(() => {
    save(db, 'routine', { id, name: input.name, notes: input.notes ?? null, deletedAt: null });
    writeRoutineExercises(db, id, input.exercises ?? []);
    return getRoutine(db, id);
  });
}

export function updateRoutine(
  db: Db,
  id: string,
  patch: { name?: string; notes?: string | null; exercises?: ExerciseInput[] },
): RoutineView {
  return db.transaction(() => {
    const current = getRoutine(db, id);
    save(db, 'routine', {
      id,
      name: patch.name ?? current.name,
      notes: patch.notes !== undefined ? patch.notes : current.notes,
      deletedAt: null,
    });
    if (patch.exercises) writeRoutineExercises(db, id, patch.exercises);
    return getRoutine(db, id);
  });
}

export function deleteRoutine(db: Db, id: string): void {
  softDelete(db, 'routine', id);
}

// ---------- Workouts ----------

export interface WorkoutExerciseView extends WorkoutExerciseRecord {
  sets: WorkoutSetRecord[];
}
export interface WorkoutView extends WorkoutRecord {
  exercises: WorkoutExerciseView[];
}

function loadWorkouts(db: Db, opts: { onlyId?: string; status?: 'active' | 'finished'; limit?: number }): WorkoutView[] {
  const conditions = [isNull(t.workouts.deletedAt)];
  if (opts.onlyId) conditions.push(eq(t.workouts.id, opts.onlyId));
  if (opts.status) conditions.push(eq(t.workouts.status, opts.status));

  let query = db
    .select()
    .from(t.workouts)
    .where(and(...conditions))
    .orderBy(desc(t.workouts.startedAt));
  const workouts = (opts.limit ? query.limit(opts.limit).all() : query.all());
  if (workouts.length === 0) return [];

  const ids = new Set(workouts.map((w) => w.id));
  const exercises = db
    .select()
    .from(t.workoutExercises)
    .where(isNull(t.workoutExercises.deletedAt))
    .orderBy(asc(t.workoutExercises.position))
    .all()
    .filter((e) => ids.has(e.workoutId));
  const sets = db
    .select()
    .from(t.workoutSets)
    .where(isNull(t.workoutSets.deletedAt))
    .orderBy(asc(t.workoutSets.position))
    .all()
    .filter((s) => ids.has(s.workoutId));

  return workouts.map((w) => ({
    ...w,
    exercises: exercises
      .filter((e) => e.workoutId === w.id)
      .map((e) => ({ ...e, sets: sets.filter((s) => s.workoutExerciseId === e.id) })),
  }));
}

export function listWorkouts(db: Db, opts: { status?: 'active' | 'finished'; limit?: number } = {}): WorkoutView[] {
  return loadWorkouts(db, opts);
}

export function getWorkout(db: Db, id: string): WorkoutView {
  const found = loadWorkouts(db, { onlyId: id })[0];
  if (!found) throw new ApiError(404, 'workout not found');
  return found;
}

export interface SetInput {
  id?: string;
  weightKg?: number | null;
  reps?: number | null;
  distanceM?: number | null;
  durationSec?: number | null;
  assistance?: string | null;
  completed?: boolean;
  notes?: string | null;
  importKey?: string | null;
}

export interface WorkoutExerciseInput {
  id?: string;
  name: string;
  notes?: string | null;
  restSeconds?: number | null;
  kind?: ExerciseKind | null;
  sets?: SetInput[];
}

export function createWorkout(
  db: Db,
  input: {
    id?: string;
    name: string;
    routineId?: string | null;
    startedAt?: number;
    notes?: string | null;
    status?: 'active' | 'finished';
    endedAt?: number | null;
    elapsedMs?: number;
    bodyweightKg?: number | null;
    importKey?: string | null;
    exercises?: WorkoutExerciseInput[];
  },
): WorkoutView {
  const id = input.id ?? randomUUID();
  const status = input.status ?? 'finished';
  save(db, 'workout', {
    id,
    name: input.name,
    routineId: input.routineId ?? null,
    status,
    startedAt: input.startedAt ?? Date.now(),
    endedAt: input.endedAt ?? (status === 'finished' ? Date.now() : null),
    elapsedMs: input.elapsedMs ?? 0,
    bodyweightKg: input.bodyweightKg ?? null,
    notes: input.notes ?? null,
    importKey: input.importKey ?? null,
    deletedAt: null,
  });
  (input.exercises ?? []).forEach((ex, position) => {
    const exId = ex.id ?? randomUUID();
    save(db, 'workoutExercise', {
      id: exId,
      workoutId: id,
      name: ex.name,
      position,
      notes: ex.notes ?? null,
      restSeconds: ex.restSeconds ?? null,
      kind: ex.kind,
      deletedAt: null,
    });
    (ex.sets ?? []).forEach((s, setPos) => {
      save(db, 'workoutSet', {
        id: s.id ?? randomUUID(),
        workoutId: id,
        workoutExerciseId: exId,
        position: setPos,
        weightKg: s.weightKg ?? null,
        reps: s.reps ?? null,
        distanceM: s.distanceM ?? null,
        durationSec: s.durationSec ?? null,
        assistance: s.assistance ?? null,
        completed: s.completed ?? false,
        notes: s.notes ?? null,
        importKey: s.importKey ?? null,
        deletedAt: null,
      });
    });
  });
  return getWorkout(db, id);
}

export function updateWorkout(
  db: Db,
  id: string,
  patch: {
    name?: string;
    notes?: string | null;
    status?: 'active' | 'finished';
    endedAt?: number | null;
    elapsedMs?: number;
    bodyweightKg?: number | null;
  },
): WorkoutView {
  const current = getWorkout(db, id);
  save(db, 'workout', {
    ...current,
    exercises: undefined,
    name: patch.name ?? current.name,
    notes: patch.notes !== undefined ? patch.notes : current.notes,
    status: patch.status ?? current.status,
    endedAt: patch.endedAt !== undefined ? patch.endedAt : current.endedAt,
    elapsedMs: patch.elapsedMs ?? current.elapsedMs,
    bodyweightKg: patch.bodyweightKg !== undefined ? patch.bodyweightKg : current.bodyweightKg,
    deletedAt: null,
  });
  return getWorkout(db, id);
}

export function deleteWorkout(db: Db, id: string): void {
  softDelete(db, 'workout', id);
}

export function addExercise(db: Db, workoutId: string, input: WorkoutExerciseInput): WorkoutView {
  const workout = getWorkout(db, workoutId);
  const exId = input.id ?? randomUUID();
  save(db, 'workoutExercise', {
    id: exId,
    workoutId,
    name: input.name,
    position: workout.exercises.length,
    notes: input.notes ?? null,
    restSeconds: input.restSeconds ?? null,
    kind: input.kind,
    deletedAt: null,
  });
  return getWorkout(db, workoutId);
}

export function addSet(db: Db, workoutId: string, workoutExerciseId: string, input: SetInput): WorkoutView {
  const workout = getWorkout(db, workoutId);
  const exercise = workout.exercises.find((e) => e.id === workoutExerciseId);
  if (!exercise) throw new ApiError(404, 'workout exercise not found in this workout');
  save(db, 'workoutSet', {
    id: input.id ?? randomUUID(),
    workoutId,
    workoutExerciseId,
    position: exercise.sets.length,
    weightKg: input.weightKg ?? null,
    reps: input.reps ?? null,
    distanceM: input.distanceM ?? null,
    durationSec: input.durationSec ?? null,
    assistance: input.assistance ?? null,
    completed: input.completed ?? false,
    notes: input.notes ?? null,
    importKey: input.importKey ?? null,
    deletedAt: null,
  });
  return getWorkout(db, workoutId);
}

export function updateSet(db: Db, setId: string, patch: SetInput): WorkoutSetRecord {
  const row = db.select().from(t.workoutSets).where(eq(t.workoutSets.id, setId)).get();
  if (!row || row.deletedAt !== null) throw new ApiError(404, 'set not found');
  save(db, 'workoutSet', {
    ...row,
    weightKg: patch.weightKg !== undefined ? patch.weightKg : row.weightKg,
    reps: patch.reps !== undefined ? patch.reps : row.reps,
    distanceM: patch.distanceM !== undefined ? patch.distanceM : row.distanceM,
    durationSec: patch.durationSec !== undefined ? patch.durationSec : row.durationSec,
    assistance: patch.assistance !== undefined ? patch.assistance : row.assistance,
    completed: patch.completed !== undefined ? patch.completed : row.completed,
    notes: patch.notes !== undefined ? patch.notes : row.notes,
    deletedAt: null,
  });
  const updated = db.select().from(t.workoutSets).where(eq(t.workoutSets.id, setId)).get();
  if (!updated) throw new ApiError(404, 'set not found');
  return updated;
}

export function deleteSet(db: Db, setId: string): void {
  softDelete(db, 'workoutSet', setId);
}

// ---------- History ----------

// Flattens sets of finished workouts into the shape used by the progression maths.
export function finishedSets(db: Db): HistorySet[] {
  const finished = listWorkouts(db, { status: 'finished' });
  const out: HistorySet[] = [];
  for (const w of finished) {
    for (const ex of w.exercises) {
      for (const s of ex.sets) {
        out.push({
          exerciseName: ex.name,
          workoutId: w.id,
          workoutStartedAt: w.startedAt,
          weightKg: s.weightKg,
          reps: s.reps,
          assistance: s.assistance,
          completed: s.completed,
        });
      }
    }
  }
  return out;
}

export function progressionFor(db: Db, exerciseName: string): ExerciseProgression {
  return exerciseProgression(finishedSets(db), exerciseName);
}

export function exerciseNames(db: Db): string[] {
  const names = new Set<string>();
  for (const s of finishedSets(db)) names.add(s.exerciseName);
  return [...names].sort((a, b) => a.localeCompare(b));
}

// Retires every live routine whose name is not in `keepNames`, with its exercises. Soft deletes, so the
// tombstones reach every device on its next pull and the routines do not come back. Returns how many were retired.
export function retireRoutinesExcept(db: Db, keepNames: readonly string[]): number {
  // One transaction: a crash never leaves a routine retired with its exercises still live.
  return db.transaction(() => {
    const keep = new Set(keepNames);
    const live = db.select({ id: t.routines.id, name: t.routines.name }).from(t.routines).where(isNull(t.routines.deletedAt)).all();
    let retired = 0;
    for (const routine of live) {
      if (keep.has(routine.name)) continue;
      const exercises = db
        .select({ id: t.routineExercises.id })
        .from(t.routineExercises)
        .where(and(eq(t.routineExercises.routineId, routine.id), isNull(t.routineExercises.deletedAt)))
        .all();
      for (const ex of exercises) softDelete(db, 'routineExercise', ex.id);
      softDelete(db, 'routine', routine.id);
      retired++;
    }
    return retired;
  });
}
