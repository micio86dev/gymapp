// Seed routines from the v1 spec. IDs are fixed so re-running the seed is idempotent.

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
    id: '6f1c2a10-0000-4000-8000-000000000001',
    name: 'Full body 1 trazioni',
    exercises: [
      { id: '6f1c2a10-0001-4000-8000-000000000001', name: 'Pull-ups', targetSets: 3, targetReps: '1' },
      { id: '6f1c2a10-0001-4000-8000-000000000002', name: 'Band-assisted pull-ups', targetSets: 4, targetReps: '5-8' },
      { id: '6f1c2a10-0001-4000-8000-000000000003', name: 'Cable fly', targetSets: 3, targetReps: '11-16' },
      { id: '6f1c2a10-0001-4000-8000-000000000004', name: 'Leg extension', targetSets: 4, targetReps: null },
      { id: '6f1c2a10-0001-4000-8000-000000000005', name: 'Seated calf raise', targetSets: 3, targetReps: '14-18' },
      { id: '6f1c2a10-0001-4000-8000-000000000006', name: 'Cable French press', targetSets: 3, targetReps: '14-20' },
    ],
  },
  {
    id: '6f1c2a10-0000-4000-8000-000000000002',
    name: 'Full body 2 trazioni',
    exercises: [
      { id: '6f1c2a10-0002-4000-8000-000000000001', name: 'Band-assisted pull-ups', targetSets: 4, targetReps: '5-8' },
      {
        id: '6f1c2a10-0002-4000-8000-000000000002',
        name: 'Pull-up negatives',
        targetSets: 2,
        targetReps: '3',
        notes: '5 second lowering',
      },
      { id: '6f1c2a10-0002-4000-8000-000000000003', name: 'Chest press', targetSets: 4, targetReps: null },
      { id: '6f1c2a10-0002-4000-8000-000000000004', name: 'Pec deck fly', targetSets: 3, targetReps: null },
      { id: '6f1c2a10-0002-4000-8000-000000000005', name: 'Adductor', targetSets: 4, targetReps: null },
      { id: '6f1c2a10-0002-4000-8000-000000000006', name: 'Lying leg curl', targetSets: 3, targetReps: null },
      { id: '6f1c2a10-0002-4000-8000-000000000007', name: 'Cable pushdown', targetSets: 3, targetReps: null },
      { id: '6f1c2a10-0002-4000-8000-000000000008', name: 'Cable curl', targetSets: 3, targetReps: null },
    ],
  },
];
