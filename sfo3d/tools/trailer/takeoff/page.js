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
    F.X = await import('/js/env/atmo/exposure.js'); F.L = await import('/js/env/aircraft_lights.js'); F.G = await import('/js/live/stats.js');
    if (S.R.acr && S.R.acr.livCache) S.R.acr.livCache.evict = () => { };                       // (an evicted livery would come back some frames later)
    const b = S.R.b3d; if (b && b._nearUpdate) { b._nearUpdate = () => { }; b._setLod = () => { }; }   // (which files are in and which level is drawn is settled once per shot: F.detail)
    const ac = S.R.acr; if (ac) { const gf = ac.geometryFor.bind(ac); ac.geometryFor = (M) => mend(gf(M)); const up = ac.update.bind(ac); ac.update = (a, c) => { up(a, F.tele === 1 ? c : [0, 1, 2].map(i => a.pos[i] + (c[i] - a.pos[i]) / F.tele)); thin(ac, a, c); fanBlur(ac, a); }; }
    // three.js leaves out, without a word, whatever has no finished shader program yet: every draw counts them
    const PL = S.R.engine.renderer._pipelines, ir = PL.isReady.bind(PL); PL.isReady = (o) => { const r = ir(o); if (!r) F.left++; return r; };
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
    return { x: d.x, y: d.y, z: d.z, hdg: d.hdg, pitch: d.pitch || 0, roll: d.roll || 0, gs: d.gs || 0, vs: d.vs || 0, gear: d.gear, flaps: d.flaps, spoilers: d.spoilers, lift: d.lift || 0, ground: !!d.ground, alpha: d.alpha, phase: tr.phase, m: tr.m.phase, ex: d.extrap || 0 }; };
  // A lost context stays lost for three.js (Renderer._isDeviceLost: every later render() returns at once), also when the browser has given the canvas a
  // new one and gl.isContextLost() is false again: from then on every picture is black and nothing says so (22 Dec: memory ran out during the simulation
  // before the first frame, four chunks of black pictures were written as done).
  F.alive = () => { const r = S.R.engine.renderer, gl = r.backend.gl; if (r._isDeviceLost || !gl || gl.isContextLost()) throw new Error('WebGL context lost'); };
  // one draw at film time T with camera c = {pos, target, fov (rad), near, far, shadowSplits, up}; ctr = global frame number
  // Fans in the exposure of a picture (sub = [which, of how many sub-frames, seconds of the exposure, picture]): at take-off power 15 blades pass a point while
  // the shutter is open, and the few sub-frames fell on nearly the same place between two blades: a fan of standing blades with fine lines in them. Where at
  // least one whole blade passes, the sub-frames share the gap between two blades evenly, the next picture's in the middle of this one's. Whole blades (the
  // spiral on the spinner) stay as turned. A slower fan is left alone.
  const BLADES = { b77w: 22, b772: 22, b788: 18, a359: 22 }, REV = 2355 / 60;   // (GE90, GEnx-1B, Trent XWB; the round engines bring theirs; REV as in js/anim/wheelspin.js)
  function fanBlur(acr, a) {
    const q = F.sub, e = acr.entries.get(a); if (!q || q[1] < 2 || !e || !e.real || !e.real.visible || a.fanP === undefined) return; const tr = S.traffic.tracks.get(a.id), M = a.model; if (!tr || !M) return;
    const Z = (M.fans && M.fans[0] && M.fans[0].blades) || BLADES[M.key]; if (!Z) return;
    for (const [u, n1] of [['fanP', tr.disp.n1P], ['fanS', tr.disp.n1S]]) if (n1 * REV * q[2] * Z > 1) e.U[u] = ((Math.round(a[u] * Z) + (q[0] + 0.5 + (q[3] & 1) * 0.5) / q[1]) / Z) % 1;
  }
  F.draw = (T, c, ctr, hexes, sub) => {
    const E = S.R.engine; if (E) F.alive(); if (tOf(k) < T || tOf(k - 1) > T + 1e-6) throw new Error('draw outside the grid interval: ' + T);
    // (every draw is one second of wall clock to the renderer: its lamp ramp and its registration uploads, at most two a
    // second, are then done on the first frame that needs them, in every session)
    vperf += 1000; pose(T); vnow = (T + B.F0) * 1000 + D; hook.simT = T + 1000; F.cam = c; F.sub = sub || null;
    // every per-frame counter is the film's own frame number: temporal AA jitter, AO rotation, shadow filter rotation
    if (ctr != null && E) { E.frameNo = ctr + 8; S.R.frames = ctr + 8; if (E.traaNode) E.traaNode._jitterIndex = ctr % 32; if (E.shadowFrame) E.shadowFrame.value = ctr % 64; if (S.R.b3d) S.R.b3d.frame = ctr; }
    if (!F.noGpu) F.left = 0;
    // (shadow cascades: js/three/engine.js setCamera sizes them anew when their distances change, not when the lens does: in a zoom they keep the lens
    // of the first frame of the session. Here every draw sizes them.)
    if (E) E._splitKey = null;
    // (strobes and beacons are averaged over the time since the picture before, js/env/aircraft_lights.js: that is the sub-frame before, not the
    // dry run; at a cut, one sub-frame of a 24-frame film. What another shot left behind must not count.)
    if (!F.noGpu) { const d = T - (F.lastT ?? -1e9); F.L.setLightFrame((d > 1e-6 && d < 0.25 ? F.lastT : T - 1 / 48) + 1000); if (d !== 0) F.lastT = T; }
    const W = window.SFO_TRAA_WEIGHT; if (W && !F.noGpu) W.value = Math.max(0.05, 1 / ++F.history);   // (F.history: frames in the temporal AA's memory, see browser.mjs filmThree)
    // three.js does its once-a-frame work (temporal AA, motion vectors) when its frame counter has moved on: exactly one step per
    // draw, not whenever its own animation loop comes round
    if (!F.noGpu) S.R.engine.renderer._nodes.nodeFrame.update();
    const q = rafQ; rafQ = []; for (const cb of q) cb(vperf);
    const out = {}; for (const h of hexes || []) out[h] = F.poseOf(h);
    unpose(); vnow = B.epoch + k * TICK;
    S.gateSys.step(vnow);   // (the bridges too: the engine's next step asks how far they are out -- a push-back starts when they are half way back -- and must
    return out;             // not find them where a picture before the grid step had them. It started one step late, or not, depending on the frames drawn.)
  };
  F.cost = () => { const I = S.R.engine.renderer.info.render; return [I.triangles, I.drawCalls ?? I.calls]; };
  // temporal anti-aliasing starts anew: no trace of what was drawn before
  F.history = 0; F.newHistory = () => { const t = S.R.engine.traaNode; if (t && t._historyRenderTarget) t._historyRenderTarget.setSize(8, 8); F.history = 0; };
  // The frame just drawn, bottom-up RGBA (asked for in the same task as the draw: the drawing buffer is still there). The graphics process
  // copies it to a buffer when it gets there, and the page prepares the next picture meanwhile; F.fetch waits for it. Two in turn.
  const packs = [null, null]; let packi = 0;
  const packed = (gl, b, f) => { const old = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); f(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, old); };
  F.read = () => {
    const r = S.R.engine.renderer, gl = r.backend.gl; if (!gl) throw new Error('not the WebGL 2 backend');
    F.alive();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, n = w * h * 4; packi ^= 1; let p = packs[packi]; if (p && p.busy) throw new Error('two pictures already on their way'); if (!p) p = packs[packi] = { b: gl.createBuffer(), n: 0 };
    const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    packed(gl, p.b, () => { if (p.n !== n) { gl.bufferData(gl.PIXEL_PACK_BUFFER, n, gl.STREAM_READ); p.n = n; p.px = new Uint8Array(n); } gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0); });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); p.busy = true; p.w = w; p.h = h; p.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return p;
  };
  F.fetch = async (p) => {
    const gl = S.R.engine.renderer.backend.gl; for (;;) { F.alive(); const q = gl.clientWaitSync(p.sync, 0, 0); if (q === gl.ALREADY_SIGNALED || q === gl.CONDITION_SATISFIED) break; if (q === gl.WAIT_FAILED) throw new Error('the picture did not come'); await sleep(4); }
    gl.deleteSync(p.sync); p.sync = null; packed(gl, p.b, () => gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, p.px)); return p.px;
  };
  // As a Blob: a plain body goes through the debugging protocol as text (0.7 s for a 1440p picture instead of 0.05). The browser never lets go of a Blob
  // this page has sent, whatever the garbage collector does (14 MB a sub-frame at 1440p: 1.2 GB after twenty pictures, measured 23 Dec), but it does when the
  // worker that sent it ends: so a worker sends them, a new one after every eight. The pixels travel to it and back without a copy.
  const POST = URL.createObjectURL(new Blob([`onmessage = async (e) => { const { url, px } = e.data; let r; try { const a = await fetch(url, { method: 'POST', body: new Blob([px]) }); r = { ok: a.ok, status: a.status, text: await a.text() }; } catch (x) { r = { ok: false, status: 0, text: String(x) }; } postMessage({ ...r, px }, [px.buffer]); }`], { type: 'text/javascript' }));
  let post = null, posted = 0; F.send = (url, px) => { if (!post || posted >= 8) { if (post) post.terminate(); post = new Worker(POST); posted = 0; } posted++; const w = post;
    return new Promise((ok, no) => { w.onmessage = (e) => ok(e.data); w.onerror = (e) => no(new Error('frame upload: ' + (e.message || 'the worker failed'))); w.postMessage({ url: new URL(url, location.href).href, px }, [px.buffer]); }); };
  // The canvas is hidden meanwhile: the browser would put every picture on its own (virtual) screen, a copy nobody looks at.
  // Aircraft come and go during a shot: before an output frame it is put together without the graphics processor, and if that asked for a
  // model, a livery or a texture, the draw waits for it (once: what is loaded stays). This dry run is made for the frame's last sub-frame,
  // as far as the grid interval reaches: what comes into range during the exposure is there from its first sub-frame on. It is repeated
  // after a step of the grid, and when a draw itself asked for something.
  F.ready = async (s) => {
    let waited = 0; for (;;) { F.noGpu = true; try { F.draw(s.T, s.cam, s.ctr); } finally { F.noGpu = false; } const w = F.busy(); if (!w.length) return waited; if (waited > 180000) throw new Error('not loaded at T ' + s.T.toFixed(2) + ': ' + w.join(', ')); const t0 = Real.perf(); await sleep(50); waited += Real.perf() - t0; }
  };
  // The sub-frames of one output frame. With `url` their pictures are sent there in order, each with the address of the frame (&f=): the last
  // one is still on its way when this returns, and arrives during the next call or F.flush().
  let late = null; const deliver = async (p, url) => { const px = await F.fetch(p); const a = await F.send(url + '&w=' + p.w + '&h=' + p.h, px); p.px = a.px; p.busy = false; if (!a.ok) throw new Error('frame upload ' + a.status + ' ' + a.text); };
  F.drain = async () => { const gl = S.R.engine.renderer.backend.gl, q = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); while (gl.clientWaitSync(q, 0, 0) === gl.TIMEOUT_EXPIRED && !gl.isContextLost()) await sleep(4); gl.deleteSync(q); };
  F.flush = async () => { const q = late; late = null; if (q) await deliver(...q); };
  F.shoot = async (list, hexes, url) => {
    const out = [], end = list[list.length - 1]; S.R.engine.renderer.domElement.style.visibility = 'hidden';
    for (const s of list) {
      const t0 = Real.perf(), g = await F.simTo(s.T); let wait = 0; if (s === list[0] || g.n || F.busy().length) wait = Math.round(await F.ready({ ...end, T: Math.min(end.T, g.T) })); const t1 = Real.perf();
      const p = F.draw(s.T, s.cam, s.ctr, hexes, s.sub), t2 = Real.perf(); let t3 = t2;
      if (url && !s.skip) { const r = F.read(); await F.flush(); late = [r, url]; t3 = Real.perf(); }
      if (url && !s.skip && F.left) throw new Error(F.left + ' objects without a finished shader program at T ' + s.T.toFixed(2));
      out.push({ T: s.T, pose: p, left: F.left, wait, cost: F.cost(), ms: [t1 - t0, t2 - t1, t3 - t2].map(v => Math.round(v)) });
    }
    return out;
  };
  // ---------------------------------------------------------------- loading, light, exposure
  F.busy = () => {
    const R = (S || window.SFO).R, b = R.b3d; const why = [];
    if (F.loads) why.push('requests ' + F.loads);
    if (R.isComplete && !R.isComplete()) why.push('renderer');
    if (b && (!b.done || b.pending)) why.push('b3d ' + (b.pending || 'start'));
    if (document.getElementById('loading')) why.push('overlay');
    const cp = F.cam ? F.cam.pos : null;
    if (cp && R.acr) for (const [ac, e] of R.acr.entries) { const d = Math.hypot(cp[0] - ac.pos[0], cp[1] - ac.pos[1], cp[2] - ac.pos[2]) / F.tele;
      if (d < ac.lodDist && ac.visible !== false && ac.modelKey && !(e.real && e.real.visible)) why.push('aircraft ' + ac.id); }
    return why;
  };
  // ---------------------------------------------------------------- levels of detail, one choice per shot
  // The app chooses them by distance alone, for its own 50-degree lens, and switches while the camera moves. A film looks through
  // long lenses, and a switch in the middle of a shot is a jump. So F.detail(id, cams) takes the cameras of the WHOLE shot (cams:
  // [{pos, dir, fov, asp}], several a second; a resumed chunk passes the same ones) and settles it before the first frame:
  //   * every building group and landside unit that is in the picture at any time gets its detailed file, at any distance, and is
  //     never drawn as its far (LOD2) box; one that cannot be loaded stops the render;
  //   * LOD0 or LOD1, and fine parts with a range of their own: by the smallest distance during the shot, a distance through a
  //     long lens counting as the one at which the app's lens shows the thing as large; the same for the whole shot;
  //   * aircraft (model, livery, registration, shadow) and the city's houses and trees: ranges stretched by the longest lens.
  // What is not in the picture follows the app's own distances, but gets its detailed file only beside the camera (its shadow may
  // fall into the picture): the files are most of the memory.
  const REF = Math.tan(25 * Math.PI / 180), BY = 200;              // js/live/controls.js: 50 degrees; metres
  F.tele = 1; F.left = 0; let shotNo = null, seen = null;
  const inView = (B, c) => {                                       // a box against the picture, a quarter larger each way
    const f = c.dir, h = Math.hypot(f[0], f[2]) || 1e-9, r = [-f[2] / h, 0, f[0] / h], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], ty = Math.tan(c.fov / 2) * 1.25, tx = ty * c.asp; let o = 31;
    for (let i = 0; i < 8 && o; i++) { const d = [(i & 1 ? B.max.x : B.min.x) - c.pos[0], (i & 2 ? B.max.y : B.min.y) - c.pos[1], (i & 4 ? B.max.z : B.min.z) - c.pos[2]]; const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2], x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2], y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
      o &= (z < 0.1 ? 1 : 0) | (x > tx * z ? 2 : 0) | (x < -tx * z ? 4 : 0) | (y > ty * z ? 8 : 0) | (y < -ty * z ? 16 : 0); } return !o; };
  const dist = (B, p) => Math.hypot(Math.max(B.min.x - p[0], 0, p[0] - B.max.x), Math.max(B.min.y - p[1], 0, p[1] - B.max.y), Math.max(B.min.z - p[2], 0, p[2] - B.max.z));
  // {near: the smallest distance, seen: in the picture at all, eff: the smallest distance through the lens}
  const look = (B, cams) => { const o = { near: 1e9, eff: 1e9, seen: false }; for (const c of cams) { const d = dist(B, c.pos); o.near = Math.min(o.near, d); const v = inView(B, c); if (v) o.seen = true; o.eff = Math.min(o.eff, v ? d * Math.min(1, Math.tan(c.fov / 2) / REF) : d); } return o; };
  F.detail = async (id, cams) => {
    if (shotNo === id) return seen; const b = S.R.b3d, t0 = Real.perf(); F.tele = Math.max(1, ...cams.map(c => REF / Math.tan(c.fov / 2)));
    const C = S.R.city; if (C && C.chunks) for (const c of C.chunks) { c.r0 ??= c.r; c.near0 ??= c.near; const k = Math.min(4, F.tele); c.r = c.r0 * k; if (c.near0 != null) c.near = c.near0 * k; }   // (4: the whole map)
    seen = { tele: +F.tele.toFixed(2), groups: [], units: [], loaded: 0, lod: { 0: 0, 1: 0, 2: 0 }, ms: 0 }; if (!b || b.mode !== 'near') { shotNo = id; return seen; }
    while (!b.done || b.pending) await sleep(50);
    const get = async (name, key, run, there) => { for (let i = 0; !there(); i++) { if (i === 3) throw new Error('no detailed model of ' + name + ', which is in the picture: ' + (b.failed[key] || 'not loaded')); delete b.failed[key]; b.pending = name; try { await run(); } finally { b.pending = null; } if (i) await sleep(500); seen.loaded++; F.gc(); } };
    for (const g of b.groups) { const T = b.near[g]; if (!T) continue; const L = T.map(t => ({ ...look(t.box, cams), d: t.d })), v = L.some(q => q.seen); if (v) seen.groups.push(g); if (v || L.some(q => q.near < Math.min(q.d, BY))) await get(g, g, () => b._loadGroup(g, 'full'), () => b.kind[g] === 'full'); }
    for (const t of b.unitTrig || []) { const n = t.e.unit, q = look(t.box, cams); if (q.seen) seen.units.push(n); if (q.seen || q.near < Math.min(t.d, BY)) await get(n, 'unit:' + n, () => b._loadUnit(t.e), () => !!b.units[n]); }
    for (const Q of b.sets) { const q = look(Q.box, cams), far = !!Q.lods[2] && !q.seen && q.near > (Q.sw[2] ?? Infinity); Q.cur2 = far; for (const k of [0, 1, 2]) if (Q.lods[k]) Q.lods[k].visible = k === 2 ? far : !far; if (far) { seen.lod[2]++; continue; }
      for (const u of Q.units) { const e = look(u.box, cams).eff, w = e > (Q.sw[1] ?? Infinity) ? 1 : 0; u.cur = w; seen.lod[w]++; for (const k of [0, 1]) for (const n of u.nodes[k]) n.visible = k === w; if (u.fade && !w) for (const f of u.fade) f.node.visible = look(f.box, cams).eff <= f.d; } }
    b._swapOld(); shotNo = id; seen.ms = Math.round(Real.perf() - t0); return seen;
  };
  // Landing gear: js/three/aircraft.js turns the legs and takes away braces and legs vertex by vertex, by the role in the fraction of extra.x (1 to 3
  // legs, 4 fixed, 5 and 6 braces, 7 and 8 belly doors). A few triangles of the 737-800 and the 777s join corners of two roles; when the gear goes up
  // they become spikes as long as the aircraft (seen from the wing root to the nose, 22 Dec). Here such a triangle gets corners of its own, all of one role:
  // the brace, else the door, else the leg.
  const mended = new WeakMap();
  function mend(G) {
    if (mended.has(G)) return mended.get(G) || G; mended.set(G, null); const X = G.attributes.extra; if (!X || !G.index) return G; const ix = G.index.array.slice ? Array.from(G.index.array) : null, n = X.count, add = [];
    const role = (i) => { const x = X.getX(i), z = Math.floor(x + 0.5); return z === 3 || z === 4 ? Math.floor((x - z) * 20 + 0.5) : 0; }, rank = (r) => (r === 5 || r === 6 ? 4 : r === 7 || r === 8 ? 3 : r && r !== 4 ? 2 : r ? 1 : 0); let mixed = 0;
    for (let t = 0; t < ix.length; t += 3) { const c = [ix[t], ix[t + 1], ix[t + 2]], r = c.map(role); if (r[0] === r[1] && r[1] === r[2]) continue; mixed++; const b = c.reduce((p, q) => (rank(role(q)) > rank(role(p)) ? q : p)), x = X.getX(b);
      for (let j = 0; j < 3; j++) if (r[j] !== role(b)) { ix[t + j] = n + add.length; add.push([c[j], x]); } }
    if (!mixed) return G; const g = G.clone(); for (const [k, A] of Object.entries(G.attributes)) { const m = A.itemSize, a = new A.array.constructor((n + add.length) * m); a.set(A.array.subarray ? A.array.subarray(0, n * m) : A.array); add.forEach(([i, x], q) => { for (let j = 0; j < m; j++) a[(n + q) * m + j] = k === 'extra' && j === 0 ? x : A.array[i * m + j]; }); g.setAttribute(k, new A.constructor(a, m, A.normalized)); }
    const N = n + add.length; g.setIndex(new g.attributes.position.constructor(N > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)); g.boundingSphere = G.boundingSphere; g.boundingBox = G.boundingBox; mended.set(G, g); mended.set(g, null); F.mended.push(mixed); return g;
  }
  F.mended = [];
  // Seventy airliners of some 50,000 triangles each are in a wide picture of the airport, 50 pixels long: half of what it costs. A model
  // whose vertices are merged on a grid of at most 0.4 px looks the same: grids of 8 cm, 16 cm ... 1.3 m, chosen by the size of a pixel at
  // the aircraft's nearest point, so by pose and camera only. Corners that lie on one place and face the same way stay on one place (no
  // cracks between materials or along texture seams); texture, normal and zone come from a real corner of the same neighbourhood.
  // (kept by shape, not by the model's name: the 737-700, -800, -900 and MAX are all 'b738' with bodies of their own, and by name they pushed each other out in
  // every draw: 40 MB of new shapes a draw, never freed, and the render machines ran out of memory after one to twenty pictures)
  const thinned = new Map(), CELL = 0.08;
  function thin(acr, a, cam) {
    const e = acr.entries.get(a), c = F.cam; if (!e || !e.real || !e.real.visible || !c) return; const M = a.model, full = acr.geometryFor(M), k = a.T.L / M.dims.L;
    const d = Math.max(1, Math.hypot(cam[0] - a.pos[0], cam[1] - a.pos[1], cam[2] - a.pos[2]) - a.T.L * 0.6), px = S.R.H / 2 / Math.tan(c.fov / 2) / d; const L = F.fullModels ? -1 : Math.min(4, Math.floor(Math.log2(0.4 / px / CELL)));
    if (L < 0) { e.real.geometry = full; return; } const key = full.uuid + ':' + L + ':' + k.toFixed(4); let g = thinned.get(key); if (!g) { g = { name: M.key + ':' + L, from: full, geo: merge(full, CELL * 2 ** L / k) }; thinned.set(key, g); } e.real.geometry = g.geo;
  }
  function merge(G, cell) {
    const P = G.attributes.position.array, N = G.attributes.normal, X = G.attributes.extra, U = G.attributes.uv, ix = G.index.array, n = P.length / 3; const at = new Map(), pid = new Int32Array(n), Q = new Float32Array(P.length); const n3 = (i) => (Math.round(N.getX(i)) + 1) * 9 + (Math.round(N.getY(i)) + 1) * 3 + Math.round(N.getZ(i)) + 1;
    for (let i = 0; i < n; i++) { const key = (((Math.floor(P[i * 3] / cell) + 4096) * 8192 + Math.floor(P[i * 3 + 1] / cell) + 4096) * 8192 + Math.floor(P[i * 3 + 2] / cell) + 4096) * 27 + n3(i); let j = at.get(key); if (j === undefined) at.set(key, j = i); pid[i] = j; Q[i * 3] = P[j * 3]; Q[i * 3 + 1] = P[j * 3 + 1]; Q[i * 3 + 2] = P[j * 3 + 2]; }
    // the paint, glass, metal and dark parts, the zones and the gear legs (js/live/models.js: extra.x, extra.y, colour) are never mixed
    const C = G.attributes.color, kinds = new Map(), kind = new Uint16Array(n); for (let i = 0; i < n; i++) { const q = (((Math.round(X.getX(i) * 20) + 64) * 64 + Math.round(X.getY(i))) * 256 + Math.round(C.getX(i) * 255)) * 65536 + Math.round(C.getY(i) * 255) * 256 + Math.round(C.getZ(i) * 255); let j = kinds.get(q); if (j === undefined) kinds.set(q, j = kinds.size); kind[i] = j; }
    const g = new G.constructor(); for (const [k, v] of Object.entries(G.attributes)) if (k !== 'position') g.setAttribute(k, v); const A = G.attributes.position.constructor; g.setAttribute('position', new A(Q, 3));
    const out = []; for (const r of G.groups) { const rep = new Map(), of = (i) => { const u = (Math.floor((U.getX(i) % 32 + 32) * 24) % 768) * 768 + Math.floor((U.getY(i) % 32 + 32) * 24) % 768; const key = (pid[i] * 589824 + u) * 4096 + kind[i]; const j = rep.get(key); if (j !== undefined) return j; rep.set(key, i); return i; }; const first = out.length;
      for (let t = r.start; t < r.start + r.count; t += 3) { const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]]; if (pid[a] === pid[b] || pid[b] === pid[c] || pid[a] === pid[c]) continue; out.push(of(a), of(b), of(c)); } g.addGroup(first, out.length - first, r.materialIndex); }
    g.setIndex(new A(n > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1)); g.boundingSphere = G.boundingSphere; g.boundingBox = G.boundingBox; return g;
  }
  F.thinned = () => Object.fromEntries([...thinned].map(([k, g]) => [g.name + ' ' + k.slice(0, 4), [g.geo.index.count / 3, g.from.index.count / 3]]));
  // every building in the picture still there in detail? (asked at the end of every chunk)
  F.coarse = () => { const b = S.R.b3d; if (!b || b.mode !== 'near' || !seen) return []; return [...seen.groups.filter(g => b.kind[g] !== 'full'), ...seen.units.filter(n => !b.units[n] || !b.lsBox.visible)]; };
  // decoded images live in the graphics process until the garbage collector finds their owners: some 4 GB while the building files load
  F.gc = () => { if (window.gc) window.gc(); };
  // Sun, sky, weather and the runways in use are those of film time Tenv until the next call: the app takes them again every thirty draws, so
  // the light of a picture would depend on what else the session had drawn. (film.mjs: the start of the shot, in a long one of its minute.)
  // The light from the sky (image-based) is made from the sky with its clouds, where they were at the draw before: 42 dB between one still alone and
  // after another shot. Here the clouds are those of Tenv.
  F.light = async (iso, ev, Tenv = null) => {
    const E = S.envCore; if (!F._env) { const up = E.update.bind(E); F._env = {}; const k = S.R.sky, rs = k && k.renderSky.bind(k); if (k) k.renderSky = (r) => { S.R.time.value = F._env.sim; return rs(r); }; E.update = (now, flow) => (F._env.now ? up(F._env.now, F._env.flow) : up(now, flow)); }
    const now = Tenv == null ? vnow : (Tenv + B.F0) * 1000 + D; F._env = { now, sim: (now - D) / 1000 - B.F0 + 1000, flow: S.traffic.events ? F.G.runwayConfig(S.traffic.events, S.traffic.displayTime(now)) : null };
    E.clock.overrideT = iso ? Real.Date.parse(iso) : null; S.applyEnv(now, true);
    const R = S.R; R.fixedEV = ev == null ? null : ev; R.pinPre = ev == null ? null : F.X.preExposure(0, F.X.exposureForEV(ev) * (R.exposureScale || 1));
  };
  F.info = () => { const R = S.R, st = S.env(); const L = {}; for (const u of Object.keys(R.b3d ? R.b3d.units : {})) L[u] = 1;
    return { tier: R.tier, W: R.W, H: R.H, evUsed: R.evUsed, metered: R.ae && R.ae.metered, pre: R.pre, expoTotal: R.expoTotal, tEnv: st && st.tEnv, sun: st && st.sun ? { el: +st.sun.el.toFixed(3), az: +(st.sun.az || 0).toFixed(3) } : null, metar: st && st.wx && st.wx.raw || null, b3d: R.b3d ? { kind: R.b3d.kind, units: Object.keys(L), failed: R.b3d.failed, detail: seen } : null, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, texMB: Math.round((R.engine.renderer.info.memory.texturesSize || 0) / 1048576) }; };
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
