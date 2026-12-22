// SHA Live 3D Phase 3 (package P3-C2): the day suite, the independent judge of the traffic simulator (design s.5). Node 22, no browser.
//
//   node tools/sim/test_day.mjs                        every day of fixture_sim.mjs SCENARIOS, two workers at a time (2-3 min)
//   node tools/sim/test_day.mjs 2026-11-20             one day (under a minute); several names may be given
//   node tools/sim/test_day.mjs quick [day]            one day without the second run, the cost part and the 0.5 s kinematics
//   node tools/sim/test_day.mjs planted                only the planted faults: every check has to find its own
//   env: WORKERS=1..4 (default 2), OUT=<dir under out/> (default out/phase3/C2), VERBOSE=1 (every example of a failed row)
// Exit code 1 when a row fails that is not on the known list (KNOWN below). Results: <OUT>/day_<name>.json for day_report.mjs.
//
// What it reads from the simulator: stateAt, events, runway, records, trajs, plan. What it does itself: the planform of the DRAWN model
// (sections through the .sfom mesh), the distance between two planforms, runway axes, strips and holding lines from sha_airport.json,
// the pavement (pave.mjs), wind from the raw METAR text, every separation rule. It never uses the reservation tables, bodies.js or
// a rule constant of js/sim (the numbers in RULE are design s.4.4-4.6 and s.5).
//
// Sampling. A movement is drawn from its trajectories; that stateAt draws exactly the same is checked at about 19,000 instants a day (every
// ~10 s, off the grid, and 1 ms before and at every phase change). Contacts are searched on a 1 s grid with an outer margin that
// cannot miss a pair: between two samples the distance is at least (d0 + d1 - path of A - path of B) / 2, each path measured
// at the outermost point (translation + turn x radius). Where that bound is below 3 m (or below the pair's smallest value so far) the
// second is sampled at 0.1 s, and at 10 ms where a contact is still possible between two 0.1 s samples.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { spawnSync } from 'node:child_process';
import { evalTraj } from '../../js/sim/traj.js';
import { perfOf } from '../../js/sim/perf.js';
import { TYPES } from '../../js/aircraft/types.js';
import { typeForIcao } from '../../js/aircraft/fit.js';
import { applyStretch } from '../../js/aircraft/stretch.js';
import { makePave } from './pave.mjs';
import { SCENARIOS, scenario, data, plantedMovers, SHA, MIN, H, dayStart } from './fixture_sim.mjs';

const SELF = fileURLToPath(import.meta.url), OUT = path.resolve(SHA, process.env.OUT || 'out/phase3/C2'), RAD = Math.PI / 180;
export const RULE = {   // design s.4.4-4.6, s.5 (numbers), all [inf] unless the design names a source
  hourTol: (n) => Math.max(2, 0.1 * n), dayTol: 0.02, bufferMs: 10 * MIN, taxiSepM: 10, followM: 60, followMs: 2, wingM: { C: 4.5, D: 7.5 },
  thrSepM: 5000, inTrailM: 4630, inTrailV: 304.8, wakeNM: { HH: 4, HM: 5, HL: 6, ML: 5 }, depS: 60, depHeavyS: 120, parS: [40, 10], crossClearS: 10, crossNearS: 12, crossBeyondS: 20, crossBlastS: 40,
  endAround: { half: 75, start: [5, 30], far: [0, 30] }, corridorS: 120, rotS: 50, rotShare: 0.9, rotMaxS: 70, crossWaitS: 300, taxi: { n: 12, w: 10, lane: 7, lead: 3, push: 1.2, rapid: 25 }, acc: 1.0, dec: 1.5, decLand: { n: 2.0, w: 1.7 }, accTo: { n: 2.0, w: 1.7 }, accPush: 0.3,
  latA: 1.0, latRapid: 1.25, rMin: 0.27, yawMax: 20, costCommitMs: 300, costPlanMs: 200, costStateMs: 2, heapMB: 40,
  holdM: 90, tolS: 0.5, stepTolM: 0.1, hdgStep: 0.5, lowVisM: 550,
};
/** rows that may fail, with the reason (only cost, memory and the plan's D2 / D8, by the package's brief) */
export const KNOWN = {
  'cost: full-day commit <= 300 ms': 'schedule.md s.5 (route building is 60 % of it; the page slices the work)',
  'memory: heap after a full-day commit <= 40 MB': 'schedule.md s.5',
  'plan: night-stoppers per side <= 0.85 x usable': 'plan.md D2 (lead decision: kept as a reported failure)',
};

/** the 25 neighbouring pairs whose class reference aircraft stand closer than 4.5 / 7.5 m (docs/phase1/stands.md s.3; recomputed with tools/airport/acplan.py) */
const TIGHT = new Set('101|102 109|110 121|126 216|217 220|221 222|223 229|230 239|240 239|240A 272|273 275|276 287|288 289|290 301|302 302|303 303|304 304|305 307|308 308|309 309|310 310|311 311|312 340|341 504|506 506|508'.split(' '));

// ================================================================================================ geometry
/** fine outline of one type from the drawn mesh: [{name, pts: [[ahead of the nose gear, right], ...]}], plus radius and gear */
function decode(key) {
  const f = path.join(SHA, '../sfo3d/data/models', key + '.sfom'); if (!fs.existsSync(f)) return null; const b0 = fs.readFileSync(f), b = b0[0] === 0x1f && b0[1] === 0x8b ? zlib.gunzipSync(b0) : b0; const raw = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); const dv = new DataView(raw), hl = dv.getUint32(8, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 12, hl))), B = 12 + hl, nv = head.nv, q = head.quant, o = head.offsets; const pq = new Uint16Array(raw, B + o.pos, nv * 3), zone = new Uint8Array(raw, B + o.zone, nv).slice(), pos = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) pos[i] = q.pmin[i % 3] + pq[i] * q.pscale[i % 3];
  const idx = head.idxType === 'u16' ? new Uint16Array(raw, B + o.idx, head.ni) : new Uint32Array(raw, B + o.idx, head.ni); return { head, pos, zone, idx, nv };
}
function outline(icao) {
  const tm = typeForIcao(icao) || typeForIcao(perfOf(icao).typeKey === 'crj9' ? 'CRJ9' : 'A320'); const T = TYPES[tm.t], w = T.wing, half = w.span / 2; const X = (a) => T.xNose - a;   // a = station aft of the nose tip
  const parts = []; const both = (name, P) => { parts.push({ name, pts: P.map(p => [p[0], p[1]]) }); parts.push({ name, pts: P.map(p => [p[0], -p[1]]).reverse() }); };
  const F = []; const n = 6; for (let k = 0; k <= n; k++) { const u = k / n; F.push([u * T.Ln, T.R * Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)))]); } for (let k = 1; k <= 4; k++) F.push([T.L - T.Lt + T.Lt * k / 4, T.R * (1 - 0.75 * (k / 4) ** 1.6)]); parts.push({ name: 'fuselage', pts: [...F.map(p => [X(p[0]), p[1]]), ...F.slice(1).reverse().map(p => [X(p[0]), -p[1]])] });
  const M = tm.m ? decode(tm.m) : null; let src = 'table';
  if (M) {
    const st = T.fit && T.fit.model === tm.m ? T.fit.stretch : null; const dims = { ...M.head.dims }; if (st) applyStretch(M.pos, M.zone, M.nv, st, dims); const s = T.L / dims.L; const tailX = T.hstab.x - 1;
    let semi = 0, ht = 0; const eng = [[], []]; for (let i = 0; i < M.nv; i++) { const a = -M.pos[i * 3] * s, y = Math.abs(M.pos[i * 3 + 2] * s), z = M.zone[i]; if (z === 3 || z === 4) continue; if (a < tailX) semi = Math.max(semi, y); else ht = Math.max(ht, y); if (z === 2) eng[M.pos[i * 3 + 2] > 0 ? 0 : 1].push([a, y]); }
    // chord sections: every triangle cut at |y| = const, wing and tailplane apart
    const cut = (ys, tail) => { const lo = ys.map(() => 1e9), hi = ys.map(() => -1e9); for (let i = 0; i < M.head.ni; i += 3) { const v = [M.idx[i], M.idx[i + 1], M.idx[i + 2]]; const z = M.zone[v[0]]; if (z === 2 || z === 3 || z === 4 || z === 7 || z === 1) continue; const a = v.map(k => -M.pos[k * 3] * s), y0 = v.map(k => M.pos[k * 3 + 2] * s); if ((Math.max(...a) > tailX) !== tail && !(tail && Math.max(...a) > tailX)) continue; const sg = y0[0] + y0[1] + y0[2] < 0 ? -1 : 1, y = y0.map(q => q * sg); const mn = Math.min(...y), mx = Math.max(...y);
        for (let k = 0; k < ys.length; k++) { const c = ys[k]; if (c < mn || c > mx) continue; for (let e = 0; e < 3; e++) { const p = e, r = (e + 1) % 3; if ((y[p] - c) * (y[r] - c) > 0) continue; const f = y[p] === y[r] ? 0 : (c - y[p]) / (y[r] - y[p]); const q = a[p] + (a[r] - a[p]) * f; if (q < lo[k]) lo[k] = q; if (q > hi[k]) hi[k] = q; } } }
      return ys.map((y, k) => [y, lo[k], hi[k]]).filter(q => q[2] > q[1]); };
    const ws = [T.R + 0.4, 0.2, 0.28, 0.36, 0.45, 0.55, 0.65, 0.75, 0.85, 0.91, 0.95, 0.98, 0.995].map((f, i) => (i ? f * semi : f)).filter((y, i, A) => !i || y > A[0] + 0.3); const wing = cut(ws, false); const hs = [0.2, 0.4, 0.6, 0.8, 0.93, 0.99].map(f => f * ht).filter(y => y > 0.6); const tp = cut(hs, true);
    const poly = (S, end) => [...S.map(q => [X(q[1]), q[0]]), [X(S[S.length - 1][1] + (S[S.length - 1][2] - S[S.length - 1][1]) * 0.15), end], [X(S[S.length - 1][2]), end], ...S.slice().reverse().map(q => [X(q[2]), q[0]])];
    if (wing.length > 4 && tp.length > 2) { src = 'mesh'; const rdp = (P) => { const keep = P.map(() => true); for (let it = 0; it < 3; it++) for (let i = 1; i < P.length - 1; i++) { if (!keep[i]) continue; let a = i - 1; while (!keep[a]) a--; let b = i + 1; while (!keep[b]) b++; const ex = P[b][0] - P[a][0], ey = P[b][1] - P[a][1], L = Math.hypot(ex, ey) || 1; if (Math.abs((P[i][0] - P[a][0]) * ey - (P[i][1] - P[a][1]) * ex) / L < 0.05) keep[i] = false; } return P.filter((p, i) => keep[i]); };
      both('wing', rdp(poly(wing, semi))); both('tailplane', rdp(poly(tp, ht)));
      for (const E of [eng[0]]) { if (!E.length) continue; E.sort((a, b) => a[1] - b[1]); let g = [E[0]]; const G = [g]; for (let i = 1; i < E.length; i++) { if (E[i][1] - E[i - 1][1] > 1.2) G.push(g = []); g.push(E[i]); } for (const q of G) { const a0 = Math.min(...q.map(p => p[0])), a1 = Math.max(...q.map(p => p[0])), y0 = q[0][1], y1 = q[q.length - 1][1]; if (y1 - y0 > 0.5) both('engine', [[X(a0), y0], [X(a0), y1], [X(a1), y1], [X(a1), y0]]); } } }
  }
  if (src === 'table') { const tn = Math.tan(w.sweep * RAD), le = (y) => w.rootLE + (y - T.R) * tn, ch = (y) => (y < w.kinkZ ? w.rootC + (w.kinkC - w.rootC) * (y - T.R) / (w.kinkZ - T.R) : w.kinkC + (w.tipC - w.kinkC) * (y - w.kinkZ) / (half - w.kinkZ)); both('wing', [[X(le(T.R)), T.R], [X(le(half)), half], [X(le(half) + w.tipC), half], [X(le(w.kinkZ) + ch(w.kinkZ)), w.kinkZ], [X(le(T.R) + w.rootC), T.R]]); const h = T.hstab, hh = h.span / 2, t2 = Math.tan((h.sweep || 32) * RAD); both('tailplane', [[X(h.x), 0.3], [X(h.x + hh * t2), hh], [X(h.x + hh * t2 + h.tipC), hh], [X(h.x + h.rootC), 0.3]]); }
  const c = T.xNose - T.L / 2; let R = 0; for (const p of parts) for (const q of p.pts) R = Math.max(R, Math.hypot(q[0] - c, q[1]));
  for (const p of parts) { let a = 0, b = 0; for (const q of p.pts) { a += q[0]; b += q[1]; } p.c = [a / p.pts.length, b / p.pts.length]; p.r = 0; for (const q of p.pts) p.r = Math.max(p.r, Math.hypot(q[0] - p.c[0], q[1] - p.c[1])); }
  return { icao, key: tm.t, src, parts: parts.map(p => ({ name: p.name, pts: p.pts, c: p.c, r: p.r })), c, R, L: T.L, span: w.span, tipX: T.xNose, tailX: T.xNose - T.L, wb: T.xMain - T.xNose, track: T.track || 6 };
}
const SHAPES = new Map(); let shapeFile = null;
/** outlines are kept in <OUT>/planforms.json, keyed by the files they come from (decoding 15 meshes takes about 2 s) */
export function shapeOf(icao) {
  let s = SHAPES.get(icao); if (s) return s;
  if (!shapeFile) { const h = crypto.createHash('sha256'); for (const f of ['js/aircraft/types.js', 'js/aircraft/fit.js', 'js/aircraft/stretch.js', 'tools/sim/test_day.mjs']) h.update(fs.readFileSync(path.join(SHA, f))); const k = h.digest('hex').slice(0, 16); shapeFile = { f: path.join(OUT, 'planforms.json'), k, S: {} }; try { const q = JSON.parse(fs.readFileSync(shapeFile.f, 'utf8')); if (q.k === k) shapeFile.S = q.S; } catch (e) { } }
  s = shapeFile.S[icao]; if (!s) { s = shapeFile.S[icao] = outline(icao); fs.mkdirSync(OUT, { recursive: true }); const tmp = shapeFile.f + '.' + process.pid + '.' + Math.round(performance.now()); fs.writeFileSync(tmp, JSON.stringify({ k: shapeFile.k, S: shapeFile.S })); fs.renameSync(tmp, shapeFile.f); }
  SHAPES.set(icao, s); return s;
}
/** a shape in the world: nose gear at (x, z), axis hdg */
export class Body {
  constructor(S) { this.S = S; this.P = S.parts.map(p => ({ name: p.name, v: new Float64Array(p.pts.length * 2), cx: 0, cz: 0, r: p.r })); }
  set(x, z, hdg) {
    const a = hdg * RAD, fx = Math.sin(a), fz = -Math.cos(a), rx = -fz, rz = fx; const S = this.S; this.x = x; this.z = z; this.hdg = hdg; this.fx = fx; this.fz = fz; this.cx = x + fx * S.c; this.cz = z + fz * S.c; this.tipx = x + fx * S.tipX; this.tipz = z + fz * S.tipX; this.tailx = x + fx * S.tailX; this.tailz = z + fz * S.tailX;
    for (let k = 0; k < this.P.length; k++) { const p = this.P[k], q = S.parts[k]; p.cx = x + fx * q.c[0] + rx * q.c[1]; p.cz = z + fz * q.c[0] + rz * q.c[1]; for (let i = 0; i < q.pts.length; i++) { const u = q.pts[i]; p.v[2 * i] = x + fx * u[0] + rx * u[1]; p.v[2 * i + 1] = z + fz * u[0] + rz * u[1]; } } return this;
  }
}
const ps2 = (px, pz, ax, az, bx, bz) => { const ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez; let t = l > 0 ? ((px - ax) * ex + (pz - az) * ez) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = ax + ex * t - px, dz = az + ez * t - pz; return dx * dx + dz * dz; };
const inPoly = (v, x, z) => { let c = false; for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) if ((v[i + 1] > z) !== (v[j + 1] > z) && x < (v[j] - v[i]) * (z - v[i + 1]) / (v[j + 1] - v[i + 1]) + v[i]) c = !c; return c; };
let lastPair = '';
/** distance between two bodies (m), 0 when they touch; values above `max` may be returned as max */
export function gap(A, B, max = 1e9) {
  let best = max * max; const d0 = Math.hypot(A.cx - B.cx, A.cz - B.cz) - A.S.R - B.S.R; if (d0 > max) return max; lastPair = '';
  const L = []; for (const p of A.P) for (const q of B.P) { const d = Math.hypot(p.cx - q.cx, p.cz - q.cz) - p.r - q.r; if (d < max) L.push([d, p, q]); } L.sort((a, b) => a[0] - b[0]);
  for (const [d, p, q] of L) {
    if (d > 0 && d * d >= best) break; const v = p.v, u = q.v, n = v.length, m = u.length;
    for (let i = 0, a = n - 2; i < n; a = i, i += 2) for (let j = 0, b = m - 2; j < m; b = j, j += 2) {
      const x1 = v[a], z1 = v[a + 1], x2 = v[i], z2 = v[i + 1], x3 = u[b], z3 = u[b + 1], x4 = u[j], z4 = u[j + 1];
      const o1 = (x2 - x1) * (z3 - z1) - (z2 - z1) * (x3 - x1), o2 = (x2 - x1) * (z4 - z1) - (z2 - z1) * (x4 - x1); if ((o1 > 0) !== (o2 > 0)) { const o3 = (x4 - x3) * (z1 - z3) - (z4 - z3) * (x1 - x3), o4 = (x4 - x3) * (z2 - z3) - (z4 - z3) * (x2 - x3); if ((o3 > 0) !== (o4 > 0)) { lastPair = p.name + ' / ' + q.name; return 0; } }
      let e = ps2(x2, z2, x3, z3, x4, z4); const f = ps2(x4, z4, x1, z1, x2, z2); if (f < e) e = f; if (e < best) { best = e; lastPair = p.name + ' / ' + q.name; }
    }
    if (inPoly(u, v[0], v[1]) || inPoly(v, u[0], u[1])) { lastPair = p.name + ' in ' + q.name; return 0; }
  }
  return Math.sqrt(best);
}

// ================================================================================================ runways
/** axes from sha_airport.json: s = m from the pavement end of `ends[0]`, lateral + to the right of that direction */
export function runwayAxes(airport) {
  return airport.runways.map(r => { const [a, b] = r.ends.map(e => e.end.xz), L = Math.hypot(b[0] - a[0], b[1] - a[1]), h = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const sOf = (p) => (p[0] - a[0]) * h[0] + (p[1] - a[1]) * h[1]; const thr = r.ends.map(e => sOf(e.dthr ? e.dthr.xz : e.end.xz)); return { id: r.id, ends: r.ends.map(e => e.id), a, h, L, thr, s: (x, z) => (x - a[0]) * h[0] + (z - a[1]) * h[1], lat: (x, z) => (z - a[1]) * h[0] - (x - a[0]) * h[1] }; });
}
const angd = (a, b) => { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
const loc = (t) => new Date(t + 8 * H).toISOString().slice(11, 19), locm = (t) => new Date(t + 8 * H).toISOString().slice(11, 23); const hr = (t) => new Date(t + 8 * H).getUTCHours();
const Q = (a, p) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; }; const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10), r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const q3 = (a, k = 1000) => (a.length ? `${Math.round(Q(a, 0.5) / k)} / ${Math.round(Q(a, 0.9) / k)} / ${Math.round(Q(a, 1) / k)}` : '-');

// ================================================================================================ movements
/** one drawn movement: pose(t) from its three trajectories; [g0, g1] = on the ground */
export function moverOf(sim, r) {
  const q = sim.trajs(r.id), dep = r.role === 'dep'; const o = {}; let last = null;
  const pose = (t) => { const tr = dep ? (t < q[0].t1 ? q[0] : t < q[1].t1 ? q[1] : q[2]) : t < q[0].t1 ? q[0] : t < q[1].t1 ? q[1] : q[2]; last = tr; return evalTraj(tr, t, o); };
  return { id: r.id, af: r.m.af, icao: r.m.icao, role: r.role, stand: r.stand, end: r.end, t0: r.t0, t1: r.t1, pose, q, rec: r, trajAt: () => last };
}
/** the first t in (a, b] at which f(t) differs from f(a), to 1 ms */
const flip = (f, a, b) => { const v = f(a); while (b - a > 1) { const m = Math.floor((a + b) / 2); if (f(m) === v) a = m; else b = m; } return b; };

/** everything the checks need about one movement: 1 s ground samples, phase changes, kinematics, runway passages, stops */
export function scanMover(m, C, o = {}) {
  const S = shapeOf(m.icao), p = perfOf(m.icao), wide = p.spanCm >= 3600, heavy = p.wake === 'H' || p.wake === 'J', wb = S.wb, K = C.kin, AX = C.axes; const dt = o.dt || 500; const T0 = m.t0, T1 = m.t1; m.S = S; m.wide = wide; m.heavy = heavy; m.wake = p.wake;
  const G = { t: [], x: [], z: [], h: [], v: [] }; m.joins = []; m.stops = []; m.lift = null; m.td = null; m.strip = []; let prev = null, stop = null; const cur = (q, t) => ({ t, x: q.x, z: q.z, hdg: q.hdg, y: q.y, gs: q.gs, ng: q.noseGs, mg: q.mainGs, rx: q.ref[0], rz: q.ref[1], mx: q.main[0], mz: q.main[1], ground: q.ground, phase: q.phase, vs: q.vs, pitch: q.pitch, gear: q.gear, flaps: q.flaps, spoilers: q.spoilers });
  m.roll = null; let win = []; m.turn = 0; m.net = 0; m.pushLen = 0; m.yaw = 0;
  const grid0 = Math.ceil((T0 - C.t0) / 1000) * 1000 + C.t0; let next = grid0;
  // (the displayed nose gear changes its speed at once where the oversteer sets in: the largest of 11 published speeds in the step counts)
  const fineStep = (p, q, d) => { const S1 = [p]; for (let i = 1; i < 10; i++) S1.push(cur(m.pose(p.t + (q.t - p.t) * i / 10), 0)); S1.push(q); const mx = (k) => Math.max(...S1.map(x => x[k])); return Math.max(Math.hypot(q.rx - p.rx, q.rz - p.rz) - mx('gs') * d, Math.hypot(q.x - p.x, q.z - p.z) - mx('ng') * d, Math.hypot(q.mx - p.mx, q.mz - p.mz) - mx('mg') * d); };
  const sub = (t) => { const q = cur(m.pose(t), t);
    if (prev) {
      const d = (t - prev.t) / 1000; const st = (ax, az, bx, bz) => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz)); K.n++;
      let e = Math.max(st(q.rx, q.rz, prev.rx, prev.rz) - Math.max(q.gs, prev.gs) * d, st(q.x, q.z, prev.x, prev.z) - Math.max(q.ng, prev.ng) * d * 1.001, st(q.mx, q.mz, prev.mx, prev.mz) - Math.max(q.mg, prev.mg) * d * 1.001); if (e > 0.05) e = fineStep(prev, q, d); K.stepMax = Math.max(K.stepMax, e); if (e > RULE.stepTolM) C.bad('step', m, t, `${r2(e)} m more than speed x time (${q.phase})`);
      const dh = Math.abs(angd(q.hdg, prev.hdg)), yaw = dh / d; if (yaw > m.yaw) { m.yaw = yaw; m.yawT = t; } if (yaw > K.yawMax) { K.yawMax = yaw; } if (yaw > RULE.yawMax) C.bad('yaw', m, t, `${r1(yaw)} deg/s (${q.phase})`); if (dh > 0.02) K.yaws[Math.min(39, Math.floor(yaw * 2))]++;
      const acc = (q.gs - prev.gs) / d; if (q.phase === prev.phase) { const A = q.phase === 'pushback' ? [RULE.accPush, -RULE.accPush] : q.phase === 'landing' ? [m.q && prev.t >= m.q[1].t1 ? RULE.acc : 0, -(heavy ? RULE.decLand.w : RULE.decLand.n)] : q.phase === 'takeoff' ? [heavy ? RULE.accTo.w : RULE.accTo.n, 0] : q.ground ? [RULE.acc, -RULE.dec] : null; if (A && (acc > A[0] * 1.02 + 0.03 || acc < A[1] * 1.02 - 0.03)) C.bad('acc', m, t, `${r2(acc)} m/s2 (${q.phase})`); if (A && q.phase !== 'landing' && q.phase !== 'takeoff') K.accMax = Math.max(K.accMax, Math.abs(acc)); }
      if (q.ground) { const ds = st(q.mx, q.mz, prev.mx, prev.mz); const lat = ds / d * yaw * RAD; if (q.phase === prev.phase && q.phase !== 'landing') K.latMax = Math.max(K.latMax, lat);
        win.push([t, ds, dh]); while (win.length > 4) win.shift(); if (win.length === 4) { let a = 0, b = 0; for (const w of win) { a += w[1]; b += w[2]; } if (b > 1) { const R = a / (b * RAD); const push = q.phase === 'pushback'; const M = push ? K.pushR : K.taxiR; if (R < (M.min ?? 1e9)) { M.min = R; M.at = [m.id, m.stand, t, m.icao]; } if (push) m.pushR = Math.min(m.pushR ?? 1e9, R); if (R < RULE.rMin * wb * 0.98) C.bad('radius', m, t, `${r1(R)} m, smallest possible ${r1(RULE.rMin * wb)} (${q.phase})`); } }
        if (q.phase === 'pushback') { m.turn += dh; m.net += angd(q.hdg, prev.hdg); m.pushLen += st(q.x, q.z, prev.x, prev.z); } }
      const dy = Math.abs(q.y - prev.y); if (dy > Math.max(Math.abs(q.vs), Math.abs(prev.vs)) * d * 1.05 + 0.1) C.bad('step', m, t, `height ${r2(dy)} m in ${d} s (${q.phase})`);
      if (q.phase !== prev.phase || q.ground !== prev.ground) m.joins.push([prev.t, t]);
      if (m.lift == null && m.role === 'dep' && prev.ground && !q.ground) m.lift = flip(x => m.pose(x).ground, prev.t, t); if (m.td == null && m.role === 'arr' && !prev.ground && q.ground) m.td = flip(x => m.pose(x).ground, prev.t, t);
      if (m.role === 'dep' && m.roll == null && q.phase === 'takeoff' && q.gs > 0) m.roll = prev.phase === 'takeoff' ? (prev.gs > 0 ? prev.t : flip(x => m.pose(x).gs > 0, prev.t, t) - 1) : flip(x => { const z = m.pose(x); return z.phase === 'takeoff'; }, prev.t, t);
    }
    if (q.ground && q.gs === 0) { if (!stop) stop = { a: prev && prev.gs > 0 ? flip(x => m.pose(x).gs > 0, prev.t, t) : t, x: q.x, z: q.z, hdg: q.hdg, phase: q.phase }; } else if (stop) { stop.b = flip(x => m.pose(x).gs > 0, prev.t, t); if (stop.b - stop.a > 300) m.stops.push(stop); stop = null; }
    // speed by the kind of lane under the centreline point
    if (q.ground && !m.planted && (t - T0) % 2000 < dt) { const ph = q.phase; if (ph === 'pushback') { if (q.gs > RULE.taxi.push + 0.03) C.bad('speed', m, t, `push ${r2(q.gs)} m/s`); } else if (ph === 'taxi' || ph === 'holding') { const lim = C.laneLimit(q.rx, q.rz, wide); if (lim != null && q.gs > lim + 0.06) C.bad('speed', m, t, `${r1(q.gs)} m/s where ${lim} is the limit`); } }
    prev = q; return q; };
  for (let t = T0; ; t += dt) { if (t > T1) t = T1; while (next <= t) { if (next < t && next > (prev ? prev.t : -1)) { const h = m.pose(next); put(h, next); } next += 1000; if (next > T1) break; } const q = sub(t); if ((t - C.t0) % 1000 === 0) put(q, t); if (t >= T1) break; }
  function put(q, t) { if (!q.ground) return; const n = G.t.length; if (n && t <= G.t[n - 1]) return; G.t.push(t); G.x.push(q.x); G.z.push(q.z); G.h.push(q.hdg); G.v.push(q.gs); }
  if (stop) { stop.b = T1; if (stop.b - stop.a > 300) m.stops.push(stop); }
  m.G = G; m.g0 = m.role === 'dep' || m.planted ? T0 : m.td ?? T1; m.g1 = m.role === 'dep' && !m.planted ? m.lift ?? T1 : T1;
  // pavement: nose wheel and both main wheels at 1 s, on the drawn and on the load-bearing polygons
  if (C.pave) for (let i = 0; i < G.t.length; i++) { const a = G.h[i] * RAD, fx = Math.sin(a), fz = -Math.cos(a), mx = G.x[i] - fx * wb, mz = G.z[i] - fz * wb, tr = S.track / 2; const W = [[G.x[i], G.z[i]], [mx - fz * tr, mz + fx * tr], [mx + fz * tr, mz - fx * tr]]; C.pv.n += 3;
    for (let k = 0; k < 3; k++) if (!C.pave.paved(W[k][0], W[k][1])) { const d = C.pave.dist(W[k][0], W[k][1]); C.pv.off++; C.pv.max = Math.max(C.pv.max, d); if (d > 0.5) C.pv.off05++; if (d > 2) C.pv.off2++; C.pv.mv.add(m.id); const c = Math.round(W[k][0] / 40) * 40 + ',' + Math.round(W[k][1] / 40) * 40; const e = C.pv.at.get(c) || { n: 0, d: 0, mv: new Set() }; e.n++; e.d = Math.max(e.d, d); e.mv.add(m.id); C.pv.at.set(c, e); if (d > 2) C.bad('pave2', m, G.t[i], `${k ? 'main' : 'nose'} wheel ${r1(d)} m off at ${Math.round(W[k][0])}, ${Math.round(W[k][1])}`); } else if (!C.pave.load(W[k][0], W[k][1])) C.pv.shoulder++; }
  // runway passages: the fuselage (nose tip to tail) inside the holding lines, 90 m either side of the axis
  for (const R of AX) {
    const inside = (x, z, h) => { const a = h * RAD, fx = Math.sin(a), fz = -Math.cos(a); const l1 = R.lat(x + fx * S.tipX, z + fz * S.tipX), l2 = R.lat(x + fx * S.tailX, z + fz * S.tailX); const near = l1 * l2 <= 0 ? 0 : Math.min(Math.abs(l1), Math.abs(l2)); if (near >= RULE.holdM - 1.2) return false; const s = R.s(x, z); return s > -60 && s < R.L + 60; };
    const at = (t) => { const q = m.pose(t); return inside(q.x, q.z, q.hdg); }; let a = null, any = null; const n = G.t.length;
    for (let i = 0; i < n; i++) { if (Math.abs(R.lat(G.x[i], G.z[i])) > 200) { if (a == null) continue; } const v = inside(G.x[i], G.z[i], G.h[i]); if (v && a == null) { a = i ? flip(at, G.t[i - 1], G.t[i]) : m.g0; any = { rw: R.id, a, i0: i }; } else if (!v && a != null) { any.b = flip(at, G.t[i - 1], G.t[i]); any.i1 = i; m.strip.push(any); a = null; } }
    if (a != null) { any.b = m.g1; any.i1 = n - 1; m.strip.push(any); }
  }
  for (const s of m.strip) { const R = AX.find(r => r.id === s.rw); const own = m.end && R.ends.includes(m.end); s.use = own && m.role === 'arr' && s.a <= m.td + 1000 ? 'arr' : own && m.role === 'dep' && s.b >= m.roll ? 'dep' : 'cross'; let lo = 1e9, hi = -1e9; for (let i = s.i0; i < Math.max(s.i0 + 1, s.i1); i++) { const a = G.h[i] * RAD, u = R.s(G.x[i] + Math.sin(a) * S.tipX, G.z[i] - Math.cos(a) * S.tipX), v = R.s(G.x[i] + Math.sin(a) * S.tailX, G.z[i] - Math.cos(a) * S.tailX); if (Math.min(Math.abs(R.lat(G.x[i], G.z[i]))) < 60) { lo = Math.min(lo, u, v); hi = Math.max(hi, u, v); } } s.lo = lo; s.hi = hi; }
  return m;
}
/** jumps at the instants where the phase, or air / ground, changes: 1 ms before against at */
function checkJoins(m, C, poseAt) {
  for (const [a, b] of m.joins) { let t = a; for (let k = 0; k < 4 && t < b; k++) { const key = (x) => { const q = m.pose(x); return q.phase + q.ground; }; if (key(t) === key(b)) break; const c = flip(key, t, b); jump(m, c, C, poseAt); t = c; } }
}
function jump(m, t, C, poseAt, what = null) {
  const A = poseAt(t - 1), B = poseAt(t); if (!A || !B) return; C.nJoin++; const d = Math.hypot(A.x - B.x, A.z - B.z), dh = Math.abs(angd(A.hdg, B.hdg)), dy = Math.abs(A.y - B.y), v = Math.max(A.gs, B.gs, A.noseGs || 0, B.noseGs || 0) / 1000; const J = C.join; J.pos = Math.max(J.pos, d - v); J.hdg = Math.max(J.hdg, dh); J.y = Math.max(J.y, dy - Math.max(Math.abs(A.vs), Math.abs(B.vs)) / 1000); J.att = Math.max(J.att, Math.abs((A.pitch || 0) - (B.pitch || 0))); for (const k of ['gear', 'flaps', 'spoilers']) J.conf = Math.max(J.conf, Math.abs((A[k] ?? 0) - (B[k] ?? 0)));
  const name = what || `${A.phase} -> ${B.phase}`; if (d - v > RULE.stepTolM) C.bad('jump', m, t, `position ${r2(d)} m (${name})`); if (dh > RULE.hdgStep) C.bad('jump', m, t, `heading ${r1(dh)} deg (${name})`); if (dy > 0.05 + Math.max(Math.abs(A.vs), Math.abs(B.vs)) / 1000) C.bad('jump', m, t, `height ${r2(dy)} m (${name})`);
}

// ================================================================================================ contacts
/**
 * Smallest distance of every pair that comes within `watch` m, and how long it stays under 3 m and at 0. parked: per stand the sorted
 * occupancies [{a, b, af, icao, x, z, hdg}]. Returns [{A, B, kind: 'mm' | 'mp', min, t, parts, s0 (s in contact), s3, vA, vB}]
 */
export function contacts(M, parked, C, watch = 10) {
  const P = new Map(); const at0 = C.t0, L = M.filter(m => m.G.t.length).sort((a, b) => a.g0 - b.g0); let evals = 0;
  const bodyAt = (m, k) => {   // cached 1 s bodies (three per movement)
    const c = m.cache || (m.cache = [{ k: -1, b: new Body(m.S) }, { k: -1, b: new Body(m.S) }, { k: -1, b: new Body(m.S) }]); const e = c[((k % 3) + 3) % 3]; if (e.k === k) return e.b; e.k = k; const t = at0 + k * 1000; const G = m.G; const i = Math.round((t - G.t[0]) / 1000);
    if (i >= 0 && i < G.t.length && G.t[i] === t) e.b.set(G.x[i], G.z[i], G.h[i]); else { const q = m.pose(Math.max(m.g0, Math.min(m.g1, t))); e.b.set(q.x, q.z, q.hdg); } return e.b; };
  const fine = [new Map(), new Map()]; const fb = (m, w) => { let b = fine[w].get(m.S); if (!b) fine[w].set(m.S, b = new Body(m.S)); return b; };
  const dAt = (A, B, t, max) => { evals++; const q = A.pose(Math.max(A.g0, Math.min(A.g1, t))); const a = fb(A, 0).set(q.x, q.z, q.hdg); let b; if (B.static) b = B.body; else { const r = B.pose(Math.max(B.g0, Math.min(B.g1, t))); b = fb(B, 1).set(r.x, r.z, r.hdg); } return gap(a, b, max); };
  const path1 = (m, k) => { const a = bodyAt(m, k), b = bodyAt(m, k + 1); return Math.hypot(a.cx - b.cx, a.cz - b.cz) + Math.abs(angd(a.hdg, b.hdg)) * RAD * m.S.R; };
  const pair = (A, B, k, D, kind) => {
    const a0 = bodyAt(A, k), a1 = bodyAt(A, k + 1), b0 = B.static ? B.body : bodyAt(B, k), b1 = B.static ? B.body : bodyAt(B, k + 1); const lim = watch + D;
    const c0 = Math.hypot(a0.cx - b0.cx, a0.cz - b0.cz) - A.S.R - B.S.R, c1 = Math.hypot(a1.cx - b1.cx, a1.cz - b1.cz) - A.S.R - B.S.R; if (Math.min(c0, c1) > lim) return;
    const key = A.id + '|' + B.id; let e = P.get(key); if (e && D === 0 && e.k === k - 1) { e.k = k; if (e.d <= 0) e.s0++; if (e.d < 3) e.s3++; return; }   // (both stand still)
    const d0 = e && e.k === k - 1 ? e.d : gap(a0, b0, lim), d1 = gap(a1, b1, lim), parts = lastPair; evals += 2; if (Math.min(d0, d1) >= lim) { if (e) { e.k = k; e.d = d1; } return; }
    if (!e) { P.set(key, e = { A, B, kind, min: 1e9, t: 0, parts: '', s0: 0, s3: 0, first: at0 + k * 1000 }); }
    const see = (d, t, pt) => { if (d < e.min) { e.min = d; e.t = t; e.parts = pt; } }; see(d0, at0 + k * 1000, lastPair); see(d1, at0 + (k + 1) * 1000, parts); e.k = k; e.d = d1; const bound = (d0 + d1 - D * 1.02 - 0.02) / 2;
    if (bound < 3 || bound < e.min - 0.15) {
      let p = d0; for (let i = 1; i <= 10; i++) { const t = at0 + k * 1000 + i * 100; const d = i === 10 ? d1 : dAt(A, B, t, lim); see(d, t, i === 10 ? parts : lastPair);
        if (p > 0 && d > 0 && (p + d - D * 0.13) / 2 <= 0) for (let j = 1; j < 10; j++) { const q = dAt(A, B, t - 100 + j * 10, lim); see(q, t - 100 + j * 10, lastPair); if (q <= 0) e.s0 += 0.01; }
        if (d <= 0) e.s0 += 0.1; if (d < 3) e.s3 += 0.1; p = d; }
    }
  };
  const kEnd = Math.ceil((Math.max(...L.map(m => m.g1)) - at0) / 1000); let act = [], i = 0; const ST = [...(parked || new Map()).entries()].map(([name, list]) => ({ name, list, x: list.length ? list[0].x : 0, z: list.length ? list[0].z : 0, p: 0 })).filter(s => s.list.length);
  for (let k = L.length ? Math.floor((L[0].g0 - at0) / 1000) : 0; k <= kEnd; k++) {
    const t = at0 + k * 1000; while (i < L.length && L[i].g0 < t + 1000) act.push(L[i++]); if (act.some(m => m.g1 <= t)) act = act.filter(m => m.g1 > t); const D = act.map(m => path1(m, k));
    for (let a = 0; a < act.length; a++) {
      for (let b = a + 1; b < act.length; b++) { const A = act[a], B = act[b]; if (A.af === B.af) continue; const x = bodyAt(A, k), y = bodyAt(B, k); if (Math.abs(x.cx - y.cx) > 130 || Math.abs(x.cz - y.cz) > 130) continue; pair(A, B, k, D[a] + D[b], 'mm'); }
      const A = act[a], x = bodyAt(A, k); if (D[a] === 0 && !(k * 1000 + at0 <= A.g0)) continue;   // (a standing aircraft cannot approach a parked one)
      for (const s of ST) { const dx = x.cx - s.x, dz = x.cz - s.z; if (dx > 130 || dx < -130 || dz > 130 || dz < -130) continue; for (const v of s.list) if (v.a < t + 1000 && v.b > t && v.af !== A.af) pair(A, v.mover || (v.mover = { id: 'P' + v.id, af: v.af, icao: v.icao, S: shapeOf(v.icao), static: true, stand: s.name, body: new Body(shapeOf(v.icao)).set(v.x, v.z, v.hdg) }), k, D[a], 'mp'); }
    }
    if (C.each) C.each(k, t, act, bodyAt);
  }
  C.evals = evals; return [...P.values()].filter(e => e.min < watch);
}

// ================================================================================================ one day
function hold(lat) { return Math.abs(Math.abs(lat) - RULE.holdM) < 9; }
/** speed limit by the lanes within 8 m of a point (a merged fillet keeps within 8 m of its lanes): the highest of them */
function laneIndex(G) {
  const C = 40, M = new Map(); for (const l of G.links) { if (l.status !== 'open' || l.kind === 'push') continue; for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 15)); const seen = new Set(); for (let k = 0; k <= n; k++) { const x = Math.floor((a[0] + (b[0] - a[0]) * k / n) / C), z = Math.floor((a[1] + (b[1] - a[1]) * k / n) / C); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const c = (x + u) * 100003 + z + v; if (seen.has(c)) continue; seen.add(c); let q = M.get(c); if (!q) M.set(c, q = []); q.push([a[0], a[1], b[0], b[1], l]); } } } }
  const near = (x, z, r) => { const o = []; for (const e of M.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) || []) if (ps2(x, z, e[0], e[1], e[2], e[3]) <= r * r) o.push(e); return o; };
  const limit = (x, z, wide) => { let v = null; for (const e of near(x, z, 8)) { const l = e[4]; const q = l.kind === 'runway' || l.use === 'arrival' && l.kind === 'taxiway' ? RULE.taxi.rapid : l.kind === 'taxiway' ? (wide ? RULE.taxi.w : RULE.taxi.n) : l.kind === 'taxilane' ? RULE.taxi.lane : RULE.taxi.lead; v = Math.max(v ?? 0, q); } return v; };
  return { near, limit };
}
/** wind from the raw text: {dir, ms} or null (calm, variable); visibility in m with the RVR of an end */
export function wx(raw) {
  const w = raw.match(/\b(\d{3}|VRB)(\d{2,3})(?:G\d{2,3})?(MPS|KT)\b/); const o = { dir: null, ms: 0, vis: null, rvr: {} }; if (w) { o.ms = +w[2] * (w[3] === 'KT' ? 0.514444 : 1); if (w[1] !== 'VRB' && +w[2] > 0) o.dir = +w[1]; }
  const v = raw.replace(/^.*?(MPS|KT)( \d{3}V\d{3})?/, '').match(/^ (CAVOK|\d{4})\b/); if (v) o.vis = v[1] === 'CAVOK' ? 10000 : +v[1]; for (const r of raw.matchAll(/\bR(\d\d[LCR]?)\/([PM]?)(\d{4})/g)) o.rvr[r[1]] = +r[3]; return o;
}

export function runDay(name, opt = {}) {
  const T00 = performance.now(); const sc = scenario(name); if (!sc) return { name, label: SCENARIOS[name].label, skipped: 'the local tables (refs/cache/observed_elsewhere) are not here', rows: [] };
  const priv = sc.local; const d = data(), plan = sc.plan, t0 = plan.t0, t1 = plan.t1; const rows = [], ex = {}, agg = { name, label: sc.label, test: sc.test, planHash: priv ? null : plan.hash };
  const row = (id, rule, target, value, okv, more = {}) => rows.push({ id, rule, target, value: String(value), status: okv === null ? 'info' : okv ? 'pass' : 'fail', ...more });
  const C = { t0, axes: runwayAxes(d.airport), pave: makePave(d), pv: { n: 0, off: 0, off05: 0, off2: 0, shoulder: 0, max: 0, mv: new Set(), at: new Map() }, kin: { n: 0, stepMax: -1e9, yawMax: 0, yaws: Array(40).fill(0), accMax: 0, latMax: 0, pushR: {}, taxiR: {} }, join: { pos: -1e9, hdg: 0, y: -1e9, att: 0, conf: 0 }, nJoin: 0, bad: (k, m, t, s) => { const L = ex[k] || (ex[k] = []); const u = L.find(e => e.id === m.id && e.s0 === s.replace(/[\d.-]+/g, '')); if (u) { u.n++; return; } L.push({ id: m.id, icao: m.icao, stand: m.stand, end: m.end, t: locm(t), what: s, n: 1, s0: s.replace(/[\d.-]+/g, '') }); } };
  const lanes = laneIndex(d.taxigraph); C.laneLimit = lanes.limit; const fails = (k) => (ex[k] || []); const show = (k, n = 6) => fails(k).slice(0, n).map(e => ({ ...e, s0: undefined }));

  // ---- commit
  const sim = sc.sim({ params: { trajCache: 4000 } }); const p0 = performance.now(); const c0 = sim.commitUntil(t1); agg.commitMs = Math.round(performance.now() - p0); const st = sim.stats(); const hashes = sim.hashes(); agg.commit = priv ? null : hashes.commit;
  const R = sim.records(), live = R.filter(r => !r.gone); const M = live.map(r => moverOf(sim, r)); const byId = new Map(M.map(m => [m.id, m])); const tS0 = performance.now(); for (const m of M) scanMover(m, C, opt.quick ? { dt: 1000 } : {}); agg.scanMs = Math.round(performance.now() - tS0);
  const A = M.filter(m => m.role === 'arr').sort((a, b) => a.td - b.td), D = M.filter(m => m.role === 'dep').sort((a, b) => a.roll - b.roll); const afIx = new Map(plan.airframes.map(a => [a.id, a]));
  row('drawn', 'every movement of the plan is drawn', 'dropped 0, diversions counted', `${live.length} of ${plan.movements.length} drawn, dropped ${st.dropped}, diverted ${st.diverted}, unplaced by the plan ${plan.stats.unplaced ?? 0}`, c0.done && st.dropped === 0 && live.length + st.diverted === plan.movements.length && !(plan.stats.unplaced > 0));

  // ---- the state at 10 s against the trajectories, presence, 1 ms joins
  const stands = new Map(d.stands.stands.map(s => [s.name, s])); const E = sim.events(t0 - 1, t1); const S0 = sim.stateAt(t0); const occ = new Map(); const put = (s, v) => { if (!occ.has(s)) occ.set(s, []); occ.get(s).push(v); }; let nId = 0; const afIcao = (id) => { const a = afIx.get(id); return a && a.icao; };
  for (const a of S0.aircraft) if (a.phase === 'gate' || a.phase === 'parked') put(a.stand, { id: nId++, a: t0, b: 1e18, af: a.id, icao: a.icao, x: a.x, z: a.z, hdg: a.hdg, night: true });
  for (const e of E) { if (e.kind === 'onblock') { const s = stands.get(e.stand); put(e.stand, { id: nId++, a: e.t, b: 1e18, af: e.data.af, icao: e.data.icao, x: s.nose[0], z: s.nose[1], hdg: s.hdg, mv: e.mv }); } else if (e.kind === 'pushstart') { const v = (occ.get(e.stand) || []).filter(q => q.af === e.data.af).pop(); if (v) { v.b = e.t; v.dep = e.mv; } else C.bad('presence', { id: e.mv, icao: '', stand: e.stand }, e.t, 'a push from a stand without an aircraft'); } else if (e.kind === 'pushend') { const v = (occ.get(e.stand) || []).filter(q => q.af === e.data.af).pop(); if (v) v.clear = e.t; } }
  const parkedAt = (t) => { const o = new Map(); for (const [s, L] of occ) for (const v of L) if (v.a <= t && t < v.b) o.set(v.af, s); return o; };
  let nState = 0, worst = 0, msState = 0, peak = 0, peakMs = 0; const seen = new Map(); const K0 = { t: t0 }; const step = opt.quick ? 20000 : 10000;
  const stateAt = (t) => { const a = performance.now(); const s = sim.stateAt(t); msState += performance.now() - a; nState++; return s; };
  const grid = []; for (let t = t0; t < t1; t += step) grid.push(Math.min(t1 - 1, t + Math.floor(((t - t0) / step * 1237) % (step - 1)))); let was = null;
  for (const t of grid) {
    const s = stateAt(t); const ids = new Set(); const pk = parkedAt(t); let np = 0; peak = Math.max(peak, s.aircraft.length);
    for (const a of s.aircraft) {
      if (ids.has(a.id)) C.bad('presence', { id: a.mv, icao: a.icao, stand: a.stand }, t, 'drawn twice'); ids.add(a.id);
      if (a.phase === 'gate' || a.phase === 'parked') { np++; const v = stands.get(a.stand); if (pk.get(a.id) !== a.stand || Math.hypot(a.x - v.nose[0], a.z - v.nose[1]) > 0.01) C.bad('presence', { id: a.mv, icao: a.icao, stand: a.stand }, t, 'parked aircraft and events disagree'); continue; }
      const m = byId.get(a.mv); if (!m) { C.bad('presence', { id: a.mv, icao: a.icao }, t, 'no trajectory for a drawn aircraft'); continue; } const q = m.pose(t); worst = Math.max(worst, Math.hypot(a.x - q.x, a.z - q.z), Math.abs(a.y - q.y), Math.abs(angd(a.hdg, q.hdg))); if (a.phase !== q.phase) C.bad('presence', m, t, 'another phase than its trajectory');
    }
    if (np !== pk.size) C.bad('presence', { id: '-', icao: '' }, t, `${np} parked aircraft drawn, ${pk.size} by the events`);
    if (was) for (const [id, q] of was) if (!ids.has(id) && q.ground) C.bad('presence', { id: q.mv, icao: q.icao, stand: q.stand }, t, 'an aircraft on the ground vanishes'); if (was) for (const a of s.aircraft) if (!was.has(a.id) && a.ground) C.bad('presence', { id: a.mv, icao: a.icao, stand: a.stand }, t, 'an aircraft appears on the ground'); was = new Map(s.aircraft.map(a => [a.id, a]));
  }
  if (!opt.quick) for (const m of M) { const poseAt = (t) => stateAt(t).aircraft.find(a => a.id === m.af); checkJoins(m, C, poseAt); jump(m, m.role === 'dep' ? m.t0 : m.t1, C, poseAt, m.role === 'dep' ? 'parked -> push' : 'taxi -> on block'); }
  row('state', 'stateAt draws the committed trajectories; no aircraft twice, none appears or vanishes on the ground', '0', `${fails('presence').length} cases in ${nState} states, largest difference ${worst.toExponential(1)} m`, fails('presence').length === 0 && worst < 1e-6, { ex: show('presence') });
  if (!opt.quick) row('joins', 'every phase change found to 1 ms: no jump in position, heading or height', `<= v dt + ${RULE.stepTolM} m, ${RULE.hdgStep} deg, 0.05 m`, `${C.nJoin} changes: ${r2(Math.max(0, C.join.pos))} m, ${r2(C.join.hdg)} deg, height ${r2(Math.max(0, C.join.y))} m, pitch ${r2(C.join.att)} deg, gear / flaps / spoilers ${r2(C.join.conf)}`, fails('jump').length === 0 && C.join.att < 0.1 && C.join.conf < 0.02, { ex: show('jump') });

  // ---- counts per hour, night, delays against the plan
  const prof = d.inputs.profile, tot = d.inputs.totals.find(x => plan.day >= x.from && plan.day <= x.to); const N = tot ? tot.perDay : null; const ord = [...Array(24)].map((_, i) => (i + 4) % 24); const shape = (a) => { const s = a.reduce((x, y) => x + y, 0); return a.map(x => x / s); };
  const cnt = (L, f) => { const o = Array(24).fill(0); for (const m of L) o[hr(f(m))]++; return o; }; const role = { arr: plan.movements.filter(m => m.role === 'arr'), dep: plan.movements.filter(m => m.role === 'dep') }; const sched = { arr: cnt(role.arr, m => m.tSched), dep: cnt(role.dep, m => m.tSched) }, flown = { arr: cnt(A, m => m.td), dep: cnt(D, m => m.roll) }; const want = {}, conv = {}; agg.hours = { sched, flown };
  if (N && !plan.shiftedN) { const free = name !== 'fog';
    let out = [], outC = [], worstC = 0; for (const k of ['arr', 'dep']) {
      want[k] = shape(prof[k]).map(x => x * N / 2); conv[k] = Array(24).fill(0); // the delay bands of the inputs, each uniform, spread minute by minute
      for (let h = 0; h < 24; h++) for (const b of d.inputs.delays.bands) for (let u = 0; u < 60; u += 2) for (let v = 0; v < 20; v++) { const t = h * 60 + u + 1 + (b.minS + (b.maxS - b.minS) * (v + 0.5) / 20) / 60; conv[k][((Math.floor(t / 60) % 24) + 24) % 24] += want[k][h] * b.p / 600; }
      for (const h of ord) { if (Math.abs(sched[k][h] - want[k][h]) > RULE.hourTol(want[k][h]) + 0.5) out.push(`${k} ${h}h ${sched[k][h]}/${r1(want[k][h])}`); const e = Math.abs(flown[k][h] - conv[k][h]); worstC = Math.max(worstC, e); if (e > RULE.hourTol(conv[k][h]) + 0.5) outC.push(`${k} ${h}h ${flown[k][h]}/${r1(conv[k][h])}`); }
    }
    agg.target = want; agg.conv = conv; const n = plan.movements.length; row('counts', 'scheduled movements per hour against the profile', 'within max(2, 10 %) per hour, day total +-2 %', `${out.length} of 48 role-hours outside; day ${n} of ${N}`, out.length === 0 && Math.abs(n - N) <= RULE.dayTol * N, { ex: out });
    // how often a perfect simulator would stay inside: the same schedule, delays drawn again from the bands (2,000 days)
    let s = 12345; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; }; const nOut = []; for (let it = 0; it < 400; it++) { let q = 0; for (const k of ['arr', 'dep']) { const o = Array(24).fill(0); for (const m of role[k]) { let u = rnd(), dl = 0; for (const b of d.inputs.delays.bands) { if (u < b.p) { dl = b.minS + rnd() * (b.maxS - b.minS); break; } u -= b.p; } o[hr(m.tSched + dl * 1000)]++; } for (const h of ord) if (Math.abs(o[h] - conv[k][h]) > RULE.hourTol(conv[k][h]) + 0.5) q++; } nOut.push(q); }
    agg.hourOut = { flown: outC.length, model50: Q(nOut, 0.5), model95: Q(nOut, 0.95) };
    row('hours', 'simulated movements per hour against the profile convolved with the delays', 'within max(2, 10 %) per hour', `${outC.length} of 48 role-hours outside, largest difference ${r1(worstC)}; the delay draw alone gives ${Q(nOut, 0.5)} (95 %: ${Q(nOut, 0.95)})`, free ? outC.length === 0 : null, { ex: outC, note: `with random delays of these bands a day has ${Q(nOut, 0.05)}-${Q(nOut, 0.95)} hours outside before any runway or taxiway is simulated` });
    row('hours95', 'the same count against what the delay draw alone gives', `<= ${Q(nOut, 0.95)} (95 % of 400 draws)`, outC.length, free ? outC.length <= Q(nOut, 0.95) : null);
  }
  const isNight = (t) => hr(t) >= 1 && hr(t) < 6, cl = sc.notams.filter(n => n.kind === 'rwy_closed' && n.target.runway === '18L/36R').flatMap(n => n.windows), inC = (t) => cl.some(w => t >= w[0] && t < w[1]); const nS = plan.movements.filter(m => !m.shifted && isNight(m.tSched)).length, nF = M.filter(m => isNight(m.role === 'arr' ? m.td : m.roll) && !byShift(m)), nU = nF.filter(m => isNight(m.rec.m.tSched)).length, nA = A.filter(m => inC(m.td)).length; function byShift(m) { return !!m.rec.m.shifted; }
  row('night', 'movements 01:00-05:59: only delayed ones; no landing while F4551 is in force', '0 scheduled, 0 landings', `${nS} scheduled, ${nF.length} flown (all delayed: ${nU === 0}), ${nA} landings in a closure`, nS === 0 && nU === 0 && nA === 0);

  // ---- stands
  { let dbl = 0, excl = 0, fit = 0, closed = 0, buf = 0, short = 0, gapMin = 1e18; const exs = []; const say = (s) => { if (exs.length < 8) exs.push(s); }; const CM = d.stands.class_max; const SC = sc.notams.filter(n => n.kind === 'stand_closed'); const V = []; for (const [s, L] of occ) { L.sort((a, b) => a.a - b.a); for (const v of L) { v.end = v.clear ?? (v.dep && byId.get(v.dep) ? byId.get(v.dep).rec.pushEnd : t1 + H); V.push([s, v]); const S = stands.get(s), T = shapeOf(v.icao), p = perfOf(v.icao); const span = Math.max(T.span, /^biz/.test(T.key) ? 0 : p.spanCm / 100), len = Math.max(T.L, /^biz/.test(T.key) ? 0 : p.lenCm / 100); const mx = CM[S.cls] || CM.C; if (span > Math.min(mx[0], (S.span_max || 99) + 0.1) + 0.01 || len > Math.min(mx[1], (S.len_max || 99) + 0.1) + 0.01) { fit++; say(`${v.icao} does not fit ${s}`); } for (const n of SC) if (String(n.target.stand) === s && n.windows.some(w => v.a < w[1] && Math.min(v.end, t1) > w[0])) { closed++; say(`${s} used while closed`); } }
      const ent = (v) => (v.mv && byId.get(v.mv) ? entry(byId.get(v.mv)) : v.a); for (let i = 1; i < L.length; i++) { const g = L[i].a - L[i - 1].end; gapMin = Math.min(gapMin, g); const en = Math.min(ent(L[i]), L[i].a); if (en < L[i - 1].end) { dbl++; say(`${s} entered ${loc(en)}, still occupied until ${loc(L[i - 1].end)}`); } if (g < RULE.bufferMs) short++; } for (const e of stands.get(s).excl || []) if (e > s) for (const v of L) for (const u of occ.get(e) || []) if (ent(v) < u.end && ent(u) < v.end) { excl++; say(`${s} and ${e} at once ${loc(Math.max(v.a, u.a))}`); } }
    function entry(m) { const w = m.stops.filter(x => m.t1 - x.b < 4 * MIN); return w.length ? w[w.length - 1].b : m.t1 - 60000; }   // leaves its last stop: the lead-in begins
    // the plan's own 10 min buffer, from the movements alone
    const PV = new Map(); for (const a of plan.airframes) { const L = plan.movements.filter(m => m.af === a.id).sort((x, y) => x.tBlock - y.tBlock); let on = null; for (const m of L) { if (m.role === 'arr') on = m; else { const s = m.stand; if (!PV.has(s)) PV.set(s, []); PV.get(s).push([on ? on.tBlock : t0 - H, m.tBlock]); on = null; } } if (on) { if (!PV.has(on.stand)) PV.set(on.stand, []); PV.get(on.stand).push([on.tBlock, t1 + H]); } } let planBuf = 0; if (!plan.shiftedN) for (const L of PV.values()) { L.sort((a, b) => a[0] - b[0]); for (let i = 1; i < L.length; i++) if (L[i][0] - L[i - 1][1] < RULE.bufferMs) planBuf++; }
    row('stands', 'stands: double occupancy, exclusive pairs, closed stands, span and length', '0', `${dbl} / ${excl} / ${closed} / ${fit}; plan gaps under the 10 min buffer ${planBuf}; as flown the smallest gap is ${Math.round(gapMin / 1000)} s, ${short} of ${V.length} under 10 min (a late departure uses the buffer)`, dbl + excl + closed + fit + planBuf === 0, { ex: priv ? [] : exs });
    // neighbours: no entry or push at two adjacent stands at once
    let adj = 0; const ax = [], act = new Map(); for (const [s, v] of V) { const L = act.get(s) || []; if (v.mv && byId.get(v.mv)) L.push([entry(byId.get(v.mv)), v.a, v.mv]); if (v.dep && byId.get(v.dep)) L.push([v.b, v.end, v.dep]); act.set(s, L); } for (const s of d.stands.stands) for (const k of ['left', 'right']) { const n = ((s.cls_evidence || {}).neighbours || {})[k]; if (!n || n[1] > 80 || !(s.name < n[0])) continue; for (const a of act.get(s.name) || []) for (const b of act.get(n[0]) || []) if (a[0] < b[1] && b[0] < a[1]) { adj++; if (ax.length < 6) ax.push(`${s.name} / ${n[0]} ${loc(Math.max(a[0], b[0]))} ${a[2]} ${b[2]}`); } }
    row('adjacent', 'no entry or push at two neighbouring stands at the same time (within 80 m; AIP (mirror) AD 2.20 3.2.2.1)', '0', adj, adj === 0, { ex: priv ? [] : ax });
    // aircraft on each side against the stands there
    const side = (n) => { const a = stands.get(n).area; return /^(T1|east)/.test(a) ? 'T1' : /^business/.test(a) ? 'BIZ' : 'T2'; }; const cap = {}; for (const s of d.stands.stands) { const k = side(s.name); cap[k] = cap[k] || { n: 0, w: 0 }; if (s.cls !== 'B') cap[k].n++; if ((CM[s.cls] || CM.C)[0] > 52) cap[k].w++; } for (const s of d.stands.stands) for (const e of s.excl || []) if (e > s.name && s.cls !== 'B' && stands.get(e).cls !== 'B') cap[side(s.name)].n--; const mx = { T1: { n: 0, w: 0 }, T2: { n: 0, w: 0 }, BIZ: { n: 0, w: 0 } }; const night = { T1: 0, T2: 0, BIZ: 0 }; agg.occ = { T1: [], T2: [] };
    for (let t = t0; t < t1; t += 5 * MIN) { const n = { T1: 0, T2: 0, BIZ: 0 }, w = { T1: 0, T2: 0, BIZ: 0 }; for (const [s, v] of V) if (v.a <= t && t < v.end) { const k = side(s); n[k]++; if (shapeOf(v.icao).span > 52) w[k]++; if (t === t0) night[k]++; } for (const k in mx) { mx[k].n = Math.max(mx[k].n, n[k]); mx[k].w = Math.max(mx[k].w, w[k]); } if ((t - t0) % (10 * MIN) === 0) { agg.occ.T1.push(n.T1); agg.occ.T2.push(n.T2); } }
    agg.cap = cap; row('capacity', 'aircraft on the stands of each side against their number', 'T1 and T2 within capacity', `T1 ${mx.T1.n} of ${cap.T1.n} (wide ${mx.T1.w} of ${cap.T1.w}), T2 ${mx.T2.n} of ${cap.T2.n} (wide ${mx.T2.w} of ${cap.T2.w})`, mx.T1.n <= cap.T1.n + 1 && mx.T2.n <= cap.T2.n && mx.T1.w <= cap.T1.w && mx.T2.w <= cap.T2.w);
    row('nightstop', 'plan: night-stoppers per side <= 0.85 x usable', `T1 ${Math.floor(0.85 * cap.T1.n)}, T2 ${Math.floor(0.85 * cap.T2.n)}`, `T1 ${night.T1}, T2 ${night.T2}`, night.T1 <= 0.85 * cap.T1.n && night.T2 <= 0.85 * cap.T2.n);
    // bridges and service
    let bad = 0, nb = 0; const bx = []; const last = new Map(); for (const e of E) { const k = e.stand; if (!k) continue; const l = last.get(k) || {}; const s = stands.get(k); const no = (w) => { bad++; if (bx.length < 6) bx.push(`${k} ${loc(e.t)} ${w}`); };
      if (e.kind === 'onblock') last.set(k, { on: e.t }); else if (e.kind === 'dock') { nb++; if (e.t !== l.on + 20000) no('dock not 20 s after on-block'); l.dock = e.t; } else if (e.kind === 'docked') l.docked = e.t; else if (e.kind === 'undock') { if (l.docked && l.docked > e.t) no('undock before docked'); l.un = e.t; last.set(k, l); } else if (e.kind === 'pushstart') { if (s.contact && (s.bridges || []).length) { const rw = (d.gateTimes.stands[k] || {})[e.data.typeKey]; const need = Math.max(150000, rw ? rw[1] * 1000 + 15000 : 0); if (l.un == null || e.t - l.un < need - 1) no(`undock ${l.un == null ? 'missing' : Math.round((e.t - l.un) / 1000) + ' s'} before the push`); } last.set(k, {}); } }
    row('bridges', 'bridges: dock 20 s after on-block, clear before the push', '0', `${bad} of ${nb} turn-ups and ${E.filter(e => e.kind === 'pushstart').length} pushes`, bad === 0, { ex: priv ? [] : bx }); }

  // ---- contacts, clearances, following, queues
  const follow = new Map(); const Kf = { n: 0 }; C.each = (k, t, act, bodyAt) => { if (act.length < 2) return; for (const A1 of act) { const a = bodyAt(A1, k); const vi = A1.G.v[Math.round((t - A1.G.t[0]) / 1000)]; if (!(vi > RULE.followMs)) continue; for (const B1 of act) { if (B1 === A1) continue; const b = bodyAt(B1, k); const dx = b.tailx - a.tipx, dz = b.tailz - a.tipz; const f = dx * a.fx + dz * a.fz; if (f < 0 || f > 120) continue; const l = dx * -a.fz + dz * a.fx; if (Math.abs(l) > 8 || a.fx * b.fx + a.fz * b.fz < 0.86) continue; const vb = B1.G.v[Math.round((t - B1.G.t[0]) / 1000)]; if (!(vb > RULE.followMs)) continue; const key = A1.id + '|' + B1.id, e = follow.get(key); if (!e || f < e.f) follow.set(key, { f, t, A: A1, B: B1, vA: vi, vB: vb, s: (e ? e.s : 0) + (f < RULE.followM ? 1 : 0) }); else if (f < RULE.followM) e.s++; } } };
  const parked = new Map([...occ].map(([s, L]) => [s, L.map(v => ({ ...v, b: Math.min(v.b, 1e18) }))])); const tc0 = performance.now(); const P = contacts(M, parked, C, 10); agg.contactMs = Math.round(performance.now() - tc0);
  const nm = (m) => (m.static ? `${m.icao} parked ${m.stand}` : `${m.id} ${m.icao} ${m.role} ${m.stand}`); const phaseAt = (m, t) => (m.static ? 'parked' : m.pose(Math.max(m.g0, Math.min(m.g1, t))).phase); const des = (e) => ({ t: locm(e.t), a: nm(e.A), b: nm(e.B), min: r2(e.min), contactS: r1(e.s0), under3S: r1(e.s3), parts: e.parts, phases: `${phaseAt(e.A, e.t)} / ${phaseAt(e.B, e.t)}`, at: (() => { const q = e.A.pose(Math.max(e.A.g0, Math.min(e.A.g1, e.t))); return `${Math.round(q.x)}, ${Math.round(q.z)}`; })() });
  P.sort((a, b) => a.min - b.min); const mm = P.filter(e => e.kind === 'mm'), mp = P.filter(e => e.kind === 'mp'); const le = (L, x) => L.filter(e => e.min <= x); agg.pairs = { contact: { mm: le(mm, 0).length, mp: le(mp, 0).length }, u3: { mm: le(mm, 3).length, mp: le(mp, 3).length }, u10: { mm: mm.length, mp: mp.length }, minMM: mm[0] ? r2(mm[0].min) : null, minMP: mp[0] ? r2(mp[0].min) : null };
  row('contact', 'no contact between two aircraft (drawn planforms, down to 0.1 s)', '0 moving / moving, 0 moving / parked', `${le(mm, 0).length} / ${le(mp, 0).length}`, le(P, 0).length === 0, { ex: priv ? [] : le(P, 0).map(des) });
  row('under3', 'pairs under 3 m', 'reported', `${le(mm, 3).length} moving / moving, ${le(mp, 3).length} moving / parked`, null, { ex: priv ? [] : le(P, 3).filter(e => e.min > 0).slice(0, 12).map(des) });
  row('taxisep', 'two moving aircraft', `>= ${RULE.taxiSepM} m`, `${mm.length} pairs under 10 m, smallest ${mm[0] ? r2(mm[0].min) + ' m' : '-'}`, mm.length === 0, { ex: priv ? [] : mm.filter(e => e.min > 0).slice(0, 12).map(des) });
  { // stopped against stopped
    const q = mm.filter(e => { if (e.min > 0) return false; const f = (m) => m.pose(Math.max(m.g0, Math.min(m.g1, e.t))).gs === 0; return f(e.A) && f(e.B); }); row('queue', 'two standing aircraft never overlap', '0', q.length, q.length === 0, { ex: priv ? [] : q.map(des) }); }
  { // wing tip against parked aircraft: the clearance class of the wider one; stands that are closer than that to begin with are set apart
    const lim = (e) => (Math.max(e.A.S.span, e.B.S.span) >= 36 ? RULE.wingM.D : RULE.wingM.C); const memo = new Map(); const still = (e) => { const s = stands.get(e.A.stand), k = e.A.stand + '|' + e.A.icao + '|' + e.B.stand + '|' + e.B.icao; if (!memo.has(k)) memo.set(k, gap(new Body(e.A.S).set(s.nose[0], s.nose[1], s.hdg), e.B.body, 40)); return memo.get(k); };
    const v = mp.filter(e => e.min < lim(e)), tight = v.filter(e => TIGHT.has([e.A.stand, e.B.stand].sort((a, b) => parseInt(a) - parseInt(b) || (a < b ? -1 : 1)).join('|'))), open = v.filter(e => !tight.includes(e)); agg.wing = { under: v.length, tight: tight.length, open: open.length };
    row('wing', 'moving against parked aircraft (MH 5001-2021 table 4.9.5)', '>= 4.5 m (span < 36 m) / 7.5 m, but for the 25 stand pairs built closer', `${v.length} passes closer, ${tight.length} of them at the 25 pairs (smallest ${tight[0] ? r2(tight[0].min) : '-'} m); ${open.length} elsewhere${open[0] ? ', smallest ' + r2(open[0].min) + ' m, stands ' + [...new Set(open.map(e => e.A.stand + ' beside ' + e.B.stand))].join(', ') : ''}`, open.length === 0, { ex: priv ? [] : open.slice(0, 60).map(e => ({ ...des(e), parkedGap: r2(still(e)) })) }); }
  { const F = [...follow.values()].filter(e => e.f < RULE.followM).sort((a, b) => a.f - b.f); agg.follow = { n: follow.size, under: F.length, min: F[0] ? r1(F[0].f) : null }; row('follow', 'following gap, nose tip to tail, both faster than 2 m/s', `>= ${RULE.followM} m`, `${F.length} of ${follow.size} pairs closer, smallest ${F[0] ? r1(F[0].f) + ' m' : '-'}`, F.length === 0, { ex: priv ? [] : F.slice(0, 8).map(e => ({ t: loc(e.t), follower: nm(e.A), leader: nm(e.B), gap: r1(e.f), v: `${r1(e.vA)} / ${r1(e.vB)} m/s`, seconds: e.s })) }); }

  // ---- blocks: from the route's blocks and the trajectory's own stations, nose in to tail out + 5 s
  { const W = new Map(), TW = new Map(); const add = (Mp, k, a, b, id) => { let L = Mp.get(k); if (!L) Mp.set(k, L = []); L.push([a, b, id]); };
    for (const m of M) {
      const g = m.role === 'dep' ? m.q[1] : m.q[2], rt = g.route, p = perfOf(m.icao), tail = p.lenCm - p.noseGearCm; const segs = g.segs; const when = (s) => { if (s <= segs[0].s0Cm) return segs[0].t0; let lo = 0, hi = segs.length - 1; if (s > segs[hi].s1Cm) return null; while (lo < hi) { const k = (lo + hi) >> 1; if (segs[k].s1Cm < s) lo = k + 1; else hi = k; } const q = segs[lo], T = q.t1 - q.t0; if (!T) return q.t0; const v = q.v0Cms / 1000, a = (q.s1Cm - q.s0Cm - v * T) / (T * T); let x = 0, y = T; for (let i = 0; i < 40 && y - x > 0.5; i++) { const k = (x + y) / 2; if (q.s0Cm + v * k + a * k * k < s) x = k; else y = k; } return q.t0 + y; };
      const out = (s) => { const t = when(s); if (t != null) { let k = t; for (const q of segs) if (q.s0Cm === s && q.s1Cm === s) k = q.t1; return k; } const over = (s - rt.lenCm) / 100; return m.role === 'dep' ? m.roll + 1000 * Math.sqrt(2 * Math.max(0, over) / (p.aToCms2 / 100)) : m.t1; };
      for (const b of rt.blocks) { if (b.res === false || b.kind === 'rwy' || b.kind === 'endbox' || b.kind === 'clear') continue; const a = b.s0Cm === 0 && m.role === 'dep' ? m.t0 : when(b.s0Cm) == null ? null : out(b.s0Cm), e = out(b.s1Cm + tail) + 5000; if (a == null) continue;   // (standing with the nose gear on the edge is not inside)
         add(W, b.id, a, e, m.id); if (b.kind === 'link' && b.twoWay && b.dir) add(TW, b.link, a, e, m.id + (b.dir > 0 ? '+' : '-')); }
      if (m.role === 'dep') for (const id of rt.push.resources) add(W, id, m.t0, m.q[1].t0 + 5000, m.id);
    }
    let n = 0, v = 0, big = 0, head = 0; const xs = [], pairs = new Set(); for (const [k, L] of W) { L.sort((a, b) => a[0] - b[0]); n += L.length; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j][0] < L[i][1]; j++) { if (L[i][2] === L[j][2]) continue; const o = Math.min(L[i][1], L[j][1]) - L[j][0]; if (o < 20) continue; v++; big = Math.max(big, o); const q = L[i][2] + '|' + L[j][2]; if (!pairs.has(q)) { pairs.add(q); if (xs.length < 8) xs.push(`${k} ${loc(L[j][0])} ${L[i][2]} ${L[j][2]} ${r1(o / 1000)} s`); } } }
    for (const [k, L] of TW) { L.sort((a, b) => a[0] - b[0]); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j][0] < L[i][1]; j++) if (L[i][2].slice(-1) !== L[j][2].slice(-1) && L[i][2].slice(0, -1) !== L[j][2].slice(0, -1) && Math.min(L[i][1], L[j][1]) - L[j][0] > 20) head++; }
    row('blocks', 'one aircraft per block, junction box and one-at-a-time lane (nose in to tail out + 5 s); no head-on on a two-way lane', '0', `${v} overlaps of ${pairs.size} pairs in ${n} windows${v ? ', longest ' + r1(big / 1000) + ' s' : ''}; ${head} head-on`, v === 0 && head === 0, { ex: priv ? [] : xs }); }

  // ---- runways
  const RW = runwayRules(M, A, D, C, sim, priv); for (const q of RW.rows) row(...q); agg.rwy = RW.agg;
  // direction: the ends in use against R(t), and the tail wind of every movement from the raw reports
  { const reps = sc.reports.map(r => ({ av: r.receiptTime ? Date.parse(r.receiptTime) + 12 * MIN : r.obsTime * 1000 + 20 * MIN, obs: r.obsTime * 1000, w: wx(r.rawOb) })).filter(r => r.obs >= t0 - 2 * H).sort((a, b) => a.obs - b.obs); const latest = (t) => { let b = null; for (const r of reps) if (r.av <= t && (!b || r.obs >= b.obs)) b = r; return b; }; let bad = 0, late = 0, tail = [], sw = []; const dx = []; let prevDir = null; for (let t = t0; t < t1; t += MIN) { const q = sim.runway(t); if (prevDir && q.dir !== prevDir) sw.push(flip(x => sim.runway(x).dir, t - MIN, t)); prevDir = q.dir; }
    for (const m of M) { const t = m.role === 'arr' ? m.td : m.roll; const q = sim.runway(t); const set = m.role === 'arr' ? q.arr : q.dep; if (!set.includes(m.end) && !(inC(t))) { const s = sw.filter(x => x <= t).pop(); if (s && t - s <= 20 * MIN) late++; else { bad++; if (dx.length < 6) dx.push(`${m.id} ${m.end} at ${loc(t)}, in use ${set.join()}`); } } const r = latest(t); if (r && r.w.dir != null) { const h = m.end[0] === '1' ? 177.34 : 357.34; const tw = -r.w.ms * Math.cos((r.w.dir - h) * RAD); tail.push(tw); } }
    agg.switches = sw.map(loc); row('direction', 'landing and take-off ends follow R(t); up to 20 min after a switch the old ends may finish', '0 others', `${bad} others, ${late} on the old end after ${sw.length} switch${sw.length === 1 ? '' : 'es'}; largest tail wind ${r1(Math.max(0, ...tail))} m/s, ${tail.filter(x => x > 5.15).length} movements above 10 kt`, bad === 0, { ex: priv ? [] : dx });
    // low visibility: RVR of the landing end, else the visibility, from the newest report that has reached the simulator
    const low = (t) => { const r = latest(t); if (!r) return false; const e = sim.runway(t).dir === '36' ? '36R' : '18L'; const v = r.w.rvr[e] ?? r.w.vis; return v != null && v < RULE.lowVisM; }; const td = A.filter(m => low(m.td)); let wins = [], cur = null; for (let t = t0; t < t1; t += MIN) { if (low(t)) { if (!cur) wins.push(cur = [t, t]); cur[1] = t + MIN; } else cur = null; }
    if (wins.length) { const late = td.filter(m => low(m.t0)), committed = late.filter(m => !low(m.rec.tc)); agg.lowvis = { windows: wins.map(w => w.map(loc).join('-')), landings: td.length, finals: late.length, decided: committed.length, diverted: st0(sim) }; row('lowvis', 'no final (12 km) begins while the newest report is below 550 m RVR / visibility', '0', `${wins.map(w => w.map(x => loc(x).slice(0, 5)).join('-')).join(', ')}: ${late.length} finals begin (${committed.length} of them decided before the report arrived), ${td.length} landings in all, diverted ${st0(sim)}`, late.length === 0, { ex: priv ? [] : late.slice(0, 12).map(m => `${m.id} ${m.end} touchdown ${loc(m.td)}, final from ${loc(m.t0)}`) }); }
    function st0(s) { return s.stats().diverted; } }
  // closure window: closed lanes, crossings, runway
  { const tw = sc.notams.find(n => n.kind === 'twy_closed' && n.target.routesVariant); const V = tw && d.routes.variants[tw.target.routesVariant]; if (V) { const inW = (t) => tw.windows.some(w => t >= w[0] && t < w[1]); const closed = new Set(V.closedLinks); let onC = 0, before = 0, cross = 0, started = 0, on18 = 0; const xx = []; for (const m of M) { const T = m.role === 'dep' ? m.t0 : m.td; const st = inW(T); if (st) started++; let hit = 0, i0 = null; for (let i = 0; i < m.G.t.length; i += 2) { if (!inW(m.G.t[i])) continue; const a = m.G.h[i] * RAD; const near = lanes.near(m.G.x[i], m.G.z[i], 3); if (near.length && near.every(e => { const l = Math.hypot(e[2] - e[0], e[3] - e[1]) || 1; return closed.has(e[4].id) && Math.abs(((e[2] - e[0]) * Math.sin(a) - (e[3] - e[1]) * Math.cos(a)) / l) > 0.8; })) { hit++; i0 = i0 ?? i; } } if (hit > 3) { if (st) { onC++; if (xx.length < 6) xx.push(`${m.id} ${m.role} ${m.stand} ${loc(m.G.t[i0])}: ${hit * 2} s on closed lanes`); } else before++; }
        for (const s of m.strip) if (s.rw === '18L/36R' && inC(s.a) && (inW(T))) { if (s.use !== 'cross') on18++; else { const g = m.G, i = Math.floor((s.i0 + s.i1) / 2); const R = C.axes.find(r => r.id === s.rw), q = R.s(g.x[i], g.z[i]); const refs = lanes.near(g.x[i], g.z[i], 25).map(e => e[4].ref); if (!refs.some(r => r === 'H4' || r === 'H7')) { cross++; if (xx.length < 8) xx.push(`${m.id} crosses 18L/36R at ${Math.round(q)} m (${[...new Set(refs)].join()})`); } } } }
      agg.closure = { started, onC, before, cross, on18 }; row('closure', 'F4551 / F4552: nobody on closed lanes, 18L/36R crossed only at H4 / H7 and used by nobody', '0 of the movements that start in the window', `${started} movements start in the window: ${onC} on closed lanes, ${cross} other crossings, ${on18} on the closed runway; ${before} that started earlier finish on a closed lane`, onC + cross + on18 === 0, { ex: priv ? [] : xx }); } }

  // ---- pavement
  { const p = C.pv, at = [...p.at].sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(([k, e]) => `${k}: ${e.n} samples of ${e.mv.size} movements, up to ${r1(e.d)} m`); agg.pave = { n: p.n, off: p.off, off05: p.off05, off2: p.off2, max: r1(p.max), mv: p.mv.size, shoulder: p.shoulder };
    row('pavement', 'nose and main wheels at 1 s on the drawn pavement', '0 off', `${p.off} of ${p.n} (${(100 * p.off / p.n).toFixed(3)} %), ${p.off05} more than 0.5 m and ${p.off2} more than 2 m off, farthest ${r1(p.max)} m, ${p.mv.size} movements; on shoulders ${p.shoulder}`, p.off === 0, { ex: at });
    let nA = 0, off = 0, far = 0, np = 0; const ax = []; for (const m of D) { const op = m.q[1].route.push.optionA; if (!op) continue; nA++; const b = new Body(m.S); for (let t = m.t0; t <= m.q[0].t1; t += 1000) { const q = m.pose(t); b.set(q.x, q.z, q.hdg); np++; let o = false; for (const s of b.P) if (s.name !== 'engine') for (let i = 0; i < s.v.length; i += 2) if (!C.pave.paved(s.v[i], s.v[i + 1])) { const q = C.pave.dist(s.v[i], s.v[i + 1]); far = Math.max(far, q); if (q > 0.05) { off++; o = true; } } if (o && ax.length < 6 && !ax.some(x => x.startsWith(m.id))) ax.push(`${m.id} ${m.icao} ${m.stand} ${loc(t)}`); } }
    row('optionA', 'pushes along a lane (option A): the whole planform on pavement', '0 outline points off', `${nA} pushes, ${off} points more than 5 cm off in ${np} poses, farthest ${r2(far)} m`, off === 0, { ex: priv ? [] : ax }); }

  // ---- kinematics
  { const k = C.kin; row('steps', 'no point moves farther than its own speed allows (0.5 s steps; height too)', '<= v dt + 0.1 m', `${fails('step').length} movements, largest excess ${r2(Math.max(0, k.stepMax))} m in ${k.n} steps`, fails('step').length === 0, { ex: show('step') });
    row('accel', 'accelerations inside the caps of s.4.4 (taxi +1.0 / -1.5, roll 2.0 / 1.7, push 0.3 m/s2)', '0 over', `${fails('acc').length} movements over; taxi and push at most ${r2(k.accMax)} m/s2`, fails('acc').length === 0, { ex: show('acc') });
    row('speeds', 'speeds inside the limit of the lane (12 / 10, 7, 3 m/s; push 1.2)', '0 over', `${fails('speed').length} movements over`, fails('speed').length === 0, { ex: show('speed') });
    const push = D.map(m => m.pushR).filter(x => x != null); const odd = D.filter(m => m.turn > 150 || (m.pushR ?? 99) < RULE.rMin * m.S.wb * 1.05).sort((a, b) => b.turn - a.turn); const yaw = M.filter(m => m.yaw > 12).sort((a, b) => b.yaw - a.yaw); agg.push = { n: D.length, len: [Q(D.map(m => m.pushLen), 0.5), Q(D.map(m => m.pushLen), 1)].map(r1), turn: [Q(D.map(m => m.turn), 0.5), Q(D.map(m => m.turn), 1)].map(r1), rMin: r1(Math.min(...push)), long: D.filter(m => m.pushLen > 150).length }; agg.yaw = { max: r1(k.yawMax), over12: yaw.length };
    row('radius', 'turn radius of the main gear', '>= 0.27 x wheelbase', `${fails('radius').length} movements below; smallest taxi ${r1(k.taxiR.min)} m, push ${r1(k.pushR.min)} m`, fails('radius').length === 0, { ex: show('radius') });
    row('yaw', 'yaw rate', `<= ${RULE.yawMax} deg/s`, `${fails('yaw').length} movements over, largest ${r1(k.yawMax)} deg/s, ${yaw.length} movements above 12`, fails('yaw').length === 0, { ex: show('yaw').concat(priv ? [] : yaw.slice(0, 4).map(m => `${m.id} ${m.icao} ${m.stand} ${loc(m.yawT)} ${r1(m.yaw)} deg/s`)) });
    row('pushes', 'pushes that turn more than 150 deg in all, or at the tightest radius', 'reported', `${odd.length} of ${D.length}; turned ${agg.push.turn.join(' (median), ')} deg (largest); length ${agg.push.len.join(' (median), ')} m (longest), ${agg.push.long} above 150 m`, null, { ex: priv ? [] : odd.slice(0, 8).map(m => `${m.id} ${m.icao} ${m.stand} > ${m.end} ${loc(m.t0)}: turned ${Math.round(m.turn)} deg (net ${Math.round(Math.abs(m.net))}), tightest ${r1(m.pushR)} m, ${Math.round(m.pushLen)} m long`) }); }

  // ---- waits and their causes
  const WC = waits(M, A, D, C, sim, RW, plan, d); for (const q of WC.rows) row(...q); agg.waits = WC.agg; if (!priv) agg.long = WC.long;
  agg.ground = []; for (let t = t0; t < t1; t += 10 * MIN) agg.ground.push(M.filter(m => m.g0 <= t && t < m.g1).length);

  // ---- determinism
  if (!opt.quick && !opt.once) { const T = [...Array(50)].map((_, i) => t0 + Math.round((i + 0.37) * (t1 - t0) / 50) + i * 211); const hs = (s, t) => { const q = s.stateAt(t), h = crypto.createHash('sha1'); const f = (x) => (typeof x === 'number' ? x.toFixed(4) : String(x)); for (const a of q.aircraft) h.update([a.id, a.mv, a.phase, a.stand, a.x, a.z, a.y, a.hdg, a.gs, a.pitch].map(f).join()); for (const [k, v] of [...q.stands].sort((a, b) => (a[0] < b[0] ? -1 : 1))) h.update([k, v.af, v.state, v.since, v.service, v.tDock, v.tUndock, v.tPush].map(f).join()); h.update(q.runway.dir + q.runway.arr + q.runway.dep); return h.digest('hex'); };
    const b = sc.sim({ fresh: true }); const w = [1, 2].map(k => t0 + Math.round(k * (t1 - t0) / 3)); let bad = 0; for (const j of [w[0], w[1], t1]) { b.commitUntil(j); for (const t of T) if (t <= j && t > j - (t1 - t0) / 3 && hs(b, t) !== hs(sim, t)) bad++; } const same = JSON.stringify(b.hashes()) === JSON.stringify(hashes); const back = [...T].reverse().filter(t => hs(b, t) !== hs(sim, t)).length;
    row('same', 'a second run with its own router, in three jumps, and scrubbed backwards', 'same plan hash, commit hash and 50 state hashes', `${same ? 'hashes equal' : 'HASHES DIFFER'}, ${bad} states differ forwards, ${back} backwards`, same && !bad && !back); }
  // ---- cost of a state
  { let mx = 0; const G = C.pv; const L = []; const tb = grid.reduce((b, t) => { const n = M.filter(m => m.t0 <= t && t < m.t1).length; return n > b[1] ? [t, n] : b; }, [t0, 0])[0]; for (let i = 0; i < 60; i++) { const a = performance.now(); sim.stateAt(tb + i * 37); L.push(performance.now() - a); } agg.stateMs = r2(Q(L, 0.5)); row('stateCost', 'stateAt with the most aircraft on the move', `<= ${RULE.costStateMs} ms`, `${r2(Q(L, 0.5))} ms (median of 60 at ${loc(tb)}), ${r2(msState / nState)} ms mean of the day`, Q(L, 0.5) <= RULE.costStateMs); }
  agg.ms = Math.round(performance.now() - T00); if (priv) for (const r of rows) delete r.ex; for (const r of rows) if (r.status === 'fail' && KNOWN[r.rule]) { r.status = 'known'; r.why = KNOWN[r.rule]; } return { name, label: sc.label, local: priv, rows, agg };
}

// ================================================================================================ runway rules
function runwayRules(M, A, D, C, sim, priv) {
  const rows = [], agg = {}; const X = {}; const say = (k, s) => { (X[k] || (X[k] = [])).push(s); }; const n = (k) => (X[k] || []).length; const AX = new Map(C.axes.map(r => [r.id, r])); const rwOf = (e) => C.axes.find(r => r.ends.includes(e)); const dirS = (R, e, s) => (R.ends[0] === e ? s : R.L - s);   // station from the landing / take-off end
  const poseS = (m, t) => { const q = m.pose(t), R = m.R, a = q.hdg * RAD; const u = dirS(R, m.end, R.s(q.x + Math.sin(a) * m.S.tipX, q.z - Math.cos(a) * m.S.tipX)), v = dirS(R, m.end, R.s(q.x + Math.sin(a) * m.S.tailX, q.z - Math.cos(a) * m.S.tailX)); return { tip: u, tail: v, y: q.y - 2.5, q }; };
  const cross = []; for (const m of M) for (const s of m.strip) if (s.use === 'cross') cross.push({ m, ...s });
  for (const m of A) { m.R = rwOf(m.end); const thr = m.R.ends[0] === m.end ? m.R.thr[0] : m.R.L - m.R.thr[1]; m.thrS = thr; m.thr = flip(t => poseS(m, t).tip >= thr, m.t0, m.td); const s = m.strip.find(x => x.use === 'arr'); m.vac = s ? s.b : m.td; const tail = (t) => { const q = m.pose(t), a = q.hdg * RAD; return Math.abs(m.R.lat(q.x + Math.sin(a) * m.S.tailX, q.z - Math.cos(a) * m.S.tailX)) >= RULE.holdM; }; m.rot = (tail(m.t1) ? flip(tail, Math.max(m.td, m.vac - 20000), Math.min(m.t1, m.vac + 60000)) : m.vac) - m.td; const e = poseS(m, m.td); m.exitS = s ? (() => { let h = -1e9; for (let i = s.i0; i < s.i1; i++) if (Math.abs(m.R.lat(m.G.x[i], m.G.z[i])) < 23) h = Math.max(h, dirS(m.R, m.end, m.R.s(m.G.x[i], m.G.z[i]))); return h; })() : e.tip; }
  for (const m of D) { m.R = rwOf(m.end); const s = m.strip.filter(x => x.use === 'dep').pop(); m.enter = s ? s.a : m.roll; m.far = poseS(m, m.t1).tail > m.R.L ? flip(t => poseS(m, t).tail > m.R.L, m.lift, m.t1) : m.t1; m.over = m.far; }
  const nmt = (m) => `${m.id} ${m.icao} ${m.end}`;
  // one runway, one aircraft, with the two exceptions of the design
  for (const R of C.axes) {
    const a = A.filter(m => m.R === R), dd = D.filter(m => m.R === R), cr = cross.filter(c => c.rw === R.id);
    for (let i = 1; i < a.length; i++) if (a[i].thr < a[i - 1].vac) say('inc', `${nmt(a[i])} over the threshold ${loc(a[i].thr)}, ${nmt(a[i - 1])} vacates ${loc(a[i - 1].vac)}`);
    for (let i = 1; i < dd.length; i++) if (dd[i].enter < dd[i - 1].lift) say('inc', `${nmt(dd[i])} enters ${loc(dd[i].enter)} before ${nmt(dd[i - 1])} is airborne ${loc(dd[i - 1].lift)}`);
    for (const x of a) for (const y of dd) if (y.enter < x.vac && y.far > x.thr) say('inc', `${nmt(y)} on the strip ${loc(y.enter)}-${loc(y.far)} with landing ${nmt(x)} ${loc(x.thr)}-${loc(x.vac)}`);
    for (const c of cr) {
      const S = (m) => { const u = dirS(R, m.end, c.lo), v = dirS(R, m.end, c.hi); return [Math.min(u, v), Math.max(u, v)]; };
      for (const m of a) { if (c.b <= m.thr - 9 * 60000 || c.a >= m.vac) continue; if (c.b <= m.thr) { if (c.b > m.thr - (RULE.crossClearS - RULE.tolS) * 1000) say('cross', `${nmt(c.m)} clears ${loc(c.b)}, ${r1((m.thr - c.b) / 1000)} s before ${nmt(m)} crosses the threshold`); continue; }
        const [lo, hi] = S(m); if (c.a < m.thr) { say('inc', `${nmt(c.m)} on 18L/36R ${loc(c.a)}-${loc(c.b)} when ${nmt(m)} crosses the threshold ${loc(m.thr)}`); continue; }
        if (lo > m.exitS + 5) { if (c.a < m.thr + RULE.crossBeyondS * 1000) say('cross', `${nmt(c.m)} enters ${loc(c.a)} beyond the exit of ${nmt(m)}, only ${r1((c.a - m.thr) / 1000)} s after its threshold`); continue; }
        const pass = poseS(m, Math.min(c.a, m.t1)); if (c.a < m.vac && pass.tail < hi || c.a < m.thr + RULE.crossNearS * 1000) say('cross', `${nmt(c.m)} enters ${loc(c.a)} at ${Math.round(lo)}-${Math.round(hi)} m from the threshold end, the tail of ${nmt(m)} is at ${Math.round(pass.tail)} m, clear of it ${poseS(m, Math.min(m.vac, m.t1)).tail >= hi ? r1((flip(t => poseS(m, t).tail >= hi, Math.min(c.a, m.vac - 1), m.vac) - c.a) / 1000) + ' s later' : 'only by leaving the runway ' + r1((m.vac - c.a) / 1000) + ' s later'}`); }
      for (const m of dd) { if (c.b <= m.enter || c.a >= m.far) continue; const [lo, hi] = S(m); if (c.a < m.roll + RULE.crossBlastS * 1000 || poseS(m, c.a).tail < hi) say('inc', `${nmt(c.m)} crosses ${R.id} ${loc(c.a)}-${loc(c.b)} with ${nmt(m)} on the strip ${loc(m.enter)}, roll ${loc(m.roll)}`); }
    }
  }
  rows.push(['runway', 'never two aircraft inside one runway strip, but for the crossing rules of s.4.6', '0 incursions', `${n('inc')} in ${A.length} landings, ${D.length} take-offs, ${cross.length} crossings`, n('inc') === 0, { ex: priv ? [] : (X.inc || []).slice(0, 8) }]);
  rows.push(['crossing', 'crossing: clear 10 s before the next threshold time; behind a landing only when it has passed, or 20 s after its threshold beyond its exit', '0', n('cross'), n('cross') === 0, { ex: priv ? [] : (X.cross || []).slice(0, 8) }]);
  // parallel landing
  for (const m of D) for (const a of A) if (a.R !== m.R && m.roll > a.td - RULE.parS[0] * 1000 + 20 && m.roll < a.td + RULE.parS[1] * 1000 - 20) say('par', `${nmt(m)} rolls ${loc(m.roll)}, ${r2((a.td - m.roll) / 1000)} s before ${nmt(a)} touches down`);
  rows.push(['parallel', 'no roll start from 40 s before to 10 s after a touchdown on the parallel runway', '0', n('par'), n('par') === 0, { ex: priv ? [] : (X.par || []).slice(0, 6) }]);
  // spacing at the threshold and in trail
  const gapT = [], gapM = []; let trailMin = 1e9; for (let i = 1; i < A.length; i++) { let j = i - 1; while (j >= 0 && A[j].R !== A[i].R) j--; if (j < 0) continue; const p = A[j], q = A[i]; if (q.thr - p.thr > 10 * 60000) continue; gapT.push(q.thr - p.thr); if (p.end !== q.end) continue; const d = q.thrS - poseS(q, Math.max(q.t0, p.thr)).tip; const far = p.thr < q.t0; const need = Math.max(RULE.thrSepM, 1852 * (p.heavy ? (q.heavy ? RULE.wakeNM.HH : q.wake === 'L' ? RULE.wakeNM.HL : RULE.wakeNM.HM) : q.wake === 'L' && p.wake === 'M' ? RULE.wakeNM.ML : 0)); if (!far) gapM.push(d); if (!far && d < need - 30) say('sep', `${nmt(q)} is ${Math.round(d)} m out when ${nmt(p)} crosses the threshold ${loc(p.thr)}, minimum ${Math.round(need)} m`);
    for (let t = Math.max(p.t0, q.t0); t <= p.thr; t += 5000) { const a = poseS(p, t), b = poseS(q, t), s = a.tip - b.tip; trailMin = Math.min(trailMin, s); if (s < RULE.inTrailM - 30 && Math.abs(a.y - b.y) < RULE.inTrailV) { say('trail', `${nmt(q)} ${Math.round(s)} m behind ${nmt(p)} at ${loc(t)}`); break; } } }
  rows.push(['spacing', 'landings at the threshold: 5 km or the wake minimum (heavy ahead: 5 NM, heavy behind heavy 4 NM)', '100 %', `${n('sep')} of ${gapM.length} pairs closer, smallest ${Math.round(Math.min(...gapM))} m; ${Math.round(Math.min(...gapT) / 1000)} s apart at least`, n('sep') === 0, { ex: priv ? [] : (X.sep || []).slice(0, 6) }]);
  rows.push(['trail', 'landings in trail on the drawn final: 2.5 NM or 1,000 ft', '0', `${n('trail')}, smallest ${trailMin < 1e9 ? Math.round(trailMin) + ' m' : '-'}`, n('trail') === 0, { ex: priv ? [] : (X.trail || []).slice(0, 6) }]);
  const roll = [], opp = [], hh = []; for (let i = 1; i < D.length; i++) { let j = i - 1; while (j >= 0 && D[j].R !== D[i].R) j--; if (j < 0) continue; const p = D[j], q = D[i], g = q.roll - p.roll; roll.push(g); const need = p.heavy && !q.heavy ? RULE.depHeavyS : RULE.depS; if (p.heavy && q.heavy && g < RULE.depHeavyS * 1000) hh.push(g); if (g < need * 1000 - 20) say('dep', `${nmt(q)} rolls ${Math.round(g / 1000)} s after ${nmt(p)} ${loc(p.roll)}`);
    if (p.end !== q.end && g < 15 * 60000) { const a = p.pose(Math.min(p.t1, q.enter)), b = q.pose(q.enter); const s = { t: loc(q.roll), first: nmt(p), second: nmt(q), rollGapS: Math.round(g / 1000), enterAfterFarS: Math.round((q.enter - p.far) / 1000), atEntry: `${Math.round(Math.hypot(a.x - b.x, a.z - b.z))} m away, ${Math.round(a.y - 2.5)} m high` }; opp.push(s); if (q.enter < p.far) say('opp', s); } }
  rows.push(['wakeDep', 'take-offs: 60 s apart, a lighter one 120 s behind a heavy', '100 %', `${n('dep')} of ${roll.length} pairs closer, smallest ${Math.round(Math.min(...roll) / 1000)} s; heavy behind heavy under 120 s ${hh.length}${hh.length ? ' (from ' + Math.round(Math.min(...hh) / 1000) + ' s)' : ''}`, n('dep') === 0, { ex: priv ? [] : (X.dep || []).slice(0, 6) }]);
  rows.push(['opposite', 'take-off against the last one in the other direction: enters the strip only after that one has passed over this end', '0 head-on', `${n('opp')} head-on of ${opp.length} changes of direction${opp.length ? ', roll starts ' + Math.min(...opp.map(o => o.rollGapS)) + ' s apart at least' : ''}`, n('opp') === 0, { ex: priv ? [] : opp.slice(0, 6) }]); agg.opposite = priv ? opp.length : opp;
  // flow corridors
  const side = (e, r) => ((e[0] === '1') === (r === 'arr') ? 'N' : 'S'); const seg = [...A.map(m => [side(m.end, 'arr'), 'in', m.t0, m.thr, m]), ...D.map(m => [side(m.end, 'dep'), 'out', m.lift, m.t1, m])]; let near = 1e9; const inn = seg.filter(s => s[1] === 'in'), outg = seg.filter(s => s[1] === 'out'); for (const a of inn) for (const b of outg) { if (a[0] !== b[0]) continue; const g = Math.max(a[2] - b[3], b[2] - a[3]); if (g < near) near = g; if (g < 0) say('corr', `${nmt(a[4])} inbound ${loc(a[2])}-${loc(a[3])}, ${nmt(b[4])} outbound ${loc(b[2])}-${loc(b[3])}`); else if (g < RULE.corridorS * 1000 - 45000) say('corr2', ''); }
  rows.push(['corridor', 'no landing and take-off in opposite directions in the same corridor (12 km final, 15 km climb-out)', '0 at once', `${n('corr')}${near < 60 * 60000 ? ', closest ' + Math.round(near / 1000) + ' s apart' : ''}`, n('corr') === 0, { ex: priv ? [] : (X.corr || []).slice(0, 6) }]); agg.corridorMinS = near < 1e8 ? Math.round(near / 1000) : null;
  // end-around: under the extended centreline of 18R/36L
  const R2 = AX.get('18R/36L'); let eb = 0, low = 1e9; for (const m of M) { const G = m.G; for (let i = 0; i < G.t.length; i++) { const s = R2.s(G.x[i], G.z[i]); if (s > -60 && s < R2.L + 60 || s < -1000 || s > R2.L + 1000) continue; if (Math.abs(R2.lat(G.x[i], G.z[i])) > RULE.endAround.half + 30) continue; const a = G.t[i]; let j = i; while (j < G.t.length - 1 && Math.abs(R2.lat(G.x[j], G.z[j])) <= RULE.endAround.half + 30) j++; const b = G.t[j]; eb++; const e = s < 0 ? R2.ends[0] : R2.ends[1]; const half = (t) => { const k = Math.round((t - G.t[0]) / 1000); const h = G.h[k] * RAD; const l1 = R2.lat(G.x[k] + Math.sin(h) * m.S.tipX, G.z[k] - Math.cos(h) * m.S.tipX), l2 = R2.lat(G.x[k] + Math.sin(h) * m.S.tailX, G.z[k] - Math.cos(h) * m.S.tailX); return l1 * l2 <= 0 || Math.min(Math.abs(l1), Math.abs(l2)) <= RULE.endAround.half; }; let u = a, v = b; while (u < b && !half(u)) u += 1000; while (v > u && !half(v)) v -= 1000;
      for (const q of D) { if (q.R !== R2 || q.roll > b + 60000 || q.t1 < a) continue; const w = q.end === e ? [q.roll - RULE.endAround.start[0] * 1000, q.roll + RULE.endAround.start[1] * 1000] : [q.lift, q.lift + RULE.endAround.far[1] * 1000]; if (u + 1000 < w[1] && v - 1000 > w[0]) say('eb', `${nmt(m)} under the centreline off ${e} ${loc(u)}-${loc(v)}, ${nmt(q)} ${q.end === e ? 'rolls ' + loc(q.roll) : 'lifts off ' + loc(q.lift)}`); if (q.end !== e) for (let t = u; t <= v; t += 1000) { if (t < q.lift || t > q.t1) continue; const z = q.pose(t); const k = Math.round((t - G.t[0]) / 1000); if (Math.hypot(z.x - G.x[k], z.z - G.z[k]) < 120) low = Math.min(low, z.y - 2.5); } } i = j; } }
  rows.push(['endaround', 'end-around behind or beyond 18R/36L: not from 5 s before to 30 s after a roll start, nor for 30 s after a lift-off over it', '0', `${n('eb')} of ${eb} passes${low < 1e9 ? ', lowest overflight ' + Math.round(low) + ' m' : ''}`, n('eb') === 0, { ex: priv ? [] : (X.eb || []).slice(0, 6) }]);
  // occupancy times
  const rot = (f) => A.filter(f).map(m => m.rot); const nb = rot(m => !m.heavy && m.R.id === '18L/36R'), wb = rot(m => m.heavy), all = rot(() => true); const sh = (L, s) => (L.length ? Math.round(1000 * L.filter(x => x <= s * 1000).length / L.length) / 10 : null); agg.rot = { narrow: q3(nb), wide: q3(wb), n50: sh(nb, 50), all50: sh(all, 50), max: r1(Math.max(...all) / 1000) };
  rows.push(['rot', 'touchdown to tail clear of the holding line', '<= 50 s for 90 %, <= 70 s for all', `${sh(all, 50)} % within 50 s (narrow-bodies on 18L/36R ${sh(nb, 50)} %), longest ${agg.rot.max} s; p50 / p90 / max narrow ${q3(nb)}, wide ${q3(wb)} s`, sh(all, 50) >= 90 && agg.rot.max <= 70, { ex: priv ? [] : A.slice().sort((a, b) => b.rot - a.rot).slice(0, 4).map(m => `${nmt(m)} > ${m.stand} exit ${m.rec && m.rec.exitId}: ${r1(m.rot / 1000)} s`) }]);
  rows.push(['rotNarrow', 'the same for narrow-bodies on 18L/36R (lead decision, movement.md D24)', '<= 50 s for 90 %', `${sh(nb, 50)} %`, sh(nb, 50) >= 90]);
  agg.rotAll = null; agg.n = { arr: A.length, dep: D.length, cross: cross.length, eb }; return { rows, agg, cross, X };
}

// ================================================================================================ waits
/** every stop on the taxiways by its place, every long delay by what held it; the rules are applied again at each second */
function waits(M, A, D, C, sim, RW, plan, d) {
  const rows = [], agg = {}; const AX = C.axes; const by = { start: [], lineup: [], crossDep: [], crossArr: [], endbox: [], leadin: [], lane: [] }; let odd = 0;
  for (const m of M) {
    m.w = { lineup: 0, cross: 0, endbox: 0, lane: 0 }; const S = m.S;
    for (const s of m.stops) {
      const a = s.hdg * RAD, x = s.x + Math.sin(a) * S.tipX, z = s.z - Math.cos(a) * S.tipX; const w = s.b - s.a; let k = 'lane'; const own = m.R;
      if (m.role === 'dep' && s.a <= m.q[1].t0 + 50) { by.start.push(w); k = 'start'; const ex = s.b - Math.max(s.a, m.q[1].t0); if (ex > 1000 && s.b > m.q[1].t0 + 1000) { m.w.lane += ex; by.lane.push(ex); } continue; }
      if (m.role === 'arr' && m.t1 - s.b < 4 * MIN && w >= 4500 && s === m.stops[m.stops.length - 1]) { const dn = Math.hypot(s.x - standXY(m)[0], s.z - standXY(m)[1]); if (dn < 300) { k = 'leadin'; by.leadin.push(w); if (w > 6000) { m.w.lane += w - 5000; by.lane.push(w - 5000); } s.kind = k; continue; } }
      for (const R of AX) { const st = R.s(x, z); if (st > -80 && st < R.L + 80 && hold(R.lat(x, z))) k = R === own && m.role === 'dep' && m.enter >= s.b - 1000 && m.enter < s.b + 60000 ? 'lineup' : 'cross'; else if (R.id === '18R/36L' && (st < 200 || st > R.L - 200) && k === 'lane' && m.role === 'arr') { const G = m.G; for (let i = Math.round((s.b - G.t[0]) / 1000), n = Math.min(G.t.length, i + 240); i < n; i++) { const u = R.s(G.x[i], G.z[i]); if (Math.abs(R.lat(G.x[i], G.z[i])) < 30 && (u < -60 || u > R.L + 60)) { k = 'endbox'; break; } } } }
      s.kind = k; m.w[k] += w; if (k === 'lineup') by.lineup.push(w); else if (k === 'cross') (m.role === 'dep' ? by.crossDep : by.crossArr).push(w); else by[k].push(w);
    }
  }
  function standXY(m) { return d.stands.stands.find(s => s.name === m.stand).nose; }
  const crossers = D.filter(m => m.strip.some(s => s.use === 'cross')), cw = crossers.map(m => m.w.cross); agg.crossWait = q3(cw); agg.crossN = cw.length;
  rows.push(['crosswait', 'wait of departures at the crossing hold of 18L/36R', 'p90 <= 5 min', `p50 / p90 / max ${q3(cw)} s of ${cw.length}`, !cw.length || Q(cw, 0.9) <= RULE.crossWaitS * 1000]);
  const taxi = (m) => m.w.lineup + m.w.cross + m.w.endbox + m.w.lane; agg.by = Object.fromEntries(Object.entries(by).map(([k, L]) => [k, { n: L.length, sum: Math.round(L.reduce((a, b) => a + b, 0) / 60000), q: q3(L) }]));
  // ---- why a roll start at t was not possible: the rules of s.4.6, over what the others really did
  const cl = (e) => e; const Dr = new Map(AX.map(R => [R.id, D.filter(m => m.R === R)])), Ar = new Map(AX.map(R => [R.id, A.filter(m => m.R === R)])); const near = (L, k, t, w) => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][k] < t - w) lo = m + 1; else hi = m; } const o = []; for (; lo < L.length && L[lo][k] <= t + w; lo++) o.push(L[lo]); return o; }; const Ath = new Map([...Ar].map(([k, L]) => [k, L.slice().sort((a, b) => a.thr - b.thr)]));
  const cx = new Map(AX.map(R => [R.id, RW.cross.filter(c => c.rw === R.id).sort((a, b) => a.a - b.a)]));
  const why = (m, t) => { const lead = Math.max(0, m.roll - m.enter); for (const q of near(Dr.get(m.R.id), 'roll', t, 6 * MIN)) { if (q === m) continue; const g = 1000 * (q.heavy ? RULE.depHeavyS : RULE.depS), g2 = 1000 * (m.heavy ? RULE.depHeavyS : RULE.depS); if (q.roll <= t ? t - q.roll < g || t - lead < q.lift : q.roll - t < g2 || q.enter < t + 40000) return q.end === m.end ? 'other take-offs' : 'direction switch'; }
    for (const [id, L] of Ath) { if (id === m.R.id) { for (const a of near(L, 'thr', t, 5 * MIN)) if (t - lead < a.vac && t + 60000 > a.thr) return 'landings'; } else for (const a of near(L, 'td', t, 2 * MIN)) if (t > a.td - RULE.parS[0] * 1000 && t < a.td + RULE.parS[1] * 1000) return 'landings on the parallel'; }
    for (const c of near(cx.get(m.R.id), 'a', t, 3 * MIN)) if (c.m !== m && t - lead < c.b && t + 60000 > c.a) return 'crossing traffic'; return null; };
  const share = (m, a, b) => { const o = {}; let n = 0; for (let t = a; t < b; t += 5000) { n++; const k = why(m, t) || 'the ground (taxiways, neighbouring stands, promised gaps)'; o[k] = (o[k] || 0) + 1; } return Object.entries(o).map(([k, v]) => [k, v / n]).sort((x, y) => y[1] - x[1]); };
  const cause = {}; const add = (k, ms) => { cause[k] = (cause[k] || 0) + ms; }; const long = []; const S = { stand: [], air: [], taxiOut: D.map(taxi), taxiIn: A.map(taxi) };
  const onOf = new Map(A.map(m => [m.af, m])); const minT = (m) => (m.heavy ? d.inputs.turnaround.minWideS : d.inputs.turnaround.minNarrowS) * 1000;
  for (const m of D) { const r = m.rec, pl = r.m.tBlock; const a = onOf.get(m.af); const kn = a && a.t1 < m.t0 ? Math.max(0, Math.min(m.t0, a.t1 + minT(m)) - pl) : 0; const dly = Math.max(0, m.t0 - pl); S.stand.push(m.t0 - pl); add('late arrival of the aircraft', kn); const free = m.roll - m.t0 - taxi(m); const w0 = Math.max(pl, pl + kn) + free, tot = m.roll - w0; if (tot > 1000) for (const [k, f] of share(m, w0, m.roll)) add(k, f * tot);
    if (dly - kn > 10 * MIN || taxi(m) > 5 * MIN || dly > 15 * MIN) long.push({ id: m.id, role: 'dep', stand: m.stand, end: m.end, plan: loc(pl), offBlock: loc(m.t0), atStandS: Math.round(dly / 1000), lateArrivalS: Math.round(kn / 1000), taxiStopsS: Math.round(taxi(m) / 1000), why: tot > 1000 ? share(m, w0, m.roll).slice(0, 3).map(([k, f]) => `${k} ${Math.round(100 * f)} %`).join(', ') : 'late arrival' }); }
  for (const m of A) { const dly = m.td - m.rec.m.tRwy; S.air.push(dly); if (dly > 5 * MIN || taxi(m) > 4 * MIN) long.push({ id: m.id, role: 'arr', stand: m.stand, end: m.end, plan: loc(m.rec.m.tRwy), touchdown: loc(m.td), airS: Math.round(dly / 1000), taxiStopsS: Math.round(taxi(m) / 1000), why: airWhy(m) }); }
  function airWhy(m) { const w0 = m.rec.m.tRwy, L = Ath.get(m.R.id); let n = 0, a = 0, c = 0; for (let t = w0; t < m.td; t += 5000) { n++; const s = near(L, 'td', t, 4 * MIN).some(q => q !== m && Math.abs(q.td - t) < 1000 * Math.max(69, q.heavy || m.heavy ? 110 : 0)); if (s) a++; else if (RW.cross.some(x => x.rw === m.R.id && x.a < t + 5000 && x.b > t - 50000)) c++; } return n ? `other landings ${Math.round(100 * a / n)} %, crossings ${Math.round(100 * c / n)} %, stand or ground ${Math.round(100 * (n - a - c) / n)} %` : 'taxi stops'; }
  const min = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v / 60000)]).sort((a, b) => b[1] - a[1])); agg.cause = min(cause); agg.stand = q3(S.stand.map(x => Math.max(0, x))); agg.air = q3(S.air.map(x => Math.max(0, x))); agg.taxiOut = q3(S.taxiOut); agg.taxiIn = q3(S.taxiIn); agg.over = { stand10: S.stand.filter(x => x > 10 * MIN).length, air5: S.air.filter(x => x > 5 * MIN).length, taxi5: [...S.taxiOut, ...S.taxiIn].filter(x => x > 5 * MIN).length };
  long.sort((a, b) => Math.max(b.atStandS || 0, b.airS || 0, b.taxiStopsS) - Math.max(a.atStandS || 0, a.airS || 0, a.taxiStopsS));
  const worst = Math.max(0, ...S.taxiOut, ...S.taxiIn); rows.push(['waits', 'waits, p50 / p90 / max (s)', 'explained by cause', `stand ${agg.stand}, air ${agg.air}, taxi-out stops ${agg.taxiOut}, taxi-in ${agg.taxiIn}; ${agg.over.stand10} departures more than 10 min late at the stand, ${agg.over.air5} landings more than 5 min late, ${agg.over.taxi5} movements stop more than 5 min`, null]);
  rows.push(['standing', 'nobody stands on the taxiways for 20 min', '0', `longest sum ${Math.round(worst / 1000)} s`, worst < 20 * MIN]);
  return { rows, agg, long: long.slice(0, 40), nLong: long.length };
}

// ================================================================================================ cost, planted faults
function costPart() {   // its own process with --expose-gc, before the workers start
  const t = []; const sc = scenario('2026-11-20'); const d = data(); for (let i = 0; i < 5; i++) { const a = performance.now(); scenario('2026-11-20'); t.push(performance.now() - a); } const rows = []; const row = (id, rule, target, value, okv) => rows.push({ id, rule, target, value, status: okv ? 'pass' : KNOWN[rule] ? 'known' : 'fail', why: okv ? undefined : KNOWN[rule] });
  row('costPlan', 'cost: plan build <= 200 ms', '<= 200 ms', `${Math.round(Q(t, 0.5))} ms (median of 5)`, Q(t, 0.5) <= RULE.costPlanMs); const g = globalThis.gc || (() => { }); g(); g(); const h0 = process.memoryUsage().heapUsed; const s = sc.sim({ fresh: true }); const a = performance.now(); s.commitUntil(sc.plan.t1); const ms = performance.now() - a; g(); g(); const mb = (process.memoryUsage().heapUsed - h0) / 1048576; const m = s.stats().ms;
  row('costCommit', 'cost: full-day commit <= 300 ms', '<= 300 ms', `${Math.round(ms)} ms in a new process (routes ${m.route}, trajectories ${m.traj}, stations and resources ${m.prepare}, search ${m.search})`, ms <= RULE.costCommitMs); row('heap', 'memory: heap after a full-day commit <= 40 MB', '<= 40 MB', `${Math.round(mb)} MB`, mb <= RULE.heapMB); void d; void h0; return { name: 'cost', label: 'cost and memory, 20 Nov 2026, alone in a new process', rows, agg: { ms: Math.round(ms), mb: Math.round(mb), plan: Math.round(Q(t, 0.5)) } };
}
function plantedPart() {
  const rows = []; for (const c of plantedMovers()) { const ex = {}; const C = { t0: c.movers[0].t0, axes: [], pv: null, kin: { n: 0, stepMax: -1e9, yawMax: 0, yaws: Array(40).fill(0), accMax: 0, latMax: 0, pushR: {}, taxiR: {} }, join: { pos: -1e9, hdg: 0, y: -1e9, att: 0, conf: 0 }, nJoin: 0, laneLimit: () => null, bad: (k, m, t, s) => (ex[k] || (ex[k] = [])).push(s) };
    for (const m of c.movers) { scanMover(m, C); checkJoins(m, C, t => { const q = m.pose(t); return { ...q }; }); } let found, what;
    if (c.check === 'contact' || c.check === 'near') { const P = contacts(c.movers, null, C, 10); const e = P[0]; found = c.check === 'contact' ? !!e && e.min <= 0 && e.s0 > 0 && e.s0 < 1 : !!e && e.min > 0 && e.s0 === 0; what = e ? `min ${r2(e.min)} m, in contact ${r2(e.s0)} s, under 3 m ${r1(e.s3)} s (${e.parts})` : 'nothing'; const coarse = [...Array(61)].map((_, k) => { const b = c.movers.map(m => { const q = m.pose(C.t0 + k * 1000); return new Body(m.S).set(q.x, q.z, q.hdg); }); return gap(b[0], b[1]); }); what += `; 1 s samples alone: ${r2(Math.min(...coarse))} m`; }
    else { found = (ex[c.check] || []).length > 0; what = (ex[c.check] || ['nothing'])[0]; }
    rows.push({ id: 'planted:' + c.check, rule: 'planted: ' + c.name, target: 'found', value: what, status: found ? 'pass' : 'fail' }); }
  // the same for the runway rules: the first hours of a real day (which pass), then one movement moved in time or mirrored
  const sc = scenario('2026-11-20'), d = data(), sim = sc.sim({ params: { trajCache: 4000 } }), tE = sc.plan.t0 + 6.8 * H; sim.commitUntil(tE); const C = { t0: sc.plan.t0, axes: runwayAxes(d.airport), pave: null, kin: { n: 0, stepMax: 0, yawMax: 0, yaws: Array(40).fill(0), accMax: 0, latMax: 0, pushR: {}, taxiR: {} }, laneLimit: () => null, bad: () => { } };
  const M = sim.records().filter(r => !r.gone && r.t1 < tE).map(r => scanMover(moverOf(sim, r), C, { dt: 1000 })); const rules = (L) => runwayRules(L, L.filter(m => m.role === 'arr').sort((a, b) => a.td - b.td), L.filter(m => m.role === 'dep').sort((a, b) => a.roll - b.roll), C, sim, false).X; const X0 = rules(M);
  const moved = (m, dt, f = null, end = m.end) => scanMover({ id: m.id, af: m.af, icao: m.icao, role: m.role, stand: m.stand, end, t0: m.t0 + dt, t1: m.t1 + dt, rec: m.rec, planted: true, pose: (t) => { const q = m.pose(t - dt); return f ? f({ ...q }) : q; } }, C, { dt: 1000 });
  const mirror = (id) => { const R = C.axes.find(r => r.id === id), cx = R.a[0] + R.h[0] * R.L / 2, cz = R.a[1] + R.h[1] * R.L / 2; const f = (p) => [2 * cx - p[0], 2 * cz - p[1]]; return (q) => { [q.x, q.z] = f([q.x, q.z]); q.ref = f(q.ref); q.main = f(q.main); q.hdg = (q.hdg + 180) % 360; return q; }; };
  const A = M.filter(m => m.role === 'arr').sort((a, b) => a.td - b.td), D = M.filter(m => m.role === 'dep').sort((a, b) => a.roll - b.roll); const swap = (m, n) => M.map(x => (x === m ? n : x)); const nq = (i) => D.slice(i).find((q, k) => k && !q.heavy); const p1 = D[20], q1 = nq(20), a1 = A[4], a2 = A[5], cr = D.find(m => m.strip.some(s => s.use === 'cross')), cs = cr && cr.strip.find(s => s.use === 'cross'), a3 = A.find(a => Math.abs(a.thr - (cs ? cs.a : 0)) < 40 * MIN) || A[6];
  const T = [['a take-off roll begins 25 s after the one before', 'inc', () => swap(q1, moved(q1, p1.roll + 25000 - q1.roll))], ['... and closer than 60 s', 'dep', () => swap(q1, moved(q1, p1.roll + 25000 - q1.roll))], ['a landing 40 s behind another', 'sep', () => swap(a2, moved(a2, a1.thr + 40000 - a2.thr))], ['... less than 2.5 NM in trail', 'trail', () => swap(a2, moved(a2, a1.thr + 40000 - a2.thr))],
    ['a roll 10 s before a touchdown on the parallel', 'par', () => swap(p1, moved(p1, a3.td - 10000 - p1.roll))], ['an aircraft crosses as a landing passes the threshold', 'inc', () => swap(cr, moved(cr, a3.thr - 5000 - cs.a))], ['a crossing ends 4 s before a landing', 'cross', () => swap(cr, moved(cr, a3.thr - 4000 - cs.b))],
    ['a take-off the other way 60 s after a take-off', 'opp', () => swap(q1, moved(q1, p1.roll + 60000 - q1.roll, mirror('18R/36L'), '18R'))], ['a landing against the climb-out', 'corr', () => swap(a2, moved(a2, p1.roll + 60000 - a2.thr, mirror('18L/36R'), '18L'))]];
  const e0 = A.map(m => [m, m.G.t.findIndex((t, i) => Math.abs(C.axes[1].lat(m.G.x[i], m.G.z[i])) < 5 && (C.axes[1].s(m.G.x[i], m.G.z[i]) < -60 || C.axes[1].s(m.G.x[i], m.G.z[i]) > C.axes[1].L + 60))]).find(e => e[1] > 0 && C.axes[1].s(e[0].G.x[e[1]], e[0].G.z[e[1]]) > C.axes[1].L); if (e0) T.push(['an end-around passes behind a departure 15 s after its roll start', 'eb', () => swap(e0[0], moved(e0[0], p1.roll + 15000 - e0[0].G.t[e0[1]]))]);
  rows.push({ id: 'planted:none', rule: 'control: the first hours of 20 Nov without a planted fault', target: 'nothing found', value: `${Object.values(X0).reduce((n, L) => n + L.length, 0)} in ${A.length} landings and ${D.length} take-offs`, status: Object.values(X0).every(L => !L.length) ? 'pass' : 'fail', ex: Object.values(X0).flat() });
  for (const [name, key, f] of T) { const X = rules(f()); const L = (X[key] || []).filter(e => !(X0[key] || []).includes(e)); rows.push({ id: 'planted:' + key, rule: 'planted: ' + name, target: 'found', value: L.length ? (typeof L[0] === 'string' ? L[0] : JSON.stringify(L[0])) : 'nothing', status: L.length ? 'pass' : 'fail' }); }
  { const pv = makePave(d); const m = p1, i = m.G.t.findIndex((t, k) => m.G.v[k] > 5); const off = pv.dist(m.G.x[i] + 400, m.G.z[i] - 5000); rows.push({ id: 'planted:pave', rule: 'planted: a wheel off the field', target: 'found', value: `${Math.round(off)} m off`, status: off > 100 && pv.paved(m.G.x[i], m.G.z[i]) ? 'pass' : 'fail' }); }
  return { name: 'planted', label: 'planted faults: every check finds its own', rows, agg: {} };
}

// ================================================================================================ driver
export const shaOfSim = () => Object.fromEntries(fs.readdirSync(path.join(SHA, 'js/sim')).filter(f => f.endsWith('.js')).sort().map(f => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(SHA, 'js/sim', f))).digest('hex').slice(0, 12)]));
/** in the whole suite the second run is made on the design's four days only (a day run alone always makes it) */
const TWICE = new Set(['2026-11-12', '2026-11-20', 'south', 'switch']);
const work = (n, o) => (n === 'planted' ? plantedPart() : n === 'cost' ? costPart() : runDay(n, o));
function print(r) {
  console.log(`\n== ${r.label}`); if (r.skipped) { console.log(`SKIPPED ${r.name}: ${r.skipped}`); return; } const W = { pass: 'PASS', fail: 'FAIL', known: 'FAIL (known)', info: 'INFO' };
  for (const q of r.rows) { console.log(`${W[q.status]} ${q.id}: ${q.rule} | target ${q.target} | ${q.value}${q.status === 'known' ? ' [' + q.why + ']' : ''}`); if ((q.status === 'fail' || process.env.VERBOSE) && q.ex && q.ex.length) for (const e of q.ex.slice(0, process.env.VERBOSE ? 99 : 5)) console.log('      ' + (typeof e === 'string' ? e : JSON.stringify(e))); }
  if (r.agg && r.agg.ms) console.log(`   ${r.name}: ${Math.round(r.agg.ms / 1000)} s${r.agg.commit ? ', commit ' + r.agg.commit : ''}`);
}
async function main() {
  if (process.argv[2] === '--cost') { process.stdout.write(JSON.stringify(costPart())); return; } const T = performance.now(); let L = process.argv.slice(2); const quick = L.includes('quick'); L = L.filter(x => x !== 'quick'); const full = !L.length && !quick; if (quick && !L.length) L = ['2026-11-20']; if (full) L = ['planted', 'cost', ...Object.keys(SCENARIOS)]; else if (!quick && !L.includes('planted')) L = ['planted', ...L];
  fs.mkdirSync(OUT, { recursive: true }); const before = shaOfSim(); const res = []; const save = (r) => { res.push(r); fs.writeFileSync(path.join(OUT, `day_${r.name.replace(/\W+/g, '_')}.json`), JSON.stringify({ sim: before, ...r })); print(r); };
  if (L.includes('cost')) { const p = spawnSync(process.execPath, ['--expose-gc', SELF, '--cost'], { encoding: 'utf8', maxBuffer: 1 << 26 }); save(p.status === 0 ? JSON.parse(p.stdout) : { name: 'cost', label: 'cost and memory', rows: [{ id: 'crash', rule: 'the cost part runs', target: 'no error', value: (p.stderr || '').slice(-400), status: 'fail' }], agg: {} }); }
  const todo = L.filter(x => x !== 'cost' && x !== 'planted'); if (L.includes('planted')) save(plantedPart()); let n = Math.max(1, Math.min(4, +(process.env.WORKERS || 2)));
  await Promise.all([...Array(Math.min(n, todo.length))].map(async () => { while (todo.length) { const name = todo.shift(); save(await new Promise((ok) => { const w = new Worker(SELF, { workerData: { name, opt: { quick, once: full && !TWICE.has(name) } }, resourceLimits: { maxOldGenerationSizeMb: 3000 } }); w.once('message', ok); w.once('error', e => ok({ name, label: name, rows: [{ id: 'crash', rule: 'the day runs', target: 'no error', value: String(e && e.stack || e).slice(0, 600), status: 'fail' }], agg: {} })); })); } }));
  const after = shaOfSim(); const S = { pass: 0, fail: 0, known: 0, info: 0 }; for (const r of res) for (const q of r.rows) S[q.status]++; const changed = Object.keys(after).filter(k => after[k] !== before[k]); if (full) fs.writeFileSync(path.join(OUT, 'suite.json'), JSON.stringify({ at: new Date().toISOString(), sim: before, changed, order: ['planted', 'cost', ...Object.keys(SCENARIOS)], sum: S, sec: Math.round((performance.now() - T) / 1000) }));
  console.log(`\n${S.pass} pass, ${S.fail} fail, ${S.known} known fail, ${S.info} info${res.some(r => r.skipped) ? ', ' + res.filter(r => r.skipped).length + ' day skipped' : ''} in ${Math.round((performance.now() - T) / 1000)} s`); console.log('js/sim sha256: ' + Object.entries(before).map(([k, v]) => `${k} ${v}`).join(', ')); if (changed.length) console.log('WARNING: js/sim changed during the run: ' + changed.join(', ')); if (S.fail) process.exitCode = 1;
}
if (!isMainThread && workerData && workerData.name) { parentPort.postMessage(work(workerData.name, workerData.opt)); } else if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === SELF) await main();
