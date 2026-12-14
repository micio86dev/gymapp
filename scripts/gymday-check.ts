// Local acceptance check for a Gym Day backup. Prints counts only, never the workout data.
// Usage: npm run check:gymday -- /path/to/WorkoutSession.json
import { readFileSync } from 'node:fs';
import { planGymDayBackupImport } from '../src/lib/gymday-backup';

const path = process.argv[2];
if (!path) throw new Error('usage: npm run check:gymday -- <WorkoutSession.json>');
const plan = planGymDayBackupImport(JSON.parse(readFileSync(path, 'utf8')), new Set(), {
  defaultWorkoutName: 'Workout',
  warmUpNote: 'warm-up',
  dropSetNote: 'drop set',
});
const { report } = plan;
console.log(
  JSON.stringify(
    {
      setRows: report.dataRows,
      imported: report.imported,
      duplicates: report.duplicates.length,
      skipped: report.skipped.length,
      workouts: report.distinctWorkouts,
      distinctDates: report.distinctDates,
      distinctExercises: report.distinctExercises,
      lbConverted: report.lbConverted,
    },
    null,
    2,
  ),
);
