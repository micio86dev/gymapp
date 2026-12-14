// Gym Day CSV import and CSV export. Pure functions: no DOM, no database.

// Thrown for a whole file that cannot be imported. The UI translates `code`.
export class ImportError extends Error {
  constructor(
    public code: 'empty' | 'missing_columns' | 'not_array' | 'not_backup' | 'no_session_file',
    public detail = '',
  ) {
    super(code);
  }
}

import { gymDayHeaderSchema, importRowSchema } from './schemas';

export const GYM_DAY_COLUMNS = [
  'Date',
  'Workout name',
  'Exercise',
  'Set',
  'Weight',
  'Reps',
  'Distance',
  'Duration',
  'Measurement unit',
  'Notes',
] as const;

const LB_TO_KG = 0.45359237;

// Picks the delimiter from the header line: Android exports in Italian locale use ';'.
export function detectDelimiter(text: string): ',' | ';' {
  const firstLine = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? '';
  return (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
}

// RFC 4180 parser: quoted fields, escaped quotes, CRLF or LF, optional UTF-8 BOM.
export function parseCsv(text: string, delimiter: ',' | ';' = detectDelimiter(text)): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully empty lines (e.g. trailing newline)
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// `code` and `detail` let the UI translate the reason; `reason` stays as plain text for logs.
export interface SkippedRow {
  line: number;
  reason: string;
  code?: string;
  detail?: string;
}

export interface ImportedSetDraft {
  importKey: string;
  exerciseName: string;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  distanceM: number | null;
  durationSec: number | null;
  notes: string | null;
  line: number;
  // Gym Day CSV rows are always completed; the Gym Day backup keeps the source flag.
  completed?: boolean;
}

export interface ImportedWorkoutDraft {
  importKey: string;
  name: string;
  startedAt: number;
  sets: ImportedSetDraft[];
}

export interface ImportReport {
  dataRows: number;
  imported: number;
  duplicates: SkippedRow[];
  skipped: SkippedRow[];
  distinctDates: number;
  distinctWorkouts: number;
  distinctExercises: number;
  lbConverted: number;
}

export interface ImportPlan {
  workouts: ImportedWorkoutDraft[];
  report: ImportReport;
}

// Date formats accepted:
//   YYYY-MM-DD (optionally followed by HH:mm[:ss])  — ISO
//   DD/MM/YYYY or DD.MM.YYYY (optionally with HH:mm[:ss]) — Italian Android locale
// Anything else is skipped with a reason instead of guessed.
export function parseGymDate(raw: string): number | null {
  const value = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value);
  const eu = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(value);
  const m = iso ?? eu;
  if (!m) return null;
  const [y, mo, d] = iso
    ? [Number(m[1]), Number(m[2]), Number(m[3])]
    : [Number(m[3]), Number(m[2]), Number(m[1])];
  const hour = Number(m[4] ?? 0);
  const minute = Number(m[5] ?? 0);
  const second = Number(m[6] ?? 0);
  const hasTime = m[4] !== undefined;
  const date = hasTime
    ? new Date(y, mo - 1, d, hour, minute, second)
    : new Date(y, mo - 1, d, 12, 0, 0); // noon local: date-only rows keep their calendar day
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date.getTime();
}

// Parses numbers with a decimal point or comma. Empty -> null. Invalid -> NaN.
function parseNumber(raw: string): number | null {
  const value = raw.trim();
  if (value === '') return null;
  const normalized = value.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}

// "mm:ss" or "hh:mm:ss" or plain seconds -> seconds. Empty -> null. Invalid -> NaN.
function parseDurationSec(raw: string): number | null {
  const value = raw.trim();
  if (value === '') return null;
  if (/^\d+$/.test(value)) return Number(value);
  const parts = value.split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return NaN;
  return parts.reduce((total, p) => total * 60 + Number(p), 0);
}

// Builds the import plan. `existingKeys` are set keys already stored (for idempotent re-imports).
// Nothing is dropped silently: every data row is either imported or listed with a reason.
export function planGymDayImport(text: string, existingKeys: ReadonlySet<string> = new Set()): ImportPlan {
  const rows = parseCsv(text);
  if (rows.length === 0) throw new ImportError('empty');

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name.toLowerCase());
  const headerCheck = gymDayHeaderSchema.safeParse(rows[0]);
  if (!headerCheck.success) {
    const missing = GYM_DAY_COLUMNS.filter((c) => col(c) === -1);
    throw new ImportError('missing_columns', missing.join(', '));
  }

  const idx = {
    date: col('Date'),
    workout: col('Workout name'),
    exercise: col('Exercise'),
    set: col('Set'),
    weight: col('Weight'),
    reps: col('Reps'),
    distance: col('Distance'),
    duration: col('Duration'),
    unit: col('Measurement unit'),
    notes: col('Notes'),
  };

  const report: ImportReport = {
    dataRows: rows.length - 1,
    imported: 0,
    duplicates: [],
    skipped: [],
    distinctDates: 0,
    distinctWorkouts: 0,
    distinctExercises: 0,
    lbConverted: 0,
  };

  const workouts = new Map<string, ImportedWorkoutDraft>();
  const seenSetKeys = new Set<string>();
  const dates = new Set<string>();
  const exercises = new Set<string>();

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const line = r + 1; // 1-based file line (header is line 1)
    const get = (i: number) => (cells[i] ?? '').trim();

    const rawDate = get(idx.date);
    const workoutName = get(idx.workout);
    const exerciseName = get(idx.exercise);
    const rawSet = get(idx.set);

    const startedAt = parseGymDate(rawDate);
    if (startedAt === null) {
      report.skipped.push({ line, code: 'invalid_date', detail: rawDate, reason: `invalid date "${rawDate}" (expected YYYY-MM-DD or DD/MM/YYYY)` });
      continue;
    }
    if (!workoutName) {
      report.skipped.push({ line, code: 'missing_workout', reason: 'missing workout name' });
      continue;
    }
    if (!exerciseName) {
      report.skipped.push({ line, code: 'missing_exercise', reason: 'missing exercise name' });
      continue;
    }
    const setNumber = /^\d+$/.test(rawSet) ? Number(rawSet) : NaN;
    if (!Number.isInteger(setNumber) || setNumber < 1) {
      report.skipped.push({ line, code: 'invalid_set', detail: rawSet, reason: `invalid set number "${rawSet}"` });
      continue;
    }

    const weightRaw = parseNumber(get(idx.weight));
    const reps = parseNumber(get(idx.reps));
    const distance = parseNumber(get(idx.distance));
    const duration = parseDurationSec(get(idx.duration));
    const unit = get(idx.unit).toLowerCase();

    if (Number.isNaN(weightRaw)) {
      report.skipped.push({ line, code: 'invalid_weight', detail: get(idx.weight), reason: `invalid weight "${get(idx.weight)}"` });
      continue;
    }
    if (reps !== null && (Number.isNaN(reps) || !Number.isInteger(reps) || reps < 0)) {
      report.skipped.push({ line, code: 'invalid_reps', detail: get(idx.reps), reason: `invalid reps "${get(idx.reps)}"` });
      continue;
    }
    if (distance !== null && Number.isNaN(distance)) {
      report.skipped.push({ line, code: 'invalid_distance', detail: get(idx.distance), reason: `invalid distance "${get(idx.distance)}"` });
      continue;
    }
    if (duration !== null && Number.isNaN(duration)) {
      report.skipped.push({ line, code: 'invalid_duration', detail: get(idx.duration), reason: `invalid duration "${get(idx.duration)}"` });
      continue;
    }
    if (unit && unit !== 'kg' && unit !== 'lb' && unit !== 'lbs' && unit !== 'km') {
      report.skipped.push({ line, code: 'unsupported_unit', detail: unit, reason: `unsupported measurement unit "${unit}" (kg, lb or km only)` });
      continue;
    }

    // Weight is kilograms. Pounds are converted. A km row is a distance, stored in metres.
    const isDistanceRow = unit === 'km';
    const weightKg =
      weightRaw === null || isDistanceRow
        ? null
        : unit === 'lb' || unit === 'lbs'
          ? weightRaw * LB_TO_KG
          : weightRaw;
    if (weightRaw !== null && (unit === 'lb' || unit === 'lbs')) report.lbConverted++;
    const distanceM = isDistanceRow && weightRaw !== null ? weightRaw * 1000 : distance;

    // Normalised day, so ISO and DD/MM/YYYY rows for the same day share one workout key
    // A session is identified by its full start timestamp plus name: two sessions with the same
    // name on the same day stay separate. Day-only keys would merge them and drop real sets.
    // Canonical local start stamp (YYYY-MM-DD HH:mm:ss), so ISO and DD/MM/YYYY spellings of the
    // same session produce the same key.
    const startKey = isoStamp(startedAt);
    const workoutKey = `${startKey}|${workoutName}`;
    const setKey = `${workoutKey}|${exerciseName}|${setNumber}`;

    if (seenSetKeys.has(setKey) || existingKeys.has(setKey)) {
      const first = seenSetKeys.has(setKey) ? 'an earlier line of this file' : 'a previous import';
      report.duplicates.push({ line, code: 'duplicate_file', reason: `duplicate of ${first}: ${setKey}` });
      continue;
    }
    const draftCheck = importRowSchema.safeParse({
      workoutName,
      startedAt,
      exerciseName,
      weightKg: weightKg === null ? null : Math.round(weightKg * 1000) / 1000,
      reps,
      distanceM: distanceM === null ? null : Math.round(distanceM * 100) / 100,
      durationSec: duration,
      notes: get(idx.notes) || null,
      importKey: setKey,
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
    seenSetKeys.add(setKey);

    let workout = workouts.get(workoutKey);
    if (!workout) {
      workout = { importKey: workoutKey, name: workoutName, startedAt, sets: [] };
      workouts.set(workoutKey, workout);
    }
    workout.sets.push({
      importKey: setKey,
      exerciseName,
      setNumber,
      weightKg: weightKg === null ? null : Math.round(weightKg * 1000) / 1000,
      reps,
      distanceM: distanceM === null ? null : Math.round(distanceM * 100) / 100,
      durationSec: duration,
      notes: get(idx.notes) || null,
      line,
    });

    report.imported++;
    // "Distinct dates" counts session start timestamps, the same measure as the Gym Day export.
    dates.add(startKey);
    exercises.add(exerciseName);
  }

  report.distinctDates = dates.size;
  report.distinctWorkouts = workouts.size;
  report.distinctExercises = exercises.size;

  return { workouts: [...workouts.values()].sort((a, b) => a.startedAt - b.startedAt), report };
}

// CSV export in the same column layout as the Gym Day import, so a backup round-trips.
export interface ExportableSet {
  date: number;
  workoutName: string;
  exerciseName: string;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  distanceM: number | null;
  durationSec: number | null;
  notes: string | null;
}

function csvCell(value: string | number | null): string {
  if (value === null) return '';
  const s = String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Canonical local start stamp shared by both Gym Day formats (CSV and backup) for one key scheme.
export function isoStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${isoDay(ms)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function isoDay(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Finished workouts to export rows, in file order. Pure, so the mapping is testable.
export interface ExportableWorkout {
  status: 'active' | 'finished';
  startedAt: number;
  name: string;
  exercises: Array<{
    name: string;
    sets: Array<{
      position: number;
      weightKg: number | null;
      reps: number | null;
      distanceM: number | null;
      durationSec: number | null;
      notes: string | null;
    }>;
  }>;
}

export function toExportRows(workouts: ExportableWorkout[]): ExportableSet[] {
  return workouts
    .filter((w) => w.status === 'finished')
    .flatMap((w) =>
      w.exercises.flatMap((e) =>
        e.sets.map((s) => ({
          date: w.startedAt,
          workoutName: w.name,
          exerciseName: e.name,
          setNumber: s.position + 1,
          weightKg: s.weightKg,
          reps: s.reps,
          distanceM: s.distanceM,
          durationSec: s.durationSec,
          notes: s.notes,
        })),
      ),
    );
}

export function toGymDayCsv(rows: ExportableSet[]): string {
  const lines = [GYM_DAY_COLUMNS.join(',')];
  for (const r of rows) {
    lines.push(
      [
        isoDay(r.date),
        r.workoutName,
        r.exerciseName,
        r.setNumber,
        r.weightKg,
        r.reps,
        r.distanceM,
        r.durationSec,
        'kg',
        r.notes,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}
