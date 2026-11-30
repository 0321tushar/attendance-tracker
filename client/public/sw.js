// Minimal PWA Service Worker for TrackDesk (enables mobile Install App without stale API cache)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Always use network for API calls and page navigation
  if (event.request.url.includes('/api/')) return;
  event.respondWith(fetch(event.request));
});
