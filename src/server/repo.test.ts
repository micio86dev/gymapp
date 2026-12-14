import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../db/client';
import { routines } from '../db/schema';
import {
  addSet,
  createRoutine,
  createWorkout,
  deleteRoutine,
  deleteSet,
  getWorkout,
  listRoutines,
  updateRoutine,
  updateWorkout,
} from './repo';

const fresh = () => openDatabase(':memory:').db;

describe('routines', () => {
  it('an invalid exercise leaves no routine behind (the write is one transaction)', () => {
    const db = fresh();
    expect(() => createRoutine(db, { name: 'Broken', exercises: [{ name: '' }] })).toThrow();
    expect(listRoutines(db)).toHaveLength(0);
    expect(db.select().from(routines).all()).toHaveLength(0);
  });

  it('updating exercises soft-deletes the ones no longer listed and keeps the rest', () => {
    const db = fresh();
    const created = createRoutine(db, {
      name: 'Push',
      exercises: [{ name: 'Bench' }, { name: 'Dips' }],
    });
    const bench = created.exercises[0];
    const updated = updateRoutine(db, created.id, { exercises: [{ id: bench.id, name: 'Bench' }] });
    expect(updated.exercises.map((e) => e.name)).toEqual(['Bench']);
  });

  it('deleting a routine hides it but keeps the row, which sync needs', () => {
    const db = fresh();
    const created = createRoutine(db, { name: 'Legs', exercises: [] });
    deleteRoutine(db, created.id);
    expect(listRoutines(db).map((r) => r.id)).not.toContain(created.id);
    const [row] = db.select().from(routines).all();
    expect(row.deletedAt).not.toBeNull();
  });
});

describe('workouts and sets', () => {
  it('bodyweight can be set and cleared', () => {
    const db = fresh();
    const w = createWorkout(db, { name: 'Session', bodyweightKg: 80 });
    expect(getWorkout(db, w.id).bodyweightKg).toBe(80);
    updateWorkout(db, w.id, { bodyweightKg: null });
    expect(getWorkout(db, w.id).bodyweightKg).toBeNull();
  });

  it('a deleted set disappears from the workout and the others stay', () => {
    const db = fresh();
    const w = createWorkout(db, { name: 'Session', exercises: [{ name: 'Row', sets: [{ reps: 8 }, { reps: 6 }] }] });
    const first = w.exercises[0].sets[0];
    deleteSet(db, first.id);
    expect(getWorkout(db, w.id).exercises[0].sets.map((s) => s.reps)).toEqual([6]);
  });

  it('a set must belong to the workout it is added to', () => {
    const db = fresh();
    const a = createWorkout(db, { name: 'A', exercises: [{ name: 'Row' }] });
    const b = createWorkout(db, { name: 'B' });
    expect(() => addSet(db, b.id, a.exercises[0].id, { reps: 5 })).toThrow(/not found/);
  });

  it('an unknown id is a not-found error, not a crash', () => {
    const db = fresh();
    expect(() => getWorkout(db, randomUUID())).toThrow(/not found/);
  });
});
