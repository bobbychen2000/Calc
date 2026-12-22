// Pictures of the airfield's ground alone (pavement, soil, paint, signs, first-pass buildings, sky and light of a given minute; no aircraft, no
// detailed buildings), at given cameras: for work on the ground's look without the memory of the whole airport.
//   node tools/markings/shot_ground.mjs --cams CAMS.json --out DIR [--root TREE] [--size 1280x720] [--frames 24] [--params "tier=high"]
// CAMS.json: [{name, pos: [x, y, z], target: [x, y, z], fov: degrees, ev: EV100, now: "2026-11-08T21:00:00Z"}]; near, far optional
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(arg('root', path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'))), OUT = path.resolve(arg('out', 'out/ground')), [W, H] = arg('size', '1280x720').split('x').map(Number), N = +arg('frames', 24);
const cams = JSON.parse(fs.readFileSync(arg('cams'), 'utf8')), now = cams[0].now || '2026-11-08T21:00:00Z', metar = arg('metar', 'METAR KSFO 082056Z 06005KT 10SM FEW008 BKN200 18/13 A3010'); fs.mkdirSync(OUT, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm' };
const entry = `import { startApp } from './js/live/app.js'; import { AIRPORT } from './data/sfo_airport.js'; import { DETAILS } from './data/sfo_details.js'; import { BUILDINGS } from './data/sfo_buildings.js'; import { STANDS } from './data/sfo_stands.js'; import { PAINT } from './data/sfo_paint.js'; import { PAVEMENT } from './data/sfo_pavement.js';
startApp({ mode: 'snapshot', relay: false, airport: AIRPORT, details: DETAILS, buildings: BUILDINGS, stands: STANDS, paint: PAINT, pavement: PAVEMENT, snapshot: { now: ${Date.parse(now)}, ac: [] }, metar: ${JSON.stringify(metar)}, models: {} }).then(() => { window.__sfoReady = true; }, (e) => { console.error(e); window.__sfoError = String(e && e.stack || e); });`;
const html = fs.readFileSync(path.join(ROOT, 'live3.html'), 'utf8').replace(/<link[^>]*fonts\.g[^>]*>/g, '').replace(/<script type="module" src="js\/live\/entry\.js"><\/script>/, () => `<script type="module">${entry}</script>`);
if (!html.includes('startApp')) throw new Error('live3.html changed: its entry script was not found');
const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/ground.html') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(html); }
  const f = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname))); if (!f.startsWith(ROOT + path.sep)) { r.writeHead(403); return r.end(); } if (u.pathname === '/favicon.ico') { r.writeHead(204); return r.end(); } fs.readFile(f, (e, b) => { if (e) log('not found:', u.pathname); r.writeHead(e ? 404 : 200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : b); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ headless: false, args: ['--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--force-device-scale-factor=1', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1' } });
let bad = 0; const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } }); page.setDefaultTimeout(0);
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning' || /\[r3\]|three\.js/.test(t)) { if (/GPU stall|Automatic fallback|ERR_NAME|ERR_FILE/.test(t)) return; if (m.type() === 'error') bad++; log('[' + m.type() + ']', t.slice(0, 900)); } }); page.on('pageerror', e => { bad++; log('[pageerror]', String(e.stack || e).slice(0, 600)); });
  await page.goto(`http://127.0.0.1:${srv.address().port}/ground.html?mode=snapshot&webgl=1&res=1&fixedres=1&b3donly=none&${arg('params', 'quality=high')}`);
  await page.waitForFunction(() => window.__sfoReady || window.__sfoError, null, { polling: 500 }); const err = await page.evaluate(() => window.__sfoError); if (err) throw new Error(err);
  log('loaded'); await page.evaluate(() => { SFO.qa.hideUI(true); window.__cam = null; const c = SFO.rig.camera.bind(SFO.rig); SFO.rig.camera = () => window.__cam || c(); });
  for (const c of cams) {
    await page.evaluate((c) => { const b = SFO.rig.camera(); window.__cam = { ...b, pos: c.pos, target: c.target, up: [0, 1, 0], fov: c.fov * Math.PI / 180, near: c.near || 0.5, far: c.far || b.far }; if (c.ev != null) SFO.R.fixedEV = c.ev; }, c);
    const f0 = await page.evaluate(() => SFO.R.frames); await page.waitForFunction(([f, n]) => window.__sfoError || SFO.R.frames >= f + n && SFO.R.isComplete(), [f0, N], { polling: 250 }); const e2 = await page.evaluate(() => window.__sfoError); if (e2) throw new Error(e2);
    const f = path.join(OUT, c.name + '.png'); await page.screenshot({ path: f }); log(f);
  }
} catch (e) { bad++; log('failed:', e.message); } finally { await browser.close(); srv.close(); }
process.exit(bad ? 1 : 0);
