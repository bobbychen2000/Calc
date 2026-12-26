// Forked from sfo3d/js/shaders/common.js @ a967f9b. Kept: noise, common (camera-relative clip, sky env, cloud shadow, height fog, GGX PBR), shadow (3 cascades), sky precompute, fullscreen VS. Changed: the sky after sunset (see SKY_PRECOMPUTE_FS); the shadow lookup (OD5 review round 1: sixteen lookups against the receiving plane in place of five turned at random, see the shadow chunk); skyOpen, the shade under things on a day or a night without a sun. Dropped: nothing.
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
uniform float uTime;
uniform vec4 uFog;           // x: density at sea level (1/m), y: height falloff (1/m), z: mie strength, w: max opacity
uniform vec4 uCloud;         // x: coverage, y: base height, z: scale, w: shadow strength
uniform vec2 uCloudWind;
uniform sampler2D uCloudTex;
uniform sampler2D uNoise;
const float PI = 3.14159265;

vec2 dirToEquirect(vec3 d){ float u = atan(d.x, -d.z) / (2.0*PI) + 0.5; float v = acos(clamp(d.y,-1.,1.)) / PI; return vec2(u, v); }
vec3 skyEnv(vec3 d, float lod){ return textureLod(uSkyTex, dirToEquirect(normalize(d)), lod).rgb; }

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

// Aerial perspective: exponential height fog with sky-colored inscatter + mie sun glow
vec3 applyFog(vec3 col, vec3 wp){
  vec3 d = wp - uCamPos; float dist = length(d); vec3 rd = d / max(dist, 1e-3);
  float a = uFog.x, b = uFog.y;
  float ch = uCamPos.y;
  // integral of a*exp(-b*h) along ray
  float fogAmt;
  if (abs(rd.y) > 1e-4) fogAmt = a * exp(-b * ch) * (1.0 - exp(-b * rd.y * dist)) / (b * rd.y);
  else fogAmt = a * exp(-b * ch) * dist;
  float T = exp(-fogAmt);
  vec3 hd = normalize(vec3(rd.x, max(rd.y, 0.0) * 0.5 + 0.035, rd.z));
  vec3 inscat = skyEnv(hd, 5.0);
  float mu = dot(rd, uSunDir);
  float g = 0.75; float hg = (1.0 - g*g) / pow(1.0 + g*g - 2.0*g*mu, 1.5) / (4.0*PI);
  inscat += uSunColor * hg * uFog.z * 0.08;
  T = max(T, 1.0 - uFog.w);
  return col * T + inscat * (1.0 - T);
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
  // ambient: hemispheric
  float up = N.y * 0.5 + 0.5;
  vec3 amb = mix(uGroundBounce, mix(uSkyHorizon, uSkyUp, smoothstep(0.3, 1.0, up)), smoothstep(0.0, 0.55, up));
  vec3 diffAmb = amb * albedo * (1.0 - metal) * ao;
  vec3 R = reflect(-V, N);
  vec3 env = skyEnv(R.y < 0.0 ? vec3(R.x, -R.y * 0.3, R.z) : R, rough * 7.0);
  env = R.y < 0.0 ? mix(env, uGroundBounce * 0.8, smoothstep(0.0, -0.25, R.y)) : env;
  vec3 Fa = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - NoV, 5.0);
  vec3 specAmb = env * Fa * specOcc * ao;
  return direct + diffAmb + specAmb;
}
`);

defineChunk('shadow', `
uniform sampler2DShadow uShadow0;
uniform sampler2DShadow uShadow1;
uniform sampler2DShadow uShadow2;
uniform mat4 uShadowMat0;
uniform mat4 uShadowMat1;
uniform mat4 uShadowMat2;
uniform vec3 uShadowSplits; // view distances where cascades end
uniform vec3 uShadowTexel;  // world size of a texel per cascade
uniform float uShadowRes;
// Changed for hwd3d (OD5 review round 1, docs/phase3_models.md 16.9): sfo3d's five lookups 1.5 texels wide, turned at random per pixel, left the map's stair-steps in every slanting edge, and
// a low sun stretches a texel to 5-6 times its size on the ground: the shadow of the aircraft had a comb for an outline. Now 16 lookups on a disc of SH_R.y texels (SH_R.x under a low sun, whose penumbra is that wide on the ground anyway), weighted toward its middle, each compared with
// the depth of the receiving plane at that lookup (the wider disc would shade the ground with itself otherwise).
// Where no edge is near (nearly everywhere) a first set of lookups says so and is all it takes. Round 2 (16.10): it is a square grid 1.9 texels apart, 3 x 3 under a high sun and 4 x 4 without
// its corners for the wider disc of a low one: a lookup reads the 2 x 2 texels around it, so the grid leaves no texel of the disc unread. The five it was first (the middle
// and four on the rim) missed what lay between them: thin dark lines ran through every small patch of light, and thin shadows broke up
const vec2 SH_R = vec2(3.6, 2.4);
float shTap(sampler2DShadow s, vec3 c, vec2 g, vec2 o){ return texture(s, vec3(c.xy + o, c.z + dot(g, o))); }
// The depth of a map covers 7,500 m. The bias was a share of that, 0.6 to 1.35 m along the light: the shadow of a tyre began a third of a metre from its foot, and a sunlit band ran over the
// cabin right under the wing. It is a length now, shMetre: depth of a map for a metre along the light. A surface that casts stays out of its own shadow by its lift along the normal: a lookup reads
// one texel to each side, where a plane is up to 1.41 texels x tan(sun's angle to the normal) nearer to the light; 1.5 texels along the normal are 1.5 / cos. The bias is left for rounding and for
// a caster that is coarser than what is seen. The ground casts nothing (js/live/world.js), so it needs next to no lift (getShadowGround): what stands on it has its shadow at its foot
float shMetre(mat4 M){ return 0.5 * length(vec3(M[0][2], M[1][2], M[2][2])); }
float sampleCascade(sampler2DShadow s, mat4 M, vec3 wp, vec3 N, float bias){
  vec4 p = M * vec4(wp, 1.0); vec3 c = p.xyz / p.w * 0.5 + 0.5; float k = mix(SH_R.x, SH_R.y, smoothstep(0.15, 0.5, uSunDir.y)), r = k / uShadowRes;
  if (c.x < 0.002 || c.x > 0.998 || c.y < 0.002 || c.y > 0.998 || c.z > 1.0) return -1.0;
  c.z -= bias * shMetre(M);
  vec3 rx = vec3(M[0][0], M[1][0], M[2][0]), ry = vec3(M[0][1], M[1][1], M[2][1]), rz = vec3(M[0][2], M[1][2], M[2][2]);   // depth per unit of the map along the receiver's plane, at most 20 m a metre
  float nz = dot(N, rz) / dot(rz, rz); vec2 g = -vec2(dot(N, rx) / dot(rx, rx), dot(N, ry) / dot(ry, ry)) / (abs(nz) < 1e-6 ? 1e-6 : nz);
  g *= min(1.0, 20.0 * length(rz) / length(rx) / max(length(g), 1e-9));
  int n = k < 2.6 ? 3 : 4; float h = 0.5 * float(n - 1), m = 0.0, all = n == 3 ? 9.0 : 12.0;
  for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) { if (n == 4 && (i == 0 || i == 3) && (j == 0 || j == 3)) continue; m += shTap(s, c, g, (vec2(i, j) - h) * 1.9 / uShadowRes); }
  if (m > all - 0.001) return 1.0;
  float sum = 0.0; for (int j = 0; j < 16; j++) { float a = float(j) * 2.39996, q = (float(j) + 0.5) / 16.0; sum += shTap(s, c, g, vec2(cos(a), sin(a)) * (sqrt(q) * r)) * (1.0 - 0.75 * q); }
  return sum / 10.0;   // (16 x (1 - 0.75 / 2))
}
// lift: along the normal, in texels; bias: along the light, x metres + y texels
float shadowAt(vec3 wp, vec3 N, float viewDist, float lift, vec2 bias){
  vec3 b = bias.x + bias.y * uShadowTexel;
  if (viewDist < uShadowSplits.x) {
    float s = sampleCascade(uShadow0, uShadowMat0, wp + N * uShadowTexel.x * lift, N, b.x);
    if (s >= 0.0) return s;
  }
  if (viewDist < uShadowSplits.y) {
    float s = sampleCascade(uShadow1, uShadowMat1, wp + N * uShadowTexel.y * lift, N, b.y);
    if (s >= 0.0) return s;
  }
  if (viewDist < uShadowSplits.z) {
    float s = sampleCascade(uShadow2, uShadowMat2, wp + N * uShadowTexel.z * lift, N, b.z);
    if (s >= 0.0) return mix(s, 1.0, smoothstep(uShadowSplits.z * 0.8, uShadowSplits.z, viewDist));
  }
  return 1.0;
}
float getShadow(vec3 wp, vec3 N, float viewDist){ return shadowAt(wp, N, viewDist, 1.5, vec2(0.02, 0.5)); }        // a surface that casts: N = its own normal, not one that a pattern has turned
float getShadowGround(vec3 wp, vec3 N, float viewDist){ return shadowAt(wp, N, viewDist, 0.25, vec2(0.01, 0.0)); }   // terrain, pavement, paint, water
// How much of the sky a spot on the ground still sees, on days and nights without a sun (1 when there is one; js/renderer.js SKY_SHADE). uShade holds, seen from below, the share of each place that
// is covered (x) and that share x the height where the cover begins (y); its smaller copies are the means over wider places. A sheet at the height h takes the light of the directions that
// pass through it: half of what a level spot gets comes from within 45 degrees of straight up, which is a disc of the radius h, so eight places at h x sqrt(u / (1 - u)) count alike. The belly of an
// aircraft darkens a narrow strip, a high wing a wide and pale one, and a wheel its own foot. Two heights are asked, H.x of what is right above and H.y of the wider surroundings when that is
// higher, and each direction takes the darker answer: with one mean height the roof of a hall lifted the tug that stands beside it, and its shade was spread over the whole apron. The second
// counts only what is about that high, or a grate in the ground would darken the pavement beside it. The means that make up H.x are the narrower the lower the thing is, so that the shade of a
// wing has no steps. Above 14 m (G) the pattern stays as wide as it is there and pales with the square of the height, as any small thing in the sky does: the largest business jet of the library darkens the ground by 0.13 at 14 m,
// by 0.07 at 20 m, by 0.01 at 45 m, and by nothing one could see at 60 m, where the maps end
uniform sampler2D uShade; uniform vec4 uShadeK; uniform vec4 uShadeA[2];   // K: strength, height of the zero (m); A: middle (x, z), 1 / width (1/m), metres a pixel, of the near and the far half
vec2 shadeAt(int i, vec2 p, float r){ vec2 q = clamp((p - uShadeA[i].xy) * uShadeA[i].z, -0.495, 0.495) + 0.5; return textureLod(uShade, vec2((q.x + float(i)) * 0.5, q.y), log2(max(r / uShadeA[i].w, 1.0))).xy; }
float shadeOf(int i, vec3 wp){
  vec2 a = shadeAt(i, wp.xz, 0.5), b = shadeAt(i, wp.xz, 1.5), c = shadeAt(i, wp.xz, 9.0), H; float n = b.x + 0.15 * c.x, y = uShadeK.y - wp.y, sum = 0.0; if (n < 0.0005) return 0.0;
  float h = max(a.y / max(a.x, 1e-4) + y, 0.0), k = 1.0 / (1.0 + 2.0 * h * h); vec2 s = k * a + (1.0 - k * a.x) * (0.2 * b + 0.03 * (1.0 - b.x) * c);
  H.x = s.y / s.x + y; H.y = max(H.x, c.y / max(c.x, 1e-4) + y); vec2 r = clamp(H, 0.12, 14.0), G = max(H, 14.0); G = 196.0 / (G * G);
  for (int j = 0; j < 8; j++) { float u = (float(j) + 0.5) / 8.0, q = sqrt(u / (1.0 - u)), t = float(j) * 2.39996; vec2 d = vec2(cos(t), sin(t)) * q, w = (0.55 * q + 0.25) * r;
    s = shadeAt(i, wp.xz + d * r.y, w.y); sum += max(G.x * shadeAt(i, wp.xz + d * r.x, w.x).x, G.y * min(s.x, 1.5 * (s.y + s.x * y) / max(H.y, 0.12))); }
  return sum * 0.125 * smoothstep(0.0005, 0.004, n);
}
float skyOpen(vec3 wp){
  if (uShadeK.x <= 0.0) return 1.0;
  vec2 a = abs(wp.xz - uShadeA[0].xy) * uShadeA[0].z, b = abs(wp.xz - uShadeA[1].xy) * uShadeA[1].z; float w = smoothstep(0.38, 0.45, max(a.x, a.y)), e = 1.0 - smoothstep(0.38, 0.45, max(b.x, b.y)), s = 0.0;
  if (w < 1.0) s += (1.0 - w) * shadeOf(0, wp); if (w > 0.0 && e > 0.0) s += w * e * shadeOf(1, wp);
  return 1.0 - uShadeK.x * s;
}
`);
// The two views from below (js/renderer.js skyCascades) as one picture for skyOpen(). uAt: first pixel of the half, pixels of the map per pixel; uH: height at depth 0 over the zero, height of the whole range
export const SHADE_FS = `
out vec4 o; uniform sampler2D uDepth; uniform vec2 uAt; uniform vec2 uH;
void main(){
  int n = int(uAt.y + 0.5); ivec2 p = (ivec2(gl_FragCoord.xy) - ivec2(int(uAt.x + 0.5), 0)) * n; vec2 s = vec2(0.0);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { float d = texelFetch(uDepth, p + (2 * ivec2(i, j) + 1) * n / 4, 0).r; if (d < 1.0) s += vec2(0.25, 0.25 * (uH.x + d * uH.y)); }
  o = vec4(s, 0.0, 1.0);
}`;

// Precompute sky: single scattering Rayleigh + Mie, equirect.
// Below a sun 4 deg high (uTwi.x > 0; js/env/render_env.js twilight(), docs/phase6_page.md section 5) two things change, because the sky of the day went black at -4 deg and brown-red before that:
//  - light scattered more than once: overhead that is nearly all there is after sunset, and it comes from the bright air towards the sun. The day has one number for the whole sky, gone at -3.8 deg.
//    twilightMS = that light at a place in the air by the height of the sun as seen FROM THERE (one degree more for every 111 km towards the sunset), fitted between +4 and -9 deg to the table of
//    the Hongqiao project's sky (Hillaire 2020; sha3d/js/atmosphere.js many(), 3 km up); 2.5 = the haze counts for more, as in their air [inf, set by comparing the two skies];
//  - ozone in its own layer round 25 km (O3 = optical depth straight down, red / green / blue): the sunlight of the twilight crosses it at a slant, that makes the sky overhead blue.
// uTwi.y brings the falling light into the units of the night (gain); uTwi.zw and uGlow add the glow of the town, overhead and at the horizon.
export const SKY_PRECOMPUTE_FS = `
in vec2 vUV; out vec4 o;
uniform vec3 uSunDir; uniform float uMie; uniform float uSunI; uniform float uCamH; uniform vec4 uTwi; uniform vec3 uGlow;
const vec3 O3 = vec3(0.054, 0.032, 0.003);
vec3 twilightMS(float e){ e = clamp(e, -14.0, 4.5); return exp(-6.08 + e * (0.519 - 0.0527 * e)) * vec3(max(0.78 + 0.02 * e, 0.4), 1.0, 1.33 - 0.07 * e); }
const float PI=3.14159265; const float Re=6360e3; const float Ra=6420e3;
const vec3 bR = vec3(5.8e-6, 13.5e-6, 33.1e-6); const float Hr=7994.0; const float Hm=1200.0; const vec3 bO = vec3(0.65e-6, 1.881e-6, 0.085e-6) * 1.8;
vec2 raySphere(vec3 ro, vec3 rd, float r){ float b=dot(ro,rd); float c=dot(ro,ro)-r*r; float d=b*b-c; if(d<0.) return vec2(-1); d=sqrt(d); return vec2(-b-d,-b+d); }
void main(){
  float phi = (vUV.x - 0.5) * 2.0 * PI; float th = vUV.y * PI;
  vec3 rd = vec3(sin(th)*sin(phi), cos(th), -sin(th)*cos(phi));
  vec3 ro = vec3(0, Re + uCamH, 0);
  // below horizon: look at slightly above horizon (ground handled elsewhere)
  vec3 rdd = rd; if (rdd.y < 0.02) { rdd.y = 0.02 + (0.02 - rdd.y) * 0.02; rdd = normalize(rdd); }
  vec2 ta = raySphere(ro, rdd, Ra); float tmax = ta.y;
  vec2 tg = raySphere(ro, rdd, Re); if (tg.x > 0.0) tmax = min(tmax, tg.x);
  vec3 bM = vec3(uMie);
  int N = 32; float seg = tmax / float(N); float t = 0.0;
  vec3 sumR = vec3(0), sumM = vec3(0), msR = vec3(0), msM = vec3(0), tw = vec3(0); float odR = 0., odM = 0.;
  float mu = dot(rdd, uSunDir); float g = 0.76;
  float pR = 3.0/(16.0*PI)*(1.0+mu*mu);
  float pM = 3.0/(8.0*PI)*((1.0-g*g)*(1.0+mu*mu))/((2.0+g*g)*pow(1.0+g*g-2.0*g*mu,1.5));
  for (int i=0;i<N;i++){
    vec3 p = ro + rdd * (t + seg*0.5); float h = length(p) - Re;
    float hr = exp(-h/Hr)*seg, hm = exp(-h/Hm)*seg; odR += hr; odM += hm;
    vec2 tl = raySphere(p, uSunDir, Ra); float sl = tl.y / 8.0; float odlR=0., odlM=0.; bool ok=true;
    for (int j=0;j<8;j++){ vec3 q = p + uSunDir*(sl*(float(j)+0.5)); float hq = length(q)-Re; if(hq<0.){ok=false;break;} odlR += exp(-hq/Hr)*sl; odlM += exp(-hq/Hm)*sl; }
    float r = length(p), sE = clamp(dot(p, uSunDir) / r, -1.0, 1.0);
    if (ok) { vec3 tau = (bR + bO)*(odR+odlR) + bM*1.1*(odM+odlM); vec3 att = exp(-tau);
      if (uTwi.x > 0.0) { float c = r * sqrt(1.0 - sE*sE) / (Re + 25e3), am = (1.0 + clamp(-sE * 60.0, -1.0, 1.0) * smoothstep(15e3, 35e3, h)) / sqrt(max(1.0 - c*c, 6e-4));
        att = mix(att, exp(-(bR*(odR+odlR) + bM*1.1*(odM+odlM) + O3*am)), uTwi.x); }
      sumR += att*hr; sumM += att*hm; }
    vec3 tv = exp(-((bR + bO)*odR + bM*1.1*odM)); msR += tv*hr; msM += tv*hm;
    if (uTwi.x > 0.0) tw += tv * (hr*bR + hm*bM*2.5) * twilightMS(degrees(asin(sE)));
    t += seg;
  }
  vec3 col = (sumR*bR*pR + sumM*bM*pM) * uSunI;
  // approximate multiple scattering: isotropic in-scatter of skylight
  float sunUp = clamp(uSunDir.y * 1.2 + 0.08, 0.0, 1.0);
  vec3 many = (msR*bR + msM*bM*0.9) * uSunI * 0.055 * sunUp;
  if (uTwi.x > 0.0) { col = (col + mix(many, tw * uSunI, uTwi.x)) * uTwi.y + vec3(0.70, 0.90, 1.30) * uTwi.z + uGlow * uTwi.w * exp(-max(rd.y, 0.0) * 9.0); }
  else col += many;
  o = vec4(col, 1.0);
}`;

export const FS_VERT = `
layout(location=0) in vec3 aPos; out vec2 vUV;
void main(){ vUV = aPos.xy * 0.5 + 0.5; gl_Position = vec4(aPos.xy, 0.0, 1.0); }`;
