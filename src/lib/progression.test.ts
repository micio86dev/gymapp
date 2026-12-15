import { describe, expect, it } from 'vitest';
import {
  estimated1RM,
  exerciseProgression,
  historySetsFromWorkouts,
  metricBest,
  metricPoints,
  metricTrend,
  parseMetric,
  sessionHistory,
  type HistorySet,
} from './progression';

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

describe('progression metrics (each one traceable to its listed sets)', () => {
  // Leg press history: the session of 2 Oct and the session of 9 Oct, as in the production report.
  const OCT2 = 1_696_204_800_000;
  const OCT9 = OCT2 + 7 * 86_400_000;
  const legs = (over: Partial<HistorySet>) => row({ exerciseName: 'Leg press', ...over });
  const sets: HistorySet[] = [
    legs({ workoutId: 'a', workoutStartedAt: OCT2, weightKg: 120, reps: 10 }),
    legs({ workoutId: 'a', workoutStartedAt: OCT2, weightKg: 130, reps: 8 }),
    legs({ workoutId: 'b', workoutStartedAt: OCT9, weightKg: 148.5, reps: 16 }),
    legs({ workoutId: 'b', workoutStartedAt: OCT9, weightKg: 175, reps: 8 }),
  ];

  it('max weight: the heaviest set, not the one with the highest 1RM estimate', () => {
    const best = metricBest(metricPoints(sets, 'Leg press', 'maxWeight'));
    expect(best).not.toBeNull();
    expect(best!.value).toBe(175);
    expect(best!.basis).toEqual([sets[3]]);
  });

  it('estimated 1RM: the Epley value of the set that produced it', () => {
    const best = metricBest(metricPoints(sets, 'Leg press', 'estimated1RM'));
    expect(best!.value).toBe(227.7);
    expect(best!.basis).toEqual([sets[2]]);
    // Epley for 148.5 kg x 16 = 148.5 * (1 + 16 / 30) = 227.7, and 175 kg x 8 = 221.7 is lower.
    expect(estimated1RM(175, 8)).toBeCloseTo(221.67, 1);
  });

  it('volume: the sum of weight times reps of each session, listing every set counted', () => {
    const points = metricPoints(sets, 'Leg press', 'sessionVolume');
    expect(points.map((p) => p.value)).toEqual([1200 + 1040, 2376 + 1400]);
    expect(points[1].basis).toHaveLength(2);
  });

  it('reps: the most reps in one set, used when an exercise has no weighted sets', () => {
    const bodyweight: HistorySet[] = [
      row({ exerciseName: 'Plank', workoutId: 'p1', workoutStartedAt: OCT2, weightKg: null, reps: 30 }),
      row({ exerciseName: 'Plank', workoutId: 'p2', workoutStartedAt: OCT9, weightKg: null, reps: 45 }),
    ];
    const points = metricPoints(bodyweight, 'Plank', 'maxReps');
    expect(metricBest(points)!.value).toBe(45);
    expect(metricPoints(bodyweight, 'Plank', 'maxWeight')).toEqual([]);
  });

  it('assisted sets never feed the weight metrics', () => {
    const withBand = [...sets, legs({ workoutId: 'b', workoutStartedAt: OCT9, weightKg: 300, reps: 20, assistance: 'green band' })];
    expect(metricBest(metricPoints(withBand, 'Leg press', 'maxWeight'))!.value).toBe(175);
    expect(metricBest(metricPoints(withBand, 'Leg press', 'estimated1RM'))!.value).toBe(227.7);
  });

  it('trend: last session minus previous session, with the percentage of the previous value', () => {
    const trend = metricTrend(metricPoints(sets, 'Leg press', 'estimated1RM'));
    expect(trend).not.toBeNull();
    // Previous session: 130 x 8 gives 164.67 and 120 x 10 gives 160.0, so its best is 164.7.
    expect(trend!.previous.value).toBe(164.7);
    expect(trend!.last.value).toBe(227.7);
    expect(trend!.delta).toBe(63);
    expect(trend!.deltaPct).toBe(38.3);
  });

  it('trend needs two sessions, otherwise it is null (no percentage from nothing)', () => {
    expect(metricTrend(metricPoints(sets.slice(0, 2), 'Leg press', 'estimated1RM'))).toBeNull();
  });

  it('points are oldest first and carry the date range of the sessions', () => {
    const points = metricPoints(sets, 'Leg press', 'maxWeight');
    expect(points.map((p) => p.date)).toEqual([OCT2, OCT9]);
  });
});

describe('parseMetric', () => {
  it('returns the metric named by a select value', () => {
    expect(parseMetric('maxReps')).toBe('maxReps');
    expect(parseMetric('estimated1RM')).toBe('estimated1RM');
  });

  it('returns null for a value that is not a known metric', () => {
    expect(parseMetric('bodyweight')).toBeNull();
    expect(parseMetric('')).toBeNull();
  });
});

describe('metric edge cases', () => {
  const point = (workoutId: string, date: number, value: number) => ({ workoutId, date, value, basis: [] });

  it('metricBest: a tie goes to the more recent session', () => {
    const best = metricBest([point('old', 1, 80), point('new', 2, 80)]);
    expect(best?.workoutId).toBe('new');
  });

  it('metricBest: is null when there are no points', () => {
    expect(metricBest([])).toBeNull();
  });

  it('metricTrend: no percentage when the previous value is zero', () => {
    const trend = metricTrend([point('a', 1, 0), point('b', 2, 12)]);
    expect(trend?.delta).toBe(12);
    expect(trend?.deltaPct).toBeNull();
  });
});
