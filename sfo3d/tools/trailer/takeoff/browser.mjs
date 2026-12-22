// One browser session on the app with page.js in front: static server, launch, load, hand-over to the film clock.
// Used by film.mjs (render, probe, meter). Everything is local: requests to other hosts are refused.
import crypto from 'crypto'; import http from 'http'; import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url'; import { spawn } from 'child_process';

export const HERE = path.dirname(fileURLToPath(import.meta.url)); export const ROOT = path.resolve(HERE, '../../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm' };
/** Which app is this? {app: hash of everything the page is served from, id: that and the film's own page side}. Pictures of two versions do not
 *  belong into one shot, and a probe of another version may have other poses and buildings. */
let SCENE = null; export function scene() {
  if (SCENE) return SCENE; const H = crypto.createHash('sha256'), T = crypto.createHash('sha256'); const add = (h, f) => { h.update(path.relative(ROOT, f) + '\0'); h.update(fs.readFileSync(f)); };
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.isFile()) add(H, f); } };
  for (const d of ['data', 'js']) walk(path.join(ROOT, d)); for (const f of [THREE_MODULE, 'live3.html']) add(H, path.join(ROOT, f)); add(T, path.join(HERE, 'page.js')); T.update(filmThree()); add(T, path.join(ROOT, 'tools/build3/replay_shim.js'));
  const app = H.digest('hex').slice(0, 12); return (SCENE = { app, id: app + T.digest('hex').slice(0, 6) });
}
export const STORE_KEY = 'sfolive.parked.v4';               // js/live/traffic.js STORE_KEY

const THREE_MODULE = '/vendor/three/three.module.js';
// The served copy of three.js has one constant of the temporal anti-aliasing turned into a uniform: the weight of the current
// frame. page.js averages the first frames after a cut (or after a resumed chunk's lead-in) evenly, 1, 1/2, 1/3 ... 1/20, and
// then stays at the app's 0.05: with the constant alone the very first frame still made up 54 % of the picture 12 frames later.
export function filmThree() {
  const src = fs.readFileSync(path.join(ROOT, THREE_MODULE), 'utf8'); const U = /([\w$]+) as UniformNode[,}]/.exec(src), once = (re, what) => { const m = src.match(new RegExp(re, 'g')); if (!m || m.length !== 1) throw new Error('vendor/three changed: ' + what + ' was not found once'); return new RegExp(re).exec(src); };
  if (!U) throw new Error('vendor/three changed: no UniformNode'); const w = once('=([\\w$]+)\\(\\.05\\)\\.toVar\\(\\)', 'the TRAA weight'), v2 = once('this\\.velocityNode\\.load\\([\\w$]+\\)\\.xy\\.mul\\(([\\w$]+)\\(\\.5,-\\.5\\)\\)', 'the TRAA velocity')[1];
  const h = once('=([\\w$]+)\\.sample\\(([\\w$]+)\\),([\\w$]+)=[\\w$]+\\.sub\\(\\2\\)\\.mul\\(([\\w$]+)\\)\\.length\\(\\)\\.div\\(this\\.maxVelocityLength\\)', 'the TRAA history'), cr = `=globalThis.SFO_CATMULL(${h[1]},${h[2]},${v2}(${h[4]}),${v2})`;
  // One program for equal materials. three.js names uniform blocks after a running number, and two kinds of block are made anew all the time: the shadow
  // cascades (once per material) and the matrices of an instanced mesh (once per mesh). The sources then differ by that number only, and every material
  // becomes programs of its own: 352 instead of 122 at a gate, some 20 MB and a quarter of a second each in the software driver, 11 GB in all (the process was
  // killed for lack of memory). Here the cascades have a fixed name and instance matrices are vertex attributes. Same picture.
  const i1 = once('[\\w$]+\\*16\\*4<=[\\w$]+\\.getUniformBufferLimit\\(\\)(?=\\)[\\w$]+=[\\w$]+\\([\\w$]+\\.array,"mat4")', 'the instancing block'), i2 = once('Math\\.max\\([\\w$]+\\.count,1\\)\\*16\\*4>[\\w$]+\\.getUniformBufferLimit\\(\\)&&', 'the instancing update');
  // js/three/engine.js sets the pre-pass colour target to 8 bits before the motion vector target is made as its copy: motion then has steps of 1/255 of
  // the picture's half width (5 px at 2560) and nothing to the left or up, and a moving picture smears. The target gets its half floats back.
  const vt = once('=this\\.renderTarget\\.texture\\.clone\\(\\),([\\w$]+)\\.name=([\\w$]+),', 'the pass textures');
  // a mesh with several materials is drawn in several parts, and three.js forgets where the mesh was in the last frame after the first part: the rest gets no motion
  // of its own (an airliner in a tracking shot: wrong by the whole speed). Here the last place is kept per frame.
  const pm = once('update\\(\\{frameId:([\\w$]+),camera:[\\w$]+,object:([\\w$]+)\\}\\)\\{let ([\\w$]+)=([\\w$]+)\\(\\2\\);', 'the motion vectors');
  const b1 = once('`buffer\\$\\{([\\w$]+)\\.id\\}`', 'the block array name'), b2 = once('`NodeBuffer_\\$\\{([\\w$]+)\\.id\\}`', 'the block name');
  const head = `globalThis.SFO_CATMULL=${catmullRom.toString()};\nglobalThis.SFO_BLOCK=(n)=>n.bufferType==='vec4'&&n.bufferCount===3?'cascades':n.id;\nglobalThis.SFO_LAST=(${lastPlace.toString()})();\n`;
  return head + src.replace(pm[0], () => pm[0].replace(`=${pm[4]}(${pm[2]});`, `=globalThis.SFO_LAST(${pm[2]},${pm[1]});`)).replace(vt[0], () => vt[0] + `${vt[2]}==="velocity"&&(${vt[1]}.type=1016),`).replace(i1[0], () => '!1').replace(i2[0], () => '').replace(b1[0], () => '`buffer${globalThis.SFO_BLOCK(' + b1[1] + ')}`').replace(b2[0], () => '`NodeBuffer_${globalThis.SFO_BLOCK(' + b2[1] + ')}`').replace(w[0], () => `=(globalThis.SFO_TRAA_WEIGHT=new ${U[1]}(.05,"float")).toVar()`).replace(h[0], () => h[0].replace(`=${h[1]}.sample(${h[2]})`, () => cr));
}
function lastPlace() { const M = new WeakMap(); return (o, f) => { let d = M.get(o); if (!d) M.set(o, d = { f, was: o.matrixWorld.clone(), is: o.matrixWorld.clone() }); else if (d.f !== f) { d.f = f; d.was.copy(d.is); d.is.copy(o.matrixWorld); } return d.was; }; }
// history read with a Catmull-Rom filter (five bilinear taps, no corners) instead of a bilinear one: with a moving camera the
// history is resampled at every draw, and twenty bilinear steps are a blur of some two pixels (seen on cabin windows and fences)
function catmullRom(tex, uv, size, vec2) {
  const p = uv.mul(size), c = p.sub(0.5).floor().add(0.5).toVar(), f = p.sub(c).toVar(), f2 = f.mul(f).toVar(), f3 = f2.mul(f).toVar();
  const w0 = f2.sub(f3.add(f).mul(0.5)).toVar(), w1 = f3.mul(1.5).sub(f2.mul(2.5)).add(1).toVar(), w3 = f3.sub(f2).mul(0.5).toVar(), w2 = w0.add(w1).add(w3).oneMinus().toVar(), w12 = w1.add(w2).toVar();
  const t0 = c.sub(1).div(size).toVar(), t3 = c.add(2).div(size).toVar(), t12 = c.add(w2.div(w12)).div(size).toVar();
  const k = [w12.x.mul(w0.y), w0.x.mul(w12.y), w12.x.mul(w12.y), w3.x.mul(w12.y), w12.x.mul(w3.y)].map(q => q.toVar()), at = [vec2(t12.x, t0.y), vec2(t0.x, t12.y), t12, vec2(t3.x, t12.y), vec2(t12.x, t3.y)];
  let s = null, n = null; at.forEach((q, i) => { const v = tex.sample(q).mul(k[i]); s = s ? s.add(v) : v; n = n ? n.add(k[i]) : k[i]; }); return s.div(n).max(0).toVar();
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

// (in the page, only on request: what the picture's memory is made of) window.__gpu() -> MB of live textures, render targets and buffers, largest kinds first
function countGpu() {
  const G = WebGL2RenderingContext.prototype, T = new Map(), B = new Map(), R = new Map(); let unit = 0; const bt = new Map(), bb = new Map(); let rb = null;
  const bpp = { 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x8229: 1, 0x822B: 2, 0x822D: 2, 0x822E: 4, 0x822F: 4, 0x8230: 8, 0x8C3A: 4, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8059: 4, 0x8D62: 2 }; const nm = {}; for (const k in WebGL2RenderingContext) { const v = WebGL2RenderingContext[k]; if (typeof v === 'number' && v > 0x8000) nm[v] ??= k; }
  const w = (n, f) => { const o = G[n]; G[n] = function (...a) { f(this, a); return o.apply(this, a); }; }; const lv = (l) => (l > 1 ? 4 / 3 : 1), cur = (t) => bt.get(unit + ':' + t); const face = (t) => t === 0x8513 ? 6 : 1;
  w('activeTexture', (g, [u]) => { unit = u; }); w('bindTexture', (g, [t, x]) => { bt.set(unit + ':' + t, x); }); w('deleteTexture', (g, [x]) => { T.delete(x); }); w('bindBuffer', (g, [t, x]) => { bb.set(t, x); }); w('deleteBuffer', (g, [x]) => { B.delete(x); }); w('bindRenderbuffer', (g, [t, x]) => { rb = x; }); w('deleteRenderbuffer', (g, [x]) => { R.delete(x); });
  w('texStorage2D', (g, [t, l, f, W, H]) => { const x = cur(t); if (x) T.set(x, [W * H * (bpp[f] || 1) * lv(l) * face(t), `${W}x${H}${face(t) > 1 ? 'x6' : ''} ${nm[f] || f.toString(16)}`]); }); w('texStorage3D', (g, [t, l, f, W, H, D]) => { const x = cur(t); if (x) T.set(x, [W * H * D * (bpp[f] || 1) * lv(l), `${W}x${H}x${D} ${nm[f] || f.toString(16)}`]); });
  w('texImage2D', (g, a) => { const x = cur(a[0]); if (x && a.length > 6 && a[1] === 0) T.set(x, [a[3] * a[4] * (bpp[a[2]] || 4), `${a[3]}x${a[4]} ${nm[a[2]] || a[2].toString(16)}`]); }); w('bufferData', (g, [t, d]) => { const x = bb.get(t); if (x) B.set(x, [typeof d === 'number' ? d : d ? d.byteLength : 0, 'buffer ' + (nm[t] || t)]); });
  w('renderbufferStorage', (g, [t, f, W, H]) => { if (rb) R.set(rb, [W * H * (bpp[f] || 4), `rb ${W}x${H}`]); }); w('renderbufferStorageMultisample', (g, [t, n, f, W, H]) => { if (rb) R.set(rb, [n * W * H * (bpp[f] || 4), `rb ${W}x${H} x${n}`]); });
  window.__gpu = () => { const k = new Map(), sum = (M) => { let q = 0; for (const [b, n] of M.values()) { q += b; const e = k.get(n) || [0, 0]; e[0] += b; e[1]++; k.set(n, e); } return Math.round(q / 1048576); }; const o = { textures: sum(T), buffers: sum(B), renderbuffers: sum(R) }; o.top = [...k].sort((a, b) => b[1][0] - a[1][0]).slice(0, 14).map(([n, [b, c]]) => `${n}: ${c}, ${Math.round(b / 1048576)} MB`); return o; };
}
export async function open({ pack, F0, parked = null, params = {}, size = [640, 360], livery = 'auto', delay = 12, log = () => { }, onFrame = () => { }, loadTimeout = 900, count = false }) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/opt/node-tools/node_modules/playwright/index.mjs');
  const P = readPack(pack), t0 = Date.now(), el = () => +((Date.now() - t0) / 1000).toFixed(1);
  const boot = { epoch: Math.round(P.from * 1000 - 500), F0, parked, storeKey: STORE_KEY, livery };
  const { srv, port } = await serve({ pack, boot, onFrame });
  // nothing but this process can be reached (no request interception for that: it would carry every picture through the debugging protocol, 2 s each at 1440p)
  const browser = await chromium.launch({ headless: false, args: ['--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--force-device-scale-factor=1', '--js-flags=--max-old-space-size=4096 --expose-gc',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
    env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', LP_NUM_THREADS: process.env.LP_NUM_THREADS || '4', MESA_SHADER_CACHE_MAX_SIZE: process.env.MESA_SHADER_CACHE_MAX_SIZE || '3G' } });   // (compiled shaders are kept on disk between sessions: a new one costs up to 2.5 s)
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 }); if (count) await page.addInitScript(countGpu);
  let crashed = null; page.on('crash', () => { crashed = 'page crashed'; }); browser.on('disconnected', () => { crashed = crashed || 'browser closed'; });
  page.on('pageerror', e => log('PAGEERR ' + String(e).slice(0, 300))); page.on('console', m => { const s = m.text(); if (m.type() === 'error' || /warn|fail|lost|^\[film\]/i.test(s) && !/swiftshader|READ-usage/i.test(s)) log('console ' + m.type() + ': ' + s.slice(0, 240)); });
  const q = new URLSearchParams({ res: '1', fixedres: '1', b3d: 'near', ...params });
  await page.goto(`http://127.0.0.1:${port}/film.html?${q}`);
  const until = Date.now() + loadTimeout * 1000;
  for (;;) { const s = await page.evaluate(() => ({ e: window.__sfoError || null, r: !!window.__sfoReady })); if (s.e) throw new Error('app: ' + s.e.slice(0, 400)); if (s.r) break; if (crashed) throw new Error(crashed); if (Date.now() > until) throw new Error('load timeout'); await new Promise(r => setTimeout(r, 300)); }
  await page.evaluate(() => { SFO.qa.hideUI(true); const b = document.getElementById('replay-banner'); if (b) b.style.setProperty('display', 'none', 'important'); });
  return { page, browser, srv, port, el, P, state: () => crashed, delay,
    start: () => page.evaluate((d) => SFOFilm.start({ delay: d }), delay),
    close: async () => { try { await Promise.race([browser.close(), new Promise(r => setTimeout(r, 15000))]); } catch (e) { } srv.close(); srv.closeAllConnections && srv.closeAllConnections(); } };
}

// Re-run this script under Xvfb and the shared render lock (one Chromium job at a time on this machine). A session at a gate takes some 9 GB, and
// whoever is there when the memory runs out is killed: with less than MEM_NEED_MB free it gives the lock back and tries again half a minute later.
export async function underLock(script, args, { lock = process.env.RENDER_LOCK || '/tmp/claude-0/s/335132543821/scratchpad/render.lock', log, screen = '2560x1440x24', need = +(process.env.MEM_NEED_MB || 9000) } = {}) {
  const cmd = ['sh', '-c', 'a=$(awk \'/MemAvailable/{print int($2/1024)}\' /proc/meminfo); [ "$a" -ge "$0" ] || exit 77; exec "$@"', String(need), 'xvfb-run', '-a', '-s', `-screen 0 ${screen}`, process.execPath, script, ...args]; const full = lock && lock !== 'none' ? ['flock', '-o', lock, ...cmd] : cmd;
  const once = () => new Promise((res) => { const fd = log ? fs.openSync(log, 'a') : null; const p = spawn(full[0], full.slice(1), { detached: true, stdio: ['ignore', fd ?? 'inherit', fd ?? 'inherit'], env: { ...process.env, CHROMIUM_KEEP_GL_SWITCHES: '1', LIBGL_ALWAYS_SOFTWARE: '1', LP_NUM_THREADS: process.env.LP_NUM_THREADS || '4' } });
    // (its own process group: stopping this process stops the session, its browser and its X server too)
    const stop = () => { try { process.kill(-p.pid, 'SIGTERM'); } catch { /* gone */ } }, bye = () => { stop(); process.exit(143); }; process.once('SIGTERM', bye); process.once('SIGINT', bye); process.once('SIGHUP', bye);
    p.on('exit', (c, s) => { process.removeListener('SIGTERM', bye); process.removeListener('SIGINT', bye); process.removeListener('SIGHUP', bye); if (fd != null) fs.closeSync(fd); res(c ?? (s ? 128 : 1)); }); });
  for (let k = 0; ; k++) { const c = await once(); if (c !== 77) return c; if (k % 10 === 0) console.log(new Date().toISOString().slice(11, 19), `less than ${need} MB of memory free: waiting`); await new Promise(r => setTimeout(r, 30000)); }
}
