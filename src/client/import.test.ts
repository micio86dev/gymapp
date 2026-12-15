import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { planGymDayImport } from '../lib/csv';
import { openAppDb, readAll, type SyncRecord } from './idb';
import { applyImport, deleteWorkout, existingSetKeys, loadWorkouts } from './store';

// Synthetic stand-in with the same shape as the real export described in the spec:
// 13,413 set rows, 577 distinct workout dates from 2020-09-29 to 2026-12-14, 120 exercises.
// The real export is tested by running the same checks on its path (see README, "Import acceptance").
function syntheticExport(): string {
  const header = 'Date,Workout name,Exercise,Set,Weight,Reps,Distance,Duration,Measurement unit,Notes';
  const start = Date.UTC(2020, 8, 29);
  const end = Date.UTC(2026, 11, 14);
  const span = (end - start) / 86_400_000;
  const lines = [header];
  const DATES = 577;
  const ROWS = 13_413;
  const base = Math.floor(ROWS / DATES); // 23
  const extra = ROWS - base * DATES; // 142 dates get one more row
  for (let k = 0; k < DATES; k++) {
    const day = new Date(start + Math.round((k * span) / (DATES - 1)) * 86_400_000).toISOString().slice(0, 10);
    const rows = base + (k < extra ? 1 : 0);
    for (let j = 0; j < rows; j++) {
      const exercise = `Exercise ${String((k * 7 + j) % 120).padStart(3, '0')}`;
      // Unique per (date, exercise): the set number is the occurrence within that day
      const occurrence = Math.floor(j / 120) + 1;
      lines.push(`${day},Full body 1 trazioni,${exercise},${occurrence},${20 + (j % 40)},${5 + (j % 10)},,,kg,`);
    }
  }
  return lines.join('\n') + '\n';
}

describe('Gym Day import acceptance (synthetic export with the real shape)', () => {
  it('imports every row, reports counts, and re-importing creates zero duplicates', async () => {
    const csv = syntheticExport();
    const db = await openAppDb(`import-${Date.now()}`);

    // First import
    const first = planGymDayImport(csv, await existingSetKeys(db));
    expect(first.report.dataRows).toBe(13_413);
    expect(first.report.imported).toBe(13_413);
    expect(first.report.skipped).toEqual([]);
    expect(first.report.duplicates).toEqual([]);
    expect(first.report.distinctDates).toBe(577);
    expect(first.report.distinctExercises).toBe(120);

    const applied = await applyImport(db, first);
    expect(applied.workoutsCreated).toBe(577);
    expect(applied.setsAdded).toBe(13_413);
    expect((await readAll<SyncRecord>(db, 'workoutSets')).length).toBe(13_413);

    // Second import of the same file: nothing new, every row reported as a duplicate
    const second = planGymDayImport(csv, await existingSetKeys(db));
    expect(second.report.imported).toBe(0);
    expect(second.report.duplicates).toHaveLength(13_413);
    const again = await applyImport(db, second);
    expect(again).toEqual({ workoutsCreated: 0, setsAdded: 0, setsSkipped: 0 });
    expect((await readAll<SyncRecord>(db, 'workoutSets')).length).toBe(13_413);
    expect((await readAll<SyncRecord>(db, 'workouts')).length).toBe(577);
  }, 600_000);
});

describe('re-importing a workout the user deleted', () => {
  const CSV = [
    'Date,Workout name,Exercise,Set,Weight,Reps,Distance,Duration,Measurement unit,Notes',
    '2026-01-05,Leg day,Leg press,1,100,10,,,kg,',
    '2026-01-05,Leg day,Leg press,2,110,8,,,kg,',
  ].join('\n');

  // Each test gets its own database, so one test's deletion never leaks into another.
  let counter = 0;
  const freshDb = () => openAppDb(`import-deleted-${++counter}-${Date.now()}`);

  it('a fresh re-import reports the rows as duplicates and recreates nothing', async () => {
    const db = await freshDb();
    await applyImport(db, planGymDayImport(CSV, await existingSetKeys(db)));
    const [imported] = await loadWorkouts(db);
    await deleteWorkout(db, imported);

    const plan = planGymDayImport(CSV, await existingSetKeys(db));
    expect(plan.report.duplicates).toHaveLength(2);
    expect(await applyImport(db, plan)).toEqual({ workoutsCreated: 0, setsAdded: 0, setsSkipped: 0 });
    expect(await loadWorkouts(db)).toHaveLength(0);
  });

  it('a plan made before the deletion and applied after it does not bring back an empty workout', async () => {
    const db = await freshDb();
    await applyImport(db, planGymDayImport(CSV, await existingSetKeys(db)));
    const [imported] = await loadWorkouts(db);
    const stalePlan = planGymDayImport(CSV, new Set());
    await deleteWorkout(db, imported);

    const result = await applyImport(db, stalePlan);

    expect(result).toEqual({ workoutsCreated: 0, setsAdded: 0, setsSkipped: 2 });
    expect(await loadWorkouts(db)).toHaveLength(0);
  });
});
