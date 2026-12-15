import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { duplicateReport } from '../lib/exercise-names';
import { readSpellingRows } from './exercise-report';

const ids = (n: number) => `6f1c2a10-0009-4000-8000-${String(n).padStart(12, '0')}`;

function seeded() {
  const { sqlite } = openDatabase(':memory:');
  const workout = (n: number, deletedAt: number | null) =>
    sqlite
      .prepare('insert into workouts (id, name, status, started_at, updated_at, deleted_at) values (?, ?, ?, ?, ?, ?)')
      .run(ids(n), 'W', 'finished', 1, 1, deletedAt);
  const exercise = (id: number, workoutId: number, name: string, deletedAt: number | null = null) =>
    sqlite
      .prepare('insert into workout_exercises (id, workout_id, name, position, notes, updated_at, deleted_at) values (?, ?, ?, 0, null, 1, ?)')
      .run(ids(id), ids(workoutId), name, deletedAt);
  const set = (id: number, exerciseId: number, deletedAt: number | null = null) =>
    sqlite
      .prepare('insert into workout_sets (id, workout_id, workout_exercise_id, position, completed, updated_at, deleted_at) values (?, ?, ?, 0, 1, 1, ?)')
      .run(ids(id), ids(1), ids(exerciseId), deletedAt);
  workout(1, null);
  exercise(10, 1, 'Pike push up');
  set(100, 10);
  set(101, 10);
  set(102, 10, 5); // a deleted set does not count
  exercise(11, 1, 'Pike pushup');
  set(110, 11);
  workout(2, 7); // a deleted workout: its exercises do not count
  exercise(20, 2, 'Plank hold');
  set(200, 20);
  return sqlite;
}

describe('readSpellingRows: the duplicate-name report reads live history only', () => {
  it('counts the live sets of each spelling, ignoring deleted sets and deleted workouts', () => {
    const sqlite = seeded();
    const rows = readSpellingRows((sql) => sqlite.prepare(sql).all());
    const byName = new Map(rows.map((r) => [r.name, r.sets]));
    expect(byName.get('Pike push up')).toBe(2);
    expect(byName.get('Pike pushup')).toBe(1);
    expect(byName.has('Plank hold')).toBe(false);
  });

  it('feeds the duplicate report with the spellings that are duplicates', () => {
    const sqlite = seeded();
    const report = duplicateReport(readSpellingRows((sql) => sqlite.prepare(sql).all()));
    expect(report.groups).toHaveLength(1);
    expect(report.groups[0].names.sort()).toEqual(['Pike push up', 'Pike pushup']);
  });

  it('refuses a malformed row instead of reporting it', () => {
    expect(() => readSpellingRows(() => [{ name: 42, sets: 'many' }])).toThrow();
  });
});
