// Latest-request gate: when several asynchronous reads start one after another, only the newest may apply its result.
// Pure: no timers, no DOM. Each `next()` starts a request; `isCurrent(id)` tells whether a finished read is still wanted.
export interface LatestGate {
  next(): number;
  isCurrent(id: number): boolean;
}

export function latestGate(): LatestGate {
  let latest = 0;
  return {
    next: () => ++latest,
    isCurrent: (id) => id === latest,
  };
}
