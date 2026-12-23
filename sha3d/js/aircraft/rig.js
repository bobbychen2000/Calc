// Moving parts of the imported airliner models (docs/phase4/moving_parts.md): which triangles are which part, how far each one has moved, how
// fast wheels and fans turn. Pure (no WebGL, no DOM): js/live/models.js calls buildRig once per model, js/live/aircraft.js rigPose per frame,
// js/live/traffic.js motionOf per aircraft; tools/aircraft/test_rig.mjs runs the same code in node.
//
// Everything here is a pure function of the simulated time and of the committed movement: two runs that show the same instant show the same picture.
//
// Model axes: x forward (nose 0, aft negative), y up, z starboard, model units (about 1 m; js/aircraft/fit.js scale). A rotation about +z by a
// positive angle lifts what is ahead of the axis and lowers what is behind it (flap down +, spoiler / elevator up -).
//
// GPU side (js/shaders/aircraft_real.js): each vertex of a part carries PART * number in aExtra.x (above the zone and leg code), the vertex shader
// applies the part's 3 x 4 matrix (uPart, three rows each) before the retraction of the legs. Wheels and fans are drawn anew, smooth and with a
// pattern that is averaged over the angle turned while the shutter is open (rotorMesh; program 'rotor'); the model's own ones are hidden then.
import { FAN, HUB as HUB_GE90, bladeAt, fanMap as pictureOf } from './fan_ge90.js'; import { HINGES_77W, finRight, plugged77w } from './stretch.js';
const DEG = Math.PI / 180, TAU = 2 * Math.PI;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;

/**
 * Settings and switches, also in the page as SHA.moving.
 *   on        false: every part stays as modelled (QA)
 *   shutter   seconds the shutter is open, of FILM time; exposure = shutter * rate seconds of simulated time
 *   rate      simulated seconds per film second; null: the speed of the simulation clock (at least 1)
 *   override  values put over the state of every aircraft: an object, or a function (state, aircraft) => object | null (tests, film)
 *   partPx / rotorPx   smallest size on the screen (px of 1.5 m / of a main wheel) at which parts move / wheels and fans are drawn anew
 */
export const RIG = { on: true, shutter: 1 / 48, rate: null, clockRate: 1, override: null, partPx: 1.5, rotorPx: 7, wind: null,
  exposure() { return this.shutter * (this.rate ?? Math.max(1, this.clockRate || 1)); } };

/** close-up detail (js/aircraft/detail_77w.js, loaded only when an aircraft needs it). on; px: pixels per metre from which on an aircraft shows its detail; minBudget: only on tiers whose sharp liveries have this much graphics memory (js/live/app.js: high, ultra) */
export const DETAIL = (RIG.detail = { on: true, px: 5.5, minBudget: 256e6, src: 'inf' });
/** flaps, slats, spoilers and flap fairings that move on the models whose wing is one piece: cut in node (tools/aircraft/build_highlift.mjs) into data/highlift/<key>.bin, loaded when the first aircraft of a type near the camera
 *  has them out (js/live/models.js liftOf, js/aircraft/highlift_pack.js). on; keys: the models that have a file; minBudget: as DETAIL; dir: another folder (window.SHA_HIGHLIFT; '': none); steps: settings in the table of travels */
export const LIFT = (RIG.lift = { on: true, keys: ['a319', 'a320', 'a321', 'b738', 'a333', 'a359', 'b788'], minBudget: 256e6, dir: null, steps: 16, src: 'inf' });
export const hasLift = (key) => LIFT.on && LIFT.keys.includes(key);
/** the rig of a model of which nothing else moves */
export const bareRig = (key) => ({ key, flex: [1, 0, 1, 0], trucks: [], wheels: [], fans: [], surf: {}, count: [], soft: 1 });
/**
 * The cut wing: H { n, data } is the table of js/aircraft/highlift.js rigHighLift: per surface the hinge point and the spoilers' full angle, the axis, and for LIFT.steps + 1 settings of the lever the
 * angle and the travel aft and down. Surface i has the part number mainL + i (highlift_pack.js partOf). st: flaps, spoilers 0 .. 1 of the simulator (0.35 take-off, 1 landing)
 */
export function liftPose(H, st, put) {
  const D = H.data, N = LIFT.steps, f = clamp(st.flaps) * N, k = Math.min(N - 1, Math.floor(f)), q = f - k; for (let i = 0; i < H.n; i++) { const o = i * (N + 3) * 4, a = o + 8 + k * 4, at = (j) => D[a + j] + (D[a + 4 + j] - D[a + j]) * q; put(PARTS.mainL + i, turn([D[o], D[o + 1], D[o + 2]], [D[o + 4], D[o + 5], D[o + 6]], at(0) + D[o + 3] * clamp(st.spoilers), [at(1), at(2), 0])); }
}
/** the model has a detail, and is drawn with the length and span it is made for (the 777-200LR, -200F and -9 are the same model with other plugs) */
export const hasDetail = (key, dims) => key === 'b77w' && Math.abs(dims.L - 74.369) < 0.02 && Math.abs(dims.span - 65.246) < 0.05;

// ---------------------------------------------------------------- numbers of the types
// Sources: [TC] EASA TCDS IM.E.002 GE90 series, issue 5 (Mar 2023): 100 % N1 = 2355.0 rpm for the GE90-115B, limit 2602 rpm (110.5 %); IM.E.102
// GEnx: 2560 rpm (-1B). [HL] NASA CR-4746 (P. Rudolph, High-Lift Systems on Commercial Subsonic Airliners, 1996) s.2.1.7: 777 landing flaps 43 deg main and 67 deg aft
// inboard, 38 deg outboard, four-bar linkage with "very little Fowler motion" at take-off settings, inboard aileron drooped and slotted. Everything else [inf].
export const N1_100 = { b77w: 2355, b77l: 2355, b788: 2560, b789: 2560, b78x: 2560 }, TIP_SPEED = 400;   // (rpm at 100 %; other types: a tip speed of about 400 m/s, as the GE90's 401 m/s [inf])
/** fan speeds, % N1 [inf]: ground idle, approach, flight idle in the flare, take-off, climb */
export const N1 = { idle: 22.5, approach: 52, flare: 30, stand: 46, takeoff: 100, climb: 92, src: 'inf' };
/** gear in the air: oleo extension (m), truck tilt (rear wheels low), and how it settles (s) [inf; tilt: 13 deg by a secondary source, no manual read] */
export const GEAR = { oleo: 0.42, noseOleo: 0.28, tilt: 13 * DEG, tiltStow: -5 * DEG, tiltS: 0.55, sink: 1.0, riseS: 3.0, riseN: 2.5, swing: 2.5 * DEG, swingS: 0.1, spinUpS: 0.22, flat: 0.042, runDownS: 28, brakeS: 0.8, gearMs: 7000, door: 70 * DEG, src: 'inf' };
/**
 * The order of a gear cycle, by the simulator's progress gear 1 (down) .. 0 (up): the doors open, the legs travel, the doors close. The one place for page, shadow, film and node tools.
 *   leg    0 down .. 1 up, eased (the swing of legs and braces: legSwing, uGearT)        door   0 closed .. 1 open by GEAR.door (belly doors of the 777, uGearDoor)
 *   front, aft   the doors of the nose bay (only the close-up detail has them): the front pair opens for the travel alone, the aft pair stays open while the leg is down
 * Order: Hayward js/aircraft/kinematics.js gearSequence (forked from hwd3d), the FlightGear source of the model (leg between 20 and 80 %, doors 0 - 30 and 70 - 100 %; hinge 0.31 m from the
 * centreline, 70 deg) and photographs: a 777-200 with both doors open and its legs still down (FlightAware 223323-4bf9030b..), a 777-300ER with the legs half way and the doors hanging
 * from the keel between them (1005405-a0065357..) and one with the legs in and the doors still open (3463183-e69b6c96..). The shares of the time are inf.
 */
export function gearCycle(gear) { const u = clamp(1 - (gear ?? 1)); return { leg: ease((u - 0.12) / 0.76), door: ease(u / 0.2) * (1 - ease((u - 0.8) / 0.2)), front: ease(u / 0.07) * ease((1 - u) / 0.13), aft: 1 - ease((u - 0.84) / 0.14) }; }
/** flap angle (deg, against the wing) and travel by the simulator's flaps 0 .. 1 (0.35 = take-off, 1 = landing) [HL at 1; the take-off column inf] */
const F_AT = [0, 0.35, 1], tab = (T, f) => { f = clamp(f); return f <= F_AT[1] ? mix(T[0], T[1], f / F_AT[1]) : mix(T[1], T[2], (f - F_AT[1]) / (1 - F_AT[1])); };
// Take-off (flaps 15): 15 deg, and little of the way aft, as the report says of this linkage: "very little Fowler motion at typical takeoff flap angles of 5 to 15 degrees", while the aft flap gives "some" [printed p. 59]. The
// shares of the way (0.3; aft flap 0.7) and the angles of aft flap and flaperon there: inf. Forked from sfo3d@91848725, 51e61c5b js/aircraft/highlift_table.js (FOW777, lever at flaps 15)
export const FLAPS = { src: 'NASA CR-4746 s.2.1.7, p. 59 (landing angles, little travel at take-off); inf (flaperon, travel, shares)',   // deg against the wing; x, y: travel of the nose (model units: aft -, down -); y of main and flaperon so that the slot under the edge of the wing is 0.11 - 0.14 m, a narrow line as on photographs of landings
  main: { deg: [0, 15, 43], x: [0, -0.28, -0.92], y: [0, 0.09, 0.06] }, aft: { deg: [0, 21.5, 67], x: [0, -0.31, -0.44], y: [0, -0.02, -0.03] },   // (aft: travel against the main segment)
  outboard: { deg: [0, 15, 38], x: [0, -0.07, -0.24], y: [0, -0.02, -0.03] }, flaperon: { deg: [0, 11, 28], x: [0, -0.17, -0.58], y: [0, 0.02, 0.05] } };
export const SPOILER_DEG = 58;                     // ground spoilers fully up [inf]
/** thrust reversers of the 777 (close-up detail: js/aircraft/detail_reverser.js): travel of the sleeves, m [0.74 to 0.81 on four photographs]; they start `at` s after the touchdown and are open `open` s later; they
 *  close again while the aircraft slows down from v1 to v0 m/s (60 to 53 kt), before it turns off [inf: idle reverse; the handbook's way is idle at 60 kt and shut before taxi speed, not read in the manual] */
export const REV = { travel: 0.78, at: 1.0, open: 1.8, v1: 31, v0: 27.5, src: 'inf' };
export const reverse = (dtd, gs) => (dtd > REV.at && dtd < 1e5 ? ease((dtd - REV.at) / REV.open) * ease((gs - REV.v0) / (REV.v1 - REV.v0)) : 0);
/** slats, inboard and outboard: degrees nose down, slide forward (square to the leading edge) and down, model units, by flaps 0 .. 1. Landing angles: NASA CR-4746 p. 59 (35 and 31.6 deg); 20 deg for the
 *  take-off: San Francisco's table (highlift_table.js), inf; travel: their upper edge lies on the wing at take-off, 0.01 to 0.06 m above it (the report: sealed), and leaves a slot of 0.05 to 0.2 m for the landing (slotted), inf.
 *  fairings: degrees tail down [inf] */
export const SLATS = { in: { deg: [0, 20, 35], f: [0, 0.18, 0.26], y: [0, -0.31, -0.50] }, out: { deg: [0, 20, 31.6], f: [0, 0.18, 0.26], y: [0, -0.27, -0.38] } }, FAIRS = { in: [0, 10, 26], out: [0, 15.5, 35] };

// ---------------------------------------------------------------- parts
export const PART = 16;                            // aExtra.x = zone + leg code * 0.05 + PART * part
const NAMES = ['', 'truckL', 'truckR', 'flexL', 'flexR', 'wheelL', 'wheelR', 'noseLow', 'noseFlex', 'noseWheel', 'fan', 'mainL', 'mainR', 'aftL', 'aftR', 'flaperonL', 'flaperonR', 'outL', 'outR', 'ailL', 'ailR', 'spInL', 'spInR', 'spOutL', 'spOutR', 'elevL', 'elevR', 'rudder',
  'slatInL', 'slatInR', 'slatOutL', 'slatOutR', 'fairInL', 'fairInR', 'fairOutL', 'fairOutR', 'noseDoorL', 'noseDoorR', 'noseFrontL', 'noseFrontR', 'pistL', 'pistR', 'dragUpL', 'dragUpR', 'dragLoL', 'dragLoR', 'sideUpL', 'sideUpR', 'sideLoL', 'sideLoR', 'braceDoorL', 'braceDoorR', 'sleeve', 'cascade'];   // (second line: only on the close-up detail, js/aircraft/detail_77w.js)
export const PARTS = Object.fromEntries(NAMES.map((n, i) => [n, i])), N_PART = NAMES.length, N_GROUP = 8;   // (N_PART, N_GROUP: array sizes in js/shaders/aircraft_real.js)
/**
 * The surfaces of one model, in the raw (unstretched) coordinates of its file, starboard side; the port side is its mirror image.
 *   nose   two points on the leading edge (or hinge) of the piece, inboard and outboard: it turns about the line through them (and a flap travels, FLAPS)
 *   has    which triangles: all three vertices (mirrored to z > 0) inside, and the piece they belong to
 */
const SURF_77W = {
  paint: [0.605, 0.605],                         // texture coordinates of plain wing paint: the model's inboard spoiler panels are black underneath, which nobody could see while they stood still
  free: [92, 80, 12],                            // triangles of the free pieces of the outboard trailing edge: port flap with aileron, starboard flap, starboard aileron
  main: { nose: [[-37.941, -1.373, 3.294], [-37.941, -0.775, 7.861]], has: (p, g) => g.n === 30 && g.x0 > -39.75 && g.x0 < -39.6 },
  aft: { nose: [[-38.704, -1.649, 3.294], [-38.704, -1.001, 7.872]], has: (p, g) => g.n === 30 && g.x0 < -40.35 && g.x0 > -40.5 },
  flaperon: { nose: [[-38.24, -0.834, 7.921], [-38.24, -0.392, 11.043]], has: (p, g) => g.n === 28 && g.x0 < -40.35 && g.x0 > -40.5 && g.z1 < 11.2 },
  out: { nose: [[-38.068, -0.483, 11.092], [-42.782, 0.567, 21.049]], has: (p) => p[2] < 21.1 && p[2] > 11 },
  ail: { nose: [[-43.17, 0.574, 21.049], [-46.628, 1.475, 29.539]], has: (p) => p[2] > 21.2 || (p[2] > 21 && (p[0] < -44.03 || Math.abs(p[0] + 43.25) < 0.11)) },   // (it shares its trailing-edge corner with the flap)
  spIn: { nose: [[-37.27, -0.7, 3.4], [-37.27, -0.3, 8.2]], hinge: 'front', has: (p, g) => g.panel && g.z1 < 9 },
  spOut: { nose: [[-37.851, -0.085, 11.979], [-41.14, 0.56, 18.72]], hinge: 'front', has: (p, g) => g.panel && g.z0 > 11 },
  // (elevator and rudder turn about the hinges of the drawn aircraft, js/aircraft/stretch.js; has: their triangles in the file, and in one whose fin stands in its place already: right)
  elev: { nose: HINGES_77W.elev, drawn: true, has: (p) => p[2] > 0.5 && p[2] < 10.2 && p[1] > 0.9 && p[1] < 3 && p[0] < -68.45 + (p[2] - 1.03) * -0.4784 + 0.012 },
  rud: { nose: HINGES_77W.rud, drawn: true, has: (p, right) => (right ? p[1] > 2.4 && p[1] < 12.51 && p[2] < 0.2 && p[0] < HINGES_77W.rud[0][0] - (p[1] - HINGES_77W.rud[0][1]) * 0.5711 + 0.012 && p[0] > -73.6 : p[1] > 2.2 && p[1] < 12.05 && p[2] < 0.2 && p[0] < -66.55 - (p[1] - 2.56) * 0.5578 + 0.012 && p[0] > -72.95) },
};
// fan: found by its shape (fanPieces), or where spinner and blades are loose triangles by a box round those of the starboard engine [x0, x1, y, z, R]
//   (raw coordinates; the port side is mirrored); nose: how far the spinner reaches ahead of the blades; scale: narrower than the model's own (its intake has few sides); blades: of the usual engine
// soft: travel of the oleos against the 777's [inf]
// wells: the type has no doors over its main wheels: with the gear up they lie in sight in their wells (737). legDoor: a door on the strut that the model counts as skin of the wing:
//   the box of its triangles [x0, x1, y0, y1, z0, z1], raw, starboard (legDoors)
const A32 = (x, y, z) => ({ surf: null, fan: { box: [x - 1.35, x + 0.08, y, z, 0.93], nose: 0.62, blades: 36 } });   // (CFM56-5B)
const SPECS = {
  b77w: { surf: SURF_77W, fan: { nose: 0.728, blades: 22, r: 1.6788 } },     // (r: 0.975 r is the radius of the blade tips, 1.6256 m; nose: from the tip of the spinner to 1.08 m behind the inlet plane: ENG_77W in stretch.js)
  b772: { surf: null, fan: { nose: 0.06, blades: 22 } },     // (its flaps are welded together and stay)
  b738: { surf: null, wells: true, legDoor: [-20.31, -19.71, -2.26, -1.46, 2.97, 3.04], soft: 0.65, fan: { nose: 0.03, blades: 24 } },   // (CFM56-7B; the model has a flat picture of a fan)
  a319: A32(-10.20, -1.98, 6.28), a320: A32(-11.46, -2.01, 6.28), a321: A32(-17.35, -2.17, 6.24),
  a333: { surf: null, fan: { box: [-23.4, -22.8, -2.73, 9.4, 1.3], nose: 0.24, scale: 0.94, blades: 26 } }, a359: { surf: null, fan: { box: [-23.8, -22.4, -3.01, 10.37, 1.49], nose: 0.70, blades: 22 } },   // (Trent 700, Trent XWB)
  b788: { surf: null, hero: true, fan: { ring: true, blades: 18 } },   // (GEnx-1B; only the new file, data/models/b788-r2.sfom: the old one stays as modelled)
};
/** head: the header of the model file, if it is at hand */
export const hasRig = (key, head = null) => !!SPECS[key] && !(SPECS[key].hero && !(head && head.hero));

/**
 * The engines of the aircraft that are drawn (docs/phase4/neighbours.md: sources, and what is only assumed). blades; turn: 1 clockwise, -1 anti-clockwise seen from behind (Rolls-Royce's three-shaft
 * engines and the GEnx); ti: blades of bare titanium, else dark composite or coated ones with a metal edge. The model shows one nacelle for all engines of a type; the fan is made for the engine
 */
export const ENGINES = {
  'CFM56-5B': { blades: 36, turn: 1, ti: 1 }, V2500: { blades: 22, turn: 1, ti: 1 }, 'CFM56-7B': { blades: 24, turn: 1, ti: 1 }, 'LEAP-1A': { blades: 18, turn: 1, ti: 0 }, 'LEAP-1B': { blades: 18, turn: 1, ti: 0 }, 'LEAP-1C': { blades: 18, turn: 1, ti: 0 }, PW1100G: { blades: 20, turn: 1, ti: 0 },
  'Trent 700': { blades: 26, turn: -1, ti: 1 }, 'CF6-80E1': { blades: 34, turn: 1, ti: 1 }, 'Trent 7000': { blades: 20, turn: -1, ti: 1 }, 'Trent XWB-84': { blades: 22, turn: -1, ti: 1 }, 'GEnx-1B': { blades: 18, turn: -1, ti: 0 }, 'Trent 1000': { blades: 20, turn: -1, ti: 1 }, 'GE90-115B': { blades: 22, turn: 1, ti: 0 },
};
/** which engine by ICAO designator, and the airlines that have another one than most ('': all others) */
const V25 = 'V2500', GTF = 'PW1100G', NEO = { '': 'LEAP-1A', CSZ: GTF, KAL: GTF, DKH: GTF, CCA: GTF }, CEO = { '': 'CFM56-5B', CSN: V25, DKH: V25, CSZ: V25, GCR: V25, AMU: V25 }, R7 = { '': 'Trent 700', CAL: 'CF6-80E1', EVA: 'CF6-80E1' };
export const ENGINE_OF = { A319: CEO, A320: CEO, A321: CEO, A19N: NEO, A20N: NEO, A21N: NEO, C919: 'LEAP-1C', B736: 'CFM56-7B', B737: 'CFM56-7B', B738: 'CFM56-7B', B739: 'CFM56-7B', B37M: 'LEAP-1B', B38M: 'LEAP-1B', B39M: 'LEAP-1B', A332: R7, A333: R7, A338: 'Trent 7000', A339: 'Trent 7000',
  A359: 'Trent XWB-84', A35K: 'Trent XWB-84', B788: 'GEnx-1B', B789: 'GEnx-1B', B78X: { '': 'GEnx-1B', ANA: 'Trent 1000' }, B77W: 'GE90-115B', B77L: 'GE90-115B' };
/** -> { name, blades, turn, ti } or null: the fan of the model file as it is */
export function engineOf(icao, airline = null) { const e = ENGINE_OF[icao], n = e && (typeof e === 'string' ? e : e[airline] || e['']); return n ? { name: n, ...ENGINES[n] } : null; }

/** connected pieces of the triangles (vertices welded at `tol`, the undercarriage zones apart from the rest): piece number per triangle and [{ n, bb, zones }] */
function weld(pos, idx, nv, zone, tol = 0.001) {
  const map = new Map(), id = new Uint32Array(nv), k = 1 / tol; for (let i = 0; i < nv; i++) { const h = (Math.round(pos[i * 3] * k) + 40000) * 4294967296 + (Math.round(pos[i * 3 + 1] * k) + 16384) * 65536 + Math.round(pos[i * 3 + 2] * k) + 32768 + (zone[i] === 3 || zone[i] === 4 ? 4e15 : 0); let v = map.get(h); if (v === undefined) map.set(h, v = i); id[i] = v; }
  const p = new Uint32Array(nv); for (let i = 0; i < nv; i++) p[i] = i; const f = (a) => { while (p[a] !== a) a = p[a] = p[p[a]]; return a; };
  for (let t = 0; t < idx.length; t += 3) { const a = f(id[idx[t]]); p[f(id[idx[t + 1]])] = a; p[f(id[idx[t + 2]])] = a; }
  const of = new Int32Array(idx.length / 3), no = new Map(), G = [];
  for (let t = 0; t < of.length; t++) {
    const r = f(id[idx[t * 3]]); let q = no.get(r); if (q === undefined) { no.set(r, q = G.length); G.push({ n: 0, bb: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], zones: new Set() }); } of[t] = q; const g = G[q]; g.n++; g.zones.add(zone[idx[t * 3]]);
    for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) { const v = pos[idx[t * 3 + c] * 3 + a]; if (v < g.bb[a]) g.bb[a] = v; if (v > g.bb[a + 3]) g.bb[a + 3] = v; }
  }
  return { of, G };
}

/**
 * Marks the pieces that are the fan of an engine (g.fan; g.blade: one of its blades): the triangles in the box Q.box if the model needs one, else by shape: spinner and blades in one piece,
 * round about the axis of the engine, thin, reaching to the axis (777), or a flat picture of a fan (737); else a ring of 12 or more equal blades with a spinner on its axis.
 * Forked from sfo3d@ba5fef28 js/anim/wheelspin.js findFans
 */
function fanPieces(G, of, pos, idx, Q) {
  const X = Q.box, E = G.filter(g => g.zones.has(2)), size = (g) => [g.bb[3] - g.bb[0], g.bb[4] - g.bb[1], g.bb[5] - g.bb[2]], mid = (g) => [(g.bb[1] + g.bb[4]) / 2, (g.bb[2] + g.bb[5]) / 2];
  if (X) { for (const g of E) { const b = g.bb, m = g.side ? 1 : -1; g.fan = b[0] > X[0] && b[3] < X[1] && Math.max(Math.abs(b[1] - X[2]), Math.abs(b[4] - X[2]), Math.abs(b[2] * m - X[3]), Math.abs(b[5] * m - X[3])) < X[4]; } return; }
  const C = new Map(); if (!Q.ring) for (const g of E) { const [dx, dy, dz] = size(g); if (dy > 1 && dy < 4 && Math.abs(dy - dz) < 0.08 * dy && dx < 0.3 * dy && (g.n > 100 || (g.n >= 12 && dx < 0.02 * dy))) C.set(G.indexOf(g), { g, c: mid(g), r0: 1e9, dy }); }
  if (C.size) for (let t = 0; t < of.length; t++) { const q = C.get(of[t]); if (q) for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c] * 3; q.r0 = Math.min(q.r0, Math.hypot(pos[i + 1] - q.c[0], pos[i + 2] - q.c[1])); } }
  for (const side of [0, 1]) {
    const one = [...C.values()].filter(q => q.g.side === side && q.r0 < 0.08 * q.dy).sort((a, b) => b.g.bb[3] - a.g.bb[3])[0]; if (one) { one.g.fan = true; continue; }
    const K = new Map(); for (const g of E) if (g.side === side && g.n > 12) { const k = [g.n, Math.round(g.bb[0] * 25), Math.round(g.bb[3] * 25)].join(); if (!K.has(k)) K.set(k, []); K.get(k).push(g); }
    for (const L of K.values()) { if (L.length < 12) continue; const y0 = Math.min(...L.map(g => g.bb[1])), y1 = Math.max(...L.map(g => g.bb[4])), z0 = Math.min(...L.map(g => g.bb[2])), z1 = Math.max(...L.map(g => g.bb[5])), R = (y1 - y0) / 2, c = [(y0 + y1) / 2, (z0 + z1) / 2]; if (R < 0.5 || R > 2 || Math.abs(z1 - z0 - 2 * R) > 0.12 * R) continue;
      const x0 = L[0].bb[0], x1 = L[0].bb[3], hub = E.filter(g => { const [, dy, dz] = size(g), m = mid(g); return g.side === side && Math.hypot(m[0] - c[0], m[1] - c[1]) < 0.05 * R && Math.abs(dy - dz) < 0.06 * dy && dy < R && dy > 0.2 * R && g.bb[0] < x1 && g.bb[3] > x1; }); if (!hub.length) continue; for (const g of L) g.fan = g.blade = true; for (const g of hub) g.fan = true; break; }
  }
}
/** a door on the strut that the model counts as skin of the wing (SPECS legDoor): its corners get the code of the leg (zone 4, js/live/models.js gearLegs), so it folds away with it. On the raw mesh, after gearLegs -> triangles */
export function legDoors(key, { pos, extra, idx }) {
  const B = SPECS[key] && SPECS[key].legDoor; let n = 0; if (!B) return n; const into = (i) => { const z = Math.abs(pos[i * 3 + 2]); return pos[i * 3] > B[0] && pos[i * 3] < B[1] && pos[i * 3 + 1] > B[2] && pos[i * 3 + 1] < B[3] && z > B[4] && z < B[5] && extra[i * 4] < 5; };
  for (let t = 0; t < idx.length; t += 3) { const I = [idx[t], idx[t + 1], idx[t + 2]]; if (!I.every(into)) continue; n++; for (const i of I) extra[i * 4] = 4 + 0.05 * (pos[i * 3 + 2] < 0 ? 2 : 3); } return n;
}

/**
 * Stage 1, on the raw mesh (before the fit's stretch): the part of every triangle. extra carries the leg codes of js/live/models.js gearLegs.
 * -> { part: the part of each triangle, of: the piece it belongs to, pieces, spec } or null
 */
export function findParts(key, { pos, zone, extra, nv, idx, low, head = null }) {
  const spec = SPECS[key], fans = (head && head.fans) || null; if (!hasRig(key, head)) return null; const { of, G } = weld(pos, idx, nv, zone), part = new Uint8Array(of.length), P = PARTS;
  for (const g of G) { const b = g.bb; g.x0 = b[0]; const s = (b[2] + b[5]) / 2; g.side = s < 0 ? 0 : 1; g.z0 = Math.min(Math.abs(b[2]), Math.abs(b[5])); g.z1 = Math.max(Math.abs(b[2]), Math.abs(b[5])); const d = [b[3] - b[0], b[4] - b[1], b[5] - b[2]]; g.gear = g.zones.has(3);
    g.wheel = g.gear && g.n > 150 && d[0] > 0.35 && d[0] < 1.8 && Math.abs(d[0] - d[1]) < 0.04 * d[0] && d[2] > 0.1 * d[0] && d[2] < 0.7 * d[0] && b[1] < low + 0.4;   // (round about its axle, as big as a tyre, on the ground: forked from sfo3d@ba5fef28 js/anim/wheelspin.js findWheels)
    g.panel = g.gear && g.z0 > 3 && b[1] > -1.3 && (g.n === 12 || g.n === 40) && d[1] < 0.9; }
  if (!fans) fanPieces(G, of, pos, idx, spec.fan); if (!spec.surf && !fans && !G.some(g => g.wheel || g.fan)) return null;   // (fans: the newer files say which corners are the fan)
  const R2 = (g) => g.bb[3] - g.bb[0]; for (const g of G) if (g.wheel && G.some(q => q.wheel && R2(q) > R2(g) && Math.hypot(q.bb[0] + q.bb[3] - g.bb[0] - g.bb[3], q.bb[1] + q.bb[4] - g.bb[1] - g.bb[4]) < 0.1 && q.bb[2] < g.bb[5] && q.bb[5] > g.bb[2])) g.wheel = false;   // (a hub in its tyre)
  for (const g of G) if (g.gear && !g.wheel) { const w = G.find(q => q.wheel && [0, 1, 2].every(a => g.bb[a] > q.bb[a] - 0.03 && g.bb[a + 3] < q.bb[a + 3] + 0.03)); if (w && g.bb[3] - g.bb[0] > 0.4 * (w.bb[3] - w.bb[0])) g.hub = true; }
  const mains = G.filter(g => g.wheel && g.z0 > 1), axM = mains.length ? (mains[0].bb[1] + mains[0].bb[4]) / 2 : 0;
  const nose = G.filter(g => g.wheel && g.z0 < 1), axN = nose.length ? (nose[0].bb[1] + nose[0].bb[4]) / 2 : 0;
  // undercarriage: wheels; what lies at axle height moves with the truck; what reaches down to it bends between the strut and the truck. Small bits go with the bigger piece around them
  const leg = new Int8Array(G.length).fill(-1); for (let t = 0; t < of.length; t++) if (leg[of[t]] < 0) leg[of[t]] = G[of[t]].gear ? Math.round((extra[idx[t * 3] * 4] - 3) / 0.05) : 0;
  const size = (g) => Math.max(g.bb[3] - g.bb[0], g.bb[4] - g.bb[1], g.bb[5] - g.bb[2]), cls = G.map((g, k) => {
    const b = g.bb; if (g.wheel || g.hub) return g.z0 < 1 ? P.noseWheel : g.side ? P.wheelR : P.wheelL; if (g.fan) return P.fan; if (!g.gear || g.panel) return 0;
    if (leg[k] === 2 || leg[k] === 3) return b[1] >= axM + 1.05 || (b[4] > axM + 2.8 && b[1] > axM + 1.0) ? 0 : (b[4] < axM + 0.3 || (b[4] < axM + 1.02 && b[1] < axM + 0.5) ? P.truckL : P.flexL) + g.side;
    if (leg[k] === 1 && b[1] < axN + 0.95 && b[4] < axN + 1.65) return b[4] < axN + 0.15 ? P.noseLow : P.noseFlex; return 0; });
  G.forEach((g, k) => { if (!g.gear || g.wheel || g.hub || g.panel || size(g) > 0.4 || !(leg[k] === 2 || leg[k] === 3)) return; const c = [0, 1, 2].map(a => (g.bb[a] + g.bb[a + 3]) / 2); let best = null, bs = 1e9; G.forEach((q, j) => { const z = size(q); if (j !== k && q.gear && !q.wheel && leg[j] === leg[k] && z > 0.4 && z < bs && z < 1.3 && c.every((x, a) => x > q.bb[a] - 0.12 && x < q.bb[a + 3] + 0.12)) { bs = z; best = j; } }); if (best != null) cls[k] = cls[best]; });
  for (let t = 0; t < of.length; t++) part[t] = cls[of[t]]; if (fans) for (let t = 0; t < of.length; t++) { const v = idx[t * 3]; if (fans.some(f => v >= f.first && v < f.first + f.count)) part[t] = P.fan; }
  const right = !!spec.surf && finRight(pos, zone, nv, 74.3687); if (spec.surf) {
    const S = spec.surf, p = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], at = (t, mir) => { for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c] * 3; p[c][0] = pos[i]; p[c][1] = pos[i + 1]; p[c][2] = pos[i + 2] * mir; } };
    for (let t = 0; t < of.length; t++) {
      if (part[t]) continue; const g = G[of[t]], z0 = pos[idx[t * 3] * 3 + 2]; if (g.gear && !g.panel) continue; if (!g.panel && (g.bb[0] > -38.5 && !g.zones.has(1))) continue;
      for (const side of [0, 1]) { at(t, side ? 1 : -1); const all = (f) => p.every(q => f(q, g)); if (p.every(q => q[2] < -0.21) || (p.every(q => q[2] < 0) && z0 !== 0)) continue; const set = (n) => { part[t] = P[n + (side ? 'R' : 'L')]; };
        if (g.panel) { if (all(S.spIn.has)) set('spIn'); else if (all(S.spOut.has)) set('spOut'); }
        else if (g.zones.has(0) && all(S.main.has)) set('main'); else if (g.zones.has(0) && all(S.aft.has)) set('aft'); else if (g.zones.has(0) && all(S.flaperon.has)) set('flaperon');
        else if (g.zones.has(0) && S.free.includes(g.n) && g.z0 > 11 && g.bb[3] - g.bb[0] > 3 && g.bb[0] < -44) { if (all(S.ail.has)) set('ail'); else if (all(S.out.has)) set('out'); }
        else if (g.zones.has(0) && all(S.elev.has)) set('elev'); else if (p[0][0] < -60 && p.every(q => q[1] > 2.2) && p.every(q => Math.abs(q[2]) < 0.2) && all((q) => S.rud.has([q[0], q[1], Math.abs(q[2])], right))) part[t] = P.rudder;
        if (part[t]) break; }
    }
    // small pieces (static dischargers, hinge fairings) go with the surface as a whole or not at all
    const all = new Map(); for (let t = 0; t < of.length; t++) if (G[of[t]].n <= 60 && !G[of[t]].gear && size(G[of[t]]) < 1.2) { const k = of[t]; if (!all.has(k)) all.set(k, new Map()); all.get(k).set(part[t], (all.get(k).get(part[t]) || 0) + 1); }
    for (let t = 0; t < of.length; t++) { const m = all.get(of[t]); if (m && m.size > 1) part[t] = [...m].sort((a, b) => b[1] - a[1])[0][0]; }
  }
  return { key, spec, part, of, pieces: G, fans, right };
}

const v = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
/**
 * Stage 2, on the drawn (stretched) mesh: writes the part numbers into extra, puts the spoiler panels back on the wing (the fit lifts every
 * gear-zone vertex by the oleo compression: gearUp), finds axles, trucks, hinges and fans.
 * uv (if given): the undersides of the spoiler panels get the paint of the wing. -> rig { trucks, wheels, fans, surf, flex } in model units, or null
 */
export function buildRig(F, { pos, extra, nv, idx, uv = null, stretch = null, gearUp = (stretch && stretch.gearUp) || 0 }) {
  if (!F) return null; const P = PARTS, seen = new Uint8Array(nv), { part, of, pieces: G, spec } = F, box = G.map(() => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
  const grow = (b, i) => { for (let a = 0; a < 3; a++) { const x = pos[i * 3 + a]; if (x < b[a]) b[a] = x; if (x > b[a + 3]) b[a + 3] = x; } };
  for (let t = 0; t < part.length; t++) { const p = part[t], panel = p >= P.spInL && p <= P.spOutR; for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c]; if (!seen[i]) { seen[i] = 1; if (panel) { pos[i * 3 + 1] += 0.012 - gearUp; extra[i * 4] = Math.round(extra[i * 4]) - 3; if (uv && uv[i * 2] < 0.05 && spec.surf.paint) { uv[i * 2] = spec.surf.paint[0]; uv[i * 2 + 1] = spec.surf.paint[1]; } } extra[i * 4] += PART * p; } grow(box[of[t]], i); } }
  const mid = (b) => [0, 1, 2].map(a => (b[a] + b[a + 3]) / 2), rig = { key: F.key, flex: [1, 0, 1, 0], trucks: [], wheels: [], fans: [], surf: {}, count: NAMES.map((_, k) => 0) }; for (const p of part) rig.count[p]++;
  const wh = G.map((g, k) => (g.wheel ? { c: mid(box[k]), r: (box[k][3] - box[k][0] + box[k][4] - box[k][1]) / 4, w: (box[k][5] - box[k][2]) / 2, nose: g.z0 < 1, side: g.side } : null)).filter(Boolean);
  if (wh.length) {
    for (const w of wh) { w.group = w.nose ? 2 : w.side; if (!w.nose) { const m = wh.filter(q => q.nose === w.nose && q.side === w.side), z = m.reduce((a, q) => a + Math.abs(q.c[2]), 0) / m.length; w.face = (Math.abs(w.c[2]) > z ? 1 : -1) * (w.side ? 1 : -1); } else w.face = w.c[2] > 0 ? 1 : -1; rig.wheels.push(w); }   // (face: the side of the wheel the axle nut is on, away from the other wheel)
    // odd: wheels without a mirror image on the other side (tools/aircraft/test_rig.mjs: none)
    for (const w of rig.wheels.filter(q => !q.nose)) { const m = rig.wheels.some(q => Math.hypot(q.c[0] - w.c[0], q.c[1] - w.c[1], q.c[2] + w.c[2]) < 0.1); if (!m) rig.odd = (rig.odd || 0) + 1; }
    for (const side of [0, 1]) { const m = rig.wheels.filter(q => q.group === side); if (!m.length) continue; const xs = m.map(q => q.c[0]), y = m.reduce((a, q) => a + q.c[1], 0) / m.length, zs = m.map(q => q.c[2]); rig.trucks.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y, z: (Math.min(...zs) + Math.max(...zs)) / 2, arm: (Math.max(...xs) - Math.min(...xs)) / 2, r: m[0].r }); }
    const n = rig.wheels.filter(q => q.nose); rig.nose = n.length ? { x: n[0].c[0], y: n[0].c[1], r: n[0].r } : null; rig.tyre = Math.min(...rig.wheels.filter(q => !q.nose).map(q => q.c[1] - q.r));
    const yM = rig.trucks.length ? rig.trucks[0].y : 0, yN = rig.nose ? rig.nose.y : 0; rig.flex = [yM + 1.5, yM + 0.3, yN + 1.32, yN + 0.25];   // (from the first height the lower leg goes along with the wheels, from the second on all of it)
  }
  for (const side of [0, 1]) { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; let n = 0, xb = -1e9, nb = 0; G.forEach((g, k) => { if (g.fan && g.side === side) { n++; if (g.blade) { nb++; xb = Math.max(xb, box[k][3]); } for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], box[k][a]); b[a + 3] = Math.max(b[a + 3], box[k][a + 3]); } } }); if (n) rig.fans.push({ x: nb ? xb : b[3] - spec.fan.nose, c: mid(b), r: (b[5] - b[2]) / 2, ry: (b[4] - b[1]) / 2, blades: nb || spec.fan.blades }); const f = rig.fans[rig.fans.length - 1]; if (f && Math.abs(f.ry / f.r - 1) < 0.045) f.r = f.ry = Math.max(f.r, f.ry); }
  if (spec.hero) G.forEach((g, k) => { if (!g.blade) return; const f = rig.fans.find(q => (q.c[2] > 0) === !!g.side); f.zr = Math.max(f.zr || 0, box[k][5] - f.c[2], f.c[2] - box[k][2]); f.yr = Math.max(f.yr || 0, box[k][4] - f.c[1], f.c[1] - box[k][1]); }), rig.fans.forEach(f => { f.r = f.zr / 0.975; f.ry = f.yr / 0.975; });   // (the 787: up to its own blade tips, and squashed as the fit has squashed the body)
  if (F.fans) for (const side of [0, 1]) {   // (a fan of the newer files: its own blades say where the new ones stand; the aft end of the new blades is that of the old, ahead of the wall behind them)
    const f = F.fans.find(q => (q.z > 0) === !!side); if (!f) continue; const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = f.first; i < f.first + f.row; i++) grow(b, i); const r = (b[5] - b[2]) / 2 / 0.975; rig.fans.push({ x: b[0] + 0.975 * r * bladeDepth(spec.fan.blades), c: mid(b), r, ry: (b[4] - b[1]) / 2 / 0.975, blades: spec.fan.blades });
  }
  if (spec.fan.r) for (const f of rig.fans) f.r = f.ry = spec.fan.r;
  if (spec.fan.scale && !F.fans) for (const f of rig.fans) { f.r *= spec.fan.scale; f.ry *= spec.fan.scale; }   // (ry: the fit has squashed some nacelles)
  rig.soft = spec.soft ?? 1; rig.wells = !!spec.wells;
  // hinges: the drawn position of the raw hinge points (span fit: outboard of z0 the wing is stretched), the axis towards starboard, the port one mirrored
  if (spec.surf) {
    const W = stretch && stretch.wing, plug = (q) => plugged77w(q, stretch), map = (q) => { let [x, y, z] = q; if (W && x >= W.xMin && Math.abs(z) > W.z0) z += Math.sign(z) * (Math.abs(z) >= W.z1 ? W.dz : (Math.abs(z) - W.z0) * W.dz / (W.z1 - W.z0)); return plug([x, y, z]); };
    const S = spec.surf;
    for (const n of ['main', 'aft', 'flaperon', 'out', 'ail', 'spIn', 'spOut', 'elev']) for (const side of [0, 1]) {
      const m = side ? 1 : -1, pt = P[n + (side ? 'R' : 'L')]; if (!rig.count[pt]) continue; let [a, b] = S[n].nose.map(S[n].drawn ? plug : map);
      if (S[n].hinge === 'front') [a, b] = frontEdge(pos, idx, part, pt, m);
      const A = [a[0], a[1], a[2] * m], B = [b[0], b[1], b[2] * m]; rig.surf[pt] = { p: A, a: v.unit(m > 0 ? v.sub(B, A) : v.sub(A, B)) };
    }
    if (rig.count[P.rudder]) { const [a, b] = S.rud.nose.map(plug); rig.surf[P.rudder] = { p: a, a: v.unit(v.sub(b, a)) }; }
    if (F.key === 'b77w') canoes(F, rig, box, pos, extra, idx);
  }
  return rig;
}
/**
 * The flap support fairings of the 777-300ER / -200LR in the model's own triangles, as they are seen from afar and on phones (close by js/aircraft/detail_wing.js draws them anew): the model's end 1.8 to 2.8 m ahead of the
 * trailing edge. They are drawn out to their true place and length (CANOES: butt line, front, tip, depth, half width, and the hinge as part of the length; metres of the real aircraft, sources in detail_wing.js FAIR), and
 * their rear corners go down with the flap. under: the lower side of the wing at the three places [x, y] in model units
 */
export const CANOES = [{ part: 'fairIn', z: 8.32, x0: -36.30, x1: -40.75, d: 0.66, w: 0.27, jt: 0.32, under: [[-35.2, -1.48], [-36.4, -1.36], [-37.6, -1.19], [-38.8, -1.10], [-40.4, -0.98]] }, { part: 'fairOut', z: 13.73, x0: -37.30, x1: -42.00, d: 0.62, w: 0.26, jt: 0.37, under: [[-36.2, -0.57], [-38.6, -0.54], [-39.8, -0.44], [-41.4, -0.20]] }, { part: 'fairOut', z: 19.14, x0: -39.90, x1: -43.80, d: 0.55, w: 0.24, jt: 0.34, under: [[-39.3, 0.11], [-41.7, 0.17], [-43.4, 0.42]] }];
const KM_77W = 1.00689;
function canoes(F, rig, box, pos, extra, idx) {
  const { of, pieces: G } = F, P = PARTS, k = KM_77W, hinge = [{}, {}], line = (T, x) => { let i = 0; while (i < T.length - 2 && x < T[i + 1][0]) i++; const a = T[i], b = T[i + 1], u = clamp((x - a[0]) / (b[0] - a[0])); return a[1] + (b[1] - a[1]) * u; };
  G.forEach((g, n) => {
    const m = Math.abs(g.bb[2] + g.bb[5]) / 2, C = g.n === 42 && g.bb[0] < -37 ? CANOES[0] : g.n === 28 && g.bb[0] < -38 && m > 13 && m < 20 ? CANOES[m < 17 ? 1 : 2] : null; if (!C || g.gear) return; const b = box[n], dx = b[3] - g.bb[3], s = b[2] > 0 ? 1 : -1, zc = (b[2] + b[5]) / 2, W = (b[5] - b[2]) / 2, V = new Set(); for (let t = 0; t < of.length; t++) if (of[t] === n) for (let c = 0; c < 3; c++) V.add(idx[t * 3 + c]);
    let deep = 0; for (const i of V) deep = Math.max(deep, line(C.under, pos[i * 3] - dx) - pos[i * 3 + 1]); const pt = P[C.part + (s > 0 ? 'R' : 'L')];
    for (const i of V) { const x = pos[i * 3], u = (b[3] - x) / (b[3] - b[0]), xn = (C.x0 + (C.x1 - C.x0) * u) * k; pos[i * 3 + 1] = line(C.under, xn) + (pos[i * 3 + 1] - line(C.under, x - dx)) * C.d * k / deep - (u > 0.98 ? 0.3 * C.d : 0); pos[i * 3] = xn + dx; pos[i * 3 + 2] = s * C.z * k + (pos[i * 3 + 2] - zc) * C.w * k / W; if (u > 0.5) { extra[i * 4] += PART * pt; rig.count[pt]++; } }
    const x = (C.x0 + (C.x1 - C.x0) * C.jt) * k, h = [x + dx, line(C.under, x) - 0.6 * C.d, s * C.z * k], H = hinge[s > 0 ? 1 : 0]; (H[C.part] ||= []).push(h);
  });
  for (const side of [0, 1]) for (const part in hinge[side]) { const L = hinge[side][part].sort((a, b) => a[2] - b[2]); rig.surf[P[part + (side ? 'R' : 'L')]] = { p: L[0], a: L.length > 1 ? v.unit(v.sub(L[1], L[0])) : [0, 0, 1] }; }
}
/** the forward upper edge of a row of panels: a least-squares line through the foremost vertices, [inboard, outboard] point (z > 0) */
function frontEdge(pos, idx, part, pt, m) {
  const L = []; for (let t = 0; t < part.length; t++) if (part[t] === pt) for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c] * 3; L.push([pos[i], pos[i + 1], pos[i + 2] * m]); }
  // (the panels are swept: ahead = along x minus the sweep, found in two passes)
  let k = 0, S = null; for (let pass = 0; pass < 2; pass++) { const d = L.map(p => p[0] - k * p[2]), mx = Math.max(...d); const E = L.filter((p, i) => d[i] > mx - (pass ? 0.12 : 0.25)); const n = E.length, mz = E.reduce((a, p) => a + p[2], 0) / n, fit = (c) => { const mv = E.reduce((a, p) => a + p[c], 0) / n, s = E.reduce((a, p) => a + (p[2] - mz) * (p[c] - mv), 0) / Math.max(1e-9, E.reduce((a, p) => a + (p[2] - mz) ** 2, 0)); return (z) => mv + s * (z - mz); }; const fx = fit(0), fy = fit(1), z0 = Math.min(...L.map(p => p[2])), z1 = Math.max(...L.map(p => p[2])); if (!pass) k = sweep(L); S = [[fx(z0), fy(z0), z0], [fx(z1), fy(z1), z1]]; }
  return S;
}
/** dx / dz of the leading edge of a set of points: the foremost point near either end */
function sweep(L) { const z0 = Math.min(...L.map(p => p[2])), z1 = Math.max(...L.map(p => p[2])), w = 0.35 * Math.min(3, z1 - z0), f = (a, b) => L.filter(p => p[2] >= a && p[2] <= b).reduce((m, p) => (p[0] > m[0] ? p : m)); const A = f(z0, z0 + w), B = f(z1 - w, z1); return Math.abs(B[2] - A[2]) < 0.5 ? 0 : (B[0] - A[0]) / (B[2] - A[2]); }

// ---------------------------------------------------------------- 3 x 4 matrices (three rows)
const I34 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
/** turn by `an` about the axis `a` (unit) through `p`, then move by `d` */
export function turn(p, a, an, d = [0, 0, 0]) {
  const c = Math.cos(an), s = Math.sin(an), k = 1 - c, [x, y, z] = a, R = [k * x * x + c, k * x * y - s * z, k * x * z + s * y, k * x * y + s * z, k * y * y + c, k * y * z - s * x, k * x * z - s * y, k * y * z + s * x, k * z * z + c], o = new Array(12);
  for (let r = 0; r < 3; r++) { o[r * 4] = R[r * 3]; o[r * 4 + 1] = R[r * 3 + 1]; o[r * 4 + 2] = R[r * 3 + 2]; o[r * 4 + 3] = p[r] + d[r] - (R[r * 3] * p[0] + R[r * 3 + 1] * p[1] + R[r * 3 + 2] * p[2]); } return o;
}
/** a after b */
export function mul34(a, b) { const o = new Array(12); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0); return o; }
export const apply34 = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
/** the shortest turn that takes a link from p0 -> q0 to p1 -> q1 (same length) */
function linkTo(p0, q0, p1, q1) { const a = v.unit(v.sub(q0, p0)), b = v.unit(v.sub(q1, p1)), c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], s = Math.hypot(...c), k = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; return turn(p0, s < 1e-6 ? [0, 0, 1] : c.map(x => x / s), s < 1e-6 ? 0 : Math.atan2(s, k), v.sub(p1, p0)); }
/** the retraction of a leg (js/shaders/aircraft_real.js ACR_VS, js/live/models.js gearRig): group 0 / 1 port / starboard main, 2 nose; gt = eased progress 0 down .. 1 up */
export function legSwing(group, gt, R) { if (!R || gt < 0.0005) return I34; if (group === 2) return turn([R[0], R[1], 0], [0, 0, 1], gt * R[4]); const sg = group ? 1 : -1; return turn([0, R[2], R[3] * sg], [1, 0, 0], gt * R[5] * sg); }

// ---------------------------------------------------------------- the state of one aircraft
export const STILL = { n1: [0, 0], fanA: [0, 0], wheelW: 0, wheelA: 0, noseW: 0, noseA: 0, flaps: 0, spoilers: 0, gear: 1, tilt: 0, oleo: 0, noseOleo: 0, steer: 0, elev: 0, rud: 0, ail: 0, lift: 0, load: 1, noseLoad: 1, rev: 0 };
/** monotone cubic through keys [[t, value], ..] (Fritsch-Carlson): value and integral from the first key, both closed forms */
export function curve(K) {
  const n = K.length, d = [], m = new Array(n).fill(0), I = [0]; for (let i = 0; i < n - 1; i++) d.push((K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0])); for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 3 * (K[i + 1][0] - K[i - 1][0]) / ((2 * K[i + 1][0] - K[i][0] - K[i - 1][0]) / d[i - 1] + (K[i + 1][0] + K[i][0] - 2 * K[i - 1][0]) / d[i]);
  const seg = (i, u) => { const h = K[i + 1][0] - K[i][0], a = K[i][1], b = K[i + 1][1], p = m[i] * h, q = m[i + 1] * h, c3 = 2 * a - 2 * b + p + q, c2 = 3 * b - 3 * a - 2 * p - q; return { y: a + u * (p + u * (c2 + u * c3)), I: h * u * (a + u * (p / 2 + u * (c2 / 3 + u * c3 / 4))) }; };
  for (let i = 0; i < n - 1; i++) I.push(I[i] + seg(i, 1).I);
  return { K, at(t) { if (t <= K[0][0]) return { y: K[0][1], I: (t - K[0][0]) * K[0][1] }; if (t >= K[n - 1][0]) return { y: K[n - 1][1], I: I[n - 1] + (t - K[n - 1][0]) * K[n - 1][1] }; let i = 0; while (t > K[i + 1][0]) i++; const s = seg(i, (t - K[i][0]) / (K[i + 1][0] - K[i][0])); return { y: s.y, I: I[i] + s.I }; } };
}
/** sorted, at least 0.5 s apart (a short push or taxi must not turn the keys around) */
const keys = (L) => { const o = []; for (const k of L) o.push([o.length ? Math.max(k[0], o[o.length - 1][0] + 0.5) : k[0], k[1]]); return o; };
const START = [[0, 0], [9, 0.25], [17, 1.6], [26, 4.5], [36, 9.5], [46, 16], [55, 21], [63, N1.idle]];   // seconds after the starter engages, % N1: the core turns first, the fan follows slowly [inf]
const STOP = [[0, N1.idle], [4, 17.5], [10, 11.5], [20, 6.6], [34, 3.4], [52, 1.5], [75, 0.45], [105, 0]];   // after the fuel is cut [inf]
/** when the starter of engine k (0 = outermost port) engages (ms): starboard first, 25 s after the push begins at the earliest, 27 s apart, the last at idle 15 s before the taxi begins; its fan is seen to move about 8 s later [inf] */
export function engineStart(rec, k, n) { const idleBy = ((rec.taxi0 ?? rec.roll) - rec.off) / 1000 - 15, gap = 27, len = START[START.length - 1][0]; return rec.off + 1000 * (Math.max(6, Math.min(25, idleBy - len - gap * (n - 1))) + gap * (n - 1 - k)); }
/**
 * The fan speed of engine k (0 = outermost port) over a movement: curve(seconds after `t0`), from the committed times of the simulator's record.
 * Departure: engineStart, idle, the thrust set in the first seconds of the roll, less after 40 s in the air. Arrival: approach, idle in the flare, idle reverse, cut one after the other at the stand. [inf]
 */
export function n1Curve(rec, k, n) {
  if (rec.role === 'dep') {
    const t0 = rec.off, s = (t) => (t - t0) / 1000, at = s(engineStart(rec, k, n)), roll = s(rec.roll), lof = s(rec.lof ?? rec.roll + 45000);
    return { t0, c: curve(keys([...START.map(([a, y]) => [at + a, y]), [roll - 5, N1.idle], [roll - 0.5, N1.stand], [roll + 1.5, N1.stand + 5], [roll + 7, N1.takeoff - 3], [roll + 10, N1.takeoff], [lof + 40, N1.takeoff], [lof + 52, N1.climb]])) };
  }
  const t0 = rec.on ?? rec.td + 600000, s = (t) => (t - t0) / 1000, td = s(rec.td), cut = 5 + 4 * (n - 1 - k);
  return { t0, c: curve(keys([[td - 60, N1.approach], [td - 5, N1.approach], [td - 0.5, N1.flare + 6], [td + 3, N1.flare], [td + 22, N1.flare], [td + 34, N1.idle], ...STOP.map(([a, y]) => [cut + a, y])])) };
}
const recCache = new WeakMap();
/** station (m) of a trajectory at t (js/sim/traj.js segments: quadratics of t) */
export function stationAt(tr, t) {
  const S = tr.segs; let a = 0, b = S.length - 1; if (t <= S[0].t0) return S[0].s0Cm / 100; if (t >= S[b].t1) return S[b].s1Cm / 100; while (a < b) { const m = (a + b + 1) >> 1; if (S[m].t0 <= t) a = m; else b = m - 1; }
  const g = S[a], T = g.t1 - g.t0; if (T <= 0 || t >= g.t1) return g.s1Cm / 100; const u = t - g.t0, v0 = g.v0Cms / 1000; return (g.s0Cm + v0 * u + (g.s1Cm - g.s0Cm - v0 * T) / (T * T) * u * u) / 100;
}
const ends = (tr) => { const S = tr.segs; return [S[0].s0Cm / 100, S[S.length - 1].s1Cm / 100]; };
/** metres rolled at t, 0 at the stand (an arrival counts up to it, the push-back rolls backwards from it): the angle of a wheel follows from it alone */
export function rolled(rec, trajs, t) {
  if (!trajs || trajs.length < 3) return 0; const [A, B, C] = trajs, L = (q) => { const [a, b] = ends(q); return b - a; };
  if (rec.role === 'dep') { if (t < A.t1) return ends(A)[0] - stationAt(A, t); const p = -L(A); if (t < B.t1) return p + stationAt(B, t) - ends(B)[0]; return p + L(B) + stationAt(C, Math.min(t, rec.lof ?? t)) - ends(C)[0]; }
  if (t >= C.t1) return 0; const g = L(C); if (t >= B.t1) return stationAt(C, t) - ends(C)[1]; return -g + stationAt(B, Math.max(t, rec.td)) - ends(B)[1];
}

/**
 * The moving parts of one aircraft at t. rec, trajs: the simulator's record and trajectories of its movement (null: at rest); a: its pose
 * (phase, gs, gear, flaps, spoilers, pitch, steer, ground); g: { s, L0 .. } geometry of the drawn model (rigGeom); seed: a number per airframe.
 */
export function motionOf(rec, trajs, a, t, g, seed = 0) {
  const o = { ...STILL, t, flaps: a.flaps || 0, spoilers: a.spoilers || 0, gear: a.gear ?? 1, steer: clamp(a.steer || 0, -70, 70) * DEG }, nE = g.engines || 2; const pitch = (a.pitch || 0) * DEG;
  if (rec) {
    let c = recCache.get(rec); const stamp = `${rec.td}|${rec.on}|${rec.off}|${rec.taxi0}|${rec.roll}|${rec.lof}|${nE}`; if (!c || c.stamp !== stamp) recCache.set(rec, c = { stamp, e: Array.from({ length: nE }, (_, k) => n1Curve(rec, k, nE)) });
    o.n1 = []; o.fanA = []; c.e.forEach((e, k) => { const x = (t - e.t0) / 1000, q = e.c.at(x), z = rec.role === 'dep' ? 0 : e.c.at(200).I; o.n1.push(q.y); o.fanA.push(((q.I - z) * g.rpm / 6000 * TAU + 0.7 * k) % TAU); });   // (rpm / 60 s, % / 100)
  }
  const back = a.phase === 'pushback', v0 = back ? -(a.gs || 0) : a.gs || 0, r = g.r || 0.65, rn = g.rn || 0.5, D = rec ? rolled(rec, trajs, t) : 0;
  const dtd = rec && rec.role === 'arr' ? (t - rec.td) / 1000 : 1e6, dlo = rec && rec.role === 'dep' && rec.lof ? (t - rec.lof) / 1000 : -1e6, air = dtd < 0 || dlo > 0;
  // on the ground the truck lies flat whatever the pitch of the body; in the air it hangs with the rear wheels low
  const flat = -pitch, hang = GEAR.tilt * (g.arm > 0.5 ? 1 : 0), stow = clamp((1 - o.gear) / 0.12), fold = ease((1 - o.gear - 0.35) / 0.55);
  let w = (back && a.mainGs !== undefined ? -a.mainGs : v0) / r, wn = v0 / rn, down = 1, tilt = flat, oleo = 0;
  if (dtd < 0) { tilt = hang; oleo = (g.oleo ?? 0); down = w = wn = 0; }
  else if (dtd < 1e5) {   // the body goes on sinking at the rate of the touchdown and is slowed down evenly; the truck levels first, the leg takes the rest
    tilt = mix(hang, flat, ease(dtd / GEAR.tiltS)); w *= 1 - (1 - clamp(dtd / GEAR.spinUpS)) ** 2;
    if (g.lowest) { const H = -g.lowest(pitch, hang, (g.oleo ?? 0)), x = clamp(dtd * GEAR.sink / (2 * H)); oleo = Math.max(0, H * (1 - x) ** 2 + g.lowest(pitch, tilt, 0)); }
  }
  let rise = null; if (dlo > -1e5) {   // the wing takes the weight over: the body rises on its legs, and the legs follow it down to the runway until the last wheels leave it at the lift-off
    const last = g.arm > 0.5 ? hang - GEAR.swing : hang; rise = riseOf(g, trajs, dlo, pitch, (a.pitchLof ?? 8) * DEG, hang, last); if (dlo > 0) { tilt = hang + (last - hang) * Math.exp(-dlo / GEAR.swingS); oleo = g.oleo ?? 0; down = 0; } else if (g.lowest) [tilt, oleo] = standOn(g, pitch, flat, last, rise); }   // (last: the truck's angle when its rear wheels leave the runway; it swings on to where it hangs)
  if (stow > 0) { tilt = mix(tilt, GEAR.tiltStow * (g.arm > 0.5 ? 1 : 0), ease(stow)); oleo *= 1 - fold; }   // (the truck is turned to the angle at which it lies in the well, before the leg moves; the wells are made for a compressed leg)
  o.wheelA = -(D + (a.mainOff || 0)) / r; o.noseA = -D / rn;   // (mainOff: on the push the main gear goes a shorter way than the nose gear, js/aircraft/ride.js)
  if (dlo > 0) {   // off the ground: the wheels run down slowly and are braked when the gear starts to move
    const w0 = v0 ? (rec.vlof ?? lofSpeed(trajs, rec)) : 0, T = GEAR.runDownS, tb = o.gear < 1 ? dlo - (1 - o.gear) * GEAR.gearMs / 1000 : Infinity, u = Math.min(dlo, tb), b = clamp((dlo - tb) / GEAR.brakeS), k = Math.exp(-u / T), turnS = T * (1 - k) + GEAR.brakeS * k * (b - b * b / 2); w = w0 / r * k * (1 - b); wn = w0 / rn * k * (1 - b); o.wheelA -= w0 / r * turnS; o.noseA -= w0 / rn * turnS;
  }
  // weight on the tyres: comes with the first contact, grows as the wing gives up its lift; goes with the square of the speed in the take-off roll [inf]
  o.load = dtd < 0 || dlo > 0 ? 0 : dtd < 1e5 ? ease(dtd / 0.12) * mix(0.45, 1, ease(dtd / 7)) : dlo > -1e5 ? 1 - 0.75 * clamp((a.gs || 0) / 82) ** 2 - 0.25 * ease(1 + dlo / 2.2) : 1;
  o.rev = reverse(dtd, a.gs || 0);   // (the sleeves of the thrust reversers)
  o.tilt = tilt; o.oleo = oleo; o.down = down; o.wheelW = -w;
  // height of the body above its place on compressed legs: the lowest main wheel is where the simulator says
  o.lift = !g.lowest ? 0 : rise !== null ? rise : air ? -g.lowest(pitch, hang, g.oleo) : -g.lowest(pitch, tilt, oleo);   // (in the air the legs may fold as they like)
  if (rise === null && Math.abs(o.lift) < 0.004) o.lift = 0;
  const hn = air ? 1 : Math.max(0, g.noseBottom ? g.noseBottom(pitch) + o.lift : 0); o.noseOleo = Math.min((g.noseOleo ?? 0), hn) * (1 - fold); const touch = dtd < 1e5 && !air ? clamp(((g.noseOleo ?? 0) - hn) / (0.35 * (g.noseOleo ?? 0))) : air && dtd < 0 ? 0 : 1; o.noseW = -(wn * (dtd < 1e5 ? touch : 1)); o.noseLoad = air ? 0 : touch * (dlo > -1e5 ? o.load : 1);
  // the pilot's hands: rotation, flare, and small corrections in the air (sums of sines of the time, no noise that depends on frames) [inf]
  const S = t / 1000, sw = (f, p) => Math.sin(S * f * TAU + p + seed * 6.28);
  if (dtd < 0 || dlo > 0) { const k = dtd < 0 ? 1 : clamp(dlo / 4); o.ail = k * DEG * (2.2 * sw(0.23, 0) + 1.3 * sw(0.41, 1.7) + 0.8 * sw(0.67, 4)); o.elev = k * DEG * (1.1 * sw(0.31, 2.1) + 0.7 * sw(0.53, 0.4) - 1); o.rud = k * DEG * 0.7 * sw(0.17, 3.3); }
  if (dtd < 1e5) { const f = ease((dtd + 5) / 4) * (1 - ease((dtd - 0.8) / 2.6)); o.elev -= 9 * DEG * f; const n = clamp(dtd / 3) * (1 - ease((dtd - 14) / 8)); o.ail += n * 1.5 * DEG * sw(0.3, 1); }   // up through the flare, let down after the touchdown
  if (dlo > -1e5) { const f = ease((dlo + 4) / 1.6) * (1 - ease((dlo - 0.3) / 2.5)); o.elev -= 13 * DEG * f; }
  return o;
}
/**
 * The body on its legs at a take-off, metres above its place on compressed legs, dlo seconds after the lift-off (hang, last: the truck's angle in the air and at the lift-off; p0: the attitude then, rad).
 * Before it: E x^riseN over riseS seconds, E = what stretched legs under a tipped truck reach at p0, so that the last wheels leave the runway at the simulator's lift-off. At that moment the
 * body is climbing on its legs already, the simulator's track is not: the body runs on with the speed and the acceleration it has, the acceleration grows evenly to that of the track, and the
 * 0.1 to 0.2 m won this way are given back over the next seconds. So the body never stops or sinks and its speed has no step (largest change in 0.1 s: that of the track itself, 0.24 m/s).
 */
export function riseOf(g, trajs, dlo, pitch, p0, hang, last = hang) {
  if (!g.lowest) return 0; const T = GEAR.riseS, n = GEAR.riseN, E = -g.lowest(p0, last, g.oleo); if (dlo <= 0) return E * Math.max(0, 1 + dlo / T) ** n;
  const C = trajs && trajs[2], A = C && C.perf && C.climbCdeg ? Math.tan(C.climbCdeg / 100 * DEG) * C.perf.vlofCms / 500 : 2.3, v0 = n * E / T, D = Math.max(0.3, A - n * (n - 1) * E / (T * T)), tb = 2 * v0 / D, x = Math.min(dlo, tb);   // (A: the climb builds up over 5 s, js/sim/traj.js climbInMs)
  return mix(E + v0 * x - D * x * x / 2 + D * D * x ** 3 / (12 * v0), -g.lowest(pitch, hang, g.oleo), ease((dlo - 0.8) / 5));
}
/** truck angle and strut with which the lowest wheel stands on the runway under a body `rise` metres up: the strut gets longer first, then the truck tips on to its rear wheels */
export function standOn(g, pitch, flat, hang, rise) {
  const at = (q) => [mix(flat, hang, ease((q - 0.3) / 0.7)), (g.oleo ?? 0) * ease(q / 0.75)]; let a = 0, b = 1; if (rise <= -g.lowest(pitch, flat, 0)) return [flat, Math.max(0, rise + g.lowest(pitch, flat, 0))];
  for (let i = 0; i < 22; i++) { const q = (a + b) / 2, [t, e] = at(q); if (-g.lowest(pitch, t, e) < rise) a = q; else b = q; } return at((a + b) / 2);
}
const lofSpeed = (trajs, rec) => { const C = trajs && trajs[2]; if (!C) return 85; for (const g of C.segs) if (g.t1 >= rec.lof) return (g.v0Cms + (g.v1Cms - g.v0Cms) * (rec.lof - g.t0) / Math.max(1, g.t1 - g.t0)) / 100; return 85; };
/** what motionOf needs to know of the drawn model: its place in the aircraft frame (P: js/live/aircraft.js placement), wheel radii (m), fan speed at 100 % */
export function rigGeom(rig, P, typeKey) {
  const s = Math.hypot(P[0], P[1], P[2]), at = (x, y) => [P[0] * x + P[4] * y + P[12], P[1] * x + P[5] * y + P[13]], T = rig.trucks[0], N = rig.nose, F = rig.fans[0]; const g = { s, oleo: GEAR.oleo * rig.soft, noseOleo: GEAR.noseOleo * rig.soft, engines: Math.max(2, rig.fans.length), rpm: N1_100[typeKey] || (F ? TIP_SPEED / (TAU * F.r * s) * 60 : 3000) };
  if (T) { g.r = T.r * s; g.arm = T.arm * s; const base = lowAt(0, 0, 0); g.lowest = (p, tilt, oleo) => lowAt(p, tilt, oleo) - base;
    function lowAt(p, tilt, oleo) { let m = 1e9; const c = Math.cos(tilt), q = Math.sin(tilt), sp = Math.sin(p), cp = Math.cos(p); for (const d of [-T.arm, 0, T.arm]) { const [X, Y] = at(T.x + d * c, T.y + d * q - oleo / s); m = Math.min(m, X * sp + Y * cp - T.r * s); } return m; } }
  if (N) { g.rn = N.r * s; const b0 = at(N.x, N.y)[1]; g.noseBottom = (p) => { const [X, Y] = at(N.x, N.y); return X * Math.sin(p) + Y * Math.cos(p) - b0; }; }
  return g;
}

/**
 * The shutter for a fan in the film (M: window.SHA_FILM; w: rad per simulated second). At 24 pictures a second the pattern of the blades stands still when it turns by one spacing from picture to
 * picture and runs backwards from half a spacing on, and the fast clock of a shot brings that about at a speed where an eye still sees blades turn forwards. So the smear grows from what the shutter
 * gives to one whole spacing while the step goes from 0.16 to 0.62 of a spacing (from 0.30 on it took four pictures of b06_engine and looked like a switch): the blades melt into the disc before their pattern can turn back, and stay melted (even) when the fan is faster.
 * The sub-frames of a picture still join: each is moved by its share. -> { turn, smear (rad, this sub-frame), even } or null (not the film)
 */
export function fanShutter(w, blades, M) {
  if (!M || !M.on || !(w > 0)) return null; const P = TAU / blades, t = w * M.exposure * M.n / P, step = w * M.rate / M.fps / P, all = mix(t, Math.max(1, t), ease((step - 0.16) / 0.46)); return { turn: (all - t) * P * ((M.i + 0.5) / M.n - 0.5), smear: all * P / M.n, even: step > 0.62 ? 1 : 0 };
}
/**
 * State -> what the shaders need. out.part: N_PART x 3 rows; out.group: N_GROUP x 3 rows (0 / 1 port / starboard truck, 2 nose wheels, 3.. fans),
 * out.spin: per group [angle, angle turned while the shutter is open, shown, 0; a fan: 1 where no single blade can be seen any more]. rotor: wheels and fans are drawn anew, the model's own hidden. gt: gearCycle(gear).leg; up: the gear is up (its wheels vanish, but not from open wells)
 */
export function rigPose(rig, st, { gt = 0, gearRig = null, up = false, rotor = false, scale = 1, rpm = 2355, exposure = RIG.exposure(), blades = 0 }, out) {
  if (!out.part) { out.part = new Float32Array(N_PART * 12); out.group = new Float32Array(N_GROUP * 12); out.spin = new Float32Array(N_GROUP * 4); } const { part, group, spin } = out, P = PARTS, put = (k, m) => part.set(m, k * 12); for (let k = 0; k < N_PART; k++) put(k, I34); spin.fill(0);
  const hide = new Array(12).fill(0);
  for (const side of [0, 1]) { const T = rig.trucks[side]; if (!T) continue; const sq = rotor && rig.fine && !up ? GEAR.flat * (st.load ?? 0) : 0, m = turn([T.x, T.y, T.z], [0, 0, 1], st.tilt, [0, -st.oleo / scale - sq, 0]); put(P.truckL + side, m); put(P.flexL + side, m); put(P.wheelL + side, rotor ? hide : m); put(P.pistL + side, turn([0, 0, 0], [0, 0, 1], 0, [0, -st.oleo / scale - sq, 0])); group.set(mul34(legSwing(side, gt, gearRig), m), side * 12); spin.set([st.wheelA % TAU, Math.abs(st.wheelW) * exposure, up && !rig.wells ? 0 : 1, sq], side * 4); }
  if (rig.nose) { const sq = rotor && rig.fine && !up ? GEAR.flat * 0.8 * (st.noseLoad ?? 0) : 0, m = turn([rig.nose.x + 0.16, 0, 0], [0, 1, 0], -st.steer, [0, -st.noseOleo / scale - sq, 0]); put(P.noseLow, m); put(P.noseFlex, m); put(P.noseWheel, rotor ? hide : m); group.set(mul34(legSwing(2, gt, gearRig), m), 24); spin.set([st.noseA % TAU, Math.abs(st.noseW) * exposure, up ? 0 : 1, sq], 8); }
  // the close-up detail (js/aircraft/detail_77w.js): folding braces, doors of the nose bay
  if (rig.braces) for (const B of rig.braces) { const w = B.group, b = apply34(legSwing(w, gt, gearRig), B.b), L = [B.a[0] - b[0], B.a[1] - b[1], B.a[2] - b[2]], d = Math.hypot(...L), h = Math.sqrt(Math.max(0, B.len * B.len - d * d / 4)), u = [L[0] / d, L[1] / d, L[2] / d], q = B.pole * u[0], n = v.unit([B.pole - u[0] * q, -u[1] * q, -u[2] * q]), k = [0, 1, 2].map(i => (B.a[i] + b[i]) / 2 + n[i] * h); put(P[B.up], linkTo(B.a, B.k, B.a, k)); put(P[B.lo], linkTo(B.b, B.k, b, k)); }
  if (rig.noseDoors) { const { front: fr, aft } = gearCycle(st.gear); for (const side of [0, 1]) { const D = rig.noseDoors, m = side ? 1 : -1; for (const [n, o] of [['noseDoor', aft], ['noseFront', fr]]) { const h = D[n]; put(P[n + (side ? 'R' : 'L')], turn([h.p[0], h.p[1], h.p[2] * m], [h.a[0], h.a[1], h.a[2] * m], -m * h.open * o)); } } }
  if (rig.braceDoor) { const { aft } = gearCycle(st.gear), h = rig.braceDoor; for (const side of [0, 1]) { const m = side ? 1 : -1; put(P['braceDoor' + (side ? 'R' : 'L')], turn([h.p[0], h.p[1], h.p[2] * m], h.a, m * h.open * aft)); } }   // (the small doors of the drag braces)
  if (rotor && rig.fans.length) put(P.fan, hide);
  rig.fans.forEach((F, k) => { if (3 + k >= N_GROUP) return; const j = rig.fans.length === st.n1.length ? k : Math.min(k, st.n1.length - 1), n = st.n1[j] || 0; const q = F.ry / F.r; group.set([1, 0, 0, 0, 0, q, 0, F.c[1] * (1 - q), 0, 0, 1, 0], (3 + k) * 12); const w = n / 100 * rpm / 60 * TAU, E = fanShutter(w, blades || F.blades, globalThis.SHA_FILM); spin.set(E ? [(st.fanA[j] || 0) + E.turn, E.smear, 1, E.even] : [st.fanA[j] || 0, w * exposure, 1, 0], (3 + k) * 4); });
  // control surfaces
  const S = rig.surf, f = st.flaps, set = (n, deg, F = null) => { for (const side of [0, 1]) { const pt = P[n + (side ? 'R' : 'L')], h = S[pt]; if (h) put(pt, turn(h.p, h.a, (typeof deg === 'function' ? deg(side) : deg) * DEG, F ? [tab(F.x, f), tab(F.y, f), 0] : undefined)); } };
  const M = FLAPS.main, md = tab(M.deg, f), roll = (side) => (side ? -1 : 1) * st.ail / DEG; set('main', md, M); set('out', tab(FLAPS.outboard.deg, f), FLAPS.outboard);
  set('flaperon', (side) => tab(FLAPS.flaperon.deg, f) + 0.8 * roll(side), FLAPS.flaperon); set('ail', roll);   // (ail > 0: the right wing's aileron up)
  for (const side of [0, 1]) { const a = S[P.aftL + side], m = S[P.mainL + side], A = FLAPS.aft; if (a && m) put(P.aftL + side, mul34(turn(m.p, m.a, md * DEG, [tab(M.x, f), tab(M.y, f), 0]), turn(a.p, a.a, (tab(A.deg, f) - md) * DEG, [tab(A.x, f), tab(A.y, f), 0]))); }   // (the aft segment rides on tracks at the end of the main one [HL])
  for (const side of [0, 1]) for (const n of ['slatIn', 'slatOut']) { const h = S[P[n + (side ? 'R' : 'L')]]; if (h) { const Q = n === 'slatIn' ? SLATS.in : SLATS.out, d = tab(Q.f, f); put(P[n + (side ? 'R' : 'L')], turn(h.p, h.a, -tab(Q.deg, f) * DEG, [h.f[0] * d, tab(Q.y, f), h.f[2] * d])); } }
  set('fairIn', tab(FAIRS.in, f)); set('fairOut', tab(FAIRS.out, f));
  set('spIn', -SPOILER_DEG * st.spoilers); set('spOut', -SPOILER_DEG * st.spoilers); set('elev', st.elev / DEG); if (S[P.rudder]) put(P.rudder, turn(S[P.rudder].p, S[P.rudder].a, st.rud));
  if (rig.fine) { const r = st.rev || 0; put(P.sleeve, turn([0, 0, 0], [1, 0, 0], 0, [-REV.travel / scale * r, 0, 0])); if (!(r > 0.001)) put(P.cascade, hide); }   // (shut: the vanes are folded into a point)
  if (rig.lift) liftPose(rig.lift, st, put);
  return out;
}

// ---------------------------------------------------------------- the wheels and fans drawn anew
/**
 * Triangles of the rotating parts in model coordinates (gear down, angle 0). Vertex: pos, nrm, uv = [axial position against the half width / the
 * fan radius, radius / R], col = [plane coordinates / R (wheels x, y; fans y, z), kind, R], extra = [group, number of blades, 0, 0].
 * kind: 0 wheel, its outer face (the axle nut), 1 wheel, inner face, 2 tread, 3 spinner, 4 blade, 5 the blades' envelope (drawn while they are too
 * fast to be seen singly), 6 dark back wall; 4 and 5 plus 0.3: blades of bare titanium. eng (engineOf): the engine of the aircraft, whose blades are drawn instead of the model's; a fan that turns
 * the other way is the mirror image (extra z = 1; col has the place in the mirror, the shader turns it back)
 */
export function rotorMesh(rig, eng = null) {
  const V = { pos: [], nrm: [], uv: [], col: [], extra: [], idx: [] }; let n = 0; const add = (p, nr, uv, col, g) => { V.pos.push(...p); V.nrm.push(...nr); V.uv.push(...uv); V.col.push(...col); V.extra.push(g, blades, 0, 0); return n++; }; let blades = 0;
  /** a surface of revolution about the axis through c: prof = [[axial, radius, kind, new edge?], ..] in model units, axis 2 (wheels) or 0 (fans) */
  const lathe = (c, axis, prof, seg, R, half, g) => {
    const [i, j] = axis === 2 ? [0, 1] : [1, 2]; for (let q = 0; q < prof.length - 1; q++) { const A = prof[q], B = prof[q + 1], ax = B[0] - A[0], ar = B[1] - A[1], l = Math.hypot(ax, ar); if (l < 1e-6 || B[3]) continue;
      const smooth = (k, m) => { const D = prof[k], E = prof[m]; if (!D || !E || (E[3] && m > k) || D[2] !== E[2]) return null; const h = Math.hypot(E[0] - D[0], E[1] - D[1]); return h < 1e-6 ? null : [-(E[1] - D[1]) / h, (E[0] - D[0]) / h]; }, own = [-ar / l, ax / l], nA = q > 0 && !A[3] && !A[4] ? avg(smooth(q - 1, q), own) : own, nB = q + 2 < prof.length && !B[4] ? avg(own, smooth(q + 1, q + 2)) : own; const base = n, kind = B[2];
      for (let s = 0; s <= seg; s++) { const t = s / seg * TAU, cs = Math.cos(t), sn = Math.sin(t); for (const [Q, N] of [[A, nA], [B, nB]]) { const p = [0, 0, 0], m = [0, 0, 0]; p[axis] = c[axis] + Q[0]; p[i] = c[i] + Q[1] * cs; p[j] = c[j] + Q[1] * sn; m[axis] = N[0]; m[i] = N[1] * cs; m[j] = N[1] * sn; add(p, m, [Q[0] / half, Q[1] / R], [Q[1] / R * cs, Q[1] / R * sn, kind, R], g); } }
      for (let s = 0; s < seg; s++) { const a = base + s * 2; V.idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } };
  const avg = (a, b) => { if (!a) return b; if (!b) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return a[0] * b[0] + a[1] * b[1] < 0.4 ? b : [x / l, y / l]; };
  for (const w of rig.wheels) {
    const R = w.r, h = w.w, f = w.face; blades = rig.fine ? (w.nose ? -2 : -1) : 0;   // half profile of the outer face, from the axle out: nut, hub, web, rim flange, bead, sidewall, shoulder; the inner face is deeper and dark (brake)
    const outer = [[0.60, 0], [0.60, 0.085], [0.44, 0.115], [0.36, 0.20], [0.34, 0.335], [0.42, 0.375], [0.72, 0.41], [0.775, 0.43], [0.775, 0.455], [0.70, 0.466], [0.84, 0.52], [1.0, 0.67], [0.985, 0.79], [0.90, 0.90], [0.74, 0.965]].map(([a, r]) => [a * h * f, r * R, 0]);
    const tread = [[0.74, 0.965], [0.52, 0.99], [0, 1], [-0.52, 0.99], [-0.74, 0.965]].map(([a, r]) => [a * h * f, r * R, 2]), inner = [[0.74, 0.965], [0.90, 0.90], [0.985, 0.79], [1.0, 0.67], [0.84, 0.52], [0.72, 0.45], [0.25, 0.40], [0.2, 0.0]].map(([a, r]) => [-a * h * f, r * R, 1]);
    for (const p of [outer, tread, inner]) lathe(w.c, 2, p, rig.fine ? 56 : 32, R, h, w.group);
  }
  const fansFrom = V.idx.length; rig.fans.forEach((F, k) => {
    const g = 3 + k; if (g >= N_GROUP) return; blades = eng ? eng.blades : F.blades; const first = n, ti = eng && eng.ti ? 0.3 : 0, R = F.r * 0.975, B = fanBlade({ blades }), c = [F.x, F.c[1], F.c[2]];   // F.x: the plane of the blades' leading edges at the hub
    // spinner: a rounded cone up to the hub, then the back wall behind the blades
    const S = [0, 2, 4, 5, 7, 8, 10].map(q => HUB_GE90.spinner[q]).map(([s, r]) => [(HUB_S - s) / FAN.tipR * R, r / FAN.tipR * R, 3]); lathe(c, 0, S, 48, R, R, g); lathe(c, 0, [[...S[6]], [0, HUB * R, 3], [-0.36 * R, HUB * R * 1.22, 3]], 48, R, R, g); lathe(c, 0, [[-0.37 * R, 0.2 * R, 6], [-0.37 * R, 1.008 * R, 6], [0.04 * R, 1.008 * R, 6, 0, 1], [0.035 * R, 1.075 * R, 6]], 48, R, R, g);   // (and the case around the blade tips, with a flange that closes the gap to the many-sided intake)
    // blades: suction and pressure side
    const nr = 9, nc = 5, m = blades; for (let b = 0; b < m; b++) for (const side of [1, -1]) { const base = n, th0 = b / m * TAU; for (let i = 0; i <= nr; i++) for (let j = 0; j <= nc; j++) { const q = bladePoint(B, i / nr, j / nc, side), th = th0 + q.th, cs = Math.cos(th), sn = Math.sin(th), p = [c[0] + q.x * R, c[1] + q.r * R * cs, c[2] + q.r * R * sn]; add(p, [q.n[0], q.n[1] * cs - q.n[2] * sn, q.n[1] * sn + q.n[2] * cs], [j / nc, q.r], [q.r * cs, q.r * sn, 4 + ti, R], g); } for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const a = base + i * (nc + 1) + j; V.idx.push(a, a + nc + 1, a + 1, a + 1, a + nc + 1, a + nc + 2); } }
    const E = []; for (let q = 0; q <= 8; q++) { const u = q / 8; E.push([bladePoint(B, u, 0, 0).x * R + 0.004 * R, mix(HUB, 1, u) * R, 5 + ti]); } lathe(c, 0, E, 48, R, R, g);
    if (eng && eng.turn < 0) for (let i = first; i < n; i++) { V.pos[i * 3 + 2] = 2 * c[2] - V.pos[i * 3 + 2]; V.nrm[i * 3 + 2] *= -1; V.extra[i * 4 + 2] = 1; }
  });
  return { pos: new Float32Array(V.pos), nrm: new Float32Array(V.nrm), uv: new Float32Array(V.uv), col: new Float32Array(V.col), extra: new Float32Array(V.extra), idx: new Uint32Array(V.idx), fansFrom };
}
/** the blade of fan_ge90.js against the radius of the fan, for every engine (k: more blades are narrower): u 0 hub .. 1 tip, c 0 leading .. 1 trailing edge, side 1: the face seen from the front, -1: the other -> { r, x: forward of the leading edge at the hub, th, n } */
export const HUB = 0.31; const HUB_S = 1.08;
/** how far the blades reach behind the leading edge at the hub, in parts of the tip radius */
function bladeDepth(blades) { const B = fanBlade({ blades }); let d = 0; for (let i = 0; i <= 9; i++) for (let j = 0; j <= 5; j++) d = Math.max(d, -bladePoint(B, i / 9, j / 5, 0).x); return d; }
export function fanBlade(F) { return { pitch: TAU / F.blades, k: Math.pow(22 / Math.max(18, F.blades), 0.85), seen: new Map() }; }
export function bladePoint(B, u, c, side) { const key = u * 1e3 + c * 10 + (side || 0) * 1e5; let p = B.seen.get(key); if (p) return p; const r = mix(HUB - 0.015, 1, u), q = bladeAt(r * FAN.tipR, c, side || 0, B.k), n = bladeAt(r * FAN.tipR, Math.max(c, 0.06), side || 0, B.k).n; B.seen.set(key, p = { r, x: (HUB_S - q.s) / FAN.tipR, th: q.a, n: [-n[0], n[1], n[2]] }); return p; }   // (every blade is the same: worked out once; the round nose is too small for so few triangles)
/** one blade spacing seen from the front, for the fan that turns too fast for single blades (fan_ge90.js fanMap) */
export const fanMap = (F) => pictureOf({ blades: F.blades, k: fanBlade(F).k, u0: HUB });
