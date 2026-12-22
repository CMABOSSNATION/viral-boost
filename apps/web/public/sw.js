// Minimal service worker. It makes the music app installable and shows a clear message when the phone is offline.
// It never touches API calls, songs or any file other than page loads, so it cannot serve stale data or stale songs.
const CACHE = 'vb-shell-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return;
  e.respondWith(
    fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/__last-page', copy)); } return res; })
      .catch(() => caches.match('/__last-page').then((x) => x || new Response('You are offline. Please reconnect and try again.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))),
  );
});
