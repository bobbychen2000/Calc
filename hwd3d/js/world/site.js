// HWD site model (new for hwd3d; fork map 2.4 contract). Pure JS, Node-importable: no DOM, no WebGL, no canvas.
// It answers the physical questions every package asks about the ground - how high it is, whether it is paved, what
// surface it is, which runway / apron / building is there - from data/hwd_airport.json (Phase 1, frozen) and the FAA
// NASR runway helpers of js/geo.js. It replaces sfo3d's flat GROUND_Y = 3 and the rendered pavement mask (apt.paved).
//
//   buildSite(airport, { res = 0.5, bres = 1.0 }) -> Site
//   Site.rect {x0, z0, w, h, res}         world-axis raster extent (m) covering the aerodrome data + 40 m
//   Site.groundY(x, z) -> y               NAVD 88 m (see GROUND below)
//   Site.paved(x, z) -> bool              runways ∪ open/closed taxi ribbons ∪ aprons ∪ helipads (raster, res)
//   Site.surface(x, z) -> 'runway'|'taxiway'|'taxilane'|'apron'|'helipad'|'closed'|'grass'
//   Site.runwayAt(x, z) -> {id, along, across, end} | null   inside the NASR rectangle (exact geometry, not raster);
//                                         along from the runway's first end (10L / 10R), across > 0 = right of it,
//                                         end = the end whose half of the runway holds the point
//   Site.apronAt(x, z) -> {id, name} | null                  OSM apron polygons (exact point-in-polygon)
//   Site.building(x, z) -> bool           building / hangar footprints (raster, bres = 1 m)
//   Site.buildingAt(x, z) -> {id, kind, name, height_m, height_src} | null
//   Site.hangars [{id, letter, name, kind, ring, height_m, height_src, height_rule, role}]
//   Site.buildings [{id, kind, name, ring, height_m, height_src, height_rule}]   every drawn footprint (hangars included)
//   Site.anchors {tower: {x, z, y, eyeY, src}, aprons: {name: [x, z]}, windsock: [x, z], thresholds: {end: [x, z]}}
//   Site.stats {...}
//
// GROUND (y = NAVD 88 height, m; geo.js header). Observed: the FAA NASR runway end and displaced-threshold elevations
// (8.44-15.88 m), interpolated linearly along each runway (geo.js rwySurfaceY, [inf] between the surveyed points); the
// runway cross-section is taken flat (no crown) [inf]. Elsewhere there is no elevation source yet (USGS 3DEP is optional,
// PLAN §2), so the field surface is an inverse-square-distance blend of the two runway profiles [inf]:
//   y = Σ w_i h_i / Σ w_i,  h_i = runway i surface at the point's along position (clamped to the runway ends),
//   w_i = 1 / (d_i² + 1 m²), d_i = distance to runway i's NASR rectangle;
// inside a rectangle y is exactly that runway's surface. The blend is continuous at the rectangle edges (the other
// runway's weight there is < 1e-4) and smooth elsewhere; beyond the runway ends it holds the end elevations.
//
// PHASE 4 (docs/phase4_design.md 4; js/world/site_model.js switches it on): the ground is the measured one (js/world/field_ground.js, the triangles the picture draws),
// the pavement the measured surface of data/ground/pavement.js, the buildings those of data/buildings/. New answers, in both models:
//   Site.terrainY(x, z) -> y              for cameras and scenery: the field, outside of it the hills once js/world/terrain.js has set Site.hills
//   Site.normal(x, z), Site.drape(points, tol) -> points       slope of the ground; a line cut where the ground bends
//   Site.tilt(x, z, hdg, dims) -> { pitch, roll, dy }          how a body stands when all its wheels touch (rad: nose up, right side down; dy m on top of groundY)
//   Site.solids [{ id, kind, ring, h, src }]                   solid bodies that are no house (tanks, poles, trucks ...); building() is true inside them, too
// 'closed' pavement is asphalt to look at, paved() is false there (in the old model it counted as paved).
import { RWY_PAIRS, RWY_DATA, FT, rwyAxis, rwySurfaceY, endWorld, thrWorld } from '../geo.js';
import { SITE } from './site_model.js';
import { buildField } from './field_ground.js';
import { PAVEMENT } from '../../data/ground/pavement.js';
import { BUILDINGS } from '../../data/buildings/buildings.js';
import { solids as gearSolids } from './field_gear.js';
import { solids as rampSolids } from './ramp_life.js';
import { solids as fenceSolids } from './fences.js';

export const SURFACES = ['grass', 'closed', 'apron', 'taxilane', 'taxiway', 'helipad', 'runway'];   // index = priority
const S = Object.fromEntries(SURFACES.map((k, i) => [k, i]));

// Building heights. Only the control tower has a source (OSM height=15.85 on way 204803620). Everything else is a rule
// [inf] until Phase 4 measures them (NAIP shadow lengths calibrated on the tower, or photos):
export const HEIGHT_RULES = {
  control_tower: { h: null, src: 'obs', rule: 'OSM way 204803620 height=15.85 (top of the structure)' },
  t_hangar_row: { h: 4.5, src: 'inf', rule: 'T-hangar row for ADG I singles: single storey, ~3.4 m door + structure + low-pitch roof; no source' },
  box_hangar: { h: null, src: 'inf', rule: 'box hangar: height = clamp(4 m + 0.12 x shorter side, 6 m, 12 m); no source (door height scales with the span it serves)' },
  terminal_admin: { h: 7.5, src: 'inf', rule: 'two storeys x 3.75 m; no source' },
  fire_station: { h: 6.0, src: 'inf', rule: 'apparatus bay ~ 4.3 m doors + structure; no source' },
  building: { h: 4.5, src: 'inf', rule: 'single storey; no source' },
};
// control-tower eye height: OSM gives only the top (15.85 m); cab roof / glazing / floor are not sourced. Eye = top -
// 2.4 m (0.9 m roof + 1.5 m above the eye line of a standing controller) [inf]
export const TOWER_EYE_BELOW_TOP = 2.4;
// Control-tower massing (fix round 1, review finding: the whole 265 m2 OSM ring read as a 16-m office block). On NAIP
// 2022 and 2024 (resampled 0.1 m, axes along the ring's long edges) only the ring's north-east part has a roof that casts
// the long shadow (NW in both years) - a light roof ~8 x 9 m with a dark hatch / mast spot, the same place in both years
// (so relief displacement is small). That part is the tall structure [inf, by eye, +-1 m]; the rest of the OSM ring is a
// single-storey base whose roof carries rooftop units (light dots in both years) [inf]. Only the total height (15.85 m)
// is sourced (OSM). The eye goes to the tall part's centre.
export const TOWER_TALL = { ring: [[43.21, -417.23], [49.62, -412.44], [44.23, -405.23], [37.82, -410.01]], baseH: 4.0, src: 'inf',
  rule: 'tall part read by eye on NAIP 2022 + 2024 (light roof with the long NW shadow, ~8 x 9 m, ring NE corner); base 4.0 m single storey [inf]' };
// Fire station footprint [inf]: read by eye on a 0.15 m north-up resampling of NAIP 2024 centred at world (290, 585)
// (+-1 m): a main block 55.8 x 18.5 m and a 6 m deep lower strip along its north side (~1,300 m2; AL-5015 block ~1,270 m2)
export const FIRE_STATION_NAIP = {
  id: 'naip:fire_station', name: 'Hayward Fire Station Number 6',
  parts: [{ suffix: '#main', ring: [[271.7, 579.3], [327.5, 579.3], [327.5, 597.8], [271.7, 597.8]], h: 7.0 },
    { suffix: '#north', ring: [[274.3, 573.3], [328.3, 573.3], [328.3, 579.3], [274.3, 579.3]], h: 4.0 }],
  height_rule: 'apparatus-bay block 7.0 m, lower strip 4.0 m; no source',
};

// Helicopter pad complex south of 10R/28L (fix round 1, review: paved on NAIP 2024 but in no source read - not OSM, not
// the AL-5015 diagram - so site.surface() called it grass and a parked R22 stood "on grass"). Outline = the NAIP 2024 pale
// pavement segmented with own code (saturation < 0.21, mean RGB > 140 at 0.5 m, opening / closing, the largest component,
// simplified 0.8 m; the road running south off its west arm and the OSM taxiway strip at x < -127.5 cut off) [obs
// imagery, +-1.5 m]. Four square concrete pads read by eye (+-2 m, edges along the runway; one carries a dark helicopter
// on NAIP 2024) [obs position; use as helicopter parking inf]. Not added to data/hwd_airport.json (Phase 1 data; the
// taxigraph does not reach it: helicopters air-taxi there).
export const HELI_APRON_NAIP = {
  id: 'naip:heli_apron', name: 'Helicopter pads (south)', src: 'obs', refs: ['naip2024'],
  ring: [[-123.0, 185.0], [-115.5, 183.0], [-106.5, 184.0], [-101.5, 189.5], [-102.5, 195.5], [-110.0, 209.0], [-110.0, 226.0], [-102.0, 226.0], [-99.5, 220.5], [-92.0, 220.5], [-53.5, 242.0], [-49.0, 241.5], [-48.5, 238.0], [-37.5, 222.5], [-33.0, 211.5], [-35.0, 207.5], [-43.5, 203.5], [-46.5, 198.5], [-41.5, 193.0], [-32.0, 175.5], [-33.5, 173.0], [-57.0, 160.0], [-68.5, 178.5], [-68.0, 183.0], [-70.0, 185.0], [-74.5, 185.5], [-89.5, 176.0], [-120.5, 175.5], [-127.5, 168.8], [-127.5, 191.4]],
  pads: [{"id": "naip:heli_pad/1", "c": [-93.8, 207.5], "ring": [[-95.5, 201.4], [-87.7, 205.8], [-92.1, 213.6], [-99.9, 209.2]]}, {"id": "naip:heli_pad/2", "c": [-74.3, 218.7], "ring": [[-76.0, 212.6], [-68.2, 217.0], [-72.6, 224.8], [-80.4, 220.4]]}, {"id": "naip:heli_pad/3", "c": [-54.7, 229.7], "ring": [[-56.4, 223.6], [-48.6, 228.0], [-53.0, 235.8], [-60.8, 231.4]]}, {"id": "naip:heli_pad/4", "c": [-52.2, 179.2], "ring": [[-54.6, 170.3], [-43.3, 176.8], [-49.8, 188.1], [-61.1, 181.6]]}],
};

function ringArea(r) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function centroid(r) {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; const k = p[0] * q[1] - q[0] * p[1]; a += k; cx += (p[0] + q[0]) * k; cz += (p[1] + q[1]) * k; }
  if (Math.abs(a) < 1e-9) { const n = r.length; return [r.reduce((s, p) => s + p[0], 0) / n, r.reduce((s, p) => s + p[1], 0) / n]; }
  return [cx / (3 * a), cz / (3 * a)];
}
export function pointInRing(x, z, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (((a[1] > z) !== (b[1] > z)) && (x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0])) inside = !inside;
  }
  return inside;
}
// minimum rectangle (rotating calipers over the hull edges, brute force on the ring edges is enough for <= 30 vertices)
export function minRect(r) {
  let best = null;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length]; let ux = b[0] - a[0], uz = b[1] - a[1]; const L = Math.hypot(ux, uz); if (L < 1e-6) continue; ux /= L; uz /= L;
    let s0 = 1e9, s1 = -1e9, t0 = 1e9, t1 = -1e9;
    for (const p of r) { const s = p[0] * ux + p[1] * uz, t = -p[0] * uz + p[1] * ux; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const area = (s1 - s0) * (t1 - t0);
    if (!best || area < best.area) best = { area, u: [ux, uz], len: s1 - s0, wid: t1 - t0 };
  }
  if (best && best.wid > best.len) { const t = best.len; best.len = best.wid; best.wid = t; best.u = [-best.u[1], best.u[0]]; }
  return best;
}

// ---------------------------------------------------------------- raster helpers (pure JS scanline)
class Raster {
  constructor(x0, z0, nx, nz, res, Arr) { this.x0 = x0; this.z0 = z0; this.nx = nx; this.nz = nz; this.res = res; this.a = new Arr(nx * nz); }
  idx(x, z) { const i = Math.floor((x - this.x0) / this.res), j = Math.floor((z - this.z0) / this.res); return (i < 0 || j < 0 || i >= this.nx || j >= this.nz) ? -1 : j * this.nx + i; }
  get(x, z) { const k = this.idx(x, z); return k < 0 ? 0 : this.a[k]; }
  // set cells whose centre lies in [xa, xb] on row j, through put(k)
  span(j, xa, xb, put) {
    const i0 = Math.max(0, Math.ceil((xa - this.x0) / this.res - 0.5)), i1 = Math.min(this.nx - 1, Math.floor((xb - this.x0) / this.res - 0.5));
    for (let i = i0, k = j * this.nx + i0; i <= i1; i++, k++) put(k);
  }
  // even-odd polygon fill (rings: list of [[x, z], ...])
  fillRings(rings, put) {
    let z0 = 1e9, z1 = -1e9; for (const r of rings) for (const p of r) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const j0 = Math.max(0, Math.ceil((z0 - this.z0) / this.res - 0.5)), j1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / this.res - 0.5));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * this.res; xs.length = 0;
      for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
        const a = r[i], b = r[k]; if ((a[1] > z) !== (b[1] > z)) xs.push(a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
      xs.sort((p, q) => p - q);
      for (let m = 0; m + 1 < xs.length; m += 2) this.span(j, xs[m], xs[m + 1], put);
    }
  }
  // capsule ribbon of half-width hw along a polyline: one convex quad per segment + a disc at every vertex
  fillRibbon(pts, hw, put) {
    for (let n = 1; n < pts.length; n++) {
      const a = pts[n - 1], b = pts[n]; let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz); if (L < 1e-6) continue;
      const nx = -dz / L * hw, nz = dx / L * hw;
      this.fillRings([[[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]], put);
    }
    for (const p of pts) {
      const j0 = Math.max(0, Math.ceil((p[1] - hw - this.z0) / this.res - 0.5)), j1 = Math.min(this.nz - 1, Math.floor((p[1] + hw - this.z0) / this.res - 0.5));
      for (let j = j0; j <= j1; j++) { const dz = this.z0 + (j + 0.5) * this.res - p[1]; const h = hw * hw - dz * dz; if (h < 0) continue; const dx = Math.sqrt(h); this.span(j, p[0] - dx, p[0] + dx, put); }
    }
  }
}

// the ground's normal at a place, and a line laid on it: extra points where the ground leaves the straight line by more than tol (m)
export function slopeOf(y, x, z, h = 1) { const gx = (y(x + h, z) - y(x - h, z)) / (2 * h), gz = (y(x, z + h) - y(x, z - h)) / (2 * h), l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; }
export function drapeOn(y, pts, tol = 0.004, step = 2) {
  const out = []; if (pts.length < 2) return pts.map(p => [p[0], p[1]]);
  const cut = (a, ya, b, yb, d) => { let w = 0, k = 0; const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let i = 1; i < n; i++) { const t = i / n, e = Math.abs(y(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) - (ya + (yb - ya) * t)); if (e > w) { w = e; k = t; } }
    if (w > tol && d < 12) { const m = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], ym = y(m[0], m[1]); cut(a, ya, m, ym, d + 1); cut(m, ym, b, yb, d + 1); } else out.push([b[0], b[1]]); };
  out.push([pts[0][0], pts[0][1]]); for (let i = 1; i < pts.length; i++) cut(pts[i - 1], y(pts[i - 1][0], pts[i - 1][1]), pts[i], y(pts[i][0], pts[i][1]), 0);
  return out;
}

// how a body stands on the ground with all wheels down: its main wheels track / 2 to each side of the place, the third wheel xMain - xNose ahead (+) or behind (-);
// (a tail wheel: wb < 0, so the pitch is the slope and not atan2, which would turn the body over); a helicopter stands on the four ends of its skids. pitch, roll in rad (nose up, right side down), dy = height of the body's origin above y(x, z)
export function tiltOn(y, x, z, hdg, T = {}) {
  const h = hdg * Math.PI / 180, f = [Math.sin(h), -Math.cos(h)], r = [-f[1], f[0]], P = (a, s) => y(x + f[0] * a + r[0] * s, z + f[1] * a + r[1] * s), ht = Math.max(0.3, (T.track || 2) / 2);
  if (T.gearKind === 'skid') { const hl = (T.skidLen || 2.6) / 2, a = P(hl, ht), b = P(hl, -ht), c = P(-hl, ht), d = P(-hl, -ht); return { pitch: Math.atan2(a + b - c - d, 4 * hl), roll: Math.atan2(b + d - a - c, 4 * ht), dy: (a + b + c + d) / 4 - y(x, z) }; }
  const R = P(0, ht), L = P(0, -ht), m = (R + L) / 2, wb = (T.xMain || 0) - (T.xNose || 0) || 2;
  return { pitch: Math.atan((P(wb, 0) - m) / wb), roll: Math.atan2(L - R, 2 * ht), dy: m - y(x, z) };
}

// paved half-width of a taxiway / taxilane: the NAIP grey-test width where Phase 1 marked it obs (6 ways), else the
// AC 150/5300-13B Table 4-2 default of the data (TDG 2 taxiway 35 ft / TDG 1 taxilane 25 ft, inf)
export function wayWidth(w) {
  const W = w.width || {};
  if (W.naip_src === 'obs' && W.naip_grey_width_m) return { m: W.naip_grey_width_m, src: 'obs', basis: 'NAIP 2024 grey-test width (Phase 1)' };
  return { m: W.default_m || (w.kind === 'taxilane' ? 7.62 : 10.67), src: 'inf', basis: W.default_basis || 'AC 150/5300-13B Table 4-2 default' };
}

export function buildSite(airport, { res = 0.5, bres = 1.0 } = {}) {
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
  const A = airport, newG = SITE.ground === 'new', newP = SITE.pavement === 'new', newB = SITE.buildings === 'new';
  // ---------------------------------------------------------------- runways (FAA NASR via geo.js)
  const rws = RWY_PAIRS.map(([a, b]) => {
    const id = `${a}/${b}`, ax = rwyAxis(a), hw = RWY_DATA[id].widthFt * FT / 2;
    return { id, a, b, ax, hw, L: ax.length };
  });
  const rwLocal = (r, x, z) => { const px = x - r.ax.origin[0], pz = z - r.ax.origin[1]; return [px * r.ax.dir[0] + pz * r.ax.dir[1], px * r.ax.right[0] + pz * r.ax.right[1]]; };
  function runwayAt(x, z) {
    for (const r of rws) {
      const [al, ac] = rwLocal(r, x, z);
      if (al >= 0 && al <= r.L && Math.abs(ac) <= r.hw) return { id: r.id, along: al, across: ac, end: al <= r.L / 2 ? r.a : r.b };
    }
    return null;
  }
  function oldY(x, z) {
    let sw = 0, sh = 0;
    for (const r of rws) {
      const [al, ac] = rwLocal(r, x, z);
      const alc = al < 0 ? 0 : al > r.L ? r.L : al;
      const h = rwySurfaceY(r.a, alc);
      const da = al - alc, dc = Math.max(0, Math.abs(ac) - r.hw);
      const d2 = da * da + dc * dc;
      if (d2 === 0) return h;
      const w = 1 / (d2 + 1); sw += w; sh += w * h;
    }
    return sh / sw;
  }
  // ---------------------------------------------------------------- raster extent
  const pts = [];
  for (const k of ['taxiways', 'taxilanes']) for (const w of A[k]) pts.push(...w.pts);
  for (const k of ['aprons', 'hangars', 'buildings', 'helipads']) for (const e of A[k]) if (e.ring) pts.push(...e.ring);
  for (const r of A.runways) pts.push(...r.outline.ring);
  if (newP) for (const k of ['airside', 'closed', 'old_ramp']) for (const p of PAVEMENT[k]) pts.push(...p[0]);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const M = 40; x0 = Math.floor((x0 - M) / 10) * 10; z0 = Math.floor((z0 - M) / 10) * 10; x1 = Math.ceil((x1 + M) / 10) * 10; z1 = Math.ceil((z1 + M) / 10) * 10;
  const nx = Math.round((x1 - x0) / res), nz = Math.round((z1 - z0) / res);
  const rect = { x0, z0, w: nx * res, h: nz * res, res };
  const surf = new Raster(x0, z0, nx, nz, res, Uint8Array);
  const putS = (v) => (k) => { if (surf.a[k] < v) surf.a[k] = v; };
  const ribbons = { taxiway: 0, taxilane: 0, closed: 0, width_obs: 0 };
  if (newP) {
    // the measured surface; what a place is used for comes from the map: 8 m beside a taxiway that is no apron still belongs to it [inf]
    for (const p of PAVEMENT.airside) surf.fillRings(p, (k) => { surf.a[k] = S.apron; });
    const air = (v) => (k) => { if (surf.a[k]) surf.a[k] = v; }, open = (l) => l.filter(w => w.status === 'open');
    for (const w of open(A.taxiways)) surf.fillRibbon(w.pts, wayWidth(w).m / 2 + 8, air(S.taxiway));
    for (const ap of A.aprons) surf.fillRings([ap.ring], air(S.apron));
    for (const k of ['taxilanes', 'taxiways']) for (const w of open(A[k])) { const W = wayWidth(w); surf.fillRibbon(w.pts, W.m / 2, air(S[w.kind])); ribbons[w.kind]++; if (W.src === 'obs') ribbons.width_obs++; }
    for (const c of PAVEMENT.concrete) surf.fillRings([c.ring], air(S.helipad));
    for (const p of [...PAVEMENT.closed, ...PAVEMENT.old_ramp]) { surf.fillRings(p, (k) => { surf.a[k] = S.closed; }); ribbons.closed++; }
    for (const r of rws) { const at = (al, ac) => [r.ax.origin[0] + r.ax.dir[0] * al + r.ax.right[0] * ac, r.ax.origin[1] + r.ax.dir[1] * al + r.ax.right[1] * ac]; surf.fillRings([[at(0, -r.hw), at(r.L, -r.hw), at(r.L, r.hw), at(0, r.hw)]], (k) => { surf.a[k] = S.runway; }); }
  } else {
  // aprons (OSM polygons), closed ways, taxilanes, taxiways, helipads, runways - the higher class wins in each cell
  for (const ap of A.aprons) surf.fillRings([ap.ring], putS(S.apron));
  for (const k of ['taxilanes', 'taxiways']) for (const w of A[k]) {
    const W = wayWidth(w); const cls = w.status === 'open' ? S[w.kind] : S.closed;
    surf.fillRibbon(w.pts, W.m / 2, putS(cls)); ribbons[w.status === 'open' ? w.kind : 'closed']++; if (W.src === 'obs') ribbons.width_obs++;
  }
  for (const hp of A.helipads) surf.fillRings([hp.ring], putS(S.helipad));
  surf.fillRings([HELI_APRON_NAIP.ring], putS(S.apron));
  for (const hp of HELI_APRON_NAIP.pads) surf.fillRings([hp.ring], putS(S.helipad));
  for (const r of A.runways) surf.fillRings([r.outline.ring], putS(S.runway));
  }
  const paved = newP ? (x, z) => surf.get(x, z) > S.closed : (x, z) => surf.get(x, z) > 0;
  // ---------------------------------------------------------------- the measured ground, and how it goes over into the land outside
  const field = newG ? buildField({ paved: newP ? paved : (x, z) => surf.get(x, z) > 0 }) : null, FADE = 200;
  const groundY = !field ? oldY : (x, z) => {
    if (field.inside(x, z)) return field.y(x, z);
    const ex = x < field.x0 ? field.x0 : x > field.x1 ? field.x1 : x, ez = z < field.z0 ? field.z0 : z > field.z1 ? field.z1 : z, d = Math.hypot(x - ex, z - ez); if (d >= FADE) return oldY(x, z);
    const t = d / FADE, w = t * t * (3 - 2 * t); return field.y(ex, ez) * (1 - w) + oldY(x, z) * w;
  };
  // ---------------------------------------------------------------- buildings and hangars
  const blds = [];
  const heightOf = (kind, ring, given) => {
    if (kind === 'control_tower' && given) return { h: given, src: 'obs', rule: HEIGHT_RULES.control_tower.rule };
    const R = HEIGHT_RULES[kind] || HEIGHT_RULES.building;
    if (kind === 'box_hangar') { const mr = minRect(ring); const h = Math.min(12, Math.max(6, 4 + 0.12 * mr.wid)); return { h: Math.round(h * 10) / 10, src: 'inf', rule: R.rule }; }
    return { h: R.h, src: R.src, rule: R.rule };
  };
  if (newB) {
    // one entry for each part of a building; height_m = its highest point (for the camera)
    const roles = new Map(A.hangars.map(h => [h.id, h.role || null]));
    for (const b of BUILDINGS.buildings) b.parts.forEach((p, i) => blds.push({ id: i ? `${b.id}#${i + 1}` : b.id, kind: b.kind, name: b.name || null, letter: b.letter || null, role: roles.get(b.id) || null, ring: p.ring, height_m: p.h, height_src: p.src || b.src, height_rule: null, hangar: /hangar/.test(b.kind) }));
    const T = BUILDINGS.tower; if (T) for (const [i, q] of [{ ring: T.shaft.ring, h: T.cab.roof_h }, ...(T.blocks || T.base || [])].entries()) blds.push({ id: i ? `${T.id}#${i + 1}` : T.id, kind: i ? 'building' : 'control_tower', name: T.name, letter: null, role: null, ring: q.ring, height_m: q.h ?? q.roof_h ?? q.top_h, height_src: 'obs', height_rule: null, hangar: false });
  } else {
  for (const h of A.hangars) {
    const H = heightOf(h.kind, h.ring);
    blds.push({ id: h.id, kind: h.kind, name: h.name, letter: h.letter, role: h.role || null, ring: h.ring, height_m: H.h, height_src: H.src, height_rule: H.rule, hangar: true });
  }
  for (const b of A.buildings) {
    if (!b.ring || b.ring.length < 3) continue;   // the fire station is an OSM node only (no footprint): not a building here
    const H = heightOf(b.kind, b.ring, b.height_m);
    blds.push({ id: b.id, kind: b.kind, name: b.name || null, ring: b.ring, height_m: H.h, height_src: H.src, height_rule: H.rule, hangar: false });
  }
  // the fire station: OSM maps only a node (GNIS import) 45 m west of the AL-5015 FIRE STATION block, where NAIP 2024
  // shows a building with roof solar panels (Phase 1 cross-check section 4 #9); its footprint is read by eye here
  for (const part of FIRE_STATION_NAIP.parts) blds.push({ id: FIRE_STATION_NAIP.id + part.suffix, kind: 'fire_station', name: FIRE_STATION_NAIP.name, ring: part.ring, height_m: part.h, height_src: 'inf', height_rule: FIRE_STATION_NAIP.height_rule, hangar: false, footprint_src: 'inf (by eye on NAIP 2024 at the AL-5015 FIRE STATION block)' });
  }
  const bnx = Math.round((x1 - x0) / bres), bnz = Math.round((z1 - z0) / bres);
  const occ = new Raster(x0, z0, bnx, bnz, bres, Int16Array); occ.a.fill(-1);
  blds.forEach((b, i) => { b.area_m2 = Math.abs(ringArea(b.ring)); b.centroid = centroid(b.ring); occ.fillRings([b.ring], (k) => { occ.a[k] = i; }); });
  // solid bodies that are no house, tested exactly (a pole is thinner than a cell); only with the new buildings: the old model stays as it was
  const solids = !newB ? [] : [...(BUILDINGS.things || []).filter(t => t.solid !== false && t.ring), ...gearSolids({ airport: A }), ...rampSolids({ airport: A }), ...fenceSolids({ airport: A })], cells = new Map(), CELL = 16;
  solids.forEach((q) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of q.ring) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); }
    for (let i = Math.floor(a / CELL); i <= Math.floor(b / CELL); i++) for (let j = Math.floor(c / CELL); j <= Math.floor(d / CELL); j++) { const k = i * 4096 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q); } });
  const solidAt = (x, z) => { const L = cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)); if (L) for (const q of L) if (pointInRing(x, z, q.ring)) return q; return null; };
  const buildingAt = (x, z) => { const k = occ.idx(x, z); if (k < 0 || occ.a[k] < 0) { const q = solidAt(x, z); return q ? { id: q.id, kind: q.kind, name: null, height_m: q.h, height_src: q.src } : null; } const b = blds[occ.a[k]]; return { id: b.id, kind: b.kind, name: b.name, height_m: b.height_m, height_src: b.height_src }; };
  // ---------------------------------------------------------------- aprons, anchors
  const aprons = [...A.aprons, HELI_APRON_NAIP].map(a => {
    let ax0 = 1e9, ax1 = -1e9, az0 = 1e9, az1 = -1e9; for (const p of a.ring) { ax0 = Math.min(ax0, p[0]); ax1 = Math.max(ax1, p[0]); az0 = Math.min(az0, p[1]); az1 = Math.max(az1, p[1]); }
    return { id: a.id, name: a.name || null, ring: a.ring, bb: [ax0, az0, ax1, az1] };
  });
  const apronAt = (x, z) => { for (const a of aprons) if (x >= a.bb[0] && x <= a.bb[2] && z >= a.bb[1] && z <= a.bb[3] && pointInRing(x, z, a.ring)) return { id: a.id, name: a.name }; return null; };
  const tw = blds.find(b => b.kind === 'control_tower');
  const anchors = { aprons: {}, thresholds: {}, tower: null, windsock: null };
  if (tw && newB && BUILDINGS.tower) {
    // the eye stands in the middle of the cab, 18.5 m above the ground [inf: sill 17.79 m, obs, and the eye of a standing controller 0.7 m above it]
    const c = centroid(BUILDINGS.tower.cab.ring), y = groundY(c[0], c[1]); anchors.tower = { x: c[0], z: c[1], y, eyeY: y + 18.5, top: y + BUILDINGS.tower.cab.roof_h, id: tw.id, src: 'obs (laser survey) / inf eye height', eyeRule: 'sill 17.79 m [obs] + 0.7 m [inf]' };
  } else if (tw) {
    // the eye stands over the tall part (TOWER_TALL, inf); the ground reference stays the ring centroid as before
    const [gx, gz] = tw.centroid; const y = groundY(gx, gz); const [cx, cz] = centroid(TOWER_TALL.ring);
    tw.tall = TOWER_TALL;
    anchors.tower = { x: cx, z: cz, y, eyeY: y + tw.height_m - TOWER_EYE_BELOW_TOP, top: y + tw.height_m, id: tw.id, src: 'obs footprint + height (OSM) / inf tall part (NAIP by eye) and eye height', eyeRule: `top (OSM 15.85 m) - ${TOWER_EYE_BELOW_TOP} m [inf], over the tall part [inf]` };
  }
  for (const a of aprons) if (a.name) anchors.aprons[a.name] = centroid(a.ring);
  const ws = (A.markers || []).find(m => m.kind === 'windsock'); if (ws) anchors.windsock = [ws.x, ws.z];
  for (const [a, b] of RWY_PAIRS) for (const e of [a, b]) { const p = thrWorld(e); anchors.thresholds[e] = [p[0], p[2]]; const q = endWorld(e); anchors.thresholds[e + '_end'] = [q[0], q[2]]; }
  // ---------------------------------------------------------------- stats
  const counts = new Array(SURFACES.length).fill(0); for (let i = 0; i < surf.a.length; i++) counts[surf.a[i]]++;
  const area = Object.fromEntries(SURFACES.map((k, i) => [k, Math.round(counts[i] * res * res)]));
  const t1 = (typeof performance !== 'undefined' ? performance : Date).now();
  const site = {
    rect, res, bres,
    groundY, field, model: { ...SITE },
    hills: null,   // set by js/world/terrain.js: (x, z) -> y outside the field window
    terrainY: (x, z) => (field && site.hills && !field.inside(x, z)) ? site.hills(x, z) : groundY(x, z),
    normal: field ? field.normal : (x, z) => slopeOf(groundY, x, z), drape: field ? field.drape : (pts, tol) => drapeOn(groundY, pts, tol),
    tilt: (x, z, hdg, dims) => tiltOn(groundY, x, z, hdg, dims),
    paved,
    surface: (x, z) => SURFACES[surf.get(x, z)],
    surfaceCode: (x, z) => surf.get(x, z),
    runwayAt, apronAt,
    building: (x, z) => { const k = occ.idx(x, z); return (k >= 0 && occ.a[k] >= 0) || (solids.length > 0 && solidAt(x, z) !== null); },
    solids,
    buildingAt,
    hangars: blds.filter(b => b.hangar).map(b => ({ id: b.id, letter: b.letter || null, name: b.name, kind: b.kind, role: b.role, ring: b.ring, height_m: b.height_m, height_src: b.height_src, height_rule: b.height_rule })),
    buildings: blds,
    runways: rws.map(r => ({ id: r.id, ends: [r.a, r.b], origin: r.ax.origin, dir: r.ax.dir, right: r.ax.right, length: r.L, halfWidth: r.hw })),
    aprons,
    anchors,
    // raw rasters for renderers / tools that want them (do not mutate)
    rasters: { surface: surf, building: occ },
    stats: { raster: `${nx} x ${nz} @ ${res} m`, buildingRaster: `${bnx} x ${bnz} @ ${bres} m`, area_m2: area, ribbons, buildings: blds.length, ms: Math.round(t1 - t0) },
  };
  return site;
}
