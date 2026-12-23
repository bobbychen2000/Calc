// forked from sfo3d@e3218d6 js/env/aircraft_lights.js
// Aircraft exterior lights (docs/research/environment_spec.md §6; step 2, gates A-NAV1 / A-FLASH1). Renderer-agnostic,
// no DOM: which lights are on in which flight phase, the position-light sectors and intensities, the anti-collision
// flashes, and the sprite records both renderers draw (js/aircraft/fleet.js lightSprites delegates here).
// Sources (cached, public domain, refs/cache/env/ecfr + refs/cache/env/aim, SOURCES.json):
//   14 CFR 25.1387 (dihedral angles L / R = 0–110° left / right of dead ahead, A = ±70° about dead aft),
//   25.1391 (minimum horizontal intensities: L and R (forward red and green) 40 cd 0–10°, 30 cd 10–20°, 5 cd 20–110°;
//   A (rear white) 20 cd 110–180°), 25.1393 (vertical factors 1.00 at 0°, 0.90 0–5°, 0.80 5–10°, 0.70 10–15°, 0.50
//   15–20°, 0.30 20–30°, 0.10 30–40°, 0.05 40–90°), 25.1395 (maximum intensities in overlaps: Area A 10–20° past the
//   common boundary plane 10 cd (5 cd for the aft overlaps), Area B > 20° 1 cd), 25.1397 (aviation red / green / white),
//   25.1401 (anticollision: 40–100 cycles/min; effective intensity 400 cd 0–5°, 240 5–10°, 80 10–20°, 40 20–30°,
//   20 30–75° above or below the horizontal plane; Blondel–Rey effective intensity, (e)) — eCFR point in time 2026-11-01;
//   14 CFR 91.209 (position lights sunset to sunrise when operating; parked: clearly illuminated, OR position lights, OR
//   an area marked by obstruction lights; anticollision lights whenever operating) — eCFR 2026-11-01;
//   AIM 4-3-24 "Use of Aircraft Lights" (FAA AIM HTML fetched 2026-11-05): rotating beacon "anytime their aircraft
//   engines are in operation"; "Prior to commencing taxi, it is recommended to turn on navigation, position,
//   anti-collision, and logo lights"; taxi light on "when the aircraft is moving or intending to move on the ground"
//   and off "when stopped or yielding"; "When entering the departure runway for takeoff or 'line up and wait,' all
//   lights, except for landing lights, should be illuminated"; landing lights "when takeoff clearance is received or
//   when commencing takeoff roll" and "when operating below 10,000 feet".
// Choices (I, shown in docs/research/environment_impl.md): intensities = 2 × the regulatory minima (spec §6 default);
// no spill outside a sector beyond a 2° anti-aliasing ramp (within the 25.1395 maxima: no limit is set within 10° of the
// boundary, 0 cd elsewhere); parked aircraft (display phase gate / parked, internal 'still'; not moving) have position lights OFF (owner Q11 default;
// 91.209(a)(2) "clearly illuminated" suffices at a floodlit stand); the beacon runs from pushback to parking (engines
// in operation); strobes from line-up until the runway is vacated (rollout) and in flight; landing lights on the take-off
// roll, in flight below 10,000 ft (3,048 m) and on the landing roll above 30 kt; taxi light only when moving under own
// power on the ground (≥ 1 kt, not during pushback); logo lights (sha3d, film): LOGO below;
// landing light 770,000 cd in 15° × 16° (Honeywell LED example for 737NG/757/767/777, spec §6, V for those types; NV for
// others); taxi light 50,000 cd (parameter, NV: not regulated). sha3d, film: with the landing lights the lamps on the nose leg burn too (NOSE_CD).
// sha3d, film: how a lamp LOOKS is js/env/lighting/lamp_glare.js (core and falling glare in scene light, dimmed by daylight as the
// airfield lamps are); this file still decides which lamps burn, when, where to and how many candelas they send to the camera.
import { clamp, flashGain, lampUnits, visibilityFactor } from './lighting/photometry.js';
import { LAMP_GLARE, lampLook, beamPart, eyeAt, pictureNow } from './lighting/lamp_glare.js';
import { renderSlabs, slabTau } from './atmo/sky_model.js';   // one σ field with the scene fog (review truth1-3)
export { lampUnits };

const DEG = Math.PI / 180;
export const NAV_H = [[10, 40], [20, 30], [110, 5]];                      // 25.1391 forward red / green (V)
export const NAV_REAR_CD = 20;                                            // 25.1391 rear white (V)
export const NAV_V = [[0, 1.0], [5, 0.9], [10, 0.8], [15, 0.7], [20, 0.5], [30, 0.3], [40, 0.1], [90, 0.05]];   // 25.1393 (V)
export const ACL_V = [[5, 400], [10, 240], [20, 80], [30, 40], [75, 20]];   // 25.1401(f) effective cd (V)
export const OVERLAP_MAX = { A: { fwd: 10, aft: 5 }, B: 1 };               // 25.1395 (V)
export const MINIMA_FACTOR = 2;                                           // spec §6: default = 2 × minima (I)
export const SPILL_RAMP_DEG = 2;                                          // anti-aliasing ramp past a sector boundary (I)
export const LANDING_CD = 770000, LANDING_BEAM = [15, 16];                // Honeywell LED example (spec §6; V for 737NG/757/767/777)
export const TAXI_CD = 50000;                                             // NV parameter (not regulated)
// The two large lamps on the nose leg burn with the landing lamps while the leg is down: so on a photograph of a 777 on approach (page below), and the
// model's lenses there have always been drawn lit then (js/live/aircraft.js uLights), only their light was missing. Both together, cd [inf]
export const NOSE_CD = 300000;
// How the lamps look (js/env/lighting/lamp_glare.js lampLook) [inf]: radius of the lens (m; the landing and taxi lamps are 8 in / 5 in sealed beams); the flashing
// ones get four times the glare of the least intensity the rules ask for, which real ones exceed
export const LOOK = { red: { lens: 0.027, cap: 'red' }, green: { lens: 0.027, cap: 'green' }, white: { lens: 0.027 }, beacon: { lens: 0.055, cap: 'red', glow: 4 }, strobe: { lens: 0.035, flash: true, glow: 4 }, landing: { lens: 0.095 }, taxi: { lens: 0.065 } };
// Landing and taxi lamps: halogen, about 3,100 K under a camera set to daylight, as on a photograph of a 777 with its lamps on
// (https://www.flickr.com/photos/67846102@N03/16667892116: white core, yellowish glow) [inf]
export const HALOGEN = [[1, 0.76, 0.47], [1, 0.87, 0.68]];   // [day, night]: at night the eye and a camera are set to warmer light
export const ALT_LANDING_M = 3048;                                        // 10,000 ft (AIM 4-3-24)
// Anti-collision flashing (25.1401(c): effective flash frequency 40–100 cycles/min): red beacons 60 cycles/min with a
// 0.15 s pulse (LED beacon pulse length NV, I); white wing-tip strobes: one double flash per cycle at 66 cycles/min
// (the app's existing rates, spec §6 "comply"), the two flashes 0.12 s apart (I), each a short (xenon / LED) flash.
export const BEACON = { fpm: 60, on: 0.15 }, STROBE = { fpm: 66, gap: 0.12, on: 0.002 };
// Aircraft light colours as linear sRGB, each an inferred point (I) INSIDE the 14 CFR 25.1397 box (eCFR text cached in
// refs/cache/env/ecfr/part25_1397.xml, V), gamut-clipped. They are not the airfield EB 67D boxes (review truth2-10: the
// former header said "= 25.1397 boxes", but 25.1397(a) aviation red needs z <= 0.002 while the EB 67D restricted-red
// centroid (0.685, 0.305) has z = 0.010, and 25.1397(c) white spans x 0.300-0.540 against EB 67D's 0.32-0.44):
//   red   (0.700, 0.299): y <= 0.335, z = 0.001 <= 0.002                             -> lin 1 / 0 / 0
//   green (0.180, 0.665): x <= 0.440 - 0.320 y, x <= y - 0.170, y >= 0.390 - 0.170 x -> lin 0 / 1 / 0.035
//   white (0.313, 0.329): 0.300 <= x <= 0.540, y within x - 0.040 .. x + 0.020        -> lin 1 / 0.996 / 0.996
//     (strobes and the tail light: xenon / LED sources near 6,500 K, I; the warm EB 67D airfield-white centroid
//      1 / 0.614 / 0.411 used before is a 2,800 K-like incandescent white)
export const AV_RED = [1, 0, 0], AV_GREEN = [0, 1, 0.0354], AV_WHITE = [1, 0.9959, 0.9959];

/**
 * Logo lights: two lamps on the tailplane that light the fin from both sides (on the 777 they sit in the tailplane: https://50skyshades.com/news/maintenance-trainings/smart-damage-prevention-lufthansa-technik-develops-logo-light-protector).
 * The rules say nothing about them; AIM 4-3-24 has them on before taxi. Here: with the engines on (as the position lights), from shortly before sunset till after sunrise. cd: the axis of the lamp, on: sun's elevation (deg)
 * between which they come on, 480 lx at the brightest place of a 777's fin, 200 to 400 on the airline's mark; night: part of it in the app's bright night, where an eye would have got used to it [all inf]. Which place on a fin gets how much: js/shaders/
 * aircraft_real.js logoLight; where the lamps are: js/live/models.js logoLamps. High and ultra tiers only (the shader of the others does not have it).
 */
export const LOGO = { cd: 30000, on: [3.2, 2.4], night: 0.4, src: 'inf' };
// light of the clear sky without the sun on level ground, lx, by elevation of the sun (deg) [rounded, after the table of the Explanatory Supplement to the Astronomical Almanac, 1992, for sun and sky together; the part of the sky inf]
const SKY_LX = [[-7, 1.2], [-6, 3.4], [-5, 8.5], [-4, 24], [-3, 65], [-2, 160], [-1, 330], [0, 580], [1, 830], [2, 1100], [3, 1450], [5, 2400]];
/** strength of the logo lights: colour (luminance 1), k: [what a candela at one metre adds against the light of the sky as the app draws it, the same in its own units at night]; el: sun (deg) */
export function logoLight(el) {
  const up = clamp((LOGO.on[0] - el) / (LOGO.on[0] - LOGO.on[1]), 0, 1), eye = eyeAt(el), c = HALOGEN[0].map((v, i) => v + (HALOGEN[1][i] - v) * eye), Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; let i = 0; while (i < SKY_LX.length - 2 && el > SKY_LX[i + 1][0]) i++;
  const [a, b] = [SKY_LX[i], SKY_LX[i + 1]], u = clamp((el - a[0]) / (b[0] - a[0]), 0, 1), lx = Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * u); return { c: c.map(v => v / Y), k: [up * (1 - eye) * LOGO.cd / lx, up * eye * LOGO.night * LOGO.cd / (Math.PI * LAMP_GLARE.UNIT_NIGHT)] };
}

const tbl = (T, x) => { for (const [lim, v] of T) if (x <= lim) return v; return 0; };
/** 25.1393 vertical factor at |el| deg (0° -> 1.00; (0, 5] -> 0.90; ...; > 90 -> 0). */
export const navVertical = (elDeg) => { const a = Math.abs(elDeg); return a === 0 ? 1.0 : a <= 90 ? tbl(NAV_V.slice(1), a) : 0; };
/** 25.1401(f) minimum effective anticollision intensity at |el| (0 beyond 75°). */
export const aclMinimum = (elDeg) => tbl(ACL_V, Math.abs(elDeg));
const ramp = (past) => clamp(1 - past / SPILL_RAMP_DEG, 0, 1);
/** Position-light intensity (cd) of colour 'red' | 'green' | 'white' seen at azimuth az (deg from dead ahead, positive to
 *  the RIGHT, −180..180) and elevation el (deg from the aircraft's horizontal plane), at MINIMA_FACTOR × the minima. */
export function navIntensity(colour, az, el) {
  const a = ((az % 360) + 540) % 360 - 180;            // −180..180
  let h = 0;
  if (colour === 'red' || colour === 'green') {
    const s = colour === 'red' ? -a : a;                // angle into the light's own side (L for red, R for green)
    const ab = Math.abs(a);
    if (s >= 0 && ab <= 110) h = tbl(NAV_H, ab);
    else if (s >= 0) h = NAV_H[2][1] * ramp(ab - 110);  // past the aft boundary (110°)
    else h = NAV_H[0][1] * ramp(-s);                    // past the forward boundary (dead ahead) into the other side
  } else {
    const ab = Math.abs(a);
    h = ab >= 110 ? NAV_REAR_CD : NAV_REAR_CD * ramp(110 - ab);
  }
  return MINIMA_FACTOR * h * navVertical(el);
}
/** Which dihedral angle (25.1387) a direction lies in: 'L' (left, 0–110°), 'R' (right), 'A' (aft, beyond 110°). */
export const dihedral = (az) => { const a = ((az % 360) + 540) % 360 - 180; return Math.abs(a) > 110 ? 'A' : a < 0 ? 'L' : 'R'; };

/** The traffic phase as the light logic needs it. js/live/app.js passes the DISPLAY phase (js/live/traffic.js
 *  displayPhase, the label at the display time: tr.phase), whose names differ from the classifier's internal ones
 *  (tr.m.phase): 'still' is shown as gate / parked / holding / pushed / pushback, 'rollout' as 'landing' (or 'taxi' once
 *  the body is > 40 m off the centreline), 'flare' as 'final', 'climb' as 'departure', 'new' as holding / parked /
 *  enroute (review finding truth1-1: the logic checked internal names only, so every parked aircraft at a gate counted as
 *  operating). Both vocabularies map to: 'parked' (engines off), 'stopped' (stationary with engines running: pushed,
 *  holding short, queueing), 'pushback', 'taxi', 'lineup', 'takeoff', 'air' (climb, enroute, approach, final, flare,
 *  go-around), 'rollout' (landing roll), 'vehicle'. */
export function lightPhase(phase, ground) {
  switch (phase) {
    case 'gate': case 'parked': case 'still': return 'parked';
    case 'pushed': case 'holding': return 'stopped';
    case 'new': return ground ? 'stopped' : 'air';
    case 'landing': case 'rollout': return 'rollout';
    case 'flare': case 'final': return ground ? 'rollout' : 'air';
    case 'departure': case 'climb': case 'enroute': case 'approach': case 'goaround': return ground ? 'taxi' : 'air';
    case 'pushback': case 'taxi': case 'lineup': case 'takeoff': case 'vehicle': return phase;
    default: return ground ? 'stopped' : 'air';       // ground-other ('other'), unknown labels
  }
}
/** Light states from the traffic phase (AIM 4-3-24, 91.209; choices above). in: {phase (display or internal name, see
 *  lightPhase), ground, gs (kt), altAgl (m), stale}. A parked aircraft that moves (towed, or a silent docking still
 *  driving in) counts as operating. */
export function aircraftLightStates({ phase, ground, gs = 0, altAgl = 0, stale = false }) {
  const moving = !ground || gs > 0.5;
  const ph = lightPhase(phase, ground);
  const parked = stale || ((ph === 'parked' || ph === 'vehicle') && !moving);
  const operating = !parked && ph !== 'vehicle';      // engines in operation: pushback .. parked
  const air = !ground;
  const onRunwayPhase = ph === 'lineup' || ph === 'takeoff' || ph === 'rollout';
  return {
    nav: operating,                                      // AIM: before taxi; 91.209(a)(1) at night; parked: off (Q11, I)
    beacon: operating,                                   // AIM 4-3-24 / 91.209(b)
    logo: operating && !stale,                           // (AIM: before taxi; the sun decides whether it is seen: logoLight)
    strobe: !stale && operating && (air || onRunwayPhase),   // line-up until the runway is vacated (rollout ends off the CL)
    landing: !stale && operating && ((air && altAgl < ALT_LANDING_M) || ph === 'takeoff' || (ph === 'rollout' && gs > 30)),
    taxi: !stale && operating && ground && gs >= 1 && ph !== 'pushback' && ph !== 'takeoff' && !(ph === 'rollout' && gs > 30),
  };
}

// ------------------------------------------------------------------------------------------------ sprites
// Sprite intensity units: js/env/lighting/photometry.js lampUnits (cd -> lamp units at the night calibration).
let viewer = null, pxAngle = 0, pic = null;
/** The camera position for the direction-dependent intensities (set once per frame by js/live/app.js); px = the angle
 *  of one screen pixel at distance 1 (2 tan(fov / 2) / height px; 0 = unknown: plain records, see aircraftSprites). */
export function setLightViewer(p, px = 0) {
  viewer = p; pxAngle = px > 0 ? px : 0; pic = pxAngle ? pictureNow() : null;
  const C = logoNow && globalThis.SHA && globalThis.SHA.R && globalThis.SHA.R.extraCommon; if (C && C.uLogoC !== logoNow.c) { C.uLogoC = logoNow.c; C.uLogoK = logoNow.k; }   // (every frame: the first environment is there before the page's SHA, and each new one makes the object anew)
}
let logoNow = null;
export const lightViewer = () => viewer;
let frameT = { prev: null, t: null };
// Viewing conditions (spec §4.10, as for the airfield lights): the slabs of the haze (renderSlabs + slabTau), the eye's threshold E_T, how far the
// lamps are at their night look (eyeAt). null = no attenuation (tests).
let viewEnv = null;
/** Set from the EnvState once per environment update (js/live/app.js applyEnv): {slabs, ET, eye}. */
export function setLightEnv(env) {
  logoNow = env && env.sun ? logoLight(env.sun.elTrue ?? env.sun.el) : null;
  viewEnv = env ? { slabs: env.atm ? renderSlabs(env) : null, ET: env.lightVis ? env.lightVis.ET : 6.99e-7, eye: env.sun ? eyeAt(env.sun.elTrue ?? env.sun.el) : 1 } : null;
}
/** Frame clock for the flash scheduler (seconds; set once per frame by js/live/app.js). */
export function setLightFrame(t) { if (frameT.t !== t) { frameT.prev = frameT.t; frameT.t = t; } }

function angles(p, fwd, right, up) {
  if (!viewer) return { az: 0, el: 0 };
  const v = [viewer[0] - p[0], viewer[1] - p[1], viewer[2] - p[2]]; const d = Math.hypot(v[0], v[1], v[2]) || 1;
  const f = v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2], r = v[0] * right[0] + v[1] * right[1] + v[2] * right[2], u = v[0] * up[0] + v[1] * up[1] + v[2] * up[2];
  return { az: Math.atan2(r, f) / DEG, el: Math.asin(clamp(u / d, -1, 1)) / DEG };
}
/** Sprite records (js/env/lighting/lamp_glare.js lampLook) for one aircraft. L = world light anchors {navL, navR, tail, beaconTop, beaconBot, strobeL, strobeR,
 *  landL, landR, taxi}, axes = {fwd, right, up} world unit vectors, on = light states, seed = per-aircraft phase offset (s),
 *  t = time (s). Without setLightViewer(p, px) and setLightEnv (tests, other pages): plain records {p, c, i, s}. */
export function aircraftSprites(L, axes, on, seed, t, gearDown = 1) {
  const S = []; const tPrev = frameT.t === t && frameT.prev != null ? frameT.prev : t - 1 / 60;
  const { fwd, right, up } = axes;
  const live = viewEnv && viewer && pic;
  const put = (p, c, cd, s, extra, look) => {
    if (!p || !(cd > 0)) return;
    if (!live) { S.push({ p, c, i: lampUnits(cd, s), s, phys: true, ...extra }); return; }
    const d = Math.max(0.3, Math.hypot(viewer[0] - p[0], viewer[1] - p[1], viewer[2] - p[2])), T = viewEnv.slabs ? Math.exp(-slabTau(viewEnv.slabs, viewer, p)) : Math.exp(-3.3e-5 * d);   // (Allard, through the haze of the EnvState)
    const v = viewEnv.eye > 0 ? 1 + (visibilityFactor(cd * T / (d * d), viewEnv.ET) - 1) * viewEnv.eye : 1; if (!(v > 0)) return;   // (the threshold is the eye's: by day the picture itself decides)
    for (const r of lampLook(p, c, cd * v, look, d, T, pxAngle, viewEnv.eye, pic)) S.push(Object.assign(r, extra));
  };
  if (on.nav) {
    for (const [p, c, name] of [[L.navL, AV_RED, 'red'], [L.navR, AV_GREEN, 'green'], [L.tail, AV_WHITE, 'white']]) {
      if (!p) continue; const a = angles(p, fwd, right, up); put(p, c, navIntensity(name, a.az, a.el), 0.22, { nav: name }, LOOK[name]);
    }
  }
  if (on.beacon) {
    const g = flashGain(tPrev, t, 60 / BEACON.fpm, seed % (60 / BEACON.fpm), BEACON.on);
    if (g > 0) for (const p of [L.beaconTop, L.beaconBot]) { if (!p) continue; const a = angles(p, fwd, right, up); put(p, AV_RED, MINIMA_FACTOR * aclMinimum(a.el) * g, 0.25, { flash: 'beacon' }, LOOK.beacon); }
  }
  if (on.strobe) {
    const P = 60 / STROBE.fpm, ph = (seed * 0.37) % P;
    const g = Math.max(flashGain(tPrev, t, P, ph, STROBE.on), flashGain(tPrev, t, P, ph + STROBE.gap, STROBE.on));
    if (g > 0) for (const p of [L.strobeL, L.strobeR]) { if (!p) continue; const a = angles(p, fwd, right, up); put(p, AV_WHITE, MINIMA_FACTOR * aclMinimum(a.el) * g, 0.3, { flash: 'strobe' }, LOOK.strobe); }
  }
  const lampC = HALOGEN[0].map((v, i) => v + (HALOGEN[1][i] - v) * (viewEnv ? viewEnv.eye : 1));
  const beamCd = (p, dir, cd, hw, vw) => {
    if (!viewer) return cd;
    const v = [viewer[0] - p[0], viewer[1] - p[1], viewer[2] - p[2]]; const d = Math.hypot(v[0], v[1], v[2]) || 1;
    const c = (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / d; const off = Math.acos(clamp(c, -1, 1)) / DEG;
    return cd * beamPart(off, (hw + vw) / 4);                             // mean half-angle of the beam (I: circular)
  };
  // a pair of lamps side by side, drawn as two where the picture shows two: half the distance between them (m), and how far their lenses are ahead of and above
  // the anchor (m, as the 777-300ER's detail has them: js/aircraft/detail_small.js rootLamps, detail_gear.js noseGear)
  const pair = (p, cd, half, ahead, h, s, extra, look) => {
    if (!p) return; const d = live ? Math.hypot(viewer[0] - p[0], viewer[1] - p[1], viewer[2] - p[2]) : 1e9, two = live && !pic.lite && 2 * half > 2 * d * pxAngle;
    for (const z of two ? [-half, half] : [0]) put(two ? p.map((v, i) => v + right[i] * z + fwd[i] * ahead + up[i] * h) : p, lampC, two ? cd / 2 : cd, s, extra, look);
  };
  if (on.landing && axes.landDir) for (const p of [L.landL, L.landR]) pair(p, p && beamCd(p, axes.landDir, LANDING_CD, LANDING_BEAM[0], LANDING_BEAM[1]), 0.14, 0, 0, 0.35, { beam: 'landing' }, LOOK.landing);
  if (gearDown > 0.5 && L.taxi) {                        // the lamps on the nose leg: they burn with the landing lamps once the leg is locked down, or alone while taxiing
    if (on.landing && axes.landDir && gearDown > 0.97) pair(L.taxi, beamCd(L.taxi, axes.landDir, NOSE_CD, LANDING_BEAM[0], LANDING_BEAM[1]), 0.235, -0.26, 0.07, 0.3, { beam: 'nose' }, LOOK.landing);
    else if (on.taxi && !on.landing && axes.taxiDir) pair(L.taxi, beamCd(L.taxi, axes.taxiDir, TAXI_CD, 20, 20), 0.20, -0.46, -0.17, 0.3, { beam: 'taxi' }, LOOK.taxi);
  }
  return S;
}
