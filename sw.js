// Service worker: precache למעטפת; קאש קודם לאריחים ולקבצים עם גרסה, רשת קודם ל-HTML ולנתונים.
const TILE_CACHE = 'gadash-tiles-v1';
const SHELL_CACHE = 'gadash-shell-v47';
const SHELL_ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './style.css?v=47', './parcels.js?v=47', './sync-config.js?v=47', './sync.js?v=47', './app.js?v=47',
];
const SHELL_STATIC = new Set(SHELL_ASSETS.filter((path) => path.includes('?v=')).map((path) => new URL(path, self.registration.scope).href));
const MAX_TILES = 1500;
const isTile = (u) => /(^|\.)arcgis(online)?\.com$/.test(u.hostname) && /\/tile\//.test(u.pathname);

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(SHELL_CACHE);
  await cache.addAll(SHELL_ASSETS.map((path) => new Request(new URL(path, self.registration.scope), { cache: 'reload' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('gadash-shell-') && k !== SHELL_CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_TILES) for (const k of keys.slice(0, keys.length - MAX_TILES)) await cache.delete(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (isTile(url)) {
    e.respondWith((async () => {
      const cache = await caches.open(TILE_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) { cache.put(req, res.clone()).then(() => trim(cache)).catch(() => {}); }
        return res;
      } catch (err) { return hit || Response.error(); }
    })());
    return;
  }
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const versioned = SHELL_STATIC.has(url.href);
      if (versioned) {
        const hit = await cache.match(req);
        if (hit) return hit;
      }
      try {
        const res = await fetch(req, { cache: versioned ? 'reload' : 'no-cache' });
        if (res && res.ok) await cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch (err) {
        const hit = await cache.match(req);
        if (hit) return hit;
        if (req.mode === 'navigate') {
          const fallback = await cache.match(new URL('./index.html', self.registration.scope));
          if (fallback) return fallback;
        }
        return Response.error();
      }
    })());
  }
});
