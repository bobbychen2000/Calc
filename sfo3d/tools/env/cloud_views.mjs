// Views of js/three/dev/cloudtest.html (clouds alone, seconds per picture) at the film cameras of tools/terrain/render_views.mjs.
//   PLAYWRIGHT_MODULE=... OUT=<dir> W=1920 H=1080 VIEWS=climb500,sun,up QS='t=...&metar=...' PREFIX=a T=0,600 node tools/env/cloud_views.mjs
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), OUT = process.env.OUT || path.join(ROOT, 'out', 'clouds'); fs.mkdirSync(OUT, { recursive: true });
const W = +(process.env.W || 1920), H = +(process.env.H || 1080), PRE = process.env.PREFIX || 'c', FT = 0.3048;
const VIEWS = { towersw: [-741, 60, 331, 240, 2, 50], thr28r: [1560, 8, 557, 298, 0.5, 45], climb500: [-2650, 3 + 500 * FT + 6, -1610, 298, 7, 55], climb1500: [-4600, 1500 * FT + 30, -2650, 292, 9, 55], bay: [4200, 1000, 2600, 288, 11, 45],
  sun: [0, 60, 0, 203.6, -25, 55], up: [0, 60, 0, 298, -89.9, 60], wide: [0, 60, 0, 320, -35, 80], ne: [0, 60, 0, 40, -8, 50], e: [-741, 60, 331, 100, -4, 50] };
const TY = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); fs.readFile(path.join(ROOT, decodeURIComponent(u.pathname)), (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', TY[path.extname(u.pathname)] || 'application/octet-stream'); r.end(b); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const b = await chromium.launch({ headless: false, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); p.setDefaultTimeout(0); const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
p.on('console', m => { const t = m.text(); if (!/GPU stall|GL Driver|Automatic fallback|fonts/.test(t)) log('[page]', t.slice(0, 1500)); }); p.on('pageerror', e => log('[pageerror]', e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}/js/three/dev/cloudtest.html?${process.env.QS || ''}`); await p.waitForFunction(() => window.__probe); const o = await p.evaluate(() => window.__probe); log(JSON.stringify(o)); if (!o.ok) process.exit(1);
for (const n of (process.env.VIEWS || Object.keys(VIEWS).join(',')).split(',')) for (const t of (process.env.T || '0').split(',')) { const ms = await p.evaluate(([v, t, n]) => window.__view(v, t, n), [VIEWS[n] || n.split('/').map(Number), +t, +(process.env.FRAMES || 6)]); const f = path.join(OUT, `${PRE}_${n.replace(/\//g, '_')}${t === '0' ? '' : '_t' + t}.png`); await p.screenshot({ path: f }); log(n, 't', t, 'ms/frame', ms.join(' '), f); }
await b.close(); srv.close(); process.exit(0);
