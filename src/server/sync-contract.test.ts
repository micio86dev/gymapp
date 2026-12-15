import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/client';
import { syncResponseSchema } from '../lib/schemas';
import { applyOps } from './sync';

const fresh = () => openDatabase(':memory:').db;
const ROUTINE = '66666666-6666-4666-8666-666666666666';

describe('the sync upload response matches what the device expects', () => {
  it('every result names its entity and validates against the device schema', () => {
    const db = fresh();
    const results = applyOps(db, [
      { entity: 'routine', record: { id: ROUTINE, name: 'Plan', notes: null, updatedAt: 1, deletedAt: null } },
      { entity: 'routine', record: { id: 'not-a-uuid', name: '', notes: null, updatedAt: 1, deletedAt: null } },
    ]);
    const parsed = syncResponseSchema.safeParse({ serverTime: 5, results });
    expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
    expect(results.map((r) => r.entity)).toEqual(['routine', 'routine']);
    expect(results.map((r) => r.status)).toEqual(['applied', 'invalid']);
  });

  it('an unknown entity is one invalid result and does not stop the valid ops in its batch', () => {
    const db = fresh();
    const results = applyOps(db, [
      { entity: 'routine', record: { id: ROUTINE, name: 'Plan', notes: null, updatedAt: 1, deletedAt: null } },
      { entity: 'workoutSett' as never, record: { id: '77777777-7777-4777-8777-777777777777' } },
      { entity: 'routine', record: { id: '88888888-8888-4888-8888-888888888888', name: 'Other', notes: null, updatedAt: 1, deletedAt: null } },
    ]);
    expect(results.map((r) => r.status)).toEqual(['applied', 'invalid', 'applied']);
    expect(results[1].error).toBe('unknown entity');
  });
});
