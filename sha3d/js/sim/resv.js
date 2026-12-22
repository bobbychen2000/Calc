// SHA Live 3D Phase 3 (package P3-C1): the reservation tables of the scheduler (design s.4.5, s.4.6). New file, pure ES
// module (node + browser). Commit path: integers (ms, cm, cm/s), + - * /, Math.round / ceil / floor and Math.sqrt only.
//
//   Resv        exclusive resources on the ground (link blocks, junction boxes, one-at-a-time lanes, whole two-way links per
//               direction, stands, adjacent-stand pairs): per resource the intervals [a, b) with their owner, sorted by a.
//               A later commit fits around every interval; intervals leave only when their owner is re-planned (direction
//               switch, design s.1.4).
//   RunwayOps   what happens on and over the two runways: arrivals, departures, crossings, end-around passes behind / beyond
//               18R/36L, and the two flow corridors. Every pair rule is a forbidden interval of the candidate's time, so a
//               candidate only ever moves later.
//   Outline     the aircraft themselves: planforms of the drawn types on package B's displayed poses (gear followers), the
//               clearance between two moving aircraft, and what a route passes too close to at the stands. A clash becomes
//               forbidden boxes (stretch of the route x time) for the search in sched.js.
import { WAKE, NM_CM } from './perf.js';
import { pointAtDet } from './path.js';
import * as TJ from './traj.js';

const FAR = 9e15;
export { FAR };

export class Resv {
  constructor() { this.ids = new Map(); this.name = []; this.A = []; this.B = []; this.O = []; this.ML = []; this.byOwner = new Map(); this.n = 0; }
  /** index of a resource id (created on first use) */
  idx(id) {
    let k = this.ids.get(id);
    if (k === undefined) { k = this.name.length; this.ids.set(id, k); this.name.push(id); this.A.push([]); this.B.push([]); this.O.push([]); this.ML.push(0); }
    return k;
  }
  /** position of the first interval with a >= t */
  lower(k, t) { const A = this.A[k]; let lo = 0, hi = A.length; while (lo < hi) { const m = (lo + hi) >> 1; if (A[m] < t) lo = m + 1; else hi = m; } return lo; }
  add(k, a, b, owner) {
    if (!(b > a)) b = a + 1;
    const i = this.lower(k, a); const A = this.A[k];
    if (i === A.length) { A.push(a); this.B[k].push(b); this.O[k].push(owner); } else { A.splice(i, 0, a); this.B[k].splice(i, 0, b); this.O[k].splice(i, 0, owner); }
    if (b < FAR && b - a > this.ML[k]) this.ML[k] = b - a;
    if (b >= FAR) this.ML[k] = FAR;
    let L = this.byOwner.get(owner); if (!L) this.byOwner.set(owner, L = []); L.push(k); this.n++;
  }
  /** the latest end of the intervals of k that overlap [a, b) (another owner's), or 0 when it is free */
  conflictEnd(k, a, b, self = -1) {
    const A = this.A[k], B = this.B[k], O = this.O[k], ml = this.ML[k]; let e = 0;
    for (let i = this.lower(k, b) - 1; i >= 0; i--) { if (A[i] + ml <= a) break; if (B[i] > a && O[i] !== self && B[i] > e) e = B[i]; }
    return e;
  }
  /** start of the first interval of k (another owner's) that begins at or after t, or FAR */
  nextStart(k, t, self = -1) { const A = this.A[k], O = this.O[k]; for (let i = this.lower(k, t); i < A.length; i++) if (O[i] !== self) return A[i]; return FAR; }
  /** change the end of an owner's open interval (a stand whose departure is now known) */
  setEnd(k, owner, b) { const O = this.O[k]; for (let i = O.length - 1; i >= 0; i--) if (O[i] === owner) { this.B[k][i] = b; if (b >= FAR) this.ML[k] = FAR; else if (this.ML[k] >= FAR) { let m = 0; for (let j = 0; j < O.length; j++) m = Math.max(m, this.B[k][j] >= FAR ? FAR : this.B[k][j] - this.A[k][j]); this.ML[k] = m; } return true; } return false; }
  /** every interval of an owner: [[k, a, b], ...] (to put them back with add) */
  ofOwner(owner) { const out = []; for (const k of new Set(this.byOwner.get(owner) || [])) for (let i = 0; i < this.O[k].length; i++) if (this.O[k][i] === owner) out.push([k, this.A[k][i], this.B[k][i]]); return out; }
  removeOwner(owner) {
    const L = this.byOwner.get(owner); if (!L) return 0; let n = 0;
    for (const k of new Set(L)) { const A = this.A[k], B = this.B[k], O = this.O[k]; for (let i = O.length - 1; i >= 0; i--) if (O[i] === owner) { A.splice(i, 1); B.splice(i, 1); O.splice(i, 1); n++; } }
    this.byOwner.delete(owner); this.n -= n; return n;
  }
  /** overlaps between the two directions of the two-way links ('D+<link>' / 'D-<link>'; tests) */
  headOn() {
    const out = []; for (const [id, k] of this.ids) { if (id[0] !== 'D' || id[1] !== '+') continue; const q = this.ids.get('D-' + id.slice(2)); if (q === undefined) continue;
      for (let i = 0; i < this.A[k].length; i++) for (let j = 0; j < this.A[q].length; j++) if (this.O[k][i] !== this.O[q][j] && this.A[k][i] < this.B[q][j] && this.B[k][i] > this.A[q][j]) out.push({ id, t: Math.max(this.A[k][i], this.A[q][j]), owners: [this.O[k][i], this.O[q][j]] }); }
    return out;
  }
  /** every pair of overlapping intervals of different owners (tests): [{id, a, b}] */
  violations(ignore = () => false) {
    const out = [];
    for (let k = 0; k < this.name.length; k++) {
      if (ignore(this.name[k])) continue; if (this.name[k][0] === 'D') continue; const A = this.A[k], B = this.B[k], O = this.O[k]; let e = -Infinity, eo = null;
      for (let i = 0; i < A.length; i++) { if (A[i] < e && O[i] !== eo) out.push({ id: this.name[k], t: A[i], over: Math.min(e, B[i]) - A[i], owners: [eo, O[i]] }); if (B[i] > e) { e = B[i]; eo = O[i]; } }
    }
    return out;
  }
}

/** Runway rules (design s.4.5 / s.4.6). Every value is inferred unless its basis names the AIP mirror; all ms / cm. */
export const RWY = {
  arrMinSepCm: 500000,      // AIP (mirror) AD 2.22 4.1: 5 km within 10 NM when the leader vacates within 50 s on a dry runway
  inTrailCm: 463000,        // 2.5 NM in trail anywhere on the drawn final (design s.5 airborne row) [inf]
  arrClearMs: 10000,        // the runway is clear of the previous arrival (tail past the holding position) 10 s before the threshold [inf]
  crossClearMs: 10000,      // a crossing is complete 10 s before the next arrival crosses the threshold (design s.4.6)
  crossBehindMs: 12000,     // near-end crossing: not before threshold + 12 s (design s.4.6)
  crossBeyondExitMs: 20000, // a node beyond the arrival's committed exit: threshold + 20 s (design s.4.6)
  passPadCm: 3000,          // else when the tail is 30 m past the crossing node [inf]
  rollVsArrMs: [40000, 10000],   // no roll start in [touchdown - 40 s, touchdown + 10 s] of an arrival on the 365 m parallel (design s.4.6)
  crossBlastMs: 40000,      // a crossing behind a departure: not before roll start + 40 s, nor before its tail has passed [inf]
  endBoxStartMs: [5000, 30000],  // end-around pass on the extended centreline behind the start of roll: free outside [roll - 5 s, roll + 30 s] [inf; see schedule.md D3]
  endBoxFarMs: [0, 30000],       // ... beyond the far end: free outside [liftoff, liftoff + 30 s] (design s.4.5)
  oppDepMs: 120000,         // take-offs from opposite ends of one runway: the second enters the strip >= 120 s after the first one's liftoff, or when it has left the drawn climb-out [inf]
  corridorGapMs: 120000,    // opposite tags in one flow corridor >= 120 s apart (design s.4.5)
  src: 'inf', basis: 'design.md s.4.5, s.4.6; AIP (mirror) AD 2.20 2.1, 2.2, AD 2.22 4.1; wake: CCAR-93TM-R5 art. 248, 254 (docs/phase3/schedule.md s.9)',
};
const oppositeEnd = { '18L': '36R', '36R': '18L', '18R': '36L', '36L': '18R' };
const runwayOf = { '18L': '18L/36R', '36R': '18L/36R', '18R': '18R/36L', '36L': '18R/36L' };
/** corridor side of an end: approaches to 18x and climb-outs from 36x are north of the field */
const corrOf = (end, role) => ((end[0] === '1') === (role === 'arr') ? 'N' : 'S');
export { oppositeEnd, runwayOf, corrOf };

const wakeArrCm = (a, b) => { const v = WAKE.arrNM[a + '>' + b]; return v ? Math.round(v * NM_CM) : 0; };
const wakeDepMs = (a, b) => 1000 * (WAKE.depS[a + '>' + b] ?? WAKE.depS[a + '>*'] ?? WAKE.depS.default);

/** sorted-by-time list with window queries */
class TL {
  constructor(key) { this.key = key; this.L = []; }
  lower(t) { const L = this.L, k = this.key; let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][k] < t) lo = m + 1; else hi = m; } return lo; }
  add(r) { this.L.splice(this.lower(r[this.key]), 0, r); }
  remove(o) { const n = this.L.length; this.L = this.L.filter(r => r.o !== o); return n - this.L.length; }
}
const W = 1800000;   // pair rules reach at most 30 min (the longest record, a climb-out, lasts about 3 min)

export class RunwayOps {
  constructor(notamIx) {
    this.nx = notamIx; this.arr = {}; this.dep = {}; this.cross = {}; this.eb = {}; this.corr = {};
    for (const r of ['18L/36R', '18R/36L']) { this.arr[r] = new TL('thr'); this.dep[r] = new TL('roll'); this.cross[r] = new TL('a'); }
    for (const e of ['18R', '36L', '18L', '36R']) this.eb[e] = new TL('a');
    for (const c of ['N', 'S']) this.corr[c] = new TL('a');
  }
  /** every record of a movement: [[list, record], ...] (to put them back with list.add) */
  ofOwner(o) { const out = []; for (const g of [this.arr, this.dep, this.cross, this.eb, this.corr]) for (const k in g) for (const r of g[k].L) if (r.o === o) out.push([g[k], r]); return out; }
  remove(o) { for (const g of [this.arr, this.dep, this.cross, this.eb, this.corr]) for (const k in g) g[k].remove(o); }

  /** gap (ms) between the threshold times of arrival p and the later arrival q on one runway end */
  arrGapMs(p, q) {
    let g = Math.max(p.vacRel + RWY.arrClearMs - p.thrRel, Math.ceil(1000 * Math.max(RWY.arrMinSepCm, wakeArrCm(p.wake, q.wake)) / q.v));
    // 2.5 NM in trail when the follower enters the drawn final (a slower follower is closest there)
    if (q.v < p.v) g = Math.max(g, Math.ceil(1000 * q.finalCm / q.v) - Math.floor(1000 * (q.finalCm - RWY.inTrailCm) / p.v));
    return g;
  }
  /** when a crossing at `along` cm from the landing end may start behind arrival r (ms) */
  passArr(r, along) { return along > r.exitCm ? r.thr + RWY.crossBeyondExitMs : Math.max(r.thr + RWY.crossBehindMs, r.td + r.passRel(along + r.tail + RWY.passPadCm)); }
  /** when a crossing at `along` cm from the take-off end may start behind departure r (ms) */
  passDep(r, along) {
    const s = along + r.tail + RWY.passPadCm; const d = s - r.s0;
    const t = s <= r.lofS ? r.roll + (d > 0 ? Math.round(1000 * Math.sqrt(2 * d / r.a)) : 0) : r.lof + Math.round(1000 * (s - r.lofS) / r.vlof);
    return Math.max(t, r.roll + RWY.crossBlastMs, r.lof);
  }

  /** earliest touchdown >= td for a candidate arrival c = {rw, end, thrRel, vacRel, startRel, v, wake, finalCm, exitCm, tail, passRel} */
  nextArr(c, td) {
    const oth = c.rw === '18L/36R' ? '18R/36L' : '18L/36R'; const t0 = td;
    for (let guard = 0; guard < 400; guard++) {
      const from = td; let thr = td + c.thrRel;
      for (const w of this.nx ? this.nx.closedWindows(c.rw) : []) if (thr < w[1] && td + c.vacRel > w[0]) td = w[1] - c.thrRel;
      for (const w of this.nx ? this.nx.noLandingWindows(c.rw) : []) if (td < w[1] && td >= w[0]) td = w[1];
      if (c.rw === '18R/36L') { const h = new Date(td).getUTCHours(); if (h >= 16 && h < 23) td += 3600000 * (23 - h) - (td % 3600000); }   // AIP (mirror) AD 2.20 2.1.6
      if (td - t0 > 4 * 3600000) return FAR;
      thr = td + c.thrRel; const vac = td + c.vacRel;
      { const T = this.arr[c.rw]; for (let i = T.lower(thr - W); i < T.L.length && T.L[i].thr < thr + W; i++) { const o = T.L[i]; const now = td + c.thrRel;
        const before = o.thr <= now; const g = this.arrGapMs(o, c);   // me behind o
        if (before ? now - o.thr < g : o.thr - now < this.arrGapMs(c, o)) td = o.thr + g - c.thrRel; } }
      { const T = this.dep[c.rw]; for (let i = T.lower(thr - W); i < T.L.length && T.L[i].roll < thr + W; i++) { const o = T.L[i]; if (td + c.vacRel > o.strip && td + c.thrRel < o.far) td = o.far - c.thrRel; } }
      { const T = this.cross[c.rw]; for (let i = T.lower(thr - W); i < T.L.length && T.L[i].a < thr + W; i++) { const o = T.L[i];
        if (o.b + RWY.crossClearMs <= td + c.thrRel) continue; const p = this.passArr({ thr: td + c.thrRel, td, exitCm: c.exitCm, tail: c.tail, passRel: c.passRel }, o.along[c.end]);
        if (p > o.a) td = o.b + RWY.crossClearMs - c.thrRel; } }
      { const T = this.dep[oth]; for (let i = T.lower(td - W); i < T.L.length && T.L[i].roll < td + W; i++) { const o = T.L[i]; if (o.roll > td - RWY.rollVsArrMs[0] && o.roll < td + RWY.rollVsArrMs[1]) td = o.roll + RWY.rollVsArrMs[0]; } }
      td = this.corrShift(corrOf(c.end, 'arr'), 'in', td + c.startRel, td + c.thrRel) + td;
      if (td === from) return td;
      if (vac === null) break;
    }
    return FAR;
  }
  /** shift (ms) that clears [a, b) of a tag from the other tag's segments in a corridor */
  corrShift(side, tag, a, b) {
    const T = this.corr[side], G = RWY.corridorGapMs; let s = 0;
    for (let i = T.lower(a - W); i < T.L.length && T.L[i].a < b + W; i++) { const o = T.L[i]; if (o.tag !== tag && a + s < o.b + G && b + s > o.a - G) s = o.b + G - a; }
    return s;
  }
  /** earliest roll start >= roll for a candidate departure c = {rw, end, nb (not before, or 0), stripRel (<= 0), lofRel, farRel, fadeRel, wake, s0, lofS, a, vlof, tail} */
  nextDep(c, roll) {
    const oth = c.rw === '18L/36R' ? '18R/36L' : '18L/36R'; const opp = oppositeEnd[c.end];
    for (let guard = 0; guard < 400; guard++) {
      const from = roll; if (c.nb > roll) roll = c.nb;
      for (const w of this.nx ? this.nx.closedWindows(c.rw) : []) if (roll + c.stripRel < w[1] && roll + c.lofRel > w[0]) roll = w[1] - c.stripRel;
      { const T = this.dep[c.rw]; for (let i = T.lower(roll - W); i < T.L.length && T.L[i].roll < roll + W; i++) { const o = T.L[i];
        // the strip holds one departure: the next enters it after the leader's liftoff; wake / 60 s between roll starts
        // (the other end of the same runway: only when the leader has left the drawn climb-out over this end, or oppDepMs after its liftoff)
        const opp2 = o.end !== c.end; const afterO = Math.max((opp2 ? Math.min(o.fade, o.lof + RWY.oppDepMs) : o.lof) - c.stripRel, o.roll + wakeDepMs(o.wake, c.wake));
        const beforeO = Math.min(o.strip - (opp2 ? Math.min(c.fadeRel, c.lofRel + RWY.oppDepMs) : c.lofRel), o.roll - wakeDepMs(c.wake, o.wake));
        if (roll < afterO && roll > beforeO) roll = afterO; } }
      { const T = this.arr[oth]; for (let i = T.lower(roll - W); i < T.L.length && T.L[i].thr < roll + W; i++) { const td = T.L[i].td; if (roll > td - RWY.rollVsArrMs[0] && roll < td + RWY.rollVsArrMs[1]) roll = td + RWY.rollVsArrMs[1]; } }
      { const T = this.arr[c.rw]; for (let i = T.lower(roll - W); i < T.L.length && T.L[i].thr < roll + W; i++) { const o = T.L[i]; if (roll + c.stripRel < o.vac && roll + c.farRel > o.thr) roll = o.vac - c.stripRel; } }
      { const T = this.cross[c.rw]; for (let i = T.lower(roll - W); i < T.L.length && T.L[i].a < roll + W; i++) { const o = T.L[i];
        if (o.b <= roll + c.stripRel) continue; const p = this.passDep({ roll, lof: roll + c.lofRel, s0: c.s0, lofS: c.lofS, a: c.a, vlof: c.vlof, tail: c.tail }, o.along[c.end]); if (p > o.a) roll = o.b - c.stripRel; } }
      { const T = this.eb[c.end], E = RWY.endBoxStartMs; for (let i = T.lower(roll - W); i < T.L.length && T.L[i].a < roll + W; i++) { const o = T.L[i]; if (roll - E[0] < o.b && roll + E[1] > o.a) roll = o.b + E[0]; } }
      { const T = this.eb[opp], E = RWY.endBoxFarMs; for (let i = T.lower(roll - W); i < T.L.length && T.L[i].a < roll + W; i++) { const o = T.L[i], l = roll + c.lofRel; if (l - E[0] < o.b && l + E[1] > o.a) roll = o.b + E[0] - c.lofRel; } }
      roll += this.corrShift(corrOf(c.end, 'dep'), 'out', roll, roll + c.fadeRel);
      if (roll === from) return roll;
    }
    return FAR;
  }
  /** shift (ms) for a crossing of runway rw at a node (along: {end: cm}) entering the strip at a and leaving it at b */
  crossShift(rw, along, a, b) {
    let s = 0;
    for (let guard = 0; guard < 200; guard++) {
      const from = s;
      { const T = this.arr[rw]; for (let i = T.lower(a + s - W); i < T.L.length && T.L[i].thr < a + s + W; i++) { const o = T.L[i]; if (b + s + RWY.crossClearMs <= o.thr) continue; const p = this.passArr(o, along[o.end]); if (a + s < p) s = p - a; } }
      { const T = this.dep[rw]; for (let i = T.lower(a + s - W); i < T.L.length && T.L[i].roll < a + s + W; i++) { const o = T.L[i]; if (b + s <= o.strip) continue; const p = this.passDep(o, along[o.end]); if (a + s < p) s = p - a; } }
      if (s === from) return s;
    }
    return FAR;
  }
  /** shift (ms) for an end-around pass over the extended centreline beyond runway end `end`, [a, b) */
  ebShift(end, a, b) {
    const rw = runwayOf[end], opp = oppositeEnd[end]; const T = this.dep[rw]; let s = 0;
    for (let guard = 0; guard < 200; guard++) {
      const from = s;
      for (let i = T.lower(a + s - W); i < T.L.length && T.L[i].roll < b + s + W; i++) { const o = T.L[i];
        const w = o.end === end ? [o.roll - RWY.endBoxStartMs[0], o.roll + RWY.endBoxStartMs[1]] : o.end === opp ? [o.lof - RWY.endBoxFarMs[0], o.lof + RWY.endBoxFarMs[1]] : null;
        if (w && a + s < w[1] && b + s > w[0]) s = w[1] - a; }
      if (s === from) return s;
    }
    return FAR;
  }
  addArr(r) { this.arr[r.rw].add(r); this.corr[corrOf(r.end, 'arr')].add({ o: r.o, tag: 'in', a: r.start, b: r.thr }); }
  addDep(r) { this.dep[r.rw].add(r); this.corr[corrOf(r.end, 'dep')].add({ o: r.o, tag: 'out', a: r.roll, b: r.fade }); }
  addCross(r) { this.cross[r.rw].add(r); }
  addEb(r) { this.eb[r.end].add(r); }
}

// ---------------------------------------------------------------------------------------------- outlines
/**
 * Planform of a drawn type (a js/aircraft/types.js entry, metres) as convex parts (fuselage, wing halves, tailplane halves) and
 * their hull, in integer cm in the frame of the nose gear: u forward, v to the right. Built once per type before any commit (tan).
 * o: {noseGearCm, lenCm, spanCm (a stand-in type is stretched to them)}
 */
export function bodyShape(T, o = {}) {
  const c = (m) => Math.round(m * 100), ng = o.noseGearCm ?? c(T.xNose ?? 3), L = Math.max(c(T.L), o.lenCm || 0), R = c(T.R || 2); const P = [];
  P.push([[0, -0.3 * R], [0, 0.3 * R], [2.5 * R, R], [L - 3 * R, R], [L, 0.2 * R], [L, -0.2 * R], [L - 3 * R, -R], [2.5 * R, -R]]);
  const half = (le, span, rc, tc, sw, y0) => { const h = span / 2, x = le + Math.round((h - y0) * Math.tan(sw * Math.PI / 180)); for (const k of [1, -1]) P.push([[le, k * y0], [x, k * h], [x + tc, k * h], [le + rc, k * y0]]); };   // y0: where the leading edge starts (the fuselage part covers what is inside)
  const w = T.wing, h = T.hstab; if (w) half(c(w.rootLE), Math.max(c(w.span), o.spanCm || 0), c(w.rootC), c(w.tipC), w.sweep || 27, 0.88 * R); if (h) half(c(h.x), c(h.span), c(h.rootC || 3), c(h.tipC || 1.5), h.sweep || 30, 0);   // wing from 0.88 R, as js/aircraft/model.js draws it and js/sim/bodies.js has it
  const poly = (q) => {   // vertices and outward edge normals (n) with their offsets (h)
    const n = q.length; let A = 0; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; A += a[0] * b[1] - a[1] * b[0]; } if (A < 0) q.reverse();
    const p = { n, U: Float64Array.from(q, a => a[0]), V: Float64Array.from(q, a => a[1]), nu: new Float64Array(n), nv: new Float64Array(n), h: new Float64Array(n) };
    for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n], du = b[0] - a[0], dv = b[1] - a[1], l = Math.sqrt(du * du + dv * dv) || 1; p.nu[i] = dv / l; p.nv[i] = -du / l; p.h[i] = p.nu[i] * a[0] + p.nv[i] * a[1]; } return p;
  };
  const parts = P.map(q => q.map(([x, y]) => [ng - Math.round(x), Math.round(y)])); const pts = parts.flat().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const chain = (S) => { const H = []; for (const p of S) { while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) <= 0) H.pop(); else break; } H.push(p); } H.pop(); return H; };
  const H = [...chain(pts), ...chain(pts.slice().reverse())]; const cu = Math.round(ng - L / 2); let r2 = 0; for (const [u, v] of H) r2 = Math.max(r2, (u - cu) * (u - cu) + v * v);
  let hw = 0; for (const [, v] of H) hw = Math.max(hw, Math.abs(v));
  return { hull: poly(H), parts: parts.map(poly), cu, r: Math.ceil(Math.sqrt(r2)), hw, tail: L - ng, nose: ng };
}
/** separation (cm) of polygon p and polygon q placed at (du, dv) with the axis (c, s) in p's frame: the largest gap along an edge normal, a lower bound of the distance; stops at `lim` */
function polySep(p, q, du, dv, c, s, lim) {
  let best = -1e9;
  for (let i = 0; i < p.n; i++) { const a = p.nu[i], b = p.nv[i], a2 = a * c + b * s, b2 = b * c - a * s, k = a * du + b * dv - p.h[i]; let m = 1e9; for (let j = 0; j < q.n; j++) { const x = a2 * q.U[j] + b2 * q.V[j]; if (x < m) m = x; } m += k; if (m > best) { best = m; if (best >= lim) return best; } }
  for (let i = 0; i < q.n; i++) { const a = q.nu[i] * c - q.nv[i] * s, b = q.nu[i] * s + q.nv[i] * c, k = q.h[i] + a * du + b * dv; let m = 1e9; for (let j = 0; j < p.n; j++) { const x = a * p.U[j] + b * p.V[j]; if (x < m) m = x; } m -= k; if (m > best) { best = m; if (best >= lim) return best; } }
  return best;
}
/** separation (cm, a lower bound) of two aircraft: shapes A, B at poses a, b = {x, z, fx, fz} (nose gear cm, axis); exact enough below `lim` */
export function bodySep(A, a, B, b, lim) {
  const dx = b.x - a.x, dz = b.z - a.z, du = dx * a.fx + dz * a.fz, dv = dz * a.fx - dx * a.fz, c = a.fx * b.fx + a.fz * b.fz, s = a.fx * b.fz - a.fz * b.fx;
  const h = polySep(A.hull, B.hull, du, dv, c, s, 1e8); if (h >= lim) return h; let m = 1e9;
  for (const p of A.parts) for (const q of B.parts) { const e = polySep(p, q, du, dv, c, s, lim); if (e < m) m = e; }
  return m > h ? m : h;
}

/** Outline rule. All ms / cm. */
export const OUTLINE = {
  gridCm: 300,              // poses every 3 m of a route, linear in between [inf]
  // two moving aircraft >= 10 m apart (design s.5), and one that taxis behind another >= 60 m from its nose to the other's tail (design s.5; the rule itself says 50 m: CCAR-93TM-R5,
  // Ministry of Transport order 2017 no. 30, art. 299 (3)); when no way keeps that: 50 m, no distance in trail, then 5 m and 2 m [inf]
  // (1.2 m more in the first: the drawn models stand out of the outlines of types.js by up to that much, docs/phase3/day_suite.md)
  levels: [{ gapCm: 1120, trailCm: 6000 }, { gapCm: 1000, trailCm: 6000 }, { gapCm: 1000, trailCm: 5000 }, { gapCm: 1000, trailCm: 0 }, { gapCm: 500, trailCm: 0 }, { gapCm: 200, trailCm: 0 }],
  trail: { v: 180, cos: 0.85, latCm: 1000, padCm: 100, stepMs: 500 },   // behind: both faster than 1.8 m/s, headings within 32 deg, the tail within 10 m of the follower's axis; looked at every 0.5 s with 1 m to spare [inf]
  slotMs: 8000, coarseCm: 1000,   // coarse positions of every movement on a common clock (on the path, within 10 m); only close pairs are looked at in detail
  swing: 1.8,               // a wing tip moves at most 1.8 x as fast as the nose gear in a turn [inf]
  pieceMs: 1500, pieces: 24, back: 4,   // the other aircraft's way through a clash, in boxes of 1.5 s [inf]
  src: 'inf', basis: 'design.md s.5 (taxi separation, following gap, wingtip vs parked); CCAR-93TM-R5 art. 299 (3): 50 m in trail',
};
/** poses of a route for one type, computed when they are asked for. Stations: the ground route's s (cm); the push is -lenCm (stand) .. 0 (push end) */
export class Way {
  constructor(route, perf, shape) {
    this.route = route; this.shape = shape; this.wb = perf.wheelbaseCm; const G = OUTLINE.gridCm; this.len = route.lenCm; this.lp = route.kind === 'dep' ? route.push.lenCm : 0;
    this.k0 = -Math.ceil(this.lp / G); this.k1 = Math.ceil(this.len / G); const n = this.k1 - this.k0 + 1; this.X = new Float64Array(n).fill(NaN); this.Z = new Float64Array(n); this.FX = new Float64Array(n); this.FZ = new Float64Array(n);
  }
  station(k) { const s = k * OUTLINE.gridCm; return s > this.len ? this.len : s < -this.lp ? -this.lp : s; }
  fill(k) {
    const s = this.station(k), i = k - this.k0; if (k > 0) { const L = this._l || this.lines(), n = this.li[k]; if (n) { const l = L[n - 1], d = s - this.station(l[0]); this.X[i] = l[2] + l[4] * d; this.Z[i] = l[3] + l[5] * d; this.FX[i] = l[4]; this.FZ[i] = l[5]; return; } }
    let mx, mz; const q = _q, m = _m;
    if (s < 0 || (s === 0 && this.lp)) {   // the push: the tug on the push path, the main gear on its follower (samples every metre from the stand)
      const f = TJ.pushFollower(this.route, this.wb), p = this.lp + s; pointAtDet(this.route.push.path, p, q); const u = p / TJ.FOLLOW.sampleCm; let a = Math.floor(u), b = a + 1, w = u - a;
      if (a >= f.n - 2) { a = f.n - 2; b = f.n - 1; const s0 = a * TJ.FOLLOW.sampleCm; w = f.lenCm > s0 ? (p - s0) / (f.lenCm - s0) : 1; } mx = 100 * (f.X[a] + (f.X[b] - f.X[a]) * w); mz = 100 * (f.Z[a] + (f.Z[b] - f.Z[a]) * w);
    } else { const f = TJ.gearFollower(this.route, this.wb); TJ.followAt(f, s, m); mx = m[0] * 100; mz = m[1] * 100; TJ.noseAt(f, this.route.path, s, q); }
    const dx = q.x - mx, dz = q.z - mz, d = Math.sqrt(dx * dx + dz * dz) || 1; this.X[i] = q.x; this.Z[i] = q.z; this.FX[i] = dx / d; this.FZ[i] = dz / d;
  }
  at(k, o) { const i = k - this.k0; if (this.X[i] !== this.X[i]) this.fill(k); o.x = this.X[i]; o.z = this.Z[i]; o.fx = this.FX[i]; o.fz = this.FZ[i]; return o; }
  pose(s, o) {
    const u = s / OUTLINE.gridCm; let k = Math.floor(u); if (k < this.k0) k = this.k0; if (k >= this.k1) return this.at(this.k1, o); const s0 = this.station(k), s1 = this.station(k + 1), w = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
    const i = k - this.k0; if (this.X[i] !== this.X[i]) this.fill(k); if (this.X[i + 1] !== this.X[i + 1]) this.fill(k + 1);
    o.x = this.X[i] + (this.X[i + 1] - this.X[i]) * w; o.z = this.Z[i] + (this.Z[i + 1] - this.Z[i]) * w; const fx = this.FX[i] + (this.FX[i + 1] - this.FX[i]) * w, fz = this.FZ[i] + (this.FZ[i + 1] - this.FZ[i]) * w, d = Math.sqrt(fx * fx + fz * fz) || 1; o.fx = fx / d; o.fz = fz / d; return o;
  }
}
const _q = {}, _m = [0, 0];
/** one movement on the ground over time: parts [{a, b, tr (a trajectory from its own time 0) | null, s}] in time order */
export class Track {
  constructor(o, way, parts) {
    this.o = o; this.way = way; this.P = parts; this.t0 = parts[0].a; this.t1 = parts[parts.length - 1].b; const S = OUTLINE.slotMs, sh = way.shape;
    this.n0 = Math.ceil(this.t0 / S); const n = Math.max(0, Math.floor(this.t1 / S) - this.n0 + 1); this.X = new Float64Array(n); this.Z = new Float64Array(n); this.R = new Float64Array(n); const p = {}; let e = 0; const s = new Float64Array(n);
    for (let i = 0; i < n; i++) { const t = (this.n0 + i) * S; while (e < parts.length - 1 && parts[e].b <= t) e++; const g = parts[e]; if (!g.tr && i && s[i - 1] === g.s) { s[i] = g.s; this.X[i] = this.X[i - 1]; this.Z[i] = this.Z[i - 1]; continue; } s[i] = g.tr ? g.s + g.k * TJ.sAt(g.tr, t - g.a) : g.s;
      // (the middle of the aircraft: a point of the path, within 10 m: coarseCm)
      if (s[i] < 0 || (s[i] === 0 && way.lp)) pointAtDet(way.route.push.path, way.lp + s[i] - sh.cu, p); else pointAtDet(way.route.path, s[i] + sh.cu, p); this.X[i] = p.x; this.Z[i] = p.z; }
    for (let i = 0; i < n; i++) this.R[i] = Math.max(i ? s[i] - s[i - 1] : 0, i < n - 1 ? s[i + 1] - s[i] : 0);
  }
  /** without the last part (an arrival that stands at its stand is a parked aircraft for the others) */
  close() { const g = this.P[this.P.length - 1]; if (!g.tr && this.P.length > 1 && g.hold) { this.P.pop(); this.t1 = g.a; } return this; }
  /** station, speed (cm/ms, an upper bound over the next second) and the end of the part (when it stands) at t; i: a part index to start from */
  state(t, o) { const P = this.P; let i = o.i || 0; if (i >= P.length || P[i].a > t) i = 0; while (i < P.length - 1 && P[i].b <= t) i++; o.i = i; const g = P[i]; if (!g.tr) { o.s = g.s; o.v = 0; o.until = g.b; } else { o.s = g.s + g.k * TJ.sAt(g.tr, t - g.a); o.v = (Math.abs(TJ.vAt(g.tr, t - g.a)) + 150) / 1000; o.until = t; } return o; }
}
const _pa = {}, _pb = {}, _sa = {}, _sb = {};
/** is the nose of A (pose a) less than lim cm behind the tail of B (pose b), in line with it? */
function inTrail(A, a, B, b, lim) {
  const c = a.fx * b.fx + a.fz * b.fz, Q = OUTLINE.trail; if (c < Q.cos) return false; const dx = b.x - a.x, dz = b.z - a.z, f = dx * a.fx + dz * a.fz - c * B.tail - A.nose; if (f < 0 || f >= lim) return false;
  const l = dz * a.fx - dx * a.fz - (a.fx * b.fz - a.fz * b.fx) * B.tail; return l < Q.latCm && l > -Q.latCm;
}
let _kind = null, _lim = 0;
/** what the last firstClash found: 'gap' (outlines too close) or 'trail' (one too close behind the other); the distance that was asked for (cm) */
export const clashKind = () => _kind, clashLimit = () => _lim;
/** first time at which tracks m and o are closer than gap (cm), or taxi in trail closer than trail (cm, nose to tail; 0: not asked), or null. parked(o, s): the distance o has to keep at its
 *  station s from an aircraft that is parked, asked for once m stands at its stand (the last part of an arrival's track) */
export function firstClash(m, o, gap, trail = 0, parked = null) {
  const S = OUTLINE.slotMs, K = OUTLINE.swing, A = m.way.shape, B = o.way.shape; const t0 = Math.max(m.t0, o.t0), t1 = Math.min(m.t1, o.t1); if (t1 <= t0) return null;
  const n0 = Math.max(m.n0, o.n0), n1 = Math.min(m.n0 + m.X.length, o.n0 + o.X.length) - 1, Q = OUTLINE.trail, lim = trail ? trail + Q.padCm : 0, vT = (Q.v + 150) / 1000, reach = A.r + B.r + gap + 2 * OUTLINE.coarseCm, more = Math.max(0, lim - gap); let done = t0; _sa.i = _sb.i = 0;
  const scan = (a, b) => {
    let t = Math.max(a, done); done = Math.max(done, b);
    while (t <= b) {
      m.state(t, _sa); o.state(t, _sb); m.way.pose(_sa.s, _pa); o.way.pose(_sb.s, _pb); const dx = _pa.x + _pa.fx * A.cu - _pb.x - _pb.fx * B.cu, dz = _pa.z + _pa.fz * A.cu - _pb.z - _pb.fz * B.cu; let g = Math.sqrt(dx * dx + dz * dz) - A.r - B.r;
      if (g < gap) { const e = bodySep(A, _pa, B, _pb, gap), l = parked && m.P[_sa.i].hold ? Math.min(gap, parked(o, _sb.s)) : gap; if (e < l) { _kind = 'gap'; _lim = l; return t; } if (e > g) g = e; }
      const near = lim && g < lim; if (near && _sa.v > vT && _sb.v > vT && (inTrail(A, _pa, B, _pb, lim) || inTrail(B, _pb, A, _pa, lim))) { _kind = 'trail'; return t; }
      if (_sa.v === 0 && _sb.v === 0) { t = Math.max(t + 1, Math.min(_sa.until, _sb.until)); continue; }
      const d = Math.floor((g - gap) / (K * (_sa.v + _sb.v))); t += d < 120 ? 120 : near && d > Q.stepMs ? Q.stepMs : d > 1000 ? 1000 : d;
    }
    return null;
  };
  if (n1 < n0) return scan(t0, t1);
  if (n0 * S > t0) { const r = scan(t0, n0 * S); if (r != null) return r; }
  for (let n = n0; n <= n1; n++) {
    const i = n - m.n0, j = n - o.n0, dx = m.X[i] - o.X[j], dz = m.Z[i] - o.Z[j], a = m.R[i], b = o.R[j], q = reach + 1.3 * (a + b) + (a > 0 && b > 0 ? more : 0);   // (nobody is in trail of an aircraft that stands)
    if (dx * dx + dz * dz >= q * q) continue;
    const r = scan(Math.max(t0, n * S - S / 2), Math.min(t1, n * S + S / 2)); if (r != null) return r;
  }
  if (n1 * S < t1) return scan(Math.max(n1 * S, t0), t1); return null;
}
/** the stretch of a way around grid pose k that is closer than gap to shape B at pose b: [first, last] grid index (null when k itself is clear) */
function stretch(way, k, B, b, gap, r) {
  const A = way.shape, hit = (q) => bodySep(A, way.at(q, _pa), B, b, gap) < gap; let lo = r ? r[0] : k, hi = r ? r[1] : k;
  if (r) { while (lo <= hi && !hit(lo)) lo++; if (lo > hi) return null; while (hi > lo && !hit(hi)) hi--; } else if (!hit(k)) return null;
  while (lo > way.k0 && hit(lo - 1)) lo--; while (hi < way.k1 && hit(hi + 1)) hi++; return [lo, hi];
}
/** forbidden boxes for m around its clash with o at t: [{s0, s1 (m's stations), a, b (times)}] */
export function clashBoxes(m, o, t, gap) {
  const G = OUTLINE, W = m.way, out = []; m.state(t, _sa); const k = Math.max(W.k0, Math.min(W.k1, Math.round(_sa.s / G.gridCm))); const g2 = gap + 100;   // (1 m more than the test: the poses in between)
  const box = (a, b, r) => { const e = r[1] >= W.k1; out.push({ s0: W.station(Math.max(W.k0, r[0] - 1)), s1: e ? FAR : W.station(r[1] + 1), a, b }); };
  const piece = (a, b, r0) => { let r = null; for (const q of b - a > 100 ? [a, (a + b) / 2, b] : [a]) { o.state(q, _sb); o.way.pose(_sb.s, _pb); const e = stretch(W, k, o.way.shape, _pb, g2, r || r0) || (r0 ? stretch(W, k, o.way.shape, _pb, g2, null) : null); if (e) r = r ? [Math.min(r[0], e[0]), Math.max(r[1], e[1])] : e; } return r; };
  const cut = (a, dir) => { o.state(a, _sb); const g = o.P[_sb.i]; if (!g.tr) return dir > 0 ? Math.max(a + 1, g.b) : Math.min(a - 1, g.a); return a + dir * G.pieceMs; };
  let r = null; for (let i = 0, a = t; i < G.pieces && a < o.t1; i++) { const b = Math.min(o.t1, cut(a, 1)); r = piece(a, b, r); if (!r) break; box(a, b, r); a = b; }
  r = out.length ? [Math.round(out[0].s0 / G.gridCm) + 1, out[0].s1 >= FAR ? W.k1 : Math.round(out[0].s1 / G.gridCm) - 1] : null; for (let i = 0, b = t; i < G.back && b > o.t0; i++) { const a = Math.max(o.t0, cut(b - 1, -1)); r = piece(a, b, r); if (!r) break; box(a, b, r); b = a; }
  if (!out.length) out.push({ s0: W.station(Math.max(W.k0, k - 1)), s1: k >= W.k1 ? FAR : W.station(k + 1), a: t - 200, b: t + 200 });
  return out;
}
/** forbidden boxes for m, for as long as it taxis less than lim behind o or ahead of it (from t on): [{s0, s1, a, b, mv: true}]; mv: only while m moves (it may stand in a queue) */
export function trailBoxes(m, o, t, lim) {
  const G = OUTLINE, W = m.way, A = W.shape, B = o.way.shape, out = [], l2 = lim + 2 * G.trail.padCm, v2 = G.trail.v / 2, k0 = Math.max(0, W.k0); m.state(t, _sa); const k = Math.max(k0, Math.min(W.k1, Math.round(_sa.s / G.gridCm)));
  const hit = (q) => { W.at(q, _pa); return inTrail(A, _pa, B, _pb, l2) || inTrail(B, _pb, A, _pa, l2); };
  const around = (r) => { let lo = r ? r[0] : k, hi = r ? r[1] : k; while (lo <= hi && !hit(lo)) lo++; if (lo > hi) return null; while (hi > lo && !hit(hi)) hi--; while (lo > k0 && hit(lo - 1)) lo--; while (hi < W.k1 && hit(hi + 1)) hi++; return [lo, hi]; };
  const piece = (a, b, r0) => { let r = null; for (const q of [a, (a + b) / 2, b]) { o.state(q, _sb); if (_sb.v * 1000 - 150 < v2) continue; o.way.pose(_sb.s, _pb); const e = around(r || r0); if (e) r = r ? [Math.min(r[0], e[0]), Math.max(r[1], e[1])] : e; } return r; };
  const box = (a, b, r) => out.push({ s0: W.station(Math.max(k0, r[0] - 1)), s1: W.station(Math.min(W.k1, r[1] + 1)), a, b, mv: true });
  let r = null; for (let i = 0, a = t; i < G.pieces && a < o.t1; i++) { const b = Math.min(o.t1, a + G.pieceMs); r = piece(a, b, r); if (!r) break; box(a, b, r); a = b; }
  const first = out.length ? [Math.round(out[0].s0 / G.gridCm), Math.round(out[0].s1 / G.gridCm)] : null; r = first; for (let i = 0, b = t; i < G.back && b > o.t0; i++) { const a = Math.max(o.t0, b - G.pieceMs); r = piece(a, b, r); if (!r) break; box(a, b, r); b = a; }
  if (!out.length) out.push({ s0: W.station(Math.max(k0, k - 1)), s1: W.station(Math.min(W.k1, k + 1)), a: t - 500, b: t + 500, mv: true });
  return out;
}
/**
 * The stands a way passes within reach of (coarse: points of the path every 60 m against the stands in 150 m cells): [{s, k0, k1}] with the part of
 * the way to look at. cells: from standCells
 */
export function standsNear(way, cells) {
  const G = OUTLINE.gridCm, A = way.shape, R = A.r + Math.abs(A.cu) + 1000 + cells.reach + 3000, R2 = R * R, C = cells.C, n = Math.ceil(R / C), M = new Map(), q = {}; const R0 = way.route;
  const look = (path, s, k) => { pointAtDet(path, s, q); const a = Math.floor(q.x / C), b = Math.floor(q.z / C); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const L = cells.M.get((a + i) * 100003 + b + j); if (L) for (const s of L) { const dx = s.pose.x - q.x, dz = s.pose.z - q.z; if (dx * dx + dz * dz > R2) continue; const e = M.get(s.name); if (!e) M.set(s.name, { s, k0: k, k1: k }); else { if (k < e.k0) e.k0 = k; if (k > e.k1) e.k1 = k; } } } };
  for (let s = 0; s < way.lp; s += 6000) look(R0.push.path, s, Math.round((s - way.lp) / G)); for (let s = 0; s <= way.len; s += 6000) look(R0.path, s, Math.round(s / G)); look(R0.path, way.len, way.k1);
  const w = Math.ceil(6000 / G) + 1; const out = [...M.values()]; for (const e of out) { e.k0 = Math.max(way.k0, e.k0 - w); e.k1 = Math.min(way.k1, e.k1 + w); } return out;
}
/** stands in cells for standsNear; reach: how far a parked aircraft gets from its stop node (cm) */
export function standCells(stands, shapes) { const C = 15000, M = new Map(); let reach = 0; for (const x of shapes) reach = Math.max(reach, x.r + Math.abs(x.cu)); for (const s of stands) { const k = Math.floor(s.pose.x / C) * 100003 + Math.floor(s.pose.z / C); if (!M.has(k)) M.set(k, []); M.get(k).push(s); } return { C, M, reach }; }
/** the stretches of a way closer than gap to a parked aircraft (shape B at pose b): [[s0, s1], ...] in stations of the way; kA .. kB: the part to look at */
export function parkedStretches(way, B, b, gap, kA = way.k0, kB = way.k1) {
  const A = way.shape, K = OUTLINE.swing, G = OUTLINE.gridCm, out = []; const cx = b.x + b.fx * B.cu, cz = b.z + b.fz * B.cu; let k = kA, lo = null;
  const line = way.lines();   // aligned straight runs: [first k, last k, x, z, fx, fz]
  let li = 0;
  while (k <= kB) {
    while (li < line.length && line[li][1] < k) li++;
    const p = way.at(k, _pa); const dx = p.x + p.fx * A.cu - cx, dz = p.z + p.fz * A.cu - cz; let g = Math.sqrt(dx * dx + dz * dz) - A.r - B.r;
    if (g < gap) {
      const L = line[li]; if (lo == null && L && L[0] <= k && L[1] > k) {   // on a straight the wing tips sweep a strip: clear of it = clear to its end
        let m = 1e9, M = -1e9; for (let i = 0; i < B.hull.n; i++) { const x = b.x + b.fx * B.hull.U[i] - b.fz * B.hull.V[i] - L[2], z = b.z + b.fz * B.hull.U[i] + b.fx * B.hull.V[i] - L[3], v = x * L[5] - z * L[4]; if (v < m) m = v; if (v > M) M = v; }
        if (m > A.hw + gap || M < -A.hw - gap) { k = L[1] + 1; continue; }
      }
      const e = bodySep(A, p, B, b, gap); if (e < gap) { if (lo == null) lo = k; k++; continue; } if (e > g) g = e;
    }
    if (lo != null) { out.push([way.station(Math.max(way.k0, lo - 1)), way.station(k)]); lo = null; }
    const q = line[li], st = Math.floor((g - gap) / (K * G)); if (q && q[0] <= k && q[1] > k) k += Math.max(1, st, Math.min(q[1] - k, Math.floor((g - gap) / G))); else k += Math.max(1, st);   // (no swing on a straight)
  }
  if (lo != null) out.push([way.station(Math.max(way.k0, lo - 1)), FAR]);
  return out;
}
/** straight runs on which the main gear is on the centreline: the body only moves along its own axis */
Way.prototype.lines = function () {
  if (this._l) return this._l; this._l = []; this.li = new Uint8Array(this.k1 + 1); const G = OUTLINE.gridCm, f = TJ.gearFollower(this.route, this.wb), out = [], q = {}; const P = this.route.path.pieces;
  for (const p of P) { if (p.kind === 'arc' || p.lenCm < this.wb + 2 * G) continue; const a = Math.ceil((p.s0Cm + this.wb + (f.padCm || 0)) / G), b = Math.floor((p.s0Cm + p.lenCm) / G); if (b - a < 2 || b > this.k1) continue;
    let ok = true; for (let i = Math.floor(a * G / TJ.FOLLOW.sampleCm) + 1, n = Math.floor(b * G / TJ.FOLLOW.sampleCm); i <= n; i++) if (!f.AI[i]) { ok = false; break; } if (!ok || out.length > 250) continue; this.at(a, q); out.push([a, b, q.x, q.z, q.fx, q.fz]); }
  out.forEach((l, n) => { for (let k = l[0]; k <= l[1]; k++) this.li[k] = n + 1; }); return (this._l = out);
};
