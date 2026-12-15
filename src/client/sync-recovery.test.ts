import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deadLetterCount, getMeta, moveToDeadLetters, openAppDb, outboxCount, putLocal, readAll, readDeadLetters, readOutbox, retryDeadLetters, type SyncRecord } from './idb';
import { backoffDelay, SyncEngine } from './sync';

let dbCounter = 0;
const freshDb = () => openAppDb(`sync-recovery-${++dbCounter}`);
const ID = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;

const workout = (n: number, name = 'Full body'): SyncRecord => ({
  id: ID(n),
  name,
  routineId: null,
  status: 'finished',
  startedAt: 1,
  endedAt: 2,
  elapsedMs: 0,
  bodyweightKg: null,
  notes: null,
  importKey: null,
  updatedAt: 0,
  deletedAt: null,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// Fake server: refuses the whole request (400) when any record carries the poison name,
// and marks a record invalid when its name is empty. Everything else is applied.
function fakeServer(poisonName = 'POISON') {
  const received: string[][] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    if (url === '/api/sync') {
      const ops = (JSON.parse(String(init?.body)) as { ops: Array<{ record: { id: string; name: string } }> }).ops;
      received.push(ops.map((o) => o.record.id));
      if (ops.some((o) => o.record.name === poisonName)) return json(400, { error: 'bad body' });
      return json(200, {
        serverTime: 10,
        results: ops.map((o) => ({ entity: 'workout', id: o.record.id, status: o.record.name === '' ? 'invalid' : 'applied', error: 'name is required' })),
      });
    }
    return json(200, { serverTime: 10, records: {} });
  };
  return { fetchFn, received };
}

describe('outbox recovery', () => {
  it('one refused record is dead-lettered and every other queued record is still delivered', async () => {
    const db = await freshDb();
    for (const n of [1, 2, 3, 4]) await putLocal(db, 'workout', workout(n, n === 3 ? 'POISON' : `W${n}`));
    const { fetchFn } = fakeServer();
    const engine = new SyncEngine(db, fetchFn as never, () => true);
    await engine.sync({ force: true });

    expect(await outboxCount(db)).toBe(0);
    const dead = await readDeadLetters(db);
    expect(dead.map((d) => d.record.id)).toEqual([ID(3)]);
    expect(dead[0].error).toBe('HTTP 400');
    // The local copy is kept: nothing is lost on the device.
    expect((await readAll(db, 'workouts')).length).toBe(4);
    expect(engine.getStatus()).toMatchObject({ state: 'synced', deadLetters: 1, rejected: 1 });
  });

  it('a record the server marks invalid moves to dead letters instead of disappearing', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout(1, 'ok'));
    await putLocal(db, 'workout', workout(2, 'bad'));
    // Simulate a record that passed the device check but the server rejects: empty name in the store.
    const fetchFn = async (url: string, init?: RequestInit) => {
      if (url === '/api/sync') {
        const ops = (JSON.parse(String(init?.body)) as { ops: Array<{ record: { id: string } }> }).ops;
        return json(200, {
          serverTime: 10,
          results: ops.map((o) => ({ entity: 'workout', id: o.record.id, status: o.record.id === ID(2) ? 'invalid' : 'applied', error: 'name is required' })),
        });
      }
      return json(200, { serverTime: 10, records: {} });
    };
    const engine = new SyncEngine(db, fetchFn as never, () => true);
    await engine.sync({ force: true });
    expect(await deadLetterCount(db)).toBe(1);
    expect((await readDeadLetters(db))[0].error).toBe('name is required');
  });

  it('retrying dead letters puts them back in the queue with a fresh sequence', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout(3, 'POISON'));
    const { fetchFn } = fakeServer();
    await new SyncEngine(db, fetchFn as never, () => true).sync({ force: true });
    expect(await deadLetterCount(db)).toBe(1);
    await retryDeadLetters(db);
    expect(await deadLetterCount(db)).toBe(0);
    expect(await outboxCount(db)).toBe(1);
    expect((await readOutbox(db))[0].record.id).toBe(ID(3));
  });

  it('transient server errors keep every entry queued and back off; a forced sync bypasses the window', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout(1));
    let now = 1_000;
    let fail = true;
    const fetchFn = async (url: string, init?: RequestInit) => {
      if (url === '/api/sync') {
        if (fail) return json(503, {});
        const ops = (JSON.parse(String(init?.body)) as { ops: Array<{ record: { id: string } }> }).ops;
        return json(200, { serverTime: 10, results: ops.map((o) => ({ entity: 'workout', id: o.record.id, status: 'applied' })) });
      }
      return json(200, { serverTime: 10, records: {} });
    };
    const engine = new SyncEngine(db, fetchFn as never, () => true, () => now);
    await engine.sync({ force: true });
    expect(await outboxCount(db)).toBe(1);
    expect(await deadLetterCount(db)).toBe(0);
    expect(engine.getStatus()).toMatchObject({ state: 'error', pending: 1 });
    const firstRetry = engine.getStatus().retryAt;
    expect(firstRetry).toBe(1_000 + backoffDelay(1));

    // Automatic run inside the window does nothing.
    fail = false;
    now += 1_000;
    await engine.sync();
    expect(await outboxCount(db)).toBe(1);

    // Pressing sync forces a run now.
    await engine.sync({ force: true });
    expect(await outboxCount(db)).toBe(0);
    expect(engine.getStatus().state).toBe('synced');
    expect(await getMeta(db, 'cursor')).toBe(10);
  });

  it('backoff grows exponentially and is capped', () => {
    expect(backoffDelay(1)).toBe(5_000);
    expect(backoffDelay(2)).toBe(10_000);
    expect(backoffDelay(3)).toBe(20_000);
    expect(backoffDelay(20)).toBe(5 * 60_000);
  });

  it('the queue is sent oldest first', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout(1), 100);
    await putLocal(db, 'workout', workout(2), 200);
    const { fetchFn, received } = fakeServer();
    await new SyncEngine(db, fetchFn as never, () => true).sync({ force: true });
    expect(received[0]).toEqual([ID(1), ID(2)]);
  });
});

describe('remote records at the device boundary', () => {
  it('applyRemote rejects a record that fails its schema and writes nothing', async () => {
    const { applyRemote } = await import('./idb');
    const db = await freshDb();
    await expect(applyRemote(db, 'workout', { ...workout(9), name: '' })).rejects.toThrow();
    expect(await readAll(db, 'workouts')).toHaveLength(0);
  });
});

describe('retrying a refused record after a newer local edit', () => {
  it('keeps the newer local edit queued instead of overwriting it with the refused copy', async () => {
    const db = await openAppDb(`retry-newer-${Date.now()}`);
    const id = '6f1c2a10-0004-4000-8000-000000000001';
    await putLocal(db, 'workoutSet', { id, workoutId: '6f1c2a10-0004-4000-8000-0000000000aa', workoutExerciseId: '6f1c2a10-0004-4000-8000-0000000000bb', position: 0, weightKg: 50, reps: 8, distanceM: null, durationSec: null, assistance: null, completed: true, notes: 'old', importKey: null, deletedAt: null, updatedAt: 0 } as SyncRecord);
    const [refused] = await readOutbox(db, 10);
    await moveToDeadLetters(db, [{ entry: refused, error: 'refused' }]);

    // The user edits the same set again after it was refused: the newer edit is queued under the same key.
    await putLocal(db, 'workoutSet', { id, workoutId: '6f1c2a10-0004-4000-8000-0000000000aa', workoutExerciseId: '6f1c2a10-0004-4000-8000-0000000000bb', position: 0, weightKg: 55, reps: 8, distanceM: null, durationSec: null, assistance: null, completed: true, notes: 'newer', importKey: null, deletedAt: null, updatedAt: 0 } as SyncRecord);

    await retryDeadLetters(db);

    const queued = (await readOutbox(db, 10)).filter((e) => e.key === `workoutSet:${id}`);
    expect(queued).toHaveLength(1);
    expect((queued[0].record as unknown as { notes: string }).notes).toBe('newer');
    expect(await deadLetterCount(db)).toBe(0);
  });
});
