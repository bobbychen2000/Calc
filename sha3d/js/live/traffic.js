// SHA Live 3D Phase 3 (package P3-D): the simulated traffic on the screen (docs/phase3/design.md s.1.3-1.5, s.6; report:
// docs/phase3/app.md). Extension 'traffic' (order 60: after the gates, before the UI shell). Everything it draws is
// inferred (src 'inf') except live ADS-B records of the relay (src 'obs'), which are drawn only while the clock is live.
//
// prepareTraffic(cfg) runs before the scene is built (js/live/entry.js): the day is read or decided meanwhile.
// Per frame (app.hooks.frame, before the scene is assembled):
//   t = clock.now()                                       js/live/sim_clock.js
//   host.ready(t)? no -> hold the clock, show "Preparing the day..."   js/live/sim_host.js (the only module that runs js/sim)
//   gate engine: gs.apply(host.events(tPrev, t), t)                                          js/live/gate_sync.js (package E)
//   aircraft: host.stateAt(t).aircraft -> one TrafficAircraft per airframe, placed by its nose-gear contact and heading
//   environment: app.applyEnv every 10 s of sim time (it refreshes the sky itself only when the sun has moved enough)
// On a jump (backward, or > 120 s forward) the gate engine prepares the stands of the new instant a few ms per frame
// (gs.resetStart); the clock is held and the picture stays as it was until all is ready, then stands and aircraft change in one
// frame, the environment in the next. An instant asked for meanwhile gets its own jump after that.
// Camera: app.hooks.camera (after rig.update) keeps a followed aircraft exactly centred. UI: tracks for the list / labels /
// card (js/live/labels.js), the time bar (js/live/time_bar.js), the facts the shell asks for (app.traffic).
//
// Pose (movement.md s.8): pose.x / z = nose-gear contact, pose.hdg = body axis, pose.y = main-wheel height, pitch about the main
// gear. LiveAircraft wants the main gear: pos = nose gear - axis x (T.xMain - noseGearX(T, model)), the same formula as the
// gate engine's occupant (gates.js park(), gate_sync.standPose), so nothing jumps when a taxi-in ends or a push begins.
import { registerExtension } from './ext.js';
import { LiveAircraft, seatType, stretchFor, typeForIcao } from './aircraft.js';
import { getModel, MODEL_SOURCES, NET, TEX, retryLater } from './models.js';
import { liveryForAirline, liveryCard } from './lookup.js';
import { liveryTextureFor } from '../aircraft/liveries.js';
import { rotAxisAbout } from '../aircraft/fleet.js';
import { TYPES } from '../aircraft/types.js';
import { RIG, motionOf } from '../aircraft/rig.js';
import { ride } from '../aircraft/ride.js';
import { aircraftLightStates } from '../env/aircraft_lights.js';
import { hdgVec, GROUND_Y, llToWorld } from '../geo.js';
import { m4 } from '../math.js';
import { Geo } from '../geom.js';
import { Mesh } from '../gl.js';
import { noseGearX, sliceMs } from './gate_system.js';
import { createGateSync } from './gate_sync.js';
import { SimClock, JUMP_FORWARD_MS } from './sim_clock.js';
import { createSimHost, checkOverlay, repCandidates } from './sim_host.js';
import { createTimeBar, dayShort, dayLong } from './time_bar.js';
import { trafficAbout } from './about.js';
import { fetchMetarList } from './relay.js';
import { makeTrack, updateTrack, observedTrack, labelItems, PARKED } from './labels.js';
import { isPhone } from './ui.js';

const DEG = Math.PI / 180, KT = 0.514444, FT = 0.3048, MIN = 60000;
const store = { get(k, d) { try { const v = localStorage.getItem('shalive.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('shalive.' + k, JSON.stringify(v)); } catch (e) { } } };
// realCap: imported (detailed) models at once per quality tier (design s.6.4), and only where the aircraft is at least realPx
// pixels long (a detailed model costs 10-20 draws in up to four passes); the others are the one-mesh body, with its gear within
// gearM. liveAheadMs: how far beyond the clock the live mode decides (a report counts 12 min after its receipt, so one minute
// ahead can never be changed by a report that is still to come). envMs: sim time between two updates of sun and weather, but
// at most one per envWallMs of wall time. spawnMs: new aircraft per frame; eventsMs: gate events looked up at a time.
// gateMs, gseMs: the gate engine's share of a frame while it prepares a jump, and for placing ground equipment. bridgeNearM,
// bridgeFarMs: how often moving bridges are drawn anew (gateItems below). signM, gearShadowM: sizes of a stand sign and of the shadow
// of a bridge or vehicle; what would be smaller than a pixel is left out (trim). tailDeg: clearance kept between the rear fuselage
// and the runway at the rotation (tailCap below)
export const VIEW = { realCap: { low: 12, medium: 24, high: 40, ultra: 80, lite: 8 }, realPx: 34, gearM: 1500, tailDeg: 1, liveAheadMs: MIN, envMs: 10000, envWallMs: 250, spawnMs: 8, eventsMs: 500, gateMs: 6, gseMs: 4, bridgeNearM: 600, bridgeFarMs: 200, signM: 4, gearShadowM: 5, labelMs: 100, uiMs: 500, lodMs: 250, obsMaxAgeS: 300, src: 'inf', basis: 'design s.1.4, s.6.4' };

// ---------------------------------------------------------------- one aircraft
// What the camera of the coming frame sees (setView, once per frame): an aircraft whose body and shadow are both outside is not
// drawn at all, and one whose shadow lies in the near shadow maps is drawn into those only. Neither changes the picture.
const CAM = { planes: null, pos: [0, 0, 0], sx: 0, sz: 0, splits: null, pxm: 800 };
function setView(R, cam) {
  const C = R.computeCamera(cam); CAM.planes = R.frustumPlanes(C.vpNear).slice(0, 5); CAM.pos = C.pos; CAM.splits = cam.shadowSplits || null; CAM.pxm = R.H / (2 * Math.tan((cam.fov || 0.87) / 2));   // (left, right, bottom, top, near: no far limit)
  const d = R.light ? R.light.sunDir : [0, 1, 0], k = d[1] > 0.02 ? 1 / d[1] : 0; CAM.sx = -d[0] * k; CAM.sz = -d[2] * k;   // (shadow displacement per metre of height; no sun: none)
}
/** meshes of a type joined into one: the body with its gear down, the gear alone (one draw instead of four to six) */
const joined = new Map();
function joinedMesh(M, what) {
  const key = M.A.type + ':' + what; let m = joined.get(key); if (m) return m; const D = [...(what === 'all' ? [M.A.body] : []), ...M.A.gear.map(g => g.data)]; const o = { pos: [], nrm: [], uv: [], col: [], extra: [], idx: [] }; let base = 0;
  const n = { pos: 3, nrm: 3, uv: 2, col: 4, extra: 4 }; const N = D.map(d => d.pos.length / 3), total = N.reduce((a, b) => a + b, 0);
  for (const k in n) { const F = o[k] = new Float32Array(total * n[k]); let at = 0; D.forEach((d, i) => { if (d[k]) F.set(d[k], at); else if (k === 'col') F.fill(1, at, at + N[i] * 4); at += N[i] * n[k]; }); }
  o.idx = new Uint32Array(D.reduce((a, d) => a + d.idx.length, 0)); let at = 0; D.forEach((d, i) => { for (let j = 0; j < d.idx.length; j++) o.idx[at + j] = d.idx[j] + base; at += d.idx.length; base += N[i]; });
  m = new Mesh(o); joined.set(key, m); return m;
}
const SHADOW = { blend: 'shadow', farOnly: true, shadowOnly: true, noCull: true };   // (an item of the shadow maps only: js/renderer.js skips it in every other pass)
const NONE = [];
// Uniforms stay in a program between two draws, and setting the 40 of an airframe costs more than the draw call. So the one-mesh
// bodies are drawn sorted by type and airline (spawnSome), and each sets only what differs from the one before it (LAST: what the
// main 'aircraft' program holds; forgotten at every frame, js/renderer.js calls the functions in drawing order; never in a shadow
// pass). Textures are not the program's own, so they are bound for every draw. LAST.alone: only TrafficAircraft are in the scene.
const LAST = { type: null, liv: null, alone: true }, FLOOD = { on: null, tex: null };
const PAINT = ['uLivTop', 'uLivBelly', 'uLivTail', 'uLivTail2', 'uLivEngine', 'uLivStripe', 'uBellyLine', 'uTailStyle', 'uSeed', 'uDirt'];
/**
 * LiveAircraft whose imported model is loaded only when it may be drawn (cap per tier). Its items are kept while nothing about them
 * changes, and there are few of them: the far body and its gear are one mesh, and everything casts its shadow in one draw.
 */
class TrafficAircraft extends LiveAircraft {
  constructor(typeKey, modelKey, livery, opts) {
    if (modelKey) seatType(typeKey, modelKey);          // (before the procedural meshes are built: they share the fitted type)
    super(typeKey, null, livery, opts); this.modelKey = modelKey; this.wantReal = false; this.loading = false; this.tierLod = opts.lodDist; this.nextPrev = {};
  }
  allowReal(on) {
    this.wantReal = on; this.lodDist = on ? this.tierLod : (this.modelKey ? 0 : this.tierLod);
    if (on && this.modelKey && !this.model && !this.loading && (!this.retry || this.retry())) {
      this.loading = true; this.retry = null; this.stretch = stretchFor(this.type, this.modelKey);
      this.ready = getModel(this.modelKey, this.stretch).then(m => { this.model = m; this._items = null; }).catch(e => { this.loading = false; this.retry = retryLater(); console.log('model load failed', this.modelKey, e.message); });
    }
  }
  /** its model could not be had and may be asked for again */
  modelDue() { return this.wantReal && !this.model && !!this.retry && this.retry(); }
  lodState(camPos) { return (this._S = super.lodState(camPos)); }
  /** 0: neither the body nor its shadow is in the picture; else the number of shadow maps it has to be drawn into */
  seen(d) {
    const P = CAM.planes; if (!P) return 3; const T = this.T, c = CAM.pos, k = T.xMain - T.L / 2, r = 0.5 * Math.max(T.L, T.wing.span) + 4, h = Math.max(0, this.pos[1] + T.Hc - GROUND_Y) + 8;
    const x = this.pos[0] + this.fwd[0] * k - c[0], y = this.pos[1] + T.Hc - c[1], z = this.pos[2] + this.fwd[2] * k - c[2]; let sx = CAM.sx * h, sz = CAM.sz * h; const l = Math.hypot(sx, sz); if (l > 3000) { sx *= 3000 / l; sz *= 3000 / l; }
    for (const p of P) { const a = p[0] * x + p[1] * y + p[2] * z + p[3] + r; if (a < 0 && a + p[0] * sx - p[1] * h + p[2] * sz < 0) return 0; }
    const far = d + r + T.L + Math.hypot(sx, h, sz), S = CAM.splits; return S && far < S[0] ? 1 : S && far < S[1] ? 2 : 3;
  }
  items(camPos) {
    const S = this.lodState(camPos); this.nextPrev = {}; this.lift = 0; if (S.draw === 'none') return NONE; const nMaps = this.seen(S.d); if (!nMaps) return NONE;
    let rig = 0; if (S.draw === 'real') rig = this.rigStep(S.d); else this.rigOn = this.rotorOn = false;   // (moving parts: js/live/aircraft.js rigStep)
    const W = this.matrix(), down = this.gear > 0.999, near = S.d <= VIEW.gearM, up = !(this.gear > 0.001), key = `${S.draw}|${down ? 1 : up ? 0 : 2}|${near}|${S.shadow ? nMaps : 0}|${S.tip}|${S.gear}|${this.rigOn ? 1 : 0}${this.rotorOn ? 1 : 0}`;
    if (this._k === key && this._kM === W && this._kL === this.liv && this._kI === this._items && S.draw !== 'proc') {   // (nothing has moved; the cabin, the lamps and the selection are uniforms of the detailed model)
      if (S.draw === 'real') { const O = this.lightsOn, q = this.cabin + 10 * this.selected + (O.landing || O.taxi ? 100 : 0) + (O.logo ? 0.37 : 0) + 1000 * rig; if (q !== this._kU) { this._kU = q; this.realUniforms(this._U); } }
      return this._list;
    }
    let L; const cast = S.shadow;
    if (S.draw === 'body') {
      const r = this.T.L * 0.6, p = this.pos, bbox = [p[0] - r, p[1] - 5, p[2] - r, p[0] + r, p[1] + this.T.L * 0.35, p[2] + r]; const mesh = down && near ? joinedMesh(this.M, 'all') : this.M.body;
      L = [{ mesh, prog: 'aircraft', model: W, prevModel: W, bbox, castShadow: cast, noCull: true }];
      if (!down && !up && near) this.M.gear.forEach((g) => { const gm = m4.mul(W, rotAxisAbout(g.axis, g.angle * (1 - this.gear), g.pivot)); L.push({ mesh: g.mesh, prog: 'aircraft', model: gm, prevModel: gm, bbox, castShadow: cast, noCull: true }); });
    } else {
      L = super.items(camPos).slice(); let a = null; const n = this.M.gear.length; this._kU = null;
      if (S.draw === 'real') {
        if (S.gear && down && n) { L.length -= n; const m = L[0]; L.push({ mesh: joinedMesh(this.M, 'gear'), prog: 'aircraft', model: W, prevModel: W, bbox: m.bbox, castShadow: cast, noCull: true }); }
        for (const it of L) if (it.prog === 'acr') { if (a && this._own !== this._items) { it.uniforms = { ...it.uniforms }; it.ownFlood = true; } a = a || it; it.castShadow = false; }   // (the parts of one airframe follow each other: after the first only their own texture and flags differ)
        this._own = this._items;
        if (cast && a) { const U = this._U; L.push({ ...SHADOW, mesh: this.model.all, prog: 'acr', model: a.model, bbox: a.bbox, castShadow: true, shadowMaxCascade: nMaps, uniforms: { uGearUp: U.uGearUp, uGearT: U.uGearT, uGearDoor: U.uGearDoor, uGearRig: U.uGearRig, uGearB: U.uGearB, uRigOn: U.uRigOn, ...(U.uRigOn ? { uPart: U.uPart, uFlex: U.uFlex } : null) } }); }   // (what the vertex shader reads)
        for (const it of L) if (it.prog === 'rotor' || it.prog === 'fan') it.shadowMaxCascade = Math.min(2, nMaps);
      }
    }
    for (let i = L.length - 1; i >= 0; i--) { const it = L[i]; if (it.prog !== 'aircraft' || it.shadowOnly) continue; it.uniforms = this.paint(); it.ownFlood = true; if (it.castShadow) { it.castShadow = false; L.push({ ...SHADOW, mesh: it.mesh, prog: 'aircraft', model: it.model, bbox: it.bbox, castShadow: true, shadowMaxCascade: nMaps }); } }
    this._k = key; this._kM = W; this._kL = this.liv; this._kI = this._items; this._list = L; return L;
  }
  /** the uniforms of this airframe for the 'aircraft' program: all of them, its paint, or its seed only, by what was drawn before */
  paint() {
    const U = this.procUniforms(); if (this._pf && this._pf.of === U) return this._pf; const all = Object.assign({}, U, FLOOD.on), some = {}, one = { uSeed: U.uSeed, uDirt: U.uDirt, ...FLOOD.tex }, type = this.type, liv = U.uLivTail; for (const k of PAINT) some[k] = U[k]; Object.assign(some, FLOOD.tex);
    const f = () => { const t = LAST.alone && LAST.type === type, l = t && LAST.liv === liv; LAST.type = type; LAST.liv = liv; return l ? one : t ? some : all; }; f.of = U; return (this._pf = f);
  }
  // (most aircraft stand still and dark: their matrix is kept until place() sets a new pose, and without a light there is no
  // sprite to place)
  matrix() { const k = this._mk; if (k && k[0] === this.pos && k[1] === this.fwd && k[2] === this.pitch && k[3] === this.roll && k[4] === this.gear && k[5] === this.lift) return this._m; this._mk = [this.pos, this.fwd, this.pitch, this.roll, this.gear, this.lift]; return (this._m = super.matrix()); }
  lightSprites(t) { const L = this.lightsOn; if (!(L.nav || L.beacon || L.strobe || L.landing || L.taxi)) return NONE; return super.lightSprites(t); }
  updateLiveryTexture() { if (this._lvM === this.model && this._lvL === this._livIn && !this.liveryDue()) return; this._lvM = this.model; this._lvL = this._livIn; super.updateLiveryTexture(); }   // (neither changes afterwards)
  /** true while something it should show is still loading */
  pending() { return this.wantReal && !!this.modelKey && !this.model && !this.retry && (this._S ? this._S.d <= this.tierLod : false); }
}
/**
 * The largest pitch (radians) at which the rear fuselage stays clear of the ground: the simulator raises the nose at one rate for
 * every type, which would push the long wide-bodies' tails through the runway at the rotation. agl = height of the main wheels.
 * From the type's own dimensions: where the tail taper begins (L - Lt behind the nose) the belly is Hc - R above the wheels [inf].
 */
function tailCap(T, agl) { const d = T.L - T.Lt - T.xMain; return d > 1 ? Math.max(0, Math.atan2(T.Hc - T.R + Math.max(0, agl), d) - VIEW.tailDeg * DEG) : Math.PI / 2; }

/** the drawn model of an AcState / movement: {t: type key, mk: model key | null, T} */
function drawnType(a, m) {
  const M = typeForIcao(a.model) || typeForIcao(a.icao) || typeForIcao('A320');
  const t = m && m.typeKey && TYPES[m.typeKey] ? m.typeKey : M.t; const mk = M.m && MODEL_SOURCES[M.m] ? M.m : null;
  return { t, mk };
}

// ---------------------------------------------------------------- liveries
// Every airline with seven or more recorded movements of a type wears a livery painted for this airport (data/liveries,
// docs/phase4/liveries.md; js/live/lookup.js finds it). The table below is only the fallback for an airline of this list whose
// livery is missing: tail, engines, belly in its approximate colours, no titles or logos [inf: from memory, not checked against a source].
const W1 = [0.93, 0.94, 0.95], fam = (tail, tail2, eng = W1, belly = W1, bellyLine = -5) => ({ top: W1, belly, tail, tail2, eng, stripe: [0, 0, 0, 0], bellyLine, tailStyle: 1 });
const FAMILY = {
  CSH: fam([0.76, 0.09, 0.13], W1), CQH: fam([0.16, 0.55, 0.24], [0.45, 0.75, 0.3], [0.16, 0.55, 0.24]), DKH: fam([0.5, 0.06, 0.15], [0.8, 0.62, 0.3]), CXA: fam([0.1, 0.33, 0.66], [0.5, 0.72, 0.88], W1, [0.62, 0.78, 0.9], -0.6),
  CHH: fam([0.78, 0.08, 0.1], [0.94, 0.74, 0.15]), CSZ: fam([0.7, 0.08, 0.13], [0.82, 0.64, 0.32]), CDG: fam([0.12, 0.28, 0.62], [0.9, 0.35, 0.12]), CUA: fam([0.09, 0.14, 0.36], [0.77, 0.07, 0.31]),
  GCR: fam([0.74, 0.1, 0.13], [0.9, 0.7, 0.3]), UEA: fam([0.88, 0.42, 0.1], [0.95, 0.75, 0.3]), CRK: fam([0.74, 0.07, 0.12], [0.45, 0.12, 0.35]), AMU: fam([0.1, 0.24, 0.52], [0.8, 0.1, 0.14]),
};
const famCache = new Map();
function liveryOf(airline, icao) {
  const L = liveryForAirline(airline || null, null, null, icao); if (L.brand || !FAMILY[airline]) return L;
  let v = famCache.get(airline); if (!v) famCache.set(airline, v = Object.assign({}, L, FAMILY[airline], { familySrc: 'inf' })); return v;
}
function liveryNote(ac, a) {   // what the card says about the paint (a business jet flies for no airline)
  const L = ac.liv; if (!a.airline) return null; if (L && L.brand && ac.modelKey && liveryTextureFor(L.brand, ac.modelKey, ac.type)) return liveryCard(L.brand, a.icao);
  return L && (L.brand || L.familySrc) ? 'Livery: approximate airline colours only (its scheme is not drawn for this type)' : 'Livery: plain white (this airline\'s scheme is not drawn)';
}

// ---------------------------------------------------------------- push-back tractor (inferred: no Hongqiao fleet source)
const TUG = { len: 7.2, before: 180000, stay: 25000, leave: 22000, src: 'inf', basis: 'a towbarless tractor of common size; it connects 3 min before off-block and leaves 25 s after the push' };
function tugMesh() {
  const g = new Geo(); const P = [0.9, 0.62, 0.08, 1], D = [0.09, 0.09, 0.1, 1], E = [0.45, 0, 20, 0], K = [0.8, 0, 0, 0];
  // x: from the cradle at the nose wheel (0) forward, away from the aircraft
  g.box([0.9, 0.35, -1.6], [6.6, 1.05, 1.6], P, E); g.box([-0.7, 0.3, -1.6], [0.9, 0.85, -0.75], P, E); g.box([-0.7, 0.3, 0.75], [0.9, 0.85, 1.6], P, E);
  g.box([5.0, 1.05, -1.45], [6.5, 1.62, -0.1], [0.05, 0.06, 0.07, 1], [0.1, 0, 0, 0]); g.box([4.95, 1.62, -1.5], [6.55, 1.72, -0.05], P, E);
  for (const x of [0.2, 5.4]) for (const z of [-1.62, 1.32]) g.box([x - 0.45, 0, z], [x + 0.45, 0.9, z + 0.3], D, K);
  return new Mesh(g.data());
}

// ---------------------------------------------------------------- state of the extension
const S = { on: false, why: null, boot: null };

function enabled(q) {
  if (q.get('traffic') === '0') return { on: false, why: '?traffic=0' };
  if ((q.get('park') || '').split(',').some(s => s.trim())) return { on: false, why: 'park', note: 'DEBUG ?park=: traffic off' };
  if (q.get('traffic') !== '1') { if ((window.SHA_TRAFFIC_DEFAULT ?? true) === false) return { on: false, why: 'default off' }; if (store.get('traffic', true) === false) return { on: false, why: 'setting' }; }
  for (const k of ['SHA_SIM_INPUTS', 'SHA_ROUTES', 'SHA_GATE_TIMES', 'SHA_STANDS', 'SHA_TAXIGRAPH']) if (!window[k]) return { on: false, why: 'no data: ' + k };
  return { on: true };
}
/** a date of the calendar, YYYY-MM-DD */
const isDate = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); if (!m) return false; const x = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])); return x.getUTCMonth() === m[2] - 1 && x.getUTCDate() === +m[3]; };

/**
 * The part of the start that needs no scene: the simulator's host, the day and instant the page was opened for (?day= ?sim=,
 * design s.7.1) and what the day is built from. js/live/entry.js calls it before the scene is built, so that the day file is read
 * or the worker decides while the world is being made; createTraffic takes over whatever is there by then. null: no traffic.
 */
export function prepareTraffic(cfg) {
  if (S.boot) return S.boot; const q = new URLSearchParams(location.search); if (!enabled(q).on) return null;
  const snap = window.SHA_SNAPSHOT || null, snapDays = (snap && snap.days) || [], isSnap = cfg.mode === 'snapshot' && !!cfg.snapshot, feat = (cfg.relay && cfg.relayInfo && cfg.relayInfo.features) || {};
  const data = { inputs: window.SHA_SIM_INPUTS, stands: window.SHA_STANDS, taxigraph: window.SHA_TAXIGRAPH, routes: window.SHA_ROUTES, gateTimes: window.SHA_GATE_TIMES };
  const B = S.boot = { q, cfg, data, snapDays, isSnap, metar: !!cfg.relay && feat.metar !== false, rule: store.get('rwyrule', 'tailwind'), relayReports: null, sink: null, pose: null, loaded: null, taken: false };
  const host = B.host = createSimHost({ data, fileDays: snapDays.map(d => d.day), use: window.SHA_SIM_USE || {}, standPose: (...a) => (B.pose ? B.pose(...a) : null), onChange: (e) => { if (B.sink) B.sink(e); }, log: (m) => console.log('[traffic] ' + m) });
  const today = B.today = () => host.dayOf(Date.now()); const t00 = B.t00 = isSnap ? cfg.snapshot.now : Date.now(), d00 = B.d00 = host.dayOf(t00), [w0] = host.dayWindow(d00);
  // the day and the instant asked for; without a time of its own a day opens at the time of day of the start instant
  const F = B.first = { day: d00, t: null, home: true, note: null }; const asked = q.get('day'), sim = q.get('sim'), ts = sim ? Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(sim) ? sim : sim + 'Z') : null; const shown = dayLong(d00), no = (what) => { F.note = `${what}: showing ${shown}`; };
  if (sim && !Number.isFinite(ts)) no(`?sim=${sim.slice(0, 24)} is not a time`); else if (asked && !isDate(asked)) no(`?day=${asked.slice(0, 12)} is not a date`);
  else if (sim || asked) { const day = sim ? host.dayOf(ts) : asked; if (!isSnap && (sim ? ts > Date.now() : day > d00)) no(`${dayLong(day)} is still to come`); else if (sim || day !== d00) Object.assign(F, { day, t: sim ? ts : host.dayWindow(day)[0] + t00 - w0, home: false }); }

  const recorded = B.recorded = (day) => { const D = snapDays.find(d => d.day === day); return D ? D.metars : null; };
  const reportsFor = (day) => (!isSnap && day === today() ? B.relayReports || [] : recorded(day) || []);
  const wantId = q.get('identity') !== '0', overlays = new Map();
  /** the local overlay of a day (OD4: relay on this machine, or window.SHA_IDENTITY of the private artifact), or null */
  async function overlayFor(day) {
    if (!wantId) return null; if (overlays.has(day)) return overlays.get(day);
    let o = null; const W = window.SHA_IDENTITY; if (W) o = checkOverlay(W[day] || W, { day }); const days = feat.identity;
    if (!o && Array.isArray(days) && days.includes(day)) { try { const r = await fetch('api/observed_elsewhere?day=' + day, { cache: 'no-store' }); if (r.ok) o = checkOverlay(await r.json(), { day }); } catch (e) { } }
    overlays.set(day, o); return o;
  }
  /** "Flight numbers seen on other days" (owner question Q1, off): needs the overlays of every observed day */
  async function repOpts(day, overlay) {
    const obsDays = (data.inputs.params && data.inputs.params.observedDays) || [];
    if (!store.get('repflights', false) || overlay || !wantId || obsDays.includes(day)) return {};
    const L = []; for (const d of obsDays) L.push(await overlayFor(d)); if (L.some(x => !x)) return {};
    return { repeatFlights: true, repCandidates: repCandidates(L, data.inputs) };
  }
  /** what the simulator needs to know of a day */
  B.spec = async (day) => { const overlay = await overlayFor(day); const planOpts = await repOpts(day, overlay); return { day, reports: reportsFor(day), overlay, rule: B.rule, planOpts }; };
  /** how far ahead of t the day is decided: live, only as far as no report still to come can change it */
  B.until = (day, t, live) => (live ? t + VIEW.liveAheadMs : !isSnap && day === today() ? Date.now() + VIEW.liveAheadMs : host.dayWindow(day)[1]);
  B.ready = (async () => {
    if (B.metar && F.day === d00) B.relayReports = await fetchMetarList();   // (live: the reports decide the runway direction since 04:00)
    const o = await B.spec(F.day); if (B.taken) return; const t = F.t ?? (isSnap ? t00 : Date.now()); B.loaded = F.day; host.load({ ...o, t, until: B.until(F.day, t, !isSnap && F.home) });
  })().catch(e => console.warn('[traffic] early start', e));
  return B;
}

registerExtension({
  name: 'traffic', order: 60,
  start: async (app) => {
    const q = new URLSearchParams(location.search), ui = app.ui; const E = enabled(q); S.why = E.why || null;
    if (E.note) ui.setNoteLine('traffic', E.note, { first: true });
    const cb = ui.root.querySelector('[data-set="traffic"]'); if (cb) cb.checked = E.on || E.why === 'park';
    const off = (why, say) => { if (say) console.warn('[traffic] off: ' + why); if (S.boot) S.boot.host.stop(); app.trafficOff = { ...E, on: false, why }; };
    if (!E.on) { off(E.why, /^no data/.test(E.why || '')); return; }
    if (!app.scene.gateSys) { off('no gate engine', true); return; }
    const TR = createTraffic(app, prepareTraffic(app.cfg || {})); S.on = true; S.TR = TR; app.traffic = TR; TR.start();
  },
  frame: (t, app) => (S.on ? S.TR.items() : []),
});

function createTraffic(app, B) {
  const { ui, rig, scene, R } = app, { host, data, snapDays, isSnap, t00, d00, today, recorded } = B, sys = scene.gateSys, tier = app.quality.lite ? 'lite' : app.quality.name; const cap = VIEW.realCap[tier] ?? 24;
  if (tier === 'low' || tier === 'lite') TEX.max = 1024; NET.onLoss = () => ui.toast('No network: some aircraft are drawn simply');
  const gs = createGateSync(sys, null, { gateTimes: data.gateTimes, firstBuildMs: VIEW.gateMs, check: tier === 'low' || tier === 'lite' ? 1 : 5 }); B.pose = gs.standPose; const [w0, w1] = host.dayWindow(d00);
  const clock = new SimClock({ mode: isSnap ? 'snapshot' : 'live', t0: w0, t1: w1, now: t00 });
  const V = { ac: new Map(), tracks: new Map(), queue: [], tPrev: null, state: null, force: true, stage: null, day: null, sel: null, follow: null, tLod: 0, tLab: 0, tUi: 0, tEnv: null, envDue: false, frame: 0, err: null, live: null, obs: new Map(), hud: null, firstDraw: null, firstAll: null, jumps: 0, evQ: [], evTo: 0, ms: { sim: 0, gate: 0, sync: 0, ui: 0, n: 0, max: 0 }, token: 0, off: [0, 0], offTo: [0, 0] };
  const standRow = new Map((data.stands.stands || []).map(s => [String(s.name), s]));
  let bar = null, tug = null;

  // ---------------------------------------------------------------- day, reports
  /** the days on offer: today (live mode) and the recorded ones; a day the page was opened for that is neither says so */
  const dayList = () => { const L = [...(isSnap ? [] : [{ day: today(), label: 'Today' }]), ...snapDays.slice().reverse().map(d => ({ day: d.day, label: dayShort(d.day) }))].filter((d, i, L) => L.findIndex(x => x.day === d.day) === i);
    if (V.day && !L.some(d => d.day === V.day)) L.push({ day: V.day, label: dayShort(V.day) + ' (no recorded weather)' }); return L; };
  const isLive = () => !isSnap && V.day === today();
  /** show day `day` at instant t (null: the time of day now on the clock) */
  async function setDay(day, t = null, { home = false } = {}) {
    const my = ++V.token; const [a, b] = host.dayWindow(day), tod = clock.now() - host.dayWindow(V.day || d00)[0];
    V.day = day; clear(); V.err = null; clock.setDay(a, b);
    if (!home) clock.setT(t ?? Math.max(a, Math.min(b - 1000, a + tod)));
    if (bar) bar.setDays(dayList(), day); app.envCore.setDayReports(isLive() ? null : (recorded(day) || [])); V.envDue = true;
    if (B.loaded === day && !B.taken) { B.taken = true; host.want(clock.now(), untilOf(clock.now())); if (host.sim) onHost({ kind: 'day' }); return; }   // (prepareTraffic has asked for it already)
    B.taken = true; const o = await B.spec(day); if (my !== V.token) return; const now = clock.now(); host.load({ ...o, t: now, until: untilOf(now) });
  }
  const untilOf = (t) => B.until(V.day, t, clock.mode === 'live');
  const onHost = B.sink = (e) => {
    if (e.kind === 'day') { api.plan = { day: host.plan.day, hash: host.plan.hash, tiers: host.plan.tiers, stats: host.plan.stats }; api.identity = host.plan.identity === 'none' ? 'none' : 'on'; }
    if (e.kind === 'reset') V.force = true;
    if (e.kind === 'error') { V.err = host.progress().text; }
  };
  /** the core's METAR poll (app.js) */
  function onReports(L) { if (!L || !L.length) return; B.relayReports = L; if (host.day === V.day && isLive()) host.setReports(L); }

  // ---------------------------------------------------------------- aircraft
  function clear() {
    if (V.sel && !String(V.sel).startsWith('obs:')) lost(V.sel, 'is not part of the day shown now');
    for (const r of V.ac.values()) drop(r); V.ac.clear(); V.tracks.clear(); V.queue = []; V.state = null; V.shown = false; V.tPrev = null; V.force = true; V.stage = V.next = V.sweep = null; V.lab = new Map();
    if (gs.info().attached && V.jumps) V.emptyAt = performance.now() + 700;   // (the stands are emptied only if the new day takes longer than that)
  }
  function drop(r) { if (r.ac) { const i = scene.aircraft.indexOf(r.ac); if (i >= 0) scene.aircraft.splice(i, 1); } }
  const timesOf = host.timesOf;
  function trackFor(a) {
    const m = host.movement(a.mv); let L = V.lab.get(a.mv); if (L === undefined) V.lab.set(a.mv, L = host.label(a.mv));   // (texts are per movement and do not change)
    const o = { m, role: m ? m.role : null, airlineName: m && m.side === 'BIZ' ? 'Business jet' : host.airlineName(a.airline), standLabel: a.stand };
    let tr = V.tracks.get(a.id); if (!tr) { tr = makeTrack(a, L, o); V.tracks.set(a.id, tr); } else updateTrack(tr, a, L, o);
    tr.pushEndT = tr.phase === 'holding' && tr.cat === 'dep' ? (timesOf(a.mv) || {}).pushEnd ?? null : null;
    return tr;
  }
  const pitchOf = (ac, a) => (a.pitchLof !== undefined ? a.pitch * DEG : Math.min(a.pitch * DEG, tailCap(ac.T, a.y - GROUND_Y)));   // (a take-off: js/aircraft/ride.js, its attitude spares the tail)
  function place(r, a) {
    const ac = r.ac, h = hdgVec(a.hdg), k = ac.T.xMain - r.ng;
    ac.pos = [a.x - h[0] * k, a.y, a.z - h[1] * k]; ac.fwd = [h[0], 0, h[1]]; ac.pitch = pitchOf(ac, a); ac.roll = a.roll * DEG;
    ac.gear = a.gear; ac.flaps = a.flaps; ac.spoilers = a.spoilers;
    if (r.phase !== a.phase || a.gs > 0 || r.moving) { r.phase = a.phase; r.moving = a.gs > 0; Object.assign(ac.lightsOn, aircraftLightStates({ phase: a.phase, ground: a.ground, gs: a.gs / KT, altAgl: a.y - GROUND_Y, stale: false })); }
  }
  function spawn(r) {
    const a = r.a, m = host.movement(a.mv), D = drawnType(a, m); r.type = D.t;
    r.ac = new TrafficAircraft(D.t, D.mk, liveryOf(a.airline, a.icao), { id: a.id, icao: a.icao, lod: 1, lodDist: app.quality.lod, shadowDist: app.quality.shadowDist });
    r.ac.dirt = 0.35; r.ng = noseGearX(r.ac.T, D.mk); r.phase = null; r.ac.allowReal(false); r.ac.selected = V.sel === a.id ? 1 : 0; place(r, a); scene.add(r.ac);
    const seed = parseInt(a.id.slice(3), 10) % 97 / 97; r.ac.motion = (g) => { const b = r.a, sim = host.sim, rec = sim && b.mv ? sim.record(b.mv) : null, t = V.tPrev; return motionOf(rec && !rec.gone ? rec : null, rec && !PARKED.has(b.phase) ? sim.trajs(b.mv) : null, b, t, g, seed); };   // (wheels, fans, flaps: js/aircraft/rig.js)
  }
  function sync(st, jump) {
    const seen = new Set();
    for (const a of st.aircraft) {
      seen.add(a.id); let r = V.ac.get(a.id); if (!PARKED.has(a.phase) && host.sim && a.mv) ride(a, host.sim.trajs(a.mv), st.t, r && r.ac ? r.ac.T : TYPES[drawnType(a, host.movement(a.mv)).t]);   // (the drawn rotation and push-back)
      if (!r) { r = { id: a.id, ac: null, a }; V.ac.set(a.id, r); V.queue.push(r); }
      const still = r.ac && PARKED.has(a.phase) && r.a.phase === a.phase && r.a.x === a.x && r.a.z === a.z && r.mv === a.mv;
      r.a = a; r.mv = a.mv; if (still && !jump) continue; trackFor(a);   // (a parked aircraft: nothing about it changes)
      if (r.ac) { place(r, a); if (jump) { r.ac.prev = {}; r.ac.nextPrev = {}; } }
    }
    for (const [id, r] of V.ac) if (!seen.has(id)) { if (V.sel === id) lost(id, jump ? `is not at Hongqiao at ${hm(st.t ?? clock.now())}` : 'has left the simulated area'); drop(r); V.ac.delete(id); V.tracks.delete(id); }
  }
  /** the selected aircraft is no longer there: say so, close its card, and bring a camera that followed it back to the last view */
  function lost(id, what) {
    const tr = trackOf(id), f = V.follow && V.follow.id === id; select(null); if (tr) ui.toast(`${tr.src === 'obs' ? 'Observed aircraft ' + tr.label : tr.row} ${what}${f ? '. Back to the last view' : ''}.`); if (f) app.view(app.lastView());
  }
  /** new aircraft, nearest to the camera first, a few milliseconds per frame (the first of a type builds its meshes) */
  function spawnSome() {
    if (!V.queue.length) return; const c = R.curCam ? R.curCam.pos : [0, 0, 0];
    V.queue = V.queue.filter(r => V.ac.get(r.id) === r && !r.ac); for (const r of V.queue) r.d = Math.hypot(r.a.x - c[0], r.a.y - c[1], r.a.z - c[2]); V.queue.sort((a, b) => a.d - b.d);
    const p0 = performance.now(); let n = 0; while (V.queue.length && (n === 0 || performance.now() - p0 < Math.max(VIEW.spawnMs, 0.25 * (V.gap || 16)))) { spawn(V.queue.shift()); n++; }
    scene.aircraft.sort((a, b) => ((a._sk ??= a.type + (a._livIn && a._livIn.airline || '')) < (b._sk ??= b.type + (b._livIn && b._livIn.airline || '')) ? -1 : a._sk > b._sk ? 1 : 0)); V.tLod = 0;   // (by type and airline: LAST)
    if (!V.queue.length && V.firstAll == null) V.firstAll = performance.now();
  }
  /** which aircraft may show their imported model: the nearest `cap` (and the selected one) */
  function lod(now) {
    if (now - V.tLod < VIEW.lodMs) return; V.tLod = now; const c = R.curCam ? R.curCam.pos : null; if (!c) return; const L = [];
    for (const r of V.ac.values()) if (r.ac) { r.d = Math.hypot(r.ac.pos[0] - c[0], r.ac.pos[1] - c[1], r.ac.pos[2] - c[2]); L.push(r); }
    // cabin windows at night: lit while the aircraft works, dark on a cold stand [inf] (sfo3d app.js: 0.9 x the night factor)
    const night = 0.9 * ((R.extraCommon && R.extraCommon.uNight) || 0); for (const r of L) { const s = PARKED.has(r.a.phase) && V.state ? V.state.stands.get(r.a.stand) : null; r.ac.cabin = s && s.service === 'cold' ? 0 : night; }
    L.sort((a, b) => a.d - b.d); let n = 0; const pxm = R.H / (2 * Math.tan((R.curCam.fov || 0.87) / 2));   // (pixels per metre at 1 m)
    for (const r of L) { const on = r.id === V.sel || (n < cap && r.d <= app.quality.lod * (r.ac.wantReal ? 1.08 : 1) && r.ac.T.L * pxm / Math.max(1, r.d) >= VIEW.realPx * (r.ac.wantReal ? 0.9 : 1)); if (on) n++; if (on !== r.ac.wantReal || (on && r.ac.modelDue()) || r.ac.lodDist !== (on ? r.ac.tierLod : r.ac.modelKey ? 0 : r.ac.tierLod)) r.ac.allowReal(on); }
    V.nReal = n;
  }

  // ---------------------------------------------------------------- the picture of the gate engine
  // Its bridges, vehicles and signs are asked for once per frame (js/scene.js). While a bridge near the camera moves the engine is
  // asked in every frame (it writes the moving parts of all moving bridges, 0.05-0.15 ms each here); while only far ones do, 5 times a
  // second; anything that changes a stand asks at once, and so does ground equipment that waits for its place. In between the items
  // are kept.
  const gateItems0 = sys.items.bind(sys), GI = { list: null, at: 0, every: 0, ask: true }, standOf = new Map(); for (const g of sys.gates) { const r = standRow.get(String(g.name)); if (r) { standOf.set(g.id, r.nose); for (const b of g.bridges || []) standOf.set(b, r.nose); } }
  function gateItems(now) {
    const p = performance.now(); if (GI.list && !GI.ask && p - GI.at < GI.every) return trim(GI.list);
    sys.gseBudgetMs = sliceMs(VIEW.gseMs, shortest()); GI.list = gateItems0(now); GI.at = p; GI.ask = false; const c = CAM.pos; let near = !sys._shown || !!(sys._gsePending && sys._gsePending.size); for (const M of [sys.anims, sys.settles, sys.parks]) if (M && !near) for (const k of M.keys()) { const q = standOf.get(k); if (!q || Math.hypot(q[0] - c[0], q[1] - c[2], c[1]) < VIEW.bridgeNearM) near = true; }
    GI.every = near ? 0 : VIEW.bridgeFarMs; return trim(GI.list);
  }
  sys.items = gateItems; FLOOD.on = app.flood || null; FLOOD.tex = app.flood ? { uAptMap: app.flood.uAptMap, uObjLight: app.flood.uObjLight } : null;
  /** what this frame needs of the engine's items: only the shadow maps in which a shadow can be seen, no shadows and no stand signs that would be smaller than a pixel */
  function trim(L) {
    const c = CAM.pos, S = CAM.splits; if (!S || !CAM.planes) return L; const out = [], gap = (v, a, b) => (v < a ? a - v : v > b ? v - b : 0), side = (v, a, b) => Math.max(Math.abs(a - v), Math.abs(b - v));
    for (const it of L) {
      const b = it.bbox; if (!b) { out.push(it); continue; } if (it._cast === undefined) { it._cast = !!it.castShadow; it._maps = it.shadowMaxCascade || 3; }
      const px = CAM.pxm / Math.max(1, Math.hypot(gap(c[0], b[0], b[3]), gap(c[1], b[1], b[4]), gap(c[2], b[2], b[5]))); if (it.prog === 'gsign' && VIEW.signM * px < 1) continue;   // (pixels per metre at its nearest point)
      if (it._cast && (it.castShadow = VIEW.gearShadowM * px >= 1)) { const h = Math.max(0, b[4] - GROUND_Y), far = Math.hypot(side(c[0], b[0], b[3]), side(c[1], b[1], b[4]), side(c[2], b[2], b[5])) + Math.hypot(CAM.sx * h, h, CAM.sz * h); it.shadowMaxCascade = Math.min(it._maps, far < S[0] ? 1 : far < S[1] ? 2 : 3); }
      out.push(it);
    }
    return out;
  }
  /** once per frame, before the scene is assembled */
  function look(cam) { LAST.type = LAST.liv = null; LAST.alone = scene.aircraft.every(a => a instanceof TrafficAircraft); setView(R, cam); }

  // ---------------------------------------------------------------- live ADS-B records (observed, relay with --adsb only)
  function observed(wall) {
    const O = app.observed; const live = clock.mode === 'live' && O && O.enabled && O.ac.length; const seen = new Set();
    if (live) for (const r of O.ac) {
      if (r.src !== 'obs' || !Number.isFinite(r.lat) || !Number.isFinite(r.lon) || r.alt_baro === 'ground') continue;
      const age = (wall - (O.fetched ? Date.parse(O.fetched) : wall)) / 1000 + (+r.seen_pos || +r.seen || 0); if (!(age < VIEW.obsMaxAgeS)) continue;
      const id = 'obs:' + r.hex; seen.add(id); let v = V.obs.get(id);
      if (!v) { const tr = observedTrack(r); v = { id, tr, ac: null, r }; V.obs.set(id, v); const M = typeForIcao(r.t); if (M) { v.ac = new TrafficAircraft(M.t, M.m && MODEL_SOURCES[M.m] ? M.m : null, liveryForAirline(null), { id, lod: 1, lodDist: app.quality.lod, shadowDist: 0 }); v.ac.allowReal(true); v.ac.gear = 0; scene.add(v.ac); } }
      v.r = r; const [x0, z0] = llToWorld(r.lat, r.lon), h = hdgVec(Number.isFinite(r.track) ? r.track : 0), s = (+r.gs || 0) * KT * age; const D = v.tr.disp;
      D.x = x0 + h[0] * s; D.z = z0 + h[1] * s; D.y = GROUND_Y + (Number.isFinite(r.alt_baro) ? r.alt_baro * FT : 3000); D.gs = (+r.gs || 0) * KT; D.hdg = r.track || 0;
      if (v.ac) { v.ac.pos = [D.x, D.y, D.z]; v.ac.fwd = [h[0], 0, h[1]]; Object.assign(v.ac.lightsOn, aircraftLightStates({ phase: 'enroute', ground: false, gs: +r.gs || 0, altAgl: D.y - GROUND_Y })); }
    }
    for (const [id, v] of V.obs) if (!seen.has(id)) { if (V.sel === id) lost(id, 'is no longer received'); drop(v); V.obs.delete(id); }
  }

  // ---------------------------------------------------------------- the push-back tractors
  function tugs(t) {
    const out = []; if (!V.state) return out;
    for (const r of V.ac.values()) {
      const a = r.a; if (!r.ac || (a.phase !== 'pushback' && a.phase !== 'holding' && !PARKED.has(a.phase)) || r.d > 2500) continue;
      const m = host.movement(a.mv); if (!m || m.role !== 'dep') continue; const T = timesOf(a.mv); if (!T || !T.committed || t < T.off - TUG.before || t > T.pushEnd + TUG.stay + TUG.leave) continue;
      const u = Math.max(0, Math.min(1, (t - T.pushEnd - TUG.stay) / TUG.leave)); if (u >= 1) continue; const e = u * u * (3 - 2 * u);
      const h = hdgVec(a.hdg + (a.phase === 'pushback' ? Math.max(-70, Math.min(70, a.steer || 0)) : 0)), side = [h[1], -h[0]];   // (leaves to the aircraft's left)
      const d = 0.2 + 9 * Math.min(1, e * 3), l = 34 * Math.max(0, e - 0.2) / 0.8; const x = a.x + h[0] * d + side[0] * l, z = a.z + h[1] * d + side[1] * l;
      const w = u > 0 ? Math.min(1, u * 2.5) : 0, f = [h[0] * (1 - w) + side[0] * w, h[1] * (1 - w) + side[1] * w], n = Math.hypot(f[0], f[1]) || 1;
      if (!tug) tug = tugMesh(); const M = m4.basis([f[0] / n, 0, f[1] / n], [0, 1, 0], [x, GROUND_Y, z]);
      out.push({ mesh: tug, tug: true, prog: 'obj', model: M, bbox: [x - 9, GROUND_Y, z - 9, x + 9, GROUND_Y + 2, z + 9], castShadow: r.d < app.quality.shadowDist, uniforms: { uEmissiveBoost: 1 } });
    }
    return out;
  }

  // ---------------------------------------------------------------- the frame
  function env() { V.envDue = false; V.tEnv = clock.now(); V.wEnv = performance.now(); try { app.applyEnv(Date.now(), false); } catch (e) { console.warn('[traffic] env', e); } }
  function frame() {
    const p0 = performance.now(), wall = Date.now(); V.frame++; RIG.clockRate = clock.speed || 1; if (V.p0) { V.gap = Math.min(2000, p0 - V.p0); V.gaps = [...(V.gaps || [0]).slice(-2), V.gap]; host.pace(V.gap); } V.p0 = p0;
    // live mode: the operating day changes at 04:00
    if (clock.mode === 'live' && V.day && host.dayOf(wall) !== V.day) { setDay(host.dayOf(wall), wall, { home: true }); return; }
    const t = clock.now(wall); let busy = false;   // (busy: this frame has done its share of a jump; the environment waits for the next)
    // (a jump that has begun is finished also when the clock has been set elsewhere meanwhile, and the next one follows it: a key held on the
    // time slider asks for a new instant every 33 ms, and if each of them dropped the last jump none would ever be shown)
    if (V.day && host.day === V.day && !host.error) {
      if (V.stage === 'stands' && !V.force) { busy = true; host.want(t, untilOf(t)); guard(land); }
      else if (V.stage === 'environment') { V.stage = null; V.envDue = true; }
      else if (!host.ready(t)) { if (V.emptyAt && p0 > V.emptyAt) { V.emptyAt = null; V.sweep = gs.resetStart(t, []); } if (V.sweep) guard(() => { if (V.sweep.step(share())) { V.tGate = V.sweep.t; V.sweep.commit(); V.sweep = null; GI.ask = true; } }); V.preparing = true; clock.hold(true, wall); host.want(t, untilOf(t)); }
      else {
        if (V.preparing) { V.preparing = false; clock.hold(document.hidden, wall); }
        host.want(t, untilOf(t));
        if (V.force || away(t)) { busy = true; guard(() => jump(t)); } else { clock.hold(document.hidden, wall); if (t !== V.tPrev) guard(() => step(t)); }   // (hold: land() leaves the clock standing when another jump is due)
      }
    }
    if (!busy && (V.envDue || V.tEnv == null || (!V.preparing && Math.abs(t - V.tEnv) >= VIEW.envMs && p0 - (V.wEnv || 0) >= VIEW.envWallMs))) env();
    if (!busy) spawnSome(); observed(wall); lod(p0);
    const d = performance.now() - p0; V.ms.n++; V.ms.sync += d; if (d > V.ms.max) V.ms.max = d; V.lastMs = d;
    if (p0 - V.tUi > VIEW.uiMs) { V.tUi = p0; uiTick(t); }
    else if (bar && p0 - (V.tBar || 0) > 200) { V.tBar = p0; barTick(t); }
  }
  function guard(f) { try { f(); } catch (e) { V.err = 'The simulation stopped: ' + String(e && e.message || e).slice(0, 120); console.error('[traffic]', e); clock.setSpeed(0); V.tPrev = clock.now(); V.force = false; V.stage = V.next = V.sweep = null; sys.endJump(); clock.hold(document.hidden); } }
  /** the gate engine's share of this frame (ms), by the shortest of the last three (one slow frame is no reason for a long slice) */
  const shortest = () => (V.gaps ? Math.min(...V.gaps) : 0), share = () => sliceMs(VIEW.gateMs, shortest());
  /** the clock is somewhere the stands and aircraft on the screen cannot be played on to: a jump is due */
  const away = (t = clock.now()) => V.tPrev == null || t < V.tPrev || t - V.tPrev > JUMP_FORWARD_MS;
  /** a jump: the gate engine prepares the stands of the new instant over some frames (gate_sync.js resetStart); until it is ready the clock waits and everything stays as it was */
  function jump(t) { clock.hold(true); const st = host.stateAt(t); V.next = { t, st, gate: gs.resetStart(t, st.stands) }; V.evQ = []; V.jumps++; V.emptyAt = V.sweep = null; V.force = false; V.stage = 'stands'; land(); }
  /** ... then the stands and the aircraft change in one frame, the environment in the next */
  function land() { const N = V.next; if (!N.gate.done) { N.gate.step(share()); return; } N.gate.commit(); GI.ask = true; V.next = null; V.evTo = V.tPrev = V.tGate = N.t; V.state = N.st; V.stage = 'environment'; if (!V.shown) V.tUi = 0; showAll(); clock.hold(document.hidden || away()); }   // (tUi 0: the list and the time bar say in this frame that the day is there)
  function showAll() { sync(V.state, true); V.shown = true; if (V.firstDraw == null) V.firstDraw = performance.now(); }
  function step(t) {
    // the gate events: looked up for the next half second (wall) at a time, applied in the frame in which they fall due
    if (t > V.evTo) { let to = t + VIEW.eventsMs * Math.max(1, clock.speed); if (to >= clock.t1 || !host.ready(to)) to = t; V.evQ.push(...host.events(V.evTo, to)); V.evTo = to; }
    let n = 0; while (n < V.evQ.length && V.evQ[n].t <= t) n++; gs.apply(n ? V.evQ.splice(0, n) : [], t); V.tGate = t; if (n) GI.ask = true;
    V.state = host.stateAt(t); V.tPrev = t; sync(V.state, false);
  }

  // ---------------------------------------------------------------- selection and camera
  const recOf = (id) => V.ac.get(id) || V.obs.get(id) || null; const trackOf = (id) => V.tracks.get(id) || (V.obs.get(id) || {}).tr || null;
  function select(id, fly = false) {
    const old = V.sel && recOf(V.sel); if (old && old.ac) old.ac.selected = 0;
    if (id == null) { if (V.follow) unfollow(); V.sel = null; ui.renderCard(null); ui.renderList(true, listTracks()); return false; }
    const tr = trackOf(id); if (!tr) return false; if (app.shell && app.shell.closeStand) app.shell.closeStand();
    if (V.follow && V.follow.id !== id) unfollow(); V.sel = id; const r = recOf(id); if (r && r.ac) r.ac.selected = 1; V.tLod = 0;
    card(true); ui.renderList(true, listTracks());
    if (isPhone()) { ui.setSheet('peek'); ui.compact(true); }
    if (fly) { const p = centre(id); if (p) { rig.stopFollow(); rig.leaveTower(); const F = freePart(), to = { dist: Math.max(170, 5 * lenOf(id), fitDist(id, F, 50 * DEG)), pitch: 22 * DEG, fov: 50 * DEG }; rig.flyTo({ target: beside(p, F.at, { yaw: rig.yaw, ...to }), ...to }); viewsOff(); } }
    return true;
  }
  /** the part of the screen that the list, the card and the bars leave free: {at: [right, up] of its middle from the middle of the screen, w, h} (CSS px). Of all empty rectangles
   *  between them the one that shows an aircraft largest (it is about twice as wide as high in these views) */
  function freePart() {
    const W = innerWidth, H = innerHeight, O = [], X = [0, W], Y = [0, H]; const c = ui.el.card.getBoundingClientRect(), up = isPhone() && c.width >= 0.7 * W;   // (upright phone: the card covers the list, which still slides away)
    for (const e of [ui.el.card, up ? null : ui.el.panel, ...['top', 'views', 'timebar'].map(k => document.getElementById(k))]) { if (!e || e.hidden) continue; const b = e.getBoundingClientRect(); if (b.width < 2 || b.height < 2 || b.right <= 0 || b.left >= W || b.bottom <= 0 || b.top >= H) continue; O.push(b); X.push(Math.max(0, b.left), Math.min(W, b.right)); Y.push(Math.max(0, b.top), Math.min(H, b.bottom)); }
    let best = { at: [0, 0], w: W, h: H }, top = -1; X.sort((a, b) => a - b); Y.sort((a, b) => a - b);
    for (const x0 of X) for (const x1 of X) for (const y0 of Y) for (const y1 of Y) { const w = x1 - x0, h = y1 - y0, k = Math.min(w, 2 * h) + 1e-4 * w * h; if (w > 0 && h > 0 && k > top && !O.some(b => b.left < x1 - 0.5 && b.right > x0 + 0.5 && b.top < y1 - 0.5 && b.bottom > y0 + 0.5)) { top = k; best = { at: [(x0 + x1 - W) / 2, (H - y0 - y1) / 2], w, h }; } }
    return best;
  }
  /** how far away the camera has to be for the whole aircraft to fit into a free part, whichever way it stands */
  function fitDist(id, F, fov) { const r = recOf(id), D = r && r.ac ? Math.max(r.ac.T.L, r.ac.T.wing.span) : 40; return D / 2 + D * innerHeight / (2 * Math.tan(fov / 2) * 0.9 * Math.max(40, Math.min(F.w, 2 * F.h))); }
  /** the camera target that shows the point p at [right, up] pixels from the middle of the screen */
  function beside(p, at, c = rig) {
    if (Math.abs(at[0]) + Math.abs(at[1]) < 0.5) return p; const m = 2 * c.dist * Math.tan(c.fov / 2) / innerHeight, k = at[1] * m, r = at[0] * m, s = Math.sin(c.pitch), a = Math.sin(c.yaw), b = Math.cos(c.yaw); return [p[0] + k * s * a + r * b, p[1] - k * Math.cos(c.pitch), p[2] - k * s * b + r * a];
  }
  const viewsOff = () => ui.root.querySelectorAll('#views [data-view]').forEach(b => b.classList.remove('on'));
  const lenOf = (id) => { const r = recOf(id); return r && r.ac ? r.ac.T.L : 40; };
  function centre(id) {     // the middle of the fuselage
    const r = recOf(id); if (r && r.ac) { const T = r.ac.T, k = T.xMain - T.L / 2; return [r.ac.pos[0] + r.ac.fwd[0] * k, r.ac.pos[1] + T.Hc, r.ac.pos[2] + r.ac.fwd[2] * k]; }
    const tr = trackOf(id); return tr ? [tr.disp.x, tr.disp.y + 4, tr.disp.z] : null;
  }
  // Follow keeps the camera's direction, Chase stays behind the aircraft. The path has no transition curves, so the yaw rate
  // steps at every corner: the chase heading goes through a critically damped second-order filter (FOLLOW_TAU, wall time)
  // before the rig's own 1.2 s low-pass, and the target is the aircraft's centre itself (hooks.camera), so it never lags. The
  // aircraft is held in the middle of the part of the picture that the list and the card leave free (V.off, freePart).
  const FOLLOW_TAU = 0.7;
  function follow(mode) {
    if (mode === 'free' || (V.follow && V.follow.mode === mode)) { unfollow(); card(true); return; }
    if (V.sel == null || (mode !== 'follow' && mode !== 'chase')) return;
    rig.leaveTower(); const tr = trackOf(V.sel); const F = V.follow = { id: V.sel, mode, h: tr.disp.hdg * DEG, w: 0, t: performance.now() }; viewsOff(); const P = freePart(), d0 = Math.max(70, lenOf(F.id) * 2.4), d = Math.max(d0, fitDist(F.id, P, rig.fov)); V.off = V.offTo = P.at;   // (from farther away also from higher up: a neighbour on the next stand would hide it)
    rig.setFollow(() => { const p = centre(F.id), x = trackOf(F.id); if (!p || !x) return null; return { p: beside(p, V.off), hdg: F.h, L: lenOf(F.id) }; }, { chase: mode === 'chase', pitch: (14 + 8 * Math.min(1, 2 * (d / d0 - 1))) * DEG, dist: d });
    card(true);
  }
  function unfollow() { V.follow = null; V.off = V.offTo = [0, 0]; rig.stopFollow(); }
  const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  function camera(dt) {
    const F = V.follow; if (!F) return; if (rig.mode !== 'follow') { V.follow = null; card(true); return; }
    const p = centre(F.id), tr = trackOf(F.id); if (!p || !tr) { unfollow(); return; }
    const w0 = 2 / FOLLOW_TAU; let left = Math.min(0.5, dt); while (left > 1e-6) { const h = Math.min(0.02, left); left -= h; const e = wrap(tr.disp.hdg * DEG - F.h); F.w += (w0 * w0 * e - 2 * w0 * F.w) * h; F.h += F.w * h; }
    { const k = 1 - Math.exp(-Math.min(0.5, dt) / 0.25); V.off = V.off.map((v, i) => v + (V.offTo[i] - v) * k); } if (!rig.anim) { const q = beside(p, V.off); for (let i = 0; i < 3; i++) rig.target[i] = q[i]; }
  }
  /** the aircraft under a tap (CSS px): the nearest fuselage line or wing line within `tol` px, nearest to the camera first */
  function pick(x, y, coarse) {
    const C = R.curCam; if (!C) return null; const cv = document.getElementById('gl'), W = cv.clientWidth, H = cv.clientHeight, vp = C.vpNear, cp = C.pos, tol = coarse ? 22 : 10; let best = null;
    const proj = (p) => { const a = p[0] - cp[0], b = p[1] - cp[1], c = p[2] - cp[2], w = vp[3] * a + vp[7] * b + vp[11] * c + vp[15]; if (w < 0.3) return null; return [((vp[0] * a + vp[4] * b + vp[8] * c + vp[12]) / w * 0.5 + 0.5) * W, (0.5 - (vp[1] * a + vp[5] * b + vp[9] * c + vp[13]) / w * 0.5) * H, w]; };
    const seg = (a, b) => { const ex = b[0] - a[0], ey = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1))); return Math.hypot(a[0] + ex * u - x, a[1] + ey * u - y); };
    for (const r of [...V.ac.values(), ...V.obs.values()]) {
      if (!r.ac) continue; const T = r.ac.T, M = r.ac.matrix(); const P = (l) => proj(m4.xform(M, l)); const n = P([T.xMain, T.Hc, 0]), tl = P([T.xMain - T.L, T.Hc + 1, 0]); if (!n || !tl) continue;
      const s2 = T.wing.span / 2, wx = T.xMain - T.wing.rootLE - T.wing.rootC * 0.5, wl = P([wx - s2 * 0.45, T.Hc, -s2]), wr = P([wx - s2 * 0.45, T.Hc, s2]), c = P([wx, T.Hc, 0]); const pxm = Math.hypot(n[0] - tl[0], n[1] - tl[1]) / T.L;
      let d = seg(n, tl) - T.R * pxm; if (wl && c) d = Math.min(d, seg(wl, c) - 1.5 * pxm); if (wr && c) d = Math.min(d, seg(wr, c) - 1.5 * pxm);
      const top = P([T.xMain - T.L + 3, T.H || 11, 0]); if (top) d = Math.min(d, seg(tl, top) - 1.5 * pxm);
      if (d <= tol) { const k = Math.max(0, d) * 3 + n[2] * 0.02; if (!best || k < best.k) best = { k, id: r.id }; }
    }
    return best ? best.id : null;
  }

  // ---------------------------------------------------------------- UI
  const PH = { takeoff: 0, landing: 1, lineup: 2, final: 3, approach: 4, departure: 5, pushback: 6, taxi: 7, holding: 8, gate: 9, parked: 9 };
  const listTracks = () => { const L = [...V.tracks.values()]; for (const v of V.obs.values()) L.push(v.tr); for (const t of L) t._k = (PH[t.phase] ?? 10) * 1e4 + (t.gate ? parseInt(t.gate.name, 10) || 0 : 0); return L.sort((a, b) => (a._k - b._k) || (a.id < b.id ? -1 : 1)); };
  const hm = (t) => new Date(t + 8 * 3600e3).toISOString().slice(11, 16);
  function rowNote(tr) {   // the second line of a list row
    if (tr.src === 'obs') return 'observed live (ADS-B)'; const x = tr.mv && timesOf(tr.mv); if (!x) return '';
    if (tr.cat === 'ground') { const m = host.movement(tr.mv); const d = m && m.role === 'dep' ? m : m && m.next ? host.movement(m.next) : null; const y = d && timesOf(d.id); return y ? `leaves the stand about ${hm(y.off)}` : 'stays here'; }
    return tr.cat === 'arr' ? `to stand ${tr.gate ? tr.gate.name : '-'}` : `from ${tr.gate ? tr.gate.name : '-'} · runway ${tr.runway || '-'}`;
  }
  function card(force) {
    if (V.sel == null) return; const tr = trackOf(V.sel); if (!tr) return; const r = recOf(V.sel); const notes = [];
    if (tr.modelNote) notes.push(tr.modelNote); if (tr.src === 'inf' && r && r.ac) { const n = liveryNote(r.ac, r.a); if (n) notes.push(n); }
    let standNote = null; if (tr.overflow === 'crossSide') { const s = standRow.get(String(tr.gate && tr.gate.name)); standNote = `${s && s.area ? s.area + ' ' : ''}(overflow, inferred)`; }
    ui.renderCard(tr, { follow: V.follow && V.follow.id === V.sel ? V.follow.mode : null, modelNote: notes.join('. '), now: clock.now(), standNote, runway: tr.runway, note: tr.src === 'inf' ? rowNote(tr) : null, force });
  }
  function labels() {
    const C = R.curCam; if (!C || !C.vpNear) return; const cv = document.getElementById('gl'), L = [];
    for (const r of V.ac.values()) if (r.ac) L.push({ tr: V.tracks.get(r.id), top: top(r.ac) }); for (const v of V.obs.values()) L.push({ tr: v.tr, top: v.ac ? top(v.ac) : [v.tr.disp.x, v.tr.disp.y, v.tr.disp.z] });
    ui.updateLabels(labelItems(L.filter(x => x.tr), C, cv.clientWidth, cv.clientHeight, { selected: V.sel }), cv.clientWidth, cv.clientHeight);
  }
  const top = (ac) => { const T = ac.T, k = T.xMain - T.L / 2; return [ac.pos[0] + ac.fwd[0] * k, ac.pos[1] + T.Hc + T.R + 1.5, ac.pos[2] + ac.fwd[2] * k]; };
  function barTick(t) { if (!bar) return; const [a, b] = V.day ? host.dayWindow(V.day) : [w0, w1]; const P = host.progress(); bar.update({ t, day: V.day, t0: a, t1: b, limit: isLive() ? Date.now() : null, preparing: V.err ? null : V.preparing || !V.shown ? { frac: P.frac, text: 'Preparing the day' } : null, error: V.err }); }
  function uiTick(t) {
    V.tBar = performance.now(); barTick(t);
    // (the list twice as rarely as the card, and only its counts while the phone's sheet is closed)
    ui.setPreparing(V.shown || V.err ? null : `Preparing the simulated traffic of ${dayLong(V.day || d00)}…`, V.shown ? listTracks : null);
    if (V.shown) { card(false); if (V.uiN = !V.uiN) ui.renderList(false, listTracks()); } else ui.renderList(false, []);
    if (V.follow) V.offTo = freePart().at;
    if (app.hooks.status) try { app.hooks.status(Date.now()); } catch (e) { }
  }

  // ---------------------------------------------------------------- the interface of the page (window.SHA.traffic)
  const api = {
    tracks: V.tracks, identity: 'none', get sim() { return host.sim; }, plan: null, clock, host, gates: gs, on: true, isSnap,
    start, frame, camera, pick, select, follow, onReports, labels,
    items: () => { const n = performance.now(); if (n - V.tLab > VIEW.labelMs) { V.tLab = n; labels(); } return tugs(V.tPrev); },
    setDay: (d, t) => setDay(d, t), seek, home,
    setRule: (rule) => { if (rule === B.rule) return; B.rule = rule; if (V.day) setDay(V.day, clock.now(), { home: clock.mode === 'live' }); },
    runway: () => (V.tPrev != null && host.sim ? host.runway(V.tPrev) : null), t: () => clock.now(), day: () => V.day,
    recordedDay: () => isLive() || !!recorded(V.day), whole: () => host.whole(), dayLine: () => host.dayLine(), hashes: () => host.hashes(), pick,
    /** what a stand holds at the moment (stand card): {occupant, service, next} */
    standInfo(name) {
      if (!V.state) return null; const s = V.state.stands.get(String(name)); const occ = s && s.af && s.state !== 'pushing' ? V.tracks.get(s.af) : null; const nx = host.nextAt(name, V.tPrev);
      return { occupant: occ ? occ.row : null, id: occ ? occ.id : null, state: s ? s.state : 'empty', service: occ ? s.service : null, next: nx ? `${nx.m.role === 'dep' ? 'departure' : 'arrival'} of ${host.label(nx.m.id).row}, about ${hm(nx.at)}${nx.times.committed ? '' : ' (planned)'}` : null };
    },
    /** drawn and settled: nothing to prepare, to create or to load for the view */
    settled: () => !V.force && !away() && !V.preparing && !V.stage && !V.envDue && !V.queue.length && ![...V.ac.values()].some(r => r.ac && (r.ac.pending() || (r.ac.wantReal && r.ac.model && r.ac.liveryPending && (r.ac.liveryPending() || r.ac.liverySharpPending())))),
    pitchOf, drawn: (a, t) => ride(a, host.sim.trajs(a.mv), t, TYPES[drawnType(a, host.movement(a.mv)).t]), state: () => V.state, aircraft: () => V.ac, attach: () => V.attach, frameMs: () => { const m = V.ms; const o = { mean: m.n ? m.sync / m.n : null, max: m.max, n: m.n }; V.ms = { sync: 0, n: 0, max: 0 }; return o; },
    info: () => ({ on: true, day: V.day, t: clock.now(), mode: clock.mode, speed: clock.speed, aircraft: V.ac.size, queue: V.queue.length, real: V.nReal || 0, cap, jumps: V.jumps, preparing: !!V.preparing, error: V.err, firstDrawMs: V.firstDraw, firstAllMs: V.firstAll, host: host.info(), gate: { attached: gs.info().attached, counts: gs.info().counts, check: V.attach && V.attach.check }, identity: api.identity }),
  };
  function seek(t) { V.err = null; clock.setT(t); }
  function home() { const d = isSnap ? d00 : today(); if (V.day !== d) setDay(d, null, { home: true }); clock.live(); }
  function start() {
    document.body.classList.remove('no-traffic'); document.body.classList.add('traffic');
    window.SHA.traffic = api; app.envCore.setTraffic(clock);
    app.hooks.frame = frame; app.hooks.camera = camera; app.hooks.view = look; app.hooks.select = select; app.hooks.follow = follow; app.hooks.reports = onReports;
    app.hooks.tap = (x, y) => { const id = pick(x, y, matchMedia('(pointer: coarse)').matches); if (id) select(id); else if (V.sel && !V.follow) select(null); };
    Object.defineProperty(window.SHA, 'sim', { get: () => host.sim, configurable: true });
    V.attach = gs.attach(() => V.tGate ?? clock.now());   // (the instant the stands were last set to, not the clock: after a seek the clock is ahead of them until the jump is done)
    if (!V.attach.ok) { V.err = 'Traffic could not start: ' + V.attach.why; console.warn('[traffic]', V.attach.why); return; }
    V.lab = new Map(); ui.now = () => clock.now(); ui.rowNote = rowNote; ui.setTabs({ ground: 'At stand' });
    bar = createTimeBar({ root: ui.root, clock, days: dayList(), day: d00, homeLabel: isSnap ? 'Snapshot' : 'Live', homeTitle: isSnap ? 'Back to the start: 20 November 2026, 12:15 (L)' : 'Back to the wall clock (L)', onSeek: seek, onDay: (d) => (d === V.day ? null : setDay(d, null)), onHome: home });
    trafficAbout(ui.el.about, { inputs: data.inputs, mode: B.cfg.mode }); const F = B.first; if (F.note) ui.setNoteLine('start', F.note, { first: true });
    api.bar = bar; clock.onChange((e) => { V.tUi = 0; if (e.kind === 'end') ui.toast(`End of ${dayLong(V.day)} (04:00). Play starts the day again.`); });
    document.addEventListener('visibilitychange', () => { if (!V.preparing && !V.next && !away()) clock.hold(document.hidden); });
    const go = async () => { await setDay(F.day, F.t, { home: F.home }); const k = B.q.get('speed'); if (k != null && [0, 1, 10, 60].includes(+k)) clock.setSpeed(+k); };
    // live: the first METAR list decides the runway direction since 04:00, so wait for it (prepareTraffic has asked), at most 5 s
    if (B.metar && F.day === d00) Promise.race([B.ready, new Promise(r => setTimeout(r, 5000))]).then(go); else go();
  }
  return api;
}
