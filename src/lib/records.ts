// Pure record helpers shared by the device store. No DOM, database or network access.

// A missing optional field means "no value" (JSON semantics): undefined becomes null.
export function withNullDefaults<T extends object>(record: T): T {
  const out = { ...record } as Record<string, unknown>;
  for (const key of Object.keys(out)) if (out[key] === undefined) out[key] = null;
  return out as T;
}

// Monotonic outbox sequence: millisecond clock times 1000 plus a rolling counter, so entries written in the
// same millisecond still order by write. The clock is injected to keep the rule testable.
export function makeSequence(clock: () => number = () => Date.now()): () => number {
  let counter = 0;
  return () => {
    counter = (counter + 1) % 1000;
    return clock() * 1000 + counter;
  };
}
