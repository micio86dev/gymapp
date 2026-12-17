import { describe, expect, it } from 'vitest';
import { syncAccordion, toggleAccordion } from './exercise-accordion';

const set = (completed: boolean) => ({ completed });
const ex = (id: string, ...done: boolean[]) => ({ id, sets: done.map(set) });

describe('exercise accordion', () => {
  it('opens an exercise with pending sets or no sets, and closes a completed one', () => {
    const state = syncAccordion(new Map(), [ex('a', true, false), ex('b'), ex('c', true, true)]);
    expect([state.get('a')?.open, state.get('b')?.open, state.get('c')?.open]).toEqual([true, true, false]);
  });

  it('closes by itself when the last pending set is completed', () => {
    const before = syncAccordion(new Map(), [ex('a', true, false)]);
    expect(syncAccordion(before, [ex('a', true, true)]).get('a')?.open).toBe(false);
  });

  it('keeps a manual choice across re-renders while completion does not change', () => {
    const closed = toggleAccordion(syncAccordion(new Map(), [ex('a', false, false)]), 'a');
    expect(syncAccordion(closed, [ex('a', true, false)]).get('a')?.open).toBe(false);
    const reopened = toggleAccordion(syncAccordion(new Map(), [ex('b', true)]), 'b');
    expect(syncAccordion(reopened, [ex('b', true)]).get('b')?.open).toBe(true);
  });

  it('opens again when a completed exercise gets a pending set (undo or add set)', () => {
    const done = syncAccordion(new Map(), [ex('a', true)]);
    expect(syncAccordion(done, [ex('a', false)]).get('a')?.open).toBe(true);
    expect(syncAccordion(done, [ex('a', true, false)]).get('a')?.open).toBe(true);
  });

  it('drops removed exercises and ignores a toggle for an unknown id', () => {
    const state = syncAccordion(syncAccordion(new Map(), [ex('a', false)]), []);
    expect(state.size).toBe(0);
    expect(toggleAccordion(state, 'a').size).toBe(0);
  });
});
