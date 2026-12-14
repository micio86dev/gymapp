import type { APIRoute } from 'astro';
import { getDb } from '../../../db/client';
import { importGymDayCsvToServer } from '../../../server/import';
import { handle, json } from '../../../server/http';
import { ApiError } from '../../../server/repo';

const MAX_BYTES = 20 * 1024 * 1024;

// POST /api/import/gymday with the CSV as the request body (text/csv). Session or token auth.
// Idempotent: rows already stored are reported as duplicates, not imported again.
export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    const declared = Number(request.headers.get('content-length') ?? 0);
    if (declared > MAX_BYTES) throw new ApiError(413, 'file too large (max 20 MB)');
    const text = await request.text();
    if (text.length > MAX_BYTES) throw new ApiError(413, 'file too large (max 20 MB)');
    if (!text.trim()) throw new ApiError(400, 'empty file');

    let result;
    try {
      result = importGymDayCsvToServer(getDb(), text);
    } catch (err) {
      throw new ApiError(400, err instanceof Error ? err.message : 'invalid CSV');
    }

    const { report } = result;
    return json(200, {
      dataRows: report.dataRows,
      imported: report.imported,
      duplicates: report.duplicates.length,
      skipped: report.skipped,
      workoutsCreated: result.workoutsCreated,
      setsAdded: result.setsAdded,
      routinesCreated: result.routinesCreated,
      distinctDates: report.distinctDates,
      distinctExercises: report.distinctExercises,
    });
  });
