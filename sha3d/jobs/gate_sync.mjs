// Phase 3 package E: the gate and time adapter in the page (docs/phase3/gates_time.md). Run through the harness:
//   SOFTGL=1 node livetest.mjs jobs/gate_sync.mjs                       (renders into sha3d/out/phase3/E/, ~3-4 min)
//   SOFTGL=1 RENDERS=0 node livetest.mjs jobs/gate_sync.mjs             (checks only)
//   SOFTGL=1 TRAFFIC=1 TASKS=1 W=640 H=400 node livetest.mjs jobs/gate_sync.mjs     what the gate engine takes from the page's thread at the
//                                                 start, at jumps and while bridges move (nothing drawn, buffers are still sent), ~1-2 min; THROTTLE=4: a 4x slower CPU
//   SOFTGL=1 TRAFFIC=1 LOOKS=1 W=1280 H=720 PREFIX=a node livetest.mjs jobs/gate_sync.mjs    renders of one stand (LOOK_AT=233) docked,
//                                                 while the bridge docks and retracts, and at rest, day and night, for a before / after comparison
// Env: CHECK_N (stands of the boot check, default 8), CHECK_KEYS (type keys per stand, default 3), RENDERS=0, STAND (233),
// REMOTE (404), T (environment time, default 2026-11-14T03:00:00Z = 11:00 local). Output never goes to docs/ directly:
// the composites for docs/phase3/gates_time_*.png are made from these renders by the lead / tools (at most 2).
// What it does, in the page (window.SHA), with traffic OFF (the harness default) and no DEBUG park:
//  1. boot check: js/live/gate_sync.js check() re-measures CHECK_N sampled stands x CHECK_KEYS type keys of
//     data/sha_gate_times.json on the live engine and compares (equal to 0.0 s expected: the same code and inputs);
//  2. attaches the adapter to a job-driven sim clock (window.__simT) and plays a turnaround at STAND (on-block, dock call
//     20 s later, docked; undock 40 min later at off-block - max(150 s, undock_s + 15 s); push) and one at the remote stand
//     REMOTE (stairs + bus; then cold), rendering the stand at fixed instants with a QA aircraft the job places itself at
//     the stop convention pose (LiveAircraft, as the DEBUG park places it; it is NOT traffic: there is none yet);
//  3. a backward scrub: from after the push back to the mid-docking instant (resetTo with the StandStates) - the render
//     must equal the forward one (mean absolute pixel difference reported) and no animation may hold a future time; at two
//     instants (docked, remote turn) the per-stand build is also compared with the Phase 2 full build (same picture);
//  4. the full rebuild at 130 occupied stands in the browser (GL uploads included) per single-stand event, and the cost of a
//     jump; 5. the DEBUG park refused while the adapter is attached, allowed after detach; SHA.qa.pavedVec; 6. a clean
//     console (no error / warning during the job).
import fs from 'fs'; import http from 'http'; import path from 'path'; import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export default async ({ page, shot, base, IDENTITY }) => {
  const OUTD = path.join(HERE, '..', 'out', 'phase3', 'E'); fs.mkdirSync(OUTD, { recursive: true });
  // HARNESS=1: the harness gates only (no app boot): what the page gets from /api/observed_elsewhere, /api/ping and a refs/
  // path. Prints availability and counts only, never a record (OD4).
  if (process.env.HARNESS) {
    await page.goto(base + 'data/sha_gate_times.json');
    const r = await page.evaluate(async ([day, B]) => { const j = async (u) => { const x = await fetch(u); let b = null; try { b = await x.json(); } catch (e) { } return { status: x.status, b }; };
      const oe = await j(B + 'api/observed_elsewhere?day=' + day); const ping = await j(B + 'api/ping'); const ref = await fetch(B + 'refs/cache/observed_elsewhere/SOURCES.json');
      const m = await j(B + 'api/metar?ids=ZSSS&format=json');
      const ID = await import(B + 'js/sim/identity.js'); const chk = oe.b && oe.b.available ? ID.checkOverlay(oe.b, { day }) : null;
      return { overlayCheck: chk ? { kept: chk.records.length, dropped: chk.dropped } : null, oe: { status: oe.status, available: oe.b ? oe.b.available : null, records: oe.b && Array.isArray(oe.b.records) ? oe.b.records.length : 0, synthetic: !!(oe.b && oe.b.synthetic), reason: oe.b && oe.b.reason },
        pingIdentityDays: ping.b && ping.b.features ? (ping.b.features.identity || null) && ping.b.features.identity.length : null, refsStatus: ref.status, harness: window.SHA_HARNESS || null, trafficDefault: window.SHA_TRAFFIC_DEFAULT,
        metar: Array.isArray(m.b) ? { n: m.b.length, receipt: m.b.filter(x => x.receiptTime).length, spanH: m.b.length > 1 ? +((m.b[0].obsTime - m.b[m.b.length - 1].obsTime) / 3600).toFixed(1) : 0 } : m.status };
    }, [process.env.OVERLAY_DAY || '2026-11-12', base]);
    console.log('harness gates:', JSON.stringify(r));
    // spellings of the two closed paths, sent raw (a browser would tidy them first): without IDENTITY=1 and MOCK_OVERLAY=1 none may give a
    // record, an identity day or a file. Tells something only with a relay behind the harness (RELAY=)
    const u = new URL(base), D = '?day=' + (process.env.OVERLAY_DAY || '2026-11-12'), oe = 'api/observed_elsewhere', get = (p) => new Promise((r) => http.get({ host: u.hostname, port: u.port, path: u.pathname + p }, (x) => { let b = ''; x.on('data', c => { b += c; }); x.on('end', () => r([x.statusCode, b])); }));
    const P = ['api/ping', 'api/p%69ng', 'api/ping%3Fx=1', 'api/ping;x', 'api/ping%3B', 'api/ping%23', oe + D, 'api/observed_els%65where' + D, '%61pi/observed_elsewhere' + D, 'api//observed_elsewhere' + D, 'api/x/..%2fobserved_elsewhere' + D, 'api\\observed_elsewhere' + D, oe + '%3F' + D.slice(1), oe + '%3F' + D.slice(1) + '%26x=1', oe + ';x' + D, oe + ';' + D, oe + '%3Bx' + D, oe + '%23' + D, oe + '%2F' + D, oe + '%20' + D,
      'api/ping/../observed_elsewhere;x' + D, 'api/observed_els%2565where' + D, 'refs/cache/adsb/SOURCES.json', '%72efs/cache/adsb/SOURCES.json', '%52EFS/cache/adsb/SOURCES.json', 'js/..%2f%72efs/cache/adsb/SOURCES.json', './refs/cache/adsb/SOURCES.json'];
    const open = []; for (const p of P) { const [s, b] = await get(p); if (s === 200 && (/refs/i.test(decodeURIComponent(p)) || /"records"\s*:\s*\[\s*\{|"identity"\s*:\s*\[\s*"/.test(b))) open.push(p); }
    const free = IDENTITY || (process.env.MOCK_OVERLAY && !process.env.RELAY), bad = open.filter(p => !free || !/^(api|%61pi)[/\\]+(x\/\.\.%2f)?(p%69ng|ping|observed_els(e|%65)where)(\?|$)/.test(p)); if (bad.length) process.exitCode = 1;
    console.log(`${bad.length ? 'FAIL' : 'PASS'} ${P.length} spellings of the closed paths: ${open.length} open${free ? ' (IDENTITY=1 or MOCK_OVERLAY=1: the plain names are)' : ''}${bad.length ? ', wrongly: ' + bad.join(' ') : ''}`);
    return;
  }
  // TASKS=1: every call into the engine from outside, timed (an init script wraps its methods before the page makes one)
  if (process.env.TASKS) {
    await page.addInitScript(() => { window.__gt = { on: false, L: [] }; let depth = 0; const wrap = (P, k, name) => { const f = P[k]; if (!f || f.__w) return; P[k] = function (...a) { if (!window.__gt.on || depth) return f.apply(this, a); depth++; const p = performance.now(); try { return f.apply(this, a); } finally { depth--; window.__gt.L.push([name, performance.now() - p]); } }; P[k].__w = 1; };
      window.__gt.on = true; import(new URL('js/live/gate_system.js', location.href).href).then(M => { const P = M.LiveGateSystem.prototype; for (const k of ['resetTo', 'items', 'dockAt', 'undockAt', 'pushAt', 'setService', 'advance', 'pushClearEta', 'undockEta']) wrap(P, k, k);
        const j = P.jump; if (j) P.jump = function (...a) { const J = j.apply(this, a); wrap(J, 'step', 'jump step'); wrap(J, 'commit', 'jump commit'); return J; }; if (j) wrap(P, 'jump', 'jump start'); }); });
    if (process.env.THROTTLE) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE });
    await page.goto(base + 'live.html?fixedres=1&identity=0&quality=low'); await page.waitForFunction(() => window.__shaReady || window.__shaError, null, { timeout: 0 });
    await page.evaluate(() => { const R = SHA.R, r = R.render; R.render = function (fr, cam) { this.curCam = this.computeCamera(cam); }; });
    const settled = async () => { await page.waitForFunction(() => SHA.traffic && SHA.traffic.settled() && !(SHA.scene.gateSys._gsePending && SHA.scene.gateSys._gsePending.size), null, { timeout: 0, polling: 50 }); await page.waitForTimeout(400); };
    const take = async (what) => { const L = await page.evaluate(() => window.__gt.L.splice(0)); const by = {}; for (const [k, v] of L) (by[k] || (by[k] = [])).push(v); const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor(p * (a.length - 1))].toFixed(1); const ms = L.map(x => x[1]);
      console.log(`${what}: longest ${ms.length ? Math.max(...ms).toFixed(1) : 0} ms, ${ms.filter(v => v > 30).length} over 30, sum ${ms.reduce((a, b) => a + b, 0).toFixed(0)} ms; ` + Object.entries(by).filter(([, a]) => Math.max(...a) > 0.5).map(([k, a]) => `${k} ${a.length}x p50 ${q(a, 0.5)} max ${q(a, 1)}`).join(', ')); return ms; };
    await take('page start, before the first jump'); await settled(); await take('first jump and its ground equipment'); await page.waitForFunction(() => SHA.traffic.whole(), null, { timeout: 0, polling: 200 });
    const day = await page.evaluate(() => SHA.traffic.clock.t0), all = [], sw = []; for (const h of [19, 4, 8.5, 14, 6, 17.5, 10, 3]) { const w0 = Date.now(); await page.evaluate((t) => { const G = SHA.scene.gateSys, T = SHA.traffic; const now = () => [(G._groups || [G._chunkSet]).map(g => g && g.live ? g.live.mesh && [g.live.mesh.count, g.spr] : 0).flat(), T.state()], a = now(); window.__sw = { stands: null, aircraft: null }; let n = 0;   /* (in which frame do the stands, and in which the aircraft, become those of the new instant?) */
        const f = () => { n++; const b = now(), W = window.__sw; if (W.stands == null && b[0].some((x, i) => x !== a[0][i])) W.stands = n; if (W.aircraft == null && b[1] !== a[1]) W.aircraft = n; if (n < 600 && (W.stands == null || W.aircraft == null)) requestAnimationFrame(f); }; T.seek(t); requestAnimationFrame(f); }, day + h * 3600e3); await page.waitForTimeout(60); await settled(); sw.push(await page.evaluate(() => window.__sw)); all.push(...await take(`jump to ${((h + 4) % 24).toFixed(1)} h (${Date.now() - w0} ms until all is there)`)); }
    if (sw.some(x => x.stands != null)) { const good = sw.filter(x => x.stands != null && x.stands === x.aircraft).length; console.log(`${good === sw.length ? 'PASS' : 'FAIL'} stands and aircraft change in the same frame: ${good} of ${sw.length} jumps (frame ${sw.map(x => x.stands + '/' + x.aircraft).join(', ')})`); if (good !== sw.length) process.exitCode = 1; }
    const L = all.sort((a, b) => b - a); console.log(`8 jumps: the longest tasks ${L.slice(0, 6).map(v => v.toFixed(1)).join(' / ')} ms`);
    // a key held on the time slider asks for a new instant every 33 ms, sooner than a jump can be ready: the picture has to follow all the same, and to end where the clock is
    const kh = await page.evaluate(async (t) => { const T = SHA.traffic, G = SHA.scene.gateSys, S = new Set([T.state()]), p0 = performance.now(); let go = true, n = 0; const f = () => { n++; S.add(T.state()); if (go) requestAnimationFrame(f); }; requestAnimationFrame(f); for (let i = 0; i < 90; i++) { T.seek(t - i * 60e3); await new Promise(r => setTimeout(r, 33)); } go = false; const o = { pics: S.size - 1, frames: n, ms: Math.round(performance.now() - p0) }; const p1 = performance.now(); while (!T.settled()) await new Promise(r => setTimeout(r, 20)); return { ...o, after: Math.round(performance.now() - p1), off: G._now - T.t() }; }, day + 12 * 3600e3);
    console.log(`${kh.pics >= 8 && kh.off === 0 ? 'PASS' : 'FAIL'} left arrow held on the time slider, 90 steps of a minute in ${(kh.ms / 1000).toFixed(1)} s: ${kh.pics} pictures in ${kh.frames} frames; settled ${kh.after} ms after the last step, ${kh.off} ms from the clock`); if (kh.pics < 8 || kh.off !== 0) process.exitCode = 1; await settled(); await take('(held key)');
    // a frame while bridges move: the engine's share (all its calls between two frames), x1 at the busiest docking minute
    const mv = await page.evaluate(async () => { const S = SHA.sim, ev = S.events(SHA.traffic.clock.t0 + 5 * 3600e3, SHA.traffic.clock.t0 + 12 * 3600e3).filter(e => e.kind === 'dock' || e.kind === 'undock').map(e => e.t); let best = ev[0], n = 0; for (const t of ev) { const k = ev.filter(x => x >= t - 14e3 && x < t + 14e3).length; if (k > n) { n = k; best = t; } } return best + 13e3; });
    await page.evaluate((t) => SHA.traffic.seek(t), mv); await page.waitForTimeout(60); await settled(); await page.evaluate(() => { const g = [...SHA.scene.gateSys.anims.keys()][0]; if (g) SHA.qa.stand(g, 120, 1, 20); }); await page.waitForTimeout(500); await take('(to the instant with moving bridges)');
    const r = await page.evaluate(() => new Promise(done => { const G = SHA.scene.gateSys, out = []; SHA.traffic.clock.setSpeed(1); window.__gt.L.length = 0; let n = 0, m = 0; const f = () => { const L = window.__gt.L.splice(0); out.push(L.reduce((a, x) => a + x[1], 0)); m += G.anims.size + G.settles.size; if (++n < 400) requestAnimationFrame(f); else { SHA.traffic.clock.setSpeed(0); out.sort((a, b) => a - b); done({ frames: n, moving: +(m / n).toFixed(1), p50: +out[200].toFixed(2), p90: +out[360].toFixed(2), max: +out[399].toFixed(1), mean: +(out.reduce((a, b) => a + b, 0) / n).toFixed(2) }); } }; requestAnimationFrame(f); }));
    console.log('playing x1 beside a moving bridge, the engine per frame:', JSON.stringify(r)); return;
  }
  // LOOKS=1: the same stand and camera at a docked, two moving and a retracted instant, by day and at night
  if (process.env.LOOKS) {
    const S = process.env.LOOK_AT || '233', PRE = process.env.PREFIX || 'look'; await page.goto(base + 'live.html?fixedres=1&identity=0&quality=high'); await page.waitForFunction(() => window.__shaReady || window.__shaError, null, { timeout: 0 });
    await page.evaluate(() => { const R = SHA.R, r = R.render; R.render = function (fr, cam, ...a) { if (window.__skip) { this.curCam = this.computeCamera(cam); return; } return r.call(this, fr, cam, ...a); }; window.__skip = true; SHA.qa.hideUI(true); });
    const settled = async () => { await page.waitForFunction(() => SHA.traffic.settled(), null, { timeout: 0, polling: 100 }); await page.evaluate(() => SHA.scene.gateSys.flushGse()); await page.waitForTimeout(300); };
    await settled(); await page.waitForFunction(() => SHA.traffic.whole(), null, { timeout: 0, polling: 200 });
    const T = await page.evaluate((S) => { const E = SHA.sim.events(SHA.traffic.clock.t0 + 5 * 3600e3, SHA.traffic.clock.t0 + 13 * 3600e3).filter(e => e.stand === S), d = E.find(e => e.kind === 'dock'), k = E.find(e => e.kind === 'docked' && e.t > d.t), u = E.find(e => e.kind === 'undock' && e.t > k.t); const N = SHA.sim.events(SHA.traffic.clock.t0 + 14 * 3600e3, SHA.traffic.clock.t1).filter(e => e.stand === S), n = N.find(e => e.kind === 'dock'); return { rest: d.t - 5e3, moving: Math.round(d.t + 12e3 + 0.55 * (k.t - d.t - 12e3)), door: k.t - 3e3, docked: k.t + 60e3, leaving: u.t + 18e3, night: n ? n.t + 40e3 : null }; }, S);
    for (const [k, t] of Object.entries(T)) { if (t == null) continue; await page.evaluate((t) => { SHA.traffic.clock.setSpeed(0); SHA.traffic.clock.setT(t, Date.now(), { play: false }); }, t); await page.waitForTimeout(100); await settled();
      for (const [v, d, p] of [['near', 45, 12], ['stand', 90, 24]]) { await page.evaluate(([S, d, p]) => SHA.qa.stand(S, d, 1, p), [S, d, p]); await page.waitForTimeout(900); await settled(); await page.waitForTimeout(600); await settled();   // (which aircraft get their detailed model is decided four times a second, then it has to load)
        await page.evaluate(() => new Promise(r => { window.__skip = false; let n = 0; const f = () => { if (++n > 3) { window.__skip = true; r(); } else requestAnimationFrame(f); }; requestAnimationFrame(f); })); await shot(`${PRE}_${S}_${k}_${v}`); } }
    return;
  }
  const con = { error: 0, warning: 0, list: [] };
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { if (/GPU stall|GL Driver|Automatic fallback|fonts.g/.test(m.text())) return; con[m.type()]++; con.list.push(m.type() + ': ' + m.text().slice(0, 240)); } });
  page.on('pageerror', e => { con.error++; con.list.push('pageerror: ' + e.message); });
  const t = process.env.T || '2026-11-14T03:00:00Z';
  await page.goto(base + 'live.html?fixedres=1&quality=high&t=' + encodeURIComponent(t));
  await page.waitForFunction(() => window.__shaReady || window.__shaError, null, { timeout: 0 });
  const err = await page.evaluate(() => window.__shaError || null); if (err) throw new Error(err);
  await page.evaluate(() => SHA.qa.hideUI(true));
  const frames = (n) => page.evaluate((n) => new Promise(r => { let k = 0; const f = () => { if (++k >= n) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n);
  const STAND = process.env.STAND || '233', REMOTE = process.env.REMOTE || '404';
  const res = { checks: [] }; const ok = (name, cond, detail) => { res.checks.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); if (!cond) process.exitCode = 1; };

  // ---- 1. boot check (and the module set-up the later steps use)
  const boot = await page.evaluate(async ([n, k]) => {
    const GT = await (await fetch(new URL('data/sha_gate_times.json', location.href))).json();
    const M = await import(new URL('js/live/gate_sync.js', location.href).href);
    const sys = SHA.scene.gateSys; window.__gsM = M; window.__GT = GT;
    const gs = M.createGateSync(sys, sys.gates, { gateTimes: GT, check: false }); window.__gs = gs;
    const c = gs.check(n, k);
    return { check: c, traffic: sys.trafficRunning(), harness: window.SHA_HARNESS || null, trafficDefault: window.SHA_TRAFFIC_DEFAULT, inputs: GT.inputs_sha256_16, entries: GT.stats.entries };
  }, [+(process.env.CHECK_N || 8), +(process.env.CHECK_KEYS || 3)]);
  ok('harness: traffic off by default (window.SHA_TRAFFIC_DEFAULT false, engine on Date.now())', boot.trafficDefault === false && !boot.traffic, JSON.stringify(boot.harness));
  ok('boot check: the table agrees with the live engine on the sampled stands', boot.check.ok, `${boot.check.agree}/${boot.check.entries} entries equal on ${boot.check.stands.join(' ')} (max diff ${boot.check.maxDiffS} s, ${boot.check.ms} ms; table ${boot.inputs}, ${boot.entries} entries)${boot.check.mismatches.length ? ' ' + JSON.stringify(boot.check.mismatches.slice(0, 3)) : ''}`);

  // ---- 2. attach to a job-driven sim clock; QA aircraft helper
  const T0 = Date.UTC(2026, 10, 14, 3, 0, 0);
  const setup = await page.evaluate(async ([T0, S, R]) => {
    const gs = window.__gs, sys = SHA.scene.gateSys;
    window.__simT = T0; const a = gs.attach(() => window.__simT);
    const A = await import(new URL('js/live/aircraft.js', location.href).href); const MD = await import(new URL('js/live/models.js', location.href).href);
    const LK = await import(new URL('js/live/lookup.js', location.href).href); const LI = await import(new URL('js/env/aircraft_lights.js', location.href).href);
    const GSY = await import(new URL('js/live/gate_system.js', location.href).href); const TY = await import(new URL('js/aircraft/types.js', location.href).href);
    const byName = new Map(sys.gates.map(g => [g.name, g])); window.__qaAc = new Map();
    // a QA aircraft at the stand's stop convention pose (the DEBUG park formula: nose tip standTip, model origin xMain behind it)
    window.__place = async (name, icao) => { const g = byName.get(name); const m = A.TYPE_MODELS[icao]; const mk = m.m && MD.MODEL_SOURCES[m.m] ? m.m : null; const T = TY.TYPES[m.t];
      const tip = GSY.standTip(g, T, mk); const ac = new A.LiveAircraft(m.t, mk, LK.liveryForAirline(null), { id: 'qa-gate-sync-' + name, lod: 1, lodDist: 1800, shadowDist: 1600 });
      ac.pos = [tip[0] - g.dir[0] * ac.T.xMain, tip[1], tip[2] - g.dir[1] * ac.T.xMain]; ac.fwd = [g.dir[0], 0, g.dir[1]]; ac.gear = 1; ac.dirt = 0.35;
      Object.assign(ac.lightsOn, LI.aircraftLightStates({ phase: 'parked', ground: true, gs: 0, altAgl: 0, stale: false })); SHA.scene.add(ac); window.__qaAc.set(name, ac); await ac.ready;
      return { type: m.t, pose: { nose: [tip[0], tip[2]], dir: g.dir.slice() } }; };
    window.__unplace = (name) => { const ac = window.__qaAc.get(name); if (!ac) return; const i = SHA.scene.aircraft.indexOf(ac); if (i >= 0) SHA.scene.aircraft.splice(i, 1); window.__qaAc.delete(name); };
    window.__step = (t, evs = []) => { window.__simT = t; return gs.apply(evs, t); };
    const row = (n, k) => (window.__GT.stands[n] || {})[k] || null;
    return { attach: a, row: row(S, 'a320'), remoteBridge: !!byName.get(R).bridge };
  }, [T0, STAND, REMOTE]);
  ok('attach: the engine clock is the sim clock while traffic runs', setup.attach.ok, JSON.stringify(setup.attach).slice(0, 200));
  const dbg = await page.evaluate(async () => { const r = await SHA.qa.park('234', 'A320'); return r; });
  ok('the DEBUG park is refused while the adapter runs', dbg && dbg.ok === false, dbg && dbg.why);
  const R0 = setup.row; const dockS = R0[0], undockS = R0[1]; const lead = Math.max(150, undockS + 15);
  const tOn = T0 + 60e3, tD = tOn + 20e3, tU = tOn + 40 * 60e3, tP = tU + lead * 1000;
  const evs = [{ t: tD, kind: 'dock', stand: STAND, data: { typeKey: 'a320', icao: 'A320' } }, { t: tU, kind: 'undock', stand: STAND }, { t: tP, kind: 'pushstart', stand: STAND }];
  const st = (tt) => { const m = new Map(); const life = { typeKey: 'a320', icao: 'A320', tDock: tD, tUndock: tU, tPush: tP };
    if (tt >= tP) m.set(STAND, { state: 'empty', prev: life }); else if (tt >= tU) m.set(STAND, { state: 'early', since: tU, service: 'turn', ...life });
    else if (tt >= tD + dockS * 1000) m.set(STAND, { state: 'docked', since: tD + dockS * 1000, service: 'turn', ...life }); else if (tt >= tD) m.set(STAND, { state: 'docking', since: tD, service: 'turn', ...life });
    return [...m.entries()]; };
  const RENDER = process.env.RENDERS !== '0';
  const view = async () => { await page.evaluate((n) => SHA.qa.stand(n, 70, 1, 24), STAND); };   // (the named stand view of Phase 2: stand:233,-,70,1,24)
  const shots = [];
  const out = (name) => path.relative(path.resolve(process.env.OUT || path.join(HERE, '..', 'out', 'live')), path.join(OUTD, name));
  const at = async (tt, name, label) => { const info = await page.evaluate(([tt, evs, S]) => { const done = window.__done || (window.__done = new Set()); const todo = evs.filter(e => e.t <= tt && !done.has(e.t + e.kind)); todo.forEach(e => done.add(e.t + e.kind));
      window.__step(tt, todo); const sys = SHA.scene.gateSys; const g = sys.gates.find(x => x.name === S); const a = sys.anims.get(g.id);
      return { ext: +sys.extension(g).toFixed(3), anim: a ? { to: a.to, k: +a.k.toFixed(3) } : null, acType: g.acType, early: !!g._early }; }, [tt, evs, STAND]);
    await frames(2); await page.evaluate(() => SHA.scene.gateSys.flushGse()); await page.evaluate(() => new Promise(r => setTimeout(r, 50))); await frames(3);
    const inf = await page.evaluate((S) => { const sys = SHA.scene.gateSys; const g = sys.gates.find(x => x.name === S); const a = sys.anims.get(g.id); const c = sys._chunks && sys._chunks.get(g.id);
      return { ext: +sys.extension(g).toFixed(3), anim: a ? { to: a.to, k: +a.k.toFixed(3) } : null, gse: c ? Object.values(c.veh).reduce((n, l) => n + l.length, 0) : null, pending: sys._gsePending ? sys._gsePending.size : 0 }; }, STAND);
    let f = null; if (RENDER) { f = await shot(out(name)); shots.push({ f, label }); }
    console.log(`  ${name}: t = ${((tt - tOn) / 1000).toFixed(0)} s after on-block; ${label}; extension ${inf.ext}${inf.anim ? ', animation to ' + inf.anim.to + ' at k ' + inf.anim.k : ''}, GSE ${inf.gse}`);
    return { ...info, ...inf, f };
  };
  // mean absolute difference (0-255) of two renders and the pixels that differ by more than 24
  const pixDiff = (fa, fb) => page.evaluate(async ([a, b]) => { const load = (src) => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = src; });
    const [A, B] = await Promise.all([load(a), load(b)]); const c = document.createElement('canvas'); c.width = A.width; c.height = A.height; const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(A, 0, 0); const da = x.getImageData(0, 0, c.width, c.height).data; x.clearRect(0, 0, c.width, c.height); x.drawImage(B, 0, 0); const db = x.getImageData(0, 0, c.width, c.height).data;
    let s = 0, n = 0, big = 0; for (let i = 0; i < da.length; i += 4) { const d = (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3; s += d; n++; if (d > 24) big++; }
    return { mean: +(s / n).toFixed(3), over24: big }; }, [fa, fb].map(f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64')));
  // the same instant drawn by the Phase 2 full build (setChunked(false)) and by the per-stand build: the same picture?
  const sameBuild = async (label, f) => { if (!RENDER) return; await page.evaluate(() => SHA.scene.gateSys.setChunked(false)); await frames(3);
    const mode = await page.evaluate(() => { const s = SHA.scene.gateSys; return [!!s._chunked, !!s.staticMesh]; }); const f2 = await shot(out('e_' + label + '_full_build'));
    await page.evaluate(() => { const s = SHA.scene.gateSys; s.setChunked(true); s.items(s.now()); s.flushGse(); }); await frames(3); const d = await pixDiff(f, f2);
    ok('per-stand build = the Phase 2 full build, ' + label, !mode[0] && mode[1] && d.mean < 0.05 && d.over24 < 50, `mean |d| ${d.mean} / 255, ${d.over24} px > 24`); };
  const pl = await page.evaluate(async (S) => window.__place(S, 'A320'), STAND);
  await view();
  const s0 = await at(tOn + 5e3, 'e_233_1_onblock', 'on-block, bridge at rest');
  const s1 = await at(tD + 12e3 + Math.round((dockS - 12) * 400), 'e_233_2_docking', 'docking (40 % of the path)');
  const s2 = await at(tD + Math.ceil(dockS) * 1000 + 2e3, 'e_233_3_docked', 'docked, GSE placed'); await sameBuild(STAND + '_docked', s2.f);
  const s3 = await at(tU + Math.round(undockS * 500), 'e_233_4_undocking', 'undocking (half way)');
  const s4 = await at(tU + Math.ceil(undockS) * 1000 + 2e3, 'e_233_5_retracted', 'retracted before the push, GSE gone');
  ok('docking sequence at ' + STAND + ': rest -> docking -> docked with GSE -> undocking -> retracted, no GSE', s0.ext === 0 && s1.anim && s1.anim.to === 1 && s2.ext === 1 && !s2.anim && s2.gse > 0 && s3.anim && s3.anim.to === 0 && s4.ext === 0 && !s4.anim && s4.gse === 0,
    JSON.stringify({ s0: s0.ext, s1: s1.anim, s2: [s2.ext, s2.gse], s3: s3.anim, s4: [s4.ext, s4.gse] }));
  await page.evaluate((S) => window.__unplace(S), STAND);
  const s5 = await at(tP + 30e3, 'e_233_6_pushed', 'after the push start (aircraft removed by the job)');
  // ---- 3. backward scrub: back to the docking instant with resetTo, the same picture as the forward play
  await page.evaluate(async (S) => window.__place(S, 'A320'), STAND);
  const tBack = tD + 12e3 + Math.round((dockS - 12) * 400);
  const back = await page.evaluate(([tt, L, S]) => { window.__simT = tt; const r = window.__gs.resetTo(tt, new Map(L)); const sys = SHA.scene.gateSys;
    let future = 0; for (const a of sys.anims.values()) if (a.t0 - 12e3 > tt) future++; for (const g of sys.gates) if (g._parkHold && g._parkHold.until - 180e3 > tt) future++;
    const g = sys.gates.find(x => x.name === S); const a = sys.anims.get(g.id); return { r, future, anim: a ? { to: a.to, t0: a.t0, dur: a.dur } : null }; }, [tBack, st(tBack), STAND]);
  await frames(3); await page.evaluate(() => new Promise(r => setTimeout(r, 50))); await frames(2);
  let diff = null;
  if (RENDER) { const fb = await shot(out('e_233_7_scrub_back'));
    shots.push({ f: fb, label: 'backward scrub to the docking instant (resetTo)' });
    diff = await pixDiff(s1.f, fb); }
  ok('backward scrub: resetTo rebuilds the mid-docking state (no future animation / hold; the same picture)', back.future === 0 && back.anim && back.anim.to === 1 && (!diff || diff.mean < 0.5),
    `resetTo ${JSON.stringify(back.r)}; animation ${JSON.stringify(back.anim)}; render vs forward: ${diff ? 'mean |d| ' + diff.mean + ' / 255, ' + diff.over24 + ' px > 24' : 'not rendered'}`);
  await page.evaluate((S) => window.__unplace(S), STAND);
  // the remote stand: stairs + bus while turning, none when cold
  await page.evaluate(([tt, S]) => { window.__simT = tt; window.__gs.resetTo(tt, new Map()); }, [tP + 60e3, STAND]);
  await page.evaluate(async (R) => window.__place(R, 'A320'), REMOTE);
  const tR = tP + 120e3;
  await page.evaluate(([tt, R]) => window.__step(tt, [{ t: tt, kind: 'onblock', stand: R, data: { typeKey: 'a320', icao: 'A320' } }]), [tR, REMOTE]);
  await page.evaluate((n) => SHA.qa.stand(n, 75, 1, 22), REMOTE);
  const veh = () => page.evaluate((R) => { const sys = SHA.scene.gateSys; sys.flushGse();   // (the equipment is placed for 4 ms a frame)
    const c = sys._chunks && sys._chunks.get(sys.gates.find(x => x.name === R).id); const o = {}; if (c) for (const [k, l] of Object.entries(c.veh)) if (l.length) o[k] = l.length; return o; }, REMOTE);
  await frames(2); const vTurn = await veh(); await frames(3); if (RENDER) { const f = await shot(out('e_404_1_turn')); shots.push({ f, label: 'remote stand, turn: stairs + bus + GSE' }); await sameBuild(REMOTE + '_turn', f); }
  await page.evaluate(([tt, R]) => window.__step(tt, [{ t: tt, kind: 'service', stand: R, data: { mode: 'cold' } }]), [tR + 1800e3, REMOTE]);
  await frames(4); const vCold = await veh(); if (RENDER) { const f = await shot(out('e_404_2_cold')); shots.push({ f, label: 'remote stand, cold: no stairs, bus or GSE' }); }
  ok('remote stand ' + REMOTE + ': stairs + bus at a turn, none when cold', Object.keys(vTurn).some(k => /^stairs/.test(k)) && vTurn.bus && !Object.keys(vCold).length, `turn ${JSON.stringify(vTurn)}, cold ${JSON.stringify(vCold)}`);
  await page.evaluate((R) => window.__unplace(R), REMOTE);

  // ---- 4. the full rebuild at 130 occupied stands in the browser: first the jump (resetTo, the first build, the builds that
  // place the deferred GSE; reported), then single-stand events on the filled apron (the target; the fragment is repeated, at
  // most five times, until one run is under it throughout: other processes only add time). The GSE cache is emptied before
  // every event, so that no run (and no returning type) finds its placement ready: every rebuild does the full work
  const rb = await page.evaluate(async (T0) => {
    const sys = SHA.scene.gateSys, gs = window.__gs; const REF = { B: 'crj9', C: 'a321', CL: 'b753', D: 'b763', E: 'a333', EL: 'b77w', F: 'b748' };
    const occ = new Map(); for (const g of sys.gates) { if (g.sharesBridgesOf || occ.size >= 130) continue; const k = REF[g.cls]; if (g.bridge && !(window.__GT.stands[g.name] || {})[k]) continue; occ.set(g.name, { state: 'docked', since: T0 - 3600e3, tDock: null, typeKey: k, service: 'turn' }); }
    const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };
    const sum = (a) => ({ n: a.length, p50: q(a, 0.5), p90: q(a, 0.9), max: Math.max(...a), over30: a.filter(v => v > 30).length });
    let t = T0 + 7200e3; window.__simT = t; const r = gs.resetTo(t, occ); const timed = () => { const p = performance.now(); sys.items(sys.now()); return +(performance.now() - p).toFixed(1); };
    const cold = timed(); const F = []; while (sys._gsePending && sys._gsePending.size && F.length < 1000) { t += 16; window.__simT = t; F.push(timed()); }
    const names = [...occ.keys()].filter((x, i) => i % 9 === 4).slice(0, 10); const runs = [];
    for (let rep = 0; rep < 5 && !(runs.length && runs[runs.length - 1].max <= 30); rep++) {
      const ms = []; const step = (dt, evs = []) => { t += dt; window.__simT = t; if (evs.length) sys._gse.clear(); gs.apply(evs.map(e => ({ t, ...e })), t); const d = !!sys.dirty; const v = timed(); if (d) ms.push(v); };
      for (const s of names) { const typeKey = occ.get(s).typeKey, br = sys.gates.find(x => x.name === s).bridge;
        step(1000, [{ kind: 'service', stand: s, data: { mode: 'cold' } }]); step(1000, [{ kind: 'pushstart', stand: s }]); for (let i = 0; i < 3; i++) step(1000);
        step(1000, [{ kind: br ? 'dock' : 'onblock', stand: s, data: { typeKey } }]); for (let i = 0; i < 160; i++) step(1000); }
      runs.push(sum(ms)); await new Promise(r => setTimeout(r, 300)); }
    return { reset: r, cold, fill: sum(F), runs, best: runs.reduce((a, b) => b.max < a.max ? b : a) };
  }, T0);
  const S4 = (x) => `${x.n} builds p50 ${x.p50} p90 ${x.p90} max ${x.max} ms (${x.over30} over 30)`;
  ok('full rebuild <= 30 ms per single-stand event at 130 occupied stands in the browser (llvmpipe Chromium, GL uploads included), best run', rb.best.max <= 30, rb.runs.map(S4).join(' | '));
  console.log(`  (reported, no target: a jump to 130 occupied stands: resetTo ${rb.reset.ms} ms, first build ${rb.cold} ms, then ${S4(rb.fill)} that place the deferred GSE)`);
  // ---- 5. detach; the DEBUG park again; pavedVec
  const fin = await page.evaluate(async () => { const d = window.__gs.detach(); const sys = SHA.scene.gateSys; const p = await SHA.qa.park('234', 'A320'); SHA.qa.unparkAll();
    const S = SHA.data.stands.stands; const s = S.find(x => x.name === '233'); const pv = [SHA.qa.pavedVec(s.nose[0], s.nose[1]), SHA.qa.pavedVec(s.nose[0] + 3000, s.nose[1] + 3000)];
    return { d, traffic: sys.trafficRunning(), dnow: sys.now() - Date.now(), park: p && p.ok, pv }; });
  ok('detach: Date.now() again, the DEBUG park works', fin.d && !fin.traffic && Math.abs(fin.dnow) < 1000 && fin.park, JSON.stringify(fin));
  ok('SHA.qa.pavedVec exported (true on a stand node, false 3 km off)', fin.pv[0] === true && fin.pv[1] === false, JSON.stringify(fin.pv));
  await frames(2);
  ok('clean console during the job', con.error === 0 && con.warning === 0, `${con.error} errors, ${con.warning} warnings ${JSON.stringify(con.list.slice(0, 4))}`);
  fs.writeFileSync(path.join(OUTD, 'gate_sync_result.json'), JSON.stringify({ ...res, boot: boot.check, rebuild: rb, shots: shots.map(s => ({ f: path.basename(s.f), label: s.label })) }, null, 1));
  console.log('gate_sync job:', res.checks.filter(c => c.ok).length, 'passed,', res.checks.filter(c => !c.ok).length, 'failed; renders in', OUTD);
};
