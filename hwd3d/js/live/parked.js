// The parked aircraft that come from the aerial photograph of 2024 (docs/PLAN.md OD20; docs/phase4_airport.md). An aircraft that sends nothing is not in the data of the feed, so the ramps would be nearly
// empty; the photograph (USDA NAIP, public domain) shows where aircraft stood. That one stood on a place, and which way it looked, is read on the photograph; that one stands there now, its type and its paint are
// inferred. They are no traffic: the engine (js/live/traffic.js) does not know them, they are in no list, no count and no label, and they carry no identity. Places and types: data/ramp/parked.js.
//
//   new ParkedPlanes({ site, parking, scene, R, out, recorded })
//        out: ids of the places left empty from the start (tools/ramp/clear_parked.mjs writes them into a recording: every place that an aircraft of the hour uses or comes near); recorded: such a list is there
//   .frame(dt, { traffic, now, cam })   once a frame after the engine: takes away what a real aircraft comes near (guard below), and picks what draws the others
//   .settle()          everything as it is to be drawn, at once and with every model it needs loaded: films and pictures (a promise)
//   .pick(x, y, C, W, H, r) -> plane | null       .text(plane) -> the words of the card (js/live/ui.js renderParked)       .count       .list       .bodies()
//   parkedDims(type, high), poseOf(site, parking, row), gapOf(A, B), outlineOf(T, x, z, hdg)   also for tools/ramp
//
// REAL AIRCRAFT GO FIRST. In a recording the whole hour is known: what would be in the way is never drawn. Live, a plane goes as soon as the engine knows, from reports it has not shown yet, that an aircraft
// will use the place or come within CLEAR m, and it does not come back. The same watch runs in a recording, but only for a real contact (it should never have to act: .late counts).
//
// DRAWING. Near enough to tell (NEED m a pixel) the planes of a type are drawn by the aircraft library (js/aircraft/fleet.js: one batch a type, four levels of detail, painted by the shader), from there on for
// good, or as soon as the model is in memory anyway because an aircraft of the feed has the type. Kinds that the library lacks are stand-ins (js/aircraft/placeholder.js), all of a type in one draw. From farther
// away every plane is a plain shape of its size in the main colour of its paint (farShape, some 130 triangles), again one draw a type: the page asks for no file that the view does not need. Engines off, no
// lights, controls at rest. Ropes and chocks: js/world/ramp_life.js.
import { Mesh } from '../gl.js';
import { Geo } from '../geom.js';
import { m4 } from '../math.js';
import { PARKED } from '../../data/ramp/parked.js';
import { modelDims, fleetKey, fleetEntry, loadModel, loadedModel } from '../aircraft/models.js';
import { FleetAircraft } from '../aircraft/fleet.js';
import { pickLivery, habits } from '../aircraft/liveries.js';
import { PAINTS, PALETTES } from '../aircraft/livery_tables.js';
import { placeholderGeo } from '../aircraft/placeholder.js';
import { lightPx } from '../env/aircraft_lights.js';

const D2R = Math.PI / 180, hv = (h) => [Math.sin(h * D2R), -Math.cos(h * D2R)], YEAR = 2024;
export const CLEAR = 1.5, NEED = 1.2;      // m of free ground to an aircraft of the feed; m a pixel
const LOW = 12, AHEAD_S = 8, REPORT = 1.5, CONTACT = 0.2, FADE_S = 1.2;   // m: a body lower than this over the ground counts; s: how far a rolling body is carried on; m: error of a report; m; s

// ---------------------------------------------------------------- where they stand
const HIGH = new Map();
/** The size record of a type; high: with the wing on top (a class rule of js/aircraft/ga_dims.js puts every turboprop's wing below). */
export function parkedDims(type, high = false) {
  const T = modelDims(type, null); if (!high || !T.wing || T.wing.pos === 'high') return T;
  if (!HIGH.has(type)) HIGH.set(type, Object.freeze({ ...T, wing: { ...T.wing, pos: 'high', dihedral: 1.5 }, retract: false })); return HIGH.get(type);
}
/** A row of the data -> where the plane stands: x, y, z of its main wheels, its direction, how it leans on the slope. The middle of its wing is on the stand point of its place. */
export function poseOf(site, parking, [id, hdg, type, high]) {
  const s = parking.byId.get(id); if (!s) return null; const T = parkedDims(type, !!high), f = hv(hdg), c = PARKED.types[type].mid, x = s.x - f[0] * c, z = s.z - f[1] * c, G = site.tilt ? site.tilt(x, z, hdg, T) : { pitch: 0, roll: 0, dy: 0 };
  return { id, type, T, x, z, y: site.groundY(x, z) + G.dy, ground: site.groundY(x, z), hdg, pitch: G.pitch, roll: G.roll, dy: G.dy, spot: s };
}

// ---------------------------------------------------------------- outlines in plan: convex pieces (hull, wings, tailplane, rotor) from the size record, as js/live/ground.js inside()
export function outlineOf(T, x, z, hdg) {
  const f = hv(hdg), r = [-f[1], f[0]], P = (a, s) => [x + a * f[0] + s * r[0], z + a * f[1] + s * r[1]], n = T.xMain, t = T.xMain - T.L, out = [[P(n, -T.R), P(n, T.R), P(t, T.R), P(t, -T.R)]], W = T.wing;
  if (W) { const h = W.span / 2, le = n - W.rootLE, sw = h * Math.tan((W.sweep || 0) * D2R); for (const k of [1, -1]) out.push([P(le, 0), P(le - sw, k * h), P(le - sw - W.tipC, k * h), P(le - W.rootC, 0)]); }
  if (T.hstab) { const a = n - T.hstab.x, h = T.hstab.span / 2; out.push([P(a, -h), P(a, h), P(a - T.hstab.rootC, h), P(a - T.hstab.rootC, -h)]); }
  if (T.rotor) out.push(Array.from({ length: 16 }, (_, i) => P(Math.cos(i * Math.PI / 8) * T.rotor / 2, Math.sin(i * Math.PI / 8) * T.rotor / 2)));
  return { x, z, r: Math.max(T.L, T.span || 0, T.rotor || 0) * 0.75, parts: out };
}
const segD = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0; return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };
const inConvex = (p, R) => { let s = 0; for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length], c = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); if (c * s < 0) return false; if (c) s = c; } return true; };
const crossed = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
/** Free ground (m) between two outlines, 0 when they touch; Infinity when they are farther apart than `most`. */
export function gapOf(A, B, most = 1e9) {
  if (Math.hypot(A.x - B.x, A.z - B.z) > A.r + B.r + most) return Infinity; let d = Infinity;
  for (const p of A.parts) for (const q of B.parts) { if (inConvex(p[0], q) || inConvex(q[0], p)) return 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; for (let j = 0; j < q.length; j++) { const c = q[j], e = q[(j + 1) % q.length]; if (crossed(a, b, c, e)) return 0; d = Math.min(d, segD(a, c, e), segD(c, a, b)); } } }
  return d;
}

// ---------------------------------------------------------------- drawing
let PAINT = null;
/** The paint of every plane: a generic scheme of the library by a fixed draw, not the one of the plane before it in the row. Drawn for all of them, whichever stand: the same in every session, recording and film. */
function paints() {
  if (PAINT) return PAINT; PAINT = new Map(); let last = null;
  for (const [id, , type] of PARKED.planes) { const e = fleetEntry(type); if (!e) continue; let L, k = 0; do L = pickLivery(e, e.livery, 'parked ' + id + (k ? ' ' + k : ''), PARKED.seed); while (last && L.palette === last.palette && ++k < 6); last = L; PAINT.set(id, L); }
  return PAINT;
}
/** A plane that stands: once nothing of it changes any more, a far one costs its place in the list of the batch and nothing else. */
class Standing extends FleetAircraft {
  items(camPos) {
    if (this._still >= 3 && this._in >= 1 && this.alpha >= 1 && this._row != null && camPos) {
      const B = this.batch, c = this._c || (this._c = m4.xform(this.model, B.centre)), d = Math.hypot(camPos[0] - c[0], camPos[1] - c[1], camPos[2] - c[2]), s = (lightPx(camPos) || 0.0008) * Math.max(1, d - B.radius), lev = FleetAircraft.levelsAt(s);
      if (lev[0][0] >= 2) { this._d = d; this._s = s; this._lev = lev; this._casts = d < this.shadowDist; const it = B.add(this, this.R.sceneFrame || 0); return it ? [it] : NONE; }
    }
    return super.items(camPos);
  }
  commit() { if (this._still < 4) super.commit(); }
}
const NONE = [];
/** The shape of a type from far away: hull, wings, tail, engines, from its size record. The parts of material 20 take the colour of the instance (js/shaders/objects.js). */
export function farShape(T) {
  const g = new Geo(), W = T.wing, n = T.xMain, L = T.L, R = T.R, H = T.Hc, c = [0.86, 0.87, 0.89, 1], e = [0.45, 0, 20, 0], dark = [0.10, 0.12, 0.15, 1], ed = [0.2, 0, 0, 0], jet = T.cls === 'jet', multi = (T.engines || 1) > 1, hull = (P, col, ex) => { for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < 6; k++) { const at = (q, j) => { const [a, r, y] = q, w = (j + 0.5) * Math.PI / 3; return [a, y + r * Math.sin(w), r * Math.cos(w)]; }; g.quad(at(P[i], k), at(P[i], k + 1), at(P[i + 1], k + 1), at(P[i + 1], k), col, ex); } };
  hull([[n, R * 0.25, H - 0.1 * R], [n - 0.13 * L, R * 0.85, H], [n - 0.3 * L, R, H], [n - 0.55 * L, R * 0.9, H + 0.02 * L], [n - L, R * 0.18, H + 0.35 * R]], c, e);
  g.box([n - (jet ? 0.17 : 0.42) * L, H + R * 0.55, -R * 0.55], [n - (jet ? 0.12 : 0.27) * L, H + R * (W && W.pos === 'high' && !jet ? 0.8 : 1.02), R * 0.55], dark, ed);   // the windows of the cabin
  const slab = (Q, y0, y1, t) => { const up = Q.map(([a, s], i) => [a, (i === 0 || i === 3 ? y0 : y1) + t / 2, s]), lo = up.map(p => [p[0], p[1] - t, p[2]]); g.quad(...up, c, e); g.quad(...[...lo].reverse(), c, e); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(lo[i], lo[j], up[j], up[i], c, e); } };
  if (W) { const y = W.pos === 'high' ? H + R * 0.9 : H - R * 0.65, le = n - W.rootLE, s = W.span / 2, sw = s * Math.tan((W.sweep || 0) * D2R), dy = s * Math.tan((W.dihedral || 0) * D2R); for (const k of [1, -1]) slab([[le, 0], [le - sw, k * s], [le - sw - W.tipC, k * s], [le - W.rootC, 0]], y, y + dy, 0.14 * W.rootC);
    if (multi && !jet) for (const k of [1, -1]) { const z = k * Math.max(R + 0.9, s * 0.3); g.box([le - 0.5, y - 0.3, z - 0.36], [le + 0.17 * L, y + 0.35, z + 0.36], c, e); }
    if (multi && jet) for (const k of [1, -1]) g.box([n - 0.78 * L, H + R * 0.1, k * (R + 0.35) - 0.32], [n - 0.64 * L, H + R * 0.1 + 0.64, k * (R + 0.35) + 0.32], c, e); }
  const a = n - T.hstab.x, hc = T.hstab.rootC, hs = T.hstab.span / 2, top = T.tail === 'T', yt = top ? T.H - 0.1 : H + 0.35 * R; slab([[a, -hs], [a, hs], [a - hc, hs], [a - hc, -hs]], yt, yt, 0.08); g.box([n - L + 0.05, H + 0.2 * R, -0.05], [n - L + 0.05 + hc * 1.1, T.H, 0.05], c, e);
  for (const [x, z] of [[0, T.track / 2], [0, -T.track / 2], [n - T.xNose, 0]]) g.box([x - 0.2, 0, z - 0.07], [x + 0.2, 0.4, z + 0.07], dark, ed, null, 'pxnxpznz');
  return g.data();
}
const farMesh = (T) => { const d = farShape(T), m = new Mesh(d); m.tris = d.idx.length / 3; return m; };
/** The stand-in of a type in one piece: hull, wheels, propellers where they stopped. */
function standInMesh(T) {
  const G = placeholderGeo(T), L = [[G.body, null], [G.gear, null]]; (G.rotors || []).forEach((r, i) => L.push([r.geo, m4.mul(m4.mul(m4.translate(...r.hub), r.turn), m4.rotY(0.7 + i * 1.9))]));
  const D = L.filter(([d]) => d), n = D.reduce((s, [d]) => s + d.pos.length / 3, 0), o = { pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), col: new Float32Array(n * 4), extra: new Float32Array(n * 4), uv: new Float32Array(n * 2), idx: [] }; let v = 0;
  for (const [d, M] of D) { const k = d.pos.length / 3; for (const [q, w] of [['pos', 3], ['nrm', 3], ['col', 4], ['extra', 4], ['uv', 2]]) o[q].set(d[q], v * w);
    if (M) for (let i = v; i < v + k; i++) { const p = m4.xform(M, o.pos.slice(i * 3, i * 3 + 3)), a = m4.xdir(M, o.nrm.slice(i * 3, i * 3 + 3)); o.pos.set(p.slice(0, 3), i * 3); o.nrm.set(a.slice(0, 3), i * 3); }
    for (const i of d.idx) o.idx.push(i + v); v += k; }
  o.idx = Uint32Array.from(o.idx); const m = new Mesh(o); m.tris = o.idx.length / 3; return m;
}

export class ParkedPlanes {
  constructor({ site, parking, scene = null, R = null, out = null, recorded = false } = {}) {
    this.site = site; this.scene = scene; this.R = R; this.recorded = recorded; this.late = 0; this.t = 0; this.started = false; const gone = new Set(out || []);
    this.list = PARKED.planes.filter(p => !gone.has(p[0])).map(p => poseOf(site, parking, p)).filter(Boolean); this.left = PARKED.planes.length - this.list.length;
    for (const p of this.list) { p.key = 'parked ' + p.id; p.alpha = 1; p.B = outlineOf(p.T, p.x, p.z, p.hdg); p.livery = paints().get(p.id) || null; }
    // as js/world/ramp_life.js wants an aircraft that stands: tied down, with chocks
    for (const p of this.list) p.track = { key: p.key, dims: p.T, inView: true, phase: 'parked', fx: [], still: true, park: { spotId: p.id, t0: null }, disp: { x: p.x, y: p.ground, z: p.z, hdg: p.hdg, pitch: 0, roll: 0, gs: 0, ground: true, valid: true, get alpha() { return p.alpha; } } };
    this.types = new Map(); for (const p of this.list) { const k = p.type + (p.T.wing && p.T.wing.pos === 'high' && !fleetKey(p.type) ? '/high' : ''); let g = this.types.get(k); if (!g) this.types.set(k, g = { type: p.type, T: p.T, lib: fleetKey(p.type), on: [], state: 'far', item: null, dirty: true }); g.on.push(p); p.g = g; }
    if (scene) scene.extraItemFns.push(() => this.items());
  }
  get count() { return this.list.reduce((n, p) => n + (p.gone ? 0 : 1), 0); }
  bodies() { return this.list.filter(p => !p.gone); }

  // ---- real aircraft go first
  /** What an aircraft of the feed covers now and, as far as the reports tell, soon: [outline, margin]. Reads the track, changes nothing in it. */
  static ways(tr, tD, site, ahead = true) {
    const T = tr.dims, D = tr.disp, out = []; if (!T || !D || !D.valid || tr.inView === false || (tr.park && tr.park.inside)) return out; const low = D.ground || D.y - site.groundY(D.x, D.z) < LOW, seen = !tr.hidden && D.alpha > 0.02;
    if (low && seen) out.push([outlineOf(T, D.x, D.z, D.hdg), 0]); if (!ahead) return out;
    for (const P of tr.rests ? tr.rests.values() : []) if (P && !P.inHangar && P.hdg != null) out.push([outlineOf(T, P.x, P.z, P.hdg), 0]);
    let x = D.x, z = D.z, h = D.hdg, on = low; const way = (x1, z1) => { const d = Math.hypot(x1 - x, z1 - z); if (d > 1) { h = Math.atan2(x1 - x, z - z1) / D2R; for (let s = 3; s < d && s < 400; s += 3) out.push([outlineOf(T, x + (x1 - x) * s / d, z + (z1 - z) * s / d, h), 0]); } };
    for (const f of tr.fx || []) { if (f.t <= tD) continue; const X = f.px ?? f.x, Z = f.pz ?? f.z, lo = f.ground || (f.y != null && f.y - site.groundY(X, Z) < LOW); if (lo && on) way(X, Z); if (lo) out.push([outlineOf(T, X, Z, f.th ?? h), REPORT]); x = X; z = Z; on = lo; }
    if (on && D.ground && D.gs > 1 && D.gs < 15) { const f = hv(D.hdg); x = D.x; z = D.z; way(x + f[0] * D.gs * AHEAD_S, z + f[1] * D.gs * AHEAD_S); }
    return out;
  }
  guard(traffic, now) {
    const tD = traffic.displayTime(now), W = [], taken = new Set(); for (const tr of traffic.tracks.values()) { if (tr.park && tr.park.spotId && !tr.park.inside) taken.add(tr.park.spotId); if (this.list.some(p => !p.gone && tr.disp && Math.hypot(tr.disp.x - p.x, tr.disp.z - p.z) < 900)) W.push(...ParkedPlanes.ways(tr, tD, this.site, !this.recorded)); }
    for (const p of this.list) if (!p.gone && (taken.has(p.id) || W.some(([B, m]) => { const lim = this.recorded ? CONTACT : CLEAR + m; return gapOf(p.B, B, lim) < lim; }))) this.take(p);
  }
  take(p) { p.gone = true; if (!this.started) p.alpha = 0; else if (this.recorded) { this.late++; console.warn('parked: a plane was in the way of a recorded aircraft'); } }

  // ---- a frame
  frame(dt, { traffic = null, now = 0, cam = null } = {}) {
    this.t += dt; if (traffic && (!this.started || (this.tG = (this.tG || 0) + dt) > 0.5)) { this.tG = 0; this.guard(traffic, now); }
    for (const p of [...this.list]) if (p.gone) { p.alpha = Math.max(0, p.alpha - dt / FADE_S); if (p.v) p.v.alpha = p.alpha; p.g.dirty = true; if (p.alpha <= 0) this.drop(p); }
    if (cam && this.R) { const px = lightPx(cam) || 0.0008; for (const g of this.types.values()) if (g.state !== 'model') this.need(g, px, cam); }
    for (const p of this.list) if (p.v && p.v._in < 1) p.v.step(dt);
    this.started = true;
  }
  /** What draws the planes of a type: the far shape; the stand-in once one is near enough to tell, and for a type of the library its model as soon as that is there. */
  need(g, px, cam) {
    if (g.lib && loadedModel(g.type)) return this.dress(g, false); const s = px * Math.min(...g.on.map(p => Math.hypot(cam[0] - p.x, cam[1] - p.y, cam[2] - p.z)));
    if (g.lib && !g.asked && s < NEED) { g.asked = true; loadModel(g.type).catch(() => { g.failed = true; }); }
    const to = s < NEED * (g.state === 'near' ? 1.1 : 1) ? 'near' : 'far'; if (to !== g.state) { g.state = to; this.undress(g); }
  }
  undress(g) { if (g.item) { g.item.mesh.dispose(); g.item = null; } g.dirty = true; }
  dress(g, atOnce) {
    g.state = 'model'; const e = fleetEntry(g.type);
    for (const p of g.on) { const v = p.v = new Standing(p.T, { R: this.R, id: p.key, key: p.key, masked: true, entry: e, livery: p.livery, now: loadedModel(g.type), model: loadModel(g.type), lodDist: 8000, shadowDist: 2500 }), H = v.habit = habits(p.key, PARKED.seed), f = hv(p.hdg);   // (the small differences too: the same in every session; masked: the browser's stored number is not asked for)
      v.rotorAng = H.prop * 2 * Math.PI; v.tailAng = v.rotorAng; v.hang = e.livery === 'single' ? 0.55 + 0.45 * H.elevator : 0; v.pos = [p.x, p.y, p.z]; v.fwd = [f[0], 0, f[1]]; v.pitch = p.pitch; v.roll = p.roll; v.groundRef = p.y; v.park(); if (e.livery === 'heli') { v.rotorOff = true; v.rotorAng = 0; }
      v._ph = !atOnce && this.started; v._in = v._ph ? 0 : 1; v.alpha = p.alpha; this.scene.add(v); }
    this.undress(g);
  }
  async settle(cam = null) {
    const px = cam ? lightPx(cam) || 0.0008 : 0; for (const g of this.types.values()) if (g.lib && g.state !== 'model' && (!cam || g.on.some(p => px * Math.hypot(cam[0] - p.x, cam[1] - p.y, cam[2] - p.z) < NEED))) { await loadModel(g.type); if (g.state !== 'model') this.dress(g, true); }
    for (const p of this.list) if (p.v) { p.v._in = 1; p.v._ph = false; } this.eager = true; return this.count;   // (eager: ropes and chocks at once, too)
  }
  drop(p) { this.list.splice(this.list.indexOf(p), 1); p.g.on.splice(p.g.on.indexOf(p), 1); p.g.dirty = true; if (p.v) { this.scene.remove(p.v); p.v.dispose(); p.v = null; } if (this.onDrop) this.onDrop(p); }
  /** The stand-ins and the far shapes: one draw a type. */
  items() {
    const out = [];
    for (const g of this.types.values()) { if (g.state === 'model' || !g.on.length) continue;
      if (!g.item) g.item = { mesh: (g.state === 'near' ? standInMesh : farMesh)(g.T), prog: 'objI', bbox: null, castShadow: true, noCull: true, alpha: 1, uniforms: { uEmissiveBoost: 1 } };
      if (g.dirty) { g.dirty = false; const L = g.on.filter(p => p.alpha > 0.5), buf = new Float32Array(L.length * 16), bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; g.n = L.length;
        L.forEach((p, i) => { const f = hv(p.hdg), M = m4.mul(m4.mul(new Float32Array([f[0], 0, f[1], 0, 0, 1, 0, 0, -f[1], 0, f[0], 0, p.x, p.y, p.z, 1]), m4.rotZ(p.pitch)), m4.rotX(p.roll)), e = Math.max(p.T.L, p.T.span) * 0.6 + 1; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) buf[i * 16 + r * 4 + c] = M[c * 4 + r]; buf.set(p.livery ? [...PAINTS[PALETTES[p.livery.palette].upper].base.slice(0, 3), 1] : [0.86, 0.87, 0.89, 1], i * 16 + 12);
          [p.x - e, p.y - 1, p.z - e].forEach((v, k) => { bb[k] = Math.min(bb[k], v); }); [p.x + e, p.y + p.T.H + 2, p.z + e].forEach((v, k) => { bb[k + 3] = Math.max(bb[k + 3], v); }); });
        if (L.length) g.item.mesh.setInstances(buf, L.length); g.item.bbox = bb; }
      if (g.n) out.push(g.item); }
    return out;
  }

  // ---- a click, and what the card says
  /** The plane under a point of the canvas (CSS px): nearer than r px to its middle or inside its size on the screen, and no building before it. */
  pick(x, y, C, W, H, r = 14) {
    let best = null, bd = 1e9; for (const p of this.list) { const q = !p.gone && this.screen(p, C, W, H), d = q ? Math.hypot(q.x - x, q.y - y) : 1e9; if (q && d < Math.max(r, q.r) && d < bd && this.sees(C.pos, p)) { bd = d; best = p; } }
    return best;
  }
  /** Where a plane is on the canvas (CSS px) and its half size there, or null behind the camera. */
  screen(p, C, W, H) {
    const vp = C.vpNear, cp = C.pos, q = [p.x - cp[0], p.y + (p.T.Hc || 1.3) - cp[1], p.z - cp[2]], w = vp[3] * q[0] + vp[7] * q[1] + vp[11] * q[2] + vp[15]; if (w < 0.5) return null;
    return { x: ((vp[0] * q[0] + vp[4] * q[1] + vp[8] * q[2] + vp[12]) / w * 0.5 + 0.5) * W, y: (0.5 - (vp[1] * q[0] + vp[5] * q[1] + vp[9] * q[2] + vp[13]) / w * 0.5) * H, r: Math.max(p.T.L, p.T.span) * 0.5 / Math.hypot(...q) * H / (2 * Math.tan(C.fov / 2)) };
  }
  sees(eye, p) { const b = [p.x, p.y + p.T.H * 0.6, p.z], d = Math.hypot(b[0] - eye[0], b[2] - eye[2]), n = Math.min(400, Math.ceil(d / 2)); for (let i = 1; i < n; i++) { const u = i / n, x = eye[0] + (b[0] - eye[0]) * u, z = eye[2] + (b[2] - eye[2]) * u, h = this.site.buildingAt(x, z); if (h && eye[1] + (b[1] - eye[1]) * u < this.site.groundY(x, z) + (h.height_m || 0)) return false; } return true; }
  text(p) {
    const e = fleetEntry(p.type), an = (n) => (/^[AEIOU]/.test(n) ? 'an ' : 'a ') + n, kind = { single_hw: 'single-engine aircraft with a high wing', single_lw: 'single-engine aircraft with a low wing', twin: 'twin with propellers', turboprop: p.T.wing && p.T.wing.pos === 'high' ? 'single-engine turboprop with a high wing' : 'single-engine turboprop', jet: 'jet' }[p.T.cls] || 'aircraft';
    return { year: YEAR, place: p.spot.zone, drawnAs: e ? an(e.name) : 'a plain stand-in for ' + an(kind), type: e ? 'chosen because it is common at Hayward and near the size on the photograph' : 'only the size and the kind are read on the photograph', paint: e ? 'a generic design of this project' : 'plain' };
  }
}
/** For the About sheet and the end card of a film. */
export const ABOUT = `<b>Most of the parked aircraft are not live.</b> Only aircraft that send a signal are in the data, and most of those on the ramps are switched off. So that the ramps do not look empty, aircraft stand where the aerial photograph of ${YEAR} (USDA NAIP) shows one, facing the same way. That one stands there now, its type and its paint are inferred. They send no signal, are in no list and no count, and give way to every real aircraft. A tap on one says so.`;
export const ABOUT_SHORT = `Most of the parked aircraft are not in the data: they stand where the aerial photograph of ${YEAR} shows one, and their types and paint are assumed.`;
