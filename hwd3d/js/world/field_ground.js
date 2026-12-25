// The measured ground of the field (phase 4, W1; docs/phase4_design.md 4.1). Node-pure: no DOM, no WebGL.
// One height for everybody: the engine asks y(x, z), the picture draws the same triangles (js/world/terrain.js), paint is laid on them with drape().
//
//   buildField({ paved }) -> { nx, nz, x0, z0, step, a (Float32Array, node heights), y(x, z), inside(x, z), drape(points, tol), normal(x, z) }
//
// The nodes are the laser survey's 4 m grid (data/ground/field.js), on the runways and 8 m beside them the smooth surveyed profile (along and across), on other
// pavement lightly smoothed [inf] so that a rolling body does not nod: the slope changes by at most 1.5 % from cell to cell where the grid had more than that.
// Triangle rule: the diagonal of a cell runs from node (i, j) to node (i + 1, j + 1).
import { FIELD } from '../../data/ground/field.js';
import { decodeGrid } from './grid_codec.js';
import { rwyAxis, RWY_DATA, FT } from '../geo.js';

export const RWY_BLEND = 8, KINK = 0.06;   // m beside a runway; m: 1.5 % of a 4 m cell
const lerp = (a, b, t) => a + (b - a) * t, sm = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// the surveyed runway surfaces: at(x, z) -> { y, d } with d = m outside the runway rectangle (0 inside)
export function runwaySurfaces() {
  return FIELD.runways.map(r => {
    const A = rwyAxis(r.from), n = r.along.length, m = r.across.length, hw = RWY_DATA[r.id].widthFt * FT / 2, at1 = (arr, v) => { let i = 0; while (i < arr.length - 2 && v > arr[i + 1]) i++; return [i, Math.min(1, Math.max(0, (v - arr[i]) / (arr[i + 1] - arr[i])))]; };
    return { id: r.id, A, hw, L: A.length, at(x, z) {
      const px = x - A.origin[0], pz = z - A.origin[1], al = px * A.dir[0] + pz * A.dir[1], ac = px * A.right[0] + pz * A.right[1], d = Math.hypot(Math.max(0, -al, al - A.length), Math.max(0, Math.abs(ac) - hw)); if (d > 40) return { y: 0, d };
      const i = Math.min(n - 2, Math.max(0, Math.floor(al / 10))), u = Math.min(1, Math.max(0, (al - r.along[i]) / (r.along[i + 1] - r.along[i]))), [k, v] = at1(r.across, Math.max(r.across[0], Math.min(r.across[m - 1], ac)));
      return { y: lerp(lerp(r.y[i][k], r.y[i][k + 1], v), lerp(r.y[i + 1][k], r.y[i + 1][k + 1], v), u), d }; } };
  });
}

export function buildField({ paved = null } = {}) {
  const g = FIELD.grid, { nx, nz, x0, z0, step } = g, Z = decodeGrid(g.z, nx, nz), a = new Float32Array(nx * nz), kind = new Uint8Array(nx * nz), R = runwaySurfaces();
  for (let k = 0; k < a.length; k++) a[k] = Z[k] * g.unit;
  const P = (k) => [x0 + (k % nx) * step, z0 + Math.floor(k / nx) * step];
  if (paved) for (let k = 0; k < a.length; k++) { const [x, z] = P(k); if (paved(x, z)) kind[k] = 1; }
  // other pavement: nodes where the slope bends by more than KINK between two paved neighbours give way, in small steps
  const near = [[1, 0], [0, 1], [1, 1], [1, -1]];
  for (let it = 0; it < 24; it++) { let moved = 0;
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; if (!kind[k]) continue; let s = 0, n = 0;
      for (const [di, dj] of near) { const p = k + di + dj * nx, q = k - di - dj * nx; if (!kind[p] || !kind[q]) continue; const lim = KINK * (di && dj ? 1.414 : 1), b = (a[p] + a[q]) / 2 - a[k], over = Math.abs(2 * b) - lim; if (over > 0) { s += Math.sign(b) * over / 2; n++; } }
      if (n) { a[k] += 0.6 * s / n; moved++; } }
    if (!moved) break; }
  // the runways on top of everything
  for (let k = 0; k < a.length; k++) { const [x, z] = P(k); let h = a[k]; for (const r of R) { const q = r.at(x, z); if (q.d < RWY_BLEND) { h = lerp(q.y, h, sm(q.d / RWY_BLEND)); if (q.d === 0) kind[k] = 2; } } a[k] = h; }
  const x1 = x0 + (nx - 1) * step, z1 = z0 + (nz - 1) * step;
  const y = (x, z) => { const u = Math.min(nx - 1.000001, Math.max(0, (x - x0) / step)), v = Math.min(nz - 1.000001, Math.max(0, (z - z0) / step)), i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, k = j * nx + i, A = a[k], B = a[k + 1], C = a[k + nx], D = a[k + nx + 1];
    return f >= h ? A + (B - A) * f + (D - B) * h : A + (C - A) * h + (D - C) * f; };
  const inside = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  const normal = (x, z) => { const u = Math.min(nx - 1.000001, Math.max(0, (x - x0) / step)), v = Math.min(nz - 1.000001, Math.max(0, (z - z0) / step)), i = Math.floor(u), j = Math.floor(v), k = j * nx + i, A = a[k], B = a[k + 1], C = a[k + nx], D = a[k + nx + 1], up = u - i >= v - j, gx = (up ? B - A : D - C) / step, gz = (up ? D - B : C - A) / step, l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; };
  // a line laid on the triangles: cut where it crosses an edge of the mesh, then thinned again where the ground is straight to within tol
  function drape(pts, tol = 0.004) {
    if (pts.length < 2) return pts.map(p => [p[0], p[1]]); const out = [[pts[0][0], pts[0][1]]];
    for (let n = 1; n < pts.length; n++) {
      const p = pts[n - 1], q = pts[n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 1e-9) continue; const T = [], cut = (c0, dc) => { if (Math.abs(dc) < 1e-9) return; const lo = Math.min(c0, c0 + dc), hi = Math.max(c0, c0 + dc); for (let m = Math.ceil(lo); m <= hi; m++) { const t = (m - c0) / dc; if (t > 1e-6 && t < 1 - 1e-6) T.push(t); } };
      if (inside(p[0], p[1]) || inside(q[0], q[1])) { const u = (p[0] - x0) / step, v = (p[1] - z0) / step; cut(u, dx / step); cut(v, dz / step); cut(u - v, (dx - dz) / step); T.sort((s, t) => s - t); }
      const C = [[p[0], p[1], y(p[0], p[1]), 0]]; for (const t of T) { const x = p[0] + dx * t, z = p[1] + dz * t; if ((t - C[C.length - 1][3]) * L > 0.02) C.push([x, z, y(x, z), t]); } C.push([q[0], q[1], y(q[0], q[1]), 1]);
      const keep = (i, j) => { let w = tol, m = -1; for (let k = i + 1; k < j; k++) { const e = Math.abs(C[k][2] - lerp(C[i][2], C[j][2], (C[k][3] - C[i][3]) / (C[j][3] - C[i][3]))); if (e > w) { w = e; m = k; } } if (m > 0) { keep(i, m); keep(m, j); } else out.push([C[j][0], C[j][1]]); };
      keep(0, C.length - 1);
    }
    return out;
  }
  return { nx, nz, x0, z0, x1, z1, step, a, kind, y, inside, normal, drape, runways: R };
}
