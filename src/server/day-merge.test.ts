import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { seedRoutines } from '../db/seed';
import { runBenchPressSwap } from './bench-press-swap';
import { runDayMerge } from './day-merge';
import { createRoutine, createWorkout, deleteRoutine, getWorkout, listRoutines, listWorkouts } from './repo';

function fresh() {
  const { db } = openDatabase(':memory:');
  seedRoutines(db);
  runBenchPressSwap(db);
  return db;
}

describe('runDayMerge', () => {
  it('leaves one Day 2 with the seven chosen exercises and retires Day 3', () => {
    const db = fresh();
    const day2Id = listRoutines(db).find((r) => r.name === 'Day 2')!.id;
    expect(runDayMerge(db)).toBe(true);
    const live = listRoutines(db);
    expect(live.map((r) => r.name)).toEqual(['Day 1', 'Day 2']);
    const day2 = live[1];
    expect(day2.id).toBe(day2Id);
    expect(day2.exercises.map((e) => [e.name, e.targetSets, e.targetReps])).toEqual([
      ['Band-assisted pull-ups', 3, '5-8'],
      ['Chest press', 3, '10-14'],
      ['Reverse-grip lat pulldown', 2, '10-14'],
      ['Leg extension', 2, '12-18'],
      ['Seated leg curl', 2, '12-16'],
      ['Standing calf raise', 2, '12-18'],
      ['Plank', 2, '30-45s'],
    ]);
  });

  it('carries over the weight, band, rest and notes saved on either routine', () => {
    const { db } = openDatabase(':memory:');
    createRoutine(db, { name: 'Day 2', exercises: [{ name: 'Seated leg curl', suggestedWeightKg: 35, restSeconds: 90 }] });
    createRoutine(db, { name: 'Day 3', exercises: [{ name: 'Chest press', suggestedWeightKg: 40, notes: 'Sedile alto' }, { name: 'Band-assisted pull-ups', band: 'green' }] });
    runDayMerge(db);
    const byName = Object.fromEntries(listRoutines(db)[0].exercises.map((e) => [e.name, e]));
    expect(byName['Seated leg curl']).toMatchObject({ suggestedWeightKg: 35, restSeconds: 90 });
    expect(byName['Chest press']).toMatchObject({ suggestedWeightKg: 40, notes: 'Sedile alto' });
    expect(byName['Band-assisted pull-ups']).toMatchObject({ band: 'green' });
  });

  it('leaves workout history untouched', () => {
    const db = fresh();
    const day3 = listRoutines(db).find((r) => r.name === 'Day 3')!;
    const workout = createWorkout(db, { name: 'Day 3', routineId: day3.id, exercises: [{ name: 'Cable fly', sets: [{ reps: 12 }] }] });
    runDayMerge(db);
    expect(listWorkouts(db)).toEqual([getWorkout(db, workout.id)]);
    expect(getWorkout(db, workout.id)).toEqual(workout);
  });

  it.each(['Day 2', 'Day 3'])('changes nothing when %s is missing', (missing) => {
    const db = fresh();
    deleteRoutine(db, listRoutines(db).find((r) => r.name === missing)!.id);
    const before = listRoutines(db);
    runDayMerge(db);
    expect(listRoutines(db)).toEqual(before);
  });

  it('runs once', () => {
    const db = fresh();
    runDayMerge(db);
    createRoutine(db, { name: 'Day 3', exercises: [{ name: 'Cable fly' }] });
    expect(runDayMerge(db)).toBe(false);
    expect(listRoutines(db).map((r) => r.name)).toContain('Day 3');
  });

  it('is not undone by the seed on restart, even when Day 3 was created in the app', () => {
    const { db } = openDatabase(':memory:');
    createRoutine(db, { name: 'Day 2', exercises: [{ name: 'Plank' }] });
    createRoutine(db, { name: 'Day 3', exercises: [{ name: 'Cable fly' }] });
    seedRoutines(db);
    runDayMerge(db);
    seedRoutines(db);
    expect(listRoutines(db).map((r) => r.name)).not.toContain('Day 3');
  });
});
