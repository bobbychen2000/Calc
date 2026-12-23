// A model file (data/models/<key>.sfom) decoded in node as js/aircraft/highlift.js cutHighLift takes it (tests).
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data/models');
export function load(key, dir = process.env.MODELS || DIR) {
  let b = fs.readFileSync(path.join(dir, key + '.sfom')); if (b[0] === 0x1f) b = zlib.gunzipSync(b);
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), dv = new DataView(ab), hl = dv.getUint32(8, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 12, hl))), B = 12 + hl, o = h.offsets, q = h.quant, nv = h.nv;
  const pq = new Uint16Array(ab, B + o.pos, nv * 3), nq = new Int8Array(ab, B + o.nrm, nv * 4), uq = new Uint16Array(ab, B + o.uv, nv * 2), zone = new Uint8Array(ab, B + o.zone, nv).slice(), pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = q.pmin[k] + pq[i * 3 + k] * q.pscale[k]; nrm[i * 3 + k] = nq[i * 4 + k] / 127; } uv[i * 2] = q.umin[0] + uq[i * 2] * q.uscale[0]; uv[i * 2 + 1] = q.umin[1] + uq[i * 2 + 1] * q.uscale[1]; }
  return { key, pos, nrm, uv, zone, idx: h.idxType === 'u16' ? new Uint16Array(ab, B + o.idx, h.ni).slice() : new Uint32Array(ab, B + o.idx, h.ni).slice(), nv, draws: h.draws, mats: h.mats, dims: h.dims, head: h };
}
