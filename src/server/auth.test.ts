import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDatabase } from '../db/client';
import { apiTokens, sessions } from '../db/schema';
import {
  createApiToken,
  createSession,
  destroySession,
  hashPassword,
  isValidApiToken,
  isValidSession,
  loginAllowed,
  recordFailedLogin,
  revokeApiToken,
  SESSION_TTL_MS,
  sha256,
  verifyPassword,
} from './auth';

const fresh = () => openDatabase(':memory:').db;

describe('password', () => {
  it('verifies the right password only, and never accepts a missing hash', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(await verifyPassword('correct horse battery', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
    expect(await verifyPassword('correct horse battery', undefined)).toBe(false);
  });
});

describe('browser sessions', () => {
  it('stores only the hash of the cookie and expires after the TTL', () => {
    const db = fresh();
    const cookie = createSession(db, 1000);
    const [row] = db.select().from(sessions).all();
    expect(row.id).toBe(sha256(cookie));
    expect(row.id).not.toBe(cookie);
    expect(isValidSession(db, cookie, 1000)).toBe(true);
    expect(isValidSession(db, cookie, 1000 + SESSION_TTL_MS + 1)).toBe(false);
  });

  it('a destroyed session no longer validates; malformed cookies are rejected before lookup', () => {
    const db = fresh();
    const cookie = createSession(db, 1000);
    destroySession(db, cookie);
    expect(isValidSession(db, cookie, 1000)).toBe(false);
    expect(isValidSession(db, 'short', 1000)).toBe(false);
    expect(isValidSession(db, undefined, 1000)).toBe(false);
  });
});

describe('API tokens', () => {
  it('stores only the hash, validates by hash, and stops working once revoked', () => {
    const db = fresh();
    const token = createApiToken(db, 'muse', 1);
    expect(token.startsWith('gym_')).toBe(true);
    const [row] = db.select().from(apiTokens).all();
    expect(row.tokenHash).toBe(sha256(token));
    expect(isValidApiToken(db, token)).toBe(true);
    revokeApiToken(db, row.id, 2);
    expect(isValidApiToken(db, token)).toBe(false);
  });

  it('rejects malformed tokens without touching the database', () => {
    const db = fresh();
    createApiToken(db, 'muse', 1);
    expect(isValidApiToken(db, 'nope')).toBe(false);
    expect(isValidApiToken(db, undefined)).toBe(false);
    expect(db.select().from(apiTokens).where(eq(apiTokens.name, 'muse')).all()).toHaveLength(1);
  });
});

describe('login throttle', () => {
  it('blocks after 10 failures within 15 minutes and recovers when the window passes', () => {
    const t0 = 1_000_000_000; // fixed clock value
    for (let i = 0; i < 10; i++) recordFailedLogin(t0);
    expect(loginAllowed(t0)).toBe(false);
    expect(loginAllowed(t0 + 15 * 60_000 + 1)).toBe(true);
  });
});
