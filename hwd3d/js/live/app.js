// Hayward Live 3D - application shell: boot, render loop, feeds (live relay / replay / one recorded instant), environment,
// camera views, picking, UI glue, QA hooks (hwd3d Phase 2, P4).
// Forked from sfo3d/js/live/app.js @ a967f9b (596 lines), rewritten around the Phase 2 contracts (docs/phase2_fork_map.md
// 2.10). Kept: the quality tiers and the dynamic resolution (frame time held near 33 ms; ?fixedres=1 pins it for QA
// stills), the WebGL2 checks and the context-loss message, the boot progress, the tick order (traffic.update ->
// physics.resolve -> views.sync -> rig.update -> environment every 30 s -> scene.frame -> R.render -> scene.commit ->
// R.present -> labels; list + status every 1 s, the card every 0.5 s), the aircraft-light viewer / frame / environment
// hooks of js/env/aircraft_lights.js (setLightViewer, setLightFrame, setLightEnv with sfo3d's WebGL2-renderer day gain
// DAY_GAIN / 258, app.js line 237), DOM labels projected with C.vpNear, tap picking, follow / chase / free camera, the
// METAR poll every 60 s, the settings, window.<hook>.qa camera helpers.
// Changed:
//  - the world is P2's (buildSite + buildHwdWorld; render_env.js applyEnvToRenderer does the fog / clouds / exposure that
//    sfo3d's applyEnv did here); traffic, parking, physics and the aircraft drawables are P3's (Traffic, ParkingModel,
//    GroundPhysics, AircraftViews); ground heights come from site.groundY (no GROUND_Y);
//  - modes: live (relay StreamFeed, adaptive display delay starting from the relay's poll period), replay (the relay's
//    --replay or P1's in-page shim: the display runs features.replay.lookahead_s, 60 s, behind with the delay fixed, and
//    the stream starts with ?history = lookahead_s + 5 s, P1 docs/phase2_relay.md "How the app must handle the holes"),
//    snapshot (one instant S of P1's pack: the engine is run over the PRE_S s before S on the pack's own events, then
//    the traffic clock is frozen at S + lookahead_s, so S is drawn between real fixes; only rotors and lights move);
//  - D1 / fork map 2.0: names on screen come only from tr.ident (label = callsign / registration / type; type only for a
//    masked track); the DOM, the QA hooks' track lists and every log line carry an opaque per-page id, never a track key;
//  - views: Overview, Tower (eye at the cab, site.anchors.tower), Green Ramp, West Hangars (P2 dev/world.js framings) and
//    28L Final (above and behind an aircraft on the published 4.0 deg VASI path, NASR); the status line counts traffic by phase.
//  - altitudes (round-2 recheck m7; review round 3 iteration 2, F5): list, 3-D labels and card show ONE value per aircraft,
//    the DRAWN height at the display time (ui.js altitudeOf: at a fix the report as the engine reads it - alt_geom + 108 ft,
//    the HWD calibration - between fixes the drawn path), so the number never contradicts the 3-D picture; refreshed on the
//    list's 1-s tick; the card adds the height above the NASR field elevation from the same rounded value (or above the
//    ground for a body drawn airborne lower than the field elevation) and names the method on its data line [inf]; the
//    altimeter-equivalent value (alt_baro with the KHWD altimeter setting) is only in the method note. altCtx() / qnhAt() below.
//  - Phase 3b (2026-11-14): the aircraft drawables are the detailed models for PC12 / SF50 (js/live/aircraft.js drives their
//    gear, flaps, propeller, controls and lights); the follow / chase target and the labels use the drawable's dims record
//    (the model's frame); hooks for the video pipeline (docs/phase3_video.md section 8): HWD.stepEngine(now, dt),
//    frame(wall, {engineDt, render, cut}) with a separate engine dt, a no-draw frame and a camera cut, HWD.qa.frame(opts),
//    HWD.setPost({shutter, ...}), HWD.setCamera(fn | null).
//  - Phase 6 (docs/phase6_page.md): the published page - the render scale is also capped by the GPU memory of the render targets (fitScale below: a phone at
//    device pixel ratio 3), sizes follow the canvas itself and wait until an address bar has stopped moving, a lost graphics context restarts the page at
//    the same place with a smaller budget, the followed aircraft is aimed at the part of the screen no sheet covers, one line says what still loads.
// Dropped (SFO only): jet bridges and the gate system, airfield-lighting fixtures, ALS structures, reservoirs and the shore
// field, flysfo gates, routes, LiveATC feed tuning and the audio delay (D2: a link-out only), airliner models and markers.
import { initGL, gl } from '../gl.js';
import { Renderer } from '../renderer.js';
import { Scene } from '../scene.js';
import { buildSite } from '../world/site.js';
import { SITE } from '../world/site_model.js';
import { buildHwdWorld, releaseAirportMap } from './world.js';
import { AppEnv } from '../env/app_env.js';
import { applyEnvToRenderer } from '../env/render_env.js';
import { setLightViewer, setLightFrame, setLightEnv, DAY_GAIN } from '../env/aircraft_lights.js';
import { Traffic, phaseLabel, category, DELAY_MS, DELAY_MAX } from './traffic.js';
import { ParkingModel } from './parking.js';
import { GroundPhysics } from './ground.js';
import { AircraftViews } from './aircraft.js';
import { ParkedPlanes } from './parked.js';
import { PARKED } from '../../data/ramp/parked.js';
import { StreamFeed, fetchMetar, parsePayload } from './feed.js';
import { CameraRig } from './controls.js';
import { UI, VIEW_NAMES, altitudeOf, altShort, altCard, altMethod } from './ui.js';
import { isClass, classNote } from './replay_classes.js';
import { indexReports, selectReport, STALE_MIN } from '../env/state.js';
import { INHG_HPA } from '../env/wx/metar.js';
import { hwdStats, statsLine, statsHtml, phaseCounts } from './stats.js';
import { towerStatus } from './classifier.js';
import { thrWorld, rwyAxis, FT, FIELD_ELEV_FT } from '../geo.js';

const DEG = Math.PI / 180, KT = 1852 / 3600;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// quality tiers: P2's world tiers 'high' | 'low' (pavement map 0.5 / 1 m, NAIP 1.2 / 2.4 m); msaa / shadow map as P2's dev
// page; canvas caps and dynamic resolution as sfo3d's high / low tiers
// One quality level (owner decision OD1, 2026-11-13, docs/PLAN.md 6b): the full-feature, highest-resolution
// tier everywhere - no phone 'lite' tier and no ?quality=low (fix round 1 removed the low tier that was still selectable)
const QUALITY = {
  high: { name: 'high', world: 'high', msaa: 4, shadow: 4096, scaleMax: 1.0, dprMax: 3, maxPx: 3.2e6, aniso: 8 },
};
// GPU memory of what the renderer allocates per rendered pixel (js/renderer.js, counted 2026-12-22 with tools/page/gpu_meter.js): two RGBA16F colours and a D32F
// depth with MSAA (20 bytes a sample), three RGBA16F and the bloom chain (24 + 5.3), final + overlay + depth copy (12); the canvas itself (4, three buffers);
// and what does not depend on the size, counted 2026-12-25 on the measured airport, every object once (nothing is there twice or was uploaded twice): three D32F shadow
// maps 201 MB; textures 307 MB (photographs 192 with the one of the town of F-112, pavement 96, water 7, sky, lamp and noise tables 11); meshes of the airport, hills and town 58 MB; and the detailed
// aircraft, which stay once they have been drawn: 9 to 18 MB a type, SF50 26, PC-12 51 [inf: from their numbers of vertices and triangles, checked on three types],
// so 145 MB for a recorded hour with nine of the types (no recorded hour has more) and 189 MB for all eleven.
const bytesPerPx = (msaa) => 20 * msaa + 24 + 16 / 3 + 12, CANVAS_BPP = 12;
const fixedBytes = (Q) => 3 * 4 * Q.shadow * Q.shadow + (SITE.ground === 'new' ? 307e6 + 58e6 + 145e6 : 125e6 + 90e6);
// A phone's browser is stopped by the system when a page holds too much graphics memory (iOS gives no figure and no warning): on touch devices the sum stays
// below this, whatever the pixel ratio; laptops keep maxPx only. After a context lost while the page was in view the rendered pixels go down by a third.
// [inf: set so that the picture is as sharp as it was before the measured airport (U-009): 224 MB for the pixels of a phone, 880 x 1905 on a 390 x 844 screen, and maxPx
// on a tablet. What a phone or tablet can hold was never measured on a device: this is a judgement, and the restart is what is left when it is wrong]
const GPU_BYTES = { phone: 935e6, tablet: 1145e6 };
const touchKind = () => { const u = navigator.userAgent; return /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) || (/Android/i.test(u) && !/Mobile/i.test(u)) ? 'tablet' : /iPhone|iPod|Android/i.test(u) ? 'phone' : null; };
// what a restart of this page keeps (session only; the page works without it)
const session = { get(k) { try { return JSON.parse(sessionStorage.getItem('hwdlive.' + k) || 'null'); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem('hwdlive.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
const store = { get(k, d) { try { const v = localStorage.getItem('hwdlive.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('hwdlive.' + k, JSON.stringify(v)); } catch (e) { } } };
function pickQuality() { return QUALITY.high; }
const nextFrame = () => new Promise(r => setTimeout(r, 0));
const Q_ = new URLSearchParams(location.search);
const FIXED_RES = Q_.has('fixedres');
const SRC_TXT = (s) => !s ? null : /^adsb/.test(s) ? 'ADS-B 1090' : /^adsr/.test(s) ? 'ADS-R (UAT rebroadcast)' : /^tisb/.test(s) ? 'TIS-B' : /mlat/.test(s) ? 'MLAT' : /mode_s/.test(s) ? 'Mode S' : s;

// cfg: { mode: 'live'|'replay'|'snapshot', relayInfo, replayInfo, snapshot: {pack, at (s), preS}, note, airport, taxigraph, about, attrib,
//        startAt (ms: the recording did not load, its hour still sets the clock, the sun and the tower) }
export async function startApp(cfg) {
  const root = document.getElementById('app');
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; root.prepend(canvas);
  const Q = pickQuality();
  const mode = cfg.mode; const snap = mode === 'snapshot' ? cfg.snapshot : null;
  let lightMode = store.get('light', 'real'), showOthers = store.get('others', true);
  // a recording that did not load: the picture shows its hour (the published page knows it), else the light of midday - never the present time, which may be night
  const noData = mode === 'replay' && !cfg.relayInfo; if (noData && !cfg.startAt) lightMode = 'day';
  let selected = null, followMode = null; let relayPoll = cfg.relayInfo && cfg.relayInfo.poll || null;
  // opaque per-page ids for the DOM (fork map 2.0: a track key never reaches the UI)
  const idByKey = new Map(), keyById = new Map(); let nextId = 1;
  const idOf = (k) => { if (k == null) return null; let i = idByKey.get(k); if (i == null) { i = nextId++; idByKey.set(k, i); keyById.set(i, k); } return i; };
  const ui = new UI(root, {
    onSelect: (id, fly) => select(id == null ? null : keyById.get(id), fly), onView: (v) => view(v), onFollow: (m) => followCmd(m),
    onSetting: (k, v) => setting(k, v), showOthers: () => showOthers, idOf, altCtx: () => altCtx(),
    onStatsOpen: () => statsSheet(), onAtcOpen: () => ui.setAtc(sceneTime(), mode),
    typeOnly: cfg.typeOnly, modes: cfg.modes || null, jump: cfg.jump || null, remembers: mode === 'live',
  });
  ui.root.querySelector('[data-set="light"]').value = lightMode; ui.root.querySelector('[data-set="others"]').checked = showOthers;
  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });   // no zoom of the page itself (Safari ignores the viewport's user-scalable=no)
  ui.setAbout(cfg.about || ''); ui.setAttrib(cfg.attrib || '');
  try {
    ui.progress(0.05, 'Starting graphics…'); await nextFrame();
    initGL(canvas);
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This browser lacks floating-point render targets (WebGL2 EXT_color_buffer_float).');
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    window.ANISO = Math.min(ext ? gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1, Q.aniso);
  } catch (e) { ui.fail('Sorry — this browser can\'t run the 3D view (WebGL 2 required).<br><small>' + String(e.message || e) + '</small>'); throw e; }
  let running = true;
  // A lost context (iOS takes it from a page in the background, or when graphics memory runs out): everything on the GPU is gone, so the page starts again,
  // at the same view and place in the recording and with a smaller memory budget. By itself at most twice in five minutes, then on a tap.
  const past = session.get('lost'), lostN = past && Date.now() - past.at < 300e3 ? past.n : 0, lostM = (past && past.m) || 0, bySelf = session.set('lost', past || { n: 0, at: 0 }) && lostN < 2;   // (without a store the restarts cannot be counted: on a tap only)
  let lost = false, seen = false; const gone = () => lost || gl.isContextLost(), restart = () => {
    session.set('lost', { n: lostN + 1, m: Math.min(3, lostM + (seen ? 1 : 0)), at: Date.now() });
    try { const from = cfg.replayInfo && cfg.replayInfo.from; session.set('resume', { at: Date.now(), view: currentView, startS: from ? Math.max(0, Math.round((sceneTime() - from) / 1000)) : 0 }); } catch (e) { }   // (lost while still starting: from the beginning)
    location.reload();
  };
  const lostText = 'The device took the graphics memory away from this page.' + (bySelf ? ' It starts again by itself in a moment.' : '') + '<br><button id="again">Start again</button>';
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; seen = document.visibilityState === 'visible'; running = false; ui.fail(lostText); const b = document.getElementById('again'); if (b) b.onclick = restart; if (bySelf && document.visibilityState === 'visible') setTimeout(restart, 1500); });
  document.addEventListener('visibilitychange', () => { if (lost && bySelf && document.visibilityState === 'visible') setTimeout(restart, 500); });
  // ---------------------------------------------------------------- sizes
  const touch = touchKind(), phone = !!touch;
  const memPx = phone ? Math.max(0.35e6, (GPU_BYTES[touch] - fixedBytes(Q)) / (bytesPerPx(Q.msaa) + CANVAS_BPP) * Math.pow(2 / 3, lostM)) : Infinity;   // pixels the budget pays for
  let scale = Q.scaleMax; const size = () => {
    // a phone: its own pixel ratio, both the canvas and the render targets inside the memory budget; elsewhere as before (ratio <= 2, render targets <= maxPx)
    let dpr = Math.min(window.devicePixelRatio || 1, phone ? Q.dprMax : 2), s = scale;
    if (phone) dpr *= Math.min(1, Math.sqrt(Math.min(memPx, Q.maxPx) / (canvas.clientWidth * canvas.clientHeight * dpr * dpr)));
    const cw = Math.max(1, Math.round(canvas.clientWidth * dpr)), ch = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (cw * ch * s * s > Q.maxPx) s = Math.sqrt(Q.maxPx / (cw * ch));
    return { cw, ch, rw: Math.max(2, Math.round(cw * s)), rh: Math.max(2, Math.round(ch * s)) };
  };
  let S = size(); canvas.width = S.cw; canvas.height = S.ch;
  const R = new Renderer(S.rw, S.rh, { msaa: Q.msaa, shadowRes: Q.shadow });
  R.onFatal = (html) => ui.fail(html);
  // ---------------------------------------------------------------- world (P2)
  ui.progress(0.12, 'Building the airfield…'); await nextFrame();
  const site = buildSite(cfg.airport);
  const world = buildHwdWorld(R, cfg.airport, { site, quality: Q.world, taxigraph: cfg.taxigraph || null, log: (s) => console.log(s) });
  const scene = new Scene(R, world); scene.staticLights.push(world.staticSprites);
  const gy = (x, z) => site.groundY(x, z);
  // ---------------------------------------------------------------- environment (P2: AppEnv + applyEnvToRenderer)
  ui.progress(0.4, 'Sun and weather…'); await nextFrame();
  const envCore = new AppEnv({ mode, relayInfo: cfg.relayInfo || (noData && cfg.startAt ? { features: { replay: { speed: 1 } } } : null), snapshotNow: snap ? snap.at * 1000 : null, search: location.search, station: 'KHWD' });
  envCore.setLightMode(lightMode); envCore.attachHud(root);
  if (snap) envCore.setReports((snap.pack.metar || []).filter(m => m.obsTime <= snap.at && m.obsTime >= snap.at - 3 * 3600).sort((a, b) => b.obsTime - a.obsTime));
  let exposure = 0.45, nightF = 0, metar = null;
  function applyEnv(now, force) {
    if (gone()) return envCore.state;
    const E = envCore.update(now, null);
    const r = applyEnvToRenderer(R, world, E, { quality: Q.world, force });
    exposure = r.exposure; nightF = r.nightF; metar = envCore.summary();
    // aircraft lights: Allard visibility and the day display gain of the WebGL2 renderer (sfo3d app.js: DAY_GAIN / 258)
    if (r.changed) setLightEnv(E, DAY_GAIN / 258);
    return E;
  }
  // ---------------------------------------------------------------- traffic (P3)
  ui.progress(0.55, 'Traffic engine…'); await nextFrame();
  const parking = new ParkingModel({ airport: cfg.airport, taxigraph: cfg.taxigraph || null, site });
  const traffic = new Traffic({ airport: cfg.airport, taxigraph: cfg.taxigraph || null, site, parking, persist: mode === 'live' });
  envCore.setTraffic(traffic); if (noData && cfg.startAt) envCore.setDataNow(cfg.startAt + traffic.delay, Date.now());   // (the display runs `delay` behind the newest report)
  const physics = new GroundPhysics({ site, net: traffic.net, parking });
  const views = new AircraftViews(scene, { quality: Q.world });
  applyEnv(Date.now(), true);
  releaseAirportMap(world);
  // parked aircraft after the aerial photograph (OD20): no traffic, so the engine, the lists and the counts do not know them. A recording brings the list of the places its own aircraft need (tools/ramp/clear_parked.mjs)
  const kept = snap ? snap.pack.parked : cfg.replayInfo && cfg.replayInfo.parked, parked = new ParkedPlanes({ site, parking, scene, R, out: kept && kept.out, recorded: !!kept && kept.id === PARKED.id && mode !== 'live' });
  let parkedSel = null; parked.onDrop = (p) => { if (parkedSel === p) select(null); };
  // ---------------------------------------------------------------- camera
  const rig = new CameraRig(canvas, { heightAt: site.terrainY, roofAt: (x, z) => { const b = site.buildingAt(x, z); return b ? gy(x, z) + (b.height_m || 0) : null; }, onTap: (x, y) => tap(x, y), onUserMove: () => { if (followMode && rig.mode !== 'follow') followMode = null; markView(null); } });
  const P = (x, z) => [x, gy(x, z), z];
  const tw = site.anchors.tower;
  // named views. Orbit views: target, yaw = view heading (deg, where the camera looks), pitch down (deg), dist (m), fov;
  // pyaw, ptarget, ppitch, pdist, pfov: the same on portrait screens (P2 dev/world.js VIEWS framings, which use the same convention).
  // A wide screen has the flight list over its left 384 px: the targets of overview and final28l lie left of the airport, so that it stands in the free part
  const A28 = rwyAxis('28L'), T28 = thrWorld('28L');
  const past28 = (m, left = 0) => P(T28[0] + A28.dir[0] * m + A28.dir[1] * left, T28[2] + A28.dir[1] * m - A28.dir[0] * left);   // m past the threshold of 28L, left of its centre line
  const VIEWS = {
    // pdist: the distance on portrait screens before portraitK (fix round 1: 2,700 m x 2.39 put the phone camera 6.45 km out,
    // an 11-m aircraft was 1.5 px); 1,250 m x 2.39 = 3 km frames the two runways across a 390-px screen
    overview: { target: P(-323, -159), yaw: 22, pitch: 34, dist: 2100, fov: 45, ptarget: P(40, 30), pyaw: 300, ppitch: 30, pdist: 1250 },
    // the cab is only 13 m above the field: both runways lie less than 3 degrees below the horizon. So a long lens, aimed where they are nearest and no hangar stands
    // before them, with the horizon near the middle of the free picture; the ground at the tower's foot (the photograph is coarse from so near) stays out of it
    tower: { eye: tw ? [tw.x, tw.eyeY, tw.z] : [38.5, 23.6, -409.6], yaw: 190, pitch: 2, fov: 36, pyaw: 197, ppitch: 1, pfov: 28 },
    green: { target: P(-50, -335), yaw: 30, pitch: 38, dist: 230, fov: 50 },
    west: { target: P(-235, -615), yaw: 335, pitch: 32, dist: 430, fov: 50 },
    // from 650 m before the threshold and 120 m up, some 65 m above an aircraft on the 4.0 deg approach path (NASR VASI 28L): the whole runway, its two holding places and the last part of the approach
    final28l: { target: past28(350, 110), yaw: A28.hdg - 4, pitch: 7, dist: 1010, fov: 34, ptarget: past28(350), pyaw: A28.hdg - 2, pdist: 422 },
  };
  const upright = () => canvas.clientWidth < canvas.clientHeight;
  const markView = (name) => { heldView = name; ui.root.querySelectorAll('#views [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === name)); };
  function view(name, instant = false) {
    const v = VIEWS[name]; if (!v) return false;
    rig.stopFollow(); followMode = null;
    const portrait = upright(), q = (k) => portrait && v['p' + k] != null ? v['p' + k] : v[k];
    if (v.eye) rig.setTower(v.eye, { yaw: q('yaw') * DEG, pitch: q('pitch') * DEG, fov: q('fov') * DEG });
    else {
      rig.leaveTower();
      const to = { target: q('target').slice(), yaw: (q('yaw') + 180) * DEG, pitch: q('pitch') * DEG, dist: q('dist'), fov: q('fov') * DEG };
      if (instant) rig.set(to); else rig.flyTo(to);
    }
    markView(name); currentView = name;
    return true;
  }
  let currentView = null, heldView = null;   // heldView: the named view while nobody has moved it
  // follow / chase target: the drawn body (Phase 3b: the drawable's dims record, i.e. the detailed model's frame for PC12 / SF50)
  const followFn = (key) => () => { const tr = traffic.tracks.get(key); if (!tr || !tr.disp.valid || tr.removed) return null; const D = tr.disp, T = views.dimsOf(tr) || {}; return { p: [D.x, D.y + (T.Hc || 1.5), D.z], hdg: D.hdg * DEG, L: T.L || 9 }; };
  function select(key, fly) {
    const tr = key != null ? traffic.tracks.get(key) : null; parkedSel = null;
    if (!tr) { selected = null; ui.renderCard(null); if (followMode) { rig.stopFollow(); followMode = null; } ui.renderList(true, [...traffic.tracks.values()]); return; }
    selected = key;
    if (fly && tr.disp.valid) { rig.leaveTower(); rig.setFollow(followFn(key), { chase: false }); followMode = 'follow'; markView(null); }
    ui.renderCard(tr, cardExtra(tr)); ui.renderList(true, [...traffic.tracks.values()]);
    if (window.innerWidth < 760) ui.setSheet('peek');
  }
  // a parked aircraft of the photograph: its card says what it is; the camera goes to it as to any other
  function selectParked(p) {
    select(null); parkedSel = p; ui.renderParked(parked.text(p)); if (window.innerWidth < 760) ui.setSheet('peek');
    rig.leaveTower(); rig.setFollow(() => ({ p: [p.x, p.y + (p.T.Hc || 1.3), p.z], hdg: p.hdg * DEG, L: p.T.L }), { chase: false }); followMode = 'follow'; markView(null);
  }
  function cardExtra(tr) {
    const now = engineNow();
    const spot = tr.park && tr.park.spotId ? parking.byId.get(tr.park.spotId) : null;
    const type = tr.ident && tr.ident.icaoType;   // (the note says what is drawn: an aircraft that has left the picture has none)
    return { modelNote: isClass(type) ? classNote(type, views.dimsOf(tr)) : views.get(tr.key) ? views.modelNote(tr) : null, follow: tr.key === selected ? followMode : null, tScene: sceneTime(), parkLabel: spot ? spot.zone : null,
      ageS: tr.lastFixT ? Math.max(0, (now - tr.lastFixT) / 1000) : null, staleMs: tr.stale ? now - tr.lastRecv : null, srcText: SRC_TXT(tr.info && tr.info.src),
      held: !!(streamFeed && (streamFeed.map.get(tr.key) || {})._held) };
  }
  function followCmd(m) {
    if (parkedSel && m === 'free') { rig.stopFollow(); followMode = null; }
    if (!selected) return;
    if (m === 'free') { rig.stopFollow(); followMode = null; }
    else { rig.leaveTower(); rig.setFollow(followFn(selected), { chase: m === 'chase', pitch: m === 'chase' ? 9 * DEG : undefined }); followMode = m; markView(null); }
    const tr = traffic.tracks.get(selected); if (tr) ui.renderCard(tr, cardExtra(tr), true);
  }
  let screenPts = new Map();
  function tap(x, y) {
    const L = ui.labelAt(x, y); if (L != null && keyById.has(L)) { select(keyById.get(L), true); return; }
    let best = null, bd = 1e9;
    for (const [key, p] of screenPts) { const d = Math.hypot(p.x - x, p.y - y); if (d < Math.max(28, p.r) && d < bd) { bd = d; best = key; } }
    if (best) { select(best, true); return; }
    const p = lastC && parked.pick(x, y, lastC, canvas.clientWidth, canvas.clientHeight, phone ? 20 : 12);
    if (p) selectParked(p); else if (selected || parkedSel) select(null);
  }
  function setting(k, v) {
    if (k === 'light') { lightMode = v; store.set('light', v); envCore.setLightMode(v); applyEnv(Date.now(), true); }
    else if (k === 'others') { showOthers = v; store.set('others', v); ui.renderList(true, [...traffic.tracks.values()]); }
    else if (k === 'clearParked') traffic.clearParked();
    else if (k === 'mode' && cfg.modes) cfg.modes.go(v);
    else if (k === 'jump' && cfg.jump && v !== '') cfg.jump.go(v);
  }
  // ---------------------------------------------------------------- clocks
  // engine clock: wall time, except in snapshot mode (frozen at S + lookahead_s once the pre-roll has run)
  let frozenNow = null;
  const engineNow = () => frozenNow != null ? frozenNow : Date.now();
  // scene time on the data clock (the recording's clock in replay / snapshot; real time minus the delay live)
  const sceneTime = () => snap ? snap.at * 1000 : envCore.clock.trafficTime(Date.now());
  // an engine-clock instant (event times) -> the data clock
  const toData = (t) => { const A = envCore.clock.anchor; return mode === 'replay' && A ? A.dataNow + (t - A.wall) * (envCore.clock.replaySpeed || 1) : t; };
  const hhmm = (t) => new Date(toData(t)).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
  // ---------------------------------------------------------------- altitude reference (review round-2 recheck m7)
  // The list, the 3-D labels and the card show the drawn height MSL at the display time (ui.js altitudeOf; review round 3
  // iteration 2, F5) and the card the height above the field elevation from the same value; the altimeter setting below
  // only gives the altimeter-equivalent value of the card's method note. qnhAt(t): the altimeter setting of the latest KHWD report at or before the scene time t
  // (data clock: the recording's in replay / snapshot) and at most STALE_MIN (90) min old, from the reports the environment
  // holds (relay /api/metar, the shim's pack reports, the snapshot pack's). A QA weather override (?metar= / ?wx=) is not the
  // traffic's weather and is never used for altitudes.
  const FIELD_FT = (cfg.airport && cfg.airport.frame && cfg.airport.frame.field_elev_ft) ?? FIELD_ELEV_FT;   // NASR 52.1 ft
  let qIdx = null, qReps = null;
  // -> {qnh: {inHg, obsMs, ageMin} | null, why: null | 'override' | 'none' | 'stale' | 'noalt'}
  function qnhAt(t) {
    if (envCore.forced) return { qnh: null, why: 'override' };
    if (t == null || !Number.isFinite(t)) return { qnh: null, why: 'none' };
    if (qReps !== envCore.reports) { qReps = envCore.reports; qIdx = indexReports(qReps, t); }
    const cur = selectReport(qIdx, t, false); if (!cur || cur.obsMs == null) return { qnh: null, why: 'none' };
    const inHg = cur.d.altimeter_inhg ?? (cur.d.qnh_hpa ? cur.d.qnh_hpa / INHG_HPA : null);
    const ageMin = (t - cur.obsMs) / 60000;
    if (!inHg) return { qnh: null, why: 'noalt' };
    return ageMin >= 0 && ageMin <= STALE_MIN ? { qnh: { inHg, obsMs: cur.obsMs, ageMin }, why: null } : { qnh: null, why: 'stale' };
  }
  // (iteration 3, F8: surface(x, z) lets the card say 'above the runway' for a low body over one)
  const AC = { tD: 0, qnh: null, qnhWhy: null, fieldFt: FIELD_FT, groundFt: (x, z) => gy(x, z) / FT, surface: (x, z) => site.surface(x, z), qT: null, qR: null };
  function altCtx() {
    AC.tD = traffic.displayTime(engineNow());
    const tS = sceneTime();
    if (AC.qR !== envCore.reports || AC.qT == null || Math.abs(tS - AC.qT) > 5000) { const q = qnhAt(tS); AC.qnh = q.qnh; AC.qnhWhy = q.why; AC.qT = tS; AC.qR = envCore.reports; }
    return AC;
  }
  const towerOf = (e) => towerStatus(toData(e.t));                    // event tower state on the DATA clock (fork map I3)
  const towerAtScene = () => { const h = new Date(sceneTime()).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hour12: false }); const n = +h % 24; return n >= 7 && n < 21; };
  // ---------------------------------------------------------------- data
  // (U-039) the relay answers whether or not its own sources do: api/status has the age of each source's last good answer. sources: {good: when (this clock, ms) the
  // newest one came, limit: how old it may be, names, err}. 2 min, longer only for a source that is asked less often than that because its day's requests run down
  const opened = Date.now(); let sources = null;
  async function askSources() {
    try {
      const r = await fetch('api/status', { cache: 'no-store' }); if (!r.ok) return; const L = Object.values((await r.json()).providers || {}); if (!L.length) return;
      const q = L.filter(p => p.last_ok_age_s != null).map(p => ({ age: p.last_ok_age_s, limit: p.backoff_s ? 120 : Math.max(120, 1.5 * (p.expected_period_s || 0)) })).sort((a, b) => (a.age - a.limit) - (b.age - b.limit))[0];
      sources = { good: q ? Date.now() - q.age * 1000 : null, limit: q ? q.limit * 1000 : 120e3, names: L.map(p => p.name), err: L.map(p => p.last_error && p.last_error.replace(/^\S+Z /, p.name + ': ')).filter(Boolean).join('; ') };
    } catch (e) { }
  }
  // what the pill says instead of 'Live' while no source answers; null = one does. A page that has just been opened waits for its first answer
  const sourceState = () => {
    if (!sources) return null; const age = Date.now() - (sources.good ?? -Infinity); if (age <= sources.limit) return null; const n = sources.names.join(' and ');
    if (Date.now() - opened < 120e3) return { state: 'wait', text: 'Waiting for data…', title: `The local program is running and asks ${n}` };
    return { state: 'err', text: 'No data source', title: `The local program is running, but ${sources.good ? `the last answer of ${n} is ${Math.round(age / 60000)} min old` : `${n} ${sources.names.length > 1 ? 'have' : 'has'} not answered`}${sources.err ? ' (' + sources.err + ')' : ''}` };
  };
  let feedState = { state: 'wait', text: 'Connecting…' }; let lastSrc = null; let streamFeed = null;
  const feat = (cfg.relayInfo && cfg.relayInfo.features) || {};
  const lookahead = (feat.replay && feat.replay.lookahead_s) || (cfg.replayInfo && cfg.replayInfo.lookahead_s) || (snap && snap.pack.lookahead_s) || 60;
  if (snap) {
    // one recorded instant S: run the engine over the PRE_S seconds before it on the pack's own payloads (the live code
    // path: parsePayload -> ingest -> update -> physics), then freeze the traffic clock at S + lookahead_s
    ui.progress(0.7, 'Replaying the minutes before the snapshot…'); await nextFrame();
    traffic.setLookahead(lookahead);
    const pack = snap.pack, t1 = snap.at + lookahead, t0 = Math.max(pack.from, snap.at - (snap.preS || 600));
    const st = {}, frames = [];
    for (const e of pack.events) {   // field deltas (hwd-pack/1 = sfo3d replay pack v2): expand every event in order
      if (e.T > t1) break;
      const ac = e.p.d.map(r => { const a = st[r[0]] || (st[r[0]] = { hex: r[0] }); for (const k in r[1]) a[k] = r[1][k]; if (r[2]) for (const k of r[2]) delete a[k]; return a; });
      if (e.T >= t0) frames.push({ T: e.T, json: { now: e.p.now, dataNow: e.p.dataNow, _source: e.p._source, msg: e.p.msg, ac: ac.map(a => ({ ...a })) } });
    }
    const dt = 0.2; let i = 0, n = 0; const t0w = performance.now();
    for (let t = t0; t <= t1 + 1e-6; t += dt) {
      while (i < frames.length && frames[i].T <= t) { const f = frames[i++]; const rr = f.T * 1000; traffic.ingest(parsePayload(f.json, rr), rr); }
      traffic.update(t * 1000, dt); physics.resolve(traffic, dt);
      if (++n % 250 === 0) { ui.progress(0.7 + 0.2 * (t - t0) / (t1 - t0)); await nextFrame(); }
    }
    frozenNow = t1 * 1000;
    console.log(`snapshot: ${frames.length} payloads, ${n} engine steps over ${Math.round(t1 - t0)} s in ${Math.round(performance.now() - t0w)} ms; scene ${new Date(snap.at * 1000).toISOString()}`);
    feedState = { state: 'snap', text: 'Recorded instant' };
  } else if (cfg.relayInfo) {
    const replay = mode === 'replay';
    if (replay) traffic.setLookahead(lookahead);
    else {
      // live: the relay polls adsb.lol every >= 6.5 s (up to ~60 s as the day's budget runs down) unless adsb.fi (2 s) is on:
      // start the display delay at 1.5 polls + 2 s and let the engine adapt it (fork map 2.7: DELAY_MAX covers the period)
      const per = cfg.relayInfo.poll && cfg.relayInfo.poll.adsbfi ? 2 : (cfg.relayInfo.poll && cfg.relayInfo.poll.adsblol_s) || 8;
      traffic.delay = traffic.delayTarget = clamp(per * 1500 + 2000, DELAY_MS, DELAY_MAX); traffic.adaptDelay = true;
    }
    const hist = replay ? lookahead + 5 : Math.min(120, Math.round(traffic.delay / 1000) + 5);
    // Opening-burst / catch-up payloads (relay & shim ?history: the last lookahead_s + 5 s at once). Integration workaround
    // (docs/phase2_app.md I2): traffic.js ingest() drops a NEW track's fix when recvNow - fix > MOVING_LOST_MS (45 s). The
    // 60-s history has a ~46-s polling hole (the recorder saw ~14 s of each minute), so its older cluster of fixes is
    // 50-63 s old and was all dropped, leaving only the freshest batch, and the display (60 s behind) waited ~58 s. A
    // payload older than ~3 s is therefore ingested AT ITS OWN SEND TIME (p.now, wall clock), as it would have been live,
    // so those historical fixes are kept; dataNow (the scene clock) is only advanced from head (live) payloads.
    const onData = (p, src) => {
      const wall = Date.now(); const hist = p.now != null && p.now < wall - 3000;
      lastSrc = p.source || (src && src.name);
      if (p.dataNow != null && !hist) envCore.setDataNow(p.dataNow, wall);
      traffic.ingest(p, hist ? p.now : wall);
    };
    let fails = 0;
    const onStatus = (s) => { if (s.ok) { fails = 0; feedState = { state: replay ? 'replay' : 'live', text: replay ? 'Replay' : 'Live', src: s.source && s.source.name }; } else { fails++; feedState = { state: fails > 3 ? 'err' : 'wait', text: fails > 3 ? 'Feed unavailable' : 'Reconnecting…', err: s.error }; } };
    // (review round 3, iteration 2, F7) a relay 'forget_horizon' (this page was away longer than the relay keeps forget events,
    // or the relay restarted - its seq starts at the process start time) withholds the identity of every track the relay does
    // not publish now: the bodies stay, type only (traffic.forgetHorizon). Without onHorizon the feed fell back to onForget for
    // every absent key - each silent or parked aircraft was marked LADD / PIA and faded out at once on every relay restart.
    const feed = new StreamFeed({ onData, onStatus, onForget: (keys) => traffic.forget(keys), onHorizon: (h) => { const n = traffic.forgetHorizon(h); if (window.HWD) window.HWD.lastHorizon = { absent: (h.absent || []).length, withheld: n }; }, history: hist }); feed.start(); streamFeed = feed;
    const wx = async () => { const L = await fetchMetar('KHWD'); if (L) { envCore.setReports(L); applyEnv(Date.now(), false); } };
    if (!replay) setInterval(async () => { try { const r = await fetch('api/ping', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); relayPoll = j && j.poll; } } catch (e) { } }, 60000);
    if (!replay) { askSources(); setInterval(askSources, 15000); }
    wx(); setInterval(wx, 60000);
    window.addEventListener('pagehide', () => feed.stop()); window.addEventListener('pageshow', (e) => { if (e.persisted) feed.start(); });   // (back from the browser's page cache)
  } else feedState = { state: 'err', text: 'No data', err: cfg.note || 'no relay' };
  // ---------------------------------------------------------------- loop
  const v0 = Q_.get('view') || (cfg.resume && cfg.resume.view); view(VIEWS[v0] ? v0 : 'overview', true); rig.update(0);
  // the airport is shown at once: at most cfg.imageWaitS for its photograph (drawn grass until it is there)
  ui.progress(0.92, 'Loading the ground photograph…'); let imagery = 'wait'; world.ready.then(() => { const w = world.stats; imagery = (w.naip && w.naip.error) || (w.region && w.region.error) ? 'failed' : 'ready'; notes(); });
  await Promise.race([world.ready, new Promise(r => setTimeout(r, (cfg.imageWaitS ?? 20) * 1000))]);
  let last = performance.now(), simT = 0, tList = 1, tCard = 0, tEnv = 0, tInset = 1, ftEMA = 16, tScale = 0, nFrames = 0;
  const post = { exposure: 0.45, ev: 0, shutter: 0, bloom: 0.012, vignette: 0.18, grain: 0.0, sat: 1.05 };
  function onResize() {
    sizeDue = false; if (gone() || !canvas.clientWidth || !canvas.clientHeight) return;
    S = size(); if (canvas.width !== S.cw || canvas.height !== S.ch) { canvas.width = S.cw; canvas.height = S.ch; }
    if ((R.W !== S.rw || R.H !== S.rh) && R.overlayTex) gl.deleteTexture(R.overlayTex.tex);   // (R.resize makes a new one and leaves the old to the garbage collector)
    R.resize(S.rw, S.rh); const was = rig.W < rig.H; rig.resize(canvas.clientWidth, canvas.clientHeight); if (heldView === 'tower' && upright() !== was) view('tower', true);   // (its lens is made for one way of holding the phone)
  }
  // the canvas is followed, not the window (an address bar that slides away, a rotated phone, a host page that resizes its frame). The render targets are a few
  // hundred MB: they are made again once, when the size has been still for a moment; until then the picture is stretched over the new size. A canvas that gets a new
  // size is empty, so timers and the render scale only note that it is due: tick() gives it the size and draws it inside ONE animation frame, size first. (A size
  // given after the frame's drawing left it black until the next one: the turned phone in WebKit.)
  let sizeT = null, sizeDue = false; const sizeSoon = () => { clearTimeout(sizeT); sizeT = setTimeout(() => { sizeDue = true; }, 180); };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(sizeSoon).observe(canvas); window.addEventListener('resize', sizeSoon); onResize();
  // one line of the UI: what is still on its way, and what did not come (the page goes on without it). Which detailed models are wanted, ready or failed is
  // read from the drawables; the published page's file loader (window.HWD_ASSETS, tools/page/boot.js) adds how much of them has arrived
  function notes() {
    const A = window.HWD_ASSETS ? window.HWD_ASSETS.state() : null, bad = [], mb = (b) => (b / 1e6).toFixed(1), typesOf = (f) => new Set([...views.map.values()].filter(f).map(v => v.T && v.T.type)).size;
    const wait = typesOf(v => v.loaded === false && !v.error), miss = typesOf(v => v.error), N = (n) => n === 1 ? '1 detailed aircraft' : n + ' detailed aircraft';
    if (cfg.page && cfg.note) bad.push(cfg.note);
    if (imagery === 'failed') bad.push('the ground photograph did not load, drawn grass is shown');
    if (miss) bad.push(`${N(miss)} did not load, ${miss === 1 ? 'a plain stand-in is' : 'plain stand-ins are'} shown`);
    if (imagery === 'wait') ui.setNote('Loading the ground photograph');
    else if (wait) ui.setNote(A && A.bytes ? `Loading ${N(wait)}: ${mb(A.got)} of ${mb(A.bytes)} MB` : A ? `Preparing ${N(wait)}` : `Loading ${N(wait)}`);
    else ui.setNote(bad.length ? bad.join(' · ').replace(/^./, c => c.toUpperCase()) : null, 'warn');
  }
  if (window.HWD_ASSETS) window.HWD_ASSETS.onchange = notes; notes();
  let lastC = null, qaPaused = false, camOverride = null;
  // the engine part of a frame (Phase 3b, docs/phase3_video.md section 8 item 2): the video director's sub-steps and its
  // pre-roll call this, so a system added to the engine step is never missed
  function stepEngine(now, dt) { traffic.update(now, dt); physics.resolve(traffic, dt); }
  // one frame. wall: the frame's animation dt (s): simT (propellers, strobes, beacon), the drawables' lags (flaps, gear,
  // controls), the camera rig and the 30-s environment timer. opts (Phase 3b, the video pipeline's hooks):
  //   engineDt  the engine's own step (s) when it differs from the animation dt (a time-lapse frame: the director runs the
  //             engine in sub-steps and only the last one inside the frame); default = the animation dt
  //   render    false: a no-draw frame - everything advances as in a drawn frame (engine, drawables and their motion-vector
  //             bookkeeping, camera, labels) but the renderer only computes the camera and keeps it as the previous camera
  //             (R.prev, the motion-blur reference), exactly as R.render ends; nothing is drawn or presented
  //   cut       true: a camera cut - no motion-blur reference from the previous frame (R.prev cleared first)
  function frame(wall, opts = {}) {
    const tp = performance.now(); let dt = Math.min(wall, 0.1); simT += dt;
    const now = engineNow();
    stepEngine(now, opts.engineDt != null ? opts.engineDt : dt);
    views.sync(traffic, now, { nightF, selectedKey: selected, dt });
    if ((tEnv += wall) > 30) { tEnv = 0; applyEnv(Date.now(), false); }
    // the camera: an override (HWD.setCamera, the video director's planned camera) instead of the rig, else the rig
    let cam = camOverride ? camOverride({ dt, now, simT }) : null;
    if (!cam) { rig.update(dt); cam = rig.camera(); }
    setLightViewer(cam.pos, 2 * Math.tan((cam.fov || 0.8) / 2) / Math.max(1, R.H)); setLightFrame(simT);
    R.curCam = R.computeCamera(cam);   // this frame's camera for the direction-dependent light colours (js/live/world.js staticSprites): with the last frame's, the approach-slope lights flashed for one frame at a camera cut
    parked.frame(dt, { traffic, now, cam: cam.pos });
    world.frame(simT, { traffic, parking, parked, cam: cam.pos, light: world.lightEnv });
    const fr = scene.frame(simT, cam.pos);
    post.exposure = exposure * Math.pow(2, post.ev);
    if (opts.cut) { R.prev = null; for (const it of fr.items) it.prevModel = null; }   // the first frame of a shot has no motion blur: neither the camera's nor the aircraft's
    let C;
    if (opts.render === false) { C = R.computeCamera(cam); R.curCam = C; R.prev = C; scene.commit(); }
    else { C = R.render(fr, cam, simT, post); scene.commit(); R.present(canvas.width, canvas.height); }
    lastC = C;
    // the list tick refreshes the one altitude per track BEFORE the labels, so labels, list and card share it (m7)
    const listTick = (tList += wall) > 1; if (listTick) { tList = 0; ui.altTick(); }
    labels(C);
    if ((tInset += wall) > 0.2) { tInset = 0; const c = ui.covered(); rig.setInset(c.top, c.bottom); }
    if (listTick) { ui.parkedN = parked.count; ui.renderList(false, [...traffic.tracks.values()]); status(); }
    if (selected && (tCard += wall) > 0.5) { tCard = 0; const tr = traffic.tracks.get(selected); if (tr && !tr.removed) ui.renderCard(tr, cardExtra(tr)); else select(null); }
    return performance.now() - tp;
  }
  function tick() {
    if (!running) return;
    if (gone()) { last = performance.now(); requestAnimationFrame(tick); return; }   // (the browser says so a moment before its event)
    if (sizeDue) onResize();   // and the frame below draws it at once
    if (qaPaused) { requestAnimationFrame(tick); return; }   // QA stills: the harness drives frames via HWD.qa.shot/frameNow
    const tp = performance.now(); const wall = (tp - last) / 1000; last = tp;
    let ft = 16;
    try { ft = frame(wall); } catch (e) { console.error(e); }
    // (docs/phase2_run.md 16.9, K8) the traffic engine builds the next take-off plans ahead, up to 6 ms per frame; not in the video pipeline (a virtual clock)
    if (mode !== 'snapshot' && !window.__vclock) { try { traffic.prebuild(6); } catch (e) { console.error(e); } }
    ftEMA += (ft - ftEMA) * 0.05; nFrames++;
    if (!FIXED_RES && (tScale += wall) > 2.5) { tScale = 0; const ns = ftEMA > 36 ? scale * 0.88 : ftEMA < 20 ? Math.min(Q.scaleMax, scale * 1.08) : scale; if (Math.abs(ns - scale) > 0.02) { scale = clamp(ns, 0.4, Q.scaleMax); sizeDue = true; } }   // (after the drawing: not now, with the next frame)
    requestAnimationFrame(tick);
  }
  function status() {
    const s = (feedState.state === 'live' && sourceState()) || feedState, lag = traffic.delay / 1000; ui.noSource = s.text === 'No data source';
    // the relay's current adsb.lol poll period (fix round 1: the budget thins the polls out over a day of watching - the pill
    // says so once it is slower than 20 s, from /api/ping, refreshed every minute)
    const pp = relayPoll && relayPoll.adsblol_s, slow = pp != null && pp > 20 ? ` · polls ${pp >= 120 ? Math.round(pp / 60) + ' min' : Math.round(pp) + ' s'}` : '';
    const txt = s.state === 'live' ? `Live · ${lag.toFixed(0)} s${slow}` : s.state === 'replay' ? (cfg.page ? 'Recorded hour' : `Replay · ${lag.toFixed(0)} s behind`) : s.state === 'snap' ? 'Recorded instant' : s.text;
    const provs = s.src ? String(s.src).split('+').join(' + ') : '';
    ui.setStatus({ state: s.state, text: txt, sub: s.state === 'snap' ? '' : provs,
      title: s.title ? s.title : s.err ? 'Last error: ' + s.err : s.state === 'live' ? `scene ${lag.toFixed(0)} s behind real time so motion is interpolated between real reports · positions from ${provs || 'the relay'}`
        : s.state === 'replay' ? `recorded adsb.lol data replayed at real speed, shown ${lag.toFixed(0)} s behind the recording head so every gap lies between two real reports` : s.state === 'snap' ? 'one recorded instant, frozen' : (cfg.note || '') });
    const M = metar; const wx = M ? `${M.windDir != null ? String(M.windDir).padStart(3, '0') + '°' : 'VRB'} ${M.windKt ?? 0} kt · ${M.visPrefix === 'P' ? 'P' : ''}${M.visSM ?? '—'} SM${M.clouds.length ? ' · ' + M.clouds.map(c => c.cover + String(c.ft / 100).padStart(3, '0')).join(' ') : ''}` : '';
    const tS = sceneTime();
    ui.towerOpen = towerAtScene();
    ui.setClock(tS, wx + envCore.clockNote());
    const tracks = [...traffic.tracks.values()];
    ui.setPhaseLine(phaseCounts(tracks));
    const tD = traffic.displayTime(engineNow());
    ui.setStats(statsLine(hwdStats(traffic.events, tD, 3600e3, towerOf)));
    statsSheet(); ui.setAtc(tS, mode); notes();
  }
  const nameOf = (key) => { const tr = key != null && traffic.tracks.get(key); return tr && tr.ident ? tr.ident.label : null; };
  function statsSheet() {
    if (!ui.statsOpen()) return; const tD = traffic.displayTime(engineNow());
    ui.setStatsSheet(statsHtml(hwdStats(traffic.events, tD, 3600e3, towerOf), { nameOf, towerOf, idOf: (k) => (k != null && traffic.tracks.has(k) ? idOf(k) : null), clock: hhmm, delayS: snap ? null : traffic.delay / 1000, pc: phaseCounts(traffic.tracks.values()), mode }));
  }
  // labels + picking points (projected with the near-range view-projection, camera-relative: renderer computeCamera)
  function labels(C) {
    const W = canvas.clientWidth, H = canvas.clientHeight; const vp = C.vpNear, cp = C.pos;
    const items = []; screenPts = new Map();
    const proj = (x, y, z) => { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; if (w < 0.5) return null; return [((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w * 0.5 + 0.5) * W, (0.5 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w * 0.5) * H]; };
    for (const tr of traffic.tracks.values()) {
      const D = tr.disp; if (!D.valid || !tr.inView || tr.hidden || !(D.alpha > 0.5) || !tr.ident) continue;
      const cat = category(tr); if (cat === 'vehicle') continue;
      const sel = tr.key === selected;
      if (cat === 'overflight' && !showOthers && !sel) continue;
      const T = views.dimsOf(tr) || {}; const top = (T.H || 3) + 1.2;
      const x = D.x - cp[0], z = D.z - cp[2];
      const pt = proj(x, D.y + top - cp[1], z); if (!pt) continue;
      const dist = Math.hypot(x, D.y - cp[1], z);
      const r = (Math.max(T.L || 8, T.span || 8, T.rotor || 0) * 0.55) / dist * H / (2 * Math.tan(C.fov / 2));
      const pc = proj(x, D.y + (T.Hc || 1.5) - cp[1], z); if (pc) screenPts.set(tr.key, { x: pc[0], y: pc[1], r });
      const I = tr.ident;
      let sub = null;
      if (sel || dist < 1800 || (!D.ground && dist < 6000)) {
        // altitude MSL at the display time, the same value and rounding as the list (m7: it printed the raw pressure altitude)
        const alt = altShort(ui.altFor(tr));
        sub = [I.icaoType && I.icaoType !== I.label ? I.icaoType : null, alt || phaseLabel(tr).split(' · ')[0].replace(/ \(provisional\)$/, '')].filter(Boolean).join(' · ');
      }
      items.push({ id: idOf(tr.key), x: pt[0], y: pt[1], depth: dist, cat, text: I.label, sub, sel: sel ? 1 : 0, stale: tr.stale });
    }
    ui.updateLabels(items, W, H);
  }
  ui.progress(1, 'Ready'); ui.ready(); status();
  if (cfg.note) console.log('note:', cfg.note);
  requestAnimationFrame(tick);
  // ---------------------------------------------------------------- QA hooks (the harness, livetest.mjs)
  // look(target [x, y, z], yawDeg = view heading, pitchDeg = down angle, dist, fovDeg): an orbit camera (P2 view convention)
  const look = (target, yawDeg, pitchDeg, dist, fovDeg = 50) => { rig.stopFollow(); rig.leaveTower(); rig.set({ target, yaw: (yawDeg + 180) * DEG, pitch: pitchDeg * DEG, dist, fov: fovDeg * DEG }); markView(null); followMode = null; return true; };
  const trackById = (id) => { const k = keyById.get(+id); return k != null ? traffic.tracks.get(k) : null; };
  const qa = {
    hideUI: (on = true) => document.body.classList.toggle('qa', on),
    pause: (on = true) => { qaPaused = on; if (!on) last = performance.now(); return qaPaused; },
    look,
    view: (name) => { const ok = view(name, true); rig.update(0); return ok; },
    views: () => VIEW_NAMES.map(v => v[0]),
    spot(id, dist = 60) { const s = parking.byId.get(id); if (!s) return false; return look([s.x, gy(s.x, s.z) + 1, s.z], (s.hdg ?? 30) + 150, 28, dist, 45); },
    hold(id, dist = 70) { const L = (cfg.taxigraph && cfg.taxigraph.holds) || []; const h = typeof id === 'number' ? L[id] : L.find(q => q.id === id); if (!h) return false; return look([h.x, gy(h.x, h.z) + 1, h.z], Math.atan2(h.dir[0], -h.dir[1]) / DEG, 20, dist, 45); },
    thr(end, dist = 260) { const t = thrWorld(end), A = rwyAxis(end); return look([t[0] + A.dir[0] * 120, gy(t[0], t[2]), t[2] + A.dir[1] * 120], A.hdg, 10, dist, 50); },
    aircraft(id, dist = 45, pitch = 14) { const tr = trackById(id); if (!tr || !tr.disp.valid) return false; const D = tr.disp; return look([D.x, D.y + 1.5, D.z], D.hdg - 140, pitch, dist, 45); },
    select: (id, fly = false) => { const tr = trackById(id); if (!tr) return false; select(tr.key, fly); return true; },
    // D1-safe track list: opaque ids and what the UI shows, never a key
    tracks: () => [...traffic.tracks.values()].filter(t => !t.removed).map(t => ({ id: idOf(t.key), label: t.ident ? t.ident.label : null, masked: !!(t.ident && t.ident.masked), type: t.ident ? t.ident.icaoType : null, cls: t.dims && t.dims.cls,
      phase: t.phase, phaseSrc: t.phaseInfo && t.phaseInfo.src, scope: t.scope, cat: category(t), inView: t.inView, valid: t.disp.valid, drawn: !!views.get(t.key), ground: t.disp.ground, stale: t.stale, hidden: t.hidden,
      park: t.park ? { spot: t.park.spotId, zone: t.park.zone, kind: t.park.kind, src: t.park.src, inside: !!t.park.inside } : null, x: +t.disp.x.toFixed(1), z: +t.disp.z.toFixed(1) })),
    counts: () => { const pc = phaseCounts(traffic.tracks.values()); const tr = [...traffic.tracks.values()];
      return { phases: pc.counts, total: pc.total, scope: tr.reduce((m, t) => (m[t.scope] = (m[t.scope] || 0) + 1, m), {}), drawn: views.map.size, tracks: tr.length,
        spotsOccupied: parking.occ ? parking.occ.size : null, events: traffic.events.length, physics: physics.stats, counters: traffic.counters, delayS: traffic.delay / 1000,
        frames: nFrames, frameMs: +ftEMA.toFixed(1), scale: +scale.toFixed(2), render: [R.W, R.H] }; },
    screen: (id) => { const k = keyById.get(+id); return k != null ? screenPts.get(k) || null : null; },
    tap: (x, y) => tap(x, y), selected: () => selected == null ? null : idOf(selected),
    // the parked aircraft of the photograph, by their place; screen: where one is drawn (CSS px)
    parked: () => parked.bodies().map(p => ({ place: p.id, zone: p.spot.zone, type: p.type, x: p.x, z: p.z, drawn: p.g.state })), parkedScreen: (id) => { const p = parked.bodies().find(q => q.id === id); return p && lastC ? parked.screen(p, lastC, canvas.clientWidth, canvas.clientHeight) : null; }, parkedSelected: () => (parkedSel ? parkedSel.id : null), selectParked: (id) => { const p = parked.bodies().find(q => q.id === id); if (p) selectParked(p); return !!p; },
    sceneTime, frozen: () => frozenNow,
    // altitude as the UI shows it (m7): {msl, mslR, above, method, interp, clamped, short, card, method text} | null (ground)
    alt: (id) => { const tr = trackById(id); if (!tr) return undefined; const A = altCtx(), r = ui.altFor(tr); return r ? { ...r, short: altShort(r), card: altCard(r), how: altMethod(r, A).text } : null; },
    altFresh: (id) => { const tr = trackById(id); return tr ? altitudeOf(tr, altCtx()) : undefined; },
    altRef: () => { const A = altCtx(); return { qnh: A.qnh, why: A.qnhWhy, fieldFt: A.fieldFt, tD: A.tD, legend: altMethod(null, A).text }; },
    // a fast screenshot from the renderer's final framebuffer (P2 dev/world.js): avoids page.screenshot recompositing the
    // heavy SwiftShader scene. Returns a PNG data URL of the 3-D view only (no DOM HUD).
    // one frame driven by the caller (the app's own loop should be paused: qa.pause): {wall (s, default 1/60), engineDt,
    // render (false = no-draw frame), cut} - see frame() above (Phase 3b, docs/phase3_video.md section 8 items 3-4)
    frame: ({ wall = 1 / 60, engineDt = null, render = true, cut = false } = {}) => { last = performance.now(); return frame(wall, { engineDt, render, cut }); },
    shot: (n = 2) => { for (let i = 0; i < n; i++) frame(1 / 60); const px = R.readPixels(); const c = document.createElement('canvas'); c.width = R.W; c.height = R.H; const cx = c.getContext('2d'); const id = cx.createImageData(R.W, R.H); for (let y = 0; y < R.H; y++) id.data.set(px.subarray((R.H - 1 - y) * R.W * 4, (R.H - y) * R.W * 4), y * R.W * 4); cx.putImageData(id, 0, 0); return c.toDataURL('image/png'); },
  };
  // Phase 3b hooks for the video pipeline (docs/phase3_video.md section 8): stepEngine(now, dt) = the engine part of a frame;
  // setPost({shutter, bloom, vignette, grain, sat, ev}) = post settings of the following frames (the exposure stays the
  // environment's; ev = a compensation in stops on top of it, 0 in the app) -> the current settings; setCamera(fn | null): fn({dt, now, simT}) -> a renderer camera used by frame()
  // instead of the rig (the rig is not updated while it is set; null or a null result = the rig again)
  const POST_KEYS = ['shutter', 'bloom', 'vignette', 'grain', 'sat', 'ev'];
  const setPost = (o = {}) => { for (const k of POST_KEYS) if (o[k] != null && Number.isFinite(+o[k])) post[k] = +o[k]; return { ...post }; };
  const setCamera = (fn) => { camOverride = typeof fn === 'function' ? fn : null; return !!camOverride; };
  window.HWD = { R, scene, world, site, traffic, physics, parking, views, parked, rig, ui, env: envCore, qa, VIEWS, select: (key, fly) => select(key, fly), view, applyEnv: () => applyEnv(Date.now(), true),
    stepEngine, setPost, setCamera,
    stats: () => hwdStats(traffic.events, traffic.displayTime(engineNow())), frameNow: () => { last = performance.now() - 16; return frame(1 / 60); }, lastCamera: () => lastC,
    feed: () => streamFeed };   // (the relay feed, live mode only - jobs/horizon.mjs reconnects it with a foreign seq)
  return window.HWD;
}
