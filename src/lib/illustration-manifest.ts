// Reads the illustration manifest written by scripts/build-illustrations.mjs. Pure: the caller fetches it.
// Only same-site paths under /exercises/ that end in .svg are kept, so a malformed manifest cannot make the
// service worker cache anything else.

// The one rule for an illustration path. public/sw.js repeats this source; a test checks the two match.
export const ILLUSTRATION_PATH = /^\/exercises\/[a-z0-9-]+\.svg$/;

export function illustrationUrls(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const items: unknown[] = raw;
  return items.filter((u): u is string => typeof u === 'string' && ILLUSTRATION_PATH.test(u));
}
