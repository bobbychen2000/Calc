// How the fan of fan_ge90.js looks: FAN_GLSL, one GLSL ES 3.00 chunk for any renderer. Pure text (js/aircraft/detail_fan.js uses it in this app).
//
// The blades are not triangles here. The shell their leading edges describe is drawn; for every pixel fgBlades() follows the line of sight from there through the gap between the blades (table
// uFanForm = fan_ge90.js fanForm()) and notes at which angles a blade would be in the way: a(t) = (angle of the ray - angle of the blade's camber surface) / pitch. A fan standing at `ang` shows
// the point where a(t) passes a whole number; one that turns by `smear` while the shutter is open shows every point for the share of the time in which that happens, which is a difference of two
// values of one function (fgSeen). So a sharp blade with a clean edge, a smeared one and the disc at take-off thrust are the same few lines, exact at every speed.
//
// Inputs of the chunk
//   uniform sampler2D uFanForm            fanForm(): RGBA16F or 32F, linear, clamped
//   fgSky(vec3 d, float lod)              to be defined before the chunk: light from the direction d (engine frame) for a mirror (lod 0) .. a matt surface (lod 7)
//   FgLight { sun, sunCol, front[5], lean }   sun: direction to it, engine frame; sunCol: its light, 0 in shadow; front: fgSky at lod 5 in the directions FG_D[i]; lean: how far the inlet plane leans (m aft per m up, negative: the top is ahead)
// Engine frame: x = station aft of the inlet plane (m), y up, z starboard. Calls: fgSpinner, fgCase, fgBlades, fgLip -> light towards the eye, linear.
import { FAN, HUB, CASE, commaTable } from './fan_ge90.js';
export const glf = (x) => { const s = (+x).toFixed(5).replace(/0+$/, ''); return s.endsWith('.') ? s + '0' : s; };
const WHITE = commaTable();
export const FAN_GLSL = `
const float FG_TAU = 6.2831853, FG_P = ${glf(FAN.pitch)}, FG_N = ${glf(FAN.blades)}, FG_R0 = ${glf(FAN.r0)}, FG_R1 = ${glf(FAN.tipR)}, FG_RC = ${glf(FAN.caseR)}, FG_S = ${glf(FAN.tipS)}, FG_NU = 64.0, FG_NV = 32.0, FG_H = 2.0 * FG_NV + 6.0, FG_LIP = ${glf(CASE.lip)}, FG_TS = ${glf(CASE.throat[0])}, FG_TR = ${glf(CASE.throat[1])};
const vec3 FG_D[5] = vec3[5](vec3(-1.0, 0.0, 0.0), vec3(-0.643, 0.766, 0.0), vec3(-0.643, -0.766, 0.0), vec3(-0.643, 0.0, 0.766), vec3(-0.643, 0.0, -0.766)); const float FG_W[5] = float[5](0.179, 0.319, 0.319, 0.319, 0.319);   // (five looks forward that stand for the half sphere; weights: they add up to 1 for a face that looks straight ahead)
struct FgLight { vec3 sun; vec3 sunCol; vec3 front[5]; float lean; };
float fgStep(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }   // (smoothstep, which GLSL leaves undefined for a > b)
float fgHash(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
float fgNoise(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u); float n = i.x + i.y * 57.0; return mix(mix(fgHash(n), fgHash(n + 1.0), u.x), mix(fgHash(n + 57.0), fgHash(n + 58.0), u.x), u.y); }
float fgHub(float s) { return ${glf(HUB.ring[2][1])} + (s - ${glf(HUB.ring[2][0])}) * ${glf(HUB.slope)}; }
// the table: row group g (0 form, 1 light) at u, v; the edges
vec4 fgForm(float u, float v, float g) { return textureLod(uFanForm, vec2((clamp(u, 0.0, 1.0) * (FG_NU - 1.0) + 0.5) / FG_NU, (clamp(v, 0.0, 1.0) * (FG_NV - 1.0) + 0.5 + g * FG_NV) / FG_H), 0.0); }
vec4 fgEdge(float u) { return textureLod(uFanForm, vec2((clamp(u, 0.0, 1.0) * (FG_NU - 1.0) + 0.5) / FG_NU, (2.0 * FG_NV + 1.0) / FG_H), 0.0) + vec4(FG_S, 0.0, 0.0, 0.0); }
vec4 fgAngles(float u) { return textureLod(uFanForm, vec2((clamp(u, 0.0, 1.0) * (FG_NU - 1.0) + 0.5) / FG_NU, (2.0 * FG_NV + 3.0) / FG_H), 0.0); }
float fgU(float r) { return (r - FG_R0) / (FG_R1 - FG_R0); }

// ---- light that comes in through the inlet
// share of what lies in the direction d that is seen past the throat and the lip from p (soft: how far its edge is blurred, m)
float fgOut(vec3 p, vec3 d, float lean, float soft) {
  if (d.x > -0.02) return 0.0; float o = 1.0;
  if (p.x > FG_TS) { vec2 q = p.yz + d.yz * ((FG_TS - p.x) / d.x); o = fgStep(soft, -soft, length(q) - FG_TR); }
  float t = -(p.x + lean * -p.y) / (d.x - lean * d.y); if (t > 0.0) { vec2 q = p.yz + d.yz * t; o = min(o, fgStep(soft, -soft, length(q) - FG_LIP)); } return o;
}
// 1 where the ray from p in the direction d passes the spinner, 0 where it runs into it (soft: m)
float fgPast(vec3 p, vec3 d, float soft) {
  float aa = max(dot(d.yz, d.yz), 1e-5), t = clamp(-dot(p.yz, d.yz) / aa, 0.0, 6.0), g = 1.0; for (int i = 0; i < 2; i++) { float s = p.x + d.x * t, x = clamp((s - ${glf(HUB.spinner[0][0])}) / ${glf(HUB.edge[0] - HUB.spinner[0][0])}, 0.0, 1.0); if (s < ${glf(HUB.spinner[0][0])}) break; g = min(g, length(p.yz + d.yz * t) - ${glf(HUB.edge[1])} * pow(x, 0.88)); t *= 0.86; } return fgStep(-soft, soft, g);
}
vec3 fgWallLight(FgLight L) { return 0.37 * (0.24 * L.front[0] + 0.19 * (L.front[1] + L.front[2] + L.front[3] + L.front[4])); }
vec3 fgWallLight(vec2 q, FgLight L) { q *= 0.6; return 0.37 * (0.24 * L.front[0] + 0.19 * ((1.0 - q.x) * L.front[1] + (1.0 + q.x) * L.front[2] + (1.0 - q.y) * L.front[3] + (1.0 + q.y) * L.front[4])); }   // (at the side q of the wall, a unit vector outward: the bottom looks up into the sky, the top down on the ground)
// (the lining, lit through the inlet, by the polished lip and by itself: in a photograph by day, white paint that looks straight ahead being 1, the lining is 0.26, the bare metal 0.2, the composite 0.006, the spinner 0.02)
// matt light on a face n at p: what the five looks forward see, sky and ground through the inlet or the lining
vec3 fgMatt(vec3 p, vec3 n, FgLight L, float open, float wall) {
  vec3 w = fgWallLight(L), e = vec3(0.0); for (int i = 0; i < 5; i++) { float c = max(dot(n, FG_D[i]), 0.0); if (c > 0.0) e += FG_W[i] * c * mix(w, L.front[i], fgOut(p, FG_D[i], L.lean, 0.55)); }
  return e * open + w * wall * max(1.0 - abs(n.x), 0.15);
}
// light from the wall of the inlet at h (engine frame), blurred by soft (m): lining, dark ring, strip beside the tips, the patch the sun throws in
vec3 fgWallAt(vec3 h, float soft, FgLight L) {
  vec3 w = fgWallLight(h.yz / max(length(h.yz), 0.1), L) * mix(0.72, 1.32, fgStep(1.5, 0.2, h.x)); float f = 0.05 + soft, ring = fgStep(0.90 - f, 0.90 + f, h.x) * fgStep(1.12 + f, 1.12 - f, h.x), sun = fgOut(vec3(h.x, h.yz * (0.985 * mix(FG_TR, FG_RC, fgStep(FG_TS, 0.95, h.x)) / max(length(h.yz), 0.1))), L.sun, L.lean, 0.02 + soft);
  return (w * (1.0 - 0.25 * fgStep(1.12 - f, 1.12 + f, h.x)) + L.sunCol * 0.13 * max(-dot(L.sun.yz, h.yz) / max(length(h.yz), 0.1), 0.0) * sun * mix(1.0, 0.6, fgStep(1.2, 1.5, h.x))) * (1.0 - 0.72 * ring * 0.22 / (0.22 + 3.0 * soft));   // (the ring is 0.22 m wide: a wide gloss sees it paler)
}
// share of a gloss round a ray that still goes forward when the ray itself goes aft by den: the average over a GGX gloss of roughness r to within 0.07, compared with 40,000 rays per point of the lip
float fgTurn(float den, float r) { float w = 1.73 * r * r; return 0.5 - 0.5 * den / sqrt(den * den + w * w + 1e-5); }
// what a gloss of the given roughness sees from p in the direction r, when no blade is in the way; ext: length (m) the point stands for; k: share of the gloss that goes forward
vec3 fgSee(vec3 p, vec3 r, float rough, float ext, float k, FgLight L) {
  float b = dot(p.yz, r.yz), a = max(dot(r.yz, r.yz), 1e-5), c = dot(p.yz, p.yz) - 2.62, t = min((-b + sqrt(max(b * b - a * c, 0.0))) / a, 9.0), o = k * fgOut(p, k < 1.0 ? vec3(min(r.x, -0.15), r.yz) : r, L.lean, 0.012 + rough * 0.9 * min(t, 2.0)); vec3 h = p + r * t;   // (h: where it meets the wall)
  vec3 w = o < 0.999 ? fgWallAt(h, rough > 0.25 ? 0.8 * rough * clamp(t, 1.0, 1.5) : 0.45 * rough * min(t, 1.5) + 4.0 * ext, L) * fgStep(2.0, 1.4, h.x) : vec3(0.0); return o > 0.001 ? mix(w, fgSky(k < 1.0 ? normalize(vec3(min(r.x, -0.15), r.yz)) : r, rough * 7.0), o) : w;
}
float fgD(float nh, float r) { float a = r * r, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
float fgV(float nv, float nl, float r) { float k = (r + 1.0) * (r + 1.0) / 8.0; return 0.25 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k)); }
// a surface of the engine: alb matt colour, f0 mirror colour, clear: how much of the mirror image gets here, sun: how much of the sun
vec3 fgShade(vec3 p, vec3 n, vec3 v, vec3 alb, vec3 f0, float rough, float open, float wall, float clear, float sun, FgLight L) {
  float nv = max(dot(n, v), 0.02), nl = dot(n, L.sun); vec3 c = alb * fgMatt(p, n, L, open, wall), r = reflect(-v, n), F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0); if (clear > 0.0) c += F * fgSee(p, r, rough, 0.0, fgTurn(r.x, rough), L) * clear;
  if (nl > 0.0 && sun > 0.0) { vec3 h = normalize(v + L.sun); float vh = max(dot(v, h), 0.0); vec3 Fs = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0); c += ((1.0 - Fs) * alb / 3.14159 + min(fgD(max(dot(n, h), 0.0), max(rough, 0.05)) * fgV(nv, nl, rough), 40.0) * Fs) * L.sunCol * nl * sun; }
  return c;
}

// ---- the blades
// average, over a shutter that is open while the fan turns by w pitches, of the number of whole numbers below x: its difference over a stretch of a(t) is the share of the time in which a blade is met there
float fgG(float y) { float n = floor(y); return n * y - 0.5 * n * (n + 1.0); }
float fgSeen(float x, float w) { return (fgG(x + 0.5 * w) - fgG(x - 0.5 * w)) / w; }
// what lies in the direction d from a point of a blade: x: the open way to the inlet, y: the casing beside the tips, the rest is the neighbour, met at the share z of its axial chord. a0: angle of the
// camber surface at p, soft: how far a neighbour's edge is blurred (pitches), n: steps
vec3 fgWay(vec3 p, vec3 d, float u, float a0, float soft, int n) {
  float dx = abs(d.x) < 1e-3 ? (d.x < 0.0 ? -1e-3 : 1e-3) : d.x, aa = max(dot(d.yz, d.yz), 1e-5), b = dot(p.yz, d.yz), tc = (-b + sqrt(max(b * b - aa * (dot(p.yz, p.yz) - FG_R1 * FG_R1), 0.0))) / aa, T = 0.0, m = 0.0, tp = 0.0, vp = 0.0, zv = 1.0; vec4 e = fgEdge(u);
  for (int i = 0; i < 2; i++) { T = clamp(((dx < 0.0 ? e.x : e.x + e.y) - p.x) / dx, 0.0, 4.0); e = fgEdge(fgU(length(p.yz + d.yz * min(T, tc)))); } float wall = fgStep(1.0 - soft, 1.0 + soft, T / max(tc, 1e-3)); T = min(T, tc);
  for (int i = 1; i <= n; i++) { float s = T * float(i) / float(n); vec2 z = p.yz + d.yz * s; float r = length(z), uu = fgU(r); vec4 g = fgEdge(uu); float v = (p.x + d.x * s - g.x) / g.y; vec4 q = fgForm(uu, v, 0.0); float k = abs((atan(p.y * z.y - p.z * z.x, dot(p.yz, z)) + a0 - q.x) / FG_P) + q.w / FG_P; k *= fgStep(-0.10 - 0.4 * soft, 0.0, v);   // (ahead of the leading edges nothing is in the way)
    if (k > m && m <= 1.0) zv = k > 1.0 ? mix(vp, v, clamp((1.0 - m) / (k - m), 0.0, 1.0)) : v; m = max(m, k); vp = v; }
  float th = clamp(-b / aa, 0.0, T), gh = length(p.yz + d.yz * th) - fgHub(p.x + d.x * th), free = fgStep(1.0 + soft, 1.0 - soft, m) * fgStep(-0.10 * soft - 0.004, 0.10 * soft, gh); return vec3(free * (d.x < 0.0 ? 1.0 - wall : 0.0), free * wall, clamp(zv, 0.0, 1.0));
}
// what the gloss of a blade sees in the direction r
vec3 fgGlint(vec3 p, vec3 r, float u, float a0, float rough, float still, float ext, float svN, vec3 E, FgLight L) {
  vec3 w = fgWay(p, r, u, a0, (rough > 0.25 ? 0.62 : 0.05 + 0.8 * rough) + 0.2 * (1.0 - still) + 5.0 * ext / (length(p.yz) * FG_P), 4); vec3 c = E * ((rough > 0.25 ? 0.05 : 0.055) + 0.14 * fgStep(rough > 0.25 ? 3.4 : 1.7, 0.6, w.z / max(svN, 0.02))) * (1.0 - w.x - w.y); if (w.y > 0.0) { float aa = max(dot(r.yz, r.yz), 1e-5), b = dot(p.yz, r.yz); c += w.y * fgWallAt(p + r * (-b + sqrt(max(b * b - aa * (dot(p.yz, p.yz) - FG_R1 * FG_R1), 0.0))) / aa, (rough > 0.25 ? 0.8 : 0.3) * rough + 3.0 * ext, L); } if (w.x > 0.0) c += w.x * fgSee(p, r, rough, ext, 1.0, L) * mix(0.12, 1.0, fgPast(p, r, 0.01 + 0.3 * rough)); return c;
}
// one point of a blade; ext: how much of the way (m) it stands for. face: 1 the one seen from the front, -1 the other; v: share of the axial chord; strip: share of bare metal; nose: -1 .. 1 across the round leading edge (else 2); id: number of the blade; still: 0 smeared .. 1 sharp
vec3 fgBlade(vec3 p, vec3 d, vec4 fm, float u, float v, float sv, float strip, float face, float nose, float id, float still, float ext, FgLight L, bool lit) {
  float r = max(length(p.yz), 0.1); vec2 q = p.yz / r; vec4 g = fgAngles(u);
  float sb = mix(g.x, g.y, v), cb = sqrt(max(1.0 - sb * sb, 0.01)), c1 = 2.0 * (asin(clamp(g.x, -1.0, 1.0)) - asin(clamp(sb, -1.0, 1.0))) / g.w - 1.0, sl = -2.1 * g.z * sign(c1) * pow(abs(c1), 1.1), ta = sb / cb / r;   // (sl: slope of the skin against the camber line, forward of the thickest place it looks forward, most of all where the metal runs into the round nose)
  vec3 n = normalize(vec3(-ta, fm.y, -1.0 / r)) * face; sl += 0.42 * exp(-4.5 * v / max(sv, 0.02)); if (nose > 1.5) n = normalize(n + sl * vec3(-cb, 0.0, sb));   // (aft, outward, + angle)
  if (nose < 1.5) { vec3 e = vec3(-cb, 0.0, sb); n = normalize(n * nose + e * sqrt(max(1.0 - nose * nose, 0.0))); }
  n = vec3(n.x, n.y * q.x - n.z * q.y, n.y * q.y + n.z * q.x); vec4 o = fgForm(u, v, 1.0); vec2 ol = face > 0.0 ? o.xy : o.zw;
  float h1 = fgHash(id), h2 = fgHash(id + 31.0), q1 = v / max(sv, 0.02), wear = still * (fgNoise(vec2(u * 26.0 + id * 9.0, v * 60.0)) - 0.5), rub = still * (fgNoise(vec2(u * 9.0 + id * 5.0, v * 900.0)) - 0.5);
  // the metal: lightest on its nose, which dust keeps polished, a third darker at its rear edge [ph]; stains, and on every third blade a scratch
  float met = nose < 1.5 ? 1.55 : 0.70 + 0.34 * fgStep(1.0, 0.1, q1) + 0.45 * mix(0.13, exp(-11.0 * q1), still); if (still > 0.0) { met *= 1.0 + still * 0.34 * (fgNoise(vec2(u * 7.0 + id * 3.0, q1 * 1.7 + id)) - 0.5); for (int i = 0; i < 2; i++) { float h = fgHash(id * 5.0 + float(i) * 17.0), u0 = 0.35 + 0.6 * fgHash(id + float(i) * 11.0 + 3.0), l = abs(u - u0) * mix(22.0, 60.0, fgHash(h * 37.0)); if (h > 0.76 && l < 1.0) met *= 1.0 + still * 0.8 * (1.0 - l * l) * fgStep(0.024, 0.006, abs(q1 - 0.15 - 0.7 * fgHash(h * 91.0) - (u - u0) * (18.0 * fgHash(h * 53.0) - 9.0))); } }
  vec3 alb = mix(vec3(0.0500, 0.0510, 0.0535) * (1.0 + 0.25 * still * (h1 - 0.5)), vec3(0.19, 0.183, 0.172) * met, strip), f0 = mix(vec3(0.075), vec3(0.57, 0.549, 0.517) * min(met * (1.0 + 0.22 * fgStep(0.45, 0.85, u) + still * 0.10 * (h2 - 0.5) + 0.30 * wear + 0.24 * rub), 1.6), strip); float rough = mix(0.17 + 0.05 * still * h2 + 0.06 * wear, 0.34 + 0.05 * wear, strip);
  float a0 = fm.x, sun = 0.0, nv = max(-dot(n, d), 0.02); if (lit && dot(n, L.sun) > 0.0) { float t = (p.x - FG_TS) / max(-L.sun.x, 0.05); sun = fgOut(p, L.sun, L.lean, 0.004 + 0.0047 * t + ext * length(L.sun.yz) / max(-L.sun.x, 0.1)); if (sun > 0.0) sun *= fgPast(p, L.sun, 0.004 + ext) * fgWay(p, L.sun, u, a0, 0.02 + ext / (r * FG_P), 3).x; }
  vec3 c = fgShade(p, n, -d, alb, f0, rough, ol.x, ol.y * 0.9 / max(1.0 - abs(n.x), 0.15), 0.0, sun, L), E = 0.40 * L.front[0] + 0.15 * (L.front[1] + L.front[2] + L.front[3] + L.front[4]), F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0), rr = reflect(d, n);
  c += F * fgGlint(p, normalize(rr + vec3(-0.09 * strip, 0.0, 0.0)), u, a0, rough, still, ext, sv, E, L);   // (the metal is brushed, its gloss wide and mostly from the front)
  return c + E * 0.045 * (1.0 - strip) * (1.15 - 0.85 * v) * mix(0.75, 1.25, u);   // (the last term: light that wanders between the glossy faces, more of it near the mouth of the gap; 0.010 left the gaps at 3 to 5 % of the strips in the film, photographs show up to 40 [ph, inf])
}
// behind the blades: platforms, the dark inlet of the core with its vanes, the ring between core and bypass, the guide vanes far in the bypass duct, now and then the light at its end
vec3 fgBehind(vec3 p, vec3 d, float pix, FgLight L) {
  vec3 E = 2.5 * (0.30 * L.front[0] + 0.12 * (L.front[1] + L.front[2] + L.front[3] + L.front[4])); float dx = max(d.x, 0.05), t = (2.02 - p.x) / dx; vec2 q = p.yz + d.yz * t; float r = length(q), a = atan(q.y, q.x), px = pix / max(r, 0.2); vec3 c = vec3(0.0);
  if (r < 0.66) return E * 0.005; if (r < 0.965) { float k = 94.0 / FG_TAU, x = fract(a * k + 0.9 * (r - 0.66)), e = min(px * k + 0.02, 0.5); float vane = fgStep(0.0, e, x) * fgStep(0.62 + e, 0.62 - e, x); vane = mix(vane, 0.55, fgStep(0.25, 0.6, px * k)); c = E * mix(0.006, 0.055 * (0.35 + 0.65 * x), vane) * fgStep(0.62, 0.95, r); return c; }
  if (r < 1.0) return E * 0.055 * (0.6 + 0.4 * fgStep(0.965, 0.98, r));
  t = (2.75 - p.x) / dx; q = p.yz + d.yz * t; r = length(q); a = atan(q.y, q.x); if (r < 1.0) return E * 0.006; if (r > 1.61) return E * 0.004; float k = 58.0 / FG_TAU, x = fract(a * k), e = min(pix / r * k + 0.02, 0.5), vane = fgStep(0.0, e, x) * fgStep(0.72 + e, 0.72 - e, x);
  c = E * mix(0.003, 0.035 * (0.4 + 0.6 * x), vane) * mix(1.0, 0.5, fgStep(1.1, 1.6, r));
  vec2 z = p.yz + d.yz * ((3.7 - p.x) / dx), y = p.yz + d.yz * ((5.1 - p.x) / dx); float tn = (d.z * q.x - d.y * q.y) / max(r, 0.1) / dx, see = clamp(1.0 - abs(tn + 0.11) * 9.0, 0.0, 1.0) * fgStep(1.18, 1.26, length(z)) * fgStep(1.60, 1.56, length(y)) * fgStep(1.17, 1.22, length(y)); if (see > 0.0) c = mix(c, 0.75 * fgSky(d, 1.0), see * (1.0 - vane) * 0.9); return c;
}
// the strip of the casing the tips run in, lit through the inlet, darker between the blades
vec3 fgStrip(vec3 p, vec3 d, FgLight L, float shade) { float r = length(p.yz); vec3 n = vec3(0.0, -p.yz / r); vec3 alb = vec3(0.250, 0.247, 0.240) * (1.0 - 0.10 * fgStep(0.012, 0.0, abs(p.x - 1.30)) - 0.06 * fgNoise(vec2(atan(p.z, p.y) * 40.0, p.x * 60.0))); float t = (p.x - FG_TS) / max(-L.sun.x, 0.05); return fgShade(p, n, -d, alb, vec3(0.04), 0.6, shade, 0.8 * shade, 0.6 * shade, fgOut(p + n * 0.004, L.sun, L.lean, 0.004 + 0.0047 * t) * fgPast(p, L.sun, 0.012) * shade, L); }
// the ray p + d t between the blades: its place in the table (u, v), the strip's share there, and the angle of the ray against the camber surface there
vec4 fgMeet(vec3 p, vec3 d, float th, float t, out float u, out float v, out float sv, out float a) {
  vec2 z = p.yz + d.yz * t; u = fgU(length(z)); vec4 e = fgEdge(u); v = clamp((p.x + d.x * t - e.x) / e.y, 0.0, 1.0); sv = e.z; vec4 f = fgForm(u, v, 0.0); a = th + atan(p.y * z.y - p.z * z.x, dot(p.yz, z)) - f.x; return f;
}
/** p: where the line of sight enters the shell of the leading edges, d: its direction (away from the eye); ang: angle of the fan, smear: how far it turns while the shutter is open (rad); px: size of a pixel there (m) */
vec3 fgBlades(vec3 p, vec3 d, float ang, float smear, float px, FgLight L) {
  float r0 = length(p.yz), th = atan(p.z, p.y); if (r0 > FG_R1) return fgStrip(vec3(p.x, p.yz), d, L, 0.55);
  float w = max(smear, px / r0) / FG_P, still = 1.0 - fgStep(0.15, 0.8, smear / FG_P), dx = max(d.x, 0.08), T, u = fgU(r0); vec4 e = fgEdge(u); bool lit = L.sunCol.x + L.sunCol.y > 0.0; const int K = 12;
  // how far to go: to the trailing edge, or to the platforms, or to the casing
  T = (e.x + e.y - p.x) / dx; for (int i = 0; i < 3; i++) { vec4 g = fgEdge(fgU(length(p.yz + d.yz * T))); T = (g.x + g.y - p.x) / dx; } T = max(T, 0.0); float end = 0.0;   // 0 behind, 1 platform, 2 casing
  { float aa = dot(d.yz, d.yz), b = dot(p.yz, d.yz), c = r0 * r0 - FG_R1 * FG_R1, tc = aa > 1e-6 ? (-b + sqrt(max(b * b - aa * c, 0.0))) / aa : 1e3; if (tc < T) { T = tc; end = 2.0; } }
  { vec2 z = p.yz + d.yz * T; float g1 = length(z) - fgHub(p.x + d.x * T); if (g1 < 0.0) { float a = 0.0, b = T, ga = r0 - fgHub(p.x), gb = g1; if (ga <= 0.0) b = 0.0; else for (int i = 0; i < 4; i++) { float m = a + (b - a) * clamp(ga / (ga - gb), 0.05, 0.95), gm = length(p.yz + d.yz * m) - fgHub(p.x + d.x * m); if (gm > 0.0) { a = m; ga = gm; } else { b = m; gb = gm; } } T = b; end = 1.0; } }
  vec4 fm = fgForm(u, 0.0, 0.0); float x = (th - fm.x - ang) / FG_P, base = floor(x), h = e.w / r0 / FG_P, lo, hi; x -= base; vec3 col = vec3(0.0); float cov = 0.0;
  // the round nose
  lo = x - h; hi = x + h; { float s0 = fgSeen(lo, w), s1 = fgSeen(hi, w), g = s1 - s0; if (g > 0.001) { float n = clamp(floor(x + 0.5), hi - 2.0, lo + 2.0), at = w < 1.0 ? clamp((n - x) / h, -1.0, 1.0) : 0.0, id = mod(n - base, FG_N); at = clamp(at, -1.0, 1.0) * max(1.0 - 0.5 * w / h, 0.0); float dw = 0.55 * min(0.5 * w / h, 1.0), ex = 0.3 * min(w, 1.0) * FG_P * r0; col += 0.5 * g * (fgBlade(p, d, fm, u, 0.0, e.z, 1.0, 1.0, at + dw, id, still, ex, L, lit) + fgBlade(p, d, fm, u, 0.0, e.z, 1.0, 1.0, at - dw, id, still, ex, L, lit));   // (two looks across the part of it that one pixel or the smear covers: its highlight is narrower than a pixel)
    cov += g; } }
  // and on through the gap
  float vp = 0.0, xp = x, tp = 0.0;
  for (int k = 1; k <= K; k++) {
    if (hi - lo >= 1.0 || cov > 0.998) break; float q = float(k) / float(K), t = T * q * (0.45 + 0.55 * q), un, vn, svn, an; vec4 fn = fgMeet(p, d, th, t, un, vn, svn, an); float xn = (an - ang) / FG_P - base, hn = fn.w / FG_P;
    for (int j = 0; j < 2; j++) {   // new angles above: the face seen from the front; below: the other one
      float A, B, face; if (j == 0) { if (xn + hn <= hi) continue; A = hi; B = min(xn + hn, lo + 1.0); hi = B; face = 1.0; } else { if (xn - hn >= lo) continue; A = max(xn - hn, hi - 1.0); B = lo; lo = A; face = -1.0; }
      float g = fgSeen(B, w) - fgSeen(A, w); if (g < 0.001) continue; float n = floor((A + B) * 0.5 + 0.5), a = A, b = B; if (w < 1.0) { a = max(A, n - 0.5 * w); b = min(B, n + 0.5 * w); if (a >= b) { a = A; b = B; } }
      float den = xn - xp, fa = abs(den) > 1e-5 ? clamp((a - face * hn - xp) / den, 0.0, 1.0) : 0.5, fb = abs(den) > 1e-5 ? clamp((b - face * hn - xp) / den, 0.0, 1.0) : 0.5, fc = 0.5 * (fa + fb), dv = max(abs((vn - vp) * (fb - fa)), 0.0025);
      float tt = mix(tp, t, fc), uu, vv, ss, aa; vec4 ff = fgMeet(p, d, th, tt, uu, vv, ss, aa);   // (a(t) is not quite straight between two steps: one more look, one correction)
      if (w < 0.2 && abs(den) > 1e-5) for (int i = 0; i < 2; i++) { tt = clamp(tt + (0.5 * (a + b) - face * ff.w / FG_P - ((aa - ang) / FG_P - base)) * (t - tp) / den, tp, t); ff = fgMeet(p, d, th, tt, uu, vv, ss, aa); }
      col += g * fgBlade(p + d * tt, d, ff, uu, vv, ss, clamp((ss - vv) / dv + 0.5, 0.0, 1.0), face, 2.0, mod(n - base, FG_N), still, 1.8 * abs(fb - fa) * (t - tp), L, lit); cov += g;
    }
    vp = vn; xp = xn; tp = t;
  }
  cov = min(cov, 1.0); if (cov < 0.998) { vec3 z = p + d * T, b;
    if (end > 1.5) b = fgStrip(z, d, L, 0.45); else if (end > 0.5) { float r = length(z.yz); vec3 n = normalize(vec3(-${glf(HUB.slope)}, z.yz / r)); float s = (z.x - ${glf(HUB.ring[2][0])}) / 0.42; float k = fgU(r), q = (z.x - e.x) / e.y; vec4 f = fgForm(k, q, 0.0); float a = (atan(z.z, z.y) - f.x - ang) / FG_P; a = (floor(a + 0.5) - a) * FG_P * r - f.w * r; float seal = still * fgStep(-0.002 - px, 0.001, a) * fgStep(0.008 + px, 0.006, a) * fgStep(0.75, 0.45, q);   // (a: how far beside the blade; the line of ochre sealant along its root)
      b = fgShade(z, n, -d, mix(vec3(0.030, 0.028, 0.026), vec3(0.42, 0.25, 0.08), seal), vec3(0.05), 0.22, max(mix(0.35, 0.03, clamp(s, 0.0, 1.0)), 0.7 * seal), 0.0, mix(0.6, 0.0, clamp(s * 1.4, 0.0, 1.0)), 0.0, L); } else b = fgBehind(z, d, px, L); col += b * (1.0 - cov); }
  return col;
}

// ---- spinner, ring and casing. n: normal of the skin, engine frame; px: size of a pixel there (m)
// share of the time in which the comma covers the angle th at the share q of the radius: between two angles that the table gives for q, turned by smear; aa: size of a pixel (share of the radius)
float fgComma(float q, float th, float smear, float aa) {
  if (q > ${glf(WHITE.qMax)} + aa) return 0.0; float c = 0.0; for (int i = 0; i < 3; i++) { float q1 = abs(q + (float(i) - 1.0) * 0.4 * aa); if (q1 > ${glf(WHITE.qMax)}) continue;   // (three looks across the pixel: most of its outline runs round the spinner)
    vec2 T = textureLod(uFanForm, vec2((pow(q1 / ${glf(WHITE.qMax)}, 0.6667) * (FG_NU - 1.0) + 0.5) / FG_NU, (2.0 * FG_NV + 5.0) / FG_H), 0.0).xy; T.x = max(T.x, ${glf(WHITE.cut[0])} + ${glf(WHITE.cut[1])} * q1); float h = min(0.5 * (T.y - T.x), 0.5 * FG_TAU), s = max(smear, aa / max(q1, 0.02)); if (h <= 0.0) continue;
    vec2 x = vec2(th - 0.5 * (T.x + T.y)) + vec2(0.5, -0.5) * s, k = floor(x / FG_TAU + 0.5), I = k * 2.0 * h + clamp(x - k * FG_TAU, -h, h); c += clamp((I.x - I.y) / s, 0.0, 1.0) / 3.0; } return c;
}
vec3 fgSpinner(vec3 p, vec3 n, vec3 d, float ang, float smear, float px, float sun, FgLight L) {
  float r = length(p.yz), th = atan(p.z, p.y) - ang, q = r / ${glf(HUB.edge[1])}, still = 1.0 - fgStep(0.15, 0.8, smear / FG_P), k = 1.0; vec3 alb = vec3(0.034, 0.034, 0.035), f0 = vec3(0.085); float rough = 0.42;   // (satin paint)
  if (p.x < ${glf(HUB.edge[0])}) { alb *= 1.0 + 0.5 * still * (fgNoise(vec2(cos(th), sin(th)) * q * 6.0 + 60.0) - 0.5); float c = fgComma(q, th, smear, px * 1.2 / ${glf(HUB.edge[1])}); alb = mix(alb, vec3(0.80, 0.80, 0.78), c); rough = mix(rough, 0.45, c);
    // the bolts at its edge, three between every two blades, the middle one a longer stud with a bright end; smeared they are a faint band
    float e = (${glf(HUB.edge[0])} - p.x) * 1.164, hs = fgStep(1.2, 0.3, smear * r / ${glf(HUB.head)}), s = max(smear, px / r); if (e < 0.046) { vec3 out_ = vec3(0.0, p.yz / r), side = vec3(0.0, -out_.z, out_.y), ahead = normalize(vec3(-1.0, -0.595 * out_.yz));
      for (int i = -1; i <= 1; i++) { float l = i == 0 ? ${glf(HUB.head * 0.80)} : ${glf(HUB.head * 0.48)}, w = ${glf(HUB.head / 2)}, y = (e - l - 0.001) / l, a = th - 0.5 * FG_P - float(i) * ${glf(HUB.group * Math.PI / 180)}, u = (a - floor(a / FG_P + 0.5) * FG_P) * r / w, b[3]; vec2 x = vec2(a) + vec2(0.5, -0.5) * s, m = floor(x / FG_P + 0.5);
        for (int j = 0; j < 3; j++) { float y1 = j == 0 ? y / 1.28 : j == 1 ? y : (e - 0.0105) / 0.0055, h = (j == 0 ? 1.28 * w : j == 1 ? w : 0.0055) * sqrt(max(1.0 - y1 * y1, 0.0)) / r; vec2 I = m * 2.0 * h + clamp(x - m * FG_P, -h, h); b[j] = clamp((I.x - I.y) / s, 0.0, 1.0); }   // (shadow round the head, head, end of the stud)
        alb *= 1.0 - 0.6 * b[0]; alb = mix(alb, vec3(0.030), b[1]); f0 = mix(f0, vec3(0.28, 0.275, 0.265) * mix(0.35, 1.0, hs), b[1]); rough = mix(rough, 0.30, b[1]); n = normalize(n + b[1] * hs * 0.95 * (u * side + y * ahead)); if (i == 0) { alb = mix(alb, vec3(0.30), b[2]); f0 = mix(f0, vec3(0.55), b[2] * hs); } } } }
  else { alb = vec3(0.13, 0.128, 0.125); f0 = vec3(0.20, 0.195, 0.19); rough = 0.36; if (n.x < -0.9) k = mix(0.12, 0.45, fgStep(0.0050, 0.0012, px));   // (the ring in front of the blades: grey, satin; its front edge, which looks straight ahead and is bright, is narrower than a pixel from afar)
    else { float x = th / FG_P - 1.6 * (p.x - ${glf(HUB.ring[0][0])}); k = 1.0 + still * (0.34 * cos(FG_TAU * (x - 0.5)) + 0.5 * (fgNoise(vec2(x * 7.0 + 90.0, p.x * 25.0)) - 0.5)); } }   // (dull beside each blade's root, lighter between them)
  // a broad soft sheen: on three photographs the black is 1.6 to 2 times as light at 0.6 of the radius as at 0.9 (there the hub and the blades take the light), and on the side of the sky than on the other
  float g = p.x < ${glf(HUB.edge[0])} ? mix(1.45, 0.62, fgStep(0.35, 1.0, q)) : 1.0, open = p.x < ${glf(HUB.edge[0])} ? 1.0 : 0.8; return k * fgShade(p, n, -d, alb, f0, rough, open * mix(g, 1.0, clamp(alb.x * 1.25, 0.0, 1.0)), 0.9 * mix(g, 1.0, clamp(alb.x * 1.25, 0.0, 1.0)), g, sun * fgOut(p + n * 0.003, L.sun, L.lean, 0.006), L);
}
// the wall of the inlet. part: 0 lining, 1 ring with screws, 2 strip; st: station for the pattern (an inlet that leans is drawn out of true)
vec3 fgCase(vec3 p, vec3 n, vec3 d, float part, float st, float px, FgLight L) {
  float r = length(p.yz), a = atan(p.z, p.y); if (part > 1.5) return fgStrip(p, d, L, 0.85); float sun = fgOut(p + n * 0.004, L.sun, L.lean, 0.004 + 0.0047 * p.x / max(-L.sun.x, 0.05)) * fgPast(p, L.sun, 0.012); vec3 alb, f0 = vec3(0.04); float rough = 0.5, open = 1.0, ps = px / max(abs(dot(n, d)), 0.1);   // (ps: size of a pixel along the wall, which is seen at a flat angle)
  if (part > 0.5) { alb = vec3(0.118, 0.113, 0.107); rough = 0.42; float k = FG_TAU / ${glf(CASE.screws)}; for (int i = 0; i < 2; i++) { vec2 q = vec2((fract(a / k + (i == 0 ? 0.25 : 0.62)) - 0.5) * k * r, st - (i == 0 ? ${glf(CASE.rows[0])} : ${glf(CASE.rows[1])})); vec2 g = vec2(max(0.0115, px), max(0.0115, ps)); float b = fgStep(1.0 + px / 0.0115, 1.0 - px / 0.0115, length(q / g)) * 0.0115 * 0.0115 / (g.x * g.y); alb = mix(alb, vec3(0.22, 0.16, 0.08), b); f0 = mix(f0, vec3(0.35, 0.27, 0.16), b); } open = fgStep(0.0, 0.02, st - ${glf(CASE.ring[0][0])}) * 0.6 + 0.4; }
  else {   // acoustic panels between lighter borders: one round behind the riveted seam of the lip, one before the dark ring, three splices along
    alb = vec3(0.445, 0.436, 0.418); float g = max(px, 0.0012), gs = max(ps, 0.0012), b = max(fgStep(0.478 + gs, 0.478 - gs, st), fgStep(0.850 - gs, 0.850 + gs, st)), l = 0.0; for (int i = 0; i < 3; i++) { float c = 1.36 + float(i) * FG_TAU / 3.0, x = abs(sin(a - c)) * r, h = step(0.0, cos(a - c)); b = max(b, fgStep(0.034 + g, 0.034 - g, x) * h); l = max(l, fgStep(0.0015 + g, 0.0, abs(x - 0.034)) * h * min(1.0, 0.0022 / g)); }
    l = max(l, fgStep(0.0015 + gs, 0.0, min(abs(st - 0.478), abs(st - 0.850))) * min(1.0, 0.0022 / gs)); float k = FG_TAU / 48.0; l = max(l, 0.35 * (1.0 - b) * max(fgStep(0.001 + g, 0.0, abs(fract(a / k) - 0.5) * k * r) * min(1.0, 0.0015 / g), fgStep(0.001 + gs, 0.0, abs(fract(st * 7.0) - 0.5) / 7.0) * min(1.0, 0.0015 / gs)));
    float q = FG_TAU / 204.0; vec2 v = vec2(0.0042 + g, 0.0042 + gs); l = max(l, 0.9 * fgStep(1.0, 0.0042 / v.x * 0.6, length(vec2((fract(a / q) - 0.5) * q * r, st - 0.436) / v)) * min(1.0, 2.6 * 0.0042 * 0.0042 / (v.x * v.y))); l = max(l, fgStep(0.002 + gs, 0.0, abs(st - 0.4235)) * min(1.0, 0.004 / gs));
    alb *= mix(0.92, 1.05, b) * mix(1.06, 0.84, fgStep(0.45, 0.89, st)) * (1.0 - 0.72 * l); alb *= 1.0 - 0.10 * (fgNoise(vec2(a * 9.0, st * 5.0)) - 0.5) - 0.10 * fgStep(0.65, 0.89, st) * fgNoise(vec2(a * 30.0, 3.0)); }
  return fgShade(p, n, -d, alb, f0, rough, open, 1.1, 1.0, sun, L);
}
// how much of what lies in the direction d is seen from the point p of the lip: all of it from its outer side; from its inner side the opposite lip and the wall are in the way of what goes aft (k: share that
// does not, fgTurn) or too far across (soft: m; a ray that leaves the inlet plane beside p has nothing in its way)
float fgLipOut(vec3 p, vec3 n, vec3 d, float lean, float soft, float k) {
  float outer = fgStep(-0.10, 0.02, dot(n.yz, p.yz) / max(length(p.yz), 0.1)), t = -(p.x - lean * p.y) / min(d.x - lean * d.y, -0.05), tc = -dot(p.yz, d.yz) / max(dot(d.yz, d.yz), 1e-5); vec2 q = p.yz + d.yz * t; return max(outer, k * (t < tc ? 1.0 : 1.0 - fgStep(0.0, 0.25, t) * (1.0 - fgStep(soft, -soft, length(q) - FG_LIP))));
}
// what the joints of the lip leave of its light: on either side a seam across it with two staggered rows of rivets along each edge (12 and 2 deg above the axis on Commons 57762173), rivets where it meets the paint
float fgSeams(vec3 p, float st, bool outer, float px) {
  float r = length(p.yz), a = atan(p.z, p.y), x = (a > 0.0 ? a - 1.36 : a + 1.535) * r, l = 0.41 * sqrt(max(st + 0.003, 0.0)) + 0.5 * st, k = 0.0, w = 0.0035 + px, m = 0.7 * min(1.0, 2.6 * 0.0035 * 0.0035 / (w * w)); if (abs(x) < 0.05) {
    k = 0.75 * fgStep(0.0008 + px, 0.0, abs(x)) * min(1.0, 0.0015 / max(px, 0.0008)); for (int i = 0; i < 2; i++) k = max(k, m * fgStep(w, 0.2 * w, length(vec2(abs(x) - (i == 0 ? 0.013 : 0.030), (fract(l / 0.054 + (i == 0 ? 0.0 : 0.5)) - 0.5) * 0.054)))); }
  if (outer && abs(st - 0.380) < 0.02) { float q = FG_TAU / 236.0; k = max(k, m * fgStep(w, 0.2 * w, length(vec2((fract(a / q) - 0.5) * q * r, st - 0.380)))); } return 1.0 - k;
}
// the lip of satin aluminium: sky and ground in front of the engine, the inside of the inlet where the mirrored ray meets it. L.sunCol here: the sun at p itself, not at the mouth of the inlet; st: station of its outline (an inlet that leans)
vec3 fgLip(vec3 p, vec3 n, vec3 d, float st, float px, FgLight L) {
  const vec3 f0 = vec3(0.72, 0.72, 0.725); const float rough = 0.34; vec3 r = reflect(d, n), F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - max(-dot(d, n), 0.02), 5.0);
  float a = max(dot(r.yz, r.yz), 1e-5), b = dot(p.yz, r.yz), t = clamp((-b + sqrt(max(b * b - a * (dot(p.yz, p.yz) - 2.62), 0.0))) / a, 0.0, 9.0), o = fgLipOut(p, n, r, L.lean, 0.02 + 0.85 * rough * min(t, 2.5), fgTurn(r.x - L.lean * r.y, rough)); vec3 h = p + r * t, c = vec3(0.0);
  if (o < 0.999) c = fgWallAt(vec3(max(h.x, 0.8), h.yz), 0.4, L) * mix(1.30, 0.62, fgStep(-0.2, 0.9, r.x)); if (o > 0.001) c = mix(c, fgSky(dot(n.yz, p.yz) < 0.0 ? normalize(vec3(min(r.x, -0.15), r.yz)) : r, rough * 7.0) * mix(1.0, 0.12 + 0.88 * min(2.0 * L.sunCol.x, 1.0), fgStep(0.75, 0.97, dot(r, L.sun))), o);
  c = c * F + 0.18 * fgMatt(p, n, L, 1.0, 1.0);   // (a wide gloss sees more than the dark fan where the mirrored ray meets it, and brushed metal scatters some light; what hides the sun from the lip hides the glare round it too: against the sun behind the body the last pixel of the lip was a row of yellow blocks)
  float nl = dot(n, L.sun); if (nl > 0.0 && L.sunCol.x > 0.0) { vec3 q = normalize(L.sun - d); c += min(fgD(max(dot(n, q), 0.0), rough) * fgV(max(-dot(n, d), 0.02), nl, rough), 40.0) * f0 * L.sunCol * nl * fgLipOut(p, n, L.sun, L.lean, 0.03, fgStep(0.0, -0.04, L.sun.x - L.lean * L.sun.y)) * fgStep(0.0, clamp(px * 9.0, 0.02, 0.4), -dot(n, d)); } return c * fgSeams(p, st, dot(n.yz, p.yz) > 0.0, px);
}
`;
