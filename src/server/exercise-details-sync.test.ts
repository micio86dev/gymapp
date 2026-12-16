import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { applyOps, pullSince, tombstone } from './sync';

const id = '11111111-1111-4111-8111-111111111111';
const record = { id, name: 'Dips', aliases: ['Dip'], descriptionEn: 'Push.', descriptionIt: null, descriptionEs: null, videoUrl: 'https://youtu.be/1rRmIzEsl_4', gifUrl: null, updatedAt: 10, deletedAt: null };

describe('exercise details sync', () => {
  it('stores and returns a record, including its aliases', () => {
    const { db } = openDatabase(':memory:');
    expect(applyOps(db, [{ entity: 'exerciseDetail', record }])[0].status).toBe('applied');
    expect(pullSince(db, 0).exerciseDetail).toEqual([record]);
  });
  it('keeps the newer stored version', () => {
    const { db } = openDatabase(':memory:');
    applyOps(db, [{ entity: 'exerciseDetail', record }]);
    expect(applyOps(db, [{ entity: 'exerciseDetail', record: { ...record, name: 'Old', updatedAt: 5 } }])[0].status).toBe('ignored');
  });
  it('refuses an unsupported video link and stores nothing', () => {
    const { db } = openDatabase(':memory:');
    expect(applyOps(db, [{ entity: 'exerciseDetail', record: { ...record, videoUrl: 'https://vimeo.com/1' } }])[0].status).toBe('invalid');
    expect(pullSince(db, 0).exerciseDetail).toEqual([]);
  });
  it('soft-deletes', () => {
    const { db } = openDatabase(':memory:');
    applyOps(db, [{ entity: 'exerciseDetail', record }]);
    expect(tombstone(db, 'exerciseDetail', id, 99)).toBe(true);
    expect(pullSince(db, 50).exerciseDetail).toEqual([{ ...record, updatedAt: 99, deletedAt: 99 }]);
  });
});
