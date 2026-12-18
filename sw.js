const CACHE = 'mobile-vr-v5';
const CACHE_URLS = ['./', './index.html', './cast.html'].map(p => new URL(p, self.location.href).href);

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
    fetch(e.request, { cache: 'no-store' })
      .then(async res => {
        if (res && res.ok) {
          const c = await caches.open(CACHE);
          await c.put(e.request, res.clone());
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
