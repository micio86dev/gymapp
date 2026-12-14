// gymapp service worker: caches the app shell and static assets so the app opens offline.
// Data never lives here: all workout data is in IndexedDB on the device.
const VERSION = 'gymapp-v1';
const SHELL = ['/', '/workout', '/routines', '/history', '/data', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) =>
      Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined))),
    ).then(() => self.skipWaiting()),
  );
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
    // Network first for pages; fall back to the cached shell when offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.status === 200 && !res.redirected) {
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

  // Static assets (hashed Astro bundles, icons): cache first.
  event.respondWith(
    caches.match(req).then((hit) =>
      hit ||
      fetch(req).then((res) => {
        if (res.status === 200 && url.pathname.startsWith('/_astro/')) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      }),
    ),
  );
});
