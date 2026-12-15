// Matching key for exercise names. Pure. Two names with the same key are the same exercise for history,
// records and progression. Stored names are not rewritten: the key is applied when matching, so no history is lost.

// Explicit aliases, applied to the key after normalization. Only pairs the user confirmed belong here.
const ALIASES: Readonly<Record<string, string>> = {
  plankhold: 'plank',
  // Italian imported names for the pull-up exercise ("Trazioni alla sbarra (Pull ups)" is in the real history).
  // Chin-ups, negatives and assisted variants keep their own keys on purpose.
  trazioniallasbarrapullup: 'pullup',
  trazioniallasbarra: 'pullup',
};

export function exerciseKey(name: string): string {
  // Letters and digits only: case, spaces, hyphens and punctuation do not matter.
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/ups$/, 'up');
  return ALIASES[key] ?? key;
}

export interface ExerciseGroup {
  // The matching key shared by every name in the group.
  key: string;
  // The spelling used most often in the history (ties: alphabetical). This is what the screens show.
  label: string;
  // Every stored spelling that belongs to this exercise.
  names: string[];
}

// Groups stored names by exercise. Pure: nothing is renamed, the groups are only a view for lists and suggestions.
export function exerciseGroups(names: readonly string[]): ExerciseGroup[] {
  const byKey = new Map<string, { counts: Map<string, number>; names: Set<string> }>();
  for (const name of names) {
    const key = exerciseKey(name);
    const entry = byKey.get(key) ?? { counts: new Map<string, number>(), names: new Set<string>() };
    entry.counts.set(name, (entry.counts.get(name) ?? 0) + 1);
    entry.names.add(name);
    byKey.set(key, entry);
  }
  const groups: ExerciseGroup[] = [...byKey].map(([key, entry]) => {
    const label = [...entry.counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    return { key, label, names: [...entry.names].sort() };
  });
  return groups.sort((a, b) => a.label.localeCompare(b.label));
}
