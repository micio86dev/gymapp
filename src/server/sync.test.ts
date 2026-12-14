import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../db/client';
import { applyOps, pullSince } from './sync';
import { createWorkout, progressionFor, getWorkout, listRoutines, createRoutine, deleteRoutine } from './repo';
import { SEED_ROUTINES } from '../lib/seed-data';
import { createApiToken, createSession, isValidApiToken, isValidSession, sha256 } from './auth';

function freshDb() {
  return openDatabase(':memory:').db;
}

const routineRecord = (over: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  name: 'Full body',
  notes: null,
  updatedAt: 1000,
  deletedAt: null,
  ...over,
});

describe('sync: last write wins per record', () => {
  it('applies a newer write and ignores an older one', () => {
    const db = freshDb();
    const id = randomUUID();
    applyOps(db, [{ entity: 'routine', record: routineRecord({ id, name: 'v2', updatedAt: 2000 }) }]);

    const older = applyOps(db, [{ entity: 'routine', record: routineRecord({ id, name: 'stale', updatedAt: 1500 }) }]);
    expect(older[0].status).toBe('ignored');

    const newer = applyOps(db, [{ entity: 'routine', record: routineRecord({ id, name: 'v3', updatedAt: 3000 }) }]);
    expect(newer[0].status).toBe('applied');
    expect(listRoutines(db).find((r) => r.id === id)?.name).toBe('v3');
  });

  it('ties go to the incoming write', () => {
    const db = freshDb();
    const id = randomUUID();
    applyOps(db, [{ entity: 'routine', record: routineRecord({ id, name: 'a', updatedAt: 5000 }) }]);
    const tie = applyOps(db, [{ entity: 'routine', record: routineRecord({ id, name: 'b', updatedAt: 5000 }) }]);
    expect(tie[0].status).toBe('applied');
  });

  it('reports invalid records instead of failing the whole batch', () => {
    const db = freshDb();
    const good = routineRecord();
    const results = applyOps(db, [
      { entity: 'routine', record: { ...good, name: '' } },
      { entity: 'routine', record: good },
    ]);
    expect(results.map((r) => r.status)).toEqual(['invalid', 'applied']);
    expect(results[0].error).toContain('name');
  });
});

describe('sync: pull', () => {
  it('returns changed records including soft-deleted ones', () => {
    const db = freshDb();
    const id = randomUUID();
    applyOps(db, [{ entity: 'routine', record: routineRecord({ id, updatedAt: 1000 }) }]);
    applyOps(db, [{ entity: 'routine', record: routineRecord({ id, updatedAt: 2000, deletedAt: 2000 }) }]);

    const changed = pullSince(db, 1500);
    expect(changed.routine).toHaveLength(1);
    expect((changed.routine[0] as { deletedAt: number }).deletedAt).toBe(2000);
    expect(pullSince(db, 2000).routine).toHaveLength(0);
  });
});

describe('workouts: bodyweight and band assistance', () => {
  it('stores an optional bodyweight per workout and assistance per set', () => {
    const db = freshDb();
    const workout = createWorkout(db, {
      name: 'Full body 1 trazioni',
      bodyweightKg: 82.5,
      exercises: [
        {
          name: 'Band-assisted pull-ups',
          sets: [
            { weightKg: null, reps: 6, assistance: 'black + red', completed: true },
            { weightKg: null, reps: 8, assistance: 'green', completed: true },
          ],
        },
      ],
    });
    expect(workout.bodyweightKg).toBe(82.5);
    expect(workout.exercises[0].sets.map((s) => s.assistance)).toEqual(['black + red', 'green']);
  });

  it('shows the band used on the best set in exercise history', () => {
    const db = freshDb();
    createWorkout(db, {
      name: 'Full body 1 trazioni',
      startedAt: Date.UTC(2026, 11, 1, 18),
      exercises: [{ name: 'Band-assisted pull-ups', sets: [{ reps: 6, assistance: 'black + red', completed: true }] }],
    });
    createWorkout(db, {
      name: 'Full body 1 trazioni',
      startedAt: Date.UTC(2026, 11, 8, 18),
      exercises: [{ name: 'Band-assisted pull-ups', sets: [{ reps: 6, assistance: 'green', completed: true }] }],
    });
    const progression = progressionFor(db, 'Band-assisted pull-ups');
    expect(progression.sessions.map((s) => s.topSetAssistance)).toEqual(['black + red', 'green']);
  });
});

describe('routines', () => {
  it('seeds from the spec and soft-deletes routines', () => {
    const db = freshDb();
    for (const seed of SEED_ROUTINES) {
      createRoutine(db, { id: seed.id, name: seed.name, exercises: seed.exercises });
    }
    const routines = listRoutines(db);
    expect(routines.map((r) => r.name).sort()).toEqual(['Full body 1 trazioni', 'Full body 2 trazioni']);
    const full1 = routines.find((r) => r.name === 'Full body 1 trazioni')!;
    expect(full1.exercises).toHaveLength(6);
    expect(full1.exercises[0]).toMatchObject({ name: 'Pull-ups', targetSets: 3, targetReps: '1' });

    deleteRoutine(db, full1.id);
    expect(listRoutines(db).map((r) => r.id)).not.toContain(full1.id);
  });

  it('keeps workouts when their routine is deleted', () => {
    const db = freshDb();
    const routine = createRoutine(db, { name: 'Temp', exercises: [] });
    const workout = createWorkout(db, { name: 'Temp session', routineId: routine.id });
    deleteRoutine(db, routine.id);
    expect(getWorkout(db, workout.id).name).toBe('Temp session');
  });
});

describe('auth', () => {
  it('stores only hashes of session cookies and API tokens', () => {
    const db = freshDb();
    const cookie = createSession(db);
    expect(isValidSession(db, cookie)).toBe(true);
    expect(isValidSession(db, 'forged')).toBe(false);

    const token = createApiToken(db, 'muse');
    expect(token.startsWith('gym_')).toBe(true);
    expect(isValidApiToken(db, token)).toBe(true);
    expect(isValidApiToken(db, sha256(token))).toBe(false);
  });
});
