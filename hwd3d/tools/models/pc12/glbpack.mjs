// Offline mesh tools of the detailed aircraft models (hwd3d OD5, docs/phase3_models.md section 16). Node only; js/** never imports this.
//   readParts(buf)            a .glb (KHR_mesh_quantization or plain) -> { json, parts: [{ id, extras, node, parent, prims: [prim] }] }
//                             prim = { mat (glTF material index), name, pos (Float64 x 3, glTF scene coordinates at rest), nrm (Float32 x 3), ao (Uint8
//                             x 2 | null: _AO), idx (Uint32) }
//   weld(prims, eps)          vertices of the listed primitives within eps metres of each other are moved to one common position (paint strokes and
//                             skins meet without a gap; the primitives keep their own vertices and normals) -> vertices moved
//   stitch(prims, eps)        closes T-junctions: a welded vertex on an open edge that lies on another open edge (within eps) is put into that
//                             edge's triangle too, so no background shows between two strokes tessellated differently -> vertices added
//   lines(L, opts)            panel lines and door seals: strips of a listed material narrower than maxWidth leave the surface (their triangles take the
//                             neighbouring paint) and become primitives of their own (x.line = width in metres), level 3 of the packed file: drawn by
//                             js/aircraft/detailed.js 'acline', which spreads a strip narrower than a pixel over a pixel -> what was found
//   refine(prims, L)          splits every edge longer than L metres at its middle (both triangles of an edge alike: no crack), so that the per-vertex
//                             ambient light resolves on long triangles -> triangles added
//   merge(prims)              -> one { pos, nrm, ao, mid (material index per vertex), idx }
//   mirrored(prim, h)         see the function
//   simplify(S, m, opts)      meshoptimizer's simplifier (S = MeshoptSimplifier) on a merged mesh: opts { error (metres, absolute), ratio (target
//                             share of the triangles), nw / aw (metres that a change of 1 in the normal / the ambient values counts as), lockBorder }
//   relight(far, near, opts)  gives every triangle of a simplified mesh the corner normals and ambient values that fit the original's best over its
//                             area (least squares): a collapse keeps one vertex of an edge, a fillet or a rounded rim, whose normal would
//                             then shade the large flat triangle beside it
//   split(m)                  a merged mesh -> one primitive per material
//   writePacked(json, parts, opts) -> Buffer    the HWD_mesh_pack .glb (format: js/aircraft/glb.js header; decoder unpackGLB there)
//   bakeAmbient(jobs, occluders, opts)          ambient visibility per vertex by ray casting in worker threads -> fills prim.ao[.. x 2 + 0]
//                             and reports which vertices no ray leaves (hidden from outside)
//   hiddenFaces(jobs, occluders, opts)          -> per primitive which triangles no ray reaches: the vertices alone do not tell (a large disc deep in a nozzle
//                             whose vertices lie outside its wall and under its plug was dropped: one saw through the engine); points on the face are cast too
//   skirt(x, sel, w, sink), outlineRim(L, sel, w, sink)    see the functions
//   overlapShadow(L)          the shadow level's control surfaces made to overlap their slots
//   surfaceHits(tris, rays)   what the first ray hits are: the check that a packed model still has every surface that shows (tools/models/test_models.mjs)
//   bakeWindowLight(prims, walls, opts)         window light of a cabin per vertex -> prim.ao[.. x 2 + 1] (for a model whose source does not bring it: the
//                             SF50; the PC-12's source has its own, pc12/cad/ao.py sky: the same measure)
import zlib from 'node:zlib';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { parseGLB, readAccessor, nodeMatrix, octEncode, PACK, bvhBuild, bvhAny, bvhFirst, BVH_HIT } from '../../../js/aircraft/glb.js';

const mul = (a, b) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
export function readParts(buf) {
  const { json, bin } = parseGLB(buf), nodes = json.nodes, up = new Int32Array(nodes.length).fill(-1); nodes.forEach((n, i) => (n.children || []).forEach(c => { up[c] = i; }));
  const W = []; const world = (i) => W[i] || (W[i] = up[i] >= 0 ? mul(world(up[i]), nodeMatrix(nodes[i])) : nodeMatrix(nodes[i]));
  const partNode = (i) => { while (i >= 0 && !(nodes[i].extras && nodes[i].extras.part)) i = up[i]; return i; };
  const parts = new Map(); nodes.forEach((n, i) => { if (n.extras && n.extras.part) parts.set(i, { id: n.extras.part, extras: n.extras, node: i, parent: partNode(up[i]), at: [world(i)[12], world(i)[13], world(i)[14]], prims: [] }); });
  nodes.forEach((n, i) => { if (n.mesh == null) return; const p = parts.get(partNode(i)); if (!p) throw new Error('a mesh outside every part'); const M = world(i);
    // normals: the upper 3 x 3 is a rotation x per-axis scale; inverse transpose
    const a = M[0], b = M[4], c = M[8], d = M[1], e = M[5], f = M[9], g = M[2], h = M[6], k = M[10], N = [e * k - f * h, f * g - d * k, d * h - e * g, c * h - b * k, a * k - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
    for (const pr of json.meshes[n.mesh].primitives) { if ((pr.mode ?? 4) !== 4) continue; const P = readAccessor(json, bin, pr.attributes.POSITION).data, Q = readAccessor(json, bin, pr.attributes.NORMAL).data, A = pr.attributes._AO != null ? readAccessor(json, bin, pr.attributes._AO) : null, T = pr.attributes.TEXCOORD_0 != null ? readAccessor(json, bin, pr.attributes.TEXCOORD_0).data : null;
      const nv = P.length / 3, pos = new Float64Array(nv * 3), nrm = new Float32Array(nv * 3);
      for (let i3 = 0; i3 < nv * 3; i3 += 3) { const x = P[i3], y = P[i3 + 1], z = P[i3 + 2]; for (let q = 0; q < 3; q++) pos[i3 + q] = M[q] * x + M[4 + q] * y + M[8 + q] * z + M[12 + q];
        const u = Q[i3], v = Q[i3 + 1], w = Q[i3 + 2], X = N[0] * u + N[1] * v + N[2] * w, Y = N[3] * u + N[4] * v + N[5] * w, Z = N[6] * u + N[7] * v + N[8] * w, l = Math.hypot(X, Y, Z) || 1; nrm[i3] = X / l; nrm[i3 + 1] = Y / l; nrm[i3 + 2] = Z / l; }
      p.prims.push({ ...(pr.extras && pr.extras.line ? { line: true } : {}), mat: pr.material, name: json.materials[pr.material].name, pos, nrm, uv: T, ao: A ? Uint8Array.from({ length: nv * 2 }, (_, j) => Math.round(255 * A.data[(j >> 1) * A.size + (j & 1)])) : null, idx: readAccessor(json, bin, pr.indices).data }); } });
  return { json, parts: [...parts.values()] };
}
export const triCount = (prims) => prims.reduce((s, p) => s + p.idx.length / 3, 0);

export function weld(prims, eps) {
  const inv = 1 / eps, grid = new Map(), R = []; let moved = 0;
  for (const p of prims) for (let i = 0; i < p.pos.length; i += 3) {
    const x = p.pos[i], y = p.pos[i + 1], z = p.pos[i + 2], gx = Math.floor(x * inv), gy = Math.floor(y * inv), gz = Math.floor(z * inv); let hit = -1;
    for (let a = -1; a <= 1 && hit < 0; a++) for (let b = -1; b <= 1 && hit < 0; b++) for (let c = -1; c <= 1; c++) { const q = grid.get((gx + a) * 73856093 ^ (gy + b) * 19349663 ^ (gz + c) * 83492791); if (!q) continue;
      for (const j of q) if ((R[j] - x) ** 2 + (R[j + 1] - y) ** 2 + (R[j + 2] - z) ** 2 < eps * eps) { hit = j; break; } if (hit >= 0) break; }
    if (hit >= 0) { if (R[hit] !== x || R[hit + 1] !== y || R[hit + 2] !== z) moved++; p.pos[i] = R[hit]; p.pos[i + 1] = R[hit + 1]; p.pos[i + 2] = R[hit + 2]; }
    else { const k = gx * 73856093 ^ gy * 19349663 ^ gz * 83492791, q = grid.get(k); if (q) q.push(R.length); else grid.set(k, [R.length]); R.push(x, y, z); }
  }
  return moved;
}
export function stitch(prims, eps = 2.5e-4) {
  const id = new Map(), P = [], vid = prims.map(p => { const o = new Int32Array(p.pos.length / 3); for (let i = 0; i < o.length; i++) { const k = p.pos[i * 3] + ',' + p.pos[i * 3 + 1] + ',' + p.pos[i * 3 + 2]; let q = id.get(k); if (q === undefined) { q = P.length; id.set(k, q); P.push([p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]]); } o[i] = q; } return o; });
  const N = P.length, ek = (a, b) => (a < b ? a * N + b : b * N + a), cnt = new Map();
  prims.forEach((p, j) => { const v = vid[j]; for (let t = 0; t < p.idx.length; t += 3) for (let e = 0; e < 3; e++) { const k = ek(v[p.idx[t + e]], v[p.idx[t + (e + 1) % 3]]); cnt.set(k, (cnt.get(k) || 0) + 1); } });
  const CELL = 0.012, h = (x, y, z) => x * 73856093 ^ y * 19349663 ^ z * 83492791, grid = new Map(), open = new Set();
  for (const [k, c] of cnt) if (c === 1) { open.add(Math.floor(k / N)); open.add(k % N); }
  for (const v of open) { const q = h(...P[v].map(x => Math.floor(x / CELL))); const l = grid.get(q); if (l) l.push(v); else grid.set(q, [v]); }
  const on = (a, b) => { const A = P[a], B = P[b], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L = Math.hypot(...d); if (L < 4 * eps) return []; const seen = new Set(), out = [], n = Math.ceil(L / CELL);
    for (let i = 0; i <= n; i++) { const c = [0, 1, 2].map(k => Math.floor((A[k] + d[k] * i / n) / CELL)); for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const v of grid.get(h(c[0] + x, c[1] + y, c[2] + z)) || []) { if (v === a || v === b || seen.has(v)) continue; seen.add(v);
      const w = [P[v][0] - A[0], P[v][1] - A[1], P[v][2] - A[2]], t = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / (L * L); if (t * L < 2 * eps || (1 - t) * L < 2 * eps) continue; if (Math.hypot(w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t) < eps) out.push([t, v]); } }
    return out.sort((x, y) => x[0] - y[0]); };
  let added = 0;
  prims.forEach((p, j) => { const v = vid[j], ins = new Map(); let any = false;   // open edge of this primitive -> the vertices on it
    for (let t = 0; t < p.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = v[p.idx[t + e]], b = v[p.idx[t + (e + 1) % 3]], k = ek(a, b); if (cnt.get(k) !== 1 || ins.has(k)) continue; const l = on(a, b); if (l.length) { ins.set(k, { a, l }); any = true; } }
    if (!any) return; const pos = Array.from(p.pos), nrm = Array.from(p.nrm), ao = p.ao ? Array.from(p.ao) : null, V = Array.from(v), out = [];
    const listOf = (a, b) => { const I = ins.get(ek(V[a], V[b])); return I ? (I.a === V[a] ? I.l : I.l.map(([t, q]) => [1 - t, q]).reverse()) : null; };
    const work = []; for (let t = 0; t < p.idx.length; t += 3) { const [a, b, c] = [p.idx[t], p.idx[t + 1], p.idx[t + 2]]; work.push([a, b, c, listOf(a, b), listOf(b, c), listOf(c, a)]); }
    while (work.length) { let [a, b, c, ab, bc, ca] = work.pop(); if (!ab && !bc && !ca) { out.push(a, b, c); continue; }
      while (!ab) { [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab]; }   // the triangle turned so that ab is an edge to split: a fan from c; only the original edges are ever split
      let last = a, side = ca;
      for (const [t, q] of ab) { const n = V.length, m = [0, 1, 2].map(k => nrm[a * 3 + k] * (1 - t) + nrm[b * 3 + k] * t), l = Math.hypot(...m) || 1; V.push(q); pos.push(...P[q]); nrm.push(m[0] / l, m[1] / l, m[2] / l); if (ao) ao.push(Math.round(ao[a * 2] * (1 - t) + ao[b * 2] * t), Math.round(ao[a * 2 + 1] * (1 - t) + ao[b * 2 + 1] * t)); added++;
        work.push([last, n, c, null, null, side]); last = n; side = null; }
      work.push([last, b, c, null, bc, side]); }
    p.pos = Float64Array.from(pos); p.nrm = Float32Array.from(nrm); if (ao) p.ao = Uint8Array.from(ao); p.idx = Uint32Array.from(out); });
  return added;
}
// L: [{ part (any object with prims), prims }] of one moving group, welded and stitched. names: material names of the candidates; maxWidth: metres.
// A primitive that is a line already (x.line === true: a door seal the builder drew over a strip of paint) only gets its width.
export function lines(L, { names, maxWidth = 0.009, minLength = 0.05, skip = () => false } = {}) {
  const K = (x, i) => x.pos[i * 3] + ',' + x.pos[i * 3 + 1] + ',' + x.pos[i * 3 + 2], found = [], id = new Map(), nid = (k) => { let q = id.get(k); if (q === undefined) id.set(k, q = id.size); return q; };
  const all = L.flatMap(o => o.prims.map(x => ({ o, x }))), V = new Map(); for (const { x } of all) V.set(x, Int32Array.from({ length: x.pos.length / 3 }, (_, i) => nid(K(x, i))));
  const N = id.size, ek = (a, b) => (a < b ? a * N + b : b * N + a), nb = new Map();   // edge -> a triangle of a surface that is no candidate
  const cand = ({ x }) => names.test(x.name) && !skip(x);
  for (const e of all) { const { x } = e; if (x.line || cand(e) || skip(x)) continue; const v = V.get(x); for (let t = 0; t < x.idx.length; t += 3) for (let k = 0; k < 3; k++) nb.set(ek(v[x.idx[t + k]], v[x.idx[t + (k + 1) % 3]]), x); }
  const strip = (x, T, width) => { const re = new Map(), pos = [], nrm = [], ao = x.ao ? [] : null, idx = []; for (const t of T) for (let k = 0; k < 3; k++) { const i = x.idx[t * 3 + k]; let q = re.get(i); if (q === undefined) { q = re.size; re.set(i, q); for (let c = 0; c < 3; c++) { pos.push(x.pos[i * 3 + c]); nrm.push(x.nrm[i * 3 + c]); } if (ao) ao.push(x.ao[i * 2], x.ao[i * 2 + 1]); } idx.push(q); }
    return { mat: x.mat, name: x.name, pos: Float64Array.from(pos), nrm: Float32Array.from(nrm), ao: ao && Uint8Array.from(ao), idx: Uint32Array.from(idx), ...(width ? { line: width } : {}) }; };
  for (const e of all) { const { o, x } = e; if (!(x.line === true || cand(e))) continue; const v = V.get(x), nt = x.idx.length / 3, up = Int32Array.from({ length: nt }, (_, i) => i), root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, E = new Map(), P = (i) => [x.pos[i * 3], x.pos[i * 3 + 1], x.pos[i * 3 + 2]];
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = x.idx[t * 3 + k], b = x.idx[t * 3 + (k + 1) % 3]; if (v[a] === v[b]) continue; const key = ek(v[a], v[b]), q = E.get(key); if (q) { q.n++; up[root(t)] = root(q.t); } else E.set(key, { n: 1, t, L: Math.hypot(...P(a).map((c, i) => c - P(b)[i])) }); }
    const C = new Map(); for (let t = 0; t < nt; t++) { const r = root(t); let c = C.get(r); if (!c) C.set(r, c = { T: [], A: 0, B: 0 }); c.T.push(t); const [a, b, d] = [0, 1, 2].map(k => P(x.idx[t * 3 + k])), u = b.map((q, i) => q - a[i]), w = d.map((q, i) => q - a[i]); c.A += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; }
    for (const q of E.values()) if (q.n === 1) C.get(root(q.t)).B += q.L;
    const keep = [], out = [];
    for (const c of C.values()) { const width = Math.round(2e4 * c.A / c.B) / 1e4, length = c.B / 2; if (!(width > 0.0004 && width <= maxWidth && length >= minLength)) { keep.push(...c.T); continue; }
      if (x.line === true) { out.push(strip(x, c.T, width)); found.push({ part: o.part.id, name: x.name, width, length, seal: true }); continue; }
      // the paint under it: from the edges inward, triangle by triangle
      const own = new Set(c.T), mat = new Map(), at = new Map(); let front = []; for (const t of c.T) for (let k = 0; k < 3; k++) { const key = ek(v[x.idx[t * 3 + k]], v[x.idx[t * 3 + (k + 1) % 3]]); if (!at.has(key)) at.set(key, []); at.get(key).push(t); const y = nb.get(key); if (y && !mat.has(t)) { mat.set(t, y); front.push(t); } }
      if (!front.length) { keep.push(...c.T); continue; }   // stands alone (no paint beside it): stays as it is
      while (front.length) { const nx = []; for (const t of front) for (let k = 0; k < 3; k++) for (const u of at.get(ek(v[x.idx[t * 3 + k]], v[x.idx[t * 3 + (k + 1) % 3]]))) if (own.has(u) && !mat.has(u)) { mat.set(u, mat.get(t)); nx.push(u); } front = nx; }
      const by = new Map(); for (const t of c.T) { const y = mat.get(t); if (!by.has(y)) by.set(y, []); by.get(y).push(t); }
      for (const [y, T] of by) { const b = strip(x, T, 0); b.mat = y.mat; b.name = y.name; if (y.inside) b.inside = true; o.part.prims.push(b); }
      out.push(strip(x, c.T, width)); found.push({ part: o.part.id, name: x.name, width, length }); }
    if (!out.length && x.line !== true) continue; const rest = o.part.prims.filter(y => y !== x); if (keep.length && x.line !== true) rest.push({ ...x, ...strip(x, keep, 0) }); o.part.prims = [...rest, ...out]; }
  return found;
}
export function refine(prims, L) {
  let added = 0;
  for (const p of prims) { const pos = Array.from(p.pos), nrm = Array.from(p.nrm), ao = p.ao ? Array.from(p.ao) : null, mid = new Map(), out = [], work = [], n0 = p.idx.length / 3; for (let t = 0; t < p.idx.length; t += 3) work.push([p.idx[t], p.idx[t + 1], p.idx[t + 2]]);
    const long = (a, b) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2 > L * L;
    const half = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mid.get(k); if (m !== undefined) return m; m = pos.length / 3; mid.set(k, m); const v = [0, 1, 2].map(q => nrm[a * 3 + q] + nrm[b * 3 + q]), l = Math.hypot(...v) || 1; for (let q = 0; q < 3; q++) { pos.push((pos[a * 3 + q] + pos[b * 3 + q]) / 2); nrm.push(v[q] / l); } if (ao) for (let q = 0; q < 2; q++) ao.push(Math.round((ao[a * 2 + q] + ao[b * 2 + q]) / 2)); return m; };
    while (work.length) { const [a, b, c] = work.pop(), ab = long(a, b) && half(a, b), bc = long(b, c) && half(b, c), ca = long(c, a) && half(c, a), n = (ab !== false) + (bc !== false) + (ca !== false);
      if (!n) { out.push(a, b, c); continue; }
      if (n === 3) work.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
      else { let [x, y, z, xy, yz, zx] = [a, b, c, ab, bc, ca]; while (xy === false || (n === 2 && yz === false)) [x, y, z, xy, yz, zx] = [y, z, x, yz, zx, xy]; if (n === 1) work.push([x, xy, z], [xy, y, z]); else work.push([xy, y, yz], [x, xy, yz], [x, yz, z]); } }
    p.pos = Float64Array.from(pos); p.nrm = Float32Array.from(nrm); if (ao) p.ao = Uint8Array.from(ao); p.idx = Uint32Array.from(out); added += out.length / 3 - n0; }
  return added;
}
/** The part of a primitive above the plane y = h, and its mirror image below it (a wheel made whole from its unloaded half). */
export function mirrored(p, h) {
  const pos = [], nrm = [], idx = [], put = (a, b, t) => { const q = pos.length / 3, l = [0, 1, 2].map(k => p.nrm[a * 3 + k] * (1 - t) + p.nrm[b * 3 + k] * t), n = Math.hypot(...l) || 1; for (let k = 0; k < 3; k++) { pos.push(p.pos[a * 3 + k] * (1 - t) + p.pos[b * 3 + k] * t); nrm.push(l[k] / n); } return q; };
  const re = new Map(), keep = (v) => { if (!re.has(v)) re.set(v, put(v, v, 0)); return re.get(v); }, cut = new Map(), edge = (a, b) => { const k = Math.min(a, b) + '_' + Math.max(a, b); if (!cut.has(k)) cut.set(k, put(a, b, (h - p.pos[a * 3 + 1]) / (p.pos[b * 3 + 1] - p.pos[a * 3 + 1]))); return cut.get(k); };
  for (let t = 0; t < p.idx.length; t += 3) { const T = [p.idx[t], p.idx[t + 1], p.idx[t + 2]], up = T.map(v => p.pos[v * 3 + 1] >= h), poly = []; for (let e = 0; e < 3; e++) { const a = T[e], b = T[(e + 1) % 3]; if (up[e]) poly.push(keep(a)); if (up[e] !== up[(e + 1) % 3]) poly.push(edge(a, b)); } for (let k = 1; k + 1 < poly.length; k++) idx.push(poly[0], poly[k], poly[k + 1]); }
  const n = pos.length / 3, m = idx.length; for (let i = 0; i < n; i++) { pos.push(pos[i * 3], 2 * h - pos[i * 3 + 1], pos[i * 3 + 2]); nrm.push(nrm[i * 3], -nrm[i * 3 + 1], nrm[i * 3 + 2]); } for (let i = 0; i < m; i += 3) idx.push(n + idx[i], n + idx[i + 2], n + idx[i + 1]);
  return { mat: p.mat, name: p.name, pos: Float64Array.from(pos), nrm: Float32Array.from(nrm), ao: null, idx: Uint32Array.from(idx) };
}
export function merge(prims) {
  let nv = 0, ni = 0; for (const p of prims) { nv += p.pos.length / 3; ni += p.idx.length; }
  const m = { pos: new Float64Array(nv * 3), nrm: new Float32Array(nv * 3), ao: new Uint8Array(nv * 2).fill(255), mid: new Uint32Array(nv), idx: new Uint32Array(ni) }; let v = 0, t = 0;
  for (const p of prims) { m.pos.set(p.pos, v * 3); m.nrm.set(p.nrm, v * 3); if (p.ao) m.ao.set(p.ao, v * 2); const n = p.pos.length / 3; m.mid.fill(p.mat, v, v + n); for (let i = 0; i < p.idx.length; i++) m.idx[t + i] = v + p.idx[i]; v += n; t += p.idx.length; }
  return m;
}
export function simplify(S, m, { error = 0.002, ratio = 0, nw = 0.01, aw = 0, lockBorder = false, prune = false } = {}) {
  const n = m.pos.length / 3, P = Float32Array.from(m.pos), A = new Float32Array(n * 5);   // attributes: normal, AO; the material needs none (each has its own vertices)
  for (let i = 0; i < n; i++) { A[i * 5] = m.nrm[i * 3]; A[i * 5 + 1] = m.nrm[i * 3 + 1]; A[i * 5 + 2] = m.nrm[i * 3 + 2]; A[i * 5 + 3] = m.ao[i * 2] / 255; A[i * 5 + 4] = m.ao[i * 2 + 1] / 255; }
  const flags = ['ErrorAbsolute']; if (lockBorder) flags.push('LockBorder'); if (prune) flags.push('Prune');
  S.useExperimentalFeatures = true; const k = 1 / (S.getScale(P, 3) || 1);   // (the simplifier's attribute weights are relative to the mesh's extent)
  const [idx, err] = S.simplifyWithAttributes(m.idx, P, 3, A, 5, [nw * k, nw * k, nw * k, aw * k, aw * k], null, Math.floor(m.idx.length * ratio / 3) * 3, error, flags);
  return { ...m, idx, err };
}
/** Closest point of triangle a b c to p -> [squared distance, u, v] (point = a + u (b - a) + v (c - a)). */
export function closest(p, a, b, c) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], D = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const r = (u, v) => { const x = ab[0] * u + ac[0] * v - ap[0], y = ab[1] * u + ac[1] * v - ap[1], z = ab[2] * u + ac[2] * v - ap[2]; return [x * x + y * y + z * z, u, v]; };
  const d1 = D(ab, ap), d2 = D(ac, ap); if (d1 <= 0 && d2 <= 0) return r(0, 0); const bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]], d3 = D(ab, bp), d4 = D(ac, bp); if (d3 >= 0 && d4 <= d3) return r(1, 0);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return r(d1 / (d1 - d3), 0); const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], d5 = D(ab, cp), d6 = D(ac, cp); if (d6 >= 0 && d5 <= d6) return r(0, 1);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return r(0, d2 / (d2 - d6)); const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return r(1 - w, w); }
  const k = 1 / (va + vb + vc); return r(vb * k, vc * k);
}
export function relight(far, near, { reach = 0.004 } = {}) {
  const P = near.pos, I = near.idx, at = (Q, i) => [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]], T = new Float32Array(I.length * 3); for (let i = 0; i < I.length; i++) for (let k = 0; k < 3; k++) T[i * 3 + k] = P[I[i] * 3 + k];
  const B = bvhBuild(T), st = []; const { idx: tri, lo, hi, left, start, cnt } = B;
  const unit = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
  const boxD = (n, p) => { let d = 0; for (let k = 0; k < 3; k++) { const x = Math.max(lo[n * 3 + k] - p[k], 0, p[k] - hi[n * 3 + k]); d += x * x; } return d; };
  // the closest point of the original of the same material that faces the same way
  const find = (p, fn, mt) => { let best = reach * reach, hit = null; st.length = 0; st.push(0);
    while (st.length) { const n = st.pop(); if (boxD(n, p) >= best) continue;
      if (left[n] < 0) { for (let j = start[n], e = j + cnt[n]; j < e; j++) { const q = tri[j] * 3; if (near.mid[I[q]] !== mt) continue; const A = at(P, I[q]), C = at(P, I[q + 1]), D = at(P, I[q + 2]), r = closest(p, A, C, D); if (r[0] >= best) continue; const m = unit(A, C, D); if (m[0] * fn[0] + m[1] * fn[1] + m[2] * fn[2] < 0.3) continue; best = r[0]; hit = [q, r[1], r[2]]; } }
      else { const l = left[n], r = start[n]; if (boxD(l, p) < boxD(r, p)) st.push(r, l); else st.push(l, r); } }
    return hit; };
  // sample points: the centroids of the m x m small triangles a triangle divides into (barycentric), and the least-squares corner values of a linear field through them
  const LAT = [2, 3, 5].map(m => { const L = []; for (let i = 0; i < m; i++) for (let j = 0; i + j < m; j++) { L.push([(i + 1 / 3) / m, (j + 1 / 3) / m]); if (i + j < m - 1) L.push([(i + 2 / 3) / m, (j + 2 / 3) / m]); } return L.map(([u, v]) => [1 - u - v, u, v]); });
  const fit = (W, F, nc) => { const m = new Float64Array(9), r = new Float64Array(3 * nc), mean = new Float64Array(nc); for (let i = 0; i < W.length; i++) for (let c = 0; c < nc; c++) mean[c] += F[i][c] / W.length;
    for (let i = 0; i < W.length; i++) for (let p = 0; p < 3; p++) { for (let q = 0; q < 3; q++) m[p * 3 + q] += W[i][p] * W[i][q]; for (let c = 0; c < nc; c++) r[p * nc + c] += W[i][p] * F[i][c]; }
    const e = 0.004 * W.length; for (let p = 0; p < 3; p++) { m[p * 4] += e; for (let c = 0; c < nc; c++) r[p * nc + c] += e * mean[c]; }   // (a weak pull to the mean keeps the fit solvable)
    const [A, B2, C2, D, E2, F2, G2, H2, K] = m, det = A * (E2 * K - F2 * H2) - B2 * (D * K - F2 * G2) + C2 * (D * H2 - E2 * G2), inv = [E2 * K - F2 * H2, C2 * H2 - B2 * K, B2 * F2 - C2 * E2, F2 * G2 - D * K, A * K - C2 * G2, C2 * D - A * F2, D * H2 - E2 * G2, B2 * G2 - A * H2, A * E2 - B2 * D];
    const R = [0, 1, 2].map(p => Array.from({ length: nc }, (_, c) => (inv[p * 3] * r[c] + inv[p * 3 + 1] * r[nc + c] + inv[p * 3 + 2] * r[2 * nc + c]) / det));
    // a normal that does not run linearly over the triangle (a narrow fillet along one side of a flat face): the mean instead, or the fillet's highlight would spread
    let q = 0; for (let i = 0; i < W.length; i++) for (let c = 0; c < 3; c++) q += (W[i][0] * R[0][c] + W[i][1] * R[1][c] + W[i][2] * R[2][c] - F[i][c]) ** 2 / W.length; const t = Math.max(0, Math.min(1, (Math.sqrt(q) - 0.06) / 0.06));
    for (const V of R) for (let c = 0; c < nc; c++) V[c] += (mean[c] - V[c]) * t; return R; };
  const pos = [], nrm = [], ao = [], mid = [], idx = new Uint32Array(far.idx.length), re = new Map(); let changed = 0;
  for (let t = 0; t < far.idx.length; t += 3) { const V = [far.idx[t], far.idx[t + 1], far.idx[t + 2]], C = V.map(v => at(far.pos, v)), fn = unit(...C), mt = far.mid[V[0]], len = Math.max(...[0, 1, 2].map(e => Math.hypot(...C[e].map((v, k) => v - C[(e + 1) % 3][k]))));
    const W = [], F = []; for (const w of LAT[len < 0.02 ? 0 : len < 0.08 ? 1 : 2]) { const hit = find([0, 1, 2].map(k => C[0][k] * w[0] + C[1][k] * w[1] + C[2][k] * w[2]), fn, mt); if (!hit) continue; const [q, u, v] = hit, z = [1 - u - v, u, v], J = [I[q], I[q + 1], I[q + 2]], f = [0, 1, 2].map(k => J.reduce((s, j, i) => s + near.nrm[j * 3 + k] * z[i], 0)), l = Math.hypot(...f) || 1; W.push(w); F.push([f[0] / l, f[1] / l, f[2] / l, J.reduce((s, j, i) => s + near.ao[j * 2] * z[i], 0), J.reduce((s, j, i) => s + near.ao[j * 2 + 1] * z[i], 0)]); }
    const R = W.length >= 3 ? fit(W, F, 5) : null;
    for (let e = 0; e < 3; e++) { let n = at(far.nrm, V[e]), a = [far.ao[V[e] * 2], far.ao[V[e] * 2 + 1]];
      if (R) { const l = Math.hypot(R[e][0], R[e][1], R[e][2]) || 1, m = [R[e][0] / l, R[e][1] / l, R[e][2] / l]; if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0.9995) { n = m; changed++; } a = [3, 4].map(k => Math.max(0, Math.min(255, Math.round(R[e][k])))); }
      const k = V[e] + '|' + Math.round(n[0] * 100) + ',' + Math.round(n[1] * 100) + ',' + Math.round(n[2] * 100) + '|' + (a[0] >> 3) + ',' + (a[1] >> 3); let o = re.get(k); if (o === undefined) { o = mid.length; re.set(k, o); pos.push(...C[e]); nrm.push(...n); ao.push(...a); mid.push(mt); } idx[t + e] = o; } }
  return { pos: Float64Array.from(pos), nrm: Float32Array.from(nrm), ao: Uint8Array.from(ao), mid: Uint32Array.from(mid), idx, err: far.err, changed };
}
export function split(m) {
  const by = new Map(); for (let t = 0; t < m.idx.length; t += 3) { const k = m.mid[m.idx[t]]; let l = by.get(k); if (!l) by.set(k, l = []); l.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]); }
  return [...by].sort((a, b) => a[0] - b[0]).map(([mat, L]) => { const re = new Map(), pos = [], nrm = [], ao = [], idx = new Uint32Array(L.length);
    L.forEach((v, i) => { let q = re.get(v); if (q === undefined) { q = re.size; re.set(v, q); pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); nrm.push(m.nrm[v * 3], m.nrm[v * 3 + 1], m.nrm[v * 3 + 2]); ao.push(m.ao[v * 2], m.ao[v * 2 + 1]); } idx[i] = q; });
    return { mat, pos: Float64Array.from(pos), nrm: Float32Array.from(nrm), ao: Uint8Array.from(ao), idx }; });
}

// ---------------------------------------------------------------- HWD_mesh_pack writer
// parts: [{ id, extras, parent (index | -1), at, levels: [prims lod 0, lod 1, lod 2] }]; E = MeshoptEncoder (reorderMesh: the vertex order the deltas want)
export function writePacked(json, parts, { E, step = 5e-5, nbits = 14, asset = {}, note = '' }) {
  const used = new Map(), mats = [], matOf = (i) => { if (!used.has(i)) { used.set(i, mats.length); mats.push(json.materials[i]); } return used.get(i); };
  const nodes = [{ name: 'aircraft', children: [] }], meshes = [], flat = [];
  for (const p of parts) nodes.push({ name: p.id, extras: p.extras });   // (a parent may come after its child in the list)
  parts.forEach((p, i) => { const n = nodes[i + 1]; const q = p.parent >= 0 ? parts[p.parent].at : [0, 0, 0]; const t = [0, 1, 2].map(k => p.at[k] - q[k]); if (t.some(Boolean)) n.translation = t;
    const up = nodes[p.parent >= 0 ? p.parent + 1 : 0]; (up.children || (up.children = [])).push(i + 1);
    const pr = []; p.levels.forEach((L, lod) => L.forEach((g) => { if (!g.idx.length) return; const e = { nv: 0, ni: g.idx.length, lod, ...(g.line ? { width: g.line } : {}) }; pr.push({ attributes: {}, material: matOf(g.mat), extensions: { [PACK]: e } }); flat.push({ g, e }); }));
    if (pr.length) { n.mesh = meshes.length; meshes.push({ primitives: pr }); } });
  const min = [Infinity, Infinity, Infinity]; for (const { g } of flat) for (let i = 0; i < g.pos.length; i++) if (g.pos[i] < min[i % 3]) min[i % 3] = g.pos[i];
  for (const f of flat) {   // the order of the deltas: vertex cache order, vertices by first use
    const idx = Uint32Array.from(f.g.idx), [remap, unique] = E.reorderMesh(idx, true, true); f.idx = idx; f.e.nv = unique; f.src = new Uint32Array(unique);
    // (reorderMesh rewrites idx to the new vertex numbers and gives remap old -> new)
    for (let v = 0; v < remap.length; v++) if (remap[v] !== 0xffffffff) f.src[remap[v]] = v; }
  let N = 0, M = 0; for (const f of flat) { N += f.e.nv; M += f.e.ni; }
  const raw = Buffer.alloc(M * 3 + N * 9 + N * 4 + N * 2), oP = M * 3, oN = oP + N * 9, oA = oN + N * 4, P3 = N * 3, N2 = N * 2, zz = (d) => (d << 1) ^ (d >> 31), Q = (1 << (nbits - 1)) - 1;
  let i = 0, k = 0, v = 0; const q = [0, 0, 0]; let a = 0, b = 0, c0 = 0, c1 = 0;
  for (const { g, e, idx, src } of flat) {
    let hw = 0; for (const x of idx) { const c = hw - x; if (c < 0) throw new Error('index order'); if (!c) hw++; raw[i] = c & 255; raw[M + i] = c >> 8 & 255; raw[2 * M + i] = c >> 16; i++; } if (hw !== e.nv) throw new Error('index order');
    for (let j = 0; j < e.nv; j++, v++) { const s = src[j];
      for (let c = 0; c < 3; c++, k++) { const x = Math.round((g.pos[s * 3 + c] - min[c]) / step), d = zz(x - q[c]); if (d >= 1 << 24) throw new Error('position range'); q[c] = x; raw[oP + k] = d & 255; raw[oP + P3 + k] = d >> 8 & 255; raw[oP + 2 * P3 + k] = d >> 16; }
      const [ou, ov] = octEncode(g.nrm[s * 3], g.nrm[s * 3 + 1], g.nrm[s * 3 + 2]), U = Math.round(ou * Q), V = Math.round(ov * Q), w = v * 2; let d = zz(U - a); a = U; raw[oN + w] = d & 255; raw[oN + N2 + w] = d >> 8; d = zz(V - b); b = V; raw[oN + w + 1] = d & 255; raw[oN + N2 + w + 1] = d >> 8;
      const A = g.ao ? g.ao[s * 2] : 255, B = g.ao ? g.ao[s * 2 + 1] : 255; raw[oA + w] = (A - c0) & 255; raw[oA + w + 1] = (B - c1) & 255; c0 = A; c1 = B; } }
  const bin = zlib.deflateSync(raw, { level: 9, memLevel: 9 });
  const planes = { index: [0, oP], position: [oP, oN], normal: [oN, oA], ambient: [oA, raw.length] }, sizes = Object.fromEntries(Object.entries(planes).map(([n, [x, y]]) => [n, zlib.deflateSync(raw.subarray(x, y), { level: 9, memLevel: 9 }).length]));
  const out = { asset: { version: '2.0', ...asset }, extensionsUsed: [...new Set([PACK, ...mats.flatMap(m => Object.keys(m.extensions || {}))])], extensionsRequired: [PACK], scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials: mats,
    extensions: { [PACK]: { v: 1, nv: N, ni: M, bytes: bin.length, raw: raw.length, step, nbits, min, note } } };
  let js = Buffer.from(JSON.stringify(out)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]); const pad = Buffer.alloc((4 - bin.length % 4) % 4), head = Buffer.alloc(20), h2 = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + js.length + bin.length + pad.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16); h2.writeUInt32LE(bin.length + pad.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return { buf: Buffer.concat([head, js, h2, bin, pad]), nv: N, ni: M, raw: raw.length, sizes };
}

// ---------------------------------------------------------------- ambient visibility
// jobs: [{ prims, occ: index of the occluder set }]; occluders: [Float32Array of 9 floats per triangle]. For every vertex `rays` cosine-weighted
// directions about its normal (a fixed low-discrepancy set turned per vertex by a hash of its position, so equal positions on two primitives get equal
// values); visible = the ray leaves without meeting an occluder within `far` metres. ao[0] = the share; hidden[i] = 1 when no ray leaves on
// either side of the surface.
export async function bakeAmbient(jobs, occluders, { rays = 64, far = 40, eps = 0.004, threads = 2 } = {}) {
  const work = []; for (const j of jobs) for (const p of j.prims) { const n = p.pos.length / 3; p.ao = p.ao || new Uint8Array(n * 2).fill(255); p.hidden = new Uint8Array(n);
    for (let a = 0; a < n; a += 4000) work.push({ p, a, b: Math.min(n, a + 4000), occ: j.occ }); }
  const occS = occluders.map(o => { const s = new Float32Array(new SharedArrayBuffer(o.length * 4)); s.set(o); return s; }); let next = 0;
  await Promise.all(Array.from({ length: threads }, () => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { bake: true, occ: occS, rays, far, eps } }); let cur = null;
    const give = () => { if (next >= work.length) { w.terminate(); res(); return; } cur = work[next++]; const { p, a, b } = cur; w.postMessage({ occ: cur.occ, pos: p.pos.slice(a * 3, b * 3), nrm: p.nrm.slice(a * 3, b * 3) }); };
    w.on('message', (m) => { if (m.ready) { give(); return; } for (let i = 0; i < m.ao.length; i++) { cur.p.ao[(cur.a + i) * 2] = m.ao[i]; cur.p.hidden[cur.a + i] = m.hidden[i]; } give(); }); w.on('error', rej); })));
}
// Which triangles nothing outside can see. A triangle is out only if no ray leaves its vertices (bakeAmbient's `hidden`) NOR any of the points on it: the centroids of
// the m x m small triangles it divides into, 25 mm apart or closer, and its edges' middles. And because 96 rays can miss a small opening (from the bottom of a nozzle one ray
// in seventy finds it), a triangle that touches one that stays, stays, and so does everything of the materials `keep`. For `lamps` the vertices alone decide: glb.js reads a lamp's
// shape and its share of light from what is left, so its buried half has to go to the last triangle. -> [Uint8Array per primitive of jobs, 1 = hidden]
export async function hiddenFaces(jobs, occluders, { step = 0.025, rays = 96, threads = 2, keep = /^$/, lamps = /^light_/, ...o } = {}) {
  const J = [], res = new Map(); for (const j of jobs) for (const x of j.prims) { const n = x.idx.length / 3, h = new Uint8Array(n), pos = [], nrm = [], own = []; res.set(x, h); if (!x.hidden || keep.test(x.name)) continue;
    for (let t = 0; t < n; t++) { const I = [x.idx[t * 3], x.idx[t * 3 + 1], x.idx[t * 3 + 2]]; if (!(x.hidden[I[0]] && x.hidden[I[1]] && x.hidden[I[2]])) continue; h[t] = 1; if (lamps.test(x.name)) continue;
      const [a, b, c] = I.map(v => [x.pos[v * 3], x.pos[v * 3 + 1], x.pos[v * 3 + 2]]), len = Math.max(Math.hypot(...a.map((q, i) => q - b[i])), Math.hypot(...b.map((q, i) => q - c[i])), Math.hypot(...c.map((q, i) => q - a[i]))), m = Math.max(1, Math.min(12, Math.ceil(len / step))), W = [[0.5, 0.5], [0.5, 0], [0, 0.5]];
      for (let i = 0; i < m; i++) for (let k = 0; i + k < m; k++) { W.push([(i + 1 / 3) / m, (k + 1 / 3) / m]); if (i + k < m - 1) W.push([(i + 2 / 3) / m, (k + 2 / 3) / m]); }
      for (const [u, v] of W) { const f = [0, 1, 2].map(k => x.nrm[I[0] * 3 + k] * (1 - u - v) + x.nrm[I[1] * 3 + k] * u + x.nrm[I[2] * 3 + k] * v), l = Math.hypot(...f) || 1; for (let k = 0; k < 3; k++) { pos.push(a[k] * (1 - u - v) + b[k] * u + c[k] * v); nrm.push(f[k] / l); } own.push(t); } }
    if (own.length) J.push({ x, h, own, occ: j.occ, prims: [{ pos: Float64Array.from(pos), nrm: Float32Array.from(nrm) }] }); }
  await bakeAmbient(J, occluders, { rays, threads, ...o });
  for (const { h, own, prims } of J) prims[0].hidden.forEach((v, i) => { if (!v) h[own[i]] = 0; });
  const key = (x, v) => Math.round(x.pos[v * 3] * 1e4) + ',' + Math.round(x.pos[v * 3 + 1] * 1e4) + ',' + Math.round(x.pos[v * 3 + 2] * 1e4);
  for (const j of jobs) { const seen = new Set(); for (const x of j.prims) { const h = res.get(x); for (let t = 0; t < h.length; t++) if (!h[t]) for (let k = 0; k < 3; k++) seen.add(key(x, x.idx[t * 3 + k])); }
    for (const x of j.prims) { if (lamps.test(x.name)) continue; const h = res.get(x); for (let t = 0; t < h.length; t++) if (h[t] && [0, 1, 2].some(k => seen.has(key(x, x.idx[t * 3 + k])))) h[t] = 0; } }
  return jobs.flatMap(j => j.prims.map(x => res.get(x)));
}
// A flat rim of width w round the outline of the part of a primitive whose faces pass `sel(face normal)`, sunk by `sink` metres: the paint under the seal of a door gap.
export function skirt(x, sel, w, sink = 0) {
  const at = (Q, i) => [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]], id = new Map(), rep = [], v = Int32Array.from({ length: x.pos.length / 3 }, (_, i) => { const k = at(x.pos, i).map(c => Math.round(c * 1e5)).join(); if (!id.has(k)) { id.set(k, rep.length); rep.push(i); } return id.get(k); }), E = new Map();
  for (let t = 0; t < x.idx.length; t += 3) { const I = [x.idx[t], x.idx[t + 1], x.idx[t + 2]], [a, b, c] = I.map(i => at(x.pos, i)), u = b.map((q, i) => q - a[i]), z = c.map((q, i) => q - a[i]), n = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]], l = Math.hypot(...n); if (l < 1e-12) continue; const q = I.reduce((m, i) => m + n[0] * x.nrm[i * 3] + n[1] * x.nrm[i * 3 + 1] + n[2] * x.nrm[i * 3 + 2], 0) < 0 ? -1 : 1; if (!sel(n.map(k => k / l * q))) continue;
    for (let e = 0; e < 3; e++) { const i = I[e], j = I[(e + 1) % 3], k = Math.min(v[i], v[j]) + '_' + Math.max(v[i], v[j]); if (E.has(k)) E.set(k, null); else E.set(k, { i, j, o: I[(e + 2) % 3] }); } }
  const L = [...E.values()].filter(Boolean); if (L.length < 8) return null; const dir = new Map(), add = (i, d) => { const o = dir.get(v[i]) || { i, d: [0, 0, 0] }; for (let k = 0; k < 3; k++) o.d[k] += d[k]; dir.set(v[i], o); };
  for (const { i, j, o } of L) { const a = at(x.pos, i), b = at(x.pos, j), c = at(x.pos, o), u = b.map((q, k) => q - a[k]), z = c.map((q, k) => q - a[k]), s = (u[0] * z[0] + u[1] * z[1] + u[2] * z[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2), d = z.map((q, k) => u[k] * s - q), l = Math.hypot(...d) || 1, e = d.map(q => q / l); add(i, e); add(j, e); }
  const pos = [], nrm = [], idx = [], q = new Map(); for (const [k, { i, d }] of dir) { const l = Math.hypot(...d) || 1, n = at(x.nrm, i), p = at(x.pos, i); q.set(k, pos.length / 3); for (const f of [0, w]) { pos.push(...p.map((c, m) => c + d[m] / l * f - n[m] * sink)); nrm.push(...n); } }
  for (const { i, j } of L) { const a = q.get(v[i]), b = q.get(v[j]); idx.push(a, b + 1, b, a, a + 1, b + 1); }
  return { mat: x.mat, name: x.name, pos: Float64Array.from(pos), nrm: Float32Array.from(nrm), ao: null, idx: Uint32Array.from(idx) };
}
// The same for a door whose outer face is several primitives (one per paint), welded and stitched: a rim along its whole outline, each piece in the paint beside it. sel(face normal, a point
// of the face); minLoop: outlines shorter than this many metres (a window, a handle) get none. -> the new primitives
export function outlineRim(L, sel, w, sink = 0, minLoop = 1.5) {
  const at = (Q, i) => [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]], id = new Map(), vid = L.map(x => Int32Array.from({ length: x.pos.length / 3 }, (_, i) => { const k = at(x.pos, i).join(); if (!id.has(k)) id.set(k, id.size); return id.get(k); })), E = new Map();
  L.forEach((x, m) => { const v = vid[m]; for (let t = 0; t < x.idx.length; t += 3) { const I = [x.idx[t], x.idx[t + 1], x.idx[t + 2]], [a, b, c] = I.map(i => at(x.pos, i)), u = b.map((q, i) => q - a[i]), z = c.map((q, i) => q - a[i]), n = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]], l = Math.hypot(...n); if (l < 1e-12) continue;
    const s = I.reduce((q, i) => q + n[0] * x.nrm[i * 3] + n[1] * x.nrm[i * 3 + 1] + n[2] * x.nrm[i * 3 + 2], 0) < 0 ? -1 : 1; if (!sel(n.map(q => q / l * s), a)) continue;
    for (let e = 0; e < 3; e++) { const i = I[e], j = I[(e + 1) % 3]; if (v[i] === v[j]) continue; const k = Math.min(v[i], v[j]) + '_' + Math.max(v[i], v[j]); if (E.has(k)) E.set(k, null); else E.set(k, { m, i, j, o: I[(e + 2) % 3] }); } } });
  const open = [...E.values()].filter(Boolean), up = Int32Array.from({ length: id.size }, (_, i) => i), root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, len = new Map(), dir = new Map(), add = (k, i, x, d) => { const o = dir.get(k) || { d: [0, 0, 0], n: at(x.nrm, i) }; for (let q = 0; q < 3; q++) o.d[q] += d[q]; dir.set(k, o); };
  for (const { m, i, j } of open) up[root(vid[m][i])] = root(vid[m][j]); for (const { m, i, j } of open) { const r = root(vid[m][i]); len.set(r, (len.get(r) || 0) + Math.hypot(...at(L[m].pos, i).map((q, k) => q - L[m].pos[j * 3 + k]))); }
  const rim = open.filter(({ m, i }) => len.get(root(vid[m][i])) >= minLoop);
  for (const { m, i, j, o } of rim) { const x = L[m], a = at(x.pos, i), b = at(x.pos, j), c = at(x.pos, o), u = b.map((q, k) => q - a[k]), z = c.map((q, k) => q - a[k]), s = (u[0] * z[0] + u[1] * z[1] + u[2] * z[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2), d = z.map((q, k) => u[k] * s - q), l = Math.hypot(...d) || 1, e = d.map(q => q / l); add(vid[m][i], i, x, e); add(vid[m][j], j, x, e); }
  const out = []; L.forEach((x, m) => { const pos = [], nrm = [], idx = [], q = new Map(), put = (i) => { const k = vid[m][i]; if (!q.has(k)) { const { d, n } = dir.get(k), l = Math.hypot(...d) || 1, p = at(x.pos, i); q.set(k, pos.length / 3); for (const f of [0, w]) { pos.push(...p.map((c, r) => c + d[r] / l * f - n[r] * sink)); nrm.push(...n); } } return q.get(k); };
    for (const { m: mm, i, j } of rim) { if (mm !== m) continue; const a = put(i), b = put(j); idx.push(a, b + 1, b, a, a + 1, b + 1); } if (idx.length) out.push({ mat: x.mat, name: x.name, pos: Float64Array.from(pos), nrm: Float32Array.from(nrm), ao: null, idx: Uint32Array.from(idx) }); });
  return out;
}
// The slots round a tab, an aileron, a flap or an elevator run straight through the surface: in the shadow on the ground the sun drew them as rows of dots, a slot being narrower
// than a texel of the map. The shadow level's moving surfaces are larger in plan (their thickness stays) and so overlap their slots: `by` metres before and behind, and 2.5 times as much
// at their two ends. Only the ends themselves move (the last 3 % of the span): with the whole surface stretched from its middle, the aileron's edge of the tab's slot moved away from the tab
// as fast as the tab grew toward it. A tab grows 2.5 times as much at its leading edge too. An elevator, whose horn stands outboard of the tailplane's tip, moves inboard instead.
export function overlapShadow(L, by = 0.009) {
  let n = 0; for (const { kind, prims } of L) { if (!/^(tab|aileron|flap|elevator)$/.test(kind || '') || !prims.length) continue; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const x of prims) for (let k = 0; k < x.pos.length; k++) { lo[k % 3] = Math.min(lo[k % 3], x.pos[k]); hi[k % 3] = Math.max(hi[k % 3], x.pos[k]); }
    if (hi[1] - lo[1] > 0.6 * (hi[2] - lo[2]) && hi[0] - lo[0] < 0.3) continue;   // an upright one (a rudder's tab): it would only get thicker
    // (the long side in small steps: a swept or cranked surface keeps its shape, each vertex moves away from the middle of the slice it lies in)
    const NB = 24, z0 = new Float64Array(NB).fill(1e9), z1 = new Float64Array(NB).fill(-1e9), bin = (X) => Math.max(0, Math.min(NB - 1, Math.floor((X - lo[0]) / (hi[0] - lo[0] || 1) * NB))); for (const x of prims) for (let t = 0; t < x.idx.length; t += 3) { const V = [0, 1, 2].map(k => x.idx[t + k] * 3), a = Math.min(...V.map(v => bin(x.pos[v]))), b = Math.max(...V.map(v => bin(x.pos[v]))); for (let q = a; q <= b; q++) for (const v of V) { z0[q] = Math.min(z0[q], x.pos[v + 2]); z1[q] = Math.max(z1[q], x.pos[v + 2]); } }
    const mx = (lo[0] + hi[0]) / 2, side = 2.5 * by, front = kind === 'tab' ? side : by; for (const x of prims) for (let v = 0; v < x.pos.length; v += 3) { const q = bin(x.pos[v]), m = (z0[q] + z1[q]) / 2, h = (z1[q] - z0[q]) / 2 || 1, c = Math.max(-1, Math.min(1, (x.pos[v + 2] - m) / h)); x.pos[v + 2] += (c < 0 ? front : by) * c; const r = Math.max(-1, Math.min(1, (x.pos[v] - mx) / ((hi[0] - lo[0]) / 2))); x.pos[v] += kind === 'elevator' ? -Math.sign(mx) * by * Math.abs(r) : side * Math.sign(r) * (kind === 'tab' ? Math.abs(r) : Math.max(0, (Math.abs(r) - 0.97) / 0.03)); } n++; }
  return n;
}
// First hits: tris Float32Array (9 per triangle), rays Float64Array (origin, unit direction: 6 per ray) -> { t: distance | Infinity, tri: index | -1 }
export function surfaceHits(tris, rays, far = 200) {
  const T = bvhBuild(tris), n = rays.length / 6, t = new Float64Array(n).fill(Infinity), tri = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) { const d = bvhFirst(T, rays[i * 6], rays[i * 6 + 1], rays[i * 6 + 2], rays[i * 6 + 3], rays[i * 6 + 4], rays[i * 6 + 5], 1e-4, far); if (d >= 0) { t[i] = d; tri[i] = BVH_HIT[0]; } }
  return { t, tri };
}
// Window light (OD5): the share of a cabin surface's hemisphere (cosine weighted) that sees out through the openings of `walls` (every opaque triangle of the
// aircraft; the panes are not among them), plus one bounce: a ray that meets a wall brings albedo x (that wall's own share + glow), as pc12/cad/ao.py
// sky() and pc12/model/build.py bake_interior_ao (AO_GLOW 0.25) do for the PC-12. walls: [{ pos, idx, albedo, prim (one of `prims`: its share is known) |
// undefined }]; prims[i].bothSides: a single sheet whose normals may point either way (linings): the brighter side counts.
export async function bakeWindowLight(prims, walls, { rays = 64, far = 40, eps = 0.004, glow = 0.25, threads = 2 } = {}) {
  let nt = 0; for (const w of walls) nt += w.idx.length / 3; const soup = new Float32Array(new SharedArrayBuffer(nt * 36)), rad = new Float32Array(new SharedArrayBuffer(nt * 4)); let k = 0;
  for (const w of walls) for (const v of w.idx) { soup[k++] = w.pos[v * 3]; soup[k++] = w.pos[v * 3 + 1]; soup[k++] = w.pos[v * 3 + 2]; }
  const pass = async (bounce) => { const work = []; for (const p of prims) { const n = p.pos.length / 3; p.win = new Float32Array(n); for (let a = 0; a < n; a += 2000) work.push({ p, a, b: Math.min(n, a + 2000) }); } let next = 0;
    await Promise.all(Array.from({ length: threads }, () => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { window: true, soup, rad, rays, far, eps, bounce } }); let cur = null;
      const give = () => { if (next >= work.length) { w.terminate(); res(); return; } cur = work[next++]; const { p, a, b } = cur; w.postMessage({ both: !!p.bothSides, pos: p.pos.slice(a * 3, b * 3), nrm: p.nrm.slice(a * 3, b * 3) }); };
      w.on('message', (m) => { if (!m.ready) cur.p.win.set(m.win, cur.a); give(); }); w.on('error', rej); }))); };
  await pass(false); let t = 0; for (const w of walls) for (let i = 0; i < w.idx.length; i += 3) { const own = w.prim ? (w.prim.win[w.idx[i]] + w.prim.win[w.idx[i + 1]] + w.prim.win[w.idx[i + 2]]) / 3 : 0; rad[t++] = w.albedo * (own + glow); }
  await pass(true); for (const p of prims) { const n = p.win.length; p.ao = p.ao || new Uint8Array(n * 2).fill(255); for (let i = 0; i < n; i++) p.ao[i * 2 + 1] = Math.round(255 * Math.min(1, p.win[i])); delete p.win; }
}
// evens out the sampling noise of the bake: each vertex toward the mean of its neighbours (welded positions with like normals, over all listed
// primitives) with a weight that falls off over `reach` metres. fill: a vertex no ray leaves (prim.hidden: the foot of an antenna or a vane sunk into the skin) has no
// value of its own and takes its neighbours' before the smoothing - counted as 0 it blackened every small part with vertices only at its foot and its top
export function smoothAmbient(prims, { reach = 0.05, passes = 4, ch = 0, fill = false } = {}) {
  const id = new Map(), S = [], X = []; const vid = prims.map(p => { const o = new Int32Array(p.pos.length / 3); for (let i = 0; i < o.length; i++) { const k = p.pos[i * 3] + ',' + p.pos[i * 3 + 1] + ',' + p.pos[i * 3 + 2] + ',' + Math.round(p.nrm[i * 3] * 3) + ',' + Math.round(p.nrm[i * 3 + 1] * 3) + ',' + Math.round(p.nrm[i * 3 + 2] * 3); let q = id.get(k); if (q === undefined) { q = S.length; id.set(k, q); S.push([0, 0]); X.push(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]); } if (!(fill && p.hidden && p.hidden[i])) { S[q][0] += p.ao[i * 2 + ch]; S[q][1]++; } o[i] = q; } return o; });
  let A = Float64Array.from(S, s => (s[1] ? s[0] / s[1] : -1));
  if (fill) for (let k = 0; k < 12 && A.some(v => v < 0); k++) { const B = new Float64Array(A.length), W = new Float64Array(A.length);
    prims.forEach((p, j) => { const v = vid[j]; for (let t = 0; t < p.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = v[p.idx[t + e]], b = v[p.idx[t + (e + 1) % 3]]; if (A[a] < 0 && A[b] >= 0) { B[a] += A[b]; W[a]++; } if (A[b] < 0 && A[a] >= 0) { B[b] += A[a]; W[b]++; } } });
    for (let i = 0; i < A.length; i++) if (A[i] < 0 && W[i]) A[i] = B[i] / W[i]; }
  for (let i = 0; i < A.length; i++) if (A[i] < 0) A[i] = 0;
  for (let k = 0; k < passes; k++) { const B = Float64Array.from(A), W = new Float64Array(A.length).fill(1);
    prims.forEach((p, j) => { const v = vid[j]; for (let t = 0; t < p.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = v[p.idx[t + e]], b = v[p.idx[t + (e + 1) % 3]]; if (a === b) continue; const d = Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]), w = 0.5 * Math.exp(-(d * d) / (reach * reach)); B[a] += w * A[b]; W[a] += w; B[b] += w * A[a]; W[b] += w; } });
    for (let i = 0; i < A.length; i++) A[i] = B[i] / W[i]; }
  prims.forEach((p, j) => { const v = vid[j]; for (let i = 0; i < v.length; i++) p.ao[i * 2 + ch] = Math.round(A[v[i]]); });
}
if (!isMainThread && workerData && workerData.bake) {
  const { occ, rays, far, eps } = workerData, B = new Map(), tree = (i) => { if (!B.has(i)) B.set(i, occ[i].length ? bvhBuild(occ[i]) : null); return B.get(i); };
  const dirs = Array.from({ length: rays }, (_, i) => { const u = (i + 0.5) / rays, r = Math.sqrt(u), f = i * 2.399963229728653; return [r * Math.cos(f), r * Math.sin(f), Math.sqrt(1 - u)]; });
  const cast = (T, x, y, z, n, sgn, rot, only) => { const nx = n[0] * sgn, ny = n[1] * sgn, nz = n[2] * sgn, s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a; const t = [1 + s * nx * nx * a, s * b, -s * nx], w = [b, s + ny * ny * a, -ny]; const c = Math.cos(rot), q = Math.sin(rot); let k = 0;
    const ox = x + nx * eps, oy = y + ny * eps, oz = z + nz * eps;
    for (const d of dirs) { const u = d[0] * c - d[1] * q, v = d[0] * q + d[1] * c, e = d[2]; const X = t[0] * u + w[0] * v + nx * e, Y = t[1] * u + w[1] * v + ny * e, Z = t[2] * u + w[2] * v + nz * e; if (!T || !bvhAny(T, ox, oy, oz, X, Y, Z, 1e-4, far)) { k++; if (only) return 1; } } return k; };
  parentPort.on('message', (m) => { const T = tree(m.occ), n = m.pos.length / 3, ao = new Uint8Array(n), hidden = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], N = [m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]]; const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453, rot = (h - Math.floor(h)) * 6.2831853;
      // no ray leaves on the side of its normal: a surface whose normals point into the solid (the renderer turns the normal of a back face), or hidden
      let k = cast(T, x, y, z, N, 1, rot, false); if (!k) k = cast(T, x, y, z, N, -1, rot, false); ao[i] = Math.round(255 * k / rays); hidden[i] = k ? 0 : 1; }
    parentPort.postMessage({ ao, hidden }); });
  parentPort.postMessage({ ready: true });
}
if (!isMainThread && workerData && workerData.window) {
  const { soup, rad, rays, far, eps, bounce } = workerData, T = bvhBuild(soup);
  const dirs = Array.from({ length: rays }, (_, i) => { const u = (i + 0.5) / rays, r = Math.sqrt(u), f = i * 2.399963229728653; return [r * Math.cos(f), r * Math.sin(f), Math.sqrt(1 - u)]; });
  const cast = (x, y, z, n, rot) => { const [nx, ny, nz] = n, s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a, t = [1 + s * nx * nx * a, s * b, -s * nx], w = [b, s + ny * ny * a, -ny], c = Math.cos(rot), q = Math.sin(rot); let sum = 0;
    for (const d of dirs) { const u = d[0] * c - d[1] * q, v = d[0] * q + d[1] * c, e = d[2], X = t[0] * u + w[0] * v + nx * e, Y = t[1] * u + w[1] * v + ny * e, Z = t[2] * u + w[2] * v + nz * e, ox = x + nx * eps, oy = y + ny * eps, oz = z + nz * eps;
      if (!bounce) { if (!bvhAny(T, ox, oy, oz, X, Y, Z, 1e-4, far)) sum++; } else if (bvhFirst(T, ox, oy, oz, X, Y, Z, 1e-4, far) < 0) sum++; else sum += rad[BVH_HIT[0]]; } return sum / rays; };
  parentPort.on('message', (m) => { const n = m.pos.length / 3, win = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], N = [m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]], h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453, rot = (h - Math.floor(h)) * 6.2831853;
      win[i] = cast(x, y, z, N, rot); if (m.both) win[i] = Math.max(win[i], cast(x, y, z, N.map(v => -v), rot)); }
    parentPort.postMessage({ win }); });
  parentPort.postMessage({ ready: true });
}
