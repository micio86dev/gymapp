import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openAppDb, readAll } from './idb';
import { loadRoutines, startWorkout } from './store';
import type { RoutineRow } from './store';

let dbCounter = 0;
const freshDb = () => openAppDb(`routine-start-${++dbCounter}`);

// A routine as it exists on the device after a seed or a sync pull: exercises without a `notes` key.
// Regression: undefined notes made the outbox validation throw, so tapping Start did nothing.
const ROUTINE_ID = '6f1c2a10-0000-4000-8000-000000000001';
const EXERCISE_ID = '6f1c2a10-0001-4000-8000-000000000001';

describe('starting a workout from a routine', () => {
  it('creates the workout and its exercises for routine exercises that have no notes field', async () => {
    const db = await freshDb();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['routines', 'routineExercises'], 'readwrite');
      tx.objectStore('routines').put({ id: ROUTINE_ID, name: 'Full body 1 trazioni', notes: null, updatedAt: now, deletedAt: null });
      tx.objectStore('routineExercises').put({
        id: EXERCISE_ID,
        routineId: ROUTINE_ID,
        name: 'Pull-ups',
        position: 0,
        targetSets: 3,
        targetReps: '1',
        updatedAt: now,
        deletedAt: null,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    const routines = await loadRoutines(db);
    const workoutId = await startWorkout(db, routines[0]);

    const workouts = await readAll<{ id: string }>(db, 'workouts');
    const sets = await readAll<{ workoutId: string }>(db, 'workoutSets');
    expect(workouts.map((w) => w.id)).toContain(workoutId);
    expect(sets.filter((s) => s.workoutId === workoutId)).toHaveLength(3);
  });

  it('opens one write transaction for the whole workout, whatever the size of the history', async () => {
    const db = await freshDb();
    const now = Date.now();
    // Seed a realistic history (about 350 finished workouts, 6 exercises, 3 sets each) plus Day 1 as a routine.
    await new Promise<void>((resolve, reject) => {
      const stores = ['workouts', 'workoutExercises', 'workoutSets'];
      const tx = db.transaction(stores, 'readwrite');
      for (let w = 0; w < 350; w++) {
        const workoutId = `hist-${w}`;
        tx.objectStore('workouts').put({ id: workoutId, name: 'History', routineId: null, status: 'finished', startedAt: now - w * 86_400_000, endedAt: now, elapsedMs: 1000, bodyweightKg: null, notes: null, importKey: null, deletedAt: null, updatedAt: now });
        for (let e = 0; e < 6; e++) {
          const exId = `hist-${w}-e${e}`;
          tx.objectStore('workoutExercises').put({ id: exId, workoutId, name: `Exercise ${e}`, position: e, notes: null, deletedAt: null, updatedAt: now });
          for (let k = 0; k < 3; k++) {
            tx.objectStore('workoutSets').put({ id: `${exId}-s${k}`, workoutId, workoutExerciseId: exId, position: k, weightKg: 50, reps: 8, distanceM: null, durationSec: null, assistance: null, completed: true, notes: null, importKey: `${w}-${e}-${k}`, deletedAt: null, updatedAt: now });
          }
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    const day1: RoutineRow = {
      id: '6f1c2a10-0000-4000-8000-0000000000d1', name: 'Day 1', notes: null, deletedAt: null, updatedAt: now,
      exercises: Array.from({ length: 7 }, (_, i) => ({ id: `6f1c2a10-0002-4000-8000-00000000000${i}`, name: `Routine exercise ${i}`, position: i, targetSets: i < 2 ? 3 : 2, targetReps: '8', restSeconds: null, notes: null, deletedAt: null, updatedAt: now })),
    } as unknown as RoutineRow;

    let transactions = 0;
    const realTransaction = db.transaction.bind(db);
    (db as { transaction: IDBDatabase['transaction'] }).transaction = ((...args: Parameters<IDBDatabase['transaction']>) => {
      transactions++;
      return realTransaction(...args);
    }) as IDBDatabase['transaction'];

    const started = performance.now();
    const workoutId = await startWorkout(db, day1);
    const elapsed = Math.round(performance.now() - started);
    console.info(`[start timing] Day 1 start with 350 history workouts: ${elapsed} ms, ${transactions} transactions`);

    expect(transactions).toBeLessThanOrEqual(2);
    const sets = (await readAll<{ workoutId: string; position: number; workoutExerciseId: string }>(db, 'workoutSets')).filter((x) => x.workoutId === workoutId);
    // Fixture: two exercises with 3 target sets and five with 2 (6 + 10).
    expect(sets).toHaveLength(16);
    const exercises = (await readAll<{ workoutId: string; position: number }>(db, 'workoutExercises')).filter((x) => x.workoutId === workoutId);
    expect(exercises.map((e) => e.position).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('writes nothing when one record of the workout is invalid (no half-started workout)', async () => {
    const db = await freshDb();
    const { putLocalMany } = await import('./idb');
    const good = { id: '6f1c2a10-0003-4000-8000-000000000001', name: 'Ok', routineId: null, status: 'active', startedAt: 1, endedAt: null, elapsedMs: 0, bodyweightKg: null, notes: null, importKey: null, deletedAt: null };
    const bad = { id: 'not-a-uuid', name: 'Broken', routineId: null, status: 'active', startedAt: 1, endedAt: null, elapsedMs: 0, bodyweightKg: null, notes: null, importKey: null, deletedAt: null };
    await expect(
      putLocalMany(db, [
        { entity: 'workout', record: good as never },
        { entity: 'workout', record: bad as never },
      ]),
    ).rejects.toThrow();
    expect(await readAll(db, 'workouts')).toHaveLength(0);
    expect(await readAll(db, 'outbox')).toHaveLength(0);
  });
});
