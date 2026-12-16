// Figures for the history screen: training trend per period and muscle group, completion of a workout and how it
// compares with its routine. Pure: no DOM, database or network; the clock is injected.
import { groupFor, type MuscleGroup } from './exercise-art';
import { MUSCLE_GROUP_ORDER } from './exercise-groups';
import { resolveKind, setSeconds, type ExerciseKind } from './exercise-kind';
import { exerciseKey } from './exercise-names';

interface SetLike {
  weightKg: number | null;
  reps: number | null;
  durationSec?: number | null;
  assistance: string | null;
  completed: boolean;
}

interface ExerciseLike {
  name: string;
  kind?: ExerciseKind | null;
  sets: SetLike[];
}

export interface OverviewWorkout {
  status: 'active' | 'finished';
  startedAt: number;
  exercises: ExerciseLike[];
}

export interface TargetExercise {
  name: string;
  kind?: ExerciseKind | null;
  targetSets: number | null;
  targetReps: string | null;
  suggestedWeightKg: number | null;
}

// ---------- Trend ----------

export const OVERVIEW_PERIODS = ['weeks', 'months'] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];
export const OVERVIEW_METRICS = ['sets', 'volume'] as const;
export type OverviewMetric = (typeof OVERVIEW_METRICS)[number];

export interface OverviewSeries {
  // Local start of each bucket, oldest first; the last one contains `now`.
  starts: number[];
  total: number[];
  // Only the groups with a value in the window, in the app's group order.
  groups: Array<{ group: MuscleGroup; values: number[] }>;
}

const BUCKETS = 12;

function bucketStarts(period: OverviewPeriod, now: number): number[] {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = date.getMonth();
  const monday = date.getDate() - ((date.getDay() + 6) % 7);
  // Built from calendar fields, not from fixed durations, so DST changes do not shift a boundary.
  return Array.from({ length: BUCKETS }, (_, i) => {
    const back = BUCKETS - 1 - i;
    return period === 'months' ? new Date(year, month - back, 1).getTime() : new Date(year, month, monday - 7 * back).getTime();
  });
}

function setValue(exercise: ExerciseLike, set: SetLike, metric: OverviewMetric): number {
  if (!set.completed) return 0;
  if (metric === 'sets') return 1;
  if (set.assistance || resolveKind(exercise.kind, exercise.name) === 'time') return 0;
  return (set.weightKg ?? 0) * (set.reps ?? 0);
}

export function overviewSeries(workouts: OverviewWorkout[], period: OverviewPeriod, metric: OverviewMetric, now: number): OverviewSeries {
  const starts = bucketStarts(period, now);
  const total = Array<number>(BUCKETS).fill(0);
  const byGroup = new Map<MuscleGroup, number[]>();
  for (const workout of workouts) {
    if (workout.status !== 'finished' || workout.startedAt > now) continue;
    const bucket = starts.findLastIndex((start) => start <= workout.startedAt);
    if (bucket < 0) continue;
    for (const exercise of workout.exercises) {
      const value = exercise.sets.reduce((sum, set) => sum + setValue(exercise, set, metric), 0);
      if (value === 0) continue;
      const group = groupFor(exercise.name);
      const values = byGroup.get(group) ?? Array<number>(BUCKETS).fill(0);
      values[bucket] += value;
      total[bucket] += value;
      byGroup.set(group, values);
    }
  }
  const groups = MUSCLE_GROUP_ORDER.flatMap((group) => {
    const values = byGroup.get(group);
    return values ? [{ group, values }] : [];
  });
  return { starts, total, groups };
}

// ---------- One workout against its routine ----------

// Completed sets as a percentage of the workout's own sets. A workout started from a routine gets one set row per
// target set, so the rows are the plan as it was that day; the routine may have been edited since.
export function completionPct(exercises: ExerciseLike[]): number | null {
  const sets = exercises.flatMap((e) => e.sets);
  return sets.length > 0 ? Math.round((sets.filter((s) => s.completed).length / sets.length) * 100) : null;
}

export function parseTargetRange(target: string | null): { min: number; max: number } | null {
  const match = target?.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?\s*(?:s|sec|secs|secondi|seconds)?$/i);
  if (!match) return null;
  const min = Number(match[1]);
  const max = match[2] === undefined ? min : Number(match[2]);
  return min > 0 && max >= min ? { min, max } : null;
}

export interface RoutineComparison {
  // Average of the compared exercises, in percent; null when nothing can be compared.
  overallPct: number | null;
  // Percentage per compared exercise, by exercise key.
  byKey: Map<string, number>;
}

// Each completed set scores reps (or seconds) against the target range, where anything inside the range is on
// target, times weight against the suggested weight when both exist and the set is unassisted.
export function compareToRoutine(exercises: ExerciseLike[], routine: TargetExercise[] | null): RoutineComparison {
  const targets = new Map((routine ?? []).map((t) => [exerciseKey(t.name), t]));
  const ratios = new Map<string, number[]>();
  for (const exercise of exercises) {
    const key = exerciseKey(exercise.name);
    const target = targets.get(key);
    const range = parseTargetRange(target?.targetReps ?? null);
    if (!target || !range) continue;
    const timed = resolveKind(exercise.kind ?? target.kind, exercise.name, target.targetReps) === 'time';
    for (const set of exercise.sets) {
      const amount = timed ? setSeconds(set) : set.reps;
      if (!set.completed || !amount || amount <= 0) continue;
      let ratio = amount / Math.min(Math.max(amount, range.min), range.max);
      if (!timed && !set.assistance && set.weightKg && target.suggestedWeightKg) ratio *= set.weightKg / target.suggestedWeightKg;
      ratios.set(key, [...(ratios.get(key) ?? []), ratio]);
    }
  }
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const byKey = new Map<string, number>();
  const raw: number[] = [];
  for (const [key, values] of ratios) {
    const pct = (mean(values) - 1) * 100;
    raw.push(pct);
    byKey.set(key, Math.round(pct) || 0);
  }
  return { overallPct: raw.length > 0 ? Math.round(mean(raw)) || 0 : null, byKey };
}
