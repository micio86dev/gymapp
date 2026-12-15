import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ILLUSTRATION_PATH, illustrationUrls } from './illustration-manifest';

describe('illustrationUrls', () => {
  it('keeps only same-site illustration paths', () => {
    expect(
      illustrationUrls(['/exercises/plank.svg', 'https://evil.example/x.svg', '/exercises/../secret.svg', '/exercises/a.png', 42]),
    ).toEqual(['/exercises/plank.svg']);
  });
  it('a malformed manifest caches nothing', () => {
    expect(illustrationUrls({ urls: ['/exercises/plank.svg'] })).toEqual([]);
    expect(illustrationUrls(null)).toEqual([]);
  });
  it('the generated manifest is fully accepted', () => {
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'public', 'exercises', 'manifest.json'), 'utf8')) as unknown;
    const urls = illustrationUrls(raw);
    expect(urls.length).toBeGreaterThan(20);
    expect(urls).toHaveLength((raw as string[]).length);
  });
  it('the service worker repeats the same path rule, so the two cannot drift apart', () => {
    const sw = readFileSync(join(process.cwd(), 'public', 'sw.js'), 'utf8');
    expect(sw).toContain(ILLUSTRATION_PATH.source);
  });
  it('a non-array manifest is refused without throwing', () => {
    expect(illustrationUrls({})).toEqual([]);
    expect(illustrationUrls('/exercises/plank.svg')).toEqual([]);
  });
});
