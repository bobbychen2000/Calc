// The town around the airport (phase 4, builder W2; docs/phase4_design.md 5.5, F-088): 21,800 houses and halls on their real outlines, with measured heights and
// roof colours, and trees where the laser and the photograph found them, out to 4 km. Data and sources: data/buildings/town.js (made by
// tools/buildings/make_town.py). Unpacked and built after the first picture in short slices (ctx.world.later); nothing waits for it.
// The houses of the source end at 4 km, or at the edge of the laser survey: over the last 900 m they become fewer (THIN), so that the town goes over into the photograph and does not end in a line.
// Houses stand on site.terrainY, the drawn ground. They cast no shadow: the photograph has it. Near the camera a tree gets a finer crown.
import { gl, Mesh } from '../gl.js';
import { TOWN } from '../../data/buildings/town.js';
import { TOWN_VS, TOWN_FS, TREE_VS, TREE_FS } from '../shaders/town.js';
import { earcut } from './earcut.js';
import { inset, area2 } from './building_kit.js';

// wall colours of the houses (linear) [inf]: light stucco and painted boards, as usual in the East Bay
export const WALLS = [[0.56, 0.52, 0.45], [0.62, 0.60, 0.55], [0.46, 0.41, 0.34], [0.50, 0.48, 0.45], [0.40, 0.42, 0.42], [0.60, 0.55, 0.44], [0.36, 0.31, 0.26], [0.52, 0.45, 0.38]];
export const THIN = { r: 4000, z: 3487, over: 900 };   // m from the middle of the airport where the source ends, in all directions and to north and south; width of the thinning [inf]
/** is this house (or tree) of the source drawn? one in ten at the very edge, all of them from 900 m inside on; the same ones every time */
export const stays = (x, z) => { const d = Math.min(THIN.r - Math.hypot(x, z), THIN.z - Math.abs(z)) / THIN.over; if (d >= 1) return true; const h = Math.sin(Math.round(x * 4) * 12.9898 + Math.round(z * 4) * 78.233) * 43758.5453; return h - Math.floor(h) < 0.1 + 0.9 * Math.max(0, d); };
export const NEAR_TREE = [260, 360], FAR_TREE = 1200;   // metres: the fine crown fades in; from the middle of the airport: a crown of 8 triangles, not 20

/** the bit stream of tools/buildings/make_town.py, chunk by chunk: { x, z, houses: [{ ring, lo, up, form, d, roof }], trees: [{ x, z, h, r, tint }] } */
export function* readTown(T = TOWN) {
  const s = typeof atob === 'function' ? atob(T.data) : Buffer.from(T.data, 'base64').toString('latin1'); let p = 0, bit = 0;
  const one = () => { const b = (s.charCodeAt(p) >> (7 - bit)) & 1; if (++bit === 8) { bit = 0; p++; } return b; }, get = (n) => { let v = 0; for (let i = 0; i < n; i++) v = v << 1 | one(); return v; };
  const rice = (k) => { let q = 0; while (q < 20 && one()) q++; if (q === 20) return get(18); return (q << k) | get(k); }, sr = (k) => { const u = rice(k); return u & 1 ? -((u + 1) >> 1) : u >> 1; };
  const Q = T.step, CH = T.chunk, D = Math.PI / 180;
  for (let n = get(12); n > 0; n--) {
    const ix = get(6) - 16, iz = get(6) - 16, nh = get(12), nt = get(12), ox = ix * CH, oz = iz * CH, houses = [], trees = []; let lx = 1000, lz = 1000, la = 0;
    for (let i = 0; i < nh; i++) {
      lx += sr(6); lz += sr(6); const kind = rice(0), ring = [[ox + lx * Q, oz + lz * Q]]; let ux = 1, uz = 0;
      if (kind < 2) { la = ((la + sr(3)) % 180 + 180) % 180; ux = Math.cos(la / 2 * D); uz = Math.sin(la / 2 * D); }
      if (kind === 0) { const a = rice(5) * Q, b = rice(5) * Q, [x, z] = ring[0]; ring.push([x + ux * a, z + uz * a], [x + ux * a - uz * b, z + uz * a + ux * b], [x - uz * b, z + ux * b]); }
      else if (kind === 1) { const m = 2 * (rice(1) + 3); let dx = ux, dz = uz, [x, z] = ring[0]; for (let j = 0; j < m - 2; j++) { if (j) { const t = one(); [dx, dz] = t ? [-dz, dx] : [dz, -dx]; } const l = rice(4) * Q; x += dx * l; z += dz * l; ring.push([x, z]); }
        // the last corner closes the outline at right angles
        const a = ring[ring.length - 1], b = ring[0], t = one2(ring), k = (b[0] - a[0]) * t[0] + (b[1] - a[1]) * t[1]; ring.push([a[0] + t[0] * k, a[1] + t[1] * k]); }
      else { const m = rice(2) + 3; let x = lx, z = lz; for (let j = 1; j < m; j++) { x += sr(5); z += sr(5); ring.push([ox + x * Q, oz + z * Q]); } }
      const h = { ring, form: get(2) }, form = h.form; houses.push(h); h.lo = (get(1) ? rice(4) + 48 : sr(2) + 27) / 10; h.up = h.lo + (form ? rice(3) / 10 : 0); h.d = form === 3 ? T.dstep[get(4)] : 0; h.roof = get(6);
    }
    lx = lz = 0; for (let i = 0; i < nt; i++) { lx += sr(5); lz += sr(5); trees.push({ x: ox + lx / 2 + 0.25, z: oz + lz / 2 + 0.25, h: (rice(3) + 6) / 2, r: get(3) + 1, tint: get(3) }); }
    yield { ix, iz, x: ox, z: oz, houses, trees };
  }
}
const one2 = (r) => { const a = r[r.length - 2], b = r[r.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };   // direction at right angles to the last side

/** corners and triangles of one house appended to flat arrays; g(x, z) = ground */
export function putHouse(H, g, V, T, I, code) {
  const r = H.ring, n = r.length, base = V.length / 3, c = [0, 0]; for (const p of r) { c[0] += p[0] / n; c[1] += p[1] / n; } const y = g(c[0], c[1]); let low = 0; for (const p of r) low = Math.min(low, g(p[0], p[1]) - y);
  // every corner carries the direction of the wall that ends in it, in steps of half a degree: the last corner of a triangle hands it to the shader
  const dir = r.map((p, i) => { const a = r[(i + n - 1) % n]; return ((Math.round(Math.atan2(p[1] - a[1], p[0] - a[0]) * 360 / Math.PI) % 360) + 360) % 360; }), add = (p, h, d = 0) => { V.push(p[0], y + h, p[1]); T.push(code + 8192 * d, h); return V.length / 3 - 1; };
  r.forEach((p, i) => add(p, low - 0.5, dir[i])); r.forEach((p, i) => add(p, H.lo, dir[i]));
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = base + i, b = base + j; I.push(a, a + n, b + n, a, b + n, b); }
  const t0 = base + n;
  if (H.form === 1 || H.form === 2) {   // ridge along the longer side
    const l0 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), l1 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]), k = l0 >= l1 ? 0 : 1, q = (i) => r[(i + k) % 4], m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], A = m(q(3), q(0)), B = m(q(1), q(2)), L = Math.max(l0, l1), w = H.form === 2 ? Math.min(l0, l1) / 2 : 0, u = [(B[0] - A[0]) / L * w, (B[1] - A[1]) / L * w];
    const R0 = add([A[0] + u[0], A[1] + u[1]], H.up), R1 = add([B[0] - u[0], B[1] - u[1]], H.up), t = (i) => t0 + (i + k) % 4; I.push(t(0), R0, R1, t(0), R1, t(1), t(2), R1, R0, t(2), R0, t(3), t(1), R1, t(2), t(3), R0, t(0)); return;
  }
  let top = t0, ring = r; if (H.form === 3) { ring = inset(r, H.d); top = V.length / 3; for (const p of ring) add(p, H.up); for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(t0 + i, top + i, top + j, t0 + i, top + j, t0 + j); } }
  if (n === 4) { I.push(top, top + 2, top + 1, top, top + 3, top + 2); return; }
  const f = []; for (const p of ring) f.push(p[0], p[1]); const e = earcut(f); for (let i = 0; i < e.length; i += 3) { const [a, b, d] = [e[i], e[i + 1], e[i + 2]], s = (f[b * 2] - f[a * 2]) * (f[d * 2 + 1] - f[a * 2 + 1]) - (f[b * 2 + 1] - f[a * 2 + 1]) * (f[d * 2] - f[a * 2]); s > 0 ? I.push(top + a, top + d, top + b) : I.push(top + a, top + b, top + d); }
}

/** crown of a tree: hulls of 20 triangles (8 with small = true) round one lump of leaves or eleven, the near one with a trunk; the shader finds the leaves in them */
export function crown(near, small = false) {
  const t = (1 + Math.sqrt(5)) / 2, ico = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(p => p.map(v => v * 1.26 / Math.hypot(1, t))), icoF = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  const oct = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]].map(p => p.map(v => v * 1.55)), octF = [0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 1, 4, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 1], H = small ? oct : ico, F = small ? octF : icoF, pos = [], nrm = [], uv = [], idx = [];
  const lumps = near ? [[0, -0.08, 0, 0.62], ...[0, 1, 2, 3, 4].map(i => { const a = i / 5 * 2 * Math.PI, e = 0.55 + 0.06 * (i % 2); return [Math.cos(a) * e, -0.26 + 0.17 * (i % 3), Math.sin(a) * e, 0.43 - 0.03 * (i % 2)]; }), ...[0, 1, 2, 3].map(i => { const a = (i + 0.4) / 4 * 2 * Math.PI, e = 0.36 + 0.05 * (i % 2); return [Math.cos(a) * e, 0.36 + 0.10 * (i % 3), Math.sin(a) * e, 0.38]; }), [0.05, 0.64, -0.04, 0.33]] : [[0, 0, 0, 1]];
  for (const [x, y, z, r] of lumps) { const i0 = pos.length / 3; for (const p of H) { pos.push(...p); nrm.push(x, y, z); uv.push(r, 0); } for (const i of F) idx.push(i0 + i); }
  if (near) { const i0 = pos.length / 3, k = 7; for (const y of [0, 1]) for (let i = 0; i < k; i++) { const a = i / k * 2 * Math.PI; pos.push(Math.cos(a), y, Math.sin(a)); nrm.push(0, 0, 0); uv.push(1, 1); } for (let i = 0; i < k; i++) { const j = (i + 1) % k; idx.push(i0 + i, i0 + k + i, i0 + k + j, i0 + i, i0 + k + j, i0 + j); } }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), idx: new Uint32Array(idx) };
}

/** the edge of a crown is cut in the shader: its alpha says how many samples of a pixel it covers */
class Leaves extends Mesh { draw() { gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); super.draw(); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); } }

export function build(ctx) {
  const { R, site, world } = ctx, stats = { houses: 0, trees: 0, tris: 0, tiles: 0 }, items = [], near = { all: [], mesh: null, item: null, at: null }; R.addProgram('town', TOWN_VS, TOWN_FS); R.addProgram('tree', TREE_VS, TREE_FS);
  const uH = { uRoof: TOWN.roofs.flat(), uWall: WALLS.flat() }, uT = { uLeaf: TOWN.leaves.flat(), uNearTree: NEAR_TREE }, TILE = 2000;
  function* make() {
    const g = site.terrainY, tiles = new Map(), tile = (x, z) => { const i = Math.floor(x / TILE), j = Math.floor(z / TILE), k = i + ',' + j; if (!tiles.has(k)) tiles.set(k, { V: [], T: [], I: [], trees: [], far: [] }); return tiles.get(k); }; let own = 0, t0 = performance.now();
    for (const c of readTown()) {
      const A = tile(c.x + 250, c.z + 250);
      for (const h of c.houses) { own++; if (!stays(h.ring[0][0], h.ring[0][1])) continue; stats.houses++; putHouse(h, g, A.V, A.T, A.I, h.roof + 64 * (((own * 2654435761) >>> 7) & 7) + (area2(h.ring) > 700 || h.up > 7.5 && area2(h.ring) > 350 ? 512 : 0) + 1024 * Math.max(1, Math.min(7, Math.floor((h.lo + 0.35) / 2.9)))); if (performance.now() - t0 > 6) { yield; t0 = performance.now(); } }
      for (const t of c.trees) { own++; if (!stays(t.x, t.z)) continue; stats.trees++; const q = [t.x, g(t.x, t.z), t.z, t.h, t.r, t.tint, own % 997, 0]; const far = Math.hypot(t.x, t.z) > FAR_TREE; (far ? A.far : A.trees).push(...q); near.all.push(q); } yield; t0 = performance.now();
    }
    const box = (V, n, pad = 0) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < V.length; i += n) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], V[i + k]); b[k + 3] = Math.max(b[k + 3], V[i + k]); } return pad ? [b[0] - pad, b[1] - 2, b[2] - pad, b[3] + pad, b[4] + 38, b[5] + pad] : b; }, ball = crown(false), ball8 = crown(false, true);
    for (const A of tiles.values()) {
      if (A.I.length) { const m = new Mesh({ pos: new Float32Array(A.V), uv: new Float32Array(A.T), idx: new Uint32Array(A.I) }); items.push({ mesh: m, prog: 'town', bbox: box(A.V, 3), castShadow: false, uniforms: uH }); stats.tris += A.I.length / 3; stats.tiles++; yield; }
      for (const [L, M] of [[A.trees, ball], [A.far, ball8]]) if (L.length) { const m = new Leaves(M); m.setInstances(new Float32Array(L), L.length / 8, 2); items.push({ mesh: m, prog: 'tree', bbox: box(L, 8, 9), castShadow: false, uniforms: uT }); stats.tris += L.length / 8 * M.idx.length / 3; yield; }
      A.V = A.T = A.I = A.trees = A.far = null;
    }
    near.mesh = new Leaves(crown(true)); near.item = { mesh: near.mesh, prog: 'tree', bbox: null, castShadow: false, uniforms: uT }; stats.tris = Math.round(stats.tris); stats.ready = true;
  }
  const guard = function* () { try { yield* make(); } catch (e) { console.error('town:', e); stats.error = String(e && e.message || e); } }; if (world.later) world.later('town', guard()); else { const it = guard(); while (!it.next().done); }
  return { stats, items(p) {
    if (!near.item || !p) return items; const n = near.at; if (!n || Math.hypot(p[0] - n[0], p[2] - n[1]) > 8) { const L = [], d = NEAR_TREE[1] + 10; for (const q of near.all) if (Math.abs(q[0] - p[0]) < d && Math.abs(q[2] - p[2]) < d && Math.hypot(q[0] - p[0], q[2] - p[2]) < d) { L.push(...q); L[L.length - 1] = 1; } near.at = [p[0], p[2]]; near.n = L.length / 8; near.mesh.setInstances(new Float32Array(L.length ? L : 8), near.n, 2); }
    return near.n && p[1] - site.groundY(p[0], p[2]) < NEAR_TREE[1] ? [...items, near.item] : items; },
    inventory: [{ element: 'houses and halls outside the fence', count: TOWN.stats.houses, obs: TOWN.stats.height_obs, inf: TOWN.stats.height_inf, src: 'obs', note: 'outlines OpenStreetMap (ODbL), heights and roof shapes USGS laser survey 2019, roof colours NAIP; inf = height by size of the outline; walls and windows inf; over the last 900 m before the edge of the source a growing share is left to the photograph' },
      { element: 'trees', count: TOWN.stats.trees, obs: TOWN.stats.trees, inf: 0, src: 'obs', note: 'place, height and rough width: laser survey 2019 where NAIP is green; the shape is inferred' }] };
}
export const ABOUT = [
  { what: 'The town', src: 'mixed', text: 'Houses and halls out to 4 km stand on the outlines of OpenStreetMap. Their heights and roof shapes come from the laser survey, their roof colours from the aerial photograph. Walls and windows are assumed. Toward the edge they become fewer, and the photograph takes over.' },
  { what: 'Trees', src: 'mixed', text: 'A tree stands where the laser survey of 2019 and the photograph both show one, with its measured height. Its shape is assumed. Cars are only in the photograph.' },
];
