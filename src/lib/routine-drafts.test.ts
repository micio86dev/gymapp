import { describe, expect, it } from 'vitest';
import { duplicateItem, moveItem, parseTargetSets } from './routine-drafts';

describe('moveItem', () => {
  it('swaps an item with its neighbour in either direction', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
  });
  it('leaves the list unchanged at the ends', () => {
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
  it('does not mutate its input', () => {
    const input = ['a', 'b'];
    moveItem(input, 0, 1);
    expect(input).toEqual(['a', 'b']);
  });
});

describe('duplicateItem', () => {
  it('inserts an independent copy right after the original', () => {
    const original = { name: 'Cable fly', targetSets: 3 };
    const out = duplicateItem([original, { name: 'Curl', targetSets: 3 }], 0);
    expect(out.map((e) => e.name)).toEqual(['Cable fly', 'Cable fly', 'Curl']);
    expect(out[1]).not.toBe(original);
    out[1].targetSets = 5;
    expect(original.targetSets).toBe(3);
  });
  it('the copy has no id, so saving it cannot overwrite the original row', () => {
    const out = duplicateItem([{ id: 'row-1', name: 'Pull-ups' }], 0);
    expect(out[1]).not.toHaveProperty('id');
    expect(out[0]).toHaveProperty('id', 'row-1');
  });
  it('ignores an out-of-range index', () => {
    expect(duplicateItem([{ n: 'a' }], 4)).toEqual([{ n: 'a' }]);
  });
});

describe('parseTargetSets', () => {
  it('accepts whole numbers from 1 to 50', () => {
    expect(parseTargetSets('3')).toBe(3);
    expect(parseTargetSets(' 50 ')).toBe(50);
  });
  it('rejects empty, zero, fractions and values above 50', () => {
    expect(parseTargetSets('')).toBeNull();
    expect(parseTargetSets('0')).toBeNull();
    expect(parseTargetSets('2.5')).toBeNull();
    expect(parseTargetSets('51')).toBeNull();
  });
});
