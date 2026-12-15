// Maps an exercise name to its bundled illustration. Pure: no DOM, no network.
// Names are compared without case, accents, spaces or punctuation, so "Pull-ups", "pull ups" and
// "Trazioni" reach the same drawing. A name that is not recognised gets its muscle-group fallback.

export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'legs' | 'general';

export interface ExerciseArt {
  src: string;
  group: MuscleGroup;
  // True when the drawing is the exercise itself, false when it is the muscle-group fallback
  exact: boolean;
}

// Compact key -> illustration slug. Synonyms share a drawing; the nearest drawing is used when no exact one exists.
const SLUG_ENTRIES: Array<[string, string]> = [
  ['pullups', 'pull-ups'],
  ['pullup', 'pull-ups'],
  ['trazioni', 'pull-ups'],
  ['dominadas', 'pull-ups'],
  ['bandassistedpullups', 'band-assisted-pull-ups'],
  ['bandassistedpullup', 'band-assisted-pull-ups'],
  ['trazionicoelastico', 'band-assisted-pull-ups'],
  ['trazioniconelastico', 'band-assisted-pull-ups'],
  ['pullupnegatives', 'pull-up-negatives'],
  ['pullupnegative', 'pull-up-negatives'],
  ['negativetrazioni', 'pull-up-negatives'],
  ['declinechestpress', 'decline-chest-press'],
  ['declinepress', 'decline-chest-press'],
  ['dumbbellbenchpress', 'dumbbell-bench-press'],
  ['dumbbellbench', 'dumbbell-bench-press'],
  ['chestpress', 'chest-press'],
  ['cablefly', 'cable-fly'],
  ['cablecrossover', 'cable-fly'],
  ['pecdeckfly', 'pec-deck-fly'],
  ['pecdeck', 'pec-deck-fly'],
  ['reversegriplatpulldown', 'reverse-grip-lat-pulldown'],
  ['latpulldown', 'reverse-grip-lat-pulldown'],
  ['cablefrenchpress', 'cable-french-press'],
  ['frenchpress', 'cable-french-press'],
  ['cablecurl', 'cable-curl'],
  ['curl', 'cable-curl'],
  ['cablepushdown', 'cable-pushdown'],
  ['pushdown', 'cable-pushdown'],
  ['adductor', 'adductor'],
  ['adduttori', 'adductor'],
  ['legextension', 'leg-extension'],
  ['seatedlegcurl', 'seated-leg-curl'],
  ['lyinglegcurl', 'seated-leg-curl'],
  ['legcurl', 'seated-leg-curl'],
  ['standingcalfraise', 'standing-calf-raise'],
  ['calfraise', 'standing-calf-raise'],
  ['seatedcalfraise', 'seated-calf-raise'],
  ['plank', 'plank'],
  ['scapularpullups', 'scapular-pull-ups'],
  ['deadhang', 'dead-hang'],
  ['pushups', 'push-ups'],
  ['pushup', 'push-ups'],
  ['feetassistedpullups', 'feet-assisted-pull-ups'],
  ['feetassistedpullup', 'feet-assisted-pull-ups'],
  ['glutebridge', 'glute-bridge'],
  ['plancia', 'plank'],
];
// A Map, not an object: names such as "constructor" must not hit Object.prototype.
const SLUG_BY_KEY = new Map<string, string>(SLUG_ENTRIES);

// Keyword -> muscle group, checked in this order: the first group with a matching word wins.
// Shoulders and arms come before chest and back so "Shoulder press" and "Triceps pushdown" are not read as chest.
const GROUP_KEYWORDS: Array<[MuscleGroup, string[]]> = [
  ['legs', ['leg', 'squat', 'calf', 'adduct', 'glute', 'gamb', 'polpac', 'piern']],
  ['shoulders', ['shoulder', 'overhead', 'lateralraise', 'lateral', 'spalla', 'hombro', 'delt']],
  ['arms', ['curl', 'french', 'tricep', 'pushdown', 'bicep', 'arm', 'braccio']],
  ['core', ['plank', 'crunch', 'core', 'abs', 'abwheel', 'addom', 'plancia']],
  ['back', ['pull', 'row', 'back', 'dorsal', 'trazion', 'dominad', 'latpulldown', 'lats']],
  ['chest', ['press', 'push', 'fly', 'chest', 'petto', 'pecho', 'pec']],
];

export function compactName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

export function groupFor(name: string): MuscleGroup {
  const key = compactName(name);
  for (const [group, words] of GROUP_KEYWORDS) {
    if (words.some((w) => key.includes(w))) return group;
  }
  return 'general';
}

export function artFor(name: string): ExerciseArt {
  const slug = SLUG_BY_KEY.get(compactName(name));
  if (slug) return { src: `/exercises/${slug}.svg`, group: groupFor(name), exact: true };
  const group = groupFor(name);
  return { src: `/exercises/group-${group}.svg`, group, exact: false };
}

// Every drawing the mapping can return. The test checks each one exists in public/exercises.
export const ILLUSTRATION_FILES: readonly string[] = [
  ...new Set([...SLUG_BY_KEY.values()].map((s) => `${s}.svg`)),
  'group-chest.svg',
  'group-back.svg',
  'group-shoulders.svg',
  'group-arms.svg',
  'group-core.svg',
  'group-legs.svg',
  'group-general.svg',
];
