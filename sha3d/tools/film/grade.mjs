// The colour part of the film stage (js/film/post.js FILM_FS: white balance, tone curve by layers, saturation, limits) in numbers, for tests and for trying values without a browser.
//   film([r, g, b], 'day', {hue}) -> [r, g, b] 0..1 as the screen gets it (sRGB coded); light: linear sRGB x exposure, 0.18 = middle grey (the grade's own ev is added here)
import { GRADES, LAYERS, HUE } from '../../js/film/post.js';
const Y = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], mul = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]), mix = (a, b, k) => a + (b - a) * k, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const inv = (m) => { const [[a, b, c], [d, e, f], [g, h, i]] = m, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); return [[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]].map(r => r.map(v => v / D)); }, BACK = inv(LAYERS);
export const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), coded = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export function film(light, grade = 'day', { hue = HUE } = {}) {
  const G = GRADES[grade], g = 0.18, w = (G.shoulder / g) ** G.contrast, b = w * (1 - g) / (g * w - 1); let c = light.map((v, i) => v * 2 ** G.ev * G.balance[i]);
  { const q = clamp(c[1] / Math.max(c[0], 1e-5)); c[1] += G.warm * Math.max(c[0] - c[1], 0) * q * q * 2; } { const k = G.toe * 0.18 * Math.exp(-Y(c) * 40); c = c.map((v, i) => v + k * G.shadow[i]); }
  const src = c.slice(); c = mul(BACK, mul(LAYERS, c.map(v => Math.max(v, 0))).map(v => { const x = (Math.max(v, 1e-7) / g) ** G.contrast; return g * (1 + b) * x / (x + b); }));
  if (hue > 0) { const B = Math.max(src[2], 1e-6), bg = (src[2] - src[1]) / B, gr = (src[1] - src[0]) / B, k = sm(0, 0.15, bg) * sm(0, 0.15, gr) * hue, y = Y(c), e = [c[0], mix(c[1], mix(c[0], c[2], gr / Math.max(bg + gr, 1e-6)), k), c[2]], f = mix(1, y / Math.max(Y(e), 1e-6), 0.5); c = e.map(v => v * f); }
  let y = Y(c); { const s = G.sat * mix(1, 0.86, sm(0.75, 1, y)) * mix(0.55, 1, sm(0, 0.16, y)); c = c.map((v, i) => mix(y, v, s) * mix(G.shadow[i], G.high[i], sm(0, 0.55, y))); }
  { const l = Y(c), r = Math.min(...c) / Math.max(l, 1e-5), k = Math.min((1 - 0.5 * (r + Math.sqrt(r * r + 0.0225))) / Math.max(1 - r, 1e-3), 1); c = c.map(v => l + (v - l) * k); }
  return c.map(v => { v = Math.max(v, 0); v = Math.min(v, 0.88) + 0.12 * (1 - Math.exp(-Math.max(v - 0.88, 0) / 0.12)); return clamp(coded(v)); });
}
/** hue in OKLab (deg), lightness and colourfulness of a linear colour: equal steps look equal, so a drift can be read as a drift */
export function oklab(c) {
  const l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]), m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]), s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s; return { L, C: Math.hypot(a, b), h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 };
}
