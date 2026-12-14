import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { apiTokens } from '../../../db/schema';
import { createApiToken } from '../../../server/auth';
import { tokenNameSchema } from '../../../lib/schemas';
import { handle, json, readJson } from '../../../server/http';
import { ApiError } from '../../../server/repo';
import { desc } from 'drizzle-orm';

// Token management is browser-only: a Muse token cannot create or list tokens.
function requireSession(locals: App.Locals): void {
  if (locals.authMethod !== 'session') throw new ApiError(403, 'token management requires a browser session');
}

export const GET: APIRoute = ({ locals }) =>
  handle(() => {
    requireSession(locals);
    const rows = getDb()
      .select({ id: apiTokens.id, name: apiTokens.name, createdAt: apiTokens.createdAt, revokedAt: apiTokens.revokedAt })
      .from(apiTokens)
      .orderBy(desc(apiTokens.createdAt))
      .all();
    return json(200, { tokens: rows });
  });

// Body: { "name": "muse" }. The raw token is returned once; store it where Muse can read it.
export const POST: APIRoute = ({ request, locals }) =>
  handle(async () => {
    requireSession(locals);
    const { name } = tokenNameSchema.parse(await readJson(request));
    const token = createApiToken(getDb(), name);
    return json(201, { name, token, note: 'Shown once. Only a hash is stored.' });
  });
