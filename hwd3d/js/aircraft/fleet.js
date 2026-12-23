// The fleet models on screen (package R; docs/phase3_fleet_design.md 2.3, 2.4, 3.1, 4.1, 4.4): many aircraft of one type in one draw, four levels of detail, generic liveries painted by the shader.
//
//   new FleetAircraft(T, { model, R, entry (js/aircraft/fleet_index.js FLEET[type]), key, masked, livery: { layout, palette } | undefined, ... as DetailedAircraft })
//        the public interface of DetailedAircraft (js/aircraft/detailed.js), so js/live/aircraft.js treats it like any other. Plus: livery, liveryText(); level = 'L0' .. 'L3' | null (one level at every distance: dev and
//        tests); rotorOff (a helicopter whose rotor has been let run down: it comes to rest fore and aft); spoiler 0..1; flapRate
//   FleetBatch.of(model, R)   one per type: vertex data of every level, the pose texture, the livery table and tiles; .stats of the last frame { aircraft, draws, triangles, levels, uploads }
//   LEVEL_PX, FADE            the switches of design 4.1 and the width of their cross-fade
//
// ONE DRAW A LEVEL. The design draws a range per level and moving part (some 45 a type). Here the matrices of all moving parts of all aircraft of a type stand in one texture (uPose: a row an aircraft), a vertex knows its
// part (the high byte of its material row), and a level is one drawElementsInstanced for the whole type: at most four in the main pass and one a shadow cascade, whatever the number of parts. A row is written only when
// its aircraft has moved, so a parked one costs nothing but its vertices.
// LEVELS. Size of a pixel on the aircraft s = angle of a pixel x distance to the nearest point of its bounding sphere. items() picks the levels from the camera and the lens of the frame being drawn
// (js/env/aircraft_lights.js setLightViewer, set by the app and the dev viewer just before scene.frame), one place for the skin, the glass and the panel lines: a camera cut never shows one without the other. Around a switch
// both levels are drawn, each in its half of the 4 x 4 screen-door pattern, 0.92 to 1.08 of the switch.
// PASSES. js/renderer.js says which pass is being drawn (R.pass). On the first draw of a frame the batch culls every aircraft against every pass and uploads one list; in the first shadow cascade the shadow level S0 casts, in
// the other two the far shape L3 (their texels are far coarser than its 40 mm). An aircraft whose box reaches over the near / far split is drawn in both passes, as any other item.
// ROTORS (2.4). Propellers as on the PC-12: blades, then a disc between 25 and 60 rad/s. A helicopter's main rotor turns at 40 rad/s, in the middle of that, so it has its own picture: solid blades fade between 8 and 11 rad/s
// and each blade becomes a sector at its true angle, as wide as the blade and the angle it turns in 1/60 s, on a cone. The tail rotor turns further than from blade to blade in that time: an even disc.
import { gl, Mesh, Program, texture } from '../gl.js';
import { m4 } from '../math.js';
import { xform } from './kinematics.js';
import { DetailedAircraft, AcMesh, LineMesh, materialTexels, interleave, resources, turningDisc, installAircraftPrograms, cabinSunT, AC_VS, AC_LINE_VS, ACOBJ_FS, GLASS_FS, GLASS_VS, DISC_FS, PROP_BLUR, CABIN_SKY_SHARE, DECK_SKY_SHARE, DECK_SUN_T,
  DECK_RAMP_DEFAULT, GLASS_VEIL_SUN, GLASS_VEIL_SUN_SIDE, GEAR_STOWED_AO, EDGE_ON } from './detailed.js';
import { gearSequence } from './kinematics.js';
import { SLOTS } from './livery_tables.js';
import { liveryData, liveryFor, liveryName, habitsFor } from './liveries.js';
import { lightPx } from '../env/aircraft_lights.js';

export const LEVELS = ['L0', 'L1', 'L2', 'L3', 'S0'], LEVEL_PX = [0.025, 0.080, 0.400], FADE = [0.92, 1.08];   // m a pixel
export const SEAM_FADE = [0.014, 0.0225];   // m a pixel: panel lines go before L0 does
export const ROTOR_BLUR = [8, 11], SHUTTER = 1 / 60, SWAP_S = 0.5;   // rad/s, s, s: the change from the stand-in to the model. (ROTOR_BLUR: the design had 8-20; a rotor running down takes 11 s through that, all of them with the screen-door's
// pattern on its blades. A sector at 11 rad/s is the blade itself with blurred edges, so 3 s are enough)
export const RIVET_AXIS = { rivet_row_x: 0, rivet_row_y: 1, rivet_row_z: 2 };
const VEIL_WS = 0.65;   // the sun in the windshield's veil: the value of a type without reference pictures (js/aircraft/models.js SF50 veilNote) [inf]
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;

// ---------------------------------------------------------------- programs
const INST_SHADOW_FS = `
flat in vec4 vInst;
float acBayer4s(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4; int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + 0.5) / 16.0; }
void main(){ float a = abs(vInst.x); if (a < 0.999 && acBayer4s(gl_FragCoord.xy) > a) discard; }`;
// a rotor's disc: the flat rings of turningDisc raised to a cone, a sector a blade
const ROTOR_VS = GLASS_VS.replace('uniform mat4 uModel;', 'uniform vec3 uCtr; uniform vec3 uAxis; uniform float uCone; uniform mat4 uModel;').replace('vec4 wp = uModel * vec4(aPos, 1.0);', 'vec3 d = aPos - uCtr; float rr = length(d); vec3 q = uCtr + d * cos(uCone) + uAxis * rr * sin(uCone); vec4 wp = uModel * vec4(q, 1.0);')
  .replace('normalize(mat3(uModel) * aNrm)', 'normalize(mat3(uModel) * (uAxis * cos(uCone) - d / max(rr, 1e-4) * sin(uCone)))').replace('(uPrevModel * vec4(aPos, 1.0)).xyz', '(uPrevModel * vec4(q, 1.0)).xyz');
const ROTOR_FS = DISC_FS.replace('uniform float uDisc;', 'uniform vec3 uSector; uniform float uDisc;').replace(/float ph = [\s\S]*?vec3 alb = vCol\.rgb;[^\n]*\n/, `
  // uSector: angle of a blade in the disc's own basis, half the angle it turns while the shutter is open, angle from blade to blade. vCol.a = share of the ring the blades cover, so chord = that x the angle between them.
  // The share of the exposure during which a blade stands in this direction, its edges softened by 0.1 rad
  float step = uSector.z, w = 0.5 * (vCol.a * step + 0.1), s = min(uSector.y, 0.5 * step), d = mod(atan(vUV.y, vUV.x) - uSector.x + 0.5 * step, step) - 0.5 * step, c = 0.0;
  for (int k = -1; k <= 1; k++) { float e = d + float(k) * step; c += clamp((min(e + w, s) - max(e - w, -s)) / (2.0 * s), 0.0, 1.0); }
  float alpha = min(1.0, c * vCol.a * step / (2.0 * w) * uDisc); vec3 alb = vCol.rgb;
`);
export function installFleetPrograms(R) {
  if (!installAircraftPrograms(R)) return false; const P = R.progs;
  if (!P.acinst) P.acinst = { main: new Program(AC_VS, ACOBJ_FS, { AC_INST: 1, AC_LIVERY: 1 }), shadow: new Program(AC_VS, INST_SHADOW_FS, { AC_INST: 1, SHADOW_PASS: 1 }) };
  if (!P.acglassf) P.acglassf = { main: new Program(AC_VS, GLASS_FS, { AC_FADE: 1 }), shadow: null };
  if (!P.aclinef) P.aclinef = { main: new Program(AC_LINE_VS, ACOBJ_FS, { AC_LINE: 1, AC_LIVERY: 1 }), shadow: null };
  return true;
}
const rotorProgram = (R) => { if (!R.progs.acrotor) R.progs.acrotor = { main: new Program(ROTOR_VS, ROTOR_FS, {}), shadow: null }; };

// ---------------------------------------------------------------- what turns on an aircraft
const isBlade = (name) => /^(blade_(?!grey)|prop_)/.test(name);   // (the hub of a tail rotor is 'blade_grey': lib/rotor.py)
/** Which vertices of a fan that is one part with its spinner belong to blades: the pieces (joined where their points meet) that reach out beyond 0.6 of the tip. The materials cannot tell: leading edges and spinner may be the same metal. */
function fanBlades(d, pv, tip = 0) {
  const n = d.pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, at = new Map(), r = new Float32Array(n), reach = new Float32Array(n), out = new Uint8Array(n), seen = new Uint8Array(n), a = pv.axis, o = pv.origin;
  for (const v of d.idx) { if (seen[v]) continue; seen[v] = 1; const x = d.pos[v * 3] - o[0], y = d.pos[v * 3 + 1] - o[1], z = d.pos[v * 3 + 2] - o[2], k = (Math.round(x * 1e4) * 65536 + Math.round(y * 1e4)) * 65536 + Math.round(z * 1e4), q = at.get(k); if (q === undefined) at.set(k, v); else up[find(v)] = find(q);
    const t = x * a[0] + y * a[1] + z * a[2]; r[v] = Math.hypot(x - a[0] * t, y - a[1] * t, z - a[2] * t); }
  for (let t = 0; t < d.idx.length; t += 3) { up[find(d.idx[t + 1])] = find(d.idx[t]); up[find(d.idx[t + 2])] = find(d.idx[t]); }
  let R = tip; for (const v of d.idx) { const q = find(v); reach[q] = Math.max(reach[q], r[v]); if (!tip) R = Math.max(R, r[v]); }
  for (const v of d.idx) out[v] = reach[find(v)] > 0.6 * R ? 1 : 0; return out;
}
/** GeoData with only some of its triangles (the vertices are shared). */
const part = (d, keep) => { const idx = []; for (let t = 0; t < d.idx.length; t += 3) if (keep(d.idx[t])) idx.push(d.idx[t], d.idx[t + 1], d.idx[t + 2]); return idx.length ? { pos: d.pos, nrm: d.nrm, ao: d.ao, mat: d.mat, idx: Uint32Array.from(idx), bbox: d.bbox } : null; };
/** Propellers, fans and rotors: [{ mover, role: 'prop' | 'fan' | 'main' | 'tail', side (0 port, 1 starboard), ratio, blades: [movers], disc, run (rad/s) }]. */
export function rotorsOf(model, kin) {
  const P = model.parts, out = [];
  for (const i of kin.movers) { const pv = P[i].pivot; if (pv.kind !== 'spin' && pv.kind !== 'rotor') continue; const blades = kin.movers.filter(j => (P[j].pivot.kind === 'pitch' || P[j].pivot.kind === 'blade_flap') && kin.up[j] === i), tail = pv.kind === 'rotor' && pv.role === 'tail';
    const isOwn = pv.kind === 'rotor' ? (d) => (v) => isBlade(model.materials[d.mat[v]].name) : (d, tip) => { const f = fanBlades(d, pv, tip); return (v) => !!f[v]; }; let own = null;   // blades in one part with their hub: a tail rotor's, a fan's (unless the file has them in a group that shows at low speed only, as the SF50's)
    if (!blades.length && !(pv.kind === 'spin' && model.groups.some(g => g.mover === i && g.show === 'slow'))) { const g = model.groups.find(q => q.mover === i && q.opaque); if (g) { const b = part(g.opaque, isOwn(g.opaque)); own = b ? [b] : null; } }
    const disc = turningDisc(model, kin, i, own); out.push({ mover: i, role: pv.kind === 'spin' ? (disc && !disc.fan ? 'prop' : 'fan') : tail ? 'tail' : 'main', ratio: pv.ratio || 1, blades, side: pv.origin[2] < 0 ? 0 : 1, own: own ? isOwn : null, disc, run: (pv.rpm || (tail ? 0 : 400)) * TAU / 60, droop: blades.length ? P[blades[0]].pivot.droop || 0 : 0, cone: blades.length ? P[blades[0]].pivot.cone || 0 : 0 }); }
  return out;
}

// ---------------------------------------------------------------- one type
const BATCH = new WeakMap(), UNIT = 15;   // (uploads bind to a texture unit no program of the aircraft uses: js/gl.js hands units out from the bottom)
export class FleetBatch {
  static of(model, R) { let b = BATCH.get(model); if (!b) BATCH.set(model, b = new FleetBatch(model, R)); return b; }
  constructor(model, R) {
    this.model = model; this.R = R; const res = this.res = resources(model); this.rotors = res.rotors || (res.rotors = rotorsOf(model, res.kin)); if (this.rotors.some(r => r.role === 'main' || r.role === 'tail')) rotorProgram(R);
    if (!model.livery) model.livery = liveryData(model.fleet);
    // ---- groups: a moving part, or the pieces of it that show in one state only. The blades of a tail rotor or a fan that are one part with the hub become a group of their own
    const G = this.groups = [], kin = res.kin, chain = (mv, list) => { for (let q = mv; q >= 0; q = kin.up[q]) if (list.includes(q)) return true; return false; }, P = model.parts, lv = (g) => [g.opaque, g.far && g.far.opaque, g.l2 && g.l2.opaque, g.l3 && g.l3.opaque, g.shadow && g.shadow.opaque].map(d => (d && d.idx ? d : null));
    for (const g of model.groups) { const on = this.rotors.findIndex(r => chain(g.mover, [r.mover])), r = this.rotors[on], L = lv(g), base = { g, mover: g.mover, show: g.show || null, rotor: on, fade: !!(r && chain(g.mover, r.blades)), lv: L, kind: g.mover >= 0 ? P[g.mover].pivot.kind : null, wheel: false };
      for (let q = g.mover; q >= 0; q = kin.up[q]) if (P[q].pivot.kind === 'wheel') base.wheel = true;
      if (r && r.own && g.mover === r.mover) { const one = r.role !== 'fan' && L[4] && new Set(L[4].mat).size < 2; const B = L.map(d => d && r.own(d, r.disc ? r.disc.R : 0)); G.push({ ...base, lv: L.map((d, i) => d && (i === 4 && one ? null : part(d, v => !B[i](v)))) }, { ...base, g: null, fade: true, lv: L.map((d, i) => d && (i === 4 && one ? d : part(d, B[i]))) }); }   // (the shadow level has one material: it goes with the blades)
      else G.push(base); }
    if (G.length > 255 || model.materials.length > 255) throw new Error('fleet model: too many groups or materials');
    this.lines = G.map((q, i) => i).filter(i => G[i].g && G[i].g.lines);
    // ---- vertex data: one buffer a level; a level the file lacks is drawn with the next finer one
    this.lev = LEVELS.map((_, l) => this.merge(l)); for (const l of [1, 2, 3]) if (!this.lev[l]) this.lev[l] = this.lev[l - 1]; if (!this.lev[4]) this.lev[4] = this.lev[1];
    this.glass = [0, 1].map(l => G.map(q => { const d = q.g && (l ? q.g.far && q.g.far.glass : q.g.glass); return d && d.idx ? new AcMesh(d) : null; })); if (!model.groups.some(g => g.far)) this.glass[1] = this.glass[0];
    this.lineMesh = G.map(q => (q.g && q.g.lines ? new LineMesh(q.g.lines) : null));
    this.discs = this.rotors.map(r => (r.disc ? new Mesh(r.disc.disc) : null)); for (const r of this.rotors) if (r.disc && (r.role === 'main' || r.role === 'tail')) r.phase = bladePhase(model, r, G);
    // ---- the material table: the file's materials, then the layouts and the paints
    const M = materialTexels(model.materials); model.materials.forEach((m, i) => { if (m.matId === 31) M[i * 12] = SLOTS.indexOf(m.name.slice(5)); if (m.matId === 32 || m.matId === 36) M[i * 12 + 3] = RIVET_AXIS[m.name] || 0; if (m.matId === 33 || m.matId === 37) M[i * 12 + 3] = m.matId === 37 ? 1 : 0; });
    const V = model.livery, T = new Float32Array(M.length + V.rows.length); T.set(M); T.set(V.rows, M.length); this.liv0 = model.materials.length;
    gl.activeTexture(gl.TEXTURE0 + UNIT);
    this.mat = texture(3, T.length / 12, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, data: T, nearest: true });
    const A = gl.TEXTURE_2D_ARRAY, t = gl.createTexture(); gl.bindTexture(A, t); gl.texStorage3D(A, 1, gl.RGBA16F, V.W, V.H, V.layers); gl.texSubImage3D(A, 0, 0, 0, 0, V.W, V.H, V.layers, gl.RGBA, gl.HALF_FLOAT, V.tiles);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(A, k, v); this.tiles = { tex: t };
    // ---- the box of the aircraft with everything that swings: a rotor sweeps far outside the box it stands in
    const b = this.box = model.bbox.map((v, i) => v + (i < 3 ? -0.6 : 0.6)); for (const r of this.rotors) if (r.disc) for (let k = 0; k < 3; k++) { const c = r.disc.centre[k], e = r.disc.R * Math.sqrt(Math.max(0, 1 - r.disc.axis[k] ** 2)) + 0.3 * r.disc.R * Math.abs(r.disc.axis[k]) * (r.role === 'main' ? 1 : 0); b[k] = Math.min(b[k], c - e); b[k + 3] = Math.max(b[k + 3], c + e); }
    this.centre = [0, 1, 2].map(k => (model.bbox[k] + model.bbox[k + 3]) / 2); this.radius = Math.hypot(...[0, 1, 2].map(k => model.bbox[k + 3] - model.bbox[k])) / 2;
    // ---- poses and instances
    this.width = 1 + 7 * G.length; this.cap = 0; this.rows = []; this.free = []; this.dirty = new Set(); this.pose = null; this.ibuf = gl.createBuffer(); this.list = new Set(); this.frame = -1; this.ready = -1; this.ranges = [[], [], [], [], []]; this.stats = {};
    const deck = model.deck || {}; this.tau = cabinSunT(model); this.deckX = Number.isFinite(deck.xAft) ? deck.xAft : 1e4; this.deckRamp = Number.isFinite(deck.ramp) ? deck.ramp : DECK_RAMP_DEFAULT; this.veil = Number.isFinite(deck.veilWs) ? deck.veilWs : VEIL_WS;
    const rv = (model.fleet && model.fleet.rivets) || {}; this.rivet = [rv.pitch || 0.025, rv.head || 0.0032];
    this.item = { mesh: { draw: () => this.draw() }, prog: 'acinst', bbox: null, castShadow: true, noCull: true, polyOffset: EDGE_ON, alpha: 1, uniforms: () => this.uniforms() };
    if (model.keepCpu === false) for (const g of model.groups) { for (const k of ['opaque', 'glass']) if (g[k]) g[k] = { bbox: g[k].bbox, released: true }; g.far = g.shadow = g.lines = g.l2 = g.l3 = null; } for (const q of G) q.lv = q.g = null; if (model.keepCpu === false) model.livery.tiles = null;
  }
  merge(l) {
    const G = this.groups.map((q, i) => [q.lv[l], i]).filter(([d]) => d); if (!G.length) return null; let nv = 0, ni = 0; const used = G.map(([d, i]) => { const re = new Int32Array(d.pos.length / 3).fill(-1); let n = 0; for (const v of d.idx) if (re[v] < 0) re[v] = n++; const o = [d, i, re, n]; nv += n; ni += d.idx.length; return o; });   // (vertices a split group does not use are left out)
    const B = new Uint8Array(nv * 20), I = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni); let v0 = 0, i0 = 0;
    for (const [d, gi, re, n] of used) { const src = new Uint8Array(interleave(d)); for (let v = 0; v < re.length; v++) if (re[v] >= 0) { const o = (v0 + re[v]) * 20; B.set(src.subarray(v * 20, v * 20 + 20), o); B[o + 19] = gi; } for (let i = 0; i < d.idx.length; i++) I[i0 + i] = v0 + re[d.idx[i]]; v0 += n; i0 += d.idx.length; }   // (byte 19: the high byte of the material row, little-endian as every machine with WebGL)
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, B, gl.STATIC_DRAW); for (const k of [0, 1, 2, 3, 4]) gl.enableVertexAttribArray(k);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 2, gl.SHORT, true, 20, 12); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, true, 20, 16); gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_SHORT, 20, 18); gl.vertexAttribDivisor(4, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null);
    return { vao, bufs: [vb, ib], count: ni, type: nv < 65536 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, bytes: B.length + I.byteLength };
  }
  // ---- rows of the pose texture
  alloc(ac) { const r = this.free.length ? this.free.pop() : this.rows.length; this.rows[r] = ac; if (r >= this.cap) { this.cap = Math.max(16, this.cap * 2); if (this.pose) gl.deleteTexture(this.pose.tex); this.pose = null; for (const a of this.rows) if (a) this.dirty.add(a); } return r; }
  release(ac) { if (ac._row == null) return; this.rows[ac._row] = null; this.free.push(ac._row); this.dirty.delete(ac); this.list.delete(ac); ac._row = null; }
  /** An aircraft of this frame. The first one of a frame brings the batch's item (its box grows with every further one). */
  add(ac, frame) { const first = this.frame !== frame || !this.list.size; if (this.frame !== frame) { this.list.clear(); this.frame = frame; } if (first) this.item.bbox = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; this.list.add(ac); const b = this.item.bbox, q = ac._bb; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k + 3]); } return first ? this.item : null; }
  // ---- once a frame: who is seen in which pass, at which level
  prepare() {
    const R = this.R, C = R.curCam; if (this.ready === R.frameNo) return; this.ready = R.frameNo; const L = [...this.list].filter(a => a._row != null).sort((a, b) => a._d - b._d), cas = R.cascades || [], out = [], S = this.stats = { aircraft: L.length, draws: 0, triangles: 0, levels: [0, 0, 0, 0], uploads: 0 };
    const far = R.frustumPlanes(C.vpFar), near = R.frustumPlanes(C.vpNear), dir = C.dir, depth = (bb) => { let lo = 1e30, hi = -1e30; for (let k = 0; k < 8; k++) { const v = ((k & 1 ? bb[3] : bb[0]) - C.pos[0]) * dir[0] + ((k & 2 ? bb[4] : bb[1]) - C.pos[1]) * dir[1] + ((k & 4 ? bb[5] : bb[2]) - C.pos[2]) * dir[2]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; };
    const range = (list) => { const by = [[], [], [], [], []]; for (const [l, row, f] of list) by[l].push(row, f); return by.map((a, l) => { if (!a.length) return null; const o = { l, off: out.length * 4, n: a.length / 2 }; for (const v of a) out.push(v); return o; }).filter(Boolean); };
    this.ranges = [0, 1, 2].map(i => { if (!cas[i]) return []; const P = R.frustumPlanes(cas[i].vp); return range(L.filter(a => a._casts && R.boxVisible(P, a._bb, [0, 0, 0])).map(a => [i === 0 ? 4 : 3, a._row, 1])); });
    this.ranges.push(range(L.flatMap(a => (depth(a._bb)[1] > C.split && R.boxVisible(far, a._bb, C.pos) ? a._lev.map(([l, f]) => [l, a._row, f]) : []))));
    this.ranges.push(range(L.flatMap(a => { const v = depth(a._bb)[0] < C.split * 1.08 && R.boxVisible(near, a._bb, C.pos); if (v) S.levels[a._lev[0][0]]++; return v ? a._lev.map(([l, f]) => [l, a._row, f]) : []; })));
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(out), gl.DYNAMIC_DRAW);
    gl.activeTexture(gl.TEXTURE0 + UNIT); if (!this.pose) this.pose = texture(this.width, this.cap, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, nearest: true }); else gl.bindTexture(gl.TEXTURE_2D, this.pose.tex);
    for (const a of this.dirty) if (a._row != null) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a._row, this.width, 1, gl.RGBA, gl.FLOAT, a._data); S.uploads++; } this.dirty.clear();
  }
  uniforms() {
    this.prepare(); const R = this.R, C = R.curCam;
    return { uMat: this.mat, uPose: this.pose, uLivF: this.tiles, uPxSize: 2 * Math.tan(C.fov / 2) / R.H, uBakedAO: this.model.stats.baked ? 1 : 0, uCabinAmb: CABIN_SKY_SHARE, uCabinSun: this.tau, uDeckAmb: DECK_SKY_SHARE, uDeckSun: DECK_SUN_T, uDeckX: this.deckX, uDeckRamp: this.deckRamp,
      uRivet: this.rivet, uDepthStep: 3 / (C.near * 16777216) };
  }
  draw() {
    const p = this.R.pass || { kind: 'near' };
    for (const r of this.ranges[p.kind === 'shadow' ? p.cascade : p.kind === 'far' ? 3 : 4]) { const L = this.lev[r.l]; if (!L) continue; gl.bindVertexArray(L.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 8, r.off); gl.drawElementsInstanced(gl.TRIANGLES, L.count, L.type, 0, r.n); this.stats.draws++; this.stats.triangles += L.count / 3 * r.n; }
  }
}
/** Angle of a blade at rest in the disc's basis (detailed.js discGeo): the phase of the blades' vertices folded by their number. */
function bladePhase(model, r, G) {
  const a = r.disc.axis, t1 = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], u0 = X(a, t1), l = Math.hypot(...u0), u = u0.map(v => v / l), w = X(a, u), n = r.disc.n || 2; let c = 0, s = 0;
  for (const q of G) if (q.fade && q.rotor >= 0 && q.lv[0] && (q.mover === r.mover || r.blades.includes(q.mover))) { const d = q.lv[0]; for (const v of d.idx) { const p = [0, 1, 2].map(k => d.pos[v * 3 + k] - r.disc.centre[k]), x = p[0] * u[0] + p[1] * u[1] + p[2] * u[2], y = p[0] * w[0] + p[1] * w[1] + p[2] * w[2], f = Math.atan2(y, x) * n, g = Math.hypot(x, y); c += Math.cos(f) * g; s += Math.sin(f) * g; } }
  return Math.atan2(s, c) / n;
}

// ---------------------------------------------------------------- one aircraft
export class FleetAircraft extends DetailedAircraft {
  constructor(T, { entry, key = null, masked = false, livery = null, now = null, ...o } = {}) {
    super(T, o); if (now) { this.m = now; this.res = resources(now); this.loaded = true; } this.entry = entry; const k = key != null ? key : 'aircraft ' + Math.random(); this.livery = livery || liveryFor(entry, k, { masked }); this.habit = habitsFor(k, { masked });   // (the key goes into the draw and is not kept here)
    this.fleetProg = installFleetPrograms(this.R); this.level = null; this.flapRate = entry.flapRate || (entry.look && entry.look.flapRate) || this.flapRate; this.rotorAng = entry.livery === 'heli' ? 0 : this.habit.prop * TAU; this.tailAng = this.habit.prop * TAU; this.rotorOff = false; this.stopped = null; this.engines = null; this.spins = null;
    this.noseRest = 0; this._in = 1; this._row = null; this._lev = []; this._bb = null; this._d = 0; this._s = 0; this._sig = null; this._still = 0; this._run = 0;
    const p = this.entry.livery === 'single' ? 0.55 + 0.45 * this.habit.elevator : 0; this.hang = p;
  }
  liveryText() { return liveryName(this.livery); }
  /** Speed (rad/s) of one of the batch's rotors; engines: [port, starboard] where two fans have speeds of their own (js/live/aircraft.js). */
  speedOf(r) { return Math.abs(r.role === 'fan' && this.engines ? this.engines[r.side] || 0 : this._run || this.rotor); }
  /** How a parked aircraft was left: its nose wheel stands a few degrees off, until it moves. */
  park() { this.noseRest = this.habit.nose * 8; return this; }
  get batch() { return this._batch || (this.loaded ? this._batch = FleetBatch.of(this.m, this.R) : null); }
  get main() { const r = this.res && (this.res.rotors || (this.res.rotors = rotorsOf(this.m, this.res.kin))); return r ? r.find(q => q.role === 'main') : null; }
  state() {
    const r = this.main, s = super.state(), low = this.groundRef == null || this.pos[1] - this.groundRef < 0.03, sp = smooth((this._v - 12) / 18), dr = this.hang * (this.m ? this.m.elevatorDroop || 0 : 0), droop = dr && low ? dr * (1 - sp) * (1 - Math.min(1, Math.abs(this.ctl.pitch))) : 0;
    s.pitch = this.ctl.pitch - droop; s.noseRest = this.noseRest; s.spins = this.spins; if (r) { s.rotorAng = this.rotorAng; s.tailAng = this.tailAng; s.rotorK = Math.min(1.1, Math.abs(this._run) / (r.run || 42)); } return s;
  }
  step(dt) {
    const a0 = this.rotorAng; super.step(dt); if (!(dt > 0)) return; const r = this.loaded ? this.main : null;
    if (r) {   // the main rotor: its speed is given; let run down, it comes to rest fore and aft (three blades or more: where the aircraft's own habit leaves it) instead of anywhere
      const n = r.disc ? r.disc.n : 2, st = TAU / n, rest = n > 2 ? this.habit.rotor * st : 0; let w = this.rotor;
      if (w < 2 && (this.rotorOff || w === 0)) {
        if (this.stopped == null) { this.stopped = rest; if (this._run > 0) { this.stopped = rest + Math.ceil((a0 - rest) / st) * st; if (this.stopped - a0 < 0.35) this.stopped += st; } else this.rotorAng = rest; }
        const left = this._run > 0 ? this.stopped - a0 : 0; w = left > 1e-3 ? Math.min(this._run, 2, Math.max(0.12, left * 0.9)) : 0; this.rotorAng = left > 1e-3 ? Math.min(this.stopped, a0 + w * dt) : this.stopped;
      } else this.stopped = null;
      this._run = w; this.tail = this.tail || (this.res.rotors.find(q => q.role === 'tail') || { ratio: 6 }).ratio; this.tailAng = (this.tailAng + w * this.tail * dt) % TAU; }
    else this._run = this.rotor;
    if (this.loaded && this.engines) { const F = (this.res.rotors || []).filter(q => q.role === 'fan'); if (F.length > 1) { const S = this.spins = this.spins || {}; for (const q of F) { const w = this.engines[q.side] || 0, id = this.m.parts[q.mover].id; S[id] = ((S[id] || 0) + (Math.abs(w) > PROP_BLUR[1] ? Math.sign(w) * 2.5 : w) * dt) % TAU; } } }   // (above the blur's speed the slow apparent angle: detailed.js state)
    if (this.noseRest && this._v > 0.3) { this.noseRest *= Math.exp(-dt / 0.8); if (Math.abs(this.noseRest) < 0.05) this.noseRest = 0; }
    if (!this.loaded) this._in = 0; else if (this._in < 1) this._in = this._ph ? Math.min(1, this._in + dt / SWAP_S) : 1;
  }
  /** Levels at a pixel size s (m a pixel): [[level, fade]]; fade > 0: drawn in the pattern's pixels up to it, < 0: in the others. */
  static levelsAt(s) { let l = 0; for (let k = 0; k < 3; k++) { const t = (s / LEVEL_PX[k] - FADE[0]) / (FADE[1] - FADE[0]); if (t <= 0) return [[l, 1]]; if (t < 1) return [[l, -t], [l + 1, t]]; l = k + 1; } return [[l, 1]]; }
  items(camPos) {
    if (!this.loaded || !this.fleetProg) { if (!this.loaded) this._ph = true; return super.items(camPos); }
    const B = this.batch, R = this.R, m = this.m, res = this.res, frame = R.sceneFrame || 0; this.model = this.basis(); const cw = xform(this.model, B.centre), d = camPos ? Math.hypot(camPos[0] - cw[0], camPos[1] - cw[1], camPos[2] - cw[2]) : 0; if (d > this.lodDist) return [];
    const px = lightPx(camPos) || (R.curCam && R.H ? 2 * Math.tan(R.curCam.fov / 2) / R.H : 0.0008), s = this._s = px * Math.max(1, d - B.radius), lev = this._lev = this.level ? [[LEVELS.indexOf(this.level), 1]] : FleetAircraft.levelsAt(s); this._d = d; this._casts = d < this.shadowDist && this.alpha > 0;
    if (this._row == null) { this._row = B.alloc(this); this._data = new Float32Array(B.width * 4); this._cm = new Float32Array(B.groups.length * 12); this._pm = new Float32Array(B.groups.length * 12); this._sig = null; this._has = false; }
    const alpha = Math.max(0, Math.min(1, this.alpha == null ? 1 : +this.alpha)), swap = this._in < 1, S = this.state(), out = [];
    // ---- has anything changed since the last frame? (a parked aircraft: no matrix, no upload)
    const air = !(this.groundRef == null || this.pos[1] - this.groundRef < 0.03), W = B.rotors.map(r => this.speedOf(r)), blur = B.rotors.map((r, k) => { const [a, b] = r.role === 'main' || r.role === 'tail' ? ROTOR_BLUR : PROP_BLUR; return this.propBlur ? Math.min(1, Math.max(0, (W[k] - a) / (b - a))) : 0; }), code = this.livery.layout + this.livery.palette;
    const sig = [...this.model, alpha, this._in, this.groundRef == null ? -1e4 : this.groundRef, S.gear, S.flaps, S.rotorAng, S.tailAng, S.rotorK, S.bladePitch, S.roll, S.pitch, S.yaw, S.stabTrim, S.ailTrim, S.rudTrim, S.spoiler, S.noseRest, ...blur, ...(this.spins ? Object.values(this.spins) : []), ...(this.wheels ? Object.values(this.wheels) : []), ...(S.doors ? Object.values(S.doors) : [])], old = this._sig;
    let same = !!old && old.length === sig.length && this._code === code; if (same) for (let i = 0; i < sig.length; i++) if (old[i] !== sig[i]) { same = false; break; } this._sig = sig; this._code = code;
    this._still = same ? this._still + 1 : 0;
    if (this._still < 2) this.fill(B, S, { alpha, swap, air, W, blur });   // (one frame more after the last move: last frame's matrices are this frame's)
    // ---- the batch's own item, then what is blended: glass (L0, L1), panel lines (L0), discs
    const it = B.add(this, frame); if (it) out.push(it); const M = (i) => this.m44(this._cm, i), Mp = (i) => this.m44(this._has ? this._pm : this._cm, i), ref = this.groundRef != null ? this.groundRef : undefined, a = swap ? alpha * this._in : alpha, bb = this._bb, pxs = () => 2 * Math.tan(R.curCam.fov / 2) / R.H;
    for (const [l, f] of lev) { if (l > 1) continue; const Gm = B.glass[l];
      for (let i = 0; i < Gm.length; i++) { if (!Gm[i] || !this.shown(B, i)) continue; const c = xform(this.model, [0, (m.bbox[4] + m.bbox[1]) / 2, 0]), key = (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]) - 0.01, U = () => ({ uMat: B.mat, uRange: R.curRange || [0, 1e9], uVeilSun: GLASS_VEIL_SUN, uVeilSunWs: B.veil, uVeilSunSide: GLASS_VEIL_SUN_SIDE, uPxSize: pxs(), uLevFade: f });
        const g = { mesh: Gm[i], prog: 'acglassf', blend: 'alpha', bothPasses: true, model: M(i), prevModel: Mp(i), bbox: bb, castShadow: false, uniforms: U, alpha: a }; if (ref !== undefined) g.groundRef = ref;
        out.push({ ...g, cullFront: true, sortKey: (cp) => key(cp) + 0.001 }, { ...g, sortKey: key }); }
      const la = l === 0 ? a * (1 - smooth((s - SEAM_FADE[0]) / (SEAM_FADE[1] - SEAM_FADE[0]))) : 0; if (la > 0.01 || (this.level === 'L0' && l === 0)) for (const i of B.lines) { const g = { mesh: B.lineMesh[i], prog: 'aclinef', blend: 'alpha', bothPasses: true, model: M(i), prevModel: Mp(i), bbox: bb, castShadow: false, noCull: true, sortKey: () => 1e8, alpha: this.level ? a : la,
        uniforms: () => ({ uMat: B.mat, uLivF: B.tiles, uLiv: [this._data[2], this._data[3]], uRange: R.curRange || [0, 1e9], uPxScale: pxs(), uPxSize: pxs(), uBakedAO: m.stats.baked ? 1 : 0, uAoOpen: this._data[(1 + 7 * i + 6) * 4], uCabinAmb: 1, uCabinSun: 1, uDeckAmb: 1, uDeckSun: 1, uDeckPlane: [0, 0, 0, -1e4], uDeckRamp: 1 }) }; if (ref !== undefined) g.groundRef = ref; out.push(g); } }
    B.rotors.forEach((r, k) => { const D = r.disc; if (!D || !B.discs[k] || D.R * 2 < 1.5 * s) return; const heli = r.role === 'main' || r.role === 'tail', on = blur[k]; if (on <= 0) return;
      const par = res.kin.up[r.mover], P = this._pose[par], Md = par >= 0 && P ? m4.mul(this.model, P) : this.model, pb = this.prevModel || this.model, Mdp = par >= 0 && P ? m4.mul(pb, P) : pb, c = xform(Md, D.centre), g = { mesh: B.discs[k], blend: 'alpha', bothPasses: true, model: Md, prevModel: Mdp, bbox: bb, castShadow: false, noCull: true, alpha: a, sortKey: (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]) };
      if (!heli) { const U = { uDisc: on, uDiscAng: this.discAng * Math.sign(this.rotor || 1), uBlades: D.fan ? 0 : D.n }; out.push({ ...g, prog: 'acdisc', uniforms: () => Object.assign({ uRange: R.curRange || [0, 1e9] }, U) }); }
      else { const main = r.role === 'main', st = TAU / (D.n || 2), kk = S.rotorK, U = { uDisc: on, uCtr: main ? m.parts[r.mover].pivot.origin : D.centre, uAxis: D.axis, uCone: main ? (-r.droop + (r.cone + r.droop) * kk * kk) * Math.PI / 180 : 0, uSector: [r.phase + (main ? this.rotorAng : this.tailAng), 0.5 * W[k] * (main ? 1 : r.ratio) * SHUTTER, st] }; out.push({ ...g, prog: 'acrotor', uniforms: () => Object.assign({ uRange: R.curRange || [0, 1e9] }, U) }); } });
    if (swap) { const p = this.syncPlaceholder(); if (p) { p.alpha = alpha * (1 - this._in); for (const i of p.items(camPos)) { if (p.alpha < 0.5) i.castShadow = false; out.push(i); } } }   // the stand-in goes in the pixels the model does not have yet
    return out;
  }
  shown(B, i) { return this._data[(1 + 7 * i) * 4 + 3] !== 0 || this._data[(1 + 7 * i) * 4] !== 0 || this._data[(1 + 7 * i) * 4 + 1] !== 0; }
  m44(A, i) { const o = i * 12; return Float32Array.from([A[o], A[o + 4], A[o + 8], 0, A[o + 1], A[o + 5], A[o + 9], 0, A[o + 2], A[o + 6], A[o + 10], 0, A[o + 3], A[o + 7], A[o + 11], 1]); }
  /** The aircraft's row of the pose texture (js/aircraft/detailed.js AC_VS): pose, last frame's pose, what shows. */
  fill(B, S, { alpha, swap, air, W, blur }) {
    const m = this.m, G = B.groups, D = this._data, C = this._cm, P = this._pose = this.res.kin.pose(S), prevBasis = this.prevModel || this.model, seq = gearSequence(this.gear), V = m.livery, put = (A, o, M) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) A[o + r * 4 + c] = M[c * 4 + r]; };
    const shut = (mv) => { const pv = mv >= 0 && m.parts[mv].pivot; return !pv ? 0 : pv.kind === 'gear_door' ? 1 - ((pv.seq || (pv.rest ? 'down' : 'transit')) === 'down' ? seq.doorDown : seq.door) : pv.kind === 'gear' ? GEAR_STOWED_AO * seq.leg : 0; };
    D[0] = swap ? -Math.max(0.001, this._in) * alpha : alpha; D[1] = this.groundRef == null ? -1e4 : this.groundRef; D[2] = B.liv0 + (V.layoutRow[this.livery.layout] ?? 0); D[3] = B.liv0 + (V.paletteRow[this.livery.palette] ?? 0);
    const tmp = new Float32Array(12);
    for (let i = 0; i < G.length; i++) { const g = G[i], o = (1 + 7 * i) * 4, Mg = g.mover >= 0 && P[g.mover] ? m4.mul(this.model, P[g.mover]) : this.model; put(C, i * 12, Mg);
      const r = g.rotor >= 0 ? B.rotors[g.rotor] : null, heli = r && (r.role === 'main' || r.role === 'tail'), fastR = !!r && W[g.rotor] >= (heli ? ROTOR_BLUR : PROP_BLUR)[0], bl = r ? blur[g.rotor] : 0, prop = r && !heli;
      let on = 1; if (g.show === 'ground') on = air ? 0 : 1; else if (g.show === 'air') on = air ? 1 : 0; else if (g.show === 'slow' || g.show === 'fast') on = ((r && r.disc && r.disc.fan ? bl >= 1 : bl >= 0.5) ? 'fast' : 'slow') === g.show ? 1 : 0;
      if (g.fade && prop && bl >= 1) on = 0; if (g.fade && heli) on *= 1 - bl;
      if (on <= 0) { D.fill(0, o, o + 28); continue; }
      put(D, o, Mg); if ((r && fastR) || (g.wheel && this.wheels)) { put(tmp, 0, g.mover >= 0 && P[g.mover] ? m4.mul(prevBasis, P[g.mover]) : prevBasis); D.set(tmp, o + 12); } else D.set((this._has ? this._pm : C).subarray(i * 12, i * 12 + 12), o + 12);   // (what turns fast carries the aircraft's motion only: detailed.js items)
      D[o + 24] = shut(g.mover); D[o + 25] = on; D[o + 26] = D[o + 27] = 0; }
    const b = B.box, bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let k = 0; k < 8; k++) { const p = xform(this.model, [k & 1 ? b[3] : b[0], k & 2 ? b[4] : b[1], k & 4 ? b[5] : b[2]]); for (let j = 0; j < 3; j++) { bb[j] = Math.min(bb[j], p[j]); bb[j + 3] = Math.max(bb[j + 3], p[j]); } } this._bb = bb;
    B.dirty.add(this);
  }
  commit() { if (this._pm) { this._pm.set(this._cm); this._has = true; } super.commit(); }
  dispose() { if (this._batch) this._batch.release(this); super.dispose(); }
}
