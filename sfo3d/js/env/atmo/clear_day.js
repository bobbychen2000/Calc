// Clear-day air over the Bay: what "10SM" (10 statute miles OR MORE, the ASOS reporting limit) leaves open.
// A METAR visibility below 10 SM is a measurement and is used as reported. "10SM" / "P6SM" are lower bounds: 16 km would
// hide the East Bay hills (20 km) and Mount Diablo (50 km) on days when both are plainly visible from the airport. For
// those reports the haze is that of a typical cloud-free day of the month, from sun-photometer measurements:
//   AERONET Version 3 Level 2.0 daily averages, site NASA_Ames (37.42 N 122.06 W, 35 km SE of SFO), 26 Mar 2007 -
//   21 Nov 2025, 1,916 days with a valid 500 nm channel: monthly medians of the aerosol optical depth at 550 nm
//   (500 nm value moved with the day's 440-870 nm Angstrom exponent), median exponent 0.99 (measured, M; query, date and
//   SHA-256 in docs/ATTRIBUTION.md, tools/env/fetch_sky_refs.py; aerosol data credit: AERONET and the site PIs)
// INFERRED (I): that the day shown is a median day, that the site stands for SFO, and that the aerosol fills an
// exponential layer of 1,200 m scale height (surface extinction = AOD / 1,200 m). EnvState marks the resulting
// visual range as src 'inf'. ?aod=<value> overrides the optical depth (js/three/renderer3.js).
import { HM, HR, MIE_EXT } from './sky_spectral.js';

export const AOD550_MONTH = [0.0506, 0.0522, 0.0625, 0.0958, 0.0850, 0.0733, 0.0809, 0.0848, 0.0728, 0.0545, 0.0470, 0.0482];
export const TAU_R550 = 0.0971;                       // Rayleigh optical depth at 550 nm (Bodhaine et al. 1999)
export const KOSCHMIEDER = 3.912;                     // ln(1 / 0.02): a black target at the visual range keeps 2 % contrast
const DAY = 86400e3;
/** Median clear-day AOD at 550 nm for an instant (ms, UTC): monthly medians, linear between the middles of the months, in steps
 *  of 0.001 (so the sky tables are rebuilt at most about once a day of simulated time). */
export function clearDayAOD(t) {
  const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth(); const mid = (k) => (Date.UTC(y, k, 1) + Date.UTC(y, k + 1, 1)) / 2;
  const k0 = t < mid(m) ? m - 1 : m, a = mid(k0), b = mid(k0 + 1), u = (t - a) / (b - a); const A = AOD550_MONTH[(k0 + 12) % 12], B = AOD550_MONTH[(k0 + 13) % 12];
  return Math.round((A + (B - A) * u) * 1000) / 1000;
}
/** Clear air for an aerosol optical depth: mie = scattering coefficient of the sky model (1/m, sea level, 550 nm), sigmaR /
 *  sigmaM = extinction at the surface of air / aerosol, sigma their sum, visualRangeM (Koschmieder, 2 % contrast). */
export function clearAirFromAOD(aod) {
  const sigmaM = aod / HM, sigmaR = TAU_R550 / HR, sigma = sigmaR + sigmaM;
  return { aod, mie: sigmaM / MIE_EXT, sigmaR, sigmaM, sigma, visualRangeM: KOSCHMIEDER / sigma, src: 'inf', basis: 'AERONET NASA_Ames monthly median AOD' };
}
export const clearDayAir = (t) => clearAirFromAOD(clearDayAOD(t));
/** Air of an EnvState (st.atm.clearAir), or the annual median day when there is none. */
export const DEFAULT_AIR = clearAirFromAOD(0.067);
export const airOf = (st) => (st && st.atm && st.atm.clearAir) || (st && st.tEnv != null ? clearDayAir(st.tEnv) : DEFAULT_AIR);
/** Path integral of exp(-h / H) over the straight segment ya -> yb of length L (m); heights below sea level count as 0. */
export function expPath(ya, yb, L, H) {
  const a = Math.max(ya, 0), b = Math.max(yb, 0), d = b - a; if (Math.abs(d) < 0.01 * H) return L * Math.exp(-(a + b) / 2 / H);
  return L * (Math.exp(-a / H) - Math.exp(-b / H)) * H / d;
}
/** Optical depth (550 nm) of the clear air along a -> b. */
export function clearTau(air, a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return air.sigmaR * expPath(a[1], b[1], L, HR) + air.sigmaM * expPath(a[1], b[1], L, HM);
}
