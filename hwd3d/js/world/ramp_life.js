// The life of the ramps (phase 4, builder W4; docs/phase4_design.md section 8): tie-down rings, ropes and chocks at parked aircraft, cones at parked jets, a tug with its
// bar at an aircraft that is being repositioned, standing fuel trucks, carts, extinguishers, bins. Shapes: js/world/ramp_models.js. Places: data/ramp/ramp.js.
// Form of a module of the world (3.3), called by js/live/world.js:
//   build(ctx) -> { items(camPos), frame(t, live), inventory, stats }   solids() -> [{ id, kind, ring, h, src }], also in Node (no DOM and no WebGL when it runs)
//
// What follows the traffic (it reads the traffic and never writes into it):
//   ropes   an aircraft on a place with rings (parking[].anchors) that has stood there for STOOD_S: two wings and the tail, slack, from the ring to the underside of its
//           wing and hull (data/ramp/attach.js for the models of the library, the stand-in's own shape for the others). Light aeroplanes only, no helicopter, no jet.
//   chocks  one pair at the nose wheel (tail-wheel types: at the port main wheel) of every parked aeroplane that has stood for STOOD_S
//   cones   under the wing tips and before the nose of a parked jet
//   The parked aircraft of the photograph (js/live/parked.js) get all three as well, from the start; there ropes and chocks of one aircraft are one mesh, seen as far as ropes are.
//   They go LEAVE_S before the recorded track moves again, so nothing is tied to a body that rolls.
//   tug     while the label of an aircraft says "Being repositioned": a small tug pulls its nose wheel round by a bar, stays away where it would stand off the pavement,
//           in a building or in another aircraft
// All of it is inferred [inf]: no source records ropes, chocks or tugs. The places of the rings and of the fuel trucks are observed.
import { Mesh } from '../gl.js';
import { Geo } from '../geom.js';
import { m4 } from '../math.js';
import { RAMP } from '../../data/ramp/ramp.js';
import { ATTACH } from '../../data/ramp/attach.js';
import { placeholderGeo } from '../aircraft/placeholder.js';
import { fleetKey, withModelFrame } from '../aircraft/models.js';
import { inside, bodyOf } from '../live/ground.js';
import { MODELS, LITE_MODELS, SIZE, chock, ring, ropeInto, towBar, useText } from './ramp_models.js';
import { text } from './glyphs.js';

useText((str, h) => { const t = text(str, h), tris = []; for (let i = 0; i < t.idx.length; i += 3) tris.push([0, 1, 2].map(k => [t.pos[2 * t.idx[i + k]], t.pos[2 * t.idx[i + k] + 1]])); return { w: t.width, tris }; });   // the letters on the trucks
const D2R = Math.PI / 180, hv = (h) => [Math.sin(h * D2R), -Math.cos(h * D2R)];
const STOOD_S = 60, LEAVE_S = 90;            // s [inf]; an aircraft that has to be turned before it leaves turns for up to 36 s (5 degrees a second), the ropes are off before that
export const SEE = { rope: [70, 105], kit: 240, ring: [90, 130], small: 520, full: 110, truck: 2600 };   // m from the camera: fade from .. to; full = the shape with every rod
const ROPE_MAX = 5.2, BAR_L = 2.3, HITCH = 1.40;     // m: longest rope; the bar; the tug's pin behind its middle
const FADE_S = 0.7, FADE = (x, [a, b]) => Math.min(1, Math.max(0, (b - x) / (b - a)));

const boxRing = (x, z, h, L, W) => { const f = hv(h), r = [-f[1], f[0]]; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * L / 2 * f[0] + b * W / 2 * r[0], z + a * L / 2 * f[1] + b * W / 2 * r[1]]); };
/** The bodies that stand still: the traffic engine keeps clear of them. Low things that give way (cones, bins, boxes on posts) are none. */
export function solids() {
  return [...RAMP.trucks, ...RAMP.things].filter(t => !/^(cone|bin|ext_box)$/.test(t.kind)).map(t => ({ id: 'ramp:' + t.id, kind: t.kind, ring: boxRing(t.x, t.z, t.hdg, SIZE[t.kind][0], SIZE[t.kind][1]), h: SIZE[t.kind][2], src: t.src }));
}

// ---------------------------------------------------------------- where a rope and a chock touch an aircraft
// the lowest surface over the point (a, s) of a triangle mesh: a vertical ray from the ground
function under(d, a, s) {
  let best = null; const P = d.pos, I = d.idx;
  for (let k = 0; k < I.length; k += 3) { const A = I[k] * 3, B = I[k + 1] * 3, C = I[k + 2] * 3, x0 = P[A], z0 = P[A + 2], x1 = P[B], z1 = P[B + 2], x2 = P[C], z2 = P[C + 2];
    if (Math.min(x0, x1, x2) > a || Math.max(x0, x1, x2) < a || Math.min(z0, z1, z2) > s || Math.max(z0, z1, z2) < s) continue; const q = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(q) < 1e-12) continue;
    const u = ((z1 - z2) * (a - x2) + (x2 - x1) * (s - z2)) / q, v = ((z2 - z0) * (a - x2) + (x0 - x2) * (s - z2)) / q; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
    const y = u * P[A + 1] + v * P[B + 1] + (1 - u - v) * P[C + 1]; if (best == null || y < best) best = y; }
  return best;
}
const HOLD = new Map();
/** { wing: { a, s, y }, tail: { a, y }, wheel: { a, s, r, w } } of an aircraft (dims record of js/aircraft/models.js modelDims), metres from the main wheels; null for a helicopter */
export function holdPoints(T) {
  if (!T || T.cls === 'heli' || !T.wing) return null; if (HOLD.has(T)) return HOLD.get(T);
  const k = ATTACH[T.type] ? T.type : fleetKey(T.type), m = k && ATTACH[k]; let out;
  if (m && !m.heli) { const w = m.wheels[0]; out = { wing: m.wing, tail: m.tail || null, wheel: { a: w.a, s: w.s, r: w.r, w: w.w }, src: 'model ' + k }; }
  else {   // a stand-in: the same rays into its own shape (js/aircraft/placeholder.js)
    const g = placeholderGeo(T).body, W = T.wing, hs = W.span / 2, s = W.pos === 'high' ? Math.min(2.75, 0.52 * hs) : Math.min(3.4, 0.52 * hs), sw = Math.tan((W.sweep || 0) * D2R), c = W.rootC + (W.tipC - W.rootC) * s / hs, a = T.xMain - W.rootLE - s * sw - 0.30 * c, y = under(g, a, s);
    let tail = null; const end = T.xMain - T.L; for (let q = end + 0.05; q < end + 0.3 * T.L && !tail; q += 0.05) { const h = under(g, q, 0), h2 = under(g, q, 0.05); if (h != null && h2 != null && h < 0.62 * T.H && Math.abs(h - h2) < 0.08) { const yT = under(g, q + 0.12, 0); tail = { a: q + 0.12, y: yT ?? h }; } }
    const wr = Math.max(0.2, Math.min(0.55, 0.12 + 0.0125 * T.L)), tw = T.gearKind === 'tail';   // (the wheels of the stand-in, placeholder.js)
    out = { wing: y == null ? null : { a, s, y }, tail, wheel: tw ? { a: 0, s: -T.track / 2, r: wr, w: wr * 0.5 } : { a: T.xMain - T.xNose, s: 0, r: wr * 0.8, w: wr * 0.4 }, src: 'stand-in' };
  }
  HOLD.set(T, out); return out;
}
const TIED = new Set(['single_hw', 'single_lw', 'twin', 'ultralight', 'glider']);
/** may a rope hold it: light aeroplanes, single turboprops of at most 5.7 t */
export const tied = (T) => !!T && (TIED.has(T.cls) || (T.cls === 'turboprop' && T.sub !== 'twin' && (T.mtow_kg || 9e9) <= 5700));
/** The ropes of one parked aircraft: [{ A: [x, y, z] ring, B: [x, y, z] body, part }], world. P = { x, y, z, hdg, pitch, roll, dy } its main wheels and how the body stands on
 *  the slope (js/world/site.js tiltOn, as js/live/aircraft.js draws it: 1 degree lifts the tail of a light aeroplane by 8 cm); A = parking[].anchors */
export function ropesOf(T, P, A, groundY) {
  const H = holdPoints(T); if (!H || !A || !tied(T)) return []; const f = hv(P.hdg), r = [-f[1], f[0]], out = [], cp = Math.cos(P.pitch || 0), sp = Math.sin(P.pitch || 0), cr = Math.cos(P.roll || 0), sr = Math.sin(P.roll || 0), len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const W = (a, s0, y0) => { const y = y0 * cr - s0 * sr, s = y0 * sr + s0 * cr, b = a * cp - y * sp; return [P.x + b * f[0] + s * r[0], P.y + (P.dy || 0) + a * sp + y * cp, P.z + b * f[1] + s * r[1]]; };   // body -> world, the turns of its basis()
  const add = (q, B, part) => { const G = [q[0], groundY(q[0], q[1]) + 0.012, q[1]]; if (len(G, B) <= ROPE_MAX && B[1] > G[1] + 0.12) out.push({ A: G, B, part }); };
  if (H.wing && A.wing) for (const q of A.wing) { const s = Math.sign((q[0] - P.x) * r[0] + (q[1] - P.z) * r[1]) || 1; add(q, W(H.wing.a, s * H.wing.s, H.wing.y - (H.wing.eye ? 0 : 0.012)), s < 0 ? 'port wing' : 'starboard wing'); }
  if (H.tail && A.tail && (A.tail[0] - P.x) * f[0] + (A.tail[1] - P.z) * f[1] < 0) add(A.tail, W(H.tail.a, 0, H.tail.y - (H.tail.eye ? 0 : 0.012)), 'tail');
  return out;
}
/** distance of a chock's middle from the wheel's middle: its slope touches the tyre */
export const chockAt = (r, h) => Math.sqrt(Math.max(0, r * r - (r - h) * (r - h))) + 0.012;

// ---------------------------------------------------------------- the tug
/** where the tug stands: P the aircraft's pose, w = +1 its nose goes to starboard, -1 to port; push = from the other side. -> { x, z, hdg, nose: [x, z] } */
export function tugPose(T, P, w, push = false) {
  const f = hv(P.hdg), r = [-f[1], f[0]], a = T.xMain - T.xNose, N = [P.x + a * f[0], P.z + a * f[1]], g = 65 * D2R, u = [f[0] * Math.cos(g) + r[0] * w * Math.sin(g), f[1] * Math.cos(g) + r[1] * w * Math.sin(g)], k = push ? -1 : 1, v = push ? [f[0] * Math.cos(g) - r[0] * w * Math.sin(g), f[1] * Math.cos(g) - r[1] * w * Math.sin(g)] : u;
  const L = BAR_L + HITCH; return { x: N[0] + v[0] * L, z: N[1] + v[1] * L, hdg: ((Math.atan2(v[0], -v[1]) / D2R) % 360 + 360) % 360, nose: N, push: k < 0 };
}

/** may the tug stand there: on pavement, off the runway, in no building and in no other aircraft. others = [{ T, x, z, hdg }] */
export function tugFree(site, q, others) {
  const S = boxRing(q.x, q.z, q.hdg, SIZE.tug[0] + 0.4, SIZE.tug[1] + 0.4); S.push([q.x, q.z], [(q.x + q.nose[0]) / 2, (q.z + q.nose[1]) / 2]);
  if (!S.every(p => site.paved(p[0], p[1]) && !site.building(p[0], p[1])) || (site.runwayAt && site.runwayAt(q.x, q.z))) return false;
  for (const o of others) if (Math.hypot(o.x - q.x, o.z - q.z) < 40) { const B = bodyOf(o.T, o.x, o.z, o.hdg); if (S.some(p => inside(B, p, 0.6))) return false; }
  return true;
}

export function build(ctx) {
  const { site, airport } = ctx, gy = site.groundY, up = site.normal || (() => [0, 1, 0]), ident = { uEmissiveBoost: 1 }, meshes = new Map(); let tris = 0;
  const mesh = (k, make) => { if (!meshes.has(k)) { const d = make().data(); d.tris = d.idx.length / 3; const m = new Mesh(d); m.tris = d.tris; meshes.set(k, m); } return meshes.get(k); };
  // a thing on the ground, tilted with it
  const place = (x, z, h, lift = 0) => { const y = gy(x, z) + lift, f = hv(h), n = up(x, z), d = f[0] * n[0] + f[1] * n[2]; return m4.basis([f[0], -d / n[1], f[1]], n, [x, y, z]); };
  const itemOf = (m, model, x, y, z, R, o = {}) => ({ mesh: m, prog: 'obj', model, bbox: [x - R, y - 0.5, z - R, x + R, y + (o.H || 2.5), z + R], castShadow: true, shadowMaxCascade: 2, groundRef: y, uniforms: ident, alpha: 1, ...o.it });
  // ---- trucks and small things
  const still = [...RAMP.trucks, ...RAMP.things].map(t => { const y = gy(t.x, t.z), big = /^fuel/.test(t.kind), M = place(t.x, t.z, t.hdg), R = SIZE[t.kind][0] / 2 + 0.5, H = SIZE[t.kind][2] + 0.3; return { t, big, near: itemOf(mesh(t.kind, MODELS[t.kind]), M, t.x, y, t.z, R, { H }), far: itemOf(mesh(t.kind + '/lite', LITE_MODELS[t.kind]), M, t.x, y, t.z, R, { H }) }; });
  // ---- rings at the measured anchors, one batch a row
  const rows = new Map(); let nRing = 0;
  for (const p of airport.parking || []) if (p.anchors) { const k = p.tee ? p.tee.row : p.zone.replace(/ \d+$/, ''), L = rows.get(k) || rows.set(k, []).get(k); for (const q of [...p.anchors.wing, p.anchors.tail]) if (q) { L.push([q[0], q[1], p.heading]); nRing++; } }
  const rings = [...rows].map(([k, L]) => { const buf = new Float32Array(L.length * 16), bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; L.forEach(([x, z, h], i) => { const M = place(x, z, h + 90, 0.003); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) buf[i * 16 + r * 4 + c] = M[c * 4 + r]; bb[0] = Math.min(bb[0], x - 1); bb[1] = Math.min(bb[1], M[13] - 0.2); bb[2] = Math.min(bb[2], z - 1); bb[3] = Math.max(bb[3], x + 1); bb[4] = Math.max(bb[4], M[13] + 0.3); bb[5] = Math.max(bb[5], z + 1); });
    const d = ring().data(), m = new Mesh(d); m.setInstances(buf, L.length); m.tris = d.idx.length / 3 * L.length; return { mesh: m, prog: 'objI', bbox: bb, castShadow: false, uniforms: ident, alpha: 1, polyOffset: [-1, -2] }; });
  const chockMesh = (h) => mesh('chock' + h, () => chock(0.24, h)), coneMesh = () => mesh('cone', MODELS.cone);

  // ---- what stands at an aircraft: ropes, chocks, cones
  const kits = new Map(), tugs = new Map(), moved = new Map(), asked = new Map(); let last = null, out = [];   // moved: when a body with ropes was last turned or shifted
  const still60 = (tr, tD) => {   // it stands at a parking place, has stood for a minute, and its track does not move within LEAVE_S
    const p = tr.park, D = tr.disp; if (!p || p.inside || tr.vehicle || !D.ground || (D.gs || 0) > 0.05 || !(p.t0 == null || tD - p.t0 >= STOOD_S * 1000)) return false;
    if (tr.phase && !/^(parked|no_signal)$/.test(tr.phase)) return false; if (tr.phaseInfo && tr.phaseInfo.label === 'Being repositioned') return false; if (moved.has(tr.key) && tD - moved.get(tr.key) < STOOD_S * 1000 && tD >= moved.get(tr.key)) return false; const F = tr.fx || [];
    for (let i = F.length - 1; i >= 0 && F[i].t > tD; i--) if (F[i].t < tD + LEAVE_S * 1000 && ((F[i].gsm || 0) > 1 || !F[i].ground)) return false;
    return true;
  };
  // where nobody would put chocks: a run-up place, a taxi line [inf]. An aircraft that stands off the known places only gets them elsewhere
  const lines = [...(airport.taxiways || []), ...(airport.taxilanes || [])].filter(w => w.status === 'open').map(w => w.pts), segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - u * dx, z - a[1] - u * dz); };
  const quiet = (x, z) => { const A = site.apronAt && site.apronAt(x, z); if (A && /run-?up/i.test(A.name || '')) return false; for (const P of lines) for (let i = 1; i < P.length; i++) if (segD(x, z, P[i - 1], P[i]) < 6) return false; return true; };
  const makeKit = (tr, spot, T, one = false) => {
    if (!spot) { const x = tr.disp.x, z = tr.disp.z; let q = asked.get(tr.key); if (!q || Math.hypot(q.x - x, q.z - z) > 0.5) asked.set(tr.key, q = { x, z, ok: quiet(x, z) }); if (!q.ok) return null; }
    const D = tr.disp, G = site.tilt ? site.tilt(D.x, D.z, D.hdg, withModelFrame(T)) : { pitch: 0, roll: 0, dy: 0 }, P = { x: D.x, y: D.y, z: D.z, hdg: D.hdg, pitch: (D.pitch || 0) + G.pitch, roll: (D.roll || 0) + G.roll, dy: G.dy }, H = holdPoints(T); if (!H) return null; const K = { P, alpha: 0, ropes: null, solid: [] }, f = hv(P.hdg), r = [-f[1], f[0]];
    const L = spot && spot.anchors ? ropesOf(T, P, spot.anchors, gy) : [], w = H.wheel, h = w.r < 0.25 ? 0.09 : 0.12, dc = chockAt(w.r, h), C2 = [1, -1].map(s => { const a = w.a + s * dc, x = P.x + a * f[0] + w.s * r[0], z = P.z + a * f[1] + w.s * r[1]; return { x, z, M: place(x, z, s > 0 ? P.hdg + 180 : P.hdg) }; });
    if (L.length || one) { const g = new Geo(), o = (p) => [p[0] - P.x, p[1] - P.y, p[2] - P.z]; if (one) for (const c of C2) g.merge(chock(0.24, h), m4.mul(m4.translate(-P.x, -P.y, -P.z), c.M)); L.forEach((q, i) => ropeInto(g, o(q.A), o(q.B), 0.06 + 0.05 * ((i * 7 + Math.round(Math.abs(P.x))) % 3), 0.0075, 0.35 + 0.1 * (i % 2))); const d = g.data(), m = new Mesh(d); m.tris = d.idx.length / 3; K.ropes = itemOf(m, m4.translate(P.x, P.y, P.z), P.x, P.y, P.z, 8, { it: { shadowMaxCascade: 1 } }); }
    if (!one) for (const c of C2) K.solid.push(itemOf(chockMesh(h), c.M, c.x, gy(c.x, c.z), c.z, 0.4, { H: 0.4, it: { shadowMaxCascade: 1 } }));
    if (T.cls === 'jet' || (T.cls === 'turboprop' && T.sub === 'twin')) { const W = T.wing, tip = T.xMain - W.rootLE - W.span / 2 * Math.tan((W.sweep || 0) * D2R) - W.tipC * 0.5; for (const [a, s] of [[tip, W.span / 2 - 0.3], [tip, 0.3 - W.span / 2], [T.xMain + 0.7, 0]]) { const x = P.x + a * f[0] + s * r[0], z = P.z + a * f[1] + s * r[1]; if (!site.building(x, z)) K.solid.push(itemOf(coneMesh(), place(x, z, P.hdg + 17 * a), x, gy(x, z), z, 0.5, { H: 1 })); } }
    return K;
  };
  function frame(t, { traffic, parking, parked, cam }) {
    const dt = last == null ? 0 : Math.min(0.2, Math.max(0, t - last)); last = t; out = []; const C = cam || [0, 50, 0], dist = (x, z, y = 0) => Math.hypot(x - C[0], z - C[2], (y || C[1]) - C[1]);
    for (const s of still) { const d = dist(s.t.x, s.t.z, s.near.bbox[1]); if (d < (s.big ? SEE.truck : SEE.small)) out.push(d < SEE.full * (s.big ? 1.6 : 0.7) ? s.near : s.far); }
    for (const it of rings) { const b = it.bbox, d = Math.hypot(Math.max(b[0] - C[0], 0, C[0] - b[3]), Math.max(b[1] - C[1], 0, C[1] - b[4]), Math.max(b[2] - C[2], 0, C[2] - b[5])); it.alpha = FADE(d, SEE.ring); if (it.alpha > 0.02) out.push(it); }
    if (traffic && traffic.tracks) {
      const tD = traffic.displayTime ? traffic.displayTime(traffic._lastNow ?? Date.now()) : 0, on = [], seen = new Set(); let made = 0;
      for (const tr of traffic.tracks.values()) if (tr.dims && tr.disp && tr.disp.valid && tr.disp.ground && tr.inView && !tr.hidden && tr.disp.alpha > 0.02) on.push(tr);
      for (const tr of on) {
        const D = tr.disp, d = dist(D.x, D.z, D.y), T = tr.dims; if (d > SEE.kit * 1.2 || T.cls === 'heli') continue; let K = kits.get(tr.key); const ok = still60(tr, tD);
        if (K && (Math.hypot(K.P.x - D.x, K.P.z - D.z) > 0.03 || Math.abs(K.P.y - D.y) > 0.03 || Math.abs(((K.P.hdg - D.hdg) % 360 + 540) % 360 - 180) > 0.4)) { drop(tr.key); K = null; moved.set(tr.key, tD); }   // it was moved: nothing may stay tied to it
        if (!K && still60(tr, tD) && made < 2) { K = makeKit(tr, parking && parking.spotOf ? parking.spotOf(tr.key) : null, T); if (K) { K.alpha = dt === 0 || !kits.started ? 1 : 0; kits.set(tr.key, K); made++; } }
        if (!K) continue; seen.add(tr.key); K.alpha = ok ? Math.min(1, K.alpha + dt / FADE_S) : K.alpha - dt / FADE_S; if (K.alpha <= 0) { drop(tr.key); continue; }
        const a = K.alpha * D.alpha; if (K.ropes) { K.ropes.alpha = a * FADE(d, SEE.rope); if (K.ropes.alpha > 0.02) out.push(K.ropes); } if (d < SEE.kit) for (const it of K.solid) { it.alpha = a; out.push(it); }
      }
      if (parked) for (const p of parked.list) { const d = dist(p.x, p.z, p.y); if (kits.has(p.key)) seen.add(p.key); if (d > SEE.rope[1] * 1.2 || p.T.cls === 'heli') continue; let K = kits.get(p.key); if (!K && !p.gone && (made < 4 || parked.eager)) { K = makeKit(p.track, p.spot, p.T, true); if (K) { K.alpha = 1; kits.set(p.key, K); made++; } } if (!K) continue; seen.add(p.key);
        const a = p.gone ? 0 : p.alpha; if (K.ropes) { K.ropes.alpha = a * FADE(d, SEE.rope); if (K.ropes.alpha > 0.02) out.push(K.ropes); } for (const it of K.solid) { it.alpha = a; out.push(it); } }   // (they never move: made before they are near enough to be seen, and kept; eager: a film or a still, which cannot wait a few frames)
      for (const k of [...kits.keys()]) if (!seen.has(k)) drop(k); if (on.length) kits.started = made === 0 || kits.started;
      // ---- tugs
      const rest = (tr) => on.filter(o => o !== tr).map(o => ({ T: o.dims, x: o.disp.x, z: o.disp.z, hdg: o.disp.hdg }));
      for (const tr of on) {
        const D = tr.disp, T = tr.dims, S0 = tugs.get(tr.key), lab = tr.phaseInfo && tr.phaseInfo.label === 'Being repositioned' && T.cls !== 'heli' && T.gearKind !== 'tail' && T.xNose != null; if (!lab && !S0) continue;
        const S = S0 || { alpha: 0, hdg: D.hdg, w: 0, turned: 0, age: 0 }; if (!S0) tugs.set(tr.key, S); const dh = ((D.hdg - S.hdg) % 360 + 540) % 360 - 180; S.hdg = D.hdg; S.turned = S.turned * 0.9 + dh; S.age += dt; if (Math.abs(S.turned) > 0.05 && S.alpha < 0.05) S.w = Math.sign(S.turned); else if (!S.w && S.age > 0.5) S.w = 1;   // (a frozen picture does not turn)
       
        let q = null; if (lab && S.w) { const P = { x: D.x, z: D.z, hdg: D.hdg }; if (S.push == null || S.alpha < 0.05) S.push = [false, true].find(b => tugFree(site, tugPose(T, P, S.w, b), rest(tr))); if (S.push != null) { q = tugPose(T, P, S.w, S.push); if (!tugFree(site, q, rest(tr))) q = null; } }
        if (q) S.q = q; S.alpha = q ? Math.min(1, S.alpha + dt / FADE_S) : S.alpha - dt / FADE_S; if (S.alpha <= 0) { if (!lab) tugs.delete(tr.key); else S.alpha = 0; S.push = null; continue; }
        const Q = S.q, y = gy(Q.x, Q.z), fT = hv(Q.hdg), pin = [Q.x - fT[0] * HITCH, Q.z - fT[1] * HITCH], M = place(Q.x, Q.z, Q.hdg), yp = gy(pin[0], pin[1]), yn = gy(Q.nose[0], Q.nose[1]), Lb = Math.hypot(pin[0] - Q.nose[0], pin[1] - Q.nose[1]) || 1, wr = (holdPoints(T).wheel || {}).r || 0.17, Mb = m4.basis([(Q.nose[0] - pin[0]) / Lb, (yn - yp) / Lb, (Q.nose[1] - pin[1]) / Lb], [0, 1, 0], [pin[0], yp, pin[1]]);
        if (!S.tug) { S.tug = itemOf(mesh('tug', MODELS.tug), M, Q.x, y, Q.z, 2.2, {}); S.bar = itemOf(mesh('bar' + wr.toFixed(2), () => towBar(BAR_L, wr)), Mb, pin[0], yp, pin[1], 3, { H: 1 }); }
        for (const [it, m, x, yy, z] of [[S.tug, M, Q.x, y, Q.z], [S.bar, Mb, pin[0], yp, pin[1]]]) { it.prevModel = it.drawn ? it.model : m; it.model = m; it.drawn = true; it.alpha = S.alpha * D.alpha; it.groundRef = yy; const R = 3; it.bbox = [x - R, yy - 0.5, z - R, x + R, yy + 2, z + R]; }
        if (dist(Q.x, Q.z, y) < SEE.small) out.push(S.tug, S.bar);
      }
      const keys = new Set(on.map(tr => tr.key)); for (const k of [...tugs.keys()]) if (!keys.has(k)) tugs.delete(k);
    }
    tris = out.reduce((n, it) => n + (it.mesh.tris || 0), 0);
  }
  function drop(k) { const K = kits.get(k); if (K && K.ropes) K.ropes.mesh.dispose(); kits.delete(k); }

  const n = (k) => RAMP.things.filter(t => t.kind === k).length, obs = (k) => RAMP.trucks.filter(t => t.kind === k).length, inv = (element, k, note) => ({ element, count: n(k) + obs(k), obs: obs(k), inf: n(k), src: obs(k) ? 'mixed' : 'inf', note });
  const inventory = [
    { element: 'tie-down rings', count: nRing, obs: nRing, inf: 0, src: 'obs', note: 'places seen on the laser picture; that the spots are rings [inf]' },
    { element: 'fuel trucks', count: RAMP.trucks.filter(t => /^fuel/.test(t.kind)).length, obs: RAMP.trucks.filter(t => /^fuel/.test(t.kind)).length, inf: 0, src: 'obs', note: 'places from photographs of two years, look [inf]; they do not drive' },
    inv('ground power units', 'gpu', 'two stand where the photographs show things of that size'), inv('wheeled extinguishers', 'ext_cart', 'one stands where the photographs show a red thing'), inv('tugs that stand', 'tug', 'usual at such hangars, none seen'), inv('golf carts', 'golf_cart', 'usual, none seen'),
    inv('cones', 'cone', 'corners of the fuel pads; and at parked jets'), inv('extinguisher boxes', 'ext_box', 'one a hangar row'), inv('bins', 'bin', 'one a hangar row, after a photograph of 2008'),
    { element: 'ropes, chocks, cones at a jet', count: null, obs: 0, inf: null, src: 'inf', note: 'only at an aircraft that has stood for a minute' }, { element: 'tug with a tow bar', count: null, obs: 0, inf: null, src: 'inf', note: 'only while the label says "Being repositioned"' },
  ];
  return { items: () => out, frame, inventory, stats: { get tris() { return tris; }, get items() { return out.length; }, get kits() { return kits.size; }, get tugs() { return tugs.size; }, rings: nRing }, qa: { kits, tugs } };
}
export const ABOUT = [
  { what: 'Tie-down rings', src: 'mixed', text: 'Their places are measured on the laser survey of 2019. That the bright spots are the rings is assumed.' },
  { what: 'Ropes, chocks and cones', src: 'inf', text: 'Drawn at aircraft that have stood for a minute, and gone before they move. No source records them.' },
  { what: 'Fuel trucks', src: 'mixed', text: 'They stand where the photographs of 2022 and 2024 show vehicles at the three fuel places. Their look is assumed. They do not drive, because no source records their movements.' },
  { what: 'Tug and tow bar', src: 'inf', text: 'Shown while an aircraft is being repositioned. What really moved it is not recorded.' },
  { what: 'Carts, extinguishers, bins', src: 'inf', text: 'A few, where nothing passes. Usual at such an airport, not seen one by one.' },
];
