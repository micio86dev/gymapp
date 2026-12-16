import { backoffDelay, type SyncState } from '../lib/sync-state';
import { ENTITY_SCHEMAS, pullResponseSchema, syncResponseSchema, type EntityName as SchemaEntity } from '../lib/schemas';
import {
  ackOutbox,
  applyRemote,
  deadLetterCount,
  getMeta,
  moveToDeadLetters,
  outboxCount,
  readOutbox,
  setMeta,
  type EntityName,
  type OutboxEntry,
} from './idb';

export type { SyncState };

export interface SyncStatus {
  state: SyncState;
  // Queued records not yet confirmed by the server
  pending: number;
  // Records the server refused; they are kept on the device in the dead-letter store
  deadLetters: number;
  // Server error text (technical), shown only in the error state
  lastError: string | null;
  // Records refused during the last run
  rejected: number;
  lastSyncedAt: number | null;
  // Epoch ms before which automatic runs wait (exponential backoff after transient failures)
  retryAt: number | null;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const BATCH_SIZE = 100;
// Statuses that mean the request itself is refused (bad body or record). Retrying the same body cannot help,
// so the batch is split until the offending record is isolated.
const REFUSED_STATUSES = new Set([400, 413, 422]);
const ENTITIES: EntityName[] = ['routine', 'routineExercise', 'workout', 'workoutExercise', 'workoutSet', 'exerciseDetail'];

export { backoffDelay };

// Sync engine: flushes the outbox to POST /api/sync and pulls changes with GET /api/sync/pull.
// Offline is not an error: entries stay queued and go out on the next run.
// Entries leave the outbox only when the server confirms them or refuses them (dead letters).
// Transient failures (network, 5xx, 429) keep everything queued and back off exponentially.
export class SyncEngine {
  private running: Promise<void> | null = null;
  private rejected = 0;
  private failures = 0;
  private retryAt: number | null = null;
  private status: SyncStatus = {
    state: 'idle',
    pending: 0,
    deadLetters: 0,
    lastError: null,
    rejected: 0,
    lastSyncedAt: null,
    retryAt: null,
  };
  private listeners = new Set<(s: SyncStatus) => void>();

  constructor(
    private db: IDBDatabase,
    private fetchFn: FetchLike = (i, init) => fetch(i, init),
    private isOnline: () => boolean = () => (typeof navigator === 'undefined' ? true : navigator.onLine),
    private now: () => number = () => Date.now(),
  ) {}

  subscribe(fn: (s: SyncStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  // Reads the queue and dead-letter counts from IndexedDB without any network call, so the indicator shows the real
  // queue right after a reload (before the first run). Does nothing once a run has started or finished.
  async prime(): Promise<void> {
    if (this.running || this.status.state !== 'idle') return;
    this.set(await this.counts());
  }

  private set(partial: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...partial };
    for (const l of this.listeners) l(this.status);
  }

  // Runs flush then pull. Concurrent calls share the same run. Automatic calls respect the backoff
  // window; a forced call (the user pressed sync) always runs.
  sync(options: { force?: boolean } = {}): Promise<void> {
    if (this.running) return this.running;
    if (!options.force && this.retryAt !== null && this.now() < this.retryAt) return Promise.resolve();
    this.running = this.runOnce().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async counts(): Promise<{ pending: number; deadLetters: number }> {
    const [pending, deadLetters] = await Promise.all([outboxCount(this.db), deadLetterCount(this.db)]);
    return { pending, deadLetters };
  }

  private async runOnce(): Promise<void> {
    const before = await this.counts();
    if (!this.isOnline()) {
      this.set({ state: 'offline', ...before });
      return;
    }
    this.set({ state: 'syncing', ...before });
    this.rejected = 0;
    try {
      await this.flush();
      await this.pull();
      const after = await this.counts();
      this.failures = 0;
      this.retryAt = null;
      this.set({
        state: after.pending > 0 ? 'pending' : 'synced',
        ...after,
        lastError: null,
        rejected: this.rejected,
        lastSyncedAt: this.now(),
        retryAt: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === 'SIGNED_OUT') {
        this.set({ state: 'signed-out', lastError: null, retryAt: null });
        return;
      }
      const counts = await this.counts();
      // A network failure (fetch rejects with TypeError) means offline, not an error to fix.
      const offline = !this.isOnline() || err instanceof TypeError;
      if (offline) {
        this.set({ state: 'offline', ...counts, lastError: null, rejected: this.rejected });
        return;
      }
      this.failures++;
      this.retryAt = this.now() + backoffDelay(this.failures);
      this.set({ state: 'error', ...counts, lastError: message, rejected: this.rejected, retryAt: this.retryAt });
    }
  }

  // Sends queued records in batches. Confirmed entries are acknowledged; refused ones become dead letters.
  async flush(): Promise<void> {
    for (;;) {
      const batch = await readOutbox(this.db, BATCH_SIZE);
      if (batch.length === 0) return;
      await this.deliver(batch);
      if (batch.length < BATCH_SIZE) return;
    }
  }

  // Delivers one batch. A refused batch is split in halves; a single refused record is dead-lettered,
  // so one bad record can never block the rest of the queue.
  private async deliver(batch: OutboxEntry[]): Promise<void> {
    const response = await this.fetchFn('/api/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ ops: batch.map((e) => ({ entity: e.entity, record: e.record })) }),
    });
    if (response.status === 401) throw new Error('SIGNED_OUT');

    if (response.ok) {
      const parsedBody = syncResponseSchema.safeParse(await response.json());
      if (!parsedBody.success) throw new Error('sync upload: unexpected server response');
      const results = parsedBody.data.results;
      // The server answers in the order it received the operations.
      if (results.length !== batch.length) throw new Error('sync upload: result count mismatch');

      const confirmed: Array<{ key: string; seq: number }> = [];
      const refused: Array<{ entry: OutboxEntry; error: string }> = [];
      batch.forEach((entry, i) => {
        const result = results[i];
        if (result.status === 'invalid') refused.push({ entry, error: result.error ?? 'invalid record' });
        else confirmed.push({ key: entry.key, seq: entry.seq });
      });
      await ackOutbox(this.db, confirmed);
      if (refused.length > 0) {
        await moveToDeadLetters(this.db, refused);
        this.rejected += refused.length;
      }
      return;
    }

    if (REFUSED_STATUSES.has(response.status)) {
      if (batch.length === 1) {
        await moveToDeadLetters(this.db, [{ entry: batch[0], error: `HTTP ${response.status}` }]);
        this.rejected++;
        return;
      }
      const middle = Math.ceil(batch.length / 2);
      await this.deliver(batch.slice(0, middle));
      await this.deliver(batch.slice(middle));
      return;
    }

    // Server or gateway trouble: nothing is acknowledged, so the same batch is retried later.
    throw new Error(`sync upload failed (HTTP ${response.status})`);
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
  const onOnline = () => void engine.sync({ force: true });
  onlineEvents.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);
  const heartbeat = window.setInterval(() => void engine.sync(), 30_000);
  schedule();
  return () => {
    window.clearTimeout(timer);
    window.clearInterval(heartbeat);
    onlineEvents.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
