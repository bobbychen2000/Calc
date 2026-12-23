// Reads a converted airliner model (.sfom) in node: positions, normals, zones, triangles with their material, unstretched or as fitted to a type.
import fs from 'node:fs'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { applyStretch } from '../../js/aircraft/stretch.js'; import { typeForIcao, stretchFor, seatType } from '../../js/aircraft/fit.js'; import { TYPES } from '../../js/aircraft/types.js';
export const MODELS = fileURLToPath(new URL('../../../sfo3d/data/models/', import.meta.url)), OWN = fileURLToPath(new URL('../../data/models/', import.meta.url));
/** a model's newest file: 'a320' -> 'a320-r2' (js/live/models.js NEWER, data/models/), else the key itself; and back */
export const newest = (key) => (fs.existsSync(OWN + key + '-r2.sfom') ? key + '-r2' : key), keyOf = (file) => file.replace(/-r2$/, '');
/** -> { key, head, dims, nv, pos, nrm, zone, idx (Uint32, 3 per triangle), triMat (per triangle), T } ; icao: stretch as the app draws that type */
export function readModel(file, icao = null) {   // (file: 'a320' = the file of sfo3d, 'a320-r2' = the newer one of our own)
  const key = keyOf(file), raw = zlib.gunzipSync(fs.readFileSync((file === key ? MODELS : OWN) + file + '.sfom')), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), dv = new DataView(buf), hl = dv.getUint32(8, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, hl))), B = 12 + hl, nv = head.nv, q = head.quant, o = head.offsets;
  const pq = new Uint16Array(buf, B + o.pos, nv * 3), nq = new Int8Array(buf, B + o.nrm, nv * 4), zone = new Uint8Array(buf, B + o.zone, nv).slice(), uq = new Uint16Array(buf, B + o.uv, nv * 2); const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = q.pmin[k] + pq[i * 3 + k] * q.pscale[k]; nrm[i * 3 + k] = nq[i * 4 + k] / 127; } for (let k = 0; k < 2; k++) uv[i * 2 + k] = q.umin[k] + uq[i * 2 + k] * q.uscale[k]; }
  const idx = new Uint32Array(head.idxType === 'u16' ? new Uint16Array(buf, B + o.idx, head.ni) : new Uint32Array(buf, B + o.idx, head.ni)); const triMat = new Int16Array(idx.length / 3);
  for (const d of head.draws) for (let t = d.first / 3; t < (d.first + d.count) / 3; t++) triMat[t] = d.mat;
  const dims = { ...head.dims }; const raw0 = pos.slice(); let T = null; if (icao) { const M = typeForIcao(icao); seatType(M.t, M.m); T = TYPES[M.t]; const st = stretchFor(M.t, M.m); if (st) applyStretch(pos, zone, nv, st, dims, nrm); }
  return { key, file, head, dims, nv, pos, raw: raw0, nrm, uv, zone, idx, triMat, T };
}
/** connected pieces of the triangles after welding the vertices at `tol` (model units): [{ tris: [..], mats, zones, n, bb }] biggest first */
export function pieces(M, tol = 0.004, pos = M.pos, by = null) {
  const w = new Map(), id = new Uint32Array(M.nv); for (let i = 0; i < M.nv; i++) { const k = Math.round(pos[i * 3] / tol) + ',' + Math.round(pos[i * 3 + 1] / tol) + ',' + Math.round(pos[i * 3 + 2] / tol) + (by ? '|' + by(i) : ''); let v = w.get(k); if (v === undefined) w.set(k, v = i); id[i] = v; }
  const p = new Int32Array(M.nv).map((_, i) => i), f = (a) => { while (p[a] !== a) a = p[a] = p[p[a]]; return a; }; const I = M.idx;
  for (let t = 0; t < I.length; t += 3) { const a = f(id[I[t]]); p[f(id[I[t + 1]])] = a; p[f(id[I[t + 2]])] = a; }
  const G = new Map(); for (let t = 0; t < I.length; t += 3) { const r = f(id[I[t]]); let g = G.get(r); if (!g) G.set(r, g = { tris: [], mats: {}, zones: {}, bb: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }); g.tris.push(t / 3); const m = M.triMat[t / 3]; g.mats[m] = (g.mats[m] || 0) + 1; const z = M.zone[I[t]]; g.zones[z] = (g.zones[z] || 0) + 1;
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const v = pos[I[t + k] * 3 + c]; if (v < g.bb[c]) g.bb[c] = v; if (v > g.bb[c + 3]) g.bb[c + 3] = v; } }
  const L = [...G.values()]; for (const g of L) g.n = g.tris.length; return L.sort((a, b) => b.n - a.n);
}
