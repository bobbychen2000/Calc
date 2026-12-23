// The thrust reverser of the GE90-115B on the 777-300ER from close by (docs/phase4/moving_parts.md "Thrust reversers"). The rear part of the fan cowl, two halves that ride on beams at the pylon and at six
// o'clock, slides aft; it takes the outer wall of the fan duct and the nozzle with it and uncovers a ring of cast vanes that turn the air of the fan forward, while doors close the duct behind them.
// What was measured on five photographs of 777s rolling with open sleeves (two of a -300ER nearly square from the side: Commons 187463572, 187375613; FlightAware 1376456-50f73182.., 223323-dbedb24d.., 5500384-d3d92e83..): the gap (0.74
// to 0.81 m), a ring in green primer that is 0.11 m wide seen from a little ahead and 0.33 m from 23 deg behind, so it leads well inward, three actuators on each half, 51 deg above the middle, in it and 55 deg below; vanes nearly black, 0.04 of the paint. Else [inf].
// Metres of the real engine: s aft of the inlet plane, r from the axis, angle a from the top; detail_engine.js has the rest of the engine.
import { V } from './detail_kit.js'; import { MAT } from './detail_mats.js'; import { ENG_77W as ENG, cowlR } from './stretch.js'; import { PART, PARTS, REV } from './rig.js';
/** codes of what slides (zone 2: engine) and of what is only there while the sleeve is open (rig.js rigPose folds it into a point when it is shut) */
export const SLEEVE = 2 + PART * PARTS.sleeve, OPEN = 2 + PART * PARTS.cascade;
const matt = (r, g, b, rough = 0.7) => ({ tex: -1, col: [r, g, b], white: 1, kind: 3, rough, metal: 0 }), solid = (col, rough, metal) => ({ tex: -1, col, white: 1, kind: 0, rough, metal });
const PRIMER = matt(0.155, 0.205, 0.095), PRIMER_Y = matt(0.26, 0.25, 0.10), VANE = matt(0.022, 0.022, 0.024), RIB = matt(0.030, 0.029, 0.031), SEAL = matt(0.10, 0.030, 0.018), ROD = solid([0.55, 0.55, 0.56], 0.3, 0.9);
const DEG = Math.PI / 180, TOP = 19.5 * DEG, LOW = 5 * DEG;   // half the opening left for the beams, at the pylon and at six o'clock
/** where the actuators sit, from the top [photographs] */
export const JACKS = [39, 91.5, 145].map(a => a * DEG);
/** K: detail_kit.js Kit (its mir gives the side); everything of one engine */
export function reverser(K) {
  const k = ENG.k, J = ENG.joint, T = REV.travel, at = (s, r, a) => [ENG.x - k * s, ENG.y + k * r * Math.cos(a), ENG.z + k * r * Math.sin(a)], R0 = cowlR(J);
  // part of a ring from beam to beam, on each side of the engine
  const arcs = (P, seg, o, top = TOP, low = LOW) => { for (const m of [1, -1]) K.grid(P.map(([s, r]) => Array.from({ length: seg + 1 }, (_, j) => at(s, r, m * (top + (Math.PI - top - low) * (m > 0 ? j : seg - j) / seg)))), o); };
  // ---- stays: the edge of the cowl ahead, the ring that carries vanes and actuators, rounded so that the air turns round it
  const s1 = J + 0.19, s2 = J + T - 0.02, ro = 1.700, ri = 1.618, rj = 1.780, rb = (s) => cowlR(s) - R0;   // (rj: the actuators run outside the vanes; rb: what has to lie inside the shut sleeve follows the cowl)
  K.use(MAT.cowl, OPEN); arcs([[J - 0.03, R0 - 0.002], [J + 0.002, R0 - 0.003], [J + 0.004, R0 - 0.016]], 48);
  K.use(PRIMER, OPEN); arcs([[J + 0.002, R0 - 0.016], [J + 0.022, R0 - 0.040], [J + 0.055, R0 - 0.085], [J + 0.098, R0 - 0.130], [J + 0.14, R0 - 0.165], [s1 - 0.012, ro + 0.024], [s1 - 0.012, ro + 0.008], [s1, ro + 0.006], [s1 + 0.004, ri]], 48, { crease: 50 });
  // the vanes: twelve rings bent forward, between ribs; behind them it is dark
  K.use(VANE, OPEN); const n = 12, p = (s2 - 0.02 - s1 - 0.03) / n; for (let i = 0; i < n; i++) { const s = s1 + 0.045 + p * (i + 0.5); arcs([[s + 0.006, ri], [s + 0.009, ri + 0.034], [s - 0.003, ri + 0.064], [s - 0.023, ro]], 40, { crease: 60 }); }
  K.use(RIB, OPEN); const arc = Math.PI - TOP - LOW, nr = 48; for (const m of [1, -1]) for (let i = 0; i <= nr; i++) { const a = m * (TOP + arc * i / nr), w = (i % 6 ? 0.0022 : 0.013) / ro, q = (s, r, u) => at(s, r, a + u * w); K.emit([q(s1, ri, -1), q(s1, ro + 0.001, -1), q(s2, ri, -1), q(s2, ro + 0.001, -1), q(s1, ri, 1), q(s1, ro + 0.001, 1), q(s2, ri, 1), q(s2, ro + 0.001, 1)], [[0, 1, 2], [2, 1, 3], [5, 4, 7], [7, 4, 6], [1, 5, 3], [3, 5, 7]].map(t => (m > 0 ? t : [t[0], t[2], t[1]])), { crease: 20 }); }
  K.use(RIB, OPEN); arcs([[s2 - 0.03, ri], [s2 - 0.03, ro + 0.004], [s2, ro + 0.004], [s2, ri]], 48, { crease: 30 });
  K.use(MAT.black, OPEN); arcs([[J + 0.003, R0 - 0.012], [J + 0.003, ri - 0.006], [J + T + 0.05, ri - 0.006]], 32, { crease: 40 }, 0, 0);
  // the beams on which the sleeves ride: beside the pylon in light primer, narrow and dark at six o'clock
  for (const m of [1, -1]) { K.use(PRIMER_Y, OPEN); const A = [11 * DEG, TOP + 0.4 * DEG]; K.grid([[A[0], ri], [A[0], R0 - 0.03], [(A[0] + A[1]) / 2, R0 - 0.02], [A[1], R0 - 0.035], [A[1], ri]].map(([a, r]) => [J + 0.004, J + 0.3, J + 0.55, J + T + 0.05].map(s => at(s, r > ri ? r + rb(s) : r, m * a))), { crease: 40 }); }
  K.use(MAT.dark, OPEN); K.grid([-LOW - 0.4 * DEG, -LOW * 0.9, LOW * 0.9, LOW + 0.4 * DEG].map((a, i) => [J + 0.004, J + T * 0.5, J + T + 0.05].map(s => at(s, i % 3 ? R0 - 0.022 + rb(s) : ri, Math.PI + a))), { crease: 40 });
  // the actuators: a bright rod to the sleeve; a barrel in the ring, with its fitting
  for (const m of [1, -1]) JACKS.forEach((a, i) => { const r = rj, w = i === 1 ? 0.014 : 0.021; K.use(ROD, OPEN); K.cyl(at(J + 0.11, r, m * a), at(J + T + 0.05, r, m * a), w * k, w * k, 10, { cap: false }); K.use(MAT.dull, OPEN); K.cyl(at(J + 0.03, r, m * a), at(J + 0.165, r, m * a), (w + 0.014) * k, (w + 0.014) * k, 12); K.cyl(at(J + 0.165, r, m * a), at(J + 0.195, r, m * a), (w + 0.024) * k, (w + 0.024) * k, 12); });
  // the doors that close the duct, twelve on each side with gaps between them, from the front end of the sleeve in to the core (they are behind the vanes, and are shown as they hang when the sleeve is open)
  K.use(MAT.duct, OPEN); for (const m of [1, -1]) for (let i = 0; i < 12; i++) { const a0 = TOP + arc * (i + 0.04) / 12, a1 = TOP + arc * (i + 0.96) / 12, c = (a0 + a1) / 2, h = (a1 - a0) / 2, q = (s, r, u, z) => at(s, r, m * (c + u * h * z)); K.grid([[J + T + 0.06, 1.606, 1], [J + T + 0.13, 1.52, 0.98], [J + T + 0.22, 1.42, 0.95], [J + T + 0.30, 1.315, 0.9]].map(([s, r, z]) => [-1, -0.33, 0.33, 1].map(u => q(s, r, u * m, z))), { shade: () => 0.45 }); }
  // ---- slides: the front edge of the sleeve with its seal, the recess for the vanes behind it, closed at its end
  K.use(MAT.cowl, SLEEVE); arcs([[J, R0 - 0.0035], [J + 0.001, R0 - 0.010], [J + 0.010, R0 - 0.017]], 48, {}, 12 * DEG, 0); K.use(SEAL, SLEEVE); arcs([[J + 0.010, R0 - 0.017], [J + 0.004, R0 - 0.021], [J + 0.004, R0 - 0.028], [J + 0.014, R0 - 0.032]], 48);
  K.use(MAT.hollow, SLEEVE); arcs([[J + 0.014, R0 - 0.032], [J + 0.10, R0 - 0.036]], 32, {}, 0, 0); K.use(MAT.black, SLEEVE); arcs([[J + 0.10, R0 - 0.036], [J + 0.10, ri - 0.004]], 32, {}, 0, 0);
}
