// Service worker de Charts Null: deja la app abierta sin señal.
const V = 'charts-null-v24';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/theory.js', 'js/export.js', 'js/store.js', 'js/instruments.js', 'js/harmony.js', 'js/riff.js', 'js/riffed.js', 'js/riffexport.js', 'js/sound.js', 'js/firebase-config.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Firestore y el login van siempre por red.
  if (/googleapis\.com$|firebaseapp\.com$/.test(u.hostname) && !u.hostname.startsWith('fonts.')) return;
  if (u.origin === location.origin) {
    // Primero la red (para recibir actualizaciones); si no hay, lo guardado.
    // no-cache: pide siempre la versión más nueva a GitHub Pages en vez de usar la guardada por el navegador.
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const c = r.clone(); caches.open(V).then((k) => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
    return;
  }
  if (/gstatic\.com$|cdnjs\.cloudflare\.com$|fonts\.googleapis\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((n) => { const c = n.clone(); caches.open(V).then((k) => k.put(e.request, c)); return n; })));
  }
});
