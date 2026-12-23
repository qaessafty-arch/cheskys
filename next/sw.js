// Cheskys 2.0 service worker. The build fills in the three constants (next/pwa.ts).
// It keeps the files of one version of the app, and nothing else: never /api, the live
// connection, accounts or games. A page always comes from the network when there is one.
const VERSION = '__VERSION__';
const FILES = new Set(__FILES__);
// Build with VITE_NEXT_SW=off to take the worker and its files off every device.
const OFF = __OFF__;

const PREFIX = 'cheskys-next-';
const CACHE = PREFIX + VERSION;
const PAGE = '/next/index.html';

self.addEventListener('install', (event) => {
  if (OFF) { self.skipWaiting(); return; }
  // A new version waits until the player chooses to update, so it never changes under a game.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([...FILES].map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const mine = (await caches.keys()).filter((k) => k.startsWith(PREFIX));
    await Promise.all(mine.filter((k) => OFF || k !== CACHE).map((k) => caches.delete(k)));
    if (OFF) await self.registration.unregister();
    else await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (OFF || request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match(PAGE, { cacheName: CACHE })) || Response.error()));
  } else if (FILES.has(url.pathname)) {
    // These names change with their content, so the kept copy is always right.
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then((kept) => kept || fetch(request)));
  }
});
