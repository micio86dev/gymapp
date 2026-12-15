import { describe, expect, it } from 'vitest';
import { lastCompletedSet, nextPendingExercise, previousSetFor, type AssistExercise, type AssistWorkout } from './workout-assist';

const set = (position: number, over: Partial<AssistExercise['sets'][number]> = {}) => ({
  id: `s${position}`,
  position,
  weightKg: null,
  reps: null,
  assistance: null,
  completed: false,
  ...over,
});

const finished = (startedAt: number, exercises: AssistExercise[]): AssistWorkout => ({ status: 'finished', startedAt, exercises });

describe('previousSetFor', () => {
  const older = finished(1, [{ id: 'e1', name: 'Pull-ups', sets: [set(0, { reps: 3 })] }]);
  const newer = finished(2, [{ id: 'e2', name: 'pull-ups ', sets: [set(0, { reps: 5 }), set(1, { reps: 4, weightKg: 0 })] }]);

  it('uses the most recent finished workout with the same exercise name', () => {
    expect(previousSetFor([older, newer], 'Pull-ups', 0)?.reps).toBe(5);
  });
  it('uses the set at the same position', () => {
    expect(previousSetFor([newer], 'Pull-ups', 1)).toEqual({ weightKg: 0, reps: 4, assistance: null });
  });
  it('is null when there is no such set or no history', () => {
    expect(previousSetFor([newer], 'Pull-ups', 2)).toBeNull();
    expect(previousSetFor([], 'Pull-ups', 0)).toBeNull();
  });
  it('ignores active workouts', () => {
    const active = { ...newer, status: 'active' as const };
    expect(previousSetFor([active], 'Pull-ups', 0)).toBeNull();
  });
});

describe('nextPendingExercise', () => {
  it('returns the first exercise with an unfinished set', () => {
    const list = [
      { id: 'a', name: 'A', sets: [set(0, { completed: true })] },
      { id: 'b', name: 'B', sets: [set(0)] },
    ];
    expect(nextPendingExercise(list)?.id).toBe('b');
  });
  it('is null when every set is done', () => {
    expect(nextPendingExercise([{ id: 'a', name: 'A', sets: [set(0, { completed: true })] }])).toBeNull();
  });
});

describe('lastCompletedSet', () => {
  it('is the last completed set of the last exercise that has one', () => {
    const list = [
      { id: 'a', name: 'A', sets: [set(0, { completed: true }), set(1, { completed: true })] },
      { id: 'b', name: 'B', sets: [set(0, { completed: true }), set(1)] },
    ];
    expect(lastCompletedSet(list)?.id).toBe('s0');
  });
  it('is null when nothing is completed', () => {
    expect(lastCompletedSet([{ id: 'a', name: 'A', sets: [set(0)] }])).toBeNull();
  });
});
