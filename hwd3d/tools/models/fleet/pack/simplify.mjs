// Simplification with a guaranteed reach (package B; docs/phase3_fleet_design.md 4.1).
//
//   fit(S, m, opts)     glbpack.mjs simplify (meshoptimizer, same options), then every vertex of the original is measured against the result: one that lies farther than opts.reach
//                       metres from it is locked and the simplifier runs again (at most opts.rounds times).  The simplifier's own error is a distance to planes: at a thin tip or edge
//                       it is small while the outline has already moved in by several times as much -> { ...mesh, far: vertices still beyond the reach, worst: metres }
//                       Vertices no triangle uses are left out first: the simplifier files every vertex of the array under its place, and one that shares a place with a used one makes
//                       that place a corner it never moves (one gear door: 7,650 triangles at 1.5 mm with them, 110 without)
//                       Every connected piece is simplified on its own: the simplifier works in single precision on the piece scaled to one, and a quarter of a millimetre in a whole
//                       airframe drowns in the rounding (a wing of the smoke test: 17,900 triangles with the airframe, 8,100 alone).  opts.crumbs: pieces no larger than this (diagonal, metres) are dropped;
//                       opts.flat [size, depth]: also pieces up to `size` that nowhere stand off the larger ones by more than `depth` (louvres, screws, hinges on a skin)
//   join(m, deg)        vertices of a merged mesh with the same place, the same material and normals within `deg` of each other become one (mean normal and light).  Pieces cut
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
export function distances(P, T, cap = 0.2) {
  const { lo, hi, idx, left, start, cnt } = GLB.bvhBuild(T), n = P.length / 3, out = new Float32Array(n), st = new Int32Array(256), box = (b, x, y, z) => { const i = b * 3, a = Math.max(lo[i] - x, 0, x - hi[i]), c = Math.max(lo[i + 1] - y, 0, y - hi[i + 1]), e = Math.max(lo[i + 2] - z, 0, z - hi[i + 2]); return a * a + c * c + e * e; };
  for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let best = cap * cap, sp = 0; st[sp++] = 0;
    while (sp) { const b = st[--sp]; if (box(b, x, y, z) >= best) continue; if (left[b] < 0) { for (let j = start[b], e = j + cnt[b]; j < e; j++) { const q = d2(x, y, z, T, idx[j] * 9); if (q < best) best = q; } } else { const l = left[b], r = start[b]; if (box(l, x, y, z) < box(r, x, y, z)) { st[sp++] = r; st[sp++] = l; } else { st[sp++] = l; st[sp++] = r; } } }
    out[i] = Math.sqrt(best); }
  return out;
}
export function join(m, deg = 12) {
  const n = m.mid.length, id = new Map(), re = new Uint32Array(n), C = Math.cos(deg * Math.PI / 180), S = new Float64Array(n * 5), used = new Uint8Array(n); for (const v of m.idx) used[v] = 1;
  for (let i = 0; i < n; i++) { re[i] = i; if (!used[i]) continue; const k = m.mid[i] + ',' + m.pos[i * 3] + ',' + m.pos[i * 3 + 1] + ',' + m.pos[i * 3 + 2]; let L = id.get(k); if (!L) id.set(k, L = []); let hit = -1; for (const q of L) if (m.nrm[q * 3] * m.nrm[i * 3] + m.nrm[q * 3 + 1] * m.nrm[i * 3 + 1] + m.nrm[q * 3 + 2] * m.nrm[i * 3 + 2] > C) { hit = q; break; } if (hit < 0) { L.push(i); hit = i; } re[i] = hit;
    for (let c = 0; c < 3; c++) S[hit * 5 + c] += m.nrm[i * 3 + c]; }
  const nrm = m.nrm.slice(), ao = m.ao.slice(), A = new Float64Array(n * 3); for (let i = 0; i < n; i++) if (used[i]) { A[re[i] * 3] += m.ao[i * 2]; A[re[i] * 3 + 1] += m.ao[i * 2 + 1]; A[re[i] * 3 + 2]++; }
  for (let i = 0; i < n; i++) if (used[i] && re[i] === i) { const l = Math.hypot(S[i * 5], S[i * 5 + 1], S[i * 5 + 2]) || 1; for (let c = 0; c < 3; c++) nrm[i * 3 + c] = S[i * 5 + c] / l; for (let c = 0; c < 2; c++) ao[i * 2 + c] = Math.round(A[i * 3 + c] / A[i * 3 + 2]); }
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
export function fit(S, m0, o = {}) {
  const m = compact(m0); let L = pieces(m), far = 0, worst = 0, err = 0; const idx = [];
  if (o.crumbs || o.flat) {
    const size = (T) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const t of T) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { const x = m.pos[m.idx[t + c] * 3 + k]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x; } return Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]); }, Z = L.map(size); let keep = Z.map(z => z > (o.crumbs || 0));
    if (o.flat) { const [most, depth] = o.flat, big = L.flatMap((T, i) => (Z[i] > most ? T.flatMap(t => [m.idx[t], m.idx[t + 1], m.idx[t + 2]]) : [])); if (big.length) { const B = soup({ pos: m.pos, idx: big }), small = L.map((T, i) => i).filter(i => keep[i] && Z[i] <= most), P = [], from = []; for (const i of small) { from.push(P.length / 3); for (const t of L[i]) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) P.push(m.pos[m.idx[t + c] * 3 + k]); } from.push(P.length / 3); const D = distances(P, B, 2 * depth); small.forEach((i, j) => { let w = 0; for (let v = from[j]; v < from[j + 1]; v++) w = Math.max(w, D[v]); if (w <= depth) keep[i] = false; }); } }
    L = L.filter((_, i) => keep[i]); }
  for (const T of L) { const one = L.length === 1 ? m : compact({ ...m, idx: Uint32Array.from(T.flatMap(t => [m.idx[t], m.idx[t + 1], m.idx[t + 2]])) }), back = L.length === 1 ? null : (() => { const re = new Map(); let k = 0; for (const t of T) for (let c = 0; c < 3; c++) { const v = m.idx[t + c]; if (!re.has(v)) re.set(v, k++); } return [...re.keys()]; })();
    const r = fitOne(S, one, o); far += r.far || 0; worst = Math.max(worst, r.worst || 0); err = Math.max(err, r.err); for (const v of r.idx) idx.push(back ? back[v] : v); }
  return { ...m, idx: Uint32Array.from(idx), err, far, worst };
}
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function fitOne(S, m, { error, nw = 0.01, aw = 0, prune = false, reach = 0, rounds = 4 } = {}) {
  const n = m.pos.length / 3, P = Float32Array.from(m.pos), A = new Float32Array(n * 5), flags = ['ErrorAbsolute', ...(prune ? ['Prune'] : [])]; for (let i = 0; i < n; i++) { A[i * 5] = m.nrm[i * 3]; A[i * 5 + 1] = m.nrm[i * 3 + 1]; A[i * 5 + 2] = m.nrm[i * 3 + 2]; A[i * 5 + 3] = m.ao[i * 2] / 255; A[i * 5 + 4] = m.ao[i * 2 + 1] / 255; }
  S.useExperimentalFeatures = true; const k = 1 / (S.getScale(P, 3) || 1), W = [nw * k, nw * k, nw * k, aw * k, aw * k], run = (lock) => S.simplifyWithAttributes(m.idx, P, 3, A, 5, W, lock, 0, error, flags);
  let [idx, err] = run(null); if (!reach || !idx.length) return { ...m, idx, err };
  // one entry per position in use; its vertices are locked together
  const id = new Map(), pts = [], of = new Int32Array(n).fill(-1); for (const v of m.idx) { if (of[v] >= 0) continue; const key = P[v * 3] + ',' + P[v * 3 + 1] + ',' + P[v * 3 + 2]; let q = id.get(key); if (q === undefined) { q = pts.length / 3; id.set(key, q); pts.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } of[v] = q; }
  const Q = Float32Array.from(pts), held = new Uint8Array(Q.length / 3), lock = new Uint8Array(n); let far = 0, worst = 0;
  // (a place shut in by the result on all sides cannot show in any outline: the floor of a louvre, a cove that closed)
  let B = null; const shut = (q) => { B = B || GLB.bvhBuild(soup({ pos: P, idx })); return SIX.every(d => GLB.bvhAny(B, Q[q * 3], Q[q * 3 + 1], Q[q * 3 + 2], ...d, 1e-5, 60)); };
  for (let r = 0; r <= rounds; r++) { B = null; const D = distances(Q, soup({ pos: P, idx })); far = 0; worst = 0; for (let q = 0; q < held.length; q++) { if (D[q] <= reach) { worst = Math.max(worst, D[q]); continue; } if (shut(q)) continue; worst = Math.max(worst, D[q]); far++; held[q] = 1; }
    if (!far || r === rounds) break; for (let v = 0; v < n; v++) if (of[v] >= 0 && held[of[v]]) lock[v] = 1; [idx, err] = run(lock); }
  return { ...m, idx, err, far, worst };
}
