// SHA Live 3D film recorder: what happens to a picture after the scene is drawn (js/renderer.js calls R.film.finish instead of its own post
// passes). Loaded by js/film/film.js only. One film frame is made of n sub-frames; each goes through lens blur and motion blur over its own share of the
// open shutter and is added up in linear light; the last one closes the frame: glare, grade, tone curve, vignette, grain.
//   film.frame = {i, n, shutter (0..1: the part of the time since the last drawn sub-frame that this one is exposed for), blur, focus (m), exposure, flare, grade, sun: {uv, vis}, seed}
// Motion blur after McGuire et al. 2012 ("A Reconstruction Filter for Plausible Motion Blur"): the largest motion of a neighbourhood decides the
// direction, depth and speed of both pixels decide what may smear over what, so a sharp aircraft gets no halo from the ground that streaks behind it.
// Lens blur: every pixel gathers the neighbours whose disc reaches it (disc = thin lens, |1 - focus / distance|); what lies behind a pixel cannot spread
// over it, what lies in front does.
import { gl, Program, FBO, fullscreen } from '../gl.js';
import { POST_VS } from '../shaders/post.js';

const HF = () => ({ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }), HN = () => ({ ...HF(), nearest: true });
const HASH = `float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

// motion of the sub-frame in pixels (never more than uMax), distance; anything that is not a number stands still. A thin bright line is only known to a pixel in every
// sub-frame, and an edge lies up to half a pixel off its place in each of them, so the smears of a way of some pixels (uN sub-frames together: from 2 pixels on, fully from 4)
// reach up to one pixel into each other: the width of the pixel, which taking uJit back below has cost. (With 3 and 8, cars and roof edges that move 4 pixels had teeth, with 8 sub-frames too)
const VEL_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uAux; uniform vec2 uRes; uniform float uShutter; uniform float uMax; uniform float uN;
void main(){ vec4 a = texelFetch(uAux, ivec2(gl_FragCoord.xy), 0); vec2 v = a.gb * uRes * uShutter; float l = length(v); if (!(l >= 0.0 && l < 1e6)) { v = vec2(0.0); l = 0.0; } float k = l + clamp(0.5 * (uN * l - 2.0), 0.0, 1.0); if (k > l) { v *= k / l; l = k; } if (l > uMax) { v *= uMax / l; l = uMax; } o = vec4(v, clamp(a.r, 0.05, 60000.0), l); }`;
const TILE_FS = `out vec4 o; uniform sampler2D uSrc; uniform ivec2 uDir; uniform int uK;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), s = textureSize(uSrc, 0) - 1; ivec2 b = uDir.x == 1 ? ivec2(p.x * uK, p.y) : ivec2(p.x, p.y * uK); vec4 m = vec4(0.0);
  for (int i = 0; i < uK; i++) { vec4 c = texelFetch(uSrc, min(b + uDir * i, s), 0); if (c.w > m.w) m = c; } o = m; }`;
const NEIGH_FS = `out vec4 o; uniform sampler2D uSrc;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), s = textureSize(uSrc, 0) - 1; vec4 m = vec4(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec4 c = texelFetch(uSrc, clamp(p + ivec2(i, j), ivec2(0), s), 0); if (c.w > m.w) m = c; } o = m; }`;
const MB_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uColor; uniform sampler2D uVel; uniform sampler2D uNeigh; uniform vec2 uRes; uniform int uK; uniform int uTaps; uniform float uSeed; uniform vec2 uJit;
${HASH}
float over(vec2 off, vec4 v){ float d = length(off); if (v.w < 0.5) return step(d, 0.5); vec2 u = v.xy / v.w; return clamp(0.5 + v.w - 2.0 * abs(dot(off, u)), 0.0, 1.0) * clamp(1.5 - abs(off.x * u.y - off.y * u.x), 0.0, 1.0); }   // 1: what is seen at off with the motion v comes past here
float front(float a, float b){ return clamp(0.5 - 0.5 * (a - b) / max(0.004 * min(a, b), 0.05), 0.0, 1.0); }   // 1: a is in front of b, 0.5: beside it, 0: behind
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 cx = texelFetch(uColor, p, 0); vec4 n = texelFetch(uNeigh, p / uK, 0); if (n.w < 0.75) { o = cx; return; }
  vec4 vx = texelFetch(uVel, p, 0); float j = ign(gl_FragCoord.xy + uSeed * 5.588238) - 0.5; ivec2 hi = ivec2(uRes) - 1;
  // Every tap has the same weight all along the way, and what a tap does not find is the pixel's own colour: so the sub-frames join without a seam. (With weights that fall
  // off towards the ends of the way, every sub-frame showed as a copy of its own.) s: a second motion besides the largest one around (n), which takes half the taps where it differs
  // (after Guertin 2014): the pixel's own, or, where the pixel stands still, that of an edge in front of it close by
  bool own = vx.w > 0.75; vec4 s = vx; if (!own) { s = vec4(0.0, 0.0, vx.z, 0.0); for (int i = 0; i < 8; i++) { vec4 v = texelFetch(uVel, clamp(p + (i < 4 ? ivec2(i < 2 ? 1 - 2 * i : 0, i < 2 ? 0 : 5 - 2 * i) : 2 * ivec2(i & 1, (i >> 1) & 1) * 2 - 2), ivec2(0), hi), 0); if (v.w > 0.5 && v.z < s.z && front(v.z, vx.z) > 0.9) s = v; } }
  bool has = s.w > 0.5, two = has && (!own || (length(s.xy - n.xy) > max(0.2 * n.w, 0.5) && length(s.xy + n.xy) > max(0.2 * n.w, 0.5))); vec3 a = vec3(0.0), b = vec3(0.0); float wa = 0.0, wb = 0.0, na = 0.0, nb = 0.0;
  // (uJit: how far this sub-frame lies off its place for smooth edges. Along a motion the smear does that work, and the offset would leave gaps between the sub-frames: taken back)
  vec2 ja = s.xy * (dot(uJit, s.xy) / max(s.w * s.w, 1e-3)) * smoothstep(0.5, 1.0, s.w), jb = n.xy * (dot(uJit, n.xy) / (n.w * n.w)) * smoothstep(0.5, 1.0, n.w);
  for (int i = 0; i < uTaps; i++) {
    bool A = has && (!two || (i & 1) == 1); vec2 off = (A ? s.xy : n.xy) * ((float(i) + 0.5 + j) / float(uTaps) - 0.5); ivec2 q = clamp(ivec2(floor(gl_FragCoord.xy + off + (A ? ja : jb))), ivec2(0), hi);
    vec4 vy = texelFetch(uVel, q, 0); vec3 c = texelFetch(uColor, q, 0).rgb; float f = front(vy.z, vx.z), w = f * over(off, vy) + (A && own ? 1.0 - f : 0.0);
    if (A) { a += c * w; wa += w; na += 1.0; } else { b += c * w; wb += w; nb += 1.0; }
  }
  a = na > 0.0 ? (a + cx.rgb * (na - wa)) / na : cx.rgb;                              // the pixel's own surface, smeared, and what shows behind it at its edge
  o = vec4(nb > 0.0 ? (b + a * (nb - wb)) / nb : a, 1.0);                             // over it what comes past in front
}`;

// the disc of a distance in pixels (radius); half-size colour that prefers what is blurred, with its disc radius
const COC = `uniform float uFocus; uniform float uDisc; float coc(float d){ float c = uDisc * (1.0 - uFocus / max(d, 0.05)); return clamp(abs(c), 0.0, uDisc * 1.6); }`;
const HALF_FS = `layout(location=0) out vec4 o; layout(location=1) out vec4 oD; uniform sampler2D uColor; uniform sampler2D uAux; ${COC}
void main(){ ivec2 p = ivec2(gl_FragCoord.xy) * 2, s = textureSize(uColor, 0) - 1; vec4 c = vec4(0.0); float dm = 0.0, cm = -1.0; for (int k = 0; k < 4; k++) { ivec2 q = min(p + ivec2(k & 1, k >> 1), s); float d = clamp(texelFetch(uAux, q, 0).r, 0.05, 60000.0), r = coc(d), w = 0.02 + r * r; c += vec4(min(texelFetch(uColor, q, 0).rgb, vec3(2000.0)) * w, w); if (r > cm) { cm = r; dm = d; } } o = vec4(c.rgb / c.w, cm); oD = vec4(dm, cm, 0.0, dm < uFocus ? cm : 0.0); }`;   // (w: the disc of what lies nearer than the focus, for the tiles)
const DOF_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uColor; uniform sampler2D uAux; uniform sampler2D uHalf; uniform sampler2D uHalfD; uniform sampler2D uNear; uniform int uK; uniform vec2 uRes; uniform int uTaps; uniform float uSeed; ${COC}
${HASH}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), hs = textureSize(uHalf, 0) - 1; vec3 cx = texelFetch(uColor, p, 0).rgb; float dx = clamp(texelFetch(uAux, p, 0).r, 0.05, 60000.0), rx = coc(dx), R = max(rx, texelFetch(uNear, p / 2 / uK, 0).w); if (R < 0.6) { o = vec4(cx, 1.0); return; } R += 1.0;   // (what lies behind cannot spread over the pixel: only its own disc and the discs in front of it count)
  float area = R * R / float(uTaps), own = min(1.0, area / max(rx * rx, 1.0)); vec3 s = cx * max(own, step(rx, 1.0)), nr = vec3(0.0); float sw = max(own, step(rx, 1.0)), nw = 0.0, rot = uSeed * 2.399963 * 0.618, jt = ign(gl_FragCoord.xy + uSeed * 5.588238) * 6.2831853;
  for (int i = 0; i < uTaps; i++) {
    float r = R * sqrt((float(i) + 0.2 + 0.8 * fract(uSeed * 0.754878)) / float(uTaps)), a = float(i) * 2.399963 + rot + jt; ivec2 h = clamp(ivec2((gl_FragCoord.xy + r * vec2(cos(a), sin(a))) * 0.5), ivec2(0), hs);
    vec2 D = texelFetch(uHalfD, h, 0).xy; bool front = D.x < dx * 0.97 - 0.05 && D.y > rx + 0.75; float ry = D.x > dx ? min(D.y, rx) : D.y; if (ry < 1.0) continue; float m = smoothstep(r - 1.0, r + 1.0, ry) * area / (ry * ry); if (m <= 0.0) continue; vec3 c = texelFetch(uHalf, h, 0).rgb;
    if (front) { nr += c * m; nw += m; } else { s += c * m; sw += m; }
  }
  vec3 c = s / sw; if (nw > 0.0) c = mix(c, nr / nw, clamp(nw, 0.0, 1.0)); o = vec4(c, 1.0);
}`;
// What is thinner than a pixel is hit by one sample here and missed by the next: a sun glint along a wing, a bright seam, a far lit edge became a row of white dots, because one
// sample of many times white stays white when it is averaged with three dark ones. A sample more than three times as bright as all but one of its neighbours keeps that much; the
// rest goes into a spot as wide as a lens draws it (no light is lost up to four times white). uTimes: that three (option `glint`). Lines, lamps and lettering have neighbours of their own kind and stay as they are.
// uExp: exposure (light x uExp = 1: white paint in the sun); out: the picture, the light taken out of it
const GLINT_FS = `layout(location=0) out vec4 o; layout(location=1) out vec4 oX; uniform sampler2D uColor; uniform float uExp, uTimes;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(uColor, 0) - 1; const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
  vec3 c = texelFetch(uColor, p, 0).rgb; if (!(dot(c, vec3(1.0)) < 1e6)) c = vec3(0.0); c = min(c, vec3(3000.0)); o = vec4(c, 1.0); oX = vec4(0.0);
  float l = dot(c, Y), t = 0.15 / uExp, m = 0.0; if (l <= t) return;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) if (i != 0 || j != 0) { float v = dot(texelFetch(uColor, clamp(p + ivec2(i, j), ivec2(0), hi), 0).rgb, Y); t = max(t, uTimes * min(v, m)); m = max(m, v); }
  if (l > t) { o.rgb = c * (t / l); oX.rgb = c * min(1.0 - t / l, 4.0 / (l * uExp)); }
}`;
// a sub-frame is added to the picture. Drawn smaller than the picture (uScale < 1), every one of its pixels counts at the place it was looking at: the sub-pixel
// offsets of the sub-frames then add up to more detail than one of them has (gaussian weights, sigma 0.47 of a picture pixel; the weights are divided out at the end)
const ADD_FS = `out vec4 o; uniform sampler2D uColor; uniform sampler2D uSpot; uniform float uW, uScale; uniform vec2 uJit;
void main(){
  ivec2 hi = textureSize(uColor, 0) - 1, b = ivec2(gl_FragCoord.xy); vec4 s = vec4(0.0), x = vec4(0.0); bool full = uScale > 0.999; vec2 u = gl_FragCoord.xy * uScale + uJit; if (!full) b = ivec2(floor(u));
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 q = clamp(b + ivec2(i, j), ivec2(0), hi); vec2 d = full ? vec2(i, j) : (vec2(b + ivec2(i, j)) + 0.5 - u) / uScale; x += vec4(texelFetch(uSpot, q, 0).rgb, 1.0) * exp(-0.7 * dot(d, d));
    if (!full) s += vec4(texelFetch(uColor, q, 0).rgb, 1.0) * exp(-2.26 * dot(d, d));
  }
  if (full) s = vec4(texelFetch(uColor, b, 0).rgb, 1.0);
  o = vec4(s.rgb + x.rgb * (s.w / x.w), s.w) * uW;
}`;
// air of different warmth on the way bends the light a little: over a long way close to warm ground a few seconds of arc, behind a running engine much more. The
// picture is read a little beside its place, by a pattern that drifts with the wind (ground) or races away with the jet; still during one frame. uGround: rms angle over
// 1 km close to the ground (rad), rad per cell; uJet: [nozzle, radius], [direction, strength 0..1] per engine
const HEAT_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uColor; uniform sampler2D uAux; uniform sampler2D uNoise; uniform vec2 uTan; uniform vec3 uCamPos, uDir, uRight, uUp; uniform vec4 uGround; uniform float uGroundY, uTime; uniform vec4 uJet[8]; uniform int uN;
void main(){
  vec3 v = uDir + uRight * (vUV.x * 2.0 - 1.0) * uTan.x + uUp * (vUV.y * 2.0 - 1.0) * uTan.y; float k = length(v), d = min(texture(uAux, vUV).r, 20000.0); v /= k; vec2 ang = (vUV * 2.0 - 1.0) * uTan;
  float h0 = max(uCamPos.y - uGroundY, 0.0), h1 = clamp(uCamPos.y + v.y * d - uGroundY, 0.0, 500.0), a = min(h0, h1) / 3.0, b = abs(h1 - h0) / 3.0, low = exp(-a) * (b > 0.01 ? (1.0 - exp(-b)) / b : 1.0);
  float amp = uGround.x * sqrt(min(d, 6000.0) * low / 1000.0); vec2 q = ang / uGround.y; vec2 w1 = vec2(uTime * 0.05, uTime * 0.09), n1 = vec2(texture(uNoise, q / 64.0 + w1).g, texture(uNoise, q / 64.0 + 0.41 + w1).g) - 0.5, n2 = vec2(texture(uNoise, q / 27.0 - w1.yx).g, texture(uNoise, q / 27.0 + 0.23 - w1.yx).g) - 0.5; vec2 off = (n1 + 0.6 * n2) * amp * 3.0 * vec2(0.6, 1.0), jet = vec2(0.0); float from = 0.0, soft = 0.0;
  for (int i = 0; i < uN; i++) {      // (the point of the jet's axis that is closest to the line of sight)
    vec4 A = uJet[2 * i], D = uJet[2 * i + 1]; vec3 w = A.xyz - uCamPos; float dv = dot(D.xyz, v), den = max(1.0 - dv * dv, 1e-3), s = clamp((dv * dot(w, v) - dot(w, D.xyz)) / den, 0.0, 90.0); vec3 X = w + D.xyz * s; float t = dot(X, v); if (t < 1.0 || t > d + 2.0) continue;
    float r = length(X - v * t), R = A.w * (1.0 + s * 0.075), e = exp(-r * r / (R * R)) * exp(-s / 32.0) * smoothstep(-0.5, 2.0, s) * D.w; if (e < 0.004) continue;
    vec3 Q = v * t - w; vec2 dp = vec2(dot(D.xyz, uRight), dot(D.xyz, uUp)), c = vec2(dot(Q, uRight), dot(Q, uUp)); c -= dp * (0.45 * dot(c, dp) + uTime * 9.0);   // (metres across the view, stretched along the jet: by the place along its axis the pattern tore the picture to shreds when one looks along the jet)
    c = (c + vec2(uTime * 0.9, float(i) * 3.7 - uTime * 1.7)) / 64.0; vec2 m = vec2(texture(uNoise, c * 2.2).g, texture(uNoise, c * 2.2 + 0.37).g) - 0.5 + 0.4 * (vec2(texture(uNoise, c * 4.7 + 0.31).g, texture(uNoise, c * 4.7 + 0.71).g) - 0.5); e *= clamp((d - t) / 60.0, 0.0, 1.0); m *= e * 0.0030; jet += m / max(1.0, length(m) * t / 0.07); soft = max(soft, min(e * 0.0012, e * 0.13 / t)); from = max(from, t);   // (small and quick: at most 7 cm beside its place in cells of half a metre, and what lies behind goes soft by up to 13 cm; with 0.3 m in cells of a metre a straight edge became a snake)
  }
  if (from > 0.0) { float hi = 2.0 * uTan.y * 0.0022; jet /= max(1.0, length(jet) / hi); soft = min(soft, hi); vec2 j = vUV + jet / (2.0 * uTan), e = 2.5 / vec2(textureSize(uAux, 0)); if (min(min(texture(uAux, j + e).r, texture(uAux, j - e).r), min(texture(uAux, j + vec2(e.x, -e.y)).r, texture(uAux, j + vec2(-e.x, e.y)).r)) > from + 8.0) off += jet; else soft = 0.0; }   // (never what stands beside or in front of the jet)
  vec2 at = vUV + off / (2.0 * uTan), sr = soft / (2.0 * uTan); o = texture(uColor, at); if (soft > 0.0) { o *= 0.2; for (int i = 0; i < 4; i++) { float g = float(i) * 1.5708 + uTime * 37.0; o += 0.2 * texture(uColor, at + sr * vec2(cos(g), sin(g))); } }
}`;
// how much of the sun's disc is in the clear (0..1), one pixel
const SUNVIS_FS = `out vec4 o; uniform sampler2D uAux; uniform vec2 uSun; uniform vec2 uSunR; uniform float uW;
void main(){ float s = 0.0; for (int i = 0; i < 48; i++) { float r = sqrt((float(i) + 0.5) / 48.0), a = float(i) * 2.399963; vec2 q = uSun + uSunR * r * vec2(cos(a), sin(a)); if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) s += step(50000.0, textureLod(uAux, q, 0.0).r); else s += 1.0; } o = vec4(s / 48.0 * uW); }`;

// the first step of the glare pyramid (the renderer's DOWN_FS, js/shaders/post.js) with a knee: a pixel gives light to the glare by v^2 / (v^2 + K^2), v = its light x exposure (white paint in the sun: 1). So the
// glare comes from the sun, lamps, glints and the sky beside the sun, and white paint or a bright apron no longer lies as milk over dark panes, tyres and shaded bellies beside it. What an even
// surface loses that way it gets back as its own light (FILM_FS, uLevels), so its brightness does not depend on the knee. Idea: Hayward's bloom knee, claude/hwd-live-3d@hwd3d/js/shaders/post.js
const KNEE_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uExp, uKnee;
vec3 s(float x, float y){ vec4 c = texture(uSrc, vUV + uTexel * vec2(x, y)); vec3 v = c.rgb / max(c.a, 1e-4); float l = dot(v, vec3(0.2126, 0.7152, 0.0722)) * uExp; return v * (l * l / (l * l + uKnee * uKnee)); }
void main(){
  vec3 r = s(0., 0.) * 0.125 + (s(-2., 2.) + s(2., 2.) + s(-2., -2.) + s(2., -2.)) * 0.03125 + (s(0., 2.) + s(-2., 0.) + s(2., 0.) + s(0., -2.)) * 0.0625 + (s(-1., 1.) + s(1., 1.) + s(-1., -1.) + s(1., -1.)) * 0.125;
  r *= 1.0 / (1.0 + dot(r, vec3(0.2126, 0.7152, 0.0722)) * 0.006); o = vec4(min(r, vec3(3000.0)), 1.0);
}`;

const FILM_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uColor; uniform sampler2D uBloom; uniform sampler2D uVis; uniform vec2 uRes;
uniform float uExposure, uBloomMix, uVignette, uGrain, uSeed, uContrast, uSat, uShoulder, uFlare; uniform vec3 uBalance, uShadowTint, uHighTint, uSunCol; uniform vec2 uSun; uniform vec2 uVeil; uniform float uToe, uSharp, uRaw, uWarm, uKnee, uLevels, uHue;
vec3 pic(vec2 uv){ vec4 c = texture(uColor, uv); return c.rgb / max(c.a, 1e-4); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Film has no pure colours: every layer sees a little of its neighbours' light (uMix, js: LAYERS). So what is very bright becomes white by way of paler tints, never a hard yellow or green
uniform mat3 uMix, uUnmix;
// scene light -> display light: a power curve that keeps 0.18 at 0.18 and bends over a long shoulder to white at uShoulder
vec3 tone(vec3 c){ const float g = 0.18; vec3 x = pow(max(c, vec3(1e-7)) / g, vec3(uContrast)); float w = pow(uShoulder / g, uContrast), b = w * (1.0 - g) / (g * w - 1.0); return g * (1.0 + b) * x / (x + b); }
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 uv = vUV, dc = uv - 0.5; float asp = uRes.x / uRes.y, r2 = dot(dc * vec2(asp, 1.0), dc * vec2(asp, 1.0)) / (0.25 * (asp * asp + 1.0));
  vec3 col = pic(uv); vec2 px = 1.0 / uRes;
  if (uSharp > 0.0) { vec3 a = pic(uv + vec2(px.x, 0.0)), b = pic(uv - vec2(px.x, 0.0)), c = pic(uv + vec2(0.0, px.y)), d = pic(uv - vec2(0.0, px.y)); vec3 lo = min(col, min(min(a, b), min(c, d))), hi = max(col, max(max(a, b), max(c, d))); col = clamp(col + (col - 0.25 * (a + b + c + d)) * uSharp, lo, hi); }   // (never beyond its neighbours: no halos)
  vec3 bl = texture(uBloom, uv).rgb; if (uKnee > 0.0) { float y0 = lum(col), l = y0 * uExposure; col *= 1.0 + uBloomMix * uLevels * uKnee * uKnee / (l * l + uKnee * uKnee) / (1.0 + y0 * 0.006); } col += bl * uBloomMix;
  if (uVeil.x > 0.0) {   // light of the sun scattered in the lens, by how much of its disc is seen: 1 / (angle squared), a few parts in a hundred of all its light; and two faint reflections
    float vis = texelFetch(uVis, ivec2(0), 0).r; vec2 d = (uv - uSun) * vec2(asp, 1.0); float q = dot(d, d);
    vec3 v = uSunCol * uVeil.x / (q * uVeil.y * uVeil.y + 4.0e-5); vec2 m = vec2(0.5) - (uSun - 0.5);
    for (int i = 0; i < 2; i++) { vec2 g = mix(vec2(0.5), m, i == 0 ? 0.45 : 1.15); float e = length((uv - g) * vec2(asp, 1.0)) / (i == 0 ? 0.035 : 0.09); v += uSunCol * (i == 0 ? vec3(0.5, 0.9, 0.7) : vec3(0.9, 0.55, 0.45)) * 0.006 * uFlare * smoothstep(1.0, 0.6, e) * (0.6 + 0.4 * e); }
    col += v * vis;
  }
  col *= uExposure * uBalance * (1.0 - uVignette * smoothstep(0.1, 1.05, r2));
  if (uRaw > 0.5) { o = vec4(clamp(log2(max(col, vec3(1e-7))) / 20.0 + 0.6, 0.0, 1.0) + (hash12(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); return; }   // (option raw: the light before the film, to try grades with outside the browser: 2^(20 v - 12))
  { float q = clamp(col.g / max(col.r, 1e-5), 0.0, 1.0); col.g += uWarm * max(col.r - col.g, 0.0) * q * q * 2.0; }          // (the green layer of film and the green pixels of a camera see some red light too: white paint in a red sun turns cream, not pink. Red paint and the red sky stay)
  col += uToe * 0.18 * exp(-lum(col) * 40.0) * uShadowTint;                                                       // open shadows: a little of the sky's colour
  vec3 src = col; col = uUnmix * tone(uMix * max(col, 0.0));
  // a curve for every layer presses the strongest one most, so a blue drifts towards cyan as it gets brighter (sky and glass at 4 times white: 20 to 25 degrees). For colours with blue over green over red
  // the green goes uHue of the way back to its place between the other two, and half of the brightness that costs is made up; the step fades out towards cyan, violet and grey, so a sky keeps its gradient
  // (after the display curve of San Francisco, wf/scene@d9b60f3b sfo3d/js/three/engine.js). In numbers: tools/film/grade.mjs
  { float B = max(src.b, 1e-6), bg = (src.b - src.g) / B, gr = (src.g - src.r) / B, k = smoothstep(0.0, 0.15, bg) * smoothstep(0.0, 0.15, gr) * uHue, y0 = lum(col); vec3 e = vec3(col.r, mix(col.g, mix(col.r, col.b, gr / max(bg + gr, 1e-6)), k), col.b); col = e * mix(1.0, y0 / max(lum(e), 1e-6), 0.5); }
  float y = lum(col); col = mix(vec3(y), col, uSat * mix(1.0, 0.86, smoothstep(0.75, 1.0, y)) * mix(0.55, 1.0, smoothstep(0.0, 0.16, y))); col *= mix(uShadowTint, uHighTint, smoothstep(0.0, 0.55, y));   // (little colour in deep shadows, as film and cameras give)
  { float l = lum(col), r = min(col.r, min(col.g, col.b)) / max(l, 1e-5); col = l + (col - l) * min((1.0 - 0.5 * (r + sqrt(r * r + 0.0225))) / max(1.0 - r, 1e-3), 1.0); }   // (a colour purer than a screen can show gives way gently: cut off at zero, the red sky had a hard edge where its blue began)
  col = max(col, 0.0); col = min(col, 0.88) + 0.12 * (1.0 - exp(-max(col - 0.88, 0.0) / 0.12));                            // (no channel runs into its end: a yellow sky keeps its gradient)
  col = toSRGB(col); vec2 gp = gl_FragCoord.xy + vec2(mod(uSeed, 61.0) * 37.0, mod(uSeed, 53.0) * 71.0); float g = hash12(gp) + hash12(gp + 191.7) - 1.0, ys = lum(col); col += g * uGrain * (0.35 + 1.3 * sqrt(max(ys * (1.0 - ys), 0.0))); col += (hash12(gp * 1.37 + 17.0) - 0.5) / 255.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// what the three layers of the film see of each other (rows: red, green, blue layer; the idea and the shares are those of the AgX curve) and its inverse
export const LAYERS = [[0.8424, 0.0784, 0.0792], [0.0423, 0.8785, 0.0792], [0.0423, 0.0784, 0.8793]];
const inv3 = (m) => { const [[a, b, c], [d, e, f], [g, h, i]] = m, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); return [[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]].map(r => r.map(v => v / D)); }, col3 = (m) => [0, 1, 2].flatMap(c => [0, 1, 2].map(r => m[r][c]));
/** how much of its hue a bright blue gets back after the curve (0: none; see FILM_FS uHue) */
export const HUE = 0.6;
const MIX = col3(LAYERS), UNMIX = col3(inv3(LAYERS));
// balance: white balance; contrast: slope of the curve at mid grey; shoulder: the scene light (18 % grey = 0.18) that becomes white; toe: light added to the deepest shadows
export const GRADES = {
  day: { balance: [0.97, 1.0, 1.09], contrast: 1.5, shoulder: 9, sat: 1.14, warm: 0.04, toe: 0.008, shadow: [1.0, 1.0, 1.0], high: [1.01, 1.0, 0.99], ev: -0.35 },
  sunset: { balance: [1.0, 1.02, 1.07], contrast: 1.6, shoulder: 12, sat: 1.07, warm: 0.12, toe: 0.006, shadow: [1.01, 1.0, 0.98], high: [1.01, 1.0, 0.98], ev: -0.12 },
  dusk: { balance: [1.0, 1.01, 1.03], contrast: 1.5, shoulder: 12, sat: 1.05, warm: 0.05, toe: 0.01, shadow: [0.98, 1.0, 1.03], high: [1.02, 1.0, 0.97], ev: -0.2 },
};

export class FilmPost {
  constructor(R, opts = {}) {
    this.R = R; this.opts = { taps: 9, dofTaps: 56, vignette: 0.2, grain: 0.014, bloom: 0.014, knee: 2, glint: 3, hue: HUE, sharp: 0.35, ...opts }; const P = (fs) => new Program(POST_VS, fs);
    this.p = { vel: P(VEL_FS), tile: P(TILE_FS), neigh: P(NEIGH_FS), mb: P(MB_FS), half: P(HALF_FS), dof: P(DOF_FS), glint: P(GLINT_FS), add: P(ADD_FS), knee: P(KNEE_FS), vis: P(SUNVIS_FS), heat: P(HEAT_FS), film: P(FILM_FS) };
    this.vis = new FBO(1, 1, [HN()], null); this.frame = null; this.W = 0; this.OW = opts.OW || 0; this.OH = opts.OH || 0; this.scale = opts.scale || 1;
  }
  size() {
    const { W, H } = this.R; if (W === this.W && H === this.H) return; for (const k of ['vel', 'tx', 'ty', 'tn', 'mb', 'dx', 'dy', 'dn', 'half', 'dof', 'lim', 'acc', 'air', 'out']) if (this[k]) this[k].dispose(); this.W = W; this.H = H; this.K = Math.max(8, Math.round(W / 64));
    const c = (a) => Math.ceil(a / this.K); this.vel = new FBO(W, H, [HN()], null); this.tx = new FBO(c(W), H, [HN()], null); this.ty = new FBO(c(W), c(H), [HN()], null); this.tn = new FBO(c(W), c(H), [HN()], null); this.mb = new FBO(W, H, [HF()], null);
    this.half = new FBO((W + 1) >> 1, (H + 1) >> 1, [HN(), HN()], null); this.dof = new FBO(W, H, [HF()], null); this.lim = new FBO(W, H, [HN(), HN()], null); this.KD = Math.ceil(0.02 * 1.6 * H / 2) + 2; { const h = this.half, c = (a) => Math.ceil(a / this.KD); this.dx = new FBO(c(h.w), h.h, [HN()], null); this.dy = new FBO(c(h.w), c(h.h), [HN()], null); this.dn = new FBO(c(h.w), c(h.h), [HN()], null); } this.acc = new FBO(this.OW || W, this.OH || H, [HF()], null); this.air = new FBO(this.OW || W, this.OH || H, [HF()], null); this.out = new FBO(this.OW || W, this.OH || H, [{ internal: gl.RGBA8 }], null);
  }
  finish(R, C, t, post) {
    this.size(); const F = this.frame, p = this.p, res = [R.W, R.H]; let src = R.resColor.tex[0]; const aux = R.resAux.tex[0], n = F.n || 1; gl.disable(gl.BLEND);
    const disc = F.blur * 0.02 * R.H, tile = (src, k) => { this.dx.bind(); p.tile.use().setAll({ uSrc: src, uK: k }); gl.uniform2i(p.tile.u.uDir.loc, 1, 0); fullscreen(); this.dy.bind(); p.tile.use().setAll({ uSrc: this.dx.tex[0], uK: k }); gl.uniform2i(p.tile.u.uDir.loc, 0, 1); fullscreen(); this.dn.bind(); p.neigh.use().setAll({ uSrc: this.dy.tex[0] }); fullscreen(); };   // blur 1: the far background as discs of 4 % of the picture's height
    if (disc > 0.6) {
      const lens = { uFocus: F.focus, uDisc: disc }; this.half.bind(); p.half.use().setAll({ uColor: src, uAux: aux, ...lens }); fullscreen(); tile(this.half.tex[1], this.KD);
      this.dof.bind(); p.dof.use().setAll({ uColor: src, uAux: aux, uHalf: this.half.tex[0], uHalfD: this.half.tex[1], uNear: this.dn.tex[0], uK: this.KD, uRes: res, uTaps: Math.round(this.opts.dofTaps * Math.min(1, 0.35 + disc / (0.02 * R.H)) * (n > 1 ? 1 : 2)), uSeed: F.i, ...lens }); fullscreen(); src = this.dof.tex[0]; R._sync('dof');
    }
    if (F.shutter > 0) {
      this.vel.bind(); p.vel.use().setAll({ uAux: aux, uRes: res, uShutter: F.shutter, uMax: 2 * this.K, uN: n }); fullscreen();
      this.tx.bind(); p.tile.use().setAll({ uSrc: this.vel.tex[0], uDir: [1, 0], uK: this.K }); gl.uniform2i(p.tile.u.uDir.loc, 1, 0); fullscreen();
      this.ty.bind(); p.tile.use().setAll({ uSrc: this.tx.tex[0], uK: this.K }); gl.uniform2i(p.tile.u.uDir.loc, 0, 1); fullscreen();
      this.tn.bind(); p.neigh.use().setAll({ uSrc: this.ty.tex[0] }); fullscreen();
      this.mb.bind(); p.mb.use().setAll({ uColor: src, uVel: this.vel.tex[0], uNeigh: this.tn.tex[0], uRes: res, uK: this.K, uTaps: this.opts.taps, uSeed: F.i, uJit: this.scale > 0.999 && F.jitter ? F.jitter : [0, 0] }); fullscreen(); src = this.mb.tex[0]; R._sync('mblur');
    }
    if (F.i === 0) { this.acc.bind(); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); this.vis.bind(); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); }
    this.lim.bind(); p.glint.use().setAll({ uColor: src, uExp: F.exposure * 2 ** (GRADES[F.grade] || GRADES.day).ev, uTimes: this.opts.glint }); fullscreen();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.acc.bind(); p.add.use().setAll({ uColor: this.lim.tex[0], uSpot: this.lim.tex[1], uW: 1 / n, uScale: this.scale, uJit: F.jitter || [0, 0] }); fullscreen();
    if (F.sun) { this.vis.bind(); p.vis.use().setAll({ uAux: aux, uSun: F.sun.uv, uSunR: F.sun.r, uW: F.sun.on / n }); fullscreen(); }
    gl.disable(gl.BLEND); R._sync('add'); if (F.i < n - 1) return;
    // the frame is complete: glare (the renderer's own pyramid), then the film stage
    let full = this.acc.tex[0]; if (F.heat) {
      const H = F.heat, r = [C.dir[1] * C.up[2] - C.dir[2] * C.up[1], C.dir[2] * C.up[0] - C.dir[0] * C.up[2], C.dir[0] * C.up[1] - C.dir[1] * C.up[0]], l = Math.hypot(...r), R1 = r.map(v => v / l), U1 = [R1[1] * C.dir[2] - R1[2] * C.dir[1], R1[2] * C.dir[0] - R1[0] * C.dir[2], R1[0] * C.dir[1] - R1[1] * C.dir[0]], ty = Math.tan(C.fov / 2);
      this.air.bind(); p.heat.use().setAll({ uColor: full, uAux: aux, uNoise: R.env.noiseTex, uTan: [ty * this.acc.w / this.acc.h, ty], uCamPos: C.pos, uDir: C.dir, uRight: R1, uUp: U1, uGround: H.ground, uGroundY: H.groundY, uTime: H.t, uJet: H.jets, uN: H.n }); fullscreen(); full = this.air.tex[0]; R._sync('heat');
    }
    let s = full; const D = R.down, U = R.up, ow = this.acc.w, oh = this.acc.h; const G = GRADES[F.grade] || GRADES.day, ex = F.exposure * 2 ** G.ev, K = this.opts.knee; D.forEach((f, i) => { f.bind(); if (!i && K > 0) { p.knee.use().setAll({ uSrc: s, uTexel: [1 / ow, 1 / oh], uExp: ex, uKnee: K }); fullscreen(); s = f.tex[0]; return; } R.post.down.use().setAll({ uSrc: s, uTexel: [1 / (i ? D[i - 1].w : ow), 1 / (i ? D[i - 1].h : oh)], uFirst: i ? 0 : 0.3 }); fullscreen(); s = f.tex[0]; });   // (lamps and the sun keep more of their light for the glare than in the app)
    let u = s; for (let i = D.length - 2; i >= 0; i--) { U[i].bind(); R.post.up.use().setAll({ uSrc: u, uBase: D[i].tex[0], uTexel: [1 / D[i + 1].w, 1 / D[i + 1].h], uMix: 1 }); fullscreen(); u = U[i].tex[0]; }
    const L = R.light.sunColor; this.out.bind();
    p.film.use().setAll({ uColor: full, uBloom: u, uVis: this.vis.tex[0], uRes: [ow, oh], uSharp: this.opts.sharp, uRaw: this.opts.raw ? 1 : 0, uExposure: ex, uKnee: K, uLevels: D.length, uHue: this.opts.hue, uBloomMix: this.opts.bloom * (1 + 1.2 * F.flare), uVignette: this.opts.vignette, uGrain: this.opts.grain, uSeed: F.seed || 0, uContrast: G.contrast, uMix: MIX, uUnmix: UNMIX, uSat: G.sat, uShoulder: G.shoulder,
      uToe: G.toe, uWarm: G.warm || 0, uFlare: F.flare, uVeil: F.sun && F.sun.on ? [6e-4 * (0.6 + 1.6 * F.flare), F.sun.tall] : [0, 1], uBalance: G.balance, uShadowTint: G.shadow, uHighTint: G.high, uSunCol: L, uSun: F.sun ? F.sun.uv : [0, 0] }); fullscreen(); R._sync('final');
  }
}
