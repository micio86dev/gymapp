import { describe, expect, it } from 'vitest';
import { backoffDelay, syncDisplayFor, syncLabelFor, type SyncLabelInput } from './sync-state';

const status = (over: Partial<SyncLabelInput>): SyncLabelInput => ({ state: 'idle', pending: 0, ...over });

describe('syncLabelFor: one state model for the indicator', () => {
  it('is Synced when nothing is queued', () => {
    expect(syncLabelFor(status({ state: 'synced' }))).toEqual({ primary: 'synced', pendingCount: null });
    expect(syncLabelFor(status({ state: 'idle' }))).toEqual({ primary: 'synced', pendingCount: null });
  });

  it('shows Pending changes with the queued count after a reload, before any sync runs', () => {
    expect(syncLabelFor(status({ state: 'idle', pending: 3 }))).toEqual({ primary: 'pending', pendingCount: 3 });
    expect(syncLabelFor(status({ state: 'synced', pending: 2 }))).toEqual({ primary: 'pending', pendingCount: 2 });
  });

  it('is Syncing while a run is in progress', () => {
    expect(syncLabelFor(status({ state: 'syncing', pending: 1 }))).toEqual({ primary: 'syncing', pendingCount: 1 });
  });

  it('is Offline, and still reports the queued count next to it', () => {
    expect(syncLabelFor(status({ state: 'offline' }))).toEqual({ primary: 'offline', pendingCount: null });
    expect(syncLabelFor(status({ state: 'offline', pending: 4 }))).toEqual({ primary: 'offline', pendingCount: 4 });
  });

  it('is a Sync error with a retry, and keeps the queued count', () => {
    expect(syncLabelFor(status({ state: 'error', pending: 2 }))).toEqual({ primary: 'error', pendingCount: 2 });
  });

  it('keeps the expired session as its own state, since it needs a sign-in', () => {
    expect(syncLabelFor(status({ state: 'signed-out', pending: 5 }))).toEqual({ primary: 'signedOut', pendingCount: 5 });
  });
});

describe('syncDisplayFor: what the indicator shows', () => {
  it('shows the queue count as the primary label when changes wait', () => {
    expect(syncDisplayFor({ state: 'idle', pending: 3, rejected: 0 })).toEqual({ primary: 'pending', primaryCount: 3, queuedCount: null, rejected: 0 });
  });

  it('adds the queue count after Offline, and the refused count when the server refused records', () => {
    expect(syncDisplayFor({ state: 'offline', pending: 2, rejected: 1 })).toEqual({ primary: 'offline', primaryCount: null, queuedCount: 2, rejected: 1 });
  });

  it('shows nothing extra when everything is synced', () => {
    expect(syncDisplayFor({ state: 'synced', pending: 0, rejected: 0 })).toEqual({ primary: 'synced', primaryCount: null, queuedCount: null, rejected: 0 });
  });
});

describe('backoffDelay (moved to lib so it is testable without the engine)', () => {
  it('doubles from 5 s and caps at 5 minutes', () => {
    expect(backoffDelay(1)).toBe(5_000);
    expect(backoffDelay(2)).toBe(10_000);
    expect(backoffDelay(3)).toBe(20_000);
    expect(backoffDelay(20)).toBe(5 * 60_000);
  });
});
