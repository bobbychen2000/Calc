// gen.mjs -> tools/film/shots.json: the shot list of the film, written in short form. Whatever lies on a line aircraft - sun, follows the climb or the body on its legs is worked out here from the
// simulator's pose, so run it again when the day, the drawn rotation (js/aircraft/ride.js) or the legs (js/aircraft/rig.js) have changed. Change a shot HERE, not in shots.json.
//   node tools/film/gen.mjs            writes tools/film/shots.json (a name: another file)
//   node tools/film/gen.mjs --check    exit code 1 and the differences when the stored list is not what comes out (tools/film/test_film.mjs asks the same)
// Then: check.mjs (faults), sight.mjs --sun (is the sun where it should be, and free), a still of what has changed.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { loadFacts, SHA3D } from './hero.mjs'; import { axes, inFrame, sub, dot } from './cam.mjs'; import { TEXTS } from './cards.mjs';

export async function make() {
const film = { day: '2026-11-10', hero: { airline: 'CES', icao: 'B77W', arrival: '14', departure: '16' }, fps: 24, bpm: 96, size: [1920, 1080] };
const F = await loadFacts(SHA3D, film), E = F.events, G = F.groundY, ctx = { pose: F.pose, groundY: G };
const sunDir = (t) => { const u = F.EPH.sunPosition(new Date(t)); return F.EPH.directionWorld(u.az, u.el); };
const r2 = (v) => +v.toFixed(2), r3 = (v) => +v.toFixed(3), NACELLE = [0.683, 0.178, 0.216];   // (NACELLE: how far the port engine moved when it got its true place, docs/phase4/moving_parts.md: forward, up, right; the points of b06 and c03 are those of the engine before)
const h = (...a) => ({ hero: a }), b = (...a) => ({ body: a }), fr = (from, at, ...a) => ({ from, at, hero: a }), rw = (rwy, s, lat, hh) => ({ rwy, s, lat, h: hh }), sd = (...a) => ({ stand: '267', local: a }), w = (...a) => ({ world: a });
/** d metres behind the body point c on the line from the sun, in the axes frozen at that instant */
const onSun = (ev, at, c, d, body = true) => { const t = E[ev] + at * 1000, X = axes({ kind: body ? 'body' : 'hero' }, t, ctx), Y = axes({ kind: 'hero' }, t, ctx), s = sunDir(t), p = inFrame(X, c).map((v, i) => v - s[i] * d), e = sub(p, Y.o); return [r2(dot(e, Y.f)), r2(e[1]), r2(dot(e, Y.r))]; };
/** the direction of the sun in the body axes */
const sunBody = (ev, at) => { const t = E[ev] + at * 1000, X = axes({ kind: 'body' }, t, ctx), s = sunDir(t); return [dot(s, X.f), dot(s, X.u), dot(s, X.r)]; };
const lift = (s) => Math.max(0, F.pose(E.liftoff + s * 1000).o[1] - F.pose(E.liftoff - 3000).o[1]), LO = (E.liftoff - E.takeoff) / 1000;
const LEGS = r2(F.pose(E.liftoff + 8000).lift), bf = (f, u, r) => b(f, r2(u - LEGS), r);   // (bf: a place on the body in flight, given above the wheels' track: there the body stands LEGS metres higher on its legs)
const S = [], B = 0.625, SS = 'sunset';
function shot(id, what, beats, ev, clock, keys, o = {}) {
  const dur = beats * B; S.push({ id, what, dur, clock: { ev, keys: clock.map(([t, s]) => [t, r2(s)]) }, cam: { keys: keys.map(([t, pos, aim, fov, x = {}]) => ({ t, pos, aim, fov, ...x })), ease: o.ease || 'smooth' }, lens: { shake: o.shake || 0, flare: o.flare || 0 }, ev: o.ev || 0, grade: o.grade || 'day', ...(o.label ? { label: o.label } : {}), ...(o.dip ? { dip: o.dip } : {}), ...(QUIET.has(id) ? { clockline: false } : {}), ...(o.render || FAST[id] ? { render: { ...(FAST[id] ? { n: FAST[id] } : {}), ...o.render } } : {}), note: o.note || '' });
}
const QUIET = new Set(['a04_over', 'a08_brakes', 'b02_stop', 'b05_push', 'b07_sunwheels', 'd05_sun']);   // (no small clock line: too many words for a phone)
const FAST = { a02_airport: 8, a04_over: 6, a08_brakes: 8, a09_tower: 8, b01_turns: 6, c06_edge: 8, c08_under: 8, c09_gone: 8, d02_gear: 8, d04_window: 8 };   // sub-frames of the shots with the fastest pans and moves: with 4 the edges, the lettering and the folding gear fall apart into four pictures
const lab = (text, at, len, x = {}) => ({ text, at, for: len, ...x });

// ================================================================ I  it comes (nose to the left, sun behind the camera)   0 - 27.5 s
shot('a01_lights', 'Head on in the blue, landing lights burning; the lens tears open and the three landing gears drop out of the belly.', 6, 'touchdown', [[0, -151.6], [3.75, -141.6]],
  [[0, h(84, -19, -5), h(17, 4.6, -0.6), 14], [0.5, h(83, -19, -4.6), h(15, 4.4, -0.5), 16], [2.0, h(79, -19, -2), h(6, 2.4, 0), 29], [3.75, h(68, -18, 0), h(6, 2.6, 0), 36]],
  { shake: 0.08, flare: 0.9, note: 'The zoom out is the hook: 14 to 36 deg. The gear runs from -150.4 to -143.4 s. Title over the left lower corner.' });
shot('a02_airport', 'The whole field in one picture: we sink from 160 m above the aircraft on to it, its shadow running beside it over the canal, both runways and both terminals ahead.', 6, 'touchdown', [[0, -20], [3.75, -13.9]],
  [[0, h(-200, 160, -108), h(450, -88, 52), 50], [3.75, h(-122, 72, -46), h(255, -52, 8), 45]], { shake: 0.03, label: lab('Simulated flight · real sun', 0.5, 2.9), note: 'The one big wide by day. Real sun behind the camera.' });
shot('a03_under', 'Lying among the approach lights: it comes head on, fills the frame and leaves over the top edge.', 5, 'touchdown', [[0, -13.8], [1.2, -11.75], [2.2, -10.95], [3.125, -10.45]],
  [[0, rw('36R', -215, -9, 1.6), rw('36R', -455, 0, 47), 28], [1.4, rw('36R', -215, -9, 1.6), rw('36R', -312, 0, 38), 44], [3.125, rw('36R', -215, -9, 1.6), rw('36R', -236, -2, 36), 62]], { shake: 0.15, flare: 0.6, note: 'Speed ramp 1.8x to 0.6x: slow when it is above us.' });
shot('a04_over', 'The same tripod turned round: in at the top, belly, flaps and fourteen wheels, then it sinks towards the lit runway and the airport swells up behind it.', 4, 'touchdown', [[0, -10.35], [0.75, -9.55], [2.5, -5.2]],
  [[0, rw('36R', -215, -9, 1.6), rw('36R', -180, -4, 50), 64], [0.75, rw('36R', -215, -9, 2.2), rw('36R', -50, 0, 27), 50], [2.5, rw('36R', -215, -9, 7), rw('36R', 250, 0, 24), 19]], { shake: 0.12, note: 'Clock runs on across the cut. Ramp 1x to 2.6x.' });
shot('a05_flare', 'Long lens across the grass: the whole aircraft in the sun, nose up, wheels reaching for the runway, the airport a streak behind it.', 5, 'touchdown', [[0, -3.95], [3.125, -0.55]],
  [[0, rw('36R', 470, -285, 2.6), h(1, 6, 0), 11], [3.125, rw('36R', 470, -285, 2.6), h(0, 6.3, 0), 9]], { shake: 0.05, note: 'Real time panning shot; the sunlit side, nose to the left.' });
shot('a06_touch', 'Touchdown in slow motion: the rear tyres find the runway, smoke bursts off them, the wheels are dragged up to speed.', 6, 'touchdown', [[0, -0.45], [1.25, 0], [3.75, 0.55]],
  [[0, h(-8.5, 0.8, -12.5), h(-0.5, 1.0, -5.6), 16, { blur: 0.35 }], [1.25, h(-8.3, 0.75, -12.5), h(-0.6, 0.95, -5.6), 17, { blur: 0.35 }], [3.75, h(-9.5, 0.8, -13.5), h(-1.5, 1.4, -5.2), 25, { blur: 0.25 }]], { shake: 0.1, label: lab('Touchdown · runway 36R', 1.25, 2.4), note: 'Contact at 1.25 s = film second 17.5, a bar line.' });
shot('a07_spoilers', 'On its back: the spoiler panels snap up on both wings, the nose comes down, two and a half kilometres of runway ahead; the camera backs up over the fin.', 4, 'touchdown', [[0, 0.55], [2.5, 2.9]],
  [[0, b(-19, 14, 0), b(9, 5, 0), 54], [2.5, b(-31.5, 21.5, 0), b(8.5, 9, 0), 52]], { shake: 0.12, note: 'Symmetrical on purpose. Camera fixed to the airframe.' });
shot('a08_brakes', 'Low at the runway edge, fixed lens: it brakes straight at us, lights on, until the wing sweeps over the frame.', 4, 'touchdown', [[0, 2.9], [2.5, 7.4]],
  [[0, rw('36R', 1262, -40, 1.3), h(4, 19, 0), 11.5], [1.7, rw('36R', 1262, -40, 1.3), h(8, 12, -1), 11.5], [2.5, rw('36R', 1262, -40, 1.3), h(14, 8.5, -4), 12.5]], { shake: 0.08, flare: 0.5, note: 'Nothing cancels the approach.' });
const TW = w(487, 48, 118);
shot('a09_tower', 'Crash zoom from the roof of the control tower: 1.1 km in half a second, on to the 777 leaving the runway; the last six frames whip into the next shot.', 4, 'touchdown', [[0, 37], [0.9, 39.8], [2.5, 45]],
  [[0, TW, h(120, 30, 0), 52], [0.5, TW, h(90, 22, 0), 48], [0.6, TW, h(70, 16, 0), 44], [1.05, TW, h(0, 1, 0), 4.2], [1.2, TW, h(0, 0, 0), 3.9], [2.2, TW, h(0, 0, 0), 3.2], [2.3, TW, h(-6, 0, -30), 3.8], [2.5, TW, h(-60, 7, -420), 12]], { shake: 0.05, note: 'The same roof comes back at sunset (c07_tower).' });

// ================================================================ II  it rests   27.5 - 50 s
shot('b01_turns', 'Taxi in as a time-lapse with the camera fixed to the aircraft: the 777 stands still, the airport swings round it.', 4, 'onblock', [[0, -112], [2.5, -54]],
  [[0, h(80, 17, -44), h(-30, 5, -56), 36], [0.12, h(79.8, 17, -44), h(-16, 5, -32), 36], [0.36, h(79, 16.6, -43), h(4, 5, 0), 36], [1.25, h(72, 13, -36), h(5, 5, 0), 36], [2.5, h(62, 8, -26), h(9, 5, 0), 37]], { note: 'The first seven frames are the second half of the whip. Ends before the hold at -50 s.' });
shot('b02_stop', 'Dead stop: from 40 cm above the concrete the nose wheels roll in and halt on the painted line of stand 267.', 3, 'onblock', [[0, -4.2], [1.25, 0], [1.875, 0.3]],
  [[0, sd(1.6, 0.42, -5.2), sd(-2.2, 0.75, 0), 36, { blur: 0.6 }], [1.875, sd(2.2, 0.5, -3.9), sd(-0.2, 0.75, 0), 32, { blur: 0.6 }]], { note: 'Stops on the beat (1.25 s), and the rest is still.' });
shot('b03_bridge', 'Face to face from above: the jet bridge swings out of the pier and finds the door.', 5, 'dock', [[0, 2], [3.125, 80]],
  [[0, sd(29, 14.5, -9.7), sd(-1, 4.2, -10.2), 46], [3.125, sd(19, 9, -10), sd(-1.5, 5.3, -4), 33]], { label: lab('Terminal 2 · stand 267', 0.4, 2.5), note: '25x, ends before the bridge counts as docked (80.4 s): hose, cable and power unit come then. Push-in that ends on the cab at the door. The docking display of the stand (its grey back) stays just outside the lower left corner.' });
shot('b04_hours', 'Two hours at the gate in five seconds: the sun drops into the frame, shadows sweep over the apron, neighbours leave and arrive, white turns to gold.', 8, 'docked', [[0, 30], [5, 7480]],
  [[0, sd(25, 28, 40), sd(-31, 6.5, -18), 54, { ev: 0 }], [3, sd(22.6, 23.8, 37.6), sd(-33.4, 8, -19.2), 52.2, { ev: 0 }], [5, sd(21, 21, 36), sd(-35, 9, -20), 51, { ev: 0.4 }]], { flare: 0.6, label: lab('Two hours at the gate', 0.5, 3), note: 'The hinge: it starts in the light of the landing and ends in the light of the take-off.' });
shot('b05_push', 'Last sun on the nose: the tractor pushes, the gold face slides away from us.', 4, 'pushstart', [[0, 20], [2.5, 32]],
  [[0, fr('pushstart', 24, 51, 1.6, -14), h(27, 5.3, 0), 25], [2.5, fr('pushstart', 24, 51, 1.6, -14), h(27, 4.7, 0), 29]], { grade: SS, shake: 0.03, note: '5x. The tractor must be on the nose gear.' });
{ const N = NACELLE, e = (f, u, r) => h(r3(f + N[0]), r3(u + N[1]), r3(r + N[2])), focus = e(9.65, 2.5, -9.85); shot('b06_engine', 'Engine start: the white spiral on the spinner begins to turn, becomes a disc, and we back away while the aircraft swings round on the apron.', 5, 'pushstart', [[0, 56.2], [0.7, 57.3], [1.25, 59.3], [1.65, 62.6], [2.2, 69.8], [3.125, 82]],
  [[0, e(16, 2.7, -10.6), e(9, 2.9, -9.8), 15, { focus, blur: 0.1, ev: 1.2 }], [0.9, e(18.304, 2.47, -12.299), e(8.712, 3.159, -9.282), 19.39, { focus, blur: 0.07, ev: 0 }], [3.125, e(24, 1.9, -16.5), e(8, 3.8, -8), 36, { focus, blur: 0, ev: 0 }]], { grade: SS, ev: 0.3, flare: 0.3, label: lab('Engine start', 0.3, 2.5), render: { n: 8, post: { taps: 19, sharp: 0.2 } }, note: 'Port engine: its starter engages 52 s after the push begins (js/aircraft/rig.js engineStart), the fan creeps 8 s later.' }); }
{ const at = -127.5, c = onSun('takeoff', at, [15, 2.1, 0], 56, false); shot('b07_sunwheels', 'Taxi, long lens from the grass: the sun hangs in the gap under the belly and goes out when the engine passes.', 4, 'takeoff', [[0, -129.8], [2.5, -124.9]],
  [[0, fr('takeoff', at, ...c), fr('takeoff', at, 14, 2.6, 0), 12, { blur: 0.3 }], [2.5, fr('takeoff', at, ...c), fr('takeoff', at, 15, 2.6, 0), 11, { blur: 0.3 }]], { grade: SS, flare: 0.75, ev: -0.3, note: 'Camera on the line sun - gap (solved in the generator).' }); }
shot('b08_fin', 'The fin fills the frame, the swallow glowing in the last sun, the camera sliding round it as the aircraft turns towards the runway.', 3, 'takeoff', [[0, -36], [1.875, -27]],
  [[0, h(-56, 13, 27), h(-31, 13.6, 0), 24], [1.875, h(-42, 14, 35), h(-31, 13.6, 0), 22]], { grade: SS, flare: 0.3, note: 'Brand moment.' });

// ================================================================ III  it leaves   50 - 77.5 s   (from c02 to d05 the clock never jumps)
{ const T = [0, 0.65, 1.3, 1.9, 2.5], s = [-380, -265, -180, -120, -76]; shot('c01_lineup', 'Dolly zoom: the 777 turns on to the centreline and keeps its size while three kilometres of lit runway rush away in front of it.', 4, 'takeoff', [[0, -8], [2.5, -0.3]],
  T.map((t, i) => [t, rw('36L', s[i], 0, [13, 14, 15, 16, 17][i]), rw('36L', 60, 0, [8, 8, 8, 7, 6][i]), r2(2 * Math.atan(32 / (30 - s[i])) * 57.2958)]), { grade: SS, ev: 0.1, label: lab('Runway 36L · sun 1° high', 0.1, 2.4), note: 'The quietest seconds before the roll.' }); }
shot('c02_brakes', 'Brakes off. Head on from 650 m down the runway, everything pressed together by the lens: lights, wings, both fans, the row of red centreline lamps.', 4, 'takeoff', [[0, -0.3], [2.5, 3.2]],
  [[0, rw('36L', 700, 0, 1.6), h(0, 7, 0), 5.4, { blur: 0.25 }], [2.5, rw('36L', 700, 0, 1.6), h(0, 6.5, 0), 4.1, { blur: 0.25 }]], { grade: SS, flare: 0.8, shake: 0.02 });
{ const N = NACELLE, e = (f, u, r) => b(r3(f + N[0]), r3(u + N[1]), r3(r + N[2])); shot('c03_fan', 'Bolted to the port engine: take-off thrust, the lip is gold, the fan a solid disc, the ground begins to move.', 4, 'takeoff', [[0, 3.2], [2.5, 9.5]],
  [[0, e(17, 2.4, -14), e(8.5, 3, -9.6), 26], [2.5, e(19, 2.2, -15.5), e(5, 3.2, -8), 37]], { grade: SS, shake: 0.2, render: { n: 8 }, note: 'The sun reaches the engine until +11 s.' }); }
shot('c04_chase', 'A dive from 58 m on to the accelerating aircraft, the runway a lit arrow in front of it.', 4, 'takeoff', [[0, 9.5], [2.5, 18]],
  [[0, h(-128, 58, 62), h(40, 2, -14), 40], [2.5, h(-62, 17, 40), h(26, 4, -6), 46]], { grade: SS, ev: 0.3, shake: 0.08 });
shot('c05_belly', 'Between the main wheels, one metre above the runway: two six-wheel trucks left and right, the centreline lamps shooting at the lens.', 2, 'takeoff', [[0, 18], [1.25, 22]],
  [[0, b(-10.5, 1.25, 0), b(20, 2.6, 0), 58], [1.25, b(-7.5, 0.95, 0), b(20, 2.5, 0), 66]], { grade: SS, shake: 0.35, ev: 0.7 });
shot('c06_edge', 'At the runway edge, a lamp glowing in front of the lens: the 777 comes, passes at 90 knots and throws the camera round, the sunset a streak under its belly.', 4, 'takeoff', [[0, 22], [0.95, 26.7], [1.6, 28.3], [2.5, 30.2]],
  [[0, rw('36L', 721.5, 35.6, 0.55), h(8, 10, 0), 15, { focus: rw('36L', 707.1, 31.5, 0.35), blur: 0.8 }], [0.9, rw('36L', 721.5, 35.6, 0.55), h(8, 7, 0), 31, { focus: h(10, 4, 0), blur: 0.4 }], [2.5, rw('36L', 721.5, 35.6, 0.55), h(-8, 12, 0), 34, { focus: h(0, 5, 0), blur: 0 }]], { grade: SS, flare: 0.6, shake: 0.15, render: { post: { taps: 15 } }, note: 'The focus is pulled from the edge lamp (s 707, data/sha_airfield_lights.js) to the aircraft in the first second.' });
shot('c07_tower', 'The tower roof again: the lens slams on to the 777 racing in front of Terminal 2, and it runs exactly under the setting sun.', 5, 'takeoff', [[0, 30.2], [1, 33.4], [3.125, 37.2]],
  [[0, TW, h(210, 60, 0), 50, { ev: 0 }], [0.45, TW, h(150, 46, 0), 46, { ev: 0 }], [0.55, TW, h(120, 42, 0), 42], [1, TW, h(6, 26, 0), 8.2, { ev: -1.0 }], [1.15, TW, h(4, 24, 0), 7.6], [3.125, TW, h(0, 25.5, 0), 5.4, { ev: -1.0 }]], { grade: SS, flare: 0.2, shake: 0.05 });
const PASS = 39.3;
shot('c08_under', 'A camera lying on the runway: it comes at 130 knots and goes right over it, the belly wipes the frame.', 2, 'takeoff', [[0, 37.2], [1.25, PASS]],
  [[0, fr('takeoff', PASS, 0, 0.45, 2.9), fr('takeoff', PASS, -60, 4.2, 0.2), 22], [0.75, fr('takeoff', PASS, 0, 0.45, 2.9), fr('takeoff', PASS, -60, 6.5, 0.4), 32], [1.25, fr('takeoff', PASS, 0, 0.45, 2.9), fr('takeoff', PASS, -60, 40, 0.8), 70]], { grade: SS, flare: 1, shake: 0.5 });
shot('c09_gone', 'Out of the dark, the same camera thrown round: it tears away up the lit runway.', 1, 'takeoff', [[0, PASS], [0.625, 40.9]],
  [[0, fr('takeoff', PASS, 0, 0.45, 2.9), fr('takeoff', PASS, 60, 9, -1), 62], [0.625, fr('takeoff', PASS, 0, 0.45, 2.9), fr('takeoff', PASS, 160, 9, -2.2), 30]], { grade: SS, shake: 0.5, ev: 0.2 });
shot('c10_nosewheel', 'Flash cut: the nose wheels at 140 knots on the centreline.', 1, 'takeoff', [[0, 40.9], [0.625, 42.5]],
  [[0, b(27.8, 0.9, -1.6), b(33, 0.6, -0.2), 40], [0.625, b(27.2, 1.2, -1.8), b(33, 0.8, -0.2), 50]], { grade: SS, shake: 0.3, ev: 0.3 });
shot('c11_face', 'Flash cut: the face, the cockpit windows holding the last sky.', 1, 'takeoff', [[0, 42.5], [0.625, 44.2]],
  [[0, h(47, 4.8, 12.5), h(32, 5.6, 0.5), 28], [0.625, h(49, 4.8, 12), h(32, 5.6, 0.5), 26]], { grade: SS, shake: 0.3, flare: 0.3, ease: 'linear' });
shot('c12_rotate', 'Time thickens: the clock falls from four times to real speed, the sun breaks out behind the tail, and the nose comes up.', 6, 'liftoff', [[0, 44.2 - LO], [1.1, -5.0], [2.4, -2.3], [3.75, -0.45]],
  [[0, h(12, 1.9, 152), h(-5, 14, 0), 24.5], [2.3, h(8, 1.8, 149), h(-5, 14, 0), 23.5], [3.75, h(5, 1.6, 146), h(-3, 14, 0), 22]], { grade: SS, flare: 0.8, shake: 0.08, note: 'The first clock key is the end of c11 in seconds before lift-off (computed).' });
{ const T = [0, 1.25, 2.2, 2.9, 3.75], K = [-0.45, 0, 0.45, 0.75, 1.1]; shot('c13_liftoff', 'Slow motion at wheel height: the tyres leave the runway, a line of light opens under them, and the sun stands in the gap.', 6, 'liftoff', T.map((t, i) => [t, K[i]]),
  T.map((t, i) => { const y = lift(K[i]); return [t, h(5.5, r2(0.4 - y), 18.91), h(0.9, r2(1.05 - 0.75 * y), 5.6), 13, { blur: 0.2 }]; }), { grade: SS, flare: 1, ev: -0.2, shake: 0.05, label: lab('Lift-off · runway 36L', 1.35, 2.3), note: 'Lift-off at 1.25 s = film second 75.0, a bar line. The u values take the climb out, the camera stays 0.4 m above the runway.' }); }

// ================================================================ IV  it is gone   77.5 s - end
shot('d01_gold', 'The drop: from behind the tail round to the sunny side, everything black turns to gold; it rears up and climbs away from the runway.', 4, 'liftoff', [[0, 1.1], [2.5, 3.5]],
  [[0, h(-64, 4.5, -8), h(-8, 8, 0), 43], [1.2, h(-63, 1.8, -28), h(-9, 8.2, 0), 43], [2.5, h(-57, 0, -46), h(-8, 8.2, 0), 43]], { grade: SS, flare: 0.5, shake: 0.12, note: 'Starts behind the tail (no jump over the line), swings to the sunny side; the camera climbs more slowly than the aircraft.' });
shot('d02_gear', 'Gear up: under the belly, looking back, both six-wheel trucks fold in and vanish, the doors close, and behind them the lit runway and the whole airport fall away.', 8, 'liftoff', [[0, 3.5], [5, 11.2]],
  [[0, bf(15.5, -4.9, -1.8), bf(0, 1.5, 0), 33], [5, bf(20, -6, -3), bf(0, 1.6, 0), 46]], { grade: SS, ev: 0.3, shake: 0.1, label: lab('Gear up', 0.6, 2.6), note: 'One uncut shot. The retraction runs from +4 to +11 s.' });
shot('d03_airport', 'From ahead, on the sunny side: clean, gold, it climbs straight at us; stacked up under it the airport it came from, both runways lit.', 6, 'liftoff', [[0, 11.2], [3.75, 17]],
  [[0, h(385, -11, -176), h(0, -20, 0), 16.5], [3.75, h(178, -4, -81), h(3, -8, 0), 16.5]], { grade: SS, ev: 0.25, flare: 0.2 });
{ const at = 20.4, s = sunBody('liftoff', at), P = [25, 6.6, -3.9], q = (k) => P.map((v, i) => r2(v + k * s[i])); shot('d04_window', 'The seat everybody wants: engine, wing, and the sun on the horizon; on the last beat the lens dives past the wing tip straight into the sun.', 5, 'liftoff', [[0, 17], [3.125, at]],
  [[0, bf(...P), bf(13.5, 5.6, -16.5), 50, { ev: 0 }], [2.1, bf(...P), bf(14.4, 6.0, -17.2), 45, { ev: 0 }], [2.3, bf(...P), bf(15, 6.2, -18), 42, { ev: 0 }], [2.9, bf(...P), bf(...q(20)), 8, { ev: -1.8 }], [3.125, bf(...P), bf(...q(20)), 4.8, { ev: -2 }]], { grade: SS, flare: 0.9, shake: 0.08, note: 'The sun stands dead centre at the cut and in the same place afterwards.' }); }
{ const at = 22, c = onSun('liftoff', at, [0, 5.8, 0], 1677, false), P = fr('liftoff', at, ...c), A = fr('liftoff', at, 0, 5.8, 0); shot('d05_sun', 'The last picture: a huge real sun; the 777 climbs through it, black, in slow motion, and is gone. The sun stays, the sky round it goes dark, the disc burns down to an ember.', 13, 'liftoff', [[0, 20.4], [1, 21.15], [3.125, 22.0], [4.6, 22.6], [5.8, 24], [8.125, 26.4]],
  [[0, P, A, 4.5, { ev: 0 }], [4.9, P, A, 3.5, { ev: 0 }], [5.9, P, A, 3.32, { ev: -1.5 }], [6.7, P, A, 3.2, { ev: -4.7 }], [8.125, P, A, 3, { ev: -11.8 }]], { grade: SS, ev: -2, flare: 0.2, note: 'The fuselage stands in the disc at 3.125 s = film second 95.0, a bar line; out of the picture at about 5.3 s. The fade is only the exposure closing: sky first, the disc last, through yellow, orange and red. The end card follows.' }); }

const texts = { title: { over: '上海虹桥', big: 'Flagship', small: 'China Eastern 777-300ER · Shanghai Hongqiao', at: 0.4, for: 3.2 }, end: TEXTS.end };   // (the end card: tools/film/cards.mjs)
return { film, texts, shots: S, LO };
}
/** the list as it is stored: one shot a line */
export const text = (L) => '{ "film": ' + JSON.stringify(L.film) + ',\n  "texts": ' + JSON.stringify(L.texts) + ',\n  "shots": [\n' + L.shots.map(s => '    ' + JSON.stringify(s)).join(',\n') + '\n  ] }\n';
/** what differs between two lists: ['b07_sunwheels.ev: -0.3 -> 0', ...] */
export function differences(a, b) {
  const D = [], walk = (p, x, y) => { if (JSON.stringify(x) === JSON.stringify(y)) return; if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(p ? p + '.' + k : k, x[k], y[k]); return; } D.push(`${p}: ${JSON.stringify(x)} -> ${JSON.stringify(y)}`); }; const by = (L) => Object.fromEntries(L.shots.map((s, i) => [s.id, { place: i, ...s }]));
  walk('film', a.film, b.film); walk('texts', a.texts, b.texts); walk('', by(a), by(b)); return D;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const L = await make(), file = process.argv.slice(2).find(a => !a.startsWith('--')) || SHA3D + '/tools/film/shots.json', D = fs.existsSync(file) ? differences(JSON.parse(fs.readFileSync(file, 'utf8')), L) : [];
  if (process.argv.includes('--check')) { console.log(D.length ? D.join('\n') + `\n${D.length} differences: change tools/film/gen.mjs, not the list` : 'the stored list is what the generator writes'); process.exit(D.length ? 1 : 0); }
  fs.writeFileSync(file, text(L)); if (D.length) console.log(D.join('\n')); let t = 0; for (const s of L.shots) { console.log(t.toFixed(3).padStart(8), s.id.padEnd(16), s.dur, (t / 2.5) % 1 === 0 ? 'BAR' : ''); t += s.dur; } console.log(L.shots.length, 'shots', t, 's; lift-off at', L.shots.slice(0, L.shots.findIndex(s => s.id === 'c13_liftoff')).reduce((a, s) => a + s.dur, 0) + 1.25);
}
