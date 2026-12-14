// Server-side Gym Day import: writes history into the SQLite database and derives one routine
// per workout name. Idempotent: the same file imported twice creates nothing new.

import type { Db } from '../db/client';
import { workoutSets } from '../db/schema';
import { planGymDayImport, type ImportPlan, type ImportReport } from '../lib/csv';
import type { SetInput } from './repo';
import { addExercise, addSet, createRoutine, createWorkout, getWorkout, listRoutines, listWorkouts } from './repo';

export interface ServerImportResult {
  report: ImportReport;
  workoutsCreated: number;
  setsAdded: number;
  routinesCreated: string[];
}

// Every key ever imported counts, including rows the user later deleted: a deleted row is not re-added.
function storedSetKeys(db: Db): Set<string> {
  const rows = db.select({ importKey: workoutSets.importKey }).from(workoutSets).all();
  return new Set(rows.map((r) => r.importKey).filter((k): k is string => Boolean(k)));
}

// One routine per workout name. Exercises follow the order of the most recent session with
// that name; targetSets is the number of sets logged for that exercise in that session.
export function deriveRoutines(db: Db, plan: ImportPlan): string[] {
  const latest = new Map<string, (typeof plan.workouts)[number]>();
  for (const draft of plan.workouts) {
    const current = latest.get(draft.name);
    if (!current || draft.startedAt > current.startedAt) latest.set(draft.name, draft);
  }

  const existing = new Set(listRoutines(db).map((r) => r.name));
  const created: string[] = [];
  for (const [name, draft] of latest) {
    if (existing.has(name)) continue;
    const counts = new Map<string, number>();
    for (const set of draft.sets) counts.set(set.exerciseName, (counts.get(set.exerciseName) ?? 0) + 1);
    const exercises = [...counts.entries()].map(([exerciseName, sets]) => ({
      name: exerciseName,
      targetSets: sets,
      targetReps: null,
      notes: null,
    }));
    createRoutine(db, { name, exercises });
    created.push(name);
  }
  return created;
}

export function importGymDayCsvToServer(db: Db, text: string): ServerImportResult {
  const plan = planGymDayImport(text, storedSetKeys(db));
  let workoutsCreated = 0;
  let setsAdded = 0;

  db.transaction(() => {
    const byKey = new Map(listWorkouts(db).filter((w) => w.importKey).map((w) => [w.importKey as string, w]));

    for (const draft of plan.workouts) {
      const existing = byKey.get(draft.importKey);
      if (!existing) {
        // New session: group its sets by exercise in file order.
        const groups = new Map<string, SetInput[]>();
        for (const set of draft.sets) {
          const list = groups.get(set.exerciseName) ?? [];
          list.push({
            weightKg: set.weightKg,
            reps: set.reps,
            distanceM: set.distanceM,
            durationSec: set.durationSec,
            completed: set.completed ?? true,
            notes: set.notes,
            importKey: set.importKey,
          });
          groups.set(set.exerciseName, list);
        }
        createWorkout(db, {
          name: draft.name,
          startedAt: draft.startedAt,
          endedAt: draft.startedAt,
          status: 'finished',
          importKey: draft.importKey,
          exercises: [...groups.entries()].map(([name, sets]) => ({ name, sets })),
        });
        workoutsCreated++;
        setsAdded += draft.sets.length;
        continue;
      }

      // Session already imported but with new rows: append them to the stored session.
      for (const set of draft.sets) {
        const current = getWorkout(db, existing.id);
        let exercise = current.exercises.find((e) => e.name === set.exerciseName);
        if (!exercise) {
          const withEx = addExercise(db, existing.id, { name: set.exerciseName });
          exercise = withEx.exercises.find((e) => e.name === set.exerciseName)!;
        }
        addSet(db, existing.id, exercise.id, {
          weightKg: set.weightKg,
          reps: set.reps,
          distanceM: set.distanceM,
          durationSec: set.durationSec,
          completed: set.completed ?? true,
          notes: set.notes,
          importKey: set.importKey,
        });
        setsAdded++;
      }
    }
  });

  const routinesCreated = deriveRoutines(db, plan);
  return { report: plan.report, workoutsCreated, setsAdded, routinesCreated };
}
