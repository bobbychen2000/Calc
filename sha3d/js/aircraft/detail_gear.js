// The undercarriage of the 777-300ER for the close-up: main legs with trucks, brakes, braces, hoses and doors, the bays they fold into, nose leg with its lamps
// and doors. Joints, axles and pivots are those of the imported model (so that retraction and settling stay as they are); shapes after photographs [inf].
// Codes (js/live/models.js gearLegs): zone 3 leg + 0.05 x (1 nose, 2 / 3 port / starboard main leg, 4 stays), zone 4 door. Parts: js/aircraft/rig.js.
import { V, outside } from './detail_kit.js'; import { MAT } from './detail_mats.js'; import { PART, PARTS as P } from './rig.js';
const DEG = Math.PI / 180, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], mir = (p) => [p[0], p[1], -p[2]], flat = (n) => Array.from({ length: n + 1 }, (_, i) => i / n), mix = (a, b, k) => a + (b - a) * k;
/** a small label on a round part: from the angle a0 to a1 round the upright axis through (x, z), r out, y0 .. y1; s: 1 white, 2 yellow, 3 red. Its print is drawn by the shader (gear_dirt.js gdLabel), which knows it by its texture coordinates */
const PLATE = { tex: -1, col: [0.6, 0.6, 0.58], white: 1, kind: 3, rough: 0.5, metal: 0 };
const label = (K, code, [x, z], r, [y0, y1], [a0, a1], s = 1) => { const n = 6, Q = []; for (let i = 0; i <= n; i++) for (const y of [y1, y0]) { const a = mix(a0, a1, i / n) * DEG; Q.push([x + r * Math.cos(a), y, z + r * Math.sin(a)]); } const T = []; for (let i = 0; i < n; i++) T.push([i * 2, i * 2 + 2, i * 2 + 1], [i * 2 + 1, i * 2 + 2, i * 2 + 3]); K.use(PLATE, code); K.emit(Q, T, { crease: 60, shade: null, uvOf: (p, i) => [1.001 + s + 0.998 * (i >> 1) / n, i % 2 ? 0.999 : 0.001] }); };
/** ... on a flat part: corner o, edges u (along the print) and v (down) */
const plate = (K, code, o, u, v, s = 1) => { K.use(PLATE, code); K.emit([o, V.add(o, u), V.add(V.add(o, u), v), V.add(o, v)], [[0, 2, 1], [0, 3, 2]], { shade: null, uvOf: (p, i) => [1.001 + s + (i === 1 || i === 2 ? 0.998 : 0), i > 1 ? 0.999 : 0.001] }); };
/** a bolt head, a lug, a pipe clip: small things that catch the light */
const nut = (K, c, d, r, h) => K.cyl(V.add(c, d, -h / 2), V.add(c, d, h / 2), r, r, 6, { crease: 20 });

/**
 * One main leg, z > 0 (K.mir mirrors). T: { x, y, z, arm, r } truck, zw: distance of a wheel from its middle, w: half a tyre's width; O: pivot { y, z }
 * -> braces: [{ up, lo: part names, a: joint in the wing, b: joint on the leg, k: knee, pole }]
 */
export function mainGear(K, side, T, O) {
  K.grime = (p) => 1 - 0.30 * Math.min(1, Math.max(0, (-2.6 - p[1]) / 2.2)) - 0.16 * Math.abs(Math.sin(p[0] * 7.1 + p[1] * 5.3) * Math.sin(p[2] * 9.7 + p[1] * 3.1));
  const S = side ? 'R' : 'L', leg = 3 + 0.05 * (2 + side), up = leg, tr = leg + PART * P['truck' + S], fx = leg + PART * P['flex' + S], pi = leg + PART * P['pist' + S], { x, y, z } = T, ax = [x + T.arm, x, x - T.arm], c = (a, b = 0, d = 0) => [x + a, b, z + d];
  // ---- outer cylinder: forged steps, collars with lugs, the trunnion across its head
  K.use(MAT.leg, up); K.lathe(c(0, O.y + 0.16), [0, -1, 0], [[0, 0.12], [0.02, 0.17], [0.2, 0.235], [0.5, 0.235], [0.56, 0.262], [0.68, 0.262], [0.74, 0.225], [1.36, 0.218], [1.42, 0.25], [1.54, 0.25], [1.60, 0.214], [2.16, 0.21], [2.22, 0.262], [2.52, 0.262], [2.58, 0.222], [2.66, 0.222], [2.67, 0.2]], 30, { crease: 30 });
  K.use(MAT.dull, up); K.lathe(c(0, O.y + 0.16), [0, -1, 0], [[2.665, 0.206], [2.76, 0.206], [2.77, 0.175], [2.78, 0.15]], 30);
  K.use(MAT.leg, up); K.cyl([x - 0.98, O.y, z], [x + 0.98, O.y, z], 0.15, 0.15, 20); for (const s of [-1, 1]) { K.cyl([x + 0.72 * s, O.y, z], [x + 0.84 * s, O.y, z], 0.2, 0.2, 20); K.beam([x + 0.6 * s, O.y - 0.05, z], [x + 0.08 * s, O.y - 1.1, z], 0.16, 0.12, Z); }
  // lugs of the braces (inboard side), nuts, the plates of the collars
  for (const s of [-1, 1]) { const q = [x + 0.17 * s, -3.27, z - 0.2]; K.use(MAT.leg, up); K.box(q, [0.045, 0.12, 0.16], undefined, 0.02); K.box(V.add(q, X, 0.13 * s), [0.03, 0.12, 0.16], undefined, 0.015); K.use(MAT.steel, up); K.cyl(V.add(q, [-0.08 * s, 0, -0.08]), V.add(q, [0.2 * s, 0, -0.08]), 0.045, 0.045, 12); }
  for (let i = 0; i < 10; i++) { const t = (i + 0.5) / 10 * 2 * Math.PI, d = [Math.cos(t), 0, Math.sin(t)]; K.use(MAT.steel, up); nut(K, V.add([x, O.y + 0.16 - 2.29, z], d, 0.268), d, 0.017, 0.03); nut(K, V.add([x, O.y + 0.16 - 0.62, z], d, 0.268), d, 0.017, 0.03); }
  // ---- piston, and the fork that holds the truck
  K.use(MAT.chrome, pi); K.cyl(c(0, -3.25), c(0, y + 0.34), 0.148, 0.148, 28, { cap: false }); K.use(MAT.leg, pi); K.lathe(c(0, y + 0.50), [0, -1, 0], [[0, 0.152], [0.02, 0.185], [0.1, 0.19], [0.18, 0.2], [0.25, 0.23]], 24, { crease: 40 });
  for (const s of [-1, 1]) { K.use(MAT.leg, pi); K.plate([[-0.2, 0.30], [0.2, 0.30], [0.21, 0.02], [0.13, -0.13], [-0.13, -0.13], [-0.21, 0.02]], { o: [x, y, z + 0.205 * s], u: X, v: Y, n: Z }, 0.075); } K.use(MAT.steel, pi); K.cyl([x, y, z - 0.29], [x, y, z + 0.29], 0.085, 0.085, 18); nut(K, [x, y, z + 0.3], Z, 0.07, 0.05); nut(K, [x, y, z - 0.3], Z, 0.07, 0.05);
  // ---- truck beam: a tapering box with thickened bosses at the axles
  { const R = [[1.78, 0.07, 0.09, 0], [1.72, 0.10, 0.13, 0], [1.60, 0.115, 0.15, 0], [1.35, 0.115, 0.15, 0], [1.2, 0.10, 0.125, 0.01], [0.6, 0.125, 0.165, 0.02], [0.25, 0.15, 0.20, 0.03], [-0.25, 0.15, 0.20, 0.03], [-0.6, 0.125, 0.165, 0.02], [-1.2, 0.10, 0.125, 0.01], [-1.35, 0.115, 0.15, 0], [-1.60, 0.115, 0.15, 0], [-1.72, 0.10, 0.13, 0], [-1.78, 0.07, 0.09, 0]]; K.use(MAT.truck, tr);
    K.grid(R.map(([a, w, h, l]) => Array.from({ length: 16 }, (_, i) => { const t = (i + 0.5) / 16 * 2 * Math.PI, e = 0.45, s = Math.sin(t), q = Math.cos(t); return [x + a, y - l + h * Math.sign(q) * Math.pow(Math.abs(q), e), z + w * Math.sign(s) * Math.pow(Math.abs(s), e)]; })), { closeV: true, cap0: true, cap1: true, crease: 45 }); }
  K.use(MAT.leg, tr); for (const s of [-1, 1]) { K.box([x + 0.78 * s, y - 0.215, z], [0.42, 0.018, 0.10], undefined, 0.008); K.box([x + 0.78 * s, y + 0.2, z], [0.36, 0.03, 0.06], undefined, 0.015); }   // (covers of the beam)
  // ---- axles, brakes with their pistons, torque rods from brake to beam
  for (const a of ax) {
    K.use(MAT.steel, tr); K.cyl([a, y, z - T.zw - 0.14], [a, y, z + T.zw + 0.14], 0.082, 0.082, 18); K.use(MAT.truck, tr); K.cyl([a, y, z - 0.17], [a, y, z + 0.17], 0.135, 0.135, 20);
    for (const s of [-1, 1]) {
      const zi = z + s * (T.zw - T.w), D = [0, 0, -s]; K.use(MAT.brake, tr); K.lathe([a, y, zi + s * 0.12], D, [[0, 0.262], [0.03, 0.272], [0.05, 0.262], [0.07, 0.272], [0.09, 0.262], [0.11, 0.272], [0.135, 0.258], [0.14, 0.12]], 32, { crease: 25 }); K.use(MAT.dull, tr); K.lathe([a, y, zi], D, [[-0.02, 0.24], [0.03, 0.245], [0.055, 0.225], [0.06, 0.1]], 28, { crease: 30 });
      for (let i = 0; i < 7; i++) { const t = (i + 0.3) / 7 * 2 * Math.PI, p = [a + Math.cos(t) * 0.178, y + Math.sin(t) * 0.178, zi - s * 0.045]; K.use(i % 3 ? MAT.alu : MAT.gold, tr); K.cyl(p, V.add(p, D, 0.05), 0.034, 0.03, 10); }
      // rod: from an arm on the brake along the beam
      const q = a === x ? null : [a, y - 0.24, zi - s * 0.05]; if (q) { const e = [x + Math.sign(a - x) * 0.12, y - 0.235, z + s * 0.235]; K.use(MAT.dull, tr); K.cyl(q, e, 0.026, 0.026, 10); K.use(MAT.steel, tr); for (const p of [q, e]) { K.cyl([p[0], p[1], p[2] - 0.035], [p[0], p[1], p[2] + 0.035], 0.045, 0.045, 12); } K.use(MAT.dull, tr); K.beam([a, y - 0.10, q[2]], q, 0.07, 0.035, X); }
    }
  }
  // ---- torque links: two forged V plates behind the leg, hinged at an apex
  { const A = [x - 0.24, -3.40], B = [x - 0.83, -3.98], C = [x - 0.24, y + 0.38]; for (const [p, q, cd] of [[A, B, fx], [C, B, fx]]) { K.use(MAT.leg, cd); for (const s of [-1, 1]) K.beam([p[0], p[1], z + 0.135 * s], [q[0], q[1], z + 0.04 * s], 0.075, 0.055, Z); const m = V.mix([...p, z], [...q, z], 0.36); K.beam([m[0], m[1], z - 0.1], [m[0], m[1], z + 0.1], 0.05, 0.04, Y); K.use(MAT.steel, cd); K.cyl([p[0], p[1], z - 0.19], [p[0], p[1], z + 0.19], 0.042, 0.042, 12); } K.use(MAT.steel, fx); K.cyl([B[0], B[1], z - 0.10], [B[0], B[1], z + 0.10], 0.05, 0.05, 12); }
  // ---- the actuator that holds the truck at its angle in the air
  { const A = [x + 0.24, -3.30, z + 0.02], B = [x + 0.93, y + 0.21, z + 0.02], m = V.mix(A, B, 0.55); K.use(MAT.leg, fx); K.cyl(A, m, 0.062, 0.062, 16); K.cyl(V.mix(A, B, 0.5), V.mix(A, B, 0.57), 0.074, 0.074, 16); K.use(MAT.chrome, fx); K.cyl(m, B, 0.033, 0.033, 12); K.use(MAT.steel, fx); for (const p of [A, B]) K.cyl([p[0], p[1], p[2] - 0.08], [p[0], p[1], p[2] + 0.08], 0.05, 0.05, 12); }
  // ---- hoses: down the leg, then in long bows over the wheels to the brakes; steel pipes with clips above
  const H = (L, r, m = MAT.hose, code = fx, n = 5) => { K.use(m, code); K.tube(L, r, 7, { round: n }); };
  for (const [s, o] of [[1, 0], [-1, 0.02]]) for (let i = 0; i < 2; i++) { const e = (i ? 1 : -1) * 0.13, a = ax[s > 0 ? 0 : 2]; H([[x + 0.235 * s, -2.75, z + e * 0.8], [x + 0.26 * s, -3.25, z + e], [x + 0.36 * s, -3.62, z + e * 1.1], [x + 0.72 * s, -3.86 - o, z + e * 1.2], [x + 1.1 * s, -4.12, z + e * 1.3], [x + 1.34 * s, -4.45, z + e * 1.4], [a - 0.06 * s, y + 0.18, z + e * 1.5]], 0.016); H([[a - 0.06 * s, y + 0.18, z + e * 1.5], [a, y + 0.14, z + e * 1.8], [a + 0.03 * s, y + 0.06, z + (i ? 1 : -1) * (T.zw - T.w - 0.06)]], 0.014, MAT.hose, tr); }
  for (let i = 0; i < 3; i++) H([[x + 0.19, -2.9, z - 0.12 + 0.08 * i], [x + 0.26, -3.3, z - 0.16 + 0.1 * i], [x + 0.31, -3.7, z - 0.2 + 0.13 * i], [x + 0.29, -4.15, z - 0.22 + 0.14 * i], [x + 0.2, y + 0.42, z - 0.22 + 0.14 * i], [x + 0.13, y + 0.24, z - 0.2 + 0.13 * i]], 0.015);
  for (const [a, b] of [[0.16, 0.17], [0.19, 0.1], [-0.17, 0.16], [-0.2, 0.08], [0.215, -0.05]]) { H([[x + a, O.y - 0.1, z + b], [x + a * 1.06, -2.0, z + b * 1.06], [x + a * 1.1, -2.9, z + b * 1.08]], 0.011, MAT.pipe, up, 3); } for (const yy of [-1.62, -2.0, -2.36]) { K.use(MAT.dull, up); K.lathe([x, yy, z], [0, -1, 0], [[0, 0.222], [0.005, 0.24], [0.03, 0.24], [0.035, 0.222]], 24); }
  K.use(MAT.alu, up); K.box([x + 0.27, -2.55, z + 0.02], [0.05, 0.11, 0.09], undefined, 0.012); K.box([x - 0.26, -2.62, z - 0.02], [0.045, 0.09, 0.07], undefined, 0.012); K.use(MAT.red, up); K.box([x + 0.1, -3.18, z + 0.262], [0.04, 0.02, 0.004]);
  // ---- what hangs about a real leg (photographs: Commons 193049365 of the airline's own aircraft, 2551157): loops of hose behind the hinge of the torque links, cables along the piston, brake pipes with their blocks on
  // the truck beam, bands round the bundles, jacking cones, junction boxes with plugs, labels
  for (const [o, r, q] of [[0.09, 0.013, 0], [-0.07, 0.011, 0.07], [0.02, 0.009, -0.06]]) H([[x - 0.23, -3.08, z + o], [x - 0.46, -3.28 + q, z + o * 1.4], [x - 0.90, -3.60 + q, z + o * 1.9], [x - 1.02, -3.98 + q, z + o * 2.1], [x - 0.80, -4.30, z + o * 2], [x - 0.44, -4.52, z + o * 1.6], [x - 0.27, y + 0.24, z + o * 1.3]], r, MAT.hose, fx, 5);
  for (const e of [-1, 1]) { H([[x + 0.17, -3.42, z + 0.10 * e], [x + 0.185, -3.8, z + 0.115 * e], [x + 0.18, -4.2, z + 0.12 * e], [x + 0.2, y + 0.46, z + 0.13 * e]], 0.009, MAT.hose, fx, 4); for (const s of [-1, 1]) { K.use(MAT.pipe, tr); K.tube([[x + 0.20 * s, y + 0.225, z + 0.05 * e], [x + 0.7 * s, y + 0.215, z + 0.075 * e], [x + 1.28 * s, y + 0.20, z + 0.07 * e], [x + 1.42 * s, y + 0.13, z + 0.17 * e], [x + 1.46 * s, y + 0.09, z + 0.30 * e]], 0.010, 7, { round: 4 }); for (const u of [0.42, 0.78, 1.12]) { K.use(MAT.dull, tr); K.box([x + u * s, y + 0.215, z + 0.072 * e], [0.012, 0.018, 0.022], undefined, 0.004); } }
    K.use(MAT.alu, tr); K.box([x + 0.10 * e, y + 0.245, z], [0.05, 0.03, 0.085], undefined, 0.01); K.use(MAT.pipe, tr); K.tube([[x + 0.08 * e, y + 0.25, z + 0.07 * e], [x + 0.05 * e, y + 0.22, z + 0.19 * e], [x + 0.02 * e, y + 0.13, z + 0.33 * e]], 0.010, 7, { round: 4 }); }
  for (const a of [1.62, -1.62, 0]) { K.use(MAT.steel, tr); K.cyl([x + a, y - (a ? 0.14 : 0.20), z], [x + a, y - (a ? 0.19 : 0.265), z], 0.05, 0.032, 12); }
  for (const [p, d] of [[[x + 0.262, -3.25, z + 0.13], 0.017], [[x + 0.36, -3.62, z - 0.14], 0.020], [[x - 0.9, -3.6, z + 0.15], 0.018], [[x - 0.62, -3.42, z - 0.10], 0.016]]) { K.use(MAT.white, fx); K.cyl(V.add(p, [0, 0.012, 0]), V.add(p, [0, -0.012, 0]), d, d, 8); }
  K.use(MAT.alu, up); K.box([x + 0.10, -3.02, z + 0.27], [0.07, 0.05, 0.035], undefined, 0.01); K.box([x - 0.13, -3.0, z + 0.265], [0.045, 0.065, 0.03], undefined, 0.01); for (const [u, v] of [[0.06, -0.05], [0.14, -0.05], [-0.15, -0.065], [-0.11, -0.065]]) { K.use(MAT.dull, up); K.cyl([x + u, -3.02 + v, z + 0.275], [x + u, -3.05 + v, z + 0.275], 0.014, 0.014, 8); H([[x + u, -3.05 + v, z + 0.275], [x + u * 1.2, -3.2 + v, z + 0.29], [x + u * 1.6 + 0.02, -3.42, z + 0.24], [x + u + 0.03, -3.5, z + 0.19]], 0.008, MAT.hose, up, 4); }
  label(K, up, [x, z], 0.2665, [-3.20, -3.13], [62, 92], 1); label(K, up, [x, z], 0.2665, [-3.33, -3.24], [100, 122], 2); label(K, up, [x, z], 0.2665, [-3.22, -3.12], [-30, -6], 1); label(K, up, [x, z], 0.2665, [-3.30, -3.17], [168, 192], 1); label(K, up, [x, z], 0.2665, [-3.40, -3.345], [150, 172], 3);
  for (const e of [-1, 1]) { plate(K, tr, [x + (e > 0 ? 0.40 : 0.58), y + 0.03, z + 0.1355 * e], [0.18 * e, 0, 0], [0, -0.075, 0], 1); plate(K, tr, [x - (e > 0 ? 0.62 : 0.50), y + 0.02, z + 0.1355 * e], [0.12 * e, 0, 0], [0, -0.06, 0], 2); }
  // ---- the door on the leg: a slightly curved panel with a rim, ribs and two pairs of rods; its lower edge reaches 1.1 m aft of the leg and 0.4 m ahead of it (photographs from the side, Commons 187535327, 2551157)
  { const zo = z + 0.58, L = [[-1.12, -1.42], [0.91, -1.42], [0.90, -2.3], [0.80, -2.75], [0.50, -3.74], [0.42, -3.86], [-1.04, -3.86], [-1.13, -3.74]], front = (v) => (v > -2.6 ? 0.86 : mix(0.84, 0.46, (-2.6 - v) / 1.26)), bend = (u, v) => -0.05 * Math.pow((u + 0.12) / 1.0, 2) - 0.025 * Math.pow(v + 2.8, 2), F = { o: [x, 0, zo], u: X, v: Y, n: Z };
    const gr = K.grime; K.grime = null; K.use(MAT.door, up); K.plate(L, F, 0.03, { bend, sub: 0.42, crease: 30 }); K.use(MAT.inside, up); const inn = L.map(([u, v]) => [-0.12 + (u + 0.12) * 0.94, -2.75 + (v + 2.75) * 0.95]); K.plate(inn, { ...F, o: [x, 0, zo - 0.026] }, 0.02, { bend, sub: 0.42 });
    for (const v of [-1.95, -2.35, -2.75, -3.15, -3.55]) { const a = -1.04, b = front(v) - 0.09; K.beam([x + a, v, zo - 0.06 + bend(a, v)], [x + b, v, zo - 0.06 + bend(b, v)], 0.05, 0.05, Y); } for (const u of [-0.62, 0.3]) K.beam([x + u, -1.72, zo - 0.065], [x + u * 0.85, -3.75, zo - 0.075], 0.045, 0.055, X);
    K.grime = gr; K.use(MAT.steel, up); for (const v of [-1.75, -2.48]) for (const s of [-1, 1]) K.cyl([x + 0.16 * s, v, z + 0.18], [x + 0.36 * s, v - 0.04, zo - 0.08], 0.026, 0.026, 10); K.cyl([x + 0.1, -3.25, z + 0.2], [x + 0.2, -3.45, zo - 0.08], 0.024, 0.024, 10); }
  // ---- side brace and drag brace: two links each, locked in line while the gear is down
  const br = []; for (const [n, s] of [['drag', 1], ['side', -1]]) {
    const b = [x + 0.24 * s, -3.27, z - 0.28], a = [x + 1.42 * s, -1.80, 3.12], k = V.mix(a, b, 0.5), r = 0.066; const link = (p, q, cd, r0, r1) => { K.use(MAT.leg, cd); const d = V.unit(V.sub(q, p)), u = V.unit(V.cross(d, X)); K.beam(V.add(p, d, 0.08), V.add(q, d, -0.08), r0 * 2, r1 * 2, u); K.use(MAT.dull, cd); for (const f of [0.3, 0.7]) K.beam(V.mix(p, q, f - 0.012), V.mix(p, q, f + 0.012), r0 * 2.2, r1 * 2.2, u, 0.004); K.use(MAT.steel, cd); for (const e of [p, q]) K.cyl(V.add(e, u, -0.12), V.add(e, u, 0.12), 0.06, 0.06, 14); };
    link(a, k, 3.2 + PART * P[n + 'Up' + S], r * 1.05, r * 0.8); link(k, b, 3.2 + PART * P[n + 'Lo' + S], r, r * 0.75); K.use(MAT.dull, 3.2 + PART * P[n + 'Up' + S]); K.cyl(V.add(k, [0, 0.10, 0]), V.add(V.mix(a, k, 0.45), [0, 0.13, 0]), 0.03, 0.03, 10); br.push({ up: n + 'Up' + S, lo: n + 'Lo' + S, a: side ? a : mir(a), b: side ? b : mir(b), k: side ? k : mir(k), pole: s, group: side });
  }
  K.grime = null; return br;
}

/**
 * The small door ahead of the leg, over the opening for the drag brace, z > 0: hinged at the side of the body, open while the leg is out (rig.js rigPose: with the aft doors of the nose gear). Photographs show a
 * small panel there beside the upper ends of the braces (Commons 2551157); its outline is what the opening of the model and the door on the leg leave open when the gear is up, inf.
 * -> { p, a, open }: the hinge
 */
export function braceDoor(K, side) {
  const E = [[-36.155, -2.235, 3.065], [-36.185, -2.135, 3.27], [-36.27, -2.065, 3.62], [-36.355, -2.008, 4.02]], D = [[-36.82, -2.225, 3.065], [-36.74, -2.14, 3.27], [-36.60, -2.075, 3.62], [-36.46, -2.012, 4.02]], code = 4.2 + PART * P['braceDoor' + (side ? 'R' : 'L')], T = [], G = [];
  for (let i = 0; i + 1 < E.length; i++) T.push([E[i], E[i + 1], D[i + 1]], [E[i], D[i + 1], D[i]]); K.use(MAT.door, code); for (const [a, b, c] of T) { const n = V.unit(V.cross(V.sub(b, a), V.sub(c, a))), up = n[1] > 0; G.push({ p: up ? [a, c, b] : [a, b, c], n: [n, n, n].map(q => (up ? V.mul(q, -1) : q)) }); }
  const Q = [...E, ...D], id = (q) => Q.indexOf(q); K.emit(Q, G.map(g => g.p.map(id)), { crease: 40 }); doorBack(K, G, code, 0.03); return { p: E[0], a: [1, 0, 0], open: 78 * DEG };
}

/** ring frames, pipes and boxes in the wells of the main gear; tris: the model's own (white) walls are taken over in the colour of the bay */
export function mainBay(K, side) {
  K.use(MAT.bay, 0); const x0 = -39.1, x1 = -34.75; for (let i = 0; i < 8; i++) { const x = mix(x0, x1, (i + 0.5) / 8); K.beam([x, -2.02, 0.5], [x, -2.02, 2.9], 0.12, 0.05, Y); K.beam([x, -2.1, 2.93], [x, -2.62, 2.93], 0.05, 0.10, X); K.beam([x, -2.1, 0.36], [x, -3.2, 0.36], 0.05, 0.10, X); }
  const pipe = (L, r, m = MAT.pipe, n = 5) => { K.use(m, 0); K.tube(L, r, 7, { round: n }); }; for (let i = 0; i < 7; i++) { const y = -2.12 - 0.05 * (i % 3), z = 0.62 + i * 0.33; pipe([[x0, y, z], [mix(x0, x1, 0.3), y - 0.02, z + 0.03 * (i % 2)], [mix(x0, x1, 0.6), y, z - 0.05], [x1, y, z]], 0.012 + 0.008 * (i % 3), i % 4 ? MAT.pipe : MAT.gold); }
  pipe([[-38.8, -2.15, 0.6], [-38.3, -2.2, 1.4], [-38.2, -2.15, 2.6], [-37.6, -1.75, 3.3], [-37.3, -1.62, 4.6]], 0.02); pipe([[-35.2, -2.2, 0.6], [-35.7, -2.2, 1.6], [-36.1, -2.1, 2.7], [-36.5, -1.7, 3.4], [-36.6, -1.6, 4.9]], 0.018, MAT.hose);
  K.use(MAT.alu, 0); K.box([-38.6, -2.2, 1.2], [0.22, 0.12, 0.3], undefined, 0.02); K.box([-35.3, -2.2, 2.1], [0.18, 0.12, 0.22], undefined, 0.02); K.cyl([-35.0, -2.3, 0.9], [-35.0, -2.3, 1.6], 0.1, 0.1, 16); K.use(MAT.gold, 0); K.cyl([-38.9, -2.28, 1.8], [-38.9, -2.28, 2.5], 0.09, 0.09, 16);
  // the slot in the wing through which the leg swings: ribs across it, pipes along
  for (let i = 0; i < 5; i++) { K.use(MAT.bay, 0); const z = 3.3 + i * 0.42; K.beam([-37.45, -1.46 + 0.02 * i, z], [-36.35, -1.46 + 0.02 * i, z], 0.05, 0.07, Y); } for (let i = 0; i < 4; i++) pipe([[-36.5 - 0.22 * i, -1.56, 3.1], [-36.5 - 0.22 * i, -1.52, 4.0], [-36.52 - 0.2 * i, -1.48, 5.1]], 0.012 + 0.005 * (i % 2), i % 3 ? MAT.pipe : MAT.hose, 3);
}

/** the inner side of a door whose outer skin is a piece of the model: the same surface a little further in, a rim, ribs. tris: [[p, p, p], ..] with normals [[n, n, n], ..] */
export function doorBack(K, L, code, t = 0.045, ribs = [], mat = MAT.inside) {
  K.use(mat, code); const P0 = [], id = new Map(), T = [], N = []; for (const { p, n } of L) T.push(p.map((q, i) => { const k = q.map(v => Math.round(v * 500)).join(); let j = id.get(k); if (j === undefined) { id.set(k, j = P0.length); P0.push(q); N.push([0, 0, 0]); } N[j] = V.add(N[j], n[i]); return j; })); const I = P0.map((q, i) => V.add(q, V.unit(N[i]), -t)), n = I.length;
  K.emit(I, T.map(([a, b, c]) => [a, c, b])); const E = new Map(); for (const [a, b, c] of T) for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = y * 65536 + x; if (E.has(k)) E.delete(k); else E.set(x * 65536 + y, [x, y]); } K.emit([...P0, ...I], [...E.values()].flatMap(([x, y]) => [[x, n + x, y], [y, n + x, n + y]]), { crease: 5 });
  for (const [a, b, w] of ribs) K.beam(a, b, w, w * 0.9);
}

/** the inner side of a belly door, z > 0: a plain grey sheet, pale strips of primer along its two ends, two stays with their brackets from the middle to the outboard edge (after a photograph of a 777-200 on
 *  jacks with the doors open; sizes inf). low(x, z): height of the outer skin */
const SHEET = { ...MAT.inside, col: [0.215, 0.215, 0.20] }, PRIMER = { ...MAT.inside, col: [0.42, 0.47, 0.42] };
export function bellyDoor(K, L, code, low) {
  doorBack(K, L, code, 0.05, [], SHEET); const xs = L.flatMap(({ p }) => p.map(q => q[0])), x0 = Math.min(...xs), x1 = Math.max(...xs), at = (x, z, h) => { const y = low(x, z); return y === null ? null : [x, y + h, z]; };
  K.use(PRIMER, code); for (const x of [x0 + 0.10, x1 - 0.10]) { const Q = Array.from({ length: 14 }, (_, i) => at(x, 0.42 + i * 0.195, 0.062)).filter(Boolean); for (let i = 0; i + 1 < Q.length; i++) K.beam(Q[i], Q[i + 1], 0.13, 0.012, X); }
  for (const f of [0.31, 0.69]) { const x = mix(x0, x1, f), a = at(x, 1.62, 0.13), b = at(x - 0.10, 2.74, 0.12); if (!a || !b) continue; K.use(PRIMER, code); K.cyl(a, b, 0.032, 0.032, 12); K.use(MAT.dull, code); K.box(V.add(a, [0, -0.03, -0.12]), [0.035, 0.035, 0.17], undefined, 0.01); K.use(PRIMER, code); K.box(V.add(b, [0.03, -0.02, 0]), [0.05, 0.05, 0.035], undefined, 0.01); }
}

/** nose leg, lamps, bay. N: { x, y, r, zw, w } wheels; O: { x, y } pivot */
export function noseGear(K, N, O) {
  K.grime = (p) => 1 - 0.26 * Math.min(1, Math.max(0, (-3.0 - p[1]) / 1.9)) - 0.14 * Math.abs(Math.sin(p[0] * 7.1 + p[1] * 5.3) * Math.sin(p[2] * 9.7 + p[1] * 3.1));
  const leg = 3.05, up = leg, lo = leg + PART * P.noseLow, fx = leg + PART * P.noseFlex, x = O.x - 0.105; K.mir = 1; const S2 = [-1, 1];
  K.use(MAT.leg, up); K.lathe([x, O.y + 0.1, 0], [0, -1, 0], [[0, 0.09], [0.02, 0.13], [0.3, 0.155], [0.9, 0.15], [0.94, 0.172], [1.06, 0.172], [1.1, 0.148], [1.42, 0.146], [1.46, 0.19], [1.68, 0.19], [1.72, 0.15], [1.75, 0.115]], 28, { crease: 30 }); K.cyl([O.x, O.y, -0.55], [O.x, O.y, 0.55], 0.09, 0.09, 18); for (const s of S2) K.beam([O.x, O.y, 0.4 * s], [x, O.y - 0.75, 0.08 * s], 0.09, 0.08);
  // steering collar with its two cylinders, valve box in front ("NO STEP" on the real one)
  K.use(MAT.dull, up); for (const s of S2) { K.cyl([x - 0.24, -3.60, 0.215 * s], [x + 0.30, -3.60, 0.225 * s], 0.056, 0.056, 14); K.cyl([x + 0.22, -3.60, 0.225 * s], [x + 0.34, -3.60, 0.225 * s], 0.066, 0.066, 14); } K.use(MAT.chrome, up); for (const s of S2) K.cyl([x - 0.24, -3.60, 0.215 * s], [x - 0.33, -3.60, 0.205 * s], 0.03, 0.03, 10);
  K.use(MAT.white, up); K.box([x + 0.33, -3.63, 0], [0.09, 0.085, 0.21], undefined, 0.02); K.use(MAT.steel, up); for (const s of S2) { K.cyl([x + 0.33, -3.60, 0.21 * s], [x + 0.33, -3.60, 0.27 * s], 0.045, 0.045, 12); }
  // piston, axle, tow fitting
  K.use(MAT.chrome, lo); K.cyl([x, -3.3, 0], [x, N.y + 0.2, 0], 0.092, 0.092, 24, { cap: false }); K.use(MAT.leg, lo); K.lathe([x, N.y + 0.42, 0], [0, -1, 0], [[0, 0.095], [0.02, 0.12], [0.22, 0.125], [0.3, 0.14]], 20); K.beam([x + 0.03, N.y + 0.12, 0], [N.x - 0.03, N.y - 0.02, 0], 0.2, 0.2, Z); K.cyl([N.x, N.y, -0.17], [N.x, N.y, 0.17], 0.11, 0.11, 20); K.use(MAT.steel, lo); K.cyl([N.x, N.y, -N.zw - 0.08], [N.x, N.y, N.zw + 0.08], 0.055, 0.055, 16);
  K.use(MAT.white, lo); K.tube([[x + 0.06, N.y + 0.12, -0.09], [x + 0.24, N.y + 0.05, -0.085], [x + 0.32, N.y + 0.02, 0], [x + 0.24, N.y + 0.05, 0.085], [x + 0.06, N.y + 0.12, 0.09]], 0.026, 9, { round: 4 });
  // torque links behind the leg
  { const A = [x - 0.2, -3.82], B = [x - 0.56, -4.24], C = [x - 0.16, N.y + 0.22]; for (const [p, q] of [[A, B], [C, B]]) { K.use(MAT.leg, fx); for (const s of S2) K.beam([p[0], p[1], 0.10 * s], [q[0], q[1], 0.03 * s], 0.052, 0.04, Z); const m = V.mix([...p, 0], [...q, 0], 0.4); K.beam([m[0], m[1], -0.07], [m[0], m[1], 0.07], 0.035, 0.03, Y); K.use(MAT.steel, fx); K.cyl([p[0], p[1], -0.14], [p[0], p[1], 0.14], 0.03, 0.03, 10); } K.cyl([B[0], B[1], -0.075], [B[0], B[1], 0.075], 0.035, 0.035, 10); }
  // drag brace: a fork from the leg up and forward; on it two large lamps (landing) and two small ones (taxi; the shader tells them apart by `metal`)
  const L = [x + 0.16, -3.32], U = [O.x + 1.28, -2.36]; for (const s of S2) { K.use(MAT.leg, up); K.tube([[L[0], L[1], 0.05 * s], [L[0] + 0.1, L[1] + 0.06, 0.16 * s], [L[0] + 0.42, L[1] + 0.34, 0.33 * s], [U[0], U[1], 0.50 * s]], [0.05, 0.05, 0.046, 0.04], 12, { round: 4 }); }
  K.use(MAT.leg, up); K.beam([L[0] + 0.03, L[1] + 0.05, 0], [L[0] + 0.62, L[1] + 0.52, 0], 0.12, 0.05, Z); K.cyl([L[0], L[1], -0.13], [L[0], L[1], 0.13], 0.06, 0.06, 14);
  for (const s of S2) for (const [r, y, z, dx] of [[0.108, -2.78, 0.235, 0.62], [0.066, -3.02, 0.20, 0.42]]) { const c = [L[0] + dx, y, z * s]; K.use(MAT.dull, up); K.lathe(c, [-1, 0.06, 0], [[0.0, r * 1.12], [0.03, r * 1.14], [0.06, r * 1.0], [0.11, r * 0.62], [0.14, r * 0.3], [0.142, 0]], 22); K.use(MAT.chrome, up); K.lathe(c, [-1, 0.06, 0], [[0.0, r * 1.12], [-0.012, r * 1.08], [-0.012, r * 0.98], [0.0, r * 0.95]], 22); K.use(r > 0.1 ? { ...MAT.lamp, metal: 0.5 } : MAT.lamp, up); K.lathe(c, [-1, 0.06, 0], [[0.0, r * 0.95], [-0.008, r * 0.6], [-0.012, 0]], 22); K.use(MAT.leg, up); K.beam(V.add(c, [-0.06, 0, 0]), [L[0] + dx * 0.8, y - 0.02, 0.27 * s], 0.04, 0.03); }
  const H = (Q, r, m = MAT.hose, cd = up) => { K.use(m, cd); K.tube(Q, r, 7, { round: 5 }); }; for (const s of S2) { H([[x + 0.1, O.y - 0.2, 0.12 * s], [x + 0.17, -2.9, 0.13 * s], [x + 0.2, -3.3, 0.15 * s], [x + 0.26, -3.55, 0.14 * s]], 0.013); H([[x - 0.1, O.y - 0.2, 0.1 * s], [x - 0.18, -3.0, 0.11 * s], [x - 0.24, -3.5, 0.15 * s]], 0.012, MAT.pipe); H([[x - 0.12, -3.72, 0.12 * s], [x - 0.24, -4.0, 0.15 * s], [x - 0.22, -4.4, 0.14 * s], [N.x, N.y + 0.14, 0.12 * s]], 0.012, MAT.hose, fx); }
  // loops of hose from the valve box to the steering cylinders, cables to the lamps, a harness down to the axle, bands, labels
  for (const s of S2) { H([[x + 0.36, -3.69, 0.13 * s], [x + 0.34, -3.80, 0.19 * s], [x + 0.18, -3.80, 0.26 * s], [x + 0.02, -3.68, 0.27 * s]], 0.010); H([[x + 0.36, -3.56, 0.15 * s], [x + 0.40, -3.44, 0.21 * s], [x + 0.30, -3.44, 0.26 * s], [x + 0.24, -3.54, 0.235 * s]], 0.009); H([[L[0] + 0.60, -2.80, 0.235 * s], [L[0] + 0.46, -2.86, 0.27 * s], [L[0] + 0.24, -3.06, 0.20 * s], [x + 0.17, -3.1, 0.1 * s]], 0.007); H([[L[0] + 0.40, -3.04, 0.20 * s], [L[0] + 0.28, -3.10, 0.19 * s], [x + 0.18, -3.2, 0.09 * s]], 0.007); K.use(MAT.dull, up); for (const yy of [-2.72, -3.05]) K.cyl([x + 0.155, yy, 0.13 * s], [x + 0.155, yy - 0.025, 0.13 * s], 0.02, 0.02, 8); K.use(MAT.white, up); K.cyl([x + 0.19, -3.22, 0.146 * s], [x + 0.195, -3.245, 0.147 * s], 0.017, 0.017, 8); }
  H([[x + 0.13, -3.78, 0.05], [x + 0.17, -4.0, 0.06], [x + 0.14, -4.35, 0.05], [x + 0.10, N.y + 0.34, 0.04]], 0.009, MAT.hose, fx); K.use(MAT.alu, lo); K.box([x + 0.135, N.y + 0.31, 0.02], [0.02, 0.05, 0.045], undefined, 0.006); for (const s of S2) { K.use(MAT.steel, lo); nut(K, [N.x, N.y, (N.zw + 0.09) * s], [0, 0, s], 0.035, 0.03); }
  label(K, up, [x, 0], 0.1535, [-2.98, -2.90], [-105, -62], 1); label(K, up, [x, 0], 0.1535, [-2.98, -2.90], [62, 105], 1); label(K, up, [x, 0], 0.1945, [-3.60, -3.52], [-140, -112], 2); label(K, up, [x, 0], 0.1945, [-3.60, -3.52], [112, 140], 2); label(K, up, [x, 0], 0.1945, [-3.64, -3.615], [-60, -30], 3); label(K, up, [x, 0], 0.1945, [-3.64, -3.615], [30, 60], 3);
  for (const s of S2) plate(K, up, [x + (s > 0 ? 0.27 : 0.40), -3.60, 0.2115 * s], [0.12 * s, 0, 0], [0, -0.055, 0], 1); plate(K, up, [x + 0.4215, -3.60, 0.12], [0, 0, -0.24], [0, -0.06, 0], 3);
  K.grime = null;
}
/** the bay of the nose gear: a dark box with frames and pipes; B: [x0 (aft), x1, half width, top] */
export function noseBay(K, B) {
  const [x0, x1, w, t] = B; K.mir = 1; K.use(MAT.dark, 0); const b = (x) => mix(-2.93, -2.27, (x - -6.5) / 3.75) + 0.02, wall = (a, c, d, e) => K.emit([a, c, d, e], [[0, 1, 2], [0, 2, 3]], { crease: 5 }); for (const s of [-1, 1]) wall([x0, b(x0), w * s], [x1, b(x1), w * s], [x1, t, w * s], [x0, t, w * s]); wall([x0, t, -w], [x1, t, -w], [x1, t, w], [x0, t, w]); wall([x0, b(x0), -w], [x0, b(x0), w], [x0, t, w], [x0, t, -w]); wall([x1, b(x1), -w], [x1, b(x1), w], [x1, t, w], [x1, t, -w]);
  K.use(MAT.dull, 0); for (let i = 0; i < 9; i++) { const x = mix(x0, x1, (i + 0.5) / 9); for (const s of [-1, 1]) K.beam([x, b(x) + 0.05, (w - 0.02) * s], [x, t, (w - 0.02) * s], 0.03, 0.06, X); K.beam([x, t - 0.03, -w], [x, t - 0.03, w], 0.06, 0.04, Y); } for (let i = 0; i < 6; i++) { K.use(i % 3 ? MAT.pipe : MAT.hose, 0); const z = (i - 2.5) * 0.19; K.tube([[x0, t - 0.08, z], [mix(x0, x1, 0.4), t - 0.1, z * 0.9], [x1, t - 0.08, z]], 0.011 + 0.004 * (i % 2), 6, { round: 3 }); K.tube([[x0, -2.35 + 0.06 * i, w - 0.06], [x1, -1.95 + 0.05 * i, w - 0.06]], 0.01, 6); }
}
