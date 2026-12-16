// Exercises the modal may offer: the group minus those already in the routine or workout. Pure.
import { exercisesInGroup } from './exercise-groups';
import { exerciseKey } from './exercise-names';
import type { MuscleGroup } from './exercise-art';
import { CATALOG_EXERCISE_NAMES } from './exercise-catalog';

// True when `name` is already one of `used`, by exercise key (case, spacing and punctuation do not count).
export function isAlreadyIn(name: string, used: readonly string[]): boolean {
  const key = exerciseKey(name);
  return used.some((u) => exerciseKey(u) === key);
}

// The exercises of one group that are not already used in this routine or workout. No duplicates by construction.
export function exercisesAvailableInGroup(
  group: MuscleGroup,
  userNames: readonly string[],
  used: readonly string[],
  catalogNames: readonly string[] = CATALOG_EXERCISE_NAMES,
): string[] {
  return exercisesInGroup(group, userNames, catalogNames).filter((name) => !isAlreadyIn(name, used));
}
