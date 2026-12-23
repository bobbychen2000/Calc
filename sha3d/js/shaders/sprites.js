// forked from sfo3d@e3218d6 js/shaders/sprites.js
// Additive light sprites (instanced billboards): lamps of masts and bridges, and the lamps of the aircraft (iM2.w < 0: js/env/lighting/lamp_glare.js lampLook)
export const SPRITE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; // quad corner in [-1,1]
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;
uniform float uFovScale; // 2*tan(fov/2)/H  (world size per pixel at distance 1)
uniform vec3 uCamRight; uniform vec3 uCamUp;
uniform sampler2D uLampAux; uniform float uLampAuxOn;   // distances of the last picture (m)
out vec2 vQ; out vec3 vCol; out float vI; flat out vec4 vL;   // vL: a lamp of an aircraft: core radius (px), shape, glare, half size of the square (px); x = 0: any other sprite
// is the lamp seen? Five points of the last picture where it was then: nothing nearer there than the lamp. (Its glare lies over everything, so the depth test cannot tell)
float lampSeen(vec3 p, float r){
  if (uLampAuxOn < 0.5) return 1.0;
  vec3 v = p - uPrevCamPos; vec4 c = uPrevViewProj * vec4(v, 1.0); if (c.w <= 0.0) return 1.0; vec2 uv = c.xy / c.w * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
  ivec2 hi = textureSize(uLampAux, 0) - 1; vec2 q = uv * vec2(hi + 1); float d = length(v), lim = d - 2.5 - 0.004 * d, s = 0.0;
  for (int i = 0; i < 5; i++) { vec2 o = i == 0 ? vec2(0.0) : r * vec2(i < 3 ? 1.0 : -1.0, (i & 1) == 1 ? 0.6 : -0.6); s += step(lim, texelFetch(uLampAux, clamp(ivec2(q + o), ivec2(0), hi), 0).r); }
  return s * 0.2;
}
void main(){
  vec3 p = iM0.xyz; float size = iM0.w; vQ = aPos.xy; vCol = iM1.rgb; vL = vec4(0.0); float I = iM1.w;
  if (iM2.w < 0.0) {
    vec3 v = p - uCamPos; vec4 c = uViewProj * vec4(v, 1.0); gl_Position = vClip = vPrevClip = vec4(2.0, 2.0, 2.0, 1.0); vI = 0.0; if (c.w < 0.05) return;
    float d = length(v), see = 1.0; vec4 q = uViewProj * vec4(v * (1.0 - min(2.0, d * 0.05) / d), 1.0); float z = q.z / q.w;   // (2 m nearer: in front of its own lens)
    if (iM2.w < -1.5 || c.z > c.w) { see = lampSeen(p, clamp(iM2.x * 0.7, 1.0, 6.0)); z = -0.9999; if (see <= 0.0 || (uLampAuxOn < 0.5 && c.z > c.w)) return; }   // (glare, and lamps beyond the reach of this pass)
    vec4 cp = uViewProj * vec4(v + (uCamRight * aPos.x + uCamUp * aPos.y) * (size * c.w * uFovScale), 1.0); cp.z = clamp(z, -0.9999, 0.9999) * cp.w;
    vI = I * see; vL = vec4(max(iM2.x, 0.05), iM2.y, iM2.z * see, size); gl_Position = vClip = vPrevClip = cp; return;
  }
  vec3 toCam = uCamPos - p; float d = length(toCam); toCam /= d;
  if (iM2.w > 0.0) { float c = max(dot(normalize(iM2.xyz), toCam), 0.0); I *= pow(c, iM2.w) * 0.97 + 0.03 * c; }
  // minimum on-screen size: 2.2 px; conserve energy
  float pxSize = size / (d * uFovScale);
  float minPx = 2.2; float s = size;
  if (pxSize < minPx) { float k = minPx / max(pxSize, 1e-4); s *= k; I /= (k * k); }
  float glow = 1.6; s *= glow; I /= glow * glow * 0.35;
  vec3 wp = p + (uCamRight * aPos.x + uCamUp * aPos.y) * s + toCam * min(2.0, d * 0.05);
  vI = I;
  emitClip(wp, wp);
}`;
export const SPRITE_FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip;
in vec2 vQ; in vec3 vCol; in float vI; flat in vec4 vL;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){
  float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; float l;
  if (vL.x > 0.0) {                                  // core + glare, in pixels; both run out to nothing at the edge
    float q = r2 * vL.w * vL.w, c = vL.x * vL.x, w = 1.0 - r2; l = vI > 0.0 ? vI * exp(-pow(q / c, vL.y)) : 0.0;
    if (vL.z > 0.0) { float g = vL.z / (q + c); if (vL.y < 0.5) g *= 1.0 + 0.9 * (textureLod(uNoise, vQ * inversesqrt(max(r2, 1e-6)) * 0.21 + 0.37, 0.0).g - 0.5) * smoothstep(0.0, 0.25, r2); l += g; }   // (the glare of a real lens is a little streaky)
    l *= w * w;
  } else l = vI * (exp(-r2 * 22.0) + (exp(-r2 * 6.0) - 0.00248) * 0.08);
  oColor = vec4(vCol * l, 0.0); oAux = vec4(0.0);
}`;

// Lit smoke puffs (alpha blended billboards; js/live/touchdown_fx.js). sha3d Phase 4: each puff is shaded as a soft ball (sun from its side, more light
// through its thin edge towards the sun, less in its middle), and it fades towards the ground instead of being cut off by it
export const SMOKE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos;
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;
uniform vec3 uCamRight; uniform vec3 uCamUp;
out vec2 vQ; out vec2 vQ0; out float vA; out float vSeed; out vec3 vWP; out float vS;
void main(){
  vec3 p = iM0.xyz; float s = iM0.w * 1.35;
  float ang = iM1.y * 6.283; mat2 R = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
  vec2 q = R * aPos.xy;
  vec3 wp = p + (uCamRight * q.x + uCamUp * q.y) * s;
  vQ = aPos.xy; vQ0 = q; vA = iM1.x; vSeed = iM1.y; vWP = wp; vS = s;
  emitClip(wp, wp);
#ifdef SOFT_SUN
  gl_Position.z = 0.0;     // (drawn over the finished picture, without a depth buffer: js/renderer.js, items marked late)
#endif
}`;
export const SMOKE_FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip;
in vec2 vQ; in vec2 vQ0; in float vA; in float vSeed; in vec3 vWP; in float vS;
uniform vec3 uCamRight; uniform vec3 uCamUp; uniform float uGroundY;
#ifdef SOFT_SUN
uniform sampler2D uAux;    // how far away the things in the picture are
#endif
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){
  float r = length(vQ); if (r > 1.0) discard;
  vec2 o = vec2(vSeed * 7.3, vSeed * 3.1);
  float n = texture(uNoise, vQ * 0.11 + o).b * 0.5 + texture(uNoise, vQ * 0.27 + o.yx).g * 0.32 + texture(uNoise, vQ * 0.6 - o).b * 0.18;
  float q = r + (n - 0.5) * 1.25, dens = 1.0 - smoothstep(0.0, 0.95, q); dens = pow(dens, 1.4) * (1.0 - smoothstep(0.6, 1.0, r));
  float a = dens * vA * smoothstep(-0.05, 0.55, (vWP.y - uGroundY) / max(vS * 0.5, 0.2)), z = sqrt(max(1.0 - r * r, 0.0));
#ifdef SOFT_SUN
  { float h = 0.6 * vS * z + 0.02; a *= smoothstep(-h, h, texelFetch(uAux, ivec2(gl_FragCoord.xy), 0).r - length(vWP - uCamPos)); }   // (a puff is a ball: a wheel that stands in it hides the part behind it, and there is no edge)
#endif
  if (a < 0.002) discard;
  vec3 V = normalize(uCamPos - vWP); float mu = dot(-V, uSunDir);
  vec3 N = normalize(uCamRight * (vQ0.x + (n - 0.5) * 0.7) + uCamUp * (vQ0.y + (n - 0.5) * 0.5) + V * z * 0.8);
  float wrap = clamp(dot(N, uSunDir) * 0.6 + 0.4, 0.0, 1.0), thin = 1.0 - 0.55 * dens;
  float fwd = pow(max(mu, 0.0), 6.0) * 1.6 * thin;
  vec3 col = (uSkyUp * (0.62 + 0.38 * N.y) * 0.95 + uSunColor * 0.24 * (wrap + fwd)) * vec3(0.68, 0.69, 0.715);
  col = applyFog(col, vWP);
  oColor = vec4(col, a);
  oAux = vec4(length(vWP - uCamPos), 0.0, 0.0, a);
}`;
