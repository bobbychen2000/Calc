// Moving high-lift devices of the imported airliner models: trailing-edge flaps (with the aft element of a double-slotted
// flap), drooping flaperons / ailerons, leading-edge slats, ground spoilers and the aft cones of the flap-track fairings.
// The .sfom models are one rigid airframe; here the wing is cut at load time (js/live/models.js decodeModel) along the
// lines of js/aircraft/highlift_table.js and every device becomes a surface of its own that the vertex shader moves.
//
//   cut    cutHighLift(key, mesh): works on the unstretched model. The outer skin of a device is the model's own skin, cut
//          with interpolated corners, so paint, normals and outline of a clean wing stay what they were to the last bit of
//          a texel. What the skin hid is made new: the round nose of a flap, the cove it slides out of, the underside of a
//          spoiler, the back of a slat and the fixed leading edge behind it, and the end faces. Faces the model had inside
//          (some have real coves, some flat plates, some nothing) are dropped where a device moves.
//   fit    the new corners take part in the model's stretch (js/aircraft/stretch.js: fuselage plugs, span, dihedral).
//   rig    rigHighLift(...): hinge line and travel of each surface, on the drawn (stretched) mesh, for 17 settings between
//          up and full: rotation about the hinge line plus a shift aft / down that keeps the slot under the lip.
//
// A corner's surface number travels in the fraction of extra.x next to its paint zone (zone + class * 0.05 + number *
// 0.0005: floor(x + 0.5) is still the zone; the landing gear uses steps of 0.05 in zones 3 and 4, js/live/models.js).
// The class keeps parts of different kinds apart for code that merges near corners.
// State of one aircraft: two numbers, flaps (0..1, js/live/traffic.js: share of the full travel in lever order) and
// spoilers (0..1). Shaders: js/three/aircraft.js realMaterial, js/shaders/aircraft_real.js ACR_VS.
// Pure arithmetic, no WebGL: tools/models/test_flaps.mjs runs the same code.
import { HIGHLIFT } from './highlift_table.js';

export const HL_STEPS = 16;                       // settings sampled: 0, 1/16 ... 1
export const HL_ROW = HL_STEPS + 3;               // vec4 per surface: hinge point + spoiler share, axis, 17 x (angle, dx, dy, -)
export const HL_CLASS = { flap: 1, vane: 2, drop: 3, slat: 4, spoiler: 5 };
export const hlCode = (cls, n) => cls * 0.05 + n * 0.0005;
/** is there a cutting plan for this model? */
export const hasHighLift = (key, table = HIGHLIFT) => !!(table[key] && (table[key].el || table[key].sh));
/** surface number (1..) of an extra.x value, 0 = fixed part */
export function hlSurf(x) { const f = x - Math.floor(x + 0.5); if (f <= 0.02) return 0; const z = Math.floor(x + 0.5); if (z === 3 || z === 4) return 0; return Math.round(f * 2000) % 100; }

const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DEG = Math.PI / 180;
// piecewise linear table [[x, y], ...]
const tab = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (x - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T[T.length - 1][1]; };
const smooth = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------- polygons of corners [x, y, z, nx, ny, nz, u, v]
const mixV = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// split a polygon at f = 0: { in: f >= 0, out: f < 0, cut: [a, b] | null }
const plan = (R) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of R) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); } return [x0, x1, z0, z1]; };
function split(P, f) {
  const A = [], B = [], C = []; const n = P.length, F = P.map(f);
  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n], a = F[i], b = F[(i + 1) % n];
    if (a >= 0) A.push(p); if (a < 0) B.push(p);
    if ((a >= 0) !== (b >= 0)) { const t = a / (a - b), m = mixV(p, q, t); A.push(m); B.push(m); C.push(m); }
  }
  return { in: A.length > 2 ? A : null, out: B.length > 2 ? B : null, cut: C.length === 2 ? C : null };
}
// halve a polygon until `test` (piece, plan size, depth) says what each piece is: [[piece, value]]; halves of one value stay one piece
function pick(R, test, depth = 0) {
  if (!R || area(R) < 1e-7) return []; const [x0, x1, z0, z1] = plan(R), v = test(R, Math.max(x1 - x0, z1 - z0), depth); if (v !== null) return [[R, v]];
  const h = z1 - z0 > 2 * (x1 - x0) ? split(R, p => p[2] - (z0 + z1) / 2) : split(R, p => p[0] - (x0 + x1) / 2), A = pick(h.in, test, depth + 1), B = pick(h.out, test, depth + 1), a = A.concat(B);
  return A.length < 2 && B.length < 2 && (a.length < 2 || a[0][1] === a[1][1]) && a.length ? [[R, a[0][1]]] : a;
}
const area = (P) => { let x = 0, y = 0, z = 0; for (let i = 1; i + 1 < P.length; i++) { const a = P[0], b = P[i], c = P[i + 1]; const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; x += u[1] * v[2] - u[2] * v[1]; y += u[2] * v[0] - u[0] * v[2]; z += u[0] * v[1] - u[1] * v[0]; } return Math.hypot(x, y, z) / 2; };
// how far the plane of a polygon looks along z: 1 = across the wing
const planeZ = (P) => { let x = 0, y = 0, z = 0; for (let i = 1; i + 1 < P.length; i++) { const a = P[0], b = P[i], c = P[i + 1], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; x += u[1] * v[2] - u[2] * v[1]; y += u[2] * v[0] - u[0] * v[2]; z += u[0] * v[1] - u[1] * v[0]; } return z / (Math.hypot(x, y, z) || 1); };
const mid = (P) => { const m = [0, 0, 0, 0, 0, 0]; for (const p of P) for (let k = 0; k < 6; k++) m[k] += p[k] / P.length; return m; };

// ---------------------------------------------------------------- parts of the mesh
// connected parts of the base / pylon zones: { part: Int32Array per triangle (-1: other zone), box: per part }
function partsOf(pos, zone, idx, nv) {
  const P = new Int32Array(nv); for (let i = 0; i < nv; i++) P[i] = i;
  const f = (i) => { while (P[i] !== i) { P[i] = P[P[i]]; i = P[i]; } return i; };
  const use = (i) => zone[i] === 0 || zone[i] === 7 || zone[i] === 3; const at = new Map();
  for (let i = 0; i < nv; i++) if (use(i)) { const k = zone[i] + 8 * ((Math.round(pos[i * 3] * 1000) + 200000) * 65536 + Math.round(pos[i * 3 + 1] * 1000) + 32768) + ':' + Math.round(pos[i * 3 + 2] * 1000); const j = at.get(k); if (j === undefined) at.set(k, i); else P[f(i)] = f(j); }
  for (let t = 0; t < idx.length; t += 3) if (use(idx[t])) { const a = f(idx[t]); P[f(idx[t + 1])] = a; P[f(idx[t + 2])] = f(a); }
  const part = new Int32Array(idx.length / 3).fill(-1), box = new Map();
  for (let t = 0; t < idx.length; t += 3) { if (!use(idx[t])) continue; const r = f(idx[t]); part[t / 3] = r; let b = box.get(r); if (!b) box.set(r, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) { const v = pos[idx[t + j] * 3 + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; } }
  return { part, box };
}

// outer skin of one wing half (|z|): topmost / lowest surface over a plan point, and the section contour by angle
// a function of one number that is asked for the same few numbers again and again
const memo = (f) => { const M = new Map(); return (z) => { let v = M.get(z); if (v === undefined) M.set(z, v = f(z)); return v; }; };
class Skin {
  constructor(tris) {
    this.C = 0.3; this.g = new Map(); this.zb = new Map(); this.T = tris;
    tris.forEach((t, i) => { const x0 = Math.min(t[0][0], t[1][0], t[2][0]), x1 = Math.max(t[0][0], t[1][0], t[2][0]), z0 = Math.min(t[0][2], t[1][2], t[2][2]), z1 = Math.max(t[0][2], t[1][2], t[2][2]);
      for (let b = Math.floor(z0 / this.C); b <= Math.floor(z1 / this.C); b++) { let L = this.zb.get(b); if (!L) this.zb.set(b, L = []); L.push(i); for (let a = Math.floor(x0 / this.C); a <= Math.floor(x1 / this.C); a++) { const k = a * 65536 + b; let G = this.g.get(k); if (!G) this.g.set(k, G = []); G.push(i); } } });
  }
  hit(x, z, up) {
    const G = this.g.get(Math.floor(x / this.C) * 65536 + Math.floor(z / this.C)); if (!G) return null; const F = this.F || this.flat(); let best = null;
    for (let g = 0; g < G.length; g++) { const o = G[g] * 13; if (x < F[o + 9] || x > F[o + 10] || z < F[o + 11] || z > F[o + 12]) continue;
      const cx = F[o + 6], cz = F[o + 8], d = (F[o + 5] - cz) * (F[o] - cx) + (cx - F[o + 3]) * (F[o + 2] - cz); if (d < 1e-9 && d > -1e-9) continue;
      const u = ((F[o + 5] - cz) * (x - cx) + (cx - F[o + 3]) * (z - cz)) / d, v = ((cz - F[o + 2]) * (x - cx) + (F[o] - cx) * (z - cz)) / d, w = 1 - u - v; if (u < -1e-5 || v < -1e-5 || w < -1e-5) continue;
      const y = u * F[o + 1] + v * F[o + 4] + w * F[o + 7]; if (best === null || (up ? y > best : y < best)) best = y; }
    return best;
  }
  // corners and plan box of every triangle in one array (the plan box a hair wider, as the test above it allows)
  flat() { const F = this.F = new Float64Array(this.T.length * 13); this.T.forEach(([a, b, c], i) => { const o = i * 13; F.set([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]], o); const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), z0 = Math.min(a[2], b[2], c[2]), z1 = Math.max(a[2], b[2], c[2]), ex = (x1 - x0) * 3e-5, ez = (z1 - z0) * 3e-5; F.set([x0 - ex, x1 + ex, z0 - ez, z1 + ez], o + 9); }); return F; }
  // (a point a hair outside the outline takes the nearest skin inside)
  at(x, z, up) { let y = this.hit(x, z, up); for (let k = 1; y === null && k < 9; k++) y = this.hit(x + k * 0.01, z, up) ?? this.hit(x - k * 0.01, z, up) ?? this.hit(x, z - k * 0.01, up) ?? this.hit(x, z + k * 0.01, up); return y; }
  top(x, z) { return this.at(x, z, true); }
  bot(x, z) { return this.at(x, z, false); }
  // section segments [x0, y0, x1, y1] at |z| within [xa, xb]
  section(z, xa, xb) {
    const out = []; for (const i of this.zb.get(Math.floor(z / this.C)) || []) { const t = this.T[i], q = []; for (let j = 0; j < 3; j++) { const a = t[j], b = t[(j + 1) % 3], s = a[2] - z, r = b[2] - z; if ((s < 0) !== (r < 0)) { const f = s / (s - r); q.push(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); } } if (q.length === 4 && Math.max(q[0], q[2]) >= xa && Math.min(q[0], q[2]) <= xb) out.push(q); }
    return out;
  }
}
// farthest hit of the ray from (cx, cy) at angle a on section segments
function far(S, cx, cy, a) {
  const dx = Math.cos(a), dy = Math.sin(a); let r = -1;
  for (const [x0, y0, x1, y1] of S) { const ex = x1 - x0, ey = y1 - y0, d = dx * ey - dy * ex; if (Math.abs(d) < 1e-12) continue; const t = ((x0 - cx) * ey - (y0 - cy) * ex) / d, u = ((x0 - cx) * dy - (y0 - cy) * dx) / d; if (t > r && u >= -1e-6 && u <= 1 + 1e-6) r = t; }
  return r;
}
const bez = (a, b, c, d, t) => { const s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t; return [A * a[0] + B * b[0] + C * c[0] + D * d[0], A * a[1] + B * b[1] + C * c[1] + D * d[1]]; };

// A row given in shares of the half span and of the local chord (`sh`, js/aircraft/highlift_table.js): the wing's own leading and
// trailing edge are measured on the model, and the row becomes one in metres. Null when the wing cannot be measured.
export function measureRow(row, M, W = partsOf(M.pos, M.zone, M.idx, M.nv)) {
  const { pos, zone, idx, nv } = M, q = row.sh; let b = 0; for (let i = 0; i < nv; i++) if (zone[i] === 0) b = Math.max(b, pos[i * 3 + 2]);
  const z0 = q.flap[0] * b - 0.25, T = []; let xa = 1e9, xb = -1e9;
  for (let t = 0; t < idx.length; t += 3) { const v = [idx[t], idx[t + 1], idx[t + 2]]; if (zone[v[0]] !== 0 || (pos[v[0] * 3 + 2] + pos[v[1] * 3 + 2] + pos[v[2] * 3 + 2]) / 3 < z0) continue; const B = W.box.get(W.part[t / 3]), dz = B[5] - B[2], dx = B[3] - B[0]; if (dz < 1.3 && dx > 1.2 * dz) continue; const p = v.map(i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]); T.push(p); for (const c of p) { xa = Math.min(xa, c[0]); xb = Math.max(xb, c[0]); } }
  if (!T.length) return null; const skin = new Skin(T);
  // trailing and leading edge at z: the ends of the longest covered stretch (nacelles and fairings stand apart or are outvoted by the neighbours)
  const run = (z) => { let best = null, a = null; for (let x = xa; x <= xb + 0.05; x += 0.05) { const h = skin.hit(x, z, true) !== null; if (h && a === null) a = x; if (!h && a !== null) { if (!best || x - a > best[1] - best[0]) best = [a, x - 0.05]; a = null; } } return best; };
  const edges = (z) => { const R = [-0.24, -0.12, 0, 0.12, 0.24].map(d => run(z + d)).filter(Boolean); if (R.length < 3) return null; const m = (k) => R.map(r => r[k]).sort((p, r) => p - r)[R.length >> 1]; return { te: m(0), le: m(1), c: m(1) - m(0) }; };
  // the kink of the trailing edge: where the two straight lines through its inner and outer part meet
  const za = q.flap[0] * b, zo = q.flap[2] * b, E = (z) => edges(z); const i0 = E(za + 0.35), i1 = E(lerp(za, q.flap[1] * b, 0.75)), o0 = E(lerp(q.flap[1] * b, zo, 0.3)), o1 = E(zo - 0.3); if (!i0 || !i1 || !o0 || !o1) return null;
  const zi0 = za + 0.35, zi1 = lerp(za, q.flap[1] * b, 0.75), zo0 = lerp(q.flap[1] * b, zo, 0.3), zo1 = zo - 0.3, si = (i1.te - i0.te) / (zi1 - zi0), so = (o1.te - o0.te) / (zo1 - zo0); let zk = Math.abs(si - so) < 0.03 ? q.flap[1] * b : (o0.te - i0.te + si * zi0 - so * zo0) / (si - so); if (!(Math.abs(zk - q.flap[1] * b) < 0.08 * b)) zk = q.flap[1] * b;
  const ti = (z) => i0.te + si * (z - zi0), to = (z) => o0.te + so * (z - zo0), ck = lerp(o0.c, o1.c, (zk - zo0) / (zo1 - zo0)), co = lerp(o0.c, o1.c, (zo - zo0) / (zo1 - zo0)); const [cu, cl, ch] = q.c, w = q.in ?? 1, g = 0.012;
  const a = q.ang, el = [], A = [[0, 0], [0.12, 0], [0.35, a[0]], [0.66, a[1]], [1, a[2]]], AO = q.out ? [...A.slice(0, 4), [1, q.out]] : A, F = q.fow || [[0, 0], [0.12, 0], [0.35, 0.5], [0.66, 0.85], [1, 1]];
  el.push({ k: 'flap', z: [za, zk - g], up: [ti(za) + cu * ck * w, ti(zk) + cu * ck * w], lo: [ti(za) + cl * ck * w, ti(zk) + cl * ck * w], ang: A, fow: F }, { k: 'flap', z: [zk + g, zo], up: [to(zk) + cu * ck, to(zo) + cu * co], lo: [to(zk) + cl * ck, to(zo) + cl * co], ang: AO, fow: F });
  for (const [s0, s1] of q.spl || []) { const inb = (s0 + s1) / 2 * b < zk, z = [Math.max(s0 * b, inb ? za + 0.05 : zk + 0.15), Math.min(s1 * b, inb ? zk - 0.15 : zo)], h = (x) => (inb ? ti(x) + ch * ck * w : to(x) + ch * lerp(ck, co, (x - zk) / (zo - zk))); el.push({ k: 'spoiler', z, hinge: [h(z[0]), h(z[1])], max: 50 }); }
  for (const [s0, s1, m] of q.slat || []) { const z = [s0 * b, s1 * b], e0 = E(z[0] + 0.3), e1 = E(z[1] - 0.3), em = E((z[0] + z[1]) / 2); if (!e0 || !e1 || !em || Math.abs((e0.le + e1.le) / 2 - em.le) > 0.12) { if (em) (row.notes || (row.notes = [])).push(`slat ${z[0].toFixed(1)}: the leading edge is not straight there`); continue; } const s = (e1.le - e0.le) / (z[1] - z[0] - 0.6), le = (x) => e0.le + s * (x - z[0] - 0.3), c = (x) => lerp(e0.c, e1.c, (x - z[0] - 0.3) / (z[1] - z[0] - 0.6)) * (m || 1); const sl = q.sl || [18, 22, 27]; el.push({ k: 'slat', z, up: z.map(x => le(x) - 0.135 * c(x)), lo: z.map(x => le(x) - 0.085 * c(x)), ang: [[0, 0], [0.12, sl[0]], [0.35, sl[0]], [0.66, sl[1]], [1, sl[2]]] }); }
  // the box ends behind the wing's own trailing edge (with room for the fairings' aft cones), ahead of the tailplane
  let aft = 1e9; for (let z = za + 0.1; z < Math.max(...el.map(e => e.z[1])); z += 0.4) { const e = E(z); if (e) aft = Math.min(aft, e.te); }
  return { ...row, x: [Math.max(xa - 0.1, aft - 2.6), xb + 0.1], z0, el };
}

// ---------------------------------------------------------------- the cut
// mesh: { pos, nrm, uv, zone, idx, nv, draws: [{ mat, first, count }], mats }. Returns null (no table row / no wing) or the
// arrays with the new corners appended, the new draw list and the surfaces (reference points = corners without a triangle).
export function cutHighLift(key, M, table = HIGHLIFT) {
  let row = table[key]; if (!row || !(row.el || row.sh)) return null;
  const { pos, nrm, uv, zone, idx, nv } = M; const nt = idx.length / 3; const W = partsOf(pos, zone, idx, nv); if (row.sh && !(row = measureRow(row, M, W))) return null;
  const mats = M.mats.slice(); const matOf = (m) => { mats.push(m); return mats.length - 1; };
  const inner = matOf({ kind: 'dark', color: [0.17, 0.175, 0.17], tex: -1, rough: 0.7, metal: 0, white: 1, hl: 'cove' }), light = matOf({ kind: 'dark', color: [0.62, 0.63, 0.64], tex: -1, rough: 0.5, metal: 0, white: 1, hl: 'inner' });
  const triMat = new Int32Array(nt); for (const d of M.draws) for (let t = d.first / 3; t < (d.first + d.count) / 3; t++) triMat[t] = d.mat;
  const gone = new Uint8Array(nt), out = [], surfaces = [], notes = [];
  const xs = row.x;                                                     // wing box in plan: [aft, fore] of everything cut
  const V = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]];
  for (const sg of [1, -1]) {
    // wing triangles of this side, in |z|; narrow long parts below the wing are flap-track fairings
    const own = [], fair = new Map(), plates = [];
    for (let t = 0; t < nt; t++) {
      const r = W.part[t]; if (r < 0 || gone[t]) continue; const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2]; const zc = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) * sg / 3; if (zc < row.z0) continue;
      const x0 = Math.min(pos[a * 3], pos[b * 3], pos[c * 3]), x1 = Math.max(pos[a * 3], pos[b * 3], pos[c * 3]); if (x1 < xs[0] || x0 > xs[1]) continue;
      const B = W.box.get(r), dz = B[5] - B[2], dx = B[3] - B[0]; const tri = [a, b, c].map(i => { const v = V(i); v[2] *= sg; v[5] *= sg; return v; }); tri.t = t;
      if (zone[a] === 3) { if (dz > 1.3 && B[4] - B[1] < 0.4 * dz) plates.push(tri); continue; }   // (spoiler panels of the 777 models: boxes that lie on the wing, filed under landing gear)
      if (dz < 1.3 && dx > 1.2 * dz && dx > 0.8) { let F = fair.get(r); if (!F) fair.set(r, F = { box: B, tris: [] }); F.tris.push(tri); continue; }
      { const dy = B[4] - B[1], w = Math.max(dx, dz); if (dy > 0.45 && dy > 0.5 * w && w < 2) continue; }   // (hanging sheets: leg doors of the 737 and 767 filed under the wing)
      if (zone[a] !== 0) continue; own.push(tri);
    }
    if (!own.length) { notes.push('no wing on side ' + sg); continue; }
    let skin = new Skin(own);
    { // small separate pieces that hang well below the skin around them (a sliver of the 767's gear door) are not the wing's lower side
      const off = new Set(), seen = new Set(); for (const T of own) { const r = W.part[T.t]; if (seen.has(r)) continue; seen.add(r); const B = W.box.get(r); if (Math.max(B[3] - B[0], B[5] - B[2]) > 1) continue; const x = (B[0] + B[3]) / 2, z = Math.abs(B[2] + B[5]) / 2, v = [[0.5, 0], [-0.5, 0], [0, 0.6], [0, -0.6], [0.4, 0.5], [-0.4, -0.5]].map(([a, b]) => skin.bot(x + a, z + b)).filter(y => y !== null).sort((a, b) => a - b); if (v.length > 2 && v[v.length >> 1] - B[4] > 0.5) off.add(r); }
      if (off.size) { const on = own.filter(T => !off.has(W.part[T.t])); own.length = 0; for (const T of on) own.push(T); skin = new Skin(own); } }
    // working list: polygons { P, m, s } of the triangles any device touches; the others stay in the index
    // is a face on the topmost / lowest surface (most of its middle and of points towards its corners)?
    const probe = (R) => { const c = mid(R), o = [c]; for (const p of R) o.push([lerp(c[0], p[0], 0.6), lerp(c[1], p[1], 0.6), lerp(c[2], p[2], 0.6)]); return o; };
    const onSkin = (R, up) => { const q = probe(R); let k = 0; for (const p of q) { const v = up ? skin.top(p[0], p[2]) : skin.bot(p[0], p[2]); if (v !== null && Math.abs(v - p[1]) < 0.003) k++; } return k > q.length / 2; };
    // the pieces of R that are outer skin (`either`: on the upper or the lower side) to `yes`, the others to `no`; a face that is partly covered is halved until it is one or the other
    const sift = (R, up, either, yes, no = null) => {
      for (const [Q, v] of pick(R, (R, big, depth) => {
        const q = probe(R); let k = 0, near = 0; for (const p of q) { const a = skin.top(p[0], p[2]), b = skin.bot(p[0], p[2]); if (up && a !== null && a - p[1] < 0.06 && (b === null || p[1] - b > a - p[1])) near++; if (either && a !== null && b !== null && a - b < 0.07) k++; else if ((either || up) && a !== null && Math.abs(a - p[1]) < 0.003) k++; else if ((either || !up) && b !== null && Math.abs(b - p[1]) < 0.003) k++; }
        if (k === q.length) return 1; if (!k && either && near === q.length) return 2;   // (a sheet close under the skin shows in the joints between the panels: it rides along)
        return !k && (big < 0.4 || depth > 12) ? 0 : depth > 12 || big < 0.05 ? (k ? 1 : 0) : null; })) if (v) yes(Q, v === 2); else if (no) no(Q); };
    const upper = (R) => { let s = 0; const n = mid(R)[4]; for (const p of probe(R)) { const a = skin.top(p[0], p[2]), b = skin.bot(p[0], p[2]); if (a !== null && b !== null) s += (p[1] - b) - (a - p[1]); } return Math.abs(s) < 0.004 * R.length ? n >= 0 : s > 0; };
    let work = own.map(T => ({ P: [T[0], T[1], T[2]], m: triMat[T.t], s: 0, t: T.t, whole: true }));
    const made = [];                                                    // new faces { P, m, s, z }: never cut again
    const add = (P, m, s) => { if (P.length > 2) made.push({ P, m, s }); };
    const surf = (o) => { surfaces.push({ side: sg, ...o }); return surfaces.length; };
    // a strip between two rows of corners; `tw` = quads twist-free: two triangles each
    const strip = (A, B, m, s) => { for (let i = 0; i + 1 < A.length; i++) { add([A[i], A[i + 1], B[i + 1]], m, s); add([A[i], B[i + 1], B[i]], m, s); } };
    const el = row.el.map(e => ({ ...e }));
    // the devices from the trailing edge forward: a vane (aft element) before its flap, spoilers after the flaps
    const ord = { vane: 0, flap: 1, drop: 1, spoiler: 2, slat: 3 }; el.sort((a, b) => ord[a.k] - ord[b.k]);
    for (const e of el) { if (e.k !== 'spoiler') e.id = surf({ el: e, cls: e.k }); }
    for (const e of el) if (e.k === 'vane') e.par = el.find(q => q.k === 'flap' && Math.abs(q.z[0] - e.z[0]) < 0.3);
    const near = (e, z, ks) => el.some(q => q !== e && ks.includes(q.k) && (Math.abs(q.z[0] - z) < 0.12 || Math.abs(q.z[1] - z) < 0.12));
    const line = (e, L) => (z) => lerp(L[0], L[1], (z - e.z[0]) / (e.z[1] - e.z[0]));
    // --- trailing-edge devices
    for (const e of el) {
      if (e.k !== 'flap' && e.k !== 'vane' && e.k !== 'drop') continue;
      // (z: what is cut; g: where the device really ends, when the model has a gap beside it: the cove runs through behind the gap; `on`: there is no skin to measure in the gap)
      const [za, zb] = e.z, [ga, gb] = e.g || e.z, on = e.g ? (z) => clamp(z, ga + 0.002, gb - 0.002) : (z) => z, xU = line(e, e.up), xL = line(e, e.lo), zm = (ga + gb) / 2, S = e.id, parent = e.par ? e.par.id : 0;
      const sp = e.k === 'flap' || e.k === 'drop' ? el.filter(q => q.k === 'spoiler' && q.z[0] > za - 0.2 && q.z[1] < zb + 0.2) : [];
      const hAt = memo((z) => { const x = Math.max(xU(z), xL(z)); return Math.max(0.05, skin.top(x, z) - skin.bot(x, z)); });
      const nx = e.nose ? line(e, e.nose) : (z) => Math.max(xU(z), xL(z)) + 0.3 * hAt(z);
      const wall = (z) => Math.max(nx(z), xL(z)) + 0.1 + 0.12 * hAt(z);
      const hinge = sp.length ? (z) => { const q = sp.find(q => z >= q.z[0] - 1e-6 && z <= q.z[1] + 1e-6) || sp.reduce((a, b) => (Math.min(Math.abs(a.z[0] - z), Math.abs(a.z[1] - z)) < Math.min(Math.abs(b.z[0] - z), Math.abs(b.z[1] - z)) ? a : b)); return line(q, q.hinge)(z); } : null;
      const deep = (z) => (hinge ? Math.max(hinge(z) + 0.05, wall(z)) : wall(z));
      // lower skin over the bay; where a wheel well opens it, its roof is not taken for the skin: the level of the skin beside it counts
      const low = (x, z0) => { const z = on(z0); let b = skin.bot(x, z); if (b !== null) for (const d of [0.4, -0.4, 0.8]) { const c = skin.bot(x, z + d); if (c !== null && z + d > za && z + d < zb && b - c > 0.08 + 0.25 * Math.abs(d)) b = c - 0.15 * d; } return b; };
      const ends = memo((z0) => { const z = on(z0), xh = hinge(z), xw = Math.min(wall(z), xh - 0.05), t = (skin.top(xh, z) ?? 0), b = low(xw, z) ?? 0; return [xh, xw, t - 0.1, b + 0.3 * ((skin.top(xw, z) ?? b) - b)]; });
      // (in a thin wing, outboard, that floor would come below the lower skin: a skin that runs on to both sides at its level is no roof of a well, and stays)
      const bed = (p) => { const z = on(p[2]), b = skin.bot(p[0], z); if (b === null) return -1e9; for (const d of [0.4, -0.4, 0.8, -0.8, 1.6, -1.6]) { const c = skin.bot(p[0], z + d); if (c !== null && z + d > za && z + d < zb && b - c > 0.08 + 0.25 * Math.abs(d)) return -1e9; } return b + 0.045; };
      const floorY = (p) => { const [xh, xw, y0, y1] = ends(p[2]); return Math.max(lerp(y0, y1, clamp((xh - p[0]) / (xh - xw), 0, 1)), bed(p)); };
      const edU = [], edL = [];
      const next = [];
      for (const w of work) {
        if (w.s) { next.push(w); continue; }
        const P = w.P; let z0 = 1e9, z1 = -1e9, x0 = 1e9; for (const p of P) { z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); x0 = Math.min(x0, p[0]); }
        const xm = Math.max(deep(za), deep(zb)); if (z1 <= za || z0 >= zb || x0 > xm) { next.push(w); continue; }
        const keep = (Q, s = 0) => { if (Q && area(Q) > 1e-7) next.push({ P: Q, m: w.m, s, t: w.t, whole: false }); };
        const a = split(P, p => p[2] - za); let mid0 = a.in; if (!mid0) { next.push(w); continue; }
        const b = split(mid0, p => zb - p[2]); if (!b.in) { next.push(w); continue; }
        const Q = b.in, up = upper(Q), R = split(Q, p => (up ? xU : xL)(p[2]) - p[0]); keep(a.out); keep(b.out);
        // what lies behind the cut moves, the outer skin and what is inside (it shows through the slits of the model); what lies ahead stays; faces inside go, as far as the new cove reaches
        // the model's own end caps beside a gap: a new end face takes their place, both at once would be a patchwork
        const cap = e.g && [[za, ga], [gb, zb]].some(([a, b]) => Q.every(p => p[2] > a - 1e-3 && p[2] < b + 1e-3)) && Math.abs(planeZ(Q)) > 0.7;
        let n = 0; if (!cap) sift(R.in, up, true, (q, under) => { if (!under) n++; keep(q, S); }, (q) => { const c = mid(q), t = skin.top(c[0], c[2]); keep(q, t !== null && t - c[1] > 1.3 ? 0 : S); });
        // of a face only what lies under the floor of the bay stays (halved first: the floor is not one plane)
        const f = (p) => floorY(p) - 0.03 - p[1], floor = (q) => { let id = 1; for (const [R, v] of pick(q, (R, big) => (R.every(p => f(p) > 0.15) ? 0 : big < 0.25 ? id++ : null))) keep(v ? split(R, f).in : R); };
        // (the roof of a wheel well counts as lower skin where the wing is open below it: the floor of the bay takes its place)
        const roof = (q) => { if (up || !hinge) return keep(q); const A = split(q, p => p[0] - deep(p[2])); keep(A.in); floor(A.out); };
        sift(R.out, up, false, roof, (q) => { const A = split(q, p => p[0] - deep(p[2])); keep(A.in); const B = hinge && A.out && split(A.out, p => p[0] - wall(p[2])); if (B && B.in) floor(B.in); });
        if (R.cut && n) (up ? edU : edL).push({ a: R.cut[0], b: R.cut[1], m: w.m });
      }
      work = next;
      if (!edU.length || !edL.length) { notes.push(`${e.k} ${za}: no ${edU.length ? 'lower' : 'upper'} skin cut`); }
      // stations: every place where a cut edge ends, so that the new faces meet the skin corner by corner
      const zs = new Set([za, zb]); for (const E of [...edU, ...edL]) for (const p of [E.a, E.b]) zs.add(clamp(p[2], za, zb)); const n0 = Math.max(2, Math.round((zb - za) / 0.8)); for (let i = 1; i < n0; i++) zs.add(lerp(za, zb, i / n0));
      const must = [za, ga, gb, zb], Z = [...zs].filter(z => must.every(m => Math.abs(z - m) > 0.004)).concat(must).sort((a, b) => a - b).filter((z, i, A) => i === 0 || (must.includes(z) ? z !== A[i - 1] : z - A[i - 1] > 0.004));
      const onEdge = (E, z, y0) => { let best = null; for (const q of E) { const lo = Math.min(q.a[2], q.b[2]), hi = Math.max(q.a[2], q.b[2]); if (z < lo - 1e-6 || z > hi + 1e-6) continue; const f = hi - lo < 1e-9 ? 0 : (z - q.a[2]) / (q.b[2] - q.a[2]), v = mixV(q.a, q.b, f); if (!best || Math.abs(v[1] - y0) < Math.abs(best.v[1] - y0)) best = { v, m: q.m }; } return best; };
      const edgeAt = (E, z, zmid, x, up) => { const y0 = up ? skin.top(x, on(z)) : skin.bot(x, on(z)); // (the edge that covers the middle of the interval, taken at z)
        let q = null, dq = 1e9; const ym = up ? skin.top((up ? xU : xL)(zmid), zmid) : skin.bot(xL(zmid), zmid); for (const g of E) { const lo = Math.min(g.a[2], g.b[2]), hi = Math.max(g.a[2], g.b[2]); if (zmid < lo || zmid > hi || hi - lo < 1e-9) continue; const y = lerp(g.a[1], g.b[1], (zmid - g.a[2]) / (g.b[2] - g.a[2])); if (Math.abs(y - ym) < dq) { dq = Math.abs(y - ym); q = g; } }
        if (q) return { v: mixV(q.a, q.b, (z - q.a[2]) / (q.b[2] - q.a[2])), m: q.m }; const o = onEdge(E, z, y0) || (E.length ? { v: E[0].a.slice(), m: E[0].m } : { v: [x, y0, z, 0, up ? 1 : -1, 0, 0, 0], m: light }); o.v[0] = x; o.v[1] = y0; o.v[2] = z; return o; };
      // profile of the device in front of its skin at one station: [upper row U -> nose, lower row nose -> L] of (x, y)
      const slope = (x, z, up) => { const f = up ? 'top' : 'bot', d = 0.18, a = skin[f](x + d, z), b = skin[f](x - d, z); return a === null || b === null ? 0 : (a - b) / (2 * d); };
      const NU = 9, NL = 6;
      // the trailing lip of the part in front. The aft element of a double-slotted flap dips under the lip of the fore one: its own skin starts a step below, and is what one sees through the slot
      const lipOf = memo((z1) => { const z = on(z1), x0 = xU(z), y0 = skin.top(x0, z); if (e.k === 'vane') for (let x = x0 + 0.002; x < x0 + 0.06; x += 0.002) { const y = skin.top(x, z); if (y !== null && y - y0 > 0.02) return [x, y]; } return null; });
      const slopeU = (z) => { if (!lipOf(z)) return slope(xU(z), z, true); const a = skin.top(xU(z) - 0.005, z), b = skin.top(xU(z) - 0.2, z); return a === null || b === null ? 0 : (a - b) / 0.195; };
      const prof = (z, yU, yL) => { const u = [xU(z), yU], l = [xL(z), yL], xn = nx(z), su = slopeU(z) - 0.06, sl = slope(l[0], z, false);
        const yb = yL + sl * Math.min(0, xn - l[0]) , yt = yU + su * (xn - u[0]); const yn = e.k === 'vane' ? lerp(yb, yt, 0.4) : lerp(yb, yt, 0.42); const N = [xn, yn]; const du = xn - u[0], dl = xn - l[0];
        const A = [u[0] + du * 0.62, u[1] + su * du * 0.62], B = [xn, yn + (yt - yn) * 0.62], C = [xn, yn - (yn - yL) * 0.62], D = [l[0] + dl * 0.55, l[1] + Math.max(sl, 0) * dl * 0.55 + 0.004]; const up = [], lo = [];
        for (let i = 0; i <= NU; i++) up.push(bez(u, A, B, N, i / NU)); for (let i = 0; i <= NL; i++) lo.push(bez(N, C, D, l, i / NL)); return { up, lo, N }; };
      const nrmOf = (row) => row.map((p, i) => { const a = row[Math.max(0, i - 1)], b = row[Math.min(row.length - 1, i + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });   // left of the walk: up / fore / down along U -> N -> L
      // cove of the part in front (fixed wing or parent flap): from the lip (or the spoilers' hinge line) round to the lower lip
      const cove = (z, yU, yL) => { const xw = wall(z), P = []; const T = (x) => skin.top(x, on(z)) ?? yU, Bt = (x) => low(x, z) ?? yL; const h = T(xw) - Bt(xw), rt = e.k === 'vane' ? 0.55 : 0.12;
        if (e.k === 'vane') { const L = lipOf(z) || [xU(z), yU], m = 6; P.push(L); for (let i = 1; i <= m; i++) { const x = lerp(L[0], xw, i / m); P.push([x, T(x) - rt * h * Math.pow(i / m, 0.8)]); } }
        else if (hinge) { const xh = Math.max(hinge(z), xU(z) + 0.1); P.push([xh, T(xh)]); const x1 = Math.max(xh, xw); P.push([lerp(xh, x1, 0.5) + 0.01, T(xh) - 0.10 * h - 0.02]); P.push([x1 + 0.02, T(x1) - 0.3 * h]); }
        else { P.push([xU(z), yU]); for (const f of [0.12, 0.4, 0.75]) { const x = lerp(xU(z), xw, f); P.push([x, T(x) - 0.012 - rt * h * f]); } P.push([xw - 0.01, T(xw) - 0.24 * h]); P.push([xw, T(xw) - 0.4 * h]); }
        P.push([xw - 0.01, Bt(xw) + 0.3 * h]); P.push([lerp(xL(z), xw, 0.72), Bt(lerp(xL(z), xw, 0.72)) + 0.1 * h]); P.push([lerp(xL(z), xw, 0.3), Bt(lerp(xL(z), xw, 0.3)) + 0.03 * h + 0.006]); P.push([xL(z), yL]); return P; };
      const st = Z.map(z => { const u = edgeAt(edU, z, z, xU(z), true), l = edgeAt(edL, z, z, xL(z), false); const p = prof(z, u.v[1], l.v[1]); return { z, yU: u.v[1], yL: l.v[1], p, c: cove(z, u.v[1], l.v[1]) }; });
      if (e.k === 'vane') e.par.hole = [ga, gb].map(z => st.find(q => q.z === z).c);        // (what the aft element leaves open in the ends of its flap)
      for (let i = 0; i + 1 < Z.length; i++) {
        const a = st[i], b = st[i + 1], zmd = (a.z + b.z) / 2; const ua = edgeAt(edU, a.z, zmd, xU(a.z), true), ub = edgeAt(edU, b.z, zmd, xU(b.z), true), la = edgeAt(edL, a.z, zmd, xL(a.z), false), lb = edgeAt(edL, b.z, zmd, xL(b.z), false);
        const rowOf = (q, R, N, src, sgn, end, first) => R.map((p, j) => [p[0], p[1], q.z, sgn * N[j][0], sgn * N[j][1], 0, src.v[6], src.v[7]]);
        const mk = (q, R, src) => { const N = nrmOf(R); return R.map((p, j) => [p[0], p[1], q.z, -N[j][0], -N[j][1], 0, src.v[6], src.v[7]]); }; void rowOf;
        // (walking U -> nose -> L the outside is on the left when x grows to the right and y up: +x then down = clockwise, so outside = left)
        const out2 = (q, R, src) => mk(q, R, src).map(v => { v[3] = -v[3]; v[4] = -v[4]; return v; });
        const uA = out2(a, a.p.up, ua), uB = out2(b, b.p.up, ub), lA = out2(a, a.p.lo, la), lB = out2(b, b.p.lo, lb);
        uA[0].splice(3, 3, ...ua.v.slice(3, 6)); uB[0].splice(3, 3, ...ub.v.slice(3, 6)); lA[NL].splice(3, 3, ...la.v.slice(3, 6)); lB[NL].splice(3, 3, ...lb.v.slice(3, 6)); for (const [p, s] of [[uA, ua], [uB, ub], [lA, la], [lB, lb]]) { const i0 = p === uA || p === uB ? 0 : NL; p[i0][0] = s.v[0]; p[i0][1] = s.v[1]; }
        for (const [r, q] of [[uA[NU], lA[0]], [uB[NU], lB[0]]]) { r[3] = q[3] = 1; r[4] = q[4] = 0; }
        if (zmd > ga && zmd < gb) { strip(uA, uB, ua.m, S); strip(lA, lB, la.m, S); }
        const cA = mk(a, a.c, ua), cB = mk(b, b.c, ub); const last = cA.length - 1; if (!hinge && !lipOf(zmd)) { cA[0][0] = ua.v[0]; cA[0][1] = ua.v[1]; cB[0][0] = ub.v[0]; cB[0][1] = ub.v[1]; } cA[last][0] = la.v[0]; cA[last][1] = la.v[1]; cB[last][0] = lb.v[0]; cB[last][1] = lb.v[1];
        strip(cA, cB, e.k === 'vane' ? light : inner, parent);
      }
      // end faces of the device, and of the part beside it where that does not move
      const TE = (z) => { let x = Math.min(xU(z), xL(z)); while (skin.hit(x - 0.05, z, true) !== null) x -= 0.05; while (skin.hit(x - 0.005, z, true) !== null) x -= 0.005; return x; };
      for (const [z, zin, dir] of [[ga, ga + 0.004, -1], [gb, gb - 0.004, 1]]) {
        const q = st.find(q => q.z === z), xt = TE(zin), xn = nx(z); const inv = (R, x) => { for (let i = 1; i < R.length; i++) { const a = R[i - 1], b = R[i]; if ((x - a[0]) * (x - b[0]) <= 1e-12 && a[0] !== b[0]) return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])); } return null; };
        const X = []; const n = 22; for (let i = 0; i <= n; i++) X.push(lerp(xt, xn, 1 - Math.pow(1 - i / n, 1.5)));
        const yu = (x) => x <= xU(z) ? skin.top(x, zin) ?? q.yU : inv(q.p.up, x) ?? q.p.N[1], yl = (x) => x <= xL(z) ? skin.bot(x, zin) ?? q.yL : inv(q.p.lo, x) ?? q.p.N[1];
        const face = (X, yu, yl, m, s, nz, zf = e.g ? lerp(z, dir < 0 ? za : zb, 0.3) : z) => { const A = [], B = []; for (const x of X) { A.push([x, yu(x), zf, 0, 0, nz, 0, 0]); B.push([x, Math.min(yl(x), yu(x)), zf, 0, 0, nz, 0, 0]); } strip(A, B, m, s); };
        // (e.g: where the skin of the model ends in the gap; the caps it has there are gone, see `cap`)
        if (!e.hole) face(X, yu, yl, light, S, dir);
        else {                                                              // a flap with an aft element ends round the cove: its lip above it, its lower lip below it, the full depth ahead of it
          const H = e.hole[dir < 0 ? 0 : 1], k = H.reduce((b, p, i) => (p[0] > H[b][0] ? i : b), 0), top = H.slice(0, k + 1), low = H.slice(k), xw = H[k][0], row = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)), mid = (x) => (yu(x) + yl(x)) / 2;
          face(row(top[0][0], xw, 12), yu, x => inv(top, x) ?? mid(x), light, S, dir); face(row(low[low.length - 1][0], xw, 8), x => inv(low, x) ?? mid(x), yl, light, S, dir); face(row(xw, xn, 12), yu, yl, light, S, dir);
        }
        const beside = el.some(o => o !== e && ['flap', 'drop', 'vane'].includes(o.k) && o.k !== 'vane' === (e.k !== 'vane') && Math.min(Math.abs(o.z[0] - z), Math.abs(o.z[1] - z)) < 0.12);
        if (!beside && e.k !== 'vane') { const xw = wall(z), Y = []; for (let i = 0; i <= n; i++) Y.push(lerp(xt, Math.max(xw, hinge ? hinge(z) : xw), i / n)); const zw = dir < 0 ? za : zb, zo = zw + dir * (e.g ? 0.008 : 0.004); const src = edgeAt(edU, z, zin, xU(z), true), n0 = made.length; face(Y, x => skin.top(x, zo) ?? q.yU, x => skin.bot(x, zo) ?? q.yL, src.m, 0, -dir, zw); for (let i = n0; i < made.length; i++) for (const v of made[i].P) { v[6] = src.v[6]; v[7] = src.v[7]; } }   // (in the paint of the skin beside it: the wing root is in body colours)
      }
      // reference points for the rig (they take part in the stretch): lip, nose, lower lip at both ends, profile at mid-span
      const zc = zm, um = edgeAt(edU, zc, zc, xU(zc), true).v[1], lm = edgeAt(edL, zc, zc, xL(zc), false).v[1], pm = prof(zc, um, lm); const xt = TE(zc), skU = [], skL = []; for (let i = 0; i <= 12; i++) { const x = lerp(xU(zc), xt, i / 12); skU.push([x, skin.top(x, zc) ?? um]); const x2 = lerp(xL(zc), xt, i / 12); skL.push([x2, skin.bot(x2, zc) ?? lm]); }
      Object.assign(surfaces[S - 1], { ref: { N0: [...st.find(q => q.z === ga).p.N, ga], N1: [...st.find(q => q.z === gb).p.N, gb], lip: [...(lipOf(zc) || [xU(zc), um]), zc], low: [xL(zc), lm, zc] }, prof: [...skL.slice().reverse().map(p => [...p, zc]), ...pm.lo.slice(0, -1).reverse().map(p => [...p, zc]), ...pm.up.slice(0, -1).reverse().map(p => [...p, zc]), ...skU.map(p => [...p, zc])].reverse(), nU: skU.length + pm.up.length - 1, parent });
    }
    // --- spoilers: the upper skin between hinge line and lip, in panels
    for (const e of el) {
      if (e.k !== 'spoiler') continue; const [za, zb] = e.z, xH = line(e, e.hinge); const fl = el.find(q => (q.k === 'flap' || q.k === 'drop') && q.z[0] < (za + zb) / 2 && q.z[1] > (za + zb) / 2); if (!fl) { notes.push('spoiler without a flap'); continue; } const xU = line(fl, fl.up);
      const S = e.id = surf({ el: e, cls: 'spoiler' }); const next = [], edH = [], n = e.n || 1;
      // panels that the model has as slabs of their own, laid on the skin: they move with the skin under them (which goes where the two are one plane, at the hinge)
      const mine = (T) => { const B = W.box.get(W.part[T.t]), x = (B[0] + B[3]) / 2, z = Math.abs(B[2] + B[5]) / 2; return z >= za && z <= zb && x <= xH(z) + 0.4 && x >= xU(z) - 0.8; }; const slab = plates.filter(T => !gone[T.t] && mine(T)), over = slab.length ? new Skin(slab) : null;
      const bare = (R, yes) => { if (!over) return yes(R); for (const [Q, v] of pick(R, (R, big, depth) => { const q = probe(R); let k = 0; for (const p of q) { const y = over.hit(p[0], p[2], true); if (y !== null && y - p[1] < 0.005) k++; } return !k ? 1 : k === q.length && big < 0.15 ? 0 : depth > 14 || big < 0.03 ? (k * 2 < q.length ? 1 : 0) : null; })) if (v) yes(Q); };
      for (const w of work) {
        if (w.s) { next.push(w); continue; } const P = w.P; let z0 = 1e9, z1 = -1e9, x0 = 1e9, x1 = -1e9; for (const p of P) { z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
        if (z1 <= za || z0 >= zb || x0 > Math.max(xH(za), xH(zb)) || x1 < Math.min(xU(za), xU(zb))) { next.push(w); continue; }
        const keep = (Q, s = 0) => { if (Q && area(Q) > 1e-7) next.push({ P: Q, m: w.m, s, t: w.t, whole: false }); };
        const a = split(P, p => p[2] - za), b = a.in && split(a.in, p => zb - p[2]); if (!b || !b.in) { next.push(w); continue; }
        const h = split(b.in, p => xH(p[2]) - p[0]); if (!h.in || area(h.in) < 1e-7) { next.push(w); continue; }
        const c = mid(h.in), t = skin.top(c[0], c[2]), bo = skin.bot(c[0], c[2]); if (t === null || (bo !== null && c[1] - bo < t - c[1])) { next.push(w); continue; }   // the lower half: not here
        keep(a.out); keep(b.out); keep(h.out); const lim = c[4] > 0.3 ? 0.06 : 0.012; let n = 0;      // (faces inside: gone)
        const outer = (R) => { for (const [Q, v] of pick(R, (R, big, depth) => { const c = mid(R), t = skin.top(c[0], c[2]); return t === null || t - c[1] <= lim ? 1 : depth > 12 || big < 0.08 ? 0 : null; })) if (v) { n++; bare(Q, P => keep(P, S)); } };
        if (t - c[1] <= lim) { n++; bare(h.in, R => keep(R, S)); } else outer(h.in); if (h.cut && n) edH.push({ a: h.cut[0], b: h.cut[1], m: w.m });
      }
      work = next;
      for (const T of plates) { if (gone[T.t] || !mine(T)) continue; gone[T.t] = 1; const m = triMat[T.t], A = split([T[0], T[1], T[2]], p => p[2] - za), C = A.in && split(A.in, p => zb - p[2]); for (const [q, s] of [[A.out, 0], [C && C.out, 0], [C && C.in, S]]) if (q && area(q) > 1e-8) { if (!s) { const c = mid(q), y = skin.top(c[0], c[2]); if (y !== null && c[1] - y < 0.008) continue; } made.push({ P: q, m, s }); } }   // (a panel that reaches past the flap is cut there; what is left over in one plane with the skin: dropped)
      // underside: from the lip (no thickness) to the hinge line, then up to it
      const T = (x, z) => skin.top(x, z), th = (z) => Math.min(0.05, 0.05 * (xH(z) - xU(z))); const K = [0, 0.15, 0.5, 0.9, 1], D = [0, 0.7, 1, 1, 0.1];
      const Z = []; const m = Math.max(2, Math.round((zb - za) / 0.6)); for (let i = 0; i <= m; i++) Z.push(lerp(za, zb, i / m)); const rowAt = (z, zi) => K.map((k, j) => { const x = lerp(xU(z), xH(z), k); return [x, T(x, zi) - D[j] * th(z), z, 0, -1, 0, 0, 0]; });
      for (let i = 0; i < m; i++) strip(rowAt(Z[i], clamp(Z[i], za + 0.003, zb - 0.003)), rowAt(Z[i + 1], clamp(Z[i + 1], za + 0.003, zb - 0.003)), light, S);
      for (const [z, zi, nz] of [[za, za + 0.003, -1], [zb, zb - 0.003, 1]]) { const lo = rowAt(z, zi).map(v => { v[4] = 0; v[5] = nz; return v; }); strip(K.map((k, j) => { const x = lo[j][0]; return [x, T(x, zi), z, 0, 0, nz, 0, 0]; }), lo, light, S); }
      void n; Object.assign(surfaces[S - 1], { ref: { N0: [xH(za), T(xH(za), za + 0.003) - 0.01, za], N1: [xH(zb), T(xH(zb), zb - 0.003) - 0.01, zb] } });
    }
    // --- slats
    for (const e of el) {
      if (e.k !== 'slat') continue;
      if (e.own) { const S = e.id, B = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const T of plates) { if (gone[T.t]) continue; const b = W.box.get(W.part[T.t]), z = Math.abs(b[2] + b[5]) / 2; if (z < e.z[0] || z > e.z[1] || b[0] < Math.min(...e.up) - 1.5) continue; gone[T.t] = 1; made.push({ P: [T[0], T[1], T[2]], m: triMat[T.t], s: S }); for (const p of T) for (let k = 0; k < 3; k++) { B[k] = Math.min(B[k], p[k]); B[k + 3] = Math.max(B[k + 3], p[k]); } }
        if (B[0] > 1e8) { notes.push('slat ' + e.z[0] + ': no part of its own'); continue; }
        const at = (z, L) => { let q = null; for (const T of plates) for (const p of T) { if (p[0] < B[0] - 1e-6 || p[0] > B[3] + 1e-6 || p[2] < B[2] - 1e-6 || p[2] > B[5] + 1e-6 || Math.abs(p[2] - z) > 0.1) continue; if (!q || (L ? p[0] > q[0] : p[1] > q[1])) q = p; } return [q[0], q[1], z]; };
        const p0 = at(B[2]), p1 = at(B[5]), l0 = at(B[2], 1), l1 = at(B[5], 1); Object.assign(surfaces[S - 1], { ref: { N0: p0, N1: p1, le: [(l0[0] + l1[0]) / 2, (l0[1] + l1[1]) / 2, (B[2] + B[5]) / 2] }, chord: (l0[0] + l1[0] - p0[0] - p1[0]) / 2 }); continue; }
      const [za, zb] = e.z, xU = line(e, e.up), xL = line(e, e.lo), S = e.id, next = [], edU = [], edL = [];
      const xa = Math.min(xU(za), xU(zb)) - 0.1, xb = Math.max(xU(za), xU(zb), xL(za), xL(zb)) + 3; const secs = new Map();
      // (parts of engines and pylons that a model files under the wing lie lower than this: they are no part of the slat)
      const floorOf = memo((z) => { const zz = clamp(z, za + 0.003, zb - 0.003), t = skin.top(xU(zz), zz), b = skin.bot(xU(zz), zz); return t === null ? -1e9 : Math.max(b ?? -1e9, t - 0.9) - 0.35; });
      const sec = (z) => { const k = Math.round(z * 200); let s = secs.get(k); if (s) return s; const zz = clamp(k / 200, za + 0.003, zb - 0.003), y0 = floorOf(zz), G = skin.section(zz, xU(zz), xb).filter(g => g[1] > y0 || g[3] > y0); let le = -1e9, yle = 0; for (const g of G) for (const i of [0, 2]) if (g[i] > le) { le = g[i]; yle = g[i + 1]; } const yt = skin.top(xU(zz), zz), yb = skin.bot(xU(zz), zz); s = { G, le, yle, cx: xU(zz), cy: yt === null || yb === null ? yle : lerp(yb, yt, 0.5) }; secs.set(k, s); return s; };
      for (const w of work) {
        if (w.s) { next.push(w); continue; } const P = w.P; let z0 = 1e9, z1 = -1e9, x1 = -1e9; for (const p of P) { z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); x1 = Math.max(x1, p[0]); } if (z1 <= za || z0 >= zb || x1 < xa || P.every(p => p[1] < floorOf(p[2]))) { next.push(w); continue; }
        const keep = (Q, s = 0) => { if (Q && area(Q) > 1e-7) next.push({ P: Q, m: w.m, s, t: w.t, whole: false }); };
        const a = split(P, p => p[2] - za), b = a.in && split(a.in, p => zb - p[2]); if (!b || !b.in) { next.push(w); continue; } const Q = b.in; const f = split(Q, p => p[0] - xU(p[2])); if (!f.in || area(f.in) < 1e-7) { next.push(w); continue; }
        const outer = (c) => { const s = sec(c[2]), dx = c[0] - s.cx, dy = c[1] - s.cy, r = Math.hypot(dx, dy), rm = far(s.G, s.cx, s.cy, Math.atan2(dy, dx)); if (r > rm - 0.012) return true; const y = up ? skin.top(c[0], c[2]) : skin.bot(c[0], c[2]); return y !== null && Math.abs(y - c[1]) < 0.003; };   // (behind a step the outermost point in a direction is another one)
        const c = mid(f.in), up = c[1] > sec(c[2]).yle - 1e-6 || mid(Q)[4] > 0.3, R = up ? f : split(Q, p => p[0] - xL(p[2]));
        // the outer faces ahead of the cut move, those of the lower side between the two cuts stay, faces inside go; one that is partly covered is halved until it is one or the other
        const part = (q, yes) => { let n = 0; if (q) for (const [O, v] of pick(q, (R, big, depth) => { let k = 0; const o = probe(R); for (const p of o) if (outer(p)) k++; if (k === o.length) return 1; if (!k && o.every(p => { const y = up ? skin.top(p[0], p[2]) : skin.bot(p[0], p[2]); return y !== null && Math.abs(y - p[1]) < 0.06; })) return 2; return !k && (big < 0.4 || depth > 12) ? 0 : depth > 12 || big < 0.2 ? (k * 2 > o.length ? 1 : 0) : null; })) if (v) { if (v === 1) n++; yes(O); } return n; };   // (2: a sheet close under the skin, seen in the step behind the slat: rides along)
        keep(a.out); keep(b.out); if (up) keep(R.out); else if (R.out) { const g = split(R.out, p => p[0] - xU(p[2])); keep(g.out); part(g.in, (q) => keep(q)); }
        if (part(R.in, (q) => keep(q, S)) && R.cut) (up ? edU : edL).push({ a: R.cut[0], b: R.cut[1], m: w.m });
      }
      work = next; if (!edU.length || !edL.length) { notes.push(`slat ${za}: no ${edU.length ? 'lower' : 'upper'} skin cut`); continue; }
      const zs = new Set([za, zb]); for (const E of [...edU, ...edL]) for (const p of [E.a, E.b]) zs.add(clamp(p[2], za, zb)); const n0 = Math.max(2, Math.round((zb - za) / 0.8)); for (let i = 1; i < n0; i++) zs.add(lerp(za, zb, i / n0)); const Z = [...zs].sort((p, q) => p - q).filter((z, i, A) => i === 0 || i === A.length - 1 || (z - A[i - 1] > 0.004 && zb - z > 0.004));
      const edgeAt = (E, z, zmid, x, up) => { let q = null, dq = 1e9; const ym = up ? skin.top(xU(zmid), zmid) : skin.bot(xL(zmid), zmid); for (const g of E) { const lo = Math.min(g.a[2], g.b[2]), hi = Math.max(g.a[2], g.b[2]); if (zmid < lo - 1e-6 || zmid > hi + 1e-6 || hi - lo < 1e-9) continue; const y = lerp(g.a[1], g.b[1], (zmid - g.a[2]) / (g.b[2] - g.a[2])); if (Math.abs(y - ym) < dq) { dq = Math.abs(y - ym); q = g; } } if (q) return { v: mixV(q.a, q.b, (z - q.a[2]) / (q.b[2] - q.a[2])), m: q.m }; const zi = clamp(z, za + 0.003, zb - 0.003); return { v: [x, (up ? skin.top(x, zi) : skin.bot(x, zi)) ?? 0, z, 0, up ? 1 : -1, 0, E[0].a[6], E[0].a[7]], m: E[0].m }; };
      const NU = 9, NL = 6; const slope = (x, z, up) => { const f = up ? 'top' : 'bot', d = 0.12, p = skin[f](x + d * (up ? 1 : -0.2), z), q = skin[f](x - d, z); return p === null || q === null ? 0 : (p - q) / (d * (up ? 2 : 0.8)); };
      // the back of the slat (k 0.42: hollow, closer to the nose) and the fixed leading edge behind it (k 0.6)
      const prof = (z, yU, yL, k) => { const zi = clamp(z, za + 0.003, zb - 0.003), s = sec(zi), d = s.le - xL(z), u = [xU(z), yU], l = [xL(z), yL], xn = s.le - k * d; const su = slope(u[0], zi, true) - (k < 0.5 ? 0.03 : 0.05), yt = yU + su * (xn - u[0]), yn = lerp(yL, Math.min(yt, yU), 0.45), N = [xn, yn], du = xn - u[0], dl = xn - l[0], b1 = skin.bot(xL(z) + 0.45 * dl, zi), sl = b1 === null ? 0 : clamp((b1 - yL) / (0.45 * dl), 0, 0.8);
        const A = [u[0] + du * 0.6, u[1] + su * du * 0.6], B = [xn, yn + (Math.min(yt, yU) - yn) * 0.6], C = [xn, yn - (yn - yL) * 0.6], D = [l[0] + dl * 0.5, l[1] + sl * dl * 0.5 + 0.004]; const up = [], lo = []; for (let i = 0; i <= NU; i++) up.push(bez(u, A, B, N, i / NU)); for (let i = 0; i <= NL; i++) lo.push(bez(N, C, D, l, i / NL));
        // (never in the plane of the skin over it, nor through it: 8 mm under)
        for (let i = 1; i < NU; i++) { const t = skin.top(up[i][0], zi); if (t !== null) up[i][1] = Math.min(up[i][1], t - 0.008); } for (let i = 1; i < NL; i++) { const t = skin.bot(lo[i][0], zi); if (t !== null) lo[i][1] = Math.max(lo[i][1], t + 0.008); } return [...up, ...lo.slice(1)]; };
      const nr = (R, s) => R.map((p, i) => { const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [s * -dy / l, s * dx / l]; });
      const rowAt = (z, R, src, s) => { const N = nr(R, s); return R.map((p, j) => [p[0], p[1], z, N[j][0], N[j][1], 0, src.v[6], src.v[7]]); };
      for (let i = 0; i + 1 < Z.length; i++) {
        const z0 = Z[i], z1 = Z[i + 1], zm = (z0 + z1) / 2, u0 = edgeAt(edU, z0, zm, xU(z0), true), u1 = edgeAt(edU, z1, zm, xU(z1), true), l0 = edgeAt(edL, z0, zm, xL(z0), false), l1 = edgeAt(edL, z1, zm, xL(z1), false);
        strip(rowAt(z0, prof(z0, u0.v[1], l0.v[1], 0.42), u0, -1), rowAt(z1, prof(z1, u1.v[1], l1.v[1], 0.42), u1, -1), light, S);
        const f0 = rowAt(z0, prof(z0, u0.v[1], l0.v[1], 0.6), u0, 1), f1 = rowAt(z1, prof(z1, u1.v[1], l1.v[1], 0.6), u1, 1); strip(f0, f1, u0.m, 0);
      }
      // end faces: between the outer contour (by angle from the centre) and the back of the slat / the fixed leading edge
      for (const [z, zi, nz] of [[za, za + 0.004, -1], [zb, zb - 0.004, 1]]) {
        const s = sec(zi), u = edgeAt(edU, z, zi, xU(z), true).v, l = edgeAt(edL, z, zi, xL(z), false).v; const back = prof(z, u[1], l[1], 0.42), fix = prof(z, u[1], l[1], 0.6), n = back.length, a0 = Math.atan2(u[1] - s.cy, u[0] - s.cx + 1e-4), a1 = Math.atan2(l[1] - s.cy, l[0] - s.cx);
        const con = back.map((p, i) => { if (i === 0) return [u[0], u[1]]; if (i === n - 1) return [l[0], l[1]]; const ang = Math.atan2(p[1] - s.cy, p[0] - s.cx), r = far(s.G, s.cx, s.cy, ang); return r > 0 ? [s.cx + r * Math.cos(ang), s.cy + r * Math.sin(ang)] : p; }); void a0; void a1;
        const F = (R, N) => R.map(p => [p[0], p[1], z, 0, 0, N, 0, 0]); strip(F(con, nz), F(back, nz), light, S);
        if (!el.some(o => o !== e && o.k === 'slat' && Math.min(Math.abs(o.z[0] - z), Math.abs(o.z[1] - z)) < 0.12)) strip(F(con, -nz), F(fix, -nz), light, 0);
      }
      const zc = (za + zb) / 2, at = (z) => { const zi = clamp(z, za + 0.01, zb - 0.01); return [xU(z), skin.top(xU(z), zi), z]; }, sc = sec(zc); const p0 = at(za), p1 = at(zb), ch = sc.le - xU(zc);
      Object.assign(surfaces[S - 1], { ref: { N0: p0, N1: p1, le: [sc.le, sc.yle, zc] }, chord: ch });
    }
    // --- flap-track fairings: the part aft of the lower lip rides with the flap (as if bolted to it), the part ahead stays.
    // One that is a single piece is cut there and gets a sleeve that reaches into the front part, so that no gap opens
    for (const F of fair.values()) {
      const B = F.box, zc = Math.abs(B[2] + B[5]) / 2; const e = el.find(q => (q.k === 'flap' || q.k === 'drop') && zc > q.z[0] - 0.25 && zc < q.z[1] + 0.25); if (!e) continue; if (B[5] - B[2] < 0.1 && (zc < e.z[0] || zc > e.z[1])) continue;   // (a blade beside the device, the 787's fuel jettison mast: part of the wing)
      const z = clamp(zc, e.z[0] + 0.01, e.z[1] - 0.01), xf = line(e, e.lo)(z), y = skin.bot(xf, z);
      if (y === null || B[0] > xf - 0.35 || B[1] > y) continue;                               // ends ahead of the flap: stays as it is
      // what it has inside the wing goes: with the flap out it would stand up in front of the flap's nose (further aft the wing is thin: there it may show above, and stays)
      const below = (T) => { const a = split([T[0], T[1], T[2]], p => p[0] - xf + 0.6); put(a.out, e.id, T.t); return a.in && split(a.in, p => (skin.hit(p[0], p[2], false) ?? p[1]) + 0.01 - p[1]).in; }, put = (P, s, t) => { if (P && area(P) > 1e-8) made.push({ P, m: triMat[t], s }); };
      if (B[3] < xf + 0.25) { for (const T of F.tris) { gone[T.t] = 1; put(below(T), e.id, T.t); } continue; }
      const loop = []; for (const T of F.tris) { if (Math.min(T[0][0], T[1][0], T[2][0]) > xf + 0.6) continue; gone[T.t] = 1; const Q = below(T); if (!Q) continue; const r = split(Q, p => xf - p[0]); put(r.in, e.id, T.t); put(r.out, 0, T.t); if (r.cut) loop.push({ c: r.cut, m: triMat[T.t] }); }
      if (!loop.length) continue; let y0 = 1e9, y1 = -1e9; for (const { c } of loop) for (const p of c) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      { let l = null, h = null; for (const { c } of loop) for (const p of c) if (p[1] > y1 - 0.12) { if (!l || p[2] < l[2]) l = p; if (!h || p[2] > h[2]) h = p; } if (l !== h && h[2] - l[2] > 0.03) loop.push({ c: [l, h], m: loop[0].m }); }   // (the open top)
      const c = [xf, lerp(y0, y1, 0.6), zc], len = Math.min(0.26, (B[3] - xf) * 0.3), S = e.id;
      const at = (p, f, x) => [xf + x, Math.min(c[1] + (p[1] - c[1]) * f, y1 - (1 - f) * 1.5 * (y1 - y0)), c[2] + (p[2] - c[2]) * f, p[3], p[4], p[5], p[6], p[7]], face = (p, n) => [p[0], p[1], p[2], n, 0, 0, 0, 0];
      for (const { c: [a, b], m } of loop) { const a1 = at(a, 0.96, 0.02), b1 = at(b, 0.96, 0.02), a2 = at(a, 0.7, len), b2 = at(b, 0.7, len); add([a, b, b1], m, S); add([a, b1, a1], m, S); add([a1, b1, b2], m, S); add([a1, b2, a2], m, S); add([face(at(c, 1, len), 1), face(a2, 1), face(b2, 1)], m, S); add([face(c, -1), face(a, -1), face(b, -1)], inner, 0); }
    }
    { const whole = new Set(); for (const w of work) if (w.whole && !w.s) whole.add(w.t); for (const T of own) if (!whole.has(T.t)) gone[T.t] = 1; }   // (cut, or dropped)
    for (const w of work) if (!(w.whole && !w.s)) out.push({ P: w.P, m: w.m, s: w.s, sg }); for (const w of made) out.push({ ...w, sg });
  }
  if (!surfaces.length) return null;
  return assemble(M, mats, triMat, gone, out, surfaces, notes);
}

function assemble(M, mats, triMat, gone, out, surfaces, notes) {
  const { pos, nrm, uv, zone, idx, nv } = M; const per = new Map(); const push = (m, a) => { let L = per.get(m); if (!L) per.set(m, L = []); L.push(a); };
  const P = [], N = [], U = [], Zn = [], C = [], seen = new Map(); let n = nv;
  const vert = (v, sg, m, s) => { const k = s + '|' + m + '|' + Math.round(v[0] * 2e4) + ',' + Math.round(v[1] * 2e4) + ',' + Math.round(v[2] * 2e4) + ',' + Math.round(v[3] * 60) + ',' + Math.round(v[4] * 60) + ',' + Math.round(v[5] * 60) + ',' + Math.round(v[6] * 2e4) + ',' + Math.round(v[7] * 2e4) + ',' + sg; const j = seen.get(k); if (j !== undefined) return j;
    const l = Math.hypot(v[3], v[4], v[5]) || 1; P.push(v[0], v[1], v[2] * sg); N.push(v[3] / l, v[4] / l, v[5] / l * sg); U.push(v[6], v[7]); Zn.push(0); C.push(s ? hlCode(HL_CLASS[surfaces[s - 1].cls], s) : 0); seen.set(k, n); return n++; };
  for (let t = 0; t < gone.length; t++) if (!gone[t]) push(triMat[t], [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]);
  for (const o of out) { const v = o.P.map(p => vert(p, o.sg, o.m, o.s)); for (let i = 1; i + 1 < v.length; i++) { const a = [v[0], v[i], v[i + 1]]; if (a[0] === a[1] || a[1] === a[2] || a[0] === a[2]) continue; push(o.m, o.sg < 0 ? [a[0], a[2], a[1]] : a); } }
  // reference points: corners without a triangle, so that the stretch moves them with the wing
  const refs = []; const ref = (p, sg) => { P.push(p[0], p[1], p[2] * sg); N.push(0, 1, 0); U.push(0, 0); Zn.push(0); C.push(0); refs.push(n); return n++; };
  const S = surfaces.map(s => ({ side: s.side, cls: s.cls, el: s.el, parent: s.parent || 0, nU: s.nU || 0, chord: s.chord || 0, ref: Object.fromEntries(Object.entries(s.ref || {}).map(([k, p]) => [k, ref(p, s.side)])), prof: (s.prof || []).map(p => ref(p, s.side)) }));
  const cat = (A, B, K) => { const o = new K(A.length + B.length); o.set(A); o.set(B, A.length); return o; };
  const I = [], draws = []; for (const d of M.draws.concat(mats.map((_, m) => ({ mat: m })))) { const L = per.get(d.mat); if (!L) continue; per.delete(d.mat); const first = I.length; for (const t of L) I.push(t[0], t[1], t[2]); draws.push({ ...d, mat: d.mat, first, count: I.length - first }); }
  const code = new Float32Array(n); code.set(C, nv);
  return { pos: cat(pos, P, Float32Array), nrm: cat(nrm, N, Float32Array), uv: cat(uv, U, Float32Array), zone: cat(zone, Zn, Uint8Array), nv: n, idx: Uint32Array.from(I), draws, mats, code, surfaces: S, notes, refs };
}

// ---------------------------------------------------------------- the rig
// pos: the drawn (stretched) corners. Returns { n, data: Float32Array(n * HL_ROW * 4), surfaces }: per surface the hinge
// point (+ spoiler share in rad), the unit axis (+ class) and for each setting (angle, dx, dy, 0); angle > 0 = trailing
// edge down, about an axis that points to starboard.
export function rigHighLift(cut, pos, key, table = HIGHLIFT) {
  const S = cut.surfaces, n = S.length, D = new Float32Array(n * HL_ROW * 4), row = table[key]; const g = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const lever = row.lever, info = [];
  const samples = [];
  const order = S.map((_, i) => i).sort((a, b) => (S[a].cls === 'vane'  ? 1 : 0) - (S[b].cls === 'vane' ? 1 : 0));   // (what is carried by a flap after the flap)
  for (const i of order) { const s = S[i];
    const o = i * HL_ROW * 4, e = s.el; if (!s.ref.N0) { samples[i] = []; continue; } let a = g(s.ref.N0), b = g(s.ref.N1); if (a[2] > b[2]) [a, b] = [b, a]; const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), A = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; let P = a.slice(), w = 0; const K = [];
    if (s.cls === 'flap' || s.cls === 'drop') {                              // (a drooped aileron or flaperon turns about a line just under its upper lip: no slot opens)
      const pr = s.prof.map(g), lip = g(s.ref.lip), low = g(s.ref.low), N = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; P = s.cls === 'drop' ? [lip[0], lerp(lip[1], N[1], 0.35), (a[2] + b[2]) / 2] : [N[0], N[1], (a[2] + b[2]) / 2]; const up = pr.slice(0, s.nU);                                   // lip side: trailing edge -> lip -> nose
      const c = lip[0] - Math.min(...pr.map(p => p[0])), hide = N[0] - lip[0];
      for (let k = 0; k <= HL_STEPS; k++) { const f = k / HL_STEPS, d = tab(e.ang, f) * DEG; let dx = 0, dy = 0;
        if (s.cls === 'flap') { const tr = tab(e.fow, f); dx = -tr * Math.max(0, hide - (e.lap ?? 0.012) * c * 3); const gap = (e.gap ?? 0.035) * c * smooth(Math.min(1, tr * 1.1));
          // height of the turned flap under the lip
          const Q = up.map(p => { const x = p[0] - N[0], y = p[1] - N[1]; return [N[0] + dx + x * Math.cos(d) - y * Math.sin(d), N[1] + x * Math.sin(d) + y * Math.cos(d)]; }); let y = null; for (let j = 1; j < Q.length; j++) { const p = Q[j - 1], q = Q[j]; if ((lip[0] - p[0]) * (lip[0] - q[0]) <= 0 && p[0] !== q[0]) { const v = lerp(p[1], q[1], (lip[0] - p[0]) / (q[0] - p[0])); if (y === null || v > y) y = v; } }
          // (and no part of it above the skin just ahead of the lip)
          for (const q of Q) if (q[0] > lip[0] && (y === null || q[1] - 0.0 > y)) y = Math.max(y ?? -1e9, q[1]); if (y !== null && (tr > 0 || d > 0)) dy = lip[1] - gap - y; }
        K.push([d, dx, dy]); }
      info[i] = { hide, c, low };
    } else if (s.cls === 'vane') {
      const par = samples[s.parent - 1], PP = [D[(s.parent - 1) * HL_ROW * 4], D[(s.parent - 1) * HL_ROW * 4 + 1]], pr = s.prof.map(g), lip = g(s.ref.lip), N = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; P = [N[0], N[1], (a[2] + b[2]) / 2]; const up = pr.slice(0, s.nU), c = lip[0] - Math.min(...pr.map(p => p[0])), hide = N[0] - lip[0], rest = Math.max(0, lip[1] - Math.max(...up.filter(p => p[0] >= lip[0] - 0.02).map(p => p[1])));   // (rest: how far it lies under the lip when it is in)
      for (let k = 0; k <= HL_STEPS; k++) { const f = k / HL_STEPS, dr = tab(e.ang, f) * DEG, tr = tab(e.fow, f), dx = -tr * Math.max(0, hide - 0.03 * c), gap = lerp(rest, 0.035 * c, smooth(Math.min(1, tr * 1.1))); const Q = up.map(p => { const x = p[0] - N[0], y = p[1] - N[1]; return [N[0] + dx + x * Math.cos(dr) - y * Math.sin(dr), N[1] + x * Math.sin(dr) + y * Math.cos(dr)]; }); let y = null; for (const q of Q) if (q[0] >= lip[0] - 0.02 && (y === null || q[1] > y)) y = q[1]; const dy = y === null || (!tr && !dr) ? 0 : lip[1] - gap - y;
        // carried by the flap: its turn about its own hinge, then its shift
        const [d0, x0, y0] = par[k], X = N[0] + dx - PP[0], Y = N[1] + dy - PP[1]; K.push([d0 + dr, PP[0] + x0 + X * Math.cos(d0) - Y * Math.sin(d0) - N[0], PP[1] + y0 + X * Math.sin(d0) + Y * Math.cos(d0) - N[1]]); }
    } else if (s.cls === 'slat') {
      const c = s.chord, R = (e.r ?? 1.1) * c; P = [(a[0] + b[0]) / 2 + 0.25 * c, (a[1] + b[1]) / 2 - R, (a[2] + b[2]) / 2]; for (let k = 0; k <= HL_STEPS; k++) K.push([-tab(e.ang, k / HL_STEPS) * DEG, 0, 0]);
    } else if (s.cls === 'spoiler') { w = -(e.max ?? 50) * DEG; for (let k = 0; k <= HL_STEPS; k++) K.push([tab(e.ang || [[0, 0]], k / HL_STEPS) * DEG, 0, 0]); }
    samples[i] = K; D.set([P[0], P[1], P[2], w, A[0], A[1], A[2], HL_CLASS[s.cls]], o); K.forEach((q, k) => D.set([q[0], q[1], q[2], 0], o + 8 + k * 4));
  }
  void lever; return { n, data: D, surfaces: S, info, samples };
}

/** where a corner of surface s is at (flaps, spoilers): the arithmetic of the shaders */
export function hlMove(rig, s, p, flaps, spoilers, normal = false) {
  if (!s) return p; const D = rig.data, o = (s - 1) * HL_ROW * 4, f = clamp(flaps, 0, 1) * HL_STEPS, k = Math.min(HL_STEPS - 1, Math.floor(f)), t = f - k, at = (j) => lerp(D[o + 8 + k * 4 + j], D[o + 12 + k * 4 + j], t); const a = at(0) + D[o + 3] * spoilers, c = Math.cos(a), q = Math.sin(a), A = [D[o + 4], D[o + 5], D[o + 6]], H = normal ? [0, 0, 0] : [D[o], D[o + 1], D[o + 2]];
  const x = p[0] - H[0], y = p[1] - H[1], z = p[2] - H[2], d = (A[0] * x + A[1] * y + A[2] * z) * (1 - c); return [x * c + (A[1] * z - A[2] * y) * q + A[0] * d + H[0] + (normal ? 0 : at(1)), y * c + (A[2] * x - A[0] * z) * q + A[1] * d + H[1] + (normal ? 0 : at(2)), z * c + (A[0] * y - A[1] * x) * q + A[2] * d + H[2]];
}
