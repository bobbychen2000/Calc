// SHA Live 3D Phase 3 (package P3-C2): the day suite, the independent judge of the traffic simulator (design s.5). Node 22, no browser.
//
//   node tools/sim/test_day.mjs                        every day of fixture_sim.mjs SCENARIOS, two workers at a time (3-4 min)
//   node tools/sim/test_day.mjs 2026-11-20             the planted faults and one day (about 1 min); several names may be given
//   node tools/sim/test_day.mjs quick [day]            one day without the second run, the 0.1 s kinematics and the 2 s state scan
//   node tools/sim/test_day.mjs planted                only the planted faults: every check has to find its own
//   ... --root=/path/to/another/checkout               judge that checkout's js/sim, js/aircraft and data (or env SIM_ROOT)
//   env: WORKERS=1..4 (default 2), OUT=<dir under sha3d/> (default out/phase3/C2; another checkout: out/phase3/C2_<its name>), VERBOSE=1 (all examples)
// Exit code 1 when a row fails that is not on the known list (KNOWN below). Results: <OUT>/day_<name>.json for day_report.mjs.
//
// What it reads from the simulator: stateAt, events, runway, records, trajs, plan. What it does itself: the planform of the DRAWN model
// (sections through the .sfom mesh, the added wing-tip devices), the distance between two planforms, runway axes, strips and holding lines
// from sha_airport.json, the pavement (pave.mjs), wind from the raw METAR text, every separation rule. It never uses the reservation tables,
// bodies.js or a rule constant of js/sim (the numbers in RULE are design s.4.4-4.6 and s.5, or say so).
//
// A target that differs from the design carries `changed` (what the design says, who decided); it is printed with the row, never silently.
//
// Sampling. The checks of a movement read its trajectories. Every 1.9 s of the day stateAt itself is compared with them: who is drawn, as which
// type, where (moving and parked); also 1 ms before and at the start and end of a trajectory. The phase changes in between are found to 1 ms in
// the trajectories. Taxiing and rolling aircraft are sampled at 0.1 s, pushed and standing ones at 0.5 s, flying ones at 0.5-1 s. Contacts are searched on a 1 s grid with an outer margin that cannot miss a pair: between
// two samples the distance is at least (d0 + d1 - path of A - path of B) / 2, each path measured at the outermost point (translation + turn
// x radius). Where that bound is below 3 m (or below the pair's smallest value so far) the second is sampled at 0.1 s, and at 10 ms where a
// contact is still possible between two 0.1 s samples.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { spawnSync } from 'node:child_process';
import { makePave, gapOf, openGaps } from './pave.mjs';
import { SCENARIOS, scenario, data, DATA_FILES, runner, plantedMovers, smoothTaxi, SHA, ROOT, MIN, H, evalTraj, perfOf, TYPES, typeForIcao, applyStretch, tipDeviceData } from './fixture_sim.mjs';

const SELF = fileURLToPath(import.meta.url), RAD = Math.PI / 180;
const OUT = path.resolve(SHA, process.env.OUT || (ROOT === SHA ? 'out/phase3/C2' : 'out/phase3/C2_' + path.basename(path.dirname(ROOT))));
export const RULE = {   // design s.4.4-4.6, s.5 (numbers), all [inf] unless the design names a source
  hourTol: (n) => Math.max(2, 0.1 * n), dayTol: 0.02, bufferMs: 10 * MIN, taxiSepM: 10, followM: 60, followMs: 2, followLawM: 50 /* CCAR-93TM-R5 art. 299 (3), read by the scheduler package (schedule.md s.9); counted, not the target */, wingM: { C: 4.5, D: 7.5 },
  thrSepM: 5000, inTrailM: 4630, inTrailV: 304.8, wakeNM: { HH: 4, HM: 5, HL: 6, ML: 5 }, depS: 60, depHeavyS: 120, parS: [40, 10], crossClearS: 10, crossNearS: 12, crossBeyondS: 20, crossBlastS: 40,
  endAround: { half: 75, start: [5, 30], far: [0, 30] }, corridorS: 120, rotS: 50, rotShare: 0.9, rotMaxS: 70, crossWaitS: 300, taxi: { n: 12, w: 10, lane: 7, lead: 3, push: 1.2, rapid: 25 }, acc: 1.0, dec: 1.5, decLand: { n: 2.0, w: 1.7 }, accTo: { n: 2.0, w: 1.7 }, accPush: 0.3,
  latA: 1.0, latRapid: 1.5, rMin: 0.27, yawMax: 20, costCommitMs: 300, costPlanMs: 200, costStateMs: 2, heapMB: 40,
  holdM: 90, tolS: 0.5, stepTolM: 0.1, hdgStep: 0.5, lowVisM: 550,
  rollUp: 0.5, climbValues: 20, climbAtS: 100, climbVs: 5, pitchRate: 3,   // review of 2026-12-22: landing roll, climb-out, attitude (js/sim/traj.js landingCaps, climbCdegOf; perf.js appPitchCdeg)
  // lead decisions of 2026-12-21, changed from the design
  standGapMs: 2 * MIN,          // as flown; the 10 min are a planning rule
  // this suite's own limits, all inferred
  spanTolM: 0.1,                // the outline against js/aircraft/types.js
  leapM: 0.2,                   // |p(t + 1) - 2 p(t) + p(t - 1)| at 0.1 s: braking and turning give up to 0.02 m, the corner of a line and an arc up to 0.157 m; a jump gives its own length
  lateFreeMs: 5 * MIN,          // a night movement this much later than planned needs no cause of its own (the plan's taxi time is an estimate)
  steerRate: 30,                // deg/s of the nose wheel. No source for a rate was found; 30 deg/s = full lock (about 75 deg, from memory) in 2.5 s, faster than anybody steers with passengers
  yawStep: 2,                   // deg/s from one 0.1 s to the next: v / wheelbase x steering rate = 7 m/s / 12.6 m (A320) x 30 deg/s = 17 deg/s2, rounded up to 20
  swingDeg: 2,                  // body against its path: 2 deg move the tail of an A321 by about 1 m
};
/** rows that may fail, with the reason: cost and memory (design targets known to be missed), the plan's D2, the gaps in the pavement data */
export const KNOWN = {
  costCommit: 'schedule.md s.5 (route building is 60 % of it; the page slices the work)', heap: 'schedule.md s.5', nightstop: 'plan.md D2 (lead decision: kept as a reported failure)',
  paveGaps: 'the OSM pavement polygons stop short at three junctions of the east apron: a finding for the owner of sha_airport.json',
};

/** the 25 neighbouring pairs whose class reference aircraft stand closer than 4.5 / 7.5 m (docs/phase1/stands.md s.3; recomputed with tools/airport/acplan.py) */
const TIGHT = new Set('101|102 109|110 121|126 216|217 220|221 222|223 229|230 239|240 239|240A 272|273 275|276 287|288 289|290 301|302 302|303 303|304 304|305 307|308 308|309 309|310 310|311 311|312 340|341 504|506 506|508'.split(' '));

// ================================================================================================ geometry
/** fine outline of one type from the drawn mesh: [{name, pts: [[ahead of the nose gear, right], ...]}], plus radius and gear */
function decode(key) {
  const f = [ROOT, SHA].map(d => path.join(d, '../sfo3d/data/models', key + '.sfom')).find(x => fs.existsSync(x)); if (!f) return null; const b0 = fs.readFileSync(f), b = b0[0] === 0x1f && b0[1] === 0x8b ? zlib.gunzipSync(b0) : b0; const raw = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); const dv = new DataView(raw), hl = dv.getUint32(8, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 12, hl))), B = 12 + hl, nv = head.nv, q = head.quant, o = head.offsets; const pq = new Uint16Array(raw, B + o.pos, nv * 3), zone = new Uint8Array(raw, B + o.zone, nv).slice(), pos = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) pos[i] = q.pmin[i % 3] + pq[i] * q.pscale[i % 3];
  const idx = head.idxType === 'u16' ? new Uint16Array(raw, B + o.idx, head.ni) : new Uint32Array(raw, B + o.idx, head.ni); return { head, pos, zone, idx, nv };
}
/** the wing-tip devices the page adds to a model that lacks them (fit.js TIP_ADD, model.js tipDeviceData), seen from above: convex hull per device, [[aft of the nose tip, |y|], ...] in m */
function tipOutline(M, T, s) {
  const P = M.pos, n = M.nv, y = (i) => Math.abs(P[i * 3 + 2]); let xMin = 1e9, xMax = -1e9, yTip = 0, le = -1e9, te = 1e9;
  for (let i = 0; i < n; i++) { xMin = Math.min(xMin, P[i * 3]); xMax = Math.max(xMax, P[i * 3]); }
  const wing = (i) => M.zone[i] === 0 && P[i * 3] > xMax - 0.75 * (xMax - xMin);   // the page's own rule for the tip (js/live/models.js wingTip): the outermost 0.35 of the wing
  for (let i = 0; i < n; i++) if (wing(i)) yTip = Math.max(yTip, y(i));
  for (let i = 0; i < n; i++) if (wing(i) && y(i) >= yTip - 0.35) { le = Math.max(le, P[i * 3]); te = Math.min(te, P[i * 3]); }
  const D = tipDeviceData(T.fit.tipAdd, { x: le, y: 0, z: yTip, c: le - te }, T.wing.tipH || 2.4, 1 / s).pos, Q = [];
  for (let i = 0; i < D.length; i += 3) if (D[i + 2] > 0) Q.push([-D[i] * s, D[i + 2] * s]);
  return hull(Q);
}
function hull(Q) {
  Q.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (A) => { const h = []; for (const p of A) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(Q), ...half(Q.slice().reverse())];
}
/** outline of the drawn type; opts.tips false leaves the added wing-tip devices out (planted fault) */
export function outline(icao, opts = {}) {
  const tm = typeForIcao(icao) || typeForIcao(perfOf(icao).typeKey === 'crj9' ? 'CRJ9' : 'A320'); const T = TYPES[tm.t], w = T.wing, half = w.span / 2; const X = (a) => T.xNose - a;   // a = station aft of the nose tip
  const parts = []; const both = (name, P) => { parts.push({ name, pts: P.map(p => [p[0], p[1]]) }); parts.push({ name, pts: P.map(p => [p[0], -p[1]]).reverse() }); };
  const F = []; const n = 6; for (let k = 0; k <= n; k++) { const u = k / n; F.push([u * T.Ln, T.R * Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)))]); } for (let k = 1; k <= 4; k++) F.push([T.L - T.Lt + T.Lt * k / 4, T.R * (1 - 0.75 * (k / 4) ** 1.6)]); parts.push({ name: 'fuselage', pts: [...F.map(p => [X(p[0]), p[1]]), ...F.slice(1).reverse().map(p => [X(p[0]), -p[1]])] });
  const M = tm.m ? decode(tm.m) : null; let src = 'table', page = 0;   // page: the span of what the page draws, from every vertex
  if (M) {
    const st = T.fit && T.fit.model === tm.m ? T.fit.stretch : null; const dims = { ...M.head.dims }; if (st) applyStretch(M.pos, M.zone, M.nv, st, dims); const s = T.L / dims.L; const tailX = T.hstab.x - 1;
    let semi = 0, ht = 0; const eng = [[], []]; for (let i = 0; i < M.nv; i++) { const a = -M.pos[i * 3] * s, y = Math.abs(M.pos[i * 3 + 2] * s), z = M.zone[i]; page = Math.max(page, 2 * y); if (z === 3 || z === 4) continue; if (a < tailX) semi = Math.max(semi, y); else ht = Math.max(ht, y); if (z === 2) eng[M.pos[i * 3 + 2] > 0 ? 0 : 1].push([a, y]); }
    // chord sections: every triangle cut at |y| = const, wing and tailplane apart
    const cut = (ys, tail) => { const lo = ys.map(() => 1e9), hi = ys.map(() => -1e9); for (let i = 0; i < M.head.ni; i += 3) { const v = [M.idx[i], M.idx[i + 1], M.idx[i + 2]]; const z = M.zone[v[0]]; if (z === 2 || z === 3 || z === 4 || z === 7 || z === 1) continue; const a = v.map(k => -M.pos[k * 3] * s), y0 = v.map(k => M.pos[k * 3 + 2] * s); if ((Math.max(...a) > tailX) !== tail && !(tail && Math.max(...a) > tailX)) continue; const sg = y0[0] + y0[1] + y0[2] < 0 ? -1 : 1, y = y0.map(q => q * sg); const mn = Math.min(...y), mx = Math.max(...y);
        for (let k = 0; k < ys.length; k++) { const c = ys[k]; if (c < mn || c > mx) continue; for (let e = 0; e < 3; e++) { const p = e, r = (e + 1) % 3; if ((y[p] - c) * (y[r] - c) > 0) continue; const f = y[p] === y[r] ? 0 : (c - y[p]) / (y[r] - y[p]); const q = a[p] + (a[r] - a[p]) * f; if (q < lo[k]) lo[k] = q; if (q > hi[k]) hi[k] = q; } } }
      return ys.map((y, k) => [y, lo[k], hi[k]]).filter(q => q[2] > q[1]); };
    const ws = [T.R + 0.4, 0.2, 0.28, 0.36, 0.45, 0.55, 0.65, 0.75, 0.85, 0.91, 0.95, 0.98, 0.995].map((f, i) => (i ? f * semi : f)).filter((y, i, A) => !i || y > A[0] + 0.3); const wing = cut(ws, false); const hs = [0.2, 0.4, 0.6, 0.8, 0.93, 0.99].map(f => f * ht).filter(y => y > 0.6); const tp = cut(hs, true);
    const poly = (S, end) => [...S.map(q => [X(q[1]), q[0]]), [X(S[S.length - 1][1] + (S[S.length - 1][2] - S[S.length - 1][1]) * 0.15), end], [X(S[S.length - 1][2]), end], ...S.slice().reverse().map(q => [X(q[2]), q[0]])];
    if (wing.length > 4 && tp.length > 2) { src = 'mesh'; const rdp = (P, end) => { const keep = P.map(() => true); for (let it = 0; it < 3; it++) for (let i = 1; i < P.length - 1; i++) { if (!keep[i] || P[i][1] === end) continue; let a = i - 1; while (!keep[a]) a--; let b = i + 1; while (!keep[b]) b++; const ex = P[b][0] - P[a][0], ey = P[b][1] - P[a][1], L = Math.hypot(ex, ey) || 1; if (Math.abs((P[i][0] - P[a][0]) * ey - (P[i][1] - P[a][1]) * ex) / L < 0.05) keep[i] = false; } return P.filter((p, i) => keep[i]); };
      both('wing', rdp(poly(wing, semi), semi)); both('tailplane', rdp(poly(tp, ht), ht));   // (the outermost points always stay)
      if (T.fit && T.fit.tipAdd) { const D = tipOutline(M, T, s).map(q => [X(q[0]), q[1]]); for (const q of D) page = Math.max(page, 2 * q[1]); if (opts.tips !== false) both('wing tip', D); }
      for (const E of [eng[0]]) { if (!E.length) continue; E.sort((a, b) => a[1] - b[1]); let g = [E[0]]; const G = [g]; for (let i = 1; i < E.length; i++) { if (E[i][1] - E[i - 1][1] > 1.2) G.push(g = []); g.push(E[i]); } for (const q of G) { const a0 = Math.min(...q.map(p => p[0])), a1 = Math.max(...q.map(p => p[0])), y0 = q[0][1], y1 = q[q.length - 1][1]; if (y1 - y0 > 0.5) both('engine', [[X(a0), y0], [X(a0), y1], [X(a1), y1], [X(a1), y0]]); } } }
  }
  if (src === 'table') { const tn = Math.tan(w.sweep * RAD), le = (y) => w.rootLE + (y - T.R) * tn, ch = (y) => (y < w.kinkZ ? w.rootC + (w.kinkC - w.rootC) * (y - T.R) / (w.kinkZ - T.R) : w.kinkC + (w.tipC - w.kinkC) * (y - w.kinkZ) / (half - w.kinkZ)); both('wing', [[X(le(T.R)), T.R], [X(le(half)), half], [X(le(half) + w.tipC), half], [X(le(w.kinkZ) + ch(w.kinkZ)), w.kinkZ], [X(le(T.R) + w.rootC), T.R]]); const h = T.hstab, hh = h.span / 2, t2 = Math.tan((h.sweep || 32) * RAD); both('tailplane', [[X(h.x), 0.3], [X(h.x + hh * t2), hh], [X(h.x + hh * t2 + h.tipC), hh], [X(h.x + h.rootC), 0.3]]); }
  const c = T.xNose - T.L / 2; let R = 0; for (const p of parts) for (const q of p.pts) R = Math.max(R, Math.hypot(q[0] - c, q[1]));
  for (const p of parts) { let a = 0, b = 0; for (const q of p.pts) { a += q[0]; b += q[1]; } p.c = [a / p.pts.length, b / p.pts.length]; p.r = 0; for (const q of p.pts) p.r = Math.max(p.r, Math.hypot(q[0] - p.c[0], q[1] - p.c[1])); }
  let out = 0; for (const p of parts) for (const q of p.pts) out = Math.max(out, Math.abs(q[1]));
  return { icao, key: tm.t, src, drawnSpan: 2 * out, pageSpan: page || w.span, parts: parts.map(p => ({ name: p.name, pts: p.pts, c: p.c, r: p.r })), c, R, L: T.L, span: w.span, tipX: T.xNose, tailX: T.xNose - T.L, wb: T.xMain - T.xNose, track: T.track || 6 };
}
const SHAPES = new Map(); let shapeFile = null;
/** outlines are kept in <OUT>/planforms.json, keyed by the files they come from (decoding 15 meshes takes about 2 s) */
export function shapeOf(icao) {
  let s = SHAPES.get(icao); if (s) return s;
  if (!shapeFile) { const h = crypto.createHash('sha256'); for (const f of ['types', 'fit', 'stretch', 'model']) h.update(fs.readFileSync(path.join(ROOT, 'js/aircraft', f + '.js'))); h.update(fs.readFileSync(SELF)); const k = h.digest('hex').slice(0, 16); shapeFile = { f: path.join(OUT, 'planforms.json'), k, S: {} }; try { const q = JSON.parse(fs.readFileSync(shapeFile.f, 'utf8')); if (q.k === k) shapeFile.S = q.S; } catch (e) { } }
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
  const q = sim.trajs(r.id), dep = r.role === 'dep'; const o = {};
  const pose = (t) => evalTraj(dep ? (t < q[0].t1 ? q[0] : t < q[1].t1 ? q[1] : q[2]) : t < q[0].t1 ? q[0] : t < q[1].t1 ? q[1] : q[2], t, o);
  return { id: r.id, af: r.m.af, icao: r.m.icao, role: r.role, stand: r.stand, end: r.end, t0: r.t0, t1: r.t1, pose, q, rec: r, shift: 0 };
}
/** the first t in (a, b] at which f(t) differs from f(a), to 1 ms */
const flip = (f, a, b) => { const v = f(a); while (b - a > 1) { const m = Math.floor((a + b) / 2); if (f(m) === v) a = m; else b = m; } return b; };
export const newKin = () => ({ n: 0, fine: 0, stepMax: -1e9, yawMax: 0, accMax: 0, latMax: 0, pushR: {}, taxiR: {}, leap: [0], nose: [0] });

const len = (a, b) => Math.sqrt(a * a + b * b);
/**
 * The drawn body from sample to sample (V2, V7). At 0.1 s: the second difference of the reference point, the main gear and the nose gear (a jump of J m
 * shows as J, backwards and sideways too), the change of the yaw rate, the angle of the nose wheel from its own way over the ground. Steps of
 * 0.5 s on the push (at most 1.2 m/s) and standing, of 0.5 or 1 s in the air; from rest and in the air the way is compared with the published speed.
 * The main gear is taken from the drawn nose gear and heading, as the page draws the aircraft, not from the pose's own field.
 */
class Micro {
  constructor(m, C, wb) {
    this.m = m; this.C = C; this.wb = wb; this.n = 0; this.v = new Float64Array(6); this.u = new Float64Array(6); this.p = new Float64Array(6); this.h = 0; this.gs = 0; this.t = 0; this.d = 0; this.w = null; this.st = 0; this.stT = 0; this.onG = false;
    this.S = []; this.F = []; this.B = []; this.T = []; this.pe = -1; this.ax = 0; this.az = 0; this.s = 0;   // way along the reference path: station, its direction, body heading, time
    m.leap = [0]; m.nose = [0]; m.yawStep = [0]; m.steer = [0]; m.swing = [0]; m.slip = [0];
  }
  at(q, t) {
    const a = q.hdg * RAD, { p, u, v, m } = this, push = q.phase === 'pushback', x = q.x, z = q.z, rx = q.ref[0], rz = q.ref[1], mx = x - Math.sin(a) * this.wb, mz = z + Math.cos(a) * this.wb;
    if (!this.n) { this.ax = rx; this.az = rz; }
    else {
      const d = (t - this.t) / 1000; if (d <= 0) return; const w = angd(q.hdg, this.h) / d, tenth = (x) => x > 0.09 && x < 0.11, small = tenth(d) && tenth(this.d);
      u[0] = (rx - p[0]) / d; u[1] = (rz - p[1]) / d; u[2] = (mx - p[2]) / d; u[3] = (mz - p[3]) / d; u[4] = (x - p[4]) / d; u[5] = (z - p[5]) / d;
      if (this.n > 1) {
        let e = 0, en = 0; if (q.ground && this.onG && !(d > 0.4 && this.gs === 0)) { e = Math.max(len(u[0] - v[0], u[1] - v[1]), len(u[2] - v[2], u[3] - v[3])) * d; if (small) en = len(u[4] - v[4], u[5] - v[5]) * d; }
        else for (let k = 0; k < 4; k += 2) { const V = len(v[k], v[k + 1]), g = (q.gs + this.gs) / 2; e = Math.max(e, V > 0.05 ? len(u[k] - v[k] / V * g, u[k + 1] - v[k + 1] / V * g) * d : Math.abs(len(u[k], u[k + 1]) - g) * d); }
        if (e > m.leap[0]) m.leap = [e, t, q.phase, q.gs]; if (en > m.nose[0]) m.nose = [en, t, q.phase, q.gs]; if (e > RULE.leapM) this.C.bad('leap', m, t, `${r2(e)} m in ${d < 0.11 ? '0.1' : r1(d)} s (${q.phase}, ${r1(q.gs)} m/s)`);
        if (q.ground && this.w != null && (small || push && d > 0.4 && this.d > 0.4)) { const dw = Math.abs(w - this.w); if (dw > m.yawStep[0]) m.yawStep = [dw, t, q.phase, q.gs]; }
      }
      if (q.ground && this.onG && len(u[2], u[3]) > 0.3) { const e = Math.abs(angd(Math.atan2(u[2], -u[3]) / RAD + (push ? 180 : 0), this.h + w * d / 2)); if (e > m.slip[0]) m.slip = [e, t, q.phase, q.gs]; }   // the main wheels roll along the axis
      if (q.ground) {   // the nose wheel points where the nose gear goes (tail first on a push); while it stands it may turn: the time in between counts
        if (len(u[4], u[5]) > 0.3) { const g = angd(Math.atan2(u[4], -u[5]) / RAD + (push ? 180 : 0), this.h + w * d / 2); if (this.stT && t > this.stT) { const r = Math.abs(angd(g, this.st)) / ((t - this.stT) / 1000); if (r > m.steer[0]) m.steer = [r, t, q.phase, q.gs, this.st, g]; } this.st = g; this.stT = t; }
        const ex = rx - this.ax, ez = rz - this.az, e = len(ex, ez); if (e >= 0.5 && q.phase !== 'takeoff') { if (push) this.pe = this.S.length; const L = this.F.length - 1, f = Math.atan2(ex, -ez) / RAD + (push ? 180 : 0); this.s += e; this.S.push(this.s); this.F.push(L < 0 ? f : this.F[L] + angd(f, this.F[L])); this.B.push(L < 0 ? q.hdg : this.B[L] + angd(q.hdg, this.B[L])); this.T.push(t); this.ax = rx; this.az = rz; }
      } else { this.stT = 0; this.ax = rx; this.az = rz; }
      v.set(u); this.w = q.ground ? w : null; this.d = d;
    }
    p[0] = rx; p[1] = rz; p[2] = mx; p[3] = mz; p[4] = x; p[5] = z; this.h = q.hdg; this.gs = q.gs; this.onG = q.ground; this.t = t; this.n++;
  }
  /** the turn of the body that its path gives no reason for. Between two turning points of the heading the path (the stand's heading included) has to
   *  turn the same way by as much, in the same order, within 3 wheelbases + 10 m; so one turn of the path explains one turn of the body. The result is the
   *  smallest shortfall (deg) that has to be allowed. Only a stretch that begins or ends with the end of the push needs half of it: there the body stands
   *  off the way of the nose gear by the steering angle */
  end(standHdg) {
    const { S, F, B, T, m, pe } = this, n = S.length, W = 3 * this.wb + 10; this.S = this.F = this.B = this.T = null; if (n < 5) return;
    if (standHdg != null) { if (m.role === 'arr') F[n - 1] += angd(standHdg, F[n - 1]); else F[0] += angd(standHdg, F[0]); }
    const X = [0], tol = 0.3; let dir = 0, e = 0; for (let i = 1; i < n; i++) {
      if (dir >= 0 && B[i] > B[e] || dir <= 0 && B[i] < B[e]) e = i; if (!dir && Math.abs(B[i] - B[0]) > tol) { dir = Math.sign(B[i] - B[0]); e = i; }
      if (dir && (B[e] - B[i]) * dir > tol) { X.push(e); dir = -dir; e = i; } } X.push(e);
    const K = X.length, lo = X.map(i => { let a = i; while (a > 0 && S[a - 1] >= S[i] - W) a--; return a; }), hi = X.map(i => { let a = i; while (a < n - 1 && S[a + 1] <= S[i] + W) a++; return a; });
    // P[j]: the station lo[k] + j of the path may stand for turning point k. 0 = every point has one, else the first that has none
    const run = (allow) => { let P = new Uint8Array(hi[0] - lo[0] + 1).fill(1);
      for (let k = 1; k < K; k++) {
        const A = B[X[k]] - B[X[k - 1]], g = Math.sign(A), full = Math.abs(A) - allow, need = pe >= 0 && X[k - 1] <= pe + 1 && X[k] >= pe - 1 ? Math.min(full, Math.abs(A) / 2) : full, N = new Uint8Array(hi[k] - lo[k] + 1); let from = 1e9, any = false, j = 0;
        for (let p = lo[k]; p <= hi[k]; p++) { for (; j < P.length && lo[k - 1] + j <= p; j++) if (P[j]) from = Math.min(from, g * F[lo[k - 1] + j]); if (from < 1e9 && g * F[p] - from >= need) { N[p - lo[k]] = 1; any = true; } }
        if (!any) return k; P = N; }
      return 0; };
    let k = run(0.1); if (!k) return; let a = 0.1, b = 360; for (let q = 0; q < 13; q++) { const c = (a + b) / 2, f = run(c); if (f) { a = c; k = f; } else b = c; }
    m.swing = [b, T[X[k - 1]], T[X[k]], Math.abs(B[X[k]] - B[X[k - 1]])];
  }
}

/** everything the checks need about one movement: 1 s ground samples, phase changes, kinematics, runway passages, stops. o.fine: with the 0.1 s part */
export function scanMover(m, C, o = {}) {
  const S = shapeOf(m.icao), p = perfOf(m.icao), wide = p.spanCm >= 3600, heavy = p.wake === 'H' || p.wake === 'J', wb = S.wb, K = C.kin, AX = C.axes; const T0 = m.t0, T1 = m.t1; m.S = S; m.wide = wide; m.heavy = heavy; m.wake = p.wake;
  const G = { t: [], x: [], z: [], h: [], v: [] }; m.joins = []; m.stops = []; m.lift = null; m.td = null; m.strip = []; let prev = null, stop = null; const cur = (q, t) => ({ t, x: q.x, z: q.z, hdg: q.hdg, y: q.y, gs: q.gs, ng: q.noseGs, mg: q.mainGs, rx: q.ref[0], rz: q.ref[1], mx: q.main[0], mz: q.main[1], ground: q.ground, phase: q.phase, vs: q.vs, pitch: q.pitch, gear: q.gear, flaps: q.flaps, spoilers: q.spoilers });
  m.roll = null; let win = []; m.turn = 0; m.net = 0; m.pushLen = 0; m.yaw = 0; m.pushR = null;
  // (the displayed nose gear changes its speed at once where the oversteer sets in: the largest of 11 published speeds in the step counts)
  const fineStep = (p, q, d) => { const S1 = [p]; for (let i = 1; i < 10; i++) S1.push(cur(m.pose(p.t + (q.t - p.t) * i / 10), 0)); S1.push(q); const mx = (k) => Math.max(...S1.map(x => x[k])); return Math.max(Math.hypot(q.rx - p.rx, q.rz - p.rz) - mx('gs') * d, Math.hypot(q.x - p.x, q.z - p.z) - mx('ng') * d, Math.hypot(q.mx - p.mx, q.mz - p.mz) - mx('mg') * d); };
  const sub = (q, t) => {
    if (prev) {
      const d = (t - prev.t) / 1000; const st = (ax, az, bx, bz) => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz)); K.n++;
      let e = Math.max(st(q.rx, q.rz, prev.rx, prev.rz) - Math.max(q.gs, prev.gs) * d, st(q.x, q.z, prev.x, prev.z) - Math.max(q.ng, prev.ng) * d * 1.001, st(q.mx, q.mz, prev.mx, prev.mz) - Math.max(q.mg, prev.mg) * d * 1.001); if (e > 0.05) e = fineStep(prev, q, d); K.stepMax = Math.max(K.stepMax, e); if (e > RULE.stepTolM) C.bad('step', m, t, `${r2(e)} m more than speed x time (${q.phase})`);
      const dh = Math.abs(angd(q.hdg, prev.hdg)), yaw = dh / d; if (yaw > m.yaw) { m.yaw = yaw; m.yawT = t; } if (yaw > K.yawMax) { K.yawMax = yaw; } if (yaw > RULE.yawMax) C.bad('yaw', m, t, `${r1(yaw)} deg/s (${q.phase})`);
      const acc = (q.gs - prev.gs) / d; if (q.phase === prev.phase) { const A = q.phase === 'pushback' ? [RULE.accPush, -RULE.accPush] : q.phase === 'landing' ? [m.q && prev.t >= m.q[1].t1 ? RULE.acc : 0, -(heavy ? RULE.decLand.w : RULE.decLand.n)] : q.phase === 'takeoff' ? [heavy ? RULE.accTo.w : RULE.accTo.n, 0] : q.ground ? [RULE.acc, -RULE.dec] : null; if (A && (acc > A[0] * 1.02 + 0.03 || acc < A[1] * 1.02 - 0.03)) C.bad('acc', m, t, `${r2(acc)} m/s2 (${q.phase})`); if (A && q.phase !== 'landing' && q.phase !== 'takeoff') K.accMax = Math.max(K.accMax, Math.abs(acc)); }
      if (q.ground) { const ds = st(q.mx, q.mz, prev.mx, prev.mz); const lat = ds / d * yaw * RAD; if (q.phase === prev.phase && q.phase !== 'landing') K.latMax = Math.max(K.latMax, lat);
        win.push([t, ds, dh]); while (win.length > 4) win.shift(); if (win.length === 4) { let a = 0, b = 0; for (const w of win) { a += w[1]; b += w[2]; } if (b > 1) { const R = a / (b * RAD); const push = q.phase === 'pushback'; const M = push ? K.pushR : K.taxiR; if (R < (M.min ?? 1e9)) { M.min = R; M.at = [m.id, m.stand, t, m.icao]; } if (push) m.pushR = Math.min(m.pushR ?? 1e9, R); if (R < RULE.rMin * wb * 0.98) C.bad('radius', m, t, `${r1(R)} m, smallest possible ${r1(RULE.rMin * wb)} (${q.phase})`); } }
        if (q.phase === 'pushback') { m.turn += dh; m.net += angd(q.hdg, prev.hdg); m.pushLen += st(q.x, q.z, prev.x, prev.z); } }
      let pr = Math.abs(q.pitch - prev.pitch) / d; if (pr * d > 1.2 && d > 0.2) { let a = prev.pitch; pr = 0; for (let i = 1; i <= 10; i++) { const b = i === 10 ? q.pitch : m.pose(prev.t + (t - prev.t) * i / 10).pitch; pr = Math.max(pr, Math.abs(b - a) * 10 / d); a = b; } } if (pr > (m.pitchRate ?? 0)) { m.pitchRate = pr; m.pitchT = t; }   // (a change of more than 1.2 deg is looked at in ten parts)
      const dy = Math.abs(q.y - prev.y); if (dy > Math.max(Math.abs(q.vs), Math.abs(prev.vs)) * d * 1.05 + 0.1) C.bad('step', m, t, `height ${r2(dy)} m in ${d} s (${q.phase})`);
      if (q.phase !== prev.phase || q.ground !== prev.ground) m.joins.push([prev.t, t]);
      if (m.lift == null && m.role === 'dep' && prev.ground && !q.ground) m.lift = flip(x => m.pose(x).ground, prev.t, t); if (m.td == null && m.role === 'arr' && !prev.ground && q.ground) m.td = flip(x => m.pose(x).ground, prev.t, t);
      if (m.role === 'dep' && m.roll == null && q.phase === 'takeoff' && q.gs > 0) m.roll = prev.phase === 'takeoff' ? (prev.gs > 0 ? prev.t : flip(x => m.pose(x).gs > 0, prev.t, t) - 1) : flip(x => { const z = m.pose(x); return z.phase === 'takeoff'; }, prev.t, t);
    }
    if (q.ground && q.gs === 0) { if (!stop) stop = { a: prev && prev.gs > 0 ? flip(x => m.pose(x).gs > 0, prev.t, t) : t, x: q.x, z: q.z, hdg: q.hdg, phase: q.phase }; } else if (stop) { stop.b = flip(x => m.pose(x).gs > 0, prev.t, t); if (stop.b - stop.a > 300) m.stops.push(stop); stop = null; }
    // speed by the kind of lane under the centreline point
    if (q.ground && (t - C.t0) % 2000 < 500) { const ph = q.phase; if (ph === 'pushback') { if (q.gs > RULE.taxi.push + 0.03) C.bad('speed', m, t, `push ${r2(q.gs)} m/s`); } else if (ph === 'taxi' || ph === 'holding') { const lim = C.laneLimit(q.rx, q.rz, wide); if (lim != null && q.gs > lim + 0.06) C.bad('speed', m, t, `${r1(q.gs)} m/s where ${lim} is the limit`); } }
    prev = q; };
  const mi = o.fine ? new Micro(m, C, wb) : null, S0 = C.t0 + Math.floor((T0 - C.t0) / 1000) * 1000;
  // every 0.5 s for the checks above, on whole seconds of the day; every 0.1 s in between while the aircraft taxies or rolls; every 1 s while it flies above 30 m
  for (let k = Math.floor((T0 - S0) / 100), t = T0; ;) {
    const q = m.pose(t); if (mi) { mi.at(q, t); K.fine++; } const on = t === S0 + k * 100, half = on && k % 5 === 0, high = !q.ground && q.y > 30, slow = !q.ground || q.gs === 0 || q.phase === 'pushback';
    const step = high && on && k % 10 === 0 ? 10 : !mi || slow && half ? 5 - k % 5 : 1;   // (before sub(): it asks for other instants, and the pose object is one and the same)
    if (half || t === T0 || t === T1) { const c = cur(q, t); sub(c, t); if (on && k % 10 === 0) put(c, t); } if (t >= T1) break; k += step; t = Math.min(T1, S0 + k * 100);
  }
  function put(q, t) { if (!q.ground) return; const n = G.t.length; if (n && t <= G.t[n - 1]) return; G.t.push(t); G.x.push(q.x); G.z.push(q.z); G.h.push(q.hdg); G.v.push(q.gs); }
  if (stop) { stop.b = T1; if (stop.b - stop.a > 300) m.stops.push(stop); }
  m.G = G; m.g0 = m.role === 'dep' ? T0 : m.td ?? T1; m.g1 = m.role === 'dep' ? m.lift ?? T1 : T1;
  if (mi) mi.end(C.standHdg ? C.standHdg(m.stand) : null);
  // pavement: nose wheel and both main wheels at 1 s, on the drawn and on the load-bearing polygons
  if (C.pave) for (let i = 0; i < G.t.length; i++) { const a = G.h[i] * RAD, fx = Math.sin(a), fz = -Math.cos(a), mx = G.x[i] - fx * wb, mz = G.z[i] - fz * wb, tr = S.track / 2; const W = [[G.x[i], G.z[i]], [mx - fz * tr, mz + fx * tr], [mx + fz * tr, mz - fx * tr]]; C.pv.n += 3;
    for (let k = 0; k < 3; k++) if (!C.pave.paved(W[k][0], W[k][1])) C.pv.off.push({ m, t: G.t[i], w: k ? (k === 1 ? 'left main' : 'right main') : 'nose', x: W[k][0], z: W[k][1], d: C.pave.dist(W[k][0], W[k][1]) }); else if (!C.pave.load(W[k][0], W[k][1])) C.pv.shoulder++; }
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
// ================================================================================================ rows
// Every row is a function of the day's context X, so that the planted faults run through the same code:
//   X = {name, sc, plan, sim, d, t0, t1, C, M (all), A (landings), D (take-offs), byId, stands, occ, V, E, lanes, closed, priv, whole, ex}
const mkRow = (id, rule, target, value, okv, more = {}) => ({ id, rule, target, value: String(value), status: okv === null ? 'info' : okv ? 'pass' : 'fail', ...more });
const isNight = (t) => hr(t) >= 1 && hr(t) < 6;
const by = (m) => m.rec.m;
const flownAt = (m) => (m.role === 'arr' ? m.td : m.roll);
const minS = (ms) => `${ms < 0 ? '-' : '+'}${Math.floor(Math.abs(ms) / 60000)}:${String(Math.round(Math.abs(ms) / 1000) % 60).padStart(2, '0')}`;

/** the newest report that has reached the simulator at t: {av, obs, w} (receipt + 12 min, else observation + 20 min) */
function reportsOf(sc, t0) {
  const L = sc.reports.map(r => ({ av: r.receiptTime ? Date.parse(r.receiptTime) + 12 * MIN : r.obsTime * 1000 + 20 * MIN, obs: r.obsTime * 1000, w: wx(r.rawOb) })).filter(r => r.obs >= t0 - 2 * H).sort((a, b) => a.obs - b.obs);
  return (t) => { let b = null; for (const r of L) if (r.av <= t && (!b || r.obs >= b.obs)) b = r; return b; };
}
/** below the landing minimum by that report: RVR of the landing end, else the visibility */
const lowAt = (X, t) => { const r = X.latest(t); if (!r) return false; const v = r.w.rvr[X.sim.runway(t).dir === '36' ? '36R' : '18L'] ?? r.w.vis; return v != null && v < RULE.lowVisM; };

/** V3: every movement drawn; a landing that is not needs a cause that this suite can see for itself, and only the closure and the fog day may have any */
function drawnRow(X) {
  const { sim, plan, whole } = X, st = sim.stats(), gone = sim.records().filter(r => r.gone), lost = gone.filter(r => r.gone === 'diverted'), live = sim.records().length - gone.length, arrOf = new Map(gone.filter(r => r.role === 'arr').map(r => [r.m.af, r]));
  const why = (r) => {
    if (r.role === 'dep') { const a = arrOf.get(r.m.af); return a && why(a) ? 'its aircraft did not come' : null; }
    if (X.closed.some(w => w[0] < r.m.tRwy + 30 * MIN && w[1] > r.m.tRwy)) return 'landing runway closed at the planned time (NOTAM)';
    for (let t = r.m.tRwy - 25 * MIN; t < r.m.tRwy + H; t += 5 * MIN) if (lowAt(X, t)) return 'RVR / visibility below 550 m around the planned time'; return null; };
  const L = lost.map(r => ({ id: r.id, role: r.role, planned: loc(r.m.tRwy), why: why(r), simulator: r.why })), bare = L.filter(e => !e.why), may = X.name === 'closure' || X.name === 'fog';
  X.diverted = L; const n = plan.movements.length; const ok = st.dropped === 0 && lost.length === st.diverted && (may ? !bare.length : !lost.length) && (!whole || live + lost.length === n);
  return [mkRow('drawn', 'every movement of the plan is drawn', may ? 'dropped 0; every diversion with a cause' : 'dropped 0, diverted 0', `${live} of ${n} drawn, dropped ${st.dropped}, diverted ${lost.length}${lost.length ? ` (without a visible cause ${bare.length})` : ''}`, ok, { ex: bare.length || !may ? L : [] })];
}

/** V3: what the plan itself has left out, found by building the same day as if no runway were closed. Allowed only for a landing that its delay brings into a
 *  closure of 18L/36R (design s.2.5: it goes elsewhere, counted, not drawn); the plan's own counts and the day total have to agree */
function leftOutRow(X) {
  const { plan, sc, d } = X, cut = plan.stats || {}, have = new Set(plan.movements.map(m => m.slot)), n = plan.movements.length, tot = d.inputs.totals.find(x => plan.day >= x.from && plan.day <= x.to), beyond = (cut.counters || {}).beyondDay || 0;
  const L = sc.openPlan().movements.filter(m => !have.has(m.slot)).map(m => ({ role: m.role, icao: m.icao, scheduled: loc(m.tSched), delayedTo: loc(m.tRwy), why: m.role === 'arr' && !isNight(m.tSched) && X.closed.some(w => m.tRwy >= w[0] && m.tRwy < w[1]) ? 'its delay brings it into the closure of 18L/36R' : null })), bare = L.filter(e => !e.why); X.leftOut = L;
  const short = tot && !X.priv ? Math.trunc(tot.perDay - n - L.length) : 0, ok = !bare.length && L.length === (cut.diverted ?? 0) && !(cut.unplaced > 0) && !beyond && short === 0;
  return [mkRow('leftOut', 'landings the plan itself leaves out: only those delayed into a runway closure', '0 without that cause', `${L.length} left out (${bare.length} without the cause), ${cut.diverted ?? 0} by the plan's own count; ${cut.unplaced ?? 0} without a stand, ${beyond} beyond the day, ${short} missing from the day total`, ok, { ex: [...bare, ...L.filter(e => e.why)] })];
}

/** V1: who flies between 01:00 and 05:59, and why. Needs waits() (X.why) */
function nightRow(X) {
  const { M, plan } = X, maxPlan = Math.max(...X.d.inputs.delays.bands.map(b => b.maxS)) * 1000, L = []; let shifted = 0;
  for (const m of M) {
    const f = flownAt(m), p = by(m); if (!isNight(f)) continue; if (p.shifted) { shifted++; continue; } const planned = p.tRwy - p.tSched, late = f - p.tRwy; let bad = null, cause = '';
    if (isNight(p.tSched)) bad = 'scheduled at night'; else if (f <= p.tSched) bad = hr(p.tSched) >= 6 && p.tSched - f < 12 * H ? `${minS(p.tSched - f).slice(1)} min before its schedule (not before 06:00)` : 'earlier than scheduled';
    else {
      const prev = p.role === 'dep' ? X.byId.get(p.prev) || M.find(q => q.role === 'arr' && q.af === m.af && q.td < f) : null;
      if (planned > maxPlan && !(prev && by(prev).tRwy > p.tRwy - 3 * H)) bad = `planned ${Math.round(planned / MIN)} min late, more than any delay of the inputs`; else cause = planned > 5 * MIN ? `the plan's delay ${Math.round(planned / MIN)} min` : '';
      if (!bad && late > RULE.lateFreeMs) { const s = X.why ? X.why(m) : []; const named = s.filter(e => !/^the ground|^stand or ground/.test(e[0])); const n = named.reduce((a, e) => a + e[1], 0); if (n < 0.5) bad = `${Math.round(late / MIN)} min later than planned without a cause (${Math.round(100 * (1 - n))} % unexplained)`; else cause += `${cause ? ', ' : ''}${Math.round(late / MIN)} min: ${named[0][0]}`; }
      if (!bad && !cause) cause = 'a few minutes behind its schedule';
    }
    L.push({ id: m.id, role: m.role, scheduled: loc(p.tSched), planned: loc(p.tRwy), flown: loc(f), afterSchedule: minS(f - p.tSched), status: bad ? 'NOT EXPLAINED: ' + bad : cause });
  }
  const nS = plan.movements.filter(m => !m.shifted && isNight(m.tSched)).length, nA = X.A.filter(m => X.closed.some(w => m.td >= w[0] && m.td < w[1])).length, bad = L.filter(e => /^NOT/.test(e.status)); X.night = L;
  return [mkRow('night', 'movements 01:00-05:59: scheduled earlier, flown late, each delay explained; nothing scheduled from 06:00 on flies before 06:00; no landing while F4551 is in force', '0 without an explained delay, 0 landings', `${nS} scheduled, ${L.length} flown, ${bad.length} not explained, ${nA} landings in a closure${shifted ? `; ${shifted} moved there by the test plan` : ''}`, nS === 0 && !bad.length && nA === 0, { ex: [...bad, ...L.filter(e => !bad.includes(e))] })];
}

/** V6c: scheduled counts against the profile; flown counts against the profile with its delays */
function hourRows(X) {
  const { plan, d, A, D } = X, prof = d.inputs.profile, tot = d.inputs.totals.find(x => plan.day >= x.from && plan.day <= x.to), N = tot ? tot.perDay : null, ord = [...Array(24)].map((_, i) => (i + 4) % 24); const shape = (a) => { const s = a.reduce((x, y) => x + y, 0); return a.map(x => x / s); };
  const cnt = (L, f) => { const o = Array(24).fill(0); for (const m of L) o[hr(f(m))]++; return o; }; const role = { arr: plan.movements.filter(m => m.role === 'arr'), dep: plan.movements.filter(m => m.role === 'dep') }; const sched = { arr: cnt(role.arr, m => m.tSched), dep: cnt(role.dep, m => m.tSched) }, flown = { arr: cnt(A, m => m.td), dep: cnt(D, m => m.roll) }; X.hours = { sched, flown };
  if (!N || plan.shiftedN) return []; const free = X.name !== 'fog', want = {}, conv = {}, B = d.inputs.delays.bands; let out = [], outC = [], worstC = 0;
  for (const k of ['arr', 'dep']) {
    want[k] = shape(prof[k]).map(x => x * N / 2); conv[k] = Array(24).fill(0); // the delay bands of the inputs, each uniform, spread minute by minute
    for (let h = 0; h < 24; h++) for (const b of B) for (let u = 0; u < 60; u += 2) for (let v = 0; v < 20; v++) { const t = h * 60 + u + 1 + (b.minS + (b.maxS - b.minS) * (v + 0.5) / 20) / 60; conv[k][((Math.floor(t / 60) % 24) + 24) % 24] += want[k][h] * b.p / 600; }
    for (const h of ord) { if (Math.abs(sched[k][h] - want[k][h]) > RULE.hourTol(want[k][h])) out.push(`${k} ${h}h ${sched[k][h]}/${r1(want[k][h])}`); const e = Math.abs(flown[k][h] - conv[k][h]); worstC = Math.max(worstC, e); if (e > RULE.hourTol(conv[k][h])) outC.push(`${k} ${h}h ${flown[k][h]}/${r1(conv[k][h])}`); }
  }
  // how often a perfect simulator would stay inside: the same schedule, its delays drawn again from the bands (400 days)
  let s = 12345; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; }; const nOut = [], nMax = [];
  for (let it = 0; it < 400; it++) { let q = 0, w = 0; for (const k of ['arr', 'dep']) { const o = Array(24).fill(0); for (const m of role[k]) { let u = rnd(), dl = 0; for (const b of B) { if (u < b.p) { dl = b.minS + rnd() * (b.maxS - b.minS); break; } u -= b.p; } o[hr(m.tSched + dl * 1000)]++; } for (const h of ord) { const e = Math.abs(o[h] - conv[k][h]); w = Math.max(w, e); if (e > RULE.hourTol(conv[k][h])) q++; } } nOut.push(q); nMax.push(w); }
  const p95 = Q(nOut, 0.95), w95 = r1(Q(nMax, 0.95)), n = plan.movements.length; X.target = want; X.conv = conv; X.hourOut = { flown: outC.length, model50: Q(nOut, 0.5), model95: p95, worst: r1(worstC), worst95: w95 };
  return [mkRow('counts', 'scheduled movements per hour against the profile', 'within max(2, 10 %) per hour, day total +-2 %', `${out.length} of 48 role-hours outside; day ${n} of ${N}`, out.length === 0 && Math.abs(n - N) <= RULE.dayTol * N, { ex: out }),
    mkRow('hours95', 'simulated movements per hour against the profile with its delays: hours outside max(2, 10 %), and the largest difference', `<= ${p95} of 48, <= ${w95} (each 95 % of 400 draws of the plan's own delays)`, `${outC.length}, ${r1(worstC)}`, free ? outC.length <= p95 && r1(worstC) <= w95 : null, { ex: outC, changed: 'design s.5: 0 outside. The delay draw alone gives ' + Q(nOut, 0.5) + ' in the median day (lead decision 2026-12-21)' })];
}

/** V8: who is drawn, as which type and where, every 1.9 s of the day, against the movements and the events */
function presenceRow(X, { stepMs = 1937, tA = X.t0, tB = X.t1 } = {}) {
  const { sim, byId, stands, M, occ } = X; let n = 0, worst = 0, ms = 0, peak = 0; const bad = [], say = (id, t, s) => { if (!bad.some(e => e.id === id && e.what === s)) bad.push({ id, t: locm(t), what: s }); };
  const ev = []; for (const m of M) ev.push([m.t0, 1, m.af, null], [m.t1, -1, m.af, null]); for (const [s, L] of occ) for (const v of L) { ev.push([v.a, 1, v.af, s]); if (v.b < 1e17) ev.push([v.b, -1, v.af, s]); } ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // one record per airframe: n = movements and stands that have it now, at = its stand, seen = the last state that drew it
  const who = new Map(); for (const [af, icao] of [...M.map(m => [m.af, m.icao]), ...[...occ.values()].flat().map(v => [v.af, v.icao])]) who.set(af, { af, icao, n: 0, at: null, spot: null, seen: 0, miss: null });
  let i = 0, here = 0, parked = 0;
  for (let t = tA + 311; t < tB; t += stepMs) {
    for (; i < ev.length && ev[i][0] <= t; i++) { const [, w, af, s] = ev[i], q = who.get(af); if (!q.n) here++; q.n += w; if (!q.n) here--; if (s) { if (w > 0) { if (!q.at) parked++; q.at = s; q.spot = stands.get(s); } else if (q.at === s) { q.at = q.spot = null; parked--; } } }
    if (i < ev.length && ev[i][0] - t < 2 || i && t - ev[i - 1][0] < 2) continue;   // (the change itself is the business of the row 'joins')
    const p0 = performance.now(), S = sim.stateAt(t); ms += performance.now() - p0; n++; const A = S.aircraft; peak = Math.max(peak, A.length); let ids = 0, np = 0;
    for (const a of A) {
      const q = who.get(a.id); if (!q || !q.n) { say(a.mv, t, 'drawn, although no movement and no stand has it'); continue; } if (q.seen === n) say(a.mv, t, 'drawn twice'); else ids++; q.seen = n; if (a.icao !== q.icao) say(a.mv, t, `drawn as ${a.icao}, not as ${q.icao}`);
      if (a.phase === 'gate' || a.phase === 'parked') { np++; const v = q.spot; if (!v || q.at !== a.stand || Math.abs(a.x - v.nose[0]) > 0.01 || Math.abs(a.z - v.nose[1]) > 0.01 || a.hdg !== v.hdg && Math.abs(angd(a.hdg, v.hdg)) > 0.01) say(a.mv, t, 'parked aircraft and events or stand disagree'); continue; }
      const m = byId.get(a.mv); if (!m) { say(a.mv, t, 'no trajectory for a drawn aircraft'); continue; } const p = m.pose(t), off = Math.max(Math.abs(a.x - p.x), Math.abs(a.z - p.z), Math.abs(a.y - p.y), a.hdg === p.hdg ? 0 : Math.abs(angd(a.hdg, p.hdg))); if (off > 1e-6) { worst = Math.max(worst, off); say(a.mv, t, 'drawn away from its trajectory'); } if (a.phase !== p.phase) say(a.mv, t, 'another phase than its trajectory'); }
    if (ids < here) for (const q of who.values()) if (q.n && q.seen !== n) {
      if (q.miss && t - q.miss.last < 12 * stepMs) { q.miss.last = t; continue; }
      const m = M.find(e => e.af === q.af && e.t0 <= t && t <= e.t1); q.miss = { id: m ? m.id : q.af, icao: q.icao, stand: q.at || (m ? m.stand : null), t: locm(t), what: 'is not drawn', first: t, last: t }; bad.push(q.miss); }
    if (np !== parked) say('-', t, `${np} parked aircraft drawn, ${parked} by the events`);
  }
  for (const e of bad) if (e.first) { e.seconds = r1((e.last - e.first) / 1000); delete e.first; delete e.last; } X.states = { n, ms, peak };
  return [mkRow('state', `stateAt every ${r1(stepMs / 1000)} s: exactly the aircraft that move or stand somewhere, each once, as its type, at the pose of its trajectory or its stand`, '0', `${bad.length} cases in ${n} states, largest difference ${r2(worst)} m`, bad.length === 0, { ex: bad.slice(0, 8) })];
}

/** stands: X.V = [[stand, {a on-block, b push, end push over, af, icao, mv, dep}]], X.occ the same by stand */
const entryOf = (m) => { const w = m.stops.filter(x => m.t1 - x.b < 4 * MIN); return w.length ? w[w.length - 1].b : m.t1 - 60000; };   // leaves its last stop: the lead-in begins
function standRow(X) {
  const { occ, stands, d, sc, byId, plan, t0, t1 } = X, CM = d.stands.class_max, SC = sc.notams.filter(n => n.kind === 'stand_closed'); let dbl = 0, excl = 0, fit = 0, closed = 0, n = 0; const xs = [], say = (s) => { if (xs.length < 8) xs.push(s); }, gaps = []; const ent = (v) => (v.mv && byId.get(v.mv) ? entryOf(byId.get(v.mv)) : v.a);
  for (const [s, L] of occ) {
    const S = stands.get(s), mx = CM[S.cls] || CM.C; n += L.length;
    for (const v of L) { const T = shapeOf(v.icao), p = perfOf(v.icao), biz = /^biz/.test(T.key), span = Math.max(T.span, biz ? 0 : p.spanCm / 100), len = Math.max(T.L, biz ? 0 : p.lenCm / 100);
      if (span > Math.min(mx[0], (S.span_max || 99) + 0.1) + 0.01 || len > Math.min(mx[1], (S.len_max || 99) + 0.1) + 0.01) { fit++; say(`${v.icao} does not fit ${s}`); }
      for (const q of SC) if (String(q.target.stand) === s && q.windows.some(w => v.a < w[1] && Math.min(v.end, t1) > w[0])) { closed++; say(`${s} used while closed`); } }
    for (let i = 1; i < L.length; i++) { const en = Math.min(ent(L[i]), L[i].a); gaps.push({ s, g: L[i].a - L[i - 1].end, t: L[i].a, out: L[i - 1].dep, in: L[i].mv }); if (en < L[i - 1].end) { dbl++; say(`${s} entered ${loc(en)}, still occupied until ${loc(L[i - 1].end)}`); } }
    for (const e of S.excl || []) if (e > s) for (const v of L) for (const u of occ.get(e) || []) if (ent(v) < u.end && ent(u) < v.end) { excl++; say(`${s} and ${e} at once ${loc(Math.max(v.a, u.a))}`); }
  }
  // the plan's own 10 min buffer, from the movements alone
  let planBuf = 0; if (!plan.shiftedN) { const PV = new Map(), put = (s, v) => { if (!PV.has(s)) PV.set(s, []); PV.get(s).push(v); }; for (const a of plan.airframes) { let on = null; for (const m of plan.movements.filter(m => m.af === a.id).sort((x, y) => x.tBlock - y.tBlock)) if (m.role === 'arr') on = m; else { put(m.stand, [on ? on.tBlock : t0 - H, m.tBlock]); on = null; } if (on) put(on.stand, [on.tBlock, t1 + H]); } for (const L of PV.values()) { L.sort((a, b) => a[0] - b[0]); for (let i = 1; i < L.length; i++) if (L[i][0] - L[i - 1][1] < RULE.bufferMs) planBuf++; } }
  gaps.sort((a, b) => a.g - b.g); const near = gaps.filter(e => e.g < RULE.standGapMs), short = gaps.filter(e => e.g < RULE.bufferMs).length; X.gaps = { min: gaps[0] ? Math.round(gaps[0].g / 1000) : null, short, n };
  return [mkRow('stands', 'stands: double occupancy, exclusive pairs, closed stands, span and length; the plan\'s 10 min buffer', '0', `${dbl} / ${excl} / ${closed} / ${fit}; ${planBuf} planned gaps under 10 min`, dbl + excl + closed + fit + planBuf === 0, { ex: xs }),
    mkRow('standGap', 'as flown, from the end of a push to the next on-block at the stand', `>= ${RULE.standGapMs / MIN} min`, `${near.length} shorter, smallest ${gaps[0] ? Math.round(gaps[0].g / 1000) : '-'} s; ${short} of ${gaps.length} under 10 min (a late departure uses the buffer)`, near.length === 0, { changed: 'design s.5: 10 min, holds included. Lead decision 2026-12-21: the 10 min are a planning rule', ex: near.slice(0, 8).map(e => `${e.s} ${loc(e.t)}: ${Math.round(e.g / 1000)} s between ${e.out} and ${e.in}`) })];
}
/** the neighbouring stands within 80 m: listed = named by either of the two in the stand data; close = pairs that no list names, although they are nose to
 *  nose within 60 m, face about the same way and have no third stand between them (corner stands) */
function neighbourPairs(stands) {
  const key = (a, b) => [a, b].sort().join('|'), listed = new Set(), close = new Set(), L = stands.stands, D = (a, b) => Math.hypot(a.nose[0] - b.nose[0], a.nose[1] - b.nose[1]);
  for (const s of L) for (const k of ['left', 'right']) { const q = ((s.cls_evidence || {}).neighbours || {})[k]; if (q && q[1] <= 80) listed.add(key(s.name, q[0])); }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], w = D(a, b); if (w <= 60 && !listed.has(key(a.name, b.name)) && !(a.excl || []).includes(b.name) && !(b.excl || []).includes(a.name) && Math.abs(angd(a.hdg, b.hdg)) < 90 && !L.some(c => c !== a && c !== b && Math.max(D(a, c), D(b, c)) < w)) close.add(key(a.name, b.name)); }
  const cut = (S) => [...S].sort().map(k => k.split('|')); return { listed: cut(listed), close: cut(close) };
}
/** neighbours: no entry or push at two adjacent stands at once */
function adjacentRow(X) {
  const { V, byId, d } = X, act = new Map(), NB = d.neighbourPairs || (d.neighbourPairs = neighbourPairs(d.stands));
  for (const [s, v] of V) { const L = act.get(s) || []; if (v.mv && byId.get(v.mv)) L.push([entryOf(byId.get(v.mv)), v.a, v.mv]); if (v.dep && byId.get(v.dep)) L.push([v.b, v.end, v.dep]); act.set(s, L); }
  const both = (P) => P.flatMap(([s, q]) => (act.get(s) || []).flatMap(a => (act.get(q) || []).filter(b => a[0] < b[1] && b[0] < a[1]).map(b => `${s} / ${q} ${loc(Math.max(a[0], b[0]))} ${a[2]} ${b[2]}, ${Math.round((Math.min(a[1], b[1]) - Math.max(a[0], b[0])) / 1000)} s`))), xs = both(NB.listed), more = both(NB.close); X.adjacent = { pairs: NB.listed.length, n: xs.length, close: NB.close.map(p => p.join('/')), nClose: more.length, exClose: more.slice(0, 4) };
  return [mkRow('adjacent', `no entry or push at two neighbouring stands at the same time (${NB.listed.length} pairs within 80 m in the stand data; AIP (mirror) AD 2.20 3.2.2.1)`, '0', `${xs.length}; not judged: ${more.length} at ${NB.close.length} corner pairs that the stand data do not name`, xs.length === 0, { ex: xs.slice(0, 6) })];
}
/** aircraft on each side against the stands there; a stand closed by NOTAM does not count while it is closed */
function capacityRow(X) {
  const { d, stands, V, sc, t0, t1 } = X, CM = d.stands.class_max, side = (n) => { const a = stands.get(n).area; return /^(T1|east)/.test(a) ? 'T1' : /^business/.test(a) ? 'BIZ' : 'T2'; }, K = ['T1', 'T2'], cap = { T1: { n: 0, w: 0 }, T2: { n: 0, w: 0 }, BIZ: { n: 0, w: 0 } }, usable = (s) => s.cls !== 'B', wide = (s) => (CM[s.cls] || CM.C)[0] > 52;
  for (const s of d.stands.stands) { if (usable(s)) cap[side(s.name)].n++; if (wide(s)) cap[side(s.name)].w++; } for (const s of d.stands.stands) for (const e of s.excl || []) if (e > s.name && usable(s) && usable(stands.get(e))) cap[side(s.name)].n--;
  const shut = sc.notams.filter(n => n.kind === 'stand_closed').map(n => ({ s: stands.get(String(n.target.stand)), w: n.windows })).filter(q => q.s && usable(q.s)); const top = { T1: [0, 0], T2: [0, 0] }, night = { T1: 0, T2: 0, BIZ: 0 }, over = []; X.series = { T1: [], T2: [] };
  for (let t = t0; t < t1; t += 5 * MIN) {
    const n = { T1: 0, T2: 0, BIZ: 0 }, w = { T1: 0, T2: 0, BIZ: 0 }; for (const [s, v] of V) if (v.a <= t && t < v.end) { const k = side(s); n[k]++; if (shapeOf(v.icao).span > 52) w[k]++; if (t === t0) night[k]++; }
    for (const k of K) { const off = shut.filter(q => side(q.s.name) === k && q.w.some(u => u[0] <= t && t < u[1])), c = cap[k].n - off.length, cw = cap[k].w - off.filter(q => wide(q.s)).length; if (n[k] > c || w[k] > cw) over.push(`${loc(t)} ${k}: ${n[k]} of ${c}, wide ${w[k]} of ${cw}`); top[k] = [Math.max(top[k][0], n[k]), Math.max(top[k][1], w[k])]; } if ((t - t0) % (10 * MIN) === 0) for (const k of K) X.series[k].push(n[k]); }
  X.cap = cap; return [mkRow('capacity', 'aircraft on the stands of each side against their number (exclusive pairs once, closed stands off)', '0 instants above', `${over.length}; largest ${K.map(k => `${k} ${top[k][0]} of ${cap[k].n} (wide ${top[k][1]} of ${cap[k].w})`).join(', ')}`, over.length === 0, { ex: over.slice(0, 6) }),
    mkRow('nightstop', 'plan: night-stoppers per side <= 0.85 x usable', K.map(k => `${k} ${Math.floor(0.85 * cap[k].n)}`).join(', '), K.map(k => `${k} ${night[k]}`).join(', '), K.every(k => night[k] <= 0.85 * cap[k].n))];
}
/** every on-block at a contact stand with bridges: docking begins 20 s later and ends before the undocking; the bridge is away in time before the push */
function bridgeRow(X) {
  const { E, stands, d, t1 } = X; let bad = 0, nb = 0, on = 0; const bx = [], last = new Map(), has = (s) => s.contact && (s.bridges || []).length > 0, no = (k, t, w) => { bad++; if (bx.length < 6) bx.push(`${k} ${loc(t)} ${w}`); };
  const left = (k, l) => { if (l.on != null && has(stands.get(k)) && l.dock == null && l.on + 20000 < t1) no(k, l.on, 'no bridge comes after the on-block'); };
  for (const e of E) { const k = e.stand; if (!k) continue; const l = last.get(k) || {}, s = stands.get(k);
    if (e.kind === 'onblock') { left(k, l); last.set(k, { on: e.t }); if (has(s)) on++; } else if (e.kind === 'dock') { nb++; if (e.t !== l.on + 20000) no(k, e.t, 'dock not 20 s after on-block'); l.dock = e.t; } else if (e.kind === 'docked') l.docked = e.t; else if (e.kind === 'undock') { if (l.docked && l.docked > e.t) no(k, e.t, 'undock before docked'); if (l.on != null && l.dock != null && l.docked == null) no(k, e.t, 'undock without docked'); l.un = e.t; last.set(k, l); }
    else if (e.kind === 'pushstart') { left(k, l); if (has(s)) { const rw = (d.gateTimes.stands[k] || {})[e.data.typeKey]; const need = Math.max(150000, rw ? rw[1] * 1000 + 15000 : 0); if (l.un == null || e.t - l.un < need - 1) no(k, e.t, `undock ${l.un == null ? 'missing' : Math.round((e.t - l.un) / 1000) + ' s'} before the push`); } last.set(k, {}); } }
  for (const [k, l] of last) left(k, l);
  return [mkRow('bridges', 'bridges: every on-block at a bridge stand is docked 20 s later; clear before the push', '0', `${bad} wrong in ${on} on-blocks at bridge stands, ${nb} dockings and ${E.filter(e => e.kind === 'pushstart').length} pushes`, bad === 0, { ex: bx })];
}

/** V4: the outline this suite measures with is as wide as what the page draws (every vertex of the mesh and of the added tip device), and that is as wide
 *  as js/aircraft/types.js says; the page's own fit leaves a model alone whose span is within 0.5 % of it (js/aircraft/fit.js SPAN_TOL) */
function outlineRow(X, opts = null) {
  const L = [...new Set(X.plan.movements.map(m => m.icao))].map(k => { const S = opts && opts.tips === false ? outline(k, opts) : shapeOf(k), own = S.drawnSpan - (opts && opts.narrow || 0), e = own - S.pageSpan, d = own - S.span; return { k, S, own, e, d, ok: Math.abs(e) <= RULE.spanTolM + 1e-6 && (Math.abs(d) <= RULE.spanTolM + 1e-6 || Math.abs(S.pageSpan - S.span) <= 0.005 * S.span) }; });
  const bad = L.filter(e => !e.ok), top = (k) => L.slice().sort((a, b) => Math.abs(b[k]) - Math.abs(a[k]))[0]; X.spans = Object.fromEntries(L.filter(e => Math.abs(e.d) > RULE.spanTolM + 1e-6).map(e => [e.k, r2(e.d)]));
  return [mkRow('outline', 'span of the outlines used here against what the page draws, and that against js/aircraft/types.js', `+-${RULE.spanTolM} m; +-${RULE.spanTolM} m, or 0.5 % where the page's own fit leaves it`, `${bad.length} of ${L.length} types outside; largest difference ${r2(top('e').e)} m (${top('e').k}) from the page, ${r2(top('d').d)} m (${top('d').k}) from types.js`, bad.length === 0, { ex: bad.map(e => `${e.k}: outline ${r2(e.own)} m, page ${r2(e.S.pageSpan)} m, type ${e.S.span} m`) })];
}

/** V5: wheels on the drawn pavement; the known gaps of the polygons apart from everything else */
function paveRows(X) {
  const { pv, pave } = X.C, groups = (L) => { const G = []; for (const e of L) { let g = G.find(g => g.m === e.m && e.t - g.b <= 3000); if (!g) G.push(g = { m: e.m, a: e.t, b: e.t, n: 0, d: 0 }); g.b = e.t; g.n++; if (e.d >= g.d) { g.d = e.d; g.x = e.x; g.z = e.z; g.w = e.w; } } return G; };
  const IN = new Map(), out = []; for (const e of pv.off) { const g = gapOf(e.x, e.z, e.d); if (g) { const q = IN.get(g) || { n: 0, d: 0, mv: new Set() }; q.n++; q.d = Math.max(q.d, e.d); q.mv.add(e.m.id); IN.set(g, q); } else out.push(e); }
  const G = groups(out).sort((a, b) => b.d - a.d), places = new Map(); for (const g of G) { const k = [...places.keys()].find(k => Math.hypot(k[0] - g.x, k[1] - g.z) < 25) || [g.x, g.z]; places.set(k, [...(places.get(k) || []), g]); }
  const text = (g) => `${loc(g.a)} ${g.m.id} ${g.m.icao} ${g.m.stand}: ${g.w} wheel ${r2(g.d)} m off at ${Math.round(g.x)}, ${Math.round(g.z)} (${g.n} samples)`; const P = [...places.values()].sort((a, b) => b.length - a.length), nIn = pv.off.length - out.length;
  X.pave = { n: pv.n, off: pv.off.length, elsewhere: out.length, max: r2(Math.max(0, ...out.map(e => e.d))), shoulder: pv.shoulder, places: P.map(L => ({ at: `${Math.round(L[0].x)}, ${Math.round(L[0].z)}`, passes: L.length, max: r2(L[0].d), wheel: L[0].w })), gaps: [...IN].map(([g, q]) => ({ at: g.name, n: q.n, max: r1(q.d), mv: q.mv.size })) };
  return [mkRow('pavement', 'nose and main wheels at 1 s on the drawn pavement, outside the known polygon gaps', '0 off', `${out.length} of ${pv.n} samples off, ${G.length} passes at ${P.length} places, farthest ${X.pave.max} m`, out.length === 0, { ex: [...P.map(L => text(L[0]) + (L.length > 1 ? `; ${L.length} passes here` : '')), ...G.slice(0, 40).map(text)] }),
    mkRow('paveGaps', `the same at the ${openGaps(pave, X.d.taxigraph).length} places where the pavement polygons stop short of a taxi centreline`, '0 off', `${nIn} samples: ${[...IN].map(([g, q]) => `${g.name} ${q.n}, up to ${r1(q.d)} m`).join('; ') || 'none'}`, nIn === 0)];
}
/** pushes along a lane: the whole outline on pavement */
function optionARow(X) {
  let nA = 0, off = 0, far = 0, np = 0; const ax = [], pave = X.C.pave;
  for (const m of X.D) { if (!m.q || !m.q[1].route.push.optionA) continue; nA++; const b = new Body(m.S); for (let t = m.t0; t <= m.q[0].t1; t += 1000) { const q = m.pose(t); b.set(q.x, q.z, q.hdg); np++; let o = false; for (const s of b.P) if (s.name !== 'engine') for (let i = 0; i < s.v.length; i += 2) if (!pave.paved(s.v[i], s.v[i + 1])) { const e = pave.dist(s.v[i], s.v[i + 1]); far = Math.max(far, e); if (e > 0.05) { off++; o = true; } } if (o && ax.length < 6 && !ax.some(x => x.startsWith(m.id))) ax.push(`${m.id} ${m.icao} ${m.stand} ${loc(t)}`); } }
  return [mkRow('optionA', 'pushes along a lane (option A): the whole planform on pavement', '0 outline points off', `${nA} pushes, ${off} points more than 5 cm off in ${np} poses, farthest ${r2(far)} m`, off === 0, { ex: ax })];
}

/** blocks: from the route's blocks and the trajectory's own stations, nose in to tail out + 5 s */
function blockRow(X) {
  const W = new Map(), TW = new Map(); const add = (Mp, k, a, b, id) => { let L = Mp.get(k); if (!L) Mp.set(k, L = []); L.push([a, b, id]); };
  for (const m of X.M) {
    const sh = m.shift, g = m.role === 'dep' ? m.q[1] : m.q[2], rt = g.route, p = perfOf(m.icao), tail = p.lenCm - p.noseGearCm, segs = g.segs;
    const when = (s) => { if (s <= segs[0].s0Cm) return segs[0].t0 + sh; let lo = 0, hi = segs.length - 1; if (s > segs[hi].s1Cm) return null; while (lo < hi) { const k = (lo + hi) >> 1; if (segs[k].s1Cm < s) lo = k + 1; else hi = k; } const q = segs[lo], T = q.t1 - q.t0; if (!T) return q.t0 + sh; const v = q.v0Cms / 1000, a = (q.s1Cm - q.s0Cm - v * T) / (T * T); let x = 0, y = T; for (let i = 0; i < 40 && y - x > 0.5; i++) { const k = (x + y) / 2; if (q.s0Cm + v * k + a * k * k < s) x = k; else y = k; } return q.t0 + y + sh; };
    const out = (s) => { const t = when(s); if (t != null) { let k = t; for (const q of segs) if (q.s0Cm === s && q.s1Cm === s) k = q.t1 + sh; return k; } const over = (s - rt.lenCm) / 100; return m.role === 'dep' ? m.roll + 1000 * Math.sqrt(2 * Math.max(0, over) / (p.aToCms2 / 100)) : m.t1; };
    for (const b of rt.blocks) { if (b.res === false || b.kind === 'rwy' || b.kind === 'endbox' || b.kind === 'clear') continue; const a = b.s0Cm === 0 && m.role === 'dep' ? m.t0 : when(b.s0Cm) == null ? null : out(b.s0Cm), e = out(b.s1Cm + tail) + 5000; if (a == null) continue;   // (standing with the nose gear on the edge is not inside)
      add(W, b.id, a, e, m.id); if (b.kind === 'link' && b.twoWay && b.dir) add(TW, b.link, a, e, m.id + (b.dir > 0 ? '+' : '-')); }
    if (m.role === 'dep') for (const id of rt.push.resources) add(W, id, m.t0, m.q[1].t0 + sh + 5000, m.id);
  }
  let n = 0, v = 0, big = 0, head = 0; const xs = [], pairs = new Set();
  for (const [k, L] of W) { L.sort((a, b) => a[0] - b[0]); n += L.length; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j][0] < L[i][1]; j++) { if (L[i][2] === L[j][2]) continue; const o = Math.min(L[i][1], L[j][1]) - L[j][0]; if (o < 20) continue; v++; big = Math.max(big, o); const q = L[i][2] + '|' + L[j][2]; if (!pairs.has(q)) { pairs.add(q); if (xs.length < 8) xs.push(`${k} ${loc(L[j][0])} ${L[i][2]} ${L[j][2]} ${r1(o / 1000)} s`); } } }
  for (const L of TW.values()) { L.sort((a, b) => a[0] - b[0]); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j][0] < L[i][1]; j++) if (L[i][2].slice(-1) !== L[j][2].slice(-1) && L[i][2].slice(0, -1) !== L[j][2].slice(0, -1) && Math.min(L[i][1], L[j][1]) - L[j][0] > 20) head++; }
  return [mkRow('blocks', 'one aircraft per block, junction box and one-at-a-time lane (nose in to tail out + 5 s); no head-on on a two-way lane', '0', `${v} overlaps of ${pairs.size} pairs in ${n} windows${v ? ', longest ' + r1(big / 1000) + ' s' : ''}; ${head} head-on`, v === 0 && head === 0, { ex: xs })];
}

/** landing roll, climb-out and attitude (review of 2026-12-22) */
function airRows(X) {
  const at = (m, t) => ({ ...m.pose(t) }), says = (m, s) => `${m.id} ${m.icao} ${m.stand} ${m.end}: ${s}`;
  // the largest rise above the lowest speed since touchdown, until taxi speed (12 m/s) or a stop
  const up = X.A.map(m => { const { t, v } = m.G; let lo = 1e9, r = 0; for (let i = 0; i < t.length; i++) { if (t[i] < m.td) continue; lo = Math.min(lo, v[i]); if (lo <= RULE.taxi.n + 0.06) break; r = Math.max(r, v[i] - lo); } return [r, m]; }).sort((a, b) => b[0] - a[0]), over = up.filter(e => e[0] > RULE.rollUp);
  // the climb-out: heights at one time after lift-off, and the vertical speed from 10 s after it to the fade
  const D = X.D.filter(m => m.lift != null && m.t1 > m.lift + RULE.climbAtS * 1000), y = D.map(m => at(m, m.lift + RULE.climbAtS * 1000).y), N = new Set(y.map(v => Math.round(v / 10))).size, vs = X.D.filter(m => m.lift != null).map(m => { let e = 1e9; for (let t = m.lift + 10000; t < m.t1; t += 5000) e = Math.min(e, m.pose(t).vs); return [e, m]; }).sort((a, b) => a[0] - b[0]);
  const app = X.A.map(m => { let e = 1e9; for (let t = m.t0; t < m.td; t += 2000) e = Math.min(e, m.pose(t).pitch); return [e, m]; }).sort((a, b) => a[0] - b[0]), pr = X.M.filter(m => m.pitchRate > RULE.pitchRate * 1.02 + 0.01).sort((a, b) => b.pitchRate - a.pitchRate);
  return [mkRow('rollUp', 'speed after touchdown never rises before taxi speed is reached', `<= ${RULE.rollUp} m/s`, `${over.length} of ${up.length} landings over, largest rise ${up[0] ? r2(up[0][0]) : 0} m/s`, over.length === 0, { ex: over.slice(0, 6).map(([r, m]) => says(m, `${r1(r)} m/s`)) }),
    mkRow('climb', `climb-out: different heights ${RULE.climbAtS} s after lift-off (rounded to 10 m), and no level flight`, `>= ${RULE.climbValues} values; climbs with >= ${RULE.climbVs} m/s`, `${N} values in ${D.length} departures, ${Math.round(Math.min(...y))}-${Math.round(Math.max(...y))} m; smallest climb rate ${vs[0] ? r1(vs[0][0]) : '-'} m/s`, N >= Math.min(RULE.climbValues, D.length) && vs.every(e => e[0] >= RULE.climbVs), { ex: vs.filter(e => e[0] < RULE.climbVs).slice(0, 6).map(([e, m]) => says(m, `${r1(e)} m/s`)) }),
    mkRow('approach', 'nose up on the whole approach', '> 0 deg', `${app.filter(e => e[0] <= 0).length} of ${app.length} below, smallest ${app[0] ? r1(app[0][0]) : '-'} deg, ${new Set(app.map(e => r1(e[0]))).size} values`, app.every(e => e[0] > 0), { ex: app.filter(e => e[0] <= 0).slice(0, 6).map(([e, m]) => says(m, `${r1(e)} deg`)) }),
    mkRow('pitchRate', 'pitch has no steps (0.05-0.1 s where it changes by more than 1.2 deg between two samples)', `<= ${RULE.pitchRate} deg/s`, `${pr.length} movements over, largest ${r2(Math.max(0, ...X.M.map(m => m.pitchRate || 0)))} deg/s`, pr.length === 0, { ex: pr.slice(0, 6).map(m => says(m, `${r1(m.pitchRate)} deg/s at ${locm(m.pitchT)}`)) })];
}

/** kinematics from scanMover (V2, V7) */
function kinRows(X) {
  const { M, D } = X, k = X.C.kin, f = (key) => (X.ex[key] || []), show = (key, n = 6) => f(key).slice(0, n).map(e => ({ ...e, s0: undefined })), fine = M.some(m => m.leap); const rows = [], row = (...a) => rows.push(mkRow(...a));
  row('steps', 'no point moves farther than its own speed allows (0.5 s steps; height too)', '<= v dt + 0.1 m', `${f('step').length} movements, largest excess ${r2(Math.max(0, k.stepMax))} m in ${k.n} steps`, f('step').length === 0, { ex: show('step') });
  row('accel', 'accelerations inside the caps of s.4.4 (taxi +1.0 / -1.5, roll 2.0 / 1.7, push 0.3 m/s2)', '0 over', `${f('acc').length} movements over; taxi and push at most ${r2(k.accMax)} m/s2`, f('acc').length === 0, { ex: show('acc') });
  row('speeds', 'speeds inside the limit of the lane (12 / 10, 7, 3 m/s; push 1.2)', '0 over', `${f('speed').length} movements over`, f('speed').length === 0, { ex: show('speed') });
  row('radius', 'turn radius of the main gear', '>= 0.27 x wheelbase', `${f('radius').length} movements below; smallest taxi ${r1(k.taxiR.min)} m, push ${r1(k.pushR.min)} m`, f('radius').length === 0, { ex: show('radius') });
  row('yaw', 'yaw rate', `<= ${RULE.yawMax} deg/s`, `${f('yaw').length} movements over, largest ${r1(k.yawMax)} deg/s, ${M.filter(m => m.yaw > 12).length} movements above 12`, f('yaw').length === 0, { ex: show('yaw') });
  rows.push(...airRows(X));
  if (fine) {
    const top = (key) => M.filter(m => m[key] && m[key][0] > 0).sort((a, b) => b[key][0] - a[key][0]), txt = (m, key, u) => { const e = m[key]; return `${m.id} ${m.icao} ${m.role} ${m.stand} ${locm(e[1])}: ${r2(e[0])} ${u} (${e[2]}, ${r1(e[3])} m/s)`; };
    const over = (key, lim) => M.filter(m => m[key] && m[key][0] > lim).length, big = (key) => { const m = top(key)[0]; return m ? r2(m[key][0]) : 0; };
    row('leap', 'no jump in any direction: second difference of the reference point and the main gear at 0.1 s', `<= ${RULE.leapM} m`, `${over('leap', RULE.leapM)} movements over, largest ${big('leap')} m in ${k.fine} samples`, over('leap', RULE.leapM) === 0, { ex: top('leap').slice(0, 6).map(m => txt(m, 'leap', 'm')) });
    row('noseLeap', 'the same for the drawn nose gear', `<= ${RULE.leapM} m`, `${over('nose', RULE.leapM)} of ${M.length} movements over, largest ${big('nose')} m (its speed changes by ${r1(10 * big('nose'))} m/s within 0.1 s)`, over('nose', RULE.leapM) === 0, { ex: top('nose').slice(0, 6).map(m => txt(m, 'nose', 'm')) });
    row('yawStep', 'change of the yaw rate on the ground per 0.1 s (inferred limit)', `<= ${RULE.yawStep} deg/s`, `${over('yawStep', RULE.yawStep)} of ${M.length} movements over, p50 / max of their largest ${r1(Q(M.map(m => m.yawStep[0]), 0.5))} / ${r1(big('yawStep'))} deg/s`, over('yawStep', RULE.yawStep) === 0, { ex: top('yawStep').slice(0, 6).map(m => txt(m, 'yawStep', 'deg/s per 0.1 s')) });
    row('steerRate', 'turning rate of the nose wheel (inferred limit)', `<= ${RULE.steerRate} deg/s`, `${over('steer', RULE.steerRate)} of ${M.length} movements over, p50 / max of their largest ${Math.round(Q(M.map(m => m.steer[0]), 0.5))} / ${Math.round(big('steer'))} deg/s`, over('steer', RULE.steerRate) === 0, { ex: top('steer').slice(0, 6).map(m => txt(m, 'steer', 'deg/s') + `, wheel ${r1(m.steer[4])} to ${r1(m.steer[5])} deg`) });
    row('bodySwing', 'no swing of the body that its path does not ask for: against a turn, without one, or farther than it (inferred limit)', `<= ${RULE.swingDeg} deg`, `${over('swing', RULE.swingDeg)} of ${M.length} movements over, largest ${r1(big('swing'))} deg`, over('swing', RULE.swingDeg) === 0, { ex: top('swing').slice(0, 6).map(m => `${m.id} ${m.icao} ${m.role} ${m.stand} ${loc(m.swing[1])}-${loc(m.swing[2])}: ${r1(m.swing[0])} deg more than its path gives reason for, in a turn of ${r1(m.swing[3])} deg`) });
    row('mainSlip', 'sideways slip of the main gear: its way over the ground against the body axis', 'reported', `p50 / p90 / max of the movements ${[0.5, 0.9, 1].map(p => r1(Q(M.map(m => m.slip[0]), p))).join(' / ')} deg, ${over('slip', 5)} above 5 deg`, null, { ex: top('slip').slice(0, 6).map(m => txt(m, 'slip', 'deg')) });
    X.motion = { leap: big('leap'), nose: [over('nose', RULE.leapM), big('nose')], yawStep: [over('yawStep', RULE.yawStep), r1(big('yawStep'))], steer: [over('steer', RULE.steerRate), Math.round(big('steer'))], swing: [over('swing', RULE.swingDeg), r1(big('swing'))], slip: [over('slip', 5), r1(big('slip'))] };
  }
  const push = D.map(m => m.pushR).filter(x => x != null), odd = D.filter(m => m.turn > 150 || (m.pushR ?? 99) < RULE.rMin * m.S.wb * 1.05).sort((a, b) => b.turn - a.turn), P = X.push = { n: D.length, len: [Q(D.map(m => m.pushLen), 0.5), Q(D.map(m => m.pushLen), 1)].map(r1), turn: [Q(D.map(m => m.turn), 0.5), Q(D.map(m => m.turn), 1)].map(r1), rMin: r1(Math.min(...push)), long: D.filter(m => m.pushLen > 150).length };
  row('pushes', 'pushes that turn more than 150 deg in all, or at the tightest radius', 'reported', `${odd.length} of ${D.length}; turned ${P.turn.join(' (median), ')} deg (largest); length ${P.len.join(' (median), ')} m (longest), ${P.long} above 150 m`, null, { ex: odd.slice(0, 8).map(m => `${m.id} ${m.icao} ${m.stand} > ${m.end} ${loc(m.t0)}: turned ${Math.round(m.turn)} deg (net ${Math.round(Math.abs(m.net))}), tightest ${r1(m.pushR)} m, ${Math.round(m.pushLen)} m long`) });
  return rows;
}
/** contacts, clearances, following, queues */
function pairRows(X) {
  const { M, C, occ, stands } = X, rows = [], row = (...a) => rows.push(mkRow(...a));
  const follow = new Map(); C.each = (k, t, act, bodyAt) => { if (act.length < 2) return; for (const A1 of act) { const a = bodyAt(A1, k); const vi = A1.G.v[Math.round((t - A1.G.t[0]) / 1000)]; if (!(vi > RULE.followMs)) continue; for (const B1 of act) { if (B1 === A1) continue; const b = bodyAt(B1, k); const dx = b.tailx - a.tipx, dz = b.tailz - a.tipz; const f = dx * a.fx + dz * a.fz; if (f < 0 || f > 120) continue; const l = dx * -a.fz + dz * a.fx; if (Math.abs(l) > 8 || a.fx * b.fx + a.fz * b.fz < 0.86) continue; const vb = B1.G.v[Math.round((t - B1.G.t[0]) / 1000)]; if (!(vb > RULE.followMs)) continue; const key = A1.id + '|' + B1.id, e = follow.get(key); if (!e || f < e.f) follow.set(key, { f, t, A: A1, B: B1, vA: vi, vB: vb, s: (e ? e.s : 0) + (f < RULE.followM ? 1 : 0) }); else if (f < RULE.followM) e.s++; } } };
  const parked = new Map([...occ].map(([s, L]) => [s, L.map(v => ({ ...v, b: Math.min(v.b, 1e18) }))])); const tc0 = performance.now(); const P = contacts(M, parked, C, 10); X.contactMs = Math.round(performance.now() - tc0);
  const nm = (m) => (m.static ? `${m.icao} parked ${m.stand}` : `${m.id} ${m.icao} ${m.role} ${m.stand}`); const phaseAt = (m, t) => (m.static ? 'parked' : m.pose(Math.max(m.g0, Math.min(m.g1, t))).phase); const des = (e) => ({ t: locm(e.t), a: nm(e.A), b: nm(e.B), min: r2(e.min), contactS: r1(e.s0), under3S: r1(e.s3), parts: e.parts, phases: `${phaseAt(e.A, e.t)} / ${phaseAt(e.B, e.t)}`, at: (() => { const q = e.A.pose(Math.max(e.A.g0, Math.min(e.A.g1, e.t))); return `${Math.round(q.x)}, ${Math.round(q.z)}`; })() });
  P.sort((a, b) => a.min - b.min); const mm = P.filter(e => e.kind === 'mm'), mp = P.filter(e => e.kind === 'mp'); const le = (L, x) => L.filter(e => e.min <= x); X.pairs = { contact: { mm: le(mm, 0).length, mp: le(mp, 0).length }, u3: { mm: le(mm, 3).length, mp: le(mp, 3).length }, u10: { mm: mm.length, mp: mp.length }, minMM: mm[0] ? r2(mm[0].min) : null, minMP: mp[0] ? r2(mp[0].min) : null };
  row('contact', 'no contact between two aircraft (drawn planforms, down to 0.1 s)', '0 moving / moving, 0 moving / parked', `${le(mm, 0).length} / ${le(mp, 0).length}`, le(P, 0).length === 0, { ex: le(P, 0).map(des) });
  row('under3', 'pairs under 3 m', 'reported', `${le(mm, 3).length} moving / moving, ${le(mp, 3).length} moving / parked`, null, { ex: le(P, 3).filter(e => e.min > 0).slice(0, 12).map(des) });
  row('taxisep', 'two moving aircraft', `>= ${RULE.taxiSepM} m`, `${mm.length} pairs under 10 m, smallest ${mm[0] ? r2(mm[0].min) + ' m' : '-'}`, mm.length === 0, { ex: mm.filter(e => e.min > 0).slice(0, 12).map(des) });
  { // stopped against stopped
    const q = mm.filter(e => { if (e.min > 0) return false; const f = (m) => m.pose(Math.max(m.g0, Math.min(m.g1, e.t))).gs === 0; return f(e.A) && f(e.B); }); row('queue', 'two standing aircraft never overlap', '0', q.length, q.length === 0, { ex: q.map(des) }); }
  { // wing tip against parked aircraft: the clearance class of the wider one; stands that are closer than that to begin with are set apart
    const lim = (e) => (Math.max(e.A.S.span, e.B.S.span) >= 36 ? RULE.wingM.D : RULE.wingM.C); const memo = new Map(); const still = (e) => { const s = stands.get(e.A.stand), k = e.A.stand + '|' + e.A.icao + '|' + e.B.stand + '|' + e.B.icao; if (!memo.has(k)) memo.set(k, gap(new Body(e.A.S).set(s.nose[0], s.nose[1], s.hdg), e.B.body, 40)); return memo.get(k); };
    const v = mp.filter(e => e.min < lim(e)), tight = v.filter(e => TIGHT.has([e.A.stand, e.B.stand].sort((a, b) => parseInt(a) - parseInt(b) || (a < b ? -1 : 1)).join('|'))), open = v.filter(e => !tight.includes(e)); X.wing = { under: v.length, tight: tight.length, open: open.length };
    row('wing', 'moving against parked aircraft (MH 5001-2021 table 4.9.5)', '>= 4.5 m (span < 36 m) / 7.5 m, but for the 25 stand pairs built closer', `${v.length} passes closer, ${tight.length} of them at the 25 pairs (smallest ${tight[0] ? r2(tight[0].min) : '-'} m); ${open.length} elsewhere${open[0] ? ', smallest ' + r2(open[0].min) + ' m, stands ' + [...new Set(open.map(e => e.A.stand + ' beside ' + e.B.stand))].join(', ') : ''}`, open.length === 0, { ex: open.slice(0, 60).map(e => ({ ...des(e), parkedGap: r2(still(e)) })) }); }
  { const F = [...follow.values()].filter(e => e.f < RULE.followM).sort((a, b) => a.f - b.f); X.follow = { n: follow.size, under: F.length, min: F[0] ? r1(F[0].f) : null }; row('follow', 'following gap, nose tip to tail, both faster than 2 m/s', `>= ${RULE.followM} m`, `${F.length} of ${follow.size} pairs closer, smallest ${F[0] ? r1(F[0].f) + ' m' : '-'}; ${F.filter(e => e.f < RULE.followLawM).length} under ${RULE.followLawM} m`, F.length === 0, { ex: F.slice(0, 8).map(e => ({ t: loc(e.t), follower: nm(e.A), leader: nm(e.B), gap: r1(e.f), v: `${r1(e.vA)} / ${r1(e.vB)} m/s`, seconds: e.s })) }); }
  return rows;
}
/** runway direction, low visibility, the closure window */
function ruleRows(X) {
  const { M, A, C, sc, sim, d, t0, t1, latest, lanes } = X, rows = [], row = (...a) => rows.push(mkRow(...a)), inC = (t) => X.closed.some(w => t >= w[0] && t < w[1]);
  // direction: the ends in use against R(t), and the tail wind of every movement from the raw reports
  { let bad = 0, late = 0, tail = [], sw = []; const dx = []; let prevDir = null; for (let t = t0; t < t1; t += MIN) { const q = sim.runway(t); if (prevDir && q.dir !== prevDir) sw.push(flip(x => sim.runway(x).dir, t - MIN, t)); prevDir = q.dir; }
    for (const m of M) { const t = m.role === 'arr' ? m.td : m.roll; const q = sim.runway(t); const set = m.role === 'arr' ? q.arr : q.dep; if (!set.includes(m.end) && !(inC(t))) { const s = sw.filter(x => x <= t).pop(); if (s && t - s <= 20 * MIN) late++; else { bad++; if (dx.length < 6) dx.push(`${m.id} ${m.end} at ${loc(t)}, in use ${set.join()}`); } } const r = latest(t); if (r && r.w.dir != null) { const h = m.end[0] === '1' ? 177.34 : 357.34; const tw = -r.w.ms * Math.cos((r.w.dir - h) * RAD); tail.push(tw); } }
    X.switches = sw.map(loc); row('direction', 'landing and take-off ends follow R(t); up to 20 min after a switch the old ends may finish', '0 others', `${bad} others, ${late} on the old end after ${sw.length} switch${sw.length === 1 ? '' : 'es'}; largest tail wind ${r1(Math.max(0, ...tail))} m/s, ${tail.filter(x => x > 5.15).length} movements above 10 kt`, bad === 0, { ex: dx });
    // low visibility: RVR of the landing end, else the visibility, from the newest report that has reached the simulator
    const low = (t) => lowAt(X, t); const td = A.filter(m => low(m.td)); let wins = [], cur = null; for (let t = t0; t < t1; t += MIN) { if (low(t)) { if (!cur) wins.push(cur = [t, t]); cur[1] = t + MIN; } else cur = null; }
    if (wins.length) { const late = td.filter(m => low(m.t0)), committed = late.filter(m => !low(m.rec.tc)); X.lowvis = { windows: wins.map(w => w.map(loc).join('-')), landings: td.length, finals: late.length, decided: committed.length, diverted: st0(sim) }; row('lowvis', 'no final (12 km) begins while the newest report is below 550 m RVR / visibility', '0', `${wins.map(w => w.map(x => loc(x).slice(0, 5)).join('-')).join(', ')}: ${late.length} finals begin (${committed.length} of them decided before the report arrived), ${td.length} landings in all, diverted ${st0(sim)}`, late.length === 0, { ex: late.slice(0, 12).map(m => `${m.id} ${m.end} touchdown ${loc(m.td)}, final from ${loc(m.t0)}`) }); }
    function st0(s) { return s.stats().diverted; } }
  // closure window: closed lanes, crossings, runway
  { const tw = sc.notams.find(n => n.kind === 'twy_closed' && n.target.routesVariant); const V = tw && d.routes.variants[tw.target.routesVariant]; if (V) { const inW = (t) => tw.windows.some(w => t >= w[0] && t < w[1]); const closed = new Set(V.closedLinks); let onC = 0, before = 0, cross = 0, started = 0, on18 = 0; const xx = []; for (const m of M) { const T = m.role === 'dep' ? m.t0 : m.td; const st = inW(T); if (st) started++; let hit = 0, i0 = null; for (let i = 0; i < m.G.t.length; i += 2) { if (!inW(m.G.t[i])) continue; const a = m.G.h[i] * RAD; const near = lanes.near(m.G.x[i], m.G.z[i], 3); if (near.length && near.every(e => { const l = Math.hypot(e[2] - e[0], e[3] - e[1]) || 1; return closed.has(e[4].id) && Math.abs(((e[2] - e[0]) * Math.sin(a) - (e[3] - e[1]) * Math.cos(a)) / l) > 0.8; })) { hit++; i0 = i0 ?? i; } } if (hit > 3) { if (st) { onC++; if (xx.length < 6) xx.push(`${m.id} ${m.role} ${m.stand} ${loc(m.G.t[i0])}: ${hit * 2} s on closed lanes`); } else before++; }
        for (const s of m.strip) if (s.rw === '18L/36R' && inC(s.a) && (inW(T))) { if (s.use !== 'cross') on18++; else { const g = m.G, i = Math.floor((s.i0 + s.i1) / 2); const R = C.axes.find(r => r.id === s.rw), q = R.s(g.x[i], g.z[i]); const refs = lanes.near(g.x[i], g.z[i], 25).map(e => e[4].ref); if (!refs.some(r => r === 'H4' || r === 'H7')) { cross++; if (xx.length < 8) xx.push(`${m.id} crosses 18L/36R at ${Math.round(q)} m (${[...new Set(refs)].join()})`); } } } }
      X.closure = { started, onC, before, cross, on18 }; row('closure', 'F4551 / F4552: nobody on closed lanes, 18L/36R crossed only at H4 / H7 and used by nobody', '0 of the movements that start in the window', `${started} movements start in the window: ${onC} on closed lanes, ${cross} other crossings, ${on18} on the closed runway; ${before} that started earlier finish on a closed lane`, onC + cross + on18 === 0, { ex: xx }); } }
  return rows;
}

// ================================================================================================ one day
function hold(lat) { return Math.abs(Math.abs(lat) - RULE.holdM) < 9; }
/** the lists a scan writes to: C.bad(kind, movement, t, text) keeps one entry per movement and text (numbers apart), with its count */
function newScan(d, t0, ex, o = {}) {
  const lanes = o.lanes || laneIndex(d.taxigraph), hdg = new Map(d.stands.stands.map(s => [s.name, s.hdg]));
  return { t0, axes: runwayAxes(d.airport), pave: o.pave || makePave(d), pv: { n: 0, off: [], shoulder: 0 }, kin: newKin(), join: { pos: -1e9, hdg: 0, y: -1e9, att: 0, conf: 0 }, nJoin: 0, lanes, laneLimit: lanes.limit, standHdg: (s) => hdg.get(s) ?? null,
    bad: (k, m, t, s) => { const L = ex[k] || (ex[k] = []), s0 = s.replace(/[\d.-]+/g, ''), u = L.find(e => e.id === m.id && e.s0 === s0); if (u) { u.n++; return; } L.push({ id: m.id, icao: m.icao, stand: m.stand, end: m.end, t: locm(t), what: s, n: 1, s0 }); } };
}
/** who stands where from when to when: the parked aircraft of the first state, then the events */
function occupancy(X) {
  const { sim, t0, t1, byId, stands } = X, occ = new Map(), put = (s, v) => { if (!occ.has(s)) occ.set(s, []); occ.get(s).push(v); }, last = (e) => (occ.get(e.stand) || []).filter(q => q.af === e.data.af).pop(); let n = 0; const lost = [];
  for (const a of sim.stateAt(t0).aircraft) if (a.phase === 'gate' || a.phase === 'parked') put(a.stand, { id: n++, a: t0, b: 1e18, af: a.id, icao: a.icao, x: a.x, z: a.z, hdg: a.hdg, night: true });
  const E = sim.events(t0 - 1, t1); for (const e of E) { if (e.kind === 'onblock') { const s = stands.get(e.stand); put(e.stand, { id: n++, a: e.t, b: 1e18, af: e.data.af, icao: e.data.icao, x: s.nose[0], z: s.nose[1], hdg: s.hdg, mv: e.mv }); } else if (e.kind === 'pushstart') { const v = last(e); if (v) { v.b = e.t; v.dep = e.mv; } else lost.push(`${e.mv} ${e.stand} ${loc(e.t)}: a push from a stand without an aircraft`); } else if (e.kind === 'pushend') { const v = last(e); if (v) v.clear = e.t; } }
  const V = []; for (const [s, L] of occ) { L.sort((a, b) => a.a - b.a); for (const v of L) { v.end = v.clear ?? (v.dep && byId.get(v.dep) ? byId.get(v.dep).rec.pushEnd : t1 + H); V.push([s, v]); } }
  return Object.assign(X, { E, occ, V, lost });
}
const pushRow = (X) => [mkRow('push', 'every push starts at an occupied stand', '0', X.lost.length, X.lost.length === 0, { ex: X.lost.slice(0, 8) })];
const occ0 = (X) => [...X.occ.values()].flat();
/** the context of a day (or of its first hours) from a committed simulator */
function contextOf(name, sc, sim, t1, { fine = true, whole = true } = {}) {
  const d = data(), plan = sc.plan, ex = {}, C = newScan(d, plan.t0, ex); const M = sim.records().filter(r => !r.gone && r.t1 <= (whole ? Infinity : t1)).map(r => scanMover(moverOf(sim, r), C, { fine }));
  const X = { name, sc, plan, sim, d, t0: plan.t0, t1, C, ex, M, lanes: C.lanes, whole, priv: sc.local, stands: new Map(d.stands.stands.map(s => [s.name, s])), closed: sc.notams.filter(n => n.kind === 'rwy_closed' && n.target.runway === '18L/36R').flatMap(n => n.windows), latest: reportsOf(sc, plan.t0) }; return occupancy(withMovers(X, M));
}
const withMovers = (X, M) => ({ ...X, M, byId: new Map(M.map(m => [m.id, m])), A: M.filter(m => m.role === 'arr').sort((a, b) => a.td - b.td), D: M.filter(m => m.role === 'dep').sort((a, b) => a.roll - b.roll) });

export function runDay(name, opt = {}) {
  const T00 = performance.now(); const sc = scenario(name); if (!sc) return { name, label: SCENARIOS[name].label, skipped: 'the local tables (refs/cache/observed_elsewhere) are not here', rows: [] };
  const priv = sc.local, plan = sc.plan, t0 = plan.t0, t1 = plan.t1, rows = [], agg = { name, label: sc.label, test: sc.test, planHash: priv ? null : plan.hash }, ms = agg.parts = {}; const time = (k, f) => { const a = performance.now(), r = f(); ms[k] = Math.round(performance.now() - a); return r; };
  const sim = sc.sim({ params: { trajCache: 4000 } }); const c0 = time('commit', () => sim.commitUntil(t1)); const hashes = sim.hashes(); agg.commitMs = ms.commit; agg.commit = priv ? null : hashes.commit;
  const X = time('scan', () => contextOf(name, sc, sim, t1, { fine: !opt.quick })), { C, M, A, D } = X;
  const dr = drawnRow(X); if (!c0.done) dr[0].status = 'fail'; rows.push(...dr, ...time('open', () => leftOutRow(X)), ...outlineRow(X), ...pushRow(X));
  rows.push(...time('states', () => presenceRow(X, opt.quick ? { stepMs: 19937 } : {})));
  if (!opt.quick) time('joins', () => {   // where one part of a movement ends and the next begins, stateAt itself; elsewhere the pose it draws (the row 'state' says they are the same)
    for (const m of M) { const at = (t) => sim.stateAt(t).aircraft.find(a => a.id === m.af), ends = new Set([m.t0, m.q[0].t1, m.q[1].t1, m.t1]); checkJoins(m, C, (t) => (ends.has(t) || ends.has(t + 1) ? at(t) : { ...m.pose(t) })); jump(m, m.role === 'dep' ? m.t0 : m.t1, C, at, m.role === 'dep' ? 'parked -> push' : 'taxi -> on block'); }
    const J = C.join, bad = X.ex.jump || []; rows.push(mkRow('joins', 'every phase change found to 1 ms: no jump in position, heading or height', `<= v dt + ${RULE.stepTolM} m, ${RULE.hdgStep} deg, 0.05 m`, `${C.nJoin} changes: ${r2(Math.max(0, J.pos))} m, ${r2(J.hdg)} deg, height ${r2(Math.max(0, J.y))} m, pitch ${r2(J.att)} deg, gear / flaps / spoilers ${r2(J.conf)}`, bad.length === 0 && J.att < 0.1 && J.conf < 0.02, { ex: bad.slice(0, 6).map(e => ({ ...e, s0: undefined })) })); });
  const RW = time('runway', () => runwayRules(M, A, D, C, sim)), WC = time('waits', () => waits(M, A, D, C, sim, RW, plan, X.d)); X.why = WC.why;
  rows.push(...hourRows(X), ...nightRow(X), ...standRow(X), ...adjacentRow(X), ...capacityRow(X), ...bridgeRow(X), ...time('pairs', () => pairRows(X)), ...time('blocks', () => blockRow(X)), ...RW.rows.map(r => mkRow(...r)), ...ruleRows(X), ...paveRows(X), ...optionARow(X), ...kinRows(X), ...WC.rows.map(r => mkRow(...r)));
  Object.assign(agg, { hours: X.hours, target: X.target, conv: X.conv, hourOut: X.hourOut, occ: X.series, cap: X.cap, gaps: X.gaps, pairs: X.pairs, wing: X.wing, follow: X.follow, rwy: RW.agg, switches: X.switches, lowvis: X.lowvis, closure: X.closure, pave: priv ? { ...X.pave, places: [] } : X.pave, push: X.push, motion: X.motion, waits: WC.agg, nLeftOut: X.leftOut.length, spans: X.spans, adjacent: priv ? { ...X.adjacent, exClose: [] } : X.adjacent });
  if (!priv) { agg.long = WC.long; agg.night = X.night; agg.diverted = X.diverted; agg.leftOut = X.leftOut; } agg.ground = []; for (let t = t0; t < t1; t += 10 * MIN) agg.ground.push(M.filter(m => m.g0 <= t && t < m.g1).length);

  // ---- determinism
  if (!opt.quick && !opt.once) rows.push(...time('second', () => sameRow(sim, sc.sim({ fresh: true }), t0, t1)));
  // ---- cost of a state
  { let tb = t0, nb = 0; for (let t = t0; t < t1; t += MIN) { const n = M.filter(m => m.t0 <= t && t < m.t1).length; if (n > nb) { nb = n; tb = t; } } const L = []; for (let i = 0; i < 60; i++) { const a = performance.now(); sim.stateAt(tb + i * 37); L.push(performance.now() - a); } agg.stateMs = r2(Q(L, 0.5)); rows.push(mkRow('stateCost', 'stateAt with the most aircraft on the move', `<= ${RULE.costStateMs} ms`, `${r2(Q(L, 0.5))} ms (median of 60 at ${loc(tb)}), ${r2(X.states.ms / X.states.n)} ms mean of the day`, Q(L, 0.5) <= RULE.costStateMs)); }
  if (priv) for (const r of rows) delete r.ex; for (const r of rows) if (r.status === 'fail' && KNOWN[r.id]) { r.status = 'known'; r.why = KNOWN[r.id]; } agg.ms = Math.round(performance.now() - T00); return { name, label: sc.label, local: priv, rows, agg };
}
/** a second simulator (not committed yet) against the first: the hashes, and the states of 50 instants, forwards and backwards */
function sameRow(sim, b, t0, t1) {
  const T = [...Array(50)].map((_, i) => t0 + Math.round((i + 0.37) * (t1 - t0) / 50) + i * 211).filter(t => t < t1), f = (x) => (typeof x === 'number' ? x.toFixed(4) : String(x));
  const hs = (s, t) => { const q = s.stateAt(t), h = crypto.createHash('sha1'); for (const a of q.aircraft) h.update([a.id, a.mv, a.phase, a.stand, a.x, a.z, a.y, a.hdg, a.gs, a.pitch].map(f).join()); for (const [k, v] of [...q.stands].sort((a, b) => (a[0] < b[0] ? -1 : 1))) h.update([k, v.af, v.state, v.since, v.service, v.tDock, v.tUndock, v.tPush].map(f).join()); h.update(q.runway.dir + q.runway.arr + q.runway.dep); return h.digest('hex'); };
  const w = [1, 2].map(k => t0 + Math.round(k * (t1 - t0) / 3)); let bad = 0; for (const j of [w[0], w[1], t1]) { b.commitUntil(j); for (const t of T) if (t <= j && t > j - (t1 - t0) / 3 && hs(b, t) !== hs(sim, t)) bad++; }
  const same = JSON.stringify(b.hashes()) === JSON.stringify(sim.hashes()), back = T.reverse().filter(t => hs(b, t) !== hs(sim, t)).length;
  return [mkRow('same', 'a second run with its own router, in three jumps, and scrubbed backwards', 'same plan hash, commit hash and 50 state hashes', `${same ? 'hashes equal' : 'HASHES DIFFER'}, ${bad} states differ forwards, ${back} backwards`, same && !bad && !back)];
}
// ================================================================================================ runway rules
function runwayRules(M, A, D, C, sim) {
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
  rows.push(['runway', 'never two aircraft inside one runway strip, but for the crossing rules of s.4.6', '0 incursions', `${n('inc')} in ${A.length} landings, ${D.length} take-offs, ${cross.length} crossings`, n('inc') === 0, { ex: (X.inc || []).slice(0, 8) }]);
  rows.push(['crossing', 'crossing: clear 10 s before the next threshold time; behind a landing only when it has passed, or 20 s after its threshold beyond its exit', '0', n('cross'), n('cross') === 0, { ex: (X.cross || []).slice(0, 8) }]);
  // parallel landing
  for (const m of D) for (const a of A) if (a.R !== m.R && m.roll > a.td - RULE.parS[0] * 1000 + 20 && m.roll < a.td + RULE.parS[1] * 1000 - 20) say('par', `${nmt(m)} rolls ${loc(m.roll)}, ${r2((a.td - m.roll) / 1000)} s before ${nmt(a)} touches down`);
  rows.push(['parallel', 'no roll start from 40 s before to 10 s after a touchdown on the parallel runway', '0', n('par'), n('par') === 0, { ex: (X.par || []).slice(0, 6) }]);
  // spacing at the threshold and in trail
  const gapT = [], gapM = []; let trailMin = 1e9; for (let i = 1; i < A.length; i++) { let j = i - 1; while (j >= 0 && A[j].R !== A[i].R) j--; if (j < 0) continue; const p = A[j], q = A[i]; if (q.thr - p.thr > 10 * 60000) continue; gapT.push(q.thr - p.thr); if (p.end !== q.end) continue; const d = q.thrS - poseS(q, Math.max(q.t0, p.thr)).tip; const far = p.thr < q.t0; const need = Math.max(RULE.thrSepM, 1852 * (p.heavy ? (q.heavy ? RULE.wakeNM.HH : q.wake === 'L' ? RULE.wakeNM.HL : RULE.wakeNM.HM) : q.wake === 'L' && p.wake === 'M' ? RULE.wakeNM.ML : 0)); if (!far) gapM.push(d); if (!far && d < need - 30) say('sep', `${nmt(q)} is ${Math.round(d)} m out when ${nmt(p)} crosses the threshold ${loc(p.thr)}, minimum ${Math.round(need)} m`);
    for (let t = Math.max(p.t0, q.t0); t <= p.thr; t += 5000) { const a = poseS(p, t), b = poseS(q, t), s = a.tip - b.tip; trailMin = Math.min(trailMin, s); if (s < RULE.inTrailM - 30 && Math.abs(a.y - b.y) < RULE.inTrailV) { say('trail', `${nmt(q)} ${Math.round(s)} m behind ${nmt(p)} at ${loc(t)}`); break; } } }
  rows.push(['spacing', 'landings at the threshold: 5 km or the wake minimum (heavy ahead: 5 NM, heavy behind heavy 4 NM)', '100 %', `${n('sep')} of ${gapM.length} pairs closer, smallest ${Math.round(Math.min(...gapM))} m; ${Math.round(Math.min(...gapT) / 1000)} s apart at least`, n('sep') === 0, { ex: (X.sep || []).slice(0, 6) }]);
  rows.push(['trail', 'landings in trail on the drawn final: 2.5 NM or 1,000 ft', '0', `${n('trail')}, smallest ${trailMin < 1e9 ? Math.round(trailMin) + ' m' : '-'}`, n('trail') === 0, { ex: (X.trail || []).slice(0, 6) }]);
  const roll = [], opp = [], hh = []; let hKm = 1e9; for (let i = 1; i < D.length; i++) { let j = i - 1; while (j >= 0 && D[j].R !== D[i].R) j--; if (j < 0) continue; const p = D[j], q = D[i], g = q.roll - p.roll; roll.push(g); const need = p.heavy && !q.heavy ? RULE.depHeavyS : RULE.depS; if (p.heavy && q.heavy && g < RULE.depHeavyS * 1000) { hh.push(g); for (let t = q.lift; t < Math.min(p.t1, q.t1); t += 2000) { const a = p.pose(t), ax = a.x, az = a.z, ay = a.y, b = q.pose(t); hKm = Math.min(hKm, Math.hypot(ax - b.x, az - b.z, ay - b.y) / 1000); } } if (g < need * 1000 - 20) say('dep', `${nmt(q)} rolls ${Math.round(g / 1000)} s after ${nmt(p)} ${loc(p.roll)}`);
    if (p.end !== q.end && g < 15 * 60000) { const a = p.pose(Math.min(p.t1, q.enter)), b = q.pose(q.enter); const s = { t: loc(q.roll), first: nmt(p), second: nmt(q), rollGapS: Math.round(g / 1000), enterAfterFarS: Math.round((q.enter - p.far) / 1000), atEntry: `${Math.round(Math.hypot(a.x - b.x, a.z - b.z))} m away, ${Math.round(a.y - 2.5)} m high` }; opp.push(s); if (q.enter < p.far) say('opp', s); } }
  rows.push(['wakeDep', 'take-offs: 60 s apart, a lighter one 120 s behind a heavy', '100 %', `${n('dep')} of ${roll.length} pairs closer, smallest ${Math.round(Math.min(...roll) / 1000)} s`, n('dep') === 0, { ex: (X.dep || []).slice(0, 6) }]);
  rows.push(['wakeHeavy', 'take-offs of a heavy behind a heavy', 'reported', hh.length ? `${hh.length} under 120 s, smallest ${Math.round(Math.min(...hh) / 1000)} s; never closer than ${r2(hKm)} km once both fly` : '0 under 120 s', null, { changed: 'design s.4.6: 120 s behind any heavy. Lead decision 2026-12-21: information unless a time minimum is found; the scheduler package read CCAR-93TM-R5 (art. 248: none; art. 254: 7.4 km by radar), schedule.md s.9' }]); agg.heavy = { n: hh.length, min: hh.length ? Math.round(Math.min(...hh) / 1000) : null, km: hh.length ? r2(hKm) : null };
  rows.push(['opposite', 'take-off against the last one in the other direction: enters the strip only after that one has passed over this end', '0 head-on', `${n('opp')} head-on of ${opp.length} changes of direction${opp.length ? ', roll starts ' + Math.min(...opp.map(o => o.rollGapS)) + ' s apart at least' : ''}`, n('opp') === 0, { ex: opp.slice(0, 6) }]); agg.opposite = opp.length;
  // flow corridors
  const side = (e, r) => ((e[0] === '1') === (r === 'arr') ? 'N' : 'S'); const seg = [...A.map(m => [side(m.end, 'arr'), 'in', m.t0, m.thr, m]), ...D.map(m => [side(m.end, 'dep'), 'out', m.lift, m.t1, m])]; let near = 1e9; const inn = seg.filter(s => s[1] === 'in'), outg = seg.filter(s => s[1] === 'out'); for (const a of inn) for (const b of outg) { if (a[0] !== b[0]) continue; const g = Math.max(a[2] - b[3], b[2] - a[3]); if (g < near) near = g; if (g < 0) say('corr', `${nmt(a[4])} inbound ${loc(a[2])}-${loc(a[3])}, ${nmt(b[4])} outbound ${loc(b[2])}-${loc(b[3])}`); else if (g < RULE.corridorS * 1000 - 45000) say('corr2', ''); }
  rows.push(['corridor', 'no landing and take-off in opposite directions in the same corridor (12 km final, 15 km climb-out)', '0 at once', `${n('corr')}${near < 60 * 60000 ? ', closest ' + Math.round(near / 1000) + ' s apart' : ''}`, n('corr') === 0, { ex: (X.corr || []).slice(0, 6) }]); agg.corridorMinS = near < 1e8 ? Math.round(near / 1000) : null;
  // end-around: under the extended centreline of 18R/36L
  const R2 = AX.get('18R/36L'); let eb = 0, low = 1e9; for (const m of M) { const G = m.G; for (let i = 0; i < G.t.length; i++) { const s = R2.s(G.x[i], G.z[i]); if (s > -60 && s < R2.L + 60 || s < -1000 || s > R2.L + 1000) continue; if (Math.abs(R2.lat(G.x[i], G.z[i])) > RULE.endAround.half + 30) continue; const a = G.t[i]; let j = i; while (j < G.t.length - 1 && Math.abs(R2.lat(G.x[j], G.z[j])) <= RULE.endAround.half + 30) j++; const b = G.t[j]; eb++; const e = s < 0 ? R2.ends[0] : R2.ends[1]; const half = (t) => { const k = Math.round((t - G.t[0]) / 1000); const h = G.h[k] * RAD; const l1 = R2.lat(G.x[k] + Math.sin(h) * m.S.tipX, G.z[k] - Math.cos(h) * m.S.tipX), l2 = R2.lat(G.x[k] + Math.sin(h) * m.S.tailX, G.z[k] - Math.cos(h) * m.S.tailX); return l1 * l2 <= 0 || Math.min(Math.abs(l1), Math.abs(l2)) <= RULE.endAround.half; }; let u = a, v = b; while (u < b && !half(u)) u += 1000; while (v > u && !half(v)) v -= 1000;
      for (const q of D) { if (q.R !== R2 || q.roll > b + 60000 || q.t1 < a) continue; const w = q.end === e ? [q.roll - RULE.endAround.start[0] * 1000, q.roll + RULE.endAround.start[1] * 1000] : [q.lift, q.lift + RULE.endAround.far[1] * 1000]; if (u + 1000 < w[1] && v - 1000 > w[0]) say('eb', `${nmt(m)} under the centreline off ${e} ${loc(u)}-${loc(v)}, ${nmt(q)} ${q.end === e ? 'rolls ' + loc(q.roll) : 'lifts off ' + loc(q.lift)}`); if (q.end !== e) for (let t = u; t <= v; t += 1000) { if (t < q.lift || t > q.t1) continue; const z = q.pose(t); const k = Math.round((t - G.t[0]) / 1000); if (Math.hypot(z.x - G.x[k], z.z - G.z[k]) < 120) low = Math.min(low, z.y - 2.5); } } i = j; } }
  rows.push(['endaround', 'end-around behind or beyond 18R/36L: not from 5 s before to 30 s after a roll start, nor for 30 s after a lift-off over it', '0', `${n('eb')} of ${eb} passes${low < 1e9 ? ', lowest overflight ' + Math.round(low) + ' m' : ''}`, n('eb') === 0, { ex: (X.eb || []).slice(0, 6) }]);
  // occupancy times
  const rot = (f) => A.filter(f).map(m => m.rot); const nb = rot(m => !m.heavy && m.R.id === '18L/36R'), wb = rot(m => m.heavy), all = rot(() => true); const sh = (L, s) => (L.length ? Math.round(1000 * L.filter(x => x <= s * 1000).length / L.length) / 10 : null); agg.rot = { narrow: q3(nb), wide: q3(wb), n50: sh(nb, 50), all50: sh(all, 50), max: r1(Math.max(...all) / 1000) };
  rows.push(['rot', 'touchdown to tail clear of the holding line', '<= 50 s for 90 %, <= 70 s for all', `${sh(all, 50)} % within 50 s (narrow-bodies on 18L/36R ${sh(nb, 50)} %), longest ${agg.rot.max} s; p50 / p90 / max narrow ${q3(nb)}, wide ${q3(wb)} s`, sh(all, 50) >= 90 && agg.rot.max <= 70, { ex: A.slice().sort((a, b) => b.rot - a.rot).slice(0, 4).map(m => `${nmt(m)} > ${m.stand} exit ${m.rec && m.rec.exitId}: ${r1(m.rot / 1000)} s`) }]);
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
  /** what held a movement between its planned and its real runway time: [[cause, share], ...] */
  const why2 = (m) => { const w0 = m.rec.m.tRwy, tot = flownAt(m) - w0; if (m.role === 'arr') return airShare(m); const pl = m.rec.m.tBlock, a = onOf.get(m.af), kn = a && a.t1 < m.t0 ? Math.max(0, Math.min(m.t0, a.t1 + minT(m)) - pl) : 0, k = Math.min(1, kn / tot); return [['late arrival of the aircraft', k], ...share(m, w0 + kn, m.roll).map(([c, f]) => [c, f * (1 - k)])].filter(e => e[1] > 0).sort((x, y) => y[1] - x[1]); };
  function airShare(m) { const w0 = m.rec.m.tRwy, L = Ath.get(m.R.id); let n = 0, a = 0, c = 0; for (let t = w0; t < m.td; t += 5000) { n++; const s = near(L, 'td', t, 4 * MIN).some(q => q !== m && Math.abs(q.td - t) < 1000 * Math.max(69, q.heavy || m.heavy ? 110 : 0)); if (s) a++; else if (RW.cross.some(x => x.rw === m.R.id && x.a < t + 5000 && x.b > t - 50000)) c++; } return n ? [['other landings', a / n], ['crossings', c / n], ['stand or ground', (n - a - c) / n]] : []; }
  function airWhy(m) { const L = airShare(m); return L.length ? L.map(([k, f]) => `${k} ${Math.round(100 * f)} %`).join(', ') : 'taxi stops'; }
  const min = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v / 60000)]).sort((a, b) => b[1] - a[1])); agg.cause = min(cause); agg.stand = q3(S.stand.map(x => Math.max(0, x))); agg.air = q3(S.air.map(x => Math.max(0, x))); agg.taxiOut = q3(S.taxiOut); agg.taxiIn = q3(S.taxiIn); agg.over = { stand10: S.stand.filter(x => x > 10 * MIN).length, air5: S.air.filter(x => x > 5 * MIN).length, taxi5: [...S.taxiOut, ...S.taxiIn].filter(x => x > 5 * MIN).length };
  long.sort((a, b) => Math.max(b.atStandS || 0, b.airS || 0, b.taxiStopsS) - Math.max(a.atStandS || 0, a.airS || 0, a.taxiStopsS));
  const worst = Math.max(0, ...S.taxiOut, ...S.taxiIn); rows.push(['waits', 'waits, p50 / p90 / max (s)', 'explained by cause', `stand ${agg.stand}, air ${agg.air}, taxi-out stops ${agg.taxiOut}, taxi-in ${agg.taxiIn}; ${agg.over.stand10} departures more than 10 min late at the stand, ${agg.over.air5} landings more than 5 min late, ${agg.over.taxi5} movements stop more than 5 min`, null]);
  rows.push(['standing', 'nobody stands on the taxiways for 20 min', '0', `longest sum ${Math.round(worst / 1000)} s`, worst < 20 * MIN]);
  return { rows, agg, long: long.slice(0, 40), nLong: long.length, why: why2 };
}

// ================================================================================================ cost, planted faults
function costPart() {   // its own process with --expose-gc, before the workers start
  const t = []; const sc = scenario('2026-11-20'); data(); for (let i = 0; i < 5; i++) { const a = performance.now(); scenario('2026-11-20'); t.push(performance.now() - a); } const rows = []; const row = (id, rule, target, value, okv) => rows.push({ id, rule, target, value, status: okv ? 'pass' : KNOWN[id] ? 'known' : 'fail', why: okv ? undefined : KNOWN[id] });
  row('costPlan', 'cost: plan build <= 200 ms', '<= 200 ms', `${Math.round(Q(t, 0.5))} ms (median of 5)`, Q(t, 0.5) <= RULE.costPlanMs); const g = globalThis.gc || (() => { }); g(); g(); const h0 = process.memoryUsage().heapUsed; const s = sc.sim({ fresh: true }); const a = performance.now(); s.commitUntil(sc.plan.t1); const ms = performance.now() - a; g(); g(); const mb = (process.memoryUsage().heapUsed - h0) / 1048576; const m = s.stats().ms;
  row('costCommit', 'cost: full-day commit <= 300 ms', '<= 300 ms', `${Math.round(ms)} ms in a new process (routes ${m.route}, trajectories ${m.traj}, stations and resources ${m.prepare}, search ${m.search})`, ms <= RULE.costCommitMs); row('heap', 'memory: heap after a full-day commit <= 40 MB', '<= 40 MB', `${Math.round(mb)} MB`, mb <= RULE.heapMB); return { name: 'cost', label: 'cost and memory, 20 Nov 2026, alone in a new process', rows, agg: { ms: Math.round(ms), mb: Math.round(mb), plan: Math.round(Q(t, 0.5)) } };
}

/** planted id -> the row of a day it belongs to, where the names differ */
const ROW_OF = { near: 'contact', jump: 'joins', step: 'steps', inc: 'runway', dep: 'wakeDep', sep: 'spacing', par: 'parallel', cross: 'crossing', opp: 'opposite', corr: 'corridor', eb: 'endaround' };
/** judged rows without a planted fault: they measure this machine */
const UNPLANTED = ['stateCost', 'costPlan', 'costCommit', 'heap'];
/** every check on a case that has to trip it, and the same case without the fault, which must not */
function plantedPart() {
  const rows = [], T0 = performance.now(), d = data(), pave = makePave(d), lanes = laneIndex(d.taxigraph); const put = (id, name, value, ok, ex) => rows.push({ id: 'planted:' + id, rule: 'planted: ' + name, target: 'found', value: String(value), status: ok ? 'pass' : 'fail', ...(ex ? { ex } : {}) });
  const clean = (name, L) => rows.push({ id: 'planted:none', rule: 'control: ' + name, target: 'nothing found', value: L.length ? `${L.length} found` : 'nothing', status: L.length ? 'fail' : 'pass', ex: L });

  // ---- hand-made movements
  for (const c of plantedMovers()) {
    const ex = {}, C = { t0: c.movers[0].t0, axes: [], pv: null, kin: newKin(), join: { pos: -1e9, hdg: 0, y: -1e9, att: 0, conf: 0 }, nJoin: 0, laneLimit: () => null, bad: (k, m, t, s) => (ex[k] || (ex[k] = [])).push(s) };
    for (const m of c.movers) { scanMover(m, C, { fine: true }); checkJoins(m, C, t => ({ ...m.pose(t) })); } let found, what;
    if (c.check === 'contact' || c.check === 'near') { const e = contacts(c.movers, null, C, 10)[0]; found = c.check === 'contact' ? !!e && e.min <= 0 && e.s0 > 0 && e.s0 < 1 : !!e && e.min > 0 && e.s0 === 0; what = e ? `min ${r2(e.min)} m, in contact ${r2(e.s0)} s, under 3 m ${r1(e.s3)} s (${e.parts})` : 'nothing'; const coarse = [...Array(61)].map((_, k) => { const b = c.movers.map(m => { const q = m.pose(C.t0 + k * 1000); return new Body(m.S).set(q.x, q.z, q.hdg); }); return gap(b[0], b[1]); }); what += `; 1 s samples alone: ${r2(Math.min(...coarse))} m`; }
    else { found = (ex[c.check] || []).length > 0; what = (ex[c.check] || ['nothing'])[0]; } put(c.check, c.name, what, found);
  }
  // V7: an aircraft steered like a real one passes; the same way as line + arc, and with the body swinging out first, do not
  { const kin = (m) => { const C = { t0: m.t0, axes: [], pv: null, kin: newKin(), laneLimit: () => null, bad: () => { } }; scanMover(m, C, { fine: true }); return { m, over: ['leap', 'nose', 'yawStep', 'steer', 'swing'].filter((k, i) => m[k][0] > [RULE.leapM, RULE.leapM, RULE.yawStep, RULE.steerRate, RULE.swingDeg][i]), txt: `yaw rate step ${r2(m.yawStep[0])} deg/s, nose wheel ${r1(m.steer[0])} deg/s, swing ${r1(m.swing[0])} deg` }; };
    const S = smoothTaxi(), ok = kin(S.ok), arc = kin(S.arc), sw = kin(S.swing), nose = kin(S.nose); clean(`a taxi through two turns, steered at 6 deg/s (${ok.txt})`, ok.over); put('yawStep', 'the same way as straight lines and arcs without transition: the yaw rate steps', arc.txt, arc.over.includes('yawStep')); put('steerRate', '... and the nose wheel turns at once', arc.txt, arc.over.includes('steer')); put('bodySwing', 'the body swings 4 deg to the left before a right turn', sw.txt, sw.over.includes('swing'));
    for (const [k, n] of [[0, 'further into the first'], [1, 'back against the first']]) { const b = kin(S.bend[k]); put('bodySwing', `the body swings 8 deg ${n}, on the straight between a right and a left turn`, b.txt, b.over.includes('swing')); }
    put('noseLeap', 'the nose gear leaves its path at 3 m/s from one sample to the next, the main gear does not', `nose ${r2(nose.m.nose[0])} m, reference point and main gear ${r2(nose.m.leap[0])} m`, nose.over.includes('nose') && !nose.over.includes('leap')); }

  // ---- the first hours of 20 Nov: the rows of a day on it, then with one thing changed
  const sc = scenario('2026-11-20'), sim = sc.sim({ params: { trajCache: 4000 } }), t0 = sc.plan.t0, tE = t0 + 6.8 * H; sim.commitUntil(tE); const X = contextOf('2026-11-20', sc, sim, tE, { fine: true, whole: false }), { M, A, D } = X;
  const pick = (R, id) => R.find(r => r.id === id) || { status: '-', value: 'no such row' }; const mk = (L) => withMovers(X, L);
  /** a movement moved in time, its poses changed; o.scan: with the 0.1 s part and its own lists */
  const moved = (m, dt, f = null, o = {}) => { const ex = {}, C = newScan(d, t0, ex, { lanes, pave }); if (!o.pave) C.pave = null; const n = scanMover({ id: m.id, af: m.af, icao: m.icao, role: m.role, stand: m.stand, end: o.end || m.end, t0: m.t0 + dt, t1: m.t1 + dt, rec: o.rec || m.rec, q: m.q, shift: dt, pose: (t) => { const q = m.pose(t - dt); return f ? f({ ...q }, t) : q; } }, C, { fine: !!o.fine }); n.ex = ex; n.C = C; return n; };
  const swap = (m, n) => M.map(x => (x === m ? n : x)), rules = (L) => { const Y = mk(L); return runwayRules(Y.M, Y.A, Y.D, X.C, sim).X; }; const X0 = rules(M);

  // V7 on real tracks: 8 deg on the straight between two opposite turns of 20 deg or more, 20-70 m apart
  { const bends = []; for (const m of D) { const G = m.G, n = G.t.length, R = []; let i = 0; while (i < n - 1 && bends.length < 8) { const w = angd(G.h[i + 1], G.h[i]), g = Math.sign(w); if (Math.abs(w) < 0.3 || G.t[i] < m.q[1].t0) { i++; continue; } let j = i, sum = 0; for (; j < n - 1; j++) { const e = angd(G.h[j + 1], G.h[j]); if (e * g < 0.1) break; sum += e; } R.push([i, j, sum]); i = j + 1; }
      for (let k = 1; k < R.length; k++) { const [, b, s1] = R[k - 1], [c, , s2] = R[k]; let L = 0; for (let q = b; q < c; q++) L += G.v[q]; if (s1 * s2 < 0 && Math.min(Math.abs(s1), Math.abs(s2)) >= 20 && L > 20 && L < 70) { bends.push({ m, a: G.t[b], b: G.t[c], g: Math.sign(s1) }); break; } } if (bends.length >= 8) break; }
    for (const [g, n] of [[1, 'further into the first'], [-1, 'back against the first']]) { const f = bends.map(e => moved(e.m, 0, (q, t) => { const u = (t - e.a) / (e.b - e.a); if (u > 0 && u < 1) q.hdg += g * e.g * 8 * Math.sin(Math.PI * u) ** 2; return q; }, { fine: true }).swing[0]); put('bodySwing', `the body swings 8 deg ${n}, between two opposite turns of ${bends.length} real departures`, `${f.map(r1).join(', ')} deg (without: ${bends.map(e => r1(e.m.swing[0])).join(', ')})`, f.length > 3 && f.every(x => x > RULE.swingDeg)); } }

  // V2: at a steady 10 m/s on a straight
  { const steady = (ok) => { for (const m of D) for (let i = 60; i < m.G.t.length - 10; i++) if (Math.abs(m.G.v[i] - 10) < 0.05 && [-6, -3, 3, 6].every(k => Math.abs(m.G.v[i + k] - 10) < 0.05 && Math.abs(angd(m.G.h[i + k], m.G.h[i])) < 0.05) && ok(m.G.x[i], m.G.z[i], m.G.h[i] * RAD)) return { m, t: m.G.t[i] + 137 }; return null; }, s = steady(() => true);
    const jump = (m, at, df, dr) => moved(m, 0, (q, t) => { if (t < at) return q; const a = q.hdg * RAD, f = [Math.sin(a), -Math.cos(a)], v = [f[0] * df - f[1] * dr, f[1] * df + f[0] * dr], add = (p) => [p[0] + v[0], p[1] + v[1]]; q.x += v[0]; q.z += v[1]; q.ref = add(q.ref); q.main = add(q.main); return q; }, { fine: true });
    const w0 = D.flatMap(m => m.stops.filter(e => e.b - e.a > 30000).map(e => ({ m, t: e.a + 15137 })))[0], push = { m: D[12], t: D[12].t0 + 40137 };
    for (const [n, e, a, b] of [['taxiing aircraft (10 m/s) jumps 0.3 m sideways', s, 0, 0.3], ['taxiing aircraft (10 m/s) jumps 0.3 m backwards', s, -0.3, 0], ['taxiing aircraft (10 m/s) jumps 3 m backwards', s, -3, 0], ['standing aircraft jumps 0.3 m sideways', w0, 0, 0.3], ['pushed aircraft jumps 0.3 m sideways', push, 0, 0.3]]) { const m = jump(e.m, e.t, a, b); put('leap', `a ${n} (${e.m.id})`, `${(m.ex.leap || [{ what: 'nothing' }])[0].what}; row steps: ${(m.ex.step || []).length ? 'found' : 'nothing'}`, (m.ex.leap || []).length > 0); }
    // V5: to the side for some seconds, as far as the nearest edge needs
    let w = 14, g = null; for (; w < 60 && !g; w += 4) g = steady((x, z, h) => !pave.paved(x + w * Math.cos(h), z + w * Math.sin(h))); w -= 4; const b = moved(g.m, 0, (q, t) => { const u = (t - g.t) / 6000, a = q.hdg * RAD, k = w * Math.exp(-u * u); q.x += Math.cos(a) * k; q.z += Math.sin(a) * k; return q; }, { pave: true }), P = paveRows({ ...X, C: b.C }), r = pick(P, 'pavement'); put('pavement', 'a wheel leaves the pavement in the middle of a taxiway', r.value + (r.ex && r.ex[0] ? `; first: ${r.ex[0]}` : ''), r.status === 'fail'); }

  // landing roll, climb-out, attitude: the faults that the review of 2026-12-22 found
  { const row = (id, L) => pick(airRows(mk(L)), id), a = A[8], b = D[8], u = (t, p, q) => Math.max(0, Math.min(1, (t - p) / (q - p))), t18 = a.G.t[a.G.t.findIndex((t, i) => t > a.td + 10000 && a.G.v[i] < 22)];
    const r = row('rollUp', [moved(a, 0, (q, t) => { q.gs += 8 * u(t, t18 + 1000, t18 + 3000) * (1 - u(t, t18 + 5000, t18 + 12000)); return q; })]); put('rollUp', `a landing that speeds up again at the exit arc (${a.id})`, r.value, r.status === 'fail');
    const lv = row('climb', D.slice(0, 60).map(m => moved(m, 0, (q) => { if (!q.ground && q.y > 914) { q.y = 914; q.vs = 0; } return q; }))); put('climb', 'every departure flies level at 3,000 ft', lv.value, lv.status === 'fail' && parseInt(lv.value) < RULE.climbValues);
    const ap = row('approach', [moved(a, 0, (q, t) => { if (t < a.td - 8000) q.pitch = -0.5; return q; })]); put('approach', 'an approach with the nose 0.5 deg down', ap.value, ap.status === 'fail');
    const ps = row('pitchRate', [moved(b, 0, (q, t) => { if (t > b.lift + 60000) q.pitch += 2.5; return q; })]); put('pitchRate', 'the pitch of a departure steps by 2.5 deg', ps.value, ps.status === 'fail'); }

  // V1: too early, too late without a cause; a really late one passes
  { const N = (m, sched, planned, flown) => { const f = flownAt(m), rec = { ...m.rec, m: { ...by(m), tSched: at(sched), tRwy: at(planned), prev: null } }, n = moved(m, at(flown) - f, null, { rec }); const Y = mk([n]); Y.why = waits(Y.M, Y.A, Y.D, X.C, sim, runwayRules(Y.M, Y.A, Y.D, X.C, sim), sc.plan, d).why; return nightRow({ ...Y, plan: { movements: [] }, closed: [] })[0]; }; const at = (s) => { const [h, m, q = 0] = s.split(':').map(Number); return t0 + (((h - 4 + 24) % 24) * 60 + m) * MIN + q * 1000; }; const p = D[10], show = (r) => r.ex.map(e => `scheduled ${e.scheduled}, planned ${e.planned}, flown ${e.flown}: ${e.status}`).join();
    for (const [n, ...a] of [['a departure scheduled 06:09 rolls at 05:57', '06:09:31', '06:01:10', '05:57'], ['a departure of 00:30 flies at 02:00 and nothing held it', '00:30', '00:32', '02:00'], ['a departure scheduled at 02:00', '02:00', '02:00', '02:05']]) { const r = N(p, ...a); put('night', n, show(r), r.status === 'fail'); }
    const r = N(p, '23:50', '01:12', '01:14'); clean(`a departure of 23:50 that the plan itself delays by 82 min (${show(r)})`, r.status === 'pass' ? [] : [show(r)]); }
  // V3
  { const vic = A[20], fake = { ...sim, records: () => sim.records().map(r => (r.id === vic.id ? { id: r.id, role: 'arr', m: r.m, gone: 'diverted', why: 'planted', t0: 9e15, t1: 9e15 } : r)), stats: () => ({ ...sim.stats(), diverted: 1 }) }; for (const [n, name] of [['a landing is diverted on a clear day', X.name], ['... on the fog day, but in clear weather', 'fog']]) { const r = drawnRow({ ...X, sim: fake, name })[0]; put('drawn', n, r.value, r.status === 'fail'); } }
  { const cut = (n) => { const A2 = sc.plan.movements.filter(m => m.role === 'arr' && hr(m.tRwy) === 15).slice(0, n).map(m => m.id); return { ...sc.plan, movements: sc.plan.movements.filter(m => !A2.includes(m.id)), stats: { ...sc.plan.stats, diverted: sc.plan.stats.diverted + n } }; }, f = (p) => leftOutRow({ ...X, plan: p })[0], ok = f(sc.plan), r = f(cut(5)), c = f({ ...sc.plan, stats: { ...sc.plan.stats, diverted: 60 } }); put('leftOut', 'the plan leaves out 5 landings of the afternoon and counts them as diverted', `${r.value}: ${JSON.stringify(r.ex[0])}`, r.status === 'fail'); put('leftOut', 'the plan counts 60 diverted landings', c.value, c.status === 'fail'); clean(`what the plan of the day leaves out (${ok.value})`, ok.status === 'pass' ? [] : ok.ex); }
  // V4
  { const n = outlineRow(X, { narrow: 0.15 })[0], N = new Set(X.plan.movements.map(m => m.icao)).size; put('outline', 'every outline 0.15 m too narrow', n.value, n.ex.length === N); }
  { const r = outlineRow(X, { tips: false })[0]; put('outline', 'the outlines without the sharklets and split tips that the page adds', `${r.value}: ${r.ex.join('; ')}`, r.status === 'fail'); }
  // V6: stands and hours
  { const L = [...X.occ].map(([s, l]) => [s, l]).find(([, l]) => l.length > 1), two = (g) => { const [s, l] = L, a = { ...l[0] }, b = l[1]; a.end = b.a - g; return standRow({ ...X, occ: new Map([[s, [a, b]]]), byId: new Map() }); }; let r = pick(two(90000), 'standGap'); put('standGap', 'the next aircraft is on block 90 s after the push has ended', `${r.value}: ${r.ex[0]}`, r.status === 'fail'); r = pick(two(-30000), 'stands'); put('stands', 'the next aircraft arrives 30 s before the push has ended', `${r.value}: ${r.ex[0]}`, r.status === 'fail');
    const flown = (dt) => { const F = (role) => sc.plan.movements.filter(m => m.role === role).map(m => { const t = m.tRwy + (hr(m.tRwy) >= 14 && hr(m.tRwy) < 17 ? dt : 0); return { td: t, roll: t }; }); return pick(hourRows({ ...X, A: F('arr'), D: F('dep') }), 'hours95'); }; const a = flown(0), b = flown(H); clean(`the plan's own runway times by the hour (${a.value}; ${a.target.split(' (')[0]})`, a.status === 'pass' ? [] : [a.value]); put('hours95', 'every movement of 14:00-17:00 an hour late', `${b.value}; limits ${b.target.split(' (')[0]}`, b.status === 'fail'); }
  // neighbours, capacity
  { const p = D[30], q = D[31], t = p.t0, f = ([a, b], dt) => adjacentRow({ ...X, V: [[a, { a: t0, b: t, end: t + 90000, dep: p.id }], [b, { a: t0, b: t + dt, end: t + dt + 90000, dep: q.id }]] })[0], NB = neighbourPairs(d.stands).listed, r = f(['239', '240'], 20000), all = NB.filter(n => f(n, 20000).status === 'fail').length; put('adjacent', 'two neighbouring stands (239 / 240, named by one of them only) push 20 s apart', r.ex[0] || 'nothing', r.status === 'fail'); put('adjacent', '... at every pair of the stand data', `${all} of ${NB.length} found`, all === NB.length); clean('the same stands 100 s apart', f(['239', '240'], 100000).ex);
    const T1 = d.stands.stands.filter(s => /^(T1|east)/.test(s.area) && s.cls !== 'B').map(s => s.name), full = (n) => capacityRow({ ...X, t1: t0 + 10 * MIN, V: [...Array(n)].map((_, i) => [T1[i % T1.length], { a: t0, end: t0 + H, icao: 'A320' }]) })[0]; const Z = { ...X, t1: t0 + 5 * MIN, V: [] }; capacityRow(Z); const cap = Z.cap.T1.n; const o = full(cap), v = full(cap + 1); clean(`as many aircraft as T1 has stands (${cap})`, o.ex); put('capacity', 'one aircraft more than T1 has stands', v.ex[0] || 'nothing', v.status === 'fail'); const [, ns] = capacityRow({ ...X, t1: t0 + 5 * MIN, V: [...Array(cap)].map((_, i) => [T1[i], { a: t0, end: t0 + H, icao: 'A320' }]) }); put('nightstop', 'the night begins with an aircraft on every stand of T1', `${ns.value}; at most ${ns.target}`, ns.status === 'fail'); }
  // V8
  { const v = D[40], a = v.t0 + 100000, change = (from, dur, f) => ({ ...X, sim: { ...sim, stateAt: (t) => { const s = sim.stateAt(t); if (t >= from && t < from + dur) f(s); return s; } } }), hide = (af) => (s) => { s.aircraft = s.aircraft.filter(q => q.id !== af); }, with1 = (f) => (s) => { s.aircraft = s.aircraft.map(q => (q.id === v.af ? { ...q, ...f(q) } : q)); }, around = (t) => ({ tA: t0 + 1000 * Math.floor((Math.max(t0, t - 2 * MIN) - t0) / 1000), tB: t + 2 * MIN }), show = (n, X2, t) => { const r = presenceRow(X2, around(t))[0]; put('state', n, `${r.value}: ${JSON.stringify(r.ex[0] || 'nothing')}`, r.status === 'fail'); };
    const quiet = t0 + 18 * MIN, sleeper = [...occ0(X)].find(q => q.a <= quiet && q.b > quiet + H); show('a taxiing aircraft is not drawn for 2 s', change(a, 2000, hide(v.af)), a); show('a parked aircraft is not drawn for 2 s at 04:18, while nothing moves', change(quiet, 2000, hide(sleeper.af)), quiet); show('a taxiing aircraft is drawn 200 m off its place for 2 s', change(a, 2000, with1(q => ({ x: q.x + 200 }))), a); show('an aircraft is drawn as another type for 2 s', change(a, 2000, with1(() => ({ icao: 'B77W' }))), a); clean('the drawn aircraft, 4 min every 1.9 s', presenceRow(X, around(a))[0].ex); }
  // blocks, speeds
  { const base = blockRow(X)[0]; clean('blocks of the first hours', base.ex); let r = null, m = null; for (const k of [60, 70, 80, 90]) { m = D[k]; r = m && blockRow(mk(swap(m, moved(m, 60000))))[0]; if (r && r.status === 'fail') break; } put('blocks', `a departure 60 s late on its whole route (${m.id})`, `${r.value}: ${r.ex[0] || ''}`, r.status === 'fail');
    const p = D[20], n = (() => { const ex = {}, C = newScan(d, t0, ex, { lanes, pave }); C.pave = null; const k = 1.4, T = p.q[1].t0, back = (t) => (t < T ? t : T + (t - T) * k); const q = scanMover({ ...p, t1: Math.floor(T + (p.q[1].t1 - T) / k), pose: (t) => { const q = { ...p.pose(back(t)) }; if (t >= T) for (const f of ['gs', 'noseGs', 'mainGs']) q[f] *= k; return q; } }, C, {}); return { q, ex }; })(); put('speeds', 'an aircraft taxies 1.4 times as fast', (n.ex.speed || [{ what: 'nothing' }])[0].what, (n.ex.speed || []).length > 0); }

  // ---- the runway rules: one movement moved in time or mirrored
  const mirror = (id) => { const R = X.C.axes.find(r => r.id === id), cx = R.a[0] + R.h[0] * R.L / 2, cz = R.a[1] + R.h[1] * R.L / 2; const f = (p) => [2 * cx - p[0], 2 * cz - p[1]]; return (q) => { [q.x, q.z] = f([q.x, q.z]); q.ref = f(q.ref); q.main = f(q.main); q.hdg = (q.hdg + 180) % 360; return q; }; };
  const nq = (i) => D.slice(i).find((q, k) => k && !q.heavy); const p1 = D[20], q1 = nq(20), a1 = A[4], a2 = A[5], cr = D.find(m => m.strip.some(s => s.use === 'cross')), cs = cr && cr.strip.find(s => s.use === 'cross'), a3 = A.find(a => Math.abs(a.thr - (cs ? cs.a : 0)) < 40 * MIN) || A[6];
  const T = [['a take-off roll begins 25 s after the one before', 'inc', () => swap(q1, moved(q1, p1.roll + 25000 - q1.roll))], ['... and closer than 60 s', 'dep', () => swap(q1, moved(q1, p1.roll + 25000 - q1.roll))], ['a landing 40 s behind another', 'sep', () => swap(a2, moved(a2, a1.thr + 40000 - a2.thr))], ['... less than 2.5 NM in trail', 'trail', () => swap(a2, moved(a2, a1.thr + 40000 - a2.thr))],
    ['a roll 10 s before a touchdown on the parallel', 'par', () => swap(p1, moved(p1, a3.td - 10000 - p1.roll))], ['an aircraft crosses as a landing passes the threshold', 'inc', () => swap(cr, moved(cr, a3.thr - 5000 - cs.a))], ['a crossing ends 4 s before a landing', 'cross', () => swap(cr, moved(cr, a3.thr - 4000 - cs.b))],
    ['a take-off the other way 60 s after a take-off', 'opp', () => swap(q1, moved(q1, p1.roll + 60000 - q1.roll, mirror('18R/36L'), { end: '18R' }))], ['a landing against the climb-out', 'corr', () => swap(a2, moved(a2, p1.roll + 60000 - a2.thr, mirror('18L/36R'), { end: '18L' }))]];
  const e0 = A.map(m => [m, m.G.t.findIndex((t, i) => Math.abs(X.C.axes[1].lat(m.G.x[i], m.G.z[i])) < 5 && (X.C.axes[1].s(m.G.x[i], m.G.z[i]) < -60 || X.C.axes[1].s(m.G.x[i], m.G.z[i]) > X.C.axes[1].L + 60))]).find(e => e[1] > 0 && X.C.axes[1].s(e[0].G.x[e[1]], e[0].G.z[e[1]]) > X.C.axes[1].L); if (e0) T.push(['an end-around passes behind a departure 15 s after its roll start', 'eb', () => swap(e0[0], moved(e0[0], p1.roll + 15000 - e0[0].G.t[e0[1]]))]);
  clean(`the runway rules in ${A.length} landings and ${D.length} take-offs`, Object.values(X0).flat());
  for (const [name, key, f] of T) { const Y = rules(f()); const L = (Y[key] || []).filter(e => !(X0[key] || []).includes(e)); put(key, name, L.length ? (typeof L[0] === 'string' ? L[0] : JSON.stringify(L[0])) : 'nothing', L.length > 0); }
  // ---- pairs of aircraft: a hand-made situation with two movements, or one movement and one parked aircraft
  { const pr = (L, occ = new Map()) => pairRows({ ...mk(L), C: { ...X.C }, occ }), see = (id, name, R) => { const r = pick(R, id), e = r.ex && r.ex[0]; put(id, name, `${r.value}${e ? ': ' + JSON.stringify(e) : ''}`, r.status === 'fail'); }, still = (id, x, z, hdg, a, b) => { const m = runner(id, 'A320', { x, z, hdg, v: 0, t0: a, t1: b, phase: 'holding' }); return scanMover(m, { ...newScan(d, t0, {}, { lanes, pave }), pave: null }, {}); };
    const m = D[20], i0 = m.G.t.findIndex((t, i) => m.G.v[i] > 9 && m.G.v[i + 5] > 9), t = m.G.t[i0], v = m.G.v[i0], copy = (gapM) => { const n = moved(m, Math.round((m.S.L + gapM) / v * 1000)); n.id = 'm:copy'; n.af = 'af:copy'; return n; }; see('follow', `an aircraft taxies about 40 m behind another at ${r1(v)} m/s`, pr([m, copy(40)])); see('taxisep', '... and about 6 m behind it', pr([m, copy(6)]));
    const w = D.flatMap(m => m.stops.filter(e => e.b - e.a > 30000).map(e => ({ m, e })))[0], e = w.e; see('queue', 'two aircraft stand in the same place at a hold', pr([w.m, still('m:still', e.x + 5, e.z + 5, e.hdg, e.a + 5000, e.b - 5000)]));
    const s = pr([m]), S = shapeOf(m.icao), a = m.G.h[i0] * RAD, k = S.span / 2 + 34.1 / 2 + 3, spot = (g) => new Map([['999', [{ id: 0, a: t - 10 * MIN, b: t + 10 * MIN, af: 'af:parked', icao: 'A320', x: m.G.x[i0] + Math.cos(a) * (k + g), z: m.G.z[i0] + Math.sin(a) * (k + g), hdg: m.G.h[i0] }]]]); see('wing', 'an aircraft passes a parked one with 3 m between the wing tips', pr([m], spot(0))); clean('the same with 9 m between them, and nobody else near', [pick(pr([m], spot(6)), 'wing'), ...['follow', 'taxisep', 'queue'].map(id => pick(s, id))].filter(r => r.status === 'fail').map(r => r.value)); }
  // ---- speed changes, bridges, pushes from nowhere, the second run
  { const m = D[20], t = m.G.t[m.G.t.findIndex((t, i) => m.G.v[i] > 9 && m.G.v[i + 5] > 9)], n = moved(m, 0, (q, x) => { if (x > t && x < t + 1000) q.gs = Math.max(0, q.gs - 3 * (x - t) / 1000); return q; }); put('accel', 'a taxiing aircraft brakes at 3 m/s2 for a second', (n.ex.acc || [{ what: 'nothing' }])[0].what, (n.ex.acc || []).length > 0);
    const br = (n, E) => { const r = bridgeRow({ ...X, E })[0]; put('bridges', n, `${r.value}: ${r.ex[0]}`, r.status === 'fail'); }, one = (k) => X.E.findIndex(e => e.kind === k), del = (i) => X.E.filter((e, j) => j !== i), i = one('dock'); br('one bridge never docks', del(i)); br('no bridge docks all day', X.E.filter(e => !/^dock/.test(e.kind))); br('a bridge docks 25 s after the on-block', X.E.map((e, j) => (j === i ? { ...e, t: e.t + 5000 } : e))); br('a bridge is not taken away before the push', del(one('undock')));
    const on = X.E.find(e => e.kind === 'onblock' && X.E.some(q => q.kind === 'pushstart' && q.stand === e.stand && q.data.af === e.data.af && q.t > e.t)), Y = occupancy({ ...X, sim: { ...sim, events: (a, b) => sim.events(a, b).filter(q => q.mv !== on.mv || q.kind !== 'onblock') } }), r = pushRow(Y)[0]; put('push', 'an aircraft is pushed from a stand it never came to', `${r.value}: ${r.ex[0]}`, r.status === 'fail');
    const late = D[30], p2 = { ...sc.plan, movements: sc.plan.movements.map(q => (q.id === late.id ? { ...q, tBlock: q.tBlock + 60000, tRwy: q.tRwy + 60000 } : q)) }, short = t0 + 4 * H, A1 = sc.sim(), run = (o) => sameRow(A1, sc.sim(o), t0, short)[0]; A1.commitUntil(short); const s0 = run({ fresh: true }), s1 = run({ plan: p2 }); put('same', `the second run plans one departure a minute later (${late.id})`, s1.value, s1.status === 'fail'); clean('a second run of the first four hours with its own router', s0.status === 'pass' ? [] : [s0.value]); }
  // ---- hours, directions, weather, closure
  { const mv = sc.plan.movements.map(m => (hr(m.tSched) === 10 && m.role === 'arr' ? { ...m, tSched: m.tSched + H } : m)), r = pick(hourRows({ ...X, plan: { ...sc.plan, movements: mv } }), 'counts'); put('counts', 'the landings of 10:00-11:00 scheduled an hour later', `${r.value}: ${r.ex.join(', ')}`, r.status === 'fail');
    const m = D[20], w = pick(ruleRows(mk(swap(m, moved(m, 0, null, { end: '18R' })))), 'direction'); put('direction', 'a take-off from the end that is not in use', `${w.value}: ${w.ex[0]}`, w.status === 'fail');
    const a = A[10], f = pick(ruleRows({ ...X, latest: (t) => (t > a.t0 - 2 * MIN && t < a.td + MIN ? { w: { rvr: { '36R': 400 }, vis: 500, dir: null } } : X.latest(t)) }), 'lowvis'); put('lowvis', 'the RVR falls to 400 m two minutes before a final begins', `${f.value}: ${f.ex && f.ex[0]}`, f.status === 'fail');
    const cl = (n, at) => { const x = moved(n, t0 + 45 * MIN - at, null, {}); return pick(ruleRows(mk([x])), 'closure'); }, l = cl(A[5], A[5].td), g = D.map(m => cl(m, m.t0)).find(r => / [1-9]\d* on closed lanes/.test(r.value)); put('closure', 'a landing on 18L/36R at 04:45, while it is closed', l.value, l.status === 'fail'); put('closure', 'a departure at 04:45 over a closed taxiway', g ? `${g.value}: ${g.ex[0]}` : 'nothing', !!g && g.status === 'fail'); clean('the closure of the unspoilt hours', pick(ruleRows(X), 'closure').ex || []); }
  // ---- places: the known gaps, the push along a lane
  { const at = openGaps(pave, d.taxigraph)[0], P = (x, z) => paveRows({ ...X, C: { pave, pv: { n: 3, shoulder: 0, off: [{ m: D[0], t: t0, w: 'nose', x, z, d: 1 }] } } }), r = pick(P(at.x, at.z), 'paveGaps'), q = pick(P(at.x, at.z), 'pavement'); put('paveGaps', 'a wheel off the pavement at a known gap is counted there and not elsewhere', r.value, r.status === 'fail' && q.status === 'pass');
    const p = D.find(m => m.q[1].route.push.optionA) || D[0], fake = (n) => ({ ...n, q: n.q.map((q, i) => (i === 1 ? { ...q, route: { ...q.route, push: { ...q.route.push, optionA: true } } } : q)) }), o = (w) => optionARow(mk([fake(moved(p, 0, (q) => { const h = q.hdg * RAD; q.x += Math.cos(h) * w; q.z += Math.sin(h) * w; return q; }))]))[0], b = [30, -30, 60, -60, 100, -100].map(w => [w, o(w)]).find(r => r[1].status === 'fail'); put('optionA', `a push along a lane beside the pavement (${p.id}${b ? ', moved ' + b[0] + ' m' : ''})`, b ? b[1].value : 'nothing', !!b); }
  // ---- time on the runway and at a hold: a movement stands still for a while
  { const freeze = (m, t, ms) => { const at = (x) => (x < t ? x : x < t + ms ? t : x - ms), C = { ...newScan(d, t0, {}, { lanes, pave }), pave: null }; return scanMover({ ...m, joins: null, cache: null, t1: m.t1 + ms, pose: (x) => { const q = m.pose(at(x)); return x >= t && x < t + ms ? { ...q, gs: 0, noseGs: 0, mainGs: 0 } : q; } }, C, {}); };
    const rot = (L) => { const Y = mk(L), R = runwayRules(Y.M, Y.A, Y.D, X.C, sim); return { R, get: (id) => { const q = R.rows.find(q => q[0] === id); return { value: q[3], ok: q[4] }; } }; }, n = A.filter(m => !m.heavy && m.R.id === '18L/36R').slice(0, 5), quick = n.filter(m => m.rot <= 50000), a = rot(quick), b = rot(quick.map(m => freeze(m, m.td + 15000, 30000))); for (const id of ['rot', 'rotNarrow']) put(id, 'landings that stand on the runway for 30 s', `${b.get(id).value}; without it ${a.get(id).value}`, !b.get(id).ok && a.get(id).ok);
    const hold = (min) => { const m = freeze(cr, cs.a - 200, min * MIN), Y = mk([m]); return waits(Y.M, Y.A, Y.D, X.C, sim, runwayRules(Y.M, Y.A, Y.D, X.C, sim), sc.plan, d).rows; }, W = (R, id) => { const q = R.find(q => q[0] === id); return { value: q[3], ok: q[4] }; }, w6 = W(hold(6), 'crosswait'), w21 = W(hold(21), 'standing'), w1 = hold(1); put('crosswait', `a departure waits 6 min to cross 18L/36R (${cr.id})`, w6.value, !w6.ok); put('standing', '... and 21 min', w21.value, !w21.ok); clean('the same departure waiting 1 min', ['crosswait', 'standing'].map(id => W(w1, id)).filter(q => !q.ok).map(q => q.value)); }
  // every other row on the unspoilt hours; and no judged row of a day may be without a planted fault
  { const own = ['wing', 'follow'], K = ['noseLeap', 'yawStep', 'steerRate', 'bodySwing'], R = [...outlineRow(X), ...drawnRow(X), ...leftOutRow(X), ...pushRow(X), ...standRow(X), ...adjacentRow(X), ...bridgeRow(X), ...pairRows(X), ...kinRows(X)], C = R.filter(r => ![...own, ...K].includes(r.id)); clean(`${C.length} rows of the unspoilt first hours (${C.map(r => r.id).join(', ')})`, C.filter(r => r.status === 'fail').map(r => `${r.id}: ${r.value}`));
    const RW = runwayRules(X.M, X.A, X.D, X.C, sim), day = [...R, ...capacityRow(X), ...blockRow(X), ...hourRows(X), ...paveRows(X), ...optionARow(X), ...ruleRows(X), ...RW.rows.map(r => mkRow(...r)), ...waits(M, A, D, X.C, sim, RW, sc.plan, d).rows.map(r => mkRow(...r))].filter(r => r.status !== 'info').map(r => r.id), ids = new Set([...day, 'state', 'joins', 'night', 'lowvis', 'closure', 'same']), have = new Set(rows.map(r => r.id.slice(8)).map(k => ROW_OF[k] || k)), bare = [...ids].filter(k => !have.has(k));
    rows.push({ id: 'planted:every', rule: 'every judged row of a day has a planted fault above', target: `all but ${UNPLANTED.join(', ')} (timings)`, value: `${ids.size - bare.length} of ${ids.size} rows${bare.length ? ', none for ' + bare.join(', ') : ''}`, status: bare.length ? 'fail' : 'pass' }); }
  return { name: 'planted', label: 'planted faults: every check finds its own', rows, agg: { ms: Math.round(performance.now() - T0) } };
}

// ================================================================================================ driver
/** every module that js/sim and the aircraft tables load, by following their imports (the weather decoder and js/geo.js are outside js/sim) */
function programOf(root) {
  const seen = new Set(), go = (f) => { if (seen.has(f) || !fs.existsSync(f)) return; seen.add(f); for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+\.js)'/g)) go(path.resolve(path.dirname(f), m[1])); };
  for (const d of ['js/sim']) for (const f of fs.readdirSync(path.join(root, d))) if (f.endsWith('.js')) go(path.join(root, d, f)); for (const f of ['types', 'fit', 'stretch', 'model']) go(path.join(root, 'js/aircraft', f + '.js')); return [...seen].map(f => path.relative(path.join(root, 'js'), f)).sort();
}
/** sha256 (12 digits) of everything the result depends on: program, data and models of the judged checkout, and this suite */
export function shaOfInputs() {
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12), dir = (d, ok) => (fs.existsSync(d) ? fs.readdirSync(d).filter(ok).sort() : []), P = programOf(ROOT), inSim = (f) => f.startsWith('sim/'), from = (d, L) => Object.fromEntries(L.map(f => [f, sha(path.join(d, f))]));
  const models = [ROOT, SHA].map(d => path.join(d, '../sfo3d/data/models')).find(d => fs.existsSync(d)), here = path.dirname(SELF), J = path.join(ROOT, 'js');
  return { sim: from(path.join(J, 'sim'), P.filter(inSim).map(f => f.slice(4))), data: from(path.join(ROOT, 'data'), DATA_FILES), other: from(J, P.filter(f => !inSim(f))), models: from(models, dir(models, f => f.endsWith('.sfom'))), suite: from(here, ['fixture_sim.mjs', 'pave.mjs', 'test_day.mjs']) };
}
const changedIn = (a, b) => Object.keys(b).flatMap(g => [...new Set([...Object.keys(a[g]), ...Object.keys(b[g])])].filter(f => a[g][f] !== b[g][f]).map(f => g + '/' + f));
/** in the whole suite the second run is made on the design's four days only (a day run alone always makes it) */
const TWICE = new Set(['2026-11-12', '2026-11-20', 'south', 'switch']);
const work = (n, o) => (n === 'planted' ? plantedPart() : n === 'cost' ? costPart() : runDay(n, o));
function print(r) {
  console.log(`\n== ${r.label}`); if (r.skipped) { console.log(`SKIPPED ${r.name}: ${r.skipped}`); return; } const W = { pass: 'PASS', fail: 'FAIL', known: 'FAIL (known)', info: 'INFO' };
  for (const q of r.rows) { console.log(`${W[q.status]} ${q.id}: ${q.rule} | target ${q.target} | ${q.value}${q.status === 'known' ? ' [' + q.why + ']' : ''}${q.changed ? ' [CHANGED FROM THE DESIGN: ' + q.changed + ']' : ''}`); if ((q.status === 'fail' || process.env.VERBOSE) && q.ex && q.ex.length) for (const e of q.ex.slice(0, process.env.VERBOSE ? 99 : 5)) console.log('      ' + (typeof e === 'string' ? e : JSON.stringify(e))); }
  if (r.agg && r.agg.ms) console.log(`   ${r.name}: ${Math.round(r.agg.ms / 1000)} s${r.agg.commit ? ', commit ' + r.agg.commit : ''}`);
}
async function main() {
  if (process.argv[2] === '--cost') { process.stdout.write(JSON.stringify(costPart())); return; } const T = performance.now(); let L = process.argv.slice(2).filter(x => !x.startsWith('--root=')); const quick = L.includes('quick'); L = L.filter(x => x !== 'quick'); const full = !L.length && !quick; if (quick && !L.length) L = ['2026-11-20']; if (full) L = ['planted', 'cost', ...Object.keys(SCENARIOS)]; else if (!quick && !L.includes('planted')) L = ['planted', ...L];
  fs.mkdirSync(OUT, { recursive: true }); const before = shaOfInputs(), root = ROOT === SHA ? 'this checkout' : path.basename(path.dirname(ROOT)); if (ROOT !== SHA) console.log('judging ' + ROOT); const res = []; const save = (r) => { res.push(r); fs.writeFileSync(path.join(OUT, `day_${r.name.replace(/\W+/g, '_')}.json`), JSON.stringify({ inputs: before, root, ...r })); print(r); };
  if (L.includes('cost')) { const p = spawnSync(process.execPath, ['--expose-gc', SELF, '--cost'], { encoding: 'utf8', maxBuffer: 1 << 26, env: process.env }); save(p.status === 0 ? JSON.parse(p.stdout) : { name: 'cost', label: 'cost and memory', rows: [{ id: 'crash', rule: 'the cost part runs', target: 'no error', value: (p.stderr || '').slice(-400), status: 'fail' }], agg: {} }); }
  // the rest in WORKERS threads that stay warm from day to day, the long ones (with a second run) first
  const todo = L.filter(x => x !== 'cost').sort((a, b) => TWICE.has(b) - TWICE.has(a)), n = Math.min(todo.length, Math.max(1, Math.min(4, +(process.env.WORKERS || 2)))), crash = (name, e) => ({ name, label: name, rows: [{ id: 'crash', rule: 'the day runs', target: 'no error', value: String(e && e.stack || e).slice(0, 600), status: 'fail' }], agg: {} });
  await Promise.all([...Array(n)].map(async () => { let w = null; while (todo.length) { const name = todo.shift(); save(await new Promise((ok) => { w = w || new Worker(SELF, { workerData: { pool: true }, resourceLimits: { maxOldGenerationSizeMb: 3000, maxYoungGenerationSizeMb: 192 } }); w.removeAllListeners(); w.once('message', ok); w.once('error', e => { w = null; ok(crash(name, e)); }); w.postMessage({ name, opt: { quick, once: full && !TWICE.has(name) } }); })); } if (w) await w.terminate(); }));
  const after = shaOfInputs(); const S = { pass: 0, fail: 0, known: 0, info: 0 }; for (const r of res) for (const q of r.rows) S[q.status]++; const changed = changedIn(before, after); const cu = process.cpuUsage(), cpuSec = Math.round((cu.user + cu.system) / 1e6); if (full) fs.writeFileSync(path.join(OUT, 'suite.json'), JSON.stringify({ at: new Date().toISOString(), root, inputs: before, changed, order: ['planted', 'cost', ...Object.keys(SCENARIOS)], sum: S, sec: Math.round((performance.now() - T) / 1000), cpuSec }));
  console.log(`\n${S.pass} pass, ${S.fail} fail, ${S.known} known fail, ${S.info} info${res.some(r => r.skipped) ? ', ' + res.filter(r => r.skipped).length + ' day skipped' : ''} in ${Math.round((performance.now() - T) / 1000)} s (${cpuSec} s of CPU)`); console.log('sha256, js/sim: ' + Object.entries(before.sim).map(([k, v]) => `${k} ${v}`).join(', ') + '; data: ' + Object.entries(before.data).map(([k, v]) => `${k} ${v}`).join(', ') + ' (other modules, models and suite: in the result files)'); if (changed.length) console.log('WARNING: changed during the run: ' + changed.join(', ')); if (S.fail) process.exitCode = 1;
}
if (!isMainThread && workerData && workerData.pool) parentPort.on('message', (j) => parentPort.postMessage(work(j.name, j.opt))); else if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === SELF) await main();
