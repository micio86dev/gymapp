import { describe, expect, it } from 'vitest';
import { makeSequence, withNullDefaults } from './records';

describe('withNullDefaults', () => {
  it('turns missing optional fields into null and keeps real values', () => {
    const out = withNullDefaults<Record<string, unknown>>({ id: 'a', notes: undefined, name: 'Pull-ups', reps: 0 });
    expect(out).toEqual({ id: 'a', notes: null, name: 'Pull-ups', reps: 0 });
  });

  it('does not mutate its input', () => {
    const input = { notes: undefined as undefined | null };
    withNullDefaults(input);
    expect(input.notes).toBeUndefined();
  });
});

describe('makeSequence', () => {
  it('orders writes that happen in the same millisecond', () => {
    const next = makeSequence(() => 100);
    const a = next();
    const b = next();
    expect(b).toBeGreaterThan(a);
  });

  it('never goes backwards, even when the clock steps back', () => {
    let now = 500;
    const next = makeSequence(() => now);
    const first = next();
    now = 100;
    expect(next()).toBeGreaterThan(first);
  });

  it('a later clock tick always sorts after an earlier one', () => {
    let now = 100;
    const next = makeSequence(() => now);
    const early = next();
    now = 101;
    expect(next()).toBeGreaterThan(early);
  });
});
