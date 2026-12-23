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
// uSkinOn = 1: the aircraft is near and its livery has a close-range skin (tools/liveries/skin.py, js/live/skin.js, docs/phase4/skin.md): joints, doors, windows,
//   lettering and stains are drawn from distances, the wing gets its materials, the cockpit glass its frames and a room behind it, and the paint a clear coat.
import './objects.js';   // sha3d fix round 2 (review_visual_fix1.md N3): defines the <sha_obj_flood> chunk (apron flood on objects, inf)
import { N_PART, N_GROUP, PART, PARTS, HUB, GEAR } from '../aircraft/rig.js';
import { defineChunk } from '../gl.js';
import { SKIN as SKIN_CONST } from '../../data/liveries/CES/b77w-skin.js';
import { ENG_77W as ENG } from '../aircraft/stretch.js';
export const ACR_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
uniform mat4 uModel; uniform mat4 uPrevModel; uniform float uGearUp;
uniform float uGearT; uniform float uGearDoor; uniform vec4 uGearRig; uniform vec4 uGearB; // own-gear retraction: swing of the legs, opening of the belly doors (js/aircraft/rig.js gearCycle), pivots (js/live/models.js gearLegs / gearPivots)
layout(location=9) in vec4 aSkin; out vec4 vSk; // close-range skin: the chart of the vertex, or on the cockpit panes the distances to their sides (js/live/skin.js; 0 without one)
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
  if (gz && (uGearT > 0.0005 || uGearDoor > 0.0005)) {
    if (leg == 1) { float a = uGearT * uGearB.x; p.xy = rot2(p.xy - uGearRig.xy, a) + uGearRig.xy; n.xy = rot2(n.xy, a); }  // nose: forward about z
    else if (leg == 2 || leg == 3) {  // mains: inboard about x through the strut top
      float sg = leg == 3 ? 1.0 : -1.0; float a = uGearT * uGearB.y * sg; vec2 q = vec2(uGearRig.z, uGearRig.w * sg);
      p.yz = rot2(p.yz - q, a) + q; n.yz = rot2(n.yz, a);
    } else if (leg == 5 || leg == 6) { if (uGearT > 0.0005) p = vec3(0.0); }  // braces fold away during the swing
    else if (leg == 7 || leg == 8) {  // belly doors: hang from their hinges beside the keel, the outboard edge down (the legs come in from outboard)
      float sg = leg == 8 ? -1.0 : 1.0; float a = uGearDoor * ${(-GEAR.door).toFixed(5)} * sg;
      vec2 q = vec2(uGearB.z, -uGearB.w * sg); p.yz = rot2(p.yz - q, a) + q; n.yz = rot2(n.yz, a);
    }
  }
  if (uGearUp > 0.5 && gz && leg != 4 && leg != 7 && leg != 8 && !(uGearUp > 1.5 && (leg == 2 || leg == 3))) p = vec3(0.0); // retracted gear & open doors collapse away; 2: the wells of the main gear are open and its legs stay in sight (737)
  vec4 wp = uModel * vec4(p, 1.0);
  vWP = wp.xyz; vN = normalize(mat3(uModel) * n); vUV = aUV; vLP = aPos; vLN = aNrm; vSk = aSkin;
  vMat = aCol; vMat2 = vec4(ex, aExtra.yzw);
  vec4 pwp = uPrevModel * vec4(p, 1.0);
  emitClip(wp.xyz, pwp.xyz);
}`;

// The close-range skin. Lengths in units of the model (1.007 to a metre of the aircraft); charts, channels and ranges: header of tools/liveries/skin.py; the shape of wing, fin and
// tailplane: tools/liveries/skins/CES_b77w.py le() te() ..., the same numbers.
defineChunk('acr_skin', `
uniform sampler2D uSkin; uniform float uSkinOn; uniform vec3 uPaint[4]; in vec4 vSk;
struct Skin { float seam, gap, edge, win, mark, dirt, coatK, sky, ground; vec3 paint; float metal, rough, px; vec3 bump; float a, b; };   // bump: slope of the skin along x (forward), across, and 0; a, b: place in the window
vec4 skTex(vec2 p, vec2 gx, vec2 gy){ const vec2 k = vec2(1.0 / 4096.0, 1.0 / 2048.0); return textureGrad(uSkin, p * k, gx * k, gy * k); }
// how much of the pixel lies inside an edge: v the stored distance (0.5 on the edge), range: metres from 0 to 1, lo: the least width of the pixel
float skIn(float v, float range, float lo){ float g = length(vec2(dFdx(v), dFdy(v))); return clamp((0.5 - v) / min(max(g, lo / range), 1.0) + 0.5, 0.0, 1.0); }
// a line of half width w at the distance d
float skLine(float d, float w, float px){ float h = 0.5 * px; return min(2.0 * w / px, 1.0) * (1.0 - smoothstep(max(w - h, 0.0), max(w, h) + h, d)); }
void skJoint(inout Skin S, float v, float lo, float hi){
  float a = 1.0 - abs(2.0 * v - 1.0), d = 0.1 * a, px = clamp(length(vec2(dFdx(a), dFdy(a))) * 0.1, 2.2 * lo, hi), f = 1.0 - smoothstep(0.03, 0.08, px); if (v > 0.5) { S.gap = skLine(d, 0.0045, px) * f; S.edge = skLine(abs(d - 0.0095), 0.0022, px) * f; } else S.seam = skLine(d, 0.0022, px) * f;
}
// bare aluminium, the grey coat of the wing box, grey wing paint, cowl paint [colours measured roughly on photographs, inf]
const vec3 SK_AL = vec3(0.80, 0.81, 0.825), SK_COAT = vec3(0.200, 0.208, 0.218), SK_GREY = vec3(0.335, 0.345, 0.355), SK_COWL = vec3(0.58, 0.60, 0.60), SK_WHITE = vec3(0.745, 0.75, 0.745);
void skBody(inout Skin S, vec3 p, vec3 gx, vec3 gy){
  float s = -p.x, yc = s < 10.0 ? -0.64 * (1.0 - s * 0.1) * (1.0 - s * 0.1) : max(0.0, 0.085 * (s - 55.5)), az = abs(p.z), dy = p.y - yc, r2 = max(az * az + dy * dy, 0.01), sg = p.z < 0.0 ? -1.0 : 1.0, th = atan(az, dy); bool stb = p.z > 0.0;
  vec2 ds = -vec2(gx.x, gy.x), dt = (dy * sg * vec2(gx.z, gy.z) - az * vec2(gx.y, gy.y)) / r2, da = dt * 3.1; float fs = length(ds), fa = length(da), lo = 0.4 * min(fs, fa), hi = max(fs, fa);
  vec4 t = skTex(vec2(s * 54.61333, clamp(th * 162.9747, 0.75, 511.25) + (stb ? 512.0 : 0.0)), vec2(ds.x * 54.61333, dt.x * 162.9747), vec2(ds.y * 54.61333, dt.y * 162.9747));
  S.px = hi; skJoint(S, t.r, lo, hi); if (s < 1.2) { float w = max(fs, 0.0015); S.gap = max(S.gap, skLine(abs(s - 0.98 + 0.085 * th), 0.0035, w) * (1.0 - smoothstep(0.03, 0.08, w))); } S.win = skIn(t.g, 0.2, lo); S.mark = skIn(t.a, 0.1, lo); S.dirt = t.b;
  S.a = fract((s - WIN.x) / WIN.y + 0.5) * WIN.y - 0.5 * WIN.y; S.b = p.y - WIN.z;
  vec2 q = vec2((s - 4.2) * 110.0, (2.045455 - p.y) * 110.0); if (q.x > 0.0 && q.x < 2816.0 && q.y > 0.0 && q.y < 192.0) {   // titles, in the side view
    vec3 c = skTex(vec2(q.x, 1536.0 + clamp(q.y, 0.75, 191.25) + (stb ? 192.0 : 0.0)), 110.0 * vec2(ds.x, -gx.y), 110.0 * vec2(ds.y, -gy.y)).rgb;
    S.paint = mix(S.paint, uPaint[1], skIn(c.r, 0.08, lo)); S.paint = mix(S.paint, uPaint[2], skIn(c.g, 0.08, lo)); S.paint = mix(S.paint, uPaint[3] * 0.55, skIn(c.b, 0.08, lo));
  }
  // what the aircraft itself hides from this place of the sky and of the ground
  vec2 o = vec2(clamp(s * 6.826667, 0.75, 511.25), 1920.0 + clamp(th * 40.7437, 0.75, 127.25)); S.sky = 1.0 - textureLod(uSkin, o / vec2(4096.0, 2048.0), 0.0).r; S.ground = 1.0 - textureLod(uSkin, (o + vec2(512.0, 0.0)) / vec2(4096.0, 2048.0), 0.0).r;
  // the skin sags a little between frames (0.533 m) and stringers (0.24 m), every field in its own way: what breaks a long reflection into pieces
  float u = s / 0.5371, w = th * 3.1 / 0.24, row = floor(w), h1 = hash12(vec2(floor(u), row)), h2 = hash12(vec2(row, floor(u) + 71.0)); float k = 1.0 - smoothstep(0.08, 0.25, hi), k2 = 1.0 - smoothstep(0.035, 0.11, hi);
  S.bump = vec3(-cos(fract(u) * 6.2832) * (0.0016 + 0.0030 * h1) * k + (h2 - 0.5) * 0.0024 * k2, cos(fract(w) * 6.2832) * (0.0010 + 0.0022 * h2) * k2, 0.0) + vec3((vnoise(vec2(s * 0.55, th * 2.3)) - 0.5) * 0.007, (vnoise(vec2(s * 0.31 + 40.0, th * 1.7)) - 0.5) * 0.009, 0.0) * (1.0 - smoothstep(0.35, 1.1, hi));
}
void skWing(inout Skin S, vec3 p, vec3 n, vec3 gx, vec3 gy){
  float z = abs(p.z), x = -p.x, le = z < 8.2 ? 24.437 + 0.7233 * z : z < 30.4 ? 24.82 + 0.6767 * z : 45.39 + (z - 30.4) * (0.30 + 0.58 * (z - 30.4)), te = z < 11.0 ? 40.43 : z < 30.4 ? 40.43 + 0.363 * (z - 11.0) : 47.47 + 0.74 * (z - 30.4), c = te - le, u = (x - le) / c;
  float slat = z < 9.4 ? 1.02 - 0.02 * z : 0.86 - 0.016 * (z - 9.4); bool top = n.y > 0.0; float lc = z < 8.2 ? 0.7233 : 0.6767, tc = z < 11.0 ? 0.0 : 0.363; float sg = p.z < 0.0 ? -1.0 : 1.0;
  vec2 dz = sg * vec2(gx.z, gy.z), dx = -vec2(gx.x, gy.x), du = (dx - lc * dz - u * (tc - lc) * dz) / c; float fz = length(dz), fx = length(dx), lo = 0.4 * min(fz, fx) + 1e-4, hi = max(fz, fx);
  vec4 t = skTex(vec2((z - 3.0) * 68.26667 + (top ? 0.0 : 2048.0), 1024.0 + clamp(u * 512.0, 0.75, 511.25)), vec2(dz.x * 68.26667, du.x * 512.0), vec2(dz.y * 68.26667, du.y * 512.0));
  S.px = hi; skJoint(S, t.r, lo, hi); S.mark = skIn(t.a, 0.1, lo); S.dirt = t.b; float box = skIn(t.g, 0.4, lo);
  float al = z > 4.3 && z < 30.3 && (z < 8.9 || z > 11.4) ? 1.0 - smoothstep(-0.5, 0.5, (x - le - slat) / max(hi, 0.002)) : z < 4.3 ? 1.0 - smoothstep(-0.5, 0.5, (x - le - 1.0) / max(hi, 0.002)) : 0.0;
  float pn = hash12(vec2(floor((z - 5.2) / 2.35), top ? 3.0 : 5.0) + floor(u * 4.0));
  if (top) { S.paint = mix(SK_GREY, SK_COAT * (0.94 + 0.12 * pn), box); S.rough = mix(0.32, 0.46, box); S.coatK = mix(0.7, 0.25, box); }
  else { S.paint = SK_GREY * mix(1.0, 0.90 + 0.06 * pn, box); S.rough = 0.40; S.coatK = 0.45; }
  if (al > 0.0) { S.paint = mix(S.paint, SK_AL * (0.96 + 0.08 * hash12(vec2(floor(z / 2.7), 9.0))), al); S.metal = 0.86 * al; S.rough = mix(S.rough, 0.29 + 0.08 * vnoise(vec2(z * 3.0, u * 300.0)), al); S.coatK *= 1.0 - al; S.dirt *= 1.0 - 0.5 * al; }
  float k = 1.0 - smoothstep(0.03, 0.10, hi), kl = 1.0 - smoothstep(0.12, 0.40, hi); S.bump = vec3((vnoise(vec2(x * 2.4, z * 1.5)) - 0.5) * 0.010 * kl + cos(fract(x / 0.21) * 6.2832) * 0.0016 * k, (vnoise(vec2(x * 1.1 + 9.0, z * 1.9)) - 0.5) * 0.010 * kl, 0.0);
}
void skTail(inout Skin S, vec3 p, vec3 gx, vec3 gy, bool fin){
  float x = -p.x, b = fin ? p.y : abs(p.z), le = fin ? 61.20 + 0.907 * (b - 3.0) : 62.80 + 0.769 * b, te = fin ? 69.376 + 0.3676 * (b - 3.0) : 69.83 + 0.382 * b, u = (x - le) / (te - le), sg = fin ? 1.0 : (p.z < 0.0 ? -1.0 : 1.0);
  vec2 db = fin ? vec2(gx.y, gy.y) : sg * vec2(gx.z, gy.z), dx = -vec2(gx.x, gy.x), dv = db / (fin ? 9.5 : 9.95), du = (dx - (fin ? 0.907 + u * (0.3676 - 0.907) : 0.769 + u * (0.382 - 0.769)) * db) / (te - le); float fb = length(db), fx = length(dx), lo = 0.4 * min(fb, fx) + 1e-4, hi = max(fb, fx);
  vec4 t = skTex(vec2((fin ? 3328.0 : 3712.0) + clamp(u * 384.0, 0.75, 383.25), 1792.0 + clamp((b - (fin ? 2.9 : 0.8)) / (fin ? 9.5 : 9.95) * 256.0, 0.75, 255.25)), vec2(du.x * 384.0, dv.x * 256.0), vec2(du.y * 384.0, dv.y * 256.0));
  S.px = hi; skJoint(S, t.r, lo, hi); S.mark = skIn(t.a, 0.1, lo); S.dirt = t.b;
  if (fin) {
    float al = skIn(t.g, 0.4, lo); S.metal = 0.86 * al; S.rough = mix(S.rough, 0.30, al); S.coatK = 1.0 - al;
    vec2 q = vec2((x - SIGN.x) * SIGN.k + 256.0, (SIGN.y - p.y) * SIGN.k + 208.0);
    if (q.x > 0.75 && q.x < 511.25 && q.y > 0.75 && q.y < 415.25) { vec3 c = skTex(q + vec2(2816.0, 1536.0), SIGN.k * vec2(dx.x, -gx.y), SIGN.k * vec2(dx.y, -gy.y)).rgb; S.paint = mix(S.paint, uPaint[1], skIn(c.r, 0.08, lo)); S.paint = mix(S.paint, uPaint[2], skIn(c.g, 0.08, lo)); }
    S.paint = mix(S.paint, SK_AL, al);
  } else { S.paint = SK_GREY * 1.12; S.rough = 0.36; S.coatK = 0.6; float al = skIn(t.g, 0.4, lo); S.paint = mix(S.paint, SK_AL, al); S.metal = 0.86 * al; S.rough = mix(S.rough, 0.30, al); S.coatK *= 1.0 - al; }
  S.bump = vec3((vnoise(vec2(x * 1.9, b * 1.1)) - 0.5) * 0.007, (vnoise(vec2(x * 0.8 + 5.0, b * 1.7)) - 0.5) * 0.007, 0.0) * (1.0 - smoothstep(0.15, 0.50, hi));
}
void skCowl(inout Skin S, vec3 p, vec3 gx, vec3 gy){
  // the nacelle has its true length (js/aircraft/stretch.js ENG_77W), the picture was drawn for the longer one of the model: s is the station in the picture, its lip, two joints and nozzle on those of the cowl; the lip leans
  float dy = p.y - ENG.Y, dz = abs(p.z) - ENG.Z, q = (ENG.X - p.x) / ENG.K, w = smoothstep(0.10, 0.88, q); q += ENG.LEAN * (1.0 - w) * dy; vec2 k = q < 1.30 ? vec2(1.2333, 0.0567) : q < ENG.JOINT ? vec2(1.00518, 0.35326) : vec2(1.1406, -0.08414);
  float s = q * k.x + k.y, r2 = max(dy * dy + dz * dz, 0.5), th = atan(abs(dz), dy), sg = p.z * dz < 0.0 ? -1.0 : 1.0; vec2 ds = -k.x * vec2(gx.x, gy.x), dt = (dy * sg * vec2(gx.z, gy.z) - abs(dz) * vec2(gx.y, gy.y)) / r2; float fs = length(ds), fa = length(dt) * 1.87, lo = 0.4 * min(fs, fa) + 1e-4, hi = max(fs, fa);
  vec4 t = skTex(vec2(3328.0 + clamp(s * 85.33333, 0.75, 767.25), 1536.0 + clamp(th * 81.4873, 0.75, 255.25)), vec2(ds.x * 85.33333, dt.x * 81.4873), vec2(ds.y * 85.33333, dt.y * 81.4873));
  S.px = hi; skJoint(S, t.r, lo, hi); S.mark = skIn(t.a, 0.1, lo); S.dirt = t.b; float al = skIn(t.g, 0.4, lo); S.paint = mix(SK_COWL, SK_AL, al); S.metal = al;
  if (hi < 0.012) { float e = abs(abs(s - 0.55) - 0.042), a = (fract(th * 1.87 / 0.042) - 0.5) * 0.042; S.seam = max(S.seam, 0.8 * clamp((0.0042 - length(vec2(e, a))) / hi + 0.5, 0.0, 1.0) * (1.0 - smoothstep(0.006, 0.012, hi))); }   // (the rivets of the lip)
  S.rough = mix(0.3, 0.17, al); S.coatK = 1.0 - al;
  S.bump = vec3((vnoise(vec2(s * 1.3, th * 2.0)) - 0.5) * 0.006, (vnoise(vec2(s * 0.9 + 3.0, th * 3.1)) - 0.5) * 0.006, 0.0) * (1.0 - smoothstep(0.15, 0.50, hi));
}
// The room behind the cockpit panes [inf]: a box in the units of the model with the edge of the instrument panel, the seats' height, a rear wall, and the panes of the other side, through which one sees the sky
vec3 skPit(vec3 p, vec3 d, vec3 sky, float night){
  vec3 lo = vec3(-4.9, -0.9, -1.72), hi = vec3(-1.0, 1.62, 1.72), t3 = mix(lo - p, hi - p, step(0.0, d)) / (d + sign(d + 1e-6) * 1e-5); float t = min(t3.x, min(t3.y, t3.z)), tp = d.y < -1e-4 ? (0.50 - p.y) / d.y : 1e3; vec3 h = p + d * t, hp = p + d * tp; float l = 0.030;
  if (tp > 0.0 && tp < t && hp.x > -2.55) return sky * (0.016 + 0.050 * smoothstep(-2.6, -1.7, hp.x)) + night * vec3(0.004, 0.006, 0.010);   // the glare shield: black cloth
  if (t == t3.z && h.y > 0.50 && h.y < 1.02 && h.x > -3.15 && h.x < -1.7 && fract((h.x + 3.18) / 0.55) > 0.12) return sky * vec3(0.42, 0.50, 0.47);
  float in_ = exp(-0.55 * max(-1.9 - h.x, 0.0));   // (daylight falls in through the front)
  if (h.y > 1.6) { vec2 g = abs(fract(h.xz * vec2(5.0, 6.0)) - 0.5); l = (abs(h.z) < 0.42 && h.x < -2.5 ? 0.045 + 0.05 * step(0.36, max(g.x, g.y)) : 0.115) * (0.35 + 0.65 * in_); } else if (h.x < -4.8) l = 0.10 * smoothstep(-1.0, 1.4, h.y); else l = 0.085 * (0.3 + 0.7 * in_);
  float seat = step(abs(abs(p.z + d.z * (-3.3 - p.x) / min(d.x, -1e-3)) - 0.62), 0.27) * step(p.y + d.y * (-3.3 - p.x) / min(d.x, -1e-3), 0.98) * step(d.x, -0.05); return sky * mix(l, 0.018, seat) + night * vec3(0.010, 0.014, 0.022) * (0.4 + l * 12.0);
}
`.replace(/WIN\.([xyz])/g, (m, k) => SKIN_CONST.win['xyz'.indexOf(k)].toFixed(5)).replace(/ENG\.([A-Z]+)/g, (m, k) => ENG[k.toLowerCase()].toFixed(4)).replace(/SIGN\.([xyk])/g, (m, k) => (k === 'k' ? SKIN_CONST.sign_k : SKIN_CONST.sign['xy'.indexOf(k)]).toFixed(3)));

const SHADE_SKIN = `vec3 skMirror(vec3 R, float lod){ return skyEnv(R, lod); }        // (the picture of the sky holds the ground below the horizon)
// everything of an aircraft that is near and has a skin, apart from metal parts, lamps and black parts
void shadeSkin(vec3 wp, vec3 N, vec3 V, float dist, int kind, vec3 albedo, float rough, float metal){
  mat3 M = mat3(uModel); float sc = length(M[0]); vec3 gx = dFdx(vLP), gy = dFdy(vLP), vm = V * M / sc; float night = uFusB.w * mix(0.10, 1.0, smoothstep(0.03, -0.09, uSunDir.y));   // (while the sun is up the lamps of the cabin do not show beside sunlit paint)
  if (kind == 1) {   // cockpit panes: seal, glass, room behind
    float d = min(min(vSk.x, vSk.y), min(vSk.z, vSk.w)), px = max(length(vec2(dFdx(d), dFdy(d))), 1e-4), glass = clamp((d - 0.030) / px + 0.5, 0.0, 1.0), rim = clamp((d - 0.012) / px + 0.5, 0.0, 1.0);
    float sh = getShadow(wp, N, dist) * cloudShadow(wp); vec3 sky = uSkyUp * 0.55 + uSkyHorizon * 0.45, R = reflect(-V, N); R = normalize(R + (vec3(vnoise(vLP.xy * 7.0), vnoise(vLP.yz * 7.0), 0.5) - 0.5) * 0.02);
    float NoV = max(dot(N, V), 0.0), F = 0.095 + 0.905 * pow(1.0 - NoV, 5.0); vec3 H = normalize(uSunDir + V), c = skPit(vLP, -vm, sky, night) * vec3(0.86, 0.95, 0.92) * (1.0 - F) + skMirror(R, 0.0) * F * vec3(0.95, 0.98, 1.0) + uSunColor * min(D_GGX(max(dot(N, H), 0.0), 0.06), 400.0) * 0.25 * F * max(dot(N, uSunDir), 0.0) * sh;
    vec3 seal = shadePBR(vec3(0.022), N, V, 0.55, 0.0, sh, 1.0, 1.0), post = shadePBR(SK_WHITE * 0.5, N, V, 0.4, 0.0, sh, 1.0, 1.0); c = mix(mix(post, seal, rim), c, glass);
    writeOut(applyFog(c + vec3(1.0, 0.72, 0.2) * uSel * 0.35 * pow(1.0 - NoV, 3.0), wp), wp, 1.0); return;
  }
  int ch = int(vSk.x + 0.5); Skin S; S.seam = S.gap = S.edge = S.win = S.mark = 0.0; S.dirt = 0.05; S.coatK = 1.0; S.sky = S.ground = 1.0; S.paint = SK_WHITE; S.metal = metal; S.rough = rough; S.px = 0.05; S.bump = vec3(0.0); S.a = S.b = 0.0;
  if (ch == 1) skBody(S, vLP, gx, gy); else if (ch == 2) skWing(S, vLP, vLN, gx, gy); else if (ch == 3) skTail(S, vLP, gx, gy, true); else if (ch == 4) skTail(S, vLP, gx, gy, false); else if (ch == 5) skCowl(S, vLP, gx, gy); else if (ch == 6) { S.paint = vec3(0.035); S.rough = 0.8; S.coatK = 0.0; S.sky = S.ground = 0.35; } else { S.paint = albedo * 0.865; S.coatK = (1.0 - metal) * (1.0 - smoothstep(0.40, 0.62, rough)); }
  // far away the picture of the livery takes over (its windows and titles are the average of what is here)
  vec3 col0 = S.paint; S.paint = mix(S.paint, vec3(0.012, 0.016, 0.060), S.mark * 0.94); S.paint *= mix(vec3(1.0), vec3(0.40, 0.36, 0.31), min(S.dirt, 1.0) * 0.62); S.paint *= 1.0 - 0.42 * S.seam; S.paint = mix(S.paint, min(S.paint * 1.25 + 0.03, vec3(0.8)), 0.6 * S.edge); S.paint *= 1.0 - 0.88 * S.gap; S.metal *= 1.0 - max(S.gap, S.mark); S.coatK *= (1.0 - 0.9 * S.gap) * (1.0 - 0.6 * min(S.dirt, 1.0)); S.rough = mix(S.rough, 0.6, min(S.dirt, 1.0) * 0.7);
  // the slopes of the skin: along the body, and across it
  vec3 T = normalize(M[0] - N * dot(N, M[0])), B = cross(N, T), Nc = normalize(N + T * S.bump.x + B * S.bump.y);
  float sh = getShadow(wp, N, dist) * cloudShadow(wp), up = N.y * 0.5 + 0.5, occ = mix(S.ground, S.sky, smoothstep(0.15, 0.85, up)), ao = (ch == 1 ? 1.0 : mix(0.72, 1.0, smoothstep(-0.7, 0.3, N.y))) * occ * (1.0 - 0.5 * S.gap), NoV = max(dot(Nc, V), 0.0);
  vec3 col = shadePBR(S.paint, mix(N, Nc, S.metal), V, mix(max(S.rough, 0.5), S.rough, S.metal), S.metal, sh, ao, mix(0.0, 1.0, S.metal)) + shaObjFlood(wp, N, S.paint, wp.y - uGroundY) * ao, H = normalize(uSunDir + V), R = reflect(-V, Nc);
  if (S.win > 0.001) {   // cabin window: black seal, pane, white tunnel, blind or cabin behind
    float side = vLP.z < 0.0 ? 1.0 : 7.0, id = floor((-vLP.x - ${SKIN_CONST.win[0].toFixed(5)}) / ${SKIN_CONST.win[1].toFixed(5)} + 0.5), h = hash12(vec2(id, side)), h2 = hash12(vec2(id + 31.0, side)); float cn = max(dot(V, N), 0.35), k = 0.070 / cn; vec2 half_ = vec2(0.115, 0.165);
    vec4 dd = vec4(7.088, 17.490, 33.449, 47.082) + vLP.x; float d5 = 60.383 + vLP.x; for (int i = 0; i < 4; i++) if (abs(dd[i]) < 0.14) d5 = dd[i]; if (abs(d5) < 0.14) { S.a = -d5; half_ = vec2(0.062, 0.145); h = 0.9; }   // (the small window of a door)
    vec2 q = vec2(S.a + vm.x * k, S.b - vm.y * k + 0.012), e = max(abs(q) - half_ + 0.055, 0.0); float in2 = smoothstep(0.012, -0.012, length(e) - 0.055); vec3 amb = (uSkyHorizon * 0.7 + uSkyUp * 0.3) * S.sky;
    float cl = h < 0.20 ? 1.0 : h < 0.42 ? 0.25 + 0.55 * h2 : 0.0, bl = smoothstep(-0.008, 0.008, q.y - (0.175 - 0.35 * cl)) * step(0.01, cl); vec3 room = amb * mix(0.022 + 0.02 * h2, 0.20, bl), tun = amb * 0.07; room += vec3(1.0, 0.78, 0.5) * night * mix(0.55 + 0.45 * h2, 0.16, bl);
    vec3 Nw = normalize(N + T * (-S.a * 0.05 + (h - 0.5) * 0.022) + B * ((h2 - 0.5) * 0.022 + S.b * 0.03)); float F = 0.070 + 0.930 * pow(1.0 - max(dot(Nw, V), 0.0), 5.0); vec3 Rw = reflect(-V, Nw), Hw = normalize(uSunDir + V);
    vec3 g = mix(tun, room, in2) * (1.0 - F) + skMirror(Rw, 0.0) * F + uSunColor * min(D_GGX(max(dot(Nw, Hw), 0.0), 0.06), 250.0) * 0.25 * F * max(dot(Nw, uSunDir), 0.0) * sh; col = mix(col, g, S.win); S.coatK *= 1.0 - S.win;
  }
  if (S.coatK > 0.0) {   // clear coat: sky, ground and sun in a thin glossy layer
    float F = (0.042 + 0.958 * pow(1.0 - NoV, 5.0)) * S.coatK, so = R.y > 0.0 ? mix(1.0, S.sky, 0.8) : mix(1.0, S.ground, 0.8); vec3 env = skMirror(R, 0.6 + 2.4 * smoothstep(0.08, 0.6, S.px));   // (the waviness fades out before a pixel is as wide as a wave, else it would flicker; the mirror is blurred instead)
    if (R.y < -0.02 && wp.y - uGroundY < 14.0) { float t = (wp.y - uGroundY) / -R.y; if (t < 45.0) env *= mix(0.42, 1.0, mix(getShadow(wp + R * t + vec3(0.0, 0.05, 0.0), vec3(0.0, 1.0, 0.0), dist), 1.0, smoothstep(20.0, 45.0, t))); }   // (the shadow of the aircraft itself on the ground)
    float gl = 0.075, nh = max(dot(Nc, H), 0.0); col = col * (1.0 - F) + env * F * so + uSunColor * min(D_GGX(nh, gl), 500.0) * 0.25 * F * smoothstep(0.0, 0.05, dot(N, uSunDir)) * max(dot(Nc, uSunDir), 0.0) * sh;
  }
  col += vec3(1.0, 0.72, 0.2) * uSel * 0.35 * pow(1.0 - max(dot(N, V), 0.0), 3.0) * (0.3 + dot(uSkyUp, vec3(0.3)));
  writeOut(applyFog(col, wp), wp, 1.0);
}
`;

const acrFs = (skin) => `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
${skin ? '#include <acr_skin>' : ''}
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
${skin ? SHADE_SKIN : ''}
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
${skin ? `  if (uSkinOn > 0.5 && kind == 3 && zone == 0 && vLP.x > -3.6 && vLP.y > 0.0) { kind = 0; albedo = vec3(0.861); rough = 0.4; }   // (black corners of the model beside the panes)
  if (uSkinOn > 0.5 && !plug && !inner && (kind == 0 || (kind == 1 && vLP.x > -uFusB.z))) { shadeSkin(wp, N, V, dist, kind, albedo, rough, metal); return; }
` : ''}  float sh = getShadow(wp, N, dist) * cloudShadow(wp);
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
// (the program without the skin is a third shorter: js/live/models.js SHARP.budget chooses, before js/scene.js makes the program)
export let ACR_FS = acrFs(true); export function skinShader(on) { ACR_FS = acrFs(!!on); }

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
