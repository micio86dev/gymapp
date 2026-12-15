import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const PUBLIC = join(process.cwd(), 'public');
const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.webmanifest'), 'utf8')) as {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
};

// PNG width and height come from the IHDR chunk: bytes 16-23, big-endian.
function pngSize(path: string): { width: number; height: number } {
  const bytes = readFileSync(path);
  expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('install metadata', () => {
  it('names the app and opens it standalone at the root', () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
  });

  it('has a 192 and a 512 PNG icon, as the install prompt needs', () => {
    for (const size of [192, 512]) {
      const icon = manifest.icons.find((i) => i.type === 'image/png' && i.sizes === `${size}x${size}` && i.purpose !== 'maskable');
      expect(icon, `${size} px PNG icon`).toBeDefined();
      expect(existsSync(join(PUBLIC, icon!.src))).toBe(true);
      expect(pngSize(join(PUBLIC, icon!.src))).toEqual({ width: size, height: size });
    }
  });

  it('has a maskable PNG icon whose file exists', () => {
    const maskable = manifest.icons.find((i) => i.purpose === 'maskable' && i.type === 'image/png');
    expect(maskable).toBeDefined();
    expect(pngSize(join(PUBLIC, maskable!.src))).toEqual({ width: 512, height: 512 });
  });

  it('every listed icon file exists', () => {
    for (const icon of manifest.icons) expect(existsSync(join(PUBLIC, icon.src)), icon.src).toBe(true);
  });

  it('the apple touch icon is a PNG, as iOS requires', () => {
    const layout = readFileSync(join(process.cwd(), 'src/layouts/Layout.astro'), 'utf8');
    const match = layout.match(/<link rel="apple-touch-icon" href="([^"]+)"/);
    expect(match).not.toBeNull();
    expect(match![1].endsWith('.png')).toBe(true);
    expect(pngSize(join(PUBLIC, match![1]))).toEqual({ width: 180, height: 180 });
  });
});
