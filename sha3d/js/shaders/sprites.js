// forked from sfo3d@e3218d6 js/shaders/sprites.js
// Additive light sprites (instanced billboards)
export const SPRITE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; // quad corner in [-1,1]
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;
uniform vec2 uViewport; uniform float uFovScale; // 2*tan(fov/2)/H  (world size per pixel at distance 1)
uniform vec3 uCamRight; uniform vec3 uCamUp;
out vec2 vQ; out vec3 vCol; out float vI; out float vLens;
void main(){
  vec3 p = iM0.xyz; float size = iM0.w;
  // iData.x: a position light drawn over its lens by day (js/env/aircraft_lights.js lens: true; close-out round 5, env-6 -
  // packed by js/scene.js put() as B[o + 12] = s.lens ? 1 : 0 since close-out round 6, env_closeout.md R5.2 / R6.2):
  // a lit lens by day has no glare halo, as js/three/lights.js draws it
  vLens = iData.x;
  vec3 toCam = uCamPos - p; float d = length(toCam); toCam /= d;
  float I = iM1.w;
  if (iM2.w > 0.0) { float c = max(dot(normalize(iM2.xyz), toCam), 0.0); I *= pow(c, iM2.w) * 0.97 + 0.03 * c; }
  // minimum on-screen size: 2.2 px; conserve energy
  float pxSize = size / (d * uFovScale);
  float minPx = 2.2; float s = size;
  if (pxSize < minPx) { float k = minPx / max(pxSize, 1e-4); s *= k; I /= (k * k); }
  float glow = 1.6; s *= glow; I /= glow * glow * 0.35;
  vec3 wp = p + (uCamRight * aPos.x + uCamUp * aPos.y) * s + toCam * min(2.0, d * 0.05);
  vQ = aPos.xy; vCol = iM1.rgb; vI = I;
  emitClip(wp, wp);
}`;
export const SPRITE_FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip;
in vec2 vQ; in vec3 vCol; in float vI; in float vLens;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){
  float r2 = dot(vQ, vQ); if (r2 > 1.0) discard;
  float core = exp(-r2 * 22.0); float halo = exp(-r2 * 6.0) * 0.08 * (1.0 - step(0.5, vLens));
  vec3 c = vCol * vI * (core + halo);
  oColor = vec4(c, 0.0); oAux = vec4(0.0);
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
}`;
export const SMOKE_FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip;
in vec2 vQ; in vec2 vQ0; in float vA; in float vSeed; in vec3 vWP; in float vS;
uniform vec3 uCamRight; uniform vec3 uCamUp; uniform float uGroundY;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){
  float r = length(vQ); if (r > 1.0) discard;
  vec2 o = vec2(vSeed * 7.3, vSeed * 3.1);
  float n = texture(uNoise, vQ * 0.11 + o).b * 0.5 + texture(uNoise, vQ * 0.27 + o.yx).g * 0.32 + texture(uNoise, vQ * 0.6 - o).b * 0.18;
  float q = r + (n - 0.5) * 1.25, dens = 1.0 - smoothstep(0.0, 0.95, q); dens = pow(dens, 1.4) * (1.0 - smoothstep(0.6, 1.0, r));
  float a = dens * vA * smoothstep(-0.05, 0.55, (vWP.y - uGroundY) / max(vS * 0.5, 0.2)); if (a < 0.002) discard;
  vec3 V = normalize(uCamPos - vWP); float mu = dot(-V, uSunDir), z = sqrt(max(1.0 - r * r, 0.0));
  vec3 N = normalize(uCamRight * (vQ0.x + (n - 0.5) * 0.7) + uCamUp * (vQ0.y + (n - 0.5) * 0.5) + V * z * 0.8);
  float wrap = clamp(dot(N, uSunDir) * 0.6 + 0.4, 0.0, 1.0), thin = 1.0 - 0.55 * dens;
  float fwd = pow(max(mu, 0.0), 6.0) * 1.6 * thin;
  vec3 col = (uSkyUp * (0.62 + 0.38 * N.y) * 0.95 + uSunColor * 0.24 * (wrap + fwd)) * vec3(0.68, 0.69, 0.715);
  col = applyFog(col, vWP);
  oColor = vec4(col, a);
  oAux = vec4(length(vWP - uCamPos), 0.0, 0.0, a);
}`;
