// HWD buildings: hangar rows (T-hangar / box), the control tower, the terminal / airport administration building, the
// FBO hangars, the fire station and the other OSM buildings inside the aerodrome - simple solid prisms on the real
// footprints (Phase 4 adds doors, detail and measured heights).
// Replaces sfo3d/js/live/terminals.js @ a967f9b (fork map 1.3: "replace (tower from OSM way 204803620, 15.85 m)"). Kept
// from sfo3d: the Geo builder and the object shader material ids (2 concrete panels, 4 corrugated metal, 5 flat roof,
// 6 punched windows, 12 tower cab glass, js/shaders/objects.js), one render item per building with a world bbox.
// Sources: footprints = OpenStreetMap (data/hwd_airport.json hangars[] / buildings[], ODbL); heights = js/world/site.js
// HEIGHT_RULES (only the tower's 15.85 m is sourced, OSM height tag; every other height is [inf] and reported as such);
// roof shapes, wall colours and the tower's glazing band are [inf] (NAIP 2024 shows white hangar roofs with a ridge
// line, refs/cache/naip/naip_visual_notes.json; it does not show walls or doors).
import { Mesh } from '../gl.js';
import { Geo } from '../geom.js';
import { v3 } from '../math.js';
import { earcut } from '../world/earcut.js';
import { minRect } from '../world/site.js';
import { SITE } from '../world/site_model.js';
import { BUILDINGS } from '../../data/buildings/buildings.js';
import { Kit, MAT, PITCH, facesOf, faceAt, sideFor, uOn, inset, roofFn, ccw as ringOut } from '../world/building_kit.js';
import { text as glyphText } from '../world/glyphs.js';

// [rough, metal, matID, emissive] (js/shaders/objects.js)
const E_METAL = [0.55, 0.35, 4, 0], E_ROOF = [0.7, 0.1, 5, 0], E_CONC = [0.85, 0, 2, 0], E_WIN = [0.6, 0, 6, 0], E_CAB = [0.1, 0, 12, 0], E_PLAIN = [0.85, 0, 0, 0];
// colours (linear albedo) [inf]: hangar walls light grey / off-white metal, roofs white (NAIP 2024 roofs read white)
const C_TWALL = [0.55, 0.55, 0.52, 1], C_BWALL = [0.50, 0.52, 0.54, 1], C_ROOF = [0.62, 0.62, 0.60, 1], C_BLD = [0.55, 0.52, 0.47, 1], C_TWR = [0.58, 0.56, 0.52, 1], C_FIRE = [0.50, 0.30, 0.25, 1];

function area2(r) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
const ccw = (r) => area2(r) > 0 ? r : r.slice().reverse();   // positive (x, z) shoelace area: walls face outward
// vertical walls of ring r from y0 to y1(i, point) (per-vertex top height)
function walls(g, r, y0, ytop, c, e) {
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    g.quad([a[0], y0, a[1]], [a[0], ytop(a), a[1]], [b[0], ytop(b), b[1]], [b[0], y0, b[1]], c, e);
  }
}
// flat cap with explicit up orientation
function cap(g, r, y, c, e) {
  const flat = []; for (const p of r) flat.push(p[0], p[1]);
  const t = earcut(flat); const base = g.nv;
  for (const p of r) g.vert([p[0], y, p[1]], [0, 1, 0], c, e);
  for (let i = 0; i < t.length; i += 3) {
    const A = r[t[i]], B = r[t[i + 1]], C = r[t[i + 2]];
    const ny = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);   // y of cross(B-A, C-A)
    if (ny >= 0) g.tri(base + t[i], base + t[i + 1], base + t[i + 2]); else g.tri(base + t[i], base + t[i + 2], base + t[i + 1]);
  }
}
// gable roof over a 4-vertex near-rectangular footprint: ridge along the long axis, `rise` m above the eave
function gable(g, r, yE, rise, cRoof, eRoof, cWall, eWall) {
  const mr = minRect(r); const u = mr.u;
  // order so that edges 0-1 and 2-3 are the long sides
  let k0 = 0, best = -1; for (let i = 0; i < 4; i++) { const a = r[i], b = r[(i + 1) % 4]; const d = Math.abs((b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1]); if (d > best) { best = d; k0 = i; } }
  const c = [0, 1, 2, 3].map(i => r[(k0 + i) % 4]);
  const m03 = [(c[0][0] + c[3][0]) / 2, (c[0][1] + c[3][1]) / 2], m12 = [(c[1][0] + c[2][0]) / 2, (c[1][1] + c[2][1]) / 2];
  const P = (p, y) => [p[0], y, p[1]]; const yR = yE + rise;
  const quadOut = (a, b, cc, d, want) => { const n = v3.cross(v3.sub(b, a), v3.sub(d, a)); if (v3.dot(n, want) < 0) g.quad(a, d, cc, b, cRoof, eRoof); else g.quad(a, b, cc, d, cRoof, eRoof); };
  const ctr = [(c[0][0] + c[2][0]) / 2, 0, (c[0][1] + c[2][1]) / 2];
  const outOf = (q) => v3.add(v3.sub([q[0], 0, q[1]], ctr), [0, 2 * Math.max(1, rise), 0]);
  quadOut(P(c[0], yE), P(c[1], yE), P(m12, yR), P(m03, yR), outOf([(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2]));
  quadOut(P(c[2], yE), P(c[3], yE), P(m03, yR), P(m12, yR), outOf([(c[2][0] + c[3][0]) / 2, (c[2][1] + c[3][1]) / 2]));
  // gable-end triangles (wall material)
  for (const [a, b, m] of [[c[1], c[2], m12], [c[3], c[0], m03]]) {
    const A = P(a, yE), B = P(b, yE), M = P(m, yR); const want = v3.sub([m[0], 0, m[1]], ctr);
    const n = v3.cross(v3.sub(B, A), v3.sub(M, A)); const nn = v3.norm(v3.dot(n, want) < 0 ? v3.mul(n, -1) : n);
    const i0 = g.vert(A, nn, cWall, eWall), i1 = g.vert(B, nn, cWall, eWall), i2 = g.vert(M, nn, cWall, eWall);
    if (v3.dot(n, want) < 0) g.tri(i0, i2, i1); else g.tri(i0, i1, i2);
  }
}

/** One render item per building. Returns {items, stats, list}; with the measured airport (js/world/site_model.js) also {solids, lamps}. */
export function buildBuildings(site, ctx) {
  if (SITE.buildings === 'new') return buildMeasured(site, ctx);
  const items = [], list = [];
  const I4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const add = (g, b, groundRef) => { const d = g.data(); items.push({ mesh: new Mesh(d), prog: 'obj', model: I4, bbox: d.bbox, castShadow: true, groundRef, uniforms: { uEmissiveBoost: 1 }, building: b.id }); return d.idx.length / 3; };
  let tris = 0;
  for (const b of site.buildings) {
    const r = ccw(b.ring); const g = new Geo();
    let ymin = 1e9; for (const p of r) ymin = Math.min(ymin, site.groundY(p[0], p[1]));
    const yG = site.groundY(b.centroid[0], b.centroid[1]); const y0 = ymin - 0.3; const H = b.height_m;
    const rect = r.length === 4 && minRect(r).len * minRect(r).wid <= Math.abs(area2(r)) * 1.1;
    if (b.kind === 't_hangar_row' || b.kind === 'box_hangar') {
      const rise = b.kind === 't_hangar_row' ? 0.8 : Math.min(1.6, 0.06 * minRect(r).wid);   // low-pitch roof [inf]
      const yE = yG + H - (rect ? rise : 0);
      const cw = b.kind === 't_hangar_row' ? C_TWALL : C_BWALL;
      walls(g, r, y0, () => yE, cw, E_METAL);
      if (rect) gable(g, r, yE, rise, C_ROOF, E_METAL, cw, E_METAL); else cap(g, r, yE, C_ROOF, E_ROOF);
    } else if (b.kind === 'control_tower') {
      // OSM footprint and total height (15.85 m, obs). Fix round 1: only the tall part (site TOWER_TALL, by eye on NAIP,
      // [inf]) rises to 15.85 m with the cab glazing band; the rest of the ring is a single-storey base [inf]. The base is
      // the whole ring (the shaft stands on it), so no inner wall is needed.
      const T = b.tall; const yTop = yG + H, yGl0 = yTop - 3.25, yGl1 = yTop - 0.85;
      const yB = T ? yG + T.baseH : yGl0; const rt = T ? ccw(T.ring) : r;
      if (T) { walls(g, r, y0, () => yB, C_BLD, E_CONC); cap(g, r, yB, C_ROOF, E_ROOF); }
      walls(g, rt, T ? yB - 0.1 : y0, () => yGl0, C_TWR, E_CONC);
      walls(g, rt, yGl0, () => yGl1, [0.05, 0.06, 0.07, 1], E_CAB);
      walls(g, rt, yGl1, () => yTop, C_TWR, E_CONC);
      cap(g, rt, yTop, C_ROOF, E_ROOF);
    } else {
      walls(g, r, y0, () => yG + H, b.kind === 'fire_station' && H > 5 ? C_FIRE : C_BLD, b.kind === 'terminal_admin' ? E_WIN : E_CONC);
      cap(g, r, yG + H, C_ROOF, E_ROOF);
    }
    tris += add(g, b, yG);
    list.push({ id: b.id, kind: b.kind, name: b.name, height_m: H, height_src: b.height_src, footprint_src: b.footprint_src || 'obs (OSM)', ...(b.tall ? { tall_part: 'inf (NAIP 2022 + 2024 by eye, ~8 x 9 m)', base_h_m: b.tall.baseH } : {}) });
  }
  return { items, list, stats: { buildings: list.length, tris } };
}

// ================================================================================================ the measured buildings (phase 4)
const XY = (c) => [...c, 1], shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k, c[3] ?? 1], C_FRAME = [0.10, 0.10, 0.11, 1], C_POST = [0.23, 0.24, 0.26, 1], C_STEEL = [0.36, 0.36, 0.35, 1];
const R = (p = PITCH) => [0.55, 0, MAT.RIB, p], E_PL = [0.6, 0.1, 0, 0], E_FRAME = [0.45, 0.2, 0, 0], E_SHEET = [0.5, 0, 0, 0];
const wallExt = (m) => m.pattern === 'ribbed' ? R() : m.pattern === 'panel' ? [0.6, 0, MAT.PLASTER, 1.22] : m.pattern === 'concrete' ? [0.85, 0, MAT.PLASTER, 2.4] : m.pattern === 'plain' ? R(0.2) : [0.85, 0, MAT.PLASTER, 0];

/** base plane of a building: the ground around it, leaning along the ridge as the laser found the roof lean */
function baseOf(b, site) {
  const S = []; for (const p of b.parts) for (let i = 0; i < p.ring.length; i++) { const a = p.ring[i], c = p.ring[(i + 1) % p.ring.length]; for (const t of [0, 0.5]) S.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]); }
  const r = b.parts[0].roof, sl = r.slope || 0, L = (x, z) => sl ? ((x - r.centre[0]) * r.axis[0] + (z - r.centre[1]) * r.axis[1]) * sl : 0;
  const ys = S.map(p => site.groundY(p[0], p[1]) - L(p[0], p[1])).sort((p, q) => p - q), y = ys[ys.length >> 1];
  const at = (x, z) => y + L(x, z); let low = Math.min(...ys) - y, high = Math.max(...ys) - y;
  // the lowest ground beside every wall, a point each metre: corners and middles alone miss a hollow between them (F-098)
  for (const p of b.parts) for (const f of facesOf(ringOut(p.ring))) low = Math.min(low, lowGround(site, at, f, -f.l / 2, f.l / 2, -0.5, 0.1));
  return { y, at, low, high };
}
/** the lowest ground (metres above the base plane) along a piece of a face, u0 to u1, between o0 behind its line and o1 in front of it */
function lowGround(site, at, f, u0, u1, o0, o1) {
  let m = 1e9; const n = Math.max(2, Math.ceil((u1 - u0) / 0.9)); for (let i = 0; i <= n; i++) for (const o of [o0, (o0 + o1) / 2, o1]) { const u = u0 + (u1 - u0) * i / n, x = f.m[0] + f.r[0] * u + f.n[0] * o, z = f.m[1] + f.r[1] * u + f.n[1] * o; m = Math.min(m, site.groundY(x, z) - at(x, z)); } return m;
}

/** the opening a door cuts into its wall */
const holeOf = (d, u) => ({ u0: u - d.w / 2, u1: u + d.w / 2, h0: -9, h1: d.h, d });

function doorLeaves(K, f, d, u, o, m, LOW) {   // o: the wall plane in front of which (rail) or behind which the leaves hang; LOW: foot of leaves and frame, under the lowest ground of the opening
  const col = XY(d.col || m.wall.c), w = d.w, h = d.h, x0 = u - w / 2, leaf = (n) => [0.55, 0, MAT.LEAF, ((n * 0.618 + (Math.abs(d.c[0] * 7.3 + d.c[1] * 3.1) % 1)) % 1)], edge = shade(col, 0.45);
  const tint = (i) => shade(col, 0.95 + 0.09 * K.rnd());
  if (d.kind === 'man') {
    K.panel(f, x0, x0 + w, LOW, h, o - 0.05, shade(XY(m.wall.c), 0.82), [0.5, 0, 0, 0]); for (const s of [-1, 1]) K.box(f, u + s * w / 2 - 0.05, u + s * w / 2 + 0.05, LOW, h + 0.05, o - 0.05, o + 0.025, C_POST, E_FRAME, 'bd'); K.box(f, x0 - 0.05, x0 + w + 0.05, h, h + 0.07, o - 0.05, o + 0.025, C_POST, E_FRAME, 'b');
    K.box(f, x0 + w - 0.17, x0 + w - 0.07, 0.98, 1.06, o - 0.05, o + 0.02, C_STEEL, [0.3, 0.8, 0, 0], 'b'); return;
  }
  if (d.kind === 'overhead') {   // sections one above the other
    const n = Math.round(h / 0.55), dh = h / n; for (let i = 0; i < n; i++) K.box(f, x0, x0 + w, i ? i * dh + 0.012 : LOW, (i + 1) * dh - 0.012, o - 0.16, o - 0.1, col, [0.45, 0, 0, 0], 'blr');
    K.panel(f, x0, x0 + w, LOW, h, o - 0.17, [0.02, 0.02, 0.02, 1], E_SHEET); if (d.col) K.box(f, x0 + w * 0.12, x0 + w * 0.88, h * 0.60, h * 0.60 + dh * 0.62, o - 0.1, o - 0.088, [0.05, 0.06, 0.07, 1], [0.08, 0, 0, 0], 'b'); return;
  }
  if (d.kind === 'bifold') {
    const H = d.fold || h / 2, t = 0.18, led = d.ledge || (h > 6 ? 1.55 : 0);
    if (!d.open) {
      K.box(f, x0 + 0.02, x0 + w - 0.02, LOW, h - 0.03, o - t - 0.06, o - 0.06, col, [0.5, 0, MAT.BIFOLD, H], 'b', [0.5, 0.2, 0, 0]);
      for (const y of [0.12, H - 0.16, H + 0.16, h - 0.16]) K.box(f, x0 + 0.02, x0 + w - 0.02, y - 0.05, y + 0.05, o - 0.06, o - 0.02, shade(col, 0.72), E_FRAME, 'b');
      if (led > 1) {   // wind truss at the fold: two chords, struts and braces, a sheet on top (laser: ledge 1.3 to 1.7 m deep at the height of the fold)
        const y = H, c = shade(col, 0.62), n = Math.max(4, Math.round(w / 2.4)), oo = o - 0.02 + led; K.box(f, x0 + 0.1, x0 + w - 0.1, y - 0.14, y + 0.14, oo - 0.14, oo, c, E_FRAME); K.box(f, x0 + 0.1, x0 + w - 0.1, y - 0.1, y + 0.1, o - 0.02, o + 0.1, c, E_FRAME, 'b');
        for (let i = 0; i <= n; i++) { const q = x0 + 0.17 + (w - 0.34) * i / n; K.box(f, q - 0.05, q + 0.05, y - 0.08, y + 0.08, o + 0.1, oo - 0.14, c, E_FRAME, 'fb'); if (i < n) { const p = x0 + 0.17 + (w - 0.34) * (i + 1) / n, [a, b] = i % 2 ? [o + 0.1, oo - 0.14] : [oo - 0.14, o + 0.1]; K.bar(K.F(f, q, y, a), K.F(f, p, y, b), 0.09, 0.09, c, E_FRAME, [0, 1, 0], false); } }
        for (let i = 0; i <= n; i += 2) { const q = x0 + 0.17 + (w - 0.34) * i / n; K.bar(K.F(f, q, y - 0.1, oo - 0.1), K.F(f, q, y - 1.25, o - 0.02), 0.08, 0.08, c, E_FRAME, [0, 1, 0], false); }
      }
    } else {     // folded up under the head: two halves, the fold points outward
      const out = Math.min(H * 0.93, 4.7), y1 = h - 0.05, dy = Math.sqrt(Math.max(0.05, H * H - out * out)) * 0.5, F1 = [out, y1 - dy], lo = [0.25, y1 - 2 * dy - 0.35], slab = (a, b, up) => {
        const p = [K.F(f, x0, a[1], o + a[0]), K.F(f, x0 + w, a[1], o + a[0]), K.F(f, x0 + w, b[1], o + b[0]), K.F(f, x0, b[1], o + b[0])], q = [K.F(f, x0, a[1] - 0.2, o + a[0]), K.F(f, x0 + w, a[1] - 0.2, o + a[0]), K.F(f, x0 + w, b[1] - 0.2, o + b[0]), K.F(f, x0, b[1] - 0.2, o + b[0])], e = [0.5, 0, MAT.RIB, PITCH], L = Math.hypot(b[0] - a[0], b[1] - a[1]), uv = [[0, 0], [w, 0], [w, L], [0, L]];
        const fwd = a[0] > b[0]; const T = fwd ? p : [p[3], p[2], p[1], p[0]], B = fwd ? [q[3], q[2], q[1], q[0]] : q; K.quad(...T, col, e, uv); K.quad(...B, shade(col, 0.7), e, uv);
        for (const [i, j, k] of [[0, 3, 1], [2, 1, 1]]) K.quad(...(fwd ? [q[i], q[j], p[j], p[i]] : [q[j], q[i], p[i], p[j]]), shade(col, 0.6), E_SHEET); K.quad(...(fwd ? [q[0], q[1], p[1], p[0]] : [q[3], q[2], p[2], p[3]]), shade(col, 0.6), E_SHEET); };
      slab(F1, [0.05, y1], true); slab([out, y1 - dy - 0.28], lo, false);
      for (const s of [-1, 1]) K.bar(K.F(f, u + s * (w / 2 - 0.3), y1, o - 0.1), K.F(f, u + s * (w / 2 - 0.3), lo[1], o + 0.3), 0.05, 0.05, C_STEEL, E_FRAME, [0, 1, 0], false);
    }
    if (d.wicket && !d.open) wicket(K, f, u + w * 0.32, o - 0.06, col); return;
  }
  if (d.kind === 'one_piece') {
    if (!d.open) { K.box(f, x0 + 0.02, x0 + w - 0.02, LOW, h - 0.03, o - 0.26, o - 0.06, col, [0.5, 0, MAT.RIB, PITCH], 'b', E_SHEET); for (const y of [0.12, h - 0.16]) K.box(f, x0 + 0.02, x0 + w - 0.02, y - 0.06, y + 0.06, o - 0.06, o - 0.03, shade(col, 0.72), E_FRAME, 'b'); if (d.wicket) wicket(K, f, u + w * 0.32, o - 0.06, col); }
    else {       // swung up: the leaf lies level in front of the head, held by two rams
      const y = h - 0.12, L = h - 0.1; K.box(f, x0 + 0.02, x0 + w - 0.02, y - 0.2, y, o - 0.12, o - 0.12 + L, col, [0.5, 0, MAT.RIB, PITCH], '');
      for (const s of [-1, 1]) K.rod(K.F(f, u + s * (w / 2 - 0.12), 1.5, o - 0.2), K.F(f, u + s * (w / 2 - 0.12), y - 0.2, o + 1.75), 0.045, C_STEEL, [0.3, 0.6, 0, 0]);
    } return;
  }
  // sliding leaves, one track behind the other; opened by the share d.open of the width (as far as the stacked leaves allow)
  const n = d.leaves || (d.kind === 't_sliding' ? 4 : 1), wl = w / n, rail = d.mount === 'rail', clear = Math.min(d.open || 0, 1 - 1 / n) * w, tk = 0.055, gap = 0.085;
  for (let i = 0; i < n; i++) {
    const track = d.open ? i : n === 4 ? [1, 0, 0, 1][i] : i % 2, a = Math.max(0, Math.min(i * wl, w - clear - wl)), o1 = rail ? o + 0.34 - track * 0.12 : o - 0.07 - track * gap, x = x0 + a, ov = 0.03;
    K.box(f, x - (i ? ov : 0), x + wl + (i < n - 1 ? ov : 0), LOW, h + (rail ? 0.05 : 0), o1 - tk, o1, tint(i), leaf(i), rail ? '' : 'b', [0.5, 0.2, 0, 0]);
    if (d.kind === 't_sliding' || h < 6) for (const e of [x - (i ? ov : 0), x + wl + (i < n - 1 ? ov : 0) - 0.05]) K.panel(f, e, e + 0.05, LOW, h - 0.02, o1 + 0.006, shade(col, 0.52), E_FRAME);
    if (h > 6) for (const e of [x - (i ? ov : 0), x + wl + (i < n - 1 ? ov : 0) - 0.09]) K.box(f, e, e + 0.09, LOW, h - 0.02, o1, o1 + 0.03, shade(col, 0.66), E_FRAME, 'bd');
    if (h > 6) for (const y of [1.2, h * 0.5, h - 1.2]) K.box(f, x + 0.05, x + wl - 0.05, y - 0.07, y + 0.07, o1, o1 + 0.03, shade(col, 0.8), E_FRAME, 'b');
    if (d.kind === 't_sliding' && !d.open && i === 1) { K.box(f, x + wl - 0.34, x + wl - 0.04, 1.62, 1.76, o1, o1 + 0.006, shade(col, 0.9), E_SHEET, 'b'); K.box(f, x + wl - 0.10, x + wl + 0.12, 1.12, 1.18, o1, o1 + 0.03, C_STEEL, [0.35, 0.7, 0, 0], 'b'); K.box(f, x + wl - 0.02, x + wl + 0.03, 1.03, 1.12, o1 + 0.005, o1 + 0.03, [0.3, 0.24, 0.1, 1], [0.35, 0.7, 0, 0], 'b'); }
  }
}
function wicket(K, f, u, o, col) { K.box(f, u - 0.48, u + 0.48, 0.12, 2.12, o, o + 0.03, shade(col, 0.86), [0.5, 0, 0, 0], 'b'); for (const s of [-1, 1]) K.box(f, u + s * 0.51 - 0.03, u + s * 0.51 + 0.03, 0.1, 2.17, o, o + 0.045, C_POST, E_FRAME, 'b'); K.box(f, u - 0.54, u + 0.54, 2.12, 2.18, o, o + 0.045, C_POST, E_FRAME, 'b'); K.box(f, u + 0.3, u + 0.42, 1.0, 1.07, o + 0.03, o + 0.07, C_STEEL, [0.3, 0.8, 0, 0], 'b'); }

/** inside of an open hangar: floor, ribbed walls and ceiling that get darker to the back; T: a wide bay with a narrow tail part */
function interior(K, f, d, u0, o, depth, kind, site, lit, foot) {
  const x0 = Math.max(-f.l / 2 + 0.2, u0 - d.w / 2 - 0.15), x1 = Math.min(f.l / 2 - 0.2, u0 + d.w / 2 + 0.15), u = (x0 + x1) / 2, h = d.h + 0.25, w = x1 - x0, e = [0.6, 0, MAT.RIB, 0.3], fl = [0.75, 0, MAT.PLASTER, lit ? -1 : 0], c = [0.50, 0.50, 0.49], F = [0.36, 0.355, 0.34], A = (x) => Math.max(0.10, 0.62 * Math.exp(-x / Math.max(3, d.h * 1.3))), col = (q, a) => [q[0], q[1], q[2], a], g = K.g;
  const outline = kind === 'T' ? [[-w / 2, 0], [-w / 2, -5.2], [-2.7, -5.2], [-2.7, -depth], [2.7, -depth], [2.7, -5.2], [w / 2, -5.2], [w / 2, 0]] : [[-w / 2, 0], [-w / 2, -depth], [w / 2, -depth], [w / 2, 0]];
  let fy = -9; for (const q of outline) for (const s of [0, 0.5, 1]) { const p = K.F(f, u + q[0] * s, 0, o + q[1]); fy = Math.max(fy, site.groundY(p[0], p[2]) - p[1]); } fy = Math.max(0.01, Math.min(0.25, fy + 0.015));
  const V = (q, y, sh) => [K.F(f, u + q[0], y, o - 0.28 + Math.min(0, q[1])), col(sh, A(-q[1]))];
  const put = (P, n, ext, uv) => { const i0 = g.nv; P.forEach((p, i) => g.vert(p[0], n, p[1], ext, uv[i])); g.tri(i0, i0 + 1, i0 + 2); g.tri(i0, i0 + 2, i0 + 3); };
  for (let i = 0; i + 1 < outline.length; i++) { const a = outline[i], b = outline[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], P = [V(a, fy, c), V(b, fy, c), V(b, h, c), V(a, h, c)], n0 = [-t[1], t[0]];   // the way round leaves the inside on the right hand
    const dir = [f.r[0] * n0[0] + f.n[0] * n0[1], f.r[1] * n0[0] + f.n[1] * n0[1]], u0 = Math.abs(t[0]) > 0.5 ? a[0] : a[1], x1 = P[1][0][0] - P[0][0][0], z1 = P[1][0][2] - P[0][0][2], ok = (-z1) * dir[0] + x1 * dir[1] > 0;   // normal of (p1 - p0) x up
    put(ok ? P : [P[1], P[0], P[3], P[2]], [dir[0], 0, dir[1]], e, ok ? [[u0, 0], [u0 + l, 0], [u0 + l, h], [u0, h]] : [[u0 + l, 0], [u0, 0], [u0, h], [u0 + l, h]]); }
  const rect = (x0, x1, y0, y1) => { const q = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]]; put(q.map(p => V(p, fy, F)), [0, 1, 0], fl, q); put([...q].reverse().map(p => { const k = V(p, h, [0.42, 0.42, 0.41]); k[1][3] *= 0.55; return k; }), [0, -1, 0], [0.7, 0, MAT.RIB, 0.6], [...q].reverse()); };
  if (kind === 'T') { rect(-w / 2, w / 2, -5.2, 0); rect(-2.7, 2.7, -depth, -5.2); } else for (let i = 0; i < 3; i++) rect(-w / 2, w / 2, -depth * (i + 1) / 3, -depth * i / 3);
  // sill: a short slope from the floor to the ramp
  const a = [K.F(f, u0 - d.w / 2, fy, o - 0.28), K.F(f, u0 + d.w / 2, fy, o - 0.28), K.F(f, u0 + d.w / 2, foot, o + 0.45), K.F(f, u0 - d.w / 2, foot, o + 0.45)]; K.quad(a[3], a[2], a[1], a[0], [...F, 0.9], [0.8, 0, MAT.PLASTER, 0]);
  if (lit) for (const x of [-0.28, 0.28]) { const y = h - 0.18, q = [K.F(f, u + w * x - 0.09, y, o - 1.2), K.F(f, u + w * x + 0.09, y, o - 1.2), K.F(f, u + w * x + 0.09, y, o - 3.6), K.F(f, u + w * x - 0.09, y, o - 3.6)]; K.quad(q[0], q[3], q[2], q[1], [0.9, 0.88, 0.8, 1], [0.3, 0, MAT.LENS, 0]); }
}

/** one building of the data -> a kit full of shapes */
export function shapeOf(b, site) {
  const B = baseOf(b, site), K = new Kit(B.at), bot = B.low - 0.35; K.seed = 1 + Math.abs(Math.round(b.parts[0].ring[0][0] * 131 + b.parts[0].ring[0][1] * 17)) % 90000;
  // foot of a door leaf, a frame or a post: 10 cm under the lowest ground of its own length, and never above the usual 0.28 m under the base plane
  const footOf = (f, u0, u1, o1 = 0.1, o0 = -0.3) => Math.min(-0.28, lowGround(site, B.at, f, u0, u1, o0, o1) - 0.1);
  b.parts.forEach((p, pi) => {
    const m = BUILDINGS.mats[p.mat ?? b.mat], ring = ringOut(p.ring), F = facesOf(ring), H = roofFn(p.roof, ring), band = pi === 0 || b.letter === 'E' ? b.band : null, rim = p.rim_h, trimH = b.eave_trim || 0.18;
    const cw = XY(m.wall.c), cr = XY(m.roof.c), ct = XY(m.trim.c), we = wallExt(m), re = [0.62, 0, MAT.ROOF, m.seam || 0], long = Math.max(...F.map(f => f.l));
    const banded = (f) => band && (band.sides === 'all' || (band.sides === 'long' && f.l > long * 0.6) || (b.letter === 'E' && pi === 1 && (f.hdg > 60 && f.hdg < 180 || f.hdg > 240)));
    // a side that touches another part of the building needs no wall below that part's roof: it is hidden, but it stays closed
    const dist = F.map(f => banded(f) ? band.out : rim ? 0 : 0.14), wr = inset(ring, dist), WF = facesOf(wr), smooth = p.roof.kind === 'curved';
    const doors = (b.doors || []).filter(d => (d.part || 0) === pi).map(d => { const f = sideFor(F, d.side_hdg, d.c); return { d, i: f.i, u: uOn(WF[f.i], d.c) }; }), wins = (b.windows || []).filter(w => (w.part || 0) === pi).map(w => { const f = sideFor(F, w.side_hdg, w.c); return { w, i: f.i, u: uOn(WF[f.i], w.c) }; });
    // ---- walls
    WF.forEach((f, i) => {
      const bn = banded(F[i]), tops = bn ? [[-f.l / 2, band.h0 + 0.02], [f.l / 2, band.h0 + 0.02]] : rim && !band ? [[-f.l / 2, rim], [f.l / 2, rim]] : K.topLine(f, H, -f.l / 2, f.l / 2, p.roof, p.roof.kind === 'mansard' ? 0 : 0.03);
      const holes = [], D = doors.filter(q => q.i === i), Wn = wins.filter(q => q.i === i), lowTop = Math.min(...tops.map(q => q[1])); let steps = null;
      if (b.stepped_front && Math.abs(((f.hdg - b.stepped_front.side_hdg + 540) % 360) - 180) < 10) steps = b.stepped_front;
      for (const q of D) { const d = q.d, hole = holeOf(d, q.u); if (d.kind === 'man' ) hole.h1 = d.h; if (d.mount === 'rail') { if (!d.open) { q.hole = null; continue; } hole.u0 += 0.3; hole.u1 -= 0.3; } const cap = Math.min(...K.topLine(f, H, Math.max(-f.l / 2, hole.u0), Math.min(f.l / 2, hole.u1), p.roof, 0.08).map(e => e[1]).concat(bn ? [band.h0 + 0.015] : rim && !band ? [rim - 0.1] : [99])); if (!bn) hole.h1 = Math.min(hole.h1, cap); hole.u0 = Math.max(hole.u0, -f.l / 2 + 0.03); hole.u1 = Math.min(hole.u1, f.l / 2 - 0.03); q.hole = hole; holes.push(hole); }
      for (const q of Wn) { const w = q.w, lim = f.l / 2 - 0.12; if (Math.min(lim, q.u + w.w / 2) - Math.max(-lim, q.u - w.w / 2) < 0.4) { q.hole = null; continue; } q.hole = { u0: Math.max(-lim, q.u - w.w / 2), u1: Math.min(lim, q.u + w.w / 2), h0: w.y[0] < 0.2 ? -9 : w.y[0], h1: Math.min(w.y[1], lowTop - 0.06) }; if (holes.some(h => h.u0 < q.hole.u1 && h.u1 > q.hole.u0 && h.h1 > q.hole.h0)) { q.hole = null; q.clash = true; continue; } holes.push(q.hole); }
      // two colours in one wall: below and above a height
      const cut = [[bot, null, cw]]; if (m.low) cut[0] = [bot, m.low.h, XY(m.low.c)], cut.push([m.low.h, null, cw]); if (m.high) { const c0 = cut.pop(); if (c0[0] < m.high.h && lowTop > m.high.h) cut.push([c0[0], m.high.h, c0[2]], [m.high.h, null, XY(m.high.c)]); else cut.push(c0); }
      for (const [h0, h1, c] of cut) {
        const T = h1 == null ? tops : [[-f.l / 2, h1], [f.l / 2, h1]], hs = holes.filter(q => q.h1 > h0 + 0.01 && (h1 == null || q.h0 < h1 - 0.01)).map(q => ({ u0: q.u0, u1: q.u1, h0: q.h0 < h0 ? h0 : q.h0, h1: h1 == null ? q.h1 : Math.min(q.h1, h1) }));
        const full = hs.filter(q => h1 != null && q.h1 >= h1 - 1e-6 && q.h0 <= h0 + 1e-6).sort((x, y) => x.u0 - y.u0); let a = -f.l / 2;   // an opening over the whole height of a strip parts it
        const pieces = []; for (const q of full) { pieces.push([a, q.u0]); a = q.u1; } pieces.push([a, f.l / 2]);
        for (const [x0, x1] of pieces) if (x1 - x0 > 0.01) K.wall(f, h0, full.length ? [[x0, h1], [x1, h1]] : T, hs.filter(q => !full.includes(q) && q.u0 >= x0 - 1e-6 && q.u1 <= x1 + 1e-6), c, h0 === bot && m.low && m.pattern === 'plaster' ? [0.8, 0, MAT.PLASTER, 0] : m.high && h0 === m.high.h ? R(0.4) : we);
      }
      // ---- openings: reveals, leaves, windows
      for (const q of D) { const d = q.d; if (q.hole) K.reveal(f, { ...q.hole, h0: bot }, 0, d.kind === 'man' ? 0.05 : 0.45, shade(cw, 0.6), E_SHEET, false); if (d.kind !== 'open_bay') doorLeaves(K, f, q.hole ? { ...d, h: d.mount === 'rail' ? d.h : q.hole.h1 } : d, q.u, 0, m, footOf(f, q.u - d.w / 2, q.u + d.w / 2, d.mount === 'rail' ? 0.4 : 0.1));
        if ((d.open || d.kind === 'open_bay') && q.hole) { const deep = F[i].l > 0 ? Math.min(...F.filter(g => Math.abs(Math.abs(g.n[0] * f.n[0] + g.n[1] * f.n[1])) < 0.3).map(g => g.l)) : 10, T = d.kind === 't_sliding'; interior(K, f, { ...d, h: q.hole.h1 }, q.u, 0, T ? Math.min(10.1, deep - 5.4) : Math.min(deep * (/back to back|units/.test(b.use + b.name + (b.type || '')) || deep > 40 ? 0.47 : 0.86), 24) - 0.6, T ? 'T' : 'box', site, d.open_src && K.rnd() < 0.4, Math.min(-0.25, footOf(f, q.u - d.w / 2, q.u + d.w / 2, 0.5) + 0.03)); }
        if (d.rail) { const y = d.rail.h, x0 = -f.l / 2 - (d.rail.past[0] || 0), x1 = f.l / 2 + (d.rail.past[1] || 0); K.box(f, x0, x1, y, y + 0.24, 0.05, 0.5, C_POST, E_FRAME); K.box(f, x0, x1, y - 0.1, y, 0.46, 0.5, C_POST, E_FRAME);
          for (const [e, s] of [[x0, -1], [x1, 1]]) if (Math.abs(e) > f.l / 2 + 1) { const p = K.F(f, e - s * 0.12, 0, 0.28); K.post(p[0], p[2], footOf(f, e - 0.2, e + 0.2, 0.4), y, 0.07, C_POST, E_FRAME); K.bar(K.F(f, e - s * 0.12, y * 0.62, 0.28), K.F(f, s * f.l / 2, y * 0.62, 0.05), 0.08, 0.08, C_POST, E_FRAME); }
          if (y > lowTop) for (let k = 0, n = Math.ceil(f.l / 3); k <= n; k++) { const x = -f.l / 2 + 0.1 + (f.l - 0.2) * k / n; K.bar(K.F(f, x, y + 0.1, 0.1), K.F(f, x * 0.93, Math.min(y, H(f.m[0] + f.r[0] * x * 0.93, f.m[1] + f.r[1] * x * 0.93)) - 0.5, 0.02), 0.07, 0.07, C_POST, E_FRAME, [0, 1, 0], false); } }
        if (d.kind === 't_sliding' && bn) for (const s of [-1, 1]) { const x = q.u + s * (d.w / 2 + 0.22); if (Math.abs(x) < f.l / 2) K.box(f, x - 0.13, x + 0.13, bot, band.h0, 0, 0.05, C_POST, E_FRAME, 'bd'); } }
      for (const q of Wn) if (q.hole) { const w = q.w, h = q.hole, h0 = Math.max(h.h0, -0.02), hh = h.h1 - h0, ww = h.u1 - h.u0, nx = Math.max(1, Math.round(ww / w.pane)), ny = w.rows || 1, off = Math.round(Math.abs(w.c[0] * 3 + w.c[1] * 5)) % 97, fr = w.frame === 'red' ? [0.42, 0.04, 0.03] : w.translucent ? [0.6, 0.6, 0.58] : [0.07, 0.07, 0.075], rv = [...fr, 1];
        K.reveal(f, { ...h, h0 }, 0, 0.12, rv, E_FRAME);
        if (w.translucent) K.panel(f, h.u0, h.u1, h0, h.h1, -0.1, [0.52, 0.58, 0.55, 1], [0.35, 0, 0, 0]);
        else if (w.shutter) K.box(f, h.u0, h.u1, h0, h.h1, -0.12, -0.05, C_STEEL, [0.4, 0.4, 0, 0], 'b');
        else K.panel(f, h.u0, h.u1, h0, h.h1, -0.1, [...fr, Math.min(0.99, hh / ny / 10)], [0.06, 0, MAT.WINDOW, ww / nx + (w.glass_door || ny > 1 || w.w > 9 ? 100 : 0)], [[off, 0], [off + nx, 0], [off + nx, ny], [off, ny]]);
        if (h.h0 < -0.02) K.panel(f, h.u0, h.u1, footOf(f, h.u0, h.u1), h0, 0, rv, E_FRAME);        // glass down to the floor stands on a base that reaches into the ground
        if (!w.glass_door) K.box(f, h.u0 - 0.05, h.u1 + 0.05, h0 - 0.06, h0, -0.12, 0.05, rv, E_FRAME, 'b'); }
      if (steps) { const n = steps.steps, w = f.l / (2 * n + 1), mid = Math.max(...tops.map(e => e[1])), hs = (k) => mid + 0.35 - Math.abs(k) * steps.rise * 0.42; for (let k = -n; k <= n; k++) { const x0 = k * w - w / 2, x1 = x0 + w, h1 = hs(k), low = Math.min(...K.topLine(f, H, x0, x1, p.roof, 0.03).map(e => e[1])); K.box(f, x0, x1, Math.min(low - 0.6, h1 - 0.8), h1, 0.03, 0.2, cw, we, 'd', we); K.box(f, x0 - 0.03, x1 + 0.03, h1, h1 + 0.12, 0, 0.24, ct, E_SHEET, 'd'); K.flat(f, x0, x1, 0.03, 0.2, Math.min(low - 0.6, h1 - 0.8), false, shade(cw, 0.6), E_SHEET); } }
    });
    // ---- roof, its edge, band and rim
    if (band && F.some(banded)) {
      const inner = inset(ring, F.map((f) => banded(f) ? 0.24 : 0)), fe = [0.8, 0, MAT.FASCIA, PITCH], use = (i) => banded(F[i]), cb = ct;
      F.forEach((f, i) => { if (!use(i)) return; K.panel(f, -f.l / 2, f.l / 2, band.h0, band.h1, 0, cb, fe); });
      K.strip(ring, wr, band.h0, false, shade(cw, 0.55), E_SHEET, use); K.strip(ring, inner, band.h1, true, shade(cb, 0.9), [0.45, 0, 0, 0], use);
      facesOf(inner).forEach((f, i) => { if (!use(i)) return; const T = K.topLine(f, H, -f.l / 2, f.l / 2, p.roof, 0.05); for (let k = 0; k + 1 < T.length; k++) K.quad(K.F(f, T[k + 1][0], T[k + 1][1]), K.F(f, T[k][0], T[k][1]), K.F(f, T[k][0], band.h1), K.F(f, T[k + 1][0], band.h1), shade(cw, 0.75), E_SHEET); });
      // ends of a band that stops at a corner
      F.forEach((f, i) => { if (!use(i)) return; const n = F.length; for (const [j, right] of [[(i + 1) % n, false], [(i + n - 1) % n, true]]) if (!use(j)) { const u = right ? f.l / 2 : -f.l / 2; K.cheek(f, u, -band.out, 0, band.h0, band.h1, right, cb, fe); } });
      K.roof(inner, p.roof, cr, re, 0);
      F.forEach((f, i) => { if (use(i)) return; const T = K.topLine(f, H, -f.l / 2 + band.out, f.l / 2 - band.out, p.roof, 0); for (let k = 0; k + 1 < T.length; k++) { const a = T[k], c = T[k + 1]; K.quad(K.F(f, a[0], a[1] - 0.22, 0.03), K.F(f, c[0], c[1] - 0.22, 0.03), K.F(f, c[0], c[1] + 0.02, 0.03), K.F(f, a[0], a[1] + 0.02, 0.03), cb, E_SHEET); K.quad(K.F(f, a[0], a[1] + 0.02, 0.03), K.F(f, c[0], c[1] + 0.02, 0.03), K.F(f, c[0], c[1] + 0.02, -0.1), K.F(f, a[0], a[1] + 0.02, -0.1), cb, E_SHEET); K.quad(K.F(f, a[0], a[1] - 0.22, -0.16), K.F(f, c[0], c[1] - 0.22, -0.16), K.F(f, c[0], c[1] - 0.22, 0.03), K.F(f, a[0], a[1] - 0.22, 0.03), shade(cb, 0.6), E_SHEET); } });
    } else if (rim) {
      const outer = inset(ring, -0.05), inner = inset(ring, 0.28), OF = facesOf(outer); OF.forEach((f) => { K.panel(f, -f.l / 2, f.l / 2, rim - trimH, rim + 0.03, 0, ct, [0.85, 0, 0, 0]); });
      K.strip(outer, ring, rim - trimH, false, shade(ct, 0.6), E_SHEET); K.strip(outer, inner, rim + 0.03, true, ct, [0.85, 0, 0, 0]);
      facesOf(inner).forEach((f) => { const T = K.topLine(f, H, -f.l / 2, f.l / 2, p.roof, 0.05); for (let k = 0; k + 1 < T.length; k++) K.quad(K.F(f, T[k + 1][0], T[k + 1][1]), K.F(f, T[k][0], T[k][1]), K.F(f, T[k][0], rim + 0.03), K.F(f, T[k + 1][0], rim + 0.03), shade(cw, 0.8), E_SHEET); });
      K.roof(inner, p.roof, cr, re, 0);
    } else if (p.roof.kind === 'mansard') { K.roof(ring, { ...p.roof, inner_col: [0.7, 0.7, 0.68, 1] }, cr, [0.75, 0, MAT.ROOF, 0.32]); K.strip(ring, wr, p.roof.eave, false, shade(ct, 0.7), E_SHEET); }
    else {      // the roof ends in a board at the eaves and along the gable
      K.roof(ring, p.roof, cr, re, 0); F.forEach((f, i) => { const T = K.topLine(f, H, -f.l / 2, f.l / 2, p.roof, 0), th = trimH, wf = WF[i], mW = (u) => u * wf.l / f.l;
        const adj = F.length && b.parts.some((q, k) => k !== pi && inRing([f.m[0] + f.n[0] * 0.4, f.m[1] + f.n[1] * 0.4], q.ring) && partTop(q) > H(f.m[0], f.m[1]) - 0.2); if (adj) return;
        for (let k = 0; k + 1 < T.length; k++) { const a = T[k], c = T[k + 1]; K.quad(K.F(f, a[0], a[1] - th), K.F(f, c[0], c[1] - th), K.F(f, c[0], c[1]), K.F(f, a[0], a[1]), ct, [0.85, 0, 0, 0], [[a[0], 0], [c[0], 0], [c[0], th], [a[0], th]]); K.quad(K.F(f, mW(a[0]), a[1] - th, -dist[i]), K.F(f, mW(c[0]), c[1] - th, -dist[i]), K.F(f, c[0], c[1] - th), K.F(f, a[0], a[1] - th), shade(ct, 0.6), E_SHEET); } });
    }
    const lay = (x, z, dx, dz, axis, up, col, ext, kind) => { const [ux, uz] = axis, C = (s, d) => { const X = x + s * ux - d * uz, Z = z + s * uz + d * ux; return [X, Z]; }, V = (s, d, q) => { const w = C(s, d); return K.P(w[0], H(w[0], w[1]) + q, w[1]); }, a = dx / 2, c = dz / 2; if (!inRing([x, z], ring)) return false;
      K.quad(V(-a, c, up), V(a, c, up), V(a, -c, up), V(-a, -c, up), col, ext, [[0, 0], [dx, 0], [dx, dz], [0, dz]]);
      for (const [p0, p1] of [[[-a, c], [a, c]], [[a, c], [a, -c]], [[a, -c], [-a, -c]], [[-a, -c], [-a, c]]]) K.quad(V(...p0, -0.05), V(...p1, -0.05), V(...p1, up), V(...p0, up), shade(col, 0.75), E_SHEET); return true; };
    if (p.roof.axis) for (const s of b.skylights || []) for (const q of s.at || baysOf(b, p, s.bays)) { if (!inRing(q, ring)) continue;
      if (s.kind === 'skylight') lay(q[0], q[1], s.along, s.across, p.roof.axis, 0.045, [0.40, 0.36, 0.31, 1], [0.35, 0, 0, 0]);
      else { const y = H(q[0], q[1]), r = s.along * (s.kind === 'ridge_vent' ? 0.36 : 0.42); K.post(q[0], q[1], y - 0.1, y + (s.kind === 'ridge_vent' ? 0.42 : 0.22), r * 0.8, C_STEEL, [0.4, 0.4, 0, 0], 10); K.post(q[0], q[1], y + (s.kind === 'ridge_vent' ? 0.42 : 0.22), y + (s.kind === 'ridge_vent' ? 0.6 : 0.3), r * 1.25, C_STEEL, [0.4, 0.4, 0, 0], 10); } }
    for (const s of b.solar || []) if ((s.part || 0) === pi) { const q = s.ring, cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][1] + q[2][1]) / 2, dx = Math.abs(q[1][0] - q[0][0]), dz = Math.abs(q[2][1] - q[1][1]), nx = Math.round(dx / 1.05), nz = Math.max(1, Math.round(dz / 1.75));
      const V = (x, z) => K.P(x, H(x, z) + 0.16, z), x0 = cx - dx / 2, x1 = cx + dx / 2, z0 = cz - dz / 2, z1 = cz + dz / 2, uv = [[0, 0], [nx, 0], [nx, nz], [0, nz]]; if (!inRing([cx, cz], ring)) continue; K.quad(V(x0, z1), V(x1, z1), V(x1, z0), V(x0, z0), [0.32, 0.33, 0.35, dz / nz / 10], [0.12, 0, MAT.WINDOW, -dx / nx], uv);
      const f = faceAt([cx, z1], 180, dx); for (const [zz, h] of [[z1, 180], [z0, 0]]) { const g2 = faceAt([cx, zz], h, dx), y = H(cx, zz); K.panel(g2, -dx / 2, dx / 2, y - 0.02, y + 0.16, 0, C_STEEL, E_FRAME); } for (const [xx, h] of [[x1, 90], [x0, 270]]) { const g2 = faceAt([xx, cz], h, dz), l = K.topLine(g2, H, -dz / 2, dz / 2, null, 0); K.quad(K.F(g2, l[0][0], l[0][1] - 0.02), K.F(g2, l[1][0], l[1][1] - 0.02), K.F(g2, l[1][0], l[1][1] + 0.16), K.F(g2, l[0][0], l[0][1] + 0.16), C_STEEL, E_FRAME); } }
    for (const [x, z, dx, dz, up] of b.on_roof || []) { if (!inRing([x, z], ring) || (p.roof.kind !== 'mansard' && b.parts.some((q, k) => k < pi && inRing([x, z], q.ring)))) continue; const y = p.roof.kind === 'mansard' ? p.roof.inner_h : H(x, z);
      if (Math.max(dx, dz) >= 1.5) { const f = faceAt([x, z], p.roof.axis ? Math.atan2(p.roof.axis[0], -p.roof.axis[1]) * 180 / Math.PI : F[0].hdg), a = Math.min(dx, 4) * 0.41, c = Math.min(dz, 4) * 0.41; K.box(f, -a, a, y - 0.1, y + up, -c, c, [0.52, 0.52, 0.50, 1], [0.5, 0.2, 0, 0], 'd'); K.box(f, -a * 0.86, a * 0.86, y + up * 0.3, y + up * 0.8, c, c + 0.02, [0.12, 0.12, 0.12, 1], E_SHEET, 'b'); K.box(f, -a * 0.86, a * 0.86, y + up * 0.3, y + up * 0.8, -c - 0.02, -c, [0.12, 0.12, 0.12, 1], E_SHEET, 'f'); K.post(x, z, y + up, y + up + 0.06, Math.min(a, c) * 0.62, [0.1, 0.1, 0.1, 1], E_SHEET, 12); }
      else { const r = Math.max(0.12, Math.min(dx, dz) * 0.28); K.post(x, z, y - 0.1, y + up * 0.8, r, C_STEEL, [0.4, 0.4, 0, 0], 8); K.post(x, z, y + up * 0.8, y + up, r * 1.5, C_STEEL, [0.4, 0.4, 0, 0], 8); } }
    // ---- canopies
    for (const c of b.canopies || []) { if ((c.part || 0) !== pi) continue; const f = WF[sideFor(F, c.side_hdg, c.c).i], u = uOn(f, c.c), col = c.col === 'red' ? [0.45, 0.04, 0.035, 1] : c.col === 'frame' ? [0.5, 0.5, 0.5, 1] : c.col === 'grey' ? [0.42, 0.43, 0.44, 1] : ct;
      if (c.arch) { const n = 18, R0 = (c.w * c.w / 4 + c.deep * c.deep) / (2 * c.deep), a = Math.asin(Math.min(1, c.w / 2 / R0)), pt = (k, o = 0) => { const t = -a + 2 * a * k / n; return K.F(f, u + (R0 + o) * Math.sin(t), c.y, c.deep - R0 + (R0 + o) * Math.cos(t) + 0.02); };
        for (let k = 0; k < n; k++) { K.bar(pt(k), pt(k + 1), 0.34, 0.12, col, E_FRAME, [0, 1, 0], k === 0 || k === n - 1); K.bar(pt(k, -0.55), pt(k + 1, -0.55), 0.1, 0.08, col, E_FRAME, [0, 1, 0], false); if (k % 2 === 0 && k > 0) { const p1 = pt(k), t = -a + 2 * a * k / n, w = K.F(f, u + R0 * Math.sin(t), c.y, 0.0); K.bar(w, p1, 0.16, 0.08, col, E_FRAME, [0, 1, 0], false); K.bar(K.F(f, u + R0 * Math.sin(t), c.y + 1.0, 0.0), p1, 0.05, 0.05, col, E_FRAME, [0, 1, 0], false); } } }
      else { K.box(f, u - c.w / 2, u + c.w / 2, c.y - 0.22, c.y, 0, c.deep, col, [0.5, 0, 0, 0], 'b'); if (c.deep > 2.2) for (const s of [-1, 1]) { const p = K.F(f, u + s * (c.w / 2 - 0.15), 0, c.deep - 0.15); K.post(p[0], p[2], Math.min(-0.3, site.groundY(p[0], p[2]) - B.at(p[0], p[2]) - 0.1), c.y - 0.2, 0.06, C_POST, E_FRAME); } else for (const s of [-1, 1]) K.bar(K.F(f, u + s * (c.w / 2 - 0.1), c.y, c.deep - 0.1), K.F(f, u + s * (c.w / 2 - 0.1), c.y + 0.85, 0), 0.04, 0.04, C_POST, E_FRAME, [0, 1, 0], false); } }
  });
  // ---- lamps on the walls: a small housing with a glass that is lit at night
  const nr = BUILDINGS.buildings.indexOf(b); for (const L of BUILDINGS.lamps) if (L[5] === nr) { const f = faceAt([L[0], L[2]], L[6]); K.box(f, -0.14, 0.14, L[1] - 0.02, L[1] + 0.16, -0.18, 0.12, C_POST, E_FRAME, 'b'); K.flat(f, -0.12, 0.12, -0.08, 0.1, L[1] - 0.025, false, [0.9, 0.86, 0.72, 1], [0.2, 0, MAT.LENS, 0]); }
  // ---- the letter of a row on both end walls (city map; seen on photograph P4)
  if (b.letter && b.letter_on) for (const h of b.letter_on) { const p = b.letter === 'E' && h < 90 ? b.parts[1] : b.parts[0], F = facesOf(ringOut(p.ring)), f = sideFor(F, h), o = b.band && b.band.sides === 'all' ? -b.band.out + 0.012 : -0.128, y = b.letter === 'A' ? 2.0 : 2.95;
const t = glyphText(b.letter, 0.55), st = t.pos.length / (Math.max(...t.idx) + 1), v = []; for (let i = 0; i < t.pos.length; i += st) v.push(K.F(f, t.pos[i] - t.width / 2, y + t.pos[i + 1], o)); for (let i = 0; i < t.idx.length; i += 3) K.tri(v[t.idx[i]], v[t.idx[i + 1]], v[t.idx[i + 2]], [0.03, 0.03, 0.03, 1], [0.7, 0, 0, 0]); }
  return { K, base: B };
}
const inRing = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const partTop = (p) => p.h;
/** places d metres beside the ridge over the middle of every bay of a hangar row */
const baysOf = (b, p, d) => (b.doors || []).filter(q => !(q.part || 0) && (q.kind === 't_sliding' || (q.room && q.kind === 'man'))).map(q => { const [cx, cz] = p.roof.centre, [ux, uz] = p.roof.axis, s = (q.c[0] - cx) * ux + (q.c[1] - cz) * uz, k = -(q.c[0] - cx) * uz + (q.c[1] - cz) * ux > 0 ? d : -d; return [cx + ux * s - uz * k, cz + uz * s + ux * k]; });

/** tanks, bridges, posts, fences: solid things that are no house */
export function shapeThings(site) {
  const K = new Kit((x, z) => site.groundY(x, z)), M = new Kit((x, z) => site.groundY(x, z)), solids = [], WH = [0.70, 0.70, 0.68, 1], CO = [0.42, 0.41, 0.39, 1], cp = [0.85, 0, MAT.PLASTER, 0];
  for (const t of BUILDINGS.things) {
    if (t.solid) solids.push({ id: t.id, kind: t.kind, ring: t.ring || circle(t.c, 0.35), h: t.h || t.roof_h, src: t.src });
    if (t.kind === 'tank') K.tank(t.c[0], t.c[1], t.hdg, t.l, t.d, t.h, WH, CO);
    else if (t.kind === 'slab') { const r = ringOut(t.ring), y = Math.max(...r.map(p => site.groundY(p[0], p[1]))) + t.h; slab(K, r, y, 0.4, XY(t.col), cp); }
    else if (t.kind === 'canopy') { const r = ringOut(t.ring), c = [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length], y = site.groundY(c[0], c[1]) + t.h; slab(K, r, y, t.thick, XY(t.col), [0.5, 0, 0, 0]); for (const p of inset(r, 0.18)) K.rod([p[0], site.groundY(p[0], p[1]) - 0.2, p[1]], [p[0], y - t.thick, p[1]], 0.06, C_POST, E_FRAME, 8); }
    else if (t.kind === 'open_shelter') { const r = ringOut(t.ring), c = [r.reduce((s, p) => s + p[0], 0) / 4, r.reduce((s, p) => s + p[1], 0) / 4], y0 = site.groundY(c[0], c[1]), col = XY(t.col), e = [0.7, 0, MAT.ROOF, 0], top = [c[0], y0 + t.h - 0.25, c[1]]; slab(K, r, y0 + t.eave, 0.16, shade(col, 0.8), [0.6, 0, 0, 0]); for (let i = 0; i < 4; i++) { const a = r[i], b = r[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]); K.tri([a[0], y0 + t.eave, a[1]], top, [b[0], y0 + t.eave, b[1]], col, e, [[0, 0], [l / 2, l / 2], [l, 0]]); }
      K.post(c[0], c[1], t.h - 0.75, t.h, 0.45, XY(t.top), [0.6, 0, 0, 0], 4); for (const p of inset(r, 0.7)) K.post(p[0], p[1], -0.2, t.eave - 0.1, 0.09, C_POST, E_FRAME, 8); K.cap(inset(r, 0.3), 0.05, true, CO, cp); }
    else if (t.kind === 'raised_deck') { const r = ringOut(t.ring), y = site.groundY(r[0][0], r[0][1]) + t.h; slab(K, r, y, 0.45, XY(t.col), cp); const F = facesOf(r), f = F.reduce((a, b) => a.l > b.l ? a : b), n = 4, w = F[(f.i + 1) % 4].l; for (let i = 0; i <= n; i++) for (const o of [-0.3, -w + 0.3]) { const u = -f.l / 2 + 0.4 + (f.l - 0.8) * i / n, p = [f.m[0] + f.r[0] * u + f.n[0] * o, f.m[1] + f.r[1] * u + f.n[1] * o]; K.rod([p[0], site.groundY(p[0], p[1]) - 0.3, p[1]], [p[0], y - 0.45, p[1]], 0.2, CO, cp, 10); }
      K.box(f, -f.l / 2, f.l / 2, y - site.groundY(f.m[0], f.m[1]) - 1.5, y - site.groundY(f.m[0], f.m[1]) - 0.45, -0.35, -0.1, CO, cp); const y0 = r.map(p => p); K.railing(inset(r, 0.08), 0, 1.05, true, C_STEEL, [0.4, 0.5, 0, 0], 1.8, [0.5, 1], 0.025, y); }
    else if (t.kind === 'rim') { const r = ringOut(t.ring), inn = inset(r, t.w), y = Math.max(...r.map(p => site.groundY(p[0], p[1]))) + t.h, F = facesOf(r); F.forEach((f, i) => { const g = (p) => y - site.groundY(p[0], p[1]); K.quad(K.F(f, -f.l / 2, -0.3), K.F(f, f.l / 2, -0.3), [r[i][0], y, r[i][1]], [r[(i + 1) % 4][0], y, r[(i + 1) % 4][1]], XY(t.col), cp, [[0, 0], [f.l, 0], [f.l, 0.6], [0, 0.6]]); });
      const up = (p) => [p[0], y, p[1]]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; K.quad(up(r[j]), up(r[i]), up(inn[i]), up(inn[j]), XY(t.col), cp); const f = faceAt([(inn[i][0] + inn[j][0]) / 2, (inn[i][1] + inn[j][1]) / 2], F[i].hdg + 180, Math.hypot(inn[j][0] - inn[i][0], inn[j][1] - inn[i][1])); K.quad(K.F(f, -f.l / 2, 0.03), K.F(f, f.l / 2, 0.03), up(inn[j]), up(inn[i]), shade(XY(t.col), 0.85), cp); } K.cap(inn, 0.04, true, shade(XY(t.col), 0.95), cp); }
    else if (t.kind === 'bollards') for (const p of t.pts) { K.post(p[0], p[1], -0.2, t.h, t.d / 2, [0.70, 0.45, 0.03, 1], [0.5, 0, 0, 0], 10); K.post(p[0], p[1], t.h * 0.62, t.h * 0.78, t.d / 2 + 0.004, [0.6, 0.6, 0.58, 1], [0.5, 0, 0, 0], 10); }
    else if (t.kind === 'drain') { const [a, b] = t.pts, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 1); for (let i = 0; i < n; i++) { const p = [a[0] + (b[0] - a[0]) * (i + 0.5) / n, a[1] + (b[1] - a[1]) * (i + 0.5) / n], f = faceAt(p, Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI + 90, l / n); K.box(f, -l / n / 2 + 0.01, l / n / 2 - 0.01, -0.1, 0.012, -t.w / 2, t.w / 2, [0.10, 0.10, 0.10, 1], [0.5, 0.5, 0, 0], 'd'); for (let k = 0; k < 6; k++) K.box(f, -l / n / 2 + 0.05 + k * 0.15, -l / n / 2 + 0.11 + k * 0.15, 0.0, 0.022, -t.w / 2 + 0.04, t.w / 2 - 0.04, [0.25, 0.25, 0.24, 1], [0.45, 0.5, 0, 0], 'd'); } }
    else if (t.kind === 'flagpole') { K.post(t.c[0], t.c[1], -0.2, t.h * 0.5, 0.075, [0.62, 0.62, 0.62, 1], [0.35, 0.3, 0, 0], 10); K.post(t.c[0], t.c[1], t.h * 0.5, t.h - 0.12, 0.05, [0.62, 0.62, 0.62, 1], [0.35, 0.3, 0, 0], 10); K.post(t.c[0], t.c[1], t.h - 0.12, t.h, 0.09, [0.55, 0.42, 0.12, 1], [0.25, 0.7, 0, 0], 10); K.post(t.c[0], t.c[1], -0.2, 0.12, 0.85, CO, cp, 20); }
    else if (t.kind === 'dispenser') { const f = faceAt(t.c, t.hdg, 3); K.box(f, -1.6, 1.6, -0.2, 0.16, -0.45, 0.45, CO, cp, 'd'); K.box(f, -1.05, -0.35, 0.16, 1.75, -0.24, 0.24, [0.68, 0.68, 0.66, 1], [0.4, 0, 0, 0], 'd'); K.box(f, -0.97, -0.43, 1.05, 1.5, 0.24, 0.25, [0.03, 0.04, 0.05, 1], [0.1, 0, 0, 0], 'b'); K.box(f, 0.45, 0.95, 0.16, 1.55, -0.2, 0.2, [0.06, 0.13, 0.30, 1], [0.4, 0, 0, 0], 'd'); K.box(f, 0.52, 0.88, 1.0, 1.38, 0.2, 0.21, [0.05, 0.07, 0.07, 1], [0.1, 0, 0, 0], 'b'); K.rod(K.F(f, -0.05, 0.75, -0.28), K.F(f, -0.05, 0.75, 0.28), 0.30, [0.05, 0.05, 0.05, 1], [0.7, 0, 0, 0], 16, true); for (const s of [-1.45, 1.45]) { const p = K.F(f, s, 0, 0.3); K.post(p[0], p[2], 0.1, 1.0, 0.07, [0.70, 0.45, 0.03, 1], [0.5, 0, 0, 0], 10); }
      const p = K.F(f, 1.3, 0, -0.3); K.post(p[0], p[2], 0, 4.6, 0.05, C_POST, E_FRAME, 8); K.box(faceAt([p[0], p[2]], t.hdg), -0.2, 0.2, 4.45, 4.6, -0.1, 0.35, C_POST, E_FRAME); K.flat(faceAt([p[0], p[2]], t.hdg), -0.16, 0.16, -0.05, 0.3, 4.445, false, [0.9, 0.86, 0.72, 1], [0.2, 0, MAT.LENS, 0]); }
    else if (t.kind === 'fence') { const P = t.pts; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 2.6)); for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (k < n || i === P.length - 2) K.post(x, z, -0.2, t.h + 0.05, k === 0 ? 0.045 : 0.03, C_STEEL, [0.4, 0.4, 0, 0], 8); }
      const y = (q, h) => K.P(a[0] + (b[0] - a[0]) * q, h, a[1] + (b[1] - a[1]) * q); for (let k = 0; k < n; k++) for (const h of [0.06, t.h]) K.rod(y(k / n, h), y((k + 1) / n, h), 0.021, C_STEEL, [0.4, 0.4, 0, 0], 6); for (let k = 0; k < n; k++) { const q = [y(k / n, 0.05), y((k + 1) / n, 0.05), y((k + 1) / n, t.h), y(k / n, t.h)], w = l / n; M.quad(...q, [0.42, 0.42, 0.42, 1], [0.45, 0.3, MAT.MESH, 0.05], [[w * k, 0], [w * (k + 1), 0], [w * (k + 1), t.h], [w * k, t.h]]); } } }
    else if (t.kind === 'covered_bridge' || t.kind === 'awning_bridge') bridge(K, t, site);
  }
  return { K, M, solids };
}
const circle = (c, r) => Array.from({ length: 8 }, (_, i) => [c[0] + Math.cos(i / 4 * Math.PI) * r, c[1] + Math.sin(i / 4 * Math.PI) * r]);
/** a level slab over a ring with its top at the absolute height y */
function slab(K, r, y, thick, col, ext) { const b = K.base; K.base = () => 0; K.cap(r, y, true, col, ext); K.cap(r, y - thick, false, shade(col, 0.7), ext); facesOf(r).forEach(f => K.panel(f, -f.l / 2, f.l / 2, y - thick, y, 0, col, ext)); K.base = b; }
function bridge(K, t, site) {
  const r = ringOut(t.ring), F = facesOf(r), f = F.reduce((a, b) => a.l > b.l ? a : b), w = F[(f.i + 1) % 4].l, awn = t.kind === 'awning_bridge', ends = [-1, 1].map(s => K.F(f, s * f.l / 2, 0, -w / 2)), b = K.base; const dy = t.deck_y != null ? t.deck_y : (ends[0][1] + ends[1][1]) / 2 + 0.06; K.base = () => 0;
  const col = XY(t.col), CO = [0.42, 0.41, 0.39, 1], cp = [0.85, 0, MAT.PLASTER, 0], hw = awn ? 0.35 : 0.7, L = f.l / 2; K.box(f, -L, L, dy - 0.35, dy, -w + hw, -hw, CO, cp);
  for (const s of [-1, 1]) { const o = s < 0 ? -hw - 0.05 : -w + hw + 0.05, n = Math.round(f.l / 2.1), p = (u) => K.F(f, u, 0, o); K.railing([[p(-L)[0], p(-L)[2]], [p(L)[0], p(L)[2]]], 0, 1.07, false, C_STEEL, [0.4, 0.4, 0, 0], 1.5, [0.25, 0.5, 0.75, 1], 0.02, dy); for (let i = 0; i <= n; i++) { const u = -L + 0.1 + (f.l - 0.2) * i / n, q = K.F(f, u, dy - 0.3, o - s * 0.08), e = K.F(f, u, dy + t.roof_h - 0.25, o - s * 0.08); K.rod(q, e, 0.05, C_POST, E_FRAME, 8); } }
  const y = dy + t.roof_h; if (awn) { const n = 8, R0 = w / 2, pt = (k, u) => { const a = k / n * Math.PI; return K.F(f, u, y - 0.45 + Math.sin(a) * 0.75, -w / 2 + Math.cos(a) * R0); }; for (let k = 0; k < n; k++) { const q = [pt(k, -L), pt(k, L), pt(k + 1, L), pt(k + 1, -L)]; K.quad(...q, col, [0.7, 0, 0, 0]); K.quad(q[3], q[2], q[1], q[0], shade(col, 0.45), [0.8, 0, 0, 0]); } for (const s of [-1, 1]) for (let k = 0; k < n; k++) K.bar(pt(k, s * L), pt(k + 1, s * L), 0.05, 0.05, C_POST, E_FRAME, [0, 1, 0], false); }
  else { K.box(f, -L, L, y - 0.16, y, -w, 0, col, [0.55, 0, MAT.ROOF, 0.45], '', [0.5, 0, 0, 0]); }
  K.base = b;
}

function buildMeasured(site) {
  const items = [], list = [], I4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); let tris = 0, doors = 0, open = 0;
  for (const b of BUILDINGS.buildings) {
    const { K, base } = shapeOf(b, site), d = K.data(); tris += d.idx.length / 3; doors += (b.doors || []).length; open += (b.doors || []).filter(q => q.open).length;
    items.push({ mesh: new Mesh(d), prog: 'obj', model: I4, bbox: d.bbox, castShadow: true, groundRef: base.y, uniforms: { uEmissiveBoost: 1 }, building: b.id });
    list.push({ element: b.name || b.id, id: b.id, kind: b.kind, count: 1, height_m: b.height_m, src: b.height_src || (b.parts[0].src === 'inf' ? 'inf' : 'obs'), doors: (b.doors || []).length, doors_inf: (b.doors || []).filter(q => q.src === 'inf').length, note: b.note });
  }
  const T = shapeThings(site), d = T.K.data(), m = T.M.data(); tris += (d.idx.length + m.idx.length) / 3; items.push({ mesh: new Mesh(d), prog: 'obj', model: I4, bbox: d.bbox, castShadow: true, groundRef: -1e4, uniforms: { uEmissiveBoost: 1 }, shadowMaxCascade: 2 });
  if (m.idx.length) { const c = [(m.bbox[0] + m.bbox[3]) / 2, (m.bbox[1] + m.bbox[4]) / 2, (m.bbox[2] + m.bbox[5]) / 2]; items.push({ mesh: new Mesh(m), prog: 'obj', model: I4, bbox: m.bbox, castShadow: false, noCull: true, blend: 'alpha', groundRef: -1e4, uniforms: { uEmissiveBoost: 1 }, sortKey: (p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) }); }
  for (const t of BUILDINGS.things) list.push({ element: t.id, kind: t.kind, count: 1, src: t.src, note: BUILDINGS.why[t.why] });
  return { items, list, solids: T.solids, stats: { buildings: BUILDINGS.buildings.length, things: BUILDINGS.things.length, doors, open, tris: Math.round(tris) } };
}
