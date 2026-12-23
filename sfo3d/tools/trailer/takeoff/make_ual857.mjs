#!/usr/bin/env node
// Shot list of the take-off film: UAL857, 777-300ER N2639U, SFO G13 -> runway 28R -> climb-out, 8 Nov 2026 -> shotlist.json.
//   node make_ual857.mjs [out.json]
// 120 beats a minute = 12 frames a beat, 48 a bar: every cut lies on a beat, the acts change on the bars of the score (music.py reads the marks written here).
// From film second 56 on the clock runs without a gap (the recorded pace); only the lift-off is stretched, and labelled.
// The aircraft points nose right up to the hold, nose left on the runway seen from the sunlit south side; views along the runway or from above lie between.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; const HERE = path.dirname(fileURLToPath(import.meta.url));
const NOTES = 30;                                                                                    // seconds of closing notes after the last picture
const S = [], lab = [], marks = {}; let film = 0, T = null; const LIFT = 1846.159, ROLL = 1808.621, GEAR = 1849.823;
/** shot(id, seconds, {T0 | none = goes on where the last one ended, speed: number | [[s, rate], ...], camera ...}) */
const shot = (id, dur, o) => { const { T0 = T, speed = 1, ...r } = o; const s = { id, dur, time: { T0: +T0.toFixed(4), speed }, ...r }; S.push(s); T = T0 + adv(speed, dur); film = +(film + dur).toFixed(4); return s; };
const adv = (v, d) => { if (!Array.isArray(v)) return v * d; let t = v[0][0] * v[0][1]; for (let i = 1; i < v.length; i++) t += (v[i][0] - v[i - 1][0]) * (v[i][1] + v[i - 1][1]) / 2; const e = v[v.length - 1]; return t + (d - e[0]) * e[1]; };
const K = (...k) => ({ keys: k }), ac = (v, o) => ({ in: 'ac', at: v, ...o }), acK = (...k) => ({ in: 'ac', ...K(...k) }), yaw = (v, o) => ({ in: 'acyaw', at: v, ...o }), yawK = (...k) => ({ in: 'acyaw', ...K(...k) }), rwy = (a, h, l) => ({ in: 'rwy:28R', at: [a, h, l] }), rwyK = (...k) => ({ in: 'rwy:28R', ...K(...k) }), ground = (x, h, z) => ({ in: 'ground', at: [x, h, z] });
// a camera flying along: offsets [ahead of the nose, up, right] on the climb-out heading, but in fixed directions (a turn of the aircraft does not swing the camera)
const HD = 298 * Math.PI / 180, along = (smooth, ...k) => ({ in: 'acpos', smooth, ...K(...k.map(([t, [a, h, r], o]) => [t, [+((a + 36.9) * Math.sin(HD) - r * Math.cos(HD) * -1).toFixed(2), h, +(-(a + 36.9) * Math.cos(HD) + r * Math.sin(HD)).toFixed(2)], ...(o ? [o] : [])])) });
const s = { ease: 'smooth' }, ss = { ease: 'smoother' }, x = { ease: 'expo' }, lin = { ease: 'linear' }, TOWER = (az) => ({ in: 'world', at: [+(-739 + 4.4 * Math.sin(az * Math.PI / 180)).toFixed(2), 62.15, +(323.5 - 4.4 * Math.cos(az * Math.PI / 180)).toFixed(2)] });   // in the cab, a metre behind the glass, between two joints of the panes (they stand every 15 degrees from north: az = 7.5 + 15 n)

// copies per frame: 6 px apart at half a frame of shutter; where the background streaks and nothing in it is read, wider apart and a shorter shutter
const slow = { px: 8, shutter: 0.45, max: 24, fan: 9 }, fast = { px: 10, shutter: 0.38, max: 20, fan: 9 }, streak = { px: 13, shutter: 0.35, max: 8, fan: 8 };   // (fan: sub-frames where a turning fan is large, spread evenly over the gap between two blades, page.js fanBlur: 4 or 5 of them showed as fine lines)
// ================================================================ I. gate G13, 0-14.5 (the bridges are away, the last vehicles gone)
shot('g1_fan', 4.5, { blur: slow, T0: 229.6, platform: 'dolly', eye: yawK([0, [-18.4, 2.1, 16.6]], [4.5, [-15, 1.9, 21.3], s]), aim: acK([0, [-26.6, 2.75, 9.9]], [1, [-26.4, 2.8, 9.7], s], [4.5, [-20.5, 4.6, 5], ss]), fov: K([0, 20], [1, 21, s], [4.5, 48, ss]) });
shot('g2_reg', 3.5, { blur: fast, platform: 'tripod', eye: ground(-1688, 2.0, -32), aim: acK([0, [-57.2, 5.1, 2.8]], [1.75, [-57.2, 5.1, 2.8]], [2.5, [-64, 12, 0], x]), fov: K([0, 8.4], [1.75, 7.6], [2.5, 22, x], [3.5, 23]) });
shot('g3_title', 6.5, { blur: slow, platform: 'drone', eye: yawK([0, [16, 6, 40]], [6.5, [40, 22, 84], s]), aim: yawK([0, [-20, 6, 0]], [6.5, [-22, 2, -14], s]), fov: 42 });
// ================================================================ II. push-back, engine start, taxi, hold, line-up, 14.5-56
marks.push = 16;
shot('p1_tug', 4, { blur: { ...slow, fan_px: 150 }, T0: 245.61, platform: 'dolly', eye: yawK([0, [12, 0.9, 12]], [4, [10.5, 1.2, 14.5], s]), aim: acK([0, [-3.5, 1.2, 0]], [2.2, [-3.5, 1.6, 0]], [4, [-6, 4.6, 0], s]), fov: K([0, 16], [4, 32, s]) });
shot('p2_push', 5.5, { track: ['a75da2'], blur: slow, speed: 12, platform: 'drone', eye: { in: 'ground', ...K([0, [-1815, 17, -60]], [5.5, [-1826, 13, -50], lin]) }, aim: { in: 'ground', ...K([0, [-1634, 12, -26]], [2.75, [-1668, 13, -68], lin], [5.5, [-1708, 14, -92], lin]) }, fov: 26 });
shot('e1_start', 3.5, { blur: { ...slow, fan: 12 }, T0: 420, platform: 'tripod', eye: ground(-1580, 1.8, -70), aim: ac([-26.6, 3.1, 10.2]), fov: K([0, 4.3], [3.5, 2.8]) });
shot('t1_tower', 4, { blur: slow, T0: 1104, speed: 8, platform: 'tower', eye: TOWER(337.5), aim: yaw([-36, 6, 0], { smooth: 4 }), place: K([0, [0.24, -0.02]], [1.2, [0.22, -0.02]], [4, [0, 0], s]), fov: { frame_m: K([0, 270], [1, 262, s], [4, 90, s]) } });
shot('j1_cross', 4, { blur: slow, T0: 1396.7, platform: 'remote', eye: rwy(2092, 1.4, 100), aim: yaw([60, 15, 6]), place: [-0.3, 0], fov: 9.5 });
shot('t2_taxi', 4.5, { blur: slow, T0: 1487, platform: 'remote', eye: rwy(560, 1.2, 91), aim: acK([0, [-10, 12.5, 0]], [1.25, [-10, 12.5, 0]], [4.5, [-4, 5.2, 0], ss]), fov: K([0, 7], [1.25, 6.8], [4.5, 2.4, ss]) });
shot('h1_hold', 3.5, { blur: fast, T0: 1702, platform: 'remote', eye: rwy(90, 1.3, -95), aim: acK([0, [-35, 9, 0]], [0.6, [-34, 9, 0]], [3, [-13.5, 5.6, 0], s]), fov: K([0, 12.5], [0.6, 12.2], [3, 5.2, ss], [3.5, 5.1]) });
shot('h2_landing', 5, { blur: { px: 7.5, shutter: 0.38, max: 12, fan: 5 }, T0: 1707.3, platform: 'remote', eye: rwy(-120, 1.2, -140), aim: yaw([-20, 19, 0]), fov: K([0, 14.5], [5, 12.6]) });
shot('l1_lineup', 7.5, { blur: streak, T0: 1735.5, speed: 8, platform: 'drone', eye: rwyK([0, [-230, 80, 40]], [7.5, [-150, 63, 0], s]), aim: yawK([0, [-36, 3, 0]], [4.5, [-36, 3, 0]], [7.5, [30, 3, 0], s]), fov: K([0, 36], [7.5, 44]) });   // always looking down the runway: from straight above, the turn at 8x spun the whole picture
if (film !== 56) throw new Error('the take-off starts at 56, not ' + film);
// ================================================================ III. take-off, recorded pace; the aircraft moves off at film second 64
shot('r0_head', 3, { blur: slow, T0: ROLL - 8, platform: 'remote', eye: rwy(1100, 1.2, -78), aim: acK([0, [-5, 12, 0]], [3, [-5, 7.5, 0]]), fov: K([0, 2.9], [3, 1.6]) });
shot('r1_fan', 3, { blur: { ...slow, fan: 12 }, platform: 'remote', eye: rwy(330, 1.4, -78), aim: ac([-26.6, 2.3, -10.3]), fov: K([0, 1.5], [3, 1.28]) });
marks.roll = 64;
shot('r2_brakes', 4.5, { blur: fast, platform: 'remote', eye: rwy(-31, 1.2, -80), aim: acK([0, [-37, 1.9, -5.6]], [2.6, [-37, 1.9, -5.6]], [3.35, [-35, 8.5, 0], x]), fov: { frame_m: K([0, 9], [2.6, 7.6], [3.35, 44, x], [4.5, 47]) } });
shot('r3_pace', 4.5, { platform: 'drone', eye: rwyK([0, [-52, 70, 0.4]], [4.5, [8, 62, 0.4], { ease: 'in' }]), aim: rwyK([0, [17, 0, 0.2]], [4.5, [78, 0, 0.2], { ease: 'in' }]), fov: 46 });   // the whole aircraft from the first frame on
shot('r4_nosegear', 3, { platform: 'onboard', eye: ac([-14, 1.15, 0.9]), aim: ac([30, 2.2, -0.6]), fov: 60, blur: { ...streak, max: 6 } });
shot('r5_heli', 3.5, { blur: fast, platform: 'helicopter', eye: rwyK([0, [130, 80, -150]], [3.5, [330, 72, -150], lin]), aim: yawK([0, [-14, 4, 0]], [3.5, [-52, 4, 0], lin]), fov: 30 });
shot('r6_wheels', 2.5, { platform: 'remote', eye: rwy(320, 1.0, -84), aim: acK([0, [-29.3, 3.8, -5.6]], [1.4, [-32.4, 3.5, -5.6], s], [2.5, [-33, 3.4, -5.6]]), fov: { frame_m: K([0, 19.5], [1.4, 15.6, s], [2.5, 15]) }, blur: streak });   // in from the whole name to the wheels
shot('r7_north', 4, { blur: fast, platform: 'tripod', eye: rwy(430, 2.0, 215), aim: ac([-34, 15, 0]), fov: 14 });
shot('r8_tower', 4, { blur: fast, platform: 'tower', eye: TOWER(82.5), aim: ac([-34, 8, 0]), fov: { frame_m: K([0, 420], [0.75, 400], [1.5, 56, x], [4, 46]) } });
shot('r9_fin', 3.5, { blur: streak, platform: 'onboard', eye: ac([-73.5, 19.6, 0]), aim: ac([0, 4, 0]), fov: 50 });
shot('r10_front', 4.5, { blur: slow, platform: 'remote', eye: rwy(1820, 1.3, -78), aim: ac([-10, 12.5, 0]), fov: K([0, 6.8], [4.5, 9]) });   // past the hold sign of taxiway E: from 1980 it stood in front of the wheels and was cropped at the cut
// ================================================================ IV. rotation, lift-off (slowed), gear, climb
shot('u1_rotate', 4, { blur: { ...fast, fan_px: 110 }, speed: [[0, 1], [2.5, 1], [3.5, 0.5], [4, 0.5]], platform: 'remote', eye: rwy(1800, 1.2, -130), aim: ac([-36, 9, 0]), fov: { frame_m: 46 } });
{ const a = 4, slow = 0.25; let k = 0, hi = 3; for (let i = 0; i < 40; i++) { const m = (k + hi) / 2; if (T + m + 1.4 * (1 + slow) / 2 + (a - m - 1.4) * slow < LIFT) k = m; else hi = m; } marks.liftoff = film + a;   // full speed for k seconds, then down to a quarter; the wheels leave the ground 4 s in
  shot('u2_liftoff', 6.5, { blur: { ...streak, px: 14, max: 10 }, speed: [[0, 1], [+k.toFixed(3), 1], [+(k + 1.4).toFixed(3), slow], [5.3, slow], [6.1, 1]], platform: 'remote', eye: rwy(2070, 1.0, -100), aim: acK([0, [-45, 3.6, -5.6]], [2.4, [-39, 3.6, -5.6], s], [4, [-38.2, 3.6, -5.6]], [5.2, [-38.2, 3.4, -5.6]], [6, [-37, 8.5, 0], x]), fov: { frame_m: K([0, 12.5], [4, 14.3, s], [5.2, 14], [6, 50, x], [6.5, 53]) } }); }
shot('u3_heli', 2, { blur: fast, platform: 'helicopter', eye: rwyK([0, [2260, 62, -150]], [2, [2410, 64, -150], lin]), aim: yaw([-34, 0, 4]), fov: 32 });
marks.gear = +(film + GEAR - T).toFixed(3); marks.gear_up = +(film + GEAR + 6.93 - T).toFixed(3);
shot('k1_gear', 5.5, { blur: { ...streak, px: 17, max: 10, fan_px: 150 }, platform: 'remote', eye: rwy(2990, 1.2, -120), aim: acK([0, [-29, 2.4, 0]], [0.6, [-29, 2.4, 0]], [1.3, [-36, 2.4, 0], x]), fov: { frame_m: K([0, 38], [0.6, 37], [1.3, 13, x], [5.5, 14]) } });   // the doors open, the trucks tilt, the legs fold: all of it close, then the rest from under the belly
shot('k2_belly', 2.5, { blur: { ...streak, max: 6 }, platform: 'onboard', eye: ac([-15, 1.3, 0.2]), aim: ac([-40, 1.4, 0]), fov: 58 });
shot('c0_over', 4.5, { blur: fast, platform: 'tripod', eye: rwy(3819, 1.8, -202), aim: ac([-34, 4, 0]), fov: 12 });
shot('c1_climb', 4, { blur: fast, platform: 'camera_plane', eye: along(3, [0, [90, 62, -90]], [4, [30, 70, -110], lin]), aim: yaw([-36, 6, 0]), fov: 34 });
shot('c2_air', 7, { blur: { ...streak, px: 16, max: 7 }, platform: 'camera_plane', eye: along(3, [0, [20, 12, -150]], [7, [-60, 26, -170], s]), aim: acK([0, [-11, 5.6, 0]], [1.6, [-11, 5.6, 0]], [5.3, [-34, 6, 0], ss]), fov: K([0, 6.6], [1.6, 6.2], [5.3, 24, ss], [7, 26]) });
{ const D = 9.5, q = (d) => ({ blur: { ...fast, px: 14 }, platform: 'camera_plane', eye: { ...along(6, ...[[0, [330, 34, -60]], [12, [-60, -58, -64]]].map(k => [k[0] - d, k[1], lin])) }, aim: { in: 'acyaw', smooth: 6, ...K(...[[0, [-30, 0, 10]], [8.4, [-30, 0, 10]], [12, [-520, -110, 60], s]].map(k => [k[0] - d, ...k.slice(1)])) }, fov: K([-d, 20], [8 - d, 32]) });
  shot('c3_back', D, q(0)); shot('c4_bay', 12 - D, { ...q(D), no_subject: true }); }                          // (one move in two entries: the aircraft leaves over the camera, the airport and the Bay stay for the notes)
// exposure (EV at ISO 100) by hand: one sun, one white aircraft, so nearly one exposure; the meter (film.mjs meter) read 14.0 to 15.8 and would make the fuselage jump at every cut
const EV = { g1_fan: 15.25, g2_reg: 15.2, g3_title: 15.1, p1_tug: 15.2, p2_push: 15.05, e1_start: 15.1, t1_tower: 14.95, j1_cross: 14.9, t2_taxi: 14.95, h1_hold: 15.15, h2_landing: 15, l1_lineup: 14.85, r0_head: 14.85, r1_fan: 15, r2_brakes: 14.85, r3_pace: 14.85, r4_nosegear: 14.5, r5_heli: 14.85, r6_wheels: 15.1, r7_north: 15, r8_tower: 14.8, r9_fin: 14.85, r10_front: 14.8, u1_rotate: 15.1, u2_liftoff: 15.2, u3_heli: 14.95, k1_gear: 15, k2_belly: 14.7, c0_over: 14.85, c1_climb: 14.95, c2_air: 15.2, c3_back: 14.85, c4_bay: 14.85 };
for (const q of S) { if (!EV[q.id]) throw new Error('no exposure: ' + q.id); q.ev = EV[q.id]; }
// ================================================================ what is written on the picture (assemble.py); times of day: F0 + T, Pacific Standard Time
const st = (id) => { let t = 0; for (const q of S) { if (q.id === id) return t; t += q.dur; } throw new Error('no shot ' + id); }, en = (id) => st(id) + S.find(q => q.id === id).dur; const cap = (at, to, text, sub) => lab.push({ kind: 'caption', at: +at.toFixed(3), to: +to.toFixed(3), text, ...(sub ? { sub } : {}) });
cap(st('g2_reg') + 0.3, en('g2_reg'), 'Boeing 777-300ER', 'N2639U at gate G13');
lab.push({ kind: 'title', at: st('g3_title') + 0.5, to: en('g3_title') - 0.2, text: 'United 857', lines: ['San Francisco to Shanghai Pudong', '8 November 2026, from recorded ADS-B positions'] });
cap(marks.push, en('p1_tug'), 'Push-back', '12:50 PST'); cap(st('p2_push'), en('p2_push'), 'Push-back', '12:50 PST, time-lapse 12x');
cap(st('e1_start') + 0.2, en('e1_start'), 'Engine start', 'modelled, the time is not recorded');
cap(st('t1_tower'), en('t1_tower'), 'Taxi to runway 28R', 'from the control tower, time-lapse 8x');
cap(st('j1_cross'), en('j1_cross'), 'Japan Airlines 1 departs ahead', 'runway 1R, 13:09 PST');
cap(st('h2_landing') + 0.4, en('h2_landing'), 'American 3035 lands', 'United 857 holds short of runway 28R');
cap(st('l1_lineup') + 0.2, en('l1_lineup'), 'Line-up', 'runway 28R, time-lapse 8x'); cap(st('r0_head'), marks.roll, 'Lined up, runway 28R', '13:16 PST');
lab.push({ kind: 'data', at: marks.roll, to: st('u3_heli'), show: ['kt'], text: 'Ground speed' }, { kind: 'data', at: st('u3_heli'), to: st('c3_back') + 8, show: ['kt', 'ft'], text: 'Ground speed, height' });
{ const rot = st('u1_rotate') + 1840.776 - S.find(q => q.id === 'u1_rotate').time.T0; cap(rot, st('u1_rotate') + 3, 'Rotation', '13:16 PST'); cap(st('u1_rotate') + 3, marks.liftoff, 'Rotation', '13:16 PST, slow motion down to 1/4 speed'); }
cap(marks.liftoff, en('u2_liftoff') - 0.5, 'Lift-off', '13:16 PST, slow motion down to 1/4 speed'); cap(en('u2_liftoff') - 0.5, en('u3_heli') - 0.2, 'Lift-off', '13:16 PST');
cap(marks.gear, marks.gear_up, 'Gear retracting'); cap(marks.gear_up, marks.gear_up + 2.6, 'Gear up');
// (closing notes: about four words a second)
lab.push({ kind: 'note', at: film + 0.6, to: film + 8.6, head: 'Recorded', body: ['Position, speed and time of every aircraft: ADS-B reports of 8 November 2026, collected by adsb.lol.', 'Weather: the airport\'s own report, few clouds at 800 ft and broken cloud at 20,000 ft.'] },
  { kind: 'note', at: film + 8.6, to: film + 18.2, head: 'Modelled', body: ['Aircraft move smoothly between the reports: up to 51 m behind on the take-off roll and 31 m at the start of the push-back.', 'Engine start, tug, jet bridges, flaps, landing gear timing and road traffic are estimates. The cameras are virtual.'] },
  { kind: 'note', at: film + 18.2, to: film + NOTES - 0.2, head: 'Sources', body: ['Flight data adsb.lol (ODbL 1.0). Map \u00a9 OpenStreetMap contributors (ODbL 1.0), SFO Museum, FAA. Road traffic after Caltrans counts.', 'Imagery USDA NAIP, USGS Landsat. Terrain USGS 3DEP. Land cover NLCD, \u00a9 ESA WorldCover 2021. Weather NOAA. Haze AERONET, NASA Ames.', 'Aircraft models FlightGear (GPL 2). Score made for this film. Not affiliated with United Airlines.'] });
// for verify.mjs: the shot and second of every label, and the event it (or the cut) names
{ const EVENT = { 'Push-back': 'push', Rotation: 'rotate', 'Lift-off': 'liftoff', 'Gear retracting': 'gear_move', 'Gear up': 'gear_up' }; const where = (t) => { let f0 = 0; for (const q of S) { if (t < f0 + q.dur - 1e-9) return [q, +(t - f0).toFixed(3)]; f0 += q.dur; } return [S[S.length - 1], S[S.length - 1].dur]; };
  for (const m of lab) { const [q, s] = where(m.at); m.shot = q.id; m.s = s; if (m.kind === 'caption' && EVENT[m.text]) { m.event = EVENT[m.text]; delete EVENT[m.text]; } }   // (the first label that names it)
  for (const [k, e] of [['push', 'push'], ['roll', 'roll'], ['liftoff', 'liftoff'], ['gear', 'gear_move'], ['gear_up', 'gear_up']]) { const [q, s] = where(marks[k]); (q.marks ||= []).push({ s, event: e, what: 'beat or label' }); } }
const finish = { notes: NOTES, chapters: [['Gate and taxi', 0], ['Take-off', st('r0_head')], ['Lift-off and climb', st('u2_liftoff')]] };
console.log('film', film, 'T', T.toFixed(2)); fs.mkdirSync('/tmp', { recursive: true });
const L = { schema: 'sfo-film/1', title: 'UAL857', pack: 'pack/replay_20261108_2038_2126.json.gz', parked: 'pack/parked_20261108_2038.json', F0: '2026-11-08T20:45:58.662Z', hex: 'a28dc8', speed: 'reports', track: ['a55b50', 'abb94f', '868056', '8990ef', '86d646', 'aa8a07'], params: { wheelspin: '1', fanspin: '1', pushtug: '1', pushtugfrom: 'a28dc8:1794170280', rollsmooth: 'a28dc8:4', pathfit: 'a28dc8,a28dc8:1794172493-1794172556@1518.7/535.3/297.8' }, until: 1990, fps: 24, size: [2560, 1440], blur: { px: 6, shutter: 0.5, max: 24 }, music: { bpm: 120, seed: 7, lufs: -15, cues: { start: 0, pulse: marks.push, hold: 40, tension: 56, drop: marks.roll, build: 96, still: 100, peak: marks.liftoff, calm: 132, out: film, end: film + NOTES }, hits: [{ at: 8, g: 0.5 }, { at: 46.5, g: 0.35 }, { at: 65.5, g: 0.3 }, { at: 85.5, g: 0.35 }, { at: 110, g: 0.35 }] }, finish, marks, shots: S, labels: lab };
fs.writeFileSync(process.argv[2] || path.join(HERE, 'shotlist.json'), JSON.stringify(L, null, 1)); console.log(S.length, 'shots,', film, 's,', Math.round(film * 24), 'frames', marks);
