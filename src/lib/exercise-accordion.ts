// Which exercise cards of a workout are open. Pure: the page keeps the state and renders from it.

export interface AccordionEntry {
  open: boolean;
  // Whether every set was completed when the state was last synced.
  done: boolean;
}

export type AccordionState = ReadonlyMap<string, AccordionEntry>;

interface AccordionExercise {
  id: string;
  sets: ReadonlyArray<{ completed: boolean }>;
}

// An exercise closes when its last set is completed and opens again when a set becomes pending.
// While that does not change, the user's own open or close choice is kept.
export function syncAccordion(state: AccordionState, exercises: ReadonlyArray<AccordionExercise>): AccordionState {
  return new Map(
    exercises.map((ex) => {
      const done = ex.sets.length > 0 && ex.sets.every((s) => s.completed);
      const previous = state.get(ex.id);
      return [ex.id, previous?.done === done ? previous : { open: !done, done }];
    }),
  );
}

export function toggleAccordion(state: AccordionState, id: string): AccordionState {
  const entry = state.get(id);
  if (!entry) return state;
  return new Map(state).set(id, { ...entry, open: !entry.open });
}
