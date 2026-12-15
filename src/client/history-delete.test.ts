import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openAppDb, outboxCount, putLocal, readAll, type SyncRecord } from './idb';
import { deleteAllFinishedWorkouts } from './store';

let dbCounter = 0;
const freshDb = () => openAppDb(`history-delete-${++dbCounter}`);
const ID = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;

const workout = (n: number, status: 'active' | 'finished'): SyncRecord => ({
  id: ID(n),
  name: 'Full body',
  routineId: null,
  status,
  startedAt: n,
  endedAt: status === 'finished' ? n + 1 : null,
  elapsedMs: 0,
  bodyweightKg: null,
  notes: null,
  importKey: null,
  updatedAt: 0,
  deletedAt: null,
});

describe('delete all workout history', () => {
  it('soft-deletes every finished workout, keeps the active one, and queues the deletions for sync', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout(1, 'finished'));
    await putLocal(db, 'workout', workout(2, 'finished'));
    await putLocal(db, 'workout', workout(3, 'active'));

    const deleted = await deleteAllFinishedWorkouts(db);

    expect(deleted).toBe(2);
    const rows = await readAll<SyncRecord & { status: string }>(db, 'workouts');
    const alive = rows.filter((r) => r.deletedAt === null).map((r) => r.id);
    expect(alive).toEqual([ID(3)]);
    expect(rows.filter((r) => r.deletedAt !== null)).toHaveLength(2);
    // Deletions are soft (tombstones) and queued, so the server and other devices converge.
    expect(await outboxCount(db)).toBe(3);
  });

  it('does nothing when there is no finished workout', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout(4, 'active'));
    expect(await deleteAllFinishedWorkouts(db)).toBe(0);
  });
});
