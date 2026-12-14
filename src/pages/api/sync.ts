import type { APIRoute } from 'astro';
import { getDb } from '../../db/client';
import { syncBatchSchema, type EntityName } from '../../lib/schemas';
import { applyOps } from '../../server/sync';
import { handle, json, readJson } from '../../server/http';

// Batch upload from the device outbox. Records are full snapshots; LWW decides per record.
export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    const body = await readJson(request);
    const parsed = syncBatchSchema.parse(body);
    const results = applyOps(
      getDb(),
      parsed.ops.map((op) => ({ entity: op.entity as EntityName, record: op.record })),
    );
    return json(200, { serverTime: Date.now(), results });
  });
