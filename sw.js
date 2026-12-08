// Service worker: מטמון אריחי התצלום (cache-first) + מעטפת האפליקציה (רשת קודם, גיבוי מהמטמון).
const TILE_CACHE = 'gadash-tiles-v1';
const SHELL_CACHE = 'gadash-shell-v25';
const MAX_TILES = 1500;
const isTile = (u) => /(^|\.)arcgis(online)?\.com$/.test(u.hostname) && /\/tile\//.test(u.pathname);

self.addEventListener('install', () => self.skipWaiting());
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
      try {
        const res = await fetch(req, { cache: 'reload' });
        if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch (err) {
        const hit = await cache.match(req);
        return hit || Response.error();
      }
    })());
  }
});
