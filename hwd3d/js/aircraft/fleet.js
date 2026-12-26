// The fleet models on screen (package R; docs/phase3_fleet_design.md 2.3, 2.4, 3.1, 4.1, 4.4): many aircraft of one type in one draw, four levels of detail, generic liveries painted by the shader.
//
//   new FleetAircraft(T, { model, R, entry (js/aircraft/fleet_index.js FLEET[type]), key, masked, livery: { layout, palette } | undefined, ... as DetailedAircraft })
//        the public interface of DetailedAircraft (js/aircraft/detailed.js), so js/live/aircraft.js treats it like any other. Plus: livery, liveryText(); level = 'L0' .. 'L3' | null (one level at every distance: dev and
//        tests); rotorOff (a helicopter whose rotor has been let run down: it comes to rest fore and aft); spoiler 0..1; flapRate
//   FleetBatch.of(model, R)   one per type: vertex data of every level, the pose texture, the livery table and tiles; .stats of the last frame { aircraft, draws, triangles, levels, uploads }
//   LEVEL_PX, FADE            the switches of design 4.1 and the width of their cross-fade
//
// ONE DRAW A LEVEL. The design draws a range per level and moving part (some 45 a type). Here the matrices of all moving parts of all aircraft of a type stand in one texture (uPose: a row an aircraft), a vertex knows its
// part (the high byte of its material row), and a level is one drawElementsInstanced for the whole type: at most four in the main pass and one a shadow cascade, whatever the number of parts. A row is written only when
// its aircraft has moved, so a parked one costs nothing but its vertices.
// LEVELS. Size of a pixel on the aircraft s = angle of a pixel x distance to the nearest point of its bounding sphere. items() picks the levels from the camera and the lens of the frame being drawn
// (js/env/aircraft_lights.js setLightViewer, set by the app and the dev viewer just before scene.frame), one place for the skin, the glass and the panel lines: a camera cut never shows one without the other. Around a switch
// both levels are drawn, each in its half of the 4 x 4 screen-door pattern, 0.92 to 1.08 of the switch.
// PASSES. js/renderer.js says which pass is being drawn (R.pass). On the first draw of a frame the batch culls every aircraft against every pass and uploads one list; in the first shadow cascade the shadow level S0 casts, in
// the other two, and for an aircraft that is itself drawn as L3, the far shape L3 (their texels are far coarser than its 40 mm). An aircraft whose box reaches over the near / far split is drawn in both passes, as any other item.
// ROTORS (2.4). Solid blades fade between 8 and 11 rad/s (propellers 14 and 20) and each blade becomes a sector at its true angle, as wide as the blade and the angle it turns in 1/60 s, over a paler even disc. How much a blade
// hides, and which side of it one sees, is measured on the blades themselves for every direction (rotorGeo). A main rotor lies on a cone. A tail rotor fades by its own speed (R-101) and at work turns further than from blade
// to blade in 1/60 s: an even disc; so does a propeller above some 1,800 rpm with two blades, 1,200 with three. The discs of main rotors and propellers have a shadow on the ground, as pale as the blades' share of the sun
// (acrotsh). The spinner of a running propeller is closed: its blade openings become a paler or darker band all round, as dark as they are over a whole turn (closedSpinner). Fans (jets) keep the even disc of detailed.js.
// (Until 2026-12-24 propellers had that disc too, tuned for the five blades of the PC-12: of two or three blades hardly anything was left of it, and the spinner stood sharp in it with its openings somewhere else in every picture.)
import { gl, Mesh, Program, texture } from '../gl.js';
import { m4 } from '../math.js';
import { xform } from './kinematics.js';
import { DetailedAircraft, AcMesh, LineMesh, materialTexels, interleave, resources, turningDisc, installAircraftPrograms, cabinSunT, AC_VS, AC_LINE_VS, ACOBJ_FS, GLASS_FS, PROP_BLUR, CABIN_SKY_SHARE, DECK_SKY_SHARE, DECK_SUN_T,
  DECK_RAMP_DEFAULT, GLASS_VEIL_SUN, GLASS_VEIL_SUN_SIDE, GEAR_STOWED_AO, EDGE_ON } from './detailed.js';
import { gearSequence } from './kinematics.js';
import { SLOTS } from './livery_tables.js';
import { liveryData, liveryFor, liveryName, habitsFor } from './liveries.js';
import { lightPx } from '../env/aircraft_lights.js';

export const LEVELS = ['L0', 'L1', 'L2', 'L3', 'S0'], LEVEL_PX = [0.025, 0.080, 0.400], FADE = [0.92, 1.08];   // m a pixel
export const SEAM_FADE = [0.014, 0.0225];   // m a pixel: panel lines go before L0 does
export const ROTOR_BLUR = [8, 11], SPIN_BLUR = [14, 20], SHUTTER = 1 / 60, AFTER = 0.3, SWAP_S = 0.5;   // rad/s; s; share of the light of a rotor's blur that is what the eye keeps of the 1/15 s before [inf]; s: the change from the stand-in to the model. (ROTOR_BLUR: the design had 8-20; a rotor running down takes 11 s through that, all of them with the screen-door's
// pattern on its blades. A sector at 11 rad/s is the blade itself with blurred edges, so 3 s are enough. SPIN_BLUR: propellers; they pass it in under a second)
// From which direction on (cosine of the angle between the view and the nose) the opaque windshield of the far levels grows darker toward straight ahead (detailed.js id 38). Measured on L1: base colour that the pane needs
// there, as a share of the one for all types: helicopters 0 straight ahead, 0.15 to 0.34 at 25 to 30 degrees, 0.45 to 0.58 at 50, 1.1 at 75; C172 and SR22 0.1 to 0.5, 0.65 to 1.0, 0.9 to 1.4, 1.2 (docs/phase3_models.md 16.13)
export const PANE_AHEAD = { heli: 0.25, other: 0.75 };
export const RIVET_AXIS = { rivet_row_x: 0, rivet_row_y: 1, rivet_row_z: 2 };
const VEIL_WS = 0.65;   // the sun in the windshield's veil: the value of a type without reference pictures (js/aircraft/models.js SF50 veilNote) [inf]
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;

// ---------------------------------------------------------------- programs
const INST_SHADOW_FS = `
flat in vec4 vInst;
float acBayer4s(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4; int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + 0.5) / 16.0; }
void main(){ float a = abs(vInst.x); if (a < 0.999 && acBayer4s(gl_FragCoord.xy) > a) discard; }`;
// The disc of a turning rotor: a flat ring raised to a cone. A ray that meets it at the slope n (to its normal) and t (along the way the blades move) is cut by a blade section as wide as the section looks from there; that
// width, divided by n and by the way from blade to blade, is the share of the time a blade stands in the ray. From above it is the chord, some 4 percent of the ring; at a shallow angle the thickness counts more and more:
// level with the hub it is a thin band, never nothing. What a section shows from each side is measured on the blades (rotorGeo). The same share along the sun is the shadow.
// The ring itself has no thickness, and level with the hub it would be thinner than the blades: its near and its far half are moved apart by the blades' thickness along the axis, and the share is taken with the slope of
// the ring as it is drawn (area of a pixel's piece of it to the area that piece shows), so that nothing is lost or added.
const ROTOR_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=2) in vec2 aUV;
uniform mat4 uModel; uniform mat4 uPrevModel; uniform vec3 uCtr; uniform vec3 uAxis; uniform float uCone; uniform float uThick;   // cone (rad), thickness of a blade (m)
out vec3 vWP; out vec3 vN; out vec3 vT; out vec2 vUV;
#ifdef ROTOR_SHADOW
uniform float uFloor;   // height of the ground
out vec3 vGP;
#endif
void main(){
  vec3 d = aPos - uCtr, e = normalize(d); float r = length(d), c = cos(uCone), s = sin(uCone);
#ifdef ROTOR_SHADOW
  vec3 D0 = uSunDir;
#else
  vec3 D0 = uCamPos - (uModel * vec4(uCtr, 1.0)).xyz;
#endif
  D0 = D0 * mat3(uModel); float up = dot(D0, uAxis); D0 -= uAxis * up; float half1 = dot(e, D0) / max(length(D0), 1e-4) * (up < 0.0 ? 0.5 : -0.5) * uThick;
  vec3 q = uCtr + (e * c + uAxis * s) * r + uAxis * half1; vec4 wp = uModel * vec4(q, 1.0);
  vWP = wp.xyz; vN = mat3(uModel) * (uAxis * c - e * s); vT = mat3(uModel) * cross(uAxis, e); vUV = aUV;
#ifdef ROTOR_SHADOW
  // along the sun to the ground, then up the line of sight until 0.12 m above it: the same place on the screen, clear of a ground that is not quite flat
  vGP = wp.xyz - uSunDir * ((wp.y - uFloor) / uSunDir.y); vec3 V = uCamPos - vGP; float D = length(V); V /= D; vec3 g = vGP + V * min(0.12 / max(V.y, 0.03), 0.3 * D); emitClip(g, g);
#else
  emitClip(wp.xyz, (uPrevModel * vec4(q, 1.0)).xyz);
#endif
}`;
const ROTOR_SHARE = `
uniform vec2 uRange; uniform float uDisc; uniform float uAlpha;   // view depth of this pass, how far the blur has set in, fade of the aircraft
uniform vec4 uSector;   // angle of a blade in the disc's own basis, half the angle it turns while the shutter is open, angle from blade to blade, share of the light that is spread over the whole disc
uniform sampler2DArray uBlades;   // rotorGeo: s the direction in the plane of the section, t the radius; layers: colour and share of the upper side, of the lower side, normals of both
in vec3 vWP; in vec3 vN; in vec3 vT; in vec2 vUV;
vec4 bladeAt(float n, float t, int layer){ if (abs(n) < 1e-6) n = 1e-6; return texture(uBlades, vec3(atan(t, n) / (2.0 * PI), length(vUV), float(layer))) * length(vec2(n, t)); }
// share of the exposure in which a blade stands in a ray; w: what the blades cover of the ring, seen from there; g: what a piece of the ring shows of its area
float rotorShare(float w, float g){
  float a = min(w / max(g, 1e-4), 1.0), st = uSector.z;
  // each blade sweeps a sector (its edges softened by 0.1 rad); an eye, or a film that is played, keeps a part of the pictures before: that part is even over the disc. The sum over the ring is a
  float h = 0.5 * (a * st + 0.1), s = min(uSector.y, 0.5 * st), d = mod(atan(vUV.y, vUV.x) - uSector.x + 0.5 * st, st) - 0.5 * st, c = 0.0;
  for (int k = -1; k <= 1; k++) { float e = d + float(k) * st; c += clamp((min(e + h, s) - max(e - h, -s)) / (2.0 * s), 0.0, 1.0); }
  return min(1.0, mix(c * a * st / (2.0 * h), a, uSector.w)) * uDisc * clamp(uAlpha, 0.0, 1.0); }
`;
const ROTOR_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <acbrdf>
uniform vec2 uBlade;   // roughness and specular factor of the blades
${ROTOR_SHARE}
// a blade's side as the solid blades have it (js/aircraft/detailed.js ACOBJ_FS), without the aircraft's own shadow on the ground below. A: colour x width, width; m: sum of the normals x width x brightness of the paint. Paint and
// normal go together: from ahead one sees a dark leading edge that faces the eye and, behind it, a bright band that faces up; with the mean of each alone the band was half as bright again as it is
vec3 lit(vec4 A, vec3 m, vec3 V, float sh){
  vec3 c = A.rgb / A.a, D = m / (dot(A.rgb, vec3(0.2126, 0.7152, 0.0722)) + 0.01 * A.a), N = normalize(m), L = uSunDir, H = normalize(L + V); float a = uBlade.x * uBlade.x, NoL = max(dot(N, L), 0.0), NoV = clamp(dot(N, V), 1e-3, 1.0), f0 = 0.04 * uBlade.y, F = f0 + (uBlade.y - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  vec2 fab = acDFG(NoV, uBlade.x); float E = f0 * fab.x + uBlade.y * fab.y;
  return (c / PI * max(dot(D, L), 0.0) + F * acVis(NoL, NoV, a) * acD(max(dot(N, H), 0.0), a) * NoL) * uSunColor * sh + acSky(N) * c * (1.0 - E) + acEnv(vWP, reflect(-V, N), uBlade.x) * E; }
void main(){
  vec3 G = cross(dFdx(vWP), dFdy(vWP)), V = uCamPos - vWP; float dist = length(V); V /= dist; if (vClip.w < uRange.x || vClip.w > uRange.y) discard;
  vec3 N = normalize(vN), T = normalize(vT); float n = dot(N, V), t = dot(T, V);
  vec4 A = bladeAt(n, t, 0), B = bladeAt(n, t, 1), M = bladeAt(n, t, 2); float w = A.a + B.a, al = rotorShare(w, abs(dot(G, V)) / max(length(G), 1e-12)); if (al < 0.0005) discard;
  float sh = getShadow(vWP, uSunDir.y * N.y < 0.0 ? -N : N, dist) * cloudShadow(vWP); vec3 col = vec3(0.0);
  if (A.a > 0.01 * w) col += lit(A, N * M.x + T * M.y, V, sh) * A.a; if (B.a > 0.01 * w) col += lit(B, N * M.z + T * M.w, V, sh) * B.a;
  writeOut(applyFog(col / w, vWP), vWP, al);
}`;
// The shadow of the disc on the ground: the share of the sun that the blades take away. The ground keeps 1 - share x sun / (sun + sky) of its light, more of the blue than of the red: the red share is laid on as black, and what
// is then missing in green and blue is given back as light from pavement (the ground's own colour is not known here; on grass that is a little too much of a few percent)
const ROTOR_SHADOW_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vGP;
${ROTOR_SHARE}
void main(){
  float A = length(cross(dFdx(vWP), dFdy(vWP))), F = length(cross(dFdx(vGP), dFdy(vGP))); if (vClip.w < uRange.x || vClip.w > uRange.y) discard;
  float n = dot(normalize(vN), uSunDir), t = dot(normalize(vT), uSunDir), a = rotorShare(bladeAt(n, t, 0).a + bladeAt(n, t, 1).a, F * uSunDir.y / max(A, 1e-12)); if (a < 0.0005) discard;
  vec3 sun = uSunColor * max(uSunDir.y, 0.0) / PI * getShadowGround(vGP, vec3(0.0, 1.0, 0.0), length(uCamPos - vGP)) * cloudShadow(vGP), E = sun + uSkyUp, k = sun / max(E, vec3(1e-6)); float m = max(max(k.r, k.g), k.b); if (m < 0.001) discard;
  writeOut(vec3(0.295, 0.285, 0.258) * E * (m - k) / m, vGP, a * m);
}`;
export function installFleetPrograms(R) {
  if (!installAircraftPrograms(R)) return false; const P = R.progs;
  if (!P.acinst) P.acinst = { main: new Program(AC_VS, ACOBJ_FS, { AC_INST: 1, AC_LIVERY: 1 }), shadow: new Program(AC_VS, INST_SHADOW_FS, { AC_INST: 1, SHADOW_PASS: 1 }) };
  if (!P.acglassf) P.acglassf = { main: new Program(AC_VS, GLASS_FS, { AC_FADE: 1 }), shadow: null };
  if (!P.aclinef) P.aclinef = { main: new Program(AC_LINE_VS, ACOBJ_FS, { AC_LINE: 1, AC_LIVERY: 1 }), shadow: null };
  return true;
}
const rotorProgram = (R) => { if (!R.progs.acrotor) R.progs.acrotor = { main: new Program(ROTOR_VS, ROTOR_FS, {}), shadow: null }; if (!R.progs.acrotsh) R.progs.acrotsh = { main: new Program(ROTOR_VS, ROTOR_SHADOW_FS, { ROTOR_SHADOW: 1 }), shadow: null }; };

// ---------------------------------------------------------------- what turns on an aircraft
const isBlade = (name) => /^(blade_(?!grey)|prop_)/.test(name);   // (the hub of a tail rotor is 'blade_grey': lib/rotor.py)
/** Which vertices of a fan or a tail rotor that is one part with its spinner or hub belong to blades: the pieces (joined where their points meet) that reach out beyond 0.6 of the tip. The materials cannot tell: leading edges and spinner may be the same metal, and the steel edge of the 206B's tail blades stood still in their blur. */
function fanBlades(d, pv, tip = 0) {
  const n = d.pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, at = new Map(), r = new Float32Array(n), reach = new Float32Array(n), out = new Uint8Array(n), seen = new Uint8Array(n), a = pv.axis, o = pv.origin;
  for (const v of d.idx) { if (seen[v]) continue; seen[v] = 1; const x = d.pos[v * 3] - o[0], y = d.pos[v * 3 + 1] - o[1], z = d.pos[v * 3 + 2] - o[2], k = (Math.round(x * 1e4) * 65536 + Math.round(y * 1e4)) * 65536 + Math.round(z * 1e4), q = at.get(k); if (q === undefined) at.set(k, v); else up[find(v)] = find(q);
    const t = x * a[0] + y * a[1] + z * a[2]; r[v] = Math.hypot(x - a[0] * t, y - a[1] * t, z - a[2] * t); }
  for (let t = 0; t < d.idx.length; t += 3) { up[find(d.idx[t + 1])] = find(d.idx[t]); up[find(d.idx[t + 2])] = find(d.idx[t]); }
  let R = tip; for (const v of d.idx) { const q = find(v); reach[q] = Math.max(reach[q], r[v]); if (!tip) R = Math.max(R, r[v]); }
  for (const v of d.idx) out[v] = reach[find(v)] > 0.6 * R ? 1 : 0; return out;
}
/** GeoData with only some of its triangles (the vertices are shared). */
const part = (d, keep) => { const idx = []; for (let t = 0; t < d.idx.length; t += 3) if (keep(d.idx[t])) idx.push(d.idx[t], d.idx[t + 1], d.idx[t + 2]); return idx.length ? { pos: d.pos, nrm: d.nrm, ao: d.ao, mat: d.mat, idx: Uint32Array.from(idx), bbox: d.bbox } : null; };
/** The disc of a helicopter's rotor or of a propeller and what its blades show: { mesh (a flat ring about the axis), table, rough, spec }. thick (m); blades: their geometry, or one of `times` equal ones; table: Float32Array of 3 layers x RINGS x VIEWS x 4. A ring gets the triangles of the blades that lie in it;
 *  for each direction in the plane of a section (0 = along the axis, a quarter = from ahead of the blade) those that face it, upper and lower side apart: colour x width and width (as shares of the ring), and the sum of their
 *  normals x width x brightness (upper: along the axis, along the way of the blade; lower: the same). A side has its own colour: the blades of the 206B are black above and white below. */
const RINGS = 64, VIEWS = 128;
export function rotorGeo(model, disc, blades, origin, times = 1) {
  const N = disc.axis, R = disc.R, W4 = VIEWS * 4, tab = new Float32Array(3 * RINGS * W4), sum = [0, 0, 0], X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], cs = Array.from({ length: VIEWS }, (_, v) => [Math.cos((v + 0.5) / VIEWS * TAU), Math.sin((v + 0.5) / VIEWS * TAU)]);
  let r00 = R; const C = cs.map(c => c[0]), S = cs.map(c => c[1]), rad = (p) => { const t = dot(p, N); return Math.sqrt(Math.max(0, dot(p, p) - t * t)); }, add = (o, o2, a, b, m, l, lum) => { for (let i = 0, v = Math.floor((Math.atan2(b, a) / TAU - 0.25) * VIEWS - 0.5 + 2 * VIEWS); i <= VIEWS / 2; i++, v++) { const q = v % VIEWS, w = a * C[q] + b * S[q]; if (w <= 0) continue;   // (half the directions see a triangle)
    const j = o + q * 4, k = o2 + q * 4; tab[j] += m[0] * w; tab[j + 1] += m[1] * w; tab[j + 2] += m[2] * w; tab[j + 3] += w; tab[k] += a / l * w * lum; tab[k + 1] += b / l * w * lum; } };
  for (const d of blades) for (let i = 0; i < d.idx.length; i += 3) {
    const at = (k) => { const v = d.idx[i + k] * 3; return [d.pos[v] - disc.centre[0], d.pos[v + 1] - disc.centre[1], d.pos[v + 2] - disc.centre[2]]; }, a = at(0), b = at(1), c = at(2), n = X([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), T = X(N, [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]), l = Math.sqrt(dot(n, n)) / 2; if (!(l > 0)) continue;
    const nn = dot(n, N) / 2, nt = dot(n, T) / (Math.sqrt(dot(T, T)) || 1) / 2, m = model.materials[d.mat[d.idx[i]]], low = nn > 0 ? 0 : 1, lum = 0.2126 * m.base[0] + 0.7152 * m.base[1] + 0.0722 * m.base[2] + 0.01, ra = rad(a), rb = rad(b), rc = rad(c), r0 = Math.min(ra, rb, rc), r2 = Math.max(ra, rb, rc), r1 = ra + rb + rc - r0 - r2, q1 = Math.min(RINGS - 1, Math.floor(r2 / R * RINGS)); r00 = Math.min(r00, r0);
    for (let q = Math.min(RINGS - 1, Math.floor(r0 / R * RINGS)), f0 = 0; q <= q1; q++) { const r = (q + 1) / RINGS * R, f = q === q1 ? 1 : r < r1 ? (r - r0) ** 2 / ((r1 - r0) * (r2 - r0)) : 1 - (r2 - r) ** 2 / ((r2 - r0) * (r2 - r1)), k = times * (f - f0) * RINGS * RINGS / (Math.PI * R * R * (2 * q + 1)); f0 = f;   // f: the share of the triangle inside the ring's outer radius
      add((low * RINGS + q) * W4, (2 * RINGS + q) * W4 + 2 * low, nn * k, nt * k, m.base, l * k, lum); }
    sum[0] += l; sum[1] += l * m.rough; sum[2] += l * (m.spec ?? 1); }
  for (let pass = 0; pass < 2; pass++) for (let l = 0; l < 3; l++) { const o = l * RINGS * W4, was = tab.slice(o, o + RINGS * W4); for (let q = 1; q < RINGS - 1; q++) for (let j = q * W4; j < (q + 1) * W4; j++) tab[o + j] = (was[j - W4] + 2 * was[j] + was[j + W4]) / 4; }   // (bolts and grips at the hub made a target of single dark rings)
  const t1 = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u0 = X(N, t1), lu = Math.hypot(...u0), U = u0.map(v => v / lu), W = X(N, U), SG = 96, NR = 12, pos = [], uv = [], idx = [], x0 = Math.max(0.01, r00 / R);
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= SG; i++) { const x = x0 + (1 - x0) * (j / NR) ** 1.5, f = i / SG * TAU, c = Math.cos(f), s = Math.sin(f); for (let e = 0; e < 3; e++) pos.push(origin[e] + (U[e] * c + W[e] * s) * x * R); uv.push(c * x, s * x); }
  for (let j = 0; j < NR; j++) for (let i = 0; i < SG; i++) { const p = j * (SG + 1) + i, q = p + SG + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  let th = 0; for (const low of [0, 1]) th += tab[(low * RINGS + 40) * W4 + VIEWS + 3] * 2 * Math.PI * 40.5 / RINGS * R / disc.n;   // (thickness at 0.63 of the radius)
  return { mesh: { pos: Float32Array.from(pos), uv: Float32Array.from(uv), idx: Uint32Array.from(idx) }, table: tab, origin, thick: th, rough: sum[1] / sum[0], spec: sum[2] / sum[0] };
}
/** The spinner of a running propeller, a closed body of revolution in place of the one with openings for the blades: its outline is the largest radius of the skin (the material with the largest surface) at each station along
 *  the axis; where openings are cut into it, both light channels are lowered by the share of the turn they take. What stands behind the skin's rear edge (the back plate) stays as it is. -> geometry like `d` for each [rings, segments] of
 *  sizes, or null. d: the finest level of the part, lv: the levels whose back plates are wanted. */
export function closedSpinner(model, d, pv, lv, sizes) {
  const A = pv.axis, O = pv.origin, dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], t1 = Math.abs(A[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u0 = X(A, t1), lu = Math.hypot(...u0), U = u0.map(v => v / lu), W = X(A, U);
  const at = (g, v) => { const p = [0, 1, 2].map(k => g.pos[v * 3 + k] - O[k]); return [dot(p, A), dot(p, U), dot(p, W), g.ao[v * 2] / 255, g.ao[v * 2 + 1] / 255]; }, area = new Map();
  for (let i = 0; i < d.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => at(d, d.idx[i + k])), n = X([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), m = d.mat[d.idx[i]]; if (!/^(black|steel_dark|metal_dark)$/.test(model.materials[m].name)) area.set(m, (area.get(m) || 0) + Math.hypot(...n)); }
  if (!area.size) return null; const skin = [...area].sort((p, q) => q[1] - p[1])[0][0], T = []; let x0 = 1e9, x1 = -1e9; for (let i = 0; i < d.idx.length; i += 3) if (d.mat[d.idx[i]] === skin) { const q = [0, 1, 2].map(k => at(d, d.idx[i + k])); T.push(q); for (const p of q) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); } }
  const L = x1 - x0; if (!(L > 0.02)) return null;
  const cut = (x) => { let r = 0, w = 0, a = 0, s = 0; for (const q of T) { const P = []; for (let k = 0; k < 3; k++) { const p = q[k], o = q[(k + 1) % 3]; if ((p[0] < x) !== (o[0] < x)) { const f = (x - p[0]) / (o[0] - p[0]); P.push(p.map((v, e) => v + (o[e] - v) * f)); } } if (P.length < 2) continue; const [p, o] = P, g = Math.abs(Math.atan2(p[1] * o[2] - p[2] * o[1], p[1] * o[1] + p[2] * o[2])); r = Math.max(r, Math.hypot(p[1], p[2]), Math.hypot(o[1], o[2])); w += g; a += g * (p[3] + o[3]) / 2; s += g * (p[4] + o[4]) / 2; }
    return w > 0.05 ? { x, r, on: Math.min(1, w / TAU), a: a / w, s: s / w } : null; };   // the ring in which the plane at x cuts the skin: radius, share of the turn with skin, its light
  const plates = lv.map(g => g && part(g, () => true)).map((g, l) => { if (!g) return null; const keep = []; for (let i = 0; i < g.idx.length; i += 3) if ([0, 1, 2].every(k => at(g, g.idx[i + k])[0] < x0 + 0.002)) keep.push(g.idx[i], g.idx[i + 1], g.idx[i + 2]); return keep.length ? { ...g, idx: Uint32Array.from(keep) } : null; });
  return sizes.map(([NR, SG], l) => {
    const R = []; for (let j = NR; j > 0; j--) { const c = cut(x1 - L * Math.min((j / NR) ** 1.4, 0.9985) - 1e-6); if (c) R.push(c); }   // from the back plate to the nose, closer together at the blunt nose
    const pos = [], nrm = [], ao = [], idx = [], put = (x, c, s, r, n, t, a, b) => { for (let k = 0; k < 3; k++) { const e = U[k] * c + W[k] * s; pos.push(O[k] + A[k] * x + e * r); nrm.push(e * n + A[k] * t); } ao.push(Math.round(255 * a), Math.round(255 * b)); };
    for (let j = 0; j < R.length; j++) { const q = R[j], p = R[Math.max(0, j - 1)], o = R[j + 1] || { x: x1, r: 0 }, dx = o.x - p.x, dr = o.r - p.r, h = Math.hypot(dx, dr) || 1; for (let i = 0; i <= SG; i++) { const f = i / SG * TAU; put(q.x, Math.cos(f), Math.sin(f), q.r, dx / h, -dr / h, q.a * q.on, q.s * q.on); if (j && i) { const v = pos.length / 3 - 1, w = v - SG - 1; idx.push(w - 1, w, v - 1, v - 1, w, v); } } }
    const top = R[R.length - 1], v0 = pos.length / 3 - SG - 1; put(x1, 1, 0, 0, 0, 1, top.a, top.s); for (let i = 0; i < SG; i++) idx.push(v0 + i, v0 + i + 1, pos.length / 3 - 1);
    const g = plates[l], n = pos.length / 3, use = g ? [...new Set(g.idx)] : [], re = new Map(use.map((v, i) => [v, n + i])); for (const v of use) { for (let k = 0; k < 3; k++) { pos.push(g.pos[v * 3 + k]); nrm.push(g.nrm[v * 3 + k]); } ao.push(g.ao[v * 2], g.ao[v * 2 + 1]); } if (g) for (const v of g.idx) idx.push(re.get(v));
    return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), ao: Uint8Array.from(ao), mat: Uint16Array.from([...new Array(n).fill(skin), ...use.map(v => g.mat[v])]), idx: Uint32Array.from(idx), open: Math.max(...R.map(q => 1 - q.on)) }; });
}
function bladeTexture(g) { const A = gl.TEXTURE_2D_ARRAY, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(A, t); gl.texStorage3D(A, 1, gl.RGBA16F, VIEWS, RINGS, 3); gl.texSubImage3D(A, 0, 0, 0, 0, VIEWS, RINGS, 3, gl.RGBA, gl.FLOAT, g.table);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(A, k, v); return { tex: t }; }
/** Propellers, fans and rotors: [{ mover, role: 'prop' | 'fan' | 'main' | 'tail', side (0 port, 1 starboard), ratio, blades: [movers], disc, run (rad/s) }]. */
export function rotorsOf(model, kin) {
  const P = model.parts, out = [];
  for (const i of kin.movers) { const pv = P[i].pivot; if (pv.kind !== 'spin' && pv.kind !== 'rotor') continue; const blades = kin.movers.filter(j => (P[j].pivot.kind === 'pitch' || P[j].pivot.kind === 'blade_flap') && kin.up[j] === i), tail = pv.kind === 'rotor' && pv.role === 'tail';
    const isOwn = (d, tip) => { const f = fanBlades(d, pv, tip); return pv.kind === 'rotor' ? (v) => !!f[v] || isBlade(model.materials[d.mat[v]].name) : (v) => !!f[v]; }; let own = null;   // blades in one part with their hub: a tail rotor's, a fan's (unless the file has them in a group that shows at low speed only, as the SF50's)
    if (!blades.length && !(pv.kind === 'spin' && model.groups.some(g => g.mover === i && g.show === 'slow'))) { const g = model.groups.find(q => q.mover === i && q.opaque); if (g) { const b = part(g.opaque, isOwn(g.opaque)); own = b ? [b] : null; } }
    const disc = turningDisc(model, kin, i, own), swept = disc && (pv.kind === 'rotor' || !disc.fan), geo = swept ? rotorGeo(model, disc, own || model.groups.filter(g => g.mover === blades[0] && g.opaque).map(g => g.opaque), pv.kind === 'rotor' && !tail ? pv.origin : disc.centre, own ? 1 : blades.length) : null; out.push({ mover: i, role: pv.kind === 'spin' ? (disc && !disc.fan ? 'prop' : 'fan') : tail ? 'tail' : 'main', ratio: pv.ratio || 1, blades, side: pv.origin[2] < 0 ? 0 : 1, own: own ? isOwn : null, disc, geo, run: (pv.rpm || (tail ? 0 : 400)) * TAU / 60, droop: blades.length ? P[blades[0]].pivot.droop || 0 : 0, cone: blades.length ? P[blades[0]].pivot.cone || 0 : 0 }); }
  return out;
}

/** Between which speeds (rad/s) the solid blades of a rotor give way to their blur. */
const blurOf = (r) => (!r.geo ? PROP_BLUR : r.role === 'prop' ? SPIN_BLUR : ROTOR_BLUR);

// ---------------------------------------------------------------- one type
const BATCH = new WeakMap(), UNIT = 15;   // (uploads bind to a texture unit no program of the aircraft uses: js/gl.js hands units out from the bottom)
export class FleetBatch {
  static of(model, R) { let b = BATCH.get(model); if (!b) BATCH.set(model, b = new FleetBatch(model, R)); return b; }
  constructor(model, R) {
    this.model = model; this.R = R; const res = this.res = resources(model); this.rotors = res.rotors || (res.rotors = rotorsOf(model, res.kin)); if (this.rotors.some(r => r.geo)) rotorProgram(R);
    if (!model.livery) model.livery = liveryData(model.fleet);
    // ---- groups: a moving part, or the pieces of it that show in one state only. The blades of a tail rotor or a fan that are one part with the hub become a group of their own
    const G = this.groups = [], kin = res.kin, chain = (mv, list) => { for (let q = mv; q >= 0; q = kin.up[q]) if (list.includes(q)) return true; return false; }, P = model.parts, lv = (g) => [g.opaque, g.far && g.far.opaque, g.l2 && g.l2.opaque, g.l3 && g.l3.opaque, g.shadow && g.shadow.opaque].map(d => (d && d.idx ? d : null));
    for (const g of model.groups) { const on = this.rotors.findIndex(r => chain(g.mover, [r.mover])), r = this.rotors[on], L = lv(g), base = { g, mover: g.mover, show: g.show || null, rotor: on, fade: !!(r && chain(g.mover, r.blades)), lv: L, kind: g.mover >= 0 ? P[g.mover].pivot.kind : null, wheel: false };
      for (let q = g.mover; q >= 0; q = kin.up[q]) if (P[q].pivot.kind === 'wheel') base.wheel = true;
      if (r && r.own && g.mover === r.mover) { const one = r.role !== 'fan' && L[4] && new Set(L[4].mat).size < 2; const B = L.map(d => d && r.own(d, r.disc ? r.disc.R : 0)); G.push({ ...base, lv: L.map((d, i) => d && (i === 4 && one ? null : part(d, v => !B[i](v)))) }, { ...base, g: null, fade: true, lv: L.map((d, i) => d && (i === 4 && one ? d : part(d, B[i]))) }); }   // (the shadow level has one material: it goes with the blades)
      else if (r && r.role === 'prop' && g.mover === r.mover && L[0]) { const S = closedSpinner(model, L[0], P[r.mover].pivot, L.slice(0, 3), [[26, 56], [15, 32], [9, 20]]); if (!S) { G.push(base); continue; } r.spinner = S; G.push({ ...base, show: 'slow' }, { ...base, g: null, show: 'fast', lv: [...S.map((d, i) => (L[i] ? d : null)), L[3], L[4]] }); }
      else G.push(base); }
    if (G.length > 255 || model.materials.length > 255) throw new Error('fleet model: too many groups or materials');
    this.lines = G.map((q, i) => i).filter(i => G[i].g && G[i].g.lines);
    // ---- vertex data: one buffer a level; a level the file lacks is drawn with the next finer one
    this.lev = LEVELS.map((_, l) => this.merge(l)); for (const l of [1, 2, 3]) if (!this.lev[l]) this.lev[l] = this.lev[l - 1]; if (!this.lev[4]) this.lev[4] = this.lev[1];
    this.glass = [0, 1].map(l => G.map(q => { const d = q.g && (l ? q.g.far && q.g.far.glass : q.g.glass); return d && d.idx ? new AcMesh(d) : null; })); if (!model.groups.some(g => g.far)) this.glass[1] = this.glass[0];
    this.lineMesh = G.map(q => (q.g && q.g.lines ? new LineMesh(q.g.lines) : null));
    this.discs = this.rotors.map(r => (r.geo ? new Mesh(r.geo.mesh) : r.disc ? new Mesh(r.disc.disc) : null)); this.blades = this.rotors.map(r => (r.geo ? bladeTexture(r.geo) : null)); for (const r of this.rotors) if (r.geo) r.phase = bladePhase(model, r, G);
    // ---- the material table: the file's materials, then the layouts and the paints
    const M = materialTexels(model.materials); model.materials.forEach((m, i) => { if (m.matId === 31) M[i * 12] = SLOTS.indexOf(m.name.slice(5)); if (m.matId === 32 || m.matId === 36) M[i * 12 + 3] = RIVET_AXIS[m.name] || 0; if (m.matId === 33 || m.matId === 37) M[i * 12 + 3] = m.matId === 37 ? 1 : 0; if (m.matId === 38) M[i * 12 + 3] = this.rotors.some(r => r.role === 'main') ? PANE_AHEAD.heli : PANE_AHEAD.other; });
    const V = model.livery, T = new Float32Array(M.length + V.rows.length); T.set(M); T.set(V.rows, M.length); this.liv0 = model.materials.length;
    gl.activeTexture(gl.TEXTURE0 + UNIT);
    this.mat = texture(3, T.length / 12, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, data: T, nearest: true });
    const A = gl.TEXTURE_2D_ARRAY, t = gl.createTexture(); gl.bindTexture(A, t); gl.texStorage3D(A, 1, gl.RGBA16F, V.W, V.H, V.layers); gl.texSubImage3D(A, 0, 0, 0, 0, V.W, V.H, V.layers, gl.RGBA, gl.HALF_FLOAT, V.tiles);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(A, k, v); this.tiles = { tex: t };
    // ---- the box of the aircraft with everything that swings: a rotor sweeps far outside the box it stands in
    const b = this.box = model.bbox.map((v, i) => v + (i < 3 ? -0.6 : 0.6)); for (const r of this.rotors) if (r.disc) for (let k = 0; k < 3; k++) { const c = r.disc.centre[k], e = r.disc.R * Math.sqrt(Math.max(0, 1 - r.disc.axis[k] ** 2)) + 0.3 * r.disc.R * Math.abs(r.disc.axis[k]) * (r.role === 'main' ? 1 : 0); b[k] = Math.min(b[k], c - e); b[k + 3] = Math.max(b[k + 3], c + e); }
    this.centre = [0, 1, 2].map(k => (model.bbox[k] + model.bbox[k + 3]) / 2); this.radius = Math.hypot(...[0, 1, 2].map(k => model.bbox[k + 3] - model.bbox[k])) / 2;
    // ---- poses and instances
    this.width = 1 + 7 * G.length; this.cap = 0; this.rows = []; this.free = []; this.dirty = new Set(); this.pose = null; this.ibuf = gl.createBuffer(); this.list = new Set(); this.frame = -1; this.ready = -1; this.ranges = [[], [], [], [], []]; this.stats = {};
    const deck = model.deck || {}; this.tau = cabinSunT(model); this.deckX = Number.isFinite(deck.xAft) ? deck.xAft : 1e4; this.deckRamp = Number.isFinite(deck.ramp) ? deck.ramp : DECK_RAMP_DEFAULT; this.veil = Number.isFinite(deck.veilWs) ? deck.veilWs : VEIL_WS;
    const rv = (model.fleet && model.fleet.rivets) || {}; this.rivet = [rv.pitch || 0.025, rv.head || 0.0032];
    this.item = { mesh: { draw: () => this.draw() }, prog: 'acinst', bbox: null, castShadow: true, noCull: true, polyOffset: EDGE_ON, alpha: 1, uniforms: () => this.uniforms() };
    if (model.keepCpu === false) for (const g of model.groups) { for (const k of ['opaque', 'glass']) if (g[k]) g[k] = { bbox: g[k].bbox, released: true }; g.far = g.shadow = g.lines = g.l2 = g.l3 = null; } for (const q of G) q.lv = q.g = null; if (model.keepCpu === false) model.livery.tiles = null;
  }
  merge(l) {
    const G = this.groups.map((q, i) => [q.lv[l], i]).filter(([d]) => d); if (!G.length) return null; let nv = 0, ni = 0; const used = G.map(([d, i]) => { const re = new Int32Array(d.pos.length / 3).fill(-1); let n = 0; for (const v of d.idx) if (re[v] < 0) re[v] = n++; const o = [d, i, re, n]; nv += n; ni += d.idx.length; return o; });   // (vertices a split group does not use are left out)
    const B = new Uint8Array(nv * 20), I = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni); let v0 = 0, i0 = 0;
    for (const [d, gi, re, n] of used) { const src = new Uint8Array(interleave(d)); for (let v = 0; v < re.length; v++) if (re[v] >= 0) { const o = (v0 + re[v]) * 20; B.set(src.subarray(v * 20, v * 20 + 20), o); B[o + 19] = gi; } for (let i = 0; i < d.idx.length; i++) I[i0 + i] = v0 + re[d.idx[i]]; v0 += n; i0 += d.idx.length; }   // (byte 19: the high byte of the material row, little-endian as every machine with WebGL)
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, B, gl.STATIC_DRAW); for (const k of [0, 1, 2, 3, 4]) gl.enableVertexAttribArray(k);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 2, gl.SHORT, true, 20, 12); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, true, 20, 16); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, 20, 18); gl.vertexAttribDivisor(4, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null);
    return { vao, bufs: [vb, ib], count: ni, type: nv < 65536 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, bytes: B.length + I.byteLength };
  }
  // ---- rows of the pose texture
  alloc(ac) { const r = this.free.length ? this.free.pop() : this.rows.length; this.rows[r] = ac; if (r >= this.cap) { this.cap = Math.max(16, this.cap * 2); if (this.pose) gl.deleteTexture(this.pose.tex); this.pose = null; for (const a of this.rows) if (a) this.dirty.add(a); } return r; }
  release(ac) { if (ac._row == null) return; this.rows[ac._row] = null; this.free.push(ac._row); this.dirty.delete(ac); this.list.delete(ac); ac._row = null; }
  /** An aircraft of this frame. The first one of a frame brings the batch's item (its box grows with every further one). */
  add(ac, frame) { const first = this.frame !== frame || !this.list.size; if (this.frame !== frame) { this.list.clear(); this.frame = frame; } if (first) this.item.bbox = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; this.list.add(ac); const b = this.item.bbox, q = ac._bb; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k + 3]); } return first ? this.item : null; }
  // ---- once a frame: who is seen in which pass, at which level
  prepare() {
    const R = this.R, C = R.curCam; if (this.ready === R.frameNo) return; this.ready = R.frameNo; const L = [...this.list].filter(a => a._row != null).sort((a, b) => a._d - b._d), cas = R.cascades || [], out = [], S = this.stats = { aircraft: L.length, draws: 0, triangles: 0, levels: [0, 0, 0, 0], uploads: 0 };
    const far = R.frustumPlanes(C.vpFar), near = R.frustumPlanes(C.vpNear), dir = C.dir, depth = (bb) => { let lo = 1e30, hi = -1e30; for (let k = 0; k < 8; k++) { const v = ((k & 1 ? bb[3] : bb[0]) - C.pos[0]) * dir[0] + ((k & 2 ? bb[4] : bb[1]) - C.pos[1]) * dir[1] + ((k & 4 ? bb[5] : bb[2]) - C.pos[2]) * dir[2]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; };
    const range = (list) => { const by = [[], [], [], [], []]; for (const [l, row, f] of list) by[l].push(row, f); return by.map((a, l) => { if (!a.length) return null; const o = { l, off: out.length * 4, n: a.length / 2 }; for (const v of a) out.push(v); return o; }).filter(Boolean); };
    this.ranges = [0, 1, 2].map(i => { if (!cas[i]) return []; const P = R.frustumPlanes(cas[i].vp); return range(L.filter(a => a._casts && R.boxVisible(P, a._bb, [0, 0, 0])).map(a => [i === 0 && a._lev[0][0] < 3 ? 4 : 3, a._row, 1])); });
    this.ranges.push(range(L.flatMap(a => (depth(a._bb)[1] > C.split && R.boxVisible(far, a._bb, C.pos) ? a._lev.map(([l, f]) => [l, a._row, f]) : []))));
    this.ranges.push(range(L.flatMap(a => { const v = depth(a._bb)[0] < C.split * 1.08 && R.boxVisible(near, a._bb, C.pos); if (v) S.levels[a._lev[0][0]]++; return v ? a._lev.map(([l, f]) => [l, a._row, f]) : []; })));
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(out), gl.DYNAMIC_DRAW);
    gl.activeTexture(gl.TEXTURE0 + UNIT); if (!this.pose) this.pose = texture(this.width, this.cap, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, nearest: true }); else gl.bindTexture(gl.TEXTURE_2D, this.pose.tex);
    for (const a of this.dirty) if (a._row != null) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a._row, this.width, 1, gl.RGBA, gl.FLOAT, a._data); S.uploads++; } this.dirty.clear();
  }
  uniforms() {
    this.prepare(); const R = this.R, C = R.curCam;
    return { uMat: this.mat, uPose: this.pose, uLivF: this.tiles, uPxSize: 2 * Math.tan(C.fov / 2) / R.H, uBakedAO: this.model.stats.baked ? 1 : 0, uCabinAmb: CABIN_SKY_SHARE, uCabinSun: this.tau, uDeckAmb: DECK_SKY_SHARE, uDeckSun: DECK_SUN_T, uDeckX: this.deckX, uDeckRamp: this.deckRamp,
      uRivet: this.rivet, uDepthStep: 3 / (C.near * 16777216) };
  }
  draw() {
    const p = this.R.pass || { kind: 'near' };
    for (const r of this.ranges[p.kind === 'shadow' ? p.cascade : p.kind === 'far' ? 3 : 4]) { const L = this.lev[r.l]; if (!L) continue; gl.bindVertexArray(L.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 8, r.off); gl.drawElementsInstanced(gl.TRIANGLES, L.count, L.type, 0, r.n); this.stats.draws++; this.stats.triangles += L.count / 3 * r.n; }
  }
}
/** Angle of a blade at rest in the disc's basis (detailed.js discGeo): the phase of the blades' vertices folded by their number. */
function bladePhase(model, r, G) {
  const a = r.disc.axis, t1 = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], u0 = X(a, t1), l = Math.hypot(...u0), u = u0.map(v => v / l), w = X(a, u), n = r.disc.n || 2; let c = 0, s = 0;
  for (const q of G) if (q.fade && q.rotor >= 0 && q.lv[0] && (q.mover === r.mover || r.blades.includes(q.mover))) { const d = q.lv[0]; for (const v of d.idx) { const p = [0, 1, 2].map(k => d.pos[v * 3 + k] - r.disc.centre[k]), x = p[0] * u[0] + p[1] * u[1] + p[2] * u[2], y = p[0] * w[0] + p[1] * w[1] + p[2] * w[2], f = Math.atan2(y, x) * n, g = Math.hypot(x, y); c += Math.cos(f) * g; s += Math.sin(f) * g; } }
  return Math.atan2(s, c) / n;
}

// ---------------------------------------------------------------- one aircraft
export class FleetAircraft extends DetailedAircraft {
  constructor(T, { entry, key = null, masked = false, livery = null, now = null, ...o } = {}) {
    super(T, o); if (now) { this.m = now; this.res = resources(now); this.loaded = true; } this.entry = entry; const k = key != null ? key : 'aircraft ' + Math.random(); this.livery = livery || liveryFor(entry, k, { masked }); this.habit = habitsFor(k, { masked });   // (the key goes into the draw and is not kept here)
    this.fleetProg = installFleetPrograms(this.R); this.level = null; this.flapRate = entry.flapRate || (entry.look && entry.look.flapRate) || this.flapRate; this.rotorAng = entry.livery === 'heli' ? 0 : this.habit.prop * TAU; this.tailAng = this.habit.prop * TAU; this.rotorOff = false; this.stopped = null; this.engines = null; this.spins = null;
    this.noseRest = 0; this._in = 1; this._row = null; this._lev = []; this._bb = null; this._d = 0; this._s = 0; this._sig = null; this._still = 0; this._run = 0;
    const p = this.entry.livery === 'single' ? 0.55 + 0.45 * this.habit.elevator : 0; this.hang = p;
  }
  liveryText() { return liveryName(this.livery); }
  /** Speed (rad/s) of one of the batch's rotors, a tail rotor's its own (the main rotor's times the ratio); engines: [port, starboard] where two fans have speeds of their own (js/live/aircraft.js). */
  speedOf(r) { return Math.abs(r.role === 'fan' && this.engines ? this.engines[r.side] || 0 : (this._run || this.rotor) * (r.role === 'tail' ? r.ratio : 1)); }
  /** How a parked aircraft was left: its nose wheel stands a few degrees off, until it moves. */
  park() { this.noseRest = this.habit.nose * 8; return this; }
  get batch() { return this._batch || (this.loaded ? this._batch = FleetBatch.of(this.m, this.R) : null); }
  get main() { const r = this.res && (this.res.rotors || (this.res.rotors = rotorsOf(this.m, this.res.kin))); return r ? r.find(q => q.role === 'main') : null; }
  state() {
    const r = this.main, s = super.state(), low = this.groundRef == null || this.pos[1] - this.groundRef < 0.03, sp = smooth((this._v - 12) / 18), dr = this.hang * (this.m ? this.m.elevatorDroop || 0 : 0), droop = dr && low ? dr * (1 - sp) * (1 - Math.min(1, Math.abs(this.ctl.pitch))) : 0;
    s.pitch = this.ctl.pitch - droop; s.noseRest = this.noseRest; s.spins = this.spins; if (r) { s.rotorAng = this.rotorAng; s.tailAng = this.tailAng; s.rotorK = Math.min(1.1, Math.abs(this._run) / (r.run || 42)); } return s;
  }
  step(dt) {
    const a0 = this.rotorAng; super.step(dt); if (!(dt > 0)) return; const r = this.loaded ? this.main : null;
    if (r) {   // the main rotor: its speed is given; let run down, it comes to rest fore and aft (three blades or more: where the aircraft's own habit leaves it) instead of anywhere
      const n = r.disc ? r.disc.n : 2, st = TAU / n, rest = n > 2 ? this.habit.rotor * st : 0; let w = this.rotor;
      if (w < 2 && (this.rotorOff || w === 0)) {
        if (this.stopped == null) { this.stopped = rest; if (this._run > 0) { this.stopped = rest + Math.ceil((a0 - rest) / st) * st; if (this.stopped - a0 < 0.35) this.stopped += st; } else this.rotorAng = rest; }
        const left = this._run > 0 ? this.stopped - a0 : 0; w = left > 1e-3 ? Math.min(this._run, 2, Math.max(0.12, left * 0.9)) : 0; this.rotorAng = left > 1e-3 ? Math.min(this.stopped, a0 + w * dt) : this.stopped;
      } else this.stopped = null;
      this._run = w; this.tail = this.tail || (this.res.rotors.find(q => q.role === 'tail') || { ratio: 6 }).ratio; this.tailAng = (this.tailAng + w * this.tail * dt) % TAU; }
    else this._run = this.rotor;
    if (this.loaded && this.engines) { const F = (this.res.rotors || []).filter(q => q.role === 'fan'); if (F.length > 1) { const S = this.spins = this.spins || {}; for (const q of F) { const w = this.engines[q.side] || 0, id = this.m.parts[q.mover].id; S[id] = ((S[id] || 0) + (Math.abs(w) > PROP_BLUR[1] ? Math.sign(w) * 2.5 : w) * dt) % TAU; } } }   // (above the blur's speed the slow apparent angle: detailed.js state)
    if (this.noseRest && this._v > 0.3) { this.noseRest *= Math.exp(-dt / 0.8); if (Math.abs(this.noseRest) < 0.05) this.noseRest = 0; }
    if (!this.loaded) this._in = 0; else if (this._in < 1) this._in = this._ph ? Math.min(1, this._in + dt / SWAP_S) : 1;
  }
  /** Levels at a pixel size s (m a pixel): [[level, fade]]; fade > 0: drawn in the pattern's pixels up to it, < 0: in the others. */
  static levelsAt(s) { let l = 0; for (let k = 0; k < 3; k++) { const t = (s / LEVEL_PX[k] - FADE[0]) / (FADE[1] - FADE[0]); if (t <= 0) return [[l, 1]]; if (t < 1) return [[l, -t], [l + 1, t]]; l = k + 1; } return [[l, 1]]; }
  items(camPos) {
    if (!this.loaded || !this.fleetProg) { if (!this.loaded) this._ph = true; return super.items(camPos); }
    const B = this.batch, R = this.R, m = this.m, res = this.res, frame = R.sceneFrame || 0; this.model = this.basis(); const cw = xform(this.model, B.centre), d = camPos ? Math.hypot(camPos[0] - cw[0], camPos[1] - cw[1], camPos[2] - cw[2]) : 0; if (d > this.lodDist) return [];
    const px = lightPx(camPos) || (R.curCam && R.H ? 2 * Math.tan(R.curCam.fov / 2) / R.H : 0.0008), s = this._s = px * Math.max(1, d - B.radius), lev = this._lev = this.level ? [[LEVELS.indexOf(this.level), 1]] : FleetAircraft.levelsAt(s); this._d = d; this._casts = d < this.shadowDist && this.alpha > 0;
    if (this._row == null) { this._row = B.alloc(this); this._data = new Float32Array(B.width * 4); this._cm = new Float32Array(B.groups.length * 12); this._pm = new Float32Array(B.groups.length * 12); this._sig = null; this._has = false; }
    const alpha = Math.max(0, Math.min(1, this.alpha == null ? 1 : +this.alpha)), swap = this._in < 1, S = this.state(), out = [];
    // ---- has anything changed since the last frame? (a parked aircraft: no matrix, no upload)
    const air = !(this.groundRef == null || this.pos[1] - this.groundRef < 0.03), W = B.rotors.map(r => this.speedOf(r)), blur = B.rotors.map((r, k) => { const [a, b] = blurOf(r); return this.propBlur ? Math.min(1, Math.max(0, (W[k] - a) / (b - a))) : 0; }), code = this.livery.layout + this.livery.palette;
    const sig = [...this.model, alpha, this._in, this.groundRef == null ? -1e4 : this.groundRef, S.gear, S.flaps, S.rotorAng, S.tailAng, S.rotorK, S.bladePitch, S.roll, S.pitch, S.yaw, S.stabTrim, S.ailTrim, S.rudTrim, S.spoiler, S.noseRest, ...blur, ...(this.spins ? Object.values(this.spins) : []), ...(this.wheels ? Object.values(this.wheels) : []), ...(S.doors ? Object.values(S.doors) : [])], old = this._sig;
    let same = !!old && old.length === sig.length && this._code === code; if (same) for (let i = 0; i < sig.length; i++) if (old[i] !== sig[i]) { same = false; break; } this._sig = sig; this._code = code;
    this._still = same ? this._still + 1 : 0;
    if (this._still < 2) this.fill(B, S, { alpha, swap, air, W, blur });   // (one frame more after the last move: last frame's matrices are this frame's)
    // ---- the batch's own item, then what is blended: glass (L0, L1), panel lines (L0), discs
    const it = B.add(this, frame); if (it) out.push(it); const M = (i) => this.m44(this._cm, i), Mp = (i) => this.m44(this._has ? this._pm : this._cm, i), ref = this.groundRef != null ? this.groundRef : undefined, a = swap ? alpha * this._in : alpha, bb = this._bb, pxs = () => 2 * Math.tan(R.curCam.fov / 2) / R.H;
    for (const [l, f] of lev) { if (l > 1) continue; const Gm = B.glass[l];
      for (let i = 0; i < Gm.length; i++) { if (!Gm[i] || !this.shown(B, i)) continue; const c = xform(this.model, [0, (m.bbox[4] + m.bbox[1]) / 2, 0]), key = (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]) - 0.01, U = () => ({ uMat: B.mat, uRange: R.curRange || [0, 1e9], uVeilSun: GLASS_VEIL_SUN, uVeilSunWs: B.veil, uVeilSunSide: GLASS_VEIL_SUN_SIDE, uPxSize: pxs(), uLevFade: f });
        const g = { mesh: Gm[i], prog: 'acglassf', blend: 'alpha', bothPasses: true, model: M(i), prevModel: Mp(i), bbox: bb, castShadow: false, uniforms: U, alpha: a }; if (ref !== undefined) g.groundRef = ref;
        out.push({ ...g, cullFront: true, sortKey: (cp) => key(cp) + 0.001 }, { ...g, sortKey: key }); }
      const la = l === 0 ? a * (1 - smooth((s - SEAM_FADE[0]) / (SEAM_FADE[1] - SEAM_FADE[0]))) : 0; if (la > 0.01 || (this.level === 'L0' && l === 0)) for (const i of B.lines) { const g = { mesh: B.lineMesh[i], prog: 'aclinef', blend: 'alpha', bothPasses: true, model: M(i), prevModel: Mp(i), bbox: bb, castShadow: false, noCull: true, sortKey: () => 1e8, alpha: this.level ? a : la,
        uniforms: () => ({ uMat: B.mat, uLivF: B.tiles, uLiv: [this._data[2], this._data[3]], uRange: R.curRange || [0, 1e9], uPxScale: pxs(), uPxSize: pxs(), uBakedAO: m.stats.baked ? 1 : 0, uAoOpen: this._data[(1 + 7 * i + 6) * 4], uCabinAmb: 1, uCabinSun: 1, uDeckAmb: 1, uDeckSun: 1, uDeckPlane: [0, 0, 0, -1e4], uDeckRamp: 1 }) }; if (ref !== undefined) g.groundRef = ref; out.push(g); } }
    B.rotors.forEach((r, k) => { const D = r.disc; if (!D || !B.discs[k] || D.R * 2 < 1.5 * s) return; const on = blur[k]; if (on <= 0) return;
      const par = res.kin.up[r.mover], P = this._pose[par], Md = par >= 0 && P ? m4.mul(this.model, P) : this.model, pb = this.prevModel || this.model, Mdp = par >= 0 && P ? m4.mul(pb, P) : pb, c = xform(Md, D.centre), g = { mesh: B.discs[k], blend: 'alpha', bothPasses: true, model: Md, prevModel: Mdp, bbox: bb, castShadow: false, noCull: true, alpha: a, sortKey: (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]) };
      if (!r.geo) { const U = { uDisc: on, uDiscAng: this.discAng * Math.sign(this.rotor || 1), uBlades: D.fan ? 0 : D.n }; out.push({ ...g, prog: 'acdisc', uniforms: () => Object.assign({ uRange: R.curRange || [0, 1e9] }, U) }); }
      else { const main = r.role === 'main', st = TAU / (D.n || 2), kk = S.rotorK, half = 0.5 * W[k] * SHUTTER;
        const U = { uDisc: on, uCtr: r.geo.origin, uAxis: D.axis, uCone: main ? (-r.droop + (r.cone + r.droop) * kk * kk) * Math.PI / 180 : 0, uThick: r.geo.thick, uSector: [r.phase + (r.role === 'tail' ? this.tailAng : this.rotorAng), half, st, AFTER * Math.min(1, 2 * half / st * 4)], uBlade: [r.geo.rough, r.geo.spec], uBlades: B.blades[k] }; out.push({ ...g, prog: 'acrotor', uniforms: () => Object.assign({ uRange: R.curRange || [0, 1e9] }, U) });
        if (r.role !== 'tail' && this._casts) { const q = this.rotorShadow(c, s, D.R, main); if (q) out.push({ ...g, prog: 'acrotsh', bbox: q.bbox, alpha: a * q.k, sortKey: () => 1e11, uniforms: () => Object.assign({ uRange: R.curRange || [0, 1e9], uFloor: this.groundRef }, U) }); } } });
    if (swap) { const p = this.syncPlaceholder(); if (p) { p.alpha = alpha * (1 - this._in); for (const i of p.items(camPos)) { if (p.alpha < 0.5) i.castShadow = false; out.push(i); } } }   // the stand-in goes in the pixels the model does not have yet
    return out;
  }
  /** Where the shadow of a turning main rotor or propeller lies (c: its hub) and how much of it is drawn: { bbox, k }, or null. It is a few percent of the light, so it goes where a pixel is some 0.1 m; and the ground is taken as level from the
   *  aircraft on, so it goes where the sun carries it more than 25 to 40 m away. */
  rotorShadow(c, s, r, flat = true) {
    const L = this.R.light && this.R.light.sunDir, y = this.groundRef; if (!L || L[1] < 0.03 || y == null || y < -1000) return null; const h = (c[1] - y) / L[1], x = c[0] - L[0] * h, z = c[2] - L[2] * h, k = (1 - smooth((Math.hypot(x - c[0], z - c[2]) - 25) / 15)) * (1 - smooth((s - LEVEL_PX[1]) / LEVEL_PX[1])), e = flat ? 1.3 * r : r * (1.2 + 1 / L[1]);   // (a disc that stands upright throws a long shadow)
    return k > 0.01 ? { k, bbox: [x - e, y - 0.5, z - e, x + e, y + 0.5, z + e] } : null;
  }
  shown(B, i) { return this._data[(1 + 7 * i) * 4 + 3] !== 0 || this._data[(1 + 7 * i) * 4] !== 0 || this._data[(1 + 7 * i) * 4 + 1] !== 0; }
  m44(A, i) { const o = i * 12; return Float32Array.from([A[o], A[o + 4], A[o + 8], 0, A[o + 1], A[o + 5], A[o + 9], 0, A[o + 2], A[o + 6], A[o + 10], 0, A[o + 3], A[o + 7], A[o + 11], 1]); }
  /** The aircraft's row of the pose texture (js/aircraft/detailed.js AC_VS): pose, last frame's pose, what shows. */
  fill(B, S, { alpha, swap, air, W, blur }) {
    const m = this.m, G = B.groups, D = this._data, C = this._cm, P = this._pose = this.res.kin.pose(S), prevBasis = this.prevModel || this.model, seq = gearSequence(this.gear), V = m.livery, put = (A, o, M) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) A[o + r * 4 + c] = M[c * 4 + r]; };
    const shut = (mv) => { const pv = mv >= 0 && m.parts[mv].pivot; return !pv ? 0 : pv.kind === 'gear_door' ? 1 - ((pv.seq || (pv.rest ? 'down' : 'transit')) === 'down' ? seq.doorDown : seq.door) : pv.kind === 'gear' ? GEAR_STOWED_AO * seq.leg : 0; };
    D[0] = swap ? -Math.max(0.001, this._in) * alpha : alpha; D[1] = this.groundRef == null ? -1e4 : this.groundRef; D[2] = B.liv0 + (V.layoutRow[this.livery.layout] ?? 0); D[3] = B.liv0 + (V.paletteRow[this.livery.palette] ?? 0);
    const tmp = new Float32Array(12);
    for (let i = 0; i < G.length; i++) { const g = G[i], o = (1 + 7 * i) * 4, Mg = g.mover >= 0 && P[g.mover] ? m4.mul(this.model, P[g.mover]) : this.model; put(C, i * 12, Mg);
      const r = g.rotor >= 0 ? B.rotors[g.rotor] : null, fastR = !!r && W[g.rotor] >= blurOf(r)[0], bl = r ? blur[g.rotor] : 0;
      let on = 1; if (g.show === 'ground') on = air ? 0 : 1; else if (g.show === 'air') on = air ? 1 : 0; else if (g.show === 'slow' || g.show === 'fast') on = ((r && r.disc && r.disc.fan ? bl >= 1 : bl >= 0.5) ? 'fast' : 'slow') === g.show ? 1 : 0;
      if (g.fade && r && r.geo) on *= 1 - bl; else if (g.fade && r && bl >= 1) on = 0;
      if (on <= 0) { D.fill(0, o, o + 28); continue; }
      put(D, o, Mg); if ((r && fastR) || (g.wheel && this.wheels)) { put(tmp, 0, g.mover >= 0 && P[g.mover] ? m4.mul(prevBasis, P[g.mover]) : prevBasis); D.set(tmp, o + 12); } else D.set((this._has ? this._pm : C).subarray(i * 12, i * 12 + 12), o + 12);   // (what turns fast carries the aircraft's motion only: detailed.js items)
      D[o + 24] = shut(g.mover); D[o + 25] = on; D[o + 26] = D[o + 27] = 0; }
    const b = B.box, bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let k = 0; k < 8; k++) { const p = xform(this.model, [k & 1 ? b[3] : b[0], k & 2 ? b[4] : b[1], k & 4 ? b[5] : b[2]]); for (let j = 0; j < 3; j++) { bb[j] = Math.min(bb[j], p[j]); bb[j + 3] = Math.max(bb[j + 3], p[j]); } } this._bb = bb;
    B.dirty.add(this);
  }
  commit() { if (this._pm) { this._pm.set(this._cm); this._has = true; } super.commit(); }
  dispose() { if (this._batch) this._batch.release(this); super.dispose(); }
}
