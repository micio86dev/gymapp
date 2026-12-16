import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openAppDb, putLocal, readAll, type SyncRecord } from './idb';
import { loadSetStopwatch, startSetStopwatch, stopSetStopwatch } from './set-stopwatch';
import type { SetRow } from './store';

let dbCounter = 0;
const WORKOUT = '44444444-4444-4444-8444-444444444440';
const EXERCISE = '44444444-4444-4444-8444-444444444441';
const FIRST = '44444444-4444-4444-8444-444444444442';
const SECOND = '44444444-4444-4444-8444-444444444443';

async function seed(): Promise<IDBDatabase> {
  const db = await openAppDb(`set-stopwatch-${++dbCounter}`);
  await putLocal(db, 'workout', { id: WORKOUT, name: 'Core', routineId: null, status: 'active', startedAt: 1, endedAt: null, elapsedMs: 0, bodyweightKg: null, notes: null, importKey: null, deletedAt: null, updatedAt: 0 } as SyncRecord);
  await putLocal(db, 'workoutExercise', { id: EXERCISE, workoutId: WORKOUT, name: 'Plank', position: 0, notes: null, deletedAt: null, updatedAt: 0 } as SyncRecord);
  for (const [position, id] of [FIRST, SECOND].entries()) {
    await putLocal(db, 'workoutSet', { id, workoutId: WORKOUT, workoutExerciseId: EXERCISE, position, weightKg: null, reps: 20, distanceM: null, durationSec: null, assistance: null, completed: false, notes: null, importKey: null, deletedAt: null, updatedAt: 0 } as SyncRecord);
  }
  return db;
}

const stored = async (db: IDBDatabase, id: string) =>
  (await readAll<SyncRecord & SetRow>(db, 'workoutSets')).find((s) => s.id === id)!;

describe('set stopwatch', () => {
  it('keeps the start timestamp in storage, so a reload finds it running', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 10_000);
    expect(await loadSetStopwatch(db, WORKOUT)).toEqual({ setId: FIRST, startedAt: 10_000 });
  });

  it('stores the whole seconds on stop, replaces seconds typed as reps and clears the stopwatch', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 10_000);
    await stopSetStopwatch(db, WORKOUT, 85_900);
    expect(await stored(db, FIRST)).toMatchObject({ durationSec: 75, reps: null });
    expect(await loadSetStopwatch(db, WORKOUT)).toBeNull();
  });

  it('keeps the previous value when stopped in under a second', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 10_000);
    await stopSetStopwatch(db, WORKOUT, 10_600);
    expect(await stored(db, FIRST)).toMatchObject({ durationSec: null, reps: 20 });
    expect(await loadSetStopwatch(db, WORKOUT)).toBeNull();
  });

  it('counts from zero when restarted', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 0);
    await stopSetStopwatch(db, WORKOUT, 60_000);
    await startSetStopwatch(db, WORKOUT, FIRST, 100_000);
    await stopSetStopwatch(db, WORKOUT, 112_000);
    expect((await stored(db, FIRST)).durationSec).toBe(12);
  });

  it('stops and saves the running set when another set starts', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 0);
    await startSetStopwatch(db, WORKOUT, SECOND, 30_000);
    expect((await stored(db, FIRST)).durationSec).toBe(30);
    expect(await loadSetStopwatch(db, WORKOUT)).toEqual({ setId: SECOND, startedAt: 30_000 });
  });

  it('does not touch a set deleted while the stopwatch was running', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 0);
    await putLocal(db, 'workoutSet', { ...(await stored(db, FIRST)), deletedAt: 5_000 });
    await stopSetStopwatch(db, WORKOUT, 30_000);
    expect(await stored(db, FIRST)).toMatchObject({ durationSec: null, deletedAt: 5_000 });
  });

  it('does nothing when no stopwatch is running', async () => {
    const db = await seed();
    await stopSetStopwatch(db, WORKOUT, 30_000);
    expect(await stored(db, FIRST)).toMatchObject({ durationSec: null, reps: 20 });
  });
});

describe('completing a set with its stopwatch', () => {
  it('stores the seconds and marks the set done in the same write', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 20_000);
    expect(await stopSetStopwatch(db, WORKOUT, 50_000, { complete: true })).toBe(true);
    expect(await stored(db, FIRST)).toMatchObject({ durationSec: 30, completed: true });
  });

  it('does not complete the set on a mis-tap under a second', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 10_000);
    expect(await stopSetStopwatch(db, WORKOUT, 10_600, { complete: true })).toBe(false);
    expect((await stored(db, FIRST)).completed).toBe(false);
  });

  it('does not complete a set that is stopped because another one starts', async () => {
    const db = await seed();
    await startSetStopwatch(db, WORKOUT, FIRST, 0);
    await startSetStopwatch(db, WORKOUT, SECOND, 30_000);
    expect(await stored(db, FIRST)).toMatchObject({ durationSec: 30, completed: false });
  });
});
