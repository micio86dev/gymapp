import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { routineExercises } from '../db/schema';
import { seedRoutines } from '../db/seed';
import { KEPT_ROUTINE_NAMES } from '../lib/seed-data';
import { createRoutine, listRoutines, retireRoutinesExcept } from './repo';
import { and, eq, isNull } from 'drizzle-orm';

const fresh = () => openDatabase(':memory:').db;

describe('retiring routines other than Day 1, Day 2 and Day 3', () => {
  it('leaves only the kept routines, soft-deletes the rest with their exercises, and is idempotent', () => {
    const db = fresh();
    seedRoutines(db);
    createRoutine(db, { name: 'Full body 1 trazioni', exercises: [{ name: 'Pull-ups', targetSets: 3, targetReps: '1' }] });
    expect(db.select().from(routineExercises).where(and(isNull(routineExercises.deletedAt), eq(routineExercises.name, 'Pull-ups'))).all()).toHaveLength(2);
    expect(listRoutines(db).map((r) => r.name).sort()).toEqual(['Day 1', 'Day 2', 'Day 3', 'Full body 1 trazioni']);

    expect(retireRoutinesExcept(db, KEPT_ROUTINE_NAMES)).toBe(1);

    expect(listRoutines(db).map((r) => r.name).sort()).toEqual(['Day 1', 'Day 2', 'Day 3']);
    // The retired routine's exercises are tombstoned too, so no live exercise points at a dead routine.
    // Before retiring there were two live "Pull-ups" (Day 1 and the old routine); afterwards only Day 1's remains.
    const livePullUps = db
      .select()
      .from(routineExercises)
      .where(and(isNull(routineExercises.deletedAt), eq(routineExercises.name, 'Pull-ups')))
      .all();
    expect(livePullUps).toHaveLength(1);
    expect(retireRoutinesExcept(db, KEPT_ROUTINE_NAMES)).toBe(0);
  });

  it('seeds exactly the Day 1, Day 2 and Day 3 routines with their exercises', () => {
    const db = fresh();
    expect(seedRoutines(db)).toBe(3);
    const routines = listRoutines(db);
    expect(routines.map((r) => r.name)).toEqual(expect.arrayContaining(['Day 1', 'Day 2', 'Day 3']));
    const byName = Object.fromEntries(routines.map((r) => [r.name, r.exercises.map((e) => e.name)]));
    expect(byName['Day 1']).toContain('Band-assisted pull-ups');
    expect(byName['Day 1']).toHaveLength(8);
    expect(byName['Day 2']).toHaveLength(5);
    expect(byName['Day 3']).toHaveLength(6);
    // No squat, leg press or rowing (including T-bar) in any day: back pain and knee cartilage constraints.
    const all = Object.values(byName).flat().join(' ').toLowerCase();
    for (const banned of ['squat', 'leg press', 'row', 't-bar']) expect(all).not.toContain(banned);
  });
});

describe('routine exercise ids', () => {
  it('a routine cannot take over an exercise that belongs to another routine', () => {
    const db = fresh();
    const a = createRoutine(db, { name: 'A', exercises: [{ name: 'Pull-ups', targetSets: 3, targetReps: '1' }] });
    const exerciseId = a.exercises[0].id;
    expect(() => createRoutine(db, { name: 'B', exercises: [{ id: exerciseId, name: 'Stolen' }] })).toThrow();
    // A still owns its exercise, unchanged.
    expect(listRoutines(db).find((r) => r.name === 'A')!.exercises).toEqual([expect.objectContaining({ id: exerciseId, name: 'Pull-ups' })]);
  });
});

describe('routine exercise planning fields', () => {
  it('rest, suggested weight, band and notes survive a save and a read', () => {
    const db = fresh();
    createRoutine(db, {
      name: 'Plan',
      exercises: [{ name: 'Band-assisted pull-ups', targetSets: 4, targetReps: '5-8', restSeconds: 120, suggestedWeightKg: 0, band: 'green', notes: 'slow' }],
    });
    const [ex] = listRoutines(db)[0].exercises;
    expect(ex).toMatchObject({ restSeconds: 120, suggestedWeightKg: 0, band: 'green', notes: 'slow' });
  });
});
