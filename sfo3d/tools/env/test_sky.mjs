// Environment step 3-4 unit gates (docs/research/environment_spec.md §11.3; docs/research/environment_impl.md §3):
// the numeric halves of A-SUN (render: shadow azimuth, the drawn Sun disc at sunset), A-MOON, A-EXP, A-FOG, A-CLD,
// A-RAIN, A-WET, A-LTG, run on the JS mirrors of the new renderer's shader formulas (js/env/atmo/*.js) with the
// EnvState of the 14 real-weather presets. No GPU. Usage: node tools/env/test_sky.mjs [GATE ...]
import { buildEnvState } from '../../js/env/state.js';
import { ENV_PRESETS, presetById, presetRunway } from '../../js/env/presets.js';
import { skyState, sunPosition, SFO } from '../../js/env/ephemeris.js';
import { rng } from '../../js/math.js';
import * as SM from '../../js/env/atmo/sky_model.js';
import * as EX from '../../js/env/atmo/exposure.js';
import * as WX from '../../js/env/atmo/weather_fx.js';
import * as SCR from '../../js/env/atmo/scraps.js';
import { wgs84ToWorld } from '../../js/geo.js';
import { skyRadiance, HR, HM, Re as RE } from '../../js/env/atmo/sky_spectral.js';
import fs from 'fs';
import zlib from 'zlib';
import * as CIR from '../../js/env/atmo/cirrus.js';
import { TAU_IN, TAU_AREA, KC_OBS } from '../../data/sfo_upper_air.js';

const want = new Set(process.argv.slice(2));
const run = (g) => !want.size || want.has(g);
let fails = 0, checks = 0; const out = {};
const ok = (c, msg) => { checks++; if (!c) { fails++; console.log('FAIL ' + msg); } return c; };
const env = (id, extra = {}) => { const p = presetById(id); return buildEnvState(Date.parse(p.time_utc), { mode: 'snapshot', overridden: true, reports: [p.metar], live: true, rwyOverride: presetRunway(p), groundY: 3, ...extra }); };
const f = (x, n = 3) => Number(x).toFixed(n);

// ------------------------------------------------------------------------------------------------ A-SUN (render half)
if (run('A-SUN')) {
  const r = {};
  // 1. a vertical pole's shadow under the renderer's light (the renderer takes EnvState sun.dir unchanged: renderer3
  //    setSun(L.sunDir), L.sunDir = env.sunDir = EnvState sun.dir) points to the Sun azimuth + 180 deg
  let worst = 0;
  for (const p of ENV_PRESETS) { const st = env(p.id); if (st.sun.el <= 0) continue; const a = SM.shadowAzimuth(st.sun.dir), e = (st.sun.az + 180) % 360; const d = Math.abs(((a - e) % 360 + 540) % 360 - 180); worst = Math.max(worst, d); }
  ok(worst < 1, `shadow azimuth within 1 deg of the ephemeris (worst ${worst})`); r.shadowAzWorstDeg = +worst.toExponential(2);
  // 2. sunset of 23 Sep 2026 (spec: 19:04:33 PDT = 02:04:33Z on 24 Sep, USNO 19:05). The sky shader draws the disc
  //    at the APPARENT (Bennett-refracted) direction with radius acos(0.99998918) (js/three/sky.js); the USNO sunset
  //    is the UPPER LIMB on the horizon (centre 50' below, airless). Find both instants of the drawn disc.
  const t0 = Date.parse('2026-09-24T01:50:00Z'); const R = Math.acos(0.99998918) * 180 / Math.PI;
  const at = (fn) => { let a = t0, b = t0 + 40 * 60e3; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (fn(sunPosition(new Date(m), SFO)) > 0) a = m; else b = m; } return new Date((a + b) / 2); };
  const tCentre = at(s => s.el), tLimb = at(s => s.el + R), tUSNO = at(s => s.elTrue + 50 / 60);
  const usnoSpec = Date.parse('2026-09-24T02:04:33Z');
  r.drawnRadiusDeg = +R.toFixed(4); r.ephemerisSemidiameterDeg = +sunPosition(tLimb, SFO).semidiameter.toFixed(4);
  r.centreOnHorizon = tCentre.toISOString(); r.upperLimbOnHorizon = tLimb.toISOString(); r.usno50arcmin = tUSNO.toISOString();
  r.upperLimbMinusSpecMin = +((tLimb - usnoSpec) / 60e3).toFixed(2); r.centreMinusSpecMin = +((tCentre - usnoSpec) / 60e3).toFixed(2);
  ok(Math.abs(tLimb - usnoSpec) < 60e3, `drawn upper limb on the horizon within 1 min of the USNO sunset (${r.upperLimbMinusSpecMin} min)`);
  ok(Math.abs(R - r.ephemerisSemidiameterDeg) < 0.01, `drawn disc radius ${f(R, 4)} deg = solar semidiameter ${r.ephemerisSemidiameterDeg}`);
  out['A-SUN'] = r;
}

// ------------------------------------------------------------------------------------------------ A-MOON
if (run('A-MOON')) {
  const r = [];
  for (const p of ENV_PRESETS) {
    const st = env(p.id); if (st.moon.el < 0) continue;
    const D = SM.moonDisc(st), s = SM.moonDiscStats(D, 240);
    const dLimb = Math.abs(((s.brightLimbFromUpDeg - st.moon.brightLimbZenithAngle) % 360 + 540) % 360 - 180);
    const dirErr = Math.acos(Math.min(1, D.dir[0] * st.moon.dir[0] + D.dir[1] * st.moon.dir[1] + D.dir[2] * st.moon.dir[2])) * 180 / Math.PI;
    r.push({ id: p.id, el: +st.moon.el.toFixed(2), az: +st.moon.az.toFixed(2), litEphem: +st.moon.lit.toFixed(4), litDrawn: +s.litFraction.toFixed(4), limbEphem: +st.moon.brightLimbZenithAngle.toFixed(1), limbDrawn: +s.brightLimbFromUpDeg.toFixed(1), dirErrDeg: dirErr, discCdM2: Math.round(D.cdm2), radiusDeg: +(D.rad * 180 / Math.PI).toFixed(4) });
    ok(Math.abs(s.litFraction - st.moon.lit) < 0.02, `${p.id}: drawn lit fraction ${f(s.litFraction)} vs ephemeris ${f(st.moon.lit)}`);
    // the bright-limb direction is undefined near full / new Moon (lit fraction > 0.97 or < 0.03)
    if (st.moon.lit < 0.97 && st.moon.lit > 0.03) ok(dLimb < 5, `${p.id}: bright limb ${f(s.brightLimbFromUpDeg, 1)} vs ephemeris ${f(st.moon.brightLimbZenithAngle, 1)} deg`);
    ok(dirErr < 0.5, `${p.id}: Moon direction`);
    if (st.moon.el > 10) ok(D.cdm2 > 500 && D.cdm2 < 20000, `${p.id}: disc luminance ${Math.round(D.cdm2)} cd/m2 plausible`); // low Moon: C171 extinction (airmass)
  }
  out['A-MOON'] = r;
}

// ------------------------------------------------------------------------------------------------ A-EXP (unit half)
if (run('A-EXP')) {
  const r = { presets: [] };
  for (const p of ENV_PRESETS) {
    const st = env(p.id); const cal = SM.sunCalibration(st);
    const k = cal.k;
    let row = { id: p.id, sunEl: +st.sun.el.toFixed(2), c171ClearLux: +cal.c171Lux.toPrecision(4), modelLux: +cal.modelLux.toPrecision(4), k: k == null ? null : +k.toFixed(3) };
    if (k != null) {
      const L = SM.modelLight(st.sun.dir, cal.mie, 20 * k); // (thin cirrus among the layers: its own transmittance replaces the opaque-cover law in the renderer, sky_model.js
      // cloudLight, so the GHI is held against clear sky x that; everything else as before against EnvState's C171 / D)
      const cl = SM.cloudLight(SM.cloudLayers(st, SM.detailDistribution(new Float64Array(256).fill(1 / 256))), st); const C = SM.cloudAdjust(L, st, 1, cl); if (cl) row.cloudLight = { P: +cl.P.toFixed(3), kc: +cl.kc.toFixed(3), kcEnvState: +(1 / st.natural.D).toFixed(3) };
      row.renderedGhiLux = +(C.ghi * SM.LUX_PER_UNIT).toPrecision(4); row.c171Lux = +st.natural.E.toPrecision(4);
      row.err = +(row.renderedGhiLux / ((st.natural.E - st.natural.moon - 0.0005 / st.natural.D) * (cl ? cl.kc * st.natural.D : 1)) - 1).toFixed(4);
    }
    row.ev100Target = +st.exposure.ev100Target.toFixed(2); row.ev100Clamped = +EX.clampEV(st.exposure.ev100Target, st.sun.elTrue).toFixed(2);
    r.presets.push(row);
  }
  const noon = r.presets.find(x => x.id === 'noon');
  ok(Math.abs(noon.err) <= 0.2, `noon rendered GHI ${noon.renderedGhiLux} lx within 20 % of C171 ${noon.c171Lux} lx (err ${noon.err})`);
  r.noonUncalibratedErr = +(noon.modelLux / noon.c171ClearLux - 1).toFixed(3);
  for (const x of r.presets) if (x.err != null) ok(Math.abs(x.err) < 0.02, `${x.id}: calibrated GHI vs C171 (${x.err})`);
  // spec §10 EV100 targets (natural light before the clamp)
  const T = { noon: 15.3, snapshot: 15.0, marine_layer: 12.0, dusk: 0.7, night_clear: -5.0, dawn: 2.6 };
  for (const [id, ev] of Object.entries(T)) { const x = r.presets.find(y => y.id === id); ok(Math.abs(x.ev100Target - ev) < 0.15, `${id}: EV100 target ${x.ev100Target} vs spec ${ev}`); }
  // night: the clamp holds (>= 2, and the night floor below Sun -10 deg)
  for (const x of r.presets) ok(x.ev100Clamped >= 2 - 1e-9, `${x.id}: clamped EV100 >= 2`);
  // metering: a uniform 18 % grey frame under E meters EV100 = ev100ForIlluminance(E); the 2 % top / 50 % bottom
  // exclusion ignores a sun disc and a black half
  { const E = 71000, n = 64 * 36; const Lu = 0.18 * E / Math.PI / SM.LUX_PER_UNIT; const A = new Float32Array(n).fill(Lu); const m1 = EX.meter(A, 64, 36);
    const B = A.slice(); for (let i = 0; i < n / 2; i++) B[i] = 0; for (let i = n / 2; i < n / 2 + 20; i++) B[i] = 1e4; const m2 = EX.meter(B, 64, 36);
    r.meterGrey = +m1.ev100.toFixed(3); r.meterGreyBlackHalfSun = +m2.ev100.toFixed(3);
    ok(Math.abs(m1.ev100 - 15.0) < 0.05, `meter: 18 % grey at 71 klx = EV ${f(m1.ev100)} (15.0)`); ok(Math.abs(m2.ev100 - 15.0) < 0.05, `meter ignores the black half and the sun disc (${f(m2.ev100)})`); }
  // sky exclusion (renderer3 leaves out the background when >= 10 % of the frame is geometry): 60 % bright sky
  { const E = 8725, n = 64 * 36; const Lg = 0.18 * E / Math.PI / SM.LUX_PER_UNIT; const A = new Float32Array(n).fill(Lg), X = new Uint8Array(n);
    for (let i = 0; i < n * 0.6; i++) { A[i] = 5.5 * Lg; X[i] = 1; } const all = EX.meter(A, 64, 36), geo = EX.meter(A, 64, 36, X);
    r.meterSkyIncluded = +all.ev100.toFixed(2); r.meterSkyExcluded = +geo.ev100.toFixed(2);
    ok(Math.abs(geo.ev100 - 11.97) < 0.05 && all.ev100 > geo.ev100 + 2, `sky excluded: ${f(geo.ev100, 2)} (target 11.97) vs included ${f(all.ev100, 2)}`); }
  // display calibration: EV 15.0 -> the reviewed day exposure 0.36
  ok(Math.abs(EX.exposureForEV(15.0) - 0.36) < 1e-9, 'display calibration');
  // pre-exposure keeps the night-sky floor (0.0005 lx -> luminance 0.0005/pi cd/m2 on 18 %... the sky floor itself
  // 174 ucd/m2) inside the half-float normal range (>= 6.1e-5) once multiplied
  { const ev = EX.clampEV(-5, -49); const x = EX.exposureForEV(ev); const pre = EX.preExposure(null, x); const floor = 174e-6 / SM.LUX_PER_UNIT;
    r.nightPre = pre; r.nightFloorPreExposed = floor * pre; ok(floor < 6.1e-5 && floor * pre > 6.1e-5 * 0.01, `night floor ${floor.toExponential(2)} units -> ${(floor * pre).toExponential(2)} pre-exposed`); }
  // adaptation: tau 1.5 s up / 3.5 s down
  { let L = 1; for (let i = 0; i < 90; i++) L = EX.adapt(L, 1024, 1 / 60); r.adapt1s = +Math.log2(L).toFixed(2); ok(Math.abs(Math.log2(L) - 10 * (1 - Math.exp(-1.5 / 1.5))) < 0.05, 'adaptation tau up'); }
  out['A-EXP'] = r;
}

// ------------------------------------------------------------------------------------------------ A-FOG
if (run('A-FOG')) {
  const r = {};
  // day, ifr_mist_day (3/4 SM): a black target at the reported visibility, eye 2 m, horizontal, contrast vs the horizon
  { const st = env('ifr_mist_day'); const S = SM.renderSlabs(st); const V = st.atm.visM;
    const T = SM.fogTransmittance(S, [0, 5, 0], [V, 5, 0]); r.ifrMistDay = { visM: +V.toFixed(1), sigma: st.atm.sigmaSurface, w: st.photocell.asosNightW, contrast: +T.toFixed(4), slabs: S.map(s => [+s.y0.toFixed(1), +s.y1.toFixed(1), +s.sigma.toExponential(3)]) };
    ok(Math.abs(T - 0.055) <= 0.02, `ifr_mist_day: black target at ${f(V, 0)} m has contrast ${f(T, 4)} (5.5 % +- 2 %)`); }
  // marine layer: nothing above the OVC005 base (152 m above the field) visible from below the deck
  { const st = env('marine_layer'); const S = SM.renderSlabs(st); const base = st.clouds.find(c => c.cover === 'OVC').base;
    const T = SM.fogTransmittance(S, [0, 60, 0], [800, base + 400, 0]); const Tin = SM.fogTransmittance(S, [0, base + 20, 0], [120, base + 20, 0]);
    r.marineLayer = { base: +base.toFixed(1), slabs: S.map(s => [s.kind, +s.y0.toFixed(1), +s.y1.toFixed(1), +s.sigma.toExponential(3)]), TthroughDeck: T, TinCloud120m: +Tin.toFixed(4) };
    ok(Math.abs(base - (3 + 500 * 0.3048)) < 0.01, 'OVC005 base at 152.4 m + GROUND_Y'); ok(T < 1e-4, `transmittance through the deck ${T.toExponential(2)}`);
    ok(Tin < 0.02 && Tin > 1e-4, `in-cloud visual range 40-120 m (T over 120 m ${f(Tin, 4)})`); }
  // predawn fog M1/4SM VV002: fog top 200 ft; no see-through cap: T -> 0 over long paths
  { const st = env('predawn_fog'); const S = SM.renderSlabs(st); const T = SM.fogTransmittance(S, [0, 5, 0], [3000, 5, 0]);
    r.predawnFog = { slabs: S.map(s => [s.kind, +s.y0.toFixed(1), +s.y1.toFixed(1), +s.sigma.toExponential(3)]), T3km: T };
    ok(T < 1e-6, `no residual see-through (T over 3 km ${T.toExponential(2)}; the old cap kept 3 %)`); ok(Math.abs(S[0].y1 - (3 + 200 * 0.3048)) < 0.01, 'surface fog to the VV height 200 ft (the obscuration above it)'); }
  // clear day: 10SM is a lower bound -> clear air (sigma <= 1.8e-4, spec §4.3)
  { const st = env('noon'); r.noonSigma = st.atm.sigmaSurface; ok(st.atm.sigmaSurface <= 1.8e-4, 'noon sigma is the clear-air bound'); }
  // ---- review round 1 (truth1-3/-5/-6, look1-2): one σ field, partial obscuration, VV obscuration, horizontal structure
  const at = (raw, t = '2026-01-26T12:43:00Z') => buildEnvState(Date.parse(t), { mode: 'snapshot', overridden: true, reports: [raw], live: true, groundY: 3 });
  const Th = (S, az, d, y = 5) => SM.fogTransmittance(S, [0, y, 0], [d * Math.sin(az * Math.PI / 180), y, -d * Math.cos(az * Math.PI / 180)]);
  const rangeOf = (S, I, ET, eyeY = 8) => { let lo = 1, hi = 20000; const E = (d) => I * Math.exp(-SM.slabTau(S, [0, eyeY, 0], [d, 3.3, 0])) / (d * d + (eyeY - 3.3) ** 2); if (E(lo) < ET) return 0; for (let k = 0; k < 100; k++) { const m = Math.sqrt(lo * hi); if (E(m) > ET) lo = m; else hi = m; } return lo; };
  // FG BKN000 (night_fog): the 000 layer is the fog's partial obscuration, no cloud slab; a 2,500 cd light reaches the
  // same 536 m as in predawn_fog (same M1/4SM fog; spec §4.10 example; was 198 m with the BKN000 slab)
  { const st = env('night_fog'), st2 = env('predawn_fog'); const S = SM.renderSlabs(st), S2 = SM.renderSlabs(st2);
    const rN = rangeOf(S, 2500, st.lightVis.ET), rP = rangeOf(S2, 2500, st2.lightVis.ET); r.nightFog = { slabs: S.map(s => [s.kind, +s.y0.toFixed(1), +s.y1.toFixed(1), +s.sigma.toExponential(3)]), range2500cd: Math.round(rN) };
    ok(!S.some(s => s.isCloud) && S.length === 1 && Math.abs(S[0].y1 - (3 + 200 * 0.3048)) < 0.01, 'night_fog FG BKN000: one fog slab to 200 ft, no cloud slab at the ground');
    ok(Math.abs(rN - 536) < 6 && Math.abs(rN - rP) < 1, `night_fog HIRL step 4 (2,500 cd) visual range ${Math.round(rN)} m = predawn_fog ${Math.round(rP)} m (spec 536 m)`); }
  // FG with a low ceiling: the fog reaches the ceiling (no clear gap under BKN003)
  { const S = SM.renderSlabs(at('KSFO 261256Z 00000KT 1/4SM FG BKN003 09/09 A3030'));
    ok(Math.abs(S[0].y1 - (3 + 300 * 0.3048)) < 0.01 && S[1] && Math.abs(S[1].y0 - S[0].y1) < 0.01, `FG BKN003: fog to 300 ft, the cloud slab starts there (${S.map(s => s.kind + ' ' + s.y0.toFixed(0) + '-' + s.y1.toFixed(0)).join(', ')})`); }
  // VV002 (predawn_fog): the sky, the Moon disc and the Moon light are hidden by the obscuration above the VV height
  { const st = env('predawn_fog'); const S = SM.renderSlabs(st); const ob = S.find(s => /^obscuration/.test(s.kind));
    const bg = (cy, el) => { let tau = 0; S.forEach((s, k) => { const y0 = k === 0 ? -1e6 : s.y0; const inside = cy >= y0 && cy < s.y1; if (!s.isCloud || inside) { const sg = s.isCloud ? s.sigma : Math.max(s.sigma - SM.SIGMA_CLEAR, 0); tau += sg * Math.max(s.y1 - Math.max(cy, y0), 0) / Math.max(Math.sin(el * Math.PI / 180), 1e-4); } }); return Math.exp(-tau); };
    const Tz = bg(7.5, 90), Tm = bg(7.5, st.moon.el), Tb = SM.fogBeamT(S, st.moon.el);
    r.vv = { obscuration: ob && [+ob.y0.toFixed(1), +ob.y1.toFixed(1), +ob.sigma.toExponential(3)], bgZenith: Tz, bgMoon: Tm, moonBeamT: Tb };
    ok(ob && Math.abs(ob.sigma - 3 / (200 * 0.3048)) < 1e-6, 'VV002: obscuration slab above 200 ft with σ = 3 / VV');
    ok(Tz < 1e-3 && Tm < 1e-3 && Tb < 1e-3, `VV002: sky from the ground T ${Tz.toExponential(1)} (was 0.37), Moon direction ${Tm.toExponential(1)} (was 0.28), Moon beam ${Tb.toExponential(1)}`); }
  // horizontal structure: BCFG + VIS NW 1/2 (10SM prevailing) is not clear air; NW at 1 km denser than SE
  { const st = at('KSFO 261243Z 19003KT 10SM BCFG FEW002 BKN004 09/08 A3030 RMK AO2 VIS NW 1/2 T00890078'); const S = SM.renderSlabs(st);
    let m = 0; for (let a = 0; a < 360; a += 10) m += Th(S, a, 1000) / 36; const tNW = Th(S, 315, 1000), tSE = Th(S, 135, 1000);
    r.bcfg = { horiz: st.atm.horiz && { patch: st.atm.horiz.patch, lobes: st.atm.horiz.lobes.map(l => l.what) }, meanT1km: +m.toFixed(3), tNW: +tNW.toExponential(2), tSE: +tSE.toFixed(3) };
    ok(st.atm.horiz && st.atm.horiz.patch && st.atm.horiz.lobes.length === 1 && m < 0.9 && tNW < 0.05 && tSE > 10 * tNW, `10SM BCFG VIS NW 1/2: mean T over 1 km ${f(m)} (was 0.97 clear air), NW ${tNW.toExponential(1)}, SE ${f(tSE)}`); }
  { const st = at('KSFO 070925Z COR 02004KT 3SM R28R/1600VP6000FT PRFG BKN000 11/11 A3019 RMK AO2 VIS NE E M1/4 PRFG BKN000 T01110111', '2025-01-07T09:25:00Z'); const S = SM.renderSlabs(st);
    const tE = Th(S, 67.5, 600), tW = Th(S, 247.5, 600); r.prfg = { tE: +tE.toExponential(2), tW: +tW.toFixed(3), slabs: S.map(s => s.kind) };
    ok(!S.some(s => s.isCloud) && tE < 1e-3 && tW > 30 * tE, `3SM PRFG BKN000 VIS NE E M1/4: toward ENE over 600 m T ${tE.toExponential(1)}, toward WSW ${f(tW)} (no BKN000 cloud slab)`); }
  { const st = at('KSFO 150256Z 29021KT 9SM VCFG FEW003 14/12 A2989 RMK AO2 SLP120 FG IN GAP W T01390117 55000', '2016-08-15T02:56:00Z'); const S = SM.renderSlabs(st);
    const tW = Th(S, 270, 8000, 30), tE = Th(S, 90, 8000, 30), tW2 = Th(S, 270, 2500, 30); r.gap = { tW8km: +tW.toExponential(2), tE8km: +tE.toFixed(3), tW2500m: +tW2.toFixed(3) };
    ok(tW < 1e-3 && tE > 0.2 && tW2 > 0.2, `FG IN GAP W: a bank to the W beyond 3 km (T over 8 km W ${tW.toExponential(1)}, E ${f(tE)}; 2.5 km W ${f(tW2)})`); }
  { const st = at('KSFO 131956Z 03007KT 1/2SM R28R/2200VP6000FT BCFG VV002 16/14 A3017 RMK AO2 TWR VIS 6 SLP216 T01610139', '2016-11-13T19:56:00Z'); const S = SM.renderSlabs(st);
    r.twrVis = S.map(s => [s.kind, +s.y0.toFixed(1), +s.y1.toFixed(1), +s.sigma.toExponential(2)]);
    ok(S.length >= 3 && S[0].sigma > 5 * S[1].sigma && Math.abs(S[0].y1 - 33) < 0.01, `TWR VIS 6 over a 1/2SM surface: σ ${S[0].sigma.toExponential(1)} below 30 m, ${S[1].sigma.toExponential(1)} above (cab level)`); }
  { const raw = 'KSFO 171624Z 00000KT 1SM R28R/3000VP6000FT BR FEW003 FEW008 BKN016 18/16 A2998 RMK AO2 VIS 1/2V2 1/2 VIS 3SM VIS E 1SM T01780161';
    const sg = []; for (let k = 0; k <= 10; k++) sg.push(at(raw, new Date(Date.parse('2020-09-17T16:24:00Z') + k * 60e3).toISOString()).atm.sigmaSurface);
    const lo = Math.min(...sg), hi = Math.max(...sg); r.visVariable = { sigmaMin: +lo.toExponential(2), sigmaMax: +hi.toExponential(2) };
    ok(hi / lo > 3, `VIS 1/2V2 1/2: σ swings ${lo.toExponential(1)} .. ${hi.toExponential(1)} over 10 min of data time`); }
  out['A-FOG'] = r;
}

// ------------------------------------------------------------------------------------------------ A-CLD
// the app's cloud texture (js/world/textures.js makeCloudTexture(11), js/live/world.js): same generator, CPU copy
function cloudTexture(seed = 11) {
  const N = 512; const R = rng(seed);
  const P = 8; const grid = []; for (let o = 0; o < 7; o++) { const p = P << o; const g = new Float32Array(p * p); for (let i = 0; i < p * p; i++) g[i] = R(); grid.push({ p, g }); }
  const noise = (x, y, o) => { const { p, g } = grid[o]; const X = x * p, Y = y * p; const i = Math.floor(X), j = Math.floor(Y); const fx = X - i, fy = Y - j; const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = g[((j % p + p) % p) * p + ((i % p + p) % p)], b = g[((j % p + p) % p) * p + (((i + 1) % p + p) % p)], c = g[(((j + 1) % p + p) % p) * p + ((i % p + p) % p)], d = g[(((j + 1) % p + p) % p) * p + (((i + 1) % p + p) % p)];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  const data = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, a = 0.5, n = 0; for (let o = 0; o < 7; o++) { s += a * noise(x / N, y / N, o); n += a; a *= 0.52; } s /= n; data[y * N + x] = Math.max(0, Math.min(255, (s - 0.2) / 0.6 * 255)); }
  return data;
}
if (run('A-CLD')) {
  const tex = cloudTexture(11); const N = 512; const H = SM.histogram8(tex); const dist = SM.detailDistribution(H);
  const samp = (u, v) => { u = (u % 1 + 1) % 1 * N - 0.5; v = (v % 1 + 1) % 1 * N - 0.5; const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j; const g = (a, b) => tex[((b % N + N) % N) * N + ((a % N + N) % N)] / 255; return g(i, j) * (1 - fx) * (1 - fy) + g(i + 1, j) * fx * (1 - fy) + g(i, j + 1) * (1 - fx) * fy + g(i + 1, j + 1) * fx * fy; };
  const r = { textureSum: tex.reduce((a, b) => a + b, 0), presets: [] }; const R = rng(5);
  for (const p of ENV_PRESETS) {
    const st = env(p.id); const L = SM.cloudLayers(st, dist);
    const rep = (st.wx.decoded.sky || []).filter(s => s.cover && s.cover !== 'VV' && s.cover !== 'CLR' && s.cover !== 'SKC' && s.height_ft != null && s.height_ft >= SM.MIN_CLOUD_FT);
    const nHigh = rep.filter(s => s.height_ft >= SM.CIRRUS_FT).length, nRep = Math.min(rep.length, SM.MAX_CLOUD_LAYERS) - Math.max(0, nHigh - 1);   // (all cirriform layers are one field)
    ok(L.length === nRep, `${p.id}: ${L.length} layers drawn for ${rep.length} reported`);
    const row = { id: p.id, layers: [] };
    let shadowMean = 0; const NS = 20000;
    const dens = [];
    for (const l of L) {
      ok(Math.abs(l.baseY - (3 + l.baseFt * 0.3048)) < 1e-6, `${p.id}: base of ${l.cover}${l.baseFt}`);
      // area mean of the shader's density over a large area (random points over 50 x 50 km)
      let m = 0; const D = [];
      if (l.tech === 'cirrus') {   // ice cloud is drawn by optical depth, not by opacity: "covered" = optical depth > 0.03, the visibility limit of cirrus (Sassen & Cho 1992), thin parts count as sky cover (FMH-1 9.4)
        const T = CIR.cirrusTexture(11, CIR.CIR_N); let s = 0; for (let i = 0; i < NS; i++) { const [n, lm] = CIR.cirrusN(T, (R() - 0.5) * 600000, (R() - 0.5) * 600000), t = CIR.cirrusTau(n, lm, l.thr, l.gain); if (t > CIR.TAU_SEEN) { m++; s += t; } D.push(1 - CIR.beamT(t, Math.max(st.sun.dir[1], 0.05))); }
        const inC = s / m; m /= NS; dens.push(D); row.layers.push({ cover: l.cover, baseFt: l.baseFt, own: +l.own.toFixed(3), drawn: +m.toFixed(3), tauInCloud: +inC.toFixed(3), tauMean: +l.tauMean.toFixed(3), wind: l.windSrc, kind: l.kind });
        ok(Math.abs(m - l.own) <= 0.1, `${p.id}: ${l.cover}${l.baseFt} coverage ${f(m)} vs own ${f(l.own)}`); ok(Math.abs(inC / TAU_IN - 1) < 0.15, `${p.id}: mean optical depth inside the cirrus ${f(inC)} vs ${TAU_IN}`); continue;
      }
      for (let i = 0; i < NS; i++) { const x = (R() - 0.5) * 50000, z = (R() - 0.5) * 50000; const u = x / l.scale + l.off[0], v = z / l.scale + l.off[1];
        const n = samp(u, v) + SM.CLOUD_DETAIL * (samp(u * 7.3 + 0.43, v * 7.3 + 0.71) - 0.5); const d = SM.sstep(l.thr - SM.CLOUD_RAMP, l.thr + SM.CLOUD_RAMP, n) * l.opacity; m += d; D.push(d); }
      m /= NS; dens.push(D);
      row.layers.push({ cover: l.cover, baseFt: l.baseFt, own: +l.own.toFixed(3), drawn: +m.toFixed(3), thr: +l.thr.toFixed(3), slab: l.slab, kind: l.kind });
      ok(Math.abs(m - l.own) <= 0.1, `${p.id}: ${l.cover}${l.baseFt} coverage ${f(m)} vs own ${f(l.own)}`);
    }
    // sun transmittance through all layers (product of 1 - d, independent layers at different offsets) vs sunVisibleP
    for (let i = 0; i < NS; i++) { let t = 1; for (const D of dens) t *= 1 - D[i]; shadowMean += t; }
    row.sunVisibleDrawn = +(shadowMean / NS).toFixed(3); row.sunVisibleP = st.sunVisibleP; const cl = SM.cloudLight(L, st);
    // (with cirrus the drawn beam is held against cloudLight, not against sunVisibleP, which counts thin ice cloud as opaque)
    if (L.length && cl) { row.P = +cl.P.toFixed(3); if (st.sun.el > 0) ok(Math.abs(row.sunVisibleDrawn - cl.P) <= 0.1, `${p.id}: mean sun transmittance ${row.sunVisibleDrawn} vs cloudLight ${f(cl.P)}`); }
    else if (L.length) ok(Math.abs(row.sunVisibleDrawn - st.sunVisibleP) <= 0.1, `${p.id}: mean sun transmittance ${row.sunVisibleDrawn} vs sunVisibleP ${st.sunVisibleP}`);
    r.presets.push(row);
  }
  out['A-CLD'] = r;
}

// [sine of the Sun's elevation, optical depth, view elevation, azimuth from the Sun (deg), radiance / irradiance of the beam]
const MC_SLAB = [[0.25,0.3,12,25,0.204], [0.25,0.3,12,120,0.0173], [0.25,0.3,45,25,0.0391], [0.25,0.3,45,120,0.00695], [0.25,1.5,12,25,0.0898], [0.25,1.5,12,120,0.024], [0.25,1.5,45,25,0.0715], [0.25,1.5,45,120,0.0226], [0.25,5,12,25,0.0193], [0.25,5,12,120,0.0164], [0.25,5,45,25,0.0354], [0.25,5,45,120,0.0258], [0.25,12,12,25,0.0093], [0.25,12,12,120,0.0104], [0.25,12,45,25,0.0168], [0.25,12,45,120,0.0166], [0.534,0.3,12,25,0.168], [0.534,0.3,12,120,0.0207], [0.534,0.3,45,25,0.0902], [0.534,0.3,45,120,0.00976], [0.534,1.5,12,25,0.199], [0.534,1.5,12,120,0.0516], [0.534,1.5,45,25,0.216], [0.534,1.5,45,120,0.0451], [0.534,5,12,25,0.0625], [0.534,5,12,120,0.0436], [0.534,5,45,25,0.109], [0.534,5,45,120,0.0709], [0.534,12,12,25,0.0298], [0.534,12,12,120,0.0277], [0.534,12,45,25,0.0474], [0.534,12,45,120,0.0488]];
// ------------------------------------------------------------------------------------------------ A-CIR
// cirrus of 8 Nov 2026 (both films): the drawn field against the observations of that hour (data/sfo_upper_air.js), its light, no visible period
if (run('A-CIR')) {
  const r = {}; const st = buildEnvState(Date.parse('2026-11-08T21:10:00Z'), { mode: 'snapshot', overridden: true, reports: ['METAR KSFO 082055Z 06004KT 10SM FEW008 BKN200 18/13 A3010'], live: true, groundY: 3 });
  const L = SM.cloudLayers(st, SM.detailDistribution(new Float64Array(256).fill(1 / 256))), c = L.find(l => l.tech === 'cirrus'), T = CIR.cirrusTexture(11, CIR.CIR_N);
  const tau = CIR.solveCirrus(T, c.own, TAU_IN).tau.slice().sort((a, b) => a - b), pct = (q) => +tau[Math.floor(q * tau.length)].toFixed(3);
  r.film = { own: c.own, thr: c.thr, gain: c.gain, tauMean: c.tauMean, pct: [0.25, 0.5, 0.75, 0.95].map(pct), beam: c.beam, total: c.total, contrast: c.contrast, drift: c.drift };
  ok(Math.abs(c.tauMean / TAU_AREA - 1) < 0.15, `area mean optical depth ${f(c.tauMean)} vs GOES-18 CODC ${TAU_AREA}`);
  const cl = SM.cloudLight(L, st); r.film.kc = cl.kc; r.film.kcObs = KC_OBS; r.film.kcEnvState = +(1 / st.natural.D).toFixed(3);
  ok(Math.abs(cl.kc - KC_OBS) < 0.05, `global irradiance / clear sky ${f(cl.kc)} vs GOES-18 DSRF ${KC_OBS} (EnvState's opaque-cover law: ${r.film.kcEnvState})`);
  // forward scattering: brighter towards the Sun than away from it (a thin and a mean cloud, view 30 deg up)
  const mu0 = st.sun.dir[1]; for (const t of [0.1, 0.5]) { const a = CIR.slabL(t, mu0, 0.5, 0.98), b = CIR.slabL(t, mu0, 0.5, -0.3); ok(a > 5 * b, `optical depth ${t}: ${f(a / b, 1)} x brighter 11 deg from the Sun than 107 deg from it`); }
  // the thick end against the satellite's, averaged over its pixel (GOES-18 CODC, 2.4 km here, 44,000 values within 40 km, 20:46-21:26Z: 95 % below 1.60, 99 % 1.94, 99.9 % 2.45, largest 3.04)
  { const R3 = rng(5), B = []; for (let q = 0; q < 2500; q++) { const x = R3() * 3e5, y = R3() * 3e5; let s = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const [n, m] = CIR.cirrusN(T, x + (i + R3()) * 300, y + (j + R3()) * 300); s += CIR.cirrusTau(n, m, c.thr, c.gain) / 64; } B.push(s); } B.sort((a, b) => a - b);
    r.film.pixels = [0.95, 0.99, 0.999, 1].map(q => +B[Math.min(B.length - 1, Math.floor(q * B.length))].toFixed(2)); ok([1.60, 1.94, 2.45, 3.04].every((o, k) => Math.abs(r.film.pixels[k] / o - 1) < 0.15), `optical depth over a satellite pixel ${r.film.pixels} (95, 99, 99.9 %, largest) vs GOES-18 1.60, 1.94, 2.45, 3.04`); }
  const p999 = pct(0.999); r.film.p999 = p999;
  // by day never darker than the sky around it: the composite of js/three/sky.js cirrusOver through the clear air below the cloud, every channel, from the
  // thinnest veil to the densest core of the field, all round the Sun (view 6 and 12 deg up: within 3 %, the sky low down opposite the Sun is brighter than what thin ice adds)
  { const mie = 21e-6, y = c.baseY, Ls = SM.cirrusLight(st.sun.dir, mie, 20, y), H = SM.hazeCoeffs(mie), saz = Math.atan2(st.sun.dir[0], st.sun.dir[2]); r.gain = {};
    for (const t of [0.1, 0.5, 1, 2, p999]) for (const [els, lim] of [[[25, 45, 80], 1], [[6, 12], 0.97]]) { let worst = 99, at = ''; for (const el of els) for (const az of [0, 25, 60, 120, 180]) { const e = el * Math.PI / 180, a = saz + az * Math.PI / 180, d = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)], b = d[1] * RE, L = (2 * RE * y + y * y) / (b + Math.sqrt(b * b + 2 * RE * y + y * y)), mv = d[1] + L / RE;
        const Lc = CIR.slabL(t, mu0, mv, d[0] * st.sun.dir[0] + d[1] * mu0 + d[2] * st.sun.dir[2]), veil = 1 - Math.exp(-CIR.VEIL_K * t / mv), sky = skyRadiance(d, st.sun.dir, { mie }), col = (h) => h * (1 - Math.exp(-y / h)) * L / y;
        for (let k = 0; k < 3; k++) { const T = Math.exp(-H.R[k] * col(HR) - H.M[k] * col(HM)), g = 1 + T * ((Ls.sun[k] * Lc + Ls.amb[k] * veil) / (sky[k] * 20) - Ls.share[k] * veil); if (g < worst) { worst = g; at = `${el} deg up, ${az} deg from the Sun`; } } }
      r.gain[t + '@' + els[0]] = +worst.toFixed(3); ok(worst > lim, `optical depth ${t}: drawn at least ${f(worst, 3)} x as bright as the clear sky beside it (${at})`); } }
  // the closed form against Monte Carlo values (tools/env/cirrus_mc.mjs, 30,000 photons): tau, sines of the Sun and of the view, scattering cosine from (view, azimuth), radiance
  { let sq = 0, n = 0, w = 1; for (const [m0, t, el, az, L] of MC_SLAB) { const e = el * Math.PI / 180, mv = Math.sin(e), q = CIR.slabL(t, m0, mv, Math.sqrt(1 - m0 * m0) * Math.cos(e) * Math.cos(az * Math.PI / 180) + m0 * mv) / L; sq += Math.log(q) ** 2; n++; if (Math.abs(Math.log(q)) > Math.abs(Math.log(w))) w = q; } r.mcRms = +Math.sqrt(sq / n).toFixed(3); ok(r.mcRms < 0.2 && Math.abs(Math.log(w)) < 0.45, `slab light against Monte Carlo, tau 0.3-12: ${f(100 * r.mcRms, 0)} % r.m.s., worst ${f(w, 2)} x`); }
  // the shadow map: area mean = the beam's mean, contrast below the beam's own
  ok(c.contrast > 0.1 && c.contrast < 0.8, `shadow contrast factor ${f(c.contrast)}`);
  // no visible period: correlation of the field with itself one large period away, along and across the wind, stays small
  { const R2 = rng(9), n = 6000; let worst = 0; for (const [da, db] of [[1, 0], [0, 1], [1, 1]].map(v => v.map(x => x * CIR.CIR_P[0]))) for (const rot of [0, CIR.CIR_ROT[0]]) { const ca = Math.cos(rot), sa = Math.sin(rot), X = da * ca - db * sa, Y = da * sa + db * ca; let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (let i = 0; i < n; i++) { const a = R2() * 3e5, b = R2() * 3e5, u = CIR.cirrusN(T, a, b)[0], v = CIR.cirrusN(T, a + X, b + Y)[0]; sx += u; sy += v; sxx += u * u; syy += v * v; sxy += u * v; } worst = Math.max(worst, (sxy / n - sx * sy / n / n) / Math.sqrt((sxx / n - (sx / n) ** 2) * (syy / n - (sy / n) ** 2))); }
    r.repeatCorr = +worst.toFixed(3); r.repeatKm = CIR.CIR_P[0] / 1000; }
  // deterministic: the texture is the same every time (the films compare frames of different sessions bit for bit)
  { let h = 0; const u = new Uint32Array(T.data.buffer); for (let i = 0; i < u.length; i += 7) h = (Math.imul(h, 31) + u[i]) | 0; r.textureHash = h >>> 0; }
  out['A-CIR'] = r;
}

// ------------------------------------------------------------------------------------------------ A-SCR
// low broken cloud as volumes (js/env/atmo/scraps.js): amount, the keep-out rule on the recorded tracks of both films' aircraft, repeatability
if (run('A-SCR')) {
  const r = {}; const at = (raw, t = '2026-11-08T21:16:00Z') => buildEnvState(Date.parse(t), { mode: 'snapshot', overridden: true, reports: [raw], live: true, groundY: 3 }); const D0 = SM.detailDistribution(new Float64Array(256).fill(1 / 256));
  const lay = (raw) => SM.cloudLayers(at(raw), D0, { volumes: true });
  const L = lay('METAR KSFO 082055Z 06004KT 10SM FEW008 BKN200 18/13 A3010'), few = L[0], F = few.field; ok(few.tech === 'scraps' && L[1].tech === 'cirrus', 'FEW008 BKN200: volumes + cirrus');
  // amount seen from the field: share of the sky dome, sum of the clouds' solid angles (cos-free, small and far)
  const dome = (t) => F.items.reduce((a, s) => { const [x, z, k] = SCR.scrapAt(F, s, few.drift, t), d = Math.hypot(x, s.y - 8, z); return a + (k > 0.1 ? 0.5 * s.w * Math.max(s.h, s.w * (s.y / d)) / (d * d) : 0); }, 0) / (2 * Math.PI);
  const n = (t) => F.items.filter(s => SCR.scrapAt(F, s, few.drift, t)[2] > 0.1).length; r.few = { items: F.items.length, widths: [Math.min(...F.items.map(s => s.w)), Math.max(...F.items.map(s => s.w))].map(Math.round), drawn: [0, 1800, 2900].map(n), dome: [0, 1800, 2900].map(t => +dome(t).toExponential(2)) };
  for (const t of [0, 1800, 2900]) ok(n(t) >= 8 && dome(t) > 0 && dome(t) <= 0.25, `FEW008 at scene time ${t} s: ${n(t)} scraps, ${dome(t).toExponential(1)} of the sky (FEW = trace .. 2/8, FMH-1)`);
  ok(F.items.every(s => s.w < 500), 'FEW scraps narrower than the 0.5 km pixel in which GOES-18 shows none');
  // both aircraft, every recorded position below 2,500 ft: the rule leaves no cloud there, nor on the lines from cameras at the airport to them
  const pack = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('../trailer/takeoff/pack/replay_20261108_2038_2126.json.gz', import.meta.url)))), cur = {}, tr = {}; const F0 = Date.parse('2026-11-08T20:45:58.662Z') / 1000;
  for (const e of pack.events) for (const [hex, o] of (e.p && e.p.d) || []) if (hex === 'a28dc8' || hex === 'a9825a') { const c = Object.assign(cur[hex] ??= {}, o); if (o.lat != null && typeof c.alt_baro === 'number' && c.alt_baro < 2500) { const w = wgs84ToWorld(c.lat, c.lon); (tr[hex] ??= []).push([e.T - F0 + 1000, w[0], Math.max(3, c.alt_baro * 0.3048), w[2]]); } }   // (scene clock of the film renderer = film time + 1000 s)
  const cams = [[-741, 60, 331], [1560, 8, 557], [880, 2, -80], [-1900, 5, -700], [-2650, 161, -1610], [1700, 5, 1100]];
  for (const [hex, P] of Object.entries(tr)) { let near = 1e9, kMax = 0, kLine = 0;
    for (const [t, x, y, z] of P) { kMax = Math.max(kMax, SCR.keepOut(x, z)); for (const s of F.items) { const [sx, sz, k] = SCR.scrapAt(F, s, few.drift, t); if (k > 0.004) near = Math.min(near, Math.hypot(sx - x, s.y - y, sz - z) - s.w / 2); }
      if (y < 500) for (const c of cams) for (let q = 0; q <= 40; q++) kLine = Math.max(kLine, SCR.keepOut(c[0] + (x - c[0]) * q / 40, c[2] + (z - c[2]) * q / 40)); }
    r[hex] = { points: P.length, nearestScrapM: Math.round(near) }; ok(P.length > 30 && kMax === 0 && kLine === 0 && near > 1000, `${hex}: ${P.length} positions below 2,500 ft and the lines to them are free (${kMax}, ${kLine}), nearest scrap ${Math.round(near)} m`); }
  // SCT: the volumes cover the layer's own share of the sky seen from below
  for (const raw of ['METAR KSFO 082055Z 28012KT 10SM SCT008 18/13 A3010', 'METAR KSFO 082055Z 28012KT 10SM FEW004 SCT012 BKN250 18/13 A3010']) { const S = lay(raw).find(l => l.cover === 'SCT'); r['sct' + S.baseFt] = { n: S.field.items.length, cover: S.field.cover, own: S.own, alphaMean: S.field.alphaMean }; ok(S.tech === 'scraps' && Math.abs(S.field.cover - S.own) < 0.06, `SCT0${S.baseFt / 100}: covers ${f(S.field.cover)} vs own ${f(S.own)}`); }
  ok(lay('METAR KSFO 082055Z 28012KT 10SM BKN010 OVC020 18/13 A3010').every(l => l.tech === 'sheet'), 'BKN / OVC decks stay sheets');
  // a thunderstorm or towering cumulus is not a fair-weather scrap
  for (const raw of ['METAR KSFO 082055Z 28012G22KT 10SM TS SCT030CB BKN080 18/13 A3010', 'METAR KSFO 082055Z 28012G22KT 10SM FEW035TCU SCT045CB 18/13 A3010']) { const S = lay(raw).filter(l => l.baseFt < 5000); ok(S.length > 0 && S.every(l => l.tech === 'sheet'), `${raw.slice(33)}: ${S.map(l => l.kind + ' ' + l.tech)}`); }
  // no jump when the report changes: the films' reports one after the other (081955Z 06005KT, 082055Z 06004KT), every 15 s; then the live app's way (another wind, carried over)
  { const M = JSON.parse(fs.readFileSync(new URL('../trailer/takeoff/pack/metar_ksfo_20261108.json', import.meta.url))).metar; let prev = null, step = 0; const winds = new Set();
    for (let T = 0; T <= 2430; T += 15) { const st = buildEnvState(Math.round(F0 * 1000) + T * 1000, { mode: 'replay', reports: M, live: false, groundY: 3 }), l = SM.cloudLayers(st, D0, { volumes: true })[0]; winds.add(st.clouds[0].drift.map(v => v.toFixed(2)).join()); const P = l.field.items.map(s => SCR.scrapAt(l.field, s, l.drift, T + 1000));
      if (prev) P.forEach((p, i) => { const d = Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]); if (d < l.field.tile / 2) step = Math.max(step, d); }); prev = P; }
    r.step15s = +step.toFixed(1); ok(winds.size > 1 && step < 60, `over the film (${winds.size} surface winds reported) no scrap moves more than ${f(step, 1)} m in 15 s`);
    const a = { key: 'k', drift: [-2.2, 1.3], carry: [0, 0] }, b = { key: 'k', drift: [4, -3] }, t = 5000, c = SCR.carryOver(a, b, t), s = F.items[0], p0 = SCR.scrapAt(F, s, a.drift, t, a.carry), p1 = SCR.scrapAt(F, s, b.drift, t, c); ok(Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) < 1e-6, 'live: another wind leaves the clouds where they are'); }
  // empty at the box faces (no cut edge), the same on every start
  { const { K, NX, NY, NZ } = SCR.VOL, d = SCR.shapes().d; let m = 0; for (let k = 0; k < K; k++) for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) if (x === 0 || y === 0 || z === 0 || x === NX - 1 || y === NY - 1 || z === NZ - 1) m = Math.max(m, d[((k * NZ + z) * NY + y) * NX + x]); ok(m < 0.02, `density at the faces of the volumes ${m}`);
    const G = SCR.scrapField({ cover: 'FEW', baseY: few.baseY, own: few.own, thickness: null }, 0); ok(JSON.stringify(G.items) === JSON.stringify(F.items), 'the same places on every start'); }
  out['A-SCR'] = r;
}

// ------------------------------------------------------------------------------------------------ A-RAIN
if (run('A-RAIN')) {
  const r = {};
  const light = WX.rainParams({ kind: 'rain', rateMmH: 1 }, 'high'), heavy = WX.rainParams({ kind: 'rain', rateMmH: 10 }, 'high');
  const mpRatio = WX.dropsAbove(1) / WX.dropsAbove(10), drawnRatio = light.count / heavy.count;
  r.light = light; r.heavy = heavy; r.mpRatio = +mpRatio.toFixed(4); r.drawnRatio = +drawnRatio.toFixed(4);
  ok(Math.abs(drawnRatio / mpRatio - 1) <= 0.25, `drop count ratio light/heavy ${f(drawnRatio, 4)} vs Marshall–Palmer ${f(mpRatio, 4)}`);
  for (const p of [light, heavy]) { const want = WX.fallSpeed(p.D0mm) / 60; ok(Math.abs(p.streak / want - 1) <= 0.25, `streak ${f(p.streak, 4)} m = v(D0) / 60 s`); }
  ok(Math.abs(WX.fallSpeed(WX.medianVolumeDiameter(1)) - 4.2) < 0.15 && Math.abs(WX.fallSpeed(WX.medianVolumeDiameter(10)) - 5.4) < 0.15, 'fall speed 4.2 / 5.4 m/s at 1 / 10 mm/h (spec §4.6)');
  const dz = WX.rainParams({ kind: 'drizzle', rateMmH: 0.25 }, 'high'); r.drizzle = dz; ok(!dz.streaks && dz.streak === 0, 'drizzle has no streaks');
  // presets: rain_day +RA 8 mm/h, squall_night 7.62, drizzle_night, ts_evening -TSRA
  r.presets = {}; for (const id of ['rain_day', 'squall_night', 'drizzle_night', 'ts_evening']) { const st = env(id); const q = WX.rainParams(st.precip, 'high'); r.presets[id] = q && { kind: q.kind, rate: q.rate, count: q.count, D0mm: +q.D0mm.toFixed(3), vFall: +q.vFall.toFixed(2), streak: +q.streak.toFixed(4) }; ok(!!q, `${id}: precipitation drawn`); }
  out['A-RAIN'] = r;
}

// ------------------------------------------------------------------------------------------------ A-WET
if (run('A-WET')) {
  const r = {};
  const W1 = { film: 1, pore: 1, puddle: 0 };
  for (const [s, por] of Object.entries(WX.POROSITY)) { const m = WX.wetMaterial(0.85, por, W1); r[s] = m; ok(m.albedoK >= 0.2 && m.albedoK <= 0.9, `wet ${s} diffuse albedo ${f(m.albedoK)} of dry (0.2-0.9)`); ok(m.rough < 0.85, `wet ${s} smoother`); }
  const P = WX.wetMaterial(0.85, 0.5, { film: 1, pore: 1, puddle: 1 }); r.puddle = P; ok(P.rough <= 0.05, `puddle roughness ${P.rough} (mirror: PMREM level 0)`);
  const Fm = WX.wetMaterial(0.85, 0.5, W1); ok(P.albedoK >= Fm.albedoK - 1e-9, `puddle diffuse ${f(P.albedoK)} not below the wet film's ${f(Fm.albedoK)} (review look1-3: puddles never darker than the film)`);
  // drying after rain: the specular (film) fades before the diffuse (pores)
  const st0 = env('rain_day'); let W = WX.wetStep(null, st0); const dry = { ...st0, precip: null, surface: { wet: 0 } };
  const trace = []; for (let k = 1; k <= 12; k++) { W = WX.wetStep(W, { ...dry, tEnv: st0.tEnv + k * 5 * 60e3 }); trace.push([k * 5, +W.film.toFixed(3), +W.pore.toFixed(3), +W.puddle.toFixed(3)]); }
  r.drying = trace; const half = trace.find(x => x[1] < 0.5); ok(half && half[2] > half[1] + 0.1, `drying: film ${half && half[1]} below half while pores ${half && half[2]}`);
  // start rule
  ok(WX.wetStart(env('rain_day')).film === 1 && WX.wetStart(env('noon')).film === 0, 'start rule (spec §4.7)');
  out['A-WET'] = r;
}

// ------------------------------------------------------------------------------------------------ A-LTG
if (run('A-LTG')) {
  const r = {};
  const st = env('ts_evening'); const L = st.lightning; r.report = L; r.sectors = WX.lightningSectors(L);
  const t0 = 1e6; const F = WX.lightningFlashes(L, t0, t0 + 300, 42);
  const perMin = F.length / 5; r.flashes5min = F.length; r.perMin = perMin;
  const cls = WX.LTG_CLASS.FRQ; ok(perMin >= cls[0] && perMin <= cls[1], `ts_evening FRQ: ${perMin} flashes/min in 1-6`);
  const inSE = F.every(x => x.az >= 112.5 - 1e-9 && x.az <= 157.5 + 1e-9); ok(inSE, 'every flash in the SE sector (112.5-157.5 deg)');
  r.az = [Math.min(...F.map(x => x.az)), Math.max(...F.map(x => x.az))].map(v => +v.toFixed(1));
  // every 5-minute window of an hour stays in its class, for OCNL / FRQ / CONS
  for (const [c, rate] of [['OCNL', 0.5], ['FRQ', 3.5], ['CONS', 8]]) {
    let worst = null; for (let w = 0; w < 12; w++) { const n = WX.lightningFlashes({ ...L, perMin: rate }, t0 + w * 300, t0 + (w + 1) * 300, 7).length / 5; const [a, b] = WX.LTG_CLASS[c]; if (!(n >= a && (c === 'OCNL' ? n < b : n <= b) && (c !== 'CONS' || n > 6))) worst = n; }
    ok(worst == null, `${c}: every 5-min window in class${worst != null ? ' (fails at ' + worst + '/min)' : ''}`);
  }
  // determinism (two tabs / frames see the same flashes)
  ok(JSON.stringify(WX.lightningFlashes(L, t0 + 60, t0 + 120, 42)) === JSON.stringify(F.filter(x => x.t >= t0 + 60 && x.t < t0 + 120)), 'flash schedule is a pure function of time');
  out['A-LTG'] = r;
}

// ------------------------------------------------------------------------------------------------ A-WIND (unit half)
// Windsocks are not drawn (Q15: positions unpublished). The extension law (AC 150/5345-27F: moves at 3 kt, full at
// 15 kt; linear between, I) and the TRUE wind direction (JO 7900.5E 13.10) that drives the rain slant and the water:
if (run('A-WIND')) {
  const r = {};
  for (const [id, want] of [['dawn', 0], ['dusk', (13 - 3) / 12], ['squall_night', 1], ['night_fog', 0], ['noon', (8 - 3) / 12]]) { const st = env(id); r[id] = { fromTrue: st.wind.fromTrue, kt: +(st.wind.speed / 0.514444).toFixed(1), sockExt: st.wind.sockExt }; ok(Math.abs(st.wind.sockExt - want) < 1e-3, `${id}: windsock extension ${st.wind.sockExt} (${f(want)})`); }
  // the rain falls downwind of the METAR true direction: squall 22036G63KT -> velocity towards 040 deg true
  const st = env('squall_night'); const fr = st.wind.fromTrue * Math.PI / 180, sp = st.wind.speed; const P = WX.rainParams(st.precip, 'high', [-Math.sin(fr) * sp, Math.cos(fr) * sp]);
  const to = (Math.atan2(P.wind[0], -P.wind[1]) * 180 / Math.PI + 360) % 360; r.squallRainToDeg = +to.toFixed(2);
  ok(Math.abs(to - (st.wind.fromTrue + 180) % 360) < 1e-6, `rain drifts towards ${f(to, 1)} deg = METAR true ${st.wind.fromTrue} + 180`);
  out['A-WIND'] = r;
}

if (process.env.JSON_OUT) { fs.writeFileSync(process.env.JSON_OUT, JSON.stringify(out, null, 1)); }
if (process.argv.includes('--print') || process.env.PRINT) console.log(JSON.stringify(out, null, 1));
console.log(`${fails ? 'FAIL' : 'PASS'}: ${checks - fails}/${checks} checks (${[...(want.size ? want : ['A-SUN', 'A-MOON', 'A-EXP', 'A-FOG', 'A-CLD', 'A-CIR', 'A-SCR', 'A-RAIN', 'A-WET', 'A-LTG', 'A-WIND'])].join(', ')})`);
process.exit(fails ? 1 : 0);
