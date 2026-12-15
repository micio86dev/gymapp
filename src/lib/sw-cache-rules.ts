// Caching rules of the service worker, as pure functions. public/sw.js cannot import TypeScript, so it repeats
// these expressions verbatim; src/lib/sw-cache-rules.test.ts checks that the worker's text contains them.

// A response is cacheable only when it is the page or file itself: 200, not a redirect (for example to the
// sign-in page), and same-origin.
export function isCacheableResponse(res: { status: number; redirected: boolean; type: string }): boolean {
  return res.status === 200 && !res.redirected && res.type === 'basic';
}

// src/href attributes that point at a bundle under /_astro/.
export const ASSET_REF = /(?:src|href)="(\/_astro\/[^"]+)"/g;

// Relative imports between bundles, written as "./name.js" or "./name.css".
export const CHUNK_REF = /["'](\.\/[^"']+\.(?:js|css))["']/g;

// Absolute bundle paths a page's HTML references, without duplicates.
export function assetRefsIn(html: string): string[] {
  return [...new Set([...html.matchAll(ASSET_REF)].map((m) => m[1]))];
}

// Absolute bundle paths a bundle imports, resolved against /_astro/.
export function chunkRefsIn(code: string): string[] {
  return [...new Set([...code.matchAll(CHUNK_REF)].map((m) => '/_astro/' + m[1].slice(2)))];
}
