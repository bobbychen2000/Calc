// Runway paint against a supersampled reference: js/three/dev/rwytest.html at W x H and at SS times that size.
//   ROOT=<sfo3d folder> OUT=<dir> PREFIX=new node tools/build3/rwy_markings_test.mjs     then compare with rwy_markings_test.py
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), OUT = process.env.OUT || path.join(ROOT, 'out', 'marks'), PRE = process.env.PREFIX || 'v', SS = +(process.env.SS || 5), W = 960, H = 540;
fs.mkdirSync(OUT, { recursive: true });
const VIEWS = { thr28r: '1560,8,557&az=298&pitch=0.5&fov=45', chase: '1420,14,485&az=298&pitch=4&fov=40', side: '1150,9,520&az=350&pitch=3&fov=40', obl: '1500,60,300&az=262&pitch=12&fov=40', high: '1900,250,700&az=298&pitch=14&fov=40' };
const TY = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); fs.readFile(f, (e, d) => { r.statusCode = e ? 404 : 200; r.setHeader('content-type', TY[path.extname(f)] || 'application/octet-stream'); r.end(e ? '' : d); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
const b = await chromium.launch({ headless: false, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
let bad = 0;
for (const [n, v] of Object.entries(VIEWS)) for (const s of [1].concat(process.env.REF ? [SS] : [])) {
  const p = await b.newPage({ viewport: { width: W * s, height: H * s }, deviceScaleFactor: 1 }); p.on('pageerror', e => console.log('[pageerror]', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('[page]', m.text().slice(0, 400)); });
  await p.goto(base + 'js/three/dev/rwytest.html?eye=' + v); await p.waitForFunction(() => window.__probe, null, { timeout: 120000 }); const o = await p.evaluate(() => window.__probe); if (!o.ok) { bad++; console.log(n, o.err); }
  await p.screenshot({ path: path.join(OUT, `${PRE}_${n}${s > 1 ? '_ref' : ''}.png`), timeout: 120000 }); console.log(n, s, 'ok'); await p.close();
}
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
