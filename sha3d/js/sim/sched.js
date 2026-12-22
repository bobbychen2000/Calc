// SHA Live 3D Phase 3 (package P3-C1): the scheduler (design s.1.4, s.4.3, s.4.5, s.4.6). New file, pure ES module (node +
// browser). It turns the day plan into committed movements, one at a time in a fixed order, each fitted around every
// earlier reservation (js/sim/resv.js). Docs: docs/phase3/schedule.md.
//
// Commit path: integers (ms, cm, cm/s), + - * /, Math.round / ceil / floor / min / max / abs and Math.sqrt only; no Math.random,
// no clock. The result depends on the plan, the reports, the NOTAM records and the data files, never on how the work is sliced.
//
// How one movement is placed. Its route (package B) is a fixed path with STATIONS where it may stop (holding positions, ends
// of blocks outside every no-stop zone, 60 m before a junction). Between two stations it runs without a stop, on package
// B's own speed profile. A search over (station, free interval) finds the cheapest way through the gaps the earlier
// movements leave: start on time, wait where waiting is natural (at the runway hold, at the stand), never inside a no-stop
// zone, never in a block somebody else needs meanwhile. Blocks do not know wing tips and tails, so the solution is then checked with the
// outlines of the aircraft (resv.js OUTLINE) against every decided movement, and for the 60 m behind the one ahead; a clash becomes a forbidden box
// (stretch of the route x time) and the search runs again. Parked aircraft in the way are such boxes from the start.
//
// Two events decide movements again: a direction switch (commitSwitch) and a report below the landing minimum (commitLowVis). Every function* yields between
// steps of a few ms, so that run() can pause; nothing a reader sees before the decision's own time changes meanwhile (`was`).
import { Resv, RunwayOps, RWY, FAR, runwayOf, oppositeEnd, OUTLINE, Way, Track, firstClash, clashBoxes, trailBoxes, clashKind, clashLimit, parkedStretches, standsNear, standCells } from './resv.js';
import { draw, drawInt, fnv1a32 } from './rng.js';
import { pointAtDet } from './path.js';
import * as TJ from './traj.js';
import { PERF } from './perf.js';
import { hdgVec } from '../geo.js';

const S = 1000, MIN = 60000;
export const SCHED = {
  commitLeadDepMs: 5 * MIN, commitLeadArrMs: 20 * MIN,   // design s.1.4
  tailGapCm: 2000,          // a block is free when the tail is 20 m past its end (the follower's nose tip is 3-6 m ahead of its nose gear: >= 14 m between two stopped aircraft) [inf]
  clearMs: 5000,            // ... + 5 s (design s.4.5)
  boxStopCm: 6000,          // stop >= 60 m before a taxiway or lane junction: clear of a crossing 65 m span and of a leader that turns there [inf]
  stationGapCm: 1500, holdGapCm: 4000,   // stations closer than 15 m are one; none within 40 m of a holding position
  queueCm: 80000,           // departures line up behind each other over the last 800 m before a runway hold: waiting there costs little, but more than at the hold, so they move up [inf]
  leadinMs: 5000,           // the stop before the lead-in, AIP (mirror) AD 2.20 3.2.2.2 (5 s inf; router.js leadinStopMs)
  stayMs: 1000, quickMs: 40 * S,   // a wait <= 40 s at the stand / in the air that clears the whole run is taken without looking for stops [inf]
  minTurnNarrowMs: 35 * MIN, minTurnWideMs: 60 * MIN,   // inputs.turnaround minima [inf]; the caller overrides them with the plan inputs
  taxiCapMs: 6 * MIN, taxiCapTargetMs: 4 * MIN, taxiCapLossMs: 3 * MIN, taxiCapStepMs: 30 * S, taxiCapTries: 6,   // a departure that would wait longer than 6 min on the taxiways waits at its stand until 4 min are left [inf]
  dayStartMs: 2 * 3600 * S, dayHoldMs: 60 * S, dayHoldTargetMs: 20 * S,   // a departure scheduled at or after 06:00 local (2 h after the operating day begins) does not start its roll before 06:00 (lead decision; the
                            // night window: plan.md); it leaves its stand later instead of standing at the hold for more than 1 min [inf]
  lowVisStepMs: 30 * MIN, lowVisHolds: 2,   // visibility below 550 m: an arrival waits for the next report, twice at most in the whole day, then goes elsewhere (design s.4.6); one already decided does so
                            // too when its drawn final has not begun (commitLowVis) [inf]
  routeKeep: 120,           // routes with their gear followers kept per router (70-100 kB each); more are dropped and built again when needed
  altRefs: ['C', 'D'], altTry: 1, altMs: 2 * MIN, altGainMs: 40 * S,   // the parallel taxiways C / D west of 18R/36L carry both directions: a movement
                            // that the ground holds > 2 min tries the route that avoids the one it follows longest and takes it when it arrives >= 40 s earlier; held longer still by a
                            // parked aircraft whose departure is decided, it passes that one at gapStandCm on the same terms [inf]
  rearrangeMs: [0, 4 * MIN, 8 * MIN, 12 * MIN],   // direction switch: how much later a departure is tried whose stand is promised to an arrival [inf]
  switchKeepMs: 8 * MIN,    // direction switch: a departure lined up (an arrival landing) within 8 min keeps the old end (design s.1.4)
  reallocMs: 5 * MIN,       // an arrival whose stand is free only > 5 min after its planned on-block takes another stand (design s.4.5) [inf]
  standGapMs: 60 * S,       // the stand entry starts >= 60 s after the previous occupant's push has ended [inf]
  bufferMs: 10 * MIN,       // planned gap between occupants when a stand is re-allocated (design s.2.4)
  dropMs: 2 * 3600 * S,     // no place within 2 h: dropped and counted (design s.4.5, target 0)
  adjMaxM: 80,              // neighbouring stands within 80 m (cls_evidence.neighbours) follow AIP (mirror) AD 2.20 3.2.2.1
  intersectionP: 300,       // code C departures from H2 (18R) / H6 (36L), per mille (design s.4.2) [inf]
  tdOffsetStepCm: 2000, tdOffsetN: 3,   // touchdown spread +-60 m in 20 m steps (design s.4.2) [inf]
  gapParkedCm: 450, gapParkedWideCm: 750, wideSpanCm: 3650,   // clearance of a taxiing aircraft to a parked one: MH 5001-2021 table 4.9.5 (design s.5), code C / D-F
  gapStandCm: 100, leadinNearCm: 8000,   // on the push, at start-up and over the last 80 m to the stand the stand layout decides (stands.md s.3: 25 pairs are closer): only a contact counts [inf]
  jumps: 12,                // later starts looked at from one station before the rest is settled as it comes [inf]
  outlineTries: 12,         // searches with new boxes before the next smaller gap (OUTLINE.levels) [inf]
  pullMs: 60 * MIN,         // an aircraft in the way whose departure is planned within 60 min: that departure is decided first [inf]
  ebHalfWidthCm: 7500,      // the end-around counts as "behind the runway" within 75 m of the extended centreline [inf]
  minFinalMs: 260 * S,      // an arrival is committed at least this long before touchdown (the drawn final takes 165-190 s)
  cost: { gate: 0.1, air: 0.5, hold: 0.02, cross: 0.08, queue: 0.12, wait: 0.4, stop: 10, stopHold: 2 },   // search weights (s per s waited, s per stop): the runway hold is
                            // the cheapest place to wait, so aircraft cross 18L/36R in the first gap and move up [inf]
  src: 'inf', basis: 'design.md s.1.4, s.2.4, s.4.2-4.6',
};
const PUR = { EXIT: 0x2001, TDOFF: 0x2002, ENTRY: 0x2003 };
const byS0 = (a, b) => (a.s0 - b.s0) || (a.a - b.a);
// passRel of a landing (when its nose gear is at runway station s) stays with its record for the day. These functions stand here, not inside the class, so that they hold nothing but what they
// name (a route with its gear follower would be 0.1 MB each)
const passOnOf = (app, land, tdN) => { const M = new Map(); return (s) => { let r = M.get(s); if (r === undefined) { r = TJ.timeAtS(s <= tdN ? app : land, s); M.set(s, r); } return r; }; };
const passOf = (on, exitS, late, vac) => (s) => (s <= exitS ? on(s) : late.get(s) ?? vac);
const lateOf = (marks, t, base, vac) => { const M = new Map(); for (const [s, e] of marks) M.set(s, t[e] < 0 ? vac : base + t[e]); return M; };
const HOLD = { lineup: 1, rwyhold: 1, endbox: 1, queue: 1 };   // 'queue': a block station in the last queueCm before a runway hold

export class Scheduler {
  /** o: {plan, router, routerFor(variant) -> router, perf, shape(icao) -> bodyShape, notamIx, timeline, stands (SHA_STANDS), standTable, params} */
  constructor(o) {
    this.o = o; this.plan = o.plan; this.P = { ...SCHED, ...(o.params || {}) }; this.P.cost = { ...SCHED.cost, ...((o.params || {}).cost || {}) };
    this.resv = new Resv(); this.ops = new RunwayOps(o.notamIx);
    this.mv = new Map(); this.recs = new Map(); this.ix = new Map();
    this.itins = new Map(); this.tracks = new Map(); this.pulled = new Map(); this.fixed = new Map(); this.fixedOf = new Map(); this.lowVis = new Map(); this.hash = 0x811c9dc5; this.nCommits = 0;
    this.stats = { dropped: 0, droppedIds: [], diverted: 0, divertedIds: [], lowVisHeld: 0, realloc: 0, solves: 0, expansions: 0, legs: 0, itins: 0, retries: 0, parkedScreened: 0, parkedKept: 0, parkedTight: 0, pulled: 0, clashes: 0, boxes: 0, gap: {}, outlineKept: 0, msOutline: 0, capped: 0, overCap: 0, trail: 0, lowVisRedone: 0, altTried: 0, altTaken: 0, replanned: 0, keptOldEnd: 0, rearranged: 0, keptMoving: 0, msRoute: 0, msItin: 0, msTraj: 0, msSearch: 0 };
    this.log = []; this.was = null;
    this.setup();
  }

  // ------------------------------------------------------------------------------------------ stands and commit order
  setup() {
    const { plan, stands } = this.o; const P = this.P;
    this.stand = new Map(); this.shapes = new Map(); for (const m of plan.movements) if (!this.shapes.has(m.icao)) this.shapes.set(m.icao, this.o.shape(m.icao));
    const names = new Set((stands.stands || []).map(s => s.name));
    const r7 = (x) => Math.round(x * 1e7) / 1e7;
    for (const s of stands.stands || []) {
      const hv = hdgVec(s.hdg); const nb = (s.cls_evidence && s.cls_evidence.neighbours) || {}; const adj = [];
      for (const k of ['left', 'right']) if (nb[k] && names.has(nb[k][0]) && nb[k][1] <= P.adjMaxM) adj.push(nb[k][0]);
      this.stand.set(s.name, { name: s.name, nose: s.nose, hdg: s.hdg, contact: !!s.contact, excl: (s.excl || []).filter(x => names.has(x)), adj, pose: { x: Math.round(s.nose[0] * 100), z: Math.round(s.nose[1] * 100), fx: r7(hv[0]), fz: r7(hv[1]) } });
    }
    for (const s of this.stand.values()) for (const n of s.adj) { const q = this.stand.get(n); if (!q.adj.includes(s.name)) q.adj.push(s.name); }
    const pair = (p, a, b) => p + (a < b ? a + '|' + b : b + '|' + a);
    for (const s of this.stand.values()) {
      s.stIdx = [this.resv.idx('st:' + s.name), ...s.excl.map(e => this.resv.idx(pair('ex:', s.name, e)))];
      s.adjIdx = s.adj.map(n => this.resv.idx(pair('adj:', s.name, n)));
    }
    this.cells = standCells([...this.stand.values()], this.shapes.values());
    // visits per airframe and per stand (the plan's; a re-allocation moves them)
    this.visits = new Map([...this.stand.keys()].map(k => [k, []])); this.afVisits = new Map();
    for (const m of plan.movements) this.mv.set(m.id, m);
    plan.movements.forEach((m, i) => this.ix.set(m.id, i));
    this.afIx = new Map(plan.airframes.map((a, i) => [a.id, i]));
    for (const m of plan.movements) {
      if (m.role === 'arr') { const v = { af: m.af, stand: m.stand, arr: m.id, dep: null, from: m.tBlock, to: plan.t1, on: null, off: null, cross: m.overflow }; this.push(v); }
      else {
        const L = this.afVisits.get(m.af); let v = L && L[L.length - 1];
        if (!v || v.dep || m.startsParked) { v = { af: m.af, stand: m.stand, arr: null, dep: null, from: plan.t0, to: 0, on: plan.t0, off: null, parked0: true, cross: m.overflow }; this.push(v); this.occupy(v, plan.t0 - 3600000); }
        v.dep = m.id; v.to = m.tBlock;
      }
    }
    for (const L of this.visits.values()) L.sort((a, b) => a.from - b.from);
    // commit times (design s.1.4) with the dependency order: a stand's departure before the next arrival there, an
    // airframe's arrival before its departure. The earlier one is pulled forward (never the later one back), so an arrival
    // is always committed before its drawn final starts (schedule.md D1)
    const tc = new Map();
    for (const m of plan.movements) tc.set(m.id, m.role === 'arr' ? m.tRwy - P.commitLeadArrMs : m.tBlock - P.commitLeadDepMs);
    this.tc = tc; this.relaxOrder(plan.movements.map(m => m.id), -FAR);
    this.queue = plan.movements.map(m => ({ t: tc.get(m.id), id: m.id })).sort((a, b) => (a.t - b.t) || (a.id < b.id ? -1 : 1));
    for (const e of this.eventsAfter(-FAR)) this.queue.push(e);
    this.sortQueue(0); this.qi = 0; this.gen = null;
  }
  /** queue entries of the runway timeline after t: direction switches and reports below the landing minimum (sw: not a movement) */
  eventsAfter(t) { const L = this.o.timeline; return [...L.switches.map(s => ({ t: s.t, id: 'switch:' + s.t, sw: s })), ...L.lows.map(s => ({ t: s.t, id: 'lowvis:' + s.t, sw: { ...s, low: true } }))].filter(e => e.t > t); }
  push(v) { this.visits.get(v.stand).push(v); if (!this.afVisits.has(v.af)) this.afVisits.set(v.af, []); this.afVisits.get(v.af).push(v); }
  sortQueue(from) { const Q = this.queue; const tail = Q.splice(from).sort((a, b) => (a.t - b.t) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)); for (const x of tail) Q.push(x); }
  /** visits that share a stand (its exclusive partner included), by planned start */
  sharing(stand) { const s = this.stand.get(stand); if (!s.excl.length) return this.visits.get(stand); return [stand, ...s.excl].flatMap(n => this.visits.get(n)).sort((a, b) => a.from - b.from); }
  /** the dependencies among movements: [before, after] */
  edgesOf(ids) {
    const E = [];
    for (const id of ids) {
      const m = this.mv.get(id); const L = this.afVisits.get(m.af); const v = L.find(x => x.arr === id || x.dep === id);
      if (m.role === 'dep') { if (v.arr) E.push([v.arr, id]); continue; }
      for (const u of this.sharing(v.stand)) if (u !== v && u.dep && u.from < v.from) E.push([u.dep, id]);
      const i = L.indexOf(v); if (i > 0 && L[i - 1].dep) E.push([L[i - 1].dep, id]);
    }
    return E;
  }
  relaxOrder(ids, floor) {
    const tc = this.tc, E = this.edgesOf(ids);
    for (let pass = 0; pass < 200; pass++) {
      let ch = false;
      for (const [a, b] of E) { if (this.recs.has(a)) continue; const t = Math.max(floor, tc.get(b) - 1); if (tc.get(a) > t) { tc.set(a, t); ch = true; } }
      if (!ch) break;
    }
  }
  /** commit a movement again dt later (an arrival that holds outside), and everything that depends on it after it */
  postpone(id, dt) { this.tc.set(id, this.tNow + dt); this.queue.push({ t: this.tNow + dt, id }); this.reorder(); }
  /** the open decisions in the order of their dependencies: the later one is moved back */
  reorder() {
    const tc = this.tc, rest = this.queue.slice(this.qi + 1).filter(q => !q.sw), E = this.edgesOf(rest.map(q => q.id));
    for (let pass = 0; pass < 200; pass++) { let ch = false; for (const [a, b] of E) if (!this.recs.has(a) && a !== b && tc.get(b) <= tc.get(a) && !this.recs.has(b)) { tc.set(b, tc.get(a) + 1); ch = true; } if (!ch) break; }
    for (const q of rest) q.t = tc.get(q.id); this.sortQueue(this.qi + 1);
  }
  owner(af) { return 100000 + this.afIx.get(af); }
  /** the airframe holds its stand from `a` on (open end until its departure is committed) */
  occupy(v, a, b = FAR) { for (const k of this.stand.get(v.stand).stIdx) this.resv.add(k, a, b, this.owner(v.af)); }
  release(v, b) { for (const k of this.stand.get(v.stand).stIdx) this.resv.setEnd(k, this.owner(v.af), b); }

  // ------------------------------------------------------------------------------------------ itineraries
  perfOf(m) { return this.o.perf(m.icao); }
  /** everything the search needs about one route for one type (cached) */
  itin(route, perf, key, extra, marks = null) {
    let it = this.itins.get(key); if (it) return it; const p0 = this.now();
    const P = this.P; const tail = perf.lenCm - perf.noseGearCm, rel = tail + P.tailGapCm; const len = route.lenCm, dep = route.kind === 'dep';
    const R = []; const add = (w, c, s0, s1, sp = null) => R.push({ w, c, s0, s1, sp });
    const tip = (x) => Math.max(0, x - perf.noseGearCm), sHold = dep ? tip(route.lineup.holdSCm) : 0;   // a strip is entered by the nose tip
    const two = new Map();
    for (const b of route.blocks) {
      if (b.res === false) continue;
      if (b.kind === 'rwy') { if (b.crossing) { const c = route.crossings.find(x => x.node === b.node && x.sInCm === b.s0Cm) || route.crossings.find(x => x.node === b.node); add(-1, -1, tip(b.s0Cm), b.s1Cm + tail, { kind: 'cross', rw: c.runway, along: c.alongCm, ref: c.ref }); } continue; }
      if (b.kind === 'endbox') { const e = this.ebStretch(route, b); if (e) add(-1, -1, tip(e[0]), e[1] + tail, { kind: 'eb', end: b.end }); continue; }
      const k = this.resv.idx(b.id); add(k, k, b.s0Cm, b.s1Cm + rel);
      if (b.kind === 'link' && b.twoWay && b.dir) { const q = two.get(b.link + ':' + b.dir); if (q) { q.s0 = Math.min(q.s0, b.s0Cm); q.s1 = Math.max(q.s1, b.s1Cm + rel); q.n++; } else two.set(b.link + ':' + b.dir, { link: b.link, dir: b.dir, s0: b.s0Cm, s1: b.s1Cm + rel, n: 1 }); }
    }
    // a two-way link of several blocks is exclusive against the other direction as a whole (design s.4.5)
    for (const q of two.values()) if (q.n > 1) add(this.resv.idx('D' + (q.dir > 0 ? '+' : '-') + q.link), this.resv.idx('D' + (q.dir > 0 ? '-' : '+') + q.link), q.s0, q.s1);
    const st = this.stand.get(route.stand);
    if (dep) add(-1, -1, sHold, FAR, { kind: 'dep' });
    else {   // the stand from the lead-in on; no movement at a neighbouring stand meanwhile (AIP (mirror) AD 2.20 3.2.2.1)
      const h = route.holds.find(x => x.kind === 'leadin'); const s0 = h ? h.sCm : len - 1;
      for (const k of st.stIdx) add(k, k, s0, FAR, { kind: 'stand' });
      for (const k of st.adjIdx) add(k, k, s0, len);
    }
    R.sort((a, b) => (a.s0 - b.s0) || (a.s1 - b.s1) || (a.w - b.w));
    // stations
    const Sx = this.stations(route, perf); const n = Sx.length - 1;
    const M = marks ? marks(tail) : []; const X = new Float64Array(2 * R.length + 1 + M.length); let nx = 0; const put = (s) => { if (s >= 0 && s <= len) X[nx++] = s; }; for (const r of R) { put(r.s0); put(r.s1); } put(dep ? sHold : route.vacate.sCm + tail); for (const m of M) put(m.q);
    const Y = X.subarray(0, nx).sort(); let ne = 0; for (let i = 0; i < nx; i++) if (!i || Y[i] !== Y[i - 1]) Y[ne++] = Y[i]; const E = Y.slice(0, ne);   // the stations whose passing times are needed
    const eOf = (s) => { let lo = 0, hi = ne - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (E[m] < s) lo = m + 1; else hi = m; } return lo; };
    const e0 = new Int32Array(R.length), e1 = new Int32Array(R.length); for (let i = 0; i < R.length; i++) { e0[i] = eOf(R[i].s0); e1[i] = R[i].s1 <= len ? eOf(R[i].s1) : -1; }
    it = { key, route, perf, icao: perf.icao, tail, len, dep, R, n: R.length, S: Sx.map(x => x.s), type: Sx.map(x => x.type), last: n, mand: Sx.findIndex(x => x.type === 'leadin'), E, e0, e1, legs: new Map(), box: [], near: null, way: null, lp: 0, latest: FAR, marks: new Map(M.map(m => [m.s, eOf(m.q)])), ...extra };
    if (dep) {
      const push = TJ.pushTraj(route, perf, 0); it.push = push; it.lp = route.push.lenCm; it.pushEndRel = push.marks.pushEndMs; it.base = push.t1;
      it.pushIdx = route.push.resources.map(id => this.resv.idx(id)); it.adjIdx = st.adjIdx;
      const to = TJ.takeoffTraj(route.end, route.lineup, perf, 0); it.rw = runwayOf[route.end]; it.eHold = eOf(sHold);
      it.lofRel = to.marks.liftoffMs; it.farRel = to.marks.farEndMs; it.fadeRel = to.marks.fadeMs; it.s0 = to.segs[0].s0Cm; it.lofS = to.marks.liftoffSCm; it.a = perf.aToCms2; it.vlof = perf.vlofCms;
    } else it.eVac = eOf(route.vacate.sCm + tail);
    const dt = this.now() - p0; this.stats.msItin += dt; this.stats.itins++;
    this.itins.set(key, it); if (this.itins.size > 48) this.itins.delete(this.itins.keys().next().value);
    return it;
  }
  // ------------------------------------------------------------------------------------------ outlines (resv.js OUTLINE)
  shapeOf(icao) { return this.shapes.get(icao); }
  wayOf(it) { return it.way || (it.way = new Way(it.route, it.perf, this.shapeOf(it.icao))); }
  /** a solution as a movement over time: push, start-up, runs and stops; an arrival then stands at its stand until `hold` */
  trackOf(it, sol, o, hold = 0) {
    const L = []; let t = sol.T;
    if (it.dep) { L.push({ a: t, b: t + it.pushEndRel, tr: it.push, k: 1, s: -it.lp }, { a: t + it.pushEndRel, b: t + it.base, tr: null, k: 0, s: 0 }); }
    for (const r of sol.runs) { const a = r.i < 0 ? r.at + it.base : r.at; if (r.i >= 0 && a > r.from) L.push({ a: r.from, b: a, tr: null, k: 0, s: it.S[r.i] }); t = a + r.leg.dur; if (t > a) L.push({ a, b: t, tr: r.leg.tr, k: 1, s: 0 }); }
    if (hold > t) L.push({ a: t, b: hold, tr: null, k: 0, s: it.len, hold: true }); return new Track(o, this.wayOf(it), L);
  }
  /** the distance a taxiing aircraft keeps from a parked one; standGap: at station s of a decided movement (track x), the push, the start-up and the lead-in included */
  parkedGap(perf) { return perf.spanCm > this.P.wideSpanCm ? this.P.gapParkedWideCm : this.P.gapParkedCm; }
  standGap(x, s) { return s <= 0 || s >= x.way.len - this.P.leadinNearCm ? this.P.gapStandCm : this.parkedGap(this.perfOf(this.plan.movements[x.o])); }
  /** the aircraft that stand where a route passes too close to them, as boxes [on-block, off-block); FAR while their departure is not decided */
  parkedBoxes(it, t, tight = false) { const p0 = this.now(), L = this.parkedBoxes0(it, t, tight); this.stats.msOutline += this.now() - p0; return L; }
  parkedBoxes0(it, t, tight) {
    const own = this.stand.get(it.route.stand), P = this.P, W = this.wayOf(it), out = [], far = this.parkedGap(it.perf);
    if (!it.near) it.near = standsNear(W, this.cells).filter(e => e.s !== own && !own.excl.includes(e.s.name)).map(e => ({ ...e, by: new Map() }));
    for (const e of it.near) {
      const s = e.s;
      for (const v of this.visits.get(s.name)) {
        const on = v.parked0 ? -FAR : v.on; if (on == null) continue; const D = v.dep ? this.recs.get(v.dep) : null, off = D && !D.gone ? D.off : FAR; if (off <= t) continue;
        const icao = this.mv.get(v.arr || v.dep).icao, key = tight ? icao + '|' : icao; let L = e.by.get(key); if (!L) {
          const B = this.shapeOf(icao); L = parkedStretches(W, B, s.pose, tight ? P.gapStandCm : far, e.k0, e.k1); const near = (x) => x[0] <= 0 || x[1] >= it.len - P.leadinNearCm;   // on the push, the start-up and the lead-in the stand layout decides
          if (L.some(near)) L = L.filter(x => !near(x)).concat(parkedStretches(W, B, s.pose, P.gapStandCm, e.k0, e.k1).filter(near)); e.by.set(key, L);
        }
        for (const [s0, s1] of L) out.push({ s0, s1, a: on, b: off, o: 'p' + s.name, v });
      }
    }
    return out;
  }
  /** a route that keeps clear of the parked aircraft in the way (boxes without an end): the links under its wings there are closed and it is routed again
   *  (one-off router; the route table knows no such limit, request to package B). The push must stay the same. null when there is none */
  *clearRoute(it, variant, t, q) {
    this.stats.parkedScreened++; const avoid = new Set(); let cur = it;
    for (let k = 0; k < 4; k++) {
      const xw = Math.round(cur.perf.lenCm * 0.5) - cur.perf.noseGearCm; let n = avoid.size;
      for (const x of cur.box) { if (x.b < FAR || x.a > t + 30 * MIN) continue; if (x.s0 < 0 || x.s1 >= cur.len) return null; for (const p of cur.route.pieces) if (p.linkId != null && p.s0Cm < x.s1 && p.s0Cm + p.lenCm > x.s0 - xw) avoid.add(p.linkId); }
      if (avoid.size === n) return null; const v2 = variant + (variant.includes('-') ? '.' : '-') + [...avoid].sort((x, y) => x - y).map(l => 'x' + l).join('.'); const R0 = it.route;
      const fk = [R0.kind, R0.stand, R0.end, R0.exitId, R0.entry, R0.cls, R0.geom, v2].join('|'); let r2 = this.fixed.get(fk);
      if (r2 === undefined) { const R = this.router(v2); yield; r2 = (yield* this.makeRoute(q, R)) || null; this.fixed.set(fk, r2); yield; }
      if (!r2 || (it.dep && (r2.push.lenCm !== R0.push.lenCm || r2.push.swing !== R0.push.swing))) return null;
      const i2 = q.itin(r2, v2); i2.box = this.parkedBoxes(i2, t); yield; if (!this.blocked(i2, t)) return { it: i2, variant: v2 }; cur = i2;
    }
    return null;
  }
  /** a parked aircraft (departure not decided) that stands in the way before a run without stops from t on would have passed it */
  hard(it, x, t) {
    if (x.b < FAR) return false; if (x.a <= t) return true; const L = this.leg(it, -1, it.mand >= 0 ? it.mand : it.last), e = Math.min(x.s1, it.S[it.mand >= 0 ? it.mand : it.last]);
    return x.a <= t + (it.dep && e <= 0 ? it.pushEndRel : it.base + TJ.timeAtS(L.tr, e));
  }
  blocked(it, t) { return it.box.some(x => this.hard(it, x, t)); }
  /**
   * The way of one movement: q = {it, variant, t (earliest start), make(router) -> route, itin(route, variant), best(it) (the goal the runway alone
   * would allow), place(it) -> solution, pull (may decide other departures first)}. Returns {it, sol, variant} or {pull: [departures to decide first]}.
   */
  *choose(q) {
    const P = this.P; let { it, variant } = q, sol = null; it.box = this.parkedBoxes(it, q.t); const itin = q.itin; q.itin = (r, v) => { const x = itin(r, v); x.latest = q.latest ?? FAR; return x; }; it.latest = q.latest ?? FAR; const first = it; let own = true;
    if (!this.blocked(it, q.t)) { sol = yield* q.place(it); yield; }
    if (!sol && it.box.some(x => x.b >= FAR)) {   // an aircraft stands in the way and its departure is not decided: another way, else decide that departure first
      const c = yield* this.clearRoute(it, variant, q.t, q);
      if (c) { it = c.it; variant = c.variant; own = false; sol = yield* q.place(it); yield; }
      if (!sol && q.pull) { const L = [...new Set(first.box.filter(x => x.b >= FAR && x.v.dep && !this.recs.has(x.v.dep) && x.v.to < q.t + P.pullMs).map(x => x.v.dep))]; if (L.length) return { pull: L }; }
    }
    // the way is jammed (usually one aircraft in the other direction on C or D): the parallel taxiway instead
    if (own && (!sol || sol.goal - q.best(it) > P.altMs)) for (const ref of this.altsOf(first.route)) {
      const v2 = variant + '-' + ref, R2 = this.router(v2); yield; const r2 = yield* this.makeRoute(q, R2), p2 = this.tick(); if (!r2) { yield; continue; } const i2 = q.itin(r2, v2); this.tock(p2); yield;
      i2.box = this.parkedBoxes(i2, q.t); if (this.blocked(i2, q.t)) continue;
      const s2 = yield* q.place(i2); this.stats.altTried++; if (s2 && (!sol || s2.goal < sol.goal - P.altGainMs)) { sol = s2; it = i2; variant = v2; this.stats.altTaken++; } yield;
    }
    // it waits for a parked aircraft that leaves later (its departure is decided, perhaps for this movement: pullFirst): past it at the smaller distance, as past one that stays (below)
    if (sol && sol.goal - q.best(it) > P.altMs) {
      const B = this.parkedBoxes(first, q.t).filter(x => x.b < FAR && x.a < sol.goal), near = B.length ? this.parkedBoxes(first, q.t, true) : null;
      if (near && !near.some(x => this.hard(first, x, q.t))) {
        const b0 = first.box; first.box = near; yield; const s2 = yield* q.place(first);
        if (s2 && s2.goal < sol.goal - P.altGainMs) { const S = new Set(B.filter(x => s2.runs.some(r => this.boxShift(first, r.i, r.j, r.leg, r.at, r.from, x))).map(x => x.o)); sol = s2; it = first; variant = q.variant; if (S.size) { this.stats.parkedTight++; this.log.push({ t: this.tNow, id: q.id, kind: 'parkedTight', stands: [...S] }); } } else first.box = b0;
        yield;
      }
    }
    if (!sol && first.box.some(x => x.b >= FAR)) {   // no way keeps the clearance: this way, if it does not touch anybody; else past the aircraft in the way (counted, target 0)
      const was = [...new Set(first.box.filter(x => x.b >= FAR).map(x => x.o))]; it = first; variant = q.variant; it.box = this.parkedBoxes(it, q.t, true); const tight = !this.blocked(it, q.t); if (tight) sol = yield* q.place(it);
      if (!sol) { it.box = it.box.filter(x => x.b < FAR); sol = yield* q.place(it); if (sol) this.stats.parkedKept++; } else this.stats.parkedTight++;
      if (sol) this.log.push({ t: this.tNow, id: q.id, kind: tight ? 'parkedTight' : 'parkedKept', stands: was }); yield;
    }
    return { it, sol, variant };
  }
  /** q.make(R), the search and the assembly of a route that is not in the table in steps of their own (router.js keeps what they find) */
  *makeRoute(q, R) {
    let p; if (R._search && R.info().variant === 'live') for (const f of q.steps(R)) { p = this.tick(); f(); this.tock(p); yield; }
    p = this.tick(); const r = q.make(R); this.tock(p); return r;
  }
  /** decide these departures first and this movement right after them */
  pullFirst(ids, id) {
    const n = (this.pulled.get(id) || 0) + 1; this.pulled.set(id, n); this.stats.pulled++; const S = new Set(ids); for (let i = this.qi + 1; i < this.queue.length; i++) if (S.has(this.queue[i].id)) { this.queue[i].t = this.tNow; this.tc.set(this.queue[i].id, this.tNow); }
    this.tc.set(id, this.tNow + 1); this.queue.push({ t: this.tNow + 1, id }); this.sortQueue(this.qi + 1);
  }
  /** the route of a commit record that came from a one-off router (clearRoute), or undefined */
  fixedRoute(r) { const w = this.was && this.was.get(r.id); return w && w.r === r ? w.route : this.fixedOf.get(r.id); }
  // While an event (direction switch, low visibility) decides movements again, `was` holds the records it has taken back. Whatever they show lies after the event, so an instant
  // before it is read from them (recOf, records) although the event is still open
  recOf(id) { const w = this.was && this.was.get(id); return w ? w.r : this.recs.get(id); }
  records() { if (!this.was || !this.was.size) return this.recs.values(); const L = []; for (const r of this.recs.values()) if (!this.was.has(r.id)) L.push(r); for (const w of this.was.values()) L.push(w.r); return L; }
  /** the part of an end-around inside +- ebHalfWidth of the extended runway centreline, [s0, s1] (cm) */
  ebStretch(route, b) {
    const R = this.o.runwayEnds[b.end]; const q = {}; let s0 = null, s1 = null;
    for (let s = b.s0Cm; s <= b.s1Cm; s += 1000) { pointAtDet(route.path, s, q); const lat = Math.abs((q.x - R.pCm[0]) * R.h[1] - (q.z - R.pCm[1]) * R.h[0]); if (lat <= this.P.ebHalfWidthCm) { if (s0 == null) s0 = s; s1 = s; } }
    return s0 == null ? null : [s0, s1];
  }
  /** stations of a route: [{s, type}]; first = the push end (departure), last = line-up point or stand node */
  stations(route, perf) {
    const P = this.P, len = route.lenCm, dep = route.kind === 'dep'; const B = route.blocks; const G = this.o.router.graph;
    const lo = dep ? 0 : (route.vacate ? route.vacate.tailClearCm : 0), hi = dep ? route.lineup.holdSCm : len;
    const union = (L) => { L.sort((a, b) => a[0] - b[0]); const o = []; for (const q of L) { const e = o[o.length - 1]; if (e && q[0] <= e[1]) { if (q[1] > e[1]) e[1] = q[1]; } else o.push([q[0], q[1]]); } return o; };
    // no-stop sequences (blocks that overlap or touch, movement.md s.8) and the stretches before a junction of lanes or
    // taxiways (not a stand's own lead-in junction): a stop there moves back to boxStopCm before the node
    const N = [], J = [], C = dep ? [] : [lo];
    for (const b of B) {
      if (b.res !== false && b.kind !== 'rwy') C.push(b.s0Cm); if (!(b.s1Cm > b.s0Cm)) continue; if (b.noStop) N.push([b.s0Cm, b.s1Cm]);
      if (b.kind === 'box' && !b.behind && this.laneJunction(G, b.node)) { const q = Math.min(b.s0Cm, Math.round((b.s0Cm + b.s1Cm) / 2) - P.boxStopCm); J.push([q, b.s1Cm]); C.push(q); }
    }
    const nU = union(N), jU = union(J); C.sort((a, b) => a - b);
    const H = []; for (const h of route.holds) if (h.sCm > lo || h.kind === 'leadin') H.push({ s: h.kind === 'leadin' ? h.sCm : Math.max(0, h.sCm - perf.noseGearCm), type: h.kind });   // the nose tip, not the nose gear, on a holding position
    const out = H.slice(); let last = -FAR, iN = 0, iJ = 0; const cand = [];
    for (let s of C) { while (iJ < jU.length && jU[iJ][1] <= s) iJ++; if (iJ < jU.length && s > jU[iJ][0]) s = jU[iJ][0]; cand.push(s); }
    cand.sort((a, b) => a - b);
    for (const s of cand) {
      if (s < lo || s <= 0 || s >= hi || s - last < P.stationGapCm) continue; while (iN < nU.length && nU[iN][1] <= s) iN++; if (iN < nU.length && s > nU[iN][0]) continue;
      if (H.some(q => Math.abs(q.s - s) < P.holdGapCm)) continue; out.push({ s, type: dep && H.some(q => q.type !== 'endbox' && q.s > s && q.s - s < P.queueCm) ? 'queue' : 'block' }); last = s;
    }
    out.push({ s: len, type: 'end' }); if (dep) out.push({ s: 0, type: 'start' });
    return out.sort((a, b) => a.s - b.s);
  }
  laneJunction(G, v) {
    if (!this._lj) this._lj = new Map(); let r = this._lj.get(v);
    if (r === undefined) { let n = 0; for (const id of G.adj.get(v) || []) { const l = G.L[id]; if (l.kind !== 'leadin' && l.kind !== 'push' && l.use !== 'stand') n++; } r = n >= 3; this._lj.set(v, r); }
    return r;
  }
  /** the non-stop run from station i to j (i = -1: the origin, s = 0): {dur, t: times at it.E (ms from the leg start)} */
  leg(it, i, j) {
    const key = (i + 1) * 4096 + j; let L = it.legs.get(key); if (L) return L;
    const s0 = i < 0 ? 0 : it.S[i], s1 = it.S[j];
    const p0 = this.now(); const tr = TJ.groundTraj(it.route, it.perf, 0, { sStart: s0, sEnd: s1, vStart: i < 0 && !it.dep ? it.vExit : 0, leadinStop: false }); this.stats.msTraj += this.now() - p0; this.stats.legs++;
    const E = it.E, T = new Float64Array(E.length).fill(-1); const G = tr.segs; let g = 0;
    for (let k = 0; k < E.length; k++) {
      const s = E[k]; if (s < s0) continue; if (s > s1) break;
      while (g < G.length - 1 && G[g].s1Cm < s) g++;
      const q = G[g]; if (q.s0Cm >= s) { T[k] = q.t0; continue; }
      const D = q.t1 - q.t0, b = q.v0Cms / 1000, A = (q.s1Cm - q.s0Cm - b * D) / (D * D), d = s - q.s0Cm; const disc = b * b + 4 * A * d;
      T[k] = q.t0 + Math.round(Math.min(D, Math.max(0, 2 * d / (b + Math.sqrt(disc > 0 ? disc : 0)))));
    }
    L = { dur: tr.t1, t: T, tr }; it.legs.set(key, L); return L;
  }
  /** cost counters (no influence on any decision): route building without the trajectories and preparations inside it */
  tick() { return [this.now(), this.stats.msTraj, this.stats.msItin]; }
  tock(p) { this.stats.msRoute += this.now() - p[0] - (this.stats.msTraj - p[1]) - (this.stats.msItin - p[2]); }
  now() { return typeof performance !== 'undefined' ? performance.now() : 0; }

  // ------------------------------------------------------------------------------------------ search
  /**
   * First conflict (in path order) of the leg i -> j started at T, or the settled start time.
   * T: the variable: a departure's off-block / an arrival's touchdown for i = -1, else the leaving time at station i.
   * held: the time from which the resources under the aircraft at station i are held. mode 0: return {k, T2} at the first
   * conflict (T2 = the start that clears it), null when free. mode 1: settle: move T later until free; FAR when it cannot.
   */
  probe(it, i, j, leg, T, held, mode) {
    const R = it.R, n = it.n, X = it.box, nb = X.length, resv = this.resv, ops = this.ops, P = this.P; const Si = i < 0 ? -1 : it.S[i], Sj = it.S[j], end = j === it.last; const T00 = T;
    for (let guard = 0; guard < 300; guard++) {
      const from = T;
      if (i < 0) {
        if (it.dep) {
          let t2 = T;
          for (const k of it.pushIdx) { const e = resv.conflictEnd(k, t2, t2 + it.base + P.clearMs); if (e) t2 = Math.max(t2, e); }
          for (const k of it.adjIdx) { const e = resv.conflictEnd(k, t2, t2 + it.pushEndRel); if (e) t2 = Math.max(t2, e); }
          T = t2;
        } else { it.cand.vacRel = it.base + leg.t[it.eVac]; it.cand.leg = leg; T = ops.nextArr(it.cand, T); if (T >= FAR) return mode ? FAR : { s: -FAR, T2: FAR }; }
        if (T !== from && mode === 0) return { s: -FAR, T2: T };
        if (T - T00 > P.dropMs) return mode ? FAR : { s: -FAR, T2: FAR };
      }
      const L0 = i < 0 ? T + it.base : T; let moved = false, bi = 0;
      for (let k = 0; k <= n; k++) {
        const r = k < n ? R[k] : null, stop = !r || (r.s0 >= Sj && !(end && r.s0 === Sj)), lim = stop ? Sj : r.s0;
        // the outlines of other aircraft, in path order with the reservations
        let sh2 = 0; for (; bi < nb && X[bi].s0 <= lim; bi++) { sh2 = this.boxShift(it, i, j, leg, T, held, X[bi]); if (sh2) break; }
        if (sh2) {
          if (sh2 >= FAR) return mode ? FAR : { s: X[bi].s0, T2: FAR };
          let T2 = T + sh2; const w = X[bi].o; for (let g = 0, ch = true; ch && g < 60; g++) { ch = false; for (const x of X) if (x.o === w) { const e = this.boxShift(it, i, j, leg, T2, held, x); if (e >= FAR) return mode ? FAR : { s: X[bi].s0, T2: FAR }; if (e) { T2 += e; ch = true; } } }
          if (mode === 0) return { s: X[bi].s0, T2 }; T = T2; moved = true; if (T - T00 > P.dropMs) return FAR; break;
        }
        if (stop) break; if (i >= 0 && r.s1 <= Si) continue;
        const isHeld = i >= 0 && r.s0 < Si; const org = i < 0 && it.dep && r.s0 === 0;
        const a = isHeld ? held : org ? T : L0 + leg.t[it.e0[k]]; let e = 0;
        const base = i < 0 ? T + it.base : T;
        if (r.sp && r.sp.kind !== 'stand') {
          if (r.sp.kind === 'dep') { if (!end) continue; const roll = base + leg.dur; const c = it.cand; c.stripRel = leg.t[it.eHold] - leg.dur; const q = ops.nextDep(c, roll); e = q >= FAR ? FAR : q > roll ? a + (q - roll) : 0; }
          else { const b = base + leg.t[it.e1[k]]; const s = r.sp.kind === 'cross' ? ops.crossShift(r.sp.rw, r.sp.along, a, b) : ops.ebShift(r.sp.end, a, b); e = s >= FAR ? FAR : s > 0 ? a + s : 0; }
        } else {
          const b = r.s1 <= Sj ? base + leg.t[it.e1[k]] + P.clearMs : end ? (r.sp ? FAR : base + leg.dur + (it.dep ? this.rollMs(it, r.s1 - it.len) : 0) + P.clearMs) : base + leg.dur + P.stayMs;
          e = resv.conflictEnd(r.c, r.sp ? a - P.standGapMs : a, b); if (e && r.sp) e = e >= FAR ? FAR : e + P.standGapMs;
        }
        if (!e) continue;
        if (isHeld || e >= FAR) return mode ? FAR : { s: r.s0, T2: FAR };
        const sh = e - a; if (mode === 0) return { s: r.s0, T2: T + sh };
        T += sh; moved = true; if (T - T00 > P.dropMs) return FAR; if (i < 0) break; // (origin: re-check the push / the runway first)
        // the later items of this pass use the new T
        if (!isHeld) { /* fallthrough: L0 is stale, restart the pass */ break; }
      }
      if (!moved && T === from) return mode ? T : null;
    }
    return mode ? FAR : { s: -FAR, T2: FAR };
  }
  /** how much later than T (ms) the run i -> j must start to keep out of a box {s0, s1, a, b} (see probe); 0 when it does, FAR when it cannot. x.mv: a box only for a moving aircraft (resv.js trailBoxes): it may stand there */
  boxShift(it, i, j, leg, T, held, x) {
    const Sj = it.S[j], Si = i < 0 ? 0 : it.S[i]; if (x.s0 >= Sj || (i >= 0 && x.s1 <= Si)) return 0; const base = i < 0 ? T + it.base : T; if (x.b <= (i < 0 || x.mv ? T : held)) return 0;
    const end = j === it.last; if (x.a >= base + leg.dur + (x.mv ? 0 : this.P.stayMs) && !(end && !it.dep && !x.mv)) return 0; const inHeld = i >= 0 && x.s0 < Si;
    const at = (q) => (i < 0 && it.dep && q <= 0 ? T + (q <= -it.lp ? 0 : q === 0 ? it.pushEndRel : TJ.timeAtS(it.push, it.lp + q)) : base + TJ.timeAtS(leg.tr, q));
    if (x.mv) { const a = inHeld ? T : x.s0 <= 0 ? base : at(x.s0); if (a >= x.b) return 0; const b = x.s1 <= Sj ? at(x.s1) : base + leg.dur; return b <= x.a ? 0 : x.b - a; }
    const a = inHeld ? held : i < 0 && it.dep && x.s0 === 0 ? base : at(x.s0); if (a >= x.b) return 0;
    const b = x.s1 <= Sj ? at(x.s1) : end ? (it.dep ? base + leg.dur : FAR) : base + leg.dur + this.P.stayMs; if (b <= x.a) return 0;
    return inHeld || x.b >= FAR ? FAR : x.b - a;
  }
  rollMs(it, d) { return d > 0 ? Math.round(1000 * Math.sqrt(2 * d / it.a)) : 0; }

  /** cheapest feasible run from the origin at or after tMin: {T (off-block / touchdown), runs: [{i, j, at, leg}], goal, cost} or null */
  *solve(it, tMin) {
    this.stats.solves++; const C = this.P.cost, P = this.P; const n = it.last; const free = this.leg(it, -1, it.mand >= 0 ? it.mand : n);
    // remaining free time from each station (the non-stop run), an estimate for the search order
    const tail2 = it.mand >= 0 ? P.leadinMs + this.leg(it, it.mand, n).dur : 0; const segT = this.freeAt(it, free, tail2);
    const open = [], closed = new Set(); let best = null, exp = 0;
    const estAt = (G, j) => { const E = it.E, s = it.S[j]; let a = 0; for (let e = 0; e < E.length && E[e] <= s; e++) if (G.t[e] >= 0) a = G.t[e]; return a; };
    const put = (x) => { x.f = x.t + 1000 * x.cost + (x.i === n ? 0 : segT[x.i]); open.push(x); };
    const edges = (st) => {
      const i = st ? st.i : -1; const g = it.mand > i ? it.mand : n; const G = this.leg(it, i, g);
      const ready = st ? st.t + (i === it.mand ? P.leadinMs : 0) : tMin; let T = ready; const held = st ? st.t : 0;
      const w = !st ? (it.dep ? C.gate : C.air) : it.type[i] === 'queue' ? C.queue : it.type[i] === 'rwyhold' ? C.cross : HOLD[it.type[i]] ? C.hold : C.wait;
      // L null: an estimate from the non-stop run (its leg is built only when the label is taken up)
      const label = (j, T2, L) => { if (!st && T2 > it.latest) return; const wait = (T2 - ready) / 1000; const t = (i < 0 ? T2 + it.base : T2) + (L ? L.dur : estAt(G, j));
        put({ i: j, t, at: T2, leg: L, from: st, held, pi: i, cost: (st ? st.cost : 0) + wait * w + (j === n || j === it.mand ? 0 : HOLD[it.type[j]] ? C.stopHold : C.stop), wait: (st ? st.wait : 0) + (st ? T2 - ready : 0), w }); };
      // a short wait at the origin that clears the whole run is taken as it is (most movements; saves the legs of the stops)
      if (!st) { const T2 = this.probe(it, i, g, G, T, held, 1); if (T2 - T <= P.quickMs) { label(g, T2, G); return; } }
      for (let jump = 0; jump < P.jumps; jump++) {
        const c = this.probe(it, i, g, G, T, held, 0);
        if (!c) { label(g, T, G); return; }
        if (c.s > -FAR) {   // stop before the conflict: the last stations ahead of it
          const sk = c.s; let j = g - 1; while (j > i && it.S[j] > sk) j--;
          for (let tries = 0, done = 0; j > i && j >= 0 && tries < 4 && done < 2; tries++, j--) {
            if (it.S[j] <= (i < 0 ? 0 : it.S[i])) break;
            label(j, T, null); done++;
          }
        }
        if (c.T2 >= FAR || (!st && c.T2 > it.latest)) return; T = c.T2;
      }
      const T2 = this.probe(it, i, g, G, T, held, 1); if (T2 < FAR) label(g, T2, G);
    };
    edges(null);
    while (open.length && exp < 160) {
      let b = 0; for (let k = 1; k < open.length; k++) if (open[k].f < open[b].f || (open[k].f === open[b].f && open[k].i > open[b].i)) b = k;
      const x = open.splice(b, 1)[0]; if (x.i === n) { best = x; break; } yield;
      if (!x.leg) {   // the exact leg and start; back into the queue when it became worse
        const L = this.leg(it, x.pi, x.i); const T2 = this.probe(it, x.pi, x.i, L, x.at, x.held, 1); if (T2 >= FAR) continue;
        const d = T2 - x.at; x.cost += d / 1000 * x.w; if (x.from) x.wait += d; x.at = T2; x.leg = L; x.t = (x.pi < 0 ? T2 + it.base : T2) + L.dur; put(x); continue;
      }
      // one label per station and free interval of what it holds there
      let U = FAR; const Sj = it.S[x.i]; for (const r of it.R) { if (r.s0 >= Sj) break; if (r.s1 > Sj && r.c >= 0) { const u = this.resv.nextStart(r.c, x.t); if (u < U) U = u; } }
      for (const q of it.box) { if (q.s0 >= Sj) break; if (!q.mv && q.s1 > Sj && q.a >= x.t && q.a < U) U = q.a; }
      const ck = x.i + '|' + U; if (closed.has(ck)) continue; closed.add(ck);
      exp++; edges(x);
    }
    this.stats.expansions += exp;
    if (!best) return null;
    const runs = []; for (let x = best; x; x = x.from) runs.push({ i: x.from ? x.from.i : -1, j: x.i, from: x.from ? x.from.t : 0, at: x.at, leg: x.leg, t: x.t }); runs.reverse();
    return { T: runs[0].at, runs, goal: best.t, cost: best.cost, wait: best.wait };
  }
  freeAt(it, G, extra) {
    if (it.freeT) return it.freeT; const F = new Array(it.S.length); const E = it.E;
    for (let k = 0; k < it.S.length; k++) { const s = it.S[k]; let a = 0; for (let e = 0; e < E.length; e++) { if (E[e] > s) break; if (G.t[e] >= 0) a = G.t[e]; } F[k] = k > it.mand && it.mand >= 0 ? 0 : k === it.mand ? extra : Math.max(0, G.dur - a) + extra; }
    return (it.freeT = F);
  }

  // ------------------------------------------------------------------------------------------ writing a solution
  /** absolute time at which the aircraft reaches station s (cm) of a solution; the leaving time when it stops exactly there */
  write(it, sol, o) {
    const P = this.P, resv = this.resv; const end = sol.goal; const last = sol.runs[sol.runs.length - 1];
    const timeOf = (e, s, leaving) => { for (const r of sol.runs) { const a = r.i < 0 ? 0 : it.S[r.i], b = it.S[r.j]; const T = r.i < 0 ? r.at + it.base : r.at; if (s >= a && (s < b || (s === b && (leaving || r === last)))) return T + r.leg.t[e]; } return null; };
    for (let k = 0; k < it.n; k++) {
      const r = it.R[k]; const a = it.dep && r.s0 === 0 ? sol.T : timeOf(it.e0[k], r.s0, false);
      if (r.sp && r.sp.kind === 'cross') { this.ops.addCross({ o, rw: r.sp.rw, along: r.sp.along, ref: r.sp.ref, a, b: timeOf(it.e1[k], r.s1, true) }); continue; }
      if (r.sp && r.sp.kind === 'eb') { this.ops.addEb({ o, end: r.sp.end, a, b: timeOf(it.e1[k], r.s1, true) }); continue; }
      if (r.sp && r.sp.kind === 'dep') continue; if (r.sp && r.sp.kind === 'stand') continue;
      const b = r.s1 <= it.len ? timeOf(it.e1[k], r.s1, true) + P.clearMs : end + (it.dep ? this.rollMs(it, r.s1 - it.len) : 0) + P.clearMs;
      resv.add(r.w, a, b, o);
    }
    if (it.dep) {
      for (const k of it.pushIdx) resv.add(k, sol.T, sol.T + it.base + P.clearMs, o);
      for (const k of it.adjIdx) resv.add(k, sol.T, sol.T + it.pushEndRel, o);
    }
  }
  mix(...v) { let h = this.hash; for (const x of v) h = fnv1a32(String(x) + ';', h); this.hash = h; }

  // ------------------------------------------------------------------------------------------ departures
  *commitDep(m, opt = {}) {
    const P = this.P, plan = this.plan; const v = this.afVisits.get(m.af).find(x => x.dep === m.id); const perf = this.perfOf(m); const o = this.ix.get(m.id);
    if (v.on == null) { const a = this.recs.get(v.arr); if (a && a.gone === 'diverted') this.divert(m, 'its aircraft was diverted'); else this.drop(m, 'its arrival was not drawn'); return; }
    const minTurn = v.parked0 ? 0 : perf.wake === 'H' || perf.wake === 'J' ? P.minTurnWideMs : P.minTurnNarrowMs;
    const want = Math.max(m.tBlock, v.on + minTurn, opt.notBefore || 0, plan.t0); const dir = opt.dir || this.o.timeline.dirAt(this.tNow);
    const T6 = plan.t0 + P.dayStartMs, nb = m.tSched >= T6 ? T6 : 0; let variant = null, sol = null, it = null, end = null, rv = null;
    for (let tries = 0; tries < 3; tries++) {
      const est = sol ? sol.T : want; const vr = this.o.notamIx.variantAt(est, sol ? sol.goal : est + 10 * MIN);
      const ends = this.o.timeline.ends(dir, est + 10 * MIN).dep; const e = ends[0]; if (sol && vr === variant && e === end) break;
      if (!e) { sol = null; break; }
      variant = vr; end = e; sol = null;
      const inter = !perf.wide && draw(plan.seed, m.slot, PUR.ENTRY) % 1000 < P.intersectionP ? (e === '18R' ? 'H2' : e === '36L' ? 'H6' : null) : null;
      const p0 = this.tick(); let route = this.router(variant).departure(v.stand, e, { entry: inter || 'full', spanCm: perf.spanCm });
      if (!route && inter) route = this.router(variant).departure(v.stand, e, { entry: 'full', spanCm: perf.spanCm });
      this.tock(p0); yield;
      if (!route) break;
      const p1 = this.tick(); const mk = (r, v2) => { const x = this.itin(r, perf, ['D', v.stand, e, r.entry, perf.icao, v2].join('|'), {}); this.candDep(x, perf, e, nb); this.leg(x, -1, x.last); return x; };
      it = mk(route, vr); this.tock(p1); yield;
      const c = yield* this.choose({ id: m.id, it, variant: vr, t: want, make: (R) => R.departure(v.stand, e, { entry: route.entry, spanCm: perf.spanCm }), steps: (R) => [() => R.optionA(v.stand), () => R._search.depSeq(v.stand, e, route.entry)], itin: mk, best: (x) => this.bestRoll(x, want), place: (x) => this.placeDep(x, want), latest: opt.leaveBy == null ? FAR : opt.leaveBy - it.pushEndRel - P.standGapMs, pull: !opt.dir && (this.pulled.get(m.id) || 0) < 3 });
      if (c.pull) { this.pullFirst(c.pull, m.id); return; } ({ it, sol } = c); rv = c.variant;
    }
    if (sol && opt.leaveBy != null && sol.T + it.pushEndRel + P.standGapMs > opt.leaveBy) return false;   // (a re-plan: the next aircraft for this stand is already on its way)
    if (!sol) { if (opt.replan) return false; this.drop(m, 'no way to the runway within 2 h'); return; }
    const w0 = this.now(); this.write(it, sol, o); this.stats.msSearch += this.now() - w0; this.keepTrack(it, sol, o); const off = sol.T, pushEnd = off + it.pushEndRel, roll = sol.goal;
    v.off = off; this.release(v, pushEnd);
    const lastRun = sol.runs[sol.runs.length - 1]; const strip = lastRun.t - lastRun.leg.dur + lastRun.leg.t[it.eHold];
    this.ops.addDep({ o, rw: it.rw, end, strip, roll, lof: roll + it.lofRel, far: roll + it.farRel, fade: roll + it.fadeRel, wake: perf.wake, s0: it.s0, lofS: it.lofS, a: it.a, vlof: it.vlof, tail: it.tail });
    const rec = { id: m.id, role: 'dep', m, v, stand: v.stand, end, entry: it.route.entry, asked: it.route.entryAsked || it.route.entry, variant: rv, dir, want, off, pushEnd, taxi0: off + it.base, stops: this.stopsOf(it, sol), roll, strip, lof: roll + it.lofRel, t0: off, t1: roll + it.fadeRel, free: this.leg(it, -1, it.last).dur, cross: it.route.crossings.length, tc: this.tNow };
    rec.undock = opt.undockAt != null ? opt.undockAt : off - this.undockLead(m, v.stand);
    if (/x\d/.test(rec.variant)) this.fixedOf.set(m.id, it.route); else this.fixedOf.delete(m.id);
    this.recs.set(m.id, rec); this.mix(m.id, v.stand, end, rec.entry, variant, off, roll, rec.t1, ...rec.stops.flatMap(s => [s.sCm, s.a, s.b])); this.nCommits++;
    return true;
  }
  candDep(it, perf, end, nb = 0) { it.cand = { rw: it.rw, end, nb, lofRel: it.lofRel, farRel: it.farRel, fadeRel: it.fadeRel, wake: perf.wake, s0: it.s0, lofS: it.lofS, a: it.a, vlof: it.vlof, tail: it.tail, stripRel: 0 }; }
  /**
   * Place a departure; one that would wait too long on the taxiways waits at the stand instead: until `target` is left, or as long as it must when that costs the take-off slot (the way may be
   * free for a short time only). One that may not roll before 06:00 (cand.nb) leaves so that it is at the runway then.
   */
  *placeDep(it, want) {
    const P = this.P; const t6 = it.cand.nb - it.base - this.leg(it, -1, it.last).dur, early = t6 > want, cap = early ? P.dayHoldMs : P.taxiCapMs, target = early ? P.dayHoldTargetMs : P.taxiCapTargetMs;
    const s0 = yield* this.place(it, early ? t6 : want); if (!s0 || s0.wait <= cap) return s0; this.stats.capped++; const near = s0.goal + P.taxiCapLossMs; let best = null, least = s0;
    const look = (s) => { if (!s) return false; if (s.wait < least.wait) least = s; if (s.wait <= cap && (!best || s.goal < best.goal)) best = s; return !!best && best.goal <= near; };
    let s = yield* this.place(it, s0.T + s0.wait - target); if (look(s)) return best;
    for (let d = s0.wait - cap; d < s0.wait - target; d += P.taxiCapStepMs) if (look(yield* this.place(it, s0.T + d))) return best;
    for (let n = 0; n < P.taxiCapTries && !best && s; n++) look(s = yield* this.place(it, s.T + Math.max(s.wait - target, P.taxiCapStepMs)));
    if (!best) this.stats.overCap++; return best || least;
  }
  /** the roll start (on-block time) the runway alone would allow: what a free way on the ground could reach */
  bestRoll(it, want) { const L = this.leg(it, -1, it.last); it.cand.stripRel = L.t[it.eHold] - L.dur; return this.ops.nextDep(it.cand, want + it.base + L.dur); }
  bestOn(it, t) { const L = this.leg(it, -1, it.mand); it.cand.vacRel = it.base + L.t[it.eVac]; it.cand.leg = L; return this.ops.nextArr(it.cand, t) + it.base + L.dur + this.P.leadinMs + this.leg(it, it.mand, it.last).dur; }
  keepTrack(it, sol, o) { const tr = sol.track || this.trackOf(it, sol, o); tr.o = o; this.tracks.set(o, tr.close()); const g = sol.gap / 100 + (sol.trail ? ' + ' + sol.trail / 100 : ''); this.stats.gap[g] = (this.stats.gap[g] || 0) + 1; if (!sol.gap) { this.stats.outlineKept++; this.log.push({ t: this.tNow, id: this.plan.movements[o].id, kind: 'outlineKept' }); } }
  /** the taxiways of altRefs a route follows, the longest stretch first, at most altTry of them */
  altsOf(route) {
    const L = this.o.router.graph.L, len = this.o.router.graph.lenCm, m = new Map(); for (const [id] of route.links) { const r = L[id].ref; if (r && this.P.altRefs.includes(r)) m.set(r, (m.get(r) || 0) + len[id]); }
    return [...m.entries()].sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1)).slice(0, this.P.altTry).map(x => x[0]);
  }
  undockLead(m, stand) { const r = this.gateRow(m, stand); return Math.max(150 * S, r ? Math.ceil(r[1] * 1000) + 15 * S : 0); }
  gateRow(m, stand) { const G = this.o.gateTimes && this.o.gateTimes.stands; return (G && G[stand] && G[stand][m.typeKey]) || null; }
  router(variant) { return this.o.routerFor(variant); }
  /** the stops of a solution: [{sCm, a (stopped), b (leaves), kind}] */
  stopsOf(it, sol) { const out = []; for (let k = 1; k < sol.runs.length; k++) { const r = sol.runs[k]; out.push({ sCm: it.S[r.i], a: sol.runs[k - 1].t, b: r.at, kind: it.type[r.i] }); } return out; }
  /** solve; when nothing fits, start later (1 min steps, then 5) up to 2 h */
  *place0(it, tMin) {
    let sol = null;
    for (let d = 0, st = MIN; d <= this.P.dropMs && tMin + d <= it.latest; d += st) {
      if (d) yield; const G = this.solve(it, tMin + d); for (;;) { const p0 = this.now(), j0 = this.stats.msTraj, r = G.next(); this.stats.msSearch += this.now() - p0 - (this.stats.msTraj - j0); if (r.done) { sol = r.value; break; } yield; } if (sol || this.blocked(it, tMin + d)) break; this.stats.retries++; if (d >= 15 * MIN) st = 5 * MIN; }
    return sol;
  }
  /** a place in time that keeps clear of the outlines of every decided movement: search, look for clashes, forbid them, search again. OUTLINE.levels: what is asked for, then what is
   *  asked for when no way keeps it */
  *place(it, tMin) {
    const P = this.P, box0 = it.box.filter(x => !x.g), L = OUTLINE.levels; let sol = null, end = 0; if (!it.dep) for (const x of this.tracks.values()) if (x.t1 > end) end = x.t1;
    const parked = it.dep ? null : (x, s) => this.standGap(x, s);   // (an arrival at its stand is a parked aircraft, also for a push decided before it)
    for (let g = 1; g <= L.length; g++) {
      const { gapCm: gap, trailCm: trail } = L[g - 1]; it.box = box0.slice().sort(byS0);
      for (let n = 0; n < P.outlineTries; n++) {
        sol = yield* this.place0(it, tMin); if (!sol) break; yield; let p0 = this.now(), k = 0, hit = 0; const tr = this.trackOf(it, sol, -1, end);
        for (const x of this.tracks.values()) {
          const t = firstClash(tr, x, gap, trail, parked); if (++k % 32 === 0) { this.stats.msOutline += this.now() - p0; yield; p0 = this.now(); } if (t == null) continue;
          hit++; this.stats.clashes++; if (clashKind() === 'trail') this.stats.trail++; for (const b of clashKind() === 'trail' ? trailBoxes(tr, x, t, trail) : clashBoxes(tr, x, t, clashLimit())) { b.o = x.o; b.g = g; it.box.push(b); this.stats.boxes++; }
        }
        this.stats.msOutline += this.now() - p0; if (!hit) { sol.gap = gap; sol.trail = trail; sol.track = tr; return sol; } it.box.sort(byS0);
      }
    }
    if (sol) { sol.gap = 0; } return sol;
  }

  // ------------------------------------------------------------------------------------------ arrivals
  *commitArr(m, opt = {}) {
    const P = this.P, plan = this.plan; const v = this.afVisits.get(m.af).find(x => x.arr === m.id); const perf = this.perfOf(m); const o = this.ix.get(m.id);
    const dir = opt.dir || this.o.timeline.dirAt(this.tNow); const want = opt.latest ?? Math.max(m.tRwy, this.tNow + P.minFinalMs, opt.notBefore || 0);   // (latest: a landing time that is already fixed)
    if (!opt.dir && this.o.timeline.lowVisAt(this.tNow)) {   // below the CAT I minimum: hold one report cycle at a time, then divert
      if (this.holdLowVis(m)) this.postpone(m.id, P.lowVisStepMs); return;
    }
    const moved = opt.latest != null && !opt.mayMove ? null : this.reallocate(m, v, want); if (moved) { yield; }   // (an aircraft on its final keeps the stand it was given)
    const u = drawInt(plan.seed, m.slot, PUR.EXIT, 1000) / 1000; const off = (drawInt(plan.seed, m.slot, PUR.TDOFF, 2 * P.tdOffsetN + 1) - P.tdOffsetN) * P.tdOffsetStepCm;
    let ends = this.o.timeline.ends(dir, want).arr; let t = want;
    if (!ends.length) { t = this.nextLanding(want); if (t == null || t - want > 30 * MIN) { this.divert(m, 'no landing runway (closure / night rule)'); return; } ends = this.o.timeline.ends(dir, t).arr; }
    const end = ends[0]; const variant = this.o.notamIx.variantAt(t, t + 1);
    {   // the routes to the two exits that chooseExit looks at, one at a time
      const R = this.router(variant), rw = runwayOf[end], side = R.standSide(v.stand, rw), need = TJ.touchdownSCm(end, perf, { tdOffsetCm: off }) + perf.wheelbaseCm + Math.round((perf.vappCms * perf.vappCms - PERF.vExitCms * PERF.vExitCms) / (2 * perf.aDecCms2));
      for (const x of R.exits(end, true)) if (x.side === side && x.rank <= 2 && x.startCm >= need) { const p = this.tick(); R.arrival(x.id, v.stand, { spanCm: perf.spanCm }); this.tock(p); yield; }
    }
    const p0 = this.tick(); let ch = TJ.chooseExit(this.router(variant), end, v.stand, perf, u, { tdOffsetCm: off }); if ((!ch || !ch.route) && variant !== 'base') ch = TJ.chooseExit(this.router('base'), end, v.stand, perf, u, { tdOffsetCm: off });
    this.tock(p0); yield;
    if (!ch || !ch.route) { this.drop(m, 'no arrival route'); return; }
    const vr = ch.route.variant === 'base' || variant === 'base' ? 'base' : variant; const mk = (r, v2) => { const x = this.itinArr(r, perf, off, end, v2); this.leg(x, -1, x.mand); return x; }; const p1 = this.tick(); let it = mk(ch.route, vr); this.tock(p1); yield;
    const c = yield* this.choose({ id: m.id, it, variant: vr, t, make: (R) => R.arrival(ch.route.exitId, v.stand, { spanCm: perf.spanCm }), steps: (R) => [() => R._search.arrSeqs(ch.route.exitId, R.clsOf(perf.spanCm))], itin: mk, best: (x) => this.bestOn(x, t), place: (x) => this.place(x, t), latest: opt.latest ?? FAR, pull: !opt.dir && (this.pulled.get(m.id) || 0) < 3 });
    if (c.pull) { this.pullFirst(c.pull, m.id); return; } it = c.it; const sol = c.sol;
    const route = it.route;

    if (!sol) { if (opt.replan) return false; this.drop(m, 'no landing slot with a way to the stand within 2 h'); return; }
    // a slot after the start of a closure: the aircraft goes to Pudong (design s.2.2 step 8, not drawn)
    if (sol.T - want > 60 * MIN) { this.divert(m, 'the next landing slot is more than 60 min away'); return; }
    const w0 = this.now(); this.write(it, sol, o); this.stats.msSearch += this.now() - w0; this.keepTrack(it, sol, o); const td = sol.T, on = sol.goal; const r0 = sol.runs[0]; const vac = td + it.base + r0.leg.t[it.eVac];
    v.on = on; { const r = sol.runs.find(x => x.i === it.mand); this.occupy(v, r ? r.at : on); }
    this.ops.addArr({ o, rw: it.cand.rw, end, thr: td + it.cand.thrRel, td, vac, start: td + it.cand.startRel, v: it.cand.v, wake: it.cand.wake, exitCm: it.cand.exitCm, tail: it.tail, passRel: passOf(it.passOn, it.exitS, lateOf(it.marks, r0.leg.t, it.base, vac - td), vac - td), vacRel: vac - td, thrRel: it.cand.thrRel, finalCm: it.cand.finalCm });
    const rec = { id: m.id, role: 'arr', m, v, stand: v.stand, end, exitId: route.exitId, variant: c.variant, dir, want, td, tdOffsetCm: off, taxi0: td + it.base, vExit: it.vExit, stops: this.stopsOf(it, sol), vac, rot: vac - td, on, t0: td + it.cand.startRel, t1: on, free: this.leg(it, -1, it.mand).dur + P.leadinMs + this.leg(it, it.mand, it.last).dur, why: ch.why, realloc: moved, tc: this.tNow, u: Math.round(u * 1000) };
    if (/x\d/.test(rec.variant)) this.fixedOf.set(m.id, it.route); else this.fixedOf.delete(m.id);
    this.recs.set(m.id, rec); this.mix(m.id, v.stand, end, rec.exitId, variant, td, on, ...rec.stops.flatMap(s => [s.sCm, s.a, s.b])); this.nCommits++;
    return true;
  }
  /** the itinerary of an arrival with its approach and landing roll (relative to touchdown) */
  itinArr(route, perf, off, end, variant) {
    const it = this.itin(route, perf, ['A', route.stand, route.exitId, perf.icao, off, variant].join('|'), { variant }, (tail) => this.exitMarks(route, end, tail));
    if (!it.app) {
      const app = TJ.approachTraj(end, perf, 0, { tdOffsetCm: off }), l0 = TJ.landingTraj(end, perf, 0, { route, tdSCm: app.marks.tdSCm }), land = { segs: l0.segs }; it.app = app; it.base = l0.t1; it.vExit = l0.marks.vExitCms;
      it.exitS = route.exit.startRwySCm; it.passOn = passOnOf(app, land, app.marks.tdNoseSCm);
      it.cand = { rw: runwayOf[end], end, thrRel: it.app.marks.thresholdMs, vacRel: 0, startRel: it.app.t0, v: perf.vappCms, wake: perf.wake, finalCm: TJ.TRAJ.approachCm, exitCm: route.exit.rwySCm, tail: it.tail,
        leg: null, passRel: (s) => { if (s <= it.exitS) return it.passOn(s); const e = it.marks.get(s), t = e === undefined ? -1 : it.cand.leg.t[e]; return t < 0 ? it.cand.vacRel : it.base + t; } };   // (beyond the start of the taxi-in: on the run that is looked at)
    }
    return it;
  }
  /** the runway nodes that a landing passes while it is already turning off: [{s: the nose station that RunwayOps.passArr asks for (tail passPadCm past the node), q: where
   *  its nose gear is on the taxi route when its tail is that far along the runway, or has left the strip}] (the tail runs on the path: it cuts the corner by less than 2 m) */
  exitMarks(route, end, tail) {
    const G = this.o.router.graph, x0 = route.exit.startRwySCm, sV = route.vacate.sCm, out = [], c = {}; let L = (this._rn || (this._rn = new Map())).get(end);
    if (!L) this._rn.set(end, L = [...new Set(G.N.filter(n => n.kind === 'rwy' && n.runway === runwayOf[end]).map(n => Math.round(G.alongEnd(end, n.x * 100, n.z * 100))))]);
    for (const along of L) {
      const a = along + RWY.passPadCm, s = a + tail; if (s <= x0 || along > route.exit.rwySCm) continue; let p = a - x0;
      if (p > 0) for (p = 0; p < sV; p += 100) { pointAtDet(route.path, p, c); if (G.alongEnd(end, c.x, c.z) >= a) break; }
      out.push({ s, q: Math.min(p, sV) + tail });
    }
    return out;
  }
  /** next instant with a landing runway after t (15 min steps are enough: closures start on the hour), or null */
  nextLanding(t) { for (let k = 1; k <= 96; k++) { const q = t + k * 5 * MIN; const e = this.o.timeline.ends(this.o.timeline.dirAt(this.tNow), q).arr; if (e.length) return q - (q % (5 * MIN)); } return null; }
  divert(m, why) { this.stats.diverted++; this.stats.divertedIds.push(m.id); this.gone(m, why, 'diverted'); }
  drop(m, why) { this.stats.dropped++; this.stats.droppedIds.push(m.id); this.gone(m, why, 'dropped'); }
  gone(m, why, kind) { this.log.push({ t: this.tNow, id: m.id, kind, why }); this.mix(m.id, kind); this.nCommits++; this.recs.set(m.id, { id: m.id, role: m.role, m, gone: kind, why, t0: FAR, t1: FAR }); }

  /** the planned stand is not free in time: another one by the plan's order (own side contact, own remote, other remote, other contact) */
  reallocate(m, v, td) {
    const P = this.P; const st = this.stand.get(v.stand); const onEst = td + Math.max(0, m.tBlock - m.tRwy); let freeAt = 0;
    for (const k of st.stIdx) { const e = this.resv.conflictEnd(k, onEst, FAR); if (e > freeAt) freeAt = e; }
    if (freeAt <= onEst + P.reallocMs) return null;
    const perf = this.perfOf(m), T = this.o.standTable, a = onEst, b = Math.max(v.to, onEst + P.minTurnNarrowMs); const GT = this.o.gateTimes && this.o.gateTimes.stands; const own = v.stand && T.byName.get(v.stand).side;
    const spanM = m.spanM ?? perf.spanCm / 100, lenM = perf.lenCm / 100; let pick = null, rank = 9;
    for (const s of T.list) {
      if (s.name === v.stand || spanM > s.maxSpan || lenM > s.maxLen || (m.biz ? s.side !== 'BIZ' : s.side === 'BIZ')) continue;
      if (GT && s.contact && s.bridges && !(GT[s.name] && GT[s.name][m.typeKey])) continue;
      const rk = s.side === own ? (s.contact ? 0 : 1) : s.contact ? 3 : 2; if (rk >= rank) continue;
      if (this.o.notamIx.standClosed(s.name, a - P.bufferMs, b + P.bufferMs)) continue;
      if (this.stand.get(s.name).stIdx.some(k => this.resv.conflictEnd(k, a - P.bufferMs, FAR))) continue;
      if (this.sharing(s.name).some(x => x !== v && !x.gone && (x.off == null) && x.from < b + P.bufferMs && x.to > a - P.bufferMs)) continue;
      pick = s; rank = rk;
    }
    if (!pick) return null;
    const L = this.visits.get(v.stand); L.splice(L.indexOf(v), 1); const old = v.stand; v.stand = pick.name; this.visits.get(pick.name).push(v); this.visits.get(pick.name).sort((x, y) => x.from - y.from);
    this.stats.realloc++; this.log.push({ t: this.tNow, id: m.id, kind: 'realloc', from: old, to: pick.name });
    // the new stand's later visits now depend on this airframe's departure
    this.relaxOrder(this.queue.slice(this.qi + 1).filter(q => !q.sw).map(q => q.id), this.tNow); for (let i = this.qi + 1; i < this.queue.length; i++) if (!this.queue[i].sw) this.queue[i].t = this.tc.get(this.queue[i].id); this.sortQueue(this.qi + 1);
    return old;
  }

  // ------------------------------------------------------------------------------------------ direction switch
  *commitSwitch(q) {
    const P = this.P, ts = q.sw.t, dir = q.sw.to; const redo = []; this.was = new Map();
    this.log.push({ t: ts, id: q.id, kind: 'switch', to: dir }); this.mix(q.id, dir); this.nCommits++;
    for (const r of this.recs.values()) {
      if (r.gone || r.dir === dir) continue;
      if (r.role === 'dep' && r.roll > ts + P.switchKeepMs && r.off > ts) redo.push(r);
      else if (r.role === 'arr' && r.td > ts + P.switchKeepMs && r.t0 > ts) redo.push(r);
    }
    redo.sort((a, b) => (a.tc - b.tc) || (a.id < b.id ? -1 : 1));
    // the arrivals that keep the old end and are promised the stand of departure r, and the time at which the first of them needs it
    const waiting = (r) => this.sharing(r.stand).map(u => (u !== r.v && u.arr ? this.recs.get(u.arr) : null)).filter(q => q && !q.gone && q.on > r.off);
    const next = (r) => { let t = FAR; for (const q of waiting(r)) { const e = q.stops.find(x => x.kind === 'leadin'); t = Math.min(t, e ? e.b : q.on); } return t; };
    for (const r of this.recs.values()) if (!r.gone && r.dir !== dir && r.role === 'dep' && r.off <= ts && r.roll > ts + P.switchKeepMs) this.stats.keptMoving++;
    this.stats.replanned += redo.length;
    // Decided again in the order of the first commit, so every dependency still holds. A departure whose stand is promised to an arrival that the new
    // end cannot have free in time keeps its old plan as it was (K); the others are then decided again around it, so that it takes off before them
    const K = new Set(), plan0 = new Map(), arr0 = new Map(); for (const r of redo) { plan0.set(r.id, this.snapshot(r)); yield; } const out = (id) => { if (this.recs.has(id)) this.uncommit(this.recs.get(id)); };
    for (let again = true; again;) {
      again = false; for (const r of redo.slice().reverse()) { out(r.id); yield; }   // (a departure before the arrival of its aircraft)
      for (const [id, x] of arr0) { out(id); this.restore(x); } for (const id of K) this.restore(plan0.get(id)); arr0.clear(); let moved = 0; yield;
      for (const r of redo) {
        if (K.has(r.id)) continue;
        if (r.role === 'arr') { yield* this.commitArr(r.m, { dir, notBefore: Math.max(ts + P.minFinalMs, r.want) }); continue; }
        // (nothing before the switch may change: a bridge already retracting stays so, another one starts after the switch)
        const early = r.undock <= ts, lead = this.undockLead(r.m, r.stand); const o = { dir, notBefore: Math.max(early ? Math.max(ts + MIN, r.undock + lead) : ts + lead + S, r.want), undockAt: early ? r.undock : null, replan: true };
        const t = next(r); if ((yield* this.commitDep(r.m, { ...o, leaveBy: t < FAR ? t : null })) !== false) continue;
        // else the arrival lands as planned (same landing time, same runway slot) and waits on the taxiways until this aircraft has left; not when it
        // has landed before the switch
        const A = waiting(r); let ok = false;
        if (A.every(a => a.td > ts)) {
          const X = A.map(a => this.snapshot(a)); for (const x of X) if (!arr0.has(x.r.id)) arr0.set(x.r.id, x);
          for (const wait of P.rearrangeMs) {
            for (const a of A) out(a.id); for (const x of X) for (const [L, q] of x.ops) if (q.thr != null || q.tag) L.add(q); ok = (yield* this.commitDep(r.m, { ...o, notBefore: o.notBefore + wait })) !== false;
            for (const a of A) { this.ops.remove(this.ix.get(a.id)); if (ok) ok = (yield* this.commitArr(a.m, { dir: a.dir, latest: a.td, mayMove: a.t0 > ts, replan: true })) === true; }
            if (ok) break; out(r.id);
          }
        }
        if (ok) { moved++; continue; }
        K.add(r.id); again = true; break;
      }
      if (!again) this.stats.rearranged += moved;
    }
    for (const id of K) this.mix(id, 'keeps', this.recs.get(id).roll); this.stats.keptOldEnd += K.size; this.was = null;
  }
  /** below the landing minimum: true when the arrival waits for the next report, false when it has waited lowVisHolds times (in the whole day) and is diverted */
  holdLowVis(m) { const n = this.lowVis.get(m.id) || 0; if (n >= this.P.lowVisHolds) { this.divert(m, 'visibility below the CAT I minimum'); return false; } this.lowVis.set(m.id, n + 1); this.stats.lowVisHeld += n ? 0 : 1; return true; }
  /** a report below the landing minimum: the arrivals whose drawn final has not begun are taken back and wait for the next report like the ones decided now (commitArr); so are the
   *  decided departures of these aircraft, if any */
  *commitLowVis(q) {
    const P = this.P, ts = q.sw.t, L = [], dep = []; this.was = new Map(); this.log.push({ t: ts, id: q.id, kind: 'lowvis' }); this.mix(q.id); this.nCommits++;
    for (const r of this.recs.values()) if (!r.gone && r.role === 'arr' && r.t0 > ts) { L.push(r); const d = r.v.dep && this.recs.get(r.v.dep); if (d && !d.gone) dep.push(d); }
    yield; for (const d of dep) { this.uncommit(d); this.tc.set(d.id, Math.max(this.tc.get(d.id), ts + 1)); yield; }
    const wait = []; for (const r of L) { this.uncommit(r); this.stats.lowVisRedone++; if (this.holdLowVis(r.m)) { this.tc.set(r.id, ts + P.lowVisStepMs); wait.push(r); } yield; }
    for (const r of [...dep, ...wait]) this.queue.push({ t: this.tc.get(r.id), id: r.id }); this.reorder(); this.was = null;
  }
  /** everything a decided movement holds, and putting it back as it was */
  snapshot(r) { const o = this.ix.get(r.id); return { r, o, resv: this.resv.ofOwner(o), ops: this.ops.ofOwner(o), track: this.tracks.get(o), route: this.fixedOf.get(r.id), stand: r.stand }; }
  restore(x) {
    const { r, o } = x, v = r.v; if (v.stand !== x.stand) { const L = this.visits.get(v.stand); L.splice(L.indexOf(v), 1); v.stand = x.stand; this.visits.get(x.stand).push(v); this.visits.get(x.stand).sort((a, b) => a.from - b.from); }
    for (const [k, a, b] of x.resv) this.resv.add(k, a, b, o); for (const [L, q] of x.ops) L.add(q); if (x.track) this.tracks.set(o, x.track); if (x.route) this.fixedOf.set(r.id, x.route); this.recs.set(r.id, r);
    if (r.role === 'dep') { v.off = r.off; this.release(v, r.pushEnd); } else { v.on = r.on; const e = r.stops.find(q => q.kind === 'leadin'); this.occupy(v, e ? e.b : r.on); }
  }
  uncommit(r) {
    const o = this.ix.get(r.id); if (this.was && !this.was.has(r.id)) this.was.set(r.id, { r, route: this.fixedOf.get(r.id) }); this.tracks.delete(o); this.resv.removeOwner(o); this.ops.remove(o); this.recs.delete(r.id);
    if (r.role === 'dep') { r.v.off = null; this.release(r.v, FAR); }
    else { r.v.on = null; const e = r.stops.find(q => q.kind === 'leadin'), a0 = e ? e.b : r.on; for (const k of this.stand.get(r.stand).stIdx) { const A = this.resv.A[k], B = this.resv.B[k], O = this.resv.O[k]; for (let i = O.length - 1; i >= 0; i--) if (O[i] === this.owner(r.m.af) && A[i] === a0) { A.splice(i, 1); B.splice(i, 1); O.splice(i, 1); } } }
  }

  // ------------------------------------------------------------------------------------------ driver
  /** commit everything with a commit time <= t; returns true when done (a later decision that is half made stays open). over: a function that says when to pause */
  run(t, over = null) {
    for (;;) {
      const q = this.queue[this.qi]; if (!q || q.t > t) return true;
      if (this.gen) { for (;;) { if (this.gen.next().done) break; if (over && over()) return false; } this.gen = null; this.qi++; continue; }
      if (over && over()) return false;
      if (this.nCommits % 40 === 0) for (const [o, x] of this.tracks) if (x.t1 < q.t) this.tracks.delete(o);
      if (this.nCommits % 40 === 0) for (const r of this.o.routers ? this.o.routers() : []) if (r.info().cached > this.P.routeKeep) r.clearCache();
      this.tNow = q.t; const m = q.sw ? null : this.mv.get(q.id); this.gen = q.sw ? (q.sw.low ? this.commitLowVis(q) : this.commitSwitch(q)) : m.role === 'dep' ? this.commitDep(m) : this.commitArr(m);
    }
  }
  pendingAt(t) { let n = 0; for (let i = this.qi; i < this.queue.length && this.queue[i].t <= t; i++) n++; return n; }
}
export { RWY, oppositeEnd };
