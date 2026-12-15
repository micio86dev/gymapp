// Seed routines: Day 1, Day 2 and Day 3 for the goal of five clean pull-ups.
// Chosen with lumbar and knee limits in mind: no squat, leg press, or any rowing (including T-bar).
// IDs are fixed so re-running the seed is idempotent.

export interface SeedExercise {
  id: string;
  name: string;
  targetSets: number | null;
  targetReps: string | null;
  notes?: string;
}

export interface SeedRoutine {
  id: string;
  name: string;
  exercises: SeedExercise[];
}

export const SEED_ROUTINES: SeedRoutine[] = [
  {
    id: '7a1d0000-0000-4000-8000-000000000001',
    name: 'Day 1',
    exercises: [
      { id: '7a1d0001-0001-4000-8000-000000000001', name: 'Pull-ups', targetSets: 3, targetReps: '1' },
      { id: '7a1d0001-0001-4000-8000-000000000002', name: 'Band-assisted pull-ups', targetSets: 4, targetReps: '5-8', notes: 'Band field: record the band' },
      { id: '7a1d0001-0001-4000-8000-000000000003', name: 'Decline chest press', targetSets: 3, targetReps: '10-14' },
      { id: '7a1d0001-0001-4000-8000-000000000004', name: 'Cable fly', targetSets: 3, targetReps: '11-16' },
      { id: '7a1d0001-0001-4000-8000-000000000005', name: 'Reverse-grip lat pulldown', targetSets: 2, targetReps: '10-14' },
      { id: '7a1d0001-0001-4000-8000-000000000006', name: 'Cable French press', targetSets: 3, targetReps: '14-20' },
      { id: '7a1d0001-0001-4000-8000-000000000007', name: 'Cable curl', targetSets: 3, targetReps: '12-16' },
      { id: '7a1d0001-0001-4000-8000-000000000008', name: 'Adductor', targetSets: 3, targetReps: '12-17' },
    ],
  },
  {
    id: '7a1d0000-0000-4000-8000-000000000002',
    name: 'Day 2',
    exercises: [
      { id: '7a1d0002-0001-4000-8000-000000000001', name: 'Leg extension', targetSets: 4, targetReps: '12-18' },
      { id: '7a1d0002-0001-4000-8000-000000000002', name: 'Seated leg curl', targetSets: 3, targetReps: '12-16' },
      { id: '7a1d0002-0001-4000-8000-000000000003', name: 'Adductor', targetSets: 3, targetReps: '12-17' },
      { id: '7a1d0002-0001-4000-8000-000000000004', name: 'Standing calf raise', targetSets: 4, targetReps: '12-18' },
      { id: '7a1d0002-0001-4000-8000-000000000005', name: 'Plank', targetSets: 3, targetReps: '30-45s' },
    ],
  },
  {
    id: '7a1d0000-0000-4000-8000-000000000003',
    name: 'Day 3',
    exercises: [
      { id: '7a1d0003-0001-4000-8000-000000000001', name: 'Band-assisted pull-ups', targetSets: 4, targetReps: '5-8', notes: 'Band field: record the band' },
      { id: '7a1d0003-0001-4000-8000-000000000002', name: 'Pull-up negatives', targetSets: 2, targetReps: '3', notes: '5 second lowering' },
      { id: '7a1d0003-0001-4000-8000-000000000003', name: 'Dumbbell bench press', targetSets: 4, targetReps: '10-14' },
      { id: '7a1d0003-0001-4000-8000-000000000004', name: 'Cable fly', targetSets: 3, targetReps: '11-16' },
      { id: '7a1d0003-0001-4000-8000-000000000005', name: 'Reverse-grip lat pulldown', targetSets: 3, targetReps: '10-14' },
      { id: '7a1d0003-0001-4000-8000-000000000006', name: 'Leg extension', targetSets: 3, targetReps: '12-18' },
    ],
  },
];

// The only routines the app keeps. Every other routine is retired (soft-deleted) on the server.
export const KEPT_ROUTINE_NAMES: readonly string[] = SEED_ROUTINES.map((r) => r.name);
