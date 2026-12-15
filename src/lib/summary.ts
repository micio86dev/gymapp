// Home header summary, computed from finished workouts. Pure: the caller passes the workouts and the clock.

export interface SummaryWorkout {
  status: 'active' | 'finished';
  startedAt: number;
  exercises: Array<{
    name: string;
    sets: Array<{ reps: number | null; completed: boolean; assistance: string | null }>;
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

import { exerciseKey } from './exercise-names';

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

// Best clean pull-up set: the most reps of an unassisted completed set of the pull-up exercise, with its workout date.
// Only the pull-up name (normalized, see exercise-names) counts. Assisted sets (band, assistance) and negatives are excluded.
// A blank assistance (as imports store an unassisted set) counts as clean.
export function pullUpBest(workouts: readonly SummaryWorkout[]): PullUpBest | null {
  let best: PullUpBest | null = null;
  const wanted = exerciseKey('Pull-ups');
  for (const w of workouts) {
    if (w.status !== 'finished') continue;
    for (const ex of w.exercises) {
      if (exerciseKey(ex.name) !== wanted) continue;
      for (const s of ex.sets) {
        const assisted = (s.assistance ?? '').trim() !== '';
        if (!s.completed || assisted || s.reps === null) continue;
        if (best === null || s.reps > best.reps) best = { reps: s.reps, date: w.startedAt };
      }
    }
  }
  return best;
}
