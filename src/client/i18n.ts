// Client-side i18n. Three locales ship: English (default), Italian and Spanish.
// Adding a language = adding a catalog with the same keys; TypeScript flags any missing key.

import { es } from './catalog-es';
import { resolveLocale } from '../lib/locale';

export const LOCALES = ['en', 'it', 'es'] as const;
export type Locale = (typeof LOCALES)[number];

const en = {
  'app.name': 'Gym',
  'nav.today': 'Today',
  'nav.routines': 'Routines',
  'nav.history': 'History',
  'nav.data': 'Data',
  'sync.ready': 'Ready',
  'sync.offline': 'Offline — changes are saved on this device',
  'sync.pending': 'Pending changes ({count})',
  'sync.syncing': 'Syncing…',
  'sync.synced': 'Synced',
  'sync.error': 'Sync error — tap to retry',
  'sync.signedOut': 'Session expired — tap to sign in',
  'today.inProgress': 'In progress',
  'today.resume': 'Resume workout →',
  'today.routines': 'Routines',
  'today.noRoutines': 'No routines yet. Create one in Routines, or start a free workout.',
  'today.noExercises': 'No exercises yet',
  'home.summary': '{exercises} exercises · {sets} sets',
  'today.start': 'Start workout',
  'today.freeWorkout': 'Free workout',
  'today.finishFirst': 'Finish the active workout first.',
  'workout.notFound': 'Workout not found on this device.',
  'workout.time': 'Workout time',
  'workout.pause': 'Pause',
  'workout.resume': 'Resume',
  'workout.finish': 'Finish',
  'workout.rest': 'Rest',
  'workout.startRest': 'Start rest',
  'workout.reset': 'Reset',
  'workout.restSeconds': 'Rest seconds',
  'workout.bodyWeight': 'Body weight (kg, optional)',
  'workout.notes': 'Notes',
  'workout.notesPlaceholder': 'Workout notes',
  'workout.addExercise': 'Add exercise',
  'workout.add': 'Add',
  'workout.addSet': '+ Add set',
  'workout.emptyHint': 'Add an exercise below to start logging sets.',
  'workout.delete': 'Delete workout',
  'workout.setHeaderNumber': '#',
  'workout.setHeaderKg': 'kg',
  'workout.setHeaderReps': 'reps',
  'workout.setHeaderBand': 'band',
  'workout.setHeaderDone': 'done',
  'workout.bandPlaceholder': 'band',
  'workout.plus30': '+30 s',
  'alert.restFinished': 'Rest finished',
  'alert.restBody': 'Start your next set.',
  'error.couldNotSave': 'Could not save this change.',
  'error.couldNotStart': 'Could not start this workout. Your data is safe; try again.',
  'error.invalidValue': 'That value is not allowed here.',
  'error.generic': 'Something went wrong',
  'date.locale': 'en-GB',
  'routines.new': 'New routine',
  'routines.edit': 'Edit',
  'routines.duplicate': 'Duplicate',
  'routines.delete': 'Delete',
  'routines.name': 'Routine name',
  'routines.exerciseName': 'Exercise name',
  'routines.sets': 'Sets',
  'routines.reps': 'Reps (e.g. 8-12)',
  'routines.moveUp': 'Move up',
  'routines.moveDown': 'Move down',
  'routines.removeExercise': 'Remove exercise',
  'routines.nameRequired': 'The routine needs a name.',
  'routines.addExercise': 'Add exercise',
  'routines.save': 'Save routine',
  'routines.back': 'Back to routines',
  'history.chartLabel': 'Progression chart',
  'history.exercise': 'Exercise',
  'history.bestSet': 'Best set',
  'history.reps': 'reps',
  'history.noData': 'No history for this exercise yet.',
  'history.noChange': 'Not enough sessions to compare.',
  'history.change': 'Change since previous session',
  'history.sessions': 'Sessions',
  'history.date': 'Date',
  'history.top': 'Top set',
  'history.band': 'Band',
  'history.sets': 'Sets',
  'history.workouts': 'Workouts',
  'history.empty': 'No finished workouts yet.',
  'routines.duplicateExercise': 'Duplicate',
  'workout.bodyWeightPlaceholder': '82.5',
  'history.deleteAll': 'Delete all history',
  'history.deleteAllConfirm': 'Delete all {count} finished workouts? This removes them from every device after sync.',
  'history.deleteAllConfirmButton': 'Yes, delete everything',
  'history.cancel': 'Cancel',
  'data.chooseFile': 'Choose a file',
  'data.backupDetected': 'This is a gymapp backup. Restoring it replaces the matching records on this device.',
  'data.restore': 'Restore backup',
  'data.line': 'Line',
  'data.rows': 'Rows in file',
  'data.imported': 'Will import',
  'data.duplicates': 'Already stored (duplicates)',
  'data.skipped': 'Skipped with a reason',
  'data.summary': '{dates} distinct dates · {exercises} exercises',
  'data.skippedList': 'Skipped rows',
  'data.duplicatesList': 'Duplicate rows',
  'data.importButton': 'Import {count} sets',
  'data.importDone': 'Imported {workouts} workouts and {sets} sets.',
  'data.restoreDone': 'Restored {count} records.',
  'data.import': 'Import Gym Day',
  'data.importHint': 'Accepts the Gym Day CSV export, the Gym Day backup .zip, or a gymapp JSON backup. Importing twice adds nothing new.',
  'data.export': 'Export',
  'data.exportBackup': 'Download JSON backup',
  'data.exportCsv': 'Download history as CSV',
  'data.language': 'Language',
  'data.signOut': 'Sign out',
  'importError.empty': 'The file is empty.',
  'importError.missing_columns': 'Missing required column(s): {detail}',
  'importError.not_array': 'This is not a list of Gym Day sessions.',
  'importError.not_backup': 'This is not a gymapp backup file.',
  'importError.no_session_file': 'The zip has no WorkoutSession.json (is this a Gym Day backup?).',
  'unit.kg': 'kg',
  'data.restoreResult': 'Restored {applied}. Already here: {duplicates}. Kept {keptNewer} newer local. Invalid: {invalid}.',
  'skip.invalid_value': 'invalid value: {detail}',
  'skip.invalid_date': 'invalid date "{detail}" (expected YYYY-MM-DD or DD/MM/YYYY)',
  'skip.missing_workout': 'missing workout name',
  'skip.missing_exercise': 'missing exercise name',
  'skip.invalid_set': 'invalid set number "{detail}"',
  'skip.invalid_weight': 'invalid weight "{detail}"',
  'skip.invalid_reps': 'invalid reps "{detail}"',
  'skip.invalid_distance': 'invalid distance "{detail}"',
  'skip.invalid_duration': 'invalid duration "{detail}"',
  'skip.unsupported_unit': 'unsupported measurement unit "{detail}" (kg, lb or km only)',
  'skip.missing_start': 'session has no start date',
  'skip.no_exercise': 'set has no exercise',
  'skip.no_sets': 'session has no sets',
  'dup.file': 'duplicate of an earlier line in this file',
  'dup.stored': 'already imported',
  'sync.rejected': '{count} record(s) rejected by the server',
  'workout.restSecondsAria': 'Rest duration in seconds',
  'workout.defaultName': 'Workout',
  'lang.en': 'English',
  'lang.it': 'Italian',
  'lang.es': 'Spanish',
  'import.warmUp': 'warm-up',
  'import.dropSet': 'drop set',
  'routines.copy': '{name} (copy)',
  'login.password': 'Password',
  'login.submit': 'Sign in',
  'login.wrong': 'Wrong password.',
  'login.throttled': 'Too many attempts. Try again later.',
  'page.today': 'Today',
  'page.workout': 'Workout',
  'page.routines': 'Routines',
  'page.history': 'History',
  'page.data': 'Data',
  'page.signin': 'Sign in',
  'aria.set': '{exercise}, set {n}',
  'aria.weight': 'weight kg',
  'aria.reps': 'reps',
  'aria.band': 'assistance band',
  'aria.done': 'complete',
  'aria.delete': 'delete',
} as const;

export type MessageKey = keyof typeof en;

type Catalog = Record<MessageKey, string>;

const it: Catalog = {
  'app.name': 'Gym',
  'nav.today': 'Oggi',
  'nav.routines': 'Schede',
  'nav.history': 'Storico',
  'nav.data': 'Dati',
  'sync.ready': 'Pronto',
  'sync.offline': 'Offline — le modifiche restano salvate su questo dispositivo',
  'sync.pending': 'Modifiche in attesa ({count})',
  'sync.syncing': 'Sincronizzazione…',
  'sync.synced': 'Sincronizzato',
  'sync.error': 'Errore di sincronizzazione — tocca per riprovare',
  'sync.signedOut': 'Sessione scaduta — tocca per accedere',
  'today.inProgress': 'In corso',
  'today.resume': 'Riprendi allenamento →',
  'today.routines': 'Schede',
  'today.noRoutines': 'Nessuna scheda. Creala in Schede oppure inizia un allenamento libero.',
  'today.noExercises': 'Nessun esercizio',
  'home.summary': '{exercises} esercizi · {sets} serie',
  'today.start': 'Inizia allenamento',
  'today.freeWorkout': 'Allenamento libero',
  'today.finishFirst': 'Termina prima l’allenamento in corso.',
  'workout.notFound': 'Allenamento non trovato su questo dispositivo.',
  'workout.time': 'Tempo allenamento',
  'workout.pause': 'Pausa',
  'workout.resume': 'Riprendi',
  'workout.finish': 'Termina',
  'workout.rest': 'Recupero',
  'workout.startRest': 'Avvia recupero',
  'workout.reset': 'Azzera',
  'workout.restSeconds': 'Secondi di recupero',
  'workout.bodyWeight': 'Peso corporeo (kg, facoltativo)',
  'workout.notes': 'Note',
  'workout.notesPlaceholder': 'Note dell’allenamento',
  'workout.addExercise': 'Aggiungi esercizio',
  'workout.add': 'Aggiungi',
  'workout.addSet': '+ Aggiungi serie',
  'workout.emptyHint': 'Aggiungi un esercizio qui sotto per registrare le serie.',
  'workout.delete': 'Elimina allenamento',
  'workout.setHeaderNumber': '#',
  'workout.setHeaderKg': 'kg',
  'workout.setHeaderReps': 'rip',
  'workout.setHeaderBand': 'elastico',
  'workout.setHeaderDone': 'fatto',
  'workout.bandPlaceholder': 'elastico',
  'workout.plus30': '+30 s',
  'alert.restFinished': 'Recupero terminato',
  'alert.restBody': 'Inizia la serie successiva.',
  'error.couldNotSave': 'Impossibile salvare questa modifica.',
  'error.couldNotStart': 'Impossibile avviare questo allenamento. I dati sono al sicuro; riprova.',
  'error.invalidValue': 'Questo valore non è consentito qui.',
  'error.generic': 'Qualcosa è andato storto',
  'date.locale': 'it-IT',
  'routines.new': 'Nuova scheda',
  'routines.edit': 'Modifica',
  'routines.duplicate': 'Duplica',
  'routines.delete': 'Elimina',
  'routines.name': 'Nome scheda',
  'routines.exerciseName': 'Nome esercizio',
  'routines.sets': 'Serie',
  'routines.reps': 'Ripetizioni (es. 8-12)',
  'routines.moveUp': 'Sposta su',
  'routines.moveDown': 'Sposta giù',
  'routines.removeExercise': 'Rimuovi esercizio',
  'routines.nameRequired': 'La scheda deve avere un nome.',
  'routines.addExercise': 'Aggiungi esercizio',
  'routines.save': 'Salva scheda',
  'routines.back': 'Torna alle schede',
  'history.chartLabel': 'Grafico di progressione',
  'history.exercise': 'Esercizio',
  'history.bestSet': 'Serie migliore',
  'history.reps': 'rip',
  'history.noData': 'Nessuno storico per questo esercizio.',
  'history.noChange': 'Sessioni insufficienti per il confronto.',
  'history.change': 'Variazione rispetto alla sessione precedente',
  'history.sessions': 'Sessioni',
  'history.date': 'Data',
  'history.top': 'Serie top',
  'history.band': 'Elastico',
  'history.sets': 'Serie',
  'history.workouts': 'Allenamenti',
  'history.empty': 'Nessun allenamento concluso.',
  'routines.duplicateExercise': 'Duplica',
  'workout.bodyWeightPlaceholder': '82,5',
  'history.deleteAll': 'Elimina tutto lo storico',
  'history.deleteAllConfirm': 'Eliminare tutti i {count} allenamenti conclusi? Verranno rimossi da ogni dispositivo dopo la sincronizzazione.',
  'history.deleteAllConfirmButton': 'Sì, elimina tutto',
  'history.cancel': 'Annulla',
  'data.chooseFile': 'Scegli un file',
  'data.backupDetected': 'È un backup di gymapp. Ripristinarlo sostituisce i record corrispondenti su questo dispositivo.',
  'data.restore': 'Ripristina backup',
  'data.line': 'Riga',
  'data.rows': 'Righe nel file',
  'data.imported': 'Da importare',
  'data.duplicates': 'Già presenti (duplicati)',
  'data.skipped': 'Saltate con motivo',
  'data.summary': '{dates} date distinte · {exercises} esercizi',
  'data.skippedList': 'Righe saltate',
  'data.duplicatesList': 'Righe duplicate',
  'data.importButton': 'Importa {count} serie',
  'data.importDone': 'Importati {workouts} allenamenti e {sets} serie.',
  'data.restoreDone': 'Ripristinati {count} record.',
  'data.import': 'Importa Gym Day',
  'data.importHint': 'Accetta l’export CSV di Gym Day, il backup .zip di Gym Day o un backup JSON di gymapp. Importare due volte non aggiunge nulla di nuovo.',
  'data.export': 'Esporta',
  'data.exportBackup': 'Scarica backup JSON',
  'data.exportCsv': 'Scarica storico in CSV',
  'data.language': 'Lingua',
  'data.signOut': 'Esci',
  'importError.empty': 'Il file è vuoto.',
  'importError.missing_columns': 'Colonne obbligatorie mancanti: {detail}',
  'importError.not_array': 'Non è un elenco di sessioni Gym Day.',
  'importError.not_backup': 'Non è un file di backup di gymapp.',
  'importError.no_session_file': 'Lo zip non contiene WorkoutSession.json (è un backup di Gym Day?).',
  'unit.kg': 'kg',
  'data.restoreResult': 'Ripristinati {applied}. Già presenti: {duplicates}. Mantenuti {keptNewer} più recenti in locale. Non validi: {invalid}.',
  'skip.invalid_value': 'valore non valido: {detail}',
  'skip.invalid_date': 'data non valida "{detail}" (atteso AAAA-MM-GG o GG/MM/AAAA)',
  'skip.missing_workout': 'nome allenamento mancante',
  'skip.missing_exercise': 'nome esercizio mancante',
  'skip.invalid_set': 'numero di serie non valido "{detail}"',
  'skip.invalid_weight': 'peso non valido "{detail}"',
  'skip.invalid_reps': 'ripetizioni non valide "{detail}"',
  'skip.invalid_distance': 'distanza non valida "{detail}"',
  'skip.invalid_duration': 'durata non valida "{detail}"',
  'skip.unsupported_unit': 'unità di misura non supportata "{detail}" (solo kg, lb o km)',
  'skip.missing_start': 'sessione senza data di inizio',
  'skip.no_exercise': 'serie senza esercizio',
  'skip.no_sets': 'sessione senza serie',
  'dup.file': 'duplicato di una riga precedente di questo file',
  'dup.stored': 'già importato',
  'sync.rejected': '{count} record rifiutati dal server',
  'workout.restSecondsAria': 'Secondi di recupero',
  'workout.defaultName': 'Allenamento',
  'lang.en': 'Inglese',
  'lang.it': 'Italiano',
  'lang.es': 'Español',
  'import.warmUp': 'riscaldamento',
  'import.dropSet': 'drop set',
  'routines.copy': '{name} (copia)',
  'login.password': 'Password',
  'login.submit': 'Accedi',
  'login.wrong': 'Password errata.',
  'login.throttled': 'Troppi tentativi. Riprova più tardi.',
  'page.today': 'Oggi',
  'page.workout': 'Allenamento',
  'page.routines': 'Schede',
  'page.history': 'Storico',
  'page.data': 'Dati',
  'page.signin': 'Accedi',
  'aria.set': '{exercise}, serie {n}',
  'aria.weight': 'peso kg',
  'aria.reps': 'ripetizioni',
  'aria.band': 'elastico',
  'aria.done': 'completata',
  'aria.delete': 'elimina',
};

export const catalogs: Record<Locale, Catalog> = { en: en as Catalog, it, es };

const STORAGE_KEY = 'gymapp.locale';

export function detectLocale(): Locale {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    // localStorage unavailable: the browser language decides.
  }
  const browser = typeof navigator === 'undefined' ? 'en' : navigator.language;
  return resolveLocale(saved, browser, LOCALES, 'en');
}

let current: Locale = typeof localStorage === 'undefined' ? 'en' : detectLocale();

export function getLocale(): Locale {
  return current;
}

export function setLocale(locale: Locale): void {
  current = locale;
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Not persisted: the choice lasts for this page only.
  }
  document.documentElement.lang = locale;
  translateDom();
}

// Translates a key, replacing {placeholders} with values.
export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
  let text: string = catalogs[current][key] ?? en[key];
  // split/join replaces every occurrence and never treats '$' in a value as a replacement pattern.
  for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return text;
}

// Translates every element carrying data-i18n="key" (text) or data-i18n-attr="attr:key" (attribute).
export function translateDom(root: ParentNode = document): void {
  const titleKey = document.body?.dataset.titleKey as MessageKey | undefined;
  if (titleKey) document.title = `${t(titleKey)} · ${t('app.name')}`;
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n as MessageKey);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((el) => {
    for (const pair of (el.dataset.i18nAttr ?? '').split(';')) {
      const [attr, key] = pair.split(':');
      if (attr && key) el.setAttribute(attr, t(key as MessageKey));
    }
  });
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(catalogs[current]['date.locale'], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
