// Keeps the app itself available offline. Code never runs offline, and server answers under /api are never stored.
const FILES = __FILES__, SHELL = 'shell-__VERSION__', PAGES = 'manual-2026.1.0';
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== PAGES).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname.startsWith('/manual/') || u.pathname.startsWith('/xcos/')) {
    e.respondWith(caches.match(e.request).then(hit => hit ?? fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(PAGES).then(x => x.put(e.request, c)); } return r; })));
    return;
  }
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(() => caches.match('/'))); return; }
  e.respondWith(caches.match(e.request).then(hit => hit ?? fetch(e.request)));
});
