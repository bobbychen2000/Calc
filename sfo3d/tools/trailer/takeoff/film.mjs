#!/usr/bin/env node
// Deterministic film renderer for SFO Live 3D (any shot list, any recorded pack). README.md has the shot-list schema and the
// order of the steps; page.js explains why the same film frame has the same pose in every session.
//
//   node film.mjs probe  --shots S.json --out DIR             simulate the whole pack once: pose tables, events, digests
//   node film.mjs site   --shots S.json --out DIR             only the site model of probe (after a change of terrain or buildings)
//   node film.mjs meter  --shots S.json --out DIR             automatic exposure of every shot -> DIR/ev.json
//   node film.mjs plan   --shots S.json --out DIR             frames, sub-frames, chunks (no browser)
//   node film.mjs run    --shots S.json --out DIR [--only id,..] [--sessions N]    render what is missing, chunk by chunk
//   node film.mjs still  --shots S.json --out DIR --at id:frame,id:frame           PNG stills with the film's own settings
// Debugging: --gpu-mem (what the graphics memory is made of, per chunk), --dump-shaders DIR
// Common options: --size 2560x1440 --fps 24 --quality high --delay 12 --budget 170 (renders per session)
//   --any-scene: go on with a probe, exposures and chunks made with an earlier version of the app (after a change that cannot be seen in the film)
import fs from 'fs'; import path from 'path'; import os from 'os'; import crypto from 'crypto'; import { spawn, execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
import { open, underLock, scene, ROOT, HERE } from './browser.mjs'; import * as CAM from './cam.mjs'; import { findEvents } from './events.mjs';

const SELF = fileURLToPath(import.meta.url); const [cmd, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf('--' + k); return i >= 0 ? rest[i + 1] : d; }; const has = (k) => rest.includes('--' + k);
const sizeOf = (s) => s.split('x').map(Number); const now = () => new Date().toISOString().slice(11, 19); const log = (...a) => console.log(now(), ...a);
const PREROLL = CAM.PREROLL; export const DISK_FLOOR_GB = +(process.env.DISK_FLOOR_GB || 8), MEM_FLOOR_MB = +(process.env.MEM_FLOOR_MB || 1500), MEM_SHOT_MB = +(process.env.MEM_SHOT_MB || 6000);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const freeGB = (d) => { const s = fs.statfsSync(d); return s.bavail * s.bsize / 1e9; }; const memMB = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024;
// resident memory of this session and everything it started (browser, graphics process, encoder), MB
const ownMB = () => { const up = new Map(), kb = new Map(); for (const d of fs.readdirSync('/proc')) { if (!/^\d+$/.test(d)) continue; try { const t = fs.readFileSync(`/proc/${d}/status`, 'utf8'); up.set(+d, +/PPid:\s+(\d+)/.exec(t)[1]); kb.set(+d, +((/VmRSS:\s+(\d+)/.exec(t) || [0, 0])[1])); } catch { /* gone */ } } let q = 0; for (const [d, k] of kb) { let a = d; while (a && a !== process.pid) a = up.get(a); if (a) q += k; } return Math.round(q / 1024); };
export const chunkName = (c) => `${c.shot}_${String(c.a).padStart(4, '0')}_${String(c.b).padStart(4, '0')}`;

function setup() {
  const file = opt('shots'); if (!file) throw new Error('--shots FILE'); const out = path.resolve(opt('out', path.join(ROOT, 'refs/cache/film/out')));
  const size = opt('size') ? sizeOf(opt('size')) : null, fps = opt('fps') ? +opt('fps') : null; const L = CAM.loadShots(path.resolve(file), { fps, size });
  L.out = out; L.quality = opt('quality', L.quality || 'high'); L.delay = +opt('delay', L.delay ?? 12); L.budget = +opt('budget', 170); fs.mkdirSync(path.join(out, 'chunks'), { recursive: true });
  L.dir = path.join(out, 'chunks', `${L.size[0]}x${L.size[1]}_${L.fps}`); fs.mkdirSync(L.dir, { recursive: true }); return L;
}
const params = (L) => ({ quality: L.quality, ...(L.params || {}), ...Object.fromEntries((opt('params', '') || '').split('&').filter(Boolean).map(s => { const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), decodeURIComponent(s.slice(i + 1))]; })) });
const parked = (L) => { if (!L.parked) return null; return JSON.parse(fs.readFileSync(L.parked, 'utf8')).parked; };
const tracked = (L) => [...new Set(L.shots.flatMap(s => [s.hex, ...(s.track || []), s.eye && s.eye.hex, s.aim && s.aim.hex]).concat(L.hex, L.track || []).filter(Boolean))];
async function boot(L, size, extra = {}) {
  scene();   // (the version that is served from now on, whatever is edited while this session runs)
  const S = await open({ pack: L.pack, F0: L.F0s, parked: parked(L), params: { ...params(L), ...extra }, size, livery: L.livery || 'hi', delay: L.delay, log, onFrame: (b, q) => sink(b, q), count: has('gpu-mem') });
  const r = await S.page.evaluate(() => ({ ua: navigator.userAgent.replace(/^.*(Chrome\/[\d.]+).*$/, '$1') })); log('loaded', S.el(), 's', r.ua); return S;
}
let sink = async () => { };

// ================================================================ probe: the pack's simulation, once
async function probe(L) {
  const S = await boot(L, [320, 180], { quality: 'low', b3d: 'lod2' }); const st = await S.start(); log('started', JSON.stringify(st)); const P = S.page; const hexes = tracked(L); const end = Math.min(+opt('until', L.until ?? 1e9), S.P.until - L.F0s - L.delay - 1);
  log('simulating', st.T0.toFixed(1), '->', end.toFixed(1), 's, tracking', hexes.join(' '));
  await P.evaluate((h) => { const F = SFOFilm, T = SFO.traffic; F.rows = Object.fromEntries(h.map(x => [x, { k0: null, d: [] }])); F.others = []; F.dig = []; F.info1 = {}; F.ev0 = 0; const C = ['x', 'y', 'z', 'hdg', 'pitch', 'roll', 'gs', 'gear', 'alpha', 'ground', 'vs', 'flaps', 'spoilers', 'lift']; let n = 0;
    F.gs = []; F.veh = []; const gst = {}; let chg = false; const r2 = v => +v.toFixed(2);
    // every bridge's solid parts at the ends of its travel and half way (the camera gate keeps clear of all of them)
    const solidsOf = (g, v) => { const G = SFO.gateSys, out = []; try { for (const b of G.bridgesOf(g)) for (const q of v === 'rest' ? [0] : v === 'docked' ? (G.docks(g, b) ? [1] : [0]) : [0, 0.5, 1]) for (const s of G.solids(g, b, q)) out.push([r2(s.c[0]), r2(s.c[1]), r2(s.u[0]), r2(s.u[1]), r2(s.round || s.hl), r2(s.round || s.hw), r2(s.lo), r2(s.hi)]); } catch (e) { } return out; };
    F.onTick = (t) => { const k = Math.round((t - F.T00) * 1000 / F.TICK); n++;
      for (const x of h) { const tr = T.tracks.get(x), R = F.rows[x], ok = tr && tr.disp.valid; if (R.k0 == null) { if (!ok) continue; R.k0 = k; } if (ok && k % 10 === 0) { const q = F.info1[x] || (F.info1[x] = { flights: [] }), fl = tr.info.flight || null; q.reg = tr.info.reg || q.reg; q.icao = tr.info.icao || q.icao; if (tr.model) q.type = tr.model.t; if (!q.flights.length || q.flights[q.flights.length - 1][1] !== fl) q.flights.push([+t.toFixed(1), fl]); } const d = ok ? tr.disp : null; for (const c of C) R.d.push(d ? (c === 'ground' ? (d.ground ? 1 : 0) : c === 'alpha' ? (d.alpha ?? 1) : (d[c] ?? 0)) : (c === 'alpha' ? -1 : 0)); }
      if (k % 10 === 0) { const L = []; for (const [x, tr] of T.tracks) { const d = tr.disp; if (!d.valid || d.alpha < 0.5 || Math.hypot(d.x, d.z) > 9000) continue; L.push([x, +d.x.toFixed(2), +d.y.toFixed(2), +d.z.toFixed(2), +d.hdg.toFixed(4), tr.model ? tr.model.t : null, tr.phase, tr.gate ? tr.gate.name : null, tr.info.flight || null]); } F.others.push([+t.toFixed(1), L]); }
      if (k % 10 === 0) for (const g of SFO.gateSys.gates) { const a = SFO.gateSys.anims.get(g.id), v = a ? 'moving ' + (a.to ? 'to dock' : 'to rest') : g.acType ? 'docked' : 'rest'; if (gst[g.id] !== v) { gst[g.id] = v; F.gs.push([+t.toFixed(1), g.name, v, g.acType || null, solidsOf(g, v)]); chg = true; } }
      if (k % 100 === 0 && (chg || !F.veh.length)) { chg = false; const o = {}; try { SFO.gateSys.build(Date.now(), true); } catch (e) { } for (const [kind, l] of Object.entries(SFO.gateSys.vehicleBuckets || {})) if (l.length) o[kind] = l.map(q => { const m = [...q].flat(); return [+m[3].toFixed(1), +m[7].toFixed(1), +m[11].toFixed(1), +m[0].toFixed(3), +m[8].toFixed(3)]; });   /* (3x4 rows + data, js/world/gates.js inst: position, then its forward axis in plan) */ F.veh.push([+t.toFixed(1), o]); }
      if (k % 500 === 0) F.dig.push(F.digest()); }; }, hexes);
  await P.evaluate(t => { SFOFilm.T00 = t; }, st.T0); let sim = 0, r;
  for (;;) { r = await P.evaluate((T) => SFOFilm.simTo(T, 20000), end); sim += r.ms; log('T', r.T.toFixed(1), (r.ms / r.n).toFixed(2), 'ms per step'); if (r.done) break; }
  const meta = { scene: scene().app, made: new Date().toISOString(), pack: path.basename(L.pack), pack_sha256: sha(fs.readFileSync(L.pack)), parked_sha256: L.parked ? sha(fs.readFileSync(L.parked)) : null, F0: L.F0, delay: L.delay, tick: 0.1, T0: st.T0, until: end, cols: CAM.COLS, craft: {}, sim_ms: sim };
  const bufs = []; let off = 0;
  for (const h of hexes) { const info = await P.evaluate((h) => SFOFilm.info1[h] || null, h); if (info && !info.type) throw new Error(h + ': the engine has no model for it');
    const { k0, n } = await P.evaluate((h) => ({ k0: SFOFilm.rows[h].k0, n: SFOFilm.rows[h].d.length }), h); if (k0 == null) { log('never seen:', h); continue; }
    for (let i = 0; i < n; i += 260000) bufs.push(Buffer.from(new Float64Array(await P.evaluate(([h, i]) => SFOFilm.rows[h].d.slice(i, i + 260000), [h, i])).buffer));
    meta.craft[h] = { ...(info || {}), k0, n: n / CAM.COLS.length, off }; off += n; }
  const types = await P.evaluate(async (tt) => { const { TYPES } = await import('/js/aircraft/types.js'); const { antOf } = await import('/js/live/traffic.js'); return Object.fromEntries(tt.map(t => { const T = TYPES[t]; return [t, T ? { L: T.L, R: T.R, Hc: T.Hc, xMain: T.xMain, xNose: T.xNose, back: T.xMain - antOf(T), span: T.wing && T.wing.span, name: T.name } : null]; })); }, [...new Set(Object.values(meta.craft).map(c => c.type).filter(Boolean))]);
  for (const c of Object.values(meta.craft)) Object.assign(c, types[c.type] || {});
  meta.types = await P.evaluate(async () => { const { TYPES } = await import('/js/aircraft/types.js'); const { antOf } = await import('/js/live/traffic.js'); const o = {}; for (const t of new Set(SFOFilm.others.flatMap(q => q[1].map(a => a[5])).filter(Boolean))) { const T = TYPES[t]; if (T) o[t] = { L: T.L, R: T.R, Hc: T.Hc, xMain: T.xMain, back: T.xMain - antOf(T), span: T.wing ? T.wing.span : 10 }; } return o; });
  meta.digests = await P.evaluate(() => SFOFilm.dig); fs.writeFileSync(path.join(L.out, 'gates.json'), JSON.stringify(await P.evaluate(() => ({ gates: SFOFilm.gs, vehicles: SFOFilm.veh })))); meta.engine_events = await P.evaluate((h) => SFO.traffic.events.filter(e => h.includes(e.hex)).map(e => ({ ...e, T: +(e.t / 1000 - SFOFilm.B.F0).toFixed(2) })), hexes);
  fs.writeFileSync(path.join(L.out, 'probe.bin'), Buffer.concat(bufs)); fs.writeFileSync(path.join(L.out, 'others.json'), JSON.stringify(await P.evaluate(() => SFOFilm.others)));
  fs.writeFileSync(path.join(L.out, 'probe.json'), JSON.stringify(meta)); const PS = new CAM.Poses(L.out);
  meta.events = Object.fromEntries(Object.keys(meta.craft).map(h => [h, findEvents((T) => PS.at(h, T), st.T0 + meta.craft[h].k0 / 10, st.T0 + (meta.craft[h].k0 + meta.craft[h].n - 1) / 10)])); fs.writeFileSync(path.join(L.out, 'probe.json'), JSON.stringify(meta));
  if (!has('no-site')) await saveSite(L, P);
  log('sim', (sim / 1000).toFixed(1), 's; events', JSON.stringify(meta.events)); await S.close();
}
async function saveSite(L, P) { const Q = await P.evaluate(siteModel); if (!Object.keys(Q.site.top_from).length) throw new Error('no buildings in the scene'); fs.writeFileSync(path.join(L.out, 'site.json'), JSON.stringify(Q.site)); fs.writeFileSync(path.join(L.out, 'site_top.bin'), Buffer.from(Q.top, 'base64')); log('site', JSON.stringify(Q.site.top_from)); }
async function site(L) { const S = await boot(L, [320, 180], { quality: 'low', b3d: 'lod2' }); log('started', JSON.stringify(await S.start())); await saveSite(L, S.page); await S.close(); }
// ground, water, pavement and the top height of everything built, for check_cameras.mjs (runs in the page): the heights are
// rasterised from the meshes the renderer draws, so the camera gate knows the buildings that are really in the picture
async function siteModel() {
  const S = SFO, W = S.world, out = {}; const pave = S.physics.mask || S.physics.paved || W.paved; if (!pave) throw new Error('no pavement mask'); const G = { x0: -5200, z0: -5200, st: 20, n: 521 }; const h = []; for (let j = 0; j < G.n; j++) for (let i = 0; i < G.n; i++) h.push(+W.terrain.height(G.x0 + i * G.st, G.z0 + j * G.st).toFixed(1)); out.terrain = { ...G, h };
  const { RWY } = await import('/js/live/traffic.js'); out.runways = RWY.map(r => ({ name: r.name, thr: r.thr, dir: r.dir, len: r.len, start: r.start, disp: r.disp })); out.tower = { x: W.towerPos[0], z: W.towerPos[2], eyeY: W.towerPos.eyeY || null };
  const b64 = (a) => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
  const C = 4, N = 1400, x0 = -2800, z0 = -2800, bits = new Uint8Array(N * N / 8); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (pave(x0 + (i + 0.5) * C, z0 + (j + 0.5) * C)) { const q = j * N + i; bits[q >> 3] |= 1 << (q & 7); } out.paved = { x0, z0, st: C, n: N, bits: b64(bits) };
  const K = { x0: -2700, z0: -2400, st: 2, nx: 2300, nz: 2100 }, top = new Uint8Array(K.nx * K.nz), use = {}; const put = (i, j, y) => { if (i < 0 || j < 0 || i >= K.nx || j >= K.nz) return; const v = Math.min(255, Math.ceil(y * 2)); if (v > top[j * K.nx + i]) top[j * K.nx + i] = v; };
  const roots = [S.R.staticGroup, S.R.b3d && S.R.b3d.group].filter(Boolean); const skip = /ground|marking|water|sprite|light|sign|cloud/i; const P3 = S.R.engine.camera.position.constructor, M4 = S.R.engine.camera.matrixWorld.constructor;
  const mesh = (o, m, name) => { const g = o.geometry, p = g.attributes.position; if (!p) return; const ix = g.index, n = ix ? ix.count : p.count, v = [new P3(), new P3(), new P3()]; let c = 0;
    for (let i = 0; i + 2 < n; i += 3) { for (let q = 0; q < 3; q++) { const a = ix ? ix.getX(i + q) : i + q; v[q].set(p.getX(a), p.getY(a), p.getZ(a)).applyMatrix4(m); } const ym = Math.max(v[0].y, v[1].y, v[2].y); if (ym < 4.2) continue; c++;
      const X = v.map(a => (a.x - K.x0) / K.st), Z = v.map(a => (a.z - K.z0) / K.st), Y = v.map(a => a.y - 3); for (let q = 0; q < 3; q++) put(Math.floor(X[q]), Math.floor(Z[q]), Y[q]);
      const i0 = Math.max(0, Math.floor(Math.min(...X))), i1 = Math.min(K.nx - 1, Math.floor(Math.max(...X))), j0 = Math.max(0, Math.floor(Math.min(...Z))), j1 = Math.min(K.nz - 1, Math.floor(Math.max(...Z))); if ((i1 - i0) * (j1 - j0) > 4e5) continue;
      const D = (Z[1] - Z[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Z[0] - Z[2]);
      if (Math.abs(D) < 1e-6) { for (let q = 0; q < 3; q++) { const a = q, b = (q + 1) % 3, L = Math.ceil(Math.hypot(X[a] - X[b], Z[a] - Z[b]) * 2) + 1; for (let k = 0; k <= L; k++) { const u = k / L; put(Math.floor(X[a] + (X[b] - X[a]) * u), Math.floor(Z[a] + (Z[b] - Z[a]) * u), Y[a] + (Y[b] - Y[a]) * u); } } continue; }
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const px = k + 0.5, pz = j + 0.5, a = ((Z[1] - Z[2]) * (px - X[2]) + (X[2] - X[1]) * (pz - Z[2])) / D, b = ((Z[2] - Z[0]) * (px - X[2]) + (X[0] - X[2]) * (pz - Z[2])) / D, e = 1 - a - b; if (a > -0.01 && b > -0.01 && e > -0.01) put(k, j, a * Y[0] + b * Y[1] + e * Y[2]); } }
    use[name] = (use[name] || 0) + c; };
  const walk = (o, path) => { if (!o.visible || skip.test(o.name || '')) return; const nm = path + '/' + (o.name || o.type); if (o.isMesh && o.geometry && !(o.material && o.material.transparent && o.material.opacity < 0.2)) { o.updateWorldMatrix(true, false); if (o.isInstancedMesh) { const m = new M4(); for (let i = 0; i < Math.min(o.count, 3000); i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); mesh(o, m, nm); } } else mesh(o, o.matrixWorld, nm); } for (const c of o.children) walk(c, path.length < 60 ? nm : path); };
  for (const r of roots) walk(r, ''); out.top = { ...K, scale: 0.5, base: 3 }; out.top_from = use; return { site: out, top: b64(top) };
}

// ================================================================ plan
function shotFrames(L, P, s) { const out = []; let c = s.c0; for (const [i, f] of CAM.shotSubframes(P, s, L.fps, L.size[0], L.size[1]).entries()) { out.push({ i, c, ...f }); c += f.n; } return out; }
function plan(L) {
  const P = new CAM.Poses(L.out); if (P.meta.delay !== L.delay || P.meta.pack_sha256 !== sha(fs.readFileSync(L.pack))) throw new Error('probe.json was made with another pack or delay: run probe again');
  if (P.meta.scene !== scene().app && !has('any-scene')) throw new Error('the app (js, data, vendor/three, live3.html) is not the one of probe.json: run probe again, or pass --any-scene if the change cannot be seen in the film');
  loadSite(L); let c = 1000; for (const s of L.shots) { s.c0 = c; s.F = shotFrames(L, P, s); c += s.F.reduce((a, f) => a + f.n, 0) + 64; }   // (counters start anew at every shot)
  return P;
}
function loadSite(L) { const f = path.join(L.out, 'site.json'); if (fs.existsSync(f)) { const S = JSON.parse(fs.readFileSync(f)); for (const r of S.runways) CAM.RUNWAYS[r.name] = r; return S; } return null; }
const evFile = (L) => path.join(L.out, 'ev.json');
function evOf(L, s) { if (typeof s.ev === 'number') return s.ev; const f = evFile(L); const E = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : {}; const v = E[s.ev_group || s.id]; if (!v) throw new Error(`${s.id}: no exposure; run "film.mjs meter" or set "ev"`); if (v.scene !== scene().app && !has('any-scene')) throw new Error(`${s.id}: the exposure was metered in another version of the app; run "film.mjs meter" again or pass --any-scene`); return v.ev; }
// settings that change pixels: a chunk made with others, or with another version of the app or of the page side, is not reused
const sameScene = (j) => has('any-scene') || j.scene === scene().id;
const keyOf = (L, s) => sha(JSON.stringify([L.size, L.fps, params(L), L.livery || 'hi', L.delay, s.time, s.eye, s.aim, s.fov, s.place, s.shake, s.blur, s.light, evOf(L, s), s.hex, s.frames, s.csmtele, s.shadow_half, fs.statSync(L.pack).size])).slice(0, 12);
function covered(L, s) { const R = [], key = keyOf(L, s); for (const f of fs.readdirSync(L.dir)) { const m = /^(.+)_(\d{4,})_(\d{4,})\.json$/.exec(f); if (!m || m[1] !== s.id) continue; const j = JSON.parse(fs.readFileSync(path.join(L.dir, f))); if (j.key === key && sameScene(j) && fs.existsSync(path.join(L.dir, f.replace(/json$/, 'mp4')))) R.push([+m[2], +m[3]]); } return R.sort((a, b) => a[0] - b[0]); }
// chunks of these shots made with other settings are moved out of the way (stale/), so that the check and the assembler meet one version only
function setAside(L, only) { const by = new Map(L.shots.map(s => [s.id, s])); for (const f of fs.readdirSync(L.dir)) { if (/\.part\.mp4$/.test(f)) { fs.unlinkSync(path.join(L.dir, f)); continue; } const m = /^(.+)_(\d{4,})_(\d{4,})\.json$/.exec(f), s = m && by.get(m[1]); if (!s || (only && !only.includes(s.id))) continue; const j = JSON.parse(fs.readFileSync(path.join(L.dir, f))); if (j.key === keyOf(L, s) && sameScene(j)) continue;
  const to = path.join(L.dir, 'stale', j.key + '_' + (j.scene || 'old')); fs.mkdirSync(to, { recursive: true }); for (const x of ['json', 'jsonl', 'mp4']) { const n = f.replace(/json$/, x); if (fs.existsSync(path.join(L.dir, n))) fs.renameSync(path.join(L.dir, n), path.join(to, n)); } log('set aside (other settings):', f); } }
function missing(L, s) { const out = []; let p = 0; for (const [a, b] of covered(L, s)) { if (a > p) out.push([p, a - 1]); p = Math.max(p, b + 1); } if (p < s.frames) out.push([p, s.frames - 1]); return out; }
const sessions = (L, only) => CAM.sessions(L, (s) => only && !only.includes(s.id) ? [] : missing(L, s));

// ================================================================ render session
// the cameras of the whole shot, four a second and the last one: page.js F.detail settles the levels of detail with them
const shotCams = (P, L, s, asp) => { const out = [], st = Math.max(1, Math.floor(L.fps / 4)); for (let i = 0; i <= s.frames; i += st) out.push(i); out.push(s.frames); return out.map(i => { const c = CAM.camAt(P, s, i / L.fps, asp); return { pos: c.pos, dir: c.dir, fov: c.rec.fov, asp }; }); };
// everything the camera's picture needs is loaded and compiled before it is drawn; mostly without drawing to the GPU (at full
// size only so: a draw costs seconds). What does not come within five minutes stops the session: no picture without it.
async function settle(S, rec, gpu) {
  const pg = S.page, t0 = Date.now(); let busy = [], quiet = 0, said = 0, draws = 0;
  for (let i = 0; Date.now() - t0 < 300000 && quiet < 3; i++) {
    if (S.state()) throw new Error(S.state()); const no = !gpu || i % 10 !== 9, t1 = Date.now(); busy = await pg.evaluate((q) => { SFOFilm.noGpu = !!q.no; try { SFOFilm.draw(q.T, q.cam, q.ctr || 0); } finally { SFOFilm.noGpu = false; } return SFOFilm.busy(); }, { ...rec, no }); quiet = busy.length ? 0 : quiet + 1; if (!no) draws++;
    if (busy.length && Date.now() - said > 20000 && Date.now() - t0 > 10000) { said = Date.now(); log('  waiting for', busy.length, 'things:', busy.join(', ').slice(0, 160), `(${draws} draws, the last step ${said - t1} ms)`); }
    await new Promise(r => setTimeout(r, busy.length ? 200 : 60)); }
  if (quiet < 3) throw new Error('not loaded after 300 s: ' + busy.join(', ').slice(0, 300)); return { ms: Date.now() - t0 };
}
const LIN = new Float32Array(256).map((_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); const ENC = new Uint8Array(65537).map((_, i) => { const v = i / 65536; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); });
class Accum {                                                     // sub-frames averaged in linear light -> top-down RGB of frame q.f, once all q.n are there
  constructor(W, H) { this.W = W; this.H = H; this.a = new Float32Array(W * H * 3); this.n = 0; this.f = null; this.done = new Map(); }
  add(b, { f, n }) {
    const { W, H, a } = this, one = n === '1', out = one ? Buffer.alloc(W * H * 3) : null; if (b.length !== W * H * 4) throw new Error('frame size ' + b.length); if (this.n && this.f !== f) throw new Error(`frame ${f} before ${this.f} was complete`);
    for (let y = 0; y < H; y++) { let p = (H - 1 - y) * W * 4, q = y * W * 3; if (one) for (let x = 0; x < W; x++, p += 4, q += 3) { out[q] = b[p]; out[q + 1] = b[p + 1]; out[q + 2] = b[p + 2]; } else for (let x = 0; x < W; x++, p += 4, q += 3) { a[q] += LIN[b[p]]; a[q + 1] += LIN[b[p + 1]]; a[q + 2] += LIN[b[p + 2]]; } }
    this.f = f; if (++this.n < +n) return; this.n = 0; this.done.set(+f, one ? out : this.mean(+n)); }
  mean(n) { const k = 65536 / n, { a } = this, out = Buffer.alloc(a.length); for (let i = 0; i < a.length; i++) { out[i] = ENC[Math.min(65536, Math.round(a[i] * k))]; a[i] = 0; } return out; }
  take(f) { const r = this.done.get(f); if (!r) throw new Error(`frame ${f} is not complete`); this.done.delete(f); return r; }
}
function encoder(file, W, H, fps) {
  const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', opt('preset', 'medium'), '-crf', opt('crf', '10'), '-pix_fmt', 'yuv444p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-g', String(fps), '-threads', '2', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise(r => ff.on('close', r)); let bad = null; ff.stdin.on('error', e => { bad = e; }); return { write: (b) => new Promise((r, j) => bad ? j(bad) : ff.stdin.write(b, e => e ? j(e) : r())), end: async () => { ff.stdin.end(); const c = await done; if (c !== 0) throw new Error('ffmpeg exit ' + c); }, kill: () => ff.kill('SIGKILL') };
}
const countFrames = (f) => +execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', f]).toString().trim();
export function writePng(file, rgb, W, H) { const r = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-frames:v', '1', file], { input: rgb, maxBuffer: 1e9 }); return r; }

async function session(L, chunks, still) {
  const P = plan(L), [W, H] = L.size, t0 = Date.now(); const S = await boot(L, [640, 360]); log('started', JSON.stringify(await S.start()), 'mem', Math.round(memMB()), 'MB'); const pg = S.page; const acc = new Accum(W, H); sink = async (b, q) => acc.add(b, q);
  const cam = (s, sec) => CAM.camAt(P, s, sec, W / H); const stat = { load_s: S.el() }; const hexes = tracked(L); let big = false, code = 0;
  try {
    let last = null; for (const c of chunks) {
      // (the buildings of the shots before stay loaded: with little memory left the next shot gets its own session)
      if (last && last !== c.shot && memMB() < MEM_SHOT_MB) { log(`${Math.round(memMB())} MB free, ${ownMB()} MB used here: ${c.shot} is left to a new session`); code = 4; break; } last = c.shot;
      const s = L.shots.find(q => q.id === c.shot), F = s.F, tc = Date.now(); const ev = evOf(L, s); const subs = (i) => F[i].S.map((sec, j, l) => ({ sec, ctr: F[i].c + j, sub: l.length < 2 ? null : [j, l.length, (CAM.timeAt(s, l[l.length - 1]) - CAM.timeAt(s, l[0])) * l.length / (l.length - 1), i] }));
      // the renders before the first output frame: the real previous ones, or the first frame standing still at a cut
      let pre = []; for (let i = c.a - 1; i >= 0 && pre.length < PREROLL; i--) pre = subs(i).concat(pre); pre = pre.slice(-PREROLL); if (!pre.length) pre = Array.from({ length: PREROLL }, (_, j) => ({ sec: F[0].S[0], ctr: F[0].c - PREROLL + j }));
      const spec = (q, skip) => { const k = cam(s, q.sec); return { T: k.T, cam: k.rec, ctr: q.ctr, skip, sub: q.sub || null }; }; const first = spec(pre[0], true);
      // the detailed models of every building the shot shows (they load while the traffic is simulated)
      let nearE = null; const nearP = pg.evaluate(([id, l]) => SFOFilm.detail(id, l), [s.id, shotCams(P, L, s, W / H)]).catch(e => { nearE = e; }); const r0 = await pg.evaluate(T => SFOFilm.simTo(T), first.T); const tn = Date.now(), dt = await nearP; if (nearE) throw nearE; log(`simulated to T ${first.T.toFixed(1)} in ${(r0.ms / 1000).toFixed(0)} s, building models ${((Date.now() - tn) / 1000).toFixed(0)} s more, mem ${Math.round(memMB())} MB; in the picture`, JSON.stringify(dt)); let envT = null; const light = async (i) => { const t = CAM.envTime(s, i / L.fps); if (t !== envT) await pg.evaluate(([l, e, t]) => SFOFilm.light(l, e, t), [s.light || null, ev, envT = t]); }; await light(c.a);
      if (!big) { await pg.evaluate((q) => { SFOFilm.draw(q.T, q.cam, q.ctr); }, first); }
      const ST = await settle(S, first, !big);
      const m1 = Math.round(memMB());
      { const dump = opt('dump-shaders'), q = await pg.evaluate((d) => { const o = SFOFilm.programs(); if (!d) for (const k of ['vertex', 'fragment']) { delete o[k].src; delete o[k].hashes; } return o; }, !!dump); if (dump) { fs.mkdirSync(dump, { recursive: true }); fs.writeFileSync(path.join(dump, 'programs.json'), JSON.stringify(q)); for (const k of ['vertex', 'fragment']) { delete q[k].src; delete q[k].hashes; } } log('programs', JSON.stringify(q)); }
      if (!big) { await pg.setViewportSize({ width: W, height: H }); await pg.evaluate(() => window.dispatchEvent(new Event('resize'))); big = true; }
      // (the first draw is repeated until every object in it has its shader program; from then on a missing one is an error. And once more in any case: the
      // renderer makes the light from the sky before it sets the exposure and the direction of the light of that draw)
      const lead_ = (l) => pg.evaluate(([l, h]) => SFOFilm.shoot(l, h, null), [l.map(q => spec(q, true)), hexes]); let rp; for (let k = 0, ok = 0; ; k++) { await pg.evaluate(() => SFOFilm.newHistory()); rp = await lead_(pre.slice(0, 1)); if (!rp[0].left && ++ok === 2) break; await pg.evaluate(() => { SFO.R.envDirty = true; }); if (!rp[0].left) continue; log('  first draw without', rp[0].left, 'objects: again'); if (k > 5) throw new Error(rp[0].left + ' objects without a finished shader program'); }
      rp = rp.concat(await lead_(pre.slice(1))); if (rp.some(q => q.left)) throw new Error('objects without a finished shader program in the lead-in: ' + rp.map(q => q.left).join(' ')); const info = await pg.evaluate(() => SFOFilm.info()); const dig = await pg.evaluate(() => SFOFilm.digest()); await pg.evaluate(() => SFOFilm.drain());
      if (info.W !== W || info.H !== H) throw new Error(`canvas ${info.W}x${info.H}, wanted ${W}x${H}`);
      const lead = Date.now() - tc; log(chunkName(c), 'lead-in', (lead / 1000).toFixed(1), 's (sim', r0.n, 'steps', r0.ms, 'ms, settling', ST.ms, 'ms, preroll', rp.map(q => q.ms[1]).join(' '), 'ms, mem', m1, Math.round(memMB()), 'MB)', 'EV', ev.toFixed(2), 'sun', JSON.stringify(info.sun), JSON.stringify(info.b3d && info.b3d.units), 'digest', dig.hash); if (has('gpu-mem')) log('memory by kind', JSON.stringify(await pg.evaluate(() => window.__gpu())), 'own', ownMB(), 'MB');
      const base = path.join(L.dir, chunkName(c)), part = base + '.part.mp4', rows = []; const enc = still ? null : encoder(part, W, H, L.fps); let stop = null, b = c.b;
      try {
        // the last picture of a frame arrives while the next frame is drawn (page.js F.read): a frame is written one turn later
        let last = Date.now(), hold = null; const turn = () => { const t = Date.now() - last; last += t; return t; }; const write = async ({ i, r, wall }) => {
          const rgb = acc.take(i); { let lo = 255, hi = 0; for (let q = 0; q < rgb.length; q += 997) { const v = rgb[q]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo < 3) throw new Error(`an empty picture (${lo}-${hi}) at ${s.id} frame ${i}`); } const Tc = r.reduce((a, q) => a + q.T, 0) / r.length, mid = CAM.camAt(P, s, F[i].S.reduce((a, q) => a + q, 0) / F[i].n, W / H); let drift = 0;
          for (const q of r) for (const h of hexes) { const g = q.pose[h], w = P.at(h, q.T); if (g && w) drift = Math.max(drift, Math.hypot(g.x - w.x, g.y + (g.lift || 0) - w.y - (w.lift || 0), g.z - w.z)); }
          const sum = (k) => r.map(q => q.ms[k]);
          const po = r[r.length >> 1].pose; rows.push({ shot: s.id, i, f: s.f0 + i, T: +Tc.toFixed(4), n: F[i].n, px: F[i].px, pose: Object.fromEntries(Object.entries(po).filter(([, v]) => v).map(([h, v]) => [h, { ...v, agl: v.y - CAM.GROUND_Y, kt: v.gs / 0.514444 }])), sub: r.map(q => ({ T: q.T, gear: q.pose[s.hex] && q.pose[s.hex].gear })), cam: { pos: mid.pos, dir: mid.dir, fov: mid.fov, dist: mid.dist }, ev, drift, sha: sha(rgb).slice(0, 16), ms: { wall, prepare: sum(0), draw: sum(1), read: sum(2), wait: r.reduce((a, q) => a + q.wait, 0), tris: r[0].cost[0], calls: r[0].cost[1] } });
          if (drift > 1e-3) throw new Error(`pose differs from the probe by ${drift.toFixed(3)} m at ${s.id} frame ${i}`);
          if (still) { const f = path.join(L.out, `still_${s.id}_${String(i).padStart(4, '0')}_${W}x${H}.png`); writePng(f, rgb, W, H); log('still', f, 'n', F[i].n, 'px', F[i].px); } else await enc.write(rgb);
          if ((i - c.a) % 24 === 0) log(chunkName(c), 'frame', i, 'n', F[i].n, wall, 'ms, own', ownMB(), 'MB, free', Math.round(memMB()), 'MB');
        };
        for (let i = c.a; i <= c.b; i++) {
          await light(i); const list = subs(i).map(q => spec(q, false)); const r = await pg.evaluate(([l, h, u]) => SFOFilm.shoot(l, h, u), [list, hexes, `/__film/frame?f=${i}&n=${list.length}`]); if (S.state()) throw new Error(S.state());
          if (hold) await write(hold); hold = { i, r, wall: turn() };
          if (i < c.b && memMB() < MEM_FLOOR_MB) { stop = 'memory ' + Math.round(memMB()) + ' MB'; b = i; break; }
          if (freeGB(L.dir) < DISK_FLOOR_GB) { stop = 'disk below ' + DISK_FLOOR_GB + ' GB'; b = i; code = 5; break; }
        }
        await pg.evaluate(() => SFOFilm.flush()); hold.wall += turn(); await write(hold);
        const co = await pg.evaluate(() => SFOFilm.coarse()); if (co.length) throw new Error('without their detailed model: ' + co.join(', '));
        if (enc) { await enc.end(); const n = countFrames(part); if (n !== b - c.a + 1) throw new Error(`${n} frames in ${part}, wanted ${b - c.a + 1}`); }
      } catch (e) { if (enc) enc.kill(); try { fs.unlinkSync(part); } catch (x) { } throw e; }
      const d = { ...c, b }, o = path.join(L.dir, chunkName(d)); if (!still) { fs.writeFileSync(o + '.jsonl', rows.map(r => JSON.stringify(r)).join('\n') + '\n'); fs.renameSync(part, o + '.mp4'); }
      fs.writeFileSync((still ? path.join(L.out, 'still_' + chunkName(d)) : o) + '.json', JSON.stringify({ key: keyOf(L, s), scene: scene().id, ...d, made: new Date().toISOString(), lead_ms: lead, load_s: stat.load_s, info, digest: dig, preroll_ms: rp.map(q => q.ms[1]), rows: still ? rows : undefined, stop, sim: [r0.n, r0.ms], mem_mb: Math.round(memMB()), own_mb: ownMB() }));
      log('done', chunkName(d), ((Date.now() - tc) / 1000).toFixed(0), 's', stop ? 'STOPPED: ' + stop : ''); if (stop) { code = code || 4; break; }
    }
  } catch (e) { log('FAILED', String(e && e.stack || e).slice(0, 600)); code = 3; }
  log('session', ((Date.now() - t0) / 1000).toFixed(0), 's'); await S.close(); return code;
}

// ================================================================ automatic exposure per shot (metered at its first, middle and last frame)
// Every reading is kept in ev_readings.json at once; a session that runs low on memory ends with code 4 and the next one takes the readings that are missing
const METER_FLOOR_MB = +(process.env.METER_FLOOR_MB || 4500), readFile = (L) => path.join(L.out, 'ev_readings.json');
const readings = (L) => { const D = fs.existsSync(readFile(L)) ? JSON.parse(fs.readFileSync(readFile(L))) : {}; return D.scene === scene().app ? D : { scene: scene().app, ev: {} }; };
const meterList = (L, only) => L.shots.filter(s => !only || only.includes(s.id)).flatMap(s => (+opt('readings', 3) === 1 ? [0.5] : [0, 0.5, 1]).map(u => { const sec = u * (s.frames - 1) / L.fps; return { s, sec, g: s.ev_group || s.id, key: s.id + ':' + sec.toFixed(2) + ':' + sha(JSON.stringify([params(L), s.time, s.eye, s.aim, s.fov, s.place, s.light])).slice(0, 8) }; }));
function meterEnd(L, only) { const D = readings(L), E = fs.existsSync(evFile(L)) ? JSON.parse(fs.readFileSync(evFile(L))) : {}, G = {}, want = new Set(meterList(L, only).map(q => q.g)); for (const q of meterList(L, null)) if (want.has(q.g)) (G[q.g] ||= []).push(D.ev[q.key]);
  for (const [g, a] of Object.entries(G)) { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (b.length < a.length) { log(`${g}: ${a.length - b.length} of ${a.length} readings are missing, no exposure yet`); continue; } E[g] = { scene: D.scene, ev: +b[b.length >> 1].toFixed(3), readings: a.map(v => +v.toFixed(3)) }; } fs.writeFileSync(evFile(L), JSON.stringify(E, null, 1)); }
async function meter(L, only) {
  const P = plan(L); const S = await boot(L, [960, 540]); log('started', JSON.stringify(await S.start()), 'mem', Math.round(memMB()), 'MB'); const pg = S.page; const D = readings(L); let n0 = 0;
  const list = meterList(L, only).filter(q => !Number.isFinite(D.ev[q.key])).map(q => ({ ...q, k: CAM.camAt(P, q.s, q.sec) })).sort((a, b) => a.k.T - b.k.T);
  for (const q of list) { if (n0++ && memMB() < METER_FLOOR_MB) { log('memory', Math.round(memMB()), 'MB, the next session goes on'); process.exitCode = 4; break; } const r0 = await pg.evaluate(T => SFOFilm.simTo(T), q.k.T); await pg.evaluate(([l, t]) => SFOFilm.light(l, null, t), [q.s.light || null, CAM.envTime(q.s, q.sec)]); const rec = { T: q.k.T, cam: q.k.rec }, t0 = Date.now(); await pg.evaluate(([id, l]) => SFOFilm.detail(id, l), [q.s.id, shotCams(P, L, q.s, L.size[0] / L.size[1])]); const n = await settle(S, rec, true);
    const v = await pg.evaluate(async (q) => { const F = SFOFilm, R = SFO.R; for (let i = 0; i < 5; i++) { R._meterSnap = true; R.ae.Lcd = null; F.draw(q.T, q.cam, i); await F.sleep(250); while (R._meterBusy) await F.sleep(50); } F.draw(q.T, q.cam, 6); return { ev: R.evUsed, reflected: R.evReflected, target: SFO.env().exposure && SFO.env().exposure.ev100Target }; }, rec); log(q.s.id, q.sec.toFixed(2), JSON.stringify(v), `(sim ${(r0.ms / 1000).toFixed(0)} s, settling ${((n.ms) / 1000).toFixed(0)} s, metering ${((Date.now() - t0 - n.ms) / 1000).toFixed(0)} s)`); if (Number.isFinite(v.ev)) { D.ev[q.key] = v.ev; fs.writeFileSync(readFile(L), JSON.stringify(D)); } }
  await S.close();
}

// ================================================================ commands
const passOn = () => rest.filter((_, i) => rest[i] !== '--sessions' && rest[i - 1] !== '--sessions'); const LOGF = (L, n) => path.join(L.out, 'log_' + n + '.txt');
async function main() {
  const L = setup(); const only = opt('only') ? opt('only').split(',') : null;
  if (cmd === 'meter' && !has('here')) { const left = () => { const D = readings(L); return meterList(L, only).filter(q => !Number.isFinite(D.ev[q.key])).length; };
    for (let n = left(), bad = 0; n;) { log(n, 'readings to take'); const c = await underLock(SELF, [cmd, ...rest, '--here'], { log: LOGF(L, cmd) }), m = left(); if (c && c !== 4) log('session exit', c); bad = m < n ? 0 : bad + 1; n = m; if (bad >= 2) { log('no progress in two sessions', LOGF(L, cmd)); process.exitCode = 3; return; } }
    meterEnd(L, only); log('meter complete', LOGF(L, cmd)); return; }
  if (cmd === 'probe' || cmd === 'site' || cmd === 'meter') { if (has('here')) return cmd === 'probe' ? probe(L) : cmd === 'site' ? site(L) : meter(L, only); const c = await underLock(SELF, [cmd, ...rest, '--here'], { log: LOGF(L, cmd) }); log(cmd, 'exit', c, LOGF(L, cmd)); process.exitCode = c; return; }
  if (cmd === 'session') { const list = opt('chunks').split(',').map(q => { const [shot, a, b] = q.split(':'); return { shot, a: +a, b: +b }; }); process.exitCode = await session(L, list, has('still')); return; }
  plan(L); const N = L.shots.reduce((a, s) => a + s.F.reduce((x, f) => x + f.n, 0), 0);
  if (cmd === 'plan') { for (const s of L.shots) { const n = s.F.map(f => f.n), w = s.F.reduce((a, f) => f.px > a.px ? f : a); console.log(s.id.padEnd(16), 'frames', String(s.frames).padStart(4), 'renders', String(n.reduce((a, b) => a + b, 0)).padStart(5), 'n', Math.min(...n) + '-' + Math.max(...n), 'peak', w.px, 'px at', w.i, w.who, s.F.some(f => f.over) ? 'OVER THE SUB-FRAME LIMIT' : '', 'T', CAM.timeAt(s, 0).toFixed(2), '->', CAM.timeAt(s, s.frames / L.fps).toFixed(2)); }
    let ss = null; try { ss = sessions(L, only); } catch (e) { console.log(String(e.message)); } console.log(`${L.shots.length} shots, ${L.frames} frames (${(L.frames / L.fps).toFixed(1)} s), ${N} renders` + (ss ? `, ${ss.length} sessions to do` : '')); return; }
  if (cmd === 'still') { const by = {}; const C = opt('at').split(',').map(q => { const [shot, i] = q.split(':'); return { shot, a: +i, b: +i }; }).sort((x, y) => CAM.timeAt(L.shots.find(s => s.id === x.shot), x.a / L.fps) - CAM.timeAt(L.shots.find(s => s.id === y.shot), y.a / L.fps)); for (const c of C) if (!L.shots.some(s => s.id === c.shot)) throw new Error('no shot ' + c.shot);
    const G = []; let r = 0; for (const c of C) { const s = L.shots.find(q => q.id === c.shot), k = PREROLL + s.F[c.a].n; const T = CAM.timeAt(s, c.a / L.fps); const g = G[G.length - 1]; if (g && r + k <= L.budget && T > g.T + 1) { g.c.push(c); g.T = T; r += k; } else { G.push({ c: [c], T }); r = k; } }
    for (const g of G) { const t0 = Date.now(), done = (c) => { try { return fs.statSync(path.join(L.out, 'still_' + chunkName(c) + '.json')).mtimeMs > t0; } catch { return false; } };
      const c = await underLock(SELF, ['session', ...rest, '--still', '--chunks', g.c.map(c => `${c.shot}:${c.a}:${c.b}`).join(',')], { log: LOGF(L, 'still'), screen: `${Math.max(1280, L.size[0])}x${Math.max(720, L.size[1])}x24` }); log('stills', g.c.map(c => c.shot + ':' + c.a).join(' '), 'exit', c); const left = g.c.filter(q => !done(q)); if (c === 4 && left.length && left.length < g.c.length) G.push({ c: left }); else if (c) process.exitCode = c; } return; }   // (4: memory; the rest in a new session)
  if (cmd === 'run') { setAside(L, only); let bad = 0, max = +opt('sessions', 1e9); for (let k = 0; k < max; k++) { const Q = sessions(L, only); if (!Q.length) { log('complete'); break; } if (freeGB(L.dir) < DISK_FLOOR_GB) { log('disk below the floor'); process.exitCode = 5; break; }
      const q = Q[0]; log(`${Q.length} sessions left; next ${q.chunks.map(chunkName).join(' ')} (${q.r} renders)`); const c = await underLock(SELF, ['session', ...passOn(), '--chunks', q.chunks.map(c => `${c.shot}:${c.a}:${c.b}`).join(',')], { log: LOGF(L, 'run'), screen: `${Math.max(1280, L.size[0])}x${Math.max(720, L.size[1])}x24` });
      if (c === 5) { process.exitCode = 5; break; } if (c && c !== 4) { bad++; log('session exit', c); if (bad >= 3) { log('three failed sessions in a row'); process.exitCode = 3; break; } } else bad = 0; } return; }
  throw new Error('unknown command ' + cmd);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === SELF) main().catch(e => { console.error(String(e && e.stack || e)); process.exit(2); });
export { plan, loadSite, covered, keyOf, evOf, sessions, tracked };
