// Matching key for exercise names. Pure. Two names with the same key are the same exercise for history,
// records and progression. Stored names are not rewritten: the key is applied when matching, so no history is lost.

// Explicit aliases, applied to the key after normalization. Only pairs the user confirmed belong here.
const ALIASES: Readonly<Record<string, string>> = {
  plankhold: 'plank',
  // Italian imported names for the pull-up exercise ("Trazioni alla sbarra (Pull ups)" is in the real history).
  // Negatives and assisted variants keep their own keys on purpose; Chin-ups are a separate exercise from Pull-ups.
  trazioniallasbarrapullup: 'pullup',
  trazioniallasbarra: 'pullup',
  // "Band pull up" is the band-assisted pull-up (same exercise, band recorded on the set).
  bandpullup: 'bandassistedpullup',
  // "Chin up" and "Chin ups" are the reverse-grip pull-up, the name used in the real history.
  chinup: 'trazioniallasbarrapresainversachinup',
};

export function exerciseKey(name: string): string {
  // Letters and digits only: case, spaces, hyphens and punctuation do not matter.
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/ups$/, 'up');
  // A name with no Latin letters or digits keeps its own text, so two such names are not merged.
  if (key === '') return name.trim().toLowerCase();
  // Own properties only: a name such as "constructor" must not reach Object.prototype.
  return Object.hasOwn(ALIASES, key) ? ALIASES[key] : key;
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

// Canonical spellings to suggest while the user types an exercise name. Matches on the key, so "Pike pushup",
// "pike push-up" and "Pike" all find the same group. Empty for a query with no letters or digits, and capped at `limit`.
export function exerciseSuggestions(query: string, knownNames: readonly string[], limit = 6): string[] {
  if (!/[a-z0-9]/i.test(query)) return [];
  const wanted = exerciseKey(query);
  if (wanted === '') return [];
  return exerciseGroups(knownNames)
    .filter((g) => g.key.includes(wanted))
    .slice(0, limit)
    .map((g) => g.label);
}

// A name the user is about to add that is a near duplicate of a name already in the history: the spelling used most
// often for that exercise. Null when the name is new, or already spelled exactly like a known one.
export function nearDuplicateOf(name: string, knownNames: readonly string[]): string | null {
  const key = exerciseKey(name);
  if (key === '') return null;
  if (knownNames.includes(name)) return null;
  const group = exerciseGroups(knownNames).find((g) => g.key === key);
  return group ? group.label : null;
}

// The name a typed exercise is saved under: the known spelling of a near duplicate, or the typed name. `near` is set
// when the known spelling replaced the typed one, so the user can be told.
export function resolveTypedName(typed: string, knownNames: readonly string[]): { name: string; near: string | null } {
  const near = nearDuplicateOf(typed, knownNames);
  return { name: near ?? typed, near };
}

export interface SpellingCount {
  name: string;
  sets: number;
}

export interface DuplicateReport {
  // Number of distinct exercises (after matching) and of stored spellings.
  exerciseCount: number;
  spellingCount: number;
  // Groups with more than one spelling, most sets first.
  groups: ExerciseGroup[];
  setsBySpelling: Map<string, number>;
}

// Builds the duplicate report from per-spelling set counts. Pure: the database is read by the caller.
export function duplicateReport(rows: readonly SpellingCount[]): DuplicateReport {
  const occurrences = rows.flatMap((r) => (r.sets > 0 ? Array.from({ length: r.sets }, () => r.name) : [r.name]));
  const groups = exerciseGroups(occurrences);
  const setsBySpelling = new Map(rows.map((r) => [r.name, r.sets]));
  return {
    exerciseCount: groups.length,
    spellingCount: rows.length,
    groups: groups.filter((g) => g.names.length > 1).sort((a, b) => setsOf(b, setsBySpelling) - setsOf(a, setsBySpelling)),
    setsBySpelling,
  };
}

function setsOf(group: ExerciseGroup, setsBySpelling: Map<string, number>): number {
  return group.names.reduce((sum, name) => sum + (setsBySpelling.get(name) ?? 0), 0);
}

// Translates a catalog key with {placeholders}. The caller supplies it, so this module stays free of UI code.
export type Translate = (key: string, vars?: Record<string, string | number>) => string;

// The report as lines of text, for the command line. Pure, so the output is tested. Text comes from the catalog via `tr`.
export function formatDuplicateReport(report: DuplicateReport, tr: Translate): string[] {
  const lines = [
    tr('report.summary', { spellings: report.spellingCount, exercises: report.exerciseCount }),
    tr('report.groups', { count: report.groups.length }),
  ];
  for (const g of report.groups) {
    lines.push('', tr('report.groupTitle', { label: g.label, key: g.key }));
    for (const name of g.names) lines.push(tr('report.spelling', { name, sets: report.setsBySpelling.get(name) ?? 0 }));
  }
  lines.push('', tr('report.footer'));
  return lines;
}
