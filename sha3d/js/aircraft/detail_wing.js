// Moving edges of the 777's wing: double-slotted inboard flap, flaperon, single-slotted outboard flap, aileron, spoiler panels, seven slats per side and the flap
// support fairings. Layout: NASA CR-4746 (P. Rudolph 1996) s.2.1.7; the number of slats from the actuator counts of the maker's data sheet (Moog, 777: 4 inboard,
// 24 outboard slat actuators per aircraft, two per slat); outlines from the edges of the imported model; sections and fairings after photographs [inf].
import { V } from './detail_kit.js'; import { MAT } from './detail_mats.js'; import { PART, PARTS as P } from './rig.js';
const mix = (a, b, k) => a + (b - a) * k, lin = (T, z) => { let i = 0; while (i < T.length - 2 && z > T[i + 1][0]) i++; const a = T[i], b = T[i + 1], k = (z - a[0]) / (b[0] - a[0]); return a.map((v, c) => mix(v, b[c], k)); };
//         z, x and y where the fixed upper surface ends, x and y of the lower lip, x and y of the trailing edge, nose ahead of the upper edge
const INB = [[3.5, -38.86, -1.335, -38.80, -1.742, -40.43, -1.682, 0.92], [7.7, -38.95, -0.735, -38.82, -1.152, -40.43, -1.0, 0.98]];
const FLN = [[8.1, -38.96, -0.685, -38.82, -1.105, -40.43, -0.952, 0.66], [10.9, -38.97, -0.282, -38.82, -0.712, -40.43, -0.482, 0.66]];
const OUT = [[11.3, -38.26, -0.182, -38.30, -0.762, -40.55, -0.432, 0.62], [16.1, -40.51, 0.262, -40.54, -0.190, -42.27, 0.06, 0.5], [20.9, -42.755, 0.69, -42.76, 0.385, -43.98, 0.553, 0.36]];
const AIL = [[21.2, -43.02, 0.72, -43.02, 0.42, -44.12, 0.585, 0.03], [25, -44.80, 1.07, -44.80, 0.90, -45.54, 0.97, 0.03], [29.4, -46.50, 1.50, -46.50, 1.42, -47.10, 1.49, 0.03]];
const flat = (n) => Array.from({ length: n + 1 }, (_, i) => i / n), arc = (n) => Array.from({ length: n + 1 }, (_, i) => i / n * Math.PI / 2);
/** upper and lower surface behind the fixed wing: slightly convex above, slightly hollow below */
const up = (s, x) => { const u = (s[1] - x) / (s[1] - s[5]); return mix(s[2] - 0.012, s[6] + 0.006, u) + 0.018 * 4 * u * (1 - u); }, lo = (s, x) => { const u = (s[3] - x) / (s[3] - s[5]); return mix(s[4] + 0.010, s[6] - 0.006, u) + 0.022 * 4 * u * (1 - u); };
/** closed outline of a single-slotted flap: trailing edge, upper side, round nose, lower side */
function outline(s, sink = 0.46) {
  const xn = s[1] + s[7], yn = s[2] - 0.012 - (s[2] - s[4]) * sink, o = []; for (const u of flat(6)) { const x = mix(s[5], s[1], u); o.push([x, up(s, x)]); }
  for (const a of arc(9).slice(1)) o.push([mix(s[1], xn, Math.sin(a)), yn + (s[2] - 0.012 - yn) * Math.cos(a)]); const xl = s[3] - 0.10, yl = lo(s, xl); for (const a of arc(9).slice(0, -1).reverse()) o.push([mix(xl, xn, Math.sin(a)), yn + (yl - yn) * Math.cos(a)]);
  for (const u of flat(6).slice(1)) { const x = mix(xl, s[5], u); o.push([x, lo(s, x)]); } return o;
}
/** the two elements of the inboard flap: the main one ends in a hollow into which the aft one is folded */
function twoPart(s) {
  const xn = s[1] + s[7], yn = s[2] - 0.012 - (s[2] - s[4]) * 0.44, xm = -39.73, xc = -39.14, M = []; for (const u of flat(5)) { const x = mix(xm, s[1], u); M.push([x, up(s, x)]); } for (const a of arc(9).slice(1)) M.push([mix(s[1], xn, Math.sin(a)), yn + (s[2] - 0.012 - yn) * Math.cos(a)]);
  const xl = s[3] - 0.06; for (const a of arc(9).slice(0, -1).reverse()) M.push([mix(xl, xn, Math.sin(a)), yn + (lo(s, xl) - yn) * Math.cos(a)]); M.push([xc, lo(s, xc)]); const t0 = up(s, xc - 0.02) - 0.075; M.push([xc - 0.012, lo(s, xc) + 0.02], [xc - 0.02, mix(lo(s, xc), t0, 0.5)], [xc - 0.07, t0 - 0.02], [xc - 0.2, up(s, xc - 0.2) - 0.055], [xm + 0.12, up(s, xm + 0.12) - 0.03], [xm, up(s, xm) - 0.013]);
  const A = [], ax = xc - 0.045, sx = xm - 0.01, sy = up(s, sx) - 0.022, ny = mix(lo(s, ax), sy, 0.40); for (const u of flat(5)) { const x = mix(s[5], sx, u); A.push([x, mix(up(s, x), up(s, x) - 0.02, u)]); } for (const a of arc(7).slice(1)) A.push([mix(sx, ax, Math.sin(a)), ny + (sy - ny) * Math.cos(a)]); const bx = ax - 0.18; for (const a of arc(7).slice(0, -1).reverse()) A.push([mix(bx, ax, Math.sin(a)), ny + (lo(s, bx) - ny) * Math.cos(a)]); for (const u of flat(5).slice(1)) { const x = mix(bx, s[5], u); A.push([x, lo(s, x)]); }
  return [M, A];
}
/** a loft over sections: which part of the outline is upper side is painted like the top of the wing, the rest like its underside; both ends closed */
function loft(K, z0, z1, n, sec, code, { split = null } = {}) {
  const Z = flat(n).map(u => mix(z0, z1, u)), R = Z.map(z => sec(z).map(([x, y]) => [x, y, z])), m = R[0].length, h = split ?? R[0].reduce((a, p, i) => (p[0] > R[0][a][0] ? i : a), 0);
  K.use(MAT.wing, code); K.grid(R.map(r => r.slice(0, h + 1)), { crease: 60 }); K.use(MAT.wingLo, code); K.grid(R.map(r => r.slice(h)), { crease: 60 });
  K.use(MAT.wingLo, code); for (const [r, q] of [[R[0], 0], [R[n], 1]]) { const c = [r.reduce((a, p) => a + p[0], 0) / m, r.reduce((a, p) => a + p[1], 0) / m, r[0][2]]; const P = [...r]; const mid = P.map((p) => [p[0], (() => p[1])(), p[2]]); fan(K, mid, q); }
}
/** the flat end of a flap (its outline is not convex): strips between the upper and the lower side */
function fan(K, r, q) { const n = r.length, T = []; for (let i = 0, j = n - 1; i < j - 1;) { if (r[i + 1][0] < r[j - 1][0] || j - 1 <= i) { T.push(q ? [i, j, i + 1] : [i, i + 1, j]); i++; } else { T.push(q ? [i, j, j - 1] : [i, j - 1, j]); j--; } } K.emit(r, T, { crease: 5 }); }

/** hinge lines that differ from those of the model's own pieces (rig.surf) */
export const AXES = {};
export function flaps(K, side) {
  const c = (n) => PART * P[n + (side ? 'R' : 'L')], sI = (z) => lin(INB, z);
  loft(K, 3.30, 7.86, 6, (z) => twoPart(sI(z))[0], c('main')); loft(K, 3.30, 7.86, 6, (z) => twoPart(sI(z))[1], c('aft'));
  // brackets across the slot between the two elements, and the seal along it
  for (let i = 0; i < 9; i++) { const z = mix(3.6, 7.6, i / 8), s = sI(z), x = -39.2; K.use(MAT.dull, c('main')); K.beam([x + 0.06, lo(s, x) + 0.05, z], [x - 0.36, up(s, x - 0.36) - 0.075, z], 0.05, 0.03); K.use(MAT.dark, c('main')); K.box([x - 0.05, lo(s, x) + 0.06, z], [0.06, 0.035, 0.03]); }
  loft(K, 7.935, 11.055, 4, (z) => outline(lin(FLN, z)), c('flaperon')); loft(K, 11.075, 21.06, 9, (z) => outline(lin(OUT, z)), c('out'));
  AXES.aft = (() => { const at = (z) => { const s = sI(z), ax = -39.185, sy = up(s, -39.74) - 0.022; return [ax - 0.10, mix(lo(s, ax), sy, 0.40), z]; }, A = at(3.4), B = at(7.8); return { p: A, a: V.unit(V.sub(B, A)) }; })();
  // aileron: a hinged piece of the wing with a round front edge
  loft(K, 21.16, 29.62, 7, (z) => outline(lin(AIL, z), 0.5), c('ail'));
}

/** the spoiler panels: plates with a wedge section and dark edges; quads: corner points of the model's own panels [front inboard, front outboard, rear outboard, rear inboard] */
export function spoilers(K, side, quads) {
  for (const { part, q } of quads) {
    { const [a, b, d, e] = q; const at = (u, v, h) => { const p = V.mix(V.mix(a, b, u), V.mix(e, d, u), v); return [p[0], p[1] + h, p[2]]; }; K.use(MAT.dark, 0); K.grid(flat(6).map(u => [0.02, 0.5, 0.98].map(v => at(mix(0.004, 0.996, u), v, -0.0095)))); K.use(MAT.cove, 0); for (let i = 1; i < 6; i++) K.beam(at(i / 6, 0.05, -0.007), at(i / 6, 0.95, -0.007), 0.008, 0.05); }
    const c = PART * part, [a, b, d, e] = q, n = [0, 1, 0], th = 0.055, at = (p, h) => [p[0], p[1] + h, p[2]], g = 0.012, inset = (p, o, k) => V.add(p, V.unit(V.sub(o, p)), k), A = inset(a, b, g), B = inset(b, a, g), D = inset(d, e, g), E = inset(e, d, g);
    K.use(MAT.wing, c); K.grid(flat(6).map(u => [0, 0.5, 1].map(v => at(V.mix(V.mix(A, B, u), V.mix(E, D, u), v), 0.004))), { crease: 60 });   // (its corners do not lie in one plane)
    K.use(MAT.inside, c); K.grid(flat(6).map(u => [0, 0.5, 1].map(v => at(V.mix(V.mix(A, B, u), V.mix(E, D, u), v), mix(-th, -0.012, v)))), { crease: 60 }); K.use(MAT.cove, c); K.emit([at(A, 0.004), at(B, 0.004), at(D, 0.004), at(E, 0.004), at(A, -th), at(B, -th), at(D, -0.012), at(E, -0.012)], [[0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 6], [2, 6, 3], [3, 6, 7], [3, 7, 0], [0, 7, 4]], { crease: 5 });
    // stiffeners of the underside, the jack that lifts it
    K.use(MAT.inside, c); for (let i = 1; i < 4; i++) { const u = i / 4, f = V.mix(A, B, u), r = V.mix(E, D, u); K.beam(at(V.mix(f, r, 0.08), -th - 0.01), at(V.mix(f, r, 0.9), -0.022), 0.035, 0.03); } const f = V.mix(A, B, 0.5), r = V.mix(E, D, 0.5); K.use(MAT.steel, c); K.cyl(at(V.mix(f, r, 0.35), -0.05), at(V.mix(f, r, 0.12), -0.26), 0.03, 0.03, 8);
  }
}

/**
 * The leading edge of the wing at z, round: the model's has five corners and a wedge for a nose. A smooth curve through the corners of its outline, which bulges out of the flats between them by up to
 * 8 cm at the root and nothing behind them -> { x: nose, y: nose, up(d), lo(d): height of the surfaces d behind the nose }. W: wingOf (detail_77w.js)
 */
export function edgeOf(W, z) {
  const k = Math.round(z * 200), C = W.edges || (W.edges = new Map()); if (C.has(k)) return C.get(k); let x0 = -1e9, yN = 0; for (const q of W.sec(z)) for (const p of q) if (p[0] > x0) { x0 = p[0]; yN = p[1]; }
  const X = [...new Set(W.sec(z).flat().map(p => p[0]).filter(x => x > x0 - 2.6 && x < x0 - 0.02).map(x => +x.toFixed(3)))].sort((a, b) => a - b), side = (sg) => {
    const f = sg > 0 ? W.up : W.lo, H = []; for (const p of [...X.map(x => [x, f(x, z)]).filter(p => p[1] !== null), [x0, yN]]) { while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if (sg * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= -1e-5) H.pop(); else break; } H.push(p); }
    const P = []; H.forEach((p, i) => { if (i) { const a = H[i - 1], l = Math.hypot(p[0] - a[0], p[1] - a[1]); if (l > 0.75) for (const u of [0.32 / l, 1 - 0.32 / l]) P.push([mix(a[0], p[0], u), mix(a[1], p[1], u)]); } P.push(p); });   // (long flats stay flat but for their ends)
    const n = P.length, D = P.slice(1).map((p, i) => { const a = P[i], l = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1; return [(p[0] - a[0]) / l, (p[1] - a[1]) / l, l]; }), T = P.map((_, i) => { if (i === n - 1) return [0, -sg]; const a = D[Math.max(0, i - 1)], b = D[i], q = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l]; }), R = [];
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < 16; j++) { const t = j / 16, t2 = t * t, t3 = t2 * t, m = D[i][2] * 1.08; R.push([0, 1].map(c => (2 * t3 - 3 * t2 + 1) * P[i][c] + (t3 - 2 * t2 + t) * m * T[i][c] + (3 * t2 - 2 * t3) * P[i + 1][c] + (t3 - t2) * m * T[i + 1][c])); } R.push(P[n - 1]);
    return (d) => { const x = x0 - d; if (x < R[0][0]) return f(x, z); let i = 0; while (i < R.length - 2 && R[i + 1][0] < x) i++; const a = R[i], b = R[i + 1]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / Math.max(1e-9, b[0] - a[0]))); };
  }; const o = { x: x0, y: yN, up: side(1), lo: side(-1) }; C.set(k, o); return o;
}
/** lifts points into the convex curve over them (s = 1: from above): the front of the model's wing has a step where its slat ends */
function hull(L, s) { const P = L.filter(p => p[1] !== null).sort((a, b) => a[0] - b[0]), H = []; for (const p of P) { while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if (s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= 0) H.pop(); else break; } H.push(p); } for (const p of L) for (let i = 0; i + 1 < H.length; i++) if (p[0] >= H[i][0] && p[0] <= H[i + 1][0]) { const y = H[i][1] + (H[i + 1][1] - H[i][1]) * (p[0] - H[i][0]) / Math.max(1e-9, H[i + 1][0] - H[i][0]); if (p[1] === null || s * (y - p[1]) > 0) p[1] = y; } }
export const SLATS = { in: [[4.03, 8.43]], out: [[11.35, 14.4], [14.43, 17.5], [17.53, 20.6], [20.63, 23.7], [23.73, 26.8], [26.83, 29.9]] };
/** slats: the front of the wing itself, as a shell with a hollow back */
export function slats(K, side, W) {
  const c = (n) => PART * P[n + (side ? 'R' : 'L')];
  const sec = (z, e = 0.006) => {
    const x0 = W.le(z) + 0.001, ch = z < 9.4 ? 1.02 - 0.02 * z : 0.86 - 0.016 * (z - 9.4), U = [], L = []; const G = edgeOf(W, z), nose = [x0 + 0.004, G.y];
    for (const u of flat(12)) { const d = ch * (1 - Math.cos((1 - u) * Math.PI / 2)); if (d < 0.004) continue; U.push([x0 - d, G.up(d) + e]); } for (const u of flat(9)) { const d = 0.42 * ch * (1 - Math.cos(u * Math.PI / 2)); if (d < 0.004) continue; L.push([x0 - d, G.lo(d) - e]); }
    hull(U, 1); hull(L, -1);
    if (U.some(p => !isFinite(p[1]) || p[1] === null) || L.some(p => p[1] === null)) return null; const a = U[0], b = L[L.length - 1], o = [...U, nose, ...L], q = [x0 - 0.13 * ch - 0.02, mix(nose[1], a[1], 0.25)], B = [[b[0], b[1] + 0.014]]; for (let i = 1; i < 9; i++) { const t = i / 9, s = 1 - t; B.push([s * s * b[0] + 2 * s * t * (2 * q[0] - (a[0] + b[0]) / 2) + t * t * a[0], s * s * (b[1] + 0.014) + 2 * s * t * (2 * q[1] - (a[1] + b[1]) / 2 - 0.02) + t * t * (a[1] - 0.012)]); } B.push([a[0], a[1] - 0.012]);
    return { o, B };
  };
  // the fixed leading edge between the body and the first slat, rounder than the model's
  { const S = [3.07, 3.13, 3.2, 3.27, 3.35, 3.45, 3.6, 3.75, 3.9, 4.02].map(z => { const s = sec(z, 0.013); return s && s.o.map(([x, y]) => [x, y, z]); }).filter(Boolean); const m = Math.min(...S.map(r => r.length)), R = S.filter(r => r.length === m); if (R.length > 2) { K.use(MAT.wing, 0); K.grid(R, { crease: 80 }); } }
  const one = (z0, z1, code) => {
    const n = Math.max(3, Math.round((z1 - z0) / 0.7)), S = flat(n).map(u => { const z = mix(z0, z1, u), s = sec(z); return s && { o: s.o.map(([x, y]) => [x, y, z]), B: s.B.map(([x, y]) => [x, y, z]) }; }).filter(Boolean); if (S.length < 2) return; const m = Math.min(...S.map(s => s.o.length)); if (S.some(s => s.o.length !== m)) return;
    K.use(MAT.wing, code); K.grid(S.map(s => s.o), { crease: 60 }); K.use(MAT.hollow, code); K.grid(S.map(s => s.B), { crease: 50 });
    K.use(MAT.inside, code); K.grid(S.map(s => [s.o[0], s.B[s.B.length - 1]])); K.grid(S.map(s => [s.B[0], s.o[m - 1]])); for (const s of [S[0], S[S.length - 1]]) { const r = [...s.o, ...s.B]; const T = []; const h = s.o.length, k = s.B.length; for (let i = 0; i < h - 1; i++) { const j = Math.min(k - 1, Math.round((1 - i / (h - 1)) * (k - 1))), j2 = Math.min(k - 1, Math.round((1 - (i + 1) / (h - 1)) * (k - 1))); T.push([i, i + 1, h + j]); if (j2 !== j) T.push([i + 1, h + j2, h + j]); } K.emit(r, T, { crease: 5 }); }
    // ribs in the hollow, and the tracks that carry the slat (they stay with it: seen only while it is out)
    for (let i = 0; i < n * 1.5; i++) { const z = mix(z0 + 0.15, z1 - 0.15, i / (n * 1.5 - 1)), s = sec(z); if (!s) continue; K.use(MAT.dull, code); const p = s.B[2], q = s.B[6]; K.beam([p[0] + 0.02, p[1], z], [q[0] + 0.02, q[1], z], 0.022, 0.05); }
    for (const u of [0.22, 0.78]) { const z = mix(z0, z1, u), s = sec(z); if (!s) continue; K.use(MAT.steel, code); const p = s.B[4]; K.beam([p[0] + 0.03, p[1] - 0.01, z], [p[0] - 0.62, p[1] - 0.03, z], 0.11, 0.045); }
  };
  for (const [a, b] of SLATS.in) one(a, b, c('slatIn')); for (const [a, b] of SLATS.out) one(a, b, c('slatOut'));
  // axes: along the leading edge; the slats turn nose down about it and slide forward and down (rig.js SLATS)
  const line = (z0, z1) => { const at = (z) => [W.le(z), (W.up(W.le(z) - 0.01, z) + W.lo(W.le(z) - 0.01, z)) / 2, z]; const A = at(z0), B = at(z1), a = V.unit(V.sub(B, A)); const f = V.unit([a[2], 0, -a[0]]); return { p: A, a, f }; };
  return { slatIn: line(4.4, 8.3), slatOut: line(12, 29) };
}

/** flap support fairings: a fixed front under the wing, and a tail that swings down with the flap: slender canoes */
const FAIR = [{ part: 'fairIn', z: 7.93, x0: -34.7, xh: -37.95, x1: -41.65, d: 0.78, w: 0.245 }, { part: 'fairOut', z: 14.12, x0: -36.2, xh: -39.05, x1: -43.0, d: 0.76, w: 0.23 }, { part: 'fairOut', z: 19.45, x0: -39.2, xh: -41.6, x1: -44.8, d: 0.60, w: 0.19 }];
export function fairings(K, side, W) {
  const out = {};
  for (const F of FAIR) {
    // the line of the lower surface of wing and flap at this place
    const T = F.z < 7.9 ? INB : F.z < 11 ? FLN : OUT, s = lin(T, F.z), under = (x) => { if (x > s[3] + 0.3) { const y = W.lo(x, F.z); if (y !== null) return y; } return x > s[3] ? s[4] : x > s[5] ? lo(s, x) : s[6]; }, L = F.x0 - F.x1, depth = (x) => { const u = (F.x0 - x) / L; return F.d * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.86))), 0.8) * (u > 0.55 ? 1 - 0.18 * (u - 0.55) : 1); }, half = (x) => { const u = (F.x0 - x) / L; return F.w * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.8))), 0.62); };
    const ring = (x, n = 18) => { const y0 = under(x) + 0.05, h = depth(x) + 0.05, w = half(x) + 0.002; return Array.from({ length: n }, (_, i) => { const a = Math.PI * (i / (n - 1)) - Math.PI / 2, e = 0.8, sx = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), e), cy = Math.pow(Math.max(0, Math.cos(a)), 0.85); return [x, y0 - h * cy, F.z + w * sx]; }); };
    const tail = (x) => { const u = Math.min(1, Math.max(0, (F.xh - x) / (F.xh - F.x1))), r = ring(x), top = under(Math.max(x, F.xh - 1.2)) - 0.02; return r.map((p, i) => [p[0], Math.min(p[1], top), p[2]]); };
    const X = (a, b, n) => flat(n).map(u => mix(a, b, u)); K.use(MAT.wingLo, 0); K.grid(X(F.x0 - 0.02, F.xh, 12).map(x => ring(x)), { crease: 60 }); K.use(MAT.black, 0); { const r = ring(F.xh); const c = [F.xh, under(F.xh) - 0.1, F.z]; K.emit([...r, c], r.slice(1).map((_, i) => [i, i + 1, r.length])); }
    const code = PART * P[F.part + (side ? 'R' : 'L')]; K.use(MAT.wingLo, code); K.grid(X(F.xh - 0.015, F.x1, 14).map(x => tail(x)), { crease: 60 }); { const n = 18, S = X(F.xh - 0.015, F.x1, 14).map(x => { const r = tail(x); return [r[0], r[n - 1]]; }); K.grid(S); const r = tail(F.xh - 0.015); K.use(MAT.cove, code); const c = [F.xh - 0.015, r[9][1] * 0.5 + r[0][1] * 0.5, F.z]; K.emit([...r, c], r.slice(1).map((_, i) => [i, i + 1, r.length])); }
    if (!out[F.part]) out[F.part] = [F.xh, under(F.xh) - 0.10, F.z]; else out[F.part + '2'] = [F.xh, under(F.xh) - 0.10, F.z];
  }
  const a = V.unit(V.sub(out.fairOut2, out.fairOut)); return { fairIn: { p: out.fairIn, a: [0, 0, 1] }, fairOut: { p: out.fairOut, a } };
}
