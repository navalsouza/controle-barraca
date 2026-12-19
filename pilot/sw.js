'use strict';
const PREFIX = 'barraca-pwa-fallback-';
const CACHE = PREFIX + 'v1';
const OFFLINE = '/pilot/offline.html';
const MAIN = new Set(['/pilot/', '/pilot/index.html']);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.add(new Request(OFFLINE, {
    cache: 'reload', credentials: 'omit'
  }))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !MAIN.has(url.pathname)) return;
  // Only the public offline notice is cached, never the app, API, or Google data.
  event.respondWith(fetch(request).catch(async () => {
    return (await (await caches.open(CACHE)).match(OFFLINE)) || Response.error();
  }));
});
