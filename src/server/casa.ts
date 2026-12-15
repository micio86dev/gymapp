import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as t from '../db/schema';
import { createRoutine, listRoutines, type ExerciseInput } from './repo';

export const CASA_MIGRATION = 'routines-casa-2026-12';

const ex = (name: string, targetSets: number, targetReps: string, restSeconds: number, notes: string): ExerciseInput => ({
  name,
  targetSets,
  targetReps,
  restSeconds,
  notes,
  suggestedWeightKg: null,
  band: null,
});

// Home routines from the 2026-12 audit. Weight and band stay blank in the templates.
export const CASA_ROUTINES: readonly { name: string; exercises: ExerciseInput[] }[] = [
  {
    name: 'Casa 1',
    exercises: [
      ex('Scapular pull-ups', 2, '5-5', 120, 'Iron Gym, spalle giu e indietro, braccia tese.'),
      ex('Pull-ups', 5, '1-1', 150, 'Iron Gym, singole pulite senza slancio. Fermati se tecnica si rompe.'),
      ex('Pull-up negatives', 2, '2-2', 150, 'Discesa 5 secondi. Se hai elastico sicuro, sostituisci con 3x5-8 assistite.'),
      ex('Dead hang', 2, '20-40', 120, 'Secondi, presa salda, spalle attive.'),
      ex('Push-ups', 2, '8-20', 120, 'Fermati con 2 ripetizioni in riserva.'),
    ],
  },
  {
    name: 'Casa 2',
    exercises: [
      ex('Pull-ups', 4, '1-1', 180, 'Iron Gym, singole facili e pulite, volume leggero.'),
      ex('Feet-assisted pull-ups', 3, '5-8', 120, 'Piedi a terra, gambe solo quanto serve.'),
      ex('Push-ups', 2, '8-20', 120, 'Fermati con 2 ripetizioni in riserva.'),
      ex('Glute bridge', 2, '12-18', 120, 'Stop se fastidio alla schiena.'),
      ex('Dead hang', 2, '20-40', 120, 'Secondi, presa salda, spalle attive.'),
    ],
  },
];

// Creates each Casa routine once. A routine that already exists by name is left alone (never duplicated, never
// edited). Runs once per database, recorded in app_migrations. Returns false when it already ran.
export function runCasaRoutines(db: Db, now: number = Date.now()): boolean {
  return db.transaction(() => {
    const done = db.select().from(t.appMigrations).where(eq(t.appMigrations.name, CASA_MIGRATION)).get();
    if (done) return false;

    const existingNames = new Set(listRoutines(db).map((r) => r.name));
    for (const routine of CASA_ROUTINES) {
      if (!existingNames.has(routine.name)) {
        createRoutine(db, { name: routine.name, exercises: routine.exercises });
      }
    }
    db.insert(t.appMigrations).values({ name: CASA_MIGRATION, appliedAt: now }).run();
    return true;
  });
}
