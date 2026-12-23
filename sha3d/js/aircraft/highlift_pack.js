// The wing cut into flaps, slats, spoilers and fairings (js/aircraft/highlift.js) as this app uses it: cut once in node (tools/aircraft/build_highlift.mjs) into data/highlift/<model>.bin, because the
// cut takes 1 to 3 s of processor time per model; here the file is written and read and joined to the mesh that is drawn. Pure arithmetic (no WebGL, no fetch): js/live/models.js liftOf, tests in node.
// The corners of the model keep their numbers (0 .. nv0 - 1) and their places, so gear, fans, lamps and textures go on working; the new ones follow them, take part in the same stretch
// and move by the part numbers of js/aircraft/rig.js (liftPose), which the vertex shader knows already.
import { applyStretch } from './stretch.js'; import { hlSurf, rigHighLift } from './highlift.js'; import { PART, PARTS } from './rig.js';
const pad4 = (n) => (n + 3) & ~3, KIND = { paint: 0, glass: 1, metal: 2, dark: 3, light: 4 };   // (js/live/models.js KIND)
/** which part number the surface s (1 ..) of the cut gets: the numbers of the 777's own flaps, slats and spoilers, which no other model uses */
export const partOf = (s) => PARTS.mainL + s - 1;
/** M: the file's mesh { nv, idx, draws, mats, head }, C: cutHighLift(key, M) -> bytes: 'SHAL', length of the header, header (JSON), arrays (little endian) */
export function packLift(key, M, C) {
  const nv0 = M.nv, n = C.nv - nv0, q = M.head.quant, nt = M.idx.length / 3, tri = (I, t) => I[t] + ',' + I[t + 1] + ',' + I[t + 2], matOf = new Int32Array(nt); for (const d of M.draws) for (let t = d.first / 3; t < (d.first + d.count) / 3; t++) matOf[t] = d.mat;
  // per material: which of its old triangles stay (they come first and in their old order), then the new ones
  const keep = new Uint8Array(Math.ceil(nt / 8)), fresh = [], draws = []; for (const d of C.draws) { let i = d.first; const e = d.first + d.count; for (let t = 0; t < nt && i < e; t++) if (matOf[t] === d.mat && tri(M.idx, t * 3) === tri(C.idx, i)) { keep[t >> 3] |= 1 << (t & 7); i += 3; } const c = e - i; for (; i < e; i++) { if (C.idx[i] < nv0) throw new Error(key + ': a new triangle uses an old corner'); fresh.push(C.idx[i] - nv0); } draws.push([d.mat, c]); }
  const pos = new Uint16Array(n * 3), nrm = new Int8Array(n * 3), uv = new Uint16Array(n * 2), surf = new Uint8Array(n), clip = (x, a, b) => Math.min(b, Math.max(a, Math.round(x)));
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = clip((C.pos[(nv0 + i) * 3 + k] - q.pmin[k]) / q.pscale[k], 0, 65535); nrm[i * 3 + k] = clip(C.nrm[(nv0 + i) * 3 + k] * 127, -127, 127); } for (let k = 0; k < 2; k++) uv[i * 2 + k] = clip((C.uv[(nv0 + i) * 2 + k] - q.umin[k]) / q.uscale[k], 0, 65535); surf[i] = hlSurf(C.zone[nv0 + i] + C.code[nv0 + i]); }
  const rel = (o) => Object.fromEntries(Object.entries(o).map(([k, i]) => [k, i - nv0])), S = C.surfaces.map(s => ({ side: s.side, cls: s.cls, el: s.el, parent: s.parent, nU: s.nU, chord: s.chord, ref: rel(s.ref), prof: s.prof.map(i => i - nv0) }));
  const wide = n > 65535, idx = wide ? Uint32Array.from(fresh) : Uint16Array.from(fresh), A = [pos, uv, idx, nrm, surf, keep], at = []; let o = 0; for (const a of A) { at.push(o); o += pad4(a.byteLength); }
  const head = new TextEncoder().encode(JSON.stringify({ key, v: 1, nv0, ni0: M.idx.length, n, ni: fresh.length, wide, draws, mats: C.mats.slice(M.mats.length).map(({ kind, color, tex, rough, metal, white }) => ({ kind, color, tex, rough, metal, white })), nMats: M.mats.length, surfaces: S, at, src: 'inf' })), B = 8 + pad4(head.length), out = new Uint8Array(B + o);
  out.set([83, 72, 65, 76]); new DataView(out.buffer).setUint32(4, head.length, true); out.set(head, 8); A.forEach((a, i) => out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), B + at[i])); return out;
}
/** the arrays of such a file */
export function readLift(buf) {
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x4c414853) throw new Error('not a flap file'); const hl = dv.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), B = 8 + pad4(hl), n = h.n, [p, u, i, m, s, k] = h.at;
  return { ...h, pos: new Uint16Array(buf, B + p, n * 3), uv: new Uint16Array(buf, B + u, n * 2), idx: h.wide ? new Uint32Array(buf, B + i, h.ni) : new Uint16Array(buf, B + i, h.ni), nrm: new Int8Array(buf, B + m, n * 3), surf: new Uint8Array(buf, B + s, n), keep: new Uint8Array(buf, B + k, Math.ceil(h.ni0 / 24)) };
}
/**
 * H: readLift; F: the model's file { head, pos (not stretched), zone, idx }; D: the arrays of the drawn mesh { pos, nrm, uv, col, extra }, its first head.nv corners are the file's; stretch: as drawn;
 * split: js/live/models.js splitGearRoles, for a model with its own gear
 * -> { pos, nrm, uv, col, extra, zone, idx, nv, draws: [{ tex, first, count }], hl: { n, data } the hinges and travels (liftPose) }
 */
export function joinLift(H, F, D, stretch, split = null) {
  const { head } = F, nv0 = head.nv, n = H.n, nv = nv0 + n, q = head.quant; if (H.nv0 !== nv0 || H.ni0 !== F.idx.length || H.nMats !== head.mats.length) throw new Error('the flap file of ' + H.key + ' belongs to another model file (node tools/aircraft/build_highlift.mjs)');
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 4), extra = new Float32Array(nv * 4), zone = new Uint8Array(nv); zone.set(F.zone.subarray(0, nv0)); pos.set(F.pos.subarray(0, nv0 * 3));
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[(nv0 + i) * 3 + k] = q.pmin[k] + H.pos[i * 3 + k] * q.pscale[k]; nrm[(nv0 + i) * 3 + k] = H.nrm[i * 3 + k] / 127; } for (let k = 0; k < 2; k++) uv[(nv0 + i) * 2 + k] = q.umin[k] + H.uv[i * 2 + k] * q.uscale[k]; }
  if (stretch) applyStretch(pos, zone, nv, stretch, { ...head.dims });   // (all corners together: some of its steps measure the whole model)
  const surfaces = H.surfaces.map(s => ({ ...s, ref: Object.fromEntries(Object.entries(s.ref).map(([k, i]) => [k, i + nv0])), prof: s.prof.map(i => i + nv0) })), hl = rigHighLift({ surfaces }, pos, H.key); if (partOf(hl.n) >= PARTS.elevL) throw new Error(H.key + ': more surfaces than part numbers');
  pos.set(D.pos.subarray(0, nv0 * 3)); nrm.set(D.nrm.subarray(0, nv0 * 3)); uv.set(D.uv.subarray(0, nv0 * 2)); col.set(D.col.subarray(0, nv0 * 4)); extra.set(D.extra.subarray(0, nv0 * 4));
  const mats = head.mats.concat(H.mats), matOf = new Int32Array(F.idx.length / 3); for (const d of head.draws) for (let t = d.first / 3; t < (d.first + d.count) / 3; t++) matOf[t] = d.mat;
  const old = new Map(); for (let t = 0; t < matOf.length; t++) if (H.keep[t >> 3] >> (t & 7) & 1) { let L = old.get(matOf[t]); if (!L) old.set(matOf[t], L = []); L.push(t); }
  const by = new Map(); let a = 0, total = 0; for (const [m, c] of H.draws) { const M = mats[m], tex = M.tex >= 0 ? M.tex : -1, L = old.get(m) || []; if (!by.has(tex)) by.set(tex, []); by.get(tex).push({ M, L, a, c }); a += c; total += L.length * 3 + c; }
  const idx = new Uint32Array(total), draws = []; let w = 0; for (const [tex, list] of by) { const first = w; for (const { M, L, a, c } of list) { for (const t of L) { idx[w++] = F.idx[t * 3]; idx[w++] = F.idx[t * 3 + 1]; idx[w++] = F.idx[t * 3 + 2]; }
    for (let i = a; i < a + c; i++) { const v = nv0 + H.idx[i], s = H.surf[v - nv0]; idx[w++] = v; col[v * 4] = M.color[0]; col[v * 4 + 1] = M.color[1]; col[v * 4 + 2] = M.color[2]; col[v * 4 + 3] = M.white ?? 0.9; extra[v * 4] = s ? PART * partOf(s) : 0; extra[v * 4 + 1] = (KIND[M.kind] ?? 0) + (M.alphaTest ? 8 : 0); extra[v * 4 + 2] = M.rough; extra[v * 4 + 3] = M.metal; } } draws.push({ tex, first, count: w - first }); }
  const o = { pos, nrm, uv, col, extra, idx, nv, draws, hl: { n: hl.n, data: hl.data } }, add = split ? split(extra, idx, nv) : []; if (!add.length) return o;
  for (const [k, m] of [['pos', 3], ['nrm', 3], ['uv', 2], ['col', 4], ['extra', 4]]) { const A = o[k], B = (o[k] = new Float32Array(A.length + add.length * m)); B.set(A); add.forEach(([i], j) => { for (let c = 0; c < m; c++) B[A.length + j * m + c] = A[i * m + c]; }); }
  add.forEach(([, x], j) => { o.extra[(nv + j) * 4] = x; }); o.nv = nv + add.length; return o;
}
