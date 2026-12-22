// SHA Live 3D Phase 3 (package P3-C3): the page's side of the fast start (docs/phase3/faststart.md). New file, pure ES module, no DOM.
//
//   const client = createSimClient({ data: {inputs, stands, taxigraph, routes, gateTimes}, standPose, onChange, log, fileDays })
//   client.load({ day, reports, overlay, rule, planOpts, prevEnd, t, until })    an operating day; `t` first, then on to `until`
//   client.want(t, until)            another instant of the same day
//   client.ready(t)                  stateAt(t) and events(a, t) are final and cost milliseconds: covered, and after a jump also prepared
//   client.stateAt(t), events(a, b), runway(t), record(id), ...   of client.sim, a Sim as js/sim/sim.js makes it
//   client.setReports(list), client.progress(), client.pace(frameMs), client.info(), client.stop(), client.dispose()
//
// Three ways to a day, tried in this order; the caller never sees a difference, only how long it takes (info().source, .notes):
//   'file'    data/sha_sim_days/<day>.json, when its key equals the page's own (public plan, no overlay);
//   'worker'  js/sim/sim_worker.js commits and streams batches; this side only draws;
//   'main'    time slices on this thread, when a Worker cannot be created, fails or falls silent.
// Work on this thread is cut into slices by a loop of its own (message-channel tasks, so frames get their turn in between).
import { createSim, SIM } from './sim.js';
import { buildDayPlan } from './plan.js';
import { makeRouter } from './router.js';
import { perfOf } from './perf.js';
import { openDay, decodePlan, planKey, fingerprint, graphPrint, codePrint, readCode } from './daypack.js';

export const CLIENT = {
  urgentMs: 8, idleMs: 4, idleGapMs: 24, share: 0.25, maxMs: 200,   // slices: 8 ms, or this share of a slow frame (as js/live/sim_host.js SLICE)
  firstMs: 16, firstShare: 1,   // reading a day and building the aircraft of the wanted instant is 0.2-0.4 s of work in all: up to one frame's time per frame, so that a slow screen does not stretch it to many seconds
  aheadMs: 5 * 60000,       // movements that start within the next 5 min are built in idle time
  jumpMs: 120000,           // a change of the asked instant by more than this is a jump: everything on the move is built before ready(t) says true
  fileMs: 8000,             // give up on the day file after waiting this long without anything new; time in which the page was blocked does not count (a slow phone building the scene)
  helloMs: 10000, silenceMs: 20000,   // give up on the worker's first message / a worker with work to do that says nothing
  wantMs: 20000,            // `until` of a running clock is passed on to the worker in steps of 20 s
};
const now = () => performance.now();
const DATA = { inputs: 'sha_sim_inputs.js', stands: 'sha_stands.js', taxigraph: 'sha_taxigraph.js', routes: 'sha_routes.js', gateTimes: 'sha_gate_times.js' };

export function createSimClient({ data, standPose = null, onChange = null, log = null, fileDays = [], fileUrl = null, dataUrls = null, workerData = false, makeWorker = null, fetchText = null, use = {}, params = {} }) {
  const { inputs, stands, taxigraph, routes, gateTimes } = data; const U = { file: true, worker: true, ...use }; const days = new Set(fileDays);
  const url = (p) => new URL('../../data/' + p, import.meta.url).href; const dayUrl = fileUrl || ((d) => url(`sha_sim_days/${d}.json`));
  const urls = () => dataUrls || Object.fromEntries(Object.entries(DATA).map(([k, f]) => [k, url(f)]));
  const getText = fetchText || (async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
  const say = (m) => { if (log) log(m); }; const emit = (e) => { if (onChange) onChange(e); };
  const ta = inputs.turnaround, P = { ...params, sched: { ...(ta ? { minTurnNarrowMs: ta.minNarrowS * 1000, minTurnWideMs: ta.minWideS * 1000 } : {}), ...(params.sched || {}) } };
  let router = null, spec = null, run = 0, job = null, plan = null, sim = null, live = null, source = null, phase = 'idle', error = null, notes = [];
  let target = null, until = null, first = null, tPlay = null, seenTo = null;   // seenTo: the latest instant that was called final here
  const T = {}; const N = { slices: 0, workMs: 0, maxSliceMs: 0, over20: 0, over50: 0, longest: '' };
  const note = (m) => { notes.push(m); say(m); };
  const covers = (s, t) => !!s && s.covered().to > t; const at = (t) => (covers(sim, t) ? sim : covers(live, t) ? live : null);
  const makeSim = (imported) => createSim({ plan, router, perf: perfOf, gateTimes, wx: { reports: spec.reports || [] }, notams: inputs.notams, params: P, stands, routeTable: routes, taxigraph, standPose, imported });

  // the text of the modules that run here, for the keys: read when the page starts, from the HTTP cache that has just served the modules themselves
  let code = null, idle = 0; const ownCode = () => { if (code && !code.err) return code; const c = code = { ok: false, err: null, done: null }; c.done = readCode((u) => getText(u, { cache: 'force-cache' }).then(t => { idle = 0; return t; })).then(() => { c.ok = true; }, (e) => { c.err = 'the page could not read its own program text: ' + String((e && e.message) || e); }).then(wake); return c; };

  // ---------------------------------------------------------------------------------------------- the worker
  let W = null, bad = null;   // W: {w, ok (it has answered), prints, inbox, sent, tMsg, timer}
  function openWorker() {
    if (W) return true; if (bad) return false;
    try { const w = makeWorker ? makeWorker() : typeof Worker === 'undefined' ? null : new Worker(new URL('./sim_worker.js', import.meta.url), { type: 'module', name: 'sha-sim' }); if (!w) throw new Error('this browser has no Worker'); W = { w, ok: false, prints: null, inbox: [], tMsg: now(), sent: null, asked: new Map() }; }
    catch (e) { bad = 'the worker could not be created: ' + e.message; return false; }
    const w = W; w.w.onmessage = (e) => { if (W !== w) return; w.tMsg = now(); w.ok = true; w.inbox.push(e.data); wake(); };
    w.w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); lose(w, 'the worker failed: ' + ((e && e.message) || 'its script could not be loaded or run')); }; w.w.onmessageerror = () => lose(w, 'a message of the worker could not be read');
    let tick = now();   // (a page that was blocked or hidden reads late: the clock starts again)
    w.timer = setInterval(() => { if (W !== w) return; const q = now(), late = q - tick > 3000; tick = q; if (late || (typeof document !== 'undefined' && document.hidden)) { w.tMsg = q; return; } const s = w.sent, busy = source === 'worker' && (w.asked.size > 0 || !(s && covers(sim, s.t) && covers(sim, s.until)));   // (what it was asked for, not what is wanted by now)
      if (!w.ok ? q - w.tMsg > CLIENT.helloMs : busy && q - w.tMsg > CLIENT.silenceMs) lose(w, 'the worker does not answer'); }, 1000);
    if (w.timer.unref) w.timer.unref();
    try { w.w.postMessage(workerData ? { type: 'init', data } : { type: 'init', urls: urls() }); } catch (e) { lose(w, 'the worker cannot be reached: ' + e.message); return false; } return true;
  }
  function closeWorker() { if (!W) return; clearInterval(W.timer); try { W.w.terminate(); } catch (e) { } W = null; }
  function lose(w, why) { if (W !== w) return; bad = why; closeWorker(); wake(); }
  const post = (m) => { if (W) { W.tMsg = Math.max(W.tMsg, now()); W.w.postMessage(m); } };
  const sendWant = () => { if (!W || source !== 'worker') return; const s = W.sent; if (s && s.t === target && s.until === until) return; if (s && covers(sim, target) && until - s.until < CLIENT.wantMs && until >= s.until) return; W.sent = { t: target, until }; post({ type: 'want', run, t: target, until }); };

  // ---------------------------------------------------------------------------------------------- one day, as a sequence of steps
  // yields undefined after each piece of work, WAIT when only a message or a download can go on
  const WAIT = 'wait'; let left = () => Infinity;
  const day0 = () => emit({ kind: 'day', day: spec.day, source });
  function why(o) { return !U.file ? 'day files are switched off' : !days.has(o.day) ? 'there is no file for this day' : o.overlay ? 'an identity overlay is used' : o.planOpts && o.planOpts.repCandidates ? 'flight numbers seen on other days are used' : o.prevEnd ? 'the plan starts from the day before' : null; }
  function* main(o) {
    phase = 'routes'; if (!router) { yield 'router'; router = makeRouter(taxigraph, { table: routes, stands, slim: true }); yield; }
    const no = why(o); if (no) note('no day file: ' + no); else if (yield* fromFile(o)) return;
    if (!U.worker) note('no worker: switched off'); else if (yield* fromWorker(o)) return; else note('no worker: ' + bad);
    yield* onMain(o);
  }
  function* fromFile(o) {
    phase = 'file'; const F = { text: null, ok: false, err: null }; const ac = typeof AbortController !== 'undefined' ? new AbortController() : null; const my = run, own = ownCode(); let tick = now(); idle = 0;
    const timer = setInterval(() => { const q = now(); idle += Math.min(q - tick, 500); tick = q; if (my === run && idle < CLIENT.fileMs) return; clearInterval(timer); F.err = F.err || 'it did not arrive in time'; if (ac) ac.abort(); if (my === run) wake(); }, 250);   // (a day that is no longer wanted ends its request)
    Promise.resolve().then(() => getText(dayUrl(o.day), ac ? { signal: ac.signal } : undefined)).then(t => { F.text = t; idle = 0; return own.done; }).then(() => { F.err = F.err || own.err; F.ok = !F.err; }, (e) => { F.err = F.err || String((e && e.message) || e); }).then(() => { clearInterval(timer); if (my === run) wake(); });
    fingerprint(inputs); fingerprint(gateTimes); yield; fingerprint(stands); yield; fingerprint(routes); yield; graphPrint(taxigraph); yield;
    while (!F.ok && !F.err) yield WAIT; clearInterval(timer); if (!F.ok) { note('day file not used: ' + F.err); return false; }
    const want = { day: o.day, inputs, stands, gateTimes, rule: o.rule, planOpts: o.planOpts }; planKey(want); const f = openDay(F.text, want); F.text = null; if (!f.ok) { note('day file not used: ' + f.reason); return false; } yield;
    plan = f.plan; const s = makeSim(true); yield; const r = s.importDay(f.batch, f.key); if (!r.ok) { plan = null; note('day file not used: ' + r.reason); return false; }
    sim = s; source = 'file'; T.source = now(); closeWorker(); day0(); return true;
  }
  function* fromWorker(o) {
    if (!openWorker()) return false; source = 'worker'; phase = 'plan'; const w = W; w.sent = { t: target, until }; w.asked.clear(); post({ type: 'load', run, ...o, params, t: target, until });
    for (;;) {
      if (W !== w) { source = null; if (w.asked.size && sim && adopt(spec.reports)) yield; return false; }   // (reports it has not answered: what is here goes on with them, or is no longer right)
      if (sim && sim.covered().done && !w.asked.size) { closeWorker(); say('the whole day is here: worker closed'); return true; }   // (its memory, 60-100 MB, goes with it)
      const m = w.inbox.shift(); if (!m) { yield WAIT; continue; }
      if (m.type === 'error') { lose(w, 'the worker failed: ' + m.message); continue; }
      if (m.type === 'data') { w.prints = m.prints; const own = ownCode(); while (!own.ok && !own.err && W === w) yield WAIT; if (W !== w) continue; if (own.err) { lose(w, own.err); continue; } const mine = { code: codePrint }; mine.inputs = () => fingerprint(inputs); mine.stands = () => fingerprint(stands); mine.routes = () => fingerprint(routes); mine.gates = () => fingerprint(gateTimes); mine.graph = () => graphPrint(taxigraph); let d = null; for (const k in mine) { if (mine[k]() !== m.prints[k]) d = d || k; yield; } if (d) lose(w, `the worker has other data than the page (${d})`); continue; }
      if (m.run !== run) continue;
      if (m.type === 'plan') { plan = decodePlan(m.plan, inputs); yield; sim = makeSim(true); phase = 'commit'; day0(); }
      else if (m.type === 'batch' && sim) {
        const r = sim.importDay(m.batch), again = m.batch.seq === 0; if (r.ok) { if (r.reset) resetSeen(); if (again) w.again = false; T.source = T.source || now(); }
        else if (again) { lose(w, 'its batches do not fit: ' + r.reason); continue; }
        else if (!w.again) { w.again = true; note('batch refused, all asked for again: ' + r.reason); post({ type: 'resend', run }); }   // (else: sent before it has read that)
      } else if (m.type === 'reports' && sim) { const L = w.asked.get(m.id); w.asked.delete(m.id); if (L) adopt(L); }
      yield;
    }
  }
  const resetSeen = () => { first = null; tPlay = null; seenTo = null; T.start = now(); emit({ kind: 'reset' }); };
  /** new reports for what is here. true, and told as a reset: something this side has called final may change, because the past of the decisions does or because a new switch comes before the latest instant that was asked for (live: after the loss of a worker this thread is not as far yet as that was) */
  const adopt = (L) => { let r = false; for (const s of [sim, live]) if (s && s.setReports(L).reset) r = true; if (!r && (seenTo == null || at(seenTo))) return false; resetSeen(); return true; };
  function* onMain(o) {   // (what a worker or a file has covered so far stays in use until this Sim is as far)
    phase = 'plan'; if (!sim) source = 'main'; if (!plan) { yield; plan = buildDayPlan({ day: o.day, inputs, stands, overlay: o.overlay || null, notams: inputs.notams, gateTimes, prevEnd: o.prevEnd || null, opts: { ...(o.rule ? { rule: o.rule } : {}), ...(o.planOpts || {}) } }); yield; }
    const s = makeSim(false); live = s; phase = 'commit'; if (!sim) { sim = s; live = null; day0(); } source = 'main'; T.source = now();
    for (;;) {
      const goal = target != null && !covers(s, target) ? target : until != null && !covers(s, until) ? until : null;
      if (live && covers(s, Math.max(target ?? -Infinity, Math.min(sim.covered().to - 1, until ?? Infinity)))) { sim = s; live = null; }
      if (goal == null) { yield WAIT; continue; } s.commitUntil(goal, Math.max(1, left())); yield;
    }
  }

  // ---------------------------------------------------------------------------------------------- slices
  const isJump = (t) => tPlay == null || Math.abs(t - tPlay) > CLIENT.jumpMs;
  const missing = () => { const s = at(target); return s && isJump(target) && s.unprepared(target) > 0 ? s : null; };
  /** the wanted instant is not there yet */
  const urgent = () => !error && target != null && (!at(target) || !!missing() || first == null);
  let waiting = false;
  /** what is to be done next on this thread: the aircraft at the wanted instant, the day itself, aircraft already known to be on the move then, movements that start soon; null: nothing now */
  function todo() {
    if (error || !spec) return null; const s = target != null ? at(target) : null; if (s && missing()) return 'target'; if (s && first == null) return 'first'; if (job && !waiting) return 'job';
    if (!s && sim && target != null && sim.unprepared(target) > 0) return 'early'; if (s && until != null) { const b = Math.min(CLIENT.aheadMs, s.covered().to - target - 1); if (b > 0 && s.unprepared(target, b)) return 'ahead'; } return null;
  }
  /** works on this thread for about `ms`; true while there is more to do now. (One piece can take longer: a router 25-40 ms, a route 2-15 ms) */
  function step(ms) {
    if (error || !spec) return false; const a = now(), my = run; left = () => ms - (now() - a);
    const piece = (name, f) => { const p = now(); const r = f(); const d = now() - p; if (d > N.maxSliceMs) { N.maxSliceMs = d; N.longest = name; } if (d > 20) N.over20++; if (d > 50) N.over50++; return r; };
    try {
      for (let k = todo(); k && my === run; k = left() > 0 ? todo() : null) {
        if (k === 'target') piece('aircraft on the move', () => at(target).prepare(target, 0, Math.max(0.01, left())));
        else if (k === 'first') { first = target; tPlay = target; final(target); T.first = now(); emit({ kind: 'ready', t: target, source }); }
        else if (k === 'job') { const r = piece(phase, () => job.next()); if (my !== run) break; if (r.done) job = null; else if (r.value === WAIT) waiting = true; }
        else if (k === 'early') piece('aircraft on the move', () => sim.prepare(target, 0, Math.max(0.01, left())));   // (while the last decisions are still made elsewhere)
        else { const s = at(target), n = s.unprepared(target, CLIENT.aheadMs); if (piece('aircraft that move soon', () => s.prepare(target, Math.min(CLIENT.aheadMs, s.covered().to - target - 1), Math.max(0.01, left()))) >= n) break; }
      }
    } catch (e) { error = e; job = null; closeWorker(); console.error('[sim]', e); emit({ kind: 'error', error: e }); return false; }
    N.slices++; N.workMs += now() - a; if (my === run) { const s = target != null && at(target); phase = s ? 'ready' : job && !waiting ? phase : sim ? 'commit' : phase; } return todo() !== null;
  }
  let running = false, timer = null, gen = 0, frameMs = 16; const slice = (ms, share) => Math.max(ms, Math.min(CLIENT.maxMs, share * frameMs));
  const ch = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null; if (ch) { ch.port1.onmessage = (e) => { if (e.data === gen) turn(); }; if (ch.port1.unref) ch.port1.unref(); }
  function next(more) { if (!running) return; if (!more) { running = false; return; } if (urgent()) { if (ch) ch.port2.postMessage(gen); else timer = setTimeout(turn, 0); } else timer = setTimeout(turn, CLIENT.idleGapMs); }
  function turn() { timer = null; if (!running) return; next(step(!urgent() ? slice(CLIENT.idleMs, CLIENT.share) : source === 'main' && !at(target) ? slice(CLIENT.urgentMs, CLIENT.share) : slice(CLIENT.firstMs, CLIENT.firstShare))); }
  function start() { if (running || error) return; running = true; next(true); }
  /** a message, a download or a new wish: go on */
  function wake() { waiting = false; if (timer && urgent()) { clearTimeout(timer); timer = null; running = false; } start(); }

  if ((U.file && days.size) || U.worker) ownCode();
  const S = (t) => { const s = final(t); if (!s) throw new RangeError(`the simulation at ${new Date(t).toISOString()} is not ready`); return s; };
  /** the Sim that knows the instant t, or null; what the caller is told or shown is remembered */
  const final = (t) => { const s = at(t); if (s && (seenTo == null || t > seenTo)) seenTo = t; return s; };
  const api = {
    get sim() { return sim; }, get plan() { return plan; }, get day() { return spec ? spec.day : null; }, get overlay() { return spec ? spec.overlay || null : null; }, get error() { return error; }, get source() { return source; },
    load(o) {
      run++; gen++; running = false; if (timer) clearTimeout(timer); timer = null; waiting = false; spec = { ...o }; plan = sim = live = null; source = null; error = null; first = tPlay = seenTo = null; notes = [];
      target = o.t; until = o.until ?? o.t; for (const k in T) delete T[k]; T.start = now(); Object.assign(N, { slices: 0, workMs: 0, maxSliceMs: 0, over20: 0, over50: 0, longest: '' }); if (W) { W.inbox = W.inbox.filter(m => m.type === 'data' || m.type === 'error'); post({ type: 'stop' }); }
      const { t, until: u, ...c } = spec; job = main(c); start();
    },
    want(t, u = null) { target = t; if (u != null) until = u; if (error || !spec) return; if (!isJump(t)) tPlay = covers(sim, t) || covers(live, t) ? t : tPlay; sendWant(); if (waiting && source === 'main') waiting = false; if (!running) start(); },
    /** the state at t is decided and will not change */
    covered: (t) => !!final(t), pending: (t) => (at(t) ? 0 : sim ? sim._sched().pendingAt(t) : 1),
    ready(t) { const s = final(t); if (!s) return false; if (!isJump(t)) return true; if (s.unprepared(t) > 0) return false; tPlay = t; return true; },
    stateAt(t) { const r = S(t).stateAt(t); tPlay = t; return r; }, events: (a, b) => S(b).events(a, b), runway: (t) => (sim ? sim.runway(t) : null),
    record: (id) => (sim ? sim.record(id) : null), movement: (id) => (sim ? sim.movement(id) : null), hashes: () => (sim ? sim.hashes() : null), stats: () => (sim ? sim.stats() : null),
    /** new METARs: {reset, pending}. reset: something already called final changes and is decided again, also told as onChange({kind: 'reset'}). pending: the worker answers first, only the event tells then */
    setReports(list) {
      if (!spec) return { reset: false }; spec.reports = list; const over = (had) => { api.load({ ...spec, t: target, until }); if (had) emit({ kind: 'reset' }); return { reset: had }; };
      if (!sim || error) return over(first != null);
      if (source === 'worker' && W && (W.asked.size || !sim.covered().done)) { const id = (W.n = (W.n || 0) + 1); W.asked.set(id, list); post({ type: 'reports', run, id, list }); return { reset: false, pending: true }; }
      if (source === 'main' || !sim.covered().done) { const reset = adopt(list); wake(); return { reset }; }
      const was = sim.key().reports; sim.setReports(list); return sim.key().reports === was ? { reset: false } : over(true);   // (a finished day is decided again only when its runway directions change)
    },
    progress() {
      if (error) return { phase: 'error', frac: 0, done: 0, total: 0, day: api.day, text: 'The simulation of this day failed: ' + String(error.message || error).slice(0, 120) }; if (!spec) return { phase: 'idle', frac: 0, done: 0, total: 0, day: null, text: '' };
      const s = live || sim; const done = s ? s.hashes().n : 0, total = s && target != null ? done + s._sched().pendingAt(target) : 0; const ok = target != null && at(target) && !missing();
      return { phase: ok ? 'ready' : phase, frac: ok ? 1 : total ? Math.min(0.98, 0.05 + 0.93 * done / total) : phase === 'plan' ? 0.02 : 0.04, done, total, day: api.day, text: 'Preparing the day' };
    },
    /** the time between two frames (ms): slices grow with it, at once when frames get slow */
    pace(ms) { frameMs += (Math.min(2000, ms) - frameMs) * (ms > frameMs ? 0.6 : 0.2); }, step, urgent, SIM,
    info: () => ({ day: api.day, source, phase, notes: notes.slice(), target, until, coveredTo: sim ? sim.covered().to : null, worker: !!W, workerFailed: bad, ms: { source: T.source ? Math.round(T.source - T.start) : null, first: T.first ? Math.round(T.first - T.start) : null }, slices: { ...N, workMs: Math.round(N.workMs), maxSliceMs: Math.round(N.maxSliceMs * 10) / 10 } }),
    /** forgets the day; the worker stays for the next one. dispose() ends it too */
    stop() { run++; gen++; running = false; if (timer) clearTimeout(timer); timer = null; job = null; spec = null; sim = live = null; plan = null; if (W) post({ type: 'stop' }); }, dispose() { api.stop(); closeWorker(); if (ch) ch.port1.close(); },
  };
  return api;
}
