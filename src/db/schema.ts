import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

// Every syncable record shares the same sync columns:
// - id: UUID generated on the client (or server for REST-created records)
// - updatedAt: epoch milliseconds, used for last-write-wins
// - deletedAt: epoch milliseconds for soft deletes (null = alive)

export const routines = sqliteTable('routines', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  notes: text('notes'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
});

export const routineExercises = sqliteTable(
  'routine_exercises',
  {
    id: text('id').primaryKey(),
    routineId: text('routine_id').notNull(),
    name: text('name').notNull(),
    position: integer('position').notNull(),
    targetSets: integer('target_sets'),
    targetReps: text('target_reps'),
    notes: text('notes'),
    // Rest between sets in seconds, a suggested working weight and the band used (all optional)
    restSeconds: integer('rest_seconds'),
    suggestedWeightKg: real('suggested_weight_kg'),
    band: text('band'),
    // How the exercise is measured. Null = resolved from the target and the name (lib/exercise-kind).
    kind: text('kind', { enum: ['reps', 'time'] }),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => [index('routine_exercises_routine_idx').on(t.routineId)],
);

export const workouts = sqliteTable(
  'workouts',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    routineId: text('routine_id'),
    status: text('status', { enum: ['active', 'finished'] }).notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    // Accumulated active time, excluding pauses, in milliseconds
    elapsedMs: integer('elapsed_ms').notNull().default(0),
    notes: text('notes'),
    // Optional body weight for this session, in kilograms
    bodyweightKg: real('bodyweight_kg'),
    // Stable key for CSV-imported workouts (date + workout name)
    importKey: text('import_key'),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => [index('workouts_started_idx').on(t.startedAt)],
);

export const workoutExercises = sqliteTable(
  'workout_exercises',
  {
    id: text('id').primaryKey(),
    workoutId: text('workout_id').notNull(),
    name: text('name').notNull(),
    position: integer('position').notNull(),
    notes: text('notes'),
    // Rest between sets in seconds for this exercise in this workout (optional; null = use the routine or default)
    restSeconds: integer('rest_seconds'),
    kind: text('kind', { enum: ['reps', 'time'] }),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => [index('workout_exercises_workout_idx').on(t.workoutId)],
);

export const workoutSets = sqliteTable(
  'workout_sets',
  {
    id: text('id').primaryKey(),
    workoutId: text('workout_id').notNull(),
    workoutExerciseId: text('workout_exercise_id').notNull(),
    position: integer('position').notNull(),
    weightKg: real('weight_kg'),
    reps: integer('reps'),
    distanceM: real('distance_m'),
    durationSec: integer('duration_sec'),
    // Assistance level as free text (e.g. "green", "black + red"); null when unassisted
    assistance: text('assistance'),
    completed: integer('completed', { mode: 'boolean' }).notNull().default(false),
    notes: text('notes'),
    // Stable key from CSV import (date|workout|exercise|set number); makes re-import idempotent
    importKey: text('import_key'),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => [
    index('workout_sets_exercise_idx').on(t.workoutExerciseId),
    index('workout_sets_import_key_idx').on(t.importKey),
  ],
);

// How to perform an exercise: description per language plus an optional video and GIF link.
// Matched to routines and workouts by exercise name (and aliases), not by foreign key.
export const exerciseDetails = sqliteTable('exercise_details', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  aliases: text('aliases', { mode: 'json' }).$type<string[]>().notNull(),
  descriptionEn: text('description_en'),
  descriptionIt: text('description_it'),
  descriptionEs: text('description_es'),
  videoUrl: text('video_url'),
  gifUrl: text('gif_url'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
});

// Single-user app: one row per API token (Muse) and per browser session.
export const apiTokens = sqliteTable('api_tokens', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: integer('created_at').notNull(),
  revokedAt: integer('revoked_at'),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(), // sha256 of the cookie value, never the raw value
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

// One row per data migration that already ran, so it never runs twice (for example the routine release).
export const appMigrations = sqliteTable('app_migrations', {
  name: text('name').primaryKey(),
  appliedAt: integer('applied_at').notNull(),
});
