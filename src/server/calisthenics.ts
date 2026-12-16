import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as t from '../db/schema';
import { createRoutine, listRoutines, type ExerciseInput } from './repo';

export const CALISTHENICS_MIGRATION = 'routines-calisthenics-2026-12';

const ex = (name: string, targetSets: number, targetReps: string, restSeconds: number, notes: string): ExerciseInput => ({
  name,
  targetSets,
  targetReps,
  restSeconds,
  notes,
  suggestedWeightKg: null,
  band: null,
});

// Calisthenics routine: strength for the goals of a planche (lean now, tuck planche next). Weight and band stay blank.
export const CALISTHENICS_ROUTINE = {
  name: 'Calisthenics',
  exercises: [
    ex('Planche lean', 4, '10-20s', 120, 'Mani sotto le spalle, spalle davanti alle mani, gomiti bloccati. Stop se dolore a polsi o spalle.'),
    ex('Pseudo planche push-ups', 3, '6-10', 120, 'Mani in basso verso i fianchi, dita verso i piedi, spalle in avanti. Scendi lento.'),
    ex('Pike push-ups', 3, '8-12', 90, 'Fianchi alti, testa tra le braccia. Fermati con 2 ripetizioni in riserva.'),
    ex('Pull-ups', 4, '3-5', 150, 'Singole pulite, senza slancio. Fermati se la tecnica si rompe.'),
    ex('L-sit', 3, '10-20s', 90, 'Gambe tese o tuck, spalle giù. Stop se fastidio alla schiena.'),
  ],
} as const;

// Creates the Calisthenics routine once per database. A routine that already exists by name is left alone.
// Runs once, recorded in app_migrations. Returns false when it already ran.
export function runCalisthenicsRoutine(db: Db, now: number = Date.now()): boolean {
  return db.transaction(() => {
    const done = db.select().from(t.appMigrations).where(eq(t.appMigrations.name, CALISTHENICS_MIGRATION)).get();
    if (done) return false;

    const exists = listRoutines(db).some((r) => r.name === CALISTHENICS_ROUTINE.name);
    if (!exists) {
      createRoutine(db, { name: CALISTHENICS_ROUTINE.name, exercises: [...CALISTHENICS_ROUTINE.exercises] });
    }
    db.insert(t.appMigrations).values({ name: CALISTHENICS_MIGRATION, appliedAt: now }).run();
    return true;
  });
}
