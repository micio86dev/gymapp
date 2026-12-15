import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openAppDb, putLocal, readAll, type SyncRecord } from './idb';
import { addSet, deleteSet, loadWorkout, restoreJson, toggleSetDone, updateSet, type SetRow } from './store';
import { ImportError } from '../lib/csv';

let dbCounter = 0;
const freshDb = () => openAppDb(`set-edits-${++dbCounter}`);
const WORKOUT = '33333333-3333-4333-8333-333333333333';
const EXERCISE = '33333333-3333-4333-8333-333333333334';
const SET = '33333333-3333-4333-8333-333333333335';

async function seed(db: IDBDatabase): Promise<SetRow> {
  await putLocal(db, 'workout', { id: WORKOUT, name: 'Full body', routineId: null, status: 'active', startedAt: 1, endedAt: null, elapsedMs: 0, bodyweightKg: null, notes: null, importKey: null, deletedAt: null, updatedAt: 0 });
  await putLocal(db, 'workoutExercise', { id: EXERCISE, workoutId: WORKOUT, name: 'Pull-ups', position: 0, notes: null, deletedAt: null, updatedAt: 0 });
  const set = { id: SET, workoutId: WORKOUT, workoutExerciseId: EXERCISE, position: 0, weightKg: null, reps: null, distanceM: null, durationSec: null, assistance: null, completed: false, notes: null, importKey: null, deletedAt: null, updatedAt: 0 };
  await putLocal(db, 'workoutSet', set as SyncRecord);
  return set as unknown as SetRow;
}

const storedSet = async (db: IDBDatabase) =>
  (await readAll<SyncRecord & SetRow>(db, 'workoutSets')).find((s) => s.id === SET)!;

describe('editing a set', () => {
  it('keeps a value typed after the view was drawn when a later edit uses the old snapshot', async () => {
    const db = await freshDb();
    const staleSnapshot = await seed(db);
    await updateSet(db, staleSnapshot, { reps: 8 });
    // The view still holds reps = null; ticking the set must not erase the typed reps.
    await updateSet(db, staleSnapshot, { completed: true });
    const row = await storedSet(db);
    expect(row.reps).toBe(8);
    expect(row.completed).toBe(true);
  });

  it('two quick edits to different fields both survive', async () => {
    const db = await freshDb();
    const snapshot = await seed(db);
    await Promise.all([updateSet(db, snapshot, { weightKg: 20 }), updateSet(db, snapshot, { reps: 10 }), updateSet(db, snapshot, { assistance: 'green' })]);
    const row = await storedSet(db);
    expect(row).toMatchObject({ weightKg: 20, reps: 10, assistance: 'green' });
  });

  it('an edit never brings back a deleted set', async () => {
    const db = await freshDb();
    const snapshot = await seed(db);
    await putLocal(db, 'workoutSet', { ...(await storedSet(db)), deletedAt: 5 } as SyncRecord);
    await updateSet(db, snapshot, { reps: 3 });
    expect((await storedSet(db)).deletedAt).toBe(5);
  });

  it('workout edits keep the stored state too', async () => {
    const db = await freshDb();
    await seed(db);
    // Use the full stored row (with its sync fields) for the note edit, as the app does.
    const stored = (await readAll<SyncRecord>(db, 'workouts'))[0];
    await putLocal(db, 'workout', { ...stored, notes: 'felt strong' } as SyncRecord);
    // A stale view snapshot (no notes) must not erase the stored note.
    const snapshot = (await loadWorkout(db, WORKOUT))!;
    const { updateWorkout } = await import('./store');
    await updateWorkout(db, { ...snapshot, notes: null }, { elapsedMs: 4000 });
    expect((await loadWorkout(db, WORKOUT))).toMatchObject({ notes: 'felt strong', elapsedMs: 4000 });
  });

  it('two quick taps on the same set end where two toggles should, even from the same stale view', async () => {
    const db = await freshDb();
    await seed(db);
    const [first, second] = await Promise.all([toggleSetDone(db, SET), toggleSetDone(db, SET)]);
    expect([first, second]).toEqual([true, false]);
    expect((await storedSet(db)).completed).toBe(false);
  });

  it('a backup that is not valid JSON is reported as not a gymapp backup', async () => {
    const db = await freshDb();
    await expect(restoreJson(db, '{not json')).rejects.toBeInstanceOf(ImportError);
  });

  it('a set deleted while an edit is in flight stays deleted', async () => {
    const db = await freshDb();
    const snapshot = await seed(db);
    await Promise.all([updateSet(db, snapshot, { reps: 4 }), deleteSet(db, snapshot)]);
    expect((await storedSet(db)).deletedAt).not.toBeNull();
  });

  it('two quick taps on add set give two sets with different positions', async () => {
    const db = await freshDb();
    await seed(db);
    const workout = (await loadWorkout(db, WORKOUT))!;
    const exercise = workout.exercises[0];
    await Promise.all([addSet(db, WORKOUT, exercise), addSet(db, WORKOUT, exercise)]);
    const positions = (await loadWorkout(db, WORKOUT))!.exercises[0].sets.map((x) => x.position).sort();
    expect(positions).toEqual([0, 1, 2]);
  });
});
