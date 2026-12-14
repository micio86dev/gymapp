import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { revokeApiToken } from '../../../server/auth';
import { handle, json, uuidParam } from '../../../server/http';
import { ApiError } from '../../../server/repo';

// Revokes a Muse token. Browser session only.
export const DELETE: APIRoute = ({ params, locals }) =>
  handle(() => {
    if (locals.authMethod !== 'session') throw new ApiError(403, 'token management requires a browser session');
    revokeApiToken(getDb(), uuidParam(params.id));
    return json(200, { ok: true });
  });
