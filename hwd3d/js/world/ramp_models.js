// Shapes of the things on the ramps (phase 4, builder W4; docs/phase4_design.md section 8): fuel trucks, tug and tow bar, golf cart, ground power unit,
// cone, wheeled extinguisher, extinguisher box, bin, chock, tie-down ring, rope. Own shapes, no third-party geometry; sizes are usual sizes of such things [inf].
// Node-pure. Local frame: x forward, y up from the ground, z to the right, metres, origin on the ground in the middle of the thing.
// No company name or logo. The words on the fuel trucks are the fuel names that every airport paints on them (glyphs of the letter table when they are there).
//
//   MODELS[name]() -> Geo          fuel_jet, fuel_avgas, tug, golf_cart, gpu, cone, ext_cart, ext_box, bin;  LITE_MODELS[name]() the same for a distance
//   SIZE[name] = [length, width, height]      the box the thing fills: the solids and the tests use it
//   chock(w, h) / ring() / towBar(L) -> Geo ; ropeInto(g, A, B, slack, loose) adds one rope from the ring A to the point B
import { Geo } from '../geom.js';
import { m4, v3 } from '../math.js';

// [rough, metal, material, emissive]; 0 = plain, all colours linear
const E = { paint: [0.38, 0, 0, 0], rough: [0.75, 0, 0, 0], rubber: [0.92, 0, 0, 0], steel: [0.42, 0.7, 0, 0], glass: [0.05, 0, 0, 0], lens: [0.2, 0, 0, 0], rope: [0.95, 0, 0, 0] };
export const C = { white: [0.70, 0.70, 0.68, 1], cream: [0.62, 0.58, 0.47, 1], black: [0.02, 0.02, 0.022, 1], rubber: [0.022, 0.022, 0.024, 1], dark: [0.05, 0.052, 0.055, 1], grey: [0.27, 0.28, 0.29, 1], steel: [0.45, 0.46, 0.47, 1],
  glass: [0.018, 0.024, 0.028, 1], yellow: [0.72, 0.42, 0.018, 1], orange: [0.80, 0.10, 0.012, 1], red: [0.48, 0.016, 0.012, 1], lamp: [0.75, 0.74, 0.70, 1], amber: [0.75, 0.25, 0.01, 1], blue: [0.03, 0.10, 0.36, 1], green: [0.035, 0.12, 0.06, 1], rope: [0.50, 0.43, 0.29, 1], concrete: [0.30, 0.29, 0.27, 1] };

let LITE = false;   // the simple version for a distance: no rods, no bevels, fewer corners
const T = (x, y, z) => m4.translate(x, y, z), RX90 = m4.rotX(Math.PI / 2), RZ90 = m4.rotZ(-Math.PI / 2);   // RX90: the lathe's axis along z; RZ90: along x
// a flat face through pts, turned so that it looks along `out`
export function face(g, pts, c, e, out) { const n = v3.cross(v3.sub(pts[1], pts[0]), v3.sub(pts[pts.length - 1], pts[0])), P = v3.dot(n, out) < 0 ? pts.slice().reverse() : pts, u = v3.norm(v3.dot(n, out) < 0 ? v3.mul(n, -1) : n), b = g.nv;
  for (const p of P) g.vert(p, u, c, e); for (let i = 1; i + 1 < P.length; i++) g.tri(b, b + i, b + i + 1); }
/** a box with bevelled edges: centre, half sizes, bevel */
export function bbox(g, [cx, cy, cz], [hx, hy, hz], b, c, e, M = null) {
  if (LITE) { if (Math.max(hx, hy, hz) > 0.12) g.box([cx - hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz + hz], c, e, M); return; }
  const S = [-1, 1], P = (x, y, z) => { const p = [cx + x, cy + y, cz + z]; return M ? m4.xform(M, p) : p; }, O = (x, y, z) => M ? m4.xdir(M, [x, y, z]) : [x, y, z], h = [hx, hy, hz]; b = Math.min(b, hx * 0.9, hy * 0.9, hz * 0.9); const q = h.map(v => v - b);
  for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3; for (const s of S) { const f = (su, sv) => { const p = [0, 0, 0]; p[a] = s * h[a]; p[u] = su * q[u]; p[v] = sv * q[v]; return P(...p); }, o = [0, 0, 0]; o[a] = s; face(g, [f(-1, -1), f(1, -1), f(1, 1), f(-1, 1)], c, e, O(...o)); }
    for (const su of S) for (const sv of S) { const k = (sa, full) => { const p = [0, 0, 0]; p[a] = sa * q[a]; p[u] = su * (full === 'u' ? h[u] : q[u]); p[v] = sv * (full === 'v' ? h[v] : q[v]); return P(...p); }, o = [0, 0, 0]; o[u] = su; o[v] = sv; face(g, [k(-1, 'u'), k(1, 'u'), k(1, 'v'), k(-1, 'v')], c, e, O(...o)); } }
  for (const x of S) for (const y of S) for (const z of S) face(g, [P(x * h[0], y * q[1], z * q[2]), P(x * q[0], y * h[1], z * q[2]), P(x * q[0], y * q[1], z * h[2])], c, e, O(x, y, z));
}
// a side profile [[x, y], ...] (convex, any order round) drawn across z0..z1 with bevelled sides
function hullSide(g, prof, z0, z1, b, c, e) {
  const n = prof.length, cx = prof.reduce((s, p) => s + p[0], 0) / n, cy = prof.reduce((s, p) => s + p[1], 0) / n, ins = prof.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [x - (x - cx) / d * b, y - (y - cy) / d * b]; });
  for (let i = 0; i < n; i++) { const p = prof[i], q = prof[(i + 1) % n], out = [q[1] - p[1], p[0] - q[0], 0], mid = [(p[0] + q[0]) / 2 - cx, (p[1] + q[1]) / 2 - cy, 0]; if (v3.dot(out, mid) < 0) { out[0] *= -1; out[1] *= -1; }
    face(g, [[p[0], p[1], z0 + b], [q[0], q[1], z0 + b], [q[0], q[1], z1 - b], [p[0], p[1], z1 - b]], c, e, out);
    const pi = ins[i], qi = ins[(i + 1) % n]; for (const [zb, zf, s] of [[z0 + b, z0, -1], [z1 - b, z1, 1]]) face(g, [[p[0], p[1], zb], [q[0], q[1], zb], [qi[0], qi[1], zf], [pi[0], pi[1], zf]], c, e, [out[0], out[1], s * Math.hypot(out[0], out[1])]); }
  for (const [z, s] of [[z0, -1], [z1, 1]]) face(g, ins.map(p => [p[0], p[1], z]), c, e, [0, 0, s]);
}
// a round rod along a line of points
export function rod(g, pts, r, seg, c, e, cap = true) {
  if (LITE && r < 0.05) return; const n = pts.length, R = []; let up = [0, 1, 0];
  for (let i = 0; i < n; i++) { const d = v3.norm(v3.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])); if (Math.abs(v3.dot(d, up)) > 0.95) up = [1, 0, 0.1]; const s = v3.norm(v3.cross(d, up)), u = v3.cross(s, d), b = g.nv; up = u; R.push(b);
    for (let k = 0; k < seg; k++) { const a = k / seg * 2 * Math.PI, o = v3.add(v3.mul(s, Math.cos(a)), v3.mul(u, Math.sin(a))); g.vert(v3.add(pts[i], v3.mul(o, r)), o, c, e); }
    if (cap && (i === 0 || i === n - 1)) { const o = i ? d : v3.mul(d, -1), q = g.nv; for (let k = 0; k < seg; k++) { const a = k / seg * 2 * Math.PI; g.vert(v3.add(pts[i], v3.mul(v3.add(v3.mul(s, Math.cos(a)), v3.mul(u, Math.sin(a))), r)), o, c, e); } for (let k = 1; k + 1 < seg; k++) i ? g.tri(q, q + k, q + k + 1) : g.tri(q, q + k + 1, q + k); } }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < seg; k++) { const a = R[i] + k, b = R[i] + (k + 1) % seg, d = R[i + 1] + k, f = R[i + 1] + (k + 1) % seg; g.tri(a, b, f); g.tri(a, f, d); }
}
// a wheel standing at (x, z): tyre with round shoulders, rim, hub; w = width, sg = the side its rim looks to (0: both)
function wheel(g, x, z, r, w, seg = 18, rim = C.white, dual = false) {
  if (LITE) { const M = m4.mul(T(x, r, z), RX90); g.lathe([[0.002, -w / 2], [r, -w / 2], [r, w / 2], [0.002, w / 2]], 10, C.rubber, E.rubber, M); for (const s of [-1, 1]) g.lathe(s > 0 ? [[0.58 * r, w / 2 + 0.01], [0.002, w / 2 + 0.01]] : [[0.002, -w / 2 - 0.01], [0.58 * r, -w / 2 - 0.01]], 10, rim, E.paint, M); return; }
  const M = m4.mul(T(x, r, z), RX90), h = w / 2, t = [[0.62 * r, -h * 0.86], [0.80 * r, -h], [0.95 * r, -h * 0.82], [r, -h * 0.5], [r, h * 0.5], [0.95 * r, h * 0.82], [0.80 * r, h], [0.62 * r, h * 0.86]];
  g.lathe(t, seg, C.rubber, E.rubber, M);
  for (const s of [-1, 1]) { const k = dual ? 0.25 : 0.62, P = [[0.62 * r, s * h * 0.86], [0.55 * r, s * h * k], [0.24 * r, s * h * (k - 0.06)], [0.20 * r, s * h * 0.92], [0.002, s * h * 0.92]]; g.lathe(s > 0 ? P : P.slice().reverse(), seg, rim, E.paint, M); }
}
// an elliptical tank along x with dished ends: x0 (rear) .. x1 (front), centre height yc, half height a, half width b
function tank(g, x0, x1, yc, a, b, c, e, seg = 26, k = 2.4) {
  if (LITE) { if (x1 - x0 < 0.2) return; seg = 12; }
  const st = [[x0 - 0.13, 0.04], [x0 - 0.115, 0.45], [x0 - 0.07, 0.80], [x0, 0.985], [x0 + 0.05, 1], [x1 - 0.05, 1], [x1, 0.985], [x1 + 0.07, 0.80], [x1 + 0.115, 0.45], [x1 + 0.13, 0.04]], base = g.nv;
  st.forEach(([x, f], i) => { const p = st[Math.max(0, i - 1)], q = st[Math.min(st.length - 1, i + 1)], sl = (q[1] - p[1]) / Math.max(1e-6, q[0] - p[0]) * Math.min(a, b);
    for (let j = 0; j <= seg; j++) { const t = j / seg * 2 * Math.PI, ct = Math.cos(t), sn = Math.sin(t), y = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / k), z = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / k), n = v3.norm([-sl, Math.sign(ct) * Math.pow(Math.abs(ct), 2 - 2 / k) / a * Math.min(a, b), Math.sign(sn) * Math.pow(Math.abs(sn), 2 - 2 / k) / b * Math.min(a, b)]); g.vert([x, yc + y * a * f, z * b * f], n, c, e); } });
  for (let i = 0; i + 1 < st.length; i++) for (let j = 0; j < seg; j++) { const p = base + i * (seg + 1) + j; g.tri(p, p + 1, p + seg + 2); g.tri(p, p + seg + 2, p + seg + 1); }
}
// a pane 6 mm in front of a surface
const pane = (g, pts, out, c = C.glass, e = E.glass, off = 0.006) => { const o = v3.mul(v3.norm(out), off); face(g, pts.map(p => v3.add(p, o)), c, e, out); };
const mudguard = (g, x, z, r, w, c) => { const n = LITE ? 3 : 7, P = (a, q) => [x + Math.cos(a) * q, Math.sin(a) * q + r * 0.92]; for (let i = 0; i < n; i++) { const a = (0.04 + 0.92 * i / n) * Math.PI, b = (0.04 + 0.92 * (i + 1) / n) * Math.PI, m = (a + b) / 2, r0 = r * 1.13, r1 = r * 1.18, A = P(a, r1), B = P(b, r1), A0 = P(a, r0), B0 = P(b, r0);
    face(g, [[...A, z - w / 2], [...B, z - w / 2], [...B, z + w / 2], [...A, z + w / 2]], c, E.paint, [Math.cos(m), Math.sin(m), 0]); face(g, [[...A0, z - w / 2], [...B0, z - w / 2], [...B0, z + w / 2], [...A0, z + w / 2]], C.dark, E.rough, [-Math.cos(m), -Math.sin(m), 0]);
    for (const s of [-1, 1]) face(g, [[...A, z + s * w / 2], [...B, z + s * w / 2], [...B0, z + s * w / 2], [...A0, z + s * w / 2]], c, E.paint, [0, 0, s]); } };
// a sign plate on a side wall at z = zs (looks along sg z), text by a function (str, height) -> { w, tris: [[x, y] * 3 ...] } when the letter table is there
let TEXT = null; export const useText = (f) => { TEXT = f; };
function plate(g, x, y, zs, sg, w, h, ground, str, ink) {
  face(g, [[x - w / 2, y - h / 2, zs], [x + w / 2, y - h / 2, zs], [x + w / 2, y + h / 2, zs], [x - w / 2, y + h / 2, zs]], ground, E.paint, [0, 0, sg]);
  if (!TEXT || (LITE && h < 0.2)) return; const H = Math.min(h * 0.62, 0.92 * w / TEXT(str, 1).w), t = TEXT(str, H), z = zs + sg * 0.004; for (const q of t.tris) face(g, q.map(([u, v]) => [x + sg * (u - t.w / 2), y - H / 2 + v, z]), ink, E.paint, [0, 0, sg]);
}
const lamps = (g, x, y, zs, s, col, w = 0.10, h = 0.07) => { if (LITE) return; for (const z of zs) bbox(g, [x, y, z], [0.02, h, w], 0.012, col, E.lens); };

// ---------------------------------------------------------------- fuel trucks
/** The large refueller: a truck with a hood, an elliptical tank, hose cabinets behind the cab. 10.0 x 2.5 x 2.9 m */
function fuelJet() {
  const g = new Geo(), W = 1.25;
  for (const z of [-0.42, 0.42]) bbox(g, [-0.35, 0.86, z], [4.55, 0.13, 0.05], 0.015, C.dark, E.rough);                                    // frame
  for (const s of [-1, 1]) { wheel(g, 3.55, s * 1.03, 0.51, 0.29); mudguard(g, 3.55, s * 1.02, 0.52, 0.36, C.white); for (const x of [-2.35, -3.62]) { wheel(g, x, s * 0.92, 0.51, 0.56, 18, C.white, true); } }
  for (const x of [3.55, -2.35, -3.62]) rod(g, [[x, 0.51, -0.8], [x, 0.51, 0.8]], 0.09, 8, C.dark, E.rough);
  hullSide(g, [[4.72, 0.82], [4.76, 1.30], [4.62, 1.50], [3.16, 1.66], [3.02, 0.82]], -0.92, 0.92, 0.09, C.white, E.paint);                 // hood
  hullSide(g, [[4.70, 0.52], [4.74, 0.86], [2.95, 0.86], [2.95, 0.52]], -0.60, 0.60, 0.02, C.dark, E.rough); for (const s of [-1, 1]) bbox(g, [3.62, 1.155, s * 1.03], [0.62, 0.035, 0.19], 0.02, C.white, E.paint);   // engine, shoulders
  for (const s of [-1, 1]) bbox(g, [4.77, 0.68, s * 0.46], [0.10, 0.06, 0.05], 0.01, C.dark, E.rough);
  pane(g, [[4.735, 0.92, -0.55], [4.735, 0.92, 0.55], [4.765, 1.28, 0.55], [4.765, 1.28, -0.55]], [1, 0.05, 0], C.dark, E.rough, 0.02);      // grille
  for (let i = 0; i < 6; i++) bbox(g, [4.785, 0.97 + i * 0.055, 0], [0.012, 0.012, 0.54], 0.005, C.steel, E.steel);
  lamps(g, 4.76, 1.12, [-0.74, 0.74], 1, C.lamp, 0.11, 0.10); lamps(g, 4.70, 1.36, [-0.76, 0.76], 1, C.amber, 0.06, 0.035);
  bbox(g, [4.90, 0.66, 0], [0.09, 0.16, 1.18], 0.03, C.steel, E.steel);                                                                     // bumper
  hullSide(g, [[3.10, 0.80], [3.12, 1.70], [2.62, 2.62], [2.45, 2.72], [1.52, 2.72], [1.45, 2.62], [1.45, 0.80]], -1.14, 1.14, 0.07, C.white, E.paint);   // cab
  pane(g, [[3.0874, 1.76, -0.96], [3.0874, 1.76, 0.96], [2.658, 2.55, 0.90], [2.658, 2.55, -0.90]], [0.88, 0.48, 0]);
  for (const s of [-1, 1]) { pane(g, [[2.95, 1.74, s * 1.14], [1.72, 1.74, s * 1.14], [1.72, 2.52, s * 1.14], [2.57, 2.52, s * 1.14]], [0, 0, s]);
    pane(g, [[2.99, 0.90, s * 1.14], [2.97, 0.90, s * 1.14], [2.97, 1.84, s * 1.14], [2.99, 1.84, s * 1.14]], [0, 0, s], C.dark, E.rough); pane(g, [[1.66, 0.90, s * 1.14], [1.64, 0.90, s * 1.14], [1.64, 2.52, s * 1.14], [1.66, 2.52, s * 1.14]], [0, 0, s], C.dark, E.rough);   // door joints
    bbox(g, [1.86, 1.62, s * 1.16], [0.07, 0.015, 0.012], 0.004, C.dark, E.rough);                                                          // handle
    bbox(g, [2.30, 0.60, s * 0.98], [0.42, 0.03, 0.17], 0.01, C.grey, E.steel);                                                              // step
    rod(g, [[3.02, 1.95, s * 1.16], [3.10, 2.02, s * 1.42]], 0.014, 6, C.dark, E.rough); bbox(g, [3.12, 2.12, s * 1.45], [0.035, 0.20, 0.09], 0.02, C.dark, E.rough); }   // mirrors
  for (const z of [-0.5, -0.25, 0, 0.25, 0.5]) bbox(g, [2.42, 2.735, z], [0.03, 0.02, 0.045], 0.008, C.amber, E.lens); g.cylinder(0.07, 0.12, 10, C.amber, E.lens, T(1.80, 2.72, 0));
  rod(g, [[1.30, 0.80, -0.96], [1.30, 2.92, -0.96]], 0.055, 10, C.steel, E.steel);                                                          // stack
  // hose cabinet between cab and tank: open in the middle, reels inside
  bbox(g, [0.62, 1.02, 0], [0.62, 0.10, W - 0.03], 0.02, C.grey, E.paint); bbox(g, [0.62, 2.16, 0], [0.62, 0.05, W - 0.03], 0.02, C.white, E.paint); for (const x of [0.03, 1.21]) bbox(g, [x, 1.60, 0], [0.03, 0.54, W - 0.05], 0.01, C.white, E.paint);
  for (const s of [-1, 1]) { const M = m4.mul(T(0.62, 1.60, s * 0.78), RX90); g.lathe([[0.16, -0.24], [0.40, -0.24], [0.44, -0.22], [0.44, -0.18], [0.36, -0.17], [0.36, 0.17], [0.44, 0.18], [0.44, 0.22], [0.40, 0.24], [0.16, 0.24]], 20, (j) => j > 3 && j < 7 ? C.black : C.red, E.paint, M); bbox(g, [0.62, 1.60, s * 0.78], [0.05, 0.05, 0.3], 0.01, C.steel, E.steel);
    rod(g, [[0.98, 1.40, s * 1.05], [1.02, 1.18, s * 1.16], [0.98, 1.05, s * 1.20], [0.80, 1.10, s * 1.18]], 0.03, 8, C.black, E.rubber); bbox(g, [0.30, 1.28, s * 1.12], [0.16, 0.13, 0.05], 0.02, C.dark, E.rough); g.cylinder(0.075, 0.05, 12, C.lamp, E.lens, m4.mul(T(0.30, 1.30, s * 1.16), s > 0 ? RX90 : m4.rotX(-Math.PI / 2))); }   // reel, nozzle, meter
  tank(g, -4.58, -0.12, 1.92, 0.78, 1.20, C.white, [0.30, 0, 0, 0]);
  for (const x of [-3.7, -2.35, -1.0]) tank(g, x - 0.05, x + 0.05, 1.92, 0.788, 1.208, C.white, E.paint);                                     // rolled rings
  for (const s of [-1, 1]) { rod(g, [[-4.5, 2.78, s * 0.52], [-0.2, 2.78, s * 0.52]], 0.022, 8, C.steel, E.steel); for (const x of [-4.4, -3.35, -2.3, -1.25, -0.3]) rod(g, [[x, 2.62, s * 0.52], [x, 2.78, s * 0.52]], 0.016, 6, C.steel, E.steel); }   // rail on the top
  for (const x of [-3.1, -1.6]) { g.cylinder(0.30, 0.10, 18, C.steel, E.steel, T(x, 2.68, 0)); }
  for (const s of [-1, 1]) { hullSide(g, [[-0.15, 0.62], [-0.15, 1.12], [-1.60, 1.12], [-1.60, 0.62]], s > 0 ? 0.86 : -1.20, s > 0 ? 1.20 : -0.86, 0.02, C.white, E.paint); pane(g, [[-0.86, 0.66, s * 1.20], [-0.88, 0.66, s * 1.20], [-0.88, 1.08, s * 1.20], [-0.86, 1.08, s * 1.20]], [0, 0, s], C.dark, E.rough);
    bbox(g, [-2.98, 1.16, s * 1.02], [1.28, 0.025, 0.24], 0.01, C.dark, E.rough);                                                            // fender over the rear wheels
    plate(g, -2.35, 1.98, s * 1.219, s, 1.7, 0.42, C.black, 'JET A', C.white); plate(g, -0.72, 1.72, s * 1.219, s, 0.88, 0.16, C.red, 'NO SMOKING', C.white); }
  for (const z of [0.24, 0.62]) rod(g, [[-4.78, 0.95, z], [-4.80, 2.50, z], [-4.62, 2.84, z], [-4.3, 2.78, z]], 0.018, 6, C.steel, E.steel); for (let i = 0; i < 6; i++) rod(g, [[-4.79, 1.05 + i * 0.28, 0.24], [-4.79, 1.05 + i * 0.28, 0.62]], 0.014, 6, C.steel, E.steel);   // ladder
  bbox(g, [-4.86, 0.72, 0], [0.06, 0.09, 1.15], 0.02, C.dark, E.rough); lamps(g, -4.93, 0.74, [-1.0, 1.0], 1, C.red, 0.10, 0.05); lamps(g, -4.93, 0.74, [-0.72, 0.72], 1, C.amber, 0.06, 0.05);
  for (const s of [-1, 1]) g.cylinder(0.075, 0.42, 12, C.red, E.paint, T(1.36, 0.95, s * 1.12));                                              // extinguishers behind the cab
  return g;
}
/** The small refueller for avgas: a cab over the engine, a small tank, one reel behind it. 6.2 x 2.1 x 2.35 m */
function fuelAvgas() {
  const g = new Geo();
  for (const z of [-0.38, 0.38]) bbox(g, [-0.15, 0.72, z], [2.85, 0.09, 0.045], 0.012, C.dark, E.rough);
  for (const s of [-1, 1]) { wheel(g, 2.05, s * 0.86, 0.40, 0.23); mudguard(g, 2.05, s * 0.86, 0.41, 0.28, C.white); wheel(g, -1.72, s * 0.78, 0.40, 0.45, 18, C.white, true); }
  for (const x of [2.05, -1.72]) rod(g, [[x, 0.40, -0.7], [x, 0.40, 0.7]], 0.07, 8, C.dark, E.rough);
  hullSide(g, [[2.98, 0.62], [3.02, 1.18], [2.92, 1.36], [2.56, 2.16], [2.40, 2.24], [1.46, 2.24], [1.40, 2.14], [1.40, 0.66]], -1.0, 1.0, 0.07, C.white, E.paint);
  pane(g, [[2.905, 1.42, -0.84], [2.905, 1.42, 0.84], [2.585, 2.11, 0.79], [2.585, 2.11, -0.79]], [0.9, 0.42, 0]);
  pane(g, [[3.0, 0.88, -0.52], [3.0, 0.88, 0.52], [3.02, 1.14, 0.52], [3.02, 1.14, -0.52]], [1, 0, 0], C.dark, E.rough, 0.012); lamps(g, 3.01, 0.99, [-0.76, 0.76], 1, C.lamp, 0.12, 0.08); bbox(g, [3.05, 0.60, 0], [0.06, 0.12, 0.98], 0.03, C.dark, E.rough);
  for (const s of [-1, 1]) { pane(g, [[2.72, 1.40, s * 1.0], [1.62, 1.40, s * 1.0], [1.62, 2.04, s * 1.0], [2.46, 2.04, s * 1.0]], [0, 0, s]); for (const x of [2.78, 1.54]) pane(g, [[x, 0.86, s * 1.0], [x - 0.02, 0.86, s * 1.0], [x - 0.02, 2.06, s * 1.0], [x, 2.06, s * 1.0]].map(p => x > 2 && p[1] > 1.5 ? [x - 0.10 - (p[0] < x ? 0.02 : 0), 1.38, p[2]] : p), [0, 0, s], C.dark, E.rough);
    bbox(g, [1.74, 1.28, s * 1.015], [0.06, 0.014, 0.012], 0.004, C.dark, E.rough); rod(g, [[2.76, 1.60, s * 1.0], [2.98, 1.70, s * 1.22]], 0.012, 6, C.dark, E.rough); bbox(g, [2.99, 1.76, s * 1.24], [0.03, 0.17, 0.08], 0.02, C.dark, E.rough);
    hullSide(g, [[1.18, 0.56], [1.18, 1.0], [-0.98, 1.0], [-0.98, 0.56]], s > 0 ? 0.74 : -1.02, s > 0 ? 1.02 : -0.74, 0.02, C.white, E.paint); for (const x of [0.12, 0.62]) pane(g, [[x, 0.60, s * 1.02], [x - 0.018, 0.60, s * 1.02], [x - 0.018, 0.96, s * 1.02], [x, 0.96, s * 1.02]], [0, 0, s], C.dark, E.rough);
    plate(g, -0.42, 1.52, s * 0.985, s, 1.72, 0.34, C.red, 'AVGAS 100LL', C.white); face(g, [[-1.28, 1.20, s * 0.985], [0.44, 1.20, s * 0.985], [0.44, 1.33, s * 0.985], [-1.28, 1.33, s * 0.985]], C.blue, E.paint, [0, 0, s]); }
  tank(g, -1.78, 1.10, 1.50, 0.56, 0.96, C.white, [0.30, 0, 0, 0], 24); for (const x of [-1.2, 0.52]) tank(g, x - 0.04, x + 0.04, 1.50, 0.567, 0.967, C.white, E.paint, 24);
  g.cylinder(0.24, 0.08, 16, C.steel, E.steel, T(-0.3, 2.04, 0)); for (const s of [-1, 1]) { rod(g, [[-1.7, 2.16, s * 0.4], [1.0, 2.16, s * 0.4]], 0.018, 6, C.steel, E.steel); for (const x of [-1.6, -0.75, 0.1, 0.9]) rod(g, [[x, 1.98, s * 0.4], [x, 2.16, s * 0.4]], 0.013, 6, C.steel, E.steel); }
  // the reel behind the tank
  bbox(g, [-2.55, 0.86, 0], [0.55, 0.06, 0.98], 0.02, C.grey, E.paint); for (const s of [-1, 1]) bbox(g, [-2.55, 1.34, s * 0.95], [0.50, 0.44, 0.03], 0.02, C.white, E.paint); bbox(g, [-2.55, 1.79, 0], [0.55, 0.03, 0.98], 0.02, C.white, E.paint);
  { const M = m4.mul(T(-2.55, 1.34, 0.1), RX90); g.lathe([[0.12, -0.30], [0.34, -0.30], [0.36, -0.28], [0.36, -0.25], [0.30, -0.24], [0.30, 0.24], [0.36, 0.25], [0.36, 0.28], [0.34, 0.30], [0.12, 0.30]], 18, (j) => j > 3 && j < 7 ? C.black : C.red, E.paint, M); }
  rod(g, [[-2.86, 1.30, 0.62], [-3.02, 1.10, 0.66], [-2.98, 0.96, 0.60]], 0.026, 8, C.black, E.rubber); bbox(g, [-3.10, 0.62, 0], [0.05, 0.08, 0.98], 0.02, C.dark, E.rough); lamps(g, -3.155, 0.64, [-0.86, 0.86], 1, C.red, 0.09, 0.045);
  g.cylinder(0.06, 0.10, 10, C.amber, E.lens, T(2.0, 2.24, 0)); g.cylinder(0.07, 0.40, 12, C.red, E.paint, T(1.28, 0.72, 0.95));
  return g;
}

// ---------------------------------------------------------------- tug, tow bar, carts
/** A small tow tractor. 2.7 x 1.2 x 1.2 m (steering wheel 1.32 m) */
function tug() {
  const g = new Geo();
  for (const s of [-1, 1]) { wheel(g, 0.86, s * 0.49, 0.29, 0.20, 16, C.yellow); wheel(g, -0.80, s * 0.49, 0.31, 0.22, 16, C.yellow); }
  hullSide(g, [[1.28, 0.26], [1.31, 0.62], [1.20, 0.86], [0.30, 0.96], [0.18, 0.30]], -0.40, 0.40, 0.05, C.yellow, E.paint);                  // nose
  hullSide(g, [[0.28, 0.24], [0.28, 0.46], [-0.42, 0.46], [-0.42, 0.24]], -0.56, 0.56, 0.03, C.dark, E.rough);                               // footwell
  hullSide(g, [[-0.34, 0.24], [-0.34, 0.74], [-0.42, 0.80], [-1.22, 0.80], [-1.30, 0.70], [-1.30, 0.26]], -0.42, 0.42, 0.05, C.yellow, E.paint);   // rear body
  for (const s of [-1, 1]) { mudguard(g, 0.86, s * 0.49, 0.30, 0.24, C.yellow); mudguard(g, -0.80, s * 0.49, 0.32, 0.25, C.yellow);
    for (let i = 0; i < 5; i++) pane(g, [[0.52 + i * 0.07, 0.70, s * 0.40], [0.49 + i * 0.07, 0.70, s * 0.40], [0.49 + i * 0.07, 0.83, s * 0.40], [0.52 + i * 0.07, 0.83, s * 0.40]], [0, 0, s], C.dark, E.rough);      // slots of the hood
    pane(g, [[-0.46, 0.32, s * 0.42], [-0.475, 0.32, s * 0.42], [-0.475, 0.76, s * 0.42], [-0.46, 0.76, s * 0.42]], [0, 0, s], C.dark, E.rough); bbox(g, [-0.07, 0.475, s * 0.42], [0.30, 0.012, 0.12], 0.006, C.black, E.rubber); }      // a joint, foot mats
  bbox(g, [1.345, 0.36, 0], [0.035, 0.065, 0.44], 0.02, C.dark, E.rough); bbox(g, [-0.62, 0.815, 0], [0.22, 0.03, 0.36], 0.015, C.dark, E.rough);                             // bumper, base of the seat
  bbox(g, [-0.62, 0.90, 0], [0.24, 0.07, 0.40], 0.04, C.black, E.rubber); bbox(g, [-0.90, 1.08, 0], [0.06, 0.20, 0.40], 0.05, C.black, E.rubber, null);                 // seat
  bbox(g, [0.27, 1.02, 0], [0.05, 0.08, 0.36], 0.03, C.dark, E.rough); rod(g, [[0.26, 0.92, 0.16], [0.02, 1.16, 0.16]], 0.022, 8, C.dark, E.rough);                          // panel, column
  { const P = [], n = 18; for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI; P.push([0.02 + Math.sin(a) * 0.17 * 0.66, 1.17 + Math.sin(a) * 0.17 * 0.75, 0.16 + Math.cos(a) * 0.17]); } rod(g, P, 0.013, 6, C.black, E.rubber, false); }
  for (const z of LITE ? [] : [-0.27, 0.27]) { const M = (x) => m4.mul(T(x, 0.57, z), m4.rotZ(-Math.PI / 2)); g.cylinder(0.075, 0.03, 16, C.dark, E.rough, M(1.285)); g.cylinder(0.058, 0.036, 16, C.lamp, E.lens, M(1.285)); }
  for (let i = 0; i < (LITE ? 0 : 4); i++) bbox(g, [1.318, 0.40 + i * 0.055, 0], [0.008, 0.009, 0.17], 0.004, C.steel, E.steel);
  lamps(g, -1.31, 0.60, [-0.32, 0.32], 1, C.red, 0.05, 0.035);
  pane(g, [[1.30, 0.36, -0.18], [1.30, 0.36, 0.18], [1.31, 0.60, 0.18], [1.31, 0.60, -0.18]], [1, 0, 0], C.dark, E.rough, 0.012);
  bbox(g, [-1.36, 0.36, 0], [0.06, 0.10, 0.10], 0.02, C.steel, E.steel); rod(g, [[-1.40, 0.26, 0], [-1.40, 0.50, 0]], 0.016, 8, C.steel, E.steel);                           // hitch and pin
  rod(g, [[-1.05, 0.80, 0.34], [-1.05, 1.42, 0.34]], 0.015, 6, C.steel, E.steel); g.cylinder(0.055, 0.09, 10, C.amber, E.lens, T(-1.05, 1.42, 0.34));
  return g;
}
/** The tow bar, from the tug's pin (x = 0) forward to the nose wheel (x = L) */
export function towBar(L, r = 0.17) {
  const g = new Geo(), y = 0.36, n = Math.max(0.6, L - 0.55);
  { const P = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * 2 * Math.PI; P.push([0.05 * Math.cos(a), y, 0.05 * Math.sin(a)]); } rod(g, P, 0.014, 6, C.steel, E.steel, false); }
  for (const [a, b, c] of [[0.05, 0.36, C.red], [0.36, n * 0.5, C.white], [n * 0.5, n, C.red]]) rod(g, [[a, y + (r - y) * Math.max(0, (a - 0.05) / (n - 0.05)), 0], [b, y + (r - y) * Math.max(0, (b - 0.05) / (n - 0.05)), 0]], 0.03, 10, c, E.paint);
  bbox(g, [n, r, 0], [0.03, 0.03, 0.16], 0.01, C.steel, E.steel); for (const s of [-1, 1]) { rod(g, [[n, r, s * 0.15], [L - 0.02, r, s * 0.13]], 0.016, 8, C.steel, E.steel); rod(g, [[L - 0.01, r, s * 0.13], [L - 0.01, r, s * 0.075]], 0.013, 8, C.steel, E.steel);
    wheel(g, n * 0.72, s * 0.10, 0.085, 0.05, 12, C.steel); } rod(g, [[n * 0.72, 0.085, 0], [n * 0.72, r + 0.08, 0]], 0.012, 6, C.steel, E.steel); rod(g, [[n * 0.72, 0.085, -0.1], [n * 0.72, 0.085, 0.1]], 0.012, 6, C.steel, E.steel);
  return g;
}
/** 2.4 x 1.2 x 1.8 m */
function golfCart() {
  const g = new Geo();
  for (const s of [-1, 1]) { wheel(g, 0.82, s * 0.50, 0.225, 0.19, 16, C.steel); wheel(g, -0.80, s * 0.50, 0.225, 0.19, 16, C.steel); }
  hullSide(g, [[1.18, 0.30], [1.20, 0.52], [1.02, 0.80], [0.66, 0.88], [0.56, 0.32]], -0.50, 0.50, 0.08, C.cream, E.paint); bbox(g, [0.10, 0.28, 0], [0.58, 0.035, 0.56], 0.02, C.dark, E.rough);
  hullSide(g, [[-0.28, 0.28], [-0.26, 0.60], [-0.92, 0.66], [-1.16, 0.56], [-1.18, 0.30]], -0.56, 0.56, 0.07, C.cream, E.paint);
  bbox(g, [-0.52, 0.70, 0], [0.25, 0.07, 0.52], 0.04, C.dark, E.rubber); bbox(g, [-0.80, 0.98, 0], [0.05, 0.22, 0.52], 0.04, C.dark, E.rubber); bbox(g, [-1.02, 0.72, 0], [0.16, 0.03, 0.44], 0.02, C.dark, E.rough);
  for (const s of [-1, 1]) { rod(g, [[0.72, 0.84, s * 0.50], [0.44, 1.72, s * 0.50]], 0.018, 6, C.dark, E.rough); rod(g, [[-0.96, 0.66, s * 0.50], [-1.04, 1.72, s * 0.50]], 0.018, 6, C.dark, E.rough); }
  bbox(g, [-0.30, 1.755, 0], [0.90, 0.035, 0.58], 0.03, C.white, E.paint);
  rod(g, [[0.60, 0.80, -0.26], [0.30, 1.02, -0.26]], 0.018, 6, C.dark, E.rough); { const P = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * 2 * Math.PI; P.push([0.30 + Math.sin(a) * 0.10, 1.03 + Math.sin(a) * 0.12, -0.26 + Math.cos(a) * 0.16]); } rod(g, P, 0.012, 6, C.black, E.rubber, false); }
  lamps(g, 1.15, 0.58, [-0.34, 0.34], 1, C.lamp, 0.07, 0.04); lamps(g, -1.18, 0.48, [-0.42, 0.42], 1, C.red, 0.05, 0.03);
  return g;
}
/** A ground power unit on a small trailer. 1.9 x 1.05 x 1.15 m (with its drawbar 2.7 m) */
function gpu() {
  const g = new Geo(); bbox(g, [-0.35, 0.72, 0], [0.92, 0.40, 0.50], 0.05, C.orange, E.paint); bbox(g, [-0.35, 0.29, 0], [0.95, 0.04, 0.48], 0.015, C.dark, E.rough);
  for (const x of [0.28, -0.98]) for (const s of [-1, 1]) wheel(g, x, s * 0.43, 0.20, 0.13, 14, C.white);
  for (const s of [-1, 1]) { for (let i = 0; i < 7; i++) bbox(g, [-0.92 + i * 0.07, 0.78, s * 0.505], [0.018, 0.22, 0.008], 0.004, C.dark, E.rough); pane(g, [[0.40, 0.56, s * 0.50], [-0.30, 0.56, s * 0.50], [-0.30, 1.02, s * 0.50], [0.40, 1.02, s * 0.50]], [0, 0, s], C.grey, E.paint); }
  rod(g, [[-0.95, 1.12, 0.22], [-0.95, 1.30, 0.22]], 0.035, 8, C.steel, E.steel); rod(g, [[0.55, 0.30, 0], [1.38, 0.24, 0]], 0.025, 8, C.dark, E.rough); rod(g, [[1.36, 0.24, -0.05], [1.36, 0.24, 0.05]], 0.02, 6, C.steel, E.steel);
  { const P = []; for (let i = 0; i <= 44; i++) { const a = i / 11 * 2 * Math.PI, r = 0.20 + i * 0.0012; P.push([0.12 + Math.cos(a) * r, 1.14 + i * 0.0012, Math.sin(a) * r]); } rod(g, P, 0.018, 5, C.black, E.rubber); }   // the cable on its lid
  return g;
}
/** A 28 in traffic cone */
function cone() { const g = new Geo(); bbox(g, [0, 0.018, 0], [0.18, 0.018, 0.18], 0.012, C.black, E.rubber); g.lathe([[0.137, 0.036], [0.128, 0.075], [0.100, 0.265], [0.0995, 0.268], [0.077, 0.420], [0.0765, 0.423], [0.032, 0.700], [0.020, 0.712], [0.002, 0.712]], 18, (j) => j === 3 || j === 4 ? C.white : C.orange, E.paint, null);
  return g; }
/** A wheeled extinguisher: 0.65 x 0.6 x 1.25 m */
function extCart() { const g = new Geo(); for (const s of [-1, 1]) wheel(g, -0.02, s * 0.24, 0.20, 0.07, 14, C.steel); rod(g, [[-0.02, 0.20, -0.24], [-0.02, 0.20, 0.24]], 0.014, 6, C.steel, E.steel);
  g.lathe([[0.02, 0.16], [0.12, 0.17], [0.155, 0.24], [0.155, 0.92], [0.12, 1.00], [0.05, 1.04], [0.045, 1.10], [0.002, 1.10]], 18, C.red, E.paint, T(0.06, 0, 0)); for (const s of [-1, 1]) rod(g, [[0.10, 0.02, s * 0.14], [-0.10, 0.30, s * 0.17], [-0.20, 0.98, s * 0.17], [-0.34, 1.10, s * 0.17]], 0.014, 6, C.steel, E.steel); rod(g, [[-0.34, 1.10, -0.17], [-0.34, 1.10, 0.17]], 0.014, 6, C.steel, E.steel);
  { const P = []; for (let i = 0; i <= 30; i++) { const a = i / 10 * 2 * Math.PI; P.push([0.06 + Math.cos(a) * 0.185, 0.50 + i * 0.010, Math.sin(a) * 0.185]); } rod(g, P, 0.014, 5, C.black, E.rubber); }
  rod(g, [[0.06, 1.10, 0], [0.06, 1.17, 0]], 0.02, 8, C.steel, E.steel); return g; }
/** An extinguisher in its red box on a post: 0.3 x 0.4 x 1.4 m */
function extBox() { const g = new Geo(); rod(g, [[0, 0, 0], [0, 1.02, 0]], 0.03, 8, C.steel, E.steel); bbox(g, [0, 1.12, 0], [0.11, 0.34, 0.17], 0.02, C.red, E.paint); pane(g, [[0.11, 0.86, -0.11], [0.11, 0.86, 0.11], [0.11, 1.34, 0.11], [0.11, 1.34, -0.11]], [1, 0, 0], C.glass, E.glass);
  for (const y of [1.40]) pane(g, [[0.11, y - 0.03, -0.11], [0.11, y - 0.03, 0.11], [0.11, y + 0.03, 0.11], [0.11, y + 0.03, -0.11]], [1, 0, 0], C.white, E.paint); return g; }
/** A wheeled bin: 0.75 x 0.6 x 1.07 m */
function bin() { const g = new Geo(); hullSide(g, [[0.30, 0.08], [0.36, 0.98], [-0.34, 0.98], [-0.26, 0.08]], -0.28, 0.28, 0.03, C.green, E.rough); hullSide(g, [[0.39, 0.98], [0.37, 1.04], [-0.34, 1.07], [-0.40, 1.02], [-0.38, 0.98]], -0.30, 0.30, 0.02, C.green, E.rough); for (const s of [-1, 1]) wheel(g, -0.24, s * 0.26, 0.10, 0.05, 12, C.dark); rod(g, [[-0.40, 1.0, -0.2], [-0.40, 1.0, 0.2]], 0.014, 6, C.dark, E.rough); return g; }

const lite = (f) => () => { LITE = true; try { return f(); } finally { LITE = false; } };
export const LITE_MODELS = { fuel_jet: lite(fuelJet), fuel_avgas: lite(fuelAvgas), tug: lite(tug), golf_cart: lite(golfCart), gpu: lite(gpu), cone: lite(cone), ext_cart: lite(extCart), ext_box: lite(extBox), bin: lite(bin) };
export const MODELS = { fuel_jet: fuelJet, fuel_avgas: fuelAvgas, tug, golf_cart: golfCart, gpu, cone, ext_cart: extCart, ext_box: extBox, bin };
export const SIZE = { fuel_jet: [10.0, 3.1, 2.95], fuel_avgas: [6.3, 2.64, 2.36], tug: [2.8, 1.24, 1.52], golf_cart: [2.42, 1.2, 1.8], gpu: [2.75, 1.05, 1.32], cone: [0.37, 0.37, 0.72], ext_cart: [0.75, 0.62, 1.18], ext_box: [0.24, 0.36, 1.47], bin: [0.8, 0.62, 1.08] };

// ---------------------------------------------------------------- tie-down things
/** One wedge of a pair of chocks: the slope looks to +x (to the tyre), w across, h high */
export function chock(w = 0.26, h = 0.10) { const g = new Geo(), d = h * 1.35; hullSide(g, [[-d / 2, 0], [d / 2, 0], [-d * 0.05, h], [-d * 0.32, h]], -w / 2, w / 2, 0.008, C.yellow, E.rough); rod(g, [[-d * 0.2, h * 0.55, w / 2 - 0.02], [-d * 0.2, h * 0.55, w / 2 + 0.03]], 0.012, 6, C.black, E.rubber); return g; }
/** A tie-down ring in a small patch of concrete, 0.3 m (the bright spots of the laser picture), flush with the ground */
export function ring() { const g = new Geo(); g.lathe([[0.150, 0.0], [0.146, 0.012], [0.062, 0.014], [0.058, 0.004], [0.002, 0.003]], 14, (j) => j > 2 ? C.dark : C.concrete, E.rough, null);
  const P = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; P.push([0.045 * Math.cos(a), 0.004 + 0.045 * Math.sin(a), 0]); } rod(g, P, 0.008, 6, C.steel, E.steel, false); return g; }
/** A rope from the ring A up to the point B: slack (m of sag), a knot below B, a loose end. World or local points; r = its radius */
export function ropeInto(g, A, B, slack = 0.10, r = 0.0075, loose = 0.45) {
  const n = 12, P = [], d = v3.sub(B, A), L = v3.len(d) || 1, u = v3.mul(d, 1 / L), knot = Math.max(0.6, 1 - 0.28 / L);
  for (let i = 0; i <= n; i++) { const t = i / n; P.push([A[0] + d[0] * t, A[1] + d[1] * t - slack * 4 * t * (1 - t) * (1 - 0.35 * t), A[2] + d[2] * t]); }
  P[0][1] += 0.035; for (const p of P) p[1] = Math.max(p[1], A[1] + r); rod(g, P, r, 5, C.rope, E.rope);
  // through the ring of the wing and back to the knot, 2 cm beside the rope
  const s = v3.norm(v3.cross(u, [0, 1, 0.02])), k = v3.add(A, v3.mul(d, knot)); k[1] -= slack * 4 * knot * (1 - knot) * (1 - 0.35 * knot);
  const side = (q, m) => v3.add(q, v3.mul(s, m)); rod(g, [B, side(v3.lerp(B, k, 0.5), 0.022), side(k, 0.012)], r, 5, C.rope, E.rope); { const M = m4.basis(u, Math.abs(u[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], k); g.lathe([[0.004, -0.035], [0.017, -0.026], [0.021, 0], [0.017, 0.026], [0.004, 0.035]].map(([a, b]) => [a, b]), 8, C.rope, E.rope, m4.mul(M, RZ90)); }
  if (loose > 0.05) { const e = Math.min(loose, k[1] - A[1] - 0.02); if (e > 0.05) rod(g, [side(k, 0.014), [k[0] + s[0] * 0.035, k[1] - e * 0.5, k[2] + s[2] * 0.035], [k[0] + s[0] * 0.03 + u[0] * 0.02, k[1] - e, k[2] + s[2] * 0.03 + u[2] * 0.02]], r, 5, C.rope, E.rope); }
}
