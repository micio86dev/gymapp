// When to ask the system for a screen wake lock. Pure: the browser state is passed in by the caller.

export interface WakeLockState {
  supported: boolean;
  visible: boolean;
  holding: boolean;
  requestInFlight: boolean;
}

// Ask only when the API exists, the page is visible, no lock is held and no request is already running.
export function shouldRequestWakeLock(state: WakeLockState): boolean {
  return state.supported && state.visible && !state.holding && !state.requestInFlight;
}
