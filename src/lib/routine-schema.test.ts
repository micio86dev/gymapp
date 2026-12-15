import { describe, expect, it } from 'vitest';
import { routineExerciseSchema, setInputSchema } from './schemas';

const base = {
  id: '44444444-4444-4444-8444-444444444444',
  routineId: '55555555-5555-4555-8555-555555555555',
  name: 'Cable fly',
  position: 0,
  targetSets: 3,
  targetReps: '11-16',
  notes: null,
  updatedAt: 1,
  deletedAt: null,
};

describe('routineExerciseSchema planning fields', () => {
  it('accepts a record written before the fields existed', () => {
    expect(routineExerciseSchema.safeParse(base).success).toBe(true);
  });
  it('accepts the new fields when they are valid', () => {
    expect(routineExerciseSchema.safeParse({ ...base, restSeconds: 120, suggestedWeightKg: 22.5, band: 'green' }).success).toBe(true);
  });
  it('rejects out-of-range rest and a band that is too long', () => {
    expect(routineExerciseSchema.safeParse({ ...base, restSeconds: 0 }).success).toBe(false);
    expect(routineExerciseSchema.safeParse({ ...base, band: 'x'.repeat(61) }).success).toBe(false);
  });
});

describe('setInputSchema assistance', () => {
  it('an empty assistance is refused, so the stored value is never an empty string', () => {
    expect(setInputSchema.safeParse({ assistance: '' }).success).toBe(false);
    expect(setInputSchema.safeParse({ assistance: null }).success).toBe(true);
  });
});
