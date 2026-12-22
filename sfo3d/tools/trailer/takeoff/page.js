// Page side of film.mjs: a virtual clock, a fixed simulation grid and single frame draws for the unmodified app.
// Loaded before the app (film.mjs serves live3.html with this script, the replay shim and the pack in front).
//
// Why poses do not depend on the session: the app's own per-frame loop is split in two.
//   * The simulation (replay events, js/live/traffic.js update(), js/live/ground.js resolve(), js/live/gates.js step()) runs on
//     ONE grid, TICK ms apart from the pack's first event, whatever is drawn, how often, and in which session.
//   * A draw at film time T never advances it: the drawn aircraft states are interpolated between the two grid states
//     around T, the bridges are evaluated at T, and update/resolve/step are no-ops while the app's own tick() runs.
// So the pose at T is a function of the pack and T only. Loading (models, liveries, shaders, bakes) runs in real time
// while the virtual clock stands still before the first event.
(function () {
  'use strict';
  const B = window.SFO_FILM_BOOT; if (!B) return;
  const TICK = 100;                                         // ms: the engine's own integration step (traffic.js update: <= 0.1 s)
  const Real = { Date: window.Date, perf: performance.now.bind(performance), st: window.setTimeout.bind(window),
    raf: window.requestAnimationFrame.bind(window), fetch: window.fetch.bind(window) };
  let vnow = B.epoch, vperf = 1000, mode = 'load', frozenPerf = false;
  // ---------------------------------------------------------------- clock, timers, animation frames
  class VDate extends Real.Date { constructor(...a) { if (a.length) super(...a); else super(Math.floor(vnow)); } static now() { return vnow; } }
  window.Date = VDate;
  Object.defineProperty(performance, 'now', { configurable: true, value: () => vperf });
  // intervals (the replay shim's delivery, METAR / route polls) belong to the simulation: they fire only on its grid, in
  // creation order. Timeouts are used by loaders and overlays only (grep setTimeout js/): they stay in real time.
  const iv = new Map(); let nIv = 1;
  window.setInterval = (fn, ms, ...a) => { const id = 1e6 + nIv++; iv.set(id, { fn, a, ms: Math.max(1, +ms || 1), due: vnow + Math.max(1, +ms || 1) }); return id; };
  const ci = window.clearInterval.bind(window); window.clearInterval = (id) => { if (!iv.delete(id)) ci(id); };
  // the app's loop (tick, js/live/app.js) waits for the next draw; everybody else (three.js polls for compiled programs and for
  // read-backs, its frame counter) goes on in real time, or loading would stand still between two draws
  let rafQ = [], rafP = [];
  window.requestAnimationFrame = (cb) => { if (mode === 'load') return Real.raf(() => cb(vperf)); (cb.name === 'tick' ? rafQ : rafP).push(cb); return 1; };
  const pump = () => { if (rafP.length) { const q = rafP; rafP = []; for (const cb of q) cb(vperf); } Real.st(pump, 16); }; pump();
  window.cancelAnimationFrame = () => { };
  // no unseeded randomness anywhere (three.js uses it for ids only)
  let seed = 0x5f0a28; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const chan = new MessageChannel(); const hopQ = []; chan.port1.onmessage = () => hopQ.shift()(); const hop = () => new Promise(r => { hopQ.push(r); chan.port2.postMessage(0); });
  const sleep = (ms) => new Promise(r => Real.st(r, ms));
  try { if (B.parked) localStorage.setItem(B.storeKey, JSON.stringify(B.parked)); else localStorage.removeItem(B.storeKey); } catch (e) { }

  const F = window.SFOFilm = { TICK, B, loads: 0, api: 0, log: [] };
  // film-only hook of js/live/app.js: while it is set, the app's simulated time (light flashes, water) is film time
  const hook = window.SFO_FILM = { simT: 0 };
  // called right after the replay shim: relay answers become plain objects (their bodies resolve in microtasks, so one
  // macrotask later every consumer has finished), other requests are counted as loads
  F.wrapFetch = () => {
    const f = window.fetch;
    window.fetch = async (input, init) => {
      const u = String(input && input.url || input);
      if (/(^|\/)api\//.test(u)) { F.api++; try { const r = await f(input, init), txt = await r.text(); return { ok: r.ok, status: r.status, headers: r.headers, text: async () => txt, json: async () => JSON.parse(txt) }; } finally { F.api--; } }
      F.loads++; try { return await f(input, init); } finally { F.loads--; }
    };
  };
  // ---------------------------------------------------------------- simulation grid
  let k = 0, D = 0, A = null, Bs = null, S = null; const orig = {};
  const tOf = (kk) => (B.epoch + kk * TICK - D) / 1000 - B.F0;            // film time (s after F0) shown at grid step kk
  const snap = () => { const m = new Map(); for (const [h, tr] of S.traffic.tracks) if (tr.disp.valid) m.set(h, Object.assign({}, tr.disp)); return m; };
  const dirtySnap = () => { if (S.gateSys.dirty) keep = orig.foot(); }; let keep = null;
  F.start = async (opt) => {
    S = window.SFO; const T = S.traffic, G = S.gateSys;
    // the renderer builds its static scene (bakes, programs, signs, bridges) on its first frames: they run in real time, before
    // the clock starts. Then the loop is held, and the 3-D buildings finish loading without frames in between.
    const w0 = Real.perf(); const until = async (f, max) => { let w = [], said = 10000; for (;;) { w = f().filter(Boolean); const t = Real.perf() - w0; if (!w.length || t > max) return w; if (t > said) { said = t + 15000; console.warn('[film] waiting for ' + w.join(', ') + ' (frame ' + S.R.frames + ')'); } await sleep(100); } };
    const n1 = await until(() => { const R = S.R; return [!R.ready && 'renderer', !R.built && 'static scene', !R.compiled && 'programs', !R.bridges && 'bridges', R.bakes && R.bakes.pending && 'bakes ' + R.bakes.pending, R.pendingSigns && R.pendingSigns.length && 'signs', R.isComplete && !R.isComplete() && 'incomplete']; }, 120000); const w1 = Real.perf();
    mode = 'step'; for (let i = 0; i < 1500 && !rafQ.length; i++) await sleep(20);
    const n2 = await until(() => { const b = S.R.b3d; return [!b ? 'b3d' : b.mode !== 'off' && (!b.done || b.pending) && 'b3d ' + (b.pending || 'start')]; }, 300000);
    if (!rafQ.length) throw new Error('the app loop did not hand over'); F.gc();
    // a constant display delay: longer than the live app's 1-3 s, so that positions are interpolated between real reports
    // rather than dead-reckoned (the app's own ATC-delay setting does the same)
    T.adaptDelay = false; T.delay = T.delayTarget = opt.delay * 1000 / 2; T.audioDelay = T.audioDelayTarget = opt.delay * 1000 / 2; D = T.delay + T.audioDelay;
    orig.update = T.update.bind(T); orig.resolve = S.physics.resolve.bind(S.physics); orig.step = G.step.bind(G); orig.foot = G.aircraftFootprints ? G.aircraftFootprints.bind(G) : () => [];
    T.update = () => { }; S.physics.resolve = () => { };
    // (the vehicles around a stand are placed against the footprints at the grid step that changed the stand, not at
    // whichever draw comes next)
    G.aircraftFootprints = () => keep || orig.foot();
    // bridges at the draw time: the positions of js/live/gates.js step(), without its state transitions
    G.step = (now) => {
      for (const a of G.anims.values()) { const u = Math.min(1, Math.max(0, (now - a.t0) / a.dur)); a.k = a.from + (a.to - a.from) * u; }
      if (G.settles) for (const [b, st] of G.settles) { const u = Math.min(1, Math.max(0, (now - st.t0) / st.dur)); b.hRest = st.from + (b.h0 - st.from) * u; }
      G._now = now; return !!(G.anims.size || (G.settles && G.settles.size) || (G.parks && G.parks.size));
    };
    const fr = S.scene.frame.bind(S.scene); S.scene.frame = (t, p) => fr(hook.simT, p);
    const rr = S.R.render.bind(S.R); S.R.render = (f, c, t, post) => (F.noGpu ? (F.lastC || { vpNear: new Array(16).fill(0), vp: new Array(16).fill(0), pos: (F.cam || c).pos, fov: 0.8 }) : (F.lastC = rr(f, F.cam || c, hook.simT, post)));
    const cm = S.rig.camera.bind(S.rig); S.rig.camera = () => F.cam || cm();
    // the coloured dots of vehicles and of aircraft without a 3-D model are user interface, not things on the airport
    const SL = S.scene.staticLights; if (SL) for (let i = 0; i < SL.length; i++) { const f = SL[i]; if (typeof f === 'function') SL[i] = (...a) => { const L = f(...a); return L && L.some && L.some(q => q.marker) ? L.filter(q => !q.marker) : L; }; }
    if (F.noGpu === undefined) F.noGpu = false;
    for (const e of iv.values()) e.due = B.epoch + e.ms;
    F.X = await import('/js/env/atmo/exposure.js');
    if (S.R.acr && S.R.acr.livCache) S.R.acr.livCache.evict = () => { };                       // (an evicted livery would come back some frames later)
    const b = S.R.b3d; if (b && b._nearUpdate) { orig.near = b._nearUpdate.bind(b); b._nearUpdate = () => { }; }   // (files are loaded and released between shots only: F.near)
    return { delay: D / 1000, T0: tOf(0), scene_s: +((w1 - w0) / 1000).toFixed(1), buildings_s: +((Real.perf() - w1) / 1000).toFixed(1), not_ready: [...n1, ...n2] };
  };
  async function step() {
    k++; vnow = B.epoch + k * TICK; vperf += TICK;
    for (const e of [...iv.values()]) while (e.due <= vnow) { e.due += e.ms; e.fn(...e.a); if (F.api) { while (F.api) await hop(); await hop(); } }
    orig.update(vnow, TICK / 1000); orig.resolve(S.traffic, TICK / 1000);
    orig.step(vnow); dirtySnap();
    if (F.onTick) F.onTick(tOf(k));
  }
  // run the grid until the two states around film time T are at hand
  F.simTo = async (T, budgetMs = 1e9) => {
    const t0 = Real.perf(); let n = 0;
    if (A && T < tOf(k - 1) - 1e-6) throw new Error('film time goes back: ' + T + ' < ' + tOf(k - 1).toFixed(3) + ' (needs a new session)');
    while (tOf(k) <= T) { if (tOf(k + 1) > T) { A = snap(); await step(); Bs = snap(); } else await step(); n++; if (n % 20 === 0) await hop(); if (Real.perf() - t0 > budgetMs) break; }
    return { k, T: tOf(k), n, ms: Math.round(Real.perf() - t0), done: tOf(k) > T };
  };
  const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  const ANG = { hdg: 1, roll: 1, pitch: 1 };
  function pose(T) {
    const u = Math.min(1, Math.max(0, (T - tOf(k - 1)) / (TICK / 1000)));
    for (const [h, tr] of S.traffic.tracks) {
      const b = Bs.get(h); if (!b) continue; const a = A.get(h); if (!a) { Object.assign(tr.disp, b); continue; }
      const d = tr.disp; for (const q in b) { const x = a[q], y = b[q]; d[q] = typeof x === 'number' && typeof y === 'number' ? (ANG[q] ? x + wrap(y - x) * u : x + (y - x) * u) : (u < 0.5 ? x : y); }
    }
    return u;
  }
  const unpose = () => { for (const [h, tr] of S.traffic.tracks) { const b = Bs.get(h); if (b) Object.assign(tr.disp, b); } };
  F.poseOf = (hex) => { const tr = S.traffic.tracks.get(hex); if (!tr || !tr.disp.valid) return null; const d = tr.disp;
    return { x: d.x, y: d.y, z: d.z, hdg: d.hdg, pitch: d.pitch || 0, roll: d.roll || 0, gs: d.gs || 0, vs: d.vs || 0, gear: d.gear, flaps: d.flaps, spoilers: d.spoilers, ground: !!d.ground, alpha: d.alpha, phase: tr.phase, m: tr.m.phase, ex: d.extrap || 0 }; };
  // one draw at film time T with camera c = {pos, target, fov (rad), near, far, shadowSplits, up}; ctr = global frame number
  F.draw = (T, c, ctr, hexes) => {
    const E = S.R.engine; if (tOf(k) < T || tOf(k - 1) > T + 1e-6) throw new Error('draw outside the grid interval: ' + T);
    // (every draw is one second of wall clock to the renderer: its lamp ramp and its registration uploads, at most two a
    // second, are then done on the first frame that needs them, in every session)
    vperf += 1000; pose(T); vnow = (T + B.F0) * 1000 + D; hook.simT = T + 1000; F.cam = c;
    // every per-frame counter is the film's own frame number: temporal AA jitter, AO rotation, shadow filter rotation
    if (ctr != null && E) { E.frameNo = ctr + 8; S.R.frames = ctr + 8; if (E.traaNode) E.traaNode._jitterIndex = ctr % 32; if (E.shadowFrame) E.shadowFrame.value = ctr % 64; if (S.R.b3d) S.R.b3d.frame = ctr; }
    const W = window.SFO_TRAA_WEIGHT; if (W && !F.noGpu) W.value = Math.max(0.05, 1 / ++F.history);   // (F.history: frames in the temporal AA's memory, see browser.mjs filmThree)
    // three.js does its once-a-frame work (temporal AA, motion vectors) when its frame counter has moved on: exactly one step per
    // draw, not whenever its own animation loop comes round
    if (!F.noGpu) S.R.engine.renderer._nodes.nodeFrame.update();
    const q = rafQ; rafQ = []; for (const cb of q) cb(vperf);
    const out = {}; for (const h of hexes || []) out[h] = F.poseOf(h);
    unpose(); vnow = B.epoch + k * TICK;
    return out;
  };
  // temporal anti-aliasing starts anew: no trace of what was drawn before
  F.history = 0; F.newHistory = () => { const t = S.R.engine.traaNode; if (t && t._historyRenderTarget) t._historyRenderTarget.setSize(8, 8); F.history = 0; };
  // the frame just drawn, bottom-up RGBA (same task as the draw: the drawing buffer is still there)
  // (two buffers in turn: one is still being sent while the next picture is drawn)
  const pxs = [null, null]; let pxi = 0;
  F.read = () => {
    const r = S.R.engine.renderer, gl = r.backend.gl; if (!gl) throw new Error('not the WebGL 2 backend');
    if (gl.isContextLost()) throw new Error('WebGL context lost');
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; pxi ^= 1; if (!pxs[pxi] || pxs[pxi].length !== w * h * 4) pxs[pxi] = new Uint8Array(w * h * 4); const px = pxs[pxi];
    const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), pb = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); if (pb) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); if (pb) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
    return { w, h, px };
  };
  // As a Blob: a plain body goes through the debugging protocol as text (0.7 s for a 1440p picture instead of 0.05). The browser keeps a Blob until the
  // garbage collector finds it, so that is called after every 400 MB.
  let blobs = 0; F.send = (url, px) => { blobs += px.length; if (blobs > 4e8) { blobs = 0; F.gc(); } return Real.fetch(url, { method: 'POST', body: new Blob([px]) }); };
  // The canvas is hidden meanwhile: the browser would put every picture on its own (virtual) screen, a copy nobody looks at.
  F.shoot = async (list, hexes, url) => {                     // the sub-frames of one output frame
    const out = [], cv = S.R.engine.renderer.domElement; let sent = null; const done = async () => { if (!sent) return; const a = await sent; sent = null; if (!a.ok) throw new Error('frame upload ' + a.status); };
    cv.style.visibility = 'hidden';
    for (const s of list) {
      const t0 = Real.perf(); await F.simTo(s.T); const t1 = Real.perf();
      const p = F.draw(s.T, s.cam, s.ctr, hexes); const t2 = Real.perf(); let t3 = t2, t4 = t2, w = 0, h = 0;
      if (url && !s.skip) { const r = F.read(); w = r.w; h = r.h; t3 = Real.perf(); await done(); sent = F.send(url + '&w=' + w + '&h=' + h, r.px); t4 = Real.perf(); }   // (one at a time: they arrive in order)
      out.push({ T: s.T, pose: p, ms: [t1 - t0, t2 - t1, t3 - t2, t4 - t3].map(v => Math.round(v)), w, h });
    }
    await done(); return out;
  };
  // ---------------------------------------------------------------- loading, light, exposure
  F.busy = () => {
    const R = (S || window.SFO).R, b = R.b3d; const why = [];
    if (F.loads) why.push('requests ' + F.loads);
    if (R.isComplete && !R.isComplete()) why.push('renderer');
    if (b && (!b.done || b.pending)) why.push('b3d ' + (b.pending || 'start'));
    if (F.cam && b && !b.settled(F.cam.pos)) why.push('b3d near');
    if (document.getElementById('loading')) why.push('overlay');
    const cp = F.cam ? F.cam.pos : null;
    if (cp && R.acr) for (const [ac, e] of R.acr.entries) { const d = Math.hypot(cp[0] - ac.pos[0], cp[1] - ac.pos[1], cp[2] - ac.pos[2]);
      if (d < ac.lodDist && ac.visible !== false && ac.modelKey && !(e.real && e.real.visible)) why.push('aircraft ' + ac.id); }
    return why;
  };
  // buildings near a camera path are loaded before its first frame, and every level-of-detail switch is walked from the
  // shot's first frame on, so a resumed chunk holds the same levels as an uninterrupted one
  F.near = async (path) => { const b = S.R.b3d; if (!b || b.mode === 'off') return 0; let n = 0; const T3 = S.R.engine.camera.position.constructor;
    for (const p of path) for (let i = 0; i < 400 && !b.settled(p); i++) { orig.near(new T3(p[0], p[1], p[2])); await sleep(100); if (++n % 40 === 0) F.gc(); } if (n) F.gc(); return n; };
  // decoded images live in the graphics process until the garbage collector finds their owners: some 4 GB while the building files load
  F.gc = () => { if (window.gc) window.gc(); };
  F.walkLod = (path) => { const b = S.R.b3d; if (!b || b.mode === 'off') return; const T3 = S.R.engine.camera.position.constructor; const far = new T3(1e6, 1e5, 1e6);
    for (const St of b.sets) b._setLod(St, far); for (const p of path) { const v = new T3(p[0], p[1], p[2]); for (const St of b.sets) b._setLod(St, v); } };
  F.light = async (iso, ev, force) => {
    const c = S.envCore.clock; const ms = iso ? Real.Date.parse(iso) : null; const same = F._light === iso; F._light = iso; c.overrideT = ms;
    if (!same || force) S.applyEnv(vnow, true);
    const R = S.R; R.fixedEV = ev == null ? null : ev; R.pinPre = ev == null ? null : F.X.preExposure(0, F.X.exposureForEV(ev) * (R.exposureScale || 1));
  };
  F.info = () => { const R = S.R, st = S.env(); const L = {}; for (const u of Object.keys(R.b3d ? R.b3d.units : {})) L[u] = 1;
    return { tier: R.tier, W: R.W, H: R.H, evUsed: R.evUsed, metered: R.ae && R.ae.metered, pre: R.pre, expoTotal: R.expoTotal, tEnv: st && st.tEnv, sun: st && st.sun ? { el: +st.sun.el.toFixed(3), az: +(st.sun.az || 0).toFixed(3) } : null, metar: st && st.wx && st.wx.raw || null, b3d: R.b3d ? { kind: R.b3d.kind, units: Object.keys(L), failed: R.b3d.failed } : null, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, texMB: Math.round((R.engine.renderer.info.memory.texturesSize || 0) / 1048576) }; };
  // shader programs held by three.js: counts, and how many would be left without the running numbers in their names
  F.programs = () => { const p = S.R.engine.renderer._pipelines, o = { pipelines: p.caches.size }; for (const k of ['vertex', 'fragment']) { const c = [...p.programs[k].keys()], h = (t) => { let a = 0x811c9dc5; for (let i = 0; i < t.length; i++) a = Math.imul(a ^ t.charCodeAt(i), 0x01000193) >>> 0; return a.toString(16) + t.length; };
    const n = c.map(t => t.replace(/(NodeBuffer_|buffer)\d+/g, '$1#')); o[k] = { n: c.length, kB: Math.round(c.reduce((a, t) => a + t.length, 0) / 1024), distinct: new Set(n.map(h)).size, hashes: n.map(h) }; o[k].src = c; } return o; };
  // state digest: every drawn aircraft and every bridge at the current grid step (the determinism test compares it)
  F.digest = () => {
    let h1 = 0x811c9dc5, n = 0; const put = (s) => { for (let i = 0; i < s.length; i++) { h1 ^= s.charCodeAt(i); h1 = Math.imul(h1, 0x01000193) >>> 0; } n++; };
    for (const h of [...S.traffic.tracks.keys()].sort()) { const tr = S.traffic.tracks.get(h), d = tr.disp; put(h + tr.phase + (tr.gate ? tr.gate.name : '') + (d.valid ? ['x', 'y', 'z', 'hdg', 'pitch', 'roll', 'gs', 'gear', 'alpha'].map(q => (d[q] ?? 0).toFixed(9)).join() : '-')); }
    for (const g of S.gateSys.gates) { const a = S.gateSys.anims.get(g.id); put(g.id + (g.acType || '') + (a ? (a.k || 0).toFixed(9) + a.t0 : '')); }
    return { k, T: tOf(k), hash: h1.toString(16), n, tracks: S.traffic.tracks.size };
  };
  F.real = Real; F.sleep = sleep; F.hop = hop;
})();
