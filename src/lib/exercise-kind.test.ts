import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { createRoutine, createWorkout, getRoutine, getWorkout, updateRoutine } from '../server/repo';
import { resolveKind, setSeconds } from './exercise-kind';
import { historySetsFromWorkouts, metricPoints } from './progression';
import { startWorkoutRecords } from './workout-plan';
import { previousSetFor, previousSummary } from './workout-assist';

describe('resolveKind', () => {
  it.each(['Dead hang', 'dead  hang', 'Plank', 'Planche lean', 'L-sit'])('%s is timed by name', (name) => {
    expect(resolveKind(null, name)).toBe('time');
  });
  it.each(['Pull-ups', 'Pseudo planche push-ups', 'Cable curl'])('%s is counted in reps', (name) => {
    expect(resolveKind(undefined, name)).toBe('reps');
  });
  it('reads a target written in seconds as timed', () => {
    expect(resolveKind(null, 'Hollow rocks', '30-45s')).toBe('time');
    expect(resolveKind(null, 'Hollow rocks', '8-12')).toBe('reps');
  });
  it('an explicit kind wins over name and target', () => {
    expect(resolveKind('reps', 'Dead hang', '20s')).toBe('reps');
    expect(resolveKind('time', 'Pull-ups', '3-5')).toBe('time');
  });
});

describe('setSeconds', () => {
  it('prefers the stored duration and falls back to seconds typed as reps', () => {
    expect(setSeconds({ durationSec: 30, reps: null })).toBe(30);
    expect(setSeconds({ durationSec: null, reps: 25 })).toBe(25);
    expect(setSeconds({ durationSec: null, reps: null })).toBeNull();
  });
});

describe('history of a timed exercise', () => {
  const set = { weightKg: null, assistance: null, completed: true };
  const sets = historySetsFromWorkouts([
    {
      id: 'a', status: 'finished', startedAt: 1,
      exercises: [{ name: 'Dead hang', sets: [{ ...set, reps: 25, durationSec: null }] }],
    },
    {
      id: 'b', status: 'finished', startedAt: 2,
      exercises: [
        { name: 'Dead hang', kind: 'time', sets: [{ ...set, reps: null, durationSec: 40 }, { ...set, reps: null, durationSec: 31 }] },
        { name: 'Pull-ups', sets: [{ ...set, reps: 5, durationSec: null }] },
      ],
    },
  ]);
  it('plots the longest set in seconds, including legacy seconds typed as reps', () => {
    expect(metricPoints(sets, 'Dead hang', 'maxDuration').map((p) => p.value)).toEqual([25, 40]);
  });
  it('keeps timed sets out of the reps metric and reps sets out of the time metric', () => {
    expect(metricPoints(sets, 'Dead hang', 'maxReps')).toEqual([]);
    expect(metricPoints(sets, 'Pull-ups', 'maxDuration')).toEqual([]);
    expect(metricPoints(sets, 'Pull-ups', 'maxReps').map((p) => p.value)).toEqual([5]);
  });
});

describe('last time values', () => {
  it('shows the duration with its unit', () => {
    const history = [{
      status: 'finished' as const, startedAt: 1,
      exercises: [{ id: 'e', name: 'Dead hang', sets: [{ id: 's', position: 0, weightKg: null, reps: null, durationSec: 30, assistance: null, completed: true }] }],
    }];
    const labels = { separator: ' · ', times: ' × ', kg: 'kg', seconds: 's', setPrefix: '{n}: ' };
    expect(previousSummary([previousSetFor(history, 'Dead hang', 0)], labels)).toBe('1: 30 s');
  });
});

describe('kind persistence', () => {
  it('is copied from the routine when a workout starts', () => {
    let n = 0;
    const records = startWorkoutRecords({
      routine: { id: 'r', name: 'R', exercises: [{ name: 'Hollow', notes: null, targetSets: 1, kind: 'time' }] },
      defaultName: 'W', workoutId: 'w', newId: () => String(n++), now: 1,
    });
    expect(records.find((r) => r.entity === 'workoutExercise')?.record.kind).toBe('time');
  });

  it('is fixed at start when only the routine target says the exercise is timed', () => {
    const start = (name: string, targetReps: string) =>
      startWorkoutRecords({
        routine: { id: 'r', name: 'R', exercises: [{ name, notes: null, targetSets: 1, targetReps }] },
        defaultName: 'W', workoutId: 'w', newId: () => 'x', now: 1,
      }).find((r) => r.entity === 'workoutExercise')?.record.kind;
    expect(start('Hollow rocks', '30s')).toBe('time');
    expect(start('Hollow rocks', '8-12')).toBeNull();
  });

  it('round-trips through the database for routines and workouts', () => {
    const { db } = openDatabase(':memory:');
    const routine = createRoutine(db, { name: 'R', exercises: [{ name: 'Hollow', kind: 'time' }, { name: 'Pull-ups' }] });
    expect(getRoutine(db, routine.id).exercises.map((e) => e.kind)).toEqual(['time', null]);
    const workout = createWorkout(db, { name: 'W', exercises: [{ name: 'Hollow', kind: 'time' }] });
    expect(getWorkout(db, workout.id).exercises[0].kind).toBe('time');
  });

  it('is kept when a REST client that does not know the field saves the routine', () => {
    const { db } = openDatabase(':memory:');
    const routine = createRoutine(db, { name: 'R', exercises: [{ name: 'Hollow', kind: 'time' }] });
    updateRoutine(db, routine.id, { exercises: [{ id: routine.exercises[0].id, name: 'Hollow' }] });
    expect(getRoutine(db, routine.id).exercises[0].kind).toBe('time');
  });
});
