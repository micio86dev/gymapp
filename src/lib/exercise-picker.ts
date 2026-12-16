// Suggestions for the exercise autocomplete. Pure: no DOM, database or network.
import { CATALOG_EXERCISE_NAMES } from './exercise-catalog';
import { exerciseGroups, exerciseKey } from './exercise-names';

// The names offered while the user types an exercise. The user's own spellings come first (the most used spelling of
// each exercise in their history), then the bundled catalog. One entry per exercise: the key decides, so "Pull ups"
// and "Pull-ups" are one entry. An empty query lists the first names; a query keeps the names whose key contains it.
export function pickerSuggestions(
  query: string,
  userNames: readonly string[],
  catalogNames: readonly string[] = CATALOG_EXERCISE_NAMES,
  limit = 8,
): string[] {
  const wanted = query.trim() === '' ? '' : exerciseKey(query);
  const ownLabels = exerciseGroups(userNames).map((g) => g.label);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [...ownLabels, ...catalogNames]) {
    const key = exerciseKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    if (wanted !== '' && !key.includes(wanted)) continue;
    out.push(name);
    if (out.length >= limit) break;
  }
  return out;
}
