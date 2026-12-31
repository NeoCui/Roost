/* Keeps the app and its photos on the device, so Roost opens and works without Wi-Fi. */
const APP = 'roost-app-__VERSION__';
const ALBUM = 'roost-album'; // photos added on this device
const PHOTOS = 'roost-photos'; // copies of those on the server
const FILES = __FILES__;
const MOST_PHOTOS = 800;

self.addEventListener('install', (event) => {
  // Right after an update, the server can still send older copies of some files. If any file doesn't match, the device keeps the version it has and tries again later.
  event.waitUntil(caches.open(APP).then((cache) => cache.addAll(Object.entries(FILES).map(([path, integrity]) => new Request(path, { cache: 'reload', integrity })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('roost-app-') && n !== APP).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

// Only this version's own files, never ones left over from another version.
const file = (path) => caches.match(path, { cacheName: APP });

async function photo(request) {
  const cache = await caches.open(PHOTOS);
  const kept = await cache.match(request.url);
  if (kept) return kept;
  const answer = await fetch(request);
  if (answer.ok) {
    await cache.put(request.url, answer.clone()).catch(() => {});
    const keys = await cache.keys();
    if (keys.length > MOST_PHOTOS) await Promise.all(keys.slice(0, keys.length - MOST_PHOTOS).map((k) => cache.delete(k)));
  }
  return answer;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/album/')) event.respondWith(caches.match(request.url, { cacheName: ALBUM }).then((kept) => kept || Response.error()));
  else if (url.pathname.startsWith('/api/photos/')) event.respondWith(photo(request));
  else if (request.mode === 'navigate' && !url.pathname.startsWith('/family/')) event.respondWith(file('/').then((page) => page || fetch(request)));
  else if (url.pathname in FILES) event.respondWith(file(url.pathname).then((kept) => kept || fetch(request)));
});
