// SHA Live 3D Phase 3 (package P3-C1): the Sim interface of design s.7.1. New file, pure ES module (node + browser).
//
//   createSim({plan, router, perf, gateTimes, wx: {reports}, notams, params, + stands, routeTable, taxigraph, standPose}) -> Sim
//     commitUntil(t, budgetMs = Infinity) -> {done, committed, pending}
//     stateAt(t) -> {t, aircraft: [AcState], stands: Map<name, StandState>, runway: RunwayState}
//     runway(t), events(tA, tB), hashes(), stats()
//   added: setReports(reports), warm(), movement(id), trajs(id), ready(t), pendingAt(t) (decisions missing for the state at t; 0 = ready), info()
//   P3-C3 (js/sim/daypack.js, docs/phase3/faststart.md): createSim({..., imported: true}) commits nothing; importDay(batch, key) fills it with
//   what another Sim has committed. covered() -> {to, done}, exporter(), key(), prepare(t, aheadMs, budgetMs), unprepared(t)
//   buildSim({day, inputs, stands, taxigraph, routes, gateTimes, reports, overlay, rule, prevEnd, params, planOpts}) builds the
//   plan, the routers and the sim from the data files.
//
// commitUntil decides (integers, sched.js); stateAt only evaluates committed movements at t, so it is a pure function of t for
// every t whose commits are done: scrub it in any order. Display evaluation (package B's evalTraj) uses floats. A later decision that is
// half made (commitUntil with a budget) stays open: stateAt(t) and events(a, t) finish only what they need.
import { Scheduler, SCHED } from './sched.js';
import { notamIndex } from './notam.js';
import { runwayTimeline } from './runway.js';
import { standTable } from './alloc.js';
import { makeRouter } from './router.js';
import { perfOf } from './perf.js';
import { buildDayPlan } from './plan.js';
import { daySeed } from './rng.js';
import * as TJ from './traj.js';
import { TYPES, ICAO_TYPES } from '../aircraft/types.js';
import { typeForIcao } from '../aircraft/fit.js';
import { bodyShape } from './resv.js';
import { DayStore, DayExporter, commitKey, keyDiff } from './daypack.js';
import { hdgVec, groundY } from '../geo.js';

const S = 1000, MIN = 60000;
export const SIM = {
  dockAfterMs: 20 * S,      // the bridges dock 20 s after on-block (design s.1.5, s.4.3)
  prevKeepMs: 20 * MIN,     // StandState.prev: the departed occupant stays readable this long (gate_sync RESET_HORIZON_S 1200 s)
  trajCache: 64,            // display trajectories kept (LRU)
  routeCache: 120, importedRouteCache: 8,   // routes the routers may keep besides them (75-130 kB each); an imported Sim has no commits that would ask for them again
  src: 'inf', basis: 'design.md s.1.5, s.4.3; js/live/gate_sync.js',
};

export function createSim({ plan, router, perf = perfOf, gateTimes = null, wx = {}, notams = [], params = {}, stands = null, routeTable = null, taxigraph = null, standPose = null, imported = false }) {
  const W = typeof window !== 'undefined' ? window : {};
  stands = stands || W.SHA_STANDS; routeTable = routeTable || W.SHA_ROUTES; taxigraph = taxigraph || W.SHA_TAXIGRAPH;
  if (!stands || !routeTable) throw new Error('createSim: stands and routeTable are needed (SHA_STANDS, SHA_ROUTES)');
  TJ.initTraj(routeTable);
  const nx = notamIndex(notams); const variants = new Map([['base', router]]);
  const routerFor = (v) => {   // the F4552 window has its own router (movement.md s.8)
    let r = variants.get(v); if (r) return r; const [base, ref] = v.split('-'); const V = base === 'base' ? null : routeTable.variants && routeTable.variants[base];
    if (!taxigraph || (base !== 'base' && !V)) { variants.set(v, router); return router; }
    const closed = [...(V ? V.closedLinks : []), ...(ref ? ref.split('.').flatMap(k => (/^x\d+$/.test(k) ? [+k.slice(1)] : taxigraph.links.filter(l => l.ref === k).map(l => l.id))) : [])];   // '<table variant>-<ref | x link id>[.<...>]': without taxiway ref (sched.js altRefs) or without these links (clearRoute)
    r = makeRouter(taxigraph, { table: routeTable, stands, slim: true, closedLinks: [...new Set(closed)], crossOnly: V ? V.crossOnly : null, runwayEnds: routeTable.runwayEnds }); if (!/x\d/.test(v) && !imported) variants.set(v, r); return r;   // (a one-off router of clearRoute is not kept: 6-7 MB each)
  };
  let reports = (wx && wx.reports) || [];
  const mkTimeline = () => runwayTimeline({ reports, rule: params.rule || plan.rule, notamIx: nx, t0: plan.t0, t1: plan.t1 });
  let timeline = mkTimeline(), sch, committedTo = -Infinity;
  const standRow = new Map((stands.stands || []).map(s => [s.name, s])); const T = standTable(stands);
  /** planform of the drawn type (a designator without a model of its own is drawn as its stand-in: stretched to its published size) */
  const shape = (icao) => { const m = typeForIcao(icao), T = m && TYPES[m.t], p = perf(icao); return T ? bodyShape(T, { noseGearCm: p.noseGearCm }) : bodyShape(TYPES[p.typeKey], p); };
  const newScheduler = () => (imported ? new DayStore({ plan, timeline, stands, gateTimes, perf, router, routeTable, params: params.sched || {} }) : live());
  const live = () => new Scheduler({ plan, shape, router, routerFor, routers: () => new Set(variants.values()), perf, notamIx: nx, timeline, stands, standTable: T, gateTimes, runwayEnds: routeTable.runwayEnds, params: params.sched || {} });
  sch = newScheduler(); if (imported) for (const t of new Set(plan.movements.map(m => m.icao))) typeForIcao(t);   // (the Scheduler looks at every type; the generic business jets enter TYPES only then, and the parked pose reads them there)
  const afOf = new Map(plan.airframes.map(a => [a.id, a])), seed = daySeed(plan.day);

  // ---- committing
  function commitUntil(t, budgetMs = Infinity) {
    let done;
    if (budgetMs === Infinity) done = sch.run(t);
    else { const end = performance.now() + Math.max(0, budgetMs); done = sch.run(t, () => performance.now() >= end); }
    if (done && t > committedTo) committedTo = t;
    return { done, committed: sch.nCommits, pending: done ? 0 : sch.pendingAt(t) };
  }
  /** builds the next second router that the day will want (without C, without D: 40-60 ms each, not divisible); returns how many are left. For idle time before the first commit */
  function warm() { if (imported) return 0; const L = ['base-C', 'base-D'].filter(v => !variants.has(v)); if (L.length) routerFor(L[0]); return Math.max(0, L.length - 1); }
  /** new METARs (live mode). The past stays when R(t) and the low visibility up to the last commit are unchanged, the end of a fog included; else the day is committed again */
  function setReports(list) {
    const old = timeline; reports = list || []; timeline = mkTimeline(); const to = sch.tNow ?? -Infinity;
    if (old.past(to) !== timeline.past(to)) { sch = newScheduler(); committedTo = -Infinity; trajs.clear(); return { reset: true }; }
    if (imported) { sch.retime(timeline); const f = timeline.lows.find(s => s.t > to); if (f && f.t < sch.next) sch.next = f.t; return { reset: false }; }   // (a new fog report ends the coverage like a new switch)
    const open = sch.gen ? 1 : 0; sch.o.timeline = timeline; sch.queue = sch.queue.filter((q, i) => i < sch.qi + open || !q.sw); for (const e of sch.eventsAfter(to)) sch.queue.push(e);
    sch.sortQueue(sch.qi + open); return { reset: false };
  }

  /** the records as they are shown (sched.js records(): while an event is open, the ones it has taken back) */
  const recOf = (id) => (sch.was ? sch.recOf(id) : sch.recs.get(id)), allRecs = () => (sch.was ? sch.records() : sch.recs.values());

  // ---- trajectories of a committed movement (display; rebuilt from the commit record, LRU)
  const trajs = new Map();
  function trajsOf(rec) {
    let q = trajs.get(rec); if (q) { trajs.delete(rec); trajs.set(rec, q); return q; }
    const p = perf(rec.m.icao); const F = sch.fixedRoute(rec); const R = F ? null : routerFor(rec.variant); const stops = rec.stops.map(s => ({ sCm: s.sCm, untilMs: s.b, why: s.kind }));
    if (rec.role === 'dep') {
      const route = F || R.departure(rec.stand, rec.end, { entry: rec.entry, spanCm: p.spanCm });
      q = [TJ.pushTraj(route, p, rec.off, {}), TJ.groundTraj(route, p, rec.taxi0, { stops, leadinStop: false }), TJ.takeoffTraj(rec.end, route.lineup, p, rec.roll, { route, climbCdeg: TJ.climbCdegOf(p, seed, rec.id) })];
    } else {
      const route = F || R.arrival(rec.exitId, rec.stand, { spanCm: p.spanCm }) || router.arrival(rec.exitId, rec.stand, { spanCm: p.spanCm });
      const app = TJ.approachTraj(rec.end, p, rec.td, { tdOffsetCm: rec.tdOffsetCm, route });
      q = [app, TJ.landingTraj(rec.end, p, rec.td, { route, tdSCm: app.marks.tdSCm }), TJ.groundTraj(route, p, rec.taxi0, { vStart: rec.vExit, stops, leadinStop: false })];
    }
    trajs.set(rec, q); if (trajs.size > (params.trajCache ?? SIM.trajCache)) trajs.delete(trajs.keys().next().value);
    const RC = R || router; if (RC.info().cached > (imported ? SIM.importedRouteCache : SIM.routeCache)) RC.clearCache(); return q;   // (a day played on after its last commit asked for more and more routes)
  }
  /** the route of a committed movement (js/sim/daypack.js: movements that do not follow the route table) */
  function routeOf(rec) {
    const F = sch.fixedRoute(rec); if (F) return F; const sp = { spanCm: perf(rec.m.icao).spanCm }, R = routerFor(rec.variant);
    return rec.role === 'dep' ? R.departure(rec.stand, rec.end, { entry: rec.entry, ...sp }) : R.arrival(rec.exitId, rec.stand, sp) || router.arrival(rec.exitId, rec.stand, sp);
  }
  /** the one of its three trajectories that a movement is on at t */
  const partAt = (r, q, t) => (r.role === 'dep' ? (t < q[0].t1 ? q[0] : t < q[1].t1 ? q[1] : q[2]) : t < r.td ? q[0] : t < q[1].t1 ? q[1] : q[2]);
  // ---- P3-C3: what is on the move soon, built ahead of time (a route with its trajectories takes 2-25 ms)
  const moving = (r, a, b) => !r.gone && r.t1 >= a && r.t0 <= b && !(r.role === 'arr' && r.on <= a);
  /** movements on the move at t whose trajectories are not built yet: what stateAt(t) would have to build */
  function unprepared(t, aheadMs = 0) { let n = 0; for (const r of sch.recs.values()) if (moving(r, t, t + aheadMs) && !trajs.has(r)) n++; return n; }
  /** builds them, one movement at a time, the first to move first, until budgetMs is over; returns how many are left. Changes no result */
  function prepare(t, aheadMs = 0, budgetMs = Infinity) {
    const cap = (params.trajCache ?? SIM.trajCache) - 8, L = []; let have = 0; for (const r of sch.recs.values()) if (moving(r, t, t + aheadMs)) { if (trajs.has(r)) have++; else L.push(r); }
    L.sort((a, b) => a.t0 - b.t0); L.length = Math.max(0, Math.min(L.length, cap - have)); const end = budgetMs === Infinity ? Infinity : performance.now() + budgetMs; let i = 0;
    while (i < L.length) {
      const r = L[i]; if (end < Infinity && r.variant === 'base') { const a = performance.now(); routeOf(r); const e = performance.now(); if (e - a > 1 && e >= end) break; }   // (the route stays in the router's cache: its trajectories come with the next call)
      const q = trajsOf(r), u = Math.max(r.t0, t); i++; TJ.evalTraj(partAt(r, q, u), u, {}); if (performance.now() >= end) break;
    }
    return L.length - i;
  }

  // ---- stands
  const dockMs = (m, stand) => { const r = sch.gateRow(m, stand); return r ? Math.round(r[0] * 1000) : 0; };
  const poses = new Map();
  /** the parked pose of a type at a stand in the shape gate_sync expects: nose tip and stand direction (or the injected
   *  gate_sync.standPose, which uses the drawn model's own nose gear) */
  function tipPose(stand, typeKey) {
    const k = stand + '|' + typeKey; let p = poses.get(k); if (p) return p;
    p = standPose ? standPose(stand, typeKey) : null;
    if (!p) { const s = standRow.get(stand), d = hdgVec(s.hdg), x = (TYPES[typeKey] && TYPES[typeKey].xNose) ?? 3; p = { nose: [s.nose[0] + d[0] * x, s.nose[1] + d[1] * x], dir: d }; }
    poses.set(k, p); return p;
  }
  /** a parked aircraft in the shape of package B's pose: the nose wheel on the stop node, the stand's heading */
  function parkedPose(stand, p, t, phase) {
    const s = standRow.get(stand), d = hdgVec(s.hdg), wb = p.wheelbaseCm / 100, ng = p.noseGearCm / 100, x = s.nose[0], z = s.nose[1]; const main = [x - d[0] * wb, z - d[1] * wb];
    return { x, y: groundY(x, z), z, hdg: s.hdg, pitch: 0, roll: 0, gs: 0, vs: 0, ground: true, gear: 1, flaps: 0, spoilers: 0, phase, t, nose: [x, z], ref: [x, z], main, mainChord: main, tip: [x + d[0] * ng, z + d[1] * ng], noseGs: 0, mainGs: 0, steerDeg: 0 };
  }
  /** times of a stand visit (ms, sim; null = not known yet): {tOn, tDock, tDocked, tUndock, tPush, tPushEnd, service} */
  function visitTimes(v) {
    const A = v.arr ? recOf(v.arr) : null, D = v.dep ? recOf(v.dep) : null; if (v._t && v._t.A === A && v._t.D === D && v._t.stand === v.stand) return v._t; const st = sch.stand.get(v.stand); const m = sch.mv.get(v.arr || v.dep);
    const on = v.parked0 ? null : A && !A.gone ? A.on : undefined; const dep = D && !D.gone ? D : null;
    const contact = st.contact && !!sch.gateRow(m, v.stand); const tDock = on == null ? on : contact ? on + SIM.dockAfterMs : on;
    const o = { A, D, stand: v.stand, on, contact, tDock, tDocked: tDock == null ? tDock : tDock + (contact ? dockMs(m, v.stand) : 0), tUndock: dep && contact ? dep.undock : null, tPush: dep ? dep.off : null, tPushEnd: dep ? dep.pushEnd : null, m };
    // service windows (design s.4.3) on the expected off-block: planned, or on-block + minimum turn when the arrival was late
    const depM = v.dep ? sch.mv.get(v.dep) : null; const P = sch.P; const minT = m.wake === 'H' || m.wake === 'J' ? P.minTurnWideMs : P.minTurnNarrowMs;
    const exp = depM ? Math.max(depM.tBlock, on != null ? on + minT : -Infinity) : null; const A30 = 30 * MIN, B45 = 45 * MIN, G100 = 100 * MIN; o.cold = null;
    if (v.parked0) o.cold = exp - B45 > plan.t0 ? [plan.t0, exp - B45] : null;
    else if (on != null) { if (exp == null) o.cold = [on + A30, Infinity]; else if (exp - on > G100 && on + A30 < exp - B45) o.cold = [on + A30, exp - B45]; }
    v._t = o; return o;
  }
  const freighter = () => false;
  const lifeOf = (v, x) => ({ typeKey: x.m.typeKey, icao: x.m.icao, freighter: freighter(x.m), pose: tipPose(v.stand, x.m.typeKey), tDock: x.tDock ?? null, tUndock: x.tUndock, tPush: x.tPush });

  /** an imported Sim cannot decide what is missing: asking for an instant that is not covered is an error of the caller (covered(), ready(t)) */
  function need(t) { const c = commitUntil(t); if (!c.done && imported) throw new RangeError(`Sim: ${new Date(t).toISOString()} is not covered yet (covered before ${Number.isFinite(sch.next) ? new Date(sch.next).toISOString() : 'nothing'}; ${c.pending} decisions missing)`); }

  // ---- state
  function runway(t) { return timeline.at(t); }
  function stateAt(t) {
    need(t); const aircraft = []; const stMap = new Map();
    const ac = (m, extra, pose) => ({ id: m.af, mv: m.id, airline: m.airline, icao: m.icao, model: m.model, tier: m.tier, ...extra, src: 'inf', ...pose });
    for (const L of sch.visits.values()) for (const v of L) {
      const x = visitTimes(v); if (x.on === undefined || (x.on != null && x.on > t)) continue;
      const pushed = x.tPush != null && x.tPush <= t;
      if (pushed && x.tPushEnd <= t) { if (t - x.tPushEnd <= SIM.prevKeepMs) { const q = stMap.get(v.stand); const life = lifeOf(v, x); if (!q) stMap.set(v.stand, { af: null, typeKey: null, icao: null, freighter: false, pose: null, state: 'empty', since: x.tPushEnd, service: 'turn', prev: life }); else if (!q.prev || q.prev.tPush < life.tPush) q.prev = life; } continue; }
      const life = lifeOf(v, x); if (life.tUndock > t) life.tUndock = null; if (life.tPush > t) life.tPush = null;   // (a state never shows what is only known from a later commit)
      let state, since;
      if (pushed) { state = 'pushing'; since = x.tPush; }
      else if (x.tUndock != null && x.tUndock <= t) { state = 'early'; since = x.tUndock; }
      else if (x.on == null || x.tDocked <= t) { state = 'docked'; since = x.tDocked ?? plan.t0; }
      else if (x.tDock <= t) { state = 'docking'; since = x.tDock; }
      else { state = null; since = x.on; }   // on block, the bridge not called yet: no engine state (gate_sync)
      const service = !pushed && x.cold && x.cold[0] <= t && t < x.cold[1] ? 'cold' : 'turn'; const prev = (stMap.get(v.stand) || {}).prev || null;
      stMap.set(v.stand, { af: v.af, typeKey: life.typeKey, icao: life.icao, freighter: life.freighter, pose: life.pose, state: state || 'empty', since, service, tDock: life.tDock, tUndock: life.tUndock, tPush: life.tPush, prev, mv: x.m.id, onBlock: x.on, parked: true });
      if (pushed) continue;                 // drawn by its push trajectory below
      const m = v.dep && (x.tUndock != null && x.tUndock <= t || v.parked0) ? sch.mv.get(v.dep) : x.m; const p = perf(m.icao); const phase = sch.stand.get(v.stand).contact ? 'gate' : 'parked';
      aircraft.push(ac(m, { stand: v.stand, runway: null }, parkedPose(v.stand, p, t, phase)));
    }
    for (const r of allRecs()) {
      if (r.gone || t < r.t0 || t > r.t1 || (r.role === 'arr' && t >= r.on)) continue;
      aircraft.push(ac(r.m, { stand: r.stand, runway: r.end }, TJ.evalTraj(partAt(r, trajsOf(r), t), t, {})));
    }
    aircraft.sort((a, b) => (+a.id.slice(3)) - (+b.id.slice(3)));
    return { t, aircraft, stands: stMap, runway: runway(t) };
  }

  // ---- events
  /** events with tA < t <= tB, in (t, kind, stand, movement) order */
  function events(tA, tB) {
    need(tB); const E = []; const put = (t, kind, mv, stand, data = {}) => { if (t > tA && t <= tB && t != null) E.push({ t, kind, mv, stand, data }); };
    for (const L of sch.visits.values()) for (const v of L) {
      const x = visitTimes(v); if (x.on === undefined || x.on > tB || (x.tPushEnd != null && x.tPushEnd <= tA)) continue; const m = x.m; const life = lifeOf(v, x); const data = { af: v.af, typeKey: life.typeKey, icao: life.icao, freighter: life.freighter, pose: life.pose };
      if (x.on != null) { put(x.on, 'onblock', m.id, v.stand, data); if (x.contact) { put(x.tDock, 'dock', m.id, v.stand, data); put(x.tDocked, 'docked', m.id, v.stand, data); } }
      const dm = v.dep || m.id;
      if (x.cold) { if (x.on != null || x.cold[0] > plan.t0) put(x.cold[0], 'service', m.id, v.stand, { ...data, mode: 'cold' }); if (x.tPush == null || x.cold[1] < x.tPush) put(x.cold[1], 'service', dm, v.stand, { ...data, mode: 'turn' }); }
      put(x.tUndock, 'undock', dm, v.stand, data); put(x.tPush, 'pushstart', dm, v.stand, data); put(x.tPush, 'offblock', dm, v.stand, data); put(x.tPushEnd, 'pushend', dm, v.stand, data);
    }
    for (const r of allRecs()) { if (r.gone) continue; if (r.role === 'dep') put(r.roll, 'takeoff', r.id, r.stand, { af: r.m.af, runway: r.end, liftoff: r.lof }); else put(r.td, 'touchdown', r.id, r.stand, { af: r.m.af, runway: r.end, exit: r.exitId }); }
    for (const s of timeline.switches) if (s.t <= (sch.tNow ?? -Infinity)) put(s.t, 'switch', null, null, { from: s.from, to: s.to, reason: s.reason });
    const O = { onblock: 0, dock: 1, docked: 2, undock: 3, pushstart: 4, offblock: 5, pushend: 6, service: 7 };
    E.sort((a, b) => (a.t - b.t) || ((O[a.kind] ?? 9) - (O[b.kind] ?? 9)) || (String(a.stand) < String(b.stand) ? -1 : String(a.stand) > String(b.stand) ? 1 : 0) || (String(a.mv) < String(b.mv) ? -1 : 1));
    return E;
  }

  // ---- aggregates
  const Q = (a) => { const b = a.slice().sort((x, y) => x - y); const p = (u) => (b.length ? Math.round(b[Math.min(b.length - 1, Math.floor(u * b.length))] / 100) / 10 : null); return { n: b.length, p50: p(0.5), p90: p(0.9), max: b.length ? Math.round(b[b.length - 1] / 100) / 10 : null }; };
  function stats() {
    const R = [...sch.recs.values()].filter(r => !r.gone), D = R.filter(r => r.role === 'dep'), A = R.filter(r => r.role === 'arr'); const w = (r, k) => r.stops.filter(s => !k || s.kind === k).reduce((n, s) => n + s.b - s.a, 0);
    const crossDep = D.filter(r => r.cross); const s = sch.stats;
    return { movements: R.length, dep: D.length, arr: A.length, dropped: s.dropped, diverted: s.diverted, crossSide: plan.stats.crossSide, realloc: s.realloc, replanned: s.replanned, keptOldEnd: s.keptOldEnd, rearranged: s.rearranged, parkedTight: s.parkedTight, parkedKept: s.parkedKept, outlineKept: s.outlineKept, crossings: crossDep.length + A.filter(r => r.stops.some(x => x.kind === 'rwyhold')).length,
      waitS: { stand: Q(D.map(r => r.off - r.want)), air: Q(A.map(r => r.td - r.want)), hold: Q(D.map(r => w(r, 'lineup'))), crossing: Q(crossDep.map(r => w(r, 'rwyhold'))), taxiOut: Q(D.map(r => w(r))), taxiIn: Q(A.map(r => w(r) - 5000)) },
      rotS: Q(A.map(r => r.rot)), taxiOutS: Q(D.map(r => r.roll - r.off)), taxiInS: Q(A.map(r => r.on - r.td)), ms: { route: Math.round(s.msRoute), traj: Math.round(s.msTraj), prepare: Math.round(s.msItin), search: Math.round(s.msSearch), outline: Math.round(s.msOutline) }, solves: s.solves, expansions: s.expansions, legs: s.legs };
  }
  const hex = (h) => (h >>> 0).toString(16).padStart(8, '0');
  // ---- P3-C3: export, import (js/sim/daypack.js)
  const nextOpen = () => { if (imported) return sch.next; const q = sch.queue[sch.qi]; return q ? q.t : Infinity; };
  /** {to: every instant before it is final and can be asked for, done: the whole day is decided} */
  const covered = () => { const to = nextOpen(); return { to, done: to === Infinity }; };
  const exporter = () => new DayExporter({ plan, sch: () => sch, timeline: () => timeline, committedTo: () => committedTo, routeOf });
  let keyOf = null;
  /** what the committed day depends on (parts, each a short text): the validity key of a day file */
  function key() { if (!keyOf || keyOf.tl !== timeline) keyOf = { tl: timeline, k: commitKey({ plan, timeline, stands, gateTimes, routeTable, taxigraph, notams, P: sch.P, perf, shape }) }; return keyOf.k; }
  /** adds a batch of another Sim's exporter; batch 0 starts over. With a key (a day file's) nothing is taken unless it equals this Sim's own. {ok, reason, from, to, records, replaced, reset} */
  function importDay(batch, fileKey = null) {
    if (!imported) return { ok: false, reason: 'this Sim commits by itself (createSim with imported: true)' }; if (fileKey) { const d = keyDiff(fileKey, key()); if (d) return { ok: false, reason: d }; }
    const over = !!batch && batch.seq === 0 && sch.seq > 0; const S = over ? newScheduler() : sch; const r = S.apply(batch); if (!r.ok) return { ...r, reset: false };
    if (over) { sch = S; trajs.clear(); committedTo = -Infinity; } if (batch.to != null && batch.to > committedTo) committedTo = batch.to; return { ...r, reset: over };
  }
  return {
    plan, commitUntil, stateAt, runway, events, hashes: () => ({ plan: plan.hash, commit: hex(sch.hash), n: sch.nCommits }), stats,
    setReports, warm, ready: (t) => sch.pendingAt(t) === 0, pendingAt: (t) => sch.pendingAt(t), movement: (id) => sch.mv.get(id) || null, record: (id) => recOf(id) || null, records: () => [...allRecs()],
    trajs: (id) => { const r = recOf(id); return r && !r.gone ? trajsOf(r) : null; }, covered, exporter, key, importDay, prepare, unprepared, imported,
    info: () => ({ committedTo, params: { SCHED: sch.P, SIM }, switches: timeline.switches, log: sch.log.slice() }), _sched: () => sch,
  };
}

/** the plan, the routers and the sim from the data files (window globals in the page, JSON in node) */
export function buildSim({ day, inputs, stands, taxigraph, routes, gateTimes = null, reports = [], overlay = null, rule = undefined, prevEnd = null, params = {}, planOpts = {}, standPose = null, notams = null, plan = null, imported = false }) {
  const N = notams || inputs.notams;
  const pl = plan || buildDayPlan({ day, inputs, stands, overlay, notams: N, gateTimes, prevEnd, opts: { ...(rule ? { rule } : {}), ...planOpts } });
  const router = makeRouter(taxigraph, { table: routes, stands, slim: true }); const ta = inputs && inputs.turnaround;
  const sched = { ...(ta ? { minTurnNarrowMs: ta.minNarrowS * 1000, minTurnWideMs: ta.minWideS * 1000 } : {}), ...(params.sched || {}) };
  return createSim({ plan: pl, router, perf: perfOf, gateTimes, wx: { reports }, notams: N, params: { ...params, sched }, stands, routeTable: routes, taxigraph, standPose, imported });
}
export { SCHED, ICAO_TYPES };
