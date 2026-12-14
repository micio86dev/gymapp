// Gym Day backup import (the app's own JSON backup, WorkoutSession.json inside the .zip).
// Shape: sessions -> workoutSessionExercises -> workoutSessionSets, each with a stable Gym Day id.
// Every set is imported (incomplete ones keep completed=false). Anything that cannot be mapped is
// listed with a reason, never dropped silently.

import { ImportError, type ImportPlan, type ImportedSetDraft, type ImportedWorkoutDraft, type ImportReport, type SkippedRow } from './csv';
import { gymDaySessionsSchema, importRowSchema } from './schemas';
import { isoStamp } from './csv';

// Localised labels supplied by the caller (the lib layer does not import the UI catalog).
export interface BackupLabels {
  defaultWorkoutName: string;
  warmUpNote: string;
  dropSetNote: string;
}

interface GdSet {
  id: string;
  isComplete?: boolean;
  measurementUnit?: string | null;
  reps?: number | null;
  weight?: number | null;
  warmUp?: boolean;
  dropSet?: boolean;
  set?: number | null;
}

interface GdExercise {
  id: string;
  exercise?: { id?: string; name?: string } | null;
  workoutSessionSets?: GdSet[];
}

interface GdSession {
  id: string;
  name?: string | null;
  startDate?: number | null;
  endDate?: number | null;
  workoutSessionExercises?: GdExercise[];
}

export function planGymDayBackupImport(
  sessionsInput: unknown,
  existingKeys: ReadonlySet<string>,
  labels: BackupLabels,
): ImportPlan {
  const parsedSessions = gymDaySessionsSchema.safeParse(sessionsInput);
  if (!parsedSessions.success) throw new ImportError('not_array');
  const sessions = parsedSessions.data as GdSession[];

  const report: ImportReport = {
    dataRows: 0,
    imported: 0,
    duplicates: [],
    skipped: [],
    distinctDates: 0,
    distinctWorkouts: 0,
    distinctExercises: 0,
    lbConverted: 0,
  };
  const workouts = new Map<string, ImportedWorkoutDraft>();
  const dates = new Set<string>();
  const exercises = new Set<string>();
  const seen = new Set<string>();
  let lineNo = 0;

  for (const session of sessions) {
    const sessionRef = `session ${session.id}`;
    const hasSets = (session.workoutSessionExercises ?? []).some((ex) => (ex.workoutSessionSets ?? []).length > 0);
    if (!hasSets) {
      // A session without sets cannot be represented as a workout with history: report it.
      report.skipped.push({ line: 0, code: 'no_sets', reason: `${sessionRef}: session has no sets` });
      continue;
    }
    if (typeof session.startDate !== 'number') {
      for (const ex of session.workoutSessionExercises ?? []) {
        for (const _set of ex.workoutSessionSets ?? []) {
          report.dataRows++;
          report.skipped.push({ line: ++lineNo, code: 'missing_start', reason: `${sessionRef}: missing startDate` });
        }
      }
      continue;
    }

    const stamp = isoStamp(session.startDate);
    const workoutName = (session.name ?? '').trim() || labels.defaultWorkoutName;
    // Same key scheme as the CSV: start stamp | workout name [| exercise | set]. Both formats match.
    const workoutKey = `${stamp}|${workoutName}`;
    let workout = workouts.get(workoutKey);

    for (const ex of session.workoutSessionExercises ?? []) {
      const exerciseName = (ex.exercise?.name ?? '').trim();
      for (const set of ex.workoutSessionSets ?? []) {
        report.dataRows++;
        const line = ++lineNo;
        const setNumber = typeof set.set === 'number' ? set.set : 1;
        const importKey = `${workoutKey}|${exerciseName}|${setNumber}`;

        if (!exerciseName) {
          report.skipped.push({ line, code: 'no_exercise', reason: `${sessionRef}: set ${set.id} has no exercise` });
          continue;
        }
        if (existingKeys.has(importKey) || seen.has(importKey)) {
          report.duplicates.push({ line, code: 'duplicate_stored', reason: `already imported: ${importKey}` });
          continue;
        }
        seen.add(importKey);

        const unit = (set.measurementUnit ?? '').toLowerCase();
        let weightKg: number | null = null;
        let distanceM: number | null = null;
        if (unit === 'kg' && typeof set.weight === 'number') weightKg = set.weight;
        else if (unit === 'lb' && typeof set.weight === 'number') {
          weightKg = set.weight * 0.45359237;
          report.lbConverted++;
        } else if (unit === 'km' && typeof set.weight === 'number') distanceM = set.weight * 1000;

        const noteText = set.warmUp ? labels.warmUpNote : set.dropSet ? labels.dropSetNote : null;
        const draftCheck = importRowSchema.safeParse({
          workoutName,
          startedAt: session.startDate,
          exerciseName,
          weightKg: weightKg === null ? null : Math.round(weightKg * 1000) / 1000,
          reps: typeof set.reps === 'number' ? set.reps : null,
          distanceM,
          durationSec: null,
          notes: noteText,
          importKey,
        });
        if (!draftCheck.success) {
          const issue = draftCheck.error.issues[0];
          report.skipped.push({
            line,
            code: 'invalid_value',
            detail: `${issue.path.join('.')}: ${issue.message}`,
            reason: `invalid value: ${issue.path.join('.')}: ${issue.message}`,
          });
          continue;
        }

        if (!workout) {
          workout = {
            importKey: workoutKey,
            name: workoutName,
            startedAt: session.startDate,
            sets: [],
          };
          workouts.set(workoutKey, workout);
        }

        const draft: ImportedSetDraft = {
          importKey,
          exerciseName,
          setNumber,
          weightKg: weightKg === null ? null : Math.round(weightKg * 1000) / 1000,
          reps: typeof set.reps === 'number' ? set.reps : null,
          distanceM,
          durationSec: null,
          notes: noteText,
          line,
          completed: set.isComplete !== false,
        };
        workout.sets.push(draft);

        report.imported++;
        dates.add(stamp);
        exercises.add(exerciseName);
      }
    }
  }

  report.distinctDates = dates.size;
  report.distinctWorkouts = workouts.size;
  report.distinctExercises = exercises.size;
  return {
    workouts: [...workouts.values()].filter((w) => w.sets.length > 0).sort((a, b) => a.startedAt - b.startedAt),
    report,
  };
}

export type { SkippedRow };
