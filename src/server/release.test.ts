import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDatabase } from '../db/client';
import { appMigrations, routineExercises, routines } from '../db/schema';
import { seedRoutines } from '../db/seed';
import { createRoutine, listRoutines } from './repo';
import { ROUTINE_RELEASE, runRoutineRelease } from './release';

const fresh = () => openDatabase(':memory:').db;
const liveNames = (db: ReturnType<typeof fresh>) => listRoutines(db).map((r) => r.name).sort();

describe('the one-time routine release', () => {
  it('on a production-like database, keeps Day 1-3 with the release plans and retires the rest', () => {
    const db = fresh();
    // What production has: the app-created Day routines with old exercises, plus the other routines.
    createRoutine(db, { name: 'Day 1', exercises: [{ name: 'Old exercise', targetSets: 2, targetReps: '8' }] });
    createRoutine(db, { name: 'Day 2', exercises: [] });
    createRoutine(db, { name: 'Day3', exercises: [] });
    createRoutine(db, { name: 'Full body 1 trazioni', exercises: [{ name: 'Pull-ups', targetSets: 3, targetReps: '1' }] });

    seedRoutines(db);
    expect(runRoutineRelease(db)).toBe(true);

    expect(liveNames(db)).toEqual(['Day 1', 'Day 2', 'Day 3']);
    const day1 = listRoutines(db).find((r) => r.name === 'Day 1')!;
    expect(day1.exercises.map((e) => e.name)).toContain('Band-assisted pull-ups');
    expect(day1.exercises.map((e) => e.name)).not.toContain('Old exercise');
    expect(day1.exercises).toHaveLength(8);
    // Old exercise rows are soft-deleted, not removed.
    expect(db.select().from(routineExercises).where(eq(routineExercises.name, 'Old exercise')).all()[0].deletedAt).not.toBeNull();
  });

  it('runs once: a second start changes nothing, and a routine created later survives it', () => {
    const db = fresh();
    seedRoutines(db);
    runRoutineRelease(db);
    createRoutine(db, { name: 'My new routine', exercises: [] });
    expect(runRoutineRelease(db)).toBe(false);
    expect(liveNames(db)).toEqual(['Day 1', 'Day 2', 'My new routine', 'Day 3'].sort());
    expect(db.select().from(appMigrations).where(eq(appMigrations.name, ROUTINE_RELEASE)).all()).toHaveLength(1);
  });

  it('the seed never adds a second routine with a name that already exists', () => {
    const db = fresh();
    createRoutine(db, { name: 'Day 1', exercises: [] });
    seedRoutines(db);
    expect(listRoutines(db).filter((r) => r.name === 'Day 1')).toHaveLength(1);
    expect(db.select().from(routines).all().filter((r) => r.name === 'Day 1')).toHaveLength(1);
  });
});
