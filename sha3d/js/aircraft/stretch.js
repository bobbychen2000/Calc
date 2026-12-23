// forked from sfo3d@e3218d6 js/aircraft/stretch.js
// Model stretch (js/aircraft/fit.js T.fit.stretch) applied to the vertex positions of an imported model. Pure arithmetic
// (no WebGL), shared by js/live/models.js (renderer) and the node tools (tools/models/dock_foot.mjs, check_dims), so
// the tools measure exactly the geometry that is drawn. Python port: tools/liveries/common.py apply_stretch.
import { plugShift } from './fit.js';

// stretch (js/aircraft/fit.js), all in model units of the unstretched model (x forward, nose = 0, aft negative; y up; z right):
//   cut1, cut2, d1, d2, bl2  fuselage plugs at cut1 / cut2 of length d1 / d2 (negative: section removed, the aft one
//                        blended over bl2), see js/aircraft/fit.js plugShift. The atlas (tools/liveries/atlas.py) splits the
//                        mesh at the stations, so only a 2 cm band of triangles is stretched by a plug. Engines and pylons
//                        (zones 2, 7) inside a removed section move rigidly with the wing they hang on (the full shift): the
//                        737-600's 4.37 m forward removal reaches 1.3 m into the nacelles (close-out round 3, fix round 2: the
//                        nacelle rendered 2.35 m long instead of 3.57 m)
//   wingOut              the wing outboard of this |z| does not take part in the AFT plug: it hangs on the wing box ahead of that plug, however far
//                        aft its swept tip reaches. Set by fit.js for the 737 and 787 families; every other type with plugs gets the border from its
//                        own fuselage: 1.25 radii out, ahead of 0.8 of the length (wing roots 1.0 - 1.2 R, wings end at 0.60 - 0.70 L, tailplanes
//                        start at 0.86 - 0.97 L). Idea and test: forked from sfo3d@956bbe31 js/aircraft/fit.js WING_AFT, tools/models/test_wing_stretch.mjs
//   wing {z0, z1, dz, xMin}  span fit: outboard of z0 the wing is stretched spanwise, linearly up to z1, and everything
//                        outboard of z1 (the tip device) moves rigidly by dz (only vertices ahead of xMin: not the tailplane)
//   tipCut {z0, y0, zTo, yTo}  vertices outboard of z0 and above y0 (the model's winglet) folded to (zTo, yTo)
//   tipFold {z0, zTo, x, lo, up}  plain tip (js/aircraft/fit.js TIP_FOLD): every vertex outboard of z0 folded onto the wing's
//                        own tip section: |z| -> zTo, x clamped to the knots' range, y clamped between lo(x) and up(x)
//                        (piecewise linear through the knots x): the winglet collapses onto the tip edge, nothing above it
//   tipScale {z0, y0, k, xMin}  the model's own wing-tip device (outboard of z0, above y0, ahead of xMin; not engines /
//                        gear / pylons) scaled vertically about y0 by k (737NG blended winglet height, js/aircraft/fit.js TIP_H)
//   tipShear {z0, y0, yt, k, p, xMin}  winglet cant: vertices ahead of xMin, outboard of z0 and above y0 move out by
//                        k (y - y0) ((y - y0) / (yt - y0))^(p - 1): k (yt - y0) at the tip height yt
//   engScale {k, keep, dy}  nacelles (zone 2) scaled radially by k about their axis, the lowest line kept (keep 'low',
//                        default) or the top line (keep 'top': the pylon attachment; 737 MAX LEAP-1B), then moved up by dy
//                        (fitted to the engine ground-clearance row, js/aircraft/fit.js ENG_SCALE; close-out round 3, fix
//                        round 2). The FG 737-800's inlet lips, left fan cowl, inlet ducts, core cowls and tail pipes are in
//                        zone 2 since that round (tools/convert_models.py zoneOverride), so the whole nacelle scales as one
//   wingLift {z0, t, xMin} / htLift {z0, t, xMax}  wing / tailplane sheared up by t per unit |z| outboard of z0
//   squash {y0, k}       everything below y0 compressed vertically by k (engine ground clearance fit)
//   fairing {y0, k, zMax}  after squash: body vertices (not engines, pylons, gear: zones 2, 3, 7) below the keel line y0
//                        within |z| <= zMax compressed towards it by k (the wing-body fairing; js/aircraft/fit.js belly fit)
//   gearUp               model units the model's own gear (zone 3; not what LEGS_737 and onWing777 name) is moved up (oleo compression); dims.low (the main
//                        tyres, where placement() seats the model) rises by the same amount
//   noseExt {xMin, yTop, yBot, e}  nose-leg length change (737 family stance, js/aircraft/fit.js NOSE_LEG / STANCE_FIT): gear
//                        vertices (zone 3) ahead of xMin and below yTop move down by e (y - yTop) / (yBot - yTop), clamped
//                        to [0, e]: the leg between yTop and yBot is scaled, the wheels below yBot move rigidly (e > 0:
//                        extension, MAX; e < 0: compression, NG; monotonic while |e| < yTop - yBot). dims.low (the main
//                        tyres: placement() seats the model on them) is kept
//   fin {yF, xF, k, zMax}  fin height fit: vertices aft of xF and above the fuselage top yF (not engines, pylons, gear)
//                        within |z| <= zMax (the tailplane's semi-span: a T-tail rides with the fin; close-out round 3 fix
//                        round 2: without it the 737NG's swept wing tips, aft of xF and above yF, were scaled too) are
//                        scaled vertically about yF by k
const ZONE_NOFIN = new Set([2, 3, 7]); // engine, gear, pylon (tools/convert_models.py ZONE)
// plug shift of an engine / pylon vertex: like plugShift, but inside a removed section (d < 0) the full shift, as for the
// wing aft of it (the nacelle keeps its length)
function rigidShift(x, c, d) { return d >= 0 ? (x < c ? -d : 0) : (x >= c ? 0 : -d); }
// ---- the engine of the 777-300ER (GE90-115B; also -200LR and F, which use the same model), moved to its true size and place: the nacelle of the imported model is 7 % too thin, 10 % too
// long and sits 0.6 m too far aft. Numbers forked from sfo3d@ba5fef28 tools/models/hero_777.py (X0, YC, ZC, cowl_r, lip_profile: the maker's airport-planning drawing); the joints, the lean of
// the inlet, core, nozzle and pylon measured on photographs of the type square from the side (Commons 193608724, 83940975, others only looked at) [inf, about +- 3 cm].
// Metres of the real engine: s aft of the inlet plane on the axis, r from the axis, y up from it. Model units = metres x k; what hangs on it: detail_engine.js, js/live/skin.js, skCowl in
// js/shaders/aircraft_real.js, SPECS.b77w.fan in rig.js. x, y, z in model units: the middle of the inlet plane (z: starboard; mirrored to port).
export const ENG_77W = { L: 74.3687, k: 1.00689, x: -25.9375, y: -2.8092, z: 9.6762, lean: 0.06, lip: 0.40, joint: 3.23, len: 5.15, hilite: 1.735, throat: [0.42, 1.548], fan: 1.6256 };   // L: the model is known by its length; lip, joint, len: end of the polished lip, joint of the two cowls, end of the fan nozzle; fan: radius of the blade tips
/** outer radius of the cowl at s: an ellipse to the greatest diameter (3.96 m), then a cubic to the nozzle (3.28 m) */
export function cowlR(s) { const u = Math.min(1, Math.max(0, (s - 1.9) / 3.25)); return s < 1.9 ? 1.735 + 0.245 * Math.sqrt(Math.max(0, 1 - (1 - Math.max(0, s) / 1.9) ** 2)) : (2 * u ** 3 - 3 * u * u + 1) * 1.98 + (3 * u * u - 2 * u ** 3) * 1.64 - (u ** 3 - u * u) * 0.5525; }
/** the inlet plane leans, its top is ahead: by lean x this x height above the axis; gone where the fan case begins (the same course as in the fan of detail_fan.js) */
export const leanAt = (s) => { const u = Math.min(1, Math.max(0, (s - 0.1) / 0.78)); return ENG_77W.lean * (1 - u * u * (3 - 2 * u)); };
/** a point of the engine in the model: s, r in metres, angle a from the top towards +z, side +1 or -1 */
export function engPoint(s, r, a, side = 1) { const E = ENG_77W, y = Math.cos(a) * r; return [E.x - E.k * (s - leanAt(s) * y), E.y + E.k * y, side * (E.z + E.k * Math.sin(a) * r)]; }
/** how many metres behind the nose the inlet plane of a 777 with this engine lies (js/aircraft/types.js puts it 1.5 m too far aft, and may not change: it is part of the key of the stored days); null: another type */
export const inlet77w = (T) => (T.fit && T.fit.model === 'b77w' ? 25.76 + (T.fit.stretch && T.fit.stretch.cut1 != null ? T.fit.stretch.d1 * T.fit.s : 0) : null);
/** pylon: s, height of its top and of its lower edge above the axis, half width; ahead of 5.4 it stands free over the cowl, behind that its top is inside the wing */
export const PYLON = [[2.20, 1.955, 1.90, 0.05], [2.28, 1.985, 1.86, 0.15], [2.42, 2.008, 1.80, 0.235], [2.70, 2.03, 1.70, 0.315], [3.10, 2.045, 1.60, 0.36], [3.60, 2.05, 1.40, 0.385], [4.20, 2.05, 1.15, 0.385], [5.15, 2.04, 1.0, 0.385], [5.60, 2.02, 0.92, 0.385], [6.10, 2.05, 0.80, 0.385], [6.50, 2.08, 0.775, 0.385], [6.58, 2.09, 0.66, 0.385], [6.76, 2.10, 0.50, 0.384], [7.10, 2.10, 0.41, 0.38], [7.80, 2.10, 0.37, 0.37], [8.45, 2.10, 0.41, 0.345], [9.10, 2.10, 0.66, 0.305], [9.90, 2.10, 1.03, 0.235], [10.60, 2.10, 1.34, 0.155], [11.30, 2.10, 1.66, 0.06]];
const at1 = (T, x, c = 1) => { let i = 0; while (i < T.length - 2 && x > T[i + 1][0]) i++; const a = T[i], b = T[i + 1]; return a[c] + (b[c] - a[c]) * Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))); };
// rings of the model's own mesh: [x, radius] there -> [s, r] here (r 0: on the cowl). Its nacelle consists of nothing else
const RINGS_77W = [[-27.0, 1.763, 0.64, 0], [-27.28, 1.803, 0.95, 0], [-27.687, 1.843, 1.42, 0], [-28.298, 1.871, 2.05, 0], [-29.178, 1.869, 2.75, 0], [-29.53, 1.624, 3.0, 1.70], [-29.854, 1.827, 3.23, 0], [-29.86, 1.738, 3.23, 1.80],
  [-29.804, 1.697, 3.23, 1.80], [-29.842, 1.815, 3.23, 0], [-30.105, 1.845, 3.50, 0], [-30.568, 1.812, 3.92, 0], [-31.203, 1.747, 4.42, 0], [-31.843, 1.657, 4.86, 0], [-32.257, 1.483, 5.05, 1.60], [-32.317, 1.554, 5.15, 0],
  [-27.18, 1.467, 0.92, 1.628], [-27.48, 1.467, 1.62, 1.6316], [-27.541, 0.385, 1.66, 0.52], [-27.194, 0, 0.62, 0.001],   // inlet duct and what is behind the spinner
  [-27.099, 0, 0.357, 0.001], [-27.133, 0.108, 0.47, 0.105], [-27.139, 0.124, 0.49, 0.121], [-27.170, 0.189, 0.62, 0.231], [-27.220, 0.260, 0.78, 0.345], [-27.288, 0.327, 0.94, 0.45], [-27.337, 1.458, 1.24, 1.6256], [-27.371, 0.381, 1.06, 0.485], [-27.400, 0.944, 1.28, 1.05], [-27.423, 0.546, 1.22, 0.62],   // the fan
  [-30.729, 1.535, 3.3, 1.52], [-31.988, 1.093, 5.0, 1.19], [-29.271, 1.655, 3.05, 1.68], [-30.678, 1.655, 4.3, 1.66], [-31.084, 1.182, 4.4, 1.17], [-32.085, 0.788, 5.4, 0.98],   // fan duct
  [-32.488, 0.680, 6.21, 0.86], [-33.245, 0.650, 6.55, 0.80], [-33.498, 0.505, 6.55, 0.56], [-33.716, 0.450, 6.80, 0.49], [-34.968, 0, 7.80, 0.001]];   // core, nozzle, plug
/** moves the vertices of the model's nacelles (zone 2, and the lip, which is in zone 0) and pylons; first of all in applyStretch. -> number of vertices it did not know (none) */
export function nacelle77w(pos, zone, nv) {
  const E = ENG_77W, yo = -2.988, zo = 9.894; let odd = 0;
  for (let i = 0; i < nv; i++) {
    const q = zone[i]; if (q !== 2 && q !== 0) continue; const x = pos[i * 3], y = pos[i * 3 + 1], az = Math.abs(pos[i * 3 + 2]), sg = pos[i * 3 + 2] < 0 ? -1 : 1; if (az < 7.9 || az > 11.9 || x > -26.3 || x < -38.12) continue;
    const dy = y - yo, dz = az - zo, r = Math.hypot(dy, dz), a = Math.atan2(dz, dy); let s = null, R = 0;
    if (x > -26.97 && r > 1.46 && r < 1.735) {   // the lip and the edges that meet it: outside, round the front, inside to the throat
      if (r >= 1.595) { R = E.hilite + (cowlR(E.lip) - E.hilite) * Math.min(1, (r - 1.595) / 0.128); s = 1.9 * (1 - Math.sqrt(Math.max(0, 1 - ((R - 1.735) / 0.245) ** 2))); } else { const u = Math.min(1, (1.595 - r) / 0.128); R = E.hilite - (E.hilite - E.throat[1]) * u; s = E.throat[0] * (1 - Math.sqrt(1 - u * u)); }
    } else if (q === 2 && dz < 0 && dy > 0.9 && x < -27.695 && x > -28.48 && Math.abs(x + 28.298) > 0.01) { s = 2.10 + (-27.703 - x) / 0.764 * 1.02; R = cowlR(s) + (r - 1.8) * 0.9; }   // the strake
    else if (q === 2) { let d = 0.13; for (const g of RINGS_77W) { const e = Math.abs(x - g[0]) * (x > -27.35 && r > 1.4 ? 0.3 : 1) + Math.abs(r - g[1]) * 1.2; if (e < d) { d = e; s = g[2]; R = g[3] || cowlR(s); } } if (s === null) { odd++; continue; } }
    else if (Math.abs(az - 9.9) < 0.22 && x < -28.02 && y > -2.45 && y < -0.76) {   // the pylon: its top edge and its lower edge
      const s1 = (E.x - x) / E.k, w = at1(PYLON, s1, 3) / 0.21, h = dy > 1.72 ? at1(PYLON, s1) - Math.max(0, 2.22 - dy) * 0.6 : at1(PYLON, s1, 2) + (dy < 1.4 && Math.abs(az - 9.899) > 0.12 ? 0.12 : 0); pos[i * 3 + 1] = E.y + E.k * h; pos[i * 3 + 2] = sg * (E.z + (az - 9.899) * w); continue;
    } else continue;
    const p = engPoint(s, R, a, sg); pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
  }
  return odd;
}

// ---- the tail of the 777 (models b77w and b772, the same mesh): fin, rudder and tailplane of the imported model stand 0.4 to 1.1 m too far forward. Moved to the outline of the real aircraft like the engine: metres,
// s aft of the nose of a 777-300ER, Y above the middle of the body, Z from the plane of symmetry. Fin, rudder hinge and fillet forked from sfo3d@7a9c38a0 tools/models/hero_777.py (fin_edges, FILLET, RUDDER_REAL, FIN_TIP): the
// maker's airport-planning drawing (D6-58329-2 section 2.2.2) and fitted photographs; three photographs of the airline's own aircraft (Commons 83957670, 83940975, 193608724) agree within 0.25 m. Tailplane and the hinge of the
// elevator: plan view of the same section; the tips on the same photographs within 0.2 m. Paint and skin go along: the texture coordinates stay with the vertices.
export const TAIL_77W = { le: (Y) => 62.30 + 0.975 * (Y - 4), te: (Y) => 69.70 + 0.394 * (Y - 4), hinge: (Y) => 67.426 + 0.5711 * (Y - 4.032), top: 12.80, rudTop: 12.41, tab: { Y: 5.67, share: 0.843 }, stabLe: (Z) => 62.74 + 0.81 * Z, stabTe: (Z) => 69.863 + 0.3717 * Z, stabHinge: (Z) => 67.707 + 0.5133 * Z, semi: 10.77,
  fillet: [[0, 0.54], [0.03, 0.46], [0.06, 0.40], [0.10, 0.33], [0.15, 0.27], [0.20, 0.20], [0.30, 0.12], [0.40, 0.08], [0.50, 0.055], [0.70, 0.035], [1.0, 0.015], [1.3, 0]] };   // tab: upper end of the rudder's tab, its hinge as a share of the chord; fillet: height above the crown, how far the edge runs ahead of the straight one
const T77 = [{ L: 74.3687, k: 1.00689, dx: 0, dy: 0, ds: 0 }, { L: 64.4303, k: 1.01099, dx: 9.9384, dy: 0.0391, ds: 10.13 }];   // the two files: length by which they are known, units per metre, their tail against that of the first (units), stations against the 777-300ER (m)
const FOOT = [[-61.396, 3.211, 0.214, 61.60, 3.36, 0.214], [-62.226, 3.203, 0.481, 62.48, 3.36, 0.481], [-59.524, 3.017, 0.506, 61.19, 2.93, 0.22], [-58.594, 3.054, 0.208, 61.05, 2.955, 0.10]];   // where the fin meets the crown [x, y, z of the file -> s, Y, z]: foot of the leading edge, its side, the ramp ahead of them (2.8 m long there, now the length of the fillet)
const PODS = [[3.655, -68.757], [4.364, -69.036], [5.067, -69.317]], POD_Y = [4.25, 4.83, 5.43];       // fairings over the hinge of the tab [middle in the file], their height on the photographs, where they are 0.45 m long and 0.17 m high and stand out by some 8 cm
const ROOTS = [[-66.555, 2.563, 0.172], [-64.276, 1.188, 1.919], [-64.978, 1.277, 1.770], [-64.995, 1.066, 1.766], [-66.374, 1.379, 1.476], [-66.397, 1.080, 1.471], [-68.490, 1.423, 1.028], [-68.506, 1.212, 1.025], [-70.088, 1.384, 0.691]];   // corners of rudder and tailplane beside corners of the body (the first one: of the fin)
const share = (s, a, h, b, A, H, B) => (s < h ? A + (s - a) / (h - a) * (H - A) : s <= b + 0.02 ? H + (s - h) / (b - h) * (B - H) : B + (s - b) * 0.35);   // edge, hinge, edge there -> here; what trails behind (static dischargers, half a metre long in the file) gets a third of its length
/** the leading edge of the file's fin is a flat strip: half its width at height Y (m), and its station, a little behind the true edge; the round nose of the close-up detail (detail_small.js finNose) reaches as far ahead of it */
export const stripW = (Y) => Math.max(0.08, 0.214 - 0.0139 * (Y - 3.36)), stripLe = (Y) => TAIL_77W.le(Y) + 0.3 * stripW(Y);
/** a point (x, y) of the file's fin -> where it belongs, in units of the drawn 777-300ER */
export function finAt(x, y) {
  const K = ENG_77W.k, T = TAIL_77W, Y0 = (y > 3.11 ? 3.11 + (y - 3.11) * 1.0567 : y) / K, at = (Y) => share(-x, 61.396 + 0.95854 * (y - 3.211), 66.555 + 0.55724 * (y - 2.563), 69.134 + 0.38679 * (y - 2.342), stripLe(Y), T.hinge(Y), T.te(Y));
  const u = Math.min(1, Math.max(0, Y0 - 3.2)), Y = Y0 - (1 - u * u * (3 - 2 * u)) * (0.09 * (at(Y0) + x / K) + 0.03); return [-at(Y) * K, Y * K];   // (the crown falls towards the rear: the foot goes down with it)
}
/** a point of the file's tailplane (z: starboard) -> where it belongs; its root stays inside the body, which is narrower there; its tip comes down by 0.23 m to 2.35 m above the axis (section 2.3.2: 2.38; the photographs: 2.2) */
export function stabAt(x, y, z) {
  const K = ENG_77W.k, T = TAIL_77W, a = Math.abs(z), Z = a < 1.919 ? a / K - 0.14 : 1.766 + (a - 1.919) * 1.02566, s = share(-x, 64.276 + 0.76942 * (a - 1.919), 68.498 + 0.47839 * (a - 1.0265), 70.088 + 0.3823 * (a - 0.691), T.stabLe(Z), T.stabHinge(Z), T.stabTe(Z)); return [-s * K, y - 0.026 * Math.max(0, a - 1.919), Math.sign(z) * Z * K];
}
/** first and last point of a hinge of the drawn 777-300ER, in units: [rudder, elevator (starboard)] */
export const HINGES_77W = { rud: [2.5, TAIL_77W.rudTop].map(Y => [-TAIL_77W.hinge(Y) * ENG_77W.k, Y * ENG_77W.k, 0]), elev: [[-68.498, 1.3175, 1.0265], [-72.769, 2.479, 9.955]].map(p => stabAt(...p)) };
/** is the fin of this file (or of these points) in its place already? The file of the first model is 12.36 units high, a fin that is right 12.89 */
export function finRight(pos, zone, nv, L) { const Q = T77.find(q => Math.abs(q.L - L) < 0.01); if (!Q) return false; let top = 0; for (let i = 0; i < nv; i++) if (zone[i] === 1 && pos[i * 3 + 1] > top) top = pos[i * 3 + 1]; return top - Q.dy > 12.7 * (Q.k / ENG_77W.k); }
/** moves fin, rudder and tailplane of a 777. A second call, or a file in which they are right, changes nothing: a corner is moved only from the place it has in the old file. -> { fin, stab }: corners moved; right: the fin has its height, nothing may stretch it any more; null: another type */
export function tail77w(pos, zone, nv, L, nrm = null) {
  const Q = T77.find(q => Math.abs(q.L - L) < 0.01); if (!Q) return null; const f = Q.k / ENG_77W.k, near = (p, x, y, a) => Math.abs(p[0] - x) < 0.012 && Math.abs(p[1] - y) < 0.012 && Math.abs(p[2] - a) < 0.012; let has = [0, 0], fin = 0, stab = 0;
  for (let i = 0; i < nv; i++) { const x = pos[i * 3] - Q.dx; if (x > -69 || zone[i] > 1) continue; const y = pos[i * 3 + 1] - Q.dy, a = Math.abs(pos[i * 3 + 2]); if (zone[i] === 1 && near([-69.809, 11.988, 0.087], x, y, a)) has[0]++; if (zone[i] === 0 && near([-73.880, 2.598, 10.610], x, y, a)) has[1]++; }
  const put = (i, x, y, z) => { pos[i * 3] = (x + Q.ds * ENG_77W.k) * f; pos[i * 3 + 1] = (y + (Q.dy ? 0.027 : 0)) * f; pos[i * 3 + 2] = z; };
  if (has[0] || has[1]) for (let i = 0; i < nv; i++) {
    const g = zone[i], x = pos[i * 3] - Q.dx, y = pos[i * 3 + 1] - Q.dy, z = pos[i * 3 + 2], a = Math.abs(z); if (x > -58 || g > 1) continue;
    if (has[0] && (g === 1 || (a < 0.52 && near(ROOTS[0], x, y, a)))) {
      const n = g === 1 && a < 0.16 ? PODS.findIndex(p => Math.abs(y - p[0]) < 0.15 && Math.abs(x - p[1]) < 0.26 && a > 0.015) : -1, K = ENG_77W.k; fin++;
      if (n >= 0) { const Y = POD_Y[n], T = TAIL_77W; put(i, x - PODS[n][1] - K * (T.le(Y) + T.tab.share * (T.te(Y) - T.le(Y))), (y - PODS[n][0]) * 0.65 + K * Y, Math.sign(z) * (0.05 + 1.1 * (a - 0.02))); } else put(i, ...finAt(x, y), z);
    } else if (has[0] && a < 0.52 && y > 3) { const j = FOOT.findIndex(p => near(p, x, y, a)), q = FOOT[j]; if (q) { fin++; put(i, -q[3] * ENG_77W.k, q[4] * ENG_77W.k, Math.sign(z) * q[5]); if (nrm && nrm[i * 3 + 1] > 0.9) nrm.set([[0.30, 0.25, 0.92], [0.02, 0, 1], [0.30, 0.25, 0.92], [0.45, 0.55, 0.70]][j].map((v, k) => (k === 2 ? v * Math.sign(z) : v)), i * 3); } }   // (the ramp looked up; what is left of it looks to the side like the fin above)
    else if (has[1] && g === 0 && (a > 3 || ROOTS.some((p, j) => j && near(p, x, y, a)))) { stab++; put(i, ...stabAt(x, y, z)); }
  }
  return { fin, stab, right: fin > 0 || finRight(pos, zone, nv, L), top: TAIL_77W.top * Q.k + (Q.dy ? 0.027 : 0) * f };
}

// the 777-200 model (known here by its length): the trailing edge of its wing root ends 0.3 m behind the aft plug, where the skin of the fuselage reaches to R - 0.10
const ROOT_AFT = { L: 64.4303 };
// The main legs of the 737-800 model (known by its length L) go up with the oleos (gearUp), which pushed the end of the side brace through the skin of the wing root and the head of the leg into the
// slot ahead of the flap. Nothing of them comes higher than this: 2.4 cm under the skin; in the thin rear end of the wing, between its lower side and the floor of the slot [heights of the model]
const LEGS_737 = { L: 39.420654, leg: -1.264, brace: -1.15 };
// The files of the 777-300ER and the 777-200 count pieces of the wing as gear: the inboard slat, and the spoiler panels. Lifted with the oleos they stood 0.18 to 0.27 m above the wing. (The panels of the -300ER are put
// back by rig.js buildRig, which needs them where gearUp puts them.) Raw coordinates, z from the centreline
const onWing777 = (L, x, y, z) => (Math.abs(L - 74.3687) < 0.01 ? z > 3.9 && x > -32 : Math.abs(L - 64.4303) < 0.01 && (z > 3.9 && x > -27 || z > 6.5 || z > 3.2 && y > -1.3 && x < -32));
/** what is left to do of the fit's fin height (st.fin) for a fin that has its true height: nothing (null); but the 777-9's stands 1 m higher than that of the others and gets the difference */
const taller = (Fn) => { const k = Fn ? Fn.k / 1.0567 : 1; return k > 1.05 ? { ...Fn, k } : null; };
/** a point of the drawn 777-300ER [x, y, z] on the shorter and longer types made of the same model (st: their stretch with its two plugs): the wing goes with the one ahead of it, the tail with both, as in applyStretch */
export function plugged77w([x, y, z], st) {
  const F = st && taller(st.fin); if (F && x < F.xF && y > F.yF) y = F.yF + (y - F.yF) * F.k;
  return st && st.cut1 != null ? [x + plugShift(x, st.cut1, st.d1) + (Math.abs(z) > 3.97 && x > -59.5 ? 0 : plugShift(x, st.cut2, st.d2, st.bl2 || 0)), y, z] : [x, y, z];
}
/** nrm (if given): the normals, for the few corners that look another way afterwards */
export function applyStretch(pos, zone, nv, st, dims, nrm = null) {
  if (zone && Math.abs(dims.L - ENG_77W.L) < 0.01) nacelle77w(pos, zone, nv);
  const tail = zone && tail77w(pos, zone, nv, dims.L, nrm), W = st.wing, Fn = tail && tail.right ? taller(st.fin) : st.fin, legs737 = Math.abs(dims.L - LEGS_737.L) < 0.01, L0 = dims.L; if (tail && tail.right) dims.H = tail.top;
  if (st.tipCut) {                    // fold the model's own tip device onto the wing tip (a procedural one replaces it)
    const { z0, y0, zTo, yTo } = st.tipCut;
    for (let i = 0; i < nv; i++) { const z = pos[i * 3 + 2]; if (Math.abs(z) > z0 && pos[i * 3 + 1] > y0) { pos[i * 3 + 1] = yTo; pos[i * 3 + 2] = Math.sign(z) * Math.min(Math.abs(z), zTo); } }
  }
  if (st.tipFold) {                  // plain tip: the model's winglet folded onto the wing's own tip section (no device)
    const { z0, zTo, x: kx, lo, up } = st.tipFold, n = kx.length;
    const at = (tab, x) => { if (x <= kx[0]) return tab[0]; if (x >= kx[n - 1]) return tab[n - 1]; let k = 0; while (k < n - 2 && x > kx[k + 1]) k++; return tab[k] + (tab[k + 1] - tab[k]) * (x - kx[k]) / (kx[k + 1] - kx[k]); };
    for (let i = 0; i < nv; i++) { const z = pos[i * 3 + 2]; if (Math.abs(z) <= z0) continue;
      const x = Math.min(Math.max(pos[i * 3], kx[0]), kx[n - 1]); pos[i * 3] = x;
      pos[i * 3 + 1] = Math.min(Math.max(pos[i * 3 + 1], at(lo, x)), at(up, x)); pos[i * 3 + 2] = Math.sign(z) * zTo; }
  }
  if (st.tipScale) {                 // wing-tip device height (737NG blended winglet, js/aircraft/fit.js TIP_H): scaled vertically about y0
    const { z0, y0, k, xMin } = st.tipScale;
    for (let i = 0; i < nv; i++) { const y = pos[i * 3 + 1]; if (pos[i * 3] >= xMin && Math.abs(pos[i * 3 + 2]) > z0 && y > y0 && !(zone && ZONE_NOFIN.has(zone[i]))) pos[i * 3 + 1] = y0 + (y - y0) * k; }
  }
  if (st.engScale && zone) {          // nacelles (zone 2) scaled radially about their own axis, lowest (or top) line kept, then raised by dy
    const k = st.engScale.k, top = st.engScale.keep === 'top', dy = st.engScale.dy || 0;
    for (const sg of [-1, 1]) {
      let y0 = 1e9, y1 = -1e9, zs = 0, n = 0;
      for (let i = 0; i < nv; i++) if (zone[i] === 2 && Math.sign(pos[i * 3 + 2]) === sg) { const y = pos[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; zs += pos[i * 3 + 2]; n++; }
      if (!n) continue; const yc = (y0 + y1) / 2, zc = zs / n, lift = (k - 1) * (yc - (top ? y1 : y0)) + dy;
      for (let i = 0; i < nv; i++) if (zone[i] === 2 && Math.sign(pos[i * 3 + 2]) === sg) { pos[i * 3 + 1] = yc + (pos[i * 3 + 1] - yc) * k + lift; pos[i * 3 + 2] = zc + (pos[i * 3 + 2] - zc) * k; }
    }
  }
  if (W) {
    const { z0, z1, dz, xMin } = W; const sc = dz / (z1 - z0);
    for (let i = 0; i < nv; i++) {
      if (pos[i * 3] < xMin) continue;
      const z = pos[i * 3 + 2], az = Math.abs(z); if (az <= z0) continue;
      pos[i * 3 + 2] = z + Math.sign(z) * (az >= z1 ? dz : (az - z0) * sc);
    }
    dims.span += 2 * dz;
  }
  if (st.tipShear) {                 // winglet cant (js/aircraft/fit.js WINGLET): outboard of z0 and above y0, |z| grows by k per unit height
    const { z0, y0, yt, k, xMin } = st.tipShear; const e = st.tipShear.p ?? 1;   // e: 2 = the cant grows from 0 at y0 (no kink at the blend)
    for (let i = 0; i < nv; i++) { if (pos[i * 3] < xMin) continue; const z = pos[i * 3 + 2], y = pos[i * 3 + 1]; if (Math.abs(z) > z0 && y > y0) pos[i * 3 + 2] = z + Math.sign(z) * k * (y - y0) * Math.pow((y - y0) / (yt - y0), e - 1); }
    dims.span += 2 * k * (yt - y0);
  }
  if (Fn) {
    const { yF, xF, k } = Fn, zM = Fn.zMax ?? Infinity; let top = -1e9;
    for (let i = 0; i < nv; i++) {
      const y = pos[i * 3 + 1];
      if (pos[i * 3] < xF && y > yF && Math.abs(pos[i * 3 + 2]) <= zM && !(zone && ZONE_NOFIN.has(zone[i]))) pos[i * 3 + 1] = yF + (y - yF) * k;
      if (pos[i * 3 + 1] > top) top = pos[i * 3 + 1];
    }
    dims.H = top;
  }
  if (st.wingLift) {                  // wing dihedral fit: outboard of z0 (fuselage side) the wing, pylons and nacelles rise by t per unit |z|
    const { z0, t, xMin } = st.wingLift;
    for (let i = 0; i < nv; i++) { const az = Math.abs(pos[i * 3 + 2]); if (az > z0 && pos[i * 3] >= xMin && !(zone && (zone[i] === 1 || zone[i] === 3))) pos[i * 3 + 1] += t * (az - z0); }
  }
  if (st.htLift) {                    // tailplane dihedral fit (aft of xMax)
    const { z0, t, xMax } = st.htLift;
    for (let i = 0; i < nv; i++) { const az = Math.abs(pos[i * 3 + 2]); if (az > z0 && pos[i * 3] < xMax && !(zone && zone[i] === 1)) pos[i * 3 + 1] += t * (az - z0); }
  }
  if (st.squash) {                    // vertical compression below the fuselage centre line (js/aircraft/fit.js engine clearance)
    const { y0, k } = st.squash;
    for (let i = 0; i < nv; i++) { const y = pos[i * 3 + 1]; if (y < y0) pos[i * 3 + 1] = y0 + (y - y0) * k; }
    if (dims.low != null) dims.low = y0 + (dims.low - y0) * k;
  }
  if (st.fairing) {                   // belly-fairing depth fit (js/aircraft/fit.js; FAM A330: 0.35 model m below the keel)
    const { y0, k, zMax } = st.fairing;
    for (let i = 0; i < nv; i++) { const y = pos[i * 3 + 1]; if (y < y0 && Math.abs(pos[i * 3 + 2]) <= zMax && !(zone && ZONE_NOFIN.has(zone[i]))) pos[i * 3 + 1] = y0 + (y - y0) * k; }
  }
  if (st.noseExt && zone) {          // nose-leg length change (the nose tyre moves down by e; the main gear and dims.low stay)
    const { xMin, yTop, yBot, e } = st.noseExt;
    for (let i = 0; i < nv; i++) { const y = pos[i * 3 + 1]; if (zone[i] !== 3 || pos[i * 3] <= xMin || y >= yTop) continue; pos[i * 3 + 1] = y - e * Math.min(1, (yTop - y) / (yTop - yBot)); }
  }
  if (st.gearUp) {                    // oleo compression of a model's own gear (js/aircraft/fit.js): the gear moves up
    // (dims.low follows the main tyres: before close-out round 3 it was re-measured as the lowest vertex, which with a nose
    // leg extended below the main tyres in the unpitched frame - 737 MAX - would have seated the model on its nose tyre)
    let low = 1e9;
    for (let i = 0; i < nv; i++) { const z = Math.abs(pos[i * 3 + 2]); if (zone && zone[i] === 3 && !onWing777(L0, pos[i * 3], pos[i * 3 + 1], z)) { let y = pos[i * 3 + 1] + st.gearUp; if (legs737 && z > 1.5) y = Math.min(y, z > 2.6 ? LEGS_737.leg : LEGS_737.brace); pos[i * 3 + 1] = y; } if (pos[i * 3 + 1] < low) low = pos[i * 3 + 1]; }
    dims.low = dims.low != null ? dims.low + st.gearUp : low;
  }
  if (st.cut1 != null) {
    const { cut1, cut2, d1, d2 } = st; const bl2 = st.bl2 || 0;
    const zw = st.wingOut || (Math.abs(dims.L - ROOT_AFT.L) < 0.01 ? dims.R - 0.05 : 1.25 * (dims.R || 1e9)), xw = st.wingOut ? -1e9 : -0.8 * dims.L;
    for (let i = 0; i < nv; i++) {
      const x = pos[i * 3];
      if (zone && (zone[i] === 2 || zone[i] === 7)) { pos[i * 3] = x + rigidShift(x, cut1, d1) + rigidShift(x, cut2, d2); continue; }
      if (Math.abs(pos[i * 3 + 2]) > zw && x > xw) { pos[i * 3] = x + plugShift(x, cut1, d1); continue; }      // outer wing: moves with the wing, the aft section is not cut out of it
      pos[i * 3] = x + plugShift(x, cut1, d1) + plugShift(x, cut2, d2, bl2);
    }
    dims.L += d1 + d2; dims.tailX -= d1 + d2;
  }
}
