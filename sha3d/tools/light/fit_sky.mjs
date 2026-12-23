// The four wavelengths of js/atmosphere.js and the matrix that turns them into linear sRGB, fitted against the same model with 41 wavelengths (380-780 nm).
//   node tools/light/fit_sky.mjs          search again and print WL / TO_RGB (about 3 minutes)
//   node tools/light/fit_sky.mjs --check  the error of the values in js/atmosphere.js
// Solar spectrum: ASTM E-490 in steps of 10 nm; colour matching functions CIE 1931 (fit of Wyman, Sloan and Shirley 2013). White = sunlight above the air.
import * as A from '../../js/atmosphere.js';
export const W = Array.from({ length: 41 }, (_, i) => 380 + 10 * i);
const SUN = [1.01249, 1.14716, 1.72765, 1.73054, 1.6887, 1.61253, 1.91198, 2.03474, 2.02042, 2.02212, 1.93377, 1.95809, 1.91686, 1.8298, 1.8685, 1.8931, 1.85149, 1.8504, 1.8341, 1.8345, 1.8147, 1.78158, 1.7533, 1.6965, 1.68194, 1.64654, 1.6048, 1.52143, 1.55622, 1.5113, 1.474, 1.4482, 1.41018, 1.36775, 1.34188, 1.31429, 1.28303, 1.26758, 1.2367, 1.2082, 1.18737];
const g = (x, m, a, b) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
const xyz = (l) => [0.362 * g(l, 442, .0624, .0374) + 1.056 * g(l, 599.8, .0264, .0323) - 0.065 * g(l, 501.1, .0490, .0382), 0.821 * g(l, 568.8, .0213, .0247) + 0.286 * g(l, 530.9, .0613, .0322), 1.217 * g(l, 437, .0845, .0278) + 0.681 * g(l, 459, .0385, .0725)];
const XR = [[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.2040, 1.0570]];
const w = W.map((l, i) => { const X = xyz(l).map(v => v * SUN[i]); return XR.map(r => r[0] * X[0] + r[1] * X[1] + r[2] * X[2]); }), s0 = [0, 1, 2].map(c => w.reduce((s, v) => s + v[c], 0)), RW = w.map(v => v.map((x, c) => x / s0[c]));
export const toRGB = (L) => [0, 1, 2].map(c => L.reduce((s, v, k) => s + v * RW[k][c], 0)), lumOf = (v) => .2126 * v[0] + .7152 * v[1] + .0722 * v[2], D = Math.PI / 180;
/** spectra of the sun and of the sky, with their colours */
export function samples(aods = [0.05, 0.12, 0.25, 0.5]) {
  const out = []; for (const aod of aods) {
    const S = A.tables({ aod, alpha: 1.2, H: 1200, A: A.HAZE }, W);
    for (const el of [70, 45, 28, 15, 8, 5, 3, 2, 1.4, 0.8, 0.2]) { const mus = Math.sin(el * D), c = A.columns(30, mus, 1200), T = S.K.map(k => Math.exp(-(c[0] * k[0] + c[1] * k[1] + c[2] * k[2]))); out.push({ kind: 'sun', aod, el, s: T }); }
    for (const el of [60, 28, 10, 3, 1.4, 0, -2, -4]) for (const [e, a] of [[1, 5], [2, 40], [4, 120], [15, 20], [30, 90], [30, 180], [80, 90]]) out.push({ kind: 'sky', aod, el, s: [...A.skyRad(S, Math.sin(e * D), a * D, Math.sin(el * D))] });
  }
  for (const o of out) { o.rgb = toRGB(o.s); o.y = Math.max(lumOf(o.rgb), 1e-12); } return out;
}
function solve(M, b) { const n = b.length, A = M.map((r, i) => [...r, b[i]]); for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; for (let j = 0; j < n; j++) if (j !== i) { const f = A[j][i] / A[i][i]; for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k]; } } return A.map((r, i) => r[n] / r[i]); }
/** weights (n x 3) for the wavelengths ix, least squares of the relative error, sums 1; and the r.m.s. error */
function fit(P, ix) {
  const n = ix.length, C = []; let e = 0; for (let c = 0; c < 3; c++) {
    const M = Array.from({ length: n + 1 }, () => new Array(n + 1).fill(0)), b = new Array(n + 1).fill(0); for (const o of P) { const q = 1 / (o.y * o.y); for (let i = 0; i < n; i++) { b[i] += q * o.s[ix[i]] * o.rgb[c]; for (let j = 0; j < n; j++) M[i][j] += q * o.s[ix[i]] * o.s[ix[j]]; } }
    for (let i = 0; i < n; i++) { M[i][i] *= 1 + 1e-7; M[n][i] = M[i][n] = 1; } b[n] = 1; const x = solve(M, b).slice(0, n); C.push(x); for (const o of P) { const d = (ix.reduce((s, k, i) => s + o.s[k] * x[i], 0) - o.rgb[c]) / o.y; e += d * d * (c === 2 ? 0.5 : 1); }
  }
  return { C, e: Math.sqrt(e / P.length) };
}
if (process.argv[1].endsWith('fit_sky.mjs')) {
  const P = samples();
  if (process.argv.includes('--check')) { let e = 0, m = [0, null]; for (const o of P) { const c = [0, 1, 2].map(k => A.WL.reduce((s, l, i) => s + A.TO_RGB[i][k] * o.s[(l - 380) / 10], 0)), d = Math.hypot(...c.map((v, k) => (v - o.rgb[k]) / o.y)); e += d * d; if (d > m[0]) m = [d, o]; } console.log('r.m.s. error of a colour, of its luminance:', Math.sqrt(e / P.length).toFixed(4), 'largest', m[0].toFixed(3), m[1].kind, 'AOD', m[1].aod, 'sun', m[1].el, m[1].rgb.map(v => v.toFixed(5)).join(' ')); }
  else { let best = { e: 9 }; for (let a = 4; a < 12; a++) for (let b = a + 2; b < 19; b++) for (let c = b + 2; c < 25; c++) for (let d = c + 2; d < 31; d++) { const f = fit(P, [a, b, c, d]); if (f.e < best.e) best = { ...f, ix: [a, b, c, d] }; } console.log('error', best.e.toFixed(4)); console.log('WL =', JSON.stringify(best.ix.map(i => W[i]))); console.log('TO_RGB =', JSON.stringify(best.ix.map((_, i) => best.C.map(r => +r[i].toFixed(4))))); }
}
