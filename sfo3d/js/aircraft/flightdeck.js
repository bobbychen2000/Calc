// Flight-deck windows of the imported airliner models, seen from outside: smooth nose skin round the windows, real openings with frame, seal and
// reveal, glass, the inner lining, wipers and air-data probes. Applied when a model is loaded (js/live/models.js decodeModel), like
// js/aircraft/highlift.js: the .sfom files stay as they are. What stands behind the glass comes from js/aircraft/flightdeck_inside.js.
//
//   cutFlightdeck(key, mesh)   the model's skin inside a box round the windows (table: cut) is taken out along three planes and replaced by one smooth
//                              surface Q: the nose table (flightdeck_nose.js), pulled onto the planes of the panes near them and onto the model's own
//                              skin at the border of the box. The new skin shares every corner with the old one and with the frames: no cracks. Paint
//                              (uv) is looked up in the old skin at the same station and angle, so the livery stays where it is.
//   two kinds of glass         clear glass (deck.glass) and the inside (deck.inside) are meshes of their own, drawn only near the camera
//                              (js/three/deck.js). The same panes are also in the main mesh as ordinary opaque dark glass, in a draw of their own
//                              (material tex -2): that is all that distant aircraft, the low tier and the old renderer show.
//
// Axes: x forward from the nose, y up, z starboard. Real metres in here, model units (real / scale) in what comes out.
// Pure arithmetic, no WebGL, the same result every time: tools/models/test_flightdeck.mjs runs the same code.
import { FLIGHTDECK } from './flightdeck_table.js';
import { makeNose, spline, at } from './flightdeck_nose.js';
import { hullPieces, shapeNose } from './flightdeck_shape.js';

const RAD = Math.PI / 180, RHO = 1.7;                                       // chart of the nose: (metres aft, angle * RHO metres)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const along = (p, n, t) => [p[0] + n[0] * t, p[1] + n[1] * t, p[2] + n[2] * t], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }, mirror = (p) => [p[0], p[1], -p[2]];

/** is there a flight deck for this model? */
export const hasFlightdeck = (key, table = FLIGHTDECK) => !!table[key];

// ---------------------------------------------------------------- one pane: a plane with a slight bulge, and rings round its outline
// ring(d, t): the outline moved outwards by d[edge] (negative: inwards) with the corners rounded over lengths t; every ring of a pane has the same
// number of points, point for point beside each other, so strips between two rings need no search
function makePane(t, seal, round) {
  const n = unit(t.n), U = unit(cross([0, 1, 0], n)), V = cross(n, U), C = t.corners, k = C.length, B = t.bulge, c = t.c;
  const h = (u, v) => B[0] * u * u + B[1] * u * v + B[2] * v * v + B[3] * u + B[4] * v + B[5];
  const at = (u, v, off = 0) => { const q = h(u, v) + off; return [c[0] + u * U[0] + v * V[0] + q * n[0], c[1] + u * U[1] + v * V[1] + q * n[1], c[2] + u * U[2] + v * V[2] + q * n[2]]; };
  const normal = (u, v) => { const a = 2 * B[0] * u + B[1] * v + B[3], b = B[1] * u + 2 * B[2] * v + B[4]; return unit([n[0] - a * U[0] - b * V[0], n[1] - a * U[1] - b * V[1], n[2] - a * U[2] - b * V[2]]); };
  const uv = (p) => { const q = sub(p, c); return [dot(q, U), dot(q, V), dot(q, n)]; };
  const E = C.map((a, i) => { const b = C[(i + 1) % k], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); return { a, d: [dx, dy], L, m: [dy / L, -dx / L], bow: t.bow[i] }; });
  const tan = (e, s) => { const x = e.d[0] + 4 * e.bow * (1 - 2 * s) * e.m[0], y = e.d[1] + 4 * e.bow * (1 - 2 * s) * e.m[1], l = Math.hypot(x, y); return [x / l, y / l]; };
  const cut2 = (p, a, q, b) => { const D = a[0] * b[1] - a[1] * b[0], s = ((q[0] - p[0]) * b[1] - (q[1] - p[1]) * b[0]) / D; return [p[0] + a[0] * s, p[1] + a[1] * s]; };
  const turn = E.map((e, i) => { const a = tan(E[(i + k - 1) % k], 1), b = tan(e, 0); return Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1]))); });
  const ne = E.map((e, i) => Math.max(3, Math.round((e.L - t.tb[i] - t.ta[(i + 1) % k]) / 0.068))), nf = C.map((_, i) => Math.max(round, Math.min(10, Math.round((t.ta[i] + t.tb[i]) / 0.03))));
  function ring(d, radii = null) {
    const D = typeof d === 'number' ? E.map(() => d) : d, P = E.map((e, i) => { const j = (i + k - 1) % k, f = E[j], a = tan(f, 1), b = tan(e, 0); return cut2([C[i][0] + D[j] * a[1], C[i][1] - D[j] * a[0]], a, [C[i][0] + D[i] * b[1], C[i][1] - D[i] * b[0]], b); });
    const T = (i, base, j) => { const g = Math.tan(turn[i] / 2); return Math.max(0.008, radii ? radii[i] * g : base + D[j] * g); }, out = [];
    const pt = (i, s) => { const a = P[i], b = P[(i + 1) % k], x = b[0] - a[0], y = b[1] - a[1], q = 4 * E[i].bow * s * (1 - s), l = Math.hypot(x, y); return [a[0] + x * s + q * y / l, a[1] + y * s - q * x / l]; };
    const len = P.map((a, i) => { const b = P[(i + 1) % k]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k, s0 = T(i, t.tb[i], i) / len[i], s1 = 1 - T(j, t.ta[j], i) / len[i]; for (let q = 0; q < ne[i]; q++) out.push(pt(i, s0 + (s1 - s0) * q / ne[i]));
      const p = pt(i, s1), r = pt(j, T(j, t.tb[j], j) / len[j]), X = cut2(p, tan(E[i], s1), r, tan(E[j], T(j, t.tb[j], j) / len[j])), W = Math.cos(turn[j] / 2);
      for (let q = 0; q < nf[j]; q++) { const f = q / nf[j], a = (1 - f) * (1 - f), b = 2 * W * f * (1 - f), e = f * f, w = a + b + e; out.push([(a * p[0] + b * X[0] + e * r[0]) / w, (a * p[1] + b * X[1] + e * r[1]) / w]); }
    }
    return out;
  }
  const outline = ring(0), dist = (u, v) => polyDist(outline, u, v), clear = seal.map(q => -q);
  // a point beside edge i: s = share of its length, off = metres outwards
  const beside = (i, s, off) => { const e = E[i], q = 4 * e.bow * s * (1 - s) + off; return [e.a[0] + e.d[0] * s + q * e.m[0], e.a[1] + e.d[1] * s + q * e.m[1]]; };
  return { c, n, U, V, at, normal, uv, ring, outline, dist, clear, beside, edges: E };
}
// signed distance of a point to a closed polygon (negative inside)
function polyDist(P, x, y) {
  let d = 1e9, w = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j], ex = b[0] - a[0], ey = b[1] - a[1], px = x - a[0], py = y - a[1], s = Math.min(1, Math.max(0, (px * ex + py * ey) / (ex * ex + ey * ey))), qx = px - s * ex, qy = py - s * ey; d = Math.min(d, qx * qx + qy * qy);
    if ((a[1] > y) !== (b[1] > y) && x < ex * (y - a[1]) / ey + a[0]) w = !w;
  }
  return w ? -Math.sqrt(d) : Math.sqrt(d);
}

// ---------------------------------------------------------------- the whole shape of one type
const cache = new Map();
/** table entry -> { key, scale, eye, floor, rear, skin, nose, panes, Q, ... }; `panes` carry outline / xyz / normal / centre as flightdeck_inside.js expects them */
export function specOf(key, table = FLIGHTDECK) {
  const T = table[key]; if (!T) return null; if (cache.has(T)) return cache.get(T);
  const nose = makeNose(T), P = T.panes.map((p, i) => makePane(p, T.seal[i], T.metal && !i ? 8 : 5)), wide = P.map((_, i) => (T.metal ? (i ? 0.055 : T.metal.w) : 0));
  // the skin at (metres aft, degrees from the crown): the nose table, pulled onto the panes' own surfaces round them
  // (foot: under the lower edge of the windshield's plate the pull ends within a few centimetres: there the hood meets the glass at an angle, as in Boeing's side view)
  const REACH = 0.32, low = T.foot ? Math.min(...P[0].outline.map(q => q[1])) - wide[0] : 0, reach = (i, e) => (T.foot && !i ? REACH + (T.foot - REACH) * smooth((low + 0.02 - e[1]) / 0.05) : REACH);
  // [pane, place on it, distance to its frame, share at that distance] of the panes within reach of p (starboard side), soft = where two panes begin to mix
  const pull = (p, soft) => { let W = 0, rest = 1; const G = []; P.forEach((q, i) => { const e = q.uv(p), d = q.dist(e[0], e[1]) - wide[i], R = reach(i, e); if (d > R) return; const g = 1 - smooth(d / R), near = g / (Math.max(d, 0) + soft) ** 2; G.push([q, e, near]); W += near; rest *= 1 - g; }); for (const e of G) e[2] *= (1 - rest) / (W || 1); return G; };
  const far = (x, a) => x < 0.85 || x > 3.9 || a > 88, fold = (q, th) => (th < 0 ? mirror(q) : q);
  function Q(x, th) {
    const a = Math.abs(th), p = nose.point(x, a), o = [0, 0, 0]; if (far(x, a)) return fold(p, th); for (const [q, e, w] of pull(p, 0.005)) { const r = q.at(e[0], e[1]); for (let k = 0; k < 3; k++) o[k] += (r[k] - p[k]) * w; }
    for (let k = 0; k < 3; k++) p[k] += o[k]; if (p[2] < 0) p[2] = 0; return fold(p, th);
  }
  // the normal is mixed like the place (not taken from the finished surface: a step of a millimetre between two panes would show in every reflection)
  const normal = (x, th) => { const a = Math.abs(th), n = nose.normal(x, a); if (far(x, a)) return fold(n, th); const p = nose.point(x, a), m = n.slice(); for (const [q, e, w] of pull(p, T.metal ? 0.005 : 0.03)) { const r = q.normal(e[0], e[1]); for (let k = 0; k < 3; k++) m[k] += (r[k] - n[k]) * w; } return fold(unit(m), th); };
  const spec = { ...T, key, nose, Q, normal, sheets: P, panes: P.map((q, i) => { const o = q.outline.map(e => q.at(e[0], e[1])); return { name: T.names[i], normal: q.n, centre: q.c, xyz: o, outline: o.map(p => { const e = nose.chart(p); return [e.x, e.th]; }) }; }) };
  cache.set(T, spec); return spec;
}

// ---------------------------------------------------------------- triangles between points of a plane (Delaunay; incremental)
// P: [[x, y], ...]; returns [[a, b, c], ...], counter-clockwise. The points are shaken by 1e-6 for the tests only (many lie on one circle).
export function triangulate(P) {
  const n = P.length, X = new Float64Array(n + 3), Y = new Float64Array(n + 3); let s = 1; const rnd = () => { s = (s * 16807) % 2147483647; return (s / 2147483647 - 0.5) * 2e-6; };
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < n; i++) { X[i] = P[i][0] + rnd(); Y[i] = P[i][1] + rnd(); x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  const R = 400 * Math.max(x1 - x0, y1 - y0, 1e-3), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; X.set([cx - 2 * R, cx + 2 * R, cx], n); Y.set([cy - R, cy - R, cy + 2 * R], n);
  const V = [n, n + 1, n + 2], N = [-1, -1, -1], dead = [0]; let last = 0;             // corners; neighbour opposite each corner
  const side = (a, b, x, y) => (X[b] - X[a]) * (y - Y[a]) - (Y[b] - Y[a]) * (x - X[a]);
  const inCircle = (t, x, y) => { const a = V[t * 3], b = V[t * 3 + 1], c = V[t * 3 + 2], ax = X[a] - x, ay = Y[a] - y, bx = X[b] - x, by = Y[b] - y, ex = X[c] - x, ey = Y[c] - y; return (ax * ax + ay * ay) * (bx * ey - ex * by) - (bx * bx + by * by) * (ax * ey - ex * ay) + (ex * ex + ey * ey) * (ax * by - bx * ay) > 0; };
  // neighbours in space one after the other: short walks
  const G = Math.max(1, Math.round(Math.sqrt(n / 3))), ord = P.map((_, i) => i), cell = (i) => { const a = Math.min(G - 1, Math.floor((X[i] - x0) / (x1 - x0 + 1e-9) * G)), b = Math.min(G - 1, Math.floor((Y[i] - y0) / (y1 - y0 + 1e-9) * G)); return a * G + (a & 1 ? G - 1 - b : b); }, key = ord.map(cell); ord.sort((a, b) => key[a] - key[b] || a - b);
  for (const p of ord) {
    const x = X[p], y = Y[p]; let t = last, go = true; for (let g = 0; go && g < 4 * n + 50; g++) { go = false; for (let e = 0; e < 3; e++) if (side(V[t * 3 + (e + 1) % 3], V[t * 3 + (e + 2) % 3], x, y) < 0) { t = N[t * 3 + e]; go = true; break; } }
    const hole = [t], rim = []; dead[t] = 1; for (let q = 0; q < hole.length; q++) { const h = hole[q]; for (let e = 0; e < 3; e++) { const o = N[h * 3 + e]; if (o >= 0 && dead[o]) continue; if (o >= 0 && inCircle(o, x, y)) { dead[o] = 1; hole.push(o); } else rim.push([V[h * 3 + (e + 1) % 3], V[h * 3 + (e + 2) % 3], o]); } }
    const first = new Map(), made = []; for (const [a, b, o] of rim) { const q = hole.length ? hole.pop() : dead.length; dead[q] = 0; V[q * 3] = p; V[q * 3 + 1] = a; V[q * 3 + 2] = b; N[q * 3] = o; if (o >= 0) for (let e = 0; e < 3; e++) if (V[o * 3 + (e + 1) % 3] === b && V[o * 3 + (e + 2) % 3] === a) N[o * 3 + e] = q; first.set(a, q); made.push(q); }
    for (const q of made) { const r = first.get(V[q * 3 + 2]); N[q * 3 + 1] = r; N[r * 3 + 2] = q; } last = made[0];
  }
  const out = []; for (let t = 0; t < dead.length; t++) if (!dead[t] && V[t * 3] < n && V[t * 3 + 1] < n && V[t * 3 + 2] < n) out.push([V[t * 3], V[t * 3 + 1], V[t * 3 + 2]]); return out;
}

// The same with given edges: where an edge of `want` is missing, the triangles it runs through are taken out and both sides filled again.
export function triangulateWith(P, want) {
  const T = triangulate(P), E = new Map(), K = (a, b) => a * 1e6 + b, put = (t) => { for (let k = 0; k < 3; k++) E.set(K(t[k], t[(k + 1) % 3]), t); }, off = (t) => { t.gone = true; for (let k = 0; k < 3; k++) if (E.get(K(t[k], t[(k + 1) % 3])) === t) E.delete(K(t[k], t[(k + 1) % 3])); }; T.forEach(put);
  const side = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]), all = T.slice(); let failed = 0;
  const fill = (a, b, L) => {                // polygon a, b, then L back from b to a, all to the left of a -> b
    if (!L.length) return; let c = 0; const inside = (x) => { const [p, q, r] = [P[a], P[b], P[L[c]]], d = P[x]; const A = [p[0] - d[0], p[1] - d[1]], B = [q[0] - d[0], q[1] - d[1]], C = [r[0] - d[0], r[1] - d[1]], a2 = A[0] ** 2 + A[1] ** 2, b2 = B[0] ** 2 + B[1] ** 2, c2 = C[0] ** 2 + C[1] ** 2; return (a2 * (B[0] * C[1] - B[1] * C[0]) - b2 * (A[0] * C[1] - A[1] * C[0]) + c2 * (A[0] * B[1] - A[1] * B[0])) > 0; };
    for (let i = 1; i < L.length; i++) if (inside(L[i])) c = i; const t = [a, b, L[c]]; all.push(t); put(t); fill(L[c], b, L.slice(0, c)); fill(a, L[c], L.slice(c + 1));
  };
  const from = new Map(); const fan = () => { from.clear(); for (const t of all) if (!t.gone) for (const v of t) { let L = from.get(v); if (!L) from.set(v, L = []); L.push(t); } }; let fresh = false;
  for (const [a, b] of want) {
    if (a === b || E.has(K(a, b)) || E.has(K(b, a))) continue; if (!fresh) { fan(); fresh = true; }
    let t = null, l, r; for (const q of from.get(a) || []) { if (q.gone) continue; const i = q.indexOf(a), u = q[(i + 1) % 3], v = q[(i + 2) % 3]; if (side(a, b, u) < 0 && side(a, b, v) > 0) { t = q; r = u; l = v; break; } } if (!t) { failed++; continue; }
    const left = [l], right = [r], cut = [t]; let ok = true; for (let g = 0; ok; g++) { const n = E.get(K(l, r)); if (!n || g > 400) { ok = false; break; } cut.push(n); const c = n.find(v => v !== l && v !== r); if (c === b) break; if (side(a, b, c) > 0) { l = c; left.push(c); } else { r = c; right.push(c); } }
    if (!ok) { failed++; continue; } cut.forEach(off); fill(a, b, left.reverse()); fill(b, a, right); fresh = false;
  }
  return { tri: all.filter(t => !t.gone), failed };
}

// points inside a chart region on nested square grids, closer together near the lines `far(p)` measures the distance to: spacing size(d)
function scatter(box, H, levels, size, far, inside) {
  const out = []; for (let l = 0; l < levels; l++) { const h = H / 2 ** l; for (let i = Math.ceil(box[0] / h); i * h <= box[2]; i++) for (let j = Math.ceil(box[1] / h); j * h <= box[3]; j++) {
    if (l && !(i & 1) && !(j & 1)) continue; const p = [i * h, j * h], d = far(p), want = size(d); if (d < want * 0.62 || (l && want > h * 1.5) || !inside(p)) continue; out.push(p); } }
  return out;
}

// ---------------------------------------------------------------- the cut
// mesh: { pos, nrm, uv, zone, idx, nv, draws: [{ mat, first, count }], mats } (as js/aircraft/highlift.js cutHighLift takes it). Returns null (no table row / no
// skin found) or the arrays with the new corners appended (old corners keep their numbers), the new draw list (part: what the draw is) and deck = { glass, inside, box, notes }.
// `room`: { flightdeckInside, DECK_MATS } of js/aircraft/flightdeck_inside.js; without it a plain dark box stands behind the glass.
export function cutFlightdeck(key, M, room = null, table = FLIGHTDECK) {
  const S = specOf(key, table); if (!S) return null; const s = S.scale; if (S.line) M = shapeNose(M, S); const { pos, nrm, uv, zone, idx, nv } = M, nt = idx.length / 3, K = S.cut, notes = [], { nose } = S;
  const triMat = new Int32Array(nt); for (const d of M.draws) for (let t = d.first / 3; t < (d.first + d.count) / 3; t++) triMat[t] = d.mat;
  // --- the nose: triangles of the painted hull that reach into the box, in welded pieces; the largest piece is the skin
  const piece = hullPieces(M, s, K.x1);
  const hull = piece[0]; if (!hull || hull.t.length < 200) return null;
  const gone = new Uint8Array(nt), atlas = M.mats.findIndex((m, i) => m.kind === 'paint' && m.tex === 0 && hull.t.some(t => triMat[t] === i));
  // loose parts of the old nose: posts, wipers, the dark lining, painted probes
  for (const p of piece) if (p !== hull && p.b[0] > -5.2 && p.b[2] < -0.9 && p.b[1] > -1.8 && p.b[3] < 2.2) for (const t of p.t) gone[t] = 1;
  // --- take the skin out along the planes x = -x0, x = -x1, y = y0
  const plane = [(p) => -p[0] - K.x0, (p) => p[0] + K.x1, (p) => p[1] - K.y], keep = [], old = [], rim = [[], [], []];
  const V = (i) => [pos[i * 3] * s, pos[i * 3 + 1] * s, pos[i * 3 + 2] * s, nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]];
  for (const t of hull.t) {
    const T = [V(idx[t * 3]), V(idx[t * 3 + 1]), V(idx[t * 3 + 2])], F = plane.map(f => T.map(f)); const glass = M.mats[triMat[t]].kind === 'glass';
    if (F.some(f => f[0] <= 0 && f[1] <= 0 && f[2] <= 0)) { if (!glass) old.push([T, t]); continue; }
    gone[t] = 1; if (!glass) old.push([T, t]); let P = T; const out = [];
    for (let k = 0; k < 3 && P; k++) { const f = P.map(plane[k]); if (f.every(v => v >= 0)) continue; const A = [], B = []; for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; (f[i] >= 0 ? A : B).push(P[i]); if (Math.abs(f[i]) < 1e-9) { if (f[i] >= 0) B.push(P[i]); continue; } if ((f[i] >= 0) !== (f[j] >= 0) && Math.abs(f[j]) >= 1e-9) { const q = mix(P[i], P[j], f[i] / (f[i] - f[j])); A.push(q); B.push(q); } } if (B.length > 2) out.push(B); P = A.length > 2 ? A : null; }
    for (const q of out) keep.push([q, triMat[t]]);
    if (P) for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; for (let k = 0; k < 3; k++) if (Math.abs(plane[k](a)) < 1e-6 && Math.abs(plane[k](b)) < 1e-6) rim[k].push(a, b); }
  }
  // --- the old skin asked at a station and an angle: { r, uv, n } of the triangle hit, or the nearest one
  const bins = new Map(), BX = 0.12, BT = 6; const O = old.map(([T, t]) => { const c = T.map(p => { const x = -p[0], y = p[1] - nose.yc(Math.min(6, Math.max(0.75, x))); return [x, Math.atan2(p[2], y) / RAD]; }); if (Math.max(c[0][1], c[1][1], c[2][1]) - Math.min(c[0][1], c[1][1], c[2][1]) > 180) for (const q of c) if (q[1] < 0) q[1] += 360; return { T, c, t }; });
  O.forEach((o, i) => { const x = o.c.map(q => q[0]), h = o.c.map(q => q[1]); for (let a = Math.floor((Math.min(...x) - 0.01) / BX); a <= Math.floor((Math.max(...x) + 0.01) / BX); a++) for (let b = Math.floor((Math.min(...h) - 0.5) / BT); b <= Math.floor((Math.max(...h) + 0.5) / BT); b++) { const k = a * 1000 + b; let L = bins.get(k); if (!L) bins.set(k, L = []); L.push(i); } });
  // shares of the three corners where the ray from the axis at (x, th) meets the plane of triangle o
  const share = (o, x, th) => { const [A, B, C] = o.T, sn = Math.sin(th * RAD), cs = Math.cos(th * RAD), y0 = nose.yc(x), g = (p) => (p[1] - y0) * sn - p[2] * cs, ax = -A[0] - x, bx = -B[0] - x, cx = -C[0] - x, ag = g(A), bg = g(B), cg = g(C); const a = bx * cg - cx * bg, b = cx * ag - ax * cg, c = ax * bg - bx * ag, d = a + b + c; return Math.abs(d) < 1e-14 ? null : [a / d, b / d, c / d]; };
  const seek = (x, th) => { const L = bins.get(Math.floor(x / BX) * 1000 + Math.floor(th / BT)); let best = null, bm = -0.02; if (L) for (const i of L) { const w = share(O[i], x, th); if (!w) continue; const m = Math.min(w[0], w[1], w[2]); if (m > bm) { const p = O[i].T, y = w[0] * p[0][1] + w[1] * p[1][1] + w[2] * p[2][1] - nose.yc(x), z = w[0] * p[0][2] + w[1] * p[1][2] + w[2] * p[2][2]; if (y * Math.cos(th * RAD) + z * Math.sin(th * RAD) < 0) continue; bm = m; best = { i, w }; } } return best; };
  const nearest = (x, th) => { let best = -1, bd = 1e9; O.forEach((o, i) => { const ax = (o.c[0][0] + o.c[1][0] + o.c[2][0]) / 3 - x, at = ((o.c[0][1] + o.c[1][1] + o.c[2][1]) / 3 - th) * RAD * RHO, d = ax * ax + at * at; if (d < bd) { bd = d; best = i; } }); return best; };
  const chart = new Int32Array(nv).fill(-1), cup = [], croot = (a) => { while (cup[a] !== a) a = cup[a] = cup[cup[a]]; return a; };      // paint charts: triangles that share corners
  for (const o of O) { const v = [0, 1, 2].map(k => idx[o.t * 3 + k]); for (const i of v) if (chart[i] < 0) { chart[i] = cup.length; cup.push(chart[i]); } cup[croot(chart[v[1]])] = croot(chart[v[0]]); cup[croot(chart[v[2]])] = croot(chart[v[0]]); } for (const o of O) o.p = croot(chart[idx[o.t * 3]]);

  // --- new faces: corners { p, n } in metres, by material
  const mats = M.mats.slice(), matOf = (m) => { mats.push(m); return mats.length - 1; }, faces = new Map(), face = (m, a, b, c) => { let L = faces.get(m); if (!L) faces.set(m, L = []); L.push(a, b, c); };
  const plain = (kind, color, rough, metal = 0) => matOf({ kind, color, tex: -1, rough, metal, white: 1, deck: 1 });
  const SEAL = plain('dark', [0.016, 0.018, 0.020], 0.6), PLATE = plain('dark', [0.50, 0.50, 0.485], 0.5), JOINT = plain('dark', [0.05, 0.05, 0.05], 0.7), BEVEL = plain('dark', [0.16, 0.16, 0.17], 0.15, 1), REVEAL = plain('dark', [0.030, 0.030, 0.032], 0.6), ARM = plain('dark', [0.02, 0.02, 0.02], 0.5), METAL = plain('metal', [0.62, 0.62, 0.61], 0.3), FAR = matOf({ kind: 'glass', color: [0.27, 0.31, 0.42], tex: -2, rough: 0.05, metal: 0, white: 1, deck: 1 });
  const both = (fn) => { for (const g of [1, -1]) { const m = g > 0 ? (q) => q : (q) => ({ ...q, p: mirror(q.p), n: mirror(q.n) }); fn((M_, a, b, c) => (g > 0 ? face(M_, a, b, c) : face(M_, m(a), m(c), m(b)))); } };
  const strip = (put, mat, A, B) => { const n = A.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; put(mat, A[i], B[i], B[j]); put(mat, A[i], B[j], A[j]); } };   // A inside, B outside, both counter-clockwise: faces out
  const line = (P, R, off, n = null) => R.map(e => { const q = P.at(e[0], e[1], off); return { p: q, n: n || P.normal(e[0], e[1]) }; });
  // the rounded lip of the seal next to the glass: its normals lean towards the pane, so the lower and inner edge show the sky and the upper one the ground
  const lip = (put, mat, P, A, a, B, b) => { const n = A.length, w = A.map((e, i) => { const p = A[(i + n - 1) % n], q = A[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; }), side = (R, off, t) => R.map((e, i) => ({ p: P.at(e[0], e[1], off), n: unit(along(P.normal(e[0], e[1]), [0, 1, 2].map(k => P.U[k] * w[i][0] + P.V[k] * w[i][1]), t)) })); strip(put, mat, side(A, a, 0.55), side(B, b, 1.3)); };
  const D = S.depth, clearRing = [], holes = [], plates = [], lineIn = [];
  S.sheets.forEach((P, i) => {
    const seal = S.seal[i], r0 = P.outline, rS = P.ring(seal.map(v => -v)); let edge = r0;
    both((put) => {
      if (S.bevel) { const rB = P.ring(seal.map(v => S.bevel - v)); strip(put, SEAL, line(P, rB, -D * 0.5), line(P, r0, 0)); lip(put, BEVEL, P, rS, -D, rB, -D * 0.5); }
      else strip(put, SEAL, line(P, rS, -D), line(P, r0, 0));
    });
    if (S.metal && !i) { const m = S.metal, a = P.ring(m.w, m.r), b = P.ring(m.w + m.joint, m.r.map(r => r + m.joint)); both((put) => { strip(put, PLATE, line(P, r0, 0), line(P, a, 0)); strip(put, JOINT, line(P, a, 0, P.n), line(P, b, 0, P.n)); }); edge = b; }
    holes.push(edge.map(e => P.at(e[0], e[1])));
    clearRing.push(rS); lineIn.push(rS.map(e => P.at(e[0], e[1], -D - S.reveal)));
    // the thickness of the opening: goes straight inwards, seen through the glass
    both((put) => { const A = line(P, rS, -D), B = line(P, rS, -D - S.reveal), n = rS.length; for (let k = 0; k < n; k++) { const j = (k + 1) % n, e = sub(A[j].p, A[k].p), m = unit(cross(P.n, e)), q = [A[k], A[j], B[j], B[k]].map(v => ({ p: v.p, n: m })); put(REVEAL, q[0], q[1], q[2]); put(REVEAL, q[0], q[2], q[3]); } });
  });

  // --- the new skin: one net between the border of the box and the openings
  const toChart = (p) => { const e = nose.chart(p); return [e.x, e.th * RAD * RHO]; }, T = [], C2 = [];                // corners { p, n } and their chart places
  const seen = new Map(), addPoint = (p, n) => { const k = p.map(v => Math.round(v * 5000)).join(); let i = seen.get(k); if (i === undefined) { i = T.length; seen.set(k, i); T.push({ p, n }); C2.push(toChart(p)); } return i; };
  const order = [(a, b) => a.h - b.h, (a, b) => a.h - b.h, (a, b) => a.x - b.x], border = { list: [], seen: new Map() };
  const track = (P, cmp) => {        // border points in order, long straight pieces divided
    const Q = P.map(v => ({ v, x: -v[0], h: Math.atan2(v[2], v[1] - nose.yc(-v[0])) })).sort(cmp), L = []; for (const q of Q) { const e = L[L.length - 1]; if (e && Math.hypot(e.v[0] - q.v[0], e.v[1] - q.v[1], e.v[2] - q.v[2]) < 4e-4) continue; if (e) { const g = Math.hypot(e.v[0] - q.v[0], e.v[1] - q.v[1], e.v[2] - q.v[2]), m = Math.ceil(g / 0.13); for (let i = 1; i < m; i++) L.push({ v: mix(e.v, q.v, i / m) }); if (g > 1.5) notes.push(`border gap ${g.toFixed(2)} m`); } L.push(q); }
    return L.map(q => { const k = q.v.slice(0, 3).map(v => Math.round(v * 2500)).join(); let j = border.seen.get(k); if (j === undefined) { j = addPoint(q.v.slice(0, 3), unit(q.v.slice(3, 6))); border.seen.set(k, j); } return j; });
  };
  const front = track(rim[0], order[0]), aft = track(rim[1], order[1]), stb = track(rim[2].filter(v => v[2] > 0), order[2]), port = track(rim[2].filter(v => v[2] < 0), order[2]); if (!front.length || !aft.length || !stb.length || !port.length) return null;
  const loop = [...front, ...stb, ...aft.slice().reverse(), ...port.slice().reverse()].filter((v, i, A) => v !== A[(i + A.length - 1) % A.length]), domain = loop.map(i => C2[i]), want = []; for (let i = 0; i < loop.length; i++) want.push([loop[i], loop[(i + 1) % loop.length]]);
  // the old skin's cut edges take the same corners: no corner of one side lies on a straight edge of the other (a pixel of light would show there)
  for (const k of keep) { const out = [], P = k[0]; P.forEach((a, i) => { const b = P[(i + 1) % P.length], fit = (v, t) => loop.reduce((r, j) => { const q = T[j].p, d = Math.hypot(q[0] - v[0], q[1] - v[1], q[2] - v[2]); return d < t && (!r || d < r.d) ? { d, q } : r; }, null);
      const on = plane.some(f => Math.abs(f(a)) < 1e-6), h = on && fit(a, 6e-4); out.push(h ? [...h.q, ...a.slice(3)] : a); if (!plane.some(f => Math.abs(f(a)) < 1e-6 && Math.abs(f(b)) < 1e-6)) return; const e = sub(b, a), l = dot(e, e), L = [];
      for (const j of loop) { const q = T[j].p, t = dot(sub(q, a), e) / l; if (t * l < 6e-4 * Math.sqrt(l) || (1 - t) * l < 6e-4 * Math.sqrt(l)) continue; const m = mix(a, b, t); if (Math.hypot(q[0] - m[0], q[1] - m[1], q[2] - m[2]) < 6e-4) L.push([t, [...q, ...m.slice(3)]]); } L.sort((x, y) => x[0] - y[0]).forEach(q => out.push(q[1])); });
    let f = 0; out.forEach((v, i) => { const d = (q) => Math.min(...plane.map(g => Math.abs(g(q)))); if (d(v) > d(out[f])) f = i; }); k[0] = [...out.slice(f), ...out.slice(0, f)]; }                    // (fan from the corner furthest from the cut)
  const normalAt = (p) => { const e = nose.chart(p); return S.normal(e.x, e.th); }, holeLoops = [], solid = [];
  // the common plate of panes 2 and 3 (777): its outer edge from the windshield's joint over the top, round the aft end and back below
  if (S.metal) solid.push(...plateLines(S, holes[0]));
  for (const g of [1, -1]) {
    holes.forEach((H) => { const L = H.map(p => { const q = g > 0 ? p : mirror(p); return addPoint(q, normalAt(q)); }); holeLoops.push(L.map(i => C2[i])); for (let i = 0; i < L.length; i++) want.push([L[i], L[(i + 1) % L.length]]); });
    for (const w of solid) if (w.edge) { const L = w.edge.map(p => { const q = g > 0 ? p : mirror(p); return addPoint(q, normalAt(q)); }); for (let i = 0; i + 1 < L.length; i++) want.push([L[i], L[i + 1]]); }
    for (const w of solid) if (w.area) plates.push({ area: w.area.map(p => toChart(g > 0 ? p : mirror(p))), mat: w.mat === 'joint' ? JOINT : PLATE });
  }
  const segs = want.map(([a, b]) => [C2[a], C2[b]]), sg = segGrid(segs), n0 = T.length;
  for (const [x, b] of scatter([K.x0, -4, K.x1, 4], 0.16, 3, (d) => Math.min(0.16, 0.045 + 0.4 * d), sg, (p) => polyDist(domain, p[0], p[1]) < 0 && !holeLoops.some(h => polyDist(h, p[0], p[1]) < 0))) {
    const th = b / RHO / RAD, p = S.Q(x, th), n = S.normal(x, th), y = p[1], w = Math.max(1 - smooth((x - K.x0 - 0.02) / (K.blend || 0.22)), 1 - smooth((K.x1 - 0.02 - x) / (K.aft || 0.45)), 1 - smooth((y - K.y - 0.02) / 0.4));
    let q = p, m = n; if (w > 0) { const o = seek(x, th); if (o) { const c = O[o.i].T, v = (k) => o.w[0] * c[0][k] + o.w[1] * c[1][k] + o.w[2] * c[2][k]; q = mix(p, [v(0), v(1), v(2)], w); m = unit(mix(n, unit([v(3), v(4), v(5)]), w)); } }
    T.push({ p: q, n: m }); C2.push([x, b]);
  }
  const net = triangulateWith(C2, want), skin = []; if (net.failed) notes.push(`${net.failed} edges of the outlines are not in the net`);
  for (const t of net.tri) { const c = [0, 1].map(k => (C2[t[0]][k] + C2[t[1]][k] + C2[t[2]][k]) / 3); if (polyDist(domain, c[0], c[1]) >= 0 || holeLoops.some(h => polyDist(h, c[0], c[1]) < 0)) continue; const P = plates.find(q => polyDist(q.area, c[0], c[1]) < 0); skin.push([t, P ? P.mat : atlas, c]); }
  // paint: each triangle takes one old triangle's chart; corners that lie in the same chart are looked up there, others follow its plane
  const paint = new Map(), hit = T.map((q, i) => { const e = C2[i]; return seek(e[0], e[1] / RHO / RAD); }), uvAt = (o, w) => { const c = O[o].T; return [6, 7].map(k => w[0] * c[0][k] + w[1] * c[1][k] + w[2] * c[2][k]); };
  for (const [t, m, c] of skin) {
    let u = [[0, 0], [0, 0], [0, 0]];
    if (m === atlas) { const th = c[1] / RHO / RAD, f = seek(c[0], th), o = f ? f.i : nearest(c[0], th); u = t.map(i => { if (f && hit[i] && O[hit[i].i].p === O[o].p) return uvAt(hit[i].i, hit[i].w); let w = share(O[o], C2[i][0], C2[i][1] / RHO / RAD) || [1 / 3, 1 / 3, 1 / 3]; const lo = f ? -0.6 : 0; w = w.map(v => Math.max(lo, v)); const k = w[0] + w[1] + w[2]; return uvAt(o, w.map(v => v / k)); }); }
    const ow = (k) => { const q = T[t[k]], e = u[k], key = t[k] + ':' + m + ':' + Math.round(e[0] * 16384) + ':' + Math.round(e[1] * 16384); let v = paint.get(key); if (!v) paint.set(key, v = { p: q.p, n: q.n, uv: e }); return v; }; face(m, ow(0), ow(1), ow(2));   // (chart: x aft, angle to starboard: counter-clockwise there is outwards)
  }

  // --- glass: the same panes twice, clear (deck.glass) and dark (main mesh)
  const glass = { pos: [], nrm: [], idx: [], film: [] };
  S.sheets.forEach((P, i) => {
    const R = clearRing[i], flat = Math.max(...S.panes[i].xyz.map(p => Math.abs(P.uv(p)[2]))) < 0.002, pts = R.slice(), step = 0.13, xs = R.map(p => p[0]), ys = R.map(p => p[1]);
    if (!flat) for (let u = Math.min(...xs) + step / 2; u < Math.max(...xs); u += step) for (let v = Math.min(...ys) + step / 2; v < Math.max(...ys); v += step) if (polyDist(R, u, v) < -0.05) pts.push([u, v]);
    const tri = triangulate(pts).filter(t => polyDist(R, (pts[t[0]][0] + pts[t[1]][0] + pts[t[2]][0]) / 3, (pts[t[0]][1] + pts[t[1]][1] + pts[t[2]][1]) / 3) < 0), W = line(P, pts, -D);
    both((put) => { for (const t of tri) put(FAR, W[t[0]], W[t[1]], W[t[2]]); });
    for (const g of [1, -1]) { const b = glass.pos.length / 3; for (const q of W) { glass.pos.push(q.p[0], q.p[1], g * q.p[2]); glass.nrm.push(q.n[0], q.n[1], g * q.n[2]); glass.film.push(...S.film[i]); } for (const t of tri) glass.idx.push(...(g > 0 ? [t[0], t[1], t[2]] : [t[0], t[2], t[1]]).map(k => k + b)); }
  });
  outfit(S, face, { ARM, METAL, SEAL });

  // --- the joint between radome and fuselage: a thin line on the skin as it is now (new skin, old skin, and the mixture at the border, as in the net above)
  const joints = []; if (S.radome) {
    const YR = S.radome.map(q => q[0]), XR = S.radome.map(q => q[1]), SR = spline(YR, XR), X = (y) => at(YR, XR, SR, Math.min(YR[YR.length - 1], Math.max(YR[0], y))), L = [];
    const skinAt = (x, th) => { const p = S.Q(x, th), n = S.normal(x, th), w = p[1] < K.y ? 1 : Math.max(1 - smooth((x - K.x0 - 0.02) / (K.blend || 0.22)), 1 - smooth((p[1] - K.y - 0.02) / 0.4)), o = w > 0 && seek(x, th); if (!o) return { p, n }; const c = O[o.i].T, v = (k) => o.w[0] * c[0][k] + o.w[1] * c[1][k] + o.w[2] * c[2][k]; return { p: mix(p, [v(0), v(1), v(2)], w), n: unit(mix(n, unit([v(3), v(4), v(5)]), w)) }; };
    for (let i = 0; i < 240; i++) { const th = -180 + 1.5 * i + 0.01; let x = 1; for (let k = 0; k < 4; k++) x = X(skinAt(x, th).p[1]); L.push(skinAt(x, th)); } joints.push(L);
  }

  // --- the inside
  // (made when first asked for: the low tier and the old renderer never do. `place`: what the caller does to positions afterwards, js/aircraft/stretch.js)
  let made = null; const U = (a) => Float32Array.from(a, v => v / s), deck = { notes, scale: s, place: null, get inside() { if (!made) { made = insideOf(S, room, lineIn, notes, joints); made.pos = U(made.pos); if (deck.place) deck.place(made.pos); deck.count.inside = made.idx.length / 3; } return made; } };

  // --- put everything together: old corners first, untouched
  const idxN = [], draws = []; const NP = [], NN = [], NU = [], NZ = []; let nn = nv; const number = new Map(), extra = (q, z, k) => { let m = number.get(k); if (!m) number.set(k, m = new Map()); let i = m.get(q); if (i === undefined) { i = nn++; m.set(q, i); NP.push(q.p[0] / s, q.p[1] / s, q.p[2] / s); NN.push(q.n[0], q.n[1], q.n[2]); const e = q.uv || [0, 0]; NU.push(e[0], e[1]); NZ.push(z); } return i; };
  for (const d of M.draws) { const first = idxN.length; for (let i = d.first; i < d.first + d.count; i += 3) if (!gone[i / 3]) idxN.push(idx[i], idx[i + 1], idx[i + 2]); if (idxN.length > first) draws.push({ ...d, first, count: idxN.length - first }); }
  for (const m of new Set(keep.map(k => k[1]))) { const first = idxN.length; for (const [P, q] of keep) if (q === m) { const c = P.map(v => { const i = nn++; NP.push(v[0] / s, v[1] / s, v[2] / s); const n = unit([v[3], v[4], v[5]]); NN.push(...n); NU.push(v[6], v[7]); NZ.push(0); return i; }); for (let i = 1; i + 1 < c.length; i++) idxN.push(c[0], c[i], c[i + 1]); } draws.push({ mat: m, first, count: idxN.length - first, part: 'cut' }); }
  const name = new Map([[atlas, 'skin'], [FAR, 'far'], [PLATE, 'plate'], [JOINT, 'joint'], [SEAL, 'seal'], [BEVEL, 'bevel'], [REVEAL, 'reveal'], [ARM, 'dark'], [METAL, 'metal']]), count = {}; for (const [m, L] of faces) { const first = idxN.length, z = m === atlas ? 0 : 5; for (const q of L) idxN.push(extra(q, z, m)); draws.push({ mat: m, first, count: L.length, part: name.get(m) }); count[name.get(m)] = L.length / 3; }
  const grow = (A, B, Ty) => { const R = new Ty(A.length + B.length); R.set(A); R.set(B, A.length); return R; };
  deck.glass = { pos: U(glass.pos), nrm: Float32Array.from(glass.nrm), idx: Uint32Array.from(glass.idx), film: Float32Array.from(glass.film) }; deck.count = { ...count, glass: glass.idx.length / 3 };
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < deck.glass.pos.length; i++) { mn[i % 3] = Math.min(mn[i % 3], deck.glass.pos[i]); mx[i % 3] = Math.max(mx[i % 3], deck.glass.pos[i]); } deck.box = [mn, mx];
  return { pos: grow(pos, NP, Float32Array), nrm: grow(nrm, NN, Float32Array), uv: grow(uv, NU, Float32Array), zone: grow(zone, NZ, Uint8Array), idx: Uint32Array.from(idxN), nv: nn, draws, mats, deck };
}

// distance of a chart point to the nearest of many short segments
function segGrid(L) {
  const H = 0.5, g = new Map(); L.forEach(([a, b], i) => { for (let x = Math.floor((Math.min(a[0], b[0]) - H) / H); x <= Math.floor((Math.max(a[0], b[0]) + H) / H); x++) for (let y = Math.floor((Math.min(a[1], b[1]) - H) / H); y <= Math.floor((Math.max(a[1], b[1]) + H) / H); y++) { const k = x * 1000 + y; let q = g.get(k); if (!q) g.set(k, q = []); q.push(i); } });
  return (p) => { let d = H * H; for (const i of g.get(Math.floor(p[0] / H) * 1000 + Math.floor(p[1] / H)) || []) { const [a, b] = L[i], ex = b[0] - a[0], ey = b[1] - a[1], px = p[0] - a[0], py = p[1] - a[1], s = Math.min(1, Math.max(0, (px * ex + py * ey) / (ex * ex + ey * ey || 1))), qx = px - s * ex, qy = py - s * ey; d = Math.min(d, qx * qx + qy * qy); } return Math.sqrt(d); };
}

// The plates of panes 2 and 3 of the 777 as lines on the skin: [{ edge: points }, { area: polygon, mat }]. `ring0` = joint round the windshield's plate (metres, 3-D).
// Their common border starts at the windshield's plate above, runs over both panes, round the aft end and back below, with a dark joint along it. The joint between the two plates
// follows pane 3's own plate: up its forward edge, `split` ahead of the pane, and round its upper forward corner into the border.
function plateLines(S, ring0) {
  const m = S.metal, [P1, P2, P3] = S.sheets, on = (p) => { const e = S.nose.chart(p); return S.Q(e.x, e.th); }, put = (P, q) => P.at(q[0], q[1]), seg = (P, i, off, s0, s1, n) => Array.from({ length: n + 1 }, (_, k) => put(P, P.beside(i, s0 + (s1 - s0) * k / n, off)));
  const [w2, w3] = m.side, q0 = P1.at(...P1.beside(1, 0.86, m.w + m.joint)), a0 = ring0.reduce((a, b) => (Math.hypot(...sub(b, q0)) < Math.hypot(...sub(a, q0)) ? b : a)), up = seg(P2, 1, w2[1], 0.12, 0.97, 18);
  // pane 3's own plate in the plane of the pane: its forward edge from below the border upwards, then the round corner (a quarter of a superellipse would do as well: a Bezier), ending on its upper edge
  const r = m.corner, L0 = P3.edges[0].L, L1 = P3.edges[1].L, A1 = P3.beside(0, 1, m.split), A2 = P3.beside(1, 0, w3[1]), d0 = unit([...sub2(P3.beside(0, 1, m.split), P3.beside(0, 0.9, m.split)), 0]), d1 = unit([...sub2(P3.beside(1, 0.1, w3[1]), P3.beside(1, 0, w3[1])), 0]);
  const D = d0[0] * d1[1] - d0[1] * d1[0], t = ((A2[0] - A1[0]) * d1[1] - (A2[1] - A1[1]) * d1[0]) / D, X = [A1[0] + d0[0] * t, A1[1] + d0[1] * t], sA = 1 + (t - r) / L0, B = [X[0] - d0[0] * r, X[1] - d0[1] * r], sB = ((X[0] + d1[0] * r - A2[0]) * d1[0] + (X[1] + d1[1] * r - A2[1]) * d1[1]) / L1, E = P3.beside(1, sB, w3[1]);
  const path = Array.from({ length: 27 }, (_, k) => P3.beside(0, -0.3 + (sA + 0.3) * k / 26, m.split)); for (let k = 1; k <= 8; k++) { const f = k / 8, u = 1 - f, c = 0.55; path.push([0, 1].map(q => u * u * u * B[q] + 3 * u * u * f * (B[q] + (X[q] - B[q]) * c) + 3 * u * f * f * (E[q] + (X[q] - E[q]) * c) + f * f * f * E[q])); }
  const top = [...Array.from({ length: 10 }, (_, k) => mix(a0, up[0], k / 10)), ...up, ...seg(P3, 1, w3[1], sB, 0.80, 9)], aftE = seg(P3, 2, w3[2], 0.12, 0.88, 12), low = [...seg(P3, 3, w3[3], 0.14, 0.98, 14), ...seg(P2, 3, w2[3], 0.02, 1.3, 26)], T = on(put(P3, E));
  const round = (A, B) => { const a = A[A.length - 1], b = B[0], da = unit(sub(a, A[A.length - 2])), db = unit(sub(b, B[1])), g = Math.hypot(...sub(b, a)) * 0.36, out = []; for (let k = 1; k < 8; k++) { const t = k / 8, u = 1 - t, c1 = along(a, da, g), c2 = along(b, db, g); out.push([0, 1, 2].map(q => u * u * u * a[q] + 3 * u * u * t * c1[q] + 3 * u * t * t * c2[q] + t * t * t * b[q])); } return out; };
  let L = [...top, ...round(top, aftE), ...aftE, ...round(aftE, low), ...low].map(on);
  L[0] = a0;                                 // above: a straight line to the windshield's joint, where the rounding of its corner begins; below: forward until the line meets that ring
  const R2 = ring0.map(p => P1.uv(p)), to = (p) => { const e = P1.uv(p); return polyDist(R2, e[0], e[1]); };
  L.reverse(); { let k = L.length >> 2; while (k > 1 && to(L[k - 1]) > 0) k--; let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const t = (lo + hi) / 2; if (to(mix(L[k], L[k - 1], t)) > 0) lo = t; else hi = t; } const c = mix(L[k], L[k - 1], lo), z = ring0.reduce((a, b) => (Math.hypot(...sub(b, c)) < Math.hypot(...sub(a, c)) ? b : a)); L = [z, ...L.slice(Math.hypot(...sub(L[k], z)) < 0.025 ? k + 1 : k)]; } L.reverse();
  const flat = (p) => { const e = S.nose.chart(p); return [e.x, e.th * RAD * RHO]; }, inner = [P1.at(...P1.beside(2, 0.05, 0)), P1.at(...P1.beside(2, 0.95, 0))];              // (the area closes under the windshield's own plate)
  // the joint between the plates: two lines side by side from the border below to one corner of the border above
  const sides = [1, -1].map(g => { const A = path.map((q, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), w = i === path.length - 1 ? 0 : g * m.joint / 2; return on(put(P3, [q[0] + (b[1] - a[1]) / l * w, q[1] - (b[0] - a[0]) / l * w])); }), F = A.map(flat); A[A.length - 1] = T; let G = L.map(flat);
    for (let i = 0; i + 1 < 20; i++) for (let k = L.length >> 1; k + 1 < G.length; k++) { const a = F[i], b = F[i + 1], c = G[k], d = G[k + 1], D = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (Math.abs(D) < 1e-12) continue; const s = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / D, t = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / D; if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
      const p = mix(L[k], L[k + 1], t); L.splice(k + 1, 0, p); return [p, ...A.slice(i + 2)]; }
    return null; });
  // the joint round both: the border and a line beside it, together again at both ends on the windshield's joint
  // (`on` slides points along the skin by some millimetres near the panes: the width is the difference of two such places, else the two lines run into each other)
  const wide = L.map((p, i) => { if (!i || i === L.length - 1) return p; const e = unit(sub(L[i + 1], L[i - 1])), c = S.nose.chart(p); return along(p, sub(on(along(p, cross(e, S.normal(c.x, c.th)), -m.joint)), on(p)), 1); });
  let i0 = 1, i1 = L.length - 2; while (to(wide[i0]) < 0.002 || to(L[i0]) < 0.002) i0++; while (to(wide[i1]) < 0.002 || to(L[i1]) < 0.002) i1--;
  const rim = [L[i0 - 1], ...wide.slice(i0, i1 + 1), L[i1 + 1]];
  const out = [{ edge: L }, { edge: rim }, { area: [...L.slice(i0 - 1, i1 + 2), ...rim.slice(1, -1).reverse()], mat: 'joint' }]; if (sides[0] && sides[1]) out.push({ edge: sides[0] }, { edge: sides[1] }, { area: [...sides[0], ...sides[1].slice(0, -1).reverse()], mat: 'joint' }); out.push({ area: [...L, ...inner], mat: 'plate' }); return out;
}
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];

// ---------------------------------------------------------------- wipers and probes
function outfit(S, face, { ARM, METAL, SEAL }) {
  const on = (x, y, z, off = 0) => { const e = S.nose.chart([-x, y, z]), p = S.Q(e.x, e.th), n = S.normal(e.x, e.th); return { p: along(p, n, off), n }; };
  const quad = (m, a, b, c, d) => { const n = unit(cross(sub(b, a), sub(c, a))), v = (p) => ({ p, n }); for (const g of [1, -1]) { const q = (p) => (g > 0 ? v(p) : { p: mirror(p), n: mirror(n) }); if (g > 0) { face(m, q(a), q(b), q(c)); face(m, q(a), q(c), q(d)); } else { face(m, q(a), q(c), q(b)); face(m, q(a), q(d), q(c)); } } };
  // a bar with a rectangular section along points { p, n }: w across, h along n
  const bar = (m, P, w, h) => { const R = P.map((q, i) => { const a = P[Math.max(0, i - 1)].p, b = P[Math.min(P.length - 1, i + 1)].p, t = unit(sub(b, a)), c = unit(cross(q.n, t)), u = unit(cross(t, c)), wi = Array.isArray(w) ? w[i] : w, hi = Array.isArray(h) ? h[i] : h; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => along(along(q.p, c, x * wi / 2), u, y * hi / 2)); });
    for (let i = 0; i + 1 < R.length; i++) for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; quad(m, R[i][k], R[i][j], R[i + 1][j], R[i + 1][k]); } const e = R[R.length - 1]; quad(m, R[0][3], R[0][2], R[0][1], R[0][0]); quad(m, e[0], e[1], e[2], e[3]); };
  const disc = (m, c, r, h, r2 = r) => { const n = c.n, a = unit(cross(n, [0, 1, 0])), b = cross(n, a), q = (k, R, o) => { const t = k / 14 * 2 * Math.PI; return along(along(along(c.p, a, R * Math.cos(t)), b, R * Math.sin(t)), n, o); }; for (let k = 0; k < 14; k++) { quad(m, q(k, r, -0.01), q(k + 1, r, -0.01), q(k + 1, r2, h), q(k, r2, h)); const v = [along(c.p, n, h), q(k + 1, r2, h), q(k, r2, h)]; for (const g of [1, -1]) { const e = v.map(p => (g > 0 ? { p, n } : { p: mirror(p), n: mirror(n) })); if (g > 0) face(m, e[0], e[2], e[1]); else face(m, e[0], e[1], e[2]); } } };
  if (S.wiper) {
    const w = S.wiper, [a, b] = w.blade, B = Array.from({ length: 9 }, (_, i) => { const t = i / 8, q = mix(a, b, t); return on(...q, 0.014); }); bar(ARM, B, 0.010, 0.024); bar(ARM, B.map(q => ({ p: along(q.p, q.n, 0.016), n: q.n })), 0.016, 0.007);
    const A = []; w.arm.forEach((q, i) => { if (i) { const e = w.arm[i - 1]; for (let k = 1; k < 4; k++) { const m = mix(e, q, k / 4); A.push(on(m[0], m[1], m[2], m[3])); } } A.push(on(...q)); });     // a flat tapered crank with a small oval end over the spindle, then a slim arm; `web`: the thin strut that leaves the three-cornered opening in the elbow of the 777's
    bar(ARM, A, A.map((_, i) => (i < 4 ? 0.026 - 0.003 * i : 0.015 - 0.0006 * i)), A.map((_, i) => (i < 4 ? 0.013 : 0.010 - 0.0003 * i)));
    if (w.web) { const e = w.arm[1], a = mix(e, w.arm[0], w.web[0]), b = mix(e, w.arm[2], w.web[1]); bar(ARM, [on(...a), on(...b)], [0.012, 0.008], [0.012, 0.009]); }
    const s0 = w.arm[0], sp = on(s0[0], s0[1], s0[2], s0[3] - 0.004), dir = unit(sub(A[1].p, A[0].p)); for (const [k, r] of [[0.004, 0.015], [-0.006, 0.014]]) disc(ARM, { p: along(sp.p, dir, k), n: sp.n }, r, 0.012, r * 0.8); disc(ARM, on(s0[0], s0[1], s0[2]), 0.009, s0[3], 0.009); disc(METAL, { p: along(sp.p, sp.n, 0.012), n: sp.n }, 0.005, 0.003); const c = on(...w.clip, 0.035); bar(METAL, [{ p: along(c.p, unit(sub(B[8].p, B[0].p)), -0.03), n: c.n }, { p: along(c.p, unit(sub(B[8].p, B[0].p)), 0.03), n: c.n }], 0.020, 0.012);
  }
  for (const q of S.probes || []) {
    const h = S.nose.halfWidth(q.x, q.y), c = on(q.x, q.y, h), f = unit(sub([1, 0, 0], along([0, 0, 0], c.n, c.n[0])));      // f: forward along the skin
    if (q.k === 'vane') { disc(METAL, c, 0.058, 0.004); disc(ARM, c, 0.028, 0.012, 0.024); bar(ARM, [{ p: along(along(c.p, c.n, 0.055), f, 0.012), n: c.n }, { p: along(along(c.p, c.n, 0.055), f, -0.075), n: c.n }], [0.010, 0.022], [0.085, 0.085]); }
    else if (q.k === 'disc') { disc(ARM, c, 0.055, 0.004); disc(METAL, c, 0.030, 0.007, 0.028); }
    else { const M = q.pale ? METAL : ARM, foot = along(c.p, c.n, 0.004), top = along(along(c.p, c.n, q.mast), f, q.mast * 0.7); bar(ARM, [{ p: along(foot, f, 0.075), n: c.n }, { p: along(foot, f, -0.065), n: c.n }], 0.055, 0.008);
      bar(M, [{ p: foot, n: f }, { p: top, n: f }], [0.016, 0.014], [0.085, 0.045]); bar(q.pale ? METAL : ARM, [{ p: along(top, f, -0.03), n: c.n }, { p: along(top, f, q.len * 0.55), n: c.n }, { p: along(top, f, q.len), n: c.n }], [0.020, 0.020, 0.011], [0.020, 0.020, 0.011]); bar(METAL, [{ p: along(top, f, q.len - 0.002), n: c.n }, { p: along(top, f, q.len + 0.02), n: c.n }], [0.011, 0.009], [0.011, 0.009]); }
  }
  void SEAL;
}

// ---------------------------------------------------------------- behind the glass
// lining: the inner side of the hull from the openings to the rear wall, cut with the same rings; then what flightdeck_inside.js puts there
function insideOf(S, room, rings, notes, joints = []) {
  const pos = [], nrm = [], mat = [], idx = [], add = (p, n, m) => { pos.push(...p); nrm.push(...n); mat.push(m); return mat.length - 1; };
  const { nose } = S, deep = S.depth + S.reveal, X0 = S.wall ?? -S.panes[0].xyz.reduce((a, p) => Math.max(a, p[0]), -9) - 0.16, X1 = -S.rear + 0.02, low = S.floor - 0.16, P = [], C = [], want = [], holes = [];
  const lift = (x, th) => { const p = S.Q(x, th), n = S.normal(x, th); return { p: along(p, n, -deep), n: [-n[0], -n[1], -n[2]] }; }, put = (x, b) => { const q = lift(x, b / RHO / RAD); P.push(q); C.push([x, b]); return P.length - 1; };
  const bottom = (x) => { let a = 20, b = 170; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (nose.point(x, m)[1] > low) a = m; else b = m; } return a * RAD * RHO; };
  const F = [], step = 0.3; const b0 = bottom(X0), nb = 14; for (let i = 0; i <= nb; i++) F.push(put(X0, -b0 + 2 * b0 * i / nb)); const m = Math.ceil((X1 - X0) / step), St = [], Po = []; for (let i = 1; i < m; i++) { const x = X0 + (X1 - X0) * i / m, b = bottom(x); St.push(put(x, b)); Po.push(put(x, -b)); }
  const b1 = bottom(X1), A = []; for (let i = 0; i <= 18; i++) A.push(put(X1, b1 - 2 * b1 * i / 18)); const loop = [...F, ...St, ...A, ...Po.reverse()], domain = loop.map(i => C[i]); loop.forEach((a, i) => want.push([a, loop[(i + 1) % loop.length]]));
  for (const g of [1, -1]) for (const R of rings) { const L = R.map(p => { const q = g > 0 ? p : mirror(p), e = nose.chart(q), n = S.normal(e.x, e.th); P.push({ p: q, n: [-n[0], -n[1], -n[2]] }); C.push([e.x, e.th * RAD * RHO]); return P.length - 1; }); holes.push(L.map(i => C[i])); for (let i = 0; i < L.length; i++) want.push([L[i], L[(i + 1) % L.length]]); }
  const sg = segGrid(want.map(([a, b]) => [C[a], C[b]]));
  for (const [x, b] of scatter([X0, -4, X1, 4], 0.36, 3, (d) => Math.min(0.36, 0.06 + 0.8 * d), sg, (p) => polyDist(domain, p[0], p[1]) < 0 && !holes.some(h => polyDist(h, p[0], p[1]) < 0))) put(x, b);
  const net = triangulateWith(C, want), v = P.map(q => add(q.p, q.n, 0)); if (net.failed) notes.push(`${net.failed} edges of the lining are not in the net`);
  for (const t of net.tri) { const c = [0, 1].map(k => (C[t[0]][k] + C[t[1]][k] + C[t[2]][k]) / 3); if (polyDist(domain, c[0], c[1]) >= 0 || holes.some(h => polyDist(h, c[0], c[1]) < 0)) continue; idx.push(v[t[0]], v[t[2]], v[t[1]]); }
  const wall = (L, n, mt) => { const q = L.map(i => add(P[i].p, n, mt)), c = add(L.reduce((s, i) => s.map((v, k) => v + P[i].p[k] / L.length), [0, 0, 0]), n, mt); for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; const w = dot(cross(sub(pos.slice(a * 3, a * 3 + 3), pos.slice(c * 3, c * 3 + 3)), sub(pos.slice(b * 3, b * 3 + 3), pos.slice(c * 3, c * 3 + 3))), n); if (Math.abs(w) < 1e-10) continue; idx.push(c, w > 0 ? a : b, w > 0 ? b : a); } };
  // the lining is a closed box in itself: ahead of the main panel, under the floor and behind the rear wall it is shut with the glareshield's black
  wall(F, [-1, 0, 0], 2); if (room) wall(A, [1, 0, 0], 2); const lo = [[F[nb], F[0]], ...St.map((v, i) => [v, Po[m - 2 - i]]), [A[0], A[18]]].map(e => e.map(i => add(P[i].p, [0, 1, 0], 2))); for (let i = 1; i < lo.length; i++) { const [a, b] = lo[i - 1], [c, d] = lo[i]; idx.push(a, d, c, a, b, d); }
  if (room) { const G = room.flightdeckInside(S), b = mat.length; for (let i = 0; i < G.mat.length; i++) { pos.push(G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]); nrm.push(G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2]); mat.push(G.mat[i]); } for (const i of G.idx) idx.push(i + b); }
  else {                                                                                   // a plain dark box: rear wall, floor, a slab for the instrument panel
    wall(A, [1, 0, 0], 20); const fl = [], n = [0, 1, 0]; for (let i = 0; i <= 8; i++) { const x = X0 + 0.02 + (X1 - X0 - 0.03) * i / 8, h = nose.halfWidth(x, S.floor, 0.05); fl.push(add([-x, S.floor, -h], n, 1), add([-x, S.floor, h], n, 1)); if (i) { const k = fl.length; idx.push(fl[k - 4], fl[k - 3], fl[k - 2], fl[k - 3], fl[k - 1], fl[k - 2]); } }
    const xa = X0 + 0.02, xb = -S.eye[0] - 0.66, ya = S.eye[1] - 0.5, yb = S.eye[1] - 0.33, g = []; for (let i = 0; i <= 5; i++) { const x = xa + (xb - xa) * i / 5, y = Math.min(ya + (yb - ya) * i / 5, nose.crown(x) - 0.12), h = nose.halfWidth(x, y, 0.05); g.push(add([-x, y, -h], n, 2), add([-x, y, h], n, 2)); if (i) { const k = g.length; idx.push(g[k - 4], g[k - 3], g[k - 2], g[k - 3], g[k - 1], g[k - 2]); } }
    const h = nose.halfWidth(xb, yb, 0.05), q = [[-xb, yb, -h], [-xb, yb, h], [-xb, S.floor, h], [-xb, S.floor, -h]].map(p => add(p, [-1, 0, 0], 3)); idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  const inner = mat.length, lit = shirtLight(pos, nrm, mat, idx); screws(S, add, idx); if (room) for (const L of joints) hairline(L, add, idx); const amb = skyShare(S, pos, nrm, inner);
  return { pos, nrm: Float32Array.from(nrm), mat: Uint8Array.from(mat), amb, lit: Float32Array.from(mat, (_, i) => (i < inner ? lit[i] : 0)), idx: Uint32Array.from(idx) };
}

// light on the faces from the white shirts under them [inf]: how many times the sunlight that is thrown about in the cockpit everywhere (js/three/deck.js BOUNCE: 0.0107 of the sun's for
// each square metre of sunlit pane, 0.8 of them) reaches a corner of skin or hair. A shirt sends out 0.75 (glass) x 0.73 (cloth) x 0.6 (slant) of the sun's light from the 45 % of it that
// the sun reaches: 0.148 x the share of the corner's view that the shirt fills, so 17 x that share more than the rest
function shirtLight(pos, nrm, mat, idx) {
  const SKIN = new Set([16, 17, 18, 24]), out = new Float32Array(mat.length).fill(1), T = [], P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let i = 0; i < idx.length; i += 3) if (mat[idx[i]] === 13) { const a = P(idx[i]), b = P(idx[i + 1]), c = P(idx[i + 2]), n = cross(sub(b, a), sub(c, a)).map(v => v / 2); T.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3, n, Math.hypot(...n)]); }
  for (let i = 0; i < mat.length; i++) if (SKIN.has(mat[i])) { const p = P(i), N = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]; let f = 0; for (const t of T) { const d = sub(t, p), q = dot(d, d); if (q > 1) continue; const a = dot(N, d), b = -dot(t[3], d); if (a > 0 && b > 0) f += a * b / (Math.PI * q * q + t[4] * q); } out[i] = 1 + 17 * Math.min(0.5, f); }
  return out;
}

// a joint on the skin: a closed strip 5 mm wide, 3 mm over it (the skin is made of flat triangles); outside like the screws, and like them drawn only near the camera
function hairline(L, add, idx) {
  const n = L.length, R = L.map((q, i) => { const c = unit(cross(q.n, unit(sub(L[(i + 1) % n].p, L[(i + n - 1) % n].p)))), p = along(q.p, q.n, 0.003); return [add(along(p, c, -0.0025), q.n, 28), add(along(p, c, 0.0025), q.n, 28)]; });
  for (let i = 0; i < n; i++) { const [a, b] = R[i], [c, d] = R[(i + 1) % n]; idx.push(a, d, b, a, c, d); }
}

// screw heads round the panes: small six-sided discs a millimetre over the skin. They are outside, but only worth drawing near, so they ride on this mesh
function screws(S, add, idx) {
  if (!S.screws) return; const { step, mat, panes } = S.screws, per = (v, k) => (Array.isArray(v) ? v[k] : v);
  S.sheets.forEach((P, k) => { if (!panes.includes(k)) return; const r = per(S.screws.r, k), flat = S.metal && !k, R = P.ring(per(S.screws.off, k)); let L = 0; const D = R.map((a, i) => { const b = R[(i + 1) % R.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); L += l; return l; }), n = Math.round(L / step); let i = 0, s = 0;
    for (let q = 0; q < n; q++) { const t = q * L / n; while (s + D[i] < t) s += D[i++]; const a = R[i], b = R[(i + 1) % R.length], f = (t - s) / D[i], e = S.nose.chart(P.at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)), N = flat ? P.n : S.normal(e.x, e.th), p = along(flat ? P.at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) : S.Q(e.x, e.th), N, 0.001), u = unit(cross(N, [0, 1, 0])), v = cross(N, u);
      for (const g of [1, -1]) { const m = g > 0 ? (z) => z : mirror, c = Array.from({ length: 6 }, (_, j) => add(m(along(along(p, u, r * Math.cos(j * Math.PI / 3)), v, r * Math.sin(j * Math.PI / 3))), m(N), mat)); for (let j = 1; j < 5; j++) idx.push(c[0], g > 0 ? c[j] : c[j + 1], g > 0 ? c[j + 1] : c[j]); } } });
}

// share of the sky's light that reaches each inside corner through the panes: form factor of every pane seen from the corner (Lambert's polygon formula, what lies
// behind the corner's horizon cut off), nothing in between counted; plus a little that comes back from the walls [inf]
function skyShare(S, pos, nrm, inner) {
  const W = []; S.sheets.forEach((P) => { const R = P.ring(P.clear), m = Math.max(1, Math.floor(R.length / 10)), q = R.filter((_, i) => i % m === 0).map(e => P.at(e[0], e[1])); W.push(q, q.map(mirror).reverse()); });
  const out = new Float32Array(pos.length / 3).fill(1);                   // (corners from `inner` on lie outside: all of it)
  for (let i = 0; i < inner; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], N = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]; let f = 0;
    for (const w of W) {
      const v = w.map(q => sub(q, p)), h = v.map(q => dot(q, N)); if (h.every(a => a <= 0)) continue; const C = []; for (let k = 0; k < v.length; k++) { const j = (k + 1) % v.length; if (h[k] > 0) C.push(v[k]); if ((h[k] > 0) !== (h[j] > 0)) C.push(mix(v[k], v[j], h[k] / (h[k] - h[j]))); }
      let g = 0; const u = C.map(unit); for (let k = 0; k < u.length; k++) { const a = u[k], b = u[(k + 1) % u.length], c = cross(a, b), l = Math.hypot(...c); if (l > 1e-9) g += Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * dot(c, N) / l; } f += Math.abs(g) / (2 * Math.PI);
    }
    out[i] = 0.06 + 0.85 * Math.min(1, f);
  }
  return out;
}
