import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as t from '../db/schema';
import { exerciseKey } from '../lib/exercise-names';
import { deleteRoutine, listRoutines, updateRoutine, type ExerciseInput } from './repo';

export const DAY_MERGE = 'routines-merge-day-2-3-2026-12';

// The merged Day 2: seven exercises, low volume. Left out on purpose: adductor and cable fly (already in Day 1) and
// pull-up negatives (the most taxing one, already in Casa 1).
const PLAN: readonly { name: string; targetSets: number; targetReps: string }[] = [
  { name: 'Band-assisted pull-ups', targetSets: 3, targetReps: '5-8' },
  { name: 'Chest press', targetSets: 3, targetReps: '10-14' },
  { name: 'Reverse-grip lat pulldown', targetSets: 2, targetReps: '10-14' },
  { name: 'Leg extension', targetSets: 2, targetReps: '12-18' },
  { name: 'Seated leg curl', targetSets: 2, targetReps: '12-16' },
  { name: 'Standing calf raise', targetSets: 2, targetReps: '12-18' },
  { name: 'Plank', targetSets: 2, targetReps: '30-45s' },
];

// Merges Day 2 and Day 3 into Day 2. An exercise found in either routine keeps its saved rest, weight, band, notes and
// type (Day 2 wins when both have it). Day 3 is soft-deleted and workout history is not touched. Does nothing unless
// both routines exist. Runs once per database, recorded in app_migrations. Returns false when it already ran.
export function runDayMerge(db: Db, now: number = Date.now()): boolean {
  return db.transaction(() => {
    const done = db.select().from(t.appMigrations).where(eq(t.appMigrations.name, DAY_MERGE)).get();
    if (done) return false;

    const live = listRoutines(db);
    const day2 = live.find((r) => r.name === 'Day 2');
    const day3 = live.find((r) => r.name === 'Day 3');
    if (day2 && day3) {
      const exercises: ExerciseInput[] = PLAN.map((line) => {
        const same = (e: { name: string }) => exerciseKey(e.name) === exerciseKey(line.name);
        const own = day2.exercises.find(same);
        const saved = own ?? day3.exercises.find(same);
        return {
          // A row from Day 3 is copied as a new row: an exercise id never moves between routines.
          id: own?.id,
          ...line,
          restSeconds: saved?.restSeconds,
          suggestedWeightKg: saved?.suggestedWeightKg,
          band: saved?.band,
          notes: saved?.notes,
          kind: saved?.kind,
        };
      });
      updateRoutine(db, day2.id, { exercises });
      deleteRoutine(db, day3.id);
    }
    db.insert(t.appMigrations).values({ name: DAY_MERGE, appliedAt: now }).run();
    return true;
  });
}
