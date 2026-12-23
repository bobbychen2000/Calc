// forked from sfo3d@096a917a js/aircraft/flightdeck_inside.js
// sha3d changes: the crew comes last and as a range of its own (crew: [first index, count]), so that a cold aircraft can be drawn without it; no drawn eyes and mouths: dark glasses, or the shadow
// under the brow; heads turned; lighter lining, and pale things under the side windows of the 777.
// What stands behind the flight-deck windows of the 777 and the 787: glareshield, main panel with its displays, pedestal, overhead panel, control
// wheels, seats, sun visors, side consoles, floor, rear wall with its door, and a crew of two as plain figures (white shirt, headset; nobody's likeness).
// Made to be seen from OUTSIDE through the glass, 3 to 150 m away (js/aircraft/flightdeck.js cuts the openings and builds the wall lining, the frames
// and the glass): the corners go into heads, shoulders, headrests, the glareshield's edge and the overhead panel; what no window shows is a flat plate.
//
//   flightdeckInside(spec) -> { pos: Float32Array(3n), nrm: Float32Array(3n), mat: Uint8Array(n), idx: Uint32Array(3t) }
//     metres, x forward from the nose (aft is negative), y up from the body centre line, z starboard. One material per triangle, counter-clockwise seen
//     from the side its normals point to, every corner at least 3 cm under the skin, at most 10,000 triangles. Same input, same result.
//   DECK_MATS: the materials by number (linear colours; day / night = light the surface sends out by itself).
//
// The parts that touch the wall (glareshield, side ledges, floor, rear wall) take their edge from the nose surface and the lower edges of the panes in
// the spec, so another table of outlines moves them along. They close the room downwards: whatever is under the window line cannot be looked into.
//
// Sources. obs = read or measured, inf = my estimate.
//   design eye point (spec.eye)                       obs  Boeing airport planning documents D6-58329-2 and D6-58333, chapter 4.4
//   crew sit 12 cm aft of and 6 cm below it            obs  about, +-10 cm: a 787-9 photographed at SFO (24 Oct 2026) has the pilot's eye at (2.90 aft, 0.77)
//   777: six displays of 8 x 8 in, five across and one under the middle; 787: four of 12 x 9.1 in across, one on the pedestal, a head-up display for
//   each pilot                                                                              public type descriptions; their exact places inf
//   a tablet with a pale page by the 787's side windows    obs  787-9 above: a teal screen of about 24 x 17 cm at (2.28 aft, 0.56), far side; what it is inf
//   dark headrest covers of the 787                    obs  same photograph (may be shade); its two light fittings behind the side window are left out: unknown
//   21 degrees of free view down over the glareshield obs  same planning documents: its rear edge stays below that line
//   everything else (furniture, colours, clothes)     inf
// Pure arithmetic, no WebGL, no page.
import { makeNose } from './flightdeck_nose.js';

export const DECK_MATS = [
  { name: 'lining', rgb: [0.47, 0.455, 0.42], rough: 0.80, metal: 0 },
  { name: 'floor', rgb: [0.05, 0.05, 0.055], rough: 0.95, metal: 0 },
  { name: 'glareshield', rgb: [0.018, 0.018, 0.020], rough: 0.90, metal: 0 },
  { name: 'panel', rgb: [0.07, 0.07, 0.075], rough: 0.60, metal: 0 },
  { name: 'bezel', rgb: [0.012, 0.012, 0.013], rough: 0.35, metal: 0 },
  { name: 'display', rgb: [0.010, 0.014, 0.020], rough: 0.15, metal: 0, day: [0.006, 0.011, 0.015], night: [0.003, 0.005, 0.007] },
  { name: 'keys', rgb: [0.16, 0.16, 0.15], rough: 0.60, metal: 0, night: [0.012, 0.010, 0.006] },
  { name: 'seat', rgb: [0.20, 0.19, 0.18], rough: 0.75, metal: 0 },
  { name: 'seat cover', rgb: [0.42, 0.38, 0.32], rough: 0.95, metal: 0 },
  { name: 'metal', rgb: [0.30, 0.30, 0.31], rough: 0.35, metal: 1 },
  { name: 'dark plastic', rgb: [0.03, 0.03, 0.032], rough: 0.50, metal: 0 },
  { name: 'belt', rgb: [0.15, 0.155, 0.165], rough: 0.75, metal: 0 },
  { name: 'visor', rgb: [0.10, 0.09, 0.07], rough: 0.30, metal: 0 },
  { name: 'shirt', rgb: [0.72, 0.73, 0.75], rough: 0.85, metal: 0 },
  { name: 'epaulette, tie', rgb: [0.012, 0.013, 0.020], rough: 0.80, metal: 0 },
  { name: 'trousers', rgb: [0.015, 0.016, 0.022], rough: 0.85, metal: 0 },
  { name: 'skin A', rgb: [0.45, 0.275, 0.195], rough: 0.55, metal: 0 },
  { name: 'skin B', rgb: [0.27, 0.155, 0.105], rough: 0.55, metal: 0 },
  { name: 'hair', rgb: [0.034, 0.022, 0.015], rough: 0.95, metal: 0 },
  { name: 'headset', rgb: [0.010, 0.010, 0.010], rough: 0.45, metal: 0 },
  { name: 'rear wall, door', rgb: [0.31, 0.30, 0.28], rough: 0.80, metal: 0 },
  // added to the design's list of 21: what the displays show (large plain areas, no readable page), grey hair, the 777's warm grey panels, a dark seat cover
  { name: 'display, sky', rgb: [0.010, 0.014, 0.020], rough: 0.15, metal: 0, day: [0.05, 0.12, 0.20], night: [0.025, 0.060, 0.100] },
  { name: 'display, ground', rgb: [0.010, 0.014, 0.020], rough: 0.15, metal: 0, day: [0.10, 0.055, 0.020], night: [0.050, 0.028, 0.010] },
  { name: 'display, lines', rgb: [0.010, 0.014, 0.020], rough: 0.15, metal: 0, day: [0.10, 0.20, 0.18], night: [0.050, 0.100, 0.090] },
  { name: 'hair, grey', rgb: [0.15, 0.142, 0.134], rough: 0.95, metal: 0 },
  { name: 'panel, warm grey', rgb: [0.105, 0.092, 0.078], rough: 0.60, metal: 0 },
  { name: 'seat cover, dark', rgb: [0.070, 0.066, 0.064], rough: 0.90, metal: 0 },
  // sha3d: what makes the side windows of the 777 lighter than its windscreens on a photograph from ahead, and the eyes of the crew
  { name: 'papers, rail', rgb: [0.40, 0.37, 0.30], rough: 0.80, metal: 0 },
  { name: 'eye sockets', rgb: [0.115, 0.066, 0.046], rough: 0.60, metal: 0 },
].map((m) => ({ day: [0, 0, 0], night: [0, 0, 0], ...m }));
const [LINING, FLOOR, GLARE, PANEL, BEZEL, DISP, KEYS, SEAT, COVER, METAL, DARK, BELT, VISOR, SHIRT, CLOTH, TROUSERS, SKIN_A, SKIN_B, HAIR, HEADSET, WALL, SKY, GROUND, LINES, GREY, WARM, COVER_DARK, CREAM, SOCKET] = DECK_MATS.keys();

// ---------------------------------------------------------------- arithmetic
const DEG = Math.PI / 180, { min, max, abs, sin, cos, hypot, sign } = Math;
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => min(b, max(a, x)), ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixP = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];                                             // a frame: three axes; local (a, b, c) -> o + a R[0] + b R[1] + c R[2]
const loc = (o, R, a, b, c) => [0, 1, 2].map((k) => o[k] + a * R[0][k] + b * R[1][k] + c * R[2][k]);
const turn = (yaw, pitch = 0, roll = 0) => {                                             // nose right, nose up, right ear down (deg)
  const [a, b, c] = [yaw * DEG, pitch * DEG, roll * DEG], f = [cos(a) * cos(b), sin(b), sin(a) * cos(b)], r = [-sin(a), 0, cos(a)], u = cross(r, f);
  return [f, add(u.map((v) => v * cos(c)), r, sin(c)), add(r.map((v) => v * cos(c)), u, -sin(c))];
};
function curve(X, Y) {                                                                    // smooth table (Catmull-Rom slopes, flat beyond the ends)
  const n = X.length, S = X.map((_, i) => { const a = max(0, i - 1), b = min(n - 1, i + 1); return (Y[b] - Y[a]) / (X[b] - X[a]); });
  return (x) => { if (x <= X[0]) return Y[0]; if (x >= X[n - 1]) return Y[n - 1]; let i = 0; while (x > X[i + 1]) i++; const h = X[i + 1] - X[i], t = (x - X[i]) / h, u = 1 - t; return u * u * (1 + 2 * t) * Y[i] + t * t * (3 - 2 * t) * Y[i + 1] + h * t * u * (u * S[i] - t * S[i + 1]); };
}
const bent = (P, n) => { const X = P.map((_, i) => i), f = [0, 1, 2].map((k) => curve(X, P.map((p) => p[k]))), R = []; for (let i = 0; i <= n; i++) { const t = i / n * (P.length - 1); R.push(f.map((g) => g(t))); } return R; };

// ---------------------------------------------------------------- a bag of corners and triangles
class Bag {
  constructor() { this.P = []; this.N = []; this.M = []; this.I = []; }
  get n() { return this.I.length / 3; }
  corner(p, n, m) { this.P.push(p); this.N.push(n); this.M.push(m); return this.P.length - 1; }
  tri(a, b, c) {                                                                          // wound to the side its corners' normals point to; empty ones are dropped
    const { P, N, I } = this, f = cross(sub(P[b], P[a]), sub(P[c], P[a])); if (hypot(...f) < 1e-7) return;
    if (dot(f, add(add(N[a], N[b]), N[c])) < 0) I.push(a, c, b); else I.push(a, b, c);
  }
  /** flat convex face; to = direction it looks in */
  face(Q, m, to) { let n = [0, 0, 0]; for (let i = 0; i < Q.length; i++) n = add(n, cross(Q[i], Q[(i + 1) % Q.length])); n = unit(n); if (dot(n, to) < 0) n = n.map((v) => -v); const k = Q.map((p) => this.corner(p, n, m)); for (let i = 2; i < k.length; i++) this.tri(k[0], k[i - 1], k[i]); return this; }
  /** smooth sheet over rows of points; o.ring: each row is a closed ring; o.to: direction it looks in (without it: away from the middle of each row); o.mat(i, j): material of one mesh */
  grid(R, m, o = {}) {
    const a = R.length, b = R[0].length, nj = o.ring ? b : b - 1, F = R.map((r) => r.map(() => [0, 0, 0]));
    for (let i = 0; i < a - 1; i++) for (let j = 0; j < nj; j++) { const k = (j + 1) % b, p = R[i][j], q = R[i][k], s = R[i + 1][k], t = R[i + 1][j], f = cross(sub(s, p), sub(t, q)); for (const [u, v] of [[i, j], [i, k], [i + 1, k], [i + 1, j]]) F[u][v] = add(F[u][v], f); }
    for (let i = 0; i < a; i++) if (R[i].every((p) => hypot(...sub(p, R[i][0])) < 1e-6)) { const s = F[i].reduce((x, y) => add(x, y)); F[i] = F[i].map(() => s); }   // a pole
    let v = 0; for (let i = 0; i < a; i++) { const c = R[i].reduce((x, y) => add(x, y)).map((q) => q / b); for (let j = 0; j < b; j++) v += dot(F[i][j], o.to || sub(R[i][j], c)); }
    const s = v < 0 ? -1 : 1, id = new Map(), at = (i, j, w) => { const k = (i * b + j) * 64 + w; if (!id.has(k)) id.set(k, this.corner(R[i][j], unit(F[i][j].map((q) => q * s)), w)); return id.get(k); };
    for (let i = 0; i < a - 1; i++) for (let j = 0; j < nj; j++) { const k = (j + 1) % b, w = o.mat ? o.mat(i, j) : m; if (w < 0) continue; const p = at(i, j, w), q = at(i, k, w), r = at(i + 1, k, w), t = at(i + 1, j, w); if ((i + j) & 1) { this.tri(p, q, t); this.tri(q, r, t); } else { this.tri(p, q, r); this.tri(p, r, t); } }
    return this;
  }
  /** round bar along a path; r = radius, [r at each point], or [[across, along up], ...]; k sides */
  tube(path, r, k, m, o = {}) {
    const n = path.length, up = o.up || [0, 1, 0.02], R = path.map((p, i) => { const t = unit(sub(path[min(n - 1, i + 1)], path[max(0, i - 1)])), u = unit(cross(t, up)), v = cross(u, t), q = Array.isArray(r) ? r[i] : r, [a, b] = Array.isArray(q) ? q : [q, q]; return Array.from({ length: k }, (_, j) => { const w = (j + 0.5) / k * 2 * Math.PI; return add(add(p, u, a * cos(w)), v, b * sin(w)); }); });
    this.grid(R, m, { ring: true }); if (o.caps) { this.face(R[0], m, sub(path[0], path[1])); this.face(R[n - 1], m, sub(path[n - 1], path[n - 2])); } return this;
  }
  /** rounded lump: half axes h along the frame R, p > 1 = boxier; nu rings, nv sides, its pole along R[1] */
  lump(o, R, h, nu, nv, m, p = 1) {
    const g = (v) => sign(v) * abs(v) ** (1 / p), rows = []; for (let i = 0; i <= nu; i++) { const a = -Math.PI / 2 + Math.PI * i / nu; rows.push(Array.from({ length: nv }, (_, j) => { const b = (j + 0.5) / nv * 2 * Math.PI, c = i === 0 || i === nu ? 0 : g(cos(a)); return loc(o, R, h[0] * c * g(cos(b)), h[1] * g(sin(a)), h[2] * c * g(sin(b))); })); }
    return this.grid(rows, m, { ring: true });
  }
  /** box with broken edges (44 triangles) or, with r = 0, sharp ones; skip: sides left out, e.g. 'y-' */
  box(o, R, h, r, m, skip = '') {
    const at = (s, k) => loc(o, R, ...s.map((v, a) => v * (h[a] - (a === k ? 0 : r)))), nm = (k, v) => R[k].map((q) => q * v), no = (k, v) => skip.includes('xyz'[k] + (v > 0 ? '+' : '-')), id = {}, S = [-1, 1];
    const vert = (s, k) => { const key = k + ':' + s; return id[key] ??= this.corner(at(s, k), nm(k, s[k]), m); }, quad = (a, b, c, d) => { this.tri(a, b, c); this.tri(a, c, d); };
    for (let k = 0; k < 3; k++) for (const v of S) { if (no(k, v)) continue; const [a, b] = [0, 1, 2].filter((q) => q !== k), c = (p, q) => { const s = [0, 0, 0]; s[k] = v; s[a] = p; s[b] = q; return vert(s, k); }; quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)); }
    if (r) for (let k = 0; k < 3; k++) { const [a, b] = [0, 1, 2].filter((q) => q !== k); for (const p of S) for (const q of S) { if (no(a, p) || no(b, q)) continue; const c = (v, w) => { const s = [0, 0, 0]; s[k] = v; s[a] = p; s[b] = q; return vert(s, w); }; quad(c(-1, a), c(1, a), c(1, b), c(-1, b)); } }
    if (r) for (const x of S) for (const y of S) for (const z of S) if (!no(0, x) && !no(1, y) && !no(2, z)) this.tri(vert([x, y, z], 0), vert([x, y, z], 1), vert([x, y, z], 2));
    return this;
  }
  /** another bag put in place: R, o as in loc() (a mirrored frame is fine), sub = { material: other } */
  put(B, o = [0, 0, 0], R = I3, sub = {}) { const b = this.P.length; for (let i = 0; i < B.P.length; i++) this.corner(loc(o, R, ...B.P[i]), loc([0, 0, 0], R, ...B.N[i]), sub[B.M[i]] ?? B.M[i]); for (let i = 0; i < B.I.length; i += 3) this.tri(b + B.I[i], b + B.I[i + 1], b + B.I[i + 2]); return this; }
  /** first surface met from p in direction d (for belts, ties, epaulettes that lie on the shirt) */
  hit(p, d) {
    let best = Infinity; const { P, I } = this; for (let i = 0; i < I.length; i += 3) { const a = P[I[i]], u = sub(P[I[i + 1]], a), v = sub(P[I[i + 2]], a), h = cross(d, v), q = dot(u, h); if (abs(q) < 1e-12) continue; const s = sub(p, a), x = dot(s, h) / q; if (x < 0 || x > 1) continue; const c = cross(s, u), y = dot(d, c) / q; if (y < 0 || x + y > 1) continue; const t = dot(v, c) / q; if (t > 0 && t < best) best = t; }
    return best < Infinity ? add(p, d, best) : null;
  }
}

// ---------------------------------------------------------------- instruments: o = middle of the face, R = [right, up, out] of the face
function display(B, o, R, w, h, show) {
  const q = (a, b, c, d, z, m) => B.face([loc(o, R, a, c, z), loc(o, R, b, c, z), loc(o, R, b, d, z), loc(o, R, a, d, z)], m, R[2]); w /= 2; h /= 2;
  B.box(loc(o, R, 0, 0, 0.004), R, [w + 0.013, h + 0.013, 0.006], 0, BEZEL, 'z-'); q(-w, w, -h, h, 0.0135, DISP); const z = 0.0165;
  if (show === 'flight') { q(-0.62 * w, 0.42 * w, -0.05 * h, 0.72 * h, z, SKY); q(-0.62 * w, 0.42 * w, -0.72 * h, -0.05 * h, z, GROUND); q(-0.9 * w, -0.72 * w, -0.7 * h, 0.7 * h, z, LINES); q(0.55 * w, 0.75 * w, -0.7 * h, 0.7 * h, z, LINES); }
  if (show === 'map') { const c = [0, -0.62 * h], r = 1.35 * h; for (let i = 0; i < 6; i++) { const a = (-48 + 16 * i) * DEG, b = a + 16 * DEG, p = (t, s) => loc(o, R, c[0] + s * sin(t), c[1] + s * cos(t), z); B.face([p(a, r), p(b, r), p(b, r + 0.05 * h), p(a, r + 0.05 * h)], LINES, R[2]); } q(-0.02 * h, 0.02 * h, -0.6 * h, 0.7 * h, z, LINES); q(-0.95 * w, -0.45 * w, 0.8 * h, 0.9 * h, z, LINES); }
  if (show === 'chart') { q(-0.92 * w, -0.06 * w, -0.85 * h, 0.85 * h, z, LINES); q(0.10 * w, 0.92 * w, -0.85 * h, 0.85 * h, z, LINES); }
  if (show === 'engine') for (const [a, b, c, d] of [[-0.75, -0.15, 0.35, 0.85], [-0.75, -0.15, -0.3, 0.2], [0.2, 0.85, 0.55, 0.65], [0.2, 0.7, 0.3, 0.4], [0.2, 0.8, 0.05, 0.15], [-0.75, 0.6, -0.8, -0.7]]) q(a * w, b * w, c * h, d * h, z, LINES);
}
function keys(B, o, R, w, h, nx, ny, m = KEYS, fill = 0.55, z = 0.006) { const a = w / nx, b = h / ny; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = -w / 2 + (i + 0.5) * a, y = -h / 2 + (j + 0.5) * b, p = a * fill / 2, q = b * fill / 2; B.face([loc(o, R, x - p, y - q, z), loc(o, R, x + p, y - q, z), loc(o, R, x + p, y + q, z), loc(o, R, x - p, y + q, z)], m, R[2]); } }

// ---------------------------------------------------------------- seat and crew. Origin = the eyes of the person in it, x forward, y up, z to the right
const backAt = (y) => -0.198 + (-0.28 - y) * 0.2126;                                      // front of the backrest: leans back 12 degrees
function seat(floor, cover) {                                                                   // floor = its height under the eyes (negative)
  const B = new Bag(), rows = [], C = 18;
  for (const [y, w, d] of [[-0.80, 0.20, 0.030], [-0.785, 0.235, 0.048], [-0.68, 0.247, 0.055], [-0.52, 0.247, 0.055], [-0.36, 0.243, 0.050], [-0.25, 0.232, 0.046], [-0.185, 0.212, 0.042], [-0.150, 0.180, 0.033], [-0.135, 0.120, 0.012]]) {
    const x = backAt(y) - 0.052; rows.push(Array.from({ length: C }, (_, j) => { const a = (j + 0.5) / C * 2 * Math.PI, g = (v) => sign(v) * abs(v) ** 0.55, c = g(cos(a)), s = g(sin(a)); return [x + d * c + (c > 0 ? 0.030 * ease((abs(s) - 0.55) / 0.45) - 0.008 : 0), y + 0.2126 * d * c, w * s]; }));
  }
  B.grid(rows, SEAT, { ring: true, mat: (i, j) => { const a = (j + 1) / C * 2 * Math.PI; return cos(a) > 0.25 && i < 7 ? cover : SEAT; } }).face(rows[8], SEAT, [0, 1, 0]);
  const H = [[0.977, -0.2126, 0], [0.2126, 0.977, 0], [0, 0, 1]].map(unit), hr = [-0.262, -0.025, 0];
  B.lump(hr, H, [0.044, 0.088, 0.135], 7, 14, cover, 2.2); for (const s of [-1, 1]) B.tube([[-0.262, -0.18, 0.06 * s], [-0.262, -0.08, 0.06 * s]], 0.008, 4, METAL);
  B.box([0.095, -0.800, 0], I3, [0.245, 0.055, 0.245], 0.030, cover, 'y-').box([0.075, -0.865, 0], I3, [0.225, 0.022, 0.215], 0, DARK, 'y+').box([0.05, (floor - 0.88) / 2, 0], I3, [0.16, (-0.88 - floor) / 2, 0.13], 0, DARK, 'y+y-');
  for (const s of [-1, 1]) B.box([-0.02, -0.505, 0.285 * s], I3, [0.165, 0.021, 0.027], 0.012, SEAT);
  return B;
}
// head: outline of the profile (front, back) and half width by height above the eyes; the ears are under the headset
const HY = [-0.118, -0.110, -0.092, -0.072, -0.052, -0.030, 0, 0.026, 0.050, 0.074, 0.094, 0.108, 0.115];
const HF = curve(HY, [-0.040, -0.016, 0.000, 0.005, 0.004, 0.000, -0.004, 0.007, 0.004, -0.010, -0.034, -0.064, -0.100]);
const HB = curve(HY, [-0.110, -0.125, -0.150, -0.165, -0.176, -0.186, -0.193, -0.196, -0.193, -0.182, -0.162, -0.134, -0.100]);
const HW = curve(HY, [0.020, 0.036, 0.049, 0.057, 0.063, 0.068, 0.072, 0.075, 0.075, 0.069, 0.055, 0.034, 0.000]);
const NOSE = curve([-0.056, -0.046, -0.036, -0.012, 0.012, 0.03], [0, 0.013, 0.022, 0.013, 0.004, 0]);
function headAt(y, f, off = 0) {                                                          // f = degrees from straight ahead
  const a = f * DEG, c = cos(a), s = sin(a), xc = -0.098, e = c > 0 ? HF(y) - xc : xc - HB(y), g = (v, p) => sign(v) * abs(v) ** p, sock = Math.exp(-(((abs(f) - 24) / 11) ** 2) - ((y - 0.001) / 0.014) ** 2);
  const k = 1 + off / max(0.03, hypot(e * c, HW(y) * s)); return [xc + (g(c, 0.92) * e * k) + (NOSE(y) * Math.exp(-((f / 9.5) ** 2)) - 0.007 * sock) * (c > 0 ? 1 : 0), y + (y > 0.09 ? off * (y - 0.09) / 0.025 : 0), g(s, 0.92) * HW(y) * k];
}
const HA = [0, 6, 13, 22, 34, 50, 70, 92, 116, 140, 162], RING = [...HA, 180, ...HA.slice(1).reverse().map((v) => -v)], LOCKS = Array.from({ length: 30 }, (_, i) => (i <= 15 ? i * 12 : i * 12 - 360));
function head(o) {
  const B = new Bag(), sk = o.skin;
  B.grid([-0.118, -0.108, -0.090, -0.074, -0.060, -0.048, -0.036, -0.018, 0, 0.018, 0.034, 0.055, 0.075, 0.095, 0.108, 0.115].map((y) => RING.map((f) => headAt(y, f))), sk, { ring: true });
  // hair: a shell over the skull whose edge runs forehead, temple, over the ear, neck
  const L = curve([0, 25, 45, 62, 74, 88, 100, 125, 180], o.long ? [0.076, 0.073, 0.060, 0.040, 0.016, 0.000, -0.010, -0.050, -0.072] : [0.080, 0.078, 0.068, 0.047, 0.020, 0.006, 0.000, -0.045, -0.066]), T = o.long ? 0.026 : 0.022, rows = [], tuft = (f, a, b) => sin(f * a * DEG + 1.3) * 0.6 + sin(f * b * DEG + 4.1) * 0.4;   // (fuller than the skull, its edge and its surface uneven: a smooth thin shell looked like a bathing cap)
  for (const [t, k] of [[0, 0.12], [0.05, 0.62], [0.22, 0.95], [0.45, 1], [0.70, 1], [0.88, 1], [1, 1]]) rows.push(LOCKS.map((f) => { const g = f * 0.96 + 4 * sin(t * 5), y0 = L(abs(f)) + (abs(f) < 100 ? 0.0060 : 0.003) * tuft(f, 11, 17); return headAt(mix(y0, 0.115, t), f, T * k * (1 + (t < 1 ? 0.16 : 0) * tuft(g, 7, 13))); }));
  B.grid(rows, o.hair, { ring: true }); if (o.long) B.lump([-0.222, 0.018, 0], I3, [0.040, 0.044, 0.044], 6, 9, o.hair);
  // eyes: sunglasses, or the shadow under the brow; nobody's likeness (a mouth and drawn eyes made them dolls)
  const patch = (Y, m, off, F = [9, 16, 25, 34, 41]) => { for (const e of [-1, 1]) B.grid(Y.map((row) => F.map((f, i) => headAt(row[i], f * e, off))), m, { to: [1, 0, 0.3 * e] }); };
  if (o.eyes === 'glasses') { patch([[-0.012, -0.020, -0.023, -0.020, -0.008], [-0.001, -0.002, -0.002, -0.001, 0.001], [0.013, 0.015, 0.015, 0.014, 0.010]], HEADSET, 0.008); B.tube([-46, -30, -9, 0, 9, 30, 46].map((f) => headAt(0.013, f, 0.0085)), 0.0022, 4, HEADSET, { up: [0, 1, 0] }); for (const e of [-1, 1]) B.tube([headAt(0.013, 46 * e, 0.0085), headAt(0.012, 80 * e, 0.007)], 0.0026, 4, HEADSET, { up: [0, 1, 0] }); }
  else patch([[-0.004, -0.009, -0.011, -0.009, -0.002], [0.002, 0.002, 0.002, 0.002, 0.003], [0.008, 0.013, 0.015, 0.014, 0.009]], SOCKET, 0.0045);
  // headset: two cups, a band over the top, the microphone on the left
  for (const s of [-1, 1]) { const c = [-0.100, -0.004, 0]; B.grid([[0.066, 0.036], [0.078, 0.040], [0.094, 0.038], [0.103, 0.026], [0.105, 0]].map(([z, r]) => Array.from({ length: 10 }, (_, j) => { const a = (j + 0.5) / 10 * 2 * Math.PI; return [c[0] + 0.85 * r * cos(a), c[1] + r * sin(a), s * z]; })), HEADSET, { to: [0, 0, s], ring: true }); }
  const up = o.long ? 0.021 : 0.018; B.tube([-1, -0.86, -0.6, -0.3, 0, 0.3, 0.6, 0.86, 1].map((t) => { const a = t * 78 * DEG; return [-0.100, -0.012 + (0.137 + up) * cos(a), (0.090 + up) * sin(a) / sin(78 * DEG)]; }), [0.013, 0.014, 0.016, 0.019, 0.020, 0.019, 0.016, 0.014, 0.013].map((w, i) => [[0.007, 0.007, 0.008, 0.010, 0.011, 0.010, 0.008, 0.007, 0.007][i], w]), 6, HEADSET, { up: [1, 0, 0] });
  B.tube(bent([[-0.090, -0.020, -0.098], [-0.040, -0.060, -0.086], [0.006, -0.080, -0.048], [0.021, -0.080, -0.020]], 6), 0.0035, 4, HEADSET).lump([0.021, -0.080, -0.014], I3, [0.008, 0.008, 0.014], 4, 6, HEADSET);
  return B;
}
// two-part limb: joint so that both parts keep their length, bent towards `to`
function elbow(a, c, la, lb, to) { const d = sub(c, a), l = min(hypot(...d), (la + lb) * 0.995), u = unit(d), x = (la * la - lb * lb + l * l) / (2 * l), h = Math.sqrt(max(0, la * la - x * x)), w = unit(add(to, u, -dot(to, u))); return add(add(a, u, x), w, h); }
function arm(B, s, wrist, palm, sk) {                                                     // short sleeve, bare forearm, a closed hand
  const a = [-0.105, -0.248, 0.188 * s], e = elbow(a, wrist, 0.285, 0.255, [-0.25, -0.6, 0.75 * s]), up = [0.1, 0.2, s], P = [add(a, [-0.004, 0.022, -0.045 * s]), a, mixP(a, e, 0.3), mixP(a, e, 0.58), mixP(a, e, 0.74), mixP(a, e, 0.745)];
  P[0] = add(P[0], [0, 0.012, 0]); B.tube(P, [[0.052, 0.045], [0.066, 0.064], [0.062, 0.060], [0.058, 0.057], [0.060, 0.058], [0.044, 0.042]], 10, SHIRT, { up });
  B.tube([mixP(a, e, 0.70), mixP(a, e, 0.9), add(e, unit(sub(e, mixP(a, wrist, 0.5))), 0.004), mixP(e, wrist, 0.12), mixP(e, wrist, 0.35), mixP(e, wrist, 0.7), wrist], [0.044, 0.041, 0.041, 0.043, 0.041, 0.032, [0.028, 0.023]], 8, sk, { up });
  const f = unit(sub(palm, wrist)), r = unit(cross(f, [0, 1, 0.01])), h = mixP(wrist, palm, 0.62); B.lump(h, [f, cross(r, f), r], [0.062, 0.026, 0.040], 5, 8, sk, 1.25);
}
function pilot(o) {                                                                       // o: { skin, hair, long, stripes, look: [yaw, pitch, roll], left: [wrist, palm], right: [wrist, palm], floor }
  const B = new Bag(), k = 16, sec = [[-0.76, 0.045, 0.150, 0.110], [-0.70, 0.030, 0.178, 0.130], [-0.60, 0.012, 0.166, 0.127], [-0.50, -0.012, 0.162, 0.120], [-0.41, -0.036, 0.172, 0.122], [-0.325, -0.060, 0.180, 0.122], [-0.262, -0.080, 0.180, 0.112], [-0.218, -0.094, 0.168, 0.095], [-0.190, -0.103, 0.140, 0.078], [-0.168, -0.107, 0.100, 0.064], [-0.150, -0.106, 0.066, 0.058], [-0.138, -0.104, 0.054, 0.053]];
  const belly = (y, a) => cos(a) > 0 ? 0.014 * Math.exp(-(((y + 0.56) / 0.10) ** 2)) * (o.long ? 0 : 1) : 0;
  B.grid(sec.map(([y, x, w, d]) => Array.from({ length: k }, (_, j) => { const a = j / k * 2 * Math.PI, g = (v) => sign(v) * abs(v) ** 0.84; return [x + (d + belly(y, a)) * g(cos(a)), y, w * g(sin(a))]; })), SHIRT, { ring: true });
  arm(B, -1, ...o.left, o.skin); arm(B, 1, ...o.right, o.skin);
  // epaulettes with their bars, shoulder belts, tie: laid on the shirt's own formula, so that no facet of it cuts through them
  const front = (y, z) => { let i = 0; while (i < sec.length - 2 && y > sec[i + 1][0]) i++; const t = clamp((y - sec[i][0]) / (sec[i + 1][0] - sec[i][0]), 0, 1), [, x, w, d] = sec[i].map((v, j) => mix(v, sec[i + 1][j], t)), c = max(0, 1 - (abs(z) / w) ** (2 / 0.84)) ** 0.42; return x + (d + belly(y, 0) * c) * c; };
  const strip = (P, m, off, more = []) => B.grid([-1, 0, 1].map((k) => [...more.map(([x, y, z, w]) => [x, y, z + k * w]), ...P.map(([y, z, w]) => [front(y, z + k * w) + off + (k ? 0 : 0.0015), y, z + k * w])]), m, { to: [1, 0.3, 0] });
  for (const s of [-1, 1]) {
    const Z = [0.100, 0.125, 0.150, 0.175, 0.200, 0.222], top = Z.map((z) => max(...[-0.128, -0.106, -0.084].map((x) => B.hit([x, 0, s * z], [0, -1, 0])?.[1] ?? -9))), y = Z.map((z, i) => { let q = top[i]; for (let j = 0; j < i; j++) for (let k = i + 1; k < 6; k++) q = max(q, mix(top[j], top[k], (z - Z[j]) / (Z[k] - Z[j]))); return q + 0.003; });
    B.grid([-0.133, -0.129, -0.106, -0.083, -0.079].map((x, i) => Z.map((z, j) => [x - 0.004 * j / 5, y[j] - [0.010, 0.001, 0, 0.001, 0.010][i], s * z])), CLOTH, { to: [0, 1, 0] });
    for (let i = 0; i < o.stripes; i++) { const j = 4.6 - 0.42 * i, z = mix(0.100, 0.222, j / 5), a = Math.floor(j), h = mix(y[a], y[min(5, a + 1)], j - a) + 0.0025; B.face([[-0.130, h, s * (z - 0.0035)], [-0.084, h, s * (z - 0.0035)], [-0.084, h, s * (z + 0.0035)], [-0.130, h, s * (z + 0.0035)]], METAL, [0, 1, 0]); }
    strip([-0.197, -0.23, -0.27, -0.32, -0.38, -0.44, -0.50, -0.56, -0.62].map((y) => [y, s * mix(0.098, 0.040, ease((-0.19 - y) / 0.45)), 0.021]), BELT, 0.006, [-0.175, -0.125, -0.075].map((x) => { const z = s * 0.095; return [x, max(...[-0.021, 0, 0.021].map((d) => B.hit([x, 0, z + d], [0, -1, 0])?.[1] ?? -0.19)) + 0.004, z, 0.021]; }));
  }
  if (!o.long) strip([[-0.166, 0.010], [-0.182, 0.014], [-0.198, 0.012], [-0.25, 0.016], [-0.32, 0.022], [-0.40, 0.028], [-0.48, 0.034], [-0.54, 0.038], [-0.575, 0.004]].map(([y, w]) => [y, 0, w]), CLOTH, 0.007);
  B.tube([[-0.107, -0.200, 0], [-0.105, -0.140, 0], [-0.098, -0.085, 0]], [0.053, 0.051, 0.052], 10, o.skin, { up: [1, 0, 0] });
  const col = (r, y, tilt) => Array.from({ length: 13 }, (_, j) => { const a = (24 + 26 * j) * DEG; return [-0.105 + r * cos(a), y - tilt * cos(a), r * sin(a)]; }); B.grid([col(0.079, -0.172, 0.018), col(0.066, -0.132, 0.020), col(0.059, -0.134, 0.018)], SHIRT, { to: [0, 0.001, 0], mat: () => SHIRT });
  for (const s of [-1, 1]) B.tube([[-0.02, -0.690, 0.085 * s], [0.18, -0.672, 0.098 * s], [0.42, -0.640, 0.125 * s], [0.50, -0.690, 0.125 * s], [0.52, -0.86, 0.120 * s], [0.50, o.floor + 0.05, 0.120 * s]], [0.090, 0.082, 0.066, 0.058, 0.055, 0.042], 8, TROUSERS, { up: [0.3, 0.3, 1] });
  B.put(head(o), [0, 0, 0].map((_, i) => { const R = turn(...o.look), c = [-0.098, -0.09, 0]; return c[i] - (R[0][i] * c[0] + R[1][i] * c[1] + R[2][i] * c[2]); }), turn(...o.look));   // turned about the top of the neck
  return B;
}

// ---------------------------------------------------------------- the two flight decks (metres from the eye point E unless said otherwise; all inf)
const DECKS = {
  b788: { panel: PANEL, cover: COVER_DARK, hood: 0.12, drop: 0.035, lip: 0.65, lipY: -0.335, disp: [0.305, 0.231], across: [[-0.605, 'flight'], [-0.262, 'map'], [0.262, 'map'], [0.605, 'flight']], under: 'engine', hud: true, tablets: true, compass: false, overhead: [[0.14, 0.305], [-0.62, 0.585]], ledge: 0.17 },
  b77w: { panel: WARM, cover: COVER, hood: 0.07, drop: 0.095, lip: 0.64, lipY: -0.305, disp: [0.203, 0.203], across: [[-0.615, 'flight'], [-0.382, 'map'], [0, 'engine'], [0.382, 'map'], [0.615, 'flight']], under: 'engine', hud: false, tablets: false, compass: true, pale: true, overhead: [[0.16, 0.315], [-0.64, 0.645]], ledge: 0.17 },
};

export function flightdeckInside(spec) {
  const T = DECKS[/^b78/.test(spec.key) ? 'b788' : 'b77w'], N = makeNose(spec), B = new Bag(), E = spec.eye, ex = E[0], ey = E[1], ez = E[2], floor = spec.floor, rear = spec.rear, GAP = 0.036;
  const wall = (x, y, d = GAP) => N.halfWidth(-x, y, d) ?? 0;                            // half width of the room at (x forward, y)
  // --- lower edge of the windows seen from the middle of the room, by azimuth (deg from ahead); everything that touches the wall runs a hand below it
  const ax = ex - 0.62, edge = new Float64Array(181).fill(NaN);
  for (const p of spec.panes) p.xyz.forEach((q, i) => { const r = p.xyz[(i + 1) % p.xyz.length], a = Math.atan2(q[2], q[0] - ax) / DEG, b = Math.atan2(r[2], r[0] - ax) / DEG; for (let k = Math.ceil(min(a, b)); k <= max(a, b); k++) { const t = abs(b - a) < 1e-9 ? 0 : (k - a) / (b - a), y = mix(q[1], r[1], clamp(t, 0, 1)); if (k >= 0 && k <= 180 && !(y >= edge[k])) edge[k] = y; } });
  let last = -1; for (let k = 0; k <= 180; k++) if (edge[k] === edge[k]) { for (let j = last + 1; j < k; j++) edge[j] = last < 0 ? edge[k] : mix(edge[last], edge[k], (j - last) / (k - last)); last = k; } let low = Infinity; for (let k = 0; k <= 180; k++) { if (k > last) edge[k] = edge[last]; if (k > 45) edge[k] = low = min(low, edge[k]); }
  const sill = (a) => { a = abs(a); let s = 0, n = 0; for (let k = -8; k <= 8; k++) { const q = clamp(abs(a + k), 0, 180), i = min(179, Math.floor(q)); s += mix(edge[i], edge[i + 1], q - i); n++; } return s / n - 0.055; };
  const rim = (a) => { const y = sill(a), d = [cos(a * DEG), 0, sin(a * DEG)]; let lo = 0, hi = 4; for (let i = 0; i < 40; i++) { const t = (lo + hi) / 2, p = [ax + t * d[0], y, t * d[2]], x = -p[0]; if (x > N.range[0] && x < N.range[1] && y < N.crown(x) && N.chart(p).depth > GAP) lo = t; else hi = t; } return [ax + lo * d[0], y, lo * d[2]]; };

  // --- glareshield: from the skin under the windshields to a rolled rear edge, its ends drop to the side ledges; the panel hangs under it
  const xl = ex + T.lip, yl = ey + T.lipY; let a0 = 0, a1 = 90; for (let i = 0; i < 40; i++) { const m = (a0 + a1) / 2; if (rim(m)[0] > xl) a0 = m; else a1 = m; }
  const end = rim(a0), rows = [[], [], [], [], [], [], [], [], []], nv = 28; for (let j = 0; j <= nv; j++) {
    const v = -1 + 2 * j / nv, f = rim(v * a0), w = abs(v), y = mix(yl, end[1] + 0.004, ease((w - 0.60) / 0.40)) - 0.012 * v * v, l = [xl, y, v * end[2]], s = 1 - 0.35 * ease((w - 0.8) / 0.2);
    [0, 0.3, 0.6, 0.85, 0.97].forEach((t, i) => rows[i].push([mix(f[0], l[0], t), mix(f[1], l[1], 1 - (1 - t) ** 1.6), mix(f[2], l[2], t)]));
    rows[5].push([xl - 0.016 * s, y - 0.006, l[2]]); rows[6].push([xl - 0.024 * s, y - 0.024, l[2]]); rows[7].push([xl - 0.012 * s, y - 0.040, l[2]]); rows[8].push([xl + T.hood * (1 - w ** 6), y - 0.052, l[2] * 0.985]);
  }
  for (const r of rows) for (const p of r) p[2] = sign(p[2]) * min(abs(p[2]), wall(p[0], p[1]));
  B.grid(rows, GLARE, { to: [-0.2, 1, 0] });
  // the panel: leans away from the crew at the top, 12 degrees; then straight down to the floor
  const top = rows[8], pb = floor + 0.36, lean = Math.tan(12 * DEG), face = [top, ...[0.5, 1].map((t) => top.map((p) => { const y = mix(p[1], pb, t), x = p[0] - (p[1] - y) * lean; return [x, y, sign(p[2]) * min(abs(p[2]) * mix(1, 1.05, t), wall(x, y, 0.05))]; }))], foot = face[2].map((p) => [p[0], floor + 0.002, p[2]]);
  B.grid(face, T.panel, { to: [-1, 0, 0] }).grid([face[2], foot], DARK, { to: [-1, 0, 0] });
  const PR = [[0, 0, 1], unit([lean, 1, 0]), unit([-1, lean, 0])], onPanel = (z, y, d = 0) => [top[nv / 2][0] - (top[nv / 2][1] - y) * lean - d, y, z], dy = top[nv / 2][1] - T.drop - T.disp[1] / 2;
  for (const [z, s] of T.across) display(B, onPanel(z, dy, 0.002), PR, ...T.disp, s);
  if (T.hud) display(B, onPanel(0, dy + 0.05, 0.002), PR, 0.10, 0.10, 'flight');                     // standby instrument
  B.box([xl + 0.045, yl - 0.022, 0], I3, [0.060, 0.036, 0.330], 0.010, GLARE, 'y-'); B.face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [xl - 0.0165, yl - 0.022 + 0.024 * b, 0.318 * a]), T.panel, [-1, 0, 0]); keys(B, [xl - 0.015, yl - 0.022, 0], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], 0.60, 0.040, 12, 2);

  // --- side ledges under the side windows down to the floor, floor, rear wall with its door
  const xs = []; for (let i = 0; i <= 11; i++) xs.push(mix(xl, rear + 0.012, i / 11)); const back = rear + 0.012, side = (x) => sill(Math.atan2(wall(x, end[1]), x - ax) / DEG);
  const LG = xs.map((x) => { const y = side(x), z = wall(x, y), w = mix(0.03, T.ledge, ease((xl - x) / 0.35)); return [x, y, z, z - w]; });
  for (const s of [-1, 1]) {
    B.grid([LG.map(([x, y, z]) => [x, y, s * z]), LG.map(([x, y, , i]) => [x, y - 0.006, s * (i + 0.02)]), LG.map(([x, y, , i]) => [x, y - 0.024, s * i])], DARK, { to: [0, 1, 0] });
    B.grid([LG.map(([x, y, , i]) => [x, y - 0.024, s * i]), LG.map(([x, , , i]) => [x, floor, s * i])], T.panel, { to: [0, 0, -s] });
  }
  // under the side windows of the 777: a clip with papers, a pale rail along the wall behind the last window [seen on a photograph from ahead, places inf]; beside the captain a dark round-edged flight
  // case, a little askew [inf] (a cream one on both sides was the brightest thing in the windows; from the side pane 3 is dark on photographs)
  if (T.pale) for (const s of [-1, 1]) {
    if (s < 0) { const c = ex - 0.50, y = side(c), z = wall(c + 0.17, y + 0.21) - 0.125, R = turn(-14); B.lump([c, y + 0.100, -z], R, [0.150, 0.104, 0.068], 8, 12, WARM, 5).tube([[-0.05, 0.095], [-0.04, 0.122], [0.04, 0.122], [0.05, 0.095]].map(([a, b]) => loc([c, y + 0.100, -z], R, a, b, 0)), 0.008, 5, DARK, { up: [0, 0, 1] }); }
    const p = ex + 0.10, q = side(p), w = wall(p + 0.10, q + 0.17) - 0.105, R = turn(s * 25, 62); B.box([p, q + 0.075, s * w], [R[0], R[1], R[2]], [0.105, 0.003, 0.070], 0, CREAM);
    const r = rear + 0.55, e = side(r); B.tube([0.06, 0.22, 0.40, 0.56].map((h) => [r, e + h, s * (wall(r, e + h) - 0.030)]), 0.012, 5, CREAM, { up: [1, 0, 0] });
  }
  B.grid([LG.map(([x, , , i]) => [x, floor, -i]), LG.map(([x, , , i]) => [x, floor, i])], FLOOR, { to: [0, 1, 0] });
  { const yc = N.crown(-back) - GAP, Y = [floor]; for (let i = 1; i < 20; i++) Y.push(mix(floor, yc - 0.004, sin(i / 20 * Math.PI / 2))); Y.push(yc - 0.004); const W = Y.map((y) => [y, wall(back, y)]); B.grid([W.map(([y, w]) => [back, y, -w]), W.map(([y]) => [back, y, 0]), W.map(([y, w]) => [back, y, w])], WALL, { to: [1, 0, 0] }); }
  const q = (x, a, b, c, d, m) => B.face([[x, c, a], [x, c, b], [x, d, b], [x, d, a]], m, [1, 0, 0]), dt = floor + 1.86, xw = back + 0.006;
  q(xw, -0.345, 0.345, floor + 0.02, dt + 0.025, DARK); q(xw + 0.006, -0.325, 0.325, floor + 0.03, dt, WALL); q(xw + 0.012, 0.23, 0.29, floor + 0.95, floor + 1.00, METAL); q(xw + 0.012, -0.015, 0.015, floor + 1.50, floor + 1.53, HEADSET);
  for (const s of [-1, 1]) { const a = 0.50 * s, b = 1.35 * s, lo = min(a, b), hi = max(a, b); q(xw, lo, hi, floor + 0.55, floor + 1.70, T.panel); if (s > 0) keys(B, [xw + 0.002, floor + 1.30, (lo + hi) / 2], [[0, 0, 1], [0, 1, 0], [1, 0, 0]], 0.74, 0.60, 10, 6, PANEL, 0.28, 0.004); else q(xw + 0.004, lo + 0.05, hi - 0.05, floor + 0.98, floor + 1.62, WALL); q(xw + 0.004, lo + 0.05, hi - 0.05, floor + 0.62, floor + 0.90, WALL); }

  // --- pedestal with the lower display, levers and radio keys
  const pt = floor + 0.68, px = ex - 0.38, pf = onPanel(0, pt)[0], W2 = 0.24; B.box([(pf + px) / 2, (floor + pt) / 2, 0], I3, [(pf - px) / 2, (pt - floor) / 2, W2], 0.012, T.panel, 'y-x+');
  { const sl = 38 * DEG, a = [pf - 0.10, pt + 0.070, 0], R = [[0, 0, 1], [sin(sl), cos(sl), 0], [-cos(sl), sin(sl), 0]].map(unit); R[1] = [cos(sl), sin(sl), 0]; R[2] = [-sin(sl), cos(sl), 0]; B.box(loc(a, R, 0, 0, -0.06), R, [W2 - 0.002, 0.15, 0.055], 0.008, T.panel, 'z-'); display(B, a, R, ...(T.hud ? [0.305, 0.20] : [0.203, 0.203]), T.under); if (!T.hud) for (const s of [-1, 1]) keys(B, loc(a, R, 0.165 * s, 0, 0), R, 0.10, 0.20, 3, 6, KEYS, 0.55); }
  const flat = [[0, 0, 1], [1, 0, 0], [0, 1, 0]]; keys(B, [px + 0.16, pt, 0], flat, 0.42, 0.26, 9, 5);
  for (const s of [-1, 1]) { const b = [ex + 0.13, pt - 0.02, 0.040 * s], h = add(b, [0.075, 0.165, 0]); B.tube([b, h], [[0.006, 0.014], [0.006, 0.012]], 4, METAL, { up: [1, 0, 0] }).box(h, I3, [0.018, 0.020, 0.030], 0.007, DARK); B.tube([[ex + 0.10, pt - 0.02, 0.15 * s], [ex + 0.08 - 0.05 * s, pt + 0.09, 0.15 * s]], 0.007, 4, METAL).box([ex + 0.08 - 0.05 * s, pt + 0.095, 0.15 * s], I3, [0.012, 0.012, 0.020], 0.005, DARK, 'y-'); }
  B.box([ex + 0.13, pt + 0.012, 0], I3, [0.13, 0.016, 0.20], 0.010, DARK, 'y-');

  // --- control columns
  for (const s of [-1, 1]) { const h = [ex + 0.32, ey - 0.435, s * ez], w = [[0.030, 0.095, 0.150], [0.012, 0.060, 0.172], [0, 0.005, 0.176], [0, -0.055, 0.150], [0, -0.070, 0.090], [0, -0.055, 0]], P = [...w, ...w.slice(0, 5).reverse().map(([a, b, c]) => [a, b, -c])]; B.tube(bent(P.map((p) => add(h, p)), 16), 0.0145, 6, DARK, { up: [1, 0.1, 0], caps: true }).box(add(h, [0.005, -0.050, 0]), I3, [0.022, 0.034, 0.050], 0.010, DARK); B.tube([add(h, [0.02, -0.06, 0]), add(h, [0.10, -0.35, 0]), [h[0] + 0.16, floor, h[2]]], [0.026, 0.032, 0.034], 6, DARK, { up: [0, 0, 1] }); }

  // --- overhead panel: two boards that climb aft, three columns of small panels with their switches
  { const [f, a] = T.overhead.map(([x, y]) => [ex + x, ey + y, 0]), d = unit(sub(a, f)), len = hypot(...sub(a, f)), out = unit([d[1], -d[0], 0]), nn = out[1] < 0 ? out : out.map((v) => -v), R = [[0, 0, 1], d, nn], m = mixP(f, a, 0.5);
    B.box(loc(m, R, 0, 0, -0.025), R, [0.30, len / 2, 0.025], 0.012, T.panel);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) { const o = loc(m, R, (i - 1) * 0.192, (j - 2) * len * 0.192, 0), w = 0.178, h = len * 0.174; B.face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => loc(o, R, u * w / 2, v * h / 2, 0.004)), DARK, nn); keys(B, o, R, w * 0.86, h * 0.72, 4, (i + j) % 2 ? 2 : 3, (i * 2 + j) % 5 === 1 ? LINING : KEYS, 0.42, 0.009); }
    if (T.hud) for (const s of [-1, 1]) {                                                 // head-up display: projector over the head, arms, and the thin rim of the clear combiner
      const c = [ex + 0.25, ey + 0.035, s * ez], u = unit([0.34, 0.94, 0]), r = [0, 0, 1], k = (a, b) => add(add(c, r, a), u, b), L = [[-0.120, -0.160], [-0.128, 0.040], [-0.105, 0.062], [0.105, 0.062], [0.128, 0.040], [0.120, -0.160], [0.100, -0.174], [-0.100, -0.174]].map(([a, b]) => k(a, b)); B.tube([...L, L[0]], [0.002, 0.003, 0.0045, 0.0045, 0.003, 0.002, 0.002, 0.002, 0.002], 4, DARK, { up: [1, -0.3, 0.1] });
      B.box([ex - 0.03, ey + 0.262, s * ez], turn(0, -14), [0.150, 0.036, 0.085], 0.014, DARK); for (const t of [-1, 1]) B.tube([[ex + 0.08, ey + 0.235, s * ez + 0.070 * t], k(0.095 * t, 0.062)], 0.007, 4, DARK, { up: [0, 0, 1] });
    }
  }
  // --- sun visors folded up over the windshields, dark grab handles on the posts (pale ones stood out as bright brackets from the side), the 777's compass
  for (const s of [-1, 1]) {
    const p = spec.panes[0], hi = Math.max(...p.xyz.map((v) => v[1])), C = p.xyz.filter((v) => v[1] > hi - 0.10), z0 = min(...C.map((v) => v[2])) + 0.10, z1 = max(...C.map((v) => v[2])) - 0.06, up = (z, k, d) => { const c = C.reduce((a, b) => abs(b[2] - z) < abs(a[2] - z) ? b : a), h = N.chart(c), g = N.point(h.x + 0.02 + 0.155 * k, h.th * (1 - 0.18 * k), -d); return [g[0], g[1], s * g[2]]; }, Z = [0, 0.33, 0.67, 1].map((t) => mix(z0, z1, t));
    B.grid([0, 0.5, 1].map((k) => Z.map((z) => up(z, k, 0.085))), VISOR, { to: [-0.6, -0.8, 0] }).tube(Z.map((z) => up(z, -0.03, 0.080)), 0.007, 4, DARK, { up: [1, 1, 0] });
    if (spec.panes[1]) { const a = p.xyz, b = spec.panes[1].xyz, post = (y) => { const f = (Q, w) => Q.filter((v) => abs(v[1] - y) < 0.03).reduce((m, v) => w * v[0] < w * m[0] ? v : m); const l = f(a, 1), r = f(b, -1), h = N.chart(mixP(l, r, 0.5)); return (d) => { const g = N.point(h.x, h.th, -d); return [g[0], g[1], s * g[2]]; }; }, lo = post(mix(p.centre[1], p.centre[1] + 0.12, 0.2)), hi2 = post(p.centre[1] + 0.20); B.tube([lo(0.045), lo(0.095), hi2(0.095), hi2(0.045)], 0.011, 5, DARK, { up: [0.3, 0.2, 1] }); }
  }
  if (T.tablets) { const b = spec.panes[1].xyz.reduce((m, v) => v[0] > m[0] ? v : m); for (const s of [-1, 1]) {
    const x = b[0] - 0.12, y = b[1] + 0.145, a = 48 * DEG, o = [x, y, s * wall(x + 0.08, y + 0.08, 0.115)], R = [[-sin(a) * s, 0, cos(a)], [0, 1, 0], [-cos(a), 0, -s * sin(a)]]; display(B, o, R, 0.200, 0.140, 'chart'); B.box(loc(o, R, 0, 0, -0.004), R, [0.110, 0.080, 0.004], 0, DARK, 'z+').tube([o, [x + 0.02, y - 0.05, s * wall(x + 0.02, y - 0.05, 0.05)]], 0.010, 4, DARK);
  } }
  if (T.compass) { const p = spec.panes[0].xyz.reduce((a, b) => (b[2] < 0.12 && b[1] > a[1]) ? b : a, [0, -1, 0]), h = N.point(-p[0] + 0.02, 0, -0.10); B.box(h, turn(0, 0), [0.040, 0.034, 0.036], 0.012, DARK); }

  // --- seats and crew: captain on the port side with the left hand on the wheel and the right on the thrust levers, first officer with the hands in the lap
  const H = [ex - 0.12, ey - 0.065], S = seat(floor - H[1], T.cover), at = (s) => [H[0], H[1], s * ez]; for (const s of [-1, 1]) B.put(S, at(s));
  const cap = add(at(-1), [0.035, -0.010, 0.015]);   // (the captain leans a little forward)
  const grip = (s, side) => { const p = [ex + 0.32 + 0.004, ey - 0.435 + 0.030, s * ez + 0.176 * side]; return sub(p, s < 0 ? cap : at(s)); }, back3 = (p, d) => [add(p, d, 1), p];
  const crew = B.I.length; B.put(pilot({ skin: SKIN_A, hair: GREY, eyes: 'glasses', stripes: 4, look: [21, -5, 2], left: back3(grip(-1, -1), [-0.085, -0.015, 0.004]), right: back3(sub([ex + 0.20, pt + 0.165, -0.045], cap), [-0.085, 0.022, -0.030]), floor: floor - cap[1] }), cap);
  B.put(pilot({ skin: SKIN_B, hair: HAIR, long: true, stripes: 3, look: [-12, -9, -3], left: [[0.17, -0.520, -0.115], [0.25, -0.555, -0.060]], right: [[0.19, -0.515, 0.115], [0.27, -0.555, 0.060]], floor: floor - H[1] }), at(1));

  const n = B.P.length, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), mat = Uint8Array.from(B.M), idx = Uint32Array.from(B.I); for (let i = 0; i < n; i++) { pos.set(B.P[i], i * 3); nrm.set(B.N[i], i * 3); }
  return { pos, nrm, mat, idx, crew: [crew, idx.length - crew] };
}
