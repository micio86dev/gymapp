// Decides what a Gym Day import writes, in order, without touching the database. Pure: no DOM, database or network.
// The device store stores the writes one by one; ids are injected so the plan is deterministic.
import type { ImportPlan } from './csv';

export interface ExistingImportExercise {
  id: string;
  name: string;
  // The next free position among the live sets of this exercise (max position + 1, or 0).
  nextSetPosition: number;
}

export interface ExistingImportWorkout {
  id: string;
  importKey: string | null;
  exercises: ExistingImportExercise[];
}

export interface ImportWrite {
  entity: 'workout' | 'workoutExercise' | 'workoutSet';
  record: Record<string, unknown> & { id: string };
}

export interface ImportWritePlan {
  writes: ImportWrite[];
  workoutsCreated: number;
  setsAdded: number;
  setsSkipped: number;
}

export interface PlanImportInput {
  plan: ImportPlan;
  // Live workouts already on the device (matched by importKey).
  existing: readonly ExistingImportWorkout[];
  // Set keys already stored: reported, never inserted again.
  knownSetKeys: ReadonlySet<string>;
  // Keys of workouts the user deleted: an import never brings them back.
  deletedKeys: ReadonlySet<string>;
  newId: () => string;
}

// The plan's own view of one workout while it is planned: stored workouts and workouts created earlier in this plan.
interface WorkingWorkout {
  id: string;
  exercises: { id: string; name: string; nextSetPosition: number }[];
}

export function planImportWrites(input: PlanImportInput): ImportWritePlan {
  const { plan, newId } = input;
  const knownSetKeys = new Set(input.knownSetKeys);
  const byKey = new Map<string, WorkingWorkout>();
  for (const w of input.existing) {
    if (w.importKey) byKey.set(w.importKey, { id: w.id, exercises: w.exercises.map((e) => ({ ...e })) });
  }
  const writes: ImportWrite[] = [];
  let workoutsCreated = 0;
  let setsAdded = 0;
  let setsSkipped = 0;

  for (const draft of plan.workouts) {
    let workout = byKey.get(draft.importKey);
    if (!workout && input.deletedKeys.has(draft.importKey)) {
      setsSkipped += draft.sets.length;
      continue;
    }
    if (!workout) {
      workout = { id: newId(), exercises: [] };
      // Registered at once, so a second draft with the same key in this plan joins this workout instead of duplicating it.
      byKey.set(draft.importKey, workout);
      writes.push({
        entity: 'workout',
        record: {
          id: workout.id,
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
        },
      });
      workoutsCreated++;
    }
    const target = workout;

    for (const set of draft.sets) {
      if (knownSetKeys.has(set.importKey)) {
        setsSkipped++;
        continue;
      }
      knownSetKeys.add(set.importKey);
      let exercise = target.exercises.find((e) => e.name === set.exerciseName);
      if (!exercise) {
        exercise = { id: newId(), name: set.exerciseName, nextSetPosition: 0 };
        target.exercises.push(exercise);
        writes.push({
          entity: 'workoutExercise',
          record: {
            id: exercise.id,
            workoutId: target.id,
            name: set.exerciseName,
            position: target.exercises.length - 1,
            notes: null,
            restSeconds: null,
            deletedAt: null,
            updatedAt: 0,
          },
        });
      }
      const position = exercise.nextSetPosition;
      exercise.nextSetPosition = position + 1;
      writes.push({
        entity: 'workoutSet',
        record: {
          id: newId(),
          workoutId: target.id,
          workoutExerciseId: exercise.id,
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
        },
      });
      setsAdded++;
    }
  }
  return { writes, workoutsCreated, setsAdded, setsSkipped };
}
