// SHA Live 3D Phase 3 (package P3-C2): the days the day suite runs, and planted faults for its checks. Node 22, no browser.
//
//   scenario(name)   -> {name, label, plan, openPlan(), reports, notams, sim(opts), test, local}   (SCENARIOS lists the names)
//     openPlan()      the same plan as if no runway were closed: what it has more, the plan has left out because of a closure
//     2026-11-10 / 12 / 13 / 14 / 20   public plans with the observed weather of data/sha_snapshot.js days[]
//     oe:2026-11-12   the same day with the local overlay; the caller prints counts only (null without the local tables)
//     <day>:intowind  a snapshot day with the other runway rule (more switches); not in SCENARIOS
//     south, switch, closure, fog      public plans of other days with TEST WEATHER: scripted METARs, NOT OBSERVED. The Iowa
//                     archive the design names is not reachable from this sandbox, so no real summer or switch day could be used
//   plantedMovers()  -> hand-made movements with one known fault each: every check of test_day.mjs must find its own
//   smoothTaxi()     -> an aircraft steered as a real one is (steering angle ramps at 6 deg/s), and two spoilt copies of it
//
// Another checkout as input: SIM_ROOT=<its sha3d folder, or the checkout> or the option --root=<...>. js/sim, js/aircraft and data/
// then come from there, the suite, the scenarios and the local tables from here. ROOT is that folder, SHA this one.
//
// The scripted reports carry the station and times of a real list and the remark "RMK TEST" so that none can pass for an
// observation. Winds are degrees true, m/s.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

export const HERE = path.dirname(fileURLToPath(import.meta.url)), SHA = path.resolve(HERE, '../..');
{ const a = process.argv.find(x => x.startsWith('--root=')); if (a) process.env.SIM_ROOT = a.slice(7); }   // (a worker inherits the environment, not the options)
const rootOf = (d) => { const r = path.resolve(d), q = [r, path.join(r, 'sha3d')].find(x => fs.existsSync(path.join(x, 'js/sim/sim.js'))); if (!q) throw new Error('SIM_ROOT / --root: no js/sim/sim.js under ' + r); return q; };
export const ROOT = process.env.SIM_ROOT ? rootOf(process.env.SIM_ROOT) : SHA;
const from = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
export const { createSim } = await from('js/sim/sim.js'), { buildDayPlan } = await from('js/sim/plan.js'), { makeRouter } = await from('js/sim/router.js'), { perfOf } = await from('js/sim/perf.js'), { evalTraj } = await from('js/sim/traj.js');
export const { TYPES } = await from('js/aircraft/types.js'), { typeForIcao } = await from('js/aircraft/fit.js'), { applyStretch } = await from('js/aircraft/stretch.js'), { tipDeviceData } = await from('js/aircraft/model.js');
export const J = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', n), 'utf8'));
export const MIN = 60000, H = 3600000;
let D = null;
const FILES = { inputs: 'sha_sim_inputs.json', stands: 'sha_stands.json', taxigraph: 'sha_taxigraph.json', routes: 'sha_routes.json', gateTimes: 'sha_gate_times.json', snapshot: 'sha_snapshot.json', airport: 'sha_airport.json', buildings3d: 'sha_buildings3d.json' };
export const DATA_FILES = Object.values(FILES);
/** every data file the simulator reads (JSON, once) */
export function data() { return D || (D = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, J(f)]))); }
/** 04:00 local of an operating day (ms) */
export const dayStart = (day) => Date.parse(day + 'T00:00:00Z') - 4 * H;
/** ms of a local clock time 'hh:mm' of an operating day (00:00-03:59 belong to its end) */
export const at = (day, hhmm) => { const [h, m] = hhmm.split(':').map(Number); return dayStart(day) + ((((h - 4) % 24) + 24) % 24 * 60 + m) * MIN; };

/** half-hourly scripted reports from 02:00 to the end of the day: segs = [['hh:mm', 'body after the time group'], ...], each from its time on */
export function testWeather(day, segs) {
  const t0 = dayStart(day), S = segs.map(([h, b]) => [h === 'start' ? -Infinity : at(day, h), b]); const out = [];
  for (let t = t0 - 2 * H; t < t0 + 24 * H; t += 30 * MIN) { const d = new Date(t).toISOString(); const b = S.filter(s => s[0] <= t).pop()[1]; out.push({ obsTime: t / 1000, receiptTime: new Date(t + 6 * MIN).toISOString(), rawOb: `METAR ZSSS ${d.slice(8, 10)}${d.slice(11, 13)}${d.slice(14, 16)}Z ${b} RMK TEST` }); }
  return out;
}

/** the plan with some movements moved in time (a new object; the original stays) */
export function shiftPlan(plan, f, tag) {
  let n = 0; const movements = plan.movements.map(m => { const d = f(m); if (!d) return m; n++; return { ...m, tSched: m.tSched + d, tRwy: m.tRwy + d, tBlock: m.tBlock + d, shifted: d }; });
  return { ...plan, movements, hash: plan.hash + '+' + tag, shiftedN: n };
}

const planWith = (o) => { const d = data(); return buildDayPlan({ inputs: d.inputs, stands: d.stands, notams: d.inputs.notams, gateTimes: d.gateTimes, ...o }); };
const publicPlan = (day, opts = {}) => planWith({ day, opts });
const noClosure = () => data().inputs.notams.filter(n => !/^rwy_(closed|no_landing)$/.test(n.kind));
const observed = (day) => data().snapshot.days.find(x => x.day === day).metars;
/** the closure plan: departures of 06:00-09:00 are moved into 04:00-06:00 and evening departures (whose stand nobody needs later) into 01:00-03:30, arrivals of 23:00-23:59 to 00:20-01:20 */
function closurePlan(day) {
  const p = publicPlan(day); const last = new Map(); for (const m of p.movements) { const q = last.get(m.stand); if (!q || q.tBlock < m.tBlock) last.set(m.stand, m); } const loc = (t) => (t - p.t0) / H + 4;
  return shiftPlan(p, (m) => { const h = loc(m.tBlock); if (m.role === 'dep' && m.startsParked && h >= 5.9 && h < 9) return Math.round((4.05 + (h - 5.9) * 0.62 - h) * H); if (m.role === 'dep' && h >= 21 && h < 24 && last.get(m.stand) === m) return Math.round((25 + (h - 21) * 0.8 - h) * H); if (m.role === 'arr' && loc(m.tRwy) >= 23 && loc(m.tRwy) < 24) return Math.round(80 * MIN); return 0; }, 'closure');
}

export const SCENARIOS = {
  '2026-11-10': { label: '10 Nov 2026, public plan, observed weather' },
  '2026-11-12': { label: '12 Nov 2026, public plan, observed weather' },
  '2026-11-13': { label: '13 Nov 2026, public plan, observed weather' },
  '2026-11-14': { label: '14 Nov 2026, public plan, observed weather' },
  '2026-11-20': { label: '20 Nov 2026 (snapshot day), public plan, observed weather' },
  south: { label: 'south flow all day: plan of 15 Jul 2026, TEST WEATHER (not observed)', test: true, make: () => ({ day: '2026-07-15', plan: publicPlan('2026-07-15'), reports: testWeather('2026-07-15', [['start', '16005MPS 9999 FEW030 31/25 Q1006 NOSIG'], ['10:00', '17007MPS 9999 SCT035 33/25 Q1006 NOSIG'], ['19:00', '15004MPS 9999 FEW030 30/25 Q1007 NOSIG']]) }) },
  switch: { label: 'direction switches at two peak hours (north to south about 09:40, back about 20:40): plan of 18 Nov 2026, TEST WEATHER (not observed)', test: true, make: () => ({ day: '2026-11-18', plan: publicPlan('2026-11-18'), reports: testWeather('2026-11-18', [['start', '34005MPS CAVOK 09/02 Q1024 NOSIG'], ['09:30', '16007MPS CAVOK 13/03 Q1022 NOSIG'], ['20:30', '35007MPS 9999 BKN030 12/05 Q1021 NOSIG']]) }) },
  closure: { label: 'F4551 / F4552 window under load: plan of 17 Nov 2026 with departures and late arrivals moved into 01:00-06:00, TEST WEATHER (not observed)', test: true, make: () => ({ day: '2026-11-17', plan: closurePlan('2026-11-17'), reports: testWeather('2026-11-17', [['start', '33004MPS CAVOK 08/02 Q1025 NOSIG']]) }) },
  fog: { label: 'fog 07:00-08:59 and 13:00-13:29 local: plan of 16 Nov 2026, TEST WEATHER (not observed)', test: true, make: () => ({ day: '2026-11-16', plan: publicPlan('2026-11-16'), reports: testWeather('2026-11-16', [['start', '01002MPS 1500 BR 08/07 Q1022 NOSIG'], ['07:00', '00000MPS 0300 R36R/0400 R36L/0400 FG VV001 08/08 Q1022 NOSIG'], ['09:00', '35003MPS 2500 BR 10/08 Q1022 NOSIG'], ['13:00', '34002MPS 0500 R36R/0450 FG VV002 12/12 Q1021 NOSIG'], ['13:30', '34003MPS 5000 BR 14/09 Q1021 NOSIG']]) }) },
  'oe:2026-11-12': { label: '12 Nov 2026 with the local overlay (counts only)', local: true, make: () => { const o = localOverlay('2026-11-12'); if (!o) return null; const day = '2026-11-12'; return { day, build: { day, overlay: o }, plan: planWith({ day, overlay: o }), reports: observed(day) }; } },
};
/** the day's overlay from the gitignored local tables, in memory only; null when they are not here */
export function localOverlay(day) {
  try { const o = JSON.parse(execFileSync('python3', ['-I', path.join(HERE, 'observed_overlay.py'), '--day', day], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] })); return o && o.records && o.records.length ? o : null; } catch (e) { return null; }
}

/** build one day; opts of sim(): {fresh: own router, params, plan: another plan} */
export function scenario(name) {
  const iw = name.match(/^(\d{4}-\d\d-\d\d):intowind$/); if (iw) { const day = iw[1]; SCENARIOS[name] = { label: `${day}, public plan, observed weather, the other runway rule (into the wind)`, make: () => ({ day, build: { day, opts: { rule: 'intowind' } }, plan: publicPlan(day, { rule: 'intowind' }), reports: observed(day) }) }; }
  const S = SCENARIOS[name] || (/^\d{4}-\d\d-\d\d$/.test(name) && data().snapshot.days.some(d => d.day === name) ? { label: name } : null); if (!S) throw new Error('unknown day ' + name); const d = data();
  const m = S.make ? S.make() : { day: name, plan: publicPlan(name), reports: observed(name) }; if (!m) return null; let shared = null;
  const router = () => makeRouter(d.taxigraph, { table: d.routes, stands: d.stands, slim: true });
  const sim = (o = {}) => createSim({ plan: o.plan || m.plan, router: o.fresh ? router() : shared || (shared = router()), perf: perfOf, gateTimes: d.gateTimes, wx: { reports: m.reports }, notams: d.inputs.notams, stands: d.stands, routeTable: d.routes, taxigraph: d.taxigraph,
    params: { sched: { minTurnNarrowMs: d.inputs.turnaround.minNarrowS * 1000, minTurnWideMs: d.inputs.turnaround.minWideS * 1000 }, ...(o.params || {}) } });
  return { name, label: S.label, test: !!S.test, local: !!S.local, notams: d.inputs.notams, openPlan: () => planWith({ day: m.day, ...(m.build || {}), notams: noClosure() }), ...m, sim };
}

// ------------------------------------------------------------------------------------------------ planted faults
/** straight ground run: from (x, z) along hdg (deg true) with speed v from t0 to t1; fault(t, pose) may change a pose */
export function runner(id, icao, { x, z, hdg, v, t0, t1, role = 'dep', phase = 'taxi', fault = null }) {
  const h = [Math.sin(hdg * Math.PI / 180), -Math.cos(hdg * Math.PI / 180)]; const p = perfOf(icao), wb = p.wheelbaseCm / 100;
  const pose = (t) => { const s = v * (t - t0) / 1000; const q = { x: x + h[0] * s, z: z + h[1] * s, hdg, y: 2.5, gs: v, noseGs: v, mainGs: v, vs: 0, pitch: 0, gear: 1, flaps: 0, spoilers: 0, ground: true, phase, steerDeg: 0 }; if (fault) fault(t, q); const g = [Math.sin(q.hdg * Math.PI / 180), -Math.cos(q.hdg * Math.PI / 180)]; q.ref = [q.x, q.z]; q.nose = [q.x, q.z]; q.main = [q.x - g[0] * wb, q.z - g[1] * wb]; return q; };
  return { id, af: 'af:' + id, icao, role, stand: null, end: null, t0, t1, g0: t0, g1: t1, pose };
}
/** one fault per entry: {name, check, movers} (the check of test_day.mjs that has to find it) */
export function plantedMovers() {
  const T = 1000000000000; const A = 'A320';
  return [
    // wing tips that overlap by about 1 m while the aircraft pass each other at 2 x 12 m/s: contact for well under a second
    { name: 'wing tips touch while two aircraft pass each other, 0.1-0.3 s', check: 'contact', movers: [runner('p1', A, { x: 0, z: 0, hdg: 90, v: 12, t0: T, t1: T + 60000 }), runner('p2', A, { x: 731, z: 33.4, hdg: 270, v: 12, t0: T, t1: T + 60000 })] },
    { name: 'the same pass with 3.9 m between the wing tips: no contact, under 10 m', check: 'near', movers: [runner('p1', A, { x: 0, z: 0, hdg: 90, v: 12, t0: T, t1: T + 60000 }), runner('p2', A, { x: 731, z: 38, hdg: 270, v: 12, t0: T, t1: T + 60000 })] },
    { name: 'position jumps 0.6 m at a phase change', check: 'jump', movers: [runner('p1', A, { x: 0, z: 0, hdg: 90, v: 5, t0: T, t1: T + 30000, fault: (t, q) => { if (t >= T + 12345) { q.phase = 'lineup'; q.x += 0.6; } } })] },
    { name: 'heading steps 2 deg at a phase change', check: 'jump', movers: [runner('p1', A, { x: 0, z: 0, hdg: 90, v: 5, t0: T, t1: T + 30000, fault: (t, q) => { if (t >= T + 12345) { q.phase = 'lineup'; q.hdg += 2; } } })] },
    { name: 'height steps 0.4 m at a phase change', check: 'jump', movers: [runner('p1', A, { x: 0, z: 0, hdg: 90, v: 5, t0: T, t1: T + 30000, fault: (t, q) => { if (t >= T + 12345) { q.phase = 'lineup'; q.y += 0.4; } } })] },
    { name: 'a push turns on the spot (30 deg/s)', check: 'yaw', movers: [runner('p1', A, { x: 0, z: 0, hdg: 90, v: 1, t0: T, t1: T + 30000, phase: 'pushback', fault: (t, q) => { q.hdg = 90 + Math.max(0, Math.min(60, (t - T - 10000) * 0.03)); } })] },
    { name: 'a push pivots on its main gear (8 deg/s, 0.3 m/s)', check: 'radius', movers: [runner('p1', A, { x: 0, z: 0, hdg: 90, v: 0.3, t0: T, t1: T + 30000, phase: 'pushback', fault: (t, q) => { const wb = perfOf(A).wheelbaseCm / 100, h = Math.max(0, Math.min(80, (t - T - 10000) * 0.008)) * Math.PI / 180; q.hdg = 90 + h * 180 / Math.PI; q.x += wb * (Math.cos(h) - 1); q.z += wb * Math.sin(h); } })] },
    { name: 'speed label 5 m/s while the aircraft moves at 8 m/s', check: 'step', movers: [runner('p1', A, { x: 0, z: 0, hdg: 90, v: 8, t0: T, t1: T + 30000, fault: (t, q) => { q.gs = q.noseGs = q.mainGs = 5; } })] },
  ];
}
/**
 * An aircraft that is steered: the nose gear runs at v along its own steering angle, the main gear follows without slip (integrated at 10 ms).
 * steer: [[t (s), angle (deg, + right)], ...], linear in between. fault(t (ms from the start), pose) may spoil a pose.
 */
export function steered(id, icao, { v, steer, durS, fault = null }) {
  const T = 1000000000000, wb = perfOf(icao).wheelbaseCm / 100, R = Math.PI / 180, N = durS * 100, X = new Float64Array(N + 1), Z = new Float64Array(N + 1), A = new Float64Array(N + 1);
  const angle = (s) => { let i = 0; while (i < steer.length - 2 && steer[i + 1][0] <= s) i++; const [a, u] = steer[i], [b, w] = steer[i + 1]; return u + (w - u) * Math.max(0, Math.min(1, (s - a) / (b - a || 1))); };
  for (let i = 0; i < N; i++) { const d = angle((i + 0.5) / 100) * R, h = A[i] + v * Math.sin(d) / wb * 0.005; X[i + 1] = X[i] + v * 0.01 * Math.sin(h + d); Z[i + 1] = Z[i] - v * 0.01 * Math.cos(h + d); A[i + 1] = A[i] + v * Math.sin(d) / wb * 0.01; }
  const pose = (t) => { const u = Math.max(0, Math.min(N - 1e-6, (t - T) / 10)), i = Math.floor(u), k = u - i, f = (Q) => Q[i] + (Q[i + 1] - Q[i]) * k; const q = { x: f(X), z: f(Z), hdg: f(A) / R, y: 2.5, gs: v, noseGs: v, mainGs: v, vs: 0, pitch: 0, gear: 1, flaps: 0, spoilers: 0, ground: true, phase: 'taxi' }; q.ref = [q.x, q.z]; if (fault) fault(t - T, q); const g = [Math.sin(q.hdg * R), -Math.cos(q.hdg * R)]; q.main = [q.x - g[0] * wb, q.z - g[1] * wb]; return q; };
  return { id, af: 'af:' + id, icao, role: 'dep', stand: null, end: null, t0: T, t1: T + durS * 1000, pose };
}
/** 90 deg right and 45 deg left at 5 m/s, steered at 6 deg/s: must pass every kinematics row. Then the same path driven as line + arc
 *  (the angle steps, as without transition curves); with the body swinging to one side for some seconds (swing: 4 deg left before the right turn;
 *  bend: 8 deg on the straight between the right and the left turn, further into the first turn or back against it; its reference path is the way of the
 *  main gear, as a centreline is: the nose gear's own way overshoots every turn by some degrees); and with the nose gear leaving
 *  the path at once at 3 m/s while the main gear keeps its way (nose) */
export function smoothTaxi() {
  const S = [[0, 0], [10, 0], [14, 24], [20.2, 24], [24.2, 0], [34, 0], [37, -18], [41, -18], [44, 0], [60, 0]]; const swing = (a, b, deg) => (t, q) => { const u = (t / 1000 - a) / (b - a); if (u > 0 && u < 1) q.hdg += deg * Math.sin(Math.PI * u) ** 2; }, sw = (id, a, b, deg) => steered(id, 'A320', { v: 5, steer: S, durS: 58, fault: swing(a, b, deg) });
  const wb = perfOf('A320').wheelbaseCm / 100, R = Math.PI / 180, nose = (t, q) => { const k = Math.max(0, Math.min(4, t / 1000 - 27)) / 4; if (!k || k === 1) return; const a = q.hdg * R, d = Math.min(k, 1 - k) * 4 * 3 / wb; q.x += wb * (Math.sin(a + d) - Math.sin(a)); q.z -= wb * (Math.cos(a + d) - Math.cos(a)); q.hdg += d / R; };
  return { ok: steered('smooth', 'A320', { v: 5, steer: S, durS: 58 }), arc: steered('arc', 'A320', { v: 5, steer: [[0, 0], [12, 0], [12.01, 24], [22, 24], [22.01, 0], [60, 0]], durS: 58 }), swing: sw('swing', 4, 10, -4), bend: [8, -8].map(d => steered('bend', 'A320', { v: 5, steer: S, durS: 58, fault: (t, q) => { q.ref = [q.x - wb * Math.sin(q.hdg * R), q.z + wb * Math.cos(q.hdg * R)]; swing(24.5, 33.5, d)(t, q); } })), nose: steered('nose', 'A320', { v: 5, steer: S, durS: 58, fault: nose }) };
}
