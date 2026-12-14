import { ENTITY_SCHEMAS, pullResponseSchema, syncResponseSchema, type EntityName as SchemaEntity } from '../lib/schemas';
import {
  ackOutbox,
  applyRemote,
  getMeta,
  outboxCount,
  readOutbox,
  setMeta,
  type EntityName,
} from './idb';

export type SyncState = 'offline' | 'pending' | 'syncing' | 'synced' | 'error' | 'signed-out' | 'idle';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  // Server error text (technical), shown only in the error state
  lastError: string | null;
  // Records the server rejected in the last run; the UI translates the notice
  rejected: number;
  lastSyncedAt: number | null;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const BATCH_SIZE = 100;
const ENTITIES: EntityName[] = ['routine', 'routineExercise', 'workout', 'workoutExercise', 'workoutSet'];

// Sync engine: flushes the outbox to POST /api/sync and pulls changes with GET /api/sync/pull.
// Offline is not an error: entries stay queued and go out on the next run.
export class SyncEngine {
  private running: Promise<void> | null = null;
  private rejected = 0;
  private status: SyncStatus = { state: 'idle', pending: 0, lastError: null, rejected: 0, lastSyncedAt: null };
  private listeners = new Set<(s: SyncStatus) => void>();

  constructor(
    private db: IDBDatabase,
    private fetchFn: FetchLike = (i, init) => fetch(i, init),
    private isOnline: () => boolean = () => (typeof navigator === 'undefined' ? true : navigator.onLine),
  ) {}

  subscribe(fn: (s: SyncStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  private set(partial: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...partial };
    for (const l of this.listeners) l(this.status);
  }

  // Runs flush then pull. Concurrent calls share the same run.
  sync(): Promise<void> {
    if (!this.running) {
      this.running = this.runOnce().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  private async runOnce(): Promise<void> {
    const pending = await outboxCount(this.db);
    if (!this.isOnline()) {
      this.set({ state: 'offline', pending });
      return;
    }
    this.set({ state: 'syncing', pending });
    this.rejected = 0;
    try {
      await this.flush();
      await this.pull();
      const left = await outboxCount(this.db);
      this.set({
        state: left > 0 ? 'pending' : 'synced',
        pending: left,
        lastError: null,
        rejected: this.rejected,
        lastSyncedAt: Date.now(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === 'SIGNED_OUT') {
        this.set({ state: 'signed-out', lastError: null });
        return;
      }
      const left = await outboxCount(this.db);
      // A network failure (fetch rejects with TypeError) means offline, not an error to fix.
      const offline = !this.isOnline() || err instanceof TypeError;
      this.set({
        state: offline ? 'offline' : 'error',
        pending: left,
        lastError: offline ? null : message,
        rejected: this.rejected,
      });
    }
  }

  // Sends queued records in batches. Only acknowledged entries are removed from the outbox.
  async flush(): Promise<void> {
    for (;;) {
      const batch = await readOutbox(this.db, BATCH_SIZE);
      if (batch.length === 0) return;

      const response = await this.fetchFn('/api/sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          ops: batch.map((e) => ({ entity: e.entity, record: e.record })),
        }),
      });
      if (response.status === 401) throw new Error('SIGNED_OUT');
      if (!response.ok) throw new Error(`sync upload failed (HTTP ${response.status})`);

      const parsedBody = syncResponseSchema.safeParse(await response.json());
      if (!parsedBody.success) throw new Error('sync upload: unexpected server response');
      const body = parsedBody.data;

      // Invalid records would block the queue forever: drop them but report them to the user.
      const invalid = body.results.filter((r) => r.status === 'invalid');
      const toAck = batch.map((e) => ({ key: e.key, seq: e.seq }));
      await ackOutbox(this.db, toAck);
      if (invalid.length > 0) {
        this.rejected += invalid.length;
        this.set({ rejected: this.rejected });
      }

      if (batch.length < BATCH_SIZE) return;
    }
  }

  // Pulls changes since the stored cursor and applies them with last-write-wins.
  async pull(): Promise<void> {
    const since = (await getMeta<number>(this.db, 'cursor')) ?? 0;
    const response = await this.fetchFn(`/api/sync/pull?since=${since}`, { credentials: 'same-origin' });
    if (response.status === 401) throw new Error('SIGNED_OUT');
    if (!response.ok) throw new Error(`sync download failed (HTTP ${response.status})`);

    const parsedBody = pullResponseSchema.safeParse(await response.json());
    if (!parsedBody.success) throw new Error('sync download: unexpected server response');
    const body = parsedBody.data;
    for (const entity of ENTITIES) {
      for (const raw of body.records[entity] ?? []) {
        // Each pulled record is validated for its entity before it is written to the device.
        const checked = ENTITY_SCHEMAS[entity as SchemaEntity].safeParse(raw);
        if (!checked.success) {
          this.rejected++;
          continue;
        }
        await applyRemote(this.db, entity, checked.data);
      }
    }
    // The cursor is the server's clock, so device clock skew does not skip changes.
    await setMeta(this.db, 'cursor', body.serverTime);
  }
}

// Starts automatic sync: after local writes (debounced), when back online, when the app
// becomes visible again and on a 30 s heartbeat while the app is open.
export function startAutoSync(engine: SyncEngine, onlineEvents: EventTarget = window): () => void {
  let timer: number | undefined;
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void engine.sync(), 800);
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') schedule();
  };
  onlineEvents.addEventListener('online', schedule);
  document.addEventListener('visibilitychange', onVisible);
  const heartbeat = window.setInterval(() => void engine.sync(), 30_000);
  schedule();
  return () => {
    window.clearTimeout(timer);
    window.clearInterval(heartbeat);
    onlineEvents.removeEventListener('online', schedule);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
