// Lets the app open without internet. Uses the newest files when online.
const CACHE = 'life-tracker-12';
const FILES = ['./', 'base.css?v=12', 'life.css?v=12', 'art.js?v=12', 'icons.js?v=12', 'app.js?v=12', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  ...['alternates', 'alternates-peso', 'montserrat', 'montserrat-peso'].map(n => `../fonts/${n}.woff2`),
  ...['app', 'auth', 'firestore'].map(n => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${n}.js`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
// Only clears this app's own old copies. Money Tracker shares the same website and keeps its own.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('life-tracker-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // The site's own files and the Firebase library. Never sign-in or database requests.
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !url.href.startsWith('https://www.gstatic.com/firebasejs/'))) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: url.origin === location.origin })));
});
