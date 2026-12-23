// SHA Live 3D surroundings (new): the programs that draw the land round the airport (js/world/surroundings.js). All of it is generic [inf].
//   city / cityP    buildings: instanced kits (a box of any size with details in metres) / outlines from the map; one facade shader. Parts of a kit (aExtra.w): 0 wall, 1 flat roof,
//                   2 pitched roof, 3 stair house, 4 plant, 5 rim, 6 front of a balcony, 7 letters on the roof, 8 crane, 9 building site in its nets, 10 bare concrete, 11 solar heater,
//                   12 steel tank, 14 blue sheet, 15 green roof, 16 dome
//   citySh / cityPSh, treeSh   their shadows, laid flat on the ground along the sun (no shadow map reaches a city): blend 'light', dst x (1 + src), src < 0
//   tree            crowns: pictures baked at the start (js/world/surroundings_tree.js: normal, depth inside the crown, cover), turned to the camera, lit here
//   road            streets as strips: asphalt, lanes, kerbs, medians, also raised
//   car, carLight   cars, and their lamps from dusk on
// Nothing here is a sampler of the ground program (16 of 16 taken). Light and air come from js/shaders/common.js (skyLight, applyFog).
import { GROUND_Y } from '../geo.js';
const G = GROUND_Y.toFixed(3);

// a share of a pixel: [a, b] of a pattern of period 1 seen through a pixel f wide; far away its mean, so that nothing glitters
const PULSE = `
float pulse(float x, float a, float b, float f){ x = fract(x); f = max(f, 1e-4); float p = clamp((x - a) / f + 0.5, 0.0, 1.0) - clamp((x - b) / f + 0.5, 0.0, 1.0); return mix(p, b - a, smoothstep(0.35, 0.95, f)); }
float hs(float a, float b){ return hash12(vec2(a, b) + 0.37); }
// what the neighbours leave of the sun at height v above the ground: their mean height and distance against the sun's height (1: all of it)
float overRoofs(float v, float u, float open, float H, float D){ float te = max(uSunDir.y, 0.0) / max(length(uSunDir.xz), 1e-3), n = hs(floor(u / 17.0), 4.0), h = H * (0.45 + 0.85 * n) - D * te; return mix(smoothstep(h - 1.2, h + 1.8, v), 1.0, open); }`;

const STYLE = `float houseStyle(float estate){ float q = fract(estate * 29.3); return q < 0.42 ? 0.0 : q < 0.72 ? 1.0 : 2.0; }     // 0 balconies that stand out, 1 enclosed balconies and piers, 2 framed windows with coloured fields`;
const CITY_IN = `
${STYLE}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
#ifndef CITY_POLY
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;
#endif
// kit: corner = aPos x (length, height, depth) + aExtra.xyz (metres) + the ridge (aUV.x); aUV.y: share of the way round a round wall; aExtra.w = part; aCol.x = least length this piece needs,
// aCol.y: 1 only under a flat roof, 2 only with a ridge height; aCol.z: share of the buildings that have it (-1: not for round, site and block), aCol.w: which ones
void place(out vec3 wp, out vec3 N, out vec4 F, out vec4 I, out vec4 J){
#ifdef CITY_POLY
  wp = vec3(aPos.x, aPos.y + ${G}, aPos.z); N = aNrm; F = vec4(aUV, aNrm.y > 0.5 ? aUV.y : aExtra.z, aExtra.w); float k = floor(aCol.x + 0.5); I = vec4(mod(k, 8.0), floor(k / 8.0), aCol.y, aCol.z); J = vec4(aCol.w, aExtra.x, aExtra.y, 0.0);
#else
  vec3 dim = vec3(iM1.x, iM1.z, iM1.y), off = aExtra.xyz, n = aNrm; float part = aExtra.w, knd = mod(iM2.x, 8.0);
  if (part > 7.5 && part < 8.5) { float a = 6.2832 * fract(iM2.z * 91.7), ca = cos(a), sa = sin(a); off.xz = vec2(off.x * ca - off.z * sa, off.x * sa + off.z * ca); n.xz = vec2(n.x * ca - n.z * sa, n.x * sa + n.z * ca); }   // (cranes turn into the wind)
  vec3 l = aPos * dim + off; l.y += aUV.x * iM1.w;
  if (iM1.x < aCol.x || (aCol.y > 0.5 && aCol.y < 1.5 && iM1.w > 0.0) || (aCol.y > 1.5 && iM1.w <= 0.0) || (aCol.z > 0.0 && fract(iM2.z * 57.31 + aCol.w * 0.618034) > aCol.z) || (aCol.z < -0.5 && knd > 4.5)) l = vec3(0.0);
  if (part > 5.5 && part < 6.5 && houseStyle(iM2.w) > 0.5) l = vec3(0.0);            // (only estates of the first style have balconies that stand out)
  if (part > 1.5 && part < 2.5 && iM1.w <= 0.0) { part = 1.0; l = aPos * dim; n = vec3(0.0, 1.0, 0.0); }      // no ridge: a flat roof, without eaves
  if (part > 1.5 && part < 2.5) n = normalize(vec3(0.0, 0.5 * iM1.y, aNrm.z * max(iM1.w, 0.01)));
  float c = iM0.z, s = iM0.w; wp = vec3(iM0.x + l.x * c - l.z * s, ${G} + l.y, iM0.y + l.x * s + l.z * c); N = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
  bool xf = abs(aNrm.x) > 0.5, rd = knd > 4.5 && knd < 5.5 && abs(aNrm.y) < 0.5; F = vec4(xf ? l.z + 0.5 * iM1.y : l.x + 0.5 * iM1.x, l.y, aNrm.y > 0.5 ? l.z + 0.5 * iM1.y : xf ? iM1.y : iM1.x, iM1.z); if (rd && part < 0.5) F.x = aUV.y * 3.1416 * iM1.x; if (part > 6.5 && part < 7.5) F = vec4(mod(aUV.y, 100.0), step(50.0, aUV.y), iM1.x, iM1.z); I = vec4(mod(iM2.x, 8.0), floor(iM2.x / 8.0), iM2.y, iM2.z);
  J = vec4(iM2.w, part, xf ? 2.0 : (aNrm.z > 0.0 ? 0.0 : 1.0), iData.x);
#endif
}`;
export const CITY_VS = `
#include <common>
#include <vout>
${CITY_IN}
out vec3 vWP; out vec3 vN; out vec4 vF; flat out vec4 vI; flat out vec4 vJ;
void main(){ vec3 wp, N; place(wp, N, vF, vI, vJ); vWP = wp; vN = N; emitClip(wp, wp); }`;

export const CITY_FS = `
#include <common>
#include <fout>
in vec3 vWP; in vec3 vN; in vec4 vF; flat in vec4 vI; flat in vec4 vJ; uniform float uNight;
${PULSE}
${STYLE}
float bar(vec2 p, vec2 a, vec2 b, float w, float f){ vec2 d = b - a, q = p - a; float t = clamp(dot(q, d) / dot(d, d), 0.0, 1.0); return clamp((w - length(q - d * t)) / f + 0.5, 0.0, 1.0); }
// a made-up character on a field 0..1: a few strokes across and down in one of the usual frames; it means nothing [inf]
float glyph(vec2 p, float k, float f){
  float a = hs(k, 1.0), b = hs(k, 2.0), c = hs(k, 3.0), w = 0.055, g = 0.0, L = a < 0.45 ? 0.40 : 0.10;
  g = max(g, bar(p, vec2(L, 0.86), vec2(0.92, 0.86), w, f)); g = max(g, bar(p, vec2(L + 0.06, 0.50 + 0.1 * c), vec2(0.86, 0.50 + 0.1 * c), w, f)); g = max(g, bar(p, vec2(b < 0.5 ? L : 0.30, 0.12), vec2(0.94, 0.12), w, f));
  g = max(g, bar(p, vec2(0.5 * (L + 0.92), 0.94), vec2(0.5 * (L + 0.92), b < 0.6 ? 0.12 : 0.40), w, f)); if (b > 0.35) g = max(g, bar(p, vec2(L + 0.08, 0.80), vec2(L + 0.02, 0.10), w, f)); if (c > 0.4) g = max(g, bar(p, vec2(0.90, 0.80), vec2(0.90, 0.16), w, f));
  if (a < 0.45) { g = max(g, bar(p, vec2(0.18, 0.92), vec2(0.18, 0.10), w, f)); g = max(g, bar(p, vec2(0.04, 0.66), vec2(0.32, 0.70), w, f)); g = max(g, bar(p, vec2(0.05, 0.30), vec2(0.32, 0.40), w, f)); } return g; }
vec3 wallTint(float h, float kind){                       // paint of housing: creams, pinks, greys, ochre, brick [inf: read off photographs of Shanghai estates]
  h = fract(h * 7.13);
  if (kind > 2.5 && kind < 3.5) return h < 0.3 ? vec3(0.36, 0.36, 0.35) : h < 0.55 ? vec3(0.41, 0.395, 0.36) : h < 0.75 ? vec3(0.26, 0.27, 0.285) : h < 0.9 ? vec3(0.29, 0.235, 0.20) : vec3(0.46, 0.46, 0.45);
  return h < 0.20 ? vec3(0.430, 0.395, 0.330) : h < 0.32 ? vec3(0.385, 0.315, 0.270) : h < 0.48 ? vec3(0.385, 0.385, 0.370) : h < 0.58 ? vec3(0.410, 0.355, 0.260) : h < 0.68 ? vec3(0.250, 0.180, 0.145) : h < 0.92 ? vec3(0.520, 0.512, 0.485) : vec3(0.315, 0.335, 0.315);
}
void main(){
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  float kind0 = vI.x, kind = kind0 > 6.5 ? 3.0 : kind0 > 5.5 ? 4.0 : kind0 > 4.5 ? (vF.w < vF.z * 0.34 && vI.y < 3.5 ? 1.0 : fract(vI.w * 19.0) < 0.7 ? 3.0 : 4.0) : kind0, roof = vI.y, tone = vI.z, seed = vI.w, part = vJ.y, u = vF.x, v = vF.y, len = vF.z, H = vF.w; int face = int(vJ.z + 0.5);
  float fu = fwidth(u), fv = fwidth(v); vec3 L = uSunDir, alb, glassN = N; float glass = 0.0, lit = 0.0, ao = 1.0, dark = 0.0, rough = 0.9; vec3 litC = vec3(1.0, 0.78, 0.50); vec2 cell = vec2(0.0);
  vec3 tint = wallTint(vJ.x, kind) * mix(1.0, tone, 0.35); float open = vJ.w;
  bool wall = part < 0.5 || (part > 5.5 && part < 6.5); float glow = 0.0;
  if (wall) {                                              // ---------------- walls (6: the front of a stack of balconies)
    float te = clamp(L.y / max(dot(L.xz, N.xz), 0.12), 0.0, 2.0);                 // how far the sun reaches down behind an edge
    float streak = texture(uNoise, vec2(u * 0.021 + seed, v * 0.006 + seed)).b; alb = tint * (0.86 + 0.28 * streak);
    // rain and soot: dark runs under the edge of the roof and under the sills, a dirty foot, patches of newer paint
    float run = texture(uNoise, vec2(u * 0.13 + seed * 3.0, 0.35 + v * 0.0035)).g, soot = fract(seed * 7.7); alb *= 1.0 - (0.20 + 0.30 * soot) * smoothstep(0.42, 0.80, run) * (0.35 + 0.65 * smoothstep(H - 11.0, H - 0.5, v)); { float pt = hs(floor(u / 9.7) + seed * 9.0, floor(v / 8.7)); alb *= pt > 0.90 ? 1.10 : pt < 0.10 ? 0.90 : 1.0; }
    if (kind < 0.5 || kind > 3.5) {                        // housing: 2.9 m storeys
      float fh = 2.9, y = v / fh, fy = fv / fh, fi = floor(y), top = floor((H - 0.4) / fh), in_ = step(fi, top - 0.5), sty = houseStyle(vJ.x), kv = fract(vJ.x * 11.9); vec3 accent = fract(vJ.x * 5.1) < 0.5 ? tint * vec3(0.62, 0.55, 0.50) : fract(vJ.x * 5.1) < 0.75 ? vec3(0.30, 0.135, 0.095) : vec3(0.23, 0.26, 0.29);
      if (fract(vJ.x * 3.7) < 0.4) alb = mix(vec3(0.34, 0.27, 0.22) * (0.9 + 0.2 * streak), alb, smoothstep(-0.05, 0.05, v - 2.0 * fh));     // a darker base
      if (fract(vJ.x * 17.0) < 0.35) alb = mix(alb, accent, 0.8 * step(top - 1.5, fi) * in_); alb *= 0.965 + 0.07 * hs(fi, seed * 13.0);
      if (face == 0 || part > 5.5 || face == 3) {          // sunny side: balconies (closed with glass) and rooms take turns
        float bw = 3.5, x = u / bw, fx = fu / bw, bi = floor(x), odd = mod(bi, 2.0), h = hs(bi + seed * 91.0, fi), hb = hs(bi, floor(seed * 77.0));
        float bal = pulse(x * 0.5, 0.52, 0.98, fx * 0.5); if (part > 5.5) bal = 1.0; if (sty > 1.5) bal = 0.0;
        float w0 = 0.10 + 0.05 * kv, w1 = 0.39 - 0.05 * fract(vJ.x * 23.0), s0 = 0.30 - 0.12 * step(0.6, kv), win = pulse(x * 0.5, w0, w1, fx * 0.5) * pulse(y, s0, 0.82, fy) * (1.0 - bal), rail = bal * pulse(y, 0.02, sty > 0.5 ? 0.22 : 0.36, fy), pane = bal * pulse(y, sty > 0.5 ? 0.22 : 0.36, 0.93, fy);
        if (sty > 1.5) { win = pulse(x, 0.14, 0.80 - 0.12 * odd, fx) * pulse(y, 0.27, 0.84, fy); float field = pulse(x, 0.14, 0.80 - 0.12 * odd, fx) * pulse(y, 0.86, 1.0, fy) + pulse(x, 0.14, 0.80 - 0.12 * odd, fx) * pulse(y, 0.0, 0.25, fy); alb = mix(alb, accent, field * 0.75); alb = mix(alb, vec3(0.50, 0.49, 0.47), clamp(pulse(x, 0.11, 0.83 - 0.12 * odd, fx) * pulse(y, 0.24, 0.87, fy) - win, 0.0, 1.0) * 0.5); }
        if (sty > 0.5 && sty < 1.5) alb = mix(alb, accent, pulse(x * 0.5, 0.485, 0.52, fx * 0.5) * 0.8 + pulse(x * 0.5, 0.98, 1.0, fx * 0.5) * 0.8);                          // the piers beside the enclosed balconies
        alb = mix(alb, mix(vec3(0.52), tint * 1.12, step(0.4, fract(seed * 13.0))) * (0.9 + 0.2 * h), rail * 0.8);
        float frame = pulse(u / 0.875, 0.0, 0.10, fu / 0.875) * pane; glass = max(win, pane * step(0.10, h)) * (1.0 - 0.8 * frame); alb = mix(alb, vec3(0.50), frame * 0.6); alb = mix(alb, vec3(0.10, 0.095, 0.085), pane * (1.0 - step(0.10, h)));     // (an open balcony: a dark hole)
        float ac = pulse(x * 0.5, 0.415, 0.49, fx * 0.5) * pulse(y, 0.10, 0.34, fy) * step(0.35, h) * step(sty, 1.5); alb = mix(alb, vec3(0.46, 0.46, 0.44) * (0.75 + 0.35 * hb), ac * 0.8); alb *= 1.0 - 0.30 * pulse(x * 0.5, 0.42, 0.485, fx * 0.5) * step(sty, 1.5) * step(0.5, hs(bi, 9.0 + seed)) * (1.0 - ac);   // boxes of the air conditioning, their pipes and what runs down below them
        dark = win * pulse(y, max(0.82 - 0.09 * te, 0.3), 0.82, fy) + pane * pulse(y, max(0.93 - 0.14 * te, 0.36), 0.93, fy);    // shade of the lintel and of the balcony above
        alb *= 1.0 - 0.35 * pulse(y, 0.94, 1.0, fy) * step(sty, 1.5); { float wash = step(0.80, hs(bi + 7.0, fi + seed * 5.0)) * bal * pulse(y, 0.40, 0.66, fy) * (1.0 - smoothstep(0.5, 1.1, fy)); alb = mix(alb, hs(bi, fi + 3.0) < 0.5 ? vec3(0.42, 0.40, 0.38) : vec3(0.16, 0.19, 0.27), wash * 0.7); glass *= 1.0 - 0.7 * wash; } cell = vec2(floor(x), fi);
      } else if (face == 1) {                              // cool side: small windows and the glazed stairs
        float bw = 2.6 + 0.8 * fract(vJ.x * 31.0), x = u / bw, fx = fu / bw, st = pulse(u / 15.0, 0.46, 0.62, fu / 15.0), h = hs(floor(x), fi + seed * 51.0), a = 0.28 - 0.10 * step(0.5, h) * step(0.5, kv);
        float win = pulse(x, a, 0.72, fx) * pulse(y, 0.36, 0.80, fy) * (1.0 - st) * step(0.06, h), sw = st * pulse(y + 0.5, 0.25, 0.85, fy) * pulse(u / 15.0, 0.49, 0.59, fu / 15.0); glass = max(win, sw);
        alb *= mix(1.0, 0.92, st); float ac = pulse(x, 0.76, 0.98, fx) * pulse(y, 0.16, 0.36, fy) * step(0.62, h); alb = mix(alb, vec3(0.44, 0.44, 0.42), ac * 0.8); alb *= 1.0 - 0.28 * pulse(x, 0.80, 0.84, fx) * step(0.55, hs(floor(x), seed * 5.0)); cell = vec2(floor(x), fi + 40.0);
      } else {                                             // gable: a column or two of small windows, on some a painted field
        float x = u / max(len, 1.0), fx = fu / max(len, 1.0); float win = (pulse(x, 0.40, 0.50, fx) * step(0.25, kv) + step(12.5, len) * pulse(x, 0.72, 0.82, fx)) * pulse(y, 0.36, 0.78, fy); glass = win; if (fract(vJ.x * 41.0) < 0.3) alb = mix(alb, accent, 0.8 * pulse(x, 0.36, 0.86, fx)); cell = vec2(floor(x * 4.0) + 9.0, fi + 80.0);
      }
      glass *= in_; dark *= in_; float hc = hs(cell.x + seed * 37.0, cell.y); lit = step(hc, 0.30) * glass; if (hc > 0.19) litC = vec3(1.0, 0.92, 0.80);
      float cur = step(0.70, hs(cell.x + 5.0, cell.y + seed * 19.0)), sharp = 1.0 - smoothstep(0.5, 1.4, fv); vec3 pn = mix(vec3(0.030, 0.034, 0.040), vec3(0.055, 0.060, 0.064), hs(cell.x + 2.0, cell.y + 7.0)); alb = mix(alb, mix(pn, vec3(0.28, 0.265, 0.235) * (0.7 + 0.5 * hc), cur * 0.75 * sharp + 0.16 * (1.0 - sharp)), glass);
    } else if (kind > 2.5) {                               // offices: 3.8 m storeys, bands of glass, a glass skin or single windows between piers
      float fh = 3.8, y = v / fh, fy = fv / fh, fi = floor(y), q3 = fract(seed * 5.3), skin = step(0.62, q3), pier = step(q3, 0.30), a = mix(mix(0.32, 0.26, pier), 0.10, skin), b = mix(mix(0.86, 0.82, pier), 0.96, skin), mw = mix(mix(3.2, 4.2, pier), 1.5, skin), gap = mix(mix(0.22, 0.42, pier), 0.06, skin);
      float band = pulse(y, a, b, fy), mul = pulse(u / mw, 0.0, gap, fu / mw), in_ = step(v, H - 0.9); glass = band * (1.0 - mul) * in_; vec3 sk = fract(seed * 3.3) < 0.5 ? vec3(0.17, 0.18, 0.19) : vec3(0.27, 0.27, 0.265); alb = mix(alb, sk, skin * 0.7); alb *= 0.95 + 0.10 * hs(floor(u / (2.0 * mw)), fi + seed * 3.0);
      { float cr = (1.0 - skin) * step(24.0, len) * pulse(u / 29.0 + fract(seed * 3.9), 0.0, 0.17, fu / 29.0), cw = pulse(u / 29.0 + fract(seed * 3.9), 0.065, 0.105, fu / 29.0) * pulse(y, 0.34, 0.76, fy); glass = mix(glass, cw * in_, cr); alb *= 1.0 - 0.16 * cr * step(0.5, fract(seed * 61.0)); }       // stairs and lifts: a closed strip with small windows
      { float ac = pier * pulse(u / mw, 0.05, 0.30, fu / mw) * pulse(y, 0.06, 0.24, fy) * step(0.45, hs(floor(u / mw), fi + seed * 13.0)); alb = mix(alb, vec3(0.43, 0.43, 0.41), ac * 0.85); alb *= 1.0 - 0.24 * pulse(u / mw, 0.12, 0.20, fu / mw) * (1.0 - ac) * step(0.4, hs(floor(u / mw), seed * 7.0)); }
      alb *= 1.0 - 0.22 * pulse(y, max(a - 0.05, 0.0), a, fy) * (1.0 - skin); if (fract(seed * 47.0) < 0.5) alb *= 1.0 - 0.26 * pulse(y, 0.0, 0.055, fy) * (1.0 - skin); alb = mix(alb, alb * 0.72, pulse(u / (mw * 6.0), 0.0, 0.035, fu / (mw * 6.0)) * (1.0 - pier));                                      // sills, joints of the bays
      vec3 g = fract(seed * 11.0) < 0.5 ? vec3(0.024, 0.037, 0.046) : fract(seed * 11.0) < 0.8 ? vec3(0.030, 0.042, 0.038) : vec3(0.040, 0.036, 0.032); cell = vec2(floor(u / mw), fi); float hb2 = hs(cell.x + seed * 21.0, fi + 2.0), drop = b - (b - a) * (hb2 > 0.55 ? (hb2 - 0.55) * 1.9 : 0.0), blind = glass * step(drop, y) * step(y, b) * (1.0 - smoothstep(0.35, 0.9, fy)) + glass * 0.18 * smoothstep(0.35, 0.9, fy); g *= hb2 < 0.16 ? mix(0.45, 0.9, smoothstep(0.4, 1.0, fy)) : 1.0;     // blinds, each let down as far as it is
      alb = mix(alb, mix(g, vec3(0.26, 0.255, 0.24), blind * (1.0 - 0.45 * skin)), glass); dark = glass * (1.0 - skin) * pulse(y, max(b - 0.07 * te, a), b, fy); { float zone = floor(u / (mw * (5.0 + floor(5.0 * fract(seed * 71.0))))), few = 0.08 + 0.66 * hs(fi + 31.0, seed * 17.0); lit = step(hs(zone + seed * 9.0, fi), few) * glass * (0.45 + 0.55 * hs(cell.x, fi + 5.0)) * step(0.08, hs(cell.x + 9.0, fi)); } litC = fract(seed * 83.0) < 0.6 ? vec3(0.95, 0.95, 0.90) : vec3(1.0, 0.88, 0.70);                       // lit in runs of rooms, some floors nearly all, some hardly
      if (v < 4.6 && H > 14.0) { float d = pulse(u / 6.4, 0.10, 0.90, fu / 6.4) * step(v, 3.9); glass = d; dark = d * 0.6; alb = mix(sk * 0.9, vec3(0.030, 0.032, 0.034), d); lit = d * 0.9; litC = vec3(1.0, 0.86, 0.66); }                                                       // the ground floor: high panes under a shadow
    } else if (kind > 1.5) {                               // small houses: a shop front below, windows above
      float fh = 3.3, y = v / fh, fy = fv / fh, fi = floor(y), wd = 3.0 + 1.2 * fract(seed * 6.7), x = u / wd, fx = fu / wd; bool shop = fract(seed * 3.1) > 0.35 && v < 3.5 && face != 2; float sq = hs(floor(u / 6.6), seed * 40.0); vec3 sg = sq < 0.32 ? vec3(0.36, 0.055, 0.045) : sq < 0.50 ? vec3(0.045, 0.11, 0.30) : sq < 0.62 ? vec3(0.40, 0.25, 0.04) : sq < 0.74 ? vec3(0.05, 0.22, 0.12) : vec3(0.42, 0.40, 0.36);
      if (shop) { float bay = pulse(u / 3.3, 0.06, 0.94, fx); glass = bay * pulse(v / 3.5, 0.06, 0.70, fv / 3.5) * step(hs(floor(u / 3.3), seed), 0.72); alb = mix(alb, vec3(0.36), bay * (1.0 - glass)); float bd = pulse(v / 3.5, 0.76, 0.97, fv / 3.5); alb = mix(alb, sg, bd * 0.85); { vec2 gp = vec2(u / 0.62, (v - 2.72) / 0.56); float gl = glyph(vec2(fract(gp.x), gp.y), floor(gp.x) + seed * 50.0, max(fu / 0.62, 0.02)) * step(0.0, gp.y) * step(gp.y, 1.0) * step(0.25, fract(u / 6.6)) * step(fract(u / 6.6), 0.75) * (1.0 - smoothstep(0.10, 0.3, fu)); alb = mix(alb, sq > 0.74 ? vec3(0.30, 0.03, 0.02) : vec3(0.55, 0.52, 0.45), gl); } lit = glass * 0.8; glow = bd * step(0.35, hs(floor(u / 6.6), 5.0)); }
      else { float wt_ = 0.76 - 0.14 * fract(seed * 8.3); glass = pulse(x, 0.24, wt_, fx) * pulse(y, 0.30, 0.80, fy) * step(v, H - 0.7) * step(0.08, hs(floor(x) + 1.0, fi + seed * 3.0)); float ac = pulse(x, wt_ + 0.04, wt_ + 0.20, fx) * pulse(y, 0.12, 0.34, fy) * step(0.55, hs(floor(x), fi + seed * 7.0)); alb = mix(alb, vec3(0.45, 0.45, 0.43), ac * 0.8); alb *= 1.0 - 0.25 * pulse(y, 0.24, 0.30, fy) * pulse(x, 0.20, wt_ + 0.04, fx); lit = step(hs(floor(x) + seed * 31.0, fi), 0.26) * glass; }
      alb = mix(alb, mix(vec3(0.036, 0.040, 0.046), vec3(0.27, 0.26, 0.235), step(0.72, hs(floor(x) + 3.0, fi + seed * 23.0)) * 0.7), glass); cell = vec2(floor(x), fi);
    } else {                                               // halls: sheet metal, doors, a strip of light under the eaves
      vec3 m = fract(seed * 4.7) < 0.35 ? vec3(0.50, 0.50, 0.48) : fract(seed * 4.7) < 0.6 ? vec3(0.40, 0.44, 0.48) : vec3(0.47, 0.45, 0.39); alb = m * (0.82 + 0.3 * streak) * (0.97 + 0.03 * sin(u * 12.6) * (1.0 - smoothstep(0.1, 0.4, fu))); alb *= 1.0 - 0.22 * smoothstep(0.45, 0.8, run); if (fract(seed * 27.0) < 0.4) alb = mix(alb, vec3(0.05, 0.11, 0.26), pulse(v / H, 0.88, 1.0, fv / H) * 0.85);
      float dr = pulse(u / 13.0, 0.34, 0.68, fu / 13.0) * step(v, 4.6) * step(hs(floor(u / 13.0), seed * 9.0), 0.6); alb = mix(alb, hs(floor(u / 13.0), 7.0) < 0.5 ? vec3(0.20, 0.24, 0.30) : hs(floor(u / 13.0), 7.0) < 0.75 ? vec3(0.42) : vec3(0.05), dr); glass = pulse(v / H, 0.74, 0.86, fv / H) * pulse(u / 6.5, 0.08, 0.92, fu / 6.5) * step(0.3, fract(seed * 9.0)); alb = mix(alb, vec3(0.13, 0.15, 0.16), glass); rough = 0.6; lit = glass * 0.4; cell = vec2(floor(u / 6.5), 1.0);
    }
    ao = mix(0.62, 1.0, smoothstep(0.0, 7.0, v)) * (part > 5.5 ? 1.0 : 0.95); alb *= mix(0.80, 1.0, smoothstep(0.0, 2.2, v));
  } else if (part > 6.5) {                                 // ---------------- letters, cranes, building sites, tanks
    if (part < 7.5) { float k = floor(u), f = max(fu, 0.03), g = glyph(vec2(fract(u), v) * 1.12 - 0.06, k + seed * 71.0, f); float cov = mix(g, 0.36, smoothstep(0.25, 0.8, fu)); if (cov < 0.3 || (fu < 0.5 && g < 0.5)) discard; float q = fract(seed * 43.0); alb = q < 0.55 ? vec3(0.42, 0.030, 0.022) : q < 0.75 ? vec3(0.50, 0.49, 0.46) : q < 0.9 ? vec3(0.040, 0.13, 0.36) : vec3(0.42, 0.27, 0.05); litC = q < 0.55 ? vec3(1.0, 0.10, 0.045) : q < 0.75 ? vec3(0.9, 0.95, 1.0) : q < 0.9 ? vec3(0.12, 0.38, 1.0) : vec3(1.0, 0.66, 0.20); glow = 2.6 * step(0.2, fract(seed * 17.7)); v = H + 2.0; }
    else if (part < 8.5) { float la = abs(fract((wp.x + wp.z + wp.y) / 1.6) - 0.5) * 2.0, m = 1.0 - smoothstep(0.2, 0.7, max(length(fwidth(wp.xz)), fwidth(wp.y))); alb = (fract(seed * 13.7) < 0.55 ? vec3(0.46, 0.27, 0.035) : fract(seed * 13.7) < 0.8 ? vec3(0.40, 0.055, 0.035) : vec3(0.44, 0.44, 0.42)) * mix(0.62, 0.25 + 0.95 * smoothstep(0.35, 0.55, la), m); ao = 0.9; }                 // (the lattice only as light and dark)
    else if (part < 9.5) {                                 // storeys of 3.1 m: edges of the floors, columns, dark behind; up to some floor hung with nets
      float y = v / 3.1, fy = fv / 3.1, x = u / 6.2, fx = fu / 6.2, sl = pulse(y, 0.0, 0.10, fy), co = pulse(x, 0.0, 0.09, fx), n1 = hs(floor(x) + seed * 11.0, 1.0), hang = step(v, H * (0.30 + 0.62 * fract(seed * 5.9)) + 6.0 * n1) * step(0.10, hs(floor(x), floor(y / 2.0) + seed * 3.0)); vec3 cc = vec3(0.30, 0.295, 0.28) * (0.8 + 0.35 * texture(uNoise, vec2(u, v) * 0.05).b);
      alb = mix(vec3(0.045, 0.043, 0.040), cc, max(sl, co)); alb = mix(alb, vec3(0.30, 0.20, 0.10), pulse(y, 0.10, 0.20, fy) * step(0.6, hs(floor(x), floor(y) + 5.0)) * (1.0 - co)); vec3 net = fract(seed * 8.9) < 0.6 ? vec3(0.055, 0.125, 0.070) : fract(seed * 8.9) < 0.8 ? vec3(0.07, 0.13, 0.20) : vec3(0.30, 0.31, 0.30); alb = mix(alb, net * (0.75 + 0.5 * texture(uNoise, vec2(u * 0.10, v * 0.04) + seed).g) * (1.0 - 0.25 * pulse(y, 0.0, 0.07, fy) - 0.2 * pulse(u / 1.8, 0.0, 0.08, fu / 1.8)), hang * 0.93); ao = mix(0.62, 1.0, smoothstep(0.0, 7.0, v)); }
    else if (part < 10.5) alb = vec3(0.30, 0.29, 0.27) * (0.65 + 0.5 * texture(uNoise, wp.xz * 0.11).g);
    else if (part < 11.5) { alb = mix(vec3(0.022, 0.028, 0.045), vec3(0.42), N.y > 0.5 ? 0.0 : 0.6); rough = 0.4; } else if (part < 12.5) alb = vec3(0.46, 0.47, 0.47) * (0.75 + 0.4 * fract(seed * 31.0 + floor(wp.x)));
    else if (part < 14.5) { alb = (fract(seed * 6.1) < 0.6 ? (fract(seed * 14.3) < 0.5 ? vec3(0.075, 0.140, 0.255) : vec3(0.125, 0.165, 0.215)) : vec3(0.36, 0.36, 0.35)) * (0.8 + 0.3 * texture(uNoise, wp.xz * 0.05).b); if (kind0 > 5.5 && kind0 < 6.5) alb = vec3(0.10, 0.20, 0.36); rough = 0.5; } else if (part < 15.5) alb = vec3(0.052, 0.072, 0.030) * (0.6 + 0.9 * texture(uNoise, wp.xz * 0.13).a);
    else { vec3 m = roof > 0.5 && roof < 1.5 ? vec3(0.075, 0.14, 0.30) : vec3(0.44, 0.45, 0.45); alb = m * (0.80 + 0.35 * texture(uNoise, wp.xz * 0.02 + seed).b); rough = 0.5; }
  } else if (part < 1.5) {                                 // ---------------- flat roofs
    float n1 = texture(uNoise, wp.xz * 0.012 + seed).b, n2 = texture(uNoise, wp.xz * 0.07).g; float q = fract(seed * 23.0);
    if (kind < 1.5 && kind > 0.5) { vec3 m = roof > 0.5 ? vec3(0.075, 0.14, 0.30) : vec3(0.42, 0.43, 0.44); alb = m * tone * (0.8 + 0.4 * n1); rough = 0.55; }
    else { alb = (q < 0.45 ? vec3(0.20, 0.20, 0.19) : q < 0.70 ? vec3(0.29, 0.28, 0.26) : q < 0.85 ? vec3(0.15, 0.17, 0.16) : vec3(0.23, 0.15, 0.12)) * (0.72 + 0.36 * n1 + 0.20 * n2); float e = pulse(u / 7.4, 0.0, 0.03, fu / 7.4); alb *= 1.0 - 0.25 * e;
      if (kind0 < 7.5 && len > 0.0) { float fl = fwidth(len), pt = hs(floor(u / 5.3) + seed * 17.0, floor(len / 4.1)), wet = smoothstep(0.60, 0.72, texture(uNoise, vec2(u, len) * 0.028 + seed * 5.0).r); alb *= mix(pt < 0.13 ? 0.62 : pt > 0.90 ? 1.45 : 1.0, 1.0, smoothstep(1.2, 3.6, max(fl, fu))); alb *= 1.0 - 0.38 * wet; alb *= 1.0 - 0.3 * pulse(len / 4.1, 0.0, 0.05, fl / 4.1); } }   // patches of new felt, stains where water stands, joints
  } else if (part < 2.5) {                                 // ---------------- pitched roofs
    float n1 = texture(uNoise, wp.xz * 0.02 + seed).b, n2 = texture(uNoise, vec2(u * 0.09, v * 0.31 + seed)).g;
    if (kind > 0.5 && kind < 1.5) { vec3 m = roof > 0.5 ? vec3(0.070, 0.135, 0.30) : vec3(0.44, 0.45, 0.46); alb = m * mix(1.0, tone, 0.8) * (0.80 + 0.40 * n1); alb = mix(alb, vec3(0.50, 0.54, 0.54), pulse(u / 9.0, 0.44, 0.54, fu / 9.0) * step(0.35, fract(seed * 17.0)) * 0.55); alb *= 0.97 + 0.05 * pulse(u / 1.0, 0.0, 0.12, fu); rough = 0.5; }
    else { vec3 t = roof < 2.5 ? mix(vec3(0.150, 0.056, 0.044), vec3(0.215, 0.105, 0.075), fract(vJ.x * 9.0) * fract(vJ.x * 9.0)) : mix(vec3(0.060, 0.065, 0.075), vec3(0.11, 0.105, 0.10), fract(vJ.x * 9.0)); alb = t * (0.70 + 0.34 * n1 + 0.30 * n2) * mix(1.0, tone, 0.5);
      // small white dormers in a row on both slopes, on the roofs of every other estate (photographs 137638771, 137637966)
      if (kind < 0.5 && fract(vJ.x * 13.0) < 0.6) { float y = v - H, d = pulse(u / 6.9, 0.60, 0.88, fu / 6.9); alb = mix(alb, vec3(0.42, 0.41, 0.39), d * clamp((y - 0.7) / max(fv, 0.02), 0.0, 1.0) * clamp((2.0 - y) / max(fv, 0.02), 0.0, 1.0)); }
      // water heaters on the sunny slope: dark glass tubes and a bright tank above them
      if (kind < 0.5 && N.z > 0.05) { float hx = u / 6.9, on = step(hs(floor(hx), seed * 33.0), 0.55), y = (v - H) ; float tube = pulse(hx, 0.30, 0.55, fu / 6.9) * step(0.9, y) * step(y, 1.9) * on, tank = pulse(hx, 0.29, 0.56, fu / 6.9) * step(1.9, y) * step(y, 2.25) * on; alb = mix(alb, vec3(0.03, 0.035, 0.055), tube); alb = mix(alb, vec3(0.5), tank); } }
  } else { alb = part < 3.5 ? tint * 0.92 : part < 4.5 ? vec3(0.42, 0.43, 0.43) * (0.7 + 0.5 * fract(seed * 31.0 + wp.x * 0.01)) : tint * 0.85; }
  // ---------------- light
  float NoL = max(dot(N, L), 0.0), hg = wall || (part > 8.5 && part < 9.5) ? v : wp.y - ${G}, sh = overRoofs(hg, wall ? u + 40.0 * seed : wp.x, open, 15.0, 62.0) * cloudShadow(wp); vec3 amb = skyLight(N) * mix(0.72, 1.0, clamp(hg / max(H, 8.0), 0.0, 1.0)) * ao, E = uSunColor / PI * NoL * sh;
  vec3 col = alb * (E * (1.0 - 0.75 * dark) + amb * (1.0 - 0.45 * dark));
  if (!wall && rough < 0.6) { vec3 R = reflect(-V, N); float F = 0.04 + 0.4 * pow(1.0 - max(dot(N, V), 0.0), 5.0); col += skyEnv(vec3(R.x, abs(R.y), R.z), 4.0) * F; vec3 Hh = normalize(L + V); col += uSunColor * NoL * min(D_GGX(max(dot(N, Hh), 0.0), 0.34) * 0.012, 0.5); }
  if (glass > 0.003 && fv > 1.5) {                         // storeys smaller than two pixels: the mean of all that
    float nv = max(dot(N, V), 0.0), F = 0.075 + 0.5 * pow(1.0 - nv, 5.0); col = mix(col, col * (1.0 - F) + uSkyHorizon * F * 0.8, glass); vec3 Hh = normalize(L + V); col += glass * sh * uSunColor * min(D_GGX(max(dot(N, Hh), 0.0), 0.16) * 0.02, 0.4); col += litC * lit * uNight * uNight * 0.42;
  } else if (glass > 0.003) {                                     // panes: each hangs a little differently, so the sky in them breaks up
    vec2 j = (vec2(hs(cell.x + 3.0, cell.y + seed * 7.0), hs(cell.y, cell.x + seed * 3.0)) - 0.5) * 0.05; vec3 Ng = normalize(N + vec3(j.x * N.z, j.y, -j.x * N.x)), R = reflect(-V, Ng); float nv = max(dot(Ng, V), 0.0), F = 0.075 + 0.92 * pow(1.0 - nv, 5.0);
    vec3 env = mix(skyEnv(vec3(R.x, max(R.y, 0.0) + 0.02, R.z), 2.0), vec3(0.07) * (uSunColor / PI * max(L.y, 0.0) + uSkyUp), smoothstep(0.28, 0.02, R.y + 0.010 * v * step(0.0, R.y)) * mix(0.75, 0.35, open));   // low down it is the house across the street that they mirror
    col = mix(col, col * (1.0 - F) + env * F, glass); vec3 Hh = normalize(L + V); col += glass * sh * uSunColor * min(D_GGX(max(dot(Ng, Hh), 0.0), 0.10) * 0.022, 0.65);
    col += litC * lit * uNight * uNight * 0.42 * (0.55 + 0.9 * hs(cell.x, cell.y + 0.5));
  }
  col += (glow > 2.0 ? litC : alb * 1.6) * glow * uNight * uNight * 0.45;                    // letters and shop signs
  col += alb * vec3(1.0, 0.75, 0.5) * uNight * uNight * 0.055 * (1.0 - 0.6 * smoothstep(0.0, 25.0, hg));   // street light from below
  writeOut(applyFog(col, wp), wp, 1.0);
}`;

// ---------------------------------------------------------------------------------------------- shadows on flat ground
// How dark: the sun's share of the light on the ground (albedo 0.10 assumed for how much of the pixel is ground and how much is haze)
const SHADE = `
float shade(vec3 wp, float k){ vec3 lum = vec3(0.2126, 0.7152, 0.0722), up = vec3(0.0, 1.0, 0.0); float d = dot(uSunColor, lum) * max(uSunDir.y, 0.0) / PI, a = dot(skyLight(up), lum); vec3 f0 = applyFog(vec3(0.0), wp), T = applyFog(vec3(1.0), wp) - f0; float g = 0.10 * (d + a) * dot(T, lum); return -k * 0.94 * d / (d + a) * g / (g + dot(f0, lum) + 1e-6) * cloudShadow(wp); }
vec2 along(float h){ float c = min(length(uSunDir.xz) / max(uSunDir.y, 0.02), 11.0); return -normalize(uSunDir.xz) * h * c; }`;
export const CITY_SH_VS = `
#include <common>
#include <vout>
${CITY_IN}
${SHADE}
out vec3 vWP;
void main(){ vec3 wp, N; vec4 F, I, J; place(wp, N, F, I, J); wp.xz += along(wp.y - ${G}); wp.y = ${G}; vWP = wp; emitClip(wp, wp);
  gl_Position.z += (J.y * 1.5e-7 + float(gl_InstanceID & 3) * 8e-7) * gl_Position.w; }   // (what is drawn later lies a hair lower: no point is darkened twice)`;
export const CITY_SH_FS = `
#include <common>
#include <fout>
in vec3 vWP;
${SHADE}
void main(){ float s = shade(vWP, 1.0); oColor = vec4(vec3(s), 0.0); oAux = vec4(0.0); }`;

// ---------------------------------------------------------------------------------------------- trees
// one instance = (x, z, height, seed 0..1 + 2 x wood); picture: columns = kinds, rows = seen from the side / from above / groups (js/world/surroundings_tree.js)
export const TREE_COLS = 8, TREE_ROWS = 3;
const TREE_IN = `
layout(location=5) in vec4 iT; uniform vec4 uTr;   // uTr: near end of the fade in, far end of it, near end of the fade out, far end of it (m)
uniform float uTrGroup;
float trFade(float d){ return smoothstep(uTr.x, uTr.y + 0.01, d) * (1.0 - smoothstep(uTr.z, uTr.w, d)); }
void trKind(float s, out float col, out float wide, out vec3 alb){   // Shanghai, 10 November [inf]: camphor and other evergreens, planes turning, some dawn redwoods, a few ginkgos
  float q = fract(s * 61.7), t = fract(s * 17.3); wide = 0.92 + 0.35 * fract(s * 29.1);
  if (q < 0.66) { col = floor(fract(s * 7.7) * 4.0); alb = mix(vec3(0.044, 0.060, 0.029), vec3(0.064, 0.080, 0.037), t); }
  else if (q < 0.86) { col = 4.0 + floor(fract(s * 7.7) * 2.0); alb = mix(vec3(0.066, 0.078, 0.035), vec3(0.108, 0.090, 0.046), t * t); wide *= 1.05; }
  else if (q < 0.93) { col = 6.0; alb = mix(vec3(0.062, 0.066, 0.034), vec3(0.100, 0.064, 0.038), t); wide *= 0.52; }
  else if (q < 0.993) { col = 7.0; alb = mix(vec3(0.034, 0.050, 0.029), vec3(0.046, 0.060, 0.034), t); wide *= 0.62; }
  else { col = 5.0; alb = vec3(0.17, 0.135, 0.040); wide *= 0.8; }
}`;
export const TREE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec2 aPos;
${TREE_IN}
out vec3 vWP; out vec2 vUV; out vec3 vAlb; out vec3 vR; out vec3 vU; out vec3 vK; flat out float vW;
void main(){
  float wood = floor(iT.w * 0.5), s = iT.w - 2.0 * wood; vec3 c = vec3(iT.x, ${G}, iT.y), to = uCamPos - c; float d = length(to), f = trFade(d); vWP = c; vUV = vec2(0.0); vAlb = vec3(0.0); vR = vU = vK = vec3(0.0); vW = 0.0; vClip = vPrevClip = vec4(0.0);
  if (f <= 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float col, wide; vec3 alb; trKind(s, col, wide, alb); float h = iT.z * f, w = h * wide * 0.92, el = to.y / d, row = el > 0.36 + 0.20 * (fract(s * 43.0) - 0.5) ? 1.0 : 0.0;
  if (uTrGroup > 0.5) { col = floor(fract(s * 7.7) * 4.0) * 2.0; row = 2.0; w = h * 2.5; }
  vec3 f3 = to / d, r = normalize(vec3(f3.z, 0.0, -f3.x)), up = cross(f3, r); float ce = sqrt(max(1.0 - el * el, 0.0)), tall = h * ce + (row > 0.5 || uTrGroup > 0.5 ? 0.72 * min(w, h) * el : 0.0), flip = fract(s * 83.0) < 0.5 ? -1.0 : 1.0;
  vec3 p = c + vec3(0.0, 0.5 * h + 0.02 * h, 0.0) + r * aPos.x * 0.5 * w + up * aPos.y * 0.5 * tall * 1.04; p.y = max(p.y, ${G});
  float cw = uTrGroup > 0.5 ? 2.0 : 1.0; vUV = vec2((col + (0.5 + 0.5 * aPos.x * flip) * cw) / ${TREE_COLS.toFixed(1)}, (row + 0.5 + 0.5 * aPos.y) / ${TREE_ROWS.toFixed(1)});
  vWP = p; vAlb = alb * (0.80 + 0.4 * fract(s * 131.0)); vR = r * flip; vU = up; vK = vec3((p.y - ${G}) / max(h, 0.1), min(wood, 3.0) / 3.0, h); vW = max(d * 0.00001, 0.0); emitClip(p, p);
}`;
export const TREE_FS = `
#include <common>
#include <fout>
in vec3 vWP; in vec2 vUV; in vec3 vAlb; in vec3 vR; in vec3 vU; in vec3 vK; flat in float vW; uniform sampler2D uTree; uniform float uTreeN; uniform float uA2C; uniform float uNight;
${PULSE}
void main(){
  vec2 px = vUV * vec2(uTreeN * ${(TREE_COLS / TREE_ROWS).toFixed(4)}, uTreeN); float lod = max(0.0, 0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px))) + 1e-6)); vec4 t = texture(uTree, vUV); float a = t.a * (1.0 + 0.22 * lod);
  float cov = clamp((a - 0.5) / max(fwidth(a), 0.02) + 0.5, 0.0, 1.0); if (uA2C > 0.5 ? cov < 0.05 : a < 0.5) discard;
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist; vec2 n2 = t.rg * 2.0 - 1.0; vec3 N = normalize(vR * n2.x + vU * n2.y + V * sqrt(max(1.0 - dot(n2, n2), 0.05)));
  vec3 L = uSunDir; float deep = t.b, y = vK.x, NoL = dot(N, L), wrap = clamp(NoL * 0.72 + 0.28, 0.0, 1.0), sh = overRoofs(vK.x * vK.z, wp.x * 0.7 + wp.z, 0.25, mix(7.0, 9.5, vK.y), 26.0) * cloudShadow(wp);
  float under = mix(1.0, smoothstep(-0.1, 0.75, y), 0.35 + 0.45 * vK.y); vec3 alb = vAlb * mix(vec3(0.80, 0.92, 0.95), vec3(1.10, 1.05, 0.95), deep);
  vec3 col = alb / PI * uSunColor * wrap * sh * mix(0.30, 1.12, deep * deep) * under + alb * skyLight(normalize(N + vec3(0.0, 0.35, 0.0))) * mix(0.28, 1.0, deep) * under;
  col += alb * vec3(1.35, 1.15, 0.40) / PI * uSunColor * sh * pow(max(dot(-V, L), 0.0), 3.0) * 0.55 * deep * under;                 // light through the leaves
  col += alb * vec3(1.0, 0.75, 0.5) * uNight * uNight * 0.05;
  writeOut(applyFog(col, wp), wp, uA2C > 0.5 ? cov : 1.0);
}`;
// Trees within a stone's throw (high and ultra; js/world/surroundings.js nearTree): a trunk with limbs and a crown of leaf cards that stand in the room of the crown, each turned to the camera.
// aNrm = (height in the crown 0..1, way round, share of the way out) of a card, aUV = (size, its own number); a stem piece: aUV.x < 0, aNrm = (from, to, way round)
export const TREEN_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV;
${TREE_IN}
out vec3 vWP; out vec3 vQ; out vec3 vAlb; out vec3 vN; out vec3 vK;
float crownW(float col, float u, float a, float s){ if (col > 6.5) return 0.46 * pow(1.0 - u, 0.8) + 0.03; if (col > 5.5) return 0.42 * pow(sin(3.1416 * (0.10 + 0.86 * u)), 0.75); float w = 0.40 * pow(max(sin(3.1416 * (0.06 + 0.88 * pow(u, 0.86))), 0.0), 0.55); return w * (0.86 + 0.20 * cos(2.0 * a + 40.0 * s) + 0.12 * cos(3.0 * a + 90.0 * s + 3.0 * u)); }
void main(){
  float wood = floor(iT.w * 0.5), s = iT.w - 2.0 * wood; vec3 c = vec3(iT.x, ${G}, iT.y); float d = length(uCamPos - c), f = trFade(d), col, wide; vec3 alb; trKind(s, col, wide, alb); vWP = c; vQ = vec3(0.0); vAlb = alb * (0.80 + 0.4 * fract(s * 131.0)); vN = vec3(0.0, 1.0, 0.0); vK = vec3(0.0); vClip = vPrevClip = vec4(0.0);
  if (f <= 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float h = iT.z, w = h * wide * 0.92, y0 = col > 5.5 ? 0.10 : col > 3.5 ? 0.26 : 0.20, a = aNrm.y * 6.2832 + s * 37.0; vec3 p;
  if (aUV.x < 0.0) { float t = mix(aNrm.x, aNrm.y, aPos.y), limb = aNrm.z, r0 = 0.018 * h * (limb > 0.0 ? 0.42 : 1.0) * (1.0 - 0.72 * aPos.y), b = limb * 6.2832 + s * 37.0; vec3 axis = limb > 0.0 ? vec3(cos(b), 0.0, sin(b)) : vec3(0.0);                // the trunk, and limbs that leave it and rise
    p = c + vec3(0.0, t * h, 0.0) + axis * (limb > 0.0 ? 0.30 * w * aPos.y : 0.0) + vec3(cos(aPos.x * 6.2832), 0.0, sin(aPos.x * 6.2832)) * r0; vN = vec3(cos(aPos.x * 6.2832), 0.1, sin(aPos.x * 6.2832)); vQ = vec3(aPos.x * 4.0, t * h, -1.0); vAlb = vec3(0.105, 0.088, 0.070); vK = vec3(t, min(wood, 3.0) / 3.0, h); }
  else { float u = aNrm.x, q = aNrm.z, ww = crownW(col, u, a, s) * w; vec3 o = vec3(cos(a) * ww * q, 0.0, sin(a) * ww * q); vec3 m = c + o + vec3(0.0, h * (y0 + (0.97 - y0) * u), 0.0), to = normalize(uCamPos - m), r = normalize(vec3(to.z, 0.0, -to.x) + 1e-5), up = cross(to, r); float R = aUV.x * mix(w, h, 0.35) * (col > 5.5 ? 0.62 : 1.0) * smoothstep(1.2, 5.5, length(uCamPos - m)), tw = aUV.y * 50.0;                                     // (none right before the lens)
   
    vec2 e = vec2(aPos.x * cos(tw) - aPos.y * sin(tw), aPos.x * sin(tw) + aPos.y * cos(tw)); p = m + (r * e.x + up * e.y) * R; vN = normalize(vec3(o.x / max(ww, 0.1), (u - 0.42) * 1.5, o.z / max(ww, 0.1)) + (r * e.x + up * e.y) * 0.55 + to * 0.25); vQ = vec3(aPos.xy, aUV.y * 61.0 + s * 7.0); vK = vec3((p.y - ${G}) / h, min(wood, 3.0) / 3.0, h); vAlb *= 0.86 + 0.28 * fract(aUV.y * 17.0); vN *= 0.35 + 0.65 * q; }   // (length of vN: how far out the card stands)
  p.y = max(p.y, ${G}); vWP = p; emitClip(p, p);
}`;
export const TREEN_FS = `
#include <common>
#include <fout>
in vec3 vWP; in vec3 vQ; in vec3 vAlb; in vec3 vN; in vec3 vK; uniform float uA2C; uniform float uNight;
${PULSE}
void main(){
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist; vec3 L = uSunDir, N = normalize(vN), alb = vAlb; float out_ = clamp(length(vN), 0.0, 1.0), y = vK.x, cov = 1.0, leaf = 0.5;
  if (vQ.z >= 0.0) { vec4 n = texture(uNoise, vQ.xy * 0.085 + vQ.z * 0.137), n2 = texture(uNoise, vQ.xy * 0.026 + vQ.z * 0.31); float r = length(vQ.xy), fine = 1.0 - smoothstep(9.0, 26.0, dist); vec4 n3 = texture(uNoise, vQ.xy * 0.31 + vQ.z * 0.41); float a = 1.10 - r - 0.75 * n.a * smoothstep(0.10, 0.9, r) - 0.55 * n2.a * r + 0.12 * n.g; a -= fine * (0.55 * (1.0 - smoothstep(0.38, 0.62, n3.a)) + 0.25 * (n3.g - 0.5)); leaf = 0.0; cov = clamp(a / max(fwidth(a), 0.02) * 0.7 + 0.5, 0.0, 1.0); if (uA2C > 0.5 ? cov < 0.05 : a < 0.0) discard; leaf = mix(n.a, 0.5 * n.a + 0.5 * n3.g, fine); N = normalize(N + (vec3(n.a, n.g, n2.a) - 0.5) * 1.1); alb *= 0.66 + 0.72 * leaf; }
  else alb *= 0.6 + 0.8 * texture(uNoise, vec2(vQ.x * 0.12, vQ.y * 0.05)).a;
  float NoL = dot(N, L), wrap = clamp(NoL * 0.72 + 0.28, 0.0, 1.0), sh = overRoofs(vK.x * vK.z, wp.x * 0.7 + wp.z, 0.25, mix(7.0, 9.5, vK.y), 26.0) * cloudShadow(wp), deep = clamp(out_ * (0.60 + 0.55 * y) * (0.75 + 0.45 * leaf), 0.05, 1.0), under = mix(1.0, smoothstep(-0.1, 0.75, y), 0.35 + 0.45 * vK.y);
  vec3 col = alb / PI * uSunColor * wrap * sh * mix(0.30, 1.12, deep * deep) * under + alb * skyLight(normalize(N + vec3(0.0, 0.35, 0.0))) * mix(0.28, 1.0, deep) * under;
  if (vQ.z >= 0.0) col += alb * vec3(1.35, 1.15, 0.40) / PI * uSunColor * sh * (0.10 + 0.55 * pow(max(dot(-V, L), 0.0), 3.0)) * deep * under;
  col += alb * vec3(1.0, 0.75, 0.5) * uNight * uNight * 0.05; writeOut(applyFog(col, wp), wp, uA2C > 0.5 ? cov : 1.0);
}`;
export const TREE_SH_VS = `
#include <common>
#include <vout>
layout(location=0) in vec2 aPos;
${TREE_IN}
${SHADE}
out vec3 vWP; out vec2 vQ; out float vS; out float vF;
void main(){
  float wood = floor(iT.w * 0.5), s = iT.w - 2.0 * wood; vec3 c = vec3(iT.x, ${G}, iT.y); float d = length(uCamPos - c), f = trFade(d), col, wide; vec3 alb; trKind(s, col, wide, alb); vWP = c; vQ = vec2(9.0); vS = s; vF = 0.0; vClip = vPrevClip = vec4(0.0);
  if (f <= 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float h = iT.z, r = 0.44 * h * wide; vec2 m = along(0.58 * h), e = along(0.40 * h), q = normalize(uSunDir.xz); float la = sqrt(r * r + dot(e, e)); vec2 p = c.xz + m + q * aPos.y * la + vec2(-q.y, q.x) * aPos.x * r;
  vWP = vec3(p.x, ${G}, p.y); vQ = aPos; vF = f; emitClip(vWP, vWP);
}`;
export const TREE_SH_FS = `
#include <common>
#include <fout>
in vec3 vWP; in vec2 vQ; in float vS; in float vF;
${SHADE}
void main(){ float r = length(vQ), n = texture(uNoise, vWP.xz * 0.055 + vS).a; if (r > 0.80 + 0.36 * (n - 0.4)) discard; oColor = vec4(vec3(shade(vWP, 0.80 * vF * (1.0 - 0.35 * r))), 0.0); oAux = vec4(0.0); }`;

// ---------------------------------------------------------------------------------------------- roads
// strip: aUV = (metres across, + = right of the direction of the line, metres along), aCol = (half width, class 0..4 (4: rail), height above the ground, seed), aExtra.x: 1 = side of a raised road
export const ROAD_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
out vec3 vWP; out vec3 vN; out vec2 vUV; flat out vec4 vC; out vec2 vS;
void main(){ vWP = vec3(aPos.x, aPos.y + ${G}, aPos.z); vN = aNrm; vUV = aUV; vC = aCol; vS = vec2(aExtra.x, aPos.y); emitClip(vWP, vWP); }`;
export const ROAD_SH_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos;
${SHADE}
out vec3 vWP;
void main(){ vec3 wp = vec3(aPos.x, ${G}, aPos.z); wp.xz += along(max(aPos.y, 0.0)); vWP = wp; emitClip(wp, wp); }`;
export const ROAD_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vWP; in vec3 vN; in vec2 vUV; flat in vec4 vC; in vec2 vS; uniform float uNight; uniform float uA2C;   // uA2C 1: what one can see through (fence, glass of the barriers) covers a share of the pixel's samples, else a pattern of points
${PULSE}
float line(float x, float w, float f){ f = max(f, 0.01); return min(clamp((0.5 * (w + f) - abs(x)) / f, 0.0, 1.0), min(1.0, w / f)); }
void main(){
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; float x = vUV.x, s = vUV.y, hw = vC.x, fx = fwidth(x), fs = fwidth(s), ax = abs(x); float cls = vC.y;
  vec4 n = texture(uNoise, wp.xz / 23.0), m = texture(uNoise, vec2(x * 0.21, s * 0.006) + vC.w); vec3 alb; float gloss = 1.0, cover = 1.0;
  if (vS.x > 1.5) { float y = vUV.x, cv = max(line(fract(s / 3.0) * 3.0 - 1.5, 0.09, fs), 0.25), dq = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uShadowSoft.y); if (uA2C > 0.5) cover = cv; else if (dq > cv) discard; alb = mix(vec3(0.045, 0.050, 0.045), vec3(0.15, 0.165, 0.155), clamp((cv - 0.25) * 4.0, 0.0, 1.0)); gloss = 0.0; }   // the fence: posts and mesh (thin wire: dark, and a quarter of each pixel, so that four sub-frames or samples cover every pixel alike, without a pattern)
  else if (vS.x > 0.5) { alb = vec3(0.34, 0.335, 0.32) * (0.75 + 0.4 * n.b) * (N.y < -0.5 ? 0.45 : 1.0); alb *= 1.0 - 0.25 * smoothstep(0.55, 0.75, texture(uNoise, vec2(s * 0.03, vS.y * 0.02)).a); gloss = 0.0;
    if (vUV.x > 0.86) { float fr = max(line(fract(s / 2.0) * 2.0 - 1.0, 0.12, fs), line(vUV.x - 2.93, 0.14, fx)); if (uA2C > 0.5) cover = max(fr, 0.75); else if (fr < 0.5 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uShadowSoft.y) > 0.75) discard; alb = mix(vec3(0.105, 0.190, 0.150), vec3(0.16, 0.25, 0.21), fr); } }
  else if (cls > 2.5) { alb = vec3(0.17, 0.165, 0.15) * (0.85 + 0.3 * n.b); gloss = 0.3; }
  else {
    float med = cls < 1.5 ? (cls < 0.5 ? 0.7 : 1.3) : 0.0, kerb = cls < 0.5 ? 0.0 : 2.4, edge = hw - kerb, lw = 3.55;       // median, pavement for people, edge of the carriageway
    alb = vec3(0.088, 0.087, 0.086) * (0.84 + 0.22 * n.b + 0.16 * m.g); float lx = ax - med - 0.35, li = lx / lw, fl = fx / lw;
    alb *= 1.0 - 0.14 * pulse(li, 0.18, 0.34, fl) - 0.14 * pulse(li, 0.66, 0.82, fl);                                         // two dark tracks in each lane
    float inside = step(ax, edge - 0.3), dash = pulse(s / 12.0, 0.0, 0.42, fs / 12.0), mark = 0.0; float k = floor(li + 0.5); if (k > 0.5 && k * lw < edge - med - 1.5) mark = line(lx - k * lw, 0.15, fx) * dash;
    mark = max(mark, line(ax - (edge - 0.45), 0.15, fx)); if (med > 0.0) mark = max(mark, line(ax - med - 0.25, 0.15, fx)); vec3 mc = vec3(0.50); if (med == 0.0 && hw > 4.5) { float c = line(x, 0.15, fx) * (hw > 7.0 ? 1.0 : dash); if (c > mark) mc = vec3(0.46, 0.33, 0.07); mark = max(mark, c); }
    alb = mix(alb, mc * (0.8 + 0.3 * n.g), mark * 0.75 * inside);
    if (med > 0.0) { float q = clamp((med - ax) / max(fx, 0.02) + 0.5, 0.0, 1.0); vec3 hedge = cls < 0.5 ? vec3(0.33, 0.325, 0.31) : vec3(0.045, 0.062, 0.028) * (0.6 + 0.9 * n.a); alb = mix(alb, hedge, q); gloss *= 1.0 - q; }
    float pv = clamp((ax - edge) / max(fx, 0.02) + 0.5, 0.0, 1.0); alb = mix(alb, vec3(0.20, 0.19, 0.175) * (0.8 + 0.35 * n.b), pv); gloss *= 1.0 - 0.7 * pv;
  }
  float sh = getShadow(wp, N, dist) * cloudShadow(wp) * mix(overRoofs(vS.y, s * 0.6, 0.55, 9.0, 40.0), 1.0, smoothstep(0.1, 0.3, uSunDir.y)); vec3 col = alb * (uSunColor / PI * max(dot(N, uSunDir), 0.0) * sh + skyLight(N) * 0.92);
  if (gloss > 0.0) { vec3 R = reflect(-V, N); float F = 0.04 + 0.42 * pow(1.0 - max(dot(N, V), 0.02), 5.0); col += skyEnv(vec3(R.x, abs(R.y) + 0.12, R.z), 4.0) * F * 0.5 * gloss; vec3 H = normalize(uSunDir + V); col += uSunColor * sh * max(uSunDir.y, 0.0) * min(D_GGX(max(dot(N, H), 0.0), 0.5) * 0.10 * (0.04 + pow(1.0 - max(dot(V, H), 0.0), 5.0)), 0.6) * gloss; }
  col += alb * vec3(1.0, 0.72, 0.44) * uNight * uNight * (cls < 2.5 ? 1.5 : 0.1) * (0.60 + 0.40 * cos(s * ${(2 * Math.PI / 34).toFixed(5)}));   // street lamps every 34 m
  writeOut(applyFog(col, wp), wp, cover);
}`;

// ---------------------------------------------------------------------------------------------- cars
// one instance: iM0 = (x, y, z, length), iM1 = (direction x, z, height of the body, width), iM2 = (paint, kind), iData = (step since the last picture x, z, lights on, 0)
const CAR_IN = `
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;`;
export const CAR_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=4) in vec4 aExtra;
${CAR_IN}
out vec3 vWP; out vec3 vN; flat out vec3 vC; out vec3 vL; flat out float vP;
void main(){
  bool big = iM2.w > 0.5; float top = big ? 1.0 : 0.0; vec3 l = aPos; if (big && aExtra.x > 0.5) l.y = 0.98;                       // (lorries and buses: the cabin's box is folded into the body)
  l = vec3(l.x * iM0.w, l.y * iM1.z, l.z * iM1.w); if (!big && aExtra.x < 0.5) l.y = min(l.y, 0.62 * iM1.z);
  vec2 f = iM1.xy; vec3 wp = vec3(iM0.x + l.x * f.x - l.z * f.y, iM0.y + l.y, iM0.z + l.x * f.y + l.z * f.x); vN = vec3(aNrm.x * f.x - aNrm.z * f.y, aNrm.y, aNrm.x * f.y + aNrm.z * f.x); vWP = wp; vC = iM2.rgb; vL = vec3(aPos.x, aPos.y, aPos.z); vP = aExtra.x + 2.0 * top; emitClip(wp, wp - vec3(iData.x, 0.0, iData.y));
}`;
export const CAR_FS = `
#include <common>
#include <fout>
in vec3 vWP; in vec3 vN; flat in vec3 vC; in vec3 vL; flat in float vP;
void main(){
  vec3 wp = vWP, V = normalize(uCamPos - wp), N = normalize(vN), alb = vC; float glass = vP > 0.5 && vP < 1.5 && N.y < 0.7 ? 1.0 : 0.0; if (vP > 1.5 && vL.y > 0.48 && vL.y < 0.80 && N.y < 0.5) glass = step(0.3, fract(vL.x * 9.0)) * step(0.5, fract(vC.r * 57.0));
  glass *= 1.0 - 0.6 * smoothstep(0.10, 0.32, length(fwidth(wp)));                      // (windows smaller than a pixel only darken the body: no glitter)
  alb = mix(alb, vec3(0.03), max(glass, step(vL.y, 0.12) * step(N.y, 0.5))); vec3 col = alb * (uSunColor / PI * max(dot(N, uSunDir), 0.0) * cloudShadow(wp) + skyLight(N)); vec3 R = reflect(-V, N); float F = 0.05 + 0.75 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += skyEnv(vec3(R.x, abs(R.y), R.z), 2.5) * F; vec3 H = normalize(uSunDir + V); col += uSunColor * min(D_GGX(max(dot(N, H), 0.0), 0.16) * 0.02, 1.2) * step(0.0, dot(N, uSunDir)); writeOut(applyFog(col, wp), wp, 1.0);
}`;
// two head lamps and two tail lamps, never smaller than a pixel and a half; additive
export const CARL_VS = `
#include <common>
#include <vout>
${CAR_IN}
uniform float uPx; out vec2 vQ; out vec3 vC;
void main(){
  int k = gl_VertexID / 6, c = gl_VertexID - 6 * k; vec2 q = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : -1.0, c == 2 || c == 4 || c == 5 ? 1.0 : -1.0); bool head = k < 2; vec2 f = iM1.xy; float sd = (k & 1) == 0 ? -1.0 : 1.0;
  vec3 p = vec3(iM0.x, iM0.y + (head ? 0.65 : 0.85), iM0.z) + vec3(f.x, 0.0, f.y) * iM0.w * (head ? 0.5 : -0.5) + vec3(-f.y, 0.0, f.x) * sd * 0.36 * iM1.w, to = uCamPos - p; float d = length(to); to /= d;
  float c0 = dot(to.xz, f) * (head ? 1.0 : -1.0); vQ = q; vC = vec3(0.0); if (iData.z < 0.02 || c0 < -0.05) { gl_Position = vec4(2.0); vClip = vPrevClip = vec4(1.0); return; }
  float I = head ? 1.6 + 60.0 * pow(max(c0, 0.0), 14.0) : 2.6 * (0.4 + 0.6 * max(c0, 0.0)), r0 = head ? 0.13 : 0.10, r = max(r0, 0.85 * uPx * d); I *= r0 * r0 / (r * r) * iData.z;
  vec3 r3 = normalize(cross(vec3(0.0, 1.0, 0.0), to)), u3 = cross(to, r3), w = p + (r3 * q.x + u3 * q.y) * r * 1.8 + to * 0.3; vC = (head ? vec3(1.0, 0.93, 0.82) : vec3(1.0, 0.055, 0.02)) * I * (applyFog(vec3(1.0), p) - applyFog(vec3(0.0), p)); emitClip(w, w - vec3(iData.x, 0.0, iData.y));
}`;
export const CARL_FS = `
#include <common>
#include <fout>
in vec2 vQ; in vec3 vC;
void main(){ float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; oColor = vec4(vC * exp(-r2 * 3.4), 0.0); oAux = vec4(0.0); }`;
