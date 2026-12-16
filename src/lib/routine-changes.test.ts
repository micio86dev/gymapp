import { describe, expect, it } from 'vitest';
import { planRoutineChanges } from './routine-changes';

const routine = {
  exercises: [
    { id: 'r1', name: 'Pull-ups', restSeconds: 180 },
    { id: 'r2', name: 'Push-ups', restSeconds: null },
  ],
};

describe('planRoutineChanges', () => {
  it('reports nothing when the workout matches the routine', () => {
    const changes = planRoutineChanges(routine, [
      { name: 'Pull-ups', restSeconds: 180 },
      { name: 'Push-ups', restSeconds: null },
    ]);
    expect(changes).toEqual({ added: [], restChanged: [] });
  });

  it('reports a rest changed for a routine exercise', () => {
    const changes = planRoutineChanges(routine, [{ name: 'Pull-ups', restSeconds: 90 }]);
    expect(changes.restChanged).toEqual([{ routineExerciseId: 'r1', name: 'Pull-ups', from: 180, to: 90 }]);
  });

  it('reports an exercise added during the workout', () => {
    const changes = planRoutineChanges(routine, [{ name: 'Plank', restSeconds: 60 }]);
    expect(changes.added).toEqual([{ name: 'Plank', restSeconds: 60 }]);
  });

  it('does not treat an unset workout rest as a change (keeps the routine rest)', () => {
    const changes = planRoutineChanges(routine, [{ name: 'Pull-ups', restSeconds: null }]);
    expect(changes.restChanged).toEqual([]);
  });

  it('matches exercise names regardless of case and spacing', () => {
    const changes = planRoutineChanges(routine, [{ name: '  pull-UPS ', restSeconds: 90 }]);
    expect(changes.restChanged).toHaveLength(1);
    expect(changes.added).toEqual([]);
  });

  it('lists an exercise added twice in the workout only once', () => {
    const changes = planRoutineChanges(routine, [
      { name: 'Plank', restSeconds: 60 },
      { name: 'plank', restSeconds: 90 },
    ]);
    expect(changes.added).toEqual([{ name: 'Plank', restSeconds: 60 }]);
  });

  it('reports one rest change per routine exercise when it appears twice in the workout', () => {
    const changes = planRoutineChanges(routine, [
      { name: 'Pull-ups', restSeconds: 90 },
      { name: 'Pull-ups', restSeconds: 120 },
    ]);
    expect(changes.restChanged).toEqual([{ routineExerciseId: 'r1', name: 'Pull-ups', from: 180, to: 90 }]);
  });

  it('does not report routine exercises missing from the workout (no removal offered)', () => {
    const changes = planRoutineChanges(routine, []);
    expect(changes).toEqual({ added: [], restChanged: [] });
  });
});
