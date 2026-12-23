// Physical sky, fog, cloud, Moon and night-sky model shared by the renderers (environment spec §4.2, §4.4, §4.5, §4.9,
// §7.1-7.4). Pure ES module (no DOM, no three.js): the CPU halves of the new renderer's sky (js/three/sky.js imports
// skyAmbientCPU / modelLight from here), the parameters it sends to the GPU, and the JS mirrors of its shader formulas
// that the Node gates check (tools/env/test_sky.mjs: A-SUN render half, A-MOON, A-EXP, A-FOG, A-CLD).
//
// Units. The renderer's "sky units": the sun outside the atmosphere is sunI = 20 units (js/live/app.js applyEnv), and
// js/three/renderer3.js LUX_PER_UNIT = 133,300 / 20 lx per unit (its own constant, quoted here). A radiance of 1 unit is
// then LUX_PER_UNIT cd/m² (Lambertian: L = ρE/π in both systems). The absolute scale is tied to USNO Circular 171 by
// sunCalibration() below (spec §7.2: "calibrate the relative sunI so that the global horizontal illuminance equals
// Circular 171", I), so the 133.3 klx figure only names the unit.
//
// Tags (spec): V verified · M measured / computed by our tools · I inferred (our choice) · 2nd secondary · NV unknown.
import { opticalDepth } from '../lighting/photometry.js';
import { skyRadiance, sunTransmittance, coeffs, toRGB } from './sky_spectral.js';
import { airOf, clearTau, DEFAULT_AIR } from './clear_day.js';
import { cirrusTexture, solveCirrus, beamT, totalT, CIR_N } from './cirrus.js';
import { UPPER_AIR, TAU_IN, UPPER_WIND, LOW_AIR } from '../../../data/sfo_upper_air.js';
import { scrapField, SCRAP_MAX } from './scraps.js';

export const LUX_PER_UNIT = 133300 / 20;            // = js/three/renderer3.js LUX_PER_UNIT (unit definition, see above)
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];   // Rec. 709 luminance of linear sRGB
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DEG = Math.PI / 180;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------------------------------------ 1. clear-sky model
// js/env/atmo/sky_spectral.js (8 wavelength bins, single scattering + multiple scattering; the sky shader evaluates the same
// formulas). `mie` = aerosol scattering coefficient at 550 nm and sea level (1/m), from the clear-day air of the date
// (js/env/atmo/clear_day.js) unless ?aod= says otherwise. (Until December 2026: one Rayleigh coefficient per sRGB channel, mie
// 21e-6 and a constant 0.055 stand-in for multiple scattering; js/shaders/common.js, the renderer of live.html, keeps
// that sky: accepted divergence, docs/research/environment_impl.md §9.)
export { OZ_H, OZ_W } from './sky_spectral.js';

/** Sun transmittance from the camera to the top of the atmosphere (linear sRGB; the solar colour outside is not white:
 *  luminance 1, (1.09, 0.98, 0.96)). */
export const sunTransmittanceCPU = (sunDir, mie, camH = 30) => sunTransmittance(sunDir, { mie, h0: camH });

/** Mean sky radiance on a 32x16 equirect grid (up: cosine-weighted upper hemisphere; hz: the band 0 < d.y < 0.5). */
export function skyAmbientCPU(sunDir, mie, sunI, camH = 30) {
  const NX = 32, NY = 16; let up = [0, 0, 0], wu = 0, hz = [0, 0, 0], wh = 0;
  for (let y = 0; y < NY / 2; y++) for (let x = 0; x < NX; x++) {
    const th = (y + 0.5) / NY * Math.PI, phi = ((x + 0.5) / NX - 0.5) * 2 * Math.PI, sa = Math.sin(th);
    const d = [sa * Math.sin(phi), Math.cos(th), -sa * Math.cos(phi)];
    const col = skyRadiance(d, sunDir, { mie, h0: camH }).map(v => Math.max(0, v) * sunI); const w = d[1] * sa;
    for (let k = 0; k < 3; k++) up[k] += col[k] * w; wu += w;
    if (d[1] < 0.5) { for (let k = 0; k < 3; k++) hz[k] += col[k] * sa; wh += sa; }
  }
  return { up: up.map(v => v / wu), hz: hz.map(v => v / wh) };
}
/** Extinction of the clear air per linear-sRGB channel (1/m at sea level) for the haze between the camera and the scene:
 *  R (air), M (aerosol). The spectrum of the sunlight behind a pure air / aerosol path of FIT_M, integrated in the 8 bins,
 *  gives the effective coefficient of each channel (one coefficient per channel is exact at that length and within a few
 *  per cent from 0 to 60 km, tools/env/test_sky.mjs A-HAZE). */
const FIT_M = 20000;
export function hazeCoeffs(mie) {
  const C = coeffs(mie), ref = toRGB(C.R.map(() => 1)); const eff = (k) => { const T = toRGB(k.map(v => Math.exp(-v * FIT_M / 1000))); return T.map((v, i) => -Math.log(Math.max(v, 1e-9) / ref[i]) / FIT_M); };
  return { R: eff(C.R), M: eff(C.Me) };
}

/** Light terms of the clear-sky model (sky units): sun radiance colour, mean sky radiance up / horizon, and the
 *  horizontal illuminance split (beam on the horizontal, diffuse = π × sky-up luminance). */
export function modelLight(sunDir, mie, sunI) {
  const { up, hz } = skyAmbientCPU(sunDir, mie, sunI, 30);
  const T = sunTransmittanceCPU(sunDir, mie, 30);
  const sunColor = T.map(t => t * sunI);
  const beam = lum(sunColor) * Math.max(sunDir[1], 0), diffuse = Math.PI * lum(up);
  return { sunColor, skyUp: up, skyHorizon: hz, beam, diffuse, ghi: beam + diffuse };
}

// ------------------------------------------------------------------------------------------------ 2. C171 calibration
/** Scale of sunI so that the clear-sky model's global horizontal illuminance equals USNO Circular 171's clear-sky Sun
 *  term at this instant (spec §7.2, I on V). st = EnvState (natural.sun is C171 ÷ D; × D = clear). Below the elevation
 *  where C171's Sun term falls under 0.05 lx (deep nautical twilight, where C171 is outside its fitted range: "from the
 *  zenith down to nautical twilight") the factor of that limit is kept. Returns {k, modelLux, c171Lux}. */
export const CAL_MIN_LUX = 0.05;
export function sunCalibration(st, mie = airOf(st).mie, dir = null) {
  // dir: the Sun direction the sky model is evaluated at (renderer3: geometric below the horizon, look1-10)
  const c171 = st.natural.sun * st.natural.D;
  const m = modelLight(dir || st.sun.dir, mie, 20);
  const modelLux = m.ghi * LUX_PER_UNIT;
  let k = c171 > CAL_MIN_LUX && modelLux > 1e-6 ? c171 / modelLux : null;
  return { k: k == null ? null : clamp(k, 0.1, 10), modelLux, c171Lux: c171, mie };
}

// ------------------------------------------------------------------------------------------------ 3. clouds -> light
/** Cloud-adjusted light (spec §4.2, §4.5): the total horizontal illuminance is the clear value ÷ D (EnvState
 *  natural.D: 1 / Kasten–Czeplak, or 10 with TS/CB; I on 2nd); the beam keeps its clear radiance (the renderer's
 *  per-layer coverage maps remove it where a cloud is, their area mean = sunVisibleP); the diffuse sky takes the rest:
 *  π·skyUp' = E_clear / D − P·E_beam (≥ 0), and turns grey with the cloud cover (I). light = modelLight-like terms. */
export function cloudAdjust(light, st, Tf = 1, cl = null) {
  // Tf: the direct beam's transmittance through the fog / mist / VV obscuration (fogBeamT; review truth1-5): the beam lost
  // there goes to the diffuse sky, so the global horizontal illuminance stays C171 ÷ D (I)
  // cl: cloudLight() of the drawn layers, where it knows better than EnvState (thin cirrus)
  const P = cl ? cl.P : st.sunVisibleP != null ? st.sunVisibleP : 1, D = cl ? 1 / cl.kc : st.natural.D || 1;
  const sy = Math.max(0, st.sun.dir[1]);
  const beam = lum(light.sunColor) * sy, diff = Math.PI * lum(light.skyUp);
  const target = (beam + diff) / D;
  const diffT = Math.max(target - P * Tf * beam, 0.25 * diff / D);
  const s = diff > 1e-12 ? diffT / diff : 1;
  const grey = clamp(1 - P, 0, 1) * 0.8;   // overcast sky colour toward neutral (I)
  const tint = (c) => { const l = lum(c); return c.map(v => (v + (l - v) * grey) * s); };
  const skyUp = tint(light.skyUp), skyHorizon = tint(light.skyHorizon);
  const Eh = P * Tf * beam + Math.PI * lum(skyUp);
  return { ...light, skyUp, skyHorizon, ground: [Eh * 0.16 / Math.PI, Eh * 0.16 / Math.PI, Eh * 0.16 / Math.PI], P, D, ghi: Eh, beamT: Tf };
}
/** Direct-beam transmittance of the Sun / Moon through the NON-cloud render slabs (fog, mist, the VV obscuration: excess
 *  over the sky model's clear air) from the ground up at elevation elDeg; the cloud layers cut the beam through their
 *  own coverage maps (review truth1-5: under VV002 the Moon stayed the directional light at its clear-sky illuminance). */
export function fogBeamT(slabs, elDeg) {
  let tau = 0; for (const s of slabs || []) if (!s.isCloud) tau += slabExcess(s, slabAir(slabs)) * Math.max(0, s.y1 - s.y0);
  return Math.exp(-tau / Math.max(Math.sin(elDeg * DEG), 0.05));
}

// ------------------------------------------------------------------------------------------------ 4. night sky, Moon
/** Night-sky luminance (cd/m²): natural 174 µcd/m² ÷ D (Falchi et al. 2016, V) + artificial zenith luminance 3 mcd/m²
 *  × up to 10 under a low deck at night (Falchi Table 1 class, I; Kyba et al. 2011, V; applied to SFO, I), from
 *  EnvState.nightSky; in sky units as well. */
export function nightSkyLuminance(st) {
  const n = st.nightSky || { naturalCdM2: 0, artificialCdM2: 0 };
  const cd = n.naturalCdM2 + n.artificialCdM2;
  return { cdm2: cd, natural: n.naturalCdM2, artificial: n.artificialCdM2, units: cd / LUX_PER_UNIT };
}

export const MOON_DIST_KM = 384400;            // mean Earth–Moon distance (Meeus ch. 47), only for the Sun direction seen from the Moon
export const AU_KM = 149597870.7;              // IAU 2012
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Moon disc for the sky shader: direction, angular radius, disc basis (right, up: up = the zenith projected on the
 *  disc plane), the Sun direction seen from the Moon, and the luminance of its LIT part = C171's horizontal Moon
 *  illuminance (clear, i.e. × D) / sin(el) / (disc solid angle × lit fraction) (V via C171; the lit part is drawn
 *  uniformly bright, I). C171's illuminance falls much faster with the phase angle than the lit fraction (0.03 % of
 *  the full Moon's at 2.7 % lit), so by day a thin crescent is far below the luminance of the sky in front of it: it adds
 *  nothing visible, and the unlit part adds exactly nothing (no dark disc: the sky in front of the Moon is brighter than
 *  the Moon's night side). Until December 2026 the illuminance was spread over the whole disc. */
export function moonDisc(st) {
  const m = st.moon; const md = norm(m.dir);
  const rad = (m.angularDiameter || 0.52) / 2 * DEG;
  const up0 = [0, 1, 0]; let upv = [up0[0] - md[0] * md[1], up0[1] - md[1] * md[1], up0[2] - md[2] * md[1]];
  if (Math.hypot(...upv) < 1e-6) upv = [0, 0, -1];
  const up = norm(upv), right = norm(cross(md, up));
  const sd = st.sun.dir; const sm = norm([sd[0] * AU_KM - md[0] * MOON_DIST_KM, sd[1] * AU_KM - md[1] * MOON_DIST_KM, sd[2] * AU_KM - md[2] * MOON_DIST_KM]);
  const omega = 2 * Math.PI * (1 - Math.cos(rad));
  const elRad = Math.max(m.el, 0.5) * DEG;
  const Eclear = (st.natural.moon || 0) * (st.natural.D || 1);
  const lit = Math.max(m.lit != null ? m.lit : 1, 1e-3);
  const Lcd = Eclear / Math.sin(elRad) / (omega * lit);
  return { dir: md, rad, right, up, sunFromMoon: sm, cdm2: m.el > -1 ? Lcd : 0, units: m.el > -1 ? Lcd / LUX_PER_UNIT : 0, omega };
}

/** JS mirror of the sky shader's Moon shading (js/three/sky.js moonDiscNode): disc point (x, y) in units of the radius
 *  along (right, up); sphere normal n = x·right + y·up − √(1 − r²)·dir; lit where n·s > 0 (terminator ramp ±TERM). */
export const MOON_TERM = 0.02;
export function moonShade(D, x, y) {
  const r2 = x * x + y * y; if (r2 > 1) return 0;
  const z = Math.sqrt(1 - r2);
  const n = [x * D.right[0] + y * D.up[0] - z * D.dir[0], x * D.right[1] + y * D.up[1] - z * D.dir[1], x * D.right[2] + y * D.up[2] - z * D.dir[2]];
  return sstep(-MOON_TERM, MOON_TERM, dot(n, D.sunFromMoon));
}
/** Lit fraction of the disc and the bright-limb direction (deg from the disc's up, counter-clockwise as seen by the
 *  observer, i.e. towards the left = towards celestial east in the sense of a position angle) of the shader mirror. */
export function moonDiscStats(D, N = 200) {
  let lit = 0, area = 0, cx = 0, cy = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1; if (x * x + y * y > 1) continue;
    area++; const s = moonShade(D, x, y); lit += s; cx += s * x; cy += s * y;
  }
  // angle from up towards LEFT (= -right): atan2(-cx, cy)
  const ang = ((Math.atan2(-cx, cy) / DEG) % 360 + 360) % 360;
  return { litFraction: lit / area, brightLimbFromUpDeg: ang };
}

// ------------------------------------------------------------------------------------------------ 5. fog slabs
// The piecewise-constant σ(y) of spec §4.4 / §7.3 as sent to the shader (≤ MAX_SLABS slabs, sorted by y0), with the
// clear air of the day (js/env/atmo/clear_day.js: air and aerosol, each an exponential of the height) everywhere; a slab
// adds its extinction in excess of the clear air's surface value, so the total at the ground is the reported σ. A BKN cloud slab gets the extinction of its MEAN transmittance,
// T = (1 − own) + own·exp(−σc·L) (the deck has gaps; its look comes from the cloud planes), an OVC / VV slab σc itself.
// isCloud slabs are left out of the background (sky) transmittance unless the camera is inside them (the sky's clouds
// are drawn by the cloud layers); the clear air is already in the sky model's aerial perspective, so the background takes
// only the excess over it (I).
export const MAX_SLABS = 6, SIGMA_CLEAR = DEFAULT_AIR.sigma;   // SIGMA_CLEAR = js/env/state.js (the annual median clear day)
/** The clear air a slab list was built with (renderSlabs sets it), and a slab's extinction in excess of it. */
export const slabAir = (slabs) => (slabs && slabs.air) || DEFAULT_AIR;
export const slabExcess = (s, air) => (s.isCloud ? s.sigma : Math.max(0, s.sigma - air.sigma));
export function renderSlabs(st) {
  const out = [];
  const clouds = st.clouds || [];
  for (const s of (st.atm && st.atm.slabs) || []) {
    let sigma = s.sigma; const isCloud = /^cloud/.test(s.kind || '');
    if (isCloud && /BKN/.test(s.kind)) {
      const c = clouds.find(c => Math.abs(c.base - s.y0) < 0.5); const own = c ? c.own : 0.75; const L = Math.max(1, s.y1 - s.y0);
      sigma = -Math.log((1 - own) + own * Math.exp(-s.sigma * L)) / L;
    }
    const o = { y0: s.y0, y1: s.y1, sigma, isCloud, kind: s.kind }; if (s.horiz) o.horiz = s.horiz;
    out.push(o);
  }
  out.sort((a, b) => a.y0 - b.y0);
  const r = out.slice(0, MAX_SLABS); r.air = airOf(st); return r;
}
// ---- horizontal structure of the lowest slab (js/env/state.js horizontalFor; review truth1-6). Same functions in the
// shader (js/three/sky.js horizSigma): a patch mask from four incommensurate plane waves (deterministic, identical on CPU
// and GPU; wavelengths 290-640 m, I: spec "patch scale ~200-500 m"), cosine lobes ±45° about each sector direction seen
// from the station (ARP), a radial ramp over 500 m from r0, a height limit; the extra optical depth along a path is
// integrated with HORIZ_SAMPLES stratified samples over the path's part inside the slab.
export const PATCH_WAVES = [[640, 17, 0.3], [470, 74, 1.7], [380, 131, 4.1], [290, 166, 2.6]];   // [λ m, θ deg, φ rad]
export const PATCH_RAMP = 0.06, LOBE_RAMP_M = 500, HORIZ_SAMPLES = 8, PATCH_R_M = 1500, PATCH_FADE_M = 500;   // patches within 1.5-2 km of the ARP (around the station, I; js/env/state.js horizontalFor)
export function patchNoise(x, z) { let n = 0; for (const [l, t, f] of PATCH_WAVES) n += Math.sin(2 * Math.PI * (x * Math.cos(t * DEG) + z * Math.sin(t * DEG)) / l + f); return 0.5 + 0.125 * n; }
const thrCache = new Map();
/** Threshold of the patch mask smoothstep(thr ± PATCH_RAMP, n) whose area mean is `cover` (bisection on a 6 km grid). */
export function patchThreshold(cover) {
  const key = cover.toFixed(4); if (thrCache.has(key)) return thrCache.get(key);
  const N = 160, span = 6000, vals = new Float64Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) vals[j * N + i] = patchNoise(i / N * span - 3000 + 0.37, j / N * span - 3000 + 0.61);
  const mean = (thr) => { let m = 0; for (let k = 0; k < vals.length; k++) m += sstep(thr - PATCH_RAMP, thr + PATCH_RAMP, vals[k]); return m / vals.length; };
  let a = -0.2, b = 1.2; for (let it = 0; it < 50; it++) { const c = (a + b) / 2; if (mean(c) > cover) a = c; else b = c; }
  const thr = (a + b) / 2; thrCache.set(key, thr); return thr;
}
/** Patch mask in [0, 1] at world (x, z): the noise mask over the aerodrome (fading out beyond PATCH_R_M). */
export const patchMask = (x, z, thr) => sstep(thr - PATCH_RAMP, thr + PATCH_RAMP, patchNoise(x, z)) * (1 - sstep(PATCH_R_M, PATCH_R_M + PATCH_FADE_M, Math.hypot(x, z)));
/** Lobe weight of a sector lobe {az, r0} at world (x, z) seen from the station at the ARP (x east, z south). */
export function lobeWeight(L, x, z) {
  const r = Math.hypot(x, z); if (r < 1e-6) return L.r0 > 0 ? 0 : 1;
  const az = Math.atan2(x, -z) / DEG; const dd = ((az - L.az) % 360 + 540) % 360 - 180;
  const ang = Math.abs(dd) < 45 ? Math.cos(2 * dd * DEG) : 0;
  return ang * (L.r0 > 0 ? sstep(L.r0, L.r0 + LOBE_RAMP_M, r) : 1);
}
/** Extra extinction (m⁻¹) of the horizontal structure H at p over the slab's base σ0 (≥ clear air − σ0). */
export function horizDelta(H, sigma0, p, sigmaClear = SIGMA_CLEAR) {
  if (!H) return 0;
  let pd = 0; if (H.patch) { if (H._thr == null) H._thr = patchThreshold(H.patch.cover); pd = patchMask(p[0], p[2], H._thr) * (H.patch.sigma - sigma0); }
  let ld = 0; for (const L of H.lobes || []) if (p[1] < L.top) ld += lobeWeight(L, p[0], p[2]) * (L.sigma - sigma0);
  return Math.max(Math.max(pd, ld), Math.min(0, sigmaClear - sigma0));
}
/** Extra optical depth of the lowest slab's horizontal structure along a -> b (stratified samples over the part of the
 *  segment below the slab top). */
export function horizTau(slabs, a, b) {
  const S = slabs && slabs[0]; if (!S || !S.horiz) return 0;
  const y1 = S.y1, dy = b[1] - a[1];
  let s0 = 0, s1 = 1;
  if (Math.abs(dy) < 1e-9) { if (a[1] >= y1) return 0; }
  else { const sc = (y1 - a[1]) / dy; if (dy > 0) s1 = Math.min(1, sc); else s0 = Math.max(0, sc); }
  if (s1 <= s0) return 0;
  const L = Math.hypot(b[0] - a[0], dy, b[2] - a[2]) * (s1 - s0); let sum = 0;
  for (let k = 0; k < HORIZ_SAMPLES; k++) { const s = s0 + (s1 - s0) * (k + 0.5) / HORIZ_SAMPLES; sum += horizDelta(S.horiz, S.sigma, [a[0] + (b[0] - a[0]) * s, a[1] + dy * s, a[2] + (b[2] - a[2]) * s], slabAir(slabs).sigma); }
  return sum / HORIZ_SAMPLES * L;
}
/** Optical depth (550 nm) of a path a -> b through the clear air and the render slabs' excess over it, + the
 *  horizontal structure of the lowest slab. The light sprites (js/env/lighting/airfield.js, js/env/aircraft_lights.js)
 *  and the CPU mirror of the shader's fog use THIS function on renderSlabs(st): the scene and the lights see one σ field
 *  (spec §4.10; review truth1-3: the lights used the raw EnvState slabs). */
export function slabTau(slabs, a, b) {
  const air = slabAir(slabs);
  return opticalDepth(a, b, slabs.map(s => ({ y0: s.y0, y1: s.y1, sigma: slabExcess(s, air) })), 0) + clearTau(air, a, b) + horizTau(slabs, a, b);
}
/** JS mirror of the shader's fog: transmittance camera -> point and the apparent contrast of a black target against
 *  the fog-coloured horizon (Koschmieder: C = T when the background is the in-scatter colour; spec A-FOG). */
export const fogTransmittance = (slabs, cam, p) => Math.exp(-slabTau(slabs, cam, p));

// ------------------------------------------------------------------------------------------------ 6. cloud layers
// Per layer a density d(p) = smoothstep(thr − H, thr + H, n(p)), n = c(p/scale + off) + A·(c(7.3·p/scale + off2) − 0.5),
// c = the app's cloud texture (js/world/textures.js makeCloudTexture, 512² R8). thr is solved so that the AREA MEAN of
// d equals the layer's own coverage (JO 7900.5E summation amounts de-summed, EnvState clouds[].own; spec A-CLD) from
// the texture's histogram (both octaves independent: the distribution of n is the convolution of two copies).
export const CLOUD_RAMP = 0.08, CLOUD_DETAIL = 0.35, MAX_CLOUD_LAYERS = 6;
/** Histogram (256 bins, 0..1) of an 8-bit texture. */
export function histogram8(data) { const h = new Float64Array(256); for (let i = 0; i < data.length; i++) h[data[i]]++; for (let i = 0; i < 256; i++) h[i] /= data.length; return h; }
/** Distribution of n = c1 + A (c2 − 0.5) on a grid of NB bins over [−A/2, 1 + A/2]: {lo, step, p[]} */
export function detailDistribution(h, A = CLOUD_DETAIL, NB = 512) {
  const lo = -A / 2, hi = 1 + A / 2, step = (hi - lo) / NB; const p = new Float64Array(NB);
  for (let i = 0; i < 256; i++) { if (!h[i]) continue; const a = i / 255; for (let j = 0; j < 256; j++) { if (!h[j]) continue; const v = a + A * (j / 255 - 0.5); const b = Math.min(NB - 1, Math.max(0, Math.floor((v - lo) / step))); p[b] += h[i] * h[j]; } }
  return { lo, step, p };
}
/** Mean density for threshold thr. */
export function meanDensity(dist, thr, H = CLOUD_RAMP) { let m = 0; for (let b = 0; b < dist.p.length; b++) { if (!dist.p[b]) continue; const v = dist.lo + (b + 0.5) * dist.step; m += dist.p[b] * sstep(thr - H, thr + H, v); } return m; }
/** Threshold whose mean density is the target coverage (bisection; 0 -> above everything, 1 -> below everything). */
export function coverageThreshold(dist, cover, H = CLOUD_RAMP) {
  if (cover <= 0) return 2.0; if (cover >= 0.999) return -2.0;
  let a = dist.lo - H - 0.01, b = dist.lo + dist.p.length * dist.step + H + 0.01;
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (meanDensity(dist, m, H) > cover) a = m; else b = m; }
  return (a + b) / 2;
}
/** Layers for the renderer from EnvState.clouds (≤ 6, CLR above 12,000 ft not reported): base y, own coverage, drift, and how it is drawn:
 *  - tech 'cirrus' (base ≥ CIRRUS_FT): the ice-cloud field of js/env/atmo/cirrus.js, one for all high layers together (cover = their union),
 *    drifting with the wind at the height of the ice cloud (data/sfo_upper_air.js: the sounding of the day, else a mean westerly, I);
 *  - tech 'sheet': threshold, scale (texture period, m), opacity, slab (drawn as planes: base below SLAB_MAX_FT; else in the sky
 *    shader), drift = METAR surface wind, not amplified (spec §4.5, I). Thickness: EnvState value or 300 m (I).
 *  - tech 'scraps' (volumes = true, FEW / SCT below SLAB_MAX_FT, the lowest SCRAP_MAX of them): separate small volumes, js/env/atmo/scraps.js;
 *  beam = area mean of the direct light the layer lets through (the maps cut the beam where a cloud is). */
export const SLAB_MAX_FT = 5000, CIRRUS_FT = 18000, MIN_CLOUD_FT = 100;
/** Wind at the height of cirrus for an instant: {dir: unit vector [x, z] it blows towards, speed m/s, src}. */
export function cirrusWind(t) {
  const W = UPPER_AIR.find(w => t >= Date.parse(w.from) && t <= Date.parse(w.until)) || UPPER_WIND; const a = (W.fromTrue + 180) * DEG;
  return { dir: [Math.sin(a), -Math.cos(a)], speed: W.speed, src: W.src };
}
/** Drift [x, z] m/s of the low scraps: the surface wind of the report, but one wind for the whole time of a film (data/sfo_upper_air.js LOW_AIR):
 *  their place is drift x scene time, so a new report with another wind would move all of them at once. Where no such time is stored, the
 *  renderer keeps them in place when the wind changes (js/env/atmo/scraps.js carryOver). */
export function lowWind(t, reported) {
  const W = LOW_AIR.find(w => t >= Date.parse(w.from) && t <= Date.parse(w.until)); if (!W) return reported;
  const a = (W.fromTrue + 180) * DEG, d = [Math.sin(a) * W.speed, -Math.cos(a) * W.speed]; return Math.hypot(d[0] - reported[0], d[1] - reported[1]) < 1.5 ? d : reported;   // (another wind set by hand, ?metar=, stays)
}
const fields = new Map();
export function cloudLayers(st, dist, { cirN = CIR_N, volumes = false, clearFew = false } = {}) {
  // a layer based below 100 ft (e.g. 'FG BKN000') is the fog's partial obscuration, not a cloud: the fog slab draws it
  // (JO 7900.5E 9.3 / spec §4.4 'FG without VV', I)
  const L = (st.clouds || []).filter(c => c.base != null && c.baseFt >= MIN_CLOUD_FT).sort((a, b) => a.base - b.base).slice(0, MAX_CLOUD_LAYERS);
  const high = L.filter(c => c.baseFt >= CIRRUS_FT); const mu0 = Math.max(Math.sin((st.sun && st.sun.el > 0 ? st.sun.el : st.moon && st.moon.el > 0 ? st.moon.el : 30) * DEG), 0.05);   // the Sun, at night the Moon
  // clearFew (phones: no volumes): a low FEW layer drawn as a sheet with holes would lie over the field, where the placement rule of js/env/atmo/scraps.js keeps it clear: left out
  let nVol = 0; const out = L.filter(c => c.baseFt < CIRRUS_FT && !(clearFew && c.cover === 'FEW' && c.baseFt < SLAB_MAX_FT && c.kind !== 'CB' && c.kind !== 'TCU')).map((c, i) => {
    if (volumes && nVol < SCRAP_MAX && c.baseFt < SLAB_MAX_FT && (c.cover === 'FEW' || c.cover === 'SCT') && c.kind !== 'CB' && c.kind !== 'TCU') {
      const key = [c.cover, c.base, c.own, c.thickness, nVol].join(','); if (!fields.has(key)) { if (fields.size > 6) fields.clear(); fields.set(key, scrapField({ cover: c.cover, baseY: c.base, own: c.own, thickness: c.thickness }, nVol)); } const field = fields.get(key); nVol++;
      return { i, tech: 'scraps', key, cover: c.cover, baseY: c.base, baseFt: c.baseFt, resFt: c.resFt, own: c.own, thr: 0, kind: c.kind, thickness: 0, slab: false, field, drift: lowWind(st.tEnv, c.drift || [0, 0]), beam: 1 - field.alphaMean };
    }
    const kind = c.kind, own = clamp(c.own, 0, 1), thr = coverageThreshold(dist, own);
    const scale = kind === 'mid' ? 7000 : (c.cover === 'FEW' || c.cover === 'SCT') ? 2600 : 4200; // texture period (m): cell sizes, I
    return { i, tech: 'sheet', cover: c.cover, baseY: c.base, baseFt: c.baseFt, resFt: c.resFt, own, thr, scale, opacity: 1, kind, beam: 1 - own,
      thickness: c.thickness != null ? c.thickness : 300, slab: c.baseFt < SLAB_MAX_FT, drift: c.drift || [0, 0], off: [0.137 * (i + 1), 0.291 * (i + 1)] };
  });
  if (high.length) {
    const c = high[0], own = 1 - high.reduce((p, h) => p * (1 - clamp(h.own, 0, 1)), 1), W = cirrusWind(st.tEnv); const S = solveCirrus(cirrusTexture(11, cirN), own, TAU_IN);
    const mean = (f) => S.tau.reduce((a, t) => a + f(t), 0) / S.tau.length; const beam = mean(t => beamT(t, mu0)), total = mean(t => totalT(t, mu0));
    // on the ground the direct light varies more than the irradiance (what the beam loses under a denser part mostly arrives there as
    // diffuse light), but the diffuse light is drawn uniform: the shadow map carries the part of the contrast that the irradiance has
    // (regression of the total on the direct transmittance over the field; the area mean stays `beam`)
    const vb = mean(t => (beamT(t, mu0) - beam) ** 2), contrast = vb > 1e-9 ? clamp(mean(t => (beamT(t, mu0) - beam) * (totalT(t, mu0) - total)) / vb / 0.88, 0, 1) : 1;
    out.push({ i: out.length, tech: 'cirrus', cover: high.length > 1 ? high.map(h => h.cover).join('+') : c.cover, baseY: c.base, baseFt: c.baseFt, resFt: c.resFt, own, thr: S.thr, gain: S.gain, kind: 'cirriform', thickness: 0, slab: false,
      along: W.dir, drift: W.dir.map(v => v * W.speed), windSrc: W.src, tauMean: mean(t => t), beam, total, contrast });
  }
  return out;
}
/** What the drawn layers do to the light, where thin cloud is among them (cirrus lets most of the light through; EnvState counts
 *  every layer as opaque): P = area mean of the beam's transmittance, kc = global horizontal irradiance / clear sky. The other
 *  layers keep the law of EnvState (Kasten & Czeplak 1980 on their joint cover). null = no such layer: EnvState's numbers hold. */
export function cloudLight(layers, st) {
  if (!layers || !layers.some(l => l.tech !== 'sheet') || (st.natural && st.natural.D >= 9.9)) return null;
  let P = 1, open = 1, kc = 1; for (const l of layers) { P *= l.beam; if (l.tech === 'cirrus') kc *= l.total; else open *= l.tech === 'sheet' ? 1 - l.own : l.beam; }
  return { P, kc: kc * Math.max(0.25, 1 - 0.75 * Math.pow(1 - open, 3.4)) };
}
/** Light at the height y of the cirrus (sky units): sun = the beam, amb = diffuse light the ice scatters down (mean sky above; the ground's
 *  share is added by the renderer), share = radiance of the sky above y / of the whole sky below it, in one direction (mean of five at
 *  35 deg; per channel): times the transmittance of the air underneath, the part of the seen sky colour that lies behind the cloud. */
export function cirrusLight(sunDir, mie, sunI, y) {
  const o = { mie, h0: y }, el = 35 * DEG, s = [0, 0, 0], g = [0, 0, 0]; const az0 = Math.atan2(sunDir[0], sunDir[2]);
  for (const a of [70, 110, 180, 250, 290]) { const d = [Math.cos(el) * Math.sin(az0 + a * DEG), Math.sin(el), Math.cos(el) * Math.cos(az0 + a * DEG)], L = skyRadiance(d, sunDir, o), L0 = skyRadiance(d, sunDir, { mie }); for (let k = 0; k < 3; k++) { s[k] += L[k] / 5 * sunI; g[k] += L[k] / Math.max(L0[k], 1e-12) / 5; } }
  return { sun: sunTransmittance(sunDir, o).map(v => v * sunI), share: g.map(v => clamp(v, 0, 1)), amb: s.map(v => v * 0.8) };
}

// ------------------------------------------------------------------------------------------------ 7. A-SUN render half
/** Shadow azimuth (deg, compass) cast by a vertical pole under the directional light with direction dir (towards the
 *  light, x east, y up, z south): the shadow points away from the light. */
export function shadowAzimuth(dir) { const a = Math.atan2(-dir[0], dir[2]) / DEG; return (a % 360 + 360) % 360; }
