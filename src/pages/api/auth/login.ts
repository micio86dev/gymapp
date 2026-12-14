import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { loginSchema } from '../../../lib/schemas';
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  createSession,
  loginAllowed,
  recordFailedLogin,
  verifyPassword,
} from '../../../server/auth';
import { handle, json, readJson } from '../../../server/http';

export const POST: APIRoute = ({ request, cookies }) =>
  handle(async () => {
    if (!loginAllowed()) return json(429, { error: 'too many attempts, try again later' });

    const { password } = loginSchema.parse(await readJson(request));
    const ok = await verifyPassword(password, process.env.APP_PASSWORD_HASH);
    if (!ok) {
      recordFailedLogin();
      return json(401, { error: 'invalid password' });
    }

    const raw = createSession(getDb());
    cookies.set(SESSION_COOKIE, raw, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.SECURE_COOKIES === 'true',
      path: '/',
      maxAge: SESSION_TTL_MS / 1000,
    });
    return json(200, { ok: true });
  });
