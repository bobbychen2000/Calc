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
//   installAircraftPrograms(R)   registers 'acglass' (alpha-blended glass / clear lenses), 'acdisc' (propeller disc) and 'acobj'
//     (opaque aircraft surfaces: the glTF metallic-roughness BRDF, cabin lit through its openings, self-lit displays; OD4). Without them everything is drawn
//     with the obj program and the glass is opaque (dark, glossy: still reflective, no interior).
//
// Rendering: per mover group one 'acobj' item (opaque, all materials of glTF doubleSided -> noCull) and, when the group
// has alpha-blended materials, two 'acglass' items (blend 'alpha', both passes with the cloud shader's view-depth range
// rule of js/env/render_env.js, sorted back to front by distance; OD4 iteration 4: back faces first, then front faces, as
// three.js draws a transparent double-sided material). Propeller: when it turns faster than PROP_BLUR
// rad/s, the blade groups fade out and a blurred disc (radial profile + five soft blade sectors that drift at a slow
// apparent rate) fades in - a picture of a 30-fps camera, not physics [inf]; the hub / spinner keeps its true angle.
// OD5 (2026-12-22, docs/phase3_models.md section 16; the newest PC-12): 'acobj' shades KHR_materials_clearcoat / _specular as three.js r160's
// MeshPhysicalMaterial, takes the baked ambient visibility of the exterior and the baked window light of the cabin, mirrors the pavement with the
// aircraft's own shadow on it, and filters its own shadow smoothly; vertices are 20 bytes with a material table (AC_VS, AcMesh); a model
// file's far and shadow levels are drawn where they cannot be told from the near one (FAR_*); parts of one state only (tyres, blade cuffs:
// items() `shown`); the disc's colour and density per radius come from the blades (program 'acdisc').
// Fleet models (docs/phase3_fleet_design.md): js/aircraft/fleet.js FleetAircraft extends this class; the shader sources here carry its parts behind #ifdef - AC_INST (many aircraft in one draw: poses from the
// texture uPose, what is a uniform for one aircraft is a varying), AC_LIVERY (paint from the layout's distance tiles, material ids 30-36), AC_FADE (glass of a level that fades by screen-door), AC_ROTOR (a
// helicopter's rotor disc). Without these words the text the compiler sees is what it was, so the PC-12 and the SF50 keep their pixels.
// Wheels (part pivots of kind 'wheel') roll with the way the drawn aircraft makes; `spoiler` 0..1, `flapRate` (deg/s) and `rolled` are set from outside or left alone.
import { gl, Mesh, Program, defineChunk, texture } from '../gl.js';
import { m4 } from '../math.js';
import { GaAircraft } from './placeholder.js';
import { Kinematics, DEFAULT_STATE, xform, xdir, gearSequence } from './kinematics.js';
import { wheelStep, wheelAngle } from './parts_kin.js';
import { aircraftSprites, lightViewer, lightPx } from '../env/aircraft_lights.js';
import { lampFlapX, lampVisState, octEncode } from './glb.js';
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
// own pavement, NAIP-calibrated) lit by the sun where the ground is in the sun and by the sky; the renderer's uGroundBounce assumes
// albedo 0.16 (generic terrain) and is kept for the world.
// OD5 (docs/phase3_models.md 16.3): near the ground (uGroundRef = its height) the share of it that is in the aircraft's own shadow is looked up in the
// shadow map: where a reflected ray meets the ground (acEnv: a glossy side mirrors the shaded pavement under it and the sunlit pavement beyond), and
// for the diffuse light at five points around the foot of the surface point (acSky). It was a constant 0.8.
#ifdef AC_INST
flat in vec3 vFwd; flat in vec4 vInst;   // (js/aircraft/fleet.js) alpha, level fade, ground height, ambient opening of a gear door
#define uGroundRef vInst.z
#else
uniform float uGroundRef;   // ground height under the aircraft (render item field groundRef, set by the renderer per draw); -1e4 = far away / unknown
#endif
const vec3 AC_PAVE = vec3(0.295, 0.285, 0.258);
// cascade i at a point: shadow-map coordinates, w = 0 outside it
vec4 acCasc(int i, vec3 p){ vec3 c = ((i == 0 ? uShadowMat0 : i == 1 ? uShadowMat1 : uShadowMat2) * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  return vec4(c, all(greaterThan(c.xy, vec2(0.004))) && all(lessThan(c.xy, vec2(0.996))) && c.z < 1.0 ? 1.0 : 0.0); }
float acMetre(int i){ return shMetre(i == 0 ? uShadowMat0 : i == 1 ? uShadowMat1 : uShadowMat2); }   // depth for a metre along the light (js/shaders/common.js)
float acTap(int i, vec3 c){ return i == 0 ? texture(uShadow0, c) : i == 1 ? texture(uShadow1, c) : texture(uShadow2, c); }
// the sun at a point on the ground: n filtered lookups on a disc of r metres (a blurred mirror image, or 1)
float acSunAt(vec3 p, float r, int n){ float d = length(p - uCamPos);
  for (int i = 0; i < 3; i++) { if (d >= uShadowSplits[i]) continue; vec4 c = acCasc(i, p); if (c.w < 0.5) continue; float s = 0.0, k = r / (uShadowTexel[i] * uShadowRes); c.z -= 0.01 * acMetre(i);
    for (int j = 0; j < n; j++) { float a = float(j) * 2.39996, q = n > 1 ? sqrt((float(j) + 0.5) / float(n)) * k : 0.0; s += acTap(i, vec3(c.xy + vec2(cos(a), sin(a)) * q, c.z)); }
    return s / float(n); }
  return 1.0; }
// the same for the spot of pavement a glossy skin mirrors: 20 lookups weighted toward the middle of a disc at least as wide as the shadow lookup's of the ground itself
// (js/shaders/common.js SH_R). With six of equal weight a light underside showed the shadow's edge as six copies of the map's stair-steps, one beside the other
float acSunMirrored(vec3 p, float r){ float d = length(p - uCamPos);
  for (int i = 0; i < 3; i++) { if (d >= uShadowSplits[i]) continue; vec4 c = acCasc(i, p); if (c.w < 0.5) continue; float s = 0.0, k = max(r / uShadowTexel[i], 2.4) / uShadowRes; c.z -= 0.01 * acMetre(i);
    for (int j = 0; j < 20; j++) { float a = float(j) * 2.39996, q = (float(j) + 0.5) / 20.0; s += acTap(i, vec3(c.xy + vec2(cos(a), sin(a)) * (sqrt(q) * k), c.z)) * (1.0 - 0.75 * q); }
    return s / 12.5; }
  return 1.0; }
// the aircraft's own shadow (OD5): 16 filtered lookups on a disc of 2.2 texels, a smooth edge where getShadow's five, turned at random per
// pixel, left teeth and grain on close, grazing skins; the point is lifted off the skin by 1.5 texels + the shadow level's tolerance, and each lookup
// compares with the depth of the skin's own plane at that lookup (g: depth per map unit along it), or a grazing sun scallops the shadow's edge
// In the cabin (SH_IN) a lookup still starts some 0.6 m from the surface, as it did everywhere until 2026-12-23: the light behind the panes was balanced with the sun that comes in that way (docs/phase3_models.md
// 15.8 to 15.10, 16.11); with true shadows the seats behind the glass went black. The start is spread from half to one and a half times that over the 16 lookups: at one length for all of them the shadow of the
// roof on the wall behind the seats ended in a comb of the map's steps (R44)
const float SH_IN = 0.6;
float acShadow(vec3 wp, vec3 N, float dist, float NoL, float deep){ if (NoL <= 0.0) return 0.0;
  for (int i = 0; i < 3; i++) { if (dist >= uShadowSplits[i]) continue; vec4 c = acCasc(i, wp + N * (uShadowTexel[i] * 1.5 + 0.006)); if (c.w < 0.5) continue; float s = 0.0; c.z -= (0.012 + 0.5 * uShadowTexel[i]) * acMetre(i); deep *= (1.0 + 0.5 * float(i)) * acMetre(i);
    mat4 M = i == 0 ? uShadowMat0 : i == 1 ? uShadowMat1 : uShadowMat2; vec3 rx = vec3(M[0][0], M[1][0], M[2][0]), ry = vec3(M[0][1], M[1][1], M[2][1]), rz = vec3(M[0][2], M[1][2], M[2][2]);
    float nz = dot(N, rz) / dot(rz, rz); vec2 g = -vec2(dot(N, rx) / dot(rx, rx), dot(N, ry) / dot(ry, ry)) / (abs(nz) < 1e-6 ? 1e-6 : nz);
    float lim = 20.0 * length(rz) / length(rx); g *= min(1.0, lim / max(length(g), 1e-9));   // (at most 20 metres of depth per metre across: 3 deg off the light)
    float wide = 2.2 * clamp(0.25 / NoL, 1.0, 3.0);   // a grazing sun stretches a texel over the skin: a wider disc, or its glint shows the map's steps
    for (int j = 0; j < 16; j++) { float a = float(j) * 2.39996, q = sqrt((float(j) + 0.5) / 16.0) * wide / uShadowRes; vec2 o = vec2(cos(a), sin(a)) * q; s += acTap(i, vec3(c.xy + o, c.z - deep * (0.5 + fract(float(j) * 0.618034)) + dot(g, o))); }
    s /= 16.0; return (i == 2 ? mix(s, 1.0, smoothstep(uShadowSplits.z * 0.8, uShadowSplits.z, dist)) : s) * smoothstep(0.02, 0.16, NoL); }   // (the last 9 deg fade out: a map cannot say what a sun along the skin reaches)
  return 1.0; }
// Polished metal (an inlet lip, a spinner, an exhaust stack) does not ask the shadow map whether the spot of pavement it mirrors lies in the aircraft's shadow: on so tight a curve
// the answer for one ray was a black thorn in the corner of the metal. It mirrors the whole apron at once, or the body beside it, and takes the apron's mean (main sets acMirror)
bool acMirror = false;
vec3 acPave(float sun, float sky){ return AC_PAVE * (uSunColor * max(uSunDir.y, 0.0) * sun / PI + uSkyUp * sky); }
// share of the sky that reaches the ground close under the aircraft: half at a hand's breadth, all from 4 m on [inf]
float acUnder(float h){ return 0.5 + 0.5 * smoothstep(0.2, 4.0, h); }
bool acLow(vec3 wp){ return uGroundRef > -1000.0 && wp.y - uGroundRef < 15.0; }
vec3 acEnv(vec3 wp, vec3 R, float r){ float lod = max(r * 7.0, uEnvLod0); if (uEnvSphere > 0.5) return skyEnv(R, lod);
  if (R.y >= 0.0 && r < 0.02) return skyEnv(R, lod);
  // the horizon as sharp as the surface is smooth (it was one 14-deg ramp for every roughness: no gloss coat mirrored a horizon)
  float w = mix(0.03, 0.25, clamp(r * 1.6, 0.0, 1.0)), k = smoothstep(w * 0.35, -w, R.y);
  vec3 e = skyEnv(R.y < 0.0 ? vec3(R.x, -R.y * 0.3, R.z) : R, lod); if (k <= 0.0) return e;
  float sun = 1.0, sky = 1.0; if (acLow(wp)) { float t = (wp.y - uGroundRef) / max(-R.y, 0.02); if (t < 14.0) {   // farther away the coat's own blur and the small angle leave nothing of it
      // (and as the aircraft climbs it fades: from 7 m the sun's own penumbra and the waviness of the paint leave a mirrored shadow without a shape [inf], and what was drawn were smudges)
      float far = max(smoothstep(5.0, 14.0, t), smoothstep(2.5, 7.0, wp.y - uGroundRef)); sun = mix(0.75, 1.0, far); sky = acUnder(t);
      if (!acMirror && far < 1.0) sun = mix(acSunMirrored(vec3(wp.x + R.x * t, uGroundRef + 0.01, wp.z + R.z * t), 0.02 + 0.5 * r * r * t + 0.015 * t), 1.0, far); } }
  return mix(e, acPave(sun, sky), k); }
uniform vec3 uAmbSH[9];   // studio (uEnvSphere 1): E(N) / pi on [1, x, y, z, xy, yz, 3z^2 - 1, xz, x^2 - y^2], fitted to the room (dev/studio.js)
vec3 acSky(vec3 N){ if (uEnvSphere > 0.5) return max(uAmbSH[0] + uAmbSH[1] * N.x + uAmbSH[2] * N.y + uAmbSH[3] * N.z + uAmbSH[4] * N.x * N.y
    + uAmbSH[5] * N.y * N.z + uAmbSH[6] * (3.0 * N.z * N.z - 1.0) + uAmbSH[7] * N.x * N.z + uAmbSH[8] * (N.x * N.x - N.y * N.y), vec3(0.0));
  return mix(acPave(1.0, 1.0), mix(uSkyHorizon, uSkyUp, clamp(N.y, 0.0, 1.0)), 0.5 + 0.5 * N.y); }
// ... with the aircraft's own shadow on the ground it faces: five patches of it around the foot of the point, each as wide as the point is high (a point
// lookup would throw the shadow's edge on the skin like a slide), and none of it left where the ground is far enough for acLow to end
vec3 acSkyAt(vec3 wp, vec3 N){ if (uEnvSphere > 0.5 || !acLow(wp) || N.y > 0.96) return acSky(N);
  float h = max(wp.y - uGroundRef, 0.02), q = h * 0.9, r = 0.1 + 0.55 * h; vec3 c = vec3(wp.x, uGroundRef + 0.01, wp.z) + vec3(N.x, 0.0, N.z) * h * 0.9;
  float sun = 0.32 * acSunAt(c, r, 16) + 0.17 * (acSunAt(c + vec3(q, 0.0, q), r, 11) + acSunAt(c + vec3(-q, 0.0, q), r, 11) + acSunAt(c + vec3(q, 0.0, -q), r, 11) + acSunAt(c + vec3(-q, 0.0, -q), r, 11));
  sun = mix(sun, 1.0, smoothstep(4.0, 14.5, h));
  return mix(acPave(sun, acUnder(h)), mix(uSkyHorizon, uSkyUp, clamp(N.y, 0.0, 1.0)), 0.5 + 0.5 * N.y); }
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
// OD5 (docs/phase3_models.md 16.2): the vertex form of the detailed models - 20 bytes a vertex (AcMesh below; 64 before) - and their material table: a
// vertex carries the row of its material, the fragment shader reads the factors from the RGBA32F texture uMat (3 texels a row, materialTexels()):
//   (base colour, alpha) (roughness, metallic, material id, specular factor) (clear coat, its roughness, image-light scale, dielectric F0)
export const AC_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in uint aCol;   // position, octahedral normal, ambient (visibility, window light), material row
uniform mat4 uModel; uniform mat4 uPrevModel;
out vec3 vWP; centroid out vec3 vN; centroid out vec2 vAO; flat out int vMat; flat out vec3 vUp;   // vUp: the aircraft's up. centroid: at the edge of a thin triangle the pixel centre lies outside it, and an extrapolated normal sparkles
#ifdef AC_INST
// one draw for all aircraft of a type at one level (js/aircraft/fleet.js FleetBatch): aCol = material row + 256 x group; iInst = (row of uPose, fade of the level). uPose, a row an aircraft: texel 0 alpha, ground
// height, first row of the livery's layout and palette in uMat; then 7 texels a group: 3 rows of its matrix, 3 of the last frame's, (ambient opening, alpha of the group, 0, 0). A hidden group has zeros: no area
layout(location=4) in vec2 iInst; uniform sampler2D uPose; uniform sampler2D uMat; uniform float uDepthStep;   // uDepthStep: 3 steps of the depth buffer at distance 1 (x distance squared)
flat out vec4 vInst; flat out ivec2 vLiv; out vec4 vLP; flat out vec3 vFwd;   // vFwd: the aircraft's nose
void main(){
  int row = int(iInst.x + 0.5), at = 1 + 7 * int(aCol >> 8u), mr = int(aCol & 255u);
  vec4 h = texelFetch(uPose, ivec2(0, row), 0), g = texelFetch(uPose, ivec2(at + 6, row), 0), p = vec4(aPos, 1.0), r0 = texelFetch(uPose, ivec2(at, row), 0), r1 = texelFetch(uPose, ivec2(at + 1, row), 0), r2 = texelFetch(uPose, ivec2(at + 2, row), 0);
  vec3 wp = vec3(dot(r0, p), dot(r1, p), dot(r2, p)), pp = vec3(dot(texelFetch(uPose, ivec2(at + 3, row), 0), p), dot(texelFetch(uPose, ivec2(at + 4, row), 0), p), dot(texelFetch(uPose, ivec2(at + 5, row), 0), p));
  vec3 n = vec3(aNrm, 1.0 - abs(aNrm.x) - abs(aNrm.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
#ifndef SHADOW_PASS
  // rivet strips lie 0.3 mm over the skin, less than the depth buffer can tell from some 30 m on: they come toward the camera by what it can
  int id = int(texelFetch(uMat, ivec2(1, mr), 0).z + 0.5); if (id == 32 || id == 36) { vec3 v = uCamPos - wp; float d = max(length(v), 0.05), q = max(0.0003, uDepthStep * d * d); v *= q / d; wp += v; pp += v; }
#endif
  vWP = wp; vN = normalize(vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)) + vec3(0.0, 1e-20, 0.0)); vAO = aUV; vMat = mr; vLP = vec4(aPos, aUV.y); vInst = vec4(h.x * g.y, iInst.y, h.y, g.x); vLiv = ivec2(h.zw + 0.5); vUp = vec3(r0.y, r1.y, r2.y); vFwd = vec3(r0.x, r1.x, r2.x);
  emitClip(wp, pp);
}
#else
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0);
  vec3 n = vec3(aNrm, 1.0 - abs(aNrm.x) - abs(aNrm.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  vWP = wp.xyz; vN = normalize(mat3(uModel) * n); vAO = aUV; vMat = int(aCol); vUp = uModel[1].xyz;
  emitClip(wp.xyz, (uPrevModel * vec4(aPos, 1.0)).xyz);
}
#endif
`;
// Panel lines, pin-stripes and door seals ('acline'; round 1 of the OD5 review, docs/phase3_models.md 16.9). A 3.4 mm line is a third of a pixel from 24 m: as part of the skin it hit a
// sample here and there and broke into dots that ran along it from frame to frame. The packers take these strips out of the skin (glbpack.mjs lines; glb.js lineData) and the
// program draws each one on it as what a pixel sees of it: the line's profile averaged over LINE_PX pixels. The vertex shader widens the strip by that much, along the
// skin and measured on the screen; the fragment shader (ACOBJ_FS, AC_LINE) blends the line's own shading in by the averaged coverage, so a wide line has a clean edge
// and a thin one is a faint, whole and steady one. The strip is pulled a little toward the camera: a widened one must not dip into a curved skin, and a seal lies 2.4 mm down its gap.
export const LINE_PX = 1.35;
export const AC_LINE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in uint aCol; layout(location=4) in vec3 aAcross; layout(location=5) in float aWidth;
uniform mat4 uModel; uniform mat4 uPrevModel; uniform float uPxScale;   // uPxScale: size of a pixel at distance 1
out vec3 vWP; centroid out vec3 vN; centroid out vec2 vAO; flat out int vMat; out vec4 vLine;   // vLine: distance from the centre line, half the filter, half the width (m), fade
#ifdef AC_LIVERY
out vec4 vLP;
#endif
void main(){
#ifdef AC_LIVERY
  vLP = vec4(aPos, 0.0);
#endif
  vec4 wp = uModel * vec4(aPos, 1.0);
  vec3 n = vec3(aNrm, 1.0 - abs(aNrm.x) - abs(aNrm.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  vN = normalize(mat3(uModel) * n); vAO = aUV; vMat = int(aCol);
  vec3 a = mat3(uModel) * aAcross, v = uCamPos - wp.xyz; float d = max(length(v), 0.05); v /= d; a /= max(length(a), 1e-6);
  // the share of a length across the line that shows beside it: the skin's foreshortening over that of the line itself (a ring seam seen along the body is thin on the screen
  // although a length across it still runs far - along the line)
  vec3 t = cross(vN, a); float nv = dot(vN, v), k = clamp(abs(nv) / max(length(t - v * dot(t, v)), 1e-3), 0.06, 1.0);
  float f = 0.5 * LINE_PX * uPxScale * d / k, w = 0.5 * abs(aWidth), side = aWidth > 0.0 ? 1.0 : 0.0;
  vec3 q = wp.xyz + a * f * side + v * (0.0004 + 0.0046 * smoothstep(0.25, 0.7, f / (2.0 * w)) + 0.35 * f);
  vLine = vec4(side * (w + f), f, w, smoothstep(0.03, 0.14, nv));   // gone where the skin turns away (its far side must not show through the pull)
  vWP = q; emitClip(q, (uPrevModel * vec4(aPos, 1.0)).xyz + (q - wp.xyz));
}`.replace('LINE_PX *', LINE_PX.toFixed(2) + ' *');
export const GLASS_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <acbrdf>
in vec3 vWP; centroid in vec3 vN; centroid in vec2 vAO; flat in int vMat;
uniform sampler2D uMat;   // the model's material table (AC_VS note)
uniform vec2 uRange;      // view-depth range of this pass (renderer curRange), as the cloud shader
uniform float uAlpha;     // item fade (render item field 'alpha', set by the renderer like the obj shader's): scales the blend alpha
uniform float uVeilSun;   // glazing (mat 24): share of the direct sun in the pane's diffuse return (GLASS_VEIL_SUN); sky part always 1
uniform float uVeilSunWs;   // flight-deck windshield (mat 27; OD4 iteration 4, review G3; iteration 6, R4): the same share (GLASS_VEIL_SUN_WS)
uniform float uVeilSunSide; // flight-deck crew side windows (mat 28; OD4 iteration 6, recheck R4): the same share (GLASS_VEIL_SUN_SIDE)
uniform float uPxSize;   // size of a pixel at distance 1
#ifdef AC_FADE
uniform float uLevFade;   // the fade of this level (js/aircraft/fleet.js): the panes and the skin around them change over in the same pixels
float acBayer4(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4; int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + 0.5) / 16.0; }
#endif
void main(){
  float gRough = acGeomRough(normalize(vN)); vec3 Ng = cross(dFdx(vWP), dFdy(vWP));   // three.js r160 geometric roughness (below), before the discard
#ifdef AC_FADE
  { float b = acBayer4(gl_FragCoord.xy); if (uLevFade < 0.0 ? b <= -uLevFade : b > uLevFade) discard; }
#endif
  if (vClip.w < uRange.x || vClip.w > uRange.y) discard;
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist;
  // a clear pane inside the cabin or a lamp cover seen edge-on: the rule of ACOBJ_FS (the pane in the PC-12's flight-deck divider was a pale tick on the skin). Not the windows (24, 27, 28): their rounded edges are the outline
  int eid = int(texelFetch(uMat, ivec2(1, vMat), 0).z + 0.5); if (eid != 24 && eid != 27 && eid != 28 && abs(dot(Ng, V)) < min(uPxSize * dist / 0.16, 0.12) * length(Ng)) discard;
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  float sh = getShadow(vWP, N, dist) * cloudShadow(vWP);
  vec4 vCol = texelFetch(uMat, ivec2(0, vMat), 0), m1 = texelFetch(uMat, ivec2(1, vMat), 0), m2 = texelFetch(uMat, ivec2(2, vMat), 0);
  vec3 col; float alpha;
  {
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
    float NoV = clamp(dot(N, V), 1e-4, 1.0); float r = min(max(m1.x, 0.0525) + gRough, 1.0), a = r * r;
    float F0 = m2.w;                                                      // OD5: a pane reflects from each of its surfaces (4 % one surface; models.js look: 2 or 4 of them)
    vec2 fab = acDFG(NoV, r); float Fe = F0 * fab.x + fab.y;              // directional albedo of the specular lobe
    vec3 L = uSunDir, H = normalize(L + V); float NoL = clamp(dot(N, L), 0.0, 1.0);
    vec3 spec = acEnv(vWP, reflect(-V, N), r) * Fe
      + (F0 + (1.0 - F0) * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0)) * acVis(NoL, NoV, a) * acD(clamp(dot(N, H), 0.0, 1.0), a) * uSunColor * NoL * sh;
    float a0 = vCol.a;
    int gid = int(m1.z + 0.5); bool glz = gid == 24;     // cabin windows (iteration 3 rule: no sun in the veil)
    // flight-deck glazing (iteration 4, review G3): the windshield (27) and the crew side windows (28; iteration 6, recheck R4:
    // fitted separately - GLASS_VEIL_SUN_WS / GLASS_VEIL_SUN_SIDE)
    bool wsg = gid == 27, sdg = gid == 28;
    vec3 body = vCol.rgb * (uSunColor * NoL * sh / PI * (wsg ? uVeilSunWs : sdg ? uVeilSunSide : glz ? uVeilSun : 1.0) + acSky(N));
    alpha = clamp(Fe + (1.0 - Fe) * a0, 0.0, 1.0);
    vec3 pre = spec + body * (1.0 - Fe) * a0;
    col = min(pre / max(alpha, 1e-3), vec3(30000.0));
  }
  col = applyFog(col, vWP);
  writeOut(col, vWP, alpha * clamp(uAlpha, 0.0, 1.0));
}`;
// The blurred propeller disc ('acdisc', GLASS_VS's plain vertex layout): radial coverage, soft blade sectors, the tip band
export const DISC_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vWP; in vec3 vN; in vec4 vCol; in vec4 vExt; in vec2 vUV;
uniform vec2 uRange;      // view-depth range of this pass
uniform float uDisc;      // disc opacity scale (0..1)
uniform float uDiscAng;   // apparent blade angle (rad) of the disc sectors
uniform float uBlades;    // number of blades
uniform float uAlpha;     // item fade
void main(){
  if (vClip.w < uRange.x || vClip.w > uRange.y) discard;
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  float sh = getShadow(vWP, N, dist) * cloudShadow(vWP);
  // OD5: vCol = the blades' own colour and coverage at this radius (discGeo). A camera's 180-deg shutter at 30 frames/s turns a propeller of
  // 900-1,700 rpm by 90-170 deg while it is open, more than the 72 deg between two of five blades: an even veil with weak sectors [inf: +-25 %]
  float ph = atan(vUV.y, vUV.x) - uDiscAng, sector = 0.5 + 0.5 * cos(uBlades * ph);
  float alpha = min(1.0, vCol.a * uDisc * (uBlades > 0.5 ? mix(0.8, 1.3, sector * sector) : 1.0)); vec3 alb = vCol.rgb;   // (uBlades 0: a fan)
  vec3 col = shadePBR(alb, N, V, 0.5, 0.0, sh, 1.0, 0.6);
  writeOut(applyFog(col, vWP), vWP, alpha * clamp(uAlpha, 0.0, 1.0));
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
// OD5 (docs/phase3_models.md section 16): the paints of the newest PC-12 bring their own clear coat (KHR_materials_clearcoat 1.0 / 0.03 over a base whose
// specular factor is 0.2), so the second lobe is back - from the file, with the base dimmed by it, not added to every paint; ambT / sunT of the
// cabin are the constant shares above only for a model without baked window light (uBakedAO 0: the SF50 of 2026-11-14).
export const ACOBJ_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vWP; centroid in vec3 vN; centroid in vec2 vAO; flat in int vMat;
#ifndef AC_LINE
flat in vec3 vUp;
#endif
#ifdef AC_LINE
in vec4 vLine; uniform vec2 uRange;   // AC_LINE_VS; the view-depth range of this pass (a blended item is drawn in both)
#endif
uniform sampler2D uMat;   // the model's material table (AC_VS note)
#ifdef AC_INST
#define uAoOpen vInst.w
#else
uniform float uAoOpen;    // a gear door's (a leg's) way from its open (down) pose, in which its ambient visibility was baked, to shut and flush with the skin (1: nothing hides it)
#endif
uniform float uBakedAO;   // 1: the model carries baked ambient visibility and window light (_AO: the newest PC-12), 0: none (vAO = 1)
uniform float uNight;
uniform float uPxSize;   // size of a pixel at distance 1
uniform float uCabinAmb; // share of the sky that reaches this group's interior surfaces: 0.35 closed cabin [inf], 1 = rule off (door open)
uniform float uCabinSun; // share of the direct sun that reaches them: the glazing transmission tau of the type (closed cabin), 1 = rule off
uniform float uDeckAmb;  // flight deck (id 26, displays 22; OD4 iteration 4, review G3): share of the sky (DECK_SKY_SHARE closed, 1 = rule off)
uniform float uDeckSun;  // flight deck: share of the direct sun through the windshield / side windows (DECK_SUN_T closed, 1 = rule off)
#ifdef AC_INST
uniform float uDeckX;    // the same region along the aircraft's own axis (rest position)
#else
uniform vec4 uDeckPlane; // flight-deck region (OD4 iteration 5, review F4): dot(xyz, world pos) + w = metres forward of the deck's aft boundary
#endif
// metres aft of that boundary over which the cabin-rule surfaces go from the deck's shares to the cabin's, per type
// (js/aircraft/models.js deck.ramp; OD4 iteration 6, recheck R5: iteration 5's fixed 1 m reached the SF50's second row, whose
// front edge took ~65 % of the deck's shares - the SF50's ramp now ends before it; the PC-12 keeps 1 m, deck.rampNote) [inf]
uniform float uDeckRamp;
// uAlpha: screen-door fade of one item, the obj shader's rule (js/shaders/objects.js, fix round 1): a 4x4 ordered-dither
// threshold discards a growing share of fragments, so a re-placement fades instead of blinking (render item field 'alpha')
#ifdef AC_INST
#define uAlpha vInst.x
#else
uniform float uAlpha;
#endif
float acBayer4(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4; int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + 0.5) / 16.0; }
#include <acbrdf>
#ifdef AC_LIVERY
// The paint of a fleet aircraft (docs/phase3_fleet_design.md 3.1; rows and tiles: js/aircraft/liveries.js liveryData). The four signed distances of the zone at the rest position, then up to six bands over the
// base slot, each blended by the share of the pixel it covers: a stripe has a clean edge near by, and a pin line thinner than a pixel is a faint, whole, still line. h: half the footprint of the distance itself,
// from two more lookups one pixel to the right and up (no derivative inside a branch).
// Ids: 30 livery_plan, 34 livery_side, 35 livery_side on the shell of the cabin (its back is lining), 32 / 36 rivet strips on a side / plan skin, 31 a whole piece in one slot (m0.r), 33 panel lines
uniform sampler2DArray uLivF; in vec4 vLP;   // vLP: rest position, .w: across a rivet strip
#ifdef AC_INST
flat in ivec2 vLiv;
#else
uniform vec2 uLiv;
#define vLiv ivec2(uLiv + 0.5)
#endif
float livBand(vec4 d, vec4 h, int i, vec2 e){ float x = i == 0 ? d.x : i == 1 ? d.y : i == 2 ? d.z : d.w, w = i == 0 ? h.x : i == 1 ? h.y : i == 2 ? h.z : h.w; return clamp((min(x + w, e.y) - max(x - w, e.x)) / (2.0 * w), 0.0, 1.0); }
void livery(int zone, vec2 p, vec2 dx, vec2 dy, inout vec3 base, inout float rough, inout float metal){
  int r = vLiv.x + zone * 7; vec4 z = texelFetch(uMat, ivec2(0, r), 0), b = texelFetch(uMat, ivec2(1, r), 0);
  vec4 d = textureLod(uLivF, vec3((p - b.xy) * b.zw, z.z), 0.0), e = textureLod(uLivF, vec3((p + dx - b.xy) * b.zw, z.z), 0.0) - d, f = textureLod(uLivF, vec3((p + dy - b.xy) * b.zw, z.z), 0.0) - d, h = max(0.55 * sqrt(e * e + f * f), vec4(1e-4));
  int s = vLiv.y + int(z.x + 0.5); vec4 c = texelFetch(uMat, ivec2(0, s), 0), q = texelFetch(uMat, ivec2(1, s), 0); base = c.rgb; rough = q.x; metal = q.y;
  int n = int(z.y + 0.5); for (int k = 1; k <= n; k++) { vec4 u = texelFetch(uMat, ivec2(0, r + k), 0), v = texelFetch(uMat, ivec2(1, r + k), 0); float a = livBand(d, h, int(u.y + 0.5), u.zw); if (v.x > -0.5) a *= livBand(d, h, int(v.x + 0.5), v.yz); if (a <= 0.0) continue;
    s = vLiv.y + int(u.x + 0.5); c = texelFetch(uMat, ivec2(0, s), 0); q = texelFetch(uMat, ivec2(1, s), 0); base = mix(base, c.rgb, a); rough = mix(rough, q.x, a); metal = mix(metal, q.y, a); } }
#endif
#ifdef AC_INST
uniform vec2 uRivet;   // pitch of the rows and radius of the heads (m)
// The heads of a rivet strip: a round dome (0.7 mm high at 3.2 mm radius) every pitch along the row (s: the rest position on the row's axis), in the middle of its 8 mm (t: 0 .. 1 across). dS, dT: the screen
// derivatives of s and t (m); the normal from them as Mikkelsen 2010 ("Bump mapping unparametrized surfaces on the GPU"). Only the heads are drawn (false: no head at this pixel), what lies between them is the
// skin under the strip: the strip has a baked light and normals of its own and showed as a paler ribbon on dark paint. A head of few pixels is asked at one point a pixel, so one pixel took the whole slope of a
// dome and mirrored the dark ground: black grains on the fin from 8 to 15 m. The slope therefore goes with the size of the head, all of it from RV_HEAD pixels across, and the row is gone below 5 pixels a pitch
const float RV_HEAD = 5.0;
bool rivet(inout vec3 N, float s, float t, vec2 dS, vec2 dT, vec3 px, vec3 py, float pixel){
  float k = smoothstep(5.0, 8.0, uRivet.x / pixel) * min(1.0, 2.0 * uRivet.y / (RV_HEAD * pixel)); vec2 q = vec2((fract(s / uRivet.x) - 0.5) * uRivet.x, (t - 0.5) * 0.008) / uRivet.y; float r2 = dot(q, q); if (k <= 0.0 || r2 >= 1.0) return false;
  vec2 g = -0.9 * k * (1.0 - r2) * q, dh = g.x * dS + g.y * dT; vec3 R1 = cross(py, N), R2 = cross(N, px); float det = dot(px, R1); N = normalize(abs(det) * N - sign(det) * (dh.x * R1 + dh.y * R2)); return true; }
#endif
// OD5: what the panes let in, on top of the opacity they are drawn with: from outside by day a cabin reads dark behind its windows - tinted double
// panes, dust, the frames' shade - and the model's own viewer lights a closed cabin at 5 % of the studio (materials.js CABIN.outside) [inf: appearance]
const float AC_PANE = 0.45;
void main(){
  float gRough = acGeomRough(normalize(vN)); vec3 Ng = cross(dFdx(vWP), dFdy(vWP));   // before the discard (derivatives in uniform control flow)
#ifdef AC_LIVERY
  vec4 lpx = dFdx(vLP), lpy = dFdy(vLP);
#endif
#ifdef AC_INST
  vec3 wpx = dFdx(vWP), wpy = dFdy(vWP);
  { float b = acBayer4(gl_FragCoord.xy); if (vInst.y < 0.0 ? b <= -vInst.y : b > vInst.y) discard; if (vInst.x < 0.0 && b <= 1.0 + vInst.x) discard; }   // the fade between two levels; alpha < 0: over a stand-in that fades out in the other pixels
#endif
#ifdef AC_LINE
  // the box filter of 2 vLine.y over a line of 2 vLine.z: a trapezoid, its top at width / filter
  float cover = min(clamp((vLine.z + vLine.y - abs(vLine.x)) / (2.0 * vLine.y), 0.0, 1.0), vLine.z / vLine.y) * vLine.w * clamp(uAlpha, 0.0, 1.0);
  if (vClip.w < uRange.x || vClip.w > uRange.y || cover < 0.004) discard;
#else
  if (uAlpha < 0.999 && uAlpha >= 0.0 && acBayer4(gl_FragCoord.xy) > uAlpha) discard;
#endif
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist;
#ifdef AC_LINE
  vec3 N = normalize(vN); bool back = false;
#else
  vec3 N = normalize(vN); bool back = !gl_FrontFacing; if (back) N = -N;
#endif
  // roughness as three.js r160 (OD4 iteration 4, review G4; GLASS_FS): max(r, 0.0525) + geometric roughness, at most 1 (was
  // clamp(r, 0.03, 1))
  vec4 m0 = texelFetch(uMat, ivec2(0, vMat), 0), m1 = texelFetch(uMat, ivec2(1, vMat), 0), m2 = texelFetch(uMat, ivec2(2, vMat), 0);
  vec3 albedo = m0.rgb; int mat = int(m1.z + 0.5);
#ifndef AC_LINE
  // walls and seats of the cabin and walls of a wheel well seen edge-on (by the triangle's own plane): the rasteriser snaps its corners to 1/16 of a pixel or finer, so one that is thinner than that on the
  // screen gets a depth anywhere along its length - the bulkhead ahead of the panel stood as a tick on the nose of a passing aircraft, seats made single dark dots. Where that error
  // could reach through the skin (some 20 mm) it is not drawn; nothing of it shows. (22, the displays, are such walls too: abeam of the SF50's panel they were a pale tick on the nose)
  if ((mat == 22 || mat == 23 || mat == 26 || mat == 29) && abs(dot(Ng, V)) < min(uPxSize * dist / 0.16, 0.12) * length(Ng)) discard;
  // a well's walls are only ever seen from inside the well, through its opening in the underside: not their outer face, and nothing of them from above (0.06: a wall seen level across the rim stays). Where one lies 2-6 mm under the
  // skin (the PC-12's wing roots) it came through the wing as crawling light dots and, along its rim, as a broken line
  if (mat == 29 && (back || dot(V, vUp) > 0.06)) discard;
#endif
  float rough0 = m1.x, metal = m1.y, specF = m1.w, coat = m2.x;
#ifdef AC_LIVERY
  { bool rv = mat == 32 || mat == 36; int zone = mat == 30 || mat == 36 ? 1 : 0;
    if (mat == 31) { int s = vLiv.y + int(m0.r + 0.5); vec4 q = texelFetch(uMat, ivec2(1, s), 0); albedo = texelFetch(uMat, ivec2(0, s), 0).rgb; rough0 = q.x; metal = q.y; }
    else if (mat == 30 || (mat >= 32 && mat != 38)) { vec2 p = zone == 1 ? vec2(vLP.x, abs(vLP.z)) : vLP.xy, dx = zone == 1 ? vec2(lpx.x, lpx.z * sign(vLP.z)) : lpx.xy, dy = zone == 1 ? vec2(lpy.x, lpy.z * sign(vLP.z)) : lpy.xy;
#ifdef AC_LINE
      // a panel gap is darker than the paint beside it, whatever the paint; its zone is that of the skin it lies on (m0.a: 1 plan)
      vec3 pb = vec3(0.0); float pr, pm; if (m0.a > 0.5) { p = vec2(vLP.x, abs(vLP.z)); dx = vec2(lpx.x, lpx.z * sign(vLP.z)); dy = vec2(lpy.x, lpy.z * sign(vLP.z)); zone = 1; } livery(zone, p, dx, dy, pb, pr, pm); albedo = min(albedo, pb * 0.45);
#else
      livery(zone, p, dx, dy, albedo, rough0, metal);
#endif
    } }
#endif
#ifdef AC_INST
  if ((mat == 32 || mat == 36) && !back) { int ax = int(m0.a + 0.5);   // m0.a: the axis the row runs along, 0 station, 1 butt line, 2 height
    if (!rivet(N, ax == 0 ? vLP.x : ax == 1 ? vLP.z : vLP.y, vLP.w, ax == 0 ? vec2(lpx.x, lpy.x) : ax == 1 ? vec2(lpx.z, lpy.z) : vec2(lpx.y, lpy.y), vec2(lpx.w, lpy.w) * 0.008, wpx, wpy, uPxSize * dist)) discard; }
#endif
  acMirror = metal > 0.9 && rough0 < 0.25;
  // the inside of a painted skin is bare lining, not paint (OD5: pc12 viewer LINING: 0.2 grey, roughness 0.72). Outside the cabin too: the inner faces of flap and aileron skins, seen
  // through the hinge gaps, took a low sun like polished paint - single bright dots that sparkled along the gaps; next to no sun gets in there [inf: 0.2]
  bool skin = back && (mat == 21 || mat == 30 || mat == 31 || mat == 34);
  if (back && (mat == 25 || mat == 35 || skin)) { albedo = vec3(0.2, 0.2, 0.195); rough0 = 0.72; metal = 0.0; coat = 0.0; }
  float rough = min(max(rough0, 0.0525) + gRough, 1.0);
  vec3 emis = vec3(0.0);   // only the displays emit (id 22, below); the light lamps are sprites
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
  bool cabin = mat == 23 || (back && (mat == 25 || mat == 35)), deck = mat == 26 || mat == 22;
  float sunT = cabin ? clamp(uCabinSun, 0.0, 1.0) : 1.0, ambT = cabin ? clamp(uCabinAmb, 0.0, 1.0) : 1.0;
#ifdef AC_INST
  if (cabin) { float fd = smoothstep(-max(uDeckRamp, 1e-3), 0.0, vLP.x - uDeckX);
#else
  if (cabin) { float fd = smoothstep(-max(uDeckRamp, 1e-3), 0.0, dot(uDeckPlane.xyz, vWP) + uDeckPlane.w);
#endif
    sunT = mix(sunT, clamp(uDeckSun, 0.0, 1.0), fd); ambT = mix(ambT, clamp(uDeckAmb, 0.0, 1.0), fd); }
  if (deck) { sunT = clamp(uDeckSun, 0.0, 1.0); ambT = clamp(uDeckAmb, 0.0, 1.0); }
  if (skin) sunT *= 0.2;
  // OD5: the baked window light of the cabin (glb.js _AO channel 1: the share of a surface's hemisphere that sees out through the
  // glazing, with one bounce) replaces the constant shares: what reaches a seat is the daylight of its own windows. The windows see the
  // horizon and the ground more than the zenith [inf: half ground, half low sky]
  // (either face of a cabin surface: the linings are single sheets seen from both sides; the inside of a skin, id 25, has no baked light)
  bool inside = cabin || deck, baked = inside && uBakedAO > 0.5 && mat != 25 && mat != 35; float win = 1.0;
  if (baked) { win = uCabinAmb > 0.99 ? mix(vAO.y, 1.0, 0.4) : vAO.y * AC_PANE; ambT = 1.0; if (uCabinAmb < 0.99) sunT *= AC_PANE; }
  float ao = inside ? 1.0 : mix(vAO.x, 1.0, uAoOpen);     // the exterior's ambient visibility (OD5: baked; wells, coves, under the wing, behind the wheels)
#ifdef AC_INST
  // the second channel of an outer surface is the share of the sun that gets there: 0 on the walls inside the gaps of flaps, ailerons, elevators and rudder, narrower than what the shadow map can tell, 1 everywhere else
  // (tools/models/fleet/pack/levels.mjs gapWalls; files packed before 2026-12-23 have 1 everywhere). In a rivet strip it is the place across the strip
  if (!inside && mat != 32 && mat != 36) sunT *= vAO.y;
#endif
#ifdef AC_INST
  // seen from ahead a windshield shows the dark panel and the seats, from the side one looks through the cabin to what lies beyond: the opaque panes of the far levels that face ahead lose up to 0.9 of their colour on the
  // way from the direction m0.a (cosine to the nose; js/aircraft/fleet.js PANE_AHEAD) to straight ahead. In one colour for all directions the front of a helicopter turned pale and flat at the change from L1 to L2
  if (mat == 38) albedo *= 1.0 - 0.9 * clamp((dot(V, vFwd) - m0.a) / (1.0 - m0.a), 0.0, 1.0) * smoothstep(0.10, 0.60, dot(N, vFwd));
#endif
  // glTF metallic-roughness + KHR_materials_specular: dielectric F0 0.04 and F90 scaled by the specular factor; diffuse = base x (1 - metallic)
  vec3 f0 = mix(vec3(0.04) * specF, albedo, metal); float f90 = mix(specF, 1.0, metal); vec3 cdiff = albedo * (1.0 - metal); float a = rough * rough;
#ifdef AC_INST
  // 38: an opaque pane of the far levels L2 and L3 (glass_far). It stands for the clear pane of L1 and the cabin behind it, and that cabin takes its light through all its windows: the pane's own colour gets the light of the
  // surroundings from every side alike (half ground, half low sky, as the cabin's baked light), never the sun on the pane itself, or it is bright in the sun and black in the shade; it mirrors as panes do (m2.w)
  bool pane = mat == 38; if (pane) { f0 = vec3(m2.w); f90 = 1.0; }
#else
  const bool pane = false;
#endif
  float NoV = clamp(dot(N, V), 1e-4, 1.0);
  // sun (direct): GGX x Smith-correlated x Schlick + Lambert
  vec3 L = uSunDir, H = normalize(L + V); float NoL = clamp(dot(N, L), 0.0, 1.0), NoH = clamp(dot(N, H), 0.0, 1.0), VoH = clamp(dot(V, H), 0.0, 1.0);
  float sh = acShadow(vWP, N, dist, NoL, inside ? SH_IN : 0.0) * cloudShadow(vWP);
  float f5 = pow(1.0 - VoH, 5.0); vec3 Fs = f0 + (vec3(f90) - f0) * f5; vec3 sun = uSunColor * NoL * sh * sunT;
  vec3 direct = ((pane ? vec3(0.0) : cdiff / PI) + Fs * acVis(NoL, NoV, a) * acD(NoH, a)) * sun;
  // sky + ground (indirect): irradiance from the two view factors of a plane; specular from the env map with three's single + multiple
  // scattering split; the ambient visibility narrows the mirrored cone too (Lagarde & de Rousiers 2014, specular occlusion)
  vec3 Lamb = baked || pane ? win * 0.5 * (mix(uSkyHorizon, uSkyUp, 0.4) + acPave(1.0, 1.0)) : acSkyAt(vWP, N) * ambT * ao;
  vec2 fab = acDFG(NoV, rough); vec3 FssEss = f0 * fab.x + f90 * fab.y; float Ess = fab.x + fab.y, Ems = 1.0 - Ess;
  vec3 Favg = f0 + (1.0 - f0) * 0.047619; vec3 Fms = FssEss * Favg / (1.0 - Ems * Favg);
  vec3 Rv = reflect(-V, N); float so = clamp(pow(NoV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
  vec3 radiance = baked ? Lamb : acEnv(vWP, Rv, rough) * ambT * so * m2.z;
  vec3 indirect = radiance * FssEss + Lamb * (Fms * Ems) + Lamb * cdiff * (1.0 - (FssEss + Fms * Ems));
  vec3 col = direct + indirect;
  // OD5: the clear coat (KHR_materials_clearcoat as three.js r160 MeshPhysicalMaterial): a second dielectric lobe on top (F0 0.04), the
  // base dimmed by what the coat reflects
  if (coat > 0.0) { float rc = min(max(m2.y, 0.0525) + gRough, 1.0), ac = rc * rc; vec2 fc = acDFG(NoV, rc);
    vec3 cs = sun * (0.04 + 0.96 * f5) * acVis(NoL, NoV, ac) * acD(NoH, ac);
    float sc = clamp(pow(NoV + ao, exp2(-16.0 * rc - 1.0)) - 1.0 + ao, 0.0, 1.0);
    cs += (baked ? Lamb : acEnv(vWP, Rv, rc) * ambT * sc * m2.z) * (0.04 * fc.x + fc.y);
    col = col * (1.0 - coat * (0.04 + 0.96 * pow(1.0 - NoV, 5.0))) + cs * coat; }
#ifdef AC_INST
  // the displays of the library types carry no picture, and one looks at them from close by through the side windows: lit up for the night as below they were evenly pale panes, the brightest thing of the aircraft after
  // its lamps. A faint glow, the same day and night, says that there is a display [inf]
  if (mat == 22) emis += albedo * 2.0 + vec3(0.010, 0.018, 0.028);
#else
  if (mat == 22) emis += albedo * 2.0 + vec3(0.04, 0.07, 0.11) * (1.0 + 5.0 * uNight);
#endif
  col = applyFog(col + emis, vWP);
#ifdef AC_LINE
  writeOut(min(col, vec3(30000.0)), vWP, cover);
#else
  writeOut(min(col, vec3(30000.0)), vWP, 1.0); oAux.a = 2.0;   // marks the pixel for the speck filter (js/shaders/post.js SPECK_FS)
#endif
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
  if (!R.progs.acglass) R.addProgram('acglass', AC_VS, GLASS_FS);
  if (!R.progs.acdisc) R.addProgram('acdisc', GLASS_VS, DISC_FS);
  if (!R.progs.acobj) {
    R.addProgram('acobj', AC_VS, ACOBJ_FS);
    try { R.progs.acobj.shadow = new Program(AC_VS, ACOBJ_SHADOW_FS, { SHADOW_PASS: 1 }); R.progs.acobj.fadeShadow = true; }
    catch (e) { R.progs.acobj.fadeShadow = false; }   // keep the renderer's plain shadow program (items then switch at alpha 0.5)
  }
  if (!R.progs.acline) R.addProgram('acline', AC_LINE_VS, ACOBJ_FS, { AC_LINE: 1 });
  return !!(R.progs.acglass && R.progs.acobj && R.progs.acdisc && R.progs.acline);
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
// ---------------------------------------------------------------- GPU form (OD5; AC_VS)
/** The material table of a model: 3 RGBA32F texels a row (AC_VS note), one row per entry of AircraftModel.materials. */
export function materialTexels(materials) {
  const o = new Float32Array(materials.length * 12);
  materials.forEach((m, i) => o.set([m.base[0], m.base[1], m.base[2], m.base[3], m.rough, m.metal, m.matId, m.spec ?? 1, m.cc || 0, m.ccRough || 0, m.env ?? 1, m.f0 ?? 0.04], i * 12)); return o;
}
/** A GeoData (js/aircraft/glb.js) interleaved to 20 bytes a vertex: float32 x 3 position, int16 x 2 octahedral normal, uint8 x 2 ambient, uint16 material row. */
export function interleave(d) {
  const n = d.pos.length / 3, B = new ArrayBuffer(n * 20), F = new Float32Array(B), I = new Int16Array(B), U = new Uint8Array(B), H = new Uint16Array(B);
  for (let i = 0; i < n; i++) { F[i * 5] = d.pos[i * 3]; F[i * 5 + 1] = d.pos[i * 3 + 1]; F[i * 5 + 2] = d.pos[i * 3 + 2];
    const [u, v] = octEncode(d.nrm[i * 3], d.nrm[i * 3 + 1], d.nrm[i * 3 + 2]); I[i * 10 + 6] = Math.round(u * 32767); I[i * 10 + 7] = Math.round(v * 32767); U[i * 20 + 16] = d.ao[i * 2]; U[i * 20 + 17] = d.ao[i * 2 + 1]; H[i * 10 + 9] = d.mat[i]; }
  return B;
}
export class AcMesh {
  constructor(d) {
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.bufs = [gl.createBuffer(), gl.createBuffer()];
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, interleave(d), gl.STATIC_DRAW);
    for (const k of [0, 1, 2, 3]) gl.enableVertexAttribArray(k);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 2, gl.SHORT, true, 20, 12); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, true, 20, 16); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, 20, 18);
    const small = d.pos.length / 3 < 65536; this.type = small ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufs[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, small ? Uint16Array.from(d.idx) : d.idx, gl.STATIC_DRAW);
    this.count = d.idx.length; this.bbox = d.bbox; gl.bindVertexArray(null);
  }
  draw() { gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, this.type, 0); }
  dispose() { for (const b of this.bufs) gl.deleteBuffer(b); gl.deleteVertexArray(this.vao); this.bufs = []; }
}
/** The lines of a group (js/aircraft/glb.js lineData; AC_LINE_VS): 36 bytes a vertex. */
export class LineMesh {
  constructor(d) {
    const n = d.wid.length, B = new ArrayBuffer(n * 36), F = new Float32Array(B), I = new Int16Array(B), U = new Uint8Array(B), H = new Uint16Array(B);
    for (let i = 0; i < n; i++) { F.set([d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]], i * 9); const [u, v] = octEncode(d.nrm[i * 3], d.nrm[i * 3 + 1], d.nrm[i * 3 + 2]); I[i * 18 + 6] = Math.round(u * 32767); I[i * 18 + 7] = Math.round(v * 32767); U[i * 36 + 16] = d.ao[i * 2]; U[i * 36 + 17] = 255; H[i * 18 + 9] = d.mat[i]; F.set([d.across[i * 3], d.across[i * 3 + 1], d.across[i * 3 + 2], d.wid[i]], i * 9 + 5); }
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.bufs = [gl.createBuffer(), gl.createBuffer()]; gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, B, gl.STATIC_DRAW);
    for (const k of [0, 1, 2, 3, 4, 5]) gl.enableVertexAttribArray(k);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(1, 2, gl.SHORT, true, 36, 12); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, true, 36, 16); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, 36, 18); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 36, 20); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 36, 32);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufs[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.idx, gl.STATIC_DRAW); this.count = d.idx.length; gl.bindVertexArray(null);
  }
  draw() { gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0); }
  dispose() { for (const b of this.bufs) gl.deleteBuffer(b); gl.deleteVertexArray(this.vao); this.bufs = []; }
}
// Levels of detail (OD5). A model file may carry a far level (the same surfaces within FAR_ERR metres) and a shadow level (tools/models/pc12/
// import_pc12.mjs FAR / SHADOW). The far level is drawn where FAR_ERR is under FAR_PX of a pixel at the aircraft's nearest point, with FAR_HYST
// between the two directions of the switch; the shadow maps always draw the shadow level (its error is under half a shadow-map texel).
export const GEAR_STOWED_AO = 0.75;   // see doorShut
export const EDGE_ON = [0.5, 0];   // items(): slope-scaled depth offset of the opaque levels
export const LINE_FAR = 220;   // m
export const FAR_ERR = 0.0015, FAR_PX = 0.06, FAR_HYST = 1.12;
const RES = new WeakMap();
export function resources(model) {
  let r = RES.get(model); if (r) return r;
  const kin = new Kinematics(model); const spin = kin.movers.find(i => model.parts[i].pivot.kind === 'spin'), prop = spin != null ? turningDisc(model, kin, spin) : null;
  // the rotor mover of any kind of rotor (propeller with blade movers, or a fan without them: SF50) - motion vectors use it
  r = { kin, prop, spin: spin != null ? spin : -1, gpu: null, glassProg: false };
  RES.set(model, r); return r;
}
/** The disc of one 'spin' (or a helicopter's 'rotor') mover, or null: { spin, blades, R, hub, centre, axis, n, fan, rings, rpm, disc }. own: the blades as geometry, where they are one part with their hub (tail rotor). */
export function turningDisc(model, kin, spin, own = null) {
  const P = model.parts; let prop = null;
  // propeller: a 'spin' mover with 'pitch' blade movers below it -> a disc (blade tip radius, hub radius, plane); a fan: a 'spin' mover whose blades are a group
  // of their own (`show` slow, the SF50's packer) -> the same disc without blade sectors: at 400 turns a second nothing of the 20 blades is left in a frame
  {
    const blades = kin.movers.filter(i => (P[i].pivot.kind === 'pitch' || P[i].pivot.kind === 'blade_flap') && kin.up[i] === spin), fan = !blades.length && (own ? P[spin].pivot.kind === 'spin' && (P[spin].pivot.blades || 20) > 8 : model.groups.some(g => g.mover === spin && g.show === 'slow'));
    if (blades.length || fan || own) {
      const o = P[spin].pivot.origin, a = P[spin].pivot.axis; let R = 0, along = 0, n = 0;
      const polar = (p, i) => { const d = [p[i] - o[0], p[i + 1] - o[1], p[i + 2] - o[2]], t = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; return [Math.hypot(d[0] - a[0] * t, d[1] - a[1] * t, d[2] - a[2] * t), t]; };
      const bg = own ? own.map(opaque => ({ opaque })) : model.groups.filter(g => (fan ? g.mover === spin && g.show === 'slow' : blades.includes(g.mover)) && g.opaque); for (const g of bg) { const p = g.opaque.pos; for (let i = 0; i < p.length; i += 3) { const [r, t] = polar(p, i); if (r > R) R = r; along += t; n++; } }
      // OD5: what the turning blades cover at each radius (their area seen along the axis / the ring's area) and their colour there: the disc's rings
      const NB = DISC_RINGS, area = new Float64Array(NB), cr = new Float64Array(NB * 3);
      for (const g of bg) { const d = g.opaque, p = d.pos; for (let t = 0; t < d.idx.length; t += 3) { const [i, j, k] = [d.idx[t] * 3, d.idx[t + 1] * 3, d.idx[t + 2] * 3], u = [p[j] - p[i], p[j + 1] - p[i + 1], p[j + 2] - p[i + 2]], v = [p[k] - p[i], p[k + 1] - p[i + 1], p[k + 2] - p[i + 2]];
        const A = Math.abs((u[1] * v[2] - u[2] * v[1]) * a[0] + (u[2] * v[0] - u[0] * v[2]) * a[1] + (u[0] * v[1] - u[1] * v[0]) * a[2]) / 4;   // half: two sides
        const q = Math.min(NB - 1, Math.floor((polar(p, i)[0] + polar(p, j)[0] + polar(p, k)[0]) / 3 / R * NB)), c = model.materials[d.mat[d.idx[t]]].base, ao = fan && d.ao ? (d.ao[d.idx[t] * 2] + d.ao[d.idx[t + 1] * 2] + d.ao[d.idx[t + 2] * 2]) / 765 : 1; area[q] += A; for (let e = 0; e < 3; e++) cr[q * 3 + e] += c[e] * ao * A; } }   // (the fan stands in its duct: what little light its blades get)
      for (let k = 0; k < 4; k++) { const A0 = area.slice(), C0 = cr.slice(); for (let q = 1; q < NB - 3; q++) { area[q] = (A0[q - 1] + 2 * A0[q] + A0[q + 1]) / 4; for (let e = 0; e < 3; e++) cr[q * 3 + e] = (C0[(q - 1) * 3 + e] + 2 * C0[q * 3 + e] + C0[(q + 1) * 3 + e]) / 4; } }   // (the bins are as coarse as the triangles)
      const rings = Array.from({ length: NB }, (_, q) => ({ cover: Math.min(1, area[q] / (Math.PI * R * R * ((q + 1) ** 2 - q * q) / (NB * NB))), col: [0, 1, 2].map(e => (area[q] ? cr[q * 3 + e] / area[q] : 0)) }));
      let hub = 0; const sg = own ? null : model.groups.find(g => g.mover === spin && !g.show);
      if (sg && sg.opaque) { const p = sg.opaque.pos; for (let i = 0; i < p.length; i += 3) { const d = [p[i] - o[0], p[i + 1] - o[1], p[i + 2] - o[2]]; const t = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; hub = Math.max(hub, Math.hypot(d[0] - a[0] * t, d[1] - a[1] * t, d[2] - a[2] * t)); } }
      prop = { spin, blades, R, hub: Math.min(0.6, hub / R), centre: [o[0] + a[0] * along / n, o[1] + a[1] * along / n, o[2] + a[2] * along / n], axis: a, n: own ? P[spin].pivot.blades || 2 : blades.length, fan, rings, rpm: P[spin].pivot.rpm || null };
      prop.disc = discGeo(prop);
    }
  }
  return prop;
}
const DISC_RINGS = 40;
function discGeo(pr) {   // flat annulus in the prop plane; uv = (cos, sin) x r / R in the disc's own basis
  const a = pr.axis, t1 = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [a[1] * t1[2] - a[2] * t1[1], a[2] * t1[0] - a[0] * t1[2], a[0] * t1[1] - a[1] * t1[0]]; const lu = Math.hypot(...u); u = u.map(v => v / lu);
  const w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
  const S = 96, NB = pr.rings.length, q0 = Math.max(0, Math.floor(pr.hub * 0.95 * NB)), rings = [], pos = [], nrm = [], col = [], ext = [], uv = [], idx = [];   // one ring of vertices per radius bin centre, + the rim
  for (let q = q0; q < NB; q++) rings.push([q === q0 ? pr.hub * 0.95 : (q + 0.5) / NB, pr.rings[q]]); rings.push([1, { ...pr.rings[NB - 1], cover: 0 }]);
  for (let j = 0; j < rings.length; j++) for (let i = 0; i <= S; i++) {
    const f = i / S * Math.PI * 2, c = Math.cos(f), s = Math.sin(f), x = rings[j][0], r = x * pr.R, g = rings[j][1];
    pos.push(pr.centre[0] + (u[0] * c + w[0] * s) * r, pr.centre[1] + (u[1] * c + w[1] * s) * r, pr.centre[2] + (u[2] * c + w[2] * s) * r);
    nrm.push(a[0], a[1], a[2]); col.push(g.col[0], g.col[1], g.col[2], g.cover); ext.push(0.5, 0, 0, 0); uv.push(c * x, s * x);
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < S; i++) { const p = j * (S + 1) + i, q = p + S + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  const P = new Float32Array(pos); const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], P[i + k]); bb[k + 3] = Math.max(bb[k + 3], P[i + k]); }
  return { pos: P, nrm: new Float32Array(nrm), col: new Float32Array(col), extra: new Float32Array(ext), uv: new Float32Array(uv), idx: new Uint32Array(idx), bbox: bb };
}
export function gpu(res, model, ac) {   // ac: the aircraft programs are installed (AcMesh + material table); else plain meshes of the near level for the obj program
  if (res.gpu) return res.gpu;
  const mk = (d) => (!d ? null : ac ? new AcMesh(d) : new Mesh({ pos: d.pos, nrm: d.nrm, uv: d.uv, col: d.col, extra: d.extra, idx: d.idx, bbox: d.bbox }));
  res.gpu = { groups: model.groups.map(g => ({ key: g.key, mover: g.mover, show: g.show || null, opaque: mk(g.opaque), glass: mk(g.glass),
      far: ac && g.far ? { opaque: mk(g.far.opaque), glass: mk(g.far.glass) } : null, shadow: ac && g.shadow ? mk(g.shadow.opaque) : null, lines: ac && g.lines ? new LineMesh(g.lines) : null })), hasFar: ac && model.groups.some(g => g.far), hasShadow: ac && model.groups.some(g => g.shadow),
    mat: ac ? texture(3, model.materials.length, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, data: materialTexels(model.materials), nearest: true }) : null,
    disc: res.prop ? new Mesh(res.prop.disc) : null };
  // the vertex / index arrays are on the GPU now: a model loaded by js/aircraft/models.js loadModel with keepCpu false (the
  // app) drops its CPU copies; a model passed in directly (tests, tools) or loaded with keepCpu true (dev viewer) keeps them.
  // Kinematics, lights, bbox and the prop disc do not need them.
  if (model.keepCpu === false) for (const g of model.groups) { for (const k of ['opaque', 'glass']) if (g[k]) g[k] = { bbox: g[k].bbox, released: true }; g.far = g.shadow = g.lines = null; }
  return res.gpu;
}

// ---------------------------------------------------------------- drawable
// fields copied to the GaAircraft placeholder every frame while the model loads (or after it failed): every field
// js/live/aircraft.js sets on a drawable (fix round 1: 'alpha' was missing, so a loading aircraft blinked)
// (OD4, 2026-11-14: + 'groundRef', which js/live/aircraft.js now sets on every drawable - Phase 3b wiring; the placeholder ignores it)
// OD4 iteration 6: margin (m) added to the half diagonal of the model's rest bbox for the bounding sphere of the lens test
// (lampWorld): extended Fowler flaps, the prop disc and gear in transit stay inside it [inf]
export const LAMPVIS_BS_MARGIN = 0.5;
// R-001: the tables of a type may come while its lamps are drawn (js/aircraft/models.js loadModel tables: false). s, for the change of a lamp from the depth test alone to its table [inf]
export const TABLE_S = 1;
// OD4 iteration 6 (recheck R5): the deck-light ramp of a type whose registry entry gives no deck.ramp (iteration 5's value)
export const DECK_RAMP_DEFAULT = 1.0;
// (fleet: + rotorOff, engines, spoiler, flapRate; the placeholder ignores them too)
export const SYNC_KEYS = ['pos', 'fwd', 'pitch', 'roll', 'gear', 'rotor', 'lightsOn', 'selected', 'visible', 'alpha', 'groundRef', 'rotorOff', 'engines', 'spoiler', 'flapRate'];
export class DetailedAircraft {
  constructor(T, { model = null, R = null, id = null, colour = null, lodDist = 8000, shadowDist = 2500, propBlur = true } = {}) {
    this.T = T; this.id = id; this.colour = colour; this.lodDist = lodDist; this.shadowDist = shadowDist; this.R = R; this.propBlur = propBlur;
    this.pos = [0, 0, 0]; this.fwd = [0, 0, -1]; this.pitch = 0; this.roll = 0; this.gear = 1; this.rotor = 0; this.rotorAng = 0; this.discAng = 0;
    this.visible = true; this.alpha = 1; this.selected = false; this.lightsOn = { nav: false, beacon: false, strobe: false, landing: false, taxi: false };
    this.seed = Math.random() * 10; this._v = 0; this._at = null; this.model = m4.ident(); this.prevModel = null;
    this.spoiler = 0; this.flapRate = FLAP_RATE; this.whl = {}; this.wheels = null;   // ground spoilers 0..1 (js/live/aircraft.js); flap speed of the type (deg/s); wheels: way rolled, angles per wheel part (step)
    this.flaps = 0; this.flapsTarget = 0; this.groundRef = null;   // groundRef: ground y under the aircraft (contact AO; null = off)
    this.ctl = { roll: 0, pitch: 0, yaw: 0, stabTrim: 0, ailTrim: 0, rudTrim: 0, bladePitch: 0 }; this.ctlTarget = { ...this.ctl }; this.doors = {};
    this.placeholder = T ? new GaAircraft(T, { id, colour, lodDist, shadowDist }) : null;
    this.m = null; this.res = null; this.loaded = false; this.error = null; this._pose = null; this._prev = new Map(); this._cur = new Map();
    this.glassProg = installAircraftPrograms(R);
    const bind = (mdl) => { if (!mdl) throw new Error('no model'); this.m = mdl; this.res = resources(mdl); this.loaded = true; return this; };
    this.ready = (model && model.value ? new Promise((ok) => ok(bind(model.value))) : Promise.resolve(model).then(bind))
      .catch((e) => { this.error = String(e && e.message || e); return this; });
  }
  get info() { const m = this.m; return m ? { name: m.name, tris: m.stats.tris, parts: m.stats.parts, movers: this.res.kin.movers.length, bbox: m.bbox, contacts: m.contacts, wheelbase: m.wheelbase, track: m.track, prop: this.res.prop && !this.res.prop.fan ? { R: this.res.prop.R, rpm: this.res.prop.rpm } : null } : null; }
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
    const fanApparent = this.res && !(this.res.prop && !this.res.prop.fan) && Math.abs(this.rotor) > PROP_BLUR[1];
    // OD5: free elevators hang trailing edge down on the ground until the air holds them up (registry `elevatorDroop`: the share of the down travel, js/aircraft/
    // models.js); gone at 30 m/s and in the air [inf: the speeds]
    const dr = this.m && this.m.elevatorDroop, low = this.groundRef == null || this.pos[1] - this.groundRef < 0.03, sp = Math.min(1, Math.max(0, (this._v - 12) / 18));
    const droop = dr && low ? dr * (1 - sp * sp * (3 - 2 * sp)) * (1 - Math.min(1, Math.abs(this.ctl.pitch))) : 0;
    return { ...DEFAULT_STATE, gear: this.gear, flaps: this.flaps, rotorAng: fanApparent ? this.discAng : this.rotorAng, ...this.ctl, pitch: this.ctl.pitch - droop, doors: this.doors, spoiler: this.spoiler, wheels: this.wheels };
  }
  step(dt) {
    // ground speed (for the elevators' droop), from the drawn position; a re-placement (over 100 m/s) is not a speed
    if (dt > 0 && this.loaded) this.rollWheels(dt);
    if (dt > 0) { const q = this._at, v = q ? Math.hypot(this.pos[0] - q[0], this.pos[2] - q[2]) / dt : 0; if (v < 100) this._v += (v - this._v) * Math.min(1, dt * 4); this._at = [this.pos[0], this.pos[1], this.pos[2]]; }
    this.rotorAng = (this.rotorAng + this.rotor * dt) % (Math.PI * 2);
    // apparent disc-sector rate: a slow drift (stroboscopic look of a video camera) [inf]
    this.discAng = (this.discAng + Math.sign(this.rotor) * Math.min(Math.abs(this.rotor), 2.5) * dt) % (Math.PI * 2);
    const d = this.flapsTarget - this.flaps, st = this.flapRate * dt; this.flaps = Math.abs(d) <= st ? this.flapsTarget : this.flaps + Math.sign(d) * st;
    const k = 1 - Math.exp(-CONTROL_LAG * dt);
    for (const key of ['roll', 'pitch', 'yaw']) this.ctl[key] += (this.ctlTarget[key] - this.ctl[key]) * k;
    for (const key of ['stabTrim', 'ailTrim', 'rudTrim', 'bladePitch']) { const e = this.ctlTarget[key] - this.ctl[key], s = (key === 'bladePitch' ? 35 : key === 'stabTrim' ? 1.2 : 6) * dt; this.ctl[key] = Math.abs(e) <= s ? this.ctlTarget[key] : this.ctl[key] + Math.sign(e) * s; }
    if (this.placeholder) this.placeholder.step(dt);
    for (const k in this._bare) { const L = this.m.lights[k]; if (L && L.occ && L.occ.visRun && (this._bare[k] += dt / TABLE_S) >= 1) delete this._bare[k]; }   // (lampShare)
  }
  // Wheels (parts with a pivot of kind 'wheel'): on the ground they turn by the way the drawn aircraft makes along its own axis (no slip), in the air they run on (js/aircraft/parts_kin.js wheelStep); a jump of over 12 m
  // in one step is a re-placement, not a way. The angle drawn is the true one while a picture can show it, above that a slow apparent one (wheelAngle) [inf: times and the picture rule]
  rollWheels(dt) {
    const W = this.res.wheels || (this.res.wheels = this.res.kin.movers.filter(i => this.m.parts[i].pivot.kind === 'wheel').map(i => this.m.parts[i])); if (!W.length) return;
    const q = this._at, dx = q ? this.pos[0] - q[0] : 0, dz = q ? this.pos[2] - q[2] : 0, ds = dx * this.fwd[0] + dz * this.fwd[2], ground = this.groundRef == null || this.pos[1] - this.groundRef < 0.03;
    wheelStep(this.whl, { ds: Math.hypot(dx, dz) > 12 ? 0 : ds, ground, gear: this.gear }, dt); const A = {}; this._wa = this._wa || {};
    for (const p of W) { const w = this._wa[p.id] || (this._wa[p.id] = {}); w.s = this.whl.s; w.v = this.whl.v; A[p.id] = wheelAngle(w, p.pivot.r || 0.2, dt, p.pivot.strobe || 8); } this.wheels = A;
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
    const m = this.m, res = this.res, R0 = this.R; const G = gpu(res, m, !!(this.glassProg && R0)); this.model = this.basis();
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
    const wheel = (mv) => { for (let q = mv; q >= 0; q = res.kin.up[q]) if (m.parts[q].pivot.kind === 'wheel') return true; return false; };
    const spinning = (mv) => { if (this.wheels && wheel(mv)) return true; if (res.spin < 0 || w < PROP_BLUR[0]) return false; for (let q = mv; q >= 0; q = res.kin.up[q]) if (q === res.spin) return true; return false; };
    this._cur.clear();
    const R = this.R, glassOK = this.glassProg && R;
    // OD5: the far level where its error is far below a pixel (FAR_* above); the picture height and lens are those of the last frame drawn
    if (G.hasFar) { const C = R && R.curCam, px = (C && R.H ? 2 * Math.tan(C.fov / 2) / R.H : 0.0006) * Math.max(1, d - Math.hypot(b[3] - b[0], b[5] - b[2]) / 2); this._far = FAR_ERR < FAR_PX * px * (this._far ? FAR_HYST : 1); }
    const far = !!this._far && !this.forceNear;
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
    // OD5: geometry of one state only (part extras `show`, js/aircraft/glb.js groups): tyres flattened on the ground / round in the air, the open
    // blade roots of a slow propeller / their blurred band on the spinner of a fast one
    const onGround = this.groundRef == null || this.pos[1] - this.groundRef < 0.03, fast = blur >= (prop && prop.fan ? 1 : 0.5);   // (a fan's blades go when their disc is all there)
    const shown = (g) => !g.show || g.show === (g.show === 'ground' || g.show === 'air' ? (onGround ? 'ground' : 'air') : fast ? 'fast' : 'slow');
    const seqG = gearSequence(this.gear), doorShut = (mv) => { const pv = mv >= 0 && m.parts[mv].pivot; if (!pv) return 0;
      // a leg door rides on its gear part and was baked hanging under the wing: stowed, it is a piece of the lower skin again (it showed as a darker patch under the SF50's wing); the wheel beside it lies in an open well, so not all of the way
      return pv.kind === 'gear_door' ? 1 - ((pv.seq || (pv.rest ? 'down' : 'transit')) === 'down' ? seqG.doorDown : seqG.door) : pv.kind === 'gear' ? GEAR_STOWED_AO * seqG.leg : 0; };
    for (const g of G.groups) {
      if (prop && blur >= 1 && prop.blades.includes(g.mover)) continue;   // blades replaced by the disc
      const Mg = g.mover >= 0 && pose[g.mover] ? m4.mul(this.model, pose[g.mover]) : this.model;
      const prev = spinning(g.mover) ? m4.mul(prevBasis, pose[g.mover]) : (this._prev.get(g.key) || Mg); this._cur.set(g.key, Mg);
      if (!shown(g)) continue;
      // acobj uniforms are set on EVERY draw (GL keeps uniform values per program, so a value would leak to the next aircraft):
      // the selection glow and the share of the sky that reaches this group's interior surfaces (OD4; door open: rule off)
      const L = far && g.far ? g.far : g, own = !(G.hasShadow && glassOK);   // own: the drawn level casts its own shadow (a model without a shadow level)
      // polyOffset (half of the depth a facet spans per pixel; a quarter left some, one drew the lips of the flap gap dashed): the rasteriser snaps a triangle's corners to a fraction of a pixel (1/16 in SwiftShader) but
      // keeps its depth gradient, so a wall seen edge-on, thinner than that, comes out centimetres in front of where it is: the sunlit walls inside a gear door or
      // a flap cove sparkled through the skin before them, single white samples. (Only where the shadow level casts: js/renderer.js resets the shadow pass's own offset.)
      if (L.opaque) out.push({ mesh: L.opaque, prog: glassOK ? 'acobj' : 'obj', model: Mg, prevModel: prev, bbox: bb, castShadow: sh && own, noCull: true, polyOffset: own ? undefined : EDGE_ON,
        uniforms: glassOK ? { uMat: G.mat, uPxSize: R.curCam ? 2 * Math.tan(R.curCam.fov / 2) / R.H : 0.0006, uBakedAO: m.stats.baked ? 1 : 0, uAoOpen: doorShut(g.mover), uCabinAmb: anyDoorOpen ? 1 : CABIN_SKY_SHARE, uCabinSun: anyDoorOpen ? 1 : tauSun,
          uDeckAmb: anyDoorOpen ? 1 : DECK_SKY_SHARE, uDeckSun: anyDoorOpen ? 1 : DECK_SUN_T, uDeckPlane: deckPlane, uDeckRamp: deckRamp } : (this.selected ? { uEmissiveBoost: 0.15 } : undefined),
        groundRef: glassOK && this.groundRef != null ? this.groundRef : undefined });
      // the shadow level: an item only the shadow pass draws (js/renderer.js: blended items never cast from the main pass's opaque list, and a
      // farOnly one without bothPasses is in neither blended pass)
      if (!own && g.shadow && sh) out.push({ mesh: g.shadow, prog: 'acobj', blend: 'shadow-only', farOnly: true, model: Mg, prevModel: prev, bbox: bb, castShadow: true, noCull: true });
      // panel lines, pin-stripes, seals: blended onto the skin before any other blended item (LINE_FAR: a 3 mm line is under 3 % of a pixel there)
      if (g.lines && glassOK && d < LINE_FAR) out.push({ mesh: g.lines, prog: 'acline', blend: 'alpha', bothPasses: true, model: Mg, prevModel: prev, bbox: bb, castShadow: false, noCull: true, sortKey: () => 1e8, groundRef: this.groundRef != null ? this.groundRef : undefined,
        uniforms: () => ({ uMat: G.mat, uRange: R.curRange || [0, 1e9], uPxScale: R.curCam ? 2 * Math.tan(R.curCam.fov / 2) / R.H : 0.0006, uBakedAO: m.stats.baked ? 1 : 0, uAoOpen: doorShut(g.mover), uCabinAmb: 1, uCabinSun: 1, uDeckAmb: 1, uDeckSun: 1, uDeckPlane: [0, 0, 0, -1e4], uDeckRamp: 1 }) });
      if (L.glass) {
        // OD4 iteration 4 (review G4): the glass is drawn in TWO passes, back faces first (cullFront), then front faces (the
        // renderer culls back faces), as three.js r160 draws a transparent double-sided material (the pc12 viewer). In one
        // pass the triangles blended in index order: where the view crosses the glazing twice - the near pane of the
        // wrap-around windshield over the inside of the far one, thin slivers at that angle - near and far triangles
        // alternated strip by strip, a dotted hatch in vertical columns (also under look=studio)
        if (glassOK) { const c = xform(Mg, [(m.bbox[0] + m.bbox[3]) / 2, (m.bbox[1] + m.bbox[4]) / 2, (m.bbox[2] + m.bbox[5]) / 2]);
          const veilWs = m.deck && Number.isFinite(m.deck.veilWs) ? m.deck.veilWs : GLASS_VEIL_SUN_WS;   // a type without reference boxes keeps its own (models.js deck.veilWs)
          const gU = () => ({ uMat: G.mat, uRange: R.curRange || [0, 1e9], uVeilSun: GLASS_VEIL_SUN, uVeilSunWs: veilWs, uVeilSunSide: GLASS_VEIL_SUN_SIDE, uPxSize: R.curCam ? 2 * Math.tan(R.curCam.fov / 2) / R.H : 0.0006 });
          const key = (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]) - 0.01, gr = this.groundRef != null ? this.groundRef : undefined;
          out.push({ mesh: L.glass, prog: 'acglass', blend: 'alpha', bothPasses: true, model: Mg, prevModel: prev, bbox: bb, castShadow: false, cullFront: true, groundRef: gr,
            sortKey: (cp) => key(cp) + 0.001, uniforms: gU });   // back faces (inner sides), drawn first (farther key)
          out.push({ mesh: L.glass, prog: 'acglass', blend: 'alpha', bothPasses: true, model: Mg, prevModel: prev, bbox: bb, castShadow: false, groundRef: gr,
            sortKey: key, uniforms: gU }); }                       // front faces (outer sides)
        else out.push({ mesh: L.glass, prog: 'obj', model: Mg, prevModel: prev, bbox: bb, castShadow: false, noCull: true });
      }
    }
    if (prop && blur > 0 && glassOK && G.disc) {
      const par = res.kin.up[prop.spin], Md = par >= 0 ? m4.mul(this.model, pose[par]) : this.model; const c = xform(Md, prop.centre);
      const Mdp = par >= 0 ? m4.mul(prevBasis, pose[par]) : prevBasis;   // the disc moves with the aircraft (see above)
      const U = { uDisc: blur, uDiscAng: this.discAng * Math.sign(this.rotor || 1), uBlades: prop.n };
      out.push({ mesh: G.disc, prog: 'acdisc', blend: 'alpha', bothPasses: true, model: Md, prevModel: Mdp, bbox: bb, castShadow: false, noCull: true,
        sortKey: (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]), uniforms: () => Object.assign({ uRange: R.curRange || [0, 1e9] }, U) });
    }
    for (const it of out) { if (!it.uniforms) delete it.uniforms; if (it.groundRef === undefined) delete it.groundRef; if (!it.polyOffset) delete it.polyOffset; it.alpha = alpha; }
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
  // R-001: the share of a lamp's light that goes through its table (sp: its sprite, o: its shape, w: lampWorld), 0..1: 1, but for the TABLE_S (counted in step) after the tables have come to a lamp that was drawn without. For that time it is
  // two sprites, one with each test, that share its light on a curve that is even in the logarithm at both ends: a landing light is so far above white that a hundredth of it still looks like all of it.
  // A landing light seen whole from inside its beam and close by takes the table at once: the two tests agree there, and two sprites would glare more than one (js/shaders/sprites.js GLARE_LOG)
  lampShare(k, sp, o, w) {
    const B = this._bare || (this._bare = {}); if (!w.run) { B[k] = 0; return 1; } if (B[k] === undefined) return 1;
    const v = sp.beam && lightViewer(), d = v && [v[0] - sp.p[0], v[1] - sp.p[1], v[2] - sp.p[2]];
    return v && Math.hypot(...d) * lightPx(v) < 0.056 && lampVisState({ ...o, ax: [w.a0, w.a1] }, d, w.gearUp, w.flapX)[0] > 0.98 ? 1 : 1 / (1 + Math.exp(14 - 28 * B[k]));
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
      // (OD5: landing lights on the legs - the newest PC-12 - are gone while the gear travels. A light aircraft may have one landing light only)
      const S = aircraftSprites(W, axes, W.landL || W.landR ? on : { ...on, landing: false }, this.seed, t, this.gear);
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
      const occ = {}, bare = [];
      for (const sp of S) { let k = null; for (const kk in W) if (W[kk] && W[kk] === sp.p) { k = kk; break; }
        if (k && Lc[k] && Lc[k].occ) { const w = sp.occ = occ[k] || (occ[k] = this.lampWorld(Lc[k])), f = this.lampShare(k, sp, Lc[k].occ, w);
          if (f < 1) { bare.push({ ...sp, i: sp.i * (1 - f), occ: { ...w, run: null } }); sp.i *= f; } } }   // (R-001)
      return bare.length ? S.concat(bare) : S;
    } catch (e) {   // OD4 it. 6 round 3: no longer silent - a light failure drew no light at all, with nothing in the console
      if (!this._lightErr) { this._lightErr = true; console.warn('detailed aircraft: light sprites failed:', e && e.message); }
      return []; }
  }
  commit() { this.prevModel = this.model; const t = this._prev; this._prev = this._cur; this._cur = t; if (this.placeholder) this.placeholder.commit(); }
  dispose() { if (this.placeholder) this.placeholder.dispose(); }   // GPU meshes are shared per model (released with the page)
}
export { xdir };
