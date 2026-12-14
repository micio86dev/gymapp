import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { routinePatchSchema } from '../../../lib/schemas';
import { deleteRoutine, getRoutine, updateRoutine } from '../../../server/repo';
import { handle, json, readJson, uuidParam } from '../../../server/http';

export const GET: APIRoute = ({ params }) =>
  handle(() => json(200, { routine: getRoutine(getDb(), uuidParam(params.id)) }));

export const PATCH: APIRoute = ({ params, request }) =>
  handle(async () => {
    const id = uuidParam(params.id);
    const patch = routinePatchSchema.parse(await readJson(request));
    return json(200, { routine: updateRoutine(getDb(), id, patch) });
  });

export const DELETE: APIRoute = ({ params }) =>
  handle(() => {
    deleteRoutine(getDb(), uuidParam(params.id));
    return json(200, { ok: true });
  });
