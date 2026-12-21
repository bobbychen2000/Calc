// What the environment probe sees below and at the horizon (image-based light, js/three/sky.js envColor): the terrain that is
// loaded, ray-marched from the probe point, instead of a uniform ground fading in from a bright horizon. Before, every
// direction 0-20 deg below the horizon showed the bright horizon sky, so paint seen at a grazing angle mirrored a white band where the
// real aircraft mirrors dark ground, hills and bay (777 fin from behind, docs/research/environment_impl.md §9).
// Pure ES module: horizonTable(height, ...) needs only a function height(x, z) (m, world axes), so it follows whichever
// terrain is loaded (js/world/terrain.js Terrain.height today).
//
// ALBEDO: mean surface reflectance (linear sRGB from the red / green / blue bands) of 8 cloud-free Landsat 8/9 scenes,
// 23 Oct - 22 Nov 2022-2024 (USGS Collection 2 Level 2, public domain; tools/env/measure_albedo.py, measured, M).
// The airfield bake's own mean, used before, is (0.308, 0.282, 0.221): 2.3 x too bright and too warm for the light it
// throws back (the airfield is mostly dark asphalt, tar-sealed joints and dry grass at 30 m scale).
export const ALBEDO = { airfield: [0.132, 0.122, 0.091], city: [0.100, 0.090, 0.058], hills: [0.052, 0.049, 0.033], bay: [0.028, 0.048, 0.026] };
export const TAB_W = 96, TAB_H = 48, EL0 = -30, EL1 = 9;     // azimuth x elevation (deg); below EL0 the ground is the airfield (I)
const HILL_M = 60;                                            // land higher than this counts as hills (dark scrub and trees), lower as city (I)
const R_EFF = 6371e3 * 7 / 6;                                 // Earth radius with standard refraction
const DEG = Math.PI / 180;
/** Table for the probe at `eye` [x, y, z]: Float32Array (TAB_W x TAB_H x 4), column = azimuth (0 = north, clockwise),
 *  row = elevation EL0..EL1. RGBA = (hit 0/1, water fraction, exp(-distance / 40 km), hill fraction 0..1; airfield < 0). */
export function horizonTable(height, eye, { water = 0.3, airfield = null, rMax = 60000, sub = 3 } = {}) {
  const D = []; for (let d = 60; d < rMax; d *= 1.05) D.push(d); D.push(rMax);
  const t = new Float32Array(TAB_W * TAB_H * 4), step = (EL1 - EL0) / TAB_H;
  for (let i = 0; i < TAB_W; i++) for (let s = 0; s < sub; s++) {
    const az = (i + (s + 0.5) / sub) / TAB_W * 2 * Math.PI, sx = Math.sin(az), sz = -Math.cos(az); let j = 0;
    for (const d of D) {
      const x = eye[0] + sx * d, z = eye[2] + sz * d, h = height(x, z), wet = h < water;
      const top = Math.atan2(Math.max(h, 0) - d * d / (2 * R_EFF) - eye[1], d) / DEG;
      while (j < TAB_H && EL0 + (j + 0.5) * step <= top) { const o = (j * TAB_W + i) * 4;   // the first ground on the way up covers this elevation
        const apt = !wet && airfield && airfield(x, z); t[o] += 1 / sub; t[o + 1] += (wet ? 1 : 0) / sub; t[o + 2] += Math.exp(-d / 40000) / sub; t[o + 3] += (wet ? 0 : apt ? -1 : Math.min(1, Math.max(0, (h - HILL_M / 2) / HILL_M))) / sub; j++; }
      if (j >= TAB_H) break;
    }
  }
  return t;
}
/** Highest terrain elevation (deg) per azimuth column (for tests and QA). */
export function skyline(t) { const out = []; for (let i = 0; i < TAB_W; i++) { let e = EL0; for (let j = 0; j < TAB_H; j++) if (t[(j * TAB_W + i) * 4] > 0.5) e = EL0 + (j + 1) * (EL1 - EL0) / TAB_H; out.push(+e.toFixed(1)); } return out; }
