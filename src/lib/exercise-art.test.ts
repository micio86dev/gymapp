import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { artFor, compactName, groupFor, ILLUSTRATION_FILES } from './exercise-art';
import { CASA_ROUTINES } from '../server/casa';
import { SEED_ROUTINES } from './seed-data';

describe('artFor', () => {
  it('synonyms and case or spacing differences reach the same drawing', () => {
    expect(artFor('Pull-ups').src).toBe('/exercises/pull-ups.svg');
    expect(artFor('pull ups').src).toBe('/exercises/pull-ups.svg');
    expect(artFor('TRAZIONI').src).toBe('/exercises/pull-ups.svg');
    expect(artFor('Reverse-grip lat pulldown').src).toBe('/exercises/reverse-grip-lat-pulldown.svg');
  });
  it('accents are ignored', () => {
    expect(compactName('Trazioni con élastico')).toBe('trazioniconelastico');
    expect(artFor('Trazioni con élastico').exact).toBe(true);
  });
  it('an unknown exercise gets its muscle-group fallback, not a broken image', () => {
    const art = artFor('Glute bridge machine');
    expect(art.exact).toBe(false);
    expect(art.src).toBe('/exercises/group-legs.svg');
  });
  it('an unrecognised name with no clear group gets the general fallback', () => {
    expect(artFor('Mystery move')).toEqual({ src: '/exercises/group-general.svg', group: 'general', exact: false });
  });
  it('names that match Object.prototype keys get the fallback, not a function as a source', () => {
    for (const name of ['Constructor', 'toString', 'hasOwnProperty']) {
      const art = artFor(name);
      expect(art.exact, name).toBe(false);
      expect(typeof art.src, name).toBe('string');
    }
  });
  it('group keywords choose the fallback', () => {
    expect(groupFor('Cable curl variant')).toBe('arms');
    expect(groupFor('Incline press')).toBe('chest');
    expect(groupFor('Ab wheel')).toBe('core');
  });
  it('the common confusions resolve to the right group', () => {
    expect(groupFor('Shoulder press')).toBe('shoulders');
    expect(groupFor('Overhead press')).toBe('shoulders');
    expect(groupFor('Lateral raise')).toBe('shoulders');
    expect(groupFor('Triceps pushdown')).toBe('arms');
    expect(groupFor('Seated row')).toBe('back');
    expect(groupFor('Dumbbell bench press')).toBe('chest');
  });
});

// Every exercise name used by the core routines (Casa 1, Casa 2, Day 1-3), taken from their definitions.
const CORE_NAMES: string[] = [
  ...new Set([
    ...CASA_ROUTINES.flatMap((r) => r.exercises.map((e) => e.name)),
    ...SEED_ROUTINES.flatMap((r) => r.exercises.map((e) => e.name)),
  ]),
];

describe('core routine illustrations', () => {
  it('reads the five routines (Casa 1, Casa 2, Day 1-3) and their exercise names', () => {
    expect(CASA_ROUTINES.map((r) => r.name)).toEqual(['Casa 1', 'Casa 2']);
    expect(SEED_ROUTINES.map((r) => r.name)).toEqual(['Day 1', 'Day 2', 'Day 3']);
    expect(CORE_NAMES).toHaveLength(19);
  });
  it('every core exercise has its own bundled drawing, not the group fallback', () => {
    const missing = CORE_NAMES.filter((n) => !artFor(n).exact);
    expect(missing).toEqual([]);
  });
  it('every core exercise resolves to a same-site file that exists in public/exercises', () => {
    const dir = join(process.cwd(), 'public', 'exercises');
    for (const name of CORE_NAMES) {
      const { src } = artFor(name);
      expect(src, name).toMatch(/^\/exercises\/[a-z0-9-]+\.svg$/);
      expect(existsSync(join(dir, src.replace('/exercises/', ''))), name).toBe(true);
    }
  });
  it('no exercise name resolves to a remote URL', () => {
    for (const name of [...CORE_NAMES, 'Band pull up', 'Leg press', 'Trazioni alla sbarra (Pull ups)']) {
      expect(artFor(name).src, name).not.toMatch(/^[a-z]+:\/\//i);
    }
  });
  it('history variants without a dedicated drawing get a muscle-group fallback', () => {
    expect(artFor('Band pull up')).toEqual({ src: '/exercises/group-back.svg', group: 'back', exact: false });
    expect(artFor('Leg press')).toEqual({ src: '/exercises/group-legs.svg', group: 'legs', exact: false });
    expect(artFor('Trazioni alla sbarra (Pull ups)').exact).toBe(false);
  });
});

describe('illustration files', () => {
  it('every drawing the mapping can return exists in public/exercises', () => {
    const dir = join(process.cwd(), 'public', 'exercises');
    const missing = ILLUSTRATION_FILES.filter((f) => !existsSync(join(dir, f)));
    expect(missing).toEqual([]);
  });
});
