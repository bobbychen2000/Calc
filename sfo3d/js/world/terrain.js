import { AIRPORT_LAND_ST, stToEN, GROUND_Y, enToST } from '../geo.js';
import { clamp } from '../math.js';
import { earcut } from '../live/earcut.js';
import { HQ, H0 } from './terrain_data.js';
// The ground around SFO, measured: USGS 3DEP heights, OpenStreetMap shore lines and lakes, ESA WorldCover + OSM land cover
// (tools/terrain/, docs/research/terrain.md). The files are loaded by js/world/terrain_data.js; without them (null) the
// ground is a flat coast. The airfield stays the plane y = GROUND_Y all airport models stand on; y = 0 is the Bay.
//   height(x, z)   the measured field (bilinear; the finest patch / ring that covers the point)
//   meshY(x, z)    the drawn surface (triangles of buildMeshes), for everything that must rest on it
//   floorAt(x, z)  what a wheel or a belly must stay above: the drawn ground, the water planes and the road decks
export const REGION = { x0: -60000, z0: -60000, size: 120000, res: 2048 };
export const LOD_R = 61440, LOD_T = 16;

// land-cover class -> weights of the ground material: tree, urban, turf (watered), shrub, commercial, bare (rest = dry grass)
export const CLASS_W = {
  sea: [0, 0, 0, 0, 0, 0.5], lake: [0, 0, 0, 0, 0, 0.5], tree: [1, 0, 0, 0, 0, 0], shrub: [0, 0, 0, 1, 0, 0], grass: [0, 0, 0, 0, 0, 0], turf: [0, 0, 1, 0, 0, 0], crop: [0, 0, 0.55, 0.2, 0, 0], bare: [0, 0, 0, 0, 0, 1],
  wetland: [0, 0, 0.2, 0.55, 0, 0.1], residential: [0, 1, 0, 0, 0, 0], commercial: [0, 1, 0, 0, 1, 0], paved: [0, 1, 0, 0, 1, 0], beach: [0, 0, 0, 0, 0, 1], saltpond: [0, 0, 0, 0, 0, 0.8], urban_tree: [0.6, 0.55, 0, 0, 0, 0], urban_grass: [0, 0.5, 0.35, 0, 0, 0],
  cemetery: [0, 0, 1, 0, 0, 0], golf: [0, 0, 1, 0, 0, 0], school: [0, 0.6, 0.3, 0, 0.6, 0], quarry: [0, 0, 0, 0, 0, 0.8], airfield: [0, 0, 0, 0, 0, 0] };

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = clamp(t, 0, 1);
  const cx = ax + dx * t, cy = ay + dy * t; return [Math.hypot(px - cx, py - cy), t];
}
export function polySDF(x, y, poly) { // positive inside
  let d = 1e9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, segDist(x, y, poly[j][0], poly[j][1], poly[i][0], poly[i][1])[0]);
  return pointInPoly(x, y, poly) ? d : -d;
}

// triangles over (x, z) wound so that they face up like the sea plane: the water material culls back faces (the reservoirs were invisible)
function faceUp(t, f) { for (let i = 0; i < t.length; i += 3) { const a = t[i] * 2, b = t[i + 1] * 2, c = t[i + 2] * 2; if ((f[b + 1] - f[a + 1]) * (f[c] - f[a]) - (f[b] - f[a]) * (f[c + 1] - f[a + 1]) < 0) { const q = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = q; } } return t; }

export class Terrain {
  constructor(data = null) {
    this.data = data; this.G = []; this.lakes = []; this.decks = null;
    this.aptPolyEN = AIRPORT_LAND_ST.map(([s, t]) => { const [e, n] = stToEN(s, t); return [e / 1000, n / 1000]; });
    if (data) {
      const { head, S } = data.height;
      for (const s of head.sections) if (s.enc === 'h16') this.G.push({ x0: s.x0, z0: s.z0, s: s.s, nx: s.shape[1], nz: s.shape[0], q: S[s.name].data, name: s.label || s.name });
      const V = S.lakeV.data;
      for (const L of head.lakes) { const ring = []; const flat = []; for (let i = L.v[0]; i < L.v[0] + L.v[1]; i++) { ring.push([V[i * 2], V[i * 2 + 1]]); flat.push(V[i * 2], V[i * 2 + 1]); }
        let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        this.lakes.push({ name: L.name || L.osm, osm: L.osm, level_y: L.level, navd88: L.navd88, area: L.area, src: L.src, ring, tris: faceUp(earcut(flat), flat), box: [x0, z0, x1, z1] }); }
    }
  }
  height(x, z) {
    const G = this.G;
    for (let k = 0; k < G.length; k++) {
      const g = G[k], u = (x - g.x0) / g.s, v = (z - g.z0) / g.s; if (!(u >= 0 && v >= 0 && u <= g.nx - 1 && v <= g.nz - 1)) continue;
      const i = Math.min(u | 0, g.nx - 2), j = Math.min(v | 0, g.nz - 2), a = u - i, b = v - j, o = j * g.nx + i, q = g.q;
      return ((q[o] * (1 - a) + q[o + 1] * a) * (1 - b) + (q[o + g.nx] * (1 - a) + q[o + g.nx + 1] * a) * b) * HQ + H0;
    }
    if (G.length) return -7.8;
    const [s, t] = enToST(x, -z); const d = polySDF(s, t, AIRPORT_LAND_ST); return d > 0 ? GROUND_Y : Math.max(-3, GROUND_Y + d * 0.4);   // no data: the airport alone
  }
  // flat runtime test for the airfield plane (js/live/traffic.js floors)
  lakeAt(x, z) { for (const L of this.lakes) { const b = L.box; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pointInPoly(x, z, L.ring)) return L; } return null; }

  // ------------------------------------------------------------------------------------------------ mesh
  // the tier's leaves (tools/terrain/build_lod.py): tiles of 16 x 16 cells, neighbours at most one level apart; the odd vertices of an
  // edge that meets a coarser tile lie on its edge (no cracks). Returned in chunks of <= 56 tiles in quadtree order (culling).
  buildMeshes(tier) {
    const T = LOD_T, N = T + 1, R = LOD_R; const D = this.data; this.tiles = null;
    const name = D ? (D.lod.S[tier || D.tier] ? tier || D.tier : 'high') : null; const L = D ? D.lod.S[name].data : fallbackLeaves();
    const n = L.length / 3; const key = (l, i, j) => l * 4194304 + j * 2048 + i; const M = new Map(); for (let k = 0; k < n; k++) M.set(key(L[k * 3], L[k * 3 + 1], L[k * 3 + 2]), k);
    // quadtree (Morton) order at the finest level
    const spread = (v) => { v = (v | v << 8) & 0x00FF00FF; v = (v | v << 4) & 0x0F0F0F0F; v = (v | v << 2) & 0x33333333; v = (v | v << 1) & 0x55555555; return v; };
    const order = Array.from({ length: n }, (_, k) => k); const code = new Float64Array(n); for (let k = 0; k < n; k++) { const s = 11 - L[k * 3]; code[k] = spread(L[k * 3 + 1] << s) + 2 * spread(L[k * 3 + 2] << s); } order.sort((a, b) => code[a] - code[b]);
    const H = new Float32Array(n * N * N), W = N + 2, g = new Float64Array(W * W), chunks = []; this.tiles = { M, L, H, key, name, n };
    const PER = 56; let nv = 0;
    for (let c = 0; c < n; c += PER) {
      const m = Math.min(PER, n - c); const pos = new Float32Array(m * N * N * 3), nrm = new Float32Array(m * N * N * 3), idx = new Uint16Array(m * T * T * 6); let q = 0; const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let t = 0; t < m; t++) {
        const k = order[c + t], l = L[k * 3], ti = L[k * 3 + 1], tj = L[k * 3 + 2], size = 2 * R / 2 ** l, cell = size / T, x0 = -R + ti * size, z0 = -R + tj * size;
        for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) g[j * W + i] = this.height(x0 + (i - 1) * cell, z0 + (j - 1) * cell);
        const coarse = (di, dj) => !M.has(key(l, ti + di, tj + dj)) && M.has(key(l - 1, (ti + di) >> 1, (tj + dj) >> 1));
        const at = (i, j) => (j + 1) * W + i + 1; const snap = [];
        if (coarse(-1, 0)) for (let j = 1; j < T; j += 2) snap.push(at(0, j), (g[at(0, j - 1)] + g[at(0, j + 1)]) / 2);
        if (coarse(1, 0)) for (let j = 1; j < T; j += 2) snap.push(at(T, j), (g[at(T, j - 1)] + g[at(T, j + 1)]) / 2);
        if (coarse(0, -1)) for (let i = 1; i < T; i += 2) snap.push(at(i, 0), (g[at(i - 1, 0)] + g[at(i + 1, 0)]) / 2);
        if (coarse(0, 1)) for (let i = 1; i < T; i += 2) snap.push(at(i, T), (g[at(i - 1, T)] + g[at(i + 1, T)]) / 2);
        const b0 = t * N * N, h0 = k * N * N;
        for (let j = 0, v = b0; j < N; j++) for (let i = 0; i < N; i++, v++) { const o = at(i, j), gx = (g[o + 1] - g[o - 1]) / (2 * cell), gz = (g[o + W] - g[o - W]) / (2 * cell), s = 1 / Math.hypot(gx, 1, gz); nrm[v * 3] = -gx * s; nrm[v * 3 + 1] = s; nrm[v * 3 + 2] = -gz * s; }
        for (let s = 0; s < snap.length; s += 2) g[snap[s]] = snap[s + 1];
        for (let j = 0, v = b0; j < N; j++) for (let i = 0; i < N; i++, v++) { const y = g[at(i, j)]; pos[v * 3] = x0 + i * cell; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z0 + j * cell; H[h0 + v - b0] = y; if (y < bb[1]) bb[1] = y; if (y > bb[4]) bb[4] = y; }
        bb[0] = Math.min(bb[0], x0); bb[2] = Math.min(bb[2], z0); bb[3] = Math.max(bb[3], x0 + size); bb[5] = Math.max(bb[5], z0 + size);
        for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const a = b0 + j * N + i, b = a + 1, e = a + N, d = e + 1;
          if ((i + j) & 1) { idx[q++] = a; idx[q++] = e; idx[q++] = b; idx[q++] = b; idx[q++] = e; idx[q++] = d; } else { idx[q++] = a; idx[q++] = e; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; } }
      }
      nv += m * N * N; chunks.push({ pos, nrm, idx, bbox: bb });
    }
    this.stats = { tier: name, tiles: n, vertices: nv, triangles: n * T * T * 2, chunks: chunks.length };
    return chunks;
  }
  // height of the drawn triangle under (x, z); -7.8 where no tile is drawn (open water)
  meshY(x, z) {
    const D = this.tiles; if (!D) return this.height(x, z); const T = LOD_T, N = T + 1, R = LOD_R;
    for (let l = 11; l >= 4; l--) { const size = 2 * R / 2 ** l, fi = (x + R) / size, fj = (z + R) / size, i = Math.floor(fi), j = Math.floor(fj); const k = D.M.get(D.key(l, i, j)); if (k === undefined) continue;
      const u = (fi - i) * T, v = (fj - j) * T, ci = Math.min(T - 1, u | 0), cj = Math.min(T - 1, v | 0), a = u - ci, b = v - cj, o = k * N * N + cj * N + ci, H = D.H; const A = H[o], B = H[o + 1], C = H[o + N], E = H[o + N + 1];
      if ((ci + cj) & 1) return a + b <= 1 ? A + (B - A) * a + (C - A) * b : E + (C - E) * (1 - a) + (B - E) * (1 - b);
      return a >= b ? A + (B - A) * a + (E - B) * b : A + (C - A) * b + (E - C) * a; }
    return -7.8;
  }
  floorAt(x, z) {
    let y = Math.max(0, this.meshY(x, z)); const L = this.lakeAt(x, z); if (L && L.level_y > y) y = L.level_y;
    if (this.decks) { const d = this.decks.at(x, z); if (d > y) y = d; }
    return y;
  }

  // ------------------------------------------------------------------------------------------------ land cover
  // the class maps as one RGBA8 texture array for the ground material (js/three/ground.js): layers 0 .. n-1 = the nested windows'
  // weights (tree, urban, turf, shrub), layers n .. 2n-1 = the same windows' normal x, z of the height field (signed-square-root
  // code, 128 = 0), commercial and bare weights. hi: NEAR in four quadrants, MID, FAR; lo: NEAR, MID, FAR
  coverArray() {
    const D = this.data; if (!D || !D.cover) return null; if (this._cover) return this._cover;
    const C = D.cover, n = C.S.c0.shape[0], W = C.head.windows, NW = W.length, out = new Uint8Array(n * n * 4 * 2 * NW); const lut = new Uint8Array(256 * 6); C.head.classes.forEach((k, i) => (CLASS_W[k] || CLASS_W.grass).forEach((v, c) => { lut[i * 6 + c] = Math.round(v * 255); }));
    const rings = this.G.filter(g => /^[rl]\d$/.test(g.name)); const enc = (v) => { const s = Math.sqrt(Math.abs(v)) * 127; return 128 + Math.round(v < 0 ? -s : s); };
    for (let l = 0; l < NW; l++) {
      const c = C.S['c' + l].data, w = W[l], g = rings[Math.max(0, l - NW + 3)], o0 = l * n * n * 4, o1 = (l + NW) * n * n * 4; const px = (w[2] - w[0]) / n, pz = (w[3] - w[1]) / n;
      // bilinear height row by row from the window's own ring (water planes at 0: no bed relief near the shore)
      const row = (j) => { const r = new Float32Array(n + 2), v = clamp((w[1] + (j + 0.5) * pz - g.z0) / g.s, 0, g.nz - 1.001), b = v | 0, f = v - b, q = g.q, o = b * g.nx;
        for (let i = 0; i < n + 2; i++) { const u = clamp((w[0] + (i - 0.5) * px - g.x0) / g.s, 0, g.nx - 1.001), a = u | 0, e = u - a, k = o + a; r[i] = Math.max(0, ((q[k] * (1 - e) + q[k + 1] * e) * (1 - f) + (q[k + g.nx] * (1 - e) + q[k + g.nx + 1] * e) * f) * HQ + H0); } return r; };
      let A = row(-1), B = row(0);
      for (let j = 0, k = 0; j < n; j++) { const E = row(j + 1);
        for (let i = 0; i < n; i++, k++) { const t = c[k] * 6, p = o0 + k * 4, q = o1 + k * 4; out[p] = lut[t]; out[p + 1] = lut[t + 1]; out[p + 2] = lut[t + 2]; out[p + 3] = lut[t + 3]; out[q + 2] = lut[t + 4]; out[q + 3] = lut[t + 5];
          const gx = (B[i + 2] - B[i]) / (2 * px), gz = (E[i + 1] - A[i + 1]) / (2 * pz), s = 1 / Math.sqrt(1 + gx * gx + gz * gz); out[q] = enc(-gx * s); out[q + 1] = enc(-gz * s); }
        A = B; B = E; }
    }
    return this._cover = { data: out, n, layers: 2 * NW, windows: W };
  }
  // the old one-window region map (R water, G urban, B forest, A freeway) for the WebGL2 renderer (js/shaders/ground.js)
  get regionRGBA() {
    if (this._region !== undefined) return this._region; const D = this.data, N = REGION.res, out = new Uint8Array(N * N * 4); this._region = out; if (!D || !D.cover) return out;
    const C = D.cover, n = C.S.c0.shape[0], W = C.head.windows, K = C.head.classes, w = K.map(k => CLASS_W[k] || CLASS_W.grass), px = REGION.size / N; const sea = K.indexOf('sea'), pav = K.indexOf('paved');
    for (let j = 0, k = 0; j < N; j++) { const z = REGION.z0 + (j + 0.5) * px; for (let i = 0; i < N; i++, k += 4) { const x = REGION.x0 + (i + 0.5) * px; let l = W.length - 1; for (let t = 0; t < l; t++) if (x > W[t][0] && x < W[t][2] && z > W[t][1] && z < W[t][3]) { l = t; break; }
      const r = W[l], c = C.S['c' + l].data[Math.min(n - 1, (z - r[1]) / (r[3] - r[1]) * n | 0) * n + Math.min(n - 1, (x - r[0]) / (r[2] - r[0]) * n | 0)], v = w[c]; out[k] = c === sea ? 255 : 0; out[k + 1] = v[1] * 255; out[k + 2] = Math.min(1, v[0] + 0.6 * v[3]) * 255; out[k + 3] = c === pav && l > W.length - 3 ? 255 : 0; } }
    return out;
  }
  set regionRGBA(v) { this._region = v; }
}
// without data: one level of 480 m tiles around the airport
function fallbackLeaves() { const a = []; for (let j = 14; j < 18; j++) for (let i = 14; i < 18; i++) a.push(5, i, j); return Uint16Array.from(a); }
