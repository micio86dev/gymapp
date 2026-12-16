import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDatabase } from './client';
import { exerciseDetails } from './schema';
import { seedExerciseDetails } from './exercise-details-seed';
import { EXERCISE_DETAIL_SEEDS } from '../lib/exercise-details-seed-data';
import { CATALOG_EXERCISE_NAMES } from '../lib/exercise-catalog';
import { findDetail } from '../lib/exercise-details';
import { exerciseDetailSchema } from '../lib/schemas';

const seeded = () => {
  const { db } = openDatabase(':memory:');
  seedExerciseDetails(db, 1000);
  return db;
};

describe('seedExerciseDetails', () => {
  it('gives every catalog and shipped routine exercise a video and a description in each language', () => {
    const rows = seeded().select().from(exerciseDetails).all();
    for (const name of [...CATALOG_EXERCISE_NAMES, 'Planche lean', 'Pseudo planche push-ups', 'Pike push-ups', 'L-sit']) {
      const row = findDetail(name, rows);
      expect(row?.name, name).toBe(name);
      expect(row?.videoUrl, name).toBeTruthy();
      for (const text of [row?.descriptionEn, row?.descriptionIt, row?.descriptionEs]) expect(text, name).toBeTruthy();
    }
  });
  it('writes rows the sync schema accepts', () => {
    for (const row of seeded().select().from(exerciseDetails).all()) expect(exerciseDetailSchema.safeParse(row).success, row.name).toBe(true);
  });
  it('is idempotent', () => {
    const db = seeded();
    expect(seedExerciseDetails(db, 2000)).toBe(0);
    expect(db.select().from(exerciseDetails).all()).toHaveLength(EXERCISE_DETAIL_SEEDS.length);
  });
  it('never overwrites an edited row and never revives a deleted one', () => {
    const db = seeded();
    const [a, b] = EXERCISE_DETAIL_SEEDS;
    db.update(exerciseDetails).set({ descriptionIt: 'mio', updatedAt: 5000 }).where(eq(exerciseDetails.id, a.id)).run();
    db.update(exerciseDetails).set({ deletedAt: 5000, updatedAt: 5000 }).where(eq(exerciseDetails.id, b.id)).run();
    seedExerciseDetails(db, 9000);
    expect(db.select().from(exerciseDetails).where(eq(exerciseDetails.id, a.id)).get()?.descriptionIt).toBe('mio');
    expect(db.select().from(exerciseDetails).where(eq(exerciseDetails.id, b.id)).get()?.deletedAt).toBe(5000);
  });
  it('matches Italian names from the imported history through aliases', () => {
    const rows = seeded().select().from(exerciseDetails).all();
    expect(findDetail('Calf seduto alla macchina', rows)?.name).toBe('Seated calf raise');
    expect(findDetail('Trazioni alla sbarra (Pull ups)', rows)?.name).toBe('Pull-ups');
  });
});
