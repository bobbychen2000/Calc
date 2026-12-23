// Small meshes made in code for the close-up detail of an imported airliner model (js/aircraft/detail_77w.js; docs/phase4/moving_parts.md "Detail").
// Pure (no WebGL, no DOM). Vertices come out in the layout of the model's own mesh (js/live/models.js decodeModel), so detail and model are one mesh and one
// draw per texture: pos, nrm, uv, col = [r, g, b, white level], extra = [zone + leg * 0.05 + 16 * part, kind, rough, metal].
export const V = {
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(a[0], a[1], a[2]), unit: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
};
const TAU = 2 * Math.PI, any = (d) => (Math.abs(d[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0]);
/** two directions across `d` (unit): [a, b] with a x b = d */
export function across(d, up = any(d)) { const a = V.unit(V.cross(up, d)); return [a, V.cross(d, a)]; }

const WIDTH = { pos: 3, nrm: 3, uv: 2, col: 4, extra: 4 };
/** the vertices and triangles of one texture, in arrays that grow */
class Buf {
  constructor() { this.n = 0; this.ni = 0; this.cap = 0; this.capI = 0; for (const k in WIDTH) this[k] = new Float32Array(0); this.idx = new Uint32Array(0); }
  room(nv, ni) {
    if (this.n + nv > this.cap) { this.cap = Math.max(4096, Math.ceil((this.n + nv) * 1.6)); for (const k in WIDTH) { const a = new Float32Array(this.cap * WIDTH[k]); a.set(this[k].subarray(0, this.n * WIDTH[k])); this[k] = a; } }
    if (this.ni + ni > this.capI) { this.capI = Math.max(8192, Math.ceil((this.ni + ni) * 1.6)); const a = new Uint32Array(this.capI); a.set(this.idx.subarray(0, this.ni)); this.idx = a; }
  }
}
export class Kit {
  /** mir: -1 mirrors everything to the other side of the aircraft */
  constructor() { this.G = new Map(); this.mir = 1; this.m = null; this.code = 0; this.tris = 0; this.grime = null; }
  buf(tex) { let g = this.G.get(tex); if (!g) this.G.set(tex, g = new Buf()); return g; }
  /** what follows is made of material m { tex, uv, col, white, kind, rough, metal } and carries the code zone + leg * 0.05 + 16 * part */
  use(m, code = this.code) { this.m = m; this.code = code; return this; }
  /**
   * Points and triangles -> the mesh. Normals: each corner takes the mean of the faces around its point that are turned less than `crease` degrees
   * from its own; `shade`: (point) => factor on the colour (what lies deep is darker: no light reaches it, and the renderer only knows the shadow of the sun)
   */
  emit(P, T, { crease = 38, shade = this.grime, uvOf = null } = {}) {
    const m = this.m, tex = m.tex ?? -1; const g = this.buf(tex);
    const nT = T.length, nP = P.length, F = new Float64Array(nT * 4), first = new Int32Array(nP).fill(-1), next = new Int32Array(nT * 3), c = Math.cos(crease * Math.PI / 180), mz = this.mir, made = new Int32Array(nP).fill(-1), more = new Int32Array(nT * 3), n0 = g.n, col = m.col, white = m.white ?? 1, uv0 = m.uv || [0.5, 0.5];   // (faces around a point, and the vertices made for it: linked lists)
    for (let k = 0; k < nT; k++) {
      const t = T[k], a = P[t[0]], b = P[t[1]], d = P[t[2]], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z); if (!(l > 1e-12)) continue; F[k * 4] = x / l; F[k * 4 + 1] = y / l; F[k * 4 + 2] = z / l; F[k * 4 + 3] = l;
      for (let j = 0; j < 3; j++) { next[k * 3 + j] = first[t[j]]; first[t[j]] = k * 3 + j; }
    }
    g.room(nT * 3, nT * 3); const N = g.nrm, { pos, uv, extra, idx } = g, gc = g.col, code = this.code, kind = m.kind ?? 0, rough = m.rough ?? 0.5, metal = m.metal ?? 0; let n = n0, ni = g.ni; const id = [0, 0, 0];
    for (let k = 0; k < nT; k++) {
      if (!F[k * 4 + 3]) continue; const t = T[k], fx = F[k * 4], fy = F[k * 4 + 1], fz = F[k * 4 + 2], q = shade ? Math.round(Math.max(0, Math.min(1, t[3] ?? (shade(P[t[0]]) + shade(P[t[1]]) + shade(P[t[2]])) / 3)) * 24) / 24 : 1;
      for (let j = 0; j < 3; j++) {
        const i = t[j]; let x = 0, y = 0, z = 0; for (let h = first[i]; h >= 0; h = next[h]) { const f = (h / 3 | 0) * 4; if (F[f] * fx + F[f + 1] * fy + F[f + 2] * fz > c) { const w = F[f + 3]; x += F[f] * w; y += F[f + 1] * w; z += F[f + 2] * w; } } const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l;
        // the same point with the same normal is one vertex; the colour of a triangle is flat, taken from its last corner
        const cr = Math.fround(col[0] * q); z *= mz; let v = made[i]; while (v >= 0 && !(N[v * 3] * x + N[v * 3 + 1] * y + N[v * 3 + 2] * z > 0.9996 && (j < 2 || gc[v * 4] === cr))) v = more[v - n0];
        if (v < 0) {
          v = n++; more[v - n0] = made[i]; made[i] = v; const p = P[i], u = uvOf ? uvOf(p, i) : uv0, a = v * 3, b = v * 4; pos[a] = p[0]; pos[a + 1] = p[1]; pos[a + 2] = p[2] * mz; N[a] = x; N[a + 1] = y; N[a + 2] = z; uv[v * 2] = u[0]; uv[v * 2 + 1] = u[1];
          gc[b] = cr; gc[b + 1] = col[1] * q; gc[b + 2] = col[2] * q; gc[b + 3] = q < 1 ? white / Math.pow(Math.max(q, 0.05), 1 / 2.2) : white; extra[b] = code; extra[b + 1] = kind; extra[b + 2] = rough; extra[b + 3] = metal;
        }
        id[j] = v;
      }
      idx[ni++] = mz > 0 ? id[0] : id[1]; idx[ni++] = mz > 0 ? id[1] : id[0]; idx[ni++] = id[2]; this.tris++;
    }
    g.n = n; g.ni = ni; return this;
  }
  /** rows of points -> a surface; closeV: the last point of a row joins the first; caps: the first / last row is filled with a flat (or, with `dome`, a rounded) end */
  grid(R, { closeV = false, closeU = false, cap0 = false, cap1 = false, ...o } = {}) {
    const P = R.flat(), nv = R[0].length, nu = R.length, T = []; const q = (i, j) => (i % nu) * nv + (j % nv);
    for (let i = 0; i < (closeU ? nu : nu - 1); i++) for (let j = 0; j < (closeV ? nv : nv - 1); j++) { const a = q(i, j), b = q(i, j + 1), c = q(i + 1, j), d = q(i + 1, j + 1), sf = o.shade || this.grime, s = sf ? (sf(P[a]) + sf(P[b]) + sf(P[c]) + sf(P[d])) / 4 : undefined; T.push([a, c, b, s], [b, c, d, s]); }
    for (const [on, i] of [[cap0, 0], [cap1, nu - 1]]) if (on) { const c = R[i].reduce((a, p) => V.add(a, p, 1 / nv), [0, 0, 0]), k = P.push(c) - 1; for (let j = 0; j < (closeV ? nv : nv - 1); j++) T.push(i ? [q(i, j), k, q(i, j + 1)] : [q(i, j + 1), k, q(i, j)]); }
    return this.emit(P, T, o);
  }
  /** a tube along a path; r: a radius or one per point; round: the path is a smooth curve through its points */
  tube(path, r, seg = 8, { round = 0, cap = true, flat = 1, up = null, ...o } = {}) {
    let L = path, rr = Array.isArray(r) ? r : null; if (round) { L = spline(path, round); if (rr) { const s = path.length - 1; rr = L.map((_, i) => { const u = i / (L.length - 1) * s, k = Math.min(s - 1, Math.floor(u)); return rr[k] + (rr[k + 1] - rr[k]) * (u - k); }); } }
    const n = L.length, D = L.map((p, i) => V.unit(V.sub(L[Math.min(n - 1, i + 1)], L[Math.max(0, i - 1)]))); let [a] = across(D[0], up || undefined); const R = [];
    for (let i = 0; i < n; i++) { a = V.unit(V.sub(a, V.mul(D[i], V.dot(a, D[i])))); const b = V.cross(D[i], a), q = rr ? rr[i] : r; R.push(Array.from({ length: seg }, (_, j) => { const t = j / seg * TAU; return V.add(V.add(L[i], a, Math.cos(t) * q), b, Math.sin(t) * q * flat); })); }
    return this.grid(R, { closeV: true, cap0: cap, cap1: cap, ...o });
  }
  cyl(a, b, r, r2 = r, seg = 16, o = {}) { return this.tube([a, b], [r, r2], seg, o); }
  /** a surface of revolution: prof = [[along, radius], ..] from c along the unit vector d */
  lathe(c, d, prof, seg = 24, o = {}) {
    const [a, b] = across(d); return this.grid(prof.map(([x, r]) => Array.from({ length: seg }, (_, j) => { const t = j / seg * TAU; return V.add(V.add(V.add(c, d, x), a, Math.cos(t) * r), b, Math.sin(t) * r); })), { closeV: true, ...o });
  }
  /** a box with rounded edges: centre, half sizes, axes (default x, y, z); bev: width of the bevel */
  box(c, h, ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], bev = 0.12 * Math.min(...h), o = {}) {
    const pt = (x, y, z) => V.add(V.add(V.add(c, ax[0], x), ax[1], y), ax[2], z), ring = (x, k) => { const y = h[1] - k, z = h[2] - k, b = bev; return [[y - b, z], [-(y - b), z], [-y, z - b], [-y, -(z - b)], [-(y - b), -z], [y - b, -z], [y, -(z - b)], [y, z - b]].map(([p, q]) => pt(x, p, q)); };
    return this.grid([ring(-h[0], bev), ring(-h[0] + bev, 0), ring(h[0] - bev, 0), ring(h[0], bev)], { closeV: true, cap0: true, cap1: true, crease: 50, ...o });
  }
  /** a beam between two points: rectangular (w across x `up`, t the other way), with rounded edges */
  beam(a, b, w, t = w, up = null, bev = undefined) { const d = V.unit(V.sub(b, a)), [p, q] = across(d, up || undefined); return this.box(V.mix(a, b, 0.5), [V.len(V.sub(b, a)) / 2, w / 2, t / 2], [d, q, p], bev ?? 0.18 * Math.min(w, t)); }
  /** a flat plate: outline in the plane (u, v) of the frame { o, u, v, n }, thickness t along n; bend: (u, v) => height of the plate along n (a curved door) */
  plate(L, f, t, { bend = null, sub = 0, edge = 0, ...o } = {}) {
    const S = sub ? refine(L, sub) : { P: L, T: ears(L) }, at = (p, h) => V.add(V.add(V.add(f.o, f.u, p[0]), f.v, p[1]), f.n, h + (bend ? bend(p[0], p[1]) : 0)), n = S.P.length, P = [...S.P.map(p => at(p, t / 2)), ...S.P.map(p => at(p, -t / 2))], T = []; for (const [a, b, c] of S.T) T.push([a, b, c], [n + a, n + c, n + b]);
    const E = new Map(); for (const [a, b, c] of S.T) for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = y * 65536 + x; if (E.has(k)) E.delete(k); else E.set(x * 65536 + y, [x, y]); } for (const [x, y] of E.values()) T.push([x, n + x, y], [y, n + x, n + y]);
    return this.emit(P, T, { crease: 30, ...o });
  }
  /** a triangle of the model taken over as it is (corner = { p, n, u, c: colour and white level, e: extra }), for parts that are cut or made rounder; tex: its texture */
  raw(tex, L) {
    const g = this.buf(tex), b = g.n; g.room(L.length, L.length * 3); for (const q of L) { const v = g.n++; g.pos.set(q.p, v * 3); g.nrm.set(q.n, v * 3); g.uv.set(q.u, v * 2); g.col.set(q.c, v * 4); g.extra.set(q.e, v * 4); }
    for (let i = 1; i + 1 < L.length; i++) { g.idx[g.ni++] = b; g.idx[g.ni++] = b + i; g.idx[g.ni++] = b + i + 1; this.tris++; }
  }
  /** everything built so far: Map texture -> arrays */
  done() { const o = new Map(); for (const [t, g] of this.G) { const a = { idx: g.idx.subarray(0, g.ni) }; for (const k in WIDTH) a[k] = g[k].subarray(0, g.n * WIDTH[k]); o.set(t, a); } return o; }
}
/** a joint between two sheets: a fine dark ribbon, w wide, lift above the surface at(u, v) -> [x, y, z], from A = [u, v] to B in n pieces; out: a direction away from the body */
export function seam(K, at, A, B, { w = 0.009, n = 8, lift = 0.0025, out = null } = {}) {
  const e = 1e-3, R = []; for (let i = 0; i <= n; i++) { const t = i / n, u = A[0] + (B[0] - A[0]) * t, v = A[1] + (B[1] - A[1]) * t, p = at(u, v); let N = V.cross(V.sub(at(u + e, v), at(u - e, v)), V.sub(at(u, v + e), at(u, v - e))); N = V.unit(N); if (out && V.dot(N, out(p)) < 0) N = V.mul(N, -1);
    const a = at(A[0] + (B[0] - A[0]) * Math.max(0, t - 0.02), A[1] + (B[1] - A[1]) * Math.max(0, t - 0.02)), b = at(A[0] + (B[0] - A[0]) * Math.min(1, t + 0.02), A[1] + (B[1] - A[1]) * Math.min(1, t + 0.02)), s = V.mul(V.unit(V.cross(N, V.sub(b, a))), w / 2), q = V.add(p, N, lift); R.push([V.sub(q, s), V.add(q, s)]); }
  K.grid(R, { crease: 80 });
}
/** a smooth curve through the points (centripetal enough: Catmull-Rom), n pieces per span */
export function spline(P, n = 6) {
  const o = [], N = P.length; for (let i = 0; i < N - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(N - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; o.push([0, 1, 2].map(q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))); } } o.push(P[N - 1]); return o;
}
const area2 = (L) => { let s = 0; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; };
/** triangles of a simple polygon (ear clipping), counter-clockwise */
export function ears(L) {
  const I = L.map((_, i) => i); if (area2(L) < 0) I.reverse(); const T = [], cr = (a, b, c) => (L[b][0] - L[a][0]) * (L[c][1] - L[a][1]) - (L[b][1] - L[a][1]) * (L[c][0] - L[a][0]); let guard = 0;
  while (I.length > 3 && guard++ < 5000) { let done = false; for (let k = 0; k < I.length; k++) { const a = I[(k + I.length - 1) % I.length], b = I[k], c = I[(k + 1) % I.length]; if (cr(a, b, c) <= 1e-12) continue; if (I.some(p => p !== a && p !== b && p !== c && cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0)) continue; T.push([a, b, c]); I.splice(k, 1); done = true; break; } if (!done) break; }
  if (I.length === 3) T.push([I[0], I[1], I[2]]); return T;
}
/** the same polygon in triangles with edges no longer than `s` (for plates that bend) */
function refine(L, s) {
  let P = L.map(p => p.slice()), T = ears(L); for (let pass = 0; pass < 6; pass++) { const mid = new Map(), N = []; let cut = false; const m = (a, b) => { const l = Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]); if (l <= s) return -1; const k = Math.min(a, b) * 65536 + Math.max(a, b); let v = mid.get(k); if (v === undefined) mid.set(k, v = P.push([(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2]) - 1); cut = true; return v; };
    for (const [a, b, c] of T) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); const poly = [a]; if (ab >= 0) poly.push(ab); poly.push(b); if (bc >= 0) poly.push(bc); poly.push(c); if (ca >= 0) poly.push(ca); if (poly.length === 6) N.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]); else if (poly.length === 3) N.push([a, b, c]); else { const st = poly.findIndex((v, i) => v !== a && v !== b && v !== c); const r = [...poly.slice(st), ...poly.slice(0, st)]; for (let i = 1; i + 1 < r.length; i++) N.push([r[0], r[i], r[i + 1]]); } }
    T = N; if (!cut) break; } return { P, T };
}
/**
 * A hole in a mesh, seen along the axis `ax` (1: from below): what of the triangle (three corners [x, y, z, ...more]) lies outside the convex outline
 * (points [a, b] in the other two axes, counter-clockwise) -> { out: list of convex polygons, inner: what lies inside }, or null when the outline does not touch it
 */
export function outside(tri, O, ax = 1) {
  const [i, j] = ax === 1 ? [0, 2] : ax === 0 ? [1, 2] : [0, 1], n = O.length; let inner = tri, out = [];
  for (let k = 0; k < n; k++) { const a = O[k], b = O[(k + 1) % n], d = (p) => (b[0] - a[0]) * (p[j] - a[1]) - (b[1] - a[1]) * (p[i] - a[0]); const A = [], B = []; for (let q = 0; q < inner.length; q++) { const p = inner[q], r = inner[(q + 1) % inner.length], dp = d(p), dr = d(r); (dp >= 0 ? A : B).push(p); if ((dp > 1e-9 && dr < -1e-9) || (dp < -1e-9 && dr > 1e-9)) { const t = dp / (dp - dr), m = p.map((x, c) => x + (r[c] - x) * t); A.push(m); B.push(m); } } if (A.length < 3) return null; if (B.length >= 3) out.push(B); inner = A; }
  return { out, inner };
}
