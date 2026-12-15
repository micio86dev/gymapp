import { describe, expect, it } from 'vitest';
import { exerciseGroups, exerciseKey } from './exercise-names';

describe('exerciseKey', () => {
  it('treats case, spaces, hyphens and plural -ups as the same exercise', () => {
    const key = exerciseKey('Pull-ups');
    expect(exerciseKey('pull-up')).toBe(key);
    expect(exerciseKey('Pull Ups')).toBe(key);
    expect(exerciseKey('pullups')).toBe(key);
    expect(exerciseKey('  PULL-UPS ')).toBe(key);
    expect(exerciseKey('Trazioni alla sbarra (Pull ups)')).toBe(key);
    expect(exerciseKey('Trazioni alla sbarra')).toBe(key);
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

describe('exerciseGroups', () => {
  it('merges near-duplicate names into one group, labelled with the most used spelling', () => {
    const groups = exerciseGroups([
      'Pike push up',
      'Pike pushup',
      'Pike push up',
      'Squat jump',
      'Squat Jump',
      'Plank',
      'Plank hold',
      'Trazioni alla sbarra (Pull ups)',
      'Pull-ups',
      'Pull-ups',
    ]);
    const byKey = new Map(groups.map((g) => [exerciseKey(g.label), g]));
    expect(groups).toHaveLength(4);
    expect(byKey.get(exerciseKey('Pike push up'))!.label).toBe('Pike push up');
    expect(byKey.get(exerciseKey('Pike push up'))!.names.sort()).toEqual(['Pike push up', 'Pike pushup'].sort());
    expect(byKey.get(exerciseKey('Plank'))!.names).toEqual(expect.arrayContaining(['Plank', 'Plank hold']));
    expect(byKey.get(exerciseKey('Pull-ups'))!.label).toBe('Pull-ups');
    expect(byKey.get(exerciseKey('Pull-ups'))!.names).toContain('Trazioni alla sbarra (Pull ups)');
  });

  it('keeps genuinely different exercises apart and sorts the labels', () => {
    const groups = exerciseGroups(['Pull-up negatives', 'Pull-ups', 'Chest press']);
    expect(groups.map((g) => g.label)).toEqual(['Chest press', 'Pull-up negatives', 'Pull-ups']);
  });

  it('is empty for an empty list and never drops a name', () => {
    expect(exerciseGroups([])).toEqual([]);
    const names = ['a b', 'A-B', 'c'];
    const flat = exerciseGroups(names).flatMap((g) => g.names).sort();
    expect(flat).toEqual([...names].sort());
  });
});
