import { and, eq, gt, isNull } from 'drizzle-orm';
import type { ZodError } from 'zod';
import type { Db } from '../db/client';
import * as t from '../db/schema';
import {
  exerciseDetailSchema,
  routineExerciseSchema,
  routineSchema,
  workoutExerciseSchema,
  workoutSchema,
  workoutSetSchema,
  type EntityName,
  type ExerciseDetailRecord,
  type RoutineExerciseRecord,
  type RoutineRecord,
  type WorkoutExerciseRecord,
  type WorkoutRecord,
  type WorkoutSetRecord,
} from '../lib/schemas';

// Each entity has its own explicit table access: no dynamic table lookup, so no casts on the write path.
// Every write is validated by its schema, then applied only if it is not older than the stored row (LWW).

export type WriteStatus = 'applied' | 'ignored' | 'invalid';

export interface WriteResult {
  status: WriteStatus;
  id: string;
  error?: string;
}

// One result per operation, in order. The device checks this shape, so every result names its entity.
export interface OpResult extends WriteResult {
  entity: EntityName;
}

interface Parsed<T> {
  success: boolean;
  data?: T;
  error?: ZodError;
}

type Outcome = 'applied' | 'ignored';

// Last-write-wins for one row: a newer stored version wins, a tie goes to the incoming write.
function keepsIncoming(storedUpdatedAt: number | undefined, incomingUpdatedAt: number): boolean {
  return storedUpdatedAt === undefined || storedUpdatedAt <= incomingUpdatedAt;
}

function upsertRoutine(db: Db, r: RoutineRecord): Outcome {
  const stored = db.select({ updatedAt: t.routines.updatedAt }).from(t.routines).where(eq(t.routines.id, r.id)).get();
  if (!keepsIncoming(stored?.updatedAt, r.updatedAt)) return 'ignored';
  if (stored) db.update(t.routines).set(r).where(eq(t.routines.id, r.id)).run();
  else db.insert(t.routines).values(r).run();
  return 'applied';
}

function upsertRoutineExercise(db: Db, r: RoutineExerciseRecord): Outcome {
  const stored = db
    .select({ updatedAt: t.routineExercises.updatedAt })
    .from(t.routineExercises)
    .where(eq(t.routineExercises.id, r.id))
    .get();
  if (!keepsIncoming(stored?.updatedAt, r.updatedAt)) return 'ignored';
  if (stored) db.update(t.routineExercises).set(r).where(eq(t.routineExercises.id, r.id)).run();
  else db.insert(t.routineExercises).values(r).run();
  return 'applied';
}

function upsertWorkout(db: Db, r: WorkoutRecord): Outcome {
  const stored = db.select({ updatedAt: t.workouts.updatedAt }).from(t.workouts).where(eq(t.workouts.id, r.id)).get();
  if (!keepsIncoming(stored?.updatedAt, r.updatedAt)) return 'ignored';
  if (stored) db.update(t.workouts).set(r).where(eq(t.workouts.id, r.id)).run();
  else db.insert(t.workouts).values(r).run();
  return 'applied';
}

function upsertWorkoutExercise(db: Db, r: WorkoutExerciseRecord): Outcome {
  const stored = db
    .select({ updatedAt: t.workoutExercises.updatedAt })
    .from(t.workoutExercises)
    .where(eq(t.workoutExercises.id, r.id))
    .get();
  if (!keepsIncoming(stored?.updatedAt, r.updatedAt)) return 'ignored';
  if (stored) db.update(t.workoutExercises).set(r).where(eq(t.workoutExercises.id, r.id)).run();
  else db.insert(t.workoutExercises).values(r).run();
  return 'applied';
}

function upsertWorkoutSet(db: Db, r: WorkoutSetRecord): Outcome {
  const stored = db.select({ updatedAt: t.workoutSets.updatedAt }).from(t.workoutSets).where(eq(t.workoutSets.id, r.id)).get();
  if (!keepsIncoming(stored?.updatedAt, r.updatedAt)) return 'ignored';
  if (stored) db.update(t.workoutSets).set(r).where(eq(t.workoutSets.id, r.id)).run();
  else db.insert(t.workoutSets).values(r).run();
  return 'applied';
}

function upsertExerciseDetail(db: Db, r: ExerciseDetailRecord): Outcome {
  const stored = db.select({ updatedAt: t.exerciseDetails.updatedAt }).from(t.exerciseDetails).where(eq(t.exerciseDetails.id, r.id)).get();
  if (!keepsIncoming(stored?.updatedAt, r.updatedAt)) return 'ignored';
  if (stored) db.update(t.exerciseDetails).set(r).where(eq(t.exerciseDetails.id, r.id)).run();
  else db.insert(t.exerciseDetails).values(r).run();
  return 'applied';
}

function toResult<T extends { id: string }>(
  parsed: Parsed<T>,
  write: (record: T) => Outcome,
): WriteResult {
  if (!parsed.success || !parsed.data) {
    const error = parsed.error?.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') ?? 'invalid record';
    return { status: 'invalid', id: '', error };
  }
  return { status: write(parsed.data), id: parsed.data.id };
}

// Validates one record for its entity and writes it. Invalid input is reported, never thrown.
export function writeRecord(db: Db, entity: EntityName, input: unknown): WriteResult {
  switch (entity) {
    case 'routine':
      return toResult(routineSchema.safeParse(input), (r) => upsertRoutine(db, r));
    case 'routineExercise':
      return toResult(routineExerciseSchema.safeParse(input), (r) => upsertRoutineExercise(db, r));
    case 'workout':
      return toResult(workoutSchema.safeParse(input), (r) => upsertWorkout(db, r));
    case 'workoutExercise':
      return toResult(workoutExerciseSchema.safeParse(input), (r) => upsertWorkoutExercise(db, r));
    case 'workoutSet':
      return toResult(workoutSetSchema.safeParse(input), (r) => upsertWorkoutSet(db, r));
    case 'exerciseDetail':
      return toResult(exerciseDetailSchema.safeParse(input), (r) => upsertExerciseDetail(db, r));
    default:
      // An entity the server does not know is refused as one invalid record, never as a thrown error.
      return { status: 'invalid', id: '', error: 'unknown entity' };
  }
}

// Applies a batch from the device. Each record is independent: one invalid record does not stop the batch.
export function applyOps(db: Db, ops: Array<{ entity: EntityName; record: unknown }>): OpResult[] {
  const results: OpResult[] = [];
  db.transaction(() => {
    for (const op of ops) {
      const result = writeRecord(db, op.entity, op.record);
      if (result.status === 'invalid' && result.id === '') {
        const rawId = (op.record as { id?: unknown } | null)?.id;
        results.push({ ...result, entity: op.entity, id: typeof rawId === 'string' ? rawId : '' });
      } else {
        results.push({ ...result, entity: op.entity });
      }
    }
  });
  return results;
}

// Soft delete of one live row. Returns false when the row does not exist or is already deleted.
export function tombstone(db: Db, entity: EntityName, id: string, now: number): boolean {
  const changes = (() => {
    switch (entity) {
      case 'routine':
        return db.update(t.routines).set({ deletedAt: now, updatedAt: now }).where(and(eq(t.routines.id, id), isNull(t.routines.deletedAt))).run().changes;
      case 'routineExercise':
        return db.update(t.routineExercises).set({ deletedAt: now, updatedAt: now }).where(and(eq(t.routineExercises.id, id), isNull(t.routineExercises.deletedAt))).run().changes;
      case 'workout':
        return db.update(t.workouts).set({ deletedAt: now, updatedAt: now }).where(and(eq(t.workouts.id, id), isNull(t.workouts.deletedAt))).run().changes;
      case 'workoutExercise':
        return db.update(t.workoutExercises).set({ deletedAt: now, updatedAt: now }).where(and(eq(t.workoutExercises.id, id), isNull(t.workoutExercises.deletedAt))).run().changes;
      case 'exerciseDetail':
        return db.update(t.exerciseDetails).set({ deletedAt: now, updatedAt: now }).where(and(eq(t.exerciseDetails.id, id), isNull(t.exerciseDetails.deletedAt))).run().changes;
      case 'workoutSet':
        return db.update(t.workoutSets).set({ deletedAt: now, updatedAt: now }).where(and(eq(t.workoutSets.id, id), isNull(t.workoutSets.deletedAt))).run().changes;
    }
  })();
  return changes > 0;
}

// Every row changed after `since` (epoch ms), including soft-deleted rows, so devices converge.
export function pullSince(db: Db, since: number): Record<EntityName, unknown[]> {
  return {
    routine: db.select().from(t.routines).where(gt(t.routines.updatedAt, since)).all(),
    routineExercise: db.select().from(t.routineExercises).where(gt(t.routineExercises.updatedAt, since)).all(),
    workout: db.select().from(t.workouts).where(gt(t.workouts.updatedAt, since)).all(),
    workoutExercise: db.select().from(t.workoutExercises).where(gt(t.workoutExercises.updatedAt, since)).all(),
    exerciseDetail: db.select().from(t.exerciseDetails).where(gt(t.exerciseDetails.updatedAt, since)).all(),
    workoutSet: db.select().from(t.workoutSets).where(gt(t.workoutSets.updatedAt, since)).all(),
  };
}
