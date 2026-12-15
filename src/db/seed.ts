// Seeds the Day 1, Day 2 and Day 3 routines. Runs at server start and from `npm run seed`.
// Idempotent: a seed routine is created only when its ID was never stored AND no live routine has its name,
// so a database that already has "Day 1" (created in the app) never gets a second one.
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from './client';
import { routines } from './schema';
import { createRoutine } from '../server/repo';
import { SEED_ROUTINES } from '../lib/seed-data';

export function seedRoutines(db: Db): number {
  let created = 0;
  for (const seed of SEED_ROUTINES) {
    const stored = db.select({ id: routines.id }).from(routines).where(eq(routines.id, seed.id)).get();
    if (stored) continue;
    const sameName = db
      .select({ id: routines.id })
      .from(routines)
      .where(and(eq(routines.name, seed.name), isNull(routines.deletedAt)))
      .get();
    if (sameName) continue;
    createRoutine(db, { id: seed.id, name: seed.name, exercises: seed.exercises });
    created++;
  }
  return created;
}
