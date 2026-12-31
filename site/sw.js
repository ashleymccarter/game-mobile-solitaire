// The deploy workflow replaces 'dev' with the commit SHA.
const VERSION = 'dev';
const PREFIX = 'mobile-solitaire-';
const CACHE = `${PREFIX}${VERSION}`;

const PRECACHE = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'js/backs.js',
  'js/engine.js',
  'js/session.js',
  'js/stats.js',
  'js/storage.js',
  'js/ui.js',
  'backs/beach.svg',
  'backs/flowers.svg',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Bypass the HTTP cache so a new version never picks up stale files.
    await cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Other sites on this origin have caches too: only delete our own.
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate' && request.url.startsWith(self.registration.scope)) {
      const index = await cache.match('index.html');
      if (index) return index;
    }
    return fetch(request);
  })());
});
