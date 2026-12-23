// forked from sfo3d@e3218d6 js/live/app.js
// SHA Live 3D - application: boot, render loop, environment (sun / sky / night / METAR), camera views, UI glue, QA hooks.
// sha3d changes: Phase 2 is a static scene - no traffic engine, feeds, jet bridges, ATC, runway statistics, airfield
// lighting or SFO bakes (sfo3d's reservoirs, shore foam, flysfo plan, KSFO METAR, RUNWAY_SIGNS, SFO camera presets are
// gone). Data are injected (cfg.airport / stands / taxigraph = window.SHA_*; arch.md R4); airport-specific geometry comes
// from the extensions (js/live/ext.js); views come from the data (runway ends, terminal and tower anchors). Kept from
// sfo3d: quality tiers, dynamic resolution, the EnvState glue (applyEnv), clouds, camera rig, the QA hooks pattern
// (window.SHA.qa, as sfo3d's window.SFO.qa). Storage prefix 'shalive.'.
// P2e (relay / modes / UI shell): cfg.mode 'live' | 'snapshot' (js/live/entry.js), the snapshot's recorded reports feed
// AppEnv; app.hooks.status lets js/live/shell.js own the status pill and clock line; app.cfg / app.mode for extensions.
// Phase 3 (P3-D): the traffic extension (js/live/traffic.js) hangs on app.hooks: frame() before the scene of a frame is
// assembled (it moves the aircraft and steps the gate engine), camera(dt) after rig.update, select / follow / tap from the UI
// and the canvas, reports(list) from the METAR poll. Without traffic no hook is set and everything is as in Phase 2.
import { initGL, gl, Mesh } from '../gl.js';
import '../shaders/common.js';
import '../shaders/ground.js';
import { LAMP, LAMP_VS, LAMP_FS } from '../shaders/objects.js';
import { Renderer, sunTransmittance, sunLight, twilight, CLOUD_SUN } from '../renderer.js';
import { airOf, HAZE } from '../atmosphere.js';
import * as GEO from '../geo.js';
import { Scene } from '../scene.js';
import { TYPES } from '../aircraft/types.js';
import { inlet77w } from '../aircraft/stretch.js';
import { CLOUD_VS, CLOUD_FS } from '../shaders/env.js';
import { AppEnv } from '../env/app_env.js';
import { setRunwayHeadings } from '../env/state.js';
import { m4 } from '../math.js';
import { aircraftLightStates, setLightViewer, setLightFrame, setLightEnv } from '../env/aircraft_lights.js';
import { DAY_GAIN } from '../env/lighting/display.js';
import { LiveAircraft, TYPE_MODELS } from './aircraft.js';
import { MODEL_SOURCES, SHARP } from './models.js';
import { setLiveryNear } from '../aircraft/liveries.js';
import { liveryForAirline } from './lookup.js';
import { buildLiveWorld } from './world.js';
import { extensions } from './ext.js';
import { CameraRig } from './controls.js';
import { UI } from './ui.js';
import { RELAY, fetchMetarList } from './relay.js';

const { GROUND_Y } = GEO;
const DEG = Math.PI / 180, FT = 0.3048;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// quality tiers (sfo3d's, plus the ground-map resolutions: mapRes = airfield map m/px, ctxRes = context map m/px)
const QUALITY = {
  high: { name: 'high', msaa: 4, shadow: 3072, scaleMax: 1.0, dprMax: 2, maxPx: 3.2e6, mapRes: 1.0, ctxRes: 4, lod: 1800, shadowDist: 1600, softSun: true },
  medium: { name: 'medium', msaa: 4, shadow: 2048, scaleMax: 0.9, dprMax: 1.5, maxPx: 2.0e6, mapRes: 1.25, ctxRes: 4, lod: 1300, shadowDist: 1100 },
  ultra: { name: 'ultra', msaa: 4, shadow: 4096, scaleMax: 1.0, dprMax: 3, maxPx: 3.4e7, mapRes: 0.75, ctxRes: 3, lod: 4000, shadowDist: 2500, softSun: true },
  low: { name: 'low', msaa: 2, shadow: 2048, scaleMax: 0.8, dprMax: 2, maxPx: 1.1e6, mapRes: 1.6, ctxRes: 6, lod: 1000, shadowDist: 700 },
};
const store = { get(k, d) { try { const v = localStorage.getItem('shalive.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('shalive.' + k, JSON.stringify(v)); } catch (e) { } } };
function pickQuality(pref) {
  if (typeof window !== 'undefined' && window.SHA_LITE) return { ...QUALITY.low, lite: true, dprMax: 1.5, maxPx: 0.7e6, lod: 700, shadowDist: 450, mapRes: 2.0, ctxRes: 8 };
  const ua = navigator.userAgent || '';
  const mobile = /iPhone|iPad|iPod|Android/i.test(ua) || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900);
  const mem = navigator.deviceMemory || 8;
  const url = new URLSearchParams(location.search).get('quality');
  const q = url && QUALITY[url] ? url : pref && pref !== 'auto' ? pref : mobile ? 'low' : mem <= 4 ? 'medium' : 'high';
  return QUALITY[q] || QUALITY.medium;
}
const nextFrame = () => new Promise(r => setTimeout(r, 0));
const FIXED_RES = new URLSearchParams(location.search).has('fixedres');

// cfg: { mode ('live' | 'snapshot'), relay, relayInfo, snapshot ({now, metars, tafs, traffic} | null), modeInfo, airport, stands,
//        taxigraph, s2, models: {key: source}, about, attrib }   (js/live/entry.js)
export async function startApp(cfg) {
  const hooks = {};   // P2e UI shell (js/live/shell.js): hooks.status(now) replaces the status / clock line below
  const root = document.getElementById('app');
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; root.prepend(canvas);
  const qPref = store.get('quality', 'auto'); const Q = pickQuality(qPref);
  // the sharp livery textures (js/live/models.js SHARP): their size and the graphics memory they may take, by quality tier
  setLiveryNear({ low: 'mid', medium: 'mid', ultra: 'hi' }[Q.name] || 'auto'); SHARP.budget = ({ low: 72, medium: 144, ultra: 640 }[Q.name] || 288) * 1e6;
  let lightMode = store.get('light', 'real'), showOthers = store.get('others', true);
  let followMode = null;
  const ui = new UI(root, { onSelect: (id, fly) => { if (hooks.select) hooks.select(id, fly); }, onView: (v) => view(v), onFollow: (m) => { if (hooks.follow) hooks.follow(m); }, onSetting: (k, v) => setting(k, v), showOthers: () => showOthers });
  ui.root.querySelector('[data-set="light"]').value = lightMode; { const u = new URLSearchParams(location.search).get('quality'); ui.root.querySelector('[data-set="quality"]').value = ['high', 'medium', 'low'].includes(u) ? u : qPref; } ui.root.querySelector('[data-set="others"]').checked = showOthers;
  ui.setAbout(cfg.about || ''); ui.setAttrib(cfg.attrib || '');
  try {
    ui.progress(0.05, 'Starting graphics…'); await nextFrame();
    initGL(canvas);
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This device\'s browser lacks floating-point render targets (WebGL2 EXT_color_buffer_float).');
    { const ext = gl.getExtension('EXT_texture_filter_anisotropic'); const maxA = ext ? gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1; window.ANISO = Math.min(maxA, Q.name === 'high' ? 16 : Q.name === 'medium' ? 8 : 4); }
  } catch (e) { ui.fail('Sorry — this browser can\'t run the 3D view (WebGL 2 required).<br><small>' + String(e.message || e) + '</small>'); throw e; }
  let running = true;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ui.fail('The graphics context was lost (the device ran low on GPU memory). <a href="#" onclick="location.reload()">Reload</a>, or pick a lower quality in Settings.'); document.body.classList.add('lost'); running = false; });
  // ---------------------------------------------------------------- sizes
  let scale = Q.scaleMax; const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, Q.dprMax);
    const cw = Math.max(1, Math.round(canvas.clientWidth * dpr)), ch = Math.max(1, Math.round(canvas.clientHeight * dpr));
    let s = scale; if (cw * ch * s * s > Q.maxPx) s = Math.sqrt(Q.maxPx / (cw * ch));
    return { cw, ch, rw: Math.max(2, Math.round(cw * s)), rh: Math.max(2, Math.round(ch * s)) };
  };
  let S = size(); canvas.width = S.cw; canvas.height = S.ch;
  const R = new Renderer(S.rw, S.rh, { msaa: Q.msaa, shadowRes: Q.shadow, softSun: Q.softSun });
  R.onFatal = (html) => ui.fail(html);
  // ---------------------------------------------------------------- world
  ui.progress(0.12, 'Building the airfield…'); await nextFrame();
  const data = { airport: cfg.airport, stands: cfg.stands || null, taxigraph: cfg.taxigraph || null, s2: cfg.s2 || null };
  const world = await buildLiveWorld(R, data, { mapRes: Q.mapRes, ctxRes: Q.ctxRes, quality: Q, log: (m) => console.log('[world]', m) });
  const scene = new Scene(R, world);
  scene.staticLights.push(() => world.sprites);
  // the aircraft whose fuselage, wings and engines take light from the ground under them (js/renderer.js occlude): the nearest four within 400 m that are below 40 m
  R.grounded = (c) => scene.aircraft.filter(a => a.visible !== false && a.pos[1] - GROUND_Y < 40 && Math.hypot(a.pos[0] - c[0], a.pos[2] - c[2]) < 400).map(a => [Math.hypot(a.pos[0] - c[0], a.pos[2] - c[2]), a]).sort((p, q) => p[0] - q[0]).slice(0, 4).map(([, a]) => {
    const T = a.T, h = Math.hypot(a.fwd[0], a.fwd[2]) || 1, f = [a.fwd[0] / h, a.fwd[2] / h], W = T.wing, E = T.eng && T.eng[0], sw = Math.tan(W.sweep * DEG), le = W.rootLE - sw * T.R * 0.8, up = Math.sin(a.pitch || 0) * (T.L / 2 - T.xMain);
    return { nose: [a.pos[0] + f[0] * T.xMain, 0, a.pos[2] + f[1] * T.xMain], fwd: f, len: T.L, axisY: a.pos[1] + T.Hc - up, r: T.R, half: W.span / 2, le, rootC: W.rootC, tipC: W.tipC, sweep: sw, wingY: a.pos[1] + T.Hc - W.y * T.R, engZ: E ? E.z : 0, engX: E ? inlet77w(T) ?? le + sw * E.z - E.fwd : 0, engR: E ? E.r : 0 }; });
  ui.progress(0.6, 'Sun, sky and weather…'); await nextFrame();
  // ---------------------------------------------------------------- environment (EnvState glue as sfo3d's applyEnv)
  // snapshot mode (P2e): the recorded reports of data/sha_snapshot.js (js/env/presets.js setSnapshotWx) at its instant
  const envCore = new AppEnv({ mode: cfg.mode, relayInfo: cfg.relayInfo, snapshotNow: cfg.snapshot ? cfg.snapshot.now : null, snapshotMetar: '', search: location.search, groundY: GROUND_Y });
  GEO.onRunwayHeadings(setRunwayHeadings);
  envCore.rendererNote = 'live.html (WebGL2) renderer: fog = one exponential, one cloud deck (sfo3d old-renderer limits)';
  envCore.setLightMode(lightMode); envCore.attachHud(root);
  let metar = null, env = null, lastSunKey = '', nightF = 0, exposure = 0.45, exposureLo = 0.45, cloudItems = [], envInfo = null;
  // Phase 3 (P3-D, review D-6): the sky's own light is drawn and read back from the graphics chip, which stalls the frame. It is
  // refreshed when the weather changes or the sun has moved SKY_STEP degrees since (at x60 that is every 1-4 s, at x1 minutes);
  // in between only the direction and colour of the sun, the exposure and the night factor follow, which costs nothing.
  const SKY_STEP = (el) => (el > 15 ? 1 : el > 5 ? 0.5 : el > -12 ? 0.25 : 2);   // [inf: in the twilight the ambient light changes by at most about 10 % per step]
  let sky = null;                      // {dir, wx} of the last refresh
  // The exposure of the ground by the sun's elevation (deg) under a clear sky [inf]: worked out from the light of js/atmosphere.js so that the T2 apron gets
  // steadily darker from noon to night (docs/phase5/light.md, docs/phase2/core.md section 10). Bright parts of the picture get `exposure`: the same by day and
  // at night, down to 1 / 2.5 of it with the sun near the horizon, so the sky round it does not burn out (js/shaders/post.js)
  const EXPO = [[-12, 2.6], [-8, 2.8], [-5.8, 2.82], [-3.8, 3.5], [-1.8, 5.4], [-0.6, 7.0], [1.2, 7.3], [3.8, 4.0], [7.9, 2.0], [11.3, 1.4], [15, 1.02], [20, 0.78], [27, 0.61], [38, 0.51], [60, 0.4]];
  const expoAt = (el) => { let i = 1; while (i < EXPO.length - 1 && el > EXPO[i][0]) i++; const [a, b] = [EXPO[i - 1], EXPO[i]], u = clamp((el - a[0]) / (b[0] - a[0]), 0, 1); return Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * u); };
  /** the least light from the sky and the ground at night, by the sun's elevation [inf] */
  const nightFloor = (el) => { const nf = sstep(3, -9, el), hz = [0.012, 0.011, 0.012].map(v => v * nf); return { up: [0.010, 0.012, 0.018].map(v => v * nf), hz, ground: hz.map(v => v * 0.5) }; };
  function expose(E) {                 // exposures, night factor and lamps for the sun's elevation and the cloud cover of `env`
    const elN = E.sun.elTrue, dark = sstep(2, -10, elN), dull = (env.cloud[0] > 0.6 ? 1 : 0) * (1 - dark); nightF = sstep(1.5, -5.5, elN);   // (nightF: city, floodlights and windows; with the sun up they are nothing against the sky)
    exposureLo = expoAt(elN) * (1 + 0.5 * dull); exposure = exposureLo / (1 + 1.5 * sstep(20, 3, elN) * sstep(-6, 0, elN));
    const haze = 1 - 1 / (1 + Math.max(0, E.atm.sigmaSurface - 5e-5) / 6e-4); exposureLo += (exposure - exposureLo) * haze * sstep(-5, 3, elN);   // (haze lit by a low sun is bright itself: less of the rise the lower the visibility)
    R.extraCommon = { uNight: nightF, uCityAir: HAZE.city.map(v => v * nightF), uGroundY: GROUND_Y, uFloodNight: nightF };   // uFloodNight: the objects' apron flood (fix 2, N3)
    { const U = world.groundU; if (U && U.uFarHaze) U.uFarHaze[0] = 0; }   // (js/live/terminals.js: its own far haze is off: all haze over distance is in applyFog, by day and, lit by the city, by night; two of them left a black line at the night horizon)
    setLightEnv(E, DAY_GAIN / 258); envInfo = { sun: { az: E.sun.az, el: E.sun.el }, metar };
  }
  function applyEnv(now, force) {
    const E = envCore.update(now, null);
    metar = envCore.summary(); R.envState = E;
    const sp = { az: E.sun.az, el: E.sun.el }, elN = E.sun.elTrue;
    const wx = (metar ? metar.raw : '') + ':' + E.atm.sigmaSurface.toPrecision(2) + ':' + E.clouds.map(c => c.cover + c.baseFt).join(), key = sp.az.toFixed(1) + ':' + sp.el.toFixed(1) + ':' + wx;
    if (!force && key === lastSunKey) return; lastSunKey = key;
    const d = E.sun.dir, moved = sky ? Math.acos(clamp(d[0] * sky.dir[0] + d[1] * sky.dir[1] + d[2] * sky.dir[2], -1, 1)) / DEG : 999;
    if (!force && sky && sky.wx === wx && moved < SKY_STEP(elN)) {
      env.sunDir = d; const L = sunLight(env, sunTransmittance(d, env.air, 30)); R.light.sunDir = d; R.light.sunColor = L.sunColor; R.light.sunTop = L.sunTop; R.followSky(elN, sky.el, nightFloor(elN)); expose(E); return;   // (as js/renderer.js setupSky)
    }
    sky = { dir: d, wx, el: elN }; const M = metar; const layers = M ? M.clouds.slice().sort((a, b) => a.ft - b.ft) : [];
    const COVER = { FEW: 0.14, SCT: 0.4, BKN: 0.68, OVC: 0.95 };
    const cl = layers.filter(c => c.ft >= 100 && E.clouds.some(l => l.cover === c.cover && l.baseFt === c.ft));
    const main = cl.find(c => (c.cover === 'BKN' || c.cover === 'OVC') && c.ft <= 5000) || cl[0];
    const wdir = ((M && M.windDir) ?? 180) * DEG, wms = ((M && M.windKt) ?? 6) * 0.5144;
    const windTo = [-Math.sin(wdir), 0, Math.cos(wdir)];
    const lowSlab = main && main.ft < 5000 && (main.cover === 'BKN' || main.cover === 'OVC');
    const surf = E.atm.slabs.filter(sl => !/^(cloud|obscuration)/.test(sl.kind || ''));
    const fogTop = Math.max(5, (surf.length ? Math.max(...surf.map(sl => sl.y1)) : GROUND_Y + 914) - GROUND_Y);
    const ownOf = (c) => { const L = c && E.clouds.find(l => l.cover === c.cover && l.baseFt === c.ft); return L ? L.own : c ? COVER[c.cover] : 0; };
    const baseOf = (c) => { const L = c && E.clouds.find(l => l.cover === c.cover && l.baseFt === c.ft); return L ? L.base : c ? GROUND_Y + c.ft * FT : 1500; };
    // rain falls from a closed deck, also when the report names none (ZSSS reports no cloud above 1,500 m): then one is drawn there [inf]
    const deck = E.precip && !lowSlab ? [0.92, GROUND_Y + 1500] : [ownOf(main), main ? baseOf(main) : 1500];
    // the haze: by the humidity of the report, and by its visibility where that is below "10 km or more" (js/atmosphere.js airOf)
    const es = (t) => Math.exp(17.62 * t / (243.12 + t)), rh = M && M.tempC != null && M.dewC != null ? Math.min(1, es(M.dewC) / es(M.tempC)) : null, air = airOf({ rh: rh == null ? null : Math.round(rh * 20) / 20, sigma: E.atm.sigmaSurface > 5e-5 ? E.atm.sigmaSurface : 0, top: fogTop });
    env = { sunDir: E.sun.dir, air, sunI: 20 * twilight(elN), fog: [E.atm.sigmaSurface * Math.exp(GROUND_Y / fogTop), 1 / fogTop, 1.0, 1.0],
      cloud: [...deck, lowSlab ? 4200 : 14000, 0.5],
      cloudWind: [windTo[0] * wms, windTo[2] * wms], cloudTex: world.textures.clouds, noiseTex: world.textures.noise, refPos: [0, 60, 0],
      slab: !!lowSlab, wind: [windTo[0] * wms, windTo[2] * wms], cover: E.clouds.reduce((m, c) => (c.baseFt < 20000 ? Math.max(m, c.total ?? c.own) : m), 0), rain: !!E.precip };   // (cover: all layers but cirrus, js/renderer.js CLOUD_SUN)
    R.setupSky(env);
    R.followSky(elN, elN, nightFloor(elN));
    expose(E);
    setClouds(lowSlab ? { H: env.cloud[1], cov: env.cloud[0] } : null);
  }
  // A low deck is a closed sky for a camera below it. Seen from above it would hide the airport, which is what the views from above are for:
  // each of its three layers fades to a thin veil while the camera rises past it (opacity op -> veil from `from` m below to `to` m above it) [inf]
  const DECK = { op: 0.55, veil: 0.012, from: -10, to: 30, src: 'inf' };
  function setClouds(slab) {
    world.items = world.items.filter(it => !cloudItems.includes(it)); cloudItems = [];
    if (!slab) return;
    if (!R.progs.cloud) R.addProgram('cloud', CLOUD_VS, CLOUD_FS);
    if (!setClouds.plane) {
      const N = 64, pos = [], idx = [];
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, v = j / N * 2 - 1; const f = (x) => Math.sign(x) * Math.pow(Math.abs(x), 2.2); pos.push(f(u), 0, f(v)); }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
      setClouds.plane = new Mesh({ pos: new Float32Array(pos), idx: new Uint32Array(idx) });
    }
    for (let k = 0; k < 3; k++) {
      const L = { H: slab.H + k * 32, cov: slab.cov, k: k / 2, off: 0 };
      const it = { mesh: setClouds.plane, prog: 'cloud', blend: 'alpha', bothPasses: true, bbox: null, castShadow: false, noCull: true, sortKey: (cp) => Math.abs(cp[1] - L.H),
        uniforms: () => ({ uH: L.H, uExtent: 40000, uLayer: [L.cov, L.k, L.off, DECK.op + (DECK.veil - DECK.op) * sstep(DECK.from, DECK.to, R.curCam.pos[1] - L.H)], uCamDir: R.curCam.dir, uRange: R.curRange, uSunTop: R.light.sunTop }) };
      cloudItems.push(it); world.items.push(it);
    }
  }
  applyEnv(Date.now(), true);
  // ---------------------------------------------------------------- aircraft models (Phase 2: QA scale checks only)
  Object.assign(MODEL_SOURCES, cfg.models || {});
  const qaModels = [];
  // ---------------------------------------------------------------- camera and views
  const rig = new CameraRig(canvas, { heightAt: (x, z) => GEO.groundY(x, z), onTap: (x, y) => { if (hooks.tap) hooks.tap(x, y); }, onUserMove: () => { followMode = null; if (back) back.moved = true; } });
  const A = world.anchors; const G = GROUND_Y;
  const t1 = A.t1 ? A.t1.pos : [600, 180], t2 = A.t2 ? A.t2.pos : [-1220, 220];
  const VIEWS = {
    // camera south-east of the field looking north-west: T2 left (west), T1 right (east), runways running away
    overview: { target: [-300, G, 150], dist: 5600, yaw: 158, pitch: 33, fov: 50 },
    t2: { target: [t2[0] + 120, G, t2[1]], dist: 1500, yaw: 112, pitch: 24, fov: 50 },   // from the airside (east) looking west
    t1: { target: [t1[0] - 90, G, t1[1]], dist: 950, yaw: 250, pitch: 22, fov: 50 },    // from the airside (west) looking east
    runways: { target: [-170, G, -300], dist: 4300, yaw: 180, pitch: 13, fov: 45 },      // from the south, looking north along both runways
    top: { target: [-250, G, 0], dist: 9800, yaw: 180, pitch: 89, fov: 50 },              // north up
  };
  let lastView = 'overview';           // (Phase 3: where the camera goes back to when a followed aircraft is gone)
  function view(name) {
    lastView = name; rig.stopFollow(); followMode = null; if (name !== 'tower') rig.leaveTower();
    const V = VIEWS[name];
    if (V) rig.flyTo({ target: V.target.slice(), dist: V.dist, yaw: V.yaw * DEG, pitch: V.pitch * DEG, fov: V.fov * DEG });
    else if (name === 'tower' && A.tower) {
      // fix round 1 (review L3): the cab view aims at the RWY 18L/36R midpoint (the T1 apron and the runway intersections,
      // the controllers' main view) instead of due west; with a modelled cab (anchors.tower.cabHalf, terminals package)
      // the eye stands 0.5 m inside the glass (the console band is then below / behind the eye; the cab's own terrace,
      // 2.65 m wide at the head top, still hides the ground within ~75 m of the tower, as in a real cab) and pitches
      // -11 deg. On a portrait screen the vertical field widens so that the horizontal field stays >= ~40 deg [inf]
      const R0 = GEO.RUNWAYS.find(r => /18L/.test(r.id)) || GEO.RUNWAYS[0];
      const mid = R0 ? [(R0.a[0] + R0.b[0]) / 2, (R0.a[1] + R0.b[1]) / 2] : [0, 0];
      const yaw = (Math.atan2(mid[0] - A.tower.pos[0], -(mid[1] - A.tower.pos[2])) / DEG + 360) % 360;   // hdgVec(h) = [sin h, -cos h]
      // eye 0.5 m from the glass of the cab face nearest to the view direction (faces every 90 deg from anchors.tower.cabYaw)
      const fy = A.tower.cabYaw != null ? A.tower.cabYaw : yaw; const dA = ((((yaw - fy) % 90) + 135) % 90) - 45;
      const hv = GEO.hdgVec(yaw), off = A.tower.cabHalf ? Math.max(0, A.tower.cabHalf - 0.5) / Math.cos(dA * DEG) : 0;
      const asp = Math.max(0.3, (canvas.clientWidth || 16) / Math.max(1, canvas.clientHeight || 9));
      // fix round 3 (review_visual_fix2.md L3: the head terrace still filled ~20 % of the laptop frame): the frame's lower edge
      // sits 1 deg below the terrace edge (anchors.tower.terraceHalf / terraceY, the depression of the edge seen from the eye),
      // so the terrace is a thin band and the T1 apron and the runway intersections fill the frame. Landscape: vertical field
      // 46 deg (horizontal ~74 deg on 16:9; was 58 / 88), pitch clamped to -11 .. -4 deg. Portrait: unchanged (>= ~40 deg
      // horizontal, 58-72 deg vertical, pitch -11 deg): on a phone the bottom sheet covers the terrace band, and a higher pitch
      // put the horizon mid-screen with the apron under the sheet (out/fix3/buildings/cmp_l3_phone.png) [inf]
      const fov = asp >= 1 ? 46 : Math.min(72, Math.max(58, 2 * Math.atan(Math.tan(20 * DEG) / asp) / DEG));
      let pitch = off ? -11 : -5;
      if (off && asp >= 1 && A.tower.terraceHalf && A.tower.terraceY != null) {
        const run = A.tower.terraceHalf / Math.cos(dA * DEG) - off, edge = Math.atan2(A.tower.eyeY - A.tower.terraceY, Math.max(0.5, run)) / DEG;
        pitch = Math.min(-4, Math.max(-11, -(edge + 1 - fov / 2)));
      }
      rig.setTower([A.tower.pos[0] + hv[0] * off, A.tower.eyeY, A.tower.pos[2] + hv[1] * off], { yaw: yaw * DEG, pitch: pitch * DEG, fov: fov * DEG });
    }
    ui.root.querySelectorAll('#views [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === name));
  }
  // Settings that need a new start of the page. The setting itself goes to storage; where that is closed (a private window, a frame without
  // it) the address carries it instead. What is on the screen goes into the address for this one start, storage or not: the day, the instant
  // and the speed as ?day= &sim= &speed= (js/live/traffic.js reads them; not in live mode, which has only one instant), camera, view and card
  // as ?restore= (JSON). startApp puts it all back once and gives the page its address back. A host that ignores the reload gets a note.
  const reload = { now: () => location.reload() }, PLACE = ['day', 'sim', 'speed'];
  // what restart() wrote (null: an ordinary start), the day, instant and speed in it while no traffic runs, and the page's own address
  let back = null, held = null; { const q = new URLSearchParams(location.search), r = q.get('restore'); if (r) try { const k = JSON.parse(r); if (k && Array.isArray(k.c) && k.c.every(Number.isFinite) && k.c.length === (k.m === 'fp' ? 6 : 7)) { back = k; held = PLACE.map(x => q.get(x)); } } catch (e) { } }
  let own = back ? String(back.a || '') : location.search;
  function restart(k, v) {
    const u = new URL(location.href), P = u.searchParams; u.search = own; P.delete(k); store.set(k, v);
    const kept = store.get(k, null) === v; if (!kept) P.set(k, k === 'traffic' ? (v ? '1' : '0') : v);
    own = u.search; const n = (x, d) => +x.toFixed(d), TR = app.traffic && app.traffic.day() ? app.traffic : null, place = !TR ? held : TR.clock.mode === 'live' ? [null, null, null] : [TR.day(), new Date(TR.t()).toISOString(), String(TR.clock.speed)];
    const A = rig.anim && !rig.anim.to.follow ? rig.anim.to : rig, F = rig.mode === 'fp' ? rig.fp : null, on = ui.root.querySelector('#views .on');   // (a camera on its way: where it is going)
    const keep = { a: own, m: rig.mode, c: F ? [...F.pos.map(x => n(x, 2)), n(F.yaw, 5), n(F.pitch, 5), n(F.fov, 5)] : [...A.target.map(x => n(x, 2)), n(A.yaw, 5), n(A.pitch, 5), n(A.fov || rig.fov, 5), n(A.dist, 2)], v: on ? on.dataset.view : '', l: lastView,
      s: ui.cardKind && ui.sel ? [ui.cardKind, ui.sel, ui.el.card.classList.contains('compact') ? 1 : 0] : back && back.s, f: rig.mode === 'follow' ? [rig.chase ? 'chase' : 'follow', n(rig.chaseOff || 0, 4)] : back && back.f };
    if (place) PLACE.forEach((x, i) => { if (place[i] != null) P.set(x, place[i]); else P.delete(x); });
    P.set('restore', JSON.stringify(keep)); let moved = false; try { history.replaceState(null, '', u.href); moved = true; } catch (e) { }
    if (kept || moved) try { reload.now(); } catch (e) { }
    setTimeout(() => ui.toast(kept ? 'Saved. This applies when the page is opened again.' : 'This page cannot start again here, so the setting has no effect.'), 2500);
  }
  const marked = (name) => ui.root.querySelectorAll('#views [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === name));
  function restoreCamera() {
    const c = back.c; if (VIEWS[back.l] || back.l === 'tower') lastView = back.l;
    if (back.m === 'fp') rig.setTower(c.slice(0, 3), { yaw: c[3], pitch: c[4], fov: c[5] }); else { rig.anim = null; rig.target = c.slice(0, 3); [rig.yaw, rig.pitch, rig.fov, rig.dist] = c.slice(3); }
    marked(back.v);
  }
  /** the card (and a camera that followed): a stand at once, an aircraft when it is there. The first touch or another card ends the wait */
  function restoreCard() {
    const B = back, S = B.s, TR = app.traffic || null; if (TR) held = null;
    if (!S || (S[0] !== 'stand' && !TR)) { back = null; return; }
    const compact = () => ui.compact(!!S[2]);
    if (S[0] === 'stand') { if (qa.selectStand && qa.selectStand(S[1], false)) compact(); back = null; return; }
    const t0 = performance.now(), again = () => {
      if (back !== B) return; if (ui.cardKind) { back = null; return; }
      if (!TR.select(S[1], false)) { if (TR.settled() || performance.now() - t0 > 60000) back = null; else setTimeout(again, 100); return; }   // (it is not there any more)
      compact(); if (B.f && !B.moved) { TR.follow(B.f[0]); rig.anim = null; [rig.yaw, rig.pitch, rig.fov, rig.dist] = B.c.slice(3); rig.chaseOff = B.f[1]; } back = null;
    }; again();
  }
  function setting(k, v) {
    if (k === 'light') { lightMode = v; store.set('light', v); envCore.setLightMode(v); applyEnv(Date.now(), true); }
    else if (k === 'quality' || k === 'traffic') restart(k, v);
    else if (k === 'others') { showOthers = v; store.set('others', v); }
    else if (k === 'repflights') { store.set('repflights', v); if (app.traffic) app.traffic.setDay(app.traffic.day(), app.traffic.t()); }
  }
  // ---------------------------------------------------------------- data (Phase 2: METAR through the relay only)
  if (cfg.relay && !(cfg.relayInfo && cfg.relayInfo.features && cfg.relayInfo.features.metar === false)) {   // (a relay started with --no-metar answers 502)
    const wx = async () => { const L = await fetchMetarList(); if (L) { envCore.setReports(L); applyEnv(Date.now(), false); if (hooks.reports) hooks.reports(L); } else if (hooks.reports) hooks.reports([]); };
    wx(); setInterval(wx, RELAY.metarPollMs);
  }
  ui.emptyText = 'No traffic in this view.';
  ui.setNote('Static scene, no traffic'); ui.renderList(true, []);
  document.body.classList.add('no-traffic');   // (the Phase 3 traffic engine removes it when it starts)
  // (the Observed / Inferred legend is the UI shell's, js/live/shell.js; ?legend=1 opens it)
  // ---------------------------------------------------------------- loop
  { const V = VIEWS.overview; rig.anim = null; rig.target = V.target.slice(); rig.dist = V.dist; rig.yaw = V.yaw * DEG; rig.pitch = V.pitch * DEG; rig.fov = V.fov * DEG; }
  marked('overview'); if (back) restoreCamera();
  ui.progress(0.9, 'Almost there…'); await nextFrame();
  let last = performance.now(), simT = 0, tUi = 0, tEnv = 0, ftEMA = 16, tScale = 0;
  const post = { exposure: 0.45, shutter: 0, bloom: 0.012, vignette: 0.18, grain: 0.0, sat: 1.1 };
  function onResize() { S = size(); if (canvas.width !== S.cw || canvas.height !== S.ch) { canvas.width = S.cw; canvas.height = S.ch; } R.resize(S.rw, S.rh); rig.resize(canvas.clientWidth, canvas.clientHeight); }
  window.addEventListener('resize', onResize); onResize();
  // Object apron flood (fix round 2, review_visual_fix1.md N3) [inf]: the object programs (js/shaders/objects.js: buildings,
  // jet bridges, stairs, GSE - 'obj', 'objI', 'objG') get the ground's airfield map with every draw, so sha_obj_flood can light
  // what stands over the apron at night as the ground flood lights the apron. Samplers are rebound per draw (js/gl.js), so
  // every item of these programs carries them; an item may opt out with noFlood: true. The aircraft programs ('aircraft',
  // 'acr') get the same uniforms; their shaders include <sha_obj_flood> (js/shaders/aircraft.js / aircraft_real.js, fix round 2). The wrapper inherits
  // the item's own uniforms (Object.create: the aircraft items keep prototype-chained, per-frame updated uniforms) and is
  // re-made whenever an item's uniforms are replaced (e.g. the aircraft body item, every frame).
  const FLOOD_PROGS = new Set(['obj', 'objI', 'objG', 'aircraft', 'acr']); const gU = world.groundU || {};
  // (the markings package's apron light map, when its ground uniforms carry one: the same pools and lit area as the ground;
  // otherwise the airfield map is bound in its place with uObjLightOn 0, so the sampler is never left unbound)
  // Fix round 3 (review_visual_fix2.md V3 / V5): a noFlood item may carry nightAmb = [up, vert] (js/shaders/objects.js OBJ_NIGHT,
  // set by js/live/terminals.js): a dim warm night ambient instead of the flood (uObjNightAmb; every other item gets [0, 0], so
  // the program's uniform never keeps a previous item's value) [inf]
  const floodOn = gU.uAptMap ? { uAptMap: gU.uAptMap, uAptRect: gU.uAptRect, uObjFlood: 1, uObjLight: gU.uApLight || gU.uAptMap,
    uObjLightRect: gU.uApLight ? gU.uApLightRect : gU.uAptRect, uObjLightOn: gU.uApLight && gU.uApLightOn ? 1 : 0, uObjNightAmb: [0, 0] } : null;
  const floodOff = floodOn && { ...floodOn, uObjFlood: 0 }; let lampMesh = null;
  // the taxi and landing lights on the ground (js/shaders/objects.js LAMP): one flat piece per lit aircraft on or near the ground, at night
  if (floodOn) scene.extraItemFns.push(() => {
    if (nightF < 0.05) return []; const out = [], y = GROUND_Y + 0.05;
    for (const ac of scene.aircraft) {
      const on = ac.lightsOn, L = on && (on.landing ? LAMP.landing : on.taxi ? LAMP.taxi : null); if (!L) continue; const p = ac.pos, f = ac.fwd, k = 1 - sstep(LAMP.off[0], LAMP.off[1], p[1] - GROUND_Y); if (k <= 0 || Math.hypot(p[0] - camPos[0], p[2] - camPos[2]) > LAMP.maxDist) continue;
      if (!R.progs.lamp) { R.addProgram('lamp', LAMP_VS, LAMP_FS); lampMesh = new Mesh({ pos: new Float32Array([0, 0, -1, 1, 0, -1, 1, 0, 1, 0, 0, 1]), idx: new Uint32Array([0, 1, 2, 0, 2, 3]) }); }
      const x = p[0] + f[0] * ac.T.xMain, z = p[2] + f[2] * ac.T.xMain, h = Math.hypot(f[0], f[2]) || 1, r = L[0] + 4, U = { ...floodOn, uLamp: [L[0], L[1] * k * nightF] };
      out.push({ mesh: lampMesh, prog: 'lamp', blend: 'light', bothPasses: true, sortKey: () => 1e11, model: m4.basis([f[0] / h, 0, f[2] / h], [0, 1, 0], [x, y, z]), bbox: [x - r, y - 0.5, z - r, x + r, y + 0.5, z + r], castShadow: false, noCull: true, polyOffset: [-2, -7], uniforms: U });   // (after the paint, which it lights too: sortKey)
    }
    return out;
  });
  const floodWrapped = new WeakSet();
  function floodUniforms(items) {
    if (!floodOn) return;
    for (const it of items) {
      if (!FLOOD_PROGS.has(it.prog) || it.shadowOnly || it.ownFlood || (it.uniforms && floodWrapped.has(it.uniforms))) continue;
      const add = it.noFlood ? (it.nightAmb ? { ...floodOff, uObjNightAmb: it.nightAmb } : floodOff) : floodOn, u = it.uniforms;
      const w = typeof u === 'function' ? () => Object.assign(Object.create(u() || null), add) : Object.assign(Object.create(u || null), add);
      floodWrapped.add(w); it.uniforms = w;
    }
  }
  let camPos = [0, 100, 0];
  function tick() {
    if (!running) return;
    const tp = performance.now(); const wall = (tp - last) / 1000; const dt = Math.min(wall, 0.1); last = tp; simT += dt;
    const now = Date.now(); if (hooks.time) simT = hooks.time(simT);   // (the film recorder: scene time follows simulated time)
    try {
      if (hooks.frame) hooks.frame(now, dt);           // (Phase 3: traffic; it also asks for the environment, in sim time)
      rig.update(dt); if (hooks.camera) hooks.camera(dt);
      if (!hooks.frame && (tEnv += wall) > 30) { tEnv = 0; applyEnv(now, false); }
      const cam = rig.camera(); camPos = cam.pos; setLightViewer(camPos, 2 * Math.tan((cam.fov || 0.8) / 2) / Math.max(1, R.H || canvas.height || 720)); setLightFrame(simT);
      SHARP.pxm = (R.H || canvas.height || 720) / (2 * Math.tan((cam.fov || 0.8) / 2));
      if (hooks.view) hooks.view(cam);                  // (Phase 3: what this frame can see)
      const fr = scene.frame(simT, cam.pos); floodUniforms(fr.items);
      post.exposure = exposure; post.exposureLo = exposureLo;
      R.render(fr, cam, simT, post); scene.commit(); R.present(canvas.width, canvas.height);
      if ((tUi += wall) > 1) { tUi = 0; status(now); }
    } catch (e) { console.error(e); }
    const ft = performance.now() - tp; ftEMA += (ft - ftEMA) * 0.05;
    if (!FIXED_RES && (tScale += wall) > 2.5) { tScale = 0; const ns = ftEMA > 36 ? scale * 0.88 : ftEMA < 20 ? Math.min(Q.scaleMax, scale * 1.08) : scale; if (Math.abs(ns - scale) > 0.02) { scale = clamp(ns, 0.4, Q.scaleMax); onResize(); } }
    requestAnimationFrame(tick);
  }
  function status(now) {
    if (hooks.status) { try { return hooks.status(now); } catch (e) { console.warn('[shell] status', e); } }
    ui.setStatus({ state: 'snap', text: cfg.relay ? 'Relay · no traffic' : 'Static scene', sub: '', title: 'Airfield, sun, sky and weather, without traffic' + (cfg.relay ? ' (relay connected: METAR)' : ' (no relay: no live weather)') });
    const M = metar; const wx = M ? `${M.windDir != null ? String(M.windDir).padStart(3, '0') + '°' : 'VRB'} ${M.windKt ?? 0} kt${M.clouds.length ? ' · ' + M.clouds.map(c => c.cover + String(c.ft / 100).padStart(3, '0')).join(' ') : ''}` : '';
    ui.setClock(new Date(now), wx + envCore.clockNote());
  }
  ui.progress(1, 'Ready'); ui.ready(); status(Date.now());
  requestAnimationFrame(tick);
  // ---------------------------------------------------------------- QA camera helpers (used by the test harness)
  const vh = (x, z) => Math.atan2(x, -z) / DEG;   // camera yaw (deg) that puts the camera in direction (x, z) from the target
  const look = (target, yawDeg, pitchDeg, dist, fovDeg = 50) => { rig.stopFollow(); rig.leaveTower(); rig.anim = null; rig.target = target.slice(); rig.yaw = yawDeg * DEG; rig.pitch = pitchDeg * DEG; rig.dist = dist; rig.fov = fovDeg * DEG; };
  const standByName = (n) => (cfg.stands && cfg.stands.stands || []).find(s => s.name === String(n)) || null;
  const qa = {
    hideUI: (on = true) => document.body.classList.toggle('qa', on),
    look,
    view(name) { view(name); if (rig.anim) { rig.anim.t = rig.anim.dur; rig.update(0); } return true; },
    /** threshold view: behind the landing threshold of end `name` ('18L' ...), looking along the landing direction */
    threshold(name, dist = 650, pitch = 6, fov = 50) {
      const E = GEO.runwayEnd(name); if (!E) return false; const h = GEO.hdgVec(E.hdg);
      look([E.thr[0] + h[0] * 300, G, E.thr[1] + h[1] * 300], (E.hdg + 180) % 360, pitch, dist, fov); return true;
    },
    /** stand view: ahead of the stand's nose point, to one side, looking back at the stand (side +1 = left of the aircraft) */
    stand(name, dist = 62, side = 1, pitch = 17, fov = 50) {
      const s = standByName(name); if (!s) return false; const h = GEO.hdgVec(s.hdg);
      const c = [s.nose[0] - h[0] * 18, G, s.nose[1] - h[1] * 18]; const lf = [h[1], -h[0]];   // aircraft's left (x, z)
      const off = [h[0] * 0.75 + lf[0] * 0.66 * side, h[1] * 0.75 + lf[1] * 0.66 * side];
      look(c, vh(off[0], off[1]), pitch, dist, fov); return true;
    },
    tower(dist = 190, yaw = 245, pitch = 12) { if (!A.tower) return false; look([A.tower.pos[0], G + 22, A.tower.pos[2]], yaw, pitch, dist); return true; },
    /** QA ONLY (scale checks; never called by the app): an aircraft model parked nose-in at a stand, neutral livery, src 'qa' */
    async placeModel(name, icao = 'A320') {
      const s = standByName(name); const m = TYPE_MODELS[icao]; if (!s || !m || !TYPES[m.t]) return false;
      const ac = new LiveAircraft(m.t, m.m && MODEL_SOURCES[m.m] ? m.m : null, liveryForAirline(null), { id: 'qa-' + name, lod: 1, lodDist: Q.lod, shadowDist: Q.shadowDist });
      const h = GEO.hdgVec(s.hdg); const x = ac.T.xMain;   // model origin = main gear, xMain m behind the nose tip (sfo3d syncViews)
      ac.pos = [s.nose[0] - h[0] * x, G, s.nose[1] - h[1] * x]; ac.fwd = [h[0], 0, h[1]]; ac.gear = 1; ac.dirt = 0.35;
      Object.assign(ac.lightsOn, aircraftLightStates({ phase: 'parked', ground: true, gs: 0, altAgl: 0, stale: false }));
      scene.add(ac); qaModels.push(ac); await ac.ready; return { stand: name, type: m.t, model: m.m || null, L: ac.T.L, span: ac.T.span || null, src: 'qa' };
    },
    clearModels() { for (const a of qaModels.splice(0)) { const i = scene.aircraft.indexOf(a); if (i >= 0) scene.aircraft.splice(i, 1); } },
    info: () => ({ world: world.info, anchors: world.anchors, quality: Q.name, extensions: extensions().map(e => e.name), runways: GEO.RUNWAYS.map(r => ({ id: r.id, hdg: r.hdg, len: +r.len.toFixed(1), width: r.width })) }),
  };
  const app = { R, scene, rig, post, ui, world, view, lastView: () => lastView, applyEnv, flood: floodOn, qa, env: () => envCore.state, envCore, geo: GEO, data, extensions, frameNow: () => { last = performance.now() - 16; tick(); },
    cfg, mode: cfg.mode, hooks, quality: Q, reload, light: { deck: DECK, clouds: CLOUD_SUN, exposure: EXPO, haze: HAZE } };   // light: the [inf] lighting values, to try others in the page
  window.SHA = app;
  // extensions: start hooks (live systems), per-frame items and lights
  for (const e of extensions()) {
    if (e.frame) scene.extraItemFns.push((t) => { try { return e.frame(t, app) || []; } catch (err) { console.warn('[ext] frame ' + e.name, err); return []; } });
    if (e.lights) scene.staticLights.push((t) => { try { return e.lights(t, app) || []; } catch (err) { return []; } });
    if (e.start) { try { await e.start(app); } catch (err) { console.error('[ext] start ' + e.name, err); } }
  }
  if (back) { try { history.replaceState(null, '', location.pathname + own + location.hash); } catch (e) { } restoreCard(); }
  return app;
}
