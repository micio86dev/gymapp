// How an exercise is measured: counted in repetitions or held for a time. Pure: no DOM, database or network.
import { exerciseKey } from './exercise-names';

export const EXERCISE_KINDS = ['reps', 'time'] as const;
export type ExerciseKind = (typeof EXERCISE_KINDS)[number];

// Exercises that are timed unless the user says otherwise. Records written before the type existed rely on this.
const TIMED_KEYS = new Set(['Dead hang', 'Plank', 'Side plank', 'Planche lean', 'L-sit', 'Wall sit', 'Hollow hold'].map(exerciseKey));

// A target written in seconds: "30s", "20-40 s", "30-45 sec".
const SECONDS_TARGET = /\d\s*(s|sec|secs|secondi|seconds)$/i;

// The stored kind wins. Without one, the target and then the name decide.
export function resolveKind(kind: ExerciseKind | null | undefined, name: string, targetReps?: string | null): ExerciseKind {
  if (kind) return kind;
  if (targetReps && SECONDS_TARGET.test(targetReps.trim())) return 'time';
  return TIMED_KEYS.has(exerciseKey(name)) ? 'time' : 'reps';
}

// Seconds of a set of a timed exercise. Before the type existed, seconds were typed in the reps field.
export function setSeconds(set: { durationSec?: number | null; reps: number | null }): number | null {
  return set.durationSec ?? set.reps;
}

// The kind named by a select value, or null when the value is not one of the known kinds.
export function parseKind(value: string): ExerciseKind | null {
  return EXERCISE_KINDS.find((kind) => kind === value) ?? null;
}
