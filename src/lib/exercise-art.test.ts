import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { artFor, compactName, groupFor, ILLUSTRATION_FILES } from './exercise-art';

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

describe('illustration files', () => {
  it('every drawing the mapping can return exists in public/exercises', () => {
    const dir = join(process.cwd(), 'public', 'exercises');
    const missing = ILLUSTRATION_FILES.filter((f) => !existsSync(join(dir, f)));
    expect(missing).toEqual([]);
  });
});
