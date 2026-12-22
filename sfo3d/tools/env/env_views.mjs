// Environment QA views in ONE browser session: sky, white balance, paint seen from behind, haze and presets, always from
// the same named cameras (before / after comparisons at identical cameras).
// Serves ROOT (default: this checkout), opens live3.html in snapshot mode at the film's date and METAR, poses four
// airliners on runway 28R (the snapshot's UAL35 is replaced by the 777-300ER N2639U of the 8 Nov 2026 recording) and saves
// <OUT>/<view>.png plus <OUT>/views.json (camera, exposure, projected fin triangles for tools/env/measure_views.py).
//   PLAYWRIGHT_MODULE=... OUT=dir [W=960 H=540 FRAMES=14 VIEWS=regex QUALITY=high EXTRA='&wb=0' ROOT=dir SKIP=1 (keep views already saved) SHADERS=1 (dump the GLSL)] node tools/env/env_views.mjs
// Headed browser under Xvfb with Mesa llvmpipe: see docs/research/environment_impl.md §9.
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.ROOT || path.join(HERE, '..', '..')), OUT = process.env.OUT || path.join(ROOT, 'out', 'env_views');
const W = +(process.env.W || 960), H = +(process.env.H || 540), FRAMES = +(process.env.FRAMES || 14), QUAL = process.env.QUALITY || 'high', EXTRA = process.env.EXTRA || '';
const RE = process.env.VIEWS ? new RegExp(process.env.VIEWS) : null;
fs.mkdirSync(OUT, { recursive: true });
// the film's instant and report (tools/trailer/track/shots3.json d_roll): Sun el ~11 deg, az ~238 deg
export const FILM_T = '2026-11-08T23:56:22Z', FILM_METAR = 'METAR KSFO 082356Z 30010KT 10SM CLR 17/08 A3010';
export const TAKEOFF_T = '2026-11-08T21:05:00Z';   // the UAL857 take-off film (Sun el ~35 deg)
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)); const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  let body = fs.readFileSync(f);
  if (p === '/data/snapshot.js') body = Buffer.from(body.toString('utf8').replace('"flight":"UAL35","t":"B772","r":"N796UA"', '"flight":"UAL857","t":"B77W","r":"N2639U"').replace(/"flight":"UAL892","t":"B789","r":"N26996"/g, '"flight":"JAL57","t":"B789","r":"JA861J"'));
  res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store'); res.end(body);
}).listen(0, '127.0.0.1');
await new Promise(r => server.on('listening', r)); const BASE = `http://127.0.0.1:${server.address().port}`;

// ---- posed aircraft: distance from the 28R landing threshold along the runway (world x, z; heading 297.8 deg true)
const THR = [1532.6, 542.3], HDG = 297.8, HX = Math.sin(HDG * Math.PI / 180), HZ = -Math.cos(HDG * Math.PI / 180);
const on = (d, up = 0) => [THR[0] + HX * d, 3 + up, THR[1] + HZ * d];
const POSE = { u777: { hex: 'aad012', d: 60 }, swa: { hex: 'aaa621', d: 330 }, asa: { hex: 'a70333', d: 560 }, jal: { hex: 'a2a41e', d: 800 } };   // dark blue fins: United, Southwest, Alaska; white fin: Japan Airlines
const tgt = (k, up = 2) => on(POSE[k].d, up);
// view = { env, look: [target, yaw (compass bearing from target to camera), pitch, dist, fov], ac: airliner whose fin is measured }
const film = 'film', toff = 'takeoff';
const chase = (k, off, pitch, dist, fov, up = 2) => ({ env: film, ac: k, look: [tgt(k, up), HDG + off, pitch, dist, fov] });
const spot = (env, pos, bearing, el, fov, extra = {}) => { // camera at pos looking along compass bearing / elevation: target 1000 m ahead
  const c = Math.cos(el * Math.PI / 180), t = [pos[0] + 1000 * c * Math.sin(bearing * Math.PI / 180), pos[1] + 1000 * Math.sin(el * Math.PI / 180), pos[2] - 1000 * c * Math.cos(bearing * Math.PI / 180)];
  return { env, look: [t, bearing + 180, -el, 1000, fov], ...extra }; };
const APRON = [-300, 0, 250];
export const VIEWS = {
  // item 1: the fin from behind, 2-6 deg off the tail axis (film: yawOff 190 -> 176, pitch 2.5 -> 4, fov 42)
  fin_777_m4: chase('u777', 176, 4, 85, 42), fin_777_p3: chase('u777', 183, 3, 92, 42), fin_777_p6: chase('u777', 186, 2.5, 100, 42),
  finz_777_m4: chase('u777', 176, 4, 85, 11, 13), finz_777_p3: chase('u777', 183, 3, 85, 11, 13),
  fin_swa_p4: chase('swa', 184, 3, 60, 30), fin_asa_p4: chase('asa', 184, 3, 60, 30), fin_jal_p4: chase('jal', 184, 3, 80, 34), fin_jal_m4: chase('jal', 176, 3, 80, 34),
  // the aircraft still turning onto the runway (heading 259.8): the fin mirrors the sky 15 deg beside the low Sun (worst case)
  finsun_777: { ...chase('u777', 183, 3, 92, 42), hdg: 259.8, look: [tgt('u777'), 259.8 + 183, 3, 92, 42] },
  t_fin_777_p3: { ...chase('u777', 183, 3, 92, 42), env: toff }, t_side_777: { ...chase('u777', 118, 6, 120, 34), env: toff }, t_tower: { env: toff, look: [[-450, 3, 150], 138, 12, 900, 50] },
  side_777: chase('u777', 118, 6, 120, 34), side_777_shade: chase('u777', 250, 6, 120, 34),
  // item 2 / 3: sky at the film's time; tower-height camera
  sky_anti: spot(film, [-1200, 60, -400], 58, 12, 60), sky_90: spot(film, [-1200, 60, -400], 328, 12, 60), sky_sun: spot(film, [-1200, 60, -400], 238, 8, 60),
  tower: { env: film, look: [[-450, 3, 150], 138, 12, 900, 50] },
  // item 4: targets at 5, 20 and 50 km (San Bruno hills, East Bay hills, Mount Diablo)
  far_5km: spot(film, [0, 60, 0], 250, 0, 20), far_20km: spot(film, [0, 60, 0], 45, 1, 20), far_50km: spot(film, [0, 120, 0], 53, 0.6, 12),
  // item 5: looking down (sun-glare plume), Moon
  plume_top: spot(film, [300, 900, 0], 250, -60, 60), plume_mid: spot(film, [1800, 700, 700], 270, -25, 50), bay: spot(film, [4200, 500, 2200], 297, -9, 42),
  moon: spot(film, [-1200, 60, -400], 238, 11, 12),
  // item 7: presets, two cameras each
  ...Object.fromEntries(['dawn', 'noon', 'dusk', 'night_clear', 'marine_layer', 'predawn_fog'].flatMap(p => [
    [`p_${p}_apron`, { env: p, look: [[-450, 3, 150], 138, 9, 520, 50] }], [`p_${p}_aerial`, spot(p, [2600, 420, 1500], 297, -7, 50)]])),
};
const names = Object.keys(VIEWS).filter(n => (!RE || RE.test(n)) && !(process.env.SKIP && fs.existsSync(`${OUT}/${n}.png`))); if (!names.length) { console.log('no view matches'); process.exit(2); }

const t0 = Date.now(), log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s]`, ...a);
const browser = await chromium.launch({ headless: false, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--no-sandbox', `--window-size=${W},${H + 100}`] });
{ // memory guard on a shared machine: stop when a browser process of this run passes MEMGB (default 7; a pathological shader compile)
  const kids = (root) => { const P = {}; for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) try { const f = fs.readFileSync(`/proc/${d}/stat`, 'utf8'); (P[f.slice(f.lastIndexOf(')') + 4).split(' ')[0]] ??= []).push(+d); } catch { /* gone */ } const out = [], q = [root]; while (q.length) for (const c of P[q.pop()] || []) { out.push(c); q.push(c); } return out; };
  setInterval(() => { for (const c of kids(process.pid)) try { const gb = +/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${c}/status`, 'utf8'))[1] / 1048576; if (gb > +(process.env.MEMGB || 7)) { log(`MEMGUARD: process ${c} at ${gb.toFixed(1)} GB`); browser.close().catch(() => { }); setTimeout(() => process.exit(4), 1500); } } catch { /* gone */ } }, 5000).unref(); }
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('console', m => { if (/context lost|CONTEXT_LOST|device (was )?lost/i.test(m.text())) { log('GPU process lost: stop'); process.exit(5); } });   // (else the run would hang and keep the render lock)
page.on('pageerror', e => log('PAGEERR', String(e).slice(0, 300))); page.on('console', m => { const s = m.text(); if (/error|fail|albedo|LIT|\[r3\] (first|ready)/i.test(s)) log('con', s.slice(0, 240)); });
if (process.env.SHADERS) { // shader sources (GLSL from three, per program) into <OUT>/glsl: compile-cost checks
  fs.mkdirSync(`${OUT}/glsl`, { recursive: true }); let ns = 0; await page.exposeFunction('__shader', (src, t) => fs.writeFileSync(`${OUT}/glsl/${String(ns++).padStart(3, '0')}_${t}_${src.length}.glsl`, src));
  await page.addInitScript(() => { const P = WebGL2RenderingContext.prototype, o = P.shaderSource; P.shaderSource = function (sh, src) { window.__shader(src, Math.round(performance.now() / 1000)); return o.call(this, sh, src); }; });
}
const firstEnv = VIEWS[names[0]].env; const qEnv = (e) => e === film || e === toff ? `t=${e === film ? FILM_T : TAKEOFF_T}&metar=${encodeURIComponent(FILM_METAR)}` : `wx=${e}`;
await page.goto(`${BASE}/live3.html?mode=snapshot&quality=${QUAL}&res=1&${qEnv(firstEnv)}${EXTRA}`);
await page.waitForFunction(() => window.__sfoReady || window.__sfoError, null, { timeout: 0, polling: 500 });
const err = await page.evaluate(() => window.__sfoError || null); if (err) { console.log('APPERR', err); process.exit(3); }
log('app ready');
await page.evaluate(({ POSE, THR, HX, HZ, HDG }) => {
  SFO.qa.hideUI(true);
  const st = document.createElement('style'); st.textContent = 'body.qa #loading, body.qa #ui, body.qa #replay-banner, body.qa .env-hud { display: none !important }'; document.head.appendChild(st);
  const byHex = Object.fromEntries(Object.values(POSE).map(p => [p.hex, p]));
  const orig = SFO.physics.resolve.bind(SFO.physics);
  SFO.physics.resolve = (tr, dt) => { orig(tr, dt); for (const [hex, p] of Object.entries(byHex)) { const t = tr.tracks.get(hex); if (!t || !t.disp) continue; const D = t.disp;
    D.valid = true; D.ground = true; D.x = THR[0] + HX * p.d; D.z = THR[1] + HZ * p.d; D.hdg = ((hex === POSE.u777.hex && window.__hdg) || HDG) * Math.PI / 180; D.pitch = 0; D.roll = 0; } };
  const pres = SFO.R.present.bind(SFO.R); window.__grab = null;
  SFO.R.present = (w, h) => { pres(w, h); if (window.__grab) { const f = window.__grab; window.__grab = null; const c = SFO.R.canvas; f(c.toDataURL('image/png')); } };
}, { POSE, THR, HX, HZ, HDG });
const frames = () => page.evaluate(() => SFO.R.frames);
const waitFrames = async (n) => { const f0 = await frames(); await page.waitForFunction((f) => SFO.R.frames >= f, f0 + n, { timeout: 480e3, polling: 100 }); };
await page.waitForFunction(() => SFO.R.isComplete(), null, { timeout: 0, polling: 500 }); log('scene complete');
await waitFrames(3);
let cur = firstEnv; const meta = fs.existsSync(`${OUT}/views.json`) ? JSON.parse(fs.readFileSync(`${OUT}/views.json`, 'utf8')) : {};
for (const n of names) {
  const v = VIEWS[n]; const tv = Date.now();
  if (v.env !== cur) {
    await page.evaluate(async (s) => { const { AppEnv } = await import('./js/env/app_env.js'); const E = SFO.envCore, N = new AppEnv({ mode: 'snapshot', snapshotNow: E.snapshotNow, snapshotMetar: '', search: '?' + s, groundY: E.groundY });
      for (const k of ['q', 'qa', 'preset', 'clock', 'forced', 'reports', 'snapshotMode', 'rwyOverride', 'taf', 'state']) E[k] = N[k]; E.clock.traffic = SFO.traffic; E.controller = N.controller; SFO.applyEnv(Date.now(), true); }, qEnv(v.env));
    cur = v.env; await page.evaluate((a) => SFO.qa.look(...a), v.look); await waitFrames(4);
    await page.waitForFunction(() => SFO.R.isComplete(), null, { timeout: 0, polling: 500 });
  }
  await page.evaluate((h) => { window.__hdg = h; }, v.hdg || null);
  await page.evaluate((a) => SFO.qa.look(...a), v.look); await waitFrames(v.env === film ? FRAMES : FRAMES + 6);
  const url = await page.evaluate(() => new Promise(r => { window.__grab = r; }));
  fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  const info = await page.evaluate((hex) => {
    const R = SFO.R, C = R.engine.camera; const o = { cam: { pos: C.position.toArray(), fov: C.fov }, W: R.W, H: R.H, env: R.envInfo(), groundAlb: R.groundAlb, wb: R.wbInfo ? R.wbInfo() : null };
    if (hex) for (const [ac, e] of R.acr.entries) if (ac.id === hex && e.real) { // fin triangles: above the fuselage crown, within 0.7 m of the centre plane, aft half
      const g = e.real.geometry, P = g.attributes.position, I = g.index; e.group.updateMatrixWorld(true); const M = e.real.matrixWorld; const V = C.position.clone();
      const D = SFO.traffic.tracks.get(hex).disp, hx = Math.sin(D.hdg), hz = -Math.cos(D.hdg); const n = P.count, w = new Float64Array(n * 3); let crown = -1e9;
      for (let i = 0; i < n; i++) { V.fromBufferAttribute(P, i).applyMatrix4(M); w[i * 3] = V.x; w[i * 3 + 1] = V.y; w[i * 3 + 2] = V.z; const s = (V.x - D.x) * hx + (V.z - D.z) * hz; if (s > 4) crown = Math.max(crown, V.y); }
      const VP = C.projectionMatrix.clone().multiply(C.matrixWorldInverse); const pr = (i) => { V.set(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]).applyMatrix4(VP); return [+((V.x * 0.5 + 0.5) * R.W).toFixed(2), +((0.5 - V.y * 0.5) * R.H).toFixed(2)]; };
      const tri = []; const m = I ? I.count : n; for (let k = 0; k < m; k += 3) { const q = [0, 1, 2].map(j => I ? I.getX(k + j) : k + j); let ok = true, side = 0;
        for (const i of q) { const x = w[i * 3] - D.x, z = w[i * 3 + 2] - D.z; const s = x * hx + z * hz, l = x * -hz + z * hx; side += l; if (w[i * 3 + 1] < crown + 0.6 || s > 0 || Math.abs(l) > 0.7) { ok = false; break; } }
        if (ok) tri.push([...q.map(pr), side > 0 ? 1 : -1]); }
      o.fin = { crown, tri, type: ac.type, liv: ac.liv && ac.liv.name };
    }
    return o; }, v.ac ? POSE[v.ac].hex : null);
  meta[n] = { ...info, look: v.look, envName: v.env }; fs.writeFileSync(`${OUT}/views.json`, JSON.stringify(meta));
  log(n, ((Date.now() - tv) / 1000).toFixed(1) + ' s', 'EV', info.env && info.env.evUsed, info.fin ? `fin tris ${info.fin.tri.length} ${info.fin.type} ${info.fin.liv}` : '');
}
await browser.close(); server.close(); log('DONE'); process.exit(0);
