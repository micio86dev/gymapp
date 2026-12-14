import { describe, expect, it } from 'vitest';
import { estimated1RM, exerciseProgression, historySetsFromWorkouts, sessionHistory, type HistorySet } from './progression';

const row = (over: Partial<HistorySet>): HistorySet => ({
  exerciseName: 'Squat',
  workoutId: 'w',
  workoutStartedAt: 0,
  weightKg: 100,
  reps: 5,
  assistance: null,
  completed: true,
  ...over,
});

describe('estimated1RM', () => {
  it('returns the lift itself for a single rep and Epley otherwise', () => {
    expect(estimated1RM(100, 1)).toBe(100);
    expect(estimated1RM(100, 10)).toBeCloseTo(133.33, 2);
  });
});

describe('sessionHistory', () => {
  it('counts assisted sets without kg, and reports the band of the best set', () => {
    const sets = [
      row({ workoutId: 'a', workoutStartedAt: 1, weightKg: null, reps: 6, assistance: 'black + red' }),
      row({ workoutId: 'b', workoutStartedAt: 2, weightKg: null, reps: 8, assistance: 'green' }),
    ];
    const history = sessionHistory(sets, 'squat');
    expect(history.map((s) => s.topSetAssistance)).toEqual(['black + red', 'green']);
    expect(history.every((s) => s.bestEstimated1RMKg === null)).toBe(true);
  });

  it('ignores incomplete sets and other exercises', () => {
    const sets = [row({ completed: false }), row({ exerciseName: 'Bench' }), row({})];
    expect(sessionHistory(sets, 'Squat')).toHaveLength(1);
  });
});

describe('exerciseProgression', () => {
  it('compares the last two sessions by estimated 1RM', () => {
    const sets = [
      row({ workoutId: 'a', workoutStartedAt: 1, weightKg: 100, reps: 5 }),
      row({ workoutId: 'b', workoutStartedAt: 2, weightKg: 105, reps: 5 }),
    ];
    const p = exerciseProgression(sets, 'Squat');
    // Epley: 105 x (1 + 5/30) = 122.5 and 100 x (1 + 5/30) = 116.7, so the change is 5.8
    expect(p.changeInEstimated1RMKg).toBe(5.8);
    expect(p.bestSet?.weightKg).toBe(105);
  });

  it('has no change when there is only one session', () => {
    expect(exerciseProgression([row({})], 'Squat').changeInEstimated1RMKg).toBeNull();
  });
});

describe('historySetsFromWorkouts', () => {
  it('uses finished workouts only and flattens exercises and sets', () => {
    const rows = historySetsFromWorkouts([
      {
        id: 'done',
        status: 'finished',
        startedAt: 10,
        exercises: [{ name: 'Row', sets: [{ weightKg: 40, reps: 8, assistance: null, completed: true }] }],
      },
      { id: 'live', status: 'active', startedAt: 20, exercises: [{ name: 'Row', sets: [] }] },
    ]);
    expect(rows).toEqual([
      { exerciseName: 'Row', workoutId: 'done', workoutStartedAt: 10, weightKg: 40, reps: 8, assistance: null, completed: true },
    ]);
  });
});
