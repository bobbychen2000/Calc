// Push-back tug at the nose gear while the engine has the aircraft under tow (js/live/traffic.js towOn). Off by default:
// js/live/app.js imports this module only with ?pushtug=1 (the film renderer sets it).
//
// Shape and size: Goldhofer AST-1X towbarless tractor, data sheet DSH_AST-1X_EN-imp, 09/2023 (side and front elevation):
// 374 in long, 177 in wide, wheelbase 217 in, rear overhang 43 in, deck 65 / 56 in, cab lifted 87 in, tyres 17.5-25, for the
// B777-300ER among others. The heights of the other parts were read off that drawing. Colours are generic [inferred]; the
// tractor type at this gate on the day is not known [inferred: towbarless, as in public photos of the airline's
// 777s being moved]. Narrow-bodies get the same shape at 0.78 of the size [inferred].
//
// Frame: x forward (cab end), y up, origin on the ground at the rear axle. The nose wheels stand in the open cradle, 1.8 m
// ahead of the rear axle, and the tractor points along the nose wheels: away from the aircraft, turned by the steering
// angle its own motion implies. After the release it drives off ahead and to the side [inferred].
// ?pushtugfrom=a28dc8:1794170400 keeps it at the nose from that display time (epoch s) on: coupled before the first move.
// ?pathfit=a28dc8,a28dc8:1794172492-1794172540 (hex codes; hex:from-to, display time, epoch s) moves these aircraft along their
// recorded push-back, and along their recorded taxi within the windows given, instead of the engine's pursuit: PathFit below.
import { Geo } from '../geom.js';
import { Mesh } from '../gl.js';
import { m4 } from '../math.js';
import { inst } from '../world/gates.js';
import { TYPES } from '../aircraft/types.js';
import { antOf } from '../live/traffic.js';

const WB = 5.51, FRONT = 8.41, REAR = -1.09, HALF = 2.25, NOSE = 1.8, STEER = 62 * Math.PI / 180;
const GONE_M = 170, V_OFF = 3.0, R_OFF = 10.5;               // drive-off: metres until it is taken away, m/s, turning circle (data sheet)

export function tugGeo() {
  const g = new Geo(); const white = [0.80, 0.81, 0.81, 1], dark = [0.035, 0.036, 0.04, 1], grey = [0.22, 0.225, 0.23, 1], glass = [0.03, 0.035, 0.04, 1], amber = [0.95, 0.42, 0.03, 1], lamp = [0.85, 0.86, 0.85, 1], red = [0.5, 0.03, 0.02, 1];
  const P = [0.42, 0, 0, 0], D = [0.85, 0, 0, 0], M = [0.45, 0.75, 0, 0], GL = [0.07, 0, 0, 0], RUB = [0.92, 0, 0, 0];
  // side profile polygon (x, y), counter-clockwise seen from the left, swept from z0 to z1
  const slab = (poly, z0, z1, c, e) => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } const S = a > 0 ? poly : poly.slice().reverse();
    for (let i = 0; i < S.length; i++) { const p = S[i], q = S[(i + 1) % S.length]; g.quad([p[0], p[1], z1], [q[0], q[1], z1].map((v, k) => k === 2 ? z0 : v), [q[0], q[1], z0], [p[0], p[1], z0], c, e); g.idx.length -= 6; const b = g.nv - 4; g.pos.splice(b * 3, 12, p[0], p[1], z1, p[0], p[1], z0, q[0], q[1], z0, q[0], q[1], z1); const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0]; for (let k = 0; k < 4; k++) g.nrm.splice((b + k) * 3, 3, ...n); g.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    for (const [z, s] of [[z1, 1], [z0, -1]]) { const h = new Geo(); h.cap(S.map(p => [p[0], p[1]]), 0, c, e, true); const b = g.nv; for (let i = 0; i < h.nv; i++) { g.pos.push(h.pos[i * 3], h.pos[i * 3 + 2], z); g.nrm.push(0, 0, s); } g.col.push(...h.col); g.ext.push(...h.ext); g.uv.push(...h.uv); for (let i = 0; i < h.idx.length; i += 3) { const [i0, i1, i2] = [h.idx[i], h.idx[i + 1], h.idx[i + 2]]; const A = (u, v, w) => (h.pos[v * 3] - h.pos[u * 3]) * (h.pos[w * 3 + 2] - h.pos[u * 3 + 2]) - (h.pos[v * 3 + 2] - h.pos[u * 3 + 2]) * (h.pos[w * 3] - h.pos[u * 3]); if ((A(i0, i1, i2) > 0) === (s > 0)) g.idx.push(b + i0, b + i1, b + i2); else g.idx.push(b + i0, b + i2, b + i1); } } };
  const arch = (cx, from, to, r = 0.79, n = 14) => { const y = 0.68, d = Math.asin((y - 0.27) / r), out = []; for (let i = 0; i <= n; i++) { const a = -d + (Math.PI + 2 * d) * i / n; out.push([cx + r * Math.cos(a), y + r * Math.sin(a)]); } return out; };
  const beam = [[7.62, 0.27], [7.62, 1.09], [6.5, 1.09], [6.5, 1.66], [6.42, 1.70], [4.6, 1.70], [2.92, 1.46], [-0.70, 1.42], [-0.86, 0.27], ...arch(0).reverse(), ...arch(WB).reverse()];
  for (const s of [-1, 1]) { slab(beam, s > 0 ? 0.98 : -HALF, s > 0 ? HALF : -0.98, white, P);
    slab([[7.5, 0.24], [7.5, 0.36], [-0.8, 0.36], [-0.8, 0.24]], s > 0 ? 1.0 : -HALF - 0.012, s > 0 ? HALF + 0.012 : -1.0, dark, D);            // dark sill (it closes the arches' lower edge)
    const z = s * (HALF + 0.004), zz = (a, b) => [Math.min(a, b), Math.max(a, b)]; const pan = (x0, y0, x1, y1, c, e) => { const [a, b] = zz(z, z + s * 0.012); g.box([x0, y0, a], [x1, y1, b], c, e); };
    for (let k = 0; k < 3; k++) for (const x of [1.05, 1.78]) pan(x, 0.80 + k * 0.10, x + 0.62, 0.84 + k * 0.10, grey, D); pan(3.4, 0.95, 3.52, 1.2, grey, D); pan(4.45, 0.95, 4.57, 1.3, grey, D); pan(6.6, 0.4, 7.5, 1.02, grey, P);          // louvres, door
    for (const x of [0, WB]) { const Mx = m4.mul(m4.translate(x, 0.68, s > 0 ? HALF - 0.46 : -HALF + 0.46), m4.rotX(s > 0 ? Math.PI / 2 : -Math.PI / 2)); g.lathe([[0.36, 0.02], [0.62, 0], [0.675, 0.06], [0.68, 0.22], [0.675, 0.38], [0.62, 0.45], [0.38, 0.43]], 28, dark, RUB, Mx); g.lathe([[0.38, 0.43], [0.35, 0.34], [0.20, 0.33], [0.19, 0.40], [0.001, 0.40]], 28, lamp, [0.5, 0.2, 0, 0], Mx); }
    g.box([7.72, 1.0, s * 2.42 - 0.13], [7.80, 1.42, s * 2.42 + 0.13], dark, D); g.box([7.7, 1.38, Math.min(s * 1.2, s * 2.4)], [7.74, 1.42, Math.max(s * 1.2, s * 2.4)], dark, D);       // mirrors
    g.box([-0.86, 1.05, s * 1.6 - 0.2], [-0.78, 1.2, s * 1.6 + 0.2], red, P); }
  slab([[FRONT, 0.29], [FRONT, 0.45], [8.1, 0.5], [3.35, 0.5], [3.35, 0.27]], -0.98, 0.98, dark, D);                               // chassis between the beams, front half
  slab([[6.5, 0.5], [6.5, 1.6], [6.42, 1.64], [4.6, 1.64], [3.5, 1.45], [3.35, 1.3], [3.35, 0.5]], -0.98, 0.98, white, P);                 // engine deck
  slab([[8.41, 0.3], [8.41, 0.75], [8.2, 0.85], [7.62, 0.85], [7.62, 0.3]], -1.24, 1.24, white, P);                                    // bumper
  for (const s of [-1, 1]) for (const y of [0.55, 0.68]) for (const d of [0.92, 1.08]) g.box([8.405, y - 0.045, s * d - 0.055], [8.425, y + 0.045, s * d + 0.055], lamp, [0.15, 0, 14, 0]);
  g.box([8.41, 0.36, -0.2], [8.64, 0.55, 0.2], dark, M);                                                                                    // tow hitch
  slab([[8.3, 0.5], [8.28, 1.12], [6.62, 1.12], [6.62, 0.5]], -0.96, 0.96, white, P);                                                     // cab, lower part
  slab([[8.27, 1.12], [8.36, 2.12], [6.86, 2.12], [6.60, 1.62], [6.60, 1.12]], -0.93, 0.93, glass, GL);                                       // cab glazing
  slab([[8.50, 2.13], [8.48, 2.21], [6.90, 2.21], [6.80, 2.13]], -0.97, 0.97, white, P);                                                      // roof
  for (const s of [-1, 1]) for (const [x0, x1, t0, t1] of [[8.20, 8.28, 8.29, 8.37], [7.36, 7.44, 7.36, 7.44], [6.6, 6.68, 6.86, 6.94]]) slab([[x0, 1.1], [x1, 1.1], [t1, 2.14], [t0, 2.14]], s > 0 ? 0.90 : -0.955, s > 0 ? 0.955 : -0.90, white, P);
  g.lathe([[0.085, 2.21], [0.085, 2.33], [0.06, 2.37], [0.001, 2.375]], 14, amber, [0.3, 0, 0, 0], m4.translate(7.1, 0, 0.6));                        // beacon (not flashing)
  // cradle: side rails, the shovel ahead of the nose wheels and the gates behind them
  for (const s of [-1, 1]) g.box([0.75, 0.10, Math.min(s * 0.66, s * 0.98)], [3.36, 0.42, Math.max(s * 0.66, s * 0.98)], grey, M); slab([[2.42, 0.06], [2.62, 0.62], [3.35, 0.62], [3.35, 0.06]], -0.7, 0.7, grey, M); slab([[1.16, 0.06], [1.02, 0.42], [0.86, 0.42], [0.86, 0.06]], -0.7, 0.7, grey, M);
  return g;
}

// An aircraft on the ground drawn along its own reports. js/live/traffic.js ctlGround steers by pure pursuit of a point ahead: the
// metre or two of scatter in the reported positions becomes swings of the nose, worst in reverse. UAL857, 8 Nov 2026 [obs]:
// push-back 20:50-20:51Z, reported heading a steady turn from 154.7 to 87.2 deg, drawn +-8 deg around it every ~11 s;
// line-up 21:15:23Z, reported 253 deg, drawn 271 and back to 263. In a time-lapse the tail wags. Here the main-gear centre
// (the point that does not slip) rolls along the aircraft's own axis, the heading follows the reported one, and the position only trims it:
//   reports   local straight-line fit, Gaussian weights (4 s under tow, 2.5 s taxiing), through reported true heading and main-gear position
//   lag       a body that starts late (held for its jet bridge) replays the recorded push at <= 1.5x until it has caught up
//   limits    tow 0.45 m/s^2, 3 m/s (as ctlGround), 2.5 deg/s; taxi 1 m/s^2, 8 m/s, 8 deg/s; turning circle as in ctlGround (0.27 x wheelbase) [design values]
// Pure state machine on the engine's grid: the same pack gives the same poses. It needs reports after the display time, so a
// display delay of some seconds (the film renderer's 12 s); without them it follows the last ones.
const DEG = Math.PI / 180, wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), CATCH = 0.5;
const TOW = { dir: -1, sig: 4000, acc: 0.45, v: 3, w: 2.5 * DEG, k: 0.015, km: 2.5 * DEG, h: 0.2, tau: 0.8 }, TAXI = { dir: 1, sig: 2500, acc: 1, v: 8, w: 8 * DEG, k: 0.02, km: 4 * DEG, h: 0.5, tau: 0.4 };
export class PathFit {
  // end: [x, z, heading] of the antenna where a taxi has to stop (a line-up): from 25 to 8 deg before that heading the axis through it replaces the reports
  constructor(back, wb, mode = TOW, end = null) { this.back = back; this.Rmin = Math.max(3, 0.27 * wb); this.m = mode; this.s = null; this.end = end && { h: end[2], x: end[0] - Math.sin(end[2]) * back, z: end[1] + Math.cos(end[2]) * back }; }
  // value and rate (per s) at t of a local linear fit through [t, v] pairs
  lin(t, T, V) { let w0 = 0, w1 = 0, w2 = 0, a = 0, b = 0; for (let i = 0; i < T.length; i++) { const u = (T[i] - t) / 1000, w = Math.exp(-0.5 * (u * 1000 / this.m.sig) ** 2) + 1e-9; w0 += w; w1 += w * u; w2 += w * u * u; a += w * V[i]; b += w * u * V[i]; }
    const D = w0 * w2 - w1 * w1; if (D < 1e-6 * w0 * w0) return [a / w0, 0]; return [(w2 * a - w1 * b) / D, (w0 * b - w1 * a) / D]; }
  /** reps: [{ t (ms), x, z, th (rad) }]; the recorded main-gear centre, its velocity, heading and heading rate at t */
  at(reps, t) {
    if (this.R !== reps || this.n !== reps.length || this.tl !== reps[reps.length - 1].t) { const L = this.L = reps.filter(r => r.th != null && t - r.t < 90000); this.R = reps; this.n = reps.length; this.tl = reps[reps.length - 1].t; if (L.length < 3) return null;
      this.T = L.map(r => r.t); let h = L[0].th; this.H = L.map(r => (h += wrapPi(r.th - h))); const S = this.T.map(q => this.lin(q, this.T, this.H)[0]); this.X = L.map((r, i) => r.x - Math.sin(S[i]) * this.back); this.Z = L.map((r, i) => r.z + Math.cos(S[i]) * this.back); }
    if (this.L.length < 3) return null; const [h, w] = this.lin(t, this.T, this.H), [x, vx] = this.lin(t, this.T, this.X), [z, vz] = this.lin(t, this.T, this.Z); return { x, z, vx, vz, h, w };
  }
  /** start from the drawn pose (antenna x, z; heading; speed along the nose) at display time t */
  begin(reps, t, x, z, psi, v) {
    const f = [Math.sin(psi), -Math.cos(psi)], mx = x - f[0] * this.back, mz = z - f[1] * this.back; const ahead = (q) => { const r = this.at(reps, q); return r ? this.m.dir * ((r.x - mx) * f[0] + (r.z - mz) * f[1]) : 0; };   // m the recorded aircraft is ahead of the body
    let lag = 0; while (lag < 45000 && ahead(t - lag) > 0) lag += 250; this.s = { mx, mz, psi, v, w: 0, lag }; return this.s;
  }
  step(reps, t, dt) {
    const s = this.s, M = this.m, q = this.at(reps, t - s.lag); if (!q) return null;
    const f = [Math.sin(s.psi), -Math.cos(s.psi)], ex = q.x - s.mx, ez = q.z - s.mz, along = ex * f[0] + ez * f[1], side = -ex * f[1] + ez * f[0];
    const vr = (q.vx * f[0] + q.vz * f[1]) * M.dir, c = 1 + Math.min(CATCH, s.lag / 8000), E = this.end; let vd = clamp(vr * c + 0.15 * along * M.dir, 0, M.v);   // (one way only: a push-back that rolls forward again is the taxi, the engine's)
    let e = 0, eh = 0, dE = 0; if (E) { const u = clamp((25 * DEG - Math.abs(wrapPi(q.h - E.h))) / (17 * DEG), 0, 1), gx = E.x - s.mx, gz = E.z - s.mz, g = [Math.sin(E.h), -Math.cos(E.h)]; e = s.e = Math.max(s.e || 0, u * u * (3 - 2 * u)); dE = gx * g[0] + gz * g[1]; eh = E.h + clamp(0.09 * (-gx * g[1] + gz * g[0]), -5 * DEG, 5 * DEG);
      if (e > 0) vd = Math.min(Math.max(vd, 1.5 * e), Math.sqrt(0.7 * Math.max(0, dE - 0.02))); }                              // (reports that stop short, or a gap in them: on at 3 kt; 0.35 m/s^2 to the stop)
    let v = s.v * M.dir; v += clamp(vd - v, -M.acc * dt, M.acc * dt); if (v < 0.03 && vd < 0.03) v = 0; s.v = v * M.dir;
    const k = vr > 0.3 ? clamp(v / vr, 0, c) : 1; s.lag = Math.max(0, s.lag - (k - 1) * dt * 1000);                            // (the recorded aircraft waits for a body still gathering speed)
    const psiD = q.h + M.dir * clamp(M.k * side, -M.km, M.km), wm = Math.min(M.w, Math.abs(v) / this.Rmin); const wd = clamp((1 - e) * (q.w * k + M.h * wrapPi(psiD - s.psi)) + e * 0.35 * wrapPi(eh - s.psi), -wm, wm); s.w += (wd - s.w) * (1 - Math.exp(-dt / M.tau)); if (v === 0) s.w = 0;
    s.mx += s.v * f[0] * dt; s.mz += s.v * f[1] * dt; s.psi = wrapPi(s.psi + s.w * dt); return { x: s.mx + Math.sin(s.psi) * this.back, z: s.mz - Math.cos(s.psi) * this.back, psi: s.psi, v: s.v, along: along * M.dir, side };
  }
}
PathFit.TOW = TOW; PathFit.TAXI = TAXI;

export class PushTug {
  constructor(traffic, { from = '', fit = '' } = {}) {
    this.traffic = traffic; this.fits = new Map(); for (const q of String(fit).toLowerCase().split(',').filter(Boolean)) { const [h, w] = q.split(':'); if (!this.fits.has(h)) this.fits.set(h, []); if (w) this.fits.get(h).push(w.split('@').flatMap((v, i) => i ? [v.split('/').map((n, j) => j < 2 ? +n : n * DEG)] : v.split('-').map(n => n * 1000))); } this.from = new Map(from.split(',').filter(Boolean).map(s => { const [h, t] = s.split(':'); return [h.toLowerCase(), +t * 1000]; })); this.mesh = new Mesh(tugGeo().data());
    const up = traffic.update.bind(traffic); traffic.update = (now, dt) => { const r = up(now, dt); this.step(now, dt); return r; };
  }
  // ?pathfit: the engine's body (tr.ctl) and what is drawn (tr.disp) take the recorded path: in the push-back from its first move until it has stopped or
  // the tug is released, and rolling forward in the display-time windows given; the engine goes on from there
  fit(tr, t, dt) {
    const c = tr.ctl, d = tr.disp, W = this.fits.get(tr.hex); if (!c || !W || tr.vehicle) return; const ok = d.valid && d.ground && !tr.cutting, tow = ok && this.traffic.towOn(tr, t), w = ok && !tow && W.find(([a, b]) => t >= a && t < b);
    const mode = tow ? PathFit.TOW : w ? PathFit.TAXI : null; let F = tr._fit; if (F && F.m !== mode) F = tr._fit = null; if (!mode) return;
    if (!F) { if (!(c.v * mode.dir > 1e-6) || (tow && tr._fitDone)) return; const T = tr.model && TYPES[tr.model.t]; if (!T || T.xNose == null) return; F = new PathFit(T.xMain - antOf(T), T.xMain - T.xNose, mode, w && w[2]); if (!F.at(tr.reps, t)) return; F.begin(tr.reps, t, c.x, c.z, c.psi, c.v); tr._fit = F; }
    const p = F.step(tr.reps, t, dt); if (!p) return; if (tow && p.v === 0 && p.along < 0) { tr._fit = null; tr._fitDone = true; }   // (stopped, the reports go no further back: the push is over)
    c.x = d.x = p.x; c.z = d.z = p.z; c.psi = d.hdg = p.psi; c.v = p.v; c.a = 0; c.k = Math.abs(p.v) > 0.1 ? F.s.w / p.v : 0; d.gs = Math.abs(p.v);
  }
  dims(tr) { const T = tr.model && TYPES[tr.model.t]; if (!T || T.xNose == null) return null; const wide = T.R > 2.3; return { T, back: T.xMain - antOf(T), s: wide ? 1 : 0.78, h: wide ? 1 : 0.7 }; }
  noseGear(d, q) { const h = [Math.sin(d.hdg), -Math.cos(d.hdg)], a = q.T.xMain - q.back - q.T.xNose; return [d.x + h[0] * a, d.z + h[1] * a]; }      // (world x, z; reported point = antenna)
  // (tr._tugDone: the push is over; without it ?pushtugfrom coupled a second tug as soon as the first was out of sight, and the 777 took off with it)
  // on the engine's own step: coupled or not, steering angle, metres driven since the release (fields of tr.disp: tugOn, tugD, tugS)
  step(now, dt) {
    if (!(dt > 0)) return; const t = this.traffic.displayTime(now);
    for (const tr of this.traffic.tracks.values()) {
      const d = tr.disp; if (this.fits) this.fit(tr, t, dt); if (!d.valid || tr.vehicle) continue; const st = tr._tug; const f0 = this.from.get(tr.hex); const want = d.ground && (this.traffic.towOn(tr, t) || (f0 != null && t >= f0 && !tr._tugDone && !(st && st.towed))); if (!want && !st) continue;
      const q = this.dims(tr); if (!q) continue; const N = this.noseGear(d, q); const S = st || (tr._tug = { x: N[0], z: N[1], on: true, towed: false, d: 0, s: 0, rel: null });
      if (want) { if (!S.on) { S.on = true; S.s = 0; } if (this.traffic.towOn(tr, t)) S.towed = true; const vx = (N[0] - S.x) / dt, vz = (N[1] - S.z) / dt, v = Math.hypot(vx, vz);
        if (v > 0.08 && v < 12) { let a = Math.atan2(vx, -vz) - d.hdg; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) > Math.PI / 2) a -= Math.sign(a) * Math.PI; a = Math.max(-STEER, Math.min(STEER, a)); S.d += (a - S.d) * (1 - Math.exp(-dt / 1.2)); }
        S.rel = [N[0], N[1], d.hdg + S.d]; }
      else { if (S.on) { S.on = false; S.s = 0; } S.s += V_OFF * Math.min(1, 0.15 + S.s / 6) * dt; if (S.s > GONE_M) { tr._tug = null; tr._tugDone = true; d.tugOn = 0; continue; } }
      S.x = N[0]; S.z = N[1]; d.tugOn = S.on ? 1 : 0.5; d.tugD = S.d; d.tugS = S.s; d.tugRX = S.rel[0]; d.tugRZ = S.rel[1]; d.tugRH = S.rel[2];
    }
  }
  /** instances at the drawn pose (tr.disp) */
  pose(tr) {
    const d = tr.disp; if (!d.valid || !d.tugOn || d.alpha < 0.5) return null; const q = this.dims(tr); if (!q) return null; let x, z, h;
    if (d.tugOn > 0.75) { [x, z] = this.noseGear(d, q); h = d.hdg + d.tugD; }
    else { const s = d.tugS, L0 = 13; x = d.tugRX; z = d.tugRZ; h = d.tugRH; const a = Math.min(1.75, Math.max(0, (s - L0) / R_OFF)), l1 = Math.min(s, L0); x += Math.sin(h) * l1; z -= Math.cos(h) * l1; const R = R_OFF; x += R * (-Math.cos(h + a) + Math.cos(h)); z += R * (-Math.sin(h + a) + Math.sin(h)); h += a; const l2 = Math.max(0, s - L0 - 1.75 * R); x += Math.sin(h) * l2; z -= Math.cos(h) * l2; }
    const f = [Math.sin(h), 0, -Math.cos(h)]; return { f, p: [x - f[0] * NOSE * q.s, 3, z - f[2] * NOSE * q.s], s: q.s, h: q.h, hdg: h };
  }
  item(now, bbox) {
    const L = []; for (const tr of this.traffic.tracks.values()) { const P = this.pose(tr); if (P) L.push(inst(m4.mul(m4.basis(P.f, [0, 1, 0], P.p), m4.scale(P.s, P.h, P.s)), [1, 1, 1, 1])); }
    this.mesh.setInstances(new Float32Array(L.flat()), L.length); return { mesh: this.mesh, prog: 'objI', bbox, castShadow: true, uniforms: { uEmissiveBoost: 1 }, shadowMaxCascade: 2 };
  }
}
export function installPushTug(traffic, gateSys, from) { const P = new PushTug(traffic, { from: from || '', fit: new URLSearchParams(location.search).get('pathfit') || '' }); const items = gateSys.items.bind(gateSys); gateSys.items = (now) => { const out = items(now); out.push(P.item(now, gateSys.bbox)); return out; }; gateSys.pushTug = P; return P; }
