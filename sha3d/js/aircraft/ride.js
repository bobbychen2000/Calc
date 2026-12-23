// What the drawn aircraft does with the body the simulator gives it (docs/phase4/moving_parts.md "The body on its legs"). The simulator's track is the key of the stored days and
// stays as it is; here, in the drawing alone, the rotation and the push-back become those of a heavy aircraft. Pure functions of the committed movement and the time (no WebGL, no DOM).
// js/live/traffic.js and the film tools (tools/film/hero.mjs, js/film/film.js) send every state of the simulator through ride(); how far the body rises on its legs: js/aircraft/rig.js riseOf.
//
//   rotation    the simulator: 3 deg/s from the first instant, 8 deg at the lift-off, held there where the tail would touch, then up to 6.5 deg/s to catch up. Drawn: RIDE.rotDegS, begun and
//               ended over RIDE.softS, the same attitude at the lift-off, never held
//   push-back   the simulator lays the main gear on its track within 2.5 wheelbases of the stand and turns the body meanwhile (js/sim/traj.js FOLLOW, toStand): up to 7.4 deg between the way the
//               wheels point and the way they go, 3.7 m of a 777-300ER sideways. Drawn: the main gear stays on that track and the body points along it, so the wheels roll; the nose, and the
//               tractor with it, swings out by up to 4 m, nothing at either end
import { TRAJ, pushFollower, sAt } from '../sim/traj.js'; import { pointAt } from '../sim/path.js';
const DEG = Math.PI / 180, wrap = (a) => ((a % 360) + 540) % 360 - 180;
/** rotDegS: 2 to 2.5 deg/s is what crews of large twins aim at [inf]; lift-off attitude of the 777-300ER on a photograph with its last wheels 0.3 m above the runway: 7.2 deg (Commons 187535327).
 *  tailDeg: clearance of the rear body at the lift-off by the type's geometry on compressed legs; a 777 is 0.9 m higher on its legs by then (rig.js) and needs less (its far version has no legs that stretch: 0.1 m are left there) */
export const RIDE = { on: true, rotDegS: 2.4, softS: 1.4, tailDeg: 1, tailDegLegs: 0.85, smoothM: 3, evenM: 14, src: 'inf' };
const longLegs = (type) => /^b77/.test(type || '');

/** attitude (deg) at the lift-off: the simulator's 8 deg, less where the rear body would touch. T: js/aircraft/types.js entry */
export function liftoffPitch(T, type = T && T.key) { const d = T ? T.L - T.Lt - T.xMain : 0; return d > 1 ? Math.min(TRAJ.rotatePitchDeg, Math.atan2(T.Hc - T.R, d) / DEG - (longLegs(type) ? RIDE.tailDegLegs : RIDE.tailDeg)) : TRAJ.rotatePitchDeg; }
/** the drawn attitude (deg) of a take-off, s seconds after the lift-off: a straight rise through p0 to pe, averaged over softS seconds: no step in the rate of turn */
export function rotation(p0, pe, s) {
  const r = RIDE.rotDegS, w = RIDE.softS, a = -p0 / r, b = (pe - p0) / r, I = (x) => (x <= a ? 0 : x < b ? r * (x - a) ** 2 / 2 : r * (b - a) ** 2 / 2 + pe * (x - b)); return (I(s + w / 2) - I(s - w / 2)) / w;
}

const tables = new WeakMap();
/** the push of one route: at every metre of it how far the body is turned from the simulator's (deg), the steering angle and the metres the main gear has rolled less those of the nose gear */
function pushTable(tr) {
  const wb = tr.perf.wheelbaseCm, route = tr.route; if (!route || !route.push || route.push.path !== tr.path || !(wb > 0)) return null; let q = tables.get(tr); if (q) return q;
  const F = pushFollower(route, wb), n = F.n - 1, m = RIDE.smoothM, H = new Float64Array(n), D = new Float64Array(n), roll = new Float64Array(n), w = wb / 100, e = {}; const at = (i) => [F.X[Math.max(0, Math.min(n - 1, i))], F.Z[Math.max(0, Math.min(n - 1, i))]];
  for (let i = 0; i < n; i++) { pointAt(tr.path, i * 100, e); H[i] = Math.atan2(e.x / 100 - F.X[i], F.Z[i] - e.z / 100) / DEG; }   // (heading of the body: main gear -> nose gear)
  for (let i = 1; i < n; i++) roll[i] = roll[i - 1] + Math.hypot(F.X[i] - F.X[i - 1], F.Z[i] - F.Z[i - 1]);
  for (let i = 0; i < n; i++) { const k = Math.max(1, Math.min(m, i, n - 1 - i)), a = at(i - k), b = at(i + k), l = Math.hypot(b[0] - a[0], b[1] - a[1]); D[i] = l > 0.05 * k ? wrap(Math.atan2(a[0] - b[0], b[1] - a[1]) / DEG - H[i]) : 0; }   // (pushed backwards: the body points against the way the gear goes)
  const S = smooth(D, RIDE.evenM); for (let i = 0; i < n; i++) S[i] *= ramp(i / 12) * ramp((n - 1 - i) / 6);
  // the steering: what the track of the drawn nose gear asks for against that of the simulator's (their difference is added, so that everything else stays as it was)
  const G = new Float64Array(n), curve = (f, i) => { const a = Math.max(0, i - m), b = Math.min(n - 1, i + m), l = roll[b] - roll[a]; return l > 0.05 ? Math.atan(w * wrap(f(b) - f(a)) * DEG / l) / DEG : 0; }; for (let i = 0; i < n; i++) G[i] = curve((j) => H[j], i) - curve((j) => H[j] + S[j], i);
  const K = smooth(G, m); for (let i = 0; i < n; i++) K[i] *= ramp(i / 12) * ramp((n - 1 - i) / 6); tables.set(tr, q = { S, G: K, roll, n, wb: w }); return q;
}
const ramp = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const smooth = (A, m) => A.map((_, i) => { let s = 0, n = 0; for (let k = -m; k <= m; k++) { const j = i + k, c = m + 1 - Math.abs(k); if (j >= 0 && j < A.length) { s += A[j] * c; n += c; } } return s / n; });
/** the table at s metres of the push */
function onPush(q, s) { const x = Math.max(0, Math.min(q.n - 1.000001, s)), i = Math.floor(x), u = x - i, f = (A) => A[i] + (A[i + 1] - A[i]) * u; return { turn: f(q.S), steer: f(q.G), roll: f(q.roll) }; }

/**
 * a: a state of js/sim/sim.js stateAt (changed in place and given back), trajs: the trajectories of its movement (sim.trajs(a.mv)), t: ms, T: js/aircraft/types.js entry of the drawn type.
 *   take-off    pitch as drawn (the tail's clearance is in it), pitchLof: the one at the lift-off
 *   push-back   x, z, nose, tip, hdg, steer of the body that points along the track of its main gear (main stays), mainGs
 *   mainOff     metres the main wheels have rolled less than the nose gear on the push (js/aircraft/rig.js motionOf), from then on the same
 */
export function ride(a, trajs, t, T) {
  if (!RIDE.on || !a || a.rode || !trajs || trajs.length < 3 || trajs[0].kind !== 'push') return a; a.rode = true; const [P, , C] = trajs, at = () => { const q = pushTable(P), s = sAt(P, Math.max(P.t0, Math.min(P.t1, t))) / 100; return q && { s, wb: q.wb, ...onPush(q, s) }; };
  Object.defineProperty(a, 'mainOff', { enumerable: true, configurable: true, get() { const p = at(); return p ? p.s - p.roll : 0; } });   // (worked out when somebody asks: only for aircraft whose wheels are seen turning)
  const p = a.phase === 'pushback' && t < P.t1 && a.main ? at() : null; if (p) {
    const h = (a.hdg + p.turn) * DEG, d = [Math.sin(h), -Math.cos(h)], ng = a.tip ? Math.hypot(a.tip[0] - a.x, a.tip[1] - a.z) : 0; a.hdg = (a.hdg + p.turn + 360) % 360; a.x = a.main[0] + d[0] * p.wb; a.z = a.main[1] + d[1] * p.wb;
    a.nose = [a.x, a.z]; if (a.tip) a.tip = [a.x + d[0] * ng, a.z + d[1] * ng]; a.steer = (a.steer || 0) + p.steer; a.steerDeg = Math.abs(a.steer);
  }
  if (C.kind === 'takeoff' && t >= C.t0 && T) { a.pitchLof = liftoffPitch(T); a.pitch = rotation(a.pitchLof, C.climbCdeg / 100 + TRAJ.climbPitchDeg, (t - C.marks.liftoffMs) / 1000); }
  return a;
}
