// Keeps this page usable without a signal. It only handles its own folder.
// The page and everything it needs are saved as one set. A newer set takes over only when every file of it has arrived.
const NAME = 'studios-day-', VER = '2', DONE = 'complete';
const FILES = ['./', 'ways.js', 'park-light.webp', 'park-dark.webp', 'area-light.webp', 'area-dark.webp', 'lake-light.webp', 'lake-dark.webp', 'wide-light.webp', 'wide-dark.webp', 'manifest.json', 'icon.png'];
const WAIT = 2500; // how long to wait for the newest page before the saved one opens
const url = f => new URL(f, self.location.href).href;
let now = null, busy = null; // the set in use, and the one being fetched
async function current() {
  if (now && await caches.has(now)) return now;
  const ks = (await caches.keys()).filter(k => k.startsWith(NAME + VER + '-')).sort((a, b) => b.split('-').pop() - a.split('-').pop());
  for (const k of ks) if (await (await caches.open(k)).match(url(DONE))) return now = k;
  return null;
}
// asks for every file again; the phone's own store answers for those that haven't changed
async function load() {
  const old = await current(), c0 = old && await caches.open(old), got = [];
  let same = !!old;
  await Promise.all(FILES.map(async f => {
    const r = await fetch(url(f), { cache: 'no-cache', signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
    if (!r.ok) throw new Error(f + ' ' + r.status);
    const b = await r.arrayBuffer(), h = c0 && await c0.match(url(f));
    if (!h || !equal(b, await h.arrayBuffer())) same = false;
    got.push([f, new Response(b, { headers: { 'content-type': r.headers.get('content-type') || '' } })]);
  }));
  if (same) return old;
  const k = NAME + VER + '-' + Date.now(), c = await caches.open(k);
  for (const [f, r] of got) await c.put(url(f), r);
  await c.put(url(DONE), new Response('yes'));
  now = k;
  for (const x of await caches.keys()) if (x.startsWith(NAME + VER + '-') && x !== k && x !== old) await caches.delete(x); // the one before stays until the next, for a page still opening
  return k;
}
function equal(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}
const newest = () => busy = busy || load().finally(() => { busy = null; });
self.addEventListener('install', e => e.waitUntil(newest().then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(NAME) && !k.startsWith(NAME + VER + '-')).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const saved = async f => { const k = await current(); return k && (await caches.open(k)).match(url(f)); };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), base = new URL('./', self.location.href);
  if (e.request.method !== 'GET' || u.origin !== base.origin || !u.pathname.startsWith(base.pathname)) return;
  const f = u.pathname.slice(base.pathname.length), page = f === '' || f === 'index.html';
  if (!page && !FILES.includes(f)) return;
  e.respondWith((async () => {
    if (!page) return await saved(f) || fetch(e.request); // the map comes from the phone at once
    const hit = await saved('./');
    if (!hit) return fetch(e.request);
    const fresh = newest();
    e.waitUntil(fresh.catch(() => {}));
    // the newest page if all of it arrives in time, the saved one if not
    return Promise.race([fresh.then(() => saved('./'), () => hit), new Promise(ok => setTimeout(() => ok(hit), WAIT))]);
  })());
});
