import { describe, expect, it } from 'vitest';
import { exerciseKey } from './exercise-names';

describe('exerciseKey', () => {
  it('treats case, spaces, hyphens and plural -ups as the same exercise', () => {
    const key = exerciseKey('Pull-ups');
    expect(exerciseKey('pull-up')).toBe(key);
    expect(exerciseKey('Pull Ups')).toBe(key);
    expect(exerciseKey('pullups')).toBe(key);
    expect(exerciseKey('  PULL-UPS ')).toBe(key);
  });

  it('merges spacing and pushup variants', () => {
    expect(exerciseKey('Pike push up')).toBe(exerciseKey('Pike pushup'));
    expect(exerciseKey('Squat jump')).toBe(exerciseKey('Squat Jump'));
  });

  it('keeps different exercises apart, even when one name contains the other', () => {
    expect(exerciseKey('Pull-up negatives')).not.toBe(exerciseKey('Pull-ups'));
    expect(exerciseKey('Band-assisted pull-ups')).not.toBe(exerciseKey('Pull-ups'));
    expect(exerciseKey('Scapular pull-ups')).not.toBe(exerciseKey('Pull-ups'));
  });

  it('applies the named aliases (Plank hold is Plank)', () => {
    expect(exerciseKey('Plank hold')).toBe(exerciseKey('Plank'));
  });
});
