import { hash, verify } from '@node-rs/argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { eq, and, isNull, lt } from 'drizzle-orm';
import type { Db } from '../db/client';
import { apiTokens, sessions } from '../db/schema';
import { apiTokenSchema, sessionCookieSchema } from '../lib/schemas';

export const SESSION_COOKIE = 'gym_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

// Verifies the single-user password against APP_PASSWORD_HASH.
export async function verifyPassword(password: string, passwordHash: string | undefined): Promise<boolean> {
  if (!passwordHash || !password) return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

// Naive in-memory login throttle: at most 10 failed attempts per 15 minutes per process.
const failures: number[] = [];
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

export function loginAllowed(now: number = Date.now()): boolean {
  while (failures.length && failures[0] < now - WINDOW_MS) failures.shift();
  return failures.length < MAX_FAILURES;
}

export function recordFailedLogin(now: number = Date.now()): void {
  failures.push(now);
}

// Creates a browser session and returns the raw cookie value. Only its hash is stored.
export function createSession(db: Db, now: number = Date.now()): string {
  const raw = randomBytes(32).toString('base64url');
  db.insert(sessions)
    .values({ id: sha256(raw), createdAt: now, expiresAt: now + SESSION_TTL_MS })
    .run();
  return raw;
}

export function isValidSession(db: Db, raw: string | undefined, now: number = Date.now()): boolean {
  const cookie = sessionCookieSchema.safeParse(raw);
  if (!cookie.success) return false;
  db.delete(sessions).where(lt(sessions.expiresAt, now)).run();
  const row = db.select().from(sessions).where(eq(sessions.id, sha256(cookie.data))).get();
  return Boolean(row && row.expiresAt > now);
}

export function destroySession(db: Db, raw: string | undefined): void {
  const cookie = sessionCookieSchema.safeParse(raw);
  if (!cookie.success) return;
  db.delete(sessions).where(eq(sessions.id, sha256(cookie.data))).run();
}

// API tokens for Muse. Format: gym_<random>. Shown once at creation, stored as SHA-256 hash.
export function createApiToken(db: Db, name: string, now: number = Date.now()): string {
  const raw = `gym_${randomBytes(32).toString('base64url')}`;
  db.insert(apiTokens)
    .values({ id: randomUUID(), name, tokenHash: sha256(raw), createdAt: now })
    .run();
  return raw;
}

export function isValidApiToken(db: Db, raw: string | undefined): boolean {
  const token = apiTokenSchema.safeParse(raw);
  if (!token.success) return false;
  const row = db
    .select({ id: apiTokens.id })
    .from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, sha256(token.data)), isNull(apiTokens.revokedAt)))
    .get();
  return Boolean(row);
}

export function revokeApiToken(db: Db, id: string, now: number = Date.now()): void {
  db.update(apiTokens).set({ revokedAt: now }).where(eq(apiTokens.id, id)).run();
}
