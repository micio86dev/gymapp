import { describe, expect, it } from 'vitest';
import { exercisesAvailableInGroup, isAlreadyIn } from './exercise-availability';

describe('exercisesAvailableInGroup', () => {
  it('hides exercises already in the routine or workout, whatever the spelling', () => {
    const chest = exercisesAvailableInGroup('chest', [], ['Cable Fly']);
    expect(chest).not.toContain('Cable fly');
    expect(chest).toContain('Chest press');
  });

  it('keeps the rest of the group when nothing is excluded', () => {
    expect(exercisesAvailableInGroup('chest', [], [])).toContain('Cable fly');
  });

  it('returns nothing when every exercise of the group is already in use', () => {
    expect(exercisesAvailableInGroup('general', [], ['Dead hang'])).toEqual([]);
  });
});

describe('isAlreadyIn', () => {
  it('matches by exercise key, so spacing, case and punctuation do not create a duplicate', () => {
    expect(isAlreadyIn('pull ups', ['Pull-ups'])).toBe(true);
    expect(isAlreadyIn('Plank', ['Pull-ups'])).toBe(false);
  });
});
