// The drawn ground (phase 4, W1; docs/phase4_design.md 4.5): the 4 m field in tiles, the land around it to 12.8 km (25 m grid) and the hills to 40 km (200 m grid), the
// last two as adaptive meshes. Only with the measured ground (js/world/site_model.js); the old mesh is in js/live/world.js.
//
//   fieldTiles(field)                      tiles of 24 x 24 cells of js/world/field_ground.js, the same triangles its y(x, z) answers with
//   hillsJob({ field, HILLS, water })      generator -> { mid, far, at(x, z), chunks }    decoding, water levels, seams, meshes; rests every few milliseconds
//   rtin(Z, n, allowed, skip)              generator -> triangles of right-angled triangles on a (2^k + 1)^2 grid: every node within its allowed error, no cracks
// All three are Node-pure (tools/world/test_ground.mjs). build(ctx) makes the render items; the hills come in slices (ctx.world.later) after the field.
//
// Heights sink with the square of the distance: d^2 / 14.68e6 m, the curve of the Earth with standard refraction [inf]; 11 m at 12.8 km, 109 m at 40 km. The field itself
// is flat to 0.1 m in that sense and keeps its heights. The first 25 m grid cells beside the field and the field's last metres meet at the same heights (data/ground/field.js,
// tools/world/pack_heights.mjs); a strip hangs down from every seam, so that no gap can show.
import { decodeSteps } from './grid_codec.js';
import { SITE } from './site_model.js';
import { levelNodes, nearPolys, farPolys, WATER } from './water.js';
import { PAVEMENT } from '../../data/ground/pavement.js';
import { Mesh } from '../gl.js';

export const SINK = 1 / 14.68e6, CELLS = 24, sink = (x, z) => (x * x + z * z) * SINK;
const lerp = (a, b, t) => a + (b - a) * t, sm = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- the field
export function fieldTiles(F) {
  const { nx, nz, x0, z0, step, a } = F, out = [], at = (i, j) => a[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  for (let j0 = 0; j0 < nz - 1; j0 += CELLS) for (let i0 = 0; i0 < nx - 1; i0 += CELLS) {
    const w = Math.min(nx - 1, i0 + CELLS) - i0 + 1, h = Math.min(nz - 1, j0 + CELLS) - j0 + 1, pos = new Float32Array(w * h * 3), nrm = new Float32Array(w * h * 3), idx = new Uint32Array((w - 1) * (h - 1) * 6); let lo = 1e9, hi = -1e9, q = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 3, y = at(i0 + i, j0 + j), gx = (at(i0 + i + 1, j0 + j) - at(i0 + i - 1, j0 + j)) / (2 * step), gz = (at(i0 + i, j0 + j + 1) - at(i0 + i, j0 + j - 1)) / (2 * step), l = Math.hypot(gx, 1, gz);
      pos[k] = x0 + (i0 + i) * step; pos[k + 1] = y; pos[k + 2] = z0 + (j0 + j) * step; nrm[k] = -gx / l; nrm[k + 1] = 1 / l; nrm[k + 2] = -gz / l; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const p = j * w + i; idx[q++] = p; idx[q++] = p + w; idx[q++] = p + w + 1; idx[q++] = p; idx[q++] = p + w + 1; idx[q++] = p + 1; }   // diagonal (i, j) - (i + 1, j + 1)
    out.push({ pos, nrm, idx, bbox: [pos[0], lo - 0.3, pos[2], x0 + (i0 + w - 1) * step, hi + 0.3, z0 + (j0 + h - 1) * step] });
  }
  return out;
}
// a hanging strip along points [x, y, z] of a seam, seen from both sides
function strip(pts, depth, normal) {
  const pos = [], nrm = [], idx = []; for (const p of pts) { const n = normal(p[0], p[2]); pos.push(p[0], p[1], p[2], p[0], p[1] - depth, p[2]); nrm.push(...n, ...n); }
  for (let i = 0; i + 1 < pts.length; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a, a + 2, a + 1, a + 2, a + 3, a + 1); }
  let bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], pos[i + k]); bb[k + 3] = Math.max(bb[k + 3], pos[i + k]); }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx), bbox: bb };
}
export function fieldRim(F) { const P = [], { nx, nz, x0, z0, step, a } = F, p = (i, j) => P.push([x0 + i * step, a[j * nx + i], z0 + j * step]);
  for (let i = 0; i < nx; i++) p(i, 0); for (let j = 1; j < nz; j++) p(nx - 1, j); for (let i = nx - 2; i >= 0; i--) p(i, nz - 1); for (let j = nz - 2; j >= 0; j--) p(0, j); return P; }

// ---------------------------------------------------------------- adaptive mesh. allowed(i, j) = m a node may lie off the mesh (0 = the finest there); skip(x0, z0, x1, z1) in
// nodes: a square the mesh leaves out altogether. leaf(ax, az, bx, bz, cx, cz) gets every triangle.
export function* rtin(Z, n, allowed, leaf, skip = null) {
  const N = n - 1, E = new Float32Array(n * n); let work = 0;
  const err = (i, j, a, b) => { const t = allowed(i, j), d = Math.abs((Z[a] + Z[b]) / 2 - Z[j * n + i]); return t <= 0 ? 1e9 : d / t; };
  for (let s = 1; s < n; s *= 2) {   // s: half the length of the side a midpoint lies on
    if (2 * s > N) break; const L = 2 * s;
    // midpoints of the sides (length L) of the squares; their two triangles were split at the centres of the squares of side s
    for (let j = 0; j <= N; j += s) for (let i = (j / s) % 2 ? 0 : s; i <= N; i += L) {
      const hor = (j / s) % 2 === 0, q = j * n + i; let e = hor ? err(i, j, q - s, q + s) : err(i, j, q - s * n, q + s * n);
      if (s > 1) { const h = s / 2; if (i >= h && j >= h) e = Math.max(e, E[q - h - h * n]); if (i <= N - h && j >= h) e = Math.max(e, E[q + h - h * n]); if (i >= h && j <= N - h) e = Math.max(e, E[q - h + h * n]); if (i <= N - h && j <= N - h) e = Math.max(e, E[q + h + h * n]); }
      E[q] = e; if (++work > 30000) { work = 0; yield; }
    }
    // centres of the squares of side L: on the diagonal that runs through the centre of the parent square
    for (let j = s; j < N; j += L) for (let i = s; i < N; i += L) {
      const ci = (i - s) / L, cj = (j - s) / L, q = j * n + i, d1 = (ci % 2) === (cj % 2), e = d1 ? err(i, j, q - s - s * n, q + s + s * n) : err(i, j, q + s - s * n, q - s + s * n);
      E[q] = Math.max(e, E[q - s], E[q + s], E[q - s * n], E[q + s * n]); if (++work > 30000) { work = 0; yield; }
    }
  }
  const rec = function* (ax, az, bx, bz, cx, cz) {   // hypotenuse a - b, right angle at c
    const mx = (ax + bx) >> 1, mz = (az + bz) >> 1;
    if (skip && skip(Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz))) return;
    if (Math.abs(ax - cx) + Math.abs(az - cz) > 1 && E[mz * n + mx] > 1) { if (Math.abs(ax - bx) + Math.abs(az - bz) > 64) { yield* rec(cx, cz, ax, az, mx, mz); yield* rec(bx, bz, cx, cz, mx, mz); } else { fast(cx, cz, ax, az, mx, mz); fast(bx, bz, cx, cz, mx, mz); if (++work > 40) { work = 0; yield; } } } else leaf(ax, az, bx, bz, cx, cz);
  }, fast = (ax, az, bx, bz, cx, cz) => { const mx = (ax + bx) >> 1, mz = (az + bz) >> 1; if (skip && skip(Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz))) return;
    if (Math.abs(ax - cx) + Math.abs(az - cz) > 1 && E[mz * n + mx] > 1) { fast(cx, cz, ax, az, mx, mz); fast(bx, bz, cx, cz, mx, mz); } else leaf(ax, az, bx, bz, cx, cz); };
  yield* rec(0, 0, N, N, N, 0); yield* rec(N, N, 0, 0, 0, N);
}

// ---------------------------------------------------------------- the land around
const grid = (G, Z) => ({ n: G.n, x0: G.x0, z0: G.z0, step: G.step, Z, at(x, z) { const u = Math.min(G.n - 1.000001, Math.max(0, (x - G.x0) / G.step)), v = Math.min(G.n - 1.000001, Math.max(0, (z - G.z0) / G.step)), i = Math.floor(u), j = Math.floor(v), k = j * G.n + i; return lerp(lerp(Z[k], Z[k + 1], u - i), lerp(Z[k + G.n], Z[k + G.n + 1], u - i), v - j); } });
export const allowedError = (d) => 0.5 + 0.0004 * d;

export function* hillsJob({ field: F, HILLS }) {
  const metres = function* (G) { const D = yield* decodeSteps(G.z, G.n, G.n, 12), Z = new Float32Array(D.length); for (let k = 0; k < D.length; k++) Z[k] = D[k] * G.unit; yield; return Z; };
  const farG = grid(HILLS.far, yield* metres(HILLS.far)), midG = grid(HILLS.mid, yield* metres(HILLS.mid)), H = -midG.x0, M = midG.Z, n = midG.n;
  // the steps of 0.5 m of the stored heights leave terraces in flat land: a light blur takes them off, where the ground is not steep
  { const B = M.slice(); for (let j = 1; j < n - 1; j++) { for (let i = 1; i < n - 1; i++) { const k = j * n + i, m = (4 * B[k] + 2 * (B[k - 1] + B[k + 1] + B[k - n] + B[k + n]) + B[k - n - 1] + B[k - n + 1] + B[k + n - 1] + B[k + n + 1]) / 16; M[k] = B[k] + Math.max(-0.35, Math.min(0.35, m - B[k])); } if (j % 64 === 0) yield; } }
  // the last 800 m of the 25 m grid go over into the 200 m grid, so that both have the same heights at the seam
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = Math.min(i, j, n - 1 - i, n - 1 - j) * midG.step; if (d >= 800) { if (i < n - 1 - i) { i = n - 1 - i - 1; } continue; } const k = j * n + i; M[k] = lerp(farG.at(midG.x0 + i * midG.step, midG.z0 + j * midG.step), M[k], sm(d / 800)); }
  yield;
  levelNodes(farG, WATER.far, WATER.level); yield; for (const w of WATER.near) { levelNodes(midG, w.polys, w.y); if (w.kind === 'bay') yield; } yield;
  const chunks = [], at = (x, z) => (Math.abs(x) < H && Math.abs(z) < H ? midG : farG).at(x, z) - sink(x, z);
  // mesher: triangles go into bins of `bin` nodes, clipped at the field window where one is given
  const mesh = function* (G, bin, allowed, skip, window, inside = null) {
    const bins = new Map(), N = G.n - 1, pad = Math.pow(2, Math.ceil(Math.log2(N))) + 1, Z = pad === G.n ? G.Z : (() => { const P = new Float32Array(pad * pad); for (let j = 0; j < pad; j++) for (let i = 0; i < pad; i++) P[j * pad + i] = G.Z[Math.min(N, j) * G.n + Math.min(N, i)]; return P; })();
    const nrm = (x, z) => { const e = G.step, gx = (at(x + e, z) - at(x - e, z)) / (2 * e), gz = (at(x, z + e) - at(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; };
    const vert = (B, x, z) => { const key = Math.round(x * 100) * 1e7 + Math.round(z * 100); let v = B.map.get(key); if (v === undefined) { v = B.pos.length / 3; B.map.set(key, v); B.pos.push(x, G.at(x, z) - sink(x, z), z); B.nrm.push(...nrm(x, z)); } return v; };
    const poly = (B, P) => { const v = P.map(p => vert(B, p[0], p[1])); for (let i = 2; i < P.length; i++) { const a = P[0], b = P[i - 1], c = P[i], up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]); if (Math.abs(up) < 1e-4) continue; if (up > 0) B.idx.push(v[0], v[i - 1], v[i]); else B.idx.push(v[0], v[i], v[i - 1]); } };
    const half = (P, k, c, s) => { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = (a[k] - c) * s, db = (b[k] - c) * s; if (da >= 0) o.push(a); if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return o; };
    const leaf = (ax, az, bx, bz, cx, cz) => {
      const mx = (ax + bx + cx) / 3, mz = (az + bz + cz) / 3; if (mx > N || mz > N) return; const key = Math.floor(mx / bin) * 64 + Math.floor(mz / bin); let B = bins.get(key); if (!B) bins.set(key, B = { pos: [], nrm: [], idx: [], map: new Map() });
      let P = [[ax, az], [bx, bz], [cx, cz]].map(p => [G.x0 + p[0] * G.step, G.z0 + p[1] * G.step]);
      if (window) { const x0 = Math.min(...P.map(p => p[0])), x1 = Math.max(...P.map(p => p[0])), z0 = Math.min(...P.map(p => p[1])), z1 = Math.max(...P.map(p => p[1]));
        if (x1 > window.x0 && x0 < window.x1 && z1 > window.z0 && z0 < window.z1) { for (const [k, c, s] of [[0, window.x0, -1], [0, window.x1, 1], [1, window.z0, -1], [1, window.z1, 1]]) { const O = half(P, k, c, s); if (O.length > 2) poly(B, O); P = half(P, k, c, -s); if (P.length < 3) break; } return; } }
      poly(B, P);
    };
    yield* rtin(Z, pad, allowed, leaf, skip);
    for (const B of bins.values()) { if (!B.idx.length) continue; const pos = new Float32Array(B.pos), bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], pos[i + k]); bb[k + 3] = Math.max(bb[k + 3], pos[i + k]); } chunks.push({ pos, nrm: new Float32Array(B.nrm), idx: new Uint32Array(B.idx), bbox: bb }); yield; }
  };
  const nodeAt = (G, i) => G.x0 + i * G.step;
  // 25 m grid: the finest beside the field window, exact at the seam to the 200 m grid
  const W = { x0: F.x0, x1: F.x1, z0: F.z0, z1: F.z1 };
  yield* mesh(midG, 128, (i, j) => { const x = nodeAt(midG, i), z = midG.z0 + j * midG.step, dx = Math.max(W.x0 - x, x - W.x1), dz = Math.max(W.z0 - z, z - W.z1), d = Math.max(dx, dz); if (Math.abs(d) < 30) return 0; return Math.min(i, j, n - 1 - i, n - 1 - j) === 0 ? 0.05 : allowedError(Math.hypot(x, z)); },
    (a, b, c, d) => nodeAt(midG, a) > W.x0 && nodeAt(midG, c) < W.x1 && midG.z0 + b * midG.step > W.z0 && midG.z0 + d * midG.step < W.z1, W);
  const h0 = Math.round((-H - farG.x0) / farG.step), h1 = Math.round((H - farG.x0) / farG.step), near = chunks.length;
  yield* mesh(farG, 64, (i, j) => (i >= h0 - 1 && i <= h1 + 1 && j >= h0 - 1 && j <= h1 + 1 && (i <= h0 + 1 || i >= h1 - 1 || j <= h0 + 1 || j >= h1 - 1)) ? 0 : allowedError(Math.hypot(nodeAt(farG, i), farG.z0 + j * farG.step)), (a, b, c, d) => a >= h0 && c <= h1 && b >= h0 && d <= h1, null);
  // the strips: 1.5 m at the field (in fieldRim), 25 m between the two grids
  const rim = []; for (let k = 0; k <= 4 * (h1 - h0); k++) { const s = Math.floor(k / (h1 - h0)), t = (k % (h1 - h0)) * farG.step, p = s === 0 ? [-H + t, -H] : s === 1 ? [H, -H + t] : s === 2 ? [H - t, H] : s === 3 ? [-H, H - t] : [-H, -H]; rim.push([p[0], farG.at(p[0], p[1]) - sink(p[0], p[1]), p[1]]); }
  chunks.push(strip(rim, 25, () => [0, 1, 0]));
  return { mid: midG, far: farG, at, chunks, near, tris: chunks.reduce((s, c) => s + c.idx.length / 3, 0) };
}

// ---------------------------------------------------------------- the picture
// does a set of polygons [outer, holes ...] reach into a box grown by m metres? (Node-pure)
export function reaches(polys, bb, m = 0) {
  const x0 = bb[0] - m, z0 = bb[2] - m, x1 = bb[3] + m, z1 = bb[5] + m, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const p of polys) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of p[0]) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } if (a > x1 || c < x0 || b > z1 || d < z0) continue;
    let odd = false; for (const r of p) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const P = r[i], Q = r[k]; if ((P[1] > cz) !== (Q[1] > cz) && cx < P[0] + (cz - P[1]) * (Q[0] - P[0]) / (Q[1] - P[1])) odd = !odd;
      let t0 = 0, t1 = 1; const dx = Q[0] - P[0], dz = Q[1] - P[1]; for (const [e, f] of [[-dx, P[0] - x0], [dx, x1 - P[0]], [-dz, P[1] - z0], [dz, z1 - P[1]]]) { if (e === 0) { if (f < 0) t1 = -1; } else if (e < 0) t0 = Math.max(t0, f / e); else t1 = Math.min(t1, f / e); } if (t0 <= t1) return true; }
    if (odd) return true; }
  return false;
}
const BLADES = 62;   // m from the camera: js/shaders/ground.js draws blades of grass to 60 m
export function build(ctx) {
  const F = ctx.site.field; if (SITE.ground !== 'new' || !F) return { items: [] };
  // which variant of the shader a chunk needs: a tile of the field or the land around, water within 15 m of it, pavement or none (js/shaders/ground.js LAND_VARIANTS); blades of grass
  // only near the camera. All pavement lies in the field (tools/world/test_ground.mjs)
  const wet = [...nearPolys(), ...farPolys()], paved = [...PAVEMENT.airside, ...PAVEMENT.closed, ...PAVEMENT.old_ramp], kinds = {}, ground = [];
  const W = ctx.world, item = (c, field) => { const w = reaches(wet, c.bbox, 15), p = field && reaches(paved, c.bbox, 3), near = !field ? 'land' : w ? 'ground' : 'groundD', far = !field ? (w ? 'landF' : 'landG') : w ? 'groundF' : p ? 'groundDF' : 'groundG'; kinds[far] = (kinds[far] || 0) + 1;
    const it = { mesh: new Mesh({ pos: c.pos, nrm: c.nrm, idx: c.idx }), prog: near, uniforms: W.groundU, bbox: c.bbox, castShadow: false, near, far }; ground.push(it); return it; };
  const frame = (t, { cam }) => { if (cam) for (const it of ground) { const b = it.bbox, d = Math.max(b[0] - cam[0], cam[0] - b[3], b[1] - cam[1], cam[1] - b[4], b[2] - cam[2], cam[2] - b[5]); it.prog = d < BLADES ? it.near : it.far; } };
  const items = [...fieldTiles(F), strip(fieldRim(F), 1.5, F.normal)].map(c => item(c, true)), stats = { field: { tiles: items.length - 1, tris: 2 * (F.nx - 1) * (F.nz - 1) }, land: null, kinds };
  const ready = W.first('hills', (function* () {
    const { HILLS } = yield import('../../data/ground/hills.js');
    const t = performance.now(), H = yield* hillsJob({ field: F, HILLS }); for (const c of H.chunks) { W.items.push(item(c, false)); yield; }
    ctx.site.hills = H.at; stats.land = { tris: H.tris, chunks: H.chunks.length, ms: Math.round(performance.now() - t) };
  })());
  return { items, stats, ready, frame, inventory: [{ element: 'ground heights', count: F.nx * F.nz, obs: Math.round(F.nx * F.nz * 0.93), inf: Math.round(F.nx * F.nz * 0.07), src: 'USGS 3DEP CA_AlamedaCo_2_2021, flown August 2019; land around: USGS 1/3 arc-second', note: 'inf: under buildings, aircraft and trees, and the edge of the window' }] };
}
export const ABOUT = [
  { what: 'Heights of the ground', src: 'obs', text: 'Laser survey of the U.S. Geological Survey, flown in August 2019, checked against ten runway points of the FAA (2 to 12 cm).' },
  { what: 'Hills', src: 'mixed', text: 'Public height data of the USGS to 40 km. Their colour comes from the photograph to 12 km; beyond that it is worked out from height and slope.' },
];
