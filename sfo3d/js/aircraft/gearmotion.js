// Landing gear in motion: time and state in, angles, lengths and rigid transforms out. Pure arithmetic (no three.js, no
// WebGL, no app state), so that the renderers (js/three/aircraft.js, js/shaders/aircraft_real.js), the traffic engine and the
// node tests (tools/models/test_gear_rig.mjs, test_gear_motion.mjs) use the same functions.
//
//   order    gearSequence(gear): doors open -> legs swing -> doors close, start and end of the travel unchanged
//   legs     legPose(rig, state): every moving part of the gear as one rigid 3 x 4 matrix (a "bone")
//   braces   solveKnee / foldLinks: two-link struts that keep the length of each link while their end moves with the leg
//   ground   contact(rig, body): truck angle and strut length of each leg for a given height, pitch and bank of the body, so
//            that the wheels stand on the runway as long as the legs reach it, and hang below it otherwise
//   ride     hangLift / rideStep: how high the body sits on its legs before lift-off and after touchdown
//
// Taken over (read from the sister branches of this repository, re-written for this renderer's bones):
//   gearSequence, solveKnee, signedAngle, rotAbout   claude/hwd-live-3d, hwd3d/js/aircraft/kinematics.js @ 84f14e8 (Hayward)
//   tilting truck, longer leg, body riding on its legs (`lift`)   claude/sha-live-3d, sha3d/js/aircraft/rig.js @ 6d56473 (Hongqiao)
//
// Axes of a rig: x forward, y up, z starboard (the model's or the aircraft's own frame), any length unit.

// ---------------------------------------------------------------- order of doors and legs
/** share of the travel (7 s, js/live/traffic.js attitude) in which the doors open before the legs move and close after them.
 *  src: inf (no time table of a 777 / 787 retraction was found; Hayward uses 0.12) */
export const DOOR_T = 0.16;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const smoother = (x) => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
/** gear: 1 = down and locked .. 0 = up and locked (linear in time).
 *  -> s 0 (down) .. 1 (up); leg 0..1 swing; door 0..1 of the doors that open only for the transit (main gear body doors);
 *     doorDown 0..1 of the doors that stay open while the leg is out (rear nose gear doors); shut = 1 - doorDown */
export function gearSequence(gear) {
  const s = clamp01(1 - gear), d = DOOR_T;
  const open = smooth(s / d), shut = 1 - smooth((s - (1 - d)) / d);
  return { s, leg: smooth((s - d) / (1 - 2 * d)), door: open * shut, doorDown: shut, shut: 1 - shut };
}

/** Truck angle and leg extension while the gear travels: from what the legs carried or hung at when it left "down" (carry = { tilt: { p,
 *  s }, oleo: { p, s, n } }) to the pose in which each leg stows: the truck turned to its `stow` angle before the leg moves (777:
 *  front wheels 5 deg low, obs: UAE final report AIFN/0008/2016, p. 20, "down 5 degrees for gear retraction", a 777-300; 787: square to the
 *  leg, obs: N26967, 20 Nov 2016, doors just open, leg still down), the leg back to the length for which its well is built (+ `stowExt`)
 *  while it swings (inf). */
export const TRIM_T = 0.18, SHRINK = [0.10, 0.55];
export function travelPose(rig, q, carry = null) {
  const t = smooth(q.s / TRIM_T), e = 1 - smooth((q.s - SHRINK[0]) / (SHRINK[1] - SHRINK[0])), tilt = {}, oleo = {};
  for (const L of rig.main || []) { const c = carry ? carry.tilt[L.q] : 0; tilt[L.q] = c + ((L.stow || 0) - c) * t; const x = L.stowExt || 0; oleo[L.q] = x * t + ((carry ? carry.oleo[L.q] : 0) - x * t) * e; }
  if (rig.nose) oleo.n = carry ? carry.oleo.n * e : 0;
  return { ...q, tilt, oleo };
}
/** share of its turn a stiff part of the procedural gear (js/aircraft/model.js: { kind }) has made: a nose-gear door stands open while
 *  the leg is out and shuts behind it, everything else swings with its leg */
export const partTurn = (part, q) => (part.kind === 'nosedoor' ? 1 - q.doorDown : q.leg);

// ---------------------------------------------------------------- vectors and rigid transforms
// a transform is 12 numbers, three rows [r0 r1 r2 t]: p' = [dot(row0, (p, 1)), dot(row1, (p, 1)), dot(row2, (p, 1))]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mulS = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const HIDE = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
export const mulT = (A, B) => { const o = new Array(12); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = A[r * 4] * B[c] + A[r * 4 + 1] * B[4 + c] + A[r * 4 + 2] * B[8 + c] + (c === 3 ? A[r * 4 + 3] : 0); return o; };
export const moveT = (v) => [1, 0, 0, v[0], 0, 1, 0, v[1], 0, 0, 1, v[2]];
export const at = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];
/** rotation by `ang` about the axis through P (right-handed) */
export function rotAbout(P, axis, ang) {
  const [x, y, z] = norm(axis), c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
  const R = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0];
  const q = at(R, P); R[3] = P[0] - q[0]; R[7] = P[1] - q[1]; R[11] = P[2] - q[2]; return R;
}
/** the same as a column-major mat4 (WebGL, three.js) */
export const toMat4 = (M, o = new Float32Array(16)) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = M[r * 4 + c]; o[3] = o[7] = o[11] = 0; o[15] = 1; return o; };
/** angle from a to b about the axis h (only the parts square to h count) */
export function signedAngle(a, b, h) { const n = norm(h), p = sub(a, mulS(n, dot(a, n))), q = sub(b, mulS(n, dot(b, n))); return Math.atan2(dot(cross(p, q), n), dot(p, q)); }

// ---------------------------------------------------------------- two-link struts
/** The knee K of a strut A - K - B whose links turn about axes parallel to h; L1, L2 = lengths of the links square to h; the knee
 *  lies on the side of the line A-B on which `ref` (a direction) points. short > 0: the ends are further apart than the links reach, or closer than they fold */
export function solveKnee(A, B, L1, L2, h, ref) {
  const n = norm(h), AB = sub(B, A), ab = sub(AB, mulS(n, dot(AB, n))), d0 = len(ab), d = Math.min(Math.max(d0, Math.abs(L1 - L2) + 1e-9), L1 + L2 - 1e-9);
  const u = mulS(ab, 1 / (d0 || 1)), a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), H = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  let w = cross(n, u); if (dot(w, ref) < 0) w = mulS(w, -1);
  return { K: add(add(A, mulS(u, a)), mulS(w, H)), short: Math.abs(d0 - d) };
}
/** A strut with ball joints at its ends whose knee moves to the side `toward` (a direction of the airframe): the plane it folds in turns with
 *  its ends. (foldLinks with a fixed hinge axis needs ends that keep their distance along that axis.) */
function foldBall(L, A, B) {
  if (!L.L1) { L.L1 = len(sub(L.K, L.A)); L.L2 = len(sub(L.B, L.K)); }
  const n0 = norm(cross(sub(L.B, L.A), L.toward)), n = norm(cross(sub(B, A), L.toward)), { K, short } = solveKnee(A, B, L.L1, L.L2, n, L.toward);
  // rotation that takes the frame (direction of the link, normal of the plane) as built onto the one now
  const turn = (a0, b0, a, b, m0, m) => { const f = (p, q, w) => { const u = norm(sub(q, p)), v = norm(sub(w, mulS(u, dot(w, u)))); return [u, v, cross(u, v)]; }, F = f(a0, b0, m0), G = f(a, b, m), R = []; for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) R.push(G[0][r] * F[0][c] + G[1][r] * F[1][c] + G[2][r] * F[2][c]); R.push(0); } return mulT(moveT(a), mulT(R, moveT(mulS(a0, -1)))); };
  return { K, short, M1: turn(L.A, L.K, A, K, n0, n), M2: turn(L.K, L.B, K, B, n0, n) };
}
/** One folding strut, built with its ends at A0 (on the part that carries it) and B0 and its knee at K0. Its ends are now at A and
 *  B: -> { M1, M2 } the transforms of the link A-K and of the link K-B, K, short. h: hinge axis of the three joints. */
export function foldLinks(L, A, B) {
  if (L.toward) return foldBall(L, A, B);
  const h = L.h, flat = (v) => sub(v, mulS(h, dot(v, h))), a0 = flat(sub(L.K, L.A)), b0 = flat(sub(L.B, L.K)), ab = flat(sub(L.B, L.A)), u = norm(ab);
  if (!L.ref) { const s = sub(a0, mulS(u, dot(a0, u))); L.ref = len(s) > 1e-6 ? norm(s) : norm(cross(h, u)); L.L1 = len(a0); L.L2 = len(b0); L.side = Math.sign(dot(cross(h, u), L.ref)) || 1; }
  const v = flat(sub(B, A)), ref = mulS(cross(h, norm(v)), L.side), { K, short } = solveKnee(A, B, L.L1, L.L2, h, ref);
  const k = add(K, mulS(h, dot(sub(add(A, sub(L.K, L.A)), K), h)));                                     // the knee keeps its place along the hinge axis
  const t1 = signedAngle(a0, sub(k, A), h), t2 = signedAngle(b0, sub(B, k), h);
  return { K: k, short, M1: mulT(moveT(sub(A, L.A)), rotAbout(L.A, h, t1)), M2: mulT(moveT(sub(k, L.K)), rotAbout(L.K, h, t2)) };
}

// ---------------------------------------------------------------- the moving parts of a gear
// rig = {
//   nose: leg | null, main: [leg, leg]           leg = { q, P, h, ang, u, C, links, bars }
//     q 'n' nose, 'p' port, 's' starboard; P a point on the retraction axis, h its direction, ang the full swing about it (rad);
//     u unit vector down the strut (the way the strut gets longer); C the truck pivot (nose: the axle)
//     links [{ bones: [link A-K, link K-B], A, K, B, h | toward, on: [part A sits on, part B sits on] }]   two-link struts, joints as built;
//           h = hinge axis of the joints, or toward = the side to which the knee of a strut with ball joints moves
//     bars  [{ bone, A, B, on }]                                      a bar or hose that is stretched between two points
//   doors: [{ bone, P, h, ang, seq }],           seq 'door' | 'doorDown' | 'shut': which door movement of gearSequence
//   covers: [{ bone, move, seq, when }] }        a dark opening drawn on closed skin (gearwell.js), shifted by `move` while that door movement
//                                                is not 0 (when 1) or is 0 (when 0)
// Bones of a leg: q (cylinder and what is bolted to it), q + 'Slide' (piston: moves along u), q + 'Truck' (beam, axles, wheels:
// turns about C) and those of its links and bars. `on`: '' = the airframe, a bone name, or 'knee:<i>' = the knee of links[i].
/** state { leg, door, doorDown (gearSequence), tilt: { p, s } rad, rear wheels low > 0, oleo: { p, s, n } extension in rig units }
 *  -> { M: { bone: transform }, short: the greatest gap a strut could not bridge } */
export function legPose(rig, st) {
  const M = {}; let short = 0;
  for (const L of (rig.nose ? [rig.nose] : []).concat(rig.main || [])) {
    const q = L.q, W = st.leg ? rotAbout(L.P, L.h, L.ang * st.leg) : IDENT, e = (st.oleo && st.oleo[q]) || 0, tl = (st.tilt && st.tilt[q]) || 0;
    M[q] = W; M[q + 'Slide'] = e ? mulT(W, moveT(mulS(L.u, e))) : W; M[q + 'Truck'] = tl ? mulT(M[q + 'Slide'], rotAbout(L.C, [0, 0, 1], tl)) : M[q + 'Slide'];
    const knees = [], on = (part, p) => (part === '' ? p : part.startsWith('knee:') ? knees[+part.slice(5)] : at(M[part], p));
    for (const K of L.links || []) {
      // a strut whose upper end sits on the leg turns with it: solved in the frame of the leg, then swung with the leg
      const F = K.on[0] === q ? W : null, inv = F ? inverseT(F) : null, A = on(K.on[0], K.A), B = on(K.on[1], K.B);
      const f = foldLinks(K, F ? at(inv, A) : A, F ? at(inv, B) : B); short = Math.max(short, f.short);
      M[K.bones[0]] = F ? mulT(F, f.M1) : f.M1; M[K.bones[1]] = F ? mulT(F, f.M2) : f.M2; knees.push(F ? at(F, f.K) : f.K);
    }
    for (const b of L.bars || []) { const F = M[b.on[0]] || IDENT, inv = inverseT(F); M[b.bone] = mulT(F, stretchT(b.A, b.B, b.A, at(inv, on(b.on[1], b.B)))); }   // in the frame of its first end, so that it does not twist against it
  }
  for (const D of rig.doors || []) { const o = st[D.seq] || 0, R = rotAbout(D.P, D.h, D.ang * o); M[D.bone] = !D.sunk ? R : o > 1e-3 ? mulT(R, moveT([0, -D.sunk, 0])) : HIDE; }   // sunk: built that far above its place; shut, the skin itself is the door
  for (const C of rig.covers || []) if (C.when ? st[C.seq] > 1e-3 : st[C.seq] < 1e-3) M[C.bone] = moveT(C.move);
  return { M, short };
}
/** inverse of a rigid transform */
export const inverseT = (M) => { const t = [M[3], M[7], M[11]], c = (k) => [M[k], M[4 + k], M[8 + k]], r = [c(0), c(1), c(2)]; return [...r[0], -dot(r[0], t), ...r[1], -dot(r[1], t), ...r[2], -dot(r[2], t)]; };
/** the transform that takes the segment A0-B0 onto A-B: turned the short way, stretched along the segment only */
export function stretchT(A0, B0, A, B) {
  const u = norm(sub(B0, A0)), v = norm(sub(B, A)), k = len(sub(B, A)) / (len(sub(B0, A0)) || 1), ax = cross(u, v), s = len(ax), c = dot(u, v);
  const R = s > 1e-9 ? rotAbout([0, 0, 0], ax, Math.atan2(s, c)) : IDENT, S = IDENT.slice(); for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) S[r * 4 + q] += (k - 1) * u[r] * u[q];
  return mulT(moveT(A), mulT(R, mulT(S, moveT(mulS(A0, -1)))));
}

// ---------------------------------------------------------------- hanging legs and the runway
// How far a leg gets longer (m along the strut) and its truck tilts (rear wheels low) once nothing presses on it.
//   777   tilt 13 deg, obs: UAE final report AIFN/0008/2016 (A6-EMW, 777-300), p. 20: "tilts the truck up 13 degrees in preparation for
//         landing". Measured with a fitted camera on 777-300ER A7-BEP, N2737U (30 Apr 2025), G-STBO, F-GSQM (12 Sep 2025) on short
//         final: 10.5 +- 1.5 deg, hub 0.40-0.74 m lower than on the ground; 0.50 m taken. Nose leg 0.30 m: inf (the torque links of the model reach
//         0.32). 777-200ER / LR, 777-9: the same gear, inf.
//   787   tilt obs 13.5 +- 2.3 deg (PH-BHI, 19 Mar 2018), hub 0.74 +- 0.10 m lower; 0.50 m taken, which is what torque links of the
//         measured size reach: inf. Nose leg 0.25 m: inf (torque links reach 0.29).
// Photographs, authors' titles and licences: docs/ATTRIBUTION.md. Not here (rigid legs, as before): every other type.
// c = truck pivot, u = strut downwards, half = half the distance between the outer axles, dy = axles below the pivot, z = leg from the
// centre line; all in the frame of the aircraft on level ground, m (tools/models/test_gear_motion.mjs compares them with the drawn gear)
const deg = Math.PI / 180, L777 = { ext: 0.50, tilt: 13 * deg, nose: 0.30, u: [-0.006, -1], half: 1.481, dy: 0 }, L787 = { ext: 0.50, tilt: 13 * deg, nose: 0.25, u: [-0.1628, -0.9867], dy: -0.05, c: [0, 0.736], half: 0.755, z: 4.90 };
export const LEGS = {
  b77w: { ...L777, c: [0.372, 0.649], z: 5.578 }, b77l: { ...L777, c: [0.373, 0.649], z: 5.578 }, b779: { ...L777, c: [0.372, 0.649], z: 5.578 }, b772: { ...L777, c: [0.363, 0.646], half: 1.475, z: 5.556 }, b773: { ...L777, c: [0.362, 0.646], half: 1.475, z: 5.556 },
  b789: L787, b78x: L787, b788: { ...L787, c: [0, 0.685], half: 0.73 },
};
/** How far the lowest wheel of a hanging leg reaches below the point where it stands on level ground, for a body pitched up by `pitch`
 *  (rad) about its main-gear ground point: the body has to sit this much higher for the wheels to be just at the runway (m) */
export function hangLift(type, pitch) {
  const L = LEGS[type]; if (!L) return 0; const s = Math.sin(pitch), c = Math.cos(pitch), t = L.tilt, X = L.c[0] + L.ext * L.u[0] - L.half * Math.cos(t) - L.dy * Math.sin(t), Y = L.c[1] + L.ext * L.u[1] - L.half * Math.sin(t) + L.dy * Math.cos(t);
  return L.c[1] + L.dy - (s * X + c * Y);
}

/** The legs of an aircraft over the runway. row / row0: height above the runway of a point p of the rig's frame = row[0] p.x + row[1]
 *  p.y + row[2] p.z + row[3] (m), now and standing level on the ground (where the drawn legs, as built, touch it). H = LEGS[type].
 *  -> { tilt: { p, s }, oleo: { p, s, n }, air: { p, s }, idle } for legPose: on the runway the truck lies flat and the strut is as long as the
 *  height of the body asks; if the strut at full length does not reach, the truck tips on to its rear wheels; if they do not reach either,
 *  the leg hangs. idle: nothing differs from the gear as built. */
export const OLEO_MIN = -0.05;                                                // m a strut gives way beyond its static length, at most
export function contact(rig, row, row0, H) {
  const tilt = {}, oleo = {}, air = {}; let idle = true; const k = Math.hypot(row0[0], row0[1], row0[2]) || 1, h = (r, p) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3];
  for (const L of rig.main) {
    const d = -(row[0] * L.u[0] + row[1] * L.u[1] + row[2] * L.u[2]), hC = h(row, L.C), f = Math.atan2(row0[0], row0[1]) - Math.atan2(row[0], row[1]);   // d: m the wheels go down per unit of strut; f: angle at which the truck is as level as it was built
    // height of each axle when its tyre stands on the runway: as built while the aircraft stands level; the 777 model is seated 0.3 deg nose down (js/aircraft/fit.js), its
    // front tyres 9 mm deep and its rear ones as much too high, so away from that pose all axles of a truck count as equally high
    const built = Math.max(0, 1 - Math.abs(f) / 0.02 - Math.abs(hC - h(row0, L.C)) / 0.1), H0 = L.wheels.map(w => h(row0, [L.C[0] + w.d[0], L.C[1] + w.d[1], L.C[2] + w.d[2]])), m0 = H0.reduce((a, b) => a + b, 0) / H0.length, W = L.wheels.map((w, i) => ({ d: w.d, r: m0 + built * (H0[i] - m0) })), fl = f - (1 - built) * Math.atan2(row0[0], row0[1]);
    const low = (e, t) => { const c = Math.cos(t), s = Math.sin(t); let m = 1e9; for (const w of W) m = Math.min(m, hC - e * d + row[0] * (c * w.d[0] - s * w.d[1]) + row[1] * (s * w.d[0] + c * w.d[1]) + row[2] * w.d[2] - w.r); return m; };
    const eM = H.ext / k, tM = H.tilt - Math.atan2(row0[0], row0[1]); let e, t; air[L.q] = low(eM, tM);
    if (air[L.q] >= 0) { e = eM; t = tM; } else {
      e = low(0, fl) / d; t = fl;                                                                                                                                        // flat on the runway
      if (e > eM) { e = eM; let a = fl, b = tM; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; low(eM, m) > 0 ? a = m : b = m; } t = (a + b) / 2; }
      e = Math.max(OLEO_MIN / k, e);
    }
    tilt[L.q] = t; oleo[L.q] = e; if (Math.abs(t) > 5e-4 || Math.abs(e * k) > 5e-4) idle = false;
  }
  if (rig.nose) { const L = rig.nose, d = -(row[0] * L.u[0] + row[1] * L.u[1] + row[2] * L.u[2]), g = h(row, L.C) - h(row0, L.C), e = Math.max(OLEO_MIN / k, Math.min(H.nose / k, g / d)); oleo.n = e; if (Math.abs(e * k) > 5e-4) idle = false; }
  return { tilt, oleo, air, idle };
}

// ---------------------------------------------------------------- the body on its legs
// D.y (js/live/traffic.js) is the height of the main-gear ground point of a gear as built, and stays what it was: the track, the tyre
// smoke, the film's events read it. The body is drawn `lift` higher: by hangLift in the air (then the hanging wheels are where the
// wheels of the gear as built were: they reach the runway at the same moment), by nothing once it has settled.
//   landing    from the first contact the body goes on sinking at the rate it had and comes to rest SETTLE_S later (inf: a cubic; a real
//              strut needs 1-3 s until the spoilers have put the weight on the wheels)
//   take-off   the wing takes the weight over: the body rises evenly accelerated from UNLOAD_S before the main gear is 0.10 m up (the film's
//              definition of the lift-off moment, tools/trailer/takeoff/events.mjs) and the last wheels leave the runway at that moment (inf:
//              the time; it makes the speed of the body run on into that of the track, 0.5 m/s)
export const SETTLE_S = 2.3, UNLOAD_S = 3.6, LIFTOFF_H = 0.10, LIFTOFF_AFTER = 0.34;   // LIFTOFF_AFTER: s from the track's lift-off (M.lo, y starts to rise) to LIFTOFF_H
// m: between these heights the lift fades: high up the body is drawn where the track is. Slow (at most 0.1 m/s) and above 60 m, so that the body does not
// slide past a camera fixed to the track: take-off film k2_belly, 28-50 m, arrival film pilots, above 154 m
const FADE = [60, 130];
/** One step. R = {} (kept by the caller), q = { type, t (s), dt, h (D.y above the ground, m), vs, roll, pitch, ground, valid, lo (s, time of the track's
 *  lift-off, also when it is still ahead; null) } -> lift (m) */
export function rideStep(R, q) {
  const L = LEGS[q.type]; if (!L) return 0; const side = Math.abs(L.z * Math.sin(q.roll)), dep = q.lo != null && q.t > q.lo + LIFTOFF_AFTER - UNLOAD_S && q.t < q.lo + 60; let lift, free = false;
  const E = dep && q.h > 3 && R.E ? R.E : (R.E = hangLift(q.type, q.pitch));                          // 3 m up after a take-off no wheel is near the runway: hold
  if (!q.ground && q.vs < 0) R.vs = q.vs;
  if (dep) {
    const x = Math.min(1, (q.t - q.lo - LIFTOFF_AFTER) / UNLOAD_S + 1), g = q.h < LIFTOFF_H ? q.h : LIFTOFF_H * (1 - smooth((q.h - LIFTOFF_H) / 1.5)); lift = E * x * x - g; R.up = q.h > LIFTOFF_H; R.t0 = null;
  } else {
    if (R.up && q.h - side <= 0.012) { R.up = false; R.t0 = q.t; R.B0 = q.h + E; R.v0 = Math.max(-1, Math.min(-0.15, R.vs || -0.3)); }      // the same rule as js/anim/tyresmoke.js
    if (!q.ground && q.h - side > 0.1) { R.up = true; if (R.t0 != null && q.t - R.t0 > 0.5) R.t0 = null; }
    if (R.t0 != null && q.t - R.t0 < SETTLE_S && q.t >= R.t0) { const u = (q.t - R.t0) / SETTLE_S; lift = Math.max(0, R.B0 * (1 - u * u * (3 - 2 * u)) + SETTLE_S * R.v0 * u * (1 - u) * (1 - u)) - q.h; free = true; } else lift = R.up ? E : 0;
  }
  lift = Math.max(0, lift) * (1 - smooth((q.h - FADE[0]) / (FADE[1] - FADE[0])));
  // an event that came late (a lift-off seen only afterwards, a track that starts in the air) does not make the body jump
  if (q.valid && R.lift != null && !free) { const m = 1.5 * q.dt; lift = Math.max(R.lift - m, Math.min(R.lift + m, lift)); }
  return (R.lift = lift);
}
