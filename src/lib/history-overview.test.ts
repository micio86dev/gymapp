import { describe, expect, it } from 'vitest';
import {
  compareToRoutine,
  completionPct,
  overviewSeries,
  parseTargetRange,
  type OverviewWorkout,
  type TargetExercise,
} from './history-overview';

type SetLike = OverviewWorkout['exercises'][number]['sets'][number];

const set = (patch: Partial<SetLike> = {}): SetLike => ({
  weightKg: 50,
  reps: 10,
  durationSec: null,
  assistance: null,
  completed: true,
  ...patch,
});
const workout = (startedAt: Date, exercises: OverviewWorkout['exercises'], status: 'active' | 'finished' = 'finished'): OverviewWorkout => ({
  status,
  startedAt: startedAt.getTime(),
  exercises,
});
const target = (patch: Partial<TargetExercise> = {}): TargetExercise => ({
  name: 'Chest press',
  targetSets: 3,
  targetReps: '10-12',
  suggestedWeightKg: 50,
  ...patch,
});
const press = (...sets: SetLike[]) => ({ name: 'Chest press', sets });

describe('overviewSeries', () => {
  const now = new Date(2026, 11, 16, 12).getTime(); // Wednesday

  it('returns 12 calendar months ending with the current one, empty months included', () => {
    const series = overviewSeries([], 'months', 'sets', now);
    expect(series.starts).toHaveLength(12);
    expect(series.starts[0]).toBe(new Date(2026, 0, 1).getTime());
    expect(series.starts[11]).toBe(new Date(2026, 11, 1).getTime());
    expect(series.total).toEqual(Array(12).fill(0));
    expect(series.groups).toEqual([]);
  });

  it('returns 12 weeks starting on Monday', () => {
    const series = overviewSeries([], 'weeks', 'sets', now);
    expect(series.starts[11]).toBe(new Date(2026, 11, 14).getTime());
    expect(series.starts[0]).toBe(new Date(2026, 8, 28).getTime());
  });

  it('counts completed sets in total and per muscle group, in group order', () => {
    const w = workout(new Date(2026, 11, 2), [
      { name: 'Leg extension', sets: [set()] },
      press(set(), set(), set({ completed: false })),
    ]);
    const series = overviewSeries([w], 'months', 'sets', now);
    expect(series.total[11]).toBe(3);
    expect(series.groups.map((g) => [g.group, g.values[11]])).toEqual([
      ['chest', 2],
      ['legs', 1],
    ]);
  });

  it('sums weight times reps for volume, without assisted or timed sets', () => {
    const w = workout(new Date(2026, 11, 2), [
      press(set(), set({ assistance: 'red band' }), set({ weightKg: null })),
      { name: 'Plank', sets: [set({ reps: 30 })] },
    ]);
    const series = overviewSeries([w], 'months', 'volume', now);
    expect(series.total[11]).toBe(500);
    expect(series.groups.map((g) => g.group)).toEqual(['chest']);
  });

  it('ignores active workouts and workouts outside the window', () => {
    const old = workout(new Date(2025, 11, 31), [press(set())]);
    const active = workout(new Date(2026, 11, 2), [press(set())], 'active');
    expect(overviewSeries([old, active], 'months', 'sets', now).total).toEqual(Array(12).fill(0));
  });
});

describe('completionPct', () => {
  it('is the completed share of the sets the workout was logged with', () => {
    expect(completionPct([press(set(), set(), set({ completed: false }))])).toBe(67);
  });

  it('does not depend on the routine as it is today: a fully done workout stays at 100', () => {
    // The plan is snapshotted as set rows when the workout starts; editing the routine later must not change it.
    expect(completionPct([press(set(), set(), set(), set())])).toBe(100);
    expect(completionPct.length).toBe(1);
  });

  it('counts an exercise that was left untouched', () => {
    expect(completionPct([press(set(), set()), { name: 'Leg extension', sets: [set({ completed: false }), set({ completed: false })] }])).toBe(50);
  });

  it('is null with nothing planned', () => {
    expect(completionPct([])).toBeNull();
  });
});

describe('parseTargetRange', () => {
  it.each([
    ['10', { min: 10, max: 10 }],
    ['8-12', { min: 8, max: 12 }],
    ['30-45s', { min: 30, max: 45 }],
    ['max', null],
    ['', null],
    [null, null],
  ])('%s', (input, expected) => {
    expect(parseTargetRange(input)).toEqual(expected);
  });
});

describe('compareToRoutine', () => {
  it('is 0 inside the rep range at the suggested weight', () => {
    expect(compareToRoutine([press(set({ reps: 11 }))], [target()]).overallPct).toBe(0);
  });

  it('is positive above the range and negative below it', () => {
    expect(compareToRoutine([press(set({ reps: 15 }))], [target()]).overallPct).toBe(25);
    expect(compareToRoutine([press(set({ reps: 8 }))], [target()]).overallPct).toBe(-20);
  });

  it('includes the weight against the suggested weight', () => {
    expect(compareToRoutine([press(set({ weightKg: 55 }))], [target()]).overallPct).toBe(10);
  });

  it('ignores the weight of assisted sets and of exercises with no suggested weight', () => {
    expect(compareToRoutine([press(set({ weightKg: 5, assistance: 'band' }))], [target()]).overallPct).toBe(0);
    expect(compareToRoutine([press(set({ weightKg: 90 }))], [target({ suggestedWeightKg: null })]).overallPct).toBe(0);
  });

  it('compares seconds for timed exercises', () => {
    const plank = { name: 'Plank', sets: [set({ weightKg: null, reps: null, durationSec: 54 })] };
    expect(compareToRoutine([plank], [target({ name: 'Plank', targetReps: '30-45s', suggestedWeightKg: null })]).overallPct).toBe(20);
  });

  it('averages the exercises and reports each one by key', () => {
    const result = compareToRoutine(
      [press(set({ weightKg: 55 })), { name: 'Leg extension', sets: [set({ reps: 8 })] }],
      [target(), target({ name: 'Leg extension' })],
    );
    expect(result.overallPct).toBe(-5);
    expect(result.byKey.get('chestpress')).toBe(10);
    expect(result.byKey.get('legextension')).toBe(-20);
  });

  it('is null without a routine, without completed sets or without a usable target', () => {
    expect(compareToRoutine([press(set())], null).overallPct).toBeNull();
    expect(compareToRoutine([press(set({ completed: false }))], [target()]).overallPct).toBeNull();
    expect(compareToRoutine([press(set())], [target({ targetReps: 'max' })]).overallPct).toBeNull();
  });
});
