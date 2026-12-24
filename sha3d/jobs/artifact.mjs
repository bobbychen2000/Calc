// SHA Live 3D Phase 3 (package ART): checks of the page that runs inside Claude (docs/phase3/artifact.md). A script of its own, because livetest.mjs
// serves the repository and this must see the built files only:
//   node tools/live/build_artifact.mjs && SOFTGL=1 node jobs/artifact.mjs                          1280 x 720, every scene
//   SOFTGL=1 DEVICE='iPhone 15' SCENES=load,days node jobs/artifact.mjs                            also 'iPhone 15 landscape', or W= H=
// It plays the host: a page on one address with a bar of 48 px and, below it, a sandboxed frame on another address that holds the page in the host's
// skeleton (doctype, head, body), served with the host's file types (anything else is refused with 415, as .bin is there), its security policy and
// caching. Only the files of the manifest exist, no other name resolves, and every request is written down.
// Env: SITE (out/artifact), OUT (out/phase3/ART), PREFIX, QUALITY (preset as a stored setting; phones take low by themselves), THROTTLE=4 (CPU, the
//      frame's own thread), DELAY=150 (ms before the host answers a request), BAR (48), ROW=1 (a mock of the host's Share / Comment row, 200 x 36 px over the top right corner; for a page built with --row 48), QUIRKS=1 (without the doctype, as an emulator may
//      serve it), PICTURES=0
// SCENES: load    loads with a clean console and nothing refused; the snapshot; the simulated label; aircraft there; the day from its file; times and bytes
//         play    x10 for a while with drawing, x60 without; jumps forward and back
//         days    each recorded day from the menu of the time bar, from its file
//         card    a row of the list -> card; Follow keeps the aircraft in the middle
//         ui      nothing covers another control; the frame made lower; with ROW=1 nothing lies under the host's row
//         reload  Settings: quality and traffic with storage; again with storage that throws
//         noreload  the same when the frame cannot be loaded again
//         missing a module or one of the data scripts does not arrive: the cover says which one, and stays
//         busy    the day file comes while the page is blocked for 10 s: it is used all the same (a slow phone, made repeatable; THROTTLE=4 DELAY=150 SCENES=load is the real thing)
//         gone    the server refuses everything after the start: another day and another runway rule still work
//         compare the scene of the page beside that of live.html, and how far they differ
//         picture one sharp picture: VIEW=t2 | stand:233, TIME=12:15 (not among the default scenes)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(HERE, '..'), REPO = path.resolve(APP, '..');
const E = process.env, req = createRequire(import.meta.url); const { chromium, devices } = req(E.PLAYWRIGHT_MODULE || 'playwright');
const SITE = path.resolve(E.SITE || path.join(APP, 'out/artifact')), OUT = path.resolve(E.OUT || path.join(APP, 'out/phase3/ART')); fs.mkdirSync(OUT, { recursive: true });
const DEV = E.DEVICE ? devices[E.DEVICE] : null; if (E.DEVICE && !DEV) { console.error('unknown DEVICE ' + E.DEVICE); process.exit(2); }
const W = +(E.W || (DEV ? DEV.viewport.width : 1280)), H = +(E.H || (DEV ? DEV.viewport.height : 720)), BAR = +(E.BAR || 48), THROTTLE = +(E.THROTTLE || 1), DELAY = +(E.DELAY || 0);
const TAG = E.PREFIX || 'artifact_' + (E.DEVICE ? E.DEVICE.replace(/\W+/g, '_').toLowerCase() : `${W}x${H}`); const phone = W <= 760 || (H <= 480 && W > H);
const scenes = (E.SCENES || 'load,play,days,card,ui,reload,noreload,missing,busy,gone,compare').split(',');
const manifest = JSON.parse(fs.readFileSync(path.join(SITE, 'manifest.json'), 'utf8')), known = new Map(manifest.list.map(f => [f.path, f]));
const res = []; const ok = (name, cond, detail = '') => { res.push([name, !!cond]); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail !== '' ? ': ' + detail : ''}`); return !!cond; };

// ---------------------------------------------------------------- the host
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.csv': 'text/csv; charset=utf-8' };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' blob:; worker-src 'self' blob:; form-action 'self'; frame-src 'self' blob: data:; object-src 'none'; base-uri 'self'; sandbox allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups";
const SKELETON = ['<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>', '</body></html>'];
const log = []; let closed = false, drop = null, port = 0; const FRAME = 'page.localhost';
const hostPage = (q) => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>host</title><style>html,body{margin:0;height:100%;overflow:hidden}header{height:${BAR}px;background:#fff;font:14px/${BAR}px system-ui;padding-left:16px}iframe{display:block;border:0;width:100%;height:calc(100% - ${BAR}px)}</style>${BAR ? '<header>host bar</header>' : ''}<iframe src="http://${FRAME}:${port}/_f/v1/${q}" sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock" allow="fullscreen; clipboard-write"></iframe>`;
const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), host = (q.headers.host || '').split(':')[0]; const end = (code, type, body, h = {}) => { const send = () => { r.writeHead(code, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...h }); r.end(body); }; if (DELAY && host === FRAME) setTimeout(send, DELAY); else send(); };
  if (host === 'localhost' && u.pathname === '/') return end(200, TYPES['.html'], hostPage(u.search));
  if (host !== FRAME || !u.pathname.startsWith('/_f/v1/')) { if (u.pathname === '/favicon.ico') return end(204, 'text/plain', ''); log.push({ t: Date.now(), path: host + u.pathname, status: 404, bytes: 0 }); return end(404, 'text/plain', 'no'); }
  const p = decodeURIComponent(u.pathname.slice('/_f/v1/'.length)) || 'index.html', f = known.get(p), type = TYPES[path.extname(p)]; const code = closed ? 403 : !f || p === drop ? 404 : !type ? 415 : 200; let body = Buffer.alloc(0);
  if (code === 200) { body = fs.readFileSync(path.join(SITE, 'site', p)); if (p === 'index.html') body = Buffer.concat(E.QUIRKS ? [body] : [Buffer.from(SKELETON[0]), body, Buffer.from(SKELETON[1])]); }
  log.push({ t: Date.now(), path: p, status: code, bytes: body.length }); end(code, code === 200 ? type : 'text/plain', body, { 'Content-Security-Policy': CSP, 'Cache-Control': 'private, no-cache, no-transform', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer' });
});
await new Promise(r => server.listen(0, '127.0.0.1', r)); port = server.address().port;

// ---------------------------------------------------------------- browser
const gpu = E.SWS ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : E.SOFTGL ? ['--use-gl=angle', '--use-angle=gl-egl'] : [];
const browser = await chromium.launch({ args: [...gpu, '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-gpu-process-crash-limit', '--host-resolver-rules=MAP *.localhost 127.0.0.1, MAP localhost 127.0.0.1, MAP 127.0.0.1 127.0.0.1, MAP * ~NOTFOUND'], env: E.SOFTGL ? { ...E, LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'llvmpipe', LP_NUM_THREADS: E.LP_NUM_THREADS || '4' } : E });
const ctxOpts = { ...(DEV || {}), defaultBrowserType: undefined, viewport: { width: W, height: H }, deviceScaleFactor: +(E.DPR || 1) };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let page = null, ctx = null, con = [], outside = [], t0 = 0;
const frame = () => page.frames().find(f => f.url().startsWith(`http://${FRAME}:${port}/_f/`));
const NOISE = /GPU stall|GL Driver|Automatic fallback/;
/** the page opened as the host would; q: '' as there, '?fixedres=1' for pictures */
async function open({ q = '', init = null, quality = E.QUALITY || null, wait = 'settled' } = {}) {
  if (ctx) await ctx.close(); ctx = await browser.newContext(ctxOpts); page = await ctx.newPage(); page.setDefaultTimeout(0); con = []; outside = []; log.length = 0; closed = false;
  page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !NOISE.test(m.text())) con.push(m.type() + ': ' + m.text().slice(0, 300)); }); page.on('pageerror', e => con.push('pageerror: ' + String(e.stack || e).slice(0, 300)));
  page.on('request', r => { const u = new URL(r.url()); if (/^(data|blob):$/.test(u.protocol)) return; if (!(u.port === String(port) && (u.hostname === FRAME || u.hostname === 'localhost'))) outside.push(r.url().slice(0, 120)); });
  if (quality) await page.addInitScript((v) => { try { if (localStorage.getItem('shalive.quality') == null) localStorage.setItem('shalive.quality', JSON.stringify(v)); } catch (e) { } }, quality);
  await page.addInitScript(() => { window.__marks = {}; const tick = () => { const m = window.__marks, now = performance.now(); if (!m.cover && document.getElementById('boot')) m.cover = now; if (!m.app && document.getElementById('loading')) m.app = now; if (!m.ready && window.__shaReady) m.ready = now; const T = window.SHA && window.SHA.traffic; if (T) { const i = T.info(); if (i.firstDrawMs && !m.first) m.first = i.firstDrawMs; if (i.firstAllMs && !m.all) m.all = i.firstAllMs; } if (!(m.ready && m.all)) setTimeout(tick, 50); }; tick(); });
  if (init) await page.addInitScript(init); t0 = Date.now(); await page.goto(`http://localhost:${port}/${q}`, { waitUntil: 'commit' });
  if (THROTTLE > 1) { while (!frame()) await sleep(20); const s = await ctx.newCDPSession(frame()).catch(() => ctx.newCDPSession(page)); await s.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }); }
  if (wait) await up(wait);
}
const evalF = (f, a) => frame().evaluate(f, a);
/** until the page is up: 'ready' (scene) or 'settled' (every aircraft of the view as it should look) */
async function up(what = 'settled', max = 240000) {
  for (const a = Date.now(); ;) {
    let s = null; try { s = await evalF(() => ({ r: !!window.__shaReady, e: window.__shaError || null, s: !!(window.SHA && SHA.traffic ? SHA.traffic.settled() : window.__shaReady) })); } catch (e) { }
    if (s && s.e) throw new Error('the page did not start: ' + s.e.slice(0, 300)); if (s && s.r && (what === 'ready' || s.s)) break; if (Date.now() - a > max) throw new Error('the page is not ' + what + ' after ' + max / 1000 + ' s'); await sleep(150);
  }
}
/** software rendering takes about a second a frame: between the pictures the frames run without drawing */
const draw = (on) => evalF((on) => { const R = SHA.R; if (!R.__r) { R.__r = R.render; R.render = function (fr, cam, ...a) { if (window.__skip) { this.curCam = this.computeCamera(cam); return; } return R.__r.call(this, fr, cam, ...a); }; } window.__skip = !on; }, on);
const frames = (n) => evalF((n) => new Promise(r => { let k = 0; const f = () => { if (++k > n) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n);
const shot = async (name) => { if (E.PICTURES === '0') return null; const id = await evalF(() => (SHA.traffic ? SHA.traffic.identity : 'none')); if (id !== 'none') throw new Error('picture refused: identities on the page'); await draw(true); await frames(3); const f = path.join(OUT, `${TAG}_${name}.png`); await page.screenshot({ path: f }); await draw(false); console.log('picture', path.relative(process.cwd(), f)); return f; };
const clean = (what) => { const bad = log.filter(l => l.status >= 400); ok(`${what}: clean console, no request refused, none to another address`, !con.length && !bad.length && !outside.length, [...con, ...bad.map(l => `${l.status} ${l.path}`), ...outside.map(u => 'outside ' + u)].slice(0, 6).join(' | ') || `${log.length} requests, ${new Set(log.map(l => l.path)).size} files`); };
const info = () => evalF(() => { const i = SHA.traffic.info(); return { day: i.day, t: i.t, speed: i.speed, mode: i.mode, n: i.aircraft, source: i.host.source, notes: i.host.notes, err: i.error, id: i.identity, list: +document.querySelector('#panel [data-tab="all"] b').textContent, sim: SHA.sim.stateAt(SHA.traffic.t()).aircraft.length }; });
const kB = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : Math.round(n / 1e3) + ' kB');

const S = {
  async load() {
    await open(); const t1 = Date.now(), a = await info(), look = await evalF(() => { const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; const sim = [...document.querySelectorAll('#status, #timebar .tb-sim')].filter(vis).map(e => e.innerText.replace(/\s+/g, ' ').trim()); return { title: document.title, compat: document.compatMode, size: [innerWidth, innerHeight], search: location.search, q: SHA.quality.name, sim, boot: !!document.getElementById('boot'), mode: SHA.mode, relay: SHA.cfg.relay, scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] }; });
    console.log('page', JSON.stringify(look)); clean('start');
    ok('opens in the snapshot, paused, without a relay, and says that the traffic is simulated', look.mode === 'snapshot' && !look.relay && a.mode === 'snapshot' && a.speed === 0 && a.id === 'none' && /Snapshot/.test(look.sim.join()) && /simulated/i.test(look.sim.join()) && !look.boot, look.sim.join(' / '));
    ok('the traffic is there, from the day file', a.n > 40 && a.list === a.sim && a.n === a.sim && a.source === 'file' && !a.notes.length && !a.err, `${a.n} aircraft, list ${a.list}, simulator ${a.sim}, source ${a.source}${a.notes.length ? ', ' + a.notes.join('; ') : ''}`);
    ok('fills its frame without scrolling', look.scroll[0] <= look.size[0] && look.scroll[1] <= look.size[1], `${look.scroll} in ${look.size}`);
    for (let i = 0; i < 100 && !(await evalF(() => SHA.traffic.info().firstAllMs)); i++) await sleep(200); const M = await evalF(() => { const i = SHA.traffic.info(); return { ...window.__marks, first: i.firstDrawMs, all: i.firstAllMs }; }), t = (ms) => (ms ? (ms / 1000).toFixed(1) + ' s' : 'not told'), upTo = (ms) => { const start = log.find(l => l.path === 'index.html').t, L = log.filter(l => l.t <= start + ms && l.status === 200), once = new Map(L.map(l => [l.path, l.bytes])); return `${once.size} files, ${kB([...once.values()].reduce((x, y) => x + y, 0))}`; };
    console.log(`TIMES from open (quality ${look.q}${THROTTLE > 1 ? `, CPU ${THROTTLE}x slower` : ''}${DELAY ? `, ${DELAY} ms a request` : ''}): cover ${t(M.cover)}, program running ${t(M.app)}, first picture ${t(M.ready)} (${upTo(M.ready)}), first aircraft ${t(M.first)}, all aircraft ${t(M.all)}, settled ${t(t1 - t0)} (${upTo(1e9)})`);
    await draw(true); const g = await evalF(() => new Promise(r => { const T = SHA.traffic, a = T.t(), w = performance.now(), pos = () => [...T.aircraft().values()].filter(x => x.ac).map(x => x.ac.pos[0] + x.ac.pos[2]); const p0 = pos(); document.querySelector('#timebar .tb-play').click(); const f = () => { const p = pos(); const n = p.filter((x, i) => Math.abs(x - p0[i]) > 0.01).length; if (n > 2 || performance.now() - w > 20000) r({ n, ms: performance.now() - w, dt: T.t() - a }); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
    ok('Play: the traffic moves', g.n > 2, `${g.n} aircraft moved, ${(g.ms / 1000).toFixed(1)} s after the tap`); await evalF(() => document.querySelector('#timebar .tb-play').click()); await draw(false); await sleep(1500); await shot('start'); clean('after the first play');
  },
  async play() {
    if (!page) await open(); await draw(true); const run = async (k, ms) => { const a = (await info()).t, w = Date.now(); await evalF((k) => { const T = document.querySelector('#timebar'); T.querySelector(`[data-k="${k}"]`).click(); if (SHA.traffic.clock.speed === 0) T.querySelector('.tb-play').click(); }, k); await sleep(ms); await evalF(() => SHA.traffic.clock.setSpeed(0)); const real = Date.now() - w; await frames(2); await sleep(700); const i = await info(); return { dt: (i.t - a) / 1000, real: real / 1000, i }; };   // (stopped first: list and simulator are compared at one instant)
    const a = await run(10, 25000); ok('plays x10 with drawing', a.dt > 100 && a.i.source === 'file' && !a.i.err && a.i.n === a.i.sim, `${a.dt.toFixed(0)} s of traffic in ${a.real.toFixed(0)} s, ${a.i.n} aircraft, simulator ${a.i.sim}`);
    await draw(false); const b = await run(60, 15000); ok('plays x60', b.dt > 400 && !b.i.err && b.i.n === b.i.sim, `${b.dt.toFixed(0)} s of traffic in ${b.real.toFixed(0)} s, ${b.i.n} aircraft`);
    for (const [name, h] of [['21:00', 17], ['07:30', 3.5], ['12:15', 8.25]]) { await evalF(([h]) => { const r = document.querySelector('#timebar input[type=range]'); r.value = String(Math.round(h * 60)); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, [h]); await sleep(600); await up(); await sleep(700); const i = await info(); const lt = new Date(i.t + 8 * 3600e3).toISOString().slice(11, 16); ok(`jump to ${name} with the slider`, lt === name && i.n === i.sim && i.list === i.sim, `${lt}, ${i.n} aircraft`); }
    clean('play and jumps');
  },
  async days() {
    if (!page) await open(); await draw(false); const L = await evalF(() => [...document.querySelectorAll('#timebar select option')].map(o => [o.value, o.textContent])); ok('the menu offers the recorded days and no other', L.map(x => x[0]).sort().join() === manifest.days.slice().sort().join(), L.map(x => x[1]).join(', '));
    for (const d of [...manifest.days.filter(x => x !== '2026-11-20'), '2026-11-20']) { const w = Date.now(); await evalF((d) => { const s = document.querySelector('#timebar select'); s.value = d; s.dispatchEvent(new Event('change', { bubbles: true })); }, d); await sleep(200); await up(); await sleep(700); const i = await info(); const wx = await evalF(() => document.querySelector('#note .nx').textContent.split('\n').slice(0, 2).join(' / ').slice(0, 120));
      const need = await evalF(async () => { const m = (f) => import(new URL(f, location.href).href), [F, T, L, K] = [await m('js/aircraft/fit.js'), await m('js/aircraft/types.js'), await m('js/aircraft/liveries.js'), await m('js/live/lookup.js')]; const U = new Set();
        for (const x of SHA.sim.plan.movements) { const M = F.typeForIcao(x.model) || F.typeForIcao(x.icao) || F.typeForIcao('A320'), t = x.typeKey && T.TYPES[x.typeKey] ? x.typeKey : M.t; if (!M.m) continue; U.add(window.SHA_MODEL_BASE + M.m + window.SHA_MODEL_EXT); const b = K.liveryForAirline(x.airline || null, null, null, x.icao).brand; for (const r of Object.values(L.liverySteps())) { const f = (b && L.liveryTextureFor(b, M.m, t, r)) || L.neutralTextureFor(M.m, t, r); if (f) U.add(f.url); } } return [...U]; });
      const none = need.filter(u => !known.has(u)); ok(`day ${d}: its ${need.length} models and textures are in the page`, need.length > 5 && !none.length, none.join());
      ok(`day ${d} from its file`, i.day === d && i.source === 'file' && !i.notes.length && !i.err && i.n > 0 && i.n === i.sim && i.id === 'none', `${i.n} aircraft after ${((Date.now() - w) / 1000).toFixed(1)} s, ${i.source}${i.notes.length ? ' ' + i.notes.join('; ') : ''}; ${wx}`); }
    // every model and texture that an aircraft of the last day shown can ask for, worked out by the page's own modules (the build works it out from the plans of all days)
clean('five days');
  },
  async card() {
    if (!page) await open(); await draw(false); await evalF(() => { SHA.traffic.clock.setSpeed(0); }); if (phone) { await evalF(() => document.querySelector('#panel [data-tab="arr"]').click()); await sleep(400); }
    const row = await evalF(() => { const r = [...document.querySelectorAll('#list [data-hex]')]; const m = r.find(e => /Taxi|Final|Approach|Landing/i.test(e.textContent)) || r[0]; if (!m) return null; const b = m.getBoundingClientRect(); return { hex: m.dataset.hex, text: m.innerText.replace(/\s+/g, ' ').slice(0, 80), x: b.left + b.width / 2, y: b.top + Math.min(b.height / 2, 20) }; });
    if (!ok('the list has a moving aircraft', row, row && row.text)) return; if (DEV && DEV.hasTouch) await page.touchscreen.tap(row.x, row.y + BAR); else await page.mouse.click(row.x, row.y + BAR); await sleep(1200);
    const c = await evalF(() => { const e = document.getElementById('card'), b = e.getBoundingClientRect(); return { open: !e.hidden, text: e.innerText.replace(/\s+/g, ' ').slice(0, 260), box: [b.left, b.top, b.right, b.bottom].map(Math.round), win: [innerWidth, innerHeight], sel: SHA.traffic.selected ? SHA.traffic.selected() : null }; });
    ok('a tap on a row opens the card inside the frame', c.open && c.box[0] >= 0 && c.box[2] <= c.win[0] && c.box[3] <= c.win[1] && /inf/i.test(c.text), c.text.slice(0, 160)); await shot('card');
    await evalF(() => { const b = [...document.querySelectorAll('#card button[data-act]')].find(b => b.dataset.act === 'follow'); b.click(); SHA.traffic.clock.setSpeed(10); }); await sleep(9000);
    const f = await evalF((id) => { const r = SHA.traffic.aircraft().get(id), t = SHA.rig.target; return { mode: SHA.rig.mode, d: r && r.ac ? Math.hypot(r.ac.pos[0] - t[0], r.ac.pos[2] - t[2]) : null, on: !!document.querySelector('#card button[data-act="follow"].on, #card button[data-act="follow"][aria-pressed="true"]') }; }, row.hex);
    ok('Follow: the camera stays on the aircraft at x10', f.mode === 'follow' && f.d != null && f.d < 45, `camera target ${f.d == null ? '-' : f.d.toFixed(0)} m from the main gear`); await evalF(() => SHA.traffic.clock.setSpeed(0)); await sleep(800); await shot('follow'); await evalF(() => { const b = document.querySelector('#card button[data-act="close"]'); if (b) b.click(); }); clean('card and follow');
  },
  async ui() {
    if (!page) await open(); await draw(false); await evalF(() => { document.querySelector('#panel').classList.contains('open') && SHA.qa.sheet('peek'); SHA.view('overview'); });
    const over = () => evalF((ROW) => {   // boxes of the controls: what lies under another box, outside the frame, or under the host's row
      const vis = (e) => { if (!e || e.hidden || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return b.width && b.height ? b : null; };
      const N = { brand: '#top .brand', pill: '#status', clock: '#clock', views: '#views', panel: '#panel', time: '#timebar', legend: '#legendbox', credits: '#attrib' }; const B = {}; for (const k in N) { const b = vis(document.querySelector(N[k])); if (b) B[k] = [b.left, b.top, b.right, b.bottom].map(Math.round); } const K = Object.keys(B), hit = [];
      const cut = (a, b) => [Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])];
      for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) { const [x, y] = cut(B[K[i]], B[K[j]]); if (x > 2 && y > 2) hit.push(`${K[i]} + ${K[j]} ${x}x${y}`); }
      for (const k of K) { const b = B[k]; if (b[0] < 0 || b[1] < 0 || b[2] > innerWidth + 1 || (b[3] > innerHeight + 1 && k !== 'panel')) hit.push(k + ' outside the frame ' + b); if (ROW) { const r = [innerWidth - 216, 0, innerWidth, 48], [x, y] = cut(b, r); if (x > 0 && y > 0) hit.push(`${k} under the host's row ${x}x${y}`); } }
      return { hit, B, size: [innerWidth, innerHeight] };
    }, !!E.ROW);
    if (E.ROW) await page.evaluate((bar) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;right:8px;top:${bar + 8}px;width:200px;height:36px;border-radius:18px;background:#fffd;color:#222;font:14px/36px system-ui;text-align:center;pointer-events:none`; d.textContent = 'Comment   Share (mock)'; document.body.appendChild(d); }, BAR);
    const sizes = DEV ? [[W, H], [W, H - 90]] : [[W, H], [1600, 900], [1440, 900], [1024, 640], [820, 700], [700, 800]];
    for (const [w, h] of sizes) { await page.setViewportSize({ width: w, height: h }); await sleep(900); const r = await over(); ok(`${w} x ${h - BAR} px: controls clear of each other${E.ROW ? ' and of the host\'s row' : ''}`, !r.hit.length, r.hit.join('; ') || 'views ' + r.B.views); }
    await page.setViewportSize({ width: W, height: H }); await sleep(700); await evalF(() => SHA.qa.openSettings(true)); await sleep(300); const p = await evalF(() => { const e = document.getElementById('settings'), b = e.getBoundingClientRect(); return { sw: e.scrollWidth - e.clientWidth, box: [b.left, b.top, b.right, b.bottom].map(Math.round), win: [innerWidth, innerHeight] }; });
    ok('Settings fits its box and the frame', p.sw <= 0 && p.box[0] >= 0 && p.box[2] <= p.win[0] && p.box[3] <= p.win[1], `box ${p.box}, ${p.sw} px wider inside`); await shot('settings'); await evalF(() => SHA.qa.openSettings(false));
    const T = await evalF(() => ({ about: document.getElementById('about').textContent, legend: document.getElementById('legend').textContent, title: document.title, off: ['others', 'repflights'].every(k => !document.querySelector(`[data-set="${k}"]`).closest('label').getClientRects().length) }));
    ok('About and legend name nothing that this page does not have (relay, web fonts, flights observed elsewhere), and no phase of the project; Settings does not offer them', !/relay|Barlow|Plex Mono|obs elsewhere|Phase \d/i.test(T.about + T.legend) && T.off && T.title === manifest.title, (/.{40}(relay|Barlow|Plex Mono|obs elsewhere|Phase \d).{20}/i.exec(T.about + T.legend) || [T.title])[0]); if (E.ROW) await shot('row'); clean('layout');
  },
  async reload() {
    const pick = (k, v) => evalF(([k, v]) => { const e = document.querySelector(`[data-set="${k}"]`); if (e.type === 'checkbox') e.checked = v; else e.value = v; window.__old = true; setTimeout(() => e.dispatchEvent(new Event('change', { bubbles: true })), 30); }, [k, v]).then(async () => { for (let i = 0; i < 100; i++) { await sleep(100); try { if (!(await evalF(() => window.__old))) break; } catch (e) { } } await up('ready'); return evalF(() => ({ again: !window.__old, q: SHA.quality.name, traffic: !!SHA.traffic, search: location.search, box: document.querySelector('[data-set="traffic"]').checked, sel: document.querySelector('[data-set="quality"]').value })); });
    const throwing = () => { const no = { get() { throw new DOMException('denied', 'SecurityError'); } }; Object.defineProperty(window, 'localStorage', no); Object.defineProperty(window, 'sessionStorage', no); };
    for (const [name, init] of [['storage works', null], ['storage throws', throwing]]) {
      await open({ init, quality: init ? null : 'low', wait: 'ready' }); const q0 = await evalF(() => SHA.quality.name), want = q0 === 'low' ? 'medium' : 'low';
      const a = await pick('quality', want); ok(`${name}: another quality starts the page again with it`, a.again && a.q === want, JSON.stringify(a));
      const b = await pick('traffic', false); ok(`${name}: traffic off`, b.again && !b.traffic && !b.box && b.q === want, JSON.stringify(b)); const c = await pick('traffic', true); ok(`${name}: traffic on again`, c.again && c.traffic && c.q === want, JSON.stringify(c)); clean(name);
    }
  },
  async noreload() {   // a frame that ignores location.reload: the page has to say what happens
    await open({ wait: 'ready' }); await draw(false);
    const r = await evalF(() => new Promise(done => { if (!window.SHA.reload) return done({ no: 'the app has no replaceable reload' }); window.SHA.reload.now = () => { }; const e = document.querySelector('[data-set="quality"]'); e.value = e.value === 'medium' ? 'low' : 'medium'; e.dispatchEvent(new Event('change', { bubbles: true })); setTimeout(() => { const t = document.getElementById('toast'); done({ hidden: t.hidden, text: t.textContent }); }, 4000); }));
    ok('a frame that cannot be loaded again: the page says when the setting applies', !r.no && !r.hidden && /open/i.test(r.text || ''), JSON.stringify(r));
  },
  async gone() {   // the host's permission for the files can end while the page is open
    await open({ wait: 'ready' }); await up(); await draw(false); closed = true; await evalF(() => { const s = document.querySelector('#timebar select'); s.value = '2026-11-12'; s.dispatchEvent(new Event('change', { bubbles: true })); }); const w = Date.now(); await sleep(300); await up(); const i = await info();
    ok('no file can be loaded any more: another day is decided on the page itself', i.day === '2026-11-12' && i.n > 0 && i.n === i.sim && !i.err, `${i.n} aircraft after ${((Date.now() - w) / 1000).toFixed(1)} s, source ${i.source}; ${i.notes.join('; ').slice(0, 200)}`); closed = false;
    await evalF(() => { const e = document.querySelector('[data-set="rwyrule"]'); e.value = 'intowind'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300); await up(); const j = await info(); ok('the other runway rule (no day file fits it)', j.n > 0 && j.n === j.sim && !j.err && j.source !== 'file', `source ${j.source}`);
  },
  async missing() {   // a file that does not arrive while the page starts. The program goes on below the cover, so it is watched until the scene is there
    for (const f of ['js/live/shell.js', 'data/sha_airport.js', 'data/sha_sim_inputs.js']) {
      drop = f; await open({ wait: null }); let c = null, up = false; const read = () => evalF(() => ({ c: document.getElementById('boot') ? document.getElementById('boot').innerText.replace(/\s+/g, ' ') : null, up: !!window.__shaReady })).then(r => { c = r.c; up = r.up; }, () => { });
      for (const w = Date.now(); Date.now() - w < 20000 && !/did not load/.test(c || '');) { await sleep(200); await read(); } for (const w = Date.now(); f.startsWith('data/') && Date.now() - w < 60000 && !up;) { await sleep(250); await read(); } await sleep(500); await read(); drop = null;
      ok(`${f} does not arrive: the cover names it and stays`, (c || '').includes('did not load: ' + f), JSON.stringify(c) + (up ? ', scene ready below it' : ''));
    }
    if (E.PICTURES !== '0') await page.screenshot({ path: path.join(OUT, `${TAG}_missing.png`) });
  },
  async busy() {   // the page asks for the day file and is then blocked for longer than any limit for a file, as a slow phone is while it builds the scene
    await open({ init: () => { const f = window.fetch; window.fetch = (u, o) => { const p = f(u, o); if (/sha_sim_days/.test(String(u && u.url || u)) && !window.__block) { window.__block = true; setTimeout(() => { const a = performance.now(); while (performance.now() - a < 10000); }, 0); } return p; }; } });
    const i = await info(), r = await evalF(() => { const e = performance.getEntriesByType('resource').find(e => /sha_sim_days/.test(e.name)); return { blocked: !!window.__block, took: e && Math.round(e.responseEnd - e.startTime) }; }); ok('the day file is used although the page was blocked for 10 s when it came', r.blocked && i.source === 'file' && !i.notes.length && i.n === i.sim, `source ${i.source}${i.notes.length ? ', ' + i.notes.join('; ') : ''}; the file took ${r.took} ms`); clean('busy');
  },
  async picture() {   // a sharp picture (the resolution does not follow the frame time): VIEW=t2 or stand:233, TIME=07:30 (of the day the page opens with)
    await open({ q: '?fixedres=1' }); await draw(false); const [v, n] = (E.VIEW || 't2').split(':'), [h, m] = (E.TIME || '12:15').split(':').map(Number);
    await evalF(([v, n, min]) => { if (min !== 495) { const r = document.querySelector('#timebar input[type=range]'); r.value = String(min); r.dispatchEvent(new Event('change', { bubbles: true })); } if (n) SHA.qa.stand(n, 95, 1, 20); else SHA.qa.view(v); }, [v, n, ((h + 20) % 24) * 60 + m]); await sleep(2500); await up(); await sleep(6000); await shot('picture'); clean('picture');
  },
  async compare() {   // the page beside live.html in a window of the frame's size: same instant, view, tier and texture size, fixed resolution. Twice each: what one of them still changes by itself is not a difference between the two
    const VIEW = E.VIEW || 't2', q = phone ? 'low' : 'high', types = { ...TYPES, '.sfom': 'application/octet-stream' }; const s2 = http.createServer((q, r) => { const p = path.posix.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)), f = path.join(REPO, p); if (/(^|\/)refs(\/|$)/i.test(p) || !f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }); await new Promise(r => s2.listen(0, '127.0.0.1', r));
    const view = (v) => { SHA.qa.view(v); }, fr = (n) => new Promise(r => { let k = 0; const f = () => { if (++k > n) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), hide = (on) => { SHA.qa.hideUI(on); let e = document.getElementById('job-style'); if (!e) { e = document.createElement('style'); e.id = 'job-style'; document.head.appendChild(e); } e.textContent = on ? '#app > :not(canvas) { visibility: hidden !important; }' : ''; };
    const take = async (ev, settle, pic, name) => { await ev(view, VIEW); await sleep(1500); await settle(); const L = []; for (const k of [0, 1]) { if (k) await sleep(6000); await ev(hide, true); await ev(fr, 6); L.push(await pic({})); await ev(hide, false); } await ev(fr, 3); await pic({ path: path.join(OUT, `${TAG}_compare_${name}.png`) }); return L; };
    await open({ q: '?fixedres=1&quality=' + q }); const el = await page.$('iframe'); const A = await take(evalF, async () => { await up(); await draw(true); }, (o) => el.screenshot(o), 'page');
    const c2 = await browser.newContext({ ...ctxOpts, viewport: { width: W, height: H - BAR } }), p2 = await c2.newPage(); p2.setDefaultTimeout(0); await ctx.close(); ctx = null; await p2.addInitScript(() => { window.SHA_LIVERY_NEAR = 'mid'; }); await p2.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' })); await p2.goto(`http://127.0.0.1:${s2.address().port}/${path.relative(REPO, APP)}/live.html?mode=snapshot&fixedres=1&quality=${q}`);
    const settled = () => p2.waitForFunction(() => window.__shaReady && SHA.traffic && SHA.traffic.settled(), null, { polling: 250 }); await settled(); const B = await take((f, a) => p2.evaluate(f, a), settled, (o) => p2.screenshot(o), 'live');
    const diff = (a, b) => p2.evaluate(async ([a, b]) => { const px = async (s) => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); }; const [x, y] = [await px(a), await px(b)]; if (x.width !== y.width || x.height !== y.height) return { size: [x.width, x.height, y.width, y.height] }; let max = 0, n = 0, n8 = 0; const N = x.width * x.height; for (let i = 0; i < N; i++) { let m = 0; for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(x.data[i * 4 + k] - y.data[i * 4 + k])); if (m) n++; if (m > 8) n8++; if (m > max) max = m; } return { px: N, differ: n, over8: n8, max }; }, [a.toString('base64'), b.toString('base64')]);
    [A, B].forEach((L, i) => L.forEach((b, k) => fs.writeFileSync(path.join(OUT, `${TAG}_scene_${i ? 'live' : 'page'}_${k}.png`), b)));
    const d = await diff(A[1], B[1]), a2 = await diff(A[0], A[1]), b2 = await diff(B[0], B[1]); console.log(`by itself in 6 s: page ${JSON.stringify(a2)}, live.html ${JSON.stringify(b2)}`);
    ok('the scene is the one of live.html', d.px && d.over8 <= Math.max(0.002 * d.px, a2.over8 || 0, b2.over8 || 0), `${VIEW}, ${q}: ${JSON.stringify(d)}, at most what each of them changes by itself (people, cars and lamps move on)`); await c2.close(); s2.close();
  },
};
try { for (const s of scenes) { if (!S[s]) throw new Error('no scene ' + s); const a = Date.now(); await S[s](); console.log(`-- ${s} ${((Date.now() - a) / 1000).toFixed(0)} s`); } } catch (e) { ok('the job ran to its end', false, String(e && e.stack || e).slice(0, 600)); if (con.length) console.log('console: ' + con.slice(0, 8).join(' | ')); }
const bad = res.filter(r => !r[1]).length; console.log(`${TAG}: ${res.length - bad} of ${res.length} checks passed`); await browser.close(); server.close(); process.exit(bad ? 1 : 0);
