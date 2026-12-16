// Exercises grouped by muscle group for the exercise modal. Pure: no DOM, database or network.
import { CATALOG_EXERCISE_NAMES } from './exercise-catalog';
import { exerciseGroups, exerciseKey } from './exercise-names';
import { groupFor, type MuscleGroup } from './exercise-art';

// Order of the group buttons. "general" is the fallback for names with no clear group (shown as "Other").
export const MUSCLE_GROUP_ORDER: readonly MuscleGroup[] = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core', 'general'];

// The exercises of one group: the user's own spellings first (the most used spelling of each exercise), then the
// bundled catalog. One entry per exercise, decided by the matching key.
export function exercisesInGroup(
  group: MuscleGroup,
  userNames: readonly string[],
  catalogNames: readonly string[] = CATALOG_EXERCISE_NAMES,
): string[] {
  const ownLabels = exerciseGroups(userNames).map((g) => g.label);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [...ownLabels, ...catalogNames]) {
    const key = exerciseKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    if (groupFor(name) === group) out.push(name);
  }
  return out;
}
