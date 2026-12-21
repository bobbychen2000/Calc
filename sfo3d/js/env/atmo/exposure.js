// Exposure for the new renderer (environment spec §8): metering of the HDR frame, EV100, adaptation, clamp and
// compensation, the display calibration and the pre-exposure scale. Pure ES module (no DOM): js/three/renderer3.js
// calls it with a small luminance readback of the frame; tools/env/test_sky.mjs checks it (A-EXP unit half).
//
//   EV100 = log2(L_avg · 100 / K), K = 12.5 (reflected-light meter constant; Frostbite PBR §5.1, ISO 2720) — V
//   exposure = 1 / (1.2 · 2^EV100) (saturation-based sensitivity, Frostbite listing 26-27) — V
//   metering: log-average, centre-weighted, excluding the top 2 % and the bottom 50 % of pixels (Filament "Automatic
//     exposure": histogram method) — V method, I parameters
//   adaptation: L += (L_new − L)(1 − e^(−Δt/τ)), τ 1.5 s brightening, 3.5 s darkening (Filament / Pattanaik 2000:
//     τ ≈ 1-2 s / 3-4 s) — V form, I values; snap on camera cuts and environment changes
//   clamp EV100 ∈ [2, 16] (sun_night §6.3, I), and a compensation darkening below Sun −4° (spec §8 "so night stays
//     night and lights bloom", I, QA-tuned): the lower clamp rises to EV_NIGHT_FLOOR at Sun ≤ −10°.
import { LUX_PER_UNIT, sstep } from './sky_model.js';

export const K_METER = 12.5, EV_MIN = 2, EV_MAX = 16;
export const TAU_UP = 1.5, TAU_DOWN = 3.5;
export const EXCL_LOW = 0.50, EXCL_HIGH = 0.02;
// Night floor of the clamp: EV100 4.6 = the spec's floodlit-apron target (54 lx on 18 % grey; spec §8 table, M):
// at night an average darker than a floodlit apron is not brightened further (I).
export const EV_NIGHT_FLOOR = 4.6;
// Display calibration (I): the reviewed day grade of the new renderer (engine track round 2: DAY_GAIN 0.80 × the
// app's 0.45 = exposure 0.36 in sky units at the snapshot, whose natural target is EV100 15.0, spec §10) is kept:
// exposure = DISPLAY_K · LUX_PER_UNIT / (1.2 · 2^EV100) with DISPLAY_K = 0.36 · 1.2 · 2^15 / LUX_PER_UNIT = 2.12.
export const DISPLAY_K = 0.36 * 1.2 * Math.pow(2, 15.0) / LUX_PER_UNIT;
// Meter bias (M + I): the meter averages the brighter half of the geometry (sunlit concrete, white fuselages), so at
// the reference view (gate B26, snapshot, the view the reviewed grade was tuned on) it reads 15.68 where the natural
// 18 % grey target is 14.98 (run 3, docs/research/environment_impl.md §3.4). The bias is taken off the metered value
// before the clamp, so the reference view keeps the reviewed exposure 0.36 and the night clamp is unchanged.
export const METER_BIAS = 0.68;
// Incident-light bound (close-out round 3, env-4 / env-16; I): by day the reflected-light reading may deviate from the
// incident reading of the natural illuminance (EnvState exposure.ev100Target: 18 % grey under E, spec §10 / §11.3
// A-EXP "within ±1 EV of the §10 target by day") by at most INCIDENT_SPAN EV. A reflected meter is fooled by the frame's
// content: the marine-layer tower view (white roofs, albedo ~0.7, fill the frame) metered +1.96 EV over the target
// (+1.28 after the bias) while its geometry was lit at exactly the target illuminance (π × 1,948 cd/m² / 0.7 ≈ 8,700 lx
// = the §10 E), and an interior view (the tower cab, buildings fix2 doubt 0) metered the dark interior and clipped the
// windows. A photographer's incident reading does not depend on the frame; within ±1 EV of it the meter still adapts
// to the view. The bound is blended in with the Sun from INCIDENT_EL[0] to INCIDENT_EL[1] (deg, true elevation): at
// twilight and night the artificial light and the clamp rule (§8), as before.
//
// Low Sun (environment_impl.md §9.7; I): the target above is for a HORIZONTAL surface, but with the Sun 11 deg up a wall, a fuselage
// or a fin facing it gets 3.5 times the light of the ground, and white paint and dark blue fins were overexposed by a stop. An
// incident meter's dome averages both, so by day the target moves up by domeShift = log2(mean of the horizontal and the
// Sun-facing vertical illuminance / horizontal), 1.2 EV in the film of 8 Nov 23:56Z, 0.3 EV at Sun 33 deg, 0 above ~50 deg and under
// cloud: the upper bound follows it, and a reading below it is pulled DOME_PULL of the way (inside the shift only, so
// every scene without a low direct Sun keeps its exposure).
export const INCIDENT_SPAN = 1.0, INCIDENT_EL = [0, 6], DOME_PULL = 0.7, DOME_GROUND = 0.13;
/** EV100 between the incident reading on the horizontal and that of a dome; direct = beam's share of the horizontal illuminance. */
export function domeShift(sunElDeg, direct) {
  if (!(direct > 0) || !(sunElDeg > 0)) return 0;
  const v = direct / Math.tan(sunElDeg * Math.PI / 180) + (1 - direct) / 2 + DOME_GROUND / 2;   // E_vertical / E_horizontal
  return Math.log2(Math.max(1, (1 + v) / 2));
}
export function incidentBound(ev, evTarget, sunElTrue, dome = 0) {
  if (!(evTarget > -50) || !isFinite(ev)) return ev;
  const w = sstep(INCIDENT_EL[0], INCIDENT_EL[1], sunElTrue);
  let b = Math.min(evTarget + dome + INCIDENT_SPAN, Math.max(evTarget - INCIDENT_SPAN, ev));
  b += DOME_PULL * Math.min(dome, Math.max(0, evTarget + dome - b));
  return ev + (b - ev) * w;
}

export const ev100FromLuminance = (Lcd) => Math.log2(Math.max(Lcd, 1e-9) * 100 / K_METER);
export const luminanceFromEV100 = (ev) => Math.pow(2, ev) * K_METER / 100;
/** Exposure (multiplier of sky-unit radiance -> display-referred input of the tone mapper) for an EV100. */
export const exposureForEV = (ev) => DISPLAY_K * LUX_PER_UNIT / (1.2 * Math.pow(2, ev));
export const evForExposure = (x) => Math.log2(DISPLAY_K * LUX_PER_UNIT / (1.2 * x));

/** Meter a w×h array of luminances (sky units, linear): centre-weighted log average of the pixels between the 50th
 *  and the 98th percentile (of the pixels not in `exclude`: renderer3 leaves the sky out, I). Weight = 1 + 2·(1 − r²) inside the inscribed ellipse (r = normalised distance from the
 *  centre), 1 outside (I). Returns {Lcd, ev100, n}. */
export function meter(lumUnits, w, h, exclude = null) {
  const n0 = w * h; const idx = [];
  for (let i = 0; i < n0; i++) if (!exclude || !exclude[i]) idx.push(i);
  const n = idx.length;
  idx.sort((a, b) => lumUnits[a] - lumUnits[b]);
  const i0 = Math.floor(n * EXCL_LOW), i1 = Math.max(i0 + 1, Math.ceil(n * (1 - EXCL_HIGH)));
  let s = 0, ws = 0;
  for (let k = i0; k < i1; k++) {
    const i = idx[k]; const x = (i % w + 0.5) / w * 2 - 1, y = (Math.floor(i / w) + 0.5) / h * 2 - 1; const r2 = x * x + y * y;
    const wt = 1 + 2 * Math.max(0, 1 - r2);
    s += wt * Math.log2(Math.max(lumUnits[i], 1e-12) * LUX_PER_UNIT); ws += wt;
  }
  const Lcd = ws > 0 ? Math.pow(2, s / ws) : 1e-9;
  return { Lcd, ev100: ev100FromLuminance(Lcd), n: i1 - i0 };
}
/** Lower clamp of EV100 for a true Sun elevation (deg). */
export const evLow = (sunElTrue) => EV_MIN + (EV_NIGHT_FLOOR - EV_MIN) * sstep(-4, -10, sunElTrue);
/** Clamped EV100. */
export const clampEV = (ev, sunElTrue) => Math.min(EV_MAX, Math.max(evLow(sunElTrue), ev));
/** One adaptation step of the metered luminance (cd/m²) over dt seconds; snap = true jumps. */
export function adapt(Lprev, Lnew, dt, snap = false) {
  if (snap || !(Lprev > 0)) return Lnew;
  const tau = Lnew > Lprev ? TAU_UP : TAU_DOWN;
  // in log space (perceptual), the same exponential form
  const a = 1 - Math.exp(-Math.max(0, dt) / tau);
  return Math.pow(2, Math.log2(Lprev) + (Math.log2(Lnew) - Math.log2(Lprev)) * a);
}
/** Pre-exposure (Filament): the scale applied to every emitter before shading so that the half-float frame holds
 *  display-range values (night: the 0.0005 lx floor is 7.5e-8 sky units, below the half-float normal range 6.1e-5).
 *  A power of two near the exposure, changed only when it is off by more than 2 stops (TRAA history and the bloom mips
 *  then see one scale step at a time). */
export function preExposure(prev, expo) {
  const want = Math.pow(2, Math.round(Math.log2(Math.max(expo, 1e-6))));
  if (!(prev > 0)) return want;
  return Math.abs(Math.log2(expo / prev)) > 2 ? want : prev;
}
