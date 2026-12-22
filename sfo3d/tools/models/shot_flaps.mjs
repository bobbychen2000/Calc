// Pictures of the moving wing parts (js/three/dev/hltest.html: one aircraft, the app's own material).
//   PLAYWRIGHT_MODULE=... CHROMIUM_KEEP_GL_SWITCHES=1 LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=2 xvfb-run -a -s "-screen 0 1920x1080x24" \
//     node tools/models/shot_flaps.mjs shots.json outdir [W H]
// shots.json: [{ name, type, livery, flaps, spoilers, gear, pos, target, fov, ground, sun }, ...]. ROOT=<other checkout's sfo3d> takes the
// same pictures of another version (its own js, the dev page of this one). PAGE=decktest.html: the page for the flight-deck windows, TIER=low for the low tier.
import fs from 'fs'; import http from 'http'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), ROOT = path.resolve(process.env.ROOT || HERE), [list, out, W = 1920, H = 1080] = process.argv.slice(2);
const PAGE = process.env.PAGE || 'hltest.html', TIER = process.env.TIER || 'high';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); const f = p.endsWith('/' + PAGE) ? path.join(HERE, p) : path.join(ROOT, p); fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); r.end(b); }); }).listen(0);
await new Promise(q => srv.on('listening', q)); fs.mkdirSync(out, { recursive: true });
const br = await chromium.launch({ headless: false, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--no-sandbox'] });
const page = await br.newPage({ viewport: { width: +W, height: +H } }); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('console', m.text().slice(0, 600)); }); page.on('pageerror', e => console.log('pageerror', String(e).slice(0, 600)));
await page.goto(`http://127.0.0.1:${srv.address().port}/js/three/dev/${PAGE}?tier=${TIER}`); await page.waitForFunction(() => window.__probe, null, { timeout: 240000, polling: 300 }); const p0 = await page.evaluate(() => window.__probe); if (!p0.ok) console.log(p0.err);
for (const s of JSON.parse(fs.readFileSync(list, 'utf8'))) { const t = Date.now(); const r = await page.evaluate(o => window.hl.set(o), s); await page.screenshot({ path: path.join(out, s.name + '.png'), timeout: 240000 }); console.log(s.name, ((Date.now() - t) / 1000).toFixed(1) + ' s', JSON.stringify(r)); }
await br.close(); srv.close();
