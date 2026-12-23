// The vertex shader of the imported airliners (js/shaders/aircraft_real.js ACR_VS) and of their wheels and fans (ROT_VS) in node: a model with its parts in a given state.
import { readModel } from './sfom.mjs'; import { gearLegs, gearPivots, ownCorners } from '../../js/live/models.js';
import { findParts, buildRig, legDoors, rigGeom, rigPose, gearCycle, rotorMesh, apply34, PART, PARTS, STILL, GEAR } from '../../js/aircraft/rig.js'; import { stretchFor, typeForIcao } from '../../js/aircraft/fit.js'; import { m4 } from '../../js/math.js'; import { tidyNose } from '../../js/aircraft/flightdeck_tidy.js';
/** reads a model and prepares its rig as js/live/models.js decodeModel does; { split: false }: without the corners of ownCorners, as the file has it (tests) */
export function rigged(key, icao, { split = true } = {}) {
  let M = readModel(key, icao); const extra = new Float32Array(M.nv * 4); for (let i = 0; i < M.nv; i++) extra[i * 4] = M.zone[i]; const legs = M.dims.hasGear ? gearLegs(M.raw, M.zone, extra, M.nv) : null; key = M.key; if (legs) legDoors(key, { pos: M.raw, extra, idx: M.idx });
  const t0 = performance.now(), F = findParts(key, { pos: M.raw, zone: M.zone, extra, nv: M.nv, idx: M.idx, low: M.head.dims.low, head: M.head }), t1 = performance.now(); const T = typeForIcao(icao); const stretch = stretchFor(T.t, T.m);
  M.gearRig = legs ? gearPivots(M.pos, M.zone, extra, M.nv, legs, M.idx) : null; M.rig = buildRig(F, { pos: M.pos, extra, nv: M.nv, idx: M.idx, uv: M.uv, stretch }); tidyNose(M); M.extra = extra; M.find = F; M.ms = [t1 - t0, performance.now() - t1]; M.typeKey = T.t; M.nv0 = M.nv; if (split && M.gearRig) M = ownCorners(M);
  const s = M.T.L / M.dims.L; let P = m4.mul(m4.translate(M.T.xMain, M.dims.hasGear ? -M.dims.low * s : M.T.Hc, 0), m4.scale(s, s, s)); const p = M.dims.hasGear && M.T.fit && M.T.fit.pitch; if (p && p.a) P = m4.mul(P, m4.mul(m4.translate(p.x0, p.y0, 0), m4.mul(m4.rotZ(-p.a), m4.translate(-p.x0, -p.y0, 0)))); M.placement = P; M.scale = s; if (M.rig) M.geom = rigGeom(M.rig, P, T.t); return M;
}
const rot2 = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * x - s * y, s * x + c * y]; };
/** drawn positions of the model in state `st` (rigPose), as ACR_VS; { rotor }: hide the model's own wheels and fans */
export function posed(M, st, { rotor = false, exposure = 0 } = {}) {
  st = { ...STILL, ...st }; const { leg: gt, door } = gearCycle(st.gear), up = st.gear <= 0.001, R = M.gearRig, wells = M.rig.wells, U = rigPose(M.rig, st, { gt, gearRig: R, up, rotor, scale: M.scale, rpm: M.geom.rpm, exposure }, {}), o = new Float32Array(M.nv * 3), f = M.rig.flex;
  for (let i = 0; i < M.nv; i++) {
    let e = M.extra[i * 4]; const pt = Math.floor(e / PART + 0.0005); e -= PART * pt; const zone = Math.floor(e + 0.5), leg = Math.floor((e - zone) * 20 + 0.5); let p = [M.pos[i * 3], M.pos[i * 3 + 1], M.pos[i * 3 + 2]];
    if (pt > 0) { const q = apply34(U.part.subarray(pt * 12, pt * 12 + 12), p); let w = 1; if (pt === PARTS.flexL || pt === PARTS.flexR) w = Math.min(1, Math.max(0, (f[0] - p[1]) / (f[0] - f[1]))); if (pt === PARTS.noseFlex) w = Math.min(1, Math.max(0, (f[2] - p[1]) / (f[2] - f[3]))); p = p.map((x, k) => x + (q[k] - x) * w); }
    const gz = zone === 3 || zone === 4;
    if (gz && (gt > 0.0005 || door > 0.0005)) {
      if (leg === 1) { const [x, y] = rot2(p[0] - R[0], p[1] - R[1], gt * R[4]); p[0] = x + R[0]; p[1] = y + R[1]; }
      else if (leg === 2 || leg === 3) { const sg = leg === 3 ? 1 : -1, [y, z] = rot2(p[1] - R[2], p[2] - R[3] * sg, gt * R[5] * sg); p[1] = y + R[2]; p[2] = z + R[3] * sg; }
      else if (leg === 5 || leg === 6) { if (gt > 0.0005) p = [0, 0, 0]; } else if (leg === 7 || leg === 8) { const sg = leg === 8 ? -1 : 1, a = -door * GEAR.door * sg, [y, z] = rot2(p[1] - R[6], p[2] + R[7] * sg, a); p[1] = y + R[6]; p[2] = z - R[7] * sg; }
    }
    if (up && !M.D && gz && leg !== 4 && leg !== 7 && leg !== 8 && !(wells && (leg === 2 || leg === 3))) p = [0, 0, 0]; o[i * 3] = p[0]; o[i * 3 + 1] = p[1]; o[i * 3 + 2] = p[2];
  }
  return { pos: o, U };
}
/** the wheels and fans drawn anew, in the same state: { pos, idx, kind (per triangle) } ; fast: the fans as discs */
export function posedRotor(M, st, U, { fast = false } = {}) {
  const Q = M.rotor || (M.rotor = rotorMesh(M.rig, M.eng)), n = Q.pos.length / 3, pos = new Float32Array(n * 3), kind = new Int8Array(Q.idx.length / 3);
  for (let i = 0; i < n; i++) { const g = Q.extra[i * 4], k = Q.col[i * 4 + 2], mir = Q.extra[i * 4 + 2] ? -1 : 1, a = U.spin[g * 4] * mir; let p = [Q.pos[i * 3], Q.pos[i * 3 + 1], Q.pos[i * 3 + 2]]; if (k > 3.5 && k < 4.5) { const R = Q.col[i * 4 + 3], u = Q.col[i * 4] * R, v = Q.col[i * 4 + 1] * R * mir, [y, z] = rot2(u, v, a); p[1] += y - u; p[2] += z - v; } if (U.spin[g * 4 + 2] < 0.5 || (fast ? k >= 4 && k < 5 : k >= 5 && k < 6)) p = [NaN, NaN, NaN]; else p = apply34(U.group.subarray(g * 12, g * 12 + 12), p); pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2]; }
  for (let t = 0; t < kind.length; t++) kind[t] = Q.col[Q.idx[t * 3] * 4 + 2]; return { pos, idx: Q.idx, kind };
}
/** the model with its close-up detail joined (js/aircraft/detail_77w.js), as js/live/models.js decodeModel does; { far }: without -> M for posed(), with triTex and the arrays of the drawn mesh */
export async function detailed(M, { far = false } = {}) {
  const { buildDetail, join } = await import('../../js/aircraft/detail_77w.js'), n = M.nv, col = new Float32Array(n * 4), extra = M.extra.slice(), KIND = { paint: 0, glass: 1, metal: 2, dark: 3, light: 4 }, tex = new Int16Array(M.idx.length / 3);
  for (let t = 0; t < tex.length; t++) { const m = M.head.mats[M.triMat[t]]; tex[t] = m.tex; for (let c = 0; c < 3; c++) { const v = M.idx[t * 3 + c]; col.set([...m.color, m.white ?? 0.9], v * 4); extra[v * 4 + 1] = KIND[m.kind] + (m.alphaTest ? 8 : 0); extra[v * 4 + 2] = m.rough; extra[v * 4 + 3] = m.metal; } }
  const A = { pos: M.pos, nrm: M.nrm, uv: M.uv, col, extra, idx: M.idx, nv: n, zone: M.zone, find: M.find, rig: M.rig, gear: M.gearRig, tex, dims: M.dims, head: M.head }, t0 = performance.now(), D = buildDetail(A), t1 = performance.now(), J = join(A, D); const idx = [], tt = []; for (const d of J.draws) { const [f, c] = far ? [d.first, d.count] : d.near; for (let i = f; i < f + c; i++) idx.push(J.idx[i]); for (let i = 0; i < c / 3; i++) tt.push(d.tex); }
  return { ...M, ...J, extra: J.extra, idx: new Uint32Array(idx), triTex: tt, D, ms: [t1 - t0, performance.now() - t1] };
}
