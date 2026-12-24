/* تكتك — service worker */
const VERSION = 'tuktuk-v4';
const SHELL = [
  './',
  'index.html',
  'prototype.html',
  'css/styles.css',
  'js/app.js',
  'js/data.js',
  'js/map.js',
  'js/sim.js',
  'js/analytics.js',
  'js/ledger.js',
  'js/admin.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // بلاطات الخريطة والخطوط: كاش أولاً
  const isTile = /basemaps\.cartocdn\.com|tile\.openstreetmap\.org/.test(url.host);
  const isAsset = /unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(url.host);

  if (isTile) {
    e.respondWith(
      caches.open('tuktuk-tiles').then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res.ok) {
            const keys = await cache.keys();
            if (keys.length > 400) cache.delete(keys[0]);
            cache.put(req, res.clone());
          }
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  if (isAsset) {
    e.respondWith(
      caches.open('tuktuk-assets').then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  if (url.origin === location.origin) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(async () => {
          const hit = await caches.match(req);
          return hit || caches.match('index.html');
        })
    );
  }
});
