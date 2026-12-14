import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { pullQuerySchema } from '../../../lib/schemas';
import { pullSince } from '../../../server/sync';
import { handle, json } from '../../../server/http';

// Changes after `since` (epoch ms). Includes soft-deleted records.
export const GET: APIRoute = ({ url }) =>
  handle(() => {
    const { since } = pullQuerySchema.parse({ since: url.searchParams.get('since') ?? undefined });
    return json(200, { serverTime: Date.now(), records: pullSince(getDb(), since) });
  });
