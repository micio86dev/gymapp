import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openAppDb, outboxCount, putLocal, readAll, type SyncRecord } from './idb';
import { deleteRoutine, duplicateRoutine, loadRoutines, restoreRoutine, saveRoutine } from './store';

let dbCounter = 0;
const freshDb = () => openAppDb(`routine-actions-${++dbCounter}`);

describe('routine actions on the home screen', () => {
  it('deletes a routine softly and restoring it brings it back with its exercises', async () => {
    const db = await freshDb();
    const id = await saveRoutine(db, {
      name: 'Disposable',
      notes: null,
      exercises: [{ name: 'Push-ups', targetSets: 2, targetReps: '8', notes: null, restSeconds: 120, suggestedWeightKg: null, band: null }],
    });

    await deleteRoutine(db, id);
    expect((await loadRoutines(db)).map((r) => r.id)).not.toContain(id);

    await restoreRoutine(db, id);
    const back = (await loadRoutines(db)).find((r) => r.id === id);
    expect(back?.name).toBe('Disposable');
    expect(back?.exercises.map((e) => e.name)).toEqual(['Push-ups']);
  });

  it('duplicates a routine as a new routine with the same exercise plan', async () => {
    const db = await freshDb();
    const id = await saveRoutine(db, {
      name: 'Source',
      notes: 'note',
      exercises: [{ name: 'Dead hang', targetSets: 2, targetReps: '20-40', notes: 'Secondi', restSeconds: 120, suggestedWeightKg: null, band: null }],
    });
    const source = (await loadRoutines(db)).find((r) => r.id === id)!;

    const copyId = await duplicateRoutine(db, source);
    expect(copyId).not.toBe(id);
    const copy = (await loadRoutines(db)).find((r) => r.id === copyId)!;
    expect(copy.exercises.map((e) => [e.name, e.targetSets, e.targetReps, e.restSeconds, e.notes])).toEqual([
      ['Dead hang', 2, '20-40', 120, 'Secondi'],
    ]);
  });

  it('delete then restore before a sync leaves one pending write for the routine, so it syncs once', async () => {
    const db = await freshDb();
    const id = await saveRoutine(db, { name: 'Queued', notes: null, exercises: [] });
    expect(await outboxCount(db)).toBe(1);
    await deleteRoutine(db, id);
    await restoreRoutine(db, id);
    expect(await outboxCount(db)).toBe(1);
    const stored = (await readAll<SyncRecord & { deletedAt: number | null }>(db, 'routines')).find((r) => r.id === id);
    expect(stored?.deletedAt).toBeNull();
  });
});
