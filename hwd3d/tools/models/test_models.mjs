// Node tests of the detailed aircraft models (hwd3d Phase 3, M2).   node tools/models/test_models.mjs [--json=out/test_models.json]
// For every model in js/aircraft/models.js that exists on disk (PC12, SF50), converted with the registry's own options
// (js/aircraft/models.js MODEL_LOAD_OPTS: ground plane, added light anchors):
//   1. parse + convert (js/aircraft/glb.js): accessors decode, every triangle index in range, normals unit length
//   2. bounding box (rest pose, gear down) vs the FAA ACD dimensions in data/ga_types.json: length, span (with winglets
//      when the ACD has only that value), height (ACD "tail height at OEW") within 2 %
//   3. origin on the wheel contact: main-gear contacts symmetric about the centreline (|zL + zR| < 1 cm, x = 0), their
//      height = minus the source's documented static tyre deflection (pc12: tyres sunk into its own ground; SF50: 0)
//      +-1 mm, nose / tail wheel touching (within its deflection +-2 mm), nothing but tyres below the ground, tyres not
//      deeper than their deflection; PC-12 propeller clearance vs the sourced 0.32 m
//   4. pivots present: the kinds the drawable animates (PC12: spin, 5 pitch, 2 flap, 2 aileron, 2 tab, 2 elevator, rudder,
//      trim, 2 door, 3 gear, 2 gear_door, 6 brace; SF50: spin, 3 gear, >= 2 flap, roll and pitch surfaces); none unsupported
//   5. kinematics: brace closure (knee and leg attach point) at gear 1 / 0.5 / 0, left / right symmetry of the deflections;
//      control-surface travel vs the type certificate (sign of each surface measured from its trailing-edge motion, so an
//      inverted range fails: fix round 1, SF50 ruddervator tabs); lowest point over the whole gear sweep (retraction needs
//      that much height above the ground)
//   6. gear retracted (gear = 0): every gear vertex against the airframe's lower skin (the lowest downward-facing
//      fuselage / wing / gear-door skin point within +-0.6 m fore-aft on the same butt line +-5 cm, which bridges the
//      wheel-well openings); only tyres may protrude, by at most the documented amount (PC12: POH, tyres protrude ~1 in
//      = 25.4 mm; tolerance 10 mm), anything else <= 10 mm; also the lowest retracted point of the whole aircraft; and
//      (fix round 3) upward: no gear vertex above the topmost upward-facing skin at its plan position (SF50: stowed link);
//      (iteration 3) PC-12: from below, no liner / gear area within the nose-gear housing's footprint (closed strut slot)
//   7. light anchors: every light node the GLB names reaches model.lights (fix round 1: strobeTail / iceLight were
//      dropped); the anti-collision lights drawn = the documented count; landing lights where the type has them
//   8. registration panels: every field the builder wrote is kept (fix round 1: text_dir was dropped)
//   9. traffic frame: js/aircraft/models.js frame = the measured model (5 mm), withModelFrame(gaDims(type)) hands traffic /
//      ground physics the model's gear layout (fix round 1: gaDims' class rule was off by up to 0.72 m for the SF50)
//  10. type-specific shape checks: SF50 upswept wing tip at the 38.7 ft span with flush lenses, nacelle fillets and a raised
//      D inlet lip; PC-12 cabin window count, belly-fairing coverage of the wing, the flat 1.30 m cabin floor and nothing
//      rising through it (geometry), and vs Pilatus drawing
//      190.10.40.432 (local reference data, SKIP when absent): window / door stations and water lines, crown / keel /
//      aft underside / half-breadth / body-plan sections, dorsal fin, winglet side view, wing front view, absolute heights
//  11. the drawable (js/aircraft/detailed.js, Node with a stub WebGL context): every item carries the screen-door alpha in
//      both the loaded and the placeholder path, every field js/live/aircraft.js sets is synced to the placeholder, the
//      aircraft programs read uAlpha, spinning groups keep the aircraft's motion in their prevModel, CPU arrays released;
//      (OD4 iteration 4) the cabin back-face rule only on cabin-enclosing parts (G2), the flight-deck ids / shares / glazing
//      veil (G3), the two-pass glass (G4), and the lens-occlusion test of aircraft light sprites (G1, runtime)
//  12. provenance: js/aircraft/models/SOURCES.json hashes = the files on disk (and = the builder's own record); every image
//      in docs/phase3 has a caption in docs/phase3/SOURCES.json, and every caption that claims to show the current model
//      names the current file hash (fix round 1: stills and SOURCES of a superseded SF50 build were presented as current);
//      no raster-reading tokens (px/m, px/in, <n> px, <n> dpi) in the Phase 3a write-ups, builders, metas, captions (decision (b))
// Checks against digitised manufacturer-drawing readings (Pilatus / Cirrus AFM) use the gitignored local reference files
// (loadLocalRef below) and print SKIP when they are absent - a clean clone never fails on them (fix round 3, decision (b)).
//  13. the fleet part of the renderer (docs/phase3_fleet_design.md; js/aircraft/{fleet,liveries}.js): the paint draw and its two salts (D1), the pivot kinds of the fleet models, the levels and their cross-fade, a
//      fleet file read with its lamp tables, sixty aircraft in one frame counted (draw calls, triangles) with the real renderer on a counting stub context. The files are looked for in js/aircraft/models/fleet/ or
//      in the directory of the environment variable HWD_FLEET_DIR; SKIP without them. (Shapes and dimensions of the types: tools/models/fleet/test_fleet.mjs)
// Exit code 1 when a check fails. Read-only: no file under pc12/ or js/ is written.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { initGL, Program } from '../../js/gl.js';
import { convertGLB, unpackGLB, parseGLB, KINDS, lampTables, lampVisLookup, lampVisFar, lampVisReach, lampVisState, lampFlapSettings, lampFlapX, LAMPVIS } from '../../js/aircraft/glb.js';
import { Kinematics, xform, rotAbout, gearSequence, gearAtLeg } from '../../js/aircraft/kinematics.js';
import { MODELS, MODEL_LOAD_OPTS, withModelFrame, AC_PART_MAT, AC_PART_CABIN, AC_PART_DECK, AC_PART_DECK_GLASS } from '../../js/aircraft/models.js';
import { DetailedAircraft, AC_LINE_VS, LINE_PX, materialTexels, interleave, FAR_ERR, FAR_PX, SYNC_KEYS, ACOBJ_FS, ACOBJ_SHADOW_FS, GLASS_FS, DISC_FS, AC_VS, PROP_BLUR, CABIN_SKY_SHARE, GLASS_VEIL_SUN, GLASS_VEIL_SUN_WS, GLASS_VEIL_SUN_SIDE, DECK_SKY_SHARE, DECK_SUN_T, DECK_RAMP_DEFAULT, LAMPVIS_BS_MARGIN, GEAR_STOWED_AO, cabinSunT } from '../../js/aircraft/detailed.js';
import { Scene } from '../../js/scene.js';
import { gaDims } from '../../js/aircraft/ga_dims.js';
import { beamIntensity, LANDING_CD, LANDING_BEAM, TAXI_CD } from '../../js/env/aircraft_lights.js';

const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ACD = JSON.parse(fs.readFileSync(path.join(HWD, 'data/ga_types.json'), 'utf8')).types;
// a model file as js/aircraft/models.js loadModel hands it to convertGLB (OD5: the PC-12 is packed, js/aircraft/glb.js unpackGLB)
const readModel = (type) => unpackGLB(fs.readFileSync(fileURLToPath(MODELS[type].url)));
// OD5: geometry of one state only (part extras `show`): what is drawn with the aircraft standing (tyres flattened on the ground, the blade
// cuffs) and what is drawn in flight (round tyres); the blurred spinner band of a turning propeller is in neither
const onGround = (g) => g.show !== 'air' && g.show !== 'fast', inFlight = (g) => g.show !== 'ground' && g.show !== 'fast';
const results = []; let fails = 0, known = 0;
const check = (model, name, ok, detail) => {
  // a KNOWN entry bounds one measured value ({key, limit}) or several ({limits: {key: limit, ...}}, all must hold)
  const kn = !ok && KNOWN[model] && KNOWN[model][name];
  const within = (k, lim) => detail && detail[k] != null && detail[k] <= lim;
  const isKnown = !!(kn && (kn.limits ? Object.entries(kn.limits).every(([k, lim]) => within(k, lim)) : within(kn.key, kn.limit)));
  const status = ok ? 'PASS' : isKnown ? 'KNOWN' : 'FAIL'; if (status === 'FAIL') fails++; if (isKnown) known++;
  results.push({ model, name, ok: !!ok, status, detail, known: isKnown ? kn.note : undefined });
  console.log(`${status} ${model} ${name}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}${isKnown ? '\n      known: ' + kn.note : ''}`);
};
const info = (model, name, detail) => { results.push({ model, name, ok: null, status: 'INFO', detail }); console.log(`INFO ${model} ${name}: ${JSON.stringify(detail)}`); };
// Local reference data (orchestrator decision (b) 2026-11-13 under the owner's delegation; the owner may overrule):
// digitised readings of manufacturer drawings (Pilatus 190.10.40.432 / MBP sheets, Cirrus AFM figures: outline tables,
// per-butt-line water lines, window centre readings, raster registration) are never committed. They live in the gitignored
// refs/cache/local/models/<name>.json (each with a 'src' note); a check that needs one prints SKIP when it is absent (a clean
// clone), never FAIL. loadLocalRef(name) -> the parsed object, or null when the file is not present.
let skipped = 0;
const LOCAL_REF_DIR = path.join(HWD, 'refs/cache/local/models');
const localRefPath = (name) => path.join(LOCAL_REF_DIR, name.endsWith('.json') ? name : name + '.json');
const loadLocalRef = (name) => { const f = localRefPath(name); if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (err) { console.log(`FAIL provenance local reference ${path.relative(HWD, f)}: ${err}`); fails++; return null; } };
const skip = (model, name, why) => { skipped++; results.push({ model, name, ok: null, status: 'SKIP', detail: why }); console.log(`SKIP ${model} ${name}: ${why}`); };
const SKIP_LOCAL = (name) => `(local reference data not present) ${path.relative(HWD, localRefPath(name))} is gitignored and absent in this clone`;
const r3 = (v) => Math.round(v * 1000) / 1000;
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const REQUIRED = {
  PC12: { spin: 1, pitch: 5, flap: 2, aileron: 2, tab: 3, elevator: 2, rudder: 1, trim: 1, door: 2, gear: 3, gear_door: 2, brace: 6, steer: 1 },
  SF50: { spin: 1, gear: 3, flap: 2 },
};
// Known deviations of a model from a check, measured and reported rather than hidden: the check prints KNOWN (not PASS)
// while the measured value stays within `limit`; beyond it, it FAILS. Each one is an open item in docs/phase3_models.md.
// OD5 (2026-12-22): the PC-12 is the newest model of this repository (branch claude/pc12-modeling-migration-jcghrf @ ce305b33). The KNOWN
// deviations of the model used until then (window count, belly fairing, cabin floor, drawing outlines) went with it: every one of
// those checks runs against the new model without an allowance.
const KNOWN = {
  PC12: {
    'gear retracted: only tyres protrude (documented amount)': { limits: { other_max_protrusion_mm: 25, tyre_max_protrusion_mm: 35 },
      note: 'newest pc12 model (not hwd3d): with the mains up, the inboard edge of the leg door (paint_wing_dark, STA 6.38, BL 1.63) stands up to 22 mm below the lowest wing skin beside it (measured within +-5 cm of its butt line and 0.6 m fore and aft: the lower skin curves up toward the root fairing there). An item for the pc12 project.' },
    'lens: the tables of the drawn gear up pose (kinematics pose {"gear":0}) agree with an independent ray cast of that pose where the pose changes the table by > 0.3 (mean |table - ray cast| <= 0.12) (round 3, F1)': { limits: { mean_abs_err: 0.16 },
      note: 'the 2.8 deg grid of the tables behind thin occluders (docs/phase3_models.md 15.11 - 15.13, open there): of this model\'s lamps only the belly beacon changes, in five of the 600 directions, and one grazes the lower edge of a flap canoe 1.1 m away (table 0.57, ray cast 0.23). The file before the OD5 review gave 0.104, this one 0.149; its surfaces there are the same within the 1.5 mm of the far level the tables are cast against. (The pose half way, leg 4/8, needed the same allowance until then; it reads 0.107 now and has none.)' },
  },
};
const TYRE_PROTRUSION = { PC12: { max_m: 0.0254, src: 'POH NGX (pc12/CLAUDE.md sourced facts): main tyres protrude ~1 in when retracted' } };
// static tyre deflection of the source model (tyres sunk into its own ground plane, which is the hwd3d origin height). OD5: the newest
// PC-12's tyres are BUILT flattened on the ground (pc12/model/wheels.py: contact patches at WL 0), so nothing sinks; its round tyres of
// the flying aircraft hang lower by the deflection (main 41 mm, nose 16 mm: pc12_meta.json _provenance.triangles.tyres)
const DEFLECTION = { PC12: { main: 0, nose: 0, src: 'pc12/model/wheels.py: tyres built with their contact patch on the ground plane' }, SF50: { main: 0, nose: 0, src: 'SF50 builder: tyres built with their contact patch on the ground plane (squat 6 mm)' } };
// sourced propeller ground clearance (gear down, static): pc12/CLAUDE.md "prop clearance 0.32"
const PROP_CLEARANCE = { PC12: { m: 0.32, tol: 0.02, src: 'pc12/CLAUDE.md sourced facts: prop clearance 0.32 m' } };
// Control-surface travels from the type certificate (deg; up = trailing edge up). SF50: FAA TCDS A00018CH Rev. 7
// (tools/models/sf50/SF50_FACTS.md S1), read in the FAA DRS public web viewer. Fix round 3: obs with the TCDS citation -
// the DRS web viewer (no login, no key, no bot check) is the FAA's intended public interface for type certificate data
// sheets (orchestrator decision 2026-11-13 under the owner's delegation; the owner may overrule). Each part's sign
// convention is MEASURED here (trailing-edge motion for a +10 deg rotation), so a range written with the wrong sign fails.
const TCDS_SF50 = '[obs] FAA TCDS A00018CH Rev. 7 (FAA DRS public web viewer)';
const TRAVEL = {
  SF50: [
    { parts: ['aileron_L', 'aileron_R'], up: 15, down: 11.5, src: TCDS_SF50 + ' "Aileron Up 15.0 Down 11.5"' },
    { parts: ['ail_tab_L'], up: 10, down: 10, src: TCDS_SF50 + ' "LH Aileron Trim Up 10.0 Down 10.0"' },
    { parts: ['ruddervator_L', 'ruddervator_R'], up: 20, down: 15, field: 'pitchRange', src: TCDS_SF50 + ' "Ruddervator Pitch Up 20.0 Down 15.0"' },
    { parts: ['rv_tab_L', 'rv_tab_R'], up: 7, down: 18, src: TCDS_SF50 + ' "Ruddervator Trim Up 7.0 Down 18.0"' },
    { parts: ['yaw_sas_L', 'yaw_sas_R'], up: 15, down: 15, src: TCDS_SF50 + ' "Yaw SAS Up 15 Down 15"', lateral: true },
  ],
};
const ANTICOLLISION = { SF50: { n: 3, src: 'AFM P/N 31452-001 Kinds of Operation "Anti-Collision Lights 3/3" (2 tips + tail)' } };
// SF50 AFM P/N 31452-001 Fig 1-1 front-view readings (wing outline per butt line, wing top vs the fuselage max-width line,
// tip rise; registration in its 'src' / 'front_view' notes): local reference data, gitignored (decision (b) above), or null
const AFM_SF50 = loadLocalRef('afm_sf50_meas');
// PC-12: drawing 190.10.40.432 (Pilatus 'PC-12 NGX Model Building Plan' sheet 1) digitised from its vector strokes (side,
// plan and front views, body-plan sections, openings; starboard windows from the MBP p.5 livery sheet) by the local
// refs/cache/local/models/tools/measure_pc12_mbp.py: local reference data, gitignored (decision (b) above), or null
const PILATUS_PC12 = loadLocalRef('pilatus_pc12_meas');

// stub WebGL2 context for the drawable test (Mesh / Program creation only; nothing is drawn)
initGL({ getContext: () => new Proxy({}, { get: (t, k) => (typeof k === 'string' && /^[A-Z0-9_]+$/.test(k) ? 1 : () => ({})) }) });

const models = {};
for (const [type, e] of Object.entries(MODELS)) {
  const file = fileURLToPath(e.url);
  if (!fs.existsSync(file)) { console.log(`SKIP ${type}: ${path.relative(HWD, file)} not present`); results.push({ model: type, name: 'present', ok: null, detail: 'file not present (skipped)' }); continue; }
  const buf = await unpackGLB(fs.readFileSync(file));
  const O = MODEL_LOAD_OPTS(type);
  // ---- 1. parse + convert
  let m, mp;
  try { m = convertGLB(buf, O); mp = convertGLB(buf, { ...O, groupBy: 'part' }); }
  catch (err) { check(type, 'parse', false, String(err)); continue; }
  models[type] = { m, mp, buf };
  let badIdx = 0, badN = 0, nv = 0;
  for (const g of m.groups) for (const d of [g.opaque, g.glass, ...(g.far ? [g.far.opaque, g.far.glass] : []), ...(g.shadow ? [g.shadow.opaque] : [])]) { if (!d) continue; const n = d.pos.length / 3; nv += n;
    for (const i of d.idx) if (i >= n) badIdx++;
    for (let i = 0; i < d.nrm.length; i += 3) { const l = Math.hypot(d.nrm[i], d.nrm[i + 1], d.nrm[i + 2]); if (!(Math.abs(l - 1) < 1e-3)) badN++; } }
  check(type, 'parse', badIdx === 0 && badN === 0 && m.stats.tris > 0, { tris: m.stats.tris, verts: nv, parts: m.stats.parts, groups: m.stats.groups, excluded: m.stats.excluded, badIndices: badIdx, nonUnitNormals: badN, textured: m.stats.textured });
  // ---- 2. dimensions vs FAA ACD
  const a = ACD[type]; const bb = m.bbox;
  const L = bb[3] - bb[0], S = bb[5] - bb[2], Hh = bb[4];
  if (a) {
    const span = a.wingspan_m ?? a.wingspan_winglets_m;
    for (const [k, mv, ref, what] of [['length', L, a.length_m, 'Length_ft'], ['span', S, span, a.wingspan_m != null ? 'Wingspan_ft_without_winglets' : 'Wingspan_ft_with_winglets'], ['height', Hh, a.tail_height_m, 'Tail_Height_at_OEW_ft']]) {
      const d = (mv - ref) / ref; check(type, 'ACD ' + k, Math.abs(d) <= 0.02, { model_m: r3(mv), acd_m: ref, acd_field: what, acd_row: a.acd_row, diff_pct: Math.round(d * 1e4) / 100 });
    }
  } else check(type, 'ACD dims', false, 'no ACD record in data/ga_types.json');
  // ---- 3. origin on the wheel contact (+ the source's static tyre deflection)
  const C = m.contacts, DF = DEFLECTION[type] || { main: 0, nose: 0 };
  if (!C) check(type, 'origin', false, 'no wheel contacts found');
  else {
    check(type, 'origin on main-gear contact', Math.abs(C.mainL[1] + DF.main) < 1e-3 && Math.abs(C.mainR[1] + DF.main) < 1e-3 && Math.abs(C.mainL[0]) < 0.01 && Math.abs(C.mainR[0]) < 0.01 && Math.abs(C.mainL[2] + C.mainR[2]) < 0.01,
      { mainL: C.mainL.map(r3), mainR: C.mainR.map(r3), origin_gl: m.originGl.map(r3), track_m: r3(m.track), ground: O.groundGl != null ? `source ground plane (glTF Y ${O.groundGl})` : 'lowest tyre point', static_deflection_m: DF.main, deflection_src: DF.src });
    if (C.nose) check(type, 'nose wheel touches the ground', Math.abs(C.nose[1] + DF.nose) < 0.002, { nose: C.nose.map(r3), expected_y: -DF.nose, wheelbase_m: r3(m.wheelbase) });
    let minTyre = Infinity, minOther = Infinity, otherPart = null;
    for (const g of mp.groups.filter(onGround)) { const d = g.opaque; if (!d) continue; for (let i = 0; i < d.pos.length; i += 3) { const y = d.pos[i + 1]; const tyre = m.materials[d.mat[i / 3]].cls === 'tyre';
      if (tyre) minTyre = Math.min(minTyre, y); else if (y < minOther) { minOther = y; otherPart = g.key; } } }
    check(type, 'nothing below the ground (rest; tyres within their static deflection)', minOther > -0.001 && minTyre > -(Math.max(DF.main, DF.nose) + 0.001),
      { lowest_non_tyre_y_m: r3(minOther), part: otherPart, lowest_tyre_y_m: r3(minTyre), allowed_tyre_y_m: -Math.max(DF.main, DF.nose) });
    const PC = PROP_CLEARANCE[type];
    const spin = m.parts.findIndex(p => p.pivot && p.pivot.kind === 'spin');
    if (PC && spin >= 0) {   // lowest point any blade tip reaches while turning: axis height - tip radius (axis ~ horizontal)
      const o = m.parts[spin].pivot.origin, ax = m.parts[spin].pivot.axis; let R = 0;
      for (const g of mp.groups) { const p = g.part >= 0 ? m.parts[g.part] : null; if (!p || !p.pivot || p.pivot.kind !== 'pitch' || !g.opaque) continue; const P = g.opaque.pos;
        for (let i = 0; i < P.length; i += 3) { const d = [P[i] - o[0], P[i + 1] - o[1], P[i + 2] - o[2]]; const t = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]; R = Math.max(R, Math.hypot(d[0] - ax[0] * t, d[1] - ax[1] * t, d[2] - ax[2] * t)); } }
      const clr = o[1] - R;
      check(type, 'propeller ground clearance (gear down, static)', Math.abs(clr - PC.m) <= PC.tol, { clearance_m: r3(clr), axis_y_m: r3(o[1]), tip_radius_m: r3(R), sourced_m: PC.m, src: PC.src });
    }
  }
  // ---- 4. pivots
  const kin = new Kinematics(m); const kinds = {};
  for (const i of kin.movers) { const k = m.parts[i].pivot.kind; kinds[k] = (kinds[k] || 0) + 1; }
  const req = REQUIRED[type] || {}; const missing = Object.entries(req).filter(([k, n]) => (kinds[k] || 0) < n).map(([k, n]) => `${k} ${kinds[k] || 0}/${n}`);
  if (type === 'SF50') { if (!((kinds.aileron || 0) >= 2)) missing.push('roll surfaces (aileron) < 2'); if (!((kinds.elevator || 0) + (kinds.ruddervator || 0) >= 1)) missing.push('pitch surfaces (elevator / ruddervator) none'); }
  check(type, 'pivots present', missing.length === 0 && kin.unsupported.length === 0, { kinds, missing, unsupported: kin.unsupported });
  const mism = m.parts.filter(p => p.pivot && p.pivot.originMismatch > 1e-4).map(p => `${p.id} ${r3(p.pivot.originMismatch)} m`);
  check(type, 'pivot origin = node origin', mism.length === 0, mism.length ? mism : 'all pivots at their node origins (< 0.1 mm)');
  // ---- 5. kinematics
  let worst = 0; const symm = [], pairs = new Set();
  for (const g of [1, 0.5, 0]) {
    const P = kin.pose({ gear: g, flaps: 40, roll: 0, pitch: 0.5, yaw: 0 });
    for (const b of kin.braces) { const K = xform(P[b.up], b.K0), B = xform(P[b.lo], b.B0); worst = Math.max(worst, Math.hypot(K[0] - b.K[0], K[1] - b.K[1], K[2] - b.K[2]), Math.hypot(B[0] - b.B[0], B[1] - b.B[1], B[2] - b.B[2]));
      const Bg = xform(P[b.gear], b.B0); worst = Math.max(worst, Math.hypot(Bg[0] - B[0], Bg[1] - B[1], Bg[2] - B[2])); }
    for (const l of Object.keys(kin.defl)) { if (!/L$/.test(l)) continue; const r = l.replace(/L$/, 'R'); if (!(r in kin.defl)) continue; if (g === 1) pairs.add(l + '/' + r);
      if (Math.abs(Math.abs(kin.defl[l]) - Math.abs(kin.defl[r])) > 1e-6) symm.push(`${l}/${r} at gear ${g}: ${kin.defl[l]} vs ${kin.defl[r]}`); }
  }
  if (kin.braces.length) check(type, 'brace closure', worst < 1e-4, { braces: kin.braces.length, worst_m: worst });
  check(type, 'left / right symmetry (flaps 40, pitch 0.5, gear 1 / 0.5 / 0)', symm.length === 0 && pairs.size > 0, symm.length ? symm : { pairs: [...pairs] });
  // control-surface travel: sign measured per part (+10 deg about its own pivot -> trailing-edge vertex motion)
  const teSign = (pi) => {
    const g = mp.groups.find(q => q.part === pi); if (!g || !g.opaque) return 0; const P = g.opaque.pos; let k = 0;
    for (let i = 3; i < P.length; i += 3) if (P[i] < P[k]) k = i;   // trailing edge = the aft-most vertex (local +x forward)
    const pv = m.parts[pi].pivot, p0 = [P[k], P[k + 1], P[k + 2]], p1 = xform(rotAbout(pv.origin, pv.axis, 10 * Math.PI / 180), p0);
    return p1[1] < p0[1] ? 1 : -1;   // +1: positive = trailing edge down (toward the surface's lower side)
  };
  for (const T of TRAVEL[type] || []) for (const id of T.parts) {
    const pi = m.partIndex.get(id); if (pi == null || !m.parts[pi].pivot) { check(type, `travel ${id}`, false, 'part / pivot missing'); continue; }
    const pv = m.parts[pi].pivot, rng = pv[T.field || 'range'] || pv.range; const s = T.lateral ? 1 : teSign(pi);
    const up = s > 0 ? -rng[0] : rng[1], down = s > 0 ? rng[1] : -rng[0];
    check(type, `travel ${id} vs type certificate`, Math.abs(up - T.up) < 0.05 && Math.abs(down - T.down) < 0.05,
      { range: rng, field: T.field || 'range', positive_is: T.lateral ? 'either side (symmetric)' : s > 0 ? 'TE down' : 'TE up', te_up_deg: up, te_down_deg: down, certificate: { up: T.up, down: T.down }, src: T.src });
  }
  if (type === 'SF50') {   // functional: full pull / push / yaw / roll through the kinematics, in the measured sign
    const D = (st, id) => { kin.pose(st); const pi = m.partIndex.get(id); return kin.defl[id] * teSign(pi); };   // + = TE down
    const pull = D({ pitch: 1 }, 'ruddervator_R'), push = D({ pitch: -1 }, 'ruddervator_R'), yawR = D({ yaw: 1 }, 'ruddervator_R'), yawL = D({ yaw: 1 }, 'ruddervator_L');
    const rollR = D({ roll: 1 }, 'aileron_R'), rollL = D({ roll: 1 }, 'aileron_L'); const tabPull = D({ pitch: 1 }, 'rv_tab_R'), tabPush = D({ pitch: -1 }, 'rv_tab_R');
    check(type, 'controls: pull / push / yaw / roll reach the certificate travels; geared tab not clamped',
      Math.abs(pull + 20) < 0.01 && Math.abs(push - 15) < 0.01 && Math.abs(Math.abs(yawR) - 9) < 0.01 && Math.abs(yawR + yawL) < 0.01 && Math.abs(rollR + 15) < 0.01 && Math.abs(rollL - 11.5) < 0.01 && Math.abs(tabPull - 8) < 0.01 && Math.abs(tabPush + 6) < 0.01,
      { pull_rv_deg: r3(pull), push_rv_deg: r3(push), yaw_right_rv_R_L_deg: [r3(yawR), r3(yawL)], roll_right_ail_R_L_deg: [r3(rollR), r3(rollL)], rv_tab_full_pull_push_deg: [r3(tabPull), r3(tabPush)],
        expected: 'pull -20 (TE up), push +15, yaw +-9 opposite, roll right: right aileron -15 / left +11.5, servo tab -0.4 x surface = +8 / -6 (inside [-7, 18])', sign: '+ = TE down' });
  }
  // lowest point over the gear sweep (gear 1 -> 0): retraction must start at least this high above the ground
  let sweepLow = { y: Infinity };
  for (let gi = 0; gi <= 40; gi++) { const g = 1 - gi / 40, P = kin.pose({ gear: g });
    for (const grp of mp.groups.filter(inFlight)) { const d = grp.opaque; if (!d) continue; const p = grp.part >= 0 ? m.parts[grp.part] : null; if (!p) continue;
      let gearish = false; for (let q = grp.mover; q >= 0; q = kin.up[q]) { const k = m.parts[q].pivot && m.parts[q].pivot.kind; if (k === 'gear' || k === 'brace' || k === 'gear_door') gearish = true; }
      if (!gearish) continue; const Mx = grp.mover >= 0 ? P[grp.mover] : null;
      for (let i = 0; i < d.pos.length; i += 3) { const v = Mx ? xform(Mx, [d.pos[i], d.pos[i + 1], d.pos[i + 2]]) : [d.pos[i], d.pos[i + 1], d.pos[i + 2]]; if (v[1] < sweepLow.y) sweepLow = { y: v[1], gear: g, part: grp.key }; } } }
  const sweepRest = Math.min(...[C.mainL[1], C.mainR[1], C.nose ? C.nose[1] : 0]);
  const dip = Math.max(0, sweepRest - sweepLow.y);
  check(type, 'gear sweep: deepest point below the gear-down contact <= 0.05 m (retract only above that AGL)', dip <= 0.05,
    { lowest_y_m: r3(sweepLow.y), at_gear: sweepLow.gear, part: sweepLow.part, dip_below_rest_contact_m: r3(dip), note: 'Phase 3b: start retraction only above this height (plus the static deflection) AGL' });
  // ---- 6. gear retracted vs the airframe's lower skin
  const P0 = kin.pose({ gear: 0 });
  const gearMover = (mv) => { for (let q = mv; q >= 0; q = kin.up[q]) { const k = m.parts[q].pivot && m.parts[q].pivot.kind; if (k === 'gear' || k === 'brace') return true; } return false; };
  const isSkin = (p) => /^(Fuselage|Wing)$/.test(p.group || '') || (p.pivot && p.pivot.kind === 'gear_door');
  const skin = [], gearV = [];
  for (const g of mp.groups.filter(inFlight)) {   // (OD5: with the round tyres of the flying aircraft)
    const p = g.part >= 0 ? m.parts[g.part] : null; if (!p || !g.opaque) continue; const Mx = g.mover >= 0 ? P0[g.mover] : null; const d = g.opaque;
    if (gearMover(g.mover)) {
      for (let i = 0; i < d.pos.length; i += 3) { const v = Mx ? xform(Mx, [d.pos[i], d.pos[i + 1], d.pos[i + 2]]) : [d.pos[i], d.pos[i + 1], d.pos[i + 2]]; gearV.push({ v, part: p.id, mat: m.materials[d.mat[i / 3]].name, tyre: m.materials[d.mat[i / 3]].cls === 'tyre' }); } }
    else if (isSkin(p)) for (let i = 0; i < d.pos.length; i += 3) { const n = Mx ? xform(Mx, [d.nrm[i], d.nrm[i + 1], d.nrm[i + 2]]).map((x, k) => x - Mx[12 + k]) : [d.nrm[i], d.nrm[i + 1], d.nrm[i + 2]];
      if (n[1] < -0.3) skin.push(Mx ? xform(Mx, [d.pos[i], d.pos[i + 1], d.pos[i + 2]]) : [d.pos[i], d.pos[i + 1], d.pos[i + 2]]); }
  }
  const H = new Map(), key = (z) => Math.floor(z / 0.05);
  for (const s of skin) { const k = key(s[2]); if (!H.has(k)) H.set(k, []); H.get(k).push(s); }
  const envelope = (x, z) => { let y = Infinity; for (const k of [key(z) - 1, key(z), key(z) + 1]) for (const s of H.get(k) || []) if (Math.abs(s[2] - z) <= 0.05 && Math.abs(s[0] - x) <= 0.6 && s[1] < y) y = s[1]; return isFinite(y) ? y : null; };
  const worstBy = {}; let uncovered = 0;
  for (const g of gearV) { const y0 = envelope(g.v[0], g.v[2]); if (y0 == null) { uncovered++; continue; } const pro = y0 - g.v[1]; const k = (g.tyre ? 'tyre' : 'other') + ':' + g.part;
    if (!worstBy[k] || pro > worstBy[k].pro) worstBy[k] = { pro, at: g.v.map(r3), mat: g.mat }; }
  const tyreMax = Math.max(0, ...Object.entries(worstBy).filter(([k]) => k.startsWith('tyre')).map(([, v]) => v.pro));
  const otherMax = Math.max(0, ...Object.entries(worstBy).filter(([k]) => k.startsWith('other')).map(([, v]) => v.pro));
  const doc = TYRE_PROTRUSION[type];
  const tyreOK = doc ? tyreMax <= doc.max_m + 0.010 : tyreMax <= 0.010;
  check(type, 'gear retracted: only tyres protrude (documented amount)', tyreOK && otherMax <= 0.010,
    { tyre_max_protrusion_mm: Math.round(tyreMax * 1000), other_max_protrusion_mm: Math.round(otherMax * 1000), documented: doc || 'none (flush)', gear_vertices: gearV.length, without_skin_nearby: uncovered,
      per_part: Object.fromEntries(Object.entries(worstBy).map(([k, v]) => [k, { mm: Math.round(v.pro * 1000), material: v.mat, at: v.at }])) });
  // upward (fix round 3, finding S1): no retracted gear vertex above the airframe's UPPER skin. The skin height at the
  // vertex's plan position (x, z) is interpolated in the upward-facing triangles (mean vertex normal y > 0.3) of the
  // Fuselage / Wing / Flight controls / Powerplant installation parts whose plan projection contains it; the topmost one
  // counts (inside the fuselage outline that is the fuselage's upper half). SF50 fix round 2 failed it: the stowed
  // trailing-link end stood 3.5-4.5 mm above the wing upper skin at the root (a shield-shaped patch seen from above)
  {
    const upGrp = /^(Fuselage|Wing|Flight controls|Powerplant installation)$/, CELL = 0.05, TH = new Map(); let nUp = 0;
    const ck = (i, j) => i + ',' + j;
    for (const g of mp.groups) {
      const p = g.part >= 0 ? m.parts[g.part] : null; if (!p || !g.opaque || !upGrp.test(p.group || '') || gearMover(g.mover)) continue;
      const d = g.opaque, Mx = g.mover >= 0 ? P0[g.mover] : null;
      const V = (i) => Mx ? xform(Mx, [d.pos[3 * i], d.pos[3 * i + 1], d.pos[3 * i + 2]]) : [d.pos[3 * i], d.pos[3 * i + 1], d.pos[3 * i + 2]];
      const NY = (i) => Mx ? xform(Mx, [d.nrm[3 * i], d.nrm[3 * i + 1], d.nrm[3 * i + 2]])[1] - Mx[13] : d.nrm[3 * i + 1];
      for (let t = 0; t < d.idx.length; t += 3) {
        const a = d.idx[t], b = d.idx[t + 1], c = d.idx[t + 2]; if (NY(a) + NY(b) + NY(c) <= 0.9) continue;
        const T3 = [V(a), V(b), V(c)]; nUp++;
        const i0 = Math.floor(Math.min(T3[0][0], T3[1][0], T3[2][0]) / CELL), i1 = Math.floor(Math.max(T3[0][0], T3[1][0], T3[2][0]) / CELL);
        const j0 = Math.floor(Math.min(T3[0][2], T3[1][2], T3[2][2]) / CELL), j1 = Math.floor(Math.max(T3[0][2], T3[1][2], T3[2][2]) / CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = ck(i, j); if (!TH.has(k)) TH.set(k, []); TH.get(k).push(T3); }
      }
    }
    const topAt = (x, z) => { let best = -Infinity;
      for (const [A, B, C] of TH.get(ck(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
        const den = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]); if (Math.abs(den) < 1e-12) continue;
        const l1 = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / den, l2 = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / den, l3 = 1 - l1 - l2;
        if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue; best = Math.max(best, l1 * A[1] + l2 * B[1] + l3 * C[1]); }
      return isFinite(best) ? best : null; };
    const upBy = {}; let covered = 0, above = 0;
    for (const g of gearV) { const h = topAt(g.v[0], g.v[2]); if (h == null) continue; covered++; const pro = g.v[1] - h; if (pro > 0) above++; const k = g.part + ':' + g.mat;
      if (!upBy[k] || pro > upBy[k].pro) upBy[k] = { pro, at: g.v.map(r3) }; }
    const upMax = Math.max(-Infinity, ...Object.values(upBy).map(v => v.pro));
    check(type, 'gear retracted: no gear vertex above the upper skin', covered > 0 && above === 0,
      { vertices_above: above, worst_mm: isFinite(upMax) ? Math.round(upMax * 10000) / 10 : null, gear_vertices_under_skin: covered, gear_vertices: gearV.length, upward_skin_triangles: nUp,
        per_part_closest_mm: Object.fromEntries(Object.entries(upBy).sort((a, b) => b[1].pro - a[1].pro).slice(0, 6).map(([k, v]) => [k, { mm: Math.round(v.pro * 10000) / 10, at: v.at }])),
        note: 'mm = gear vertex height minus the topmost upward-facing skin at its plan position (negative = below the skin)' });
  }
  let low = { y: Infinity };
  for (const g of mp.groups.filter(inFlight)) { const d = g.opaque; if (!d) continue; const Mx = g.mover >= 0 ? P0[g.mover] : null; for (let i = 0; i < d.pos.length; i += 3) { const v = Mx ? xform(Mx, [d.pos[i], d.pos[i + 1], d.pos[i + 2]]) : [d.pos[i], d.pos[i + 1], d.pos[i + 2]]; if (v[1] < low.y) low = { y: v[1], part: g.key, at: v.map(r3) }; } }
  info(type, 'gear retracted: lowest point (report)', { lowest_y_m: r3(low.y), part: low.part, at: low.at });
  // PC-12 nose-gear housing closed with the gear up (fix round 3 iteration 3, finding F3; geometry only): seen from below
  // within the housing's plan footprint (1 cm cells, gear 0), no zinc-chromate liner and no gear part is the lowest surface
  // over an area - a bad cell whose four neighbours are bad too (an opening >= 3 cm across) fails; door gaps (4 mm, lines
  // one cell wide) are reported only. Iteration 2 failed it: its open strut slot (STA 2.905-3.135, +-0.08 m) showed the
  // bay liner (67 cells) and the stowed strut (143 cells)
  if (type === 'PC12' && mp.groups.some(q => q.key === 'nose_gear_housing')) {
    const H = mp.groups.find(q => q.key === 'nose_gear_housing').opaque.pos; let hx0 = Infinity, hx1 = -Infinity, hz = 0;
    for (let i = 0; i < H.length; i += 3) { hx0 = Math.min(hx0, H[i]); hx1 = Math.max(hx1, H[i]); hz = Math.max(hz, Math.abs(H[i + 2])); }
    const C = 0.01, nx = Math.floor((hx1 - hx0) / C), nz = Math.floor(2 * hz / C), N = nx * nz;
    const lowY = new Float64Array(N).fill(Infinity), bad = new Uint8Array(N), who = new Array(N).fill(null);
    for (const g of mp.groups) {
      const d = g.opaque; if (!d) continue; const Mx = g.mover >= 0 ? P0[g.mover] : null, gearPart = gearMover(g.mover);
      const V = (i) => Mx ? xform(Mx, [d.pos[3 * i], d.pos[3 * i + 1], d.pos[3 * i + 2]]) : [d.pos[3 * i], d.pos[3 * i + 1], d.pos[3 * i + 2]];
      for (let t = 0; t < d.idx.length; t += 3) {
        const A = V(d.idx[t]), B = V(d.idx[t + 1]), Cc = V(d.idx[t + 2]);
        const i0 = Math.max(0, Math.ceil((Math.min(A[0], B[0], Cc[0]) - hx0) / C - 0.5)), i1 = Math.min(nx - 1, Math.floor((Math.max(A[0], B[0], Cc[0]) - hx0) / C - 0.5));
        const j0 = Math.max(0, Math.ceil((Math.min(A[2], B[2], Cc[2]) + hz) / C - 0.5)), j1 = Math.min(nz - 1, Math.floor((Math.max(A[2], B[2], Cc[2]) + hz) / C - 0.5));
        if (i1 < i0 || j1 < j0) continue;
        const den = (B[2] - Cc[2]) * (A[0] - Cc[0]) + (Cc[0] - B[0]) * (A[2] - Cc[2]); if (Math.abs(den) < 1e-12) continue;
        const isBad = gearPart || m.materials[d.mat[d.idx[t]]].name === 'zinc_chromate';
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
          const x = hx0 + (i + 0.5) * C, z = -hz + (j + 0.5) * C;
          const l1 = ((B[2] - Cc[2]) * (x - Cc[0]) + (Cc[0] - B[0]) * (z - Cc[2])) / den, l2 = ((Cc[2] - A[2]) * (x - Cc[0]) + (A[0] - Cc[0]) * (z - Cc[2])) / den, l3 = 1 - l1 - l2;
          if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
          const y = l1 * A[1] + l2 * B[1] + l3 * Cc[1], k = i * nz + j;
          if (y < lowY[k]) { lowY[k] = y; bad[k] = isBad ? 1 : 0; who[k] = g.key; }
        }
      }
    }
    const og = m.originGl[2]; let nBad = 0, nInner = 0; const byPart = {}, ext = { sta: [Infinity, -Infinity], bl: [Infinity, -Infinity] };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const k = i * nz + j; if (!bad[k]) continue; nBad++; byPart[who[k]] = (byPart[who[k]] || 0) + 1;
      const sta = og - (hx0 + (i + 0.5) * C), bl = -hz + (j + 0.5) * C; ext.sta = [Math.min(ext.sta[0], sta), Math.max(ext.sta[1], sta)]; ext.bl = [Math.min(ext.bl[0], bl), Math.max(ext.bl[1], bl)];
      if (i > 0 && i < nx - 1 && j > 0 && j < nz - 1 && bad[k - nz] && bad[k + nz] && bad[k - 1] && bad[k + 1]) nInner++; }
    check(type, 'gear retracted: nose-gear housing closed from below (no liner / gear area in its footprint)', nInner === 0,
      { cells_1cm: N, bad_cells: nBad, bad_cells_inside_an_area: nInner, by_part: byPart, extent: nBad ? { sta: ext.sta.map(r3), bl: ext.bl.map(r3) } : null,
        footprint_sta: [r3(og - hx1), r3(og - hx0)], footprint_half_width_m: r3(hz), note: 'bad = the lowest surface is zinc_chromate or a gear / brace part; single-cell lines are door gaps (4 mm)' });
  }
  // ---- 7. light anchors: nothing the GLB names is dropped; the documented anti-collision count is drawn
  const { json } = parseGLB(buf);
  const named = new Set(); for (const n of json.nodes || []) { const e = n.extras && n.extras.light; if (e) named.add(typeof e === 'string' ? e : e.kind); }
  for (const p of m.parts) { const A = p.extras && (p.extras.light_anchors || (p.extras.info && p.extras.info.light_anchors)); if (A) for (const k of Object.keys(A)) named.add(k); }
  const dropped = [...named].filter(k => !m.lights[k]);
  check(type, 'light anchors: every light the model names is kept', dropped.length === 0, { named: [...named].sort(), dropped, kinds_drawn: KINDS.filter(k => m.lights[k]), kept_not_drawn: Object.keys(m.lights).filter(k => m.lights[k] && !KINDS.includes(k)) });
  const AC = ANTICOLLISION[type]; const acl = ['beaconTop', 'beaconBot', 'strobeL', 'strobeR', 'strobeTail'].filter(k => m.lights[k]);
  if (AC) check(type, 'anti-collision lights drawn = documented count', acl.length === AC.n, { drawn: acl, documented: AC.n, src: AC.src });
  if (type === 'PC12') {   // OD5: the landing lights are the LED lamps the model carries on its two main legs (until then the model had none and the
    // registry put them under the wings), apart from the nose-strut lamp (taxi); each anchor lies on a lens of its leg
    const L1 = m.lights.landL, R1 = m.lights.landR, Tx = m.lights.taxi, lensAt = (L) => { let d = Infinity; for (const g of m.groups) if (g.mover === L.part && g.glass) for (let i = 0; i < g.glass.pos.length; i += 3) if (m.materials[g.glass.mat[i / 3]].name === 'lens') d = Math.min(d, Math.hypot(g.glass.pos[i] - L.p[0], g.glass.pos[i + 1] - L.p[1], g.glass.pos[i + 2] - L.p[2])); return d; };
    const id = (L) => (L && L.part >= 0 ? m.parts[L.part].id : null);
    check(type, 'landing lights on the two main legs, taxi light on the nose leg, each on a lens of its leg', !!(L1 && R1 && Tx) && id(L1) === 'gear_main_L' && id(R1) === 'gear_main_R' && /^gear_nose/.test(id(Tx) || '') && Math.abs(L1.p[2] + R1.p[2]) < 0.01 && lensAt(L1) < 0.03 && lensAt(R1) < 0.03,
      { landL: L1 && { p: L1.p.map(r3), part: id(L1), lens_mm: Math.round(lensAt(L1) * 1000) }, landR: R1 && { p: R1.p.map(r3), part: id(R1), lens_mm: Math.round(lensAt(R1) * 1000) }, taxi: Tx && { p: Tx.p.map(r3), part: id(Tx) }, src: L1 && L1.src });
  }
  // ---- 8. registration panels: every builder field kept
  const regSrc = m.parts.filter(p => p.extras && p.extras.info && p.extras.info.reg_panel);
  if (regSrc.length) {
    const miss = [];
    for (const p of regSrc) { const r = p.extras.info.reg_panel, q = m.regPanels.find(x => x.part === p.id); if (!q) { miss.push(p.id + ': panel'); continue; }
      for (const [k, v] of Object.entries(r)) { const kk = k === 'text_dir' ? 'textDir' : k; if (k === 'axes') continue; if (q[kk] == null && v != null) miss.push(`${p.id}.${k}`); } }
    check(type, 'registration panels keep every builder field (blank; D1)', miss.length === 0, { panels: m.regPanels.map(q => ({ part: q.part, textDir: q.textDir && q.textDir.map(r3), length: q.length, height: q.height })), missing: miss });
  }
  // ---- 9. traffic frame: registry constants = the measured model; withModelFrame hands traffic the model's layout
  const F = MODELS[type].frame, meas = { L, span: S, H: Hh, xMain: bb[3], xNose: bb[3] - m.wheelbase, track: m.track, wheelbase: m.wheelbase };
  const fd = Object.fromEntries(Object.keys(meas).map(k => [k, r3(F[k] - meas[k])]));
  check(type, 'registry frame = measured model (5 mm)', Object.values(fd).every(v => Math.abs(v) <= 0.005), { registry: Object.fromEntries(Object.keys(meas).map(k => [k, F[k]])), measured: Object.fromEntries(Object.entries(meas).map(([k, v]) => [k, r3(v)])), diff_m: fd });
  const T0 = gaDims(type), T1 = withModelFrame(T0);
  const raw = { xMain: r3(T0.xMain - meas.xMain), xNose_wheel_from_nose: r3(T0.xNose - meas.xNose), track: r3(T0.track - meas.track), wheelbase: r3((T0.xMain - T0.xNose) - meas.wheelbase), L: r3(T0.L - meas.L) };
  info(type, 'gaDims class rule vs the model (what traffic used before withModelFrame)', { delta_m: raw, basis: T0.basis });
  const ok9 = Math.abs(T1.xMain - meas.xMain) < 0.006 && Math.abs(T1.xNose - meas.xNose) < 0.006 && Math.abs(T1.track - meas.track) < 0.006 && Math.abs(T1.L - meas.L) < 0.006 && T1.ant === T0.ant && T1.dimsBase === T0 && Object.isFrozen(T1);
  check(type, 'withModelFrame(gaDims) = the model frame (ground.js nose / tail / gear contacts, traffic.js antenna offset)', ok9,
    { xMain: T1.xMain, xNose: T1.xNose, track: T1.track, L: T1.L, ant_from_nose: T1.ant, antenna_to_main_m: r3(T1.xMain - T1.ant), before: { xMain: T0.xMain, xNose: T0.xNose, track: T0.track, antenna_to_main_m: r3(T0.xMain - T0.ant) } });
}

// ---- 10. type-specific shape checks
{
  const M = models.SF50;
  if (M) {
    const { m, mp } = M; const span2 = MODELS.SF50.frame.span / 2;
    // wing outline in the front view (fix round 2): upper / lower outline of wing_R per butt line vs AFM Fig 1-1; the
    // mid-line (root height) within 0.03 m, the slope within 0.5 deg (fix round 1's wing sat 0.10 m low: Z_LE0 inferred).
    // The AFM readings are local reference data (fix round 3, decision (b)): SKIP when the file is absent
    const A = AFM_SF50, LREF = 'refs/cache/local/models/afm_sf50_meas.json (AFM P/N 31452-001 Fig 1-1 front view; gitignored)';
    const wR = mp.groups.find(q => q.key === 'wing_R').opaque.pos; const bins = new Map();
    for (let i = 0; i < wR.length; i += 3) { const k = Math.round(wR[i + 2] / 0.01); const b = bins.get(k) || { n: 0, hi: -Infinity, lo: Infinity, bl: 0 }; b.n++; b.bl += wR[i + 2]; b.hi = Math.max(b.hi, wR[i + 1]); b.lo = Math.min(b.lo, wR[i + 1]); bins.set(k, b); }
    const rowsS = [...bins.values()].filter(b => b.n >= 30).map(b => ({ bl: b.bl / b.n, hi: b.hi, lo: b.lo })).sort((a, b) => a.bl - b.bl);
    const atS = (bl, k) => { for (let i = 1; i < rowsS.length; i++) if (rowsS[i].bl >= bl) { const a = rowsS[i - 1], b = rowsS[i], t = (bl - a.bl) / (b.bl - a.bl); return a[k] + t * (b[k] - a[k]); } return null; };
    const lsq = (X, Y) => { const n = X.length, sx = X.reduce((a, b) => a + b, 0), sy = Y.reduce((a, b) => a + b, 0), sxx = X.reduce((a, b) => a + b * b, 0), sxy = X.reduce((a, b, i) => a + b * Y[i], 0); const k1 = (n * sxy - sx * sy) / (n * sxx - sx * sx); return [(sy - k1 * sx) / n, k1]; };
    const OUTLINE = 'wing front-view outline vs AFM Fig 1-1: mid-line (root height) within 0.03 m, upper-line slope within 0.5 deg, top at BL 1.6 vs the fuselage max-width line within 0.04 m';
    if (!A) skip('SF50', OUTLINE, SKIP_LOCAL('afm_sf50_meas'));
    else {
    const upS = A.bl.map(b => atS(b, 'hi')), loS = A.bl.map(b => atS(b, 'lo'));
    const midOff = A.bl.map((b, i) => A.lo[i] == null ? null : (A.up[i] + A.lo[i]) / 2 - (upS[i] + loS[i]) / 2).filter(v => v != null);
    const mo = midOff.reduce((a, b) => a + b, 0) / midOff.length;
    const slM = Math.atan(lsq(A.bl, upS)[1]) * 180 / Math.PI, slA = Math.atan(lsq(A.bl, A.up)[1]) * 180 / Math.PI;
    let fusW = { hw: 0, y: 0 }; for (const q of mp.groups) { if (q.key !== 'fuselage' || !q.opaque) continue; const d = q.opaque.pos; for (let i = 0; i < d.length; i += 3) if (Math.abs(d[i] - (m.originGl[2] - 4.4)) < 0.03 && Math.abs(d[i + 2]) > fusW.hw) fusW = { hw: Math.abs(d[i + 2]), y: d[i + 1] }; }
    const relTop = fusW.y - atS(1.6, 'hi');
    check('SF50', OUTLINE, Math.abs(mo) <= 0.03 && Math.abs(slM - slA) <= 0.5 && Math.abs(relTop - A.top_below_maxwidth_bl1_6) <= 0.04,
      { bl: A.bl, model_upper: upS.map(r3), model_lower: loS.map(r3), afm_upper: A.up, afm_lower: A.lo, midline_offset_m: r3(mo), upper_slope_deg: { model: Math.round(slM * 100) / 100, afm: Math.round(slA * 100) / 100 },
        fuselage_max_width_wl_m: r3(fusW.y), wing_top_bl1_6_below_max_width_m: { model: r3(relTop), afm: A.top_below_maxwidth_bl1_6 }, src: LREF });
    }
    // upswept tip: the highest point outboard of the tip rib (|z| > 5.5) above the EXTRAPOLATED upper-surface line (least
    // squares over BL 3.5-5.4), the way the AFM Fig 1-1 front view is read (fix round 2: fix round 1 measured the rise
    // above the rib and cited Fig 1-1 for a >= 0.12 m limit; the figure shows ~0.06 m); and a pointed top (its chord)
    const [u0, u1] = lsq(rowsS.filter(r => r.bl >= 3.5 && r.bl <= 5.4).map(r => r.bl), rowsS.filter(r => r.bl >= 3.5 && r.bl <= 5.4).map(r => r.hi));
    for (const side of ['R', 'L']) {
      const g = mp.groups.find(q => q.key === 'wing_' + side), P = g.opaque.pos, sg = side === 'R' ? 1 : -1; let zmax = -1, top = { y: -1, bl: 0 };
      for (let i = 0; i < P.length; i += 3) { const z = P[i + 2] * sg; if (z > zmax) zmax = z; if (z > 5.5 && P[i + 1] > top.y) top = { y: P[i + 1], bl: z }; }
      const topX = []; for (let i = 0; i < P.length; i += 3) if (P[i + 2] * sg > 5.5 && top.y - P[i + 1] < 0.01) topX.push(P[i]);
      const topChord = Math.max(...topX) - Math.min(...topX);
      // lamps flush: the clear lens is an open patch whose boundary lies on the rim of the skin opening (within 2 mm of a
      // paint vertex: the old lamps were closed boxes standing on the cap, no boundary at all), and every lamp body
      // (light_*) sits behind the lens (a lens vertex within 30 mm)
      const paint = [], lensV = [], lampV = []; let lensTri = 0; const edges = new Map();
      for (const d of [g.opaque, g.glass]) { if (!d) continue; const nm = (i) => m.materials[d.mat[i]].name; const at = (i) => [d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]];
        for (let i = 0; i < d.pos.length / 3; i++) { if (d.pos[i * 3 + 2] * sg < 5.3) continue; const n = nm(i); if (/^paint_/.test(n)) paint.push(at(i)); else if (/^light_/.test(n)) lampV.push(at(i)); else if (n === 'lens') lensV.push(at(i)); }
        if (d === g.glass) for (let t = 0; t < d.idx.length; t += 3) { const tri = [d.idx[t], d.idx[t + 1], d.idx[t + 2]]; if (!tri.every(i => nm(i) === 'lens' && d.pos[i * 3 + 2] * sg >= 5.3)) continue; lensTri++;
          for (let e = 0; e < 3; e++) { const a = tri[e], b = tri[(e + 1) % 3]; const k = a < b ? a + ',' + b : b + ',' + a; edges.set(k, (edges.get(k) || 0) + 1); } } }
      const hash = (pts, c) => { const H2 = new Map(); for (const p of pts) { const k = p.map(v => Math.floor(v / c)).join(','); if (!H2.has(k)) H2.set(k, []); H2.get(k).push(p); } return H2; };
      const near = (H2, c, p) => { let best = Infinity; const q = p.map(v => Math.floor(v / c)); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++) for (const r of H2.get([q[0] + a, q[1] + b, q[2] + e].join(',')) || []) best = Math.min(best, Math.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2])); return best; };
      const HP = hash(paint, 0.01), HL = hash(lensV, 0.03); const gl = g.glass; let bnd = 0, worstRim = 0;
      for (const [k, n] of edges) if (n === 1) { for (const i of k.split(',').map(Number)) { bnd++; worstRim = Math.max(worstRim, near(HP, 0.01, [gl.pos[i * 3], gl.pos[i * 3 + 1], gl.pos[i * 3 + 2]])); } }
      let worstOff = 0; for (const p of lampV) worstOff = Math.max(worstOff, near(HL, 0.03, p));
      const flushOK = lensTri > 0 && bnd > 0 && worstRim <= 0.002 && lampV.length > 0 && worstOff <= 0.030;
      const rise = top.y - (u0 + u1 * top.bl);
      check('SF50', `wing tip ${side}: upswept, pointed tip at the 38.7 ft span, flush lenses`, Math.abs(zmax - span2) < 0.005 && topChord <= 0.08 && flushOK,
        { outermost_bl_m: r3(zmax), span2_m: span2, tip_top: { bl: r3(top.bl), wl: r3(top.y) }, model_rise_above_extrapolated_upper_line_m: r3(rise), top_chord_m: r3(topChord), lens_triangles: lensTri, lens_boundary_vertices: bnd, worst_lens_rim_to_skin_m: r3(worstRim), lamp_vertices: lampV.length, worst_lamp_to_lens_m: r3(worstOff),
          limits: 'outermost = span / 2 +-5 mm [obs 38.7 ft]; top chord <= 0.08 m (a point, not the fix-round-1 0.265 m square plate) [inf: Cirrus photos]; lens = an open patch in the skin opening (rim within 2 mm), lamps behind it (within 30 mm)' });
      // the tip height vs the AFM front view (fix round 3: the reading is local reference data, SKIP when absent)
      const RISE = `wing tip ${side}: rise above the extrapolated upper-surface line vs AFM Fig 1-1 front view`;
      if (!A) skip('SF50', RISE, SKIP_LOCAL('afm_sf50_meas'));
      else check('SF50', RISE, rise >= A.tip_rise[0] && rise <= A.tip_rise[1], { model_rise_m: r3(rise), limits_m: A.tip_rise, src: LREF });
    }
    // nacelle: D inlet with a raised lip (waist behind it) and fillets into the spine
    const g = mp.groups.find(q => q.key === 'nacelle'), P = g.opaque.pos;
    const og = m.originGl[2];   // local x = origin station - FS
    const atFS = (fs) => { let w = 0; for (let i = 0; i < P.length; i += 3) { const m2 = m.materials[g.opaque.mat[i / 3]].name; if (m2 !== 'paint_white' && m2 !== 'inlet_lip') continue; if (Math.abs(P[i] - (og - fs)) < 0.012 && P[i + 1] > 1.9) w = Math.max(w, Math.abs(P[i + 2])); } return w; };
    const lipW = atFS(5.92), waistW = atFS(6.03), cowlW = atFS(6.80);
    // geometry only (fix round 3 iteration 2, finding F1: the AFM plan half-width is local reference data, no longer a
    // committed threshold): the lip stands >= 10 mm proud of the waist behind it, the fillet foot is >= 0.05 m wider than
    // the waist (the cowl blends into the spine)
    check('SF50', 'nacelle: raised D lip (waist behind it) and fillets into the fuselage spine', lipW - waistW >= 0.010 && cowlW >= waistW + 0.05,
      { half_width_m: { lip_FS5_92: r3(lipW), waist_FS6_03: r3(waistW), cowl_with_fillet_FS6_80: r3(cowlW) }, limits: 'lip - waist >= 0.010 m; fillet foot >= waist + 0.05 m [inf]' });
    // the cowl's fillet foot vs the AFM plan view (local reference data: SKIP when absent)
    const NAC_AFM = 'nacelle: fillet foot wider than the AFM Fig 1-1 plan-view cowl half-width + 0.05 m';
    if (!A || A.plan_cowl_half_width_m == null) skip('SF50', NAC_AFM, SKIP_LOCAL('afm_sf50_meas'));
    else check('SF50', NAC_AFM, cowlW >= A.plan_cowl_half_width_m + 0.05, { cowl_with_fillet_FS6_80_m: r3(cowlW), margin_over_afm_m: r3(cowlW - A.plan_cowl_half_width_m), src: LREF });
  }
  const Q = models.PC12;
  if (Q) {
    const { m, mp } = Q; const og = m.originGl[2], STA = (x) => og - x;   // local x -> pc12 station (glTF Z = STA)
    const D = PILATUS_PC12, LREF = 'refs/cache/local/models/pilatus_pc12_meas.json (drawing 190.10.40.432 digitised; gitignored)';
    const part = (id) => mp.groups.find(q => q.key === id);
    const box = (d) => { if (!d || !d.pos.length) return null; const b = [Infinity, Infinity, -Infinity, -Infinity, 0]; for (let i = 0; i < d.pos.length; i += 3) { b[0] = Math.min(b[0], d.pos[i]); b[1] = Math.min(b[1], d.pos[i + 1]); b[2] = Math.max(b[2], d.pos[i]); b[3] = Math.max(b[3], d.pos[i + 1]); b[4] += d.pos[i + 2]; } b[4] /= d.pos.length / 3; return b; };
    // plane section x = STA of the opaque skins of the given parts (rest pose, local frame) -> points [[WL, BL], ...]; with
    // segs = true the section segments [[WL, BL, WL, BL], ...] (one per cut triangle)
    const slice = (keys, sta, segs = false) => { const X = og - sta, out = [];
      for (const q of mp.groups) { if (!keys.includes(q.key)) continue; for (const dd of [q.opaque, q.glass]) { if (!dd) continue; const P = dd.pos, I = dd.idx;
        for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, da = P[a] - X, db = P[b] - X, dc = P[c] - X;
          if ((da > 0 && db > 0 && dc > 0) || (da < 0 && db < 0 && dc < 0)) continue; const pts = [];
          for (const [u, v, du, dv] of [[a, b, da, db], [b, c, db, dc], [c, a, dc, da]]) if ((du < 0) !== (dv < 0)) { const k = du / (du - dv); pts.push([P[u + 1] + k * (P[v + 1] - P[u + 1]), P[u + 2] + k * (P[v + 2] - P[u + 2])]); }
          if (segs) { if (pts.length === 2) out.push([...pts[0], ...pts[1]]); } else out.push(...pts); } } }
      return out; };
    const segDist = (S, z, y) => { let best = Infinity;   // distance from (WL z, |BL| y) to the nearest section segment (|BL|)
      for (const [z1, b1, z2, b2] of S) { const y1 = Math.abs(b1), y2 = Math.abs(b2), dz = z2 - z1, dy = y2 - y1, L2 = dz * dz + dy * dy;
        const t = L2 > 0 ? Math.max(0, Math.min(1, ((z - z1) * dz + (y - y1) * dy) / L2)) : 0; best = Math.min(best, Math.hypot(z1 + t * dz - z, y1 + t * dy - y)); }
      return best; };
    const FUS = ['fus_fwd', 'fus_center', 'fus_aft'];
    const lerp = (arr, x) => { for (let i = 1; i < arr.length; i++) if (arr[i][0] >= x) { const a = arr[i - 1], b = arr[i]; return a[1] + (x - a[0]) / (b[0] - a[0]) * (b[1] - a[1]); } return null; };
    // cabin windows per side (geometry only, no reference data): glass clusters of glazing_cabin + door / exit windows
    const g = part('glazing_cabin'); const P = g.glass ? g.glass.pos : g.opaque.pos; const cl = [];
    for (let i = 0; i < P.length; i += 3) { const p = [P[i], P[i + 1], P[i + 2]]; let c = cl.find(c => Math.abs((c.x0 + c.x1) / 2 - p[0]) < 0.25 && Math.sign(c.z) === Math.sign(p[2]));
      if (!c) { c = { x0: p[0], x1: p[0], y0: p[1], y1: p[1], z: p[2] }; cl.push(c); } c.x0 = Math.min(c.x0, p[0]); c.x1 = Math.max(c.x1, p[0]); c.y0 = Math.min(c.y0, p[1]); c.y1 = Math.max(c.y1, p[1]); }
    const doorWin = (id) => { const q = part(id); return q && q.glass && q.glass.pos.length ? Math.sign(q.glass.pos[2]) : 0; };
    const port = cl.filter(c => c.z < 0).length, stbd = cl.filter(c => c.z > 0).length;
    const dAir = doorWin('door_airstair'), dCargo = doorWin('door_cargo'), dExit = doorWin('exit_hatch');
    const portTot = port + (dAir < 0) + (dCargo < 0) + (dExit < 0), stbdTot = stbd + (dAir > 0) + (dCargo > 0) + (dExit > 0);
    check('PC12', 'cabin windows per side vs the Pilatus NGX drawings', portTot === 4 && stbdTot === 5 && !dAir,
      { port_fixed: port, starboard_fixed: stbd, airstair_door_window: !!dAir, cargo_door_window: !!dCargo, exit_window: !!dExit, port_total: portTot, starboard_total: stbdTot, pilatus: 'port 3 + cargo-door window, no airstair-door window (4); starboard 5 incl. the exit (MBP p.2, p.5, p.9)', window_count_excess: Math.abs(portTot - 4) + Math.abs(stbdTot - 5) });
    // P1 (fix round 3; geometry only): the belly fairing covers the wing - no wing-skin vertex below the fairing's lower
    // surface inside 0.98 of the fairing's local half-width (fix round 2 with the 6.2 deg dihedral: the wing hung up to 65 mm
    // below it from STA 5.4 to 6.8)
    {
      // (OD5: the newest PC-12's fairing also carries the fillets ABOVE the wing root, out to BL 1.2: 'lower surface' and half-width are those of its
      // downward-facing shell, normal y < -0.3)
      const bf = part('belly_fairing').opaque, BP = bf.pos, CELL = 0.05, grid = new Map(), dn = (i) => bf.nrm[3 * i + 1] < -0.3, BI = []; for (let t = 0; t < bf.idx.length; t += 3) if (dn(bf.idx[t]) && dn(bf.idx[t + 1]) && dn(bf.idx[t + 2])) BI.push(bf.idx[t], bf.idx[t + 1], bf.idx[t + 2]);
      let x0 = Infinity, x1 = -Infinity; const hw = new Map();
      for (const v of BI) { const i = 3 * v; x0 = Math.min(x0, BP[i]); x1 = Math.max(x1, BP[i]); const k = Math.round(BP[i] / 0.02); hw.set(k, Math.max(hw.get(k) || 0, Math.abs(BP[i + 2]))); }
      for (let t = 0; t < BI.length; t += 3) { const T3 = [BI[t], BI[t + 1], BI[t + 2]].map(i => [BP[3 * i], BP[3 * i + 1], BP[3 * i + 2]]);
        const i0 = Math.floor(Math.min(...T3.map(v => v[0])) / CELL), i1 = Math.floor(Math.max(...T3.map(v => v[0])) / CELL), j0 = Math.floor(Math.min(...T3.map(v => v[2])) / CELL), j1 = Math.floor(Math.max(...T3.map(v => v[2])) / CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(T3); } }
      const lowAt = (x, z) => { let lo = Infinity; for (const [A, B, C] of grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []) {
        const den = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]); if (Math.abs(den) < 1e-12) continue;
        const l1 = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / den, l2 = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / den, l3 = 1 - l1 - l2;
        if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue; lo = Math.min(lo, l1 * A[1] + l2 * B[1] + l3 * C[1]); } return lo; };
      let n = 0, below = 0, worst = { d: -Infinity };
      for (const id of ['wing_L', 'wing_R']) { const W = part(id).opaque.pos;
        for (let i = 0; i < W.length; i += 3) { const x = W[i]; if (x < x0 || x > x1) continue; const h = hw.get(Math.round(x / 0.02)) || 0; if (Math.abs(W[i + 2]) > 0.98 * h) continue;
          const lo = lowAt(x, W[i + 2]); if (!isFinite(lo)) continue; n++; const d = lo - W[i + 1]; if (d > 0.001) below++; if (d > worst.d) worst = { d, at: [r3(STA(x)), r3(W[i + 2]), r3(W[i + 1])] }; } }
      check('PC12', 'belly fairing covers the wing (no wing vertex below the fairing within its width)', n > 0 && below === 0,
        { wing_vertices_within_fairing: n, below_fairing: below, worst_mm: Math.round(worst.d * 1000 * 10) / 10, worst_at_sta_bl_wl: worst.at, fairing_sta: [r3(STA(x1)), r3(STA(x0))], note: 'mm = fairing lower surface minus the wing vertex (positive = the wing hangs below the fairing)' });
    }
    // F2 (fix round 3 iteration 2; geometry only): the cabin floor is one flat panel, as wide as the sourced 1.30 m (pc12/CLAUDE.md
    // 'cabin floor 1.30') within 2 %, and no cabin item (seat rails, lining, seats) dips below its top; the meta's floor-width
    // check (build_pc12_variant.py patch_verify) agrees. The fix-round-3 build failed all three: 1.257 m, top WL 1.244 ->
    // 1.371 aft (pc12's planar panel warped by the station-wise loft map), seat rails 65 mm / lining 40 mm below it
    {
      // (OD5: the newest PC-12's floor is a part of its own, 'cabin_floor': floor panels with a carpet runner on them; the other cabin parts stand on it)
      const FLOOR = /^(floor_panel|carpet\w*)$/, g = part('cabin_floor'), d = g.opaque, nm = (i) => m.materials[d.mat[i]].name, other = [], CELL = 0.05, grid = new Map(), face = [];
      // the panel's upward-facing triangles (all three vertex normals up), hashed in plan (local x, z); the floor top at a
      // plan point = the highest of them there (works for a warped panel too)
      for (let t = 0; t < d.idx.length; t += 3) { const I3 = [d.idx[t], d.idx[t + 1], d.idx[t + 2]]; if (!I3.every(i => FLOOR.test(nm(i)) && d.nrm[3 * i + 1] > 0.5)) continue;
        const T3 = I3.map(i => [d.pos[3 * i], d.pos[3 * i + 1], d.pos[3 * i + 2]]); face.push(...T3);
        const i0 = Math.floor(Math.min(...T3.map(v => v[0])) / CELL), i1 = Math.floor(Math.max(...T3.map(v => v[0])) / CELL), j0 = Math.floor(Math.min(...T3.map(v => v[2])) / CELL), j1 = Math.floor(Math.max(...T3.map(v => v[2])) / CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(T3); } }
      const highAt = (x, z) => { let hi = -Infinity; for (const [A, B, C] of grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []) {
        const den = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]); if (Math.abs(den) < 1e-12) continue;
        const l1 = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / den, l2 = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / den, l3 = 1 - l1 - l2;
        if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue; hi = Math.max(hi, l1 * A[1] + l2 * B[1] + l3 * C[1]); } return hi; };
      for (const q of mp.groups.filter(q => /^(cabin_interior|seat_pax\d)$/.test(q.key))) { const o = q.opaque; for (let i = 0; i < o.pos.length; i += 3) other.push([o.pos[i], o.pos[i + 1], o.pos[i + 2]]); }
      const ys = face.map(v => v[1]), yTop = Math.max(...ys), flat = yTop - Math.min(...ys);
      // the width at STA 6: where a line across finds the floor (OD5: the imported cabin is simplified, a flat panel has vertices only at its rim)
      let w0 = Infinity, w1 = -Infinity; for (let z = -1.2; z <= 1.2; z += 0.005) if (isFinite(highAt(og - 6.0, z))) { w0 = Math.min(w0, z); w1 = Math.max(w1, z); } const width = Math.max(0, w1 - w0);
      let n = 0, worst = 0, at = null; for (const [x, y, z] of other) { const h = highAt(x, z); if (!isFinite(h)) continue; if (y < h - 0.003) { n++; if (h - y > worst) { worst = h - y; at = [r3(STA(x)), r3(z), r3(y)]; } } }
      const mf = JSON.parse(fs.readFileSync(fileURLToPath(MODELS.PC12.meta), 'utf8')), mc = (mf.checks || []).find(c => /^Cabin floor width/.test(c.check));
      const tol = 0.02 * 1.30, metaOK = !!mc && (mc.kind === 'min' ? mc.model >= mc.official : Math.abs(mc.model - 1.30) <= tol);   // (OD5: the newest model checks the room for the sourced width: at least 1.30 m)
      check('PC12', 'cabin floor: one flat panel at least as wide as the sourced 1.30 m (2 %), no cabin item below its top; meta floor-width check', flat <= 0.002 && width >= 1.30 - tol && n === 0 && metaOK,
        { floor_top_wl: r3(yTop), top_face_spread_mm: Math.round(flat * 10000) / 10, width_at_sta6_m: r3(width), sourced_m: 1.30, tolerance_m: r3(tol), cabin_vertices_below_floor_top: n, worst_mm: Math.round(worst * 1000), worst_at_sta_bl_wl: at,
          meta_check: mc ? { check: mc.check, model: mc.model, delta_mm: mc.delta_mm } : 'missing', src: 'pc12/CLAUDE.md sourced facts: cabin 5.16 x 1.52 x 1.47 m, floor 1.30 m' });
      // F4 (iteration 3): nothing else rises through the carpet - inside the floor's plan footprint (2 cm cells, rest pose) no
      // opaque surface of a non-cabin part lies between the floor top and 0.15 m above it. Iteration 2 failed it: the wing's
      // carry-through upper skin came up to 14 mm through the carpet over STA 5.80-6.46, |BL| <= 0.64 (0.74 m2, 0.32 m2 in the aisle)
      {
        const C2 = 0.02, fx = face.map(v => v[0]), fz = face.map(v => v[2]), X0 = Math.min(...fx), X1 = Math.max(...fx), Z0 = Math.max(-0.64, Math.min(...fz)), Z1 = Math.min(0.64, Math.max(...fz));   // (OD5: the 2-cm cells whose centres lie within the sourced floor width, |BL| <= 0.65; the cargo door's inner face stands on that line, on the panel's edge)
        const hit = new Map(); let tris = 0;
        for (const q of mp.groups) {
          if (m.parts[q.part].group === 'Interior' || !q.opaque) continue; const P = q.opaque.pos, I = q.opaque.idx;
          for (let t = 0; t < I.length; t += 3) {
            const A = [P[3 * I[t]], P[3 * I[t] + 1], P[3 * I[t] + 2]], B = [P[3 * I[t + 1]], P[3 * I[t + 1] + 1], P[3 * I[t + 1] + 2]], Cc = [P[3 * I[t + 2]], P[3 * I[t + 2] + 1], P[3 * I[t + 2] + 2]];
            if (Math.max(A[1], B[1], Cc[1]) <= yTop || Math.min(A[1], B[1], Cc[1]) > yTop + 0.15) continue;
            const i0 = Math.ceil((Math.max(X0, Math.min(A[0], B[0], Cc[0])) - X0) / C2), i1 = Math.floor((Math.min(X1, Math.max(A[0], B[0], Cc[0])) - X0) / C2);
            const j0 = Math.ceil((Math.max(Z0, Math.min(A[2], B[2], Cc[2])) - Z0) / C2), j1 = Math.floor((Math.min(Z1, Math.max(A[2], B[2], Cc[2])) - Z0) / C2);
            if (i1 < i0 || j1 < j0) continue; tris++;
            const den = (B[2] - Cc[2]) * (A[0] - Cc[0]) + (Cc[0] - B[0]) * (A[2] - Cc[2]); if (Math.abs(den) < 1e-12) continue;
            for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
              const x = X0 + i * C2, z = Z0 + j * C2;
              const l1 = ((B[2] - Cc[2]) * (x - Cc[0]) + (Cc[0] - B[0]) * (z - Cc[2])) / den, l2 = ((Cc[2] - A[2]) * (x - Cc[0]) + (A[0] - Cc[0]) * (z - Cc[2])) / den, l3 = 1 - l1 - l2;
              if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9 || !isFinite(highAt(x, z))) continue;
              const h = l1 * A[1] + l2 * B[1] + l3 * Cc[1] - yTop; if (h <= 0.0005 || h > 0.15) continue;
              const k = i + ',' + j, o = hit.get(k); if (!o || h > o.h) hit.set(k, { h, part: q.key, at: [r3(STA(x)), r3(z)] });
            }
          }
        }
        const hv = [...hit.values()], byP = {}; for (const v of hv) byP[v.part] = (byP[v.part] || 0) + 1;
        const worstH = hv.reduce((a, v) => (v.h > a.h ? v : a), { h: 0 }), aisle = hv.filter(v => Math.abs(v.at[1]) < 0.25).length;
        check('PC12', 'cabin floor: no other part rises through the carpet (floor footprint, up to 0.15 m above its top)', hv.length === 0,
          { cells_2cm: hv.length, area_m2: Math.round(hv.length * C2 * C2 * 1000) / 1000, aisle_cells: aisle, by_part: byP, worst_mm: Math.round(worstH.h * 10000) / 10, worst_at_sta_bl: worstH.at || null,
            candidate_triangles: tris, floor_top_wl: r3(yTop) });
      }
    }
    if (!D) {
      for (const name of ['cabin window / door / exit stations and water lines vs Pilatus drawing 190.10.40.432 + MBP p.5 (+-0.03 m)', 'wing front-view silhouette (dihedral, winglet) vs Pilatus drawing 190.10.40.432',
        'fuselage profile (crown / keel) vs Pilatus drawing 190.10.40.432 side view', 'aft-fuselage underside vs Pilatus drawing 190.10.40.432 side view', 'fuselage half-breadth vs Pilatus drawing 190.10.40.432 plan view',
        'fuselage sections vs Pilatus drawing 190.10.40.432 body plan', 'dorsal fin start and top edge vs Pilatus drawing 190.10.40.432 side view', 'winglet side view vs Pilatus drawing 190.10.40.432',
        'cabin crown / wing height above the ground vs Pilatus drawing 190.10.40.432']) skip('PC12', name, SKIP_LOCAL('pilatus_pc12_meas'));
    } else {
      const L = D.layout;
      // stations (fix round 2) and, since fix round 3, the absolute water lines: every window / door centre vs the drawing
      const meas = { port_windows: cl.filter(c => c.z < 0).map(c => STA((c.x0 + c.x1) / 2)).sort((a, b) => a - b), stbd_windows: cl.filter(c => c.z > 0).map(c => STA((c.x0 + c.x1) / 2)).sort((a, b) => a - b) };
      const bAir = box(part('door_airstair') && part('door_airstair').opaque), bCargo = box(part('door_cargo') && part('door_cargo').opaque), bExit = box(part('exit_hatch') && part('exit_hatch').opaque);
      const bCw = box(part('door_cargo') && part('door_cargo').glass), bEw = box(part('exit_hatch') && part('exit_hatch').glass);
      meas.airstair = bAir && STA((bAir[0] + bAir[2]) / 2); meas.cargo = bCargo && STA((bCargo[0] + bCargo[2]) / 2); meas.exit = bExit && STA((bExit[0] + bExit[2]) / 2);
      meas.cargo_window = bCw && STA((bCw[0] + bCw[2]) / 2); meas.exit_window = bEw && STA((bEw[0] + bEw[2]) / 2);
      meas.airstair_wl = bAir && (bAir[1] + bAir[3]) / 2; meas.cargo_wl = bCargo && (bCargo[1] + bCargo[3]) / 2;
      const winWL = cl.map(c => (c.y0 + c.y1) / 2), winH = cl.map(c => c.y1 - c.y0), winW = cl.map(c => c.x1 - c.x0);
      const dev = []; let maxDev = 0; const cmp = (k, a, b, tol = 0.03) => { if (a != null && b != null) maxDev = Math.max(maxDev, Math.abs(a - b)); if (a == null || b == null || Math.abs(a - b) > tol) dev.push(`${k}: model ${a == null ? '-' : r3(a)} vs ${b}`); };
      cmp('airstair door', meas.airstair, L.port.airstair); cmp('cargo door', meas.cargo, L.port.cargo); cmp('cargo-door window', meas.cargo_window, L.port.cargo_window); cmp('exit', meas.exit, L.stbd.exit); cmp('exit window', meas.exit_window, L.stbd.exit_window);
      if (meas.port_windows.length !== L.port.windows.length) dev.push('port windows ' + meas.port_windows.length); else L.port.windows.forEach((w, i) => cmp('port window ' + (i + 1), meas.port_windows[i], w));
      if (meas.stbd_windows.length !== L.stbd.windows.length) dev.push('starboard windows ' + meas.stbd_windows.length); else L.stbd.windows.forEach((w, i) => cmp('starboard window ' + (i + 1), meas.stbd_windows[i], w));
      for (const v of winWL) cmp('window centre WL', v, L.window_wl);
      cmp('airstair door centre WL (sourced 1.35 m opening on the drawn centre)', meas.airstair_wl, L.door_wl.airstair); cmp('cargo door centre WL', meas.cargo_wl, L.door_wl.cargo);
      // the glass runs 10 mm under the seal all round (pc12 build_glazing: trim at the outline + 0.010)
      for (const v of winH) cmp('window outline height (glass - 0.02)', v - 0.02, L.window_h, 0.02); for (const v of winW) cmp('window outline width (glass - 0.02)', v - 0.02, L.window_w, 0.02);
      check('PC12', 'cabin window / door / exit stations and water lines vs Pilatus drawing 190.10.40.432 + MBP p.5 (+-0.03 m)', dev.length === 0,
        { n_deviations: dev.length, max_dev_mm: Math.round(maxDev * 1000), deviations: dev, measured: Object.fromEntries(Object.entries(meas).map(([k, v]) => [k, Array.isArray(v) ? v.map(r3) : v == null ? null : r3(v)])), window_centre_wl_m: [...new Set(winWL.map(r3))], window_glass_wh_m: [r3(Math.max(...winW)), r3(Math.max(...winH))], reference: LREF });
      // fuselage profile (fix round 3, finding P2): crown (BL 0) and keel (lowest skin within BL +-0.25: the nose-gear bay
      // is open at BL 0) at stations from the windshield to the tail cone vs the drawing's side view; 2 cm
      const stations = [3.3, 3.6, 3.9, 4.2, 4.6, 5.0, 6.0, 7.0, 8.0, 8.6, 9.0, 9.4, 9.75, 10.25, 10.8, 11.3, 11.85, 12.3, 12.9];
      const prof = { crown: {}, keel: {}, half_breadth: {} };
      for (const x of stations) { const S = slice(FUS, x); if (!S.length) continue;
        const cr = S.filter(p => Math.abs(p[1]) < 0.03), kl = S.filter(p => Math.abs(p[1]) < 0.25);
        if (cr.length) prof.crown[x] = [Math.max(...cr.map(p => p[0])), lerp(D.side.crown, x)];
        if (kl.length && !(x > 5.25 && x < 7.45)) prof.keel[x] = [Math.min(...kl.map(p => p[0])), lerp(D.side.keel, x)];   // keel hidden by the belly fairing on the drawing
        prof.half_breadth[x] = [Math.max(...S.map(p => Math.abs(p[1]))), lerp(D.plan.half_breadth, x)]; }
      const devs = (o, f = () => true) => Object.fromEntries(Object.entries(o).filter(([x]) => f(+x)).map(([x, [mv, dv]]) => [x, Math.round((mv - dv) * 1000)]));
      const mx = (o) => Math.max(0, ...Object.values(o).map(Math.abs));
      const dCrown = devs(prof.crown), dKeelFwd = devs(prof.keel, x => x <= 8.23), dAft = devs(prof.keel, x => x > 8.23), dHb = devs(prof.half_breadth);
      check('PC12', 'fuselage profile (crown / keel) vs Pilatus drawing 190.10.40.432 side view', mx(dCrown) <= 20 && mx(dKeelFwd) <= 20,
        { crown_dev_mm: dCrown, keel_dev_mm: dKeelFwd, max_mm: Math.max(mx(dCrown), mx(dKeelFwd)), limit_mm: 20, note: 'model - drawing; fix round 2: crown and keel 139 mm low along the cabin', reference: LREF });
      check('PC12', 'aft-fuselage underside vs Pilatus drawing 190.10.40.432 side view', mx(dAft) <= 50 && Object.keys(dAft).length >= 6,
        { underside_dev_mm: dAft, max_mm: mx(dAft), limit_mm: 50, note: 'FR30 aft (strake-hidden span bridged straight on the drawing); fix round 2: up to 339 mm low at FR38', reference: LREF });
      check('PC12', 'fuselage half-breadth vs Pilatus drawing 190.10.40.432 plan view', mx(dHb) <= 20,
        { half_breadth_dev_mm: dHb, max_mm: mx(dHb), limit_mm: 20, note: 'fix round 2: up to 232 mm wider aft of FR33', reference: LREF });
      // body plan: every drawn outline point of the frames FR10..FR38 against the model's section (nearest point), rms / max
      const secs = {}; let worstSec = 0, worstRms = 0;
      for (const [name, sec] of Object.entries(D.sections)) { if (name === 'EF2' || name === 'FR40') continue;   // EF2: pc12's cowling (kept); FR40 crowded by dorsal / strakes
        const x = Array.isArray(sec.sta) ? 6.0 : sec.sta, S = slice([...FUS, 'glazing_flightdeck'], x, true); if (!S.length) continue;
        // the keel's nose-gear bay opening (STA 3.02-4.26, |BL| < 0.14; doors in the housing below) is not on the drawing's frames
        const pts = sec.outline.filter(([y, z]) => !(x > 2.95 && x < 4.3 && y < 0.2 && z < 1.0));
        const d = pts.map(([y, z]) => segDist(S, z, y));
        const rms = Math.sqrt(d.reduce((a, b) => a + b * b, 0) / d.length), dmax = Math.max(...d);
        secs[name] = { sta: r3(x), rms_mm: Math.round(rms * 1000), max_mm: Math.round(dmax * 1000), n: d.length }; worstRms = Math.max(worstRms, rms); worstSec = Math.max(worstSec, dmax); }
      check('PC12', 'fuselage sections vs Pilatus drawing 190.10.40.432 body plan', worstRms <= 0.015 && worstSec <= 0.04,
        { worst_rms_mm: Math.round(worstRms * 1000), worst_max_mm: Math.round(worstSec * 1000), sections: secs, limits_mm: { rms: 15, max: 40 }, note: 'drawn outline points (labels, dorsal fin and strakes removed) to the model section (fuselage skins + windshield); EF2 (pc12 cowling, kept) and FR40 (crowded) not scored; the keel inside the nose-gear bay opening skipped', reference: LREF });
      // dorsal fin (finding P2: started ~1.35 m too far aft): first station whose slice rises 1 cm above the crown, and the
      // top edge (highest dorsal / fin point) vs the drawn edge; 5 cm
      let start = null; for (let x = 8.8; x <= 10.5; x += 0.01) { const S = slice(['dorsal_fin'], x); if (S.length && Math.max(...S.map(p => p[0])) > lerp(D.side.crown, x) + 0.01) { start = x; break; } }
      let startD = null; for (let x = 8.8; x <= 10.5; x += 0.01) { const t = lerp(D.side.dorsal_top, x); if (t != null && t > lerp(D.side.crown, x) + 0.01) { startD = x; break; } }
      const dTop = {}; for (const x of [9.25, 9.5, 10.0, 10.5, 11.0, 11.5, 12.0, 12.4]) { const S = slice(['dorsal_fin', 'fin'], x); if (S.length) dTop[x] = Math.round((Math.max(...S.map(p => p[0])) - lerp(D.side.dorsal_top, x)) * 1000); }
      check('PC12', 'dorsal fin start and top edge vs Pilatus drawing 190.10.40.432 side view', start != null && startD != null && Math.abs(start - startD) <= 0.05 && mx(dTop) <= 50,
        { top_edge_max_mm: mx(dTop), start_sta: start && r3(start), drawing_start_sta: startD && r3(startD), drawing_edge_leaves_crown_sta: r3(D.side.dorsal_start_sta), top_edge_dev_mm: dTop, limit_m: 0.05, note: 'start = first station 1 cm above the crown (model and drawing alike); fix round 2: no dorsal above the crown before STA 10.4, top edge up to 449 mm low', reference: LREF });
      // winglet in side view (finding P3: top chord 0.3-0.4 m forward, LE much less swept): leading / trailing edge of the
      // port winglet at absolute water lines (plane sections) vs the drawn edge lines, and the top chord ends at each one's
      // own top; 5 cm
      const wq = part('winglet_L').opaque, wv = wq.pos; let top = -Infinity; for (let i = 1; i < wv.length; i += 3) top = Math.max(top, wv[i]);
      const zcut = (wl) => { let lo = Infinity, hi = -Infinity; const I = wq.idx;
        for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, da = wv[a + 1] - wl, db = wv[b + 1] - wl, dc = wv[c + 1] - wl;
          if ((da > 0 && db > 0 && dc > 0) || (da < 0 && db < 0 && dc < 0)) continue;
          for (const [u, v, du, dv] of [[a, b, da, db], [b, c, db, dc], [c, a, dc, da]]) if ((du < 0) !== (dv < 0)) { const x = STA(wv[u] + du / (du - dv) * (wv[v] - wv[u])); lo = Math.min(lo, x); hi = Math.max(hi, x); } }
        return [lo, hi]; };
      const W8 = D.side.winglet, onLine = (line, z) => { const L2 = [...line].sort((p, q) => p[1] - q[1]); for (let i = 1; i < L2.length; i++) if (L2[i][1] >= z) { const a = L2[i - 1], b = L2[i]; return a[0] + (z - a[1]) / ((b[1] - a[1]) || 1) * (b[0] - a[0]); } return null; };
      // the edges up to 1.5 cm below the drawn top (WL 2.10: the top chord; the model's static wick hangs 3 cm below its top)
      const wdev = {}; let tLe = null, tTe = null;
      for (const z of [1.94, 1.98, 2.02, 2.06, 2.10]) { if (z === 2.10) [tLe, tTe] = zcut(z); const [le, te] = zcut(z), dl = onLine(W8.le_line, z), dt = onLine(W8.te_line, z);
        if (dl != null) wdev['le_wl' + z] = le - dl; if (dt != null) wdev['te_wl' + z] = te - dt; }
      const wmax = Math.max(...Object.values(wdev).map(Math.abs));
      check('PC12', 'winglet side view vs Pilatus drawing 190.10.40.432', wmax <= 0.05,
        { top_short_mm: Math.round((W8.top_wl - top) * 1000), dev_mm: Object.fromEntries(Object.entries(wdev).map(([k, v]) => [k, Math.round(v * 1000)])), max_mm: Math.round(wmax * 1000), limit_mm: 50, model_top_wl: r3(top), model_chord_wl2_10: [r3(tLe), r3(tTe)], drawing_top: { wl: W8.top_wl, chord_sta: W8.top_chord }, note: 'fix round 2: top chord 0.29 / 0.38 m forward of the drawn one', reference: LREF });
      // wing silhouettes in the front view (fix round 2): upper and lower outline of wing_R per butt line vs the drawing;
      // the SHAPE (each minus its mean offset) within 15 mm rms, the top-line slope within 0.3 deg, the winglet rise 0.03 m.
      // The skin's spanwise rows are sparse: every full section row (>= 30 vertices in a 1-cm butt-line bin) gives its
      // highest and lowest vertex; the outline at a butt line is interpolated between the neighbouring rows
      const F = D.front, BL = F.wing_upper.map(p => p[0]), UP = F.wing_upper.map(p => p[1]), LO = F.wing_lower.map(p => p[1]);
      const w = part('wing_R').opaque.pos; const bins = new Map();
      for (let i = 0; i < w.length; i += 3) { const k = Math.round(w[i + 2] / 0.01); const b = bins.get(k) || { n: 0, hi: -Infinity, lo: Infinity, bl: 0 }; b.n++; b.bl += w[i + 2]; b.hi = Math.max(b.hi, w[i + 1]); b.lo = Math.min(b.lo, w[i + 1]); bins.set(k, b); }
      const rowsW = [...bins.values()].filter(b => b.n >= 30).map(b => ({ bl: b.bl / b.n, hi: b.hi, lo: b.lo })).sort((a, b) => a.bl - b.bl);
      const at = (bl, k) => { for (let i = 1; i < rowsW.length; i++) if (rowsW[i].bl >= bl) { const a = rowsW[i - 1], b = rowsW[i], t = (bl - a.bl) / (b.bl - a.bl); return a[k] + t * (b[k] - a[k]); } return null; };
      const up = BL.map(bl => at(bl, 'hi')), lo = BL.map(bl => at(bl, 'lo'));
      const fit = (X, Y) => { const n = X.length, sx = X.reduce((a, b) => a + b, 0), sy = Y.reduce((a, b) => a + b, 0), sxx = X.reduce((a, b) => a + b * b, 0), sxy = X.reduce((a, b, i) => a + b * Y[i], 0); return Math.atan((n * sxy - sx * sy) / (n * sxx - sx * sx)) * 180 / Math.PI; };
      const sel = BL.map((b, i) => i).filter(i => BL[i] >= 3 && BL[i] <= 7);
      const slope = fit(sel.map(i => BL[i]), sel.map(i => up[i])), slopeD = fit(sel.map(i => BL[i]), sel.map(i => UP[i]));
      const dU = UP.map((v, i) => v - up[i]), dL = LO.map((v, i) => (BL[i] < 2.4 ? null : v - lo[i]));   // BL 2.0 lower line: behind the gear on the drawing
      const mean = (A) => { const B = A.filter(v => v != null); return B.reduce((a, b) => a + b, 0) / B.length; }, oU = mean(dU), oL = mean(dL);
      const rms = Math.sqrt(mean([...dU.map(v => (v - oU) ** 2), ...dL.filter(v => v != null).map(v => (v - oL) ** 2)]));
      let wl = { y: -Infinity, bl: 0 }; { const d = part('winglet_R').opaque.pos; for (let i = 0; i < d.length; i += 3) if (d[i + 1] > wl.y) wl = { y: d[i + 1], bl: d[i + 2] }; }
      const wRise = wl.y - up[up.length - 1];
      check('PC12', 'wing front-view silhouette (dihedral, winglet) vs Pilatus drawing 190.10.40.432', rms <= 0.015 && Math.abs(slope - slopeD) <= 0.3 && Math.abs(wRise - F.winglet_rise_above_upper_at_last_bl) <= 0.03,
        { limits: 'shape rms <= 15 mm, top line within 0.3 deg, winglet rise within 0.03 m', top_line_dev_deg: Math.round(Math.abs(slope - slopeD) * 100) / 100, winglet_rise_dev_mm: Math.round(Math.abs(wRise - F.winglet_rise_above_upper_at_last_bl) * 1000), bl: BL, model_upper: up.map(r3), model_lower: lo.map(r3), shape_rms_mm: Math.round(rms * 1000), top_line_deg: Math.round(slope * 100) / 100, drawing_top_line_deg: Math.round(slopeD * 100) / 100, offset_upper_m: r3(oU), offset_lower_m: r3(oL), winglet_top: { bl: r3(wl.bl), wl: r3(wl.y), rise_m: r3(wRise), drawing_rise_m: F.winglet_rise_above_upper_at_last_bl }, reference: LREF });
      // absolute heights (fix round 2 KNOWN: cabin and wing ~0.12-0.14 m low): crown at STA 6, wing outline offsets, winglet top
      let crown = -Infinity; for (const p of slice(FUS, 6.0)) if (Math.abs(p[1]) < 0.03) crown = Math.max(crown, p[0]);
      const dc = lerp(D.side.crown, 6.0), offs = { crown: dc - crown, wing_upper: oU, wing_lower: oL, winglet_top: F.winglet_top_bl_wl[1] - wl.y }; const offMax = Math.max(...Object.values(offs).map(Math.abs));
      check('PC12', 'cabin crown / wing height above the ground vs Pilatus drawing 190.10.40.432', offMax <= 0.03,
        { drawing_crown_wl_m: r3(dc), model_crown_wl_m: r3(crown), offsets_m: Object.fromEntries(Object.entries(offs).map(([k, v]) => [k, r3(v)])), offset_max_mm: Math.round(offMax * 1000), note: 'drawing - model; fix round 2: crown 138 mm, wing ~120 mm', reference: LREF });
    }
  }
}

// ---- 11. the drawable: alpha in every path, placeholder sync, shader uniforms, motion vectors, CPU release
{
  const live = fs.readFileSync(path.join(HWD, 'js/live/aircraft.js'), 'utf8');
  const setByLive = [...new Set([...live.matchAll(/\bv\.(\w+)\s*=(?!=)/g)].map(x => x[1]))];
  const notSynced = setByLive.filter(k => !SYNC_KEYS.includes(k));
  check('runtime', 'placeholder sync covers every field js/live/aircraft.js sets', notSynced.length === 0, { set_by_live: setByLive, sync_keys: SYNC_KEYS, not_synced: notSynced });
  // Phase 3b wiring (fix round 2): every gaDims(...) call in js/live must appear in the docs/phase3_models.md diff as a '-'
  // line with a matching '+ ... modelDims(<same arguments>)' line (fix round 1's diff named 1 of the 2 traffic.js sites)
  const doc3 = fs.readFileSync(path.join(HWD, 'docs/phase3_models.md'), 'utf8').split('\n');
  const sites = []; for (const f of fs.readdirSync(path.join(HWD, 'js/live')).filter(f => f.endsWith('.js'))) { const src = fs.readFileSync(path.join(HWD, 'js/live', f), 'utf8').split('\n');
    src.forEach((l, i) => { for (const mm of l.matchAll(/(?<![\w.])gaDims\(([^)]*)\)/g)) sites.push({ file: 'js/live/' + f, line: i + 1, args: mm[1] }); }); }
  const uncovered = sites.filter(c => !(doc3.some(l => /^-/.test(l) && l.includes(`gaDims(${c.args})`)) && doc3.some(l => /^\+/.test(l) && l.includes(`modelDims(${c.args})`))));
  // (fleet: js/live asks modelDims everywhere now, so no gaDims call is left to cover)
  const viaModel = (fs.readFileSync(path.join(HWD, 'js/live/traffic.js'), 'utf8').match(/(?<![\w.])modelDims\(/g) || []).length;
  check('runtime', 'Phase 3b diff covers every gaDims call in js/live (withModelFrame on every path)', (sites.length > 0 || viaModel > 0) && uncovered.length === 0, { modelDims_calls_in_traffic: viaModel, sites: sites.map(c => `${c.file}:${c.line} gaDims(${c.args})`), uncovered: uncovered.map(c => `${c.file}:${c.line}`) });
  check('runtime', 'aircraft programs read uAlpha (screen-door in acobj, blend alpha in acglass)', /uniform float uAlpha/.test(ACOBJ_FS) && /discard/.test(ACOBJ_FS.split('void main')[1].slice(0, 200)) && /uniform float uAlpha/.test(GLASS_FS) && /uAlpha/.test(GLASS_FS.split('writeOut')[1] || ''), 'ACOBJ_FS: bayer4 discard; GLASS_FS: alpha x uAlpha');
  for (const type of Object.keys(models)) {
    const T = withModelFrame(gaDims(type));
    // placeholder path (model not resolved yet) and loaded path
    const pending = new DetailedAircraft(T, { model: new Promise(() => {}) }); pending.alpha = 0.3;
    const itP = pending.items([0, 0, 50]);
    const m2 = convertGLB(models[type].buf, MODEL_LOAD_OPTS(type)); m2.keepCpu = false; m2.deck = MODELS[type].deck || null;   // as loadModel (it. 6: the deck ramp / windshield veil per type)
    const ac = new DetailedAircraft(T, { model: m2 }); await ac.ready;
    ac.pos = [0, 0, 0]; ac.fwd = [0, 0, -1]; ac.alpha = 0.3; ac.rotor = 178; ac.step(1 / 30);
    const it1 = ac.items([20, 5, 0]);
    const alphaOK = itP.length > 0 && itP.every(i => i.alpha === 0.3) && it1.length > 0 && it1.every(i => i.alpha === 0.3);
    check(type, 'drawable: every item carries the screen-door alpha (placeholder and loaded)', alphaOK, { placeholder_items: itP.length, placeholder_alpha: [...new Set(itP.map(i => i.alpha))], items: it1.length, item_alpha: [...new Set(it1.map(i => i.alpha))] });
    // motion vectors (fix round 2): a point 0.25 m OFF the spin axis (the axis point does not move under any rotation, so
    // fix round 1's check passed whatever the rotation term was), rotor speeds inside PROP_BLUR (40, 59 rad/s) and above
    // (178): with the aircraft standing still, spinning groups must show no motion; moved 2 m, exactly the 2 m
    const spinIdx = ac.res.kin.movers.find(i => m2.parts[i].pivot.kind === 'spin');
    const pv = m2.parts[spinIdx].pivot, ax = pv.axis, t1 = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [ax[1] * t1[2] - ax[2] * t1[1], ax[2] * t1[0] - ax[0] * t1[2], ax[0] * t1[1] - ax[1] * t1[0]]; const lu = Math.hypot(...u); u = u.map(v => v / lu);
    const off = [pv.origin[0] + 0.25 * u[0], pv.origin[1] + 0.25 * u[1], pv.origin[2] + 0.25 * u[2]];
    const rideSpin = (i) => { const grp = ac.res.gpu.groups.find(g => g.opaque === i.mesh || g.glass === i.mesh); if (!grp) return i.prog === 'acdisc' && i.mesh === ac.res.gpu.disc; for (let q = grp.mover; q >= 0; q = ac.res.kin.up[q]) if (q === spinIdx) return true; return false; };
    const mvRes = {}; let mvOK = spinIdx != null;
    for (const wr of [40, 59, 178]) {
      const a2 = new DetailedAircraft(T, { model: m2 }); await a2.ready; a2.pos = [0, 0, 0]; a2.fwd = [0, 0, -1]; a2.rotor = wr;
      a2.step(1 / 30); a2.items([20, 5, 0]); a2.commit(); a2.step(1 / 30);
      const still = a2.items([20, 5, 0]).filter(rideSpin).map(i => { const a = xform(i.model, off), b = xform(i.prevModel, off); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); });
      a2.commit(); a2.pos = [2, 0, 0]; a2.step(1 / 30);
      const moved = a2.items([20, 5, 0]).filter(rideSpin).map(i => { const a = xform(i.model, off), b = xform(i.prevModel, off); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); });
      mvRes[wr] = { spinning_items: still.length, still_max_m: r3(Math.max(0, ...still)), moved_m: [...new Set(moved.map(r3))] };
      if (!(still.length > 0 && Math.max(...still) < 0.002 && moved.length > 0 && moved.every(d => Math.abs(d - 2) < 0.02))) mvOK = false;
    }
    check(type, 'drawable: spinning groups keep the aircraft motion in prevModel, rotation left out (point 0.25 m off the axis; 40 / 59 / 178 rad/s)', mvOK,
      { blur_from_rad_s: PROP_BLUR, has_prop_disc: !!ac.res.prop, by_rotor_rad_s: mvRes, expected: 'still 0 m, moved 2 m' });
    // shadows fade with the aircraft (fix round 2): with the aircraft programs the acobj shadow program dithers by uAlpha;
    // without them (obj fallback) and in the placeholder path no shadow below alpha 0.5
    const fakeR = { progs: {}, curRange: [0, 1e9], addProgram(n, vs, fs, d = {}) { this.progs[n] = { main: new Program(vs, fs, d), shadow: new Program(vs, 'void main(){}', Object.assign({ SHADOW_PASS: 1 }, d)) }; } };
    const shOf = async (opts, a) => { const x = new DetailedAircraft(T, opts); await x.ready; x.pos = [0, 0, 0]; x.fwd = [0, 0, -1]; x.alpha = a; x.step(1 / 30); const it = x.items([20, 5, 0]); return { n: it.length, cast: it.filter(i => i.castShadow).length, progs: [...new Set(it.filter(i => i.castShadow).map(i => i.prog))] }; };
    const sAc3 = await shOf({ model: m2, R: fakeR }, 0.3), sObj3 = await shOf({ model: m2 }, 0.3), sObj7 = await shOf({ model: m2 }, 0.7), sAc0 = await shOf({ model: m2, R: fakeR }, 0);
    const pend = new DetailedAircraft(T, { model: new Promise(() => {}) }); pend.alpha = 0.3; const pIt = pend.items([0, 0, 50]);
    const shOK = fakeR.progs.acobj && fakeR.progs.acobj.fadeShadow === true && /uniform float uAlpha/.test(ACOBJ_SHADOW_FS) && /discard/.test(ACOBJ_SHADOW_FS)
      && sAc3.cast > 0 && sAc3.progs.every(p => p === 'acobj') && sAc0.cast === 0 && sObj3.cast === 0 && sObj7.cast > 0 && pIt.every(i => !i.castShadow);
    check(type, 'drawable: the shadow fades with the aircraft (dithered acobj shadow pass; obj fallback / placeholder cast only from alpha 0.5)', shOK,
      { acobj_alpha_0_3: sAc3, acobj_alpha_0: sAc0, obj_alpha_0_3: sObj3, obj_alpha_0_7: sObj7, placeholder_alpha_0_3_casting: pIt.filter(i => i.castShadow).length, acobj_shadow_program_fades: !!(fakeR.progs.acobj && fakeR.progs.acobj.fadeShadow) });
    const released = m2.groups.every(g => (!g.opaque || g.opaque.released) && (!g.glass || g.glass.released));
    check(type, 'drawable: CPU vertex arrays released after the GPU upload (keepCpu false)', released && it1.length > 0, { groups: m2.groups.length, released });
    // OD4 iteration 3 (review F1; iteration 2: F2 / F6): the cabin rule - the direct sun that reaches interior surfaces through
    // the openings (shadow map) is multiplied by the type's glazing transmission tau (glb.js stats.glazingT; it crosses the pane
    // on its way in), the sky by the share CABIN_SKY_SHARE without a glass factor; both 1 (rule off) on EVERY group while any
    // cabin door is open
    const cab = async (doors) => { const x = new DetailedAircraft(T, { model: m2, R: fakeR }); await x.ready; x.pos = [0, 0, 0]; x.fwd = [0, 0, -1]; x.setControls({ doors }, true); x.step(1 / 30);
      const it = x.items([20, 5, 0]).filter(i => i.prog === 'acobj'); return { amb: [...new Set(it.map(i => i.uniforms.uCabinAmb))], sun: [...new Set(it.map(i => i.uniforms.uCabinSun))] }; };
    const doorIds = m2.parts.filter(pt => pt.pivot && pt.pivot.kind === 'door').map(pt => pt.id);
    const cClosed = await cab({}), cOpen = doorIds.length ? await cab({ [doorIds[0]]: 1 }) : null;
    const lightPath = ACOBJ_FS.split('void main')[1] || '';
    const tau = cabinSunT(m2);
    const cabOK = cClosed.amb.length === 1 && cClosed.amb[0] === CABIN_SKY_SHARE && cClosed.sun.length === 1 && Math.abs(cClosed.sun[0] - m2.stats.glazingT) < 1e-9 && tau > 0.1 && tau < 0.8   // (OD5: the newest PC-12's panes have the opacities 0.30 / 0.35 / 0.45 of real tinted glazing, not 0.8)
      && (cOpen === null || (cOpen.amb.length === 1 && cOpen.amb[0] === 1 && cOpen.sun.length === 1 && cOpen.sun[0] === 1))
      && /float sunT = cabin \? clamp\(uCabinSun/.test(lightPath) && /ambT = cabin \? clamp\(uCabinAmb/.test(lightPath);
    check(type, 'drawable: cabin rule - direct sun x glazing tau, sky x share 0.35 (no glass factor) closed, both 1 on every group with a cabin door open (review F1; it. 2 F2 / F6)', cabOK,
      { closed_uCabinAmb: cClosed.amb, closed_uCabinSun: cClosed.sun, glazingT: m2.stats.glazingT, door: doorIds[0] || null, door_open: cOpen });
    // OD4 iteration 3 (review F1): the glazing's diffuse return (the pane veil of OD4 it. 2) takes no direct sun (GLASS_VEIL_SUN 0),
    // only the sky / ground part; lens covers (mat 0) keep the sun; every glass draw sets uVeilSun
    const gIt = new DetailedAircraft(T, { model: m2, R: fakeR }); await gIt.ready; gIt.pos = [0, 0, 0]; gIt.fwd = [0, 0, -1]; gIt.step(1 / 30);
    const gU = gIt.items([20, 5, 0]).filter(i => i.prog === 'acglass' && typeof i.uniforms === 'function').map(i => i.uniforms());
    const veilOK = GLASS_VEIL_SUN === 0 && gU.length > 0 && gU.every(u => u.uVeilSun === GLASS_VEIL_SUN)
      && /glz \? uVeilSun : 1\.0/.test(GLASS_FS) && /int gid = int\(m1\.z \+ 0\.5\); bool glz = gid == 24;/.test(GLASS_FS);
    check(type, 'drawable: glazing veil without the direct sun (GLASS_VEIL_SUN 0; lens covers keep it) (review F1)', veilOK, { GLASS_VEIL_SUN, glass_draws: gU.length });
    // OD4 iteration 4 (reviews G2 / G3): material ids per (part, material) as the loader assigns them (AC_PART_MAT through
    // convertGLB). 25 (a plain / paint material whose BACK face is the cabin) only on the parts that enclose the cabin - G2:
    // the cabin rule was applied to EVERY back face (the main-gear wells); 26 on the flight deck's plain / interior materials
    // (displays keep 22); 27 on the flight-deck glazing (windshield, crew side windows), 24 on the cabin windows
    const rec = new Map();
    convertGLB(models[type].buf, { ...MODEL_LOAD_OPTS(type), partMatId: (id, part, mt) => { const r = AC_PART_MAT(id, part, mt); rec.set(`${part}|${mt.name}`, { part, mat: mt.name, blend: !!mt.blend, cls: mt.cls, id: r }); return r; } });
    const E = [...rec.values()];
    const bad25 = E.filter(e => e.id === 25 && !AC_PART_CABIN.test(e.part || '')).map(e => `${e.part}|${e.mat}`);
    const n25 = E.filter(e => e.id === 25).length;
    const backRule = /bool cabin = mat == 23 \|\| \(back && \(mat == 25 \|\| mat == 35\)\)/.test(lightPath) && !/mat == 22 \|\| back\b/.test(lightPath);
    const wells = E.filter(e => /^(gear_bays|nose_bay|wing_[LR]|belly_fairing)$/.test(e.part || '')).map(e => `${e.part}|${e.mat}=${e.id}`);
    check(type, 'drawable: cabin rule on back faces only of the parts that enclose the cabin (material id 25), not the gear wells / wings (review G2)',
      backRule && n25 > 0 && bad25.length === 0 && wells.every(w => !/=25$/.test(w)), { id25_entries: n25, outside_cabin_parts: bad25, wells_wings: wells.slice(0, 12), shader_rule: backRule });
    const deck = E.filter(e => AC_PART_DECK.test(e.part || '')), deckBad = deck.filter(e => !e.blend && !(e.id === 26 || e.id === 22)).map(e => `${e.part}|${e.mat}=${e.id}`);
    // (OD4 iteration 6, recheck R4: the deck's windshield keeps 27, its crew side windows take 28 - their veils are fitted apart)
    const g27 = E.filter(e => e.id === 27 || e.id === 28), g27bad = g27.filter(e => !(AC_PART_DECK_GLASS.test(e.part || '') && e.cls === 'glass' && (e.id === 27) === /^glass_windshield$/.test(e.mat))).map(e => `${e.part}|${e.mat}=${e.id}`);
    const g24 = E.filter(e => e.id === 24 && e.cls === 'glass').map(e => `${e.part}|${e.mat}`);
    const dk = async (doors) => { const x = new DetailedAircraft(T, { model: m2, R: fakeR }); await x.ready; x.pos = [0, 0, 0]; x.fwd = [0, 0, -1]; x.setControls({ doors }, true); x.step(1 / 30);
      const it = x.items([20, 5, 0]); const o = it.filter(i => i.prog === 'acobj'), gl = it.filter(i => i.prog === 'acglass' && typeof i.uniforms === 'function').map(i => i.uniforms());
      return { amb: [...new Set(o.map(i => i.uniforms.uDeckAmb))], sun: [...new Set(o.map(i => i.uniforms.uDeckSun))], veilWs: [...new Set(gl.map(u => u.uVeilSunWs))], veilSide: [...new Set(gl.map(u => u.uVeilSunSide))] }; };
    const dClosed = await dk({}), dOpen = doorIds.length ? await dk({ [doorIds[0]]: 1 }) : null;
    const deckOK = deck.some(e => e.id === 26) && deckBad.length === 0 && g27.length > 0 && g27bad.length === 0 && g24.length > 0
      && dClosed.amb.length === 1 && dClosed.amb[0] === DECK_SKY_SHARE && dClosed.sun.length === 1 && dClosed.sun[0] === DECK_SUN_T
      && dClosed.veilWs.length === 1 && dClosed.veilWs[0] === (MODELS[type].deck && Number.isFinite(MODELS[type].deck.veilWs) ? MODELS[type].deck.veilWs : GLASS_VEIL_SUN_WS) && dClosed.veilSide.length === 1 && dClosed.veilSide[0] === GLASS_VEIL_SUN_SIDE
      && (dOpen === null || (dOpen.amb.length === 1 && dOpen.amb[0] === 1 && dOpen.sun.length === 1 && dOpen.sun[0] === 1))
      && /bool wsg = gid == 27, sdg = gid == 28;/.test(GLASS_FS) && /wsg \? uVeilSunWs : sdg \? uVeilSunSide : glz \? uVeilSun : 1\.0/.test(GLASS_FS)
      && /deck = mat == 26 \|\| mat == 22/.test(lightPath) && /if \(deck\) \{ sunT = clamp\(uDeckSun, 0\.0, 1\.0\); ambT = clamp\(uDeckAmb, 0\.0, 1\.0\); \}/.test(lightPath);
    check(type, 'drawable: flight deck lit by its own shares (id 26, displays 22; DECK_SKY_SHARE / DECK_SUN_T closed, 1 with a door open), its windshield (id 27) and crew side windows (id 28) take the sun in their veils, cabin windows 24 (review G3, it. 6 R4: the windshield veil is the type\'s deck.veilWs when the registry gives one - the SF50, which has no reference boxes)', deckOK,
      { deck_entries: deck.map(e => `${e.mat}=${e.id}`), deck_bad: deckBad, deck_glass: g27.map(e => `${e.part}|${e.mat}=${e.id}`), deck_glass_bad: g27bad, cabin_glass: g24, DECK_SKY_SHARE, DECK_SUN_T, GLASS_VEIL_SUN_WS, GLASS_VEIL_SUN_SIDE, closed: dClosed, door_open: dOpen });
    // OD4 iteration 4 (review G4): the glazing is drawn in two passes, back faces first (cullFront, the farther sort key), then
    // front faces (back faces culled) - three.js r160's order for a transparent double-sided material; one noCull pass blended
    // the near and far panes of the wrap-around windshield in index order (a dotted hatch); the propeller disc stays one pass
    const gItems = gIt.items([20, 5, 0]).filter(i => i.prog === 'acglass');
    const byMesh = new Map(); for (const i of gItems) { if (!byMesh.has(i.mesh)) byMesh.set(i.mesh, []); byMesh.get(i.mesh).push(i); }
    const cp = [20, 5, 0], twoBad = [];
    for (const [, L] of byMesh) { const b = L.filter(i => i.cullFront), f = L.filter(i => !i.cullFront);
      if (!(L.length === 2 && b.length === 1 && f.length === 1 && !b[0].noCull && !f[0].noCull && b[0].sortKey(cp) > f[0].sortKey(cp))) twoBad.push(L.map(i => ({ cullFront: !!i.cullFront, noCull: !!i.noCull }))); }
    const rsrc0 = fs.readFileSync(path.join(HWD, 'js/renderer.js'), 'utf8');
    const passOK = byMesh.size > 0 && twoBad.length === 0 && /else if \(it\.cullFront\) gl\.cullFace\(gl\.FRONT\)/.test(rsrc0) && /else if \(it\.cullFront\) gl\.cullFace\(gl\.BACK\)/.test(rsrc0);
    check(type, 'drawable: glazing drawn back faces first, then front faces (two items per glass group; review G4)', passOK, { glass_groups: byMesh.size, bad: twoBad.slice(0, 3) });
    // OD5 (OD4 iteration 2, review F1: the retired model's fitted navy): the registry's `look` replaces the named materials' fields at load (alpha
    // kept, a replaced colour's file factor recorded as baseGlb), every other factor is the glb's; with palette false every factor is the glb's
    const raw = convertGLB(models[type].buf, MODEL_LOAD_OPTS(type, { palette: false })), look = MODELS[type].look || {}, FIELDS = ['rough', 'metal', 'cc', 'ccRough', 'spec', 'f0', 'env'];
    const palBad = [];
    for (const mt of m2.materials) { const r0 = raw.materials.find(q => q.name === mt.name); if (!r0) continue; const w = look[mt.name] || {};
      const want = w.base ? [...w.base, r0.base[3]] : r0.base;
      if (want.some((v, k) => Math.abs(v - mt.base[k]) > 1e-6)) palBad.push(mt.name);
      for (const k of FIELDS) if (Math.abs((w[k] ?? r0[k]) - mt[k]) > 1e-9) palBad.push(`${mt.name}.${k}`);
      if (w.base && !(mt.baseGlb && mt.baseGlb.every((v, k) => v === r0.base[k]))) palBad.push(mt.name + ' (baseGlb)'); }
    const missing = Object.keys(look).filter(n => !m2.materials.some(mt => mt.name === n));
    check(type, 'look: the registry\'s material values replace the named glb factors at load, every other factor = the glb', palBad.length === 0 && missing.length === 0, { look: Object.keys(look), not_in_the_model: missing, mismatches: palBad });
    // OD5: the GPU form - the material table holds every row the vertices name, the vertices keep their positions exactly and their normals to 0.01 deg
    { const tx = materialTexels(raw.materials), d = raw.groups.find(g => g.key === 'static').opaque, B = interleave(d), F = new Float32Array(B), I16 = new Int16Array(B), U16 = new Uint16Array(B); let posBad = 0, worstN = 0, matBad = 0;
      for (let i = 0; i < d.mat.length; i += 7) { for (let k = 0; k < 3; k++) if (F[i * 5 + k] !== d.pos[i * 3 + k]) posBad++; if (U16[i * 10 + 9] !== d.mat[i]) matBad++;
        let u = Math.max(-1, I16[i * 10 + 6] / 32767), v = Math.max(-1, I16[i * 10 + 7] / 32767), z = 1 - Math.abs(u) - Math.abs(v); if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)]; const l = Math.hypot(u, v, z), c = [0, 1, 2].map(k => [u / l, v / l, z / l][k] - d.nrm[i * 3 + k]); worstN = Math.max(worstN, Math.hypot(...c)); }
      const rowOK = tx.length === raw.materials.length * 12 && raw.materials.every((mt, i) => Math.abs(tx[i * 12 + 4] - mt.rough) < 1e-6 && tx[i * 12 + 6] === mt.matId && Math.abs(tx[i * 12 + 8] - mt.cc) < 1e-6);
      check(type, 'drawable: 20-byte vertices + material table = the model (positions exact, normals within 0.01 deg, every row)', posBad === 0 && matBad === 0 && rowOK && worstN * 180 / Math.PI < 0.01 && Math.max(...raw.groups.flatMap(g => [g.opaque, g.glass]).filter(Boolean).map(q => q.mat.reduce((a, b) => Math.max(a, b), 0))) < raw.materials.length,
        { rows: raw.materials.length, bytes_per_vertex: B.byteLength / d.mat.length, worst_normal_deg: +(worstN * 180 / Math.PI).toFixed(5) }); }
    // OD5: levels of detail - the near level close by, the far one where its error is far below a pixel, the shadow level alone in the shadow pass
    if (raw.groups.some(g => g.far)) {
      const mL = convertGLB(models[type].buf, MODEL_LOAD_OPTS(type)), R2 = { ...fakeR, progs: fakeR.progs, H: 1080, curCam: { fov: 40 * Math.PI / 180 } }, x = new DetailedAircraft(T, { model: mL, R: R2 }); await x.ready; x.pos = [0, 0, 0]; x.fwd = [0, 0, -1]; x.step(1 / 30);
      const tri = (L) => L.reduce((a, i) => a + i.mesh.count / 3, 0), at = (dist) => { const it = x.items([0, 2, dist]); return { near: !x._far, main: tri(it.filter(i => i.blend !== 'shadow-only')), shadow: tri(it.filter(i => i.castShadow)), dbl: it.filter(i => i.castShadow && i.blend !== 'shadow-only').length }; };
      const d15 = at(15), d40 = at(40), d200 = at(200), dSwitch = (() => { for (let q = 10; q < 400; q += 1) { x._far = false; if (at(q).near === false) return q; } return null; })();
      const pxAt = 2 * Math.tan(20 * Math.PI / 180) / 1080 * (dSwitch - Math.hypot(mL.bbox[3] - mL.bbox[0], mL.bbox[5] - mL.bbox[2]) / 2);
      check(type, 'levels of detail: near level close by, far level only where its tolerance is under FAR_PX of a pixel at the aircraft\'s nearest point, one shadow level in every shadow map', d15.near && !d200.near && d200.main < d15.main / 4 && d15.dbl === 0 && d200.dbl === 0 && d15.shadow === d200.shadow && d15.shadow < d15.main / 4 && FAR_ERR / pxAt <= FAR_PX * 1.05,
        { triangles_drawn: { at_15_m: d15, at_40_m: d40, at_200_m: d200 }, per_frame_with_3_cascades: { near: d15.main + 3 * d15.shadow, far: d200.main + 3 * d200.shadow }, switch_m_at_40deg_1080_lines: dSwitch, tolerance_in_pixels_there: +(FAR_ERR / pxAt).toFixed(3) }); }
    // OD5: states - round tyres in the air, flattened ones on the ground; blade cuffs with a slow propeller, the blurred band with a fast one
    if (raw.groups.some(g => g.show)) { const st = async (y, rotor) => { const x = new DetailedAircraft(T, { model: convertGLB(models[type].buf, MODEL_LOAD_OPTS(type)), R: fakeR }); await x.ready; x.pos = [0, y, 0]; x.fwd = [0, 0, -1]; x.groundRef = 0; x.rotor = rotor; x.step(1 / 30); const it = new Set(x.items([15, 3, 5]).map(i => i.mesh)); return x.res.gpu.groups.filter(g => g.show && it.has(g.opaque)).map(g => g.key).sort(); };
      const gs = await st(0, 0), gf = await st(0, 150), af = await st(5, 150); const has = (L, a, b) => L.some(k => k.endsWith('#' + a)) && !L.some(k => k.endsWith('#' + b));
      check(type, 'drawable: geometry of one state only - flattened tyres on the ground / round ones in the air, blade cuffs / their blurred band on the spinner, fan blades only while they can be seen', has(gs, 'ground', 'air') && has(af, 'air', 'ground') && (raw.groups.some(g => g.show === 'fast') ? has(gs, 'slow', 'fast') && has(gf, 'fast', 'slow') : raw.groups.some(g => g.show === 'slow') ? has(gs, 'slow', 'fast') && !gf.some(k => k.endsWith('#slow')) && !af.some(k => k.endsWith('#slow')) : true), {   // (the SF50 has no propeller; its fan blades go when the fan's disc is there: 12c d)
        standing: gs, turning_on_the_ground: gf, flying: af }); }
    // OD5: a leg door was baked hanging under the wing and is a piece of the lower skin when stowed: the ambient visibility of a gear part goes most of the way to 1 as its leg comes up, a gear door's as it shuts
    { const x = new DetailedAircraft(T, { model: convertGLB(models[type].buf, MODEL_LOAD_OPTS(type)), R: fakeR }); await x.ready; x.pos = [0, 20, 0]; x.fwd = [0, 0, -1]; x.groundRef = 0;
      const amb = (gear) => { x.gear = gear; const it = x.items([15, 3, 5]), o = {}; for (const g of x.res.gpu.groups) { const pv = g.mover >= 0 && x.m.parts[g.mover].pivot, i = pv && /^gear/.test(pv.kind) && it.find(q => q.mesh === g.opaque); if (i && i.uniforms) (o[pv.kind] ||= new Set()).add(+i.uniforms.uAoOpen.toFixed(3)); } return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v]])); };
      const dn = amb(1), up = amb(0), all = (L, v) => !!L && L.length === 1 && Math.abs(L[0] - v) < 1e-6;
      check(type, 'drawable: the stowed gear is lit as part of the skin around it (ambient visibility baked with the gear down)', all(dn.gear, 0) && all(up.gear, GEAR_STOWED_AO) && all(up.gear_door, 1), { down: dn, up }); }
    // OD5: the lights with every switch on through the gear's travel - lamps on a leg go out as it leaves its lock, and take no other light with them (a PC-12 with
    // its landing lights on the legs lost all of its lights while the gear moved: aircraftSprites threw on the missing lamp)
    { const x = new DetailedAircraft(T, { model: convertGLB(models[type].buf, MODEL_LOAD_OPTS(type)), R: fakeR }); await x.ready; x.pos = [0, 20, 0]; x.fwd = [0, 0, -1]; x.groundRef = 0; x.lightsOn = { nav: true, beacon: true, strobe: true, landing: true, taxi: true }; const rows = [];
      for (const g of [1, 0.5, 0]) { x.gear = g; x.step(1 / 30); x.items([15, 3, 5]); let nav = 0, land = 0, beacon = 0; for (let k = 0; k < 90; k++) { const S = x.lightSprites(k / 30); nav = Math.max(nav, S.filter(s => s.nav).length); land = Math.max(land, S.filter(s => s.beam === 'landing').length); beacon = Math.max(beacon, S.filter(s => s.flash === 'beacon' || s.flash === 'strobe').length); }
        rows.push({ gear: g, nav, landing: land, flashing: beacon }); }
      const onLeg = x.m.lights.landL.part >= 0; check(type, 'drawable: every light switched on, gear down / half way / up: position and flashing lights stay, only landing lights on a leg go out', !x._lightErr && rows.every(r => r.nav > 0 && r.nav === rows[0].nav && r.flashing === rows[0].flashing && r.landing === (onLeg && r.gear < 0.98 ? 0 : 2)), { landing_lights_on_the_legs: onLeg, rows }); }
  }
  // two white rear lights, one at each wing tip (kinds tailL, tailR: SR22, E55P), in place of one on the tail: both seen from behind, none from ahead, with the light of one tail light each
  { const { aircraftSprites, setLightViewer, setLightEnv } = await import('../../js/env/aircraft_lights.js'), ax = { fwd: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] }, at = (L, z) => { setLightEnv(null); setLightViewer([0, 1, z]); return aircraftSprites(L, ax, { nav: true }, 0, 1).filter(s => s.nav === 'white'); };
    const two = { tailL: [-5, 1, 1], tailR: [5, 1, 1] }, one = { tail: [0, 1, 1] }, back = at(two, 60), ahead = at(two, -60), ref = at(one, 60); setLightViewer(null);
    check('runtime', 'lights: a white rear light at each wing tip (tailL, tailR) in place of one on the tail', ['tailL', 'tailR'].every(k => KINDS.includes(k)) && back.length === 2 && !ahead.length && ref.length === 1 && back.every(s => Math.abs(s.i / ref[0].i - 1) < 0.05), { from_behind: back.length, from_ahead: ahead.length }); }
  // OD4 iteration 2 (review F8): the final pass's chromatic aberration is off unless a caller sets post.ca
  const rsrc = fs.readFileSync(path.join(HWD, 'js/renderer.js'), 'utf8');
  check('runtime', 'renderer: chromatic aberration off by default (post.ca ?? 0; review F8)', /uCA: post\.ca \?\? 0(\.0)?\b/.test(rsrc), (rsrc.match(/uCA: post\.ca \?\? [\d.]+/) || ['no uCA'])[0]);
  // OD4 iteration 3 (review F1 / F3): bloom knee - the down pass weights each tap by v^2 / (v^2 + K^2) (v = display-referred
  // luminance), the final pass gives the left-out share of a uniform field back as the pixel's own gain; default K = BLOOM_KNEE
  const psrc = fs.readFileSync(path.join(HWD, 'js/shaders/post.js'), 'utf8');
  const kneeM = rsrc.match(/export const BLOOM_KNEE = ([\d.]+)/); const knee = kneeM ? +kneeM[1] : null;
  const kneeOK = knee > 0 && /uKnee: post\.bloomKnee \?\? BLOOM_KNEE, uExpo: post\.exposure/.test(rsrc) && /uKnee: post\.bloomKnee \?\? BLOOM_KNEE, uBloomLevels: this\.down\.length/.test(rsrc)
    && /c \*= v \* v \/ \(v \* v \+ uKnee \* uKnee\)/.test(psrc) && /col \*= 1\.0 \+ uBloomMix \* uBloomLevels \* \(1\.0 - w\) \/ \(1\.0 \+ lum \* 0\.02\)/.test(psrc);
  check('runtime', 'renderer: bloom knee on by default (highlights bloom, diffuse surfaces keep their brightness as a gain; review F1 / F3)', kneeOK, { BLOOM_KNEE: knee });
  // OD4 iteration 3 (review F7): lights of a detailed aircraft are pulled toward the camera by their drawn radius (scene.js packs
  // s.pull into iData.y, sprites.js uses it); other sprites keep the sfo3d pull
  const ssrc = fs.readFileSync(path.join(HWD, 'js/scene.js'), 'utf8'), spsrc = fs.readFileSync(path.join(HWD, 'js/shaders/sprites.js'), 'utf8');
  const dsrc = fs.readFileSync(path.join(HWD, 'js/aircraft/detailed.js'), 'utf8');
  const pullOK = /B\[o \+ 13\] = s\.pull \? 1 : 0/.test(ssrc) && /iData\.y > 0\.5 \? min\(max\(s, 3\.0\), d \* 0\.5\) : 0\.0/.test(spsrc) && /for \(const sp of S\) sp\.pull = true/.test(dsrc);
  check('runtime', 'sprites: detailed-aircraft lights pulled by 3 m (or their drawn radius), other sprites unchanged (review F7)', pullOK, 'scene.js iData.y, sprites.js pull, detailed.js lightSprites');
  // OD4 iteration 4 (review G1): the pull let a light show through the airframe (the PC-12 belly beacon on the wing root from
  // above, the landing lamp through the wing). A flagged sprite is faded by an occlusion test of its lens centre against a
  // copy of the near pass's opaque depth (renderer copyDepth, made after the opaque near draws and before the blended ones,
  // only in frames whose items ask for it); unflagged sprites (airfield lights) are not tested and no copy is made for them
  const fR = { progs: {}, H: 1080, curCam: { dir: [0, 0, -1], up: [0, 1, 0], fov: 0.7 }, sceneDepth: null, noDepth: { tex: 'noDepth' },
    addProgram(n, vs, fs2, d = {}) { this.progs[n] = { main: new Program(vs, fs2, d) }; } };
  const sc = new Scene(fR, { items: [] });
  const spr = (S) => S.items.find(i => i.prog === 'sprite');
  sc.staticLights.push({ p: [0, 1, 0], s: 0.3, c: [1, 1, 1], i: 1 });
  const s0 = spr(sc.frame(0, [0, 2, 10]));
  const acD = { items: () => [], lightSprites: () => [{ p: [1, 1, 0], s: 0.2, c: [1, 0, 0], i: 2, pull: true }] }; sc.add(acD);
  const s1 = spr(sc.frame(0, [0, 2, 10])); const u1 = s1 && s1.uniforms(); fR.sceneDepth = { tex: 'copy' }; const u2 = s1 && s1.uniforms();
  const ri = (re) => rsrc.search(re);
  const iOpaque = ri(/this\.drawItems\(scene\.items, 'main', C\.vpNear, C\.pos, planesNear, it => !it\.blend/), iCopy = ri(/this\.sceneDepth = scene\.items\.some\(it => it\.needsDepth\) \? this\.copyDepth\(\) : null/), iBlend = ri(/this\.drawItems\(blended, 'main', C\.vpNear/);
  const occOK = !!s0 && s0.needsDepth === false && !!s1 && s1.needsDepth === true && u1.uOcclude === 0 && u1.uSceneDepth === fR.noDepth && u2.uOcclude === 1 && u2.uSceneDepth.tex === 'copy'
    && iOpaque > 0 && iCopy > iOpaque && iBlend > iCopy && /gl\.blitFramebuffer\(0, 0, this\.W, this\.H, 0, 0, this\.W, this\.H, gl\.DEPTH_BUFFER_BIT, gl\.NEAREST\)/.test(rsrc)
    && /if \(iData\.y > 0\.5 && uOcclude > 0\.5\) \{ float lv = lensVisible\(p\); I \*= lv; if \(lv <= 0\.0\) s = 0\.0; \}/.test(spsrc)
    && /const float LENS_TAP = 0\.55, LENS_E0 = 0\.002, LENS_KPX = 0\.5, LENS_ZEPS = 1\.8e-7/.test(spsrc);
  check('runtime', 'sprites: detailed-aircraft lights faded by a lamp occlusion test against the opaque depth; airfield-only frames make no depth copy (review G1, it. 5 F1)', occOK,
    { airfield_only_needsDepth: s0 && s0.needsDepth, with_aircraft_needsDepth: s1 && s1.needsDepth, uOcclude_without_copy: u1 && u1.uOcclude, uOcclude_with_copy: u2 && u2.uOcclude, copy_between_opaque_and_blended_near_draws: iOpaque > 0 && iCopy > iOpaque && iBlend > iCopy });
}

// OD4 iteration 5 (review F1 / F3 / F4): the lamp shapes, the sprite layout, the lens test's tap classes and the flight-deck region
{
  const spsrc5 = fs.readFileSync(path.join(HWD, 'js/shaders/sprites.js'), 'utf8'), ssrc5 = fs.readFileSync(path.join(HWD, 'js/scene.js'), 'utf8');
  const gsrc5 = fs.readFileSync(path.join(HWD, 'js/gl.js'), 'utf8'), dsrc5 = fs.readFileSync(path.join(HWD, 'js/aircraft/detailed.js'), 'utf8');
  for (const type of ['PC12', 'SF50']) {
    const m = convertGLB(await readModel(type), MODEL_LOAD_OPTS(type));
    const drawn = KINDS.filter(k => m.lights[k]); const bad = [];
    for (const k of drawn) { const o = m.lights[k].occ;
      if (!o || !Array.isArray(o.c) || o.h.some(v => !(v > 0 && v < 0.2)) || !/^(ellipsoid|box)$/.test(o.shape) || Math.hypot(...o.c.map((v, i) => v - m.lights[k].p[i])) > 0.06) bad.push(k);
      const ax = o ? o.ax : null; if (ax && Math.abs(ax[0][0] * ax[1][0] + ax[0][1] * ax[1][1] + ax[0][2] * ax[1][2]) > 1e-6) bad.push(k + ':axes'); }
    const geomLamps = drawn.filter(k => m.lights[k].occ.geom).length;
    // PC-12: every lamp but the clear lenses on the gear legs is an opaque body (geom); SF50: the strobes are one-sided patches (face)
    // (OD5: the newest PC-12's landing lights are the clear lenses of the leg lamps; its domes lost the half buried in their bases, so the tail light is a one-sided
    // cap; its wing-tip lamps, flat lenses in the winglets' end faces, are the registry's bulbs, js/aircraft/models.js lightAnchors)
    const typeOK = type === 'PC12' ? ['tail', 'beaconTop', 'beaconBot'].every(k => m.lights[k].occ.geom && /^light_(white|red)$/.test(m.lights[k].occ.mat)) && !!m.lights.tail.occ.face && ['landL', 'landR', 'taxi'].every(k => !m.lights[k].occ.geom && m.lights[k].occ.mat === 'lens' && m.lights[k].occ.face && m.lights[k].occ.face.n[0] > 0.9)   // (they shine forward)
      
      && ['navL', 'navR', 'strobeL', 'strobeR'].every(k => !m.lights[k].occ.geom && m.lights[k].occ.mat === null && m.lights[k].occ.h.every(v => v === 0.02))
      : ['strobeL', 'strobeR'].every(k => m.lights[k].occ.face && m.lights[k].occ.face.cos > -1);
    check(type, 'lights: every drawn light has its lamp shape (glb.js lampShape: centre within 6 cm of the anchor, half extents 0-0.2 m, orthonormal axes) (it. 5, F1 / F3)', bad.length === 0 && typeOK,
      { drawn, bad, geom_lamps: geomLamps, shapes: Object.fromEntries(drawn.map(k => [k, `${m.lights[k].occ.shape}${m.lights[k].occ.geom ? '' : ' virtual'}${m.lights[k].occ.face ? ' one-sided' : ''} h ${m.lights[k].occ.h.map(v => v.toFixed(3)).join('/')}`])) });
    check(type, 'flight deck: the registry gives the deck region (models.js deck.xAft) [inf]', !!(MODELS[type].deck && Number.isFinite(MODELS[type].deck.xAft)), MODELS[type].deck);
  }
  const layoutOK = /const SPRITE_F = 40;/.test(ssrc5) && /setInstances\(B\.subarray\(0, n \* SPRITE_F\), n, SPRITE_F \/ 4\)/.test(ssrc5) && /B\[o \+ 31\] = f \? f\.cos : -2/.test(ssrc5)
    && /setInstances\(f32, n, nVec4 = 4\)/.test(gsrc5) && /layout\(location=9\) in vec4 iL0; layout\(location=10\) in vec4 iL1; layout\(location=11\) in vec4 iL2; layout\(location=12\) in vec4 iL3;/.test(spsrc5);
  check('runtime', 'sprites: 40 floats per sprite (10 instance vec4s since it. 6), the lamp shape packed into iData.zw / iL0-iL3 (it. 5, F1)', layoutOK, 'scene.js SPRITE_F, gl.js setInstances nVec4, sprites.js iL0..iL3');
  const tapOK = /if \(ts < iv\.x - E\) den \+= 1\.0;/.test(spsrc5) && /else if \(ts <= iv\.y \+ E \|\| geom < 0\.5\) \{ num \+= 1\.0; den \+= 1\.0; \}/.test(spsrc5)
    && /float fp = dc \* uFovScale;/.test(spsrc5) && /float e = LENS_E0 \+ LENS_KPX \* fp;/.test(spsrc5) && /dot\(toC \/ dc, iL3\.xyz\) <= iL3\.w\) return 0\.0;/.test(spsrc5) && !/LENS_PER_M/.test(spsrc5);
  check('runtime', 'sprites: a tap counts as seen only when the first surface lies in the lamp\'s own volume; occluders count against, background / beside-the-lamp taps not at all; per-pixel tolerance; one-sided lamps hidden from behind (it. 5, F1 / F3)', tapOK, 'sprites.js lensVisible');
  const deckOK = /uniform vec4 uDeckPlane;/.test(dsrc5) && /uniform float uDeckRamp;/.test(dsrc5) && /float fd = smoothstep\(-max\(uDeckRamp, 1e-3\), 0\.0, dot\(uDeckPlane\.xyz, vWP\) \+ uDeckPlane\.w\);/.test(dsrc5)
    && /uDeckPlane: deckPlane, uDeckRamp: deckRamp/.test(dsrc5) && DECK_RAMP_DEFAULT === 1.0;
  check('runtime', 'acobj: cabin-rule surfaces in the flight-deck region take the deck\'s shares, fading into the cabin\'s over the type\'s deck ramp (it. 5 F4, it. 6 R5)', deckOK, 'detailed.js ACOBJ_FS uDeckPlane / uDeckRamp');
}

// OD4 iteration 6 (recheck of iteration 5, R1 / R2 / R4 / R5; docs/phase3_models.md 15.10): the lamps' self-visibility tables,
// their agreement with an independent ray cast, the sub-pixel regime of the lens test, the sprite / atlas wiring, the
// per-type deck ramp. Round 2 (recheck F1 / F2, 15.11): no propeller blades in the tables (the PC-12 taxi light through the
// disc), the reach channel (an upper bound of the aircraft's own surfaces in front of a lamp) against a ray cast, the
// external-occluder taps against it
{
  const spsrc6 = fs.readFileSync(path.join(HWD, 'js/shaders/sprites.js'), 'utf8'), ssrc6 = fs.readFileSync(path.join(HWD, 'js/scene.js'), 'utf8');
  const dsrc6 = fs.readFileSync(path.join(HWD, 'js/aircraft/detailed.js'), 'utf8'), msrc6 = fs.readFileSync(path.join(HWD, 'js/aircraft/models.js'), 'utf8');
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
  const sup = (S, v) => { const p = S.ax.map((a, k) => S.h[k] * dot3(a, v)); return S.shape === 'box' ? p.reduce((q, x) => q + Math.abs(x), 0) : Math.hypot(...p); };
  // does the projection of triangle t (9 numbers) on the axes R, U around c overlap the rectangle +-hr x +-hu (bounding-box test)
  const inRect = (t, c, R, U, hr, hu) => { let r0 = 1e30, r1 = -1e30, u0 = 1e30, u1 = -1e30;
    for (let q = 0; q < 9; q += 3) { const x = t[q] - c[0], y = t[q + 1] - c[1], z = t[q + 2] - c[2], r = x * R[0] + y * R[1] + z * R[2], u = x * U[0] + y * U[1] + z * U[2]; if (r < r0) r0 = r; if (r > r1) r1 = r; if (u < u0) u0 = u; if (u > u1) u1 = u; }
    return !(r1 < -hr || r0 > hr || u1 < -hu || u0 > hu); };
  const LC = Object.fromEntries(['LENS_R1', 'LENS_R2', 'LENS_G0', 'LENS_G1', 'LENS_QMIN'].map(k => [k, +((spsrc6.match(new RegExp(k + ' = ([0-9.]+)')) || [])[1])]));
  let nTables7 = 0;   // iteration 7: the tables of both types together, the layers js/scene.js LampVisAtlas needs
  for (const type of ['PC12', 'SF50']) {
    const m = convertGLB(await readModel(type), MODEL_LOAD_OPTS(type));
    const t0 = Date.now(); const st = await lampTables(m); const ms = Date.now() - t0; nTables7 += st.tables;
    const drawn = KINDS.filter(k => m.lights[k] && m.lights[k].occ);
    const bad = drawn.filter(k => { const v = m.lights[k].occ.vis; return !v || v.NA !== LAMPVIS.NA || v.NE !== LAMPVIS.NE || !(v.data instanceof Uint8Array) || v.data.length !== v.NA * v.NE * 4; });
    check(type, 'lens: every drawn light has its self-visibility table (glb.js lampTables, NA x NE x [gear down, gear up, farthest occluder, reach]) (it. 6, R1 / R2; round 2, F2)', bad.length === 0 && st.lamps === drawn.length,
      { lamps: st.lamps, drawn: drawn.length, bad, NA: LAMPVIS.NA, NE: LAMPVIS.NE, rays: st.rays, voxels: st.voxels, ms });
    // round 2 (recheck F1): the propeller blades are not occluders of the tables (a lamp is on only with the engine running,
    // where the blades are replaced by the translucent disc): every triangle of a part below a 'pitch' mover below the 'spin'
    // mover is left out, and the PC-12's nose-leg taxi light is seen through the disc from ground cameras ahead
    const P6 = m.parts, bladeMv = (pi) => { let pitch = false; for (let q = pi; q >= 0; q = P6[q].parent) { const kk = P6[q].pivot && P6[q].pivot.kind; if (kk === 'pitch') pitch = true; else if (kk === 'spin') return pitch; } return false; };
    let nBladeTris = 0; for (const g of m.groups) { const d = (g.far && g.far.opaque) || g.opaque; if (d && d.idx && g.mover >= 0 && bladeMv(g.mover)) nBladeTris += d.idx.length / 3; }   // (OD5: the tables are cast on the far level)
    const hasProp = P6.some(p => p.pivot && p.pivot.kind === 'pitch');
    const taxiAt = []; if (type === 'PC12' && m.lights.taxi && m.lights.taxi.occ) { const S = m.lights.taxi.occ;
      for (const [el, az] of [[2, -16], [2, 16], [2, -14], [-2, 18], [-2, -16], [6, 12], [6, -12]]) { const e = el * Math.PI / 180, z = az * Math.PI / 180; taxiAt.push([el, az, +lampVisLookup(S.vis, S, [Math.cos(e) * Math.cos(z), Math.sin(e), Math.cos(e) * Math.sin(z)], 0).toFixed(3)]); } }
    check(type, hasProp ? `lens: the propeller blades are not in the tables' occluders (round 2, F1: lights are on with the engine running, the blades are then the disc); the ${type} taxi light's table is >= 0.9 from ground cameras ahead (el -2..6 deg, az +-12..18 deg; with the rest blades 0.00-0.22)`
      : 'lens: no propeller, so no blade triangle is left out of the tables\' occluders (the fan is one spinning part inside the inlet) (round 2, F1)',
      st.bladeTris === nBladeTris && (hasProp ? nBladeTris > 0 : nBladeTris === 0) && taxiAt.every(r => r[2] >= 0.9),
      { blade_triangles_left_out: st.bladeTris, blade_triangles_in_model: nBladeTris, taxi_table_el_az_value: taxiAt });
    // independent ray cast (no BVH: per direction, only the triangles whose projection overlaps the lamp's footprint): the
    // seen share of the lamp's projected area from 16 directions per light (lampTables' definition: G x G parallel rays over
    // the footprint, a ray in it when it meets the lamp's own triangles - lamp material + clear cover, or the shape of a lamp
    // with no geometry -, seen when no opaque surface lies more than TOL in front of the lamp's surface and one lies at or
    // behind it), against the table's bilinear value
    // round 3 (recheck F1): the ray cast is of the DRAWN default pose (js/aircraft/kinematics.js pose, gear down: the SF50's
    // nose doors open), not of the raw glTF rest geometry - the tables are of the drawn pose, and the raw geometry hid the
    // SF50 taxi light's own open doors from this check and from every sweep
    const kinD = new Kinematics(m), poseOf = (st) => kinD.pose(st), PDn = poseOf({ gear: 1 });
    const triOf = (d, i, P, mv) => { const a = d.idx[i] * 3, b = d.idx[i + 1] * 3, c = d.idx[i + 2] * 3; const Mx = mv >= 0 && P ? P[mv] : null;
      const t = [d.pos[a], d.pos[a + 1], d.pos[a + 2], d.pos[b], d.pos[b + 1], d.pos[b + 2], d.pos[c], d.pos[c + 1], d.pos[c + 2]];
      if (!Mx) return t; return [...xform(Mx, t.slice(0, 3)), ...xform(Mx, t.slice(3, 6)), ...xform(Mx, t.slice(6, 9))]; };
    const T = [], Tm = [], Tg = [], LTr = new Map();
    // (OD5: this ray cast takes the NEAR level, the tables the far one: it also checks that the far level will do for them)
    for (const g of m.groups.filter(onGround)) { for (const [d, isGlass] of [[g.opaque, false], [g.glass, true]]) { if (!d || !d.idx) continue;
      for (let i = 0; i < d.idx.length; i += 3) { const mt = m.materials[d.mat[d.idx[i]]];
        const tri = triOf(d, i, PDn, g.mover);
        if (isGlass) { if (mt && mt.cls === 'clear') { const key = g.mover; if (!LTr.has(key)) LTr.set(key, []); LTr.get(key).push({ tri, mat: mt.name, cls: mt.cls }); } continue; }
        if (g.mover >= 0 && bladeMv(g.mover)) continue;   // round 2 (F1): the tables' occluders hold no propeller blade
        T.push(tri); Tm.push(mt ? mt.name : ''); Tg.push(g.mover); } } }
    const hit = (t, o, d) => { const ax = t[0], ay = t[1], az = t[2], e1x = t[3] - ax, e1y = t[4] - ay, e1z = t[5] - az, e2x = t[6] - ax, e2y = t[7] - ay, e2z = t[8] - az;   // Moeller-Trumbore: the distance along d, -1 = no hit
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-14) return -1;
      const sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) return -1;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) return -1; return (e2x * qx + e2y * qy + e2z * qz) / det; };
    const fibD = (N) => Array.from({ length: N }, (_, i) => { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), ph = i * Math.PI * (3 - Math.sqrt(5)); return [r * Math.cos(ph), y, r * Math.sin(ph)]; });
    let n = 0, sumErr = 0, maxErr = 0, worst = null; const G = 9, TOL = LAMPVIS.TOL;
    let nF = 0, okF = 0, worstF = null;   // the farthest-occluder channel (the near-camera guard) against the same ray cast
    let nR = 0, okR = 0, worstR = null, sumLoose = 0;   // the reach channel (round 2, F2) against the same ray cast
    for (const k of drawn) { const L = m.lights[k], S = L.occ;
      const inS = (p) => { const u = S.ax.map(a => dot3(sub3(p, S.c), a)); return S.shape === 'box' ? u.every((v, i) => Math.abs(v) <= S.h[i] * 1.05) : Math.hypot(u[0] / S.h[0], u[1] / S.h[1], u[2] / S.h[2]) <= 1.05; };
      const own = []; if (S.geom) { T.forEach((tri, i) => { if (Tg[i] === L.part && Tm[i] === S.mat && inS([(tri[0] + tri[3] + tri[6]) / 3, (tri[1] + tri[4] + tri[7]) / 3, (tri[2] + tri[5] + tri[8]) / 3])) own.push(tri); });
        if (S.cover > 0) for (const t of LTr.get(L.part) || []) if (inS([(t.tri[0] + t.tri[3] + t.tri[6]) / 3, (t.tri[1] + t.tri[4] + t.tri[7]) / 3, (t.tri[2] + t.tri[5] + t.tri[8]) / 3])) own.push(t.tri); }
      for (const dv of fibD(16)) {
        if (S.face && dot3(dv, S.face.n) <= S.face.cos) continue;   // one-sided lamp from behind: hidden by the shader's face rule
        const R = nrm3(crs(dv, Math.abs(dv[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])), U = crs(R, dv); const sR = sup(S, R) * 1.05, sU = sup(S, U) * 1.05;
        const RH = LAMPVIS.RHO, nearR = T.filter(t => inRect(t, S.c, R, U, RH, RH)), near = nearR.filter(t => inRect(t, S.c, R, U, sR, sU));
        // round 2 (F2): the reach - rays parallel to the direction inside the disc of radius LAMPVIS.RHO around the lamp centre,
        // coming from the camera side: the largest along-distance of a first hit in front of the lamp's plane
        { let rTrue = 0; const GR = 9; for (let j = 0; j < GR; j++) for (let i = 0; i < GR; i++) { const u = ((i + 0.5) / GR * 2 - 1) * RH, w = ((j + 0.5) / GR * 2 - 1) * RH; if (u * u + w * w > RH * RH) continue;
            const o = [0, 1, 2].map(q => S.c[q] + R[q] * u + U[q] * w + dv[q] * 40), md = dv.map(x => -x); let first = Infinity; for (const t of nearR) { const h = hit(t, o, md); if (h > 0 && h < first) first = h; }
            if (isFinite(first) && 40 - first > rTrue) rTrue = 40 - first; }
          const rTab = lampVisReach(S.vis, S, dv); nR++; if (rTab >= rTrue - LAMPVIS.RMIN - 1e-6) okR++; else if (!worstR) worstR = `${k} dir ${dv.map(x => x.toFixed(2)).join(',')} table ${rTab.toFixed(2)} m ray cast ${rTrue.toFixed(2)} m`;
          sumLoose += Math.max(0, rTab - rTrue); }
        let foot = 0, vis = 0, indTf = 0;
        for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const u = ((i + 0.5) / G * 2 - 1) * sR, w = ((j + 0.5) / G * 2 - 1) * sU;
          const o = [0, 1, 2].map(q => S.c[q] + R[q] * u + U[q] * w + dv[q] * 40), md = dv.map(x => -x);
          let tl = Infinity; if (S.geom) { for (const t of own) { const h = hit(t, o, md); if (h > 0 && h < tl) tl = h; } }
          else { const oc = sub3(o, S.c), os = S.ax.map(a => dot3(oc, a)), ds = S.ax.map(a => dot3(md, a));
            if (S.shape === 'box') { let a0 = -1e30, a1 = 1e30; for (let q = 0; q < 3; q++) { const dq = Math.abs(ds[q]) < 1e-9 ? 1e-9 : ds[q]; let x = (-S.h[q] - os[q]) / dq, y = (S.h[q] - os[q]) / dq; if (x > y) [x, y] = [y, x]; a0 = Math.max(a0, x); a1 = Math.min(a1, y); } if (a0 <= a1) tl = a0; }
            else { const oo = os.map((v, q) => v / S.h[q]), dd = ds.map((v, q) => v / S.h[q]); const A = dot3(dd, dd), B = dot3(oo, dd), C = dot3(oo, oo) - 1, D = B * B - A * C; if (D >= 0) tl = (-B - Math.sqrt(D)) / A; } }
          if (!isFinite(tl)) continue; foot++;
          let first = Infinity, lastOcc = -Infinity; for (const t of near) { const h = hit(t, o, md); if (h > 0 && h < first) first = h; if (h > 0 && h < tl - TOL && h > lastOcc) lastOcc = h; }
          if (isFinite(lastOcc)) indTf = Math.max(indTf, tl - lastOcc);
          if (S.geom ? (first >= tl - TOL && first <= tl + LAMPVIS.BACK) : !(first < tl - TOL)) vis++; }   // round 3: the surface behind within LAMPVIS.BACK
        if (foot < 4) continue;
        if (indTf > 0.2) { const tf = lampVisFar(S.vis, S, dv); nF++; if (tf >= 0.5 * Math.min(indTf, 25.5)) okF++; else if (!worstF) worstF = `${k} dir ${dv.map(x => x.toFixed(2)).join(',')} table ${tf.toFixed(1)} m ray cast ${indTf.toFixed(1)} m`; }
        const truth = vis / foot, tab = lampVisLookup(S.vis, S, dv, 0), e = Math.abs(tab - truth); n++; sumErr += e; if (e > maxErr) { maxErr = e; worst = `${k} dir ${dv.map(x => x.toFixed(2)).join(',')} table ${tab.toFixed(2)} ray cast ${truth.toFixed(2)}`; } } }
    check(type, 'lens: the self-visibility tables agree with an independent ray cast (16 directions per light; mean |table - ray cast| <= 0.08: the table is bilinear over 2.8 deg cells) (it. 6, R1 / R2)', n > 0 && sumErr / n <= 0.08,
      { samples: n, mean_abs_err: +(sumErr / n).toFixed(3), max_abs_err: +maxErr.toFixed(3), worst });
    check(type, 'lens: the tables\' farthest-occluder channel (the near-camera guard: a camera nearer than an occluder of its direction sees past it) holds at least half the ray cast\'s distance in >= 90 % of the directions with an occluder over 0.2 m away (it. 6)', nF > 0 && okF / nF >= 0.9,
      { directions: nF, ok: okF, worst: worstF });
    check(type, 'lens: the tables\' reach channel is an upper bound of the aircraft\'s own surfaces in front of each lamp within LAMPVIS.RHO of the line of sight (ray cast, every direction; up to LAMPVIS.RMIN below it, the lamp housing the shader\'s margin covers), so the external-occluder taps never take this aircraft for another object (round 2, F2)',
      nR > 0 && okR === nR, { directions: nR, ok: okR, worst: worstR, mean_excess_m: nR ? +(sumLoose / nR).toFixed(3) : null, RHO: LAMPVIS.RHO, RMIN: LAMPVIS.RMIN });
    // round 3 (recheck F1 / F3; docs/phase3_models.md 15.12): the tables of the OTHER drawn poses - gear up (kinematics
    // pose gear 0: legs retracted, doors shut) and the tabulated flap settings - against the same kind of independent ray
    // cast of that pose, at the directions where the pose changes the table most (up to 8 per light: where the pose matters)
    const castShare = (tris, ownT, S, dv) => { const R = nrm3(crs(dv, Math.abs(dv[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])), U = crs(R, dv), sR = sup(S, R) * 1.05, sU = sup(S, U) * 1.05;
      const near = tris.filter(t => inRect(t, S.c, R, U, sR, sU));
      let foot = 0, vis = 0; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const u = ((i + 0.5) / G * 2 - 1) * sR, w = ((j + 0.5) / G * 2 - 1) * sU;
        const o = [0, 1, 2].map(q => S.c[q] + R[q] * u + U[q] * w + dv[q] * 40), md = dv.map(x => -x); let tl = Infinity;
        if (S.geom) { for (const t of ownT) { const h = hit(t, o, md); if (h > 0 && h < tl) tl = h; } }
        else { const oc = sub3(o, S.c), os = S.ax.map(a => dot3(oc, a)), ds = S.ax.map(a => dot3(md, a));   // the lamp's shape (as above)
          if (S.shape === 'box') { let a0 = -1e30, a1 = 1e30; for (let q = 0; q < 3; q++) { const dq = Math.abs(ds[q]) < 1e-9 ? 1e-9 : ds[q]; let x = (-S.h[q] - os[q]) / dq, y = (S.h[q] - os[q]) / dq; if (x > y) [x, y] = [y, x]; a0 = Math.max(a0, x); a1 = Math.min(a1, y); } if (a0 <= a1) tl = a0; }
          else { const oo = os.map((v, q) => v / S.h[q]), dd = ds.map((v, q) => v / S.h[q]); const A = dot3(dd, dd), B = dot3(oo, dd), C = dot3(oo, oo) - 1, D = B * B - A * C; if (D >= 0) tl = (-B - Math.sqrt(D)) / A; } }
        if (!isFinite(tl)) continue; foot++; let first = Infinity; for (const t of near) { const h = hit(t, o, md); if (h > 0 && h < first) first = h; }
        if (S.geom ? (first >= tl - TOL && first <= tl + LAMPVIS.BACK) : !(first < tl - TOL)) vis++; }
      return foot >= 4 ? vis / foot : null; };
    const trisOf = (P) => { const out = []; for (const g of m.groups.filter(onGround)) { const d = g.opaque; if (!d || !d.idx || (g.mover >= 0 && bladeMv(g.mover))) continue; for (let i = 0; i < d.idx.length; i += 3) out.push(triOf(d, i, P, g.mover)); } return out; };
    const flapSetT = lampFlapSettings(m);
    // iteration 7 (recheck M1 / M2; docs/phase3_models.md 15.13): EVERY non-zero flap setting (PC-12 30 deg, flown on base and on
    // final, was a blend of the 15 and 40 deg tables), and the gear in transit at a tabulated leg position (gear 0.5: leg 4/8),
    // half way between two (leg 3.5/8 and 5.5/8), and with flaps - where the transit share departs from the blend of the gear-down
    // and gear-up shares, which the committed tables drew
    const allSet = [...new Set(m.parts.filter(p => p.pivot && p.pivot.kind === 'flap').flatMap(p => p.pivot.settings || []))].filter(v => v > 0).sort((a, b) => a - b);
    const appSet = type === 'PC12' ? [15, 30, 40] : [15, 39];   // js/live/aircraft.js flapRuleOf: settings 2, n - 1 and n of the pivot's list
    // (OD5: the SF50's flaps hide none of its lamps - they sit in the wing tips and the tail cone -, so it has no such table; the ray casts of the flap poses below hold that)
    check(type, 'lens: every non-zero flap setting of the model\'s flap pivots (every setting js/live/aircraft.js flies) is tabulated for each lamp the flaps hide from somewhere (it. 7, M1)',
      JSON.stringify(flapSetT) === JSON.stringify(allSet) && appSet.every(f => flapSetT.includes(f)) && (type !== 'PC12' || drawn.some(k => m.lights[k].occ.visF)) && drawn.every(k => { const F = m.lights[k].occ.visF; return !F || (JSON.stringify(F.set) === JSON.stringify(flapSetT) && F.tables.length === flapSetT.length); }),
      { settings: allSet, tabulated: flapSetT, lamps_with_flap_tables: drawn.filter(k => m.lights[k].occ.visF) });
    const poses = [['gear up', { gear: 0 }, (S, dv) => lampVisLookup(S.vis, S, dv, 1), (S, dv) => Math.abs(lampVisLookup(S.vis, S, dv, 1) - lampVisLookup(S.vis, S, dv, 0)), (L) => !(L.part >= 0)]];
    for (const f of flapSetT) poses.push([`flaps ${f}`, { gear: 1, flaps: f }, (S, dv) => lampVisState(S, dv, 0, lampFlapX(S.visF.set, f))[0], (S, dv) => Math.abs(lampVisState(S, dv, 0, lampFlapX(S.visF.set, f))[0] - lampVisLookup(S.vis, S, dv, 0)), (L) => !!L.occ.visF]);
    for (const [leg, f] of [[0.5, 0], [3.5 / 8, 0], [5.5 / 8, flapSetT[flapSetT.length - 2]]]) { const fx = (S) => (S.visF ? lampFlapX(S.visF.set, f) : 0);
      const blend = (S, dv) => lampVisState(S, dv, 0, fx(S))[0] * (1 - leg) + lampVisState(S, dv, 1, fx(S))[0] * leg;   // the committed tables' value (iteration 6)
      poses.push([`gear in transit (leg ${(leg * 8).toFixed(1)}/8${f ? ', flaps ' + f : ''})`, { gear: +gearAtLeg(leg).toFixed(6), flaps: f }, (S, dv) => lampVisState(S, dv, leg, fx(S))[0],
        (S, dv) => Math.abs(lampVisState(S, dv, leg, fx(S))[0] - blend(S, dv)), (L) => !(L.part >= 0) && !!L.occ.visG, { blend, node: Number.isInteger(leg * 8) }]); }
    for (const [pname, pst, tabOf, delta, use, tr7] of poses) {
      const PT = trisOf(poseOf(pst)); let np = 0, sp = 0, mp = 0, wp = null, sb = 0; const per = {};
      for (const k of drawn) { const L = m.lights[k], S = L.occ; if (!use(L)) continue;
        const own = []; if (S.geom) { const inS = (p) => { const u = S.ax.map(a => dot3(sub3(p, S.c), a)); return S.shape === 'box' ? u.every((v, i) => Math.abs(v) <= S.h[i] * 1.05) : Math.hypot(u[0] / S.h[0], u[1] / S.h[1], u[2] / S.h[2]) <= 1.05; };
          T.forEach((tri, i) => { if (Tg[i] === L.part && Tm[i] === S.mat && inS([(tri[0] + tri[3] + tri[6]) / 3, (tri[1] + tri[4] + tri[7]) / 3, (tri[2] + tri[5] + tri[8]) / 3])) own.push(tri); });
          if (S.cover > 0) for (const t of LTr.get(L.part) || []) if (inS([(t.tri[0] + t.tri[3] + t.tri[6]) / 3, (t.tri[1] + t.tri[4] + t.tri[7]) / 3, (t.tri[2] + t.tri[5] + t.tri[8]) / 3])) own.push(t.tri); }
        const cand = fibD(600).filter(dv => !(S.face && dot3(dv, S.face.n) <= S.face.cos)).map(dv => [delta(S, dv), dv]).filter(x => x[0] > 0.3).sort((a, b) => b[0] - a[0]).slice(0, 8);
        per[k] = cand.length;
        for (const [, dv] of cand) { const tr = castShare(PT, own, S, dv); if (tr == null) continue; const tb = tabOf(S, dv), e = Math.abs(tb - tr); np++; sp += e; if (tr7) sb += Math.abs(tr7.blend(S, dv) - tr); if (e > mp) { mp = e; wp = `${k} dir ${dv.map(x => x.toFixed(2)).join(',')} table ${tb.toFixed(2)} ray cast ${tr.toFixed(2)}`; } } }
      // half way between two tabulated leg positions, at the directions the moving leg's edges cross, the linear blend of the two
      // is up to 0.5 off by construction: the bound there is 0.2 and at most a third of the error of the gear-down / gear-up blend
      const bound = tr7 && !tr7.node ? 0.2 : 0.12;
      check(type, `lens: the tables of the drawn ${pname} pose (kinematics pose ${JSON.stringify(pst)}) agree with an independent ray cast of that pose where the pose changes the table by > 0.3 (mean |table - ray cast| <= ${bound}${tr7 ? ", and at most a third of the gear-down / gear-up blend's" : ''}) (${tr7 ? 'it. 7, M2' : pst.flaps ? 'round 3, F3; it. 7, M1' : 'round 3, F1'})`, np === 0 || (sp / np <= bound && (!tr7 || sp <= sb / 3)),
        { samples: np, mean_abs_err: np ? +(sp / np).toFixed(3) : null, ...(tr7 ? { mean_abs_err_of_the_blend: np ? +(sb / np).toFixed(3) : null } : {}), max_abs_err: +mp.toFixed(3), worst: wp, directions_per_light: per, flap_settings: flapSetT });
      // the reach the shader reads in this pose (glb.js lampVisState: a lamp's flap tables carry their own setting's flaps) is an
      // upper bound of the posed aircraft's surfaces in front of the lamp within LAMPVIS.RHO of the line of sight (16 directions)
      let nR2 = 0, okR2 = 0, wR2 = null; const RH = LAMPVIS.RHO;
      for (const k of drawn) { const L = m.lights[k], S = L.occ; if (L.part >= 0 && pst.gear < 0.98) continue;   // every drawn lamp (a gear-leg lamp is off unless the gear is down)
        const fx = S.visF && pst.flaps ? lampFlapX(S.visF.set, pst.flaps) : 0, gu = gearSequence(pst.gear).leg;
        for (const dv of fibD(16)) { const R = nrm3(crs(dv, Math.abs(dv[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])), U = crs(R, dv), nearR = PT.filter(t => inRect(t, S.c, R, U, RH, RH));
          let rTrue = 0; const GR = 9; for (let j = 0; j < GR; j++) for (let i = 0; i < GR; i++) { const u = ((i + 0.5) / GR * 2 - 1) * RH, w = ((j + 0.5) / GR * 2 - 1) * RH; if (u * u + w * w > RH * RH) continue;
            const o = [0, 1, 2].map(q => S.c[q] + R[q] * u + U[q] * w + dv[q] * 40), md = dv.map(x => -x); let first = Infinity; for (const t of nearR) { const h = hit(t, o, md); if (h > 0 && h < first) first = h; }
            if (isFinite(first) && 40 - first > rTrue) rTrue = 40 - first; }
          const rTab = lampVisState(S, dv, gu, fx)[2]; nR2++; if (rTab >= rTrue - LAMPVIS.RMIN - 1e-6) okR2++; else if (!wR2) wR2 = `${k} dir ${dv.map(x => x.toFixed(2)).join(',')} table ${rTab.toFixed(2)} m ray cast ${rTrue.toFixed(2)} m`; } }
      check(type, `lens: in the drawn ${pname} pose the reach the shader reads is an upper bound of the posed aircraft's surfaces in front of each lamp (ray cast, 16 directions per light; up to LAMPVIS.RMIN below) (${tr7 ? 'it. 7, M2' : 'round 3, F3'})`, okR2 === nR2,
        { directions: nR2, ok: okR2, worst: wR2 }); }
    // round 3 (recheck F1): the SF50 taxi light's open nose doors hide it from ahead and above (the recheck's GPU cameras, where
    // the rest-geometry table drew it at 0.88-0.90); round 3 (F3): the PC-12's flaps 40 hide the belly beacon from abeam at
    // low elevation (the recheck's cameras; at flaps 0 it is seen there)
    const dirOf = (el, az) => { const e = el * Math.PI / 180, z = az * Math.PI / 180; return [Math.cos(e) * Math.cos(z), Math.sin(e), Math.cos(e) * Math.sin(z)]; };
    if (type === 'SF50' && m.lights.taxi && m.lights.taxi.occ) { const S = m.lights.taxi.occ, own = []; const inS = (p) => { const u = S.ax.map(a => dot3(sub3(p, S.c), a)); return u.every((v, i) => Math.abs(v) <= S.h[i] * 1.05); };
      T.forEach((tri, i) => { if (Tg[i] === m.lights.taxi.part && Tm[i] === S.mat && inS([(tri[0] + tri[3] + tri[6]) / 3, (tri[1] + tri[4] + tri[7]) / 3, (tri[2] + tri[5] + tri[8]) / 3])) own.push(tri); });
      const at = [[13.1, 18.5], [16.5, 38.5], [8, 16.2]].map(([el, az]) => { const dv = dirOf(el, az); return [el, az, +lampVisLookup(S.vis, S, dv, 0).toFixed(3), castShare(T, own, S, dv)]; });
      check(type, 'lens: the taxi light\'s table sees its own open nose-gear doors (drawn gear-down pose, seq \'down\'): <= 0.1 from the recheck\'s cameras ahead / above, as the ray cast of the drawn pose (round 3, F1; the rest-geometry table read 0.87-0.92)',
        at.every(r => r[2] <= 0.1 && r[3] != null && r[3] <= 0.1), { el_az_table_raycast: at.map(r => [r[0], r[1], r[2], r[3] == null ? null : +r[3].toFixed(3)]) }); }
    // (OD5: the newest PC-12 carries its belly beacon 0.47 m further aft and its flaps and legs elsewhere, so the three checks have new cameras: directions in
    // which flaps 40, flaps 30 or a leg half way changes what is seen of this model's beacon; and each value is now also held against the ray cast of that pose)
    if (type === 'PC12' && m.lights.beaconBot && m.lights.beaconBot.occ) { const S = m.lights.beaconBot.occ, own = []; const inS = (p) => { const u = S.ax.map(a => dot3(sub3(p, S.c), a)); return u.every((v, i) => Math.abs(v) <= S.h[i] * 1.05); };
      T.forEach((tri, i) => { if (Tg[i] === m.lights.beaconBot.part && Tm[i] === S.mat && inS([(tri[0] + tri[3] + tri[6]) / 3, (tri[1] + tri[4] + tri[7]) / 3, (tri[2] + tri[5] + tri[8]) / 3])) own.push(tri); });
      const rows = (tris, leg, f, dirs) => dirs.map(([el, az]) => { const dv = dirOf(el, az), r = castShare(tris, own, S, dv); return [el, az, +lampVisState(S, dv, leg, S.visF && f ? lampFlapX(S.visF.set, f) : 0)[0].toFixed(3), r == null ? null : +r.toFixed(3)]; });
      const hid = (R) => R.every(r => r[2] <= 0.1 && r[3] != null && r[3] <= 0.1), see = (R) => R.every(r => r[2] >= 0.45 && r[3] != null && r[3] >= 0.5);   // (0.45, was 0.5: abeam at el 0 a cell has 29 rays on the lens, one is 0.035; the table reads 0.480 / 0.515 there, or 0.515 / 0.515, by which side of an edge one ray falls, the ray cast 0.634)
      { const side = [[0, 80], [0, -80], [-8, 80], [-8, -80]], P40 = trisOf(poseOf({ gear: 1, flaps: 40 })), h40 = rows(P40, 0, 40, side), s0 = rows(T, 0, 0, side);
        check(type, 'lens: the belly beacon\'s flap tables: hidden by the flaps at 40 deg from abeam at low elevation (el 0 and -8, az +-80: table and ray cast <= 0.1), seen there at flaps 0 (table >= 0.45, ray cast >= 0.5) (round 3, F3; cameras of the OD5 model)',
          !!S.visF && hid(h40) && see(s0), { flapTables: !!S.visF, flaps40_el_az_table_raycast: h40, flaps0_el_az_table_raycast: s0, flapLamps: st.flapLamps, flapSet: st.flapSet }); }
      // iteration 7 (M1 / M2): flaps 30 from abeam, the main legs half way from ahead
      { const P30 = trisOf(poseOf({ gear: 1, flaps: 30 })), h30 = rows(P30, 0, 30, [[-5, 70], [-5, -70], [-10, 70], [-10, -70]]), s30 = rows(P30, 0, 30, [[-10, 90], [-10, -90], [-15, 0]]);
        check(type, 'lens: the belly beacon at flaps 30: hidden by the flaps (el -5 and -10, az +-70: table and ray cast <= 0.1), seen behind and under them (el -10 az +-90, el -15 az 0: both >= 0.5) (it. 7, M1; cameras of the OD5 model)', hid(h30) && see(s30), { hidden_el_az_table_raycast: h30, seen_el_az_table_raycast: s30 }); }
      { const PH = trisOf(poseOf({ gear: +gearAtLeg(0.5).toFixed(6), flaps: 0 })), ht = rows(PH, 0.5, 0, [[-10, 55], [-10, -55]]), se = rows(PH, 0.5, 0, [[-15, 0], [-20, 20], [-20, 55]]), up = [55, -55].map(az => +lampVisState(S, dirOf(-10, az), 1, 0)[0].toFixed(3));
        check(type, 'lens: the belly beacon with the gear half way: hidden by a main leg from ahead / below (el -10, az +-55: table and ray cast <= 0.1; seen there with the gear up), seen between and under the legs (el -15 az 0, el -20 az 20 and 55: both >= 0.5) (it. 7, M2; cameras of the OD5 model)',
          hid(ht) && see(se) && up.every(v => v >= 0.5), { hidden_el_az_table_raycast: ht, gear_up_same_cameras: up, seen_el_az_table_raycast: se, transit_lamps: drawn.filter(k => m.lights[k].occ.visG) }); } }
    // the sub-pixel regime: from which distance every light takes a share of its table (w > 0: smaller projected half extent
    // under LENS_R2 px from every direction), and from which distance it is the table alone (under LENS_R1 px), at the app's /
    // the videos' sharpest view (fov 30 deg, 1080 lines). Beyond the first, a lamp the table sees is never drawn at 0 whatever
    // its sub-pixel position (iteration 5 blinked beyond ~60 m); below LENS_R1 px the test is the table alone by construction
    const fs30 = 2 * Math.tan(15 * Math.PI / 180) / 1080; let dTab = 0, dAny = 0, worstK = null, worstA = null;
    for (const k of drawn) { const S = m.lights[k].occ; let mx = 0;
      // the shader's measure (round 3, F2): the minor half-axis of the projected ellipse of the ellipsoid of half extents h (x the
      // table's share, <= 1: left out, so this is the largest the measure gets)
      const a3 = [S.ax[0], S.ax[1], crs(S.ax[0], S.ax[1])];
      const eM = (R, U) => { let a = 0, b = 0, c = 0; for (let q = 0; q < 3; q++) { const x = dot3(a3[q], R), y = dot3(a3[q], U), h2 = S.h[q] * S.h[q]; a += h2 * x * x; b += h2 * x * y; c += h2 * y * y; } return Math.sqrt(Math.max(0, 0.5 * (a + c) - Math.sqrt(0.25 * (a - c) * (a - c) + b * b))); };
      for (const dv of fibD(200)) { const R = nrm3(crs(dv, Math.abs(dv[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])), U = crs(R, dv); mx = Math.max(mx, eM(R, U)); }
      const d1 = mx / (LC.LENS_R1 * fs30), d2 = mx / (LC.LENS_R2 * fs30); if (d1 > dTab) { dTab = d1; worstK = k; } if (d2 > dAny) { dAny = d2; worstA = k; } }
    check(type, 'lens: from 80 m (the nearest range where iteration 5 blinked) every light takes a share of its table even at fov 30 deg / 1080 lines, so a lamp the table sees is never drawn at 0; below LENS_R1 px the test is the table alone (it. 6, R1)', dAny <= 80,
      { every_light_table_share_beyond_m: +dAny.toFixed(1), lamp: worstA, table_alone_beyond_m: +dTab.toFixed(1), largest_lamp: worstK, LENS_R1: LC.LENS_R1, LENS_R2: LC.LENS_R2 });
    // R5: the deck-light ramp ends before the first seat row aft of the deck boundary
    const dk = MODELS[type].deck, seatPart = type === 'PC12' ? 'seat_pax1' : 'cabin_seats';
    const mp = convertGLB(await readModel(type), { ...MODEL_LOAD_OPTS(type), groupBy: 'part' });
    const sg = mp.groups.find(g => g.key === seatPart); let front = -1e9;
    if (sg && sg.opaque) for (let i = 0; i < sg.opaque.pos.length; i += 3) { const x = sg.opaque.pos[i]; if (x < dk.xAft - 0.25 && x > front) front = x; }
    // (a type whose ramp reaches that row says why in deck.rampNote; OD5: neither does, the newest PC-12 has a partition behind its crew seats)
    check(type, 'flight deck: the deck-light ramp ends before the first cabin seat row aft of the deck boundary, or the registry says why not (models.js deck.ramp / rampNote; it. 6, R5)',
      Number.isFinite(dk.ramp) && (dk.xAft - dk.ramp > front || (typeof dk.rampNote === 'string' && dk.rampNote.length > 20)) && (type !== 'SF50' || dk.xAft - dk.ramp > front),
      { xAft: dk.xAft, ramp: dk.ramp, ramp_ends_at: +(dk.xAft - dk.ramp).toFixed(3), seat_row_front_edge: +front.toFixed(3), part: seatPart, rampNote: dk.rampNote || null });
  }
  // shader / scene / drawable / registry wiring of the iteration-6 test
  const shOK = /const float LENS_R1 = 1\.5, LENS_R2 = 3\.0, LENS_G0 = 0\.04, LENS_G1 = 0\.2, LENS_QMIN = 0\.5;/.test(spsrc6)
    && /layout\(location=13\) in vec4 iL4; layout\(location=14\) in vec4 iL5;/.test(spsrc6) && /uniform sampler2DArray uLampVis;/.test(spsrc6)
    && /qn = tab \? smoothstep\(tt\.y, tt\.y \+ LENS_TF, dc\) : 0\.0;/.test(spsrc6) && /float g = mix\(1\.0, smoothstep\(LENS_G0, LENS_G1, T\), qn\);/.test(spsrc6)
    // round 3 (recheck F2): r = the minor half-axis of the lamp ellipsoid's projected ellipse x the table's seen share; the
    // depth test bounded toward the table where the table holds
    && /vec3 h2 = h \* h; float ea = dot\(h2, pr \* pr\), eb = dot\(h2, pr \* pu\), ec = dot\(h2, pu \* pu\);/.test(spsrc6)
    && /float rm = sqrt\(max\(0\.5 \* \(ea \+ ec\) - sqrt\(0\.25 \* \(ea - ec\) \* \(ea - ec\) \+ eb \* eb\), 0\.0\)\);/.test(spsrc6)
    && /float w = qn \* \(1\.0 - smoothstep\(LENS_R1, LENS_R2, rm \* T \/ fp\)\);/.test(spsrc6)
    && /v5 = \(den > 0\.0 \? num \/ den : 1\.0\) \* g;/.test(spsrc6) && /const float LENS_N0 = 0\.25, LENS_N1 = 0\.5, LENS_TF = 0\.5;/.test(spsrc6) && /if \(!tab\) return v5;/.test(spsrc6)
    && /float lo = max\(max\(tq \* smoothstep\(LENS_N0, LENS_N1, T\), tq - LENS_BM\), tq \* LENS_BLO\), hi = min\(1\.0, tq \+ LENS_BM\);/.test(spsrc6)
    && /return mix\(mix\(v5, clamp\(v5, lo, hi\), qn\), tq, w\);/.test(spsrc6) && /const float LENS_BM = 0\.15, LENS_BLO = 0\.5;/.test(spsrc6)
    && /float b = dot\(oc, dir\), D = b \* b - cB, tb = D > 0\.0 \? max\(0\.0, -b - sqrt\(D\)\) : dc;/.test(spsrc6) && /if \(!\(ts < tc - LENS_E0 - LENS_ZEPS \/ max\(dzdt, 1e-12\)\)\) num \+= 1\.0;/.test(spsrc6);
  check('runtime', 'sprites: below LENS_R1..R2 px (the seen part of the lamp: the projected ellipse\'s minor half-axis x the table\'s share) the lens test is the lamp\'s self-visibility table x the share of taps not hidden by another object; above it the iteration-5 test vetoed by the table and bounded toward it (never below max(tq n(T), tq - LENS_BM, tq LENS_BLO), never above tq + LENS_BM); nearer than an occluder of its direction, the depth test alone (it. 6, R1 / R2; round 3, F2)', shOK, LC);
  // round 3 (recheck F3), iteration 7 (M1 / M2): the flap and transit tables reach the shader - glb.js occ.visRun lists a lamp's
  // tables per flap state (base [, transit A, B]), detailed.js lampWorld passes the run, the gear's travel and the flap position,
  // scene.js places the run in consecutive layers of a texture array and packs first layer / travel / stride / flap position into
  // iL5, sprites.js lampTable reads them; both types' tables fit the 256 layers every WebGL2 device has
  const flOK = /const rn = L\.run; B\[o \+ 36\] = rn \? this\.lampVis\.run\(rn\.tables\) : -1; B\[o \+ 37\] = L\.gearUp \|\| 0; B\[o \+ 38\] = rn \? rn\.stride : 1; B\[o \+ 39\] = L\.flapX \|\| 0;/.test(ssrc6)
    && /run: o\.visRun \|\| null, gearUp: o\.vis \? gearSequence\(this\.gear\)\.leg : 0, bs: this\._bs,/.test(dsrc6) && /flapX: o\.visF \? lampFlapX\(o\.visF\.set, this\.flaps\) : 0/.test(dsrc6)
    && /vec3 lampTable\(vec3 dl, float first, float leg, float stride, float fx\)\{/.test(spsrc6) && /lampTable\(At \* \(toC \/ dc\), iL5\.x, iL5\.y, iL5\.z, iL5\.w\)/.test(spsrc6)
    && new RegExp('float x = leg \\* ' + (LAMPVIS.GEARN + 1) + '\\.0;').test(spsrc6) && [[0, 0], [15, 1], [22.5, 1.5], [30, 2], [35, 2.5], [40, 3], [50, 3]].every(([f, x]) => Math.abs(lampFlapX([15, 30, 40], f) - x) < 1e-9) && lampFlapX([15, 39], 39) === 2
    && [0, 0.125, 0.5, 0.875, 1].every(l => Math.abs(gearSequence(gearAtLeg(l)).leg - l) < 1e-6);
  check('runtime', 'sprites: a lamp\'s flap and gear-in-transit tables reach the shader (glb.js occ.visRun, detailed.js lampWorld, scene.js iL5 = first layer / gear travel / stride / flap position, sprites.js lampTable: linear between two settings and two leg positions) (round 3, F3; it. 7, M1 / M2)', flOK, 'scene.js put / LampVisAtlas.run, detailed.js lampWorld, sprites.js lampTable');
  check('runtime', 'sprites: the tables of both detailed types together fit the texture-array layers every WebGL2 device has (MAX_ARRAY_TEXTURE_LAYERS >= 256; the stacked bands had passed the guaranteed 2,048 rows) (it. 7, M1)', nTables7 > 0 && nTables7 <= 256 && /gl\.TEXTURE_2D_ARRAY/.test(ssrc6) && LAMPVIS.NA <= 2048 && LAMPVIS.NE <= 2048, { tables: nTables7, KB: nTables7 * LAMPVIS.NA * LAMPVIS.NE * 4 / 1024 });
  // round 2 (F2): a tap's depth is another object's when it lies more than the aircraft's reach (table channel A) + LENS_XM in
  // front of the lamp's plane - the bounding sphere only for a tap whose texel lies beyond LENS_RHO (= LAMPVIS.RHO) of the line
  // of sight; LENS_XM covers the housing left out of the reach (LAMPVIS.RMIN)
  const LX = Object.fromEntries(['LENS_XM', 'LENS_RHO', 'LENS_TXL'].map(k => [k, +((spsrc6.match(new RegExp(k + ' = ([0-9.]+)')) || [])[1])]));
  const exOK = LX.LENS_RHO === LAMPVIS.RHO && LX.LENS_XM >= LAMPVIS.RMIN && LX.LENS_TXL >= Math.SQRT1_2
    && /return r \* vec3\(1\.0, 25\.5, 25\.5\);/.test(spsrc6) && /float rx = tt\.z \+ LENS_XM;/.test(spsrc6)
    && /float tR = \(dc - rx\) \/ max\(dot\(dir, nc\), 1e-3\), off = length\(vec2\(float\(i\) \* qR, float\(j\) \* qU\)\) \+ LENS_TXL \* fp;/.test(spsrc6)
    && /float tc = mix\(tb, max\(tb, tR\), 1\.0 - smoothstep\(0\.8 \* LENS_RHO, LENS_RHO, off\)\);/.test(spsrc6) && Math.abs(LAMPVIS.TFS * 255 - 25.5) < 1e-9;
  check('runtime', 'sprites: the external-occluder taps count depth more than the aircraft\'s reach + LENS_XM in front of the lamp (not only depth in front of its bounding sphere: another aircraft or a wall 1-3 m in front of a lamp hides it); LENS_RHO = LAMPVIS.RHO, LENS_XM >= LAMPVIS.RMIN (round 2, F2)', exOK, { ...LX, RHO: LAMPVIS.RHO, RMIN: LAMPVIS.RMIN });
  const scOK = /const SPRITE_F = 40;/.test(ssrc6) && /class LampVisAtlas/.test(ssrc6) && /uLampVis: LV\.tex \|\| this\.noLampVis \}/.test(ssrc6)
    && /texStorage3D\(A, 1, gl\.RGBA8, w, h, n\)/.test(ssrc6) && /TEXTURE_WRAP_S, gl\.REPEAT/.test(ssrc6) && /TEXTURE_WRAP_T, gl\.CLAMP_TO_EDGE/.test(ssrc6) && LAMPVIS_BS_MARGIN > 0
    && /m\.lampVis = m\.lamps \? applyLamps\(m, m\.lamps\) : await lampTables\(m, \{ yieldMs: \d+ \}\);/.test(msrc6);
  check('runtime', 'sprites: the lamp tables reach the shader (models.js loadModel computes them, detailed.js lampWorld passes table / gear-up share / bounding sphere, scene.js packs 40 floats and keeps the RGBA8 texture array: azimuth wraps, elevation clamps) (it. 6, it. 7)', scOK, 'models.js loadModel, detailed.js lampWorld, scene.js put / LampVisAtlas');
}

// ---- 12. provenance: SOURCES.json hashes, docs/phase3 captions
{
  const dir = path.join(HWD, 'js/aircraft/models'); const S = JSON.parse(fs.readFileSync(path.join(dir, 'SOURCES.json'), 'utf8'));
  const bad = [];
  // the fleet's files stand in a directory of their own with their own SOURCES.json
  const sub = path.join(dir, 'fleet'), F = fs.existsSync(path.join(sub, 'SOURCES.json')) ? JSON.parse(fs.readFileSync(path.join(sub, 'SOURCES.json'), 'utf8')) : {}, inFleet = fs.existsSync(sub) ? fs.readdirSync(sub).filter(f => f !== 'SOURCES.json') : [];
  for (const f of inFleet) if (!F[f]) bad.push(`fleet/${f}: no entry`); else if (F[f].sha256 !== sha(path.join(sub, f))) bad.push(`fleet/${f}: sha256 ${String(F[f].sha256).slice(0, 12)} != the file's`);
  for (const f of Object.keys(F)) if (!inFleet.includes(f)) bad.push(`fleet/${f}: an entry without a file`);
  for (const f of fs.readdirSync(dir).filter(f => f !== 'SOURCES.json' && f !== 'fleet')) { const e = S[f]; const h = sha(path.join(dir, f));
    if (!e) { bad.push(`${f}: no entry`); continue; } if (e.sha256 !== h) bad.push(`${f}: sha256 ${String(e.sha256).slice(0, 12)} != file ${h.slice(0, 12)}`);
    if ('sha256_match' in e && e.sha256_match !== (e.sha256_recorded_by_builder === h)) bad.push(`${f}: sha256_match ${e.sha256_match} but the builder recorded ${String(e.sha256_recorded_by_builder).slice(0, 12)}`); }
  for (const [type, e] of Object.entries(MODELS)) { const meta = fileURLToPath(e.meta); if (!fs.existsSync(meta)) continue; const pv = JSON.parse(fs.readFileSync(meta, 'utf8'))._provenance || {};
    if (pv.glb_sha256 && pv.glb_sha256 !== sha(fileURLToPath(e.url))) bad.push(`${type}: meta _provenance.glb_sha256 != the GLB on disk`); }
  check('provenance', 'js/aircraft/models/SOURCES.json = the files on disk', bad.length === 0, bad.length ? bad : 'every model file hashed as recorded');
  // fix round 2: the builders are identified by the hashes of their sources (tools/models is not in git, so a commit hash
  // did not identify them): the recorded per-file hashes must equal the files on disk now, i.e. a rebuild from this tree
  // reproduces the GLB (SF50: build_sf50.py _provenance; PC-12: the variant builder + the pc12 sources it ran)
  const REPO = path.resolve(HWD, '..'), treeOf = (files) => { const h = crypto.createHash('sha256'); const now = {}; for (const f of Object.keys(files).sort()) { now[f] = fs.existsSync(path.join(REPO, f)) ? sha(path.join(REPO, f)) : null; h.update(`${f} ${now[f]}\n`); } return { tree: h.digest('hex'), changed: Object.keys(files).filter(f => files[f] !== now[f]) }; };
  const prov = {}, pbad = [];
  for (const [type, e] of Object.entries(MODELS)) { const meta = fileURLToPath(e.meta); if (!fs.existsSync(meta)) continue; const M = JSON.parse(fs.readFileSync(meta, 'utf8')), pv = M._provenance || {};
    if (type === 'SF50') { if (!pv.sources_sha256) { pbad.push('SF50: no sources_sha256 in _provenance'); continue; } const t = treeOf(pv.sources_sha256);
      if (t.tree !== pv.sources_tree_sha256) pbad.push('SF50 builder sources changed since the build: ' + t.changed.join(', '));
      // OD5: the second step (tools/models/sf50/pack_sf50.mjs) and its mesh tools
      const pk = (pv.packed && pv.packed.packer_sha256) || {}, pc = treeOf(pk).changed; if (!Object.keys(pk).length || pc.length) pbad.push('SF50 packer changed since the build: ' + (pc.join(', ') || 'no packer_sha256')); prov.SF50 = { builder_state: pv.builder_state, sources: Object.keys(pv.sources_sha256).length, tree: String(pv.sources_tree_sha256).slice(0, 16) }; }
    if (type === 'PC12') { // OD5: the import names its source blob; where the commit is in this clone, the blob must have the recorded hash (a shallow clone: reported)
      let blob = null; try { blob = crypto.createHash('sha256').update(execFileSync('git', ['-C', REPO, 'cat-file', 'blob', pv.commit + ':pc12/out/pc12.glb'], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })).digest('hex'); } catch { blob = null; }
      if (blob && blob !== pv.source_sha256) pbad.push('PC12: the source blob is not the recorded one'); prov.PC12 = { source: pv.source, commit: String(pv.commit).slice(0, 8), source_sha256: String(pv.source_sha256).slice(0, 16), blob_in_this_clone: blob ? 'checked' : 'commit not present' }; continue; }
    if (type === 'PC12-variant') { const v = pv.variant; const bs = sha(path.join(REPO, v.builder)); if (bs !== v.builder_sha256) pbad.push('PC12 variant builder changed since the build');
      const t = treeOf(v.pc12_sources || {}); if (t.tree !== v.pc12_sources_tree_sha256) pbad.push('PC12 pc12 sources changed since the variant build: ' + t.changed.join(', '));
      prov.PC12 = { variant: v.set, builder_sha256: v.builder_sha256.slice(0, 16), pc12_sources_tree: v.pc12_sources_tree_sha256.slice(0, 16), pc12_sources_dirty: v.pc12_sources_dirty }; } }
  check('provenance', 'builder sources on disk = the ones recorded at build time (rebuild reproduces the GLB)', pbad.length === 0, { problems: pbad, models: prov });
  const pdir = path.join(HWD, 'docs/phase3'), cap = fs.existsSync(path.join(pdir, 'SOURCES.json')) ? JSON.parse(fs.readFileSync(path.join(pdir, 'SOURCES.json'), 'utf8')) : {};
  const imgs = fs.readdirSync(pdir).filter(f => /\.(png|jpe?g)$/i.test(f)); const cur = Object.fromEntries(Object.entries(MODELS).map(([t, e]) => [t, sha(fileURLToPath(e.url))]));
  const noCap = imgs.filter(f => !cap[f] || !cap[f].caption || !cap[f].licence), stale = [], superseded = [];
  for (const f of imgs) { const c = cap[f]; if (!c || !c.model) continue; if (c.superseded) { superseded.push(f); continue; } if (c.model_sha256 !== cur[c.model]) stale.push(`${f}: ${String(c.model_sha256).slice(0, 12)} != ${c.model} ${cur[c.model].slice(0, 12)}`); }
  const orphan = Object.keys(cap).filter(k => k !== '_note' && !imgs.includes(k));
  check('provenance', 'docs/phase3: every image captioned (licence notice), current-model claims match the model file', noCap.length === 0 && stale.length === 0 && orphan.length === 0,
    { images: imgs.length, uncaptioned: noCap, stale_claims: stale, captions_without_image: orphan, marked_superseded: superseded.length });
  // the write-ups too (fix round 2: docs/phase3_render.md kept calling a superseded SF50 build 'final'): every
  // docs/phase3_*.md that names a model must name its CURRENT file hash (first 8 hex digits) or carry a SUPERSEDED banner in
  // its first 15 lines. A banner line that names a type (PC-12 / pc12.glb, SF50 / sf50.glb) marks only that type's parts of
  // the page superseded (fix round 3 iteration 2: docs/phase3_video.md's PC-12 clips show an earlier build, its SF50 clips the
  // current one); a banner that names no type marks the whole page
  const mdBad = [], mdMarked = [];
  for (const f of fs.readdirSync(path.join(HWD, 'docs')).filter(f => /^phase3_.*\.md$/.test(f))) { const t = fs.readFileSync(path.join(HWD, 'docs', f), 'utf8'); const head = t.split('\n').slice(0, 15).join('\n');
    const TYPES = [['SF50', /SF50|sf50\.glb/], ['PC12', /PC-12|pc12\.glb/]], banners = head.split('\n').filter(l => /SUPERSEDED/.test(l));
    if (banners.some(l => !TYPES.some(([, re]) => re.test(l)))) { mdMarked.push(`docs/${f}: all`); continue; }
    for (const [type, re] of TYPES) { if (banners.some(l => re.test(l))) { mdMarked.push(`docs/${f}: ${type}`); continue; }
      if (cur[type] && re.test(t) && !t.includes(cur[type].slice(0, 8))) mdBad.push(`docs/${f}: names ${type} but not its current hash ${cur[type].slice(0, 8)}`); } }
  // licence notice plumbing (fix round 2, finding F12 residual; closed in fix round 3, finding V1): the docs/phase3 row in
  // docs/ATTRIBUTION.md and docs/phase3 in tools/check_airport.py's SOURCES scope. A plain check since fix round 3 (was KNOWN)
  const attr = fs.readFileSync(path.join(HWD, 'docs/ATTRIBUTION.md'), 'utf8'), chk = fs.readFileSync(path.join(HWD, 'tools/check_airport.py'), 'utf8');
  const plumb = { attribution_row: /docs\/phase3\//.test(attr), check_airport_scope: /hwd3d\/docs\/phase3/.test(chk) };
  check('provenance', 'docs/phase3 in docs/ATTRIBUTION.md and in tools/check_airport.py SOURCES coverage', plumb.attribution_row && plumb.check_airport_scope,
    { ...plumb, missing: Object.values(plumb).filter(v => !v).length, closed: 'fix round 3 (finding V1): docs/ATTRIBUTION.md Phase 3 row, check_airport.py scans docs/phase3' });
  check('provenance', 'docs/phase3_*.md name the current model hashes (or are marked SUPERSEDED)', mdBad.length === 0, mdBad.length ? mdBad : { result: 'every write-up current or marked', marked_superseded: mdMarked });
  // decision (b) token grep (fix round 3 iteration 3, finding F1): no raster-registration / digitising token (px/m, px/in,
  // "<n> px", "<n> dpi") in the Phase 3a write-ups, the model builders and facts, the model metas / SOURCES and the image
  // captions - the readings live in refs/cache/local/models/. Iteration 2 missed docs/phase3_render.md (its D3 quoted the raster
  // resolution and registration scale). docs/phase3_video.md (Phase 3b: screen pixels of the video frames) is not in scope
  {
    const TOK = /px\/m|px\/in|\b\d+(\.\d+)? ?px\b|\b\d+[- ]?dpi\b/;
    const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
    const files = ['docs/phase3_models.md', 'docs/phase3_sf50.md', 'docs/phase3_render.md', 'docs/phase3/SOURCES.json'].map(f => path.join(HWD, f))
      .concat(walk(path.join(HWD, 'tools/models')).filter(f => /\.(py|md|mjs|json)$/.test(f)))
      .concat(walk(path.join(HWD, 'js/aircraft/models')).filter(f => /\.json$/.test(f))).filter(f => fs.existsSync(f));
    const hits = [];
    const SELF = /\(px\/m, px\/in|const TOK = /;   // this check's own lines (its token list) in this file
    for (const f of files) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { const mm = l.match(TOK); if (mm && !SELF.test(l)) hits.push(`${path.relative(HWD, f)}:${i + 1}: ${mm[0]}`); });
    check('provenance', 'no digitised raster readings (px/m, px/in, <n> px, <n> dpi) in the committed Phase 3a files (decision (b))', hits.length === 0,
      hits.length ? hits.slice(0, 20) : { files_scanned: files.length, tokens: String(TOK) });
  }
}

// ---- 12b. OD5: the model files - size, levels, what is in them
for (const type of ['PC12', 'SF50']) {
  if (!models[type]) continue; const file = fileURLToPath(MODELS[type].url), bytes = fs.statSync(file).size, { json } = parseGLB(fs.readFileSync(file)), X = json.extensions && json.extensions.HWD_mesh_pack, M = models[type].m;
  const meta = JSON.parse(fs.readFileSync(fileURLToPath(MODELS[type].meta), 'utf8')), st = (meta._provenance.packed || meta._provenance).triangles;
  check(type, 'file: at most 20 MB, packed (HWD_mesh_pack), no texture, no text or registration material', bytes <= 20e6 && !!X && !(json.images || []).length && !json.materials.some(mt => /legend|placard|decal|reg_|logo/i.test(mt.name)), { bytes, vertices: X && X.nv, triangles: X && X.ni / 3, step_mm: X && X.step * 1000, normal_bits: X && X.nbits });
  // the far level against the near one: a sample of its vertices and triangle centres to the nearest near-level triangle of the same moving group
  const dist2 = (p, a, b, c) => { const ab = [0, 1, 2].map(k => b[k] - a[k]), ac = [0, 1, 2].map(k => c[k] - a[k]), ap = [0, 1, 2].map(k => p[k] - a[k]), D = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], d1 = D(ab, ap), d2 = D(ac, ap); const at = (u, v) => { const q = [0, 1, 2].map(k => a[k] + ab[k] * u + ac[k] * v - p[k]); return D(q, q); };
    if (d1 <= 0 && d2 <= 0) return at(0, 0); const bp = [0, 1, 2].map(k => p[k] - b[k]), d3 = D(ab, bp), d4 = D(ac, bp); if (d3 >= 0 && d4 <= d3) return at(1, 0); const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
    const cp = [0, 1, 2].map(k => p[k] - c[k]), d5 = D(ab, cp), d6 = D(ac, cp); if (d6 >= 0 && d5 <= d6) return at(0, 1); const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6)); const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return at(1 - w, w); }
    const k = 1 / (va + vb + vc); return at(vb * k, vc * k); };
  let n = 0, over = 0, worst = { d: 0 }; const C = 0.03, inside = new Set(['Interior', 'Doors']);
  for (const g of M.groups) { if (!g.far || !g.far.opaque || !g.opaque) continue; const P = g.opaque.pos, I = g.opaque.idx, H = new Map(), key = (x, y, z) => x * 73856093 ^ y * 19349663 ^ z * 83492791;
    for (let t = 0; t < I.length; t += 3) { const q = [0, 1, 2].map(k => [P[I[t] * 3 + k], P[I[t + 1] * 3 + k], P[I[t + 2] * 3 + k]]), lo = q.map(v => Math.floor((Math.min(...v) - 0.004) / C)), hi = q.map(v => Math.floor((Math.max(...v) + 0.004) / C)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z), l = H.get(k); if (l) l.push(t); else H.set(k, [t]); } }
    const F = g.far.opaque, at = (i, Q) => [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]], cls = (i) => M.materials[F.mat[i]].matId;
    for (let t = 0; t < F.idx.length; t += 3 * 5) { if ([23, 26, 22].includes(cls(F.idx[t]))) continue;   // (the cabin's far level has its own, wider tolerance)
      const a = at(F.idx[t], F.pos), b = at(F.idx[t + 1], F.pos), c = at(F.idx[t + 2], F.pos), p = [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3); let best = 1; for (const q of H.get(key(...p.map(v => Math.floor(v / C)))) || []) best = Math.min(best, dist2(p, at(I[q], P), at(I[q + 1], P), at(I[q + 2], P))); const d = Math.sqrt(best); n++; if (d > FAR_ERR * 2) over++; if (d > worst.d && d < 1) worst = { d, at: p.map(r3), group: g.key }; } }
  void inside;
  check(type, 'far level: the centres of its exterior triangles lie within twice FAR_ERR of the near level (98 %; the simplifier bounds the error quadric, not every point)', n > 1000 && over / n <= 0.02, { sampled: n, over, share_over: +(over / n).toFixed(4), worst_mm: +(worst.d * 1000).toFixed(1), worst_at: worst.at, group: worst.group, FAR_ERR_mm: FAR_ERR * 1000 });
  info(type, 'triangles (import record)', st);
}

// ---- 12c. OD5 review round 1: what the review saw and no check had caught (docs/phase3_models.md 16.9)
// (a) nothing that shows is missing from the packed model: rays from all round, aimed at points of the source's exterior, must meet the packed near level where they meet the
//     source (the dark end of the SF50's exhaust duct had been dropped as hidden). The PC-12's source is read from git, the SF50's is the builder's file (SKIP without it).
//     A seam strip of the source is 0.8 mm proud of the skin and is drawn as a line on that skin (level 3, 16.10): a ray that grazes it meets the skin behind it a good way further on, so
//     there the skin has to be within 3 mm measured across it, not within 5 mm along the ray
{ const PK = await import('./pc12/glbpack.mjs'), IM = fs.readFileSync(path.join(HWD, 'tools/models/pc12/import_pc12.mjs'), 'utf8');
  const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const SRC = { PC12: () => { try { return execFileSync('git', ['-C', path.resolve(HWD, '..'), 'cat-file', 'blob', 'ce305b33:pc12/out/pc12.glb'], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } },
    SF50: () => { const f = path.join(HWD, 'out/sf50_src/sf50.glb'); return fs.existsSync(f) ? fs.readFileSync(f) : null; } };
  for (const type of ['PC12', 'SF50']) { if (!models[type]) continue; const name = 'every surface seen from outside is in the packed near level (60,000 rays aimed at the source\'s exterior meet it within 5 mm of the source)';
    const src = SRC[type](); if (!src) { skip(type, name, 'the source model is not here (SF50: python3 -B tools/models/sf50/build_sf50.py)'); continue; }
    const { json, parts } = PK.readParts(src), DROP = type === 'PC12' ? new RegExp(IM.match(/const DROP = \/(.*)\/;/)[1]) : /^$/, DMAT = type === 'PC12' ? new RegExp(IM.match(/const DROP_MAT = \/(.*)\/;/)[1]) : /^$/;
    const inside = (p, x) => p.extras.group === 'Interior' || /^(lining|leather|carpet|zinc|interior|jamb|glazing_retainer)/.test(x.name), T = [], tag = [], L = [], cum = []; let area = 0;
    for (const p of parts) { if (DROP.test(p.id)) continue; for (const x of p.prims) { if (DMAT.test(x.name) || x.line || json.materials[x.mat].alphaMode === 'BLEND') continue; const io = inside(p, x), wick = x.name === 'black' && /^winglet/.test(p.id);
      for (let t = 0; t < x.idx.length; t += 3) { const V = [0, 1, 2].map(k => { const v = x.idx[t + k] * 3; return [x.pos[v], x.pos[v + 1], x.pos[v + 2]]; }); T.push(...V.flat()); tag.push(io || wick ? null : p.id + '/' + x.name); if (io || wick) continue;
        const u = V[1].map((q, i) => q - V[0][i]), w = V[2].map((q, i) => q - V[0][i]); area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; L.push(V); cum.push(area); } } }
    const g = await unpackGLB(fs.readFileSync(fileURLToPath(MODELS[type].url))), J = g.json, Q = []; const show = new Map(); (function walk(i, sh) { const n = J.nodes[i]; sh = (n.extras && n.extras.show) || sh; if (n.mesh != null) show.set(n.mesh, sh); (n.children || []).forEach(c => walk(c, sh)); })(J.scenes[0].nodes[0], null);
    J.meshes.forEach((me, i) => { if (/^(air|fast)$/.test(show.get(i) || '')) return; for (const pr of me.primitives) { const e = pr.extensions.HWD_mesh_pack; if (e.lod || J.materials[pr.material].alphaMode === 'BLEND') continue; for (let k = e.i0; k < e.i0 + e.ni; k++) { const v = (e.v0 + g.packed.idx[k]) * 3; Q.push(g.packed.pos[v], g.packed.pos[v + 1], g.packed.pos[v + 2]); } } });
    const rnd = mulberry(7), N = 60000, R = new Float64Array(N * 6); for (let i = 0; i < N; i++) { const a = rnd() * area; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < a) lo = m + 1; else hi = m; } let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const V = L[lo], P = [0, 1, 2].map(k => V[0][k] + (V[1][k] - V[0][k]) * u + (V[2][k] - V[0][k]) * v), z = 2 * rnd() - 1, f = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z), d = [r * Math.cos(f), z, r * Math.sin(f)]; for (let k = 0; k < 3; k++) { R[i * 6 + k] = P[k] + d[k] * 25; R[i * 6 + 3 + k] = -d[k]; } }
    const A = PK.surfaceHits(Float32Array.from(T), R), B = PK.surfaceHits(Float32Array.from(Q), R), by = {}; let n = 0, bad = 0, grazed = 0; const steep = (t, i) => { const q = (v, k) => T[(t * 3 + v) * 3 + k], u = [0, 1, 2].map(k => q(1, k) - q(0, k)), v = [0, 1, 2].map(k => q(2, k) - q(0, k)), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; return Math.abs(c[0] * R[i * 6 + 3] + c[1] * R[i * 6 + 4] + c[2] * R[i * 6 + 5]) / (Math.hypot(...c) || 1); };
    for (let i = 0; i < N; i++) { const w = A.tri[i] >= 0 && tag[A.tri[i]]; if (!w) continue; n++; if (B.t[i] > A.t[i] + 0.005) { if (/\/seam$/.test(w) && (B.t[i] - A.t[i]) * steep(A.tri[i], i) < 0.003) { grazed++; continue; } bad++; by[w] = (by[w] || 0) + 1; } }
    // (a ray along an edge may pass it on one side in one file and on the other in the other: single ones, everywhere; a missing surface is many on one part)
    const worst = Object.entries(by).sort((a, b) => b[1] - a[1])[0] || ['-', 0];
    check(type, name, n > 20000 && bad / n < 0.0015 && worst[1] <= 12, { rays_on_the_exterior: n, missed: bad, most_on_one_part: worst, grazing_a_seam_with_the_skin_under_it: grazed }); } }
// (b) no daylight through the engine: rays into the SF50's nozzle and the PC-12's exhaust stacks end on their dark inside, in the near and the far level
{ const PK = await import('./pc12/glbpack.mjs');
  const AIM = { SF50: { what: 'exhaust nozzle', box: [[-2.66, 2.03 - 0.150, -0.150], [-2.655, 2.03 + 0.150, 0.150]], round: true, eyes: [[-15, 1.6, 0.6], [-15, 3.4, 1.2], [-22, 4.5, 5], [-30, 1.6, 0], [-7, 2.6, 0.3], [-48, 0.5, 12]] },
    PC12: { what: 'exhaust stacks', box: [[4.52, 1.615, -0.730], [4.60, 1.750, -0.685]], eyes: [[2.4, 1.6, -3.4], [0, 2.2, -3], [-10, 2, -6], [-20, 4, -8], [-3, 1.7, -4]] } };
  for (const [type, a] of Object.entries(AIM)) { if (!models[type]) continue; const M = models[type].m, out = {}; let ok = true;
    for (const lod of ['near', 'far']) { const T = [], mt = []; for (const gr of M.groups) { if (gr.show === 'air' || gr.show === 'fast' || gr.show === 'slow' || gr.mover >= 0) continue; const d = lod === 'near' ? gr.opaque : gr.far && gr.far.opaque; if (!d) continue; for (let t = 0; t < d.idx.length; t += 3) { mt.push(M.materials[d.mat[d.idx[t]]].name); for (let k = 0; k < 3; k++) { const v = d.idx[t + k] * 3; T.push(d.pos[v], d.pos[v + 1], d.pos[v + 2]); } } }
      const R = []; for (const E of a.eyes) for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) { const f = (i + 0.5) / 24, h = (j + 0.5) / 24, [lo, hi] = a.box; if (a.round && Math.hypot(f - 0.5, h - 0.5) > 0.5) continue; const P = [lo[0] + (hi[0] - lo[0]) * f, lo[1] + (hi[1] - lo[1]) * h, lo[2] + (hi[2] - lo[2]) * f], d = P.map((v, k) => v - E[k]), l = Math.hypot(...d); R.push(...E, ...d.map(v => v / l)); }
      const H = PK.surfaceHits(Float32Array.from(T), Float64Array.from(R)), by = {}; let n = 0, bad = 0; H.tri.forEach((t, i) => { const nm = t < 0 ? 'nothing' : mt[t], P = [0, 1, 2].map(k => R[i * 6 + k] + R[i * 6 + 3 + k] * (t < 0 ? 0 : H.t[i])); const lo = a.box[0]; if (t >= 0 && P[0] < lo[0] - 0.02) return;   // something in front of the opening (a tail surface)
        n++; if (!/^(exhaust|inlet_dark|hot_section|seal|black)/.test(nm)) { bad++; by[nm] = (by[nm] || 0) + 1; } }); out[lod] = { rays: n, through: bad, by }; if (!(n > 500) || bad > 0.004 * n) ok = false; }
    check(type, 'no daylight through the ' + a.what + ' (rays from behind end on the dark inside, near and far level)', ok, out); } }
// (c) panel lines are drawn as lines: level 3 of both files, a width under 11 mm each (negative on the centre line), the unit direction across everywhere; program 'acline'
for (const type of ['PC12', 'SF50']) { if (!models[type]) continue; let v = 0, bad = 0, wide = 0, m0 = 0; for (const g of models[type].m.groups) { const d = g.lines; if (!d) continue; v += d.wid.length; for (let i = 0; i < d.wid.length; i++) { const l = Math.hypot(d.across[i * 3], d.across[i * 3 + 1], d.across[i * 3 + 2]); if (Math.abs(l - 1) > 1e-3) bad++; if (d.wid[i] < 0) m0++; const w = Math.abs(d.wid[i]); if (!(w > 0.0004 && w < 0.011)) wide++; } }
  check(type, 'panel lines and seals are lines of their own (width under 11 mm, sides and centre line told apart)', v > 500 && !bad && !wide && m0 > 0.2 * v, { vertices: v, on_the_centre_line: m0, bad_direction: bad, bad_width: wide, triangles: models[type].m.stats.lodTris.lines }); }
{ const vs = AC_LINE_VS, ok = /\+ a \* f \* side/.test(vs) && !/LINE_PX/.test(vs.split('main')[1]) && /#ifdef AC_LINE[\s\S]*cover/.test(ACOBJ_FS) && /writeOut\(min\(col, vec3\(30000\.0\)\), vWP, cover\)/.test(ACOBJ_FS);
  check('runtime', 'acline: a line narrower than a pixel is widened to the filter and blended by its coverage', ok, { LINE_PX }); }
// (d) the fan becomes a disc when it runs, as the propeller
if (models.SF50) { const d = new DetailedAircraft(null, { model: models.SF50.m }); await d.ready; const p = d.res.prop; check('SF50', 'the running fan is a blurred disc: blades in a group of their own, a disc of their radius, coverage and colour', !!p && p.fan && p.n === 0 && p.R > 0.15 && p.R < 0.25 && p.rings.some(r => r.cover > 0.5), p && { R: r3(p.R), hub: r3(p.hub), cover_at_mid_span: r3(p.rings[Math.floor(p.rings.length * 0.7)].cover) }); }
// (e) landing and taxi lights: no step in the intensity seen by a camera passing out of the beam (it was cut to nothing where 1 % of 770,000 cd was left)
{ let worst = { r: 1 }; for (const [cd, half] of [[LANDING_CD, (LANDING_BEAM[0] + LANDING_BEAM[1]) / 4], [TAXI_CD, 10]]) { let q = beamIntensity(0, cd, half); for (let a = 0.25; a <= 90; a += 0.25) { const v = beamIntensity(a, cd, half); const r = Math.max(v, 10) / Math.max(q, 10); if (r < worst.r) worst = { r: +r.toFixed(3), at_deg: a, cd }; if (v > q + 1e-9) worst = { r: 0, rises_at: a }; q = v; } }
  check('runtime', 'landing / taxi beams fall off without a step (at most 10 % per quarter degree down to 10 cd)', worst.r >= 0.9 && beamIntensity(90, LANDING_CD, 7.75) === 0, worst); }

// (f) an aircraft without a taxi lamp taxis with its landing lamps, at the taxi light's intensity; one that has the lamp uses that one alone; nothing is laid on top of a lit landing light
{ const { aircraftSprites, setLightViewer, setLightEnv } = await import('../../js/env/aircraft_lights.js'), ax = { fwd: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0], landDir: [0, 0, -1], taxiDir: [0, 0, -1] }, two = { landL: [-2, 1, 0], landR: [2, 1, 0] }, n = (L, on) => aircraftSprites(L, ax, on, 0, 1).filter(s => s.beam === 'taxi'); setLightEnv(null); setLightViewer([0, 1, -60]);
  const a = n(two, { taxi: true }), b = n({ ...two, taxi: [0, 1, 0] }, { taxi: true }), c = n(two, { taxi: true, landing: true }), d = n({ landL: null, landR: two.landR }, { taxi: true }); setLightViewer(null);
  check('runtime', 'taxi light: at the landing lamps of an aircraft that has no lamp for it', a.length === 2 && b.length === 1 && b[0].p[0] === 0 && !c.length && d.length === 1 && Math.abs(a[0].i / b[0].i - 1) < 0.05, { without: a.length, with: b.length, landing_lit: c.length }); }
// (g) follow and chase start on a side from which the aircraft is seen; an aircraft parked at a hangar door stands before the wall, not in it (a wall 6 m high north of z = 0 here)
{ const { CameraRig } = await import('../../js/live/controls.js'), { Traffic } = await import('../../js/live/traffic.js'), { samples } = await import('../../js/live/ground.js'), D = Math.PI / 180, P = CameraRig.prototype, wall = (x, z) => z < 0, rig = { roofAt: (x, z) => (wall(x, z) ? 6 : null), heightAt: () => 0, clearTo: P.clearTo }, p = [0, 1.5, 6], away = (yaw) => P.freeYaw.call(rig, p, yaw, 9 * D, 35);
  const kept = away(170 * D), turned = away(0), high = P.freeYaw.call(rig, [0, 1.5, 60], 0, 9 * D, 35), T = { ...withModelFrame(gaDims('C172')) }, over = (q) => { const s = samples(T, q.x, q.z, q.hdg); return s.outline.concat(s.fus, s.gear).some(w => wall(w[0], w[1])); }, tr = { site: { building: wall, buildingAt: (x, z) => (wall(x, z) ? { kind: 'hangar', name: 'H' } : null) } };
  const pose = (hdg) => Traffic.prototype.clearOfDoor.call(tr, { x: 3, z: 1.5, hdg, rule: 'r', src: 'obs' }, T), out = pose(180), nin = pose(0), far = Traffic.prototype.clearOfDoor.call(tr, { x: 3, z: 40, hdg: 180, src: 'obs' }, T), along = pose(90);
  check('runtime', 'the follow camera starts on the free side of a building and keeps its direction where nothing stands in the way', kept === 170 * D && high === 0 && P.clearTo.call(rig, p, turned, 9 * D, 35) >= 35 && Math.abs(turned) > 60 * D, { behind_the_wall_deg: Math.round(turned / D) });
  check('runtime', 'an aircraft parked at a hangar door is moved along its own axis until nothing of it is over the building, nose out forward, nose in back, and marked inferred', !over(out) && !over(nin) && Math.abs(out.x - 3) < 1e-6 && out.z > 1.5 && nin.z > 1.5 && out.src === 'inf' && far.z === 40 && far.src === 'obs' && along.inWall === 'H', { nose_out_m: r3(out.z - 1.5), nose_in_m: r3(nin.z - 1.5) }); }

// ---- 12d. the small leftovers before filming (docs/phase3_models.md 16.10)
// (a) what stands still ends at a control surface's hinge and side gaps: nothing of another part may run along its free trailing edge (the SF50's yaw-SAS surfaces left a black frame behind)
for (const type of ['PC12', 'SF50']) { if (!models[type]) continue; const M = models[type].m, C = 0.02, key = (p) => p.map(v => Math.floor(v / C)).join(), kind = /^(aileron|flap|elevator|rudder|ruddervator|tab)$/, bad = {}, seen = {};
  const under = (i, top) => { for (let q = i; q >= 0; q = M.parts[q].parent) if (q === top) return true; return false; };
  for (const g of M.groups) { const pt = g.mover >= 0 && M.parts[g.mover]; if (!pt || !kind.test(pt.pivot.kind) || g.show || !g.opaque) continue; const P = g.opaque.pos, O = pt.pivot.origin, A = pt.pivot.axis, NB = 14, st = (i) => { const d = [0, 1, 2].map(k => P[i + k] - O[k]), t = d[0] * A[0] + d[1] * A[1] + d[2] * A[2]; return [t, d.map((v, k) => v - A[k] * t)]; };
    let t0 = 1e9, t1 = -1e9; for (let i = 0; i < P.length; i += 3) { const t = st(i)[0]; t0 = Math.min(t0, t); t1 = Math.max(t1, t); } const far = new Float64Array(NB), bin = (t) => Math.min(NB - 1, Math.floor((t - t0) / (t1 - t0) * NB)); for (let i = 0; i < P.length; i += 3) { const [t, d] = st(i), b = bin(t); far[b] = Math.max(far[b], -d[0]); }   // (-x: aft)
    const edge = new Map(); let n = 0; for (let i = 0; i < P.length; i += 3) { const [t, d] = st(i), b = bin(t); if (b < 1 || b > NB - 2 || -d[0] < far[b] - 0.004) continue; const p = [P[i], P[i + 1], P[i + 2]], k = key(p); if (!edge.has(k)) edge.set(k, []); edge.get(k).push(p); n++; }
    let hit = 0; for (const h of M.groups) { if (h === g || !h.opaque || (h.mover >= 0 && (under(h.mover, g.mover) || under(g.mover, h.mover) && M.parts[g.mover].pivot.kind === 'tab'))) continue; const Q = h.opaque.pos;
      for (let i = 0; i < Q.length; i += 3) { const p = [Q[i], Q[i + 1], Q[i + 2]], c = p.map(v => Math.floor(v / C)); let near = false; for (let x = -1; x <= 1 && !near; x++) for (let y = -1; y <= 1 && !near; y++) for (let z = -1; z <= 1 && !near; z++) for (const e of edge.get([c[0] + x, c[1] + y, c[2] + z].join()) || []) if (Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]) < 0.008) { near = true; break; } if (near) hit++; } }
    seen[pt.id] = n; if (hit) bad[pt.id] = hit; }
  check(type, 'no fixed part runs along the free trailing edge of a control surface (within 8 mm of it, the end twelfths left out)', Object.keys(seen).length >= 6 && Object.values(seen).every(v => v > 3) && !Object.keys(bad).length, { surfaces: Object.keys(seen).length, vertices_of_other_parts: bad }); }
// (b) no sun through the slots of the wing's control surfaces: in the shadow level seen from the sun (el 50, 63, 76 deg, eight directions, 3 mm cells) no lit cell of the wing has shade within 15 mm on
// both sides of it, along the span or along the chord. One lit texel of the map is a spot of 25 mm on the ground however thin the slit it looks through, so every such cell counts
// (up to 19 are the small steps where one surface's trailing edge ends beside another's; the files of 16.9: 161 SF50, 244 PC-12)
for (const type of ['PC12', 'SF50']) { if (!models[type]) continue; const M = models[type].m, kin = new Kinematics(M), P = kin.pose({ flaps: 0 }), RES = 0.003, LIM = 30, spots = []; const wing = M.groups.filter(g => g.shadow && g.shadow.opaque && !g.show && (g.mover < 0 || /^(aileron|flap)$/.test(M.parts[g.mover].pivot.kind) || /^ail_tab/.test(M.parts[g.mover].id)));
  const tips = M.groups.filter(g => g.mover >= 0 && M.parts[g.mover].pivot.kind === 'aileron').map(g => g.bbox), z0 = 0.9, zw = Math.max(...tips.map(b => b[5])), x0 = Math.min(...tips.map(b => b[0])) - 0.25, x1 = Math.max(...tips.map(b => b[3])) + 0.9, yw = tips[0][4];
  for (const el of [50, 63, 76]) for (let az = 0; az < 360; az += 45) for (const side of [-1, 1]) { const D = Math.PI / 180, s = [Math.cos(el * D) * Math.cos(az * D) / Math.sin(el * D), Math.cos(el * D) * Math.sin(az * D) / Math.sin(el * D)];   // the shadow on the plane y = yw, from the points above and below it
    const W = Math.ceil((x1 - x0) / RES), H = Math.ceil((zw - z0) / RES), G = new Uint8Array(W * H);
    for (const g of wing) { const d = g.shadow.opaque, m = g.mover >= 0 && P[g.mover]; const X = new Float32Array(d.pos.length / 3), Z = new Float32Array(d.pos.length / 3); for (let i = 0; i < X.length; i++) { let p = [d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]]; if (m) p = xform(m, p); X[i] = (p[0] - s[0] * (p[1] - yw) - x0) / RES; Z[i] = ((p[2] - s[1] * (p[1] - yw)) * side - z0) / RES; }
      for (let t = 0; t < d.idx.length; t += 3) { const [a, b, c] = [d.idx[t], d.idx[t + 1], d.idx[t + 2]], h0 = Math.max(0, Math.ceil(Math.min(Z[a], Z[b], Z[c]) - 0.5)), h1 = Math.min(H - 1, Math.floor(Math.max(Z[a], Z[b], Z[c]) - 0.5)); for (let h = h0; h <= h1; h++) { const zc = h + 0.5; let lo = 1e9, hi = -1e9; for (const [u, v] of [[a, b], [b, c], [c, a]]) { if ((Z[u] <= zc) === (Z[v] <= zc)) continue; const x = X[u] + (X[v] - X[u]) * (zc - Z[u]) / (Z[v] - Z[u]); lo = Math.min(lo, x); hi = Math.max(hi, x); } for (let x = Math.max(0, Math.ceil(lo - 0.5)); x <= Math.min(W - 1, Math.floor(hi - 0.5)); x++) G[h * W + x] = 1; } } }
    let cells = 0, at = null; const L = 5; for (let h = L; h < H - L; h++) for (let x = L; x < W - L; x++) { const k = h * W + x; if (G[k]) continue; let a = 0, b = 0, c = 0, d = 0; for (let q = 1; q <= L; q++) { a |= G[k - q]; b |= G[k + q]; c |= G[k - q * W]; d |= G[k + q * W]; } if ((a && b) || (c && d)) { cells++; at ||= [+(x0 + x * RES).toFixed(2), +(side * (z0 + h * RES)).toFixed(2)]; } }
    if (cells > LIM) spots.push({ cells, el, az, at }); }
  spots.sort((a, b) => b.cells - a.cells); check(type, 'no sun through the slots of flaps, ailerons and tabs: at most 30 cells of 3 mm lit between shade in the shadow of the wing outboard of BL 0.9 (el 50 / 63 / 76, 8 azimuths, each side)', !spots.length, { directions_over: spots.length, largest: spots.slice(0, 5) }); }
// (c) the shadow lookup's quick exit: where its first lookups all agree, the full filter would have said nearly the same (a numerical model of the 2 x 2 comparison taps, with the numbers of the shader)
{ const src = fs.readFileSync(path.join(HWD, 'js/shaders/common.js'), 'utf8'), [, lowR, highR] = src.match(/const vec2 SH_R = vec2\(([\d.]+), ([\d.]+)\);/).map(Number), step = +src.match(/\(vec2\(i, j\) - h\) \* ([\d.]+) \/ uShadowRes/)[1], split = +src.match(/int n = k < ([\d.]+) \? 3 : 4;/)[1];
  const out = {}; let worst = 0; for (const [name, r] of [['high_sun', highR], ['low_sun', lowR]]) { const n = r < split ? 3 : 4, Q = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!(n === 4 && (i === 0 || i === 3) && (j === 0 || j === 3))) Q.push([(i - (n - 1) / 2) * step, (j - (n - 1) / 2) * step]);
    const F = Array.from({ length: 16 }, (_, j) => { const q = (j + 0.5) / 16, a = j * 2.39996; return [Math.cos(a) * Math.sqrt(q) * r, Math.sin(a) * Math.sqrt(q) * r, (1 - 0.75 * q) / 10]; });
    for (const [shape, lit] of [['one texel', (x, y) => x === 16 && y === 16], ['a line one texel wide', (x) => x === 16], ['a slanting line two texels wide', (x, y) => Math.abs((x - 16) * 0.94 + (y - 16) * 0.34) < 1], ['an edge', (x, y) => (x - 16) * 0.94 + (y - 16) * 0.34 > 0]]) {
      const tap = (x, y) => { x -= 0.5; y -= 0.5; const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, t = (a, b) => (lit(a, b) ? 1 : 0); return (t(i, j) * (1 - u) + t(i + 1, j) * u) * (1 - v) + (t(i, j + 1) * (1 - u) + t(i + 1, j + 1) * u) * v; };
      let w = 0; for (let y = 10; y < 23; y += 0.0625) for (let x = 10; x < 23; x += 0.0625) { let m = 0; for (const q of Q) m += tap(x + q[0], y + q[1]); if (m >= 0.001 && m <= Q.length - 0.001) continue; let f = 0; for (const q of F) f += tap(x + q[0], y + q[1]) * q[2]; w = Math.max(w, m < 0.001 ? f : 1 - f); } out[name + ': ' + shape] = +w.toFixed(3); worst = Math.max(worst, w); } }
  check('runtime', 'shadow lookup: the quick exit reads every texel of the disc that counts (what it passes over changes the full result by 4 % at most)', worst <= 0.04, out); }
// (d) the shadow begins at the foot of what casts it, and nothing shades itself. A lookup may start this far from the ground along the light (lift / sin(sun's height) + bias): until 2026-12-23 the bias was a share of the
// map's depth of 7,500 m, 0.6 to 1.35 m, and aircraft seemed to float. The other side of it, stripes on what casts: the cross section of closed hulls of n flat pieces with smooth normals, lit from every side, with the
// shader's numbers and the slope offset of js/renderer.js (light = -z; the share of the direct light a point loses to false shade)
{ const src = fs.readFileSync(path.join(HWD, 'js/shaders/common.js'), 'utf8'), det = fs.readFileSync(path.join(HWD, 'js/aircraft/detailed.js'), 'utf8'), ren = fs.readFileSync(path.join(HWD, 'js/renderer.js'), 'utf8'), num = (re, t) => { const m = t.match(re); return m ? m.slice(1).map(Number) : [NaN, NaN, NaN]; };
  const G = num(/float getShadowGround\([^)]*\)\{ return shadowAt\(wp, N, viewDist, ([\d.]+), vec2\(([\d.]+), ([\d.]+)\)\); \}/, src), O = num(/float getShadow\([^)]*\)\{ return shadowAt\(wp, N, viewDist, ([\d.]+), vec2\(([\d.]+), ([\d.]+)\)\); \}/, src), [slope] = num(/gl\.polygonOffset\(([\d.]+), 2\.0\)/, ren), t0 = 2 * 66 / 4096;   // t0: a texel of the first map of the app's rig (60 m, 45 deg, 16:9)
  const gap = Object.fromEntries([34, 15, 6].map(el => { const s = Math.sin(el * Math.PI / 180); return [`sun ${el} deg`, r3(G[0] * t0 + G[1] * s)]; }));   // height above the ground from which on a thing has its shadow (m)
  const lost = (n, R, t, [lift, bm, bt], disc) => { const V = []; for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI + 0.13; V.push([R * Math.cos(a), R * Math.sin(a), Math.cos(a), Math.sin(a)]); } let worst = 0;
    for (const ph of [0, 0.25, 0.5, 0.75]) { const D = new Map(), depth = (ix) => { if (D.has(ix)) return D.get(ix); const x = (ix + ph) * t; let best = 1e9; for (let i = 0; i < n; i++) { const a = V[i], b = V[i + 1]; if (x < Math.min(a[0], b[0]) || x > Math.max(a[0], b[0]) || Math.abs(b[0] - a[0]) < 1e-9) continue; const k = (b[1] - a[1]) / (b[0] - a[0]); best = Math.min(best, -(a[1] + k * (x - a[0])) + slope * Math.abs(k) * t); } D.set(ix, best); return best; };
      for (let i = 0; i < n; i++) { const a = V[i], b = V[i + 1], gx = b[1] - a[1], gy = a[0] - b[0]; if (gy / Math.hypot(gx, gy) <= 0.02) continue; for (let u = 0.02; u < 1; u += 0.05) { let nx = a[2] + u * (b[2] - a[2]), nz = a[3] + u * (b[3] - a[3]); const l = Math.hypot(nx, nz); nx /= l; nz /= l; if (nz <= 0.02) continue;
        const px = a[0] + u * (b[0] - a[0]) + nx * lift * t, pz = a[1] + u * (b[1] - a[1]) + nz * lift * t, g = Math.max(-20, Math.min(20, nx / nz)); let s = 0, w = 0; for (let j = -8; j <= 8; j++) { const o = j / 8 * disc * t, ref = -pz - bm - bt * t + g * o, X = (px + o) / t - ph, i0 = Math.floor(X), f = X - i0, k = 1 - 0.5 * (j / 8) ** 2; s += k * ((ref <= depth(i0) ? 1 - f : 0) + (ref <= depth(i0 + 1) ? f : 0)); w += k; } worst = Math.max(worst, (1 - s / w) * nz); } } } return worst; };
  let self = 0; for (const n of [10, 16, 24, 48]) for (const R of [0.05, 0.2, 0.6]) for (const t of [0.013, t0, 0.2, 1]) for (const disc of [2.4, 3.6]) self = Math.max(self, lost(n, R, t, O, disc)); const none = lost(16, 0.6, t0, [0, 0, 0], 2.4);
  const bare = [...(src + det).matchAll(/c\.z -= ([^;]+);/g)].map(m => m[1]).filter(x => !/shMetre|acMetre/.test(x));   // every bias is a length
  check('runtime', 'shadow lookup: every bias is a length; on the ground a shadow begins at most 2 cm above the foot of what casts it (first map of the app); no surface of a rounded hull shades itself', G.every(isFinite) && O.every(isFinite) && slope > 0 && !bare.length && Math.max(...Object.values(gap)) <= 0.02 && self < 0.005 && none > 0.05, { shade_begins_m_above_the_ground: gap, light_lost_to_itself: r3(self), without_any_bias: r3(none), not_a_length: bare }); }

// ---- 13. a synthetic glb exercising the generic paths the pc12 file does not use (FLOAT positions in an interleaved
// buffer with byteStride, a node rotation quaternion, a node matrix, UNSIGNED_INT indices, no normals, a light anchor in
// node extras, an unknown light kind)
{
  const box = (cx, cy, cz, h) => { const P = []; for (let k = 0; k < 8; k++) P.push([cx + (k & 1 ? h : -h), cy + (k & 2 ? 2 * h : 0), cz + (k & 4 ? h : -h)]); return P; };
  const BI = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  const meshes = [[[-1, 1, 0], [1, 1, 0], [0, 2, -3]], box(0, 0, 0, 0.15), box(0, 0, 0, 0.15), box(0, 0, 0, 0.1)];
  const bin = []; const views = [], accs = [], gm = [];
  meshes.forEach((V, i) => {
    const I = V.length === 3 ? [0, 1, 2] : BI; const off = bin.length * 4;
    for (const v of V) bin.push(v[0], v[1], v[2], 0, 0, 0);
    views.push({ buffer: 0, byteOffset: off, byteLength: V.length * 24, byteStride: 24 });
    accs.push({ bufferView: views.length - 1, componentType: 5126, count: V.length, type: 'VEC3' });
    const ioff = bin.length * 4; for (const k of I) bin.push(k);
    views.push({ buffer: 0, byteOffset: ioff, byteLength: I.length * 4 }); accs.push({ bufferView: views.length - 1, componentType: 5125, count: I.length, type: 'SCALAR' });
    gm.push({ primitives: [{ attributes: { POSITION: accs.length - 2 }, indices: accs.length - 1, material: i === 0 ? 0 : 1 }] });
  });
  const f32 = new Float32Array(bin), u32 = new Uint32Array(f32.buffer);
  let o = 0; meshes.forEach((V) => { o += V.length * 6; const n = V.length === 3 ? 3 : BI.length; const I = V.length === 3 ? [0, 1, 2] : BI; for (let k = 0; k < n; k++) u32[o + k] = I[k]; o += n; });
  const q90 = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], buffers: [{ byteLength: f32.byteLength }], bufferViews: views, accessors: accs, meshes: gm,
    materials: [{ name: 'paint_white', pbrMetallicRoughness: { baseColorFactor: [0.9, 0.9, 0.9, 1], metallicFactor: 0, roughnessFactor: 0.3 } }, { name: 'tire', pbrMetallicRoughness: { baseColorFactor: [0.05, 0.05, 0.05, 1], metallicFactor: 0, roughnessFactor: 0.9 } }],
    nodes: [{ name: 'AC', children: [1, 2, 3, 4, 5, 6] },
      { name: 'body', mesh: 0, extras: { part: 'body' } },
      { name: 'gear_main_L', mesh: 1, translation: [-1.5, 0, 1], extras: { part: 'gear_main_L', pivot: { origin: [-1.5, 0, 1], axis: [0, 0, 1], kind: 'gear', retract: 90 } } },
      { name: 'gear_main_R', mesh: 2, translation: [1.5, 0, 1], rotation: q90, extras: { part: 'gear_main_R', pivot: { origin: [1.5, 0, 1], axis: [0, 0, 1], kind: 'gear', retract: -90 } } },
      { name: 'gear_nose', mesh: 3, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -2.5, 1], extras: { part: 'gear_nose', pivot: { origin: [0, 0, -2.5], axis: [1, 0, 0], kind: 'gear', retract: -95 } } },
      { name: 'nav_left', translation: [-5, 1, 0.5], extras: { light: 'navL' } },
      { name: 'ice', translation: [-1, 1.2, -1], extras: { light: 'iceLight' } }] };
  let js = new TextEncoder().encode(JSON.stringify(json)); const pad = (4 - js.length % 4) % 4; js = Uint8Array.from([...js, ...Array(pad).fill(32)]);
  const total = 12 + 8 + js.length + 8 + f32.byteLength, G = new Uint8Array(total), dv = new DataView(G.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true); dv.setUint32(12, js.length, true); dv.setUint32(16, 0x4e4f534a, true); G.set(js, 20);
  dv.setUint32(20 + js.length, f32.byteLength, true); dv.setUint32(24 + js.length, 0x004e4942, true); G.set(new Uint8Array(f32.buffer), 28 + js.length);
  try {
    const S = convertGLB(G, { name: 'synthetic' }); const body = S.groups.find(g => g.key === 'static').opaque; const p2 = [body.pos[6], body.pos[7], body.pos[8]];
    const ok = Math.hypot(S.originGl[0], S.originGl[1], S.originGl[2] - 1) < 1e-6 && Math.hypot(p2[0] - 4, p2[1] - 2, p2[2]) < 1e-5 && S.lights.navL && Math.hypot(S.lights.navL.p[0] - 0.5, S.lights.navL.p[1] - 1, S.lights.navL.p[2] + 5) < 1e-6 && Math.abs(S.wheelbase - 3.5) < 1e-6 && Math.abs(S.track - 3) < 1e-6 && S.lights.iceLight;
    check('synthetic', 'generic glTF paths (FLOAT stride 24, quaternion, matrix, UINT indices, no normals, light extras incl. an unknown kind)', ok,
      { origin_gl: S.originGl, nose_vertex_local: p2, navL: S.lights.navL && S.lights.navL.p, iceLight: S.lights.iceLight && S.lights.iceLight.p, wheelbase: S.wheelbase, track: S.track, expected: 'origin (0,0,1); vertex (4,2,0); navL (0.5,1,-5); iceLight kept; wheelbase 3.5; track 3' });
  } catch (err) { check('synthetic', 'generic glTF paths', false, String(err && err.stack || err)); }
}

// ---------------------------------------------------------------- 13. fleet models in the renderer
{
  const T = 'fleet', L = await import('../../js/aircraft/liveries.js'), { FLEET } = await import('../../js/aircraft/fleet_index.js'), { PALETTES, LAYOUT_NAMES, EXCLUDE } = await import('../../js/aircraft/livery_tables.js'), F = await import('../../js/aircraft/fleet.js'), MD = await import('../../js/aircraft/models.js');
  // ---- the paint of an aircraft
  { const N = 100000, salt = '00112233445566778899aabbccddeeff', bad = {}; for (const cls of ['single', 'jet', 'heli']) { const n = {}, e = { file: 'none.glb', exclude: [] }; for (let i = 0; i < N; i++) { const r = L.pickLivery(e, cls, 'k' + i, salt); n[r.palette] = (n[r.palette] || 0) + 1; n[r.layout] = (n[r.layout] || 0) + 1; }
      const W = Object.entries(PALETTES).map(([p, v]) => [p, v.weight[cls]]), sum = W.reduce((s, [, w]) => s + w, 0); bad[cls] = r3(Math.max(...W.map(([p, w]) => Math.abs((n[p] || 0) / N - w / sum)), ...LAYOUT_NAMES[cls].map(l => Math.abs((n[l] || 0) / N - 1 / 3)))); }
    check(T, 'paint: layouts in equal shares, palettes by their weights (within 1 % over 100,000 keys)', Object.values(bad).every(v => v < 0.01), bad); }
  { const seen = []; for (const [icao, list] of Object.entries(EXCLUDE)) { const cls = icao === 'E55P' ? 'jet' : ['EC45', 'R44', 'B06'].includes(icao) ? 'heli' : 'single'; for (let i = 0; i < 20000; i++) { const r = L.pickLivery({ exclude: list }, cls, 'x' + i, 'a salt'); if (list.includes('*:' + r.palette) || list.includes(r.layout + ':' + r.palette)) seen.push([icao, r]); } } check(T, 'paint: an excluded pair never appears', !seen.length, { types: Object.keys(EXCLUDE).length, seen: seen.length }); }
  { const store = {}, was = { l: globalThis.localStorage, s: globalThis.HWD_PAINT_SALT }; Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } } }); delete globalThis.HWD_PAINT_SALT;
    const again = async (q) => import('../../js/aircraft/liveries.js?' + q), A = await again('visit1'), B = await again('visit2'), e = { exclude: [], livery: 'single' }, keys = Array.from({ length: 400 }, (_, i) => 'key' + i), S = (M, masked) => keys.map(k => JSON.stringify(M.liveryFor(e, k, { masked }))).join(), eq = (a, b) => { const x = JSON.parse('[' + a + ']'), y = JSON.parse('[' + b + ']'); return x.filter((v, i) => JSON.stringify(v) === JSON.stringify(y[i])).length / x.length; };
    const a = S(A, false), b = S(B, false), ma = S(A, true), mb = S(B, true), held = Object.values(store); check(T, 'paint, D1: an unflagged aircraft keeps its paint over a reload; a flagged one is painted anew every time the page opens, with a salt that is never stored', a === b && eq(ma, mb) < 0.15 && eq(ma, a) < 0.15 && held.length === 1 && /^[0-9a-f]{32}$/.test(held[0]) && held[0] === A.paintSalt() && !held.includes(A.pageSalt()) && A.pageSalt() !== B.pageSalt(),
      { reload_same: a === b, flagged_equal_by_chance: r3(eq(ma, mb)), stored_values: held.length, stored_is_the_paint_salt: held[0] === A.paintSalt() });
    const late = keys.filter(k => JSON.stringify(A.liveryFor(e, k)) === JSON.stringify(A.liveryFor(e, 'x' + k, { masked: true }))).length / keys.length; check(T, 'paint, D1: a flag that arrives late gives a new key and with it a paint drawn afresh', late < 0.15, { equal_by_chance: r3(late) });
    globalThis.HWD_PAINT_SALT = 'one render'; const C = await again('session1'), D = await again('session2'); check(T, 'paint: every session of one video render paints alike, flagged aircraft too', S(C, false) === S(D, false) && S(C, true) === S(D, true) && S(C, false) !== a && Object.keys(store).length === 1, { salt: 'HWD_PAINT_SALT' });
    delete globalThis.HWD_PAINT_SALT; if (was.s) globalThis.HWD_PAINT_SALT = was.s; Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: was.l }); }
  { const src = fs.readFileSync(path.join(HWD, 'js/live/aircraft.js'), 'utf8'), m = /createAircraft\(T, \{[^}]*\}\)/.exec(src); check(T, 'paint, D1: the app hands over the key and whether it is masked, nothing else of the identity', !!m && /key: tr\.key, masked: !!\(tr\.ident && tr\.ident\.masked\)/.test(m[0]) && !/reg|flight|ownOp|squawk|icao|serial/i.test(m[0]), m && m[0]); }
  // ---- pivots: rotor, blade_flap, spoiler, wheel, a flap with a path, a fairing that turns less (docs/phase3_fleet_design.md 2.3)
  { const P = [], add = (id, pivot, parent = -1) => { P.push({ id, parent, pivot }); return P.length - 1; }, D = Math.PI / 180, up = [0, 1, 0], port = [0, 0, -1];
    const main = add('rotor_main', { kind: 'rotor', role: 'main', origin: [0, 3, 0], axis: up, ratio: 1 }), bl = add('rblade_1', { kind: 'blade_flap', origin: [0, 3, 0], axis: [0, 0, -1], droop: 3, cone: 2 }, main), tail = add('rotor_tail', { kind: 'rotor', role: 'tail', origin: [-6, 2, -0.3], axis: [0, 0, 1], ratio: 5.95 });
    const sp = add('spoiler_R', { kind: 'spoiler', origin: [-1, 1, 2], axis: port, open: 50 }), wh = add('wheel_main_R', { kind: 'wheel', origin: [0, 0.2, 1], axis: port, r: 0.2 }), fl = add('flap_R', { kind: 'flap', origin: [-1, 1, 1], axis: [0, 0, 1], max: 40, path: [[0, 0, 0, 0], [10, -0.2, 0, 0], [40, -0.3, -0.1, 0]] }), fa = add('fairing_R_1', { kind: 'flap', origin: [-1, 1, 1], axis: [0, 0, 1], max: 26, lever: 40 }), st = add('nose_steer', { kind: 'steer', origin: [2, 0.5, 0], axis: [0, -1, 0], pedal_deg: 20 });
    const K = new Kinematics({ parts: P, partIndex: new Map(P.map((p, i) => [p.id, i])) }), at = (s, i, p) => xform(K.pose(s)[i], p), tip = (s) => at(s, bl, [5, 2.738, 0]), near = (a, b, t = 2e-3) => a.every((v, i) => Math.abs(v - b[i]) < t), R5 = Math.hypot(5, 0.262);
    const r = { 'none unsupported': !K.unsupported.length, 'main rotor counter-clockwise from above (the nose blade goes to port)': at({ rotorAng: 0.1 }, main, [5, 3, 0])[2] < -0.4, 'tail rotor on its own angle': near(at({ rotorAng: 1 }, tail, [-5, 2, -0.3]), [-5, 2, -0.3]) && at({ tailAng: 0.1 }, tail, [-5, 2, -0.3])[1] > 2.09,
      'blade hangs as built at rest, cones at speed': near(tip({}), [5, 2.738, 0], 1e-6) && Math.abs(tip({ rotorK: 1 })[1] - (3 + R5 * Math.sin((-3 + 5) * D))) < 5e-3, 'spoiler up': at({ spoiler: 1 }, sp, [-1.5, 1, 2])[1] > 1.3, 'wheel rolls forward by its own radius': near(at({ rolled: 0.02 * Math.PI }, wh, [0, 0.4, 1]), [0.2 * Math.sin(0.1 * Math.PI), 0.2 + 0.2 * Math.cos(0.1 * Math.PI), 1]),
      'flap goes aft first': near(at({ flaps: 10 }, fl, [-1, 1, 1]), [-1.2, 1, 1]) && near(at({ flaps: 40 }, fl, [-1, 1, 1]), [-1.3, 0.9, 1]) && at({ flaps: 40 }, fl, [-2, 1, 1])[1] < 0.4, 'fairing reaches its own angle with the flap': Math.abs(K.pose({ flaps: 40 }) && K.defl.fairing_R_1 - 26) < 1e-6, 'nose wheel left standing off': Math.abs(K.pose({ noseRest: 6 }) && K.defl.nose_steer - 6) < 1e-6 };
    check(T, 'pivot kinds of the fleet models move the way lib/assemble.py defines them', Object.values(r).every(Boolean), Object.fromEntries(Object.entries(r).filter(([, v]) => !v).map(([k]) => [k, 'WRONG']))); void st; void fa; }
  { const P = await import('../../js/aircraft/parts_kin.js'), run = (step) => { const w = { }; for (let t = 0; t < 4 - 1e-9; t += step) P.wheelStep(w, { ds: 3 * step, ground: true, gear: 1 }, step); return w.s; }, s = [1 / 60, 0.1, 0.5].map(run); check(T, 'wheels: the way rolled does not depend on the time step', Math.max(...s) - Math.min(...s) < 0.02, s.map(r3)); }
  { const quad = (y0, y1, z) => [0, 2 + y0, 1 - z, 0, 2 + y0, 1 + z, 0, 2 + y1, 1 + z, 0, 2 + y1, 1 - z], pos = Float32Array.from([...quad(0.12, 0.4, 0.05), ...quad(-0.1, 0.1, 0.1)]), opaque = { pos, nrm: new Float32Array(24), ao: new Uint8Array(16).fill(255), mat: Uint16Array.from([0, 0, 0, 0, 1, 1, 1, 1]), idx: Uint32Array.from([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]) };
    const parts = [{ id: 'fan_R', parent: -1, pivot: { kind: 'spin', origin: [0, 2, 1], axis: [1, 0, 0], blades: 20 } }], one = { parts, partIndex: new Map([['fan_R', 0]]), materials: [{ name: 'titanium', base: [0.2, 0.2, 0.2] }, { name: 'titanium', base: [0.5, 0.5, 0.5] }], groups: [{ mover: 0, opaque }] }, r = F.rotorsOf(one, new Kinematics(one)), D = r[0] && r[0].disc, hub = D && D.rings.slice(0, 8).every(q => q.cover === 0);
    check(T, 'a fan whose blades are one part with the spinner: the blades alone give way to a disc without sectors', r.length === 1 && r[0].role === 'fan' && !!r[0].own && r[0].side === 1 && D.fan && Math.abs(D.R - Math.hypot(0.4, 0.05)) < 1e-3 && hub, { R: D && r3(D.R), hub_open: hub }); }
  // ---- the blur of a helicopter's rotors (js/aircraft/fleet.js rotorGeo, speedOf): two blades of elliptical section, chord 0.30, thickness 0.04, leading edge up by 5 degrees, black above and white below
  { const c = 0.3, t = 0.04, th = 5 * Math.PI / 180, r0 = 0.5, R = 5, K = 48, pos = [], idx = [], mat = [], o = [0, 3, 0]; for (const side of [1, -1]) { const v0 = pos.length / 3; for (let i = 0; i < K; i++) for (const m of [0, 1]) for (const f of [i, i + 1]) for (const r of [r0, R]) { void m; const a = 2 * Math.PI * f / K, x = c / 2 * Math.cos(a), y = t / 2 * Math.sin(a), lead = x * Math.cos(th) - y * Math.sin(th), h = x * Math.sin(th) + y * Math.cos(th);
        pos.push(o[0] + side * r, o[1] + h, o[2] - side * lead); mat.push(i < K / 2 ? 0 : 1); }   // (it turns from +x toward -z, counter-clockwise from above)
      for (let i = 0; i < K; i++) { const p = v0 + 8 * i; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); } }
    const G = F.rotorGeo({ materials: [{ base: [0, 0, 0], rough: 0.5, spec: 0.5 }, { base: [1, 1, 1], rough: 0.5, spec: 0.5 }] }, { axis: [0, 1, 0], R, centre: o }, [{ pos: Float32Array.from(pos), idx: Uint32Array.from(idx), mat }], o), NR = 64, NV = G.table.length / 4 / 3 / NR, at = (layer, q, v) => G.table.subarray(((layer * NR + q) * NV + v) * 4, ((layer * NR + q) * NV + v) * 4 + 4), off = [];
    for (const q of [14, 32, 54]) for (let v = 0; v < NV; v++) { const f = (v + 0.5) / NV * 2 * Math.PI, n = Math.cos(f), u = Math.sin(f), share = 2 / (2 * Math.PI * (q + 0.5) / NR * R); off.push((at(0, q, v)[3] + at(1, q, v)[3]) / (share * Math.hypot(c * (n * Math.cos(th) - u * Math.sin(th)), t * (n * Math.sin(th) + u * Math.cos(th)))) - 1); }
    const A = at(0, 32, 0), B = at(1, 32, 0), D = at(1, 32, NV / 2), nrm = at(2, 32, 0), worst = Math.max(...off.map(Math.abs)), pitch = Math.atan2(nrm[1], nrm[0]) * 180 / Math.PI;
    check(T, 'the disc of a rotor takes from the light what its blades do, seen from any side (1 %), and shows their upper side from above and the lower one from below', worst < 0.01 && Math.abs(pitch + 5) < 1.5 && A[0] === 0 && A[3] > 20 * B[3] && D[0] / D[3] > 0.98 && at(0, 3, 0)[3] === 0, { worst: r3(worst), pitch_deg: r3(pitch), upper_from_above: r3(A[3]), lower_from_above: r3(B[3]) }); }
  // ---- propellers (2026-12-24): a two-blade spinner, a cone 0.4 m long of radius 0.2 with an opening of 40 degrees on either side between 0.10 and 0.20 m from its back plate, black behind it
  { const pos = [], nrm = [], idx = [], mat = [], NX = 40, NF = 72, put = (r0, m, open) => { const v0 = pos.length / 3; for (let i = 0; i <= NX; i++) for (let j = 0; j <= NF; j++) { const x = 0.4 * i / NX, r = r0 * (1 - i / NX), f = j / NF * 2 * Math.PI; pos.push(1 + x, 2 + r * Math.cos(f), 3 + r * Math.sin(f)); nrm.push(0, Math.cos(f), Math.sin(f)); mat.push(m); }
      for (let i = 0; i < NX; i++) for (let j = 0; j < NF; j++) { if (open && i >= 10 && i < 20 && j % 36 < 8) continue; const p = v0 + i * (NF + 1) + j, q = p + NF + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); } }; put(0.2, 0, true); put(0.15, 1, false);
    const d = { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), ao: new Uint8Array(pos.length / 3 * 2).fill(255), mat: Uint16Array.from(mat), idx: Uint32Array.from(idx) }, S = F.closedSpinner({ materials: [{ name: 'slot_accent' }, { name: 'black' }] }, d, { origin: [1, 2, 3], axis: [1, 0, 0] }, [d, null], [[26, 56], [9, 20]]), off = [], dark = [], edge = new Map(); let rim = 0;
    const s = S[0], key = (v) => [0, 1, 2].map(k => Math.round(s.pos[v * 3 + k] * 1e5)).join(); for (let v = 0; v < s.pos.length / 3; v++) { const x = s.pos[v * 3] - 1, r = Math.hypot(s.pos[v * 3 + 1] - 2, s.pos[v * 3 + 2] - 3); off.push(Math.abs(r - 0.2 * (1 - x / 0.4))); if (x > 0.105 && x < 0.195) dark.push(s.ao[v * 2] / 255); }
    for (let i = 0; i < s.idx.length; i += 3) for (let k = 0; k < 3; k++) { const e = [key(s.idx[i + k]), key(s.idx[i + (k + 1) % 3])]; if (e[0] === e[1]) continue; const n = e.sort().join('|'); edge.set(n, (edge.get(n) || 0) + 1); } for (const [e, n] of edge) if (n === 1 && !e.split('|').every(q => Math.abs(+q.split(',')[0] / 1e5 - 1) < 1e-3)) rim++;
    check(T, 'the spinner of a running propeller is closed: a body of revolution with the outline of the skin (1 mm), open at the back plate only, dimmed by the share of the turn the blade openings take', Math.max(...off) < 1e-3 && rim === 0 && dark.length > 100 && dark.every(v => Math.abs(v - (1 - 80 / 360)) < 0.02) && Math.abs(S[0].open - 80 / 360) < 0.02 && S[1].idx.length < s.idx.length / 4, { outline_off_mm: r3(1000 * Math.max(...off)), loose_edges: rim, dimmed_to: r3(Math.min(...dark)), open: r3(S[0].open) }); }
  { const sp = (role, ratio, o) => F.FleetAircraft.prototype.speedOf.call({ _run: 0, rotor: 0, engines: null, ...o }, { role, ratio, side: 0 }); check(T, 'a tail rotor blurs by its own speed, everything else by the speed it is given', sp('tail', 6, { _run: 2 }) === 12 && sp('main', 1, { _run: 2 }) === 2 && sp('prop', 1, { rotor: 80 }) === 80 && sp('fan', 1, { engines: [5, 9] }) === 5 && sp('tail', 6, { rotor: 42 }) === 252, {}); }
  // ---- levels
  { const B = (i) => (i + 0.5) / 16, on = (s) => { const n = new Array(16).fill(0); for (const [, f] of F.FleetAircraft.levelsAt(s)) for (let i = 0; i < 16; i++) if (f < 0 ? B(i) > -f : B(i) <= f) n[i]++; return n; }; let bad = 0, back = 0, last = -1; for (let s = 0.001; s < 2; s *= 1.003) { if (on(s).some(v => v !== 1)) bad++; const L0 = F.FleetAircraft.levelsAt(s), m = L0.reduce((a, [l, f]) => a + l * Math.abs(L0.length > 1 && f < 0 ? 1 + f : f), 0); if (m < last - 1e-9) back++; last = m; }
    check(T, 'levels: in every pixel of the screen-door exactly one level is drawn, whatever the distance, and they only get coarser with it', !bad && !back && F.FleetAircraft.levelsAt(0.02)[0][0] === 0 && F.FleetAircraft.levelsAt(0.05)[0][0] === 1 && F.FleetAircraft.levelsAt(0.2)[0][0] === 2 && F.FleetAircraft.levelsAt(1)[0][0] === 3, { steps: 2300, holes_or_doubles: bad, backwards: back }); }
  // ---- a fleet file, and sixty aircraft in one frame
  const dir = process.env.HWD_FLEET_DIR || path.join(HWD, 'js/aircraft/models/fleet'), types = Object.entries(FLEET).filter(([, e]) => fs.existsSync(path.join(dir, e.file)));
  if (!types.length) skip(T, 'a fleet file and sixty aircraft in one frame', `no file of js/aircraft/fleet_index.js in ${path.relative(HWD, dir)}`);
  else {
    globalThis.HWD_FLEET_DIR = dir + '/'; const fetchFn = async (u) => { const b = fs.readFileSync(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
    for (const [type, e] of types) { const m = await MD.loadModel(type, { fetchFn, keepCpu: true }), f = e.frame, lamps = Object.entries(m.lights).filter(([k, v]) => v && KINDS.includes(k)), noTable = lamps.filter(([, v]) => !(v.occ && v.occ.visRun)).map(([k]) => k), D = withModelFrame(gaDims(type));
      // the size without what turns with a rotor; pitot tubes ahead of the nose and static wicks behind the tail count in no dimension (tools/models/fleet/README.md) but stand in the same draw here: they may stand out by up to 0.3 m. test_fleet.mjs measures without them
      const turns = (i) => { for (let q = i; q >= 0; q = m.parts[q].parent) { const v = m.parts[q].pivot; if (v && (v.was || v.kind) === 'rotor') return true; } return false; }, bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const g of m.groups) if (!turns(g.mover)) for (const d of [g.opaque, g.glass]) if (d && d.idx) for (const v of d.idx) for (let k = 0; k < 3; k++) { const x = d.pos[v * 3 + k]; bb[k] = Math.min(bb[k], x); bb[k + 3] = Math.max(bb[k + 3], x); }
      const out = (v) => v > -5e-3 && v < 0.3;
      check(type, 'fleet file: four levels and a shadow level, frame as in the index (5 mm; pitot tubes and wicks may stand out), a table for every lamp from the file, every group within the table of 255', ['near', 'far', 'l2', 'l3', 'shadow'].every(k => m.stats.lodTris[k] > 0) && out(bb[3] - f.xMain) && out(bb[3] - bb[0] - f.L) && Math.abs(bb[5] - bb[2] - f.span) < 5e-3 && !noTable.length && m.lampVis.fromFile && m.groups.length < 255 && m.materials.length < 255 && Math.abs(D.xMain - f.xMain) < 1e-9 && MD.hasModel(type),
        { triangles: m.stats.lodTris, lamps: lamps.length, without_table: noTable, nose_to_main_m: r3(bb[3]), length_m: r3(bb[3] - bb[0]), span_m: r3(bb[5] - bb[2]), groups: m.groups.length, materials: m.materials.length, unsupported: new Kinematics(m).unsupported }); }
    const { Renderer } = await import('../../js/renderer.js'), count = { draws: 0, tris: 0 }, stub = { FRAMEBUFFER_COMPLETE: 1, checkFramebufferStatus: () => 1, getShaderParameter: () => true, getProgramParameter: (p, k) => (k === 'ACTIVE_UNIFORMS' ? 0 : true), drawElements: (m, n) => { count.draws++; count.tris += n / 3; }, drawElementsInstanced: (m, n, t, o, k) => { count.draws++; count.tris += n / 3 * k; }, drawArrays: () => {}, drawArraysInstanced: () => {}, getError: () => 0 };
    initGL({ getContext: () => new Proxy({}, { get: (t, k) => (k in stub ? stub[k] : k === 'ACTIVE_UNIFORMS' ? k : typeof k === 'string' && /^[A-Z0-9_]+$/.test(k) ? 1 : () => ({})) }) });
    const R = new Renderer(1920, 1080, { shadowRes: 64 }), world = { items: [], staticSprites: () => [] }, S = new Scene(R, world); R.setupSky({ sunDir: [0.4, 0.6, 0.69], mie: 4e-6, sunI: 20, fog: [0, 1, 0, 1], cloud: [0, 1000, 1, 0], cloudWind: [0, 0] });
    const [GX, GZ] = (process.env.HWD_FLEET_GRID || '34x32').split('x').map(Number), all = []; for (let i = 0; i < 60; i++) {   // (rows of tie-downs with taxilanes between them)
      const [type] = types[i % types.length], T0 = withModelFrame(gaDims(type)), a = MD.createAircraft(T0, { R, key: 'k' + i, fetchFn }); a.pos = [GX * (i % 10) - 24, 0, -GZ * Math.floor(i / 10) - 9]; a.groundRef = 0; a.fwd = [0.6, 0, -0.8]; S.add(a); all.push(a); } await Promise.all(all.map(a => a.ready));
    const cam = { pos: [-32, 4, 6], dir: [0.75, -0.05, -0.66], fov: 50 * Math.PI / 180, near: 0.2, split: 600, far: 20000 }, frame = (t) => { count.draws = count.tris = 0; for (const a of all) a.step(1 / 60); const fr = S.frame(t, cam.pos); R.render(fr, cam, t, { shutter: 0, exposure: 1 }); S.commit(); return { draws: count.draws, triangles: Math.round(count.tris) }; }; for (let i = 0; i < 45; i++) frame(i / 60); const c = frame(1), st = types.map(([t]) => all.find(a => a.entry === FLEET[t]).batch.stats);
    check(T, 'sixty parked aircraft in one frame, camera at ramp level among them: at most 450 draw calls and 1.6 M triangles (design 5.5), no pose written for one that stands still', c.draws <= 450 && c.triangles <= 1.6e6 && st.every(s => s.uploads === 0) && st.reduce((a, s) => a + s.aircraft, 0) === 60, { types: types.length, ...c, per_type: st.map(s => ({ draws: s.draws, triangles: Math.round(s.triangles), levels: s.levels })) });
    const p0 = all[7]; p0.pos = [p0.pos[0] + 0.1, 0, p0.pos[2]]; frame(1.02); const u = st.reduce((a, s) => a, 0) + types.map(([t]) => all.find(a => a.entry === FLEET[t]).batch.stats.uploads).reduce((a, b) => a + b, 0); check(T, 'one of them moves: one pose is written', u === 1, { uploads: u });
    // the swap from the stand-in: complementary pixels
    const q = MD.createAircraft(withModelFrame(gaDims(types[0][0])), { R, key: 'late', fetchFn }), its = (q.pos = [200, 0, 0], q.groundRef = 0, q.items([190, 2, 0])); check(T, 'a type that is loaded already shows its next aircraft at once, without a stand-in', q.loaded && its.length > 0 && q.batch.list.has(q) && q._in === 1, { items: its.map(i => i.prog).join(' ').slice(0, 120) });
  }
}
const out = process.argv.find(a => a.startsWith('--json=')); if (out) fs.writeFileSync(path.resolve(HWD, out.slice(7)), JSON.stringify({ when: new Date().toISOString(), fails, known, skipped, results }, null, 1));
console.log((fails ? `${fails} check(s) FAILED` : `all checks passed${known ? ` (${known} known deviation(s), see above)` : ''}`) + (skipped ? ` (${skipped} skipped: local reference data not present)` : ''));
process.exit(fails ? 1 : 0);
