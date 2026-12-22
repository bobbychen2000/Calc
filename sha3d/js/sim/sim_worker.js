// SHA Live 3D Phase 3 (package P3-C3): the scheduler in a worker (docs/phase3/faststart.md). New file; a module worker, started by
// js/sim/worker_client.js. It builds the plan, the routers and the Sim from the same inputs as buildSim, commits in slices of CORE.sliceMs so
// that a message is answered at once, and posts what it has committed (js/sim/daypack.js batches, text and small lists only: cheap to clone).
//
//   page -> worker   {type: 'init', urls | data}            the data files (the page's own .js files, read from the HTTP cache) or the objects
//                    {type: 'load', run, day, reports, overlay, rule, planOpts, prevEnd, params, t, until}   a day (another rule = another load)
//                    {type: 'want', run, t, until}           commit to t first (posted as soon as it is covered), then on to `until`
//                    {type: 'reports', run, id, list}        new METARs; the answer comes after everything committed with the old ones
//                    {type: 'resend', run}                   every batch again from number 0;   {type: 'stop'} forget the day
//   worker -> page   {type: 'hello'}, {type: 'data', prints}, {type: 'plan', run, plan}, {type: 'batch', run, batch, covers: t is covered},
//                    {type: 'reports', run, id, reset}, {type: 'error', message}
// The overlay (local identities) lives in this memory only: it is never stored, logged or posted anywhere but to the page that sent it.
//
// Plain ES module syntax, static imports, fetch and MessageChannel only, no top-level await: what module workers of Chromium >= 80,
// Firefox >= 114 and Safari >= 15 run. In node (tests) createWorkerCore is used directly.
import { buildDayPlan } from './plan.js';
import { makeRouter } from './router.js';
import { createSim } from './sim.js';
import { perfOf } from './perf.js';
import { encodePlan, fingerprint, graphPrint, codePrint, readCode } from './daypack.js';

export const CORE = { sliceMs: 25, flushMs: 400 };
/** what the data and the code of one side are: both sides must agree, else their batches do not fit */
export const prints = (d) => ({ code: codePrint(), inputs: fingerprint(d.inputs), stands: fingerprint(d.stands), routes: fingerprint(d.routes), gates: fingerprint(d.gateTimes), graph: graphPrint(d.taxigraph) });

/** a data file: JSON, or the page's 'window.SHA_X = {...};' script read as JSON */
export function parseData(text) { const m = /window\.\w+\s*=\s*/.exec(text); return JSON.parse(m ? text.slice(m.index + m[0].length, text.lastIndexOf('}') + 1) : text); }

/** io: {post(message), later(fn) (a macrotask), fetchText(url, options of fetch), now()} */
export function createWorkerCore({ post, later, fetchText, now = () => performance.now() }) {
  let data = null, router = null, J = null, sim = null, ex = null, ticking = false, tFlush = 0, first = false;
  const fail = (e) => { J = sim = ex = null; post({ type: 'error', message: String((e && e.message) || e) }); };
  async function init(m) {
    const own = readCode((u) => fetchText(u, { cache: 'force-cache' })); own.catch(() => { });   // (the module texts, for the comparison with the page)
    if (m.data) data = m.data; else { const K = Object.keys(m.urls), T = await Promise.all(K.map(k => fetchText(m.urls[k]))); data = {}; K.forEach((k, i) => { data[k] = parseData(T[i]); }); }
    await own; post({ type: 'data', prints: prints(data) }); later(() => { try { if (J && !sim) start(); } catch (e) { fail(e); } });
  }
  function start() {
    const { day, reports, overlay, rule, planOpts, prevEnd, params } = J; const N = data.inputs.notams, ta = data.inputs.turnaround;
    const plan = buildDayPlan({ day, inputs: data.inputs, stands: data.stands, overlay: overlay || null, notams: N, gateTimes: data.gateTimes, prevEnd: prevEnd || null, opts: { ...(rule ? { rule } : {}), ...(planOpts || {}) } });
    post({ type: 'plan', run: J.run, plan: encodePlan(plan, data.inputs) });
    if (!router) router = makeRouter(data.taxigraph, { table: data.routes, stands: data.stands, slim: true });
    const sched = { ...(ta ? { minTurnNarrowMs: ta.minNarrowS * 1000, minTurnWideMs: ta.minWideS * 1000 } : {}), ...((params && params.sched) || {}) };
    sim = createSim({ plan, router, perf: perfOf, gateTimes: data.gateTimes, wx: { reports: reports || [] }, notams: N, params: { ...params, sched }, stands: data.stands, routeTable: data.routes, taxigraph: data.taxigraph });
    ex = sim.exporter(); first = false; tFlush = now(); run();
  }
  /** (a slice nearly always ends inside a decision, and a batch is taken only between two: the open one is finished first) */
  const flush = () => { settle(); const b = ex.take(); if (!b) return; tFlush = now(); post({ type: 'batch', run: J.run, batch: b, covers: J.t != null && sim.covered().to > J.t }); };
  const settle = () => { const s = sim._sched(); if (s.gen) sim.commitUntil(s.tNow); };
  function run() { if (ticking || !sim) return; ticking = true; later(tick); }
  function tick() {
    ticking = false; if (!sim) return;
    try {
      const open = (t) => t != null && !(sim.covered().to > t); const goal = open(J.t) ? J.t : open(J.until) ? J.until : null;
      if (goal != null) sim.commitUntil(goal, CORE.sliceMs);
      const hit = !first && !open(J.t);   // the wanted instant goes out at once, the rest every flushMs
      if (hit || now() - tFlush >= CORE.flushMs || (goal != null && !open(J.until) && !open(J.t))) flush(); if (hit) first = true;
      if (open(J.t) || open(J.until)) run(); else flush();
    } catch (e) { fail(e); }
  }
  return {
    /** a message of the page */
    on(m) {
      try {
        if (m.type === 'init') init(m).catch(fail);
        else if (m.type === 'load') { J = { ...m }; sim = ex = null; if (data) start(); }
        else if (m.type === 'stop') J = sim = ex = null;
        else if (!J || m.run !== J.run) return;
        else if (m.type === 'want') { if (m.t !== J.t) first = false; J.t = m.t; J.until = m.until; run(); }
        else if (m.type === 'reports') {
          J.reports = m.list; if (!sim) { post({ type: 'reports', run: J.run, id: m.id, reset: true }); return; }
          flush(); const r = sim.setReports(m.list || []); post({ type: 'reports', run: J.run, id: m.id, reset: r.reset }); if (r.reset) first = false; flush(); run();
        } else if (m.type === 'resend') { if (sim) { ex = sim.exporter(); flush(); run(); } }
      } catch (e) { fail(e); }
    },
    sim: () => sim,
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const ch = new MessageChannel(), Q = []; ch.port1.onmessage = () => { const f = Q.shift(); if (f) f(); };
  const core = createWorkerCore({ post: (m) => self.postMessage(m), later: (f) => { Q.push(f); ch.port2.postMessage(0); },
    fetchText: async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw new Error('worker: ' + r.status + ' for ' + new URL(u).pathname); return r.text(); } });
  self.onmessage = (e) => core.on(e.data); self.postMessage({ type: 'hello' });
}
