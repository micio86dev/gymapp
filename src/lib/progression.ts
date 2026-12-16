// Pure progression maths shared by the server (Muse API) and the client (history screen).
// A completed set with reps counts even without a kg weight: band-assisted exercises are
// recorded by band (assistance), and their history must still show the progression.

import { resolveKind, setSeconds, type ExerciseKind } from './exercise-kind';
import { exerciseKey } from './exercise-names';

export interface HistorySet {
  exerciseName: string;
  workoutId: string;
  workoutStartedAt: number;
  weightKg: number | null;
  reps: number | null;
  // Set only for timed exercises on the history screen, which then have no reps.
  durationSec?: number | null;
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
    kind?: ExerciseKind | null;
    sets: Array<{ weightKg: number | null; reps: number | null; durationSec?: number | null; assistance: string | null; completed: boolean }>;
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
          ...(resolveKind(e.kind, e.name) === 'time'
            ? { reps: null, durationSec: setSeconds(s) }
            : { reps: s.reps }),
          assistance: s.assistance,
          completed: s.completed,
        })),
      ),
    );
}

// ---------- Metrics for the history screen ----------
// Each metric is one definition, computed from listed sets. The screen names the metric, its unit and the date
// range, and shows the sets behind every value, so a best set, a trend and a percentage can be checked by hand.
// Assisted sets (band, assistance) never feed the weight metrics. Values are rounded to one decimal place.

export type ProgressionMetric = 'maxWeight' | 'estimated1RM' | 'sessionVolume' | 'maxReps' | 'maxDuration';

// The metrics offered on the history screen, in display order.
export const PROGRESSION_METRICS: readonly ProgressionMetric[] = ['estimated1RM', 'maxWeight', 'sessionVolume', 'maxReps', 'maxDuration'];

// The metric named by a select value, or null when the value is not one of the known metrics.
export function parseMetric(value: string): ProgressionMetric | null {
  return PROGRESSION_METRICS.find((metric) => metric === value) ?? null;
}

export interface MetricPoint {
  workoutId: string;
  date: number;
  // kg for the weight metrics and volume, reps for maxReps, seconds for maxDuration.
  value: number;
  // The listed sets the value is computed from (one set for the best-set metrics, all counted sets for volume).
  basis: HistorySet[];
}

export interface MetricTrend {
  previous: MetricPoint;
  last: MetricPoint;
  // last.value minus previous.value, same unit as the metric.
  delta: number;
  // delta as a percentage of previous.value; null when the previous value is zero.
  deltaPct: number | null;
}

// Weight metrics use completed, weighted, unassisted sets with at least one rep.
function weightedUnassisted(sets: HistorySet[], exerciseName: string): HistorySet[] {
  return countableSets(sets, exerciseName).filter((s) => s.weightKg !== null && (s.assistance ?? '').trim() === '');
}

function timedSets(sets: HistorySet[], exerciseName: string): HistorySet[] {
  const wanted = exerciseKey(exerciseName);
  return sets.filter((s) => exerciseKey(s.exerciseName) === wanted && s.completed && (s.durationSec ?? 0) > 0);
}

function bestSetBy(list: HistorySet[], score: (s: HistorySet) => number): HistorySet {
  return list.reduce((a, b) => (score(b) > score(a) ? b : a));
}

// One point per finished session, oldest first. Sessions with nothing to count are left out.
export function metricPoints(sets: HistorySet[], exerciseName: string, metric: ProgressionMetric): MetricPoint[] {
  const source =
    metric === 'maxReps'
      ? countableSets(sets, exerciseName)
      : metric === 'maxDuration'
        ? timedSets(sets, exerciseName)
        : weightedUnassisted(sets, exerciseName);
  const byWorkout = new Map<string, HistorySet[]>();
  for (const s of source) {
    const list = byWorkout.get(s.workoutId) ?? [];
    list.push(s);
    byWorkout.set(s.workoutId, list);
  }

  const points: MetricPoint[] = [];
  for (const [workoutId, list] of byWorkout) {
    const date = list[0].workoutStartedAt;
    if (metric === 'maxWeight') {
      const top = bestSetBy(list, (s) => s.weightKg! * 1000 + s.reps!);
      points.push({ workoutId, date, value: round1(top.weightKg!), basis: [top] });
    } else if (metric === 'estimated1RM') {
      const top = bestSetBy(list, (s) => estimated1RM(s.weightKg!, s.reps!));
      points.push({ workoutId, date, value: round1(estimated1RM(top.weightKg!, top.reps!)), basis: [top] });
    } else if (metric === 'sessionVolume') {
      const volume = list.reduce((sum, s) => sum + s.weightKg! * s.reps!, 0);
      points.push({ workoutId, date, value: round1(volume), basis: list });
    } else if (metric === 'maxDuration') {
      const top = bestSetBy(list, (s) => s.durationSec!);
      points.push({ workoutId, date, value: top.durationSec!, basis: [top] });
    } else {
      const top = bestSetBy(list, (s) => s.reps!);
      points.push({ workoutId, date, value: top.reps!, basis: [top] });
    }
  }
  return points.sort((a, b) => a.date - b.date);
}

// The point with the highest value. A tie goes to the more recent session. Null when there are no points.
export function metricBest(points: MetricPoint[]): MetricPoint | null {
  let best: MetricPoint | null = null;
  for (const p of points) {
    if (best === null || p.value >= best.value) best = p;
  }
  return best;
}

// Last session against the one before it. Needs two points.
export function metricTrend(points: MetricPoint[]): MetricTrend | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const previous = points[points.length - 2];
  const delta = round1(last.value - previous.value);
  return {
    previous,
    last,
    delta,
    deltaPct: previous.value === 0 ? null : round1((delta / previous.value) * 100),
  };
}
