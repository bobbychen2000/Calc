// Spectral clear-sky model: single scattering (air, aerosol, ozone) in N_BINS wavelength bins plus the multiple-scattering
// term of Hillaire 2020 ("A Scalable and Production Ready Sky and Atmosphere Rendering Technique", EGSR 2020, §5.5: isotropic
// second order from 64 directions, higher orders as the geometric series 1 / (1 - f_ms)). Pure ES module (no DOM, no
// three.js): js/three/sky.js evaluates the SAME formulas on the GPU from the tables built here (opticalPath, msTable), the
// CPU evaluation (skyRadiance) feeds the light terms (js/env/atmo/sky_model.js) and the Node gates (tools/env/test_sky.mjs).
//
// Why spectral: the former model used one coefficient per sRGB channel (5.8, 13.5, 33.1)e-6 and a constant 0.055 stand-in
// for multiple scattering. At low sun the light travels through 5-40 air masses, where three monochromatic channels are far
// off the integral over the spectrum and the stand-in misses the blue light scattered many times: the sky near the horizon
// came out olive / khaki (measured in docs/research/environment_impl.md §9).
//
// Sources (tags as js/env/atmo/sky_model.js: V verified, M measured, I inferred):
//   - solar spectral irradiance, ozone cross-section, ozone layer shape (tent 10-40 km, 300 DU) and the CIE 1931 colour
//     matching functions: tables of E. Bruneton's "Precomputed Atmospheric Scattering: a New Implementation" (2017),
//     BSD-3-Clause, full licence text in data/sky_spectral.js and docs/licences/BSD-3-Clause_Bruneton2017.txt (V)
//   - Rayleigh optical depth of the sea-level column: Bodhaine et al. 1999, J. Atmos. Oceanic Technol. 16, eq. 30 (V form,
//     recalled; 0.0971 at 550 nm agrees with the published 0.097); scale height 8,400 m = RT/g at 288 K, so both the column
//     and the surface coefficient (1.16e-5 /m at 550 nm) are right
//   - aerosol: scale height 1,200 m, single-scattering albedo 1 / 1.1, Cornette-Shanks phase function g 0.76 as before (I);
//     optical depth and Angstrom exponent: js/env/atmo/clear_day.js (AERONET NASA Ames, M)
import { SPEC } from '../../../data/sky_spectral.js';

export const Re = 6360e3, Ra = 6420e3, HR = 8400, HM = 1200, OZ_H = 25000, OZ_W = 15000, MIE_G = 0.76, MIE_EXT = 1.1, GROUND_ALB = 0.10;
export const N_BINS = SPEC.wl.length;
export const VIEW_STEPS = 32;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const ozone = (h) => Math.max(0, 1 - Math.abs(h - OZ_H) / OZ_W);

// ------------------------------------------------------------------------------------------------ optical path to space
// OP(h, mu) = (R, M, O): path length weighted by the density of each constituent (km) from height h along the zenith cosine
// mu to the top of the atmosphere; it depends on the geometry only. mu runs from the local horizon mu_h(h) to 1 with
// mu = mu_h + (1 - mu_h) v^2 (dense near the horizon), h = Hmax u^2 (dense near the ground).
export const OP_W = 128, OP_H = 32;
const HMAX = Ra - Re;
export const muHorizon = (h) => -Math.sqrt(Math.max(0, 1 - (Re / (Re + h)) ** 2));
function pathToSpace(h, mu, N = 96) {
  const r = Re + h, b = r * mu, c = r * r - Ra * Ra; const L = -b + Math.sqrt(Math.max(0, b * b - c));
  let R = 0, M = 0, O = 0;
  for (let i = 0; i < N; i++) { // quadratic steps: the density changes fastest near the start
    const a0 = (i / N) ** 2 * L, a1 = ((i + 1) / N) ** 2 * L, t = (a0 + a1) / 2, dt = a1 - a0;
    const hh = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * mu) - Re);
    R += Math.exp(-hh / HR) * dt; M += Math.exp(-hh / HM) * dt; O += ozone(hh) * dt;
  }
  return [R / 1000, M / 1000, O / 1000];
}
let _op = null;
/** Table of optical paths: Float32Array (OP_W x OP_H x 4), row = height, column = zenith cosine. */
export function opticalPath() {
  if (_op) return _op;
  const d = new Float32Array(OP_W * OP_H * 4);
  for (let j = 0; j < OP_H; j++) { const h = HMAX * (j / (OP_H - 1)) ** 2 * 0.9999, mh = muHorizon(h);
    for (let i = 0; i < OP_W; i++) { const v = i / (OP_W - 1), mu = mh + (1 - mh) * v * v; const p = pathToSpace(h, mu); d.set([p[0], p[1], p[2], 1], (j * OP_W + i) * 4); } }
  return (_op = d);
}
const opTmp = [0, 0, 0];
/** Bilinear lookup of the optical path (km); mu is clamped to the local horizon. */
export function opLookup(h, mu, out = opTmp) {
  const T = opticalPath(); const hh = clamp(h, 0, HMAX), mh = muHorizon(hh);
  const x = Math.sqrt(clamp((mu - mh) / (1 - mh), 0, 1)) * (OP_W - 1), y = Math.sqrt(hh / HMAX) * (OP_H - 1);
  const x0 = Math.min(OP_W - 2, Math.floor(x)), y0 = Math.min(OP_H - 2, Math.floor(y)), fx = x - x0, fy = y - y0;
  const a = (y0 * OP_W + x0) * 4, b = a + 4, c = a + OP_W * 4, d = c + 4;
  for (let k = 0; k < 3; k++) out[k] = (T[a + k] * (1 - fx) + T[b + k] * fx) * (1 - fy) + (T[c + k] * (1 - fx) + T[d + k] * fx) * fy;
  return out;
}
/** Visible fraction of the solar disc (0.27 deg radius) above the local horizon at height h. */
const SUN_R = 0.00465;
export const sunVis = (h, mu) => { const d = (mu - muHorizon(h)) / SUN_R; const t = clamp(d * 0.5 + 0.5, 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------------------------------------ coefficients
/** Per-bin coefficients (1/km) for an aerosol of scattering coefficient `mie` (1/m at 550 nm, sea level) and Angstrom
 *  exponent `ang`: {R, Ms, Me, O}. */
export function coeffs(mie, ang = SPEC.angstrom) {
  const R = SPEC.tauR.map(t => t / (HR / 1000)), O = SPEC.betaO.map(b => b * 1000);
  const Ms = SPEC.wl.map(l => mie * 1000 * Math.pow(l / 550, -ang)); return { R, Ms, Me: Ms.map(v => v * MIE_EXT), O };
}
const PI = Math.PI;
export const phaseR = (mu) => 3 / (16 * PI) * (1 + mu * mu);
export const phaseM = (mu) => { const g = MIE_G; return 3 / (8 * PI) * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5)); };
/** Distance to the ground or to the top of the atmosphere along zenith cosine mu from height h (m), and whether it is ground. */
function rayEnd(h, mu) {
  const r = Re + h; if (mu < 0) { const d = r * r * (mu * mu - 1) + Re * Re; if (d > 0) return [-r * mu - Math.sqrt(d), true]; }
  return [-r * mu + Math.sqrt(r * r * (mu * mu - 1) + Ra * Ra), false];
}

// ------------------------------------------------------------------------------------------------ multiple scattering
// psi(h, mu_s, bin): isotropic multiply scattered radiance per unit solar irradiance (1/sr); table MS_W (mu_s) x MS_H (h).
export const MS_W = 32, MS_H = 12, MS_MU0 = -0.25;   // mu_s from -0.25 (Sun 14.5 deg below the horizon) to 1, denser around 0
const msMu = (u) => { const s = 2 * u - 1; return s < 0 ? MS_MU0 * s * s : s * s; };
export const msU = (mu) => (mu < 0 ? -Math.sqrt(Math.min(1, mu / MS_MU0)) : Math.sqrt(Math.min(1, mu))) * 0.5 + 0.5;
const msHeight = (v) => HMAX * v * v; export const msV = (h) => Math.sqrt(clamp(h / HMAX, 0, 1));
const msCache = new Map();
/** Multiple-scattering table for an aerosol: Float32Array (MS_H x MS_W x N_BINS). Cached per aerosol. */
export function msTable(mie, ang = SPEC.angstrom) {
  const key = mie.toExponential(4) + ':' + ang; if (msCache.has(key)) return msCache.get(key);
  const C = coeffs(mie, ang), nb = N_BINS, NT = 8, NP = 6, STEPS = 20; const out = new Float32Array(MS_W * MS_H * nb); const op = [0, 0, 0];
  const L2 = new Float64Array(nb), f = new Float64Array(nb), T = new Float64Array(nb);
  for (let j = 0; j < MS_H; j++) for (let i = 0; i < MS_W; i++) {
    const h0 = Math.max(1, msHeight(j / (MS_H - 1)) * 0.999), mus = msMu(i / (MS_W - 1)), sus = Math.sqrt(Math.max(0, 1 - mus * mus)); L2.fill(0); f.fill(0);
    for (let a = 0; a < NT; a++) { const ct = 1 - 2 * (a + 0.5) / NT, st = Math.sqrt(1 - ct * ct); const [len, hit] = rayEnd(h0, ct);
      for (let p = 0; p < NP; p++) { const cp = Math.cos((p + 0.5) / NP * PI); T.fill(1); const w = 1 / (NT * NP); const r0 = Re + h0;
        for (let k = 0; k < STEPS; k++) {
          const t0 = (k / STEPS) ** 2 * len, t1 = ((k + 1) / STEPS) ** 2 * len, t = (t0 + t1) / 2, dt = (t1 - t0) / 1000;
          const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * ct), h = Math.max(0, r - Re); const ms = (r0 * mus + t * (ct * mus + st * sus * cp)) / r;
          const dR = Math.exp(-h / HR), dM = Math.exp(-h / HM), dO = ozone(h), vis = sunVis(h, ms); if (vis > 0) opLookup(h, ms, op);
          for (let b = 0; b < nb; b++) { const s = C.R[b] * dR + C.Ms[b] * dM, e = C.R[b] * dR + C.Me[b] * dM + C.O[b] * dO; const Tt = Math.exp(-e * dt), g = e > 1e-12 ? s * T[b] * (1 - Tt) / e : 0;
            f[b] += g * w; if (vis > 0) L2[b] += g * w * vis * Math.exp(-(C.R[b] * op[0] + C.Me[b] * op[1] + C.O[b] * op[2])) / (4 * PI); T[b] *= Tt; }
        }
        if (hit) { const r = Re, ms = (r0 * mus + len * (ct * mus + st * sus * cp)) / r, vis = sunVis(0, ms); if (vis > 0 && ms > 0) { opLookup(0, ms, op); for (let b = 0; b < nb; b++) L2[b] += w * T[b] * vis * ms * GROUND_ALB / PI * Math.exp(-(C.R[b] * op[0] + C.Me[b] * op[1] + C.O[b] * op[2])); } }
      }
    }
    // (4 pi x w x 1 / (4 pi): the mean over directions of the in-scattered light, isotropic phase)
    for (let b = 0; b < nb; b++) out[(j * MS_W + i) * nb + b] = L2[b] / (1 - f[b]);
  }
  if (msCache.size > 8) msCache.clear(); msCache.set(key, out); return out;
}
function msLookup(T, h, mu, out) {
  const x = msU(mu) * (MS_W - 1), y = msV(h) * (MS_H - 1); const x0 = Math.min(MS_W - 2, Math.max(0, Math.floor(x))), y0 = Math.min(MS_H - 2, Math.floor(y)), fx = x - x0, fy = y - y0; const nb = N_BINS;
  const a = (y0 * MS_W + x0) * nb, c = a + MS_W * nb;
  for (let b = 0; b < nb; b++) out[b] = (T[a + b] * (1 - fx) + T[a + nb + b] * fx) * (1 - fy) + (T[c + b] * (1 - fx) + T[c + nb + b] * fx) * fy;
  return out;
}

// ------------------------------------------------------------------------------------------------ radiance
export const toRGB = (sp) => { const o = [0, 0, 0]; for (let b = 0; b < N_BINS; b++) for (let k = 0; k < 3; k++) o[k] += SPEC.rgb[k][b] * sp[b]; return o; };
/** Lowest view elevation (sine) of the sky textures: directions below it repeat it (the Earth and the terrain cover them). */
export const Y_MIN = 0.004;
/** Sky radiance (linear sRGB, per unit solar luminance outside the atmosphere) along the unit direction rd from height h0. */
export function skyRadiance(rd, sunDir, { mie, ang = SPEC.angstrom, h0 = 30, steps = VIEW_STEPS, spectral = false } = {}) {
  const C = coeffs(mie, ang), MS = msTable(mie, ang), nb = N_BINS; let y = rd[1], hx = rd[0], hz = rd[2];
  if (y < Y_MIN) { const l = Math.hypot(hx, hz) || 1, s = Math.sqrt(1 - Y_MIN * Y_MIN) / l; hx *= s; hz *= s; y = Y_MIN; }
  const mu = hx * sunDir[0] + y * sunDir[1] + hz * sunDir[2]; const [len] = rayEnd(h0, y); const r0 = Re + h0; const pR = phaseR(mu), pM = phaseM(mu);
  const T = new Float64Array(nb).fill(1), L = new Float64Array(nb), ps = new Float64Array(nb), op = [0, 0, 0];
  for (let k = 0; k < steps; k++) {
    const t0 = (k / steps) ** 2 * len, t1 = ((k + 1) / steps) ** 2 * len, t = (t0 + t1) / 2, dt = (t1 - t0) / 1000;
    const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * y), h = Math.max(0, r - Re); const ms = (r0 * sunDir[1] + t * mu) / r;
    const dR = Math.exp(-h / HR), dM = Math.exp(-h / HM), dO = ozone(h), vis = sunVis(h, ms); if (vis > 0) opLookup(h, ms, op); msLookup(MS, h, ms, ps);
    for (let b = 0; b < nb; b++) { const sR = C.R[b] * dR, sM = C.Ms[b] * dM, e = sR + C.Me[b] * dM + C.O[b] * dO; const Tt = Math.exp(-e * dt);
      const Ts = vis > 0 ? vis * Math.exp(-(C.R[b] * op[0] + C.Me[b] * op[1] + C.O[b] * op[2])) : 0;
      L[b] += T[b] * (1 - Tt) / Math.max(e, 1e-12) * (Ts * (sR * pR + sM * pM) + ps[b] * (sR + sM)); T[b] *= Tt; }
  }
  return spectral ? L : toRGB(L);
}
/** Direct sunlight at height h0 (linear sRGB, per unit solar luminance outside the atmosphere). */
export function sunTransmittance(sunDir, { mie, ang = SPEC.angstrom, h0 = 30 } = {}) {
  const C = coeffs(mie, ang), op = opLookup(h0, sunDir[1], [0, 0, 0]), v = sunVis(h0, sunDir[1]); const s = SPEC.wl.map((_, b) => v * Math.exp(-(C.R[b] * op[0] + C.Me[b] * op[1] + C.O[b] * op[2])));
  return toRGB(s).map(x => Math.max(0, x));
}
