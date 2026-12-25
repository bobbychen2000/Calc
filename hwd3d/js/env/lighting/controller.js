// Who switches the lights of the field, and how bright (phase 4, W3; docs/phase4_design.md 6.3). Pure functions, no DOM: node tools/signs/test_signs.mjs.
// The same order as sfo3d/js/env/lighting/controller.js @ a967f9b (from the tower's point of view: FAA JO 7110.65 chapter 3 section 4), with Hayward's systems: medium-intensity lights of three
// steps, VASI, PAPI, end lights, and a branch for the hours without a tower. Read on 2026-12-25 (addresses and check sums: data/signs/SOURCES.json):
//   JO 7110.65  3-4-10, 3-4-14, TBL 3-4-10   runway edge lights: sunset to sunrise, by day below 2 SM. By night step 3 below 1 SM, 2 from 1 to 3 SM, 1 above; by day step 3 below 2 SM
//               3-4-2, TBL 3-4-1             end lights (REIL) with the runway's lights: by night 3 below 1 SM, 2 from 1 to 3, 1 from 3 SM; by day 3 below 2 SM, 2 to 5 SM
//               3-4-3, TBL 3-4-2             VASI always for the end in use, high by day, low by night
//               TBL 3-4-11                   taxiway lights: by night step 1, step 2 below 1 SM; by day step 3 below 1 SM
//               3-4-18                       beacon: sunset to sunrise; by day with the ceiling below 1,000 ft or the visibility below 3 SM
//   AC 150/5345-28H 3.3.6                    PAPI always on, day and night by its own photocell; night 20 % (or 5 %)
//   NASR LGT_SKED, Chart Supplement          "WHEN ATCT CLSD MIRL RWY 10R/28L PRESET LOW INTST; TO INCREASE INTST ACTVT - CTAF. WHEN ATCT CLSD VASI RWY 10R & 28L OPER SS-SR; PAPI RWY 10L & 28R,
//                                            REIL RWY 10R & 28L UNAVBL." 10L/28R is closed then. Beacon SS-SR.
// Inferred: both runways count as in use while the tower is open (the rule would let the tower switch the lights off between movements); taxiway lights by night at step 1 when the tower is closed
// (no remark in NASR); nobody clicks the lights up over the radio; the windsock's lamps with sunset; REIL at the end that lands.
export const STEP_PCT = { 0: 0, 1: 10, 2: 30, 3: 100 };              // AC 150/5340-30J, three-step regulator of medium intensity
export const REIL_CD = { 0: 0, 1: 300, 2: 1500, 3: 15000 };          // AC 150/5345-51B Table 1, style E (the style at Hayward: inf)
export const PAPI_NIGHT_PCT = 20;
export const TOWER_HOURS = [7, 21];                                   // local, NASR ATC_BASE
export const SYSTEMS = ['MIRL 10R/28L', 'MIRL 10L/28R', 'REIL 10R', 'REIL 28L', 'VASI 10R', 'VASI 28L', 'PAPI 10L', 'PAPI 28R', 'taxiway', 'distance signs', 'beacon', 'windsock'];

/** Tower open (0700-2100 local) at epoch ms, local time from Intl (America/Los_Angeles, with summer time). */
export function towerOpenAt(ms) {
  if (!(ms > 0)) return true;
  try { const h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hour12: false }).format(new Date(ms)) % 24; return h >= TOWER_HOURS[0] && h < TOWER_HOURS[1]; } catch (e) { return true; }
}
/** night: sunset to sunrise; vis: visibility (SM); ceil: ceiling (ft) or null; open: tower open; ends: landing ends in use (Set or array); papiNight: the PAPI's photocell.
 *  -> { system: { on, step, pct (share of full brightness, 0..100) } } */
export function controller({ night, vis = 10, ceil = null, open = true, ends = ['28L', '28R'], papiNight = night }) {
  const E = new Set(ends), o = {}, set = (k, step, pct = STEP_PCT[step]) => { o[k] = { on: pct > 0, step, pct }; };
  const step = night ? (vis < 1 ? 3 : vis < 3 ? 2 : 1) : vis < 2 ? 3 : 0;
  if (open) {
    set('MIRL 10R/28L', step); set('MIRL 10L/28R', step);
    const reil = !step ? 0 : night ? step : vis < 2 ? 3 : 2; for (const e of ['10R', '28L']) set('REIL ' + e, E.has(e) ? reil : 0, E.has(e) ? REIL_CD[reil] / REIL_CD[3] * 100 : 0);
    for (const e of ['10R', '28L']) set('VASI ' + e, E.has(e) ? (night ? 1 : 3) : 0, E.has(e) ? (night ? 10 : 100) : 0);
    for (const e of ['10L', '28R']) set('PAPI ' + e, papiNight ? 1 : 3, papiNight ? PAPI_NIGHT_PCT : 100);
    set('taxiway', night ? (vis < 1 ? 2 : 1) : vis < 1 ? 3 : 0);
  } else {
    set('MIRL 10R/28L', night ? 1 : 0); set('MIRL 10L/28R', 0); set('REIL 10R', 0); set('REIL 28L', 0);
    for (const e of ['10R', '28L']) set('VASI ' + e, night ? 1 : 0); for (const e of ['10L', '28R']) set('PAPI ' + e, 0); set('taxiway', night ? 1 : 0);
  }
  set('distance signs', o['MIRL 10R/28L'].step, o['MIRL 10R/28L'].on ? 100 : 0);                                       // AC 150/5340-18H: lit with the edge lights, no visible change between the steps
  set('beacon', 1, night || (open && (vis < 3 || (ceil != null && ceil < 1000))) ? 100 : 0); set('windsock', 1, night ? 100 : 0);
  return o;
}
/** The inputs from an EnvState (js/env/state.js) */
export function controllerInputs(env) {
  const d = (env && env.wx && env.wx.decoded) || {}, v = d.visibility, arr = env && env.runway && env.runway.arr ? Object.keys(env.runway.arr) : [];
  return { night: !!(env && env.towerNight), vis: v && v.sm != null ? v.sm * (v.prefix === 'M' ? 0.99 : 1) : 10, ceil: d.ceiling_ft ?? null, open: towerOpenAt(env && env.tEnv), ends: arr.length ? arr : ['28L', '28R'], papiNight: env && env.photocell ? !!env.photocell.papiNight : !!(env && env.towerNight) };
}
export function controllerFromEnv(env) { const inputs = controllerInputs(env); return { inputs, out: controller(inputs) }; }
export function controllerHud(c) { return (c.inputs.open ? 'tower open' : 'tower closed') + ' · ' + Object.entries(c.out).map(([k, v]) => `${k} ${v.on ? (v.step ? 'st' + v.step + ' ' : '') + Math.round(v.pct) + '%' : 'off'}`).join(' · '); }

/** Brightness of the systems over time: a circuit comes on with a short ramp, one circuit after the other (nobody throws one switch for the whole field) [inf: 0.9 s, up to 2.4 s apart].
 *  After a jump of the clock, or on a frozen clock, the lamps stand at their new value at once. */
export class LampLevels {
  constructor() { this.v = new Map(); this.t = null; this.sky = null; this.skyAt = 0; }
  /** t: seconds of the picture; out: the controller's systems; sky: the time of the sky in ms, if known. When the sky jumps (another hour is chosen, a still picture), no lamp is caught half way */
  update(t, out, sky = null) {
    let dt = this.t === null ? -1 : t - this.t; this.t = t; let k = 0;
    if (sky !== null && sky !== this.sky) { if (this.sky === null || Math.abs((sky - this.sky) / 1000 - (t - this.skyAt)) > 90) dt = -1; this.sky = sky; this.skyAt = t; }
    for (const [s, o] of Object.entries(out)) {
      const q = this.v.get(s) || { x: o.pct / 100, to: o.pct / 100, from: o.pct / 100, at: -1 }, to = o.pct / 100; this.v.set(s, q);
      if (to !== q.to) { q.from = q.x; q.to = to; q.at = t + 0.3 * (k * 5 % 9); }
      k++; if (dt <= 0 || dt > 2) { q.x = q.to; q.at = -1; continue; }
      if (q.at >= 0) { const u = Math.min(1, Math.max(0, (t - q.at) / 0.9)); q.x = q.from + (q.to - q.from) * u * u * (3 - 2 * u); if (u >= 1) q.at = -1; } else q.x = q.to;
    }
  }
  of(s) { const q = this.v.get(s); return q ? q.x : 0; }
}
