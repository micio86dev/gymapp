import { h } from './dom';
import { t, type MessageKey } from './i18n';
import { exerciseThumb } from './exercise-thumb';
import { CATALOG_EXERCISE_NAMES } from '../lib/exercise-catalog';
import { exercisesInGroup, MUSCLE_GROUP_ORDER } from '../lib/exercise-groups';
import { pickerSuggestions } from '../lib/exercise-picker';
import type { MuscleGroup } from '../lib/exercise-art';
import { clampRestSeconds, parseNumber, parseSetCount } from '../lib/numbers';

// One full-screen modal for every exercise choice: the routine editor (add, replace) and the workout (add, replace).
// Pick a muscle group, then tap an exercise card. Adding also takes sets, reps and rest; replacing takes only the name.

export interface SheetPick {
  name: string;
  sets: number | null;
  reps: string | null;
  rest: number | null;
}

export interface ExerciseSheetOptions {
  mode: 'add' | 'replace';
  // Names this device already uses (routines and workouts). Loaded by the caller before opening.
  knownNames: readonly string[];
  onPick: (pick: SheetPick) => void;
}

const GROUP_LABEL: Record<MuscleGroup, MessageKey> = {
  chest: 'group.chest',
  back: 'group.back',
  shoulders: 'group.shoulders',
  arms: 'group.arms',
  legs: 'group.legs',
  core: 'group.core',
  general: 'group.general',
};

export function openExerciseSheet(options: ExerciseSheetOptions): void {
  const { mode, knownNames, onPick } = options;
  const isAdd = mode === 'add';
  let group: MuscleGroup | null = null;

  const setsInput = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 50, 'aria-label': t('routines.sets'), placeholder: t('routines.sets') }) as HTMLInputElement;
  const repsInput = h('input', { type: 'text', maxlength: 20, 'aria-label': t('routines.reps'), placeholder: t('routines.reps') }) as HTMLInputElement;
  const restInput = h('input', { type: 'number', inputmode: 'numeric', min: 5, 'aria-label': t('routines.rest'), placeholder: t('routines.rest') }) as HTMLInputElement;
  const fields = h(
    'div',
    { class: 'row wrap sheet-fields' },
    h('label', { class: 'field' }, t('routines.sets'), setsInput),
    h('label', { class: 'field' }, t('routines.reps'), repsInput),
    h('label', { class: 'field' }, t('routines.rest'), restInput),
  );
  fields.hidden = !isAdd;
  const search = h('input', { type: 'text', autocomplete: 'off', placeholder: t('exercise.searchOrType'), 'aria-label': t('exercise.searchOrType') }) as HTMLInputElement;
  const body = h('div', { class: 'sheet-body' });

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  const overlay = h(
    'div',
    { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': t(isAdd ? 'exercise.addTitle' : 'exercise.replaceTitle') },
    h(
      'div',
      { class: 'row between sheet-head' },
      h('strong', {}, t(isAdd ? 'exercise.addTitle' : 'exercise.replaceTitle')),
      h('button', { class: 'btn secondary', type: 'button', onclick: () => close() }, t('exercise.close')),
    ),
    fields,
    search,
    body,
  );

  function close(): void {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  }

  function pick(name: string): void {
    const sets = isAdd ? parseSetCount(setsInput.value) : null;
    const reps = isAdd ? repsInput.value.trim().slice(0, 20) || null : null;
    const typedRest = isAdd ? parseNumber(restInput.value) : null;
    close();
    onPick({ name, sets, reps, rest: typedRest === null ? null : clampRestSeconds(typedRest) });
  }

  function cards(names: readonly string[]): HTMLElement {
    return h(
      'div',
      { class: 'exercise-grid' },
      ...names.map((name) =>
        h('button', { class: 'exercise-card', type: 'button', onclick: () => pick(name) }, exerciseThumb(name, 72), h('span', {}, name)),
      ),
    );
  }

  function groupView(): HTMLElement[] {
    return [
      h('p', { class: 'label' }, t('exercise.pickGroup')),
      h(
        'div',
        { class: 'sheet-groups' },
        ...MUSCLE_GROUP_ORDER.map((g) =>
          h('button', { class: 'btn secondary sheet-group', type: 'button', onclick: () => { group = g; render(); } }, t(GROUP_LABEL[g])),
        ),
      ),
    ];
  }

  function cardView(g: MuscleGroup): HTMLElement[] {
    const names = exercisesInGroup(g, knownNames);
    return [
      h('button', { class: 'btn secondary block', type: 'button', onclick: () => { group = null; render(); } }, t('exercise.changeGroup')),
      h('p', { class: 'label' }, t(GROUP_LABEL[g])),
      names.length > 0 ? cards(names) : h('p', { class: 'muted' }, t('exercise.noneInGroup')),
    ];
  }

  // A typed search looks through every group. The typed text itself can always be used, so names outside the catalog work.
  function searchView(query: string): HTMLElement[] {
    const matches = pickerSuggestions(query, knownNames, CATALOG_EXERCISE_NAMES, 60);
    return [
      matches.length > 0 ? cards(matches) : h('p', { class: 'muted' }, t('exercise.noneInGroup')),
      h('button', { class: 'btn block', type: 'button', onclick: () => pick(query) }, t('exercise.useTyped', { name: query })),
    ];
  }

  function render(): void {
    const query = search.value.trim();
    if (query !== '') body.replaceChildren(...searchView(query));
    else if (group === null) body.replaceChildren(...groupView());
    else body.replaceChildren(...cardView(group));
  }

  search.addEventListener('input', () => render());
  // Enter picks the first match, or the typed text when nothing matches.
  search.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const query = search.value.trim();
    if (query === '') return;
    pick(pickerSuggestions(query, knownNames, CATALOG_EXERCISE_NAMES, 1)[0] ?? query);
  });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  render();
}
