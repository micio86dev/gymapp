import { z } from 'zod';
import { EXERCISE_KINDS } from './exercise-kind';
import { isHttpsUrl, parseVideoUrl } from './exercise-details';

// Shared between server (validation) and client (sync payloads).
// Every record carries a client-generated UUID, updatedAt (epoch ms) and deletedAt (epoch ms | null).

const sync = {
  id: z.uuid(),
  updatedAt: z.number().int().nonnegative(),
  deletedAt: z.number().int().nonnegative().nullable(),
};

export const routineSchema = z.object({
  ...sync,
  name: z.string().trim().min(1).max(120),
  notes: z.string().max(2000).nullable(),
});

export const routineExerciseSchema = z.object({
  ...sync,
  routineId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  position: z.number().int().nonnegative(),
  targetSets: z.number().int().positive().max(50).nullable(),
  targetReps: z.string().max(20).nullable(),
  notes: z.string().max(500).nullable(),
  // Optional: records written before these fields existed omit them.
  restSeconds: z.number().int().positive().max(900).nullish(),
  suggestedWeightKg: z.number().nonnegative().max(1000).nullish(),
  band: z.string().trim().max(60).nullish(),
  kind: z.enum(EXERCISE_KINDS).nullish(),
});

export const workoutSchema = z.object({
  ...sync,
  name: z.string().trim().min(1).max(120),
  routineId: z.uuid().nullable(),
  status: z.enum(['active', 'finished']),
  startedAt: z.number().int().nonnegative(),
  endedAt: z.number().int().nonnegative().nullable(),
  elapsedMs: z.number().int().nonnegative(),
  bodyweightKg: z.number().positive().max(500).nullable(),
  notes: z.string().max(2000).nullable(),
  importKey: z.string().max(300).nullable(),
});

export const workoutExerciseSchema = z.object({
  ...sync,
  workoutId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  position: z.number().int().nonnegative(),
  notes: z.string().max(500).nullable(),
  restSeconds: z.number().int().positive().max(900).nullish(),
  kind: z.enum(EXERCISE_KINDS).nullish(),
});

export const workoutSetSchema = z.object({
  ...sync,
  workoutId: z.uuid(),
  workoutExerciseId: z.uuid(),
  position: z.number().int().nonnegative(),
  weightKg: z.number().nonnegative().max(1000).nullable(),
  reps: z.number().int().nonnegative().max(1000).nullable(),
  distanceM: z.number().nonnegative().nullable(),
  durationSec: z.number().int().nonnegative().nullable(),
  assistance: z.string().trim().min(1).max(60).nullable(),
  completed: z.boolean(),
  notes: z.string().max(500).nullable(),
  importKey: z.string().max(300).nullable(),
});

const description = z.string().max(4000).nullable();

export const exerciseDetailSchema = z.object({
  ...sync,
  name: z.string().trim().min(1).max(120),
  aliases: z.array(z.string().trim().min(1).max(120)).max(50),
  descriptionEn: description,
  descriptionIt: description,
  descriptionEs: description,
  videoUrl: z.string().max(500).refine((v) => parseVideoUrl(v) !== null, 'unsupported video link').nullable(),
  gifUrl: z.string().max(500).refine(isHttpsUrl, 'must be an https link').nullable(),
});

export const ENTITY_SCHEMAS = {
  exerciseDetail: exerciseDetailSchema,
  routine: routineSchema,
  routineExercise: routineExerciseSchema,
  workout: workoutSchema,
  workoutExercise: workoutExerciseSchema,
  workoutSet: workoutSetSchema,
} as const;

export type EntityName = keyof typeof ENTITY_SCHEMAS;
export const ENTITY_NAMES = Object.keys(ENTITY_SCHEMAS) as EntityName[];

export const syncBatchSchema = z.object({
  ops: z
    .array(
      z.object({
        entity: z.enum(ENTITY_NAMES as [EntityName, ...EntityName[]]),
        record: z.record(z.string(), z.unknown()),
      }),
    )
    .max(500),
});

export const tokenNameSchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(60),
});

export type RoutineRecord = z.infer<typeof routineSchema>;
export type RoutineExerciseRecord = z.infer<typeof routineExerciseSchema>;
export type WorkoutRecord = z.infer<typeof workoutSchema>;
export type WorkoutExerciseRecord = z.infer<typeof workoutExerciseSchema>;
export type WorkoutSetRecord = z.infer<typeof workoutSetSchema>;
export type ExerciseDetailRecord = z.infer<typeof exerciseDetailSchema>;

// ---------- API request and response shapes (validated, never cast) ----------

const trimmedName = z.string().trim().min(1, 'name is required').max(120);
const optionalText = (max: number) => z.string().max(max).nullable().optional();

export const exerciseInputSchema = z.object({
  id: z.uuid().optional(),
  name: trimmedName,
  targetSets: z.number().int().positive().max(50).nullable().optional(),
  targetReps: z.string().max(20).nullable().optional(),
  notes: optionalText(500),
  restSeconds: z.number().int().positive().max(900).nullable().optional(),
  suggestedWeightKg: z.number().nonnegative().max(1000).nullable().optional(),
  band: z.string().trim().max(60).nullable().optional(),
  kind: z.enum(EXERCISE_KINDS).nullable().optional(),
});

export const routineInputSchema = z.object({
  id: z.uuid().optional(),
  name: trimmedName,
  notes: optionalText(2000),
  exercises: z.array(exerciseInputSchema).max(200).optional(),
});

export const routinePatchSchema = z.object({
  name: trimmedName.optional(),
  notes: optionalText(2000),
  exercises: z.array(exerciseInputSchema).max(200).optional(),
});

export const setInputSchema = z.object({
  id: z.uuid().optional(),
  weightKg: z.number().nonnegative().max(1000).nullable().optional(),
  reps: z.number().int().nonnegative().max(1000).nullable().optional(),
  distanceM: z.number().nonnegative().nullable().optional(),
  durationSec: z.number().int().nonnegative().nullable().optional(),
  assistance: z.string().trim().min(1).max(60).nullable().optional(),
  completed: z.boolean().optional(),
  notes: optionalText(500),
  importKey: z.string().max(300).nullable().optional(),
});

export const workoutExerciseInputSchema = z.object({
  id: z.uuid().optional(),
  name: trimmedName,
  notes: optionalText(500),
  restSeconds: z.number().int().positive().max(900).nullish(),
  kind: z.enum(EXERCISE_KINDS).nullish(),
  sets: z.array(setInputSchema).max(500).optional(),
});

export const workoutInputSchema = z.object({
  id: z.uuid().optional(),
  name: trimmedName,
  routineId: z.uuid().nullable().optional(),
  startedAt: z.number().int().nonnegative().optional(),
  status: z.enum(['active', 'finished']).optional(),
  endedAt: z.number().int().nonnegative().nullable().optional(),
  elapsedMs: z.number().int().nonnegative().optional(),
  bodyweightKg: z.number().positive().max(500).nullable().optional(),
  notes: optionalText(2000),
  importKey: z.string().max(300).nullable().optional(),
  exercises: z.array(workoutExerciseInputSchema).max(200).optional(),
});

export const workoutPatchSchema = z.object({
  name: trimmedName.optional(),
  notes: optionalText(2000),
  status: z.enum(['active', 'finished']).optional(),
  endedAt: z.number().int().nonnegative().nullable().optional(),
  elapsedMs: z.number().int().nonnegative().optional(),
  bodyweightKg: z.number().positive().max(500).nullable().optional(),
});

export const addSetSchema = setInputSchema.extend({
  workoutExerciseId: z.uuid(),
});

export const setPatchSchema = setInputSchema.omit({ id: true, importKey: true });

// Device sync upload response from POST /api/sync
export const syncResponseSchema = z.object({
  serverTime: z.number(),
  results: z.array(
    z.object({
      entity: z.enum(ENTITY_NAMES as [EntityName, ...EntityName[]]),
      id: z.string(),
      status: z.enum(['applied', 'ignored', 'invalid']),
      error: z.string().optional(),
    }),
  ),
});

// Pull response from GET /api/sync/pull. Records are validated per entity by the client.
export const pullResponseSchema = z.object({
  serverTime: z.number(),
  records: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export const pullQuerySchema = z.object({
  since: z.coerce.number().int().nonnegative().default(0),
});

// gymapp JSON backup
export const backupSchema = z.object({
  format: z.literal('gymapp-backup'),
  data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

// ---------- Query, path, CLI and import boundaries ----------

export const uuidSchema = z.uuid();

export const loginSchema = z.object({ password: z.string().max(200) });

export const workoutsQuerySchema = z.object({
  status: z.enum(['active', 'finished']).optional(),
  limit: z.coerce.number().int().positive().max(500).default(100),
});

export const historyQuerySchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(120),
});

// Gym Day CSV header: every required column must be present (order and extra columns are free).
export const GYM_DAY_REQUIRED_COLUMNS = [
  'date',
  'workout name',
  'exercise',
  'set',
  'weight',
  'reps',
  'distance',
  'duration',
  'measurement unit',
  'notes',
] as const;

export const gymDayHeaderSchema = z.array(z.string()).superRefine((header, ctx) => {
  const normalized = header.map((h) => h.trim().toLowerCase());
  for (const column of GYM_DAY_REQUIRED_COLUMNS) {
    if (!normalized.includes(column)) ctx.addIssue({ code: 'custom', message: column, input: header });
  }
});

// One session of the Gym Day backup. Unknown fields are allowed and ignored; the importer reports
// rows it cannot use with a reason instead of rejecting the whole file.
export const gymDaySessionSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullable().optional(),
  startDate: z.number().nullable().optional(),
  endDate: z.number().nullable().optional(),
  workoutSessionExercises: z
    .array(
      z.object({
        id: z.string(),
        exercise: z.object({ id: z.string().optional(), name: z.string().nullable().optional() }).nullable().optional(),
        workoutSessionSets: z
          .array(
            z.object({
              id: z.string().min(1),
              isComplete: z.boolean().optional(),
              measurementUnit: z.string().nullable().optional(),
              reps: z.number().nullable().optional(),
              weight: z.number().nullable().optional(),
              warmUp: z.boolean().optional(),
              dropSet: z.boolean().optional(),
              set: z.number().nullable().optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
});

export const gymDaySessionsSchema = z.array(gymDaySessionSchema);

// One set row as the device import plans it. Checked during planning, so a bad row is reported
// as skipped instead of stopping an import part-way through.
export const importSetDraftSchema = z.object({
  exerciseName: trimmedName,
  weightKg: z.number().nonnegative().max(1000).nullable(),
  reps: z.number().int().nonnegative().max(1000).nullable(),
  distanceM: z.number().nonnegative().nullable(),
  durationSec: z.number().int().nonnegative().nullable(),
  notes: optionalText(500),
  importKey: z.string().min(1).max(300),
});

// Full row check for both Gym Day formats: the set itself plus its session (name and start).
export const importRowSchema = importSetDraftSchema.extend({
  workoutName: trimmedName,
  startedAt: z.number().int().nonnegative(),
});

// Session cookie and API token shapes, checked before any hashing or database lookup.
export const sessionCookieSchema = z.string().min(20).max(200);
export const apiTokenSchema = z.string().regex(/^gym_[A-Za-z0-9_-]{20,200}$/);

// Token management responses from /api/tokens (browser session only). The hash is never sent.
export const apiTokenListSchema = z.object({
  tokens: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      createdAt: z.number(),
      revokedAt: z.number().nullable(),
    }),
  ),
});

export const apiTokenCreatedSchema = z.object({
  name: z.string(),
  token: z.string().min(1),
});

// Rows the duplicate-name report reads from a database: one per stored spelling, with its live set count.
export const exerciseSpellingRowsSchema = z.array(
  z.object({ name: z.string().max(200), sets: z.number().int().nonnegative() }),
);
