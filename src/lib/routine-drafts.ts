// Pure edits to the routine editor's exercise list. No DOM, database or network access.

// Swaps an item with its neighbour. Out-of-range moves return the list unchanged.
export function moveItem<T>(items: readonly T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [...items];
  const out = [...items];
  [out[index], out[target]] = [out[target], out[index]];
  return out;
}

// Inserts a copy right after the original. The copy drops the original's id, so saving it creates a new
// exercise instead of overwriting the original row.
export function duplicateItem<T extends object>(items: readonly T[], index: number): T[] {
  if (index < 0 || index >= items.length) return [...items];
  const { id: _id, ...copy } = items[index] as T & { id?: unknown };
  void _id;
  return [...items.slice(0, index + 1), copy as T, ...items.slice(index + 1)];
}

// Target set count typed in the editor: a whole number from 1 to 50; anything else means no target (null).
export function parseTargetSets(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : null;
}

// Rest in seconds typed in the editor: a whole number from 5 to 900; empty or anything else means no rest set.
export function parseRestSeconds(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 5 && n <= 900 ? n : null;
}

// Suggested working weight typed in the editor: decimal comma accepted, zero and above, up to 1000 kg.
export function parseSuggestedWeight(value: string): number | null {
  const v = value.trim().replace(',', '.');
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : null;
}

// Band or assistance typed in the editor: trimmed, empty means none.
export function parseBand(value: string): string | null {
  const v = value.trim();
  return v === '' ? null : v.slice(0, 60);
}
