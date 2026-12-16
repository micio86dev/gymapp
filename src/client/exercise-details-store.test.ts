import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openAppDb, outboxCount, readAll, ValidationError } from './idb';
import { exportJson, loadExerciseDetails, restoreJson, saveExerciseDetail } from './store';

let dbCounter = 0;
const freshDb = () => openAppDb(`exercise-details-store-${++dbCounter}`);

describe('exercise details on the device', () => {
  it('creates a detail for a name that has none and queues it for sync', async () => {
    const db = await freshDb();
    await saveExerciseDetail(db, 'Dips', { description: ['it', 'Scendi piano.'], videoUrl: 'https://youtu.be/1rRmIzEsl_4' });
    const rows = await loadExerciseDetails(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Dips', descriptionIt: 'Scendi piano.', descriptionEn: null, videoUrl: 'https://youtu.be/1rRmIzEsl_4' });
    expect(await outboxCount(db)).toBe(1);
  });

  it('edits the existing detail and keeps the fields that were not touched', async () => {
    const db = await freshDb();
    await saveExerciseDetail(db, 'Dips', { description: ['it', 'Scendi piano.'] });
    await saveExerciseDetail(db, 'dips', { description: ['en', 'Lower slowly.'] });
    const rows = await readAll(db, 'exerciseDetails');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ descriptionIt: 'Scendi piano.', descriptionEn: 'Lower slowly.' });
  });

  it('refuses an unsupported link and stores nothing', async () => {
    const db = await freshDb();
    await expect(saveExerciseDetail(db, 'Dips', { videoUrl: 'https://vimeo.com/1' })).rejects.toBeInstanceOf(ValidationError);
    expect(await loadExerciseDetails(db)).toEqual([]);
  });

  it('is part of the JSON backup and comes back from a restore', async () => {
    const source = await freshDb();
    await saveExerciseDetail(source, 'Dips', { description: ['en', 'Lower slowly.'] });
    const target = await freshDb();
    expect((await restoreJson(target, await exportJson(source))).applied).toBe(1);
    expect((await loadExerciseDetails(target))[0].descriptionEn).toBe('Lower slowly.');
  });
});
