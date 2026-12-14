import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { workoutPatchSchema } from '../../../lib/schemas';
import { deleteWorkout, getWorkout, updateWorkout } from '../../../server/repo';
import { handle, json, readJson, uuidParam } from '../../../server/http';

export const GET: APIRoute = ({ params }) =>
  handle(() => json(200, { workout: getWorkout(getDb(), uuidParam(params.id)) }));

export const PATCH: APIRoute = ({ params, request }) =>
  handle(async () => {
    const id = uuidParam(params.id);
    const patch = workoutPatchSchema.parse(await readJson(request));
    return json(200, { workout: updateWorkout(getDb(), id, patch) });
  });

export const DELETE: APIRoute = ({ params }) =>
  handle(() => {
    deleteWorkout(getDb(), uuidParam(params.id));
    return json(200, { ok: true });
  });
