import { describe, expect, it } from 'vitest';
import { pickerSuggestions } from './exercise-picker';

const catalog = ['Pull-ups', 'Pull-up negatives', 'Plank', 'Push-ups'];

describe('pickerSuggestions', () => {
  it('with an empty query lists the user names first, then the catalog', () => {
    expect(pickerSuggestions('', ['Hip thrust'], catalog, 10)).toEqual(['Hip thrust', 'Pull-ups', 'Pull-up negatives', 'Plank', 'Push-ups']);
  });

  it('keeps only names whose key contains the query, ignoring case, spacing and punctuation', () => {
    expect(pickerSuggestions('PULL up', [], catalog)).toEqual(['Pull-ups', 'Pull-up negatives']);
  });

  it('shows the spelling the user already uses instead of the catalog spelling', () => {
    expect(pickerSuggestions('pull', ['Pull ups'], catalog)).toEqual(['Pull ups', 'Pull-up negatives']);
  });

  it('lists one entry per exercise even when the user has two spellings of it', () => {
    expect(pickerSuggestions('', ['Dumbbell bench press', 'dumbbell-bench-press'], ['Dumbbell bench press'])).toEqual(['Dumbbell bench press']);
  });

  it('returns nothing when no name matches', () => {
    expect(pickerSuggestions('zzz', ['Hip thrust'], catalog)).toEqual([]);
  });

  it('respects the limit', () => {
    expect(pickerSuggestions('', [], catalog, 2)).toEqual(['Pull-ups', 'Pull-up negatives']);
  });

  it('a name the user typed in Italian is offered with that spelling', () => {
    expect(pickerSuggestions('trazion', ['Trazioni'], catalog)).toEqual(['Trazioni']);
  });
});
