import { describe, expect, it } from 'vitest';
import { currentStreak, pullUpBest, pullUpBests, workoutsThisWeek, type SummaryWorkout } from './summary';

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
  const pullUps = (sets: SummaryWorkout['exercises'][number]['sets'], name = 'Pull-ups'): SummaryWorkout['exercises'] => [{ name, sets }];
  const set = (reps: number, assistance: string | null = null, completed = true) => ({ reps, completed, assistance });

  it('is the most reps of an unassisted completed pull-up set, with its date', () => {
    const list = [
      finished(1, pullUps([set(1)])),
      finished(2, pullUps([set(3)])),
    ];
    expect(pullUpBest(list)).toEqual({ reps: 3, date: list[1].startedAt });
  });

  it('ignores band-assisted and unfinished sets', () => {
    const list = [finished(1, pullUps([set(8, 'green'), set(9, null, false)]))];
    expect(pullUpBest(list)).toBeNull();
  });

  it('counts imported history under the Italian name with the English alias', () => {
    // The real import stores this name: "Trazioni alla sbarra (Pull ups)", with a blank assistance (not null).
    const list = [finished(3, pullUps([set(6, '')], 'Trazioni alla sbarra (Pull ups)'))];
    expect(pullUpBest(list)).toEqual({ reps: 6, date: list[0].startedAt });
  });

  it('counts the case, spacing and plural variants of Pull-ups together', () => {
    const list = [
      finished(4, pullUps([set(4)], 'Pull Ups')),
      finished(2, pullUps([set(5, '')], 'pull-up')),
      finished(1, pullUps([set(2)], 'Pull-ups')),
    ];
    expect(pullUpBest(list)).toEqual({ reps: 5, date: list[1].startedAt });
  });

  it('never labels assisted or negative variants as the unassisted best', () => {
    const list = [
      finished(1, pullUps([set(12, 'Band')], 'Band pull up')),
      finished(2, pullUps([set(9, null)], 'Trazioni assistite')),
      finished(3, pullUps([set(7, null)], 'Pull-up negatives')),
      finished(4, pullUps([set(8, null)], 'Trazioni alla sbarra presa inversa (Chin ups)')),
      finished(5, pullUps([set(10, null)], 'Australian pull ups')),
    ];
    expect(pullUpBest(list)).toBeNull();
  });

  it('keeps the clean best when assisted sets are logged alongside it', () => {
    const list = [
      finished(1, pullUps([set(14, 'Band')], 'Band pull up')),
      finished(2, pullUps([set(3, null)], 'Pull-ups')),
    ];
    expect(pullUpBest(list)).toEqual({ reps: 3, date: list[1].startedAt });
  });
});

describe('pullUpBests (unassisted and with recorded weight, kept apart)', () => {
  type Sets = SummaryWorkout['exercises'][number]['sets'];
  const pullUps = (sets: Sets, name = 'Trazioni alla sbarra (Pull ups)') => [{ name, sets }];
  const set = (reps: number, weightKg: number | null, assistance: string | null = null) => ({
    reps,
    completed: true,
    assistance,
    weightKg,
  });

  it('does not count 45 kg x 12 (the 2025-09-06 header) as the unassisted best', () => {
    const list = [finished(1, pullUps([set(12, 45)]))];
    const best = pullUpBests(list);
    expect(best.unassisted).toBeNull();
    expect(best.withWeight).toEqual({ reps: 12, weightKg: 45, date: list[0].startedAt });
  });

  it('counts 0 kg x 1 as an unassisted pull-up', () => {
    const list = [finished(1, pullUps([set(1, 0)]))];
    expect(pullUpBests(list).unassisted).toEqual({ reps: 1, date: list[0].startedAt });
  });

  it('counts a set with no recorded weight and no assistance as unassisted', () => {
    const list = [finished(1, pullUps([set(5, null, '')]))];
    expect(pullUpBests(list).unassisted).toEqual({ reps: 5, date: list[0].startedAt });
  });

  it('keeps the unassisted best separate from a higher weighted set', () => {
    const list = [
      finished(1, pullUps([set(1, 0)])),
      finished(2, pullUps([set(12, 45)])),
    ];
    const best = pullUpBests(list);
    expect(best.unassisted).toEqual({ reps: 1, date: list[0].startedAt });
    expect(best.withWeight).toEqual({ reps: 12, weightKg: 45, date: list[1].startedAt });
  });

  it('excludes a band-assisted set under the Pull-ups name from both bests', () => {
    const list = [finished(1, pullUps([set(8, null, 'Band')]))];
    expect(pullUpBests(list)).toEqual({ unassisted: null, withWeight: null });
  });

  it('excludes band-assisted, negatives, feet-assisted and Australian names from both bests', () => {
    const list = [
      finished(1, pullUps([set(12, null)], 'Band-assisted pull-ups')),
      finished(2, pullUps([set(9, null)], 'Band pull up')),
      finished(3, pullUps([set(7, null)], 'Pull-up negatives')),
      finished(4, pullUps([set(8, null)], 'Feet-assisted pull-ups')),
      finished(5, pullUps([set(10, null)], 'Australian pull ups')),
      finished(6, pullUps([set(9, null)], 'Trazioni assistite')),
    ];
    expect(pullUpBests(list)).toEqual({ unassisted: null, withWeight: null });
  });

  it('ignores unfinished and not completed sets', () => {
    const list = [
      finished(1, pullUps([{ reps: 6, completed: false, assistance: null, weightKg: null }])),
      { ...finished(2, pullUps([set(7, null)])), status: 'active' as const },
    ];
    expect(pullUpBests(list)).toEqual({ unassisted: null, withWeight: null });
  });
});
