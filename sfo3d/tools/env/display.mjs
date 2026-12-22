// JS mirror of the renderer's display chain (js/three/engine.js: exposure x white balance -> agxLook with the day grade -> sRGB) for
// the numeric gates of tools/env/test_light.mjs. Matrices as in engine.js (from three, MIT).
const col = (M, v) => [0, 1, 2].map(r => M[0][r] * v[0] + M[1][r] * v[1] + M[2][r] * v[2]);
const S2 = [[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.0880], [0.0433, 0.0113, 0.8956]], T2 = [[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]];
const AI = [[0.856627153315983, 0.137318972929847, 0.11189821299995], [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859]];
const AO = [[1.1271005818144368, -0.1413297634984383, -0.14132976349843826], [-0.11060664309660323, 1.157823702216272, -0.11060664309660294], [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]];
const MN = -12.47393, MX = 4.026069, GREY = (Math.log2(0.18) - MN) / (MX - MN), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const curve = x => 15.5 * x ** 6 - 40.14 * x ** 5 + 31.96 * x ** 4 - 6.868 * x ** 3 + 0.4298 * x * x + 0.1191 * x - 0.00232;
export const LOOK = { contrast: 1.6, satLo: 1.0, sat: 1.8, hue: 0.4 };   // engine.js grade: contrast, lookSatLo, lookSat, lookHue
export function agxLook(c, { contrast, satLo, sat, hue } = LOOK) {
  const c2 = col(S2, c), lg = col(AI, c2).map(v => (Math.log2(Math.max(v, 1e-10)) - MN) / (MX - MN)), lY = (Math.log2(Math.max(0.2627 * c2[0] + 0.6780 * c2[1] + 0.0593 * c2[2], 1e-10)) - MN) / (MX - MN);
  const x = lg.map(v => clamp(v + (lY - GREY) * (contrast - 1), 0, 1)), k = satLo + (sat - satLo) * clamp((clamp((lY - GREY) * contrast + GREY, 0, 1) - GREY) / (0.85 - GREY), 0, 1);
  let s = x.map(curve); const l = 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2]; s = s.map(v => Math.max(l + (v - l) * k, 0));
  const d = col(T2, col(AO, s).map(v => Math.max(v, 0) ** 2.2)).map(v => clamp(v, 0, 1)); const [r, g, b] = c;
  if (!hue) return d;
  const S = (x) => { x = clamp(x / 0.15, 0, 1); return x * x * (3 - 2 * x); }, bg = (b - g) / Math.max(b, 1e-6), gr = (g - r) / Math.max(b, 1e-6), w = S(bg) * S(gr) * hue;
  const e = [d[0], d[1] + (d[0] + (d[2] - d[0]) * gr / Math.max(bg + gr, 1e-6) - d[1]) * w, d[2]], Y = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], q = 1 + (Y(d) / Math.max(Y(e), 1e-6) - 1) * 0.5;
  return e.map(v => clamp(v * q, 0, 1));
}
const enc = v => v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
/** Exposed (and white-balanced) linear colour -> 8-bit sRGB. */
export const display = (c, look) => agxLook(c.map(v => Math.max(v, 0)), look).map(v => Math.round(enc(v) * 255));
/** 8-bit RGB -> [hue deg, saturation 0..1, value 0..1] (as tools/env/measure_views.py). */
export function hsv([r, g, b]) { const M = Math.max(r, g, b), d = M - Math.min(r, g, b); const h = d > 0 ? (M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) : 0; return [(h * 60 + 360) % 360, M ? d / M : 0, M / 255]; }
