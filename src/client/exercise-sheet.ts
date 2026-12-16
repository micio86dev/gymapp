import { h, toast } from './dom';
import { t, type MessageKey } from './i18n';
import { exerciseThumb, groupThumb } from './exercise-thumb';
import { exercisesAvailableInGroup, isAlreadyIn } from '../lib/exercise-availability';
import { MUSCLE_GROUP_ORDER } from '../lib/exercise-groups';
import type { MuscleGroup } from '../lib/exercise-art';
import { clampRestSeconds, parseNumber, parseSetCount } from '../lib/numbers';

// One full-screen modal for every exercise choice: the routine editor (add, replace) and the workout (add, replace).
// Pick a muscle group, then tap an exercise card. Exercises already in this routine or workout are not offered.
// Adding also takes sets, reps and rest; replacing takes only the name.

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
  // Exercises already in the routine or workout being edited. They are hidden, and a typed duplicate is refused.
  usedNames: readonly string[];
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
  const { mode, knownNames, usedNames, onPick } = options;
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
    body,
  );

  function close(): void {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  }

  function pick(name: string): void {
    const trimmed = name.trim();
    if (trimmed === '') return;
    if (isAlreadyIn(trimmed, usedNames)) {
      toast(t('exercise.alreadyAdded', { name: trimmed }));
      return;
    }
    const sets = isAdd ? parseSetCount(setsInput.value) : null;
    const reps = isAdd ? repsInput.value.trim().slice(0, 20) || null : null;
    const typedRest = isAdd ? parseNumber(restInput.value) : null;
    close();
    onPick({ name: trimmed, sets, reps, rest: typedRest === null ? null : clampRestSeconds(typedRest) });
  }

  // Compact cards: small avatar and the name beside it, so more fit on screen with little scrolling.
  function cards(names: readonly string[]): HTMLElement {
    return h(
      'div',
      { class: 'exercise-grid' },
      ...names.map((name) =>
        h('button', { class: 'exercise-card', type: 'button', onclick: () => pick(name) }, exerciseThumb(name, 44), h('span', {}, name)),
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
          h('button', { class: 'btn secondary sheet-group', type: 'button', onclick: () => { group = g; render(); } }, groupThumb(g, 72), h('span', {}, t(GROUP_LABEL[g]))),
        ),
      ),
    ];
  }

  function cardView(g: MuscleGroup): HTMLElement[] {
    const names = exercisesAvailableInGroup(g, knownNames, usedNames);
    return [
      h('button', { class: 'btn secondary block', type: 'button', onclick: () => { group = null; render(); } }, t('exercise.changeGroup')),
      h('div', { class: 'row' }, groupThumb(g, 48), h('p', { class: 'label' }, t(GROUP_LABEL[g]))),
      names.length > 0 ? cards(names) : h('p', { class: 'muted' }, t('exercise.noneInGroup')),
      typedRow(),
    ];
  }

  // A name that is not in the list (no search): typed once, then used as is. Duplicates are refused the same way.
  function typedRow(): HTMLElement {
    const typed = h('input', { type: 'text', placeholder: t('exercise.typeName'), 'aria-label': t('exercise.typeName') }) as HTMLInputElement;
    typed.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        pick(typed.value);
      }
    });
    return h(
      'div',
      { class: 'row wrap sheet-typed' },
      typed,
      h('button', { class: 'btn', type: 'button', onclick: () => pick(typed.value) }, t('exercise.addTyped')),
    );
  }

  function render(): void {
    if (group === null) body.replaceChildren(...groupView());
    else body.replaceChildren(...cardView(group));
  }

  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  render();
}
