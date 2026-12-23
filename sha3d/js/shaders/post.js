// forked from sfo3d@e3218d6 js/shaders/post.js
export const POST_VS = `
layout(location=0) in vec3 aPos; out vec2 vUV;
void main(){ vUV = aPos.xy * 0.5 + 0.5; gl_Position = vec4(aPos.xy, 0.0, 1.0); }`;

export const MBLUR_FS = `
in vec2 vUV; out vec4 o;
uniform sampler2D uColor; uniform sampler2D uAux; uniform vec2 uTexel; uniform float uShutter; uniform float uMaxPx;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec4 aux = texture(uAux, vUV);
  vec2 v = aux.gb * uShutter;
  vec2 vpx = v / uTexel; float l = length(vpx);
  if (l > uMaxPx) v *= uMaxPx / l;
  if (l < 0.6) { o = texture(uColor, vUV); return; }
  vec3 acc = vec3(0); float wsum = 0.0;
  const int N = 10; float j = hash12(gl_FragCoord.xy) - 0.5;
  float d0 = aux.r;
  for (int i = 0; i < N; i++) {
    float t = (float(i) + 0.5 + j) / float(N) - 0.5;
    vec2 uv = vUV - v * t;
    vec4 a2 = texture(uAux, uv);
    // avoid smearing stationary background over moving foreground: weight by depth & velocity similarity
    float w = 1.0;
    if (a2.r > d0 * 1.05) w = clamp(length(a2.gb) / max(length(aux.gb), 1e-5), 0.0, 1.0) * 0.8 + 0.2;
    acc += texture(uColor, uv).rgb * w; wsum += w;
  }
  o = vec4(acc / wsum, 1.0);
}`;

// Less light from the sky where something stands in its way (high and ultra tiers; js/renderer.js occlude), half size. Two parts:
// (1) from the distances around a pixel: pairs of points on both sides of it; where the pixel lies behind the straight line between them it sits in a fold
//     (1 / depth is linear on a flat surface, so a plane seen at any slant gives nothing), at two sizes, 0.3 m and 1.2 m;
// (2) the ground under the aircraft nearby, exactly: fuselage and engines as round bars, the wings as plates: the share of the sky a long bar hides from a point on
//     the ground is (sin b - sin a) / 2 between the angles a and b, measured from straight up, at which it begins and ends.
// It takes light from sky and ground only: uAux.a says how much of the light on a surface that is. Out: factor, depth.
export const AO_MAX = 4;
export const AO_FS = `
out vec4 o; uniform sampler2D uAux; uniform vec2 uRes; uniform vec2 uTan; uniform vec3 uCamPos, uDir, uRight, uUp; uniform float uSeed, uGroundY, uZenith; uniform int uN, uFew; uniform vec4 uA[${4 * 4}];
vec2 zAt(ivec2 q){ vec2 n = ((vec2(q) + 0.5) / uRes * 2.0 - 1.0) * uTan; float z = texelFetch(uAux, q, 0).r / length(vec3(n, 1.0)); return vec2(z, uCamPos.y + (uDir.y + uRight.y * n.x + uUp.y * n.y) * z); }   // depth, height
float bar(float x, float h, float r, float along, float a, float b){ float s = length(vec2(x, h)), m = atan(x, h), w = asin(min(r / max(s, r * 1.001), 1.0)); float e = 0.5 * ((b - along) / length(vec2(b - along, s)) - (a - along) / length(vec2(a - along, s))); return 0.5 * (sin(min(m + w, 1.5708)) - sin(max(m - w, -1.5708))) * max(e, 0.0); }
void main(){
  ivec2 p = min(ivec2(gl_FragCoord.xy) * 2, ivec2(uRes) - 1); vec4 a = texelFetch(uAux, p, 0); vec2 n = (vec2(p) + 0.5) / uRes * 2.0 - 1.0; vec3 v = vec3(n * uTan, 1.0); float k = length(v), z = a.r / k; o = vec4(1.0, z, 0.0, 1.0);
  if (a.r > 1500.0 || a.a < 0.03) return;
  vec3 P = uCamPos + (uDir + uRight * v.x + uUp * v.y) * z; float low = P.y < uGroundY + 0.12 ? uGroundY + 0.12 : -1e9;   // (ground among ground: painted lines lie a little above it and are no folds)
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uSeed), occ = 0.0, sum = 0.0;
  for (int s = uFew == 1 && uSeed >= 0.5 ? 1 : 0; s < (uFew == 1 && uSeed < 0.5 ? 1 : 2); s++) {      // (film: every sub-frame one of the two sizes)
    float R = s == 0 ? 0.3 : 1.2, px = R / (2.0 * z * uTan.y) * uRes.y; if (px < 1.5) continue; px = min(px, uRes.y * 0.10);
    for (int i = 0; i < 3; i++) {
      float t = (float(i) + j) * 1.0471976 + float(s) * 0.5, q = 0.35 + 0.65 * fract(j * 7.0 + float(i) * 0.618), r = px * q; vec2 d = vec2(cos(t), sin(t)) * r; ivec2 e = ivec2(round(d)), hi = ivec2(uRes) - 1; vec2 q1 = zAt(clamp(p + e, ivec2(0), hi)), q2 = zAt(clamp(p - e, ivec2(0), hi)); float z1 = q1.x, z2 = q2.x; sum += 1.0; if (max(q1.y, q2.y) < low) continue;
      if (abs(z1 - z) > 3.0 * R || abs(z2 - z) > 3.0 * R) continue; float w = r / uRes.y * 2.0 * z * uTan.y, c = z - 2.0 * z1 * z2 / (z1 + z2) - 0.008 - z * 0.0032;   // (the distances have 11 bits: a step is up to 0.001 of them)
      occ += clamp(c / w, 0.0, 1.2);
    }
  }
  float f = 1.0 - 0.75 * clamp(sum > 0.0 ? 1.7 * occ / sum : 0.0, 0.0, 1.0);
  if (abs(P.y - uGroundY) < 0.06 + 0.0015 * a.r) for (int i = 0; i < uN; i++) {
    vec4 A = uA[i * 4], B = uA[i * 4 + 1], C = uA[i * 4 + 2], E = uA[i * 4 + 3];   // A: nose (x, height of the axis, z), length; B: axis (x, z), radius, half span; C: root leading edge behind the nose, root chord, tip chord, tangent of the sweep; E: wing height, engine across, engine behind the nose, engine radius
    vec2 g = P.xz - A.xz; float s = -dot(g, B.xy), t = abs(dot(g, vec2(-B.y, B.x))); if (s < -30.0 || s > A.w + 30.0 || t > B.w + 25.0) continue; float hy = P.y, h = max(A.y - hy, B.z), sky = 1.0;
    sky *= 1.0 - bar(t, h, B.z, s, 0.03 * A.w, 0.90 * A.w);
    float u = clamp(t / B.w, 0.0, 1.0), le = C.x + C.w * u * B.w, ch = mix(C.y, C.z, u), hw = E.x + 0.06 * t - hy, x0 = (s - le) / hw, x1 = (s - le - ch) / hw, tip = 0.5 + 0.5 * (B.w - t) / length(vec2(B.w - t, hw)); sky *= 1.0 - 0.5 * abs(x0 / sqrt(1.0 + x0 * x0) - x1 / sqrt(1.0 + x1 * x1)) * tip * smoothstep(0.0, B.z * 1.2, t);
    if (E.w > 0.0) sky *= 1.0 - bar(t - E.y, max(E.x - 0.75 * E.w - hy, E.w), E.w, s, E.z, E.z + 4.2 * E.w);
    f *= pow(clamp(sky, 0.08, 1.0), uZenith);   // (towards evening most of the sky's light comes from low down and gets in under the aircraft)
  }
  o.r = 1.0 - a.a * (1.0 - f);
}`;
// ... laid over the picture (multiplied): from the nine nearest points of the half-size one those of the same distance
export const AO_UP_FS = `
out vec4 o; uniform sampler2D uAo; uniform sampler2D uAux; uniform vec2 uRes; uniform vec2 uTan; uniform vec3 uBounce; uniform int uFew;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(uAo, 0) - 1; float d = texelFetch(uAux, p, 0).r; if (d > 1500.0) discard; float z = d / length(vec3((gl_FragCoord.xy / uRes * 2.0 - 1.0) * uTan, 1.0));
  ivec2 b = uFew == 1 ? (p - 1) / 2 : p / 2 - 1; int n = uFew == 1 ? 2 : 3; float s = 1e-5, w = 1e-5;   // (film: four, the sub-frames add up)
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { vec2 t = texelFetch(uAo, clamp(b + ivec2(i, j), ivec2(0), hi), 0).rg; float k = (t.g - z) / (0.012 * z + 0.015); k = 1.0 / (1.0 + k * k * k * k); s += t.r * k; w += k; }
  o = vec4(1.0 - (1.0 - s / w) * (1.0 - uBounce), 1.0);   // (what stands in the way is lit too: by the ground around it, which is warmer than the sky)
}`;

export const DOWN_FS = `
in vec2 vUV; out vec4 o; uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uFirst;
vec3 s(vec2 uv){ vec3 c = texture(uSrc, uv).rgb; return c; }
void main(){
  vec2 t = uTexel;
  vec3 a = s(vUV + t * vec2(-2, 2)), b = s(vUV + t * vec2(0, 2)), c = s(vUV + t * vec2(2, 2));
  vec3 d = s(vUV + t * vec2(-2, 0)), e = s(vUV), f = s(vUV + t * vec2(2, 0));
  vec3 g = s(vUV + t * vec2(-2, -2)), h = s(vUV + t * vec2(0, -2)), i = s(vUV + t * vec2(2, -2));
  vec3 j = s(vUV + t * vec2(-1, 1)), k = s(vUV + t * vec2(1, 1)), l = s(vUV + t * vec2(-1, -1)), m = s(vUV + t * vec2(1, -1));
  vec3 r = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  if (uFirst > 0.0) { float lum = dot(r, vec3(0.2126, 0.7152, 0.0722)); r *= 1.0 / (1.0 + lum * 0.02 * uFirst); r = min(r, vec3(3000.0)); }
  o = vec4(r, 1.0);
}`;

export const UP_FS = `
in vec2 vUV; out vec4 o; uniform sampler2D uSrc; uniform sampler2D uBase; uniform vec2 uTexel; uniform float uMix;
void main(){
  vec2 t = uTexel;
  vec3 r = texture(uSrc, vUV).rgb * 4.0;
  r += (texture(uSrc, vUV + vec2(t.x, 0)).rgb + texture(uSrc, vUV - vec2(t.x, 0)).rgb + texture(uSrc, vUV + vec2(0, t.y)).rgb + texture(uSrc, vUV - vec2(0, t.y)).rgb) * 2.0;
  r += texture(uSrc, vUV + t).rgb + texture(uSrc, vUV - t).rgb + texture(uSrc, vUV + vec2(t.x, -t.y)).rgb + texture(uSrc, vUV + vec2(-t.x, t.y)).rgb;
  r /= 16.0;
  o = vec4(texture(uBase, vUV).rgb + r * uMix, 1.0);
}`;

export const FINAL_FS = `
in vec2 vUV; out vec4 o;
uniform sampler2D uColor; uniform sampler2D uBloom; uniform sampler2D uOverlay;
uniform float uExposure; uniform float uExposureLo; uniform float uBloomMix; uniform float uTime; uniform float uVignette; uniform float uGrain;
uniform vec3 uLift; uniform vec3 uGain; uniform float uSat; uniform float uFade; uniform vec2 uRes;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 ACES(vec3 c){
  const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = inM * c; c = RRTAndODTFit(c); c = outM * c; return clamp(c, 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 uv = vUV;
  // subtle chromatic aberration at edges
  vec2 dc = uv - 0.5; float r2 = dot(dc, dc);
  vec3 col;
  col.r = texture(uColor, uv - dc * 0.0012 * r2).r;
  col.g = texture(uColor, uv).g;
  col.b = texture(uColor, uv + dc * 0.0012 * r2).b;
  col += texture(uBloom, uv).rgb * uBloomMix;
  // two exposures [inf]: uExposureLo for the ground and everything as dark as it, uExposure for bright parts (the sky near a low sun, sunlit
  // walls), changing over where the ground's exposure gives 0.35; equal by day and at night (js/live/app.js expose). Brighter stays brighter as
  // long as Lo - Hi < 8 x Hi
  { float x = dot(col, vec3(0.2126, 0.7152, 0.0722)) * uExposureLo / 0.35; col *= uExposure + (uExposureLo - uExposure) / (1.0 + x * x); }
  // grade
  col = col * uGain + uLift;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(vec3(l), col, uSat * mix(0.7, 1.0, smoothstep(0.0, 0.2, l)));   // (film and cameras hold less colour in deep shadows)
  col = ACES(col);
  col *= 1.0 - uVignette * smoothstep(0.15, 0.85, r2 * 1.6);
  col = toSRGB(col);
  float g = hash12(gl_FragCoord.xy + fract(uTime * 17.13) * 1000.0) - 0.5;
  col += g * uGrain;
  vec4 ov = texture(uOverlay, vec2(uv.x, 1.0 - uv.y));
  col = mix(col, ov.rgb, ov.a);
  col *= uFade;
  // ordered dither to avoid banding
  col += (hash12(gl_FragCoord.xy * 1.37) - 0.5) / 255.0;
  o = vec4(col, 1.0);
}`;
