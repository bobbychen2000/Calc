// Low broken cloud (a reported FEW / SCT based below 5,000 ft) as separate small volumes instead of a plane with holes:
// cumulus fractus / stratus fractus. Pure numbers and tables (Node and browser); js/three/scraps.js draws them.
//
// What is known and what is not (docs/research/environment_impl.md §10):
//  - observed: the report gives the base height, an amount in eighths of the sky and nothing about where the clouds are. On 8 Nov
//    2026 (FEW008) the 0.5 km visible channel of GOES-18 shows no low cloud over the bay or the hills within 40 km, so the
//    observer's clouds were smaller than about 0.5 km (M);
//  - inferred: every position, size (120-450 m wide, 45-150 m thick for FEW) and shape here. The places come from a fixed seed and
//    drift with the surface wind; they are a pure function of the scene clock.
//  - placement rule for FEW (1-2 eighths, "trace" included, FMH-1 table 9-4: a few scraps satisfy it wherever they are): none within
//    KEEP.disc of the field and none in the approach and departure corridors of the runways (KEEP.corridor). Aircraft on final or climbing out, and the
//    line from a camera at the airport to them, therefore never meet one (checked on the recorded tracks: gate A-SCR). A scrap that drifts into such an
//    area thins out before it gets there. SCT (3-4 eighths) covers the sky over the field too and has no such rule: its clouds have soft edges and are lit and
//    shaded as volumes, an aircraft flies through them.
import { rng, clamp } from '../../math.js';
import { DIR_S, DIR_T } from '../../geo.js';

export const SCRAP_MAX = 2;                                  // layers drawn this way at once (map channels)
export const VOL = { K: 5, NX: 72, NY: 32, NZ: 72 };         // shapes and voxels of one (x, up, z)
export const MAP_N = 2048, KEEP_N = 256, KEEP_W = 44000;     // cover map of a tile, keep-out map (texels, width m)
// extinction per metre at full density: 1.5 LWC / (rho r): cumulus fractus 0.15 g/m3 and 6 um drops -> 0.0375, thinned a little: 0.036 (I), denser cells of a SCT layer 0.2 g/m3 and 8 um -> 0.0375
const KIND = {
  FEW: { tile: 36000, sigma: 0.036, w: [130, 440], ratio: [0.26, 0.42], hMax: 150, keep: true, groups: 8, per: [3, 5], spread: 750 },
  SCT: { tile: 20000, sigma: 0.034, w: [420, 1100], ratio: [0.24, 0.38], hMax: 320, keep: false, cell: 950 },
};
// ------------------------------------------------------------------------------------------------ keep-out
/** Radii (m): inside the first none, beyond the second all. The corridors run along the extended runways 10/28 and 1/19, len m from the field. */
export const KEEP = { disc: [3400, 4300], corridor: [{ dir: [DIR_S[0], DIR_S[2]], off: 120, len: 17000, r: [2400, 3200] }, { dir: [DIR_T[0], DIR_T[2]], off: 90, len: 9000, r: [1500, 2300] }] };
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 0 where no low scrap may be, 1 where it may (world x, z). */
export function keepOut(x, z) {
  let k = ss(KEEP.disc[0], KEEP.disc[1], Math.hypot(x, z));
  for (const c of KEEP.corridor) { const a = x * c.dir[0] + z * c.dir[1], n = Math.abs(x * -c.dir[1] + z * c.dir[0]) - c.off; k *= ss(c.r[0], c.r[1], Math.hypot(Math.max(0, n), Math.max(0, Math.abs(a) - c.len))); }
  return k;
}
/** The rule as a texture, R 0..255 over KEEP_W x KEEP_W around the field. */
export function keepMap() { const o = new Uint8Array(KEEP_N * KEEP_N); for (let j = 0; j < KEEP_N; j++) for (let i = 0; i < KEEP_N; i++) o[j * KEEP_N + i] = Math.round(255 * keepOut(((i + 0.5) / KEEP_N - 0.5) * KEEP_W, ((j + 0.5) / KEEP_N - 0.5) * KEEP_W)); return o; }

// ------------------------------------------------------------------------------------------------ shapes
function noise3(P, R) {   // value noise on a P^3 lattice, periodic
  const g = new Float32Array(P * P * P); for (let i = 0; i < g.length; i++) g[i] = R() * 2 - 1; const q = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = q(x - X), v = q(y - Y), w = q(z - Z), m = (a) => ((a % P) + P) % P; const x0 = m(X), x1 = m(X + 1), y0 = m(Y) * P, y1 = m(Y + 1) * P, z0 = m(Z) * P * P, z1 = m(Z + 1) * P * P;
    const l = (a, b, t) => a + (b - a) * t; return l(l(l(g[z0 + y0 + x0], g[z0 + y0 + x1], u), l(g[z0 + y1 + x0], g[z0 + y1 + x1], u), v), l(l(g[z1 + y0 + x0], g[z1 + y0 + x1], u), l(g[z1 + y1 + x0], g[z1 + y1 + x1], u), v), w); };
}
let shapesMade = null;
/** K density volumes 0..1 (Float32, index (k * NZ + z) * NY * NX + y * NX + x), empty at the box faces, and their columns. */
export function shapes(seed = 5) {
  if (shapesMade) return shapesMade; const { K, NX, NY, NZ } = VOL, R = rng(seed), d = new Float32Array(K * NX * NY * NZ), col = new Float32Array(K * NX * NZ);
  const N = [0, 1, 2, 3, 4].map(() => noise3(16, R));
  for (let k = 0; k < K; k++) {
    const blobs = []; const nb = 5 + Math.floor(R() * 4); for (let b = 0; b < nb; b++) blobs.push({ x: (R() - 0.5) * 1.15, z: (R() - 0.5) * 0.85, y: 0.16 + 0.2 * R(), r: 0.22 + 0.26 * R(), h: 0.2 + 0.34 * R() });
    const ox = R() * 16, oy = R() * 16, oz = R() * 16;
    for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const X = (x + 0.5) / NX * 2 - 1, Y = (y + 0.5) / NY, Z = (z + 0.5) / NZ * 2 - 1; const wall = Math.min(1 - Math.abs(X), 1 - Math.abs(Z), Y * 2.5, (1 - Y) * 2); if (wall <= 0.02) continue;
      let s = 0; for (const b of blobs) { const dx = (X - 0.2 * Y - b.x) / b.r, dz = (Z - b.z) / b.r, dy = (Y - b.y) / b.h; s = Math.max(s, 1 - Math.sqrt(dx * dx + dz * dz + dy * dy) * 0.62) + 0.12 * Math.max(0, 1 - (dx * dx + dz * dz + dy * dy)); } if (s <= 0) continue;
      let n = 0, a = 0.5, f = 2.3; for (let o = 0; o < 5; o++) { n += a * N[o]((X + 0.22 * Y) * f + ox, Y * f * 0.55 + oy, Z * f + oz); a *= 0.58; f *= 2.05; }
      const bs = 0.10 + 0.11 * N[1](X * 1.9 + ox, oy, Z * 1.9 + oz);   // the underside: not one level, ragged
      const v = ss(0.32, 0.86, s + 0.66 * n) * ss(0, 0.22, s) * ss(0.02, 0.26, wall) * ss(bs - 0.06, bs + 0.14, Y + 0.16 * n); if (v > 0) d[((k * NZ + z) * NY + y) * NX + x] = v;
    }
    for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) { let c = 0; for (let y = 0; y < NY; y++) c += d[((k * NZ + z) * NY + y) * NX + x]; col[(k * NZ + z) * NX + x] = c / NY; }
  }
  return (shapesMade = { d, col });
}
/** Optical depth from each voxel towards the Sun, in units of (density x box half width): the volumes are as wide as 2 and as high as `asp`. */
export function sunDepth(sun, asp = 0.68) {
  const { K, NX, NY, NZ } = VOL, { d } = shapes(), o = new Float32Array(d.length); const sy = Math.max(sun[1], 0.12); const dyv = asp / NY, stepL = dyv / sy, ox = sun[0] / sy * dyv / (2 / NX), oz = sun[2] / sy * dyv / (2 / NZ);   // one layer up
  for (let k = 0; k < K; k++) for (let y = NY - 2; y >= 0; y--) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
    const fx = clamp(x + ox, 0, NX - 1.001), fz = clamp(z + oz, 0, NZ - 1.001), x0 = Math.floor(fx), z0 = Math.floor(fz), u = fx - x0, v = fz - z0; const at = (A, i, j) => A[((k * NZ + j) * NY + y + 1) * NX + i];
    const s = (A) => (at(A, x0, z0) * (1 - u) + at(A, x0 + 1, z0) * u) * (1 - v) + (at(A, x0, z0 + 1) * (1 - u) + at(A, x0 + 1, z0 + 1) * u) * v; const i = ((k * NZ + z) * NY + y) * NX + x; o[i] = s(o) + 0.5 * (d[i] + s(d)) * stepL;
  }
  return o;
}
/** Tileable detail noise 0..255 (n^3, three octaves). */
export function detailNoise(n = 32, seed = 8) { const R = rng(seed), A = noise3(4, R), B = noise3(8, R), C = noise3(16, R), o = new Uint8Array(n * n * n); for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const f = (F, p) => F(x / n * p, y / n * p, z / n * p); o[(z * n + y) * n + x] = clamp(128 + 150 * (0.55 * f(A, 4) + 0.35 * f(B, 8) + 0.22 * f(C, 16)), 0, 255); } return o; }

// ------------------------------------------------------------------------------------------------ places
// (the seed of the FEW field: one that leaves a few scraps in sight of the usual cameras, looking along the runway from the field and from the approach; I)
export const SEED = 723;
/** Field of one layer: list of {x, z (tile coordinates, m), w (width), h, y (base), k (shape), s (noise offset)}, tile, sigma, cover map (Uint8 alpha seen from straight below, MAP_N^2). */
export function scrapField(layer, index = 0) {
  const T = KIND[layer.cover] || KIND.SCT, R = rng((T.keep ? SEED : 101) + index * 37), L = [], lu = (a, b) => a * Math.pow(b / a, R()); const hMax = Math.min(T.hMax, layer.thickness || 300);
  const put = (x, z, f = 1) => { const w = lu(...T.w) * f, h = Math.min(hMax, w * (T.ratio[0] + (T.ratio[1] - T.ratio[0]) * R())); L.push({ x: x - Math.floor(x / T.tile + 0.5) * T.tile, z: z - Math.floor(z / T.tile + 0.5) * T.tile, w, h, y: layer.baseY + (R() - 0.3) * 0.12 * h, k: Math.floor(R() * VOL.K), s: R() }); };
  if (T.groups) for (let g = 0; g < T.groups; g++) { const gx = (R() - 0.5) * T.tile, gz = (R() - 0.5) * T.tile, n = T.per[0] + Math.floor(R() * (T.per[1] - T.per[0] + 1)); for (let i = 0; i < n; i++) put(gx + (R() + R() - 1) * T.spread, gz + (R() + R() - 1) * T.spread); }
  else { const n = Math.round(T.tile / T.cell), c = T.tile / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put((i + 0.1 + 0.8 * R()) * c, (j + 0.1 + 0.8 * R()) * c); }
  const F = { items: L, tile: T.tile, sigma: T.sigma, keep: T.keep, mid: 0 };
  // SCT: the widths are scaled until the area covered (alpha > 0.25 seen from below) is the layer's own cover; FEW stays a handful
  F.map = coverMap(F); if (!T.keep) for (let it = 0; it < 5; it++) { const r = Math.sqrt(layer.own / Math.max(0.02, F.cover)); if (Math.abs(r - 1) < 0.02) break; for (const s of L) s.w *= r; F.map = coverMap(F); }
  F.mid = L.reduce((a, s) => a + s.y + 0.4 * s.h, 0) / L.length; return F;
}
function coverMap(F) {
  const { NX, NZ } = VOL, { col } = shapes(), tau = new Float32Array(MAP_N * MAP_N), px = F.tile / MAP_N;
  for (const s of F.items) { const hw = s.w / 2 / px, cx = (s.x / F.tile + 0.5) * MAP_N, cz = (s.z / F.tile + 0.5) * MAP_N;
    for (let j = Math.floor(cz - hw); j <= cz + hw; j++) for (let i = Math.floor(cx - hw); i <= cx + hw; i++) { const u = ((i + 0.5 - cx) / hw * 0.5 + 0.5) * NX - 0.5, v = ((j + 0.5 - cz) / hw * 0.5 + 0.5) * NZ - 0.5; if (u < 0 || v < 0 || u >= NX - 1 || v >= NZ - 1) continue; const x0 = Math.floor(u), z0 = Math.floor(v), fx = u - x0, fz = v - z0, o = s.k * NZ * NX;
      const c = (col[o + z0 * NX + x0] * (1 - fx) + col[o + z0 * NX + x0 + 1] * fx) * (1 - fz) + (col[o + (z0 + 1) * NX + x0] * (1 - fx) + col[o + (z0 + 1) * NX + x0 + 1] * fx) * fz; tau[((j % MAP_N + MAP_N) % MAP_N) * MAP_N + (i % MAP_N + MAP_N) % MAP_N] += c * F.sigma * s.h; } }
  const o = new Uint8Array(tau.length); let c = 0, m = 0; for (let i = 0; i < o.length; i++) { const a = 1 - Math.exp(-tau[i]); o[i] = Math.round(255 * a); m += a; if (a > 0.25) c++; } F.cover = c / o.length; F.alphaMean = m / o.length; return o;
}
/** Where a scrap is at scene time t (s): world [x, z], and how much of it is left (keep-out rule, border of the tile). carry: see carryOver. */
export function scrapAt(F, s, drift, t, carry = [0, 0]) {
  const w = (v) => v - Math.floor(v / F.tile + 0.5) * F.tile, x = w(s.x + drift[0] * t + carry[0]), z = w(s.z + drift[1] * t + carry[1]); const b = F.tile / 2 - Math.max(Math.abs(x), Math.abs(z));
  return [x, z, (F.keep ? keepOut(x, z) : 1) * ss(0, 1800, b)];
}
/** Displacement [x, z] m that keeps the clouds of a layer where they are when a new report brings another wind at scene time t: place = s + drift t +
 *  carry. was = {key, drift, carry} of the same slot before; another layer starts at zero. (Only the live app gets here: over a film the wind is
 *  one, js/env/atmo/sky_model.js lowWind, so the carry stays zero and the places depend on the scene clock alone.) */
export function carryOver(was, l, t) { return was && was.key === l.key ? [0, 1].map(k => was.carry[k] + (was.drift[k] - l.drift[k]) * t) : [0, 0]; }
