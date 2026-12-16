import { describe, expect, it } from 'vitest';
import { startWorkoutRecords, type StartRoutine } from './workout-plan';

const NOW = 1_700_000_000_000;
let counter = 0;
const newId = () => `id-${++counter}`;

const day1: StartRoutine = {
  id: 'routine-day-1',
  name: 'Day 1',
  exercises: [
    { name: 'Pull-ups', notes: 'Iron Gym', targetSets: 3 },
    { name: 'Chest press', notes: undefined, targetSets: 2 },
    { name: 'Plank', notes: null, targetSets: null },
  ],
};

describe('startWorkoutRecords', () => {
  it('starts a workout record from the routine, active with no elapsed time', () => {
    const [workout] = startWorkoutRecords({ routine: day1, defaultName: 'Workout', workoutId: 'w1', newId, now: NOW });
    expect(workout.entity).toBe('workout');
    expect(workout.record).toMatchObject({
      id: 'w1',
      name: 'Day 1',
      routineId: 'routine-day-1',
      status: 'active',
      startedAt: NOW,
      endedAt: null,
      elapsedMs: 0,
    });
  });

  it('uses the default name and no routine for a free workout: just the workout record', () => {
    const records = startWorkoutRecords({ routine: null, defaultName: 'Free workout', workoutId: 'w2', newId, now: NOW });
    expect(records).toHaveLength(1);
    expect(records[0].record).toMatchObject({ name: 'Free workout', routineId: null });
  });

  it('creates one exercise per routine exercise, in order, carrying its notes (null when unset)', () => {
    const records = startWorkoutRecords({ routine: day1, defaultName: 'Workout', workoutId: 'w3', newId, now: NOW });
    const exercises = records.filter((r) => r.entity === 'workoutExercise');
    expect(exercises.map((e) => e.record.name)).toEqual(['Pull-ups', 'Chest press', 'Plank']);
    expect(exercises.map((e) => e.record.position)).toEqual([0, 1, 2]);
    expect(exercises.map((e) => e.record.notes)).toEqual(['Iron Gym', null, null]);
    expect(exercises.every((e) => e.record.workoutId === 'w3')).toBe(true);
  });

  it('creates the target number of empty sets per exercise, numbered from zero, and one set when no target is set', () => {
    const records = startWorkoutRecords({ routine: day1, defaultName: 'Workout', workoutId: 'w4', newId, now: NOW });
    const sets = records.filter((r) => r.entity === 'workoutSet');
    // 3 + 2 + 1 (null target means one set)
    expect(sets).toHaveLength(6);
    const pullUpsId = records.find((r) => r.entity === 'workoutExercise' && r.record.name === 'Pull-ups')!.record.id;
    const pullUpSets = sets.filter((s) => s.record.workoutExerciseId === pullUpsId);
    expect(pullUpSets.map((s) => s.record.position)).toEqual([0, 1, 2]);
    expect(pullUpSets.every((s) => s.record.completed === false && s.record.weightKg === null && s.record.reps === null)).toBe(true);
  });

  it('gives every record a fresh id and the workout id on each child', () => {
    const records = startWorkoutRecords({ routine: day1, defaultName: 'Workout', workoutId: 'w5', newId, now: NOW });
    const ids = records.map((r) => r.record.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(records.filter((r) => r.entity !== 'workout').every((r) => r.record.workoutId === 'w5')).toBe(true);
  });
});

describe('startWorkoutRecords rest', () => {
  it('copies the routine exercise rest onto the workout exercise', () => {
    const records = startWorkoutRecords({
      routine: { id: 'r', name: 'Day 1', exercises: [{ name: 'Pull-ups', notes: null, targetSets: 1, restSeconds: 180 }] },
      defaultName: 'Workout',
      workoutId: 'w',
      newId,
      now: NOW,
    });
    const exercise = records.find((r) => r.entity === 'workoutExercise');
    expect(exercise?.record.restSeconds).toBe(180);
  });

  it('stores no rest when the routine exercise has none', () => {
    const records = startWorkoutRecords({
      routine: { id: 'r', name: 'Day 1', exercises: [{ name: 'Push-ups', notes: null, targetSets: 1 }] },
      defaultName: 'Workout',
      workoutId: 'w',
      newId,
      now: NOW,
    });
    const exercise = records.find((r) => r.entity === 'workoutExercise');
    expect(exercise?.record.restSeconds).toBeNull();
  });
});
