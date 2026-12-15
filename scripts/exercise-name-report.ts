// Read-only report of exercise names that are near duplicates in a database (case, spacing, plural and alias variants).
// It opens the database read-only and writes nothing, so running it twice gives the same output.
// Usage: npm run report:exercises -- <path/to/gymapp.db>   (or set DATABASE_PATH)
import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { duplicateReport, formatDuplicateReport } from '../src/lib/exercise-names';
import { getLocale, translateIn, type MessageKey } from '../src/client/i18n';
import { readSpellingRows } from '../src/server/exercise-report';

const tr = (key: MessageKey, vars?: Record<string, string | number>): string => translateIn(getLocale(), key, vars);

const dbPath = process.argv[2] ?? process.env.DATABASE_PATH;
if (!dbPath) {
  console.error(tr('cli.usage'));
  process.exit(2);
}
if (!existsSync(dbPath)) {
  console.error(tr('cli.noFile', { path: dbPath }));
  process.exit(2);
}

let rows: ReturnType<typeof readSpellingRows>;
const db = new Database(dbPath, { readonly: true, fileMustExist: true });
try {
  rows = readSpellingRows((sql) => db.prepare(sql).all());
} catch {
  console.error(tr('cli.badDb'));
  process.exit(1);
} finally {
  db.close();
}

for (const line of formatDuplicateReport(duplicateReport(rows), (key, vars) => tr(key as MessageKey, vars))) {
  console.log(line);
}
