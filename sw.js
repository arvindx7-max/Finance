// Offline cache for the app's own files. Bump VERSION when any app file changes.
// Only this site's files are cached: Google sign-in and Drive traffic always goes straight to the network.
const VERSION = 'fin-v23.1';
const FILES = ['./', './index.html', './app.js', './util.js', './storage.js', './state.js', './sync.js', './security.js', './io.js', './views.js', './parser.js', './model.js', './xlsx.js', './cloud.js', './insights.js', './clear.js', './suggest.js', './demo.js', './start.js', './entries.js', './banks.js', './debug.js', './lock.js', './motion.js', './icon-v221-maskable-512.png', './config.js', './logo-icon.png', './favicon-v221-32.png', './manifest.webmanifest',
  './pdf.min.mjs', './pdf.worker.min.mjs', './icon-v221-192.png', './icon-v221-512.png', './apple-touch-icon-v221.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // never touch Google traffic
  // B66: the page, the manifest and the icons come from the network first (the offline copy is only the fallback), so a new release is never mixed with old file names.
  const fresh = e.request.mode === 'navigate' || e.request.destination === 'image' || url.pathname.endsWith('.webmanifest');
  if (fresh) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }
      catch { return (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? c.match('./index.html') : Response.error()); }
    }));
    return;
  }
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
