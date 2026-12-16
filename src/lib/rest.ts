// Rest duration for one completed set. Pure: no DOM, database or network access.
import { exerciseKey } from './exercise-names';
// Priority: the rest set on this workout exercise, then the routine exercise's rest, then 150 s for
// band-assisted work, then the 120 s default.

export const BAND_REST_MS = 150_000;
export const FALLBACK_REST_MS = 120_000;

export interface RestSource {
  // Rest stored on the workout exercise (set during the workout). Optional: older records have none.
  exerciseRestSeconds?: number | null;
  routineRestSeconds: number | null;
  band: string | null;
}

export interface RoutineRestLookup {
  exercises: readonly { name: string; restSeconds: number | null }[];
}

// The rest set on the routine exercise with this name, or null (no routine, no such exercise, or unset).
export function routineRestSecondsFor(routine: RoutineRestLookup | undefined, exerciseName: string): number | null {
  if (!routine) return null;
  const wanted = exerciseKey(exerciseName);
  return routine.exercises.find((e) => exerciseKey(e.name) === wanted)?.restSeconds ?? null;
}

export function restMsForSet(source: RestSource): number {
  if (source.exerciseRestSeconds != null && source.exerciseRestSeconds > 0) {
    return source.exerciseRestSeconds * 1000;
  }
  if (source.routineRestSeconds !== null && source.routineRestSeconds > 0) {
    return source.routineRestSeconds * 1000;
  }
  if (source.band !== null && source.band.trim() !== '') return BAND_REST_MS;
  return FALLBACK_REST_MS;
}
