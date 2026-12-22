// Turning wheels and fans of the imported models that carry their own landing gear (js/live/models.js gearLegs: the 737 and
// 777 families). Off by default: js/live/app.js imports this module only with ?wheelspin=1 and / or ?fanspin=1 (the film
// renderer sets them); without them no attribute, no uniform and no shader code is added.
//
// A wheel is a connected part of the gear (zone 3) that is round about the lateral axis, tyre-sized and stands on the
// ground plane; found on the drawn mesh, so the axle is right for every stretched variant. The angle is the distance the
// drawn aircraft has rolled along its own axis divided by the tyre radius: it cannot slip against the picture, and it turns
// backwards during a push-back. In the air the wheels run on until the gear starts to move and are then stopped
// within a second (the brakes are applied automatically during retraction, the nose wheels rub on snubbers) [the one second is a
// design value]; they spin up at touchdown.
import { SPIN } from './spin.js';
const STOP_S = 1.0, FREE_TAU_S = 40;

/** Per-vertex (axle x, axle y, tyre radius; 0 = not a wheel) in model units, or null. pos: xyz, extra: vec4 (x = zone + role). */
export function findWheels(pos, extra, idx, nv) {
  const P = new Int32Array(nv); for (let i = 0; i < nv; i++) P[i] = i; const f = (i) => { while (P[i] !== i) { P[i] = P[P[i]]; i = P[i]; } return i; };
  const gear = (i) => Math.floor(extra[i * 4] + 0.5) === 3; const at = new Map(); let low = 1e9;
  for (let i = 0; i < nv; i++) if (gear(i)) { const k = Math.round(pos[i * 3] * 2000) + ',' + Math.round(pos[i * 3 + 1] * 2000) + ',' + Math.round(pos[i * 3 + 2] * 2000); const j = at.get(k); if (j === undefined) at.set(k, i); else P[f(i)] = f(j); low = Math.min(low, pos[i * 3 + 1]); }
  for (let t = 0; t + 2 < idx.length; t += 3) { if (!gear(idx[t])) continue; const a = f(idx[t]); P[f(idx[t + 1])] = a; P[f(idx[t + 2])] = f(a); }
  const C = new Map(); for (let i = 0; i < nv; i++) if (gear(i)) { const r = f(i); let c = C.get(r); if (!c) C.set(r, c = { n: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }); c.n++; for (let k = 0; k < 3; k++) { c.b[k] = Math.min(c.b[k], pos[i * 3 + k]); c.b[k + 3] = Math.max(c.b[k + 3], pos[i * 3 + k]); } }
  const W = []; for (const [r, c] of C) { const dx = c.b[3] - c.b[0], dy = c.b[4] - c.b[1], dz = c.b[5] - c.b[2]; if (c.n > 150 && dx > 0.35 && dx < 1.8 && Math.abs(dx - dy) < 0.04 * dx && dz > 0.1 * dx && dz < 0.7 * dx && c.b[1] - low < 0.4) W.push({ r, x: (c.b[0] + c.b[3]) / 2, y: (c.b[1] + c.b[4]) / 2, z0: c.b[2], z1: c.b[5], R: (dx + dy) / 4 }); }
  if (!W.length) return null;
  for (const w of W) for (const q of W) if (q.R > w.R && Math.hypot(q.x - w.x, q.y - w.y) < 0.05 && w.z0 < q.z1 && w.z1 > q.z0) w.R = q.R;     // (a hub turns with its tyre)
  // hubs and axle ends that are parts of their own: round, on the same axle, inside the tyre
  const own = new Map(W.map(w => [w.r, w])); for (const [r, c] of C) { if (own.has(r)) continue; const x = (c.b[0] + c.b[3]) / 2, y = (c.b[1] + c.b[4]) / 2, d = Math.max(c.b[3] - c.b[0], c.b[4] - c.b[1]); const w = W.find(q => Math.hypot(q.x - x, q.y - y) < 0.03 * q.R * 2 && d < 1.7 * q.R && c.b[2] >= q.z0 - 0.15 && c.b[5] <= q.z1 + 0.15); if (w && Math.abs((c.b[3] - c.b[0]) - (c.b[4] - c.b[1])) < 0.05 * d) own.set(r, w); }
  const out = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) if (gear(i)) { const w = own.get(f(i)); if (w) { out[i * 3] = w.x; out[i * 3 + 1] = w.y; out[i * 3 + 2] = w.R; } }
  return { attr: out, wheels: W };
}
/** One engine step: disp.wheelS = metres rolled (forward +), disp.wheelV = its rate. */
export function stepWheels(traffic, dt) {
  if (!(dt > 0)) return;
  for (const tr of traffic.tracks.values()) {
    const d = tr.disp; if (!d.valid || tr.vehicle) continue; const L = tr._wheel || (tr._wheel = { x: d.x, z: d.z }); if (d.wheelS === undefined) { d.wheelS = 0; d.wheelV = 0; }
    const ds = (d.x - L.x) * Math.sin(d.hdg) - (d.z - L.z) * Math.cos(d.hdg); L.x = d.x; L.z = d.z;
    if (d.ground) d.wheelV = Math.abs(ds) < 12 ? ds / dt : 0; else if ((d.gear ?? 1) < 0.995) d.wheelV = Math.abs(d.wheelV) < 1 ? 0 : d.wheelV * Math.max(0, 1 - 3 * dt / STOP_S); else d.wheelV *= Math.exp(-dt / FREE_TAU_S);
    d.wheelS += d.wheelV * dt;
  }
}
// ---------------------------------------------------------------- fans
// The fan with its spinner is one part of the engine (zone 2): round about the engine axis, thin, with vertices down to the
// axis (777), or a spinner with a ring of equal blades (787). It turns with a low-pressure speed that follows what the drawn aircraft does [all levels, times and the order of the
// engine starts are inferred, not recorded: ground idle 22 %, take-off 95 % of 2,355 rpm, the 100 % N1 of the GE90-115B; the
// second engine is started 45 s after the first, both during the push-back]. Counter-clockwise seen from the front
// (GE90 and CFM [obs: photographs]); the GEnx-1B of the 787s turns the other way [obs: EASA IM.E.102, photographs: docs/research/engines_777_787.md],
// so do the Rolls-Royce fans of head.fans.
const RPM = 2355 / 60;
/** Model type -> -1 = clockwise seen from the front (fans that the file does not name itself: head.fans carry their own direction) */
export const FAN_TURN = { b788: -1, b789: -1, b78x: -1 };
/** Per-vertex (axis y, axis z, 1 = port / 2 = starboard, + 2 for a fan that turns anti-clockwise seen from behind; 0 = no fan) in model units, or null.
 *  table: the fans the file itself names (stretch.js fansOf: first, count = its run of corners, row = how many of them are blades, turn): the axis is the
 *  middle of the drawn blades (equal blades all round, so the mean of their corners). */
export function findFans(pos, extra, idx, nv, table) {
  if (table && table.length) {
    const out = new Float32Array(nv * 3), at = []; for (const f of table) { let y = 0, z = 0, x = -1e9, R = 0; const e = f.first + f.row; for (let i = f.first; i < e; i++) { y += pos[i * 3 + 1]; z += pos[i * 3 + 2]; x = Math.max(x, pos[i * 3]); } y /= f.row; z /= f.row;
      for (let i = f.first; i < e; i++) R = Math.max(R, Math.hypot(pos[i * 3 + 1] - y, pos[i * 3 + 2] - z)); const k = (z < 0 ? 1 : 2) + (f.turn < 0 ? 2 : 0); for (let i = f.first; i < f.first + f.count; i++) { out[i * 3] = y; out[i * 3 + 1] = z; out[i * 3 + 2] = k; } at.push({ x, y, z, R }); }
    return { attr: out, fans: at.length, at };
  }
  const P = new Int32Array(nv); for (let i = 0; i < nv; i++) P[i] = i; const f = (i) => { while (P[i] !== i) { P[i] = P[P[i]]; i = P[i]; } return i; }; const eng = (i) => Math.floor(extra[i * 4] + 0.5) === 2; const at = new Map();
  for (let i = 0; i < nv; i++) if (eng(i)) { const k = Math.round(pos[i * 3] * 2000) + ',' + Math.round(pos[i * 3 + 1] * 2000) + ',' + Math.round(pos[i * 3 + 2] * 2000); const j = at.get(k); if (j === undefined) at.set(k, i); else P[f(i)] = f(j); }
  for (let t = 0; t + 2 < idx.length; t += 3) { if (!eng(idx[t])) continue; const a = f(idx[t]); P[f(idx[t + 1])] = a; P[f(idx[t + 2])] = f(a); }
  const C = new Map(); for (let i = 0; i < nv; i++) if (eng(i)) { const r = f(i); let c = C.get(r); if (!c) C.set(r, c = { n: 0, i: [], b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }); c.n++; c.i.push(i); for (let k = 0; k < 3; k++) { c.b[k] = Math.min(c.b[k], pos[i * 3 + k]); c.b[k + 3] = Math.max(c.b[k + 3], pos[i * 3 + k]); } }
  const out = new Float32Array(nv * 3), at_ = []; for (const c of C.values()) { const dx = c.b[3] - c.b[0], dy = c.b[4] - c.b[1], dz = c.b[5] - c.b[2]; if (c.n < 150 || dy < 1 || dy > 4 || Math.abs(dy - dz) > 0.04 * dy || dx > 0.3 * dy) continue; const cy = (c.b[1] + c.b[4]) / 2, cz = (c.b[2] + c.b[5]) / 2; let r0 = 1e9; for (const i of c.i) r0 = Math.min(r0, Math.hypot(pos[i * 3 + 1] - cy, pos[i * 3 + 2] - cz)); if (r0 > 0.08 * dy) continue; at_.push({ x: c.b[3], y: cy, z: cz, R: dy / 2 }); for (const i of c.i) { out[i * 3] = cy; out[i * 3 + 1] = cz; out[i * 3 + 2] = cz < 0 ? 1 : 2; } }
  // ... or a spinner with separate blades about it (the 787 model): 12 or more equal parts in the same slab, off the axis
  if (!at_.length) { const G = new Map(); for (const c of C.values()) { if (c.n < 40) continue; const k = [c.n, Math.round(c.b[0] * 25), Math.round(c.b[3] * 25), Math.sign(c.b[2] + c.b[5])].join(','); if (!G.has(k)) G.set(k, []); G.get(k).push(c); }
    for (const q of G.values()) { if (q.length < 12) continue; const b = [1, 2].map(k => [Math.min(...q.map(c => c.b[k])), Math.max(...q.map(c => c.b[k + 3]))]), cy = (b[0][0] + b[0][1]) / 2, cz = (b[1][0] + b[1][1]) / 2, R = (b[0][1] - b[0][0]) / 2; if (R < 0.5 || R > 2 || Math.abs(b[1][1] - b[1][0] - 2 * R) > 0.12 * R) continue; const x0 = q[0].b[0], x1 = q[0].b[3];
      const hub = [...C.values()].filter(c => { const y = (c.b[1] + c.b[4]) / 2, z = (c.b[2] + c.b[5]) / 2, d = c.b[4] - c.b[1]; return Math.hypot(y - cy, z - cz) < 0.05 * R && Math.abs(d - (c.b[5] - c.b[2])) < 0.06 * d && d < R && d > 0.2 * R && c.b[0] < x1 && c.b[3] > x1; }); if (!hub.length) continue;
      at_.push({ x: x1, y: cy, z: cz, R }); for (const c of [...q, ...hub]) for (const i of c.i) { out[i * 3] = cy; out[i * 3 + 1] = cz; out[i * 3 + 2] = cz < 0 ? 1 : 2; } } }
  return at_.length ? { attr: out, fans: at_.length, at: at_ } : null;
}
/** One engine step: disp.fanP / disp.fanS = revolutions of the port / starboard fan. */
export function stepFans(traffic, dt) {
  if (!(dt > 0)) return;
  for (const tr of traffic.tracks.values()) {
    const d = tr.disp; if (!d.valid || tr.vehicle) continue; const F = tr._fan || (tr._fan = { n: [0, 0], on: null, t: 0, v: d.gs, a: 0, still: 0, was: null }); F.t += dt; F.a += ((d.gs - F.v) / dt - F.a) * Math.min(1, dt / 0.8); F.v = d.gs; if (d.fanP === undefined) { d.fanP = 0; d.fanS = 0; }
    const ph = tr.phase; if (F.on === null) { F.on = d.ground && d.gs < 0.5 ? 0 : 1; if (F.on) F.n = [0.22, 0.22]; }                          // first seen standing: off; moving: running
    if (F.on === 0 && ph === 'pushback' && d.gs > 0.2) { F.on = 1; F.t0 = F.t; } if (F.on === 0 && d.gs > 3) { F.on = 1; F.t0 = F.t - 200; }
    F.still = d.ground && d.gs < 0.2 && F.was ? F.still + dt : 0; if (!d.ground) F.was = true; if (F.on === 1 && F.was && F.still > 60) { F.on = 0; F.t0 = null; F.was = false; }   // parked after a landing
    let p = 0.22; if (!d.ground) p = d.vs > 1.5 || (d.gear ?? 0) < 0.5 && d.vs > -1 ? 0.92 : 0.5; else if (F.was && d.gs > 30) p = 0.6; else if (!F.was && F.a > 0.7 && d.gs > 4) p = 0.95; else if (F.a > 0.12) p = 0.32;
    for (const s of [0, 1]) { const run = F.on === 1 && (F.t0 == null || F.t - F.t0 > (s ? 15 : 60)); const go = run ? p : 0; const tau = !run ? 9 : F.n[s] < 0.2 ? 14 : go > F.n[s] ? 1.8 : 3; F.n[s] += (go - F.n[s]) * (1 - Math.exp(-dt / tau)); if (!run && F.n[s] < 0.002) F.n[s] = 0; }
    const way = RPM * (FAN_TURN[tr.model?.t] || 1); d.fanP += F.n[0] * way * dt; d.fanS += F.n[1] * way * dt; d.n1P = F.n[0]; d.n1S = F.n[1];
  }
}
/** Wrap the engine's update and hand the renderer the finders (the renderer itself is made later). */
export function installWheelSpin(traffic, { wheels = true, fans = false } = {}) {
  const up = traffic.update.bind(traffic); traffic.update = (now, dt) => { const r = up(now, dt); if (wheels) stepWheels(traffic, dt); if (fans) stepFans(traffic, dt); return r; };
  if (wheels) SPIN.wheels = findWheels; if (fans) SPIN.fans = findFans;
}
