// Picks the interface language. Pure: the caller reads localStorage and navigator and passes the values in.

// A stored choice wins when it is a supported locale. Otherwise the browser language decides by its primary
// subtag (es-MX -> es, it-IT -> it). Anything else falls back to the default locale.
export function resolveLocale<L extends string>(
  saved: string | null,
  browserLanguage: string,
  supported: readonly L[],
  fallback: L,
): L {
  const isSupported = (value: string): value is L => (supported as readonly string[]).includes(value);
  if (saved !== null && isSupported(saved)) return saved;
  const primary = browserLanguage.trim().toLowerCase().split('-')[0];
  return isSupported(primary) ? primary : fallback;
}
