// Stopwatch for one set of a timed exercise. Only the start timestamp is stored (meta store, device-only),
// so the elapsed time survives a reload or a locked screen. Stopping writes the seconds on the set.

import { getMeta, readOne, setMeta, type SyncRecord } from './idb';
import { updateSet, type SetRow } from './store';

export interface SetStopwatch {
  setId: string;
  startedAt: number;
}

const key = (workoutId: string) => `setStopwatch:${workoutId}`;

export async function loadSetStopwatch(db: IDBDatabase, workoutId: string): Promise<SetStopwatch | null> {
  return (await getMeta<SetStopwatch>(db, key(workoutId))) ?? null;
}

// Stops the running stopwatch, if any, and reports whether a time was recorded.
// Under a second is a mis-tap: the previous value is kept. With `complete`, the set is also marked done.
export async function stopSetStopwatch(
  db: IDBDatabase,
  workoutId: string,
  now: number,
  { complete = false }: { complete?: boolean } = {},
): Promise<boolean> {
  const running = await loadSetStopwatch(db, workoutId);
  if (!running) return false;
  const seconds = Math.floor((now - running.startedAt) / 1000);
  const set = await readOne<SyncRecord & SetRow>(db, 'workoutSets', running.setId);
  const recorded = !!set && set.deletedAt === null && seconds >= 1;
  if (set && recorded) {
    await updateSet(db, set, { durationSec: seconds, reps: null, ...(complete ? { completed: true } : {}) });
  }
  // Cleared only after the write: a failed save leaves the stopwatch running, so the time is not lost.
  await setMeta(db, key(workoutId), undefined);
  return recorded;
}

// Starts a set from zero. Only one stopwatch runs: a running one is stopped and saved first.
export async function startSetStopwatch(db: IDBDatabase, workoutId: string, setId: string, now: number): Promise<SetStopwatch> {
  await stopSetStopwatch(db, workoutId, now);
  const next = { setId, startedAt: now };
  await setMeta(db, key(workoutId), next);
  return next;
}
