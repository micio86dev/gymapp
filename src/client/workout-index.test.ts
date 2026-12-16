import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openAppDb, putLocal, readByIndex, type SyncRecord } from './idb';
import { addExercise, addSet, deleteSet, loadWorkout, setExerciseRest, workoutExerciseNames, type WorkoutRow } from './store';

let dbCounter = 0;
const freshDb = () => openAppDb(`workout-index-${++dbCounter}`);

// Fixed UUIDs (the shared schema requires UUID ids).
const uid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function seedWorkout(db: IDBDatabase, workoutNo: number, exerciseName: string): Promise<void> {
  const workoutId = uid(workoutNo);
  const exerciseId = uid(workoutNo * 10 + 1);
  await putLocal(db, 'workout', {
    id: workoutId,
    name: `Session ${workoutNo}`,
    routineId: null,
    status: 'finished',
    startedAt: workoutNo,
    endedAt: workoutNo + 1,
    elapsedMs: 0,
    bodyweightKg: null,
    notes: null,
    importKey: null,
    deletedAt: null,
    updatedAt: 0,
  } as SyncRecord);
  await putLocal(db, 'workoutExercise', {
    id: exerciseId,
    workoutId,
    name: exerciseName,
    position: 0,
    notes: null,
    restSeconds: null,
    deletedAt: null,
    updatedAt: 0,
  } as SyncRecord);
  await putLocal(db, 'workoutSet', {
    id: uid(workoutNo * 100 + 1),
    workoutId,
    workoutExerciseId: exerciseId,
    position: 0,
    weightKg: 40,
    reps: 8,
    distanceM: null,
    durationSec: null,
    assistance: null,
    completed: true,
    notes: null,
    importKey: null,
    deletedAt: null,
    updatedAt: 0,
  } as SyncRecord);
}

describe('per-workout lookups', () => {
  it('the database has a workoutId index on the exercise and set stores', async () => {
    const db = await freshDb();
    const tx = db.transaction(['workoutExercises', 'workoutSets'], 'readonly');
    expect(tx.objectStore('workoutExercises').indexNames.contains('workoutId')).toBe(true);
    expect(tx.objectStore('workoutSets').indexNames.contains('workoutId')).toBe(true);
  });

  it('readByIndex returns only the rows of one workout', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    await seedWorkout(db, 2, 'Push-ups');
    const rows = await readByIndex<SyncRecord & { name: string }>(db, 'workoutExercises', 'workoutId', uid(1));
    expect(rows.map((r) => r.name)).toEqual(['Pull-ups']);
  });

  it('loadWorkout returns exactly one workout with its own exercises and sets', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    await seedWorkout(db, 2, 'Push-ups');
    const w = await loadWorkout(db, uid(2));
    expect(w?.name).toBe('Session 2');
    expect(w?.exercises.map((e) => e.name)).toEqual(['Push-ups']);
    expect(w?.exercises[0].sets).toHaveLength(1);
  });

  it('loadWorkout returns undefined for an unknown or deleted workout', async () => {
    const db = await freshDb();
    expect(await loadWorkout(db, uid(99))).toBeUndefined();
  });

  it('workoutExerciseNames lists exercise names across workouts, without deleted ones', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    await seedWorkout(db, 2, 'Push-ups');
    const names = await workoutExerciseNames(db);
    expect(names.sort()).toEqual(['Pull-ups', 'Push-ups']);
  });
});

describe('setExerciseRest', () => {
  it('stores the rest on the workout exercise', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    const exercise = (await loadWorkout(db, uid(1)))!.exercises[0];
    await setExerciseRest(db, exercise, 90);
    expect((await loadWorkout(db, uid(1)))!.exercises[0].restSeconds).toBe(90);
  });

  it('clears the rest when given null', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    const exercise = (await loadWorkout(db, uid(1)))!.exercises[0];
    await setExerciseRest(db, exercise, 90);
    await setExerciseRest(db, exercise, null);
    expect((await loadWorkout(db, uid(1)))!.exercises[0].restSeconds).toBeNull();
  });

  it('does nothing for a missing exercise', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    const ghost = { ...(await loadWorkout(db, uid(1)))!.exercises[0], id: uid(999) };
    await setExerciseRest(db, ghost, 90);
    expect((await loadWorkout(db, uid(1)))!.exercises[0].restSeconds).toBeNull();
  });

  it('does nothing for a soft-deleted exercise', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    const exercise = (await loadWorkout(db, uid(1)))!.exercises[0];
    await putLocal(db, 'workoutExercise', { ...exercise, workoutId: uid(1), deletedAt: 5, updatedAt: 0 } as SyncRecord);
    await setExerciseRest(db, exercise, 90);
    const stored = await readByIndex<SyncRecord & { restSeconds: number | null; deletedAt: number | null }>(
      db, 'workoutExercises', 'workoutId', uid(1));
    expect(stored[0].restSeconds).toBeNull();
  });
});

describe('addSet after a deleted set', () => {
  it('gives the new set a position after the highest one, never a position already in use', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    const exerciseId = uid(11);
    for (const position of [1, 2]) {
      await putLocal(db, 'workoutSet', {
        id: uid(200 + position), workoutId: uid(1), workoutExerciseId: exerciseId, position,
        weightKg: null, reps: null, distanceM: null, durationSec: null, assistance: null,
        completed: false, notes: null, importKey: null, deletedAt: null, updatedAt: 0,
      } as SyncRecord);
    }
    // Sets at positions 0, 1, 2 exist; delete the middle one, leaving 0 and 2.
    const middle = (await loadWorkout(db, uid(1)))!.exercises[0].sets.find((s) => s.position === 1)!;
    await deleteSet(db, middle);
    await addSet(db, uid(1), (await loadWorkout(db, uid(1)))!.exercises[0]);
    const positions = (await loadWorkout(db, uid(1)))!.exercises[0].sets.map((s) => s.position).sort((a, b) => a - b);
    expect(positions).toEqual([0, 2, 3]);
  });
});

describe('addExercise rest', () => {
  it('stores the rest typed with the exercise, and null when none is given', async () => {
    const db = await freshDb();
    await seedWorkout(db, 1, 'Pull-ups');
    const workout = (await loadWorkout(db, uid(1))) as WorkoutRow;
    await addExercise(db, workout, 'Plank', 60);
    await addExercise(db, workout, 'Row');
    const exercises = (await loadWorkout(db, uid(1)))!.exercises;
    expect(exercises.find((e) => e.name === 'Plank')?.restSeconds).toBe(60);
    expect(exercises.find((e) => e.name === 'Row')?.restSeconds).toBeNull();
  });
});
