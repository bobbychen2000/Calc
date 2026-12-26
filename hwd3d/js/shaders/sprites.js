// Forked from sfo3d/js/shaders/sprites.js @ a967f9b. Kept: additive light sprites, smoke puffs. Changed: a per-sprite depth pull
// for lights on detailed aircraft (iData.y; hwd3d OD4 iteration 3, docs/phase3_models.md section 15.7) and, for the same
// sprites, an occlusion test of the lamp against the scene depth that fades the whole sprite (OD4 iteration 4, review G1,
// section 15.8: lens centre + fixed allowance; iteration 5, review F1 / F3, section 15.9: the lamp's own shape, per-pixel
// tolerance; instance attributes iL0..iL3 at locations 9-12; iteration 6, recheck R1 / R2, section 15.10: below ~2 px the
// lamp's self-visibility table (js/aircraft/glb.js lampTables, uLampVis) x a test of the occluders outside the aircraft's
// bounding sphere, instance attributes iL4 / iL5 at locations 13-14; round 2, recheck F2, section 15.11: other occluders are
// depth more than the aircraft's reach (table channel A) in front of the lamp, the bounding sphere only beyond the reach's
// radius); round 3, recheck F1-F4, section 15.12: the tables are of the drawn pose (gear down / up) with per-flap-setting
// tables (iL5.z / w), the near-range blend measures the SEEN part of the lamp (the projected ellipse's minor half-axis x the
// table's share) and bounds the depth test toward the table; iteration 7, recheck M1-M3, section 15.13: every flap setting and
// the gear in transit tabulated, uLampVis a texture array, iL5 = first layer, gear travel, layers per flap state, flap
// position). Phase 4 (W3): the batch in both depth ranges (uRange, R-016); the lamps of the airfield and of the town have a program of their own (LAMP_VS / LAMP_FS, js/live/lights.js). Light round: landing and taxi lights, strobes and beacons as a small core with a falling glare (iM2.w < 0, js/env/lighting/lamp_glare.js). Dropped: nothing.
// Additive light sprites (instanced billboards)
export const SPRITE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; // quad corner in [-1,1]
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;
uniform vec2 uViewport; uniform float uFovScale; // 2*tan(fov/2)/H  (world size per pixel at distance 1)
uniform vec3 uCamRight; uniform vec3 uCamUp;
uniform vec3 uCamDir; uniform vec2 uRange;   // phase 4 (R-016): the batch is drawn once per depth range; each lamp in the range it lies in (view depth, js/renderer.js curRange)
const float GLARE_I = 100.0, GLARE_LOG = 0.15; const vec2 GLARE_PX = vec2(4.0, 16.0);   // [inf: by eye]
out vec2 vQ; out vec3 vCol; out float vI; out float vLens; out float vGlare;
// OD4 iteration 5 (review F1 / F3; docs/phase3_models.md 15.9): lens occlusion of a light on a detailed aircraft (iData.y
// > 0.5). Iteration 4 moved the lens centre 0.09 m + 0.0008 m per metre toward the camera and counted a 3 x 3 tap visible
// when the scene depth lay behind that point: a tap past an occluder's silhouette onto the background, or onto the skin
// next to the lamp within the 9 cm, counted as visible, and one tap of nine drew the disc - a hidden lamp within ~2.8 cm of
// a silhouette, or under less than 9.8 cm of winglet / tip skin, was drawn (PC-12 tip strobes behind the wing, the top
// beacon behind the stabilizer, the belly beacon behind the belly fairing; SF50 tip strobes from the dusk camera). Now each
// light carries its LAMP SHAPE (js/aircraft/glb.js lampShape, world-placed by js/aircraft/detailed.js lightSprites, packed
// by js/scene.js put(): iL0..iL3, iData.z / w): an ellipsoid or box (centre, two unit axes, half extents) fitted to the
// lamp's own vertices, whether its surface is in the scene depth (geom), and for a one-sided lamp patch its facing cone.
// 3 x 3 taps over the shape's projected extent (+-LENS_TAP of its half extents along the camera right / up); each tap ray
// (camera -> tap point) is cut by the shape -> [t0, t1]; the scene depth at the tap's pixel -> the distance ts along the
// ray. ts < t0 - E: an occluder in front of the lamp (counts, not seen); t0 - E <= ts <= t1 + E: the first surface lies in
// the lamp's own volume - the lamp, or the skin it is flush with (seen); ts > t1 + E: the ray passes the lamp's volume
// without meeting it (a tap beside the lamp or past a silhouette onto the background) - not counted for a lamp whose surface
// is in the depth (geom), seen for one that is not (a clear lens cover / a registry anchor: nothing in front of it).
// Visibility = seen / counted (1 when nothing counted: a lamp too small for the depth buffer to hold, or off screen).
// E = LENS_E0 + LENS_KPX x (the pixel footprint at the lamp, d x uFovScale - per pixel, so a narrow field of view keeps it
// tight) + the depth buffer's resolution at that distance (LENS_ZEPS window-depth units / (dz/dt)). LENS_TAP 0.55,
// LENS_E0 2 mm, LENS_KPX 0.5 [inf: chosen with a CPU replica of this test over 600 view directions per light at 10 and 40
// m, fov 30 deg / 720 lines, against the share of each lamp's projected area that ray casting sees, out/od4_it5/tools/
// grid_lens.mjs; docs/phase3_models.md 15.9]; LENS_ZEPS 1.8e-7 (three float32 steps of a window depth just below 1).
// A one-sided lamp patch seen from where none of it faces the camera (dot(toCam, n) <= iL3.w) is hidden outright: from
// behind, the far skin of a thin tip can lie inside the lamp's volume (the SF50's upturn). The whole disc fades with the
// visible share (the pull still applies to its fragments). uOcclude 0 (no depth copy this frame) = no test.
layout(location=9) in vec4 iL0; layout(location=10) in vec4 iL1; layout(location=11) in vec4 iL2; layout(location=12) in vec4 iL3;
uniform sampler2D uSceneDepth; uniform float uOcclude;
const float LENS_TAP = 0.55, LENS_E0 = 0.002, LENS_KPX = 0.5, LENS_ZEPS = 1.8e-7, LENS_R0 = 0.03;
// OD4 iteration 6 (recheck of iteration 5, R1 / R2; docs/phase3_models.md 15.10). Beyond ~60 m a lamp is smaller than a
// pixel and the depth copy holds ONE sample per pixel, taken up to half a pixel from the lamp: the iteration-5 taps of a
// sub-pixel lamp all read the one or two texels next to it. A lamp at its own body's silhouette (the PC-12 belly beacon from
// just below the horizon: the belly beside it lies 0.3 m in front of it at a grazing angle, the row above is background)
// read as hidden at some sub-pixel positions and seen at others, so a light on a moving aircraft blinked (3-13 % of positions
// at 80-300 m); a lamp under 5-10 cm of winglet skin was drawn once the half-pixel allowance outgrew the skin (beyond ~100 m).
// One sample per pixel cannot tell those apart. The airframe that hides a lamp is the aircraft itself, so each lamp now
// carries a SELF-VISIBILITY TABLE computed once per model by ray casting the model at rest (js/aircraft/glb.js lampTables:
// the seen share of the lamp's projected area by view direction in the lamp shape's frame, gear down / gear up; js/scene.js
// keeps the tables in the RGBA8 texture array uLampVis, first layer iL5.x (< 0: none), gear travel iL5.y). The test is then
//   v = mix(max(v5 x g(T), T x g(T) x vExt x n(T) x qn), T x g(T) x vExt, w),   w = qn x (1 - smoothstep(LENS_R1, LENS_R2, r)),
//   g(T) = mix(1, smoothstep(LENS_G0, LENS_G1, T), qn),   n(T) = smoothstep(LENS_N0, LENS_N1, T),   qn: below
// r = the smaller projected half extent of the ellipsoid of the lamp's half extents h, in pixels (for a box lamp, its
// inscribed ellipsoid: the box's own projected support over-states a flat SF50 lamp patch by up to sqrt 3); T = the table
// (bilinear) for the direction to the camera; v5 = the
// iteration-5 depth test below (it also sees the flaps, gear legs and doors as posed, and every other occluder - but round 3
// bounds it toward the table, iteration 7 M3 at the bound); g vetoes v5 where the table says the lamp is hidden beyond the table's ~4 deg smoothing (the skin around a flush
// SF50 lens lies inside the lamp's volume, which v5 counts as the lamp); vExt = the share of 3 x 3 taps (over the lamp's
// extent, at least LENS_QMIN px apart) whose depth lies IN FRONT OF THE AIRCRAFT'S BOUNDING SPHERE (iL4: world centre,
// radius) - the occluders that are not the aircraft (buildings, other aircraft); the aircraft itself never counts there
// (round 2: in front of the aircraft's reach for the direction instead, below).
// A sub-pixel lamp's answer then depends on its view direction only, not on where it falls inside its pixel. Above LENS_R2
// px (w = 0: a near lamp, 3-17 px across) v5 alone still blinked where a few taps straddle a lamp's own rim (SF50 strobes and
// landing lights at 5-20 m), so the near term is max(v5 x g, T x g x vExt x smoothstep(LENS_N0, LENS_N1, T)): never below the
// table where the table clearly sees the lamp (T >= 0.5), unchanged where the table is near its edge (T < 0.25), so a hidden
// lamp is not drawn more often than by v5. Constants [inf: chosen with the CPU replica out/od4_it6/tools/lens6.mjs it6Test
// over 300 directions x 16 sub-pixel positions x 5-300 m, both types]: LENS_R1 1.5, LENS_R2 3 px, LENS_G0 0.04, LENS_G1 0.2,
// LENS_QMIN 0.5 px, LENS_N0 0.25, LENS_N1 0.5. The table is a view from afar: a camera nearer to the lamp than an occluder
// of that direction (5-20 m from a wing-tip lamp, between it and the fuselage or the tail) sees past it, where the table says
// hidden. Its third channel holds the distance from the lamp to the farthest such occluder of the cell (0.1 m units), and
// qn = smoothstep(f, f + LENS_TF, distance to the camera) takes the table out where qn < 1 (w, the veto g and the floor n are
// scaled by qn): that close the lamp is several pixels across and the depth test v5 alone is right. LENS_TF 0.5 m [inf].
// OD4 iteration 6, round 2 (recheck F2; docs/phase3_models.md 15.11): vExt counted only depth in front of the aircraft's
// bounding sphere (11.6 m radius on the PC-12, 8.2 m on the SF50), so another aircraft's wing, a hangar wall or a door jamb
// 1-3 m in front of a lamp never hid a sub-pixel lamp (and through the near floor, a near one). The table's fourth channel
// now holds the aircraft's REACH in front of the lamp for the direction (js/aircraft/glb.js LAMPVIS: an upper bound of how
// far in front of the lamp any surface of this aircraft at rest lies within LAMPVIS.RHO of the line of sight), and a tap's
// depth counts as another object's when it lies more than reach + LENS_XM in front of the plane through the lamp normal to
// the line of sight (LENS_XM 0.3 m >= LAMPVIS.RMIN, the lamp housing left out of the reach, + posed movers near rest [inf]).
// The reach holds for depth samples within LENS_RHO (= LAMPVIS.RHO, 0.5 m) of the line of sight: a tap's texel lies within
// its offset + LENS_TXL px; a tap beyond falls back to the bounding sphere, blended over off = 0.8..1 x LENS_RHO. Round 3
// (recheck F4) corrected the distances: a sub-pixel lamp's taps lie LENS_QMIN px apart, so off = (sqrt 2 x 0.5 + 0.7072) fp =
// 1.414 fp for a corner tap, 1.207 fp for an edge tap, 0.707 fp for the centre (fp = the pixel footprint, d x 2 tan(fov / 2)
// / lines): the corner taps start to fall back at fp > 0.283 m and are fully on the sphere at fp >= 0.354 m, i.e. from d =
// 0.283 m x lines / (2 tan(fov / 2)) - fov 45 deg / 1080 lines 369 m (complete 461 m; edge taps 432 / 540 m, centre 737 / 922
// m), fov 30 deg / 1080 570 / 712 m, fov 55 deg / 720 lines 196 / 244 m (docs/phase3_models.md 15.12).
// Limit: an occluder that lies within reach + LENS_XM in front of the lamp is not seen (while the lamp is sub-pixel; and since
// round 3's bound also when it is resolved, iteration 7 M3 below) (the reach is a conservative bound: 0.3-0.5 m beyond the aircraft's true reach in most directions, metres where the aircraft
// itself runs along the line of sight - the PC-12 taxi light from ahead, 2.7 m; docs/phase3_models.md 15.11). Round 3: the
// blind window [0, reach + LENS_XM] is 3 m or more (no protection by the window nor by the 3 m depth pull) in 16-60 % of the
// PC-12's seen ground-band directions per light (belly beacon the most), <= 7 % on the SF50 - per light in 15.12. Telling
// the aircraft's own pixels apart (an id in the depth copy) would remove the window; not done: the near pass is MSAA, and
// its resolve averages an id across a silhouette's samples, exactly where a sub-pixel lamp's taps fall.
layout(location=13) in vec4 iL4; layout(location=14) in vec4 iL5;
uniform sampler2DArray uLampVis;
const float LENS_R1 = 1.5, LENS_R2 = 3.0, LENS_G0 = 0.04, LENS_G1 = 0.2, LENS_QMIN = 0.5;
const float LENS_N0 = 0.25, LENS_N1 = 0.5, LENS_TF = 0.5;
const float LENS_XM = 0.3, LENS_RHO = 0.5, LENS_TXL = 0.7072;
const float LENS_BM = 0.15, LENS_BLO = 0.5;
vec3 nz3(vec3 v){ return vec3(v.x >= 0.0 ? max(v.x, 1e-6) : min(v.x, -1e-6), v.y >= 0.0 ? max(v.y, 1e-6) : min(v.y, -1e-6), v.z >= 0.0 ? max(v.z, 1e-6) : min(v.z, -1e-6)); }
// ray (origin os, direction ds, both in the shape's frame) vs the shape of half extents h -> (t0, t1); t0 > t1 = miss
vec2 lampHit(vec3 os, vec3 ds, vec3 h, float box){
  if (box > 0.5) { vec3 inv = 1.0 / nz3(ds); vec3 ta = (-h - os) * inv, tb = (h - os) * inv; vec3 tn = min(ta, tb), tf = max(ta, tb);
    return vec2(max(max(tn.x, tn.y), tn.z), min(min(tf.x, tf.y), tf.z)); }
  vec3 o = os / h, e = ds / h; float a = dot(e, e), b = dot(o, e), c = dot(o, o) - 1.0, D = b * b - a * c;
  if (D < 0.0) return vec2(1.0, 0.0);
  float sq = sqrt(D); return vec2((-b - sq) / a, (-b + sq) / a);
}
// the self-visibility tables (iteration 6; round 3 F3: flap settings; iteration 7, M1 / M2, docs/phase3_models.md 15.13: every
// flap setting, the gear in transit; a texture array): dl = the unit direction lamp -> camera in the lamp shape's frame;
// columns = azimuth atan(dl.z, dl.x) (REPEAT), rows = elevation asin(dl.y) (CLAMP). The lamp's layers: per flap state k (0 =
// flaps 0, k = the k-th tabulated setting, js/aircraft/glb.js lampFlapX) "stride" layers from first + k stride: the base table
// (R = seen share gear down, G = gear up, B = the farthest occluder of the direction, A = the aircraft's reach in front of the
// lamp, both x 25.5 m) and, for a lamp the swinging gear hides from somewhere (stride 3), the shares with the leg at 1/8 .. 7/8
// of its travel (RGBA, RGB) and the reach of the gear in transit (A). leg = the gear's travel (0 down .. 1 up): the share is
// linear between two leg positions (without a transit pair: between down and up, never more than 0.1 off by its keep rule), and
// so are the shares and the farthest occluder between two flap settings (fx); the reach is the larger of the tables read (each
// bounds its own pose). -> (seen share, farthest occluder in m, reach in m)
vec3 lampPose(vec2 uv, float layer, float leg, float stride){
  vec4 t = textureLod(uLampVis, vec3(uv, layer), 0.0); vec3 r = vec3(mix(t.r, t.g, leg), t.b, t.a);
  if (stride > 1.5 && leg > 0.0 && leg < 1.0) {
    vec4 a = textureLod(uLampVis, vec3(uv, layer + 1.0), 0.0), b = textureLod(uLampVis, vec3(uv, layer + 2.0), 0.0);
    float s[9] = float[9](t.r, a.r, a.g, a.b, a.a, b.r, b.g, b.b, t.g);
    float x = leg * 8.0; int i = min(int(x), 7); r.x = mix(s[i], s[i + 1], x - float(i)); r.z = max(t.a, b.a);
  }
  return r;
}
vec3 lampTable(vec3 dl, float first, float leg, float stride, float fx){
  vec2 uv = vec2(atan(dl.z, dl.x) * 0.15915494309, asin(clamp(dl.y, -1.0, 1.0)) * 0.31830988618 + 0.5);
  float k = floor(fx), x = fx - k; vec3 r = lampPose(uv, first + k * stride, leg, stride);
  if (x > 0.0) { vec3 q = lampPose(uv, first + (k + 1.0) * stride, leg, stride); r = vec3(mix(r.xy, q.xy, x), max(r.z, q.z)); }
  return r * vec3(1.0, 25.5, 25.5);
}
float lensVisible(vec3 p){
  bool rec = iData.z > 0.5;                                  // a lamp record (every light of a detailed aircraft has one)
  vec3 c = rec ? iL0.xyz : p, h = rec ? vec3(iL0.w, iL1.w, iL2.w) : vec3(LENS_R0);
  vec3 a0 = rec ? iL1.xyz : vec3(1.0, 0.0, 0.0), a1 = rec ? iL2.xyz : vec3(0.0, 1.0, 0.0);
  mat3 A = mat3(a0, a1, cross(a0, a1)); mat3 At = transpose(A);
  float box = iData.z > 1.5 ? 1.0 : 0.0, geom = rec ? iData.w : 0.0;
  vec3 toC = uCamPos - c; float dc = max(length(toC), 1e-4);
  if (rec && iL3.w > -1.5 && dot(toC / dc, iL3.xyz) <= iL3.w) return 0.0;   // a one-sided lamp seen from behind
  vec4 cc = uViewProj * vec4(c - uCamPos, 1.0); if (cc.w <= 0.0) return 1.0;
  ivec2 sz = textureSize(uSceneDepth, 0);
  vec3 pr = At * uCamRight, pu = At * uCamUp;
  float sR = box > 0.5 ? dot(h, abs(pr)) : length(h * pr), sU = box > 0.5 ? dot(h, abs(pu)) : length(h * pu);
  float fp = dc * uFovScale;                                 // pixel footprint at the lamp (m)
  // iteration 6: the share of the self-visibility table (sub-pixel lamps) and its veto g
  bool tab = rec && iL5.x > -0.5;
  vec3 tt = tab ? lampTable(At * (toC / dc), iL5.x, iL5.y, iL5.z, iL5.w) : vec3(1.0, 0.0, 0.0);
  float T = tt.x, qn = tab ? smoothstep(tt.y, tt.y + LENS_TF, dc) : 0.0;   // qn < 1: the camera is nearer than an occluder
  // round 3 (recheck F2): r = the minor half-axis of the projected ellipse of the lamp's ellipsoid (sqrt of the smaller
  // eigenvalue of sum h_i^2 p_i p_i^T, p_i = (a_i . R, a_i . U)) - round 2's smaller support along the screen x / y axes
  // over-stated a thin tilted patch (the SF50 strobe, 131 x 20 x 10 mm: 3.8-4.7 px for a 0.7-0.9 px sliver) - times the
  // table's seen share T: the width of the SEEN part of the lamp in the worst case (a sliver along its long axis), so a lamp
  // whose seen part the depth buffer cannot resolve is the table's
  vec3 h2 = h * h; float ea = dot(h2, pr * pr), eb = dot(h2, pr * pu), ec = dot(h2, pu * pu);
  float rm = sqrt(max(0.5 * (ea + ec) - sqrt(0.25 * (ea - ec) * (ea - ec) + eb * eb), 0.0));
  float w = qn * (1.0 - smoothstep(LENS_R1, LENS_R2, rm * T / fp));
  float g = mix(1.0, smoothstep(LENS_G0, LENS_G1, T), qn);
  float e = LENS_E0 + LENS_KPX * fp;
  vec4 beta = uViewProj * vec4(0.0, 0.0, 0.0, 1.0); vec3 os = At * (uCamPos - c);
  float v5 = 0.0;
  if (w < 1.0) {   // iteration 5: the lamp-shape taps against the depth (comment above)
    float num = 0.0, den = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec3 q = c + uCamRight * (float(i) * LENS_TAP * sR) + uCamUp * (float(j) * LENS_TAP * sU);
      vec4 cq = uViewProj * vec4(q - uCamPos, 1.0); if (cq.w <= 0.0) continue;
      ivec2 Q = ivec2(floor((cq.xy / cq.w * 0.5 + 0.5) * vec2(sz)));
      if (Q.x < 0 || Q.y < 0 || Q.x >= sz.x || Q.y >= sz.y) continue;              // off screen: nothing known
      vec3 dir = normalize(q - uCamPos);
      vec2 iv = lampHit(os, At * dir, h, box); if (iv.x > iv.y) continue;
      float zs = texelFetch(uSceneDepth, Q, 0).r;
      vec4 al = uViewProj * vec4(dir, 0.0);
      float ts = 1e30;                                         // depth 1 = nothing drawn in the near range: background
      if (zs < 1.0) { float nd = 2.0 * zs - 1.0; ts = (beta.z - nd * beta.w) / (nd * al.w - al.z); }
      float w0 = max(iv.x, 0.0) * al.w + beta.w, dzdt = 0.5 * abs(al.z * beta.w - beta.z * al.w) / max(w0 * w0, 1e-12);
      float E = e + LENS_ZEPS / max(dzdt, 1e-12);
      if (ts < iv.x - E) den += 1.0;                           // an occluder in front of the lamp
      else if (ts <= iv.y + E || geom < 0.5) { num += 1.0; den += 1.0; }   // the lamp's own volume (or nothing in front of it)
    }
    v5 = (den > 0.0 ? num / den : 1.0) * g;
  }
  if (!tab) return v5;
  // iteration 6: the table x the share of taps not hidden by an occluder that is not this aircraft: depth more than the
  // aircraft's reach (round 2, F2) + LENS_XM in front of the lamp, or in front of the aircraft's bounding sphere
  float vt = T * g, vx = 1.0;
  if (vt > 0.0 && iL4.w > 0.0) {
    float qR = max(LENS_TAP * sR, LENS_QMIN * fp), qU = max(LENS_TAP * sU, LENS_QMIN * fp), num = 0.0, den = 0.0;
    vec3 oc = uCamPos - iL4.xyz; float cB = dot(oc, oc) - iL4.w * iL4.w;
    vec3 nc = (c - uCamPos) / dc; float rx = tt.z + LENS_XM;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec3 q = c + uCamRight * (float(i) * qR) + uCamUp * (float(j) * qU);
      vec4 cq = uViewProj * vec4(q - uCamPos, 1.0); if (cq.w <= 0.0) continue;
      ivec2 Q = ivec2(floor((cq.xy / cq.w * 0.5 + 0.5) * vec2(sz)));
      if (Q.x < 0 || Q.y < 0 || Q.x >= sz.x || Q.y >= sz.y) continue;
      vec3 dir = normalize(q - uCamPos);
      float b = dot(oc, dir), D = b * b - cB, tb = D > 0.0 ? max(0.0, -b - sqrt(D)) : dc;   // entry into the bounding sphere
      // where the tap ray lies reach + LENS_XM in front of the lamp's plane; valid while its texel is within LENS_RHO of the
      // line of sight (the reach's cylinder)
      float tR = (dc - rx) / max(dot(dir, nc), 1e-3), off = length(vec2(float(i) * qR, float(j) * qU)) + LENS_TXL * fp;
      float tc = mix(tb, max(tb, tR), 1.0 - smoothstep(0.8 * LENS_RHO, LENS_RHO, off));
      float zs = texelFetch(uSceneDepth, Q, 0).r;
      vec4 al = uViewProj * vec4(dir, 0.0);
      float ts = 1e30;
      if (zs < 1.0) { float nd = 2.0 * zs - 1.0; ts = (beta.z - nd * beta.w) / (nd * al.w - al.z); }
      float w0 = tc * al.w + beta.w, dzdt = 0.5 * abs(al.z * beta.w - beta.z * al.w) / max(w0 * w0, 1e-12);
      den += 1.0; if (!(ts < tc - LENS_E0 - LENS_ZEPS / max(dzdt, 1e-12))) num += 1.0;
    }
    vx = den > 0.0 ? num / den : 1.0;
  }
  // round 3 (recheck F2): where the table holds (qn), the depth test is bounded toward the table's value tq = T g vExt:
  // never below max(tq n(T), tq - LENS_BM, tq LENS_BLO) (round 2's floor tq n(T), now also for a partly seen lamp: never to
  // off), never above tq + LENS_BM - v5's 3 x 3 taps straddle a lamp's own rim and read 0 or 1 by sub-pixel position.
  // Consequence (iteration 7, recheck M3; docs/phase3_models.md 15.13): with qn = 1 and T >= LENS_N1, lo >= tq, so an occluder the
  // table does not hold (another aircraft, a deflected control, an open cabin door) within reach + LENS_XM in front of the lamp
  // never dims it, resolved or not (farther out it is in vx); below LENS_N1 by LENS_BM or half at most. Letting v5 go below the
  // table when all its counted taps see an occluder was measured and not taken: a visible SF50 lamp blinks on / off again at
  // 5-20 m, and a lamp such an occluder half covers jumps between 0 and 1 with the sub-pixel position
  float tq = vt * vx;
  float lo = max(max(tq * smoothstep(LENS_N0, LENS_N1, T), tq - LENS_BM), tq * LENS_BLO), hi = min(1.0, tq + LENS_BM);
  return mix(mix(v5, clamp(v5, lo, hi), qn), tq, w);
}
// The lamps of js/env/lighting/lamp_glare.js (iM2.w < 0: landing and taxi lights, strobes, beacons of every aircraft): sizes in pixels, a core and its glare. Both arise in the eye, so the square lies over
// the whole picture and is as bright as the lamp is seen: lensVisible for a detailed aircraft; for a stand-in, whose lamps are no more than places on its skin, five pixels round the lamp that hold nothing
// nearer than 2 m in front of it (1 / 20 of the distance close by). Beyond the reach of this depth pass, or without a copy of the depth, the square stands in the scene at that distance before the lamp.
float lampFree(vec4 c, vec3 v, float d, float pull){
  if (c.w <= 0.0) return 0.0; vec2 n = c.xy / c.w; if (abs(n.x) > 1.0 || abs(n.y) > 1.0) return 1.0;
  ivec2 sz = textureSize(uSceneDepth, 0), q = ivec2((n * 0.5 + 0.5) * vec2(sz)); vec4 e = uViewProj * vec4(v * (1.0 - pull / d), 1.0); float z = 0.5 * e.z / e.w + 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { ivec2 o = i == 0 ? ivec2(0) : ivec2((i & 1) * 2 - 1, (i & 2) - 1); s += step(z, texelFetch(uSceneDepth, clamp(q + o, ivec2(0), sz - 1), 0).r); }
  return 0.2 * s;
}
flat out vec4 vL;   // core radius (px), shape of its edge, glare, half size of the square (px); x = 0: any other sprite
void main(){
  vec3 p = iM0.xyz; float size = iM0.w; vL = vec4(0.0);
  if (iM2.w < 0.0) {
    vec3 v = p - uCamPos; vec4 c = uViewProj * vec4(v, 1.0); float d = length(v), vd = dot(v, uCamDir), pull = min(2.0, d * 0.05), see = 1.0; vQ = aPos.xy; vCol = iM1.rgb; vI = vLens = vGlare = 0.0;
    gl_Position = vClip = vPrevClip = vec4(2.0, 2.0, 2.0, 1.0); if (c.w < 0.05 || vd < uRange.x || vd >= uRange.y) return;
    vec4 q = uViewProj * vec4(v * (1.0 - pull / d), 1.0); float z = q.z / q.w;
    if (uOcclude > 0.5) { see = iData.y > 0.5 ? lensVisible(p) : lampFree(c, v, d, pull); z = -0.9999; } if (see <= 0.0) return;
    vec4 cp = uViewProj * vec4(v + (uCamRight * aPos.x + uCamUp * aPos.y) * (size * c.w * uFovScale), 1.0); cp.z = clamp(z, -0.9999, 0.9999) * cp.w;
    vI = iM1.w * see; vL = vec4(max(iM2.x, 0.05), iM2.y, iM2.z * see, size); gl_Position = vClip = vPrevClip = cp; return;
  }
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
  // OD5 (merge of the two detailed models): the glare of a near light on a detailed aircraft. A landing light seen from inside its beam comes with
  // I = 22,000 (photometry.js I_CAP): the halo was still white at the rim of the quad, so the lamp was drawn as a hard-edged white ball 1.1 m across,
  // over the whole main gear. A camera's glare is a small white core in a glow that fades to nothing: from GLARE_PX pixels of half-size on, the
  // intensity above GLARE_I only counts by its logarithm, the core is narrower and the glow is brought to zero at the rim (SPRITE_FS). Farther away
  // nothing changes.
  vGlare = iData.y > 0.5 && iData.x < 0.5 ? smoothstep(GLARE_PX.x, GLARE_PX.y, s / (d * uFovScale)) : 0.0;
  if (I > GLARE_I) I = mix(I, GLARE_I * (1.0 + GLARE_LOG * log(I / GLARE_I)), vGlare);
  // OD4 iteration 4 (G1, above): a hidden lens hides its whole sprite (a zero-size quad draws nothing)
  if (iData.y > 0.5 && uOcclude > 0.5) { float lv = lensVisible(p); I *= lv; if (lv <= 0.0) s = 0.0; }
  // iData.y (hwd3d OD4 iteration 3, review F7; js/scene.js put() packs s.pull): a light on a detailed aircraft
  // (js/aircraft/detailed.js lightSprites) is pulled toward the camera by 3 m or its drawn radius s if larger (at most half
  // the distance), so the glow disc is not cut by the airframe next to the lens - the dusk still showed the tail-strobe disc
  // cut by the fin and the wing edge running through a tip disc, both within ~2 m of the lens; 3 m is about the depth of the
  // airframe around an extremity light (tip, tail) [inf]. An occluder farther from the lens (the fuselage in front of the far
  // wing tip: 5.9 m on the SF50, 8 m on the PC-12) still hides it. Every other sprite (airfield lights, placeholders) keeps
  // the sfo3d pull min(2 m, 5 % of the distance).
  // (the pulled disc keeps its angular size: s x (d - pull) / d)
  float pull = max(min(2.0, d * 0.05), iData.y > 0.5 ? min(max(s, 3.0), d * 0.5) : 0.0);
  if (iData.y > 0.5) s *= (d - pull) / d;
  float vd = dot(p - uCamPos, uCamDir); if (vd < uRange.x || vd >= uRange.y) s = 0.0;
  vec3 wp = p + (uCamRight * aPos.x + uCamUp * aPos.y) * s + toCam * pull;
  vQ = aPos.xy; vCol = iM1.rgb; vI = I;
  emitClip(wp, wp);
}`;
export const SPRITE_FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip;
in vec2 vQ; in vec3 vCol; in float vI; in float vLens; in float vGlare; flat in vec4 vL;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){
  float r2 = dot(vQ, vQ); if (r2 > 1.0) discard;
  if (vL.x > 0.0) {   // core and glare in pixels; both run out to nothing at the edge (after sha3d/js/shaders/sprites.js)
    float q = r2 * vL.w * vL.w, c = vL.x * vL.x, w = 1.0 - r2, l = vI > 0.0 ? vI * exp(-pow(q / c, vL.y)) : 0.0;
    if (vL.z > 0.0) { float g = vL.z / (q + c); if (vL.y < 0.5) g *= 1.0 + 0.9 * (textureLod(uNoise, vQ * inversesqrt(max(r2, 1e-6)) * 0.21 + 0.37, 0.0).g - 0.5) * smoothstep(0.0, 0.25, r2); l += g; }   // (the glare of a real lens is a little streaky)
    oColor = vec4(vCol * l * w * w, 0.0); oAux = vec4(0.0); return;
  }
  float core = exp(-r2 * mix(22.0, 50.0, vGlare)); float halo = exp(-r2 * 6.0) * mix(0.08, 0.015, vGlare) * (1.0 - step(0.5, vLens));
  vec3 c = vCol * vI * (core + halo) * mix(1.0, (1.0 - r2) * (1.0 - r2), vGlare);
  oColor = vec4(c, 0.0); oAux = vec4(0.0);
}`;

// Lit smoke puffs (alpha blended billboards)
export const SMOKE_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos;
layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1; layout(location=7) in vec4 iM2; layout(location=8) in vec4 iData;
uniform vec3 uCamRight; uniform vec3 uCamUp;
out vec2 vQ; out float vA; out float vSeed; out vec3 vWP;
void main(){
  vec3 p = iM0.xyz; float s = iM0.w;
  float ang = iM1.y * 6.283; mat2 R = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
  vec2 q = R * aPos.xy;
  vec3 wp = p + (uCamRight * q.x + uCamUp * q.y) * s;
  vQ = aPos.xy; vA = iM1.x; vSeed = iM1.y; vWP = wp;
  emitClip(wp, wp);
}`;
export const SMOKE_FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip;
in vec2 vQ; in float vA; in float vSeed; in vec3 vWP;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){
  float r = length(vQ); if (r > 1.0) discard;
  float n = texture(uNoise, vQ * 0.35 + vSeed * 7.3).b * 0.6 + texture(uNoise, vQ * 0.9 + vSeed * 3.1).g * 0.4;
  float a = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.6) * vA;
  vec3 V = normalize(uCamPos - vWP); float mu = dot(-V, uSunDir);
  float phase = 0.6 + 0.8 * pow(max(mu, 0.0), 4.0);
  vec3 col = (uSkyUp * 1.1 + uSunColor * max(uSunDir.y, 0.1) * 0.35 * phase) * 0.8;
  col = applyFog(col, vWP);
  oColor = vec4(col, a);
  oAux = vec4(length(vWP - uCamPos), 0.0, 0.0, a);
}`;

// Lamps that stand still: the airfield's, on poles, in the streets (phase 4, W3; js/live/lights.js). One buffer that is made once; the switch of each group is a number in uLev.
// Brightness on the screen: the light that arrives, E = cd x beam x air / d^2 (lx), put through a square root, because a screen has a hundredth of the range of an eye: a lamp at
// 500 m and one at 4 km are both seen, the near one clearly brighter [inf, by eye]. Under the faintest light an eye sees (uEye.w) there is nothing. Never smaller than about two pixels.
export const LAMP_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos;
layout(location=5) in vec4 iM0;   // middle of the lamp, group
layout(location=6) in vec4 iM1;   // colour A, candela
layout(location=7) in vec4 iM2;   // colour B, candela
layout(location=8) in vec4 iData; // axis (x, z): who looks along it sees A, who looks against it B; kind 0 all round | 1 two colours | 2 the candela hold for this camera | 3 street; radius of the lens (m)
uniform float uFovScale; uniform vec3 uCamRight; uniform vec3 uCamUp; uniform vec3 uCamDir; uniform vec2 uRange;
uniform float uLev[12]; uniform vec4 uEye; // air (1/m), the light that makes a full bright dot (lx), brightness of that dot, faintest light seen (lx)
uniform sampler2D uSceneDepth; uniform float uOcclude;   // depth of the solid things of this picture (near range only, js/renderer.js)
// The dot, its glare and its glow in mist arise in the eye and in the air before the lamp, so the ground must not cut them: one asks whether the lamp itself is seen, and if it is, the whole sprite
// is drawn nearer to the eye, where even its lowest edge clears the ground. A lamp behind a hangar stays hidden. Two things would make far lamps blink and are taken care of: the depth has steps of
// several metres there (margin: 16 steps of a 24-bit depth, their length from the projection), and at a flat angle the pixel of a low lamp shows the ground before it (so the row above counts, too).
float lampSeen(vec3 p, vec3 t, float d, float pull){
  float B = abs((uViewProj * vec4(0.0, 0.0, 0.0, 1.0)).z), m = min(pull + 1.9e-6 * d * d / max(B, 1e-4), 0.5 * d); vec4 c = uViewProj * vec4(p + t * m - uCamPos, 1.0);
  if (c.w <= 0.0) return 0.0; vec2 n = c.xy / c.w; if (abs(n.x) > 1.0 || abs(n.y) > 1.0) return 1.0;
  ivec2 sz = textureSize(uSceneDepth, 0), i = ivec2((n * 0.5 + 0.5) * vec2(sz)); float z = 0.5 * c.z / c.w + 0.5; vec2 s = vec2(0.0);
  for (int y = 0; y < 2; y++) for (int x = -1; x < 2; x++) s[y] += step(z, texelFetch(uSceneDepth, clamp(i + ivec2(x, y), ivec2(0), sz - 1), 0).r) * (x == 0 ? 0.5 : 0.25);
  return smoothstep(0.1, 0.6, max(s.x, s.y));
}
out vec2 vQ; out vec3 vCol; flat out vec4 vR;
void main(){
  vec3 p = iM0.xyz, t = uCamPos - p; float d = max(length(t), 0.3); t /= d; float vd = dot(p - uCamPos, uCamDir);
  float lev = uLev[int(iM0.w + 0.5)], kind = iData.z; vec3 c = iM1.rgb; float cd = iM1.w;
  if (kind > 0.5 && kind < 1.5) { float h = length(t.xz), a = h > 1e-4 ? -dot(iData.xy, t.xz) / h : 0.0, w = smoothstep(-0.05, 0.05, a); vec3 f = mix(iM2.rgb * iM2.w, iM1.rgb * iM1.w, w); cd = mix(iM2.w, iM1.w, w); c = f / max(cd, 1e-4); }
  if (kind < 1.5) { float el = asin(clamp(t.y, -1.0, 1.0)); cd *= el < 0.21 ? 1.0 : mix(1.0, 0.2, smoothstep(0.21, 1.2, el)); }            // the beam of an edge lamp lies between 0 and 12 degrees, less above [inf]
  if (kind > 2.5) { float n = hash12(p.xz); lev = lev > n * 0.9 + 0.02 ? 1.0 : 0.0; cd *= (0.6 + 0.8 * hash12(p.zx + 7.0)) * (0.3 + 1.4 * max(t.y, 0.0)); }   // street lamps come on one by one; most of what goes up comes back from the street, so little of it leaves flat [inf]
  float E = cd * lev * exp(-uEye.x * d) / (d * d), k = sqrt(E / uEye.y), px = d * uFovScale, S = 0.0, L = 0.0; vR = vec4(1.0, 1.0, 0.0, 1.0);
  if (E > uEye.w && vd >= uRange.x && vd < uRange.y) {
    L = uEye.z * min(k, 8.0) * smoothstep(uEye.w, uEye.w * 4.0, E);
    float over = log2(1.0 + k), rc = max(0.95 + 0.30 * min(over, 4.0), 0.62 * iData.w / px), hr = 2.6 * rc + 3.0 * max(over - 0.6, 0.0); hr = min(hr, max(26.0, 3.0 * rc));   // pixels: core, glow
    float tau = uEye.x * d, mist = smoothstep(0.12, 0.6, (1.0 - exp(-tau)) * exp(-0.15 * tau)) * smoothstep(0.05, 0.5, k); hr = max(hr, mist * min(0.022 * sqrt(1.0 + tau) / uFovScale, 60.0));   // in mist the light that is thrown forward makes a wide glow, 1.3 degrees and more [inf]
    S = max(2.3 * rc, hr); vR = vec4(rc / S, hr / S, max(0.05 * smoothstep(0.4, 2.0, over), 0.11 * mist), S);
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= pow(max(lum, 0.03), -0.45);                                                      // a blue or red lamp of the same candela is as well seen as a white one
    c = mix(c, vec3(1.0), clamp(0.13 * (over - 2.0), 0.0, 0.5));                                                                            // and turns white in its middle when it dazzles
  }
  float pull = min(2.0, d * 0.05);
  if (L > 0.0 && (uOcclude > 0.5 || uRange.x > 0.0)) {
    float a = uCamPos.y - p.y, h = iM0.w > 3.5 && iM0.w < 4.5 ? 7.0 : 0.35, r = S * px, f = (a + h) / max(a + r, 1e-3);          // h: the lamp over its ground, at least; f: how far out the sprite may stand
    if (uOcclude > 0.5) { L *= lampSeen(p, t, d, pull); if (r > h) pull = max(pull, d * (1.0 - clamp(0.9 * f, 0.03, 1.0))); }
    else if (r > h) pull = max(pull, min(d * (1.0 - 0.985 * f), 0.05 * d));                                                      // far range: no copy of the depth there, so only a little
  }
  vCol = c * L; vQ = aPos.xy * S;
  vec3 wp = p + (uCamRight * aPos.x + uCamUp * aPos.y) * S * px * (d - pull) / d + t * pull;
  emitClip(wp, wp);
}`;
export const LAMP_FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip;
in vec2 vQ; in vec3 vCol; flat in vec4 vR;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){
  float r = length(vQ) / vR.w; if (r >= 1.0) discard;
  float core = exp(-r * r / (vR.x * vR.x)), g = 1.0 - min(r / vR.y, 1.0), halo = vR.z * g * g * g;
  oColor = vec4(vCol * (core + halo), 0.0); oAux = vec4(0.0);
}`;
