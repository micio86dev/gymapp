import type { APIRoute } from 'astro';
import { getDb } from '../../../../db/client';
import { addSetSchema } from '../../../../lib/schemas';
import { addSet } from '../../../../server/repo';
import { handle, json, readJson, uuidParam } from '../../../../server/http';

// Body: { workoutExerciseId, weightKg?, reps?, assistance?, completed?, notes? }
export const POST: APIRoute = ({ params, request }) =>
  handle(async () => {
    const workoutId = uuidParam(params.id);
    const { workoutExerciseId, ...input } = addSetSchema.parse(await readJson(request));
    return json(201, { workout: addSet(getDb(), workoutId, workoutExerciseId, input) });
  });
