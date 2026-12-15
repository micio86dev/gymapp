import { describe, expect, it } from 'vitest';
import { apiTokenCreatedSchema, apiTokenListSchema } from './schemas';

describe('token management responses', () => {
  it('accepts the list shape and does not expose a hash field', () => {
    const body = { tokens: [{ id: '11111111-1111-4111-8111-111111111111', name: 'muse', createdAt: 1, revokedAt: null }] };
    const parsed = apiTokenListSchema.parse(body);
    expect(parsed.tokens[0]).not.toHaveProperty('tokenHash');
  });
  it('rejects a list entry whose id is not a UUID', () => {
    expect(apiTokenListSchema.safeParse({ tokens: [{ id: 'x', name: 'm', createdAt: 1, revokedAt: null }] }).success).toBe(false);
  });
  it('accepts the created shape and rejects an empty token', () => {
    expect(apiTokenCreatedSchema.safeParse({ name: 'muse', token: 'gym_abc' }).success).toBe(true);
    expect(apiTokenCreatedSchema.safeParse({ name: 'muse', token: '' }).success).toBe(false);
  });
});
