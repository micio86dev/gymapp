import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASSET_REF, assetRefsIn, CHUNK_REF, chunkRefsIn, isCacheableResponse } from './sw-cache-rules';

describe('isCacheableResponse', () => {
  it('caches a same-origin 200 page', () => {
    expect(isCacheableResponse({ status: 200, redirected: false, type: 'basic' })).toBe(true);
  });
  it('refuses a redirect, which is how a signed-out page looks', () => {
    expect(isCacheableResponse({ status: 200, redirected: true, type: 'basic' })).toBe(false);
  });
  it('refuses errors and cross-origin responses', () => {
    expect(isCacheableResponse({ status: 500, redirected: false, type: 'basic' })).toBe(false);
    expect(isCacheableResponse({ status: 200, redirected: false, type: 'opaque' })).toBe(false);
  });
});

describe('asset references', () => {
  const html = '<script type="module" src="/_astro/app.DGSJe4VI.js"></script><link rel="stylesheet" href="/_astro/Layout.css">' +
    '<script src="/_astro/app.DGSJe4VI.js"></script><link href="/manifest.webmanifest">';
  it('finds each bundle once and ignores other links', () => {
    expect(assetRefsIn(html)).toEqual(['/_astro/app.DGSJe4VI.js', '/_astro/Layout.css']);
  });
  it('resolves a bundle\'s relative imports against /_astro/', () => {
    const code = 'import{a as b}from"./numbers.RLOYRhBD.js";import"./store.CMeX1FtG.js";';
    expect(chunkRefsIn(code)).toEqual(['/_astro/numbers.RLOYRhBD.js', '/_astro/store.CMeX1FtG.js']);
  });
  it('a bundle without imports yields no chunks', () => {
    expect(chunkRefsIn('console.log(1)')).toEqual([]);
  });
});

describe('the worker repeats these rules verbatim', () => {
  const sw = readFileSync(join(process.cwd(), 'public', 'sw.js'), 'utf8');
  it('uses the same asset and chunk expressions as the library', () => {
    expect(sw).toContain(ASSET_REF.source);
    expect(sw).toContain(CHUNK_REF.source);
  });
});
