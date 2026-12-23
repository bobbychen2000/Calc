// Less light from the sky where something stands in its way (high and ultra tiers; js/renderer.js occlude), half size (moved here from js/shaders/post.js). Two parts:
// (1) from the distances around a pixel: pairs of points on both sides of it; where the pixel lies behind the straight line between them it sits in a fold
//     (1 / depth is linear on a flat surface, so a plane seen at any slant gives nothing), at two sizes, 0.3 m and 1.2 m;
// (2) the ground under the aircraft nearby, exactly: fuselage and engines as round bars, the wings as plates: the share of the sky a long bar hides from a point on
//     the ground is (sin b - sin a) / 2 between the angles a and b, measured from straight up, at which it begins and ends.
// Every pixel asks three pairs per size. Their angles and distances come from a square of 4 x 4 pixels that repeats, and AO_MIX_FS takes the mean of 4 x 4: so each pixel ends with all
// 48 pairs and nothing of the pattern is left. (Before, noise with diagonal lines went through a filter of 2 x 2: ripples on fuselage and wing beside anything standing in front of them.)
// Out: what is left of the light, depth, 1 = worked out.
export const AO_MAX = 4;
export const AO_FS = `
out vec4 o; uniform sampler2D uAux; uniform vec2 uRes; uniform vec2 uTan; uniform vec3 uCamPos, uDir, uRight, uUp; uniform float uGroundY, uZenith; uniform vec2 uSub; uniform int uN; uniform vec4 uA[${4 * 4}];
vec2 zAt(ivec2 q){ vec2 n = ((vec2(q) + 0.5) / uRes * 2.0 - 1.0) * uTan; float z = texelFetch(uAux, q, 0).r / length(vec3(n, 1.0)); return vec2(z, uCamPos.y + (uDir.y + uRight.y * n.x + uUp.y * n.y) * z); }   // depth, height
float bar(float x, float h, float r, float along, float a, float b){ float s = length(vec2(x, h)), m = atan(x, h), w = asin(min(r / max(s, r * 1.001), 1.0)); float e = 0.5 * ((b - along) / length(vec2(b - along, s)) - (a - along) / length(vec2(a - along, s))); return 0.5 * (sin(min(m + w, 1.5708)) - sin(max(m - w, -1.5708))) * max(e, 0.0); }
void main(){
  ivec2 p = min(ivec2(gl_FragCoord.xy) * 2, ivec2(uRes) - 1); vec4 a = texelFetch(uAux, p, 0); vec2 n = (vec2(p) + 0.5) / uRes * 2.0 - 1.0; vec3 v = vec3(n * uTan, 1.0); float k = length(v), z = a.r / k; o = vec4(1.0, z, 0.0, 1.0);
  if (a.r > 1500.0 || a.a < 0.03) return;
  vec3 P = uCamPos + (uDir + uRight * v.x + uUp * v.y) * z; float low = P.y < uGroundY + 0.12 ? uGroundY + 0.12 : -1e9;   // (ground among ground: painted lines lie a little above it and are no folds)
  ivec2 g4 = ivec2(gl_FragCoord.xy); int x4 = g4.x ^ g4.y, few = uSub.y > 3.5 ? 1 : 0, s0 = few == 1 ? int(uSub.x) & 1 : 0;      // (film: every sub-frame one of the two sizes, its angles between those of the others)
  float j = (float((x4 & 1) * 8 + (g4.y & 1) * 4 + (x4 & 2) + (g4.y >> 1 & 1)) + (few == 1 ? (floor(uSub.x * 0.5) + 0.5) / ceil(uSub.y * 0.5) : (uSub.x + 0.5) / uSub.y)) / 16.0, occ = 0.0, sum = 0.0;
  for (int s = s0; s < (few == 1 ? s0 + 1 : 2); s++) {
    float R = s == 0 ? 0.3 : 1.2, px = R / (2.0 * z * uTan.y) * uRes.y; if (px < 1.5) continue; px = min(px, uRes.y * 0.10);
    for (int i = 0; i < 3; i++) {
      float t = (float(i) + j) * 1.0471976 + float(s) * 0.5, q = 0.35 + 0.65 * fract(j * 7.0 + float(i) * 0.618), r = px * q; vec2 d = vec2(cos(t), sin(t)) * r; ivec2 e = ivec2(round(d)), hi = ivec2(uRes) - 1; vec2 q1 = zAt(clamp(p + e, ivec2(0), hi)), q2 = zAt(clamp(p - e, ivec2(0), hi)); float z1 = q1.x, z2 = q2.x; sum += 1.0; if (max(q1.y, q2.y) < low) continue;
      float gap = max(abs(z1 - z), abs(z2 - z)) / R; if (gap > 2.5) continue; float w = r / uRes.y * 2.0 * z * uTan.y, c = z - 2.0 * z1 * z2 / (z1 + z2) - 0.008 - z * 0.0032;   // (the distances have 11 bits: a step is up to 0.001 of them)
      occ += clamp(c / w, 0.0, 1.2) * (1.0 - smoothstep(1.0, 2.5, gap));                                // (what stands well in front, an engine before the wing, is no fold: it fades out)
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
  o.r = f; o.b = 1.0;
}`;
// the mean of 4 x 4 pixels at the same distance
export const AO_MIX_FS = `
out vec4 o; uniform sampler2D uAo;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(uAo, 0) - 1; vec4 c = texelFetch(uAo, p, 0); o = c; if (c.g > 1500.0) return; float s = 1e-4 * c.r, w = 1e-4, k0 = 1.0 / (0.012 * c.g + 0.015);
  for (int j = -1; j < 3; j++) for (int i = -1; i < 3; i++) { vec3 t = texelFetch(uAo, clamp(p + ivec2(i, j), ivec2(0), hi), 0).rgb; float k = (t.g - c.g) * k0; k *= k; k = t.b / (1.0 + k * k); s += t.r * k; w += k; }
  o.r = s / w;
}`;
// ... laid over the picture (multiplied): from the four nearest points of the half-size one those of the same distance. It takes light from sky and ground only: uAux.a says how much of the
// light on a surface that is
export const AO_UP_FS = `
out vec4 o; uniform sampler2D uAo; uniform sampler2D uAux; uniform vec2 uRes; uniform vec2 uTan; uniform vec3 uBounce;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(uAo, 0) - 1; vec4 a = texelFetch(uAux, p, 0); if (a.r > 1500.0) discard; float z = a.r / length(vec3((gl_FragCoord.xy / uRes * 2.0 - 1.0) * uTan, 1.0));
  ivec2 b = (p + 1) / 2 - 1; vec2 u = vec2(p - 2 * b - 1) * 0.5; float s = 1e-5, w = 1e-5;   // (point q of the mean lies on pixel 2 q + 1)
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 t = texelFetch(uAo, clamp(b + ivec2(i, j), ivec2(0), hi), 0).rg; float k = (t.g - z) / (0.012 * z + 0.015); k = (i == 0 ? 1.0 - u.x : u.x) * (j == 0 ? 1.0 - u.y : u.y) / (1.0 + k * k * k * k); s += t.r * k; w += k; }
  o = vec4(1.0 - a.a * (1.0 - s / w) * (1.0 - uBounce), 1.0);   // (what stands in the way is lit too: by the ground around it, which is warmer than the sky)
}`;
