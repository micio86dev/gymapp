// State transitions for the home screen's routine and workout actions. Pure: the page holds the state and
// calls these to move it, so the rules can be tested without the DOM.

export interface HomeActionState {
  // Routine whose delete is waiting for confirmation.
  confirmingId: string | null;
  // Routine deleted last; the undo offer stays until it is used or the page changes.
  undoId: string | null;
  // Routine (or the free workout marker) being started; its button shows progress.
  startingId: string | null;
}

export const initialHomeActions: HomeActionState = { confirmingId: null, undoId: null, startingId: null };

export function askDelete(state: HomeActionState, id: string): HomeActionState {
  return { ...state, confirmingId: id };
}

export function cancelDelete(state: HomeActionState): HomeActionState {
  return { ...state, confirmingId: null };
}

export function deleted(state: HomeActionState, id: string): HomeActionState {
  return { ...state, confirmingId: null, undoId: id };
}

export function undone(state: HomeActionState): HomeActionState {
  return { ...state, undoId: null };
}

export function starting(state: HomeActionState, id: string): HomeActionState {
  return { ...state, startingId: id };
}

export function startFailed(state: HomeActionState): HomeActionState {
  return { ...state, startingId: null };
}

// A workout delete takes two taps: the first arms the button, the second deletes.
export function deleteStep(armed: boolean): 'arm' | 'delete' {
  return armed ? 'delete' : 'arm';
}
