import { describe, expect, it } from 'vitest';
import { latestGate } from './latest-request';

describe('latestGate', () => {
  it('accepts only the newest request once a newer one has started', () => {
    const gate = latestGate();
    const first = gate.next();
    const second = gate.next();
    expect(gate.isCurrent(first)).toBe(false);
    expect(gate.isCurrent(second)).toBe(true);
  });

  it('keeps the newest request current when an older one finishes last', () => {
    const gate = latestGate();
    const slow = gate.next();
    const fast = gate.next();
    // The fast read finishes first and applies; the slow read finishing afterwards must be ignored.
    expect(gate.isCurrent(fast)).toBe(true);
    expect(gate.isCurrent(slow)).toBe(false);
  });

  it('treats a single request as current, and an id from another gate as stale', () => {
    const gate = latestGate();
    const only = gate.next();
    expect(gate.isCurrent(only)).toBe(true);
    expect(latestGate().isCurrent(only)).toBe(false);
  });
});
