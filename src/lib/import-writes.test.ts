import { describe, expect, it } from 'vitest';
import type { ImportPlan } from './csv';
import { planImportWrites, type ExistingImportWorkout } from './import-writes';

let counter = 0;
const newId = () => `id-${++counter}`;

const plan = (workouts: ImportPlan['workouts']): ImportPlan => ({
  workouts,
  report: {
    dataRows: 0,
    imported: 0,
    duplicates: [],
    skipped: [],
    distinctDates: 0,
    distinctWorkouts: 0,
    distinctExercises: 0,
    lbConverted: 0,
  },
});

const set = (importKey: string, exerciseName: string) => ({
  importKey,
  exerciseName,
  setNumber: 1,
  weightKg: 40,
  reps: 8,
  distanceM: null,
  durationSec: null,
  notes: null,
  line: 1,
});

const none = new Set<string>();

describe('planImportWrites', () => {
  it('creates the workout, its exercises and its sets in order', () => {
    const result = planImportWrites({
      plan: plan([{ importKey: 'w1', name: 'Day', startedAt: 1, sets: [set('s1', 'Pull-ups'), set('s2', 'Pull-ups')] }]),
      existing: [],
      knownSetKeys: none,
      deletedKeys: none,
      newId,
    });
    expect(result.workoutsCreated).toBe(1);
    expect(result.setsAdded).toBe(2);
    expect(result.setsSkipped).toBe(0);
    expect(result.writes.map((w) => w.entity)).toEqual(['workout', 'workoutExercise', 'workoutSet', 'workoutSet']);
    const sets = result.writes.filter((w) => w.entity === 'workoutSet').map((w) => w.record.position);
    expect(sets).toEqual([0, 1]);
  });

  it('skips sets whose key is already stored and reports them', () => {
    const result = planImportWrites({
      plan: plan([{ importKey: 'w1', name: 'Day', startedAt: 1, sets: [set('s1', 'Pull-ups'), set('s2', 'Pull-ups')] }]),
      existing: [],
      knownSetKeys: new Set(['s1']),
      deletedKeys: none,
      newId,
    });
    expect(result.setsSkipped).toBe(1);
    expect(result.setsAdded).toBe(1);
  });

  it('never recreates a workout the user deleted, and reports its sets as skipped', () => {
    const result = planImportWrites({
      plan: plan([{ importKey: 'gone', name: 'Day', startedAt: 1, sets: [set('s1', 'Pull-ups'), set('s2', 'Row')] }]),
      existing: [],
      knownSetKeys: none,
      deletedKeys: new Set(['gone']),
      newId,
    });
    expect(result.writes).toEqual([]);
    expect(result.workoutsCreated).toBe(0);
    expect(result.setsSkipped).toBe(2);
  });

  it('appends to an existing workout, matching exercises by name and continuing positions', () => {
    const existing: ExistingImportWorkout[] = [
      { id: 'W', importKey: 'w1', exercises: [{ id: 'E1', name: 'Pull-ups', nextSetPosition: 2 }] },
    ];
    const result = planImportWrites({
      plan: plan([{ importKey: 'w1', name: 'Day', startedAt: 1, sets: [set('s9', 'Pull-ups'), set('s10', 'Row')] }]),
      existing,
      knownSetKeys: none,
      deletedKeys: none,
      newId,
    });
    expect(result.workoutsCreated).toBe(0);
    const exercises = result.writes.filter((w) => w.entity === 'workoutExercise').map((w) => w.record);
    expect(exercises.map((e) => e.name)).toEqual(['Row']);
    expect(exercises[0].position).toBe(1);
    const sets = result.writes.filter((w) => w.entity === 'workoutSet').map((w) => w.record);
    expect(sets[0]).toMatchObject({ workoutExerciseId: 'E1', position: 2, workoutId: 'W' });
  });

  it('writes nothing for a plan that only repeats stored sets', () => {
    const result = planImportWrites({
      plan: plan([{ importKey: 'w1', name: 'Day', startedAt: 1, sets: [set('s1', 'Pull-ups')] }]),
      existing: [{ id: 'W', importKey: 'w1', exercises: [{ id: 'E1', name: 'Pull-ups', nextSetPosition: 1 }] }],
      knownSetKeys: new Set(['s1']),
      deletedKeys: none,
      newId,
    });
    expect(result.writes).toEqual([]);
    expect(result.setsSkipped).toBe(1);
  });

  it('joins a second draft with the same key to the workout created earlier in the plan', () => {
    const result = planImportWrites({
      plan: plan([
        { importKey: 'w1', name: 'Day', startedAt: 1, sets: [set('s1', 'Pull-ups')] },
        { importKey: 'w1', name: 'Day', startedAt: 1, sets: [set('s2', 'Pull-ups')] },
      ]),
      existing: [],
      knownSetKeys: none,
      deletedKeys: none,
      newId,
    });
    expect(result.workoutsCreated).toBe(1);
    expect(result.writes.filter((w) => w.entity === 'workoutExercise')).toHaveLength(1);
    const sets = result.writes.filter((w) => w.entity === 'workoutSet').map((w) => w.record.position);
    expect(sets).toEqual([0, 1]);
  });

  it('continues after the highest stored set position, even with a gap left by a deleted set', () => {
    const result = planImportWrites({
      plan: plan([{ importKey: 'w1', name: 'Day', startedAt: 1, sets: [set('s9', 'Pull-ups')] }]),
      existing: [{ id: 'W', importKey: 'w1', exercises: [{ id: 'E1', name: 'Pull-ups', nextSetPosition: 3 }] }],
      knownSetKeys: none,
      deletedKeys: none,
      newId,
    });
    expect(result.writes.find((w) => w.entity === 'workoutSet')?.record.position).toBe(3);
  });
});
