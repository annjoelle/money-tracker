// Lets the app open without internet. Uses the newest files when online.
const CACHE = 'life-tracker-14';
const FILES = ['./', 'base.css?v=14', 'life.css?v=14', 'art.js?v=14', 'icons.js?v=14', 'app.js?v=14', 'remind.js?v=14', 'log.js?v=14', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'bell-96.png',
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

/* ---- reminders ---- */
self.addEventListener('push', e => {
  let x = {n: 'Life Tracker', b: 'Open to see your day'};
  try { x = e.data.json(); } catch {}
  e.waitUntil(show(x));
});
const show = x => self.registration.showNotification(x.n, {body: x.b || '', tag: x.g || 'life', renotify: true, icon: 'icon-192.png', badge: 'bell-96.png', timestamp: x.t, data: x, vibrate: x.h ? [120] : [200, 100, 200],
  actions: x.k ? [{action: 'done', title: 'Done'}, {action: 'later', title: 'In 10 min'}] : x.h ? [{action: 'log', title: 'Log my time'}] : []});
self.addEventListener('notificationclick', e => {
  const x = e.notification.data || {};
  e.notification.close();
  e.waitUntil(e.action === 'later' ? again(x) : openApp(e.action === 'done' ? x.k : '', x.h ? 'log' : ''));
});
async function again(x) {
  try {
    const to = await (await (await caches.open('life-remind')).match('sender')).json();
    const r = await fetch(to.url, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify({key: to.key, op: 'later', item: {...x, t: Date.now() + 600000}})});
    if (!(await r.json()).ok) throw 0;
  } catch { await show({...x, b: 'Couldn’t set that. Check your connection.'}); }
}
async function openApp(done, go) {
  const w = (await self.clients.matchAll({type: 'window', includeUncontrolled: true})).find(c => c.url.startsWith(self.registration.scope));
  if (!w) return self.clients.openWindow('./' + (done ? '#done=' + done : go ? '#' + go : ''));
  await w.focus().catch(() => {});
  if (done) w.postMessage({done}); else if (go) w.postMessage({go});
}
