// Records for a workout started from a routine (or an empty one). Pure: ids, the clock and the default name are
// injected, so the same input always gives the same records. The DB layer writes them in one transaction.

import { resolveKind, type ExerciseKind } from './exercise-kind';

export interface StartRoutineExercise {
  kind?: ExerciseKind | null;
  targetReps?: string | null;
  name: string;
  notes: string | null | undefined;
  targetSets: number | null | undefined;
  restSeconds?: number | null;
}

export interface StartRoutine {
  id: string;
  name: string;
  exercises: StartRoutineExercise[];
}

export interface StartRecord {
  entity: 'workout' | 'workoutExercise' | 'workoutSet';
  record: Record<string, unknown> & { id: string };
}

export interface StartInput {
  routine: StartRoutine | null;
  defaultName: string;
  workoutId: string;
  newId: () => string;
  now: number;
}

// The sets start empty: no previous values are copied, as before.
export function startWorkoutRecords(input: StartInput): StartRecord[] {
  const { routine, workoutId, newId, now } = input;
  const records: StartRecord[] = [
    {
      entity: 'workout',
      record: {
        id: workoutId,
        name: routine?.name ?? input.defaultName,
        routineId: routine?.id ?? null,
        status: 'active',
        startedAt: now,
        endedAt: null,
        elapsedMs: 0,
        bodyweightKg: null,
        notes: null,
        importKey: null,
        deletedAt: null,
        updatedAt: 0,
      },
    },
  ];
  routine?.exercises.forEach((exercise, position) => {
    const exerciseId = newId();
    records.push({
      entity: 'workoutExercise',
      record: {
        id: exerciseId,
        workoutId,
        name: exercise.name,
        position,
        notes: exercise.notes ?? null,
        // The routine's rest is copied onto the workout exercise, so the workout owns its rest from the start.
        restSeconds: exercise.restSeconds ?? null,
        // A type that only the target reveals ("30s") is fixed here: the history has no routine target to read.
        kind: exercise.kind ?? (resolveKind(null, exercise.name, exercise.targetReps) === 'time' ? 'time' : null),
        deletedAt: null,
        updatedAt: 0,
      },
    });
    const count = exercise.targetSets ?? 1;
    for (let setPosition = 0; setPosition < count; setPosition++) {
      records.push({
        entity: 'workoutSet',
        record: {
          id: newId(),
          workoutId,
          workoutExerciseId: exerciseId,
          position: setPosition,
          weightKg: null,
          reps: null,
          distanceM: null,
          durationSec: null,
          assistance: null,
          completed: false,
          notes: null,
          importKey: null,
          deletedAt: null,
          updatedAt: 0,
        },
      });
    }
  });
  return records;
}
