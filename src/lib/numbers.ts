// Rest countdown typed in seconds: at least 5 s, default 120 s when the field is not a number.
export function clampRestSeconds(value: number): number {
  return Number.isFinite(value) ? Math.max(5, Math.round(value)) : 120;
}

// Sets added to an exercise from a number field: at least 1, default 1.
export function parseSetCount(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(1, n) : 1;
}

// Parses a number typed into a form field. Accepts a decimal comma. Empty means null,
// and anything negative or not a finite number is also null (the caller keeps the old value).
export function parseNumber(value: string): number | null {
  const v = value.trim().replace(',', '.');
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
