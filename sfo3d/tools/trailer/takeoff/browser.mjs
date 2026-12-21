// One browser session on the app with page.js in front: static server, launch, load, hand-over to the film clock.
// Used by film.mjs (render, probe, meter). Everything is local: requests to other hosts are refused.
import http from 'http'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url'; import { spawn } from 'child_process';

export const HERE = path.dirname(fileURLToPath(import.meta.url)); export const ROOT = path.resolve(HERE, '../../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm' };
export const STORE_KEY = 'sfolive.parked.v4';               // js/live/traffic.js STORE_KEY

const THREE_MODULE = '/vendor/three/three.module.js';
// The served copy of three.js has one constant of the temporal anti-aliasing turned into a uniform: the weight of the current
// frame. page.js averages the first frames after a cut (or after a resumed chunk's lead-in) evenly, 1, 1/2, 1/3 ... 1/20, and
// then stays at the app's 0.05: with the constant alone the very first frame still made up 54 % of the picture 12 frames later.
export function filmThree() {
  const src = fs.readFileSync(path.join(ROOT, THREE_MODULE), 'utf8'); const U = /([\w$]+) as UniformNode[,}]/.exec(src), re = /=([\w$]+)\(\.05\)\.toVar\(\)/g; if (!U || (src.match(re) || []).length !== 1) throw new Error('vendor/three changed: the TRAA weight was not found once');
  return src.replace(re, `=(globalThis.SFO_TRAA_WEIGHT=new ${U[1]}(.05,"float")).toVar()`);
}

export function readPack(file) { const p = JSON.parse(zlib.gunzipSync(fs.readFileSync(file))); return { from: p.from, until: p.until, events: p.events.length, file }; }

export async function serve({ pack, boot, onFrame }) {
  const shim = fs.readFileSync(path.join(ROOT, 'tools/build3/replay_shim.js'), 'utf8'), page = fs.readFileSync(path.join(HERE, 'page.js'), 'utf8'), three = filmThree();
  const src = fs.readFileSync(path.join(ROOT, 'live3.html'), 'utf8');
  const head = `<script>window.SFO_FILM_BOOT=${JSON.stringify(boot).replace(/</g, '\\u003c')};window.SFO_REPLAY={url:'__film/pack'};window.SFO_LIVERY_RES=${JSON.stringify(boot.livery || 'auto')};</script><script>${page}</script><script>${shim}</script><script>SFOFilm.wrapFetch();</script>`;
  const html = src.replace(/<link[^>]*fonts\.g[^>]*>/g, '').replace('<script type="importmap">', () => head + '<script type="importmap">');
  if (!html.includes('SFO_FILM_BOOT')) throw new Error('live3.html changed: no import map to put the film scripts in front of');
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'); const send = (c, t, b) => { r.writeHead(c, { 'Content-Type': t, 'Cache-Control': 'no-store' }); r.end(b); };
    if (u.pathname === '/film.html') return send(200, 'text/html', html);
    if (u.pathname === '/__film/pack') return fs.createReadStream(pack).pipe(r.writeHead(200, { 'Content-Type': 'application/octet-stream' }));
    if (u.pathname === '/__film/frame' && q.method === 'POST') { const L = []; q.on('data', d => L.push(d)); q.on('end', async () => { try { await onFrame(Buffer.concat(L), Object.fromEntries(u.searchParams)); send(200, 'text/plain', 'ok'); } catch (e) { send(500, 'text/plain', String(e && e.message || e)); } }); return; }
    if (u.pathname === THREE_MODULE) return send(200, 'text/javascript', three);
    const f = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname))); if (!f.startsWith(ROOT + path.sep)) return send(403, 'text/plain', '');
    fs.stat(f, (e, st) => { if (e || !st.isFile()) return send(404, 'text/plain', 'not found'); r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'max-age=3600' }); fs.createReadStream(f).pipe(r); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); return { srv, port: srv.address().port };
}

export async function open({ pack, F0, parked = null, params = {}, size = [640, 360], livery = 'auto', delay = 12, log = () => { }, onFrame = () => { }, loadTimeout = 900 }) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/opt/node-tools/node_modules/playwright/index.mjs');
  const P = readPack(pack), t0 = Date.now(), el = () => +((Date.now() - t0) / 1000).toFixed(1);
  const boot = { epoch: Math.round(P.from * 1000 - 500), F0, parked, storeKey: STORE_KEY, livery };
  const { srv, port } = await serve({ pack, boot, onFrame });
  const browser = await chromium.launch({ headless: false, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--force-device-scale-factor=1', '--js-flags=--max-old-space-size=4096',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
    env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', LP_NUM_THREADS: process.env.LP_NUM_THREADS || '4' } });
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 });
  let crashed = null; page.on('crash', () => { crashed = 'page crashed'; }); browser.on('disconnected', () => { crashed = crashed || 'browser closed'; });
  page.on('pageerror', e => log('PAGEERR ' + String(e).slice(0, 300))); page.on('console', m => { const s = m.text(); if (m.type() === 'error' || /warn|fail|lost|^\[film\]/i.test(s) && !/swiftshader/i.test(s)) log('console ' + m.type() + ': ' + s.slice(0, 240)); });
  await page.route('**/*', r => { const u = r.request().url(); return u.startsWith(`http://127.0.0.1:${port}/`) || /^(data|blob):/.test(u) ? r.continue() : r.abort(); });
  const q = new URLSearchParams({ res: '1', fixedres: '1', b3d: 'near', ...params });
  await page.goto(`http://127.0.0.1:${port}/film.html?${q}`);
  const until = Date.now() + loadTimeout * 1000;
  for (;;) { const s = await page.evaluate(() => ({ e: window.__sfoError || null, r: !!window.__sfoReady })); if (s.e) throw new Error('app: ' + s.e.slice(0, 400)); if (s.r) break; if (crashed) throw new Error(crashed); if (Date.now() > until) throw new Error('load timeout'); await new Promise(r => setTimeout(r, 300)); }
  await page.evaluate(() => { SFO.qa.hideUI(true); const b = document.getElementById('replay-banner'); if (b) b.style.setProperty('display', 'none', 'important'); });
  return { page, browser, srv, port, el, P, state: () => crashed, delay,
    start: () => page.evaluate((d) => SFOFilm.start({ delay: d }), delay),
    close: async () => { try { await Promise.race([browser.close(), new Promise(r => setTimeout(r, 15000))]); } catch (e) { } srv.close(); srv.closeAllConnections && srv.closeAllConnections(); } };
}

// re-run this script under Xvfb and the shared render lock (one Chromium job at a time on this machine)
export function underLock(script, args, { lock = process.env.RENDER_LOCK || '/tmp/claude-0/s/335132543821/scratchpad/render.lock', log, screen = '2560x1440x24' } = {}) {
  const cmd = ['xvfb-run', '-a', '-s', `-screen 0 ${screen}`, process.execPath, script, ...args]; const full = lock && lock !== 'none' ? ['flock', '-o', lock, ...cmd] : cmd;
  return new Promise((res) => { const fd = log ? fs.openSync(log, 'a') : null; const p = spawn(full[0], full.slice(1), { stdio: ['ignore', fd ?? 'inherit', fd ?? 'inherit'], env: { ...process.env, CHROMIUM_KEEP_GL_SWITCHES: '1', LIBGL_ALWAYS_SOFTWARE: '1', LP_NUM_THREADS: process.env.LP_NUM_THREADS || '4' } }); p.on('exit', (c, s) => { if (fd != null) fs.closeSync(fd); res(c ?? (s ? 128 : 1)); }); });
}
