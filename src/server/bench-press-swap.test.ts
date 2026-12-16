import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { runBenchPressSwap } from './bench-press-swap';
import { createRoutine, createWorkout, getRoutine, getWorkout } from './repo';

describe('runBenchPressSwap', () => {
  it('replaces the dumbbell bench press with the machine chest press, keeping the row and its plan', () => {
    const { db } = openDatabase(':memory:');
    const before = createRoutine(db, {
      name: 'Day 3',
      exercises: [{ name: 'Dumbbell bench press', targetSets: 4, targetReps: '10-14', restSeconds: 120, suggestedWeightKg: 22 }, { name: 'Cable fly' }],
    });
    expect(runBenchPressSwap(db)).toBe(true);
    const after = getRoutine(db, before.id).exercises;
    expect(after.map((e) => e.name)).toEqual(['Chest press', 'Cable fly']);
    expect(after[0]).toMatchObject({ id: before.exercises[0].id, targetSets: 4, targetReps: '10-14', restSeconds: 120, suggestedWeightKg: 22, notes: 'Su panca, al macchinario.' });
  });

  it('keeps notes the user wrote on the exercise', () => {
    const { db } = openDatabase(':memory:');
    const before = createRoutine(db, { name: 'Day 3', exercises: [{ name: 'Dumbbell bench press', notes: 'Sedile alto' }] });
    runBenchPressSwap(db);
    expect(getRoutine(db, before.id).exercises[0]).toMatchObject({ name: 'Chest press', notes: 'Sedile alto' });
  });

  it('writes only the replaced row, so pending offline edits to the other exercises still win', () => {
    const { db } = openDatabase(':memory:');
    const before = createRoutine(db, { name: 'Day 3', exercises: [{ name: 'Dumbbell bench press' }, { name: 'Cable fly' }] });
    runBenchPressSwap(db, before.updatedAt + 10_000);
    const after = getRoutine(db, before.id);
    expect(after.updatedAt).toBe(before.updatedAt);
    expect(after.exercises[1]).toEqual(before.exercises[1]);
  });

  it('leaves logged workouts untouched', () => {
    const { db } = openDatabase(':memory:');
    const workout = createWorkout(db, { name: 'Day 3', exercises: [{ name: 'Dumbbell bench press', sets: [{ reps: 10, weightKg: 22 }] }] });
    runBenchPressSwap(db);
    expect(getWorkout(db, workout.id)).toEqual(workout);
  });

  it('does not create a second Chest press in a routine that already has one', () => {
    const { db } = openDatabase(':memory:');
    const r = createRoutine(db, { name: 'R', exercises: [{ name: 'Chest press' }, { name: 'Dumbbell bench press' }] });
    runBenchPressSwap(db);
    expect(getRoutine(db, r.id).exercises.map((e) => e.name)).toEqual(['Chest press', 'Dumbbell bench press']);
  });

  it('runs once: an exercise added again later is kept', () => {
    const { db } = openDatabase(':memory:');
    runBenchPressSwap(db);
    const r = createRoutine(db, { name: 'R', exercises: [{ name: 'Dumbbell bench press' }] });
    expect(runBenchPressSwap(db)).toBe(false);
    expect(getRoutine(db, r.id).exercises[0].name).toBe('Dumbbell bench press');
  });
});
