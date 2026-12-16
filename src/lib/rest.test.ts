import { describe, expect, it } from 'vitest';
import { restMsForSet, routineRestSecondsFor } from './rest';

describe('restMsForSet', () => {
  it('uses the routine exercise rest when it is set (Pull-ups 180 s)', () => {
    expect(restMsForSet({ routineRestSeconds: 180, band: null })).toBe(180_000);
  });

  it('uses the routine rest even when a band is recorded', () => {
    expect(restMsForSet({ routineRestSeconds: 150, band: 'red' })).toBe(150_000);
  });

  it('falls back to 150 s for band-assisted work without a routine rest', () => {
    expect(restMsForSet({ routineRestSeconds: null, band: 'red' })).toBe(150_000);
  });

  it('falls back to 120 s for other exercises without a routine rest', () => {
    expect(restMsForSet({ routineRestSeconds: null, band: null })).toBe(120_000);
  });

  it('treats a blank band as no band', () => {
    expect(restMsForSet({ routineRestSeconds: null, band: '   ' })).toBe(120_000);
  });

  it('ignores a non-positive routine rest and uses the fallback', () => {
    expect(restMsForSet({ routineRestSeconds: 0, band: null })).toBe(120_000);
  });

  it('uses the rest set on this workout exercise before the routine rest', () => {
    expect(restMsForSet({ exerciseRestSeconds: 90, routineRestSeconds: 180, band: null })).toBe(90_000);
  });

  it('uses the workout exercise rest for an exercise added during the workout (no routine)', () => {
    expect(restMsForSet({ exerciseRestSeconds: 75, routineRestSeconds: null, band: 'red' })).toBe(75_000);
  });

  it('falls through to the routine rest when the workout exercise rest is unset', () => {
    expect(restMsForSet({ exerciseRestSeconds: null, routineRestSeconds: 180, band: null })).toBe(180_000);
  });

  it('ignores a non-positive workout exercise rest', () => {
    expect(restMsForSet({ exerciseRestSeconds: 0, routineRestSeconds: null, band: null })).toBe(120_000);
  });
});

describe('routineRestSecondsFor', () => {
  const routine = {
    exercises: [
      { name: 'Pull-ups', restSeconds: 180 },
      { name: 'Push-ups', restSeconds: null },
    ],
  };

  it('returns the rest of the exercise with the same name', () => {
    expect(routineRestSecondsFor(routine, 'Pull-ups')).toBe(180);
  });

  it('returns null when the exercise rest is not set', () => {
    expect(routineRestSecondsFor(routine, 'Push-ups')).toBeNull();
  });

  it('returns null when the exercise is not in the routine', () => {
    expect(routineRestSecondsFor(routine, 'Plank')).toBeNull();
  });

  it('returns null when there is no routine (free workout)', () => {
    expect(routineRestSecondsFor(undefined, 'Pull-ups')).toBeNull();
  });
});
