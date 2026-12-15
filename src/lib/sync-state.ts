// The sync indicator's state model. Pure: the labels are chosen from the engine status, and the UI only translates them.
// One model, five user-visible states: Synced, Syncing, Pending changes (with count), Offline, Sync error (retry).
// A session that expired is shown separately because it needs a sign-in, not a retry.

// The engine's run state (src/client/sync.ts keeps the run itself; this module owns the shared type and the rules).
export type SyncState = 'offline' | 'pending' | 'syncing' | 'synced' | 'error' | 'signed-out' | 'idle';

export const BACKOFF_BASE_MS = 5_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

// Exponential backoff after transient failures: 5 s, 10 s, 20 s ... capped at 5 min.
export function backoffDelay(failures: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, failures - 1), BACKOFF_MAX_MS);
}

export interface SyncLabelInput {
  state: SyncState;
  // Records queued on the device that the server has not confirmed yet.
  pending: number;
}

export type SyncPrimaryLabel = 'synced' | 'syncing' | 'pending' | 'offline' | 'error' | 'signedOut';

export interface SyncLabel {
  primary: SyncPrimaryLabel;
  // Set when the queue is not empty and the primary label does not already say so: shown as "Pending changes (n)".
  pendingCount: number | null;
}

// Priority: a sign-in problem, then a sync error, then offline; then the run in progress; then the queue.
// "idle" (no run yet on this page load) is decided by the queue alone, so a reload never reports Synced with work waiting.
export function syncLabelFor(input: SyncLabelInput): SyncLabel {
  const queued = input.pending > 0 ? input.pending : null;
  switch (input.state) {
    case 'signed-out':
      return { primary: 'signedOut', pendingCount: queued };
    case 'error':
      return { primary: 'error', pendingCount: queued };
    case 'offline':
      return { primary: 'offline', pendingCount: queued };
    case 'syncing':
      return { primary: 'syncing', pendingCount: queued };
    case 'pending':
    case 'synced':
    case 'idle':
      return queued === null ? { primary: 'synced', pendingCount: null } : { primary: 'pending', pendingCount: queued };
  }
}

export interface SyncDisplay {
  primary: SyncPrimaryLabel;
  // The count of "Pending changes (n)" when it is the primary label, otherwise null.
  primaryCount: number | null;
  // The queue count added after another primary label (e.g. Offline), otherwise null.
  queuedCount: number | null;
  // Records the server refused during the last run; 0 hides the note.
  rejected: number;
}

// What the indicator shows: the primary label, the queue count and the refused-record count. Pure, so the UI only translates.
export function syncDisplayFor(input: SyncLabelInput & { rejected: number }): SyncDisplay {
  const label = syncLabelFor(input);
  const pendingPrimary = label.primary === 'pending';
  return {
    primary: label.primary,
    primaryCount: pendingPrimary ? label.pendingCount : null,
    queuedCount: pendingPrimary ? null : label.pendingCount,
    rejected: input.rejected > 0 ? input.rejected : 0,
  };
}
