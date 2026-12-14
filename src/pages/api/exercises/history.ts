import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { progressionFor } from '../../../server/repo';
import { handle, json } from '../../../server/http';
import { historyQuerySchema } from '../../../lib/schemas';

// GET /api/exercises/history?name=Pull-ups
// Returns the per-session history and a progression summary (best set, estimated 1RM, last change).
export const GET: APIRoute = ({ url }) =>
  handle(() => {
    const { name } = historyQuerySchema.parse({ name: url.searchParams.get('name') ?? undefined });
    return json(200, { progression: progressionFor(getDb(), name) });
  });
