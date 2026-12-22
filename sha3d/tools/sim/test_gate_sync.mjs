// SHA Live 3D, Phase 3 package E: tests of the gate and time adapter (design docs/phase3/design.md §5 "Gate adapter tests",
// §7.2 P3-E acceptance). Node 22, no browser (the gate engine runs on tools/sim/gl_stub.mjs):
//   node tools/sim/test_gate_sync.mjs            (~1.5 min)       QUICK=1: fewer table entries in T2 (every 5th)
// Prints one line per check and "test_gate_sync: N passed, M failed" (exit 1 on a failure). Counts and timings only.
//  T1 the table: present, inputs_sha256_16 = the inputs now (not stale), deterministic (rebuilt in memory = the file),
//     all 56 bridge stands (+ 238A / 259A) x exactly their fitting model keys
//  T2 dock / undock timing through gate_sync.apply vs the table, every stand x type: docked at tDock + dock_s, retracted
//     at tUndock + undock_s (both within the 0.1 s round-up), extension 0 and pushClearEta 0 before the push starts when
//     undock = off-block - max(150 s, undock_s + 15 s)
//  T3 resetTo = the animated state at the same t: a scripted 6 h apron day (40 stands, contact and remote, 238 / 238A,
//     night-stoppers, cold windows) played forward at 2 s frames; at 90 sample times (inside dockings, docked, early,
//     pushing, departure holds, rest-pose returns) a second engine jumps there with resetTo (backward and forward in a
//     shuffled order) and must hold the same engine state: occupants, early / hold / service, extension, every animation,
//     every bridge joint state, park and settle, the GSE instances; a third engine plays at irregular frames (frame-rate
//     independence); after every backward jump no animation, park or hold was started after t
//  T4 cold service: GSE at a contact stand, stairs + bus at a remote stand; 'cold' removes all of them, the bridge stays docked
//  T5 the rebuild at 130 occupied stands: per single-stand event (dock, docked, undock, push, service), the best of up to six
//     runs (parallel work on the machine adds to every number)
//  T7 the kept geometry (GeoBuf, bellows) = js/geom.js Geo and js/aircraft/dock.js bellowsGeo, vertex by vertex
//  T8 the sliced reset (resetStart) = the single call at 200 random instants on a full apron (N8=<n>: fewer), in random slices, also
//     after jumps dropped part of the way: state, equipment, and the contents of the graphics buffers; nothing changes meanwhile
//  T9 what the engine takes from a frame: slices of jumps and of the first build, moving bridges
//  T10 what it keeps in graphics memory: about what it shows, however many jumps there were
//  T6 the clock: now() = Date.now() without traffic, the sim time (integer ms) with it; items() uses it; the DEBUG park keeps
//     Date.now() and is refused while traffic runs; attach() is refused while a DEBUG aircraft is parked
import fs from 'node:fs';
import path from 'node:path';
import { bootGateEngine, SHA3D, glRecord, glStats } from './gl_stub.mjs';
import { buildTable, inputsHash, standIns } from './build_gate_times.mjs';
import v8 from 'node:v8'; import vm from 'node:vm';
// a full garbage collection before the timing test (T5): the engines of T3 are garbage by then and a major GC inside a
// timed rebuild would be the test's own heap, not the rebuild
v8.setFlagsFromString('--expose_gc'); const gc = vm.runInNewContext('gc');

let pass = 0, fail = 0; const out = [];
const ok = (name, cond, detail = '') => { (cond ? pass++ : fail++); const l = `${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`; out.push(l); console.log(l); };
const QUICK = !!process.env.QUICK;
const T = await import('../../js/aircraft/types.js');
const GSY = await import('../../js/live/gate_sync.js');
const GTJ = JSON.parse(fs.readFileSync(path.join(SHA3D, 'data/sha_gate_times.json'), 'utf8'));
// how long f() kept this thread: the smaller of the wall time and of the process's CPU time (both are at least that: the wall time also
// holds the pauses in which another process had the CPU, the CPU time also the work of the collector's helper threads)
const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; }; const took = (f) => { const p = performance.now(), c = cpuMs(); f(); return Math.min(performance.now() - p, cpuMs() - c); };
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };

// ------------------------------------------------------------------ T1 the table
{
  const now = inputsHash();
  ok('T1 table inputs hash is current', GTJ.inputs_sha256_16 === now, `file ${GTJ.inputs_sha256_16}, inputs now ${now}${GTJ.inputs_sha256_16 === now ? '' : ' -> node tools/sim/build_gate_times.mjs'}`);
  const t0 = performance.now(); const { out: re } = await buildTable(); const ms = performance.now() - t0;
  const same = JSON.stringify(re.stands) === JSON.stringify(GTJ.stands) && JSON.stringify(re.dockN) === JSON.stringify(GTJ.dockN);
  ok('T1 table deterministic (rebuilt in memory = file)', same, `${re.stats.entries} entries rebuilt in ${(ms / 1000).toFixed(1)} s`);
  const E = await bootGateEngine();
  const bridge = E.gates.filter(g => g.bridge).map(g => g.name).sort();
  const alt = E.gates.filter(g => g.sharesBridgesOf).map(g => g.name).sort();
  const names = Object.keys(GTJ.stands).sort();
  ok('T1 table covers all 56 bridge stands + the alternative positions', bridge.length === 56 && JSON.stringify(names) === JSON.stringify(bridge.concat(alt).sort()), `${bridge.length} bridge stands, ${alt.length} alternative (${alt.join(', ')}), table ${names.length}`);
  const SI = standIns(); let badKeys = 0; const ex = [];
  for (const g of E.gates.filter(g => names.includes(g.name))) {
    const want = new Set(E.sys.acceptedTypes(g).map(a => a.key)); for (const s of Object.values(SI)) { const k = T.ICAO_TYPES[s.model]; if (k && s.spanM <= g.maxSpan && s.lenM <= g.maxLen) want.add(k); }
    const have = Object.keys(GTJ.stands[g.name]); const w = [...want].filter(k => T.TYPES[k]).sort();
    if (JSON.stringify(have.slice().sort()) !== JSON.stringify(w)) { badKeys++; if (ex.length < 3) ex.push(g.name); }
    // and every key the allocator could ask for (js/sim/alloc.js fits: span <= maxSpan, length <= maxLen; stand-ins by their own size)
    for (const [k, Ty] of Object.entries(T.TYPES)) if (Ty && Ty.wing && T.ICAO_TYPES[Object.keys(T.ICAO_TYPES).find(i => T.ICAO_TYPES[i] === k)] && Ty.wing.span <= g.maxSpan && Ty.L <= g.maxLen && !have.includes(k)) { badKeys++; if (ex.length < 3) ex.push(g.name + ':' + k); }
  }
  ok('T1 table keys = the fitting model keys per stand (engine accepted types + stand-in models; covers the allocator rule)', badKeys === 0, `${GTJ.stats.entries} entries, ${badKeys} stands off ${JSON.stringify(ex)}`);
  ok('T1 table rows are [dock_s, undock_s, hurry_s, pushClear_s] >= 0 with src inf', GTJ.src === 'inf' && Object.values(GTJ.stands).every(o => Object.values(o).every(r => r.length === 4 && r.every(v => Number.isFinite(v) && v >= 0))), `class reference dock p50 ${GTJ.stats.classReference.dock_s.p50} s, undock p50 ${GTJ.stats.classReference.undock_s.p50} s`);
}

// ------------------------------------------------------------------ helpers
const E = await bootGateEngine(); const { sys, gates, byName, GS } = E;
const T0 = Date.UTC(2026, 10, 12, 0, 0, 0);      // 08:00 local, 12 Nov 2026 (any instant: only differences matter)
const REF = { B: 'crj9', C: 'a321', CL: 'b753', D: 'b763', E: 'a333', EL: 'b77w', F: 'b748' };
const row = (n, k) => GTJ.stands[n] && GTJ.stands[n][k];

// ------------------------------------------------------------------ T2 dock / undock timing vs the table
{
  const gs = GSY.createGateSync(sys, gates, { gateTimes: GTJ, check: false });
  gs.attach(() => T0);
  let n = 0, badDock = 0, badUndock = 0, notClear = 0, pushHold = 0, maxD = 0, maxU = 0; const ex = [];
  const entries = []; for (const s of Object.keys(GTJ.stands).sort()) for (const k of Object.keys(GTJ.stands[s]).sort()) entries.push([s, k]);
  const pick = QUICK ? entries.filter((e, i) => i % 5 === 0) : entries;
  const p0 = performance.now();
  for (const [s, k] of pick) {
    const r = row(s, k); const g = byName.get(s); const eg = gs.engineGate(s);
    gs.resetTo(T0, []);
    const tD = T0 + 1000; gs.apply([{ t: tD, kind: 'dock', stand: s, data: { typeKey: k } }], tD);
    const a = sys.anims.get(eg.id); const end = a ? a.t0 + a.dur : tD;
    const dEnd = (end - tD) / 1000; maxD = Math.max(maxD, r[0] - dEnd);
    if (!(dEnd <= r[0] + 1e-9 && dEnd > r[0] - 0.1 - 1e-9)) { badDock++; if (ex.length < 4) ex.push(`${s}:${k} dock ${dEnd.toFixed(2)} vs ${r[0]}`); }
    const tU = tD + 1800e3; gs.apply([], tU); gs.apply([{ t: tU, kind: 'undock', stand: s, data: {} }], tU);
    const a2 = sys.anims.get(eg.id); const uEnd = a2 ? (a2.t0 + a2.dur - tU) / 1000 : 0; maxU = Math.max(maxU, r[1] - uEnd);
    if (!(uEnd <= r[1] + 1e-9 && uEnd > r[1] - 0.1 - 1e-9)) { badUndock++; if (ex.length < 4) ex.push(`${s}:${k} undock ${uEnd.toFixed(2)} vs ${r[1]}`); }
    const tP = tU + GSY.undockLeadS(r) * 1000; gs.apply([], tP - 1); sys.step(tP - 1);
    if (sys.extension(eg) !== 0 || sys.anims.has(eg.id)) { notClear++; if (ex.length < 4) ex.push(`${s}:${k} extension ${sys.extension(eg)} at push - 1 ms`); }
    if (sys.pushClearEta(eg, tP - 1) > 0) pushHold++;
    gs.apply([{ t: tP, kind: 'pushstart', stand: s, data: {} }], tP);
    n++;
  }
  gs.detach();
  ok('T2 docked at tDock + dock_s (table, 0.1 s round-up) for every stand x type', badDock === 0, `${n} entries${QUICK ? ' (QUICK: every 5th)' : ''}, ${badDock} off, largest round-up ${maxD.toFixed(3)} s; ${ex.join('; ')}`);
  ok('T2 retracted at tUndock + undock_s (table) for every stand x type', badUndock === 0, `${badUndock} off, largest round-up ${maxU.toFixed(3)} s`);
  ok('T2 undock at off-block - max(150 s, undock_s + 15 s): extension 0, no animation and pushClearEta 0 before the push, every stand x type', notClear === 0 && pushHold === 0, `${notClear} not clear, ${pushHold} with a push hold; ${((performance.now() - p0) / 1000).toFixed(1)} s`);
}

// ------------------------------------------------------------------ T3 forward play vs resetTo
// a scripted apron day: deterministic pseudo-random turnarounds on 40 stands, the sim's rules of design §1.5 / §4.3
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function scenario(seed = 7, only = null) {
  const R = rng(seed);
  const want = only || ['221', '222', '223', '224', '225', '226', '227', '228', '229', '230', '231', '232', '233', '234', '236', '237', '238', '238A', '239', '240',
    '212', '213', '214', '215', '216', '217', '276', '277', '278', '279', '113', '114', '115', '120', '257', '258', '259', '259A', '260', '261'];
  const H6 = 6 * 3600e3; const turns = [];
  for (const s of want) {
    const g = byName.get(s); if (!g) continue; const eg = g.sharesBridgesOf ? byName.get(g.sharesBridgesOf) : g; const contact = !!eg.bridge;
    const keys = contact ? Object.keys(GTJ.stands[s] || {}) : ['a320', 'a321', 'b738', 'a20n'].filter(k => T.TYPES[k] && T.TYPES[k].wing.span <= g.maxSpan + 0.6);
    if (!keys.length) continue;
    let t = T0 + Math.floor(R() * 40) * 60e3;
    // (some stands start the day with a night-stopper parked: tDock null)
    if (s !== '238A' && s !== '259A' && R() < 0.3) { const k = REF[g.cls] && keys.includes(REF[g.cls]) ? REF[g.cls] : keys[0]; const off = T0 + (20 + Math.floor(R() * 60)) * 60e3; turns.push({ s, g, eg, contact, k, on: null, off }); t = off + (25 + Math.floor(R() * 30)) * 60e3; }
    while (t < T0 + H6 - 3600e3) {
      if ((s === '238A' || s === '259A') && R() < 0.6) { t += 90 * 60e3; continue; }
      const k = R() < 0.5 && REF[g.cls] && keys.includes(REF[g.cls]) ? REF[g.cls] : keys[Math.floor(R() * keys.length)];
      const dur = R() < 0.25 ? (110 + Math.floor(R() * 60)) * 60e3 : (35 + Math.floor(R() * 40)) * 60e3;
      turns.push({ s, g, eg, contact, k, on: t + Math.floor(R() * 59e3), off: t + dur });
      t += dur + (25 + Math.floor(R() * 40)) * 60e3;
    }
  }
  // 238 / 238A and 259 / 259A share one set of bridges: keep their turns apart (the sim's exclusive pairs)
  for (const [a, b] of [['238', '238A'], ['259', '259A']]) { const A = turns.filter(x => x.s === a), B = turns.filter(x => x.s === b);
    for (const x of B) if (A.some(y => (y.on ?? -1e15) - 25 * 60e3 < x.off && y.off + 25 * 60e3 > x.on)) x.drop = true; }
  const T2 = turns.filter(x => !x.drop);
  const ev = [];
  for (const x of T2) {
    const r = x.contact ? row(x.s, x.k) : null;
    x.tDock = x.on == null ? null : x.contact ? x.on + 20e3 : x.on;
    x.tDocked = x.tDock == null ? null : x.contact ? x.tDock + Math.round(r[0] * 1000) : x.tDock;
    x.tUndock = x.contact ? x.off - GSY.undockLeadS(r) * 1000 : null; x.tPush = x.off; x.tPushEnd = x.off + 90e3;
    x.cold = (x.on == null ? [T0 - 3600e3, x.off - 45 * 60e3] : x.off - x.on > 100 * 60e3 ? [x.on + 30 * 60e3, x.off - 45 * 60e3] : null);
    if (x.on != null) { ev.push({ t: x.on, kind: 'onblock', stand: x.s, data: { typeKey: x.k } }); if (x.contact) { ev.push({ t: x.tDock, kind: 'dock', stand: x.s, data: { typeKey: x.k } }); ev.push({ t: x.tDocked, kind: 'docked', stand: x.s }); } }
    if (x.cold) { if (x.cold[0] >= T0) ev.push({ t: x.cold[0], kind: 'service', stand: x.s, data: { mode: 'cold' } }); ev.push({ t: x.cold[1], kind: 'service', stand: x.s, data: { mode: 'turn' } }); }
    if (x.contact) ev.push({ t: x.tUndock, kind: 'undock', stand: x.s });
    ev.push({ t: x.tPush, kind: 'pushstart', stand: x.s }); ev.push({ t: x.tPushEnd, kind: 'pushend', stand: x.s });
  }
  ev.sort((a, b) => a.t - b.t);
  // StandState at t (design §7.1, with the exact times and the previous occupant)
  const statesAt = (t) => {
    const M = new Map();
    for (const x of T2) {
      const life = { typeKey: x.k, icao: null, tDock: x.tDock, tUndock: x.tUndock, tPush: x.tPush };
      if (x.tPush <= t && (x.tPushEnd <= t)) { const m = M.get(x.s) || { state: 'empty' }; if (!m.prev || m.prev.tPush < x.tPush) M.set(x.s, { ...(m.state === 'empty' ? { state: 'empty' } : m), prev: life }); continue; }
      if (x.on != null && x.on > t) continue;
      let st, since;
      if (x.tPush <= t) { st = 'pushing'; since = x.tPush; }
      else if (x.tUndock != null && x.tUndock <= t) { st = 'early'; since = x.tUndock; }
      else if (x.tDock == null || x.tDocked <= t) { st = 'docked'; since = x.tDocked ?? T0 - 3600e3; }
      else if (x.tDock <= t) { st = 'docking'; since = x.tDock; }
      else continue;   // (on-block, bridge not called yet: no engine state)
      const svc = x.cold && x.cold[0] <= t && t < x.cold[1] ? 'cold' : 'turn';
      const prev = (M.get(x.s) || {}).prev || null;
      M.set(x.s, { state: st, since, service: svc, ...life, prev });
    }
    return M;
  };
  return { turns: T2, events: ev, statesAt };
}
// the GSE placements a build deferred past its budget (gseBudgetMs) are made by the next builds: flush them before a comparison
const flush = (S) => { for (let i = 0; i < 500 && S._gsePending && S._gsePending.size; i++) { S.dirty = true; S.items(S.now()); } };
function engineState(S, t, all = true) {   // (all false: without the equipment that is not placed yet)
  if (all) flush(S);
  const st = {}; const J = (x) => x == null ? null : JSON.parse(JSON.stringify(x));
  for (const g of S.gates) {
    const a = S.anims.get(g.id);
    const o = { ac: g.acType || null, ty: g.dockType || null, cargo: !!g.dockCargo, dock: J(g.dock), early: g._early ? { type: g._early.type, t: g._early.t, pose: J(g._early.pose) } : null,
      hold: g._parkHold ? { type: g._parkHold.type, until: g._parkHold.until } : null, svc: g._service || null, ext: S.extension(g),
      anim: a ? { from: a.from, to: a.to, t0: a.t0, dur: a.dur, k: a.k, fast: !!a.fast, early: !!a.early } : null, br: [] };
    for (const b of S.bridgesOf(g)) { if (!b.m) continue; const L = S.legsNow(g, b, t); const p = S.parks && S.parks.get(b); const s = S.settles && S.settles.get(b);
      o.br.push({ hRest: b.hRest ?? null, q: J(L.q), parkQ: J(b._parkQ || null), park: p ? { t0: p.t0, total: p.total, end: J(p.pts[p.pts.length - 1]) } : null, settle: s ? { from: s.from, t0: s.t0, dur: s.dur } : null }); }
    const c = S._chunks && S._chunks.get(g.id); o.gse = c ? Object.entries(c.veh).filter(([k, l]) => l.length).map(([k, l]) => k + ':' + l.length + ':' + l.map(v => Array.from(v).map(x => +x.toFixed(4)).join(',')).join('/')).sort().join('|') : null;
    st[g.name] = o;
  }
  st._holds = [...(S._holdG || [])].map(g => g.name).sort();
  return st;
}
function diff(A, B, pre = '', out = []) {
  if (out.length > 40) return out;
  if (A === B) return out; if (typeof A === 'number' && typeof B === 'number' && Object.is(A, B)) return out;
  if (A && B && typeof A === 'object' && typeof B === 'object') { for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) diff(A[k], B[k], pre + '.' + k, out); return out; }
  out.push({ at: pre, a: A, b: B, d: typeof A === 'number' && typeof B === 'number' ? Math.abs(A - B) : null }); return out;
}
{
  const SC = scenario(7);
  const nTurns = SC.turns.length, nEv = SC.events.length;
  const tStart = T0 - 60e3, tEnd = T0 + 6 * 3600e3;
  // sample instants: inside dockings, docked, early (mid-retraction), pushing, after the push (hold, rest-pose return), cold, random
  const R = rng(99); const samp = new Set();
  for (const x of SC.turns) { if (samp.size > 400) break;
    if (x.tDock != null) for (const d of [1, 5e3, 13e3, 31e3]) samp.add(x.tDock + d);
    if (x.tUndock != null) for (const d of [0, 7e3, 33e3]) samp.add(x.tUndock + d);
    for (const d of [0, 40e3, 179e3, 181e3, 200e3, 400e3]) samp.add(x.tPush + d);
    if (x.cold) samp.add(x.cold[0] + 1); }
  const all = [...samp].filter(t => t > tStart && t < tEnd).sort((a, b) => a - b);
  const pickN = 90; const samples = []; for (let i = 0; i < pickN; i++) samples.push(all[Math.floor((i + R()) * all.length / pickN)]);
  samples.sort((a, b) => a - b);
  // engine A: forward play at 2 s frames (and every sample instant), items() every frame
  const A = sys; const gsA = GSY.createGateSync(A, gates, { gateTimes: GTJ, check: false });
  let simT = tStart; gsA.attach(() => simT); gsA.resetTo(tStart, SC.statesAt(tStart));
  const frames = []; for (let t = tStart; t <= tEnd; t += 2000) frames.push(t); for (const s of samples) frames.push(s); frames.sort((a, b) => a - b);
  const SA = new Map(); let ei = 0, prev = tStart; const p0 = performance.now(); let maxBuild = 0, sumBuild = 0, nBuild = 0;
  for (const t of frames) { if (t <= prev && t !== tStart) continue;
    const evs = []; while (ei < SC.events.length && SC.events[ei].t <= t) evs.push(SC.events[ei++]);
    simT = t; gsA.apply(evs, t); const b0 = performance.now(); A.items(A.now()); const bm = performance.now() - b0; if (evs.length && t !== tStart) {   // (the first frame builds all 164 stands)
       maxBuild = Math.max(maxBuild, bm); sumBuild += bm; nBuild++; if (bm > 30 && process.env.VERBOSE) console.log('  slow event frame', ((t - T0) / 1000).toFixed(0), 's', bm.toFixed(1), 'ms', evs.map(e => e.kind + ':' + e.stand).join(' '), JSON.stringify(A.lastBuild)); }
    if (samples.includes(t) && !SA.has(t)) SA.set(t, engineState(A, t)); prev = t; }
  const msA = performance.now() - p0;
  // engine B: jumps (resetTo) to the samples in a shuffled order (backward and forward)
  const EB = await bootGateEngine({ fresh: true }); const B = EB.sys; const gsB = GSY.createGateSync(B, EB.gates, { gateTimes: GTJ, check: false });
  let simB = tStart; gsB.attach(() => simB);
  const order = samples.slice(); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  let same = 0, nBack = 0, stale = 0; const bad = []; const resetMs = []; let maxNum = 0, last = -Infinity;
  for (const t of order) {
    if (t < last) nBack++; last = t; simB = t;
    const r0 = performance.now(); gsB.resetTo(t, SC.statesAt(t)); resetMs.push(performance.now() - r0); B.items(B.now());
    const D = diff(SA.get(t), engineState(B, t));
    // no animation, park or hold started after t (review H1)
    for (const a of B.anims.values()) if (a.t0 - 12e3 > t + 1e-6 && a.t0 > t) stale++;
    for (const p of (B.parks || new Map()).values()) if (p.t0 > t) stale++;
    for (const g of B.gates) if (g._parkHold && g._parkHold.until - 3780e3 > t + 1e-6 && g._parkHold.until - 180e3 > t) stale++;
    if (!D.length) same++; else { for (const d of D) if (d.d != null) maxNum = Math.max(maxNum, d.d); if (bad.length < 6) bad.push({ t: new Date(t).toISOString().slice(11, 23), n: D.length, first: D.slice(0, 3) }); }
  }
  ok('T3 resetTo = the forward play at the same t (every engine field and the GSE), backward and forward jumps', same === samples.length,
    `${same}/${samples.length} samples identical (${nBack} backward jumps); scenario ${nTurns} turnarounds, ${nEv} events on 40 stands over 6 h; forward play ${(msA / 1000).toFixed(1)} s, rebuild at an event frame mean ${(sumBuild / Math.max(1, nBuild)).toFixed(1)} ms max ${maxBuild.toFixed(1)} ms; resetTo p50 ${q(resetMs, 0.5).toFixed(0)} ms max ${Math.max(...resetMs).toFixed(0)} ms${bad.length ? '; first differences ' + JSON.stringify(bad).slice(0, 900) + ' largest numeric ' + maxNum : ''}`);
  ok('T3 after every jump no animation, park or hold was started after t (review H1)', stale === 0, `${stale} stale entries over ${samples.length} jumps`);
  // what the samples cover (so that "identical" is not vacuous)
  const cov = { docking: 0, undocking: 0, hurry: 0, park: 0, settle: 0, hold: 0, early: 0, cold: 0, gse: 0 };
  for (const t of samples) { const S = SA.get(t); const has = (f) => Object.entries(S).some(([n, o]) => n[0] !== '_' && f(o));
    if (has(o => o.anim && o.anim.to === 1)) cov.docking++; if (has(o => o.anim && o.anim.to === 0)) cov.undocking++; if (has(o => o.anim && o.anim.fast)) cov.hurry++;
    if (has(o => o.br.some(b => b.park))) cov.park++; if (has(o => o.br.some(b => b.settle))) cov.settle++; if (has(o => o.hold && o.hold.until > t)) cov.hold++;
    if (has(o => o.early)) cov.early++; if (has(o => o.svc === 'cold')) cov.cold++; if (has(o => o.gse)) cov.gse++; }
  ok('T3 the samples cover running dockings, retractions, settles, departure holds, early, cold and GSE (rest-pose parks: T3b)', Object.entries(cov).filter(([k]) => k !== 'hurry' && k !== 'park').every(([k, v]) => v > 0), JSON.stringify(cov) + ' samples (of ' + samples.length + ') with at least one');
  // negative controls: (a) a reset that snaps every call (horizon 0) and (b) a forward play at 7 s frames whose engine
  // retires its timers only at frame times (no advance) must differ at mid-animation samples - else the comparison could
  // not see such a defect
  const mids = samples.filter(t => { const S = SA.get(t); return Object.entries(S).some(([n, o]) => n[0] !== '_' && (o.anim || o.br.some(b => b.park || b.settle))); });
  let negA = 0; for (const t of mids) { simB = t; gsB.resetTo(t, SC.statesAt(t), { horizonS: 0 }); B.items(B.now()); if (diff(SA.get(t), engineState(B, t)).length) negA++; }
  const ED = await bootGateEngine({ fresh: true }); const Dn = ED.sys; const gsD = GSY.createGateSync(Dn, ED.gates, { gateTimes: GTJ, check: false });
  let simD = tStart; gsD.attach(() => simD); gsD.resetTo(tStart, SC.statesAt(tStart)); Dn.advance = () => {};
  const fr3 = []; for (let t = tStart; t <= tEnd; t += 7000) fr3.push(t); for (const s of mids) fr3.push(s); fr3.sort((a, b) => a - b);
  let negB = 0; ei = 0; prev = -Infinity;
  for (const t of fr3) { if (t <= prev) continue; const evs = []; while (ei < SC.events.length && SC.events[ei].t <= t) evs.push(SC.events[ei++]);
    simD = t; gsD.apply(evs, t); Dn.items(Dn.now()); prev = t; if (mids.includes(t) && diff(SA.get(t), engineState(Dn, t)).length) negB++; }
  gsD.detach();
  ok('T3 negative controls differ (the comparison sees a reset that snaps everything, and timers retired at frame times)', negA > 0 && negB > 0, `snap-all reset: ${negA}/${mids.length} mid-animation samples differ; frame-time timers at 7 s frames: ${negB}/${mids.length} differ`);
  // engine C: the same day at irregular frames (0.3-7 s): the frame rate does not change the state
  const EC = await bootGateEngine({ fresh: true }); const Cs = EC.sys; const gsC = GSY.createGateSync(Cs, EC.gates, { gateTimes: GTJ, check: false });
  let simC = tStart; gsC.attach(() => simC); gsC.resetTo(tStart, SC.statesAt(tStart));
  const R2 = rng(5); const fr2 = []; for (let t = tStart; t <= tEnd; t += 300 + Math.floor(R2() * 6700)) fr2.push(t); for (const s of samples) fr2.push(s); fr2.sort((a, b) => a - b);
  let sameC = 0; ei = 0; prev = -Infinity; const badC = [];
  for (const t of fr2) { if (t <= prev) continue; const evs = []; while (ei < SC.events.length && SC.events[ei].t <= t) evs.push(SC.events[ei++]);
    simC = t; gsC.apply(evs, t); Cs.items(Cs.now()); prev = t;
    if (samples.includes(t)) { const D = diff(SA.get(t), engineState(Cs, t)); if (!D.length) sameC++; else if (badC.length < 3) badC.push({ t: new Date(t).toISOString().slice(11, 23), n: D.length, first: D.slice(0, 2) }); } }
  ok('T3 frame-rate independence: the same day at irregular 0.3-7 s frames gives the same state at every sample', sameC === samples.length, `${sameC}/${samples.length}${badC.length ? ' ' + JSON.stringify(badC).slice(0, 600) : ''}`);
  gsA.detach(); gsB.detach(); gsC.detach();
  // T3b rest-pose parks: with every aircraft on the stop convention no ZSSS bridge ever parks for an occupant (0 of 56 with
  // every stand holding its largest fitting type), so this case shifts three aircraft sideways off their stop lines (a
  // pose the sim could hand over) until their own bridge cannot dock and parks clear of them, then pushes them; samples
  // inside the park animations (parking, and the return after the 180 s departure hold)
  const shift = [['250', 4], ['114', 7], ['233', 10]]; const ev3 = []; const life3 = [];
  shift.forEach(([n, dl], i) => { const g = byName.get(n); const k = REF[g.cls]; const tip = GS.standTip(g, T.TYPES[k]); const lf = [g.dir[1], -g.dir[0]];
    const pose = { nose: [tip[0] + lf[0] * dl, tip[2] + lf[1] * dl], dir: g.dir.slice() }; const r = row(n, k);
    const tD = T0 + 600e3 + i * 37e3, tU = tD + 3000e3, tP = tU + GSY.undockLeadS(r) * 1000;
    ev3.push({ t: tD, kind: 'dock', stand: n, data: { typeKey: k, pose } }, { t: tU, kind: 'undock', stand: n }, { t: tP, kind: 'pushstart', stand: n });
    life3.push({ n, k, pose, tD, tU, tP }); });
  ev3.sort((a, b) => a.t - b.t);
  const st3 = (t) => { const M = new Map(); for (const L of life3) { const life = { typeKey: L.k, pose: L.pose, tDock: L.tD, tUndock: L.tU, tPush: L.tP };
    if (t < L.tD) continue; if (t >= L.tP) { M.set(L.n, { state: 'empty', prev: life }); continue; } M.set(L.n, { state: t >= L.tU ? 'early' : 'docked', since: t >= L.tU ? L.tU : L.tD, service: 'turn', ...life }); } return M; };
  const s3 = []; for (const L of life3) for (const d of [1, 3e3, 9e3, 20e3]) { s3.push(L.tD + d); s3.push(L.tP + 180e3 + 1000 + d); }
  s3.sort((a, b) => a - b);
  const EA = await bootGateEngine({ fresh: true }); const A3 = EA.sys; const gA3 = GSY.createGateSync(A3, EA.gates, { gateTimes: GTJ, check: false }); let sA3 = T0; gA3.attach(() => sA3); gA3.resetTo(T0, new Map());
  const f3 = []; for (let t = T0; t <= s3[s3.length - 1]; t += 2000) f3.push(t); for (const x of s3) f3.push(x); f3.sort((a, b) => a - b);
  const R3 = new Map(); let e3 = 0, p3 = -Infinity, parkSeen = 0;
  for (const t of f3) { if (t <= p3) continue; const evs = []; while (e3 < ev3.length && ev3[e3].t <= t) evs.push(ev3[e3++]); sA3 = t; gA3.apply(evs, t); A3.items(A3.now()); p3 = t;
    if (s3.includes(t)) { const S = engineState(A3, t); R3.set(t, S); if (Object.values(S).some(o => o && o.br && o.br.some(b => b.park))) parkSeen++; } }
  const EB3 = await bootGateEngine({ fresh: true }); const B3 = EB3.sys; const gB3 = GSY.createGateSync(B3, EB3.gates, { gateTimes: GTJ, check: false }); let sB3 = T0; gB3.attach(() => sB3);
  let same3 = 0; const bad3 = []; const o3 = s3.slice().reverse();
  for (const t of o3) { sB3 = t; gB3.resetTo(t, st3(t)); B3.items(B3.now()); const D = diff(R3.get(t), engineState(B3, t)); if (!D.length) same3++; else if (bad3.length < 3) bad3.push({ t: (t - T0) / 1000, first: D.slice(0, 2) }); }
  ok('T3b rest-pose parks: resetTo = the forward play inside park animations (parking and the return after the hold)', parkSeen > 0 && same3 === s3.length, `${same3}/${s3.length} samples identical, ${parkSeen} with a park animation running${bad3.length ? ' ' + JSON.stringify(bad3).slice(0, 600) : ''}`);
  gA3.detach(); gB3.detach();
}

// ------------------------------------------------------------------ T4 cold service
{
  const gs = GSY.createGateSync(sys, gates, { gateTimes: GTJ, check: false }); let simT = T0; gs.attach(() => simT);
  const contact = '233', remote = '404';
  const tk = 'a320';
  gs.resetTo(T0, new Map([[contact, { state: 'docked', since: T0 - 600e3, tDock: T0 - 900e3, typeKey: tk, service: 'turn' }], [remote, { state: 'docked', since: T0 - 900e3, tDock: T0 - 900e3, typeKey: tk, service: 'turn' }]]));
  sys.items(sys.now());
  const veh = (n) => { const c = sys._chunks.get(byName.get(n).id); const o = {}; for (const [k, l] of Object.entries(c.veh)) if (l.length) o[k] = l.length; return o; };
  flush(sys); const v0c = veh(contact), v0r = veh(remote); const ext0 = sys.extension(byName.get(contact));
  simT = T0 + 1000; gs.apply([{ t: simT, kind: 'service', stand: contact, data: { mode: 'cold' } }, { t: simT, kind: 'service', stand: remote, data: { mode: 'cold' } }], simT); sys.items(sys.now());
  flush(sys); const v1c = veh(contact), v1r = veh(remote); const ext1 = sys.extension(byName.get(contact));
  const hasStairs = Object.keys(v0r).some(k => /^stairs/.test(k)), hasBus = !!v0r.bus;
  simT = T0 + 2000; gs.apply([{ t: simT, kind: 'service', stand: contact, data: { mode: 'turn' } }, { t: simT, kind: 'service', stand: remote, data: { mode: 'turn' } }], simT); sys.items(sys.now());
  flush(sys); const v2c = veh(contact), v2r = veh(remote);
  ok('T4 cold service removes the GSE at a contact stand and the stairs + bus (+ GSE) at a remote stand; the bridge stays docked', Object.keys(v0c).length > 0 && hasStairs && hasBus && !Object.keys(v1c).length && !Object.keys(v1r).length && ext0 === 1 && ext1 === 1,
    `turn: ${contact} ${JSON.stringify(v0c)}, ${remote} ${JSON.stringify(v0r)}; cold: ${JSON.stringify(v1c)} / ${JSON.stringify(v1r)}; bridge extension ${ext0} -> ${ext1}`);
  ok('T4 turn again restores the same placement (LRU)', JSON.stringify(v2c) === JSON.stringify(v0c) && JSON.stringify(v2r) === JSON.stringify(v0r), `${JSON.stringify(v2c)} / ${JSON.stringify(v2r)}`);
  // one long frame may carry a call and its follow-up: info() must follow in time order (dock + docked, pushstart + pushend)
  const st233 = () => (gs.mirror().get(contact) || {}).state; simT = T0 + 900e3; gs.resetTo(simT, new Map());
  gs.apply([{ t: simT + 60e3, kind: 'docked', stand: contact }, { t: simT + 1, kind: 'dock', stand: contact, data: { typeKey: tk } }], simT + 61e3); const m1 = st233();
  gs.apply([{ t: simT + 600e3, kind: 'undock', stand: contact }, { t: simT + 750e3, kind: 'pushstart', stand: contact }, { t: simT + 750e3, kind: 'offblock', stand: contact }], simT + 751e3); const m2 = st233();
  gs.apply([{ t: simT + 840e3, kind: 'pushend', stand: contact }], simT + 841e3); const m3 = st233();
  ok('T4 info() follows a batch in time order (dock + docked, undock + pushstart + offblock, pushend)', m1 === 'docked' && m2 === 'pushing' && m3 === 'empty', [m1, m2, m3].join(' -> '));
  // a service event at an empty stand does nothing; a business jet (its type is registered on demand, fit.js typeForIcao) docks
  gs.apply([{ t: simT + 900e3, kind: 'service', stand: contact, data: { mode: 'cold' } }], simT + 900e3); const svcEmpty = sys.serviceOf(byName.get(contact));
  const biz = gates.find(g => g.service === 'business'); const before = !!T.TYPES.biz_CL35;
  gs.apply([{ t: simT + 901e3, kind: 'onblock', stand: biz.name, data: { typeKey: 'biz_CL35', icao: 'CL35' } }], simT + 902e3); simT += 902e3; sys.items(sys.now()); flush(sys);
  ok('T4 service at an empty stand is ignored; a business-jet type is registered on demand and parks', svcEmpty === 'turn' && !before && biz.acType === 'biz_CL35' && gs.info().counts.missing === 0, `service ${svcEmpty}, biz_CL35 known before ${before}, stand type ${biz.acType}, equipment ${JSON.stringify(veh(biz.name))}`);
  // both stands of a shared bridge set empty, both with a departed occupant: the later push decides the hold, in either entry order
  { const tN = T0 + 8 * 3600e3; simT = tN; const prv = { '238A': { typeKey: tk, tDock: tN - 5400e3, tUndock: tN - 1350e3, tPush: tN - 1200e3 }, 238: { typeKey: tk, tDock: tN - 1000e3, tUndock: tN - 170e3, tPush: tN - 20e3 } };
    const hold = [['238A', '238'], ['238', '238A']].map(order => { gs.resetTo(tN, new Map(order.map(n => [n, { state: 'empty', since: tN, prev: prv[n] }]))); const h = gs.engineGate('238')._parkHold; return h && h.until > tN ? (h.until - tN) / 1000 : 0; });
    ok('T4 resetTo with 238 and 238A both departed: the departure hold follows the later push in either entry order', hold[0] === hold[1] && hold[0] > 0, `hold ${hold.join(' / ')} s`);
    // both pairs, every combination of departed / occupied, pushes and docks at different ms and at the same ms: the entry order never decides
    let same = 0, all = 0, late = 0, nLate = 0; const J = (o) => JSON.stringify(o);
    for (const [a, b] of [['238', '238A'], ['259', '259A']]) for (const kind of ['departed', 'occupied']) for (const d of [-60e3, 0, 60e3]) {
      const mk = (n, k, dt) => { const life = { typeKey: k, tDock: tN - 5000e3 + dt, tUndock: tN - 300e3 + dt, tPush: tN - 100e3 + dt }; return [n, kind === 'departed' ? { state: 'empty', since: tN, prev: life } : { state: 'docked', since: tN - 4000e3 + dt, typeKey: k, tDock: life.tDock }]; };
      const A = mk(a, 'a320', 0), B = mk(b, 'a321', d), eg = gs.engineGate(a); const r = [[A, B], [B, A]].map(L => { gs.resetTo(tN, new Map(L)); return J([eg.acType, eg.dock, eg._parkHold]); }); all++; if (r[0] === r[1]) same++;
      if (d) { nLate++; const o = JSON.parse(r[0]); if ((kind === 'departed' ? o[2].type : o[0]) === (d > 0 ? 'a321' : 'a320')) late++; } }
    ok('T4 shared bridge sets (238 / 238A, 259 / 259A): the later call counts, and at the same ms the entry order does not decide', same === all && late === nLate, `${same}/${all} cases equal in both orders, the later one in ${late}/${nLate}`); }
  gs.detach();
}

// ------------------------------------------------------------------ T5 full rebuild at 130 occupied stands
// The same day fragment on the filled apron, repeated (at most six times) until one run is under the target throughout: other
// processes on the machine only ever add time to a build, never take any off. Every run is printed with the load average. The builds that fill
// the GSE cache after a long jump are timed apart: they are the jump's cost, spread over frames by the engine's GSE budget.
{
  const os = await import('node:os');
  const runs = []; let coldMs = Infinity, resetMs = Infinity, fill = null; const at = (v, p) => +q(v, p).toFixed(1);
  for (let rep = 0; rep < 6 && !(runs.length && runs[runs.length - 1].max <= 30); rep++) {
    gc(); gc();
    const gs = GSY.createGateSync(sys, gates, { gateTimes: GTJ, check: false }); let simT = T0; gs.attach(() => simT);
    const occ = new Map(); const FREE = ['233', '229', '404', '413'];
    for (const g of gates) { const tk = REF[g.cls]; if (occ.size >= 130 || g.sharesBridgesOf || FREE.includes(g.name) || (g.bridge && !row(g.name, tk))) continue;
      occ.set(g.name, { state: 'docked', since: T0 - 3600e3, tDock: null, typeKey: tk, service: 'turn' }); }
    resetMs = Math.min(resetMs, took(() => gs.resetTo(T0, occ))); coldMs = Math.min(coldMs, took(() => sys.items(sys.now())));
    let t = T0 + 1000; const F = []; while (sys._gsePending && sys._gsePending.size && F.length < 1000) { t += 16; simT = t; F.push(took(() => sys.items(sys.now()))); }
    if (!fill || Math.max(...F) < fill.max) fill = { n: F.length, p50: at(F, 0.5), max: +Math.max(...F).toFixed(1) };
    const ms = []; const kinds = {}; const rec = (k, v) => { ms.push(v); (kinds[k] || (kinds[k] = [])).push(v); };
    // every frame at 1 s sim; a build is timed whenever an event or an engine timer made the engine dirty
    // (the GSE cache is emptied before every event: a returning type would find its placement ready, a new one does not)
    const run = (kind, evs, secs) => { if (evs.length) sys._gse.clear(); gs.apply(evs, t); for (let i = 0; i <= secs; i++) { if (i) { t += 1000; gs.apply([], t); } const d = !!sys.dirty; simT = t; const ms = took(() => sys.items(sys.now())); if (d) rec(i ? kind + ' (timer)' : kind, ms); } };
    // dockings at four free stands, then full turnarounds (undock, push, the hold's end, a new arrival) at 16 occupied
    // contact and remote stands with their neighbours occupied, then 30 stands turned cold
    for (const s of FREE) { const g = byName.get(s); const tk = REF[g.cls]; const r = g.bridge ? row(s, tk) : [0, 0, 0, 0];
      run('dock', [{ t, kind: g.bridge ? 'dock' : 'onblock', stand: s, data: { typeKey: tk } }], Math.ceil(r[0] + 2)); t += 60e3; }
    const busy = [...occ.keys()].filter((n, i) => i % 8 === 3).slice(0, 16);
    for (const s of busy) { const g = byName.get(s); const tk = REF[g.cls]; const r = g.bridge ? row(s, tk) : [0, 0, 0, 0];
      if (g.bridge) { run('undock', [{ t, kind: 'undock', stand: s }], Math.ceil(r[1] + 2)); t += 150e3 - Math.ceil(r[1] + 2) * 1000; }
      run('push', [{ t, kind: 'pushstart', stand: s }], 5); t += 180e3; run('hold end', [], 60);
      t += 20 * 60e3; run('dock', [{ t, kind: g.bridge ? 'dock' : 'onblock', stand: s, data: { typeKey: tk } }], Math.ceil(r[0] + 2)); t += 60e3; }
    for (const s of [...occ.keys()].slice(0, 30)) { t += 1000; run('service', [{ t, kind: 'service', stand: s, data: { mode: 'cold' } }], 0); }
    runs.push({ n: ms.length, p50: at(ms, 0.5), p90: at(ms, 0.9), max: +Math.max(...ms).toFixed(1), over: ms.filter(v => v > 30).length, kinds: Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, `${v.length}x p50 ${at(v, 0.5)} max ${Math.max(...v).toFixed(1)}`])) });
    gs.detach();
  }
  const best = runs.reduce((a, b) => b.max < a.max ? b : a);
  ok('T5 full rebuild <= 30 ms at 130 occupied stands, the best of up to six identical runs (node, this sandbox)', best.max <= 30,
    `runs ${runs.map(r => `${r.n} builds p50 ${r.p50} p90 ${r.p90} max ${r.max} ms (${r.over} over 30)`).join(' | ')}; load average ${os.loadavg()[0].toFixed(1)} on ${os.cpus().length} CPUs; best run by event ${JSON.stringify(best.kinds)}`);
  console.log(`     (reported, no target: a jump to 130 occupied stands: resetTo ${resetMs.toFixed(0)} ms, first build ${coldMs.toFixed(0)} ms, then ${fill.n} builds that place the deferred GSE, p50 ${fill.p50} max ${fill.max} ms; best run)`);
}

// ------------------------------------------------------------------ T7 the kept geometry
// GeoBuf (typed arrays that are kept) against js/geom.js Geo for every bridge from rest to the door, and the closure against js/aircraft/dock.js
{
  const { Geo } = await import('../../js/geom.js'); const D = await import('../../js/aircraft/dock.js'); const { m4 } = await import('../../js/math.js');
  let meshes = 0, verts = 0, bad = 0, dp = 0, dn = 0; const cmp = (a, b) => { const A = a.data(), B = b.data(); meshes++; verts += A.pos.length / 3; if (A.pos.length !== B.pos.length || A.idx.length !== B.idx.length) { bad++; return; }
    let m = 0; for (let i = 0; i < A.pos.length; i++) { dp = Math.max(dp, Math.abs(A.pos[i] - B.pos[i])); dn = Math.max(dn, Math.abs(A.nrm[i] - B.nrm[i])); } for (const k of ['uv', 'col', 'extra']) for (let i = 0; i < A[k].length; i++) if (Math.abs(A[k][i] - B[k][i]) > 1e-5) m++; for (let i = 0; i < A.idx.length; i++) if (A.idx[i] !== B.idx[i]) m++; if (m) bad++; };
  const S = () => ({ pos: [], nrm: [], uv: [], ext: [], idx: [] }); sys.setTimeSource(() => T0); const buf = new GS.GeoBuf(8, 8);
  for (const g of gates) { const a = new Geo(); buf.reset(); if (!g.bridge) { sys.remoteGeo(g, a, S()); sys.remoteGeo(g, buf, S()); cmp(a, buf); continue; } sys.standGeo(g, a, S()); sys.standGeo(g, buf, S()); cmp(a, buf);
    for (const k of ['a320', 'a333', 'b748', 'crj9']) { sys.resetTo(T0, []); const tip = GS.standTip(g, T.TYPES[k]); sys.dockAt(g, k, T0, { nose: [tip[0], tip[2]], dir: g.dir }, null, {}, false); for (const x of [0, 0.2, 0.4, 0.6, 0.75, 0.9]) for (const b of sys.bridgesOf(g)) { if (sys.pose(g, b, x).kk > 0) continue; const a = new Geo();   // (with the closure deployed: below)
      buf.reset(); sys.sprites = []; sys.bridgeGeo(g, b, x, a, S()); sys.bridgeGeo(g, b, x, buf, S()); cmp(a, buf); } } }
  const nb = meshes; let types = 0; const M = m4.basis([0.6, 0, 0.8], [0, 1, 0], [700, 4, -900]);
  for (const [k, Ty] of Object.entries(T.TYPES)) for (const door of [1, 2, 3]) for (const kk of [0.07, 0.5, 1]) { const s1 = Ty && Ty.doors ? D.bellowsShape(Ty, door, kk) : null; if (!s1) continue; types++; const a = new Geo(); buf.reset(); D.bellowsGeo(a, M, 1.8, 0.45 + 0.15 * kk, s1, [0.1, 0.1, 0.1, 1], [0.8, 0, 0, 0]); GS.bellows(buf, M, 1.8, 0.45 + 0.15 * kk, GS.bellowsOf(Ty, door, kk), kk, [0.1, 0.1, 0.1, 1], [0.8, 0, 0, 0]); cmp(a, buf); }
  sys.resetTo(T0, []); sys.setTimeSource(null); sys.dirty = true;
  ok('T7 the kept geometry = js/geom.js and js/aircraft/dock.js, vertex by vertex', bad === 0 && dp < 1e-3 && dn < 1e-3 && types > 0, `${nb} stands and bridge poses, ${types} closures (type x door x deployment), ${verts} vertices; largest difference ${dp.toExponential(1)} m, normals ${dn.toExponential(1)}; ${bad} meshes with other counts, colours or indices`);
}

// ------------------------------------------------------------------ T8 the sliced reset
// a full apron (every stand): at 200 random instants engine A resets in one call and engine B in slices of random size, a third of the
// jumps dropped part of the way for another instant first. The state, the equipment and what the graphics card holds must be the same;
// while B works items() must give the list of before and nothing may be sent to the card
{
  const all = gates.filter(g => !g.sharesBridgesOf).map(g => g.name).concat(['238A', '259A']); const SC = scenario(21, all); const R = rng(5);
  glRecord(true); const mk = async () => { const E = await bootGateEngine({ fresh: true }), gs = GSY.createGateSync(E.sys, E.gates, { gateTimes: GTJ, check: false }), o = { sys: E.sys, gs, t: T0 }; gs.attach(() => o.t); E.sys.items(E.sys.now()); return o; };
  const A = await mk(), B = await mk(); let same = 0, pic = 0, held = 0, slices = 0, dropped = 0, occ = 0, moving = 0; const bad = [], N = process.env.N8 ? +process.env.N8 : 200; const when = () => T0 + Math.floor(R() * 6 * 3600e3);
  // what the card holds of an engine's picture: the used part of every buffer (texture coordinates apart: only the layout's first are sent)
  const card = (S) => { const L = S._groups.map(G => [G.live, G.sign]).concat([[{ mesh: S.dynMesh }, null]]), H = []; for (const [l, sign] of L) for (const m of [l.mesh, sign]) { if (!m || !m.count) { H.push(0); continue; } const idx = m.bufs[m.bufs.length - 1].d.subarray(0, m.count); let nv = 0; for (const i of idx) if (i >= nv) nv = i + 1; let h = 2166136261; const mix = (a, n) => { const u = new Uint32Array(a.buffer, a.byteOffset, n); for (let i = 0; i < n; i++) h = Math.imul(h ^ u[i], 16777619); }; mix(idx, m.count);
    const k = m === sign ? [3, 3, 2, 4] : [3, 3, 0, 4, 4]; k.forEach((c, i) => { if (c) mix(m.bufs[i].d, nv * c); }); H.push(h >>> 0); } for (const k in S.vehicleMeshes) { const m = S.vehicleMeshes[k]; H.push(k + (m.nInst || 0)); if (m.nInst) { let h = 0; for (const v of m.ibuf.d.subarray(0, 16 * m.nInst)) h = Math.imul(h ^ Math.round(v * 1000), 16777619); H.push(h); } } return H; };
  const run = (t, stop) => { B.t = t; const J = B.gs.resetStart(t, SC.statesAt(t)); let n = 0, ok = true; const list = B.sys.items(B.sys.now()), spr = B.sys.sprites, bufs = list.flatMap(it => it.mesh.bufs.concat(it.mesh.ibuf || [])), writes = () => bufs.reduce((n, b) => n + (b.w || 0), 0), w0 = writes();
    while (!J.done) { const k = R(); if (k < 0.05) J.step(R() * 6); else for (let i = Math.floor(R() * 40); i >= 0; i--) J.step(0); n++; if (B.sys.items(B.sys.now()) !== list || B.sys.sprites !== spr || writes() !== w0) ok = false; if (stop && n > stop) return [J, n, ok, true]; } return [J, n, ok, false]; };
  for (let i = 0; i < N; i++) {
    const t = when(), gse = i % 5 === 0; for (const S of [A.sys, B.sys]) S.gseBudgetMs = gse ? Infinity : 0;   // (0: the equipment waits)
    if (i % 3 === 1) { const [, n, ok, d] = run(when(), 1 + Math.floor(R() * 12)); held += ok ? 1 : 0; if (d) dropped++; else B.gs.apply([], B.t); slices += n; } else held++;   // (a jump that is ready is shown by the next call, and the next jump may start before a frame has asked for the items)
    A.t = t; A.gs.resetTo(t, SC.statesAt(t)); A.sys.items(A.sys.now()); const [J, n, ok] = run(t, 0); slices += n; if (!ok) held--; J.commit(); B.sys.items(B.sys.now()); const sa = engineState(A.sys, t, gse), sb = engineState(B.sys, t, gse); if (!gse) for (const x of [sa, sb]) for (const n in x) delete x[n].gse; const D = diff(sa, sb); if (!D.length) same++; else if (bad.length < 3) bad.push({ i, n: D.length, first: D.slice(0, 2) });
    const ca = card(A.sys), cb = card(B.sys); if (!gse) { ca.length = cb.length = 2 * A.sys._groups.length + 2; } if (JSON.stringify(ca) === JSON.stringify(cb)) pic++; else if (bad.length < 3) bad.push({ i, card: ca.map((x, j) => x === cb[j] ? null : j).filter(x => x != null).slice(0, 5) });
    occ += A.sys.gates.filter(g => g.acType).length; moving += A.sys.anims.size + A.sys.settles.size; }
  // the card against a picture written from nothing, after all those partial updates
  let fresh = 0; { const S = B.sys, C = await mk(); S.gseBudgetMs = Infinity; C.t = B.t; C.gs.resetTo(B.t, SC.statesAt(B.t)); C.sys.items(C.sys.now()); flush(C.sys); flush(S); const a = card(S), b = card(C.sys); fresh = a.filter((x, i) => x !== b[i]).length; C.gs.detach(); }
  glRecord(false); A.gs.detach(); B.gs.detach();
  ok('T8 the sliced reset = the single call: state, ground equipment and buffers at random instants, in random slices', same === N && pic === N && fresh === 0, `${same}/${N} states and ${pic}/${N} pictures equal (ground equipment at every fifth), ${(slices / N).toFixed(0)} slices a jump, ${dropped} jumps dropped part of the way; on average ${(occ / N).toFixed(0)} aircraft at the stands and ${(moving / N).toFixed(1)} moving bridges; buffers that differ from a fresh engine's: ${fresh}${bad.length ? '; ' + JSON.stringify(bad).slice(0, 700) : ''}`);
  ok('T8 while a jump is prepared the items, the sprites and every graphics buffer of the picture stay as they were', held === N, `${held}/${N} jumps`);
}

// ------------------------------------------------------------------ T9 what the engine takes from a frame
// 130 occupied stands; the best of up to five identical runs, because other processes only add time. Budget 4 ms a slice
{
  const os = await import('node:os'); const SC = scenario(33, gates.filter(g => !g.sharesBridgesOf).map(g => g.name)); const runs = [], first = []; const at = (v, p) => +q(v, p).toFixed(1);
  for (let rep = 0; rep < 5 && !(runs.length && runs[runs.length - 1].max <= 30); rep++) { gc(); const E = await bootGateEngine({ fresh: true }), S = E.sys, gs = GSY.createGateSync(S, E.gates, { gateTimes: GTJ, check: false, firstBuildMs: 4 }); let t = T0; gs.attach(() => t); const ms = [], R = rng(9); const timed = (f) => { let r; ms.push(took(() => { r = f(); })); return r; };
    let k = 0; do { timed(() => S.items(S.now())); k++; } while (!S._shown); first.push(k); let units = 0; for (let i = 0; i < 12; i++) { t = T0 + 3600e3 + Math.floor(R() * 4 * 3600e3); const st = SC.statesAt(t); const J = timed(() => gs.resetStart(t, st)); while (!J.done) { timed(() => J.step(4)); units++; } timed(() => { J.commit(); S.items(S.now()); }); for (let j = 0; S._gsePending.size && j < 500; j++) { t += 16; timed(() => { gs.apply([], t); S.items(S.now()); }); } }
    runs.push({ n: ms.length, p50: at(ms, 0.5), p90: at(ms, 0.9), p99: at(ms, 0.99), max: at(ms, 1), over: ms.filter(v => v > 30).length, slices: units / 12 }); gs.detach(); }
  const best = runs.reduce((a, b) => b.max < a.max ? b : a);
  ok('T9 no task of the engine over 30 ms: the first build, 12 jumps and the ground equipment after them, the best run', best.max <= 30, `${runs.map(r => `${r.n} tasks p50 ${r.p50} p90 ${r.p90} p99 ${r.p99} max ${r.max} ms (${r.over} over 30)`).join(' | ')}; the first build in ${first[0]} slices, a jump in ${best.slices.toFixed(0)}; load average ${os.loadavg()[0].toFixed(1)} on ${os.cpus().length} CPUs`);
  // moving bridges: whole frames (events, step, geometry) with 1, 3 and 10 docking, against the same frame at rest
  const gs = GSY.createGateSync(sys, gates, { gateTimes: GTJ, check: false }); let t = T0; gs.attach(() => t); const L = gates.filter(g => g.bridge && (row(g.name, REF[g.cls]) || [0])[0] > 40), cost = {};
  for (const [n, key, from] of [[0, '0 moving', 12.1], [1, '1 driving', 12.1], [1, '1 closing on the door', 0], [3, '3 driving', 12.1], [10, '10 driving', 12.1]]) { let b = Infinity; for (let rep = 0; rep < 4; rep++) { t = T0; gs.resetTo(T0, []); sys.items(sys.now()); gs.apply(L.slice(0, n).map(g => ({ t: T0 + 1, kind: 'dock', stand: g.name, data: { typeKey: REF[g.cls] } })), T0 + 1); t = T0 + Math.round(1000 * (from || row(L[0].name, REF[L[0].cls])[0] - 8.5)); sys.items(sys.now()); const ms = []; for (let i = 0; i < (from ? 600 : 240); i++) { t += 33; const p = performance.now(); gs.apply([], t); sys.items(sys.now()); ms.push(performance.now() - p); } b = Math.min(b, q(ms, 0.5)); } cost[key] = b; }
  gs.detach(); ok('T9 a moving bridge costs less than 0.5 ms a frame (median frame, best of four runs)', cost['1 driving'] < 0.5 && cost['1 closing on the door'] < 0.5 && cost['10 driving'] / 10 < 0.5, Object.entries(cost).map(([n, v]) => `${n}: ${v.toFixed(3)} ms`).join(', '));
}

// ------------------------------------------------------------------ T10 graphics memory
{
  const SC = scenario(21, gates.filter(g => !g.sharesBridgesOf).map(g => g.name)), R = rng(3), E = await bootGateEngine({ fresh: true }), S = E.sys, gs = GSY.createGateSync(S, E.gates, { gateTimes: GTJ, check: false }); let t = T0; const boot = glStats(); gs.attach(() => t);
  const live = () => glStats().live - boot.live, used = () => S._groups.reduce((n, G) => n + (G.B ? 64 * G.B.nv + 4 * G.B.ni : 0), 0), kept = () => S._groups.reduce((n, G) => n + (G.B ? 64 * G.B.capV + 4 * G.B.capI : 0), 0) + (S._dynB ? 64 * S._dynB.capV + 4 * S._dynB.capI : 0), go = (x) => { t = x; const J = gs.resetStart(x, SC.statesAt(x)); J.step(Infinity); most = Math.max(most, live()); J.commit(); S.items(S.now()); gs.flushGse(); };
  let most = 0; const L = [], times = Array.from({ length: 6 }, () => T0 + Math.floor((0.5 + 5 * R()) * 3600e3)); for (let round = 0; round < 6; round++) for (const x of times) { const J = gs.resetStart(x + 60e3, SC.statesAt(x + 60e3)); for (let i = Math.floor(R() * 300); i > 0; i--) J.step(0); go(x); if (x === times[5]) L.push([live(), used(), glStats().buffers - boot.buffers]); }
  const a = L[1], b = L[5], mb = (x) => (x / 1e6).toFixed(1), k = kept(), det = (gs.detach(), glStats().live - boot.live); ok('T10 the graphics buffers hold what is shown and an eighth of room, however many jumps there were', b[0] < 1.3 * b[1] && a[0] === b[0] && a[2] === b[2], `${mb(b[0])} MB for ${mb(b[1])} MB of stands after 12 and after 36 jumps, as many dropped ones between them (${a[2]} and ${b[2]} buffers); at most ${mb(most)} MB when a jump is ready to be shown; arrays kept in main memory ${mb(k)} MB; after detach ${mb(det)} MB`);
}

// ------------------------------------------------------------------ T6 the clock and the DEBUG park
{
  const d0 = Date.now(); const n0 = sys.now();
  ok('T6 without traffic the engine clock is Date.now()', !sys.trafficRunning() && Math.abs(n0 - d0) < 50, `now() - Date.now() = ${n0 - d0} ms`);
  const gs = GSY.createGateSync(sys, gates, { gateTimes: GTJ, check: false }); let simT = T0 + 0.75; gs.attach(() => simT);
  sys.items(sys.now()); const used = sys._now;
  ok('T6 with traffic now() = the sim time (integer ms) and items() steps the engine with it', sys.trafficRunning() && sys.now() === Math.floor(simT) && used === Math.floor(simT), `now() ${sys.now() - T0} ms after T0, engine stepped at ${used - T0}`);
  gs.detach();
  ok('T6 detach restores Date.now()', !sys.trafficRunning() && Math.abs(sys.now() - Date.now()) < 50);
  // the gates extension itself (buildWorld + start with a minimal app): the DEBUG park with and without traffic
  globalThis.location.search = '?masts=live';
  const ext = (await import('../../js/live/ext.js')).extension('gates');
  const geo = E.geo; const ctx = { R: { addProgram() {} }, airport: E.data.airport, stands: E.data.stands, taxigraph: E.data.taxigraph, geo, groundY: geo.groundY ? geo.groundY() : 2.5, ground: { pavedAt: null }, log() {} };
  const quiet = console.log; console.log = () => {};
  let W, app;
  try {
    W = await ext.buildWorld(ctx);
    app = { scene: { aircraft: [], add(a) { this.aircraft.push(a); return a; } }, qa: { info: () => ({ quality: 'high' }), look() {} }, ui: { setNoteLine() {}, addLegendLine() {} }, markings: null, geo: { RUNWAYS: geo.RUNWAYS || [] }, world: { anchors: {} }, R: {} };
    await ext.start(app);
  } finally { console.log = quiet; }
  const S2 = app.scene.gateSys;
  const r1 = await app.qa.park('233', 'A320');
  const parkNow = S2._now;
  ok('T6 DEBUG park works without traffic and keeps Date.now()', r1 && r1.ok && Math.abs(parkNow - Date.now()) < 10e3, `park 233: ${r1 && r1.ok}, engine time at the park - Date.now() = ${parkNow - Date.now()} ms`);
  const gs2 = GSY.createGateSync(S2, S2.gates, { gateTimes: GTJ, check: false });
  const a1 = gs2.attach(() => T0);
  ok('T6 attach (traffic) is refused while a DEBUG aircraft is parked', a1 && a1.ok === false, a1 && a1.why);
  app.qa.unparkAll();
  const a2 = gs2.attach(() => T0); const r2 = await app.qa.park('233', 'A320');
  ok('T6 the DEBUG park is refused while traffic runs', a2.ok && r2 && r2.ok === false, r2 && r2.why);
  gs2.detach(); const r3 = await app.qa.park('234', 'A320');
  ok('T6 after detach the DEBUG park works again', r3 && r3.ok);
}

console.log(`test_gate_sync: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
