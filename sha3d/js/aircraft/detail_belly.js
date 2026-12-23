// The belly fairing of the 777-300ER from close by: its front, whose edge on the body is a chain of corners in the model, as a smooth surface that runs out on the body, and the two air
// inlets below the wing root. Joined by js/aircraft/detail_77w.js; places from the model that is being detailed and from the sources named below, else [inf].
import { V, outside } from './detail_kit.js'; import { MAT } from './detail_mats.js';
const DEG = Math.PI / 180, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** the front of the fairing: stations between which the new surface lies, from x1 back to x2 it takes over the model's own shape; step and width of the smoothing along the body (m) and round it (deg) */
const BOW = { x0: -24.5, x1: -26.5, x2: -27.4, dx: 0.0725, da: 2, sx: 0.26, sa: 4.2, soft: 0.02, sink: 0.014, body: 3.10 };
/**
 * T: triangles of the fairing of one side (z > 0 after mirroring): { p: corners, n, u: normals and texture places, t: number }. The surface is a height over the body, r(x, a) with a the angle from the
 * crown; it is read off the triangles, smoothed, and led into the body without an edge. hole: an outline seen from below that stays open (the inlet); keel: heights along the keel, the same for
 * both sides -> { tris: corners of the new triangles, keel }
 */
export function bow(M, K, T, hole, keel = null) {
  const { col, extra } = M, B = BOW, nx = Math.round((B.x0 - B.x2 + 1) / B.dx), na = Math.round(92 / B.da), X = (i) => B.x0 - i * B.dx, A = (j) => (88 + j * B.da) * DEG, H = Array.from({ length: nx + 1 }, () => new Array(na + 1).fill(null));
  for (let i = 0; i <= nx; i++) { const x = X(i), S = []; for (const q of T) { const c = []; for (let k = 0; k < 3; k++) { const a = q.p[k], b = q.p[(k + 1) % 3]; if ((a[0] - x) * (b[0] - x) < 0) { const u = (x - a[0]) / (b[0] - a[0]); c.push([a[1] + u * (b[1] - a[1]), a[2] + u * (b[2] - a[2])]); } } if (c.length === 2) S.push(c); }
    for (let j = 0; j <= na; j++) { const e = [Math.cos(A(j)), Math.sin(A(j))]; for (const [p, q] of S) { const d = [q[0] - p[0], q[1] - p[1]], D = e[0] * -d[1] + d[0] * e[1]; if (Math.abs(D) < 1e-9) continue; const r = (p[0] * -d[1] + d[0] * p[1]) / D, s = (e[0] * p[1] - e[1] * p[0]) / D; if (s >= -1e-4 && s <= 1.0001 && r > 2) H[i][j] = Math.max(H[i][j] ?? 0, r); } if (H[i][j] !== null) H[i][j] -= B.body; }
    const r = H[i]; if (r[na - 1] !== null) r[na] = r[na - 1]; const ok = r.map((h, j) => (h === null ? -1 : j)).filter(j => j >= 0); for (let k = 1; k < ok.length; k++) for (let j = ok[k - 1] + 1; j < ok[k]; j++) r[j] = r[ok[k - 1]] + (r[ok[k]] - r[ok[k - 1]]) * (j - ok[k - 1]) / (ok[k] - ok[k - 1]); }   // (a gap in the ring: the hole of the model's inlet)
  // ahead of the model's edge the surface goes on into the body as steeply as it came out of it
  for (let j = 0; j <= na; j++) { let f = 0; while (f <= nx && H[f][j] === null) f++; const h = f <= nx ? H[f][j] : -0.12, g = f + 4 <= nx && H[f + 4][j] !== null ? Math.max(0.25, (H[f + 4][j] - h) / 4 / B.dx) : 0.25; for (let i = 0; i < Math.min(f, nx + 1); i++) H[i][j] = Math.max(-0.6, h - g * (f - i) * B.dx); for (let i = f; i <= nx; i++) H[i][j] ??= H[i - 1][j]; }
  const G = (n, s) => Array.from({ length: 2 * n + 1 }, (_, k) => Math.exp(-((k - n) ** 2) / (2 * s * s))), gx = G(8, B.sx / B.dx), ga = G(5, B.sa / B.da), at = (a, n) => (a < 0 ? 0 : a > n ? 2 * n - a : a);
  const P = H.map((r, i) => r.map((_, j) => { let s = 0, w = 0; gx.forEach((g, k) => { const q = Math.min(nx, Math.max(0, i + k - 8)); s += H[q][j] * g; w += g; }); return s / w; })), Q = P.map(r => r.map((_, j) => { let s = 0, w = 0; ga.forEach((g, k) => { s += r[at(j + k - 5, na)] * g; w += g; }); return s / w; })), end = Math.round((B.x0 - B.x2) / B.dx);
  const R = Array.from({ length: end + 1 }, (_, i) => Q[i].map((h, j) => { const k = B.soft, v = h > k ? h : h < -k ? 0 : (h + k) ** 2 / (4 * k), u = ss(B.x1, B.x2, X(i)); return B.body + (v - B.sink) * (1 - u) + H[i][j] * u; })), own = R.map(r => r[na]); if (keel) R.forEach((r, i) => { for (let q = 0; q < 8; q++) r[na - q] += (keel[i] - own[i]) * (1 - ss(0, 8, q)); }); 
  // the rows follow the edge at which it leaves the body, so that this edge is a smooth line whatever the corners of the body do
  const edge = R[0].map((_, j) => { let i = 1; while (i <= end && R[i][j] <= B.body) i++; if (i > end) return B.x2 + 0.01; const a = R[i - 1][j], b = R[i][j]; return X(i - 1) - B.dx * Math.min(1, Math.max(0, (B.body - a) / Math.max(1e-6, b - a))); }), xe = edge.map((_, j) => { let q = 0, w = 0; for (let k = -4; k <= 4; k++) { const g = Math.exp(-k * k / 6); q += edge[at(j + k, na)] * g; w += g; } return Math.max(q / w, B.x2 + 0.01); }), m = 34;
  const xAt = (i, j) => (i === 0 ? xe[j] + 0.02 : xe[j] + (B.x2 - xe[j]) * Math.pow((i - 1) / (m - 1), 1.25)), rAt = (i, j) => { if (i === 0) return B.body - 0.02; const q = Math.min(end - 1e-6, Math.max(0, (B.x0 - xAt(i, j)) / B.dx)), k = Math.floor(q), v = R[k][j] + (R[k + 1][j] - R[k][j]) * (q - k); return Math.max(B.body + 0.003 * ss(m, m - 4, i), v); }, pt = (i, j) => { const h = rAt(i, j); return [xAt(i, j), h * Math.cos(A(j)), h * Math.sin(A(j))]; };
  // paint of the triangle of the model behind a place, as numbers that go on evenly over its edges
  T.front = -1e9; for (const q of T) { q.x = [Math.min(q.p[0][0], q.p[1][0], q.p[2][0]) - 0.02, Math.max(q.p[0][0], q.p[1][0], q.p[2][0]) + 0.02]; T.front = Math.max(T.front, q.x[1]); }
  const under = (p, all = p[0] > T.front) => { let b = null, d = 1e9; for (const q of T) { if (!all && (p[0] < q.x[0] || p[0] > q.x[1])) continue; const n = q.f, D = V.dot(n, n); if (D < 1e-9) continue; const e = V.sub(p, q.p[0]), v = V.dot(V.cross(V.sub(q.p[1], q.p[0]), e), n) / D, w = V.dot(V.cross(e, V.sub(q.p[2], q.p[0])), n) / D, o = Math.max(0, -v, -w, v + w - 1), h = Math.abs(V.dot(e, n)) / Math.sqrt(D), s = o * 2 + h; if (s < d) { d = s; b = q; } } return b || under(p, true); };
  const put = (q, p) => { const e = V.sub(p, q.p[0]), D = V.dot(q.f, q.f), v = V.dot(V.cross(e, V.sub(q.p[2], q.p[0])), q.f) / D, w = V.dot(V.cross(V.sub(q.p[1], q.p[0]), e), q.f) / D; return [1 - v - w, v, w]; };
  const N = Array.from({ length: m + 1 }, (_, i) => R[0].map((_, j) => { const a = V.sub(pt(Math.min(m, i + 1), j), pt(Math.max(1, i - 1), j)), b = j === 0 ? V.sub(pt(i, 1), pt(i, 0)) : j === na ? [0, 0, -1] : V.sub(pt(i, j + 1), pt(i, j - 1)); let n = V.unit(V.cross(a, b)); const c = [0, Math.cos(A(j)), Math.sin(A(j))]; if (V.dot(n, c) < 0) n = V.mul(n, -1); if (j === na) n = V.unit([n[0], n[1], 0]); return n; })), tris = [];
  const one = (L) => { const m = V.mul(V.add(V.add(L[0].p, L[1].p), L[2].p), 1 / 3), q = under(m), c = q.i, P = L.map(({ p, n }) => { const k = put(q, p).map(v => Math.min(1.6, Math.max(-0.6, v))), s = k[0] + k[1] + k[2]; return [...p, ...n, ...[0, 1].map(j => (q.u[0][j] * k[0] + q.u[1][j] * k[1] + q.u[2][j] * k[2]) / s)]; }); tris.push(P.map(v => v.slice(0, 3)));
    const o = hole ? outside((P[1][0] - P[0][0]) * (P[2][2] - P[0][2]) - (P[2][0] - P[0][0]) * (P[1][2] - P[0][2]) > 0 ? P : [P[0], P[2], P[1]], hole, 1) : null, turn = (F) => { const f = V.cross(V.sub(F[1], F[0]), V.sub(F[2], F[0])); return V.dot(f, F[0].slice(3, 6)) < 0 ? [...F].reverse() : F; }, back = (F) => (K.mir > 0 ? F : [...F].reverse());
    for (const F of o ? o.out : [P]) K.raw(M.tex[q.t], back(turn(F)).map(v => ({ p: [v[0], v[1], v[2] * K.mir], n: ((n) => [n[0], n[1], n[2] * K.mir])(V.unit(v.slice(3, 6))), u: v.slice(6, 8), c: [...col.subarray(c * 4, c * 4 + 4)], e: [...extra.subarray(c * 4, c * 4 + 4)] }))); };
  const v = (i, j) => ({ p: pt(i, j), n: N[i][j] }); for (let i = 0; i < m; i++) for (let j = 0; j < na; j++) { one([v(i, j), v(i + 1, j), v(i, j + 1)]); one([v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)]); }
  for (let j = 0; j < na; j++) { const a = v(m, j), b = v(m, j + 1), w = (q) => ({ p: [q.p[0] - 0.03, q.p[1] * 0.999, q.p[2] * 0.999], n: q.n }); one([a, w(a), b]); one([w(a), w(b), b]); }   // (a tongue under the model's own triangles)
  return { tris, keel: R.map(r => r[na]) };
}
/** what of a triangle (corners [x, ...]) lies behind station x, as a polygon */
export function behind(C, x) { const o = []; for (let k = 0; k < 3; k++) { const a = C[k], b = C[(k + 1) % 3]; if (a[0] <= x) o.push(a); if ((a[0] - x) * (b[0] - x) < 0) { const u = (x - a[0]) / (b[0] - a[0]); o.push(a.map((v, i) => v + (b[i] - v) * u)); } } return o.length > 2 ? o : null; }
export const BOW_END = BOW.x2;

/**
 * The two air inlets of the air conditioning at the lower front corners of the belly fairing: flush recesses, 2.05 m long and 0.4 m wide, in the colour of the skin. The floor sinks aft; the wall towards
 * the keel looks up and is bright, the other one lies in shade; only the last 0.4 m are a dark mouth under a rounded lip. Form: sfo3d wf/engines@9097c670 (photographs of N577NA from the side, +- 0.1 m);
 * place between the one measured there (26.4 to 28.4 m) and the one measured on the airline's own aircraft (tools/liveries/skins/CES_b77w.py: 25.7 to 27.5 m). RAM: outline from below [x, z], starboard
 */
export const RAM = { up: [[-25.94, 2.70], [-26.2, 2.775], [-26.5, 2.835], [-26.8, 2.88], [-27.2, 2.915], [-28.0, 2.955]], low: [[-25.94, 2.45], [-28.0, 2.67]], deep: [[0, 0], [0.2, 0.022], [0.45, 0.085], [0.7, 0.175], [0.85, 0.225], [1, 0.25]] };
const tabAt = (T, u) => { let i = 0; while (i < T.length - 2 && u > T[i + 1][0]) i++; const a = T[i], b = T[i + 1]; return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]); };
/** the outline counter-clockwise for cutOut (js/aircraft/detail_77w.js); side: 1 starboard, -1 port */
export const ramOutline = (side) => { const L = [...RAM.low, ...[...RAM.up].reverse()].map(([x, z]) => [x, z * side]), A = L.reduce((s, p, i) => { const q = L[(i + 1) % L.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0); return A < 0 ? L.reverse() : L; };
/** skin(x, z): height of the skin there, starboard as port (K.mir) */
export function ramInlet(K, skin) {
  const x0 = RAM.up[0][0], x1 = RAM.low[1][0], neg = (T) => T.map(([x, z]) => [-x, z]), U = neg(RAM.up), L = neg(RAM.low), n = 40, N = [0, Math.SQRT1_2, -Math.SQRT1_2], X = Array.from({ length: n + 1 }, (_, i) => x0 + (x1 - x0) * i / n);
  const edge = (x, v) => { const a = tabAt(U, -x), b = tabAt(L, -x), z = a + (b - a) * v, y = skin(x, a) * (1 - v) + skin(x, b) * v, k = Math.max(0, 1 - Math.min(x0 - x, x - x1) / 0.06); return [x, y + (k ? (skin(x, z) - y) * k : 0) - 0.0015, z]; }, at = (x, v, d) => V.add(edge(x, v), N, d * tabAt(RAM.deep, (x0 - x) / (x0 - x1))), dark = (x, k) => { const u = (x0 - x) / (x0 - x1), q = Math.min(1, Math.max(0, (u - 0.45) / 0.42)); return Math.max(0.02, (1 - q * q * (3 - 2 * q)) * k); };
  K.use(MAT.white, 7); const o = (k) => ({ crease: 40, shade: (p) => dark(p[0], k) });
  K.grid(X.map(x => [0.03, 0.25, 0.5, 0.75, 0.97].map(v => at(x, v, 1))), o(0.92));                        // floor
  K.grid(X.map(x => [1, 0.55, 0].map(d => at(x, 0.03 * d, d))), o(0.62)); K.grid(X.map(x => [0, 0.55, 1].map(d => at(x, 1 - 0.03 * d, d))), o(1));   // the wall away from the keel, the one beside it
  // the mouth: its end is black, its lip a round edge of bare metal
  K.use(MAT.black, 7); K.grid([0, 1].map(d => [0, 0.25, 0.5, 0.75, 1].map(v => at(x1 + 0.002, v, d)))); K.use(MAT.alu, 7); K.grid([[-0.022, -0.002], [-0.004, -0.007], [0.010, -0.004], [0.017, 0.006], [0.012, 0.020]].map(([dx, d]) => [0, 0.25, 0.5, 0.75, 1].map(v => V.add(V.add(edge(x1, v), [1, 0, 0], dx), N, d))), { crease: 80 });
}
