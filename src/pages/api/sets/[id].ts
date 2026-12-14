import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { setPatchSchema } from '../../../lib/schemas';
import { deleteSet, updateSet } from '../../../server/repo';
import { handle, json, readJson, uuidParam } from '../../../server/http';

export const PATCH: APIRoute = ({ params, request }) =>
  handle(async () => {
    const id = uuidParam(params.id);
    const patch = setPatchSchema.parse(await readJson(request));
    return json(200, { set: updateSet(getDb(), id, patch) });
  });

export const DELETE: APIRoute = ({ params }) =>
  handle(() => {
    deleteSet(getDb(), uuidParam(params.id));
    return json(200, { ok: true });
  });
