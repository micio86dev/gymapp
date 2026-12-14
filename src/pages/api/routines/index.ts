import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { routineInputSchema } from '../../../lib/schemas';
import { createRoutine, listRoutines } from '../../../server/repo';
import { handle, json, readJson } from '../../../server/http';

export const GET: APIRoute = () => handle(() => json(200, { routines: listRoutines(getDb()) }));

export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    const input = routineInputSchema.parse(await readJson(request));
    return json(201, { routine: createRoutine(getDb(), input) });
  });
