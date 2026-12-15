// Decides whether a routine already has the exercise plan the release asks for. Pure.

export interface PlanLine {
  name: string;
  targetSets?: number | null;
  targetReps?: string | null;
}

// Same exercises, in the same order, with the same sets and reps. Notes and ids are not compared.
export function sameExercisePlan(current: readonly PlanLine[], wanted: readonly PlanLine[]): boolean {
  if (current.length !== wanted.length) return false;
  return current.every((c, i) => {
    const w = wanted[i];
    return c.name === w.name && (c.targetSets ?? null) === (w.targetSets ?? null) && (c.targetReps ?? null) === (w.targetReps ?? null);
  });
}
