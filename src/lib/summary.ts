// Home header summary, computed from finished workouts. Pure: the caller passes the workouts and the clock.
import { exerciseKey } from './exercise-names';

export interface SummaryWorkout {
  status: 'active' | 'finished';
  startedAt: number;
  exercises: Array<{
    name: string;
    sets: Array<{ reps: number | null; completed: boolean; assistance: string | null; weightKg?: number | null }>;
  }>;
}

// Calendar day key in local time, so a workout at 23:30 counts for that day.
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// Finished workouts started in the last seven days (today included).
export function workoutsThisWeek(workouts: readonly SummaryWorkout[], now: number): number {
  const since = now - 7 * 24 * 60 * 60 * 1000;
  return workouts.filter((w) => w.status === 'finished' && w.startedAt > since && w.startedAt <= now).length;
}

// Steps back one calendar day. Subtracting 24 h would skip a day across a daylight-saving change.
// The date is kept at noon so no local-time gap can move it onto the wrong day.
function previousDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12).getTime();
}

// Consecutive days with a finished workout, counting back from today. A streak still alive if the last
// workout was yesterday (today's session not done yet) keeps its count. Workouts dated after `now` are ignored.
export function currentStreak(workouts: readonly SummaryWorkout[], now: number): number {
  const days = new Set(
    workouts.filter((w) => w.status === 'finished' && w.startedAt <= now).map((w) => dayKey(w.startedAt)),
  );
  let cursor = now;
  if (!days.has(dayKey(cursor))) cursor = previousDay(cursor);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor = previousDay(cursor);
  }
  return streak;
}

export interface PullUpBest {
  reps: number;
  // Start of the finished workout that holds the set.
  date: number;
}

export interface PullUpWeightedBest extends PullUpBest {
  weightKg: number;
}

export interface PullUpBests {
  // Most reps with no assistance text and no recorded weight (null or 0). Bodyweight is not stored, so a set
  // with a weight cannot be told apart from an assisted one and is never counted here.
  unassisted: PullUpBest | null;
  // Most reps of a completed Pull-ups set with no assistance text and a recorded weight above zero. Shown on its own
  // label, never as unassisted. Null when no such set exists.
  withWeight: PullUpWeightedBest | null;
}

// Pull-ups bests from finished workouts. Only the normalized pull-up name counts (see exercise-names): band-assisted,
// negatives, feet-assisted, Australian and chin-up variants have their own keys and never reach this function.
// A blank assistance (as imports store an unassisted set) is not assistance.
export function pullUpBests(workouts: readonly SummaryWorkout[]): PullUpBests {
  let unassisted: PullUpBest | null = null;
  let withWeight: PullUpWeightedBest | null = null;
  const wanted = exerciseKey('Pull-ups');
  for (const w of workouts) {
    if (w.status !== 'finished') continue;
    for (const ex of w.exercises) {
      if (exerciseKey(ex.name) !== wanted) continue;
      for (const s of ex.sets) {
        const assisted = (s.assistance ?? '').trim() !== '';
        if (!s.completed || assisted || s.reps === null) continue;
        const weight = s.weightKg ?? null;
        if (weight === null || weight === 0) {
          if (unassisted === null || s.reps > unassisted.reps) unassisted = { reps: s.reps, date: w.startedAt };
        } else if (weight > 0) {
          if (withWeight === null || s.reps > withWeight.reps) {
            withWeight = { reps: s.reps, weightKg: weight, date: w.startedAt };
          }
        }
      }
    }
  }
  return { unassisted, withWeight };
}

// Best unassisted pull-up set, with its workout date. See pullUpBests for the rule.
export function pullUpBest(workouts: readonly SummaryWorkout[]): PullUpBest | null {
  return pullUpBests(workouts).unassisted;
}
