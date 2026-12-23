// Shader of the apron close-range layer (ground equipment, jet bridges and people near the camera; js/world/gse_near.js, js/live/gates.js). Two programs: everything
// solid, instanced (GSE_VS with INSTANCED) or with a model matrix, and with PANE the see-through panes and the dark under things. Light, shadow, haze and the night flood are those of js/shaders/objects.js; what is new is what the
// surfaces do: worn paint with dust from below and rain streaks, sheet metal that is not quite flat, rubber, cloth, ribbed cladding, see-through panes, and glazed
// bridge tunnels with a floor, a ceiling and the far side behind the glass (worked out per pixel from the ray: no geometry inside). All of it inf.
// Vertex: col.a = share of the sky the vertex sees (js/world/gse_kit.js bakeAO); extra = roughness, metal, material (gse_mats.js ID), emission.
// Instance: iM0..2 = matrix rows; iData.xyz = where the instance was one frame ago minus now (motion vectors), iData.w = packTint(colour, beacon, seed).
// uFlash: the warning lights (js/world/gse_flash.js): flashes so far (0..1), flashes this picture sees.
import { ID } from './gse_mats.js';

/** colour (linear, 0..1), a flag for the rotating beacon and a seed 0..3 (no two vehicles are equally dirty) in one float: 7 bits each of the square root */
export const packTint = (c, beacon = false, seed = 0) => { const q = (v) => Math.max(0, Math.min(127, Math.round(Math.sqrt(Math.max(0, v)) * 127))); return ((seed & 3) << 22) + (beacon ? 1 << 21 : 0) + (q(c[0]) << 14) + (q(c[1]) << 7) + q(c[2]); };

export const GSE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
#ifdef INSTANCED
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;
#else
uniform mat4 uModel; uniform mat4 uPrevModel;
#endif
out vec3 vWP; out vec3 vN; out vec4 vCol; flat out vec4 vExt; out vec3 vLP; out vec2 vUV; flat out vec2 vInst;
void main(){
  vec4 p = vec4(aPos, 1.0); vec3 prev; vCol = aCol; vExt = aExtra; vLP = aPos; vUV = aUV; vInst = vec2(0.0);
#ifdef INSTANCED
  vWP = vec3(dot(iM0, p), dot(iM1, p), dot(iM2, p)); vN = vec3(dot(iM0.xyz, aNrm), dot(iM1.xyz, aNrm), dot(iM2.xyz, aNrm)); prev = vWP + iData.xyz;
  int q = int(iData.w + 0.5); vec3 t = vec3(float((q >> 14) & 127), float((q >> 7) & 127), float(q & 127)) / 127.0; if (aExtra.z > 19.5 && aExtra.z < 21.5) vCol.rgb = t * t;
  vInst = vec2(float((q >> 21) & 1), fract(float(q) * 0.61803 / 64.0)); if (aExtra.z > 39.5) { vInst = iData.xy; vCol.a = iData.z; }
#else
  vWP = (uModel * p).xyz; vN = mat3(uModel) * aNrm; prev = (uPrevModel * p).xyz;
#endif
  emitClip(vWP, prev);
}`;

export const GSE_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
in vec3 vWP; in vec3 vN; in vec4 vCol; flat in vec4 vExt; in vec3 vLP; in vec2 vUV; flat in vec2 vInst;
uniform float uEmissiveBoost; uniform float uNight; uniform float uGroundY; uniform vec2 uFlash;
void main(){
  int id = int(vExt.z + 0.5); vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist;
#ifdef PANE
  if (id == 40) { // the dark under a vehicle: what stands there keeps the sky's light off the concrete (uv: -1..1 over the patch, vInst: its half sizes in metres, the outermost m of them outside the body)
    float m = min(0.55, 0.6 * min(vInst.x, vInst.y)); if (vCol.a < 0.0) { // the dark foot of a tyre: the closer to where it stands, the less of the sky; what the sun still reaches stays lit
      vec2 q = max(abs(vUV) * vInst - (vInst - m), 0.0); getShadow(wp, vec3(0.0, 1.0, 0.0), dist); float b = -vCol.a * pow(max(0.0, 1.0 - length(q) / m), 1.6) * mix(gAmb, 1.0, 0.2); b = max(b, -vCol.a * (1.0 - smoothstep(0.0, 0.075, length(max(abs(vUV) * vInst - (vInst - 1.55 * m), 0.0))))); if (b < 0.004) discard; oColor = vec4(0.0, 0.0, 0.0, b); oAux = vec4(0.0); return; }
    vec2 p = abs(vUV) * vInst - (vInst - m); float sd = length(max(p, 0.0)) + min(max(p.x, p.y), 0.0), a = vCol.a * (1.0 - smoothstep(-1.1 * m, 0.95 * m, sd)); if (a < 0.004) discard;
    oColor = vec4(0.0, 0.0, 0.0, a); oAux = vec4(0.0); return; }
  // a pane: what it mirrors, its tint, and the rest shows through
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; float sh = getShadow(wp, N, dist), F = 0.05 + 0.95 * pow(1.0 - abs(dot(N, V)), 5.0); vec3 R = reflect(-V, N), env = skyEnv(R.y < 0.0 ? vec3(R.x, 0.01, R.z) : R, 1.0); if (R.y < 0.0) env = mix(env, uGroundBounce * 1.1, smoothstep(0.0, -0.10, R.y)); vec3 H = normalize(uSunDir + V);
  float dirt = 0.05 + 0.09 * texture(uNoise, vLP.zy * 0.8 + vLP.x).r, a = clamp(F * 1.6 + 0.16 + dirt, 0.0, 1.0); vec3 c = env * F * 1.6 + uSunColor * D_GGX(max(dot(N, H), 0.0), 0.06) * 0.25 * F * sh + dirt * vec3(0.5) * (uSkyHorizon * 0.7 + uSunColor * max(dot(N, uSunDir), 0.0) * sh * 0.25);
  oColor = vec4(max(applyFog(c / a, wp), vec3(0.0)), a); vec2 v = vClip.xy / vClip.w - vPrevClip.xy / vPrevClip.w; oAux = vec4(dist, v * 0.5, a);
#else
  // (a software driver works out every branch for every pixel: the textures are read once for all materials, light and shadow once at the end)
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 alb = vCol.rgb; float rough = vExt.x, metal = vExt.y, ao = vCol.a, hG = wp.y - uGroundY, wall = 1.0 - abs(N.y); vec3 emi = alb * vExt.w * uEmissiveBoost;
  bool lined = id == 25 || id == 26 || id == 31; vec2 q = lined ? vUV : vec2(vLP.x + vLP.z * 0.73, vLP.y + vLP.x * 0.11) + vInst.y * vec2(5.3, 1.7);
  vec4 n = texture(uNoise, q * (lined ? vec2(0.05, 0.21) : id == 24 ? vec2(1.9, 1.1) : id == 30 ? vec2(0.8, 0.13) : vec2(0.31))), n2 = texture(uNoise, lined ? vec2(vUV.x * 0.41, vUV.y * 0.03) : vec2((vLP.x + vLP.z) * 0.57, vLP.y * 0.045));
  vec3 T = vec3(1.0, 0.0, 0.0); if (lined) { vec3 dpx = dFdx(wp), dpy = dFdy(wp); vec2 dux = dFdx(vUV), duy = dFdy(vUV); T = normalize((dpx * duy.y - dpy * dux.y) * sign(dux.x * duy.y - duy.x * dux.y) + 1e-6); }
  if (id == 20 || id == 29 || id == 0) { // paint and bare parts: dust from below, streaks, grime where little light comes in, sheet metal not quite flat
    float dust = smoothstep(1.25, 0.05, hG) * (0.30 + 0.75 * n.r) * 0.62 + 0.10 * n.g * max(N.y, 0.0), grime = smoothstep(0.72, 0.25, ao) * 0.45 + wall * smoothstep(0.55, 0.85, n2.r) * 0.10; if (id == 0) { dust *= 0.6; grime *= 0.5; }
    alb = mix(alb, vec3(0.150, 0.135, 0.112), clamp(dust, 0.0, 0.75)); alb *= 1.0 - grime * 0.6; rough = clamp(rough + dust * 0.45 + (n.b - 0.5) * 0.16, 0.05, 1.0); metal *= 1.0 - dust; N = normalize(N + (n2.gbr - 0.5) * 0.035 * (1.0 - smoothstep(30.0, 90.0, dist)));
  } else if (id == 23) { // rubber: dusty flanks
    alb = mix(alb, vec3(0.075, 0.070, 0.062), 0.25 + 0.55 * n.g * smoothstep(1.4, 0.2, hG));
  } else if (id == 24) { // cloth: the folds are in the mesh, here the small creases, the weave from close by, dust below the knee
    float c = 1.0 - smoothstep(4.0, 26.0, dist); vec2 w = vec2(vLP.x + vLP.z, vLP.y) * 7.0 + vInst.y; vec4 n3 = texture(uNoise, w * vec2(1.0, 0.55)); N = normalize(N + (n.rgb - 0.5) * 0.22 + (n3.rgb - 0.5) * 0.30 * c); alb *= 0.88 + 0.36 * (n.r - 0.2) + 0.16 * (n3.a - 0.5) * c; alb = mix(alb, vec3(0.13, 0.12, 0.10), 0.22 * smoothstep(0.55, 0.05, hG) * n.g);
  } else if (id == 25) { // ribbed cladding (uv.x: metres across the ribs, vExt.w: their distance)
    emi = vec3(0.0); float per = vExt.w, s = fract(vUV.x / per), k = 1.0 - smoothstep(0.12, 0.5, fwidth(vUV.x) / per), up = smoothstep(0.08, 0.20, s) - smoothstep(0.30, 0.42, s), sl = step(0.08, s) * step(s, 0.20) - step(0.30, s) * step(s, 0.42);
    N = normalize(N - T * sl * 0.75 * k); alb *= (0.90 + 0.16 * n.r) * (1.0 - 0.13 * smoothstep(0.52, 0.85, n2.g)) * mix(1.0, 0.86 + 0.14 * up, k); rough += 0.1 * (n.r - 0.5);
  } else if (id == 26) { // glazed tunnel (uv: metres along, metres above the floor; vExt.w: inside width): floor, ceiling and the far side behind tinted glass
    vec3 rd = -V; float W = vExt.w, H = 2.35; vec3 d = vec3(dot(rd, T), rd.y, max(-dot(rd, N), 0.03)); float tw = W / d.z, tv = d.y > 0.0 ? (H - vUV.y) / max(d.y, 1e-3) : -vUV.y / min(d.y, -1e-3), t = min(tw, max(tv, 0.0)); vec2 h = vUV + d.xy * t; float z = d.z * t;
    vec3 amb = mix(uSkyHorizon, uSkyUp, 0.4), lampC = vec3(1.0, 0.86, 0.68) * (0.10 + 0.55 * uNight), in_;
    if (tw < tv) { float m = smoothstep(0.045, 0.075, abs(fract(h.x / 1.5 + 0.5) - 0.5) * 1.5) * step(0.98, h.y) * step(h.y, 2.12); vec3 outS = skyEnv(vec3(rd.x, max(rd.y, 0.02), rd.z), 1.0); if (rd.y < -0.01) outS = mix(outS, uGroundBounce * 1.6, smoothstep(0.0, -0.12, rd.y)); in_ = mix(vec3(0.30, 0.31, 0.31) * (amb * 0.32 + lampC * 0.5), outS * 0.62, m); }
    else if (d.y < 0.0) in_ = vec3(0.085, 0.092, 0.105) * (amb * (0.55 + 0.5 * z / W) + lampC * 0.8 + uSunColor * max(uSunDir.y, 0.0) * smoothstep(0.35, 0.9, vnoise(vec2(h.x * 0.6, 0.3))) * 0.12);
    else in_ = vec3(0.55, 0.55, 0.53) * (amb * 0.30 + lampC * 0.35) + vec3(1.0, 0.93, 0.80) * smoothstep(0.16, 0.10, abs(z - 0.5 * W)) * step(0.18, fract(h.x / 2.4)) * (0.45 + 1.2 * uNight);
    emi = in_ * vec3(0.48, 0.53, 0.52); alb = vec3(0.016) + 0.02 * n2.r; ao = 1.0;
  } else if (id == 30) { // canvas and curtain: soft folds along the drop
    N = normalize(N + (n.rgb - 0.5) * 0.35); alb *= 0.88 + 0.4 * (n.g - 0.2);
  } else if (id == 31) { // tread plate
    vec2 g = vUV * 14.0; float k = 1.0 - smoothstep(0.15, 0.6, fwidth(g.x) + fwidth(g.y)); vec2 c = fract(g) - 0.5; float s = mod(floor(g.x) + floor(g.y), 2.0) < 0.5 ? 1.0 : -1.0, r = length(vec2(c.x + c.y * s, (c.x - c.y * s) * 2.6)), b = smoothstep(0.42, 0.26, r) * k; alb *= 0.82 + 0.35 * b; rough = mix(rough + 0.12, rough - 0.12, b); alb = mix(alb, vec3(0.13, 0.12, 0.105), 0.35 * n.r);
  } else if (id == 14) emi += alb * uNight * 16.0;
  else if (id == 27) { float on = max(vInst.x, vExt.w), k = 0.15625; if (uFlash.y < 4.0) { k = 0.0; for (int i = 0; i < 4; i++) k += 0.25 * pow(max(0.0, 1.0 - abs(fract(uFlash.x + vInst.y + uFlash.y * (float(i) * 0.25 - 0.375)) - 0.5) * 3.2), 3.0); } emi = alb * (on * (0.5 + 34.0 * k) + 0.05) * uEmissiveBoost; }
  float sh = getShadow(wp, N, dist) * cloudShadow(wp); vec3 col = shadePBR(alb, N, V, clamp(rough, 0.04, 1.0), metal, sh, ao, mix(ao, 1.0, 0.25)) + emi;
  if (id == 32) { float d = dot(N, uSunDir); col += alb * vec3(0.95, 0.34, 0.20) * uSunColor * sh * ao * max(0.0, (d + 0.30) / 1.30 - max(d, 0.0)) * 0.12; }   // (skin: light that has gone in comes out again beyond the edge of the shadow, red)
  col += shaObjFlood(wp, N, alb, hG) * mix(0.45, 1.0, ao);
  writeOut(applyFog(col, wp), wp, 1.0);
#endif
}`;
export { ID };
