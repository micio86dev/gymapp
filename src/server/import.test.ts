import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { importGymDayCsvToServer } from './import';
import { deleteSet, listRoutines, listWorkouts } from './repo';

const HEADER = 'Date,Workout name,Exercise,Set,Weight,Reps,Distance,Duration,Measurement unit,Notes';
const fresh = () => openDatabase(':memory:').db;

describe('server-side Gym Day import', () => {
  const first = [
    HEADER,
    '2026-12-10 08:00:00,Gambe,Squat,1,100,5,,,kg,',
    '2026-12-10 08:00:00,Gambe,Squat,2,100,5,,,kg,',
    '2026-12-10 08:00:00,Gambe,Leg curl,1,40,10,,,kg,',
    '2026-12-10 18:00:00,Gambe,Squat,1,80,8,,,kg,',
  ].join('\n');

  it('creates workouts with history and derives one routine per workout name', () => {
    const db = fresh();
    const result = importGymDayCsvToServer(db, first);

    expect(result.report.imported).toBe(4);
    expect(result.workoutsCreated).toBe(2); // two sessions, same name, same day
    expect(result.setsAdded).toBe(4);
    expect(result.routinesCreated).toEqual(['Gambe']);

    const routine = listRoutines(db)[0];
    expect(routine.exercises.map((e) => [e.name, e.targetSets])).toEqual([
      ['Squat', 1], // from the most recent session (18:00)
    ]);
  });

  it('re-importing the same file creates zero rows and zero routines', () => {
    const db = fresh();
    importGymDayCsvToServer(db, first);
    const again = importGymDayCsvToServer(db, first);
    expect(again.report.imported).toBe(0);
    expect(again.report.duplicates.length).toBe(4);
    expect(again.workoutsCreated).toBe(0);
    expect(again.setsAdded).toBe(0);
    expect(again.routinesCreated).toEqual([]);
    expect(listWorkouts(db)).toHaveLength(2);
  });

  it('a later file with extra rows for a stored session appends only the new rows', () => {
    const db = fresh();
    importGymDayCsvToServer(db, first);
    const extended = `${first}\n2026-12-10 08:00:00,Gambe,Leg curl,2,40,9,,,kg,`;
    const result = importGymDayCsvToServer(db, extended);
    expect(result.setsAdded).toBe(1);
    expect(result.report.duplicates.length).toBe(4);
    const legCurl = listWorkouts(db)
      .flatMap((w) => w.exercises)
      .find((e) => e.name === 'Leg curl' && e.sets.some((s) => s.reps === 9));
    expect(legCurl?.sets.map((s) => s.reps)).toEqual([10, 9]);
  });

  it('a set the user deleted is not added back by a re-import', () => {
    const db = fresh();
    importGymDayCsvToServer(db, first);
    const deleted = listWorkouts(db).flatMap((w) => w.exercises).find((e) => e.name === 'Leg curl')!.sets[0];
    deleteSet(db, deleted.id);
    const again = importGymDayCsvToServer(db, first);
    expect(again.setsAdded).toBe(0);
    expect(listWorkouts(db).flatMap((w) => w.exercises).find((e) => e.name === 'Leg curl')!.sets).toHaveLength(0);
  });
});
