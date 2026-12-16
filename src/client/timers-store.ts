// Persists the rest and workout timers in IndexedDB (meta store). The UI never trusts an
// in-memory counter: on every load it reads the stored state and recomputes from timestamps.

import { getMeta, setMeta } from './idb';
import { restCleared, restInit, restTick, type RestTimer, type WorkoutClock } from '../lib/timers';
import type { WorkoutSession } from '../lib/routine-changes';

const REST_KEY = 'restTimer';
const ACTIVE_KEY = 'activeWorkoutId';
const clockKey = (workoutId: string) => `workoutClock:${workoutId}`;
const sessionKey = (workoutId: string) => `workoutSession:${workoutId}`;

// Routine replacements and planned sets/reps of one workout. Device-only: the server has no column for them.
export async function loadSession(db: IDBDatabase, workoutId: string): Promise<WorkoutSession> {
  return (await getMeta<WorkoutSession>(db, sessionKey(workoutId))) ?? { swaps: [], targets: [] };
}

export function saveSession(db: IDBDatabase, workoutId: string, session: WorkoutSession): Promise<void> {
  return setMeta(db, sessionKey(workoutId), session);
}

export async function loadRest(db: IDBDatabase, durationMs?: number): Promise<RestTimer> {
  return (await getMeta<RestTimer>(db, REST_KEY)) ?? restInit(durationMs);
}

// Loads the rest timer and reports whether its end-of-rest alert is due now (for example it
// ended while the phone was locked). The caller fires the alert once and saves the new state.
export async function loadRestAndCheck(db: IDBDatabase, now = Date.now()): Promise<{ state: RestTimer; fire: boolean }> {
  return restTick(await loadRest(db), now);
}

export function saveRest(db: IDBDatabase, state: RestTimer): Promise<void> {
  return setMeta(db, REST_KEY, state);
}

// Starting, finishing or deleting a workout clears the device-wide rest timer, so no countdown carries into the next workout.
export function clearRest(db: IDBDatabase): Promise<void> {
  return setMeta(db, REST_KEY, restCleared());
}

export function loadClock(db: IDBDatabase, workoutId: string): Promise<WorkoutClock | undefined> {
  return getMeta<WorkoutClock>(db, clockKey(workoutId));
}

export function saveClock(db: IDBDatabase, workoutId: string, clock: WorkoutClock): Promise<void> {
  return setMeta(db, clockKey(workoutId), clock);
}

export function getActiveWorkoutId(db: IDBDatabase): Promise<string | undefined> {
  return getMeta<string>(db, ACTIVE_KEY);
}

export function setActiveWorkoutId(db: IDBDatabase, id: string | null): Promise<void> {
  return setMeta(db, ACTIVE_KEY, id ?? undefined);
}
