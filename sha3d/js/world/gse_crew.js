// Ground crew for the apron close-range layer: standing, walking and sitting figures with normal proportions (1.74 m), in a hi-vis vest over dark working
// clothes [inf]. They are meant for 10 m and more: a head has a cap or a helmet and hair but no face.
// x = where the person looks, y = up from the soles (pose 'drive': from the seat), z = right.
import { v3 } from '../math.js';
import { P } from './gse_mats.js';

const ring = (c, rx, rz, ux, uz, n) => { const o = []; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, s = Math.sin(a), k = Math.cos(a); o.push(v3.add(c, v3.add(v3.mul(ux, rx * k), v3.mul(uz, rz * s)))); } return o; };
// a limb through points with its half-widths; ux: roughly forward
function limb(k, Q, R, m, n = 7, ux = [1, 0, 0]) { const L = Q.map((p, i) => { const t = v3.norm(v3.sub(Q[Math.min(Q.length - 1, i + 1)], Q[Math.max(0, i - 1)])), z = v3.norm(v3.cross(ux, t)), x = v3.cross(t, z); return ring(p, R[i][0], R[i][1], x, z, n); }); k.loft(L, m); }
const RAD = Math.PI / 180, fwd = (p, l, a) => [p[0] + l * Math.sin(a), p[1] - l * Math.cos(a), p[2]];   // a point l below p, swung forward by a

/** the angles (deg) of a step at `ph` (0..1 of a full stride): hips, knees, shoulders, elbows, for [left, right]; bob in metres */
export function stride(ph) {
  const s = (p) => { const a = 2 * Math.PI * p, h = 24 * Math.cos(a) + 3, sw = Math.max(0, Math.sin(-a)); return [h, 6 + 52 * sw * sw + 8 * Math.max(0, Math.sin(a)) ** 2]; };
  const L = s(ph), R = s(ph + 0.5); return { hip: [L[0], R[0]], knee: [L[1], R[1]], sh: [-0.75 * L[0], -0.75 * R[0]], el: [18 + 0.3 * Math.max(0, R[0]), 18 + 0.3 * Math.max(0, L[0])], lean: 4, bob: 0.018 * Math.cos(4 * Math.PI * ph) - 0.012 };
}
const POSE = {
  stand: { hip: [3, -4], knee: [4, 2], sh: [4, -3], el: [14, 18], lean: 0, bob: 0, open: [6, 8] },
  hips: { hip: [6, -5], knee: [6, 2], sh: [-28, -28], el: [92, 92], lean: -2, bob: 0, open: [30, 30], turn: [-40, -40] },
  headset: { hip: [2, -3], knee: [3, 3], sh: [48, 6], el: [118, 22], lean: 2, bob: 0, open: [22, 8] },
  wave: { hip: [2, -2], knee: [2, 2], sh: [164, 160], el: [16, 18], lean: 0, bob: 0, open: [14, 14], wand: true },
  point: { hip: [5, -6], knee: [6, 3], sh: [78, -6], el: [10, 24], lean: 3, bob: 0, open: [10, 8] },
  drive: { hip: [80, 82], knee: [76, 70], sh: [42, 46], el: [44, 40], lean: -7, bob: 0, open: [6, 6], sit: true },
};
/** a person added to the kit k. pose: a name of POSE or 'walk' with ph; hat 'cap' | 'helmet' | 'hood'; ears: hearing protection; vest, legs: materials */
export function person(k, { pose = 'stand', ph = 0, hat = 'cap', ears = false, vest = P.vest, shirt = P.navy, legs = P.navy, n = 8, small = false, hatMat = P.helmet } = {}) {
  const A = pose === 'walk' ? stride(ph) : POSE[pose] || POSE.stand, y0 = A.sit ? 0.09 : 0.935 + A.bob, lean = A.lean * RAD, ax = (y) => [Math.sin(lean) * y, y0 + Math.cos(lean) * y, 0], op = A.open || [7, 7];
  // legs: hip, knee, ankle, boot
  for (const [i, s] of [[0, -1], [1, 1]]) {
    const h = [0, y0 - 0.02, s * 0.092], a = A.hip[i] * RAD, b = a - A.knee[i] * RAD, kn = fwd(h, 0.425, a), an = fwd(kn, 0.415, b), mid = v3.lerp(h, kn, 0.5), calf = v3.lerp(kn, an, 0.35); kn[2] += s * 0.012; an[2] += s * 0.014;
    limb(k, [v3.add(h, [0, 0.05, 0]), mid, kn, calf, v3.lerp(kn, an, 0.93)], [[0.094, 0.088], [0.083, 0.078], [0.062, 0.060], [0.066, 0.062], [0.056, 0.055]], legs, n);
    const f = A.sit ? 0 : Math.max(-0.5, Math.min(0.75, -b * 0.55 - (a < -0.2 ? 0.35 : 0))), c = Math.cos(f), q = Math.sin(f), W = (x, y, z) => [an[0] + c * x + q * y, an[1] - q * x + c * y, an[2] + z];
    k.loft([ring(W(-0.075, -0.04, 0), 0.001, 0.001, [c, -q, 0], [0, 0, 1], n), ring(W(-0.065, -0.035, 0), 0.044, 0.038, [q, c, 0], [0, 0, 1], n), ring(W(0.03, -0.028, 0), 0.058, 0.046, [q, c, 0], [0, 0, 1], n), ring(W(0.12, -0.052, 0), 0.036, 0.048, [q, c, 0], [0, 0, 1], n), ring(W(0.185, -0.066, 0), 0.02, 0.03, [q, c, 0], [0, 0, 1], n)], P.boot);
  }
  // trunk: trousers, jacket, vest over it with its reflecting bands
  const T = [[-0.07, 0.108, 0.150], [0.04, 0.112, 0.160], [0.14, 0.100, 0.148], [0.30, 0.118, 0.172], [0.44, 0.112, 0.188], [0.515, 0.082, 0.150], [0.56, 0.056, 0.064], [0.61, 0.050, 0.054]], N = n + 4, uz = [0, 0, 1], ux = [Math.cos(lean), -Math.sin(lean), 0], R = (q, g = 0) => ring(ax(q[0]), q[1] + g, q[2] + g, ux, uz, N);
  k.loft(T.slice(0, 3).map(q => R(q)), legs); k.loft(T.slice(1).map(q => R(q)), shirt);
  const V = [[-0.02, 0.125, 0.172], [0.06, 0.124, 0.172], [0.14, 0.114, 0.162], [0.30, 0.130, 0.184], [0.42, 0.126, 0.192], [0.495, 0.098, 0.160], [0.535, 0.070, 0.092]]; if (vest) k.loft(V.map(q => R(q)), vest, { caps: false });
  if (!small && vest) for (const [y, rx, rz] of [[0.075, 0.1275, 0.1755], [0.245, 0.1295, 0.1805]]) k.loft([R([y, rx, rz]), R([y + 0.05, rx - 0.0005, rz - 0.0005])], P.reflex, { caps: false });
  if (!small && vest) for (const s of [-1, 1]) k.loft([[0.29, 0.136], [0.42, 0.133], [0.50, 0.104]].map(([y, x]) => { const c = ax(y); return [[c[0] + x, c[1], s * 0.085 - 0.02], [c[0] + x, c[1], s * 0.085 + 0.02]].sort((a, b) => a[2] - b[2]); }), P.reflex, { caps: false, closed: false });
  // arms: shoulder, elbow, wrist, hand
  for (const [i, s] of [[0, -1], [1, 1]]) {
    const o = op[i] * RAD, a = A.sh[i] * RAD, S = v3.add(ax(0.455), [0, 0, s * 0.186]), dn = (L, t) => [L * Math.sin(t) * Math.cos(o), -L * Math.cos(t) * Math.cos(o), s * L * Math.sin(o)], E = v3.add(S, dn(0.285, a)), b = a + A.el[i] * RAD, w = A.turn ? A.turn[i] * RAD : 0; let H = dn(0.255, b); if (w) H = [H[0] * Math.cos(w), H[1], H[2] * Math.cos(w) - s * Math.abs(H[0]) * Math.sin(-w)]; if (pose === 'headset' && i === 0) H = v3.sub(v3.add(ax(0.70), [0.02, 0, s * 0.105]), E); const W = v3.add(E, H), D = v3.norm(H);
    limb(k, [v3.add(S, [0, 0.045, -s * 0.055]), v3.lerp(S, E, 0.35), E, v3.lerp(E, W, 0.4), W], [[0.056, 0.054], [0.060, 0.056], [0.044, 0.042], [0.044, 0.041], [0.031, 0.029]], shirt, n - 1);
    limb(k, [W, v3.add(W, v3.mul(D, 0.05)), v3.add(W, v3.mul(D, 0.11)), v3.add(W, v3.mul(D, 0.16))], [[0.026, 0.022], [0.043, 0.024], [0.040, 0.022], [0.018, 0.014]], small ? P.skin : P.dark, n - 2);
    if (A.wand) k.rod(v3.add(W, v3.mul(D, 0.06)), v3.add(W, v3.add(v3.mul(D, 0.42), [0, 0, -s * 0.06])), 0.019, P.redL, 8, 0.004);
  }
  // head
  const C = ax(0.70), e = (y, rx, rz, dx = 0) => ring(v3.add(C, [dx, y, 0]), rx, rz, [1, 0, 0], uz, N);
  k.loft([e(-0.115, 0.030, 0.028, 0.03), e(-0.095, 0.055, 0.046, 0.022), e(-0.045, 0.078, 0.062, 0.010), e(0.01, 0.092, 0.073, 0.002), e(0.06, 0.092, 0.074, 0), e(0.10, 0.066, 0.056, -0.004), e(0.118, 0.022, 0.02, -0.006)], P.skin);
  k.loft([e(-0.07, 0.052, 0.058, -0.045), e(-0.01, 0.075, 0.079, -0.024), e(0.05, 0.090, 0.082, -0.010), e(0.108, 0.066, 0.058, -0.006)], P.hair, { caps: false });
  if (hat === 'helmet') { const P = { helmet: hatMat }; k.loft([e(0.032, 0.112, 0.092, 0.004), e(0.05, 0.110, 0.091, 0.002), e(0.10, 0.092, 0.078, 0), e(0.135, 0.056, 0.050, -0.002), e(0.148, 0.012, 0.012, -0.002)], P.helmet); k.loft([e(0.026, 0.128, 0.094, 0.018), e(0.037, 0.126, 0.093, 0.018)], P.helmet); }
  else if (hat === 'cap') { k.loft([e(0.036, 0.098, 0.079, 0), e(0.075, 0.095, 0.078, 0), e(0.112, 0.068, 0.058, -0.004), e(0.126, 0.014, 0.012, -0.004)], P.navy); k.loft([[-0.055, 0.092], [-0.03, 0.155], [0.0, 0.168], [0.03, 0.155], [0.055, 0.092]].map(([z, x]) => { const q = v3.add(C, [0, 0.042, z]); return [[q[0] + 0.05, q[1] + 0.004, q[2]], [q[0] + x, q[1] - 0.012, q[2]], [q[0] + x, q[1] - 0.018, q[2]], [q[0] + 0.05, q[1] - 0.004, q[2]]]; }), P.navy); }
  if (ears) { for (const s of [-1, 1]) k.at(new Float32Array([1, 0, 0, 0, 0, 0, s, 0, 0, -s, 0, 0, C[0], C[1] - 0.005, C[2] + s * 0.072, 1]), () => k.lathe([[0, 0], [0.036, 0], [0.038, 0.018], [0.026, 0.036], [0, 0.038]], 10, P.red)); k.tube(Array.from({ length: 9 }, (_, i) => { const a = Math.PI * i / 8; return [C[0], C[1] + 0.02 + 0.122 * Math.sin(a), C[2] + 0.092 * Math.cos(a)]; }), 0.009, P.black, 5); }
  return k;
}
/** the figures of the apron: {name: options} */
export const CREW = { stand: { pose: 'stand' }, porter: { pose: 'stand', vest: null, shirt: P.overall, legs: P.overall, hat: 'cap' }, loader: { pose: 'point', vest: null, shirt: P.overallO, legs: P.overallO, hat: 'helmet', hatMat: P.helmetY }, stand2: { pose: 'hips', hat: 'cap', vest: P.vest }, headset: { pose: 'headset', ears: true, hat: 'cap' }, wave: { pose: 'wave', ears: true, vest: P.vestO }, point: { pose: 'point', hat: 'helmet', vest: P.vestO } };
