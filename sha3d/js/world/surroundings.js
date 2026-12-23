// SHA Live 3D surroundings: buildings, trees, streets, cars and their shadows on the graphics chip (new). Plan: surroundings_plan.js, ground colours: surroundings_map.js,
// tree pictures: surroundings_tree.js, programs: js/shaders/surroundings.js. Used on medium, high and ultra only (js/live/surroundings.js).
// Everything is cut into cells (256 m inside the extent, one street block beyond it). Each picture collects the cells it sees, nearest first, into one instance
// buffer per kit; a cell is drawn in detail near the camera and as plain boxes with a ridge further out, trees one by one, then as groups, then only as colour on
// the ground. The renderer draws in two depth ranges, so every buffer exists twice (far, near).
import { gl, Mesh, texture } from '../gl.js';
import { GROUND_Y } from '../geo.js';
import { CITY_VS, CITY_FS, CITY_SH_VS, CITY_SH_FS, TREE_VS, TREE_FS, TREE_SH_VS, TREE_SH_FS, TREEN_VS, TREEN_FS, ROAD_VS, ROAD_FS, ROAD_SH_VS, CAR_VS, CAR_FS, CARL_VS, CARL_FS } from '../shaders/surroundings.js';
import { BF, KIND, blockTrees, rngOf } from './surroundings_plan.js';
import { ROAD_W } from './ground.js';

// distances (m) and amounts by tier. kit: buildings in detail; far: end of the plain ones; tree: end of the single trees; group: end of the groups; shade: end of the laid shadows; vol: trees nearer than this have a trunk, limbs and a crown of cards instead of one picture
export const SUR_TIER = {
  medium: { kit: 500, far: 6000, tree: 900, group: 2200, shade: 1800, car: 1200, dense: 0.75, tex: 64, nearRes: 4, farRes: 12.5, park: 0 },
  high: { kit: 700, far: 9000, tree: 1600, group: 3600, shade: 3200, car: 1900, dense: 0.9, tex: 96, nearRes: 2.5, farRes: 8, park: 500, vol: 60 },
  ultra: { kit: 850, far: 10000, tree: 2300, group: 4800, shade: 4500, car: 2600, dense: 1, tex: 128, nearRes: 2.5, farRes: 5, park: 800, vol: 75 },
};

const OWN = 3.6;

// ---------------------------------------------------------------------------------------------- kits: geometry in lengths of the building + metres
class Kit {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.e = []; this.i = []; }
  // corner = [share of length, height, depth] + [metres]; part as in the shader; need = least length, flat = only under a flat roof (2: only with a ridge or a crane height);
  // some = share of the buildings that have this piece, salt = which ones (0: all; -1: not for the kinds round, site and block, which are always drawn with their own kit), u = metres along a round wall
  quad(P, O, N, part, o = {}) {
    const b = this.p.length / 3, R = o.ridge || [0, 0, 0, 0], q = (k) => [P[k][0] * 40 + O[k][0], P[k][1] * 20 + O[k][1] + R[k] * 3, P[k][2] * 12 + O[k][2]], a = q(0), c = q(1), d = q(P.length - 1), u = c.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]), x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], good = x[0] * N[0] + x[1] * N[1] + x[2] * N[2] > 0;
    for (let k = 0; k < P.length; k++) { this.p.push(...P[k]); this.n.push(...N); this.uv.push(R[k], o.u ? o.u[k] : 0); this.c.push(o.need || 0, +o.flat || 0, o.some || 0, o.salt || 0); this.e.push(...O[k], part); }
    for (let k = 1; k + 1 < P.length; k++) good ? this.i.push(b, b + k, b + k + 1) : this.i.push(b, b + k + 1, b + k);
  }
  /** a box between the corners a and b, each [share x, y, z, metres x, y, z]; top: part of its lid (null: none), faces: which walls */
  box(a, b, part, top, o = {}) {
    const v = (i, j, k) => [[i ? b[0] : a[0], j ? b[1] : a[1], k ? b[2] : a[2]], [i ? b[3] : a[3], j ? b[4] : a[4], k ? b[5] : a[5]]], f = (l, N, pt) => { const V = l.map(c => v(...c)); this.quad(V.map(q => q[0]), V.map(q => q[1]), N, pt, o); }, F = o.faces || 'snew';
    if (F.includes('s')) f([[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [0, 0, 1], part); if (F.includes('n')) f([[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], [0, 0, -1], part); if (F.includes('e')) f([[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [1, 0, 0], part); if (F.includes('w')) f([[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [-1, 0, 0], part);
    if (top !== null && top !== undefined) f([[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [0, 1, 0], top);
  }
  /** walls and a roof with a ridge along the length (the ridge is 0 m high under a flat roof) */
  body(over = 0, roofPart = 2, o = {}) {
    this.box([-.5, 0, -.5, 0, -0.5, 0], [.5, 1, .5, 0, 0, 0], 0, null, o);
    for (const s of [1, -1]) this.quad([[-.5, 1, .5 * s], [.5, 1, .5 * s], [.5, 1, 0], [-.5, 1, 0]], [[-over, -0.05, over * s], [over, -0.05, over * s], [over, 0, 0], [-over, 0, 0]], [0, 1, s], roofPart, { ...o, ridge: [0, 0, 1, 1] });
    for (const s of [1, -1]) this.quad([[.5 * s, 1, .5], [.5 * s, 1, -.5], [.5 * s, 1, 0]], [[0, 0, 0], [0, 0, 0], [0, 0, 0]], [s, 0, 0], 5, { ...o, ridge: [0, 0, 1] });
  }
  /** a rim round a flat roof, h metres high */
  rim(h = 0.9) { const t = 0.3, o = { flat: 1 }; for (const [a, b] of [[[-.5, 1, .5, 0, 0, -t], [.5, 1, .5, 0, h, 0]], [[-.5, 1, -.5, 0, 0, 0], [.5, 1, -.5, 0, h, t]], [[-.5, 1, -.5, 0, 0, 0], [-.5, 1, .5, t, h, 0]], [[.5, 1, -.5, -t, 0, 0], [.5, 1, .5, 0, h, 0]]]) this.box(a, b, 5, 5, o); }
  /** big letters standing on the edge of the roof (part 7 in the shader) */
  sign(x, z, w, h, o = {}) { const e = z < 0 ? -1 : 1; this.quad([[x, 1, z], [x, 1, z], [x, 1, z], [x, 1, z]], [[-w / 2 * e, 1.3, -0.5 * e], [w / 2 * e, 1.3, -0.5 * e], [w / 2 * e, 1.3 + h, -0.5 * e], [-w / 2 * e, 1.3 + h, -0.5 * e]], [0, 0, e], 7, { ...o, u: [0, w / h, 100 + w / h, 100] }); }
  /** something of w x d metres and h metres high on the roof at the share (x, z) */
  put(x, z, w, h, d, part, top, o = {}) { this.box([x, 1, z, -w / 2, o.y || 0, -d / 2], [x, 1, z, w / 2, (o.y || 0) + h, d / 2], part, top, o); }
  /** a round body: rings of [share of the radius, share of the height, metres, share of the ridge height], n sides */
  round(rings, n, part, o = {}) {
    for (let i = 0; i < n; i++) { const a = [i, i + 1].map(k => k / n * 2 * Math.PI), c = a.map(Math.cos), s = a.map(Math.sin), m = (a[0] + a[1]) / 2; for (let r = 0; r + 1 < rings.length; r++) { const [r0, h0, y0, q0] = rings[r], [r1, h1, y1, q1] = rings[r + 1], up = r1 < r0 ? 1 : 0; this.quad([[c[0] * r0 / 2, h0, s[0] * r0 / 2], [c[1] * r0 / 2, h0, s[1] * r0 / 2], [c[1] * r1 / 2, h1, s[1] * r1 / 2], [c[0] * r1 / 2, h1, s[0] * r1 / 2]], [[0, y0, 0], [0, y0, 0], [0, y1, 0], [0, y1, 0]], [Math.cos(m) * (up ? 0.35 : 1), up, Math.sin(m) * (up ? 0.35 : 1)], up ? (o.roof ?? 1) : part, { ...o, ridge: [q0, q0, q1, q1], u: [i / n, (i + 1) / n, (i + 1) / n, i / n] }); } }
  }
  /** a tower crane whose foot stands at the share (x, z): everything else in metres round its mast, turned by the seed of the building (part 8 in the shader) */
  crane(x, z) {
    const o = { flat: 2 }, q = (a, b, r) => this.box([x, a[1], z, a[0], a[3], a[2]], [x, b[1], z, b[0], b[3], b[2]], 8, 8, { ...o, ridge: r }), m = 0.62;
    this.box([x, 0, z, -m, 0, -m], [x, 1, z, m, 0, m], 8, null, { ...o, ridge: [0, 0, 1, 1] });                             // the mast, up to the height of the jib
    q([-1.1, 1, -1.1, -0.8], [1.1, 1, 1.1, 1.0], [1, 1, 1, 1]); q([0.6, 1, -1.9, -1.4], [2.4, 1, -0.7, 0.8], [1, 1, 1, 1]);                 // slewing ring, cab
    q([1, 1, -0.45, 0.7], [47, 1, 0.45, 1.5], [1, 1, 1, 1]); q([-14, 1, -0.55, 0.7], [-1, 1, 0.55, 1.4], [1, 1, 1, 1]); q([-14, 1, -0.9, -1.4], [-10.5, 1, 0.9, 0.9], [1, 1, 1, 1]);   // jib, counter jib, ballast
    q([-0.35, 1, -0.35, 1], [0.35, 1, 0.35, 7.5], [1, 1, 1, 1]); q([31, 1, -0.07, -16], [31.14, 1, 0.07, 0.7], [1, 1, 1, 1]);                 // the head and the rope
    for (const [a, h] of [[30, 1.6], [-12, 1.5]]) for (const s of [0.14]) this.quad([[x, 1, z], [x, 1, z], [x, 1, z], [x, 1, z]], [[0, 7.4, 0], [a, h, 0], [a, h + s * 1.6, 0], [0, 7.4 + s * 1.6, 0]], [0, 0, 1], 8, { ...o, ridge: [1, 1, 1, 1] });   // the ties
  }
}
export function kits() {
  const K = {}; let k = K.far = new Kit(); k.body(0.4, 2, { some: -1 }); k = K.all = new Kit(); k.body(0.4);      // far: without the round, site and block ones (they keep their own kit up to OWN x the distance of the detail); all: everything as boxes
  k = K[KIND.slab] = new Kit(); k.body(0.6); k.rim(); const F = { flat: 1 };
  for (const [i, x] of [-.33, 0.02, .34].entries()) { const o = { ...F, need: x ? 34 : 0 }; k.box([x, 1, -.5, -2.6, 0, 1.2], [x, 1, -.5, 2.6, 2.9, 5.6], 3, 1, { ...o, some: i === 1 ? 0 : 0.72, salt: 1 }); k.box([x, 1, -.5, 3.4, 0, 2.2], [x, 1, -.5, 5.6, 1.7, 4.2], 4, 4, { ...o, some: 0.6, salt: 2 + i });
    k.box([x, 1, .12, -6.4, 0, -1.5], [x, 1, .12, -3.2, 1.3, 1.1], 11, 11, { ...o, some: 0.5, salt: 5 + i }); k.box([x, 1, -.5, -1.4, 2.9, 1.8], [x, 1, -.5, 1.0, 4.7, 4.0], 12, 12, { ...o, some: 0.45, salt: 8 + i }); }           // solar heaters, a water tank on the stair house
  k.put(.17, -.05, 7, 2.5, 4.2, 14, 14, { ...F, some: 0.22, salt: 11, need: 30 }); k.put(-.16, .1, 9, 0.5, 5, 15, 15, { ...F, some: 0.2, salt: 12, need: 40 }); k.box([-.5, 1, -.5, 0, 0, 0], [-.5, 1, .5, 9.5, 3, 0], 0, 1, { ...F, some: 0.16, salt: 13, need: 38 });   // a shed of sheet metal, a roof garden, one more floor at one end
  for (let i = 0; i < 9; i++) k.box([-.5, 0, .5, 3.5 + 7 * i + 0.14, 2.75, 0], [-.5, 1, .5, 3.5 + 7 * i + 3.36, -0.5, 1.25], 6, 5, { need: 3.5 + 7 * i + 3.8, faces: 'sew' });                                 // balconies stand out 1.25 m, in line with the shader's
  k = K[KIND.tower] = new Kit(); k.box([-.5, 0, -.30, 0, -0.5, 0], [.5, 1, .34, 0, 0, 0], 0, 1); k.box([-.30, 0, -.5, 0, -0.5, 0], [.30, 1, -.30, 0, 0, 0], 0, 1, { faces: 'new' }); k.box([-.34, 0, .34, 0, -0.5, 0], [-.06, 1, .5, 0, 0, 0], 0, 1, { faces: 'sew' }); k.box([.06, 0, .34, 0, -0.5, 0], [.34, 1, .5, 0, 0, 0], 0, 1, { faces: 'sew' }); k.box([-.24, 1, -.24, 0, 0, 0], [.24, 1, .16, 0, 4.4, 0], 3, 1); k.box([-.10, 1, -.12, 0, 4.4, 0], [.10, 1, .06, 0, 6.6, 0], 4, 4, { some: 0.7, salt: 1 }); k.box([-.5, 1, -.30, 0, 0, 0], [.5, 1, .34, 0, 0.9, 0], 5, null);
  k.box([-.16, 1, -.26, 0, 4.4, 0], [.16, 1, .18, 0, 10.5, 0], 5, 5, { some: 0.28, salt: 2 }); for (const s of [-1, 1]) k.box([.30 * s, 1, -.2, -2, 0, -2], [.30 * s, 1, -.2, 2, 2.4, 2], 12, 12, { some: 0.5, salt: 3 + s }); k.box([-.5, 0, .34, -4, 0, 0], [.5, 0, .5, 4, 5.4, 6], 0, 1, { some: 0.35, salt: 5 }); k.box([-.03, 1, -.03, 0, 6.6, 0], [-.03, 1, -.03, 0.35, 15, 0.35], 4, 4, { some: 0.25, salt: 6 });
  k = K[KIND.hall] = new Kit(); k.body(0.5); k.box([-.44, 1, 0, 0, 0, -1.3], [.44, 1, 0, 0, 0, 1.3], 4, 4, { ridge: [1, 1, 1, 1] }); for (const x of [-.3, 0, .3]) k.box([x, 1, .22, -1.1, 0, -1.1], [x, 1, .22, 1.1, 2.6, 1.1], 4, 4, { some: 0.6, salt: 1 });
  k.box([.5, 0, -.3, 0, 0, 0], [.5, 0, .3, 7, 4.2, 0], 14, 14, { some: 0.4, salt: 2 }); k.box([-.44, .52, .5, 0, 0, 0], [.30, .52, .5, 0, 0.3, 4], 5, 5, { some: 0.5, salt: 3 }); k.sign(0, .5, 15, 2.2, { some: 0.3, salt: 4 });
  k = K[KIND.office] = new Kit(); k.box([-.5, 0, -.5, 0, -0.5, 0], [.5, 1, .5, 0, 0, 0], 0, 1); k.rim(1.3); k.box([-.26, 1, -.24, 0, 0, 0], [.22, 1, .24, 0, 4.2, 0], 4, 1); k.box([.28, 1, -.2, 0, 0, 0], [.40, 1, .2, 0, 2.0, 0], 4, 4); k.box([-.5, 0, -.5, -6, 0, -2], [.5, 0, .5, 4, 8.6, 7], 0, 1, { need: 30, some: 0.55, salt: 1 });
  for (const [i, x] of [-.38, -.30, .34, .43].entries()) k.put(x, .3 - .5 * (i & 1), 2.6, 1.7, 2.6, 12, 4, { some: 0.6, salt: 2 + i }); k.box([-.40, 1, -.36, 0, 0, 0], [.40, 1, .36, 0, 7.6, 0], 0, 1, { some: 0.25, salt: 7 }); k.sign(0, .5, 17, 2.7, { some: 0.42, salt: 8 }); k.sign(0, -.5, 17, 2.7, { some: 0.2, salt: 9 });
  k = K[KIND.low] = new Kit(); k.body(0.4); k.rim(0.7); k.box([.12, 1, -.25, -1.5, 0, -1.5], [.12, 1, -.25, 1.5, 2.4, 1.5], 3, 1, F); k.box([-.28, 1, .1, -0.9, 0, -0.9], [-.28, 1, .1, 0.9, 1.3, 0.9], 4, 4, F); k.box([-.5, 0, .5, 0.3, 3.35, 0], [.5, 0, .5, -0.3, 3.55, 1.3], 5, 5);
  k.put(.3, .16, 4.6, 2.3, 3.4, 14, 14, { ...F, some: 0.4, salt: 1 }); k.put(-.36, -.2, 1.7, 1.9, 1.7, 12, 12, { ...F, some: 0.5, salt: 2 }); k.put(-.08, .22, 3.4, 1.2, 1.9, 11, 11, { ...F, some: 0.4, salt: 3 }); k.box([.5, 0, -.5, 0, 0, 1], [.5, 0, .5, 4.2, 3.2, -1], 0, 14, { some: 0.35, salt: 4 }); k.sign(0, .5, 8.5, 1.5, { ...F, some: 0.3, salt: 5 });
  // round towers and round halls (a dome where the building has a ridge height), a low block at the foot of some
  k = K[KIND.round] = new Kit(); k.round([[1, 0, -0.5, 0], [1, 1, 0, 0]], 22, 0); k.round([[1, 1, 0, 0], [0.93, 1, 0.7, 0.36], [0.72, 1, 0.7, 0.72], [0.38, 1, 0.7, 0.95], [0.001, 1, 0.7, 1]], 22, 1, { roof: 16 }); k.round([[1.02, 1, -0.4, 0], [1.02, 1, 1.0, 0], [0.99, 1, 1.0, 0]], 22, 5, { flat: 1, roof: 5 }); k.round([[0.52, 1, 0, 0], [0.52, 1, 4.2, 0], [0.001, 1, 4.2, 0]], 14, 4, { flat: 1 }); k.box([-.62, 0, -.2, -8, 0, 0], [.62, 0, .66, 8, 7.8, 0], 0, 1, { flat: 1 }); k.put(.02, 0, 0.5, 9, 0.5, 4, 4, { ...F, y: 4.2, some: 0.5, salt: 3 });
  // a building site: the bare frame behind its nets, steps of the top floors, rods, a hoarding of blue sheets round it, the crane
  k = K[KIND.site] = new Kit(); k.box([-.5, 0, -.5, 0, -0.5, 0], [.5, 1, .5, 0, 0, 0], 9, 10); k.box([-.5, 1, -.5, 1, 0, 1], [.1, 1, .5, 0, 3.0, -1], 9, 10); k.box([-.36, 1, -.3, 0, 3, 0], [-.05, 1, .3, 0, 5.6, 0], 10, 10); for (const [x, z] of [[.3, .3], [.42, -.2], [.18, -.38], [.25, .02]]) k.put(x, z, 1.3, 2.6, 1.3, 10, 10); for (const [a, b] of [[[-.5, 0, -.5, -9, 0, -9.2], [.5, 0, -.5, 9, 2.5, -9]], [[-.5, 0, .5, -9, 0, 9], [.5, 0, .5, 9, 2.5, 9.2]], [[-.5, 0, -.5, -9.2, 0, -9], [-.5, 0, .5, -9, 2.5, 9]], [[.5, 0, -.5, 9, 0, -9], [.5, 0, .5, 9.2, 2.5, 9]]]) k.box(a, b, 14, null); k.crane(.5, .5);
  // a wide block with a tower on it (hotel, shops, offices)
  k = K[KIND.block] = new Kit(); k.box([-.5, 0, -.5, 0, -0.5, 0], [.5, 0, .5, 0, 13.5, 0], 0, 1); k.box([-.5, 0, -.5, 0, 13.5, 0], [.5, 0, .5, 0, 14.5, 0], 5, null); k.box([-.40, 0, -.44, 0, 13.4, 0], [.14, 1, .14, 0, 0, 0], 0, 1); k.box([-.40, 1, -.44, 0, 0, 0], [.14, 1, .14, 0, 1.2, 0], 5, null); k.box([-.30, 1, -.34, 0, 0, 0], [.04, 1, .04, 0, 4.6, 0], 4, 1); for (const [i, [x, z]] of [[.25, .3], [.36, .1], [.30, -.3], [.42, -.36], [-.2, .36]].entries()) k.box([x, 0, z, -2.2, 13.5, -1.6], [x, 0, z, 2.2, 15.6, 1.6], 12, 4, { some: 0.75, salt: i }); k.box([-.34, 0, .24, 0, 13.5, 0], [.02, 0, .46, 0, 14.0, 0], 15, 15, { some: 0.6, salt: 6 }); k.sign(-.13, .14, 15, 3, { some: 0.7, salt: 7 });
  return K;
}

/** a tree near the camera: 74 leaf cards in the room of the crown and a stem with five limbs, as shares of the tree (js/shaders/surroundings.js TREEN_VS) */
export function nearTree() {
  const R = rngOf(77), p = [], n = [], uv = [], i = []; for (let k = 0; k < 74; k++) { const b = p.length / 3, u = (k + 0.5) / 74, a = (k * 0.381966) % 1, q = k % 4 === 3 ? 0.30 + 0.3 * R() : 0.72 + 0.24 * R(), s = 0.115 + 0.055 * R(), id = R(); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(x, y, 0); n.push(Math.min(0.98, u * 0.94 + 0.03), a, q); uv.push(s, id); } i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const stem = (from, to, way) => { const b = p.length / 3; for (let k = 0; k <= 7; k++) for (const y of [0, 1]) { p.push(k / 7, y, 0); n.push(from, to, way); uv.push(-1, 0); } for (let k = 0; k < 7; k++) { const q = b + 2 * k; i.push(q, q + 1, q + 3, q, q + 3, q + 2); } }; stem(-0.02, 0.62, 0); for (let k = 0; k < 5; k++) stem(0.20 + 0.055 * k, 0.46 + 0.08 * k, 0.05 + 0.19 * k); return { p, n, uv, i };
}
const F32 = (a) => (a instanceof Float32Array ? a : new Float32Array(a));
const attr = (loc, data, size, div = 0) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, F32(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); if (div) gl.vertexAttribDivisor(loc, div); return b; };
/** geometry with two instance buffers (0: far range, 1: near range), `per` numbers an instance in vec4s from location 5 on */
class Many {
  constructor(g, per) {
    this.per = per; this.n = [0, 0]; this.count = g.i ? g.i.length : g.count; this.idx = !!g.i; const B = g.p ? { p: attr0(g.p), n: g.n && attr0(g.n), uv: g.uv && attr0(g.uv), c: g.c && attr0(g.c), e: g.e && attr0(g.e) } : {}, ib = g.i && gl.createBuffer(); if (ib) { gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.i), gl.STATIC_DRAW); }
    this.vao = [0, 1].map(k => { const v = gl.createVertexArray(); gl.bindVertexArray(v); const at = (loc, b, s) => { if (!b) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, s, gl.FLOAT, false, 0, 0); }; at(0, B.p, g.dim || 3); at(1, B.n, 3); at(2, B.uv, 2); at(3, B.c, 4); at(4, B.e, 4); if (ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      const b = gl.createBuffer(); (this.buf ||= [])[k] = b; gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < per / 4; i++) { gl.enableVertexAttribArray(5 + i); gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, per * 4, i * 16); gl.vertexAttribDivisor(5 + i, 1); } return v; });
    gl.bindVertexArray(null);
  }
  put(k, data, n) { this.n[k] = n; if (!n) return; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf[k]); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * this.per), gl.DYNAMIC_DRAW); }
  draw(k) { if (!this.n[k]) return; gl.bindVertexArray(this.vao[k]); if (this.idx) gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, this.n[k]); else gl.drawArraysInstanced(gl.TRIANGLES, 0, this.count, this.n[k]); }
}
const attr0 = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, F32(d), gl.STATIC_DRAW); return b; };
/** a growing list of instances */
class Heap { constructor(per) { this.per = per; this.a = new Float32Array(per * 1024); this.n = 0; } add(src, i0, i1) { const c = i1 - i0; if (c <= 0) return; const need = (this.n + c) * this.per; if (need > this.a.length) { const b = new Float32Array(Math.max(need, this.a.length * 2)); b.set(this.a.subarray(0, this.n * this.per)); this.a = b; } this.a.set(src.subarray(i0 * this.per, i1 * this.per), this.n * this.per); this.n += c; } clear() { this.n = 0; } }

/** cells of the near buildings and trees (256 m), then one per far block. The building list is sorted by cell. -> {cells, B} */
export function makeCells(near, far, tier) {
  const S = 256, cells = [], map = new Map(), at = (x, z) => { const k = Math.floor(x / S) * 4096 + Math.floor(z / S); let c = map.get(k); if (!c) { const i = Math.floor(x / S), j = Math.floor(z / S); c = { x0: i * S, z0: j * S, x1: i * S + S, z1: j * S + S, list: [], tr: [], h: 12 }; map.set(k, c); cells.push(c); } return c; };
  for (let i = 0; i < near.n; i++) at(near.b[i * BF], near.b[i * BF + 1]).list.push(i); const T = near.trees; for (let i = 0; i < T.n; i++) if (tier.dense >= 1 || rngOf(i * 7919)() < tier.dense) at(T.x[i], T.z[i]).tr.push(i);
  const B = new Float32Array((near.n + (far ? far.n : 0)) * BF); let n = 0; for (const c of cells) { c.b0 = n; for (const i of c.list) { B.set(near.b.subarray(i * BF, i * BF + BF), n * BF); c.h = Math.max(c.h, near.b[i * BF + 6] + Math.max(5, near.b[i * BF + 7] + 8)); if (near.b[i * BF + 8] % 8 > 4) (c.own ||= []).push(n); n++; } c.b1 = n; const t = new Float32Array(c.tr.length * 4); c.tr.forEach((i, k) => { t[k * 4] = T.x[i]; t[k * 4 + 1] = T.z[i]; t[k * 4 + 2] = T.h[i]; t[k * 4 + 3] = rngOf(i * 104729 + 3)() * 0.999 + 2 * T.wood[i]; }); c.trees = t; c.list = c.tr = null; c.grow = 30; }
  if (far) { B.set(far.b, n * BF); for (const u of far.blocks) { let h = 12, own = null; for (let i = u.b0; i < u.b1; i++) { h = Math.max(h, far.b[i * BF + 6] + Math.max(5, far.b[i * BF + 7] + 8)); if (far.b[i * BF + 8] % 8 > 4) (own ||= []).push(n + i); } cells.push({ own, x0: u.bb[0], z0: u.bb[1], x1: u.bb[2], z1: u.bb[3], b0: n + u.b0, b1: n + u.b1, h, u, grow: 12 }); } }
  for (const c of cells) { c.cx = (c.x0 + c.x1) / 2; c.cz = (c.z0 + c.z1) / 2; c.r = Math.hypot(c.x1 - c.x0, c.z1 - c.z0) / 2; } return { cells, B };
}
/** groups of trees for a distance: the trees of each 21 m square as one picture (x, z, height, seed) */
function groupsOf(t) { const S = 21, m = new Map(); for (let i = 0; i < t.length; i += 4) { const k = Math.floor(t[i] / S) * 65536 + Math.floor(t[i + 1] / S); let g = m.get(k); if (!g) m.set(k, g = [0, 0, 0, 0, t[i + 3]]); g[0] += t[i]; g[1] += t[i + 1]; g[2] = Math.max(g[2], t[i + 2]); g[3]++; } const o = []; for (const g of m.values()) if (g[3] > 1) o.push(g[0] / g[3], g[1] / g[3], g[2] * (g[3] > 3 ? 0.98 : 0.80), g[4]); return new Float32Array(o); }
/** In fast time a car goes further between two exposures than it is long: one saw it several times over, faint, as the walkers before (js/world/gse_turn.js LAPSE). Such a car is left out, as a long
 *  exposure loses it; what stands stays. q = its step since the last picture in lengths of the car -> 1 .. 0 */
export const steady = (q) => { const t = Math.min(1, Math.max(0, (q - 0.9) / 0.7)); return 1 - t * t * (3 - 2 * t); };
/** cars parked along the cool side of the houses: x, z, direction, paint */
const PAINT = [[0.62, 0.62, 0.61], [0.62, 0.62, 0.61], [0.60, 0.60, 0.60], [0.022, 0.022, 0.024], [0.03, 0.03, 0.032], [0.16, 0.165, 0.17], [0.34, 0.345, 0.35], [0.10, 0.105, 0.115], [0.22, 0.03, 0.025], [0.035, 0.06, 0.16], [0.21, 0.17, 0.12]];
function parked(B, c) { const o = []; for (let i = c.b0; i < c.b1; i++) { const q = i * BF, k = B[q + 8] % 8; if (k === KIND.hall && B[q + 4] < 40 || k === KIND.site) continue; const R = rngOf(i * 31 + 5), w = B[q + 4], d = B[q + 5], cs = B[q + 2], sn = B[q + 3]; for (let a = -w / 2 + 3; a < w / 2 - 3; a += 5.9) { if (R() < 0.45) continue; const z = -d / 2 - 3.2, p = PAINT[Math.floor(R() * PAINT.length)], s = R() < 0.5 ? 1 : -1; o.push(B[q] + a * cs - z * sn, GROUND_Y, B[q + 1] + a * sn + z * cs, 4.3 + 0.6 * R(), cs * s, sn * s, 1.42 + 0.3 * R() * R(), 1.8, p[0], p[1], p[2], 0, 0, 0, 0, 0); } } return new Float32Array(o); }

export class Surroundings {
  constructor(R, tier) { this.R = R; this.T = tier; this.G = GROUND_Y; this.on = true; this.stats = {}; this.last = [null, null]; this.ready = false; this.lamps = { on: 0 };
    R.addProgram('city', CITY_VS, CITY_FS); R.addProgram('cityP', CITY_VS, CITY_FS, { CITY_POLY: 1 }); R.addProgram('citySh', CITY_SH_VS, CITY_SH_FS); R.addProgram('cityPSh', CITY_SH_VS, CITY_SH_FS, { CITY_POLY: 1 });
    R.addProgram('tree', TREE_VS, TREE_FS); if (tier.vol) R.addProgram('treeN', TREEN_VS, TREEN_FS); R.addProgram('treeSh', TREE_SH_VS, TREE_SH_FS); R.addProgram('road', ROAD_VS, ROAD_FS); R.addProgram('roadSh', ROAD_SH_VS, CITY_SH_FS); R.addProgram('car', CAR_VS, CAR_FS); R.addProgram('carL', CARL_VS, CARL_FS); }
  /** which depth range the renderer is drawing (js/renderer.js render(): curRange is set for the blended items, the range before the solid ones) */
  range(blend) { const far = !!(this.R.curRange && this.R.curRange[0] > 0); return (blend ? far : !far) ? 0 : 1; }
  build(near, far) {
    const { cells, B } = makeCells(near, far, this.T); this.cells = cells; this.B = B; this.far = far; const K = kits(); this.kit = {}; for (const k in K) this.kit[k] = new Many(K[k], BF); this.shadow = new Many(K.all, BF);
    const q = { p: [-1, -1, 1, -1, 1, 1, -1, 1], dim: 2, i: [0, 1, 2, 0, 2, 3] }; this.tree = new Many(q, 4); this.group = new Many(q, 4); this.treeSh = new Many(q, 4); this.near = this.T.vol ? new Many(nearTree(), 4) : null; this.heap = { tree: new Heap(4), vol: new Heap(4), group: new Heap(4), treeSh: new Heap(4), shadow: new Heap(BF), car: new Heap(BF) }; for (const k in K) this.heap[k] = new Heap(BF);
    const c = new Kit(); c.box([-.5, 0, -.5, 0, 0.18, 0], [.5, 1, .5, 0, 0, 0], 0, 0); c.box([-.32, 0.6, -.44, 0, 0, 0], [.24, 1, .44, 0, 0, 0], 1, 0); c.e = c.e.map((v, i) => (i % 4 === 0 ? c.e[i + 3] : v)); this.car = new Many(c, BF); this.carL = new Many({ count: 24 }, BF); this.carL.buf.forEach((b, k) => gl.deleteBuffer(b));
    for (const k of [0, 1]) { gl.bindVertexArray(this.carL.vao[k]); gl.bindBuffer(gl.ARRAY_BUFFER, this.car.buf[k]); for (let i = 0; i < 4; i++) gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, 64, i * 16); } gl.bindVertexArray(null);
  }
  /** the cells this camera sees in depth range k, sorted into the buffers. Called by the first draw of each range */
  gather(k) {
    const R = this.R, C = R.curCam, L = R.light.sunDir, T = this.T, z = 1.6 / Math.max(0.05, 2 * Math.tan(C.fov / 2)); if (!C) return;
    // (a long lens looks further: the distances of the levels grow with it, up to 3 times)
    const zoom = Math.min(3, Math.max(1, Math.sqrt(z))), zk = Math.min(5, Math.max(1, Math.sqrt(z))), z1 = T.tree * zoom, z2 = T.group * zoom; const nv = T.vol || 0; this.fades = { vol: [-1, 0, nv - 2, nv], tree: nv ? [nv - 2, nv, z1 * 0.82, z1] : [-1, 0, z1 * 0.82, z1], group: [z1 * 0.80, z1 * 0.98, z2 * 0.85, z2], shade: [-1, 0, z1 * 0.7, z1 * 0.9] };
    // (the lists stay as they are while the camera moves or turns only a little: every cell is taken a bit larger than it is)
    const Q = this.last && this.last[k], near = Q && this.rev === Q.rev && Math.hypot(C.pos[0] - Q.p[0], C.pos[1] - Q.p[1], C.pos[2] - Q.p[2]) < 6 && Math.hypot(C.dir[0] - Q.d[0], C.dir[1] - Q.d[1], C.dir[2] - Q.d[2]) < 0.012 && Math.abs(Math.log(C.fov / Q.f)) < 0.02 && C.split === Q.s && Math.hypot(L[0] - Q.l[0], L[1] - Q.l[1], L[2] - Q.l[2]) < 0.004; if (near) return; (this.last ||= [])[k] = { p: C.pos.slice(), d: C.dir.slice(), f: C.fov, s: C.split, l: L.slice(), rev: this.rev };
    const H = this.heap; for (const h in H) if (h !== 'car') H[h].clear(); const planes = R.frustumPlanes(k ? C.vpNear : C.vpFar), P = C.pos, up = Math.max(P[1] - this.G, 0), cot = Math.min(Math.hypot(L[0], L[2]) / Math.max(L[1], 0.02), 11), sx = -L[0] / Math.max(Math.hypot(L[0], L[2]), 1e-3) * cot, sz = -L[2] / Math.max(Math.hypot(L[0], L[2]), 1e-3) * cot, sun = L[1] > 0.004, V = [], bb = [0, this.G - 1, 0, 0, 0, 0];
    for (const c of this.cells) { const d = Math.max(0, Math.hypot(c.cx - P[0], c.cz - P[2], up) - c.r); if (d > T.far + 0.8 * up) continue; const g = c.grow + 7 + 0.022 * d; bb[0] = c.x0 - g; bb[2] = c.z0 - g; bb[3] = c.x1 + g; bb[5] = c.z1 + g; bb[1] = this.G - 1 - 0.022 * d; bb[4] = this.G + c.h + 0.022 * d; const see = R.boxVisible(planes, bb, P); let shade = see; if (!see && sun && d < T.shade * zoom) { const ax = sx * c.h, az = sz * c.h; bb[0] += Math.min(0, ax); bb[3] += Math.max(0, ax); bb[2] += Math.min(0, az); bb[5] += Math.max(0, az); bb[4] = this.G + 1; shade = R.boxVisible(planes, bb, P); } if (see || shade) V.push([d, c, see]); }
    V.sort((a, b) => a[0] - b[0]); const B = this.B;
    for (const [d, c, see] of V) {
      if (see && c.b1 > c.b0) { if (d < T.kit * zk) for (let i = c.b0; i < c.b1; i++) H[B[i * BF + 8] % 8].add(B, i, i + 1); else if (d > T.kit * zk * OWN) H.all.add(B, c.b0, c.b1); else { H.far.add(B, c.b0, c.b1); if (c.own) for (const i of c.own) H[B[i * BF + 8] % 8].add(B, i, i + 1); } }
      if (sun && d < T.shade * zoom) H.shadow.add(B, c.b0, c.b1);
      if (d < z2) { if (!c.trees) c.trees = blockTrees(this.far, c.u, T.dense); if (d < z1) { if (see) { H.tree.add(c.trees, 0, c.trees.length / 4); if (d < nv + 6) H.vol.add(c.trees, 0, c.trees.length / 4); } if (sun && d < z1 * 0.9) H.treeSh.add(c.trees, 0, c.trees.length / 4); } if (see && d + 2 * c.r > z1 * 0.8) { if (!c.groups) c.groups = groupsOf(c.trees); H.group.add(c.groups, 0, c.groups.length / 4); } }
    }
    for (const h in this.kit) this.kit[h].put(k, H[h].a, H[h].n); this.shadow.put(k, H.shadow.a, H.shadow.n); for (const h of ['tree', 'group', 'treeSh']) this[h].put(k, H[h].a, H[h].n); if (this.near) this.near.put(k, H.vol.a, H.vol.n); this.stats[k ? 'near' : 'far'] = { cells: V.length, buildings: Object.keys(this.kit).reduce((s, h) => s + H[h].n, 0), trees: H.tree.n, groups: H.group.n, shadows: H.shadow.n };
  }
  // ---- cars on the streets: where each one is follows from the time alone
  roads(list) { this.lanes = list; }
  drive(t, dt, night, seen = dt) {   // seen: simulated seconds one exposure sees (film: the same for every sub-frame)
    const R = this.R, C = R.curCam; if (!C || !this.lanes) return; const T = this.T, zoom = Math.min(2.5, Math.max(1, Math.sqrt(1.6 / Math.max(0.05, 2 * Math.tan(C.fov / 2))))), D = T.car * zoom, P = C.pos, up = Math.max(P[1] - this.G, 0), H = this.heap.car; H.clear(); const o = new Float32Array(BF), pl = [R.frustumPlanes(C.vpFar), R.frustumPlanes(C.vpNear)], bb = [0, this.G - 1, 0, 0, this.G + 25, 0]; this.lamps.on = night; const on = Math.min(1, Math.max(0, (night - 0.12) * 4));
    for (const r of this.lanes) {
      const d = Math.hypot(Math.max(r.bb[0] - P[0], P[0] - r.bb[2], 0), Math.max(r.bb[1] - P[2], P[2] - r.bb[3], 0), up); if (d > D) continue; bb[0] = r.bb[0] - 20; bb[2] = r.bb[1] - 20; bb[3] = r.bb[2] + 20; bb[5] = r.bb[3] + 20; if (!R.boxVisible(pl[0], bb, P) && !R.boxVisible(pl[1], bb, P)) continue;
      for (const c of r.cars || carsOn(r)) { const v = c.v, s = (((c.s + v * t) % r.L) + r.L) % r.L, q = c.dir > 0 ? s : r.L - s; let i = Math.min(r.at.length - 2, Math.floor(q / r.L * (r.at.length - 1))); while (i > 0 && r.at[i] > q) i--; while (i < r.at.length - 2 && r.at[i + 1] < q) i++; const a = r.pts[i], b = r.pts[i + 1], l = r.at[i + 1] - r.at[i] || 1, u = (q - r.at[i]) / l, dx = (b[0] - a[0]) / l * c.dir, dz = (b[1] - a[1]) / l * c.dir, y = r.h ? r.h[i] + (r.h[i + 1] - r.h[i]) * u : 0, end = Math.min(1, Math.min(s, r.L - s) / 12) * steady(v * seen / c.len); if (end < 0.05) continue;
        o[0] = a[0] + (b[0] - a[0]) * u - dz * c.off; o[1] = this.G + y + 0.02; o[2] = a[1] + (b[1] - a[1]) * u + dx * c.off; o[3] = c.len * end; o[4] = dx; o[5] = dz; o[6] = c.hgt * end; o[7] = c.wid; o[8] = c.p[0]; o[9] = c.p[1]; o[10] = c.p[2]; o[11] = c.big; o[12] = dx * v * dt; o[13] = dz * v * dt; o[14] = on * end; H.add(o, 0, 1); }
    }
    if (T.park && up < 1200) for (const c of this.cells) { const d = Math.hypot(c.cx - P[0], c.cz - P[2], up) - c.r; if (d > T.park * zoom || c.b1 === c.b0) continue; if (!c.cars) c.cars = parked(this.B, c); bb[0] = c.x0 - 20; bb[2] = c.z0 - 20; bb[3] = c.x1 + 20; bb[5] = c.z1 + 20; if (R.boxVisible(pl[0], bb, P) || R.boxVisible(pl[1], bb, P)) H.add(c.cars, 0, c.cars.length / BF); }
    for (const k of [0, 1]) { this.car.put(k, H.a, H.n); this.carL.n[k] = on > 0 ? H.n : 0; } this.stats.cars = H.n;
  }
  /** the renderer items; `poly`: extra meshes of program cityP (outlines from the map) */
  items(poly = []) {
    const S = this, it = (prog, draw, o = {}) => ({ mesh: { count: 0, draw() { if (S.on && S.ready) draw(S.range(!!o.blend)); } }, prog, bbox: null, castShadow: false, uniforms: {}, src: 'inf', sur: true, ...o });
    const flat = (f) => (k) => { gl.depthMask(true); gl.depthFunc(gl.LESS); f(k); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); }, shade = { blend: 'light', bothPasses: true, noCull: true, polyOffset: [-3, -14] };   // (each point is darkened once: the first shadow leaves its depth)
    const fade = (n) => () => ({ uTr: S.fades ? S.fades[n] : [0, 0, 1, 2], uTree: S.tex, uTreeN: S.T.tex * 3, uTrGroup: n === 'group' ? 1 : 0, uA2C: S.R.samples > 0 ? 1 : 0 });
    const a2c = (f) => (k) => { const on = S.R.samples > 0; if (on) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); f(k); if (on) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); };
    return [it('city', (k) => { if (S.now && S.now !== S.did) { S.did = S.now; S.drive(...S.now); } S.gather(k); for (const h in S.kit) S.kit[h].draw(k); }), ...poly.map(m => ({ mesh: { count: m.count, draw() { if (S.on) m.draw(); } }, prog: 'cityP', bbox: m.bbox, castShadow: false, uniforms: {}, src: 'inf', sur: true })),
      it('tree', a2c((k) => { S.gather(k); S.tree.draw(k); }), { noCull: true, uniforms: fade('tree') }), it('tree', a2c((k) => { S.gather(k); S.group.draw(k); }), { noCull: true, uniforms: fade('group') }), ...(S.T.vol ? [it('treeN', a2c((k) => { S.gather(k); S.near.draw(k); }), { noCull: true, uniforms: fade('vol') })] : []), it('car', (k) => S.car.draw(k)),
      it('citySh', flat((k) => { S.gather(k); S.shadow.draw(k); }), { ...shade, sortKey: () => 2e11 }), ...poly.map(m => ({ mesh: { count: m.count, draw() { if (S.on && S.R.light.sunDir[1] > 0.004) flat(() => m.draw())(0); } }, prog: 'cityPSh', bbox: null, castShadow: false, uniforms: {}, ...shade, sortKey: () => 2e11, src: 'inf', sur: true })),
      it('treeSh', flat((k) => { S.gather(k); S.treeSh.draw(k); }), { ...shade, sortKey: () => 1.9e11, uniforms: fade('shade') }), it('carL', (k) => S.carL.draw(k), { blend: 'add', bothPasses: true, noCull: true, sortKey: () => -1e8, uniforms: () => ({ uPx: 2 * Math.tan(S.R.curCam.fov / 2) / S.R.H }) })];
  }
  /** the streets as renderer items, culled one by one (js/live/surroundings.js hands them over every frame) */
  setRoads(tiles) {
    const S = this, flat = (m) => { gl.depthMask(true); gl.depthFunc(gl.LESS); m.draw(); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); }; this.roadItems = [];
    for (const t of tiles) { const all = new Mesh(t.all); this.roadItems.push({ mesh: { count: all.count, draw() { const on = S.R.samples > 0; if (on) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); all.draw(); if (on) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); } }, prog: 'road', bbox: t.bbox, castShadow: false, noCull: true, polyOffset: [-1, -6], uniforms: () => ({ uA2C: S.R.samples > 0 ? 1 : 0 }), src: 'inf', sur: true });
      if (t.deck) { const m = new Mesh(t.deck), b = t.bbox, g = 260; this.roadItems.push({ mesh: { count: m.count, draw() { if (S.R.light.sunDir[1] > 0.004) flat(m); } }, prog: 'roadSh', bbox: [b[0] - g, b[1], b[2] - g, b[3] + g, b[1] + 1, b[5] + g], castShadow: false, uniforms: {}, blend: 'light', bothPasses: true, noCull: true, polyOffset: [-3, -14], sortKey: () => 1.95e11, src: 'inf', sur: true }); } }
  }
  setTrees(data, w, h) { this.tex = texture(w, h, { data, mips: true }); }
}

// ---------------------------------------------------------------------------------------------- streets
const roadWidth = (r) => { const n = parseInt(r.lanes, 10); if (n > 0) return Math.max(6, n * 3.5 + (/^(motorway|trunk)$/.test(r.class) ? 3 : 1)); return ROAD_W[r.class] || 8; };
/** how high the decks of the mapped bridges and viaducts are. The map gives only their order (layer): 1 -> 6.5 m, 2 -> 11, 3 -> 17, 4 -> 23 [inf]; where one meets a road on
 *  the ground it is at the ground, and nothing is steeper than 5.5 %: h(p) = the least over all points q of H(q) + 0.055 x way(p, q). lim: the obstacle surfaces */
function deckHeights(L, K, lim, ring) {
  const H = [0, 6.5, 11, 17, 23], id = new Map(), P = [], E = [], v = [], up = [], gnd = [], node = (p) => { const k = K(p); let i = id.get(k); if (i === undefined) { i = P.length; id.set(k, i); P.push(p); E.push([]); v.push(1e9); up.push(false); gnd.push(false); } return i; };
  const edge = (x, z) => ring.some((a, i) => { const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < 14; });
  for (const r of L) { let q = -1; r.pts.forEach((p, k) => { const i = node(p); if (r.up) { up[i] = true; v[i] = Math.min(v[i], H[Math.min(4, r.up)], Math.max(0.3, lim(p[0], p[1]) - 6)); if ((k === 0 || k === r.pts.length - 1) && edge(p[0], p[1])) gnd[i] = true; } else gnd[i] = true; if (q >= 0 && r.up) { const d = Math.hypot(p[0] - P[q][0], p[1] - P[q][1]); E[q].push([i, d]); E[i].push([q, d]); } q = i; }); }
  const Q = []; for (let i = 0; i < P.length; i++) if (up[i]) { if (gnd[i]) v[i] = 0.3; Q.push(i); } Q.sort((a, b) => v[a] - v[b]); const heap = Q.map(i => [v[i], i]), sift = (x) => { let i = heap.push(x) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t; };
  while (heap.length) { const [d, i] = pop(); if (d > v[i] + 1e-9) continue; for (const [j, l] of E[i]) if (d + 0.055 * l < v[j] - 1e-6) { v[j] = d + 0.055 * l; sift([v[j], j]); } }
  return (p) => { const i = id.get(K(p)); return i !== undefined && up[i] ? v[i] : 0; };
}
/** one list of streets: those of the map inside the extent (joined end to end where they go on) and the generic ones beyond it. -> [{pts, w, cls, one, map, hs (heights, or null)}] */
export function streets(airport, far, lim = () => 45) {
  const open = (r) => !(r.tunnel && r.tunnel !== 'no') && !(r.layer != null && +r.layer < 0), L = [], K = (p) => Math.round(p[0] * 5) + ',' + Math.round(p[1] * 5), cls = { motorway: 0, trunk: 0, primary: 1, secondary: 1 };
  const fine = (l) => { const o = [l[0]]; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 18); for (let k = 1; k <= n; k++) o.push(k === n ? b : [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; };
  for (const r of airport.context.roads) if (open(r)) for (const l of r.lines) if (l.length > 1) { const link = /_link$/.test(r.class), one = r.oneway === 'yes' || link || r.class === 'motorway'; L.push({ pts: fine(l), w: roadWidth(r), cls: link ? 2 : cls[r.class] ?? 2, one, map: 1, up: r.bridge && r.bridge !== 'no' ? Math.max(1, +r.layer || 1) : 0 }); }
  const high = deckHeights(L, K, lim, airport.extent.ring), start = new Map(), ends = new Map(), end = (r) => K(r.pts[r.pts.length - 1]), put = (m, k, r) => { const a = m.get(k); a ? a.push(r) : m.set(k, [r]); }; for (const r of L) { put(start, K(r.pts[0]), r); put(ends, end(r), r); }
  const same = (a, b) => a !== b && a.one === b.one && a.w === b.w && a.cls === b.cls, out = [], used = new Set();
  for (const r of L) { if (used.has(r)) continue; let a = r; for (let g = 0; g < 60; g++) { const k = K(a.pts[0]), p = (ends.get(k) || []).filter(q => same(q, a) && !used.has(q)); if (p.length !== 1 || p[0] === r || start.get(k).length !== 1 || ends.get(k).length !== 1) break; a = p[0]; }
    const pts = a.pts.slice(); used.add(a); for (let e = a, g = 0; g < 80; g++) { const k = end(e), n = (start.get(k) || []).filter(q => same(q, a) && !used.has(q)); if (n.length !== 1 || start.get(k).length !== 1 || ends.get(k).length !== 1) break; e = n[0]; used.add(e); for (let i = 1; i < e.pts.length; i++) pts.push(e.pts[i]); }
    const hs = pts.map(high); out.push({ pts, w: a.w, cls: a.cls, one: a.one, map: 1, hs: hs.some(h => h > 0.05) ? hs : null }); if (!used.has(r)) { used.add(r); const h2 = r.pts.map(high); out.push({ pts: r.pts, w: r.w, cls: r.cls, one: r.one, map: 1, hs: h2.some(h => h > 0.05) ? h2 : null }); } }
  if (far) for (const r of far.roads) out.push({ pts: r.pts, w: r.w, cls: r.cls, one: false, map: 0, hs: null });
  return out;
}
/** the strips of the streets, with sides, underside and piers where they are raised, and the fence of the aerodrome, in tiles of 2 km: [{all, deck, bbox}] - attributes for
 *  js/gl.js Mesh; deck: the raised parts alone (they throw the shadows). service: the road inside the fence, fence: runs of points */
export function* roadMesh(list, service = [], fence = []) {
  const make = () => ({ p: [], n: [], uv: [], col: [], ext: [], idx: [] }), tiles = new Map(); let A, D, c = 0;
  const at = (l) => { const q = l[l.length >> 1], k = Math.floor(q[0] / 2000) + ',' + Math.floor(q[1] / 2000); let t = tiles.get(k); if (!t) tiles.set(k, t = [make(), make()]); [A, D] = t; }, cut = (r) => { const o = []; for (let i = 0; i < r.pts.length - 1; i += 60) o.push([r.pts.slice(i, i + 61), r.hs ? r.hs.slice(i, i + 61) : null, i]); return o; };   // (a long road in pieces)
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; }, vert = (M, x, y, z, n, u, s, col, e) => { M.p.push(x, y, z); M.n.push(...n); M.uv.push(u, s); M.col.push(...col); M.ext.push(e, 0, 0, 0); return M.p.length / 3 - 1; };
  const strip = (pts, w, cls, y0, seed, hs, s = 0) => { at(pts); const m = pts.length, S = []; for (let i = 0; i < m; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(m - 1, i + 1)], q = pts[i], n0 = i ? nrm(a, q) : nrm(q, b), n1 = i < m - 1 ? nrm(q, b) : nrm(a, q); let nx = n0[0] + n1[0], nz = n0[1] + n1[1]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const k = Math.min(1.8, 1 / Math.max(0.45, nx * n0[0] + nz * n0[1])) * w / 2; if (i) s += Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]); S.push([q[0], q[1], nx, nz, k, s, y0 + (hs ? hs[i] : 0), hs ? hs[i] : 0]); }
    let prev = -1; for (const [x, z, nx, nz, k, d, h, u] of S) { const col = [w / 2, cls, u, seed], v = vert(A, x - nx * k, h, z - nz * k, [0, 1, 0], -w / 2, d, col, 0); vert(A, x + nx * k, h, z + nz * k, [0, 1, 0], w / 2, d, col, 0); if (prev >= 0) A.idx.push(prev, prev + 1, v, v, prev + 1, v + 1); prev = v; }
    if (hs) for (const M of [A, D]) { let next = 15; for (let i = 0; i + 1 < m; i++) { const a = S[i], b = S[i + 1]; if (Math.max(a[7], b[7]) < (M === D ? 2.8 : 0.7)) continue; const col = [w / 2, cls, (a[7] + b[7]) / 2, seed];
      for (const e of [-1, 1]) { const N = [a[2] * e, 0, a[3] * e], y = [-1.5, 0.85], P = [a, b].map(q => y.map(t => vert(M, q[0] + q[2] * q[4] * e, Math.max(q[6] + t, 0), q[1] + q[3] * q[4] * e, N, t, q[5], col, 1))); M.idx.push(P[0][0], P[1][0], P[1][1], P[0][0], P[1][1], P[0][1]);
        if (M === A && cls === 0 && a[7] > 4 && Math.floor(a[5] / 240) % 5 !== 3) { const Q = [a, b].map(q => [0.85, 3.0].map(t => vert(M, q[0] + q[2] * q[4] * e, q[6] + t, q[1] + q[3] * q[4] * e, N, t, q[5], col, 1))); M.idx.push(Q[0][0], Q[1][0], Q[1][1], Q[0][0], Q[1][1], Q[0][1]); } }   // (sound barriers: photo 137637966)
      if (M === D) { const P = [a, b].map(q => [-1, 1].map(e => vert(M, q[0] + q[2] * q[4] * e, q[6], q[1] + q[3] * q[4] * e, [0, 1, 0], 0, 0, col, 1))); M.idx.push(P[0][0], P[0][1], P[1][1], P[0][0], P[1][1], P[1][0]); } else { const P = [a, b].map(q => [-1, 1].map(e => vert(M, q[0] + q[2] * q[4] * e, Math.max(q[6] - 1.5, 0), q[1] + q[3] * q[4] * e, [0, -1, 0], 0, q[5], col, 1))); M.idx.push(P[0][0], P[0][1], P[1][1], P[0][0], P[1][1], P[1][0]); }
      while (next < a[5]) next += 32; if (next < b[5] && Math.min(a[7], b[7]) > 3.2) { const t = (next - a[5]) / (b[5] - a[5]), x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, h = a[6] + (b[6] - a[6]) * t - 1.4, nx = a[2], nz = a[3], q = Math.min(w * 0.3, 4.5); for (const o of w > 20 ? [-w * 0.24, w * 0.24] : [0]) { const cx = x + nx * o, cz = z + nz * o, W = w > 20 ? 1.3 : Math.max(0.8, q * 0.5), R = [[-W, -0.9], [W, -0.9], [W, 0.9], [-W, 0.9]].map(([u, v]) => [cx + nx * u - nz * v, cz + nz * u + nx * v]); for (let g = 0; g < 4; g++) { const A1 = R[g], B1 = R[(g + 1) % 4], l = Math.hypot(B1[0] - A1[0], B1[1] - A1[1]), N = [(B1[1] - A1[1]) / l, 0, -(B1[0] - A1[0]) / l], V = [[A1, 0], [B1, 0], [B1, h], [A1, h]].map(([r, y]) => vert(M, r[0], y, r[1], N, y, next, col, 1)); M.idx.push(V[0], V[1], V[2], V[0], V[2], V[3]); } } } } } };
  for (const g of [3, 2, 1, 0]) for (const r of list) if (r.cls === g) { if (!(++c % 200)) yield; for (const [p, h, i] of cut(r)) strip(p, r.w + (g === 0 || g === 3 || r.hs && r.w < 12 ? 0 : 4.8), g, 0.03 + 0.03 * (3 - g), (c * 0.6180339) % 1, h, i * 18); }
  for (const l of service) strip(l, 5.6, 3, 0.02, 0.3, null);
  for (const l of fence) { at(l); let s = 0, prev = -1; l.forEach((q, i) => { if (i) s += Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]); const n = nrm(l[Math.max(0, i - 1)], l[Math.min(l.length - 1, i + 1)]), N = [n[0], 0, n[1]], v = vert(A, q[0], 0, q[1], N, 0, s, [1, 5, 0, 0.5], 2); vert(A, q[0], 2.7, q[1], N, 2.7, s, [1, 5, 0, 0.5], 2); if (prev >= 0) A.idx.push(prev, prev + 1, v, v, prev + 1, v + 1); prev = v; }); }
  const done = (M) => ({ pos: F32(M.p), nrm: F32(M.n), uv: F32(M.uv), col: F32(M.col), extra: F32(M.ext), idx: new Uint32Array(M.idx) }), out = [];
  for (const [a, d] of tiles.values()) { yield; const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < a.p.length; i++) { const k = i % 3, v = a.p[i] + (k === 1 ? GROUND_Y : 0); if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; } out.push({ all: done(a), deck: d.idx.length ? done(d) : null, bbox: b }); } return out;
}
/** the streets that carry traffic; their cars are made when a camera comes near (carsOn) [inf: about 9-26 cars a lane and km] */
export function traffic(list, dense = 1) {
  const out = []; let k = 0; for (const r of list) { if (r.cls > 2) continue; const at = [0]; let L = 0, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; r.pts.forEach((p, i) => { if (i) { L += Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]); at.push(L); } x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }); if (L >= 60) out.push({ pts: r.pts, at, L, bb: [x0, z0, x1, z1], cars: null, h: r.hs || null, r, seed: 7717 + 31 * k++, dense }); } return out;
}
/** the cars of a street: lanes to the right of the middle, more on wide roads */
export function carsOn(q) {
  const { r, L } = q, R = rngOf(q.seed), cars = [], carriage = r.w / (r.one ? 1 : 2) - 1.2, lanes = Math.max(1, Math.round(carriage / 3.6)), base = [22, 13, 8.5][r.cls];
  for (const dir of r.one ? [1] : [1, -1]) for (let n = 0; n < lanes; n++) { const v = base * (0.92 + 0.16 * (lanes - 1 - n) / lanes) * (0.95 + 0.1 * R()), m = Math.round(L / 1000 * [26, 17, 9][r.cls] * q.dense * (0.7 + 0.6 * R())); for (let i = 0; i < m; i++) { const u = R(), big = (r.cls < 2 && u < 0.07) || u > 0.985 ? 1 : 0, off = r.one ? (n + 0.5 - lanes / 2) * 3.55 : 1.35 * (r.cls < 2 ? 1 : 0.1) + (n + 0.5) * 3.5; cars.push({ s: (i + 0.15 + 0.7 * R()) / m * L, v, dir, off, p: big && R() < 0.4 ? [0.30, 0.32, 0.33] : PAINT[Math.floor(R() * PAINT.length)], big, len: big ? 8 + 4 * R() : 4.2 + 0.7 * R(), hgt: big ? 2.9 + 0.5 * R() : 1.40 + 0.35 * R() * R(), wid: big ? 2.5 : 1.8 }); } }
  return (q.cars = cars);
}
