// Detailed-model registry (hwd3d Phase 3, M2; new file): ICAO type designator -> glTF model + metadata, loaded once per
// type and shared by every aircraft of that type. Types without a model fall back to the GA placeholder
// (js/aircraft/placeholder.js). Provenance of every file: js/aircraft/models/SOURCES.json.
//
//   MODELS {PC12, SF50}: { url, meta, exclude, note, groundGl, lightAnchors, frame, deck: { xAft, ramp, rampNote, veilWs, veilNote, src } (OD4 iteration 5:
//        the flight-deck region, js/aircraft/detailed.js; iteration 6: its per-type ramp, a windshield veil of its own) }
//   hasModel(type) -> bool
//   loadModel(type, { fetchFn, keepCpu, tables = true }) -> Promise<AircraftModel>   (js/aircraft/glb.js convertGLB + lampTables, OD4 iteration 6;
//        cached per type). The promise is kept when the model is FINISHED, its lamp tables included: the films (js/video/director.js) and
//        the stills wait for it. tables: false gives the promise of the same model as soon as it can be drawn (R-001); a lamp without its
//        table has the depth test alone and goes over to the table when that is there (js/aircraft/detailed.js lampShare)
//   createAircraft(T, opts) -> DetailedAircraft (type has a model) | GaAircraft     T = dims record (T.type = ICAO type)
//        opts as DetailedAircraft (R, id, colour, lodDist, shadowDist); the detailed drawable shows the placeholder until
//        its model can be drawn (tables: false) and keeps it if the load fails
//   withModelFrame(T) -> T'   the dims record (js/aircraft/ga_dims.js gaDims) with the layout fields the traffic engine and
//        the ground physics use (xMain, xNose, track, L, span, H) replaced by the detailed model's MEASURED frame, so the
//        body that js/live/ground.js separates and the antenna -> main-gear offset of js/live/traffic.js match the drawn
//        model (fix round 1 of Phase 3a: gaDims places the gear by a class rule, e.g. SF50 nose 0.69 m, wheelbase 0.72 m and
//        track 0.23 m off the model). Synchronous (the frame is a constant here, re-measured and compared with the GLB by
//        tools/models/test_models.mjs); T is returned unchanged for types without a model. Phase 3b wires it.
//   modelDims(type, category) -> withModelFrame(gaDims(type, category)): the replacement for every gaDims call in js/live
//        (fix round 2; Phase 3b)
//   MODEL_LOAD_OPTS(type, { palette = true }) -> the convertGLB options of a registered type (the app, the tests and the
//        import tool use the same ones); palette false = the glb's colour factors as written (dev comparisons, see
//        paletteLook below)
// FLEET (docs/phase3_fleet_design.md; js/aircraft/fleet_index.js, generated): the common Hayward types, own models with generic liveries, drawn by js/aircraft/fleet.js. All of the functions above take them too:
//   fleetKey(type) -> the designator of the drawn model (an alias gives the model it borrows: C150 -> C152) | null ;  fleetEntry(type) -> its entry in the index | null
//   Their files are read from js/aircraft/models/fleet/ (globalThis.HWD_FLEET_DIR: another directory, for tests)
// Node: loadModel needs a fetchFn (e.g. (u) => fs.readFile(fileURLToPath(u))) - tools/models/test_models.mjs reads the
// files directly with convertGLB instead.
import { convertGLB, unpackGLB, lampTables, applyLamps } from './glb.js';
import { DetailedAircraft } from './detailed.js';
import { FleetAircraft } from './fleet.js';
import { FLEET, ALIASES } from './fleet_index.js';
import { liveryData, tileJobs } from './liveries.js';
import { GaAircraft, installStandInRotors } from './placeholder.js';
import { gaDims } from './ga_dims.js';

const here = (p) => new URL(p, import.meta.url).href;
// material name -> aircraft material id of the 'acobj' program (js/aircraft/detailed.js ACOBJ_FS): 21 paint / trim (plain glTF material since OD4),
// 22 avionics display (self-lit), 23 cabin / flight-deck interior (occluded). Names as written by pc12/model and the SF50
// builder (pc12/cad material table); anything else keeps id 0 (plain PBR).
// OD4: 24 = glazing (alpha-blended 'glass' class, js/aircraft/glb.js): the 'acglass' program shades it as a thin tinted
// sheet (reflection, the pane's diffuse return at its opacity as three.js shades it - OD4 iteration 2 - and transmission);
// 'clear' lens covers keep 0 (diffuse translucent plastic). OD4 iteration 4: 25 = a plain / paint material of a part that
// encloses the cabin (AC_PART_CABIN below; set per part by AC_PART_MAT), 26 = a plain material of the flight deck
// (AC_PART_DECK below), 27 = the glazing of the flight deck (AC_PART_DECK_GLASS below; 24 stays the cabin windows); OD4
// iteration 6: 27 = its windshield, 28 = its crew side windows. OD5 review round 1: 29 = the walls of a wheel well (plain PBR; not drawn where they are seen edge-on:
// detailed.js ACOBJ_FS), 0 again on a part of the cabin or flight deck.
export const AC_MAT = (info) => /^(paint_|trim_)/.test(info.name) ? 21 : /^screen/.test(info.name) ? 22
  : /^(leather|carpet|lining|wood|panel_|interior|seat_|cabin|veneer|sheepskin|curtain|harness|belt_|ledge_|psu_|yoke_|grip_black|lav_|toilet|upholstery)/.test(info.name) ? 23 : info.cls === 'glass' ? 24 : info.name === 'gear_bay' ? 29 : 0;
// OD4: parts whose every plain material is cabin / flight-deck interior (id 23: lit only through the glazing, js/aircraft/
// detailed.js ACOBJ_FS), whatever the material is called - e.g. pc12's metal_dark seat frames in 'cabin_interior' and the
// panel hardware in 'flight_deck', the SF50's 'cabin_lining' / 'cabin_seats'. Paint (21) and displays (22) keep their ids.
// OD5: + the newest PC-12's cabin parts (cabin_floor, interior_lining, seat_pax1..6) and flight-deck parts (AC_PART_DECK), and every opaque
// material on them counts, paint too (its red handles and white seat plates would otherwise be lit as the outside is).
export const AC_PART_INTERIOR = /^(flight_deck|cabin_interior|cabin_lining|cabin_seats|cockpit_interior|cabin_floor|interior_lining|seat_pax\d)$/;
// OD4 iteration 4 (review G2): the parts that ENCLOSE the cabin and flight deck - the fuselage skins, the doors and hatches,
// the door frames and the window / windshield frames and seals (PC-12: fus_fwd, fus_center, fus_aft, door_airstair,
// door_cargo, exit_hatch, door_frames, glazing_cabin, glazing_flightdeck; SF50: fuselage, windshield, cabin_windows,
// door_upper, door_lower, door_baggage). Their opaque plain / paint materials (ids 0 and 21) take id 25: the same plain glTF
// material, whose BACK face is the inside of the cabin (lit through the glazing, js/aircraft/detailed.js ACOBJ_FS). Until
// iteration 3 every back face of every part counted as cabin, so the inside of the main-gear wells, the belly fairing and the
// wing skins seen through the well openings took the cabin's light (near black). Glazing (24), interior (23), displays (22)
// and blended lens covers keep their ids.
export const AC_PART_CABIN = /^(fus_fwd|fus_center|fus_aft|door_airstair|door_cargo|exit_hatch|door_frames|glazing_cabin|glazing_flightdeck|fuselage|windshield|cabin_windows|door_upper|door_lower|door_baggage)$/;
// OD4 iteration 4 (review G3): the flight-deck part (PC-12: crew seats, panel, glareshield, yokes; SF50: the panel) - its
// interior materials (ids 0 and 23) take id 26, lit by the flight deck's own shares of sky and sun (js/aircraft/detailed.js
// DECK_SKY_SHARE / DECK_SUN_T): the windshield and side windows are most of what the flight deck sees, the cabin's few
// windows a small part of what the cabin sees. Displays keep 22.
export const AC_PART_DECK = /^(flight_deck|cockpit_interior|fd_consoles|fd_divider|yoke_[LR]|seat_pilot|seat_copilot)$/;
// OD4 iteration 4 (review G3): the GLAZING of the flight deck - the windshield and the crew side windows (PC-12 part
// glazing_flightdeck: glass_windshield + glass; SF50 part windshield: glass_windshield) - takes id 27, the cabin windows keep
// 24: the flight-deck panes take the direct sun in their diffuse return (js/aircraft/detailed.js GLASS_FS, GLASS_VEIL_SUN_DECK).
// OD4 iteration 6 (recheck R4): the windshield (material glass_windshield) keeps 27, the crew side windows (the other glass
// material of the deck part: PC-12 'glass') take 28, so the two get their own veil (GLASS_VEIL_SUN_WS / GLASS_VEIL_SUN_SIDE):
// one value fitted to both had moved most sunlit windshield boxes away from the references for the side windows' gain.
export const AC_PART_DECK_GLASS = /^(glazing_flightdeck|windshield)$/;
export const AC_DECK_WINDSHIELD = /^glass_windshield$/;
export const AC_PART_MAT = (id, part, mat) => id === 29 ? acPartMat(0, part, mat) || 29 : acPartMat(id, part, mat);
const acPartMat = (id, part, mat) => (part && AC_PART_DECK.test(part) && (id === 0 || id === 21 || id === 23) && !(mat && mat.blend) ? 26
  : id === 24 && part && AC_PART_DECK_GLASS.test(part) ? (mat && !AC_DECK_WINDSHIELD.test(mat.name || '') ? 28 : 27)
  : (id === 0 || id === 21) && part && AC_PART_INTERIOR.test(part) && !(mat && mat.blend) ? 23
  : (id === 0 || id === 21) && part && AC_PART_CABIN.test(part) && !(mat && mat.blend) ? 25 : id);
// How the drawn material differs from the file's factors on every detailed model (the registry's `look`, below): both builders use the same material table
// (pc12/model/assemble.py and tools/models/sf50/sf50_kernel.py MATERIALS), so the same things look the same on both. From the PC-12 model's own viewer
// (pc12/web/viewer/materials.js VIEWER and specularForSurfaces @ ce305b33): the panes reflect from 2 (flight deck) or 4 (cabin windows) surfaces -> F0 0.077 /
// 0.140; matt tyres, a near-black inlet duct; lamp lenses that are off read as tinted glass, not as paint
const LOOK = {
  glass_windshield: { f0: 0.077 }, lens: { f0: 0.077 }, glass_cabin: { f0: 0.140 },
  tire: { spec: 0.5 }, tire_tread: { spec: 0.5 }, tire_groove: { spec: 0.4 }, inlet_dark: { spec: 0.3 },
  light_red: { base: [0.35, 0.01, 0.01], rough: 0.1 }, light_green: { base: [0.01, 0.3, 0.05], rough: 0.1 }, light_white: { base: [0.55, 0.55, 0.57], rough: 0.1 },
};
export const MODELS = {
  // own work: pc12/ parametric model - since OD5 (2026-12-22) the NEWEST one of this repository (commit ce305b33 of its own
  // branch), its exterior at full tessellation, imported and packed by tools/models/pc12/import_pc12.mjs (docs/phase3_models.md section 16)
  PC12: { url: here('./models/pc12.glb'), meta: here('./models/pc12_meta.json'), exclude: [], note: 'pc12/ parametric model (own work)',
    groundGl: 0,   // pc12's own ground (glTF Y 0, "ground = 0, static on gear"): its tyres are built flattened on it
    // landing lights: the round LED lamps on the forward faces of the two main legs (pc12/model/gear.py MAIN_LAMP: photos of two aircraft [obs there]);
    // the nose-leg lamp is the taxi light (found by its lens, js/aircraft/glb.js lightAnchors). Model axes (x = station, y = butt line, z = water line),
    // the centres of the two lenses measured in the source file 2026-12-22. They ride on the legs, so they are off with the gear up
    lightAnchors: {
      landL: { p: [5.972, -2.265, 0.800], part: 'gear_main_L', src: 'lens of the port main-leg lamp (pc12/model/gear.py MAIN_LAMP) [inf: read from the model]' },
      landR: { p: [5.972, 2.265, 0.800], part: 'gear_main_R', src: 'lens of the starboard main-leg lamp (pc12/model/gear.py MAIN_LAMP) [inf: read from the model]' },
      // the source draws the wing-tip lamps as flat lenses let into the winglets' canted end faces: taken literally they would show only to a camera above that
      // plane, though a position light shows over 0-110 deg from dead ahead (14 CFR 25.1387, js/env/aircraft_lights.js). The lamp is therefore a bulb of 20 mm
      // radius 12 mm proud of each lens (bulb: glb.js lampShape), the lens stays as drawn [inf]
      ...Object.fromEntries([['navL', 6.753, -1], ['navR', 6.753, 1], ['strobeL', 6.938, -1], ['strobeR', 6.938, 1]].map(([k, x, s]) => [k, { p: [x, s * 8.139, 2.175], bulb: true, src: '12 mm proud of the lens in the winglet end face (pc12/model/details.py winglet_light_caps) [inf]' }])),
    },
    // flight-deck region (OD4 iteration 5; js/aircraft/detailed.js ACOBJ_FS uDeckPlane): forward of the partition behind the crew
    // seats (part fd_divider, x 1.84-1.96) the cabin-rule surfaces take the flight deck's share of the direct sun; the daylight share itself is baked per
    // vertex in this model (glb.js stats.baked)
    deck: { xAft: 1.96, ramp: 0.12, src: 'forward face of the fd_divider part (x 1.837-1.964) in the source model, measured 2026-12-22 [inf]' },
    // how the drawn material differs from the file's factors (linear values; MODEL_LOAD_OPTS look): the common table + satin de-ice boots and matt blades
    look: { ...LOOK, glass: { f0: 0.077 },   // (the crew side windows)
      // the blue: under the HWD world's tone curve (each channel on its own, ACES-like; the viewer's AgX keeps the hue) the file's (0.0066, 0.034, 0.205)
      // turns 5-7 deg toward ultramarine; more green brings the sunlit skin back to the viewer's hue (docs section 16.4) [inf: appearance fit]
      paint_blue: { base: [0.0075, 0.044, 0.200] },
      deice_boot: { rough: 0.6, spec: 0.18 }, prop_blade: { spec: 0.3 }, composite: { base: [0.03, 0.03, 0.034], spec: 0.4 },
    },
    // free elevators at rest: the yoke's parked rest 35 mm forward of 65 mm of push travel (pc12/model interior.YOKE rest / travel_push) -> 0.54 of the
    // 15 deg down travel = 8 deg, as parked aircraft of the type show (pc12/web/viewer/kinematics.js: two photos [obs there])
    elevatorDroop: 0.54,
    // measured frame (convertGLB with the options above; tools/models/test_models.mjs fails if the GLB disagrees by > 5 mm):
    // xMain = nose tip -> main-gear contact, xNose = nose tip -> nose-wheel contact (js/live/ground.js meaning), metres
    frame: { L: 14.400, span: 16.281, H: 4.260, xMain: 6.021, xNose: 2.541, track: 4.530, wheelbase: 3.480,
      basis: 'measured from js/aircraft/models/pc12.glb (from pc12/out/pc12.glb @ ce305b33) by js/aircraft/glb.js; L / span / H / track / wheelbase agree with the sourced facts of the pc12 project notes (14.40, 16.28, 4.26, 4.53, 3.48)' },
  },
  // own work: tools/models/sf50 (procedural, from published dimensions; M1, Phase 3; exterior rebuilt under OD5), packed with levels of detail and baked
  // ambient light like the PC-12 (tools/models/sf50/pack_sf50.mjs, docs/phase3_sf50.md sections 10 and 11)
  SF50: { url: here('./models/sf50.glb'), meta: here('./models/sf50_meta.json'), exclude: [], note: 'tools/models/sf50 procedural model (own work)',
    groundGl: 0,   // the SF50 builder's ground (z = 0 static on the gear); its tyres are built flattened on it
    // (the lamps are the builder's anchors, tools/models/sf50/sf50_wing.py: nav and landing lamps in the tip's leading edge, a strobe on its outer face, the
    // tail light and its strobe in the tail cone, the taxi light on the nose leg)
    // flight-deck region (OD4 iteration 5, review F4; see PC12): the crew seats are the front row of 'cabin_seats' (x 1.66-2.33 over the cushions; the second row's front
    // edge is at x 1.0) and the cockpit lining is the forward part of 'cabin_lining': forward of x 1.40 both take the flight deck's share of the direct sun
    // [inf: boundary]; the daylight share itself is baked per vertex. ramp 0.30 m: ends at x 1.10, before the second row (OD4 iteration 6, recheck R5)
    deck: { xAft: 1.40, ramp: 0.30, veilWs: 0.65, veilNote: 'no SF50 reference boxes: its windshield keeps the common deck value of iteration 5 (detailed.js GLASS_VEIL_SUN_DECK); GLASS_VEIL_SUN_WS was fitted to the PC-12 references only (docs/phase3_models.md 15.10) [inf]', src: 'between the front row and the second row of cabin_seats in js/aircraft/models/sf50.glb [inf]; ramp 0.30 m ends before the second row [inf]' },
    // the white lamps are LED clusters in polished reflectors behind the tip's clear lens (photographs: tools/models/sf50/SF50_FACTS.md S14): a mirror in place of a white ball [inf]
    look: { ...LOOK, light_white: { base: [0.72, 0.73, 0.75], metal: 1, rough: 0.16 } },
    frame: { L: 9.357, span: 11.796, H: 3.325, xMain: 4.453, xNose: 1.148, track: 3.414, wheelbase: 3.305,
      basis: 'measured from js/aircraft/models/sf50.glb by js/aircraft/glb.js; L / span / H / track from FAA ACD + AFM Fig 1-1 (tools/models/sf50/SF50_FACTS.md), wheelbase read off AFM Fig 1-1 [inf]' },
  },
};
// ---------------------------------------------------------------- fleet models
export const fleetKey = (type) => (!type || MODELS[type] ? null : FLEET[type] ? type : ALIASES[type] && FLEET[ALIASES[type]] ? ALIASES[type] : null);
export const fleetEntry = (type) => { const k = fleetKey(type); return k ? FLEET[k] : null; };
/** More types, or others: another generated index (the dev viewer's index=, tests of types that are not in js/ yet). */
export const useFleet = (I) => { Object.assign(FLEET, I.FLEET); Object.assign(ALIASES, I.ALIASES || {}); };
const fleetDir = () => globalThis.HWD_FLEET_DIR || here('./models/fleet/');
// Material ids of the livery shader (js/aircraft/detailed.js, AC_LIVERY): 30 livery_plan, 31 slot_*, 32 rivet strips on a skin seen from the side, 36 on one seen from above, 33 / 37 panel lines likewise, 34 livery_side, 35
// livery_side on a part that encloses the cabin, whose back is lining. (The design's 3.4 gave the last one id 29, which has been the wall of a wheel well since the review of the PC-12.) Which zone a rivet strip or a panel
// line wears follows from its part: wings, tailplane, struts and what moves on them are painted from above (livery_plan). 38: the opaque panes of L2 and L3, lit by the surroundings alone (R-108)
const FLEET_MAT = (info) => (info.name === 'livery_side' ? 34 : info.name === 'livery_plan' ? 30 : /^slot_/.test(info.name) ? 31 : /^rivet_row_/.test(info.name) ? 32 : info.name === 'seam' ? 33 : info.name === 'glass_far' ? 38 : AC_MAT(info));
export const FLEET_PLAN_PART = /^(wing|flap|aileron|spoiler|winglet|strut|stabilizer|stabilator|elevator)_?/;
// the opaque panes of L2 and L3, lit by the surroundings alone (detailed.js id 38). One colour for all types, in place of the one in the file: what the clear panes of L1 with the cabin behind them show, measured on the first
// seven types from eight directions at noon (each alone: 0.27 to 0.33; docs/phase3_models.md 16.13) [inf: appearance fit]; it mirrors between a windshield and a cabin window
const FLEET_LOOK = { ...LOOK, glass_far: { base: [0.34, 0.31, 0.26], f0: 0.10 } };
const FLEET_PART_MAT = (id, part, mat) => (id === 34 ? (part && AC_PART_CABIN.test(part) ? 35 : 34) : id === 32 || id === 33 ? (part && FLEET_PLAN_PART.test(part) ? id + 4 : id) : id === 30 || id === 31 ? id : AC_PART_MAT(id, part, mat));
/** What loadModel makes of a fleet file: convertGLB options from its entry. Tyres are built flattened on the ground, so the ground is the file's own plane; skids have no tyres to find the origin from. */
export const fleetLoadOpts = (e) => ({ name: e.name, exclude: [], groundGl: 0, matId: FLEET_MAT, partMatId: FLEET_PART_MAT, look: paletteLook({ look: { ...FLEET_LOOK, ...(e.look || {}) } }), seamLines: 'seam', ...(e.originGl ? { originGl: e.originGl } : {}) });
// share of the down travel by which free elevators hang on a parked light aircraft, by class, or by type where it differs; js/aircraft/fleet.js gives every aircraft its own part of it [inf: the PC-12's value; jets have theirs held].
// SR22: the springs of its trim hold them in line (handbook 13772-001 p. 7-12: the trim spring cartridges act as a gust damper; as read in the review of the type) [obs for the springs, inf for the angle at rest]
const FLEET_DROOP = { single: 0.54, SR22: 0 };

export const hasModel = (type) => !!MODELS[type] || !!fleetKey(type);
// A registry entry's `look` (OD5): material name -> the fields of js/aircraft/glb.js AircraftModel.materials it replaces when the model is loaded (the glb
// bytes are not changed; MODEL_LOAD_OPTS palette false and the dev viewer's palette=glb draw the file's factors). (OD4's PAINT_FIT, a fitted navy
// for the retired PC-12 model's cheatline, went with that model.)
export function paletteLook(e) {
  const L = e && e.look; if (!L || !Object.keys(L).length) return undefined;
  return (info) => { const o = L[info.name]; if (!o) return null; return { ...o, ...(o.base ? { base: [...o.base.slice(0, 3), info.base[3]], baseGlb: info.base.slice(), palette: 'look' } : {}) }; };
}
export const MODEL_LOAD_OPTS = (type, { palette = true } = {}) => { const e = MODELS[type]; return e ? { name: type, exclude: e.exclude, groundGl: e.groundGl, originGl: e.originGl, lightAnchors: e.lightAnchors, matId: AC_MAT, partMatId: AC_PART_MAT, look: palette ? paletteLook(e) : undefined } : null; };

// dims record -> the same record with the detailed model's measured layout (see the header). The antenna offset T.ant
// (GNSS antenna behind the nose, class rule) is kept as a distance from the nose; with xMain from the model, the antenna ->
// main-gear offset xMain - ant becomes the model's. The original record stays reachable as T'.dimsBase.
const FRAMED = new WeakMap();
export function withModelFrame(T) {
  const fk = T && fleetKey(T.type), e = T && T.type && (MODELS[T.type] || FLEET[fk]); if (!e || !e.frame) return T;
  if (FRAMED.has(T)) return FRAMED.get(T);
  // a helicopter at rest is as wide as its skids: the span (its rotor) and what the file does not measure stay
  const f = fk ? { ...e.frame, ...(T.cls === 'heli' ? { span: T.span, xNose: T.xNose } : {}), basis: `measured on js/aircraft/models/fleet/${e.file} (js/aircraft/fleet_index.js)${fk !== T.type ? ', the model of the ' + fk : ''}` } : e.frame; for (const k of ['xNose', 'track']) if (f[k] == null) f[k] = T[k];
  const out = Object.freeze({ ...T, L: f.L, span: f.span, H: f.H, xMain: f.xMain, xNose: f.xNose, track: f.track,
    dimsBase: T, frameSrc: 'model', frameBasis: f.basis,
    dimSrc: Object.assign({}, T.dimSrc || {}, { proportions: 'model (measured from the detailed model)' }),
    provenance: [...(T.provenance || []), `gear / length layout from the detailed ${T.type} model (js/aircraft/models.js frame): ${f.basis}`] });
  FRAMED.set(T, out); return out;
}

// the one call Phase 3b puts in place of EVERY gaDims(type, category) call in js/live (fix round 2: js/live/traffic.js has two,
// the live-track one and the localStorage parked-aircraft restore; the fix-round-1 diff named only the first, which would
// have left a restored parked SF50 on the class-rule layout - xMain 0.69 m, track 0.23 m off). tools/models/test_models.mjs
// lists every gaDims( call in js/live and fails while docs/phase3_models.md's diff does not cover each one.
export function modelDims(type, category) { return withModelFrame(gaDims(type, category)); }

const CACHE = new Map();
const defaultFetch = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.arrayBuffer(); };
const LOADED = new Map();
/** A model that is there already (no wait of a frame for the next aircraft of its type), or null. */
export const loadedModel = (type) => LOADED.get(fleetKey(type)) || null;
function loadFleet(k, { fetchFn = defaultFetch, keepCpu = false } = {}) {
  if (!CACHE.has('fleet ' + k)) CACHE.set('fleet ' + k, (async () => {
    const e = FLEET[k], buf = await fetchFn(fleetDir() + e.file), m = convertGLB(await unpackGLB(buf), fleetLoadOpts(e)); m.type = k; m.meta = null; m.fleet = e; m.keepCpu = !!keepCpu; m.deck = e.deck || null; m.elevatorDroop = FLEET_DROOP[k] ?? FLEET_DROOP[e.livery] ?? 0;
    m.lampVis = m.lamps ? applyLamps(m, m.lamps) : await lampTables(m, { yieldMs: 25, flaps: false, transit: false }); m.lamps = null;
    const L = liveryData(e, { tiles: false }), turn = () => new Promise(r => setTimeout(r, 0)); L.tiles = new Uint16Array(L.layers * L.W * L.H * 4); for (const job of tileJobs(e, L.tiles)) { job(); await turn(); } m.livery = L;   // (some 20 ms each, 0.3 s a type)
    LOADED.set(k, m); return m;
  })().catch((err) => { setTimeout(() => CACHE.delete('fleet ' + k), 60000); throw err; }));   // (a file that is not there is asked for once a minute, not once an aircraft)
  return CACHE.get('fleet ' + k);
}
// OD4 iteration 6 (recheck R1 / R2, docs/phase3_models.md 15.10): every lamp's self-visibility table (js/aircraft/glb.js lampTables: ray casting the CPU geometry), time-sliced (the page keeps running). It takes many seconds, so the
// aircraft is drawn meanwhile (R-001). A group list of its own: js/aircraft/detailed.js drops the vertex arrays from the model's groups once they are on the GPU, and the rays need them to the end
async function addTables(model) {
  const m = { ...model, groups: model.groups.map(g => ({ ...g })) };
  m.lampVis = m.lamps ? applyLamps(m, m.lamps) : await lampTables(m, { yieldMs: 25 }); model.lampVis = m.lampVis; model.lamps = null;   // (a file may bring them)
  return model;
}
export function loadModel(type, { fetchFn = defaultFetch, keepCpu = false, palette = true, tables = true } = {}) {
  const fk = fleetKey(type); if (fk) return loadFleet(fk, { fetchFn, keepCpu });
  const e = MODELS[type]; if (!e) return Promise.reject(new Error('no detailed model for ' + type));
  const key = palette ? type : type + ':glb-palette';   // palette false: the glb's colour factors as written (dev viewer palette=glb)
  if (!CACHE.has(key)) { const now = (async () => {
    const [buf, meta] = await Promise.all([fetchFn(e.url), fetchFn(e.meta).then(b => JSON.parse(new TextDecoder().decode(b))).catch(() => null)]);
    // keepCpu false (the app): js/aircraft/detailed.js drops the vertex / index arrays once they are on the GPU (~21 MB of
    // JS heap per type); the dev viewer and the tests keep them
    const m = convertGLB(await unpackGLB(buf), MODEL_LOAD_OPTS(type, { palette })); m.meta = meta; m.type = type; m.keepCpu = !!keepCpu; m.deck = e.deck || null; m.elevatorDroop = e.elevatorDroop || 0;
    return m;
  })(), whole = now.then(addTables);
    now.then((m) => { now.value = m; }, () => CACHE.delete(key)); whole.then((m) => { whole.value = m; }, (err) => console.warn('lamp tables of', type, 'failed:', String(err && err.message || err)));   // .value: the model once it is there (js/aircraft/detailed.js takes it at once: no frame with the placeholder)
    CACHE.set(key, { now, whole }); }
  const c = CACHE.get(key); return tables ? c.whole : c.now;
}
export function createAircraft(T, opts = {}) {
  const type = T && T.type; if (opts.R) installStandInRotors(opts.R);   // (the stand-in that is drawn while a model loads has a propeller, too)
  if (type && MODELS[type]) return new DetailedAircraft(T, { ...opts, model: loadModel(type, { tables: false, ...opts }) });
  if (fleetKey(type)) return new FleetAircraft(T, { ...opts, entry: fleetEntry(type), now: loadedModel(type), model: loadModel(type, opts) });
  return new GaAircraft(T, opts);
}
