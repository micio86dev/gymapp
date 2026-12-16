import { getApp } from '../app';
import { h, byId, toast } from '../dom';
import { t } from '../i18n';
import { exerciseThumb } from '../exercise-thumb';
import { resolveTypedName } from '../../lib/exercise-names';
import { isAlreadyIn } from '../../lib/exercise-availability';
import { duplicateItem, moveItem, parseBand, parseRestSeconds, parseSuggestedWeight, parseTargetSets } from '../../lib/routine-drafts';
import { EXERCISE_KINDS, parseKind, resolveKind } from '../../lib/exercise-kind';
import { openExerciseSheet, type SheetPick } from '../exercise-sheet';
import { openExerciseDetail } from '../exercise-detail-sheet';
import { ValidationError } from '../idb';
import {
  deleteRoutine,
  duplicateRoutine,
  loadExerciseNames,
  loadRoutines,
  restoreRoutine,
  saveRoutine,
  type ExerciseDraft,
  type RoutineRow,
} from '../store';

// Routine list and editor. ?id=<uuid> edits a routine, ?new=1 creates one.
export async function mountRoutines(): Promise<void> {
  const { db, engine } = await getApp();
  const root = byId('routines');
  // The last routine deleted on this page, for the undo bar.
  let deletedId: string | null = null;
  let deletedName: string | null = null;
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  const isNew = params.get('new') === '1';

  if (id || isNew) {
    const routine = id ? (await loadRoutines(db)).find((r) => r.id === id) : undefined;
    if (id && !routine) {
      root.replaceChildren(h('p', { class: 'muted' }, t('workout.notFound')));
      return;
    }
    renderEditor(routine);
  } else {
    await renderList();
    engine.subscribe((s) => {
      if (s.state === 'synced') void renderList();
    });
  }

  async function renderList(): Promise<void> {
    const routines = await loadRoutines(db);
    root.replaceChildren(
      h(
        'a',
        { class: 'btn block', href: '/routines?new=1' },
        t('routines.new'),
      ),
      ...(deletedId ? [undoBar()] : []),
      ...routines.map((r) =>
        h(
          'section',
          { class: 'card' },
          h('strong', {}, r.name),
          h('span', { class: 'muted' }, r.exercises.map((e) => e.name).join(t('common.separator')) || t('today.noExercises')),
          h(
            'div',
            { class: 'row wrap' },
            h('a', { class: 'btn secondary', href: `/routines?id=${encodeURIComponent(r.id)}` }, t('routines.edit')),
            h('button', { class: 'btn secondary', type: 'button', onclick: () => copy(r) }, t('routines.duplicate')),
            h('button', { class: 'btn danger', type: 'button', onclick: () => remove(r) }, t('routines.delete')),
          ),
        ),
      ),
    );
    if (routines.length === 0) root.append(h('p', { class: 'muted' }, t('today.noRoutines')));
  }

  async function copy(r: RoutineRow): Promise<void> {
    try {
      await duplicateRoutine(db, r);
    } catch {
      toast(t('error.couldNotSave'));
      return;
    }
    void engine.sync();
    await renderList();
  }

  // Deleting asks first. The routine stays restorable from the bar that appears after the delete.
  async function remove(r: RoutineRow): Promise<void> {
    if (!window.confirm(t('routines.deleteConfirm', { name: r.name }))) return;
    try {
      await deleteRoutine(db, r.id);
    } catch {
      toast(t('error.couldNotSave'));
      return;
    }
    deletedId = r.id;
    deletedName = r.name;
    void engine.sync();
    await renderList();
  }

  async function undoRemove(): Promise<void> {
    const id = deletedId;
    if (!id) return;
    try {
      await restoreRoutine(db, id);
    } catch {
      toast(t('error.couldNotSave'));
      return;
    }
    deletedId = null;
    void engine.sync();
    await renderList();
  }

  function undoBar(): HTMLElement {
    return h(
      'section',
      { class: 'card row between' },
      h('span', {}, `${t('routines.deleted')} ${deletedName ?? ''}`.trim()),
      h('button', { class: 'btn secondary', type: 'button', onclick: () => void undoRemove() }, t('routines.undo')),
    );
  }

  function renderEditor(routine: RoutineRow | undefined): void {
    const drafts: ExerciseDraft[] = routine
      ? routine.exercises.map((e) => ({ id: e.id, name: e.name, targetSets: e.targetSets, targetReps: e.targetReps, notes: e.notes, restSeconds: e.restSeconds, suggestedWeightKg: e.suggestedWeightKg, band: e.band, kind: e.kind }))
      : [];
    const nameInput = h('input', { type: 'text', value: routine?.name ?? '', 'aria-label': t('routines.name') }) as HTMLInputElement;
    const list = h('div', { class: 'stack' });
    function kindSelect(d: ExerciseDraft): HTMLSelectElement {
      const select = h(
        'select',
        { 'aria-label': `${d.name}${t('common.separator')}${t('exercise.kind')}` },
        EXERCISE_KINDS.map((kind) => h('option', { value: kind }, t(`exercise.kind.${kind}`))),
      ) as HTMLSelectElement;
      select.value = resolveKind(d.kind, d.name, d.targetReps);
      select.addEventListener('change', () => {
        d.kind = parseKind(select.value);
        paint();
      });
      return select;
    }

    function paint(): void {
      list.replaceChildren(
        ...drafts.map((d, i) =>
          h(
            'div',
            { class: 'card editor-row' },
            h('div', { class: 'row' }, exerciseThumb(d.name, 64), h('strong', {}, d.name)),
            h(
              'div',
              { class: 'row wrap' },
              h('label', { class: 'field' }, t('routines.sets'), h('input', {
                type: 'number',
                inputmode: 'numeric',
                min: 1,
                max: 50,
                value: d.targetSets ?? '',
                onchange: (e: Event) => {
                  d.targetSets = parseTargetSets((e.target as HTMLInputElement).value);
                },
              })),
              h('label', { class: 'field' }, t('exercise.kind'), kindSelect(d)),
              h('label', { class: 'field' }, t(resolveKind(d.kind, d.name, d.targetReps) === 'time' ? 'routines.time' : 'routines.reps'), h('input', {
                type: 'text',
                value: d.targetReps ?? '',
                maxlength: 20,
                onchange: (e: Event) => {
                  d.targetReps = (e.target as HTMLInputElement).value.trim() || null;
                },
              })),
            ),
            h(
              'div',
              { class: 'row wrap' },
              h('label', { class: 'field' }, t('routines.rest'), h('input', {
                type: 'number',
                inputmode: 'numeric',
                value: d.restSeconds ?? '',
                'aria-label': `${d.name}${t('common.separator')}${t('routines.rest')}`,
                onchange: (e: Event) => {
                  d.restSeconds = parseRestSeconds((e.target as HTMLInputElement).value);
                },
              })),
              h('label', { class: 'field' }, t('routines.suggestedWeight'), h('input', {
                type: 'text',
                inputmode: 'decimal',
                value: d.suggestedWeightKg ?? '',
                'aria-label': `${d.name}${t('common.separator')}${t('routines.suggestedWeight')}`,
                onchange: (e: Event) => {
                  d.suggestedWeightKg = parseSuggestedWeight((e.target as HTMLInputElement).value);
                },
              })),
              h('label', { class: 'field' }, t('routines.band'), h('input', {
                type: 'text',
                value: d.band ?? '',
                maxlength: 60,
                'aria-label': `${d.name}${t('common.separator')}${t('routines.band')}`,
                onchange: (e: Event) => {
                  d.band = parseBand((e.target as HTMLInputElement).value);
                },
              })),
              h('label', { class: 'field' }, t('routines.notes'), h('input', {
                type: 'text',
                value: d.notes ?? '',
                maxlength: 500,
                'aria-label': `${d.name}${t('common.separator')}${t('routines.notes')}`,
                onchange: (e: Event) => {
                  d.notes = (e.target as HTMLInputElement).value.trim() || null;
                },
              })),
            ),
            h(
              'div',
              { class: 'row wrap' },
              h('button', { class: 'btn secondary', type: 'button', disabled: i === 0, onclick: () => move(i, -1), 'aria-label': t('routines.moveUp') }, t('glyph.up')),
              h('button', { class: 'btn secondary', type: 'button', disabled: i === drafts.length - 1, onclick: () => move(i, 1), 'aria-label': t('routines.moveDown') }, t('glyph.down')),
              h('button', { class: 'btn secondary', type: 'button', onclick: () => duplicate(i), 'aria-label': t('routines.duplicateExercise') }, t('routines.duplicateExercise')),
              h('button', { class: 'btn secondary', type: 'button', onclick: () => void openExerciseDetail(db, engine, d.name) }, t('detail.open')),
              h('button', { class: 'btn secondary', type: 'button', onclick: () => void replaceAt(i) }, t('exercise.replace')),
              h('button', { class: 'btn danger', type: 'button', onclick: () => { drafts.splice(i, 1); paint(); }, 'aria-label': t('routines.removeExercise') }, t('glyph.remove')),
            ),
          ),
        ),
      );
      if (drafts.length === 0) list.append(h('p', { class: 'muted' }, t('today.noExercises')));
    }

    // The copy has no id (see duplicateItem), so saving creates a separate exercise.
    function duplicate(i: number): void {
      replaceDrafts(duplicateItem(drafts, i));
    }

    function move(i: number, delta: number): void {
      replaceDrafts(moveItem(drafts, i, delta));
    }

    function replaceDrafts(next: ExerciseDraft[]): void {
      drafts.splice(0, drafts.length, ...next);
      paint();
    }

    // The same modal as the workout: a group, then a card. Replacing keeps the row's sets, reps, rest and notes.
    async function replaceAt(i: number): Promise<void> {
      const knownNames = await loadExerciseNames(db);
      openExerciseSheet({
        mode: 'replace',
        knownNames,
        // The row being replaced is not a duplicate of itself: the other rows are the ones to avoid.
        usedNames: drafts.filter((_, k) => k !== i).map((d) => d.name),
        onPick: ({ name }: SheetPick) => {
          const row = drafts[i];
          if (!row) return;
          const { name: resolved, near } = resolveTypedName(name, knownNames);
          if (isAlreadyIn(resolved, drafts.filter((_, k) => k !== i).map((d) => d.name))) {
            toast(t('exercise.alreadyAdded', { name: resolved }));
            return;
          }
          if (near) toast(t('workout.useExisting', { name: near }));
          row.name = resolved;
          row.kind = null;
          paint();
        },
      });
    }

    async function addFromSheet(): Promise<void> {
      const knownNames = await loadExerciseNames(db);
      openExerciseSheet({
        mode: 'add',
        knownNames,
        usedNames: drafts.map((d) => d.name),
        onPick: ({ name, sets, reps, rest }: SheetPick) => {
          // A near duplicate of a name already in use is added under that spelling, and the user is told so.
          const { name: resolved, near } = resolveTypedName(name, knownNames);
          if (isAlreadyIn(resolved, drafts.map((d) => d.name))) {
            toast(t('exercise.alreadyAdded', { name: resolved }));
            return;
          }
          if (near) toast(t('workout.useExisting', { name: near }));
          drafts.push({ name: resolved, targetSets: sets, targetReps: reps, notes: null, restSeconds: rest, suggestedWeightKg: null, band: null });
          paint();
        },
      });
    }

    async function save(): Promise<void> {
      const name = nameInput.value.trim();
      if (!name) {
        toast(t('routines.nameRequired'));
        return;
      }
      try {
        await saveRoutine(db, { id: routine?.id, name, notes: routine?.notes ?? null, exercises: drafts });
      } catch (err) {
        toast(err instanceof ValidationError ? t('error.invalidValue') : t('error.couldNotSave'));
        return;
      }
      void engine.sync();
      window.location.href = '/routines';
    }

    root.replaceChildren(
      h('section', { class: 'card' }, h('label', {}, t('routines.name'), nameInput)),
      list,
      h(
        'section',
        { class: 'card' },
        h('button', { class: 'btn block', type: 'button', onclick: () => void addFromSheet() }, t('routines.addExercise')),
      ),
      h('section', { class: 'card' }, h('button', { class: 'btn block', type: 'button', onclick: save }, t('routines.save'))),
      h('a', { class: 'btn secondary block', href: '/routines' }, t('routines.back')),
    );
    paint();
  }
}
