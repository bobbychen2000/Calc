// Shaders of the built flight deck (js/aircraft/flightdeck*.js, js/live/flightdeck.js; docs/phase4/flightdeck.md). Loaded on the tiers with close-up detail only.
//   chunk 'deck_glass'  one cockpit pane as light sees it: deckMirror() what it mirrors, deckFar() the pane from far away (used by js/shaders/aircraft_real.js for the dark panes of the
//                       mesh, and by the glass below while it fades into them, so the change from one to the other is not seen)
//   chunk 'deck_nose'   lines on the radome and the shadow of the wipers, for the painted skin (js/shaders/aircraft_real.js)
//   DECK_VS, DECK_FS    program 'deckin': panel, seats, crew, lining. Light: the sky that every corner sees through the panes (baked: aCol.xyz = direction x share), the sun that falls
//                       through the openings (shadow maps with real holes), what of both the walls throw about, the displays, at night a dimmed lamp overhead
//   PANE_VS, PANE_FS    program 'deckpane': the clear glass, after Hayward's js/aircraft/detailed.js GLASS_FS (hwd3d): two draws, back faces first; one mirror for sky and sun, not weakened by the
//                       transparency; a faint veil of its own; the share that goes through is counted once, on the way to the eye
//   At night the lamps of the apron (chunk 'sha_obj_flood', js/shaders/objects.js) light the crew and the room through the panes as the sky does by day, and a pane mirrors the lit concrete.
//   Every program that takes 'deck_glass' needs 'sha_obj_flood' and its uniforms (js/live/aircraft.js, js/live/flightdeck.js: RIG.flood).
// All numbers here are inf unless a photograph stands beside them.
import { defineChunk } from '../gl.js'; import './objects.js';

/** share of the light that a pane lets through besides what it mirrors; what the walls of the deck send back of the sky's light; of the apron lamps' (a photograph at night shows a nearly black back wall); of the sun's, per square metre of sunlit pane; OPEN: the inside is
    drawn this much brighter than the sum says, as a photographer lifts the shadows of a picture that holds both a sunlit skin and a face behind glass (by eye, against five photographs) */
export const GLASS_T = 0.76, WALLS = 0.12, WALLS_NIGHT = 0.02, BOUNCE = 0.016, OPEN = 1.5;

// The skin of the 777's nose: joint and lightning strips of the radome (places measured on three photographs with solved cameras, 1 to 2 cm), shadow of the wipers. p: units of the model.
defineChunk('deck_nose', `
// station of the radome's joint at the angle th from the crown: flat over the top and forward, back to a corner on each side, from there down in one plane
float deckJoint(float th){ return 0.856 + 0.164 * pow(min(th / 0.925, 1.0), 1.55); }
// distance to the nearest of the six strips, m
float deckStrip(vec3 p){
  vec3 q = vec3(abs(p.z), p.y, -p.x) * 0.99316; if (q.z > 1.0) return 1.0; vec4 a = vec4(0.290, -0.353, 0.836, -0.020), b = vec4(0.307, -0.779, 0.854, -1.017); vec2 u = a.zw - a.xy, v = b.zw - b.xy, w = q.xy - a.xy, x = q.xy - b.xy;
  float d = min(length(w - u * clamp(dot(w, u) / dot(u, u), 0.0, 1.0)), length(x - v * clamp(dot(x, v) / dot(v, v), 0.0, 1.0))); return min(d, min(length(vec2(q.x, q.y - clamp(q.y, -0.201, 0.352))), length(vec2(q.x, q.y - clamp(q.y, -1.45, -0.985)))));
}
// what a rod takes away from the sun (how near it comes to the line towards the sun) and from the light of the sky (how near it is)
void deckRod(vec3 p, vec3 L, vec3 a, vec3 b, inout float sh, inout float ao){
  vec3 u = b - a, w = p - a; float ul = dot(u, L), lw = dot(L, w), uw = dot(u, w), uu = dot(u, u), s = clamp((uw - ul * lw) / max(uu - ul * ul, 1e-6), 0.0, 1.0), t = max(s * ul - lw, 0.0);
  sh *= smoothstep(0.009, 0.019 + 0.02 * t, length(w + t * L - s * u)); ao *= 1.0 - 0.50 * smoothstep(0.045, 0.010, length(w - clamp(uw / uu, 0.0, 1.0) * u));
}
// the parked wipers on the skin and the frame under them (getShadow() does not see them: it skips the last 60 cm before the surface); L: direction to the sun in the axes of the model
void deckWiper(vec3 p, vec3 L, inout float sh, inout float ao){
  if (p.x < -1.85 || p.x > -1.02 || p.y < 0.36 || p.y > 0.66) return; p *= 0.99316; if (p.z < 0.0) { p.z = -p.z; L.z = -L.z; }
  deckRod(p, L, vec3(-1.168, 0.524, 0.204), vec3(-1.258, 0.553, 0.244), sh, ao); deckRod(p, L, vec3(-1.258, 0.553, 0.244), vec3(-1.371, 0.564, 0.425), sh, ao); deckRod(p, L, vec3(-1.371, 0.564, 0.425), vec3(-1.514, 0.568, 0.628), sh, ao);
  deckRod(p, L, vec3(-1.367, 0.577, 0.339), vec3(-1.707, 0.529, 0.935), sh, ao);
}
// for the parts that are not drawn as painted skin (other airlines' paint, the metal frames): the wipers' shadow, and the 5 mm joints of the frames, which grow pale where a pixel is wider than they are
// instead of breaking into dashes. m: colour of the material (0.40 frame, 0.11 joint: js/aircraft/flightdeck_join.js LOOK; 0.03 reveal: js/aircraft/flightdeck.js)
void deckFrame(vec3 p, vec3 L, int kind, float m, inout float sh, inout float ao, inout vec3 albedo){
  if (p.x < -3.6) return; if (kind == 3 && abs(m - 0.03) < 0.004) ao *= 0.15;   // (the reveals: deep in a slot; seen edge-on they mirrored the sky, a dotted line of light along the seal)
  if (kind == 3 && abs(m - 0.11) < 0.004) albedo = mix(albedo, vec3(0.40, 0.389, 0.369), smoothstep(0.006, 0.022, max(length(dFdx(p)), length(dFdy(p))))); if (kind == 0 || abs(m - 0.40) < 0.004) deckWiper(p, L, sh, ao);
}
`);

defineChunk('deck_glass', `
// film: what the glass and the conducting film in it mirror seen straight on, by colour [colour after photographs of a 777-300ER, strength inf]; h: height over the ground, m; F: the same at this angle
vec3 deckMirror(vec3 wp, vec3 N, vec3 V, vec3 film, float sh, float h, out vec3 F){
  float c = max(dot(N, V), 0.0), g = pow(1.0 - c, 5.0); F = film + (1.0 - film) * g; vec3 R = reflect(-V, N), H = normalize(uSunDir + V);
  vec3 env = skyEnv(R, 0.0); if (R.y < 0.0) env = mix(env, uGroundBounce + shaObjFlood(wp + R * min(h / max(-R.y, 1e-3), 120.0), vec3(0.0, 1.0, 0.0), vec3(0.25), 0.0), smoothstep(0.0, -0.10, R.y));   // (at night the lit concrete where the ray meets it)
  float a = 0.0030, nh = max(dot(N, H), 0.0), q = nh * nh * (a * a - 1.0) + 1.0;   // (the sun as a small sharp disc: a pane is as smooth as a mirror)
  return env * F + uSunColor * min(a * a / (3.14159 * q * q), 3000.0) * 0.25 * F * smoothstep(0.0, 0.03, dot(N, uSunDir)) * max(dot(N, uSunDir), 0.0) * sh;
}
// The room behind a pane from far away, in metres of the model: the windows as a band in two leaning planes that meet ahead of the crew, a rear wall, two side walls [places: table b77w, checked by
// tools/aircraft/test_flightdeck.mjs; the shares that seats, crew and posts leave free and the colour of the walls are inf]. deckBand: is this place in the band; deckTo: where a ray from q meets the plane g
float deckBand(vec3 w){ return w.x < -3.0 ? 0.0 : smoothstep(-0.05, 0.05, w.y - clamp(0.98 + 0.22 * w.x, 0.44, 0.58)) * (1.0 - smoothstep(-0.05, 0.05, w.y - min(1.02, -0.40 - 0.80 * w.x))); }
vec3 deckTo(vec3 q, vec3 d, float g){ return q + d * max(-(0.435 + 0.94 * q.x + 0.82 * q.y + g * q.z) / max(0.94 * d.x + 0.82 * d.y + g * d.z, 1e-3), 0.0); }
// what of the sun's light the wall sends back that one sees from p in direction d; L: to the sun (only a low sun ahead reaches the rear wall)
float deckPatch(vec3 p, vec3 d, vec3 L){
  float g = d.z < 0.0 ? -1.0 : 1.0, e = g * d.z + 0.39 * d.x, t = d.x < -1e-3 ? (-4.60 - p.x) / d.x : 1e3, u = e > 1e-3 ? (0.41 - 0.39 * p.x - g * p.z) / e : 1e3; vec3 q = p + d * min(t, u), n = t < u ? vec3(1.0, 0.0, 0.0) : vec3(-0.363, 0.0, -0.932 * g);
  float c = dot(n, L); if (c <= 0.0 || q.x > -3.0) return 0.0; return c * max(deckBand(deckTo(q, L, 1.0)), deckBand(deckTo(q, L, -1.0))) * 0.75 * (t < u ? 0.28 : 0.45) * smoothstep(2.1, 1.7, q.y) * smoothstep(-0.4, 0.3, q.y);
}
// a pane from far away: its mirror, and behind it the mean of the deck: black cloth below, light walls above, from the side the country beyond, through the windows of the other side; p: place on the model, M: its axes
vec3 deckFar(vec3 wp, vec3 N, vec3 V, vec3 film, float sh, float night, vec3 p, mat3 M, float h){
  M /= length(M[0]); vec3 F, m = deckMirror(wp, N, V, film, sh, h, F), sky = skyLight(vec3(0.0, 1.0, 0.0)) * 0.5 + uSkyHorizon * 0.5;
  // the crew's light shirts where the sun reaches them (0.13: shirt x opening x how much of it is not in its own shade; less is seen of the lit half against the light)
  vec3 d = -V * M, L = uSunDir * M; float patch_ = deckPatch(p, d, L), shirt = 0.0, ph = 0.5 + 0.5 * dot(V, uSunDir); for (int i = 0; i < 2; i++) { vec3 c = vec3(-2.42, 0.48, i == 0 ? 0.53 : -0.53); float r = length(cross(c - p, d)); if (r < 0.35) shirt = max(shirt, smoothstep(0.35, 0.10, r) * max(deckBand(deckTo(c, L, 1.0)), deckBand(deckTo(c, L, -1.0)))); }
  shirt *= 0.13 * ph * ph; if (max(shirt, patch_) > 0.001) sh = getShadow(wp - V * 0.8 + uSunDir * 4.5, uSunDir, length(uCamPos - wp)) * cloudShadow(wp); float thru = 0.42 * deckBand(deckTo(p, d, p.z < 0.0 ? 1.0 : -1.0)); vec3 beyond = mix(uGroundBounce + shaObjFlood(wp - V * min(h / max(V.y, 1e-3), 120.0), vec3(0.0, 1.0, 0.0), vec3(0.25), 0.0), skyEnv(-V, 0.0), smoothstep(0.03, -0.03, V.y));
  return m + (1.0 - F) * ${GLASS_T.toFixed(2)} * (thru * ${GLASS_T.toFixed(2)} * beyond + (1.0 - thru) * sky * vec3(0.118, 0.113, 0.106) + uSunColor * sh * (0.0065 + shirt + ${(GLASS_T * OPEN / Math.PI).toFixed(3)} * patch_) + shaObjFlood(wp, N, vec3(0.045, 0.043, 0.040), h) + night * vec3(0.0060, 0.0062, 0.0056));
}
`);

export const DECK_VS = (n) => `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
uniform mat4 uModel; uniform mat4 uPrevModel; uniform vec4 uMat[${n}]; uniform vec4 uMatD[${n}]; uniform vec4 uMatN[${n}]; uniform vec4 uPane[6]; uniform vec4 uNose; uniform vec4 uEye; uniform float uNightK;
#ifndef SHADOW_PASS
uniform sampler2DArrayShadow uShadowMap; uniform mat4 uShadowMat0; uniform mat4 uShadowMat1; uniform float uShadowCut;
float sunAtPoint(vec3 p){ vec3 a = (uShadowMat0 * vec4(p, 1.0)).xyz * 0.5 + 0.5, b = (uShadowMat1 * vec4(p, 1.0)).xyz * 0.5 + 0.5; a.z -= 1e-4; b.z -= 2e-4;
  // (in a film with soft shadows map 0 ends towards the sun at a plane; what stands beyond it, a terminal, is in map 1: js/shaders/common.js uShadowCut)
  if (all(greaterThan(a, vec3(0.002, 0.002, 0.0))) && all(lessThan(a.xy, vec2(0.998)))) return texture(uShadowMap, vec4(a.xy, 0.0, a.z)) * (uShadowCut > 0.0 ? texture(uShadowMap, vec4(b.xy, 1.0, uShadowCut)) : 1.0);
  return all(greaterThan(b.xy, vec2(0.002))) && all(lessThan(b.xy, vec2(0.998))) ? texture(uShadowMap, vec4(b.xy, 1.0, b.z)) : 1.0; }
#endif
centroid out vec3 vWP; centroid out vec3 vN; out vec3 vSky; flat out vec4 vMat; flat out vec3 vGlow; flat out vec3 vRoom; centroid out float vDeep;
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0); mat3 M = mat3(uModel); float sc = length(M[0]); int m = int(aUV.x + 0.5); vWP = wp.xyz; vN = M * aNrm / sc; vSky = M * aCol.xyz / sc; vMat = uMat[m]; vDeep = aUV.y;
#ifndef SHADOW_PASS
  // sunlight that comes in through the panes and is thrown about between the walls (one look at the shadow map, just outside the windscreens)
  float a = 0.0; for (int i = 0; i < 6; i++) a += max(dot(M * uPane[i].xyz / sc, uSunDir), 0.0); vec3 q = (uModel * vec4(uNose.xyz, 1.0)).xyz;
  vRoom = (a > 0.0 ? uSunColor * a * ${BOUNCE} / 3.14159 * sunAtPoint(q) * cloudShadow(q) : vec3(0.0)) + (skyLight(vec3(0.0, 1.0, 0.0)) * 0.5 + uSkyHorizon * 0.5) * ${WALLS};
  vGlow = mix(uMatD[m].rgb, uMatN[m].rgb, uNightK) + uNightK * vMat.rgb * vec3(1.0, 0.86, 0.66) * (0.6 + 0.4 * aNrm.y) * 0.030;
  // the light of the displays on whoever sits in front of them (two soft lamps at the middle of each half of the panel; uEye: eyes of the first officer, model units)
  for (int i = 0; i < 2; i++) { vec3 l = vec3(uEye.x + 0.62, uEye.y - 0.42, i == 0 ? uEye.z : -uEye.z) - aPos; float d2 = dot(l, l); vGlow += vMat.rgb * vec3(0.55, 0.85, 0.62) * max(dot(aNrm, l) / sqrt(d2), 0.0) / (d2 + 0.10) * mix(0.0024, 0.0360, uNightK); }
#else
  vRoom = vGlow = vec3(0.0);
#endif
  vec4 pwp = uPrevModel * vec4(aPos, 1.0); emitClip(wp.xyz, pwp.xyz);
}`;
export const DECK_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
centroid in vec3 vWP; centroid in vec3 vN; in vec3 vSky; flat in vec4 vMat; flat in vec3 vGlow; flat in vec3 vRoom; centroid in float vDeep; uniform float uPx; uniform float uGroundY;
// getShadow() of the app asks its maps 0.6 m nearer to the sun (8e-5 of their 7.5 km), so the sun fell through the skin on every wall that stands less than that behind it: a bright patch on the rear
// wall, shining cases on the ledges. Here the same maps are asked with a step of 4 cm and one texel
float deckShadow(vec3 p, vec3 N, float d){
#ifndef SOFT_SUN              // (the soft shadows of the high tiers ask with 3 cm and one texel anyway)
  float r = 1.5 / uShadowRes, s; if (d < uShadowSplits.x) { s = sampleCascade(0.0, uShadowMat0, p + N * uShadowTexel.x * 1.5, r, (0.04 + uShadowTexel.x) / uShadowRange.x); if (s >= 0.0) return s; }
  if (d < uShadowSplits.y) { s = sampleCascade(1.0, uShadowMat1, p + N * uShadowTexel.y * 1.5, r, (0.04 + uShadowTexel.y) / uShadowRange.y); if (s >= 0.0) return s; }
#endif
  return getShadow(p, N, d);
}
void main(){
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist;
  // walls, floor, panel and ledges end 5 cm under the skin (vDeep: metres to the skin). A sample may carry the depth of a place up to 3/4 pixel away; on a wall seen nearly edge-on that is more than
  // the 5 cm, and its edge came through the closed skin as a dark line. So the strip that lies nearer to the skin than that error is left out: always less than about a pixel wide (uPx: size of a
  // pixel at distance 1)
  if (vDeep < 1.1 * uPx * dist / max(abs(dot(normalize(vN), V)), 1e-3)) discard;
  vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N; vec3 alb = vMat.rgb;
  float s = length(vSky), sun = max(dot(N, uSunDir), 0.0); vec3 D = s > 1e-3 ? vSky / s : vec3(0.0, 1.0, 0.0);
  float sh = sun > 0.0 ? deckShadow(wp, N, dist) * cloudShadow(wp) : 0.0; vec3 E = skyEnv(D.y < 0.05 ? normalize(vec3(D.x, 0.05, D.z)) : D, 5.0) * min(s, 1.0) * ${GLASS_T.toFixed(2)} + vRoom + uSunColor * sun * sh * ${GLASS_T.toFixed(2)} / PI;
  E += shaObjFlood(wp, D, vec3(1.0), wp.y - uGroundY) * (min(s, 1.0) * ${GLASS_T.toFixed(2)} + ${WALLS_NIGHT});   // (the lamps of the apron at night, from where the panes are; 0 by day)
  // a soft gloss: what is seen at a grazing angle towards the panes shines a little (head sets, the roll of the glare shield, seat leather)
  vec3 H = normalize(D + V); float g = pow(max(dot(N, H), 0.0), 2.0 / max(vMat.a * vMat.a, 0.02)) * (1.0 - vMat.a) * 0.35; vec3 col = (alb * E + E * g * 0.5) * ${OPEN.toFixed(2)} + vGlow;
  gAmb = 0.0; writeOut(applyFog(col, wp), wp, 1.0);
}`;

export const PANE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
uniform mat4 uModel; uniform mat4 uPrevModel; out vec3 vWP; out vec3 vN; out vec3 vFilm; out vec3 vLP; out vec2 vAt;
void main(){ vec4 wp = uModel * vec4(aPos, 1.0); vWP = wp.xyz; vN = mat3(uModel) * aNrm; vFilm = aCol.rgb; vAt = aUV; vLP = aPos; emitClip(wp.xyz, (uPrevModel * vec4(aPos, 1.0)).xyz); }`;
export const PANE_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
#include <deck_glass>
in vec3 vWP; in vec3 vN; in vec3 vFilm; in vec3 vLP; in vec2 vAt; uniform vec2 uRange; uniform float uBack; uniform float uFade; uniform float uNightK; uniform float uSel; uniform float uGroundY; uniform mat4 uModel;
void main(){
  bool front = gl_FrontFacing; if (front == (uBack > 0.5) || vClip.w < uRange.x || vClip.w > uRange.y) discard;
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist; vec3 N = normalize(vN), col; float a;
  if (!front) {   // the panes of the far side, seen from inside: the sky behind them, a little weaker, and a trace of the room mirrored in them
    if (uFade > 0.98) discard; a = (1.0 - ${GLASS_T.toFixed(2)}) * (1.0 - uFade); col = skyLight(vec3(0.0, 1.0, 0.0)) * 0.010;
  } else {
    // a pane is never quite flat: slow waves of a few thousandths of a radian, stronger on the curved side windows [inf]
    float w = vAt.x > 0.5 ? 0.010 : 0.0035; N = normalize(N + w * (vec3(vnoise(vLP.xy * 5.0), vnoise(vLP.yz * 5.0 + 7.0), vnoise(vLP.zx * 5.0 + 3.0)) - 0.5));
    // coloured bands in two corners of the windscreens, where the tempered glass is under stress: seen on two photographs, only against a bright mirrored sky
    vec3 film = vFilm; if (vAt.x < 0.5) { float d = vAt.y; film *= 1.0 + 0.30 * smoothstep(0.34, 0.0, d) * cos(vec3(0.0, 2.1, 4.2) + 26.0 * d); }
    float sh = getShadow(vWP, N, dist) * cloudShadow(vWP); vec3 F, m = deckMirror(vWP, N, V, film, sh, vWP.y - uGroundY, F); float f = dot(F, vec3(0.2126, 0.7152, 0.0722));
    // dust and the haze of many layers of glass: a faint light of the pane itself, more with the sun on it
    vec3 veil = 0.011 * (skyLight(N) + uSunColor * max(dot(N, uSunDir), 0.0) * sh / PI + shaObjFlood(vWP, N, vec3(1.0), vWP.y - uGroundY)); vec3 pre = m + veil; a = 1.0 - (1.0 - f) * ${GLASS_T.toFixed(2)};
    if (uFade > 0.0) { pre = mix(pre, deckFar(vWP, N, V, vFilm, sh, uNightK, vLP, mat3(uModel), vWP.y - uGroundY), uFade); a = mix(a, 1.0, uFade); }
    col = pre;
  }
  col += vec3(1.0, 0.72, 0.2) * uSel * 0.35 * pow(1.0 - max(dot(N, V), 0.0), 3.0) * a;
  writeOut(applyFog(col / max(a, 0.02), vWP), vWP, min(a, 0.998));   // (the renderer multiplies by the opacity)
}`;
