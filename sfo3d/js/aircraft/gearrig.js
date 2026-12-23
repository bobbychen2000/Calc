// Which triangle of an imported model belongs to which moving part ("bone") of its landing gear, and where the joints are:
// the input of js/aircraft/gearmotion.js legPose for the models that carry their own gear (737-800, 777-200ER, 777-300ER) and
// for the belly doors every other model has. Pure arithmetic on the vertex arrays (decodeModel, node tests).
//
// Until 22 Dec 2026 a vertex knew only its role (js/live/models.js gearLegs: leg, brace, door): a leg could swing, nothing
// could fold, tilt or slide. Now each connected piece of the mesh is one bone, written beside the role into the fraction of
// extra.x: extra.x = zone + role x 0.05 + bone x 0.0005 (bone 0 = as built; the same scheme as the flap number of highlift.js).
// The renderers fetch the bone's 3 x 4 matrix (js/three/gearpose.js; uGearM in js/shaders/aircraft_real.js).
//
// Belly doors hinge at their INBOARD edge, next to the keel. obs: Commons File:Boeing 777-240(ER), Pakistan International
// Airlines (PIA) JP490251.jpg (12 Jun 2005, seen from behind with the main legs a third of the way up: both doors hang from beside the
// centre line, free edge down and outboard, 55-65 deg below the horizontal) and File:United Airlines Boeing 787 -9 N26967 ...
// landing gear retracting AADSC 0695 (32865042646).jpg (20 Nov 2016: doors open beside the centre line while the trucks still
// hang down). Until then they were hinged outboard and the trucks went through them.
import { legPose, stretchT, at } from './gearmotion.js';
const DEG = Math.PI / 180;
export const BONE_STEP = 0.0005, BONES = 40;                                  // extra.x step; bones a renderer has room for (index 0 = as built)
export const DOOR_HANG = 62 * DEG;                                            // direction hinge -> free edge of an open main door below the horizontal (obs 55-65)

// ---------------------------------------------------------------- connected pieces of the gear and door zones
export function gearPieces(pos, zone, idx, nv) {
  const P = new Int32Array(nv); for (let i = 0; i < nv; i++) P[i] = i; const f = (i) => { while (P[i] !== i) { P[i] = P[P[i]]; i = P[i]; } return i; };
  const gz = (i) => zone[i] === 3 || zone[i] === 4, at = new Map();
  for (let i = 0; i < nv; i++) if (gz(i)) { const k = zone[i] + ',' + Math.round(pos[i * 3] * 2000) + ',' + Math.round(pos[i * 3 + 1] * 2000) + ',' + Math.round(pos[i * 3 + 2] * 2000), j = at.get(k); if (j === undefined) at.set(k, i); else P[f(i)] = f(j); }
  for (let t = 0; t + 2 < idx.length; t += 3) { if (!gz(idx[t])) continue; const a = f(idx[t]); P[f(idx[t + 1])] = a; P[f(idx[t + 2])] = f(a); }
  const C = new Map(); for (let i = 0; i < nv; i++) if (gz(i)) { const r = f(i); let c = C.get(r); if (!c) C.set(r, c = { zone: zone[i], v: [], tri: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }); c.v.push(i); for (let k = 0; k < 3; k++) { c.b[k] = Math.min(c.b[k], pos[i * 3 + k]); c.b[k + 3] = Math.max(c.b[k + 3], pos[i * 3 + k]); } }
  for (let t = 0; t + 2 < idx.length; t += 3) if (gz(idx[t])) C.get(f(idx[t])).tri++;
  return [...C.values()].filter(c => c.tri);
}
// the two ends of a long piece: box centres of its outer 8 % along its long axis -> [end with the lower y, the other]
function ends(pos, c) {
  const p = c.v.map(i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), m = [0, 1, 2].map(k => p.reduce((s, q) => s + q[k], 0) / p.length); let d = [0, 1, 2].map(k => c.b[k + 3] - c.b[k]);
  for (let n = 0; n < 60; n++) { const w = [0, 0, 0]; for (const q of p) { const a = (q[0] - m[0]) * d[0] + (q[1] - m[1]) * d[1] + (q[2] - m[2]) * d[2]; for (let k = 0; k < 3; k++) w[k] += a * (q[k] - m[k]); } const l = Math.hypot(...w) || 1; d = w.map(x => x / l); }
  const a = p.map(q => (q[0] - m[0]) * d[0] + (q[1] - m[1]) * d[1] + (q[2] - m[2]) * d[2]), lo = Math.min(...a), hi = Math.max(...a), e = 0.08 * (hi - lo);
  const box = (sel) => { const q = p.filter((_, i) => sel(a[i])); return [0, 1, 2].map(k => (Math.min(...q.map(x => x[k])) + Math.max(...q.map(x => x[k]))) / 2); };
  return [box(x => x < lo + e), box(x => x > hi - e)].sort((x, y) => x[1] - y[1]);
}
const mid = (...a) => [0, 1, 2].map(k => a.reduce((s, p) => s + p[k], 0) / a.length);

// ---------------------------------------------------------------- the pieces of the two gears
// Box of a piece relative to the middle of its truck: x0..x1 forward, y0..y1 up from the axle, w0..w1 outboard (negative =
// inboard); n = triangles; wheel = it is a wheel (the -200ER's have few triangles). The FlightGear 777-200ER and -300ER carry the same gear, piece for piece. -> bone suffix
// ('' = the leg itself, null = part of the airframe)
function part777(r) {
  const cx = (r.x0 + r.x1) / 2;
  if (r.w1 - r.w0 > 4) return null;                                                                  // the beam the trunnion sits on
  if (r.wheel || r.n > 2000 || r.y1 < 0.16 || (r.x0 < -1.45 && r.y1 < 1.1)) return 'Truck';                     // wheels, axles, beam, brake rods, hose frame at the rear axle
  if (r.y1 < 1.62 && Math.abs(cx) < 0.1 && r.n < 40) return 'Slide';                                  // piston and its foot
  if (r.n === 40 && r.x1 < -0.7) return 'Tq1';                                                       // pin of the torque links
  if (r.n === 12 && r.x0 < -0.9 && r.x1 < 0.05 && r.w0 > -0.4) return r.y0 > 0.9 ? 'Tq1' : 'Tq2';
  if (r.n === 156) return 'hoseAft'; if (r.n === 124 || r.n === 90) return 'hoseMid'; if (r.n === 108) return 'hoseFwd';
  if (r.n === 12 && r.x0 > 0.15 && r.y0 > 0.3 && r.zone === 3) return r.y0 > 1.17 ? 'Fs1' : 'Fs2';       // hose scissors ahead of the leg
  if (r.n === 44 && r.w1 < -1.2) return 'Br1'; if (r.n === 72 && r.w0 < -1.4) return 'Br2';                  // side brace: upper pair, lower link
  if (r.n === 44 && r.w0 > -1.5 && r.w1 < -0.6) return 'Lk1'; if (r.n === 72 && r.w0 > -0.85 && r.w1 < -0.1) return 'Lk2';     // its lock links
  return '';
}
const part738 = (r) => (r.n === 127 ? 'Br1' : r.n === 107 ? 'Br2' : '');
const nose777 = (r) => (r.wheel || r.n > 2000 || r.y1 < 0.17 || (r.n === 32 && r.y1 < 1.45 && r.y0 < 0) ? 'Slide' : r.n === 12 && r.x0 < -0.4 && r.y0 < 1.6 && r.x1 - r.x0 > 0.4 ? (r.y0 > 0.7 ? 'Tq1' : 'Tq2') : '');
// Side brace of the 777 model: with the knee where the model has it (half way) and the upper end where it is, the folded brace
// stands 0.9 m out of the wing's upper skin, or hangs 0.7 m below its lower one if it folds the other way (and then the lock links do
// not reach). So the upper end sits 0.31 m higher and 0.40 m further inboard (inside the body fairing) and the knee at 0.655 of the
// length: the only place in a search over all three where both links reach over the whole travel (the ends come as close as the
// difference of the two lengths), the lock links reach too, and every part of the brace stays inside the wing. inf: checked by
// tools/models/test_gear_rig.mjs; the lower end, on the leg, is the model's own. (Model units, 0.993 m.)
export const BRACE777 = { up: 0.31, in: 0.40, f: 0.655, sag: 0.02, lockSag: 0.05 };
export const FS777 = 1.5; const FS_CUT = -0.55;                               // hose scissors: knee this much further from the line between their ends; hoses bend this far above it
// nose3: deg the nose leg folds further than gearPivots finds (98 % of the tyres above the belly): clear of the shut doors, which are 2 cm thick
// stow: angle at which a truck folds (js/aircraft/gearmotion.js travelPose: 5 deg front wheels low)
const T777 = { main: part777, nose: nose777, brace: BRACE777, nose3: 3, stow: -5 * DEG };
// The 737's leg stands up to 0.13 m higher under the wing than in the model's file (stretch.js gearUp), and with it the end of the side brace came 8 to 12 cm up
// through the skin of the wing root, the head of the leg into the slot ahead of the flap: nothing of a main leg stands higher than this, the brace 2 cm under the
// skin (forked from Hongqiao@f2bb14d0 sha3d/js/aircraft/stretch.js LEGS_737; here after the joints are found, which stay where they are)
export const TOP738 = { leg: -1.264, brace: -1.15, z: 2.6 };
const TABLE = { b77w: T777, b772: T777, b738: { main: part738, nose: () => '', top: TOP738 } };

/** Bones and joints of model `key` on the vertices as drawn (after the stretch). G = gearPivots(...) or null for a model without
 *  its own gear. Writes role and bone of every gear / door vertex into extra.x; lengthens the pistons inside their cylinders
 *  (pos), so that a leg can extend. -> { names: ['', ...], rig, wheels } or null (no gear, no doors) */
export function buildGearRig(key, G, pos, zone, extra, nv, idx) {
  const pieces = gearPieces(pos, zone, idx, nv); if (!pieces.length) return null;
  const names = [''], put = (c, role, bone, sel) => { let n = 0; if (bone) { n = names.indexOf(bone); if (n < 0) n = names.push(bone) - 1; } for (const i of c.v) if (!sel || sel(i)) extra[i * 4] = zone[i] + role * 0.05 + n * BONE_STEP; };
  let xMin = 1e9; for (let i = 0; i < nv; i++) xMin = Math.min(xMin, pos[i * 3]);
  const rig = { nose: null, main: [], doors: [] }, wheels = [], T = G && TABLE[key];
  if (T) {
    const [xN, yN, yM, zM, aN, aM] = G, round = (c) => { const d = [0, 1, 2].map(k => c.b[k + 3] - c.b[k]); return c.zone === 3 && c.v.length > 150 && d[0] > 0.35 && Math.abs(d[0] - d[1]) < 0.04 * d[0] && d[2] > 0.1 * d[0] && d[2] < 0.7 * d[0]; };
    const low = Math.min(...pieces.filter(c => c.zone === 3).map(c => c.b[1])), W = pieces.filter(c => round(c) && c.b[1] < low + 0.5);
    for (const c of W) wheels.push({ c: mid([c.b[0], c.b[1], c.b[2]], [c.b[3], c.b[4], c.b[5]]), r: (c.b[4] - c.b[1]) / 2, w: c.b[5] - c.b[2] });
    const noseX = 0.3 * xMin, set = (sel) => { const w = wheels.filter(sel); return { w, C: mid(...w.map(x => x.c)) }; };
    const legs = [{ q: 'n', role: 1, sg: 1, ...set(w => w.c[0] > noseX) }, { q: 'p', role: 2, sg: -1, ...set(w => w.c[0] <= noseX && w.c[2] < 0) }, { q: 's', role: 3, sg: 1, ...set(w => w.c[0] <= noseX && w.c[2] > 0) }];
    const by = { n: {}, p: {}, s: {} };
    for (const c of pieces) {
      const m = mid([c.b[0], c.b[1], c.b[2]], [c.b[3], c.b[4], c.b[5]]), roles = {}; for (const i of c.v) { const r = Math.round((extra[i * 4] - zone[i]) / 0.05); roles[r] = (roles[r] || 0) + 1; }
      const L = legs.find(l => (l.q === 'n') === (m[0] > noseX) && (l.q === 'n' || (l.sg > 0) === (m[2] > 0))), role = +Object.keys(roles).reduce((a, b) => (roles[b] > roles[a] ? b : a)), belly = c.zone === 4 && (role === 7 || role === 8);
      if (belly) { put(c, role, role === 7 ? 'doorP' : 'doorS'); doorOf(rig, pos, c, role === 7 ? 'doorP' : 'doorS', role === 7 ? -1 : 1); continue; }
      const w = [c.b[2], c.b[5]].map(z => (z - L.C[2]) * L.sg), r = { n: c.tri, zone: c.zone, wheel: W.includes(c), x0: c.b[0] - L.C[0], x1: c.b[3] - L.C[0], y0: c.b[1] - L.C[1], y1: c.b[4] - L.C[1], w0: Math.min(...w), w1: Math.max(...w) };
      const known = role !== 4 || (role === 4 && Object.keys(roles).length > 1 && L.q !== 'n'), sfx = role === 0 || !known ? null : (L.q === 'n' ? T.nose : T.main)(r);
      if (sfx === null) { put(c, 4, ''); continue; }
      (by[L.q][sfx] ||= []).push(c);
      if (!sfx.startsWith('hose')) put(c, /^(Br|Lk)/.test(sfx) ? L.role + 3 : L.role, L.q + sfx);
    }
    for (const L of legs) {
      const Q = by[L.q], q = L.q, main = q !== 'n', leg = { q, P: main ? [0, yM, zM * L.sg] : [xN, yN, 0], h: main ? [1, 0, 0] : [0, 0, 1], ang: main ? aM * L.sg : aN + (T.nose3 || 0) * DEG, u: [0, -1, 0], C: L.C, stow: (main && T.stow) || 0, links: [], bars: [], wheels: L.w.map(w => ({ d: w.c.map((v, k) => v - L.C[k]), r: w.r, w: w.w })) };
      const pair = (a, b, on, h, joint) => { if (!Q[a] || !Q[b]) return; const E1 = Q[a].filter(joint || (() => true)).map(c => ends(pos, c)), E2 = Q[b].filter(joint || (() => true)).map(c => ends(pos, c)); const near = (e, p) => { const d = e.map(x => Math.hypot(x[1] - p[1], x[2] - p[2], x[0] - p[0])); return d[0] < d[1] ? [e[0], e[1]] : [e[1], e[0]]; };
        const m2 = mid(...E2.flat()), m1 = mid(...E1.flat()), A = mid(...E1.map(e => near(e, m2)[1])), k1 = mid(...E1.map(e => near(e, m2)[0])), B = mid(...E2.map(e => near(e, m1)[1])), k2 = mid(...E2.map(e => near(e, m1)[0])), K = mid(k1, k2);
        const l = { bones: [q + a, q + b], A, K, B, h, on }; leg.links.push(l); return l; };
      const lateral = [0, 0, 1];
      if (main) {
        const br = pair('Br1', 'Br2', ['', q], [1, 0, 0]);                                                         // side brace: airframe - knee - leg
        const lk = br && pair('Lk1', 'Lk2', ['knee:0', q], [1, 0, 0]);                                              // lock links: knee of the brace - joint - leg
        if (br && T.brace) reshape(pos, Q, br, lk, T.brace, L.sg);
        // the small plate over the trunnion: its inboard corners turn up to 0.15 out of the wing when the leg folds; drawn in by 0.22 (rear) and 0.12
        for (const c of Q[''] || []) if (T.brace && c.zone === 4 && c.tri === 12 && c.b[5] - c.b[2] < 1) for (const i of c.v) if ((pos[i * 3 + 2] - (L.sg > 0 ? c.b[2] : c.b[5])) * L.sg < 0.1) pos[i * 3 + 2] += (pos[i * 3] < c.b[0] + 0.1 ? 0.22 : 0.12) * L.sg;
      }
      const long = (c) => c.tri === 12 && c.b[3] - c.b[0] > 0.2 && c.b[4] - c.b[1] > 0.3;
      pair('Tq1', 'Tq2', [q, q + 'Slide'], lateral, long); const fs = pair('Fs1', 'Fs2', [q, q + 'Truck'], lateral, long), tq = leg.links.find(l => l.bones[0] === q + 'Tq1');
      if (main && T.top) for (const c of Object.values(Q).flat()) if (c.zone === 3) for (const i of c.v) { const j = i * 3 + 1; pos[j] = Math.min(pos[j], Math.abs(pos[j + 1]) > T.top.z ? T.top.leg : T.top.brace); }
      if (main) (L.sg > 0 ? rig.main.push(leg) : rig.main.unshift(leg)); else rig.nose = leg;
      // hoses: those over the frame at the rear axle are stretched from the leg to the frame; the others follow the links they run along
      for (const c of Q.hoseAft || []) { const y = (i) => pos[i * 3] - L.C[0]; put(c, L.role, q + 'Truck'); put(c, L.role, q + 'Hs', i => y(i) > -1.62); }
      if (Q.hoseAft) { const z = L.C[2]; leg.bars.push({ bone: q + 'Hs', A: [L.C[0] - 0.17, L.C[1] + 2.235, z], B: [L.C[0] - 1.72, L.C[1] + 0.725, z], on: [q, q + 'Truck'] }); }
      for (const c of Q.hoseMid || []) { put(c, L.role, q); if (tq) { put(c, L.role, q + 'Tq2', i => pos[i * 3 + 1] <= tq.K[1]); put(c, L.role, q + 'Tq1', i => pos[i * 3 + 1] > tq.K[1] && pos[i * 3 + 1] < L.C[1] + 1.70); } }
      // hose scissors ahead of the leg: 1.74 long, they would not reach a leg that is 0.50 longer: their knee stands 0.24 further forward (inf)
      if (fs) {
        const K = fs.K.map((v, k) => v + (FS777 - 1) * (v - (fs.A[k] + fs.B[k]) / 2) * (k === 2 ? 0 : 1)), M1 = stretchT(fs.A, fs.K, fs.A, K), M2 = stretchT(fs.K, fs.B, K, fs.B), y0 = fs.K[1] + FS_CUT, mv = (i, M) => { const p = at(M, [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]); for (let k = 0; k < 3; k++) pos[i * 3 + k] = p[k]; };
        for (const c of Q.hoseFwd || []) { put(c, L.role, q + 'Fs1'); put(c, L.role, q + 'Fs2', i => pos[i * 3 + 1] < y0); for (const i of c.v) mv(i, pos[i * 3 + 1] < y0 ? M2 : M1); }
        for (const [n, M] of [['Fs1', M1], ['Fs2', M2]]) for (const c of Q[n]) for (const i of c.v) mv(i, M); fs.K = K;
      }
      // the piston ends just inside its cylinder: its upper ring is moved up, out of sight, so that a longer leg shows no gap
      for (const c of Q.Slide || []) { if (c.tri > 40 || c.b[4] - L.C[1] < 1.2) continue; const top = c.b[4]; for (const i of c.v) if (pos[i * 3 + 1] > top - 0.02) pos[i * 3 + 1] += main ? 0.75 : 0.45; }
    }
  } else {
    // a model without its own gear: the pair of doors under the wing box opens for the procedural main legs, every other door
    // piece is skin (role 4): drawn, closed, at all times. Until 22 Dec 2026 all of them vanished with the gear up and left holes.
    for (const c of pieces) {
      const w = Math.min(Math.abs(c.b[2]), Math.abs(c.b[5])), W2 = Math.max(Math.abs(c.b[2]), Math.abs(c.b[5])), one = c.b[2] * c.b[5] > 0, main = c.zone === 4 && one && c.b[3] < 0.3 * xMin && w < 0.7 && W2 - w > 1.2, sg = c.b[2] + c.b[5] > 0 ? 1 : -1;
      if (main) { put(c, sg < 0 ? 7 : 8, sg < 0 ? 'doorP' : 'doorS'); doorOf(rig, pos, c, sg < 0 ? 'doorP' : 'doorS', sg); } else put(c, 4, '');
    }
  }
  if (names.length > BONES) throw new Error('gear of ' + key + ': ' + names.length + ' bones, room for ' + BONES);
  return { names, rig, wheels };
}
// moves the joints of the side brace (and of its lock links, which follow the knee): each link is stretched between its new ends
function reshape(pos, Q, br, lk, B, sg) {
  const move = (list, a0, b0, a, b) => { const M = stretchT(a0, b0, a, b); for (const c of list) for (const i of c.v) { const p = at(M, [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]); for (let k = 0; k < 3; k++) pos[i * 3 + k] = p[k]; } };
  const kneeAt = (a, b, f, sag) => { const d = [0, b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[1], d[2]); return [a[0] + f * (b[0] - a[0]), a[1] + f * d[1] + sag * Math.abs(d[2]) / l, a[2] + f * d[2] - sag * d[1] * Math.sign(d[2]) / l]; };   // sag > 0: knee above the line
  const A = [br.A[0], br.A[1] + B.up, br.A[2] - B.in * sg], K = kneeAt(A, br.B, B.f, B.sag);
  move(Q.Br1, br.A, br.K, A, K); move(Q.Br2, br.K, br.B, K, br.B);
  if (lk) { const a = lk.A.map((v, k) => v + K[k] - br.K[k]), k = kneeAt(a, lk.B, 0.5, B.lockSag); move(Q.Lk1, lk.A, lk.K, a, k); move(Q.Lk2, lk.K, lk.B, k, lk.B); lk.A = a; lk.K = k; }
  br.A = A; br.K = K;
}
// hinge line of a belly door: its inboard edge; opened so that the free edge hangs DOOR_HANG below the horizontal
function doorOf(rig, pos, c, bone, sg) {
  const az = (i) => Math.abs(pos[i * 3 + 2]), in0 = Math.min(...c.v.map(az)), out = Math.max(...c.v.map(az)), y = (sel) => { const v = c.v.filter(sel).map(i => pos[i * 3 + 1]); return v.reduce((s, q) => s + q, 0) / v.length; };
  const yi = y(i => az(i) < in0 + 0.06), yo = y(i => az(i) > out - 0.06), had = rig.doors.find(d => d.bone === bone); if (had && had.in0 <= in0) return;
  const D = { bone, P: [0, yi, in0 * sg], h: [1, 0, 0], ang: sg * (Math.atan2(yo - yi, out - in0) + DOOR_HANG), seq: 'door', in0, out, yo, x: [c.b[0], c.b[3]] }; if (had) Object.assign(had, D); else rig.doors.push(D);
}
/** the 3 x 4 matrices of all bones, three rows each, in the order of names (Float32Array, BONES x 12) */
export function bonePalette(R, st, out = new Float32Array(BONES * 12)) {
  const { M } = legPose(R.rig, st); for (let n = 0; n < BONES; n++) { const m = n < R.names.length && M[R.names[n]]; for (let k = 0; k < 12; k++) out[n * 12 + k] = m ? m[k] : k % 5 === 0 ? 1 : 0; } return out;
}
