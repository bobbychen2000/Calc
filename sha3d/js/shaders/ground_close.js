// sha3d close-range ground shading (film round, package GROUND; new module). The chunk `sha_ground_close` is included by
// js/shaders/ground.js and compiled only when SHA_GD is defined (program 'groundD': the 1 km tiles that hold the aerodrome, on
// the medium / high / ultra tiers; js/world/ground.js). The low tier and every other tile keep the plain program unchanged.
// What it does, all of it inside the aerodrome: turf with mown lanes, patches and a ragged edge; asphalt stones, lane joints,
// tar seams; broomed concrete with 5 m slabs; tyre rubber; worn paint; and light that knows grazing angles (sun 1 deg high).
// How it stays quiet when the camera moves: textures with mip levels and anisotropic footprints (textureGrad), slopes that act
// LINEARLY on the light (so an averaged slope gives the averaged light), lines widened to their pixel footprint per axis.
// Numbers are rendering defaults [inf] unless "S2" stands beside them: Sentinel-2 reflectance of the scene 2026-10-14 read from
// data/sha_ground_s2.js (docs/phase5/ground_close.md has the table).
import { defineChunk } from '../gl.js';
import { CLOSE } from '../world/ground_close.js';
import { GROUND_Y } from '../geo.js';

const f = (v, n = 4) => { const s = (+v).toFixed(n); return s; };
// how much more light the sward gives back when the sun is nearly down (gdLight) [inf]
const TURF_EVE = '0.60';
/** the clean concrete slab (linear albedo); what one sees is this with joints, dirt and patches on it */
export const CONC = [0.238, 0.217, 0.181];
// -1..1: which way the grass lies. Lanes of about 5.2 m that wander by a metre or two; where they are fresh is a matter of patches some 200 m wide
const MOWN = `
#define TURF_UP 1.16   // what a slanting view sees against the straight look down of the satellite: more lit blade tips, less ground between them [inf]
float shaMown(vec2 p, float across){ vec4 a = textureLod(uNoise, p * (1.0 / 610.0) + 0.31, 3.0), b = textureLod(uNoise, p * (1.0 / 1300.0) + 0.62, 2.0); float fresh = smoothstep(0.50, 0.68, a.b * 0.7 + b.g * 0.3); return fresh * clamp(1.7 * sin((across + 5.0 * (a.r - 0.5) + 3.0 * (a.g - 0.5)) * ${f(Math.PI / 5.2)}), -1.0, 1.0); }`;

defineChunk('sha_ground_close', `
#ifdef SHA_GD
${MOWN}
uniform sampler2DArray uGdTex;                 // 0 asphalt, 1 concrete: RG slope, B tone, A height; 2 turf: R green, G clumps, B tone, A height; 3 rubber
uniform vec4 uGdRwA[2]; uniform vec4 uGdRwB[2]; uniform int uGdNRw;   // A = pavement end (x, z) + direction, B = (length, half width, displaced thresholds of both ends)
uniform vec4 uGdK;                             // strengths: x detail, y rubber, z grazing light, w pavement sheen (1 = default)
// what one pixel knows: slope, turf share, height of the grain, gloss, runway coordinates (gdRunway), the two detail lookups, the noise level
struct GdS { vec2 n; float grass; float grain; float gloss; float t; float xs; float ch; float hw; vec4 T; vec4 U; float lod; float joint; float dirt; };
const vec3 GDLUM = vec3(0.2126, 0.7152, 0.0722);
vec4 gdTex(vec2 uv, vec4 j, float layer){ return textureGrad(uGdTex, vec3(uv, layer), j.xy, j.zw); }
// a line of width w at distance d from its middle, filtered over the footprint p (box filter: never thinner than its share)
float gdLine(float d, float w, float p){ p = max(p, 0.002); return min(clamp((0.5 * (w + p) - abs(d)) / p, 0.0, 1.0), min(1.0, w / p)); }
// the noise texture with one lookup (its anisotropic one costs up to 16): level between the short and the long side of the footprint
float gdLod(vec4 j){ float mj = sqrt(max(dot(j.xy, j.xy), dot(j.zw, j.zw))), mn = abs(j.x * j.w - j.y * j.z) / max(mj, 1e-6); return log2(max(mn, 0.3 * mj) * 512.0 + 1e-6); }
vec4 gdN(vec2 p, float k, float lod){ return textureLod(uNoise, p * k, lod + log2(k)); }
// the detail of this pixel, two lookups whatever lies here: T = stones / concrete / blades, U = rubber on a runway, tufts on turf
void gdFetch(vec2 g, vec4 gj, float dist, vec4 apt, inout GdS s){
  bool pv = apt.r > 0.5, cc = apt.g > 0.5, rb = pv && s.hw > 0.0; s.T = s.U = vec4(0.5); if (dist > 2600.0) return;
  float sc = pv ? (cc ? ${f(1 / CLOSE.tile.conc, 5)} : ${f(1 / CLOSE.tile.asph, 5)}) : ${f(1 / CLOSE.tile.turf, 5)};
  s.T = gdTex(g * sc, gj * sc, pv ? (cc ? 1.0 : 0.0) : 2.0);
  vec2 uv; vec4 j;
  if (rb) { vec2 k = vec2(${f(1 / CLOSE.rubber.len, 7)}, ${f(0.5 / CLOSE.rubber.half, 6)}); uv = vec2(s.xs, s.t + ${f(CLOSE.rubber.half, 1)}) * k; j = gj.yxwz * k.xyxy; }
  else { const mat2 R = mat2(0.83, 0.56, -0.56, 0.83) * ${f(1 / 13.7, 6)}; uv = R * g; j = vec4(R * gj.xy, R * gj.zw); }   // the same tile six times larger
  s.U = gdTex(uv, j, rb ? 3.0 : 2.0);
}
float gdH(float a, float b){ return hash12(vec2(a, b) + 17.3); }
// where on which runway: t = metres from the centre line, xs = metres past the displaced threshold of the nearer end
void gdRunway(vec2 p, inout GdS s){
  s.t = 1e3; s.xs = -1e3; s.ch = 0.0; s.hw = 0.0;
  for (int i = 0; i < 2; i++) { if (i >= uGdNRw) break;
    vec4 A = uGdRwA[i], B = uGdRwB[i]; vec2 q = p - A.xy; float a = dot(q, A.zw), y = dot(q, vec2(-A.w, A.z));
    if (abs(y) < B.y + 1.0 && a > -1.0 && a < B.x + 1.0) { bool e0 = a < 0.5 * B.x; s.t = y; s.xs = e0 ? a - B.z : B.x - a - B.w; s.ch = float(2 * i) + (e0 ? 0.0 : 1.0); s.hw = B.y; } }
}
// a ragged turf edge: the 1 m map's edge moves by up to about 0.25 m
float gdEdge(float r, vec4 nzC, float dist){
  if (r < 0.02 || r > 0.98) return r;
  float n = nzC.r * 0.35 + nzC.g * 0.35 + nzC.a * 0.30 - 0.5;
  return r + n * 0.34 * (1.0 - smoothstep(120.0, 260.0, dist));
}
// tint of the turf at a point: the S2 colour's brightness, its hue between straw (S2 median 0.108 0.092 0.065) and olive
vec3 gdTurfTint(vec3 alb, float gr, float keep){ float l = dot(alb, GDLUM); return mix(l * mix(vec3(1.16, 0.985, 0.67), vec3(0.90, 1.055, 0.60), gr), alb, keep); }
float gdGreen(vec4 nzB, vec4 nzC){ return smoothstep(0.36, 0.80, 0.55 * nzB.b + 0.30 * nzC.r + 0.15 * nzC.b); }
// mown lanes along the runways, about 5 m wide, wandering, fresh in some places and grown over in most (js/shaders/ground_close.js MOWN); the grass lies one way in one lane and the other way in the next, so the light and dark lanes
// change places when you look back [inf]
float gdMown(vec2 p, float across, float foot, vec3 V){ return shaMown(p, across) * (1.0 - smoothstep(1.2, 3.4, foot)) * dot(V.xz, uGridDir); }
void gdTurf(vec3 wp, float dist, vec3 V, vec2 g, vec4 gj, float aptR, float aero, vec4 nzB, vec4 nzC, inout vec3 alb, inout GdS s){
  s.grass = aero; if (aero < 0.01) return;
  vec3 c = gdTurfTint(alb, gdGreen(nzB, nzC), 0.5) * TURF_UP;
  c *= 0.90 + 0.20 * nzC.b;
  c *= 1.0 + 0.10 * gdMown(wp.xz, g.x, abs(gj.x) + abs(gj.z), V);
  float k = (1.0 - smoothstep(110.0, 230.0, dist)) * uGdK.x;
  if (k > 0.0) {
    vec4 T = s.T, U = s.U;
    c *= max(1.0 + k * (1.05 * (T.b * 2.0 - 1.0) + 0.55 * (U.b * 2.0 - 1.0) + 0.36 * (U.g - 0.5)), 0.12);
    c *= mix(vec3(1.0), mix(vec3(1.10, 0.985, 0.92), vec3(0.86, 1.03, 0.94), T.r), k);
  }
  // bare, trodden soil along the pavement (about half a metre), patchy
  float soil = smoothstep(0.17, 0.44, aptR + (nzC.g - 0.5) * 0.30) * (1.0 - smoothstep(150.0, 400.0, dist));
  c = mix(c, vec3(0.128, 0.102, 0.072) * (0.72 + 0.5 * nzC.a) * max(1.0 + 0.8 * k * (s.T.b * 2.0 - 1.0), 0.3), soil * 0.75);
  s.grass = aero * (1.0 - 0.75 * soil);
  alb = mix(alb, c, aero);
}
// slope, grain and gloss of the pavement alone (all that a stain needs of it; gdPave works them out itself)
void gdGrain(float dist, float conc, inout GdS s){ vec4 T = mix(vec4(0.5), s.T, (1.0 - smoothstep(70.0, 160.0, dist)) * uGdK.x); vec2 sl = (T.rg * 2.0 - 1.0) * ${f(CLOSE.slopeMax, 2)}; s.n = vec2(-uGridDir.y, uGridDir.x) * sl.x + uGridDir * sl.y; s.grain = T.a; s.gloss = mix(1.0, 0.72, conc); }
vec3 gdPave(vec3 wp, float dist, vec2 g, vec4 gj, float conc, float shoulder, float aptG, vec4 nzA, vec4 nzB, vec4 nzC, inout float rough, inout GdS s){
  float fA = abs(gj.x) + abs(gj.z), fL = abs(gj.y) + abs(gj.w);      // pixel footprint across / along the runway axis
  bool rw = s.hw > 0.0; vec2 l = vec2(rw ? s.t : g.x, g.y);             // lanes and slabs count from the centre line on a runway
  float apron = smoothstep(0.86, 0.95, aptG);
  vec4 nzM = textureLod(uNoise, l * vec2(0.31, 0.011), max(log2(fA * 160.0 + 1e-6), 0.0));   // drawn out along the traffic
  float kd = (1.0 - smoothstep(70.0, 160.0, dist)) * uGdK.x; vec4 T = vec4(0.5);
  bool isC = conc > 0.5;
  T = mix(T, s.T, kd);
  vec2 sl = (T.rg * 2.0 - 1.0) * ${f(CLOSE.slopeMax, 2)}; s.n = vec2(-uGridDir.y, uGridDir.x) * sl.x + uGridDir * sl.y; s.grain = T.a;
  // ---- asphalt: S2 0.06-0.07 beside the centre of 18L/36R, 0.05 on it along the whole length (rubber and oil of the traffic)
  vec3 asph = vec3(0.079, 0.078, 0.077) * (0.88 + 0.24 * nzB.b) * (0.93 + 0.14 * nzC.g);
  asph *= 1.0 + 0.10 * (nzM.g - 0.5);
  float seam = 0.0;
  if (!isC) {
    if (rw) asph *= 1.0 - 0.17 * exp(-s.t * s.t / 70.0);
    // paving lanes of 3.75 m, each a little different, their joints partly sealed with tar; cross seams about every 60 m
    l.x += 1.875;                                                     // (no joint on the centre line)
    float ln = floor(l.x / 3.75); asph *= 0.965 + 0.07 * gdH(ln, 3.0);
    float nearJ = floor(l.x / 3.75 + 0.5), wob = 0.014 * sin(g.y * 0.31 + nearJ * 2.1) + 0.010 * sin(g.y * 1.93 + nearJ * 5.3) + 0.006 * sin(g.y * 7.1);
    float on = step(0.52, gdH(nearJ, floor(g.y / 34.0 + gdH(nearJ, 9.0))));
    seam = gdLine(l.x - nearJ * 3.75 + wob, 0.055, fA) * on;
    float cj = floor(g.y / 61.0 + 0.5), pos = cj * 61.0 + (gdH(cj, 1.0) - 0.5) * 22.0, wc = 0.22 * sin(g.x * 0.31 + cj * 1.7) + 0.09 * sin(g.x * 1.13 + cj * 4.1) + 0.02 * sin(g.x * 5.3);
    seam = max(seam, gdLine(g.y - pos + wc, 0.06, fL) * step(0.35, gdH(cj, floor(l.x / 7.5) * 0.31 + 5.0)));
    { vec2 pc = floor(vec2(l.x / 3.75, g.y / 17.0)); float ph = gdH(pc.x, pc.y + 41.0); if (ph > 0.94) { vec2 pu = vec2(l.x - pc.x * 3.75, g.y - pc.y * 17.0), pq = abs(pu - vec2(1.875, 8.5)) - vec2(1.70, 1.5 + 5.5 * fract(ph * 71.0)); float dq = max(pq.x, pq.y), pp = clamp(0.5 - dq / max(max(fA, fL), 0.01), 0.0, 1.0);   // a lane dug up and filled in again
      asph *= mix(1.0, fract(ph * 313.0) < 0.6 ? 0.74 : 1.16, pp); seam = max(seam, 0.8 * gdLine(dq, 0.05, max(fA, fL))); } }
    asph *= 1.0 + 0.95 * (T.b * 2.0 - 1.0);
    asph = mix(asph, vec3(0.026, 0.025, 0.025), seam * 0.85);
    s.n *= 1.0 - 0.8 * seam; s.joint = 0.3 * seam;
  }
  // ---- concrete. S2: aprons 0.204 0.183 0.146 (median of 10 m pixels, joints, dirt, paint and shade included), runway 18R/36L 0.17-0.19. The clean slab is a little
  // lighter, with everything that lies on it the mean comes out at the measured one x 1.05 (jobs/ground_used.mjs measures it)
  vec3 cc = vec3(${CONC.map(v => f(v, 3)).join(', ')}) * (0.9 + 0.2 * nzB.a);
  if (isC) {
    vec2 sg = l / 5.0, id = floor(sg), e = (sg - floor(sg + 0.5)) * 5.0; float h1 = ihashf(ivec2(id), 5), h2 = ihashf(ivec2(id), 11), h3 = ihashf(ivec2(id), 23), fM = max(fA, fL);
    float far = smoothstep(2.0, 5.0, fM);                             // slabs smaller than a pixel: their mean
    // no two slabs alike (photographs 14 and 16): each its own tone, whole strips poured on one day, some replaced
    cc *= mix((0.915 + 0.17 * h1) * (0.95 + 0.10 * ihashf(ivec2(id.x, floor(id.y / 9.0)), 31)), 1.0, far) * mix(h2 < 0.025 ? 0.80 : h2 > 0.98 ? 1.14 : 1.0, 1.0, far);
    cc *= mix(vec3(1.0), mix(vec3(1.030, 1.0, 0.955), vec3(0.975, 1.0, 1.035), h3), 1.0 - far);
    cc *= 1.0 - 0.17 * smoothstep(0.55, 0.9, nzB.r) * nzC.r;           // stains (as the plain program)
    // joints: every length of sealer has its own width and shade; one in seven is a broad smear of bitumen, a few have lost it and hold sand
    vec2 jh = vec2(ihashf(ivec2(floor(sg.x + 0.5), id.y), 41), ihashf(ivec2(id.x, floor(sg.y + 0.5)), 43)), jw = 0.010 + 0.016 * jh, big = step(vec2(0.86), jh);
    float wob = kd > 0.0 ? (nzM.a - 0.5) * 0.03 + (nzC.a - 0.5) * 0.02 : 0.0; jw += big * (0.045 + wob);
    float jx = gdLine(e.x + wob * big.x * 0.4, jw.x, fA), jy = gdLine(e.y + wob * big.y * 0.4, jw.y, fL), dirt = max(gdLine(e.x, 0.20, fA), gdLine(e.y, 0.20, fL));
    vec2 sand = step(jh, vec2(0.06)); float jn = max(jx * (1.0 - sand.x), jy * (1.0 - sand.y)); s.joint = jn; cc *= 1.0 - 0.09 * dirt * (0.4 + nzC.g) - 0.66 * jn; cc = mix(cc, vec3(0.20, 0.165, 0.115), 0.7 * max(jx * sand.x, jy * sand.y));
    // relief of the joint: its two lips tilt into the gap, so a low sun draws it
    float lipX = gdLine(abs(e.x) - 0.011, 0.012, fA) * sign(e.x), lipY = gdLine(abs(e.y) - 0.011, 0.012, fL) * sign(e.y);
    s.n += (vec2(-uGridDir.y, uGridDir.x) * lipX + uGridDir * lipY) * 0.55 * kd;
    if (kd > 0.0) {
      vec2 u = sg - id;
      // a few slabs carry a crack
      if (h2 > 0.90) { float w = 0.30 * sin((h1 < 0.5 ? u.y : u.x) * 7.0 + h1 * 40.0) + 0.12 * sin((h1 < 0.5 ? u.y : u.x) * 23.0 + h2 * 90.0); float c = h1 < 0.5 ? u.x - 0.3 - 0.4 * h1 + w * 0.35 : u.y - 0.1 - 0.5 * h1 + w * 0.35 + 0.3 * (u.x - 0.5); cc *= 1.0 - 0.5 * kd * gdLine(c * 5.0, 0.006, fM * 0.7); }
      // broken edges filled in again: a rectangle of mortar at a joint or a corner, mostly darker, with a dark seam
      if (h3 > 0.93) {
        float k1 = fract(h3 * 91.7), k2 = fract(h1 * 57.3); vec2 c = vec2(h2 < 0.5 ? 0.0 : 1.0, k1 < 0.45 ? 0.0 : k2), hs = vec2(0.05 + 0.13 * k1, 0.06 + 0.22 * k2); if (h1 > 0.5) { c = c.yx; hs = hs.yx; }
        vec2 q = (abs(u - c) - hs) * 5.0; float dq = max(q.x, q.y), p = clamp(0.5 - dq / max(fM, 0.004), 0.0, 1.0);
        cc = mix(cc, cc * (k2 < 0.7 ? vec3(0.66, 0.67, 0.69) : vec3(1.13, 1.12, 1.09)), 0.85 * p * kd); cc *= 1.0 - 0.45 * kd * gdLine(dq, 0.012, fM); s.n *= 1.0 - 0.5 * p;
      }
      // spots of oil and hydraulic fluid, 1 to 12 cm, in clusters
      vec2 cg = g / 0.9, ci = floor(cg); float o1 = gdH(ci.x, ci.y), o2 = gdH(ci.y + 7.0, ci.x), od = smoothstep(0.42, 0.72, nzB.b * 0.6 + nzC.g * 0.4);
      if (o1 < 0.10 + 0.30 * od) { float r = 0.012 + 0.11 * o2 * o2 * o2, d = length((cg - ci - 0.18 - 0.64 * vec2(o2, fract(o1 * 131.0))) * 0.9 * vec2(1.0, 0.8 + 0.4 * o2)) + (T.a - 0.5) * 0.010; cc *= 1.0 - (0.22 + 0.36 * fract(o2 * 17.0)) * kd * (1.0 - smoothstep(r * 0.55, r + fM, d)) * min(1.0, r / max(fM, 0.001)); }
    }
    // the traffic's dirt: long faint streaks along the stands and taxiways, stronger on the aprons, and larger clouds of old oil
    vec4 nzW = textureLod(uNoise, l * vec2(0.055, 0.0035), max(log2(max(fA * 0.055, fL * 0.0035) * 512.0 + 1e-6), 0.0));   // streaks a hand to a metre wide, 5 to 20 m long
    float st = smoothstep(0.42, 0.80, nzM.g * 0.65 + nzM.r * 0.35) * 0.5 + smoothstep(0.45, 0.85, nzW.r * 0.6 + nzW.g * 0.4); cc *= 1.0 - (0.08 + 0.09 * apron) * st * (0.35 + 0.9 * nzC.r);
    if (apron > 0.0) { float o = smoothstep(0.48, 0.66, nzB.b) * smoothstep(0.50, 0.70, nzC.b * 0.7 + nzM.g * 0.3); cc *= 1.0 - 0.24 * o * apron; }
    if (rw) cc *= 1.0 - 0.10 * exp(-s.t * s.t / 60.0) * (0.5 + nzM.b);        // (the middle of a runway is a shade darker)
    cc *= 1.0 + 0.85 * (T.b * 2.0 - 1.0);
  }
  vec3 sh = vec3(0.124, 0.118, 0.106) * (0.88 + 0.24 * nzB.g) * (0.90 + 0.2 * nzC.g) * (1.0 + 0.8 * (T.b * 2.0 - 1.0));
  vec3 pav = mix(asph, cc, conc); pav = mix(pav, mix(sh, vec3(0.03), seam * 0.6), shoulder * (1.0 - conc));
  s.dirt = nzM.b; s.gloss = mix(1.0, 0.72, conc); rough = mix(mix(0.68, 0.45, seam), 0.76, conc); if (shoulder * (1.0 - conc) > 0.5) rough = 0.78;
  return pav;
}
// worn paint: gone from some of the highest stones, a little thinner in patches; the stones show through as relief and tone. The hook's own
// wear (0.86-1, js/live/markings.js) is drawn for distance and is taken out here
void gdPaint(inout vec4 paint, GdS s, vec4 nzC, float dist){
  float k = 1.0 - smoothstep(60.0, 150.0, dist), chip = smoothstep(0.90, 1.0, s.grain) * smoothstep(0.40, 0.70, nzC.b * 0.6 + nzC.a * 0.4);
  paint.a = mix(paint.a, min(paint.a / 0.86, 1.0) * (1.0 - 0.75 * chip) * (1.0 - 0.10 * s.dirt * nzC.r) * (1.0 - 0.75 * s.joint), k);
  paint.rgb *= 1.0 + k * (0.34 * (s.T.b * 2.0 - 1.0) - 0.16 * s.dirt - 0.08 * nzC.b);
}
// the same for paint that is geometry (js/live/caac_decals.js): what is gone shows the pavement below, which has been drawn already. On rough ground paint goes from the tops of the
// grain first, then in flakes, and it cracks where the slabs meet; dirt takes the brightness of what is left
void gdWear(inout vec3 alb, inout float a, GdS s, vec4 nzC, vec4 nzF, float dist){
  float k = 1.0 - smoothstep(60.0, 150.0, dist), old = nzC.b * 0.55 + nzC.a * 0.45;
  float chip = smoothstep(0.70, 0.98, s.grain) * smoothstep(0.38, 0.66, old * 0.7 + nzF.g * 0.3), flake = smoothstep(0.57, 0.62, nzF.b * 0.6 + nzF.a * 0.4) * smoothstep(0.40, 0.62, old);
  a *= mix(1.0, (1.0 - 0.80 * chip) * (1.0 - 0.78 * flake) * (1.0 - 0.75 * s.joint) * (0.97 - 0.10 * old), k);
  alb *= 1.0 + k * (0.42 * (s.T.b * 2.0 - 1.0) - 0.20 * s.dirt * nzC.r - 0.16 * nzF.r); alb = mix(alb, vec3(dot(alb, GDLUM)) * vec3(1.04, 1.0, 0.92), 0.10 * k);
}
// what tyres and engines leave on the aprons (js/live/caac_decals.js): share of the ground covered with it. kind 0: a track of tyres (y = metres across, x = metres along), 1: a stain (x, y in -1..1)
float gdDirt(int kind, vec2 q, float edge, float seed, GdS s, vec4 nzC, vec2 fq){
  if (kind == 0) {
    float lod = max(log2(fq.y * 0.55 * 512.0 + 1e-6), 0.0); vec4 n = textureLod(uNoise, vec2(q.y * 0.55 + seed, q.x * 0.006 + seed * 3.7), lod), m = textureLod(uNoise, vec2(q.y * 0.05 + seed * 5.0, q.x * 0.019), max(log2(fq.x * 0.019 * 512.0 + 1e-6), 0.0));
    float st = 0.30 + 1.25 * smoothstep(0.38, 0.74, n.g * 0.6 + n.a * 0.4), pt = 0.25 + 1.05 * smoothstep(0.30, 0.70, m.b); return st * pt * (1.0 - edge * edge * edge) * (0.75 + 0.5 * s.grain);
  }
  float r = length(q), n = nzC.r * 0.30 + nzC.g * 0.30 + nzC.a * 0.25 + 0.15 * s.grain, d = r + (n - 0.5) * 0.85; return (1.0 - smoothstep(0.25, 0.85, d)) * (0.55 + 0.7 * smoothstep(0.35, 0.65, nzC.a)) * (1.0 - smoothstep(0.85, 1.0, r));
}
// tyre rubber over pavement and paint (layer 3: simulated landings of js/world/ground_close.js bakeRubber)
float gdRubber(GdS s, vec4 gj, float dist){
  if (s.hw <= 0.0 || abs(s.t) > ${f(CLOSE.rubber.half - 0.05, 2)} || s.xs < 1.0 || s.xs > ${f(CLOSE.rubber.len - 2, 1)}) return 0.0;
  vec4 T = s.U;
  float r = s.ch < 0.5 ? T.r : s.ch < 1.5 ? T.g : s.ch < 2.5 ? T.b : T.a;
  // fine lines of the tread, and rubber on the tops of the stones first
  float fA = abs(gj.x) + abs(gj.z); float tread = textureLod(uNoise, vec2(s.t * 0.31, s.xs * 0.0045), max(log2(fA * 160.0 + 1e-6), 0.0)).a;
  r *= 0.72 + 0.56 * tread; r *= mix(0.62 + 0.62 * s.grain, 0.93, smoothstep(50.0, 140.0, dist));
  return clamp(r * 0.92, 0.0, 0.93) * uGdK.y;
}
// the light of the close ground. Two things a flat Lambert plane cannot do: (1) rough ground seen and lit at grazing angles - turf and
// stones stand up, so with the sun low behind the camera they are lit from the front (Lommel-Seeliger share: mu0 / (mu0 + muV));
// (2) pavement mirrors the sky and the sun at grazing angles (GGX with the height-correlated Smith term, Schlick Fresnel).
// relief: the slopes act linearly on the direct light, so distance averages them away without a change of the mean.
vec3 gdLight(vec3 alb, vec3 V, float dist, float sh, float rough, float pave, float conc, GdS s){
  float mu0 = max(uSunDir.y, 0.0), muV = max(V.y, 0.002); vec2 lh = normalize(uSunDir.xz + 1e-5), vh = normalize(V.xz + 1e-5);
  float cosP = dot(lh, vh) * (1.0 - muV), g = s.grass * (1.0 - pave);        // +1: the sun behind the camera
  // grass from the side: lit blades instead of the dark ground between them, as in every reflectance model of meadows; the satellite looked straight down, at noon. Without
  // a high sun the blades throw no shade on each other: the whole sward is lit evenly, and more light comes back at any slant (else the lawns went nearly black at dusk) [inf]
  float eve = 1.0 - smoothstep(0.03, 0.22, mu0); alb *= 1.0 + g * (0.40 * (1.0 - muV) * (1.0 - muV) + ${TURF_EVE} * eve);
  float ls = 1.74 * mu0 / (mu0 + muV + 1e-4), kg = mix(mix(0.055, 0.03, conc) * pave, mix(0.20, 0.10, smoothstep(0.05, 0.40, mu0)), g) * uGdK.z;
  float E = mix(mu0, ls, kg) * (1.0 + cosP * mix(0.06 * pave, 0.26, g));
  float rel = clamp(1.0 - dot(s.n, uSunDir.xz) / max(uSunDir.y, 0.17), 0.05, 3.2);
  vec3 col = alb / PI * uSunColor * sh * E * mix(1.0, rel, pave);
  col += g * alb * vec3(1.15, 1.0, 0.40) / PI * uSunColor * sh * ls * 0.20 * pow(max(-cosP * length(uSunDir.xz), 0.0), 5.0) * uGdK.z;   // light through the blades, against the sun
  col += alb * mix(uSkyUp, uSkyHorizon, (0.4 + 0.2 * eve) * g);                              // (standing blades see the sky near the horizon, warm and bright at sunset)
  if (pave > 0.003) {
    vec3 N = normalize(vec3(-s.n.x, 1.3, -s.n.y)), H = normalize(uSunDir + V); float nv = max(dot(N, V), 0.5 * muV + 0.002), nl = max(dot(N, uSunDir), 0.0);
    float a = rough * rough, a2 = a * a, nh = max(dot(N, H), 0.0), d = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (PI * d * d);
    float vis = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-3), F = 0.04 + 0.96 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    col += uSunColor * sh * nl * min(D * vis * F, 30.0) * mix(0.25, 0.13, smoothstep(0.04, 0.30, mu0)) * s.gloss * pave * uGdK.w;
    vec3 Rr = reflect(-V, vec3(0.0, 1.0, 0.0)); Rr.y = max(Rr.y, 0.0) + 0.05 + 0.16 * rough;
    float Fa = 0.04 + (max(1.0 - rough, 0.04) - 0.04) * pow(1.0 - nv, 5.0);
    col += skyEnv(Rr, 4.0) * Fa * 0.50 * s.gloss * pave * uGdK.w;
  }
  return col;
}
#endif
`);

// ---------------------------------------------------------------------------------------------- grass blades
// One draw per ring: aCell = (x0, z0) of a cell, gl_VertexID counts through its blades. Colour = the turf's own colour at the foot of
// the blade, so the ring ends without an edge. Height and width change with the distance: rings cross-fade, thin blades never get
// narrower than about three quarters of a pixel.
export const BLADE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec2 aPos;
uniform sampler2D uAptMap; uniform vec4 uAptRect; uniform sampler2D uCtxMap; uniform vec4 uCtxRect; uniform sampler2D uS2; uniform vec4 uS2Rect; uniform float uHasS2; uniform float uS2Mix; uniform vec2 uGridDir;
uniform vec4 uGbA;   // cell size, blade width, height, vertices per blade
uniform vec4 uGbB;   // inner radius, outer radius, world size of a pixel at 1 m, camera height / the height where the blades end
out vec3 vWP; out vec3 vAlb; out vec4 vK; out vec2 vN;   // vK = (height along the blade, brightness, greenness, how much of a blade it is: 0 = just the turf's colour)
${MOWN}
vec3 s2l(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main(){
  int nv = int(uGbA.w + 0.5), b = gl_VertexID / nv, k = gl_VertexID - b * nv; ivec2 ci = ivec2(floor(aPos / uGbA.x + 0.5));
  uint h0 = ihash(uint(b) * 2654435761u ^ uint(ci.x * 73856093) ^ uint(ci.y * 19349663)), h1 = ihash(h0 + 1u), h2 = ihash(h1 + 2u), h3 = ihash(h2 + 3u);
  vec4 r = vec4(uvec4(h0, h1, h2, h3) >> 8) / 16777216.0; vec4 q = fract(r * 97.31 + r.yzwx * 13.7);
  vec2 p = aPos + r.xy * uGbA.x; float d = length(vec3(p.x, uCamPos.y - ${f(GROUND_Y, 2)}, p.y) - vec3(uCamPos.x, 0.0, uCamPos.z));
  vWP = vec3(p.x, 0.0, p.y); vAlb = vec3(0.0); vK = vec4(0.0); vN = vec2(0.0); vClip = vPrevClip = vec4(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (d > uGbB.y || d < uGbB.x) return;
  vec2 auv = (p - uAptRect.xy) / uAptRect.zw, cuv = (p - uCtxRect.xy) / uCtxRect.zw;
  vec4 apt = textureLod(uAptMap, auv, 0.0), ctx = textureLod(uCtxMap, cuv, 0.0); float aero = clamp(ctx.a * 2.0 - 1.0, 0.0, 1.0);
  vec4 nzB = textureLod(uNoise, p * (1.0 / 150.0), 0.0), nzC = textureLod(uNoise, p * (1.0 / 11.0), 0.0), nzD = textureLod(uNoise, p * 0.23, 0.0);
  float edge = apt.r + (nzD.g - 0.5) * 0.26;                       // fewer and shorter blades on the soil line, none on pavement, roads or water
  if (edge > 0.40 || (edge > 0.14 && q.w < 0.72) || apt.a > 0.3 || ctx.r > 0.40 || aero < 0.5) return;
  if (nzD.b * 0.7 + nzC.g * 0.3 < 0.36 && q.w > 0.45) return;       // thin patches
  float fade = (1.0 - smoothstep(0.7, 1.0, uGbB.w)) * smoothstep(uGbB.x, uGbB.x * 1.35 + 0.01, d) * (1.0 - smoothstep(uGbB.y * 0.72, uGbB.y, d));
  float H = uGbA.z * (0.45 + 0.75 * r.z + (q.y > 0.985 ? 0.9 : 0.0)) * (0.75 + 0.5 * nzC.r) * fade * (edge > 0.14 ? 0.6 : 1.0);
  float W0 = uGbA.y * (0.7 + 0.6 * q.x), Wp = d * uGbB.z * 0.95, W = max(W0, Wp) * smoothstep(0.0, 0.25, fade);
  vec2 az = vec2(cos(r.w * 6.2832), sin(r.w * 6.2832)), cs = normalize(vec2(uCamPos.z - p.y, p.x - uCamPos.x)); vec2 side = normalize(mix(az * (dot(az, cs) < 0.0 ? -1.0 : 1.0), cs, 0.55));
  float lean = 0.25 + 0.75 * q.z; vec2 ld = vec2(cos(q.w * 6.2832 * 3.0), sin(q.w * 6.2832 * 3.0)) + uCloudWind * (0.03 + 0.05 * sin(uTime * 2.1 + dot(p, vec2(0.9, 1.3)) + r.x * 2.0));
  float t = 0.0, sd = 0.0;
  if (nv == 3) { t = k == 2 ? 1.0 : 0.0; sd = k == 0 ? -1.0 : k == 1 ? 1.0 : 0.0; }
  else { const float TT[9] = float[9](0., 0., .5, 0., .5, .5, .5, .5, 1.); const float SS[9] = float[9](-1., 1., -1., 1., 1., -1., -1., 1., 0.); t = TT[k]; sd = SS[k]; }
  vec3 wp = vec3(p.x, ${f(GROUND_Y, 2)}, p.y); wp.y += H * t * (1.0 - 0.28 * lean * t); wp.xz += ld * H * lean * t * t * 0.9 + side * (0.5 * W * sd * (1.0 - 0.35 * t));
  vec3 alb = mix(vec3(0.115, 0.125, 0.060), vec3(0.150, 0.140, 0.080), 0.5);
  if (uHasS2 > 0.5) { vec4 s = textureLod(uS2, (p - uS2Rect.xy) / uS2Rect.zw, 0.0); alb = mix(alb, min(s2l(s.rgb) * 0.5, vec3(0.16)), uS2Mix * s.a); }
  float gr = smoothstep(0.36, 0.80, 0.55 * nzB.b + 0.30 * nzC.r + 0.15 * nzC.b), l = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  alb = mix(l * mix(vec3(1.16, 0.985, 0.67), vec3(0.90, 1.055, 0.60), gr), alb, 0.5) * TURF_UP * (0.90 + 0.20 * nzC.b);
  vec2 V2 = normalize(uCamPos.xz - p); float across = dot(p, vec2(-uGridDir.y, uGridDir.x)); alb *= 1.0 + 0.10 * shaMown(p, across) * dot(V2, uGridDir);
  vWP = wp; vAlb = alb; vK = vec4(t, 0.62 + 0.76 * q.x, step(0.62, r.z * 0.6 + q.y * 0.4), fade * mix(1.0, 0.5, smoothstep(9.0, 36.0, d)) * pow(clamp(W0 / Wp, 0.1, 1.0), 1.5)); vN = vec2(-side.y, side.x);
  // (a blade thinner than a pixel is drawn a pixel wide and as much nearer to the turf's own colour: the picture keeps its mean, and pixel-sized blades do not crawl when the camera moves. The lens counts: a long one shows
  // the blades of 40 m, a wide one those of 5 m)
  emitClip(wp, wp);
}`;
export const BLADE_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <sha_apron_flood>
in vec3 vWP; in vec3 vAlb; in vec4 vK; in vec2 vN; uniform float uNight; uniform vec4 uGdK;
void main(){
  vec4 k = clamp(vK, 0.0, 2.0); k.x = min(k.x, 1.0);   // (a blade thinner than a pixel is shaded at the pixel's middle, outside the blade: no overshoot)
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist;
  vec3 alb = vAlb * mix(vec3(1.0), k.y * mix(0.42, 1.42, k.x) * mix(vec3(1.13, 0.99, 0.89), vec3(0.78, 1.04, 0.74), k.z), k.w);
  float sh = getShadow(wp, vec3(0.0, 1.0, 0.0), dist) * cloudShadow(wp);
  float mu0 = max(uSunDir.y, 0.0), muV = max(V.y, 0.002); vec2 lh = normalize(uSunDir.xz + 1e-5), vh = normalize(V.xz + 1e-5); float cosP = dot(lh, vh) * (1.0 - muV);
  float ls = 1.74 * mu0 / (mu0 + muV + 1e-4), E = mix(mu0, ls, mix(0.20, 0.10, smoothstep(0.05, 0.40, mu0)) * uGdK.z) * (1.0 + 0.26 * cosP);
  float face = mix(1.0, 0.45 + 1.0 * abs(dot(vN, uSunDir.xz)), 0.8 * k.w);         // some blades turn their flat side to the sun
  vec3 col = alb / PI * uSunColor * sh * E * face;
  col += alb * vec3(1.15, 1.0, 0.40) / PI * uSunColor * sh * ls * mix(0.20, 0.55 * k.x, k.w) * pow(max(-cosP * length(uSunDir.xz), 0.0), 5.0) * uGdK.z;
  // the tips stand clear of their neighbours' shade: with the sun near the horizon they are what still catches it
  col += alb / PI * uSunColor * sh * 0.38 * abs(dot(vN, uSunDir.xz)) * k.w * k.x * k.x * k.x * (1.0 - smoothstep(0.08, 0.40, mu0)) * uGdK.z;
  float eve = 1.0 - smoothstep(0.03, 0.22, mu0); alb *= 1.0 + ${TURF_EVE} * eve;   // (as gdLight)
  col += alb * mix(uSkyUp, uSkyHorizon, 0.4 + 0.2 * eve) * mix(1.0, 0.75 + 0.35 * k.x, k.w);
  if (uNight > 0.001) col += alb * (vec3(1.0, 0.75, 0.5) * 0.10 + shaApronFlood(wp, vec4(0.0), 0.0, 0.5, 0.5)) * uNight;
  col = applyFog(col, wp);
  writeOut(col, wp, 1.0);
}`;
