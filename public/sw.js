// gymapp service worker: caches the app shell and static assets so the app opens offline.
// Data never lives here: all workout data is in IndexedDB on the device.
// Bumped with the install metadata and the illustrations: the new worker caches them and drops the old cache.
const VERSION = 'gymapp-v12';
// Pages are cached only while the user is signed in: the app asks for this with a "warm" message after the
// home loads. Caching them at install would store the sign-in redirect instead of the page.
const PAGES = ['/', '/workout', '/routines', '/history', '/data'];
const STATIC = ['/manifest.webmanifest', '/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png'];
const ILLUSTRATION_PATH = /^\/exercises\/[a-z0-9-]+\.svg$/;

// A response is worth caching only when it is the page itself: a redirect (for example to /login) is not.
function cacheable(res) {
  return res.status === 200 && !res.redirected && res.type === 'basic';
}

async function illustrationUrls() {
  try {
    const res = await fetch('/exercises/manifest.json');
    if (!res.ok) return [];
    const list = await res.json();
    // Same rule as ILLUSTRATION_PATH in src/lib/illustration-manifest.ts (a test checks the two match).
    return Array.isArray(list) ? list.filter((u) => typeof u === 'string' && ILLUSTRATION_PATH.test(u)) : [];
  } catch {
    return [];
  }
}

// The script and style bundles a page references (src/href under /_astro/), and the shared chunks those
// bundles import (written as "./name.js"). A cached page without its bundles renders an empty shell offline.
const ASSET_REF = /(?:src|href)="(\/_astro\/[^"]+)"/g;
const CHUNK_REF = /["'](\.\/[^"']+\.(?:js|css))["']/g;

async function cacheAsset(path, seen) {
  if (seen.has(path)) return;
  seen.add(path);
  const cache = await caches.open(VERSION);
  const res = await fetch(path, { credentials: 'same-origin' });
  if (!cacheable(res)) return;
  const isCode = path.endsWith('.js') || path.endsWith('.css');
  const text = isCode ? await res.clone().text() : '';
  await cache.put(path, res);
  for (const m of text.matchAll(CHUNK_REF)) {
    await cacheAsset('/_astro/' + m[1].slice(2), seen);
  }
}

// Caches a page. For a page, its bundles are cached too; for a static asset, only the asset.
async function cacheUrl(url, followAssets = false) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!cacheable(res)) return;
    if (followAssets) {
      const html = await res.clone().text();
      const seen = new Set();
      const assets = [...new Set([...html.matchAll(ASSET_REF)].map((m) => m[1]))];
      for (const asset of assets) await cacheAsset(asset, seen);
    }
    await cache.put(url, res);
  } catch {
    // Offline or failing: keep whatever is cached already.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    illustrationUrls()
      .then((urls) => Promise.all([...STATIC, ...urls].map(cacheUrl)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'warm') {
    event.waitUntil(Promise.all(PAGES.map((url) => cacheUrl(url, true))));
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // API calls are never cached: they go to the network or the outbox retries them.
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    // Network first for pages; fall back to the cached page when offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (cacheable(res)) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(url.pathname, { ignoreSearch: true }).then((hit) => hit || caches.match('/')),
        ),
    );
    return;
  }

  // Static assets (hashed Astro bundles, icons, illustrations): cache first.
  event.respondWith(
    caches.match(req).then((hit) =>
      hit ||
      fetch(req).then((res) => {
        if (cacheable(res) && (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/exercises/'))) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      }),
    ),
  );
});
