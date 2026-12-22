// SHA Live 3D Phase 3 (package P3-C1): the runway in use R(t) with report latency (design s.1.4, s.2.5). New file, pure ES
// module (node + browser). Everything here is inferred (tag 'inf'): the rule, the latency and the start anchor.
//
//   availability   a report counts from receiptTime + 12 min (AWC JSON), or obsTime + 20 min without a receipt time (design
//                  s.1.4, review M1): a property of the report, so every device agrees whenever it polled;
//   window         only reports with obsTime >= t0 - 2 h;
//   start anchor   the "into the wind" direction of the first such report that has a usable wind component (design: "the first
//                  such report"; a calm / variable one gives no direction, then the next one is asked) [inf]; '36' with none;
//   rule           js/env/wx/metar_zsss.js RULES (tailwind 78.1 % / intowind 80.5 % out of sample, sources_sim.md s.5.2),
//                  stepped in obsTime order over the reports available at t;
//   assignment     assignRunways(dir, t, closed): AIP (mirror) AD 2.20 2.1.1 segregated mode, 2.1.6 night rule, the NOTAM
//                  closures at t.
// The wind decomposition uses trigonometry; it runs when the timeline is built, never inside a commit. A commit only reads the
// resulting change points (integer ms and '18' / '36').
import { RULES, decode, assignRunways, RunwayDirectionIntoWind } from '../env/wx/metar_zsss.js';

export const RUNWAY = {
  receiptLagMs: 12 * 60000, obsLagMs: 20 * 60000, lookbackMs: 2 * 3600000,
  lowVisM: 550,             // CAT I only (AIP (mirror) AD 2.14): below 550 m RVR / visibility no arrival is started (design s.4.6) [inf]
  src: 'inf', basis: 'design s.1.4: relay 10 min interval + 60 s client poll + 1 min margin after the AWC receipt time; obsTime + 20 min for lists without one',
};

const rawOf = (r) => (typeof r === 'string' ? r : (r && (r.rawOb || r.raw)) || '').trim();
const obsMsOf = (r) => (r && r.obsTime != null ? r.obsTime * 1000 : r && r.obsMs != null ? r.obsMs : null);
/** the instant from which a report may drive R(t) (ms), or null without an observation time */
export function reportAvailMs(r) {
  if (!r) return null;
  if (r.receiptTime) { const t = typeof r.receiptTime === 'number' ? r.receiptTime : Date.parse(r.receiptTime); if (Number.isFinite(t)) return t + RUNWAY.receiptLagMs; }
  const o = obsMsOf(r); return o == null ? null : o + RUNWAY.obsLagMs;
}
/** 'into the wind' direction of a wind, or null when it gives none (calm, variable, |head wind| < the rule's dead band) */
function windDir(w) {
  const a = new RunwayDirectionIntoWind('36').step(w)[0], b = new RunwayDirectionIntoWind('18').step(w)[0];
  return a === b ? a : null;
}

/** the visibility that counts for landing (m): the RVR of the landing end, else of any runway, else the visibility; null unknown */
function landingVis(x, dir) {
  const v = (x.rvr || []).map(q => [q.rwy, q.m[0] === 'P' ? 9999 : +String(q.m).replace(/^[PM]/, '')]).filter(q => Number.isFinite(q[1])); const own = v.find(q => q[0] === (dir === '36' ? '36R' : '18L'));
  return own ? own[1] : v.length ? Math.min(...v.map(q => q[1])) : x.vis;
}

/**
 * runwayTimeline({reports, rule, notamIx, t0, t1}) -> {dirAt(t), at(t) -> RunwayState, switches: [{t, from, to, reason, report}],
 *   lows: [{t, visM, report}] (the reports that bring the visibility below the landing minimum), past(to) (what decisions up to `to` can have read, as a text),
 *   anchor, rule, n}
 * RunwayState (design s.7.1) = {dir, flow, arr, dep, closed, rule, report, switchedAt, tag: 'inf', + reason, notes, anchor, visM, lowVis}
 */
export function runwayTimeline({ reports, rule = 'tailwind', notamIx = null, t0, t1 }) {
  const seen = new Set(), L = [];
  for (const r of reports || []) {
    const raw = rawOf(r), obs = obsMsOf(r); if (!raw || obs == null || obs < t0 - RUNWAY.lookbackMs || obs > t1 || seen.has(raw)) continue;
    seen.add(raw); const d = decode(raw); L.push({ raw, obs, avail: reportAvailMs(r), wind: d.wind || null, vis: d.vis_m ?? null, rvr: d.rvr || null });
  }
  L.sort((a, b) => (a.obs - b.obs) || (a.raw < b.raw ? -1 : 1));
  const R = RULES[rule] ? rule : 'tailwind';
  const pts = [];                                  // change points of the state: [{t, dir, reason, report}]
  const step = (t) => {                            // the rule over the reports available at t, from the fixed anchor
    const S = L.filter(x => x.avail <= t);
    let anchor = null; for (const x of S) { const d = windDir(x.wind); if (d) { anchor = d; break; } }
    const M = RULES[R].make(anchor || '36'); let reason = anchor ? 'start: into the wind of the first usable report' : 'no report with a usable wind: start direction 36 (no preferred direction is published)', last = null;
    for (const x of S) { reason = M.step(x.wind)[1]; last = x; }
    return { t, dir: M.dir, anchor, reason, visM: last ? landingVis(last, M.dir) : null, report: last ? { raw: last.raw, obsMs: last.obs, availMs: last.avail, wind: last.wind } : null };
  };
  const T = [t0, ...new Set(L.map(x => x.avail).filter(a => a > t0 && a <= t1))].sort((a, b) => a - b);
  for (const t of T) pts.push(step(t));
  const switches = []; for (let i = 1; i < pts.length; i++) if (pts[i].dir !== pts[i - 1].dir) switches.push({ t: pts[i].t, from: pts[i - 1].dir, to: pts[i].dir, reason: pts[i].reason, report: pts[i].report });
  const low = (p) => p.visM != null && p.visM < RUNWAY.lowVisM;
  const lows = []; for (let i = 1; i < pts.length; i++) if (low(pts[i]) && !low(pts[i - 1])) lows.push({ t: pts[i].t, visM: pts[i].visM, report: pts[i].report });
  const ix = (t) => { let lo = 0, hi = pts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pts[m].t <= t) lo = m; else hi = m - 1; } return lo; };
  const switchedAt = (t) => { let s = null; for (const x of switches) if (x.t <= t) s = x.t; return s; };
  return {
    rule: R, n: L.length, switches, lows, points: pts, anchor: pts[0].anchor,
    dirAt: (t) => pts[ix(t)].dir,
    /** the latest available report at t is below the landing minimum */
    lowVisAt: (t) => low(pts[ix(t)]),
    /** all that a decision can read of the timeline up to `to`, as a text: every change of direction or landing minimum with its time (the end of a fog too) */
    past(to) { let s = '', q = ''; for (const p of pts) { if (p.t > to && p.t > t0) break; const k = p.dir + (low(p) ? 'L' : ''); if (k !== q) s += p.t + ':' + k + ';'; q = k; } return s; },
    at(t) {
      const p = pts[ix(t)]; const closed = notamIx ? notamIx.closedRunways(t) : []; const A = assignRunways(p.dir, t, closed);
      return { dir: p.dir, flow: p.dir === '36' ? 'north' : 'south', arr: A.arr, dep: A.dep, closed, rule: R, report: p.report, switchedAt: switchedAt(t), tag: 'inf',
        reason: p.reason, notes: A.notes, anchor: p.anchor, visM: p.visM, lowVis: low(p) };
    },
    /** landing and take-off ends for a direction at t (closures and the night rule at t) */
    ends: (dir, t) => { const A = assignRunways(dir, t, notamIx ? notamIx.closedRunways(t) : []); return { arr: A.arr, dep: A.dep }; },
  };
}
