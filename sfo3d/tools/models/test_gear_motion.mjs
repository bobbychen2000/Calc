// The legs on the runway: trucks that tilt, struts that get longer, a body that rides on them, for the two film aircraft (UAL900,
// 787-9: gear down and landing; UAL857, 777-300ER: take-off and gear up) and for every type with hanging legs. The recorded display states
// (tools/models/fixtures/gear_trace.json; --replay makes them anew from the traffic pack and compares) go through the app's own functions: rideStep as in
// js/live/traffic.js, Aircraft.gearState / LiveAircraft.placement as the renderers call them, linear in-between states as the film tool draws
// them; the tyres are measured on their triangles.
//   table     LEGS (js/aircraft/gearmotion.js) agrees with the drawn gear to 5 mm
//   moments   right bogie, left bogie and lift-off within 0.05 s of the track's moments (985.480, 985.863, 1846.159 s)
//   runway    no tyre more than 5 mm in the runway or, while its bogie stands on it, above it (relative to the gear as built, level)
//   body      its vertical speed never changes by more than 0.3 m/s in 0.1 s; the height curve is printed, before and after
//   travel    the gear starts and ends its travel at the film times; the pose is continuous where the legs leave "down" and arrive there
// usage: node tools/models/test_gear_motion.mjs [--replay | --record] [--curve]   (exit 1 on failure, 5 s; --replay and --record (write the
// fixture anew after a wanted change) need @napi-rs/canvas, 110 s)
import fs from 'fs';
import { gearScene, pose } from './gearcheck.mjs';
import { LEGS, rideStep, hangLift, legPose, IDENT } from '../../js/aircraft/gearmotion.js';
import { Aircraft } from '../../js/aircraft/fleet.js'; import { LiveAircraft } from '../../js/live/aircraft.js'; import { m4 } from '../../js/math.js';
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? 'ok  ' : 'FAIL', m); return c; };
const F = JSON.parse(fs.readFileSync(new URL('./fixtures/gear_trace.json', import.meta.url))), GROUND = 3, C = Object.fromEntries(F.cols.map((c, i) => [c, i]));

/** an aircraft as the renderers see it, without its meshes */
function stand(t) {
  const S = gearScene(t), own = S.own; const ac = Object.create(LiveAircraft.prototype);
  Object.assign(ac, { type: t, T: S.T, modelKey: S.key, model: own ? { dims: S.M.dims, gearBones: S.M.bones } : null, M: { A: { gearRig: own ? null : S.rig } }, fwd: [1, 0, 0], pos: [0, GROUND, 0], pitch: 0, roll: 0, gear: 1, groundY: GROUND });
  // tyre points of each leg: vertices of the wheels only (by their distance from the axles)
  const wheels = {}; for (const L of [S.rig.nose, ...S.rig.main]) {
    const part = S.parts.filter(p => (p.kind === 'truck' || p.part && p.part.wheel) && p.name.startsWith(L.q)), pts = []; const seen = new Set();
    for (const p of part) for (let i = 0; i < p.tri.length; i += 3) { const q = [p.tri[i], p.tri[i + 1], p.tri[i + 2]], k = q.map(v => v.toFixed(3)).join(); if (seen.has(k)) continue; seen.add(k); if (L.wheels.some(w => { const d = q.map((v, j) => v - L.C[j] - w.d[j]); return Math.abs(d[2]) < w.w / 2 + 0.01 && Math.hypot(d[0], d[1]) > w.r - 0.012 && Math.hypot(d[0], d[1]) < w.r + 0.01; })) pts.push(q); }
    wheels[L.q] = pts;
  }
  const low = () => {   // lowest tyre point of each leg above the runway (m)
    const st = ac.gearState(), M = legPose(S.rig, st).M, fr = ac.legFrame(), W = fr ? m4.mul(Aircraft.prototype.matrix.call(ac), fr) : Aircraft.prototype.matrix.call(ac), out = {};
    for (const q in wheels) { const B = st.moving ? M[q === 'n' ? 'nSlide' : q + 'Truck'] : IDENT; let y = 1e9; for (const p of wheels[q]) { const x = B[0] * p[0] + B[1] * p[1] + B[2] * p[2] + B[3], v = B[4] * p[0] + B[5] * p[1] + B[6] * p[2] + B[7], z = B[8] * p[0] + B[9] * p[1] + B[10] * p[2] + B[11]; y = Math.min(y, W[1] * x + W[5] * v + W[9] * z + W[13] - GROUND); } out[q] = y; }
    return { out, st };
  };
  const set = (o) => { ac.pos = [0, o.y + (o.lift || 0), 0]; ac.pitch = o.pitch; ac.roll = o.roll; ac.gear = o.gear; ac._gs = null; };
  // rest = height of the runway under the tyres: what the middle of each truck's tyres has when the aircraft stands (the 777 stands 0.3 deg nose down on them)
  set({ y: GROUND, pitch: 0, roll: 0, gear: 1 }); const rest = low().out; if (own) { const s = S.T.L / S.M.dims.L, F = ac.placement(); for (const L of S.rig.main) rest[L.q] = m4.xform(F, L.C)[1] - Math.max(...L.wheels.map(w => w.r)) * s; }
  return { S, ac, low, set, rest };
}
const A = {};
// ---------------------------------------------------------------- table
for (const t in LEGS) {
  const a = A[t] = stand(t), H = LEGS[t]; let e = 0, n = 0;
  for (const deg of [0, 2, 4.5, 8, 10]) { const pitch = deg * Math.PI / 180; a.set({ y: GROUND, lift: hangLift(t, pitch) + 0.0005, pitch, roll: 0, gear: 1 }); const { out } = a.low(); for (const q of ['p', 's']) { e = Math.max(e, Math.abs(out[q] - a.rest[q])); n++; } }
  const lim = /^b77[23]$/.test(t) ? 0.012 : 0.005; ok(e <= lim, `${t} hanging legs, body raised by hangLift: lowest tyre within ${(e * 1000).toFixed(1)} mm of the runway at pitch 0-10 deg (<= ${lim * 1000}${lim > 0.005 ? ': the tyres of this model are polygons with 16 corners' : ''}); extension ${H.ext} m, tilt ${(H.tilt * 57.2958).toFixed(1)} deg, body +${hangLift(t, 0).toFixed(2)} m level, +${hangLift(t, 8 * Math.PI / 180).toFixed(2)} m at 8 deg`);
}
// ---------------------------------------------------------------- the two flights
const row = (r) => ({ T: r[0], y: r[C.y], pitch: r[C.pitch], roll: r[C.roll], gear: r[C.gear], vs: r[C.vs], ground: !!r[C.ground], lo: r[C.lo], was: r[C.lift] });
function fly(t, rows) {
  const R = {}; let e = 0, prev = null; const out = rows.map(row);
  for (const o of out) { if (prev && o.T - prev.T > 0.15) { R.lift = null; } o.lift = rideStep(R, { type: t, t: o.T, dt: 0.1, h: o.y - GROUND, vs: o.vs, roll: o.roll, pitch: o.pitch, ground: o.ground, valid: !!prev, lo: o.lo }); e = Math.max(e, Math.abs(o.lift - o.was)); prev = o; }
  return { g: out, e };
}
const mix = (a, b, f) => { const o = { T: a.T + f * (b.T - a.T) }; for (const k of ['y', 'pitch', 'roll', 'gear', 'lift']) o[k] = a[k] + f * (b[k] - a[k]); return o; };
const fine = (g, a, b, step) => { const o = []; let i = 0; for (let T = a; T <= b; T += step) { while (i + 2 < g.length && g[i + 1].T <= T) i++; if (g[i + 1].T - g[i].T > 0.15) continue; o.push(mix(g[i], g[i + 1], (T - g[i].T) / (g[i + 1].T - g[i].T))); } return o; };
const cross = (L, f) => { for (let i = 1; i < L.length; i++) { const a = f(L[i - 1]), b = f(L[i]); if ((a > 0) !== (b > 0)) return L[i - 1].T + (L[i].T - L[i - 1].T) * a / (a - b); } return null; };
const jump = (g, f) => { let m = 0; for (let i = 2; i < g.length; i++) if (g[i].T - g[i - 2].T < 0.25) m = Math.max(m, Math.abs(f(g[i]) - 2 * f(g[i - 1]) + f(g[i - 2])) / 0.1); return m; };
function measure(t, g, a, b, step) { const p = A[t]; return fine(g, a, b, step).map(o => { p.set(o); const { out, st } = p.low(); const r = {}; for (const q in out) r[q] = out[q] - p.rest[q]; return { ...o, w: r, st }; }); }
const TOUCH = 0.006;
{ // landing
  const { g, e } = fly('b789', F.rows.a9825a.filter(r => r[0] > 900)), L = measure('b789', g, 984.1, 989, 0.01);
  ok(e < 0.002, `UAL900 lift as the traffic engine computed it (${(e * 1000).toFixed(1)} mm)`);
  const s = L.find(o => o.w.s < TOUCH), p = L.find(o => o.w.p < TOUCH), n = L.find(o => o.w.n < TOUCH);
  ok(Math.abs(s.T - 985.480) <= 0.05 && Math.abs(p.T - 985.863) <= 0.05, `UAL900 drawn wheels meet the runway: right ${s.T.toFixed(3)} s (985.480), left ${p.T.toFixed(3)} s (985.863), nose ${n.T.toFixed(2)} s`);
  let lo = 0, hi = 0; for (const o of L) for (const q of ['p', 's', 'n']) { lo = Math.min(lo, o.w[q]); if (o.T > { p: p.T, s: s.T, n: n.T }[q] + 0.02) hi = Math.max(hi, o.w[q]); }
  ok(lo >= -0.005 && hi <= 0.005, `UAL900 after contact every bogie stays on the runway: ${(lo * 1000).toFixed(1)} .. +${(hi * 1000).toFixed(1)} mm`);
  const v = jump(g, o => o.y + o.lift), v0 = jump(g, o => o.y); ok(v <= 0.3, `UAL900 body: largest change of its vertical speed within 0.1 s ${v.toFixed(2)} m/s (before: ${v0.toFixed(2)})`);
  ok(L.at(-1).lift === 0 && L.at(-1).st.moving === false, 'UAL900 settled: gear as built again');
  let last = 1e9, up = 0; for (const o of L) { const B = o.y + o.lift; up = Math.max(up, B - last); last = B; } ok(up < 1e-6, 'UAL900 the body only sinks until it has settled');
  if (process.argv.includes('--curve')) for (const o of g) if (o.T > 985 && o.T < 988) console.log(`     ${o.T.toFixed(3)}  body before ${(o.y - GROUND).toFixed(3)}  after ${(o.y + o.lift - GROUND).toFixed(3)}`);
}
{ // take-off
  const { g, e } = fly('b77w', F.rows.a28dc8.filter(r => r[0] < 1849)), L = measure('b77w', g, 1839.6, 1848.4, 0.02);
  ok(e < 0.002, `UAL857 lift as the traffic engine computed it (${(e * 1000).toFixed(1)} mm)`);
  const off = (q) => { let T = 0; for (const o of L) if (o.w[q] < TOUCH) T = o.T; return T; }, c = cross(L.filter(o => o.T > 1845), o => (o.w.p + o.w.s) / 2 - TOUCH / 2), track = cross(L.filter(o => o.T > 1845), o => o.y - GROUND - 0.1);
  ok(Math.abs(track - 1846.159) < 0.01, `UAL857 lift-off by the film's definition (main gear 0.10 m up): ${track.toFixed(3)} s, unchanged`);
  const mid = (off('p') + off('s')) / 2; ok(Math.abs(mid - 1846.159) <= 0.05, `UAL857 last wheels leave the runway: left ${off('p').toFixed(2)} s, right ${off('s').toFixed(2)} s (banked 2-3 deg to the right by the track), middle ${mid.toFixed(3)} s (1846.159)`); void c;
  // (standing, the gear as built: this model's front tyres are 9 mm deep, js/aircraft/fit.js; that pose blends out in the first degree of rotation)
  let lo = 0, hi = 0, st = 0; for (const o of L) for (const q of ['p', 's']) { if (o.pitch < 0.0175 && o.T < 1842) st = Math.min(st, o.w[q]); else lo = Math.min(lo, o.w[q]); if (o.T < 1845.8) hi = Math.max(hi, o.w[q]); }
  ok(lo >= -0.005 && hi <= 0.005 && st >= L[0].w.p - 0.0005, `UAL857 both bogies stay on the runway until then: ${(lo * 1000).toFixed(1)} .. +${(hi * 1000).toFixed(1)} mm (<= 5; standing, as the model was built, ${(st * 1000).toFixed(1)}; before: rear wheels up to ${(1000 * 1.48 * Math.sin(8 * Math.PI / 180)).toFixed(0)} mm in the runway)`);
  const v = jump(g, o => o.y + o.lift); ok(v <= 0.3, `UAL857 body: largest change of its vertical speed within 0.1 s ${v.toFixed(2)} m/s (before: ${jump(g, o => o.y).toFixed(2)})`);
  const tl = L.map(o => o.st.tilt ? (o.st.tilt.p + o.st.tilt.s) / 2 + o.pitch : 0), i0 = L.findIndex(o => o.T > 1845), i1 = L.findIndex(o => o.T > 1846.6); ok(Math.max(...tl.slice(0, L.findIndex(o => o.T > 1844)).map(Math.abs)) < 0.01 && tl[i1] > 0.29, `UAL857 the trucks lie flat on the runway while the body rotates (before 1844 s), and hang ${(tl[i1] * 57.3).toFixed(1)} deg to the horizon after lift-off`); void i0;
  if (process.argv.includes('--curve')) for (const o of g) if (o.T > 1842 && o.T < 1847.5) console.log(`     ${o.T.toFixed(3)}  body before ${(o.y - GROUND).toFixed(3)}  after ${(o.y + o.lift - GROUND).toFixed(3)}  pitch ${(o.pitch * 57.2958).toFixed(2)}`);
}
{ // travel
  for (const [t, hex, w, dir] of [['b77w', 'a28dc8', [1849.823, 1856.753], -1], ['b789', 'a9825a', [791.023, 797.953], 1]]) {
    const { g } = fly(t, F.rows[hex].filter(r => dir < 0 ? r[0] > 1849 : r[0] < 900)), x = (v) => cross(g, o => o.gear - v), a = x(dir < 0 ? 0.995 : 0.005), b = x(dir < 0 ? 0.005 : 0.995);
    ok(Math.abs(a - w[0]) < 0.01 && Math.abs(b - w[1]) < 0.01, `${t} gear ${dir < 0 ? 'up' : 'down'} from ${a.toFixed(3)} to ${b.toFixed(3)} s (${w.join(' - ')})`);
    if (dir < 0) { const l = g.filter(o => o.T > 1849.6).map(o => o.lift), d = Math.max(...l) - Math.min(...l); ok(d < 0.05, `${t} the body stays where it is above the track while the gear goes up, for the belly camera: ${(d * 1000).toFixed(0)} mm`); }
  }
  for (const t in LEGS) { const p = A[t]; let e = 0; const at = (gear) => { p.set({ y: 40, pitch: 0.12, roll: 0.02, gear }); const st = p.ac.gearState(); return pose(p.S, st).list; };
    for (const [u, v] of [[1, 0.9999], [0.0012, 0.0011]]) { const a = at(u), b = at(v); a.forEach((q, i) => { for (let j = 0; j < q.tri.length; j += 9) e = Math.max(e, Math.hypot(q.tri[j] - b[i].tri[j], q.tri[j + 1] - b[i].tri[j + 1], q.tri[j + 2] - b[i].tri[j + 2])); }); }
    ok(e < 0.01, `${t} no jump where the legs leave "down" and arrive "up": ${(e * 1000).toFixed(1)} mm`); }
}
if (process.argv.includes('--replay') || process.argv.includes('--record')) {
  const { filmReplay } = await import('./gear_replay.mjs'); const R = await filmReplay({ wins: [{ hex: 'a9825a', a: 790.4, b: 798.6 }, { hex: 'a9825a', a: 984, b: 989.2 }, { hex: 'a28dc8', a: 1839.4, b: 1848.7 }, { hex: 'a28dc8', a: 1849.4, b: 1857.4 }], until: 1857.5 }); let e = 0, n = 0;
  if (process.argv.includes('--record')) {
    const K = ['y', 'pitch', 'roll', 'gear', 'vs'], q = (v, k) => +v.toFixed(k); for (const h in F.rows) F.rows[h] = R[h].map(([T, d, m]) => [T, ...K.map(k => q(d[k], 5)), d.ground ? 1 : 0, m.lo, q(d.lift || 0, 4)]);
    fs.writeFileSync(new URL('./fixtures/gear_trace.json', import.meta.url), JSON.stringify(F).replace(/\],\[/g, '],\n[')); console.log('fixture written; run again without --record');
  } else { for (const h in F.rows) for (const r of F.rows[h]) { const x = R[h].find(v => Math.abs(v[0] - r[0]) < 0.001); if (!x) { e = 9; continue; } n++; for (const k of ['y', 'pitch', 'roll', 'gear', 'lift']) e = Math.max(e, Math.abs(x[1][k] - r[C[k]])); } ok(e < 1e-4 && n > 200, `fixture = a fresh replay of the traffic pack (${n} states, largest difference ${e.toExponential(1)})`); }
}
console.log(fail ? `${fail} FAILED` : 'all passed'); process.exit(fail ? 1 : 0);
