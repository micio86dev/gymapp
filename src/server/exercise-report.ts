// Reads the stored exercise spellings with their live set counts, for the duplicate-name report.
// Only live rows count: a deleted workout, exercise or set is not part of the history.
import { exerciseSpellingRowsSchema } from '../lib/schemas';
import type { SpellingCount } from '../lib/exercise-names';

export const SPELLING_ROWS_SQL = `
  select we.name as name, count(ws.id) as sets
    from workout_exercises we
    join workouts w on w.id = we.workout_id and w.deleted_at is null
    left join workout_sets ws on ws.workout_exercise_id = we.id and ws.deleted_at is null
   where we.deleted_at is null
   group by we.name`;

// `run` executes a read-only query and returns its rows (a read-only connection in the script, in memory in tests).
// The rows are validated before they leave this function; a malformed row throws.
export function readSpellingRows(run: (sql: string) => unknown[]): SpellingCount[] {
  return exerciseSpellingRowsSchema.parse(run(SPELLING_ROWS_SQL));
}
