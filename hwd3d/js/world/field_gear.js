// What stands on the field besides signs: wind cones, weather station, localiser row with its hut, housings of the lamps, slope-light boxes, end-light units, cabinets, reflector posts, poles.
// Phase 4 (W3; docs/phase4_design.md 6.5). Places and heights: data/signs/signs.js, data/signs/lights.js (laser survey of 2019, obs). Shapes: own, plain, to the measured sizes; where a size is not
// measured it says inf. Lamps shine in js/live/lights.js; here is only their glass, lit with its circuit.
//   wind cones    AC 150/5345-27F: size 2 on the lighted one (12 ft, 3 ft throat), size 1 on the others (8 ft, 18 in); a frame holds the first 3/8 stiff, the cloth behind it hangs as the wind lets it;
//                 straight from 15 kt on. Which way and how far: the weather report. The small swing is inf
//   localiser     15.3 m wide row across the line of 10R/28L, top 2.5 m [obs]; eight aerials of the usual log-periodic form [inf]
//   weather       the eight things the laser saw, with their heights [obs]; which instrument is which: the usual set of an ASOS [inf]
// solids() is read by js/world/site.js, also in Node: nothing at the top of this file touches the page or WebGL.
import { gl, Mesh } from '../gl.js';
import { Geo } from '../geom.js';
import { m4, v3 } from '../math.js';
import { SIGNS } from '../../data/signs/signs.js';
import { LIGHTS } from '../../data/signs/lights.js';

const DEG = Math.PI / 180, RWY = 119.857, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const C = { yellow: [0.62, 0.40, 0.03, 1], orange: [0.62, 0.13, 0.02, 1], white: [0.70, 0.70, 0.67, 1], grey: [0.30, 0.31, 0.32, 1], steel: [0.40, 0.41, 0.42, 1], dark: [0.03, 0.03, 0.035, 1], concrete: [0.42, 0.41, 0.38, 1], green: [0.10, 0.16, 0.12, 1], cloth: [0.80, 0.20, 0.03, 1], glass: [0.55, 0.60, 0.62, 1] };
const E = { paint: [0.45, 0, 0, 0], metal: [0.40, 0.7, 0, 0], concrete: [0.9, 0, 2, 0], cloth: [0.95, 0, 0, 0], glass: [0.10, 0, 0, 0], rough: [0.85, 0, 0, 0] };
export const LENS = { W: [1, 0.90, 0.72, 1], Y: [1, 0.55, 0.06, 1], G: [0.03, 0.75, 0.28, 1], R: [0.85, 0.04, 0.02, 1], B: [0.04, 0.12, 0.85, 1], '-': [0.05, 0.05, 0.05, 1] };
// frame of a thing that looks to a heading: local x = ahead, y up, z = to its right
const frame = (x, y, z, hdg) => { const a = hdg * DEG, f = [Math.sin(a), -Math.cos(a)]; return new Float32Array([f[0], 0, f[1], 0, 0, 1, 0, 0, -f[1], 0, f[0], 0, x, y, z, 1]); };
// a rod between two points of a frame
function rod(g, M, a, b, r, c, e, seg = 6, r2 = r) { const d = v3.sub(b, a), L = Math.hypot(...d), u = d.map(v => v / L), t = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], s = v3.norm(v3.cross(u, t)), w = v3.cross(s, u), Q = new Float32Array([s[0], s[1], s[2], 0, u[0], u[1], u[2], 0, w[0], w[1], w[2], 0, a[0], a[1], a[2], 1]); g.lathe([[r, 0], [r2, L]], seg, c, e, M ? m4.mul(M, Q) : Q); }

// ------------------------------------------------------------------------------------------------ housings of the lamps
/** L-861 / L-861T on its stake: 0.34 m high; the glass in the colour that each side shows (two halves) */
function lampBody(g, x, y, z, axis, a, b) {
  const M = m4.translate(x, y, z), S = 5; g.lathe([[0.15, 0.015], [0.03, 0.03]], S, C.concrete, E.concrete, M); g.lathe([[0.024, 0.03], [0.026, 0.19], [0.062, 0.20], [0.058, 0.25]], S, C.yellow, E.paint, M);
  const ang = Math.atan2(axis[1], axis[0]);                                        // half 0 looks against the axis: whoever comes along the axis sees it
  for (const [h, col] of [[0, a], [1, b]]) { const base = g.nv, P = [[0.048, 0.25], [0.046, 0.30], [0.026, 0.335], [0.0, 0.345]], n = 3;
    for (const [r, yy] of P) for (let i = 0; i <= n; i++) { const t = ang + (h ? -90 : 90) * DEG + i / n * Math.PI, u = [Math.cos(t), Math.sin(t)]; g.vert([x + u[0] * r, y + yy, z + u[1] * r], v3.norm([u[0], yy > 0.31 ? 1.2 : 0.15, u[1]]), LENS[col], [0.12, 0, 0, col === '-' ? 0 : 1]); }
    for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < n; i++) { const p = base + j * (n + 1) + i, q = p + n + 1; g.idx.push(p, q, p + 1, p + 1, q, q + 1); } }
}
/** Flexible post with a blue reflecting band (Z east) */
function reflector(g, x, y, z) { const M = m4.translate(x, y, z); g.lathe([[0.035, 0], [0.035, 0.42]], 6, C.white, E.paint, M); g.lathe([[0.037, 0.42], [0.037, 0.62]], 6, [0.04, 0.14, 0.62, 1], [0.2, 0, 0, 0], M); g.lathe([[0.035, 0.62], [0.035, 0.70], [0.0, 0.71]], 6, C.white, E.paint, M); }
function slopeBox(g, u, y) {
  const back = /^10/.test(u.end) ? RWY + 180 : RWY - 180 + 360, M = frame(u.x, y, u.z, back), L = u.along, top = u.top;      // looks to those who come in
  if (u.sys === 'PAPI') { const w = 0.95, h = 0.30; g.box([-L / 2, top - h, -w / 2], [L / 2, top, w / 2], u.end === '28R' ? C.white : C.orange, E.paint, M);      // white at 28R, orange at 10L: NAIP 2024 [obs, 0.6 m]
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(g, M, [sx * (L / 2 - 0.12), 0, sz * (w / 2 - 0.1)], [sx * (L / 2 - 0.12), top - h, sz * (w / 2 - 0.1)], 0.025, C.steel, E.metal);
    g.box([L / 2, top - h + 0.03, -w / 2 + 0.05], [L / 2 + 0.012, top - 0.03, w / 2 - 0.05], C.dark, E.glass, M, ['px']); for (const s of [-0.27, 0, 0.27]) g.lathe([[0.075, 0], [0.0, 0.02]], 10, C.glass, E.glass, m4.mul(M, m4.mul(m4.translate(L / 2 + 0.014, top - h / 2, s), m4.rotZ(-Math.PI / 2)))); return; }
  const w = u.across + 0.25, h = 0.46; g.box([-L / 2, top - h, -w / 2], [L / 2, top, w / 2], C.orange, E.paint, M);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(g, M, [sx * (L / 2 - 0.15), 0, sz * (w / 2 - 0.12)], [sx * (L / 2 - 0.15), top - h, sz * (w / 2 - 0.12)], 0.03, C.steel, E.metal);
  g.box([L / 2, top - h * 0.62, -w / 2 + 0.06], [L / 2 + 0.01, top - h * 0.38, w / 2 - 0.06], C.dark, E.glass, M, ['px']);                                                                         // the slot the light comes out of
}
function reilUnit(g, r, y) { const M = frame(r.x, y, r.z, r.hdg), t = r.top; g.box([-0.3, 0, -0.3], [0.3, 0.05, 0.3], C.concrete, E.concrete, M); rod(g, M, [0, 0.05, 0], [0, t - 0.24, 0], 0.035, C.steel, E.metal); const Q = m4.mul(M, m4.mul(m4.translate(0, t - 0.12, 0), m4.rotZ(r.up * DEG))); g.box([-0.10, -0.12, -0.15], [0.07, 0.12, 0.15], C.orange, E.paint, Q); g.lathe([[0.10, 0], [0.085, 0.035], [0, 0.05]], 12, C.glass, E.glass, m4.mul(Q, m4.mul(m4.translate(0.07, 0, 0), m4.rotZ(-Math.PI / 2))));
  g.box([-0.24, 0.25, -0.62], [0.02, 0.75, -0.20], C.orange, E.paint, M); rod(g, M, [-0.11, 0, -0.41], [-0.11, 0.25, -0.41], 0.03, C.steel, E.metal); }
const cabinet = (g, c, y) => { const M = frame(c.x, y, c.z, c.hdg), [a, b, h] = c.size; g.box([-a / 2 - 0.12, 0, -b / 2 - 0.12], [a / 2 + 0.12, 0.08, b / 2 + 0.12], C.concrete, E.concrete, M); g.box([-a / 2, 0.08, -b / 2], [a / 2, h, b / 2], C.green, E.paint, M); g.box([-a / 2 - 0.03, h - 0.03, -b / 2 - 0.03], [a / 2 + 0.03, h, b / 2 + 0.03], C.green, E.paint, M); g.box([-0.006, 0.16, b / 2], [0.006, h - 0.1, b / 2 + 0.006], C.dark, E.rough, M, ['pz', 'px', 'nx']); g.box([0.05, h * 0.5, b / 2], [0.08, h * 0.5 + 0.12, b / 2 + 0.03], C.steel, E.metal, M); };

// ------------------------------------------------------------------------------------------------ localiser, weather station, poles
function localiser(g, y) {
  const L = SIGNS.localiser, n = 8;
  for (let i = 0; i < n; i++) { const q = (i - (n - 1) / 2) * (L.width - 0.3) / (n - 1), a = L.hdg * DEG, px = L.x + Math.cos(a) * q, pz = L.z + Math.sin(a) * q, M = frame(px, y(px, pz), pz, L.hdg), t = L.top;
    g.box([-0.2, 0, -0.2], [0.2, 0.06, 0.2], C.concrete, E.concrete, M); rod(g, M, [0, 0, 0], [0, t - 0.06, 0], 0.045, i % 2 ? C.white : C.orange, E.paint, 8); rod(g, M, [-0.55, t - 0.06, 0], [1.75, t - 0.06, 0], 0.03, C.white, E.paint);                                   // the boom looks down the runway
    for (let k = 0; k < 7; k++) { const u = -0.45 + k * 0.34, l = 0.72 - k * 0.075; rod(g, M, [u, t - 0.06, -l], [u, t - 0.06, l], 0.013, C.steel, E.metal, 5); } }
  const H = L.shelter, M = frame(H.x, y(H.x, H.z), H.z, L.hdg), [a, b, h] = H.size; g.box([-a / 2 - 0.15, 0, -b / 2 - 0.15], [a / 2 + 0.15, 0.12, b / 2 + 0.15], C.concrete, E.concrete, M); g.box([-a / 2, 0.12, -b / 2], [a / 2, h - 0.08, b / 2], C.white, E.paint, M); g.box([-a / 2 - 0.08, h - 0.08, -b / 2 - 0.08], [a / 2 + 0.08, h, b / 2 + 0.08], C.grey, E.paint, M);
  g.box([-0.45, 0.14, b / 2], [0.45, 2.15, b / 2 + 0.03], C.grey, E.paint, M); g.box([a / 2, 0.9, -0.5], [a / 2 + 0.38, 1.6, 0.3], C.steel, E.paint, M);                                                                                                                       // door, air conditioner
  rod(g, M, [-a / 2 - 0.3, 0, -b / 2 - 0.3], [-a / 2 - 0.3, H.aerial, -b / 2 - 0.3], 0.05, C.orange, E.paint, 8); rod(g, M, [-a / 2 - 0.3, H.aerial - 0.5, -b / 2 - 0.9], [-a / 2 - 0.3, H.aerial - 0.5, -b / 2 + 0.3], 0.02, C.steel, E.metal);
}
function station(g, y) {
  const S = SIGNS.station, post = (M, h, r = 0.05) => { g.box([-0.25, 0, -0.25], [0.25, 0.08, 0.25], C.concrete, E.concrete, M); rod(g, M, [0, 0, 0], [0, h, 0], r, C.white, E.paint, 8); };
  for (const p of S.parts) { const M = frame(p.x, y(p.x, p.z), p.z, RWY), t = p.top, l = p.len / 2, low = p.low;
    if (t > 8) {                                                                                                          // the wind mast: a tilting pole with vane and cups, a lightning rod
      g.box([-0.5, 0, -0.5], [0.5, 0.12, 0.5], C.concrete, E.concrete, M); rod(g, M, [0, 0, 0], [0, t - 0.8, 0], 0.085, C.white, E.paint, 10, 0.05); rod(g, M, [0, t - 0.8, -l], [0, t - 0.8, l], 0.03, C.white, E.paint); rod(g, M, [0, t - 0.8, -l], [0, t - 0.25, -l], 0.03, C.white, E.paint); rod(g, M, [-0.35, t - 0.2, -l], [0.3, t - 0.2, -l], 0.018, C.dark, E.paint); g.box([-0.38, t - 0.33, -l - 0.01], [-0.2, t - 0.07, -l + 0.01], C.dark, E.paint, M);
      rod(g, M, [0, t - 0.8, l], [0, t - 0.35, l], 0.03, C.white, E.paint); for (let k = 0; k < 3; k++) { const a = k * 120 * DEG; rod(g, M, [0, t - 0.32, l], [Math.cos(a) * 0.16, t - 0.32, l + Math.sin(a) * 0.16], 0.01, C.dark, E.paint, 5); g.box([Math.cos(a) * 0.16 - 0.035, t - 0.36, l + Math.sin(a) * 0.16 - 0.035], [Math.cos(a) * 0.16 + 0.035, t - 0.28, l + Math.sin(a) * 0.16 + 0.035], C.dark, E.paint, M); }
      rod(g, M, [0, t - 0.8, 0], [0, t, 0], 0.012, C.steel, E.metal, 5); g.box([-0.25, 0.9, 0.1], [0.25, 1.7, 0.4], C.white, E.paint, M);
    } else if (t > 3 && p.wid > 1) {                                                                                      // visibility sensor: two heads that face each other on a forked arm
      post(M, t - 0.6, 0.06); rod(g, M, [-l, t - 0.6, 0], [l, t - 0.6, 0], 0.035, C.white, E.paint); for (const s of [-1, 1]) { rod(g, M, [s * l, t - 0.6, 0], [s * l, t - 0.15, 0], 0.03, C.white, E.paint); g.box([s * l - 0.16, t - 0.18, -0.12], [s * l + 0.16, t, 0.12], C.white, E.paint, M); } g.box([-0.25, low, -p.wid / 2], [0.25, low + 0.7, -p.wid / 2 + 0.35], C.white, E.paint, M);
    } else if (t > 3.4) {                                                                                                 // present weather: a beam between two hoods
      post(M, t - 0.35); rod(g, M, [-l, t - 0.35, 0], [l, t - 0.35, 0], 0.035, C.white, E.paint); for (const s of [-1, 1]) g.box([s * l - 0.2, t - 0.35, -0.14], [s * l + 0.2, t, 0.14], C.white, E.paint, M);
    } else if (t > 3) {                                                                                                   // temperature and dew point: a ventilated hood on an arm
      post(M, t - 0.2); rod(g, M, [0, 2.0, 0], [l, 2.0, 0], 0.025, C.white, E.paint); g.lathe([[0.02, 0], [0.16, 0.03], [0.16, 0.10], [0.05, 0.16], [0.05, 0.45]], 12, C.white, E.paint, m4.mul(M, m4.translate(l, 1.75, 0))); g.box([-0.18, 1.0, 0.05], [0.18, 1.5, 0.28], C.white, E.paint, M);
    } else if (t > 1.9) {                                                                                                 // the cabinet that collects the data
      for (const s of [-1, 1]) rod(g, M, [s * (l - 0.15), 0, 0], [s * (l - 0.15), t, 0], 0.04, C.steel, E.metal); g.box([-l, low, -p.wid / 2], [l, t - 0.1, p.wid / 2], C.white, E.paint, M); g.box([-0.006, low + 0.08, p.wid / 2], [0.006, t - 0.18, p.wid / 2 + 0.006], C.dark, E.rough, M, ['pz']);
    } else if (p.len < 0.6) { post(M, t - 0.25, 0.04); g.lathe([[0.10, 0], [0.12, 0.12], [0.05, 0.17], [0.02, 0.25]], 10, C.steel, E.metal, m4.mul(M, m4.translate(0, t - 0.25, 0)));                 // icing sensor
    } else if (p.wid > 0.5) { post(M, t - 0.45, 0.06); g.lathe([[0.17, 0], [0.17, 0.42], [0.15, 0.45], [0.13, 0.36]], 14, C.white, E.paint, m4.mul(M, m4.translate(0, t - 0.45, 0))); for (let k = 0; k < 16; k++) { const a = k * 22.5 * DEG, b = a + 22.5 * DEG; rod(g, M, [Math.cos(a) * 0.58, t + 0.005, Math.sin(a) * 0.58], [Math.cos(b) * 0.58, t + 0.005, Math.sin(b) * 0.58], 0.008, C.steel, E.metal, 4); g.box([-0.03, -0.38, -0.004], [0.03, 0, 0.004], C.steel, E.metal, m4.mul(M, m4.mul(m4.translate(Math.cos(a) * 0.58, t, Math.sin(a) * 0.58), m4.rotY(-a + Math.PI / 2)))); }  // rain gauge in its wind screen
    } else { g.box([-l, 0, -p.wid / 2], [l, 0.1, p.wid / 2], C.concrete, E.concrete, M); g.box([-l + 0.05, 0.1, -p.wid / 2 + 0.02], [l - 0.05, t, p.wid / 2 - 0.02], C.white, E.paint, M); g.box([-0.2, t - 0.004, -0.12], [0.2, t + 0.004, 0.12], C.dark, E.glass, M, ['py']); }                       // cloud height sensor
  }
}
function pole(g, p, y) {
  const M = m4.translate(p.x, y(p.x, p.z), p.z), h = p.top, H = p.head, l = Math.hypot(H[0], H[1]);
  g.lathe([[0.26, 0], [0.26, 0.5], [0.24, 0.55], [0.1, 0.56]], 10, C.concrete, E.concrete, M); rod(g, M, [0, 0.5, 0], [0, p.use === 'lamp' ? h - 0.12 : h, 0], p.use === 'flag' ? 0.07 : 0.09, p.use === 'flag' ? C.white : C.steel, E.metal, 10, p.use === 'flag' ? 0.035 : 0.055);
  if (p.use === 'flag') { g.lathe([[0, 0], [0.09, 0.05], [0.09, 0.13], [0, 0.18]], 10, [0.55, 0.40, 0.10, 1], E.metal, m4.mul(M, m4.translate(0, h, 0))); return; }
  if (p.use !== 'lamp') return;
  const a = l > 0.05 ? [H[0] / l, H[1] / l] : [1, 0], Q = new Float32Array([a[0], 0, a[1], 0, 0, 1, 0, 0, -a[1], 0, a[0], 0, p.x, M[13] + h - 0.12, p.z, 1]), r = clamp(l, 0.35, 2.2);
  rod(g, Q, [0, -0.05, 0], [r - 0.2, 0.05, 0], 0.03, C.steel, E.metal); g.box([r - 0.32, 0, -0.17], [r + 0.32, 0.11, 0.17], C.grey, E.paint, Q); g.box([r - 0.27, -0.012, -0.13], [r + 0.27, 0.001, 0.13], [1, 0.92, 0.80, 1], [0.1, 0, 14, 0], Q, ['ny', 'nx', 'px', 'nz', 'pz']);
}
/** Glass of the lamps on poles: [x, y above the ground, z] */
export const poleLamps = () => SIGNS.poles.filter(p => p.use === 'lamp').map(p => [p.x + p.head[0], p.top - 0.12, p.z + p.head[1]]);

// ------------------------------------------------------------------------------------------------ wind cones
const hang = (w) => (w.arms_h ? w.arms_h[0] : w.top - w.throat / 2);
const socks = []; let wind = { from: 290, ext: 0.6, speed: 4 }, sizes = new Map(), redo = false;
/** The cloth of a cone in the plane of the wind: x downwind, y up. ext 0 (limp) .. 1 (straight out). Node-pure: [[x, y, radius, angle]] along its middle */
export function sockShape(L, throat, ext) {
  const n = 12, stiff = 0.375, hang = (1 - clamp(ext, 0, 1)) * 82 * DEG, out = []; let x = 0, y = 0;
  for (let i = 0; i <= n; i++) { const s = i / n, a = s <= stiff ? 0 : hang * clamp((s - stiff) / 0.22, 0, 1), full = throat / 2 * (1 - 0.42 * s); if (i) { x += Math.cos(a) * L / n; y -= Math.sin(a) * L / n; } out.push([x, y, s <= stiff ? full : full * (1 - 0.45 * (1 - ext) * clamp((s - stiff) / 0.3, 0, 1)), a]); }
  return out;
}
function sockMesh(L, throat, ext) {
  const g = new Geo(), P = sockShape(L, throat, ext), S = 16;
  for (const inside of [0, 1]) { const base = g.nv;
    for (const [x, y, r, a] of P) for (let i = 0; i <= S; i++) { const t = i / S * 2 * Math.PI, ct = Math.cos(t), st = Math.sin(t), n = [Math.sin(a) * ct * (inside ? -1 : 1), Math.cos(a) * ct * (inside ? -1 : 1), st * (inside ? -1 : 1)], k = inside ? 0.985 : 1; g.vert([x + Math.sin(a) * ct * r * k, y + Math.cos(a) * ct * r * k, st * r * k], n, inside ? [0.45, 0.10, 0.015, 1] : C.cloth, [0.95, 0, 0, 0.35]); }
    for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < S; i++) { const p = base + j * (S + 1) + i, q = p + S + 1; if (inside) g.idx.push(p, q, p + 1, p + 1, q, q + 1); else g.idx.push(p, p + 1, q, p + 1, q + 1, q); } }
  return new Mesh(g.data());
}
/** The weather report turns the cones and fills them (world.setWind). ext: 0 limp .. 1 straight (15 kt, AC 150/5345-27F) */
export function setWind(fromDeg, speedMs, ext) { wind = { from: fromDeg == null ? wind.from : fromDeg, speed: speedMs || 0, ext: clamp(ext == null ? (speedMs || 0) / 7.7 : ext, 0, 1) }; redo = true; }
export const windState = () => wind;
function dressSocks(t) {
  if (redo) { redo = false; for (const [k, q] of sizes) { if (q.mesh) q.mesh.dispose(); q.mesh = sockMesh(q.L, q.throat, wind.ext); } }
  for (const s of socks) { const g = 0.5 + 0.5 * wind.ext, w = (Math.sin(t * 0.31 + s.k) * 5 + Math.sin(t * 0.83 + s.k * 2.1) * 3 + Math.sin(t * 2.3 + s.k * 1.3) * 1.2) * g * (wind.speed > 0.5 ? 1 : 0.15), a = (wind.from + 180 + w) * DEG, f = [Math.sin(a), -Math.cos(a)], p = Math.sin(t * 1.7 + s.k * 3) * 1.5 * DEG * g, c = Math.cos(p), q = Math.sin(p);
    s.item.mesh = sizes.get(s.size).mesh; s.item.prevModel = s.item.model; s.item.model = new Float32Array([f[0] * c, q, f[1] * c, 0, -f[0] * q, c, -f[1] * q, 0, -f[1], 0, f[0], 0, s.at[0], s.at[1], s.at[2], 1]); }
}

// ------------------------------------------------------------------------------------------------ solid bodies
/** Things a vehicle cannot drive over: poles, the tall masts, the huts. Signs, lamps and slope lights break off and are none (docs/phase4_design.md 6.5) */
export function solids() {
  const sq = (x, z, r) => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]], out = [];
  SIGNS.poles.forEach((p, i) => out.push({ id: 'pole' + i, kind: 'pole', ring: sq(p.x, p.z, 0.3), h: p.top, src: 'obs' }));
  for (const w of SIGNS.wind) if (w.top > 5) out.push({ id: w.id, kind: 'mast', ring: sq(w.x, w.z, 0.3), h: w.top, src: 'obs' });
  const H = SIGNS.localiser.shelter, a = SIGNS.localiser.hdg * DEG, f = [Math.sin(a), -Math.cos(a)], r = [-f[1], f[0]], q = (u, v) => [H.x + f[0] * u + r[0] * v, H.z + f[1] * u + r[1] * v], [A, B, h] = H.size; out.push({ id: 'loc_hut', kind: 'hut', ring: [q(-A / 2, -B / 2), q(A / 2, -B / 2), q(A / 2, B / 2), q(-A / 2, B / 2)], h, src: 'inf' });
  const m = SIGNS.station.parts.find(p => p.top > 8); out.push({ id: 'wx_mast', kind: 'mast', ring: sq(m.x, m.z, 0.5), h: m.top, src: 'obs' });
  return out;
}

// ------------------------------------------------------------------------------------------------ the module
/** All geometry that stands still, by group of light: { name: Geo }; Node-pure */
export function gearGeometry(y) {
  const G = { r0: new Geo(), r1: new Geo(), taxi: new Geo(), gear: new Geo() }, h = [Math.sin(RWY * DEG), -Math.cos(RWY * DEG)];
  for (const [x, z, r, c] of LIGHTS.runway) lampBody(G['r' + r], x, y(x, z), z, h, c[0], c[1]);
  for (const [x, z, k] of LIGHTS.taxi) if (k === 'L') lampBody(G.taxi, x, y(x, z), z, h, 'B', 'B'); else reflector(G.gear, x, y(x, z), z);
  const g = G.gear; for (const u of SIGNS.slope) slopeBox(g, u, y(u.x, u.z)); for (const r of SIGNS.reil) reilUnit(g, r, y(r.x, r.z)); for (const c of SIGNS.cabinets) cabinet(g, c, y(c.x, c.z)); localiser(g, y); station(g, y); for (const p of SIGNS.poles) pole(g, p, y);
  for (const w of SIGNS.wind) { const M = m4.translate(w.x, y(w.x, w.z), w.z), south = !!w.arms_h;
    g.lathe([[0.3, 0], [0.3, 0.10], [0.08, 0.11]], 10, C.concrete, E.concrete, M); rod(g, M, [0, 0.1, 0], [0, w.top, 0], w.top > 5 ? 0.075 : 0.045, w.top > 5 ? C.steel : C.orange, E.metal, 10, w.top > 5 ? 0.045 : 0.035);
    if (w.lit) { rod(g, M, [0, w.top, 0], [0, w.top + 0.3, 0], 0.02, C.steel, E.metal); g.lathe([[0.16, 0], [0.05, 0.09]], 12, C.grey, E.metal, m4.mul(M, m4.translate(0, w.top + 0.32, 0))); g.lathe([[0.045, 0], [0.06, 0.04], [0, 0.07]], 10, [1, 0.9, 0.75, 1], [0.1, 0, 14, 0], m4.mul(M, m4.mul(m4.translate(0, w.top + 0.33, 0), m4.rotX(Math.PI)))); }
    if (south) for (const [k, hh] of w.arms_h.entries()) rod(g, M, [k ? -0.9 : -0.2, hh, 0], [k ? 0.9 : 0.5, hh, 0], 0.025, C.steel, E.metal);
    if (south) g.box([-0.25, w.boxes_h[0], 0.08], [0.25, w.boxes_h[1], 0.38], C.white, E.paint, M); }
  return G;
}
export function build(ctx) {
  const y = ctx.ground.y, G = gearGeometry(y), items = [], tris = {}, field = () => ctx.fieldLights, I4 = m4.ident();
  // a lit glass is as bright as the lamp behind it: the level of its circuit, seen by the exposure of the picture
  const glow = (sys, k) => () => { const F = field(); if (!F) return { uEmissiveBoost: 0 }; F.tick(); return { uEmissiveBoost: k * Math.sqrt(F.level(sys)) * F.eye()[2] }; };
  const add = (g, uniforms, extra = {}) => { const d = g.data(); items.push({ mesh: new Mesh(d), prog: 'obj', model: I4, bbox: d.bbox, castShadow: true, shadowMaxCascade: 1, uniforms, ...extra }); };
  // the glass of the lamps does not glow itself: it is smaller than a pixel from 150 m on and flashed at random; js/live/lights.js draws the light at every distance
  add(G.r0, { uEmissiveBoost: 0 }); add(G.r1, { uEmissiveBoost: 0 }); add(G.taxi, { uEmissiveBoost: 0 }); add(G.gear, { uEmissiveBoost: 1 }, { shadowMaxCascade: 2 }); for (const k in G) tris[k] = G[k].idx.length / 3;
  socks.length = 0; sizes = new Map(); redo = true;
  for (const [i, w] of SIGNS.wind.entries()) { const k = w.sock + '/' + w.throat; if (!sizes.has(k)) sizes.set(k, { L: w.sock, throat: w.throat, mesh: null }); const Y = y(w.x, w.z), at = [w.x, Y + hang(w), w.z], b = w.sock + 0.6;
    const item = { mesh: null, prog: 'obj', model: I4, bbox: [w.x - b, Y, w.z - b, w.x + b, Y + hang(w) + 1, w.z + b], castShadow: true, shadowMaxCascade: 2, uniforms: w.lit ? glow('windsock', 0.8) : { uEmissiveBoost: 0 } }; socks.push({ item, size: k, at, k: i * 2.4 }); items.push(item); }
  dressSocks(0);
  const n = (k) => SIGNS.wind.filter(w => w.src === k).length;
  return { items, frame: (t) => dressSocks(t), stats: { tris }, solids: solids(), inventory: [
    { element: 'wind cones', count: SIGNS.wind.length, obs: n('obs'), inf: n('inf'), at: SIGNS.wind.map(w => [w.id, w.x, w.z]), src: 'places and heights: laser survey; sizes: AC 150/5345-27F; the one in the south: mast obs, cone inf (chart symbol)' },
    { element: 'weather station', count: SIGNS.station.parts.length, src: 'places and heights obs; which instrument is which inf' }, { element: 'localiser row and hut', count: 1, src: 'place, width and height obs; eight aerials and the size of the hut inf' },
    { element: 'cabinets', count: SIGNS.cabinets.length, src: 'obs; what for: inf' }, { element: 'poles', count: SIGNS.poles.length, src: 'obs; use inf' }, { element: 'reflector posts', count: LIGHTS.taxi.filter(t => t[2] === 'M').length, src: 'obs' }] };
}
export const ABOUT = [
  { what: 'Wind cones, weather station, localiser, poles', src: 'mixed', text: 'They stand where the laser survey found them, at their measured heights. The cones turn and fill with the wind of the weather report. Shapes are plain; which weather instrument is which is assumed.' }];
