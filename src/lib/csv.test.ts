import { describe, expect, it } from 'vitest';
import { parseCsv, planGymDayImport, parseGymDate, toGymDayCsv } from './csv';

const HEADER = 'Date,Workout name,Exercise,Set,Weight,Reps,Distance,Duration,Measurement unit,Notes';

describe('parseCsv', () => {
  it('handles quoted commas, escaped quotes, CRLF and a BOM', () => {
    const text = '﻿a,"b, c","say ""hi"""\r\n1,2,3\r\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });

  it('keeps newlines inside quoted fields and drops blank lines', () => {
    expect(parseCsv('x,"line1\nline2"\n\n')).toEqual([['x', 'line1\nline2']]);
  });
});

describe('parseGymDate', () => {
  it('accepts YYYY-MM-DD and rejects anything else', () => {
    expect(parseGymDate('2026-12-14')).not.toBeNull();
    expect(parseGymDate('14/12/2026')).toBe(parseGymDate('2026-12-14'));
    expect(parseGymDate('12/14/2026')).toBeNull(); // month 14 does not exist
    expect(parseGymDate('2026-02-30')).toBeNull();
    expect(parseGymDate('yesterday')).toBeNull();
  });
});

describe('planGymDayImport', () => {
  it('groups rows into workouts, exercises and sets in file order', () => {
    const csv = [
      HEADER,
      '2026-12-10,Full body 1,Pull-ups,1,,1,,,kg,',
      '2026-12-10,Full body 1,Pull-ups,2,,1,,,kg,',
      '2026-12-10,Full body 1,Cable fly,1,20,12,,,kg,felt good',
    ].join('\n');
    const plan = planGymDayImport(csv);

    expect(plan.workouts).toHaveLength(1);
    expect(plan.workouts[0].sets.map((s) => s.importKey)).toEqual([
      '2026-12-10 12:00:00|Full body 1|Pull-ups|1',
      '2026-12-10 12:00:00|Full body 1|Pull-ups|2',
      '2026-12-10 12:00:00|Full body 1|Cable fly|1',
    ]);
    expect(plan.report).toMatchObject({ dataRows: 3, imported: 3, distinctDates: 1, distinctExercises: 2 });
    expect(plan.report.skipped).toEqual([]);
    expect(plan.report.duplicates).toEqual([]);
  });

  it('reports every skipped row with its line number and reason (no silent drops)', () => {
    const csv = [
      HEADER,
      'not-a-date,Full body 1,Pull-ups,1,,1,,,kg,',
      '2026-12-10,,Pull-ups,1,,1,,,kg,',
      '2026-12-10,Full body 1,,1,,1,,,kg,',
      '2026-12-10,Full body 1,Pull-ups,x,,1,,,kg,',
      '2026-12-10,Full body 1,Pull-ups,1,abc,1,,,kg,',
      '2026-12-10,Full body 1,Pull-ups,1,10,1.5,,,kg,',
      '2026-12-10,Full body 1,Pull-ups,1,10,1,,,stone,',
      '2026-12-10,Full body 1,Pull-ups,1,10,1,,,kg,',
    ].join('\n');
    const plan = planGymDayImport(csv);

    expect(plan.report.imported).toBe(1);
    expect(plan.report.skipped.map((s) => s.line)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(plan.report.skipped[0].reason).toContain('invalid date');
    expect(plan.report.skipped[1].reason).toContain('missing workout name');
    expect(plan.report.skipped[2].reason).toContain('missing exercise name');
    expect(plan.report.skipped[3].reason).toContain('invalid set number');
    expect(plan.report.skipped[4].reason).toContain('invalid weight');
    expect(plan.report.skipped[5].reason).toContain('invalid reps');
    expect(plan.report.skipped[6].reason).toContain('unsupported measurement unit');
    expect(plan.report.dataRows).toBe(plan.report.imported + plan.report.skipped.length + plan.report.duplicates.length);
  });

  it('flags duplicate rows inside the file as duplicates, not imports', () => {
    const csv = [
      HEADER,
      '2026-12-10,Full body 1,Pull-ups,1,10,5,,,kg,',
      '2026-12-10,Full body 1,Pull-ups,1,10,5,,,kg,',
    ].join('\n');
    const plan = planGymDayImport(csv);
    expect(plan.report.imported).toBe(1);
    expect(plan.report.duplicates).toHaveLength(1);
    expect(plan.report.duplicates[0].line).toBe(3);
  });

  it('re-importing the same file creates zero new rows when keys already exist', () => {
    const csv = [
      HEADER,
      '2026-12-10,Full body 1,Pull-ups,1,10,5,,,kg,',
      '2026-12-10,Full body 1,Pull-ups,2,10,5,,,kg,',
    ].join('\n');
    const first = planGymDayImport(csv);
    const storedKeys = new Set(first.workouts.flatMap((w) => w.sets.map((s) => s.importKey)));

    const second = planGymDayImport(csv, storedKeys);
    expect(second.workouts).toEqual([]);
    expect(second.report.imported).toBe(0);
    expect(second.report.duplicates).toHaveLength(2);
  });

  it('keeps two sessions with the same name on the same day as separate workouts', () => {
    const csv = [
      HEADER,
      '2026-12-10 08:00:00,Full body 1,Pull-ups,1,10,5,,,kg,',
      '2026-12-10 18:00:00,Full body 1,Pull-ups,1,12,5,,,kg,',
    ].join('\n');
    const plan = planGymDayImport(csv);
    expect(plan.workouts).toHaveLength(2);
    expect(plan.report.duplicates).toEqual([]);
    expect(plan.report.imported).toBe(2);
  });

  it('reports out-of-range values per row during planning, so the import never stops part-way', () => {
    const csv = [
      HEADER,
      '2026-12-10,Full body 1,Pull-ups,1,-5,5,,,kg,',
      '2026-12-10,Full body 1,Pull-ups,2,10,5,,,kg,',
    ].join('\n');
    const plan = planGymDayImport(csv);
    expect(plan.report.imported).toBe(1);
    expect(plan.report.skipped).toHaveLength(1);
    expect(plan.report.skipped[0]).toMatchObject({ line: 2, code: 'invalid_value' });
  });

  it('imports km rows as distance in metres', () => {
    const csv = [HEADER, '2026-12-10,Running,Run,1,2.5,,,,km,'].join('\n');
    const plan = planGymDayImport(csv);
    expect(plan.report.skipped).toEqual([]);
    expect(plan.workouts[0].sets[0]).toMatchObject({ weightKg: null, distanceM: 2500 });
  });

  it('converts pounds to kilograms and counts conversions', () => {
    const csv = [HEADER, '2026-12-10,Full body 1,Pull-ups,1,100,5,,,lb,'].join('\n');
    const plan = planGymDayImport(csv);
    expect(plan.workouts[0].sets[0].weightKg).toBeCloseTo(45.359, 2);
    expect(plan.report.lbConverted).toBe(1);
  });

  it('fails loudly when required columns are missing', () => {
    expect(() => planGymDayImport('Date,Exercise\n2026-12-10,Pull-ups')).toThrow(/missing_columns/);
  });

  it('accepts Italian Android exports: semicolon delimiter, decimal comma, DD/MM/YYYY dates', () => {
    const csv = [
      HEADER.replace(/,/g, ';'),
      '10/12/2026;Full body 1;Cable fly;1;12,5;12;;;kg;',
      '10.12.2026;Full body 1;Cable fly;2;12,5;11;;;kg;',
      '2026-12-10;Full body 1;Cable fly;3;12,5;10;;;kg;',
    ].join('\n');
    const plan = planGymDayImport(csv);

    expect(plan.report.skipped).toEqual([]);
    expect(plan.workouts).toHaveLength(1); // same calendar day, same workout
    expect(plan.workouts[0].sets.map((s) => s.weightKg)).toEqual([12.5, 12.5, 12.5]);
    expect(plan.report.imported).toBe(3);
  });

  it('round-trips through the export format', () => {
    const csv = [HEADER, '2026-12-10,"Full body, 1",Pull-ups,1,10,5,,,kg,"tight, slow"'].join('\n');
    const plan = planGymDayImport(csv);
    const workout = plan.workouts[0];
    const exported = toGymDayCsv(
      workout.sets.map((s) => ({
        date: workout.startedAt,
        workoutName: workout.name,
        exerciseName: s.exerciseName,
        setNumber: s.setNumber,
        weightKg: s.weightKg,
        reps: s.reps,
        distanceM: s.distanceM,
        durationSec: s.durationSec,
        notes: s.notes,
      })),
    );
    const again = planGymDayImport(exported);
    expect(again.workouts[0].name).toBe('Full body, 1');
    expect(again.workouts[0].sets[0].notes).toBe('tight, slow');
    expect(again.workouts[0].sets[0].weightKg).toBe(10);
  });
});
