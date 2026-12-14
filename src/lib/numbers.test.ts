import { describe, expect, it } from 'vitest';
import { clampRestSeconds, parseNumber, parseSetCount } from './numbers';

describe('parseNumber', () => {
  it('reads decimals with a point or a comma', () => {
    expect(parseNumber('12,5')).toBe(12.5);
    expect(parseNumber(' 82.5 ')).toBe(82.5);
  });
  it('returns null for empty, negative or non-numeric input', () => {
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('   ')).toBeNull();
    expect(parseNumber('-3')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });
});

describe('clampRestSeconds and parseSetCount', () => {
  it('keeps rest at 5 s or more, defaulting to 120 s', () => {
    expect(clampRestSeconds(2)).toBe(5);
    expect(clampRestSeconds(90)).toBe(90);
    expect(clampRestSeconds(Number.NaN)).toBe(120);
  });
  it('keeps set counts at 1 or more, empty as null', () => {
    expect(parseSetCount('')).toBeNull();
    expect(parseSetCount('0')).toBe(1);
    expect(parseSetCount('3')).toBe(3);
    expect(parseSetCount('abc')).toBe(1);
  });
});
