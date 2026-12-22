// High (cirriform) cloud layers: the optical-depth field, its calibration and the light it scatters. Pure ES module (no DOM, no
// three.js). js/three/sky.js evaluates the same field and the same formulas on the GPU; tools/env/test_sky.mjs (A-CLD, A-CIR)
// checks the numbers here. Notes, sources and measurements: docs/research/environment_impl.md §10.
//
// Field. One tileable 16-bit texture of four patterns (cirrusTexture), made once from a fixed seed by a small model of how
// cirrus looks: ice falls out of generating cells and is drawn out by the wind shear into long filaments (Heymsfield 1975;
// AMS Glossary "cirrus uncinus"), so noise is dragged along a gently bending flow with an exponential tail. The texture is
// read at three sizes (periods 97, 26 and 6.1 km, turned a little against each other: no visible repeat), in axes along and
// across the wind at cloud height. The sum n goes through a soft ramp (no threshold edge) to an optical depth τ.
//
// Calibration (solveCirrus). Two numbers per layer, the threshold and the gain of the ramp, are solved from the field itself:
//   - the share of the area with τ > TAU_SEEN equals the reported cover (an observer counts thin parts as cover, JO 7900.5E;
//     TAU_SEEN = 0.03 is the usual limit of visible cirrus, Sassen & Cho 1992),
//   - a soft upper limit TAU_MAX gives the thick end the spread GOES-18 measured: averaged over its pixels (2.4 km) 95 / 99 / 99.9 % of the field are
//     below 1.4 / 1.9 / 2.6, largest 2.9; measured 1.60 / 1.94 / 2.45, 3.04 (44,000 values of that hour within 40 km, M),
//   - the mean τ inside the cloud equals TAU_IN: GOES-18 cloud optical depth around SFO on 8 Nov 2026, data/cirrus_obs.js.
//
// Light. Ice scatters forward: asymmetry 0.75-0.8 (roughened crystals: 0.75, Platnick et al. 2017, MODIS C6). Phase
// function = two Henyey-Greenstein lobes with that mean (PHASE). Radiance of a slab seen from below = single scattering
// + light scattered a few times + diffuse light, fitted to a Monte Carlo slab (tools/env/cirrus_mc.mjs).
import { rng } from '../../math.js';

export const CIR_N = 1024;                                    // texels per side
export const CIR_P = [97000, 26000, 6100];                    // texture periods (m) of the three reads: 95, 25 and 6 m per texel
export const CIR_ROT = [-7, 4, 11].map(d => d * Math.PI / 180); // turned against the wind (rad)
export const CIR_OFF = [[0.137, 0.291], [0.613, 0.177], [0.271, 0.733]];
export const TAU_SEEN = 0.03;
const TAU = 2 * Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ------------------------------------------------------------------------------------------------ texture
// periodic gradient noise with a rows x columns lattice (cells along u, along v): -1..1
function gradNoise(N, cu, cv, R) {
  const gx = new Float32Array(cu * cv), gy = new Float32Array(cu * cv); for (let i = 0; i < cu * cv; i++) { const a = R() * TAU; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const o = new Float32Array(N * N), fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const X = new Int32Array(N), FX = new Float32Array(N), SX = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i + 0.5) / N * cu; X[i] = Math.floor(x); FX[i] = x - X[i]; SX[i] = fade(FX[i]); }
  for (let j = 0; j < N; j++) {
    const y = (j + 0.5) / N * cv, y0 = Math.floor(y), fy = y - y0, sy = fade(fy), r0 = (y0 % cv) * cu, r1 = ((y0 + 1) % cv) * cu;
    for (let i = 0; i < N; i++) {
      const x0 = X[i] % cu, x1 = (x0 + 1) % cu, fx = FX[i], s = SX[i];
      const a = gx[r0 + x0] * fx + gy[r0 + x0] * fy, b = gx[r0 + x1] * (fx - 1) + gy[r0 + x1] * fy, c = gx[r1 + x0] * fx + gy[r1 + x0] * (fy - 1), d = gx[r1 + x1] * (fx - 1) + gy[r1 + x1] * (fy - 1);
      o[j * N + i] = 1.4 * (a + (b - a) * s + (c - a) * sy + (a - b - c + d) * s * sy);
    }
  }
  return o;
}
function fbm(N, cu, cv, oct, gain, R) { const o = new Float32Array(N * N); let a = 1; for (let k = 0; k < oct; k++) { const g = gradNoise(N, cu << k, cv << k, R); for (let i = 0; i < o.length; i++) o[i] += a * g[i]; a *= gain; } return o; }
function norm(o) { let m = 0, v = 0; for (const x of o) m += x; m /= o.length; for (const x of o) v += (x - m) * (x - m); const k = 1 / Math.sqrt(v / o.length); for (let i = 0; i < o.length; i++) o[i] = (o[i] - m) * k; return o; }   // mean 0, deviation 1
function blur3(N, o, n = 1) { // periodic [1 2 1] / 4 in both directions, n times
  const t = new Float32Array(N * N);
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) t[j * N + i] = 0.25 * (o[j * N + ((i + N - 1) & (N - 1))] + 2 * o[j * N + i] + o[j * N + ((i + 1) & (N - 1))]);
    for (let j = 0; j < N; j++) { const a = ((j + N - 1) & (N - 1)) * N, b = ((j + 1) & (N - 1)) * N; for (let i = 0; i < N; i++) o[j * N + i] = 0.25 * (t[a + i] + 2 * t[j * N + i] + t[b + i]); }
  }
  return o;
}
// draws o out along the flow (angle ang per texel, rad from +u): exponential tail of length L texels (doubling passes)
function streak(N, o, ang, L, both = false) {
  const M = N - 1, cx = new Float32Array(N * N), cy = new Float32Array(N * N); for (let i = 0; i < cx.length; i++) { cx[i] = Math.cos(ang[i]); cy[i] = Math.sin(ang[i]); }
  const K = Math.ceil(Math.log2(L * 3.5)); let a = o, b = new Float32Array(N * N);
  for (let k = 0; k < K; k++) {
    const d = 2 ** k, w = Math.exp(-d / L), sg = both && (k & 1) ? -1 : 1;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const q = j * N + i, x = i - sg * cx[q] * d + N * 4, y = j - sg * cy[q] * d + N * 4, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const r0 = (y0 & M) * N, r1 = ((y0 + 1) & M) * N, i0 = x0 & M, i1 = (x0 + 1) & M;
      const s = a[r0 + i0] * (1 - fx) * (1 - fy) + a[r0 + i1] * fx * (1 - fy) + a[r1 + i0] * (1 - fx) * fy + a[r1 + i1] * fx * fy;
      b[q] = (a[q] + w * s) / (1 + w);
    }
    const t = a; a = b; b = t;
  }
  return a;
}
// twice the size, periodic, smooth
function up2(M, a) {
  const N = M * 2, o = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i - 0.5) / 2 + M, y = (j - 0.5) / 2 + M, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, r0 = (y0 % M) * M, r1 = ((y0 + 1) % M) * M, i0 = x0 % M, i1 = (x0 + 1) % M;
    o[j * N + i] = (a[r0 + i0] * (1 - fx) + a[r0 + i1] * fx) * (1 - fy) + (a[r1 + i0] * (1 - fx) + a[r1 + i1] * fx) * fy; }
  return blur3(N, o, 1);
}
const add = (o, ...t) => { for (let k = 0; k < t.length; k += 2) { const a = t[k], w = t[k + 1]; for (let i = 0; i < o.length; i++) o[i] += w * a[i]; } return o; };
let made = null;
/** The four patterns, interleaved RGBA, each with mean 0 and deviation 1 (a half-float texture holds them as they are):
 *  R fine filaments, G drawn-out tufts (generating cell with a fading tail), B patches, A filaments crossing the first ones.
 *  Wide shapes are made at half the size (time: 1.5 s for 1024 texels a side on one core of the render machine). */
export function cirrusTexture(seed = 11, N = CIR_N) {
  if (made && made.seed === seed && made.N === N) return made;
  const R = rng(seed), M = N / 2, D = Math.PI / 180, k = N / 1024, Z = (n) => new Float32Array(n * n);
  const flow = (n, cu, cv, base, amp, r) => norm(fbm(n, cu, cv, 3, 0.5, r)).map(v => (base + clamp(v, -2.2, 2.2) * amp) * D);   // the flow bends by about ±amp deg
  const S1 = Math.floor(R() * 1e6), S2 = Math.floor(R() * 1e6); const ang = flow(N, 2, 3, 0, 9, rng(S1)), angH = flow(M, 2, 3, 0, 9, rng(S1)), ang2 = flow(N, 3, 2, 15, 7, rng(S2)), ang2H = flow(M, 3, 2, 15, 7, rng(S2));
  const white = (n) => { const o = Z(n); for (let i = 0; i < o.length; i++) o[i] = R() * 2 - 1; return o; };
  // R, A: filaments 2-5 texels wide, some 100 long, gathered in wider and longer strands
  const fil = (a, aH, w, wide) => { const f = norm(streak(N, add(norm(blur3(N, white(N), 1)), norm(blur3(N, white(N), 7)), w), a, 190 * k, true)), g = norm(up2(M, streak(M, blur3(M, white(M), 10), aH, 150 * k, true))); return norm(blur3(N, add(f, g, wide), 1)); };
  const fib = fil(ang, angH, 1.6, 0.9), xf = fil(ang2, ang2H, 2.2, 1.0);
  // G: tufts: cells at random places, more of them inside clusters, soft at the head, a one-sided tail
  const clus = norm(fbm(M, 5, 7, 4, 0.55, R)), src = Z(M);
  for (let n = 0; n < 5200 * k * k; n++) { const x = R() * M, y = R() * M, c = clus[Math.floor(y) * M + Math.floor(x)]; if (R() > 0.04 + 0.9 * clamp((c - 0.2) / 1.6, 0, 1)) continue;
    const a = 0.25 + 1.75 * R() ** 2, w = 0.7 + 2.2 * R() ** 2, r = Math.ceil(3 * w); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) src[((Math.floor(y) + j + M) % M) * M + (Math.floor(x) + i + M) % M] += a * Math.exp(-((i * i * 0.35 + j * j) / (2 * w * w))); }
  const back = angH.map(v => v + Math.PI); let tuft = streak(M, streak(M, src, back, 7 * k), angH, 46 * k); { let m = 0; for (const v of tuft) m += v; m /= M * M; tuft = tuft.map(v => Math.log(1 + v / (0.5 * m))); } tuft = norm(up2(M, tuft));
  // B: patches, longer along the wind, the finer octaves drawn out by the flow
  const patch = norm(up2(M, add(norm(fbm(M, 3, 5, 3, 0.55, R)), norm(streak(M, norm(fbm(M, 24, 36, 4, 0.6, R)), angH, 22 * k)), 0.38)));
  const data = new Float32Array(N * N * 4); for (let i = 0; i < N * N; i++) { data[i * 4] = fib[i]; data[i * 4 + 1] = tuft[i]; data[i * 4 + 2] = patch[i]; data[i * 4 + 3] = xf[i]; }
  return (made = { seed, N, data });
}

// ------------------------------------------------------------------------------------------------ field
/** Periodic bilinear sample of pattern ch at texture coordinates (u, v). */
export function texAt(T, u, v, ch) {
  const N = T.N, x = (u - Math.floor(u)) * N - 0.5 + N, y = (v - Math.floor(v)) * N - 0.5 + N, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, r0 = (y0 % N) * N, r1 = ((y0 + 1) % N) * N, i0 = x0 % N, i1 = (x0 + 1) % N, D = T.data;
  return (D[(r0 + i0) * 4 + ch] * (1 - fx) + D[(r0 + i1) * 4 + ch] * fx) * (1 - fy) + (D[(r1 + i0) * 4 + ch] * (1 - fx) + D[(r1 + i1) * 4 + ch] * fx) * fy;
}
// weights of the patterns (R filaments, G tufts, B patches, A crossing filaments) in the sum n, per read; the small read and part
// of the middle one multiply the optical depth instead (exp of FINE · pattern): filaments inside the cloud, not only at its rim
export const MIX = [[0.12, 0.42, 0.80, 0.00], [0.26, 0.34, 0.34, 0.14], [0.10, 0.07, 0.05, 0.05]];
export const FINE = [[0, 0, 0, 0], [0.30, 0.06, 0, 0.16], [0.26, 0.06, 0.06, 0.14]];
/** optical depth ~ (soft ramp of n above the threshold) ^ RAMP_P; RAMP_W = softness of the toe: thin veils run out below the threshold */
export const RAMP_P = 2, RAMP_W = 0.4;
/** (n, ln m) of the field at (a, b) metres along / across the wind (before the drift). */
export function cirrusN(T, a, b) {
  let n = 0, m = 0;
  for (let k = 0; k < 3; k++) {
    const c = Math.cos(CIR_ROT[k]), s = Math.sin(CIR_ROT[k]), u = (a * c + b * s) / CIR_P[k] + CIR_OFF[k][0], v = (b * c - a * s) / CIR_P[k] + CIR_OFF[k][1];
    for (let q = 0; q < 4; q++) { const w = MIX[k][q], f = FINE[k][q]; if (w || f) { const t = texAt(T, u, v, q); n += w * t; m += f * t; } }
  }
  return [n, m];
}
/** Upper limit the optical depth runs into: tau = TAU_MAX (1 - e^(-x / TAU_MAX)) (header). */
export const TAU_MAX = 5;
/** Optical depth (550 nm, vertical) from the field value: thr, gain from solveCirrus. */
export const cirrusTau = (n, m, thr, gain) => -TAU_MAX * Math.expm1(-gain / TAU_MAX * Math.pow(RAMP_W * Math.log1p(Math.exp(Math.min(50, (n - thr) / RAMP_W))), RAMP_P) * Math.exp(m));
const solved = new Map();
/** {thr, gain, mean, seen, tau: sorted sample} so that the share of the area with τ > TAU_SEEN is `cover` and the mean τ of that share `tauIn`. */
export function solveCirrus(T, cover, tauIn) {
  const key = cover.toFixed(4) + ':' + tauIn.toFixed(3) + ':' + T.N + ':' + T.seed; if (solved.has(key)) return solved.get(key);
  let S = T.sample; if (!S) { const G = 200, R = rng(3); S = T.sample = []; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) S.push(cirrusN(T, (i + R()) / G * 3 * CIR_P[0], (j + R()) / G * 3 * CIR_P[0])); S.sort((a, b) => a[0] - b[0]); }
  let r;
  if (cover <= 0) r = { thr: 99, gain: 0 };
  else {
    let gain = tauIn, thr = 0; const seen = (t) => { let c = 0; for (const [n, m] of S) if (cirrusTau(n, m, t, gain) > TAU_SEEN) c++; return c / S.length; };
    for (let it = 0; it < 24; it++) {
      let a = -12, b = 8; for (let q = 0; q < 24; q++) { thr = (a + b) / 2; if (seen(thr) > Math.min(cover, 0.998)) a = thr; else b = thr; }
      let s = 0, c = 0; for (const [n, m] of S) { const t = cirrusTau(n, m, thr, gain); if (t > TAU_SEEN) { s += t; c++; } } gain *= tauIn / (s / c);
    }
    r = { thr, gain };
  }
  r.tau = S.map(([n, m]) => cirrusTau(n, m, r.thr, r.gain)); solved.set(key, r); return r;
}

// ------------------------------------------------------------------------------------------------ light
export const PHASE = { w: 0.55, g1: 0.93, g2: 0.55 };         // mean asymmetry 0.76
export const G_ICE = PHASE.w * PHASE.g1 + (1 - PHASE.w) * PHASE.g2;
const hg = (mu, g) => (1 - g * g) / Math.pow(1 + g * g - 2 * g * mu, 1.5);
/** Phase function (mean 1 over the sphere) at cos(scattering angle) mu; soft = 1, 0.5, 0.25 .. widens it (light scattered again). */
export const icePhase = (mu, soft = 1) => PHASE.w * hg(mu, PHASE.g1 * soft) + (1 - PHASE.w) * hg(mu, PHASE.g2 * soft);
/** Direct light a flat surface or a shadow sees behind cirrus: about half of the scattered light stays within a few degrees of the
 *  Sun and still counts as beam (field-of-view correction of sunphotometers behind cirrus, Shiobara & Asano 1994). */
export const BEAM_K = 0.5;
export const beamT = (tau, mu0) => Math.exp(-BEAM_K * tau / Math.max(mu0, 0.05));
/** Total (direct + diffuse) transmittance of a cirrus layer: delta-Eddington, no absorption (Shettle & Weinman 1970; Joseph et al. 1976). */
export function totalT(tau, mu0, g = G_ICE) { const m = Math.max(mu0, 0.05), t1 = (1 - g * g) * tau; return ((2 / 3 + m) + (2 / 3 - m) * Math.exp(-t1 / m)) / (4 / 3 + (1 - g) * tau); }
// fit of the slab's transmitted radiance to the Monte Carlo reference (tools/env/cirrus_mc.mjs: tau 0.05-12, Sun 6-58 deg, view 6-88 deg,
// 0-180 deg from the Sun; 15 % r.m.s., 11 % for tau <= 3 at the films' Sun): single scattering with the optical depths x k1 (the
// forward lobe counts as transmitted) + light scattered a few times: phase function widened by s2, optical depths x k2, growing with
// the Sun's slant depth + diffuse light: the delta-Eddington transmittance of a thick slab (falls like 1 / tau, not exponentially),
// brighter towards the zenith (m3), present once the slab is thick enough (q3)
export const SLAB = { k1: 0.701, w2: 0.245, s2: 0.469, k2: 0.243, q: 1.425, c3: 0.491, q3: 0.409, m3: 0.993 };
const slab1 = (A, B) => { const d = B - A; return B * Math.exp(-A) * (Math.abs(d) < 1e-6 ? 1 : -Math.expm1(-d) / d); };
/** Radiance of the slab seen from below / the irradiance of the beam (normal to it) above the cloud: vertical optical depth tau, sines of
 *  the elevations of the Sun (mu0) and of the line of sight (muv), scattering cosine mu. */
export function slabL(tau, mu0, muv, mu) {
  const S = SLAB, a = tau / mu0, b = tau / muv;
  return (icePhase(mu) / S.k1 * slab1(S.k1 * a, S.k1 * b) + S.w2 * icePhase(mu, S.s2) / S.k2 * slab1(S.k2 * a, S.k2 * b) * (1 - Math.exp(-S.q * a))) / (4 * Math.PI)
    + S.c3 / Math.PI * mu0 * (2 / 3 + mu0) / (4 / 3 + (1 - G_ICE) * tau) * (1 + S.m3 * muv) * (1 - Math.exp(-S.q3 * tau)) ** 2;
}
/** Extinction factor of the sky light behind the cloud: half of what is scattered goes on nearly straight (as BEAM_K). */
export const VEIL_K = 0.5;
