// Keeps a copy of the app so it opens without internet. Fresh copies are used whenever online.
const BOX = 'stp-v3';
const SHELL = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'paper.js', 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(BOX).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  // Database requests are never cached
  if (r.method !== 'GET' || !(u.origin === location.origin || /cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(u.host))) return;
  const net = fetch(r).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(BOX).then(c => c.put(r, copy)); }
    return res;
  });
  const saved = () => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : undefined));
  // Library, fonts and icons rarely change: use the saved copy first
  if (u.origin !== location.origin || u.pathname.endsWith('.png')) return e.respondWith(saved().then(m => m || net));
  // The app itself: newest copy, but don't wait more than 3 seconds on a weak signal
  const slow = new Promise(done => setTimeout(done, 3000)).then(saved).then(m => m || net);
  e.waitUntil(net.catch(() => {}));
  e.respondWith(Promise.race([net, slow]).catch(() => saved().then(m => m || Response.error())));
});
