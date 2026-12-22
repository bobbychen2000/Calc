// Upper air over SFO for the cirrus (js/env/atmo/cirrus.js): wind at the height of the ice cloud, optical depth. Numbers printed by
// tools/env/fetch_cirrus_obs.py from the measurements named below (sources, queries, SHA-256: docs/ATTRIBUTION.md).
export const TAU_AREA = 0.44;   // area mean optical depth (clear parts count 0), GOES-18 CODC, within 40 km of SFO, 8 Nov 2026 20:46-21:26Z
export const TAU_IN = 0.63;     // the same over the covered part of a BKN layer (0.70 of the sky): used for every cirrus layer (I on other days)
export const KC_OBS = 0.936;    // measured surface irradiance / clear sky (GOES-18 DSRF), 21:10Z
export const UPPER_WIND = { fromTrue: 260, speed: 20, src: 'inf' };   // no sounding stored for the instant: a mean westerly (I)
// Wind the low scraps drift with (js/env/atmo/sky_model.js lowWind): one for the whole recording, not one per report. METAR KSFO 082055Z 06004KT, in force for most of it
// (081955Z: 06005KT; the airport's 5-minute observations 20:45-21:25Z: 030-060 at 3-5 kt)
export const LOW_AIR = [{ from: '2026-11-08T20:00:00Z', until: '2026-11-08T21:55:00Z', fromTrue: 60, speed: 4 * 0.514444, src: 'obs' }];
export const UPPER_AIR = [   // Oakland (72493) soundings: mean wind where the air is within 10 % of ice saturation (9.3-13.0 km), the layer that can carry the cirrus
  { from: '2026-11-08T18:00:00Z', until: '2026-11-09T06:00:00Z', fromTrue: 244, speed: 20.7, src: 'obs' },
];
