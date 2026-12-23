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
//   matrix (uPart, three rows each) is applied before the retraction of the legs. js/aircraft/detail_rotor.js draws the wheels and fans anew (program 'rotor').
// uSkinOn = 1: the aircraft is near and its livery has a close-range skin (tools/liveries/skin.py, js/live/skin.js, docs/phase4/skin.md): joints, doors, windows,
//   lettering and stains are drawn from distances, the wing gets its materials, the cockpit glass its frames and a room behind it, and the paint a clear coat.
import './objects.js';   // sha3d fix round 2 (review_visual_fix1.md N3): defines the <sha_obj_flood> chunk (apron flood on objects, inf)
import { GEAR_DIRT } from '../aircraft/gear_dirt.js';
import { N_PART, N_GROUP, PART, PARTS, HUB, GEAR } from '../aircraft/rig.js';
import { defineChunk } from '../gl.js';
import './flightdeck.js';   // the chunk <deck_glass>: cockpit panes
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
struct Skin { float seam, gap, edge, win, mark, dirt, coatK, sky, ground, rivet; vec3 paint; float metal, rough, px; vec3 bump; float a, b; };   // bump: slope of the skin along x (forward), across, and 0; a, b: place in the window
vec4 skTex(vec2 p, vec2 gx, vec2 gy){ const vec2 k = vec2(1.0 / 4096.0, 1.0 / 2048.0); return textureGrad(uSkin, p * k, gx * k, gy * k); }
// how much of the pixel lies inside an edge: v the stored distance (0.5 on the edge), range: metres from 0 to 1, lo: the least width of the pixel
float skIn(float v, float range, float lo){ float g = length(vec2(dFdx(v), dFdy(v))); return clamp((0.5 - v) / min(max(g, lo / range), 1.0) + 0.5, 0.0, 1.0); }
// a line of half width w at the distance d
float skLine(float d, float w, float px){ float h = 0.5 * px; return min(2.0 * w / px, 1.0) * (1.0 - smoothstep(max(w - h, 0.0), max(w, h) + h, d)); }
// a row of rivets: d from the row, t along it (m), p spacing, r radius of a head; from the pixel on where single heads can no longer be told apart it is their average, a very faint line, and then nothing
float skRow(float d, float t, float p, float r, float px){ vec2 q = vec2(d, (fract(t / p) - 0.5) * p); float k = smoothstep(0.22 * p, 0.45 * p, px); return mix(clamp((r - length(q)) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * r / px), skLine(d, r, px) * 1.57 * r / p, k) * (1.0 - smoothstep(0.5 * p, p, px)); }
// the rows beside a joint. at: place on the skin (m), du, dw: what it changes by to the next pixel; riv: spacing, radius, distance of the first row, of the second (0: none). Which way the joint runs is seen from where the distance to it grows
void skRivets(inout Skin S, float v, float px, vec2 at, vec2 du, vec2 dw, vec4 riv){
  if (px > riv.x || abs(v - 0.5) < 0.02) return; float a = 1.0 - abs(2.0 * v - 1.0), d = 0.1 * a; vec2 g = vec2(dFdx(a), dFdy(a)); float t = abs(g.x * dw.y - g.y * dw.x) > abs(du.x * g.y - du.y * g.x) ? at.y : at.x;
  S.rivet = max(S.rivet, skRow(d - riv.z, t, riv.x, riv.y, px)); if (riv.w > 0.0) S.rivet = max(S.rivet, skRow(d - riv.w, t + 0.5 * riv.x, riv.x, riv.y, px));
}
// how a sheet bulges between two supports: its slope from one (f = 0) to the next (f = 1), -1 .. 1, with a crease at the support, L apart, w: how wide the crease is drawn
float skPillow(float f, float L, float w){ return (2.0 * f - 1.0) * min(1.0, min(f, 1.0 - f) * L / w); }
void skJoint(inout Skin S, float v, float lo, float hi){
  float a = 1.0 - abs(2.0 * v - 1.0), d = 0.1 * a, px = clamp(length(vec2(dFdx(a), dFdy(a))) * 0.1, 2.2 * lo, hi), f = 1.0 - smoothstep(0.03, 0.08, px); if (v > 0.5) { S.gap = skLine(d, 0.0045, px) * f; S.edge = skLine(abs(d - 0.0095), 0.0022, px) * f; } else S.seam = skLine(d, 0.0022, px) * f;
}
// bare aluminium, the grey coat of the wing box, grey wing paint, cowl paint [colours measured roughly on photographs, inf]
const vec3 SK_AL = vec3(0.80, 0.81, 0.825), SK_COAT = vec3(0.200, 0.208, 0.218), SK_GREY = vec3(0.335, 0.345, 0.355), SK_COWL = vec3(0.58, 0.60, 0.60), SK_WHITE = vec3(0.745, 0.75, 0.745);
void skBody(inout Skin S, vec3 p, vec3 gx, vec3 gy){
  float s = -p.x, yc = s < 10.0 ? -0.64 * (1.0 - s * 0.1) * (1.0 - s * 0.1) : max(0.0, 0.085 * (s - 55.5)), az = abs(p.z), dy = p.y - yc, r2 = max(az * az + dy * dy, 0.01), sg = p.z < 0.0 ? -1.0 : 1.0, th = atan(az, dy); bool stb = p.z > 0.0;
  vec2 ds = -vec2(gx.x, gy.x), dt = (dy * sg * vec2(gx.z, gy.z) - az * vec2(gx.y, gy.y)) / r2, da = dt * 3.1; float fs = length(ds), fa = length(da), lo = 0.4 * min(fs, fa), hi = max(fs, fa);
  vec4 t = skTex(vec2(s * 54.61333, clamp(th * 162.9747, 0.75, 511.25) + (stb ? 512.0 : 0.0)), vec2(ds.x * 54.61333, dt.x * 162.9747), vec2(ds.y * 54.61333, dt.y * 162.9747));
  S.px = hi; skJoint(S, t.r, lo, hi); float way = th * 3.1; bool box = s > 25.7 && s < 45.4 && th > 1.95;   // (box: the fairing between wing and body, plates held by screws)
  if (hi < 0.03 && s > 1.2) {
    skRivets(S, t.r, 0.5 * (fs + fa), vec2(s, way), ds, da, box ? vec4(0.052, 0.0048, 0.020, 0.0) : vec4(0.0265, 0.0031, 0.013, 0.039));
    if (!box) {   // along every frame, and along the stringers but for the thicker belt of the windows; not on the doors
      float px = 0.5 * (fs + fa), on = abs(p.y - WIN.z) < 1.1 ? min(min(abs(s - 6.786), abs(s - 17.188)), min(min(abs(s - 33.147), abs(s - 46.780)), abs(s - 60.081))) : 9.0; if (on > 0.62) { S.rivet = max(S.rivet, 0.8 * skRow((fract(s / 0.5371 + 0.515) - 0.5) * 0.5371, way, 0.0265, 0.0029, px)); if (abs(p.y - WIN.z) > 0.55) S.rivet = max(S.rivet, 0.8 * skRow((fract(way / 0.24) - 0.5) * 0.24, s, 0.0265, 0.0029, px)); }
    }
  }
  if (s < 1.2) { float w = max(fs, 0.0015); S.gap = max(S.gap, skLine(abs(s - deckJoint(th)), 0.0035, w) * (1.0 - smoothstep(0.03, 0.08, w))); w = max(0.7 * max(length(gx), length(gy)), 0.0015); S.seam = max(S.seam, skLine(deckStrip(p), 0.0045, w) * (1.0 - smoothstep(0.03, 0.08, w))); } S.win = skIn(t.g, 0.2, lo); S.mark = skIn(t.a, 0.1, lo); S.dirt = t.b;
  S.a = fract((s - WIN.x) / WIN.y + 0.5) * WIN.y - 0.5 * WIN.y; S.b = p.y - WIN.z;
  vec2 q = vec2((s - 4.2) * 110.0, (2.045455 - p.y) * 110.0); if (q.x > 0.0 && q.x < 2816.0 && q.y > 0.0 && q.y < 192.0) {   // titles, in the side view
    vec3 c = skTex(vec2(q.x, 1536.0 + clamp(q.y, 0.75, 191.25) + (stb ? 192.0 : 0.0)), 110.0 * vec2(ds.x, -gx.y), 110.0 * vec2(ds.y, -gy.y)).rgb;
    S.paint = mix(S.paint, uPaint[1], skIn(c.r, 0.08, lo)); S.paint = mix(S.paint, uPaint[2], skIn(c.g, 0.08, lo)); S.paint = mix(S.paint, uPaint[3] * 0.55, skIn(c.b, 0.08, lo));
  }
  // what the aircraft itself hides from this place of the sky and of the ground
  vec2 o = vec2(clamp(s * 6.826667, 0.75, 511.25), 1920.0 + clamp(th * 40.7437, 0.75, 127.25)); S.sky = 1.0 - textureLod(uSkin, o / vec2(4096.0, 2048.0), 0.0).r; S.ground = 1.0 - textureLod(uSkin, (o + vec2(512.0, 0.0)) / vec2(4096.0, 2048.0), 0.0).r;
  // the skin sags a little between frames (0.533 m) and stringers (0.24 m), every field in its own way: what breaks a long reflection into pieces
  // the skin is pulled in along the rivets of a frame and a stringer and bulges between them
  float u = s / 0.5371 + 0.015, w = way / 0.24 + 0.5, row = floor(w), h1 = hash12(vec2(floor(u), row)), h2 = hash12(vec2(row, floor(u) + 71.0)); float k = 1.0 - smoothstep(0.08, 0.25, hi), k2 = 1.0 - smoothstep(0.035, 0.11, hi), sheet = box ? 0.35 : 1.0;
  S.bump = vec3(-skPillow(fract(u), 0.5371, max(0.05, hi)) * (0.0020 + 0.0036 * h1) * k + (h2 - 0.5) * 0.0024 * k2, skPillow(fract(w), 0.24, max(0.03, hi)) * (0.0012 + 0.0026 * h2) * k2, 0.0) * sheet + vec3((vnoise(vec2(s * 0.55, th * 2.3)) - 0.5) * 0.007, (vnoise(vec2(s * 0.31 + 40.0, th * 1.7)) - 0.5) * 0.009, 0.0) * (1.0 - smoothstep(0.35, 1.1, hi)); r2 = smoothstep(0.25, 1.60, r2); S.bump *= r2; S.dirt *= r2;   // (none at the tip of the nose, where all angles meet: a star of streaks)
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
  float x = -p.x, b = fin ? p.y : abs(p.z), le = fin ? 61.727 + 0.975 * (b - 3.0) : 63.172 + 0.81 * b, te = fin ? 69.775 + 0.394 * (b - 3.0) : 70.344 + 0.3717 * b, u = (x - le) / (te - le), sg = fin ? 1.0 : (p.z < 0.0 ? -1.0 : 1.0);
  vec2 db = fin ? vec2(gx.y, gy.y) : sg * vec2(gx.z, gy.z), dx = -vec2(gx.x, gy.x), dv = db / (fin ? 10.45 : 10.1), du = (dx - (fin ? 0.975 - u * 0.581 : 0.81 - u * 0.4383) * db) / (te - le); float fb = length(db), fx = length(dx), lo = 0.4 * min(fb, fx) + 1e-4, hi = max(fb, fx);
  vec4 t = skTex(vec2((fin ? 3328.0 : 3712.0) + clamp(u * 384.0, 0.75, 383.25), 1792.0 + clamp((b - (fin ? 2.5 : 0.8)) / (fin ? 10.45 : 10.1) * 256.0, 0.75, 255.25)), vec2(du.x * 384.0, dv.x * 256.0), vec2(du.y * 384.0, dv.y * 256.0));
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

const SHADE_SKIN = `// the lamps on the tailplane that light the fin (js/env/aircraft_lights.js LOGO): two spots, each with a soft edge, by the cosine and the square of the distance; what lies lower than the lamps gets nothing
uniform vec4 uLogo; uniform vec2 uLogoA; uniform vec3 uLogoC; uniform vec2 uLogoK;   // place of the starboard lamp and 1 = on; what they point at; colour; strength (against the light of the sky, by itself)
vec3 logoLight(vec3 albedo, vec3 N){
  if (uLogo.w < 0.5 || uLogoK.x + uLogoK.y <= 0.0 || vLP.y < uLogo.y || vLP.x > uFus.z * 0.6) return vec3(0.0); vec3 n = normalize(N * mat3(uModel)); float e = 0.0;
  for (int i = 0; i < 2; i++) { vec3 p = vec3(uLogo.xy, i == 0 ? uLogo.z : -uLogo.z), d = p - vLP; float r2 = max(dot(d, d), 0.5); d *= inversesqrt(r2); float a = max(dot(d, normalize(p - vec3(uLogoA, 0.0))), 0.0), a2 = a * a; e += max(dot(n, d), 0.0) * a2 * a2 * a / r2; }
  return albedo * uLogoC * e * smoothstep(0.0, 0.6, vLP.y - uLogo.y) * (uLogoK.x * dot(uSkyUp, vec3(0.2126, 0.7152, 0.0722)) + uLogoK.y);
}
vec3 skMirror(vec3 R, float lod){ return skyEnv(R, lod); }        // (the picture of the sky holds the ground below the horizon)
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
  { vec3 n0 = normalize(vN), g = cross(dFdx(wp), dFdy(wp)); float nv = dot(n0, V); if (nv < 0.0 && dot(g, n0) * dot(g, V) > 0.0) N = normalize(n0 + V * (0.01 - nv)); }   // (a flat piece of the outline that faces the eye while its smooth normal looks past it: bent back to the outline, not turned round, which showed as dark dots on the crown)
  int ch = int(vSk.x + 0.5); float aft = -vLP.x - (vLP.y - 3.0) * 0.92;
  if (ch == 3 && abs(vLN.x) > 0.6 && aft > 63.1 && -vLP.x < 69.0 + 0.37 * (vLP.y - 3.0)) N = normalize(M[2]) * (dot(M[2], V) < 0.0 ? -1.0 : 1.0);   // (the walls of the slit ahead of the rudder, a few millimetres that shone as a dotted line across the swallow: lit like the side of the fin; the joint is painted)
  Skin S; S.seam = S.gap = S.edge = S.win = S.mark = S.rivet = 0.0; S.dirt = 0.05; S.coatK = 1.0; S.sky = S.ground = 1.0; S.paint = SK_WHITE; S.metal = metal; S.rough = rough; S.px = 0.05; S.bump = vec3(0.0); S.a = S.b = 0.0;
  if (ch == 1) skBody(S, vLP, gx, gy); else if (ch == 2) skWing(S, vLP, vLN, gx, gy); else if (ch == 3) skTail(S, vLP, gx, gy, true); else if (ch == 4) skTail(S, vLP, gx, gy, false); else if (ch == 5) skCowl(S, vLP, gx, gy); else if (ch == 6) { S.paint = vec3(0.035); S.rough = 0.8; S.coatK = 0.0; S.sky = S.ground = 0.35; } else { S.paint = albedo * 0.865; S.coatK = (1.0 - metal) * (1.0 - smoothstep(0.40, 0.62, rough)); }
  // far away the picture of the livery takes over (its windows and titles are the average of what is here)
  vec3 col0 = S.paint; S.paint = mix(S.paint, vec3(0.012, 0.016, 0.060), S.mark * 0.94); S.paint *= mix(vec3(1.0), vec3(0.40, 0.36, 0.31), min(S.dirt, 1.0) * 0.62); S.paint *= 1.0 - 0.42 * S.seam; S.paint = mix(S.paint, min(S.paint * 1.25 + 0.03, vec3(0.8)), 0.6 * S.edge); S.paint *= (1.0 - 0.88 * S.gap) * (1.0 - 0.20 * S.rivet); S.metal *= 1.0 - max(S.gap, S.mark); S.coatK *= (1.0 - 0.9 * S.gap) * (1.0 - 0.6 * min(S.dirt, 1.0)); S.rough = mix(S.rough, 0.6, min(S.dirt, 1.0) * 0.7);
  // the slopes of the skin: along the body, and across it
  vec3 T = normalize(M[0] - N * dot(N, M[0])), B = cross(N, T), Nc = normalize(N + T * S.bump.x + B * S.bump.y);
  float sh = getShadow(wp, N, dist) * cloudShadow(wp) * acRim(N, V), up = N.y * 0.5 + 0.5, occ = mix(S.ground, S.sky, smoothstep(0.15, 0.85, up)), ao = (ch >= 1 && ch <= 4 ? 1.0 : mix(0.72, 1.0, smoothstep(-0.7, 0.3, N.y))) * occ * (1.0 - 0.5 * S.gap), NoV = max(dot(Nc, V), 0.0);
  if (ch == 1) deckWiper(vLP, uSunDir * M / sc, sh, ao);
  float edge = sliver(NoV, N.y); vec3 col = shadePBR(S.paint, Nc, S.metal > 0.5 ? V : lobeView(Nc, V, NoV), mix(max(S.rough, 0.5), S.rough, S.metal), S.metal, sh, ao, mix(0.0, 1.0, S.metal)) + shaObjFlood(wp, N, S.paint, wp.y - uGroundY) * ao + logoLight(S.paint, N), H = normalize(uSunDir + V), R = reflect(-V, Nc);
  if (S.win > 0.001) {   // cabin window: black seal, pane, white tunnel, blind or cabin behind
    float side = vLP.z < 0.0 ? 1.0 : 7.0, id = floor((-vLP.x - ${SKIN_CONST.win[0].toFixed(5)}) / ${SKIN_CONST.win[1].toFixed(5)} + 0.5), h = hash12(vec2(id, side)), h2 = hash12(vec2(id + 31.0, side)); float cn = max(dot(V, N), 0.35), k = 0.070 / cn; vec2 half_ = vec2(0.115, 0.165);
    vec4 dd = vec4(7.088, 17.490, 33.449, 47.082) + vLP.x; float d5 = 60.383 + vLP.x; for (int i = 0; i < 4; i++) if (abs(dd[i]) < 0.14) d5 = dd[i]; if (abs(d5) < 0.14) { S.a = -d5; half_ = vec2(0.062, 0.145); h = 0.9; }   // (the small window of a door)
    vec2 q = vec2(S.a + vm.x * k, S.b - vm.y * k + 0.012), e = max(abs(q) - half_ + 0.055, 0.0); float in2 = smoothstep(0.012, -0.012, length(e) - 0.055); vec3 amb = (uSkyHorizon * 0.7 + uSkyUp * 0.3) * S.sky;
    float cl = h < 0.20 ? 1.0 : h < 0.42 ? 0.25 + 0.55 * h2 : 0.0, bl = smoothstep(-0.008, 0.008, q.y - (0.175 - 0.35 * cl)) * step(0.01, cl); vec3 room = amb * mix(0.022 + 0.02 * h2, 0.20, bl), tun = amb * 0.07; room += vec3(1.0, 0.78, 0.5) * night * mix(0.55 + 0.45 * h2, 0.16, bl);
    vec3 Nw = normalize(N + T * (-S.a * 0.05 + (h - 0.5) * 0.022) + B * ((h2 - 0.5) * 0.022 + S.b * 0.03)); float F = 0.070 + 0.930 * pow(1.0 - max(dot(Nw, V), 0.0), 5.0); vec3 Rw = reflect(-V, Nw), Hw = normalize(uSunDir + V);
    vec3 g = mix(tun, room, in2) * (1.0 - F) + skMirror(Rw, 0.0) * F + uSunColor * min(D_GGX(max(dot(Nw, Hw), 0.0), 0.06), 250.0) * 0.25 * F * max(dot(Nw, uSunDir), 0.0) * sh; col = mix(col, g, S.win); S.coatK *= 1.0 - S.win;
  }
  if (S.coatK > 0.0) {   // clear coat: sky, ground and sun in a thin glossy layer
    // (a coat that has flown is no perfect mirror: seen from the side most of that light is spread into a haze over the paint, else a whole fin takes the colour of the bright sky behind it and its mark is gone [inf; the idea: sfo3d@45fdb97c js/three/aircraft.js PAINT_F_MAX]. And the sun's own image goes out
    // where the skin turns away from the eye: there it is narrower than a pixel and made rows of bright dots along the belly and round the cowl when the sun stands behind the aircraft)
    float F = 0.042 + 0.958 * pow(1.0 - NoV, 5.0), so = R.y > 0.0 ? mix(1.0, S.sky, 0.8) : mix(1.0, S.ground, 0.8); vec3 env = skMirror(R, 0.6 + 2.4 * smoothstep(0.08, 0.6, S.px));   // (the waviness fades out before a pixel is as wide as a wave, else it would flicker; the mirror is blurred instead)
    if (R.y < -0.02 && wp.y - uGroundY < 14.0) { float t = (wp.y - uGroundY) / -R.y; if (t < 45.0) env *= mix(0.42, 1.0, mix(getShadow(wp + R * t + vec3(0.0, 0.05, 0.0), vec3(0.0, 1.0, 0.0), dist), 1.0, smoothstep(20.0, 45.0, t))); }   // (the shadow of the aircraft itself on the ground)
    F = min(F, 0.15 + 0.25 * F) * S.coatK * edge; float gl = 0.075, nh = max(dot(Nc, H), 0.0); col = col * (1.0 - F) + env * F * so + uSunColor * min(D_GGX(nh, gl), 500.0) * 0.25 * F * smoothstep(0.02, 0.12, NoV) * smoothstep(0.0, 0.05, dot(N, uSunDir)) * max(dot(Nc, uSunDir), 0.0) * sh;
  }
  col += vec3(1.0, 0.72, 0.2) * uSel * 0.35 * pow(1.0 - max(dot(N, V), 0.0), 3.0) * (0.3 + dot(uSkyUp, vec3(0.3)));
  writeOut(applyFog(col, wp), wp, 1.0);
}
`;

const EDGES = `// Paint in the sun, seen at a grazing angle with the sun behind the aircraft: the rough lobe of shadePBR grows there forty times brighter than the paint, on a strip narrower than a pixel, which made rows of bright dots along the
// belly and round the cowls. The view that this lobe is worked out for turns to the normal there (paint lies under a clear coat and has no gloss of its own), and on the underside the mirrored horizon fades out on the last sliver, as the sun does in acRim()
vec3 lobeView(vec3 N, vec3 V, float NoV){ return normalize(mix(N, V, smoothstep(0.03, 0.30, NoV))) * 0.9999; }   // (a hair short: shadePBR raises 1 - N.V to a power)
float sliver(float NoV, float up){ return mix(1.0, smoothstep(0.0, clamp(length(vec2(dFdx(NoV), dFdy(NoV))), 0.05, 0.4), NoV), smoothstep(0.12, -0.12, up)); }   // (only where the skin looks down: along the crown the mirrored sky joins the sky behind it)
// against a low sun a round part has a rim of glaring light that is narrower than a pixel: sampled at its middle it broke up into dots along lip, nozzle, pylon and belly. It goes out where a pixel reaches round the edge
// (the normal turns by as much as is left to it); 1 with the sun beside or behind the camera
float acRim(vec3 N, vec3 V){ float a = smoothstep(0.1, -0.5, dot(V, uSunDir)), e = length(vec2(length(dFdx(N)), length(dFdy(N)))); return mix(1.0, smoothstep(0.0, clamp(2.0 * e, 0.02, 0.35), dot(N, V)), a); }`;       // (high and ultra tiers: a phone keeps the shader it had)
const acrFs = (skin) => `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
${skin ? '#include <deck_nose>\n#include <acr_skin>\n#include <deck_glass>' : ''}
${skin ? GEAR_DIRT : ''}
uniform float uGroundY; // nominal ground height (app.js R.extraCommon), for the apron flood fade
centroid in vec3 vWP; centroid in vec3 vN; in vec2 vUV; in vec3 vLP; in vec3 vLN; flat in vec4 vMat; flat in vec4 vMat2;
uniform sampler2D uAlbedo; uniform float uHasTex; uniform vec4 uFusB; // crown, belly, cockpit-glass x threshold, cabin light
uniform vec3 uLivTop; uniform vec3 uLivBelly; uniform vec3 uLivTail; uniform vec3 uLivTail2; uniform vec3 uLivEngine; uniform vec4 uLivStripe;
uniform float uBellyLine; uniform float uTailStyle; uniform float uDirt; uniform float uAtlas; uniform float uLivTex; uniform float uNoCabin;
uniform vec4 uFus;   // R, Rz, tailX, length (model units)
uniform vec2 uLights; // lamps that burn (glow of their glass): x the landing lamps, in the wing and the two large ones on the nose leg, y the lamps on the nose leg that burn while taxiing too
uniform mat4 uModel; uniform float uOpenPit; // 1 = the cockpit windows of this model are openings (js/live/aircraft.js OPEN_PIT)
uniform float uSel;    // selection highlight
uniform sampler2D uRegTex; uniform vec4 uReg; uniform float uRegOn; // registration decal (see header)
${skin ? EDGES : ''}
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
${skin ? '    if (uSkinOn < -0.5) albedo *= 0.81;                         // (the white of its own skin, so that nothing jumps when that one is taken off far away)\n' : ''}    albedo *= 1.0 - uDirt * 0.18 * smoothstep(-0.3, -0.9, vLP.y / max(uFus.x, 0.5));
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
  float lamp = kind != 4 ? 0.0 : zone == 3 && metal < 0.25 ? uLights.y : uLights.x; if (kind == 4) { albedo *= mix(0.30, 1.0, lamp); rough = mix(0.12, rough, lamp); }   // (glass of a lamp: dark over its mirror until it burns)
${skin ? `  if (zone == 3 && abs(vLP.x + (vLP.x > -20.0 ? 6.0 : 37.0)) < 2.4) gearDirt(vLP, vLN, vUV, kind, length(max(abs(dFdx(vLP)), abs(dFdy(vLP)))), albedo, rough, metal);   // (js/aircraft/gear_dirt.js)
` : ''}${skin ? `  if (kind == 1 && vMat2.z < 0.1) { writeOut(applyFog(deckFar(wp, N, V, vMat.rgb, getShadow(wp, N, dist) * cloudShadow(wp), uFusB.w, vLP, mat3(uModel), wp.y - uGroundY) + vec3(1.0, 0.72, 0.2) * uSel * 0.35 * pow(1.0 - max(dot(N, V), 0.0), 3.0), wp), wp, 1.0); return; }   // (the dark panes of the built nose, js/aircraft/flightdeck_join.js)
  if (uSkinOn > 0.5 && kind == 3 && zone == 0 && vLP.x > -3.6 && vLP.y > 0.0) { kind = 0; albedo = vec3(0.861); rough = 0.4; }   // (black corners of the model beside the panes)
  if (uSkinOn > 0.5 && !plug && !inner && (kind == 0 || (kind == 1 && vLP.x > -uFusB.z))) { shadeSkin(wp, N, V, dist, kind, albedo, rough, metal); return; }
` : ''}  float sh = getShadow(wp, N, dist) * cloudShadow(wp)${skin ? ' * acRim(N, V)' : ''};
  float ao = mix(0.72, 1.0, smoothstep(-0.7, 0.3, N.y));${skin ? '\n  if ((zone == 0 && kind == 0) || (zone == 5 && kind == 3)) deckFrame(vLP, uSunDir * mat3(uModel) / length(uModel[0].xyz), kind, vMat.r, sh, ao, albedo);   // (cockpit frames and wipers: js/shaders/flightdeck.js)' : ''}
  // (seen at a grazing angle a surface mirrors what is right behind it: below the horizon that is the ground, not the bright band of sky above it)
  float NoV = max(dot(N, V), 0.0), Ry = reflect(-V, N).y, rim = pow(1.0 - NoV, 3.0) * (1.0 - smoothstep(-0.02, 0.0, Ry)) * smoothstep(-0.3, -0.12, Ry);
${skin ? '  float edge = sliver(NoV, N.y);\n' : ''}  vec3 col = shadePBR(albedo, N, ${skin ? 'metal > 0.5 ? V : lobeView(N, V, NoV)' : 'V'}, rough, metal, sh, ao, 1.0 - 0.8 * rim);
  col += shaObjFlood(wp, N, albedo, wp.y - uGroundY) * ao;   // sha3d fix round 2 (N3): the apron night flood on the aircraft [inf]
${skin ? '  if (kind == 0) col += logoLight(albedo, N);\n' : ''}  if (kind == 1) {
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
    // clear-coat on paint (bare metal has none)
    vec3 R2 = reflect(-V, N); float F = (0.04 + 0.96 * pow(1.0 - NoV, 5.0)) * (1.0 - metal)${skin ? ' * edge' : ''};
    vec3 env = skyEnv(R2.y < 0.0 ? vec3(R2.x, -R2.y * 0.3, R2.z) : R2, 1.5);
    env = mix(env, uGroundBounce, 1.0 - smoothstep(-0.02, 0.0, R2.y));   // (was -0.2 .. 0: the evening sky shone along the lower edge of the fuselage where the ground is seen)
    vec3 H = normalize(uSunDir + V); float spec = D_GGX(max(dot(N, H), 0.0), 0.09) * 0.22 * F${skin ? ' * smoothstep(0.02, 0.12, NoV)' : ''};
    col += env * F * 0.45 + uSunColor * spec * sh * max(dot(N, uSunDir), 0.0);
  } else if (kind == 4) {
    col += albedo * (0.6 + 40.0 * uFusB.w) * lamp;
  }
  col += vec3(1.0, 0.72, 0.2) * uSel * 0.35 * pow(1.0 - NoV, 3.0) * (0.3 + dot(uSkyUp, vec3(0.3)));
  col = applyFog(col, wp);
  writeOut(col, wp, 1.0);
}`;
// (the program without the skin is a third shorter: js/live/models.js SHARP.budget chooses, before js/scene.js makes the program)
export let ACR_FS = acrFs(true); export function skinShader(on) { ACR_FS = acrFs(!!on); }
