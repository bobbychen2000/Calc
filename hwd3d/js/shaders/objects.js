// Forked from sfo3d/js/shaders/objects.js @ a967f9b. Kept: the generic object shader (obj / objI instanced) and all its
// materials. Changed: the ground-contact AO uses uGroundRef (render item field `groundRef`, the ground y under the object)
// instead of the SFO flat ground y = 3; uAlpha screen-door fade (render item field `alpha`, fix round 1). Dropped: nothing.
// Added in phase 4 (docs/phase4_design.md 5.4): the kinds 21 to 29 of the measured buildings (js/world/building_kit.js MAT). Their patterns come from the texture
// coordinates in metres (aUV) and fade into their mean before they get smaller than a pixel; extra.w is their pitch, not an emission; colour alpha is the
// share of the sky light a surface gets (windows: pane height / 10).
// Generic object shader (buildings, jet bridges, vehicles, props) with optional instancing
export const OBJ_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
#ifdef INSTANCED
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;
#else
uniform mat4 uModel; uniform mat4 uPrevModel;
#endif
out vec3 vWP; out vec3 vN; out vec4 vCol; out vec4 vExt; out vec3 vLP; out vec3 vLN; out vec2 vUV; out vec4 vData;
void main(){
#ifdef INSTANCED
  mat4 M = mat4(vec4(iM0.x, iM1.x, iM2.x, 0.0), vec4(iM0.y, iM1.y, iM2.y, 0.0), vec4(iM0.z, iM1.z, iM2.z, 0.0), vec4(iM0.w, iM1.w, iM2.w, 1.0));
  mat4 PM = M; vData = iData;
#else
  mat4 M = uModel; mat4 PM = uPrevModel; vData = vec4(0);
#endif
  vec4 wp = M * vec4(aPos, 1.0);
  vWP = wp.xyz; vN = normalize(mat3(M) * aNrm); vCol = aCol; vExt = aExtra; vLP = aPos; vLN = aNrm; vUV = aUV;
#ifdef INSTANCED
  if (iData.w > 0.5) vCol.rgb = mix(vCol.rgb, iData.rgb, step(0.5, aCol.a) * 0.0 + (aExtra.z > 19.5 && aExtra.z < 20.5 ? 1.0 : 0.0));
#endif
  vec4 pwp = PM * vec4(aPos, 1.0);
  emitClip(wp.xyz, pwp.xyz);
}`;

export const OBJ_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vWP; in vec3 vN; in vec4 vCol; in vec4 vExt; in vec3 vLP; in vec3 vLN; in vec2 vUV; in vec4 vData;
uniform float uEmissiveBoost; uniform float uNight; uniform float uGroundRef;
// uAlpha (fix round 1): screen-door fade of one item (an aircraft fading in / out on a re-placement). The program has no
// blending; a 4x4 ordered-dither threshold discards a growing share of fragments, so a fade reads as a fade, not a blink
uniform float uAlpha;
float bayer4(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4; int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + 0.5) / 16.0; }
float gridLine(float x, float period, float w){ float f = abs(fract(x / period + 0.5) - 0.5) * period; float fw = fwidth(x) * 0.8; return 1.0 - smoothstep(w, w + fw, f); }
// how much of a pixel (width w, in periods) lies between a and b of a period of 1, x = place in the period
float cover(float x, float a, float b, float w){ return clamp((x - a) / w + 0.5, 0.0, 1.0) - clamp((x - b) / w + 0.5, 0.0, 1.0); }
float band(float x, float a, float b, float w){ x = fract(x); return cover(x, a, b, w) + cover(x - 1.0, a, b, w) + cover(x + 1.0, a, b, w); }
// a line of half width h (in periods) at every whole number
float ruleAt(float x, float h, float w){ return min(1.0, band(x + 0.5, 0.5 - h, 0.5 + h, max(w, 1e-4))); }
// the same for fine stripes in full contrast: the mean over two pixels, the middle one counting most (a mean over one still lets three pixels a stripe beat with the picture's own raster)
float ease(float t){ t = clamp(0.5 * t + 0.5, 0.0, 1.0); return t < 0.5 ? 2.0 * t * t : 1.0 - 2.0 * (1.0 - t) * (1.0 - t); }
float wide(float x, float a, float b, float w){ return ease((x - a) / w) - ease((x - b) / w); }
float stripe(float x, float a, float b, float w){ x = fract(x); return wide(x, a, b, w) + wide(x - 1.0, a, b, w) + wide(x + 1.0, a, b, w); }
// box ribs of a metal sheet: share of the pixel on the flank that faces along u, on the one that faces back, on the rib as a whole. From some six pixels a rib on they go over into their mean, before the raster of the
// picture makes rings and waves of them (R-125)
vec3 boxRib(float x, float w){ w = max(w, 0.02); return mix(vec3(0.08, 0.08, 0.22), vec3(stripe(x, 0.02, 0.10, w), stripe(x, 0.24, 0.32, w), stripe(x, 0.06, 0.28, w)), 1.0 - smoothstep(0.16, 0.40, w)); }
void main(){
  if (uAlpha < 0.999 && uAlpha >= 0.0 && bayer4(gl_FragCoord.xy) > uAlpha) discard;
  vec3 wp = vWP; vec3 V = uCamPos - wp; float dist = length(V); V /= dist;
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 Ns = normalize(cross(dFdx(vWP - uCamPos), dFdy(vWP - uCamPos))); if (dot(Ns, V) < 0.0) Ns = -Ns;   // Ns: the surface's own, for the shadow map (ribs and leaves turn N below)
  vec3 albedo = vCol.rgb; float rough = vExt.x, metal = vExt.y; int mat = int(vExt.z + 0.5); float emis = vExt.w;
  vec3 LN = normalize(vLN);
  // wall param: u along wall, v = height
  vec2 wt = normalize(vec2(-LN.z, LN.x) + 1e-5);
  float u = dot(vLP.xz, wt), v = vLP.y;
  float ao = 1.0; float specOcc = 1.0, ribs = 0.0, graze = 1.0;   // ribs: what the ribs of a sheet add to the sun's light on it (cosine); graze: share of a sun almost along the sheet that gets past the ribs
  vec3 extraEmis = vec3(0); float meshA = 1.0;
  if (mat == 1) { // glass curtain wall
    float isWall = 1.0 - abs(LN.y);
    float mull = max(gridLine(u, 1.8, 0.035), gridLine(v, 3.9, 0.06)) * (1.0 - smoothstep(150.0, 600.0, dist) * 0.7);
    float spandrel = step(fract(v / 3.9), 0.12);
    vec3 glass = vec3(0.03, 0.042, 0.05);
    albedo = mix(glass, vec3(0.28, 0.29, 0.3), max(mull, spandrel * 0.5) * isWall);
    rough = mix(0.05, 0.4, mull); metal = mix(0.0, 0.8, mull);
    // interior hint
    float room = texture(uNoise, vec2(floor(u / 1.8) * 0.13, floor(v / 3.9) * 0.37)).r;
    albedo += vec3(0.02, 0.018, 0.015) * room * (1.0 - mull) * isWall;
    extraEmis += vec3(1.0, 0.86, 0.68) * uNight * (0.35 + 0.9 * room) * (1.0 - mull) * (1.0 - spandrel) * isWall * 0.9;
  } else if (mat == 2) { // concrete panels
    float seam = max(gridLine(u, 3.0, 0.02), gridLine(v, 1.5, 0.02));
    albedo *= (0.9 + 0.2 * texture(uNoise, vec2(u, v) * 0.05).b) * (1.0 - 0.25 * seam);
    albedo *= 1.0 - 0.25 * smoothstep(3.0, 0.0, v) * texture(uNoise, vec2(u * 0.1, 0.5)).g; // grime at base
  } else if (mat == 3) { // parking garage facade
    float lvl = fract(v / 3.3);
    float open = step(0.28, lvl) * step(lvl, 0.9) * (1.0 - abs(LN.y));
    float col_ = gridLine(u, 9.0, 0.35);
    open *= 1.0 - col_;
    vec3 inside = vec3(0.03);
    // parked cars silhouettes
    float car = step(0.28, lvl) * step(lvl, 0.55) * step(0.35, fract(u / 2.7)) * step(texture(uNoise, vec2(floor(u / 2.7) * 0.11, floor(v / 3.3) * 0.23)).r, 0.6);
    inside = mix(inside, vec3(0.12, 0.13, 0.14) * (0.5 + texture(uNoise, vec2(floor(u / 2.7) * 0.3, 0.1)).g), car);
    albedo = mix(albedo, inside, open); rough = mix(rough, 1.0, open); specOcc = 1.0 - open;
    extraEmis += vec3(0.9, 0.95, 1.0) * uNight * open * 0.35;
  } else if (mat == 4) { // corrugated metal
    float rib = sin(u * 6.2831 / 0.25);
    N = normalize(N + (vec3(wt.x, 0, wt.y)) * rib * 0.12 * (1.0 - abs(LN.y)) * (1.0 - smoothstep(20.0, 120.0, dist)));
    albedo *= 0.95 + 0.1 * texture(uNoise, vec2(u * 0.02, v * 0.1)).b;
    albedo *= 1.0 - 0.3 * smoothstep(1.5, 0.0, v);
  } else if (mat == 5) { // flat roof
    vec2 rp = wp.xz;
    albedo *= 0.8 + 0.35 * texture(uNoise, rp * 0.01).b;
    float hv = step(0.82, texture(uNoise, floor(rp / 6.0) * 0.173).r);
    albedo = mix(albedo, vec3(0.62, 0.62, 0.6), hv * 0.6);
  } else if (mat == 6) { // punched windows (hotel/office)
    float isWall = 1.0 - abs(LN.y);
    vec2 cell = vec2(fract(u / 3.2), fract(v / 3.5));
    float win = step(0.18, cell.x) * step(cell.x, 0.82) * step(0.3, cell.y) * step(cell.y, 0.85) * isWall;
    win *= 1.0 - smoothstep(300.0, 1200.0, dist) * 0.6;
    albedo = mix(albedo, vec3(0.06, 0.07, 0.08), win); rough = mix(rough, 0.08, win);
    float lit = step(0.45, texture(uNoise, vec2(floor(u / 3.2) * 0.173, floor(v / 3.5) * 0.311)).g);
    extraEmis += vec3(1.0, 0.82, 0.6) * uNight * win * lit * 0.9;
  } else if (mat == 7) { // foliage
    float n = texture(uNoise, vLP.xz * 0.4 + vLP.y * 0.3 + vData.xy).g;
    albedo *= 0.65 + 0.7 * n; ao = 0.7 + 0.3 * smoothstep(-1.0, 1.0, vLP.y);
    N = normalize(N + (texture(uNoise, vLP.xz * 0.9 + vLP.y).rgb - 0.5) * 0.8);
  } else if (mat == 9) { // jet bridge tunnel: vertical ribs + window strip (uv: x along 0..1, y 0..1)
    float along = vUV.x * max(vData.x, 1.0); float isSide = 1.0 - abs(LN.y);
    float rib = sin(along * 6.2831 / 0.35);
    N = normalize(N + vec3(0.0, 0.0, 0.0));
    albedo *= 0.93 + 0.07 * rib * isSide;
    float strip = step(0.5, vUV.y) * step(vUV.y, 0.72) * isSide * step(0.25, fract(along / 1.4)) * (1.0 - abs(LN.x));
    albedo = mix(albedo, vec3(0.03, 0.04, 0.05), strip); rough = mix(rough, 0.08, strip);
    extraEmis += vec3(1.0, 0.88, 0.7) * uNight * strip * 0.7;
    albedo *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.15, vUV.y)) * isSide;
  } else if (mat == 11) { // parking roof with cars
    vec2 rp = vLP.xz;
    vec2 g = vec2(rp.x / 2.7, rp.y / 5.5);
    vec2 cf = fract(g); vec2 cc = floor(g);
    float row = step(1.0, mod(cc.y, 3.0));
    float occ = step(hash12(cc + 5.3), 0.62) * row;
    float car = occ * step(0.15, cf.x) * step(cf.x, 0.85) * step(0.12, cf.y) * step(cf.y, 0.88);
    float stripe = row * step(0.95, cf.x);
    albedo = mix(albedo, vec3(0.8), stripe * 0.6);
    // US car colour mix: white, black, grey, silver, red, blue, other (linear albedo)
    float h1 = hash12(cc + 17.1);
    vec3 carCol = h1 < 0.25 ? vec3(0.72) : h1 < 0.47 ? vec3(0.025) : h1 < 0.65 ? vec3(0.14) : h1 < 0.75 ? vec3(0.42, 0.43, 0.45) : h1 < 0.85 ? vec3(0.33, 0.025, 0.02) : h1 < 0.94 ? vec3(0.02, 0.05, 0.19) : vec3(0.28, 0.22, 0.14);
    float fade = smoothstep(90.0, 450.0, dist); // far away: average colour, no aliasing noise
    albedo = mix(albedo, carCol, car * (1.0 - fade)); albedo = mix(albedo, albedo * 0.85 + vec3(0.06), fade * 0.5); rough = mix(rough, 0.3, car);
  } else if (mat == 12) { // tower cab glass (tinted, slanted)
    float mull = gridLine(atan(vLP.z, vLP.x) * 10.0, 1.0, 0.03);
    albedo = mix(vec3(0.02, 0.035, 0.04), vec3(0.3), mull); rough = mix(0.04, 0.5, mull); metal = 0.0;
    extraEmis += vec3(0.25, 0.4, 0.35) * uNight * (1.0 - mull) * 0.25;
  } else if (mat == 15) { // apron-level service facade: ribbed metal panels, roll-up doors, grime at the base
    float isWall = 1.0 - abs(LN.y); float hv = v - 3.0;
    float rib = gridLine(u, 0.6, 0.04) * (1.0 - smoothstep(40.0, 200.0, dist));
    albedo *= 1.0 - 0.12 * rib;
    float cell = floor(u / 14.0); float fu = u - cell * 14.0; float hd = fract(sin(cell * 12.9898) * 43758.5453);
    float door = step(3.5, fu) * step(fu, 8.7) * step(hv, 4.1) * step(0.35, hd) * isWall;
    float slat = 0.9 + 0.1 * sin(hv * 6.2831 / 0.14);
    albedo = mix(albedo, vec3(0.44, 0.45, 0.46) * slat, door);
    float pdoor = step(10.2, fu) * step(fu, 11.2) * step(hv, 2.2) * step(hd, 0.6) * isWall; albedo = mix(albedo, vec3(0.2, 0.22, 0.25), pdoor);
    albedo = mix(albedo, vec3(0.34, 0.35, 0.36), step(4.55, hv) * isWall);
    albedo *= 1.0 - 0.28 * smoothstep(0.7, 0.0, hv) * isWall;
    extraEmis += vec3(1.0, 0.85, 0.6) * uNight * door * step(0.8, hd) * 0.6; // a few open, lit bays at night
  } else if (mat == 16) { // tower glass ribbon with LED back-lighting ("waterfall"), lit at night
    albedo = vec3(0.03, 0.04, 0.05); rough = 0.06; metal = 0.0;
    float wave = 0.55 + 0.45 * sin(v * 0.21 - uTime * 0.9);
    extraEmis += uNight * mix(vec3(0.15, 0.45, 1.0), vec3(0.2, 0.9, 0.9), wave) * (1.4 + 0.8 * wave);
  } else if (mat == 14) { // floodlight / lamp lens: lit at night
    extraEmis += albedo * uNight * 40.0; rough = 0.1;
  } else if (mat == 13) { // hangar door
    float panel = gridLine(u, 6.0, 0.08); float rib = sin(v * 6.2831 / 0.4);
    albedo *= (0.95 + 0.05 * rib) * (1.0 - 0.3 * panel);
  } else if (mat >= 21 && mat <= 29) { // the measured buildings
    vec2 q = vUV, fw = max(fwidth(q), vec2(1e-5)); float P = vExt.w; emis = 0.0;
    vec3 dpx = dFdx(vWP - uCamPos), dpy = dFdy(vWP - uCamPos); vec2 dqx = dFdx(q), dqy = dFdy(q); float dt = dqx.x * dqy.y - dqy.x * dqx.y;
    vec3 T = (dpx * dqy.y - dpy * dqx.y) * sign(dt); T = length(T) > 1e-12 ? normalize(T) : vec3(1, 0, 0);
    vec3 grit = texture(uNoise, q * vec2(0.021, 0.013) + 0.37).rgb;
    if (mat != 25 && mat != 27 && mat != 29) ao = vCol.a;
    if (mat == 21 || mat == 22 || mat == 23 || mat == 28) { // ribbed sheet: wall, sliding leaf, leaf with a fold, band under the roof
      float pitch = mat == 21 || mat == 28 ? max(P, 0.05) : 0.305; vec3 rb = boxRib(q.x / pitch, fw.x / pitch);
      // the sun's light on both flanks and on the flat part, each worked out for itself and then averaged: a mean normal gives another light than the sheet has when a low sun meets one flank only
      graze = smoothstep(0.02, 0.14, dot(N, uSunDir));   // (the last degrees: one rib stands in the light of the next, and a shadow map cannot say either what a sun along a wall reaches: it left an edge where one map ends and the next begins)
      ribs = rb.x * max(dot(normalize(N + T * 0.62), uSunDir), 0.0) + rb.y * max(dot(normalize(N - T * 0.62), uSunDir), 0.0) + (1.0 - rb.x - rb.y) * max(dot(N, uSunDir), 0.0);
      N = normalize(N + T * (rb.x - rb.y) * 0.62); ribs -= max(dot(N, uSunDir), 0.0); albedo *= 1.0 + (rb.z - 0.22) * 0.05; ao *= 1.0 + 0.10 * (rb.z - 0.22);
      float streak = texture(uNoise, vec2(q.x * 0.31, q.y * 0.017 + 0.2)).g; albedo *= 0.93 + 0.12 * grit.b;
      if (mat == 28) { albedo = mix(albedo, vec3(dot(albedo, vec3(0.5, 0.4, 0.1))) * 1.35, 0.10 * grit.g); albedo *= 0.94 + 0.10 * streak; rough = 0.74; }
      else { albedo *= 1.0 - (0.07 + 0.10 * streak) * smoothstep(1.4, 0.0, q.y); albedo = mix(albedo, albedo * vec3(0.80, 0.76, 0.70), smoothstep(0.45, 0.02, q.y) * (0.35 + 0.5 * grit.r)); }
      if (mat == 22) { albedo *= 0.965 + 0.07 * P; float foot = 1.0 - smoothstep(0.10, 0.10 + fw.y, q.y); albedo *= 1.0 - 0.45 * foot; }
      if (mat == 23) { float s = 1.0 - smoothstep(0.02, 0.02 + fw.y, abs(q.y - P)); albedo *= 1.0 - 0.75 * s * min(1.0, 0.04 / fw.y); }
    } else if (mat == 24) { // plaster, concrete, panels; P: distance of the joints
      albedo *= 0.88 + 0.22 * grit.b; albedo *= 0.96 + 0.08 * texture(uNoise, q * 0.23).r;
      if (P > 0.0) { float j = max(ruleAt(q.x / P, 0.006 / P, fw.x / P), ruleAt(q.y / 2.44, 0.006 / 2.44, fw.y / 2.44)); albedo *= 1.0 - 0.45 * j; }
      if (!(P < 0.0)) albedo *= 1.0 - 0.16 * smoothstep(0.8, 0.0, q.y) * (0.4 + grit.r) * (1.0 - abs(LN.y));
      if (P < 0.0) extraEmis += albedo * vec3(1.0, 0.93, 0.80) * uNight * 0.55 * vCol.a;
    } else if (mat == 25 || mat == 27) { // glass with frames: q counts panes, |P| = width of a pane (negative: solar panel), 10 alpha = its height
      bool open = P > 50.0; if (open) P -= 100.0;   // + 100: no blinds behind the glass
      float pw = abs(P), ph = max(vCol.a * 10.0, 0.2); vec2 hw = vec2(0.028 / pw, 0.028 / ph); float m = max(ruleAt(q.x, hw.x, fw.x), ruleAt(q.y, hw.y, fw.y));
      vec2 cell = floor(q); float h1 = hash12(cell + 3.7), h2 = hash12(floor(cell * vec2(0.34, 1.0)) + 11.3); float far = smoothstep(0.35, 1.2, max(fw.x, fw.y));
      vec3 glass = mat == 27 ? vec3(0.018, 0.028, 0.028) : vec3(0.014, 0.018, 0.022);
      float blind = P > 0.0 && mat == 25 && !open ? step(0.80, h1) * step(1.0 - fract(q.y), 0.25 + 0.75 * fract(h1 * 7.3)) * (1.0 - far) : 0.0; glass = mix(glass, vec3(0.11, 0.105, 0.095), blind * 0.7);
      if (P < 0.0) { glass = vec3(0.012, 0.016, 0.034) * (0.9 + 0.2 * h1); vec2 c = abs(fract(q * vec2(6.0, 10.0)) - 0.5); float cl = max(smoothstep(0.47, 0.49, c.x), smoothstep(0.47, 0.49, c.y)) * (1.0 - smoothstep(0.02, 0.08, max(fw.x, fw.y))); glass += 0.02 * cl; }   // solar panels
      albedo = mix(glass, vCol.rgb, m); rough = mix(0.05, 0.45, m); metal = 0.0; specOcc = mix(1.6, 1.0, m);   // (coated glass mirrors more than bare)
      if (P > 0.0 && mat == 25) { float lit = open ? step(0.35, hash12(vec2(floor(cell.x * 0.09), 7.1))) * 0.8 : step(0.70, h2); lit *= mix((0.62 + 0.62 * texture(uNoise, q * vec2(0.23, 0.31)).r) * (0.72 + 0.42 * smoothstep(0.1, 0.95, fract(q.y))), 1.0, far);   // a hall with one light behind a glass front, rooms of three panes else; brighter under the ceiling
        extraEmis += mix(vec3(1.0, 0.80, 0.55), vec3(0.92, 0.97, 1.0), step(0.5, hash12(floor(cell * vec2(0.12, 1.0)) + 5.1))) * uNight * lit * (0.30 + 0.45 * h1) * (1.0 - m); }
      if (mat == 27) extraEmis += vec3(0.10, 0.16, 0.13) * uNight * (1.0 - m) * 0.22;
    } else if (mat == 26) { // metal roof: standing seams at the pitch P, or a coated roof (P = 0)
      vec3 g2 = texture(uNoise, q * 0.009).rgb; albedo *= 0.90 + 0.10 * grit.b + 0.08 * g2.g;
      if (P > 0.0) { float w = fw.x / P, k = 1.0 - smoothstep(0.35, 0.9, w), s = ruleAt(q.x / P, 0.022 / P, w); N = normalize(N + T * (band(q.x / P, 0.0, 0.03 / P, max(w, 0.02)) - band(q.x / P, 1.0 - 0.03 / P, 1.0, max(w, 0.02))) * 0.6 * k); albedo *= 1.0 - 0.10 * s * k; albedo *= 0.985 + 0.03 * hash12(vec2(floor(q.x / P), 3.0)) * k;
        albedo *= 1.0 - 0.06 * smoothstep(0.55, 0.8, texture(uNoise, vec2(q.x * 0.4, q.y * 0.02)).g); }
      else albedo *= 1.0 - 0.10 * smoothstep(0.50, 0.78, texture(uNoise, q * 0.05).g);
    } else { // chain link: share of a pixel covered by wire; more of it when seen at a slant
      float c = max(P, 0.02), w = max(fw.x, fw.y) * 1.41 / c, h = 0.045; vec2 d = vec2(q.x + q.y, q.x - q.y) / (c * 1.41); float a = max(ruleAt(d.x, h, w), ruleAt(d.y, h, w));
      a = mix(a, 1.0 - (1.0 - 2.0 * h) * (1.0 - 2.0 * h), smoothstep(0.35, 0.9, w)); meshA = 1.0 - pow(1.0 - clamp(a, 0.0, 0.98), min(4.0, 1.0 / max(abs(dot(vLN, V)), 0.2)));
    }
  }
  float sh = graze > 0.0 ? getShadow(wp, Ns, dist) * cloudShadow(wp) * graze : 0.0;
  // cheap ground-contact AO for buildings
  // ground-contact AO: height above the ground under the object (uGroundRef = item.groundRef, set by the renderer for
  // every draw; -1e4 = off). sfo3d used wp.y - 3.0 (its flat GROUND_Y = 3); HWD ground is 8.4-15.9 m NAVD 88.
  if (mat >= 21) { if (uGroundRef > -1000.0) ao *= mix(0.72, 1.0, smoothstep(0.0, 1.6, wp.y - uGroundRef)); }
  else if (mat != 7 && uGroundRef > -1000.0) ao *= mix(0.55, 1.0, smoothstep(0.0, 4.0, wp.y - uGroundRef));
  vec3 col = shadePBR(albedo, N, V, rough, metal, sh, ao, specOcc);
  col += albedo * emis * uEmissiveBoost + extraEmis + albedo * uSunColor * (ribs * sh * 0.96 * (1.0 - metal) / PI);
  if (mat == 7) col += albedo * uSunColor * 0.08 * max(dot(-V, uSunDir), 0.0) * sh; // translucency
  col = applyFog(col, wp);
  writeOut(col, wp, meshA);
}`;
