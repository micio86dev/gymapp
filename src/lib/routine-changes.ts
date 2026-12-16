// What an allenamento changed compared with its routine, offered to the user at finish. Pure: no DOM, database or network.
// Nothing is written here: the caller applies the changes only after the user confirms.
import { exerciseKey } from './exercise-names';

export interface RoutineExerciseLike {
  id: string;
  name: string;
  restSeconds: number | null;
}

export interface WorkoutExerciseLike {
  name: string;
  restSeconds: number | null;
}

export interface RoutineChanges {
  // Exercises done in the workout that the routine does not have yet.
  added: { name: string; restSeconds: number | null }[];
  // Routine exercises whose rest was set to a different value in the workout.
  restChanged: { routineExerciseId: string; name: string; from: number | null; to: number }[];
}

// Routine exercises missing from the workout are never reported: removing them is not offered.
// A workout rest left empty is not a change: the routine rest is kept.
export function planRoutineChanges(
  routine: { exercises: readonly RoutineExerciseLike[] },
  workoutExercises: readonly WorkoutExerciseLike[],
): RoutineChanges {
  const byKey = new Map(routine.exercises.map((e) => [exerciseKey(e.name), e]));
  const added: RoutineChanges['added'] = [];
  const restChanged: RoutineChanges['restChanged'] = [];
  // The first occurrence wins: an exercise done twice in one workout is one routine change, not two.
  const seenAdded = new Set<string>();
  const seenRoutine = new Set<string>();
  for (const ex of workoutExercises) {
    const key = exerciseKey(ex.name);
    const match = byKey.get(key);
    if (!match) {
      if (seenAdded.has(key)) continue;
      seenAdded.add(key);
      added.push({ name: ex.name, restSeconds: ex.restSeconds });
      continue;
    }
    if (seenRoutine.has(match.id)) continue;
    if (ex.restSeconds !== null && ex.restSeconds !== match.restSeconds) {
      seenRoutine.add(match.id);
      restChanged.push({ routineExerciseId: match.id, name: match.name, from: match.restSeconds, to: ex.restSeconds });
    }
  }
  return { added, restChanged };
}
