// Named terrain views (tower = the cab eye, data/buildings3d/integration.json) of live3.html (or any page) for before / after pairs at the same camera: eye position, azimuth, pitch.
//   CHROMIUM_KEEP_GL_SWITCHES=1 LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=4 xvfb-run -a -s "-screen 0 2560x1440x24" \
//     env PLAYWRIGHT_MODULE=... ROOT=<sfo3d folder> OUT=<dir> W=960 H=540 FRAMES=10 VIEWS=tower,climb500 PREFIX=after node tools/terrain/render_views.mjs
//   NOB3D=1: without the airport's building assets (much faster start; terrain work only)
//   COST=1: after each picture the seconds per frame with parts of the land switched off (buildings, trees, their shadows, all of them), and the memory of the browser
//   PROBE=<js expression>: evaluated in the page before the views, its value is logged
//   PAGE=live3.html  QS=mode=snapshot&res=1&fixedres=1  VIEWS=name | x/y/z/azimuth/pitch/fov ;-separated custom views via VIEWX
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), OUT = process.env.OUT || path.join(ROOT, 'out', 'terrain'); fs.mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 960), H = +(process.env.H || 540), PRE = process.env.PREFIX || 'v', FT = 0.3048;
export const VIEWS = {   // [eye x, y, z, azimuth deg, pitch deg (down +), vertical fov]
  tower: [-739, 62.15, 323.5, 300, 3, 40], towersw: [-739, 62.15, 323.5, 240, 2, 50], thr28r: [1560, 8, 557, 298, 0.5, 45], climb500: [-2650, 3 + 500 * FT + 6, -1610, 298, 7, 55], climb1500: [-4600, 1500 * FT + 30, -2650, 292, 9, 55],
  bay: [4200, 1000, 2600, 288, 11, 45], sbm: [-1500, 420, -2500, 330, 6, 45], i380: [-1900, 260, -1300, 300, 22, 50], dam: [2300, 330, 9300, 239, 10, 50], smb: [12300, 120, 5700, 323, 2, 45], horizon: [-300, 2500, 1500, 250, 9, 60], west: [-2400, 90, 300, 262, 8, 55] };
const TY = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/api/ping' || process.env.NOB3D && /buildings3d\/.*\.glb$/.test(u.pathname)) { r.statusCode = 404; return r.end(); } fs.readFile(path.join(ROOT, decodeURIComponent(u.pathname)), (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('Content-Type', TY[path.extname(u.pathname)] || 'application/octet-stream'); r.end(b); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
const b = await chromium.launch({ headless: false, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=4000'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); p.setDefaultTimeout(0);
p.on('console', m => { const t = m.text(); if (!/GPU stall|GL Driver|Automatic fallback|fonts/.test(t)) log('[page]', t.slice(0, 300)); }); p.on('pageerror', e => log('[pageerror]', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')));
const PAGE = process.env.PAGE || 'live3.html'; await p.goto(base + PAGE + '?' + (process.env.QS || 'mode=snapshot&res=1&fixedres=1'));
await p.waitForFunction(() => window.__sfoReady || window.__sfoError); const err = await p.evaluate(() => window.__sfoError); if (err) { log('ERROR', err); process.exit(1); }
log('ready'); const three = /live3/.test(PAGE);
if (three) await p.waitForFunction(() => SFO.R.isComplete() && SFO.R.frames > 2, null, { polling: 300 }); log('complete');
await p.evaluate(() => { SFO.qa.hideUI(true); }); const info = await p.evaluate(() => JSON.stringify({ terrain: SFO.world && SFO.world.terrain.stats, tier: SFO.R.tier })); log(info); if (process.env.PROBE) log('probe', await p.evaluate(process.env.PROBE));
const names = (process.env.VIEWS ?? 'tower,thr28r,climb500,climb1500,bay').split(',').filter(Boolean).map(n => [n, VIEWS[n]]).concat((process.env.VIEWX || '').split(';').filter(Boolean).map((v, i) => ['x' + i, v.split('/').map(Number)]));
for (const [n, v] of names) { if (!v) { log('no view', n); continue; }
  await p.evaluate(([x, y, z, az, pit, fov]) => { const D = 300, A = az * Math.PI / 180, P = pit * Math.PI / 180, c = Math.cos(P); SFO.qa.look([x + D * Math.sin(A) * c, y - D * Math.sin(P), z - D * Math.cos(A) * c], az + 180, pit, D, fov || 50); }, v);
  const a = Date.now(), n0 = +(process.env.FRAMES || 10);
  if (three) { const f = await p.evaluate(() => SFO.R.frames); await p.waitForFunction(([f, n]) => SFO.R.frames >= f + n, [f, n0], { polling: 100 }); } else await p.waitForTimeout(+(process.env.SETTLE || 6000));
  const f = path.join(OUT, `${PRE}_${n}.png`); await p.screenshot({ path: f }); log(n, ((Date.now() - a) / n0 / 1000).toFixed(2), 's/frame', f, three ? await p.evaluate(() => JSON.stringify(SFO.R.debugInfo ? SFO.R.debugInfo() : {}).slice(0, 260)) : ''); if (process.env.COST) await cost(n); }
await b.close(); srv.close(); process.exit(0);
// seconds per frame with parts switched off: the median of n frames each, in one session, so the variants can be compared with each other
async function cost(name) {
  const V = { all: '', 'no buildings': 'C.m.forEach(q => { if (!/trees/.test(q.name)) q.material.visible = false; })', 'no trees': 'C.m.forEach(q => { if (/trees/.test(q.name)) q.material.visible = false; })', 'no city shadows': 'C.m.forEach(q => { q.castShadow = false; })', 'no city': 'C.g.visible = false', 'all again': '' }, n = +(process.env.COSTN || 8), r = {};
  for (const [k, js] of Object.entries(V)) r[k] = await p.evaluate(async ([js, n]) => { const g = SFO.R.city.group, C = { g, m: g.children }; g.visible = true; SFO.R.city.update = () => {}; g.children.forEach(q => { q.material.visible = true; if (q.userData.cast === undefined) q.userData.cast = q.castShadow; q.castShadow = q.userData.cast; }); eval(js);   // (camera at rest: the levels of detail stay as they are)
    const t = []; let f = SFO.R.frames, a = performance.now(); while (t.length < n + 2) { await new Promise(requestAnimationFrame); if (SFO.R.frames > f) { const b = performance.now(); t.push((b - a) / (SFO.R.frames - f)); f = SFO.R.frames; a = b; } } g.visible = true; g.children.forEach(q => { q.material.visible = true; q.castShadow = true; }); const u = t.slice(2).sort((x, y) => x - y); return +(u[u.length >> 1] / 1000).toFixed(2); }, [js, n]);
  const kids = (q) => { let o = []; for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) try { const st = fs.readFileSync(`/proc/${d}/stat`, 'utf8'); if (+st.slice(st.lastIndexOf(')') + 2).split(' ')[1] === q) o.push(+d, ...kids(+d)); } catch (e) { } return o; }; let rss = [0, 0]; for (const c of kids(process.pid)) try { const m = +/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${c}/status`, 'utf8'))[1] / 1048576; rss[0] += m; rss[1] = Math.max(rss[1], m); } catch (e) { }
  log('cost', name, JSON.stringify(r), `memory of the browser ${rss[0].toFixed(1)} GB, largest process ${rss[1].toFixed(1)} GB`);
}
