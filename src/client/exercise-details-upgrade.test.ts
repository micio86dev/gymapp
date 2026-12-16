import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { getMeta, openAppDb } from './idb';

function openVersion3(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 3);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ['routines', 'routineExercises', 'workouts']) db.createObjectStore(s, { keyPath: 'id' });
      for (const s of ['workoutExercises', 'workoutSets']) db.createObjectStore(s, { keyPath: 'id' }).createIndex('workoutId', 'workoutId');
      for (const s of ['outbox', 'deadLetters']) db.createObjectStore(s, { keyPath: 'key' });
      db.createObjectStore('meta', { keyPath: 'key' }).put({ key: 'cursor', value: 12345 });
    };
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}

describe('upgrade to the exercise details store', () => {
  it('adds the store and drops the sync cursor, so details pulled by an older app version are fetched again', async () => {
    await openVersion3('details-upgrade');
    const db = await openAppDb('details-upgrade');
    expect(db.objectStoreNames.contains('exerciseDetails')).toBe(true);
    expect(await getMeta<number>(db, 'cursor')).toBeUndefined();
  });
});
