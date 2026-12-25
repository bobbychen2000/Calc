// Shaders of the town around the airport (phase 4, builder W2; js/world/town.js). A house carries a place and two numbers a corner: `code` = roof colour + 64 x wall
// colour + 512 for a hall + 1024 x storeys + 8192 x direction of the wall in half degrees, and the height above its ground. What is roof and what is wall follows from the slope of the surface; windows are worked
// out from the place on the wall and fade into their mean before they get smaller than a pixel. No shadow maps: the shade of the town is in the photograph.
// Trees: one crown, drawn many times; iM0 = x, y of the foot, z, height; iM1 = radius, colour, a number of its own, 1 for the near crown. A crown is one lump of
// leaves far away and eleven near by; aNrm = middle of the lump in the crown, aUV = its size, 1 for the trunk.
export const TOWN_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=2) in vec2 aUV;
out vec3 vWP; out float vH; flat out float vCode; flat out vec2 vFoot;
void main(){ vWP = aPos; vFoot = aPos.xz; vCode = aUV.x; vH = aUV.y; emitClip(aPos, aPos); }`;
export const TOWN_FS = `
#include <common>
#include <fout>
in vec3 vWP; in float vH; flat in float vCode; flat in vec2 vFoot;
uniform vec3 uRoof[64]; uniform vec3 uWall[8]; uniform float uNight;
float line1(float x, float a, float b, float w){ return clamp((x - a) / w + 0.5, 0.0, 1.0) - clamp((x - b) / w + 0.5, 0.0, 1.0); }
void main(){
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist; vec3 p = vWP - uCamPos, N = normalize(cross(dFdx(p), dFdy(p))); if (dot(N, V) < 0.0) N = -N;
  int code = int(vCode + 0.5), roof = code & 63, wall = (code >> 6) & 7; bool hall = (code & 512) != 0; float own = hash12(floor(vFoot * 4.0)) * 31.0, storeys = float((code >> 10) & 7);
  vec3 col0, extra = vec3(0); float ao = 1.0, rough = 0.85;
  if (N.y > 0.25) { col0 = uRoof[roof]; vec3 n1 = texture(uNoise, vWP.xz * 0.043 + float(roof) * 0.137).rgb; float f = 1.0 - smoothstep(0.10, 0.45, fwidth(vH)); col0 *= 0.86 + 0.24 * n1.b; if (N.y < 0.985) col0 *= 1.0 - 0.10 * f * step(0.80, fract(vH * 6.0)); }
  else {
    float ang = float(code >> 13) * 0.00872665; vec2 t = vec2(cos(ang), sin(ang)); N = vec3(-t.y, 0.0, t.x); if (dot(N, V) < 0.0) N = -N; col0 = uWall[wall];
    float u = abs(dot(vWP.xz - vFoot, t)), cw = mix(3.1, 4.3, fract(own * 3.3)), fu = max(fwidth(u), 1e-4), fv = max(fwidth(vH), 1e-4);
    float cell = floor(u / cw), x = u - cell * cw, st = floor(max(vH, 0.0) / 2.9), y = max(vH, 0.0) - st * 2.9, h = hash12(vec2(cell + own * 31.0, st + 1.7));
    float wx = line1(x, 0.95, 0.95 + mix(0.9, 1.7, fract(h * 5.1)), fu), wy = line1(y, 1.0, 2.1, fv) * step(st + 0.5, storeys), near = 1.0 - smoothstep(0.5, 1.6, max(fu, fv)), win = mix(0.14, wx * wy * step(0.22, h), near);
    if (hall) {   // tilt-up panels 7.5 m wide with a joint, a few loading doors and glass at the ground
      float c2 = floor(u / 7.5), x2 = u - c2 * 7.5, h2 = hash12(vec2(c2 + own * 17.0, 4.3)), door = line1(x2, 1.9, 5.5, fu) * line1(vH, -1.0, h2 > 0.86 ? 2.7 : 3.7, fv) * step(0.66, h2); near = 1.0 - smoothstep(0.9, 2.6, max(fu, fv));
      win = door * near * step(0.86, h2); col0 *= 1.0 - 0.30 * line1(x2, 0.0, 0.09, max(fu, 0.05)) * (1.0 - smoothstep(0.08, 0.5, fu)); col0 = mix(col0, vec3(0.22, 0.23, 0.24), door * near * (1.0 - step(0.86, h2)) * 0.8); col0 *= 1.0 - 0.25 * line1(vH, -1.0, 0.7, fv) * near; h = h2;
    }
    col0 *= 0.90 + 0.16 * texture(uNoise, vec2(u, vH) * 0.05).b; col0 = mix(col0, vec3(0.035, 0.042, 0.05), win); rough = mix(0.85, 0.12, win * near); ao = mix(0.62, 1.0, smoothstep(-0.2, 1.6, vH));
    float lit = mix(0.30, step(0.70, fract(h * 9.7)), near); extra = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.90, 0.72), fract(h * 3.1)) * uNight * win * lit * 0.85;
  }
  vec3 col = shadePBR(col0, N, V, rough, 0.0, cloudShadow(vWP), ao, 0.6) + extra;
  writeOut(applyFog(col, vWP), vWP, 1.0);
}`;
export const TREE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1;
uniform vec2 uNearTree;   // distance at which the near crown has its full size, and at which it is gone
out vec3 vWP; out vec3 vL; flat out vec4 vTree; flat out vec4 vEye; flat out vec3 vRad; flat out vec3 vMid; flat out vec4 vCrown;
void main(){
  float h = iM0.w, r = iM1.x, s = fract(iM1.z * 0.618), ry = min(h * 0.46, max(r * mix(0.95, 1.35, s), h * 0.30)), d = distance(uCamPos.xz, iM0.xz);
  float k = iM1.w > 0.5 ? mix(0.80, 1.0, smoothstep(uNearTree.y, uNearTree.x, d)) : mix(0.45, 1.0, smoothstep(uNearTree.x, uNearTree.y, d));
  float a = iM1.z * 2.399, c = cos(a), z = sin(a); mat3 M = mat3(c, 0.0, z, 0.0, 1.0, 0.0, -z, 0.0, c); vec3 q = M * aPos, rad = vec3(r, ry, r) * k, top = iM0.xyz + vec3(0.0, h - ry, 0.0), p;
  vCrown = vec4(top, k * ry); vTree = vec4(iM1.y, iM1.z, k * r, aUV.x); vL = q;
  if (aUV.y > 0.5) { float w = 0.05 + 0.013 * h; p = iM0.xyz + vec3(q.x * w * (aPos.y < 0.5 ? 1.35 : 0.8), aPos.y < 0.5 ? -0.6 : h - ry * 0.7, q.z * w * (aPos.y < 0.5 ? 1.35 : 0.8)); vMid = p; vRad = vec3(1); vEye = vec4(0); vL = vec3(q.x, 0.0, q.z); }
  else { vMid = top + (M * aNrm) * rad; vRad = rad * aUV.x; p = vMid + q * vRad; vEye = vec4((uCamPos - vMid) / vRad, 1.0); }
  vWP = p; emitClip(p, p);
}`;
export const TREE_FS = `
#include <common>
#include <fout>
in vec3 vWP; in vec3 vL; flat in vec4 vTree; flat in vec4 vEye; flat in vec3 vRad; flat in vec3 vMid; flat in vec4 vCrown;
uniform vec3 uLeaf[8];
vec4 around(vec3 p, vec3 w){ w = w * w; w *= w; w /= w.x + w.y + w.z; return texture(uNoise, p.zy) * w.x + texture(uNoise, p.xz) * w.y + texture(uNoise, p.xy) * w.z; }   // the noise laid on from three sides
void main(){
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist; float cs = cloudShadow(vWP), px = 0.7 * dist * length(fwidth(V));
  if (vEye.w < 0.5) { vec3 c = shadePBR(vec3(0.10, 0.075, 0.055) * (0.7 + 0.6 * texture(uNoise, vec2(vL.x + vL.z, vWP.y * 0.12)).g), normalize(vec3(vL.x, 0.0, vL.z)), V, 0.95, 0.0, cs * 0.45, 0.6, 0.2); gl_FragDepth = gl_FragCoord.z; writeOut(applyFog(c, vWP), vWP, 1.0); return; }
  // what is drawn is a coarse hull; the leaves end at a lumpy ellipsoid inside it, its place and its depth are worked out for every pixel
  vec2 k = vec2(vTree.y * 0.37 + vTree.w * 3.1, vTree.y * 0.71 + vMid.x * 0.13); float leaf = 1.0 - smoothstep(0.05, 0.45, px), fine = 1.0 - smoothstep(0.02, 0.16, px), close = 1.0 - smoothstep(0.004, 0.025, px);
  vec3 d = normalize(vL - vEye.xyz), c = vL - d * dot(vL, d), W = vMid + c * vRad;
  float n = texture(uNoise, c.xz * 0.13 + c.y * vec2(0.09, 0.11) + k).r * 0.7 + texture(uNoise, c.xz * 0.10 + c.y * vec2(0.13, 0.07) + k).g * 0.3, R = 1.18 - 0.42 * n;
  if (leaf > 0.0) R -= (0.40 * around(W * 0.040, d).g + 0.30 * fine * around(W * 0.095, d).a + 0.34 * close * smoothstep(0.35, 0.65, around(W * 0.17, d).a) - 0.26) * leaf / max(0.6, min(vRad.x, 2.0));   // twigs and leaves at the edge
  float m = R * R - dot(c, c), cover = clamp(m / max(fwidth(m), 1e-5) + 0.5, 0.0, 1.0); if (cover < 0.05) discard;   // share of the pixel, for the samples of the edge
  vec3 L = c - d * sqrt(max(m, 0.0)), P = vMid + L * vRad, C = (P - vCrown.xyz) / vec3(vTree.z, vCrown.w, vTree.z), N = normalize(normalize(L / vRad) + 0.55 * normalize(C + vec3(0.0, 0.25, 0.0)));
  vec3 a = around(P * 0.06 + k.xyx, N).rgb, b = around(P * 0.045, N).rga;
  vec3 col0 = uLeaf[int(vTree.x + 0.5)] * (0.62 + 0.75 * a.g) * mix(0.72 + 0.56 * n, 1.0, leaf * 0.6) * (0.88 + 0.26 * fract(vTree.y * 1.7)); col0 *= mix(1.0, 0.45 + 1.1 * b.y, 0.8 * leaf) * mix(1.0, 0.70 + 0.6 * b.z, fine); vec3 lf = vec3(0.5); if (close > 0.0) { lf = around(P * 0.15, N).agr; col0 *= mix(1.0, 0.55 + 0.95 * smoothstep(0.32, 0.68, lf.x), close); }
  N = normalize(N + (vec3(a.r, b.y, b.z) - 0.5) * mix(0.5, 1.3, leaf) + (vec3(lf.x, lf.y, 1.0 - lf.x) - 0.5) * 1.6 * close + V * 0.30); float ao = (0.40 + 0.60 * smoothstep(-0.9, 0.7, C.y)) * mix(1.0, smoothstep(0.35, 0.95, length(C)) * 0.6 + 0.4, step(vTree.w, 0.9)) * (0.75 + 0.35 * a.b);
  vec3 col = shadePBR(col0, N, V, 0.9, 0.0, cs * smoothstep(-1.1, 0.2, C.y), ao, 0.12); col += col0 * uSunColor * 0.10 * max(dot(-V, uSunDir), 0.0) * cs * ao;
  vec4 cl = uViewProj * vec4(P - uCamPos, 1.0); gl_FragDepth = clamp(0.5 * cl.z / cl.w + 0.5, 0.0, 1.0); writeOut(applyFog(col, P), P, cover);
}`;
