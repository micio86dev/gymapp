import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as t from '../db/schema';
import { exerciseKey } from '../lib/exercise-names';
import { listRoutines, updateRoutine } from './repo';

export const BENCH_PRESS_SWAP = 'routines-bench-press-to-chest-press-2026-12';

const FROM = exerciseKey('Dumbbell bench press');
const TO = 'Chest press';

// Replaces the dumbbell bench press with the bench chest press machine in saved routines. Workout history is not
// touched. The suggested weight is cleared: a dumbbell load does not carry over to the machine.
// Runs once per database, recorded in app_migrations. Returns false when it already ran.
export function runBenchPressSwap(db: Db, now: number = Date.now()): boolean {
  return db.transaction(() => {
    const done = db.select().from(t.appMigrations).where(eq(t.appMigrations.name, BENCH_PRESS_SWAP)).get();
    if (done) return false;

    for (const routine of listRoutines(db)) {
      const keys = routine.exercises.map((e) => exerciseKey(e.name));
      if (!keys.includes(FROM) || keys.includes(exerciseKey(TO))) continue;
      updateRoutine(db, routine.id, {
        exercises: routine.exercises.map((e) =>
          exerciseKey(e.name) === FROM
            ? { ...e, name: TO, suggestedWeightKg: null, notes: 'Su panca, al macchinario.', kind: null }
            : e,
        ),
      });
    }
    db.insert(t.appMigrations).values({ name: BENCH_PRESS_SWAP, appliedAt: now }).run();
    return true;
  });
}
