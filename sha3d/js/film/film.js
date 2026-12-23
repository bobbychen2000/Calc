// SHA Live 3D film recorder, the part in the page (loaded by tools/film/record.mjs only, never by the app). It plays shots with the simulator's own
// clock and the app's own frame function; the picture of a frame depends on the shot list and the frame number only.
//   window.FILM = await start(list, opts)
//     .shots()  [{id, frame0, frames}]     .enter(id)  jump to a shot and let everything settle     .frame(k)  draw frame k of that shot -> its row
//     .skip(k)  play frame k without drawing     .send(url)  post the picture (RGBA, bottom row first)     .info()     .costs(k)  time per draw program
// opts: {W, H, scale (what is drawn, per side, against W x H), n (sub-frames; a shot may ask for its own number and its own options of post: "render": {"n": 8, "post": {"taps": 27}}), msaa, shutter (0.5 = 180 degrees), post (options of js/film/post.js), profile}
//
// Time. js/film/shim.js holds the page's clocks. In every step the simulation clock is set to the shot's simulated instant (no jump: the simulator plays the
// gate events in between, as in the app), scene time (clouds, beacons, effects) = simulated seconds since the start of the operating day, and performance.now()
// moves on by a whole second, so that whatever the app does "every 200 ms" is done in every step and never depends on how fast the machine is.
// Sub-frames. Film frame k is open from k / fps to (k + shutter) / fps; n sub-frames share that time, each with its own simulated instant, camera and
// sub-pixel offset (js/renderer.js cam.jitter), and are added in linear light (js/film/post.js).
// window.SHA_FILM = {on, fps, n, i, shutter, rate, exposure} tells parts and effects how to smear: shutter = seconds of film this sub-frame is exposed for,
// rate = simulated seconds per film second, exposure = shutter x rate = simulated seconds this sub-frame sees.
import { gl } from '../gl.js';
import { sunTransmittance, sunLight } from '../renderer.js';
import * as GEO from '../geo.js';
import { TYPES } from '../aircraft/types.js';
import { inlet77w } from '../aircraft/stretch.js';
import * as FIT from '../aircraft/fit.js';
import { noseGearX } from '../live/gate_system.js';
import { ride } from '../aircraft/ride.js';
import { motionOf } from '../aircraft/rig.js';
import { FilmPost } from './post.js';
import { openFilm, heroOf, runwayPoint, poser, seedOf } from '../../tools/film/cam.mjs';

const DEG = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const METER = { day: 0.47, light: 2.6, follow: 0.68 };   // [inf] exposure on the afternoon of the film (sun 27.7 deg up), the light meter's reading then, how far the exposure follows it
/** how many stops the camera closes against the light: a little when it looks towards a low sun, more the larger the sun is in the picture; f = the sun in the camera's axes (ahead, up, right) */
const against = (f, fov, asp, el) => { const low = sstep(25, 6, el), deg = Math.acos(clamp(f[0], -1, 1)) / DEG, h = fov / DEG / 2, x = f[0] > 0.02 ? Math.hypot(f[2] / f[0] / Math.tan(fov / 2) / asp, f[1] / f[0] / Math.tan(fov / 2)) : 9; return low * (0.8 * sstep(55 + h, 10, deg) + 1.5 * sstep(0.02, 0.16, 0.53 / (2 * h)) * sstep(1.5, 0.9, x)); };
const PRE_MS = 1500, SKY_MS = [30000, 4000];   // a shot is entered this long (simulated) before its first frame; the sky is drawn anew this often (sun above / below 12 degrees)

export async function start(list, opts = {}) {
  const X = window.__film, S = window.SHA, { R, scene, rig, hooks } = S, TR = S.traffic; if (!TR) throw new Error('the traffic is off');
  const O = { W: 1280, H: 720, n: 4, msaa: 0, shutter: 0.5, ...opts }, fps = O.fps || (list.film && list.film.fps) || 24, host = TR.host, clock = TR.clock, sys = scene.gateSys;
  { const L = document.getElementById('loading'); if (L) L.remove(); } document.body.classList.add('qa'); X.freeze(); clock.setSpeed(0);
  for (const k of ['updateLabels', 'renderList', 'renderCard', 'setStatus', 'setClock', 'toast', 'setPreparing']) if (S.ui[k]) S.ui[k] = () => {};   // (nothing of the interface is in the film)
  hooks.status = () => {}; const k0 = O.scale || 1, W1 = 2 * Math.round(O.W * k0 / 2), H1 = 2 * Math.round(O.H * k0 / 2); R.resize(W1, H1, O.msaa); const F = R.film = new FilmPost(R, { ...(O.post || {}), OW: O.W, OH: O.H, scale: W1 / O.W }); if (O.profile) { R.profile = true; R.prof = {}; R._sync = (l) => { const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING), px = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, R.final.fb); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const n = X.real.now(); R.prof[l] = (R.prof[l] || 0) + n - R._rt; R._rt = n; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); }; R._rt = 0; }
  const applyEnv = S.applyEnv; S.applyEnv = () => {};   // (the sun and the sky are the recorder's: sky())
  let now = null, row = null; Object.defineProperty(S.post, 'exposure', { get: () => (F.frame ? F.frame.exposure : 0.45), set() {}, configurable: true });   // (lamps are drawn by the exposure of the film)

  // ---------------------------------------------------------------- one step of the app without drawing; waits until nothing is missing any more
  const real = X.real, setT = (t) => { clock._anchor(t, X.wall); clock.playing = false; };
  function play(cam) { X.advance(1000); if (cam) R.curCam = R.computeCamera(cam); hooks.frame(X.wall, 1 / fps); if (cam) { hooks.view(cam); scene.frame(sceneT(), cam.pos); } }
  const missing = () => !TR.settled() || !!(sys._gsePending && sys._gsePending.size) || !!sys._jump;
  async function settle(cam, limitMs = 180000) { const p0 = real.now(); let n = 0; for (;;) { play(cam); if (!missing()) return n; n++; if (real.now() - p0 > limitMs) { const i = TR.info(); throw new Error('nothing settles: ' + JSON.stringify({ t: i.t, err: i.error, preparing: i.preparing, queue: i.queue, host: host.progress() })); } await real.sleep(n < 20 ? 2 : 25); } }

  // ---------------------------------------------------------------- the hero, the shots
  const day = (list.film && list.film.day) || TR.day(); if (TR.day() !== day) throw new Error(`the page shows ${TR.day()}, the film is of ${day}`);
  const [day0, day1] = host.dayWindow(day), sceneT = () => (clock.tA - day0) / 1000; setT(day0 + 8 * 3600e3); hooks.time = sceneT;
  { const p0 = real.now(); while (!host.whole()) { if (host.error || real.now() - p0 > 120000) throw new Error('the day is not there: ' + JSON.stringify(host.progress())); play(null); await real.sleep(20); } }
  const E = {}; for (const e of host.events(day0 - 1, day1 - 1)) { const q = E[e.mv] ||= {}; q[e.kind] = e.t; if (e.kind === 'takeoff') q.liftoff = e.data.liftoff; }
  const P = heroOf(host.plan.movements, { airline: 'CES', icao: 'B77W', arrival: '14', departure: '16', ...((list.film && list.film.hero) || {}) }, (id, k) => (E[id] ? E[id][k] : null), (t) => new Date(t + 8 * 3600e3).toISOString().slice(11, 13)); if (!P) throw new Error('no such aircraft on this day');
  const A = E[P.arr.id], D = E[P.dep.id], events = { touchdown: A.touchdown, onblock: A.onblock, dock: A.dock, docked: A.docked, undock: D.undock, pushstart: D.pushstart, pushend: D.pushend, takeoff: D.takeoff, liftoff: D.liftoff }, id = P.arr.af;
  const heroAc = () => { const r = TR.aircraft().get(id); return r && r.ac; }, liftAt = (a, t) => { const g = (heroAc() || {})._rigG; if (!g || !a.mv || !host.sim) return 0; const moves = a.phase !== 'gate' && a.phase !== 'parked'; return motionOf(host.sim.record(a.mv), moves ? host.sim.trajs(a.mv) : null, a, t, g).lift; };   // (how far the body stands above the track on its legs, for points bolted to it)
  const PO = poser({ GEO, TYPES, FIT, noseGearX, lift: liftAt }), memo = new Map(), stateRow = (t) => { let a = memo.get(t); if (a === undefined) { const s = host.stateAt(t); a = (s && s.aircraft.find(x => x.id === id || x.af === id)) || null; if (a && a.mv && host.sim && a.phase !== 'gate' && a.phase !== 'parked') ride(a, host.sim.trajs(a.mv), t, PO.typeOf(a).T); if (memo.size > 400) memo.clear(); memo.set(t, a); } return a; };
  const ctx = { events, pose: (t) => { const a = stateRow(t); return a && PO.poseOf(a, t); }, rwy: (n) => runwayPoint(GEO, n), stand: (n) => S.data.stands.stands.find(s => String(s.name) === String(n)) || null, groundY: GEO.GROUND_Y, dims: PO.dimsOf(stateRow(events.touchdown)), aspect: O.W / O.H };
  const film = openFilm(list, ctx, fps);

  // ---------------------------------------------------------------- sun and sky: a function of the simulated time (the app refreshes them when it has time)
  let skyAt = null;
  function sky(t, fresh) {
    let Ev = S.envCore.update(X.wall, null); const q = SKY_MS[Ev.sun.elTrue > 12 ? 0 : 1], at = Math.floor(t / q) * q;
    if (at !== skyAt && (fresh || skyAt === null)) { /* one sky for all sub-frames of a frame */ setT(at); applyEnv(X.wall, true); skyAt = at; setT(t); Ev = S.envCore.update(X.wall, null); }
    const e = R.env, d = Ev.sun.dir, Y = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; e.sunDir = d; const L = sunLight(e, sunTransmittance(d, e.air, 30)); R.light.sunDir = d; R.light.sunColor = L.sunColor; R.light.sunTop = L.sunTop; R.sunLook(e);
    // the exposure of a camera that measures the light falling on the scene and follows it with 0.7 of a stop per stop (an evening stays an evening); no steps
    const m = 0.5 * Y(L.sunColor) / Math.PI + Y(R.light.skyUp); return { el: Ev.sun.elTrue, dir: d, exposure: METER.day * (METER.light / m) ** METER.follow };
  }

  // ---------------------------------------------------------------- motion vectors of what the app never blurs
  // An aircraft that has just stopped keeps the matrix of its last movement, joined meshes and tractors have none: put right here, for the recorder only.
  const frame0 = scene.frame.bind(scene), commit0 = scene.commit.bind(scene), last = new WeakMap(); let loose = new Map(), looseNew = new Map();
  const times = (A, B) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k * 4 + r] * B[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const rigidInv = (M) => { const o = new Float64Array(16); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = M[r * 4 + c]; for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * M[12] + o[4 + r] * M[13] + o[8 + r] * M[14]); o[15] = 1; return o; };
  scene.frame = (t, cp) => {
    const fr = frame0(t, cp);
    for (const ac of scene.aircraft) { const L = ac._list, W = ac.matrix(), q = last.get(ac); if (!L || !L.length || !q) continue; if (q.W === W) { if (q.L === L) for (const it of L) if (!it.shadowOnly && it.prevModel !== it.model) it.prevModel = it.model; } else { let D = null; for (const it of L) if (!it.shadowOnly && it.prevModel === it.model) it.prevModel = new Float32Array(times(D ||= times(q.W, rigidInv(W)), it.model)); } }
    looseNew = new Map(); for (const it of fr.items) if (it.prog === 'obj' && it.model && !it.prevModel && Math.abs(it.model[12]) + Math.abs(it.model[14]) > 1) { let l = looseNew.get(it.mesh); if (!l) looseNew.set(it.mesh, l = []); l.push(it.model); let b = null, bd = 25; for (const m of loose.get(it.mesh) || []) { const d = Math.hypot(m[12] - it.model[12], m[14] - it.model[14]); if (d < bd) { bd = d; b = m; } } if (b) it.prevModel = b; }
    return fr;
  };
  scene.commit = () => { commit0(); for (const ac of scene.aircraft) last.set(ac, { W: ac.matrix(), L: ac._list }); loose = looseNew; };

  // ---------------------------------------------------------------- playing
  const COLS = { 2: [0, 1], 3: [1, 0, 2], 4: [1, 3, 0, 2], 5: [1, 3, 0, 2, 4], 6: [0, 2, 4, 1, 5, 3], 8: [0, 3, 6, 1, 4, 7, 2, 5] };   // every sub-frame has its own row and its own column of the pixel
  const jitter = (i) => (O.n === 1 ? null : COLS[O.n] ? [(COLS[O.n][i] + 0.5) / O.n - 0.5, (i + 0.5) / O.n - 0.5] : [((0.5 + (i + 1) * 0.7548776662466927) % 1) - 0.5, ((0.5 + (i + 1) * 0.5698402909980532) % 1) - 0.5]), sub = (i) => O.shutter * (i + 0.5) / O.n, n0 = O.n;
  const camOf = (C, j, keep = false) => ({ keepShadows: keep, pos: C.pos, dir: C.dir, up: C.up, fov: C.fov, near: C.near, split: C.split, far: C.far, shadowFocus: C.shadowFocus, jitter: j, seed: j ? (j[0] + 0.5) : 0 });
  async function enter(sid) {
    now = film.find(f => f.shot.id === sid); if (!now) throw new Error('no shot ' + sid); now.bolted = now.shot.cam.keys.some(k => k.pos.body || k.aim.body); O.n = (n0 > 1 && now.shot.render && now.shot.render.n) || n0; F.opts = { ...(F.opts0 ||= F.opts), ...((now.shot.render || {}).post || {}), ...(O.post || {}) }; const t = Math.max(day0, now.S.sim(-1 / fps) - PRE_MS), cam = camOf(now.S.camera(0), null); skyAt = null;
    if (clock.tA <= t && t - clock.tA <= 130000) { setT(Math.min(day1 - 5000, t + 600000)); await settle(cam); }   // (always a jump, never "played on from the last shot")
    setT(t); const p0 = real.now(), n = await settle(cam); F.frame = null; R.prev = null; return { id: sid, t, steps: n, ms: Math.round(real.now() - p0), aircraft: TR.aircraft().size };
  }
  /** the simulated instants of a frame, one after the other; more than 100 s at once would be a jump for the app */
  async function go(t, cam) { while (t - clock.tA > 100000) { setT(clock.tA + 90000); play(null); } setT(t); await settle(cam); }
  async function skip(k) { const u = (k + sub(O.n - 1)) / fps, C = now.S.camera(u); await go(now.S.sim(u), camOf(C, null)); scene.commit(); }
  async function sample(k, i, only) {
    const u = (k + sub(i)) / fps, t = now.S.sim(u), C = now.S.camera(u), cam = camOf(C, jitter(i)), rate = now.S.rate(u), sh = O.shutter / O.n; row = { C, t, rate };
    window.SHA_FILM = { on: true, fps, n: O.n, i, shutter: sh / fps, rate, exposure: sh / fps * rate }; if (S.moving) { S.moving.shutter = sh / fps; S.moving.rate = rate; } const j0 = real.now(); await go(t, cam); const j1 = real.now(); { const q = ctx.pose(t), h = q ? q.o : [0, 0, 0]; cam.keepShadows = i > 0 && !!shadowAt && Math.hypot(h[0] - shadowAt[0], h[1] - shadowAt[1], h[2] - shadowAt[2]) < 0.03; if (!cam.keepShadows) shadowAt = h; } const L = sky(t, i === 0 || only), shot = now.shot, lens = shot.lens || {}; row.L = L;
    const f = [C.dir, C.up, [C.dir[1] * C.up[2] - C.dir[2] * C.up[1], C.dir[2] * C.up[0] - C.dir[0] * C.up[2], C.dir[0] * C.up[1] - C.dir[1] * C.up[0]]].map(a => a[0] * L.dir[0] + a[1] * L.dir[1] + a[2] * L.dir[2]), ty = Math.tan(C.fov / 2), sr = Math.tan(0.266 * DEG) / (2 * ty);
    F.frame = { i: only ? 0 : i, n: only ? 1 : O.n, shutter: O.n === 1 ? O.shutter : i ? 1 : sh / (1 - O.shutter + sh), blur: C.blur, focus: C.focus, exposure: L.exposure * 2 ** ((+shot.ev || 0) + (C.ev || 0) - against(f, C.fov, ctx.aspect, L.el)), flare: +lens.flare || 0, grade: shot.grade || 'day', seed: seedOf(now.shot.id) + k, jitter: cam.jitter, sun: { on: f[0] > 0.02 ? 1 : 0, uv: [0.5 + f[2] / f[0] / (2 * ty * ctx.aspect), 0.5 + f[1] / f[0] / (2 * ty)], r: [sr / ctx.aspect, sr], tall: 2 * ty } };
    F.frame.heat = heat(t, C, L, k / fps);
    if (!R.prev) F.frame.shutter = 0; rig.camera = () => cam; const j2 = real.now(); if (O.profile) R._rt = j2; X.frames(); if (O.profile) { const P = R.prof, a = (k, v) => { P[k] = (P[k] || 0) + v; }; a('js: step', j1 - j0); a('js: sun and sky', j2 - j1); a('all of the app frame', real.now() - j2); a('sub-frames', 1); }   // (the app's own frame: it draws and hands the picture to FilmPost)
  }
  /** the bent light of warm air for js/film/post.js HEAT_FS: over the ground by the sun's height, behind the hero's engines by what they are doing [inf] */
  const jets = new Float32Array(32), JET = { gate: 0, parked: 0, pushback: 0.12, taxi: 0.35, holding: 0.3, lineup: 0.35, takeoff: 1, departure: 0.9, final: 0.45, approach: 0.45, landing: 0.6 };
  function heat(t, C, L, film) {
    const q = ctx.pose(t), a = stateRow(t), T = a && PO.typeOf(a).T; let n = 0; if (q) { const h = GEO.hdgVec(q.hdg), c = Math.cos(q.pitch), s = Math.sin(q.pitch); q.f = [h[0] * c, s, h[1] * c]; q.u = [-h[0] * s, c, -h[1] * s]; q.r = [-h[1], 0, h[0]]; } const P = q, k = a ? (JET[a.phase] ?? 0.35) : 0;
    if (P && k > 0 && T.eng) for (const E of T.eng) for (const sg of [-1, 1]) { const W = T.wing, at = inlet77w(T), x = T.xMain - (at !== null ? at + 6.7 : W.rootLE + Math.tan(W.sweep * DEG) * (E.z - T.R * 0.8) - E.fwd + E.len + 0.8), y = at !== null ? 2.70 : T.Hc - (W.y + 0) * T.R - 0.55 * E.r, z = E.z * sg; if (n >= 4) break; for (let i = 0; i < 3; i++) { jets[8 * n + i] = P.o[i] + (i === 1 ? P.lift : 0) + P.f[i] * x + P.u[i] * y + P.r[i] * z; jets[8 * n + 4 + i] = -P.f[i]; } jets[8 * n + 3] = 0.62 * E.r; jets[8 * n + 7] = k; n++; }
    const g = 14e-6 + 26e-6 * sstep(0, 35, L.el); if (n && k < 0.2) n = 0; return n || g * 1.5 / Math.tan(C.fov / 2) * O.H / 2 > 0.25 ? { ground: [g, 0.7 / clamp(C.focus || 500, 60, 1500), 0, 0], groundY: GEO.GROUND_Y, t: film, jets, n } : null;   // (nothing to see through a short lens)
  }
  let at = null, shadowAt = null;   // (shadowAt: where the hero was when the shadow maps were drawn; while it stands or creeps the sub-frames of a frame share them)
  /** frame k of the shot; the first one after enter() / skip() is preceded by the last sub-frame of the one before, for the motion vectors */
  async function frame(k) {
    if (gl.isContextLost()) throw new Error('the graphics context is lost'); if (at === null || at.shot !== now || at.k !== k - 1) await sample(k - 1, O.n - 1, true); for (let i = 0; i < O.n; i++) await sample(k, i); at = { shot: now, k };
    const r = TR.aircraft().get(id), a = r && r.a, ac = r && r.ac, q = ctx.pose(row.t), C = row.C, x = (v, n = 3) => +(+v).toFixed(n), w = (v) => v.map(c => x(c));
    if (ac && q) { const e = Math.hypot(ac.pos[0] - q.o[0], ac.pos[1] - q.o[1], ac.pos[2] - q.o[2]) + 40 * Math.abs(ac.pitch - q.pitch); if (e > 0.05) console.warn(`[film] the aircraft on the screen is ${e.toFixed(2)} m off the pose the camera uses`); const l = ac._rigG && ac.rigOn && now.bolted ? Math.abs((ac.lift || 0) - q.lift) : 0; if (l > 0.02) console.warn(`[film] the body on the screen stands ${l.toFixed(2)} m off the height the camera uses`); }
    return { film: now.frame0 + k, shot: now.shot.id, frame: k, t: x(k / fps, 4), sim: x(row.t, 1), local: new Date(row.t + 288e5).toISOString().slice(11, 23), rate: x(row.rate), hero: a && q ? { main: w(q.o), hdg: x(a.hdg, 2), pitch: x(q.pitch / DEG, 2), gs: x(a.gs, 2), gear: x(a.gear), flaps: x(a.flaps), spoilers: x(a.spoilers), phase: a.phase } : null,
      cam: { pos: w(C.pos), aim: w(C.aim), dist: x(C.aimDist, 1), fov: x(C.fov / DEG, 2), roll: x(C.roll / DEG, 2), focus: x(C.focus, 1), blur: x(C.blur, 2) }, sun: x(row.L.el, 2), fog: +R.env.fog[0].toPrecision(3), cloud: x(R.env.cloud[0], 2), exposure: x(F.frame.exposure, 4) };
  }
  const buf = { a: null }; function pixels() { const n = O.W * O.H * 4; if (!buf.a || buf.a.length !== n) buf.a = new Uint8Array(n); gl.bindFramebuffer(gl.FRAMEBUFFER, F.out.fb); gl.readPixels(0, 0, O.W, O.H, gl.RGBA, gl.UNSIGNED_BYTE, buf.a); return buf.a; }
  async function send(url) { const r = await fetch(url, { method: 'POST', body: pixels() }); if (!r.ok) throw new Error('the recorder did not take the picture: ' + r.status); }
  /** what the draw calls of the next sub-frame cost, by program and pass (each one waited for): [ms, calls, triangles, what] */
  async function costs(k) {
    const T = new Map(), d0 = R.drawItems.bind(R), px = new Uint8Array(4), sync = () => { const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.FRAMEBUFFER, R.final.fb); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); return real.now(); };
    R.drawItems = (items, pass, vp, cp, planes, filter) => { for (const it of items) { if (filter && !filter(it) || !R.boxVisible(planes, it.bbox, cp)) continue; const a = sync(); d0([it], pass, vp, cp, planes, null); const ms = sync() - a, key = `${pass} ${vp === R.curCam.vpFar ? 'far' : pass === 'main' ? 'near' : ''} ${it.prog}`, n = (it.mesh.count || 0) / 3 * (it.mesh.instanced ? it.mesh.nInst : 1); const e = T.get(key) || [0, 0, 0]; e[0] += ms; e[1]++; e[2] += n; T.set(key, e); } };
    try { await sample(k, 0); } finally { R.drawItems = d0; } return [...T].map(([q, e]) => [Math.round(e[0]), e[1], Math.round(e[2]), q]).sort((a, b) => b[0] - a[0]);
  }
  const FILM = { costs, shots: () => film.map(f => ({ id: f.shot.id, frame0: f.frame0, frames: f.frames })), enter: (s) => { at = null; return enter(s); }, frame, skip, send, pixels, ctx, film, F, opts: O, prof: () => { const p = Object.fromEntries(Object.entries(R.prof).map(([k, v]) => [k, Math.round(v)])); R.prof = {}; return p; },
    info: () => ({ quality: S.quality.name, size: [O.W, O.H], drawn: [R.W, R.H], shadow: R.shadowRes, n: O.n, msaa: R.samples, events: Object.fromEntries(Object.entries(events).map(([k, v]) => [k, new Date(v + 288e5).toISOString().slice(11, 23)])), hero: id, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, err: gl.getError() }) };
  return (window.FILM = FILM);
}
