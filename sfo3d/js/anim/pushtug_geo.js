// Shape of the push-back tug (js/anim/pushtug.js moves it): a wide-body towbarless tractor.
//
// Size: Goldhofer AST-1X data sheet DSH_AST-1X_EN-imp, 09/2023: 374 in long, 177 in wide, wheelbase 217 in, rear overhang 43 in, deck 65 / 56 in, cab
// lifted 87 in, tyres 17.5-25. Parts and their proportions: read off the three photographs in the maker's brochure BRO_AST-1X_EN-imp (read 23 Dec 2026;
// scaled by the width and the wheelbase; reference only, nothing traced or copied, no name or logo). Colours are generic [inferred].
//
// Frame: x forward (cab end), y up, z to the right; origin on the ground at the rear axle. Every surface is built with its own normals: round things
// are smooth, folded sheet has a 2 cm rounded edge. About 25,000 triangles, most of them in the four wheels (64 sides, 26 lugs a shoulder).
import { Geo } from '../geom.js';

export const WB = 5.51, FRONT = 8.41, REAR = -1.09, HALF = 2.25;
const AXLE = 0.665, R_TYRE = 0.68, ARCH = 0.80, ARCH_R = 0.705, SILL = 0.27;                        // the axle sits 15 mm lower than the free radius: the tyre stands on a flat patch; the rear arch ends under the lower deck
const white = [0.80, 0.81, 0.81, 1], dark = [0.035, 0.036, 0.04, 1], grey = [0.10, 0.105, 0.115, 1], glass = [0.03, 0.035, 0.04, 1], amber = [0.95, 0.42, 0.03, 1], lamp = [0.85, 0.86, 0.85, 1], red = [0.5, 0.03, 0.02, 1],
  rubber = [0.022, 0.022, 0.023, 1], steel = [0.42, 0.43, 0.44, 1], hubGrey = [0.16, 0.165, 0.175, 1], yellow = [0.80, 0.50, 0.02, 1], seam = [0.16, 0.16, 0.165, 1], hole = [0.012, 0.012, 0.013, 1];
const P = [0.38, 0, 0, 0], D = [0.8, 0, 0, 0], M = [0.45, 0.75, 0, 0], GL = [0.07, 0, 0, 0], RUB = [0.9, 0, 0, 0], LENS = [0.12, 0, 0, 0], HEAD = [0.12, 0, 14, 0];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

class Part extends Geo {
  // grid of points p[i][j] with normals n[i][j]
  net(p, n, c, e) { const b = this.nv, w = p[0].length; for (let i = 0; i < p.length; i++) for (let j = 0; j < w; j++) this.vert(p[i][j], n[i][j], typeof c === 'function' ? c(i, j) : c, e); for (let i = 0; i + 1 < p.length; i++) for (let j = 0; j + 1 < w; j++) { const a = b + i * w + j; this.idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } }
  face(q, n, c, e) { const b = this.nv; for (const p of q) this.vert(p, n, c, e); for (let k = 2; k < q.length; k++) this.idx.push(b, b + k - 1, b + k); }     // flat convex polygon
  // side profile (x, y) swept from z0 to z1 with its long edges rounded by r at the ends named in `round` ('0', '1'); round: angles below `soft` share normals
  slab(poly, z0, z1, c, e, { r = 0.02, ends = '01', soft = 0.5, edge = null } = {}) {
    let a = 0; const N = poly.length; for (let i = 0; i < N; i++) { const p = poly[i], q = poly[(i + 1) % N]; a += p[0] * q[1] - q[0] * p[1]; } const S = a > 0 ? poly : poly.slice().reverse();
    const en = S.map((p, i) => { const q = S[(i + 1) % N], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });
    const inset = (d) => S.map((p, i) => { const m = en[(i + N - 1) % N], n = en[i], k = d / Math.max(0.35, 1 + m[0] * n[0] + m[1] * n[1]); return [p[0] - (m[0] + n[0]) * k, p[1] - (m[1] + n[1]) * k]; });
    const vn = (i, at) => { const m = en[(i + N - 1) % N], n = en[i]; const o = at ? m : n, other = at ? n : m; if (Math.acos(Math.max(-1, Math.min(1, m[0] * n[0] + m[1] * n[1]))) > soft) return o; const s = [o[0] + other[0], o[1] + other[1]], l = Math.hypot(...s); return [s[0] / l, s[1] / l]; };   // at: end of the edge before the corner
    // rings from z0 to z1: [z, inset, share of the normal along z]
    const R0 = ends.includes('0') ? r : 0, R1 = ends.includes('1') ? r : 0, s = Math.SQRT1_2, k = 1 - s; const rings = []; if (R0) rings.push([z0, R0, -1], [z0 + R0 * k, R0 * k, -s], [z0 + R0, 0, 0]); else rings.push([z0, 0, 0]); if (R1) rings.push([z1 - R1, 0, 0], [z1 - R1 * k, R1 * k, s], [z1, R1, 1]); else rings.push([z1, 0, 0]);
    const V = rings.map(([, d]) => inset(d));
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, n0 = vn(i, false), n1 = vn(j, true), col = edge ? edge(S[i], S[j]) || c : c; const pts = [], nrm = [];
      for (let q = 0; q < rings.length; q++) { const [z, , t] = rings[q], h = Math.sqrt(1 - t * t); pts.push([[V[q][i][0], V[q][i][1], z], [V[q][j][0], V[q][j][1], z]]); nrm.push([[n0[0] * h, n0[1] * h, t], [n1[0] * h, n1[1] * h, t]]); }
      this.net(pts, nrm, col, e); }
    for (const [q, t] of [[0, -1], [rings.length - 1, 1]]) { const z = rings[q][0], h = new Geo(); h.cap(V[q], 0, c, e, true); const b = this.nv; for (let i = 0; i < h.nv; i++) this.vert([h.pos[i * 3], h.pos[i * 3 + 2], z], [0, 0, t], c, e); for (let i = 0; i < h.idx.length; i++) this.idx.push(b + h.idx[i]); }
  }
  // the same for a plan (x, z) swept from y0 to y1
  plate(plan, y0, y1, c, e, o) { const h = new Part(); h.slab(plan, y0, y1, c, e, o); const b = this.nv; for (let i = 0; i < h.nv; i++) { this.pos.push(h.pos[i * 3], h.pos[i * 3 + 2], h.pos[i * 3 + 1]); this.nrm.push(h.nrm[i * 3], h.nrm[i * 3 + 2], h.nrm[i * 3 + 1]); } this.col.push(...h.col); this.ext.push(...h.ext); this.uv.push(...h.uv); for (const k of h.idx) this.idx.push(b + k); }
  // ring surface about an axis along z through (cx, cy): profile [[radius, z], ...]; hard: indices where the profile has a corner; bend(p) moves points
  turn(prof, seg, cx, cy, side, c, e, { hard = [], bend = null } = {}) {
    let run = [prof[0]]; const runs = []; for (let k = 1; k < prof.length; k++) { run.push(prof[k]); if (hard.includes(k) || k === prof.length - 1) { runs.push(run); run = [prof[k]]; } }
    for (const q of runs) { const p = [], n = []; for (let k = 0; k < q.length; k++) { const a = q[Math.max(0, k - 1)], b = q[Math.min(q.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nr = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; const pp = [], nn = [];
      for (let i = 0; i <= seg; i++) { const t = i / seg * 2 * Math.PI, C = Math.cos(t), S = Math.sin(t); let v = [cx + q[k][0] * C, cy + q[k][0] * S, q[k][1]]; if (bend) v = bend(v); pp.push([v[0], v[1], v[2] * side]); nn.push([nr * C, nr * S, nz * side]); } p.push(pp); n.push(nn); } this.net(p, n, c, e); }
  }
  // every triangle turned so that it faces the way its normals point (the material lights the back of a surface from behind)
  outward() { const Q = this.pos, N = this.nrm, I = this.idx, v = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]]; for (let k = 0; k < I.length; k += 3) { const [a, b, c] = [I[k], I[k + 1], I[k + 2]], n = cross(sub(v(Q, b), v(Q, a)), sub(v(Q, c), v(Q, a))), m = [0, 1, 2].map(q => N[a * 3 + q] + N[b * 3 + q] + N[c * 3 + q]); if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) { I[k + 1] = c; I[k + 2] = b; } } return this; }
  // round bar through points, radius r; the bends are rounded by radius b
  tube(path, r, c, e, { sides = 8, b = 0.06, steps = 4 } = {}) {
    const Q = [path[0]]; for (let i = 1; i + 1 < path.length; i++) { const [u, v, w] = [path[i - 1], path[i], path[i + 1]], d0 = sub(u, v), d1 = sub(w, v), l0 = Math.hypot(...d0), l1 = Math.hypot(...d1), k = Math.min(b, l0 * 0.45, l1 * 0.45), A = v.map((q, j) => q + d0[j] / l0 * k), B = v.map((q, j) => q + d1[j] / l1 * k); for (let s = 0; s <= steps; s++) { const t = s / steps; Q.push(v.map((q, j) => A[j] * (1 - t) ** 2 + 2 * q * t * (1 - t) + B[j] * t * t)); } } Q.push(path[path.length - 1]);
    let up = null; const p = [], n = []; for (let i = 0; i < Q.length; i++) { const d = unit(sub(Q[Math.min(Q.length - 1, i + 1)], Q[Math.max(0, i - 1)])); if (!up) up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const s = unit(cross(d, up)); up = cross(s, d); const pp = [], nn = []; for (let k = 0; k <= sides; k++) { const t = k / sides * 2 * Math.PI, m = s.map((v, j) => v * Math.cos(t) + up[j] * Math.sin(t)); nn.push(m); pp.push(Q[i].map((v, j) => v + m[j] * r)); } p.push(pp); n.push(nn); } this.net(p, n, c, e);
  }
  // box with corners rounded on all four long edges (along z)
  pad(x0, y0, x1, y1, z0, z1, r, c, e, ends = '01') { const q = [], R = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2); for (const [x, y, a] of [[x1 - R, y0 + R, -90], [x1 - R, y1 - R, 0], [x0 + R, y1 - R, 90], [x0 + R, y0 + R, 180]]) for (let k = 0; k <= 2; k++) { const t = (a + k * 45) * Math.PI / 180; q.push([x + R * Math.cos(t), y + R * Math.sin(t)]); } this.slab(q, z0, z1, c, e, { r: Math.min(0.012, R / 2), soft: 0.9, ends }); }
}

// a wheel: tyre on a rolled rim with a hub, 5 studs of 10 in sight each half turn; axis at (cx, AXLE), outer face towards side (1 right, -1 left)
function wheel(g, cx, side) {
  const z1 = HALF - 0.03, w = 0.445, zm = z1 - w / 2, z0 = z1 - w, r0 = R_TYRE - 0.024;                    // r0: ground of the grooves
  const flat = ([x, y, z]) => { const y0 = 0.004, load = Math.max(0, 1 - y / 0.42) ** 2; return [x, Math.max(y, y0), zm + (z - zm) * (1 + 0.07 * load)]; };  // flat on the ground, the side walls bulge over the patch
  const wall = (s) => [[0.352, w / 2 - 0.045], [0.385, w / 2 - 0.018], [0.44, w / 2 - 0.004], [0.52, w / 2], [0.59, w / 2 - 0.010], [0.632, w / 2 - 0.030], [r0, w / 2 - 0.062], [r0 + 0.002, w / 2 - 0.12]].map(([r, z]) => [r, zm + s * z]);
  g.turn([...wall(-1).filter((_, k) => k === 0 || k === 5), ...wall(1).reverse()], 64, cx, AXLE, side, rubber, RUB, { bend: flat });
  // tread: 26 lugs a shoulder, set off by half a pitch left and right, from the middle over the shoulder
  // (on the inner shoulder only their tops)
  const n = 26, pitch = 2 * Math.PI / n, path = [[0.012, R_TYRE - 0.003], [0.160, R_TYRE - 0.002], [0.196, R_TYRE - 0.028], [0.2095, R_TYRE - 0.062]], base = [[0.012, r0 - 0.004], [0.160, r0 - 0.010], [0.186, r0 - 0.03], [0.2, r0 - 0.056]], J = path.length - 1;
  for (const s of [-1, 1]) for (let k = 0; k < n; k++) { const a0 = (k + (s > 0 ? 0.5 : 0)) * pitch, half = (j) => pitch * (0.27 + 0.05 * j / J), lean = (j) => -s * 0.11 * (1 - j / J) * pitch * 2; const at = (j, u, q) => { const t = a0 + lean(j) + u, [z, r] = q[j]; return flat([cx + r * Math.cos(t), AXLE + r * Math.sin(t), zm + s * z]); }, fin = (v) => [v[0], v[1], v[2] * side];
    const T = path.map((_, j) => [fin(at(j, -half(j), path)), fin(at(j, half(j), path))]), B = path.map((_, j) => [fin(at(j, -half(j) * 1.25, base)), fin(at(j, half(j) * 1.25, base))]); const nt = path.map(([z, r], j) => { const a = path[Math.max(0, j - 1)], b = path[Math.min(J, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nr = (b[0] - a[0]) / l, nz = -(b[1] - a[1]) / l, t = a0 + lean(j); return [nr * Math.cos(t), nr * Math.sin(t), nz * s * side]; });
    g.net(T, nt.map(v => [v, v]), rubber, RUB); if (s < 0) continue; for (const u of [0, 1]) { const t = a0 + (u ? 1 : -1) * half(0), q = [-Math.sin(t) * (u ? 1 : -1), Math.cos(t) * (u ? 1 : -1), 0]; g.net(T.map((v, j) => [v[u], B[j][u]]), T.map(() => [q, q]), rubber, RUB); }
    g.face([T[0][0], T[0][1], B[0][1], B[0][0]], [0, 0, -s * side], rubber, RUB); }
  // rim: rolled flange, tapered bead seat, well; disc with stud ring; planetary hub drum
  g.turn([[0.386, z1 - 0.030], [0.394, z1 - 0.018], [0.391, z1 - 0.005], [0.380, z1 - 0.001], [0.368, z1 - 0.008], [0.356, z1 - 0.028], [0.336, z1 - 0.054], [0.318, z1 - 0.175]], 48, cx, AXLE, side, lamp, [0.35, 0.1, 0, 0]);
  g.turn([[0.318, z1 - 0.175], [0.295, z1 - 0.185], [0.245, z1 - 0.150], [0.205, z1 - 0.148]], 48, cx, AXLE, side, lamp, [0.42, 0.1, 0, 0]);
  g.turn([[0.202, z1 - 0.148], [0.196, z1 - 0.060], [0.186, z1 - 0.040], [0.150, z1 - 0.036], [0.146, z1 - 0.024], [0.0005, z1 - 0.018]], 36, cx, AXLE, side, hubGrey, [0.4, 0.2, 0, 0], { hard: [1, 2, 3, 4] });
  const stud = (r, a, z, d, h, c, sides = 6) => { const x = cx + r * Math.cos(a), y = AXLE + r * Math.sin(a), q = []; for (let k = 0; k < sides; k++) { const t = k / sides * 2 * Math.PI + a; q.push([x + d * Math.cos(t), y + d * Math.sin(t)]); } const [za, zb] = side > 0 ? [z, z + h] : [-z - h, -z]; g.slab(q, za, zb, c, [0.4, 0.6, 0, 0], { ends: '', soft: 0.1 }); };
  for (let k = 0; k < 10; k++) stud(0.226, (k + 0.5) / 10 * 2 * Math.PI, z1 - 0.150, 0.0135, 0.03, steel); for (let k = 0; k < 8; k++) stud(0.168, k / 8 * 2 * Math.PI, z1 - 0.040, 0.008, 0.012, steel);
  stud(0.105, 0.6, z1 - 0.024, 0.014, 0.010, steel); g.turn([[0.03, z0 - 0.04], [0.36, z0 + 0.06], [0.36, z1 - 0.16]], 24, cx, AXLE, side, hole, D);                             // brake side, closes the view through the rim
}

export function tugGeo() {
  const g = new Part(), S2 = [-1, 1], ord = (a, b) => a < b ? [a, b] : [b, a];
  // ---- the two side beams with open round wheel arches
  const A = (cx) => cx ? ARCH : ARCH_R, arch = (cx) => { const r = A(cx), out = [[cx + r, SILL]]; for (let i = 0; i <= 36; i++) { const a = Math.PI * i / 36; out.push([cx + r * Math.cos(a), AXLE + r * Math.sin(a)]); } out.push([cx - r, SILL]); return out; };
  const curve = (cx, cy, r, a0, a1, n = 6) => { const o = []; for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };
  const NOSE = 7.12, side = [[NOSE, SILL], ...curve(NOSE - 0.05, 1.61, 0.05, 0, 90), [4.62, 1.66], [4.5, 1.65], [3.0, 1.445], [2.86, 1.43], ...curve(-0.86, 1.31, 0.12, 90, 180), [-0.98, SILL]], beam = [...side, ...arch(0).reverse(), ...arch(WB).reverse()];
  const inArch = (p, q) => [0, WB].some(c => [p, q].every(v => Math.abs(v[0] - c) < A(c) + 0.01 && (v[1] < AXLE + 1e-6 ? Math.abs(Math.abs(v[0] - c) - A(c)) < 0.01 : Math.abs(Math.hypot(v[0] - c, v[1] - AXLE) - A(c)) < 0.01))) ? dark : null;
  for (const s of S2) {
    const Z = (a, b) => ord(s * a, s * b), out = s > 0 ? '1' : '0', skin = (x0, y0, x1, y1, c, e, h = 0.005) => { const [a, b] = Z(HALF - 0.004, HALF + h); g.box([x0, y0, a], [x1, y1, b], c, e); };
    { const [a, b] = Z(1.62, HALF); g.slab(beam, a, b, white, P, { ends: out, edge: inArch }); const [c, d] = Z(0.98, 1.625); g.slab(side, c, d, white, P, { ends: s > 0 ? '0' : '1' }); }     // (the inner half has no arch)
    // wheel housings: what is seen behind the tyre, and the rolled lip round the arch
    for (const cx of [0, WB]) { const r = A(cx), [a, b] = Z(1.615, 1.63); g.slab([...arch(cx)], a, b, hole, D, { ends: '' });
      const lip = [[cx + r - 0.012, SILL], ...arch(cx).slice(1, -1).map(([x, y]) => [cx + (x - cx) * (1 - 0.012 / r), AXLE + (y - AXLE) * (1 - 0.012 / r)]), [cx - r + 0.012, SILL]];
      const p = lip.map(([x, y], i) => { const d = i === 0 || i === lip.length - 1 ? [Math.sign(x - cx), 0] : unit([x - cx, Math.max(0, y - AXLE), 0]); return [[0, HALF - 0.10], [0, HALF + 0.016], [0.010, HALF + 0.024], [0.034, HALF + 0.024], [0.044, HALF + 0.014], [0.044, HALF - 0.004]].map(([o, z]) => [x + d[0] * o, y + d[1] * o, s * z]); }), nn = lip.map(([x, y], i) => { const d = i === 0 || i === lip.length - 1 ? [Math.sign(x - cx), 0] : unit([x - cx, Math.max(0, y - AXLE), 0]); return [[-1, 0], [-0.75, 0.66], [-0.3, 0.95], [0.3, 0.95], [0.75, 0.66], [1, 0]].map(([o, z]) => [d[0] * o, d[1] * o, s * z]); });
      g.net(p, nn, dark, RUB); wheel(g, cx, s); }
    // skirt between the wheels, sill under the cabinet
    { const [a, b] = Z(HALF - 0.03, HALF + 0.012); g.slab([[ARCH + 0.05, SILL - 0.01], [WB - ARCH - 0.05, SILL - 0.01], [WB - ARCH - 0.05, 0.575], [ARCH + 0.05, 0.545]], a, b, grey, P, { r: 0.008, ends: out }); g.slab([[WB + ARCH + 0.05, SILL - 0.01], [NOSE + 0.01, SILL - 0.01], [NOSE + 0.01, 0.36], [WB + ARCH + 0.05, 0.36]], a, b, grey, P, { r: 0.008, ends: out }); }
    { const [a, b] = Z(0.97, HALF - 0.02); g.box([NOSE - 0.02, SILL - 0.01, a], [NOSE + 0.01, 0.36, b], grey, P); }                              // and across its front, under the step
    skin(2.52, 0.38, 2.57, 0.45, hole, D, 0.014);
    // seams of the covers: they follow the deck; handles, breathers, side marker
    const line = (x0, y0, x1, y1, t = 0.007) => { const l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l * t / 2, ny = (x1 - x0) / l * t / 2, [a, b] = Z(HALF - 0.004, HALF + 0.0022); g.slab([[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]], a, b, seam, D, { ends: '' }); };
    line(ARCH + 0.05, 1.175, 2.86, 1.175); line(2.86, 1.175, WB - ARCH - 0.05, 1.42); line(2.86, 0.56, 2.86, 1.425); line(ARCH + 0.05, 0.86, WB - ARCH - 0.05, 0.86); line(ARCH + 0.05, 0.80, WB - ARCH - 0.05, 0.80);
    line(WB + ARCH + 0.09, 1.36, NOSE, 1.36); line(WB + ARCH + 0.09, 0.90, NOSE, 0.90); line(WB + ARCH + 0.09, 0.37, WB + ARCH + 0.09, 1.63); line(ARCH + 0.05, 1.10, ARCH + 0.05, 1.42, 0.005);
    for (const [x, y] of [[1.75, 1.255], [3.75, 1.385]]) { const [a, b] = Z(HALF - 0.004, HALF + 0.004); g.pad(x, y, x + 0.16, y + 0.06, a, b, 0.012, hole, D, ''); const [d, e] = Z(HALF, HALF + 0.012); g.box([x + 0.03, y + 0.018, d], [x + 0.13, y + 0.034, e], grey, M); }
    for (let k = 0; k < 3; k++) skin(WB - ARCH - 0.24 + k * 0.045, 0.90, WB - ARCH - 0.218 + k * 0.045, 1.15, hole, D, 0.004);
    { const [a, b] = Z(HALF, HALF + 0.03); g.pad(WB - 0.045, 1.525, WB + 0.045, 1.595, a, b, 0.02, amber, LENS, out); g.pad(-0.99, 1.30, -0.90, 1.355, a, b, 0.018, amber, LENS, out); }
    // rivets along the front cover, bolts of the arch panels
    for (let k = 0; k < 9; k++) skin(WB + ARCH + 0.115, 0.45 + k * 0.142, WB + ARCH + 0.127, 0.462 + k * 0.142, seam, D, 0.004);
    // ---- front of the cabinet: louvres, handles, door with its hinges
    const f = NOSE, front = (z0, y0, z1, y1, c, e, h = 0.005) => { const [a, b] = Z(z0, z1); g.box([f - 0.004, y0, a], [f + h, y1, b], c, e); };
    for (const z of [1.10, 1.68]) { for (let k = 0; k < 5; k++) { const y = 1.41 + k * 0.042, [a, b] = Z(z, z + 0.46); g.box([f - 0.004, y, a], [f + 0.002, y + 0.020, b], hole, D); g.face(s > 0 ? [[f + 0.018, y + 0.016, b], [f + 0.018, y + 0.016, a], [f, y + 0.034, a], [f, y + 0.034, b]] : [[f + 0.018, y + 0.016, b], [f + 0.018, y + 0.016, a], [f, y + 0.034, a], [f, y + 0.034, b]], unit([1, 1, 0]), white, P); } front(z + 0.14, 1.345, z + 0.32, 1.36, grey, D, 0.035); }
    front(1.0, 1.385, 2.24, 1.391, seam, D, 0.002); front(1.30, 0.55, 1.306, 1.25, seam, D, 0.002); front(1.86, 0.55, 1.866, 1.25, seam, D, 0.002); front(1.30, 1.25, 1.866, 1.256, seam, D, 0.002); front(1.30, 0.55, 1.866, 0.556, seam, D, 0.002); front(1.80, 0.86, 1.83, 0.96, grey, D, 0.02); for (const y of [0.66, 1.12]) front(1.29, y, 1.315, y + 0.09, grey, D, 0.016);
    // ---- step up to the cab: plate with cleats, hazard edge, hand rail, extinguisher
    const plan = [[NOSE - 0.02, 0.93], [8.34, 0.93], [8.34, 1.36], [7.74, 2.235], [NOSE - 0.02, 2.235]].map(([x, z]) => [x, s * z]); g.plate(plan, 0.285, 0.40, grey, P, { r: 0.012 });
    for (let i = 0; i < 9; i++) for (let j = 0; j < 12; j++) { const x = 7.22 + i * 0.115 + (j % 2) * 0.057, z = 1.02 + j * 0.098; if (x > 8.24 || (z - 1.36) / 0.875 > (8.27 - x) / 0.6) continue; g.box([x, 0.398, s * z - 0.009], [x + 0.055, 0.404, s * z + 0.009], steel, [0.35, 0.8, 0, 0], undefined, ['py']); }
    stripes(g, [8.342, 0, s * 1.378], [7.742, 0, s * 2.245], 0.305, 0.38, 0.10);
    g.tube([[7.70, 0.39, s * 2.18], [7.70, 1.16, s * 2.18], [7.26, 1.16, s * 2.18], [7.26, 0.39, s * 2.18]], 0.02, dark, D, { b: 0.10 }); g.tube([[7.70, 0.78, s * 2.18], [7.26, 0.78, s * 2.18]], 0.014, dark, D, { sides: 6 });
    if (s > 0) { g.turn([[0.0005, 0], [0.06, 0.012], [0.078, 0.045], [0.08, 0.40], [0.07, 0.45], [0.03, 0.49], [0.028, 0.53], [0.0005, 0.535]].map(([r, z]) => [r, z]), 20, 0, 0, 1, red, P); const nv = 8 * 21, b = g.nv - nv; for (let i = b; i < g.nv; i++) { const [x, y, z] = [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]], [a, c, d] = [g.nrm[i * 3], g.nrm[i * 3 + 1], g.nrm[i * 3 + 2]]; g.pos.splice(i * 3, 3, 7.30 + x, 0.405 + z, 2.05 + y); g.nrm.splice(i * 3, 3, a, d, c); } }
    // mirror on its bracket, wide-angle glass under it
    g.tube([[7.70, 1.08, s * 2.18], [7.84, 1.20, s * 2.36], [7.84, 1.30, s * 2.40]], 0.014, dark, D, { sides: 6 }); g.pad(7.80, 1.30, 7.90, 1.74, ...ord(s * 2.29, s * 2.51), 0.04, dark, [0.55, 0, 0, 0]); { const [a, b] = Z(2.31, 2.49); g.box([7.794, 1.33, a], [7.80, 1.71, b], [0.5, 0.52, 0.54, 1], [0.04, 1, 0, 0]); } g.pad(7.80, 1.02, 7.88, 1.17, ...ord(s * 2.30, s * 2.46), 0.035, dark, [0.55, 0, 0, 0]); g.tube([[7.84, 1.10, s * 2.38], [7.84, 1.32, s * 2.38]], 0.010, dark, D, { sides: 6 });
    // rear lamps on their board, lashing hook
    { const [a, b] = Z(1.5, 2.1); g.box([REAR + 0.02, 0.62, a], [-0.97, 1.0, b], dark, P); } for (const [z, y, c] of [[1.60, 0.86, red], [1.80, 0.86, amber], [2.0, 0.86, red], [1.60, 0.70, lamp], [2.0, 0.70, red]]) { const [a, b] = ord(s * z - 0.055, s * z + 0.055); g.box([REAR, y - 0.045, a], [REAR + 0.03, y + 0.045, b], c, LENS); }
    { const [a, b] = ord(s * 2.18 - 0.012, s * 2.18 + 0.012); g.box([-1.0, 1.02, a], [-0.98, 1.40, b], seam, D); }
  }
  // ---- between the beams: chassis, engine cover with its grille, bumper, tow hitch
  g.slab([[8.33, 0.28], [8.33, 0.42], [8.05, 0.48], [3.35, 0.48], [3.35, 0.27]], -0.985, 0.985, dark, D, { ends: '' });
  g.slab([[7.0, 0.48], [7.0, 1.40], [6.88, 1.60], [4.62, 1.60], [3.5, 1.45], [3.35, 1.3], [3.35, 0.48]], -0.985, 0.985, white, P, { ends: '' });
  for (const z of [-0.62, 0.10]) for (let k = 0; k < 9; k++) g.box([5.3 + k * 0.075, 1.597, z], [5.335 + k * 0.075, 1.604, z + 0.52], hole, D, undefined, ['py', 'px', 'nx']);
  for (const x of [4.75, 6.2]) g.box([x, 1.6, -0.98], [x + 0.007, 1.602, 0.98], seam, D, undefined, ['py']);
  for (const s of S2) for (const [x0, x1, y] of [[4.75, 5.25, 1.66], [-0.2, 0.85, 1.43]]) for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) { const x = x0 + (x1 - x0) * (i + (j % 2) * 0.5) / 7, z = s * (1.25 + j * 0.11); g.box([x, y - 0.002, z - 0.007], [x + 0.045, y + 0.005, z + 0.007], steel, [0.4, 0.7, 0, 0], undefined, ['py']); }     // anti-slip fields on the deck
  const fx = 8.36; g.slab([[8.0, 0.285], [fx, 0.285], [fx, 0.505], [8.0, 0.505]], -1.378, 1.378, dark, D, { r: 0.015 }); stripes(g, [fx + 0.001, 0, 0.19], [fx + 0.001, 0, 1.372], 0.292, 0.498, 0.115, 0.16); stripes(g, [fx + 0.001, 0, -0.19], [fx + 0.001, 0, -1.372], 0.292, 0.498, 0.115, 0.16);
  // front: panels, lamp boxes, guard rail
  g.slab([[7.7, 0.50], [8.30, 0.50], [8.30, 0.80], [8.05, 0.835], [7.7, 0.84]], -0.50, 0.50, white, P); for (const s of S2) { g.slab([[7.7, 0.50], [8.28, 0.50], [8.28, 0.885], [8.05, 0.93], [7.7, 0.93]], ...ord(s * 0.505, s * 0.955), white, P);
    g.slab([[7.95, 0.50], [8.31, 0.50], [8.31, 0.955], [8.27, 0.985], [7.95, 0.985]], ...ord(s * 0.955, s * 1.335), dark, P); g.box([8.308, 0.705, Math.min(s * 0.975, s * 1.315)], [8.318, 0.715, Math.max(s * 0.975, s * 1.315)], grey, D);
    for (const [d, r] of [[1.055, 0.058], [1.225, 0.058]]) { disc(g, 8.312, 0.845, s * d, r + 0.010, 0.010, grey, P); disc(g, 8.322, 0.845, s * d, r, 0.008, lamp, HEAD); }
    for (const [d, c] of [[1.055, red], [1.225, amber]]) { const z = s * d; g.box([8.305, 0.545, z - 0.066], [8.325, 0.675, z + 0.066], dark, D); roundX(g, 8.325, 0.555, 0.665, z - 0.056, z + 0.056, 0.016, c, LENS); }
    g.tube([[8.34, 0.50, s * 1.345], [8.34, 1.02, s * 1.345], [8.34, 1.02, s * 1.0], [8.34, 0.87, s * 0.56], [8.34, 0.50, s * 0.485]], 0.0185, dark, D, { b: 0.07 }); g.tube([[8.34, 0.845, s * 0.545], [8.34, 0.845, 0]], 0.0165, dark, D); }
  g.slab([[8.30, 0.30], [8.47, 0.30], [8.47, 0.63], [8.30, 0.63]], -0.185, 0.185, red, P, { r: 0.012 }); for (const y of [0.335, 0.455, 0.575]) g.box([8.40, y - 0.014, -0.20], [8.56, y + 0.014, 0.20], red, P); g.box([8.468, 0.355, -0.09], [8.474, 0.565, 0.09], hole, D); g.tube([[8.52, 0.29, 0], [8.52, 0.68, 0]], 0.02, steel, M, { sides: 10 });
  // ---- cab: lower part with doors, dark glazing in a frame, roof with an overhang, wipers, beacons
  const w = 0.93; g.slab([[8.20, 0.42], [8.13, 1.285], [6.62, 1.285], [6.62, 0.42]], -w, w, white, P, { r: 0.03 }); g.slab([[8.115, 1.28], [8.235, 2.125], [6.86, 2.125], [6.64, 1.66], [6.64, 1.28]], -w + 0.03, w - 0.03, glass, GL, { r: 0.01 });
  g.slab([[8.36, 2.13], [8.37, 2.165], [8.30, 2.205], [6.90, 2.215], [6.78, 2.17], [6.80, 2.13]], -0.985, 0.985, white, P, { r: 0.03 }); g.box([6.86, 2.112, -0.95], [8.30, 2.131, 0.95], dark, D);
  for (const s of S2) { const Z = (a, b) => ord(s * a, s * b), [a, b] = Z(w - 0.055, w), q = (x0, x1, t0, t1, c = white) => g.slab([[x0, 1.27], [x1, 1.27], [t1, 2.125], [t0, 2.125]], a, b, c, P, { r: 0.012 });
    q(8.06, 8.125, 8.18, 8.245); q(7.02, 7.075, 7.04, 7.095); q(6.62, 6.675, 6.835, 6.89);                                                     // pillars
    // door between the front and the middle pillar: black frame, slanted lower edge of the pane, divider, handle, hinges
    const [c, d] = Z(w - 0.006, w + 0.010), fr = (P4) => g.slab(P4, c, d, dark, P, { r: 0.006, ends: s > 0 ? '1' : '0' }); fr([[7.11, 1.30], [7.155, 1.30], [7.165, 2.10], [7.12, 2.10]]); fr([[7.12, 2.065], [8.165, 2.065], [8.17, 2.10], [7.12, 2.10]]); fr([[8.045, 1.46], [8.09, 1.46], [8.178, 2.10], [8.133, 2.10]]); fr([[7.11, 1.29], [7.62, 1.12], [7.62, 1.165], [7.11, 1.335]]); fr([[7.62, 1.12], [8.09, 1.455], [8.05, 1.49], [7.605, 1.165]]); fr([[7.60, 1.15], [7.63, 1.15], [7.67, 2.08], [7.64, 2.08]]);
    { const [m, n] = Z(w - 0.01, w + 0.003); g.slab([[7.14, 1.30], [7.62, 1.145], [7.84, 1.30]], m, n, glass, GL, { r: 0.001 }); g.slab([[7.82, 1.275], [8.075, 1.275], [8.10, 1.46], [8.075, 1.457]], m, n, white, P, { r: 0.001 }); }
    const seamAt = (x0, y0, x1, y1) => { const [m, n] = Z(w - 0.004, w + 0.0025); g.box([Math.min(x0, x1), Math.min(y0, y1), m], [Math.max(x0, x1) + 0.007, Math.max(y0, y1) + 0.007, n], seam, D); }; seamAt(7.09, 0.50, 7.09, 1.29); seamAt(8.06, 0.50, 8.06, 1.29); seamAt(7.09, 0.50, 8.06, 0.50);
    g.tube([[7.86, 1.10, s * (w + 0.002)], [7.86, 1.10, s * (w + 0.04)], [7.70, 1.02, s * (w + 0.04)], [7.70, 1.02, s * (w + 0.002)]], 0.011, dark, D, { sides: 6, b: 0.02 }); for (const y of [0.62, 1.08]) { const [m, n] = Z(w - 0.004, w + 0.018); g.box([7.06, y, m], [7.12, y + 0.09, n], grey, D); }
    // beacon on a bracket at the front corner of the roof
    g.tube([[8.20, 2.02, s * (w - 0.01)], [8.26, 1.98, s * (w + 0.13)], [8.26, 2.03, s * (w + 0.13)]], 0.012, dark, D, { sides: 6, b: 0.03 }); post(g, 8.26, 2.02, s * (w + 0.13), [[0.062, 0], [0.062, 0.03], [0.05, 0.035]], dark, D); post(g, 8.26, 2.055, s * (w + 0.13), [[0.055, 0], [0.055, 0.09], [0.045, 0.115], [0.0005, 0.122]], amber, [0.16, 0, 0, 0]); }
  g.slab([[8.105, 1.275], [8.135, 1.275], [8.142, 1.325], [8.112, 1.325]], -w + 0.05, w - 0.05, dark, D, { r: 0.004 });                                                                                // seal under the windscreen
  for (const [z0, z1, y1] of [[-0.34, -0.66, 1.64], [0.56, 0.24, 1.64]]) { const X = (y) => 8.118 + (y - 1.28) * 0.142; disc(g, 8.146, 1.20, z0, 0.026, 0.014, dark, D, 12); g.tube([[8.15, 1.20, z0], [X(1.36) + 0.03, 1.36, z0 + (z1 - z0) * 0.3], [X(y1) + 0.012, y1, z1]], 0.008, dark, D, { sides: 6, b: 0.03 }); g.tube([[X(y1 - 0.24) + 0.010, y1 - 0.24, z1 + 0.10], [X(y1 + 0.16) + 0.010, y1 + 0.16, z1 - 0.10]], 0.006, dark, D, { sides: 5 }); }
  g.box([6.9, 2.213, -0.35], [7.5, 2.219, 0.35], [0.08, 0.09, 0.10, 1], GL, undefined, ['py', 'px', 'nx', 'pz', 'nz']); post(g, 7.75, 2.205, 0, [[0.10, 0], [0.10, 0.02], [0.085, 0.045], [0.0005, 0.05]], white, P);                 // roof window, aerial
  // ---- cradle: side rails, the shovel ahead of the nose wheels and the gates behind them
  for (const s of S2) { g.slab([[0.75, 0.10], [3.36, 0.10], [3.36, 0.42], [0.85, 0.42], [0.75, 0.34]], ...ord(s * 0.66, s * 0.985), grey, M); g.tube([[0.95, 0.62, s * 0.98], [0.95, 0.62, s * 0.70]], 0.055, steel, M, { sides: 12 }); }
  g.slab([[2.42, 0.06], [2.62, 0.62], [3.35, 0.62], [3.35, 0.06]], -0.7, 0.7, grey, M); g.slab([[1.16, 0.06], [1.02, 0.42], [0.86, 0.42], [0.86, 0.06]], -0.7, 0.7, grey, M);
  return g.outward();
}

// yellow and black hazard stripes on an upright strip from a to b (x, -, z), y0 to y1: bars w wide along the strip, leaning by `lean` metres to the outside
function stripes(g, a, b, y0, y1, w, lean = 0.05) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), t = [(b[0] - a[0]) / L, (b[2] - a[2]) / L]; let n = [t[1], 0, -t[0]]; if (n[0] < 0) n = n.map(v => -v); const at = (u, y, h) => [a[0] + t[0] * u + n[0] * h, y, a[2] + t[1] * u + n[2] * h];
  g.face([at(0, y0, 0.002), at(L, y0, 0.002), at(L, y1, 0.002), at(0, y1, 0.002)], n, dark, P);
  for (let u = -lean; u < L; u += 2 * w) { let q = [[u, y0], [u + w, y0], [u + w + lean, y1], [u + lean, y1]]; q = clip(clip(q, 0, 1), L, -1); if (q.length > 2) g.face(q.map(([v, y]) => at(v, y, 0.005)), n, yellow, P); }
}
function clip(q, lim, s) { const out = []; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], ia = (a[0] - lim) * s >= 0, ib = (b[0] - lim) * s >= 0; if (ia) out.push(a); if (ia !== ib) { const k = (lim - a[0]) / (b[0] - a[0]); out.push([lim, a[1] + (b[1] - a[1]) * k]); } } return out; }
// round lamp facing forward; upright post turned from a profile [[radius, height], ...]; square lens with rounded corners facing forward
function disc(g, x, y, z, r, h, c, e, n = 24) { const p = [[], [], []], q = [[], [], []]; for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI, C = Math.cos(t), S = Math.sin(t); p[0].push([x - 0.01, y + r * S, z + r * C]); q[0].push([0, S, C]); p[1].push([x + h * 0.4, y + r * S, z + r * C]); q[1].push([0.9, 0.436 * S, 0.436 * C]); p[2].push([x + h, y + r * 0.7 * S, z + r * 0.7 * C]); q[2].push([0.985, 0.17 * S, 0.17 * C]); } g.net(p, q, c, e); g.face(p[2].slice(0, n), [1, 0, 0], c, e); }
function post(g, x, y, z, prof, c, e, n = 18) { const p = [], q = []; for (let k = 0; k < prof.length; k++) { const a = prof[Math.max(0, k - 1)], b = prof[Math.min(prof.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nr = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, pp = [], qq = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI; pp.push([x + prof[k][0] * Math.cos(t), y + prof[k][1], z + prof[k][0] * Math.sin(t)]); qq.push([nr * Math.cos(t), ny, nr * Math.sin(t)]); } p.push(pp); q.push(qq); } g.net(p, q, c, e); }
function roundX(g, x, y0, y1, z0, z1, r, c, e) { const o = []; for (const [y, z, a] of [[y0 + r, z0 + r, 180], [y0 + r, z1 - r, 270], [y1 - r, z1 - r, 0], [y1 - r, z0 + r, 90]]) for (let k = 0; k <= 3; k++) { const t = (a + 30 * k) * Math.PI / 180; o.push([y + r * Math.sin(t), z + r * Math.cos(t)]); } const h = 0.010; g.face(o.map(([y, z]) => [x + h, y, z]), [1, 0, 0], c, e); const n = o.length; g.net([[...o, o[0]].map(([y, z]) => [x, y, z]), [...o, o[0]].map(([y, z]) => [x + h, y, z])], [0, 1].map(() => [...o, o[0]].map(([y, z]) => unit([0.3, y - (y0 + y1) / 2, z - (z0 + z1) / 2]))), c, e); }
