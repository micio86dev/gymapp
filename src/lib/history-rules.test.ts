import { describe, expect, it } from 'vitest';
import { pullUpBest, type SummaryWorkout } from './summary';
import { exerciseProgression, historySetsFromWorkouts, type WorkoutLike } from './progression';
import { previousSetFor, type AssistWorkout } from './workout-assist';

const finished = (startedAt: number, exerciseName: string, sets: WorkoutLike['exercises'][number]['sets']): WorkoutLike => ({
  id: `w${startedAt}`,
  status: 'finished',
  startedAt,
  exercises: [{ name: exerciseName, sets }],
});

describe('best pull-up summary', () => {
  const summary = (name: string, assistance: string | null): SummaryWorkout => ({
    status: 'finished',
    startedAt: 1,
    exercises: [{ name, sets: [{ reps: 6, completed: true, assistance }] }],
  });

  it('counts a clean set whose assistance is blank (as imports store it)', () => {
    expect(pullUpBest([summary('Pull-ups', '')])).toEqual({ reps: 6, date: 1 });
    expect(pullUpBest([summary('Pull-ups', '   ')])).toEqual({ reps: 6, date: 1 });
  });

  it('counts the variants of the name (Pull Ups, pullups)', () => {
    expect(pullUpBest([summary('Pull Ups', null)])).toEqual({ reps: 6, date: 1 });
    expect(pullUpBest([summary('pullups', null)])).toEqual({ reps: 6, date: 1 });
  });

  it('still ignores assisted sets and other exercises', () => {
    expect(pullUpBest([summary('Pull-ups', 'band')])).toBeNull();
    expect(pullUpBest([summary('Pull-up negatives', null)])).toBeNull();
  });
});

describe('best set in progression', () => {
  it('does not call a band-assisted weighted set the best set', () => {
    const workouts = [
      finished(1, 'Pull-ups', [{ weightKg: 10, reps: 8, assistance: 'band', completed: true }]),
      finished(2, 'Pull-ups', [{ weightKg: null, reps: 5, assistance: null, completed: true }]),
    ];
    const p = exerciseProgression(historySetsFromWorkouts(workouts), 'Pull-ups');
    expect(p.bestSet?.assistance).toBeNull();
    expect(p.bestSet?.reps).toBe(5);
  });

  it('keeps history across name variants (Pull Ups counts as Pull-ups)', () => {
    const workouts = [finished(1, 'Pull Ups', [{ weightKg: null, reps: 7, assistance: null, completed: true }])];
    const p = exerciseProgression(historySetsFromWorkouts(workouts), 'Pull-ups');
    expect(p.bestSet?.reps).toBe(7);
  });
});

describe('previous set matching', () => {
  it('finds last time under a name variant', () => {
    const history: AssistWorkout[] = [
      {
        status: 'finished',
        startedAt: 1,
        exercises: [
          {
            id: 'e',
            name: 'Pike pushup',
            sets: [{ id: 's', position: 0, weightKg: null, reps: 9, assistance: null, completed: true }],
          },
        ],
      },
    ];
    expect(previousSetFor(history, 'Pike push up', 0)?.reps).toBe(9);
  });
});
