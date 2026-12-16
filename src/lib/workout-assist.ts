// Helpers for the workout screen: previous values, the next exercise and undo. Pure, no DOM or storage.
import { exerciseKey } from './exercise-names';

export interface AssistSet {
  id: string;
  position: number;
  weightKg: number | null;
  reps: number | null;
  durationSec?: number | null;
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
  durationSec?: number | null;
  assistance: string | null;
}

// The set at the same position in the most recent finished workout with this exercise name.
// Names are compared without case or surrounding spaces. Null when there is no such set.
export function previousSetFor(
  history: readonly AssistWorkout[],
  exerciseName: string,
  setIndex: number,
): PreviousSet | null {
  const wanted = exerciseKey(exerciseName);
  const finished = history
    .filter((w) => w.status === 'finished')
    .sort((a, b) => b.startedAt - a.startedAt);
  for (const workout of finished) {
    for (const ex of workout.exercises) {
      if (exerciseKey(ex.name) !== wanted) continue;
      const set = [...ex.sets].sort((a, b) => a.position - b.position)[setIndex];
      if (set) return { weightKg: set.weightKg, reps: set.reps, durationSec: set.durationSec ?? undefined, assistance: set.assistance };
      return null;
    }
  }
  return null;
}

// Words the page supplies in the user's language. The helpers below only arrange them.
export interface FormatLabels {
  separator: string;
  times: string;
  kg: string;
  seconds?: string;
  // Prefix of one set in the summary, with {n} for the set number, e.g. "{n}: ".
  setPrefix: string;
}

// Target line for a routine exercise: "2 × 5-5", "3" when only sets are set, "8-12" when only reps are set.
export function setsRepsLabel(sets: number | null, reps: string | null, times: string): string | null {
  const repsText = reps !== null && reps.trim() !== '' ? reps.trim() : null;
  if (sets === null) return repsText;
  return repsText === null ? String(sets) : `${sets}${times}${repsText}`;
}

// Last time's values per set, e.g. "1: 20 kg × 8 · 3: 10 × red". Null when no set has a previous value.
export function previousSummary(previous: readonly (PreviousSet | null)[], labels: FormatLabels): string | null {
  const parts = previous.flatMap((p, i) => {
    if (!p) return [];
    const values = [p.weightKg !== null ? `${p.weightKg} ${labels.kg}` : null, p.reps !== null ? String(p.reps) : null, p.durationSec != null ? `${p.durationSec} ${labels.seconds ?? 's'}` : null, p.assistance]
      .filter((v): v is string => v !== null && v.trim() !== '');
    const prefix = labels.setPrefix.replace('{n}', String(i + 1));
    return values.length === 0 ? [] : [`${prefix}${values.join(labels.times)}`];
  });
  return parts.length === 0 ? null : parts.join(labels.separator);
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
