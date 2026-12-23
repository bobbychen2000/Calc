// Liveries of the fleet models (package R; docs/phase3_fleet_design.md 3.1, 3.5): which paint an aircraft wears, and the paint as data for the shader. Node-pure: no WebGL, no DOM.
// The paints, palettes, weights and exclusions are js/aircraft/livery_tables.js; the curves of a type come with its entry in js/aircraft/fleet_index.js.
//
//   paintSalt()  128 random bits (hex), made once per browser (localStorage hwdlive.paintSalt). In front of it: window.HWD_PAINT_SALT (the video job hands one salt to every session of a render), then
//                ?paint=<text> (QA)          pageSalt()  the salt of masked aircraft: lives in this page only, is never stored
//   pickLivery(file, cls, key, salt) -> { layout, palette }   file = 'c172' (or an entry of FLEET), cls = single | jet | heli: hash(salt | key) -> a layout (equal shares), then a palette (weights of its class),
//                pairs in `exclude` never          liveryFor(entry, key, { masked })  the same with the right salt          habits(key, salt)  four numbers for the small differences between aircraft of a type
//   liveryData(entry) -> { rows (Float32Array, 12 floats a row), nRows, layoutRow, paletteRow, tiles (Uint16Array: half floats), W, H, layers }   what js/aircraft/fleet.js puts on the GPU
//   coverage(d, h, lo, hi), curveDistance(curve, a, b)   the formulas of the shader, for tests
//
// PRIVACY (D1). The hash takes the key and the salt, never a registration, callsign, operator or serial. The key of an unflagged aircraft is its plain address, so the salt is what keeps a few bits of it out of
// every picture: two viewers see different paints, and none can be traced back. A flagged aircraft (tr.ident.masked) has a key salted per relay process, which can live for weeks; with a stored salt it would wear the
// same paint day after day, a mark to know it by. It therefore takes pageSalt(). A late flag drops the track and publishes it under a new key: the paint is drawn afresh from that key, nothing is carried over.
import { PAINTS, PALETTES, SLOTS, CLEAR_COAT, LAYOUT_NAMES, EXCLUDE } from './livery_tables.js';
import { FLEET } from './fleet_index.js';

// ---------------------------------------------------------------- salts
const STORE = 'hwdlive.paintSalt', G = globalThis;
const random128 = () => { const u = new Uint32Array(4); G.crypto.getRandomValues(u); return Array.from(u, v => v.toString(16).padStart(8, '0')).join(''); };
let salt0 = null, salt1 = null;
export function paintSalt() {
  if (G.HWD_PAINT_SALT) return String(G.HWD_PAINT_SALT);
  if (salt0) return salt0;
  try { const q = new URLSearchParams(G.location.search).get('paint'); if (q) return salt0 = 'qa ' + q; } catch (e) { /* no page */ }
  let s = null; try { s = G.localStorage.getItem(STORE); } catch (e) { /* storage closed: a salt for this page */ }
  if (!/^[0-9a-f]{32}$/.test(s || '')) { s = random128(); try { G.localStorage.setItem(STORE, s); } catch (e) { /* as above */ } }
  return salt0 = s;
}
/** Masked aircraft. In a video render the job's salt stands in, or a render resumed in a new session would repaint them. */
export function pageSalt() { return G.HWD_PAINT_SALT ? String(G.HWD_PAINT_SALT) + ' masked' : salt1 || (salt1 = random128()); }

// ---------------------------------------------------------------- the draw
/** Four 32-bit words of a text (cyrb128: public domain), then a small generator on them: numbers in [0, 1). */
function dice(text) {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
  for (let i = 0; i < text.length; i++) { const k = text.charCodeAt(i); a = b ^ Math.imul(a ^ k, 597399067); b = c ^ Math.imul(b ^ k, 2869860233); c = d ^ Math.imul(c ^ k, 951274213); d = a ^ Math.imul(d ^ k, 2716044179); }
  a = Math.imul(c ^ (a >>> 18), 597399067); b = Math.imul(d ^ (b >>> 22), 2869860233); c = Math.imul(a ^ (c >>> 17), 951274213); d = Math.imul(b ^ (d >>> 19), 2716044179); a ^= b ^ c ^ d; b ^= a; c ^= a; d ^= a;
  const next = () => { const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = (c << 21 | c >>> 11); c = c + t | 0; return (t >>> 0) / 4294967296; }; for (let i = 0; i < 8; i++) next(); return next;
}
const entryOf = (file) => (typeof file === 'string' ? Object.values(FLEET).find(e => e.file === file + '.glb') || { exclude: EXCLUDE[file.toUpperCase()] || [] } : file);
export function pickLivery(file, cls, key, salt) {
  const e = entryOf(file), out = new Set(e.exclude || []), r = dice(salt + '|' + key), names = LAYOUT_NAMES[cls].filter(n => !e.layouts || e.layouts[n]), start = Math.floor(r() * names.length), at = r();
  for (let i = 0; i < names.length; i++) { const layout = names[(start + i) % names.length], L = Object.entries(PALETTES).filter(([p, v]) => v.weight[cls] > 0 && !out.has('*:' + p) && !out.has(layout + ':' + p)); if (!L.length) continue;
    let w = at * L.reduce((s, [, v]) => s + v.weight[cls], 0); for (const [palette, v] of L) { w -= v.weight[cls]; if (w < 0) return { layout, palette }; } return { layout, palette: L[L.length - 1][0] }; }
  return { layout: names[0], palette: 'Skyway' };   // (every pair of a type excluded: cannot be)
}
export const liveryFor = (entry, key, { masked = false } = {}) => pickLivery(entry, entry.livery, String(key), masked ? pageSalt() : paintSalt());
/** Small differences from the same hash, so that a row of one type does not look cloned: rest angle of the propeller and of a rotor of three blades or more (turns), nose wheel (-1 .. 1), elevator (0 .. 1). */
export function habits(key, salt) { const r = dice(salt + '|' + key + '|habits'); return { prop: r(), nose: r() * 2 - 1, elevator: r(), rotor: r() }; }
export const habitsFor = (key, { masked = false } = {}) => habits(String(key), masked ? pageSalt() : paintSalt());
export const liveryName = (l) => `${l.layout[0].toUpperCase()}${l.layout.slice(1)}, ${l.palette}`;

// ---------------------------------------------------------------- the paint as data (design 3.1)
export const TILE = [512, 128], MAX_LAYERS = 6, ZONE_ROWS = 1 + MAX_LAYERS, ZONES = ['side', 'plan'];
const FAR = 1e3;
/** Signed distance (m) of a point to a curve of fleet_index.js: a line has d > 0 on the right of its direction in (a forward, b up or outboard), an area d < 0 inside. seg = the segments to look at. */
export function curveDistance(c, a, b, seg = null) {
  const P = c.pts, n = P.length, area = c.kind === 'area', end = area ? n : n - 1; let best = Infinity, side = 0, odd = false;
  const m = seg ? seg.length : end;
  for (let q = 0; q < m; q++) { const i = seg ? seg[q] : q, A = P[i], B = P[(i + 1) % n], ux = B[0] - A[0], uy = B[1] - A[1], l2 = ux * ux + uy * uy || 1e-12, vx = a - A[0], vy = b - A[1]; let t = (vx * ux + vy * uy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = vx - ux * t, dy = vy - uy * t, d = Math.sqrt(dx * dx + dy * dy), s = (uy * vx - ux * vy) / Math.sqrt(l2);
    if (d < best - 1e-9 || (d < best + 1e-9 && Math.abs(s) > Math.abs(side))) { if (d < best) best = d; side = s; } }   // (at a corner the segment that stands more square to the point says which side it is on)
  if (area) { for (let i = 0; i < n; i++) { const A = P[i], B = P[(i + 1) % n]; if ((A[1] > b) !== (B[1] > b) && a < (B[0] - A[0]) * (b - A[1]) / (B[1] - A[1]) + A[0]) odd = !odd; } return odd ? -best : best; }
  return side >= 0 ? best : -best;
}
/** Share of the band lo .. hi inside a pixel of half width h around distance d (lib/livery.py band, the shader's livBand). */
export const coverage = (d, h, lo, hi) => { h = Math.max(h, 1e-9); return Math.min(1, Math.max(0, (Math.min(d + h, hi) - Math.max(d - h, lo)) / (2 * h))); };

const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
/** Number -> half float (rounded; the distances are clamped to +-500 m, far inside its range). */
export function toHalf(v) { F32[0] = v; const x = U32[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112, m = x & 0x7fffff; if (e <= 0) { if (e < -10) return s; const k = m | 0x800000, sh = 14 - e; return s | (k >>> sh) + (k >>> sh - 1 & 1); } if (e >= 31) return s | 0x7c00; return (s | e << 10 | m >>> 13) + (m >>> 12 & 1); }

/** One tile: up to four signed distances at the texel centres of the zone's box. Exact distances; of each block of 8 x 8 texels only the segments that can be nearest somewhere in it are looked at. */
export function zoneTile(zone, out, at = 0, [W, H] = TILE, only = null) {
  const [a0, b0, a1, b1] = zone.box, da = (a1 - a0) / W, db = (b1 - b0) / H, K = 8, r = Math.hypot(da, db) * K / 2;
  zone.curves.forEach((c, k) => { if (only != null && k !== only) return; const n = c.pts.length, end = c.kind === 'area' ? n : n - 1;
    for (let y = 0; y < H; y += K) for (let x = 0; x < W; x += K) { const a = a0 + (x + K / 2) * da, b = b0 + (y + K / 2) * db, D = new Float64Array(end); let m = Infinity;
      for (let i = 0; i < end; i++) { const A = c.pts[i], B = c.pts[(i + 1) % n], ux = B[0] - A[0], uy = B[1] - A[1], t = Math.max(0, Math.min(1, ((a - A[0]) * ux + (b - A[1]) * uy) / (ux * ux + uy * uy || 1e-12))); D[i] = Math.hypot(a - A[0] - ux * t, b - A[1] - uy * t); if (D[i] < m) m = D[i]; }
      const seg = []; for (let i = 0; i < end; i++) if (D[i] <= m + 2 * r + 1e-9) seg.push(i);
      for (let v = y; v < Math.min(H, y + K); v++) for (let u = x; u < Math.min(W, x + K); u++) out[at + (v * W + u) * 4 + k] = toHalf(Math.max(-500, Math.min(500, curveDistance(c, a0 + (u + 0.5) * da, b0 + (v + 0.5) * db, seg)))); } });
}
/** The tiles of a type as a list of short jobs, one a curve: js/aircraft/models.js lets the page breathe between them. */
export const tileJobs = (entry, out) => Object.values(entry.layouts || {}).flatMap((L, l) => ZONES.flatMap((z, k) => (L[z].box ? L[z].curves.map((_, i) => () => zoneTile(L[z], out, (l * 2 + k) * TILE[0] * TILE[1] * 4, TILE, i)) : [])));
/** The table rows and distance tiles of a type. Rows of 3 texels, as js/aircraft/detailed.js materialTexels():
 *    a zone      (base slot, layers, tile, 0) (box a0, b0, 1 / width, 1 / height) (0), then MAX_LAYERS rows (slot, curve i, lo, hi) (curve j or -1, lo2, hi2, 0) (0); per layout side, then plan
 *    a paint     a row like a material's: (base, 1) (roughness, metallic, 0, specular factor) (clear coat, its roughness, 1, F0); per palette one per slot, in the order of SLOTS */
export function liveryData(entry, { spec = 0.2, tiles = true } = {}) {
  const names = Object.keys(entry.layouts || {}), pals = Object.keys(PALETTES), nL = names.length * 2 * ZONE_ROWS, nRows = nL + pals.length * SLOTS.length, rows = new Float32Array(nRows * 12), layoutRow = {}, paletteRow = {}, slot = (s) => { const i = SLOTS.indexOf(s); if (i < 0) throw new Error('slot ' + s); return i; };
  const [W, H] = TILE, T = tiles ? new Uint16Array(names.length * 2 * W * H * 4) : null, num = (v, d) => (v == null ? d : v);
  if (T) for (const job of tileJobs(entry, T)) job();
  names.forEach((name, l) => { layoutRow[name] = l * 2 * ZONE_ROWS; ZONES.forEach((z, k) => { const Z = entry.layouts[name][z], r = (l * 2 + k) * ZONE_ROWS, box = Z.box || [0, 0, 1, 1];
    if (Z.curves.length > 4 || Z.layers.length > MAX_LAYERS) throw new Error(`${entry.file} ${name} ${z}: too many curves or layers`);
    rows.set([slot(Z.base), Z.layers.length, l * 2 + k, 0, box[0], box[1], 1 / (box[2] - box[0]), 1 / (box[3] - box[1])], r * 12);
    Z.layers.forEach((q, i) => rows.set([slot(q.slot), q.i, num(q.lo, -FAR), num(q.hi, FAR), num(q.j, -1), num(q.lo2, -FAR), num(q.hi2, FAR), 0], (r + 1 + i) * 12)); }); });
  pals.forEach((p, i) => { paletteRow[p] = nL + i * SLOTS.length; SLOTS.forEach((s, k) => { const m = PAINTS[PALETTES[p][s]]; rows.set([...m.base, 1, m.rough, m.metal, 0, spec, CLEAR_COAT[0], CLEAR_COAT[1], 1, 0.04], (nL + i * SLOTS.length + k) * 12); }); });
  return { rows, nRows, layoutRow, paletteRow, tiles: T, W, H, layers: names.length * 2 };
}
/** The paint the shader gives a point (a, b) of a zone: { base, rough, metal }. Exact distances, no tile: the reference of the tests. */
export function paintAt(entry, layout, palette, zone, a, b, h = 0) {
  const Z = entry.layouts[layout][zone], of = (s) => PAINTS[PALETTES[palette][s]], p0 = of(Z.base), o = { base: p0.base.slice(), rough: p0.rough, metal: p0.metal }, d = Z.curves.map(c => curveDistance(c, a, b));
  for (const q of Z.layers) { const c = coverage(d[q.i], h, num2(q.lo, -FAR), num2(q.hi, FAR)) * (q.j == null ? 1 : coverage(d[q.j], h, num2(q.lo2, -FAR), num2(q.hi2, FAR))), p = of(q.slot); o.base = o.base.map((v, i) => v + (p.base[i] - v) * c); o.rough += (p.rough - o.rough) * c; o.metal += (p.metal - o.metal) * c; }
  return o;
}
const num2 = (v, d) => (v == null ? d : v);
