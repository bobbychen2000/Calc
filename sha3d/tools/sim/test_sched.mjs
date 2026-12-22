// SHA Live 3D Phase 3 (package P3-C1): tests of the scheduler core (js/sim/{runway,notam,resv,sched,sim}.js). Node 22, no browser.
//   node tools/sim/test_sched.mjs                    everything, at most 2 processes at a time (about 3.5 min)
//   node tools/sim/test_sched.mjs scripted           the scripted cases of design s.7.2 (about 15 s)
//   node tools/sim/test_sched.mjs day:2026-11-12     a whole public day: state, runways, stands, waits (about 30 s; day:<date>:intowind = the other runway rule)
//   node tools/sim/test_sched.mjs same:2026-11-20    determinism: slices, two runs, scrubbing (about 40 s)
//   node tools/sim/test_sched.mjs switch:1            a direction switch on another day (1-4; about 15 s): old end, opposite take-offs, past unchanged
//   node tools/sim/test_sched.mjs cost               commit cost from 04:00 to 21:00 and for the day, memory
//   node tools/sim/test_sched.mjs wide               18 more days without the distances (about 3 min; wide:1 to wide:3 = a third each); not part of 'everything'
//   node tools/sim/test_sched.mjs gates:2026-11-20   the events and stand states played on the real gate engine (GL stub)
// Only aggregates are printed; public plans only (no overlay is read). Exit code 1 on any FAIL.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { buildSim, createSim } from '../../js/sim/sim.js';
import { buildDayPlan } from '../../js/sim/plan.js';
import { makeRouter } from '../../js/sim/router.js';
import { perfOf, WAKE, NM_CM } from '../../js/sim/perf.js';
import { runwayTimeline, reportAvailMs } from '../../js/sim/runway.js';
import { notamIndex } from '../../js/sim/notam.js';
import { RWY, runwayOf, corrOf } from '../../js/sim/resv.js';
import { runwayMode } from '../../js/env/wx/metar_zsss.js';
import { fnv1a32 } from '../../js/sim/rng.js';
import * as TJ from '../../js/sim/traj.js';
import * as BD from '../../js/sim/bodies.js';
import { TYPES } from '../../js/aircraft/types.js';
import { typeForIcao } from '../../js/aircraft/fit.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DATA = path.join(HERE, '../../data/');
const J = (n) => JSON.parse(fs.readFileSync(DATA + n, 'utf8'));
const inputs = J('sha_sim_inputs.json'), stands = J('sha_stands.json'), taxigraph = J('sha_taxigraph.json'), routes = J('sha_routes.json'), gateTimes = J('sha_gate_times.json');
const snapshot = J('sha_snapshot.json');
const MIN = 60000, H = 3600000;
let pass = 0, fail = 0; const ok = (name, cond, detail = '') => { (cond ? pass++ : fail++); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); return cond; };
/** a target that is not met and is documented: printed as FAIL (known), without an effect on the exit code */
let knownFails = 0; const known = (name, cond, detail, where) => { if (cond) return ok(name, true, detail); knownFails++; console.log(`FAIL (known: ${where}) ${name}: ${detail}`); return false; };
const info = (name, detail) => console.log(`INFO ${name}: ${detail}`);
const Q = (a, p) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const F = (a, k = 1000) => (a.length ? `p50 ${Math.round(Q(a, 0.5) / k)} / p90 ${Math.round(Q(a, 0.9) / k)} / max ${Math.round(Q(a, 1) / k)} s (n ${a.length})` : 'none');
const loc = (t) => new Date(t + 8 * H).toISOString().slice(11, 19);
const daySnap = (d) => snapshot.days.find(x => x.day === d);
let router = null; const base = () => router || (router = makeRouter(taxigraph, { table: routes, stands, slim: true }));
/** a sim over a public day (shared router: only the first run pays for the routes) or over a given plan */
function mk({ day, plan = null, reports, fresh = false, sched = {}, rule, imported = false }) {
  const pl = plan || buildDayPlan({ day, inputs, stands, notams: inputs.notams, gateTimes, opts: rule ? { rule } : {} });
  return createSim({ plan: pl, router: fresh ? makeRouter(taxigraph, { table: routes, stands, slim: true }) : base(), perf: perfOf, gateTimes, wx: { reports: reports || (daySnap(day) ? daySnap(day).metars : []) }, notams: inputs.notams,
    params: { sched: { minTurnNarrowMs: inputs.turnaround.minNarrowS * 1000, minTurnWideMs: inputs.turnaround.minWideS * 1000, ...sched } }, stands, routeTable: routes, taxigraph, imported });
}
const drawn = (icao) => TYPES[(typeForIcao(icao) || {}).t] || TYPES[perfOf(icao).typeKey];
const isParked = (a) => a.phase === 'gate' || a.phase === 'parked';
const body = (a) => { const b = BD.bodyOf(drawn(a.icao), a.tip[0], a.tip[1], a.hdg); b.a = a; b.mov = !isParked(a); return b; };

// ------------------------------------------------------------------ independent checks from the display trajectories
/** what each committed movement does on the runways, read from its trajectories (not from the scheduler's own records) */
function runwayUse(sim) {
  const arr = [], dep = [], cross = [], eb = [];
  for (const r of sim.records()) {
    if (r.gone) continue; const [a, b, c] = sim.trajs(r.id); const p = perfOf(r.m.icao), tail = p.lenCm - p.noseGearCm; const g = r.role === 'dep' ? b : c, rt = g.route; const at = (s) => TJ.timeAtS(g, Math.min(s, rt.lenCm)), tip = (s) => Math.max(0, s - p.noseGearCm);   // a strip is entered by the nose tip
    const leave = (s) => { for (const q of g.segs) if (q.s0Cm === s && q.s1Cm === s) return q.t1; return at(s); };   // a stop at the holding position ends when it moves off
    for (const x of rt.crossings) cross.push({ id: r.id, rw: x.runway, ref: x.ref, along: x.alongCm, a: leave(tip(x.sInCm)), b: at(x.sOutCm + tail) });
    if (r.role === 'arr') arr.push({ id: r.id, rw: runwayOf[r.end], end: r.end, thr: a.marks.thresholdMs, start: a.t0, td: a.t1, vac: g.marks.vacateTailMs, v: p.vappCms, wake: p.wake, exit: rt.exit.rwySCm, tail, a, b, g, narrow: !p.wide });
    else dep.push({ id: r.id, rw: runwayOf[r.end], end: r.end, strip: leave(tip(rt.lineup.holdSCm)), roll: c.t0, lof: c.marks.liftoffMs, far: c.marks.farEndMs, fade: c.marks.fadeMs, wake: p.wake, c });
    for (const k of rt.blocks) if (k.kind === 'endbox') {   // the station where the end-around crosses the extended centreline
      const R = routes.runwayEnds[k.end]; let best = null; for (let s = k.s0Cm; s <= k.s1Cm; s += 500) { const q = TJ.evalTraj({ ...g, segs: [{ t0: 0, t1: 1, s0Cm: s, s1Cm: s, v0Cms: 0, v1Cms: 0, aCms2: 0 }], t0: 0, t1: 1, phases: [] }, 0, {}); const lat = Math.abs((q.x * 100 - R.pCm[0]) * R.h[1] - (q.z * 100 - R.pCm[1]) * R.h[0]); if (!best || lat < best.lat) best = { lat, s }; }
      eb.push({ id: r.id, end: k.end, t: at(best.s), wait: r.stops.filter(x => x.kind === 'endbox').reduce((n, x) => n + x.b - x.a, 0) });
    }
  }
  return { arr, dep, cross, eb };
}
function checkRunways(tag, sim) {
  const U = runwayUse(sim); const { arr, dep, cross, eb } = U; const A = arr.sort((a, b) => a.thr - b.thr), D = dep.sort((a, b) => a.roll - b.roll); const bad = { spacing: 0, vacated: 0, inTrail: 0, dep: 0, depStrip: 0, crossArr: 0, crossDep: 0, mixed: 0, parallel: 0, box: 0, corridor: 0, opposite: 0 }; let opp = 1e15, late = 0; const gap = [], roll = [], cr = [];
  // metres of a landing's tail from its runway end at t, on the runway or already turning off
  const tailAt = (a, t) => { const tr = t < a.a.t1 ? a.a : t < a.b.t1 ? a.b : a.g, q = TJ.evalTraj(tr, t, {}), h = q.hdg * Math.PI / 180, L = (a.tail + 0) / 100, R = routes.runwayEnds[a.end]; const x = q.x - Math.sin(h) * L, z = q.z + Math.cos(h) * L; return (x - R.pCm[0] / 100) * R.h[0] + (z - R.pCm[1] / 100) * R.h[1]; };
  for (let i = 1; i < A.length; i++) for (let j = i - 1; j >= 0 && A[i].thr - A[j].thr < 10 * MIN; j--) {
    const p = A[j], q = A[i]; if (p.end !== q.end) continue; const D0 = Math.max(500000, Math.round((WAKE.arrNM[p.wake + '>' + q.wake] || 0) * NM_CM)); const d = q.v * (q.thr - p.thr) / 1000; if (j === i - 1) gap.push(q.thr - p.thr);
    if (d < D0 - 2 * q.v / 1000) bad.spacing++; if (q.thr < p.vac) bad.vacated++;
    const ts = Math.max(q.start, p.start); if (ts < p.thr) { const sep = TJ.sAt(p.a, ts) - TJ.sAt(q.a, ts); if (sep < 463000 - 20000) bad.inTrail++; }
  }
  for (let i = 1; i < D.length; i++) { const p = D[i - 1], q = D[i]; if (p.rw !== q.rw) continue; roll.push(q.roll - p.roll); const w = 1000 * (WAKE.depS[p.wake + '>' + q.wake] ?? WAKE.depS[p.wake + '>*'] ?? WAKE.depS.default); if (q.roll - p.roll < w) bad.dep++; if (q.strip < p.lof) bad.depStrip++; if (q.end !== p.end) { opp = Math.min(opp, q.strip - p.lof); if (q.strip < Math.min(p.fade, p.lof + 120000)) bad.opposite++; } }
  for (const c of cross) {
    for (const a of A) { if (a.rw !== c.rw || Math.abs(a.thr - c.a) > 10 * MIN) continue; const al = c.along[a.end] / 100; if (c.b <= a.thr - 10000 + 5) continue; if (c.b > a.thr && c.a < a.vac && c.a >= a.thr && al < a.exit / 100) { if (tailAt(a, c.a) < al + 10) bad.crossArr++; if (al > a.b.segs[a.b.segs.length - 1].s1Cm / 100 - a.tail / 100) late++; } else if (c.a < a.thr + 12000 && c.b > a.thr - 10000) bad.crossArr++; if (c.a >= a.thr) cr.push(c.a - a.thr); }
    for (const d of D) if (d.rw === c.rw && c.b > d.strip && c.a < Math.max(d.lof, d.roll + 40000)) bad.crossDep++;
  }
  for (const a of A) for (const d of D) { if (Math.abs(a.td - d.roll) > 10 * MIN) continue; if (a.rw === d.rw) { if (d.strip < a.vac && d.far > a.thr) bad.mixed++; } else if (d.roll > a.td - 40000 && d.roll < a.td + 10000) bad.parallel++; }
  for (const e of eb) for (const d of D) { if (Math.abs(e.t - d.roll) > 5 * MIN || runwayOf[e.end] !== d.rw) continue; if (e.end === d.end ? e.t > d.roll - 5000 && e.t < d.roll + 30000 : e.t > d.lof && e.t < d.lof + 30000) bad.box++; }
  const C = { N: [], S: [] }; for (const a of A) C[corrOf(a.end, 'arr')].push(['in', a.start, a.thr]); for (const d of D) C[corrOf(d.end, 'dep')].push(['out', d.roll, d.fade]);
  for (const k in C) for (const x of C[k]) for (const y of C[k]) if (x[0] === 'in' && y[0] === 'out' && x[1] < y[2] + RWY.corridorGapMs && x[2] > y[1] - RWY.corridorGapMs) bad.corridor++;
  ok(`${tag} runways: spacing, wake, strip, crossing, parallel, end-around, corridor and opposite take-off rules on the trajectories`, Object.values(bad).every(n => n === 0), JSON.stringify(bad));
  info(`${tag} runway use`, `${A.length} landings, ${D.length} take-offs, ${cross.length} crossings (${late} behind a landing that is turning off there), ${eb.length} end-around passes; threshold gap ${F(gap)}; roll-start gap ${F(roll.filter(x => x < 30 * MIN))}${opp < 1e15 ? `; take-offs from opposite ends: the second enters the strip ${Math.round(opp / 1000)} s after the liftoff or later` : ''}`);
  return U;
}
/** planform overlaps between any two aircraft on the ground at 5 s, and ground aircraft on a strip when an arrival crosses its threshold */
function checkOverlaps(tag, sim, a, b, step = 5000) {
  const P = new Map(); let mm = 0, mp = 0, n = 0, air = 0, near = 1e9; const maxStand = new Map(); let jump = 0; const last = new Map(); let peak = 0;
  for (let t = a; t < b; t += step) {
    const s = sim.stateAt(t); n++; const B = []; const ids = new Set(); let mv = 0;
    for (const x of s.aircraft) { if (ids.has(x.id)) P.set('twice ' + x.id, t); ids.add(x.id); if (!x.ground) { air++; continue; } const k = body(x); if (k.mov) mv++; B.push(k);
      const q = last.get(x.id); if (q && q.t === t - step && Math.sqrt((q.x - x.nose[0]) ** 2 + (q.z - x.nose[1]) ** 2) > Math.max(q.v, x.noseGs, 1) * step / 1000 * 1.6 + 8 && x.gs < 25) jump++; last.set(x.id, { t, x: x.nose[0], z: x.nose[1], v: x.noseGs }); }
    peak = Math.max(peak, mv);
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      if (!B[i].mov && !B[j].mov) continue; const dx = B[i].nose[0] - B[j].nose[0], dz = B[i].nose[1] - B[j].nose[1]; if (dx * dx + dz * dz > 22500) continue;
      if (BD.overlaps(B[i], B[j], 0)) { const m2 = B[i].mov && B[j].mov; if (m2) mm++; else mp++; const k = B[i].a.mv + '|' + B[j].a.mv; if (!P.has(k)) P.set(k, `${loc(t)} ${B[i].a.icao} ${B[i].a.phase} / ${B[j].a.icao} ${B[j].a.phase} at ${Math.round(B[i].nose[0])}, ${Math.round(B[i].nose[1])}`); }
      else if (B[i].mov && B[j].mov && near > 3) { const c = BD.clearance(B[i], B[j], near < 20 ? near : 20); if (c < near) near = c; }
    }
    for (const [k, v] of s.stands) if (v.parked) maxStand.set(k, (maxStand.get(k) || 0) + 1);
  }
  ok(`${tag} planform overlaps at ${step / 1000} s: moving / moving and moving / parked`, mm === 0 && mp === 0, `${mm} / ${mp} in ${n} samples ${[...P.values()].slice(0, 4).join('; ')}`);
  info(`${tag} state samples`, `${n}, up to ${peak} aircraft moving on the ground, smallest clearance between two moving aircraft ${near.toFixed(1)} m`);
  ok(`${tag} no aircraft drawn twice, no jump between 5 s samples`, jump === 0 && ![...P.keys()].some(k => k.startsWith('twice')), `${jump} jumps`);
  return { mm, mp };
}
// Planforms as polygons (own code: neither bodies.js, which tests points, nor the scheduler's separation test): the exact distance of two outlines
const polyOf = (T) => {
  const L = T.L, R = T.R, P = [[[0, -0.3 * R], [0, 0.3 * R], [1.2 * R, 0.8 * R], [2.5 * R, R], [L - 3 * R, R], [L, 0.2 * R], [L, -0.2 * R], [L - 3 * R, -R], [2.5 * R, -R], [1.2 * R, -0.8 * R]]];
  const half = (le, span, rc, tc, sw, y0) => { const h = span / 2, x = le + (h - y0) * Math.tan(sw * Math.PI / 180); for (const k of [1, -1]) P.push([[le, k * y0], [x, k * h], [x + tc, k * h], [le + rc, k * y0]]); };
  half(T.wing.rootLE, T.wing.span, T.wing.rootC, T.wing.tipC, T.wing.sweep || 27, 0.88 * R); if (T.hstab) half(T.hstab.x, T.hstab.span, T.hstab.rootC || 3, T.hstab.tipC || 1.5, T.hstab.sweep || 30, 0); return P;   // (the wing from the fuselage side, as js/aircraft/model.js)
};
const polyCache = new Map();
/** the outline of an aircraft at a pose: {P: polygons in world metres, x, z, r: a circle around them} */
function outline(icao, tip, hdg) {
  let c = polyCache.get(icao); if (!c) { const T = drawn(icao), P = polyOf(T); let r = 0; for (const p of P) for (const [a, b] of p) r = Math.max(r, Math.hypot(a - T.L / 2, b)); polyCache.set(icao, c = { P, r, m: T.L / 2 }); }
  const h = hdg * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h); return { P: c.P.map(p => p.map(([a, b]) => [tip[0] - fx * a - fz * b, tip[1] - fz * a + fx * b])), x: tip[0] - fx * c.m, z: tip[1] - fz * c.m, r: c.r };
}
const segD = (a, b, p) => { const ex = b[0] - a[0], ez = b[1] - a[1], q = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(a[0] + ex * q - p[0], a[1] + ez * q - p[1]); };
const inPoly = (P, q) => { let w = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > q[1]) !== (P[j][1] > q[1]) && q[0] < (P[j][0] - P[i][0]) * (q[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) w = !w; return w; };
const crossing = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
function distOf(A, B, lim) {   // metres, 0 on contact; >= lim is returned as it is found (circles)
  const g = Math.hypot(A.x - B.x, A.z - B.z) - A.r - B.r; if (g >= lim) return g; let m = 1e9;
  for (const p of A.P) for (const q of B.P) {
    if (inPoly(p, q[0]) || inPoly(q, p[0])) return 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; for (let j = 0; j < q.length; j++) { const c = q[j], d = q[(j + 1) % q.length]; if (crossing(a, b, c, d)) return 0; m = Math.min(m, segD(a, b, c), segD(c, d, a)); } }
  } return m;
}
/** the smallest distance (m) of movement r on the ground to the aircraft of movement d while that one stands at its stand (every 0.5 s) */
function parkedGap(sim, r, d) {
  let m = 1e9; const [a, b] = r.role === 'arr' ? [r.taxi0, r.on] : [r.off, r.roll], A = d.role === 'arr' ? [d.on, d.v.dep && sim.record(d.v.dep) ? sim.record(d.v.dep).off : 9e15] : [d.v.arr ? sim.record(d.v.arr).on : -1, d.off];
  for (let t = Math.ceil(Math.max(a, A[0])); t < Math.min(b, A[1]); t += 500) { const L = sim.stateAt(t).aircraft, x = L.find(q => q.mv === r.id), y = L.find(q => q.id === d.m.af); if (x && y && x !== y) m = Math.min(m, distOf(outline(x.icao, x.tip, x.hdg), outline(y.icao, y.tip, y.hdg), m)); } return m;
}
/**
 * The smallest distance of every pair of moving aircraft, and of moving to parked ones, over the whole day: 1 s samples, refined to 0.1 s
 * wherever a pair could come closer than 12 m in between. Contacts last 0.3-0.5 s, so the 5 s samples of checkOverlaps miss them.
 */
function checkClearance(tag, sim, a = sim.plan.t0, b = sim.plan.t1) {
  const M = []; for (const r of sim.records()) { if (r.gone) continue; const q = sim.trajs(r.id).filter(t => t.kind === 'push' || t.kind === 'ground' || t.kind === 'landing' || t.kind === 'takeoff'); const t0 = q[0].t0, t1 = r.role === 'dep' ? r.lof : r.on; if (t1 <= a || t0 >= b) continue; M.push({ r, q, t0: Math.max(a, t0), t1: Math.min(b, t1) }); }
  M.sort((x, y) => x.t0 - y.t0); const pose = {}; const at = (m, t) => { const tr = m.q.find(g => t < g.t1) || m.q[m.q.length - 1]; TJ.evalTraj(tr, t, pose); return outline(m.r.m.icao, pose.tip, pose.hdg); };
  const parked = []; for (const L of sim._sched().visits.values()) for (const v of L) { const D = v.dep && sim.record(v.dep), A = v.arr && sim.record(v.arr); if (v.arr && (!A || A.gone)) continue; const m = sim._sched().mv.get(v.arr || v.dep), p = perfOf(m.icao), s = stands.stands.find(x => x.name === v.stand), h = s.hdg * Math.PI / 180; const k = p.noseGearCm / 100; parked.push({ v, a: A ? A.on : sim.plan.t0, b: D && !D.gone ? D.off : sim.plan.t1, stand: v.stand, wide: p.spanCm > 3650, o: outline(m.icao, [s.nose[0] + Math.sin(h) * k, s.nose[1] - Math.cos(h) * k], s.hdg) }); }
  const mm = new Map(), mp = new Map(); const low = (M, k, d, t, x) => { const e = M.get(k); if (!e || d < e.d) M.set(k, { d, t, x }); }; let act = [], n = 0;
  for (let t = Math.ceil(a / 1000) * 1000, i = 0; t < b; t += 1000) {
    while (i < M.length && M[i].t0 <= t) act.push(M[i++]); act = act.filter(m => m.t1 > t); for (const m of act) { m.o = at(m, t); n++; }
    for (let j = 0; j < act.length; j++) {
      const A = act[j], own = A.r.stand;
      for (let k = j + 1; k < act.length; k++) {
        const B = act[k]; if (Math.hypot(A.o.x - B.o.x, A.o.z - B.o.z) - A.o.r - B.o.r > 32) continue; const key = A.r.id + '|' + B.r.id; const d = distOf(A.o, B.o, 1e9); low(mm, key, d, t, [A, B]); if (d >= 32) continue;
        for (let u = -450; u < 550; u += 100) if (u && t + u > Math.max(A.t0, B.t0) && t + u < Math.min(A.t1, B.t1)) low(mm, key, distOf(at(A, t + u), at(B, t + u), 1e9), t + u, [A, B]);
      }
      for (const p of parked) { if (p.stand === own || p.a > t || p.b <= t) continue; const dx = p.o.x - A.o.x, dz = p.o.z - A.o.z, c = A.o.r + p.o.r + 8; if (dx * dx + dz * dz > c * c) continue; low(mp, A.r.id + '|' + p.stand, distOf(A.o, p.o, 1e9), t, [A, p]); }
    }
  }
  const D = [...mm.values()].sort((x, y) => x.d - y.d), Dp = [...mp.values()].sort((x, y) => x.d - y.d); const say = (e) => `${e.d.toFixed(1)} m at ${loc(e.t)} (${e.x.map(q => (q.r ? q.r.m.icao + ' ' + q.r.stand : 'parked ' + q.stand)).join(' / ')})`;
  // to parked aircraft: near its own stand (the push, the start-up, the last 80 m of the lead-in) the stand layout decides, elsewhere 4.5 m (code C) / 7.5 m (wide-bodies)
  const nearStand = (e) => { const [A] = e.x, g = A.q.find(q => q.kind === 'ground'); return A.r.role === 'dep' ? e.t <= A.r.taxi0 + 3000 : TJ.sAt(g, e.t) >= g.route.lenCm - 8000; }; const tight = Dp.filter(e => !nearStand(e) && e.d < (perfOf(e.x[0].r.m.icao).spanCm > 3650 ? 7.3 : 4.3));
  ok(`${tag} outlines of two moving aircraft (0.1 s): 10 m or more apart`, !D.length || D[0].d >= 9.8, `${D.filter(e => e.d < 9.8).length} pairs closer, 0 m: ${D.filter(e => e.d === 0).length}; smallest ${D.slice(0, 2).map(say).join(', ')}; ${n} poses`);
  ok(`${tag} outlines of moving and parked aircraft (1 s): no contact`, !Dp.length || Dp[0].d > 0.9, `smallest ${Dp.slice(0, 2).map(say).join(', ')}; away from their own stand closer than 4.5 / 7.5 m: ${tight.length}${tight.length ? ' (' + tight.slice(0, 3).map(say).join(', ') + ')' : ''}`);
}
/** taxiing in trail (design s.5; CCAR-93TM-R5 art. 299 (3) asks for 50 m): from the nose of one aircraft to the tail of the one ahead in line with it, both faster than 2 m/s, every 0.5 s */
function checkTrail(tag, sim, a = sim.plan.t0, b = sim.plan.t1) {
  const M = sim.records().filter(r => !r.gone).map(r => ({ r, T: drawn(r.m.icao), q: sim.trajs(r.id).filter(t => t.kind !== 'approach'), t0: r.role === 'dep' ? r.taxi0 : r.td, t1: r.role === 'dep' ? r.lof : r.on })).filter(m => m.t1 > a && m.t0 < b).sort((x, y) => x.t0 - y.t0); let act = [], i = 0; const o = {}, P = new Map();
  for (let t = a; t < b; t += 500) {
    while (i < M.length && M[i].t0 <= t) act.push(M[i++]); act = act.filter(m => m.t1 > t); const B = []; for (const m of act) { TJ.evalTraj(m.q.find(g => t < g.t1) || m.q[m.q.length - 1], t, o); if (o.gs <= 2) continue; const h = o.hdg * Math.PI / 180, f = [Math.sin(h), -Math.cos(h)], n = m.T.xNose, l = n - m.T.L; B.push({ m, f, tip: [o.x + f[0] * n, o.z + f[1] * n], tail: [o.x + f[0] * l, o.z + f[1] * l] }); }
    for (const x of B) for (const y of B) { if (x === y || x.f[0] * y.f[0] + x.f[1] * y.f[1] < 0.86) continue; const dx = y.tail[0] - x.tip[0], dz = y.tail[1] - x.tip[1], d = dx * x.f[0] + dz * x.f[1]; if (d < 0 || d > 150 || Math.abs(dz * x.f[0] - dx * x.f[1]) > 8) continue; const k = x.m.r.id + '|' + y.m.r.id, e = P.get(k); if (!e || d < e.d) P.set(k, { d, t }); }
  }
  const L = [...P].sort((x, y) => x[1].d - y[1].d); ok(`${tag} taxiing in trail: 60 m or more from nose to tail`, !L.length || L[0][1].d >= 59.5, `${L.length} pairs within 150 m, ${L.filter(e => e[1].d < 60).length} closer than 60 m; smallest ${L.slice(0, 2).map(([k, e]) => `${e.d.toFixed(1)} m at ${loc(e.t)} (${k})`).join(', ')}`);
}
/** stops on the taxiways within the cap, no departure of the day before it begins */
function checkStart(tag, sim, D) {
  const P = sim.info().params.SCHED, T6 = sim.plan.t0 + 2 * H, cap = D.filter(r => waitOf(r) > P.taxiCapMs), E = D.filter(r => r.m.tSched >= T6 && r.roll < T6 + 5 * MIN); const early = D.filter(r => r.m.tSched >= T6 && r.roll < T6);
  ok(`${tag} no departure stands on the taxiways for more than 6 min in all (it waits at its stand)`, cap.length === 0, `${cap.length} over, longest ${Math.round(Math.max(...D.map(r => waitOf(r))) / 1000)} s; ${sim._sched().stats.capped} held at the stand for it`);
  ok(`${tag} departures scheduled from 06:00 on do not roll before 06:00 nor stand at the runway for it`, early.length === 0 && E.every(r => waitOf(r) <= 2 * MIN), `${early.length} before 06:00; rolls 06:00-06:05: ${E.map(r => `${loc(r.roll)}, off-block ${loc(r.off)} (planned ${loc(r.m.tBlock)}), stops ${Math.round(waitOf(r) / 1000)} s`).join('; ') || 'none'}`);
}
/** every phase change, 1 ms before and after: position, height, heading and pitch must not jump (package B's trajectories, the parked pose, the liftoff).
 *  Limit 5 cm: the taxi route of an arrival starts up to 6 cm beside the runway axis (package B), 28 mm more way than the speed gives in 2 ms */
function checkJoints(tag, sim) {
  let n = 0, wp = 0, wh = 0, wy = 0, wt = 0, w = ''; const dA = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  for (const r of sim.records()) { if (r.gone) continue; const T = new Set(); for (const tr of sim.trajs(r.id)) { T.add(tr.t0); T.add(tr.t1); for (const [t] of tr.phases) T.add(t); } if (r.role === 'dep') T.add(r.lof); T.delete(r.role === 'dep' ? r.t1 : r.t0);
    for (const t of T) { if (t - 1 < sim.plan.t0) continue; const [a, b] = [-1, 1].map(d => sim.stateAt(t + d).aircraft.find(x => x.id === r.m.af)); if (!a || !b) { wp = 1e9; w = `${r.id} missing at ${loc(t)}`; continue; }
      n++; const p = Math.max(0, Math.hypot(a.x - b.x, a.z - b.z) - Math.max(a.gs, b.gs, a.noseGs || 0) * 0.002), h = dA(a.hdg, b.hdg); if (p > wp) { wp = p; w = `${r.id} ${a.phase} > ${b.phase} at ${loc(t)}`; } wh = Math.max(wh, h); wy = Math.max(wy, Math.abs(a.y - b.y)); wt = Math.max(wt, Math.abs(a.pitch - b.pitch)); } }
  ok(`${tag} no jump at any phase change (1 ms before and after)`, wp <= 0.05 && wh <= 0.1 && wy <= 0.2 && wt <= 0.1, `${n} changes: position ${wp.toFixed(3)} m, heading ${wh.toFixed(3)} deg, height ${wy.toFixed(3)} m, pitch ${wt.toFixed(3)} deg; worst ${w}`);
}
/** pushes: the turn of the aircraft (degrees per second, 1 s steps) */
function checkPushes(tag, sim) {
  const L = []; for (const r of sim.records()) { if (r.gone || r.role !== 'dep') continue; const p = sim.trajs(r.id)[0]; let m = 0, last = null; for (let t = p.t0; t <= r.pushEnd; t += 1000) { const h = TJ.evalTraj(p, t, {}).hdg; if (last != null) { const d = Math.abs(h - last) % 360; m = Math.max(m, d > 180 ? 360 - d : d); } last = h; } L.push([m, r]); } L.sort((a, b) => b[0] - a[0]);
  ok(`${tag} pushes turn at 5 deg/s at most`, L[0][0] <= 5, `fastest ${L[0][0].toFixed(1)} deg/s (${L[0][1].m.icao} from ${L[0][1].stand}), median ${Q(L.map(x => x[0]), 0.5).toFixed(1)}`);
}
/** stops of more than a minute away from the runway, crossing and end-around holds */
function reportStops(tag, D, A) {
  const S = (L, k) => L.flatMap(r => r.stops.filter(s => k.includes(s.kind) && s.b - s.a > 60000).map(s => s.b - s.a)); info(`${tag} stops of more than 1 min elsewhere on a taxiway`, `departures ${F(S(D, ['block', 'queue']))}, arrivals ${F(S(A, ['block', 'queue']))}; crossing holds for more than 2 min: ${D.filter(r => r.stops.some(s => s.kind === 'rwyhold' && s.b - s.a > 120000)).length}`);
}
function checkStands(tag, sim) {
  const L = new Map(); let bad = 0, excl = 0, gapMin = 1e15, adj = 0, bridge = 0; const V = []; const sch = sim._sched();
  for (const q of sch.visits.values()) for (const v of q) { const A = v.arr ? sim.record(v.arr) : null, D = v.dep ? sim.record(v.dep) : null; if (v.arr && (!A || A.gone)) continue; V.push({ s: v.stand, a: v.parked0 ? sim.plan.t0 : A.on, b: D && !D.gone ? D.pushEnd : sim.plan.t1 + 12 * H, in: A ? (A.stops.find(x => x.kind === 'leadin') || { b: A.on }).b : null, off: D && !D.gone ? D.off : null, D }); }
  for (const v of V) { if (!L.has(v.s)) L.set(v.s, []); L.get(v.s).push(v); }
  for (const [s, l] of L) { l.sort((x, y) => x.a - y.a); for (let i = 1; i < l.length; i++) { if ((l[i].in ?? l[i].a) < l[i - 1].b) bad++; else gapMin = Math.min(gapMin, l[i].a - l[i - 1].b); }
    for (const e of (stands.stands.find(x => x.name === s).excl || [])) for (const x of l) for (const y of L.get(e) || []) if ((x.in ?? x.a) < y.b && (y.in ?? y.a) < x.b) excl++;
    for (const n of sch.stand.get(s).adj) for (const x of l) for (const y of L.get(n) || []) { const X = [x.in != null ? [x.in, x.a] : null, x.off != null ? [x.off, x.b] : null], Y = [y.in != null ? [y.in, y.a] : null, y.off != null ? [y.off, y.b] : null]; for (const p of X) for (const q of Y) if (p && q && p[0] < q[1] && q[0] < p[1]) adj++; } }
  for (const r of sim.records()) if (r.role === 'dep' && !r.gone) { const row = gateTimes.stands[r.stand] && gateTimes.stands[r.stand][r.m.typeKey]; if (row && r.off - r.undock < Math.max(150000, row[1] * 1000 + 15000) - 1) bridge++; }
  ok(`${tag} stands: double occupied 0, exclusive pairs 0, neighbours moving together 0, undock lead kept`, bad + excl + adj + bridge === 0, `${bad} / ${excl} / ${adj / 2} / ${bridge}; smallest gap between push end and next on-block ${Math.round(gapMin / 1000)} s`);
}
function checkResv(tag, sim) { const R = sim._sched().resv; const v = R.violations(), h = R.headOn(); ok(`${tag} reservation violations`, v.length + h.length === 0, `${v.length} + ${h.length} head-on in ${R.n} reservations on ${R.name.length} resources ${v.slice(0, 2).map(x => x.id).join()}`); }
function checkTimes(tag, sim) {   // the commit record against the display trajectories
  let bad = 0, n = 0; for (const r of sim.records()) { if (r.gone) continue; n++; const q = sim.trajs(r.id); const e = r.role === 'dep' ? Math.max(Math.abs(q[0].t1 - r.taxi0), Math.abs(q[1].t1 - r.roll), Math.abs(q[2].marks.liftoffMs - r.lof)) : Math.max(Math.abs(q[1].t1 - r.taxi0), Math.abs(q[2].t1 - r.on), Math.abs(q[2].marks.vacateTailMs - r.vac)); if (e > 1) bad++; }
  ok(`${tag} commit times = display trajectories (1 ms)`, bad === 0, `${bad} of ${n}`);
}
/** take-offs in the old direction after the first take-off in the new one */
function lateOldEnd(sim) { const D = sim.records().filter(r => !r.gone && r.role === 'dep').sort((a, b) => a.roll - b.roll), S = sim.info().switches; return D.filter((r, i) => { const s = S.filter(x => x.t < r.roll).pop(); return s && r.dir !== s.to && D.some((q, j) => j < i && q.roll > s.t && q.dir === s.to); }); }
const waitOf = (r, k) => r.stops.filter(s => !k || s.kind === k).reduce((n, s) => n + s.b - s.a, 0);
const stateHash = (sim, t) => { const s = sim.stateAt(t); const r3 = (x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x); const o = [s.aircraft.map(a => [a.id, a.mv, a.phase, a.stand, r3(a.x), r3(a.z), r3(a.y), r3(a.hdg), r3(a.gs)]), [...s.stands].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, v.af, v.state, v.since, v.service, v.tDock, v.tUndock, v.tPush, v.prev ? v.prev.tPush : null]), s.runway.dir, s.runway.arr, s.runway.dep]; return fnv1a32(JSON.stringify(o)); };

// ------------------------------------------------------------------ whole days
function dayTest(day, rule) {
  const tag = day.slice(5) + (rule ? ' ' + rule : ''); const T0 = performance.now(); const sim = mk({ day, rule }); const M = {}; let nMath = 0; for (const k of ['sin', 'cos', 'tan', 'atan', 'atan2', 'hypot', 'exp', 'pow', 'log', 'asin', 'acos', 'random']) { M[k] = Math[k]; Math[k] = (...a) => { nMath++; return M[k](...a); }; }
  const p0 = performance.now(); const c = sim.commitUntil(sim.plan.t1); const ms = performance.now() - p0; for (const k in M) Math[k] = M[k];
  const R = sim.records().filter(r => !r.gone), D = R.filter(r => r.role === 'dep'), A = R.filter(r => r.role === 'arr'), st = sim.stats();
  ok(`${tag} the whole day commits`, c.done && c.pending === 0, `${c.committed} commits in ${Math.round(ms)} ms (routes ${st.ms.route}, trajectories ${st.ms.traj}, preparation ${st.ms.prepare}, search ${st.ms.search}, outlines ${st.ms.outline}); hashes ${JSON.stringify(sim.hashes())}`);
  ok(`${tag} no transcendental or random call inside a commit`, nMath === 0, `${nMath} calls`);
  ok(`${tag} dropped 0`, st.dropped === 0, `dropped ${st.dropped}, diverted ${st.diverted}, stands re-allocated ${st.realloc}, re-planned at a switch ${st.replanned} (kept the old end ${st.keptOldEnd})`);
  checkResv(tag, sim); checkTimes(tag, sim); const U = checkRunways(tag, sim); checkStands(tag, sim);
  const cw = D.filter(r => U.cross.some(c => c.id === r.id)).map(r => waitOf(r, 'rwyhold')); const hold = D.map(r => waitOf(r, 'lineup')), gate = D.map(r => r.off - r.want), air = A.map(r => r.td - r.want);
  info(`${tag} waits: runway hold`, F(hold)); info(`${tag} waits: crossing hold (departures)`, F(cw)); info(`${tag} waits: crossing hold (arrivals over 18R/36L)`, F(A.filter(r => U.cross.some(c => c.id === r.id)).map(r => waitOf(r, 'rwyhold'))));
  info(`${tag} waits: at the stand beyond the planned off-block`, F(gate)); info(`${tag} waits: arrival later than planned`, F(air)); info(`${tag} waits: end-around hold`, F(U.eb.map(e => e.wait)));
  info(`${tag} waits: whole taxi-out / taxi-in`, F(D.map(r => waitOf(r))) + ' / ' + F(A.map(r => waitOf(r) - 5000)));
  ok(`${tag} crossing wait p90 <= 5 min`, Q(cw, 0.9) <= 5 * MIN, F(cw));
  reportStops(tag, D, A); checkPushes(tag, sim); const late = lateOldEnd(sim); ok(`${tag} after a direction switch no take-off from the old end once the new one is in use`, late.length === 0, `${sim.info().switches.length} switches, ${late.length} such take-offs, ${sim._sched().stats.rearranged} arrivals re-planned for a departure`);
  const longest = Math.max(...R.flatMap(r => r.stops.map(s => s.b - s.a)), 0); ok(`${tag} no aircraft stands on a taxiway for 20 min (one stop, or all stops of one movement)`, longest < 20 * MIN && Math.max(...R.map(r => waitOf(r))) < 20 * MIN, `longest stop ${Math.round(longest / 1000)} s, longest sum ${Math.round(Math.max(...R.map(r => waitOf(r))) / 1000)} s`);
  const nr = U.arr.filter(a => a.narrow).map(a => a.vac - a.td); info(`${tag} ROT touchdown -> tail clear`, `narrow-bodies ${F(nr)}, ${(100 * nr.filter(x => x <= 50000).length / nr.length).toFixed(0)} % within 50 s; wide-bodies ${F(U.arr.filter(a => !a.narrow).map(a => a.vac - a.td))}`);
  // movements per hour against the plan: the runway times of the plan and of the schedule
  const hr = (t) => new Date(t + 8 * H).getUTCHours(); const n = { ps: Array(24).fill(0), pd: Array(24).fill(0), ss: Array(24).fill(0), sd: Array(24).fill(0) }; for (const m of sim.plan.movements) n[m.role === 'arr' ? 'ps' : 'pd'][hr(m.tRwy)]++; for (const r of A) n.ss[hr(r.td)]++; for (const r of D) n.sd[hr(r.roll)]++;
  let worst = 0; for (let h = 0; h < 24; h++) worst = Math.max(worst, Math.abs(n.ps[h] - n.ss[h]), Math.abs(n.pd[h] - n.sd[h]));
  info(`${tag} landings per hour 04-03, plan / schedule`, [...Array(24)].map((_, i) => (i + 4) % 24).map(h => `${n.ps[h]}/${n.ss[h]}`).join(' ')); info(`${tag} take-offs per hour 04-03, plan / schedule`, [...Array(24)].map((_, i) => (i + 4) % 24).map(h => `${n.pd[h]}/${n.sd[h]}`).join(' '));
  ok(`${tag} every movement of the plan is drawn; hourly counts within 7 of the plan`, R.length + st.diverted === sim.plan.movements.length && worst <= 7, `${R.length} of ${sim.plan.movements.length}, largest hourly difference ${worst}; runway time against the plan: take-off ${F(D.map(r => r.roll - r.m.tRwy))}, landing ${F(A.map(r => r.td - r.m.tRwy))}`);
  const p1 = performance.now(); checkClearance(tag, sim); checkTrail(tag, sim); checkStart(tag, sim, D); checkJoints(tag, sim); checkOverlaps(tag, sim, sim.plan.t0, sim.plan.t1); info(`${tag} time`, `${((performance.now() - T0) / 1000).toFixed(0)} s, state sampling ${((performance.now() - p1) / 1000).toFixed(0)} s`);
}

// ------------------------------------------------------------------ determinism and scrubbing
function sameTest(day) {
  const tag = day.slice(5) + ' same:'; const a = mk({ day }); const t0 = a.plan.t0, t1 = a.plan.t1; a.commitUntil(t1); const ha = JSON.stringify(a.hashes()); const T = [...Array(50)].map((_, i) => t0 + Math.round((i + 0.5) * (t1 - t0) / 50) + i * 137); const sa = T.map(t => stateHash(a, t));
  const b = mk({ day, fresh: true }); b.commitUntil(t1); ok(`${tag} two runs identical (a new router, cold caches)`, JSON.stringify(b.hashes()) === ha && T.every((t, i) => stateHash(b, t) === sa[i]), ha);
  // sliced: 0.3 ms budgets, uneven steps, states read on the way (only the commits up to t are done then)
  const c = mk({ day }); let slices = 0, early = 0, t = t0, k = 0; while (t < t1) { t = Math.min(t1, t + (7 + (k++ * 13) % 41) * MIN); let r; do { r = c.commitUntil(t, 0.3); slices++; } while (!r.done); while (early < T.length && T[early] <= t) { if (stateHash(c, T[early]) !== sa[early]) c.bad = (c.bad || 0) + 1; early++; } }
  ok(`${tag} sliced = unsliced (commit hash, 50 states read while the later commits are still open)`, JSON.stringify(c.hashes()) === ha && !c.bad && early === 50, `${slices} slices, ${c.bad || 0} of ${early} states differ`);
  openTest(tag, a, () => mk({ day }));
  let bad = 0; for (let i = 0; i < 50; i++) { const j = (i * 37 + 11) % 50; if (stateHash(a, T[j]) !== sa[j]) bad++; } ok(`${tag} scrubbing in any order gives the same states`, bad === 0, `${bad} of 50 differ`);
  // live: reports arrive one by one (each is given to the sim when it becomes available)
  feedTest(tag, a, daySnap(day).metars, (reports) => mk({ day, reports }));
  // events: one call = many calls; ordered; the stand states follow them
  const e1 = a.events(t0 - 1, t1), e2 = []; for (let q = t0 - 1; q < t1; q += 97001) e2.push(...a.events(q, Math.min(t1, q + 97001))); ok(`${tag} events: one window = many windows`, JSON.stringify(e1.map(e => [e.t, e.kind, e.mv, e.stand])) === JSON.stringify(e2.map(e => [e.t, e.kind, e.mv, e.stand])), `${e1.length} events ${JSON.stringify(e1.reduce((o, e) => { o[e.kind] = (o[e.kind] || 0) + 1; return o; }, {}))}`);
}

/** live mode: every report is given to the sim when it becomes available */
function feedTest(tag, a, reports, make) {
  const t0 = a.plan.t0, t1 = a.plan.t1, L = reports.slice().sort((x, y) => reportAvailMs(x) - reportAvailMs(y)), d = make(L.filter(r => reportAvailMs(r) <= t0)); let resets = 0; for (let i = 0; i < L.length; i++) { const av = reportAvailMs(L[i]); if (av <= t0 || av > t1) continue; d.commitUntil(av - 1, i % 2 ? 0.3 : Infinity); d.commitUntil(av - 1); if (d.setReports(L.slice(0, i + 1)).reset) resets++; } d.commitUntil(t1);
  ok(`${tag} reports fed one by one = the whole list at once`, JSON.stringify(d.hashes()) === JSON.stringify(a.hashes()) && resets === 0, `${resets} restarts, ${d.info().switches.length} direction switches`);
}
/** a later decision that is half made stays open while states, events and pendingAt are asked for; what they say equals the finished day `a`. ev: only decisions of events (switch, low visibility) */
function openTest(tag, a, make, ev = false) {
  const b = make(), S = b._sched(), t0 = a.plan.t0; let k = 0, asked = 0, closed = 0, bad = 0, pend = 0, mx = 0, last = ''; const key = (E) => JSON.stringify(E.map(e => [e.t, e.kind, e.mv, e.stand, e.data && e.data.af]));
  S.run(a.plan.t1, () => { if (!S.gen) return false; const q = S.queue[S.qi]; k++; if (q.t <= t0 || (ev ? !q.sw || (k % 23 && q.id === last) : k % 211)) return false; last = q.id; return ask(q); });
  function ask(q) { for (const t of ev ? [q.t - 1, q.t - 150000 - (k * 7919) % 200000] : [q.t - 1]) { if (t < t0) continue; asked++; const p = performance.now(); const h = stateHash(b, t), e = b.events(t - 2 * MIN, t); mx = Math.max(mx, performance.now() - p); if (h !== stateHash(a, t) || key(e) !== key(a.events(t - 2 * MIN, t))) bad++; if (b.pendingAt(t) !== 0 || !b.ready(t) || b.pendingAt(q.t) < 1 || b.ready(q.t)) pend++; if (S.queue[S.qi] !== q || !S.gen) closed++; } return false; }
  ok(`${tag} states and events before a decision that is half made: the finished day's, and the decision stays open`, asked > (ev ? 1 : 5) && bad + closed + pend === 0 && JSON.stringify(b.hashes()) === JSON.stringify(a.hashes()), `${asked} instants asked in ${k} open steps, ${bad} differ, ${closed} finished the decision, ${pend} wrong answers of pendingAt / ready; at most ${mx.toFixed(1)} ms`);
}

/** the imported Sim (daypack.js DayStore) filled while the day is committed: the same calls and answers, also across a low visibility event */
function importTest(tag, a, make) {
  const b = make(), i = make({ imported: true }), ex = b.exporter(); let n = 0, bad = 0, pend = 0, ref = 0, why = '';
  for (let t = a.plan.t0; ; t += 7 * MIN) { const last = t >= a.plan.t1; b.commitUntil(last ? a.plan.t1 : t); const x = ex.take(); if (x) { const r = i.importDay(JSON.parse(JSON.stringify(x))); if (!r.ok) { why = r.reason; break; } n++; } const to = Math.min(i.covered().to, a.plan.t1) - 1;
    for (const q of [to, to - 90000, to + 20 * MIN]) { if (q < a.plan.t0) continue; if (i.pendingAt(q) !== b.pendingAt(q) || i.ready(q) !== b.ready(q)) pend++; if (q <= to) { if (stateHash(i, q) !== stateHash(a, q)) bad++; } else if (q >= i.covered().to) { let e = null; try { i.stateAt(q); } catch (x) { e = x; } if (!(e instanceof RangeError)) ref++; } } if (last) break; }
  ok(`${tag} an imported Sim gives the same states, pendingAt and ready, and refuses what is not covered`, !why && n > 1 && bad + pend + ref === 0 && i.hashes().commit === a.hashes().commit, why || `${n} batches, ${bad} states differ, ${pend} wrong pendingAt / ready, ${ref} not refused`);
}

// ------------------------------------------------------------------ direction switches on other days
/** the METARs of one public day on another one */
function shifted(from, to) { const d = Date.parse(to + 'T00:00Z') - Date.parse(from + 'T00:00Z'); return daySnap(from).metars.map(m => { const o = m.obsTime * 1000 + d, i = new Date(o).toISOString(); return { ...m, obsTime: o / 1000, receiptTime: m.receiptTime ? new Date(Date.parse(m.receiptTime) + d).toISOString() : null, rawOb: m.rawOb.replace(/\b\d{6}Z\b/, i.slice(8, 10) + i.slice(11, 13) + i.slice(14, 16) + 'Z') }; }); }
function switchTest(which) {
  const L = [['2026-11-16', '2026-11-12'], ['2026-11-19', '2026-11-13'], ['2026-11-15', '2026-11-12'], ['2026-11-13', '2026-11-13', 'intowind']]; for (const [day, wx, rule] of which ? [L[which - 1]] : L) {
    const tag = `${day.slice(5)} with the weather of ${wx.slice(5)}${rule ? ' ' + rule : ''}:`, reports = shifted(wx, day), a = mk({ day, reports, rule }); a.commitUntil(a.plan.t1); const S = a.info().switches, st = a.stats(), late = lateOldEnd(a);
    ok(`${tag} no take-off from the old end once the new one is in use, dropped 0`, S.length > 0 && late.length === 0 && st.dropped === 0, `${S.length} switches, ${st.replanned} re-planned, ${st.rearranged} arrivals re-planned for a departure, ${st.keptOldEnd} kept the old end, ${late.length} late`); checkRunways(tag, a); checkResv(tag, a); checkStands(tag, a);
    const b = mk({ day, reports, rule }); let bad = 0, n = 0; for (const s of S) for (let t = s.t - 6 * MIN; t < s.t + 20 * MIN; t += 60000) { if (t < a.plan.t0 || t > a.plan.t1) continue; n++; if (stateHash(b, t) !== stateHash(a, t)) bad++; }
    ok(`${tag} states around the switches do not change with later decisions`, bad === 0, `${bad} of ${n}`); openTest(tag, a, () => mk({ day, reports, rule }), true); const c = S.filter(s => s.t < a.plan.t1 - H); for (const s of c.slice(0, 2)) checkClearance(`${tag} ${loc(s.t)}`, a, s.t - 5 * MIN, s.t + 40 * MIN);
  }
}

/** 18 more days (3 Nov to 24 Dec, every third) with the weather of the five snapshot days in turn and both runway rules: the rules on the trajectories, without the distances. part 1-3: a third of them */
function wideTest(part) {
  const R = { n: 0, dropped: 0, diverted: 0, parkedKept: 0, parkedTight: 0, over: 0, kept: 0, late: 0, lvl: {} }; let bad = 0; for (let i = 0; i < 18; i++) {
    if (part && i % 3 !== part - 1) continue; const day = new Date(Date.parse('2026-11-03T00:00Z') + i * 3 * 24 * H).toISOString().slice(0, 10), wx = snapshot.days[i % 5].day, rule = i % 2 ? 'intowind' : undefined; const a = mk({ day, reports: shifted(wx, day), rule }); a.commitUntil(a.plan.t1); const st = a.stats(), s = a._sched().stats, f0 = fail, tag = `${day}${rule ? ' ' + rule : ''}, weather of ${wx.slice(5)}:`;
    checkRunways(tag, a); checkResv(tag, a); checkStands(tag, a); checkTimes(tag, a); checkStart(tag, a, a.records().filter(r => !r.gone && r.role === 'dep')); R.n += st.movements; for (const k of ['dropped', 'diverted', 'parkedKept', 'parkedTight']) R[k] += st[k]; R.over += s.overCap; R.kept += st.keptOldEnd; R.late += lateOldEnd(a).length; for (const k in s.gap) R.lvl[k] = (R.lvl[k] || 0) + s.gap[k]; if (fail > f0) bad++;
  }
  ok('wide: dropped 0, no take-off from the old end after the first one from the new', R.dropped + R.late === 0 && !bad, `${JSON.stringify(R)} (lvl: distance between outlines + in trail, m)`); known('wide: no route touches a parked aircraft', R.parkedKept === 0, `${R.parkedKept}`, 'schedule.md s.5');
}

// ------------------------------------------------------------------ scripted cases (design s.7.2)
/** a small plan in the shape of js/sim/plan.js: moves = [{role, stand, icao, t (off-block / touchdown), af}] */
function script(day, moves, rule = 'tailwind') {
  const m0 = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) - 4 * H; const t0 = m0, t1 = m0 + 24 * H; const at = (s) => { const [h, m, q] = s.split(':').map(Number); return t0 + (((h - 4 + 24) % 24) * 3600 + m * 60 + (q || 0)) * 1000; };
  const S = new Map(stands.stands.map(s => [s.name, s])); const af = new Map(); const L = moves.map((x, i) => ({ ...x, at: at(x.t), i })).sort((a, b) => a.at - b.at);
  const mv = L.map((x, i) => { const s = S.get(x.stand); const side = /^(T1|east)/.test(s.area) ? 'T1' : 'T2'; const taxi = { T1: [263, 747], T2: [757, 691] }[side]; const p = perfOf(x.icao); return { id: 'm:' + String(i).padStart(4, '0'), slot: 'inf:s' + x.i, role: x.role, afk: x.af || 'x' + x.i, airline: 'XXX', icao: x.icao, model: x.icao, typeKey: p.typeKey, wake: p.wake, tier: 'inf', tSched: x.at, tRwy: x.role === 'arr' ? x.at : x.at + taxi[1] * 1000, tBlock: x.role === 'arr' ? x.at + taxi[0] * 1000 : x.at, delayS: 0, stand: x.stand, side, contact: s.contact, overflow: null, src: 'inf' }; });
  for (const m of mv) { const l = af.get(m.afk) || []; m.startsParked = m.role === 'dep' && !l.length; l.push(m); af.set(m.afk, l); } const ids = [...af.keys()]; for (const m of mv) { m.af = 'af:' + ids.indexOf(m.afk); delete m.afk; }
  return { v: 1, day, t0, t1, seed: 12345, hash: 'scripted', version: 1, rule, weightSet: 'fullDay', src: 'inf', identity: 'none', tiers: {}, stats: { crossSide: 0 }, airframes: ids.map((k, i) => ({ id: 'af:' + i, airline: 'XXX', icao: af.get(k)[0].icao, model: af.get(k)[0].icao, tier: 'inf' })), movements: mv, stands: {}, closures: {}, notes: [], at };
}
const wind = (plan, list) => list.map(([t, w]) => { const o = plan.at(t); return { obsTime: o / 1000, receiptTime: new Date(o + 6 * MIN).toISOString(), rawOb: `METAR ZSSS ${new Date(o).toISOString().slice(8, 10)}${new Date(o).toISOString().slice(11, 13)}${new Date(o).toISOString().slice(14, 16)}Z ${w} CAVOK 12/M05 Q1027 NOSIG` }; });
const north = (plan) => wind(plan, [['04:00', '34006MPS']]);
function scripted() {
  { // 1. queue at the runway hold
    const st = ['601', '605', '608', '233', '262', '288', '404', '227', '274']; /* the south-west apron and the T2 piers: one bank for 36L */ const p = script('2026-11-20', st.map((s, i) => ({ role: 'dep', stand: s, icao: 'A320', t: '10:0' + (i >> 1) })));
    const s = mk({ day: p.day, plan: p, reports: north(p) }); s.commitUntil(p.t1); const D = s.records().sort((a, b) => a.roll - b.roll); let q = 0, stopped = 0; for (let t = D[0].off; t < D[D.length - 1].roll; t += 5000) { const n = s.stateAt(t).aircraft.filter(a => a.phase === 'holding' && a.gs === 0 && s.record(a.mv).pushEnd + 90000 < t).length; q = Math.max(q, n); if (n) stopped++; }
    ok('case queue: departures of one bank line up behind each other and all take off', D.length === st.length && D.every((r, i) => !i || r.roll - D[i - 1].roll >= 60000) && q >= 2, `${D.length} take-offs in ${Math.round((D[D.length - 1].roll - D[0].roll) / 1000)} s, up to ${q} aircraft stopped on the taxiways, hold waits ${F(D.map(r => waitOf(r, 'lineup')))}`);
    checkResv('case queue', s); checkOverlaps('case queue', s, D[0].off - MIN, D[D.length - 1].roll + 2 * MIN); checkRunways('case queue', s);
  }
  { // 2. a crossing batch between arrivals
    const mv = []; for (let i = 0; i < 12; i++) mv.push({ role: 'arr', stand: ['401', '402', '403', '404', '405', '407', '408', '409', '410', '411', '412', '413'][i], icao: 'A320', t: `10:${String(2 + Math.floor(i * 1.5)).padStart(2, '0')}:${i % 2 ? '30' : '00'}` });
    for (const [i, k] of ['113', '112', '115', '318'].entries()) mv.push({ role: 'dep', stand: k, icao: 'A320', t: '10:0' + i }); const p = script('2026-11-20', mv); const s = mk({ day: p.day, plan: p, reports: north(p) }); s.commitUntil(p.t1);
    const U = checkRunways('case crossing', s); const C = U.cross.filter(c => c.rw === '18L/36R').sort((a, b) => a.a - b.a); const inGap = C.map(c => U.arr.filter(a => a.thr < c.a).length); const batch = Math.max(...inGap.map(g => inGap.filter(x => x === g).length));
    ok('case crossing: departures cross 18L/36R between landings, two or more in one gap', C.length >= 3 && batch >= 2, `${C.length} crossings at ${[...new Set(C.map(c => c.ref))].join()}, ${batch} in one gap, waits ${F(s.records().filter(r => r.role === 'dep').map(r => waitOf(r, 'rwyhold')))}`); checkResv('case crossing', s);
  }
  { // 3. handover: the stand's departure is held by its late arrival; the next arrival is promised the stand
    const mk3 = (late) => script('2026-11-20', [{ role: 'arr', stand: '233', icao: 'A320', t: late, af: 'a' }, { role: 'dep', stand: '233', icao: 'A320', t: '10:20', af: 'a' }, { role: 'arr', stand: '233', icao: 'A321', t: '10:20', af: 'b' }]);
    for (const [late, name] of [['09:28', 'not held'], ['09:50', 'held 12 min'], ['10:05', 'held 27 min']]) { const p = mk3(late), s = mk({ day: p.day, plan: p, reports: north(p) }); s.commitUntil(p.t1); const [a1, d1, a2] = ['arr', 'dep', 'arr'].map((r, i) => s.records().filter(x => x.role === r).sort((x, y) => (x.td || x.off) - (y.td || y.off))[i === 2 ? 1 : 0]);
      ok(`case handover (departure ${name}): the minimum turn is kept and the next arrival never meets it`, d1.off - a1.on >= inputs.turnaround.minNarrowS * 1000 && (late !== '10:05' || a2.stand !== '233') && (a2.stand !== '233' || a2.stops.find(x => x.kind === 'leadin').b >= d1.pushEnd), `off-block ${loc(d1.off)} (planned 10:20), next on-block ${loc(a2.on)} at ${a2.stand}${a2.stand !== '233' ? ' (re-allocated)' : ', taxi wait ' + Math.round(waitOf(a2) / 1000) + ' s'}`); checkStands('case handover', s); checkResv('case handover', s); }
  }
  { // 4. direction switch at a peak (public day, scripted wind)
    const day = '2026-11-20', pl = buildDayPlan({ day, inputs, stands, notams: inputs.notams, gateTimes }); pl.at; const at = (h, m) => pl.t0 + ((h - 4) * 60 + m) * MIN; const rep = (h, m, w) => { const o = at(h, m); return { obsTime: o / 1000, receiptTime: new Date(o + 6 * MIN).toISOString(), rawOb: `METAR ZSSS ${new Date(o).toISOString().slice(8, 10)}${new Date(o).toISOString().slice(11, 13)}${new Date(o).toISOString().slice(14, 16)}Z ${w} CAVOK 12/M05 Q1027 NOSIG` }; };
    const s = mk({ day, plan: pl, reports: [rep(4, 0, '34006MPS'), rep(10, 0, '16007MPS'), rep(10, 30, '17007MPS')] }); s.commitUntil(at(12, 30)); const sw = s.info().switches; const R = s.records().filter(r => !r.gone); const ts = sw[0].t; const old = R.filter(r => (r.role === 'dep' ? r.roll : r.td) > ts && r.dir === '36').map(r => (r.role === 'dep' ? r.roll : r.td)); const nu = R.filter(r => r.dir === '18');
    ok('case switch at a peak: one switch, the last old-direction movement within 20 min, then the new ends only', sw.length === 1 && nu.length > 20 && Math.max(...old) < ts + 20 * MIN && nu.every(r => ['18L', '18R'].includes(r.end)), `switch ${loc(ts)}, ${old.length} movements keep 36 (last ${loc(Math.max(...old))}), first landing on 18L ${loc(Math.min(...nu.filter(r => r.role === 'arr').map(r => r.td)))}, first take-off from 18R ${loc(Math.min(...nu.filter(r => r.role === 'dep').map(r => r.roll)))}; re-planned ${s.stats().replanned}, dropped ${s.stats().dropped}`);
    checkRunways('case switch', s); checkResv('case switch', s); checkStands('case switch', s); checkOverlaps('case switch', s, ts - 5 * MIN, ts + 45 * MIN);
  }
  { // 5. the F4551 / F4552 window (17:00-22:00Z = 01:00-06:00 local)
    const mv = [{ role: 'arr', stand: '404', icao: 'A320', t: '00:55' }, { role: 'arr', stand: '405', icao: 'A320', t: '00:59:30' }, { role: 'arr', stand: '406', icao: 'A320', t: '01:04' }, { role: 'dep', stand: '113', icao: 'A320', t: '01:30' }, { role: 'dep', stand: '115', icao: 'A321', t: '01:35' }, { role: 'dep', stand: '233', icao: 'A320', t: '01:40' }, { role: 'dep', stand: '102', icao: 'A333', t: '01:45' }];
    const p = script('2026-11-20', mv); const s = mk({ day: p.day, plan: p, reports: north(p) }); s.commitUntil(p.t1); const w = [p.at('01:00'), p.at('01:00') + 5 * H - 1]; const A = s.records().filter(r => r.role === 'arr' && !r.gone), D = s.records().filter(r => r.role === 'dep' && !r.gone); const V = routes.variants.F4552; let closed = 0, off = 0, x = 0;
    for (const r of D) { const rt = s.trajs(r.id)[1].route; for (const [l] of rt.links) if (V.closedLinks.includes(l)) closed++; for (const c of rt.crossings) if (c.runway === '18L/36R') { x++; if (!V.crossOnly['18L/36R'].includes(c.ref)) off++; } }
    ok('case F4551: no landing in the closure, departures on open links, 18L/36R crossed only at H4 / H7', A.every(r => r.vac <= w[0] || r.td >= w[1]) && D.length === 4 && closed === 0 && off === 0 && x >= 1, `${A.length} landed (last tail clear ${loc(Math.max(...A.map(r => r.vac)))}), ${s.stats().diverted} diverted, ${D.length} take-offs, ${closed} closed links, ${x} crossings (${off} elsewhere)`);
    ok('case F4551: runway state', s.runway(p.at('02:00')).closed.includes('18L/36R') && s.runway(p.at('02:00')).arr.length === 0 && s.runway(p.at('00:30')).closed.length === 0, JSON.stringify([s.runway(p.at('02:00')).arr, s.runway(p.at('02:00')).dep, s.runway(p.at('02:00')).closed])); checkResv('case F4551', s);
  }
  { // 6. an end-around arrival waits for a take-off. The departures' stands are used again 12 min later, so they are committed
    //    before the arrivals that pass behind them (an arrival is committed 20 min before touchdown, a departure usually later)
    const mv = [], hm = (m) => `10:${String(m).padStart(2, '0')}`; const W = ['601', '602', '607', '605', '608', '262', '288', '235']; for (let i = 0; i < 8; i++) { mv.push({ role: 'dep', stand: W[i], icao: 'A320', t: hm(2 * i) }); mv.push({ role: 'arr', stand: W[i], icao: 'A320', t: hm(2 * i + 1) }); }
    for (let i = 0; i < 6; i++) mv.push({ role: 'arr', stand: ['221', '222', '404', '405', '407', '263'][i], icao: 'A320', t: `10:${String(6 + 2 * i).padStart(2, '0')}:30` });
    const p = script('2026-11-20', mv), s = mk({ day: p.day, plan: p, reports: north(p) }); s.commitUntil(p.t1); const U = checkRunways('case end box', s); ok('case end box: end-around passes keep clear of the rolls, one waits at the inferred holding point', U.eb.length >= 4 && U.eb.some(e => e.wait > 0), `${U.eb.length} passes, waits ${F(U.eb.map(e => e.wait))}`); checkResv('case end box', s);
  }
  { // 7. fog: visibility below the CAT I minimum from 10:00 to 11:00
    const p = script('2026-11-20', [{ role: 'arr', stand: '404', icao: 'A320', t: '10:10' }, { role: 'arr', stand: '233', icao: 'A320', t: '10:40', af: 'a' }, { role: 'dep', stand: '233', icao: 'A320', t: '11:40', af: 'a' }, { role: 'arr', stand: '405', icao: 'A320', t: '11:50' }]);
    const s = mk({ day: p.day, plan: p, reports: wind(p, [['09:00', '34002MPS'], ['10:00', '34001MPS 0300 R36R/0400N FG'], ['10:30', '34001MPS 0300 R36R/0450N FG'], ['11:00', '34002MPS 1500 BR']]).map((r, i) => (i && i < 3 ? { ...r, rawOb: r.rawOb.replace(' CAVOK', '') } : r)) }); s.commitUntil(p.t1); const A = s.records().filter(r => r.role === 'arr' && !r.gone), D = s.records().filter(r => r.role === 'dep' && !r.gone);
    ok('case fog: arrivals decided in the fog wait for the next report, the departure follows its aircraft', s.runway(p.at('10:30')).lowVis && !s.runway(p.at('11:30')).lowVis && A.length === 3 && s.stats().diverted === 0 && s._sched().stats.lowVisHeld >= 1 && D.every(d => d.off >= d.v.on + 35 * MIN) && s.stats().dropped === 0, `${s._sched().stats.lowVisHeld} held, landings ${A.map(r => loc(r.td)).join(', ')}, take-off ${D.map(r => loc(r.roll)).join()}, ${s.stats().diverted} diverted`); checkResv('case fog', s);
  }
  { // 7b. fog that arrives after the landings were decided (a report counts 18 min after its time here: 10:03): the one on its final lands, the others wait for the next report
    const p = script('2026-11-20', [{ role: 'arr', stand: '404', icao: 'A320', t: '10:05' }, { role: 'arr', stand: '233', icao: 'A320', t: '10:10', af: 'a' }, { role: 'dep', stand: '233', icao: 'A320', t: '10:55', af: 'a' }, { role: 'arr', stand: '405', icao: 'A320', t: '10:18' }, { role: 'arr', stand: '233', icao: 'A320', t: '11:06' }, { role: 'dep', stand: '408', icao: 'A320', t: '10:06' }]);
    const reports = wind(p, [['09:00', '34002MPS'], ['09:45', '34001MPS 0300 R36R/0400N FG'], ['10:15', '34002MPS 1500 BR']]).map((r, i) => (i ? { ...r, rawOb: r.rawOb.replace(' CAVOK', '') } : r)), make = (o) => mk({ day: p.day, plan: p, reports, ...o }), s = make(); s.commitUntil(p.t1); const lo = [p.at('10:03'), p.at('10:33')], R = s.records().filter(r => !r.gone), A = R.filter(r => r.role === 'arr').sort((a, b) => a.td - b.td), D = R.filter(r => r.role === 'dep');
    ok('case fog after the decision: no final begins in the fog, the landings that had not begun theirs are decided again', s._sched().stats.lowVisRedone === 2 && A.length === 4 && A[0].t0 < lo[0] && A[0].td > lo[0] && A.slice(1).every(r => r.t0 >= lo[1]) && D.every(d => !d.v.on || d.off >= d.v.on + 35 * MIN || d.v.parked0) && s.stats().dropped + s.stats().diverted === 0, `landings ${A.map(r => loc(r.td)).join(', ')}, take-offs ${D.map(r => loc(r.roll)).join(', ')}; ${s._sched().stats.lowVisRedone} decided again`); checkResv('case fog after the decision', s); checkStands('case fog after the decision', s); openTest('case fog after the decision:', s, make, true); importTest('case fog after the decision:', s, make); feedTest('case fog after the decision:', s, reports, (r) => make({ reports: r }));
  }
  { // 7c. fog that comes back twice (below the minimum from 09:50, 10:23 and 10:56 on), each time just after the arrivals that waited were decided: an arrival waits twice in the whole day, then it goes elsewhere (its
    // departure with it), and it is counted once
    const mv = [...Array(9)].map((_, i) => ({ role: 'arr', stand: ['404', '405', '407', '408', '409', '410', '411', '233', '235'][i], icao: 'A320', t: `10:0${i}`, af: 'a' + i })); mv.push({ role: 'dep', stand: '233', icao: 'A320', t: '10:55', af: 'a7' }, { role: 'dep', stand: '235', icao: 'A320', t: '10:57', af: 'a8' }, { role: 'arr', stand: '412', icao: 'A320', t: '11:58' }); const p = script('2026-11-20', mv);
    const FG = '34001MPS 0300 R36R/0400N FG', BR = '34002MPS 1500 BR', reports = wind(p, [['09:00', '34002MPS'], ['09:32', FG], ['09:52', BR], ['10:05', FG], ['10:22', BR], ['10:38', FG], ['11:00', BR]]).map((r, i) => (i ? { ...r, rawOb: r.rawOb.replace(' CAVOK', '') } : r)), make = (o) => mk({ day: p.day, plan: p, reports, ...o }), s = make(), S = s._sched();
    s.commitUntil(p.t1); const R = s.records(), A = R.filter(r => r.role === 'arr'), D = R.filter(r => r.role === 'dep'), tl = S.o.timeline, G = A.filter(r => r.gone), L = A.filter(r => !r.gone), late = Math.max(...L.map(r => r.td - r.m.tRwy)); const once = S.log.filter(l => l.kind === 'diverted').length;
    ok('case fog that comes back: two waits a day at most, then diverted; no final begins in the fog', tl.lows.length === 3 && G.length >= 1 && G.every(r => r.gone === 'diverted' && S.lowVis.get(r.id) === 2) && L.length >= 3 && L.every(r => !tl.lowVisAt(r.t0)) && Math.max(...S.lowVis.values()) === 2 && late < 75 * MIN && D.every(d => (d.gone === 'diverted') === G.some(g => g.m.af === d.m.af)) && S.stats.lowVisHeld === S.lowVis.size && once === s.stats().diverted && new Set(S.stats.divertedIds).size === once && s.stats().dropped === 0,
      `${S.lowVis.size} arrivals waited (counted ${S.stats.lowVisHeld}), ${[1, 2, 3].map(k => [...S.lowVis.values()].filter(x => x === k).length).join(' / ')} of them 1 / 2 / 3 times, ${G.length} of ${A.length} diverted, landings ${L.map(r => loc(r.td)).sort().join(', ')}`); checkResv('case fog that comes back', s); checkStands('case fog that comes back', s); openTest('case fog that comes back:', s, make, true); importTest('case fog that comes back:', s, make); feedTest('case fog that comes back:', s, reports, (r) => make({ reports: r }));
  }
  { // 7d. new reports about the past (a correction, or one that comes late): another start or end of the fog commits the day again, everything else does not; the day is then the one of the new list
    const mv = [...Array(14)].map((_, i) => ({ role: 'arr', stand: ['404', '405', '407', '408', '409', '410', '411', '412', '413', '233', '235', '240', '262', '270'][i], icao: 'A320', t: `10:${String(3 + 4 * i).padStart(2, '0')}` })), p = script('2026-11-20', mv), FG = '34001MPS 0300 R36R/0400N FG', FG2 = '34001MPS 0250 R36R/0300N FG', BR = '34002MPS 1500 BR', FW = '34002MPS';
    const list = (...L) => wind(p, [['09:00', FW], ...L]).map(r => (/ (FG|BR) CAVOK/.test(r.rawOb) ? { ...r, rawOb: r.rawOb.replace(' CAVOK', '') } : r)); const L0 = list(['09:45', FG], ['10:15', FG], ['10:45', BR]), at = p.at('11:30'); const out = [], res = [];
    for (const [name, L, want] of [['ends 30 min earlier', list(['09:45', FG], ['10:15', BR], ['10:45', BR]), true], ['ends 20 min later', list(['09:45', FG], ['10:15', FG], ['10:45', FG], ['11:05', BR]), true], ['begins 30 min later', list(['09:45', BR], ['10:15', FG], ['10:45', BR]), true], ['the same, other values', list(['09:45', FG2], ['10:15', FG2], ['10:45', BR]), false], ['a later fog', [...L0, ...list(['11:45', FG], ['12:15', BR]).slice(1)], false]]) {
      const s = mk({ day: p.day, plan: p, reports: L0 }), q = mk({ day: p.day, plan: p, reports: L }), i = mk({ day: p.day, plan: p, reports: L0, imported: true }); s.commitUntil(at); i.importDay(JSON.parse(JSON.stringify(s.exporter().take()))); const r = s.setReports(L).reset, r2 = i.setReports(L).reset; s.commitUntil(p.t1); q.commitUntil(p.t1); const ref = mk({ day: p.day, plan: p, reports: L0 }); ref.commitUntil(p.t1); const same = s.hashes().commit === q.hashes().commit; out.push(`${name}: ${r ? 'again' : 'kept'}`); res.push(same && r === want && r2 === want && (!want || q.hashes().commit !== ref.hashes().commit)); }
    ok('case reports about the past: an earlier or later end of the fog commits the day again, the result is that of the new list (also said by an imported Sim)', res.every(Boolean), `${out.join('; ')} (${res.map(x => (x ? 'ok' : 'WRONG')).join()})`);
  }
  { // 7e. parked aircraft whose departure is decided: past a B77W on 109 to 102 (the way is 4.5-7.5 m wide) at once when it leaves in 40 min, behind it when it leaves soon; into a stand beside one that is pushed back later
    const s1 = (t) => { const p = script('2026-11-20', [{ role: 'dep', stand: '109', icao: 'B77W', t }, { role: 'arr', stand: '102', icao: 'A332', t: '10:20' }, { role: 'arr', stand: '101', icao: 'B77W', t: '10:26' }]), s = mk({ day: p.day, plan: p, reports: north(p) }); s.commitUntil(p.t1); return s; };
    const w = (s) => s.records().filter(r => r.role === 'arr').map(r => waitOf(r) - 5000), a = s1('10:55'), b = s1('10:24'), la = a.info().log.filter(l => l.kind === 'parkedTight'), D = a.records().find(r => r.role === 'dep'), gap = Math.min(...a.records().filter(r => r.role === 'arr').map(r => parkedGap(a, r, D)));
    ok('case parked aircraft in the way: passed at 1 m or more when it leaves much later, waited for when it leaves soon', a.records().every(r => !r.gone) && Math.max(...w(a)) < 60000 && la.length >= 1 && la.every(l => l.stands.join() === 'p109') && gap >= 1 && Math.max(...w(b)) <= 6 * MIN && b.info().log.every(l => l.kind !== 'parkedKept'), `leaves ${loc(D.off)}: waits ${w(a).map(x => Math.round(x / 1000)).join(', ')} s, passed at ${gap.toFixed(1)} m; leaves 10:24: waits ${w(b).map(x => Math.round(x / 1000)).join(', ')} s, ${b.info().log.filter(l => l.kind === 'parkedTight').length} passed closer`); checkResv('case parked aircraft in the way', a); checkClearance('case parked aircraft in the way', a);
    const p = script('2026-11-20', [{ role: 'arr', stand: '236', icao: 'B738', t: '09:52', af: 'a' }, { role: 'dep', stand: '236', icao: 'B738', t: '10:05', af: 'a' }, { role: 'arr', stand: '236', icao: 'B738', t: '10:18' }, { role: 'arr', stand: '235', icao: 'C919', t: '10:18:30' }]), s = mk({ day: p.day, plan: p, reports: north(p) }); s.commitUntil(p.t1); const x = s.records().find(r => r.stand === '235'), d = s.records().find(r => r.role === 'dep');
    ok('case lead-in: an arrival does not wait for a push from the next stand that was decided before it but starts after it has parked', d.tc < x.tc && d.off > x.on && x.stops.find(q => q.kind === 'leadin').b - x.stops.find(q => q.kind === 'leadin').a <= 6000, `on block ${loc(x.on)}, push from ${d.stand} ${loc(d.off)} (decided ${loc(d.tc)} / ${loc(x.tc)}), stop before the lead-in ${Math.round(x.stops.filter(q => q.kind === 'leadin').reduce((n, q) => n + q.b - q.a, 0) / 1000)} s, closest ${parkedGap(s, d, x).toFixed(1)} m`); checkResv('case lead-in', s); checkStands('case lead-in', s); checkClearance('case lead-in', s);
  }
  { // 8. the interface of design s.7.1: names and shapes
    const p = script('2026-11-20', [{ role: 'arr', stand: '233', icao: 'A320', t: '10:10', af: 'a' }, { role: 'dep', stand: '233', icao: 'A320', t: '11:10', af: 'a' }, { role: 'dep', stand: '404', icao: 'C919', t: '10:15' }]); const s = mk({ day: p.day, plan: p, reports: north(p) });
    const miss = []; const need = (o, ks, n) => { for (const k of ks) if (!(k in o)) miss.push(n + '.' + k); }; need(s, ['commitUntil', 'stateAt', 'runway', 'events', 'hashes', 'stats', 'pendingAt'], 'Sim'); need(s.commitUntil(p.at('10:00')), ['done', 'committed', 'pending'], 'commitUntil'); need(s.hashes(), ['plan', 'commit'], 'hashes'); need(s.runway(p.at('10:00')), ['dir', 'flow', 'arr', 'dep', 'closed', 'rule', 'report', 'switchedAt', 'tag'], 'RunwayState');
    const seen = new Set(), kinds = new Set(), ph = new Set(); for (let t = p.at('10:00'); t < p.at('11:40'); t += 5000) { const q = s.stateAt(t); need(q, ['t', 'aircraft', 'stands', 'runway'], 'stateAt'); for (const a of q.aircraft) { need(a, ['id', 'mv', 'airline', 'icao', 'model', 'tier', 'phase', 'stand', 'runway', 'src', 'x', 'y', 'z', 'hdg', 'pitch', 'roll', 'gs', 'vs', 'ground', 'gear', 'flaps', 'spoilers'], 'AcState(' + a.phase + ')'); ph.add(a.phase); } for (const v of q.stands.values()) { need(v, ['af', 'typeKey', 'icao', 'freighter', 'pose', 'state', 'since', 'service'], 'StandState'); seen.add(v.state); } }
    for (const e of s.events(p.at('10:00'), p.at('11:40'))) { need(e, ['t', 'kind', 'mv', 'stand', 'data'], 'event'); kinds.add(e.kind); }
    ok('case interface: every name of design s.7.1 is there', miss.length === 0 && ['docking', 'docked', 'early', 'pushing', 'empty'].every(k => seen.has(k)) && ['onblock', 'dock', 'docked', 'undock', 'pushstart', 'pushend', 'offblock', 'takeoff', 'touchdown'].every(k => kinds.has(k)), `missing ${[...new Set(miss)].join() || 'none'}; stand states ${[...seen].join()}; phases ${[...ph].join()}`);
    const a = s.stateAt(p.at('10:40')).stands.get('233'), st = stands.stands.find(x => x.name === '233'), T = TYPES.a320; const dx = a.pose.nose[0] - st.nose[0], dz = a.pose.nose[1] - st.nose[1]; ok('case interface: StandState.pose is the nose tip ahead of the stop node on the stand heading (gate_sync)', Math.abs(dx * a.pose.dir[0] + dz * a.pose.dir[1] - T.xNose) < 0.01 && Math.abs(dx * a.pose.dir[1] - dz * a.pose.dir[0]) < 0.01, `${(dx * a.pose.dir[0] + dz * a.pose.dir[1]).toFixed(2)} m ahead`);
  }
  { // runway timeline against runwayMode, latency, anchor
    let bad = 0, n = 0; for (const d of snapshot.days) for (const rule of ['tailwind', 'intowind']) { const R = runwayTimeline({ reports: d.metars, rule, notamIx: notamIndex(inputs.notams), t0: d.t0, t1: d.t1 }); for (let t = d.t0 + 17 * MIN; t < d.t1; t += 47 * MIN) { const L = d.metars.filter(r => reportAvailMs(r) <= t && r.obsTime * 1000 >= d.t0 - 2 * H); const S = R.at(t); n++; if (runwayMode(L, { rule, start: S.anchor || '36', tMs: null }).dir !== S.dir) bad++; } }
    ok('runway timeline = runwayMode over the reports available at t, from the anchor', bad === 0, `${bad} of ${n}`);
    const r = { obsTime: 1000, receiptTime: null }; ok('report latency: receipt + 12 min, else observation + 20 min', reportAvailMs(r) === 1000000 + 20 * MIN && reportAvailMs({ obsTime: 1000, receiptTime: new Date(1000000 + 6 * MIN).toISOString() }) === 1000000 + 18 * MIN);
  }
}

// ------------------------------------------------------------------ cost
function costTest() {
  const day = '2026-11-20'; const mem = () => { if (global.gc) { global.gc(); global.gc(); } return process.memoryUsage().heapUsed / 1e6; }; const m0 = mem(); const run = (sim, h) => { const p = performance.now(); sim.commitUntil(sim.plan.t0 + (h - 4) * H); const s = sim.stats().ms; return { ms: performance.now() - p, ...s }; };
  const sched = (x) => x.prepare + x.search + x.outline;
  const part = (x) => `${Math.round(x.ms)} ms = route building ${x.route} + trajectories (package B's speed profiles and gear followers) ${x.traj} + scheduling ${sched(x)} (stations and resources ${x.prepare}, search and reservations ${x.search}, outlines ${x.outline}) + rest ${Math.round(x.ms - x.route - x.traj - sched(x))}`; const cold = mk({ day, fresh: true }); const a = run(cold, 21); info('cost 04:00 -> 21:00, first run (cold routes)', part(a)); const b = run(cold, 28); info('cost of the whole day, first run', part({ ...b, ms: a.ms + b.ms })); const m1 = mem();
  const w = mk({ day }); w.commitUntil(w.plan.t1); const w2 = mk({ day }); const c = run(w2, 28); info('cost of the whole day, second run in the process', part(c));
  known('cost: the scheduling part of a whole day <= 300 ms (the design s.5 target read for this part)', sched(b) <= 300, `${sched(b)} ms`, 'schedule.md s.5'); known('cost: the whole commit of a day <= 300 ms (design s.5)', a.ms + b.ms <= 300, `${Math.round(a.ms + b.ms)} ms`, 'schedule.md s.5');
  const s = mk({ day, fresh: true }); { const L = []; let k = 1; while (k) { const p = performance.now(); k = s.warm(); L.push(Math.round(performance.now() - p)); } info('warm(): the second routers before the first commit', `${L.join(' + ')} ms`); } let mx = 0, n = 0, over = 0, over16 = 0, r; const L = []; do { const p = performance.now(); r = s.commitUntil(s.plan.t0 + 17 * H, 6); const d = performance.now() - p; L.push(d); mx = Math.max(mx, d); n++; if (d > 25) over++; if (d > 16) over16++; } while (!r.done); info('time slices of 6 ms to a 21:00 start', `${n} slices, longest ${mx.toFixed(0)} ms, p99 ${Q(L, 0.99).toFixed(0)} ms, ${over16} longer than 16 ms, ${over} longer than 25 ms`);
  let q = performance.now(); const T = w2.plan.t0 + 17 * H; for (let i = 0; i < 400; i++) w2.stateAt(T + i * 1000); info('stateAt around 21:00', `${((performance.now() - q) / 400).toFixed(2)} ms`); ok('cost: stateAt <= 2 ms', (performance.now() - q) / 400 <= 2); if (global.gc) known('heap of one committed day (routes, followers, schedule) <= 40 MB (design s.5)', m1 - m0 <= 40, `${(m1 - m0).toFixed(0)} MB`, 'schedule.md s.5');
}

// ------------------------------------------------------------------ the gate engine
async function gatesTest(day) {
  const { bootGateEngine } = await import('./gl_stub.mjs'); const GS = await import('../../js/live/gate_sync.js'); const E = await bootGateEngine(); const sim = mk({ day }); const t0 = sim.plan.t0; let clock = t0;
  const gs = GS.createGateSync(E.sys || E.gateSys || E, E.gates, { gateTimes, check: false, movement: sim.movement }); const sys = E.sys || E.gateSys || E; gs.attach(() => clock); gs.resetTo(t0 + 2 * H, sim.stateAt(t0 + 2 * H).stands);
  let ext = 0, npush = 0; let t = t0 + 2 * H; const end = t0 + 9 * H; while (t < end) { const t2 = t + 30000; const ev = sim.events(t, t2); for (const e of ev) if (e.kind === 'pushstart') { clock = e.t - 1; gs.apply(ev.filter(x => x.t < e.t && x.t > t), e.t - 1); t = e.t - 1; const g = gs.engineGate(e.stand); npush++; if (g && g.bridge && sys.extension(g) > 1e-6) ext++; } gs.apply(ev.filter(x => x.t > t), t2); clock = t2; t = t2; }
  const I = gs.info(); ok('gates: the day\'s events play on the gate engine without an unknown stand, a missing type or a conflict', I.counts.unknownStand === 0 && I.counts.missing === 0 && I.counts.conflicts === 0, JSON.stringify(I.counts)); ok('gates: every bridge is clear before the push starts', ext === 0, `${ext} of ${npush} pushes`);
  const occ = (M) => [...M].filter(([, v]) => v.state !== 'empty').map(([k, v]) => k + ':' + v.typeKey + ':' + v.state).sort().join(); const play = occ(gs.mirror()); const want = occ(sim.stateAt(end).stands); ok('gates: stands after the forward play = stateAt', play === want, `${play.split(',').length} occupied stands`);
  gs.resetTo(end, sim.stateAt(end).stands); ok('gates: resetTo(stateAt) = the same stands', occ(gs.mirror()) === want && gs.info().counts.conflicts === 0);
}

// ------------------------------------------------------------------ driver
const args = process.argv.slice(2);
if (!args.length) {
  const jobs = [['scripted'], ['day:2026-11-12'], ['day:2026-11-20'], ['day:2026-11-13'], ['day:2026-11-14'], ['day:2026-11-10'], ['switch:1'], ['switch:2'], ['switch:3'], ['switch:4'], ['same:2026-11-12'], ['same:2026-11-13'], ['same:2026-11-20'], ['gates:2026-11-20'], ['cost']]; let bad = 0; const res = [];
  const run = (a) => new Promise((done) => { const c = spawn(process.execPath, ['--expose-gc', fileURLToPath(import.meta.url), ...a], { stdio: ['ignore', 'pipe', 'inherit'] }); let o = ''; c.stdout.on('data', (d) => { o += d; }); c.on('close', (code) => { if (code) bad++; res.push([a[0], o]); console.log(`===== ${a[0]}${code ? ' FAILED' : ''}\n${o.trimEnd()}`); done(); }); });
  const cost = jobs.pop(); await Promise.all([0, 1].map(async () => { while (jobs.length) await run(jobs.shift()); })); await run(cost);   // the cost case runs alone
  const n = res.map(r => r[1]).join('\n'); console.log(`\n${(n.match(/^PASS /gm) || []).length} pass, ${(n.match(/^FAIL (?!\(known)/gm) || []).length} fail, ${(n.match(/^FAIL \(known/gm) || []).length} known fail`); process.exit(bad ? 1 : 0);
}
for (const a of args) { const [k, d, r] = a.split(':'); if (k === 'scripted') scripted(); else if (k === 'day') dayTest(d, r); else if (k === 'same') sameTest(d); else if (k === 'switch') switchTest(+d || 0); else if (k === 'cost') costTest(); else if (k === 'wide') wideTest(+d || 0); else if (k === 'gates') await gatesTest(d); else { console.error('unknown case ' + a); process.exit(2); } }
console.log(`${pass} pass, ${fail} fail${knownFails ? `, ${knownFails} known fail` : ''}`); process.exit(fail ? 1 : 0);
