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

// ---------------------------------------------------------------- numbers of the types
// Sources: [TC] EASA TCDS IM.E.002 GE90 series, issue 5 (Mar 2023): 100 % N1 = 2355.0 rpm for the GE90-115B, limit 2602 rpm (110.5 %); IM.E.102
// GEnx: 2560 rpm (-1B). [HL] NASA CR-4746 (P. Rudolph, High-Lift Systems on Commercial Subsonic Airliners, 1996) s.2.1.7: 777 landing flaps 43 deg main and 67 deg aft
// inboard, 38 deg outboard, four-bar linkage with "very little Fowler motion" at take-off settings, inboard aileron drooped and slotted. Everything else [inf].
export const N1_100 = { b77w: 2355, b77l: 2355, b788: 2560, b789: 2560, b78x: 2560 }, TIP_SPEED = 400;   // (rpm at 100 %; other types: a tip speed of about 400 m/s, as the GE90's 401 m/s [inf])
/** fan speeds, % N1 [inf]: ground idle, approach, flight idle in the flare, take-off, climb */
export const N1 = { idle: 22.5, approach: 52, flare: 30, stand: 46, takeoff: 100, climb: 92, src: 'inf' };
/** gear in the air: oleo extension (m), truck tilt (rear wheels low), and how it settles (s) [inf; tilt: 13 deg by a secondary source, no manual read] */
export const GEAR = { oleo: 0.42, noseOleo: 0.28, tilt: 13 * DEG, tiltS: 0.55, sink: 1.0, liftS: 1.7, tiltUpS: 0.9, spinUpS: 0.22, runDownS: 28, brakeS: 0.8, gearMs: 7000, src: 'inf' };
/** flap angle (deg, against the wing) and travel by the simulator's flaps 0 .. 1 (0.35 = take-off, 1 = landing) [HL at 1; the take-off column inf] */
const F_AT = [0, 0.35, 1], tab = (T, f) => { f = clamp(f); return f <= F_AT[1] ? mix(T[0], T[1], f / F_AT[1]) : mix(T[1], T[2], (f - F_AT[1]) / (1 - F_AT[1])); };
export const FLAPS = { src: 'NASA CR-4746 s.2.1.7 (landing angles); inf (take-off, flaperon, travel)',   // deg against the wing; x, y: travel of the nose (model units: aft -, down -)
  main: { deg: [0, 17, 43], x: [0, -0.34, -0.92], y: [0, -0.09, -0.24] }, aft: { deg: [0, 25, 67], x: [0, -0.28, -0.62], y: [0, 0.01, 0.0] },   // (aft: travel against the main segment)
  outboard: { deg: [0, 16, 38], x: [0, -0.04, -0.24], y: [0, -0.02, -0.03] }, flaperon: { deg: [0, 11, 28], x: [0, -0.22, -0.58], y: [0, -0.05, -0.13] } };
export const SPOILER_DEG = 58;                     // ground spoilers fully up [inf]

// ---------------------------------------------------------------- parts
export const PART = 16;                            // aExtra.x = zone + leg code * 0.05 + PART * part
const NAMES = ['', 'truckL', 'truckR', 'flexL', 'flexR', 'wheelL', 'wheelR', 'noseLow', 'noseFlex', 'noseWheel', 'fan', 'mainL', 'mainR', 'aftL', 'aftR', 'flaperonL', 'flaperonR', 'outL', 'outR', 'ailL', 'ailR', 'spInL', 'spInR', 'spOutL', 'spOutR', 'elevL', 'elevR', 'rudder'];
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
  elev: { nose: [[-68.50, 1.315, 1.03], [-72.825, 2.495, 10.07]], has: (p) => p[2] > 0.5 && p[2] < 10.2 && p[1] > 0.9 && p[1] < 3 && p[0] < -68.45 + (p[2] - 1.03) * -0.4784 + 0.012 },
  rud: { nose: [[-66.55, 2.56, 0], [-71.81, 11.99, 0]], has: (p) => p[1] > 2.2 && p[1] < 12.05 && p[2] < 0.2 && p[0] < -66.55 - (p[1] - 2.56) * 0.5578 + 0.012 && p[0] > -72.95 },
};
// fan: the triangles that make up spinner and blades of the starboard engine, by the size of their piece (tris) or by a box round them [x0, x1, y, z, R]
//   (raw coordinates; the port side is mirrored); nose: how far the spinner reaches ahead of the blades; scale: narrower than the model's own (its intake has few sides); blades: of the usual engine
// wheels: triangles of the pieces that are wheels or tyres (what lies inside one goes with it); soft: travel of the oleos against the 777's [inf]
const A32 = (x, y, z) => ({ surf: null, wheels: [], fan: { box: [x - 1.35, x + 0.08, y, z, 0.93], nose: 0.62, blades: 36 } });   // (CFM56-5B)
const SPECS = {
  b77w: { surf: SURF_77W, wheels: [352], fan: { tris: 660, nose: 0.06, blades: 22 } },
  b772: { surf: null, wheels: [352], fan: { tris: 660, nose: 0.06, blades: 22 } },     // (its flaps are welded together and stay)
  b738: { surf: null, wheels: [1390, 992], soft: 0.65, fan: { tris: 20, x: [-14.7, -14.6], nose: 0.03, blades: 24 } },   // (CFM56-7B; the model has a flat picture of a fan)
  a319: A32(-10.20, -1.98, 6.28), a320: A32(-11.46, -2.01, 6.28), a321: A32(-17.35, -2.17, 6.24),
  a333: { surf: null, wheels: [], fan: { box: [-23.4, -22.8, -2.73, 9.4, 1.3], nose: 0.24, scale: 0.94, blades: 26 } }, a359: { surf: null, wheels: [], fan: { box: [-23.8, -22.4, -3.01, 10.37, 1.49], nose: 0.70, blades: 22 } },   // (Trent 700, Trent XWB)
};
export const hasRig = (key) => !!SPECS[key];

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
 * Stage 1, on the raw mesh (before the fit's stretch): the part of every triangle. extra carries the leg codes of js/live/models.js gearLegs.
 * -> { part: the part of each triangle, of: the piece it belongs to, pieces, spec } or null
 */
export function findParts(key, { pos, zone, extra, nv, idx, low }) {
  const spec = SPECS[key]; if (!spec) return null; const { of, G } = weld(pos, idx, nv, zone), part = new Uint8Array(of.length), P = PARTS;
  for (const g of G) { const b = g.bb; g.x0 = b[0]; const s = (b[2] + b[5]) / 2; g.side = s < 0 ? 0 : 1; g.z0 = Math.min(Math.abs(b[2]), Math.abs(b[5])); g.z1 = Math.max(Math.abs(b[2]), Math.abs(b[5])); const d = [b[3] - b[0], b[4] - b[1], b[5] - b[2]]; g.gear = g.zones.has(3);
    g.wheel = g.gear && spec.wheels.includes(g.n) && Math.abs(d[0] - d[1]) < 0.04 * d[0] && b[1] < low + 0.4;
    const Q = spec.fan, X = Q.box, m = g.side ? 1 : -1; g.fan = X ? g.zones.has(2) && b[0] > X[0] && b[3] < X[1] && Math.max(Math.abs(b[1] - X[2]), Math.abs(b[4] - X[2]), Math.abs(b[2] * m - X[3]), Math.abs(b[5] * m - X[3])) < X[4] : g.zones.has(2) && g.n === Q.tris && Math.abs(d[1] - d[2]) < 0.08 * d[1] && (!Q.x || (b[0] > Q.x[0] && b[3] < Q.x[1]));
    g.panel = g.gear && g.z0 > 3 && b[1] > -1.3 && (g.n === 12 || g.n === 40) && d[1] < 0.9; }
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
  for (let t = 0; t < of.length; t++) part[t] = cls[of[t]];
  if (spec.surf) {
    const S = spec.surf, p = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], at = (t, mir) => { for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c] * 3; p[c][0] = pos[i]; p[c][1] = pos[i + 1]; p[c][2] = pos[i + 2] * mir; } };
    for (let t = 0; t < of.length; t++) {
      if (part[t]) continue; const g = G[of[t]], z0 = pos[idx[t * 3] * 3 + 2]; if (g.gear && !g.panel) continue; if (!g.panel && (g.bb[0] > -38.5 && !g.zones.has(1))) continue;
      for (const side of [0, 1]) { at(t, side ? 1 : -1); const all = (f) => p.every(q => f(q, g)); if (p.every(q => q[2] < -0.21) || (p.every(q => q[2] < 0) && z0 !== 0)) continue; const set = (n) => { part[t] = P[n + (side ? 'R' : 'L')]; };
        if (g.panel) { if (all(S.spIn.has)) set('spIn'); else if (all(S.spOut.has)) set('spOut'); }
        else if (g.zones.has(0) && all(S.main.has)) set('main'); else if (g.zones.has(0) && all(S.aft.has)) set('aft'); else if (g.zones.has(0) && all(S.flaperon.has)) set('flaperon');
        else if (g.zones.has(0) && S.free.includes(g.n) && g.z0 > 11 && g.bb[3] - g.bb[0] > 3 && g.bb[0] < -44) { if (all(S.ail.has)) set('ail'); else if (all(S.out.has)) set('out'); }
        else if (g.zones.has(0) && all(S.elev.has)) set('elev'); else if (p[0][0] < -60 && p.every(q => q[1] > 2.2) && p.every(q => Math.abs(q[2]) < 0.2) && all((q) => S.rud.has([q[0], q[1], Math.abs(q[2])]))) part[t] = P.rudder;
        if (part[t]) break; }
    }
    // small pieces (static dischargers, hinge fairings) go with the surface as a whole or not at all
    const all = new Map(); for (let t = 0; t < of.length; t++) if (G[of[t]].n <= 60 && !G[of[t]].gear && size(G[of[t]]) < 1.2) { const k = of[t]; if (!all.has(k)) all.set(k, new Map()); all.get(k).set(part[t], (all.get(k).get(part[t]) || 0) + 1); }
    for (let t = 0; t < of.length; t++) { const m = all.get(of[t]); if (m && m.size > 1) part[t] = [...m].sort((a, b) => b[1] - a[1])[0][0]; }
  }
  return { key, spec, part, of, pieces: G };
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
  for (const side of [0, 1]) { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; let n = 0; G.forEach((g, k) => { if (g.fan && g.side === side) { n++; for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], box[k][a]); b[a + 3] = Math.max(b[a + 3], box[k][a + 3]); } } }); if (n) rig.fans.push({ x: b[3] - spec.fan.nose, c: mid(b), r: (b[5] - b[2]) / 2, ry: (b[4] - b[1]) / 2, blades: spec.fan.blades }); const f = rig.fans[rig.fans.length - 1]; if (f && Math.abs(f.ry / f.r - 1) < 0.045) f.r = f.ry = Math.max(f.r, f.ry); }
  if (spec.fan.scale) for (const f of rig.fans) { f.r *= spec.fan.scale; f.ry *= spec.fan.scale; }   // (ry: the fit has squashed some nacelles)
  rig.soft = spec.soft ?? 1;
  // hinges: the drawn position of the raw hinge points (span fit: outboard of z0 the wing is stretched), the axis towards starboard, the port one mirrored
  if (spec.surf) {
    const W = stretch && stretch.wing, Fn = stretch && stretch.fin, map = (q) => { let [x, y, z] = q; if (W && x >= W.xMin && Math.abs(z) > W.z0) z += Math.sign(z) * (Math.abs(z) >= W.z1 ? W.dz : (Math.abs(z) - W.z0) * W.dz / (W.z1 - W.z0)); if (Fn && x < Fn.xF && y > Fn.yF && Math.abs(z) <= (Fn.zMax ?? 1e9)) y = Fn.yF + (y - Fn.yF) * Fn.k; return [x, y, z]; };
    const S = spec.surf;
    for (const n of ['main', 'aft', 'flaperon', 'out', 'ail', 'spIn', 'spOut', 'elev']) for (const side of [0, 1]) {
      const m = side ? 1 : -1, pt = P[n + (side ? 'R' : 'L')]; if (!rig.count[pt]) continue; let [a, b] = S[n].nose.map(map);
      if (S[n].hinge === 'front') [a, b] = frontEdge(pos, idx, part, pt, m);
      const A = [a[0], a[1], a[2] * m], B = [b[0], b[1], b[2] * m]; rig.surf[pt] = { p: A, a: v.unit(m > 0 ? v.sub(B, A) : v.sub(A, B)) };
    }
    if (rig.count[P.rudder]) { const [a, b] = S.rud.nose.map(map); rig.surf[P.rudder] = { p: a, a: v.unit(v.sub(b, a)) }; }
  }
  return rig;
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
/** the retraction of a leg (js/shaders/aircraft_real.js ACR_VS, js/live/models.js gearRig): group 0 / 1 port / starboard main, 2 nose; gt = eased progress 0 down .. 1 up */
export function legSwing(group, gt, R) { if (!R || gt < 0.0005) return I34; if (group === 2) return turn([R[0], R[1], 0], [0, 0, 1], gt * R[4]); const sg = group ? 1 : -1; return turn([0, R[2], R[3] * sg], [1, 0, 0], gt * R[5] * sg); }

// ---------------------------------------------------------------- the state of one aircraft
export const STILL = { n1: [0, 0], fanA: [0, 0], wheelW: 0, wheelA: 0, noseW: 0, noseA: 0, flaps: 0, spoilers: 0, gear: 1, tilt: 0, oleo: 0, noseOleo: 0, steer: 0, elev: 0, rud: 0, ail: 0, lift: 0 };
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
  const v0 = a.phase === 'pushback' ? -(a.gs || 0) : a.gs || 0, r = g.r || 0.65, rn = g.rn || 0.5, D = rec ? rolled(rec, trajs, t) : 0;
  const dtd = rec && rec.role === 'arr' ? (t - rec.td) / 1000 : 1e6, dlo = rec && rec.role === 'dep' && rec.lof ? (t - rec.lof) / 1000 : -1e6, air = dtd < 0 || dlo > 0;
  // on the ground the truck lies flat whatever the pitch of the body; in the air it hangs with the rear wheels low
  const flat = -pitch, hang = GEAR.tilt * (g.arm > 0.5 ? 1 : 0), stow = clamp((1 - o.gear) / 0.2);
  let w = v0 / r, wn = v0 / rn, down = 1, tilt = flat, oleo = 0;
  if (dtd < 0) { tilt = hang; oleo = (g.oleo ?? 0); down = w = wn = 0; }
  else if (dtd < 1e5) {   // the body goes on sinking at the rate of the touchdown and is slowed down evenly; the truck levels first, the leg takes the rest
    tilt = mix(hang, flat, ease(dtd / GEAR.tiltS)); w *= 1 - (1 - clamp(dtd / GEAR.spinUpS)) ** 2;
    if (g.lowest) { const H = -g.lowest(pitch, hang, (g.oleo ?? 0)), x = clamp(dtd * GEAR.sink / (2 * H)); oleo = Math.max(0, H * (1 - x) ** 2 + g.lowest(pitch, tilt, 0)); }
  }
  if (dlo > -1e5) { tilt = mix(flat, hang, ease(1 + dlo / GEAR.tiltUpS)); oleo = (g.oleo ?? 0) * ease(1 + dlo / GEAR.liftS); if (dlo > 0) down = 0; }
  const fold = ease((1 - o.gear - 0.35) / 0.55); if (stow > 0) { tilt = mix(tilt, 0, ease(stow)); oleo *= 1 - fold; }   // (the wells of the model are made for the truck lying flat on a compressed leg)
  o.wheelA = -D / r; o.noseA = -D / rn;
  if (dlo > 0) {   // off the ground: the wheels run down slowly and are braked when the gear starts to move
    const w0 = v0 ? (rec.vlof ?? lofSpeed(trajs, rec)) : 0, T = GEAR.runDownS, tb = o.gear < 1 ? dlo - (1 - o.gear) * GEAR.gearMs / 1000 : Infinity, u = Math.min(dlo, tb), b = clamp((dlo - tb) / GEAR.brakeS), k = Math.exp(-u / T), turnS = T * (1 - k) + GEAR.brakeS * k * (b - b * b / 2); w = w0 / r * k * (1 - b); wn = w0 / rn * k * (1 - b); o.wheelA -= w0 / r * turnS; o.noseA -= w0 / rn * turnS;
  }
  o.tilt = tilt; o.oleo = oleo; o.down = down; o.wheelW = -w;
  // height of the body above its place on compressed legs: the lowest main wheel is where the simulator says
  o.lift = g.lowest ? (air ? -g.lowest(pitch, hang, g.oleo) : -g.lowest(pitch, tilt, oleo)) : 0;   // (in the air the legs may fold as they like)
  if (Math.abs(o.lift) < 0.004) o.lift = 0;
  const hn = air ? 1 : Math.max(0, g.noseBottom ? g.noseBottom(pitch) + o.lift : 0); o.noseOleo = Math.min((g.noseOleo ?? 0), hn) * (1 - fold); const touch = dtd < 1e5 && !air ? clamp(((g.noseOleo ?? 0) - hn) / (0.35 * (g.noseOleo ?? 0))) : air && dtd < 0 ? 0 : 1; o.noseW = -(wn * (dtd < 1e5 ? touch : 1));
  // the pilot's hands: rotation, flare, and small corrections in the air (sums of sines of the time, no noise that depends on frames) [inf]
  const S = t / 1000, sw = (f, p) => Math.sin(S * f * TAU + p + seed * 6.28);
  if (dtd < 0 || dlo > 0) { const k = dtd < 0 ? 1 : clamp(dlo / 4); o.ail = k * DEG * (2.2 * sw(0.23, 0) + 1.3 * sw(0.41, 1.7) + 0.8 * sw(0.67, 4)); o.elev = k * DEG * (1.1 * sw(0.31, 2.1) + 0.7 * sw(0.53, 0.4) - 1); o.rud = k * DEG * 0.7 * sw(0.17, 3.3); }
  if (dtd < 1e5) { const f = ease((dtd + 5) / 4) * (1 - ease((dtd - 0.8) / 2.6)); o.elev -= 9 * DEG * f; const n = clamp(dtd / 3) * (1 - ease((dtd - 14) / 8)); o.ail += n * 1.5 * DEG * sw(0.3, 1); }   // up through the flare, let down after the touchdown
  if (dlo > -1e5) { const f = ease((dlo + 4) / 1.6) * (1 - ease((dlo - 0.3) / 2.5)); o.elev -= 13 * DEG * f; }
  return o;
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
 * State -> what the shaders need. out.part: N_PART x 3 rows; out.group: N_GROUP x 3 rows (0 / 1 port / starboard truck, 2 nose wheels, 3.. fans),
 * out.spin: per group [angle, angle turned while the shutter is open, shown, 0]. rotor: wheels and fans are drawn anew, the model's own hidden
 */
export function rigPose(rig, st, { gt = 0, gearRig = null, up = false, rotor = false, scale = 1, rpm = 2355, exposure = RIG.exposure() }, out) {
  if (!out.part) { out.part = new Float32Array(N_PART * 12); out.group = new Float32Array(N_GROUP * 12); out.spin = new Float32Array(N_GROUP * 4); } const { part, group, spin } = out, P = PARTS, put = (k, m) => part.set(m, k * 12); for (let k = 0; k < N_PART; k++) put(k, I34); spin.fill(0);
  const hide = new Array(12).fill(0);
  for (const side of [0, 1]) { const T = rig.trucks[side]; if (!T) continue; const m = turn([T.x, T.y, T.z], [0, 0, 1], st.tilt, [0, -st.oleo / scale, 0]); put(P.truckL + side, m); put(P.flexL + side, m); put(P.wheelL + side, rotor ? hide : m); group.set(mul34(legSwing(side, gt, gearRig), m), side * 12); spin.set([st.wheelA % TAU, Math.abs(st.wheelW) * exposure, up ? 0 : 1, 0], side * 4); }
  if (rig.nose) { const m = turn([rig.nose.x + 0.16, 0, 0], [0, 1, 0], -st.steer, [0, -st.noseOleo / scale, 0]); put(P.noseLow, m); put(P.noseFlex, m); put(P.noseWheel, rotor ? hide : m); group.set(mul34(legSwing(2, gt, gearRig), m), 24); spin.set([st.noseA % TAU, Math.abs(st.noseW) * exposure, up ? 0 : 1, 0], 8); }
  if (rotor && rig.fans.length) put(P.fan, hide);
  rig.fans.forEach((F, k) => { if (3 + k >= N_GROUP) return; const j = rig.fans.length === st.n1.length ? k : Math.min(k, st.n1.length - 1), n = st.n1[j] || 0; const q = F.ry / F.r; group.set([1, 0, 0, 0, 0, q, 0, F.c[1] * (1 - q), 0, 0, 1, 0], (3 + k) * 12); spin.set([st.fanA[j] || 0, n / 100 * rpm / 60 * TAU * exposure, 1, 0], (3 + k) * 4); });
  // control surfaces
  const S = rig.surf, f = st.flaps, set = (n, deg, F = null) => { for (const side of [0, 1]) { const pt = P[n + (side ? 'R' : 'L')], h = S[pt]; if (h) put(pt, turn(h.p, h.a, (typeof deg === 'function' ? deg(side) : deg) * DEG, F ? [tab(F.x, f), tab(F.y, f), 0] : undefined)); } };
  const M = FLAPS.main, md = tab(M.deg, f), roll = (side) => (side ? -1 : 1) * st.ail / DEG; set('main', md, M); set('out', tab(FLAPS.outboard.deg, f), FLAPS.outboard);
  set('flaperon', (side) => tab(FLAPS.flaperon.deg, f) + 0.8 * roll(side), FLAPS.flaperon); set('ail', roll);   // (ail > 0: the right wing's aileron up)
  for (const side of [0, 1]) { const a = S[P.aftL + side], m = S[P.mainL + side], A = FLAPS.aft; if (a && m) put(P.aftL + side, mul34(turn(m.p, m.a, md * DEG, [tab(M.x, f), tab(M.y, f), 0]), turn(a.p, a.a, (tab(A.deg, f) - md) * DEG, [tab(A.x, f), tab(A.y, f), 0]))); }   // (the aft segment rides on tracks at the end of the main one [HL])
  set('spIn', -SPOILER_DEG * st.spoilers); set('spOut', -SPOILER_DEG * st.spoilers); set('elev', st.elev / DEG); if (S[P.rudder]) put(P.rudder, turn(S[P.rudder].p, S[P.rudder].a, st.rud));
  return out;
}

// ---------------------------------------------------------------- the wheels and fans drawn anew
/**
 * Triangles of the rotating parts in model coordinates (gear down, angle 0). Vertex: pos, nrm, uv = [axial position against the half width / the
 * fan radius, radius / R], col = [plane coordinates / R (wheels x, y; fans y, z), kind, R], extra = [group, number of blades, 0, 0].
 * kind: 0 wheel, its outer face (the axle nut), 1 wheel, inner face, 2 tread, 3 spinner, 4 blade, 5 the blades' envelope (drawn while they are too
 * fast to be seen singly), 6 dark back wall.
 */
export function rotorMesh(rig) {
  const V = { pos: [], nrm: [], uv: [], col: [], extra: [], idx: [] }; let n = 0; const add = (p, nr, uv, col, g) => { V.pos.push(...p); V.nrm.push(...nr); V.uv.push(...uv); V.col.push(...col); V.extra.push(g, blades, 0, 0); return n++; }; let blades = 0;
  /** a surface of revolution about the axis through c: prof = [[axial, radius, kind, new edge?], ..] in model units, axis 2 (wheels) or 0 (fans) */
  const lathe = (c, axis, prof, seg, R, half, g) => {
    const [i, j] = axis === 2 ? [0, 1] : [1, 2]; for (let q = 0; q < prof.length - 1; q++) { const A = prof[q], B = prof[q + 1], ax = B[0] - A[0], ar = B[1] - A[1], l = Math.hypot(ax, ar); if (l < 1e-6 || B[3]) continue;
      const smooth = (k, m) => { const D = prof[k], E = prof[m]; if (!D || !E || (E[3] && m > k) || D[2] !== E[2]) return null; const h = Math.hypot(E[0] - D[0], E[1] - D[1]); return h < 1e-6 ? null : [-(E[1] - D[1]) / h, (E[0] - D[0]) / h]; }, own = [-ar / l, ax / l], nA = q > 0 && !A[3] && !A[4] ? avg(smooth(q - 1, q), own) : own, nB = q + 2 < prof.length && !B[4] ? avg(own, smooth(q + 1, q + 2)) : own; const base = n, kind = B[2];
      for (let s = 0; s <= seg; s++) { const t = s / seg * TAU, cs = Math.cos(t), sn = Math.sin(t); for (const [Q, N] of [[A, nA], [B, nB]]) { const p = [0, 0, 0], m = [0, 0, 0]; p[axis] = c[axis] + Q[0]; p[i] = c[i] + Q[1] * cs; p[j] = c[j] + Q[1] * sn; m[axis] = N[0]; m[i] = N[1] * cs; m[j] = N[1] * sn; add(p, m, [Q[0] / half, Q[1] / R], [Q[1] / R * cs, Q[1] / R * sn, kind, R], g); } }
      for (let s = 0; s < seg; s++) { const a = base + s * 2; V.idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } };
  const avg = (a, b) => { if (!a) return b; if (!b) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return a[0] * b[0] + a[1] * b[1] < 0.4 ? b : [x / l, y / l]; };
  for (const w of rig.wheels) {
    const R = w.r, h = w.w, f = w.face;   // half profile of the outer face, from the axle out: nut, hub, web, rim flange, bead, sidewall, shoulder; the inner face is deeper and dark (brake)
    const outer = [[0.60, 0], [0.60, 0.085], [0.44, 0.115], [0.36, 0.20], [0.34, 0.335], [0.42, 0.375], [0.72, 0.41], [0.775, 0.43], [0.775, 0.455], [0.70, 0.466], [0.84, 0.52], [1.0, 0.67], [0.985, 0.79], [0.90, 0.90], [0.74, 0.965]].map(([a, r]) => [a * h * f, r * R, 0]);
    const tread = [[0.74, 0.965], [0.52, 0.99], [0, 1], [-0.52, 0.99], [-0.74, 0.965]].map(([a, r]) => [a * h * f, r * R, 2]), inner = [[0.74, 0.965], [0.90, 0.90], [0.985, 0.79], [1.0, 0.67], [0.84, 0.52], [0.72, 0.45], [0.25, 0.40], [0.2, 0.0]].map(([a, r]) => [-a * h * f, r * R, 1]);
    for (const p of [outer, tread, inner]) lathe(w.c, 2, p, 32, R, h, w.group);
  }
  rig.fans.forEach((F, k) => {
    const g = 3 + k; if (g >= N_GROUP) return; blades = F.blades; const R = F.r * 0.975, B = fanBlade(F), c = [F.x, F.c[1], F.c[2]];   // F.x: the plane of the blades' leading edges at the hub
    // spinner: a rounded cone up to the hub, then the back wall behind the blades
    const S = []; for (let q = 0; q <= 7; q++) { const u = q / 7; S.push([0.44 * R * (1 - Math.pow(u, 1.35)) - 0.02 * R, HUB * R * Math.pow(u, 0.86), 3]); } lathe(c, 0, S, 48, R, R, g); lathe(c, 0, [[-0.02 * R, HUB * R, 3], [-0.36 * R, HUB * R * 1.06, 3]], 48, R, R, g); lathe(c, 0, [[-0.37 * R, 0.2 * R, 6], [-0.37 * R, 1.008 * R, 6], [0.04 * R, 1.008 * R, 6, 0, 1], [0.035 * R, 1.075 * R, 6]], 48, R, R, g);   // (and the case around the blade tips, with a flange that closes the gap to the many-sided intake)
    // blades: suction and pressure side
    const nr = 9, nc = 5, m = F.blades; for (let b = 0; b < m; b++) for (const side of [1, -1]) { const base = n, th0 = b / m * TAU; for (let i = 0; i <= nr; i++) for (let j = 0; j <= nc; j++) { const q = bladePoint(B, i / nr, j / nc, side), th = th0 + q.th, cs = Math.cos(th), sn = Math.sin(th), p = [c[0] + q.x * R, c[1] + q.r * R * cs, c[2] + q.r * R * sn]; add(p, [q.n[0], q.n[1] * cs - q.n[2] * sn, q.n[1] * sn + q.n[2] * cs], [j / nc, q.r], [q.r * cs, q.r * sn, 4, R], g); } for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const a = base + i * (nc + 1) + j; V.idx.push(a, a + nc + 1, a + 1, a + 1, a + nc + 1, a + nc + 2); } }
    const E = []; for (let q = 0; q <= 8; q++) { const u = q / 8; E.push([bladePoint(B, u, 0, 0).x * R + 0.004 * R, mix(HUB, 1, u) * R, 5]); } lathe(c, 0, E, 48, R, R, g);
  });
  return { pos: new Float32Array(V.pos), nrm: new Float32Array(V.nrm), uv: new Float32Array(V.uv), col: new Float32Array(V.col), extra: new Float32Array(V.extra), idx: new Uint32Array(V.idx) };
}
/** wide-chord fan blade: radius 0 hub .. 1 tip, chord 0 leading .. 1 trailing edge. Turns towards +angle (y to starboard: clockwise seen from behind) [inf: shape after photographs of the GE90-115B, not measured] */
export const HUB = 0.33;
export function fanBlade(F) { return { pitch: TAU / F.blades, k: Math.pow(22 / Math.max(18, F.blades), 0.85) }; }   // (k: more blades are narrower)
export function bladePoint(B, u, c, side) {
  const r = mix(HUB - 0.015, 1, u), stag = mix(24, 61, Math.pow(u, 0.75)) * DEG, chord = mix(0.27, 0.345, Math.sin(u * 2.2)) * B.k, lean = (0.075 * Math.sin(u * Math.PI * 1.15) - 0.10 * u * u * u) * B.k, xLE = -0.045 * (1 - u) ** 3 + 0.05 * Math.sin(u * Math.PI) - 0.10 * Math.pow(u, 4);
  const pt = (c) => { const cam = 0.40 * c * (1 - c) * chord * (1 - 0.6 * u); return { x: xLE - Math.cos(stag) * c * chord - cam * 0.25, t: lean - Math.sin(stag) * c * chord + cam * 0.55 }; };   // (from the leading edge aft and against the rotation, slightly curved)
  const q = pt(c), th = q.t / r, d = 0.02, a = pt(Math.min(1, c + d)), b = pt(Math.max(0, c - d)), k = 1 / (Math.min(1, c + d) - Math.max(0, c - d)), dx = (a.x - b.x) * k, dt = (a.t - b.t) * k, l = Math.hypot(dx, dt) || 1, sg = side || 1, nx = -dt / l, nt = dx / l, tk = 0.010 * B.k * Math.sin(Math.PI * Math.pow(clamp(c), 0.6)) * (1 - 0.55 * u);   // (nx > 0: the side seen from the front)
  return { r, x: q.x + nx * tk * side, th: th + nt * tk * side / r, n: [nx * sg, 0, nt * sg] };
}
/**
 * One blade spacing seen from the front, for the fan that turns too fast for single blades: RGBA8, W angles x H radii (hub .. tip), row major, then the
 * same rows averaged over the angle. r: tangential part of the normal (0.5 + 0.5 n), g: depth behind the leading edges / 0.4 R, b: share of bare metal
 */
export function fanMap(F, W = 128, H = 48) {
  const B = fanBlade(F), S = 4, NA = W * S, o = new Uint8Array(W * H * 8), NC = 420; const Z = new Float32Array(NA), V = new Float32Array(NA * 3);
  for (let i = 0; i < H; i++) {
    const u = (i + 0.5) / H, env = bladePoint(B, u, 0, 0).x, put = (k, a, b, c) => { o[k] = Math.round(255 * clamp(a)); o[k + 1] = Math.round(255 * clamp(b)); o[k + 2] = Math.round(255 * clamp(c)); o[k + 3] = 255; }; Z.fill(-1e9); for (let k = 0; k < NA; k++) { V[k * 3] = 0.5; V[k * 3 + 1] = 1; V[k * 3 + 2] = 0; }
    for (const side of [1, -1]) for (let j = 0; j < NC; j++) { const c = (j + 0.5) / NC, q = bladePoint(B, u, c, side); if (q.n[0] < 0) continue; const k = Math.floor((((q.th / B.pitch) % 1) + 1) % 1 * NA) % NA; if (q.x <= Z[k]) continue; Z[k] = q.x; V[k * 3] = 0.5 + 0.5 * q.n[2]; V[k * 3 + 1] = (env - q.x) / 0.4; V[k * 3 + 2] = c < leWidth(u) ? 1 : 0; }
    const m = [0, 0, 0]; for (let x = 0; x < W; x++) { const a = [0, 0, 0]; for (let q = 0; q < S; q++) for (let c = 0; c < 3; c++) a[c] += V[(x * S + q) * 3 + c] / S; for (let c = 0; c < 3; c++) m[c] += a[c] / W; put((i * W + x) * 4, ...a); } for (let x = 0; x < W; x++) put(((H + i) * W + x) * 4, ...m);
  }
  return { w: W, h: 2 * H, data: o };
}
/** share of the chord covered by the metal leading edge */
export const leWidth = (u) => 0.05 + 0.09 * u * u;
