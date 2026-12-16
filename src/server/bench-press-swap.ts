import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as t from '../db/schema';
import { exerciseKey } from '../lib/exercise-names';
import { listRoutines } from './repo';
import { writeRecord } from './sync';

export const BENCH_PRESS_SWAP = 'routines-bench-press-to-chest-press-2026-12';

const FROM = exerciseKey('Dumbbell bench press');
const TO = 'Chest press';

// Replaces the dumbbell bench press with the bench chest press machine in saved routines. Workout history is not
// touched, and neither are the suggested weight or notes the user saved: a note is added only where there is none.
// Runs once per database, recorded in app_migrations. Returns false when it already ran.
export function runBenchPressSwap(db: Db, now: number = Date.now()): boolean {
  return db.transaction(() => {
    const done = db.select().from(t.appMigrations).where(eq(t.appMigrations.name, BENCH_PRESS_SWAP)).get();
    if (done) return false;

    for (const routine of listRoutines(db)) {
      const keys = routine.exercises.map((e) => exerciseKey(e.name));
      if (!keys.includes(FROM) || keys.includes(exerciseKey(TO))) continue;
      // Only the replaced row is written: re-saving its siblings would make their pending offline edits lose.
      for (const e of routine.exercises.filter((x) => exerciseKey(x.name) === FROM)) {
        const result = writeRecord(db, 'routineExercise', {
          ...e,
          name: TO,
          notes: e.notes?.trim() ? e.notes : 'Su panca, al macchinario.',
          kind: null,
          updatedAt: now,
        });
        if (result.status === 'invalid') throw new Error(result.error ?? 'invalid routine exercise');
      }
    }
    db.insert(t.appMigrations).values({ name: BENCH_PRESS_SWAP, appliedAt: now }).run();
    return true;
  });
}
