// Preview of a packed fleet model for today's renderer (package B): the same levels with every livery material replaced by a plain slot colour, so that the shape can be looked at
// before the livery shader exists.  Nothing of it ships.
//
//   partsOf(g)                      an unpacked .glb (GLB.unpackGLB) -> parts with levels, as glbpack.mjs writePacked takes them
//   palettes()                      { name: { slot: { base, metal, rough } } } of lib/livery.py (asked of Python: one table, no copy)
//   preview(g, meta, opts)          -> .glb Buffer.  opts { E, level: 'L0' (drawn as the near level), palette: 'Harbor', layout: null | a layout name of meta.layouts }
//
// What is changed: livery_side and livery_plan take the `upper` paint, or, with a layout, are cut along its bands (straight cuts through each triangle: the shader's edges without its
// filtering); slot_* take their paint; the names become paint_*, which the renderer treats as skin.  Rivet strips go (they look like the skin until the shader raises the domes).
// L2 and L3 are left out, because the loader knows three lists; --level draws one of them as the near level.  Rotor blades hang by their droop; `rotor` and `spoiler` pivots become doors
// (dev/model.html doors=rotor_main:0.2,spoiler_R:1), the kinds the kinematics of today does not know.
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { G, GLB, KIN, FLEET, LEVELS, moves } from './common.mjs';
const PAINT = { KHR_materials_clearcoat: { clearcoatFactor: 1, clearcoatRoughnessFactor: 0.03 }, KHR_materials_specular: { specularFactor: 0.2 } };

export function partsOf(g) {
  const N = g.json.nodes, up = new Int32Array(N.length).fill(-1); N.forEach((n, i) => (n.children || []).forEach(c => { up[c] = i; })); const at = (i) => { const t = [0, 0, 0]; for (let q = i; q >= 0; q = up[q]) if (N[q].translation) N[q].translation.forEach((v, k) => { t[k] += v; }); return t; };
  const out = [], id = new Map(); N.forEach((n, i) => { if (n.extras && n.extras.part) { id.set(i, out.length); out.push({ id: n.extras.part, extras: n.extras, node: i, at: at(i), levels: Array.from({ length: 6 }, () => []) }); } });
  out.forEach(p => { let q = up[p.node]; while (q >= 0 && !id.has(q)) q = up[q]; p.parent = q >= 0 ? id.get(q) : -1; const n = N[p.node]; if (n.mesh == null) return;
    for (const pr of g.json.meshes[n.mesh].primitives) { const e = pr.extensions[GLB.PACK], v = e.v0, k = e.i0, P = g.packed; p.levels[e.lod || 0].push({ mat: pr.material, name: g.json.materials[pr.material].name, pos: Float64Array.from(P.pos.subarray(v * 3, (v + e.nv) * 3)), nrm: P.nrm.slice(v * 3, (v + e.nv) * 3), ao: P.ao.slice(v * 2, (v + e.nv) * 2), idx: P.idx.slice(k, k + e.ni) }); } });
  return out;
}
export function palettes() {
  const py = 'import json,sys; sys.path.insert(0, sys.argv[1]); from lib import livery as L; print(json.dumps({"slots": list(L.SLOTS), "paints": {k: [list(v[0]), v[1], v[2]] for k, v in L.PAINTS.items()}, "palettes": {k: {s: v[s] for s in L.SLOTS} for k, v in L.PALETTES.items()}, "weights": {k: v["weight"] for k, v in L.PALETTES.items()}}))';
  const J = JSON.parse(execFileSync('python3', ['-B', '-c', py, FLEET], { encoding: 'utf8' })); const of = (n) => ({ base: J.paints[n][0], metal: J.paints[n][1], rough: J.paints[n][2] }); return { slots: J.slots, weights: J.weights, palettes: Object.fromEntries(Object.entries(J.palettes).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([s, n]) => [s, of(n)]))])) };
}

// ---------------------------------------------------------------- the layout as cuts (lib/livery.py export_layouts: rest frame of the app, a = metres forward, b = up or outboard)
function distance(c, a, b) {   // signed: a line has d > 0 on the right of its direction in (a, b), an area d < 0 inside
  let best = Infinity, s = 1; const P = c.pts, n = P.length, end = c.kind === 'area' ? n : n - 1; let odd = false;
  for (let i = 0; i < end; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % n], ux = x1 - x0, uy = y1 - y0, l = ux * ux + uy * uy || 1e-12, t = Math.max(0, Math.min(1, ((a - x0) * ux + (b - y0) * uy) / l)), dx = a - x0 - ux * t, dy = b - y0 - uy * t, q = dx * dx + dy * dy;
    if (q < best - 1e-12) { best = q; s = ux * (b - y0) - uy * (a - x0) > 0 ? -1 : 1; } if (c.kind === 'area' && (y0 > b) !== (y1 > b) && a < (x1 - x0) * (b - y0) / (y1 - y0) + x0) odd = !odd; }
  return Math.sqrt(best) * (c.kind === 'area' ? (odd ? -1 : 1) : s);
}
/** One primitive cut along every band edge of a zone -> { slot: primitive }.  ab(p) = the zone's coordinates of a point. */
function cutZone(x, Z, ab, longest = 0.06) {
  const V = []; const add = (p, n, a) => { const [u, v] = ab(p); V.push({ p, n, a, d: Z.curves.map(c => distance(c, u, v)) }); return V.length - 1; }, nv = x.pos.length / 3; for (let i = 0; i < nv; i++) add([x.pos[i * 3], x.pos[i * 3 + 1], x.pos[i * 3 + 2]], [x.nrm[i * 3], x.nrm[i * 3 + 1], x.nrm[i * 3 + 2]], [x.ao[i * 2], x.ao[i * 2 + 1]]);
  const FAR = 999, E = new Map(); for (const L of Z.layers) { for (const [i, v] of [[L.i, L.lo], [L.i, L.hi], ...(L.j != null ? [[L.j, L.lo2], [L.j, L.hi2]] : [])]) if (v != null && Math.abs(v) < FAR) E.set(i + ':' + v, [i, v]); } const edges = [...E.values()];
  const lerp = (a, b, t) => { const A = V[a], B = V[b], m = (f) => A[f].map((v, k) => v + (B[f][k] - v) * t), n = m('n'), l = Math.hypot(...n) || 1; V.push({ p: m('p'), n: n.map(v => v / l), a: m('a').map(Math.round), d: m('d') }); return V.length - 1; }, hit = (T) => edges.some(([i, v]) => { const q = T.map(a => V[a].d[i] - v); return Math.min(...q) < 0 && Math.max(...q) > 0; });
  let tri = [], work = []; for (let t = 0; t < x.idx.length; t += 3) work.push([x.idx[t], x.idx[t + 1], x.idx[t + 2]]); const len = (a, b) => Math.hypot(...V[a].p.map((v, k) => v - V[b].p[k]));
  // (a curved edge is straight only over a short triangle.  Whether an edge is halved depends on the edge alone, so both triangles beside it halve it or neither does: a corner of one in the middle of
  // the other's edge would leave a crack that shows as specks of light on a dark hull)
  const mids = new Map(), halve = (a, b) => { const m = len(a, b); if (!(m > longest) || !edges.some(([i, v]) => Math.abs(V[a].d[i] - v) < m || Math.abs(V[b].d[i] - v) < m)) return -1; const k = a < b ? a + ',' + b : b + ',' + a; let h = mids.get(k); if (h === undefined) { const n = V[a].n.map((v, q) => v + V[b].n[q]), s = Math.hypot(...n) || 1; h = add(V[a].p.map((v, q) => (v + V[b].p[q]) / 2), n.map(v => v / s), V[a].a.map((v, q) => Math.round((v + V[b].a[q]) / 2))); mids.set(k, h); } return h; };
  while (work.length) { const T = work.pop(), M = [halve(T[0], T[1]), halve(T[1], T[2]), halve(T[2], T[0])], n = M.filter(h => h >= 0).length; if (!n) { tri.push(T); continue; } if (n === 3) { work.push([T[0], M[0], M[2]], [M[0], T[1], M[1]], [M[2], M[1], T[2]], [M[0], M[1], M[2]]); continue; }
    if (n === 1) { const e = M.findIndex(h => h >= 0), a = T[e], b = T[(e + 1) % 3], c = T[(e + 2) % 3]; work.push([a, M[e], c], [M[e], b, c]); continue; } const e = M.findIndex(h => h < 0), a = T[e], b = T[(e + 1) % 3], c = T[(e + 2) % 3], p = M[(e + 1) % 3], q = M[(e + 2) % 3]; work.push([p, c, q], [a, b, p], [a, p, q]); }
  for (const [i, v] of edges) { const out = []; for (const T of tri) { const f = T.map(a => { const q = V[a].d[i] - v; return Math.abs(q) < 2e-5 ? 0 : q; }), up = f.filter(q => q > 0).length, dn = f.filter(q => q < 0).length; if (!up || !dn) { out.push(T); continue; }
      const hi = [], lo = []; for (let k = 0; k < 3; k++) { const a = T[k], b = T[(k + 1) % 3], fa = f[k], fb = f[(k + 1) % 3]; if (fa >= 0) hi.push(a); if (fa <= 0) lo.push(a); if (fa * fb < 0) { const m = lerp(a, b, fa / (fa - fb)); hi.push(m); lo.push(m); } } for (const P of [hi, lo]) for (let k = 1; k + 1 < P.length; k++) out.push([P[0], P[k], P[k + 1]]); } tri = out; }
  const by = new Map(); for (const T of tri) { const d = Z.curves.map((_, i) => (V[T[0]].d[i] + V[T[1]].d[i] + V[T[2]].d[i]) / 3); let slot = Z.base; for (const L of Z.layers) if (d[L.i] > (L.lo ?? -FAR) && d[L.i] < (L.hi ?? FAR) && (L.j == null || (d[L.j] > (L.lo2 ?? -FAR) && d[L.j] < (L.hi2 ?? FAR)))) slot = L.slot; if (!by.has(slot)) by.set(slot, []); by.get(slot).push(...T); }
  return Object.fromEntries([...by].map(([slot, I]) => { const re = new Map(), idx = Uint32Array.from(I, v => { let q = re.get(v); if (q === undefined) { q = re.size; re.set(v, q); } return q; }), K = [...re.keys()]; return [slot, { pos: Float64Array.from(K.flatMap(v => V[v].p)), nrm: Float32Array.from(K.flatMap(v => V[v].n)), ao: Uint8Array.from(K.flatMap(v => V[v].a)), idx }]; }));
}

export function preview(g, meta, { E, level = 'L0', palette = 'Harbor', layout = null } = {}) {
  const all = palettes(), pal = all.palettes[palette]; if (!pal) throw new Error(`palette ${palette}: one of ${Object.keys(all.palettes).join(', ')}`); const Z = layout ? (meta.layouts || {})[layout] : null; if (layout && !Z) throw new Error(`layout ${layout}: ${meta.layouts ? 'one of ' + Object.keys(meta.layouts).join(', ') : 'the meta file has none yet'}`);
  const J = { ...g.json, materials: g.json.materials.slice() }, matOf = {}, slotMat = (s) => { if (matOf[s] === undefined) { matOf[s] = J.materials.length; J.materials.push({ name: 'paint_' + s, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [...pal[s].base, 1], metallicFactor: pal[s].metal, roughnessFactor: pal[s].rough }, extensions: PAINT }); } return matOf[s]; };
  const o = meta.frame.originGl, side = (p) => [o[2] - p[2], p[1] - o[1]], plan = (p) => [o[2] - p[2], Math.abs(p[0] - o[0])], parts = partsOf(g), near = LEVELS[level].lod;
  const paint = (L) => L.flatMap(x => { if (/^rivet_row/.test(x.name)) return []; const m = /^slot_(\w+)$/.exec(x.name); if (m) return [{ ...x, mat: slotMat(m[1]) }]; if (!/^livery_/.test(x.name)) return [x]; if (!Z) return [{ ...x, mat: slotMat('upper') }]; return Object.entries(cutZone(x, x.name === 'livery_plan' ? Z.plan : Z.side, x.name === 'livery_plan' ? plan : side)).map(([s, y]) => ({ ...y, mat: slotMat(s) })); });
  // the droop of a rotor blade at rest goes into its geometry (and that of what hangs on it)
  const droop = parts.map((_, i) => { for (let q = i; q >= 0; q = parts[q].parent) { const pv = parts[q].extras.pivot; if (pv && pv.kind === 'blade_flap') return KIN.rotAbout(pv.origin, pv.axis, (pv.droop || 0) * Math.PI / 180); } return null; });
  const turn = (M, L) => (M ? L.map(x => { const pos = new Float64Array(x.pos.length), nrm = new Float32Array(x.nrm.length); for (let i = 0; i < pos.length; i += 3) { pos.set(KIN.xform(M, [x.pos[i], x.pos[i + 1], x.pos[i + 2]]), i); nrm.set(KIN.xdir(M, [x.nrm[i], x.nrm[i + 1], x.nrm[i + 2]]), i); } return { ...x, pos, nrm }; }) : L);
  const pivot = (pv) => (!pv || pv.kind === 'blade_flap' ? null : pv.kind === 'rotor' ? { ...pv, kind: 'door', open: 2 * Math.PI } : pv.kind === 'spoiler' ? { ...pv, kind: 'door', open: pv.open * Math.PI / 180 } : pv);
  return G.writePacked(J, parts.map((p, i) => { const { pivot: pv, ...ex } = p.extras, q = pivot(pv); return { id: p.id, parent: p.parent, at: p.at, extras: { ...ex, ...(q ? { pivot: q } : {}) }, levels: [paint(turn(droop[i], p.levels[near])), level === 'L0' ? paint(turn(droop[i], p.levels[LEVELS.L1.lod])) : [], turn(droop[i], p.levels[LEVELS.S0.lod])] }; }),
    { E, step: 1e-4, nbits: 13, asset: { generator: 'hwd3d fleet preview (not for the app)' }, note: `${meta.icao} ${level} ${layout || 'plain'}:${palette}` }).buf;
}
void path; void moves;
