// Simplification with a guaranteed reach (package B; docs/phase3_fleet_design.md 4.1).
//
//   fit(S, m, opts)     glbpack.mjs simplify (meshoptimizer, same options), then every vertex of the original (and points along its long edges) is measured against the result: one that lies farther than opts.reach
//                       metres from it is locked and the simplifier runs again (at most opts.rounds times).  The simplifier's own error is a distance to planes: at a thin tip or edge
//                       it is small while the outline has already moved in by several times as much.  opts.rim: a closer reach for the places on an open edge of a piece over 0.4 m (two skins
//                       that meet without sharing the edge must not drift apart); opts.rims: a Set of such places (x + ',' + y + ',' + z, single precision), any other open edge is one the packer made where nobody sees it -> { ...mesh, far: vertices still beyond the reach, worst: metres }
//                       Vertices no triangle uses are left out first: the simplifier files every vertex of the array under its place, and one that shares a place with a used one makes
//                       that place a corner it never moves (one gear door: 7,650 triangles at 1.5 mm with them, 110 without)
//                       Every connected piece is simplified on its own: the simplifier works in single precision on the piece scaled to one, and a quarter of a millimetre in a whole
//                       airframe drowns in the rounding (a wing of the smoke test: 17,900 triangles with the airframe, 8,100 alone).  opts.crumbs: pieces no larger than this (diagonal, metres) are dropped;
//                       opts.flat [size, depth]: also pieces up to `size` that nowhere stand off the larger ones by more than `depth` (louvres, screws, hinges on a skin);
//                       opts.wires: pieces thinner than this (surface over pi x length: the diameter of a wire, a hose, a whip): flattened they would show their backs
//                       opts.even: metres; afterwards every place of the result moves along its normal by up to this much, opts.gain (0.4) of the way to where the original lies as far outside the result as inside:
//                       chords across a round body lie inside it, and a level cut from chords alone is thinner than the aircraft (smoke test at 8 mm, outline from the side 0.6 % small; the whole way would make the wing from the front 1 % thick, since
//                       its outline there runs through the corners)
//                       opts.dense: a long triangle is held against the original wherever a side is cut into so many parts, instead of in its middle alone (a side that cuts an inner corner off near one of its ends: the bend under a winglet)
//   join(m, deg)        vertices of a merged mesh with the same place, the same material and normals within `deg` of each other become one (mean normal and light; not where their light differs by a quarter and more: the dark wall of a gap beside a skin; deg 180 takes the brightest).  Pieces cut
//                       apart and split edges leave several vertices in one place, which the simplifier treats as a crease
//   distances(P, T)     distance of every point (x, y, z, ...) to the nearest triangle of a soup (9 floats a triangle), capped
import { GLB } from './common.mjs';

/** Squared distance of p to triangle T[o..o+8] (Ericson, Real-Time Collision Detection 5.1.5). */
function d2(px, py, pz, T, o) {
  const ax = T[o], ay = T[o + 1], az = T[o + 2], abx = T[o + 3] - ax, aby = T[o + 4] - ay, abz = T[o + 5] - az, acx = T[o + 6] - ax, acy = T[o + 7] - ay, acz = T[o + 8] - az, apx = px - ax, apy = py - ay, apz = pz - az;
  let u = 0, v = 0; const d1 = abx * apx + aby * apy + abz * apz, e2 = acx * apx + acy * apy + acz * apz;
  if (!(d1 <= 0 && e2 <= 0)) { const bx = apx - abx, by = apy - aby, bz = apz - abz, d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz;
    if (d3 >= 0 && d4 <= d3) u = 1; else { const vc = d1 * d4 - d3 * e2; if (vc <= 0 && d1 >= 0 && d3 <= 0) u = d1 / (d1 - d3); else { const cx = apx - acx, cy = apy - acy, cz = apz - acz, d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz;
      if (d6 >= 0 && d5 <= d6) v = 1; else { const vb = d5 * e2 - d1 * d6; if (vb <= 0 && e2 >= 0 && d6 <= 0) v = e2 / (e2 - d6); else { const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { v = (d4 - d3) / (d4 - d3 + d5 - d6); u = 1 - v; } else { const k = 1 / (va + vb + vc); u = vb * k; v = vc * k; } } } } } }
  const x = apx - abx * u - acx * v, y = apy - aby * u - acy * v, z = apz - abz * u - acz * v; return x * x + y * y + z * z;
}
export function distances(P, T, cap = 0.2, tri = null, tree = GLB.bvhBuild(T)) {
  const { lo, hi, idx, left, start, cnt } = tree, n = P.length / 3, out = new Float32Array(n), st = new Int32Array(256), box = (b, x, y, z) => { const i = b * 3, a = Math.max(lo[i] - x, 0, x - hi[i]), c = Math.max(lo[i + 1] - y, 0, y - hi[i + 1]), e = Math.max(lo[i + 2] - z, 0, z - hi[i + 2]); return a * a + c * c + e * e; };
  for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let best = cap * cap, sp = 0; st[sp++] = 0;
    while (sp) { const b = st[--sp]; if (box(b, x, y, z) >= best) continue; if (left[b] < 0) { for (let j = start[b], e = j + cnt[b]; j < e; j++) { const q = d2(x, y, z, T, idx[j] * 9); if (q < best) { best = q; if (tri) tri[i] = idx[j]; } } } else { const l = left[b], r = start[b]; if (box(l, x, y, z) < box(r, x, y, z)) { st[sp++] = r; st[sp++] = l; } else { st[sp++] = l; st[sp++] = r; } } }
    out[i] = Math.sqrt(best); }
  return out;
}
export function join(m, deg = 12) {
  const n = m.mid.length, id = new Map(), re = new Uint32Array(n), C = Math.cos(deg * Math.PI / 180), S = new Float64Array(n * 5), used = new Uint8Array(n); for (const v of m.idx) used[v] = 1;
  for (let i = 0; i < n; i++) { re[i] = i; if (!used[i]) continue; const k = m.mid[i] + ',' + m.pos[i * 3] + ',' + m.pos[i * 3 + 1] + ',' + m.pos[i * 3 + 2]; let L = id.get(k); if (!L) id.set(k, L = []); let hit = -1; for (const q of L) if ((deg >= 180 || Math.abs(m.ao[q * 2] - m.ao[i * 2]) < 64) && m.nrm[q * 3] * m.nrm[i * 3] + m.nrm[q * 3 + 1] * m.nrm[i * 3 + 1] + m.nrm[q * 3 + 2] * m.nrm[i * 3 + 2] > C) { hit = q; break; } if (hit < 0) { L.push(i); hit = i; } re[i] = hit;
    for (let c = 0; c < 3; c++) S[hit * 5 + c] += m.nrm[i * 3 + c]; }
  const nrm = m.nrm.slice(), ao = m.ao.slice(), A = new Float64Array(n * 3), hi = new Uint8Array(n); for (let i = 0; i < n; i++) if (used[i]) { hi[re[i]] = Math.max(hi[re[i]], m.ao[i * 2]); A[re[i] * 3] += m.ao[i * 2]; A[re[i] * 3 + 1] += m.ao[i * 2 + 1]; A[re[i] * 3 + 2]++; }
  for (let i = 0; i < n; i++) if (used[i] && re[i] === i) { const l = Math.hypot(S[i * 5], S[i * 5 + 1], S[i * 5 + 2]) || 1; for (let c = 0; c < 3; c++) nrm[i * 3 + c] = S[i * 5 + c] / l; for (let c = 0; c < 2; c++) ao[i * 2 + c] = Math.round(A[i * 3 + c] / A[i * 3 + 2]); if (deg >= 180) ao[i * 2] = hi[i]; }
  const idx = []; for (let t = 0; t < m.idx.length; t += 3) { const a = re[m.idx[t]], b = re[m.idx[t + 1]], c = re[m.idx[t + 2]]; if (a !== b && b !== c && c !== a) idx.push(a, b, c); } return { ...m, nrm, ao, idx: Uint32Array.from(idx) };
}
export const soup = (m) => { const T = new Float32Array(m.idx.length * 3); for (let i = 0; i < m.idx.length; i++) { const v = m.idx[i] * 3; T[i * 3] = m.pos[v]; T[i * 3 + 1] = m.pos[v + 1]; T[i * 3 + 2] = m.pos[v + 2]; } return T; };

/** The same mesh without the vertices no triangle uses. */
export function compact(m) {
  const n = m.mid.length, re = new Int32Array(n).fill(-1); let k = 0; for (const v of m.idx) if (re[v] < 0) re[v] = k++; if (k === n) return m;
  const o = { ...m, pos: new Float64Array(k * 3), nrm: new Float32Array(k * 3), ao: new Uint8Array(k * 2), mid: new Uint32Array(k), idx: m.idx.map(v => re[v]) };
  for (let v = 0; v < n; v++) { const q = re[v]; if (q < 0) continue; for (let c = 0; c < 3; c++) { o.pos[q * 3 + c] = m.pos[v * 3 + c]; o.nrm[q * 3 + c] = m.nrm[v * 3 + c]; } o.ao[q * 2] = m.ao[v * 2]; o.ao[q * 2 + 1] = m.ao[v * 2 + 1]; o.mid[q] = m.mid[v]; } return o;
}
/** The connected pieces of a mesh (triangles that share a place) as lists of triangle offsets, largest first. */
export function pieces(m) {
  const n = m.mid.length, id = new Map(), at = new Uint32Array(n), up = []; for (let i = 0; i < n; i++) { const k = m.pos[i * 3] + ',' + m.pos[i * 3 + 1] + ',' + m.pos[i * 3 + 2]; let q = id.get(k); if (q === undefined) { q = up.length; id.set(k, q); up.push(q); } at[i] = q; }
  const top = (q) => { while (up[q] !== q) { up[q] = up[up[q]]; q = up[q]; } return q; }; for (let t = 0; t < m.idx.length; t += 3) { const a = top(at[m.idx[t]]); up[top(at[m.idx[t + 1]])] = a; up[top(at[m.idx[t + 2]])] = a; }
  const by = new Map(); for (let t = 0; t < m.idx.length; t += 3) { const a = top(at[m.idx[t]]); let l = by.get(a); if (!l) by.set(a, l = []); l.push(t); } return [...by.values()].sort((a, b) => b.length - a.length);
}
/** The diameter of a round bar with the surface and the length of a piece (T: triangle offsets of pieces(), size: its diagonal, metres): a wire, a hose, a static wick. */
export function thickness(m, T, size) { let area = 0; for (const t of T) { const [a, b, c] = [0, 1, 2].map(e => m.idx[t + e] * 3), u = [0, 1, 2].map(k => m.pos[b + k] - m.pos[a + k]), w = [0, 1, 2].map(k => m.pos[c + k] - m.pos[a + k]); area += 0.5 * Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); } return area / Math.PI / size; }
/** Diagonal of a piece's box, metres. */
export const diagonal = (m, T) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const t of T) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { const x = m.pos[m.idx[t + c] * 3 + k]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x; } return Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]); };
/** opts.crumbs, .wires and .flat of fit: the mesh without the pieces they name. */
export function sift(m0, o = {}) {
  const m = compact(m0); if (!(o.crumbs || o.flat || o.wires)) return m; const L = pieces(m), Z = L.map(T => diagonal(m, T)), keep = Z.map((z, i) => z > (o.crumbs || 0) && !(o.wires && thickness(m, L[i], z) < o.wires));
  if (o.flat) { const [most, depth] = o.flat, big = L.flatMap((T, i) => (Z[i] > most ? T.flatMap(t => [m.idx[t], m.idx[t + 1], m.idx[t + 2]]) : [])); if (big.length) { const B = soup({ pos: m.pos, idx: big }), small = L.map((T, i) => i).filter(i => keep[i] && Z[i] <= most), P = [], from = []; for (const i of small) { from.push(P.length / 3); for (const t of L[i]) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) P.push(m.pos[m.idx[t + c] * 3 + k]); } from.push(P.length / 3); const D = distances(P, B, 2 * depth); small.forEach((i, j) => { let w = 0; for (let v = from[j]; v < from[j + 1]; v++) w = Math.max(w, D[v]); if (w <= depth) keep[i] = false; }); } }
  return compact({ ...m, idx: Uint32Array.from(L.filter((_, i) => keep[i]).flatMap(T => T.flatMap(t => [m.idx[t], m.idx[t + 1], m.idx[t + 2]]))) });
}
export function fit(S, m0, o = {}) {
  const m = sift(m0, o), L = pieces(m), idx = [], moved = new Map(); let far = 0, worst = 0, err = 0;
  for (const T of L) { const one = L.length === 1 ? m : compact({ ...m, idx: Uint32Array.from(T.flatMap(t => [m.idx[t], m.idx[t + 1], m.idx[t + 2]])) }), back = L.length === 1 ? null : (() => { const re = new Map(); let k = 0; for (const t of T) for (let c = 0; c < 3; c++) { const v = m.idx[t + c]; if (!re.has(v)) re.set(v, k++); } return [...re.keys()]; })();
    const r = fitOne(S, one, o); if (o.even && r.idx.length) even(one, r, o.even, moved, back, o.gain); far += r.far || 0; worst = Math.max(worst, r.worst || 0); err = Math.max(err, r.err); for (const v of r.idx) idx.push(back ? back[v] : v); }
  if (o.even) { const pos = m.pos.slice(); for (const [v, p] of moved) for (let k = 0; k < 3; k++) pos[v * 3 + k] = p[k]; return { ...m, pos, idx: Uint32Array.from(idx), err, far, worst }; }
  return { ...m, idx: Uint32Array.from(idx), err, far, worst };
}
/** opts.even: least squares over the original's places, each weighted by its share of the surface; places on an open edge of the piece stay. */
function even(m, r, most, moved, back, gain = 0.4) {
  const n = m.pos.length / 3, id = new Map(), at = new Int32Array(n).fill(-1), X = [], who = [], place = (v) => { if (at[v] < 0) { const k = m.pos[v * 3] + ',' + m.pos[v * 3 + 1] + ',' + m.pos[v * 3 + 2]; let q = id.get(k); if (q === undefined) { id.set(k, q = who.length); who.push([]); X.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); } at[v] = q; who[q].push(v); } return at[v]; };
  const cross = (a, b, c) => { const u = [0, 1, 2].map(k => X[b * 3 + k] - X[a * 3 + k]), w = [0, 1, 2].map(k => X[c * 3 + k] - X[a * 3 + k]); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; }, share = []; for (let t = 0; t < m.idx.length; t += 3) { const q = [place(m.idx[t]), place(m.idx[t + 1]), place(m.idx[t + 2])], a = Math.hypot(...cross(...q)) / 6; for (const k of q) share[k] = (share[k] || 0) + a; }
  const F = [], N = new Float64Array(X.length), E = new Set(), Q = who.length; for (let t = 0; t < r.idx.length; t += 3) { const q = [at[r.idx[t]], at[r.idx[t + 1]], at[r.idx[t + 2]]], c = cross(...q), l = Math.hypot(...c) || 1; F.push([q, c.map(v => v / l)]); for (let e = 0; e < 3; e++) { for (let k = 0; k < 3; k++) N[q[e] * 3 + k] += c[k]; E.add(q[e] * Q + q[(e + 1) % 3]); } }
  const fixed = new Uint8Array(Q); for (const k of E) { const b = k % Q, a = (k - b) / Q; if (!E.has(b * Q + a)) fixed[a] = fixed[b] = 1; } for (let q = 0; q < Q; q++) { const l = Math.hypot(N[q * 3], N[q * 3 + 1], N[q * 3 + 2]) || 1; for (let k = 0; k < 3; k++) N[q * 3 + k] /= l; }
  const S = new Float32Array(F.flatMap(([q]) => q.flatMap(v => [X[v * 3], X[v * 3 + 1], X[v * 3 + 2]]))), tri = new Int32Array(Q).fill(-1); distances(Float32Array.from(X), S, 0.2, tri); const rows = [];
  for (let q = 0; q < Q; q++) { if (tri[q] < 0 || !share[q]) continue; const [c, f] = F[tri[q]], a = c[0] * 3, d = [0, 1, 2].map(k => X[q * 3 + k] - X[a + k]), h = d[0] * f[0] + d[1] * f[1] + d[2] * f[2], u = [0, 1, 2].map(k => X[c[1] * 3 + k] - X[a + k]), w = [0, 1, 2].map(k => X[c[2] * 3 + k] - X[a + k]), uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], uw = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], ww = w[0] * w[0] + w[1] * w[1] + w[2] * w[2], du = d[0] * u[0] + d[1] * u[1] + d[2] * u[2], dw = d[0] * w[0] + d[1] * w[1] + d[2] * w[2], D = uu * ww - uw * uw; if (D < 1e-18) continue;
    const s = (ww * du - uw * dw) / D, t = (uu * dw - uw * du) / D; if (s < -0.05 || t < -0.05 || s + t > 1.05 || Math.abs(h) > 3 * most) continue; const g = (k) => N[k * 3] * f[0] + N[k * 3 + 1] * f[1] + N[k * 3 + 2] * f[2]; rows.push([share[q], h, c, [(1 - s - t) * g(c[0]), s * g(c[1]), t * g(c[2])]]); }
  const T = new Float64Array(Q); for (let k = 0; k < 40; k++) { const A = new Float64Array(Q), B = new Float64Array(Q); for (const [w, h, c, g] of rows) { const e = h - g[0] * T[c[0]] - g[1] * T[c[1]] - g[2] * T[c[2]]; for (let i = 0; i < 3; i++) { A[c[i]] += w * g[i] * e; B[c[i]] += w * Math.abs(g[i]) * (Math.abs(g[0]) + Math.abs(g[1]) + Math.abs(g[2])); } } for (let q = 0; q < Q; q++) if (!fixed[q] && B[q] > 0) T[q] = Math.max(-most, Math.min(most, T[q] + A[q] / (B[q] * 1.05))); }
  for (let q = 0; q < Q; q++) if (T[q]) for (const v of who[q]) moved.set(back ? back[v] : v, [0, 1, 2].map(k => X[q * 3 + k] + gain * T[q] * N[q * 3 + k]));
}
const AROUND = [-1, 0, 1].flatMap(x => [-1, 0, 1].flatMap(y => [-1, 0, 1].map(z => [x, y, z]))).filter(d => d.some(v => v)).map(d => d.map(v => v / Math.hypot(...d)));
const sides = (k) => Array.from({ length: k - 1 }, (_, i) => (i + 1) / k).filter(u => u !== 0.5).flatMap(u => [[u, 1 - u, 0], [0, u, 1 - u], [1 - u, 0, u]]);   // opts.dense: more points along the sides of a triangle
function fitOne(S, m, { error, nw = 0.01, aw = 0, prune = false, reach = 0, rim = reach, rims = null, dense = 0, rounds = 12 } = {}) {
  const n = m.pos.length / 3, P = Float32Array.from(m.pos), A = new Float32Array(n * 5), flags = ['ErrorAbsolute', ...(prune ? ['Prune'] : [])]; for (let i = 0; i < n; i++) { A[i * 5] = m.nrm[i * 3]; A[i * 5 + 1] = m.nrm[i * 3 + 1]; A[i * 5 + 2] = m.nrm[i * 3 + 2]; A[i * 5 + 3] = m.ao[i * 2] / 255; A[i * 5 + 4] = m.ao[i * 2 + 1] / 255; }
  S.useExperimentalFeatures = true; const k = 1 / (S.getScale(P, 3) || 1), W = [nw * k, nw * k, nw * k, aw * k, aw * k], run = (lock) => S.simplifyWithAttributes(m.idx, P, 3, A, 5, W, lock, 0, error, flags);
  let [idx, err] = run(null); if (!reach) return { ...m, idx, err };
  if (!idx.length) {   // folded away altogether: right for a wire thinner than twice the error, wrong for a sheet
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; let area = 0; for (let t = 0; t < m.idx.length; t += 3) { const [a, c, d] = [0, 1, 2].map(e => m.idx[t + e] * 3), u = [0, 1, 2].map(k => P[c + k] - P[a + k]), w = [0, 1, 2].map(k => P[d + k] - P[a + k]); area += 0.5 * Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); for (const v of [a, c, d]) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[v + k]); b[k + 3] = Math.max(b[k + 3], P[v + k]); } }
    const wide = area / 2 / (Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) || 1); return wide < 2 * error || error < 2e-4 ? { ...m, idx, err, far: 0, worst: wide } : fitOne(S, m, { error: error / 2, nw, aw, prune, reach, rim, rims, dense, rounds }); }
  // one entry per position in use; its vertices are locked together
  const id = new Map(), pts = [], of = new Int32Array(n).fill(-1); for (const v of m.idx) { if (of[v] >= 0) continue; const key = P[v * 3] + ',' + P[v * 3 + 1] + ',' + P[v * 3 + 2]; let q = id.get(key); if (q === undefined) { q = pts.length / 3; id.set(key, q); pts.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } of[v] = q; }
  const Q = Float32Array.from(pts), held = new Uint8Array(Q.length / 3), lock = new Uint8Array(n), near = new Float32Array(held.length).fill(reach); let far = 0, worst = 0;
  const span = [0, 1, 2].map(k => { let a = 1e9, b = -1e9; for (let i = k; i < Q.length; i += 3) { if (Q[i] < a) a = Q[i]; if (Q[i] > b) b = Q[i]; } return b - a; });
  if (rim < reach && Math.hypot(...span) > 0.4) { const E = new Set(), N = held.length; for (let t = 0; t < m.idx.length; t += 3) for (let e = 0; e < 3; e++) E.add(of[m.idx[t + e]] * N + of[m.idx[t + (e + 1) % 3]]); for (const k of E) { const b = k % N, a = (k - b) / N; if (!E.has(b * N + a)) near[a] = near[b] = rim; }
    if (rims) for (let q = 0; q < N; q++) if (near[q] < reach && !rims.has(pts[q * 3] + ',' + pts[q * 3 + 1] + ',' + pts[q * 3 + 2])) near[q] = reach; }
  // (a place shut in by the result on all sides cannot show in any outline: the floor of a louvre, a cove that closed)
  let B = null; const shut = (q) => { B = B || GLB.bvhBuild(soup({ pos: P, idx })); return AROUND.every(d => GLB.bvhAny(B, Q[q * 3], Q[q * 3 + 1], Q[q * 3 + 2], ...d, 1e-5, 60)); };
  // long edges of the original between their ends: the corner of a slot may slide along one of its sides and stay close to it, while the other side is gone (L0: not worth its time)
  const mid = [], ends = []; if (reach > 0.0015) { const N = held.length, seen = new Set(); for (let t = 0; t < m.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = of[m.idx[t + e]], b = of[m.idx[t + (e + 1) % 3]]; if (seen.has(b * N + a)) continue; seen.add(a * N + b); const l = Math.hypot(Q[a * 3] - Q[b * 3], Q[a * 3 + 1] - Q[b * 3 + 1], Q[a * 3 + 2] - Q[b * 3 + 2]), n = Math.min(40, Math.floor(l / (1.5 * reach))); for (let i = 1; i <= n; i++) { const u = i / (n + 1); mid.push(Q[a * 3] * (1 - u) + Q[b * 3] * u, Q[a * 3 + 1] * (1 - u) + Q[b * 3 + 1] * u, Q[a * 3 + 2] * (1 - u) + Q[b * 3 + 2] * u); ends.push(a, b); } } }
  const M = Float32Array.from(mid), edges = (T) => { if (!mid.length) return 0; const D = distances(M, T); let n = 0; for (let i = 0; i < D.length; i++) if (D[i] > reach) { worst = Math.max(worst, D[i]); for (const q of [ends[i * 2], ends[i * 2 + 1]]) if (!held[q]) { held[q] = 1; n++; } } return n; };
  // and back: a corner of the result may not span a hollow of the original (the fillet between a fin and the body) by more than the reach
  const SIDES = dense ? sides(dense) : []; let from = null, corners = null; const spans = () => { const X = [], big = 4 * reach * reach; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], l = (p, q) => (P[p] - P[q]) ** 2 + (P[p + 1] - P[q + 1]) ** 2 + (P[p + 2] - P[q + 2]) ** 2; if (Math.max(l(a, b), l(b, c), l(c, a)) < big) continue; for (const [u, v, w] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], ...SIDES]) for (let k = 0; k < 3; k++) X.push(P[a + k] * u + P[b + k] * v + P[c + k] * w); }
    if (!X.length) return 0; if (!from) { corners = m.idx; from = soup({ pos: P, idx: corners }); from.tree = GLB.bvhBuild(from); } const tri = new Int32Array(X.length / 3).fill(-1), D = distances(Float32Array.from(X), from, 0.2, tri, from.tree); let n = 0; for (let i = 0; i < D.length; i++) if (D[i] > reach && tri[i] >= 0) { for (let k = 0; k < 3; k++) { const q = of[corners[tri[i] * 3 + k]]; if (!held[q]) { held[q] = 1; n++; } } worst = Math.max(worst, D[i]); } return n; };
  for (let r = 0; r <= rounds; r++) { B = null; const T = soup({ pos: P, idx }), D = distances(Q, T); let fresh = 0; far = 0; worst = 0; for (let q = 0; q < held.length; q++) { if (D[q] <= near[q]) { worst = Math.max(worst, D[q]); continue; } if (shut(q)) continue; worst = Math.max(worst, D[q]); far++; if (!held[q]) fresh++; held[q] = 1; } { const k = spans() + edges(T); far += k; fresh += k; }
    if (!fresh || r === rounds) break; for (let v = 0; v < n; v++) if (of[v] >= 0 && held[of[v]]) lock[v] = 1; [idx, err] = run(lock); }
  return { ...m, idx, err, far, worst };
}
