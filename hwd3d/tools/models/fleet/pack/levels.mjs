// The levels of a fleet type (package B; docs/phase3_fleet_design.md 1.4, 4.1, 4.3): the parts of a builder's plain .glb -> L0, L1, L2, L3 and the shadow level S0.
//
//   readSource(buf)          -> { json, parts, far, lights }   parts: glbpack.mjs readParts less the far shapes; far: the builder's own L3 shapes (extras.lod 'L3')
//   buildLevels(src, opts)   -> { parts: [{ ...part, levels: [L0, L1, S0, L2, L3] }], stat }     (index = the lod number in the file, common.mjs LEVELS)
//
// The rules, in the order they are applied:
//   tyres    built flattened on the ground; a round copy for the air (part extras `show`), in L0 and L1 only: 6 mm of squat is a tenth of a pixel in L2
//   edges    every mover group: shared borders welded (0.12 mm), T-junctions closed, long triangles split so that the baked light resolves
//   light    channel 0 of the ambient bytes: ambient visibility of the outside; channel 1: window light of the cabin. In a rivet strip channel 1 is the position across the
//            strip and stays as built (README "Where this sharpens the design" 1)
//   L0       skin within 0.25 mm; seams and rivet strips simplified on their own and laid back on the simplified skin at the height they had over the original one: a strip
//            0.3 mm up would sink into a skin that may move 0.25 mm. Triangles no ray reaches from outside are left out
//            Panes are simplified together with their frames: they share the border
//   L1       the same movers within 1.5 mm (1 mm where the limit leaves room), corner normals fitted to the original (glbpack.mjs relight); no strips; the cabin within 8-20 mm (seats about 250 triangles)
//   L2       within 8 mm, or closer where the triangle limit leaves room (what moves within 4 mm: a blade or a flap is hardly thicker than that error); no cabin, no blended glass (panes in opaque glass_far), no `detail` parts, small materials folded into their neighbours (FOLD); parts whose mover is
//            not kept hang on their nearest kept ancestor, the static ones on the part lod_body
//   S0       L2's movers within 4 mm, opaque only, positions only: one material, no normals, no light - the shadow program reads nothing else
//   L3       the builder's far shapes on their movers; without them L2 within 40 mm, reported in stat.l3 (a type that ships must bring them)
import { G, GLB, KIN, LEVELS, moves, say } from './common.mjs';
import { fit, join } from './simplify.mjs';
const { rotAbout, xform, xdir } = KIN;

const STRIP = /^(seam|rivet_row)/, LAMP = /^light_|^lens$/, LINING = /^(lining|leather|carpet)/, TYRE = /^(tire|tyre)/;
// L2: a border between two materials costs triangles; at 80 mm a pixel these pairs read alike
const FOLD = { tire_tread: 'tire', tire_groove: 'tire', seal: 'black', seal_cabin: 'glass_far', gloss_black: 'glass_far', trim_black: 'black', steel_dark: 'metal_dark', brake_disc: 'metal_dark', brake_housing: 'metal_dark', cadmium: 'metal_dark', chrome: 'metal', steel: 'metal', titanium: 'metal',
  wheel_main: 'wheel', exhaust_soot: 'inlet_dark', vent_dark: 'inlet_dark', glass_windshield: 'glass_far', glass_cabin: 'glass_far', lens: 'glass_far', strip_grey: 'slot_upper', antenna_white: 'slot_upper' };
const GLASS_FAR = { name: 'glass_far', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.020, 0.023, 0.027, 1], metallicFactor: 0, roughnessFactor: 0.08 } };   // (lib/kernel.py MATERIALS)

export function readSource(buf) {
  const { json, parts: all } = G.readParts(buf), N = json.nodes, up = new Int32Array(N.length).fill(-1); N.forEach((n, i) => (n.children || []).forEach(c => { up[c] = i; }));
  for (const p of all) for (const x of p.prims) delete x.uv;
  // lamps are child nodes of the builder's parts: kept as part extras (glb.js lightAnchors 1b), glTF axes
  const at = (i) => { const t = [0, 0, 0]; for (let q = i; q >= 0; q = up[q]) if (N[q].translation) N[q].translation.forEach((v, k) => { t[k] += v; }); return t; }, by = new Map(all.map(p => [p.node, p]));
  N.forEach((n, i) => { const e = n.extras; if (!e || !e.light) return; let q = up[i]; while (!(N[q].extras && N[q].extras.part)) q = up[q]; const p = by.get(q);
    (p.anchors || (p.anchors = {}))[e.light] = { p: at(i).map(v => Math.round(v * 1e5) / 1e5), axes: 'gl', colour: e.colour || undefined, src: (e.src || 'inf') + (e.basis ? ': ' + e.basis : '') }; });
  return { json, parts: all.filter(p => p.extras.lod !== 'L3'), far: all.filter(p => p.extras.lod === 'L3') };
}

const soupOf = (L, at = (x) => x.pos) => { const o = new Float32Array(G.triCount(L) * 9); let k = 0; for (const x of L) { const P = at(x); for (const v of x.idx) { o[k++] = P[v * 3]; o[k++] = P[v * 3 + 1]; o[k++] = P[v * 3 + 2]; } } return o; };
/** The same triangles with one vertex per position (nothing else of a vertex counts): fewer vertices and no borders for the simplifier. */
function bare(m, mat) {
  const id = new Map(), re = new Uint32Array(m.pos.length / 3), pos = []; for (let i = 0; i < re.length; i++) { const k = m.pos[i * 3] + ',' + m.pos[i * 3 + 1] + ',' + m.pos[i * 3 + 2]; let q = id.get(k); if (q === undefined) { q = pos.length / 3; id.set(k, q); pos.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]); } re[i] = q; }
  const idx = []; for (let t = 0; t < m.idx.length; t += 3) { const a = re[m.idx[t]], b = re[m.idx[t + 1]], c = re[m.idx[t + 2]]; if (a !== b && b !== c && c !== a) idx.push(a, b, c); }
  const n = pos.length / 3, nrm = new Float32Array(n * 3); for (let i = 0; i < n; i++) nrm[i * 3 + 1] = 1; return { pos: Float64Array.from(pos), nrm, ao: new Uint8Array(n * 2).fill(255), mid: new Uint32Array(n).fill(mat), idx: Uint32Array.from(idx) };
}
/** Strips (seams, rivet rows) of one mover group, laid on the simplified skin `s` at the height they had over the skin `m` they were built on -> { prims, low: share of the
 *  strip's sample points less than 0.05 mm over the skin }.  Strips are first simplified on their own (0.05 mm); when that lets some of them dip, they keep their vertices. */
function reseat(S, strips, m, s) {
  const { bvhBuild, bvhFirst } = GLB, A = bvhBuild(soupOf([m])), B = bvhBuild(soupOf([s])), R = 0.012;
  const lay = (q) => { const pos = Float64Array.from(q.pos); for (let i = 0; i < pos.length; i += 3) { const n = [q.nrm[i], q.nrm[i + 1], q.nrm[i + 2]], o = [0, 1, 2].map(k => pos[i + k] + n[k] * R), a = bvhFirst(A, ...o, -n[0], -n[1], -n[2], 0, 2 * R), b = bvhFirst(B, ...o, -n[0], -n[1], -n[2], 0, 2 * R);
      if (a < 0 || b < 0 || Math.abs(a - b) > 0.001) continue; for (let k = 0; k < 3; k++) pos[i + k] += n[k] * (a - b); } return { ...q, pos }; };
  const low = (q) => { let bad = 0, all = 0; for (let t = 0; t < q.idx.length; t += 3) { const V = [q.idx[t], q.idx[t + 1], q.idx[t + 2]]; for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) { const p = [0, 1, 2].map(k => V.reduce((c, v, i) => c + q.pos[v * 3 + k] * w[i], 0)), n = [0, 1, 2].map(k => V.reduce((c, v, i) => c + q.nrm[v * 3 + k] * w[i], 0)), l = Math.hypot(...n) || 1;
        const d = bvhFirst(B, p[0] + n[0] / l * R, p[1] + n[1] / l * R, p[2] + n[2] / l * R, -n[0] / l, -n[1] / l, -n[2] / l, 0, 2 * R); if (d < 0) continue; all++; if (d - R < 5e-5) bad++; } } return all ? bad / all : 0; };
  // where the skin's facets still stand above the strip between two of its vertices, its vertices are lifted by what is missing to 0.15 mm (at most 0.5 mm in all)
  const lift = (q) => { for (let r = 0; r < 4; r++) { const up = new Float64Array(q.pos.length / 3); let any = false; for (let t = 0; t < q.idx.length; t += 3) { const V = [q.idx[t], q.idx[t + 1], q.idx[t + 2]]; let need = 0; for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1, 0, 0], [0, 1, 0], [0, 0, 1]]) { const p = [0, 1, 2].map(k => V.reduce((c, v, i) => c + q.pos[v * 3 + k] * w[i], 0)), n = [0, 1, 2].map(k => V.reduce((c, v, i) => c + q.nrm[v * 3 + k] * w[i], 0)), l = Math.hypot(...n) || 1;
        const d = bvhFirst(B, p[0] + n[0] / l * R, p[1] + n[1] / l * R, p[2] + n[2] / l * R, -n[0] / l, -n[1] / l, -n[2] / l, 0, 2 * R); if (d >= 0) need = Math.max(need, 1.5e-4 - (d - R)); } if (need > 0 && need < 5e-4) { any = true; for (const v of V) up[v] = Math.max(up[v], need); } } if (!any) break; for (let v = 0; v < up.length; v++) for (let k = 0; k < 3; k++) q.pos[v * 3 + k] += q.nrm[v * 3 + k] * up[v]; } return q; };
  const src = G.merge(strips), thin = lift(lay(fit(S, src, { error: 5e-5, nw: 0.002, aw: 0.002 }))), a = low(thin); if (a <= 0.01) return { prims: G.split(thin), low: a };
  const full = lift(lay(src)), b = low(full); return b < a ? { prims: G.split(full), low: b } : { prims: G.split(thin), low: a };
}

export async function buildLevels(src, { S, rays = 96, threads = 1, fast = false, tune = {}, limits = {} }) {
  const { json } = src, kept = src.parts.slice(), M = json.materials, byNode = new Map(kept.map(p => [p.node, p]));
  const matId = (name) => { let i = M.findIndex(m => m.name === name); if (i < 0) { if (name !== 'glass_far') return -1; i = M.push(GLASS_FAR) - 1; } return i; };
  // (reach: no point of the original farther than twice the level's error from the result, simplify.mjs)
  const E = (k) => ({ error: LEVELS[k].error, reach: 2 * LEVELS[k].error }), T = { L0: { ...E('L0'), nw: 0.002, aw: 0.002 }, L1: { ...E('L1'), nw: 0.004, aw: 0.002 }, L2: { ...E('L2'), nw: 0.006, aw: 0.004, prune: true, crumbs: 0.024, flat: [0.08, 0.008] }, L3: { ...E('L3'), nw: 0.05, aw: 0, prune: true }, S0: { ...E('S0'), nw: 0, prune: true, crumbs: 0.012, flat: [0.06, 0.006] },
    cabin: { error: 0.0025, nw: 0.02, aw: 0.01 }, ...tune };
  const kindOf = (p) => (moves(p.extras.pivot) ? p.extras.pivot.kind : null), chain = (p) => { const c = []; for (let q = p; q; q = byNode.get(q.parent)) if (kindOf(q)) c.push(q); return c; };
  const opaque = (x) => M[x.mat].alphaMode !== 'BLEND', inside = (p, x) => p.extras.group === 'Interior' || LINING.test(x.name), top = (p) => { const c = chain(p); return c.length ? kindOf(c[c.length - 1]) : null; }, still = (p) => !top(p);
  const stat = { source: kept.reduce((s, p) => s + G.triCount(p.prims), 0), hidden: 0, welded: 0, stitched: 0, split: 0, tyres: {}, strips_low: {} };
  for (const p of kept) for (const x of p.prims) if (inside(p, x)) x.inside = true;

  // ---- tyres of the air
  const synth = (id, name, up, show, prims) => { const p = { id, extras: { part: id, name, group: up.extras.group, show }, node: 1e6 + kept.length, parent: up.node, at: up.at.slice(), prims }; byNode.set(p.node, p); kept.push(p); };
  for (const g of src.parts) { const L = g.prims.filter(x => TYRE.test(x.name)); if (!L.length) continue; let y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const x of L) for (let i = 0; i < x.pos.length; i += 3) { y0 = Math.min(y0, x.pos[i + 1]); y1 = Math.max(y1, x.pos[i + 1]); z0 = Math.min(z0, x.pos[i + 2]); z1 = Math.max(z1, x.pos[i + 2]); }
    const r = (z1 - z0) / 2, h = y1 - r, squat = r - (h - y0), tag = g.id.replace(/^gear_|_steer$/g, ''); stat.tyres[g.id] = { radius_m: +r.toFixed(4), squat_mm: +(1000 * squat).toFixed(1) }; if (squat < 0.0015) continue;
    g.prims = g.prims.filter(x => !L.includes(x)); synth('tyre_' + tag, 'Tyre on the ground', g, 'ground', L); synth('tyre_' + tag + '_air', 'Tyre in the air', g, 'air', L.map(x => G.mirrored(x, h))); }

  // ---- shared edges; long triangles split for the baked light
  const groupKey = (p) => { const c = chain(p); return (c.length ? c[0].id : 'static') + (p.extras.show ? '#' + p.extras.show : ''); }, welds = new Map();
  for (const p of kept) { const k = groupKey(p); if (!welds.has(k)) welds.set(k, []); welds.get(k).push(...p.prims.filter(x => !STRIP.test(x.name))); }
  for (const L of welds.values()) { stat.welded += G.weld(L, 1.2e-4); stat.stitched += G.stitch(L); }
  // neighbours wound against each other: the simplifier can take nothing away there, and one of the two shows its back.  A fault of the builder, listed for it (test_fleet.mjs)
  stat.opposed = {}; for (const p of src.parts) for (const x of p.prims) { if (STRIP.test(x.name)) continue; const id = new Map(), v = new Uint32Array(x.pos.length / 3), E = new Set(); let n = 0; for (let i = 0; i < v.length; i++) { const k = x.pos[i * 3] + ',' + x.pos[i * 3 + 1] + ',' + x.pos[i * 3 + 2]; let q = id.get(k); if (q === undefined) id.set(k, q = id.size); v[i] = q; }
    for (let t = 0; t < x.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = v[x.idx[t + e]], b = v[x.idx[t + (e + 1) % 3]], k = a * 4194304 + b; if (a !== b && E.has(k)) n++; E.add(k); } if (n) stat.opposed[p.id + ' ' + x.name] = n; }
  const lit = (x) => !LAMP.test(x.name) && opaque(x);
  if (!fast) for (const p of kept) { stat.split += G.refine(p.prims.filter(x => lit(x) && !x.inside && !STRIP.test(x.name)), chain(p).some(q => /^(gear|brace)$/.test(kindOf(q))) || /^gear_|^nose_steer|^skids/.test(p.id) ? 0.05 : 0.25); G.refine(p.prims.filter(x => x.inside), 0.08); }
  say(`read ${stat.source} triangles in ${src.parts.length} parts; on a shared edge ${stat.welded}, on open edges ${stat.stitched}, split ${stat.split}`);

  // ---- window light of the cabin, then the cabin simplified
  const cab = kept.flatMap(p => p.prims.filter(x => x.inside)), lum = (x) => { const c = M[x.mat].pbrMetallicRoughness.baseColorFactor || [1, 1, 1]; return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  if (cab.length && !fast) { for (const x of cab) x.bothSides = /^(lining|carpet)/.test(x.name);
    const walls = kept.filter(still).flatMap(p => p.prims.filter(x => opaque(x) && !STRIP.test(x.name))).map(x => ({ pos: x.pos, idx: x.idx, albedo: x.inside ? lum(x) : 0.2, prim: x.inside ? x : undefined }));
    await G.bakeWindowLight(cab, walls, { rays, threads }); G.smoothAmbient(cab, { reach: 0.05, passes: 4, ch: 1 }); }
  for (const x of cab) x.ao = x.ao || new Uint8Array(x.pos.length / 3 * 2).fill(255);
  for (const p of kept) { const sel = p.prims.filter(x => x.inside); if (!sel.length) continue; const out = G.split(fit(S, G.merge(sel), p.extras.group === 'Interior' ? T.cabin : { ...T.cabin, error: 0.0004 })); for (const x of out) { x.name = M[x.mat].name; x.inside = true; } p.prims = [...p.prims.filter(x => !x.inside), ...out]; }

  // ---- ambient visibility of the outside; triangles no ray reaches (glbpack.mjs bakeAmbient; occluders as tools/models/sf50/pack_sf50.mjs)
  if (!fast) {
    // doors that stand open whenever the gear is down (seq 'down', built shut) are baked open, in the pose they are seen in
    const posed = new Map(); for (const p of kept) { const pv = p.extras.pivot; if (kindOf(p) !== 'gear_door' || (pv.seq || 'transit') !== 'down' || pv.rest) continue; const R = rotAbout(pv.origin, pv.axis, (pv.open || 0) * Math.PI / 180);
      for (const x of p.prims) { const pos = new Float64Array(x.pos.length), nrm = new Float32Array(x.nrm.length); for (let i = 0; i < pos.length; i += 3) { pos.set(xform(R, [x.pos[i], x.pos[i + 1], x.pos[i + 2]]), i); nrm.set(xdir(R, [x.nrm[i], x.nrm[i + 1], x.nrm[i + 2]]), i); } posed.set(x, { pos, nrm }); } }
    const soup = (sel) => soupOf(kept.filter(sel).flatMap(p => p.prims.filter(x => opaque(x) && !STRIP.test(x.name))), x => (posed.get(x) || x).pos), GEAR = new Set(['gear', 'gear_door', 'brace', 'steer']), air = (p) => p.extras.show === 'air';
    // occluders: 0 the airframe alone (what moves must not leave its shade on it), 1 with the gear down, 2 with what spins, 3 with the round tyres; other movers only against themselves
    const occ = [soup(p => still(p) && !air(p)), soup(p => (still(p) || GEAR.has(top(p))) && !air(p)), soup(p => (still(p) || top(p) === 'spin') && !air(p)), soup(p => (still(p) || GEAR.has(top(p))) && p.extras.show !== 'ground')], jobs = [], own = new Map();
    for (const p of kept) { const L = p.prims.filter(x => !x.inside && lit(x)); if (!L.length) continue; const t = top(p); let o = air(p) ? 3 : still(p) ? 0 : GEAR.has(t) ? 1 : t === 'spin' ? 2 : -1;
      if (o < 0) { const r = chain(p).pop(); if (!own.has(r.id)) { own.set(r.id, occ.length); occ.push(soup(q => { const c = chain(q); return c.length && c[c.length - 1].id === r.id; })); } o = own.get(r.id); }
      jobs.push({ prims: L.map(x => (posed.has(x) ? { ...posed.get(x), src: x, ao: x.ao } : x)), occ: o }); }
    await G.bakeAmbient(jobs, occ, { rays, threads });
    for (const j of jobs) for (const x of j.prims) if (x.src) { x.src.ao = x.ao; x.src.hidden = x.hidden; }
    for (const L of welds.values()) { const q = L.filter(x => x.hidden); if (q.length) G.smoothAmbient(q, { fill: true }); }
    // light between the aircraft's own surfaces, which the rays do not count (Jimenez et al. 2016: ao / (1 - A (1 - ao)), A = the reflectance around).  The paint is not known
    // here (one mesh, many palettes): A 0.5, between a white body (0.72 on the SF50) and a dark belly [inf]
    for (const p of kept) for (const x of p.prims) { const A = top(p) === 'spin' || /^(livery_|slot_upper|antenna_white)/.test(x.name) ? 0.5 : 0; if (A && x.ao && !x.inside) for (let i = 0; i < x.ao.length; i += 2) { const a = x.ao[i] / 255; x.ao[i] = Math.round(255 * a / (1 - A * (1 - a))); } }
    for (const p of kept) if (still(p)) for (const x of p.prims) { if (!x.hidden || STRIP.test(x.name)) continue; const I = []; for (let t = 0; t < x.idx.length; t += 3) if (x.hidden[x.idx[t]] && x.hidden[x.idx[t + 1]] && x.hidden[x.idx[t + 2]]) stat.hidden++; else I.push(x.idx[t], x.idx[t + 1], x.idx[t + 2]); x.idx = Uint32Array.from(I); }
    for (const p of kept) p.prims = p.prims.filter(x => x.idx.length); say('light baked;', stat.hidden, 'hidden triangles left out');
  }

  // ---- L0 and L1: one simplification per mover group over its parts and materials
  const levels = kept.map(() => [[], [], [], [], []]), body = { id: 'lod_body', extras: { part: 'lod_body', name: 'Body of the far levels', group: 'Far' }, node: 2e6, parent: -1, at: [0, 0, 0], prims: [] };
  const put = (lod, prims) => { for (const x of prims) levels[Math.floor(x.mat / 1000)][lod].push({ ...x, mat: x.mat % 1000 }); }, groups = new Map();
  kept.forEach((p, i) => { for (const x of p.prims) { const key = groupKey(p) + '|' + (STRIP.test(x.name) ? 'strip' : LAMP.test(x.name) ? 'lamp' : x.inside ? 'in' : 'out'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ ...x, mat: i * 1000 + x.mat }); } });
  const nCab = [...groups].filter(([k]) => k.endsWith('|in')).reduce((s, [, L]) => s + G.triCount(L), 0);
  const late = []; for (const [key, L] of groups) { const [grp, what] = key.split('|'); if (what === 'strip') continue; const m = join(G.merge(L));
    if (what === 'in') { put(0, G.split(m));   // the cabin of L1: as coarse as its share of the budget asks for, never beyond 20 mm
      const share = (limits.L1 ? 0.12 * limits.L1 : 6000) * G.triCount(L) / Math.max(1, nCab); let s; for (const e of [0.008, 0.012, 0.016, 0.02]) { s = fit(S, m, { error: e, nw: 0.02, aw: 0.01 }); stat.cabin_L1_error = Math.max(stat.cabin_L1_error || 0, e); if (s.idx.length / 3 <= share) break; }
      put(1, G.split(G.relight(s, m, { reach: 0.03 }))); continue; }
    const s0 = fit(S, m, T.L0); put(0, G.split(s0)); const strips = groups.get(grp + '|strip');
    if (what === 'out' && strips) { const r = reseat(S, strips, m, s0); put(0, r.prims); if (r.low) stat.strips_low[grp] = +r.low.toFixed(4); }
    late.push([m, what]); }
  // L1: within 1 mm where its limit leaves room, within 1.5 mm otherwise
  { const cap = limits.L1 ? 0.8 * limits.L1 - levels.reduce((s, l) => s + G.triCount(l[1]), 0) : Infinity; let S1; for (const e of [T.L1.error / 1.5, T.L1.error]) { S1 = late.map(([m, what]) => fit(S, m, { ...T.L1, error: what === 'lamp' ? Math.min(e, 0.001) : e, reach: 2 * e })); stat.L1_error_mm = +(1000 * e).toFixed(2); if (S1.reduce((q, m) => q + m.idx.length / 3, 0) <= cap) break; }
    stat.L1_beyond_reach = S1.reduce((q, m) => q + m.far, 0); late.forEach(([m], i) => put(1, G.split(G.relight(S1[i], m, { reach: 0.004 })))); }
  say('L0', levels.reduce((s, l) => s + G.triCount(l[0]), 0), 'L1', levels.reduce((s, l) => s + G.triCount(l[1]), 0));

  // ---- L2 and S0: merged into the kept movers
  const at = new Map(kept.map((p, i) => [p.node, i])), host = (p, keep) => { for (let q = p; q; q = byNode.get(q.parent)) if (kindOf(q) && keep.has(kindOf(q))) return at.get(q.node); return -1; }, bodyLevels = [[], [], [], [], []];
  const slotOf = (h) => (h < 0 ? bodyLevels : levels[h]), sets = { L2: new Map(), S0: new Map() };
  // a surface that is no mover here stands in its slot at rest: a tab overlaps the slot by 8 mm (the sun drew the slot of a tab as a row of dots in the shadow)
  const widen = (p) => { const L = p.prims, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const x of L) for (let k = 0; k < x.pos.length; k++) { lo[k % 3] = Math.min(lo[k % 3], x.pos[k]); hi[k % 3] = Math.max(hi[k % 3], x.pos[k]); }
    return L.map(x => { const pos = Float64Array.from(x.pos); for (let k = 0; k < pos.length; k++) { const c = k % 3; if (hi[c] - lo[c] < 0.05) continue; const m = (lo[c] + hi[c]) / 2; pos[k] = m + (pos[k] - m) * (1 + 0.016 / (hi[c] - lo[c])); } return { ...x, pos }; }); };
  for (const p of kept) { if (p.extras.detail || p.extras.show === 'air') continue; const prims = kindOf(p) === 'tab' ? widen(p) : p.prims;
    for (const x of prims) { if (STRIP.test(x.name)) continue; const h2 = host(p, LEVELS.L2.keep), push = (k, h, y) => { if (!sets[k].has(h)) sets[k].set(h, []); sets[k].get(h).push(y); };
      if (opaque(x)) push('S0', h2, x); if (x.inside) continue; let mat = x.mat; const f = FOLD[M[mat].name]; if (f) { const i = matId(f); if (i >= 0 && M[i].alphaMode !== 'BLEND') mat = i; } if (M[mat].alphaMode === 'BLEND') mat = matId('glass_far'); push('L2', h2, { ...x, mat }); } }
  // as fine as its budget allows (at most 80 % of it), never coarser than the level's error
  { const M2 = [...sets.L2].map(([h, L]) => [h, join(G.merge(L), 180)]), cap = limits.L2 ? 0.8 * limits.L2 : Infinity; let S2; for (const e of [0.5, 0.7, 1].map(k => k * T.L2.error)) { S2 = M2.map(([h, m]) => fit(S, m, { ...T.L2, error: h < 0 ? e : Math.min(e, T.L2.error / 2), reach: 2 * e })); stat.L2_error_mm = +(1000 * e).toFixed(1); if (S2.reduce((q, m) => q + m.idx.length / 3, 0) <= cap) break; }
    stat.L2_beyond_reach = S2.reduce((q, m) => q + m.far, 0); M2.forEach(([h, m], i) => slotOf(h)[3].push(...G.split(G.relight(S2[i], m, { reach: 0.012 })))); }
  for (const [h, L] of sets.S0) { const mat = L[0].mat, out = L.filter(x => !x.inside), inn = L.filter(x => x.inside); if (out.length) slotOf(h)[2].push(...G.split(fit(S, bare(G.merge(out), mat), T.S0))); if (inn.length) slotOf(h)[2].push(...G.split(fit(S, bare(G.merge(inn), mat), { error: 0.03, nw: 0, prune: true, crumbs: 0.05 }))); }

  // ---- L3: the builder's far shapes
  if (src.far.length) { stat.l3 = 'far shapes of the builder'; const by3 = new Map(); for (const p of src.far) { const q = byNode.get(p.parent), h = q ? host(q, LEVELS.L3.keep) : -1; if (!by3.has(h)) by3.set(h, []); by3.get(h).push(...p.prims); }
    if (!fast) { const st = by3.get(-1) || [], all = [...by3.values()].flat(); await G.bakeAmbient([...by3].map(([h, prims]) => ({ prims, occ: h < 0 ? 0 : 1 })), [soupOf(st), soupOf(all)], { rays, threads }); for (const L of by3.values()) G.smoothAmbient(L, { fill: true, reach: 0.3, passes: 1 }); }
    for (const [h, L] of by3) slotOf(h)[4].push(...G.split(G.merge(L))); }
  else { stat.l3 = 'L2 within 40 mm: the type brings no far shape'; for (const l of [bodyLevels, ...levels]) if (l[3].length) { const m = G.merge(l[3]); l[4].push(...G.split(G.relight(fit(S, m, T.L3), m, { reach: 0.05 }))); } }
  const parts = kept.map((p, i) => ({ ...p, levels: levels[i] })); if (bodyLevels.some(l => l.length)) parts.push({ ...body, levels: bodyLevels });
  stat.triangles = Object.fromEntries(Object.entries(LEVELS).map(([k, L]) => [k, parts.reduce((s, p) => s + G.triCount(p.levels[L.lod]), 0)])); stat.triangles.interior = kept.reduce((s, p, i) => s + G.triCount(levels[i][0].filter(x => inside(p, { name: M[x.mat].name }))), 0);
  stat.movers = Object.fromEntries(['L2', 'S0', 'L3'].map(k => [k, parts.filter(p => p.id !== 'lod_body' && p.levels[LEVELS[k].lod].length).map(p => p.id)]));
  say('triangles', JSON.stringify(stat.triangles), '; movers L2', stat.movers.L2.length, 'L3', stat.movers.L3.length); return { json, parts, stat };
}
