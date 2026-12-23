// forked from sfo3d@e3218d6 js/shaders/common.js
import { defineChunk } from '../gl.js';

defineChunk('noise', `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),u.x), mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),u.x), u.y); }
float fbm2(vec2 p, int oct){ float s=0., a=.5, n=0.; for(int i=0;i<8;i++){ if(i>=oct) break; s+=a*vnoise(p); n+=a; p=p*2.03+vec2(1.7,9.2); a*=.5; } return s/n; }
// integer hash for procedural placement (matches JS ihash)
uint ihash(uint x){ x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
float ihashf(ivec2 c, int salt){ return float(ihash(uint(c.x*73856093) ^ uint(c.y*19349663) ^ uint(salt*83492791))) / 4294967295.0; }
`);

defineChunk('common', `
#include <noise>
uniform mat4 uViewProj;      // camera-relative view*proj
uniform vec3 uCamPos;        // world camera position
uniform vec3 uSunDir;        // direction to sun
uniform vec3 uSunColor;      // sun radiance (HDR)
uniform vec3 uSkyUp;         // ambient irradiance from upper hemisphere
uniform vec3 uSkyHorizon;
uniform vec3 uGroundBounce;
uniform sampler2D uSkyTex;   // equirect sky+clouds env (HDR)
uniform float uSkyGain;      // the sky's light now against that of its picture (js/renderer.js followSky; 1 right after a refresh)
uniform float uTime;
uniform vec4 uFog;           // the weather report's surface extinction (1/m) and its height falloff (1/m): only what js/live/terminals.js makes of it beyond the extent
uniform vec3 uAirB;          // extinction of the haze at sea level for red, green, blue (1/m), js/atmosphere.js
uniform float uAirH;         // its scale height (m)
uniform vec3 uSH[9];         // the light of sky and ground on a surface by its normal (js/atmosphere.js ambientSH)
uniform vec4 uCloud;         // x: coverage, y: base height, z: scale, w: shadow strength
uniform vec2 uCloudWind;
uniform sampler2D uCloudTex;
uniform sampler2D uNoise;
const float PI = 3.14159265;
float gAmb = 0.0;            // which part of the light on this surface comes from sky and ground (set by getShadow; writeOut hands it to js/shaders/occlusion.js)

vec2 dirToEquirect(vec3 d){ float u = atan(d.x, -d.z) / (2.0*PI) + 0.5; float v = acos(clamp(d.y,-1.,1.)) / PI; return vec2(u, v); }
vec3 skyEnv(vec3 d, float lod){ return textureLod(uSkyTex, dirToEquirect(normalize(d)), lod).rgb * uSkyGain; }
// what a white matt surface with the normal n gives back of the light of sky and ground, without the sun
vec3 skyLight(vec3 n){ return max(uSH[0] + uSH[1] * n.x + uSH[2] * n.y + uSH[3] * n.z + uSH[4] * (n.y * n.y) + uSH[5] * (n.z * n.z) + uSH[6] * (n.x * n.y) + uSH[7] * (n.y * n.z) + uSH[8] * (n.z * n.x), vec3(0.0)); }

float cloudDensityAt(vec2 xz){
  vec2 uv = (xz + uCloudWind * uTime) / uCloud.z;
  float n = texture(uCloudTex, uv).r;
  float c = smoothstep(1.0 - uCloud.x, 1.0 - uCloud.x + 0.28, n);
  return c;
}
float cloudShadow(vec3 wp){
  if (uCloud.x <= 0.001) return 1.0;
  float t = (uCloud.y - wp.y) / max(uSunDir.y, 0.05);
  vec2 p = wp.xz + uSunDir.xz * t;
  return 1.0 - uCloud.w * cloudDensityAt(p);
}

// The horizontal direction in which a ray's haze looks up the horizon sky: the ray's own, but a ray steeply down looks at no horizon, so it
// turns to the horizon beside the sun; else a low sun put a bright patch on the ground seen from above (Top view, mist) [inf]
vec2 hazeAzimuth(vec3 rd){
  float k = smoothstep(0.6, 0.95, -rd.y); if (k <= 0.0) return rd.xz;
  vec2 q = vec2(-uSunDir.z, uSunDir.x) / max(length(uSunDir.xz), 1e-3), h = rd.xz / max(length(rd.xz), 1e-4); return mix(h, dot(q, h) < 0.0 ? -q : q, k) * length(rd.xz) + 1e-4;
}

// Aerial perspective: what haze and molecules take away on the way, and what they put there instead: the glow of the haze in that direction, which lies in the
// last row of the sky picture (js/renderer.js setupSky)
const vec3 AIR_R = vec3(7.9e-6, 1.26e-5, 2.55e-5);   // molecules at sea level (1/m)
float airPath(float camY, float y, float dist){ float h = (y - camY) / uAirH; return dist * exp(-max(camY, 0.0) / uAirH) * (abs(h) > 1e-3 ? (1.0 - exp(-h)) / h : 1.0 - 0.5 * h); }   // metres of sea-level haze
uniform vec3 uCityAir;       // haze lit by the city at night (js/live/app.js expose)
vec3 hazeLight(vec3 rd){ vec2 a = hazeAzimuth(rd); return textureLod(uSkyTex, vec2(atan(a.x, -a.y) * 0.15915494 + 0.5, 1.0), 0.0).rgb * uSkyGain + uCityAir; }
vec3 applyFog(vec3 col, vec3 wp){
  vec3 d = wp - uCamPos; float dist = length(d);
  vec3 T = exp(-(uAirB * airPath(uCamPos.y, wp.y, dist) + AIR_R * dist));
  return col * T + hazeLight(d / max(dist, 1e-3)) * (1.0 - T);
}

// GGX
float D_GGX(float NoH, float r){ float a=r*r; float a2=a*a; float d=NoH*NoH*(a2-1.)+1.; return a2/(PI*d*d); }
float V_Smith(float NoV, float NoL, float r){ float k=(r+1.)*(r+1.)/8.; return 0.25/((NoV*(1.-k)+k)*(NoL*(1.-k)+k)); }
vec3 F_Schlick(vec3 f0, float VoH){ return f0 + (1.-f0)*pow(1.-VoH, 5.); }

// Standard PBR shading with sun + hemispheric sky + env specular
vec3 shadePBR(vec3 albedo, vec3 N, vec3 V, float rough, float metal, float shadow, float ao, float specOcc){
  vec3 L = uSunDir; vec3 H = normalize(L + V);
  float NoL = max(dot(N, L), 0.0), NoV = max(dot(N, V), 1e-3), NoH = max(dot(N, H), 0.0), VoH = max(dot(V, H), 0.0);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 F = F_Schlick(f0, VoH);
  vec3 spec = D_GGX(NoH, max(rough, 0.04)) * V_Smith(NoV, NoL, max(rough,0.04)) * F;
  vec3 kd = (1.0 - F) * (1.0 - metal);
  vec3 direct = (kd * albedo / PI + spec) * uSunColor * NoL * shadow;
  vec3 diffAmb = skyLight(N) * albedo * (1.0 - metal) * ao;
  vec3 R = reflect(-V, N);
  vec3 env = skyEnv(R, rough * 7.0);                                           // (below the horizon the picture holds the ground)
  vec3 Fa = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - NoV, 5.0);
  vec3 specAmb = env * Fa * specOcc * ao;
  return direct + diffAmb + specAmb;
}
`);

defineChunk('shadow', `
uniform sampler2DArrayShadow uShadowMap;   // three maps, each round the one before: "nothing nearer to the sun than z?"
uniform mat4 uShadowMat0;
uniform mat4 uShadowMat1;
uniform mat4 uShadowMat2;
uniform vec3 uShadowSplits; // view distances where cascades end
uniform vec3 uShadowTexel;  // world size of a texel per cascade
uniform float uShadowRes;
uniform vec3 uShadowRange;  // metres in the depth of each map
uniform vec4 uShadowSoft;   // x: tangent of half the sun's width, y: turns other patterns that must average out (film: one step per sub-frame), z, w: sub-frame z of w (app: 0 of 1)
#ifdef SOFT_SUN              // (high and ultra tiers: js/renderer.js addProgram)
uniform sampler2DArray uShadowZ;           // the same maps: the depth itself
uniform vec4 uShadowSpin;   // x, y: cosine and sine from one sample to the next, z: angle of this sub-frame's first one, w: how far out to look for buildings (m), from the height of the sun
uniform float uShadowCut;   // film: map 0 holds only what stands near the subject and ends towards the sun at a plane; this is the plane's depth in map 1, which has the rest (0: map 0 holds everything)
// Soft shadows. The sun is half a degree wide: something D metres away throws an edge 0.0093 D wide. (1) A few samples read the depth itself: is there anything between here and the sun, near enough
// to the line to matter at its distance, and how far away is it? Near things (parts of the same aircraft) and far ones (buildings) are asked apart. (2) If there is anything: samples over the disc of the
// sun. Each is one point of the sun, and is asked in both groups, each at the width that belongs to its distance: it counts if neither hides it. The samples of all sub-frames of a film frame
// together make one even spiral (golden angle), turned from pixel to pixel (with a little chance in it: without that what is left of the noise lies in lines). Near samples are compared with the plane
// of the surface, not with one depth, so a wall that the sun grazes throws no shadow on itself.
const float SH_MID = 12.0, SH_FAR = 32.0;   // metres: borders between near, middle and far
float softShadow(float map, mat4 P, vec3 wp, vec3 N, float NoL, float texel, float range){
  float S = texel * uShadowRes, flat_ = step(0.99999, N.y); bool cut = map < 0.5 && uShadowCut > 0.0;
  vec3 c = (P * vec4(wp + N * texel * mix(1.5, 0.25, flat_), 1.0)).xyz * 0.5 + 0.5; if (c.x < 0.002 || c.x > 0.998 || c.y < 0.002 || c.y > 0.998 || c.z > 1.0 || c.z < 0.0) return -1.0;   // (above 1, below 0: behind the map, or sunwards of the plane where map 0 ends)
  float zm = c.z - SH_MID / range, zf = c.z - SH_FAR / range, fT = texel, fRange = range, zb = zf; vec3 f = c; int fMap = int(map); if (cut) { f = (uShadowMat1 * vec4(wp, 1.0)).xyz * 0.5 + 0.5; fMap = 1; fT = uShadowTexel.y; fRange = uShadowRange.y; zb = uShadowCut; }   // (f, zb: where buildings are looked up)
  float fS = fT * uShadowRes; vec2 g = (mat3(P) * N).xy * (0.5 * S * S / (max(NoL, mix(0.06, 0.004, flat_)) * range));   // g: depth of the surface's plane per step of the map
  // (a round body is made of flat pieces: where it turns away from the sun they stand in each other's light by up to half a metre; the ground is flat)
  float bias = 0.03 + texel + 0.57 * (1.0 - flat_) * (1.0 - smoothstep(0.08, 0.35, NoL)), n = uShadowSoft.w, tanS = uShadowSoft.x;
  float a = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) + 0.12 * hash12(gl_FragCoord.xy)) * 6.2831853 + uShadowSpin.z; vec2 q0 = vec2(cos(a), sin(a)), q = q0; mat2 T = mat2(uShadowSpin.x, uShadowSpin.y, -uShadowSpin.y, uShadowSpin.x);
  int J = n < 3.5 ? 8 : 5; float grow = n < 3.5 ? 1.65 : 2.3, w = max(0.01, 0.6 * texel) * pow(grow, (uShadowSoft.z + 0.5) / n); vec2 A = vec2(0.0), M = A, B = A, C = A;   // distances added up and number: A near, M middle, B far, C buildings in the second map
  for (int i = 0; i < J; i++) {                                                                  // one sample each on rings from 1 cm to half a metre (more of them where fewer sub-frames add up)
    float r = i == 0 ? 0.35 * texel : w; ivec2 t = ivec2((c.xy + q * r / S) * uShadowRes); vec2 o = (vec2(t) + 0.5) / uShadowRes - c.xy; float e = c.z - texelFetch(uShadowZ, ivec3(t, int(map)), 0).r, d = (e + dot(o, g)) * range;
    if (e * range > SH_MID) { if (r < 3.0 * tanS * e * range) { if (e * range > SH_FAR) B += vec2(e * range, 1.0); else M += vec2(e * range, 1.0); } } else if (d > bias && r < max(3.0 * tanS * d, 2.3 * texel)) A += vec2(d, 1.0);
    q = T * q; w *= grow;
  }
  q = q0; for (int i = 0; i < 6; i++) {                                                          // buildings: two triangles, the wide one beyond the edge that one throws at this height of the sun, so none is missed
    float r = uShadowSpin.w * ((i & 1) == 0 ? 1.0 : 0.4), t = texelFetch(uShadowZ, ivec3(clamp(ivec2((f.xy + q * r / fS) * uShadowRes), ivec2(0), ivec2(uShadowRes) - 1), fMap), 0).r, e = (f.z - t) * fRange;
    if (t < zb && r < 3.0 * tanS * e) { if (cut) C += vec2(e, 1.0); else B += vec2(e, 1.0); } q = mat2(0.5, 0.8660254, -0.8660254, 0.5) * q;
  }
  if (A.y + M.y + B.y + C.y < 0.5) return 1.0;
  float Dm = M.x / max(M.y, 1.0), Db = B.x / max(B.y, 1.0), Dc = C.x / max(C.y, 1.0), Ra = A.y > 0.5 ? max(tanS * A.x / A.y, 1.5 * texel) : 0.0, Rm = max(tanS * Dm, 1.5 * texel), Rb = B.y > 0.5 ? max(tanS * Db, 1.5 * texel) : 0.0, Rc = C.y > 0.5 ? max(tanS * Dc, 1.5 * fT) : 0.0, z = c.z - bias / range, sum = 0.0;
  int m = n < 1.5 ? 16 : n > 3.5 && (cut ? Rc : Rb) > 30.0 * texel ? max(int(96.0 / n), 6) : n < 3.5 || max(max(Ra, Rm), max(Rb, Rc)) > 10.0 * texel ? 12 : 6; float k = 1.0 / (float(m) * n); q = q0;   // (the edge of a building is wide and lies on smooth paint: there every grain shows)
  for (int i = m - 1; i >= 0; i--) {                                                             // l: from the middle of the sun (0) to its edge (1). The further out, the further away a far thing must be to stand there in front of the sun: not the ground below the line to a low sun
    float l = sqrt((float(i) * n + uShadowSoft.z + 0.5) * k), t = 1.0; vec2 u = q * l; q = T * q;
    if (Rc > 0.0) t = texture(uShadowMap, vec4(f.xy + u * Rc / fS, 1.0, min(zb, f.z - 0.67 * l * Dc / fRange)));
    if (Rb > 0.0 && t > 0.0) t *= texture(uShadowMap, vec4(c.xy + u * Rb / S, map, min(zf, c.z - 0.67 * l * Db / range)));
    if (M.y > 0.5 && t > 0.0) { float e = (c.z - texelFetch(uShadowZ, ivec3(ivec2((c.xy + u * Rm / S) * uShadowRes), int(map)), 0).r) * range; if (e > max(SH_MID, 0.67 * l * Dm) && e < SH_FAR) t = 0.0; }
    if (Ra > 0.0 && t > 0.0) { vec2 o = u * Ra / S; float b = texture(uShadowMap, vec4(c.xy + o, map, z + dot(o, g))); if (M.y + B.y > 0.5) b = min(b + 1.0 - texture(uShadowMap, vec4(c.xy + o, map, zm)), 1.0); t *= b; }
    sum += t;
  }
  return sum / float(m);
}
#else
float sampleCascade(float map, mat4 M, vec3 wp, float radius, float bias){
  vec4 p = M * vec4(wp, 1.0); vec3 c = p.xyz / p.w * 0.5 + 0.5;
  if (c.x < 0.002 || c.x > 0.998 || c.y < 0.002 || c.y > 0.998 || c.z > 1.0) return -1.0;
  float z = c.z - bias, ang = hash12(gl_FragCoord.xy) * 6.283; vec2 d1 = vec2(cos(ang), sin(ang)) * radius, d2 = vec2(-d1.y, d1.x);
  float sum = texture(uShadowMap, vec4(c.xy, map, z)) * 2.0;
  sum += texture(uShadowMap, vec4(c.xy + d1, map, z)) + texture(uShadowMap, vec4(c.xy - d1, map, z)) + texture(uShadowMap, vec4(c.xy + d2, map, z)) + texture(uShadowMap, vec4(c.xy - d2, map, z));
  return sum / 6.0;
}
#endif
float shadowAt(vec3 wp, vec3 N, float viewDist){
  float s;
#ifdef SOFT_SUN
  float NoL = dot(N, uSunDir); if (NoL <= 0.0) return 0.0;                                      // (turned away from the sun: no map needed)
#define SUN_MAP(i, M, k, bias) softShadow(i, M, wp, N, NoL, uShadowTexel.k, uShadowRange.k)
#else
#define SUN_MAP(i, M, k, bias) sampleCascade(i, M, wp + N * uShadowTexel.k * 1.5, 1.5 / uShadowRes, bias)
#endif
  if (viewDist < uShadowSplits.x) { s = SUN_MAP(0.0, uShadowMat0, x, 0.00008); if (s >= 0.0) return s; }
  if (viewDist < uShadowSplits.y) { s = SUN_MAP(1.0, uShadowMat1, y, 0.00012); if (s >= 0.0) return s; }
  if (viewDist < uShadowSplits.z) { s = SUN_MAP(2.0, uShadowMat2, z, 0.00018); if (s >= 0.0) return mix(s, 1.0, smoothstep(uShadowSplits.z * 0.8, uShadowSplits.z, viewDist)); }
  return 1.0;
}
float getShadow(vec3 wp, vec3 N, float viewDist){
  float s = shadowAt(wp, N, viewDist), sun = s * max(dot(N, uSunDir), 0.0) * dot(uSunColor, vec3(0.0677, 0.2277, 0.0230)), sky = dot(uSkyUp, vec3(0.2126, 0.7152, 0.0722));
  if (gAmb == 0.0) gAmb = sky / (sky + sun + 1e-6); return s;   // (the first question is about the surface itself; a later one, for what it mirrors, must not change its share)
}
`);

// The clear sky: radiance over (azimuth from the sun, elevation), drawn once per step of the sun (js/renderer.js setupSky); the same sums as js/atmosphere.js
// skyRad(). u = sqrt(azimuth / 180 deg), v = sqrt(elevation / 90 deg): fine near the sun and the horizon, where a long lens looks
export const SKY_VIEW = [160, 192];
export const SKY_VIEW_FS = `
in vec2 vUV; out vec4 o;
uniform sampler2D uCol; uniform sampler2D uPsi; uniform vec2 uColN; uniform vec2 uPsiN;   // columns above a point (km of sea-level air, haze, ozone), light scattered many times
uniform vec4 uKR; uniform vec4 uKM; uniform vec4 uKO; uniform float uSsa; uniform vec2 uLobe[3];     // 1/km per wavelength
uniform vec3 uToRGB[4]; uniform vec2 uSun; uniform float uHazeH; uniform float uSunI;                 // uSun: sine and cosine of its elevation
const float PI = 3.14159265, RE = 6371.0, RT = 6471.0;
float hor(float r){ float q = RE / r; return -sqrt(max(0.0, 1.0 - q * q)); }
vec3 cols(float h, float mu){ float m = hor(RE + h), x = pow(clamp((mu - m) / (1.0 - m), 0.0, 1.0), 1.0 / 3.0), y = pow(clamp(h / 60.0, 0.0, 1.0), 0.4); return textureLod(uCol, (vec2(x, y) * (uColN - 1.0) + 0.5) / uColN, 0.0).rgb; }
vec4 psi(float h, float mus){ float y = sqrt(clamp((h - 0.005) / 40.0, 0.0, 1.0)), x = pow(clamp((mus + 0.25) / 1.25, 0.0, 1.0), 0.625); return textureLod(uPsi, (vec2(x, y) * (uPsiN - 1.0) + 0.5) / uPsiN, 0.0); }
void main(){
  vec2 q = clamp((gl_FragCoord.xy - 0.5) / (vec2(${SKY_VIEW.map(v => v.toFixed(1)).join(', ')}) - 1.0), 0.0, 1.0); float az = q.x * q.x * PI, el = q.y * q.y * PI * 0.5;
  float mu = sin(el), sm = cos(el), cz = cos(az), cs = mu * uSun.x + sm * uSun.y * cz, r = RE + 0.03, b = r * mu, len = -b + sqrt(b * b - (r * r - RT * RT));
  float pR = 3.0 / (16.0 * PI) * (1.0 + cs * cs), pM = 0.0; for (int i = 0; i < 3; i++) { float g = uLobe[i].y; pM += uLobe[i].x * (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * cs, 1.5)); } pM *= uSsa;
  vec4 T = vec4(1.0), L = vec4(0.0); const float N = 32.0;
  for (float i = 0.0; i < N; i += 1.0) {
    float a = i / N, c = (i + 1.0) / N, t0 = len * a * a * a, t1 = len * c * c * c, t = 0.5 * (t0 + t1), dt = t1 - t0;
    float rr = sqrt(r * r + t * t + 2.0 * r * t * mu), h = max(rr - RE, 0.0), ms = (uSun.x * (r + t * mu) + uSun.y * sm * cz * t) / rr, v = clamp(0.5 + 0.5 * (ms - hor(rr)) / 0.0047, 0.0, 1.0);
    vec4 sR = uKR * exp(-h / 8.0), sM = uKM * exp(-h / uHazeH), ext = sR + sM + uKO * max(0.0, 1.0 - abs(h - 25.0) / 15.0), Tk = exp(-ext * dt), I = (1.0 - Tk) / max(ext, vec4(1e-9));
    vec4 S = (sR + sM * uSsa) * psi(h, ms); if (v > 0.0) { vec3 k = cols(h, ms); S += v * exp(-(uKR * k.x + uKM * k.y + uKO * k.z)) * (sR * pR + sM * pM); }
    L += T * I * S; T *= Tk;
  }
  o = vec4(max(uToRGB[0] * L.x + uToRGB[1] * L.y + uToRGB[2] * L.z + uToRGB[3] * L.w, 0.0) * uSunI, 1.0);
}`;
// the same as a picture of the whole sphere (sha3d's far haze and the reflections read it): below the horizon the horizon's colour goes on
export const SKY_BASE_FS = `
in vec2 vUV; out vec4 o; uniform sampler2D uSkyView; uniform vec3 uSunDir;
void main(){ float phi = (vUV.x - 0.5) * 6.2831853, el = max((0.5 - vUV.y) * 3.14159265, 0.0002); vec2 s = normalize(uSunDir.xz + vec2(1e-6, 0.0)), d = vec2(sin(phi), -cos(phi));
  float az = abs(atan(d.x * s.y - d.y * s.x, dot(d, s))); vec2 q = sqrt(vec2(az / 3.14159265, el / 1.5707963)), n = vec2(textureSize(uSkyView, 0)); o = vec4(textureLod(uSkyView, (q * (n - 1.0) + 0.5) / n, 0.0).rgb, 1.0); }`;

export const FS_VERT = `
layout(location=0) in vec3 aPos; out vec2 vUV;
void main(){ vUV = aPos.xy * 0.5 + 0.5; gl_Position = vec4(aPos.xy, 0.0, 1.0); }`;

// sha3d: the 'vout' / 'fout' chunks (camera-relative clip output and the colour + aux targets) are defined here; in sfo3d
// they sat at the top of js/shaders/ground.js (sfo3d@e3218d6 js/shaders/ground.js lines 3-18, copied verbatim), which
// sha3d does not fork (FAA runway markings, SFO city bakes)
defineChunk('vout', `
uniform mat4 uPrevViewProj; uniform vec3 uPrevCamPos;
out vec4 vClip; out vec4 vPrevClip;
void emitClip(vec3 wp, vec3 prevWp){
  vClip = uViewProj * vec4(wp - uCamPos, 1.0);
  vPrevClip = uPrevViewProj * vec4(prevWp - uPrevCamPos, 1.0);
  gl_Position = vClip;
}`);
defineChunk('fout', `
in vec4 vClip; in vec4 vPrevClip;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oAux;
void writeOut(vec3 col, vec3 wp, float alpha){
  oColor = vec4(max(col, vec3(0.0)), alpha);
  vec2 v = vClip.xy / vClip.w - vPrevClip.xy / vPrevClip.w;
  oAux = vec4(min(length(wp - uCamPos), 60000.0), v * 0.5, alpha > 0.999 ? gAmb : alpha);   // (the last value: for solid things the share of light from sky and ground, for see-through ones their opacity)
}`);
