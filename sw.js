const CACHE_NAME = 'melzer-plan-messwerkzeug-v2';
const APP_SHELL = [
  './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './melzer-logo.png', './vendor/pdf.mjs', './vendor/pdf.worker.mjs',
];
// Nur diese Navigationen dürfen offline auf index.html zurückfallen (nicht z. B. legacy.html).
const APP_PATHS = new Set(['', 'index.html']);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('melzer-plan-messwerkzeug-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Erst Netz, bei Ausfall Cache: Updates kommen sofort an, offline bleibt die App-Shell nutzbar.
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(event.request);
      if (response.ok) cache.put(event.request, response.clone());
      return response;
    } catch {
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const name = url.pathname.split('/').pop();
      if (event.request.mode === 'navigate' && APP_PATHS.has(name)) return (await cache.match('./index.html')) || Response.error();
      return Response.error();
    }
  })());
});
