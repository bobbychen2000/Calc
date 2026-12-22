// SHA Live 3D Phase 3 (package P3-D): the simulator's host, the ONLY module of the app that talks to js/sim/*
// (docs/phase3/design.md s.1.3, s.1.4, s.7.1; docs/phase3/app.md; docs/phase3/faststart.md s.4).
//
//   const host = createSimHost({ data: {inputs, stands, taxigraph, routes, gateTimes}, standPose, onChange, fileDays })
//   host.load({ day, reports, overlay, rule, planOpts, t, until })   start preparing a day; `t` first, then on to `until`
//   host.want(t, until)            another instant of the same day (a scrub); `until` = how far to look ahead after it
//   host.ready(t)                  everything needed at t is there: stateAt(t) and events(a, t) cost milliseconds only
//   host.progress()                {phase, frac, done, total, day, text}
//   host.stateAt(t), events(a, b), runway(t)                         the Sim interface (null / [] while t is not covered)
//   host.movement(id), label(id), dayLine(), nextAt(stand, t)        plan facts and the texts of js/sim/identity.js
//   host.setReports(list), hashes(), stats(), info(), stop()
//   host.sim, host.plan            the raw Sim / DayPlan for tests and window.SHA.sim; the app itself never uses them
//
// A whole day costs seconds of CPU. js/sim/worker_client.js (package C3) finds the cheapest way to it - a precomputed file for
// the recorded days, a Web Worker for the others, time slices on this thread where neither works - and all three give the same
// decisions. Its reading and drawing work on this thread runs in slices between the frames. The callers only see ready() and
// progress(). onChange kinds: day (plan and Sim exist), ready (the wanted instant), reset (the past changed), error.
import { createSimClient } from '../sim/worker_client.js';
import { dayWindow, dayOf } from '../sim/inputs.js';
import { labelFor, dayLine, checkOverlay, repCandidates } from '../sim/identity.js';
import { standTable } from '../sim/alloc.js';
export { checkOverlay, repCandidates };

export function createSimHost({ data, standPose = null, onChange = null, log = null, fileDays = [], use = {} }) {
  const { inputs, stands } = data;
  const say = (m) => { if (log) log(m); };
  const client = createSimClient({ data, standPose, fileDays, use, log, onChange: (e) => { if (e.kind === 'reset') say('the past of this day changed: decided again'); if (onChange) onChange(e); } });
  const byAirline = { plan: null, n: null };
  const host = {
    get sim() { return client.sim; }, get plan() { return client.plan; }, get day() { return client.day; }, get overlay() { return client.overlay; }, get error() { return client.error; }, get source() { return client.source; },
    dayOf: (t) => dayOf(t, inputs), dayWindow: (d) => dayWindow(d, inputs), inputs,
    load(o) { say(`day ${o.day}: preparing`); client.load(o); },
    /** the time between two frames (ms): slices grow with it */
    pace: (ms) => client.pace(ms),
    want: (t, u = null) => client.want(t, u),
    ready: (t) => !client.error && client.ready(t),
    progress: () => client.progress(),
    stateAt: (t) => (client.covered(t) ? client.stateAt(t) : null),
    events: (a, b) => (client.covered(b) ? client.events(a, b) : []),
    runway: (t) => client.runway(t),
    movement: (id) => (client.plan && id != null ? client.movement(id) || client.plan.movements.find(x => x.id === id) || null : null),
    label: (id) => { const m = host.movement(id); return m ? labelFor(m, client.overlay, { inputs, plan: client.plan, day: client.day }) : null; },
    // (the version for Claude never has flight identities: it says so instead of pointing to the days that have some)
    dayLine: () => { const p = client.plan; if (!p) return ''; if (!window.SHA_ARTIFACT || client.overlay || p.tiers.pub) return dayLine(p, client.overlay, inputs);
      return 'No flight here was observed: airline and type are inferred.'; },
    /** (the short name, as in the titles and rows of js/sim/identity.js: one name per airline) */
    airlineName: (a) => { const A = a && inputs.airlines && inputs.airlines[a]; return A ? A.short || A.name : a || 'Business jet'; },
    /** the airline of the day's plan that a search means, by its code (DKH, HO) or by a part of its name that no other one has: {code, name, exact: by its code, n: its movements that day} or null */
    airlineOf(q) {
      const p = client.plan; q = String(q || '').trim().toLowerCase(); if (!p || q.length < 2) return null;
      if (byAirline.plan !== p) { byAirline.plan = p; byAirline.n = new Map(); for (const m of p.movements) if (m.airline) byAirline.n.set(m.airline, (byAirline.n.get(m.airline) || 0) + 1); }
      const L = [...byAirline.n].map(([code, n]) => ({ code, n, name: host.airlineName(code), I: (inputs.airlines || {})[code] || {} })), out = (x, exact) => (x ? { code: x.code, name: x.name, exact, n: x.n } : null);
      const x = L.find(x => q === x.code.toLowerCase() || q === String(x.I.iata || '').toLowerCase()); if (x) return out(x, true); const M = L.filter(x => `${x.name}|${x.I.name || ''}`.toLowerCase().includes(q)); return M.length === 1 ? out(M[0], false) : null;
    },
    /** the committed or planned times of a movement: {t, planned} (ms) */
    timesOf(id) { const r = client.record(id); const m = host.movement(id); if (!m) return null;
      if (r && !r.gone) return r.role === 'dep' ? { role: 'dep', off: r.off, pushEnd: r.pushEnd, taxi: r.taxi0, rwy: r.roll, committed: true } : { role: 'arr', on: r.on, rwy: r.td, committed: true };
      return m.role === 'dep' ? { role: 'dep', off: m.tBlock, rwy: m.tRwy, committed: false } : { role: 'arr', on: m.tBlock, rwy: m.tRwy, committed: false }; },
    /** the next planned movement of a stand after t: {m, times} or null (planned until the simulator has decided it) */
    nextAt(stand, t) {
      const plan = client.plan; if (!plan) return null; let best = null;
      for (const m of plan.movements) { const r = client.record(m.id); if (r && r.gone) continue; if (String(r ? r.stand : m.stand) !== String(stand)) continue;
        const x = host.timesOf(m.id); const at = x.role === 'dep' ? x.off : x.on; if (at > t && (!best || at < best.at)) best = { m, times: x, at }; }
      return best;
    },
    /** new METARs (live): {reset} = the past changed and the day is decided again (also told through onChange, later if a worker has to answer first) */
    setReports: (list) => client.setReports(list),
    /** the whole day is decided (tests: hashes that can be compared with node's) */
    whole: () => !!client.sim && client.sim.covered().done,
    hashes: () => client.hashes(), stats: () => client.stats(), standTable: () => standTable(stands),
    info: () => client.info(), stop: () => client.stop(),
  };
  return host;
}
