import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { workoutInputSchema, workoutsQuerySchema } from '../../../lib/schemas';
import { createWorkout, listWorkouts } from '../../../server/repo';
import { handle, json, readJson } from '../../../server/http';

export const GET: APIRoute = ({ url }) =>
  handle(() => {
    const query = workoutsQuerySchema.parse({
      status: url.searchParams.get('status') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
    });
    const workouts = listWorkouts(getDb(), query);
    return json(200, { workouts });
  });

export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    const input = workoutInputSchema.parse(await readJson(request));
    return json(201, { workout: createWorkout(getDb(), input) });
  });
