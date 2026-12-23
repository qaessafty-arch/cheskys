// Cheskys service worker: shows an offline page when a page can't load.
// It caches nothing else on purpose, so every visit always gets the newest app.
const CACHE = 'cheskys-offline-v1';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, '/brand/icon-192.png']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cheskys-offline-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method === 'GET' && new URL(req.url).pathname === '/brand/icon-192.png') {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }
  // Only page loads: everything else goes straight to the network as before.
  if (req.mode !== 'navigate') return;
  event.respondWith(
    fetch(req).catch(() => caches.match(OFFLINE_URL, { cacheName: CACHE })),
  );
});
