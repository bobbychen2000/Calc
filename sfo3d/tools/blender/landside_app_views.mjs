// Named views of the landside buildings in the app (live3.html), for before / after pairs at the same camera, with the render cost of each.
//   CHROMIUM_KEEP_GL_SWITCHES=1 LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=4 PLAYWRIGHT_MODULE=... xvfb-run -a -s "-screen 0 2560x1440x24" \
//     env ROOT=<sfo3d folder to show> OUT=<dir> PREFIX=after W=960 H=540 FRAMES=14 VIEWS=ltp,yard,moc node tools/blender/landside_app_views.mjs
//   VIEWX="name:ex,ey,ez:tx,ty,tz:fov;..."  more views (world metres: x east, y up, z south; grade y = 3)
//   LS=1    the terminals, tower and roadways stay at their LOD2 files (only landside units load: a few minutes less per session)
//   HIDE=1  also the seconds per frame with the landside group hidden (its own cost)      QS=<page query>
// The page loads in a small window (software GL: the frames between two loads cost seconds) and gets the full size for the pictures. MAXS: seconds after which
// no further view is started (the render lock is shared).
// A picture is taken only when every unit the camera needs is loaded (Buildings3D.settled) and every program has compiled.
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), OUT = process.env.OUT || path.join(ROOT, 'out', 'buildings3d'); fs.mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 960), H = +(process.env.H || 540), PRE = process.env.PREFIX || 'v', NF = +(process.env.FRAMES || 14);
// [eye, target, vertical fov]; the distances are those of the films (300-1500 m) unless the name ends in _near
const VIEWS = {
  ltp: [[-1935, 70, -1500], [-2200, 14, -1760], 40], ltp_near: [[-2120, 34, -1905], [-2205, 15, -1812], 45], ltp_gar: [[-1870, 110, -1480], [-2230, 8, -1640], 40],
  yard: [[-2010, 60, -690], [-2140, 8, -545], 42], yard_near: [[-2085, 26, -625], [-2138, 9, -558], 48],
  sb_ese: [[230, 45, -690], [-85, 16, -855], 42], sb_roll: [[620, 14, 40], [-92, 22, -862], 16], sb_air: [[-420, 190, -470], [-92, 15, -862], 34],
  moc_wsw: [[-1960, 60, -1775], [-1625, 16, -1925], 45], vaults: [[-1330, 45, -1580], [-1590, 8, -1703], 40], b15: [[-1420, 95, -1350], [-1780, 10, -1640], 42],
  base: [[-1080, 260, -1080], [-1790, 5, -1850], 40], climb: [[-620, 130, -470], [-1880, 5, -1560], 42], rcc: [[-1990, 120, -880], [-2170, 10, -960], 50] };
for (const v of (process.env.VIEWX || '').split(';').filter(Boolean)) { const [n, e, t, f] = v.split(':'); VIEWS[n] = [e.split(',').map(Number), t.split(',').map(Number), +f || 45]; }
const names = (process.env.VIEWS ?? 'ltp,yard,sb_ese,sb_roll,moc_wsw,vaults,b15,base,climb').split(',').concat((process.env.VIEWX || '').split(';').filter(Boolean).map(v => v.split(':')[0])).filter(Boolean);
const TY = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/api/ping') { r.statusCode = 404; return r.end(); } fs.readFile(path.join(ROOT, decodeURIComponent(u.pathname)), (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('Content-Type', TY[path.extname(u.pathname)] || 'application/octet-stream'); r.end(b); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
const b = await chromium.launch({ headless: false, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=4000'] });
const SMALL = { width: 384, height: 216 }, p = await b.newPage({ viewport: SMALL, deviceScaleFactor: 1 }); p.setDefaultTimeout(0);
p.on('console', m => { const t = m.text(); if (!/GPU stall|GL Driver|Automatic fallback|fonts/.test(t)) log('[page]', t.slice(0, 220)); }); p.on('pageerror', e => log('[pageerror]', e.message));
// software GL never reports a finished parallel compile, so every unit waited the loader's full 20 s: the programs are compiled at the first draw instead
await p.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 20000 || ms === 30000 ? 300 : ms, ...a); });
await p.goto(base + 'live3.html?' + (process.env.QS || 'mode=snapshot&res=1&fixedres=1&quality=high&b3d=near'));
await p.waitForFunction(() => window.__sfoReady || window.__sfoError); const err = await p.evaluate(() => window.__sfoError); if (err) { log('ERROR', err); process.exit(1); }
await p.waitForFunction(() => SFO.R.isComplete() && SFO.R.frames > 2 && SFO.R.b3d.done, null, { polling: 300 }); await p.evaluate((ls) => { SFO.qa.hideUI(true); if (ls) SFO.R.b3d.near = {}; }, !!process.env.LS); log('complete, tier', await p.evaluate(() => SFO.R.tier));
const frames = async (n) => { const f = await p.evaluate(() => SFO.R.frames); await p.waitForFunction(([f, n]) => SFO.R.frames >= f + n, [f, n], { polling: 50 }); };
const cost = async (n) => p.evaluate(async (n) => { const t = []; let f = SFO.R.frames, a = performance.now(); while (t.length < n + 1) { await new Promise(requestAnimationFrame); if (SFO.R.frames > f) { const c = performance.now(); t.push((c - a) / (SFO.R.frames - f)); f = SFO.R.frames; a = c; } } return +(t.slice(1).sort((x, y) => x - y)[n >> 1] / 1000).toFixed(2); }, n);
for (const n of names) { const v = VIEWS[n]; if (!v) { log('no view', n); continue; }
  if ((Date.now() - t0) / 1000 > +(process.env.MAXS || 1e9)) { log('time is up before', n); break; }
  await p.setViewportSize(SMALL);
  const [e, t, fov] = v, d = [e[0] - t[0], e[1] - t[1], e[2] - t[2]], D = Math.hypot(...d), yaw = Math.atan2(d[0], -d[2]) * 180 / Math.PI, pit = Math.asin(d[1] / D) * 180 / Math.PI, a = Date.now();
  // only the units inside the picture (+ 4 degrees each side) or within 150 m of the camera load; the others keep their LOD2
  await p.evaluate(([e, t, fov, asp]) => { const B = SFO.R.b3d; B._allTrig = B._allTrig || B.unitTrig; const a0 = Math.atan2(t[0] - e[0], t[2] - e[2]), h = Math.atan(Math.tan(fov * Math.PI / 360) * asp) + .07;
    B.unitTrig = B._allTrig.filter(({ box: b }) => { if (Math.hypot(Math.max(b.min.x - e[0], 0, e[0] - b.max.x), Math.max(b.min.z - e[2], 0, e[2] - b.max.z)) < 150) return true;
      const q = []; for (const f of [0, .25, .5, .75, 1]) for (const g of [0, .25, .5, .75, 1]) q.push([b.min.x + (b.max.x - b.min.x) * f, b.min.z + (b.max.z - b.min.z) * g]);
      return q.some(([x, z]) => { let d = Math.atan2(x - e[0], z - e[2]) - a0; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.abs(d) < h; }); }); }, [e, t, fov, W / H]);
  await p.evaluate(([t, yaw, pit, D, fov]) => SFO.qa.look(t, yaw, pit, D, fov), [t, yaw, pit, D, fov]);
  await frames(2); await p.waitForFunction(() => SFO.R.b3d.settled() && SFO.R.isComplete(), null, { polling: 200 }); log(n, 'units loaded'); await p.setViewportSize({ width: W, height: H }); await frames(NF);
  const f = path.join(OUT, `${PRE}_${n}.png`); await p.screenshot({ path: f });
  const eye = await p.evaluate(() => { const c = SFO.R.engine.camera; return [...c.position.toArray().map(q => +q.toFixed(1)), c.fov]; }), L = await p.evaluate(() => { const o = {}; for (const s of SFO.R.b3d.sets) { const k = s.name || (s.node && s.node.name) || ''; if (k) o[k] = s.cur ?? s.lod; } return o; });
  const c1 = await cost(4); let c2 = null; if (process.env.HIDE) { await p.evaluate(() => { SFO.R.b3d.lsBox.visible = false; }); await frames(1); c2 = await cost(4); await p.evaluate(() => { SFO.R.b3d.lsBox.visible = true; }); }
  log(n, 'eye', JSON.stringify(eye), ((Date.now() - a) / 1000).toFixed(0) + ' s,', c1, 's/frame', c2 != null ? `(${c2} without landside)` : '', JSON.stringify(await p.evaluate(() => SFO.R.debugInfo ? SFO.R.debugInfo() : {})).slice(0, 300), f); }
await b.close(); srv.close(); process.exit(0);
