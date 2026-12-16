// Pure record helpers shared by the device store. No DOM, database or network access.

// A missing optional field means "no value" (JSON semantics): undefined becomes null.
export function withNullDefaults<T extends object>(record: T): T {
  const out = { ...record } as Record<string, unknown>;
  for (const key of Object.keys(out)) if (out[key] === undefined) out[key] = null;
  return out as T;
}

// Strictly increasing outbox sequence: clock in milliseconds times 1000, never lower than the previous value.
// Writes in the same millisecond (or after a clock step back) still get a larger number. The clock is injected.
export function makeSequence(clock: () => number = () => Date.now()): () => number {
  let last = 0;
  return () => {
    last = Math.max(last + 1, clock() * 1000);
    return last;
  };
}

// Backup restore rule (last write wins): a record already on the device at the same version is a duplicate,
// a newer local copy is kept, anything else is applied.
export type RestoreDecision = 'duplicate' | 'keptNewer' | 'apply';

export function planRestoreRecord(localUpdatedAt: number | undefined, incomingUpdatedAt: number): RestoreDecision {
  if (localUpdatedAt === undefined) return 'apply';
  if (localUpdatedAt === incomingUpdatedAt) return 'duplicate';
  if (localUpdatedAt > incomingUpdatedAt) return 'keptNewer';
  return 'apply';
}

// Rows that were not soft-deleted.
export function alive<T extends { deletedAt: number | null }>(rows: T[]): T[] {
  return rows.filter((r) => r.deletedAt === null);
}

// The row without its sync columns (updatedAt, deletedAt), as the views show it.
export function stripSync<T extends object>(row: T): T {
  const { updatedAt: _u, deletedAt: _d, ...rest } = row as T & { updatedAt?: unknown; deletedAt?: unknown };
  void _u;
  void _d;
  return rest as T;
}

// The position for a new set: one after the highest live position. Live positions stay unique; a gap left by a
// deleted set in the middle is not reused, but a deleted last set makes its position available again.
export function nextSetPosition(sets: readonly { position: number }[]): number {
  return sets.reduce((max, s) => Math.max(max, s.position + 1), 0);
}
