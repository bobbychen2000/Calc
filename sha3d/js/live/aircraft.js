// forked from sfo3d@e3218d6 js/live/aircraft.js
// Aircraft that renders an imported artist-built model (with procedural landing gear where the model has none),
// falling back to the procedural airframe while the model loads or when far away.
import { m4 } from '../math.js';
import { Mesh } from '../gl.js';
import { tipDeviceData, TIP_MARKS } from '../aircraft/model.js';
import { Aircraft, linearLivery } from '../aircraft/fleet.js';
import { TYPES } from '../aircraft/types.js';
import { getModel, getLiveryTexture, sharpLivery, retryLater, SHARP, registrationTexture, rotorOf, liftOf, skinOf, skinOn } from './models.js';
import { RIG, STILL, rigGeom, rigPose, gearCycle, DETAIL, engineOf } from '../aircraft/rig.js';
import { resolveLivery, isFreighter } from './lookup.js';
import { liveryTextureFor, neutralTextureFor, liverySteps, brandIsCargo, LIVERY_BRANDS, liveryFrame } from '../aircraft/liveries.js';
import { TYPE_MODELS, MODEL_BASE, TYPE_MODEL, stretchFor, seatType, typeForIcao, BIZ_LEN } from '../aircraft/fit.js';

// The ICAO designator -> (airframe, model) mapping and the fit of each model to the published dimensions of its type
// (scale, fuselage plugs, wing span, fin height, seating, the door the jet bridge docks to) live in js/aircraft/fit.js,
// so tools/models/check_dims.py can run the same code. Re-exported here for the existing callers.
export { TYPE_MODELS, MODEL_BASE, TYPE_MODEL, stretchFor, seatType, typeForIcao, BIZ_LEN };

const I4 = m4.ident();
const OPEN_PIT = new Set(['b738', 'b788']);   // models whose cockpit windows are openings without panes (js/shaders/aircraft_real.js uOpenPit)
const CAP_FRAC = 0.74;   // js/live/models.js registrationTexture: cap height / row height
// ICAO designator of a TYPES key (reverse of ICAO_TYPES for the brand series lookup, first match)
const TYPE_ICAO = {};
for (const k in TYPE_MODELS) { const t = TYPE_MODELS[k].t; if (t && !TYPE_ICAO[t]) TYPE_ICAO[t] = k; }

// Wing-tip devices (js/aircraft/model.js TIP_SHAPES) of the types whose fit (js/aircraft/fit.js TIP_ADD: A320neo family, 737 MAX) names none, by ICAO designator: a device, or the share of the airframes with
// sharklets, the rest with fences. The shares are counted on photographs of few airframes in Chinese colours [inf]: A321 5 of 7, A320 3 of 6, A319 0 of 1; which airframe has which follows from its number in the simulation, so
// it keeps its wing tips. Here and not in fit.js, because fit.js is part of the key of the stored days. TIP_WING: linear rgb of the wing of the model next to its tip
export const TIP_KIND = { C919: 'c919', A321: 0.72, A320: 0.5, A319: 'fence' }, TIP_WING = { b738: [0.533, 0.533, 0.533], a: [0.206, 0.21, 0.216] };
const share01 = (id) => { let h = 2166136261; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

// Livery: the app hands every aircraft the livery object of its track (js/live/lookup.js liveryForAirline). Until the
// track carries the registration, the aircraft resolves its brand itself from its ICAO address (US N-number) and type
// (lookup.js resolveLivery), so a SkyWest E175 in Alaska colours is painted Alaska. `liv` returns the resolved livery;
// assigning the same track livery again is a no-op. Imported models then wear the baked brand texture for their model and
// type when one exists (js/aircraft/liveries.js), else the neutral atlas recoloured by the livery's colour family.
export class LiveAircraft extends Aircraft {
  get liv() {
    if (this._livR === undefined || this._livRid !== this.id) { this._livR = resolveLivery(this._livIn, this.id, TYPE_ICAO[this.type] || null); this._livRid = this.id; }
    return this._livR;
  }
  set liv(L) { if (L === this._livIn) return; this._livIn = L; this._livR = undefined; }
  constructor(typeKey, modelKey, livery, opts = {}) {
    if (modelKey) seatType(typeKey, modelKey);
    super(typeKey, livery, opts);
    this.icao = opts.icao || TYPE_ICAO[typeKey] || null;   // (what it is; a C919 is drawn as an A320)
    this.modelKey = modelKey; this.model = null; this.lodDist = opts.lodDist ?? 1600; this.farDist = opts.farDist ?? 14000; this.shadowDist = opts.shadowDist ?? 1500;
    this.cabin = 0; this.selected = 0; this._items = null;
    // moving parts (js/aircraft/rig.js): motion: a function that gives the state of the parts for this frame (js/live/traffic.js), or null: rigIn over
    // flaps, spoilers and gear (tests); rigState: what is drawn (fan speed n1 [% per engine], wheelW [rad/s], wheelA [rad], flaps, spoilers, tilt, ...)
    this.motion = null; this.rigIn = null; this.rigState = STILL; this.lift = 0; this.rigOn = false; this.rotorOn = false; this._rigU = {};
    if (modelKey) {
      this.stretch = stretchFor(typeKey, modelKey);
      this.ready = getModel(modelKey, this.stretch).then(m => { this.model = m; this._items = null; }).catch(e => { console.log('model load failed', modelKey, e.message); });
    } else this.ready = Promise.resolve();
    this.livTex = null; this._livTexKey = null; this._livNear = null; this._livSharp = null; this._livWait = false;
  }
  // brand livery texture for the loaded model (fetched once per brand x model x type group, shared)
  updateLiveryTexture() {
    const M = this.model; if (!M || !M.draws.some(d => d.atlas)) return;
    const L = this.liv, R = liverySteps(), K = M.layout || this.modelKey;   // (K: the layout of the texture)
    // the brand's bake for this type, else the neutral skin of this type (its own cabin windows; brand colours by zone)
    const find = (res) => (L && L.brand ? liveryTextureFor(L.brand, K, this.type, res) : null) || neutralTextureFor(K, this.type, res);
    const f = find(R.far);
    const key = f ? f.url : null;
    const again = key === this._livTexKey; if (again && !this.liveryDue()) return;     // (again: the load failed; the aircraft keeps its look until the texture is there)
    this._livTexKey = key; this.livTex = null; this._livNeutral = !!(f && f.neutral); this._items = null; this._livFailed = again; this._livRetry = null; this._livSharp = null; this._livWait = false;
    { const n = f && R.near ? find(R.near) : null; this._livNear = n && n.url !== key ? n.url : null; this._livPxm = f ? f.pxm / 4 : 7; }   // the sharp one; texels per metre of the small one
    // the model's own atlas carries the cabin windows of the model's own type: on a type with other fuselage plugs or
    // another window row (737-700 / -900 / MAX on the 737-800 model, 787-9 / -10, A321neo, ...) it would show that row
    // squeezed or stretched by the plugs, so such an aircraft is drawn as the procedural airframe until its texture is in
    this._ownAtlasWrong = !!neutralTextureFor(K, this.type);
    this._frame = liveryFrame(f ? f.key : null, K);
    if (!f) return;
    getLiveryTexture(f.url).then(t => { if (this._livTexKey === key) { this.livTex = t; this._livFailed = false; this._items = null; } })
      .catch(() => { if (this._livTexKey === key) { this._livFailed = true; this._livRetry = retryLater(); this._items = null; } });
  }
  // the sharp texture while the small one is coarser than the picture (or the aircraft is selected); asked for before every draw, because it may
  // have been given up for a nearer aircraft (js/live/models.js sharpLivery)
  sharpenLivery(d) {
    if (!this._livNear) return;
    const want = this.selected || SHARP.pxm > d * this._livPxm * (this._livSharp ? 0.7 : 0.9), t = want ? sharpLivery(this._livNear, this.selected ? 0 : Math.max(1, d)) : null;
    this._livWait = t === undefined; if ((t || null) !== this._livSharp) { this._livSharp = t || null; this._items = null; }
    skinOf(this, d);                                   // (and the close-range skin, js/live/skin.js)
  }
  /** the texture could not be had and may be asked for again (js/live/models.js retryLater) */
  liveryDue() { return !!(this._livFailed && this._livRetry && this._livRetry()); }
  // true while the brand / neutral texture of a type whose own atlas is wrong for it is still loading
  liverySharpPending() { return this._livWait || !!this._skinWait || !!this._liftWait; }
  liveryPending() { return !!(this._livTexKey && !this.livTex && !this._livFailed && this._ownAtlasWrong); }
  // the loaded texture is a type's neutral skin (no brand): shaders keep the zone recolouring (uLivTex 0). Public alias of
  // _livNeutral for js/three/aircraft.js (engine_exports.md §3, close-out round 3 aircraft-10)
  get livNeutral() { return this._livNeutral; }
  /** its wing-tip device: a key of js/aircraft/model.js TIP_SHAPES or null; on phones (the low tier) only where the fit asks for one, so that nothing is drawn there that was not before */
  tipKind() {
    const f = this.T.fit && this.T.fit.tipAdd; if (f) return f; if (SHARP.budget < 100e6 || !/^a3(19|20|21)$/.test(this.modelKey || '')) return null;
    if (this._tipK === undefined) { const k = TIP_KIND[this.icao] ?? null; this._tipK = typeof k === 'number' ? (share01(this.id) < k ? 'sharklet' : 'fence') : k; } return this._tipK;
  }
  // the per-frame level-of-detail decision of items() (close-out round 3, aircraft-10: js/three/aircraft.js re-derived it):
  // { d, draw: 'none' | 'body' | 'proc' | 'real', shadow, tip, gear } - 'none' beyond farDist (or hidden), 'real' the
  // imported model within lodDist once its livery texture is in, 'proc' the full procedural airframe (no imported model
  // for the type within lodDist, or the livery pending), 'body' the distant procedural body; tip: the procedural wing-tip
  // device with the real model; gear: the procedural gear struts under a gear-less real model. Updates the livery texture
  // request within lodDist, as items() always did.
  lodState(camPos) {
    this._skinWait = this._liftWait = false; this._cp = camPos;         // (_cp: for js/live/flightdeck.js; sharpenLivery and liftShow ask again)
    const d = camPos ? Math.hypot(camPos[0] - this.pos[0], camPos[1] - this.pos[1], camPos[2] - this.pos[2]) : 0;
    const shadow = d < this.shadowDist, M = this.model;
    if (!this.visible || d > this.farDist) return { d, draw: 'none', shadow, tip: false, gear: false };
    if (M && d <= this.lodDist) { this.updateLiveryTexture(); this.sharpenLivery(d); } else if (this._livSharp) { this._livSharp = null; this._livWait = false; this._items = null; }
    let draw;
    if (M && d <= this.lodDist && this.liveryPending()) draw = 'proc';
    else if (!M || d > this.lodDist) draw = (!M && d < this.lodDist && !this.modelKey) ? 'proc' : 'body';
    else draw = 'real';
    const real = draw === 'real';
    return { d, draw, shadow, tip: real && !!(M.tip && this.tipKind()), gear: real && this.gear > 0.001 && !!this.M.gear.length && !M.dims.hasGear };
  }
  // model -> aircraft-local matrix: uniform scale, the model's nose at T.xMain ahead of the main gear, seated on its own gear
  // (lowest point on the ground) or at T.Hc; models on their own gear are pitched nose-down about the main-gear contact
  // (js/aircraft/fit.js T.fit.pitch: both gear units touch). The pitch is a rotation of the matrix, not of the vertices, so
  // the model-space positions js/shaders/aircraft_real.js reads (belly line, registration decal) stay in the body frame.
  placement() {
    if (this._plc && this._plcModel === this.model && this._plcFit === this.T.fit) return this._plc;
    const T = this.T, d = this.model.dims; const s = T.L / d.L;   // d.L includes the fuselage plugs: s = T.fit.s
    const y = d.hasGear ? -d.low * s : T.Hc;
    let P = m4.mul(m4.translate(T.xMain, y, 0), m4.scale(s, s, s));
    const p = d.hasGear && T.fit && T.fit.model === this.modelKey ? T.fit.pitch : null;
    if (p && p.a) P = m4.mul(P, m4.mul(m4.translate(p.x0, p.y0, 0), m4.mul(m4.rotZ(-p.a), m4.translate(-p.x0, -p.y0, 0))));
    this._plc = P; this._plcModel = this.model; this._plcFit = T.fit;
    return P;
  }
  /** its engine (js/aircraft/rig.js engineOf): by type and airline; on phones (the low tier) null: every aircraft of a model shares one fan, as before */
  engine() { if (SHARP.budget < 100e6) return null; const L = this.liv, k = (L && L.airline) || ''; if (this._engK !== k) { this._engK = k; this._eng = engineOf(this.icao, k); } return this._eng; }
  /** the state of the moving parts for an aircraft d metres from the camera; small on the screen: they stay as modelled */
  rigStep(d) {
    const R = this.model && this.model.rig, k = SHARP.pxm / Math.max(1, d); this.rigOn = !!R && RIG.on && 1.5 * k >= RIG.partPx; this.rotorOn = this.rigOn && !!RIG.rotor && 1.3 * k >= RIG.rotorPx && R.wheels.length + R.fans.length > 0;
    // close-up detail (js/aircraft/detail_77w.js): the second range of triangles of every draw, and the same for the shadows; a little hysteresis, so that nothing flickers at the limit
    const near = !!(this.rotorOn && this.model.detail && DETAIL.on && (this.selected || k >= DETAIL.px * (this.detailOn ? 0.85 : 1))); if (near !== !!this.detailOn) { this.detailOn = near; this._items = null; } if (this.model && this.model.detail) this.model.all = near ? this.model.allNear : this.model.allFar;
    if (RIG.deck) RIG.deck.step(this);   // (the flight deck behind clear glass: js/live/flightdeck.js)
    if (!this.rigOn) { this.liftShow(false); this.rigState = STILL; this.lift = 0; return 0; }
    if (this._rigFor !== this.model) { this._rigFor = this.model; this._rigG = rigGeom(R, this.placement(), this.type); }
    let s = this.motion ? this.motion(this._rigG) : { ...STILL, flaps: this.flaps, spoilers: this.spoilers, gear: this.gear, ...this.rigIn }; const o = typeof RIG.override === 'function' ? RIG.override(s, this) : RIG.override; if (o) s = { ...s, ...o };
    this.liftShow(s.flaps > 0.0005 || s.spoilers > 0.0005); this.rigState = s; this.lift = s.lift || 0; return s.n1.reduce((a, x, i) => a + x * (3.1 + i) + (s.fanA[i] || 0) * (5.3 + i), 0) + s.wheelA * 7.7 + s.wheelW * 0.013 + s.noseA * 1.9 + s.noseW * 0.017 + s.flaps * 11 + s.spoilers * 13 + s.steer * 17 + s.tilt * 19 + s.oleo * 23 + s.noseOleo * 29 + s.elev * 31 + s.rud * 37 + s.ail * 41 + (s.load ?? 0) * 43 + (s.noseLoad ?? 0) * 47 + (s.rev ?? 0) * 53 + RIG.exposure();   // (changes when anything does)
  }
  /** the mesh with the cut wing (js/live/models.js liftOf) while flaps or spoilers are out: with all of them in, it looks as the model itself, which has half the triangles */
  liftShow(out) {
    const M = this.model; if (!M || !(M.lifted || M.liftSrc)) return; const on = !!(out && liftOf(M)); this._liftWait = !!(out && !M.lifted && M.liftWait);
    if (on !== !!this.liftOn) { this.liftOn = on; this._items = null; } if (M.lifted) M.all = on ? M.lifted.all : M.allFar;
  }
  matrix() { const M = super.matrix(); if (this.lift) M[13] += this.lift; return M; }   // (on extended legs the body stands higher: rigState.lift)
  realUniforms(U) {
    const L = this.liv, T = this.T, d = this.model.dims; const s = T.L / d.L; const C = linearLivery(L);
    U.uLivTop = C.top; U.uLivBelly = C.belly; U.uLivTail = C.tail; U.uLivTail2 = C.tail2; U.uLivEngine = C.eng; U.uLivStripe = C.stripe;
    U.uBellyLine = (L.bellyLine * T.R / 1.98) / s; U.uTailStyle = L.tailStyle; U.uDirt = this.dirt;
    U.uNoCabin = (this.freighter() || this.T.uniform) ? 1 : 0;   // generic business jet: no CRJ window row
    this.regUniforms(U, L);
    U.uFus = [d.R, d.Rz, d.tailX, d.L];
    const cockX = Math.max(2.5, (T.win && T.win[0] ? T.win[0].x0 - 0.45 : 0.12 * T.L)) / s;
    U.uFusB = [d.crown, d.belly, cockX, this.cabin]; U.uOpenPit = OPEN_PIT.has(this.model.key) ? 1 : 0;
    { const g = this.model.logo, on = g && this.lightsOn.logo ? 1 : 0; U.uLogo = g ? [...g.p, on] : [0, 0, 0, 0]; U.uLogoA = g ? g.aim : [0, 0]; }   // (lamps on the tailplane: js/env/aircraft_lights.js LOGO)
    U.uLights = [this.lightsOn.landing ? 1 : 0, this.lightsOn.landing || this.lightsOn.taxi ? 1 : 0]; U.uGearUp = this.gear <= 0.001 ? (this.model.rig && this.model.rig.wells ? 2 : 1) : 0; U.uSel = this.selected;
    // own-gear retraction (js/live/models.js gearRig): swing of the legs and opening of the belly doors by js/aircraft/rig.js
    // gearCycle, eased like a hydraulic actuator's start / stop; the pivots of the legs in model units
    const gr = this.model.gearRig, gc = gearCycle(gr ? this.gear : 1);
    U.uGearT = gc.leg; U.uGearDoor = gc.door; U.uGearRig = gr ? gr.slice(0, 4) : [0, 0, 0, 0]; U.uGearB = gr ? gr.slice(4, 8) : [0, 0, 0, 0];
    U.uRigOn = this.rigOn ? 1 : 0; if (this.detailOn) U.uGearUp = 0;   // (the detail has bays with doors: the folded legs lie in them, and the door on the leg closes the wing)
    if (this.rigOn) { const R = this.model.rig; rigPose(R, this.rigState, { gt: U.uGearT, gearRig: gr, up: this.gear <= 0.001, rotor: this.rotorOn, scale: this._rigG.s, rpm: this._rigG.rpm, blades: this.engine() ? this.engine().blades : 0 }, this._rigU); U.uPart = this._rigU.part; U.uFlex = R.flex; }
    return U;
  }
  // freighter (lookup.js isFreighter): cargo brand, all-cargo operator, cargo-only type of the operator, or the database
  // description (the track's, read through the debug hook until js/live/traffic.js hands it over: docs/requests/liveries_brand.md)
  freighter() {
    const L = this.liv; if (this._frL === L && this._frDesc) return this._fr;
    let desc = null;
    try { const tr = typeof window !== 'undefined' && window.SHA && window.SHA.traffic && window.SHA.traffic.tracks.get(this.id); if (tr && tr.info) desc = tr.info.desc || tr.info.dbDesc || null; } catch (e) { }
    this._frL = L; this._frDesc = !!desc;
    return (this._fr = isFreighter({ airline: L && L.airline, icaoType: TYPE_ICAO[this.type] || null, desc, brandCargo: brandIsCargo(L && L.brand) }));
  }
  // the registration this aircraft carries: the resolved livery's (feed / ICAO-address decode), else the track's own
  // (js/live/traffic.js keeps it in tr.info.reg but does not hand it to the livery yet: docs/requests/liveries_brand.md)
  registration() {
    const L = this.liv; if (L && L.reg) return L.reg;
    try { const tr = typeof window !== 'undefined' && window.SHA && window.SHA.traffic && window.SHA.traffic.tracks.get(this.id); if (tr && tr.info && tr.info.reg) return String(tr.info.reg).toUpperCase(); } catch (e) { }
    return null;
  }
  // registration decal on the aft fuselage (js/shaders/aircraft_real.js uReg*): station, height and size from the brand's
  // measured placement (manifest brands.<code>.reg, tools/liveries/liveries.py REG), in the design frame of the airframe
  // the texture was baked for (manifest frames; model units of the stretched model)
  regUniforms(U, L) {
    const reg = this.registration(); const B = (L && L.brand && LIVERY_BRANDS[L.brand]) || LIVERY_BRANDS._N || {};
    if (this._frame === undefined) this._frame = liveryFrame(null, this.modelKey);
    const P = B.reg; const F = this._frame;
    const key = reg + '|' + (L && L.brand) + '|' + (F ? F.name : '-');
    if (key === U._regKey) return;
    U._regKey = key; U.uRegOn = 0;
    if (!reg || !P || !F || this.uNoReg) return;
    const tex = registrationTexture(reg, P.flag || null, !!P.flag_first); if (!tex) return;
    const h = P.h * F.H / CAP_FRAC;                              // row height (letters are CAP_FRAC of the row)
    U.uRegTex = tex; U.uReg = [P.sn * F.L, h * tex.aspect, F.winY + P.dy * F.H, h]; U.uRegOn = 1;
  }
  // exterior lights at the real model's wing tips / tail / crown once it is loaded (procedural positions until then)
  lightSprites(t) {
    const A = this.model && this.model.anchors;
    if (!A) return super.lightSprites(t);
    if (!this._lt || this._ltModel !== this.model) {
      const P = this.placement(); const X = (p, dx = 0, dy = 0, dz = 0) => p ? m4.xform(P, [p[0] + dx, p[1] + dy, p[2] + dz]) : null;
      const base = this.M.A.lights; const s = this.T.L / this.model.dims.L;
      this._lt = { ...base, navL: X(A.navL, -0.15 / s, 0, -0.1 / s), navR: X(A.navR, -0.15 / s, 0, 0.1 / s), strobeL: X(A.navL, -0.6 / s, 0, 0), strobeR: X(A.navR, -0.6 / s, 0, 0),
        tail: X(A.tail, -0.15 / s) || base.tail, beaconTop: X(A.beaconTop) || base.beaconTop, beaconBot: X(A.beaconBot) || base.beaconBot }; const D = this.model.detail && this.model.rig.lamps; if (D) Object.assign(this._lt, { beaconTop: X(D.beaconTop), beaconBot: X(D.beaconBot), landR: X(D.land), landL: X([D.land[0], D.land[1], -D.land[2]]), taxi: X(D.taxi) });   // (where the lamps of the detail are)
      this._ltModel = this.model;
    }
    const saved = this.M.A.lights; this.M.A.lights = this._lt;
    try { return super.lightSprites(t); } finally { this.M.A.lights = saved; }
  }
  // cached per livery object (js/live/app.js clears `_pu` when it re-assigns the track livery; the resolved livery decides)
  procUniforms() {
    if (!this._puc || this._puLiv !== this.liv) { this._puc = super.uniforms(); this._puLiv = this.liv; }
    return this._puc;
  }
  uniforms() { return this.procUniforms(); }
  // items(camPos): real model near, procedural body at mid range, nothing far away (label/lights only)
  items(camPos) {
    if (!this.visible) return [];
    const S = this.lodState(camPos);                   // (the decision js/three/aircraft.js reads too)
    if (S.draw === 'real') this.rigStep(S.d); else { this.lift = 0; this.rigOn = this.rotorOn = false; }
    if (S.draw === 'none') { this.nextPrev = {}; return []; }
    const W = this.matrix();
    const bbR = this.T.L * 0.6;
    const bbox = [this.pos[0] - bbR, this.pos[1] - 5, this.pos[2] - bbR, this.pos[0] + bbR, this.pos[1] + this.T.L * 0.35, this.pos[2] + bbR];
    const shadow = S.shadow;
    const M = this.model;
    this.nextPrev = {};
    if (S.draw === 'proc') return super.items();      // full procedural airframe (no imported model / livery pending)
    if (S.draw === 'body') {
      const prevModel = this.prev.body || W; this.nextPrev.body = W; // distant: body only (one draw)
      if (!this._bodyItem) this._bodyItem = { mesh: this.M.body, prog: 'aircraft', uniforms: null, noCull: true };
      return [Object.assign(this._bodyItem, { model: W, prevModel, uniforms: this.procUniforms(), bbox, castShadow: shadow })];
    }
    const model = m4.mul(W, this.placement());
    const prevModel = this.prev.real || model; this.nextPrev.real = model;
    if (!this._items) {
      this._U = {};
      this._items = (this.liftOn ? M.lifted : M).draws.map(dr => ({ mesh: this.deckOn ? dr.pit : this.detailOn ? dr.near : dr.sub, prog: 'acr', noCull: true,
        uniforms: Object.assign(Object.create(this._U), dr.U, dr.atlas && (this._livSharp || this.livTex) ? { uAlbedo: this._livSharp || this.livTex, uLivTex: this._livNeutral ? 0 : 1 } : null) }));
    }
    this.realUniforms(this._U); skinOn(this, this._U);
    const out = [];
    for (const it of this._items) { it.model = model; it.prevModel = prevModel; it.bbox = bbox; it.castShadow = shadow; out.push(it); }
    // the turning wheels and fans (one draw; js/aircraft/detail_rotor.js ROTOR_VS)
    if (this.rotorOn) {
      const Q = rotorOf(M, this.engine()), P = this._rigU; if (!this._rotU || this._rotU.uFanMap !== Q.map) this._rotU = { uFanMap: Q.map, uGroup: P.group, uSpin: P.spin, uDirt: this.dirt, ...RIG.flood };
      const near = this.detailOn && Q.fan; out.push({ mesh: near ? Q.wheels : Q.mesh, prog: 'rotor', model, prevModel, uniforms: this._rotU, bbox, castShadow: shadow, noCull: true });
      if (near) out.push({ mesh: Q.fan, prog: 'fan', model, prevModel, uniforms: this._fanU ||= { uFanForm: Q.form, uGroup: P.group, uSpin: P.spin, ...RIG.flood }, bbox, castShadow: shadow, noCull: true });
    }
    if (this.deckOn) RIG.deck.items(this, out, model, prevModel, shadow);
    // procedural wing-tip device (sharklets, fences, the C919's raised tip, 737 MAX split tips) at the model's own wing tip
    if (S.tip) {
      const tk = this.tipKind(), fine = SHARP.budget >= 200e6, tc = linearLivery(this.liv).tip, mark = TIP_MARKS[this.liv && this.liv.brand] || null, k = tk + (fine ? '+' : '') + (tc ? tc.join() : '') + (mark ? this.liv.brand : ''), tips = M._tips || (M._tips = new Map());   // (one mesh per device and colour; without a colour of its own it takes the fin's)
      if (!tips.has(k)) tips.set(k, new Mesh(tipDeviceData(tk, M.tip, this.T.wing.tipH || 2.4, 1 / (this.T.L / M.dims.L), fine, tc, TIP_WING[this.modelKey] || TIP_WING.a, mark)));
      const prevT = this.prev.tip || model; this.nextPrev.tip = model;
      out.push({ mesh: tips.get(k), prog: 'aircraft', model, prevModel: prevT, uniforms: this.procUniforms(), bbox, castShadow: shadow, noCull: true });
    }
    // procedural landing gear under the gear-less airframes
    if (S.gear) {
      const GU = this.procUniforms();
      this.M.gear.forEach((g, i) => {
        const key = 'g' + i;
        const gm = m4.mul(W, rotAxisAboutLocal(g.axis, g.angle * (1 - this.gear), g.pivot));
        const pm = this.prev[key] || gm; this.nextPrev[key] = gm;
        out.push({ mesh: g.mesh, prog: 'aircraft', model: gm, prevModel: pm, uniforms: GU, bbox, castShadow: shadow, noCull: true });
      });
    }
    return out;
  }
}

function rotAxisAboutLocal(axis, angle, pivot) {
  const l = Math.hypot(axis[0], axis[1], axis[2]); const x = axis[0] / l, y = axis[1] / l, z = axis[2] / l;
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  const R = new Float32Array([t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1]);
  return m4.mul(m4.translate(pivot[0], pivot[1], pivot[2]), m4.mul(R, m4.translate(-pivot[0], -pivot[1], -pivot[2])));
}
export { I4 };
