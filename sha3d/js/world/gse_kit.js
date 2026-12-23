// Mesh kit of the apron close-range layer (SHA Live 3D): the shapes ground equipment, jet bridges and people are made of (js/world/gse_*.js).
// What separates a model from a photograph at 10 to 50 m is mostly the edges: every box here has a small bevel whose normals turn from one face to the next, so
// that it catches the light, at the price of a plain box (24 vertices). Vertex layout as js/geom.js Geo: pos, nrm, uv, col (rgb + ambient occlusion), extra
// (roughness, metal, material, emission); the materials are those of js/world/gse_shader.js.
// No measured vehicle is copied: sizes are those of common equipment, forms are generic [inf]. x = forward, y = up, z = right, metres.
import { m4, v3 } from '../math.js';
import { earcut } from '../geom.js';
import { GLYPHS } from './gse_glyphs.js';

export const mat = (c, rough = 0.5, metal = 0, id = 0, emis = 0) => ({ c, e: [rough, metal, id, emis] });
/** a counter-clockwise polygon [[x, y], ...] with its corners rounded: r one radius or one per corner, n pieces per arc */
export function roundPoly(P, r, n = 3) {
  const out = [], N = P.length;
  for (let i = 0; i < N; i++) {
    const p = P[i], a = P[(i + N - 1) % N], b = P[(i + 1) % N], R = Array.isArray(r) ? r[i] : (p[2] ?? r); if (!(R > 0)) { out.push([p[0], p[1]]); continue; }
    const da = [a[0] - p[0], a[1] - p[1]], db = [b[0] - p[0], b[1] - p[1]], la = Math.hypot(...da), lb = Math.hypot(...db), k = Math.min(R, 0.49 * la, 0.49 * lb), A = [p[0] + da[0] / la * k, p[1] + da[1] / la * k], B = [p[0] + db[0] / lb * k, p[1] + db[1] / lb * k];
    for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t; out.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1]]); }
  }
  return out;
}
const F6 = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
/** width of a line of text at cap height h */
export const textWidth = (s, h, gap = 0.04) => [...s].reduce((w, c) => w + (c === ' ' ? 34 : GLYPHS[c] ? GLYPHS[c][0] : 0) + gap * 100, -gap * 100) * h / 100;

export class Kit {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.ext = []; this.idx = []; this.M = null; this.S = []; this.k = 1; this.feet = []; }   // (feet: [x, z, radius, width] of the wheels that stand on the ground: gse_near.js draws the dark under them)
  get nv() { return this.pos.length / 3; }
  at(M, f) { const o = this.M; this.M = o ? m4.mul(o, M) : M; f(this); this.M = o; return this; }
  move(x, y, z, f) { return this.at(m4.translate(x, y, z), f); }
  /** f once as it is and once mirrored left to right (z -> -z; the triangles are turned round) */
  both(f) { f(this, 1); const v0 = this.nv, i0 = this.idx.length; const o = this.M; this.M = null; const S = new Kit(); f(S, -1); this.M = o; this.add(S, m4.scale(1, 1, -1), true); return [v0, i0]; }
  v(p, n, m, u = 0, w = 0, ao = 1) {
    if (this.M) { p = m4.xform(this.M, p); n = v3.norm(m4.xdir(this.M, n)); }
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, w); this.col.push(m.c[0], m.c[1], m.c[2], ao); this.ext.push(m.e[0], m.e[1], m.e[2], m.e[3]); return this.nv - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  /** a triangle whose front looks along n (local) */
  triN(a, b, c, n) { const P = this.pos, q = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], A = q(a), k = v3.cross(v3.sub(q(b), A), v3.sub(q(c), A)); if (this.M) n = m4.xdir(this.M, n); if (v3.dot(k, n) >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b); }
  quad(p0, p1, p2, p3, m, uv = null) { const n = v3.norm(v3.cross(v3.sub(p1, p0), v3.sub(p3, p0))), I = [p0, p1, p2, p3].map((p, i) => this.v(p, n, m, uv ? uv[i][0] : 0, uv ? uv[i][1] : 0)); this.idx.push(I[0], I[1], I[2], I[0], I[2], I[3]); }
  /** box with bevelled edges (r); 24 vertices, 44 triangles; r 0: a plain box. skip: faces left out, 'px nx py ny pz nz' */
  box(lo, hi, m, r = 0.02, skip = '') {
    const c = [0, 1, 2].map(i => (lo[i] + hi[i]) / 2), h = [0, 1, 2].map(i => Math.abs(hi[i] - lo[i]) / 2); r = Math.min(r, 0.45 * Math.min(...h) * 2);
    const id = (x, y, z, a) => ((x > 0 ? 1 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 4 : 0)) * 3 + a, b = this.nv;
    for (let k = 0; k < 8; k++) { const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]; for (let a = 0; a < 3; a++) { const p = [0, 1, 2].map(i => c[i] + s[i] * (h[i] - (i === a ? 0 : r))), n = [0, 0, 0]; n[a] = s[a]; this.v(p, n, m, a === 0 ? p[2] : p[0], a === 1 ? p[2] : p[1]); } }
    const nm = ['x', 'y', 'z'];
    for (const [a, p, q] of F6) for (const s of [-1, 1]) { if (skip && skip.includes((s > 0 ? 'p' : 'n') + nm[a])) continue; const S = (i, j) => { const t = [0, 0, 0]; t[a] = s; t[p] = i; t[q] = j; return b + id(t[0], t[1], t[2], a); }, n = [0, 0, 0]; n[a] = s; this.triN(S(-1, -1), S(1, -1), S(1, 1), n); this.triN(S(-1, -1), S(1, 1), S(-1, 1), n); }
    if (!(r > 0)) return this;
    for (const [c0, a, q] of F6) for (const sa of [-1, 1]) for (const sq of [-1, 1]) { const S = (t0, ax) => { const t = [0, 0, 0]; t[c0] = t0; t[a] = sa; t[q] = sq; return b + id(t[0], t[1], t[2], ax); }, n = [0, 0, 0]; n[a] = sa; n[q] = sq; this.triN(S(-1, a), S(1, a), S(1, q), n); this.triN(S(-1, a), S(1, q), S(-1, q), n); }
    for (let k = 0; k < 8; k++) { const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]; this.triN(b + id(...s, 0), b + id(...s, 1), b + id(...s, 2), s); }
    return this;
  }
  /** a profile in the x-y plane (counter-clockwise) drawn out from z0 to z1, side edges bevelled by r; corners below `soft` degrees are smooth */
  prism(P, z0, z1, m, r = 0.02, { soft = 40, side = null, caps = 'both' } = {}) {
    const N = P.length, E = P.map((p, i) => { const q = P[(i + 1) % N], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; }), cs = Math.cos(soft * Math.PI / 180); r = Math.min(r, (z1 - z0) * 0.45);
    const J = P.map((p, i) => { const a = E[(i + N - 1) % N], b = E[i], d = a[0] * b[0] + a[1] * b[1]; let mx = a[0] + b[0], my = a[1] + b[1]; const l = Math.hypot(mx, my) || 1, k = 1 / Math.max(0.4, Math.sqrt((1 + d) / 2)); mx /= l; my /= l; return { in: [p[0] - mx * r * k, p[1] - my * r * k], n: d > cs ? [mx, my] : null }; });
    let run = 0;
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, p = P[i], q = P[j], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 1e-5) continue; const na = J[i].n || E[i], nb = J[j].n || E[i], w = (side && side(i, p, q)) || m; if (w === 'none') { run += L; continue; }
      const A = (z, nz) => this.v([p[0], p[1], z], [na[0], na[1], nz], w, run, z), B = (z, nz) => this.v([q[0], q[1], z], [nb[0], nb[1], nz], w, run + L, z), n = [E[i][0], E[i][1], 0];
      const a0 = A(z0 + r, 0), b0 = B(z0 + r, 0), a1 = A(z1 - r, 0), b1 = B(z1 - r, 0); this.triN(a0, b0, b1, n); this.triN(a0, b1, a1, n);
      if (r > 0) for (const s of [-1, 1]) { if (caps !== 'both' && caps !== (s > 0 ? 'z1' : 'z0')) continue; const z = s > 0 ? z1 : z0, c = this.v([...J[i].in, z], [0, 0, s], w), d = this.v([...J[j].in, z], [0, 0, s], w), a = s > 0 ? a1 : a0, b = s > 0 ? b1 : b0; this.triN(a, b, d, [n[0], n[1], s]); this.triN(a, d, c, [n[0], n[1], s]); }
      run += L; }
    const T = earcut(P); for (const s of [-1, 1]) { if (caps !== 'both' && caps !== (s > 0 ? 'z1' : 'z0')) continue; const b = this.nv; for (const q of J) this.v([q.in[0], q.in[1], s > 0 ? z1 : z0], [0, 0, s], m, q.in[0], q.in[1]); for (let i = 0; i < T.length; i += 3) this.triN(b + T[i], b + T[i + 1], b + T[i + 2], [0, 0, s]); }
    return this;
  }
  /** turned about the local y axis: [[radius, y, material?], ...]; a kink sharper than `soft` stays sharp */
  lathe(P, seg, m, { soft = 45, from = 0, to = 2 * Math.PI } = {}) {
    const cs = Math.cos(soft * Math.PI / 180), n = P.length - 1, E = []; for (let i = 0; i < n; i++) { const dr = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dr, dy) || 1; E.push([dy / l, -dr / l]); }
    for (let i = 0; i < n; i++) { const nn = [E[i - 1], E[i + 1]].map((o, k) => { if (!o || o[0] * E[i][0] + o[1] * E[i][1] < cs) return E[i]; const x = o[0] + E[i][0], y = o[1] + E[i][1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }), w = P[i][2] || m, b = this.nv;
      if (P[i][0] < 1e-6 && P[i + 1][0] < 1e-6) continue;
      for (const [k, e] of [[i, 0], [i + 1, 1]]) for (let j = 0; j <= seg; j++) { const a = from + (to - from) * j / seg, c = Math.cos(a), s = Math.sin(a); this.v([P[k][0] * c, P[k][1], P[k][0] * s], [nn[e][0] * c, nn[e][1], nn[e][0] * s], w, j / seg, P[k][1]); }
      for (let j = 0; j < seg; j++) { const a = b + j, c = a + seg + 1, am = from + (to - from) * (j + 0.5) / seg, o = [E[i][0] * Math.cos(am), E[i][1], E[i][0] * Math.sin(am)]; if (P[i][0] > 1e-6) this.triN(a, a + 1, c + (P[i + 1][0] > 1e-6 ? 1 : 0), o); if (P[i + 1][0] > 1e-6) this.triN(a, c + 1, c, o); } }
    return this;
  }
  /** round bar with flat, slightly bevelled ends from a to b */
  rod(a, b, r, m, seg = 8, bev = 0) { const d = v3.sub(b, a), L = v3.len(d); if (L < 1e-4) return this; const y = v3.mul(d, 1 / L), x = v3.norm(v3.cross(Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], y)), z = v3.cross(x, y), B = new Float32Array([...x, 0, ...y, 0, ...z, 0, ...a, 1]); return this.at(B, () => this.lathe(bev > 0 ? [[0, 0], [r - bev, 0], [r, bev], [r, L - bev], [r - bev, L], [0, L]] : [[0, 0], [r, 0], [r, L], [0, L]], seg, m, { soft: bev > 0 ? 50 : 30 })); }
  /** a bent tube through points (hose, handrail): smooth normals, mitred joints */
  tube(P, r, m, seg = 6) {
    const N = P.length; let up = null; const b = this.nv, ring = [];
    for (let i = 0; i < N; i++) { const t = v3.norm(v3.sub(P[Math.min(N - 1, i + 1)], P[Math.max(0, i - 1)])); let x = up ? v3.sub(up, v3.mul(t, v3.dot(up, t))) : v3.cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t); x = v3.norm(x); up = x; const y = v3.cross(t, x), R = typeof r === 'function' ? r(i / (N - 1)) : r; ring.push(t);
      for (let j = 0; j <= seg; j++) { const a = 2 * Math.PI * j / seg, n = v3.add(v3.mul(x, Math.cos(a)), v3.mul(y, Math.sin(a))); this.v(v3.add(P[i], v3.mul(n, R)), n, m, i, j / seg); } }
    for (let i = 0; i + 1 < N; i++) for (let j = 0; j < seg; j++) { const a = b + i * (seg + 1) + j, c = a + seg + 1; this.idx.push(a, a + 1, c + 1, a, c + 1, c); }
    return this;
  }
  /** rings of points (same number each) joined by a smooth skin; caps: closed ends */
  loft(R, m, { caps = true, closed = true } = {}) {
    const n = R[0].length, K = R.length, b = this.nv; let sgn = 1;
    { const c = (r) => v3.mul(r.reduce((s, p) => v3.add(s, p), [0, 0, 0]), 1 / n), k = K >> 1, C = c(R[k]), a = R[k][0], q = R[k][1], h = R[Math.min(K - 1, k + 1)][0], g = R[Math.max(0, k - 1)][0]; sgn = v3.dot(v3.cross(v3.sub(q, a), v3.sub(h, g)), v3.sub(a, C)) >= 0 ? 1 : -1; }
    const w = closed ? n : n - 1;
    for (let i = 0; i < K; i++) for (let j = 0; j <= w; j++) { const J = j % n, p = R[i][J], dj = v3.sub(R[i][closed ? (J + 1) % n : Math.min(n - 1, J + 1)], R[i][closed ? (J + n - 1) % n : Math.max(0, J - 1)]), di = v3.sub(R[Math.min(K - 1, i + 1)][J], R[Math.max(0, i - 1)][J]); this.v(p, v3.norm(v3.mul(v3.cross(dj, di), sgn)), m, i / (K - 1), j / w); }
    for (let i = 0; i + 1 < K; i++) for (let j = 0; j < w; j++) { const a = b + i * (w + 1) + j, c = a + w + 1; if (sgn > 0) this.idx.push(a, a + 1, c + 1, a, c + 1, c); else this.idx.push(a, c + 1, a + 1, a, c, c + 1); }
    if (caps) for (const i of [0, K - 1]) { const C = v3.mul(R[i].reduce((s, p) => v3.add(s, p), [0, 0, 0]), 1 / n), o = v3.norm(v3.sub(C, v3.mul(R[i ? K - 2 : 1].reduce((s, p) => v3.add(s, p), [0, 0, 0]), 1 / n))), c = this.v(C, o, m), f = this.nv; for (const p of R[i]) this.v(p, o, m); for (let j = 0; j < n; j++) this.triN(c, f + j, f + (j + 1) % n, o); }
    return this;
  }
  /** a wheel on the axis z at (x, r, z), outer side towards `out` (+1 / -1): tyre with shoulders, grooves and bead, dished rim, hub and bolts */
  wheel(x, z, r, w, out, { seg = 20, rim = 0.56, tyre, metal, hub, lugs = 8, y = r, dish = 0.35, twin = false } = {}) {
    if (Math.abs(y - r) < 0.02) { const p = this.M ? m4.xform(this.M, [x, y, z]) : [x, y, z]; this.feet.push([p[0], p[2], r, w]); }
    const h = w / 2, R = r * rim, s = r - R, B = (o) => m4.mul(m4.translate(x, y, z), new Float32Array(o > 0 ? [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1] : [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]));
    const T = [[R, -h * 0.82], [R + 0.45 * s, -h], [r - 0.16 * s, -h * 0.94], [r - 0.03 * s, -h * 0.74], [r, -h * 0.5], [r, h * 0.5], [r - 0.03 * s, h * 0.74], [r - 0.16 * s, h * 0.94], [R + 0.45 * s, h], [R + 0.06 * s, h * 0.9], [R, h * 0.8, metal], [R * 0.93, h * 0.74, metal], [R * 0.86, h * (0.74 - dish), metal], [R * 0.46, h * (0.7 - dish), metal], [R * 0.42, h * 0.62, hub || metal], [R * 0.3, h * 0.72, hub || metal], [0, h * 0.74]];
    this.at(B(out), () => { this.lathe(T, seg, tyre, { soft: 50 }); this.lathe([[0, -h * 0.5], [R, -h * 0.5], [R, -h * 0.82]], Math.max(8, seg >> 1), tyre);
      for (let i = 0; i < lugs; i++) { const a = 2 * Math.PI * (i + 0.5) / lugs; this.move(R * 0.64 * Math.cos(a), h * (0.71 - dish), R * 0.64 * Math.sin(a), () => this.lathe([[r * 0.036, 0], [r * 0.036, r * 0.05], [0, r * 0.05]], 6, hub || metal)); } });
    return this;
  }
  /** a wheel for a distance: a drum with a light disc */
  drumWheel(x, z, r, w, out, tyre, metal, seg = 9) { return this.at(m4.mul(m4.translate(x, r, z), new Float32Array(out > 0 ? [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1] : [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1])), () => this.lathe([[r, -w / 2], [r, w / 2, tyre], [r * 0.56, w / 2, metal], [0, w * 0.4, metal]].map((q, i) => (i ? q : [...q, tyre])), seg, tyre)); }
  /** slanted warning stripes on the rectangle o + u a + v b (a, b 0..1), laid on the face with its front along u x v; n pairs of stripes */
  stripes(o, u, v, n, A, B, slant = 1) {
    const lu = v3.len(u), lv = v3.len(v), st = lu / n / 2, sk = lv * slant, at = (a, b) => v3.add(o, v3.add(v3.mul(u, a / lu), v3.mul(v, b / lv)));
    for (let i = -Math.ceil(Math.abs(sk) / st) - 1; i < 2 * n + Math.ceil(Math.abs(sk) / st) + 1; i++) { let P = [[i * st, 0], [(i + 1) * st, 0], [(i + 1) * st + sk, lv], [i * st + sk, lv]];
      for (const [f] of [[(p) => p[0]], [(p) => lu - p[0]]]) { const Q = []; for (let k = 0; k < P.length; k++) { const p = P[k], q = P[(k + 1) % P.length], a = f(p), b = f(q); if (a >= 0) Q.push(p); if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); Q.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } P = Q; }
      if (P.length < 3) continue; const w = ((i % 2) + 2) % 2 ? A : B, nn = v3.norm(v3.cross(u, v)), b = this.nv; for (const p of P) this.v(at(p[0], p[1]), nn, w, p[0], p[1]); for (let k = 1; k + 1 < P.length; k++) this.triN(b, b + k, b + k + 1, nn); }
    return this;
  }
  /** a flat shape without holes (corners [x, y]) on the plane o + x u + y v, its front along u x v; m: a material, or (x, y) -> material */
  shape(R, o, u, v, m) { const T = earcut(R), n = v3.norm(v3.cross(u, v)), b = this.nv; for (const p of R) this.v(v3.add(o, v3.add(v3.mul(u, p[0]), v3.mul(v, p[1]))), n, typeof m === 'function' ? m(p[0], p[1]) : m, p[0], p[1]); for (let i = 0; i < T.length; i += 3) this.triN(b + T[i], b + T[i + 1], b + T[i + 2], n); return this; }
  /** a line of text (js/world/gse_glyphs.js: capitals, figures, a few Chinese characters), cap height h, from o along the unit vector u, upright along v */
  text(s, o, u, v, h, m, { gap = 0.04, align = 0 } = {}) { let x = -align * textWidth(s, h, gap); const k = h / 100, n = v3.norm(v3.cross(u, v)); for (const c of s) { if (c === ' ' || !GLYPHS[c]) { x += 34 * k + gap * h; continue; } const [w, Q, T] = GLYPHS[c], b = this.nv; for (let i = 0; i < Q.length; i += 2) this.v(v3.add(o, v3.add(v3.mul(u, x + Q[i] * k), v3.mul(v, Q[i + 1] * k))), n, m); for (let i = 0; i < T.length; i += 3) this.triN(b + T[i], b + T[i + 1], b + T[i + 2], n); x += w * k + gap * h; } return this; }
  /** a handrail: posts on the points P, two rails, r the tube's radius, h its height */
  rail(P, h, r, m, { mid = true, seg = 6 } = {}) { const T = P.map(p => [p[0], p[1] + h, p[2]]); this.tube(T, r, m, seg); if (mid) this.tube(P.map(p => [p[0], p[1] + h * 0.52, p[2]]), r * 0.8, m, seg); for (const p of P) this.rod(p, [p[0], p[1] + h, p[2]], r, m, seg); return this; }
  add(K, M = null, flip = false) {
    const b = this.nv, o = this.M ? (M ? m4.mul(this.M, M) : this.M) : M;
    for (let i = 0; i < K.nv; i++) { let p = [K.pos[3 * i], K.pos[3 * i + 1], K.pos[3 * i + 2]], n = [K.nrm[3 * i], K.nrm[3 * i + 1], K.nrm[3 * i + 2]]; if (o) { p = m4.xform(o, p); n = v3.norm(m4.xdir(o, n)); } this.pos.push(...p); this.nrm.push(...n); }
    for (const f of K.feet) { const p = o ? m4.xform(o, [f[0], f[2], f[1]]) : [f[0], f[2], f[1]]; this.feet.push([p[0], p[2], f[2], f[3]]); }
    for (const x of K.uv) this.uv.push(x); for (const x of K.col) this.col.push(x); for (const x of K.ext) this.ext.push(x); for (let i = 0; i < K.idx.length; i += 3) if (flip) this.idx.push(K.idx[i] + b, K.idx[i + 2] + b, K.idx[i + 1] + b); else this.idx.push(K.idx[i] + b, K.idx[i + 1] + b, K.idx[i + 2] + b);
    return this;
  }
  bbox() { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < this.pos.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], this.pos[i + k]); b[k + 3] = Math.max(b[k + 3], this.pos[i + k]); } return b; }
  data(ao = true) { const D = { pos: new Float32Array(this.pos), nrm: new Float32Array(this.nrm), uv: new Float32Array(this.uv), col: new Float32Array(this.col), extra: new Float32Array(this.ext), idx: new Uint32Array(this.idx), bbox: this.bbox() }; if (ao) bakeAO(D, ao === true ? {} : ao); return D; }
}

/** how much of the sky and the lit ground each vertex sees, written into col.a: the mesh is drawn as depth from `dirs` directions on a small raster and every
 *  vertex compared with it (some 30 ms for 10,000 triangles). ground: height of the pavement below which nothing is seen, or null */
export function bakeAO(D, { dirs = 28, res = 88, ground = 0, floor = 0.2, bias = 0.045, groundSee = 0.5 } = {}) {
  const P = D.pos, N = D.nrm, I = D.idx, nv = P.length / 3, b = D.bbox, c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], R = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + 0.01, sum = new Float32Array(nv), full = new Float32Array(nv), Z = new Float32Array(res * res), S = new Float32Array(3 * nv), k = res / (2 * R), bi = Math.max(bias, 1.2 / k);
  for (let q = 0; q < dirs; q++) {
    const y = 1 - 2 * (q + 0.5) / dirs, r = Math.sqrt(1 - y * y), a = q * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)], x = v3.norm(v3.cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), w = v3.cross(d, x), down = ground != null && d[1] < 0;
    Z.fill(-1e9);
    for (let i = 0; i < nv; i++) { const px = P[3 * i] - c[0], py = P[3 * i + 1] - c[1], pz = P[3 * i + 2] - c[2]; S[3 * i] = (px * x[0] + py * x[1] + pz * x[2] + R) * k; S[3 * i + 1] = (px * w[0] + py * w[1] + pz * w[2] + R) * k; S[3 * i + 2] = px * d[0] + py * d[1] + pz * d[2]; }
    for (let t = 0; t < I.length; t += 3) { const A = 3 * I[t], B = 3 * I[t + 1], C = 3 * I[t + 2], ax = S[A], ay = S[A + 1], bx = S[B] - ax, by = S[B + 1] - ay, cx = S[C] - ax, cy = S[C + 1] - ay, den = bx * cy - by * cx; if (Math.abs(den) < 1e-6) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, S[B], S[C]) - 0.5)), x1 = Math.min(res - 1, Math.floor(Math.max(ax, S[B], S[C]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, S[B + 1], S[C + 1]) - 0.5)), y1 = Math.min(res - 1, Math.floor(Math.max(ay, S[B + 1], S[C + 1]) - 0.5)), za = S[A + 2], zb = S[B + 2] - za, zc = S[C + 2] - za;
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const ux = i + 0.5 - ax, uy = j + 0.5 - ay, s = (ux * cy - uy * cx) / den, v = (bx * uy - by * ux) / den; if (s < 0 || v < 0 || s + v > 1) continue; const z = za + s * zb + v * zc, o = j * res + i; if (z > Z[o]) Z[o] = z; } }
    for (let i = 0; i < nv; i++) { const nd = N[3 * i] * d[0] + N[3 * i + 1] * d[1] + N[3 * i + 2] * d[2]; if (nd <= 0.02) continue; full[i] += nd; const o = Math.min(res - 1, S[3 * i + 1] | 0) * res + Math.min(res - 1, S[3 * i] | 0), h = Z[o] - S[3 * i + 2]; if (h > bi + 0.6 * bi * (1 - nd)) continue; sum[i] += nd * (down ? groundSee + (1 - groundSee) * Math.min(1, Math.max(0, (P[3 * i + 1] - ground) / 2.5)) : 1); }
  }
  for (let i = 0; i < nv; i++) D.col[4 * i + 3] *= full[i] > 0 ? Math.max(floor, Math.min(1, 1.06 * sum[i] / full[i]) ** 0.8) : 1; return D;
}
