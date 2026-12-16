// Seeds how-to content for the shipped exercises. Runs at server start. Idempotent: a row is inserted only when its
// id was never stored, so edits made in the app are kept and a deleted row stays deleted.
import type { Db } from './client';
import { exerciseDetails } from './schema';
import { EXERCISE_DETAIL_SEEDS } from '../lib/exercise-details-seed-data';
import { exerciseDetailSchema } from '../lib/schemas';

export function seedExerciseDetails(db: Db, now: number = Date.now()): number {
  return db.transaction(() => {
    let created = 0;
    for (const seed of EXERCISE_DETAIL_SEEDS) {
      const row = exerciseDetailSchema.parse({ ...seed, gifUrl: null, updatedAt: now, deletedAt: null });
      created += db.insert(exerciseDetails).values(row).onConflictDoNothing().run().changes;
    }
    return created;
  });
}
