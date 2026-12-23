// Shared pieces of the fleet packer (package B, docs/phase3_fleet_design.md 1.1 / 4.4): where the mesh tools live, file helpers, level rules, posing.
//
//   BASE              the hwd3d tree whose glbpack.mjs, glb.js, kinematics.js, models.js and dev viewer are used: this one once the renderer update is merged into it. Until then a COPY of
//                     the working copy out/fleet/wtP/hwd3d (tools/models/pc12/glbpack.mjs, js, dev, data), made once in out/fleet/build/B/base, because others change the original while
//                     we run; --refresh (or deleting the directory) takes a new one. One resolver for every module, so that writer, reader and viewer always belong together
//   G, GLB, KIN       tools/models/pc12/glbpack.mjs, js/aircraft/glb.js, js/aircraft/kinematics.js of BASE          MODELS()  js/aircraft/models.js of BASE
//   meshopt()         meshoptimizer 0.22.0 (offline tool, nothing of it is in a file): out/npm, the PC-12 importer's place (npm pack), or --meshopt=<package dir>
//   LEVELS            the level table of design 4.1 (names, lod number in the file, error, kept pivot kinds)
//   splitLevels(g)    an unpacked .glb -> { lod: AircraftModel }: one model per level, all in the frame of level 0
//   Pose              js/aircraft/kinematics.js Kinematics + the kinds and fields it does not know yet (rotor, blade_flap, spoiler: design 2.3; wheel, a flap's `path` and `lever`: ADOPT 1, 2, 6)
//   tailPoint(m)      the point that touches the ground first when the nose comes up: frame.tail of the packed meta
//   drawnPoses(m)     the poses the app draws, as far as the model's pivots allow them (design 5.3)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..'), FLEET = path.join(HWD, 'tools/models/fleet');
export const BUILD = path.join(HWD, 'out/fleet/build'), PACKED = path.join(HWD, 'out/fleet/pack'), SHIPPED = path.join(HWD, 'js/aircraft/models/fleet');
const WT = path.join(HWD, 'out/fleet/wtP/hwd3d'), COPY = path.join(BUILD, 'B/base'), KEY = 'tools/models/pc12/glbpack.mjs', TREES = [HWD, WT];
function base() {
  if (fs.existsSync(path.join(HWD, KEY))) return HWD; if (process.argv.includes('--refresh')) fs.rmSync(COPY, { recursive: true, force: true }); if (fs.existsSync(path.join(COPY, KEY))) return COPY;
  if (!fs.existsSync(path.join(WT, KEY))) throw new Error(`${KEY} is neither in this tree nor in out/fleet/wtP/hwd3d`); const tmp = COPY + '.' + process.pid; for (const f of [KEY, 'js', 'dev', 'data']) fs.cpSync(path.join(WT, f), path.join(tmp, f), { recursive: true });
  try { fs.renameSync(tmp, COPY); } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); if (!fs.existsSync(path.join(COPY, KEY))) throw e; } return COPY;   // (another process was faster)
}
export const BASE = base();
const from = (rel) => import(pathToFileURL(path.join(BASE, rel)).href);
export const G = await from('tools/models/pc12/glbpack.mjs'), GLB = await from('js/aircraft/glb.js'), KIN = await from('js/aircraft/kinematics.js');
export const MODELS = () => from('js/aircraft/models.js');

export const args = process.argv.slice(2);
export const opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; }, flag = (k) => args.includes('--' + k), words = () => args.filter(a => !a.startsWith('--'));
export const sha = (b) => crypto.createHash('sha256').update(typeof b === 'string' ? fs.readFileSync(b) : b).digest('hex');
export const rel = (f) => path.relative(HWD, f), json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const T0 = Date.now(); export const say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1).padStart(6) + 's', ...a);
export const stem = (type) => type.toLowerCase().replace(/^_/, '');   // file name of a type: tools/models/fleet/build.py drops a leading '_'

export const MESHOPT = '0.22.0';
export async function meshopt() {
  const at = [opt('meshopt'), ...TREES.map(d => path.join(d, `out/npm/meshoptimizer-${MESHOPT}/package`)), path.join(HWD, `out/fleet/ref/npm/meshoptimizer-${MESHOPT}/package`)].filter(Boolean).find(d => fs.existsSync(path.join(d, 'meshopt_simplifier.module.js')));
  if (!at) throw new Error(`meshoptimizer ${MESHOPT} not found (tools/models/pc12/import_pc12.mjs header: npm pack)`);
  if (json(path.join(at, 'package.json')).version !== MESHOPT) throw new Error('meshoptimizer version');
  const mo = (f) => import(pathToFileURL(path.join(at, f)).href), { MeshoptSimplifier: S } = await mo('meshopt_simplifier.module.js'), { MeshoptEncoder: E } = await mo('meshopt_encoder.module.js'); await S.ready; await E.ready; return { S, E };
}

// ---------------------------------------------------------------- levels (design 4.1)
// wires: metres; pieces thinner than this (simplify.mjs thickness: an eighth of a pixel and less) are left out, and out of the comparison of outlines with L0
// lod: the number in the file. 0-2 as js/aircraft/glb.js reads them today; 3 belongs to the line strips the renderer update is adding (glbpack.mjs `lines`), so L2 and L3 are 4 and 5. error: metres. px: metres per pixel where the level begins to be drawn.
// keep: pivot kinds that stay movers; every other part merges into its nearest kept ancestor, never straight into the body. L3 takes the builder's far shapes, which name
// the mover they ride on, so it may keep any kind the builder used there
export const LEVELS = {
  L0: { lod: 0, error: 0.00025, px: 0, silhouette: null }, L1: { lod: 1, error: 0.0015, px: 0.025, silhouette: 0.003 },
  S0: { lod: 2, error: 0.004, px: 0, silhouette: null, keep: null }, L2: { lod: 4, error: 0.008, px: 0.08, silhouette: 0.008, wires: 0.01, keep: null }, L3: { lod: 5, error: 0.040, px: 0.4, silhouette: 0.02, wires: 0.02, keep: null },
};
LEVELS.L2.keep = LEVELS.S0.keep = new Set(['gear', 'gear_door', 'brace', 'flap', 'elevator', 'rudder', 'spoiler', 'spin', 'pitch', 'rotor', 'blade_flap']);
LEVELS.L3.keep = new Set(['gear', 'gear_door', 'flap', 'spin', 'pitch', 'rotor', 'blade_flap']);
export const NEW_KINDS = new Set(['rotor', 'blade_flap', 'spoiler', 'wheel']);   // design 2.3, ADOPT 1: not in every kinematics.js yet
export const moves = (pv) => !!pv && (KIN.ANIMATED.has(pv.kind) || NEW_KINDS.has(pv.kind));
// the deflections js/live/aircraft.js controls() reaches (roll +-0.35, yaw +-0.6 taxiing), + the parked elevator (js/aircraft/models.js elevatorDroop 0.54)
export const DRAWN = { roll: 0.35, pitchUp: 0.35, droop: 0.54, yaw: 0.6 };

// ---------------------------------------------------------------- one model per level
// The kinds kinematics.js does not know are handed to it as doors, whose angle Pose sets; `was` keeps the real one. Harmless once it knows them.
const asDoor = (nodes) => { for (const n of nodes) { const pv = n.extras && n.extras.pivot; if (pv && (NEW_KINDS.has(pv.kind) || pv.lever)) n.extras.pivot = { ...pv, kind: 'door', was: pv.kind, open: 1, deg: pv.open }; } };
export const loadOpts = (o = {}) => ({ groundGl: 0, exclude: [], ...o });
/** g: { json, bin | packed } of an unpacked file (await GLB.unpackGLB(buf)); lods: { 0: lod to read as near, 1: as far, 2: as shadow }. */
export function modelOf(g, lods = { 0: 0 }, opts = {}) {
  const J = structuredClone(g.json), P = GLB.PACK, back = new Map(Object.entries(lods).map(([a, b]) => [b, +a]));
  asDoor(J.nodes);
  if (g.packed) for (const m of J.meshes) m.primitives = m.primitives.filter(p => back.has(p.extensions[P].lod || 0)).map(p => { p.extensions[P].lod = back.get(p.extensions[P].lod || 0); return p; });
  J.nodes.forEach(n => { if (n.mesh != null && !J.meshes[n.mesh].primitives.length) delete n.mesh; });
  const m = GLB.convertGLB({ json: J, bin: g.bin, packed: g.packed }, loadOpts(opts));
  for (const p of m.parts) if (p.pivot && p.pivot.was) p.pivot.raw = { ...p.pivot.raw, kind: p.pivot.was };
  return m;
}
/** Every level of an unpacked file as its own AircraftModel in the frame of L0 -> { L0, L1, L2, L3, S0 } (levels the file has). */
export function splitLevels(g, opts = {}) {
  const has = new Set(); for (const m of g.json.meshes) for (const p of m.primitives) has.add((p.extensions && p.extensions[GLB.PACK] && p.extensions[GLB.PACK].lod) || 0);
  const out = {}; let o = opts; for (const [k, L] of Object.entries(LEVELS)) if (has.has(L.lod)) { out[k] = modelOf(g, { 0: L.lod }, o); if (k === 'L0') o = { ...opts, originGl: out.L0.originGl }; }
  return out;
}

// ---------------------------------------------------------------- posing
/** Shift of a flap path [[deg, tx, ty, tz], ...] (model axes: aft, starboard, up) at an angle -> local frame (forward, up, starboard). */
function pathAt(P, deg) { let i = 1; while (i < P.length - 1 && P[i][0] < deg) i++; const a = P[i - 1], b = P[i], f = Math.min(1, Math.max(0, (deg - a[0]) / ((b[0] - a[0]) || 1))), [x, y, z] = [1, 2, 3].map(k => a[k] + (b[k] - a[k]) * f); return [-x, z, y]; }
/** pose(state): state of kinematics.js + { tailAng, rotorK (0..1 share of running speed), spoiler (0..1), rolled (metres rolled forward: the wheels), steer (false: the nose wheel stays straight) } -> matrices per part. */
export class Pose {
  constructor(model) { this.model = model; this.kin = new KIN.Kinematics(model); this.doors = model.parts.filter(p => p.pivot && p.pivot.was); this.paths = model.parts.filter(p => p.pivot && p.pivot.kind === 'flap' && p.pivot.path); }
  pose(s = {}) {
    const doors = { ...(s.doors || {}) }, k = s.rotorK || 0, st = this.steers || (this.steers = this.model.parts.filter(p => p.pivot && p.pivot.kind === 'steer').map(p => [p.pivot, p.pivot.pedal_deg]));
    for (const p of this.doors) { const v = p.pivot; doors[p.id] = 1; v.open = v.was === 'rotor' ? (v.role === 'tail' ? s.tailAng || 0 : s.rotorAng || 0) : v.was === 'spoiler' ? (v.deg || 0) * Math.PI / 180 * (s.spoiler || 0) : v.was === 'wheel' ? (s.rolled || 0) / v.r : v.was === 'flap' ? Math.min(1, Math.max(0, s.flaps || 0) / v.lever) * v.max * Math.PI / 180 : -(v.cone + v.droop) * k * k * Math.PI / 180; }   // (a blade is built hanging by its droop: lib/rotor.py)
    for (const [v, d] of st) v.pedal_deg = s.steer === false ? 0 : d;
    for (const { pivot: v } of this.paths) { const f = Math.min(v.max, Math.max(0, s.flaps || 0)); v.travel = f > 0 ? pathAt(v.raw.path, f).map(q => q * v.max / f) : [0, 0, 0]; }   // (kinematics.js adds travel x f / max)
    return this.kin.pose({ ...s, doors });
  }
}
const kindOf = (p) => p.pivot && (p.pivot.was || p.pivot.kind);
/** { d, h } metres: behind and above the main wheels' contact, the point with the smallest atan2(h, d), i.e. what touches the ground first when the nose comes up (rest height); without gear, propeller,
 *  rotors and fittings that give way (of the `detail` parts only what is steel counts: a tie-down ring).  deg = that angle.  null for a type without tyres. */
export function tailPoint(m) {
  if (!m.contacts) return null; let best = null; const out = (p) => !p || /^(Interior|Landing gear|Propeller|Rotor)$/.test(p.group) || /^(tyre_|wheel_)/.test(p.id);
  for (const g of m.groups) { const p = g.part >= 0 ? m.parts[g.part] : null; if (!g.opaque || g.show === 'air' || out(p)) continue; const d = g.opaque;
    for (let t = 0; t < d.idx.length; t += 3) { const mt = m.materials[d.mat[d.idx[t]]].name; if (/^(seam|rivet_row|strip_grey|light_|lens)/.test(mt) || (p.extras.detail && mt !== 'steel')) continue; for (let c = 0; c < 3; c++) { const v = d.idx[t + c] * 3, x = -d.pos[v], y = d.pos[v + 1]; if (x < 0.5) continue; const a = Math.atan2(y, x); if (!best || a < best.a) best = { a, d: x, h: y, part: p.id }; } } }
  return best && { d: Math.round(best.d * 1000) / 1000, h: Math.round(best.h * 1000) / 1000, deg: Math.round(best.a * 18000 / Math.PI) / 100, part: best.part };
}
/** { name: state } for the poses of design 5.3 that this model can take; needs: the pivot kinds a level must keep for the comparison with L0 to be fair. */
export function drawnPoses(m) {
  const kinds = new Set(m.parts.map(kindOf).filter(Boolean)), flap = Math.max(0, ...m.parts.filter(p => kindOf(p) === 'flap').map(p => p.pivot.max || 0)), out = { rest: { needs: [], air: false } };
  if (kinds.has('gear')) { out.gear_half = { gear: KIN.gearAtLeg(0.5), needs: ['gear'], air: true }; out.gear_up = { gear: 0, needs: ['gear'], air: true }; }
  if (flap) out.flaps_full = { flaps: flap, needs: ['flap'], air: false };
  if (kinds.has('elevator')) out.elevator_droop = { pitch: -DRAWN.droop, needs: ['elevator'], air: false };
  if (kinds.has('rudder')) out.rudder_full = { yaw: 1, steer: false, needs: ['rudder'], air: false };
  if (kinds.has('spoiler')) out.spoilers_open = { spoiler: 1, needs: ['spoiler'], air: false };
  if (kinds.has('rotor')) out.rotor_turned = { rotorAng: 1.0, tailAng: 0.7, needs: ['rotor'], air: false };   // (stopped, off its rest azimuth: a machine that has just run out)
  return out;
}
/** Triangles of a model in a pose -> { T: Float32Array (9 a triangle, local frame), part, mat (rows of m.materials), kind ('opaque' | 'glass') per triangle }.  sel(group key, material, part extras). */
export function posedTriangles(m, state = {}, { sel = () => true, air = false, pose = null, glass = true } = {}) {
  const P = (pose || (m.poser = m.poser || new Pose(m))).pose(state); let n = 0; const L = [];
  for (const g of m.groups) { if (g.show && g.show !== (g.show === 'air' || g.show === 'ground' ? (air ? 'air' : 'ground') : 'slow')) continue;
    for (const [kind, d] of [['opaque', g.opaque], ['glass', glass ? g.glass : null]]) if (d) { L.push([g, kind, d]); n += d.idx.length / 3; } }
  const T = new Float32Array(n * 9), mat = new Uint16Array(n), grp = new Uint16Array(n), isGlass = new Uint8Array(n); let k = 0;
  for (const [g, kind, d] of L) { const M = g.mover >= 0 ? P[g.mover] : null, gi = m.groups.indexOf(g);
    for (let t = 0; t < d.idx.length; t += 3) { const mt = d.mat[d.idx[t]]; if (!sel(m.materials[mt], g, m)) continue; mat[k] = mt; grp[k] = gi; isGlass[k] = kind === 'glass' ? 1 : 0;
      for (let c = 0; c < 3; c++) { const v = d.idx[t + c] * 3, x = d.pos[v], y = d.pos[v + 1], z = d.pos[v + 2], o = k * 9 + c * 3; if (M) { T[o] = M[0] * x + M[4] * y + M[8] * z + M[12]; T[o + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; T[o + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; } else { T[o] = x; T[o + 1] = y; T[o + 2] = z; } } k++; } }
  return { n: k, T: T.subarray(0, k * 9), mat: mat.subarray(0, k), grp: grp.subarray(0, k), isGlass: isGlass.subarray(0, k) };
}
