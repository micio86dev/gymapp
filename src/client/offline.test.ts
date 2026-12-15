import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ackOutbox,
  getMeta,
  openAppDb,
  outboxCount,
  putLocal,
  readAll,
  ValidationError,
  readOutbox,
  setMeta,
  type SyncRecord,
} from './idb';
import { SyncEngine } from './sync';
import { restoreJson } from './store';

let dbCounter = 0;
async function freshDb(): Promise<IDBDatabase> {
  // A new database name per test keeps tests isolated.
  return openAppDb(`test-${++dbCounter}`);
}

const workout = (id: string, over: Partial<SyncRecord> = {}): SyncRecord => ({
  id,
  name: 'Full body 1 trazioni',
  routineId: null,
  status: 'active',
  startedAt: 1,
  endedAt: null,
  elapsedMs: 0,
  bodyweightKg: null,
  notes: null,
  importKey: null,
  updatedAt: 0,
  deletedAt: null,
  ...over,
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('offline persistence and outbox', () => {
  it('writes the record and its outbox entry together', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111'), 100);
    expect(await readAll(db, 'workouts')).toHaveLength(1);
    expect(await outboxCount(db)).toBe(1);
  });

  it('coalesces repeated edits of one record into a single outbox entry with the latest state', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111', { elapsedMs: 1000 }));
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111', { elapsedMs: 2000 }));
    const queue = await readOutbox(db);
    expect(queue).toHaveLength(1);
    expect((queue[0].record as SyncRecord & { elapsedMs: number }).elapsedMs).toBe(2000);
  });

  it('keeps unsent changes after the database is reopened (refresh / app close)', async () => {
    const name = `reopen-${++dbCounter}`;
    const first = await openAppDb(name);
    await putLocal(first, 'workout', workout('33333333-3333-4333-8333-333333333333'));
    first.close();

    const second = await openAppDb(name);
    expect(await outboxCount(second)).toBe(1);
    expect((await readAll<SyncRecord>(second, 'workouts')).map((w) => w.id)).toEqual(['33333333-3333-4333-8333-333333333333']);
  });

  it('persists timer state in meta across reloads', async () => {
    const db = await freshDb();
    await setMeta(db, 'restTimer', { status: 'running', endsAt: 999 });
    expect(await getMeta(db, 'restTimer')).toEqual({ status: 'running', endsAt: 999 });
  });

  it('acknowledging a sent entry does not delete a newer local edit made in the meantime', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111', { elapsedMs: 1 }));
    const [sent] = await readOutbox(db);
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111', { elapsedMs: 2 })); // edit while the request is in flight
    await ackOutbox(db, [{ key: sent.key, seq: sent.seq }]);
    expect(await outboxCount(db)).toBe(1);
  });
});

describe('sync engine', () => {
  beforeEach(() => {
    dbCounter += 0;
  });

  it('uploads the outbox and clears acknowledged entries', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111'));
    const fetchFn = async (url: string, init?: RequestInit) => {
      if (url === '/api/sync') {
        const sent = JSON.parse(String(init?.body)) as { ops: Array<{ record: { id: string } }> };
        return jsonResponse(200, {
          serverTime: 5,
          results: sent.ops.map((o) => ({ entity: 'workout', id: o.record.id, status: 'applied' })),
        });
      }
      return jsonResponse(200, { serverTime: 5, records: {} });
    };
    const engine = new SyncEngine(db, fetchFn as never, () => true);
    await engine.sync();
    expect(await outboxCount(db)).toBe(0);
    expect(engine.getStatus().state).toBe('synced');
    expect(await getMeta(db, 'cursor')).toBe(5);
  });

  it('offline: entries stay queued and the state is offline, not an error', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111'));
    const fetchFn = async () => {
      throw new TypeError('Failed to fetch');
    };
    const engine = new SyncEngine(db, fetchFn as never, () => true);
    await engine.sync();
    expect(engine.getStatus().state).toBe('offline');
    expect(await outboxCount(db)).toBe(1);
  });

  it('after a reload, the queued and dead-letter counts are known before any sync runs, without fetching', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111'));
    let fetched = false;
    const engine = new SyncEngine(db, (async () => {
      fetched = true;
      throw new TypeError('must not fetch while priming');
    }) as never, () => true);
    await engine.prime();
    expect(engine.getStatus().pending).toBe(1);
    expect(engine.getStatus().state).toBe('idle');
    expect(fetched).toBe(false);
  });

  it('expired session: stops and asks the user to sign in, keeps the queue', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111'));
    const engine = new SyncEngine(db, (async () => jsonResponse(401, { error: 'unauthorized' })) as never, () => true);
    await engine.sync();
    expect(engine.getStatus().state).toBe('signed-out');
    expect(await outboxCount(db)).toBe(1);
  });

  it('server errors keep entries queued and show a sync error that can be retried', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111'));
    const engine = new SyncEngine(db, (async () => jsonResponse(500, {})) as never, () => true);
    await engine.sync();
    expect(engine.getStatus().state).toBe('error');
    expect(engine.getStatus().pending).toBe(1);
  });

  it('invalid local data is rejected before it reaches the device store or the outbox', async () => {
    const db = await freshDb();
    await expect(putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111', { name: '' }))).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(await outboxCount(db)).toBe(0);
    expect(await readAll(db, 'workouts')).toHaveLength(0);
  });

  it('pull applies last-write-wins: an older remote record does not overwrite a newer local one', async () => {
    const db = await freshDb();
    await putLocal(db, 'workout', workout('11111111-1111-4111-8111-111111111111', { name: 'local newer' }), 5000);
    const fetchFn = async (url: string) => {
      if (url.startsWith('/api/sync/pull')) {
        return jsonResponse(200, {
          serverTime: 9000,
          records: {
            routine: [],
            routineExercise: [],
            workout: [workout('11111111-1111-4111-8111-111111111111', { name: 'remote older', updatedAt: 1000 }), workout('22222222-2222-4222-8222-222222222222', { updatedAt: 1000 })],
            workoutExercise: [],
            workoutSet: [],
          },
        });
      }
      return jsonResponse(200, { results: [] });
    };
    const engine = new SyncEngine(db, fetchFn as never, () => true);
    await engine.pull();
    const byId = Object.fromEntries((await readAll<SyncRecord & { name: string }>(db, 'workouts')).map((w) => [w.id, w]));
    expect(byId['11111111-1111-4111-8111-111111111111'].name).toBe('local newer');
    expect(byId['22222222-2222-4222-8222-222222222222']).toBeDefined();
    expect(await getMeta(db, 'cursor')).toBe(9000);
  });
});

describe('restore from a gymapp backup', () => {
  it('applies new records, counts identical ones as duplicates, keeps newer local data and rejects invalid rows', async () => {
    const db = await freshDb();
    const id = '44444444-4444-4444-8444-444444444444';
    await putLocal(db, 'workout', workout(id, { name: 'local newer' }), 9000);
    const backup = JSON.stringify({
      format: 'gymapp-backup',
      data: {
        workouts: [
          workout('55555555-5555-4555-8555-555555555555', { updatedAt: 1000 }),
          workout(id, { name: 'backup older', updatedAt: 1000 }),
          { id: 'not-a-uuid', updatedAt: 1 },
        ],
      },
    });
    const first = await restoreJson(db, backup);
    expect(first).toEqual({ applied: 1, duplicates: 0, keptNewer: 1, invalid: 1 });

    const second = await restoreJson(db, JSON.stringify({ format: 'gymapp-backup', data: { workouts: [workout('55555555-5555-4555-8555-555555555555', { updatedAt: 1000 })] } }));
    expect(second).toEqual({ applied: 0, duplicates: 1, keptNewer: 0, invalid: 0 });
    // Two queued entries: the restored new workout and the local workout that stayed newer.
    expect(await outboxCount(db)).toBe(2);
  });
});

