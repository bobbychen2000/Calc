// The GE90-115B on the 777-300ER from close by: cowl, lip and inlet, fan duct with depth, core cowl, primary nozzle, plug, pylon with its heat shield; the strake. Size, place and
// outline: ENG_77W, cowlR, PYLON in stretch.js; the back measured on photographs seen from the side and from behind (docs/phase4/moving_parts.md "Detail") [inf]. Lengths here are
// metres of the real engine, s aft of the inlet plane, or a aft of the edge of the fan nozzle (s = 5.15); r from the axis.
import { V, spline, seam } from './detail_kit.js'; import { MAT } from './detail_mats.js'; import { ENG_77W as ENG, cowlR, engPoint, leanAt as lean1, PYLON } from './stretch.js'; import { reverser, SLEEVE } from './detail_reverser.js'; import { PART, PARTS } from './rig.js';
const lin = (T, x) => { let i = 0; while (i < T.length - 2 && x < T[i + 1][0]) i++; const a = T[i], b = T[i + 1], k = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))); return a.map((v, c) => v + (b[c] - v) * k); };   // (tables run aft: x falls)
const CORE = [[0, 1.165], [0.26, 1.110], [0.55, 1.045], [0.83, 0.960], [1.06, 0.872]], hood = (a) => lin(CORE.map(([x, r]) => [-x, r]), -a)[1];
/** the back of the engine */
export function engine(K) {
  const A = [-1, 0, 0], k = ENG.k, c = [ENG.x - ENG.len * k, ENG.y, ENG.z], seg = 72, L = (prof, o) => K.lathe(c, A, prof.map(([a, r]) => [a * k, r * k]), seg, o); const deep = (x0, x1, lo) => (p) => { const u = Math.min(1, Math.max(0, ((p[0] - c[0]) / k - x0) / (x1 - x0))); return 1 + (lo - 1) * u; };   // (darker towards the inside: forward = +x)
  // fan nozzle: a thin lip, the inner wall, the duct behind it; lip and wall as far as the joint belong to the sleeve of the thrust reverser
  reverser(K); K.use(MAT.cowl, SLEEVE); K.lathe(c, A, [[0, 1.64], [0.004, 1.634], [0.005, 1.628], [0.002, 1.620], [-0.02, 1.616]].map(([a, r]) => [a * k, r * k]), 96);
  K.use(MAT.duct, SLEEVE); L([[-0.02, 1.616], [-0.35, 1.620], [-0.75, 1.618], [-1.25, 1.612], [ENG.joint - ENG.len + 0.06, 1.608]], { shade: deep(-0.1, 1.5, 0.12) }); K.use(MAT.duct, 2); L([[ENG.joint - ENG.len + 0.06, 1.608], [-2.05, 1.608]], { shade: deep(-0.1, 1.5, 0.12) });
  K.use(MAT.black, 2); L([[-2.05, 1.608], [-2.05, 1.15]]);
  // outlet guide vanes far inside, just light enough to be seen
  K.use(MAT.dark, 2); for (let i = 0; i < 34; i++) { const t = (i + 0.5) / 34 * 2 * Math.PI, u = [0, Math.cos(t), Math.sin(t)], w = [0, -Math.sin(t), Math.cos(t)], at = (x, r, s) => V.add(V.add(V.add(c, A, x * k), u, r * k), w, s); K.emit([at(-1.45, 1.27, -0.03), at(-1.45, 1.606, -0.03), at(-1.85, 1.27, 0.05), at(-1.85, 1.606, 0.05)], [[0, 1, 2], [2, 1, 3]]); }
  // core cowl: painted, in two sections with a seam; it ends in a step
  K.use(MAT.cowl, 2); L([[-2.0, 1.28], [-1.1, 1.285], [-0.5, 1.24], CORE[0], CORE[1]], { shade: deep(-0.05, 1.3, 0.2) });
  K.use(MAT.dark, 2); L([CORE[1], [0.263, 1.094], [0.270, 1.094], [0.274, 1.107]]);
  K.use(MAT.cowl, 2); L([[0.274, 1.107], ...CORE.slice(2), [1.065, 0.860], [1.05, 0.848]]);
  for (const [a, x, w, h] of [[0.4, 0.55, 0.15, 0.2], [1.75, 0.53, 0.15, 0.2], [2.7, 0.62, 0.2, 0.12], [-0.9, 0.55, 0.15, 0.2], [-2.1, 0.53, 0.15, 0.2]]) hatch(K, c, k, a, x * k, w * k, h, (q) => hood(q / k));
  K.use(MAT.black, 2); L([[1.05, 0.848], [1.03, 0.825], [1.07, 0.818]]);
  // primary nozzle: bare titanium, discoloured towards its edge; dark inside
  K.use(MAT.burnt, 2); L([[1.06, 0.846], [1.11, 0.838]]); K.use(MAT.hot, 2); L([[1.11, 0.839], [1.25, 0.820], [1.36, 0.802], [1.385, 0.798]], {}); K.use(MAT.burnt, 2); L([[1.385, 0.798], [1.41, 0.792], [1.415, 0.785], [1.41, 0.778], [1.30, 0.785], [1.0, 0.805], [0.65, 0.81]], { shade: deep(-1.3, -0.8, 0.12) });
  K.use(MAT.black, 2); L([[0.7, 0.81], [0.7, 0.3]]);
  // plug: brushed, heat-coloured; the vent of the centre body at its end
  K.use(MAT.plug, 2); L([[0.7, 0.60], [1.1, 0.595], [1.38, 0.555], [1.65, 0.475], [1.9, 0.382], [2.15, 0.282], [2.38, 0.185], [2.55, 0.108]], { shade: deep(-1.5, -0.8, 0.18) });
  K.use(MAT.burnt, 2); L([[2.55, 0.108], [2.555, 0.070], [2.56, 0.066], [2.655, 0.066], [2.66, 0.057], [2.61, 0.053]]); K.use(MAT.black, 2); L([[2.61, 0.053], [2.61, 0.0]]);
  pylon(K);
  // lower bifurcation of the fan duct: the line in the shadow at six o'clock
  K.use(MAT.duct, 2); K.box([c[0] + 0.6, c[1] - 1.40 * k, c[2]], [0.62, 0.25 * k, 0.05], undefined, 0.03, { shade: deep(-0.1, 0.9, 0.2) });
  // drain mast under the cowl
  K.use(MAT.cowl, SLEEVE); K.grid([[0.03, 0.10], [-0.10, 0.09], [-0.15, 0.06]].map(([y, l]) => [[0, 0.02], [l, 0.012], [l * 1.3, 0], [l, -0.012], [0, -0.02], [-0.03, 0]].map(([x, z]) => [c[0] + 1.35 - x * 1.2 + y * 0.3, c[1] - cowlR(ENG.len - 1.34) * k + y, c[2] + z])), { closeV: true, cap1: true });
}
/** a door in the cowl: its outline as a fine dark seam, just above the skin */
function hatch(K, c, k, a, x, w, h, rad) {
  K.use(MAT.dark, 2); const p = (u, v, e) => { const r = rad(x + u * w) * k + e, t = a + v * h / r; return [c[0] - x - u * w, c[1] + Math.cos(t) * r, c[2] + Math.sin(t) * r]; }, s = 0.006;
  const strip = (A, B, du, dv) => { const R = []; for (let i = 0; i <= 4; i++) { const u = A[0] + (B[0] - A[0]) * i / 4, v = A[1] + (B[1] - A[1]) * i / 4; R.push([p(u, v, 0.0025), p(u + du, v + dv, 0.0025)]); } K.grid(R); };
  strip([0, -1], [1, -1], 0, s * 2 / h); strip([0, 1], [1, 1], 0, -s * 2 / h); strip([0, -1], [0, 1], s * 1.6 / w, 0); strip([1, -1], [1, 1], -s * 1.6 / w, 0);
}
// where the sides of the pylon meet the lower side of the wing: [s, height in model units], outboard and inboard [the model's own wing there, its bends of 2 to 4 cm taken out]
const UNDER = [[[5.95, -0.937], [6.4, -1.007], [7.0, -1.072], [7.6, -1.112], [8.2, -1.142], [8.8, -1.150], [9.6, -1.142], [10.4, -1.130], [11.1, -1.097]], [[5.45, -1.032], [5.7, -1.104], [6.0, -1.152], [6.4, -1.200], [7.0, -1.255], [7.6, -1.302], [8.2, -1.330], [8.8, -1.328], [9.6, -1.314], [10.4, -1.294], [11.1, -1.207]]];
/** the pylon: over the cowl, along under the wing, past the nozzle; its lower side behind the core is the heat shield, bare and brown */
function pylon(K) {
  const D = (R) => { const o = []; for (let i = 0; i < R.length - 1; i++) for (let q = 0; q < 3; q++) { const u = q / 3; o.push(R[i].map((v, j) => v + (R[i + 1][j] - v) * u)); } o.push(R[R.length - 1]); return o; }, P = D(PYLON), at = (s, y, z) => [ENG.x - ENG.k * s, ENG.y + ENG.k * y, ENG.z + ENG.k * z];
  // a box with rounded edges; its sides are flat, so no light wanders over them where the lower edge goes up or down
  const ring = ([s, top, bot, w]) => { const h = (top - bot) / 2, r1 = Math.min(0.17, w * 0.95, h * 0.9), r0 = Math.min(0.09, w * 0.9, h * 0.9), o = []; for (const [Y, Z, r, a0] of [[top - r1, w - r1, r1, 0], [bot + r0, w - r0, r0, 1], [bot + r0, r0 - w, r0, 2], [top - r1, r1 - w, r1, 3]]) for (let i = 0; i <= 5; i++) { const a = (a0 + i / 5) * Math.PI / 2; o.push(at(s, Y + Math.cos(a) * r, Z + Math.sin(a) * r)); } return o; };
  K.use(MAT.pylon, 7); K.grid(P.map(r => ring(r)), { closeV: true, cap0: true, cap1: true, crease: 48 });
  // its upper edge: on each side a strip 10 cm high from the line UNDER up into the wing, with the paint of the wing's lower side and lit like it. It passes for a piece of the wing; without
  // it every bend in the lower side of the model's wing shows as a wave, at the flat angle from which a camera ahead of the engine sees this line
  const wing = MAT.wingLo, wide = PYLON.map(r => [-r[0], r[3]]); UNDER.forEach((T, side) => { const m = side ? -1 : 1, v = ([s, y], up) => ({ p: [ENG.x - ENG.k * s, y + up, (ENG.z + ENG.k * m * (lin(wide, -s)[1] + 0.004)) * K.mir], n: [0, -1, 0], u: wing.uv, c: [...wing.col, wing.white], e: [0, 0, wing.rough, 0] }), L = spline(T.map(q => [...q, 0]), 4); for (let i = 1; i < L.length; i++) { const Q = [v(L[i - 1], 0), v(L[i], 0), v(L[i], 0.1), v(L[i - 1], 0.1)]; K.raw(wing.tex, m * K.mir > 0 ? Q : Q.reverse()); } });
  // heat shield: hugs the lowest part of the pylon behind the nozzle, a few millimetres outside it. T: how high it reaches at its sides [measured on two photographs]
  const T = [[-6.58, 0.93], [-7.4, 0.84], [-8.3, 0.76], [-9.1, 0.93], [-9.9, 1.20], [-10.6, 1.42]], H = P.filter(r => r[0] >= 6.58 && r[0] < 10.5);
  K.use(MAT.hot, 7); K.grid(H.map(([s, , bot, w]) => { const hi = Math.max(lin(T, -s)[1], bot + 0.07), W = w + 0.007, n = 14; return Array.from({ length: n + 1 }, (_, j) => { const u = j / n * 2 - 1, a = Math.abs(u), side = Math.sign(u); if (a > 0.5) return at(s, bot + 0.07 + (hi - bot - 0.07) * (a - 0.5) * 2, side * W); const t = a * Math.PI; return at(s, bot - 0.006 + 0.076 * (1 - Math.cos(t)), side * W * Math.pow(Math.sin(t), 0.75)); }); }), { crease: 50 });
  K.use(MAT.burnt, 7); K.grid(H.filter(r => r[0] < 8.6).map(([s, , bot, w]) => [-1, -0.5, 0, 0.5, 1].map(u => at(s, bot - 0.012 + 0.006 * u * u, u * w * 0.62))));
  // joints [places after a photograph of a 777-300ER's engine square from the side and one from the cabin: rings, the line of screws along the top,
  // the door with four latches, two small covers; the last two rings inf]
  const TP = PYLON.map(r => [-r[0], r[1], r[2], r[3]]), row = (s) => { const [q, ...r] = lin(TP, -s); return [-q, ...r]; }, round = (s, a) => { const r = ring(row(s)), t = Math.min(0.99999, Math.max(0, a)) * (r.length - 1), i = Math.floor(t); return V.mix(r[i], r[i + 1], t - i); }, mid = [ENG.x, ENG.y + ENG.k * 1.4, ENG.z];
  K.use(MAT.seam, 7); for (const s of [3.62, 4.55, 5.24, 6.60, 8.25, 9.45]) seam(K, round, [s, 0.005], [s, 0.995], { n: 46, w: 0.010, out: (p) => [0, p[1] - mid[1], p[2] - mid[2]] });
  for (const m of [1, -1]) {
    const wall = (s, y) => at(s, y, m * row(s)[3]), o = { out: () => [0, 0, m] }, line = (a, b, n = 2, w = 0.008) => seam(K, wall, a, b, { n, w, ...o }), box = (s0, s1, y0, y1) => { line([s0, y0], [s1, y0], 3); line([s1, y0], [s1, y1]); line([s1, y1], [s0, y1], 3); line([s0, y1], [s0, y0]); };
    line([3.62, 1.80], [6.60, 1.78], 10); line([6.60, 1.62], [6.60 + 1.65, 1.62], 6); box(6.93, 7.60, 1.06, 1.56); box(5.36, 5.51, 1.50, 1.70); box(5.94, 6.16, 1.20, 1.34);
    K.use(MAT.dark, 7); for (const s of [7.02, 7.36]) for (const y of [1.17, 1.45]) line([s, y], [s + 0.10, y], 1, 0.024); K.use(MAT.seam, 7);
  }
}
/** the inlet: a lip of satin aluminium (on photographs it is dull, no mirror) with 96 sides (the model's has 32) from the cowl round its front to the throat, and the wall down to and past the blades of the fan (its case: 1.6316 m, 6 mm outside
 *  their tips). wall: false when something else draws what lies behind the throat */
export function inlet(K, { wall = true } = {}) {
  const n = 96, row = ([s, r]) => Array.from({ length: n }, (_, j) => engPoint(s, r, j / n * 2 * Math.PI)), P = [[ENG.lip + 0.02, cowlR(ENG.lip + 0.02) - 0.004]], [ts, tr] = ENG.throat, t1 = Math.acos(1 - ENG.lip / 1.9); for (let i = 0; i <= 9; i++) { const s = 1.9 * (1 - Math.cos(t1 * (1 - i / 9))); P.push([s, cowlR(s)]); } for (let i = 1; i <= 12; i++) { const t = i / 12 * Math.PI / 2; P.push([ts * (1 - Math.cos(t)), ENG.hilite - (ENG.hilite - tr) * Math.sin(t)]); }
  K.use({ tex: -1, col: [0.72, 0.72, 0.725], white: 0.72, kind: 2, rough: 0.36, metal: 1 }, 2); K.grid(P.map(row), { closeV: true, crease: 70 }); if (!wall) return;   // (it goes on for 20 mm under the edge of the cowl, so nothing shines through between them)
  K.use(MAT.liner, 7); K.grid([[ts, tr], [0.49, 1.5504], [0.58, 1.558], [0.70, 1.578], [0.80, 1.601], [0.89, 1.6225]].map(row), { closeV: true, crease: 50 }); K.use(MAT.dark, 7); K.grid([[0.89, 1.6225], [0.896, 1.627], [1.12, 1.6316]].map(row), { closeV: true, crease: 50 }); K.use(MAT.liner, 7); K.grid([[1.12, 1.6316], [1.72, 1.6316]].map(row), { closeV: true });
}
/** the strake on the inboard side of the cowl, ahead of the joint [place and size after two photographs, inf] */
export function strake(K) { K.use(MAT.cowl, 2); const k = ENG.k, a = -0.95, u = [0, Math.cos(a), Math.sin(a)], w = [0, -Math.sin(a), Math.cos(a)], P = [[2.10, -0.02], [3.12, -0.03], [3.12, 0.31], [3.0, 0.34], [2.78, 0.29], [2.44, 0.14]].map(([s, h]) => [ENG.x - s * k, (cowlR(s) + h) * k]); K.plate(P, { o: [0, ENG.y, ENG.z], u: [1, 0, 0], v: u, n: w }, 0.022); }
/**
 * The cowls again, round: the triangles of the model (T: numbers in M.idx, two pieces that end at the lip, the joint and the nozzle), each in n x n pieces laid on the true outline by station
 * and angle, with the paint they had. n = 3: 96 sides. The two share the 96 points of the joint (those of the
 * model are up to 0.2 deg apart), without a gap: a real one of 12 mm is less than a pixel wide from most places and broke up into dots; the close-range skin draws the joint (skCowl in js/shaders/aircraft_real.js).
 */
export function cowls(M, K, T, n = 3) {
  const bin = (side, th) => side * (1 + (Math.round(th / Math.PI * 32) + 64) % 64), third = new Map();   // (texture places of the third ring behind the lip by angle: the first two, on which the livery painters put a grey lip, take the paint from there)
  const { idx, pos, uv, col, extra } = M, k = ENG.k, onIt = 0.004, place = (i, side) => { const y = (pos[i * 3 + 1] - ENG.y) / k, z = (pos[i * 3 + 2] * side - ENG.z) / k, x = (ENG.x - pos[i * 3]) / k; let s = x; for (let q = 0; q < 6; q++) s = x + lean1(s) * y; return [s, Math.atan2(z, y), Math.hypot(y, z)]; }, slope = (s) => (cowlR(Math.min(5.15, s + 0.01)) - cowlR(Math.max(0.05, s - 0.01))) / (Math.min(5.15, s + 0.01) - Math.max(0.05, s - 0.01)); let made = 0;
  for (const t of T) for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c], side = pos[i * 3 + 2] < 0 ? -1 : 1, p = place(i, side); if (Math.abs(p[0] - 0.95) < 0.02 && Math.abs(p[2] - cowlR(p[0])) < onIt) { const n = bin(side, p[1]); if (!third.has(n)) third.set(n, []); third.get(n).push([uv[i * 2], uv[i * 2 + 1]]); } }
  for (const t of T) {
    const I = [0, 1, 2].map(c => idx[t * 3 + c]), side = pos[I[0] * 3 + 2] < 0 ? -1 : 1, P = I.map(i => place(i, side)), UV = I.map((i, c) => { const o = [uv[i * 2], uv[i * 2 + 1]], L = P[c][0] < 0.70 ? third.get(bin(side, P[c][1])) || [] : []; let b = o, d = 0.12; for (const q of L) { const e = Math.hypot(q[0] - o[0], q[1] - o[1]); if (e < d) { d = e; b = q; } } return b; });   // (several where two pieces of the atlas meet: the nearest)
    if (P.some(p => Math.abs(p[2] - cowlR(p[0])) > onIt) || P.every(p => p[0] < ENG.lip + 0.02)) continue; const fore = P[0][0] + P[1][0] + P[2][0] < 3 * ENG.joint; for (const c of [1, 2]) { while (P[c][1] - P[0][1] > Math.PI) P[c][1] -= 2 * Math.PI; while (P[c][1] - P[0][1] < -Math.PI) P[c][1] += 2 * Math.PI; }
    const v = (a, b, c) => { const g = (j) => P[0][j] * a + P[1][j] * b + P[2][j] * c; let s = g(0), th = g(1); s = fore ? Math.min(ENG.joint, Math.max(ENG.lip, s)) : Math.max(ENG.joint, s); if (Math.abs(s - ENG.joint) < 0.002) th = Math.round(th * 48 / Math.PI) * Math.PI / 48; const f = slope(s), l = Math.hypot(1, f); return { p: engPoint(s, cowlR(s), th, side), n: [f / l, Math.cos(th) / l, side * Math.sin(th) / l], u: [0, 1].map(j => UV[0][j] * a + UV[1][j] * b + UV[2][j] * c), c: [...col.subarray(I[2] * 4, I[2] * 4 + 4)], e: [extra[I[2] * 4] + (fore ? 0 : PART * PARTS.sleeve), ...extra.subarray(I[2] * 4 + 1, I[2] * 4 + 4)] }; };
    const row = (r) => Array.from({ length: n - r + 1 }, (_, q) => v((n - r - q) / n, q / n, r / n)); let A = row(0); for (let r = 0; r < n; r++) { const B = row(r + 1); for (let q = 0; q < n - r; q++) { K.raw(M.tex[t], [A[q], A[q + 1], B[q]]); if (q < n - r - 1) K.raw(M.tex[t], [A[q + 1], B[q + 1], B[q]]); } A = B; } made++;
  }
  return made;
}
