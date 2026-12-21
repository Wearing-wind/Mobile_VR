/* Mobile VR service worker — network-first for app shell, cache fallback.
   v9: CSS3DObject import fix + Start boot guard. */
const CACHE = 'mobile-vr-v22';
const CACHE_URLS = [
  './', './index.html', './cast.html', './manifest.json',
  './icon-192.png', './icon-512.png',
  './css/spatial.css?v=22', './css/panels.css?v=22',
  './js/app.js?v=22', './js/state.js?v=22', './js/ui.js?v=22', './js/raycast.js?v=22', './js/panels.js?v=22',
  './js/youtube.js?v=22', './js/screens.js?v=22', './js/fx.js?v=22', './js/hands.js?v=22'
].map(p => new URL(p, self.location.href).href);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CACHE_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (!CACHE_URLS.includes(e.request.url)) return;
  e.respondWith(
    fetch(e.request, {cache: 'no-store'})
      .then(async res => {
        if (res && res.ok){
          const c = await caches.open(CACHE);
          await c.put(e.request, res.clone());
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
