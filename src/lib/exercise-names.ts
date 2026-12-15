// Matching key for exercise names. Pure. Two names with the same key are the same exercise for history,
// records and progression. Stored names are not rewritten: the key is applied when matching, so no history is lost.

// Explicit aliases, applied to the key after normalization. Only pairs the user confirmed belong here.
const ALIASES: Readonly<Record<string, string>> = {
  plankhold: 'plank',
};

export function exerciseKey(name: string): string {
  // Letters and digits only: case, spaces, hyphens and punctuation do not matter.
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/ups$/, 'up');
  return ALIASES[key] ?? key;
}
