// Con internet trae siempre lo último; sin internet usa la copia guardada.
const CACHE = 'charadas-v4';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/styles.css', 'css/fonts/bricolage.woff2',
  'js/app.js', 'js/words.js', 'js/categories.js', 'js/store.js', 'js/motion.js', 'js/device.js', 'js/stage.js', 'js/video.js', 'js/viewer.js', 'js/mp4.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('charadas-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
      }
      return response;
    }).catch(() => caches.match(request, { ignoreSearch: true })),
  );
});
