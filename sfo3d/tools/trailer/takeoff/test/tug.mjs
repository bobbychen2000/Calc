#!/usr/bin/env node
// Push-back tug (js/anim/pushtug.js): coupled from ?pushtugfrom on, released after the push, gone afterwards, never back on the taxi-out or the take-off roll.
import { PushTug, PathFit } from '../../../../js/anim/pushtug.js';
const HZ = 10, F0 = 1000, PUSH = [60, 140], END = 1800;                                                                      // s: tug wanted from 0, tow 60-140, taxi, roll
const d = { valid: true, ground: true, x: 0, z: 0, hdg: 0, alpha: 1 }, tr = { hex: 'a28dc8', model: { t: 'b77w' }, disp: d };
const T = { tracks: new Map([[tr.hex, tr]]), displayTime: (n) => n, towOn: (_, t) => t >= (F0 + PUSH[0]) * 1000 && t < (F0 + PUSH[1]) * 1000, update() { } };
const P = Object.assign(Object.create(PushTug.prototype), { traffic: T, from: new Map([[tr.hex, F0 * 1000]]) }); const on = [];
for (let k = 0; k < END * HZ; k++) { const s = k / HZ; d.z += s < PUSH[0] ? 0 : s < PUSH[1] ? 1 / HZ : s < 1700 ? -8 / HZ : -70 / HZ; P.step((F0 + s) * 1000, 1 / HZ); on.push(d.tugOn || 0); }
const at = (s) => on[Math.round(s * HZ)], last = on.reduce((a, v, i) => v ? i / HZ : a, -1); const back = on.some((v, i) => v > 0.75 && i / HZ > PUSH[1] + 1);
const R = [['coupled before the push', at(30) === 1], ['coupled during the push', at(100) === 1], ['released after the push', at(PUSH[1] + 5) === 0.5], [`out of sight within 120 s (last seen ${(last - PUSH[1]).toFixed(0)} s after the push)`, last < PUSH[1] + 120], ['never coupled again (taxi, take-off roll)', !back && at(1750) === 0]];
// ?pathfit: a noisy recorded turn (main gear on an arc, 1.7 m/s, +-1 m of scatter, a report every 3.5 s, heading in steps of 2.8 deg) is drawn as one steady turn
{ const back = 22.3, DEG = Math.PI / 180, sc = [0.9, -0.7, 0.4, -1, 0.8, -0.3, 1, -0.8, 0.2, -0.6]; const run = (mode, end) => { const m = mode.dir, reps = [], psi = (t) => m * Math.min(80, Math.max(0, t - 5) * 1.2) * DEG; let x = 0, z = 0, t = 0; const P = [];
    for (; t <= 90; t += 0.1) { P.push([t, x, z, psi(t)]); const v = t < 80 ? 1.7 * m : 0; x += v * Math.sin(psi(t)) * 0.1; z -= v * Math.cos(psi(t)) * 0.1; }
    for (let i = 0; i * 35 < P.length; i++) { const [q, a, b, h] = P[i * 35]; reps.push({ t: q * 1000, x: a + Math.sin(h) * back + sc[i % 10], z: b - Math.cos(h) * back + sc[(i * 3 + 1) % 10], th: Math.round(h / DEG / 2.8125) * 2.8125 * DEG }); }
    const F = new PathFit(back, 31, mode, end); let o, lo = 9, hi = -9, err = 0, p = null; F.begin(reps.slice(0, 6), 2000, P[20][1], P[20][2] - back, 0, 1.7 * m);
    for (t = 2; t < 78; t += 0.1) { o = F.step(reps.filter(r => r.t <= (t + 12) * 1000), t * 1000, 0.1); const w = p == null ? 0 : (o.psi - p) / 0.1 / DEG * m; p = o.psi; lo = Math.min(lo, w); hi = Math.max(hi, w); const T = P[Math.round(t * 10)]; err = Math.max(err, Math.hypot(o.x - T[1] - Math.sin(T[3]) * back, o.z - T[2] + Math.cos(T[3]) * back)); }
    return { lo, hi, err }; };
  for (const [n, M] of [['push-back', PathFit.TOW], ['taxi', PathFit.TAXI]]) { const q = run(M); R.push([`${n} along its reports: turns ${q.lo.toFixed(2)} to ${q.hi.toFixed(2)} deg/s (recorded 0 to 1.2), at most ${q.err.toFixed(1)} m off`, q.lo > -0.6 && q.hi < 2.4 && q.err < 2.5]); } }
// a turn of 45 deg at 7.5 m/s (a report a second, +-1 m) during which the feed repeats the last heading for 12 s: the positions carry the drawing through
{ const back = 20, DEG = Math.PI / 180, sc = [0.9, -0.7, 0.4, -1, 0.8, -0.3, 1, -0.8, 0.2, -0.6], psi = (t) => -45 * DEG * Math.min(1, Math.max(0, (t - 32) / 7)), P = [], reps = []; let x = 0, z = 0, err = 0, o;
  for (let t = 0; t <= 80; t += 0.1) { P.push([x, z, psi(t)]); x += 0.75 * Math.sin(psi(t)); z -= 0.75 * Math.cos(psi(t)); }
  for (let i = 0; i < 80; i++) { const [a, b, h] = P[i * 10]; reps.push({ t: i * 1000, x: a + Math.sin(h) * back + sc[i % 10], z: b - Math.cos(h) * back + sc[(i * 3 + 1) % 10], th: i > 30 && i < 43 ? 0 : h }); }
  const F = new PathFit(back, 26, PathFit.TAXI), S = P[100]; F.begin(reps.filter(r => r.t <= 22000), 10000, S[0], S[1] - back, 0, 7.5);
  for (let t = 10; t < 66; t += 0.1) { o = F.step(reps.filter(r => r.t <= (t + 12) * 1000), t * 1000, 0.1); const T = P[Math.round((t + 0.1) * 10)]; err = Math.max(err, Math.hypot(o.x - T[0] - Math.sin(T[2]) * back, o.z - T[1] + Math.cos(T[2]) * back)); }
  R.push([`a turn with the heading stuck for 12 s: at most ${err.toFixed(1)} m off`, err < 5]); }
for (const [n, ok] of R) console.log(ok ? 'PASS' : 'FAIL', n); process.exit(R.every(r => r[1]) ? 0 : 1);
