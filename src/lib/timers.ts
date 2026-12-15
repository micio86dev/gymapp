// Timer state machines. Pure functions over wall-clock timestamps (epoch ms), so a timer
// keeps the right value after a screen lock, an app switch or a page refresh: nothing here
// counts ticks. The UI only reads these values; it never increments them.

export const DEFAULT_REST_MS = 120_000;
export const REST_EXTRA_MS = 30_000;

// ---------- Rest timer ----------

export type RestStatus = 'idle' | 'running' | 'paused' | 'finished';

// Only active time is stored (`accumulatedMs`), like the workout clock. Remaining time is derived
// from the configured duration, the +30 s extras and the clock. Pausing therefore keeps the counted time.
export interface RestTimer {
  durationMs: number;
  // Time added with +30 s during the current countdown; reset when a new countdown starts.
  extraMs: number;
  status: RestStatus;
  // Start of the running segment (null when not running).
  segmentStartedAt: number | null;
  // Counted time of the current countdown, excluding pauses.
  accumulatedMs: number;
  // True once the end-of-rest alert has been emitted for this countdown.
  alerted: boolean;
}

export function restInit(durationMs: number = DEFAULT_REST_MS): RestTimer {
  return { durationMs, extraMs: 0, status: 'idle', segmentStartedAt: null, accumulatedMs: 0, alerted: false };
}

function restTotalMs(s: RestTimer): number {
  return s.durationMs + s.extraMs;
}

export function restElapsedMs(s: RestTimer, now: number): number {
  const running = s.status === 'running' && s.segmentStartedAt !== null;
  return s.accumulatedMs + (running ? Math.max(0, now - (s.segmentStartedAt as number)) : 0);
}

export function restRemainingMs(s: RestTimer, now: number): number {
  if (s.status === 'finished') return 0;
  if (s.status === 'idle') return restTotalMs(s);
  return Math.max(0, restTotalMs(s) - restElapsedMs(s, now));
}

// Starts a fresh countdown (idle or finished), or resumes a paused one.
export function restStart(s: RestTimer, now: number): RestTimer {
  if (s.status === 'running') return s;
  if (s.status === 'paused') return restResume(s, now);
  return { ...restInit(s.durationMs), status: 'running', segmentStartedAt: now };
}

export function restPause(s: RestTimer, now: number): RestTimer {
  if (s.status !== 'running') return s;
  return { ...s, status: 'paused', accumulatedMs: restElapsedMs(s, now), segmentStartedAt: null };
}

export function restResume(s: RestTimer, now: number): RestTimer {
  if (s.status !== 'paused') return s;
  return { ...s, status: 'running', segmentStartedAt: now };
}

export function restReset(s: RestTimer): RestTimer {
  return restInit(s.durationMs);
}

// A completed set starts a new countdown with its own duration, even when one is already running or paused.
// restStart keeps a running timer as it is, so it cannot be used for this: the old countdown would survive.
export function restRestartWith(durationMs: number, now: number): RestTimer {
  return { ...restInit(durationMs), status: 'running', segmentStartedAt: now };
}

// Idle timer with no countdown: used when a workout starts, finishes or is deleted, so no residual rest carries over.
export function restCleared(durationMs: number = DEFAULT_REST_MS): RestTimer {
  return restInit(durationMs);
}

// +30 s on the countdown, whatever its state. A finished timer starts a new countdown with the extra time.
export function restAddTime(s: RestTimer, now: number, extraMs: number = REST_EXTRA_MS): RestTimer {
  if (s.status === 'finished') {
    return { ...restInit(s.durationMs), extraMs, status: 'running', segmentStartedAt: now };
  }
  return { ...s, extraMs: s.extraMs + extraMs };
}

// Called on every render and on visibility/focus changes. Returns the new state and whether
// the end-of-rest alert must fire now. It fires once per countdown.
export function restTick(s: RestTimer, now: number): { state: RestTimer; fire: boolean } {
  if (s.status === 'running' && restRemainingMs(s, now) === 0) {
    const finished: RestTimer = {
      ...s,
      status: 'finished',
      accumulatedMs: restTotalMs(s),
      segmentStartedAt: null,
      alerted: true,
    };
    return { state: finished, fire: !s.alerted };
  }
  return { state: s, fire: false };
}

// ---------- Workout timer ----------

export type WorkoutClockStatus = 'idle' | 'running' | 'paused' | 'finished';

export interface WorkoutClock {
  status: WorkoutClockStatus;
  startedAt: number | null;
  // Start of the current running segment (null when not running).
  segmentStartedAt: number | null;
  // Active time accumulated over finished segments.
  accumulatedMs: number;
  endedAt: number | null;
}

export function workoutClockInit(): WorkoutClock {
  return { status: 'idle', startedAt: null, segmentStartedAt: null, accumulatedMs: 0, endedAt: null };
}

export function workoutClockStart(now: number): WorkoutClock {
  return { status: 'running', startedAt: now, segmentStartedAt: now, accumulatedMs: 0, endedAt: null };
}

export function workoutClockPause(c: WorkoutClock, now: number): WorkoutClock {
  if (c.status !== 'running') return c;
  return {
    ...c,
    status: 'paused',
    segmentStartedAt: null,
    accumulatedMs: c.accumulatedMs + Math.max(0, now - (c.segmentStartedAt ?? now)),
  };
}

export function workoutClockResume(c: WorkoutClock, now: number): WorkoutClock {
  if (c.status !== 'paused') return c;
  return { ...c, status: 'running', segmentStartedAt: now };
}

export function workoutClockFinish(c: WorkoutClock, now: number): WorkoutClock {
  if (c.status === 'finished' || c.status === 'idle') return c;
  const closed = workoutClockPause(c, now);
  return { ...closed, status: 'finished', segmentStartedAt: null, endedAt: now };
}

// Active elapsed time in milliseconds. Pauses are excluded.
export function workoutElapsedMs(c: WorkoutClock, now: number): number {
  if (c.status === 'running') {
    return c.accumulatedMs + Math.max(0, now - (c.segmentStartedAt ?? now));
  }
  return c.accumulatedMs;
}

// Format helper for the UI: 0 -> "00:00", 3723000 -> "1:02:03".
export function formatDuration(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

// Rebuilds the workout clock on a device that has no stored clock (a workout synced from another device).
// Whether it was running there is device-local and unknown, so an active workout restores PAUSED at its
// stored elapsed time: no unverified time is added, and the user resumes explicitly.
export function workoutClockRestore(w: {
  status: 'active' | 'finished';
  startedAt: number;
  elapsedMs: number;
  endedAt: number | null;
}): WorkoutClock {
  if (w.status === 'finished') {
    return { status: 'finished', startedAt: w.startedAt, segmentStartedAt: null, accumulatedMs: w.elapsedMs, endedAt: w.endedAt };
  }
  return { status: 'paused', startedAt: w.startedAt, segmentStartedAt: null, accumulatedMs: w.elapsedMs, endedAt: null };
}
