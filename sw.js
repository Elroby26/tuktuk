/* تكتك — service worker */
const VERSION = 'tuktuk-v5';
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


/* ---------- إشعارات الطلبات ---------- */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = {}; }
  const title = d.title || 'طلب تكتك جديد';
  const body = d.body || 'في طلب مستني سواق';
  e.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: d.ride_id || 'tuktuk-ride',
      renotify: true,
      data: { url: d.url || './' }
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) { if (c.url.indexOf(self.location.origin) === 0) return c.focus(); }
      return self.clients.openWindow(target);
    })
  );
});
