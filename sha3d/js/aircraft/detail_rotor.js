// The wheels and fans drawn anew (program 'rotor'; geometry: rig.js rotorMesh; method: docs/phase4/moving_parts.md "How turning things are drawn"). Taken over from
// js/shaders/aircraft_real.js ROTOR_VS / ROTOR_FS with: tyres that are pressed flat by the weight on them, the slotted hub of the 777's main wheels, the comma on the
// spinner as on photographs, worn tread. aExtra.y: number of fan blades; wheels: -1 main wheel, -2 nose wheel of the 777 (a plain dish), 0 other wheels.
import '../shaders/objects.js'; import { N_GROUP, HUB } from './rig.js'; import { WHEEL_DIRT } from './gear_dirt.js';
export const ROTOR_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
uniform mat4 uModel; uniform mat4 uPrevModel; uniform vec4 uGroup[${N_GROUP * 3}]; uniform vec4 uSpin[${N_GROUP}]; // uSpin: angle, angle during the exposure, shown, how far a tyre is pressed flat
centroid out vec3 vWP; centroid out vec3 vN; out vec2 vA; out vec2 vP; flat out vec4 vK; flat out mat3 vM;
void main(){
  int g = int(aExtra.x + 0.5); vec4 S = uSpin[g]; float kind = aCol.z, mir = 1.0 - 2.0 * aExtra.z; bool fast = S.y * aExtra.y > 0.628; vec3 p = aPos, n = aNrm;
  if (kind > 3.5 && kind < 4.5) { float c = cos(S.x), s = sin(S.x) * mir; vec2 q = vec2(aCol.x, aCol.y * mir) * aCol.w; p.yz += vec2(c * q.x - s * q.y, s * q.x + c * q.y) - q; n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z); }
  vec4 a = uGroup[g * 3], b = uGroup[g * 3 + 1], d = uGroup[g * 3 + 2]; mat3 R = transpose(mat3(a.xyz, b.xyz, d.xyz));
  // a loaded tyre: what would be below the ground is pressed flat, the sidewalls next to it bulge (S.w: how far, model units)
  if (kind < 2.5 && S.w > 0.0) { vec2 u = normalize((vec3(0.0, 1.0, 0.0) * mat3(uModel) * R).xy), q = aCol.xy * aCol.w; float dp = -dot(q, u), lim = aCol.w - S.w; p.xy += u * max(dp - lim, 0.0); float s = smoothstep(0.45, 1.0, dp / aCol.w) * smoothstep(0.55, 0.8, dot(aCol.xy, aCol.xy)); p.z += sign(aUV.x) * smoothstep(0.35, 0.95, abs(aUV.x)) * S.w * 0.55 * s; }
  vec4 h = vec4(p, 1.0);
  p = vec3(dot(a, h), dot(b, h), dot(d, h)); if (S.z < 0.5 || (kind > 3.5 && kind < 4.5 && fast) || (kind > 4.5 && kind < 5.5 && !fast)) p = vec3(0.0);
  vec4 wp = uModel * vec4(p, 1.0); vWP = wp.xyz; vM = mat3(uModel) * R; vN = vM * n; vM[2] *= mir;   // (aExtra.z = 1: a fan that turns the other way, drawn as a mirror image: aCol.xy, the picture of the blades and vM are those of the mirror)
  vA = aUV; vP = aCol.xy; vK = vec4(kind, S.x, S.y, aExtra.y);
  vec4 pwp = uPrevModel * vec4(p, 1.0); emitClip(wp.xyz, pwp.xyz);
}`;

export const ROTOR_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
uniform float uGroundY; uniform sampler2D uFanMap; uniform float uDirt;
centroid in vec3 vWP; centroid in vec3 vN; in vec2 vA; in vec2 vP; flat in vec4 vK; flat in mat3 vM;
const float TAU = 6.2831853; const vec3 TITAN = vec3(0.30, 0.305, 0.315);   // (bare titanium blades, duller than a polished edge [inf])
float ring(float r, float a, float b, float aa) { return smoothstep(a - aa, a + aa, r) - smoothstep(b - aa, b + aa, r); }
// share of the exposure during which one of n equal marks (half angle h, one at angle 0) covers the angle th, when the marks turn by s meanwhile: exact
float marks(float th, float h, float n, float s) { float P = TAU / n; h = min(h, P * 0.5); vec2 x = vec2(th + s * 0.5, th - s * 0.5), k = floor(x / P + 0.5), I = k * 2.0 * h + clamp(x - k * P, -h, h); return (I.x - I.y) / s; }
// ... round marks of radius w (along the circle) x h (across), centred at c, seen at the radius r
float spots(float r, float th, float n, float c, float w, float h, float s) { float q = (r - c) / h; return abs(q) < 1.0 ? marks(th, w * sqrt(1.0 - q * q) / r, n, s) : 0.0; }
// what turns with the wheel, outer face: the openings and tie bolts of the hub (a main wheel of the 777 has a ring of long slots, its nose wheel is a plain dish, other wheels have round holes), the red slip mark across rim
// and tyre, the lettering of the sidewall -> (dark, bright, red, letters)
vec4 hub(float r, float th, float s, float aa, bool slots, bool plain) {
  s = max(s, 1.6 * aa / max(r, 0.05)); float l = 0.0; if (r > 0.65 && r < 0.72) { float t = fract(th * 2.0 / TAU + 0.12), d = s > 0.03 ? 0.42 : step(0.42, fract(t * 61.0)) * step(0.25, fract(t * 23.0 + 0.4)); l = d * marks(th, 0.38, 2.0, s) * ring(r, 0.665, 0.705, aa) * (1.0 - smoothstep(0.006, 0.02, aa)); }
  float dark; if (slots) { float c = clamp((r - 0.345) / 0.062, -1.0, 1.0); dark = marks(th, 0.021 * sqrt(max(1.0 - c * c * c * c, 0.0)) / max(r, 0.1), 20.0, s) * ring(r, 0.283, 0.407, aa); } else dark = plain ? 0.0 : spots(r, th, 9.0, 0.245, 0.052, 0.042, s);
  return vec4(dark, spots(r, th + 0.157, slots ? 20.0 : 18.0, slots ? 0.243 : 0.352, 0.0125, 0.0125, s) + spots(r, th, 6.0, 0.115, 0.012, 0.012, s), marks(th, 0.012 / max(r, 0.1), 1.0, s) * ring(r, 0.44, 0.52, aa), l);
}
// the white mark on the spinner: a thick comma that winds out from the middle
float swirl(float r, float th, float s, float aa) { float q = r / ${HUB.toFixed(3)}, w = 0.052 * smoothstep(0.04, 0.16, q) * (1.0 - 0.72 * smoothstep(0.24, 0.52, q)); return marks(th - 7.6 * pow(q, 0.82) - 0.4, w / max(r, 0.01), 1.0, max(s, 1.6 * aa / max(r, 0.01))) * ring(q, 0.055, 0.52, aa * 3.0); }
${WHEEL_DIRT}
void main(){
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
  int kind = int(vK.x + 0.5); float r = length(vP), th = atan(vP.y, vP.x) - vK.y, sm = vK.z, aa = max(length(vec2(dFdx(vP.x), dFdy(vP.x))), length(vec2(dFdx(vP.y), dFdy(vP.y)))) * 0.75 + 1e-4;
  bool main_ = vK.w < -0.5 && vK.w > -1.5, nose_ = vK.w < -1.5; vec3 alb = vec3(0.03); float rough = 0.8, metal = 0.0, ao = 1.0;
  if (kind <= 1) {
    if (r < 0.468) {
      vec4 h = kind == 0 ? hub(r, th, sm, aa, main_, nose_) : vec4(0.0);
      alb = kind == 0 ? vec3(0.50, 0.51, 0.52) : vec3(0.07, 0.068, 0.066); rough = 0.42; metal = 0.15; ao = kind == 0 ? mix(0.55, 1.0, smoothstep(0.33, 0.42, r)) : 0.45; if (r < 0.085) { alb *= 0.75; ao = 0.95; } else if (nose_ && kind == 0) alb *= 1.0 - 0.42 * ring(r, 0.115, 0.285, max(aa, 0.006));
      alb = mix(alb, vec3(0.008), h.x); ao *= 1.0 - 0.6 * h.x; alb = mix(alb, vec3(0.30), min(h.y, 1.0) * 0.8); alb = mix(alb, vec3(0.45, 0.02, 0.015), h.z);
      alb *= 1.0 - 0.45 * uDirt * (1.0 - smoothstep(0.15, 0.42, r)); alb *= 1.0 - 0.55 * ring(r, 0.452, 0.47, aa);
    } else {
      vec4 h = kind == 0 ? hub(r, th, sm, aa, main_, nose_) : vec4(0.0);
      alb = vec3(0.030, 0.029, 0.028) * (1.0 - 0.35 * (ring(r, 0.545, 0.553, aa) + ring(r, 0.625, 0.632, aa) + ring(r, 0.80, 0.806, aa))); alb = mix(alb, vec3(0.055, 0.050, 0.044), 0.6 * smoothstep(0.82, 0.96, r)); alb = mix(alb, vec3(0.45, 0.02, 0.015), h.z); alb += vec3(0.045) * h.w; if (kind == 1) ao = 0.7;
    }
    if (kind == 0 && vK.w < -0.5) alb = wheelDirt(r, th, sm, aa, main_, nose_, alb, rough, metal);
  } else if (kind == 2) {
    float a = abs(vA.x), w = max(fwidth(vA.x), 1e-4), gr = 0.0; gr = 2.0 - smoothstep(0.022, 0.022 + w, abs(a - 0.15)) - smoothstep(0.022, 0.022 + w, abs(a - 0.43));   // four grooves around the tread
    alb = mix(vec3(0.060, 0.056, 0.050), vec3(0.008), clamp(gr, 0.0, 1.0) * clamp(0.03 / w, 0.0, 1.0)); rough = 0.88; alb *= 1.0 + 0.55 * exp(-8.0 * sm) * (vnoise(vec2(vA.x * 7.0, th * 9.0)) * 0.6 + vnoise(vec2(vA.x * 23.0, th * 41.0)) * 0.4 - 0.5);
  } else if (kind == 3) {
    alb = mix(vec3(0.030, 0.031, 0.034), vec3(0.85), swirl(r, th, sm, aa)); rough = 0.3;
  } else if (kind == 4) {
    float u = clamp((vA.y - ${HUB.toFixed(3)}) / (1.0 - ${HUB.toFixed(3)}), 0.0, 1.0), e = max(fwidth(vA.x), 1e-4), le = 1.0 - smoothstep(-e, e, vA.x - (0.085 + 0.123 * u));
    bool ti = fract(vK.x) > 0.2; alb = mix(ti ? TITAN : vec3(0.140, 0.143, 0.150), vec3(0.66, 0.65, 0.63), ti ? le * 0.3 : le); metal = ti ? 0.6 : le * 0.85; rough = ti ? 0.40 : mix(0.36, 0.28, le); ao = mix(1.0, 0.35, smoothstep(0.0, 1.0, vA.x)) * mix(0.55, 1.0, smoothstep(0.0, 0.35, u));
  } else if (kind == 5) {
    float u = clamp((r - ${HUB.toFixed(3)}) / (1.0 - ${HUB.toFixed(3)}), 0.02, 0.98), m = vK.w / TAU, x = th * m, w = sm * m, f = fract(w), n = floor(w); vec3 q = vec3(0.0);   // (n whole spacings and the part f of one; the lower half of the map holds its mean over the angle)
    for (int k = 0; k < 14; k++) q += textureLod(uFanMap, vec2(x + (w - f) * 0.5 + f * ((float(k) + 0.5) / 14.0 - 0.5), u * 0.5), 0.0).rgb; q /= 14.0;
    if (n > 0.5) q = (textureLod(uFanMap, vec2(0.0, u * 0.5 + 0.5), 0.0).rgb * n + q * f) / w;
    float nt = clamp(q.r * 2.0 - 1.0, -0.95, 0.95); vec2 d = vP / max(r, 1e-4); N = normalize(vM * vec3(sqrt(1.0 - nt * nt), -nt * d.y, nt * d.x));
    vec3 A = normalize(vM[0]); if (dot(A, V) < 0.0) { A = -A; N = -N; } float c = max(0.4 - dot(N, V), 0.0); N = normalize(N + A * c * c * 1.2 / max(dot(A, V), 0.2));   // (what of the blades is turned away is not seen)
    bool ti = fract(vK.x) > 0.2; alb = mix(ti ? TITAN : vec3(0.140, 0.143, 0.150), vec3(0.66, 0.65, 0.63), ti ? q.b * 0.3 : q.b); metal = ti ? 0.6 : q.b * 0.85; rough = 0.42; ao = mix(1.0, 0.45, clamp(q.g * 1.1, 0.0, 1.0)) * mix(0.55, 1.0, smoothstep(0.0, 0.35, u));
  } else { alb = r > 1.002 ? vec3(0.10, 0.10, 0.105) : vec3(0.012); rough = 0.7; ao = 0.4; }
  float sh = getShadow(wp, N, dist) * cloudShadow(wp); vec3 col = shadePBR(alb, N, V, rough, metal, sh, ao, kind >= 3 ? 0.6 : 1.0) + shaObjFlood(wp, N, alb, wp.y - uGroundY) * ao;
  col = applyFog(col, wp); writeOut(col, wp, 1.0);
}`;
