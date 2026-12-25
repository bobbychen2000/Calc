// The Bay, ponds and lakes (phase 4, W1; docs/phase4_design.md 4.5). Water is a matter of the ground, not a sheet over it: the nodes of the land inside a water body lie at
// the level of that body, and js/shaders/ground.js shades the ground as water where the signed distance to the shore says so. So there is no second surface that could
// flicker against the first, no gap at the shore, and the shore line is as sharp as the polygons of data/ground/water.js.
//
//   shoreField(polys, x0, z0, n, px, reach)   generator -> Uint8Array n x n: 128 at the shore, > 128 in the water, 127 steps = `reach` metres     (Node-pure)
//   levelNodes(grid, polys, y)                puts the nodes of a height grid that lie in the polygons to the level y                             (Node-pure)
//   build(ctx)                                textures and the uniforms uWatN, uWatF, uWaves, uWind of the ground shader; wind from the weather report every frame
import { WATER } from '../../data/ground/water.js';
import { SITE } from './site_model.js';
import { gl, texture } from '../gl.js';
import { makeSeaTexture } from './textures.js';

export const NEAR = { half: 12800, n: 2048, reach: 80 }, FAR = { half: 40000, n: 1024, reach: 400 };
const flat = (list) => list.flatMap(b => b.polys);

// even-odd fill of polygon rings into rows of cells: put(j, i0, i1)
function rows(poly, x0, z0, n, px, put) {
  let a = 1e9, b = -1e9; for (const p of poly[0]) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); }
  const xs = []; for (let j = Math.max(0, Math.ceil((a - z0) / px - 0.5)); j <= Math.min(n - 1, Math.floor((b - z0) / px - 0.5)); j++) {
    const z = z0 + (j + 0.5) * px; xs.length = 0;
    for (const r of poly) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const p = r[i], q = r[k]; if ((p[1] > z) !== (q[1] > z)) xs.push(p[0] + (z - p[1]) * (q[0] - p[0]) / (q[1] - p[1])); }
    xs.sort((p, q) => p - q); for (let m = 0; m + 1 < xs.length; m += 2) { const i0 = Math.max(0, Math.ceil((xs[m] - x0) / px - 0.5)), i1 = Math.min(n - 1, Math.floor((xs[m + 1] - x0) / px - 0.5)); if (i1 >= i0) put(j, i0, i1); }
  }
}
export function* shoreField(polys, x0, z0, n, px, reach) {
  const out = new Uint8Array(n * n), D = new Float32Array(n * n).fill(reach); let work = 0;
  const lim = Math.abs(x0) - px * 0.02;   // the straight cut at the edge of the data is no shore
  for (const p of polys) for (const r of p) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length]; if ((Math.abs(a[0]) > lim && Math.abs(b[0]) > lim && a[0] === b[0]) || (Math.abs(a[1]) > lim && Math.abs(b[1]) > lim && a[1] === b[1])) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1e-9, i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - x0) / px)), i1 = Math.min(n - 1, Math.ceil((Math.max(a[0], b[0]) + reach - x0) / px));
    for (let j = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach - z0) / px)), j1 = Math.min(n - 1, Math.ceil((Math.max(a[1], b[1]) + reach - z0) / px)); j <= j1; j++) { const z = z0 + (j + 0.5) * px - a[1];
      for (let k = i0; k <= i1; k++) { const x = x0 + (k + 0.5) * px - a[0], t = Math.min(1, Math.max(0, (x * dx + z * dz) / L2)), d = Math.hypot(x - dx * t, z - dz * t), q = j * n + k; if (d < D[q]) D[q] = d; } work += i1 - i0; }
    if (work > 40000) { work = 0; yield; }
  }
  for (let q = 0; q < D.length; q++) out[q] = Math.round(128 - D[q] / reach * 127);
  yield;
  for (const p of polys) rows(p, x0, z0, n, px, (j, a, b) => { for (let q = j * n + a; q <= j * n + b; q++) out[q] = Math.round(128 + D[q] / reach * 127); });
  return out;
}
// Z: heights (m) of an n x n grid with nodes at x0 + i step, z0 + j step
export function levelNodes({ Z, n, x0, z0, step }, polys, y) { let c = 0; for (const p of polys) rows(p, x0 - step / 2, z0 - step / 2, n, step, (j, a, b) => { for (let i = a; i <= b; i++) { Z[j * n + i] = y; c++; } }); return c; }
export const nearPolys = () => flat(WATER.near), farPolys = () => WATER.far;
export { WATER };

// ---------------------------------------------------------------- the picture
export function build(ctx) {
  if (SITE.ground !== 'new') return { items: [] };
  const U = ctx.world.groundU, one = texture(1, 1, { internal: gl.R8, format: gl.RED, data: new Uint8Array([0]) }); U.uWatN = one; U.uWatF = one; U.uWatP = [0, 1, 0, 1]; U.uWaves = makeSeaTexture(); U.uWind = [1, 0, 4, 0];
  const tex = (d, n) => { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); const t = texture(n, n, { internal: gl.R8, format: gl.RED, data: d, mips: true, aniso: true }); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); return t; };
  const ready = ctx.world.first('water', (function* () {
    const a = yield* shoreField(nearPolys(), -NEAR.half, -NEAR.half, NEAR.n, 2 * NEAR.half / NEAR.n, NEAR.reach); yield; const b = yield* shoreField(farPolys(), -FAR.half, -FAR.half, FAR.n, 2 * FAR.half / FAR.n, FAR.reach); yield;
    U.uWatN = tex(a, NEAR.n); yield; U.uWatF = tex(b, FAR.n); U.uWatP = [NEAR.half, NEAR.reach, FAR.half, FAR.reach];
  })());
  // the wind of the weather report: js/env/render_env.js keeps it in the renderer's environment (m/s, the way it blows to)
  const frame = () => { const w = ctx.R.env && ctx.R.env.wind; if (!w) return; const v = Math.hypot(w[0], w[1]); if (v > 0.05) U.uWind = [w[0] / v, w[1] / v, v, 0]; else U.uWind = [U.uWind[0], U.uWind[1], 0, 0]; };
  return { items: [], frame, ready, inventory: [{ element: 'water bodies', count: WATER.near.length, obs: WATER.near.length, inf: 0, src: 'USGS 3DEP, U.S. Census TIGER 2025, NOAA 9414688', note: 'the Bay at mean sea level, tide not followed [inf]' }] };
}
export const ABOUT = [
  { what: 'The Bay, ponds and lakes', src: 'mixed', text: 'Shore lines come from public height data of the USGS and the U.S. Census, water levels from the USGS and NOAA. The Bay stands at its mean level: the tide is not followed. Waves follow the reported wind.' },
];
