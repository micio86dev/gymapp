import { describe, expect, it } from 'vitest';
import { sameExercisePlan } from './routine-release';

const line = (name: string, sets: number | null, reps: string | null) => ({ name, targetSets: sets, targetReps: reps });

describe('sameExercisePlan', () => {
  it('is true for the same exercises, order, sets and reps', () => {
    expect(sameExercisePlan([line('Pull-ups', 3, '1')], [line('Pull-ups', 3, '1')])).toBe(true);
  });
  it('treats a missing and a null value as the same', () => {
    expect(sameExercisePlan([{ name: 'Plank', targetSets: 3, targetReps: undefined }], [line('Plank', 3, null)])).toBe(true);
  });
  it('is false when a line, its order, its sets or its reps differ', () => {
    const wanted = [line('Pull-ups', 3, '1'), line('Cable curl', 3, '12-16')];
    expect(sameExercisePlan([line('Pull-ups', 3, '1')], wanted)).toBe(false);
    expect(sameExercisePlan([wanted[1], wanted[0]], wanted)).toBe(false);
    expect(sameExercisePlan([line('Pull-ups', 4, '1'), wanted[1]], wanted)).toBe(false);
    expect(sameExercisePlan([line('Pull-ups', 3, '2'), wanted[1]], wanted)).toBe(false);
  });
});
