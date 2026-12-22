// Shared by tools/models/test_gear_rig.mjs and the measuring tools of the landing gear: one aircraft type as triangle sets that move
// (legs, braces, trucks, belly doors) and stand still (skin), in one frame, posed with the app's own functions
// (js/aircraft/gearrig.js, gearmotion.js, model.js gear787), plus three measurements on them:
//   crossings(A, B)      triangles of A that cut triangles of B
//   openArea(scene, st)  plan area (m2) of the belly-door openings that nothing closes, seen from below
//   skin heights         js/live/models.js skinMap
import fs from 'fs'; import zlib from 'zlib';
import { gearLegs, gearPivots, skinMap } from '../../js/live/models.js';
import { applyStretch } from '../../js/aircraft/stretch.js';
import { TYPES } from '../../js/aircraft/types.js';
import { stretchFor, seatType, TYPE_MODEL } from '../../js/aircraft/fit.js';
import { buildGearRig } from '../../js/aircraft/gearrig.js';
import { addWells, hasWell } from '../../js/aircraft/gearwell.js'; import { repairNormals } from '../../js/live/models.js';
import { buildAircraft } from '../../js/aircraft/model.js';
import { legPose, gearSequence, travelPose, partTurn, rotAbout, at, IDENT, LEGS, contact } from '../../js/aircraft/gearmotion.js';
const raw = {};
export function loadModel(key) {
  if (raw[key]) return raw[key];
  let b = fs.readFileSync(new URL(`../../data/models/${key}.sfom`, import.meta.url)); if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), dv = new DataView(ab), hl = dv.getUint32(8, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 12, hl)));
  const B = 12 + hl, nv = head.nv, q = head.quant, o = head.offsets, pq = new Uint16Array(ab, B + o.pos, nv * 3), zone = new Uint8Array(ab, B + o.zone, nv).slice(), pos = new Float32Array(nv * 3), nq = new Int8Array(ab, B + o.nrm, nv * 4), nrm = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) nrm[i * 3 + k] = nq[i * 4 + k] / 127;
  for (let i = 0; i < nv * 3; i++) pos[i] = q.pmin[i % 3] + pq[i] * q.pscale[i % 3];
  const idx = head.idxType === 'u16' ? new Uint16Array(ab, B + o.idx, head.ni).slice() : new Uint32Array(ab, B + o.idx, head.ni).slice();
  return (raw[key] = { head, nv, zone, pos, nrm, idx });
}
/** what decodeModel makes of the gear of model `key` on type `t` */
export function rigModel(t, key) {
  const R = loadModel(key), nv = R.nv, zone = R.zone, pos = R.pos.slice(), extra = new Float32Array(nv * 4), dims = { ...R.head.dims }; for (let i = 0; i < nv; i++) extra[i * 4] = zone[i];
  const legs = dims.hasGear ? gearLegs(pos, zone, extra, nv) : null, st = stretchFor(t, key); if (st) applyStretch(pos, zone, nv, st, dims);
  const G = legs ? gearPivots(pos, zone, extra, nv, legs, R.idx) : null, built = pos.slice(), bones = buildGearRig(key, G, pos, zone, extra, nv, R.idx);
  const nrm = R.nrm.slice(); if (hasWell(key)) repairNormals(pos, nrm, R.idx, nv);
  const W = addWells(key, { pos, nrm, uv: new Float32Array(nv * 2), zone, extra, idx: R.idx, nv, draws: R.head.draws, mats: R.head.mats }, bones);
  return { key, nv: W.nv, nv0: nv, ni0: R.idx.length, zone: W.zone, pos: W.pos, built, idx: W.idx, extra: W.extra, dims, legs, G, bones };
}
/** type `t` as drawn: { unit: metres per unit of the frame, parts: [{ name, kind, tri: Float32Array (9 per triangle, as built), move(pose) }], skin, rig }
 *  kind: 'leg' | 'truck' | 'brace' | 'door' (belly doors) | 'nosedoor' | 'cover' (dark opening on closed skin) | 'static' */
export function gearScene(t) {
  const key = TYPE_MODEL[t]; seatType(t, key); const T = TYPES[t], M = rigModel(t, key), s = T.L / M.dims.L, own = M.dims.hasGear, by = new Map(), skin = [];
  const kindOf = (n) => (/^door/.test(n) ? 'door' : /^n(Front|Rear)/.test(n) ? 'nosedoor' : /^nWell/.test(n) ? 'cover' : /(Br|Lk)\d/.test(n) ? 'brace' : /Truck$/.test(n) || n === 'nSlide' ? 'truck' : 'leg');
  const put = (name, kind, move) => { let p = by.get(name); if (!p) by.set(name, p = { name, kind, tri: [], move }); return p.tri; };
  const place = own ? (i) => [M.pos[i * 3], M.pos[i * 3 + 1], M.pos[i * 3 + 2]] : (i) => [T.xMain + s * M.pos[i * 3], T.Hc + s * M.pos[i * 3 + 1], s * M.pos[i * 3 + 2]];
  const role = (i) => Math.floor((M.extra[i * 4] - M.zone[i]) * 20 + 0.5), bone = (i) => (M.bones ? M.bones.names[Math.floor((M.extra[i * 4] - M.zone[i]) * 2000 + 0.5) % 100] : '');
  const mix = [];
  for (let k = 0; k < M.idx.length; k += 3) {
    const v = [M.idx[k], M.idx[k + 1], M.idx[k + 2]], z = M.zone[v[0]], c = v.flatMap(place);
    if (z !== 3 && z !== 4) { if (k >= M.ni0) put('bay', 'static').push(...c); else if (z !== 8) skin.push(...c); continue; }
    if (role(v[0]) === 4 && !bone(v[0])) { (z === 4 ? put('doorsShut', 'static') : put('fixed', 'static')).push(...c); continue; }
    const b = v.map(bone); if (b[0] === b[1] && b[1] === b[2]) put(b[0], kindOf(b[0]), 'bone').push(...c); else { put('flex', 'leg', 'flex').push(...c); mix.push(b); }   // hoses over two parts
  }
  const parts = [...by.values()]; let rig = M.bones && M.bones.rig;
  if (!own) {
    // doors of the model in metres, procedural legs
    if (rig) rig = { ...rig, doors: rig.doors.map(d => ({ ...d, P: [T.xMain + s * d.P[0], T.Hc + s * d.P[1], s * d.P[2]] })) };
    const A = buildAircraft(t, 1);
    if (A.gearRig) rig = { ...A.gearRig, doors: rig ? rig.doors : [], covers: rig ? rig.covers : [] };
    A.gear.forEach((g, i) => { if (g.rest) return; const P = g.data.pos, tri = []; for (const j of g.data.idx) tri.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]); const n = g.bone || g.kind + i; parts.push({ name: n, kind: g.kind === 'nosedoor' ? 'nosedoor' : g.bone ? kindOf(g.bone) : 'leg', tri, move: g.bone ? 'bone' : 'part', part: g }); });
  }
  for (const p of parts) p.tri = Float32Array.from(p.tri);
  return { t, key, own, s, unit: own ? s : 1, T, M, rig, parts, skin: Float32Array.from(skin), mix };
}
/** m by which the posed parts of the names reach out of the skin below them, at the most (null: none of them there) */
export function outside(S, posed, name) {
  const R = S._skinRays ||= rays(S.skin); let m = null;
  for (const p of posed) if (name.test(p.name)) { const V = p.tri; if (V[0] === V[3] && V[3] === V[6] && V[1] === V[4]) continue; /* put away: one point */ for (let i = 0; i < V.length; i += 9) for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) { const u = a / 4, v = b / 4, c = 1 - u - v, q = [0, 1, 2].map(k => u * V[i + k] + v * V[i + 3 + k] + c * V[i + 6 + k]), h = R(q[0], q[2]); if (h && (m === null || h[0] - q[1] > m)) m = h[0] - q[1]; } }
  return m === null ? null : m * S.unit;
}
/** the legs of the type hanging in the air (null: rigid legs): what they carry with them when they leave "down" */
export const hanging = (S) => (LEGS[S.t] && S.rig && S.rig.main.length ? contact(S.rig, [0, S.unit, 0, 1e3], [0, S.unit, 0, 0], LEGS[S.t]) : null);
/** the state of the gear at `gear` (1 down .. 0 up), leaving "down" with the legs as `carry` says */
export const stateAt = (S, gear, carry = null) => (S.rig ? travelPose(S.rig, gearSequence(gear), carry) : gearSequence(gear));
export function apply(M, tri, out = new Float32Array(tri.length)) { for (let i = 0; i < tri.length; i += 3) { const x = tri[i], y = tri[i + 1], z = tri[i + 2]; out[i] = M[0] * x + M[1] * y + M[2] * z + M[3]; out[i + 1] = M[4] * x + M[5] * y + M[6] * z + M[7]; out[i + 2] = M[8] * x + M[9] * y + M[10] * z + M[11]; } return out; }
/** -> [{ name, kind, tri }] posed */
export function pose(S, st) {
  const { M, short } = S.rig ? legPose(S.rig, st) : { M: {}, short: 0 };
  const list = S.parts.map(p => {
    if (!p.move) return p; if (p.move === 'bone') return { ...p, tri: apply(M[p.name] || IDENT, p.tri) };
    if (p.move === 'part') return { ...p, tri: apply(rotAbout(p.part.pivot, p.part.axis, p.part.angle * partTurn(p.part, st)), p.tri) };
    const o = p.tri.slice(); S.mix.forEach((b, k) => { for (let j = 0; j < 3; j++) { const q = at(M[b[j]] || IDENT, [p.tri[k * 9 + j * 3], p.tri[k * 9 + j * 3 + 1], p.tri[k * 9 + j * 3 + 2]]); o.set(q, k * 9 + j * 3); } }); return { ...p, tri: o };
  });
  return { list, M, short };
}
// ---------------------------------------------------------------- triangle - triangle
function segTri(p, q, T, o) {
  const e1x = T[o + 3] - T[o], e1y = T[o + 4] - T[o + 1], e1z = T[o + 5] - T[o + 2], e2x = T[o + 6] - T[o], e2y = T[o + 7] - T[o + 1], e2z = T[o + 8] - T[o + 2], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, a = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(a) < 1e-12) return false;
  const f = 1 / a, sx = p[0] - T[o], sy = p[1] - T[o + 1], sz = p[2] - T[o + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return false;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) return false;
  const t = f * (e2x * qx + e2y * qy + e2z * qz); return t >= 0 && t <= 1;
}
const cutTri = (A, i, B, j) => { for (let k = 0; k < 3; k++) { const a = i + k * 3, b = i + ((k + 1) % 3) * 3; if (segTri([A[a], A[a + 1], A[a + 2]], [A[b], A[b + 1], A[b + 2]], B, j)) return true; const c = j + k * 3, d = j + ((k + 1) % 3) * 3; if (segTri([B[c], B[c + 1], B[c + 2]], [B[d], B[d + 1], B[d + 2]], A, i)) return true; } return false; };
const boxOf = (T, i, o = []) => { for (let k = 0; k < 3; k++) { o[k] = Math.min(T[i + k], T[i + 3 + k], T[i + 6 + k]); o[k + 3] = Math.max(T[i + k], T[i + 3 + k], T[i + 6 + k]); } return o; };
/** grid index of a triangle set (cell C) for crossings() */
export function gridOf(B, C = 0.4) {
  const g = new Map(), b = []; const box = new Float32Array(B.length / 9 * 6);
  for (let j = 0; j < B.length; j += 9) { boxOf(B, j, b); box.set(b, j / 9 * 6); for (let x = Math.floor(b[0] / C); x <= Math.floor(b[3] / C); x++) for (let y = Math.floor(b[1] / C); y <= Math.floor(b[4] / C); y++) for (let z = Math.floor(b[2] / C); z <= Math.floor(b[5] / C); z++) { const k = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512; let L = g.get(k); if (!L) g.set(k, L = []); L.push(j); } }
  return { g, C, B, box };
}
/** number of pairs (triangle of A, triangle of the grid's set) that cut each other; where: middle of the pairs' boxes is collected */
export function crossings(A, G, where = null) {
  const { g, C, B, box } = G, b = [], seen = new Set(); let n = 0;
  for (let i = 0; i < A.length; i += 9) {
    boxOf(A, i, b); seen.clear();
    for (let x = Math.floor(b[0] / C); x <= Math.floor(b[3] / C); x++) for (let y = Math.floor(b[1] / C); y <= Math.floor(b[4] / C); y++) for (let z = Math.floor(b[2] / C); z <= Math.floor(b[5] / C); z++) {
      const L = g.get((x + 512) * 1048576 + (y + 512) * 1024 + z + 512); if (!L) continue;
      for (const j of L) { if (seen.has(j)) continue; seen.add(j); const q = j / 9 * 6; if (box[q] > b[3] || box[q + 3] < b[0] || box[q + 1] > b[4] || box[q + 4] < b[1] || box[q + 2] > b[5] || box[q + 5] < b[2]) continue; if (cutTri(A, i, B, j)) { n++; if (where) where.push([(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]); } }
    }
  }
  return n;
}
/** vertical ray casts against a triangle set: (x, z) -> [lowest y, highest y] of it there, or null */
export function rays(T, C = 0.3) {
  const g = new Map(); for (let i = 0; i < T.length; i += 9) { const x0 = Math.min(T[i], T[i + 3], T[i + 6]), x1 = Math.max(T[i], T[i + 3], T[i + 6]), z0 = Math.min(T[i + 2], T[i + 5], T[i + 8]), z1 = Math.max(T[i + 2], T[i + 5], T[i + 8]); for (let x = Math.floor(x0 / C); x <= Math.floor(x1 / C); x++) for (let z = Math.floor(z0 / C); z <= Math.floor(z1 / C); z++) { const k = x * 65536 + z; let L = g.get(k); if (!L) g.set(k, L = []); L.push(i); } }
  return (x, z) => { let lo = 1e9, hi = -1e9; for (const i of g.get(Math.floor(x / C) * 65536 + Math.floor(z / C)) || []) { const ax = T[i], az = T[i + 2], bx = T[i + 3], bz = T[i + 5], cx = T[i + 6], cz = T[i + 8], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue; const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w2 = 1 - w0 - w1; if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue; const y = w0 * T[i + 1] + w1 * T[i + 4] + w2 * T[i + 7]; if (y < lo) lo = y; if (y > hi) hi = y; } return hi > -1e8 ? [lo, hi] : null; };
}
// ---------------------------------------------------------------- openings
// lowest surface over each cell of an (x, z) grid
function lowest(sets, C, box) {
  const nx = Math.ceil((box[1] - box[0]) / C), nz = Math.ceil((box[3] - box[2]) / C), H = new Float32Array(nx * nz).fill(1e9);
  for (const T of sets) for (let i = 0; i < T.length; i += 9) {
    const ax = T[i], az = T[i + 2], bx = T[i + 3], bz = T[i + 5], cx = T[i + 6], cz = T[i + 8], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - box[0]) / C)), x1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - box[0]) / C)), z0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - box[2]) / C)), z1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - box[2]) / C));
    for (let u = x0; u <= x1; u++) for (let v = z0; v <= z1; v++) { const x = box[0] + (u + 0.5) * C, z = box[2] + (v + 0.5) * C, w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w2 = 1 - w0 - w1; if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue; const y = w0 * T[i + 1] + w1 * T[i + 4] + w2 * T[i + 7]; if (y < H[u * nz + v]) H[u * nz + v] = y; }
  }
  return { H, nx, nz };
}
/** plan area (m2) under the door pieces (zone 4) of the model where, posed, nothing lies within 0.15 m of the closed door or below it.
 *  drawn(part) = false leaves a part out (the renderers drop the legs, and until 22 Dec 2026 the doors, once the gear is up) */
export function openArea(S, posed, drawn = () => true, C = 0.06) {
  const doors = S.parts.filter(p => p.kind === 'door' || p.name === 'doorsShut').map(p => p.tri); if (!doors.length) return 0;
  const box = [1e9, -1e9, 1e9, -1e9]; for (const T of doors) for (let i = 0; i < T.length; i += 3) { box[0] = Math.min(box[0], T[i]); box[1] = Math.max(box[1], T[i]); box[2] = Math.min(box[2], T[i + 2]); box[3] = Math.max(box[3], T[i + 2]); }
  const D = lowest(doors, C, box), N = lowest([S.skin, ...posed.filter(p => (p.kind === 'door' || p.name === 'doorsShut') && drawn(p)).map(p => p.tri)], C, box); let n = 0;
  for (let i = 0; i < D.H.length; i++) if (D.H[i] < 1e8 && N.H[i] > D.H[i] + 0.15 / S.unit) n++; return n * C * C * S.unit * S.unit;
}
export { skinMap, TYPES };
