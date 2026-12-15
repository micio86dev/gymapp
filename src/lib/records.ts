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
