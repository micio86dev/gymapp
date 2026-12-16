import type { ExerciseKind } from './exercise-kind';
// What an allenamento changed compared with its routine, offered to the user at finish. Pure: no DOM, database or network.
// Nothing is written here: the caller applies the changes only after the user confirms.
import { exerciseKey } from './exercise-names';

export interface RoutineExerciseLike {
  id: string;
  name: string;
  restSeconds: number | null;
}

export interface WorkoutExerciseLike {
  // Optional so existing callers and stored records without an id keep working: only swaps need it.
  id?: string;
  name: string;
  restSeconds: number | null;
  kind?: ExerciseKind | null;
}

// A workout exercise that replaced a routine exercise during this workout (see the workout page). Kept on this device.
export interface WorkoutSwap {
  workoutExerciseId: string;
  routineExerciseId: string;
  name: string;
}

// Sets and reps chosen in the exercise modal for an exercise added during this workout. Kept on this device.
export interface WorkoutPlanTarget {
  workoutExerciseId: string;
  targetSets: number | null;
  targetReps: string | null;
}

// Everything this device remembers about a workout's changes to its routine until the user finishes it.
export interface WorkoutSession {
  swaps: WorkoutSwap[];
  targets: WorkoutPlanTarget[];
}

export interface RoutineChanges {
  // Exercises done in the workout that the routine does not have yet.
  added: { name: string; restSeconds: number | null; kind?: ExerciseKind | null; workoutExerciseId?: string }[];
  // Routine exercises whose rest was set to a different value in the workout.
  restChanged: { routineExerciseId: string; name: string; from: number | null; to: number }[];
  // Routine exercises replaced by another exercise during the workout. Only the name changes.
  replaced: { routineExerciseId: string; from: string; to: string }[];
}

// Routine exercises missing from the workout are never reported: removing them is not offered.
// A workout rest left empty is not a change: the routine rest is kept.
// A workout exercise listed in `swaps` is matched to its routine exercise by id, not by name: it is a replacement.
export function planRoutineChanges(
  routine: { exercises: readonly RoutineExerciseLike[] },
  workoutExercises: readonly WorkoutExerciseLike[],
  swaps: readonly WorkoutSwap[] = [],
): RoutineChanges {
  const byKey = new Map(routine.exercises.map((e) => [exerciseKey(e.name), e]));
  const byId = new Map(routine.exercises.map((e) => [e.id, e]));
  const swapByWorkoutId = new Map(swaps.map((s) => [s.workoutExerciseId, s]));
  const added: RoutineChanges['added'] = [];
  const restChanged: RoutineChanges['restChanged'] = [];
  const replaced: RoutineChanges['replaced'] = [];
  // The first occurrence wins: an exercise done twice in one workout is one routine change, not two.
  const seenAdded = new Set<string>();
  const seenRoutine = new Set<string>();
  for (const ex of workoutExercises) {
    const swap = ex.id === undefined ? undefined : swapByWorkoutId.get(ex.id);
    if (swap) {
      const target = byId.get(swap.routineExerciseId);
      if (!target || seenRoutine.has(target.id)) continue;
      seenRoutine.add(target.id);
      if (exerciseKey(swap.name) !== exerciseKey(target.name)) {
        replaced.push({ routineExerciseId: target.id, from: target.name, to: swap.name });
      }
      if (ex.restSeconds !== null && ex.restSeconds !== target.restSeconds) {
        restChanged.push({ routineExerciseId: target.id, name: swap.name, from: target.restSeconds, to: ex.restSeconds });
      }
      continue;
    }
    const key = exerciseKey(ex.name);
    const match = byKey.get(key);
    if (!match) {
      if (seenAdded.has(key)) continue;
      seenAdded.add(key);
      added.push({ name: ex.name, restSeconds: ex.restSeconds, kind: ex.kind, workoutExerciseId: ex.id });
      continue;
    }
    if (seenRoutine.has(match.id)) continue;
    if (ex.restSeconds !== null && ex.restSeconds !== match.restSeconds) {
      seenRoutine.add(match.id);
      restChanged.push({ routineExerciseId: match.id, name: match.name, from: match.restSeconds, to: ex.restSeconds });
    }
  }
  return { added, restChanged, replaced };
}
