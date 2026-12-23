// Two repairs of the nose of the imported 777-300ER when a model is loaded, on every tier, before js/aircraft/flightdeck.js gives it a new one on the high ones. A file of its own, because phones load
// nothing else of the flight deck. Pure (docs/phase4/flightdeck.md). Axes and units of the model: x forward (nose 0), y up, z starboard; the numbers of the lift in metres of the aircraft.
//   lining   a dark shell of 213 triangles stands out through the skin round the windows (white and grey splinters): shrunk to nothing
//   lift     the model's radome hangs: crown 4 to 6 cm too low, keel 4 to 15 cm too low, 7 % too wide. Measured on four photographs of 777s with solved cameras (joint of the radome, outlines from the side and
//            from above, lightning strips; 81 lines of sight, rms 7.3 cm before, 2.8 cm with the new nose on it): js/aircraft/flightdeck_table.js skin is the same shape
const LIFT = { s: 0.99316, up: [[0, 0.25, 0.6, 1.0, 1.7], [0, 0.015, 0.05, 0.043, 0]], low: [[0, 0.25, 0.6, 1.0, 1.4, 1.9, 2.65], [0.02, 0.046, 0.065, 0.087, 0.118, 0.070, 0]], wide: [[0, 0.25, 0.6, 1.0, 1.4, 1.9, 2.65], [0, -0.029, -0.068, -0.07, -0.035, -0.004, 0]] };
/** a smooth curve through the points, flat at both ends -> [value, slope] */
function curve([X, Y], x) {
  const n = X.length - 1; if (x >= X[n]) return [Y[n], 0]; let i = 0; while (x > X[i + 1]) i++; const m = (k) => (k < 1 || k >= n ? 0 : (Y[k + 1] - Y[k - 1]) / (X[k + 1] - X[k - 1])), h = X[i + 1] - X[i], t = (x - X[i]) / h, a = Y[i], b = Y[i + 1], c = m(i) * h, d = m(i + 1) * h;
  return [a + t * (c + t * (3 * (b - a) - 2 * c - d + t * (2 * (a - b) + c + d))), (c + t * (2 * (3 * (b - a) - 2 * c - d) + 3 * t * (2 * (a - b) + c + d))) / h];
}
/** moves the corners ahead of 2.65 m (there the bay of the nose gear begins, which follows the file's keel); the normals turn with the surface. s: metres of the aircraft per unit of the model */
export function liftNose(pos, nrm, s = LIFT.s) {
  let n = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const x = Math.max(0, -pos[i] * s); if (x >= 2.65) continue; const y = pos[i + 1] * s, u = curve(LIFT.up, x), l = curve(LIFT.low, x), w = curve(LIFT.wide, x), q = Math.min(1, Math.max(0, y + 1.1)), k = q * q * (3 - 2 * q), dk = 6 * q * (1 - q), z = pos[i + 2];
    // y' = y + f(x, y), z' = z g(x): the normal goes with the inverse transpose
    const f = l[0] + (u[0] - l[0]) * k, fx = -(l[1] + (u[1] - l[1]) * k), fy = (u[0] - l[0]) * dk, g = 1 + w[0], gx = -w[1], a = nrm[i + 1] / (1 + fy), b = nrm[i + 2] / g, c = nrm[i] - fx * a - z * s * gx * b, r = Math.hypot(a, b, c) || 1;
    pos[i + 1] = (y + f) / s; pos[i + 2] = z * g; nrm[i] = c / r; nrm[i + 1] = a / r; nrm[i + 2] = b / r; n++;
  }
  return n;
}
/** M: { key, pos, nrm, zone, idx, head }: dark triangles without a texture in the paint zone of the nose, all of them ahead of the first door and above the belly */
export function tidyNose({ key, pos, nrm, zone, idx, head }) {
  if (key !== 'b77w') return 0;   // (on the 777-200ER's file the same material is the wipers)
  let n = 0;
  for (const d of head.draws) { const m = head.mats[d.mat]; if (m.kind !== 'dark' || m.tex >= 0) continue; for (let i = d.first; i < d.first + d.count; i += 3) { if (zone[idx[i]] !== 0 || [0, 1, 2].some(k => pos[idx[i + k] * 3] < -6.6 || pos[idx[i + k] * 3 + 1] < -1.5)) continue; idx[i + 1] = idx[i + 2] = idx[i]; n++; } }
  liftNose(pos, nrm); return n;
}
