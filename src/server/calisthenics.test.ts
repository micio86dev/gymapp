import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDatabase } from '../db/client';
import { appMigrations } from '../db/schema';
import { createRoutine, listRoutines } from './repo';
import { CALISTHENICS_MIGRATION, runCalisthenicsRoutine } from './calisthenics';

const fresh = () => openDatabase(':memory:').db;

describe('the Calisthenics routine', () => {
  it('creates Calisthenics with the planned exercises, sets, reps and rests', () => {
    const db = fresh();
    runCalisthenicsRoutine(db);

    const routine = listRoutines(db).find((r) => r.name === 'Calisthenics')!;
    expect(routine.exercises.map((e) => [e.name, e.targetSets, e.targetReps, e.restSeconds])).toEqual([
      ['Planche lean', 4, '10-20s', 120],
      ['Pseudo planche push-ups', 3, '6-10', 120],
      ['Pike push-ups', 3, '8-12', 90],
      ['Pull-ups', 4, '3-5', 150],
      ['L-sit', 3, '10-20s', 90],
    ]);
  });

  it('leaves weight and band blank', () => {
    const db = fresh();
    runCalisthenicsRoutine(db);
    const routine = listRoutines(db).find((r) => r.name === 'Calisthenics')!;
    for (const e of routine.exercises) {
      expect(e.suggestedWeightKg).toBeNull();
      expect(e.band).toBeNull();
    }
  });

  it('runs once per database and never duplicates an existing Calisthenics routine', () => {
    const db = fresh();
    expect(runCalisthenicsRoutine(db)).toBe(true);
    expect(runCalisthenicsRoutine(db)).toBe(false);
    expect(listRoutines(db).filter((r) => r.name === 'Calisthenics')).toHaveLength(1);
    expect(db.select().from(appMigrations).where(eq(appMigrations.name, CALISTHENICS_MIGRATION)).all()).toHaveLength(1);
  });

  it('leaves an existing routine with the same name alone', () => {
    const db = fresh();
    createRoutine(db, { name: 'Calisthenics', exercises: [{ name: 'Plank', targetSets: 1, targetReps: '30s', notes: null }] });
    runCalisthenicsRoutine(db);
    const routine = listRoutines(db).find((r) => r.name === 'Calisthenics')!;
    expect(routine.exercises.map((e) => e.name)).toEqual(['Plank']);
  });
});
