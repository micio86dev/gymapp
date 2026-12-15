// Home header summary, computed from finished workouts. Pure: the caller passes the workouts and the clock.

export interface SummaryWorkout {
  status: 'active' | 'finished';
  startedAt: number;
  exercises: Array<{
    name: string;
    sets: Array<{ reps: number | null; completed: boolean; assistance: string | null }>;
  }>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar day key in local time, so a workout at 23:30 counts for that day.
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// Finished workouts started in the last seven days (today included).
export function workoutsThisWeek(workouts: readonly SummaryWorkout[], now: number): number {
  const since = now - 7 * DAY_MS;
  return workouts.filter((w) => w.status === 'finished' && w.startedAt > since && w.startedAt <= now).length;
}

// Consecutive days with a finished workout, counting back from today. A streak still alive if the last
// workout was yesterday (today's session not done yet) keeps its count.
export function currentStreak(workouts: readonly SummaryWorkout[], now: number): number {
  const days = new Set(workouts.filter((w) => w.status === 'finished').map((w) => dayKey(w.startedAt)));
  let cursor = now;
  if (!days.has(dayKey(cursor))) cursor -= DAY_MS;
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor -= DAY_MS;
  }
  return streak;
}

// Best clean pull-up set: the most reps of an unassisted completed set of the pull-up exercise.
export function pullUpBest(workouts: readonly SummaryWorkout[]): number | null {
  let best: number | null = null;
  for (const w of workouts) {
    if (w.status !== 'finished') continue;
    for (const ex of w.exercises) {
      if (ex.name.trim().toLowerCase() !== 'pull-ups') continue;
      for (const s of ex.sets) {
        if (!s.completed || s.assistance !== null || s.reps === null) continue;
        if (best === null || s.reps > best) best = s.reps;
      }
    }
  }
  return best;
}
