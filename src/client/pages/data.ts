import JSZip from 'jszip';
import { getApp } from '../app';
import { h, byId, toast } from '../dom';
import { t, getLocale, setLocale, LOCALES, type Locale, type MessageKey } from '../i18n';
import { ImportError, planGymDayImport, toExportRows, toGymDayCsv, type ImportPlan, type SkippedRow } from '../../lib/csv';
import { planGymDayBackupImport } from '../../lib/gymday-backup';
import { applyImport, existingSetKeys, exportJson, loadWorkouts, restoreJson } from '../store';
import { backupSchema } from '../../lib/schemas';
import { apiTokensSection } from './tokens';
import type { BackupLabels } from '../../lib/gymday-backup';

// Labels the backup importer stores with each row, in the user's language.
function backupLabels(): BackupLabels {
  return { defaultWorkoutName: t('workout.defaultName'), warmUpNote: t('import.warmUp'), dropSetNote: t('import.dropSet') };
}

// Message for an import failure: typed errors are translated, anything else is generic.
function importMessage(err: unknown): string {
  if (err instanceof ImportError) return t(`importError.${err.code}` as MessageKey, { detail: err.detail });
  return t('error.generic');
}

const MAX_PREVIEW = 50;

// Maps importer reason codes to catalog keys, so reasons are shown in the user's language.
const REASON_KEYS: Record<string, MessageKey> = {
  invalid_date: 'skip.invalid_date',
  missing_workout: 'skip.missing_workout',
  missing_exercise: 'skip.missing_exercise',
  invalid_set: 'skip.invalid_set',
  invalid_weight: 'skip.invalid_weight',
  invalid_reps: 'skip.invalid_reps',
  invalid_distance: 'skip.invalid_distance',
  invalid_duration: 'skip.invalid_duration',
  unsupported_unit: 'skip.unsupported_unit',
  missing_start: 'skip.missing_start',
  no_exercise: 'skip.no_exercise',
  no_sets: 'skip.no_sets',
  invalid_value: 'skip.invalid_value',
  duplicate_file: 'dup.file',
  duplicate_stored: 'dup.stored',
};

function describeRow(item: SkippedRow): string {
  const key = item.code ? REASON_KEYS[item.code] : undefined;
  return key ? t(key, { detail: item.detail ?? '' }) : t('error.generic');
}

// Reads the file the user picked and builds the import plan. Accepts:
// - Gym Day CSV export (.csv)
// - Gym Day backup (.zip containing WorkoutSession.json, or the JSON itself)
async function planFromFile(file: File, keys: Set<string>): Promise<ImportPlan | 'gymapp-backup'> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file);
    const entry = zip.file('WorkoutSession.json');
    if (!entry) throw new ImportError('no_session_file');
    const session = JSON.parse(await entry.async('string')) as unknown;
    return planGymDayBackupImport(session, keys, backupLabels());
  }
  const text = await file.text();
  if (name.endsWith('.json')) {
    const parsed = JSON.parse(text) as unknown;
    if (backupSchema.safeParse(parsed).success) return 'gymapp-backup';
    return planGymDayBackupImport(parsed, keys, backupLabels());
  }
  return planGymDayImport(text, keys);
}

export async function mountData(): Promise<void> {
  const { db, engine } = await getApp();
  const root = byId('data');
  let pendingFile: File | null = null;
  let pendingPlan: ImportPlan | null = null;
  let importing = false;

  const preview = h('div', { class: 'stack' });
  const fileInput = h('input', {
    type: 'file',
    accept: '.csv,.zip,.json',
    'aria-label': t('data.chooseFile'),
    onchange: async (e: Event) => {
      pendingFile = (e.target as HTMLInputElement).files?.[0] ?? null;
      pendingPlan = null;
      preview.replaceChildren();
      if (!pendingFile) return;
      try {
        const plan = await planFromFile(pendingFile, await existingSetKeys(db));
        if (plan === 'gymapp-backup') {
          preview.replaceChildren(
            h('p', {}, t('data.backupDetected')),
            h('button', { class: 'btn block', type: 'button', onclick: restore }, t('data.restore')),
          );
          return;
        }
        pendingPlan = plan;
        preview.replaceChildren(...reportView(plan));
      } catch (err) {
        preview.replaceChildren(h('p', { class: 'error' }, importMessage(err)));
      }
    },
  }) as HTMLInputElement;

  function reportView(plan: ImportPlan): HTMLElement[] {
    const r = plan.report;
    const rows = (items: SkippedRow[]) =>
      items.slice(0, MAX_PREVIEW).map((i) => h('li', {}, `${t('data.line')} ${i.line}: ${describeRow(i)}`));
    return [
      h(
        'div',
        { class: 'card' },
        h('p', {}, `${t('data.rows')}: ${r.dataRows}`),
        h('p', {}, `${t('data.imported')}: ${r.imported}`),
        h('p', {}, `${t('data.duplicates')}: ${r.duplicates.length}`),
        h('p', {}, `${t('data.skipped')}: ${r.skipped.length}`),
        h('p', { class: 'muted' }, `${t('data.summary', { dates: r.distinctDates, exercises: r.distinctExercises })}`),
      ),
      ...(r.skipped.length ? [h('h3', {}, t('data.skippedList')), h('ul', { class: 'reasons' }, rows(r.skipped))] : []),
      ...(r.duplicates.length ? [h('h3', {}, t('data.duplicatesList')), h('ul', { class: 'reasons' }, rows(r.duplicates))] : []),
      h(
        'button',
        { class: 'btn block', type: 'button', disabled: r.imported === 0, onclick: importNow },
        t('data.importButton', { count: r.imported }),
      ),
    ];
  }

  async function importNow(): Promise<void> {
    if (!pendingPlan || importing) return;
    // Guard against a second tap while the first apply is still running.
    importing = true;
    const plan = pendingPlan;
    try {
      const result = await applyImport(db, plan);
      toast(t('data.importDone', { workouts: result.workoutsCreated, sets: result.setsAdded }));
      pendingPlan = null;
      preview.replaceChildren();
      fileInput.value = '';
      void engine.sync();
    } finally {
      importing = false;
    }
  }

  async function restore(): Promise<void> {
    if (!pendingFile) return;
    try {
      const result = await restoreJson(db, await pendingFile.text());
      toast(t('data.restoreResult', { ...result }));
      void engine.sync();
    } catch (err) {
      // A bad backup must say so; it is never applied partly silently.
      toast(importMessage(err));
    }
  }

  function download(name: string, text: string, type: string): void {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportBackup(): Promise<void> {
    download(`gymapp-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportJson(db), 'application/json');
  }

  async function exportCsv(): Promise<void> {
    const rows = toExportRows(await loadWorkouts(db));
    download(`gymapp-history-${new Date().toISOString().slice(0, 10)}.csv`, toGymDayCsv(rows), 'text/csv');
  }

  async function signOut(): Promise<void> {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  }

  const languageSelect = h(
    'select',
    {
      'aria-label': t('data.language'),
      onchange: (e: Event) => {
        setLocale((e.target as HTMLSelectElement).value as Locale);
        window.location.reload();
      },
    },
    LOCALES.map((l) => h('option', { value: l, selected: l === getLocale() }, t(`lang.${l}` as MessageKey))),
  ) as HTMLSelectElement;

  root.replaceChildren(
    h('section', { class: 'card' }, h('h3', {}, t('data.import')), h('p', { class: 'muted' }, t('data.importHint')), fileInput, preview),
    h(
      'section',
      { class: 'card' },
      h('h3', {}, t('data.export')),
      h('button', { class: 'btn secondary block', type: 'button', onclick: exportBackup }, t('data.exportBackup')),
      h('button', { class: 'btn secondary block', type: 'button', onclick: exportCsv }, t('data.exportCsv')),
    ),
    h('section', { class: 'card' }, h('label', {}, t('data.language'), languageSelect)),
    apiTokensSection(),
    h('section', { class: 'card' }, h('button', { class: 'btn danger block', type: 'button', onclick: signOut }, t('data.signOut'))),
  );
}
