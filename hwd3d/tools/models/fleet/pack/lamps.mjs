// The lamp tables of a model file (package B; docs/phase3_fleet_design.md 4.4 "Lamp tables"): computed once here instead of 9-15 s per type in the page.
//
//   bakeLamps(model, opts)       js/aircraft/glb.js lampTables on a converted model (needs its CPU geometry) -> the records of the block; opts { flaps, transit } as there
//   lampsBlock(records)          -> { head, bin }       appendLamps(glbBuffer, block) -> glbBuffer with the block
//   readLamps(g)                 of a parsed .glb -> records | null (async: inflates)       applyLamps(model, records)  what loadModel does instead of calling lampTables
//
// FORMAT. JSON: extensions.HWD_mesh_pack.lamps = { v: 1, NA, NE, off, bytes, raw, list: [{ kind, tables, stride, set, shape }] }.  off / bytes: a zlib stream in the BIN chunk behind the
// geometry stream (today's unpackGLB reads extensions.HWD_mesh_pack.bytes bytes from 0 and never sees it).  `list` is in the order of the tables; `tables` = how many the lamp has, in the
// order js/shaders/sprites.js reads them (glb.js visRun: per flap state its base table [, A, B]); stride 1 or 3; set = the flap settings tabulated.  shape = glb.js lampShape's record: the table is
// drawn in the lamp's own frame, and a frame fitted again in another browser may come out turned (a round lamp has no preferred axis), so the frame travels with it.
// The stream: per table four planes of NA x NE bytes, plane by plane: 0 = share seen with the gear down, 1 = the same gear up minus plane 0, 2 and 3 as they are (glb.js LAMPVIS); every
// plane as the difference to the cell above (mod 256).  In a table of the gear in transit (stride 3) plane 1 is stored as it is.
import zlib from 'node:zlib';
import { GLB } from './common.mjs';

const KEYS = ['c', 'ax', 'h', 'shape', 'geom', 'face', 'mat', 'n', 'cover'];
export async function bakeLamps(model, { flaps = false, transit = false } = {}) {
  const r = await GLB.lampTables(model, { flaps, transit }), out = [];
  for (const [kind, L] of Object.entries(model.lights)) { const o = L && L.occ; if (!o || !o.visRun) continue; out.push({ kind, stride: o.visRun.stride, set: o.visF ? o.visF.set : [], shape: Object.fromEntries(KEYS.map(k => [k, o[k]])), tables: o.visRun.tables }); }
  return { records: out, ms: r.ms, rays: r.rays };
}
const planes = (T, A, i, enc) => { const { NA, NE, data } = T, n = NA * NE, base = i % 3 === 0 || !A.wide;
  for (let c = 0; c < 4; c++) for (let q = 0; q < n; q++) { const o = A.o + c * n + q, up = q >= NA ? A.raw[o - NA] : 0;
    // (enc: A.raw holds the plain planes first and is differenced afterwards, from the end)
    if (enc) A.raw[o] = (data[q * 4 + c] - (c === 1 && base ? data[q * 4] : 0)) & 255; else { A.raw[o] = (A.raw[o] + up) & 255; data[q * 4 + c] = (A.raw[o] + (c === 1 && base ? data[q * 4] : 0)) & 255; } }
  if (enc) for (let c = 3; c >= 0; c--) for (let q = n - 1; q >= NA; q--) { const o = A.o + c * n + q; A.raw[o] = (A.raw[o] - A.raw[o - NA]) & 255; }
  A.o += 4 * n; };
export function lampsBlock(records) {
  if (!records.length) return null; const { NA, NE } = records[0].tables[0], nt = records.reduce((s, r) => s + r.tables.length, 0), A = { raw: new Uint8Array(nt * NA * NE * 4), o: 0, wide: false };
  for (const r of records) { A.wide = r.stride === 3; r.tables.forEach((T, i) => { if (T.NA !== NA || T.NE !== NE) throw new Error('lamp tables of different sizes'); planes(T, A, i, true); }); }
  const num = (v) => (Array.isArray(v) ? v.map(num) : typeof v === 'number' ? +v.toFixed(7) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, num(x)])) : v);
  return { bin: zlib.deflateSync(A.raw, { level: 9, memLevel: 9 }), head: { v: 1, NA, NE, raw: A.raw.length, list: records.map(r => ({ kind: r.kind, tables: r.tables.length, stride: r.stride, set: r.set, shape: num(r.shape) })) } };
}
export function appendLamps(buf, block) {
  if (!block) return buf; const { json, bin } = GLB.parseGLB(buf), X = json.extensions[GLB.PACK], end = X.bytes + (4 - X.bytes % 4) % 4, geo = Buffer.from(bin.subarray(0, end)); if (geo.length < end) throw new Error('BIN chunk shorter than its stream');
  X.lamps = { ...block.head, off: end, bytes: block.bin.length }; let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
  const body = Buffer.concat([geo, block.bin, Buffer.alloc((4 - block.bin.length % 4) % 4)]), h = Buffer.alloc(20), h2 = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + body.length, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16); h2.writeUInt32LE(body.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, js, h2, body]);
}
export async function readLamps(g) {
  const X = g.json.extensions && g.json.extensions[GLB.PACK], B = X && X.lamps; if (!B) return null; if (B.v !== 1) throw new Error('lamps block version ' + B.v);
  const raw = new Uint8Array(await new Response(new Blob([g.bin.subarray(B.off, B.off + B.bytes)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); if (raw.length !== B.raw) throw new Error('lamps block: length');
  const A = { raw, o: 0, wide: false }; return B.list.map(r => { A.wide = r.stride === 3; const tables = Array.from({ length: r.tables }, (_, i) => { const T = { NA: B.NA, NE: B.NE, data: new Uint8Array(B.NA * B.NE * 4) }; planes(T, A, i, false); return T; }); return { kind: r.kind, stride: r.stride, set: r.set, shape: r.shape, tables }; });
}
/** The fields glb.js lampTables sets (vis, visF, visG, visRun) and the shape they were cast in, on the lights of a converted model. */
export function applyLamps(model, records) {
  let n = 0; for (const r of records) { const L = model.lights[r.kind]; if (!L) continue; const o = L.occ = { ...(L.occ || {}), ...r.shape }, per = r.stride, base = r.tables.filter((_, i) => i % per === 0);
    o.vis = base[0]; o.visF = base.length > 1 ? { set: r.set, tables: base.slice(1), dmax: null } : null; o.visG = per === 3 ? { n: GLB.LAMPVIS.GEARN, tables: base.map((_, f) => [r.tables[f * 3 + 1], r.tables[f * 3 + 2]]), dmax: null } : null; o.visRun = { stride: per, tables: r.tables }; n++; }
  return n;
}
