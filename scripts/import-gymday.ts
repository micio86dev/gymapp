// Imports a Gym Day CSV straight into the local SQLite database (DATABASE_PATH).
// Usage: npm run import:gymday -- /path/to/export.csv
// Prints counts only. The same import is available on a running server at POST /api/import/gymday.
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/db/client';
import { importGymDayCsvToServer } from '../src/server/import';

const path = process.argv[2];
if (!path) throw new Error('usage: npm run import:gymday -- <export.csv>');

const { db, sqlite } = openDatabase();
const result = importGymDayCsvToServer(db, readFileSync(path, 'utf8'));
sqlite.close();

console.log(
  JSON.stringify(
    {
      dataRows: result.report.dataRows,
      imported: result.report.imported,
      duplicates: result.report.duplicates.length,
      skipped: result.report.skipped.length,
      workoutsCreated: result.workoutsCreated,
      setsAdded: result.setsAdded,
      routinesCreated: result.routinesCreated.length,
    },
    null,
    2,
  ),
);
