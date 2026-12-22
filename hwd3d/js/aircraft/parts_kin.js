// Pose of a glTF node tree from {gear, flap, spoiler, ...}: no import, no DOM, no WebGL; for any renderer (three.js, a WebGL2 renderer of one's own) and Node. New file, not used by hwd3d's own app, which has
// js/aircraft/{glb,kinematics,detailed}.js; made so that other projects can take our parts with one file. Made for the .glb of tools/models/fleet/parts/export.py; it also reads the plain .glb of
// tools/models/fleet/build.py. Test: node tools/models/fleet/parts/test_parts_kin.mjs
//
//   readPartsGLB(ArrayBuffer | Uint8Array | Node Buffer) -> { json, prims: [{ node, material, pos, nrm, idx }] }     a small reader for such files (float32 positions and normals, indices; no extension); three.js: GLTFLoader
//   new PartRig(json)                 json = the glTF JSON: nodes with translation and extras.pivot (at rest no node is turned)
//     .local(state) -> [{ node, name, t: [x, y, z], q: [x, y, z, w] }]    the nodes that move: set position and quaternion, the scene graph does the rest
//     .world(state) -> [Float32Array(16)]   one column-major matrix per node of json.nodes, relative to the scene root
//     .names, .nodes, .info()          what the file holds
//   state (each optional): gear 1 = down .. 0 = up; flap = deg at the lever (or flapShare 0 .. 1 of the largest setting); spoiler 0 .. 1; wheelS = metres rolled forward (each wheel turns wheelS / its radius); steer = deg,
//     + = to the right; spin = rad (fan, propeller); bladePitch deg; rotor = rad of the main rotor, rotorK = its speed / full speed; aileron, elevator, rudder -1 .. 1 (+ = roll right, nose up, nose right); trim deg
//     (an older name of wheelS, `roll`, is still read; elsewhere that word is the aileron command or the bank of the aircraft, so write wheelS)
//
// Pivot: + turns right-handed about `axis`, angles in degrees. kinds: flap spoiler gear gear_door brace spin pitch steer wheel rotor blade_flap aileron elevator rudder trim tab. Vectors are in the axes of the file
// (pivot.axes says which); without that word (build.py's files) origin and axis are glTF axes and travel, A, B0, K0, bend are x aft, y starboard, z up.
//
// Time rules (pure functions; every number is inferred, no maker's figure): GEAR_S, gearSequence, stepToward, wheelStep, spoilerAt.

const DEG = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------------------------------------------------------------- reading
export function readPartsGLB(buf) {
  const u8 = ArrayBuffer.isView(buf) ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : new Uint8Array(buf);      // a plain Uint8Array even of a Node Buffer, whose slice() does not copy
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) throw new Error('not a glTF 2.0 binary');
  const nj = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + nj))), bin = u8.subarray(28 + nj);
  if ((json.extensionsRequired || []).length) throw new Error('needs ' + json.extensionsRequired);
  const get = (i) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], n = a.count * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
    if (!T || v.byteStride) throw new Error('accessor ' + i + ': only plain float32, uint16, uint32'); const o = (v.byteOffset || 0) + (a.byteOffset || 0); return new T(bin.slice(o, o + n * T.BYTES_PER_ELEMENT).buffer); };      // slice copies: any offset will do
  const prims = [];
  json.nodes.forEach((n, node) => { if (n.mesh != null) for (const p of json.meshes[n.mesh].primitives) prims.push({ node, material: json.materials[p.material], pos: get(p.attributes.POSITION), nrm: get(p.attributes.NORMAL), idx: get(p.indices) }); });
  return { json, prims };
}

// ---------------------------------------------------------------- the rig
const model2gl = (v) => [v[1], v[2], v[0]];
function mat(t, q) { const [x, y, z, w] = q, m = new Float32Array(16); m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w); m[4] = 2 * (x * y - z * w); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z + x * w);
  m[8] = 2 * (x * z + y * w); m[9] = 2 * (y * z - x * w); m[10] = 1 - 2 * (x * x + y * y); m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1; return m; }
function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
const at = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const back = (m, p) => { const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]]; return [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]]; };
export const axisQuat = (axis, rad) => { const a = unit(axis), s = Math.sin(rad / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(rad / 2)]; };

/** Knee of the two links L1 (from A) and L2 (to B) in the plane square to `axis`, on the side of `bend`. */
export function solveKnee(A, B, L1, L2, axis, bend) {
  const x = unit(axis); let d = sub(B, A); const k = dot(d, x); d = sub(d, x.map(v => v * k));
  const D = Math.min(Math.hypot(d[0], d[1], d[2]), L1 + L2 - 1e-9), u = unit(d), a = (L1 * L1 - L2 * L2 + D * D) / (2 * D), h = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
  let p = cross(x, u); if (dot(p, bend) < 0) p = p.map(v => -v); return add(A, add(u.map(v => v * a), p.map(v => v * h)));
}
const turn = (u, v, x) => { const f = (q) => sub(q, x.map(c => c * dot(q, x))), a = f(u), b = f(v); return Math.atan2(dot(x, cross(a, b)), dot(a, b)); };
/** Shift of a flap path [[deg, tx, ty, tz], ...] at an angle: straight between its rows. */
export function pathAt(path, deg) { let i = 1; while (i < path.length - 1 && path[i][0] < deg) i++; const a = path[i - 1], b = path[i], f = clamp((deg - a[0]) / ((b[0] - a[0]) || 1), 0, 1); return [1, 2, 3].map(k => a[k] + (b[k] - a[k]) * f); }

export class PartRig {
  constructor(json) {
    this.json = json; const N = json.nodes, up = new Int32Array(N.length).fill(-1); N.forEach((n, i) => (n.children || []).forEach(c => { up[c] = i; })); this.up = up;
    this.names = N.map(n => n.name || ''); this.t0 = N.map(n => n.translation || [0, 0, 0]);
    this.abs = new Array(N.length); const abs = (i) => this.abs[i] || (this.abs[i] = up[i] < 0 ? this.t0[i] : add(this.t0[i], abs(up[i]))); N.forEach((_, i) => abs(i));
    this.order = []; const seen = new Set(), visit = (i) => { if (seen.has(i)) return; if (up[i] >= 0) visit(up[i]); seen.add(i); this.order.push(i); }; N.forEach((_, i) => visit(i));
    this.pv = N.map(n => { const p = n.extras && n.extras.pivot; if (!p) return null; if (p.axes) return p; const q = { ...p }; for (const k of ['travel', 'A', 'B0', 'K0', 'bend']) if (p[k]) q[k] = model2gl(p[k]); return q; });
    this.nodes = this.order.filter(i => this.pv[i]); this.flapMax = Math.max(0, ...this.nodes.filter(i => this.pv[i].kind === 'flap').map(i => this.pv[i].lever || this.pv[i].max || 0));
    this.braces = this.nodes.filter(i => this.pv[i].kind === 'brace' && this.pv[i].role === 'upper').map(i => ({ i, lo: this.nodes.find(j => up[j] === i && this.pv[j].kind === 'brace'), gear: this.names.indexOf(this.pv[i].gear) }))
      .filter(b => b.lo !== undefined && b.gear >= 0);
  }
  info() { return this.nodes.map(i => ({ name: this.names[i], kind: this.pv[i].kind, pivot: this.pv[i] })); }
  /** angle (deg) and shift of one node */
  motion(i, s, seq) {
    const p = this.pv[i], r = (v, [lo, hi]) => v >= 0 ? v * hi : -v * lo;
    switch (p.kind) {
      case 'flap': { const top = p.max || 40, d = clamp((s.flapShare != null ? s.flapShare * this.flapMax : s.flap || 0) * top / (p.lever || top), 0, top); return [d, p.path ? pathAt(p.path, d) : p.travel ? p.travel.map(v => v * d / top) : null]; }
      case 'gear': return [(p.retract || 0) * seq.leg];
      case 'gear_door': return [(p.open || 0) * (seq[(p.seq || (p.rest ? 'down' : 'transit')) === 'down' ? 'doorDown' : 'door'] - (p.rest || 0))];
      case 'spoiler': return [(p.open || 0) * clamp(s.spoiler || 0, 0, 1)];
      case 'wheel': return [(s.wheelS ?? s.roll ?? 0) / p.r / DEG];
      case 'steer': return [(s.steer || 0) * (1 - clamp(seq.leg / 0.05, 0, 1))];                 // centred as soon as the leg leaves its lock
      case 'spin': return [(s.spin || 0) / DEG];
      case 'pitch': return [clamp(s.bladePitch || 0, p.reverse ?? -90, p.feather ?? 90)];
      case 'rotor': return [(s.rotor || 0) * (p.ratio || 1) / DEG];
      case 'blade_flap': { const k = s.rotorK || 0; return [-((p.cone || 0) + (p.droop || 0)) * k * k]; }   // built hanging: from droop at rest to the cone at speed
      case 'aileron': return [r(-(p.sign ?? 1) * clamp(s.aileron || 0, -1, 1), p.range || [-20, 15])];
      case 'elevator': return [r(-clamp(s.elevator || 0, -1, 1), p.range || [-20, 15])];
      case 'rudder': return [r(clamp(s.rudder || 0, -1, 1), p.range || [-25, 25])];
      case 'trim': return [clamp(s.trim || 0, ...(p.range || [-15, 15]))];
      default: return [0];
    }
  }
  local(state = {}) { return this._solve(state).out; }
  world(state = {}) { const { W } = this._solve(state); return this.names.map((_, i) => W(i)); }
  _solve(s) {
    const seq = gearSequence(s.gear ?? 1), L = new Array(this.names.length), M = [], deg = {}, out = [];
    const W = (i) => M[i] || (M[i] = this.up[i] < 0 ? L[i] || mat(this.t0[i], [0, 0, 0, 1]) : mul(W(this.up[i]), L[i] || mat(this.t0[i], [0, 0, 0, 1])));
    const set = (i, d, tr) => { deg[i] = d; const t = tr ? add(this.t0[i], tr) : this.t0[i].slice(), q = axisQuat(this.pv[i].axis, d * DEG); L[i] = mat(t, q); out.push({ node: i, name: this.names[i], t, q }); };
    for (const i of this.nodes) { const p = this.pv[i]; if (p.kind === 'brace') continue;
      if (p.kind === 'tab') { let j = this.up[i]; while (j >= 0 && !this.pv[j]) j = this.up[j]; const d = (p.gearing || 0) * (j >= 0 ? deg[j] || 0 : 0); set(i, p.range ? clamp(d, ...p.range) : d); } else set(i, ...this.motion(i, s, seq)); }
    for (const b of this.braces) { const p = this.pv[b.i], u = this.up[b.i], x = unit(p.axis);
      const B0 = at(W(b.gear), sub(p.B0, this.abs[b.gear])), B = u >= 0 ? add(back(W(u), B0), this.abs[u]) : B0, K = solveKnee(p.A, B, p.L1, p.L2, x, p.bend);      // in the frame of what carries the brace
      const a1 = turn(sub(p.K0, p.A), sub(K, p.A), x), a2 = turn(sub(p.B0, p.K0), sub(B, K), x); set(b.i, a1 / DEG); set(b.lo, (a2 - a1) / DEG); }
    return { out, W };
  }
}

// ---------------------------------------------------------------- time rules [inf]
export const GEAR_S = 6;                 // s for a whole gear cycle (hwd3d); airliners take longer: give your own rate to stepToward
const DOOR_T = 0.12;                     // share of the cycle in which the doors open, and close
/** gear 1 (down) .. 0 (up), moved evenly -> { leg 0 .. 1 of its travel, door: 'transit' doors, doorDown: doors that stay open with the gear down }: doors open, legs swing, doors shut. */
export function gearSequence(gear) { const s = clamp(1 - gear, 0, 1), shut = 1 - ease((s - (1 - DOOR_T)) / DOOR_T); return { leg: ease((s - DOOR_T) / (1 - 2 * DOOR_T)), door: ease(s / DOOR_T) * shut, doorDown: shut }; }
/** A value moved toward its target at an even rate (1 / s up, 1 / s down). */
export const stepToward = (v, target, dt, up, down = up) => target > v ? Math.min(target, v + up * dt) : Math.max(target, v - down * dt);
/** Ground spoilers 0 .. 1 as a pure function of time (s): tDown = touchdown, tIn = the moment they are put away (null: not yet). Rule of sfo3d js/anim/config.js: 0.4 s after touchdown, up in 1.2 s, in over 3 s. */
export function spoilerAt(t, tDown, tIn = null, { delay = 0.4, up = 1.2, down = 3 } = {}) { if (tDown == null) return 0; const v = (q) => clamp((q - tDown - delay) / up, 0, 1); return tIn == null || t < tIn ? v(t) : Math.max(0, v(tIn) - (t - tIn) / down); }
/** Wheels. S = { s: metres rolled, v: m/s } (start with {}), ds = metres the DRAWN aircraft moved along its own axis since the last step. On the ground it cannot slip; in the air the wheels run on (time constant 40 s)
 *  and are braked within a second once the gear moves (rule of sfo3d js/anim/wheelspin.js, solved exactly so that it does not depend on the time step). */
export function wheelStep(S, { ds = 0, ground = true, gear = 1 }, dt) {
  S.s = S.s || 0; S.v = S.v || 0; if (!(dt > 0)) return S; if (ground) { S.s += ds; S.v = ds / dt; return S; }
  const tau = gear < 0.995 ? 1 / 3 : 40, k = Math.exp(-dt / tau); S.s += S.v * tau * (1 - k); S.v *= k; if (gear < 0.995 && Math.abs(S.v) < 0.05) S.v = 0; return S;
}
/** The angle (rad) to draw a wheel at: the true one (s / r) as long as the picture can show it, above that a slow apparent one, as a camera sees it. n = equal openings of the rim, fps = pictures a second.
 *  S.a = apparent angle kept between calls. For a rig: wheelS = wheelAngle(S, r, dt, n, fps) * r, with r and n of the smallest wheel. A wheel of 9 holes and 0.54 m radius is drawn true up to 4.5 m/s at 30 pictures a second. */
export function wheelAngle(S, r, dt, n = 9, fps = 30) { const step = Math.abs(S.v || 0) / r / fps, lim = 0.4 * 2 * Math.PI / n; if (step <= lim) { S.a = (S.s || 0) / r - (S.off || 0); return S.a; } const prev = S.a || 0; S.a = prev + Math.sign(S.v) * 0.12 * lim * fps * dt; S.off = (S.s || 0) / r - S.a; return S.a; }
