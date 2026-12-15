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
