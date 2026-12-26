// Keeps this page usable without a signal. It only handles its own folder.
const NAME = 'park-ride-map-3';
const FILES = ['./', 'index.html', 'ways.js', 'park-light.webp', 'park-dark.webp', 'area-light.webp', 'area-dark.webp', 'manifest.json', 'icon.png'];
const WAIT = 2500; // how long to wait for the newest page before the saved one opens
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('park-ride-map-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), base = new URL('./', self.location.href);
  if (e.request.method !== 'GET' || u.origin !== base.origin || !u.pathname.startsWith(base.pathname)) return;
  const page = e.request.mode === 'navigate' || u.pathname.endsWith('.html');
  e.respondWith(caches.open(NAME).then(async c => {
    const key = u.pathname === base.pathname ? './' : u.pathname;
    const hit = await c.match(key, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? await c.match('./') : undefined);
    const fresh = fetch(page ? new Request(u.href, { cache: 'no-cache' }) : e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
    if (!hit) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    if (!page) return hit; // the map comes from the phone at once
    // the page itself: the newest one if it arrives in time, the saved one if not
    return Promise.race([fresh.then(r => r.ok ? r : hit, () => hit), new Promise(ok => setTimeout(() => ok(hit), WAIT))]);
  }));
});
