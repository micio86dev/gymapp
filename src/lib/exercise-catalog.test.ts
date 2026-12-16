import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { artFor } from './exercise-art';
import { exerciseKey } from './exercise-names';
import { CATALOG_EXERCISE_NAMES } from './exercise-catalog';

describe('CATALOG_EXERCISE_NAMES', () => {
  it('every name gets its own drawing, not the muscle-group fallback', () => {
    for (const name of CATALOG_EXERCISE_NAMES) {
      expect(artFor(name).exact, name).toBe(true);
    }
  });

  it('every drawing file exists in public/exercises', () => {
    for (const name of CATALOG_EXERCISE_NAMES) {
      const file = join(process.cwd(), 'public', artFor(name).src);
      expect(existsSync(file), name).toBe(true);
    }
  });

  it('lists each exercise once', () => {
    const keys = CATALOG_EXERCISE_NAMES.map(exerciseKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
