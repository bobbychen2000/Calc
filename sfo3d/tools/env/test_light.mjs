// Gates of the light and colour pass (docs/research/environment_impl.md §9), on the JS mirrors of the shaders. No GPU, no network.
//   A-SKY    displayed sky more than 40 deg from the Sun: hue 190-230 (film settings and higher Suns; below 3 % saturation the
//            pixel is white and its hue carries no colour), warm only near the Sun
//   A-WB     partial adaptation to the sun colour: noon neutral, sunset warm, nothing without direct sun
//   A-VIS    "10SM" = lower bound: clear-day visual range, inferred; reported lower values unchanged; per-channel haze
//   A-PLUME  haze seen looking down: same angle from the Sun as the view, no bright patch below the Sun
//   A-MOONV  Moon near new in daylight: contrast to the sky below the visual threshold; phase-correct luminance
//   A-PROBE  environment probe: dark ground, terrain and bay below the horizon, no horizon glow there
//   A-PAINT  clear-coat reflectance at grazing angles limited, unchanged at normal incidence
//   A-DOME   exposure for upright surfaces under a low direct Sun; high Sun, cloud and night unchanged
//   A-LIC    third-party licence text present
// usage: node tools/env/test_light.mjs [--print]
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { buildEnvState } from '../../js/env/state.js';
import { directionWorld } from '../../js/env/ephemeris.js';
import * as SM from '../../js/env/atmo/sky_model.js';
import * as EX from '../../js/env/atmo/exposure.js';
import { skyRadiance, sunTransmittance } from '../../js/env/atmo/sky_spectral.js';
import { clearDayAir, clearDayAOD, clearTau, AOD550_MONTH, KOSCHMIEDER } from '../../js/env/atmo/clear_day.js';
import { horizonTable, ALBEDO, TAB_W, TAB_H, EL0, EL1 } from '../../js/env/atmo/ibl_probe.js';
import { whiteBalance, applyWB, cct, WB_MAX_MIRED } from '../../js/env/white_balance.js';
import { display, hsv } from './display.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const PRINT = process.argv.includes('--print');
let fails = 0, checks = 0; const ok = (c, m, v = '') => { checks++; if (!c) fails++; if (!c || PRINT) console.log((c ? 'ok   ' : 'FAIL ') + m, v); return c; };
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], f = (v, n = 2) => +Number(v).toFixed(n), D = Math.PI / 180;
const FILM = 'METAR KSFO 082356Z 30010KT 10SM CLR 17/08 A3010', T_FILM = Date.parse('2026-11-08T23:56:22Z');
const state = (t, metar = FILM) => buildEnvState(t, { mode: 'snapshot', overridden: true, reports: [metar], live: true, groundY: 3 });
// the scene's light as renderer3 sets it up (clear sky): calibrated model, white balance, exposure of an 18 % card at the display's 18 %
function scene(t) {
  const st = state(t), air = clearDayAir(t), cal = SM.sunCalibration(st, air.mie), I = 20 * (cal.k ?? 0.87), L = SM.modelLight(st.sun.dir, air.mie, I);
  const sy = Math.max(0, st.sun.dir[1]), E = L.sunColor.map((v, k) => v * sy + Math.PI * L.skyUp[k]); const wb = whiteBalance(L.sunColor, st.sun.el, 1), ex = 1.0 * Math.PI / lum(E);
  const show = (c) => hsv(display(applyWB(wb.M, c).map(v => v * ex))); const sky = (az, el) => skyRadiance(directionWorld(az, el), st.sun.dir, { mie: air.mie }).map(v => v * I);
  return { st, air, I, L, E, wb, ex, show, sky };
}
const at = (day, el, evening = true) => { let best = null; for (let m = 0; m < 1440; m += 2) { const t = Date.parse(day + 'T08:00:00Z') + m * 60e3, s = state(t); if ((s.sun.az > 180) !== evening) continue; const d = Math.abs(s.sun.el - el); if (!best || d < best.d) best = { d, t }; } return best.t; };

{ // ------------------------------------------------------------------------------------------------ A-SKY
  for (const [name, t, lim = 40] of [['film (8 Nov 23:56Z)', T_FILM], ['Sun 20 deg', at('2026-11-08', 20)], ['Sun 36 deg (noon)', at('2026-11-08', 36, false)], ['Sun 6 deg', at('2026-11-08', 6), 64]]) {
    const S = scene(t); let n = 0, inn = 0, lo = 999, hi = -999; const worst = [];
    for (let az = 0; az < 360; az += 10) for (const el of [0.5, 1, 2, 3, 5, 8, 12, 18, 25, 35, 50, 70]) {
      const d = directionWorld(az, el), ang = Math.acos(Math.min(1, d.reduce((s, v, k) => s + v * S.st.sun.dir[k], 0))) / D; if (ang <= lim) continue;
      const [h, s] = S.show(S.sky(az, el)); n++; const good = (h >= 190 && h <= 230) || s < 0.03; if (good) inn++; else worst.push([az, el, f(h, 0), f(s)]); if (s >= 0.03) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
    }
    ok(inn === n, `A-SKY ${name}: sky beyond ${lim} deg from the Sun has hue 190-230`, `${inn}/${n}, ${f(lo, 0)}-${f(hi, 0)} ${JSON.stringify(worst.slice(0, 6))}`);
    // aloft deeper blue than the horizon
    const a = S.show(S.sky(S.st.sun.az + 180, 60)), b = S.show(S.sky(S.st.sun.az + 180, 1)); ok(a[1] > b[1] + 0.1, `A-SKY ${name}: blue aloft, whitish at the horizon`, `sat ${f(a[1])} at 60 deg, ${f(b[1])} at 1 deg`);
  }
  const S = scene(T_FILM), w = S.show(S.sky(S.st.sun.az + 4, 3)); ok(w[0] < 60 || w[1] < 0.05, 'A-SKY film: warm or white next to the Sun', w.map(v => f(v)).join(' '));
}
{ // ------------------------------------------------------------------------------------------------ A-DOME
  const sh = (S) => EX.domeShift(S.st.sun.el, lum(S.L.sunColor) * S.st.sun.dir[1] / lum(S.E)), F = scene(T_FILM), N = scene(Date.parse('2026-06-21T20:10:00Z')), T = scene(Date.parse('2026-11-08T21:05:00Z'));
  const d = sh(F), tg = F.st.exposure.ev100Target, b = (ev) => EX.incidentBound(ev, tg, F.st.sun.elTrue, d);
  ok(d > 1.0 && d < 1.4, 'A-DOME film: dome reading above the horizontal one by 1.0-1.4 EV', f(d)); ok(sh(T) < 0.4, 'A-DOME Sun 33 deg: below 0.4 EV', f(sh(T)));
  ok(sh(N) === 0 && EX.domeShift(30, 0) === 0 && EX.domeShift(-3, 0.5) === 0, 'A-DOME: none at summer noon, without a beam, below the horizon');
  ok(b(13.08) > 13.4 && b(13.08) < tg + d && b(14.1) === 14.1 && Math.abs(b(16) - (tg + d + 1)) < 1e-9, 'A-DOME film: reading 13.08 raised, 14.1 kept, 16 bounded', [13.08, 14.1, 16].map(v => f(b(v))).join(' '));
  ok(EX.incidentBound(13.25, 11.97, 22) === EX.incidentBound(13.25, 11.97, 22, 0) && EX.incidentBound(12.4, 13, 40, 0) === 12.4, 'A-DOME: no shift, no change');
}
{ // ------------------------------------------------------------------------------------------------ A-WB
  const card = (S) => S.show(S.E.map(v => v * 0.18 / Math.PI)); const sunCard = (S) => S.show(S.L.sunColor.map(v => v * 0.6 / Math.PI));
  const noon = scene(at('2026-06-21', 75, false)), noonN = scene(at('2026-11-08', 36, false)), film = scene(T_FILM), low = scene(at('2026-11-08', 2));
  for (const [n, S] of [['summer noon', noon], ['November noon', noonN]]) ok(card(S)[1] < 0.05, `A-WB ${n}: 18 % grey card neutral (saturation < 0.05)`, card(S).map(v => f(v)).join(' ') + ` white ${S.wb.whiteCCT} K`);
  ok(card(film)[1] < 0.06, 'A-WB film: grey card near neutral', card(film).map(v => f(v)).join(' ') + ` white ${film.wb.whiteCCT} K, beam ${film.wb.sunCCT} K, degree ${f(film.wb.degree)}`);
  const c = sunCard(low); ok(c[0] > 5 && c[0] < 50 && c[1] > 0.2, 'A-WB Sun 2 deg: sunlit white paint warm', c.map(v => f(v)).join(' ') + ` white ${low.wb.whiteCCT} K, beam ${low.wb.sunCCT} K`);
  ok(1e6 / low.wb.whiteCCT - 153.8 <= WB_MAX_MIRED + 0.5, 'A-WB: shift limited to 40 mired', low.wb.whiteCCT);
  const I = (M) => M.every((r, i) => r.every((v, j) => v === (i === j ? 1 : 0)));
  ok(I(whiteBalance([1, 0.6, 0.2], -5, 1).M) && I(whiteBalance([1, 0.6, 0.2], 30, 0).M), 'A-WB: none after dusk or under a closed cloud deck');
  const c0 = [1.4, 0.95, 0.5], W = whiteBalance(c0, 20, 1); ok(Math.abs(lum(applyWB(W.M, c0)) / lum(c0) - 1) < 1e-9, 'A-WB: luminance of the reference colour unchanged'); ok(cct(applyWB(W.M, c0)) > cct(c0), 'A-WB: moves toward daylight', `${f(cct(c0), 0)} -> ${f(cct(applyWB(W.M, c0)), 0)} K`);
}
{ // ------------------------------------------------------------------------------------------------ A-VIS
  const S = state(T_FILM), air = S.atm.clearAir; ok(S.atm.visLowerBound && S.atm.visualRange.src === 'inf' && S.atm.visualRange.reportedAtLeastM >= 16090, 'A-VIS 10SM: lower bound kept, visual range inferred', JSON.stringify(S.atm.visualRange));
  ok(S.atm.visualRange.m > 60e3 && S.atm.visualRange.m < 90e3, 'A-VIS November clear day 60-90 km', f(S.atm.visualRange.m / 1000, 1) + ' km');
  ok(Math.abs(air.visualRangeM - KOSCHMIEDER / air.sigma) < 1, 'A-VIS Koschmieder'); ok(AOD550_MONTH.length === 12 && clearDayAOD(Date.parse('2026-04-15T12:00Z')) > 0.09, 'A-VIS spring haze from the climatology');
  for (const [m, sm] of [['3SM BR', 3], ['6SM HZ', 6], ['1/2SM FG', 0.5]]) { const s = state(T_FILM, FILM.replace('10SM CLR', m + ' CLR')); ok(!s.atm.visLowerBound && s.atm.visualRange.src === 'obs' && Math.abs(s.atm.visualRange.m - sm * 1609.344) < 1, `A-VIS ${m}: as reported`, JSON.stringify(s.atm.visualRange)); }
  const tr = [5e3, 20e3, 50e3].map(d => Math.exp(-clearTau(air, [0, 60, 0], [d, 300, 0]))); ok(tr[0] > 0.7 && tr[1] > 0.35 && tr[2] > 0.08 && tr[2] < 0.3, 'A-VIS transmittance at 5 / 20 / 50 km', tr.map(v => f(v)).join(' / '));
  const H = SM.hazeCoeffs(air.mie), sg = [0, 1, 2].map(k => H.R[k] + H.M[k]); ok(sg[2] > sg[1] && sg[1] > sg[0], 'A-VIS haze extinction rises from red to blue', sg.map(v => v.toExponential(2)).join(' ')); ok(Math.abs(sg[1] / air.sigma - 1) < 0.12, 'A-VIS green channel = the visual range', f(sg[1] / air.sigma, 3));
}
{ // ------------------------------------------------------------------------------------------------ A-PLUME (JS mirror of Sky.hazeDir)
  const S = scene(T_FILM), s = S.st.sun.dir; const norm = (v) => { const l = Math.hypot(...v); return v.map(c => c / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const hazeDir = (rd) => { const y = Math.max(rd[1], 0) * 0.5 + 0.012, c = Math.sqrt(1 - y * y), sh = Math.hypot(s[0], s[2]), ax = [s[0] / sh, s[2] / sh], px = [-ax[1], ax[0]]; const ca = Math.min(1, Math.max(-1, (dot(rd, s) - y * s[1]) / (c * sh))), sa = Math.sqrt(1 - ca * ca) * (rd[0] * px[0] + rd[2] * px[1] < 0 ? -1 : 1); return [(ax[0] * ca + px[0] * sa) * c, y, (ax[1] * ca + px[1] * sa) * c]; };
  const src = fs.readFileSync(path.join(ROOT, 'js/three/sky.js'), 'utf8'); ok(/hazeDir\(rd\) \{[\s\S]{0,260}mul\(0\.5\)\.add\(0\.012\)/.test(src), 'A-PLUME the shader uses the same mapping');
  const L = (rd) => lum(skyRadiance(hazeDir(rd), s, { mie: S.air.mie })); const Lh = (az) => lum(skyRadiance(directionWorld(az, 0.7), s, { mie: S.air.mie }));
  for (const el of [-15, -30, -60]) { const rd = directionWorld(S.st.sun.az, el); const h = hazeDir(rd); ok(Math.abs(Math.acos(dot(norm(h), s)) - Math.acos(dot(rd, s))) / D < 1.5, `A-PLUME ${el} deg under the Sun: haze taken at the view's own angle from the Sun`, f(Math.acos(dot(norm(h), s)) / D, 1) + ' / ' + f(Math.acos(dot(rd, s)) / D, 1)); }
  const r = L(directionWorld(S.st.sun.az, -60)) / Lh(S.st.sun.az), side = L(directionWorld(S.st.sun.az, -60)) / L(directionWorld(S.st.sun.az + 180, -60)); ok(r < 0.35, 'A-PLUME looking 60 deg down toward the Sun: haze not the glow around the Sun', f(r)); ok(side < 2.2, 'A-PLUME Sun side / far side of a steep downward view', f(side));
}
{ // ------------------------------------------------------------------------------------------------ A-MOONV
  const S = scene(T_FILM), m = SM.moonDisc(S.st); const bg = lum(S.sky(S.st.moon.az, S.st.moon.el)) * SM.LUX_PER_UNIT; const c = m ? m.cdm2 / bg : 0; ok(S.st.moon.lit < 0.02 && c < 0.005, 'A-MOONV film: 0.4 % lit crescent invisible in daylight', `lit ${f(S.st.moon.lit, 4)}, ${m && f(m.cdm2, 1)} cd/m2 on ${f(bg, 0)}, contrast ${c.toExponential(1)}`);
  let full = null; for (let h = 0; h < 24 * 20; h += 3) { const s = state(T_FILM + h * 3600e3); if (s.moon.el > 20 && (!full || s.moon.lit > full.moon.lit)) full = s; } const q = SM.moonDisc(full); ok(q.cdm2 > 1500 && q.cdm2 < 6000, 'A-MOONV full Moon 1,500-6,000 cd/m2', f(q.cdm2, 0)); ok(q.cdm2 > 100 * m.cdm2, 'A-MOONV luminance of the lit part follows the phase');
  ok(/clamp\(cC\.rgb[^\n]*, lo, hi\)/.test(fs.readFileSync(path.join(ROOT, 'js/three/engine.js'), 'utf8')), 'A-MOONV sharpening clamped (no dark ring around the Sun / Moon disc)');
}
{ // ------------------------------------------------------------------------------------------------ A-PROBE (a synthetic terrain: bay to the east, a 300 m ridge 6 km west)
  const h = (x, z) => x > 2500 ? -3 : x < -5500 && x > -6500 ? 300 : 5; const T = horizonTable(h, [0, 23, 0], { airfield: (x, z) => Math.abs(x) < 2500 && Math.abs(z) < 2500 }); const cell = (az, el) => { const i = Math.floor((az + 360) % 360 / 360 * TAB_W), j = Math.floor((el - EL0) / (EL1 - EL0) * TAB_H), o = (j * TAB_W + i) * 4; return [...T.slice(o, o + 4)]; };
  ok(cell(90, -0.5)[0] > 0.9 && cell(90, -0.4)[1] > 0.9, 'A-PROBE bay below the eastern horizon'); ok(cell(270, 1.8)[0] > 0.9 && cell(270, 1.8)[3] > 0.9, 'A-PROBE ridge above the western horizon', cell(270, 1.8).map(v => f(v)).join()); ok(cell(270, 4)[0] === 0 && cell(90, 1)[0] === 0, 'A-PROBE sky above'); ok(cell(270, -10)[3] < -0.5, 'A-PROBE airfield at the feet');
  let full = 0, n = 0; for (let j = 0; j < TAB_H; j++) if (EL0 + (j + 1) * (EL1 - EL0) / TAB_H < -1) for (let i = 0; i < TAB_W; i++) { n++; full += T[(j * TAB_W + i) * 4]; } ok(full / n > 0.999, 'A-PROBE nothing but ground below -1 deg (no horizon glow under the horizon)', f(full / n, 4));
  ok(lum(ALBEDO.airfield) < 0.15 && ALBEDO.hills.every(v => v < 0.07) && lum(ALBEDO.bay) < 0.06, 'A-PROBE measured reflectances dark'); ok(ALBEDO.airfield[2] / ALBEDO.airfield[0] > 0.6, 'A-PROBE');
}
{ // ------------------------------------------------------------------------------------------------ A-PAINT
  const src = fs.readFileSync(path.join(ROOT, 'js/three/aircraft.js'), 'utf8'), cap = +/PAINT_F_MAX = ([\d.]+)/.exec(src)[1]; const F = (nv) => 0.04 + 0.96 * (1 - nv) ** 5, coat = (nv) => F(nv) * Math.min(1, cap / F(nv));
  ok(coat(1) === F(1) && coat(0.5) === F(0.5), 'A-PAINT normal and 60 deg incidence unchanged'); ok(coat(0.05) <= 0.14 && cap >= 0.08, 'A-PAINT grazing reflectance 2-3.5 x normal incidence (glossy, no mirror)', cap); ok((src.match(/topCoat\(/g) || []).length >= 2 && /specularIntensityNode/.test(src), 'A-PAINT both airliner materials (textured liveries and procedural airframes)');
}
{ // ------------------------------------------------------------------------------------------------ A-LIC
  const lic = fs.readFileSync(path.join(ROOT, 'docs/licences/BSD-3-Clause_Bruneton2017.txt'), 'utf8'), data = fs.readFileSync(path.join(ROOT, 'data/sky_spectral.js'), 'utf8');
  for (const [n, s] of [['docs/licences', lic], ['data/sky_spectral.js', data]]) ok(/Copyright \(c\) 2017 Eric Bruneton/.test(s) && /Redistributions in binary form must reproduce/.test(s) && /THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS/.test(s) && /Neither the name of the copyright holder nor/.test(s), `A-LIC full BSD-3-Clause text in ${n}`); ok(/\/\*!/.test(data), 'A-LIC banner comment kept by the bundler (/*!)');
  const bad = ['tools/trailer/long/assemble_long.py', 'tools/trailer/track/assemble_track.py'].filter(p => /eq=[^'\]]*saturation/.test(fs.readFileSync(path.join(ROOT, p), 'utf8'))); ok(!bad.length, 'no eq=saturation in the video assembly', bad.join());
}
console.log(`${fails ? 'FAIL' : 'PASS'}: light and colour ${checks - fails}/${checks} checks`); process.exit(fails ? 1 : 0);
