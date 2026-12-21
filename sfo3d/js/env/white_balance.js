// Camera white balance of the three.js renderer: a von Kries adaptation in the Bradford cone space, applied to the linear image
// before the tone curve (js/three/engine.js). Pure ES module; checked by tools/env/test_sky.mjs (A-WB).
//
// What a camera does: it is set (or its automatic mode settles) near the colour of the direct light, and keeps part of a
// warm light because full neutrality looks wrong at a low Sun. Here (all I, a look decision, documented in
// docs/research/environment_impl.md §9):
//   - the reference is the SUN's own colour at the ground (not the mix of sun and sky): its correlated colour temperature
//     in mired (1e6 / K; equal steps look about equal)
//   - WB_DEGREE = 0.4 of the way from the display white (D65, 154 mired) to the Sun, and never more than WB_MAX_MIRED = 40
//     mired: a white point of 5,150 K, what cameras call "daylight"; so at Sun 11 deg (beam ~4,100 K) the image is balanced
//     for ~5,250 K, sunlit white paint stays slightly warm and shade blue; by midday (beam ~5,300 K) the shift is ~14 mired and
//     a grey card is neutral within 2 %; at sunset the beam (< 3,000 K) keeps most of its orange
//   - no adaptation when no direct Sun lights the scene: it fades with the Sun between 1 deg above and 4 deg below the horizon
//     and with the share of the direct beam that clouds and fog let through (twilight, night and overcast as before)
//   - luminance of the reference colour is unchanged, so exposure and metering do not move
export const WB_DEGREE = 0.4, WB_MAX_MIRED = 40, WB_EL = [-4, 1], D65_MIRED = 153.8;
const BRADFORD = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]];   // Lam 1985 / ICC.1
const SRGB_XYZ = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
const mulV = (M, v) => M.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const mulM = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
function inverse(m) { const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2], t = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]].map(r => r.map(v => v / t)); }
const TO_LMS = mulM(BRADFORD, SRGB_XYZ), FROM_LMS = inverse(TO_LMS), LMS_WHITE = mulV(TO_LMS, [1, 1, 1]);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** Correlated colour temperature (K) of a linear-sRGB colour (McCamy 1992; good to ~2 % between 2,850 and 6,500 K). */
export function cct(rgb) { const [X, Y, Z] = mulV(SRGB_XYZ, rgb), s = X + Y + Z; if (!(s > 0)) return null; const n = (X / s - 0.3320) / (Y / s - 0.1858); return -449 * n ** 3 + 3525 * n * n - 6823.3 * n + 5520.33; }
/** Matrix (rows, linear sRGB -> linear sRGB) that moves the colour `white` the fraction `degree` of the way to the display
 *  white (von Kries gains to the power `degree`), keeping its luminance. */
export function adaptation(white, degree) {
  const Y = lum(white); if (!(Y > 0) || !(degree > 0)) return IDENTITY;
  const g = mulV(TO_LMS, white.map(v => v / Y)).map((v, k) => Math.pow(LMS_WHITE[k] / Math.max(v, 1e-4), degree));
  const M = mulM(FROM_LMS, TO_LMS.map((r, k) => r.map(v => v * g[k]))); const s = lum(mulV(M, white)) / Y; return M.map(r => r.map(v => v / s));
}
/** White balance of a scene: sun = colour of the direct beam at the ground (linear sRGB), el = its elevation (deg), direct =
 *  share of the beam that reaches the ground (0..1). `mode`: null = the rule above, a number = that fixed degree (0 = off). */
export function whiteBalance(sun, el, direct = 1, mode = null) {
  const T = sun && lum(sun) > 0 ? cct(sun) : null; const mired = T ? 1e6 / Math.max(T, 1500) : D65_MIRED, d = Math.max(0, mired - D65_MIRED);
  let degree;
  if (mode != null) degree = mode; else { degree = d > 0 ? Math.min(WB_DEGREE, WB_MAX_MIRED / d) : 0; degree *= sstep(WB_EL[0], WB_EL[1], el) * Math.min(1, Math.max(0, direct)); }
  return { M: degree > 0 && T ? adaptation(sun, degree) : IDENTITY, degree, sunCCT: T && Math.round(T), whiteCCT: Math.round(1e6 / (D65_MIRED + degree * d)), src: 'inf' };
}
export const applyWB = (M, rgb) => mulV(M, rgb);
