import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  GYM_DAY_REQUIRED_COLUMNS,
  apiTokenSchema,
  gymDayHeaderSchema,
  routineInputSchema,
  setInputSchema,
  tokenNameSchema,
  uuidSchema,
} from './schemas';

describe('routine input', () => {
  it('trims the name and rejects an empty one', () => {
    expect(routineInputSchema.parse({ name: '  Push  ' }).name).toBe('Push');
    expect(routineInputSchema.safeParse({ name: '   ' }).success).toBe(false);
  });
});

describe('sets', () => {
  it('bounds weights and reps', () => {
    expect(setInputSchema.safeParse({ weightKg: 1001 }).success).toBe(false);
    expect(setInputSchema.safeParse({ reps: -1 }).success).toBe(false);
    expect(setInputSchema.safeParse({ weightKg: 62.5, reps: 8 }).success).toBe(true);
  });
});

describe('tokens and ids', () => {
  it('accepts only the gym_ token shape', () => {
    expect(apiTokenSchema.safeParse(`gym_${'a'.repeat(43)}`).success).toBe(true);
    expect(apiTokenSchema.safeParse('gym_short').success).toBe(false);
    expect(apiTokenSchema.safeParse('other_' + 'a'.repeat(43)).success).toBe(false);
  });

  it('requires a non-empty token name', () => {
    expect(tokenNameSchema.safeParse({ name: '' }).success).toBe(false);
    expect(tokenNameSchema.parse({ name: ' muse ' }).name).toBe('muse');
  });

  it('path ids must be UUIDs', () => {
    expect(uuidSchema.safeParse(randomUUID()).success).toBe(true);
    expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
  });
});

describe('Gym Day header', () => {
  it('requires every documented column, in any order', () => {
    const header = [...GYM_DAY_REQUIRED_COLUMNS].reverse();
    expect(gymDayHeaderSchema.safeParse(header).success).toBe(true);
    expect(gymDayHeaderSchema.safeParse(header.slice(1)).success).toBe(false);
  });
});
