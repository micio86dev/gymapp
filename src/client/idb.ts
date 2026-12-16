import { ENTITY_SCHEMAS } from '../lib/schemas';
import { makeSequence, withNullDefaults } from '../lib/records';

// IndexedDB layer: the device's local source of truth during workouts.
// Every local write updates the record and enqueues it in the outbox in ONE transaction,
// so a refresh, crash or offline period can never leave a change applied but unqueued.

export type EntityName = 'routine' | 'routineExercise' | 'workout' | 'workoutExercise' | 'workoutSet' | 'exerciseDetail';

export const ENTITY_STORE: Record<EntityName, string> = {
  routine: 'routines',
  routineExercise: 'routineExercises',
  workout: 'workouts',
  workoutExercise: 'workoutExercises',
  workoutSet: 'workoutSets',
  exerciseDetail: 'exerciseDetails',
};

export const DATA_STORES = Object.values(ENTITY_STORE);

// Thrown when a local write fails the shared schema. The UI shows a translated message, never `issues`.
export class ValidationError extends Error {
  constructor(public issues: string[]) {
    super('validation failed');
  }
}

export interface SyncRecord {
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  [field: string]: unknown;
}

// One pending record per (entity, id): the newest local state. `seq` orders the queue.
export interface OutboxEntry {
  key: string;
  seq: number;
  entity: EntityName;
  record: SyncRecord;
}

// Records the server refused. They keep their local data and wait for the user to retry or discard them.
export interface DeadLetter extends OutboxEntry {
  error: string;
  failedAt: number;
}

export function openAppDb(name = 'gymapp'): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 4);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      for (const store of DATA_STORES) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('deadLetters')) db.createObjectStore('deadLetters', { keyPath: 'key' });
      // Version 3: one workout is read by its workoutId, not by scanning the whole history on every edit.
      const upgrade = req.transaction;
      if (upgrade) {
        // Version 4: exercise details. An older app version may have moved the cursor past rows it could not store,
        // so the next pull starts from the beginning (applying a record twice is harmless).
        if (event.oldVersion > 0 && event.oldVersion < 4) upgrade.objectStore('meta').delete('cursor');
        for (const store of ['workoutExercises', 'workoutSets']) {
          const os = upgrade.objectStore(store);
          if (!os.indexNames.contains('workoutId')) os.createIndex('workoutId', 'workoutId');
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('database-blocked'));
  });
}

// Runs `fn` inside one transaction. Requests issued by `fn` complete before it commits.
export function runTx<T>(
  db: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => T | Promise<T> | void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
    try {
      const out = fn(tx);
      if (out instanceof Promise) {
        out.then(
          (v) => (result = v),
          (e) => {
            tx.abort();
            reject(e);
          },
        );
      } else {
        result = out as T;
      }
    } catch (e) {
      tx.abort();
      reject(e);
    }
  });
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function readAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return runTx(db, [store], 'readonly', (tx) => req(tx.objectStore(store).getAll() as IDBRequest<T[]>));
}

export function readOne<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
  return runTx(db, [store], 'readonly', (tx) => req(tx.objectStore(store).get(key) as IDBRequest<T | undefined>));
}

// All rows whose indexed field equals `value` (for example one workout's exercises by workoutId).
export function readByIndex<T>(db: IDBDatabase, store: string, index: string, value: string): Promise<T[]> {
  return runTx(db, [store], 'readonly', (tx) => req(tx.objectStore(store).index(index).getAll(value) as IDBRequest<T[]>));
}

const nextSeq = makeSequence();

// Writes the record locally and enqueues it, atomically. `updatedAt` is stamped here.
// The record is validated against the shared schema first: invalid data never reaches the device store.
export function putLocal(db: IDBDatabase, entity: EntityName, record: SyncRecord, now: number = Date.now()): Promise<SyncRecord> {
  const parsed = ENTITY_SCHEMAS[entity].safeParse({ ...withNullDefaults(record), updatedAt: now });
  if (!parsed.success) {
    return Promise.reject(
      new ValidationError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)),
    );
  }
  const stamped = parsed.data as SyncRecord;
  const entry: OutboxEntry = { key: `${entity}:${record.id}`, seq: nextSeq(), entity, record: stamped };
  return runTx(db, [ENTITY_STORE[entity], 'outbox'], 'readwrite', (tx) => {
    tx.objectStore(ENTITY_STORE[entity]).put(stamped);
    tx.objectStore('outbox').put(entry);
    return stamped;
  });
}

// Writes several local records in ONE transaction. Every record is validated first, so when one is invalid nothing
// is written. Used by starting a workout: one transaction for the workout, its exercises and its sets.
export function putLocalMany(
  db: IDBDatabase,
  items: Array<{ entity: EntityName; record: SyncRecord }>,
  now: number = Date.now(),
): Promise<void> {
  const prepared: Array<{ entity: EntityName; key: string; stamped: SyncRecord }> = [];
  for (const { entity, record } of items) {
    const parsed = ENTITY_SCHEMAS[entity].safeParse({ ...withNullDefaults(record), updatedAt: now });
    if (!parsed.success) {
      return Promise.reject(new ValidationError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)));
    }
    prepared.push({ entity, key: `${entity}:${record.id}`, stamped: parsed.data as SyncRecord });
  }
  if (prepared.length === 0) return Promise.resolve();
  const stores = [...new Set(prepared.map((p) => ENTITY_STORE[p.entity])), 'outbox'];
  return runTx(db, stores, 'readwrite', (tx) => {
    for (const p of prepared) {
      tx.objectStore(ENTITY_STORE[p.entity]).put(p.stamped);
      const entry: OutboxEntry = { key: p.key, seq: nextSeq(), entity: p.entity, record: p.stamped };
      tx.objectStore('outbox').put(entry);
    }
  });
}

// Applies a record received from the server with the same last-write-wins rule as the server.
export function applyRemote(db: IDBDatabase, entity: EntityName, input: SyncRecord): Promise<'applied' | 'ignored'> {
  // Validated here too: this function is the device's write boundary for server data.
  const parsed = ENTITY_SCHEMAS[entity].safeParse(input);
  if (!parsed.success) {
    return Promise.reject(new ValidationError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)));
  }
  const record = parsed.data as SyncRecord;
  return runTx(db, [ENTITY_STORE[entity]], 'readwrite', (tx) => {
    const store = tx.objectStore(ENTITY_STORE[entity]);
    return req(store.get(record.id) as IDBRequest<SyncRecord | undefined>).then((local) => {
      if (local && local.updatedAt > record.updatedAt) return 'ignored' as const;
      store.put(record);
      return 'applied' as const;
    });
  });
}

export function outboxCount(db: IDBDatabase): Promise<number> {
  return runTx(db, ['outbox'], 'readonly', (tx) => req(tx.objectStore('outbox').count()));
}

// Oldest pending entries first. The outbox is small, so sorting in memory is fine.
export function readOutbox(db: IDBDatabase, limit = 100): Promise<OutboxEntry[]> {
  return readAll<OutboxEntry>(db, 'outbox').then((all) => all.sort((a, b) => a.seq - b.seq).slice(0, limit));
}

// Removes an outbox entry only if it has not been changed since it was sent.
// A newer local edit (higher seq) stays queued.
export function ackOutbox(db: IDBDatabase, sent: Array<{ key: string; seq: number }>): Promise<void> {
  return runTx(db, ['outbox'], 'readwrite', (tx) => {
    const store = tx.objectStore('outbox');
    for (const s of sent) {
      store.get(s.key).onsuccess = (ev) => {
        const current = (ev.target as IDBRequest<OutboxEntry | undefined>).result;
        if (current && current.seq === s.seq) store.delete(s.key);
      };
    }
  });
}

export function deadLetterCount(db: IDBDatabase): Promise<number> {
  return runTx(db, ['deadLetters'], 'readonly', (tx) => req(tx.objectStore('deadLetters').count()));
}

export function readDeadLetters(db: IDBDatabase): Promise<DeadLetter[]> {
  return readAll<DeadLetter>(db, 'deadLetters');
}

// Moves refused entries out of the outbox so they stop blocking the queue. Only an entry that has not
// been edited since it was sent moves; a newer local edit stays queued.
export function moveToDeadLetters(
  db: IDBDatabase,
  refused: Array<{ entry: OutboxEntry; error: string }>,
  failedAt: number = Date.now(),
): Promise<void> {
  return runTx(db, ['outbox', 'deadLetters'], 'readwrite', (tx) => {
    const outbox = tx.objectStore('outbox');
    const dead = tx.objectStore('deadLetters');
    for (const { entry, error } of refused) {
      outbox.get(entry.key).onsuccess = (ev) => {
        const current = (ev.target as IDBRequest<OutboxEntry | undefined>).result;
        if (!current || current.seq !== entry.seq) return;
        outbox.delete(entry.key);
        dead.put({ ...entry, error, failedAt } satisfies DeadLetter);
      };
    }
  });
}

// Sends a refused entry back to the queue with a fresh sequence number (the user asked for a retry).
// A newer local edit of the same record is already queued under the same key: it supersedes the refused copy,
// so the refused copy is dropped and the edit stays queued. Re-queuing it would overwrite the newer edit.
export function retryDeadLetters(db: IDBDatabase): Promise<void> {
  return runTx(db, ['outbox', 'deadLetters'], 'readwrite', (tx) => {
    const dead = tx.objectStore('deadLetters');
    const outbox = tx.objectStore('outbox');
    dead.getAll().onsuccess = (ev) => {
      for (const d of (ev.target as IDBRequest<DeadLetter[]>).result) {
        const { error: _e, failedAt: _f, ...entry } = d;
        void _e;
        void _f;
        outbox.get(entry.key).onsuccess = (current) => {
          const queued = (current.target as IDBRequest<OutboxEntry | undefined>).result;
          if (!queued) outbox.put({ ...entry, seq: nextSeq() });
          dead.delete(d.key);
        };
      }
    };
  });
}

export function discardDeadLetters(db: IDBDatabase): Promise<void> {
  return runTx(db, ['deadLetters'], 'readwrite', (tx) => {
    tx.objectStore('deadLetters').clear();
  });
}

export function getMeta<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return runTx(db, ['meta'], 'readonly', (tx) => {
    return req(tx.objectStore('meta').get(key) as IDBRequest<{ key: string; value: T } | undefined>).then((row) => row?.value);
  });
}

export function setMeta<T>(db: IDBDatabase, key: string, value: T): Promise<void> {
  return runTx(db, ['meta'], 'readwrite', (tx) => {
    tx.objectStore('meta').put({ key, value });
  });
}

