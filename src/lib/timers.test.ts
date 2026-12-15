import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REST_MS,
  formatDuration,
  restAddTime,
  restCleared,
  restInit,
  restPause,
  restRemainingMs,
  restReset,
  restRestartWith,
  restResume,
  restStart,
  restTick,
  workoutClockFinish,
  workoutClockInit,
  workoutClockPause,
  workoutClockResume,
  workoutClockStart,
  workoutElapsedMs,
} from './timers';

const T0 = 1_000_000;

describe('rest timer', () => {
  it('defaults to 120 seconds', () => {
    expect(restInit().durationMs).toBe(DEFAULT_REST_MS);
    expect(DEFAULT_REST_MS).toBe(120_000);
  });

  it('counts down from absolute timestamps and survives a long gap (screen lock)', () => {
    let s = restStart(restInit(), T0);
    // Phone locked for 5 minutes: JS was frozen, but the timestamp is still the truth
    const later = T0 + 5 * 60_000;
    const { state, fire } = restTick(s, later);
    expect(state.status).toBe('finished');
    expect(fire).toBe(true);
    expect(restRemainingMs(state, later)).toBe(0);
  });

  it('shows remaining time during a countdown', () => {
    const s = restStart(restInit(), T0);
    expect(restRemainingMs(s, T0 + 30_000)).toBe(90_000);
  });

  it('fires the alert exactly once per countdown', () => {
    let s = restStart(restInit(10_000), T0);
    const first = restTick(s, T0 + 10_000);
    expect(first.fire).toBe(true);
    const second = restTick(first.state, T0 + 20_000);
    expect(second.fire).toBe(false);
  });

  it('pause keeps remaining time; resume continues from it', () => {
    let s = restStart(restInit(), T0);
    s = restPause(s, T0 + 40_000);
    expect(s.status).toBe('paused');
    expect(restRemainingMs(s, T0 + 999_999)).toBe(80_000);
    s = restResume(s, T0 + 100_000);
    expect(restRemainingMs(s, T0 + 110_000)).toBe(70_000);
  });

  it('+30s extends a running, paused and idle timer', () => {
    let running = restAddTime(restStart(restInit(), T0), T0);
    expect(restRemainingMs(running, T0)).toBe(150_000);

    let paused = restAddTime(restPause(restStart(restInit(), T0), T0 + 20_000), T0 + 20_000);
    expect(restRemainingMs(paused, T0 + 20_000)).toBe(130_000);

    const idle = restAddTime(restInit(), T0);
    expect(restRemainingMs(idle, T0)).toBe(150_000);
  });

  it('reset returns to the full duration and clears the alert', () => {
    const fired = restTick(restStart(restInit(1000), T0), T0 + 1000).state;
    const reset = restReset(fired);
    expect(reset.status).toBe('idle');
    expect(restRemainingMs(reset, T0)).toBe(1000);
    expect(reset.alerted).toBe(false);
  });

  it('a new countdown after finishing can alert again', () => {
    let s = restTick(restStart(restInit(1000), T0), T0 + 1000).state;
    s = restStart(s, T0 + 5000);
    expect(restTick(s, T0 + 6000).fire).toBe(true);
  });
});

describe('workout timer', () => {
  it('excludes paused time from elapsed', () => {
    let c = workoutClockStart(T0);
    c = workoutClockPause(c, T0 + 60_000); // 60 s active
    expect(workoutElapsedMs(c, T0 + 10 * 60_000)).toBe(60_000); // still paused
    c = workoutClockResume(c, T0 + 10 * 60_000);
    expect(workoutElapsedMs(c, T0 + 10 * 60_000 + 30_000)).toBe(90_000);
  });

  it('keeps running across a long gap without losing time (app switch / lock)', () => {
    const c = workoutClockStart(T0);
    expect(workoutElapsedMs(c, T0 + 45 * 60_000)).toBe(45 * 60_000);
  });

  it('finish freezes elapsed time', () => {
    let c = workoutClockFinish(workoutClockStart(T0), T0 + 30_000);
    expect(c.status).toBe('finished');
    expect(c.endedAt).toBe(T0 + 30_000);
    expect(workoutElapsedMs(c, T0 + 999_999)).toBe(30_000);
  });

  it('is idle before start and ignores pause/finish while idle', () => {
    const idle = workoutClockInit();
    expect(workoutElapsedMs(idle, T0)).toBe(0);
    expect(workoutClockPause(idle, T0)).toBe(idle);
    expect(workoutClockFinish(idle, T0)).toBe(idle);
  });
});

describe('formatDuration', () => {
  it('formats mm:ss and h:mm:ss', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(125_900)).toBe('02:05');
    expect(formatDuration(3_723_000)).toBe('1:02:03');
  });
});

describe('rest restart when a set completes while a timer runs', () => {
  it('restarts a running 180 s countdown at 150 s, without a reset', () => {
    const running = restStart(restInit(180_000), T0);
    const elapsedNow = T0 + 20_000;
    expect(restRemainingMs(running, elapsedNow)).toBe(160_000);

    const restarted = restRestartWith(150_000, elapsedNow);
    expect(restRemainingMs(restarted, elapsedNow)).toBe(150_000);
    expect(restarted.status).toBe('running');
  });

  it('restarts a running 150 s countdown at 120 s', () => {
    const running = restStart(restInit(150_000), T0);
    const restarted = restRestartWith(120_000, T0 + 5_000);
    expect(restRemainingMs(running, T0 + 5_000)).toBe(145_000);
    expect(restRemainingMs(restarted, T0 + 5_000)).toBe(120_000);
  });

  it('drops the extra time and the fired alert of the previous countdown', () => {
    const old = restAddTime(restStart(restInit(120_000), T0), T0 + 1, 30_000);
    const fired = { ...old, alerted: true, status: 'finished' as const };
    const restarted = restRestartWith(120_000, T0 + 130_000);
    expect(restarted.extraMs).toBe(0);
    expect(restarted.alerted).toBe(false);
    expect(restRemainingMs(restarted, T0 + 130_000)).toBe(120_000);
    expect(fired.alerted).toBe(true);
  });

  it('restarts a paused countdown at the new duration as well', () => {
    const paused = restPause(restStart(restInit(180_000), T0), T0 + 10_000);
    const restarted = restRestartWith(150_000, T0 + 12_000);
    expect(restRemainingMs(restarted, T0 + 12_000)).toBe(150_000);
  });
});

describe('rest timer carryover between workouts', () => {
  it('a cleared rest timer is idle with full time, not the previous countdown', () => {
    const previous = restStart(restInit(150_000), T0);
    const cleared = restCleared(previous.durationMs);
    expect(cleared.status).toBe('idle');
    expect(cleared.segmentStartedAt).toBeNull();
    expect(restRemainingMs(cleared, T0 + 60_000)).toBe(150_000);
  });

  it('a cleared timer never fires an alert for the earlier countdown', () => {
    const previous = restStart(restInit(120_000), T0);
    const cleared = restCleared(previous.durationMs);
    // Even far past the old end time, nothing runs and nothing is alerted.
    expect(restRemainingMs(cleared, T0 + 10 * 60_000)).toBe(120_000);
    expect(cleared.alerted).toBe(false);
  });
});
