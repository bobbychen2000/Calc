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
 *  s }, oleo: { p, s, n } }) to the pose in which each leg stows: the truck turned to its `stow` angle before the leg moves (obs on
 *  the 787: United Boeing 787-9 N26967, 20 Nov 2016, doors just open, leg still down, truck already square to it), the leg back to the
 *  length for which its well is built (+ `stowExt`) while it swings (inf). */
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
  for (const D of rig.doors || []) M[D.bone] = rotAbout(D.P, D.h, D.ang * (st[D.seq] || 0));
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
