// Detailed aircraft drawable (hwd3d Phase 3, M2; new file): a glTF model (js/aircraft/glb.js) posed by its pivots
// (js/aircraft/kinematics.js), with the SAME public interface as GaAircraft (js/aircraft/placeholder.js) so that
// js/live/aircraft.js can swap it in (Phase 3b wires it; this file does not touch js/live/**).
//
//   new DetailedAircraft(T, { model (AircraftModel | Promise<AircraftModel>), R (Renderer: installs the glass program),
//                             id, colour, lodDist, shadowDist, propBlur })
//     fields as GaAircraft: pos [x, y, z] (main-gear contact, world), fwd [x, 0, z] unit, pitch, roll (rad: nose up / right
//     wing down positive), gear 0..1 (1 = down), rotor (rad/s: propeller / fan), rotorAng, visible, selected, alpha
//     (0..1 screen-door fade set by js/live/aircraft.js on a re-placement; every item carries it, fix round 1 of Phase 3a),
//     lightsOn {nav, beacon, strobe, landing, taxi}, T (dims record), ready (Promise -> this), lodDist, shadowDist
//     methods as GaAircraft: items(camPos), lightSprites(t), step(dt), commit(), worldPt(p), dispose()
//     plus: setFlaps(deg, instant), setControls({ roll, pitch, yaw (-1..1), stabTrim, ailTrim, rudTrim, bladePitch (deg),
//           doors: { part id: 0..1 } }, instant), state() (the kinematics state), loaded, info (model summary),
//           groundRef (ground y under the aircraft for the contact occlusion of the acobj shader; null = off)
//   Until the model is ready (or if it fails to load) the drawable delegates to a GaAircraft placeholder of the same
//   dims record, so an aircraft is never invisible.
//   installAircraftPrograms(R)   registers 'acglass' (alpha-blended glass / clear lenses / propeller disc) and 'acobj'
//     (opaque aircraft surfaces: the glTF metallic-roughness BRDF, cabin lit through its openings, self-lit displays; OD4). Without them everything is drawn
//     with the obj program and the glass is opaque (dark, glossy: still reflective, no interior).
//
// Rendering: per mover group one 'acobj' item (opaque, all materials of glTF doubleSided -> noCull) and, when the group
// has alpha-blended materials, two 'acglass' items (blend 'alpha', both passes with the cloud shader's view-depth range
// rule of js/env/render_env.js, sorted back to front by distance; OD4 iteration 4: back faces first, then front faces, as
// three.js draws a transparent double-sided material). Propeller: when it turns faster than PROP_BLUR
// rad/s, the blade groups fade out and a blurred disc (radial profile + five soft blade sectors that drift at a slow
// apparent rate) fades in - a picture of a 30-fps camera, not physics [inf]; the hub / spinner keeps its true angle.
import { Mesh, Program, defineChunk } from '../gl.js';
import { m4 } from '../math.js';
import { GaAircraft } from './placeholder.js';
import { Kinematics, DEFAULT_STATE, xform, xdir, gearSequence } from './kinematics.js';
import { aircraftSprites } from '../env/aircraft_lights.js';
import { lampFlapX } from './glb.js';
import '../shaders/common.js';   // shader chunks 'common', 'shadow' (side effect: defineChunk)
import '../shaders/ground.js';   // shader chunks 'vout', 'fout' (camera-relative clip + the colour / aux outputs)

// ---------------------------------------------------------------- shared BRDF pieces of 'acobj' and 'acglass' (OD4)
// The glTF 2.0 metallic-roughness BRDF as three.js r160 evaluates it (the pc12 reference viewer), on hwd3d's sun / sky /
// env-map lighting ('common' chunk uniforms). acDFG: three's DFGApprox (Karis, "Physically Based Shading on Mobile"), the
// scale / bias of F0 for the pre-integrated GGX lobe; acVis: three's V_GGX_SmithCorrelated; acEnv: the sky radiance along R
// (the env map, the ground below the horizon; uEnvSphere 1 = a full-sphere studio map, dev/studio.js) at the blur of
// roughness r (as js/shaders/common.js shadePBR); acSky: the
// cosine-weighted sky + ground radiance on a plane of normal N - view factors (1 + N.y) / 2 and (1 - N.y) / 2.
defineChunk('acbrdf', `
vec2 acDFG(float NoV, float r){ const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022); const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 q = r * c0 + c1; float a004 = min(q.x * q.x, exp2(-9.28 * NoV)) * q.x + q.y; return vec2(-1.04, 1.04) * a004 + q.zw; }
float acVis(float NoL, float NoV, float a){ float a2 = a * a; float gv = NoL * sqrt(a2 + (1.0 - a2) * NoV * NoV); float gl = NoV * sqrt(a2 + (1.0 - a2) * NoL * NoL); return 0.5 / max(gv + gl, 1e-6); }
float acD(float NoH, float a){ float a2 = a * a, d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
// three.js r160 geometryRoughness (OD4 iteration 4, review G4): the largest screen-space change of the unperturbed normal
float acGeomRough(vec3 n){ vec3 dxy = max(abs(dFdx(n)), abs(dFdy(n))); return max(max(dxy.x, dxy.y), dxy.z); }
uniform float uEnvSphere;   // 1: the env map holds the whole sphere (dev/studio.js); 0 (default): the sky, ground below the horizon
uniform float uEnvLod0;     // minimum env-map blur (dev/studio.js: three's PMREM base blur); 0 in the app
// the ground an aircraft sees: the HWD pavement (js/shaders/ground.js 'asph', albedo 0.295 / 0.285 / 0.258 - the world's
// own pavement, NAIP-calibrated) lit by the sun (x 0.8: the aircraft's own shadow on it [inf]) and the sky; the renderer's
// uGroundBounce assumes albedo 0.16 (generic terrain) and is kept for the world
vec3 acGround(){ return vec3(0.295, 0.285, 0.258) * (uSunColor * max(uSunDir.y, 0.0) * 0.8 / PI + uSkyUp); }
vec3 acEnv(vec3 R, float r){ float lod = max(r * 7.0, uEnvLod0); if (uEnvSphere > 0.5) return skyEnv(R, lod);
  vec3 e = skyEnv(R.y < 0.0 ? vec3(R.x, -R.y * 0.3, R.z) : R, lod);
  return R.y < 0.0 ? mix(e, acGround(), smoothstep(0.0, -0.25, R.y)) : e; }
uniform vec3 uAmbSH[9];   // studio (uEnvSphere 1): E(N) / pi on [1, x, y, z, xy, yz, 3z^2 - 1, xz, x^2 - y^2], fitted to the room (dev/studio.js)
vec3 acSky(vec3 N){ if (uEnvSphere > 0.5) return max(uAmbSH[0] + uAmbSH[1] * N.x + uAmbSH[2] * N.y + uAmbSH[3] * N.z + uAmbSH[4] * N.x * N.y
    + uAmbSH[5] * N.y * N.z + uAmbSH[6] * (3.0 * N.z * N.z - 1.0) + uAmbSH[7] * N.x * N.z + uAmbSH[8] * (N.x * N.x - N.y * N.y), vec3(0.0));
  return mix(acGround(), mix(uSkyHorizon, uSkyUp, clamp(N.y, 0.0, 1.0)), 0.5 + 0.5 * N.y); }
`);

// ---------------------------------------------------------------- glass / disc program (own shader, same chunks as obj)
export const GLASS_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
uniform mat4 uModel; uniform mat4 uPrevModel;
out vec3 vWP; out vec3 vN; out vec4 vCol; out vec4 vExt; out vec2 vUV;
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWP = wp.xyz; vN = normalize(mat3(uModel) * aNrm); vCol = aCol; vExt = aExtra; vUV = aUV;
  emitClip(wp.xyz, (uPrevModel * vec4(aPos, 1.0)).xyz);
}`;
export const GLASS_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <acbrdf>
in vec3 vWP; in vec3 vN; in vec4 vCol; in vec4 vExt; in vec2 vUV;
uniform vec2 uRange;      // view-depth range of this pass (renderer curRange), as the cloud shader
uniform float uKind;      // 0 = glass / clear lens, 1 = propeller disc
uniform float uDisc;      // disc opacity scale (0..1)
uniform float uDiscAng;   // apparent blade angle (rad) of the disc sectors
uniform float uHub;       // hub radius / tip radius
uniform vec3 uDiscCol; uniform vec3 uTipCol;
uniform float uAlpha;     // item fade (render item field 'alpha', set by the renderer like the obj shader's): scales the blend alpha
uniform float uVeilSun;   // glazing (mat 24): share of the direct sun in the pane's diffuse return (GLASS_VEIL_SUN); sky part always 1
uniform float uVeilSunWs;   // flight-deck windshield (mat 27; OD4 iteration 4, review G3; iteration 6, R4): the same share (GLASS_VEIL_SUN_WS)
uniform float uVeilSunSide; // flight-deck crew side windows (mat 28; OD4 iteration 6, recheck R4): the same share (GLASS_VEIL_SUN_SIDE)
void main(){
  float gRough = acGeomRough(normalize(vN));   // three.js r160 geometric roughness (below), before the discard
  if (vClip.w < uRange.x || vClip.w > uRange.y) discard;
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist;
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  float sh = getShadow(vWP, N, dist) * cloudShadow(vWP);
  vec3 col; float alpha;
  if (uKind < 0.5) {
    // glazing (OD4): a thin tinted sheet - ONE specular lobe at the glb's roughness (the sun glint: GGX, shadowed; the sky /
    // ground reflection: env map with three's DFG term), not reduced by the opacity; the pane's own diffuse return (the
    // glb's tint, Lambert, at 'opacity' coverage - three.js r160's rule for the glb's BLEND glass, i.e. the reference
    // viewer's); and transmission: alpha = F + (1 - F) x opacity, so the cabin shows through (1 - F)(1 - opacity).
    // OD4 iteration 2 (review F2 / F5): the first OD4 version had NO diffuse term on the glazing (mat 24; "clear glass
    // scatters nothing"); with the cabin also lit through tau twice, the panes read as black holes (door window (17, 23, 29)
    // in shade vs the reference's (45, 48, 50)) and the black seal ring around them vanished. Restored as the reference
    // shades it; physically it stands for the scatter of a tinted acrylic pane (haze, the tint's diffuse return) at an
    // albedo of tint x opacity = 0.024-0.044 [inf]. Lens covers ('clear', mat 0) take the same term. Before OD4: the tint was
    // lit by the sky and by the sun at 0.15 [inf], and the reflection used a plain Schlick term.
    // OD4 iteration 3 (review F1): the glazing's diffuse return takes the sky / ground light only, not the direct sun
    // (uVeilSun = GLASS_VEIL_SUN = 0): a clear tinted pane does not scatter the direct beam into a grey veil [inf]; in sun
    // the veil (a 3.6 % grey card in full sun) and the sunlit cabin made the sunlit panes milky grey-beige ((99, 97, 90) at
    // the hwd_front34 cabin windows vs the reference's (53, 59, 60)). Lens covers keep the sun (diffuse translucent plastic).
    // OD4 iteration 4: roughness as three.js r160 sets it for MeshStandardMaterial (lights_physical_fragment): max(roughness,
    // 0.0525) + the geometric roughness max(|dFdx(n)|, |dFdy(n)|) of the interpolated normal (its specular anti-aliasing),
    // at most 1 - the reference viewer's rule; before, the glb's 0.02-0.03 was used as written. (Not the cause of the dotted
    // hatch of review G4: that was the blend order of the glass, see the two-pass draw in DetailedAircraft.items.)
    // OD4 iteration 4 (review G3): the FLIGHT-DECK glazing (mat 27: windshield and crew side windows, js/aircraft/models.js
    // AC_PART_DECK_GLASS) takes the direct sun in its diffuse return at GLASS_VEIL_SUN_DECK (uVeilSunDeck; 0.8, 0.65 since OD4 iteration 5) [inf:
    // appearance fit]; the cabin windows (24) keep GLASS_VEIL_SUN = 0. The pc12 viewer shades every glb BLEND pane with the
    // full sun in it (three.js: 0.82 coverage of the tint, lit like any surface); without it the flight-deck panes in sun read
    // 15-30 sRGB levels below both reference renders (a near-black visor: hwd_front34 windshield (33, 34, 38) vs dev (57, 65,
    // 73) / stage (48, 55, 62)). 0.8 minimises the distance outside the dev-stage range over 11 windshield / side-window
    // boxes at six cameras (5.3 levels; 0: 15.5, 0.5: 7.4, 1: 5.7 - docs/phase3_models.md 15.8). The cabin windows keep 0:
    // there iteration 3 measured the veil above the references (hwd_side, veil 0.25: (44, 48, 52) vs (35, 42, 49) / (24, 29, 34)).
    float NoV = clamp(dot(N, V), 1e-4, 1.0); float r = min(max(vExt.x, 0.0525) + gRough, 1.0), a = r * r;
    vec2 fab = acDFG(NoV, r); float Fe = 0.04 * fab.x + fab.y;            // directional albedo of the specular lobe
    vec3 L = uSunDir, H = normalize(L + V); float NoL = clamp(dot(N, L), 0.0, 1.0);
    vec3 spec = acEnv(reflect(-V, N), r) * Fe
      + (0.04 + 0.96 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0)) * acVis(NoL, NoV, a) * acD(clamp(dot(N, H), 0.0, 1.0), a) * uSunColor * NoL * sh;
    float a0 = vCol.a;
    bool glz = int(vExt.z + 0.5) == 24;     // cabin windows (iteration 3 rule: no sun in the veil)
    // flight-deck glazing (iteration 4, review G3): the windshield (27) and the crew side windows (28; iteration 6, recheck R4:
    // fitted separately - GLASS_VEIL_SUN_WS / GLASS_VEIL_SUN_SIDE)
    int gid = int(vExt.z + 0.5); bool wsg = gid == 27, sdg = gid == 28;
    vec3 body = vCol.rgb * (uSunColor * NoL * sh / PI * (wsg ? uVeilSunWs : sdg ? uVeilSunSide : glz ? uVeilSun : 1.0) + acSky(N));
    alpha = clamp(Fe + (1.0 - Fe) * a0, 0.0, 1.0);
    vec3 pre = spec + body * (1.0 - Fe) * a0;
    col = min(pre / max(alpha, 1e-3), vec3(30000.0));
  } else {
    // propeller disc: radial coverage profile, soft blade sectors, white tip band
    float x = length(vUV); float ph = atan(vUV.y, vUV.x) - uDiscAng;
    float sector = pow(0.5 + 0.5 * cos(5.0 * ph), 6.0);
    float cover = smoothstep(uHub, uHub + 0.05, x) * (1.0 - smoothstep(0.95, 1.0, x));
    float tip = smoothstep(0.87, 0.91, x);
    vec3 alb = mix(uDiscCol, uTipCol, tip * 0.6);
    alpha = cover * uDisc * mix(0.15 + 0.22 * sector, 0.08 + 0.12 * sector, tip) * mix(1.0, 0.7, x);
    col = shadePBR(alb, N, V, 0.5, 0.0, sh, 1.0, 0.6);
  }
  col = applyFog(col, vWP);
  writeOut(col, vWP, alpha * clamp(uAlpha, 0.0, 1.0));
}`;
// Opaque aircraft surfaces ('acobj'). OD4 (owner request 2026-11-14: the PC-12 must look in hwd3d as it does in the pc12
// project's own three.js viewer) replaced the obj shader's PBR path + the added clear-coat lobe by the glTF 2.0
// metallic-roughness BRDF exactly as three.js r160 MeshStandardMaterial evaluates it for these glb materials (the reference
// viewer): ONE specular lobe (GGX, Smith-GGX correlated visibility, Schlick Fresnel, F0 0.04 for dielectrics, the glb's own
// roughness), Lambert diffuse, and the image-based part with three's DFG approximation and multiple-scattering energy
// compensation (three.js r160 lights_physical_pars_fragment computeMultiscattering). Before (measured, out/pc12_look):
// - a second clear-coat lobe (F0 0.04, roughness 0.05) on every paint_* / trim_* material doubled the sky reflection, so
//   the glossy black windshield surround (trim_black, roughness 0.16) and the navy cheatline read grey-blue;
// - the obj shader's hemisphere weighting (smoothstep(0, 0.55, (1 + N.y) / 2)) gave a vertical surface 98 % sky and 2 %
//   ground, so a shaded side was lit by the blue sky alone (white paint (116, 128, 146) at the reference cockpit camera);
//   now the sky / ground view factors of a plane, (1 + N.y) / 2 and (1 - N.y) / 2 (as three's HemisphereLight);
// - the cabin and flight deck were lit by the full sun and sky as if the skin were not there (the obj shader has no notion
//   of an enclosed cabin), so through the glass the seats glowed; light now reaches the cabin only through its openings:
//   the sun where the shadow map lets it in (the skin casts, the glazing does not), the sky x uCabinAmb (the openings'
//   share of the cabin's view of the sky: 0.35 with the doors closed [inf], 1 with a cabin door open).
//   OD4 iteration 2 (review F2): the first version also multiplied both by the glass transmission tau = 1 - glass alpha
//   (0.196): the glb's opacity (0.8) is the pc12 viewer's coverage of the pane as seen from outside - three.js blends 0.8
//   of the pane over 0.2 of what is behind it - not a measured transmission, and the view path ('acglass') already applies
//   it; applying it to the light coming in as well left 1.4-4 % of the light (reference viewer: 20 %), so the windows read
//   as black holes, the black seal ring vanished against them and the interior was gone. It is now applied once.
//   OD4 iteration 3 (review F1): iteration 2 let the direct sun in with no glass factor at all, so in sun the light lining
//   (albedo 0.86) shone through the panes. The direct beam crosses the pane on its way in, so it is now multiplied by the
//   type's glazing transmission tau (uCabinSun = glb.js stats.glazingT: PC-12 0.196, SF50 0.232; the view path applies it
//   again on the way out, as a real pane does); the sky keeps the share 0.35 without tau (it stands for the light the
//   windows let in AND its inter-reflection in a light cabin, which restored the shaded side in iteration 2) [inf].
//   OD4 iteration 4 (review G3): the FLIGHT DECK has its own shares, uDeckAmb / uDeckSun (DECK_SKY_SHARE / DECK_SUN_T, both
//   1 [inf]: lit as the pc12 viewer lights it - the sky unoccluded, the sun where the shadow map lets it in, no glass factor
//   on the way in; the view path applies the pane once). The windshield and the two side windows wrap around the crew and are
//   most of what the flight deck sees (PC-12: ~1.3 m2 of visible glazing around the ~1.1 x 1.2 x 1.4 m flight deck; the cabin:
//   ~2.1 m2 of windows for 5.16 x 1.52 x 1.47 m and a far larger lining), and its surfaces are dark (seats 0.16, panel 0.05: nothing to glow like the cabin lining). With the cabin's
//   0.35 / tau the windshield read as a near-black navy visor in sun and the flight deck behind the side window as black in
//   shade (seats unlit), against the reference's grey panes with the seats in them (docs/phase3_models.md 15.8).
// Material ids (js/aircraft/models.js AC_MAT / AC_PART_INTERIOR / AC_PART_CABIN / AC_PART_DECK; ext.z): 21 paint / trim (plain
// glTF material since OD4), 22 avionics display (self-lit, ~0.2 scene units ~ 800 cd/m2 by day at the scale of the
// aircraft_lights.js note "sunlit white paint ~17 kcd/m2" [inf]; lit as the flight deck), 23 cabin interior (lit through the
// glazing, above), 25 a plain / paint material of a part that encloses the cabin (skins, doors, frames, seals): its BACK face
// is the inside of the fuselage seen through a window and counts as cabin (OD4 iteration 4, review G2: until then the back
// face of ANY part did - the main-gear wells, the belly fairing and the wing skins seen through the well openings took the
// cabin's light and read near black), 26 flight-deck interior (G3, above). uCabinAmb = 1 switches the cabin rule off for a
// group: an open door's own group (its lining faces the outside) and, while any cabin door is open, every group (review F6:
// the cabin seen through the opening was black - the door opening, 0.61 x 1.35 m airstair / 1.35 x 1.32 m cargo, lets in
// far more sky than the windows; the cabin is then lit as the pc12 viewer lights it, sky unoccluded, sun through the
// shadow map); uDeckAmb / uDeckSun follow it (1 with any cabin door open). Unknown ids take the plain path; the obj program
// draws the same vertices (ids 21-26 unused there) when 'acobj' is not installed.
export const ACOBJ_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vWP; in vec3 vN; in vec4 vCol; in vec4 vExt; in vec2 vUV;
uniform float uEmissiveBoost; uniform float uNight; uniform float uGroundRef;
uniform float uCabinAmb; // share of the sky that reaches this group's interior surfaces: 0.35 closed cabin [inf], 1 = rule off (door open)
uniform float uCabinSun; // share of the direct sun that reaches them: the glazing transmission tau of the type (closed cabin), 1 = rule off
uniform float uDeckAmb;  // flight deck (id 26, displays 22; OD4 iteration 4, review G3): share of the sky (DECK_SKY_SHARE closed, 1 = rule off)
uniform float uDeckSun;  // flight deck: share of the direct sun through the windshield / side windows (DECK_SUN_T closed, 1 = rule off)
uniform vec4 uDeckPlane; // flight-deck region (OD4 iteration 5, review F4): dot(xyz, world pos) + w = metres forward of the deck's aft boundary
// metres aft of that boundary over which the cabin-rule surfaces go from the deck's shares to the cabin's, per type
// (js/aircraft/models.js deck.ramp; OD4 iteration 6, recheck R5: iteration 5's fixed 1 m reached the SF50's second row, whose
// front edge took ~65 % of the deck's shares - the SF50's ramp now ends before it; the PC-12 keeps 1 m, deck.rampNote) [inf]
uniform float uDeckRamp;
// uAlpha: screen-door fade of one item, the obj shader's rule (js/shaders/objects.js, fix round 1): a 4x4 ordered-dither
// threshold discards a growing share of fragments, so a re-placement fades instead of blinking (render item field 'alpha')
uniform float uAlpha;
float acBayer4(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4; int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + 0.5) / 16.0; }
#include <acbrdf>
void main(){
  float gRough = acGeomRough(normalize(vN));   // before the discard (derivatives in uniform control flow)
  if (uAlpha < 0.999 && uAlpha >= 0.0 && acBayer4(gl_FragCoord.xy) > uAlpha) discard;
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist;
  vec3 N = normalize(vN); bool back = !gl_FrontFacing; if (back) N = -N;
  // roughness as three.js r160 (OD4 iteration 4, review G4; GLASS_FS): max(r, 0.0525) + geometric roughness, at most 1 (was
  // clamp(r, 0.03, 1))
  vec3 albedo = vCol.rgb; float rough = min(max(vExt.x, 0.0525) + gRough, 1.0), metal = vExt.y; int mat = int(vExt.z + 0.5);
  vec3 emis = albedo * vExt.w * uEmissiveBoost;
  // light that reaches a cabin surface (header): the sun through the openings (shadow map) x the glazing transmission, the sky
  // x the openings' share of the cabin's view. OD4 iteration 4 (review G2): a BACK face counts as cabin only on the parts that
  // enclose the cabin (id 25, js/aircraft/models.js AC_PART_CABIN) - before, every back face did (the main-gear wells, the
  // belly fairing and wing skins seen through the well openings took the cabin's light); the flight deck (id 26 and its
  // displays, 22) has its own shares (G3, header)
  // OD4 iteration 5 (review F4): inside the flight-deck region (uDeckPlane, js/aircraft/models.js deck.xAft) the cabin-rule
  // surfaces take the deck's shares too - the back faces of the cabin-enclosing parts there are the flight deck's own walls,
  // roof and window frames (PC-12 fus_fwd, glazing_flightdeck), and the SF50's crew seats / cockpit lining are cabin parts
  // (cabin_seats, cabin_lining); with the cabin's shares the walls behind the PC-12 crew seats read near black through the
  // shaded side window while the seats in front of them were lit (a debug render, out/od4_it5/dbg/ids_port.png, showed those
  // walls are the forward-cabin skin just aft of the seats)
  // The PC-12 has no bulkhead behind the crew seats: what is seen behind them through the flight-deck glazing is the forward
  // cabin, lit by the same glazing - so the deck's shares fade into the cabin's over uDeckRamp aft of xAft (iteration 5: 1 m
  // for both; iteration 6: per type - SF50 0.3 m, ending before its second row (front edge x 1.06); PC-12 1 m, its first
  // passenger row partly deck-lit, js/aircraft/models.js deck.rampNote)
  bool cabin = mat == 23 || (back && mat == 25), deck = mat == 26 || mat == 22;
  float sunT = cabin ? clamp(uCabinSun, 0.0, 1.0) : 1.0, ambT = cabin ? clamp(uCabinAmb, 0.0, 1.0) : 1.0;
  if (cabin) { float fd = smoothstep(-max(uDeckRamp, 1e-3), 0.0, dot(uDeckPlane.xyz, vWP) + uDeckPlane.w);
    sunT = mix(sunT, clamp(uDeckSun, 0.0, 1.0), fd); ambT = mix(ambT, clamp(uDeckAmb, 0.0, 1.0), fd); }
  if (deck) { sunT = clamp(uDeckSun, 0.0, 1.0); ambT = clamp(uDeckAmb, 0.0, 1.0); }
  // ground-contact occlusion of belly / wells / gear near the pavement (item groundRef = ground y; -1e4 = off), a softer
  // version of the obj shader's building rule (0.55 over 4 m): 0.8 over 2 m [inf]
  float ao = 1.0; if (uGroundRef > -1000.0) ao *= mix(0.8, 1.0, smoothstep(0.0, 2.0, vWP.y - uGroundRef));
  float sh = getShadow(vWP, N, dist) * cloudShadow(vWP);
  // glTF metallic-roughness: f0 = mix(0.04, base, metallic), diffuse = base x (1 - metallic), alpha = roughness^2
  vec3 f0 = mix(vec3(0.04), albedo, metal); vec3 cdiff = albedo * (1.0 - metal); float a = rough * rough;
  float NoV = clamp(dot(N, V), 1e-4, 1.0);
  // sun (direct): GGX x Smith-correlated x Schlick + Lambert
  vec3 L = uSunDir, H = normalize(L + V); float NoL = clamp(dot(N, L), 0.0, 1.0), NoH = clamp(dot(N, H), 0.0, 1.0), VoH = clamp(dot(V, H), 0.0, 1.0);
  vec3 Fs = f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0);
  vec3 direct = (cdiff / PI + Fs * acVis(NoL, NoV, a) * acD(NoH, a)) * uSunColor * NoL * sh * sunT;
  // sky + ground (indirect): irradiance from the two view factors of a plane (header); specular from the env map with
  // three's single + multiple scattering split
  vec3 Lamb = acSky(N) * ambT * ao;     // cosine-weighted radiance (irradiance / pi)
  vec2 fab = acDFG(NoV, rough); vec3 FssEss = f0 * fab.x + fab.y; float Ess = fab.x + fab.y, Ems = 1.0 - Ess;
  vec3 Favg = f0 + (1.0 - f0) * 0.047619; vec3 Fms = FssEss * Favg / (1.0 - Ems * Favg);
  vec3 radiance = acEnv(reflect(-V, N), rough) * ambT * ao;
  vec3 indirect = radiance * FssEss + Lamb * (Fms * Ems) + Lamb * cdiff * (1.0 - (FssEss + Fms * Ems));
  vec3 col = direct + indirect;
  if (mat == 22) emis += albedo * 2.0 + vec3(0.04, 0.07, 0.11) * (1.0 + 5.0 * uNight);
  col = applyFog(col + emis, vWP);
  writeOut(min(col, vec3(30000.0)), vWP, 1.0);
}`;
// Shadow pass of 'acobj' (fix round 2): the renderer's shadow program is 'void main(){}' (js/renderer.js SHADOW_FS), so a
// fading aircraft cast its full shadow at once (review: pc12_fade.jpg, a dithered aircraft over a solid shadow). The same
// 4x4 ordered dither as the colour pass, in shadow-map texels: the PCF lookup then darkens the ground in proportion to
// uAlpha. The renderer sets uAlpha for any program that declares it (drawItems, both passes), so this needs no change in
// renderer.js; installAircraftPrograms swaps it in as the shadow half of the 'acobj' entry (an entry it created itself).
export const ACOBJ_SHADOW_FS = `
uniform float uAlpha;
float acBayer4s(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4; int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + 0.5) / 16.0; }
void main(){ if (uAlpha < 0.999 && uAlpha >= 0.0 && acBayer4s(gl_FragCoord.xy) > uAlpha) discard; }`;
export function installAircraftPrograms(R) {
  if (!(R && R.progs)) return false;
  if (!R.progs.acglass) R.addProgram('acglass', GLASS_VS, GLASS_FS);
  if (!R.progs.acobj) {
    R.addProgram('acobj', GLASS_VS, ACOBJ_FS);
    try { R.progs.acobj.shadow = new Program(GLASS_VS, ACOBJ_SHADOW_FS, { SHADOW_PASS: 1 }); R.progs.acobj.fadeShadow = true; }
    catch (e) { R.progs.acobj.fadeShadow = false; }   // keep the renderer's plain shadow program (items then switch at alpha 0.5)
  }
  return !!(R.progs.acglass && R.progs.acobj);
}

// ---------------------------------------------------------------- shared per model (types repeat: one GPU copy)
export const PROP_BLUR = [25, 60];   // rad/s: blades fade out / disc fades in over this range (~240-570 rpm) [inf]
export const FLAP_RATE = 11;         // deg/s (pc12 viewer: 0 -> 40 in ~3.6 s) [inf]
export const CONTROL_LAG = 7;        // 1/s first-order lag of roll / pitch / yaw commands (pc12 viewer) [inf]
export const CABIN_SKY_SHARE = 0.35; // share of the sky that reaches the closed cabin through its windows (ACOBJ_FS header) [inf]
export const CABIN_SUN_T = 0.2;      // direct sun into the closed cabin when the model gives no glazing transmission (ACOBJ_FS header)
export const GLASS_VEIL_SUN = 0.0;   // share of the direct sun in the glazing's diffuse return (GLASS_FS header)
// OD4 iteration 5 (review F4): refitted to 0.65 after the flight-deck region (ACOBJ_FS uDeckPlane) lit the deck's walls with the
// deck's shares - the mean distance outside the dev-stage range over 26 windshield / side-window boxes at 12 cameras (the 11
// of iteration 4, the recheck's grazing cameras, the cockpit's cabin windows; out/od4_it5/tools/g4_measure.py), renders at
// 0.4 and 0.8 interpolated in linear light: 0.4 6.7, 0.5 6.0, 0.6 5.6, 0.7 5.6, 0.8 5.9, 1.0 7.1 sRGB levels
export const GLASS_VEIL_SUN_DECK = 0.65; // the same for the flight-deck glazing (mat 27; GLASS_FS header, OD4 it. 4, G3) [inf: appearance fit]
// OD4 iteration 6 (recheck R4): fitted separately for the windshield (mat 27) and the crew side windows (mat 28) against the
// reference boxes in sun and shade (docs/phase3_models.md 15.10; GLASS_VEIL_SUN_DECK = iteration 5's common value): the mean
// distance outside the dev-stage range over 11 windshield boxes / 13 side-window boxes at 12 cameras (out/od4_it6/tools/
// fitveil.py; renders at 0.3 and 1.0 for both, interpolated in linear light): windshield 0.5 8.0, 0.65 5.6, 0.8 4.2, 0.9 3.9,
// 1.0 4.0 sRGB levels; side windows 0.3 5.4, 0.45 4.8, 0.5 4.9, 0.65 5.5, 0.8 6.8
export const GLASS_VEIL_SUN_WS = 0.9;    // [inf: appearance fit]
export const GLASS_VEIL_SUN_SIDE = 0.45; // [inf: appearance fit]
export const DECK_SKY_SHARE = 1.0;   // share of the sky that reaches the closed flight deck (ACOBJ_FS header, OD4 it. 4, G3) [inf]
export const DECK_SUN_T = 1.0;       // share of the direct sun on the flight deck where the shadow map lets it in (OD4 it. 4, G3) [inf]
export const cabinSunT = (model) => { const t = model && model.stats && model.stats.glazingT; return t != null && isFinite(t) ? Math.max(0, Math.min(1, t)) : CABIN_SUN_T; };
const RES = new WeakMap();
function resources(model) {
  let r = RES.get(model); if (r) return r;
  const kin = new Kinematics(model); const P = model.parts;
  // propeller: a 'spin' mover with 'pitch' blade movers below it -> a disc (blade tip radius, hub radius, plane)
  let prop = null;
  const spin = kin.movers.find(i => P[i].pivot.kind === 'spin');
  if (spin != null) {
    const blades = kin.movers.filter(i => P[i].pivot.kind === 'pitch' && kin.up[i] === spin);
    if (blades.length) {
      const o = P[spin].pivot.origin, a = P[spin].pivot.axis; let R = 0, along = 0, n = 0, tipCol = null, bladeCol = null;
      for (const g of model.groups) { if (!blades.includes(g.mover) || !g.opaque) continue; const p = g.opaque.pos;
        for (let i = 0; i < p.length; i += 3) { const d = [p[i] - o[0], p[i + 1] - o[1], p[i + 2] - o[2]]; const t = d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
          const rr = Math.hypot(d[0] - a[0] * t, d[1] - a[1] * t, d[2] - a[2] * t); if (rr > R) { R = rr; tipCol = [g.opaque.col[i / 3 * 4], g.opaque.col[i / 3 * 4 + 1], g.opaque.col[i / 3 * 4 + 2]]; } along += t; n++; }
        bladeCol = bladeCol || [g.opaque.col[0], g.opaque.col[1], g.opaque.col[2]]; }
      let hub = 0; const sg = model.groups.find(g => g.mover === spin);
      if (sg && sg.opaque) { const p = sg.opaque.pos; for (let i = 0; i < p.length; i += 3) { const d = [p[i] - o[0], p[i + 1] - o[1], p[i + 2] - o[2]]; const t = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; hub = Math.max(hub, Math.hypot(d[0] - a[0] * t, d[1] - a[1] * t, d[2] - a[2] * t)); } }
      prop = { spin, blades, R, hub: Math.min(0.6, hub / R), centre: [o[0] + a[0] * along / n, o[1] + a[1] * along / n, o[2] + a[2] * along / n], axis: a, bladeCol, tipCol, rpm: P[spin].pivot.rpm || null };
      prop.disc = discGeo(prop);
    }
  }
  // the rotor mover of any kind of rotor (propeller with blade movers, or a fan without them: SF50) - motion vectors use it
  r = { kin, prop, spin: spin != null ? spin : -1, gpu: null, glassProg: false };
  RES.set(model, r); return r;
}
function discGeo(pr) {   // flat annulus in the prop plane; uv = (cos, sin) x r / R in the disc's own basis
  const a = pr.axis, t1 = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [a[1] * t1[2] - a[2] * t1[1], a[2] * t1[0] - a[0] * t1[2], a[0] * t1[1] - a[1] * t1[0]]; const lu = Math.hypot(...u); u = u.map(v => v / lu);
  const w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
  const S = 96, rings = [pr.hub * 0.95, 0.5, 0.88, 0.9, 1.0], pos = [], nrm = [], col = [], ext = [], uv = [], idx = [];
  for (let j = 0; j < rings.length; j++) for (let i = 0; i <= S; i++) {
    const f = i / S * Math.PI * 2, c = Math.cos(f), s = Math.sin(f), r = rings[j] * pr.R;
    pos.push(pr.centre[0] + (u[0] * c + w[0] * s) * r, pr.centre[1] + (u[1] * c + w[1] * s) * r, pr.centre[2] + (u[2] * c + w[2] * s) * r);
    nrm.push(a[0], a[1], a[2]); col.push(1, 1, 1, 1); ext.push(0.5, 0, 0, 0); uv.push(c * rings[j], s * rings[j]);
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < S; i++) { const p = j * (S + 1) + i, q = p + S + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  const P = new Float32Array(pos); const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], P[i + k]); bb[k + 3] = Math.max(bb[k + 3], P[i + k]); }
  return { pos: P, nrm: new Float32Array(nrm), col: new Float32Array(col), extra: new Float32Array(ext), uv: new Float32Array(uv), idx: new Uint32Array(idx), bbox: bb };
}
function gpu(res, model) {
  if (res.gpu) return res.gpu;
  res.gpu = { groups: model.groups.map(g => ({ key: g.key, mover: g.mover, opaque: g.opaque ? new Mesh(g.opaque) : null, glass: g.glass ? new Mesh(g.glass) : null })),
    disc: res.prop ? new Mesh(res.prop.disc) : null };
  // the vertex / index arrays are on the GPU now: a model loaded by js/aircraft/models.js loadModel with keepCpu false (the
  // app) drops its CPU copies (~21 MB of JS heap per type; the review's cost finding); a model passed in directly (tests,
  // tools) or loaded with keepCpu true (dev viewer) keeps them. Kinematics, lights, bbox and the prop disc do not need them.
  if (model.keepCpu === false) for (const g of model.groups) for (const k of ['opaque', 'glass']) if (g[k]) g[k] = { bbox: g[k].bbox, released: true };
  return res.gpu;
}

// ---------------------------------------------------------------- drawable
// fields copied to the GaAircraft placeholder every frame while the model loads (or after it failed): every field
// js/live/aircraft.js sets on a drawable (fix round 1: 'alpha' was missing, so a loading aircraft blinked)
// (OD4, 2026-11-14: + 'groundRef', which js/live/aircraft.js now sets on every drawable - Phase 3b wiring; the placeholder ignores it)
// OD4 iteration 6: margin (m) added to the half diagonal of the model's rest bbox for the bounding sphere of the lens test
// (lampWorld): extended Fowler flaps, the prop disc and gear in transit stay inside it [inf]
export const LAMPVIS_BS_MARGIN = 0.5;
// OD4 iteration 6 (recheck R5): the deck-light ramp of a type whose registry entry gives no deck.ramp (iteration 5's value)
export const DECK_RAMP_DEFAULT = 1.0;
export const SYNC_KEYS = ['pos', 'fwd', 'pitch', 'roll', 'gear', 'rotor', 'lightsOn', 'selected', 'visible', 'alpha', 'groundRef'];
export class DetailedAircraft {
  constructor(T, { model = null, R = null, id = null, colour = null, lodDist = 8000, shadowDist = 2500, propBlur = true } = {}) {
    this.T = T; this.id = id; this.colour = colour; this.lodDist = lodDist; this.shadowDist = shadowDist; this.R = R; this.propBlur = propBlur;
    this.pos = [0, 0, 0]; this.fwd = [0, 0, -1]; this.pitch = 0; this.roll = 0; this.gear = 1; this.rotor = 0; this.rotorAng = 0; this.discAng = 0;
    this.visible = true; this.alpha = 1; this.selected = false; this.lightsOn = { nav: false, beacon: false, strobe: false, landing: false, taxi: false };
    this.seed = Math.random() * 10; this.model = m4.ident(); this.prevModel = null;
    this.flaps = 0; this.flapsTarget = 0; this.groundRef = null;   // groundRef: ground y under the aircraft (contact AO; null = off)
    this.ctl = { roll: 0, pitch: 0, yaw: 0, stabTrim: 0, ailTrim: 0, rudTrim: 0, bladePitch: 0 }; this.ctlTarget = { ...this.ctl }; this.doors = {};
    this.placeholder = T ? new GaAircraft(T, { id, colour, lodDist, shadowDist }) : null;
    this.m = null; this.res = null; this.loaded = false; this.error = null; this._pose = null; this._prev = new Map(); this._cur = new Map();
    this.glassProg = installAircraftPrograms(R);
    this.ready = Promise.resolve(model).then((mdl) => { if (!mdl) throw new Error('no model'); this.m = mdl; this.res = resources(mdl); this.loaded = true; return this; })
      .catch((e) => { this.error = String(e && e.message || e); return this; });
  }
  get info() { const m = this.m; return m ? { name: m.name, tris: m.stats.tris, parts: m.stats.parts, movers: this.res.kin.movers.length, bbox: m.bbox, contacts: m.contacts, wheelbase: m.wheelbase, track: m.track, prop: this.res.prop ? { R: this.res.prop.R, rpm: this.res.prop.rpm } : null } : null; }
  // ---- commands
  setFlaps(deg, instant = false) { this.flapsTarget = Math.max(0, +deg || 0); if (instant) this.flaps = this.flapsTarget; return this; }
  setControls(o = {}, instant = false) {
    for (const k of Object.keys(this.ctl)) if (o[k] != null) { this.ctlTarget[k] = +o[k]; if (instant) this.ctl[k] = this.ctlTarget[k]; }
    if (o.doors) Object.assign(this.doors, o.doors);
    return this;
  }
  // a fan (a 'spin' mover without blade movers: no disc) shows the slow apparent angle above PROP_BLUR[1] rad/s, so a
  // video does not strobe through random blade positions [inf: a picture choice]
  state() {
    const fanApparent = this.res && !this.res.prop && Math.abs(this.rotor) > PROP_BLUR[1];
    return { ...DEFAULT_STATE, gear: this.gear, flaps: this.flaps, rotorAng: fanApparent ? this.discAng : this.rotorAng, ...this.ctl, doors: this.doors };
  }
  step(dt) {
    this.rotorAng = (this.rotorAng + this.rotor * dt) % (Math.PI * 2);
    // apparent disc-sector rate: a slow drift (stroboscopic look of a video camera) [inf]
    this.discAng = (this.discAng + Math.sign(this.rotor) * Math.min(Math.abs(this.rotor), 2.5) * dt) % (Math.PI * 2);
    const d = this.flapsTarget - this.flaps, st = FLAP_RATE * dt; this.flaps = Math.abs(d) <= st ? this.flapsTarget : this.flaps + Math.sign(d) * st;
    const k = 1 - Math.exp(-CONTROL_LAG * dt);
    for (const key of ['roll', 'pitch', 'yaw']) this.ctl[key] += (this.ctlTarget[key] - this.ctl[key]) * k;
    for (const key of ['stabTrim', 'ailTrim', 'rudTrim', 'bladePitch']) { const e = this.ctlTarget[key] - this.ctl[key], s = (key === 'bladePitch' ? 35 : key === 'stabTrim' ? 1.2 : 6) * dt; this.ctl[key] = Math.abs(e) <= s ? this.ctlTarget[key] : this.ctl[key] + Math.sign(e) * s; }
    if (this.placeholder) this.placeholder.step(dt);
  }
  basis() {
    const f = this.fwd, r = [-f[2], 0, f[0]];
    const B = new Float32Array([f[0], 0, f[2], 0, 0, 1, 0, 0, r[0], 0, r[2], 0, this.pos[0], this.pos[1], this.pos[2], 1]);
    return m4.mul(m4.mul(B, m4.rotZ(this.pitch)), m4.rotX(this.roll));
  }
  syncPlaceholder() { const p = this.placeholder; if (!p) return null; for (const k of SYNC_KEYS) p[k] = this[k]; return p; }
  items(camPos) {
    if (!this.loaded) {   // placeholder (js/aircraft/placeholder.js, not M2): its shadow switches at alpha 0.5 (see above)
      const p = this.syncPlaceholder(); const it = p ? p.items(camPos) : []; const a = this.alpha == null ? 1 : +this.alpha;
      if (a < 0.5) for (const i of it) i.castShadow = false; return it;
    }
    const m = this.m, res = this.res, R0 = this.R; const G = gpu(res, m); this.model = this.basis();
    const d = camPos ? Math.hypot(camPos[0] - this.pos[0], camPos[1] - this.pos[1], camPos[2] - this.pos[2]) : 0;
    if (d > this.lodDist) return [];
    const pose = this._pose = res.kin.pose(this.state());
    // world bbox of the rest bbox (+0.6 m for moving parts), conservative
    const b = m.bbox, bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let k = 0; k < 8; k++) { const p = xform(this.model, [k & 1 ? b[3] + 0.6 : b[0] - 0.6, k & 2 ? b[4] + 0.6 : b[1] - 0.6, k & 4 ? b[5] + 0.6 : b[2] - 0.6]); for (let j = 0; j < 3; j++) { bb[j] = Math.min(bb[j], p[j]); bb[j + 3] = Math.max(bb[j + 3], p[j]); } }
    const out = [], prop = res.prop, w = Math.abs(this.rotor);
    const alpha = this.alpha == null ? 1 : Math.max(0, Math.min(1, +this.alpha));
    // shadows fade with the aircraft (fix round 2): the acobj shadow program dithers by uAlpha; the obj fallback (renderer's
    // plain shadow program) casts from alpha 0.5 on, half way through the fade, instead of from the first frame
    const fadeSh = !!(R0 && R0.progs && R0.progs.acobj && R0.progs.acobj.fadeShadow);
    const sh = d < this.shadowDist && alpha > 0 && (fadeSh && this.glassProg ? true : alpha >= 0.5);
    const blur = this.propBlur && prop ? Math.min(1, Math.max(0, (w - PROP_BLUR[0]) / (PROP_BLUR[1] - PROP_BLUR[0]))) : 0;
    // fix round 2: keyed on the 'spin' mover itself, not on the propeller disc - the SF50 fan has no blade movers (no disc,
    // prop null), so its groups kept the true previous-frame rotation (0.31-0.42 m of false motion 0.25 m off the axis at
    // 40-59 rad/s, review probe); above PROP_BLUR[1] the fan shows the slow apparent angle (state()), which is left out too
    const spinning = (mv) => { if (res.spin < 0 || w < PROP_BLUR[0]) return false; for (let q = mv; q >= 0; q = res.kin.up[q]) if (q === res.spin) return true; return false; };
    this._cur.clear();
    const R = this.R, glassOK = this.glassProg && R;
    // cabin rule (ACOBJ_FS header): the openings' share of the sky - 0.35 with every cabin door closed [inf]; 1 (rule off) for
    // an open door's own group and, while any cabin door is open, for every group (review F6)
    const doorPart = (g) => g.mover >= 0 && m.parts[g.mover].pivot && m.parts[g.mover].pivot.kind === 'door';
    const anyDoorOpen = G.groups.some(g => doorPart(g) && (this.doors[g.key] || 0) > 0.02);
    const tauSun = cabinSunT(m);
    // OD4 iteration 5 (review F4): the flight-deck region as a world plane (ACOBJ_FS uDeckPlane: forward of the model's
    // deck.xAft, js/aircraft/models.js); (0, 0, 0, -1e4) = no region
    let deckPlane = [0, 0, 0, -1e4]; const deckRamp = m.deck && Number.isFinite(m.deck.ramp) ? m.deck.ramp : DECK_RAMP_DEFAULT;
    if (m.deck && Number.isFinite(m.deck.xAft)) { const f = m4.xdir(this.model, [1, 0, 0]), fl = Math.hypot(f[0], f[1], f[2]) || 1, P0 = m4.xform(this.model, [m.deck.xAft, 0, 0]);
      deckPlane = [f[0] / fl, f[1] / fl, f[2] / fl, -(f[0] * P0[0] + f[1] * P0[1] + f[2] * P0[2]) / fl]; }
    // motion vectors: a group's prevModel is its previous-frame model; a group riding on a fast-spinning propeller / fan
    // takes the previous AIRCRAFT model times its CURRENT pose, so its velocity is the aircraft's (translation and attitude
    // change kept, the blade rotation left out: ~340 deg per 30-fps frame at 1,700 rpm is not a velocity a buffer can hold)
    // - fix round 1: it was the current model, i.e. no aircraft motion at all, which streaks under a moving chase camera
    const prevBasis = this.prevModel || this.model;
    for (const g of G.groups) {
      if (prop && blur >= 1 && prop.blades.includes(g.mover)) continue;   // blades replaced by the disc
      const Mg = g.mover >= 0 && pose[g.mover] ? m4.mul(this.model, pose[g.mover]) : this.model;
      const prev = spinning(g.mover) ? m4.mul(prevBasis, pose[g.mover]) : (this._prev.get(g.key) || Mg); this._cur.set(g.key, Mg);
      // acobj uniforms are set on EVERY draw (GL keeps uniform values per program, so a value would leak to the next aircraft):
      // the selection glow and the share of the sky that reaches this group's interior surfaces (OD4; door open: rule off)
      if (g.opaque) out.push({ mesh: g.opaque, prog: glassOK ? 'acobj' : 'obj', model: Mg, prevModel: prev, bbox: bb, castShadow: sh, noCull: true,
        uniforms: glassOK ? { uEmissiveBoost: this.selected ? 0.15 : 0, uCabinAmb: anyDoorOpen ? 1 : CABIN_SKY_SHARE, uCabinSun: anyDoorOpen ? 1 : tauSun,
          uDeckAmb: anyDoorOpen ? 1 : DECK_SKY_SHARE, uDeckSun: anyDoorOpen ? 1 : DECK_SUN_T, uDeckPlane: deckPlane, uDeckRamp: deckRamp } : (this.selected ? { uEmissiveBoost: 0.15 } : undefined),
        groundRef: glassOK && this.groundRef != null ? this.groundRef : undefined });
      if (g.glass) {
        // OD4 iteration 4 (review G4): the glass is drawn in TWO passes, back faces first (cullFront), then front faces (the
        // renderer culls back faces), as three.js r160 draws a transparent double-sided material (the pc12 viewer). In one
        // pass the triangles blended in index order: where the view crosses the glazing twice - the near pane of the
        // wrap-around windshield over the inside of the far one, thin slivers at that angle - near and far triangles
        // alternated strip by strip, a dotted hatch in vertical columns (also under look=studio)
        if (glassOK) { const c = xform(Mg, [(m.bbox[0] + m.bbox[3]) / 2, (m.bbox[1] + m.bbox[4]) / 2, (m.bbox[2] + m.bbox[5]) / 2]);
          const veilWs = m.deck && Number.isFinite(m.deck.veilWs) ? m.deck.veilWs : GLASS_VEIL_SUN_WS;   // a type without reference boxes keeps its own (models.js deck.veilWs)
          const gU = () => ({ uRange: R.curRange || [0, 1e9], uKind: 0, uVeilSun: GLASS_VEIL_SUN, uVeilSunWs: veilWs, uVeilSunSide: GLASS_VEIL_SUN_SIDE });
          const key = (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]) - 0.01;
          out.push({ mesh: g.glass, prog: 'acglass', blend: 'alpha', bothPasses: true, model: Mg, prevModel: prev, bbox: bb, castShadow: false, cullFront: true,
            sortKey: (cp) => key(cp) + 0.001, uniforms: gU });   // back faces (inner sides), drawn first (farther key)
          out.push({ mesh: g.glass, prog: 'acglass', blend: 'alpha', bothPasses: true, model: Mg, prevModel: prev, bbox: bb, castShadow: false,
            sortKey: key, uniforms: gU }); }                       // front faces (outer sides)
        else out.push({ mesh: g.glass, prog: 'obj', model: Mg, prevModel: prev, bbox: bb, castShadow: false, noCull: true });
      }
    }
    if (prop && blur > 0 && glassOK && G.disc) {
      const par = res.kin.up[prop.spin], Md = par >= 0 ? m4.mul(this.model, pose[par]) : this.model; const c = xform(Md, prop.centre);
      const Mdp = par >= 0 ? m4.mul(prevBasis, pose[par]) : prevBasis;   // the disc moves with the aircraft (see above)
      const U = { uKind: 1, uDisc: blur, uDiscAng: this.discAng * Math.sign(this.rotor || 1), uHub: prop.hub, uDiscCol: prop.bladeCol || [0.05, 0.05, 0.05], uTipCol: prop.tipCol || [0.9, 0.9, 0.9] };
      out.push({ mesh: G.disc, prog: 'acglass', blend: 'alpha', bothPasses: true, model: Md, prevModel: Mdp, bbox: bb, castShadow: false, noCull: true,
        sortKey: (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]), uniforms: () => Object.assign({ uRange: R.curRange || [0, 1e9] }, U) });
    }
    for (const it of out) { if (!it.uniforms) delete it.uniforms; if (it.groundRef === undefined) delete it.groundRef; it.alpha = alpha; }
    return out;
  }
  // world position of a local point riding on part `mover` (-1 = airframe)
  worldPt(p, mover = -1) { const P = this._pose; const q = mover >= 0 && P && P[mover] ? xform(P[mover], p) : p; return m4.xform(this.model, q); }
  // a light anchor's lamp shape (glb.js lampShape, local) in the world, for the sprite's lens test (OD4 iteration 5); OD4
  // iteration 6 (recheck R1 / R2, docs/phase3_models.md 15.10): + its self-visibility table (glb.js lampTables, computed by
  // js/aircraft/models.js loadModel; its frame is the lamp shape's, a0 / a1 here), the gear-up share of the table
  // (kinematics gearSequence leg: 0 down .. 1 retracted) and the aircraft's bounding sphere in the world (the model's rest
  // bbox + LAMPVIS_BS_MARGIN for the posed movers: js/shaders/sprites.js counts only depth in front of it against a sub-pixel
  // lamp, the aircraft itself being in the table). Round 3 (recheck F1 / F3, 15.12): the tables are of the drawn pose (gear
  // down / up) and, for a lamp the flaps hide from somewhere, of each tabulated flap setting (o.visF; glb.js lampFlapX gives
  // the position of the current flap angle in them); iteration 7 (recheck M1 / M2, 15.13): of every flap setting and, for a
  // lamp the swinging gear hides from somewhere, of 7 leg positions in transit (o.visG), all in one run o.visRun
  lampWorld(L) {
    const o = L.occ, P = this._pose, M = L.part >= 0 && P && P[L.part] ? m4.mul(this.model, P[L.part]) : this.model;
    const un = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const b = this.m.bbox;
    if (!this._bs || this._bsFrame !== this.model) { this._bsFrame = this.model;
      this._bs = { c: m4.xform(this.model, [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]), r: Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + LAMPVIS_BS_MARGIN }; }
    return { c: m4.xform(M, o.c), a0: un(m4.xdir(M, o.ax[0])), a1: un(m4.xdir(M, o.ax[1])), h: o.h, shape: o.shape === 'box' ? 2 : 1, geom: o.geom ? 1 : 0,
      face: o.face ? { n: un(m4.xdir(M, o.face.n)), cos: o.face.cos } : null,
      run: o.visRun || null, gearUp: o.vis ? gearSequence(this.gear).leg : 0, bs: this._bs,
      flapX: o.visF ? lampFlapX(o.visF.set, this.flaps) : 0 };   // round 3 (F3), iteration 7 (M1 / M2): the lamp's tables, the gear's travel and the flap position in them
  }
  lightSprites(t) {
    if (!this.loaded) { const p = this.syncPlaceholder(); return p ? p.lightSprites(t) : []; }
    const on = this.lightsOn; if (!on || !(on.nav || on.beacon || on.strobe || on.landing || on.taxi)) return [];
    if (!this._pose) this._pose = this.res.kin.pose(this.state());
    const Lc = this.m.lights, W = {};
    for (const k in Lc) W[k] = Lc[k] ? this.worldPt(Lc[k].p, Lc[k].part) : null;
    // landing / taxi lamps on a retracting leg: off once the leg leaves the down lock (they point into the well)
    const legDown = this.gear > 0.98;
    for (const k of ['landL', 'landR', 'taxi']) if (Lc[k] && Lc[k].part >= 0 && !legDown) W[k] = null;
    const fwd = m4.xdir(this.model, [1, 0, 0]), up = m4.xdir(this.model, [0, 1, 0]), right = m4.xdir(this.model, [0, 0, 1]);
    const landDir = m4.xdir(this.model, [Math.cos(0.05), -Math.sin(0.05), 0]), taxiDir = m4.xdir(this.model, [Math.cos(0.1), -Math.sin(0.1), 0]);
    const axes = { fwd, right, up, landDir, taxiDir };
    try {
      const S = aircraftSprites(W, axes, on, this.seed, t, this.gear);
      // a tail strobe (SF50: AFM anti-collision lights 3 = 2 tips + tail): js/env/aircraft_lights.js draws strobeL / strobeR
      // only, so the third one goes through the same function as a 'strobeL' with the same seed -> the same flash phase
      if (on.strobe && W.strobeTail) for (const sp of aircraftSprites({ strobeL: W.strobeTail }, axes, { strobe: true }, this.seed, t, this.gear)) S.push(sp);
      // OD4 iteration 3 (review F7): every light of a detailed aircraft is drawn pulled toward the camera by 3 m or its drawn
      // radius (js/shaders/sprites.js iData.y, packed by js/scene.js), so its glow disc is not cut by the airframe next to the
      // lens (the dusk still: the tail-strobe disc cut by the fin, the wing edge through a tip disc). OD4 iteration 4 (review
      // G1): the same flag makes the sprite shader fade the whole sprite by an occlusion test of the LENS CENTRE against the
      // scene depth (js/shaders/sprites.js lensVisible; js/scene.js needsDepth, js/renderer.js copyDepth), so a lens hidden by
      // the airframe hides its disc (the pull alone let the belly beacon show through the wing root, the landing lamp through
      // the wing)
      for (const sp of S) sp.pull = true;
      // OD4 iteration 5 (review F1 / F3, docs/phase3_models.md 15.9): the test now uses the LAMP'S OWN SHAPE (js/aircraft/
      // glb.js lampShape: an ellipsoid / box fitted to its vertices, whether its surface is in the depth, the facing cone of
      // a one-sided patch), placed in the world with the anchor's mover (js/scene.js packs it, js/shaders/sprites.js tests it)
      const occ = {};
      for (const sp of S) { let k = null; for (const kk in W) if (W[kk] && W[kk] === sp.p) { k = kk; break; }
        if (k && Lc[k] && Lc[k].occ) sp.occ = occ[k] || (occ[k] = this.lampWorld(Lc[k])); }
      return S;
    } catch (e) {   // OD4 it. 6 round 3: no longer silent - a light failure drew no light at all, with nothing in the console
      if (!this._lightErr) { this._lightErr = true; console.warn('detailed aircraft: light sprites failed:', e && e.message); }
      return []; }
  }
  commit() { this.prevModel = this.model; const t = this._prev; this._prev = this._cur; this._cur = t; if (this.placeholder) this.placeholder.commit(); }
  dispose() { if (this.placeholder) this.placeholder.dispose(); }   // GPU meshes are shared per model (released with the page)
}
export { xdir };
