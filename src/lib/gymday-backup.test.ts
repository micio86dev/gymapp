import { describe, expect, it } from 'vitest';
import { planGymDayBackupImport, type BackupLabels } from './gymday-backup';
import { isoStamp, planGymDayImport } from './csv';

const LABELS: BackupLabels = { defaultWorkoutName: 'Workout', warmUpNote: 'warm-up', dropSetNote: 'drop set' };
const STAMP = isoStamp(Date.UTC(2026, 0, 10, 10));

// Invented fixture with the Gym Day backup shape. Contains no personal data.
const fixture = [
  {
    id: 's-1',
    name: 'Session A',
    startDate: Date.UTC(2026, 0, 10, 10),
    endDate: Date.UTC(2026, 0, 10, 11),
    workoutSessionExercises: [
      {
        id: 'e-1',
        exercise: { id: 'x-1', name: 'Pull-ups' },
        workoutSessionSets: [
          { id: 'set-1', set: 1, reps: 5, weight: 0, measurementUnit: 'kg', isComplete: true, warmUp: false },
          { id: 'set-2', set: 2, reps: 4, weight: 10, measurementUnit: 'lb', isComplete: false, warmUp: false },
        ],
      },
      {
        id: 'e-2',
        exercise: { id: 'x-2', name: 'Run' },
        workoutSessionSets: [{ id: 'set-3', set: 1, reps: null, weight: 2, measurementUnit: 'km', isComplete: true }],
      },
    ],
  },
  { id: 's-empty', name: 'Empty', startDate: Date.UTC(2026, 0, 11), workoutSessionExercises: [] },
];

describe('Gym Day backup import', () => {
  it('imports every set, keeps the completed flag, converts units and reports the empty session', () => {
    const plan = planGymDayBackupImport(fixture, new Set(), LABELS);
    expect(plan.report.dataRows).toBe(3);
    expect(plan.report.imported).toBe(3);
    expect(plan.report.duplicates).toEqual([]);
    expect(plan.report.skipped).toEqual([
      { line: 0, code: 'no_sets', reason: 'session s-empty: session has no sets' },
    ]);
    expect(plan.report.lbConverted).toBe(1);

    const sets = plan.workouts[0].sets;
    expect(sets.map((s) => s.completed)).toEqual([true, false, true]);
    expect(sets[1].weightKg).toBeCloseTo(4.536, 2);
    expect(sets[2].distanceM).toBe(2000);
    expect(sets[0].importKey).toBe(`${STAMP}|Session A|Pull-ups|1`);
    expect(plan.workouts[0].importKey).toBe(`${STAMP}|Session A`);
  });

  it('re-importing with the stored keys creates zero new rows', () => {
    const storedKeys = new Set(planGymDayBackupImport(fixture, new Set(), LABELS).workouts.flatMap((w) => w.sets.map((x) => x.importKey)));
    const again = planGymDayBackupImport(fixture, storedKeys, LABELS);
    expect(again.report.imported).toBe(0);
    expect(again.report.duplicates).toHaveLength(3);
    expect(again.workouts).toEqual([]);
  });

  it('rejects a file that is not a session array', () => {
    expect(() => planGymDayBackupImport({ not: 'an array' }, new Set(), LABELS)).toThrow(/not_array/);
  });
});

describe('cross-format idempotence', () => {
  it('a CSV export of the same sessions adds nothing after a backup import', () => {
    const backup = planGymDayBackupImport(fixture, new Set(), LABELS);
    const csvText = [
      'Date,Workout name,Exercise,Set,Weight,Reps,Distance,Duration,Measurement unit,Notes',
      `${STAMP},Session A,Pull-ups,1,0,5,,,kg,`,
      `${STAMP},Session A,Pull-ups,2,10,4,,,lb,`,
      `${STAMP},Session A,Run,1,2,,,,km,`,
    ].join('\n');
    const storedKeys = new Set(backup.workouts.flatMap((w) => w.sets.map((x) => x.importKey)));
    const csvAgain = planGymDayImport(csvText, storedKeys);
    expect(csvAgain.report.imported).toBe(0);
    expect(csvAgain.report.duplicates).toHaveLength(3);
  });
});
