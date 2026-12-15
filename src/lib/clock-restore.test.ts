import { describe, expect, it } from 'vitest';
import { workoutClockRestore, workoutElapsedMs } from './timers';

describe('restoring a workout clock on a device without one', () => {
  it('an active workout comes back paused at its stored time and does not count the time since', () => {
    const clock = workoutClockRestore({ status: 'active', startedAt: 1_000, elapsedMs: 90_000, endedAt: null });
    expect(clock.status).toBe('paused');
    expect(workoutElapsedMs(clock, 1_000_000)).toBe(90_000);
    expect(workoutElapsedMs(clock, 9_000_000)).toBe(90_000);
  });

  it('a finished workout keeps its stored elapsed time and end', () => {
    const clock = workoutClockRestore({ status: 'finished', startedAt: 1_000, elapsedMs: 3_600_000, endedAt: 4_000_000 });
    expect(clock.status).toBe('finished');
    expect(workoutElapsedMs(clock, 9_000_000)).toBe(3_600_000);
  });
});
