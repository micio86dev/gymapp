// Seeds the two routines from the v1 spec. Runs at server start and from `npm run seed`.
// Idempotent and respectful of deletions: a seed routine is created only if its ID was never
// stored, so a routine the user deleted is not brought back.
import { eq } from 'drizzle-orm';
import type { Db } from './client';
import { routines } from './schema';
import { createRoutine } from '../server/repo';
import { SEED_ROUTINES } from '../lib/seed-data';

export function seedRoutines(db: Db): number {
  let created = 0;
  for (const seed of SEED_ROUTINES) {
    const stored = db.select({ id: routines.id }).from(routines).where(eq(routines.id, seed.id)).get();
    if (stored) continue;
    createRoutine(db, { id: seed.id, name: seed.name, exercises: seed.exercises });
    created++;
  }
  return created;
}
