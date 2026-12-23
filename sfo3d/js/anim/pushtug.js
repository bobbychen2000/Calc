// Push-back tug at the nose gear while the engine has the aircraft under tow (js/live/traffic.js towOn). Off by default:
// js/live/app.js imports this module only with ?pushtug=1 (the film renderer sets it).
//
// Shape and size: js/anim/pushtug_geo.js, a Goldhofer AST-1X towbarless tractor (for the B777-300ER among others). The tractor type at this gate on the day
// is not known [inferred: towbarless, as in public photos of the airline's 777s being moved]. Narrow-bodies get the same shape at 0.78 of the size [inferred].
//
// Frame: x forward (cab end), y up, origin on the ground at the rear axle. The nose wheels stand in the open cradle, 1.8 m
// ahead of the rear axle, and the tractor points along the nose wheels: away from the aircraft, turned by the steering
// angle its own motion implies. After the release it drives off ahead and to the side [inferred].
// ?pushtugfrom=a28dc8:1794170400 keeps it at the nose from that display time (epoch s) on: coupled before the first move.
// ?pathfit=a28dc8,a28dc8:1794172492-1794172540 (hex codes; hex:from-to, display time, epoch s) moves these aircraft along their
// recorded push-back, and along their recorded taxi within the windows given, instead of the engine's pursuit: PathFit below.
import { Mesh } from '../gl.js';
import { m4 } from '../math.js';
import { inst } from '../world/gates.js';
import { TYPES } from '../aircraft/types.js';
import { antOf } from '../live/traffic.js';
import { tugGeo } from './pushtug_geo.js';

const NOSE = 1.8, STEER = 62 * Math.PI / 180;
const GONE_M = 170, V_OFF = 3.0, R_OFF = 10.5;               // drive-off: metres until it is taken away, m/s, turning circle (data sheet)

// An aircraft on the ground drawn along its own reports. js/live/traffic.js ctlGround steers by pure pursuit of a point ahead: the
// metre or two of scatter in the reported positions becomes swings of the nose, worst in reverse. UAL857, 8 Nov 2026 [obs]:
// push-back 20:50-20:51Z, reported heading a steady turn from 154.7 to 87.2 deg, drawn +-8 deg around it every ~11 s;
// line-up 21:15:23Z, reported 253 deg, drawn 271 and back to 263. In a time-lapse the tail wags. Here the main-gear centre
// (the point that does not slip) rolls along the aircraft's own axis, the heading follows the reported one, and the position only trims it:
//   reports   local straight-line fit, Gaussian weights (4 s under tow, 2.5 s taxiing), through reported true heading and main-gear position
//   lag       a body that starts late (held for its jet bridge) replays the recorded push at <= 1.5x until it has caught up
//   limits    tow 0.45 m/s^2, 3 m/s (as ctlGround), 2.5 deg/s; taxi 1 m/s^2, 12 m/s (UAL900 leaves its exit at 10.5 m/s [obs]), 8 deg/s; turning circle as in ctlGround (0.27 x wheelbase) [design values]
// Pure state machine on the engine's grid: the same pack gives the same poses. It needs reports after the display time, so a
// display delay of some seconds (the film renderer's 12 s); without them it follows the last ones.
const DEG = Math.PI / 180, wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), CATCH = 0.5;
const TOW = { dir: -1, sig: 4000, acc: 0.45, v: 3, w: 2.5 * DEG, k: 0.015, km: 2.5 * DEG, h: 0.2, tau: 0.8 }, TAXI = { dir: 1, sig: 2500, acc: 1, v: 12, w: 8 * DEG, k: 0.02, km: 4 * DEG, h: 0.5, tau: 0.4 };
export class PathFit {
  // end: [x, z, heading] of the antenna where a taxi has to stop (a line-up): from 25 to 8 deg before that heading the axis through it replaces the reports
  constructor(back, wb, mode = TOW, end = null) { this.back = back; this.Rmin = Math.max(3, 0.27 * wb); this.m = mode; this.s = null; this.end = end && { h: end[2], x: end[0] - Math.sin(end[2]) * back, z: end[1] + Math.cos(end[2]) * back }; }
  // value and rate (per s) at t of a local linear fit through [t, v] pairs
  lin(t, T, V) { let w0 = 0, w1 = 0, w2 = 0, a = 0, b = 0; for (let i = 0; i < T.length; i++) { const u = (T[i] - t) / 1000, w = Math.exp(-0.5 * (u * 1000 / this.m.sig) ** 2) + 1e-9; w0 += w; w1 += w * u; w2 += w * u * u; a += w * V[i]; b += w * u * V[i]; }
    const D = w0 * w2 - w1 * w1; if (D < 1e-6 * w0 * w0) return [a / w0, 0]; return [(w2 * a - w1 * b) / D, (w0 * b - w1 * a) / D]; }
  // The reports with a heading each. While taxiing a heading can stand still for seconds although the aircraft turns: the feed repeats the last one when no new
  // one comes (UAL900 turns off the runway with 12 s of it [obs]; held straight on it was drawn 31 m beside its taxiway). A heading repeated for more than 3 s and
  // more than 10 deg wrong at its end is replaced: the main gear follows the antenna like a trailer, heading rate = speed x sin(direction of travel - heading) / back,
  // and what is left at the next new heading is spread over the gap
  fill(A) {
    const L = []; for (let i = 0; i < A.length; i++) { const p = A[i]; if (p.th == null) continue; L.push(p); let j = i + 1; while (j < A.length && (A[j].th == null || A[j].th === p.th)) j++; if (j === i + 1) continue;
      const e = A[j], end = (e || A[j - 1]).t, G = []; let h = p.th, q = p, bad = false; if (this.m.dir > 0 && end - p.t > 3000) {
        for (let k = i + 1; k < Math.min(j + 1, A.length); k++) { const dx = A[k].x - q.x, dz = A[k].z - q.z, D = Math.hypot(dx, dz), c = Math.atan2(dx, -dz); if (D * 1000 > A[k].t - q.t) for (let n = 0; n < 8; n++) h += D / 8 * Math.sin(c - h) / Math.max(3, this.back); q = A[k]; G.push(h); }
        bad = Math.abs(wrapPi((e ? e.th : h) - p.th)) > 10 * DEG; }
      const d = e ? wrapPi(e.th - h) : 0; for (let k = i + 1; k < j; k++) { if (bad) L.push({ ...A[k], th: wrapPi(G[k - i - 1] + d * (A[k].t - p.t) / (end - p.t)) }); else if (A[k].th != null) L.push(A[k]); } i = j - 1; }
    return L;
  }
  /** reps: [{ t (ms), x, z, th (rad) }]; the recorded main-gear centre, its velocity, heading and heading rate at t */
  at(reps, t) {
    if (this.R !== reps || this.n !== reps.length || this.tl !== reps[reps.length - 1].t) { const L = this.L = this.fill(reps.filter(r => t - r.t < 90000)); this.R = reps; this.n = reps.length; this.tl = reps[reps.length - 1].t; if (L.length < 3) return null;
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
