import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDatabase } from '../db/client';
import { appMigrations, routineExercises } from '../db/schema';
import { seedRoutines } from '../db/seed';
import { createRoutine, listRoutines } from './repo';
import { runRoutineRelease } from './release';
import { CASA_MIGRATION, runCasaRoutines } from './casa';

const fresh = () => openDatabase(':memory:').db;

describe('the Casa routines', () => {
  it('creates Casa 1 and Casa 2 with the exact exercises, sets, reps, rests and notes', () => {
    const db = fresh();
    runCasaRoutines(db);

    const casa1 = listRoutines(db).find((r) => r.name === 'Casa 1')!;
    expect(casa1.exercises.map((e) => [e.name, e.targetSets, e.targetReps, e.restSeconds, e.notes])).toEqual([
      ['Scapular pull-ups', 2, '5-5', 120, 'Iron Gym, spalle giu e indietro, braccia tese.'],
      ['Pull-ups', 5, '1-1', 150, 'Iron Gym, singole pulite senza slancio. Fermati se tecnica si rompe.'],
      ['Pull-up negatives', 2, '2-2', 150, 'Discesa 5 secondi. Se hai elastico sicuro, sostituisci con 3x5-8 assistite.'],
      ['Dead hang', 2, '20-40', 120, 'Secondi, presa salda, spalle attive.'],
      ['Push-ups', 2, '8-20', 120, 'Fermati con 2 ripetizioni in riserva.'],
    ]);

    const casa2 = listRoutines(db).find((r) => r.name === 'Casa 2')!;
    expect(casa2.exercises.map((e) => [e.name, e.targetSets, e.targetReps, e.restSeconds, e.notes])).toEqual([
      ['Pull-ups', 4, '1-1', 180, 'Iron Gym, singole facili e pulite, volume leggero.'],
      ['Feet-assisted pull-ups', 3, '5-8', 120, 'Piedi a terra, gambe solo quanto serve.'],
      ['Push-ups', 2, '8-20', 120, 'Fermati con 2 ripetizioni in riserva.'],
      ['Glute bridge', 2, '12-18', 120, 'Stop se fastidio alla schiena.'],
      ['Dead hang', 2, '20-40', 120, 'Secondi, presa salda, spalle attive.'],
    ]);
  });

  it('leaves weight and band blank in the templates', () => {
    const db = fresh();
    runCasaRoutines(db);
    const casa = listRoutines(db).filter((r) => r.name.startsWith('Casa'));
    for (const routine of casa) {
      for (const e of routine.exercises) {
        expect(e.suggestedWeightKg ?? null).toBeNull();
        expect(e.band ?? null).toBeNull();
      }
    }
  });

  it('is idempotent: a second run, or a run after a redeploy, never duplicates them', () => {
    const db = fresh();
    expect(runCasaRoutines(db)).toBe(true);
    expect(runCasaRoutines(db)).toBe(false);
    const names = listRoutines(db).map((r) => r.name);
    expect(names.filter((n) => n === 'Casa 1')).toHaveLength(1);
    expect(names.filter((n) => n === 'Casa 2')).toHaveLength(1);
    expect(db.select().from(appMigrations).where(eq(appMigrations.name, CASA_MIGRATION)).all()).toHaveLength(1);
  });

  it('does not duplicate Casa when the migration record is missing but the routine exists', () => {
    const db = fresh();
    createRoutine(db, { name: 'Casa 1', exercises: [] });
    runCasaRoutines(db);
    expect(listRoutines(db).filter((r) => r.name === 'Casa 1')).toHaveLength(1);
    expect(listRoutines(db).filter((r) => r.name === 'Casa 2')).toHaveLength(1);
  });

  it('leaves Day 1, Day 2 and Day 3 exactly as the release saved them', () => {
    const db = fresh();
    seedRoutines(db);
    runRoutineRelease(db);
    const before = listRoutines(db).map((r) => [r.name, r.exercises.map((e) => e.name + ':' + e.targetSets)]);
    runCasaRoutines(db);
    const after = listRoutines(db)
      .filter((r) => !r.name.startsWith('Casa'))
      .map((r) => [r.name, r.exercises.map((e) => e.name + ':' + e.targetSets)]);
    expect(after).toEqual(before);
    expect(db.select().from(routineExercises).all().length).toBeGreaterThan(0);
  });
});
