import { describe, expect, it } from 'vitest';
import { currentStreak, pullUpBest, workoutsThisWeek, type SummaryWorkout } from './summary';

const DAY = 24 * 60 * 60 * 1000;
const at = (d: Date) => d.getTime();
const NOW = at(new Date(2026, 11, 15, 12, 0)); // 15 Dec 2026, noon local

const finished = (daysAgo: number, exercises: SummaryWorkout['exercises'] = []): SummaryWorkout => ({
  status: 'finished',
  startedAt: NOW - daysAgo * DAY,
  exercises,
});

describe('workoutsThisWeek', () => {
  it('counts finished workouts from the last seven days only', () => {
    const list = [finished(0), finished(3), finished(8), { ...finished(1), status: 'active' as const }];
    expect(workoutsThisWeek(list, NOW)).toBe(2);
  });
});

describe('currentStreak', () => {
  it('counts consecutive days back from today', () => {
    expect(currentStreak([finished(0), finished(1), finished(2)], NOW)).toBe(3);
  });
  it('a streak survives until today if the last workout was yesterday', () => {
    expect(currentStreak([finished(1), finished(2)], NOW)).toBe(2);
  });
  it('a daylight-saving change does not skip a day in the streak', () => {
    // Fri, Sat, Sun across the end of March 2026 (the Italian change falls on the Sunday).
    const dst = [
      { status: 'finished' as const, startedAt: new Date(2026, 2, 27, 18).getTime(), exercises: [] },
      { status: 'finished' as const, startedAt: new Date(2026, 2, 28, 18).getTime(), exercises: [] },
      { status: 'finished' as const, startedAt: new Date(2026, 2, 29, 18).getTime(), exercises: [] },
    ];
    expect(currentStreak(dst, new Date(2026, 2, 30, 0, 30).getTime())).toBe(3);
    expect(currentStreak(dst, new Date(2026, 2, 30, 12).getTime())).toBe(3);
  });
  it('breaks on a missed day', () => {
    expect(currentStreak([finished(0), finished(2)], NOW)).toBe(1);
  });
  it('ignores a workout dated after now', () => {
    expect(currentStreak([finished(-1)], NOW)).toBe(0);
  });
  it('is zero with no recent workout', () => {
    expect(currentStreak([finished(5)], NOW)).toBe(0);
  });
});

describe('pullUpBest', () => {
  const pullUps = (sets: SummaryWorkout['exercises'][number]['sets']): SummaryWorkout['exercises'] => [{ name: 'Pull-ups', sets }];
  it('is the most reps of an unassisted completed pull-up set', () => {
    const list = [
      finished(1, pullUps([{ reps: 1, completed: true, assistance: null }])),
      finished(2, pullUps([{ reps: 3, completed: true, assistance: null }])),
    ];
    expect(pullUpBest(list)).toBe(3);
  });
  it('ignores band-assisted and unfinished sets', () => {
    const list = [finished(1, pullUps([{ reps: 8, completed: true, assistance: 'green' }, { reps: 9, completed: false, assistance: null }]))];
    expect(pullUpBest(list)).toBeNull();
  });
});
