import { ZodError } from 'zod';
import { uuidSchema } from '../lib/schemas';
import { ApiError } from './repo';

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

// Path parameters are IDs: anything that is not a UUID is rejected before it reaches the database.
export function uuidParam(value: string | undefined): string {
  if (!value || !uuidSchema.safeParse(value).success) throw new ApiError(400, 'invalid id');
  return value;
}

// Returns the parsed body as unknown: callers must validate it with a schema before use.
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, 'invalid JSON body');
  }
}

// Wraps an endpoint so domain errors become JSON responses instead of 500s.
export async function handle(fn: () => Response | Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError) return json(err.status, { error: err.message });
    if (err instanceof ZodError) return json(400, { error: err.issues.map((i) => i.message).join('; ') });
    console.error(err);
    return json(500, { error: 'internal error' });
  }
}
