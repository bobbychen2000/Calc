// Aircraft that renders an imported artist-built model (with procedural landing gear where the model has none),
// falling back to the procedural airframe while the model loads or when far away.
import { m4 } from '../math.js';
import { Mesh } from '../gl.js';
import { tipDeviceData, TIP_WING } from '../aircraft/model.js';
import { Aircraft, linearLivery, gearPartMatrix, gearPartShown } from '../aircraft/fleet.js';
import { BONES, bonePalette } from '../aircraft/gearrig.js';
import { TYPES } from '../aircraft/types.js';
import { getModel, getLiveryTexture, registrationTexture, FLEET_W, FLEET_CAP } from './models.js';
import { resolveLivery, isFreighter } from './lookup.js';
import { liveryTextureFor, neutralTextureFor, brandIsCargo, liveryFrame, regPlace, fleetNumber } from '../aircraft/liveries.js';
import { TYPE_MODELS, MODEL_BASE, TYPE_MODEL, stretchFor, seatType, typeForIcao, BIZ_LEN } from '../aircraft/fit.js';

// The ICAO designator -> (airframe, model) mapping and the fit of each model to the published dimensions of its type
// (scale, fuselage plugs, wing span, fin height, seating, the door the jet bridge docks to) live in js/aircraft/fit.js,
// so tools/models/check_dims.py can run the same code. Re-exported here for the existing callers.
export { TYPE_MODELS, MODEL_BASE, TYPE_MODEL, stretchFor, seatType, typeForIcao, BIZ_LEN };

const I4 = m4.ident();
const CAP_FRAC = 0.74;   // js/live/models.js registrationTexture: cap height / row height
// ICAO designator of a TYPES key (reverse of ICAO_TYPES for the brand series lookup, first match)
const TYPE_ICAO = {};
for (const k in TYPE_MODELS) { const t = TYPE_MODELS[k].t; if (t && !TYPE_ICAO[t]) TYPE_ICAO[t] = k; }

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
    this.modelKey = modelKey; this.model = null; this.lodDist = opts.lodDist ?? 1600; this.farDist = opts.farDist ?? 14000; this.shadowDist = opts.shadowDist ?? 1500;
    this.cabin = 0; this.selected = 0; this._items = null;
    if (modelKey) {
      this.stretch = stretchFor(typeKey, modelKey);
      this.ready = getModel(modelKey, this.stretch).then(m => { this.model = m; this._items = null; }).catch(e => { console.log('model load failed', modelKey, e.message); });
    } else this.ready = Promise.resolve();
    this.livTex = null; this._livTexKey = null;
  }
  // brand livery texture for the loaded model (fetched once per brand x model x type group, shared)
  updateLiveryTexture() {
    const M = this.model; if (!M || !M.draws.some(d => d.atlas)) return;
    const L = this.liv;
    // the brand's bake for this type, else the neutral skin of this type (its own cabin windows; brand colours by zone)
    const f = (L && L.brand ? liveryTextureFor(L.brand, this.modelKey, this.type) : null) || neutralTextureFor(this.modelKey, this.type);
    const key = f ? f.url : null;
    if (key === this._livTexKey) return;
    this._livTexKey = key; this.livTex = null; this._livNeutral = !!(f && f.neutral); this._items = null; this._livFailed = false;
    // the model's own atlas carries the cabin windows of the model's own type: on a type with other fuselage plugs or
    // another window row (737-700 / -900 / MAX on the 737-800 model, 787-9 / -10, A321neo, ...) it would show that row
    // squeezed or stretched by the plugs, so such an aircraft is drawn as the procedural airframe until its texture is in
    this._ownAtlasWrong = !!neutralTextureFor(this.modelKey, this.type);
    this._frame = liveryFrame(f ? f.key : null, this.modelKey);
    if (!f) return;
    getLiveryTexture(f.url).then(t => { if (this._livTexKey === key) { this.livTex = t; this._items = null; } })
      .catch(() => { if (this._livTexKey === key) { this._livFailed = true; this._items = null; } });
  }
  // true while the brand / neutral texture of a type whose own atlas is wrong for it is still loading
  liveryPending() { return !!(this._livTexKey && !this.livTex && !this._livFailed && this._ownAtlasWrong); }
  // the loaded texture is a type's neutral skin (no brand): shaders keep the zone recolouring (uLivTex 0). Public alias of
  // _livNeutral for js/three/aircraft.js (engine_exports.md §3, close-out round 3 aircraft-10)
  get livNeutral() { return this._livNeutral; }
  // the per-frame level-of-detail decision of items() (close-out round 3, aircraft-10: js/three/aircraft.js re-derived it):
  // { d, draw: 'none' | 'body' | 'proc' | 'real', shadow, tip, gear } - 'none' beyond farDist (or hidden), 'real' the
  // imported model within lodDist once its livery texture is in, 'proc' the full procedural airframe (no imported model
  // for the type within lodDist, or the livery pending), 'body' the distant procedural body; tip: the procedural wing-tip
  // device with the real model; gear: the procedural gear struts under a gear-less real model. Updates the livery texture
  // request within lodDist, as items() always did.
  lodState(camPos) {
    const d = camPos ? Math.hypot(camPos[0] - this.pos[0], camPos[1] - this.pos[1], camPos[2] - this.pos[2]) : 0;
    const shadow = d < this.shadowDist, M = this.model;
    if (!this.visible || d > this.farDist) return { d, draw: 'none', shadow, tip: false, gear: false };
    if (M && d <= this.lodDist) this.updateLiveryTexture();
    let draw;
    if (M && d <= this.lodDist && this.liveryPending()) draw = 'proc';
    else if (!M || d > this.lodDist) draw = (!M && d < this.lodDist && !this.modelKey) ? 'proc' : 'body';
    else draw = 'real';
    const real = draw === 'real';
    return { d, draw, shadow, tip: real && !!(this.T.fit && this.T.fit.tipAdd && M.tip), gear: real && this.gear > 0.001 && !!this.M.gear.length && !M.dims.hasGear };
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
  realUniforms(U) {
    const L = this.liv, T = this.T, d = this.model.dims; const s = T.L / d.L; const C = linearLivery(L);
    U.uLivTop = C.top; U.uLivBelly = C.belly; U.uLivTail = C.tail; U.uLivTail2 = C.tail2; U.uLivEngine = C.eng; U.uLivStripe = C.stripe;
    U.uBellyLine = (L.bellyLine * T.R / 1.98) / s; U.uTailStyle = L.tailStyle; U.uDirt = this.dirt;
    U.uNoCabin = (this.freighter() || this.T.uniform) ? 1 : 0;   // generic business jet: no CRJ window row
    this.regUniforms(U, L);
    U.uFus = [d.R, d.Rz, d.tailX, d.L];
    const cockX = Math.max(2.5, (T.win && T.win[0] ? T.win[0].x0 - 0.45 : 0.12 * T.L)) / s;
    U.uFusB = [d.crown, d.belly, cockX, this.cabin];
    U.uLights = (this.lightsOn.landing || this.lightsOn.taxi) ? 1 : 0; U.uGearUp = this.gear <= 0.001 ? 1 : 0; U.uSel = this.selected;
    // landing gear and belly doors: the matrices of their moving parts (null = as built)
    const pal = this.gearPalette(); U.gearPal = pal; U.uGearOn = pal ? 1 : 0; U.uGearM = pal || GEAR_IDLE;
    // high-lift devices and ground spoilers of the model's own wing (js/aircraft/highlift.js): 0 = clean, 1 = full travel
    U.uFlaps = this.model.flapRig ? Math.min(1, Math.max(0, this.flaps || 0)) : 0; U.uSpoil = this.model.flapRig ? Math.min(1, Math.max(0, this.spoilers || 0)) : 0;
    return U;
  }
  legFrame() { return this.model && this.model.gearBones && this.model.gearBones.rig.main.length ? this.placement() : null; }
  // the moving parts of the model's own gear and of its belly doors (js/aircraft/gearrig.js) in model units, null = as built
  gearPalette() {
    const G = this.model && this.model.gearBones, st = this.gearState(); if (!G || !st.moving) return null;
    if (st.k <= 0.001) return (G.up ||= bonePalette(G, st));                                    // all aircraft of a type fly with the same one
    if (this._palSt !== st || this._palG !== G) { this._palSt = st; this._palG = G; this._pal = bonePalette(G, st, this._pal); }
    return this._pal;
  }
  // freighter (lookup.js isFreighter): cargo brand, all-cargo operator, cargo-only type of the operator, or the database
  // description (the track's, read through the debug hook until js/live/traffic.js hands it over: docs/requests/liveries_brand.md)
  freighter() {
    const L = this.liv; if (this._frL === L && this._frDesc) return this._fr;
    let desc = null;
    try { const tr = typeof window !== 'undefined' && window.SFO && window.SFO.traffic && window.SFO.traffic.tracks.get(this.id); if (tr && tr.info) desc = tr.info.desc || tr.info.dbDesc || null; } catch (e) { }
    this._frL = L; this._frDesc = !!desc;
    return (this._fr = isFreighter({ airline: L && L.airline, icaoType: TYPE_ICAO[this.type] || null, desc, brandCargo: brandIsCargo(L && L.brand) }));
  }
  // the registration this aircraft carries: the resolved livery's (feed / ICAO-address decode), else the track's own
  // (js/live/traffic.js keeps it in tr.info.reg but does not hand it to the livery yet: docs/requests/liveries_brand.md)
  registration() {
    const L = this.liv; if (L && L.reg) return L.reg;
    try { const tr = typeof window !== 'undefined' && window.SFO && window.SFO.traffic && window.SFO.traffic.tracks.get(this.id); if (tr && tr.info && tr.info.reg) return String(tr.info.reg).toUpperCase(); } catch (e) { }
    return null;
  }
  // registration decal on the aft fuselage (js/shaders/aircraft_real.js uReg*): station, height and size from the brand's
  // measured placement (manifest brands.<code>.reg, tools/liveries/liveries.py REG), in the design frame of the airframe
  // the texture was baked for (manifest frames; model units of the stretched model)
  regUniforms(U, L) {
    const reg = this.registration();
    if (this._frame === undefined) this._frame = liveryFrame(null, this.modelKey);
    const P = regPlace(L && L.brand, this.type); const F = this._frame;
    const key = reg + '|' + (L && L.brand) + '|' + this.type + '|' + (F ? F.name : '-');
    if (key === U._regKey) return;
    U._regKey = key; U.uRegOn = 0; U.uReg2 = [0, 0, 0, 0]; U.uRegMain = 1;
    if (!reg || !P || !F || this.uNoReg) return;
    const no = fleetNumber(P, reg); const tex = registrationTexture(reg, P.flag || null, !!P.flag_first, P.ink, no, P.style); if (!tex) return;
    const h = P.h * F.H / CAP_FRAC;                              // row height (letters are CAP_FRAC of the row)
    U.uRegTex = tex; U.uReg = [P.sn * F.L, h * tex.aspect, F.winY + P.dy * F.H, h]; U.uRegOn = 1; U.uRegMain = tex.main;
    if (no) { const h2 = P.fleet.h * F.H / FLEET_CAP; U.uReg2 = [P.fleet.sn * F.L - FLEET_W * h2 / 2, FLEET_W * h2, F.winY + P.fleet.dy * F.H, h2]; }
  }
  // exterior lights at the real model's wing tips / tail / crown once it is loaded (procedural positions until then)
  lightSprites(t) {
    const A = this.model && this.model.anchors;
    if (!A) return super.lightSprites(t);
    if (!this._lt || this._ltModel !== this.model) {
      const P = this.placement(); const X = (p, dx = 0, dy = 0, dz = 0) => p ? m4.xform(P, [p[0] + dx, p[1] + dy, p[2] + dz]) : null;
      const base = this.M.A.lights; const s = this.T.L / this.model.dims.L;
      this._lt = { ...base, navL: X(A.navL, -0.15 / s, 0, -0.1 / s), navR: X(A.navR, -0.15 / s, 0, 0.1 / s), strobeL: X(A.navL, -0.6 / s, 0, 0), strobeR: X(A.navR, -0.6 / s, 0, 0),
        tail: X(A.tail, -0.15 / s) || base.tail, beaconTop: X(A.beaconTop) || base.beaconTop, beaconBot: X(A.beaconBot) || base.beaconBot,
        landL: X(A.landL) || base.landL, landR: X(A.landR) || base.landR, landL2: X(A.landL2), landR2: X(A.landR2) };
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
      this._items = M.draws.map(dr => ({ mesh: dr.sub, prog: 'acr', noCull: true,
        uniforms: Object.assign(Object.create(this._U), dr.U, dr.atlas && this.livTex ? { uAlbedo: this.livTex, uLivTex: this._livNeutral ? 0 : 1 } : null) }));
    }
    this.realUniforms(this._U);
    const out = [];
    for (const it of this._items) { it.model = model; it.prevModel = prevModel; it.bbox = bbox; it.castShadow = shadow; out.push(it); }
    // procedural wing-tip device (A320neo sharklets, 737 MAX split tips) at the model's own wing tip
    const tk = this.T.fit && this.T.fit.tipAdd;
    if (S.tip) {
      if (!M._tipMesh || M._tipKind !== tk) { M._tipMesh = new Mesh(tipDeviceData(tk, M.tip, this.T.wing.tipH || 2.4, 1 / (this.T.L / M.dims.L), true, TIP_WING[M.key] || TIP_WING.a)); M._tipKind = tk; }
      const prevT = this.prev.tip || model; this.nextPrev.tip = model;
      out.push({ mesh: M._tipMesh, prog: 'aircraft', model, prevModel: prevT, uniforms: this.procUniforms(), bbox, castShadow: shadow, noCull: true });
    }
    // procedural landing gear under the gear-less airframes
    if (S.gear) {
      const GU = this.procUniforms();
      this.M.gear.forEach((g, i) => {
        if (!gearPartShown(g, this)) return;
        const key = 'g' + i;
        const gm = m4.mul(W, gearPartMatrix(g, this));
        const pm = this.prev[key] || gm; this.nextPrev[key] = gm;
        out.push({ mesh: g.mesh, prog: 'aircraft', model: gm, prevModel: pm, uniforms: GU, bbox, castShadow: shadow, noCull: true });
      });
    }
    return out;
  }
}

const GEAR_IDLE = new Float32Array(BONES * 12);
export { I4 };
