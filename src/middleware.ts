import { defineMiddleware } from 'astro:middleware';
import { getDb } from './db/client';
import { SESSION_COOKIE, isValidApiToken, isValidSession } from './server/auth';
import { isSameOrigin } from './lib/origin';

const PUBLIC_PATHS = new Set(['/login', '/api/auth/login', '/manifest.webmanifest', '/sw.js']);

function isPublic(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  // Static assets (icons, css) are served from /public; they carry no data.
  return /\.(png|svg|ico|webmanifest|js|css)$/.test(pathname) && !pathname.startsWith('/api/');
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url, cookies, locals } = context;
  const pathname = url.pathname;

  if (isPublic(pathname)) return next();

  const db = getDb();
  const authorization = request.headers.get('authorization') ?? '';
  const bearer = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : undefined;

  // Muse: API token. Same resource access as the browser session.
  if (bearer && pathname.startsWith('/api/') && isValidApiToken(db, bearer)) {
    locals.authMethod = 'token';
    return next();
  }

  const sessionCookie = cookies.get(SESSION_COOKIE)?.value;
  if (sessionCookie && isValidSession(db, sessionCookie)) {
    // Browser-initiated writes must come from this origin (basic CSRF protection on top of SameSite=Lax).
    const origin = request.headers.get('origin');
    const sameOrigin = origin === null || isSameOrigin(origin, request.headers.get('host'), request.headers.get('x-forwarded-proto'), url.protocol);
    if (request.method !== 'GET' && request.method !== 'HEAD' && !sameOrigin) {
      return json(403, { error: 'cross-origin request rejected' });
    }
    locals.authMethod = 'session';
    return next();
  }

  if (pathname.startsWith('/api/')) {
    return json(401, { error: 'unauthorized' });
  }
  const next_ = encodeURIComponent(pathname + url.search);
  return context.redirect(`/login?next=${next_}`);
});
