// Ground shader for HWD (forked from sfo3d/js/shaders/ground.js @ a967f9b). Kept: the 'vout' / 'fout' chunks (camera-
// relative clip + MRT colour / aux output, verbatim), the GROUND_VS vertex shader, the lighting model of sfo3d GROUND_FS
// (sun x NoL x cascaded shadow x cloud shadow + hemispheric sky ambient + faint pavement sheen + height fog), the dry-grass
// procedural (grassCol), the close-up detail noise. Changed: the SFO airport (s,t) grid, the 4-runway uRw layout, the
// runway marking SDF glyphs, END_ZONES / EMAS / blast pads, the SFO bakes (airfield, aux, city, far city), the urban
// procedural and the Bay shore / riprap are all gone (fork map 1.2). HWD inputs:
//   - uAptMap: the pavement map painted by js/live/airport.js in the HWD grid (js/world/grid.js): R = paved coverage of
//     taxiways / taxilanes / aprons / helipads / closed ways (anti-aliased), G = closed (abandoned / disused) pavement;
//     sharpened in the shader so that edges stay crisp when magnified (the anti-aliased coverage acts as a 1-texel SDF);
//   - the two runways analytically from the FAA NASR ends (uRw / uRwI): exact rectangles, no texture;
//   - uNaip: USDA NAIP 2024 (public domain) as the ground albedo OUTSIDE the pavement (uNaipMix = 1), mapped by an affine
//     fit of geo.js worldToUtm10 (6 mm residual); beyond it (3.8 x 3.3 km) the 24 x 24 km regional NAIP 2024 resampling
//     uReg (8 m, js/world/tex/fetch_region.py), then the regional border colour. Close to the camera the imagery (1.2 m
//     texels) gets the procedural grass's high-frequency luminance detail so that it is not a blur (detail only: the
//     colour stays the photograph's). uNaipMix = 0 gives the procedural dry-grass ground instead (the comparison of
//     docs/phase2_world.md section 3).
// Paint (runway and taxiway markings) is NOT in this shader: it is decal geometry (js/live/markings.js).
import { defineChunk } from '../gl.js';

defineChunk('vout', `
uniform mat4 uPrevViewProj; uniform vec3 uPrevCamPos;
out vec4 vClip; out vec4 vPrevClip;
void emitClip(vec3 wp, vec3 prevWp){
  vClip = uViewProj * vec4(wp - uCamPos, 1.0);
  vPrevClip = uPrevViewProj * vec4(prevWp - uPrevCamPos, 1.0);
  gl_Position = vClip;
}`);
defineChunk('fout', `
in vec4 vClip; in vec4 vPrevClip;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oAux;
void writeOut(vec3 col, vec3 wp, float alpha){
  oColor = vec4(max(col, vec3(0.0)), alpha);
  vec2 v = vClip.xy / vClip.w - vPrevClip.xy / vPrevClip.w;
  oAux = vec4(length(wp - uCamPos), v * 0.5, alpha);
}`);

export const GROUND_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm;
out vec3 vWP; out vec3 vN;
void main(){ vWP = aPos; vN = aNrm; emitClip(aPos, aPos); }`;

defineChunk('hwdground', `
// dry California annual grass (sfo3d grassCol, unchanged)
// high-frequency luminance factor of the grass (mean 1): the two fine noise terms of grassCol, faded out when their
// wavelength is below a pixel (fw = world size of a pixel)
float grassDetail(vec2 p, float fw){
  float n2 = vnoise(p * 0.25), n3 = vnoise(p * 1.7), n4 = vnoise(p * 6.3);
  float det = 1.0 - smoothstep(0.2, 1.0, fw);
  float d = (0.85 + 0.3 * mix(0.5, n2, det)) * (0.92 + 0.16 * mix(0.5, n3, 1.0 - smoothstep(0.05, 0.3, fw)));
  return d * (0.94 + 0.12 * mix(0.5, n4, 1.0 - smoothstep(0.02, 0.1, fw)));
}
vec3 grassCol(vec2 p, float fw){
  float n1 = fbm2(p * 0.02, 4);
  vec3 dry = vec3(0.50, 0.42, 0.26), dry2 = vec3(0.40, 0.33, 0.20), green = vec3(0.26, 0.30, 0.15);
  vec3 c = mix(dry, dry2, smoothstep(0.3, 0.7, n1));
  c = mix(c, green, smoothstep(0.55, 0.8, fbm2(p * 0.006 + 3.0, 3)) * 0.7);
  return c * grassDetail(p, fw) * 0.85;
}
// coverage texture value -> crisp edge: the canvas anti-aliasing makes the coverage ramp ~1 texel wide, so near the
// camera (texel larger than a pixel) it is read like a signed distance; far away (texel smaller than a pixel) the
// filtered coverage itself is the right area fraction
float crisp(float c, float texPerPx){
  float fw = max(fwidth(c), 1e-4);
  float sharp = clamp((c - 0.5) / fw + 0.5, 0.0, 1.0);
  return mix(sharp, c, smoothstep(0.6, 1.4, texPerPx));
}
`);

export const GROUND_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <hwdground>
in vec3 vWP; in vec3 vN;
uniform sampler2D uAptMap; uniform vec4 uMapRect; uniform vec2 uGs; uniform vec2 uGt; uniform vec2 uMapSize;
uniform vec4 uRw[2]; uniform vec4 uRwI[2];   // runway: (origin x, z, dir x, z), (half width, length, touchdown zone a, b)
uniform sampler2D uNaip; uniform vec3 uNaipU; uniform vec3 uNaipV; uniform float uNaipMix; uniform float uNaipGain; uniform vec3 uNaipBorder;
uniform vec3 uNaipBal; uniform float uNaipSat;
uniform sampler2D uReg; uniform vec3 uRegU; uniform vec3 uRegV; uniform vec3 uRegBorder; uniform float uRegOn;
uniform float uNight;
void main(){
  vec3 wp = vWP; vec3 V = uCamPos - wp; float dist = length(V); V /= dist;
  vec3 N = normalize(vN);
  float fw = length(fwidth(wp.xz)) * 0.7 + 0.001;
  vec4 nzA = texture(uNoise, wp.xz * (1.0 / 2300.0));
  vec4 nzB = texture(uNoise, wp.xz * (1.0 / 170.0));
  // ---- natural ground: NAIP 2024 (public domain) or procedural dry grass
  vec3 grass = grassCol(wp.xz, fw);
  vec2 nuv = vec2(dot(uNaipU, vec3(wp.xz, 1.0)), dot(uNaipV, vec3(wp.xz, 1.0)));
  float inN = step(0.0, nuv.x) * step(nuv.x, 1.0) * step(0.0, nuv.y) * step(nuv.y, 1.0);
  float edgeN = min(min(nuv.x, 1.0 - nuv.x), min(nuv.y, 1.0 - nuv.y));
  vec3 naip = inN > 0.5 ? texture(uNaip, nuv).rgb : uNaipBorder;
  // beyond the HWD mosaic: the regional 8 m resampling (when loaded), else the mosaic's border colour broken up by
  // low-frequency noise; beyond the region its border colour
  vec2 ruv = vec2(dot(uRegU, vec3(wp.xz, 1.0)), dot(uRegV, vec3(wp.xz, 1.0)));
  float inR = step(0.0, ruv.x) * step(ruv.x, 1.0) * step(0.0, ruv.y) * step(ruv.y, 1.0);
  float edgeR = min(min(ruv.x, 1.0 - ruv.x), min(ruv.y, 1.0 - ruv.y));
  vec3 beyond = uNaipBorder * (0.82 + 0.36 * nzA.b) * (0.9 + 0.2 * nzB.g);
  if (uRegOn > 0.5) beyond = mix(uRegBorder * (0.9 + 0.2 * nzA.b), inR > 0.5 ? texture(uReg, ruv).rgb : uRegBorder, smoothstep(0.0, 0.04, edgeR) * inR);
  naip = mix(beyond, naip, smoothstep(0.0, 0.03, edgeN) * inN);
  // close range (a 1.2 m imagery texel over many pixels): vegetated imagery ((G - B) / (R + G + B) > ~0.07: dry grass,
  // shrubs, trees) is drawn from a ~5 m low-pass of the photograph (mip bias 2.5) times the procedural grass's fine
  // luminance texture, so the texel blobs do not show; non-vegetated imagery (roads, roofs, concrete) keeps the photo
  // with the fine texture only [inf look; colour always from the photograph]
  float nearW = 1.0 - smoothstep(0.06, 0.45, fw);
  if (nearW > 0.0 && inN > 0.5) {
    vec3 lp = texture(uNaip, nuv, 2.5).rgb;
    float veg = smoothstep(0.04, 0.10, (lp.g - lp.b) / max(lp.r + lp.g + lp.b, 1e-3));
    float gd = grassDetail(wp.xz, fw);
    naip = mix(naip, lp * (0.55 + 0.45 * gd * gd), veg * nearW);
  }
  naip *= mix(1.0, grassDetail(wp.xz, fw), 1.0 - smoothstep(0.35, 1.2, fw));
  // fix round 1 (review: the imagery rendered ~20 % darker, warmer and ~40 % more saturated than NAIP on the same cameras):
  // the photograph already carries its own sun and colour balance, so lighting it again warms and saturates it. Pull its
  // chroma back (uNaipSat) and re-balance (uNaipBal), calibrated against NAIP tiles warped into the render cameras at the
  // default replay hour (Nov 8 12:00 PST, sun 35.6 deg) [inf look]. The residual darkness is the lower November sun
  // (NAIP was flown 2024-05-20, sun ~65-72 deg).
  naip = mix(vec3(dot(naip, vec3(0.2126, 0.7152, 0.0722))), naip, uNaipSat) * uNaipBal;
  vec3 albedo = mix(grass, naip * uNaipGain, uNaipMix);
  float rough = 0.95;
  // ---- pavement
  vec2 gs = vec2(dot(wp.xz, uGs), dot(wp.xz, uGt));
  vec2 muv = (gs - uMapRect.xy) / uMapRect.zw;
  vec4 m = vec4(0.0);
  if (muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0) m = texture(uAptMap, muv);
  float texPerPx = length(fwidth(muv * uMapSize));
  float paved = crisp(m.r, texPerPx);
  float closed = m.g;
  float n1 = texture(uNoise, wp.xz * 0.013).b, n2 = texture(uNoise, wp.xz * 0.6).r;
  // aged asphalt (HWD aprons and taxiways read light grey on NAIP 2024; no surface survey). Fix round 1: the tone is
  // calibrated so the rendered pavement matches NAIP 2024 on the same cameras as closely as the grass does (render / NAIP
  // display luminance ~0.9 at the default replay hour; it was 0.70 with albedo 0.17, so unmapped NAIP pavement next to
  // the procedural asphalt looked patchy) [inf tone, NAIP-calibrated]
  vec3 asph = vec3(0.295, 0.285, 0.258) * (0.88 + 0.24 * n1) * (0.95 + 0.10 * n2);
  asph = mix(asph, vec3(0.33, 0.315, 0.28) * (0.85 + 0.3 * n1), closed * 0.8);              // abandoned: weathered
  albedo = mix(albedo, asph, paved);
  rough = mix(rough, 0.85, paved);
  // ---- runways (FAA NASR rectangles, exact)
  for (int i = 0; i < 2; i++) {
    vec2 d = wp.xz - uRw[i].xy; float al = dot(d, uRw[i].zw); float ac = dot(d, vec2(-uRw[i].w, uRw[i].z));
    float hw = uRwI[i].x, L = uRwI[i].y;
    vec2 q = abs(vec2(al - 0.5 * L, ac)) - vec2(0.5 * L, hw);
    float dOut = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);   // signed distance to the rectangle (inside < 0)
    float fwr = max(fw * 0.6, 1e-3);
    float inR = 1.0 - smoothstep(-fwr, fwr, dOut);
    if (inR > 0.0) {
      float r1 = texture(uNoise, vec2(al * 0.0012, ac * 0.02)).b, r2 = texture(uNoise, vec2(al * 0.02, ac * 0.5)).r;
      vec3 ra = vec3(0.275, 0.266, 0.243) * (0.86 + 0.28 * r1) * (0.95 + 0.1 * r2);   // NAIP-calibrated like asph [inf]
      ra *= 0.975 + 0.035 * smoothstep(3.0, 9.0, abs(ac));   // traffic-darkened centre band [inf]
      // rubber deposits in the touchdown zones (from each landing threshold, uRwI.zw = along of the two thresholds)
      float t0 = al - uRwI[i].z, t1 = uRwI[i].w - al;
      float rub = max(smoothstep(60.0, 180.0, t0) * (1.0 - smoothstep(450.0, 800.0, t0)), smoothstep(60.0, 180.0, t1) * (1.0 - smoothstep(450.0, 800.0, t1)));
      // light GA traffic: narrow, faint deposits about the centreline (NAIP 2024 shows dark smudges ~3-4 m wide there) [inf]
      rub *= (1.0 - smoothstep(1.5, 5.0, abs(ac))) * (0.55 + 0.45 * texture(uNoise, vec2(al * 0.05, ac * 1.3)).g);
      ra *= 1.0 - 0.3 * rub;
      albedo = mix(albedo, ra, inR); rough = mix(rough, 0.82, inR);
      paved = max(paved, inR);
    }
  }
  // close-up detail
  if (dist < 400.0) { float dd = texture(uNoise, wp.xz * 0.9).a * 0.6 + texture(uNoise, wp.xz * 3.7).r * 0.4; albedo *= mix(1.0, 0.85 + 0.3 * dd, 1.0 - smoothstep(100.0, 400.0, dist)); }
  float sh = getShadowGround(wp, N, dist) * cloudShadow(wp);
  float NoL = max(dot(N, uSunDir), 0.0);
  float up = N.y * 0.5 + 0.5;
  vec3 amb = mix(uSkyHorizon, uSkyUp, up) * skyOpen(wp);
  vec3 col = albedo / PI * uSunColor * NoL * sh + albedo * amb;
  vec3 H = normalize(uSunDir + V); float spec = D_GGX(max(dot(N, H), 0.0), rough) * 0.03 * NoL * sh;
  col += uSunColor * spec * (1.0 - rough) * 2.0 * paved;
  col = applyFog(col, wp);
  writeOut(col, wp, 1.0);
}`;


// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Phase 4 (W1; docs/phase4_design.md 4.5): the measured ground. One shader for field, land around, hills and water. Lighting as above. What is new:
//   photographs   uIn (NAIP 2024 at its full 0.6 m round the field, the pavement filled with the colour beside it), uOut (1.2 m), uTown (13.8 x 8.1 km along the
//                 runways, 2.2 m under the final of 28L and 28R, coarser with the distance from it: place = asinh, tools/world/ground_pictures.py TOWN), uReg (8 m, 24 km);
//                 from there to 40 km dry grass, trees and towns by height and slope [inf]
//   uMap          painted by js/live/airport.js from data/ground/pavement.js: R pavement, G kind (0 asphalt, 0.5 closed, 1 concrete), where
//                 there is no pavement G = water of the small lake beside the field
//   uTone         colour of the pavement, 0.6 m a pixel, from NAIP 2024 without paint, aircraft and shadows
//   uDet          cracks, patches and joints, 0.255 m a pixel, from the laser picture of 2019 (two layers: west and east half)
//   uWatN, uWatF  signed distance to the shore (js/world/water.js)
// Below the size of a pixel of those pictures the shader adds grain and grass blades: detail only, mean 1, the colour stays the photograph's.
defineChunk('hwdwater', `
uniform sampler2D uWaves; uniform vec4 uWind;   // wind: unit vector it blows to (x, z), speed m/s
// Sea surface after Cox and Munk (1954): mean square slope 0.003 + 0.00512 U. Four sizes of waves carry it; what is smaller than a pixel goes into the roughness, so the sun's
// path on the water stays as wide far away as it is near, and nothing flickers. d: metres from the shore; under: colour of the water body.
vec3 waterCol(vec3 wp, vec3 V, float dist, float fw, float d, vec3 under){
  float U = clamp(uWind.z, 0.4, 14.0), calm = smoothstep(0.0, 90.0, d) * 0.75 + 0.25, mss = (0.003 + 0.00512 * U) * calm;
  vec2 w = uWind.xy, q = vec2(-w.y, w.x), p = vec2(dot(wp.xz, w), dot(wp.xz, q)); float t = uTime; vec2 wander = (texture(uNoise, wp.xz / 17000.0).ra - 0.5) * vec2(70.0, 9.0); vec2 s = vec2(0.0); float left = 0.0;
  vec4 size = vec4(71.0, 26.3, 9.7, 3.3), part = vec4(0.12, 0.26, 0.34, 0.28), sp = vec4(2.6, 1.8, 1.1, 0.7);
  float gust = 0.62 + 0.76 * texture(uNoise, p / 610.0 - vec2(t * 0.004, 0.0)).b;
  for (int i = 0; i < 4; i++) { float S = size[i], a = (i == 0 ? 0.0 : i == 1 ? 0.42 : i == 2 ? -0.35 : 0.9), c = cos(a), n = sin(a), v = 1.0 - smoothstep(0.02, 0.16, fw / S); mat2 R = mat2(c, n, -n, c);
    if (v <= 0.0) { left += mss * part[i]; continue; }   // (all of it is smaller than a pixel)
    vec2 at = R * (p + wander - vec2(sp[i] * t, 0.0)) / S + float(i) * 0.37, g = texture(uWaves, at).rg * R;
    if (i < 3) { mat2 Q = mat2(0.921, -0.389, 0.389, 0.921); g = (g + texture(uWaves, Q * at * 0.731 + 0.5).rg * Q * R) * 0.707; } float vr = mss * part[i] * 0.5; s += g * sqrt(vr) * gust * v; left += vr * 2.0 * (1.0 - v * v); }
  s = s.x * w + s.y * q; vec3 N = normalize(vec3(-s.x, 1.0, -s.y)); float NoV = max(dot(N, V), 0.02), m = sqrt(left + 0.0004), r = sqrt(max(m, 0.03));
  float F = 0.02 + 0.98 * pow(1.0 - NoV, 5.0 * exp(-2.69 * m)) / (1.0 + 22.7 * pow(m, 1.5));
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.55 * m; vec3 refl = skyEnv(R, r * 5.5);
  float sh = (dist < uShadowSplits.y ? getShadowGround(wp, vec3(0, 1, 0), dist) : 1.0) * cloudShadow(wp);
  vec3 L = uSunDir, H = normalize(L + V); float NoL = max(dot(N, L), 0.0), VoH = max(dot(V, H), 0.0);
  float spec = D_GGX(max(dot(N, H), 0.0), r) * V_Smith(NoV, max(NoL, 0.02), r) * (0.02 + 0.98 * pow(1.0 - VoH, 5.0)) * NoL;
  vec3 light = uSkyUp + uSunColor / PI * max(uSunDir.y, 0.0) * mix(0.35, 1.0, sh);
  vec3 col = under * light * (1.0 - F) + refl * F + uSunColor * min(spec, 60.0) * sh;
  float foam = (1.0 - smoothstep(0.3, 1.2 + 0.18 * U, d + 1.6 * (texture(uNoise, wp.xz * 0.045 + t * 0.006).g - 0.5))) * smoothstep(0.4, 0.75, texture(uNoise, wp.xz * 0.21 - t * 0.012).g) * smoothstep(1.5, 6.0, U);
  // white caps from some 6 m/s of wind on (share of the sea after Monahan: 3.84e-6 U^3.41)
  float caps = smoothstep(1.0 - 12.0 * 3.84e-6 * pow(U, 3.41), 1.0, texture(uNoise, p / 47.0 - vec2(t * 0.02, 0.0)).g * 0.7 + texture(uNoise, p * vec2(1.0, 0.4) / 9.0 - vec2(t * 0.05, 0.0)).g * 0.42) * smoothstep(5.0, 8.0, U) * (1.0 - smoothstep(0.6, 4.0, fw));
  return mix(col, light * 0.6, max(foam * 0.45, caps * 0.6));
}
`);

// Not every piece of ground needs all of it: variants for chunks without water, without pavement, farther than 60 m from the camera (js/world/terrain.js chooses; the picture is
// the same). A graphics chip that runs every branch pays only for what a chunk can show. The tiles of the field lie inside the picture of 0.6 m and never see the one of the town; the land
// around has no pavement. So no variant reads more than 16 pictures, which is all that many chips offer (tools/world/test_ground.mjs counts them).
export const LAND_VARIANTS = { ground: {}, groundF: { NO_BLADES: 1 }, groundD: { NO_WATER: 1 }, groundDF: { NO_WATER: 1, NO_BLADES: 1 }, groundG: { NO_WATER: 1, NO_PAVE: 1, NO_BLADES: 1 },
  land: { TOWN: 1, NO_PAVE: 1 }, landF: { TOWN: 1, NO_PAVE: 1, NO_BLADES: 1 }, landG: { TOWN: 1, NO_PAVE: 1, NO_WATER: 1, NO_BLADES: 1 } };
export const LAND_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <hwdground>
#ifndef NO_WATER
#include <hwdwater>
#endif
in vec3 vWP; in vec3 vN;
uniform sampler2D uMap; uniform vec4 uMapRect; uniform vec2 uGs; uniform vec2 uGt; uniform vec2 uMapSize;
#ifndef NO_PAVE
uniform sampler2D uTone; uniform float uToneOn; uniform sampler2DArray uDet; uniform vec4 uDetP;   // metres a pixel, first pixel of the second layer, width, height of a layer; 0: not loaded
#endif
uniform vec4 uRw[2]; uniform vec4 uRwI[2];
uniform sampler2D uIn; uniform vec3 uInU; uniform vec3 uInV; uniform sampler2D uOut; uniform vec3 uOutU; uniform vec3 uOutV; uniform sampler2D uReg; uniform vec3 uRegU; uniform vec3 uRegV; uniform vec3 uOn;   // which photographs are there
#ifdef TOWN
uniform sampler2D uTown; uniform vec4 uTownS; uniform vec4 uTownT; uniform float uTownOn;   // middle, b / a, first value, 1 / length: along and across the runways
float onTown(float v, vec4 k){ float x = (v - k.x) * k.y; return (sign(x) * log(abs(x) + sqrt(x * x + 1.0)) - k.z) * k.w; }   // (asinh, exact near zero, too)
#endif
uniform vec3 uBal; uniform float uSat; uniform float uGain;
#ifndef NO_WATER
uniform sampler2D uWatN; uniform sampler2D uWatF; uniform vec4 uWatP;   // half size and reach of the near field, of the far one
#endif
uniform float uNight;
float gL;   // log2 of the metres a pixel covers, between the long and the short side of its footprint: the noise is read inside branches, where the driver may not take that itself
vec4 nz(vec2 u, float s){ return textureLod(uNoise, u, gL + log2(s * 512.0)); }
vec3 photo(vec3 c){ return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSat) * uBal * uGain; }
vec2 uvOf(vec3 U, vec3 V){ return vec2(dot(U, vec3(vWP.xz, 1.0)), dot(V, vec3(vWP.xz, 1.0))); }
float inUV(vec2 u, float e){ vec2 d = min(u, 1.0 - u); return smoothstep(0.0, e, min(d.x, d.y)); }
// what no photograph shows: dry grass and trees on the hills, towns in the flat land near the Bay
vec3 farLand(vec3 wp, vec3 N, float h){
  float n = nz(wp.xz / 9000.0, 1.0 / 9000.0).b, n2 = nz(wp.xz / 1700.0, 1.0 / 1700.0).b, slope = 1.0 - N.y;
  // colours and the share of trees measured on the photograph between 4 and 12 km: slopes to the north 65 % trees, to the south 31 % (docs/phase4_airport.md)
  float n3 = nz(wp.xz / 420.0, 1.0 / 420.0).b; vec3 grass = mix(vec3(0.215, 0.195, 0.113), vec3(0.165, 0.163, 0.098), n2), trees = vec3(0.056, 0.065, 0.040) * (0.8 + 0.4 * n3), town = vec3(0.262, 0.266, 0.232) * (0.66 + 0.34 * n2 + 0.34 * n3);
  float wood = 0.9 * smoothstep(0.38, 0.64, n * 0.35 + n2 * 0.40 + n3 * 0.25 - N.z * 0.45 + 0.01);
  return mix(town, mix(grass, trees, wood), smoothstep(35.0, 110.0, h + slope * 900.0));
}
#ifndef NO_BLADES
// blades of dry grass near the camera: the eye goes down through a layer of noise 7 cm high; -> how deep it got (0 tip .. 1 ground), brightness of the blade it met
vec2 blades(vec3 wp, vec3 V, float fw){
  vec2 st = V.xz / max(V.y, 0.10) * 0.07, p = wp.xz; float hit = 1.0, tone = 0.5;
  float tuft = nz(wp.xz * 0.083, 0.083).a;
  for (int i = 0; i < 9; i++) { float z = float(i) / 9.0; vec2 u = p + st * (1.0 - z); float b = nz(u * vec2(0.93, 0.86), 0.9).a * 0.55 + nz(u.yx * vec2(2.7, 2.9) + 0.3, 2.8).a * 0.45; if (b > 0.33 + (0.30 + 0.22 * tuft) * (1.0 - z)) { hit = z; tone = b; break; } }
  return vec2(hit, tone);
}
#endif
void main(){
  vec3 wp = vWP; vec3 V = uCamPos - wp; float dist = length(V); V /= dist; vec3 N = normalize(vN); 
  { float a = length(dFdx(wp.xz)), b = length(dFdy(wp.xz)), l = max(max(a, b), 1e-4); gL = 0.5 * log2(l * max(min(a, b), l * 0.125)); }
  float fw = length(fwidth(wp.xz)) * 0.7 + 0.0005, h = wp.y + dot(wp.xz, wp.xz) / 14.68e6;
  // ---- how far into the water, how much of the pixel is pavement
#if !defined(NO_PAVE) || !defined(NO_WATER)
  vec2 gs = vec2(dot(wp.xz, uGs), dot(wp.xz, uGt)), muv = (gs - uMapRect.xy) / uMapRect.zw; vec2 mdx = dFdx(muv), mdy = dFdy(muv); bool onMap = muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0;
  vec4 m = onMap ? textureGrad(uMap, muv, mdx, mdy) : vec4(0.0);
#endif
  float far = max(abs(wp.x), abs(wp.z)), shore = -1e3, wet = 0.0, paved = 0.0;
#ifndef NO_WATER
  if (uWatP.x > 0.0) { shore = far < uWatP.x ? (texture(uWatN, (wp.xz + uWatP.x) / (2.0 * uWatP.x)).r * 255.0 - 128.0) / 127.0 * uWatP.y : (texture(uWatF, (wp.xz + uWatP.z) / (2.0 * uWatP.z)).r * 255.0 - 128.0) / 127.0 * uWatP.w; }
  if (onMap) shore = max(shore, ((1.0 - m.r) * m.g - 0.5) * 8.0);
  wet = clamp(shore / max(fw * 1.4, 0.4) + 0.5, 0.0, 1.0);
#endif
#ifndef NO_PAVE
  float pr = 0.0;
  for (int i = 0; i < 2; i++) { vec2 d = wp.xz - uRw[i].xy; vec2 q = abs(vec2(dot(d, uRw[i].zw) - 0.5 * uRwI[i].y, dot(d, vec2(-uRw[i].w, uRw[i].z)))) - vec2(0.5 * uRwI[i].y, uRwI[i].x); float o = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), f = max(fw * 0.6, 1e-3); pr = max(pr, 1.0 - smoothstep(-f, f, o)); }
  // the border of asphalt and grass: straight as it was laid, over a hand's breadth the grass thins out on it; from some metres away it is as wide as a pixel
  if (onMap) { float tp = length(vec2(length(mdx * uMapSize), length(mdy * uMapSize))) * 0.7, close = 1.0 - smoothstep(0.02, 0.10, fw);
    float b = m.r + close * 0.5 * (nz(wp.xz * 0.21, 0.21).g - 0.5) * m.r * (1.0 - m.r); paved = max(pr, mix(clamp((b - 0.5) / max(1.5 * tp, 0.16) + 0.5, 0.0, 1.0), m.r, smoothstep(0.6, 1.4, tp))); } else paved = pr;
#endif
  bool dry = wet < 1.0;
  // ---- photographs, only where neither asphalt nor water covers the pixel
  vec2 uI = uvOf(uInU, uInV), uO = uvOf(uOutU, uOutV), uR = uvOf(uRegU, uRegV);
  vec2 dIx = dFdx(uI), dIy = dFdy(uI), dOx = dFdx(uO), dOy = dFdy(uO), dRx = dFdx(uR), dRy = dFdy(uR);
  float wI = uOn.x * inUV(uI, 0.02), wO = uOn.y * inUV(uO, 0.02), wR = uOn.z * inUV(uR, 0.05); vec3 land = vec3(0.0);
  float wT = 0.0;
#ifdef TOWN
  vec2 tw = vec2(dot(wp.xz, uGs), dot(wp.xz, uGt)), uT = vec2(onTown(tw.x, uTownS), onTown(tw.y, uTownT)), dTx = dFdx(uT), dTy = dFdy(uT); wT = uTownOn * inUV(uT, 0.05);
#endif
  if (dry && paved < 1.0) {
  if (max(wT, max(wO, wI)) < 1.0) { vec3 f = wR < 1.0 ? farLand(wp, N, h) : vec3(0.0); if (wR > 0.0) f = mix(f, photo(textureGrad(uReg, uR, dRx, dRy).rgb), wR); land = f; }
#ifdef TOWN
  if (wT > 0.0 && wO < 1.0) land = mix(land, photo(textureGrad(uTown, uT, dTx, dTy).rgb), wT);
#endif
  if (wO > 0.0 && wI < 1.0) land = mix(land, photo(textureGrad(uOut, uO, dOx, dOy).rgb), wO);
  float coarse = (1.0 - wO) * (1.0 - wT) * wR * (1.0 - smoothstep(1.0, 5.0, fw)); if (coarse > 0.0) land *= 1.0 + coarse * (0.44 * (nz(wp.xz / 620.0, 1.0 / 620.0).g - 0.5) + 0.34 * (nz(wp.xz / 210.0, 1.0 / 210.0).a - 0.5) + 0.22 * (nz(wp.xz / 71.0 + 0.3, 1.0 / 71.0).a - 0.5));   // [inf: drawn; the photograph has 8 m a pixel there]
  // the picture of the town has 2 to 8 m a pixel: from a low final a pixel covers many of the screen, and drawn grain of the size of cars and roofs keeps it from being a smear [inf: detail only]
#ifdef TOWN
  { float g = wT * (1.0 - wO) * (1.0 - smoothstep(0.35, 1.8, fw)); if (g > 0.0) land *= 1.0 + g * (0.30 * (nz(wp.xz / 233.0, 1.0 / 233.0).a - 0.5) + 0.26 * (nz(wp.xz / 97.0 + 0.3, 1.0 / 97.0).a - 0.5)); }
#endif
  vec3 lp = land;
  if (wI > 0.0) { land = mix(land, photo(textureGrad(uIn, uI, dIx, dIy).rgb), wI); lp = photo(textureLod(uIn, uI, 2.0).rgb); }
  else if (wO > 0.0) lp = photo(textureLod(uOut, uO, 1.5).rgb);
#ifdef TOWN
  else if (wT > 0.0) lp = photo(textureLod(uTown, uT, 1.0).rgb);
#endif
  // close to the camera a pixel of the photograph covers many of the screen: grass gets a slightly wider mean of the photograph and drawn blades, everything else keeps the photograph
  float near = 1.0 - smoothstep(0.05, 0.35, fw), veg = smoothstep(0.03, 0.09, (lp.g - lp.b) / max(lp.r + lp.g + lp.b, 1e-3));
  if (near > 0.0) { float n0 = nz(wp.xz * 0.043, 0.043).g, n1 = nz(wp.xz * 0.19, 0.19).g, n2 = nz(wp.xz * 0.47 + 0.4, 0.47).a;
    vec3 g = mix(land, lp, 0.6) * (0.74 + 0.20 * n0 + 0.18 * n1 + 0.14 * n2); land = mix(land, g, near * veg); land *= mix(1.0, (0.90 + 0.11 * nz(wp.xz * 0.231, 0.231).a + 0.09 * n2) * (0.93 + 0.14 * nz(wp.xz * 1.13 + 0.2, 1.13).a), near * (1.0 - veg));
#ifndef NO_BLADES
    if (dist < 60.0 && veg > 0.0) { vec2 b = blades(wp, V, fw); float k = veg * (1.0 - smoothstep(18.0, 60.0, dist)); land *= mix(1.0, (1.17 - 0.55 * b.x) * (0.80 + 0.40 * b.y), k); }
#endif
  }
  }
  vec3 albedo = land; float rough = 0.95;
#ifndef NO_PAVE
  if (dry && paved > 0.0) {
    vec3 tone = uToneOn > 0.5 ? photo(textureGrad(uTone, muv, mdx, mdy).rgb) : vec3(0.29, 0.28, 0.255);
    float conc = smoothstep(0.7, 0.9, m.g), g0 = nz(wp.xz * 0.231, 0.231).a, g1 = nz(wp.xz * 1.13 + 0.2, 1.13).a, g2 = nz(wp.xz * 0.061, 0.061).a;
    float k = 1.0;
    if (uDetP.x > 0.0) { vec2 px = (gs - uMapRect.xy) / uDetP.x; float l = step(uDetP.y + 0.5 * (uDetP.z - (uMapRect.z / uDetP.x - uDetP.y)), px.x); vec2 sz = uDetP.zw, u = vec2(px.x - l * uDetP.y, px.y) / sz; vec2 gx = mdx * uMapRect.zw / uDetP.x / sz, gy = mdy * uMapRect.zw / uDetP.x / sz;
      float e = (textureGrad(uDet, vec3(u, l), gx, gy).r - 128.5 / 255.0) * 0.502; k = 1.0 + (e < 0.0 ? 3.4 : 1.6) * e; }
    tone *= max(k, 0.35) * (0.90 + 0.10 * g2 + 0.10 * g0) * (1.0 + (g1 - 0.5) * mix(0.34, 0.16, conc));
    albedo = mix(albedo, tone, paved); rough = mix(rough, 0.84, paved);
  }
#endif
  vec3 col = vec3(0.0);
  if (dry) {
  float sh = getShadowGround(wp, N, dist) * cloudShadow(wp), NoL = max(dot(N, uSunDir), 0.0);
  // a photograph of hills already holds the light and shade of its own hour: of the slope only a part is lit again [inf]
  NoL = mix(NoL, max(uSunDir.y, 0.0), 0.35 * smoothstep(1500.0, 4000.0, far) * step(0.0, uSunDir.y));
  vec3 amb = mix(uSkyHorizon, uSkyUp, N.y * 0.5 + 0.5) * skyOpen(wp); col = albedo / PI * uSunColor * NoL * sh + albedo * amb;
  vec3 H = normalize(uSunDir + V); col += uSunColor * D_GGX(max(dot(N, H), 0.0), rough) * 0.03 * NoL * sh * (1.0 - rough) * 2.0 * paved;
  }
#ifndef NO_WATER
  if (wet > 0.0) { vec3 body = vec3(0.036, 0.050, 0.040); if (wR > 0.0) { vec3 c = textureLod(uReg, uR, 5.0).rgb; c = mix(vec3(dot(c, vec3(0.33))), c, 0.6) / vec3(0.183, 0.206, 0.168); body = mix(body, body * clamp(c, 0.7, 1.7), 0.7 * wR); }
    body = mix(body * vec3(1.6, 1.45, 1.2), body, smoothstep(0.0, 260.0, shore));   // (mud stirred up in the shallows)
    col = mix(col, waterCol(wp, V, dist, fw, shore, body), wet); }
  else if (shore > -4.0) col *= 1.0 - 0.35 * smoothstep(-4.0, -0.5, shore) * (1.0 - smoothstep(2.0, 12.0, fw));   // the wet edge of the shore
#endif
  col = applyFog(col, wp);
  writeOut(col, wp, 1.0);
}`;
