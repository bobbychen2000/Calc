// sha3d buildings (package P2d): geometry for the parametric terminal parts, towers, hangars, the Hongqiao hub and the
// context LOD blocks of data/sha_buildings3d.js (tools/buildings/build_buildings3d.py) and data/sha_airport.js.
// The wall / cap / rooftop-plant / skylight helpers are forked from sfo3d@e3218d6 js/live/terminals.js (walls(), cap(),
// rooftop(), skylights(), inside(), edgeDist()), rewritten for injected data; NO SFO geometry, dimension or data is used.
//
// Conventions: geometry is built with y = height above the nominal ground (0) and drawn with the model matrix
// translate(0, GROUND_Y, 0), so the object shader's storey patterns (mat 1 / 6: v = local y) start at the ground; the
// control tower is built around its own axis (local origin = tower foot) for the cab-glass mullions (mat 12 uses the local
// angle). Polygons: [[outer, hole, ...], ...], outer rings positive shoelace area in (x, z), holes negative.
// Every colour, band height, depth and spacing below is a rendering parameter [inf] read from the open-licence photos
// (docs/phase1/photos_credits.md: proportions only, nothing textured or traced); heights come from the data (B3 / rules).
// Object-shader materials (js/shaders/objects.js): 1 glass curtain wall, 2 concrete panels, 3 parking facade, 4 corrugated
// metal, 5 flat roof, 6 punched windows, 11 parking roof, 12 tower-cab glass, 13 hangar door, 15 apron-level service facade, 17 bank kerb (fades out at distance),
// 18 light glass front of the hall of T1, 19 painted metal panels with joints and rain marks, 20 red letters (lit after sunset).
import { Geo } from '../geom.js';
import { m4, v3 } from '../math.js';
import { earcut } from '../live/earcut.js';

const mat = (c, rough, metal, id, emis = 0) => ({ c: [c[0], c[1], c[2], 1], e: [rough, metal, id, emis] });
export const M = {
  // T2 (photos 09, 11, 14-17): grey-framed glass curtain walls, light-grey metal fascia and roofs, grey apron level
  glass: mat([0.1, 0.1, 0.1], 0.1, 0, 1),
  fascia: mat([0.74, 0.75, 0.76], 0.35, 0.4, 0),
  fasciaT2: mat([0.47, 0.468, 0.455], 0.7, 0.05, 2),   // grey panels above the glass of T2 (photographs 09, 15)
  fasciaDark: mat([0.36, 0.37, 0.39], 0.4, 0.5, 0),
  // roofs (fix round 1, review L5 "snow city"): terminal / hangar roofs ~0.45 grey metal (was 0.52-0.58, read as white
  // from above); aerials 21 / 22 / 24 show mid-grey metal roofs [inf]
  roofMetal: mat([0.44, 0.45, 0.46], 0.45, 0.5, 5),
  roofLight: mat([0.45, 0.45, 0.44], 0.8, 0, 5),
  roofDark: mat([0.33, 0.33, 0.34], 0.9, 0, 5),
  service: mat([0.52, 0.53, 0.55], 0.75, 0.1, 15),
  ceiling: mat([0.80, 0.80, 0.78], 0.7, 0, 0),
  plant: mat([0.70, 0.71, 0.72], 0.5, 0.4, 0),
  vent: mat([0.25, 0.26, 0.27], 0.6, 0.3, 0),
  // T1 (photos 01-05): white concourse bands, dark apron-level recess, silver louvre bands, glazed clerestory; the central
  // hall's airside face is a light fritted glass wall (photo 02)
  frit: mat([0.40, 0.44, 0.47], 0.15, 0.35, 0),
  white: mat([0.74, 0.745, 0.735], 0.55, 0.05, 19),
  whiteLow: mat([0.47, 0.475, 0.475], 0.6, 0.05, 19), hallGlass: mat([0.46, 0.49, 0.50], 0.25, 0.0, 18), letters: mat([0.40, 0.022, 0.018], 0.5, 0, 20), grey: mat([0.175, 0.181, 0.187], 0.65, 0.1, 19), greyDark: mat([0.17, 0.175, 0.18], 0.7, 0.1, 0), stripRoof: mat([0.36, 0.365, 0.36], 0.55, 0.3, 5),
  soffit: mat([0.13, 0.13, 0.128], 0.9, 0, 0), under: mat([0.060, 0.058, 0.055], 0.95, 0, 0), backDark: mat([0.040, 0.041, 0.042], 0.9, 0, 0), beige: mat([0.52, 0.50, 0.45], 0.7, 0.1, 5), tray: mat([0.44, 0.45, 0.45], 0.45, 0.5, 0), pad: mat([0.40, 0.395, 0.38], 0.9, 0, 0), louvreDark: mat([0.13, 0.135, 0.14], 0.7, 0.3, 4),
  recess: mat([0.16, 0.17, 0.18], 0.8, 0.1, 15),
  louvre: mat([0.66, 0.68, 0.70], 0.35, 0.7, 0),
  louvreGap: mat([0.18, 0.19, 0.21], 0.6, 0.3, 0),
  panelLight: mat([0.66, 0.66, 0.64], 0.85, 0, 2),      // fix 1 (L5): 0.78 -> 0.66, 0.74 -> 0.60 (concrete / tile, not paint white) [inf]
  officeLight: mat([0.60, 0.59, 0.56], 0.85, 0, 6),
  whiteWin: mat([0.84, 0.85, 0.85], 0.6, 0, 6),
  // tower (photo 02): pale concrete, dark slot, dark windows, tinted cab glass, light roof slab
  concrete: mat([0.72, 0.71, 0.68], 0.85, 0, 2),
  slot: mat([0.05, 0.06, 0.07], 0.1, 0, 0),
  window: mat([0.05, 0.06, 0.07], 0.12, 0, 0),
  cab: mat([0.05, 0.06, 0.07], 0.05, 0, 12),
  terrace: mat([0.26, 0.26, 0.255], 0.9, 0, 5),          // head-top terrace (roof membrane) [inf]
  console: mat([0.10, 0.095, 0.09], 0.9, 0, 0, 0.3),     // cab floor / consoles: matte charcoal + a faint fill (no AO under the cab roof, so a light floor turns sky-blue in the Tower view) [inf]
  // hangars: light corrugated cladding, door leaves, darker door header
  clad: mat([0.64, 0.65, 0.66], 0.55, 0.35, 4),          // fix 1 (L5): 0.74 -> 0.64 (weathered light metal cladding) [inf]
  cladDark: mat([0.46, 0.47, 0.49], 0.55, 0.35, 4),
  door: mat([0.62, 0.64, 0.66], 0.5, 0.4, 13),
  // hub / others
  parking: mat([0.56, 0.55, 0.53], 0.9, 0, 3),
  parkingRoof: mat([0.34, 0.34, 0.35], 0.9, 0, 11),
  station: mat([0.1, 0.1, 0.1], 0.1, 0, 1),
  column: mat([0.70, 0.70, 0.69], 0.6, 0.2, 0),
};

const ringArea = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
function inRing(r, x, z) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
export function insidePolys(polys, x, z) { return polys.some(pl => inRing(pl[0], x, z) && !pl.slice(1).some(h => inRing(h, x, z))); }
export function edgeDist(polys, x, z) {
  let d = 1e9;
  for (const pl of polys) for (const r of pl) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length]; const dx = b[0] - a[0], dz = b[1] - a[1]; const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return d;
}
// deterministic pseudo-random sequence (Park-Miller, as sfo3d)
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export function hash01(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; }

// ------------------------------------------------------------------------------------------------ walls, caps, slabs
// walls of one ring from the layers [[y0, y1, mat], ...]; outward = true for outer rings (positive area), false for holes
// (walls face into the hole). Quads are given counter-clockwise as seen from outside (Geo.quad convention).
export function wallRing(g, ring, layers, outward = true) {
  const pos = ringArea(ring) > 0; const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) continue;
    // left-normal order (a, b) faces left; outward normal of a positive ring is the right normal -> reverse
    const leftOut = (pos !== outward);
    const Ls = typeof layers === 'function' ? layers(leftOut ? -(b[1] - a[1]) / L : (b[1] - a[1]) / L, leftOut ? (b[0] - a[0]) / L : -(b[0] - a[0]) / L, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) : layers;
    for (const [y0, y1, mt] of Ls) {
      if (y1 - y0 < 0.02) continue;
      const A0 = [a[0], y0, a[1]], B0 = [b[0], y0, b[1]], B1 = [b[0], y1, b[1]], A1 = [a[0], y1, a[1]];
      if (leftOut) g.quad(A0, B0, B1, A1, mt.c, mt.e); else g.quad(B0, A0, A1, B1, mt.c, mt.e);
    }
  }
}
export function wallPolys(g, polys, layers) { for (const pl of polys) pl.forEach((r, i) => wallRing(g, r, layers, i === 0)); }
// horizontal cap of polygons (with holes) at y; up = true faces up
export function capPolys(g, polys, y, mt, up = true) {
  for (const pl of polys) {
    const flat = [], holes = [];
    pl.forEach((r, i) => { if (i) holes.push(flat.length / 2); r.forEach(p => flat.push(p[0], p[1])); });
    const tri = earcut(flat, holes); const base = g.nv;
    for (let i = 0; i < flat.length; i += 2) g.vert([flat[i], y, flat[i + 1]], [0, up ? 1 : -1, 0], mt.c, mt.e, [flat[i], flat[i + 1]]);
    for (let i = 0; i < tri.length; i += 3) {
      const a = tri[i], b = tri[i + 1], c = tri[i + 2];
      const cr = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]);
      // a triangle with positive (x, z) cross product is seen clockwise from above (+y): flip for an upward face
      if ((cr > 0) === up) g.idx.push(base + a, base + c, base + b); else g.idx.push(base + a, base + b, base + c);
    }
  }
}
// a slab between y0 and y1 (top, underside, edges)
export function slab(g, polys, y0, y1, top, edge, under) { capPolys(g, polys, y1, top, true); capPolys(g, polys, y0, under || edge, false); wallPolys(g, polys, [[y0, y1, edge]]); }
// parapet: a thin upstand along the outer rings (inner face omitted: only seen from above at a distance)
export function parapet(g, polys, y, hgt, mt) { wallPolys(g, polys, [[y, y + hgt, mt]]); }

// ------------------------------------------------------------------------------------------------ roof furniture
// rooftop plant (air handlers, fans, louvred enclosures) inside the roof, away from its edges (sfo3d rooftop())
export function rooftop(g, part, y, per = 900, minEdge = 6) {
  const R = part.polys; const [cx, cz] = part.center; const ax = part.axis, ay = [-ax[1], ax[0]];
  const span = part.len / 2 + 10, wspan = part.wid / 2 + 10; const n = Math.round(part.area / per);
  for (let k = 0, tries = 0; k < n && tries < n * 14; tries++) {
    const s = (rnd() * 2 - 1) * span, t = (rnd() * 2 - 1) * wspan; const x = cx + ax[0] * s + ay[0] * t, z = cz + ax[1] * s + ay[1] * t;
    if (!insidePolys(R, x, z) || edgeDist(R, x, z) < minEdge) continue;
    const Mx = m4.basis([ax[0], 0, ax[1]], [0, 1, 0], [x, y, z]); const kind = rnd();
    if (kind < 0.45) { const l = 4 + rnd() * 5, w = 2.2 + rnd() * 1.5, h = 1.6 + rnd() * 0.8; g.box([-l / 2, 0, -w / 2], [l / 2, h, w / 2], M.plant.c, M.plant.e, Mx); for (let f = 0; f < Math.floor(l / 1.6); f++) g.cylinder(0.55, 0.25, 10, M.vent.c, M.vent.e, m4.mul(Mx, m4.translate(-l / 2 + 0.8 + f * 1.6, h, 0)), true); }
    else if (kind < 0.75) { const r = 0.5 + rnd() * 0.4; g.cylinder(r, 0.9, 10, M.plant.c, M.plant.e, Mx, true); g.cylinder(r * 1.25, 0.12, 10, M.vent.c, M.vent.e, m4.mul(Mx, m4.translate(0, 0.9, 0)), true); }
    else { const l = 6 + rnd() * 6, w = 4 + rnd() * 3; g.box([-l / 2, 0, -w / 2], [l / 2, 2.6, w / 2], M.fascia.c, M.fascia.e, Mx); }
    k++;
  }
}
/** what lies on the roof of a pier or concourse near the camera: long low boxes with louvres in a row (photograph 09: about 26 m long, 2.5 m high, a gap of 10 m), cable trays and pipes along the
 *  edges, hatches, small units with their fans, path slabs, a rail on the parapet [kind obs, places and sizes inf] */
export function roofWorks(g, p, y) {
  const R = p.polys, [cx, cz] = p.center, ax = p.axis, ay = [-ax[1], ax[0]], wide = p.wid > 60 || /core|concourse$/.test(p.style) && /^t2/.test(p.style), F = (x, z, q = ax) => m4.basis([q[0], 0, q[1]], [0, 1, 0], [x, y, z]), t2 = /^t2/.test(p.style), box = (Mx, a, b, m, f) => g.box(a, b, m.c, m.e, Mx, f || ['px', 'nx', 'py', 'pz', 'nz']);
  if (t2 || p.style === 't1_core') for (const off of wide ? [-p.wid * 0.30, p.wid * 0.30] : [-7.5, 7.5]) for (let s = -p.len / 2 + 16; s < p.len / 2 - 16; s += 36) { const x = cx + ax[0] * s + ay[0] * off, z = cz + ax[1] * s + ay[1] * off; if (!insidePolys(R, x, z) || edgeDist(R, x, z) < 6) continue; let l = 26; for (const e of [-13, 13]) if (!insidePolys(R, x + ax[0] * e, z + ax[1] * e) || edgeDist(R, x + ax[0] * e, z + ax[1] * e) < 4.2) l = 11;
    const Mx = F(x, z); box(Mx, [-l / 2, 0.3, -2.4], [l / 2, 2.5, 2.4], M.louvreDark, ['px', 'nx', 'pz', 'nz']); box(Mx, [-l / 2 - 0.2, 2.5, -2.6], [l / 2 + 0.2, 2.75, 2.6], M.tray); box(Mx, [-l / 2, 0, -2.5], [l / 2, 0.3, 2.5], M.pad); }
  // along the edges: a cable tray on feet, a pipe, the path slabs beside them; every 40 m or so a hatch or a unit
  for (const pl of R) { const r = pl[0], pos = ringArea(r) > 0; for (let i = 0; i < r.length; i++) { let a = r[i], b = r[(i + 1) % r.length]; if (!pos) [a, b] = [b, a]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 7) continue; const e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-e[1], e[0]], at = (u, v) => [a[0] + e[0] * u + n[0] * v, a[1] + e[1] * u + n[1] * v];   // (n: inwards)
    const mid = at(L / 2, 5.6); if (!insidePolys(R, ...mid) || edgeDist(R, ...mid) < 4.6) continue; const c = at(L / 2, 0), Mx = F(c[0], c[1], e), l = L / 2 - 2.6; if (l < 2) continue;                                          // (local z: inwards)
    box(Mx, [-l, 0.22, 2.2], [l, 0.34, 2.75], M.tray); box(Mx, [-l, 0.26, 3.1], [l, 0.42, 3.26], M.plant); for (let u = -l + 1; u < l; u += 3) box(Mx, [u - 0.06, 0, 2.2], [u + 0.06, 0.3, 3.3], M.vent); for (let u = -l; u < l - 0.6; u += 0.9) box(Mx, [u, 0, 1.0], [u + 0.62, 0.05, 1.62], M.pad, ['py', 'px', 'nx']);
    for (let u = -l + 6 + 9 * rnd(); u < l - 3; u += 15 + 22 * rnd()) { const k = rnd(), v = 4.6 + 2.2 * rnd(), q = at(L / 2 + u, v); if (!insidePolys(R, ...q) || edgeDist(R, ...q) < 2.6) continue; const My = F(q[0], q[1], e); if (k < 0.3) { box(My, [-0.7, 0, -0.7], [0.7, 0.5, 0.7], M.fascia); box(My, [-0.8, 0.5, -0.8], [0.8, 0.62, 0.8], M.tray); } else if (k < 0.75) { const w = 1.6 + rnd(), h = 1.1 + 0.6 * rnd(); box(My, [-w, 0.18, -0.6], [w, 0.18 + h, 0.6], M.plant); for (const f of [-0.5, 0.5]) g.cylinder(0.42, 0.12, 10, M.vent.c, M.vent.e, m4.mul(My, m4.translate(f * w, 0.18 + h, 0)), true); } else { g.cylinder(0.28, 1.1, 8, M.plant.c, M.plant.e, My, true); g.cylinder(0.42, 0.14, 8, M.tray.c, M.tray.e, m4.mul(My, m4.translate(0, 1.15, 0)), true); } } } }
}
/** the roof of the main hall of T2: rows of long lights across it, and its edge sloping down to the deep eaves (photographs 08, 11, 22, 24) [form inf] */
function hallRoof(g, p, y) {
  const [cx, cz] = p.center, ax = p.axis, ay = [-ax[1], ax[0]], R = p.polys, Mx = (x, z) => m4.basis([ax[0], 0, ax[1]], [0, 1, 0], [x, y, z]); for (let s = -p.len / 2 + 22; s < p.len / 2 - 14; s += 18) for (let t = -p.wid / 2 + 24; t < p.wid / 2 - 20; t += 40) { const x = cx + ax[0] * s + ay[0] * t, z = cz + ax[1] * s + ay[1] * t; if (!insidePolys(R, x, z) || edgeDist(R, x, z) < 19) continue; const B = Mx(x, z); g.box([-2.2, 0, -16], [2.2, 0.7, 16], M.fascia.c, M.fascia.e, B, ['px', 'nx', 'pz', 'nz']); const P = (a, h, b) => m4.xform(B, [a, h, b]); quadUp(g, P(-2.2, 0.7, -16), P(-2.2, 0.7, 16), P(0, 2.0, 16), P(0, 2.0, -16), M.glass); quadUp(g, P(0, 2.0, -16), P(0, 2.0, 16), P(2.2, 0.7, 16), P(2.2, 0.7, -16), M.glass); }
}
// glazed ridge skylight along the principal axis where the axis lies well inside the roof (sfo3d skylights())
export function skylights(g, part, y, minEdge = 7, halfW = 1.8) {
  const R = part.polys; const [cx, cz] = part.center; const ax = part.axis;
  let run = null; const out = [];
  for (let s = -part.len / 2; s <= part.len / 2; s += 3) {
    const x = cx + ax[0] * s, z = cz + ax[1] * s; const ok = insidePolys(R, x, z) && edgeDist(R, x, z) > minEdge;
    if (ok) { if (!run) run = [s, s]; else run[1] = s; } else if (run) { out.push(run); run = null; }
  }
  if (run) out.push(run);
  for (const [s0, s1] of out) {
    if (s1 - s0 < 12) continue;
    const c = [cx + ax[0] * (s0 + s1) / 2, cz + ax[1] * (s0 + s1) / 2]; const Mx = m4.basis([ax[0], 0, ax[1]], [0, 1, 0], [c[0], y, c[1]]);
    const L = s1 - s0 - 4; g.box([-L / 2, 0, -halfW], [L / 2, 0.5, halfW], M.fascia.c, M.fascia.e, Mx);
    for (let q = -L / 2; q <= L / 2 + 0.01; q += 3.0) g.box([q - 0.07, 0.5, -halfW + 0.18], [q + 0.07, 1.52, halfW - 0.18], M.fascia.c, M.fascia.e, Mx);
    const P = (a, b, h) => m4.xform(Mx, [a, h, b]);
    g.quad(P(L / 2, -halfW + 0.2, 0.5), P(-L / 2, -halfW + 0.2, 0.5), P(-L / 2, 0, 1.5), P(L / 2, 0, 1.5), M.glass.c, M.glass.e);
    g.quad(P(-L / 2, halfW - 0.2, 0.5), P(L / 2, halfW - 0.2, 0.5), P(L / 2, 0, 1.5), P(-L / 2, 0, 1.5), M.glass.c, M.glass.e);
  }
}

// ------------------------------------------------------------------------------------------------ parts by style
// facade layers per style (y above ground); h = roof (parapet base) height [inf, photos]
function louvreLayers(y0, y1) {   // stacked horizontal louvre bands (T1 landside, photos 01 / 03): 0.95 m blade, 0.35 m gap
  const L = []; for (let y = y0; y < y1 - 0.2; y += 1.3) { L.push([y, Math.min(y1, y + 0.35), M.louvreGap]); L.push([Math.min(y1, y + 0.35), Math.min(y1, y + 1.3), M.louvre]); }
  return L;
}
const fascia = (a, b) => [[a, a + 0.35, M.white], [a + 0.35, a + 1.25, M.whiteLow], [a + 1.25, b - 0.95, M.white], [b - 0.95, b - 0.7, M.whiteLow], [b - 0.7, b, M.white]];   // the edge of the roof of T1: white strips with darker ones between them
/** y0: where the part begins (a storey on a roof); open: the apron level of T1 is a real recess (buildPart, rich) and gets no wall */
export function layersFor(style, h, y0 = 0, open = false, rich = true) {
  switch (style) {
    case 't2_pier': return [[0, 4.5, M.service], [4.5, h - 1.6, M.glass], [h - 1.6, h, M.fasciaT2]];
    case 't2_concourse': return [[0, 4.5, M.service], [4.5, h - 2.0, M.glass], [h - 2.0, h, M.fasciaT2]];
    case 't2_hall': return [[0, 0.6, M.fasciaDark], [0.6, h - 2.2, M.glass], [h - 2.2, h, M.fascia]];
    // the front of T1 (photo 02, 0.52 m a pixel): recess 3.7 m, a white band (missing in the north, where the windows reach down to a thin edge), windows, a fascia of 3.3 m; grey panels at the south end
    case 't1_concourse': return (nx, nz, x, z) => [...(open ? [] : [[0, 3.7, M.recess]]), ...(z > 404 ? [[3.7, h, M.grey]] : z < 140 && nx < -0.6 ? [[3.7, 4.0, M.white], [4.0, 7.3, M.glass], ...fascia(7.3, h)] : [[3.7, 5.3, M.white], [5.3, 7.2, M.glass], ...fascia(7.2, h)])];
    case 't1_concourse_rear': return [[0, 3.7, open ? M.backDark : M.recess], [3.7, h - 0.7, M.white], [h - 0.7, h, M.grey]];
    case 't1_box': return [[y0, h - 4.2, M.white], [h - 4.2, h - 1.4, M.glass], [h - 1.4, h, M.white]];
    case 't1_long': return [[y0, h - 4.7, M.white], [h - 4.7, h - 2.5, M.glass], [h - 2.5, h, M.white]];
    case 't1_box2': return [[y0, h, M.white]];
    case 't1_block': return [[y0, h - 1.0, M.whiteWin], [h - 1.0, h, M.white]];
    case 't1_banded': { const L = []; for (let y = y0; y < h - 0.1; y += 2.0) L.push([y, Math.min(h, y + 1.25), M.white], [Math.min(h, y + 1.25), Math.min(h, y + 2.0), M.greyDark]); return L; }
    case 't1_dark': { if (!rich) return [[0, h - 0.9, M.glass], [h - 0.9, h, M.greyDark]]; const L = [[0, 4.6, M.glass]]; for (let y = 4.6; y < h - 1; y += 4.2) L.push([y, Math.min(h, y + 0.9), M.greyDark], [Math.min(h, y + 0.9), Math.min(h, y + 4.2), M.glass]); return L; }
    case 't1_core': return [[0, 1.0, M.white], [1.0, h - 1.2, M.officeLight], [h - 1.2, h, M.white]];
    case 't1_louvre': { const land = [[0, 7.0, M.glass], [7.0, 8.2, M.fasciaDark], ...louvreLayers(8.2, h - 5.0), [h - 5.0, h - 0.9, M.glass], [h - 0.9, h, M.white]];
      return (nx, nz) => (nx < -0.6 || nz < -0.6 ? [[0, h - 5.2, M.grey], [h - 5.2, h - 3.0, M.greyDark], [h - 3.0, h, M.grey]] : land); }          // (towards the runway a plain grey back with one band of windows: photo 02)
    case 't1_annex': return (nx) => (nx < -0.6 ? [[0, 3.5, M.recess], [3.5, h, M.white]] : [[0, 3.5, M.recess], [3.5, 4.6, M.white], [4.6, h - 1.0, M.whiteWin], [h - 1.0, h, M.white]]);   // (its slots: facadeDetail)
    case 'glass_pavilion': return [[0, 0.5, M.fasciaDark], [0.5, h - 1.2, M.glass], [h - 1.2, h, M.white]];
    case 'office': case 'hotel': return [[0, 4.0, M.glass], [4.0, h - 1.0, M.officeLight], [h - 1.0, h, M.panelLight]];
    case 'parking': return [[0, h - 0.8, M.parking], [h - 0.8, h, M.panelLight]];
    case 'station': return [[0, h - 1.6, M.station], [h - 1.6, h, M.fascia]];
    default: return [[0, 1.2, M.cladDark], [1.2, h, M.clad]];   // other airport buildings: light metal-clad service blocks [inf]
  }
}
const ROOF = { generic: 'roofLight', t1_annex: 'roofLight', t2_pier: 'roofMetal', t2_concourse: 'roofMetal', t2_hall: 'roofMetal', t1_concourse: 'roofLight', t1_concourse_rear: 'roofLight', t1_core: 'roofLight',
  t1_louvre: 'roofMetal', t1_hall: 'roofMetal', t1_box: 'roofLight', t1_box2: 'roofLight', t1_long: 'roofLight', t1_block: 'roofLight', t1_banded: 'roofMetal', t1_dark: 'roofDark', glass_pavilion: 'roofLight', office: 'roofDark', hotel: 'roofDark', parking: 'parkingRoof', station: 'roofMetal' };

/** one part of data/sha_buildings3d.js parts[] (terminal volumes, hub, other airport buildings) */
export function buildPart(g, p, rich = false) {   // rich (high and ultra): what gives depth near the camera
  const h = +p.h, y0 = +p.y0 || 0; seed = 11 + Math.floor(hash01(p.id) * 1e4);
  if (p.style === 'canopy') return buildCanopy(g, p);
  if (p.roof_form && p.roof_form.kind === 'hall') return buildHall(g, p, rich);
  if (p.roof_form && p.roof_form.kind === 'slope') return wedge(g, p.roof_form.ring, y0, p.roof_form.top, () => M.grey, M.beige, M.white);
  const open = rich && /^t1_concourse/.test(p.style); wallPolys(g, p.polys, layersFor(p.style, h, y0, open, rich));
  if (open && p.style === 't1_concourse') { capPolys(g, p.polys, 3.7, M.soffit, false); capPolys(g, p.polys, 0.04, M.under, true); }
  const roof = M[ROOF[p.style] || 'roofDark'];
  if (p.roof_polys) {   // roof slab with an overhang beyond the walls (T2 hall, T1 halls, station) [inf]
    slab(g, p.roof_polys, h, h + 1.3, roof, M.fascia, M.ceiling);
  } else {
    capPolys(g, p.polys, h, roof, true);
    parapet(g, p.polys, h, p.style === 'parking' ? 1.1 : 0.6, p.style === 'parking' ? M.panelLight : (/^t1/.test(p.style) ? M.white : /^t2/.test(p.style) ? M.fasciaT2 : M.fascia));
  }
  const top = h + (p.roof_polys ? 1.3 : 0);
  if (rich && /^t[12]_(pier|concourse|concourse_rear|core)$/.test(p.style)) { if (/^t2/.test(p.style)) skylights(g, p, top); roofWorks(g, p, top); }
  else if (/^t2_pier|t2_concourse/.test(p.style)) { skylights(g, p, top); rooftop(g, p, top, 1600); }
  else if (/t2_hall|t1_hall|t1_louvre|station/.test(p.style)) rooftop(g, p, top, 1100, 8);
  else if ((rich ? /t1_core|t1_dark|office|hotel|glass_pavilion|generic/ : /t1_core|office|hotel|glass_pavilion|generic/).test(p.style) && p.area > 1500) rooftop(g, p, top, 1400);
  if (rich && p.style === 't2_hall') hallRoof(g, p, top);
}
// what gives a terminal front depth near the camera (quality high and ultra): floor edges and fins in front of the glass, a ledge over the service level, a coping that
// stands out over the wall and throws a line of shadow; photographs 09 and 15 show such a front at T2 [kind obs, every size and spacing inf]
export function facadeDetail(g, p) {
  const h = +p.h, t2 = /^t2_(pier|concourse|hall)$/.test(p.style), t1 = /^t1_(concourse|core|annex|concourse_rear)$/.test(p.style); if (!t2 && !t1) return; const top = h + (p.roof_polys ? 1.3 : 0.6), y0 = t2 ? (p.style === 't2_hall' ? 0.6 : 4.5) : 4.2, y1 = h - (p.style === 't2_pier' ? 1.6 : 2.0);
  for (const pl of p.polys) { const r = pl[0], pos = ringArea(r) > 0;
    for (let i = 0; i < r.length; i++) { let a = r[i], b = r[(i + 1) % r.length]; if (pos) [a, b] = [b, a]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 2.5) continue; const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], Mx = m4.basis([d[0], 0, d[1]], [0, 1, 0], [a[0], 0, a[1]]);   // (local z: outwards)
      const bar = (x0, x1, q0, q1, z1, m, faces) => g.box([x0, q0, -0.02], [x1, q1, z1], m.c, m.e, Mx, faces || ['pz', 'py', 'ny', 'px', 'nx']);
      bar(0, L, top - 0.16, top + 0.04, 0.24, t2 ? M.fascia : M.white); if (t2) { bar(0, L, y1 - 0.10, y1 + 0.02, 0.18, M.fasciaDark); if (y0 > 4) { bar(0, L, 4.28, 4.56, 0.55, M.fascia); bar(0, L, 4.18, 4.30, 0.40, M.fasciaDark); }
        for (let y = Math.ceil((y0 + 0.5) / 3.9) * 3.9; y < y1 - 0.4; y += 3.9) bar(0, L, y - 0.07, y + 0.07, 0.13, M.fasciaDark); const n = Math.max(1, Math.round(L / 9)); for (let k = 1; k < n; k++) bar(L * k / n - 0.06, L * k / n + 0.06, y0, y1, 0.17, M.fasciaDark, ['pz', 'px', 'nx']); }
      else if (p.style !== 't1_concourse') { bar(0, L, 4.10, 4.32, 0.35, M.white); }
      else { const N = [d[1], -d[0]]; if (N[0] > 0.6 || N[1] > 0.6) continue; bar(0, L, 7.12, 7.42, 0.42, M.white); bar(0, L, 8.35, 8.62, 0.16, M.white); bar(0, L, 9.45, 9.60, 0.12, M.white); if ((a[1] + b[1]) / 2 >= 140 || N[0] > -0.6) bar(0, L, 5.05, 5.35, 0.22, M.white); bar(0, L, 3.62, 3.86, 0.10, M.greyDark);   // the front of T1: lines of shade under the edges, panes 1.8 m wide, columns of the open apron level every 10 m
        const lo = (a[1] + b[1]) / 2 < 140 && N[0] < -0.6 ? 4.0 : 5.3, hi = lo < 5 ? 7.3 : 7.2; if ((a[1] + b[1]) / 2 < 404) for (let x = 0.9; x < L; x += 5.4) bar(x - 0.07, x + 0.07, lo, hi, 0.12, M.white, ['pz', 'px', 'nx']); const n = Math.max(1, Math.round(L / 10)); for (let k = 0; k < n; k++) { const x = L * (k + 0.5) / n; g.box([x - 0.42, 0, -1.5], [x + 0.42, 3.7, -0.66], M.column.c, M.column.e, Mx, ['pz', 'px', 'nx', 'nz']); } } } }
  if (p.style === 't1_annex') { const [cx] = p.center, r = p.polys[0][0]; let a = null, b = null; for (let i = 0; i < r.length; i++) { const q = r[i], w = r[(i + 1) % r.length]; if (Math.max(q[0], w[0]) < cx && Math.abs(w[1] - q[1]) > 25) { [a, b] = q[1] < w[1] ? [q, w] : [w, q]; } }                       // fifteen upright slots and one wide window in a white wall (photo 02)
    if (a) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), Mx = m4.basis([(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L], [0, 1, 0], [a[0], 0, a[1]]), k = L / 66; g.box([9 * k, 5.6, -0.02], [18.5 * k, 8.4, 0.06], M.glass.c, M.glass.e, Mx, ['pz']); for (let i = 0; i < 15; i++) g.box([(24 + 2.5 * i) * k, 5.0, -0.02], [(24.9 + 2.5 * i) * k, 8.6, 0.06], M.slot.c, M.slot.e, Mx, ['pz']); } }
  if (p.style === 't1_box2') { const [a, b] = p.polys[0][0].slice().sort((u, v) => u[0] - v[0]).slice(0, 2).sort((u, v) => u[1] - v[1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]), Mx = m4.basis([(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L], [0, 1, 0], [a[0], 0, a[1]]); g.box([L * 0.32, h - 4.2, -0.02], [L * 0.7, h - 2.6, 0.06], M.slot.c, M.slot.e, Mx, ['pz']); }
}
/** things at the terminals that belong to no single part (high and ultra): the boxes where the bridges meet T1, vehicles standing under its front, the canopies before the doors on the land side */
export function buildExtras(g, D) {
  const front = D.parts.find(p => p.id === 't1_conc_front'), put = (Mx, a, b, m, f) => g.box(a, b, m.c, m.e, Mx, f || ['px', 'nx', 'py', 'pz', 'nz']); seed = 4711; if (!front) return;
  const ring = front.polys[0][0], side = (q) => { let best = null; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue; const e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], t = Math.min(L, Math.max(0, (q[0] - a[0]) * e[0] + (q[1] - a[1]) * e[1])), d = Math.hypot(a[0] + e[0] * t - q[0], a[1] + e[1] * t - q[1]); if (!best || d < best.d - (L < 6 ? -3 : 0)) best = { d, e, L }; } const e = Math.abs(best.e[1]) > 0.7 ? [0.047, 0.9989] : [-0.9987, 0.0513]; return e; };
  for (const q of D.t1_heads || []) { const e = side(q), Mx = m4.basis([e[0], 0, e[1]], [0, 1, 0], [q[0], 0, q[1]]); put(Mx, [-3.0, 3.6, -2.5], [3.0, 10.9, 1.5], M.white, ['px', 'nx', 'py', 'pz', 'ny']); put(Mx, [-2.3, 6.4, 1.48], [-1.1, 9.9, 1.56], M.slot, ['pz']); put(Mx, [1.1, 6.4, 1.48], [2.3, 9.9, 1.56], M.slot, ['pz']); put(Mx, [-3.1, 10.6, -2.5], [3.1, 11.0, 1.7], M.white); }
  // vehicles and carts under the front (photo 02: white vans, tugs, carts in a row, all along) [inf]: 1.5-9 m behind the edge, clear of the columns
  const V = (Mx, k) => { const w = k < 0.35, c = w ? [0.62, 0.62, 0.60] : k < 0.5 ? [0.50, 0.30, 0.03] : [0.20, 0.21, 0.22], m = { c: [...c, 1], e: [0.5, 0, 0, 0] }; if (k < 0.5) { const L = w ? 4.8 : 3.2; put(Mx, [-L / 2, 0.35, -0.9], [L / 2, 1.15, 0.9], m); put(Mx, [-L / 2 + (w ? 0.1 : 1.6), 1.15, -0.85], [L / 2 - 0.9, w ? 2.05 : 1.75, 0.85], w ? m : M.slot); if (w) { put(Mx, [L / 2 - 1.5, 1.2, -0.87], [L / 2 - 0.86, 1.85, 0.87], M.slot, ['px', 'pz', 'nz']); put(Mx, [-L / 2 + 0.5, 1.25, -0.87], [L / 2 - 1.8, 1.8, 0.87], M.slot, ['pz', 'nz']); } for (const x of [-L * 0.3, L * 0.3]) put(Mx, [x - 0.34, 0, -0.92], [x + 0.34, 0.66, 0.92], M.slot, ['px', 'nx', 'pz', 'nz']); }
    else for (let q = 0; q < 3; q++) { put(Mx, [-1.2 + q * 2.9, 0.42, -0.75], [1.2 + q * 2.9, 0.56, 0.75], M.tray); put(Mx, [-1.2 + q * 2.9, 0.56, -0.7], [1.2 + q * 2.9, k < 0.75 ? 1.9 : 0.9, 0.7], k < 0.75 ? { c: [...(q & 1 ? [0.06, 0.10, 0.24] : [0.42, 0.42, 0.40]), 1], e: [0.7, 0, 0, 0] } : m, ['px', 'nx', 'py', 'pz', 'nz']); put(Mx, [-0.9 + q * 2.9, 0, -0.7], [0.9 + q * 2.9, 0.42, 0.7], M.slot, ['pz', 'nz']); } };
  for (let z = 44; z < 418; z += 6.5 + 7 * rnd()) { if (rnd() < 0.22) continue; const x = 457 + (z - 20) * 0.047 + 2.6 + 4.5 * rnd(); V(m4.basis([0.047, 0, 0.9989], [0, 1, 0], [x, 0, z]), rnd()); }
  for (let x = 480; x < 770; x += 7 + 9 * rnd()) { if (rnd() < 0.3) continue; const z = 19.45 - 0.0513 * (x - 467.5) + 3 + 5 * rnd(); V(m4.basis([-0.9987, 0, 0.0513], [0, 1, 0], [x, 0, z]), rnd()); }
  for (const c of D.canopies || []) canopyRow(g, c);
}
/** how much of the sky the terminals, piers and hangars hide from the ground beside them (the share of the light of an even sky, 0..0.5): a net of S m squares over the ground within `reach` m of
 *  their walls, the horizon seen from each corner in 18 directions, walls behind walls counted once. -> {pos, col (x = share), idx, n} at ground height 0, or null */
export function skyLoss(D, { S = 5.5, reach = 44, bins = 18 } = {}) {
  const W = [], H = new Map(), C = 32, solid = []; const put = (polys, h) => { const pl = boxed(polys); solid.push(...pl); for (const p of pl) for (const r of p) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 24)); for (let k = 0; k < n; k++) { const q = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n, h], id = W.push(q) - 1; for (let i2 = Math.floor((Math.min(q[0], q[2]) - 46) / C); i2 <= (Math.max(q[0], q[2]) + 46) / C; i2++) for (let j = Math.floor((Math.min(q[1], q[3]) - 46) / C); j <= (Math.max(q[1], q[3]) + 46) / C; j++) { const key = i2 * 8192 + j; let l = H.get(key); if (!l) H.set(key, l = []); l.push(id); } } } };
  for (const p of D.parts) if (/^t[12]_|glass_pavilion/.test(p.style) && p.h >= 9) put(p.polys, +p.h); for (const h of D.hangars) put(h.polys, +h.h);
  const T = new Float32Array(bins), mem = new Map(), DA = 2 * Math.PI / bins;
  const at = (i, j) => { const key = i * 65536 + j; let v = mem.get(key); if (v !== undefined) return v; const x = i * S, z = j * S, L = H.get(Math.floor(x / C) * 8192 + Math.floor(z / C)); if (!L) { mem.set(key, 0); return 0; } if (within(solid, x, z)) { mem.set(key, -1); return -1; }
    T.fill(0); let near = 1e9; for (const id of L) { const w = W[id], ax = w[0] - x, az = w[1] - z, bx = w[2] - x, bz = w[3] - z, ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, -(ax * ex + az * ez) / (ex * ex + ez * ez || 1))), dw = Math.hypot(ax + ex * t, az + ez * t); if (dw > 60) continue; near = Math.min(near, dw); const a0 = Math.atan2(az, ax); let da = Math.atan2(bz, bx) - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; const lo = da < 0 ? a0 + da : a0, hi = da < 0 ? a0 : a0 + da;
      for (let k = Math.ceil(lo / DA); k * DA <= hi; k++) { const c = Math.cos(k * DA), s = Math.sin(k * DA), den = c * ez - s * ex; if (Math.abs(den) < 1e-6) continue; const r = (ax * ez - az * ex) / den; if (r > 0.05) { const q = ((k % bins) + bins) % bins; T[q] = Math.max(T[q], w[4] / r); } } }
    if (near > reach) { mem.set(key, 0); return 0; } let s = 0; for (const e of T) s += e * e / (1 + e * e); v = s / bins * Math.min(1, (reach - near) / 14); mem.set(key, v); return v; };
  const pos = [], col = [], idx = [], id = new Map(), vert = (i, j) => { const key = i * 65536 + j; let k = id.get(key); if (k === undefined) { k = pos.length / 3; id.set(key, k); const v = at(i, j); pos.push(i * S, 0, j * S); col.push(v < 0 ? 0.5 : v, 0, 0, 0); } return k; };
  for (const key of H.keys()) { const cj = ((key % 8192) + 8192) % 8192, wj = cj > 4096 ? cj - 8192 : cj, ci = (key - wj) / 8192, i0 = Math.ceil(ci * C / S - 1e-9), i1 = Math.ceil((ci + 1) * C / S - 1e-9), j0 = Math.ceil(wj * C / S - 1e-9), j1 = Math.ceil((wj + 1) * C / S - 1e-9);
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) { const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]; if (Math.max(...q) < 0.012) continue; const a = vert(i, j), b = vert(i + 1, j), c = vert(i + 1, j + 1), d = vert(i, j + 1); idx.push(a, c, b, a, d, c); } }
  return idx.length ? { pos: new Float32Array(pos), col: new Float32Array(col), idx: new Uint32Array(idx), n: pos.length / 3 } : null;
}
/** a canopy before the doors: 'wings' = roofs of two leaves that rise from the middle, each on a pair of columns (T2, photographs 07 and 11), 'struts' = a deep flat roof held by slanting struts (T1, photographs 01, 03, 05) [forms obs, places inf] */
function canopyRow(g, c) {
  const L = Math.hypot(c.to[0] - c.from[0], c.to[1] - c.from[1]), e = [(c.to[0] - c.from[0]) / L, (c.to[1] - c.from[1]) / L], Mx = m4.basis([e[0], 0, e[1]], [0, 1, 0], [c.from[0], 0, c.from[1]]), B = (a, b, m, f) => g.box(a, b, m.c, m.e, Mx, f || 'all'), P = (x, y, z) => m4.xform(Mx, [x, y, z]), y = c.y, y0 = c.y0 || 0, w = c.w;
  if (c.kind === 'struts') { B([0, y, -0.5], [L, y + 0.9, w], M.fascia); B([0.4, y - 0.1, 0], [L - 0.4, y, w - 0.5], M.greyDark, ['ny']); for (let x = 6; x < L - 3; x += 12) { const a = P(x, y0 + 0.2, 0.4), b = P(x + 2.2, y, w * 0.7), f = v3.norm(v3.sub(b, a)), l = Math.hypot(...v3.sub(b, a)), u = v3.norm(v3.cross(v3.cross(f, [0, 1, 0]), f)), S = m4.basis(f, u, a); g.box([0, -0.22, -0.22], [l, 0.22, 0.22], M.white.c, M.white.e, S); } return; }
  const n = Math.max(1, Math.round(L / 21)); for (let k = 0; k < n; k++) { const x0 = L * k / n + 0.6, x1 = L * (k + 1) / n - 0.6, xm = (x0 + x1) / 2, h = 2.6; for (const s of [-1, 1]) { const q = [P(x0, y + (k & 1 ? 0.5 : 0), 0), P(x1, y + (k & 1 ? 0.5 : 0), 0), P(x1 - 1, y + h, s * w), P(x0 + 1, y + h, s * w)]; quadUp(g, ...q, M.roofMetal); const lo = q.map(v => [v[0], v[1] - 0.35, v[2]]), N = v3.cross(v3.sub(lo[1], lo[0]), v3.sub(lo[3], lo[0])); if (N[1] < 0) g.quad(...lo, M.greyDark.c, M.greyDark.e); else g.quad(lo[1], lo[0], lo[3], lo[2], M.greyDark.c, M.greyDark.e); const out = v3.cross(v3.sub(q[3], q[2]), [0, 1, 0]), z = P(0, 0, s), o = P(0, 0, 0), dir = v3.sub(z, o); if (v3.dot(out, dir) > 0) g.quad(lo[2], lo[3], q[3], q[2], M.fascia.c, M.fascia.e); else g.quad(lo[3], lo[2], q[2], q[3], M.fascia.c, M.fascia.e); } for (const x of [xm - 2.2, xm + 2.2]) { const F = m4.mul(Mx, m4.translate(x, y0, 0)); g.cylinder(0.42, y - y0, 10, M.column.c, M.column.e, F, false); } }
}
// ---- the central hall of T1 (photo 02; tools/buildings/photo02.py): a flat-topped hall whose light glass front stands under a white fascia with the red letters, between two wedges whose
// roofs rise away from the runway. data roof_form {kind 'hall', glass (4 corners, the north-west one first, then along the front), y [foot, top of the glass, top], sheds [{ring, top}], letters}
function sideWall(g, a, b, ya0, yb0, ya1, yb1, mt, outN) {   // one wall quad a-b with sloped bottom / top, facing outN
  const A0 = [a[0], ya0, a[1]], B0 = [b[0], yb0, b[1]], B1 = [b[0], yb1, b[1]], A1 = [a[0], ya1, a[1]];
  const n = v3.cross(v3.sub(B0, A0), v3.sub(A1, A0));
  if (n[0] * outN[0] + n[2] * outN[1] >= 0) g.quad(A0, B0, B1, A1, mt.c, mt.e); else g.quad(B0, A0, A1, B1, mt.c, mt.e);
}
/** a body over a ring of four corners with a height at each of them; wall(nx, nz) -> material; the edge of the roof stands out by 0.35 m */
export function wedge(g, ring, y0, top, wall, roof, edge) {
  const pos = ringArea(ring) > 0, n = ring.length; for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n], j = (i + 1) % n, L = Math.hypot(b[0] - a[0], b[1] - a[1]); let N = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; if (!pos) N = [-N[0], -N[1]]; sideWall(g, a, b, y0, y0, top[i], top[j], wall(N[0], N[1]), N);
    const o = (p) => [p[0] + N[0] * 0.35, p[1] + N[1] * 0.35]; sideWall(g, o(a), o(b), top[i] - 0.9, top[j] - 0.9, top[i] + 0.5, top[j] + 0.5, edge, N); quadUp(g, [a[0], top[i] + 0.5, a[1]], [b[0], top[j] + 0.5, b[1]], [o(b)[0], top[j] + 0.5, o(b)[1]], [o(a)[0], top[i] + 0.5, o(a)[1]], edge); }
  quadUp(g, ...ring.map((p, i) => [p[0], top[i] + 0.5, p[1]]), roof);
}
function buildHall(g, p, rich) {
  const f = p.roof_form, [y0, y1, y2] = f.y, G = f.glass, d = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; }, along = d(G[0], G[1]), back = d(G[0], G[3]), at = (u, v) => [G[0][0] + along[0] * u + back[0] * v, G[0][1] + along[1] * u + back[1] * v];
  // the front turns the corners in a curve of 4 m
  const R = 4, L = along[2], D = back[2], K = rich ? 6 : 2, ring = []; for (let k = 0; k <= K; k++) { const a = k / K * Math.PI / 2; ring.push(at(R - R * Math.sin(a), R - R * Math.cos(a))); } for (let k = 0; k <= K; k++) { const a = k / K * Math.PI / 2; ring.unshift(at(L - R + R * Math.sin(a), R - R * Math.cos(a))); } ring.push(at(0, D)); ring.unshift(at(L, D));
  const r2 = ringArea(ring) > 0 ? ring : ring.slice().reverse(); wallRing(g, r2, (nx, nz, x, z) => [[0, y0, M.white], [y0, y0 + 1.3, M.greyDark], [y0 + 1.3, y1, nx > 0.6 ? M.grey : M.hallGlass], [y1, y2, M.white]]); const out = r2.map((q, i) => { const a = r2[(i + r2.length - 1) % r2.length], b = r2[(i + 1) % r2.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [q[0] + (b[1] - a[1]) / l * 0.8, q[1] - (b[0] - a[0]) / l * 0.8]; });
  slab(g, [[out]], y2 - 0.2, y2 + 1.3, M.roofMetal, M.white, M.white);
  for (const q of f.sheds) { wedge(g, q.ring, 0, q.top, () => M.white, M.stripRoof, M.white); if (!rich) continue; const a = q.ring[0], b = q.ring[1], e = d(a, b), Mx = m4.basis([e[0], 0, e[1]], [0, 1, 0], [a[0], 0, a[1]]);   // (local z: towards the runway)
    const h = q.top[0]; g.box([1.2, h - 6.0, -0.02], [e[2] - 1.4, h - 1.6, 0.06], M.greyDark.c, M.greyDark.e, Mx, ['pz']); for (let x = 1.2; x < e[2] - 1.3; x += (e[2] - 2.6) / 4) g.box([x - 0.07, h - 6.0, 0], [x + 0.07, h - 1.6, 0.16], M.white.c, M.white.e, Mx, ['pz', 'px', 'nx']); }
  if (!rich) return;
  for (let u = R; u <= L - R + 0.1; u += (L - 2 * R) / 12) { const c = at(u, -0.12), Mx = m4.basis([along[0], 0, along[1]], [0, 1, 0], [c[0], 0, c[1]]); g.box([-0.09, y0 + 1.3, -0.1], [0.09, y1, 0.12], M.fasciaDark.c, M.fasciaDark.e, Mx, ['pz', 'px', 'nx']); }            // frames of the glass
  { const c = at(L / 2, -0.1), Mx = m4.basis([along[0], 0, along[1]], [0, 1, 0], [c[0], 0, c[1]]); g.box([-L / 2 + R, (y0 + y1) / 2 - 0.4, -0.1], [L / 2 - R, (y0 + y1) / 2 - 0.2, 0.1], M.fasciaDark.c, M.fasciaDark.e, Mx, ['pz', 'py', 'ny']); g.box([-L / 2 + 3, y2 + 1.3, -9], [L / 2 - 3, y2 + 2.0, -8.6], M.tray.c, M.tray.e, Mx); }
  { const A = f.letters, x = (z) => A.x + (z - G[0][1]) * along[0] / along[1], w = 4.2, H = A.y[1] - A.y[0], k = (A.z[3] - A.z[2]) / 8; sign(g, SIGN['上'], x(A.z[0]), A.z[0], A.y[0], w, H, 0.62); sign(g, SIGN['海'], x(A.z[1]), A.z[1], A.y[0], w * 1.08, H, 0.5); [...'SHANGHAI'].forEach((c, i) => sign(g, SIGN[c], x(A.z[2] + k * i), A.z[2] + k * i, A.y[0], c === 'I' ? 0.4 : k * 0.76, A.y[2] - A.y[0], 0.42)); }
}
/** strokes of the letters on the roof of T1 (photo 02), in a field 0..1 across and up */
const SIGN = { 上: [[.45, .05, .45, 1], [.45, .56, .86, .56], [0, .05, 1, .05]], 海: [[.05, .95, .2, .82], [0, .66, .15, .55], [.02, .02, .2, .36], [.44, 1, .3, .72], [.38, .85, 1, .85], [.42, .66, .92, .66], [.42, .66, .36, .08], [.92, .66, .88, 0], [.26, .37, 1, .37], [.36, .08, .9, .08], [.64, .6, .66, .44], [.62, .3, .64, .14]],
  S: [[1, .84, .75, 1], [.75, 1, .2, 1], [.2, 1, .02, .8], [.02, .8, .2, .56], [.2, .56, .8, .46], [.8, .46, 1, .24], [1, .24, .78, 0], [.78, 0, .2, 0], [.2, 0, 0, .16]], H: [[.05, 0, .05, 1], [.95, 0, .95, 1], [.05, .5, .95, .5]], A: [[0, 0, .5, 1], [.5, 1, 1, 0], [.2, .34, .8, .34]], N: [[.05, 0, .05, 1], [.05, 1, .95, 0], [.95, 0, .95, 1]],
  G: [[.98, .84, .7, 1], [.7, 1, .25, 1], [.25, 1, .02, .75], [.02, .75, .02, .25], [.02, .25, .25, 0], [.25, 0, .72, 0], [.72, 0, .98, .2], [.98, .2, .98, .48], [.98, .48, .58, .48]], I: [[.5, 0, .5, 1]] };
function sign(g, S, x, z, y, w, h, t) { for (const [a, b, c, d] of S) { const A = [z + a * w, y + b * h], B = [z + c * w, y + d * h], l = Math.hypot(B[0] - A[0], B[1] - A[1]) + t * 0.7, e = [(B[0] - A[0]) / (l - t * 0.7), (B[1] - A[1]) / (l - t * 0.7)]; g.box([-l / 2, -t / 2, -0.12], [l / 2, t / 2, 0.12], M.letters.c, M.letters.e, m4.basis([0, e[1], e[0]], [0, e[0], -e[1]], [x, (A[1] + B[1]) / 2, (A[0] + B[0]) / 2])); } }
// platform canopies (Hongqiao station): a roof slab on a 24 m column grid [inf]
function buildCanopy(g, p) {
  const h = +p.h; slab(g, p.polys, h - 0.9, h, M.roofMetal, M.fascia, M.ceiling);
  const ax = p.axis, ay = [-ax[1], ax[0]]; const [cx, cz] = p.center;
  for (let s = -p.len / 2; s <= p.len / 2; s += 24) for (let t = -p.wid / 2; t <= p.wid / 2; t += 18) {
    const x = cx + ax[0] * s + ay[0] * t, z = cz + ax[1] * s + ay[1] * t;
    if (!insidePolys(p.polys, x, z) || edgeDist(p.polys, x, z) < 3) continue;
    g.box([-0.4, 0, -0.4], [0.4, h - 0.9, 0.4], M.column.c, M.column.e, m4.basis([ax[0], 0, ax[1]], [0, 1, 0], [x, 0, z]));
  }
}

// ------------------------------------------------------------------------------------------------ hangars
// walls: corrugated cladding to the eaves; the door wall (the OSM edges along the door side found by the data tool) gets
// door leaves up to doorH and a darker header; roof: flat (+ parapet), 'barrel' (one vault, ridge parallel to the door)
// or 'multi' (n vaults front-to-back, one per bay); vault rise and door height are [inf].
export function buildHangar(g, hg) {
  const h = +hg.h; const doorH = Math.max(8, Math.min(26, h * 0.72)); const D = hg.door || null;
  const [ea, eb] = D ? D.edge : [[0, 0], [0, 0]]; const dn = D ? D.normal : [0, 0];
  const dt = [eb[0] - ea[0], eb[1] - ea[1]]; const dl = Math.hypot(dt[0], dt[1]) || 1; dt[0] /= dl; dt[1] /= dl;
  const onDoor = (a, b) => {
    if (!D) return false; const ex = b[0] - a[0], ez = b[1] - a[1]; const L = Math.hypot(ex, ez); if (L < 8) return false;
    const par = Math.abs((ex * dt[0] + ez * dt[1]) / L); const mx = (a[0] + b[0]) / 2 - ea[0], mz = (a[1] + b[1]) / 2 - ea[1];
    return par > 0.97 && Math.abs(mx * dn[0] + mz * dn[1]) < 5;
  };
  for (const pl of hg.polys) pl.forEach((r, ri) => {
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      if (ri === 0 && onDoor(a, b)) {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const jamb = Math.min(5, L * 0.06);
        const A2 = [a[0] + u[0] * jamb, a[1] + u[1] * jamb], B2 = [b[0] - u[0] * jamb, b[1] - u[1] * jamb];
        wallRing(g, [a, A2], [[0, h, M.clad]], true); wallRing(g, [B2, b], [[0, h, M.clad]], true);
        segWall(g, a, A2, 0, h, M.clad, r); segWall(g, B2, b, 0, h, M.clad, r);
        segWall(g, A2, B2, 0, doorH, M.door, r); segWall(g, A2, B2, doorH, h, M.cladDark, r);
      } else segWall(g, a, b, 0, h, M.clad, r, ri !== 0);
    }
  });
  // roof over the minimum rectangle (centre / axis / len / wid from the data tool)
  const ax = hg.axis, ay = [-ax[1], ax[0]]; const [cx, cz] = hg.center; const L = hg.len, W = hg.wid;
  const P = (s, t, y) => [cx + ax[0] * s + ay[0] * t, y, cz + ax[1] * s + ay[1] * t];
  if (hg.roof === 'flat' || !D) { capPolys(g, hg.polys, h, M.roofLight, true); parapet(g, hg.polys, h, 0.8, M.cladDark); return; }
  // door normal in (s, t): which rectangle axis runs front-to-back
  const nS = Math.abs(dn[0] * ax[0] + dn[1] * ax[1]) > 0.7;          // door normal along the long axis?
  const depth = nS ? L : W, width = nS ? W : L;
  const F = (u, v, y) => nS ? P(v, u, y) : P(u, v, y);              // u along the door, v front-to-back
  const vaults = hg.roof === 'multi' ? Math.max(2, hg.bays || 2) : 1;
  const NS = 12;
  if (vaults === 1) {   // one vault, ridge parallel to the door: y(v) over the depth
    const rise = Math.min(0.06 * depth, 4.5); const yv = (v) => h + rise * (1 - Math.pow(2 * v / depth, 2));
    for (let k = 0; k < NS; k++) {
      const v0 = -depth / 2 + depth * k / NS, v1 = v0 + depth / NS;
      quadUp(g, F(-width / 2, v0, yv(v0)), F(width / 2, v0, yv(v0)), F(width / 2, v1, yv(v1)), F(-width / 2, v1, yv(v1)), M.roofLight);
      for (const su of [-1, 1]) tri(g, F(su * width / 2, v0, h), F(su * width / 2, v0, yv(v0)), F(su * width / 2, v1, yv(v1)), M.clad, [su * (nS ? ay[0] : ax[0]), 0, su * (nS ? ay[1] : ax[1])], F(su * width / 2, v1, h));
    }
  } else {              // n vaults front-to-back, side by side along the door
    const bw = width / vaults; const rise = Math.min(0.1 * bw, 5); const yu = (u) => { const f = ((u + width / 2) / bw) % 1; return h + rise * (1 - Math.pow(2 * f - 1, 2)); };
    for (let b = 0; b < vaults; b++) for (let k = 0; k < NS; k++) {
      const u0 = -width / 2 + b * bw + bw * k / NS, u1 = u0 + bw / NS; const y0 = yu(u0 + 1e-6), y1 = k === NS - 1 ? h : yu(u1);
      quadUp(g, F(u0, -depth / 2, y0), F(u1, -depth / 2, y1), F(u1, depth / 2, y1), F(u0, depth / 2, y0), M.roofLight);
      for (const sv of [-1, 1]) tri(g, F(u0, sv * depth / 2, h), F(u0, sv * depth / 2, y0), F(u1, sv * depth / 2, y1), M.clad, [sv * (nS ? ax[0] : ay[0]), 0, sv * (nS ? ax[1] : ay[1])], F(u1, sv * depth / 2, h));
    }
  }
}
// a single wall segment a-b facing away from the ring's interior (outer) or into the hole
function segWall(g, a, b, y0, y1, mt, ring, hole = false) {
  const pos = ringArea(ring) > 0; const leftOut = (pos === hole);
  const A0 = [a[0], y0, a[1]], B0 = [b[0], y0, b[1]], B1 = [b[0], y1, b[1]], A1 = [a[0], y1, a[1]];
  if (leftOut) g.quad(A0, B0, B1, A1, mt.c, mt.e); else g.quad(B0, A0, A1, B1, mt.c, mt.e);
}
// quad whose normal is forced upward-facing; tri() = gable infill (a quad with an outward normal n)
function quadUp(g, p0, p1, p2, p3, mt) { const n = v3.cross(v3.sub(p1, p0), v3.sub(p3, p0)); if (n[1] >= 0) g.quad(p0, p1, p2, p3, mt.c, mt.e); else g.quad(p1, p0, p3, p2, mt.c, mt.e); }
function tri(g, a, b, c, mt, n, d) { const q = v3.cross(v3.sub(c, a), v3.sub(b, a)); if (v3.dot(q, n) >= 0) g.quad(a, d, c, b, mt.c, mt.e); else g.quad(a, b, c, d, mt.c, mt.e); }

// ------------------------------------------------------------------------------------------------ towers
// East control tower (data dims from photo 02, see tools/buildings/build_buildings3d.py), built in local coordinates
// around the tower axis: square shaft with a dark slot on the face towards the runways (west), inverted frustum head with
// two rows of small windows, octagonal (chamfered-square) cab leaning outward, roof slab and roof block, all at or below
// the AIP obstacle top [form inf].
export function buildControlTower(t) {
  const g = new Geo(); const D = t.dims; const H = +t.h;
  const yaw = (t.yaw_deg || 0) * Math.PI / 180; const f = [Math.sin(yaw), 0, -Math.cos(yaw)]; const r = [-f[2], 0, f[0]];
  // local frame: X = r (across the runway grid), Z = f (along it); the slot goes on the side facing west (-x world)
  const B = m4.basis(r, [0, 1, 0], [0, 0, 0]);
  const P = (x, y, z) => m4.xform(B, [x, y, z]);
  const hw = D.shaft_w / 2;
  g.box([-hw, 0, -hw], [hw, D.flare_y0, hw], M.concrete.c, M.concrete.e, B);
  g.box([-hw - 2.5, 0, -hw - 2.5], [hw + 2.5, 4.0, hw + 2.5], M.concrete.c, M.concrete.e, B);   // entrance plinth [inf]
  // dark vertical slot on the face whose outward normal points most to the west (-x world)
  const faces = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const westFace = faces.reduce((best, fc) => { const w = m4.xform(B, [fc[0], 0, fc[1]]); return (w[0] < best.w) ? { fc, w: w[0] } : best; }, { fc: null, w: 1e9 }).fc;
  const sw = D.slot_w / 2, so = hw + 0.04;
  const panel = (fc, s0, s1, y0, y1, off, mt) => {
    const n = [fc[0], 0, fc[1]], tng = [fc[1], 0, -fc[0]];   // tng x up = n (right-handed: right of the viewer facing the face)
    const p = (s, y) => P(n[0] * off + tng[0] * s, y, n[2] * off + tng[2] * s);
    g.quad(p(s0, y0), p(s1, y0), p(s1, y1), p(s0, y1), mt.c, mt.e);
  };
  panel(westFace, -sw, sw, 4.0, D.flare_y0 + 1.0, so, M.slot);
  // head: inverted frustum from flare_y0 (shaft width) to head_y1 (head_w), 4 slanted faces + windows
  const y0 = D.flare_y0, y1 = D.head_y1, w0 = hw, w1 = D.head_w / 2;
  for (const fc of faces) {
    const n = [fc[0], 0, fc[1]], tng = [fc[1], 0, -fc[0]];
    const p = (s, y, w) => P(n[0] * w + tng[0] * s, y, n[2] * w + tng[2] * s);
    g.quad(p(-w0, y0, w0), p(w0, y0, w0), p(w1, y1, w1), p(-w1, y1, w1), M.concrete.c, M.concrete.e);
    // windows: lower row 1 per face, upper row 3 per face (photo 02), 1.0 x 1.1 m, just proud of the slanted face
    for (const [yr, nwin] of [[D.window_rows[0], 1], [D.window_rows[1], 3]]) {
      const k = (yr - y0) / (y1 - y0); const wk = w0 + (w1 - w0) * k + 0.06; const sp = wk * 0.42;
      for (let i = 0; i < nwin; i++) { const s = nwin === 1 ? (fc === westFace ? -sp : 0) : (i - 1) * sp; const kk = (yr + 0.55 - y0) / (y1 - y0), wk2 = w0 + (w1 - w0) * kk + 0.06; const kk0 = (yr - 0.55 - y0) / (y1 - y0), wk0 = w0 + (w1 - w0) * kk0 + 0.06;
        g.quad(p(s - 0.5, yr - 0.55, wk0), p(s + 0.5, yr - 0.55, wk0), p(s + 0.5, yr + 0.55, wk2), p(s - 0.5, yr + 0.55, wk2), M.window.c, M.window.e); }
    }
  }
  // terrace floor at head_y1 (closes the frustum top): grey roof membrane on top (fix round 1: the pale concrete top glared
  // white across the lower part of the in-app Tower view) [inf]
  g.box([-w1, y1 - 0.4, -w1], [w1, y1, w1], M.concrete.c, M.concrete.e, B, ['px', 'nx', 'pz', 'nz', 'ny']);
  g.box([-w1, y1 - 0.4, -w1], [w1, y1, w1], M.terrace.c, M.terrace.e, B, ['py']);
  // cab: chamfered square (octagon with long / short sides), glazing from head_y1 to cab_y1, leaning outward
  const oct = (w, ch) => [[w, -w + ch], [w, w - ch], [w - ch, w], [-w + ch, w], [-w, w - ch], [-w, -w + ch], [-w + ch, -w], [w - ch, -w]];
  const cb = oct(D.cab_w0 / 2, D.cab_w0 * 0.17), ct = oct(D.cab_w1 / 2, D.cab_w1 * 0.17);
  const cy0 = y1, cy1 = D.cab_y1;
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8; const a0 = P(cb[i][0], cy0, cb[i][1]), b0 = P(cb[j][0], cy0, cb[j][1]), b1 = P(ct[j][0], cy1, ct[j][1]), a1 = P(ct[i][0], cy1, ct[i][1]);
    // octagon is listed counter-clockwise in (X, Z) local = clockwise seen from above; order for outward faces
    g.quad(b0, a0, a1, b1, M.cab.c, M.cab.e);
  }
  // cab floor / console band (matte: it fills the lower part of the in-app Tower view) and roof slab (cab_y1 .. H)
  g.box([-D.cab_w0 / 2, cy0, -D.cab_w0 / 2], [D.cab_w0 / 2, cy0 + 0.6, D.cab_w0 / 2], M.console.c, M.console.e, B);
  // the AIP obstacle elevation is the highest point, so everything stays at or below H: roof slab to H - 0.6, then a
  // set-back roof block (plant / railing) to H; no mast above it [inf]
  const rw = D.roof_w / 2;
  g.box([-rw, cy1, -rw], [rw, H - 0.6, rw], M.white.c, M.white.e, B);
  g.box([-rw + 1.2, H - 0.6, -rw + 1.2], [rw - 1.2, H, rw - 1.2], M.fascia.c, M.fascia.e, B);
  return { geo: g.data(), eye: (cy0 + 1.6), top: H };
}
// untyped SW towers: the OSM footprint extruded to the rule height, a dark band near the top, a rooftop mast [inf]
export function buildBlockTower(g, t) {
  const h = +t.h;
  wallPolys(g, t.polys, [[0, h - 5.5, M.concrete], [h - 5.5, h - 1.5, M.glass], [h - 1.5, h, M.concrete]]);
  capPolys(g, t.polys, h, M.roofDark, true); parapet(g, t.polys, h, 0.8, M.concrete);
  g.cylinder(0.25, 8, 8, M.vent.c, M.vent.e, m4.translate(t.center[0], h, t.center[1]), true);
}

// ------------------------------------------------------------------------------------------------ context LOD blocks
// context buildings of the detailed extent (data/sha_airport.js context.buildings, minus the hub parts drawn above):
// one low-detail block each - walls to the data height (rule heights, inf), a parapet, a flat roof; facade by kind
// (punched windows for housing / offices, concrete panels otherwise, glass for tall offices); wall tint per building from
// a palette by id hash, roofs darker than walls [all inf].
// Fix round 1 (review L5, "snow city"): the old tints (linear 0.50-0.66) and the uniform 0.30-0.38 roofs read as white
// blocks from above. Walls now come from a Shanghai-like palette (linear luminance ~0.25-0.52: grey concrete, beige / buff
// tile, brick, warm white tile, blue-grey) with a +-8 % per-building variation from a second hash; roofs are 0.16-0.30
// grey (asphalt / concrete / gravel) and a share of industrial / commercial roofs are blue or grey steel (aerials 21 / 24:
// blue steel roofs on factory sheds) [inf: palette and shares read from the open aerials, not measured].
const WALLS = [
  [0.40, 0.40, 0.39], [0.46, 0.45, 0.43], [0.34, 0.34, 0.34],   // grey concrete
  [0.50, 0.44, 0.35], [0.44, 0.39, 0.31],                       // beige / buff tile
  [0.36, 0.21, 0.15], [0.30, 0.19, 0.14],                       // brick
  [0.55, 0.53, 0.49],                                           // warm white tile
  [0.33, 0.36, 0.40],                                           // blue-grey
];
const W_SHARE = [0.13, 0.13, 0.10, 0.13, 0.10, 0.08, 0.05, 0.18, 0.10];   // cumulative pick by hash
function pickWall(k) { let a = 0; for (let i = 0; i < WALLS.length; i++) { a += W_SHARE[i]; if (k < a) return WALLS[i]; } return WALLS[WALLS.length - 1]; }
export const CONTEXT_PALETTE = { walls: WALLS, shares: W_SHARE, roofGrey: [0.16, 0.30], steelBlue: [0.10, 0.17, 0.27], steelGrey: [0.30, 0.31, 0.33], src: 'inf (aerials 21 / 24, photos 02 / 22)' };
export function contextColours(id, kind) {
  const k = hash01(id), k2 = hash01(id + '#v'), k3 = hash01(id + '#r');
  const v = 0.92 + 0.16 * k2; const w = pickWall(k).map(c => c * v);
  let roof; const g = 0.16 + 0.14 * k3;
  if (/industrial|commercial/.test(kind) && k3 > 0.6) roof = k3 > 0.8 ? CONTEXT_PALETTE.steelBlue : CONTEXT_PALETTE.steelGrey;
  else roof = [g, g * 0.99, g * 0.96];
  // roofs stay darker than their walls (<= 0.8 x the wall luminance; brick walls are dark)
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; const kr = Math.min(1, 0.8 * lum(w) / lum(roof));
  return { wall: w, roof: roof.map(c => c * kr) };
}
export function buildContextBlocks(g, buildings, skip) {
  let n = 0;
  for (const b of buildings) {
    if (skip.has(b.id)) continue;
    const h = Math.max(3, +b.height_m || 10);
    const kind = b.kind || 'building'; const C = contextColours(b.id, kind); const tint = C.wall;
    let wall;
    if (/apartments|residential|house|hotel/.test(kind)) wall = { c: [...tint, 1], e: [0.9, 0, 6, 0] };
    else if (/office|commercial/.test(kind)) wall = h >= 28 ? { c: [0.1, 0.1, 0.1, 1], e: [0.1, 0, 1, 0] } : { c: [...tint, 1], e: [0.85, 0, 6, 0] };
    else if (/industrial/.test(kind)) wall = { c: [0.50, 0.51, 0.53, 1], e: [0.6, 0.3, 4, 0] };
    else wall = { c: [...tint, 1], e: [0.9, 0, 2, 0] };
    const rings = [b.ring, ...((b.more_rings || []).map(r => Array.isArray(r[0][0]) ? r[0] : r))].filter(r => r && r.length >= 3);
    const polys = rings.map(r => [ringArea(r) > 0 ? r : r.slice().reverse()]);
    wallPolys(g, polys, [[-0.5, h, wall]]);
    const roof = { c: [...C.roof, 1], e: [0.9, 0, 5, 0] };
    capPolys(g, polys, h, roof, true);
    if (h > 6) parapet(g, polys, h, 0.7, { c: [tint[0] * 0.85, tint[1] * 0.85, tint[2] * 0.85, 1], e: [0.9, 0, 0, 0] });
    n++;
  }
  return n;
}

// ------------------------------------------------------------------------------------------------ canal and river banks
// low embankment kerbs (0.5 m high, 0.35 m wide) along the OSM water areas and along canal / river / stream lines that do
// not run inside a water area, offset by the core's drawn half-width (js/world/ground.js WATER_W) [inf: form, height,
// widths]; the water itself stays the ground shader's (core). Ditches and drains get none.
const BANK_W = { river: 16, canal: 10, stream: 5 };
const BANK = { c: [0.46, 0.45, 0.42, 1], e: [0.85, 0, 17, 0] };   // mat 17: kerb, fades out beyond ~650-850 m (fix 1, review M6) [inf]
function kerb(g, a, b, h = 0.5, w = 0.35) {
  const dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz); if (L < 0.5) return 0;
  g.box([-L / 2, -0.4, -w / 2], [L / 2, h, w / 2], BANK.c, BANK.e, m4.basis([dx / L, 0, dz / L], [0, 1, 0], [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2]), ['px', 'nx', 'py', 'pz', 'nz']);
  return L;
}
function offsetLine(pts, d) {   // polyline offset by d (left positive), mitred, mitre clamped
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const n0 = i > 0 ? nrm(a, p) : nrm(p, b), n1 = i < pts.length - 1 ? nrm(p, b) : nrm(a, p);
    let nx = n0[0] + n1[0], nz = n0[1] + n1[1]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const k = Math.min(2.5, 1 / Math.max(0.3, nx * n0[0] + nz * n0[1]));
    out.push([p[0] + nx * d * k, p[1] + nz * d * k]);
  }
  return out;
}
function nrm(a, b) { const dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; }
// where the segment a-b crosses the ring edges of `polys` ([outer, ...holes] each with .bb): the parts between the crossings
function pieces(a, b, polys) {
  const dx = b[0] - a[0], dz = b[1] - a[1], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]); const T = [0, 1];
  for (const pl of polys) { const B = pl.bb; if (B[0] > x1 || B[2] < x0 || B[1] > z1 || B[3] < z0) continue;
    for (const r of pl) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; if ((p[0] < x0 && q[0] < x0) || (p[0] > x1 && q[0] > x1) || (p[1] < z0 && q[1] < z0) || (p[1] > z1 && q[1] > z1)) continue; const ex = q[0] - p[0], ez = q[1] - p[1], D = dx * ez - dz * ex; if (Math.abs(D) < 1e-9) continue;
      const t = ((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / D, u = ((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / D; if (t > 0 && t < 1 && u >= 0 && u <= 1) T.push(t); } }
  T.sort((m, n) => m - n); const at = (t) => [a[0] + dx * t, a[1] + dz * t], out = []; for (let i = 0; i + 1 < T.length; i++) if (T[i + 1] - T[i] > 1e-6) out.push([at(T[i]), at(T[i + 1])]); return out;
}
const boxed = (polys) => polys.map(pl => { const o = pl.slice(); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of pl[0]) { x0 = Math.min(x0, p[0]); z0 = Math.min(z0, p[1]); x1 = Math.max(x1, p[0]); z1 = Math.max(z1, p[1]); } o.bb = [x0, z0, x1, z1]; return o; });
const within = (polys, x, z) => polys.some(pl => x >= pl.bb[0] && x <= pl.bb[2] && z >= pl.bb[1] && z <= pl.bb[3] && insidePolys([pl], x, z));
/** the airside pavement of data/sha_airport.js as polygons [outer, ...holes] (what js/world/ground.js paints) */
export function airsidePavement(airport) {
  const S = airport.surfaces || {}, L = (a) => (a || []).map(p => [p.ring, ...(p.holes || [])]);
  return ['runway', 'runway_shoulders_blast_pads', 'taxiway', 'taxiway_shoulders'].flatMap(k => L(S[k])).concat(L(airport.aprons), L(airport.helipads));
}
/**
 * Kerbs along the water; `pave` = airsidePavement(). No kerb lies on pavement, nor along a line with water on both sides (an outline
 * shared by two areas). Where pavement crosses a water area (taxiway BN, a bridge in the data) a kerb of the same form runs along its
 * edge over the water, just outside the pavement [inf]. on(a, b): called for every kerb drawn (the test).
 */
export function buildWaterEdges(g, context, pave = [], on = null) {
  const areas = boxed((context.water_areas || []).map(w => [w.ring, ...(w.holes || [])])), P = boxed(pave);
  const inArea = (x, z) => within(areas, x, z), paved = (x, z) => within(P, x, z);
  let len = 0; const K = (a, b) => { const l = kerb(g, a, b); if (l && on) on(a, b); len += l; };
  // both sides of the middle of a piece, 0.3 m off the line
  const sides = (a, b, f) => { const n = nrm(a, b), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; return [f(x + n[0] * 0.3, z + n[1] * 0.3), f(x - n[0] * 0.3, z - n[1] * 0.3)]; };
  const dry = (a, b) => sides(a, b, paved).every(v => !v);
  for (const pl of areas) for (const r of pl) for (let i = 0; i < r.length; i++) for (const [a, b] of pieces(r[i], r[(i + 1) % r.length], [...P, ...areas.filter(q => q !== pl)])) if (dry(a, b) && !sides(a, b, inArea).every(v => v)) K(a, b);
  for (const w of context.water_lines || []) {
    const hw = BANK_W[w.waterway]; if (!hw || (w.tunnel && w.tunnel !== 'no')) continue;
    for (const ln of w.lines || []) {
      // split the line into runs outside the water areas
      let run = [];
      const flush = () => { if (run.length >= 2) for (const s of [hw / 2, -hw / 2]) { const o = offsetLine(run, s); for (let i = 0; i + 1 < o.length; i++) for (const [a, b] of pieces(o[i], o[i + 1], P)) if (dry(a, b)) K(a, b); } run = []; };
      for (let i = 0; i < ln.length; i++) { if (inArea(ln[i][0], ln[i][1])) flush(); else run.push(ln[i]); }
      flush();
    }
  }
  // the edges of pavement over water
  const near = P.filter(p => areas.some(q => p.bb[0] < q.bb[2] && p.bb[2] > q.bb[0] && p.bb[1] < q.bb[3] && p.bb[3] > q.bb[1]));
  for (const pl of near) for (const r of pl) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; if (!areas.some(A => Math.min(p[0], q[0]) < A.bb[2] && Math.max(p[0], q[0]) > A.bb[0] && Math.min(p[1], q[1]) < A.bb[3] && Math.max(p[1], q[1]) > A.bb[1])) continue;
    for (const [a, b] of pieces(p, q, [...areas, ...near.filter(o => o !== pl)])) { if (!inArea((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue; const [l, m] = sides(a, b, paved); if (l === m) continue; const n = nrm(a, b), d = l ? -0.2 : 0.2; K([a[0] + n[0] * d, a[1] + n[1] * d], [b[0] + n[0] * d, b[1] + n[1] * d]); } }
  return Math.round(len);
}
