// Building kit (phase 4, builder W2; docs/phase4_design.md 5): solid shapes for the buildings of data/buildings/buildings.js, made from the data in
// metres: walls with real openings, roofs over any outline, rims, bands, door leaves of every kind, windows with reveals, canopies, tanks, railings.
// Pure JS, Node-importable. Used by js/live/buildings.js and js/world/tower.js.
//
// Height: every shape is given in metres above the ground beside the building; the builder adds the height of the building's base plane at the place
// (`base(x, z)`), so a row that leans with its ramp leans as a whole.
// Texture coordinates are metres along the surface (u to the right as seen from outside, v up); the patterns of the materials 21 to 29 of
// js/shaders/objects.js are worked out from them. Colour alpha = share of the sky light that reaches the surface (1 outside, little inside).
// extra = [roughness, metal, material, parameter]; the parameter is the rib or pane pitch in metres (see MAT).
import { Geo } from '../geom.js';
import { earcut } from './earcut.js';

/** materials of js/shaders/objects.js; p = meaning of extra[3] */
export const MAT = {
  PLAIN: 0,      // smooth paint; p = its own light
  LENS: 14,      // lamp glass, lit at night
  RIB: 21,       // ribbed sheet, upright ribs; p = pitch
  LEAF: 22,      // door leaf: the same ribs, worn foot; p = number of the leaf (0..1), pitch 0.305 m
  BIFOLD: 23,    // leaf with a fold; p = height of the fold
  PLASTER: 24,   // plaster and concrete; p = distance of the joints, 0 = none; -1 = inside of a hangar whose light is on at night
  WINDOW: 25,    // glass with frames; u, v count panes; p = pane width (negative: solar panel; + 100: no blinds), colour = frame, alpha = pane height / 10
  ROOF: 26,      // metal roof with standing seams along the slope; p = pitch, 0 = coated roof without seams
  CAB: 27,       // glass of the tower cab; as WINDOW
  FASCIA: 28,    // ribbed band under a roof; p = pitch
  MESH: 29,      // chain link, needs a blended item; p = width of a mesh
};
export const PITCH = 0.305;   // 12 inch ribbed sheet: read on photographs P3, P5, P6 (about 0.3 m) [inf]
const D2R = Math.PI / 180;
export const dirOf = (h) => [Math.sin(h * D2R), -Math.cos(h * D2R)];
export const hdgOf = (x, z) => { const h = Math.atan2(x, -z) / D2R; return h < 0 ? h + 360 : h; };
export const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
export const area2 = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
/** ring with positive x-z area: walls built from it face outward */
export const ccw = (r) => area2(r) > 0 ? r : r.slice().reverse();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
/** the ring with every side moved inward by d[i] (or d) */
export function inset(ring, d) {
  const n = ring.length, L = [];
  for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], k = typeof d === 'number' ? d : d[i];
    L.push({ p: [a[0] - t[1] * k, a[1] + t[0] * k], t }); }
  return ring.map((q, i) => { const A = L[(i + n - 1) % n], B = L[i], c = A.t[0] * B.t[1] - A.t[1] * B.t[0]; if (Math.abs(c) < 1e-4) return B.p.slice();
    const s = ((B.p[0] - A.p[0]) * B.t[1] - (B.p[1] - A.p[1]) * B.t[0]) / c; return [A.p[0] + A.t[0] * s, A.p[1] + A.t[1] * s]; });
}

/** one side of a ring: middle m, length l, r = to the right seen from outside, n = outward, hdg */
export function faceOf(ring, i) {
  const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  return { i, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l, r: [-t[0], -t[1]], n: [t[1], -t[0]], hdg: hdgOf(t[1], -t[0]) };
}
export const facesOf = (ring) => ring.map((_, i) => faceOf(ring, i));
/** a free-standing face: middle c, outward heading h, width w */
export const faceAt = (c, h, w = 1) => ({ i: -1, m: [c[0], c[1]], l: w, r: dirOf(h - 90), n: dirOf(h), hdg: h });
/** the side that faces heading h; with c the one nearest to it */
export function sideFor(faces, h, c) {
  let best = null, bd = 1e9;
  for (const f of faces) { if (angDiff(f.hdg, h) > 14) continue; let d = -f.l; if (c) { const x = c[0] - f.m[0], z = c[1] - f.m[1]; d = Math.abs(x * f.n[0] + z * f.n[1]) + Math.max(0, Math.abs(x * f.r[0] + z * f.r[1]) - f.l / 2); } if (d < bd) { bd = d; best = f; } }
  return best;
}
export const uOn = (f, c) => (c[0] - f.m[0]) * f.r[0] + (c[1] - f.m[1]) * f.r[1];

/** height of a roof (metres above the base) at a place */
export function roofFn(roof, ring) {
  if (roof.profile) {
    const [cx, cz] = roof.centre, [ux, uz] = roof.axis, P = roof.profile, sl = roof.slope || 0;
    return (x, z) => { const s = (x - cx) * ux + (z - cz) * uz, d = -(x - cx) * uz + (z - cz) * ux; let i = 0; while (i < P.length - 2 && d > P[i + 1][0]) i++;
      const a = P[i], b = P[i + 1], t = clamp((d - a[0]) / ((b[0] - a[0]) || 1), 0, 1); return a[1] + (b[1] - a[1]) * t; };   // the lean along the ridge is in the base plane
  }
  if (roof.kind === 'hip') { const F = facesOf(ring), w = Math.min(...F.map(f => f.l)) / 2; return (x, z) => { const d = Math.min(...F.map(f => -((x - f.m[0]) * f.n[0] + (z - f.m[1]) * f.n[1]))); return roof.eave + (roof.crest_h - roof.eave) * clamp(d / w, 0, 1); }; }
  if (roof.kind === 'mansard') return () => roof.eave;
  return () => 0;
}

export class Kit {
  constructor(base = () => 0) { this.g = new Geo(); this.base = base; this.seed = 1; }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** a point: x, z of the world, h above the base */
  P(x, h, z) { return [x, this.base(x, z) + h, z]; }
  F(f, u, h, o = 0) { const x = f.m[0] + f.r[0] * u + f.n[0] * o, z = f.m[1] + f.r[1] * u + f.n[1] * o; return [x, this.base(x, z) + h, z]; }
  quad(a, b, c, d, col, ext, uv) { this.g.quad(a, b, c, d, col, ext, uv); }
  /** triangle with its own normal */
  tri(a, b, c, col, ext, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    const n = [nx / l, ny / l, nz / l], i = this.g.vert(a, n, col, ext, uv && uv[0]); this.g.vert(b, n, col, ext, uv && uv[1]); this.g.vert(c, n, col, ext, uv && uv[2]); this.g.tri(i, i + 1, i + 2);
  }
  /** upright rectangle on a face, seen from outside; o = distance in front of it */
  panel(f, u0, u1, h0, h1, o, col, ext, uv) { this.quad(this.F(f, u0, h0, o), this.F(f, u1, h0, o), this.F(f, u1, h1, o), this.F(f, u0, h1, o), col, ext, uv || [[u0, h0], [u1, h0], [u1, h1], [u0, h1]]); }
  /** the same rectangle seen from behind */
  back(f, u0, u1, h0, h1, o, col, ext) { this.quad(this.F(f, u1, h0, o), this.F(f, u0, h0, o), this.F(f, u0, h1, o), this.F(f, u1, h1, o), col, ext, [[u1, h0], [u0, h0], [u0, h1], [u1, h1]]); }
  /** level rectangle: up or down */
  flat(f, u0, u1, o0, o1, h, up, col, ext) {
    const p = [this.F(f, u0, h, o1), this.F(f, u1, h, o1), this.F(f, u1, h, o0), this.F(f, u0, h, o0)], t = [[u0, o1], [u1, o1], [u1, o0], [u0, o0]];
    if (up) this.quad(...p, col, ext, t); else this.quad(p[3], p[2], p[1], p[0], col, ext, [t[3], t[2], t[1], t[0]]);
  }
  /** upright cut across the face: a rectangle in the o-h plane at u; right = seen from the right */
  cheek(f, u, o0, o1, h0, h1, right, col, ext) {
    const p = [this.F(f, u, h0, o1), this.F(f, u, h0, o0), this.F(f, u, h1, o0), this.F(f, u, h1, o1)], t = [[o1, h0], [o0, h0], [o0, h1], [o1, h1]];
    if (right) this.quad(...p, col, ext, t); else this.quad(p[1], p[0], p[3], p[2], col, ext, [t[1], t[0], t[3], t[2]]);
  }
  /** box on a face: u0..u1, h0..h1, from o0 (behind) to o1 (in front). skip: letters of the sides left out: f b l r t d (front back left right top down) */
  box(f, u0, u1, h0, h1, o0, o1, col, ext, skip = '', ext2 = null) {
    const e = ext2 || ext;
    if (!skip.includes('f')) this.panel(f, u0, u1, h0, h1, o1, col, ext); if (!skip.includes('b')) this.back(f, u0, u1, h0, h1, o0, col, ext);
    if (!skip.includes('r')) this.cheek(f, u1, o0, o1, h0, h1, true, col, e); if (!skip.includes('l')) this.cheek(f, u0, o0, o1, h0, h1, false, col, e);
    if (!skip.includes('t')) this.flat(f, u0, u1, o0, o1, h1, true, col, e); if (!skip.includes('d')) this.flat(f, u0, u1, o0, o1, h0, false, col, e);
  }
  /** a bar with a rectangular section between two points of the world (absolute heights); w, t: width and thickness, up: which way the width stands */
  bar(a, b, w, t, col, ext, up = [0, 1, 0], caps = true) {
    let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...d); if (l < 1e-6) return; d = d.map(v => v / l);
    let s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]; let q = Math.hypot(...s); if (q < 1e-4) { s = [1, 0, 0]; q = 1; } s = s.map(v => v / q);
    const v = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]];
    const C = (p, i, j) => [0, 1, 2].map(k => p[k] + s[k] * i * t / 2 + v[k] * j * w / 2), A = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(e => C(a, ...e)), B = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(e => C(b, ...e));
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(A[i], B[i], B[j], A[j], col, ext, [[0, 0], [l, 0], [l, w], [0, w]]); }
    if (caps) { this.quad(A[0], A[1], A[2], A[3], col, ext); this.quad(B[3], B[2], B[1], B[0], col, ext); }
  }
  /** round bar between two points of the world */
  rod(a, b, r, col, ext, n = 6, caps = false) {
    let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...d); if (l < 1e-6) return; d = d.map(v => v / l); const u = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let s = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const q = Math.hypot(...s); s = s.map(v => v / q); const v = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
    const g = this.g, i0 = g.nv; for (const [p, w] of [[a, 0], [b, l]]) for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI, c = Math.cos(t), z = Math.sin(t), m = [0, 1, 2].map(k => s[k] * c + v[k] * z); g.vert([0, 1, 2].map(k => p[k] + m[k] * r), m, col, ext, [i / n * 2 * Math.PI * r, w]); }
    for (let i = 0; i < n; i++) { const A = i0 + i, B = A + n + 1; g.tri(A, A + 1, B + 1); g.tri(A, B + 1, B); }
    if (caps) for (const [p, k, sg] of [[a, 0, -1], [b, n + 1, 1]]) { const m = d.map(x => x * sg), c = g.vert(p, m, col, ext, [0, 0]); const j0 = g.nv; for (let i = 0; i <= n; i++) { const o = (i0 + k + i) * 3; g.vert([g.pos[o], g.pos[o + 1], g.pos[o + 2]], m, col, ext, [0, 0]); } for (let i = 0; i < n; i++) sg > 0 ? g.tri(c, j0 + i, j0 + i + 1) : g.tri(c, j0 + i + 1, j0 + i); }
  }
  /** upright round post standing on the base */
  post(x, z, h0, h1, r, col, ext, n = 8) { const y = this.base(x, z); this.rod([x, y + h0, z], [x, y + h1, z], r, col, ext, n, true); }
  /** flat cap over a ring at height h(x, z) or a number; up or down */
  cap(ring, h, up, col, ext) {
    const flat = []; for (const p of ring) flat.push(p[0], p[1]); const t = earcut(flat), H = typeof h === 'function' ? h : () => h;
    const V = ring.map(p => this.P(p[0], H(p[0], p[1]), p[1]));
    for (let i = 0; i < t.length; i += 3) { let a = t[i], b = t[i + 1], c = t[i + 2]; const A = ring[a], B = ring[b], C = ring[c], s = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]); if ((s > 0) !== up) { const k = b; b = c; c = k; }
      this.tri(V[a], V[b], V[c], col, ext, [ring[a], ring[b], ring[c]]); }
  }
  /** level strip between two rings with the same number of corners (soffit of a band, top of a rim) */
  strip(outer, inner, h, up, col, ext, use = () => true) {
    const n = outer.length; for (let i = 0; i < n; i++) { if (!use(i)) continue; const j = (i + 1) % n, a = this.P(outer[i][0], h, outer[i][1]), b = this.P(outer[j][0], h, outer[j][1]), c = this.P(inner[j][0], h, inner[j][1]), d = this.P(inner[i][0], h, inner[i][1]);
      if (Math.hypot(a[0] - d[0], a[2] - d[2]) < 1e-3 && Math.hypot(b[0] - c[0], b[2] - c[2]) < 1e-3) continue; const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (up) this.quad(b, a, d, c, col, ext, [[l, 0], [0, 0], [0, 0.3], [l, 0.3]]); else this.quad(a, b, c, d, col, ext, [[0, 0], [l, 0], [l, 0.3], [0, 0.3]]); }
  }
  /** wall on a face: lower edge h0, upper edge `top` = [[u, h], ...] from left to right, holes = [{ u0, u1, h0, h1 }] (a hole that begins at or below h0 is an opening down to the floor) */
  wall(f, h0, top, holes, col, ext, o = 0) {
    const doors = holes.filter(q => q.h0 <= h0 + 1e-6).sort((a, b) => a.u0 - b.u0), wins = holes.filter(q => q.h0 > h0 + 1e-6), P = [], u0 = top[0][0], u1 = top[top.length - 1][0];
    P.push([u0, h0]); for (const d of doors) { const a = Math.max(d.u0, u0), b = Math.min(d.u1, u1); P.push([a, h0], [a, d.h1], [b, d.h1], [b, h0]); } P.push([u1, h0]);
    for (let i = top.length - 1; i >= 0; i--) P.push([top[i][0], top[i][1]]);
    const pts = P.filter((p, i) => { const q = P[(i + P.length - 1) % P.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; }), flat = []; for (const p of pts) flat.push(p[0], p[1]);
    const hi = []; for (const w of wins) { hi.push(flat.length / 2); flat.push(w.u0, w.h0, w.u0, w.h1, w.u1, w.h1, w.u1, w.h0); }
    const t = earcut(flat, hi.length ? hi : undefined), g = this.g, i0 = g.nv, n = [f.n[0], 0, f.n[1]];
    for (let i = 0; i < flat.length; i += 2) g.vert(this.F(f, flat[i], flat[i + 1], o), n, col, ext, [flat[i], flat[i + 1]]);
    for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]], s = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]); if (Math.abs(s) < 1e-9) continue; s > 0 ? g.tri(i0 + a, i0 + b, i0 + c) : g.tri(i0 + a, i0 + c, i0 + b); }
  }
  /** the four sides of an opening, from the wall (o) back to o - depth */
  reveal(f, q, o, depth, col, ext, sill = true) {
    this.cheek(f, q.u0, o - depth, o, q.h0, q.h1, true, col, ext); this.cheek(f, q.u1, o - depth, o, q.h0, q.h1, false, col, ext); this.flat(f, q.u0, q.u1, o - depth, o, q.h1, false, col, ext); if (sill) this.flat(f, q.u0, q.u1, o - depth, o, q.h0, true, col, ext);
  }
  /** roof over a ring: h(x, z) from roofFn. The outline is cut along the knees of the profile */
  roof(ring, roof, col, ext, lift = 0) {
    const H = roofFn(roof, ring);
    if (roof.kind === 'hip') return this.hip(ring, roof, col, ext);
    if (roof.kind === 'mansard') return this.mansard(ring, roof, col, ext);
    const [cx, cz] = roof.centre, [ux, uz] = roof.axis, flat = []; for (const p of ring) flat.push((p[0] - cx) * ux + (p[1] - cz) * uz, -(p[0] - cx) * uz + (p[1] - cz) * ux);
    const t = earcut(flat), knees = roof.kind === 'flat' ? [] : roof.profile.slice(1, -1).map(p => p[0]), smooth = roof.kind === 'curved', PR = roof.profile;
    const W = (s, d) => [cx + s * ux - d * uz, cz + s * uz + d * ux], slope = (d) => { let i = 0; while (i < PR.length - 2 && d > PR[i + 1][0] + 1e-6) i++; return (PR[i + 1][1] - PR[i][1]) / ((PR[i + 1][0] - PR[i][0]) || 1); };
    const nrm = (d) => { let k = slope(d); if (smooth) { const a = slope(d - 0.3), b = slope(d + 0.3); k = (a + b) / 2; } const l = Math.hypot(1, k); return [k * uz / l, 1 / l, -k * ux / l]; };
    const emit = (poly) => { // polygon in (s, d)
      const dm = poly.reduce((a, p) => a + p[1], 0) / poly.length, g = this.g, i0 = g.nv; for (const p of poly) { const w = W(p[0], p[1]); g.vert(this.P(w[0], H(w[0], w[1]) + lift, w[1]), smooth ? nrm(p[1]) : nrm(dm), col, ext, [p[0], p[1]]); }
      for (let i = 1; i + 1 < poly.length; i++) { const a = poly[0], b = poly[i], c = poly[i + 1], s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(s) < 1e-7) continue; s > 0 ? g.tri(i0, i0 + i + 1, i0 + i) : g.tri(i0, i0 + i, i0 + i + 1); } };
    const cut = (poly, d, keepLow) => { const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], ia = keepLow ? a[1] <= d : a[1] >= d, ib = keepLow ? b[1] <= d : b[1] >= d; if (ia) out.push(a); if (ia !== ib) { const k = (d - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * k, d]); } } return out; };
    for (let i = 0; i < t.length; i += 3) { let rest = [t[i], t[i + 1], t[i + 2]].map(k => [flat[k * 2], flat[k * 2 + 1]]);
      for (const k of knees) { const low = cut(rest, k, true); if (low.length > 2) emit(low); rest = cut(rest, k, false); if (rest.length < 3) break; } if (rest.length > 2) emit(rest); }
  }
  hip(ring, roof, col, ext) {
    const F = facesOf(ring), k = F[0].l >= F[1].l ? 0 : 1, L = F[k], S = F[(k + 1) % 4], w = S.l / 2, c = [(ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2], a = L.l / 2 - w, e = roof.eave, h = roof.crest_h;
    const R0 = [c[0] - L.r[0] * a, c[1] - L.r[1] * a], R1 = [c[0] + L.r[0] * a, c[1] + L.r[1] * a], E = (f, u) => this.F(f, u, e), T = (q) => this.P(q[0], h, q[1]), sl = Math.hypot(w, h - e);
    for (const f of [L, F[(k + 2) % 4]]) { const p = f === L ? R0 : R1, q = f === L ? R1 : R0; this.quad(E(f, -f.l / 2), E(f, f.l / 2), T(q), T(p), col, ext, [[-f.l / 2, 0], [f.l / 2, 0], [a, sl], [-a, sl]]); }
    for (const f of [S, F[(k + 3) % 4]]) { const q = (R0[0] - f.m[0]) ** 2 + (R0[1] - f.m[1]) ** 2 < (R1[0] - f.m[0]) ** 2 + (R1[1] - f.m[1]) ** 2 ? R0 : R1; this.tri(E(f, -f.l / 2), E(f, f.l / 2), T(q), col, ext, [[-w, 0], [w, 0], [0, sl]]); }
  }
  mansard(ring, roof, col, ext) {   // the slope rises inward from the eaves to a crest, then falls to a flat roof
    const crest = inset(ring, roof.inset), foot = inset(ring, roof.inset + 0.35), n = ring.length, V = (p, h) => this.P(p[0], h, p[1]);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]); this.quad(V(ring[j], roof.eave), V(ring[i], roof.eave), V(crest[i], roof.crest_h), V(crest[j], roof.crest_h), col, ext, [[l, 0], [0, 0], [0, 2.7], [l, 2.7]]);
      this.quad(V(crest[j], roof.crest_h), V(crest[i], roof.crest_h), V(foot[i], roof.inner_h), V(foot[j], roof.inner_h), roof.inner_col || col, [0.8, 0, MAT.PLASTER, 0], [[l, 0], [0, 0], [0, 1.6], [l, 1.6]]); }
    this.cap(foot, roof.inner_h, true, roof.inner_col || col, [0.8, 0, MAT.ROOF, 0]);
  }
  /** upper edge of a wall under a roof: [[u, h], ...] with the knees of the profile */
  topLine(f, H, u0 = -f.l / 2, u1 = f.l / 2, roof = null, drop = 0, o = 0) {
    const us = [u0, u1]; if (roof && roof.profile) { const [cx, cz] = roof.centre, [ux, uz] = roof.axis, d = (u) => -(f.m[0] + f.r[0] * u - cx) * uz + (f.m[1] + f.r[1] * u - cz) * ux, a = d(u0), b = d(u1); for (const k of roof.profile) if (Math.abs(b - a) > 1e-6) { const t = (k[0] - a) / (b - a); if (t > 1e-4 && t < 1 - 1e-4) us.push(u0 + (u1 - u0) * t); } }
    us.sort((a, b) => a - b); return us.map(u => [u, H(f.m[0] + f.r[0] * u + f.n[0] * o, f.m[1] + f.r[1] * u + f.n[1] * o) - drop]);
  }
  /** lying round tank with domed ends on two saddles: middle (x, z), heading of its axis, length, diameter, height of its top */
  tank(x, z, hdg, len, dia, top, col, saddle, ladder = true) {
    const a = dirOf(hdg), r = dia / 2, y = this.base(x, z) + top - r, n = 28, g = this.g, e = [0.32, 0, MAT.PLAIN, 0], dome = r * 0.34, half = len / 2 - dome, s = [-a[1], a[0]];
    const prof = []; for (let i = 0; i <= 5; i++) { const t = i / 5 * Math.PI / 2; prof.push([-half - dome * Math.cos(t), r * Math.sin(t), -Math.cos(t) * r / dome, Math.sin(t)]); } for (let i = 5; i >= 0; i--) { const t = i / 5 * Math.PI / 2; prof.push([half + dome * Math.cos(t), r * Math.sin(t), Math.cos(t) * r / dome, Math.sin(t)]); }
    const i0 = g.nv; for (const [w, q, na, nr] of prof) { const l = Math.hypot(na, nr) || 1; for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI, c = Math.cos(t), k = Math.sin(t); g.vert([x + a[0] * w + s[0] * q * c, y + q * k, z + a[1] * w + s[1] * q * c], [(a[0] * na + s[0] * nr * c) / l, nr * k / l, (a[1] * na + s[1] * nr * c) / l], col, e, [w, i / n * 2 * Math.PI * r]); } }
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) { const A = i0 + j * (n + 1) + i, B = A + n + 1; g.tri(A, B + 1, A + 1); g.tri(A, B, B + 1); }
    for (const w of [-half * 0.62, half * 0.62]) { const f = faceAt([x + a[0] * w, z + a[1] * w], hdg, dia); this.box(f, -r * 0.82, r * 0.82, -0.2, top - dia * 0.72, -0.18, 0.18, saddle, [0.85, 0, MAT.PLASTER, 0], 'd'); }
    if (ladder) { const f = faceAt([x + a[0] * (half + dome * 0.2), z + a[1] * (half + dome * 0.2)], hdg, 1), c = [0.45, 0.45, 0.44, 1], q = [0.45, 0.3, 0, 0]; for (const u of [-0.22, 0.22]) this.bar(this.F(f, u, -0.1, dome + 0.14), this.F(f, u, top + 0.75, dome + 0.14), 0.05, 0.05, c, q); for (let h = 0.3; h < top + 0.1; h += 0.32) this.bar(this.F(f, -0.22, h, dome + 0.14), this.F(f, 0.22, h, dome + 0.14), 0.03, 0.03, c, q);
      this.rod(this.P(x, top - 0.05, z), this.P(x, top + 0.35, z), 0.09, c, q, 8, true); this.rod(this.P(x - a[0] * half * 0.45, top - 0.05, z - a[1] * half * 0.45), this.P(x - a[0] * half * 0.45, top + 0.2, z - a[1] * half * 0.45), 0.24, c, q, 10, true); }
  }
  /** railing along points (world x, z) between heights h0 and h1 above the base; rails = heights of the bars as shares */
  railing(pts, h0, h1, closed, col, ext, step = 1.3, rails = [0.52, 1], r = 0.022, yAt = null) {
    const n = pts.length, H = (x, z) => yAt == null ? this.base(x, z) : yAt; for (let i = 0; i < (closed ? n : n - 1); i++) { const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(l / step));
      for (const q of rails) { const y = h0 + (h1 - h0) * q; this.rod([a[0], H(a[0], a[1]) + y, a[1]], [b[0], H(b[0], b[1]) + y, b[1]], r, col, ext, 6, true); }
      for (let j = 0; j < k; j++) { const t = j / k, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; this.rod([x, H(x, z) + h0, z], [x, H(x, z) + h1, z], r, col, ext, 6); } }
    if (!closed) { const p = pts[n - 1]; this.rod([p[0], H(p[0], p[1]) + h0, p[1]], [p[0], H(p[0], p[1]) + h1, p[1]], r, col, ext, 6); }
  }
  data() { return this.g.data(); }
}
