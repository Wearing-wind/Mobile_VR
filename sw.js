const CACHE = 'mobile-vr-v2';
const CACHE_URLS = ['./', './index.html', './cast.html'].map(p => new URL(p, self.location.href).href);

// PWA install prompt
let deferredPrompt = null;
self.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
  // Show install UI - can be customized
  const installBtn = document.createElement('button');
  installBtn.textContent = 'Add Mobile VR to Home Screen';
  installBtn.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:9999;padding:12px 24px;background:var(--acc);color:#001018;border:none;border-radius:8px;font-weight:600;cursor:pointer';
  installBtn.onclick = () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then((choiceResult) => {
        if (choiceResult.outcome === 'accepted') {
          console.log('User accepted the install prompt');
        } else {
          console.log('User dismissed the install prompt');
        }
        deferredPrompt = null;
        // Remove the install button after interaction
        document.body.removeChild(installBtn);
      });
    }
  };
  document.body.appendChild(installBtn);
});

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CACHE_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (!CACHE_URLS.includes(e.request.url)) return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
