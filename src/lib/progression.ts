// Pure progression maths shared by the server (Muse API) and the client (history screen).
// A completed set with reps counts even without a kg weight: band-assisted exercises are
// recorded by band (assistance), and their history must still show the progression.

export interface HistorySet {
  exerciseName: string;
  workoutId: string;
  workoutStartedAt: number;
  weightKg: number | null;
  reps: number | null;
  assistance: string | null;
  completed: boolean;
}

export interface SessionSummary {
  workoutId: string;
  date: number;
  // Weighted sets only; null for purely assisted or bodyweight sessions
  topWeightKg: number | null;
  topSetReps: number | null;
  // Band/assistance used on the best set, so a move to a lighter band is visible
  topSetAssistance: string | null;
  bestEstimated1RMKg: number | null;
  volumeKg: number | null;
  setCount: number;
}

// Epley estimate. A single rep is the lift itself.
export function estimated1RM(weightKg: number, reps: number): number {
  if (reps <= 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

import { exerciseKey } from './exercise-names';

// Completed sets with at least one rep for the exercise (name match ignores case, spacing and plural variants).
export function countableSets(sets: HistorySet[], exerciseName: string): HistorySet[] {
  const wanted = exerciseKey(exerciseName);
  return sets.filter(
    (s) => exerciseKey(s.exerciseName) === wanted && s.completed && s.reps !== null && s.reps > 0,
  );
}

// Best set of a session: highest estimated 1RM when weighted, otherwise most reps.
function bestOf(list: HistorySet[]): HistorySet {
  return list.reduce((a, b) => {
    if (a.weightKg !== null && b.weightKg !== null) {
      return estimated1RM(b.weightKg, b.reps!) > estimated1RM(a.weightKg, a.reps!) ? b : a;
    }
    return (b.reps ?? 0) > (a.reps ?? 0) ? b : a;
  });
}

// One summary per workout session, oldest first.
export function sessionHistory(sets: HistorySet[], exerciseName: string): SessionSummary[] {
  const byWorkout = new Map<string, HistorySet[]>();
  for (const s of countableSets(sets, exerciseName)) {
    const list = byWorkout.get(s.workoutId) ?? [];
    list.push(s);
    byWorkout.set(s.workoutId, list);
  }

  const summaries: SessionSummary[] = [];
  for (const [workoutId, list] of byWorkout) {
    const weighted = list.filter((s) => s.weightKg !== null);
    const best = bestOf(list);
    summaries.push({
      workoutId,
      date: list[0].workoutStartedAt,
      topWeightKg: weighted.length ? round1(Math.max(...weighted.map((s) => s.weightKg!))) : null,
      topSetReps: best.reps,
      topSetAssistance: best.assistance,
      bestEstimated1RMKg: weighted.length
        ? round1(Math.max(...weighted.map((s) => estimated1RM(s.weightKg!, s.reps!))))
        : null,
      volumeKg: weighted.length ? round1(weighted.reduce((sum, s) => sum + s.weightKg! * s.reps!, 0)) : null,
      setCount: list.length,
    });
  }
  return summaries.sort((a, b) => a.date - b.date);
}

export interface ExerciseProgression {
  exercise: string;
  bestSet: {
    weightKg: number | null;
    reps: number;
    assistance: string | null;
    estimated1RMKg: number | null;
    date: number;
  } | null;
  lastSession: SessionSummary | null;
  previousSession: SessionSummary | null;
  changeInEstimated1RMKg: number | null;
  sessions: SessionSummary[];
}

// Summary used by Muse and the history screen.
export function exerciseProgression(sets: HistorySet[], exerciseName: string, lastN = 10): ExerciseProgression {
  const all = sessionHistory(sets, exerciseName);
  const last = all.at(-1) ?? null;
  const previous = all.length > 1 ? all[all.length - 2] : null;

  // Overall best: highest estimated 1RM among weighted sets; otherwise the set with most reps.
  let bestSet: ExerciseProgression['bestSet'] = null;
  for (const s of countableSets(sets, exerciseName)) {
    // An assisted set (band, machine assistance) is not a best lift: it is excluded from the best set.
    if ((s.assistance ?? '').trim() !== '') continue;
    const e1rm = s.weightKg !== null ? estimated1RM(s.weightKg, s.reps!) : null;
    const current = bestSet;
    const better =
      !current ||
      (e1rm !== null && (current.estimated1RMKg === null || e1rm > current.estimated1RMKg)) ||
      (e1rm === null && current.estimated1RMKg === null && s.reps! > current.reps);
    if (better) {
      bestSet = {
        weightKg: s.weightKg,
        reps: s.reps!,
        assistance: s.assistance,
        estimated1RMKg: e1rm === null ? null : round1(e1rm),
        date: s.workoutStartedAt,
      };
    }
  }

  return {
    exercise: exerciseName,
    bestSet,
    lastSession: last,
    previousSession: previous,
    changeInEstimated1RMKg:
      last?.bestEstimated1RMKg != null && previous?.bestEstimated1RMKg != null
        ? round1(last.bestEstimated1RMKg - previous.bestEstimated1RMKg)
        : null,
    sessions: all.slice(-lastN),
  };
}

// Minimal shape of a workout as the history screen holds it (structural, no UI types).
export interface WorkoutLike {
  id: string;
  status: 'active' | 'finished';
  startedAt: number;
  exercises: Array<{
    name: string;
    sets: Array<{ weightKg: number | null; reps: number | null; assistance: string | null; completed: boolean }>;
  }>;
}

// Flattens finished workouts into the rows used by the progression maths.
export function historySetsFromWorkouts(workouts: WorkoutLike[]): HistorySet[] {
  return workouts
    .filter((w) => w.status === 'finished')
    .flatMap((w) =>
      w.exercises.flatMap((e) =>
        e.sets.map((s) => ({
          exerciseName: e.name,
          workoutId: w.id,
          workoutStartedAt: w.startedAt,
          weightKg: s.weightKg,
          reps: s.reps,
          assistance: s.assistance,
          completed: s.completed,
        })),
      ),
    );
}
