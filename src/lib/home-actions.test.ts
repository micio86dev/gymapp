import { describe, expect, it } from 'vitest';
import {
  askDelete,
  cancelDelete,
  deleted,
  deleteStep,
  initialHomeActions,
  starting,
  startFailed,
  undone,
} from './home-actions';

describe('routine delete on home', () => {
  it('asks for confirmation first, and cancelling leaves the routine alone', () => {
    const asked = askDelete(initialHomeActions, 'r1');
    expect(asked.confirmingId).toBe('r1');
    expect(asked.undoId).toBeNull();
    expect(cancelDelete(asked).confirmingId).toBeNull();
  });

  it('after a confirmed delete, the undo is offered for that routine and the confirm closes', () => {
    const after = deleted(askDelete(initialHomeActions, 'r1'), 'r1');
    expect(after.confirmingId).toBeNull();
    expect(after.undoId).toBe('r1');
  });

  it('undo clears the offer', () => {
    expect(undone(deleted(initialHomeActions, 'r1')).undoId).toBeNull();
  });

  it('the second tap on the workout delete deletes, the first one only arms it', () => {
    expect(deleteStep(false)).toBe('arm');
    expect(deleteStep(true)).toBe('delete');
  });
});

describe('routine start feedback on home', () => {
  it('marks the routine as starting until the workout opens', () => {
    expect(starting(initialHomeActions, 'r2').startingId).toBe('r2');
  });

  it('a failed start clears the marker so the routine can be tried again', () => {
    expect(startFailed(starting(initialHomeActions, 'r2')).startingId).toBeNull();
  });
});
