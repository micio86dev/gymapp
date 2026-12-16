import { describe, expect, it } from 'vitest';
import { alive, makeSequence, nextSetPosition, planRestoreRecord, stripSync, withNullDefaults } from './records';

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

describe('planRestoreRecord', () => {
  it('applies a record the device does not have', () => {
    expect(planRestoreRecord(undefined, 5)).toBe('apply');
  });
  it('counts the same version as a duplicate', () => {
    expect(planRestoreRecord(5, 5)).toBe('duplicate');
  });
  it('keeps a newer local copy', () => {
    expect(planRestoreRecord(9, 5)).toBe('keptNewer');
  });
  it('applies an older local copy', () => {
    expect(planRestoreRecord(1, 5)).toBe('apply');
  });
});

describe('alive and stripSync', () => {
  it('keeps only rows that were not soft-deleted', () => {
    expect(alive([{ id: 'a', deletedAt: null }, { id: 'b', deletedAt: 5 }]).map((r) => r.id)).toEqual(['a']);
  });

  it('removes updatedAt and deletedAt and keeps the other fields', () => {
    expect(stripSync({ id: 'a', name: 'Row', updatedAt: 1, deletedAt: null })).toEqual({ id: 'a', name: 'Row' });
  });
});

describe('nextSetPosition', () => {
  it('is 0 for an exercise with no sets', () => {
    expect(nextSetPosition([])).toBe(0);
  });

  it('is one after the highest position, so a gap is not reused', () => {
    expect(nextSetPosition([{ position: 0 }, { position: 2 }])).toBe(3);
  });
});
