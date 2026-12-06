// App shell offline cache. Weather/radar always come from the network.
const CACHE = 'drylagan-v15';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/config.js', 'js/weather.js',
  'js/radar.js', 'js/plan.js', 'js/places.js', 'js/learn.js', 'js/scene.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // network for APIs and tiles
  // Network first so updates show up, cache as a fallback when offline.
  // 'no-cache' asks the server every time (cheap: unchanged files answer 304),
  // so a new version isn't hidden by the browser's 10-minute cache.
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request))
  );
});
