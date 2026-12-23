// Small things on the skin of the 777-300ER: aerials, drain masts, static dischargers, lamps, the outlet of the auxiliary power unit. Places read off a photograph of the
// type seen exactly from the side (Commons 193049365), to about 0.3 m; sizes estimated [inf].
import { V } from './detail_kit.js'; import { MAT } from './detail_mats.js'; import { edgeOf } from './detail_wing.js'; import { ENG_77W, TAIL_77W, stripW, stripLe } from './stretch.js';
const flat = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** a blade aerial: swept, a lens in section, thicker at its foot; s: +1 on the crown, -1 on the belly */
function blade(K, x, y, h, c, s = 1, sweep = 0.45, th = 0.035, m = MAT.white) {
  K.use(m, 7); K.grid(flat(5).map(u => { const l = c * (1 - 0.45 * u), t = th * (1 - 0.6 * u), x0 = x - sweep * h * u, yy = y + s * (h * u - 0.03); return flat(11).map(i => { const a = i * 2 * Math.PI * 12 / 11 * 11 / 12, q = Math.cos(a), w = Math.sin(a); return [x0 - l * 0.5 + q * l * 0.5, yy, w * t * 0.5 * (q > 0 ? 1 : 1 - 0.55 * q * q)]; }); }), { closeV: true, cap1: true, crease: 55 });
}
/** a low fairing over an aerial: length l, width w, height h */
function hump(K, x, y, l, w, h, s = 1, m = MAT.white) { K.use(m, 7); const R = flat(9).map(u => { const a = -1 + 2 * u, k = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(a), 3))) + 0.001; return flat(10).map(v => { const b = v * Math.PI; return [x - a * l / 2, y + s * (h * Math.pow(Math.sin(b), 0.8) * k - 0.02), Math.cos(b) * w / 2 * Math.pow(k, 0.7)]; }); }); K.grid(R, { crease: 60 }); }
/** top(x), bottom(x): the skin on the centre line */
export function aerials(K, top, bot) {
  K.mir = 1; const T = (x, d = 0) => top(x) + d, B = (x, d = 0) => bot(x) + d;
  blade(K, -22.9, T(-22.9), 0.40, 0.42); blade(K, -54.1, T(-54.1), 0.40, 0.42); blade(K, -56.2, T(-56.2), 0.30, 0.34); hump(K, -18.2, T(-18.2), 2.1, 0.85, 0.16); hump(K, -49, T(-49), 1.0, 0.36, 0.07); for (const x of [-10.15, -33.9, -35.1]) hump(K, x, T(x), 0.32, 0.2, 0.045);
  blade(K, -9.4, B(-9.4), 0.26, 0.28, -1, 0.35); blade(K, -21, B(-21), 0.34, 0.36, -1, 0.35); blade(K, -51.2, B(-51.2), 0.40, 0.40, -1, 0.35); hump(K, -17.8, B(-17.8), 0.7, 0.3, 0.05, -1); hump(K, -24, B(-24), 0.45, 0.28, 0.05, -1); hump(K, -47, B(-47), 0.6, 0.3, 0.05, -1);
  for (const x of [-20.0, -55.1]) { K.use(MAT.steel, 7); K.tube([[x, B(x, 0.03), 0.12], [x - 0.05, B(x, -0.12), 0.12], [x - 0.14, B(x, -0.23), 0.12], [x - 0.22, B(x, -0.26), 0.12]], [0.045, 0.036, 0.026, 0.024], 10, { round: 3, flat: 0.6 }); }   // drain masts
  // beacon lamps: a red lens on a low ring
  for (const [x, y, s] of [[-31, T(-31), 1], [-31.5, B(-31.5), -1]]) { K.use(MAT.dull, 7); K.lathe([x, y - 0.03 * s, 0], [0, s, 0], [[0, 0.12], [0.045, 0.115], [0.05, 0.09]], 20); K.use(MAT.redGlass, 7); K.lathe([x, y + 0.015 * s, 0], [0, s, 0], [[0, 0.088], [0.05, 0.084], [0.085, 0.066], [0.11, 0.036], [0.118, 0]], 18); }
  return { beaconTop: [-31, T(-31) + 0.08, 0], beaconBot: [-31.5, B(-31.5) - 0.08, 0] };
}
/** a static discharger: a thin rod on a foot, trailing aft; p on the trailing edge, z may be negative */
export function wick(K, p, l = 0.21, code = 7) { K.mir = 1; K.use(MAT.dark, code); K.cyl(V.add(p, [0.03, 0, 0]), V.add(p, [-l * 0.35, 0, 0]), 0.010, 0.007, 5); K.cyl(V.add(p, [-l * 0.35, 0, 0]), V.add(p, [-l, 0, 0]), 0.0055, 0.003, 5, { cap: false }); }
/** landing lamps in the root of the wing, side z > 0 (K.mir): a window in the leading edge with two lamps behind it */
export function rootLamps(K, W) {
  const Z = [3.42, 3.94], ch = 0.30, sec = (z, e) => { const x0 = W.le(z), G = edgeOf(W, z), o = []; for (const u of flat(10)) { const d = ch * (1 - Math.sin(u * Math.PI / 2)); o.push([x0 - d + e, G.up(Math.max(d, 0.004)) + e, z]); } for (const u of flat(8).slice(1)) { const d = ch * 0.8 * (1 - Math.cos(u * Math.PI / 2)); o.push([x0 - d + e, G.lo(Math.max(d, 0.004)) - e, z]); } return o; };
  const zs = [Z[0], 3.45, 3.6, 3.75, 3.9, Z[1]]; K.use(MAT.glass, 7); K.grid(zs.map(z => sec(z, 0.024)), { crease: 60 }); const at = []; for (const z of [3.54, 3.82]) { const x = W.le(z), y = (W.up(x - 0.02, z) + W.lo(x - 0.02, z)) / 2, d = V.unit([1, -0.06, (W.le(z - 0.2) - W.le(z + 0.2)) / 0.4]), c = V.add([x, y, z], d, 0.022); K.use(MAT.chrome, 7); K.lathe(c, d, [[-0.05, 0.106], [0.002, 0.106], [0.004, 0.094], [0.0, 0.092]], 22); K.use(MAT.lamp, 7); K.lathe(c, d, [[0.0, 0.092], [0.008, 0.05], [0.012, 0]], 22); at.push(c); }
  return V.add(V.mix(at[0], at[1], 0.5), [0.05, 0, 0]);
}
/** coloured lens of the position light on the leading edge of the raked tip */
export function tipLamp(K, side, W) {
  const zs = [30.9, 31.15, 31.4], S = zs.map(z => { const x = W.le(z); return [[x - 0.10, W.up(x - 0.10, z)], [x - 0.04, W.up(x - 0.04, z)], [x + 0.003, (W.up(x - 0.01, z) + W.lo(x - 0.01, z)) / 2], [x - 0.04, W.lo(x - 0.04, z)], [x - 0.10, W.lo(x - 0.10, z)]].map(([a, b], i) => [a, b === null ? NaN : b + (i < 2 ? 0.005 : i > 2 ? -0.005 : 0), z]); }); if (S.flat().some(p => !isFinite(p[1]))) return; K.use(side ? MAT.green : MAT.redGlass, 7); K.grid(S, { crease: 60 });
}
/** outlet of the auxiliary power unit on the port side of the tail end: a hole in the skin (APU: middle, radius) with a short pipe behind it */
export const APU = { x: -72.24, y: 1.32, r: 0.235 };
export function apu(K, z) { K.mir = 1; const c = [APU.x, APU.y, z], d = V.unit([-0.12, 0.0, -1]), r = APU.r; K.use(MAT.hot, 7); K.lathe(c, d, [[-0.03, r * 1.05], [0.02, r * 1.05], [0.03, r * 1.0], [0.02, r * 0.95]], 28); K.use(MAT.burnt, 7); K.lathe(c, d, [[0.02, r * 0.95], [-0.10, r * 0.93], [-0.22, r * 0.9]], 28, { shade: (p) => (p[2] > z + 0.06 ? 0.3 : 0.75) }); K.use(MAT.black, 7); K.lathe(c, d, [[-0.22, r * 0.9], [-0.22, 0]], 28); }
/**
 * The leading edge of the fin: the model's is a flat strip 0.4 m wide that meets the crown in a sharp corner. A round nose is laid on it, and at its foot it runs out on the crown in the small
 * fillet of the type, 1 m long and 0.4 m high (TAIL_77W.fillet: the mean of five photographs). Its paint is that of the fin right behind it: texture place, colour and code of the triangle found there,
 * so every livery fits. Nothing is made for a file whose fin has its true outline already.
 */
export function finNose(M, K) {
  if (M.find.right) return; const { idx, pos, nrm, uv, col, extra } = M, E = ENG_77W.k, le = (y) => -E * stripLe(y / E), wd = (y) => E * stripW(y / E), S = [[], []], C72 = Math.cos(1.257), S72 = Math.sin(1.257);
  for (let t = 0; t < idx.length / 3; t++) { const I = [0, 1, 2].map(c => idx[t * 3 + c]), p = I.map(i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]); if (M.tex[t] !== 0 || !p.every(q => q[0] < -61 && q[1] > 3 && Math.abs(q[2]) < 0.6 && q[0] > le(q[1]) - 9) || Math.abs(nrm[I[0] * 3 + 2]) < 0.6) continue; S[p[0][2] + p[1][2] + p[2][2] > 0 ? 1 : 0].push({ I, p, t }); }
  const paint = (sg, y) => { const x = le(y) - 0.05; let b = null, d = 1e9; for (const q of S[sg]) { const [a, e, c] = q.p, D = (e[1] - c[1]) * (a[0] - c[0]) + (c[0] - e[0]) * (a[1] - c[1]); if (Math.abs(D) < 1e-9) continue; let u = ((e[1] - c[1]) * (x - c[0]) + (c[0] - e[0]) * (y - c[1])) / D, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / D, w = 1 - u - v; const o = Math.max(0, -u, -v, -w); if (o < d) { d = o; const l = Math.max(u, 0) + Math.max(v, 0) + Math.max(w, 0); b = { q, k: [u, v, w].map(m => Math.max(m, 0) / l) }; } } const { q: { I, t }, k } = b; return { t, u: [0, 1].map(j => I.reduce((s, i, c) => s + uv[i * 2 + j] * k[c], 0)), i: I[2] }; };
  // the foremost line, from the crown up: [x, y, direction, half width, depth of the round part, how far its sides go on inwards]
  const fil = (h) => { const T = TAIL_77W.fillet; if (h <= 0) return T[0][1] - 0.8 * h; for (let i = 1; i < T.length; i++) if (h < T[i][0]) return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * (h - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); return 0; }, crown = (x) => 3.100 + 0.03767 * (x + 58.409), pr = (y) => 0.62 * wd(y);
  const at_ = (h) => { let y = 3.05 + h * E, x = 0; for (let i = 0; i < 6; i++) { x = le(y) + pr(y) + E * fil(h); y = crown(x) + h * E; } return [x, y, h]; }, P = [-0.035, 0, 0.03, 0.06, 0.10, 0.15, 0.20, 0.25, 0.30, 0.40, 0.50, 0.70, 1.0].map(at_);
  for (const Y of [4.5, 5.4, 6.3, 7.2, 8.2, 9.2, 10.2, 11.2, 12.0, 12.4, 12.55, 12.66, 12.73]) P.push([le(Y * E) + pr(Y * E) - E * 0.11 * (Math.max(0, Y - 12.45) / 0.28) ** 2, Y * E, 9]);
  const L = P.map(([x, y, h], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), T = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], t = Math.min(1, (h + 0.035) / 0.6); return [x, y, T, t < 1 ? 0.012 + (wd(y) - 0.015) * Math.pow(t, 0.62) : wd(y) - 0.003, 0.74 * pr(y) * (0.25 + 0.75 * t), t < 1 ? Math.max(0.03, Math.min(0.8, (y - 2.90) / Math.max(0.2, -T[0]))) : 0.03]; });
  const F = [0, 0.26, 0.52, 0.80, 1.05, 1.257], R = L.map(([x, y, T, w, d, sk]) => { const n = [-T[1], T[0]], at = (e, z) => [x + n[0] * e, y + n[1] * e, z], half = F.map(f => [d * (1 - Math.cos(f)) / (1 - C72), w * Math.sin(f) / S72]); half.push([d + sk, sk > 0.04 ? Math.max(w, 0.235) : w]); return [...half.slice(1).reverse().map(([e, z]) => at(e, -z)), ...half.map(([e, z]) => at(e, z))]; });
  { const [x, y, , , d] = L[L.length - 1]; R.push(R[0].map((p, j) => [x - 2.6 * d, y + 0.058, R[R.length - 1][j][2] * 0.3])); }   // (closed over the tip)
  const nv = R[0].length, mid = (nv - 1) / 2, N = R.map((r, i) => r.map((p, j) => { const n = V.unit(V.cross(V.sub(r[Math.min(nv - 1, j + 1)], r[Math.max(0, j - 1)]), V.sub(R[Math.min(R.length - 1, i + 1)][j], R[Math.max(0, i - 1)][j]))); return n[0] * 1 + n[1] * 0.9 + n[2] * (j - mid) * 0.5 < 0 ? V.mul(n, -1) : n; })), U = [0, 1].map(sg => R.map((r, i) => paint(sg, Math.min(12.45, Math.max(3.8, (L[i] || L[L.length - 1])[1])))));
  for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j + 1 < nv; j++) {
    const u = U[j >= mid ? 1 : 0], a = u[i], b = Math.hypot(u[i + 1].u[0] - a.u[0], u[i + 1].u[1] - a.u[1]) < 0.06 ? u[i + 1] : a, v = (q, k, s) => ({ p: R[q][k], n: N[q][k], u: s.u, c: [...col.subarray(a.i * 4, a.i * 4 + 4)], e: [...extra.subarray(a.i * 4, a.i * 4 + 4)] }); const P0 = v(i, j, a), P1 = v(i, j + 1, a), P2 = v(i + 1, j, b), P3 = v(i + 1, j + 1, b);
    K.raw(M.tex[a.t], [P0, P1, P2]); K.raw(M.tex[a.t], [P2, P1, P3]);
  }
}
