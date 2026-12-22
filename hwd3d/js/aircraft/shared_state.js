// The shared aircraft state of the three airport projects (LIST.md, question 8) <-> what this project's two rigs take. Pure: no import, no DOM, no WebGL. New file, not used by the app yet.
// Test: node tools/models/fleet/parts/test_shared_state.mjs  (moves the PC-12, the SF50 and exported parts and looks where their points go)
//
//   limitsOf(parts, axes = 'xfwd')      what the translation needs of a type: flap table, travels, senses, engines. parts = [{ id, pivot }]: model.parts of js/aircraft/glb.js ('xfwd') or
//                                       PartRig.info() with its names ('gl' for files in glTF axes)
//   toKinematics(shared, L)             -> state of js/aircraft/kinematics.js        fromKinematics(state, L) -> shared
//   toPartRig(shared, L)                -> state of js/aircraft/parts_kin.js         fromPartRig(state, L)    -> shared
//   pivotToShared(pivot)                the same pivot written so that + about its axis is the + of the shared state value (SENSE)
//   NEW_KINDS[kind](pivot, shared)      -> [deg, shift | null]: the kinds kinematics.js does not know: slat, spoiler, wheel, truck_tilt, rotor, blade_flap, and a flap path as a table
//
// Shared state: metres and rad, x forward, y up, z starboard. gear 1 = down; flaps 0 .. 1 = share of the lever's travel; spoilers 0 .. 1; ctlRoll, ctlPitch, ctlYaw -1 .. 1 (+ right, nose up, nose right);
// aileronL, aileronR, elevator rad (+ trailing edge down); rudder rad (+ trailing edge to starboard); steer rad (+ nose right); stabTrim rad (+ leading edge DOWN); truckTilt rad (+ rear wheels low);
// wheelS m rolled; engAng [rad] port first (+ clockwise seen from behind); bladePitch deg (+ coarser, 0 = as built); tabTrim { aileron, elevator, rudder } rad; rotorAng, tailAng rad; rotorK 0 .. 1; doors { part: 0 .. 1 }.
// A surface angle that is given (a number) goes before the control input of the same axis.
//
// The traps (why this file exists):
//   1. `pitch` and `roll` are the ATTITUDE (rad) in the shared state, the CONTROL INPUT (-1 .. 1) in kinematics.js, and parts_kin.js still reads `roll` as METRES ROLLED (the older name of its `wheelS`). Never hand a state over unchanged.
//   2. `flaps` is a share there, degrees here. 3. `stabTrim`: + is nose up there, + is trailing edge down (nose DOWN) here, in degrees.
//   4. `elevator`: + trailing edge down (rad) there, + nose up (-1 .. 1) in parts_kin.js. 5. `spin`: a pivot of ours may point aft (SF50); the sign follows the axis.

const R2D = 180 / Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), num = (v) => typeof v === 'number' && isFinite(v), nz = (v) => (v === 0 ? 0 : v);   // nz: no -0

export const SHARED_REST = { gear: 1, flaps: 0, spoilers: 0, ctlRoll: 0, ctlPitch: 0, ctlYaw: 0, stabTrim: 0, truckTilt: 0, oleo: 0, lift: 0, wheelS: 0, engAng: [], n1: [], bladePitch: 0, rotorAng: 0, tailAng: 0, rotorK: 0,
  pitch: 0, roll: 0, tabTrim: {}, doors: {}, lights: {}, cabin: 0 };

/** kind -> the axis (x forward, y up, z starboard) about which a right-handed turn is the + of the shared state value. A `tab` has the sense of the surface it sits on. `pitch`: outward along the blade of a propeller that turns
 *  clockwise seen from behind, inward for the others. */
export const SENSE = { flap: [0, 0, 1], aileron: [0, 0, 1], elevator: [0, 0, 1], truck_tilt: [0, 0, 1], slat: [0, 0, -1], spoiler: [0, 0, -1], trim: [0, 0, -1], wheel: [0, 0, -1],
  rudder: [0, 1, 0], steer: [0, -1, 0], spin: [1, 0, 0], rotor: [0, 1, 0] };
const along = (a, kind) => { const s = SENSE[kind]; return s ? Math.sign(a[0] * s[0] + a[1] * s[1] + a[2] * s[2]) || 1 : 1; };

/** Value of a table [[x, a, b, ...], ...] at x, straight between its rows, held beyond its ends -> [a, b, ...] */
export function tableAt(T, x) { let i = 1; while (i < T.length - 1 && T[i][0] < x) i++; const a = T[i - 1], b = T[i], f = clamp((x - a[0]) / ((b[0] - a[0]) || 1), 0, 1); return a.slice(1).map((v, k) => v + (b[k + 1] - v) * f); }

export function pivotToShared(pv) {
  if (!SENSE[pv.kind] || (pv.kind === 'rotor' && pv.role === 'tail') || along(pv.axis, pv.kind) > 0) return pv;
  const q = { ...pv, axis: pv.axis.map(v => nz(-v)) };
  if (pv.range) q.range = [nz(-pv.range[1]), nz(-pv.range[0])];
  for (const k of ['open', 'max']) if (num(pv[k])) q[k] = -pv[k];
  if (pv.path) q.path = pathOf(pv).map(r => [r[0], -r[1], ...r.slice(2)]);
  return q;
}

export function limitsOf(parts, axes = 'xfwd') {
  const ax = (a) => axes === 'gl' ? [-a[2], a[1], a[0]] : a, all = parts.filter(p => p.pivot), of = (...k) => all.filter(p => k.includes(p.pivot.kind)), first = (k, f) => { const p = all.find(p => p.pivot.kind === k && (!f || f(p.pivot))); return p && p.pivot; };
  const fl = of('flap').map(p => p.pivot), max = Math.max(0, ...fl.map(p => p.lever || p.max || 40)), v = first('ruddervator'), st = first('steer'), tr = first('trim'), pt = first('pitch'), ru = first('rudder', p => p.role !== 'yaw_sas');
  const at = (p) => ax(p.origin || [0, 0, 0])[2];
  return {
    flapTable: (fl.find(p => p.table) || {}).table || [[0, 0], [1, max || 0]],                       // [[share of the lever's travel, deg], ...]; ours: straight, share = deg / largest setting
    aileron: (first('aileron') || {}).range || [-20, 15], elevator: (first('elevator') || (v && { range: v.pitchRange || v.range }) || {}).range || [-20, 15],
    rudder: (ru || (v && { range: [-(v.yawGain || 10), v.yawGain || 10] }) || {}).range || [-25, 25], pedal: st ? st.pedal_deg || 0 : 0,
    trim: tr ? along(ax(tr.axis), 'trim') : -1, feather: pt ? pt.feather ?? 90 : 90, reverse: pt ? pt.reverse ?? -90 : -90,
    engines: of('spin').sort((a, b) => at(a.pivot) - at(b.pivot)).map(p => ({ id: p.id, sign: along(ax(p.pivot.axis), 'spin') })),   // port first
    kinds: [...new Set(all.map(p => p.pivot.kind))],
  };
}

export const flapDeg = (share, L) => tableAt(L.flapTable, clamp(share || 0, 0, 1))[0];
export const flapShare = (deg, L) => tableAt(L.flapTable.map(([s, d]) => [d, s]), deg || 0)[0];
// a surface [up / port, down / starboard] (deg, the first one negative) and its angle: angle = v >= 0 ? v * hi : -v * lo
const share = (deg, [lo, hi]) => nz(deg >= 0 ? (hi ? deg / hi : 0) : (lo ? -deg / lo : 0)), angle = (v, [lo, hi]) => nz(v >= 0 ? v * hi : -v * lo);

/** Control inputs -1 .. 1 out of a shared state: from the surface angles where they are given. One input cannot stand for two ailerons that droop together: `droop` is what is lost (deg). */
export function controlsOf(s, L) {
  const S = { ...SHARED_REST, ...s }, c = { roll: S.ctlRoll, pitch: S.ctlPitch, yaw: S.ctlYaw, droop: 0 }, r = [];
  if (num(S.aileronR)) r.push(-share(S.aileronR * R2D, L.aileron)); if (num(S.aileronL)) r.push(share(S.aileronL * R2D, L.aileron));
  if (r.length) { c.roll = (r[0] + r[r.length - 1]) / 2; if (r.length === 2) c.droop = nz(((S.aileronL + S.aileronR) * R2D - angle(c.roll, L.aileron) - angle(-c.roll, L.aileron)) / 2); }
  if (num(S.elevator)) c.pitch = -share(S.elevator * R2D, L.elevator);
  if (num(S.rudder)) c.yaw = share(S.rudder * R2D, L.rudder); else if (!s.ctlYaw && num(S.steer) && L.pedal) c.yaw = S.steer * R2D / L.pedal;   // kinematics.js steers with the pedals only
  for (const k of ['roll', 'pitch', 'yaw']) c[k] = nz(clamp(c[k], -1, 1)); return c;
}
const surfaces = (roll, pitch, yaw, L) => ({ ctlRoll: nz(roll), ctlPitch: nz(pitch), ctlYaw: nz(yaw), aileronL: angle(roll, L.aileron) / R2D, aileronR: angle(-roll, L.aileron) / R2D, elevator: angle(-pitch, L.elevator) / R2D, rudder: angle(yaw, L.rudder) / R2D });

// ---------------------------------------------------------------- js/aircraft/kinematics.js
export function toKinematics(s, L) {
  const S = { ...SHARED_REST, ...s }, c = controlsOf(s, L), t = S.tabTrim || {}, e = L.engines[0];
  return { gear: S.gear, flaps: flapDeg(S.flaps, L), rotorAng: nz((S.engAng[0] || 0) * (e ? e.sign : 1)), bladePitch: clamp(S.bladePitch, L.reverse, L.feather), roll: c.roll, pitch: c.pitch, yaw: c.yaw, stabTrim: nz(S.stabTrim * R2D * L.trim),
    ailTrim: (t.aileron || 0) * R2D, rudTrim: (t.rudder || 0) * R2D, doors: { ...S.doors }, ...(num(S.steer) ? { steer: S.steer * R2D } : {}), shared: S };   // steer (deg) and shared: read once kinematics.js knows them
}
export function fromKinematics(k, L) {
  const n = Math.max(1, L.engines.length);
  return { gear: k.gear ?? 1, flaps: flapShare(k.flaps, L), engAng: Array.from({ length: n }, (_, i) => nz((k.rotorAng || 0) * (L.engines[i] ? L.engines[i].sign : 1))), bladePitch: k.bladePitch || 0, ...surfaces(k.roll || 0, k.pitch || 0, k.yaw || 0, L),
    stabTrim: nz((k.stabTrim || 0) * L.trim / R2D), steer: num(k.steer) ? k.steer / R2D : (k.yaw || 0) * L.pedal / R2D, tabTrim: { aileron: (k.ailTrim || 0) / R2D, rudder: (k.rudTrim || 0) / R2D }, doors: { ...(k.doors || {}) } };
}

// ---------------------------------------------------------------- js/aircraft/parts_kin.js
export function toPartRig(s, L) {
  const S = { ...SHARED_REST, ...s }, c = controlsOf(s, L), e = L.engines[0];
  return { gear: S.gear, flap: flapDeg(S.flaps, L), spoiler: S.spoilers, wheelS: S.wheelS, roll: S.wheelS, steer: num(S.steer) ? S.steer * R2D : c.yaw * L.pedal, spin: nz((S.engAng[0] || 0) * (e ? e.sign : 1)), bladePitch: S.bladePitch, rotor: S.rotorAng, rotorK: S.rotorK,
    aileron: c.roll, elevator: c.pitch, rudder: c.yaw, trim: nz(S.stabTrim * R2D * L.trim) };
}
export function fromPartRig(p, L) {
  return { gear: p.gear ?? 1, flaps: p.flapShare != null ? p.flapShare : flapShare(p.flap, L), spoilers: p.spoiler || 0, wheelS: p.wheelS ?? p.roll ?? 0, steer: (p.steer || 0) / R2D, engAng: (L.engines.length ? L.engines : [{ sign: 1 }]).map(e => nz((p.spin || 0) * e.sign)),
    bladePitch: p.bladePitch || 0, rotorAng: p.rotor || 0, rotorK: p.rotorK || 0, ...surfaces(p.aileron || 0, p.elevator || 0, p.rudder || 0, L), stabTrim: nz((p.trim || 0) * L.trim / R2D) };
}

// ---------------------------------------------------------------- kinds kinematics.js does not know; pivots as SENSE says
// a path has rows [share of the lever's travel, deg, dx, dy, dz]; parts_kin.js files have [deg, dx, dy, dz]; `travel` alone is a straight one
export const pathOf = (p) => !p.path ? [[0, 0, 0, 0, 0], [1, p.max || 0, ...(p.travel || [0, 0, 0])]] : p.path[0].length === 5 ? p.path : p.path.map(r => [r[0] / (p.max || p.path[p.path.length - 1][0]), ...r]);
const pathAt = (p, f) => { const [d, ...t] = tableAt(pathOf(p), clamp(f || 0, 0, 1)); return [d, t]; };
export const NEW_KINDS = {
  flap: (p, S) => pathAt(p, S.flaps), slat: (p, S) => pathAt(p, S.flaps), spoiler: (p, S) => [(p.open || 0) * clamp(S.spoilers || 0, 0, 1), null], wheel: (p, S) => [(S.wheelS || 0) / p.r * R2D, null],
  truck_tilt: (p, S) => [clamp((S.truckTilt || 0) * R2D, ...(p.range || [-15, 15])), null],
  rotor: (p, S) => [(p.role === 'tail' ? S.tailAng ?? 0 : S.rotorAng || 0) * R2D, null],                                       // the tail rotor has an angle of its own: a ratio times a wrapped angle jumps
  blade_flap: (p, S) => { const k = S.rotorK || 0; return [-((p.cone || 0) + (p.droop || 0)) * k * k, null]; },              // built hanging by `droop`, tip down +
};
