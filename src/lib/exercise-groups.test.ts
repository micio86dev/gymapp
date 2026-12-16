import { describe, expect, it } from 'vitest';
import { exercisesInGroup, MUSCLE_GROUP_ORDER } from './exercise-groups';

describe('MUSCLE_GROUP_ORDER', () => {
  it('lists every group once, with the fallback last', () => {
    expect(MUSCLE_GROUP_ORDER).toEqual(['chest', 'back', 'shoulders', 'arms', 'legs', 'core', 'general']);
  });
});

describe('exercisesInGroup', () => {
  it('returns the catalog exercises of one group only', () => {
    const chest = exercisesInGroup('chest', []);
    expect(chest).toContain('Cable fly');
    expect(chest).toContain('Chest press');
    expect(chest).not.toContain('Plank');
    expect(chest).not.toContain('Pull-ups');
  });

  it('shows the spelling the user already uses, once per exercise', () => {
    const chest = exercisesInGroup('chest', ['Bench press']);
    expect(chest[0]).toBe('Bench press');
    expect(chest.filter((n) => n.toLowerCase().includes('bench'))).toEqual(['Bench press', 'Dumbbell bench press']);
  });

  it('puts the user exercises of a group in front of the catalog ones', () => {
    const back = exercisesInGroup('back', ['Bent-over row']);
    expect(back[0]).toBe('Bent-over row');
  });

  it('a group with no exercise returns an empty list', () => {
    expect(exercisesInGroup('general', [], ['Plank'])).toEqual([]);
  });
});
