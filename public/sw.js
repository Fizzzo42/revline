// Revline offline cache: the app is fully static and synthesizes audio locally.
const CACHE = 'revline-v9';
const ASSETS = ['./', 'index.html', 'styles.css', 'js/main.js', 'js/engine.js', 'js/audio.js', 'js/sensors.js', 'favicon.svg', 'manifest.webmanifest'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // Network-first: always try the latest files so HTML and JS modules can never mix versions.
  // The cache is only used offline. Never answer a JS/CSS request with index.html (that would brick the app).
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => {
      if (r) return r;
      if (e.request.mode === 'navigate') return caches.match('index.html');
      return Response.error();
    }))
  );
});
