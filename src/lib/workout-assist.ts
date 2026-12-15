// Helpers for the workout screen: previous values, the next exercise and undo. Pure, no DOM or storage.

export interface AssistSet {
  id: string;
  position: number;
  weightKg: number | null;
  reps: number | null;
  assistance: string | null;
  completed: boolean;
}

export interface AssistExercise {
  id: string;
  name: string;
  sets: AssistSet[];
}

export interface AssistWorkout {
  status: 'active' | 'finished';
  startedAt: number;
  exercises: AssistExercise[];
}

export interface PreviousSet {
  weightKg: number | null;
  reps: number | null;
  assistance: string | null;
}

// The set at the same position in the most recent finished workout with this exercise name.
// Names are compared without case or surrounding spaces. Null when there is no such set.
export function previousSetFor(
  history: readonly AssistWorkout[],
  exerciseName: string,
  setIndex: number,
): PreviousSet | null {
  const wanted = exerciseName.trim().toLowerCase();
  const finished = history
    .filter((w) => w.status === 'finished')
    .sort((a, b) => b.startedAt - a.startedAt);
  for (const workout of finished) {
    for (const ex of workout.exercises) {
      if (ex.name.trim().toLowerCase() !== wanted) continue;
      const set = [...ex.sets].sort((a, b) => a.position - b.position)[setIndex];
      if (set) return { weightKg: set.weightKg, reps: set.reps, assistance: set.assistance };
      return null;
    }
  }
  return null;
}

// The first exercise that still has a set not completed. Null when everything is done.
export function nextPendingExercise(exercises: readonly AssistExercise[]): AssistExercise | null {
  return exercises.find((ex) => ex.sets.some((s) => !s.completed)) ?? null;
}

// The last completed set in list order: the last exercise with a completed set, and its highest-position
// completed set. Sets carry no completion time, so this is the order they appear on screen, not the order
// they were ticked. "Undo last set" un-completes it. Null when no set is completed.
export function lastCompletedSet(exercises: readonly AssistExercise[]): AssistSet | null {
  for (let i = exercises.length - 1; i >= 0; i--) {
    const done = exercises[i].sets.filter((s) => s.completed).sort((a, b) => b.position - a.position);
    if (done.length > 0) return done[0];
  }
  return null;
}
