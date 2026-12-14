import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { exerciseNames } from '../../../server/repo';
import { handle, json } from '../../../server/http';

export const GET: APIRoute = () => handle(() => json(200, { exercises: exerciseNames(getDb()) }));
