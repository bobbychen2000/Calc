// SHA Live 3D airfield lights (new): approach lights with running flashers, threshold and wing bars, runway edge / centreline / end lamps, PAPI, taxiway centreline and
// edge lamps, stop bars, guard lights and runway status lights. The lamps come from data/sha_airfield_lights.js (tools/airport/build_lights.py: CAAC MH 5001-2021 clauses and
// AIP (mirror) facts as noted in docs/; every place, intensity and state is inferred). Report: docs/phase5/lights.md.
//
// How it is drawn. All lamps are one static instance buffer and one draw call (two on a frame with a far range). The vertex shader does the work per lamp: the beam (azimuth,
// elevation), the colour of the side the camera is on, the PAPI colour from the camera's elevation angle, the flash sequence, the extinction of the air, the size on the screen.
// JavaScript only fills one level per group (uGrp) and one stage per kind each frame. Small bodies (lamps, boxes) exist near the camera only.
//   brightness: illuminance I T / d2 of the lamp, spread over the drawn spot (never smaller than MIN_PX; a spot that is enlarged keeps its energy), x exposure. By day and at
//   sunset a camera sees little more than that (RESP.day lifts faint far lamps about twice, near ones hardly, as glare does in a lens [inf]): approach and runway lamps along their beam, of the taxiway lamps next to nothing. At night the eye's response for point lights takes
//   over (Stevens' power law, exponent RESP.night[1]), then a soft ceiling per colour; what the ceiling cuts makes the spot a little larger, at most RESP.grow x [inf].
//   depth: the lower half of a spot lies under the ground plane as seen from a low camera, so a corner below the horizon line takes the depth of the ground it covers.
// When (inf): on when the sun is below ON_EL deg or the visibility is under ON_VIS m; the approach lights and the PAPI of the landing runway also by day. The runway in use
// (app.traffic.runway(), else app.runwayMode()) decides which ends are lit. Stop bars open for an aircraft that is moving at them; the runway status lights follow the
// simulated traffic. Everything is a function of the scene time, the environment and the traffic of the frame: the same frame gives the same picture.
// In the page: SHA.lights = {info(), force('auto' | 'on' | 'off'), gain (display factor, 1), screens (the visual screens beyond 18R/36L: true), landing (null | ['36R']), levels()}; ?lights=0 switches the package off.
import { registerExtension } from './ext.js';
import { Mesh } from '../gl.js';
import { Geo } from '../geom.js';
import { m4 } from '../math.js';

const ON_EL = 6, ON_VIS = 5000;                      // [inf] rule of the task: sun below 6 deg or visibility under 5 km
const MIN_PX = 2.2, REF_H = 860;                     // smallest half width of a spot (px) up to REF_H lines; above it grows with the picture, so a larger picture shows the same lights
const RESP = { day: [1.6, 0.8], night: [6.0, 0.4], from: [0.5, -5.5], grow: 2.3 };   // [inf] v = gain (physical display value)^exponent: `day` until the sun is at from[0] deg, `night` below from[1]; at night a lamp at 3 km stays a point, one at 100 m does not become a disc
const MAX = 128;                                     // groups
const CAP = [0, 11, 5.5, 2.5, 3.2, 2.8];             // soft ceiling per colour (display units before the tone curve): coloured lamps stay coloured
const RGB = [[0, 0, 0], [1, 0.90, 0.74], [1, 0.60, 0.07], [1, 0.030, 0.014], [0.035, 1, 0.24], [0.07, 0.20, 1]];   // [inf] linear colours inside the usual chromaticity areas
const POOL = { redl: [2.6, 1.7, 0.050], wbar: [2.2, 1.7, 0.050], tedge: [1.7, 1.7, 0.055], rcll: [4.2, 0.55, 0.040], tcl: [3.4, 0.5, 0.050], tclc: [2.6, 0.8, 0.050], stop: [3.0, 0.7, 0.060], thr: [4.0, 0.8, 0.045], rend: [3.6, 0.8, 0.045], als: [3.6, 0.6, 0.035] };   // light on the pavement: half length along the beam, half width (m), level [inf]
const TIERS = { low: { bodyR: 120, inset: 0, pool: 0 }, medium: { bodyR: 200, inset: 60, pool: 160 }, high: { bodyR: 300, inset: 90, pool: 260 }, ultra: { bodyR: 500, inset: 140, pool: 420 } };
const F = (v) => (+v).toFixed(5), vec = (a) => `vec${a.length}(${a.map(F).join(',')})`;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const HEAD = (nk) => `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos;
layout(location=5) in vec4 iM0;   // x, y, z, extra
layout(location=6) in vec4 iM1;   // kind, front colour, back colour, group
layout(location=7) in vec4 iM2;   // beam direction (x, z), 1 = all round, flash offset (s)
uniform vec4 uGrp[${MAX / 4}]; uniform vec4 uKA[${nk}]; uniform vec4 uKB[${nk}];   // A: cd, half azimuth, half elevation (deg), lens (m); B: beam axis elevation, cd all round, stage, flash (1 sequence, 2 in turn)
uniform vec2 uRange; uniform vec3 uCamDir; uniform float uExpo; uniform float uGroundY;
const vec3 RGBS[6] = vec3[6](${RGB.map(vec).join(',')}); const float CAPS[6] = float[6](${CAP.map(F).join(',')});
float lampFlash(float mode, float extra, float off){
  if (mode < 0.5) return 1.0;
  if (mode < 1.5) { float x = mod(uTime - off, 0.5); return x < 0.045 ? 1.0 : exp(-(x - 0.045) / 0.008); }    // two a second; the tail is the eye's (and a camera's) persistence
  float x = fract(uTime * 0.8 + 0.5 * extra); return smoothstep(0.0, 0.10, x) * (1.0 - smoothstep(0.50, 0.62, x));   // 48 a minute, in turn, a lamp's warm-up
}`;
const VS = (nk, tint) => `${HEAD(nk)}
uniform vec3 uCamRight; uniform vec3 uCamUp; uniform float uPx; uniform float uMinPx; uniform vec2 uResp;   // uPx: world size of a pixel at 1 m
out vec2 vQ; out vec3 vCol; out vec2 vShape;
void main(){
  int k = int(iM1.x + 0.5), g = int(iM1.w + 0.5); vec4 A = uKA[k], B = uKB[k]; float on = uGrp[g >> 2][g & 3];
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vClip = vPrevClip = gl_Position; vQ = aPos.xy; vCol = vec3(0.0); vShape = vec2(0.0);
  if (on <= 0.0005) return;
  vec3 p = iM0.xyz, v = uCamPos - p; float d = max(length(v), 0.05), vd = -dot(v, uCamDir);
  if (vd <= uRange.x || vd > uRange.y) return;
  float el = degrees(asin(clamp(v.y / d, -1.0, 1.0))), c = dot(v.xz, iM2.xy), s = abs(v.x * iM2.y - v.z * iM2.x);
  bool rnd = iM2.z > 0.5; int col = int((c >= 0.0 || rnd ? iM1.y : iM1.z) + 0.5); if (col == 0) return;
  float q = length(vec2(rnd ? 0.0 : degrees(atan(s, abs(c))) / A.y, (el - B.x) / A.z));
  float beam = q < 1.0 ? 1.0 - 0.45 * q * q : 0.55 * exp(-2.3 * (q - 1.0));                                   // half intensity at the edge of the main beam, a soft skirt outside it
  vec3 rgb = RGBS[col]; float fcd = col == 2 || col == 4 ? 0.4 : col == 3 ? 0.15 : 1.0, cap = CAPS[col];
  ${tint}
  float I = (A.x * fcd * beam + B.y * min(1.0, 0.25 + fcd)) * B.z * on * lampFlash(B.w, iM0.w, iM2.w);
  float T = exp(-uAirB.g * airPath(uCamPos.y, p.y, d));
  float px = uPx * d, sm = uMinPx * (B.w > 0.5 && B.w < 1.5 ? 2.3 : 1.6) * px, sl = A.w * 1.7, S = max(sm, sl);
  float x = I * T / (0.143 * S * S) / 6665.0 * uExpo; float u = uResp.x * pow(max(x, 0.0), uResp.y); if (u < 0.012) return;      // (6665 cd/m2 = one unit of scene radiance)
  float w = cap * (1.0 - exp(-u / cap)); S *= min(pow(max(u / w, 1.0), 0.45), ${F(RESP.grow)});
  vCol = rgb * w / uExpo; vShape = vec2(smoothstep(1.3, 3.0, sl / sm), 0.05 + 0.05 * (1.0 - T) + 0.03 * smoothstep(cap, 4.0 * cap, u));
  vec3 r = -v + (uCamRight * aPos.x + uCamUp * aPos.y) * S; vec4 cp = uViewProj * vec4(r, 1.0);
  float hit = r.y < -1e-4 ? (uGroundY + 0.03 - uCamPos.y) / r.y : 1e9; float pull = min(1.0 - min(0.02, 0.6 / d), max(hit, 0.0) * 0.992);
  vec4 cq = uViewProj * vec4(r * pull, 1.0); cp.z = clamp(cq.z / max(cq.w, 1e-3), -0.99999, 0.99999) * cp.w; if (cq.w < 1e-3) cp.z = -0.99999 * cp.w;
  vClip = cp; vPrevClip = cp; gl_Position = cp;
}`;
// PAPI: the camera's elevation angle against the unit's setting angle; 3 minutes of arc wide, pink inside (MH 7.3 gives the 3 deg slope; the width inf). Red passes less light.
const PAPI = (k) => `if (k == ${k}) { float w = smoothstep(-0.025, 0.025, el - iM0.w); rgb = mix(vec3(1.0, 0.030, 0.014), RGBS[1], w); fcd = mix(0.22, 1.0, w); cap = mix(3.0, 8.0, w); if (el < 0.05) return; }
  if (B.w > 0.5 && B.w < 1.5) { rgb = vec3(0.86, 0.94, 1.0); cap = 20.0; }`;   // (a flasher: a cooler, much brighter point)
const FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip; in vec2 vQ; in vec3 vCol; in vec2 vShape;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){
  float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; float r = sqrt(r2);
  float core = mix(exp(-r2 * 22.0), 1.0 - smoothstep(0.24, 0.36, r), vShape.x), halo = (exp(-r2 * 5.0) - 0.0067) * vShape.y;
  oColor = vec4(vCol * (core + halo), 0.0); oAux = vec4(0.0);
}`;
const POOL_VS = (nk) => `${HEAD(nk)}
uniform vec4 uKP[${nk}]; uniform vec2 uPool;   // half length, half width, level; uPool: reach (m), night
out vec2 vQ; out vec3 vCol;
void main(){
  int k = int(iM1.x + 0.5), g = int(iM1.w + 0.5); vec4 P = uKP[k]; float on = uGrp[g >> 2][g & 3];
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vClip = vPrevClip = gl_Position; vQ = aPos.xy; vCol = vec3(0.0); float d = length(uCamPos - iM0.xyz);
  if (P.z <= 0.0 || on <= 0.0005 || d > uPool.x) return;
  vec3 f = iM1.y > 0.5 ? RGBS[int(iM1.y + 0.5)] : vec3(0.0), b = iM1.z > 0.5 ? RGBS[int(iM1.z + 0.5)] : vec3(0.0); float two = iM1.y > 0.5 && iM1.z > 0.5 ? 1.0 : 0.0;
  vec3 col = two > 0.5 ? 0.5 * (f + b) : f + b; vec2 dir = iM1.y > 0.5 ? iM2.xy : -iM2.xy; float L = iM2.z > 0.5 ? P.y : P.x;
  vec2 o = dir * (aPos.y * L + (1.0 - two) * (iM2.z > 0.5 ? 0.0 : 0.8 * L)) + vec2(-dir.y, dir.x) * aPos.x * P.y; vec3 wp = vec3(iM0.x + o.x, uGroundY + 0.03, iM0.z + o.y);
  vCol = col * P.z * uPool.y * on * (1.0 - smoothstep(0.55, 1.0, d / uPool.x)); emitClip(wp, wp);
}`;
const POOL_FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip; in vec2 vQ; in vec3 vCol;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){ float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; oColor = vec4(vCol * (exp(-r2 * 4.0) - 0.0183), 0.0); oAux = vec4(0.0); }`;

// ------------------------------------------------------------------------------------------------ bodies (near the camera only) [inf: shapes]
const ORANGE = [0.62, 0.17, 0.025], YELLOW = [0.70, 0.40, 0.03], ALU = [0.52, 0.53, 0.54], DARK = [0.045, 0.047, 0.05], GLASS = [0.30, 0.32, 0.33], CONC = [0.42, 0.41, 0.39];
const PAINT = [0.45, 0, 0, 0], METAL = [0.35, 0.8, 0, 0], ROUGH = [0.9, 0, 0, 0], LENS = [0.08, 0, 20, 0.02];
const at = (x, y, z) => m4.translate(x, y, z);
/** elevated lamp, 0.36 m high: base plate, thin breakable stem, head, dome (its colour comes with the instance, iData) */
function lampBody() {
  const G = new Geo(); G.lathe([[0, 0.03], [0.15, 0.03], [0.16, 0]].reverse(), 12, DARK, ROUGH); G.lathe([[0.028, 0.02], [0.028, 0.20]], 8, YELLOW, PAINT);
  G.lathe([[0.03, 0.19], [0.075, 0.21], [0.08, 0.27], [0.066, 0.28]], 12, ALU, METAL); G.lathe([[0.064, 0.28], [0.062, 0.335], [0.045, 0.362], [0.0, 0.372]], 12, [1, 1, 1], LENS); return G;
}
/** inset lamp: a steel ring almost flush with the pavement, two lens windows */
function insetBody() {
  const G = new Geo(); G.lathe([[0.155, 0], [0.12, 0.012], [0.0, 0.014]], 14, [0.20, 0.20, 0.205], [0.42, 0.7, 0, 0]);
  for (const s of [-1, 1]) G.box([0.05 * s - 0.018, 0.010, -0.045], [0.05 * s + 0.018, 0.019, 0.045], [1, 1, 1], LENS); return G;
}
/** runway guard light: two amber lamps with hoods on a black board, facing +x */
function guardBody() {
  const G = new Geo(); G.box([-0.25, 0, -0.35], [0.25, 0.05, 0.35], CONC, ROUGH); for (const z of [-0.18, 0.18]) G.lathe([[0.03, 0.04], [0.03, 0.78]], 8, YELLOW, PAINT, at(0, 0, z));
  G.box([-0.05, 0.76, -0.45], [0.03, 1.24, 0.45], DARK, PAINT);
  for (const z of [-0.22, 0.22]) { const M = m4.mul(at(0.03, 1.0, z), m4.rotZ(-Math.PI / 2)); G.lathe([[0.125, 0], [0.13, 0.14]], 14, DARK, PAINT, M); G.lathe([[0.115, 0.02], [0.08, 0.045], [0.0, 0.055]], 14, [0.75, 0.42, 0.05], [0.1, 0, 0, 0.02], M); } return G;
}
/** PAPI unit: a long flat box on four legs, three lens windows towards the approach (+x) */
function papiBody() {
  const G = new Geo(); G.box([-0.9, 0, -0.85], [0.75, 0.06, 0.85], CONC, ROUGH); for (const x of [-0.6, 0.42]) for (const z of [-0.5, 0.5]) { G.lathe([[0.035, 0.05], [0.035, 0.70]], 8, ALU, METAL, at(x, 0, z)); G.lathe([[0.09, 0.06], [0.09, 0.09]], 10, ALU, METAL, at(x, 0, z), true); }
  G.box([-0.75, 0.70, -0.62], [0.55, 1.03, 0.62], ORANGE, PAINT); G.box([-0.75, 1.03, -0.64], [0.68, 1.055, 0.64], ORANGE, PAINT); G.box([0.55, 0.735, -0.55], [0.562, 0.99, 0.55], DARK, [0.3, 0, 0, 0]);
  for (const z of [-0.36, 0, 0.36]) G.lathe([[0.10, 0], [0.085, 0.02], [0, 0.028]], 14, GLASS, [0.05, 0, 0, 0], m4.mul(at(0.56, 0.86, z), m4.rotZ(-Math.PI / 2))); return G;
}
/** a steel frame across a street for the rows that would stand on it: F = [foot, foot, height of its underside, of its top] (tools/airport/build_lights.py over_road), yaw matrix M at the first foot, local
 *  +x towards the second. Two lattice girders 1.6 m apart with a walkway between them, on two four-legged towers */
function frameBody(G, M, L, lo, hi) {
  const P = (x, y, z) => m4.mul(M, at(x, y, z)), STEEL = [0.55, 0.56, 0.57], bar = (a, b, r) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), h = Math.hypot(d[0], d[2]); G.lathe([[r, 0], [r, l]], 6, STEEL, METAL, m4.mul(P(...a), m4.mul(m4.rotY(Math.atan2(-d[2], d[0])), m4.rotZ(-Math.atan2(h, d[1]))))); };
  const n = Math.max(4, Math.round(L / 1.9)), q = L / n; for (const z of [-0.8, 0.8]) { bar([0, lo, z], [L, lo, z], 0.07); bar([0, hi, z], [L, hi, z], 0.07); for (let i = 0; i < n; i++) { bar([i * q, i & 1 ? hi : lo, z], [(i + 1) * q, i & 1 ? lo : hi, z], 0.035); bar([i * q, lo, z], [i * q, hi, z], 0.03); } bar([0, hi + 1.0, z], [L, hi + 1.0, z], 0.022); }
  for (let i = 0; i <= n; i += 2) { bar([i * q, lo, -0.8], [i * q, lo, 0.8], 0.04); bar([i * q, hi, -0.8], [i * q, hi, 0.8], 0.04); for (const z of [-0.8, 0.8]) bar([i * q, hi, z], [i * q, hi + 1.0, z], 0.02); } G.box([0, hi - 0.02, -0.45], [L, hi + 0.02, 0.45], STEEL, METAL, M);
  for (const x of [0.9, L - 0.9]) { G.box([x - 1.3, 0, -1.3], [x + 1.3, 0.35, 1.3], CONC, ROUGH, M); const f = [[-0.9, -0.95], [0.9, -0.95], [0.9, 0.95], [-0.9, 0.95]]; f.forEach(([a, b], i) => { bar([x + a, 0.3, b], [x + a, lo, b], 0.08); const [c, d] = f[(i + 1) % 4], m = Math.max(2, Math.round(lo / 1.9)); for (let k = 0; k < m; k++) { const y0 = 0.3 + (lo - 0.3) * k / m, y1 = 0.3 + (lo - 0.3) * (k + 1) / m; bar([x + (k & 1 ? c : a), y0, k & 1 ? d : b], [x + (k & 1 ? a : c), y1, k & 1 ? b : d], 0.028); bar([x + a, y1, b], [x + c, y1, d], 0.028); } }); }
}
/** a visual screen beyond a runway end: slanting red and white stripes towards the runway (local +z), a plain back with posts. L long, h high; local +x along it */
function screenBody(G, M, L, h, per) {
  const red = [0.40, 0.050, 0.040], white = [0.52, 0.51, 0.48], back = [0.20, 0.21, 0.22], POST = [0.26, 0.27, 0.28], P = (x, y, z) => m4.mul(M, at(x, y, z)), y0 = 0.5, H = h - y0, w = per / 2;
  for (let x = -H, i = 0; x < L; x += w, i++) {                                // a stripe: from (x, y0) to (x + H, h), cut at both ends of the screen
    const c = i & 1 ? white : red, p = [[x, 0], [x + w, 0], [x + w + H, H], [x + H, H]], cut = (q, s, e) => { const o = []; q.forEach((a, k) => { const b = q[(k + 1) % q.length], u = (a[0] - e) * s, v = (b[0] - e) * s; if (u >= 0) o.push(a); if ((u >= 0) !== (v >= 0)) { const t = u / (u - v); o.push([e, a[1] + (b[1] - a[1]) * t]); } }); return o; };
    const q = cut(cut(p, 1, 0), -1, L), T = (a) => { const v = [a[0], a[1] + y0, 0.06]; return [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]]; };
    for (let k = 2; k < q.length; k++) G.quad(T(q[0]), T(q[k - 1]), T(q[k]), T(q[k]), c, PAINT);
  }
  G.box([0, y0, -0.05], [L, h, 0.05], back, ROUGH, M);
  for (let x = 2; x < L; x += 5) { G.box([x - 0.12, 0, -0.35], [x + 0.12, h - 0.2, -0.05], POST, PAINT, M); G.box([x - 0.5, 0, -1.9], [x + 0.5, 0.35, 0.3], CONC, ROUGH, M); const a = Math.atan2(1.4, h * 0.62); G.lathe([[0.06, 0], [0.06, Math.hypot(1.4, h * 0.62)]], 6, POST, PAINT, m4.mul(P(x, 0.3, -1.7), m4.rotX(a))); }
}
/** one row of approach lamps with its flasher box on breakable masts: h = lamp height, half = half width of the row, from = the height its masts start at (the top of a frame); local +x towards the approach */
function rowBody(G, M0, h0, half, offs, from = 0) {
  const M = from ? m4.mul(M0, at(0, from, 0)) : M0, h = h0 - from, n = half > 5 ? 7 : 2, bar = Math.max(h - 0.12, 0.06), P = (x, y, z) => m4.mul(M, at(x, y, z)); const zs = Array.from({ length: n }, (_, i) => (n === 2 ? (i ? 1 : -1) * half * 0.72 : (i / (n - 1) * 2 - 1) * (half - 0.4)));
  for (const z of zs) {
    G.box([-0.22, 0, -0.22], [0.22, 0.05, 0.22], CONC, ROUGH, P(0, 0, z)); G.lathe([[0.045, 0.04], [0.036, bar]], 7, ORANGE, PAINT, P(0, 0, z));
    if (h > 1.6) { const a = Math.atan2(0.7, bar * 0.7); G.lathe([[0.022, 0], [0.022, Math.hypot(0.7, bar * 0.7)]], 5, ORANGE, PAINT, m4.mul(P(-0.7, 0.04, z), m4.rotZ(-a))); }
  }
  G.box([-0.035, bar - 0.035, -half - 0.1], [0.035, bar + 0.035, half + 0.1], ALU, METAL, M);
  for (const z of offs) { const L = m4.mul(P(0, h, z), m4.rotZ(-Math.PI / 2 + 0.096)); G.lathe([[0.0, -0.13], [0.05, -0.12], [0.085, -0.02], [0.092, 0.03]], 8, DARK, PAINT, L); G.lathe([[0.084, 0.02], [0, 0.026]], 8, GLASS, [0.05, 0, 0, 0], L); G.lathe([[0.02, -0.12], [0.02, -0.02]], 5, ALU, METAL, P(-0.05, 0, z)); }
  G.box([-0.86, bar - 0.09, -0.16], [-0.58, bar + 0.22, 0.16], ALU, [0.5, 0.3, 0, 0], M); G.box([-0.58, bar - 0.025, -0.03], [0, bar + 0.025, 0.03], ALU, METAL, M);   // the flasher's box behind the row
}

// ------------------------------------------------------------------------------------------------ build
const S = { D: null, on: false };
const yawM = (hdg) => m4.rotY((90 - hdg) * Math.PI / 180);   // local +x -> true heading hdg (x east, z south)
function build(ctx) {
  const D = window.SHA_AIRFIELD_LIGHTS, tier = TIERS[(ctx.quality && ctx.quality.name) || 'high'] || TIERS.high, lite = !!(ctx.quality && ctx.quality.lite);
  const kinds = Object.keys(D.kinds), kid = Object.fromEntries(kinds.map((k, i) => [k, i])), gid = Object.fromEntries(D.groups.map((g, i) => [g, i])); if (D.groups.length > MAX) throw new Error('more than ' + MAX + ' light groups');
  const day = new Set(['als', 'sfl', 'papi']), sets = D.sets.slice().sort((a, b) => (day.has(a.kind) ? 0 : 1) - (day.has(b.kind) ? 0 : 1)); const n = sets.reduce((q, s) => q + s.n, 0);   // (lamps that may be lit by day come first)
  const I = new Float32Array(16 * n), gy = ctx.groundY; let o = 0, nDay = 0; const body = { lamp: [], inset: [], guard: [], papi: [] };
  for (const s of sets) {
    const k = kid[s.kind], g = gid[s.group], d = s.d, fmax = s.kind === 'sfl' ? Math.max(...d.filter((_, i) => i % 7 === 6)) : 0; if (day.has(s.kind)) nDay += s.n;
    for (let i = 0; i < d.length; i += 7) {
      const [x, z, h, hd, cf, cb, ex] = d.slice(i, i + 7), a = hd < 0 ? 0 : hd * Math.PI / 180, dx = Math.sin(a), dz = -Math.cos(a); const flat = h < 0.05;
      I.set([x, gy + (flat ? 0.02 : h), z, ex, k, cf, cb, g, dx, dz, hd < 0 ? 1 : 0, s.kind === 'sfl' ? 0.42 * ex / (fmax + 1) : 0], o); o += 16;
      const row = [dx, 0, -dz, x, 0, 1, 0, gy, dz, 0, dx, z];   // rows of the matrix: local +x -> the beam, local +z -> to its right
      if (s.kind === 'papi') body.papi.push(row); else if (s.kind === 'rgl') { if (i % 14 === 0) body.guard.push([...row.slice(0, 3), (x + d[i + 7]) / 2, ...row.slice(4, 11), (z + d[i + 8]) / 2]); }
      else if (flat && !tier.inset) continue;
      else if (s.kind !== 'als' && s.kind !== 'sfl') (flat ? body.inset : body.lamp).push([...row, ...(s.kind === 'tedge' ? [0.03, 0.10, 0.55] : s.kind === 'wbar' ? [0.05, 0.40, 0.18] : flat ? [0.22, 0.23, 0.22] : [0.42, 0.42, 0.38])]);
      else if (flat) body.inset.push([...row, 0.22, 0.23, 0.22]);
    }
  }
  const quad = () => ({ pos: new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]) }), mesh = new Mesh(quad()); mesh.setInstances(I, n);
  const nk = kinds.length, KA = new Float32Array(4 * nk), KB = new Float32Array(4 * nk), KP = new Float32Array(4 * nk);
  kinds.forEach((k, i) => { const q = D.kinds[k]; KA.set([q.cd, q.half[0], q.half[1], q.lens], 4 * i); KB.set([q.toe, q.all, 1, k === 'sfl' ? 1 : k === 'rgl' ? 2 : 0], 4 * i); KP.set([...(POOL[k] || [0, 0, 0]), 0], 4 * i); });
  ctx.R.addProgram('aflight', VS(nk, PAPI(kid.papi)), FS); if (tier.pool) ctx.R.addProgram('aflpool', POOL_VS(nk), POOL_FS);
  // approach rows on masts: one mesh per end, built when the camera first comes within reach (about 30 ms)
  const masts = Object.values(D.masts).filter(m => m.rows.length).map(m => {
    const b = [1e9, gy, 1e9, -1e9, gy + 1, -1e9]; for (const [x, z, h, half] of m.rows) { b[0] = Math.min(b[0], x - half - 1); b[3] = Math.max(b[3], x + half + 1); b[2] = Math.min(b[2], z - half - 1); b[5] = Math.max(b[5], z + half + 1); b[4] = Math.max(b[4], gy + h + 1); }
    const mesh = () => { const G = new Geo(); for (const [x, z, h, half, onF] of m.rows) { const offs = [-2, -1, 0, 1, 2]; if (half > 5) for (let r = half; r > 3; r -= 2.5) offs.push(-r, r); rowBody(G, m4.mul(at(x, gy, z), yawM(m.hdg)), h, half, offs, onF ? m.frame[3] : 0); }
      if (m.frame) { const [a, c, lo, hi] = m.frame, L = Math.hypot(c[0] - a[0], c[1] - a[1]); frameBody(G, m4.mul(at(a[0], gy, a[1]), m4.rotY(Math.atan2(a[1] - c[1], c[0] - a[0]))), L, lo, hi); } return new Mesh(G.data()); };
    return { bbox: b, mesh, it: null };
  });
  for (const c of lite || tier === TIERS.low ? [] : D.screens || []) {   // the visual screens are the same kind of thing: a mesh made when the camera first comes near; red and white towards the runway
    const [a, b] = [c.a, c.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]), E = ctx.geo.RUNWAY_ENDS[c.end].end, face = (E[0] - a[0]) * (b[1] - a[1]) - (E[1] - a[1]) * (b[0] - a[0]) < 0 ? [a, b] : [b, a], [p, q] = face;
    masts.push({ far: true, bbox: [Math.min(a[0], b[0]) - 2, gy, Math.min(a[1], b[1]) - 2, Math.max(a[0], b[0]) + 2, gy + c.h, Math.max(a[1], b[1]) + 2], it: null, mesh: () => { const G = new Geo(); screenBody(G, m4.mul(at(p[0], gy, p[1]), m4.rotY(Math.atan2(p[1] - q[1], q[0] - p[0]))), L, c.h, c.stripe); return new Mesh(G.data()); } });
  }
  Object.assign(S, { D, on: true, tier, lite, kinds, kid, gid, n, nDay, mesh, I, quad, KA, KB, KP, kd: kinds.map(k => D.kinds[k]), grp: new Float32Array(MAX), body, masts, gy, near: null, items: null, force: 'auto', gain: 1, screens: true, landing: null, R: ctx.R });
  S.stop = D.holds.map((h, i) => { const a = h.hdg * Math.PI / 180; return { ...h, u: [Math.sin(a), -Math.cos(a)], g: gid['stop:' + i], lead: gid['lead:' + i], rel: gid['rel:' + i] }; });
  return { lamps: n, byKind: D.counts.by_kind, groups: D.groups.length, holds: S.stop.length, tier: ctx.quality && ctx.quality.name, src: 'inf' };
}

// ------------------------------------------------------------------------------------------------ state of the lights for this frame
function runwayUse(app) {
  const T = app.traffic, q = (T && T.runway && T.runway()) || (app.runwayMode && app.runwayMode()) || null; const arr = S.landing || (q && q.arr) || ['36R'], dep = (q && q.dep) || ['36L']; return { arr, dep, closed: (q && q.closed) || [] };
}
const STILL = new Set(['gate', 'parked', 'pushback', 'approach']);
/** stop bars and runway status lights from the simulated aircraft: 1 = lit */
function trafficState(app, use, lv) {
  const st = app.traffic && app.traffic.state && app.traffic.state(), GEO = app.geo; const bar = S.stop.map(() => 1), rel = S.stop.map(() => 0), thl = {}; for (const r of GEO.RUNWAYS) for (const e of r.ends) thl[e] = 0;
  if (st) for (const R of GEO.RUNWAYS) {
    const L = []; for (const a of st.aircraft) { if (STILL.has(a.phase)) continue; const [s, t] = GEO.rwyAlongAcross(R, a.x, a.z); if (Math.abs(t) < 320 && s > -4000 && s < R.len + 4000) L.push({ a, s, t: Math.abs(t), v: a.gs, h: [Math.sin(a.hdg * Math.PI / 180), -Math.cos(a.hdg * Math.PI / 180)] }); }
    S.stop.forEach((h, i) => {
      if (h.runway !== R.id) return; const hs = h.s ??= GEO.rwyAlongAcross(R, h.x, h.z)[0];
      for (const q of L) {
        if (!q.a.ground) { if (q.a.phase === 'final' && q.a.y - S.gy < 95 && q.t < 90) rel[i] = 1; continue; }
        const dx = q.a.x - h.x, dz = q.a.z - h.z, al = dx * h.u[0] + dz * h.u[1], ac = Math.abs(-dx * h.u[1] + dz * h.u[0]);
        // the bar opens for an aircraft that moves towards it within 45 m or is over the next 90 m; on rapid exits it stays lit
        if (!h.exit_only && q.v > 0.6 && al > -45 && al < 95 && ac < 45 && Math.abs(q.h[0] * h.u[0] + q.h[1] * h.u[1]) > 0.35) bar[i] = 0;
        // runway entrance lights: a fast aircraft on the runway that has still to pass this crossing, until 3 s before it does
        if (q.t < 30 && q.v > 15) { const dir = Math.sign(q.h[0] * R.dir[0] + q.h[1] * R.dir[1]) || 1; if ((hs - q.s) * dir > 3 * q.v) rel[i] = 1; }
      }
    });
    for (const e of R.ends) {                          // take-off hold lights: an aircraft in position, another on the runway ahead of it
      const E = GEO.RUNWAY_ENDS[e], [es] = GEO.rwyAlongAcross(R, E.end[0], E.end[1]), dir = es < R.len / 2 ? 1 : -1; const me = L.find(q => q.a.ground && q.t < 25 && (q.s - es) * dir > 0 && (q.s - es) * dir < 500 && (q.h[0] * R.dir[0] + q.h[1] * R.dir[1]) * dir > 0.8 && q.v < 40);
      if (me && L.some(q => q !== me && q.a.ground && q.t < 90 && (q.s - me.s) * dir > 60)) thl[e] = 1;
    }
  }
  return { bar, rel, thl };
}
function update(app) {
  const E = app.env(), el = E ? E.sun.elTrue : 45, vis = E && E.atm && E.atm.visM != null ? E.atm.visM : 9999; const G = S.grp; G.fill(0);
  const low = vis < ON_VIS ? 1 : 0, all = S.force === 'on' ? 1 : S.force === 'off' ? 0 : Math.max(low, ss(ON_EL + 0.5, ON_EL - 0.5, el)), dayOn = S.force === 'off' ? 0 : 1, nt = ss(6, -6, el);   // nt: how far the eye and the lamps are at their night setting
  S.nt = nt; S.eye = ss(RESP.from[0], RESP.from[1], el); S.kd.forEach((k, i) => { S.KB[4 * i + 2] = Math.pow(k.step, nt); });
  const use = runwayUse(app), set = (g, v) => { const i = S.gid[g]; if (i != null) G[i] = Math.max(G[i], v); }; S.use = use;
  for (const e of use.arr) { set('als:' + e, dayOn); set('sfl:' + e, dayOn); set('papi:' + e, dayOn); set('alsin:' + e, dayOn); set('end:' + e, all); }
  for (const e of use.dep) { set('end:' + e, all); set('alsin:' + e, all); }
  if (all > 0) {
    for (const r of app.geo.RUNWAYS) if (r.ends.some(e => use.arr.includes(e) || use.dep.includes(e))) set('rwy:' + r.id, all);
    set('twy', all); set('tedge', all); set('rgl', all); const T = trafficState(app, use); S.T = T;
    S.stop.forEach((h, i) => { G[h.g] = all * T.bar[i]; if (h.lead != null) G[h.lead] = all * (1 - T.bar[i]); if (h.rel != null) G[h.rel] = all * T.rel[i]; }); for (const e in T.thl) set('thl:' + e, all * T.thl[e]);
  }
  S.all = all; return all;
}

// ------------------------------------------------------------------------------------------------ items
function bodies(app, cam) {
  const c = cam.pos, B = S.body, T = S.tier; if (!S.geo) {
    const M = (f) => new Mesh(f().data()); S.geo = { lamp: M(lampBody), inset: T.inset ? M(insetBody) : null, guard: M(guardBody), papi: M(papiBody) };
    S.bit = Object.fromEntries(Object.entries(S.geo).filter(q => q[1]).map(([k, mesh]) => [k, { mesh, prog: 'objI', bbox: [0, 0, 0, 0, 0, 0], castShadow: k !== 'inset', shadowMaxCascade: 2, uniforms: { uEmissiveBoost: 1 }, src: 'inf' }]));
  }
  // the lamps near the camera, chosen again when it has moved 15 m (a function of its place alone, so a frame drawn twice is the same)
  const q = 15, kx = Math.round(c[0] / q), kz = Math.round(c[2] / q), key = kx + ',' + kz + ',' + (c[1] > 250); if (S.nearKey !== key) {
    S.nearKey = key; const x0 = kx * q, z0 = kz * q;
    for (const k in S.bit) {
      const R = c[1] - S.gy > 250 ? 0 : k === 'inset' ? T.inset : k === 'lamp' ? T.bodyR : T.bodyR * 2.5, L = []; if (R) for (const b of B[k]) if (Math.hypot(b[3] - x0, b[11] - z0) < R) L.push(b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12] ?? 0, b[13] ?? 0, b[14] ?? 0, b[12] != null ? 1 : 0);
      S.bit[k].mesh.setInstances(new Float32Array(L), L.length / 16); S.bit[k].bbox = [x0 - R, S.gy, z0 - R, x0 + R, S.gy + 1.4, z0 + R]; S.bit[k].n = L.length / 16;
    }
  }
  const out = []; for (const k in S.bit) if (S.bit[k].n) out.push(S.bit[k]);
  const reach = S.lite ? 600 : T.bodyR * 6;
  for (const m of S.masts) { if (m.far && !S.screens) continue; const b = m.bbox, dx = Math.max(b[0] - c[0], 0, c[0] - b[3]), dz = Math.max(b[2] - c[2], 0, c[2] - b[5]); if (Math.hypot(dx, dz) > (m.far ? 6000 : reach)) continue; m.it = m.it || { mesh: m.mesh(), prog: 'obj', model: m4.ident(), bbox: b, castShadow: true, shadowMaxCascade: 2, uniforms: { uEmissiveBoost: 1 }, src: 'inf' }; out.push(m.it); }
  return out;
}
function drawItems(app) {
  const R = app.R, basis = () => { const C = R.curCam, d = C.dir, u = C.up; let r = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const l = Math.hypot(...r); r = r.map(v => v / l); return [r, [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]]]; };
  const expo = () => (app.post ? app.post.exposure : 0.45), common = () => ({ uGrp: S.grp, uKA: S.KA, uKB: S.KB, uExpo: expo(), uCamDir: R.curCam.dir });
  S.lightItem = { mesh: S.mesh, prog: 'aflight', blend: 'add', bothPasses: true, bbox: null, castShadow: false, noCull: true, sortKey: () => -1e8, src: 'inf', uniforms: () => {
    const [r, u] = basis(); return { ...common(), uRange: R.curRange || [0, 1e9], uCamRight: r, uCamUp: u, uPx: 2 * Math.tan(R.curCam.fov / 2) / R.H, uMinPx: MIN_PX * Math.max(1, R.H / REF_H), uResp: [S.gain * Math.exp(Math.log(RESP.day[0]) * (1 - S.eye) + Math.log(RESP.night[0]) * S.eye), RESP.day[1] + (RESP.night[1] - RESP.day[1]) * S.eye] }; } };
  if (S.tier.pool) { const m = new Mesh(S.quad()); m.setInstances(S.I, S.n); S.poolItem = { mesh: m, prog: 'aflpool', blend: 'add', bbox: null, castShadow: false, noCull: true, polyOffset: [-2, -6], sortKey: () => 1e9, src: 'inf', uniforms: () => ({ ...common(), uRange: [0, 1e9], uKP: S.KP, uPool: [S.tier.pool, S.gain * S.eye * 1.4 / expo()] }) }; }
}

registerExtension({
  name: 'lights', order: 60,
  buildWorld: (ctx) => {
    if (new URLSearchParams(location.search).get('lights') === '0') return { info: 'off (?lights=0)' };
    if (!window.SHA_AIRFIELD_LIGHTS) { console.warn('[lights] data/sha_airfield_lights.js is not loaded'); return { info: 'no data' }; }
    return { info: build(ctx) };
  },
  start: (app) => {
    if (!S.on) return; drawItems(app); update(app);
    (window.SHA || app).lights = app.lights = { info: () => ({ lamps: S.n, byDay: S.nDay, on: S.all, night: S.nt, use: S.use, near: S.bit && Object.fromEntries(Object.entries(S.bit).map(([k, v]) => [k, v.n])), stopOpen: S.T ? S.stop.filter((h, i) => !S.T.bar[i]).map(h => h.taxiway) : [], rel: S.T ? S.stop.filter((h, i) => h.rel != null && S.T.rel[i]).map(h => h.taxiway + '/' + h.runway) : [], thl: S.T ? Object.keys(S.T.thl).filter(k => S.T.thl[k]) : [] }),
      levels: () => Object.fromEntries(Object.entries(S.gid).filter(([, i]) => S.grp[i] > 0).map(([g, i]) => [g, S.grp[i]])), force: (m = 'auto') => { S.force = m; }, get gain() { return S.gain; }, set gain(v) { S.gain = +v; }, get screens() { return S.screens; }, set screens(v) { S.screens = !!v; }, get landing() { return S.landing; }, set landing(v) { S.landing = v; } };
  },
  frame: (t, app) => {
    if (!S.on || !S.lightItem) return []; const all = update(app); if (S.force === 'off') return [];
    const cam = app.rig.camera(), out = bodies(app, cam); S.mesh.nInst = all > 0 ? S.n : S.nDay; if (S.poolItem && all > 0 && S.eye > 0.02) out.push(S.poolItem); out.push(S.lightItem); return out;
  },
});
