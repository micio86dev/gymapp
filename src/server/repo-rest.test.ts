import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { addExercise, createWorkout, getWorkout } from './repo';

const fresh = () => openDatabase(':memory:').db;

describe('workout exercise rest', () => {
  it('keeps the rest of an exercise created with its workout', () => {
    const db = fresh();
    const w = createWorkout(db, { name: 'Session', exercises: [{ name: 'Plank', restSeconds: 60 }] });
    expect(w.exercises[0].restSeconds).toBe(60);
  });

  it('keeps the rest of an exercise added during the workout', () => {
    const db = fresh();
    const w = createWorkout(db, { name: 'Session' });
    const after = addExercise(db, w.id, { name: 'Row', restSeconds: 75 });
    expect(after.exercises[0].restSeconds).toBe(75);
    expect(getWorkout(db, w.id).exercises[0].restSeconds).toBe(75);
  });

  it('stores null when no rest is given', () => {
    const db = fresh();
    const w = createWorkout(db, { name: 'Session', exercises: [{ name: 'Row' }] });
    expect(w.exercises[0].restSeconds).toBeNull();
  });
});
