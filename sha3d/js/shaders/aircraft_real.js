// forked from sfo3d@e3218d6 js/shaders/aircraft_real.js
// Shader for imported (artist-built) airliner models: textured albedo, airline paint zones, flat-glass windows.
// Per-vertex material: aCol = (color.rgb, texture white level), aExtra = (zone, kind + 8*alphaTest, roughness, metalness)
// uAtlas = 1: this draw uses the model's livery atlas (tools/liveries/atlas.py); its alpha < 0.5 marks cabin-window glass
//   painted into the atlas (models without window geometry): dark glass by day, warm cabin light at night.
// uLivTex = 1: the atlas is a baked brand livery (data/liveries/): its colours are the paint, no zone recolouring.
// uNoCabin = 1: freighter (brand flagged `cargo`, or a freighter by operator / type / database description:
//   js/live/aircraft.js isFreighter): the model's cabin-window glass (kind 1 aft of the flight deck) and the painted atlas
//   windows are shaded as painted-over plugs in the top colour, no cabin light; the baked freighter liveries paint none.
// uRegOn = 1: the aircraft's registration (js/live/models.js registrationTexture, placed by js/live/aircraft.js) is painted
//   on the fuselage sides: uReg = (station s0 from the nose, width, centre height, row height) in model units; row 0 of
//   uRegTex is the port-side layout, row 1 the starboard one (text reads left to right on both sides). Black texels are
//   the letters, inked dark or white by the paint under them; coloured texels are the flag.
// Moving parts (js/aircraft/rig.js, docs/phase4/moving_parts.md): aExtra.x also carries 16 x the number of the part a vertex belongs to; with uRigOn = 1 its 3 x 4
//   matrix (uPart, three rows each) is applied before the retraction of the legs. ROTOR_VS / ROTOR_FS draw the wheels and fans anew (program 'rotor').
import './objects.js';   // sha3d fix round 2 (review_visual_fix1.md N3): defines the <sha_obj_flood> chunk (apron flood on objects, inf)
import { N_PART, N_GROUP, PART, PARTS, HUB } from '../aircraft/rig.js';
export const ACR_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
uniform mat4 uModel; uniform mat4 uPrevModel; uniform float uGearUp;
uniform float uGearT; uniform vec4 uGearRig; uniform vec4 uGearB; // own-gear retraction (js/live/models.js gearLegs / gearPivots; js/three/aircraft.js has the same)
uniform float uRigOn; uniform vec4 uPart[${N_PART * 3}]; uniform vec4 uFlex; // moving parts; uFlex: heights between which the lower main / nose leg goes along with its wheels
centroid out vec3 vWP; centroid out vec3 vN; out vec2 vUV; out vec3 vLP; out vec3 vLN; flat out vec4 vMat; flat out vec4 vMat2; // (centroid: at the edge of a triangle no normal from outside of it, which made rows of bright dots along the silhouettes)
vec2 rot2(vec2 d, float a) { float c = cos(a), s = sin(a); return vec2(c * d.x - s * d.y, s * d.x + c * d.y); }
void main(){
  int part = int(aExtra.x / ${PART}.0 + 0.0005); float ex = aExtra.x - float(part) * ${PART}.0;
  int zone = int(ex + 0.5); int leg = int((ex - float(zone)) * 20.0 + 0.5);
  vec3 p = aPos; vec3 n = aNrm;
  if (part > 0 && uRigOn > 0.5) {
    vec4 h = vec4(p, 1.0), a = uPart[part * 3], b = uPart[part * 3 + 1], c = uPart[part * 3 + 2]; float w = 1.0;
    if (part == ${PARTS.flexL} || part == ${PARTS.flexR}) w = clamp((uFlex.x - p.y) / (uFlex.x - uFlex.y), 0.0, 1.0); else if (part == ${PARTS.noseFlex}) w = clamp((uFlex.z - p.y) / (uFlex.z - uFlex.w), 0.0, 1.0);
    p = mix(p, vec3(dot(a, h), dot(b, h), dot(c, h)), w); n = mix(n, vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n)), w);
  }
  bool gz = zone == 3 || zone == 4;
  if (gz && uGearT > 0.0005) {
    if (leg == 1) { float a = uGearT * uGearB.x; p.xy = rot2(p.xy - uGearRig.xy, a) + uGearRig.xy; n.xy = rot2(n.xy, a); }  // nose: forward about z
    else if (leg == 2 || leg == 3) {  // mains: inboard about x through the strut top
      float sg = leg == 3 ? 1.0 : -1.0; float a = uGearT * uGearB.y * sg; vec2 q = vec2(uGearRig.z, uGearRig.w * sg);
      p.yz = rot2(p.yz - q, a) + q; n.yz = rot2(n.yz, a);
    } else if (leg == 5 || leg == 6) p = vec3(0.0);  // braces fold away during the swing
    else if (leg == 7 || leg == 8) {  // belly doors: open 80 deg about the outboard hinge during 0-0.2, close over 0.8-1
      float sg = leg == 8 ? -1.0 : 1.0; float a = smoothstep(0.0, 0.2, uGearT) * (1.0 - smoothstep(0.8, 1.0, uGearT)) * 1.396 * sg;
      vec2 q = vec2(uGearB.z, -uGearB.w * sg); p.yz = rot2(p.yz - q, a) + q; n.yz = rot2(n.yz, a);
    }
  }
  if (uGearUp > 0.5 && gz && leg != 4 && leg != 7 && leg != 8) p = vec3(0.0); // retracted gear & open doors collapse away
  vec4 wp = uModel * vec4(p, 1.0);
  vWP = wp.xyz; vN = normalize(mat3(uModel) * n); vUV = aUV; vLP = aPos; vLN = aNrm;
  vMat = aCol; vMat2 = vec4(ex, aExtra.yzw);
  vec4 pwp = uPrevModel * vec4(p, 1.0);
  emitClip(wp.xyz, pwp.xyz);
}`;

export const ACR_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
uniform float uGroundY; // nominal ground height (app.js R.extraCommon), for the apron flood fade
centroid in vec3 vWP; centroid in vec3 vN; in vec2 vUV; in vec3 vLP; in vec3 vLN; flat in vec4 vMat; flat in vec4 vMat2;
uniform sampler2D uAlbedo; uniform float uHasTex; uniform vec4 uFusB; // crown, belly, cockpit-glass x threshold, cabin light
uniform vec3 uLivTop; uniform vec3 uLivBelly; uniform vec3 uLivTail; uniform vec3 uLivTail2; uniform vec3 uLivEngine; uniform vec4 uLivStripe;
uniform float uBellyLine; uniform float uTailStyle; uniform float uDirt; uniform float uAtlas; uniform float uLivTex; uniform float uNoCabin;
uniform vec4 uFus;   // R, Rz, tailX, length (model units)
uniform float uLights; // 1 = landing/taxi lights on (lens glow)
uniform mat4 uModel; uniform float uOpenPit; // 1 = the cockpit windows of this model are openings (js/live/aircraft.js OPEN_PIT)
uniform float uSel;    // selection highlight
uniform sampler2D uRegTex; uniform vec4 uReg; uniform float uRegOn; // registration decal (see header)
vec3 glassRefl(vec3 Ng, vec3 V, float sh, float F0, out float F){
  float NoV = clamp(dot(Ng, V), 1e-3, 1.0);
  F = F0 + (1.0 - F0) * pow(1.0 - NoV, 5.0);
  vec3 Rr = reflect(-V, Ng);
  vec3 env = skyEnv(Rr.y < 0.0 ? vec3(Rr.x, -Rr.y * 0.3, Rr.z) : Rr, 0.0);
  env = Rr.y < 0.0 ? mix(env, uGroundBounce * 0.9, smoothstep(0.0, -0.12, Rr.y)) : env;
  vec3 H = normalize(uSunDir + V);
  float spec = min(D_GGX(max(dot(Ng, H), 0.0), 0.04), 300.0) * 0.25 * F * max(dot(Ng, uSunDir), 0.0);
  return env * F + uSunColor * spec * sh;
}
void main(){
  vec3 wp = vWP; vec3 V = uCamPos - wp; float dist = length(V); V /= dist;
  vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
  int zone = int(vMat2.x + 0.5); float kc = vMat2.y; bool alphaTest = kc > 7.5; int kind = int(mod(kc, 8.0) + 0.5);
  vec4 tx = uHasTex > 0.5 ? texture(uAlbedo, vUV) : vec4(1.0);
  if (alphaTest && tx.a < 0.5) discard;
  // sha3d Phase 4: through the cockpit openings of the 737 and 787 models one sees the inside of the body: a dark cockpit, not the outside paint that shares
  // its texels. Inside = the back of a body triangle whose line of sight leaves the body (a cylinder) in the first tenth of its length. (Not every back: one half
  // of the 737's tailplane is turned inside out, and the small round opening in its door 1 looks like glass as it is.)
  bool inner = false;
  if (uOpenPit > 0.5 && uAtlas > 0.5 && zone == 0 && kind == 0 && !gl_FrontFacing) {
    vec3 e = transpose(mat3(uModel)) * V; vec2 a = vLP.yz / (uFus.xy * 1.04), b = e.yz / (uFus.xy * 1.04); float A = dot(b, b), B = dot(a, b), C = dot(a, a) - 1.0;
    inner = C < 0.0 && vLP.x + e.x * (sqrt(max(B * B - A * C, 0.0)) - B) / max(A, 1e-6) > uFus.z * 0.1;       // (uFus.z = -length)
  }
  vec3 mcol = vMat.rgb; float texWhite = vMat.a;
  vec3 albedo = mcol * tx.rgb; float rough = vMat2.z, metal = vMat2.w;
  vec3 emis = vec3(0.0);
  if (kind == 1 && uNoCabin > 0.5 && vLP.x < -uFusB.z) { kind = 0; albedo = uLivTop; rough = 0.4; tx = vec4(1.0); }  // freighter window plug
  if (kind == 1) {
    albedo = vec3(0.012, 0.013, 0.015); rough = 0.4;
    // night: warm cabin light behind passenger windows, faint instrument glow in the cockpit
    bool cockpit = vLP.x > -uFusB.z;
    float h = hash12(floor(vec2(vLP.x * 2.0, sign(vLP.z)) + 13.0));
    emis = cockpit ? vec3(0.02, 0.03, 0.05) : vec3(1.0, 0.78, 0.5) * (0.55 + 0.45 * h) * step(0.08, h);
    emis *= uFusB.w;
  }
  bool plug = kind == 0 && vMat2.y > 0.5 && vMat2.y < 7.5;        // (a kind-1 glass vertex turned into a freighter plug)
  float winA0 = (uAtlas > 0.5 && kind == 0 && !plug) ? 1.0 - smoothstep(0.35, 0.6, tx.a) : 0.0;   // painted cabin window
  float winA = uNoCabin > 0.5 ? 0.0 : winA0;                    // freighter: no cabin windows (painted over below)
  if (plug) {
    albedo = uLivTop;
  } else if (kind == 0 && uLivTex > 0.5) {
    albedo = tx.rgb;                                            // baked brand livery
    albedo *= 1.0 - uDirt * 0.18 * smoothstep(-0.3, -0.9, vLP.y / max(uFus.x, 0.5));
  } else if (kind == 0) {
    // neutralised (white) base keeps its panel shading; airline colours are applied by region
    // texture white level is stored in sRGB; texture samples are linear
    float lumL = dot(tx.rgb, vec3(0.2126, 0.7152, 0.0722));
    float sh = uHasTex > 0.5 ? clamp(lumL / pow(max(texWhite, 0.2), 2.2), 0.0, 1.1) : 1.0;
    bool whiteish = sh > 0.5 && dot(mcol, vec3(0.333)) > 0.4;
    float shT = mix(1.0, sh, 0.5);
    bool finPx = vLP.y > uFusB.x + 0.06 && abs(vLP.z) < 1.2 && vLP.x < uFus.z * 0.5;
    if (finPx && whiteish && zone != 2 && zone != 7) {
      albedo = uLivTail * shT;
    } else if (zone == 2 && whiteish) {
      albedo = uLivEngine * shT;
    } else if (zone == 0 && whiteish) {
      float e = length(vec2(vLP.y / (uFus.x * 1.12), vLP.z / (uFus.y * 1.12)));
      if (e < 1.0 && vLP.x > uFus.z + 0.5) {
        float px = fwidth(vLP.y) + 1e-3;
        float belly = 1.0 - smoothstep(uBellyLine - px, uBellyLine + px, vLP.y);
        vec3 c = mix(uLivTop, uLivBelly, belly);
        if (uLivStripe.a > 0.5) { float sy = uBellyLine + 0.25 * uFus.x; c = mix(c, uLivStripe.rgb, (smoothstep(sy - 0.09 - px, sy - 0.09 + px, vLP.y) - smoothstep(sy + 0.09 - px, sy + 0.09 + px, vLP.y))); }
        albedo = c * sh;
      } else {
        albedo = vec3(0.9) * sh;
      }
    } else if (whiteish) {
      albedo = vec3(0.9) * sh;
    }
    albedo *= 1.0 - uDirt * 0.18 * smoothstep(-0.3, -0.9, vLP.y / max(uFus.x, 0.5));
  } else if (kind == 2) { rough = 0.28; metal = 0.9; albedo = max(albedo, vec3(0.55)); }
  if (uNoCabin > 0.5 && winA0 > 0.01) albedo = mix(albedo, uLivTop, winA0);   // freighter: window texels in the body colour
  if (inner) { albedo = vec3(0.012, 0.013, 0.015); rough = 0.9; metal = 0.0; winA = 0.0; }
  if (uRegOn > 0.5 && kind == 0 && zone == 0 && !plug && winA < 0.5 && abs(vLN.z) > 0.45) {
    float st = -vLP.x; bool stb = vLP.z > 0.0;
    float u = (st - uReg.x) / uReg.y; if (stb) u = 1.0 - u;
    float v = (uReg.z + 0.5 * uReg.w - vLP.y) / uReg.w;
    if (u > 0.0 && u < 1.0 && v > 0.0 && v < 1.0) {
      vec4 r = texture(uRegTex, vec2(u, (v + (stb ? 1.0 : 0.0)) * 0.5));
      if (r.a > 0.004) {
        vec3 c = r.rgb;                                    // straight (not premultiplied) alpha
        bool ink = max(c.r, max(c.g, c.b)) < 0.03;
        vec3 inkC = dot(albedo, vec3(0.2126, 0.7152, 0.0722)) > 0.22 ? vec3(0.025, 0.027, 0.032) : vec3(0.86, 0.87, 0.88);
        albedo = mix(albedo, ink ? inkC : c, r.a);
      }
    }
  }
  else if (kind == 3) { rough = 0.7; }
  float sh = getShadow(wp, N, dist) * cloudShadow(wp);
  float ao = mix(0.72, 1.0, smoothstep(-0.7, 0.3, N.y));
  // (seen at a grazing angle a surface mirrors what is right behind it: below the horizon that is the ground, not the bright band of sky above it)
  float Ry = reflect(-V, N).y, rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * (1.0 - smoothstep(-0.02, 0.0, Ry)) * smoothstep(-0.3, -0.12, Ry);
  vec3 col = shadePBR(albedo, N, V, rough, metal, sh, ao, 1.0 - 0.8 * rim);
  col += shaObjFlood(wp, N, albedo, wp.y - uGroundY) * ao;   // sha3d fix round 2 (N3): the apron night flood on the aircraft [inf]
  if (kind == 1) {
    float Fg; vec3 refl = glassRefl(N, V, sh, 0.06, Fg) * vec3(0.92, 0.95, 0.97);
    col = col * (1.0 - Fg) + refl + emis * (1.0 - Fg);
  } else if (kind == 0 && winA > 0.01) {
    // painted cabin window: smooth glass over a dark cabin, warm light at night (as the kind-1 windows)
    float Fg; vec3 refl = glassRefl(N, V, sh, 0.06, Fg) * vec3(0.92, 0.95, 0.97);
    float h = hash12(floor(vec2(vLP.x * 2.0, sign(vLP.z)) + 13.0));
    vec3 cab = vec3(1.0, 0.78, 0.5) * (0.55 + 0.45 * h) * step(0.08, h) * uFusB.w;
    vec3 gl = col * 0.35 * (1.0 - Fg) + refl + cab * (1.0 - Fg);
    col = mix(col, gl, winA);
  }
  if (inner) col += vec3(0.02, 0.03, 0.05) * uFusB.w;             // faint instrument glow, as behind the other models' cockpit glass
  else if (kind == 0 && winA < 0.99) {
    // clear-coat on paint
    vec3 R2 = reflect(-V, N); float F = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 env = skyEnv(R2.y < 0.0 ? vec3(R2.x, -R2.y * 0.3, R2.z) : R2, 1.5);
    env = mix(env, uGroundBounce, 1.0 - smoothstep(-0.02, 0.0, R2.y));   // (was -0.2 .. 0: the evening sky shone along the lower edge of the fuselage where the ground is seen)
    vec3 H = normalize(uSunDir + V); float spec = D_GGX(max(dot(N, H), 0.0), 0.09) * 0.22 * F;
    col += env * F * 0.45 + uSunColor * spec * sh * max(dot(N, uSunDir), 0.0);
  } else if (kind == 4) {
    col += albedo * (0.6 + 40.0 * uFusB.w) * uLights;
  }
  col += vec3(1.0, 0.72, 0.2) * uSel * 0.35 * pow(1.0 - max(dot(N, V), 0.0), 3.0) * (0.3 + dot(uSkyUp, vec3(0.3)));
  col = applyFog(col, wp);
  writeOut(col, wp, 1.0);
}`;

// Wheels and fans drawn anew (js/aircraft/rig.js rotorMesh). A camera sees them averaged over the angle they turn while the shutter is open, so the
// surface stands still and its pattern is sampled over that angle (uSpin.y); motion vectors know only the motion of the aircraft, so nothing is blurred
// twice. Fan blades are drawn singly while they turn less than a tenth of their spacing during the exposure, then as their envelope with uFanMap
// (one blade spacing seen from the front, rig.js fanMap) averaged over the exact angle: whole spacings by their mean, the rest by samples.
export const ROTOR_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
uniform mat4 uModel; uniform mat4 uPrevModel; uniform vec4 uGroup[${N_GROUP * 3}]; uniform vec4 uSpin[${N_GROUP}]; // uSpin: angle, angle during the exposure, shown
centroid out vec3 vWP; centroid out vec3 vN; out vec2 vA; out vec2 vP; flat out vec4 vK; flat out mat3 vM;
void main(){
  int g = int(aExtra.x + 0.5); vec4 S = uSpin[g]; float kind = aCol.z; bool fast = S.y * aExtra.y > 0.628; vec3 p = aPos, n = aNrm;
  if (kind > 3.5 && kind < 4.5) { float c = cos(S.x), s = sin(S.x); vec2 q = aCol.xy * aCol.w; p.yz += vec2(c * q.x - s * q.y, s * q.x + c * q.y) - q; n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z); }
  vec4 a = uGroup[g * 3], b = uGroup[g * 3 + 1], d = uGroup[g * 3 + 2], h = vec4(p, 1.0); mat3 R = transpose(mat3(a.xyz, b.xyz, d.xyz));
  p = vec3(dot(a, h), dot(b, h), dot(d, h)); if (S.z < 0.5 || (kind > 3.5 && kind < 4.5 && fast) || (kind > 4.5 && kind < 5.5 && !fast)) p = vec3(0.0);
  vec4 wp = uModel * vec4(p, 1.0); vWP = wp.xyz; vM = mat3(uModel) * R; vN = vM * n; vA = aUV; vP = aCol.xy; vK = vec4(kind, S.x, S.y, aExtra.y);
  vec4 pwp = uPrevModel * vec4(p, 1.0); emitClip(wp.xyz, pwp.xyz);
}`;

export const ROTOR_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
uniform float uGroundY; uniform sampler2D uFanMap; uniform float uDirt;
centroid in vec3 vWP; centroid in vec3 vN; in vec2 vA; in vec2 vP; flat in vec4 vK; flat in mat3 vM;
const float TAU = 6.2831853;
float ring(float r, float a, float b, float aa) { return smoothstep(a - aa, a + aa, r) - smoothstep(b - aa, b + aa, r); }
// share of the exposure during which one of n equal marks (half angle h, one at angle 0) covers the angle th, when the marks turn by s meanwhile: exact
float marks(float th, float h, float n, float s) { float P = TAU / n; h = min(h, P * 0.5); vec2 x = vec2(th + s * 0.5, th - s * 0.5), k = floor(x / P + 0.5), I = k * 2.0 * h + clamp(x - k * P, -h, h); return (I.x - I.y) / s; }
// ... round marks of radius w (along the circle) x h (across), centred at c, seen at the radius r
float spots(float r, float th, float n, float c, float w, float h, float s) { float q = (r - c) / h; return abs(q) < 1.0 ? marks(th, w * sqrt(1.0 - q * q) / r, n, s) : 0.0; }
// what turns with the wheel, outer face: vent holes and tie bolts of the hub, the red slip mark across rim and tyre, lettering of the sidewall -> (dark, bright, red, letters)
vec4 hub(float r, float th, float s, float aa) {
  s = max(s, 1.6 * aa / max(r, 0.05)); float l = 0.0; if (r > 0.65 && r < 0.72) { float t = fract(th * 2.0 / TAU + 0.12), d = s > 0.03 ? 0.42 : step(0.42, fract(t * 61.0)) * step(0.25, fract(t * 23.0 + 0.4)); l = d * marks(th, 0.38, 2.0, s) * ring(r, 0.665, 0.705, aa) * (1.0 - smoothstep(0.006, 0.02, aa)); }
  return vec4(spots(r, th, 9.0, 0.245, 0.052, 0.042, s), spots(r, th + 0.17, 18.0, 0.352, 0.0135, 0.0135, s) + spots(r, th, 6.0, 0.115, 0.012, 0.012, s), marks(th, 0.012 / max(r, 0.1), 1.0, s) * ring(r, 0.44, 0.52, aa), l);
}
// the white spiral of the spinner
float swirl(float r, float th, float s, float aa) { float q = r / ${HUB.toFixed(3)}, w = 0.030 * smoothstep(0.08, 0.3, q) + 0.010; return marks(th - 6.0 * pow(q, 0.8) - 0.4, w / max(r, 0.01), 1.0, max(s, 1.6 * aa / max(r, 0.01))) * ring(q, 0.10, 0.80, aa * 3.0); }
void main(){
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
  int kind = int(vK.x + 0.5); float r = length(vP), th = atan(vP.y, vP.x) - vK.y, sm = vK.z, aa = max(length(vec2(dFdx(vP.x), dFdy(vP.x))), length(vec2(dFdx(vP.y), dFdy(vP.y)))) * 0.75 + 1e-4;
  vec3 alb = vec3(0.03); float rough = 0.8, metal = 0.0, ao = 1.0;
  if (kind <= 1) {
    if (r < 0.468) {
      vec4 h = kind == 0 ? hub(r, th, sm, aa) : vec4(0.0);
      alb = kind == 0 ? vec3(0.50, 0.51, 0.52) : vec3(0.07, 0.068, 0.066); rough = 0.42; metal = 0.15; ao = kind == 0 ? mix(0.55, 1.0, smoothstep(0.33, 0.42, r)) : 0.45; if (r < 0.085) { alb *= 0.75; ao = 0.95; }
      alb = mix(alb, vec3(0.008), h.x); ao *= 1.0 - 0.6 * h.x; alb = mix(alb, vec3(0.30), min(h.y, 1.0) * 0.8); alb = mix(alb, vec3(0.45, 0.02, 0.015), h.z);
      alb *= 1.0 - 0.45 * uDirt * (1.0 - smoothstep(0.15, 0.42, r)); alb *= 1.0 - 0.55 * ring(r, 0.452, 0.47, aa);
    } else {
      vec4 h = kind == 0 ? hub(r, th, sm, aa) : vec4(0.0);
      alb = vec3(0.030, 0.029, 0.028) * (1.0 - 0.35 * (ring(r, 0.545, 0.553, aa) + ring(r, 0.625, 0.632, aa) + ring(r, 0.80, 0.806, aa))); alb = mix(alb, vec3(0.055, 0.050, 0.044), 0.6 * smoothstep(0.82, 0.96, r)); alb = mix(alb, vec3(0.45, 0.02, 0.015), h.z); alb += vec3(0.045) * h.w; if (kind == 1) ao = 0.7;
    }
  } else if (kind == 2) {
    float a = abs(vA.x), w = max(fwidth(vA.x), 1e-4), gr = 0.0; gr = 2.0 - smoothstep(0.022, 0.022 + w, abs(a - 0.15)) - smoothstep(0.022, 0.022 + w, abs(a - 0.43));   // four grooves around the tread
    alb = mix(vec3(0.060, 0.056, 0.050), vec3(0.008), clamp(gr, 0.0, 1.0) * clamp(0.03 / w, 0.0, 1.0)); rough = 0.88;
  } else if (kind == 3) {
    alb = mix(vec3(0.030, 0.031, 0.034), vec3(0.85), swirl(r, th, sm, aa)); rough = 0.3;
  } else if (kind == 4) {
    float u = clamp((vA.y - ${HUB.toFixed(3)}) / (1.0 - ${HUB.toFixed(3)}), 0.0, 1.0), e = max(fwidth(vA.x), 1e-4), le = 1.0 - smoothstep(-e, e, vA.x - (0.05 + 0.09 * u * u));
    alb = mix(vec3(0.140, 0.143, 0.150), vec3(0.66, 0.65, 0.63), le); metal = le * 0.85; rough = mix(0.36, 0.28, le); ao = mix(1.0, 0.35, smoothstep(0.0, 1.0, vA.x)) * mix(0.55, 1.0, smoothstep(0.0, 0.35, u));
  } else if (kind == 5) {
    float u = clamp((r - ${HUB.toFixed(3)}) / (1.0 - ${HUB.toFixed(3)}), 0.02, 0.98), m = vK.w / TAU, x = th * m, w = sm * m, f = fract(w), n = floor(w); vec3 q = vec3(0.0);   // (n whole spacings and the part f of one; the lower half of the map holds its mean over the angle)
    for (int k = 0; k < 14; k++) q += textureLod(uFanMap, vec2(x + (w - f) * 0.5 + f * ((float(k) + 0.5) / 14.0 - 0.5), u * 0.5), 0.0).rgb; q /= 14.0;
    if (n > 0.5) q = (textureLod(uFanMap, vec2(0.0, u * 0.5 + 0.5), 0.0).rgb * n + q * f) / w;
    float nt = clamp(q.r * 2.0 - 1.0, -0.95, 0.95); vec2 d = vP / max(r, 1e-4); N = normalize(vM * vec3(sqrt(1.0 - nt * nt), -nt * d.y, nt * d.x));
    vec3 A = normalize(vM[0]); if (dot(A, V) < 0.0) { A = -A; N = -N; } float c = max(0.4 - dot(N, V), 0.0); N = normalize(N + A * c * c * 1.2 / max(dot(A, V), 0.2));   // (what of the blades is turned away is not seen)
    alb = mix(vec3(0.140, 0.143, 0.150), vec3(0.66, 0.65, 0.63), q.b); metal = q.b * 0.85; rough = 0.42; ao = mix(1.0, 0.45, clamp(q.g * 1.1, 0.0, 1.0)) * mix(0.55, 1.0, smoothstep(0.0, 0.35, u));
  } else { alb = r > 1.002 ? vec3(0.10, 0.10, 0.105) : vec3(0.012); rough = 0.7; ao = 0.4; }
  float sh = getShadow(wp, N, dist) * cloudShadow(wp); vec3 col = shadePBR(alb, N, V, rough, metal, sh, ao, kind >= 3 ? 0.6 : 1.0) + shaObjFlood(wp, N, alb, wp.y - uGroundY) * ao;
  col = applyFog(col, wp); writeOut(col, wp, 1.0);
}`;
