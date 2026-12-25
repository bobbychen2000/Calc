// Asphalt between two pieces of the mapped pavement that the map leaves out and USDA NAIP 2024 shows (js/live/pave_gaps.js, generated; round 7, Q8).
//   GAP_POLYS          [[outer ring, holes ...], ...] in world metres; painted as pavement by js/live/airport.js
//   gapAt(x, z) -> bool   inside one of them
//   drawnGrass(site)(x, z) -> bool   the scene draws no pavement there (site.surface 'grass' and no gap) - also used by tools/traffic
// With the measured pavement (phase 4, js/world/site_model.js) there are no such gaps: the list is empty, the engine's harness still imports it.
import { PAVE_GAPS } from './pave_gaps.js';
import { SITE } from '../world/site_model.js';
export const GAP_POLYS = SITE.pavement === 'new' ? [] : PAVE_GAPS.polys;
const C = 32, CELL = new Map();
GAP_POLYS.forEach((P, k) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P[0]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) { const q = i + ',' + j; if (!CELL.has(q)) CELL.set(q, []); CELL.get(q).push(k); } });
export function gapAt(x, z) {
  const L = CELL.get(Math.floor(x / C) + ',' + Math.floor(z / C)); if (!L) return false;
  for (const k of L) { let c = false; for (const r of GAP_POLYS[k]) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } if (c) return true; }
  return false;
}
export const drawnGrass = (site) => (x, z) => site.surface(x, z) === 'grass' && !gapAt(x, z);
