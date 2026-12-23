// SHA Live 3D: the air (new; replaces the single-scattering sky of sfo3d). One model for everything that comes out of it: the colour of the sun, of its disc and
// of the sky, the light the sky gives (skyUp, SH), the haze over distance. Report, sources and measured numbers: docs/phase5/light.md.
//
// Molecules (Rayleigh; optical depth 0.00864 L^-(3.916 + 0.074 L + 0.050 / L), L in um, at 1013 hPa), ozone (Chappuis band, 290 DU in a layer round 25 km) and
// aerosol (haze: exponential with the height, extinction ~ wavelength^-alpha). Light scattered more than once: an isotropic source found from a table (Hillaire
// 2020, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique"). Colours: FOUR wavelengths and a matrix to linear sRGB, fitted to the same model
// with 41 wavelengths (tools/light/fit_sky.mjs; white = sunlight above the air). Three wavelengths taken for red, green and blue make a low sun far too saturated.
// Units: the sun above the air gives 1 (times env.sunI) on a surface that faces it; radiance per steradian. The tables do not depend on where the sun is.
export const WL = [450, 530, 590, 650];                                        // nm
export const TO_RGB = [[0.0435, -0.0732, 1.0761], [-0.5647, 0.9351, -0.0322], [1.1904, 0.158, -0.037], [0.3308, -0.0199, -0.0069]];   // [wavelength][r, g, b]
const RE = 6371e3, RT = 6471e3, HR = 8000, O3C = 25e3, O3W = 15e3, PI = Math.PI;
// ozone cross-section, m2, 380-780 nm in steps of 10 (table of Bruneton 2017, after Bogumil et al. 2003)
const O3X = [2.818e-28, 6.636e-28, 1.527e-27, 2.763e-27, 5.52e-27, 8.451e-27, 1.582e-26, 2.316e-26, 3.669e-26, 4.924e-26, 7.752e-26, 9.016e-26, 1.48e-25, 1.602e-25, 2.139e-25, 2.755e-25, 3.091e-25, 3.5e-25, 4.266e-25, 4.672e-25, 4.398e-25, 4.701e-25, 5.019e-25, 4.305e-25, 3.74e-25, 3.215e-25, 2.662e-25, 2.238e-25, 1.852e-25, 1.473e-25, 1.209e-25, 9.423e-26, 7.455e-26, 6.566e-26, 5.105e-26, 4.15e-26, 4.228e-26, 3.237e-26, 2.451e-26, 2.801e-26, 2.534e-26];
export const o3x = (l) => { const x = (l - 380) / 10, i = Math.min(39, Math.max(0, Math.floor(x))), u = x - i; return O3X[i] + (O3X[i + 1] - O3X[i]) * u; };
export const rayTau = (l) => { const L = l / 1000; return 0.00864 * L ** -(3.916 + 0.074 * L + 0.05 / L); };

/** the haze of a clear day [inf, reasons in docs/phase5/light.md]: optical depth at 550 nm in dry air, how fast it falls with the wavelength, scale height (m),
 *  share of the light that is scattered (not absorbed), directions (Henyey-Greenstein lobes: weight, g), most that a report may make of it,
 *  its glow at night over the lit city (radiance) */
export const HAZE = { aod: 0.07, alpha: 1.2, H: 1200, ssa: 0.93, lobes: [[0.60, 0.55], [0.36, 0.80], [0.04, 0.975]], dryRH: 0.45, grow: 0.55, max: 1.2, city: [0.022, 0.017, 0.012], src: 'inf' };
const hg = (g, mu) => (1 - g * g) / (4 * PI * (1 + g * g - 2 * g * mu) ** 1.5);
export const phaseM = (mu, A = HAZE) => A.lobes.reduce((s, [w, g]) => s + w * hg(g, mu), 0);

/** The air of a weather report: rh = relative humidity 0..1 (or null), sigma = the extinction the report asks for (1/m, 550 nm; 0: "10 km or more" says nothing) */
export function airOf({ rh = null, sigma = 0, top = Infinity } = {}, A = HAZE) {
  const r = Math.min(0.95, Math.max(A.dryRH, rh ?? 0.65)), grow = ((1 - r) / (1 - A.dryRH)) ** -A.grow, clear = A.aod * grow, s0 = clear / A.H;   // (particles swell in damp air: Kasten's law)
  const more = Math.max(0, sigma - s0), aod = Math.min(A.max, clear + more * 400), thick = more / (more + s0);                                  // (mist and fog are shallow: 400 m)
  const alpha = +(A.alpha * (1 - 0.8 * thick)).toFixed(2), s = Math.max(s0, sigma), H = Math.min(A.H * (1 - thick) + 500 * thick, more > 0 ? Math.max(top, 30) : A.H);
  return { aod: Math.round(aod * (aod < 0.2 ? 100 : 50)) / (aod < 0.2 ? 100 : 50), alpha: Math.round(alpha * 10) / 10, H: A.H, A, sigma: s, top: H, rgb: [612, 545, 462].map(l => s * (550 / l) ** alpha) };                    // rgb, top: for the haze over distance (uAirB, uAirH)
}

// ---------------------------------------------------------------------------------------------- the columns of the three gases along a ray
const dens = (h) => [Math.exp(-h / HR), 0, Math.max(0, 1 - Math.abs(h - O3C) / O3W)];
/** columns [molecules, haze (scale height H), ozone] (m of sea-level air / haze, share of the ozone layer's total) from height h towards mu = sin(elevation) to the top; null: the ground is in the way */
export function columns(h, mu, H, N = 48) {
  const r = RE + h, b = r * mu, dg = b * b - (r * r - RE * RE); if (mu < 0 && dg > 0) return null; const L = -b + Math.sqrt(b * b - (r * r - RT * RT)); let R = 0, M = 0, O = 0;
  for (let i = 0; i < N; i++) { const a = i / N, c = (i + 1) / N, t0 = L * a * a * a, t1 = L * c * c * c, t = (t0 + t1) / 2, y = Math.sqrt(r * r + t * t + 2 * r * t * mu) - RE, d = t1 - t0; R += Math.exp(-y / HR) * d; M += Math.exp(-y / H) * d; O += Math.max(0, 1 - Math.abs(y - O3C) / O3W) * d; }
  return [R, M, O];
}
/** what the columns take away, per wavelength: [molecules, haze, ozone] coefficients */
export const coefs = (air, wl = WL) => wl.map(l => [rayTau(l) / HR, air.aod / air.H * (550 / l) ** air.alpha, 290 * 2.6867e20 * o3x(l) / O3W]);
const mapMu = (N) => Array.from({ length: N }, (_, i) => { const u = i / (N - 1) * 2 - 1; return Math.sign(u) * u * u; });

/** tables of an air for the wavelengths wl: tau(h, mu) and the light scattered many times psi(h, mu of the sun) */
export function tables(air, wl = WL, NM = 64, NH = 24, size = [16, 8, 14, 12]) {
  const K = coefs(air, wl), n = wl.length, hs = Array.from({ length: NH }, (_, j) => 60e3 * (j / (NH - 1)) ** 2.5), col = new Float32Array(NM * NH * 3);
  // the height decides where the horizon is: mu runs from the horizon (u = 0) to the zenith (u = 1)
  const muH = hs.map(h => -Math.sqrt(Math.max(0, 1 - (RE / (RE + h)) ** 2)));
  for (let j = 0; j < NH; j++) for (let i = 0; i < NM; i++) { const u = i / (NM - 1), c = columns(hs[j], muH[j] + (1 - muH[j]) * u * u * u + 1e-7, air.H) || [1e9, 1e9, 1e9]; col.set(c, (j * NM + i) * 3); }
  const out = [0, 0, 0], look = (h, mu) => {       // columns, interpolated
    const y = Math.min(NH - 1.001, (Math.max(h, 0) / 60e3) ** 0.4 * (NH - 1)), j = Math.floor(y), v = y - j; for (let k = 0; k < 3; k++) out[k] = 0;
    for (const [jj, w] of [[j, 1 - v], [j + 1, v]]) { const m = Math.max(0, (mu - muH[jj]) / (1 - muH[jj])), x = Math.min(NM - 1.001, Math.cbrt(m) * (NM - 1)), i = Math.floor(x), u = x - i, o = (jj * NM + i) * 3; for (let k = 0; k < 3; k++) out[k] += w * (col[o + k] * (1 - u) + col[o + 3 + k] * u); }
    return out; };
  const S = { air, wl, K, n, hs, muH, col, NM, NH, look, size }; S.psi = many(S); return S;
}
/** can the point at height h see the sun (sin elevation mu)? soft over the width of the disc */
const seen = (h, mu) => { const m = -Math.sqrt(Math.max(0, 1 - (RE / (RE + h)) ** 2)), x = (mu - m) / 0.0047; return x >= 1 ? 1 : x <= -1 ? 0 : 0.5 + 0.5 * x; };
const GROUND = 0.2;
function many(S, NU = S.size[0], NY = S.size[1], D = S.size[2], M = S.size[3]) {
  const { K, n, air } = S, out = new Float32Array(NU * NY * n), ssa = air.A.ssa, dirs = Array.from({ length: D }, (_, i) => 1 - 2 * (i + 0.5) / D);
  const az = [0.25 * PI, 0.75 * PI];
  for (let y = 0; y < NY; y++) for (let x = 0; x < NU; x++) {
    const h = 5 + 40e3 * (y / (NY - 1)) ** 2, mus = -0.25 + 1.25 * (x / (NU - 1)) ** 1.6, L2 = new Float64Array(n), F = new Float64Array(n), sx = Math.sqrt(1 - Math.min(1, mus * mus));
    for (const mu of dirs) for (const a of az) {
      const r = RE + h, sm = Math.sqrt(1 - mu * mu), b = r * mu, dg = b * b - (r * r - RE * RE), hit = mu < 0 && dg > 0, len = hit ? -b - Math.sqrt(dg) : -b + Math.sqrt(b * b - (r * r - RT * RT)), T = new Float64Array(n).fill(1);
      for (let i = 0; i < M; i++) {
        const t0 = len * (i / M) ** 2, t1 = len * ((i + 1) / M) ** 2, t = (t0 + t1) / 2, dt = t1 - t0, rr = Math.sqrt(r * r + t * t + 2 * r * t * mu), hh = rr - RE, e0 = Math.exp(-hh / HR), e1 = Math.exp(-hh / air.H), e2 = Math.max(0, 1 - Math.abs(hh - O3C) / O3W);
        const ms = Math.min(1, Math.max(-1, (mus * (r + t * mu) + sx * sm * Math.cos(a) * t) / rr)), v = seen(hh, ms), c = v > 0 ? S.look(hh, ms) : null;
        for (let k = 0; k < n; k++) { const sR = K[k][0] * e0, sM = K[k][1] * e1, ext = sR + sM + K[k][2] * e2, sca = sR + sM * ssa, Tk = Math.exp(-ext * dt), I = (1 - Tk) / Math.max(ext, 1e-12); F[k] += T[k] * sca * I; if (c) L2[k] += T[k] * sca * I * v * Math.exp(-(c[0] * K[k][0] + c[1] * K[k][1] + c[2] * K[k][2])) / (4 * PI); T[k] *= Tk; }
      }
      if (hit) { const ms = Math.min(1, Math.max(-1, (mus * (r + len * mu) + sx * sm * Math.cos(a) * len) / RE)); if (ms > 0) { const c = S.look(0, ms); for (let k = 0; k < n; k++) L2[k] += T[k] * GROUND / PI * ms * Math.exp(-(c[0] * K[k][0] + c[1] * K[k][1] + c[2] * K[k][2])); } }
    }
    for (let k = 0; k < n; k++) { const q = 1 / (dirs.length * az.length), l = L2[k] * q, f = F[k] * q; out[(y * NU + x) * n + k] = l / (1 - f); }
  }
  return { NU, NY, d: out };
}
const psiAt = (S, h, mus, o) => { const { NU, NY, d } = S.psi, n = S.n, y = Math.min(NY - 1.001, Math.sqrt(Math.min(1, Math.max(h - 5, 0) / 40e3)) * (NY - 1)), x = Math.min(NU - 1.001, Math.max(0, (mus + 0.25) / 1.25) ** 0.625 * (NU - 1)), j = Math.floor(y), i = Math.floor(x), v = y - j, u = x - i; for (let k = 0; k < n; k++) o[k] = (d[(j * NU + i) * n + k] * (1 - u) + d[(j * NU + i + 1) * n + k] * u) * (1 - v) + (d[((j + 1) * NU + i) * n + k] * (1 - u) + d[((j + 1) * NU + i + 1) * n + k] * u) * v; return o; };
/** the sky's radiance per wavelength in the direction (mu = sin elevation, az from the sun), sun at sin elevation mus, from height h (as the shader SKY_VIEW_FS) */
export function skyRad(S, mu, az, mus, h = 30, N = 32) {
  const { K, n, air } = S, r = RE + h, sm = Math.sqrt(Math.max(0, 1 - mu * mu)), sx = Math.sqrt(Math.max(0, 1 - mus * mus)), cs = mu * mus + sm * sx * Math.cos(az), pR = 3 / (16 * PI) * (1 + cs * cs), pM = phaseM(cs, air.A) * air.A.ssa, b = r * mu, len = -b + Math.sqrt(b * b - (r * r - RT * RT)), T = new Float64Array(n).fill(1), L = new Float64Array(n), p = new Float64Array(n);
  for (let i = 0; i < N; i++) {
    const t0 = len * (i / N) ** 3, t1 = len * ((i + 1) / N) ** 3, t = (t0 + t1) / 2, dt = t1 - t0, rr = Math.sqrt(r * r + t * t + 2 * r * t * mu), hh = rr - RE, e0 = Math.exp(-hh / HR), e1 = Math.exp(-hh / air.H), e2 = Math.max(0, 1 - Math.abs(hh - O3C) / O3W), ms = (mus * (r + t * mu) + sx * sm * Math.cos(az) * t) / rr, v = seen(hh, ms), c = v > 0 ? S.look(hh, ms) : null; psiAt(S, hh, ms, p);
    for (let k = 0; k < n; k++) { const sR = K[k][0] * e0, sM = K[k][1] * e1, ext = sR + sM + K[k][2] * e2, Tk = Math.exp(-ext * dt), I = (1 - Tk) / Math.max(ext, 1e-12); L[k] += T[k] * I * ((c ? v * Math.exp(-(c[0] * K[k][0] + c[1] * K[k][1] + c[2] * K[k][2])) * (sR * pR + sM * pM) : 0) + (sR + sM * air.A.ssa) * p[k]); T[k] *= Tk; }
  }
  return L;
}
export const rgbOf = (L, M = TO_RGB) => [0, 1, 2].map(c => Math.max(0, L.reduce((s, v, k) => s + v * M[k][c], 0)));

// ---------------------------------------------------------------------------------------------- what the renderer asks for
const keep = new Map();
/** the tables of an air (made once: 20-60 ms on a laptop), with the pictures' data: columns in km */
export function skyTables(air) { const k = [air.aod, air.alpha, air.H].join(); let S = keep.get(k); if (!S) { if (keep.size > 3) keep.delete(keep.keys().next().value); keep.set(k, S = tables(air)); } return S; }
/** sunlight (linear sRGB, 1 = above the air) at the height h (m) for a sun at the sine mus of its elevation */
export function sunAt(air, mus, h = 30) { const c = columns(h, mus, air.H, 40); return c ? rgbOf(coefs(air).map(k => Math.exp(-(c[0] * k[0] + c[1] * k[1] + c[2] * k[2])))) : [0, 0, 0]; }
/** what haze and molecules near the ground glow with towards the horizon, by the azimuth from the sun (N values from 0 to 180 deg, u^2): the light of one metre of air over what one
 *  metre takes away. That is the colour far things fade into (js/shaders/common.js applyFog) */
export function hazeGlow(S, mus, N = 48, h = 60) {
  const wide = { lobes: S.air.A.lobes.filter(l => l[1] < 0.9) };      // (without the narrow glow right round the sun: over kilometres of haze it is scattered away)
  const { K, n, air } = S, p = new Float64Array(n), c = S.look(h, mus).slice(), v = seen(h, mus), sx = Math.sqrt(1 - mus * mus), e0 = Math.exp(-h / HR), e1 = Math.exp(-h / air.H); psiAt(S, h, mus, p);
  return Array.from({ length: N }, (_, i) => { const az = (i / (N - 1)) ** 2 * PI, mu = -0.02, cs = mu * mus + Math.sqrt(1 - mu * mu) * sx * Math.cos(az), pR = 3 / (16 * PI) * (1 + cs * cs), pM = phaseM(cs, wide) * air.A.ssa;
    return rgbOf(K.map((k, j) => { const sR = k[0] * e0, sM = k[1] * e1; return (v * Math.exp(-(c[0] * k[0] + c[1] * k[1] + c[2] * k[2])) * (sR * pR + sM * pM) + (sR + sM * air.A.ssa) * p[j]) / (sR + sM); })); });
}
const EL = [0.02, 0.055, 0.10, 0.17, 0.26, 0.38, 0.55, 0.75, 1.0, 1.3], AZ = 9;
/** the light of the clear sky: mean radiance `up` as a level surface sees it, `rays` = [direction (x to the side, y up, z from the sun), solid angle, colour] for ambientSH */
export function skyLightOf(S, mus) {
  const up = [0, 0, 0], rays = []; let w0 = 0; for (let i = 0; i < EL.length; i++) {
    const e0 = i ? (EL[i - 1] + EL[i]) / 2 : 0, e1 = i < EL.length - 1 ? (EL[i] + EL[i + 1]) / 2 : PI / 2, w = Math.sin(e1) - Math.sin(e0), mu = Math.sin(EL[i]), c = Math.cos(EL[i]);
    for (let j = 0; j < AZ; j++) { const a = (j + 0.5) / AZ, az = a * a * PI, dw = w * (((j + 1) / AZ) ** 2 - (j / AZ) ** 2) * PI, L = rgbOf(skyRad(S, mu, az, mus, 30, 20)); rays.push([c * Math.sin(az), mu, c * Math.cos(az), 2 * dw, L]); w0 += 2 * dw * mu; for (let k = 0; k < 3; k++) up[k] += 2 * dw * mu * L[k]; }
  }
  return { up: up.map(v => v / w0), rays };
}
/** second-order harmonics of the light on a surface by its normal (Ramamoorthi and Hanrahan 2001), as the 9 colours of js/shaders/common.js skyLight(): the sky's rays turned towards
 *  the sun (sx, sz), x gain + back, over a ground of the radiance `ground` */
export function ambientSH(rays, sx, sz, gain, back, ground) {
  const C = Array.from({ length: 10 }, () => [0, 0, 0]), add = (x, y, z, w, L) => { const f = [1 / (4 * PI) - 5 / (32 * PI), x / (2 * PI), y / (2 * PI), z / (2 * PI), y * y, z * z, x * y, y * z, z * x, x * x]; for (let i = 0; i < 10; i++) { const q = w * (i > 5 && i < 9 ? 15 / (16 * PI) : i > 3 ? 15 / (32 * PI) : 1) * f[i]; for (let k = 0; k < 3; k++) C[i][k] += q * L[k]; } };
  const l = Math.hypot(sx, sz) || 1, ux = sx / l, uz = sz / l; for (const [x, y, z, w, L0] of rays) { const L = L0.map(v => v * gain + back); for (const s of [-1, 1]) add(ux * z - uz * x * s, y, uz * z + ux * x * s, w / 2, L); }
  for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) { const y = -(i + 0.5) / 5, c = Math.sqrt(1 - y * y), a = (j + 0.5) / 8 * 2 * PI; add(c * Math.cos(a), y, c * Math.sin(a), 2 * PI / 40, ground); }
  const o = new Float32Array(27); for (let k = 0; k < 3; k++) { o[k] = C[0][k] + C[9][k]; for (let i = 1; i < 4; i++) o[i * 3 + k] = C[i][k]; o[12 + k] = C[4][k] - C[9][k]; o[15 + k] = C[5][k] - C[9][k]; for (let i = 6; i < 9; i++) o[i * 3 + k] = C[i][k]; } return o;
}
export const shAt = (o, n, k) => o[k] + o[3 + k] * n[0] + o[6 + k] * n[1] + o[9 + k] * n[2] + o[12 + k] * n[1] * n[1] + o[15 + k] * n[2] * n[2] + o[18 + k] * n[0] * n[1] + o[21 + k] * n[1] * n[2] + o[24 + k] * n[2] * n[0];
/** the refraction that lifts something seen at the elevation el (deg), in degrees (Bennett) */
export const lift = (el) => 1 / Math.tan((el + 7.31 / (el + 4.4)) * PI / 180) / 60;
