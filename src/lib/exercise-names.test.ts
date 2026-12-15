import { describe, expect, it } from 'vitest';
import { duplicateReport, exerciseGroups, exerciseKey, formatDuplicateReport, nearDuplicateOf } from './exercise-names';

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

describe('nearDuplicateOf', () => {
  it('suggests the spelling already in use when a new name is a near duplicate of it', () => {
    expect(nearDuplicateOf('Pike pushup', ['Pike push up', 'Plank'])).toBe('Pike push up');
    expect(nearDuplicateOf('squat JUMP', ['Squat jump'])).toBe('Squat jump');
    expect(nearDuplicateOf('Trazioni alla sbarra', ['Pull-ups'])).toBe('Pull-ups');
  });

  it('returns null for the same spelling and for genuinely new exercises', () => {
    expect(nearDuplicateOf('Pull-ups', ['Pull-ups'])).toBeNull();
    expect(nearDuplicateOf('Pull-up negatives', ['Pull-ups'])).toBeNull();
    expect(nearDuplicateOf('Face pull', [])).toBeNull();
  });

  it('prefers the spelling used most often when several near duplicates exist', () => {
    expect(nearDuplicateOf('PLANK HOLD', ['Plank', 'Plank', 'Plank hold'])).toBe('Plank');
  });
});

describe('duplicateReport', () => {
  it('lists only the groups with more than one spelling, with the sets behind each spelling', () => {
    const report = duplicateReport([
      { name: 'Pike push up', sets: 22 },
      { name: 'Pike pushup', sets: 36 },
      { name: 'Plank', sets: 45 },
      { name: 'Plank hold', sets: 3 },
      { name: 'Chest press', sets: 10 },
    ]);
    expect(report.exerciseCount).toBe(3);
    expect(report.spellingCount).toBe(5);
    expect(report.groups.map((g) => g.key)).toEqual([exerciseKey('Pike push up'), exerciseKey('Plank')]);
    expect(report.setsBySpelling.get('Pike pushup')).toBe(36);
  });

  it('counts a spelling with no sets as a name, and reports nothing when nothing is duplicated', () => {
    const report = duplicateReport([{ name: 'Dead hang', sets: 0 }, { name: 'Pull-ups', sets: 4 }]);
    expect(report.groups).toEqual([]);
    expect(report.exerciseCount).toBe(2);
  });
});

describe('exerciseKey edge cases', () => {
  it('does not read inherited properties: a name such as "constructor" is a plain key', () => {
    expect(exerciseKey('constructor')).toBe('constructor');
    expect(exerciseKey('toString')).toBe('tostring');
  });

  it('keeps names with no Latin letters apart instead of merging them under one empty key', () => {
    expect(exerciseKey('日本語')).not.toBe(exerciseKey('韓国語'));
    expect(exerciseKey('日本語')).not.toBe('');
    expect(exerciseGroups(['日本語', '韓国語'])).toHaveLength(2);
  });
});

describe('formatDuplicateReport', () => {
  it('prints the counts, each near-duplicate group with its sets, and that nothing was changed', () => {
    const lines = formatDuplicateReport(
      duplicateReport([
        { name: 'Plank', sets: 45 },
        { name: 'Plank hold', sets: 3 },
      ]),
    );
    expect(lines[0]).toBe('Exercise names: 2 spellings, 1 exercises.');
    expect(lines[1]).toBe('Near-duplicate groups: 1.');
    expect(lines).toContain('  - "Plank": 45 sets');
    expect(lines).toContain('  - "Plank hold": 3 sets');
    expect(lines.at(-1)).toMatch(/^No data was changed/);
  });

  it('prints no group lines when nothing is duplicated', () => {
    const lines = formatDuplicateReport(duplicateReport([{ name: 'Pull-ups', sets: 4 }]));
    expect(lines[1]).toBe('Near-duplicate groups: 0.');
    expect(lines.some((l) => l.startsWith('  - '))).toBe(false);
  });
});
