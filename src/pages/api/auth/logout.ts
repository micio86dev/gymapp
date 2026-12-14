import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { SESSION_COOKIE, destroySession } from '../../../server/auth';
import { handle, json } from '../../../server/http';

export const POST: APIRoute = ({ cookies }) =>
  handle(() => {
    destroySession(getDb(), cookies.get(SESSION_COOKIE)?.value);
    cookies.delete(SESSION_COOKIE, { path: '/' });
    return json(200, { ok: true });
  });
