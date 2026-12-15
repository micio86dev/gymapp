import { describe, expect, it } from 'vitest';
import { shouldRequestWakeLock } from './wake-lock-policy';

const base = { supported: true, visible: true, holding: false, requestInFlight: false };

describe('shouldRequestWakeLock', () => {
  it('asks when supported, visible and not already holding or requesting', () => {
    expect(shouldRequestWakeLock(base)).toBe(true);
  });
  it('never asks when the API is missing', () => {
    expect(shouldRequestWakeLock({ ...base, supported: false })).toBe(false);
  });
  it('never asks while the page is hidden', () => {
    expect(shouldRequestWakeLock({ ...base, visible: false })).toBe(false);
  });
  it('does not ask twice: no request while one holds the lock or one is in flight', () => {
    expect(shouldRequestWakeLock({ ...base, holding: true })).toBe(false);
    expect(shouldRequestWakeLock({ ...base, requestInFlight: true })).toBe(false);
  });
});
