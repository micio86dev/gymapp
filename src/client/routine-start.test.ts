import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openAppDb, readAll } from './idb';
import { loadRoutines, startWorkout } from './store';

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
});
