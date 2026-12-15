import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as t from '../db/schema';
import { KEPT_ROUTINE_NAMES, SEED_ROUTINES } from '../lib/seed-data';
import { sameExercisePlan } from '../lib/routine-release';
import { createRoutine, listRoutines, retireRoutinesExcept, updateRoutine, type ExerciseInput } from './repo';

export const ROUTINE_RELEASE = 'routines-2026-12-release';

// The release's one-time routine change: keep Day 1, Day 2 and Day 3 with the release's exercise plans, and retire
// every other routine. It runs once per database, recorded in app_migrations, so routines created later are never
// retired by a restart. Returns false when it already ran.
export function runRoutineRelease(db: Db, now: number = Date.now()): boolean {
  return db.transaction(() => {
    const done = db.select().from(t.appMigrations).where(eq(t.appMigrations.name, ROUTINE_RELEASE)).get();
    if (done) return false;

    retireRoutinesExcept(db, KEPT_ROUTINE_NAMES);
    for (const seed of SEED_ROUTINES) {
      const plan: ExerciseInput[] = seed.exercises.map((e) => ({
        name: e.name,
        targetSets: e.targetSets,
        targetReps: e.targetReps,
        notes: e.notes ?? null,
      }));
      const existing = listRoutines(db).find((r) => r.name === seed.name);
      if (!existing) {
        createRoutine(db, { name: seed.name, exercises: plan });
      } else if (!sameExercisePlan(existing.exercises, plan)) {
        // Ids are left out, so the plan is written as new exercises and the old rows are retired.
        updateRoutine(db, existing.id, { exercises: plan });
      }
    }
    db.insert(t.appMigrations).values({ name: ROUTINE_RELEASE, appliedAt: now }).run();
    return true;
  });
}
