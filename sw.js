// Lets the site open without internet. Uses the newest files when online.
const CACHE = 'money-tracker-8';
const FILES = ['./', 'style.css?v=8', 'app.js?v=8', ...['alternates', 'alternates-peso', 'montserrat', 'montserrat-peso', 'gasoek'].map(n => `fonts/${n}.woff2`), 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  ...['app', 'auth', 'firestore'].map(n => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${n}.js`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // The site's own files and the Firebase library. Never sign-in or database requests.
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !url.href.startsWith('https://www.gstatic.com/firebasejs/'))) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: url.origin === location.origin })));
});
