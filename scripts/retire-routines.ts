// One-off cleanup: soft-deletes every routine except Day 1, Day 2 and Day 3 (and their exercises).
// Idempotent. Run it against a database only after taking a backup (see README, "Data").
import { openDatabase } from '../src/db/client';
import { KEPT_ROUTINE_NAMES } from '../src/lib/seed-data';
import { retireRoutinesExcept } from '../src/server/repo';

const { db, sqlite } = openDatabase();
try {
  console.log(`retired: ${retireRoutinesExcept(db, KEPT_ROUTINE_NAMES)} routine(s)`);
} finally {
  sqlite.close();
}
