// The levels of a fleet type (package B; docs/phase3_fleet_design.md 1.4, 4.1, 4.3): the parts of a builder's plain .glb -> L0, L1, L2, L3 and the shadow level S0.
//
//   readSource(buf)          -> { json, parts, far, lights }   parts: glbpack.mjs readParts less the far shapes; far: the builder's own L3 shapes (extras.lod 'L3')
//   buildLevels(src, opts)   -> { parts: [{ ...part, levels }], stat }     levels[lod] = primitives, lod as in the file (common.mjs LEVELS; 3 stays empty)
//
// The rules, in the order they are applied:
//   tyres    built flattened on the ground; a round copy for the air (part extras `show`), in L0 and L1 only: 6 mm of squat is a tenth of a pixel in L2.  More than 16 mm of squat (twice the error of L2,
//            what its outline may be off): both in L2 too
//   edges    every mover group: shared borders welded (0.12 mm), T-junctions closed, long triangles split so that the baked light resolves
//   light    channel 0 of the ambient bytes: ambient visibility of the outside; channel 1: window light of the cabin, outside the share of the sun that gets there (0 inside the gaps, gapWalls). In a rivet strip channel 1 is the position across the
//            strip and stays as built (README "Where this sharpens the design" 1).  What moves is baked against itself alone, so the walls of its gaps are baked once more with
//            everything at rest and take the darker value (gapWalls)
//   L0       skin within 0.25 mm; seams and rivet strips simplified on their own and laid back on the simplified skin at the height they had over the original one: a strip
//            0.3 mm up would sink into a skin that may move 0.25 mm. Triangles no ray reaches from outside are left out
//            Panes are simplified together with their frames: they share the border
//   L1       the same movers within 1.5 mm (1 mm where the limit leaves room), corner normals fitted to the original (glbpack.mjs relight); no strips; the cabin within 8-20 mm (seats about 250 triangles)
//   L2       within 8 mm, or closer where the triangle limit leaves room (what moves within 4 mm: a blade or a flap is hardly thicker than that error); no cabin, no blended glass (panes in opaque glass_far), no `detail` parts, no pieces thinner than 10 mm (simplify.mjs `wires`),
//            the outline kept even (`even`: chords alone make every round body thinner); stat.L2_outline: 1 = the limits of design 5.3, small materials folded into their neighbours (FOLD); parts whose mover is
//            not kept hang on their nearest kept ancestor, the static ones on the part lod_body
//   S0       L2's movers within 4 mm (up to 10 mm where the type's limit asks for it), opaque only, positions only: one material, no normals, no light - the shadow program reads nothing else
//            a leg for which the builder brings a plain shape (far parts l3_mid_<part>, lib/coarse.py mid_parts) is drawn as that shape in L2 and S0, its wheels and tyres included
//   L3       the builder's far shapes on their movers; without them L2 within 40 mm, reported in stat.l3 (a type that ships must bring them)
import { G, GLB, KIN, LEVELS, DRAWN, moves, say } from './common.mjs';
import { fit, join, sift, soup as soupOfMesh } from './simplify.mjs';
import { compare, directions13 } from './sil.mjs';
const { rotAbout, xform, xdir } = KIN;

const SURFACE = new Set(['flap', 'aileron', 'elevator', 'rudder', 'tab', 'spoiler', 'trim']);   // what is hinged in the wing or the tail
const STRIP = /^(seam|rivet_row)/, LAMP = /^light_|^lens$/, LINING = /^(lining|leather|carpet)/, TYRE = /^(tire|tyre|seam_tire)/;   // seam_tire: the grooves of a tyre as strips on its tread, for L0 alone
// L2: a border between two materials costs triangles; at 80 mm a pixel these pairs read alike
const FOLD = { tire_tread: 'tire', tire_groove: 'tire', seal: 'black', seal_cabin: 'glass_far', gloss_black: 'glass_far', trim_black: 'black', steel_dark: 'metal_dark', brake_disc: 'metal_dark', brake_housing: 'metal_dark', cadmium: 'metal_dark', chrome: 'metal', steel: 'metal', titanium: 'metal',
  wheel_main: 'wheel', exhaust_soot: 'inlet_dark', vent_dark: 'inlet_dark', glass_windshield: 'glass_far', glass_cabin: 'glass_far', lens: 'glass_far', strip_grey: 'slot_upper', antenna_white: 'slot_upper',
  exit_band: 'livery_side', window_ring: 'glass_far' };   // painted bands and window rings narrower than a pixel of L2 (a type that wants them gone there paints them so)
const GLASS_FAR = { name: 'glass_far', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.020, 0.023, 0.027, 1], metallicFactor: 0, roughnessFactor: 0.08 } };   // (lib/kernel.py MATERIALS)

export function readSource(buf) {
  const { json, parts: all } = G.readParts(buf), N = json.nodes, up = new Int32Array(N.length).fill(-1); N.forEach((n, i) => (n.children || []).forEach(c => { up[c] = i; }));
  for (const p of all) for (const x of p.prims) delete x.uv;
  // lamps are child nodes of the builder's parts: kept as part extras (glb.js lightAnchors 1b), glTF axes
  const at = (i) => { const t = [0, 0, 0]; for (let q = i; q >= 0; q = up[q]) if (N[q].translation) N[q].translation.forEach((v, k) => { t[k] += v; }); return t; }, by = new Map(all.map(p => [p.node, p]));
  N.forEach((n, i) => { const e = n.extras; if (!e || !e.light) return; let q = up[i]; while (!(N[q].extras && N[q].extras.part)) q = up[q]; const p = by.get(q);
    (p.anchors || (p.anchors = {}))[e.light] = { p: at(i).map(v => Math.round(v * 1e5) / 1e5), axes: 'gl', colour: e.colour || undefined, src: (e.src || 'inf') + (e.basis ? ': ' + e.basis : '') }; });
  const far = all.filter(p => p.extras.lod === 'L3'), MID = /^l3_mid_/;
  return { json, parts: all.filter(p => p.extras.lod !== 'L3'), far: far.filter(p => !MID.test(p.id)), mid: far.filter(p => MID.test(p.id)) };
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
  // normal and light of the skin under it: with its own (the builder's normals beside those of the simplified skin; light of its own bake, never smoothed) a strip stood out as a paler ribbon in a highlight and as grey dashes in the shade
  const wear = (q) => { const nrm = q.nrm.slice(), ao = q.ao.slice(); for (let v = 0; v < q.pos.length / 3; v++) { const n = [0, 1, 2].map(k => q.nrm[v * 3 + k]), o = [0, 1, 2].map(k => q.pos[v * 3 + k] + n[k] * R), t = bvhFirst(B, ...o, -n[0], -n[1], -n[2], 0, 2 * R); if (t < 0) continue;
      const T = [0, 1, 2].map(c => s.idx[GLB.BVH_HIT[0] * 3 + c]), P = T.map(i => [0, 1, 2].map(k => s.pos[i * 3 + k])), h = o.map((x, k) => x - n[k] * t), sub = (a, b) => a.map((x, k) => x - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], u = sub(P[1], P[0]), w = sub(P[2], P[0]), d = sub(h, P[0]), uu = dot(u, u), uw = dot(u, w), ww = dot(w, w), D = uu * ww - uw * uw; if (D < 1e-18) continue;
      const g = Math.min(1, Math.max(0, (ww * dot(d, u) - uw * dot(d, w)) / D)), e = Math.min(1 - g, Math.max(0, (uu * dot(d, w) - uw * dot(d, u)) / D)), W = [1 - g - e, g, e], N = [0, 1, 2].map(k => W.reduce((c, x, i) => c + x * s.nrm[T[i] * 3 + k], 0)), l = Math.hypot(...N); if (dot(N, n) < 0.9 * l) continue;
      for (let k = 0; k < 3; k++) nrm[v * 3 + k] = N[k] / l; ao[v * 2] = Math.round(W.reduce((c, x, i) => c + x * s.ao[T[i] * 2], 0)); } return { ...q, nrm, ao }; };
  const src = G.merge(strips), thin = lift(lay(fit(S, src, { error: 5e-5, nw: 0.002, aw: 0.002 }))), a = low(thin); if (a <= 0.01) return { prims: G.split(wear(thin)), low: a };
  const full = lift(lay(src)), b = low(full); return b < a ? { prims: G.split(wear(full)), low: b } : { prims: G.split(wear(thin)), low: a };
}

/** Evens out the sampling noise of the baked light without blurring its shapes: each place toward the mean of its neighbours, weighted by distance (`reach` metres: along a wing the
 *  neighbours are 25 cm apart, glbpack.mjs smoothAmbient's 5 cm never meet) and by how alike the two values are (`range` of 0..1: more than the noise of the rays, less than a shadow's edge). */
function calm(prims, { reach = 0.35, range = 0.07, passes = 8 } = {}) {
  const id = new Map(), S = [], X = [], vid = prims.map(p => { const o = new Int32Array(p.pos.length / 3); for (let i = 0; i < o.length; i++) { const k = p.pos[i * 3] + ',' + p.pos[i * 3 + 1] + ',' + p.pos[i * 3 + 2] + ',' + Math.round(p.nrm[i * 3] * 3) + ',' + Math.round(p.nrm[i * 3 + 1] * 3) + ',' + Math.round(p.nrm[i * 3 + 2] * 3); let q = id.get(k); if (q === undefined) { id.set(k, q = S.length); S.push([0, 0]); X.push(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]); } S[q][0] += p.ao[i * 2]; S[q][1]++; o[i] = q; } return o; });
  let A = Float64Array.from(S, s => s[0] / s[1]); const r2 = 1 / (reach * reach), g2 = 1 / (range * range * 65025);
  for (let k = 0; k < passes; k++) { const B = Float64Array.from(A), W = new Float64Array(A.length).fill(1); prims.forEach((p, j) => { const v = vid[j]; for (let t = 0; t < p.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = v[p.idx[t + e]], b = v[p.idx[t + (e + 1) % 3]]; if (a === b) continue; const d = (X[a * 3] - X[b * 3]) ** 2 + (X[a * 3 + 1] - X[b * 3 + 1]) ** 2 + (X[a * 3 + 2] - X[b * 3 + 2]) ** 2, w = 0.5 * Math.exp(-d * r2 - (A[a] - A[b]) ** 2 * g2); B[a] += w * A[b]; W[a] += w; B[b] += w * A[a]; W[b] += w; } }); for (let i = 0; i < A.length; i++) A[i] = B[i] / W[i]; }
  prims.forEach((p, j) => { const v = vid[j]; for (let i = 0; i < v.length; i++) p.ao[i * 2] = Math.round(A[v[i]]); });
}
/** Walls inside the gaps between flaps, ailerons, elevators, rudder, tabs, spoilers and what they are hinged to.  A surface that moves is baked against itself alone (its place in the cove must not stay on it
 *  as a shade), so the walls that face the cove or the neighbour across a few millimetres came out as bright as an open skin: a white outline round the flap seen from below.  Here every vertex near such a
 *  surface is baked again with the whole aircraft at rest, at a point a little way into its triangles (the vertices of a flat end wall all lie on its rim, where half of the sky is open).  Where less than
 *  30 % of the sky is left the vertex takes a dark value of its own, 0.20-0.30; up to 60 % it is blended in, so that no triangle stands out.  0.35-0.45 where a setting of the flaps or the elevators of a parked
 *  aircraft (they hang) bring the wall into the open: what swings by more than 12 mm.  A gap has two sides: only where another body (the airframe, another mover) stands within 8 cm in front of the wall, or
 *  straight across within 15 mm, is anything changed; the beads of a corrugated flap and a sharp trailing edge see little of the sky as well.
 *  The sun has to stay out as well: behind the bias of a shadow map a gap of 5 mm beside a trailing edge of 5 to 30 mm is in full sunlight.  Where no ray from 10 degrees above the horizon and higher gets in, and on
 *  every end wall with a neighbour straight across, channel 1 goes to 0: the share of the sun that reaches an outer wall (js/aircraft/detailed.js, instanced path; 255 everywhere else but in rivet strips).  Not on the upper side of a flap's nose, which the sun does reach.
 *  The normals stay as the geometry has them.  They were turned toward the ground by 45 degrees to keep the sun out, and from behind and above the end wall of a lowered flap and the front of a hanging elevator's
 *  horn were pure black: a coat of varnish seen from behind its own horizon.
 *  On a fixed skin the dark ends within 3 cm: where the next vertex of the same skin lies in the open and farther away, a long triangle would draw it out as a bar (beside the elevators of the SR22).
 *  bodyOf: number of the triangle's body in `occluder`.  -> vertices darkened */
async function gapWalls(kept, { top, lead, lit, occluder, bodyOf, rays, threads }) {
  const box = (L, g) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const x of L) for (let i = 0; i < x.pos.length; i++) { const k = i % 3; if (x.pos[i] < b[k]) b[k] = x.pos[i]; if (x.pos[i] > b[k + 3]) b[k + 3] = x.pos[i]; } return b.map((v, k) => v + (k < 3 ? -g : g)); };
  const movers = kept.filter(p => SURFACE.has(top(p))), B = movers.map(p => box(p.prims, 0.06)), near = (a) => B.some(b => a[0] > b[0] && a[1] > b[1] && a[2] > b[2] && a[0] < b[3] && a[1] < b[4] && a[2] < b[5]), J = []; if (!movers.length) return 0;
  for (const p of kept) { const t = top(p); if (t && !SURFACE.has(t)) continue; for (const x of p.prims) { if (!lit(x) || x.inside || STRIP.test(x.name) || !x.ao) continue; const n = x.pos.length / 3, S = new Float64Array(n * 4), own = [], pos = [], nrm = [];
      for (let i = 0; i < x.idx.length; i += 3) { const V = [x.idx[i], x.idx[i + 1], x.idx[i + 2]]; for (const v of V) { for (let k = 0; k < 3; k++) S[v * 4 + k] += 0.6 * x.pos[v * 3 + k] + 0.4 / 3 * (x.pos[V[0] * 3 + k] + x.pos[V[1] * 3 + k] + x.pos[V[2] * 3 + k]); S[v * 4 + 3]++; } }
      for (let v = 0; v < n; v++) { const w = S[v * 4 + 3]; if (!w) continue; const a = [S[v * 4] / w, S[v * 4 + 1] / w, S[v * 4 + 2] / w]; if (!t && !near(a)) continue; own.push(v); pos.push(...a); nrm.push(x.nrm[v * 3], x.nrm[v * 3 + 1], x.nrm[v * 3 + 2]); }
      if (own.length) J.push({ x, body: lead(p), fixed: !t, flap: t === 'flap', spoil: t === 'spoiler', own, occ: 0, prims: [{ pos: Float64Array.from(pos), nrm: Float32Array.from(nrm) }] }); } }
  await G.bakeAmbient(J, [occluder], { rays, threads, eps: 0.0012 }); let dark = 0; const tree = GLB.bvhBuild(occluder), SUNS = [10, 25, 45, 65].flatMap(e => Array.from({ length: 16 }, (_, i) => { const a = (i + 0.5 * (e % 2)) * Math.PI / 8, c = Math.cos(e * Math.PI / 180); return [c * Math.cos(a), Math.sin(e * Math.PI / 180), c * Math.sin(a)]; }));
  const shade = (p, N) => { const o = p.map((v, k) => v + 0.0012 * N[k]), L = SUNS.filter(d => d[0] * N[0] + d[1] * N[1] + d[2] * N[2] > 0.08), most = 0.15 * L.length; let free = 0; if (!L.length) return 1; for (const d of L) if (!GLB.bvhAny(tree, ...o, ...d, 0, 40) && ++free > most) return 0; const u = 1 - free / most; return u * u * (3 - 2 * u); };   // 1: the sun never gets here
  const open = movers.map((p, i) => [p.extras.pivot || {}, B[i]]).filter(([v]) => v.kind === 'flap' || v.kind === 'elevator').map(([v, b]) => ({ b, t: (v.kind === 'flap' && v.travel) || [0, 0, 0], R: rotAbout(v.origin, v.axis, (v.kind === 'flap' ? v.max : DRAWN.droop * v.range[1]) * Math.PI / 180) }));
  const shown = (P) => open.some(({ b, t, R }) => P.every((v, k) => v > b[k] && v < b[k + 3]) && Math.hypot(...xform(R, P).map((v, k) => v + t[k] - P[k])) > 0.012);
  // share of the half space in front of a wall that another body fills within 8 cm; 1 where it stands straight across within 15 mm (an end wall near a thin trailing edge has little in front of it)
  const FAN = [[0, 1], ...[[25, 6], [45, 8], [65, 8]].flatMap(([a, n]) => Array.from({ length: n }, (_, i) => [a, i / n]))].map(([a, f]) => { const s = Math.sin(a * Math.PI / 180); return [Math.cos(a * Math.PI / 180), s * Math.cos(2 * Math.PI * f), s * Math.sin(2 * Math.PI * f)]; });
  const across = (p, N, body) => { const e = Math.abs(N[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], c = N[0] * e[0] + N[1] * e[1], a = e.map((v, k) => v - c * N[k]), l = Math.hypot(...a), A = a.map(v => v / l), B = [N[1] * A[2] - N[2] * A[1], N[2] * A[0] - N[0] * A[2], N[0] * A[1] - N[1] * A[0]]; let hits = 0;
    const o = p.map((v, k) => v + 0.0012 * N[k]), ray = (u, far) => { const d = [0, 1, 2].map(k => u[0] * N[k] + u[1] * A[k] + u[2] * B[k]); return GLB.bvhFirst(tree, ...o, ...d, 0, far) > 0 && bodyOf[GLB.BVH_HIT[0]] !== body; };
    if ([[1, 0, 0], [0.97, 0.243, 0], [0.97, -0.243, 0], [0.97, 0, 0.243], [0.97, 0, -0.243]].filter(u => ray(u, 0.015)).length > (Math.abs(N[0]) > 0.7 ? 0 : 1)) return 2; for (const u of FAN) if (ray(u, 0.08)) hits++; const v = Math.min(1, Math.max(0, (hits / FAN.length - 0.03) / 0.06)); return v * v * (3 - 2 * v); };
  const axes = movers.map((p, i) => ({ b: B[i], a: (p.extras.pivot || {}).axis })).filter(m => m.a), axisAt = (P) => { const m = axes.find(({ b }) => P[0] > b[0] && P[1] > b[1] && P[2] > b[2] && P[0] < b[3] && P[1] < b[4] && P[2] < b[5]); return m ? m.a : [1, 0, 0]; };
  // the underside of a spoiler and the floor of its recess lie on each other at rest and come into the open together: a shade, not the dark of a gap (the edges round the lid keep that)
  const lids = new Set(kept.filter(p => top(p) === 'spoiler').map(lead)), overLid = (P, N) => lids.size > 0 && N[1] > 0.7 && GLB.bvhFirst(tree, P[0] + 0.0012 * N[0], P[1] + 0.0012 * N[1], P[2] + 0.0012 * N[2], ...N, 0, 0.015) > 0 && lids.has(bodyOf[GLB.BVH_HIT[0]]);
  for (const { x, body, fixed, flap, spoil, own, prims: [q] } of J) { const n = own.length, V = new Float64Array(n * 3), at = (A, k) => [A[k * 3], A[k * 3 + 1], A[k * 3 + 2]];   // V: light, weight of the dark value, share of the sun taken away
    for (let k = 0; k < n; k++) { const r = q.ao[k * 2] / 255, N = at(q.nrm, k), P = at(q.pos, k), near2 = r < 0.97 ? across(P, N, body) : 0, u = Math.min(1, Math.max(0, (0.6 - r) / 0.3)), w = near2 === 2 ? 1 : near2 * u * u * (3 - 2 * u); V[k * 3] = r; V[k * 3 + 1] = w; V[k * 3 + 2] = near2 && r < 0.9 && !(flap && Math.abs(N[0]) < 0.7 && N[1] > 0.3) ? (near2 === 2 && Math.abs(N[0]) > 0.7 ? 1 : Math.min(1, near2) * shade(P, N)) : 0; }   // (near2 = 2 says "straight across", it is no weight)
    // averaged along the hinge line, 6 cm to either side in the same place of the section: the beads of a flap change the light from vertex to vertex, and the edge of the dark came out scalloped
    const rows = new Map(), H = Array.from({ length: n }, (_, k) => { const P = at(x.pos, own[k]), a = axisAt(P), l = Math.hypot(...a), t = (P[0] * a[0] + P[1] * a[1] + P[2] * a[2]) / l, C = P.map((v, i) => v - t * a[i] / l), c = C.map(v => Math.round(v / 0.005)), key = c.join(); if (!rows.has(key)) rows.set(key, []); rows.get(key).push(k); return { t, C, c }; });
    const M = new Float64Array(n * 3); for (let k = 0; k < n; k++) { const { t, C, c } = H[k], N = at(q.nrm, k); let sum = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) for (const o of rows.get([c[0] + a, c[1] + b, c[2] + d].join()) || []) { const h = H[o], g = 1 - Math.abs(h.t - t) / 0.06, e = 1 - Math.hypot(h.C[0] - C[0], h.C[1] - C[1], h.C[2] - C[2]) / 0.005; if (g <= 0 || e <= 0 || q.nrm[o * 3] * N[0] + q.nrm[o * 3 + 1] * N[1] + q.nrm[o * 3 + 2] * N[2] < 0.85) continue; sum += g * e; for (let i = 0; i < 3; i++) M[k * 3 + i] += g * e * V[o * 3 + i]; } for (let i = 0; i < 3; i++) M[k * 3 + i] = sum ? M[k * 3 + i] / sum : V[k * 3 + i]; }
    const W = new Float64Array(x.pos.length / 3), reach = new Float64Array(W.length).fill(1); own.forEach((v, k) => { W[v] = M[k * 3 + 1]; }); if (fixed) for (let t = 0; t < x.idx.length; t += 3) for (let e = 0; e < 6; e++) { const a = x.idx[t + e % 3], b = x.idx[t + (e < 3 ? e + 1 : e + 2) % 3]; if (W[a] < 0.02 || W[b] > 0.1 || x.ao[b * 2] < 153) continue;
      reach[a] = Math.min(reach[a], (0.03 / Math.max(0.03, Math.hypot(x.pos[a * 3] - x.pos[b * 3], x.pos[a * 3 + 1] - x.pos[b * 3 + 1], x.pos[a * 3 + 2] - x.pos[b * 3 + 2]))) ** 2); }
    for (let k = 0; k < n; k++) { const v = own[k], N = at(q.nrm, k); if (spoil ? N[1] < -0.7 : overLid(at(q.pos, k), N)) { dark++; x.ao[v * 2] = Math.min(x.ao[v * 2], spoil ? 112 : 140); continue; }
      const r = M[k * 3], w = M[k * 3 + 1] * reach[v], was = x.ao[v * 2] / 255, to = Math.min(was, shown(at(q.pos, k)) ? 0.35 + 0.1 * Math.min(1, r / 0.4) : 0.20 + 0.34 * r); if (w > 0.004) { dark++; x.ao[v * 2] = Math.round(255 * (was + (to - was) * w)); }
      x.ao[v * 2 + 1] = Math.round(255 * (1 - M[k * 3 + 2] * reach[v])); } }
  return dark;
}
/** Corners of a simplified mesh whose normal lies more than 72 degrees off their own triangle (45 on one of more than 100 square centimetres: no round edge has such large ones in L0): where a thin edge collapses, a corner of the skin can keep the normal of the edge's own face, and a hand-sized
 *  triangle at the end of a flap's lip mirrored the sky.  Those triangles alone get the normals and the light of the original `m` anew (glbpack.mjs relight, as all of L1).  -> [mesh, triangles changed] */
function upright(s, m) {
  const good = [], bad = []; for (let t = 0; t < s.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map(e => s.idx[t + e] * 3), u = [0, 1, 2].map(k => s.pos[b + k] - s.pos[a + k]), v = [0, 1, 2].map(k => s.pos[c + k] - s.pos[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    (l > 1e-7 && [a, b, c].some(i => s.nrm[i] * n[0] + s.nrm[i + 1] * n[1] + s.nrm[i + 2] * n[2] < (l > 0.02 ? 0.7 : 0.3) * l) ? bad : good).push(s.idx[t], s.idx[t + 1], s.idx[t + 2]); }
  if (!bad.length) return [s, 0];
  const r = G.relight({ ...s, idx: Uint32Array.from(bad) }, m, { reach: 0.002 }), nv = s.pos.length / 3, cat = (A, a, b) => { const o = new A(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  return [{ ...s, pos: cat(Float64Array, s.pos, r.pos), nrm: cat(Float32Array, s.nrm, r.nrm), ao: cat(Uint8Array, s.ao, r.ao), mid: cat(Uint32Array, s.mid, r.mid), idx: Uint32Array.from([...good, ...Array.from(r.idx, i => i + nv)]) }, bad.length / 3];
}
export async function buildLevels(src, { S, rays = 96, threads = 1, fast = false, exact = false, tune = {}, limits = {} }) {
  const { json } = src, kept = src.parts.slice(), M = json.materials, byNode = new Map(kept.map(p => [p.node, p]));
  const matId = (name) => { let i = M.findIndex(m => m.name === name); if (i < 0) { if (name !== 'glass_far') return -1; i = M.push(GLASS_FAR) - 1; } return i; };
  // nw, aw: weights of a change of the normal and of the baked light in the simplifier's error. They work far below their nominal unit (metres per 1): under 0.1 they change nothing, at 1 the
  // beads of a corrugated elevator keep their shading and the light under a wing its shape, for 8 % more triangles (measured on the smoke test)
  // (reach: no point of the original farther than twice the level's error from the result, simplify.mjs)
  const E = (k) => ({ error: LEVELS[k].error, reach: 2 * LEVELS[k].error, rim: 0.6 * LEVELS[k].error }), T = { L0: { ...E('L0'), nw: 1, aw: 1 }, L1: { ...E('L1'), nw: 0.3, aw: 0.3 }, L2: { ...E('L2'), nw: 0.006, aw: 0.004, prune: true, crumbs: 0.024, flat: [0.08, 0.008], wires: LEVELS.L2.wires, even: 0.004 }, L3: { ...E('L3'), nw: 0.05, aw: 0, prune: true }, S0: { ...E('S0'), nw: 0, prune: true, crumbs: 0.012, flat: [0.06, 0.006], wires: 0.004, even: 0.002 },
    cabin: { error: 0.0025, nw: 0.02, aw: 0.01 } };
  for (const [k, v] of Object.entries(tune)) T[k] = { ...T[k], ...v };
  const kindOf = (p) => (moves(p.extras.pivot) ? p.extras.pivot.kind : null), chain = (p) => { const c = []; for (let q = p; q; q = byNode.get(q.parent)) if (kindOf(q)) c.push(q); return c; };
  const opaque = (x) => M[x.mat].alphaMode !== 'BLEND', inside = (p, x) => p.extras.group === 'Interior' || LINING.test(x.name), top = (p) => { const c = chain(p); return c.length ? kindOf(c[c.length - 1]) : null; }, still = (p) => !top(p);
  const stat = { source: kept.reduce((s, p) => s + G.triCount(p.prims), 0), hidden: 0, welded: 0, stitched: 0, split: 0, tyres: {}, strips_low: {} };
  for (const p of kept) for (const x of p.prims) if (inside(p, x)) x.inside = true;

  // ---- tyres of the air
  const synth = (id, name, up, show, prims) => { const p = { id, extras: { part: id, name, group: up.extras.group, show }, node: 1e6 + kept.length, parent: up.node, at: up.at.slice(), prims }; byNode.set(p.node, p); kept.push(p); };
  for (const g of src.parts) { const L = g.prims.filter(x => TYRE.test(x.name)); if (!L.length) continue; let y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const x of L) if (!STRIP.test(x.name)) for (let i = 0; i < x.pos.length; i += 3) { y0 = Math.min(y0, x.pos[i + 1]); y1 = Math.max(y1, x.pos[i + 1]); z0 = Math.min(z0, x.pos[i + 2]); z1 = Math.max(z1, x.pos[i + 2]); }
    const r = (z1 - z0) / 2, h = y1 - r, squat = r - (h - y0), tag = g.id.replace(/^gear_|_steer$/g, ''); stat.tyres[g.id] = { radius_m: +r.toFixed(4), squat_mm: +(1000 * squat).toFixed(1) }; if (squat < 0.0015) continue;
    g.prims = g.prims.filter(x => !L.includes(x)); synth('tyre_' + tag, 'Tyre on the ground', g, 'ground', L); synth('tyre_' + tag + '_air', 'Tyre in the air', g, 'air', L.map(x => G.mirrored(x, h))); kept[kept.length - 1].axle = h; if (squat > 2 * LEVELS.L2.error) for (const p of kept.slice(-2)) p.both2 = true; }

  // ---- shared edges; long triangles split for the baked light
  const groupKey = (p) => { const c = chain(p); return (c.length ? c[0].id : 'static') + (p.extras.show ? '#' + p.extras.show : ''); }, welds = new Map();
  for (const p of kept) { const k = groupKey(p); if (!welds.has(k)) welds.set(k, []); welds.get(k).push(...p.prims.filter(x => !STRIP.test(x.name))); }
  for (const L of welds.values()) { stat.welded += G.weld(L, 1.2e-4); stat.stitched += G.stitch(L); }
  // neighbours wound against each other: the simplifier can take nothing away there, and one of the two shows its back.  A fault of the builder, listed for it (test_fleet.mjs)
  stat.opposed = {}; for (const p of src.parts) for (const x of p.prims) { if (STRIP.test(x.name)) continue; const id = new Map(), v = new Uint32Array(x.pos.length / 3), E = new Set(); let n = 0; for (let i = 0; i < v.length; i++) { const k = x.pos[i * 3] + ',' + x.pos[i * 3 + 1] + ',' + x.pos[i * 3 + 2]; let q = id.get(k); if (q === undefined) id.set(k, q = id.size); v[i] = q; }
    for (let t = 0; t < x.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = v[x.idx[t + e]], b = v[x.idx[t + (e + 1) % 3]], k = a * 4194304 + b; if (a !== b && E.has(k)) n++; E.add(k); } if (n) stat.opposed[p.id + ' ' + x.name] = n; }
  const lit = (x) => !LAMP.test(x.name) && opaque(x);
  if (!fast) for (const p of kept) { stat.split += G.refine(p.prims.filter(x => lit(x) && !x.inside && !STRIP.test(x.name)), chain(p).some(q => /^(gear|brace)$/.test(kindOf(q))) || /^gear_|^nose_steer|^skids|^wheel_/.test(p.id) ? 0.05 : 0.25); G.refine(p.prims.filter(x => x.inside), 0.08); }
  say(`read ${stat.source} triangles in ${src.parts.length} parts; on a shared edge ${stat.welded}, on open edges ${stat.stitched}, split ${stat.split}`);

  // the open edges as built (simplify.mjs opts.rims): those that come up where hidden triangles are taken out need no care
  const rims = new Set(), f32 = new Float32Array(3); for (const L of welds.values()) { const m = G.merge(L.filter(x => !LAMP.test(x.name))), id = new Map(), at3 = [], v = new Uint32Array(m.mid.length); for (let i = 0; i < v.length; i++) { for (let k = 0; k < 3; k++) f32[k] = m.pos[i * 3 + k]; const k = f32[0] + ',' + f32[1] + ',' + f32[2]; let q = id.get(k); if (q === undefined) { id.set(k, q = id.size); at3.push(k); } v[i] = q; }
    const E = new Map(); for (let t = 0; t < m.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = v[m.idx[t + e]], b = v[m.idx[t + (e + 1) % 3]], k = Math.min(a, b) * 4194304 + Math.max(a, b); E.set(k, (E.get(k) || 0) + 1); } for (const [k, n] of E) if (n === 1) { const b = k % 4194304; rims.add(at3[b]); rims.add(at3[(k - b) / 4194304]); } }
  for (const k of ['L0', 'L1', 'L2', 'S0']) T[k] = { ...T[k], rims };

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
    const soup = (sel) => soupOf(kept.filter(sel).flatMap(p => p.prims.filter(x => opaque(x) && !STRIP.test(x.name))), x => (posed.get(x) || x).pos), GEAR = new Set(['gear', 'gear_door', 'brace', 'steer', 'wheel']), air = (p) => p.extras.show === 'air';
    // occluders: 0 the airframe alone (what moves must not leave its shade on it), 1 with the gear down, 2 with what spins, 3 with the round tyres; other movers only against themselves
    const occ = [soup(p => still(p) && !air(p)), soup(p => (still(p) || GEAR.has(top(p))) && !air(p)), soup(p => (still(p) || top(p) === 'spin') && !air(p)), soup(p => (still(p) || GEAR.has(top(p))) && p.extras.show !== 'ground')], jobs = [], own = new Map();
    for (const p of kept) { const L = p.prims.filter(x => !x.inside && lit(x)); if (!L.length) continue; const t = top(p); let o = air(p) ? 3 : still(p) ? 0 : GEAR.has(t) ? 1 : t === 'spin' ? 2 : -1;
      if (o < 0) { const r = chain(p).pop(); if (!own.has(r.id)) { own.set(r.id, occ.length); occ.push(soup(q => { const c = chain(q); return c.length && c[c.length - 1].id === r.id; })); } o = own.get(r.id); }
      jobs.push({ prims: L.map(x => (posed.has(x) ? { ...posed.get(x), src: x, ao: x.ao, idx: x.idx } : x)), occ: o }); }
    await G.bakeAmbient(jobs, occ, { rays, threads });
    for (const j of jobs) for (const x of j.prims) if (x.src) { x.src.ao = x.ao; x.src.hidden = x.hidden; }
    for (const L of welds.values()) { const q = L.filter(x => x.hidden); if (q.length) { G.smoothAmbient(q, { fill: true, passes: 2 }); calm(q); } }
    // light between the aircraft's own surfaces, which the rays do not count (Jimenez et al. 2016: ao / (1 - A (1 - ao)), A = the reflectance around).  The paint is not known
    // here (one mesh, many palettes): A 0.5, between a white body (0.72 on the SF50) and a dark belly [inf].  inlet_wall, the light wall of an engine's inlet, sees little but itself: its own reflectance
    for (const p of kept) for (const x of p.prims) { const A = top(p) === 'spin' || /^(livery_|slot_upper|antenna_white)/.test(x.name) ? 0.5 : x.name === 'inlet_wall' ? lum(x) : 0; if (A && x.ao && !x.inside) for (let i = 0; i < x.ao.length; i += 2) { const a = x.ao[i] / 255; x.ao[i] = Math.round(255 * a / (1 - A * (1 - a))); } }
    // (glbpack.mjs hiddenFaces casts from points on the faces too: a large face whose corners alone are buried stays)
    const flat = jobs.flatMap(j => j.prims), gone = new Map(); if (G.hiddenFaces) (await G.hiddenFaces(jobs, occ, { rays, threads })).forEach((h, i) => gone.set(flat[i].src || flat[i], h));
    for (const p of kept) if (still(p)) for (const x of p.prims) { if (!x.hidden || STRIP.test(x.name)) continue; const H = gone.get(x), I = []; for (let t = 0; t < x.idx.length; t += 3) if (H ? H[t / 3] : x.hidden[x.idx[t]] && x.hidden[x.idx[t + 1]] && x.hidden[x.idx[t + 2]]) stat.hidden++; else I.push(x.idx[t], x.idx[t + 1], x.idx[t + 2]); if (I.length < x.idx.length) x.whole = x.idx; x.idx = Uint32Array.from(I); }
    for (const p of kept) p.prims = p.prims.filter(x => x.idx.length); const G2 = kept.filter(p => (still(p) || SURFACE.has(top(p))) && !air(p)), names = new Map(), lead = (p) => { const n = (chain(p)[0] || { id: '' }).id; if (!names.has(n)) names.set(n, names.size); return names.get(n); }, S2 = G2.map(p => soup(q => q === p));
    stat.gap_walls = await gapWalls(kept, { top, lead, lit, occluder: soup(p => G2.includes(p)), bodyOf: Uint16Array.from(G2.flatMap((p, i) => Array(S2[i].length / 9).fill(lead(p)))), rays: Math.max(48, rays >> 1), threads });
    say('light baked;', stat.hidden, 'hidden triangles left out,', stat.gap_walls, 'vertices of gap walls darkened');
  }

  // ---- L0 and L1: one simplification per mover group over its parts and materials
  const SLOTS = 1 + Math.max(...Object.values(LEVELS).map(L => L.lod)), empty = () => Array.from({ length: SLOTS }, () => []), levels = kept.map(empty), body = { id: 'lod_body', extras: { part: 'lod_body', name: 'Body of the far levels', group: 'Far' }, node: 2e6, parent: -1, at: [0, 0, 0], prims: [] };
  const put = (lod, prims) => { for (const x of prims) levels[Math.floor(x.mat / 1000)][lod].push({ ...x, mat: x.mat % 1000 }); }, groups = new Map();
  kept.forEach((p, i) => { for (const x of p.prims) { const key = groupKey(p) + '|' + (STRIP.test(x.name) ? 'strip' : LAMP.test(x.name) ? 'lamp' : x.inside ? 'in' : 'out'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ ...x, mat: i * 1000 + x.mat }); } });
  const nCab = [...groups].filter(([k]) => k.endsWith('|in')).reduce((s, [, L]) => s + G.triCount(L), 0);
  const late = []; for (const [key, L] of groups) { const [grp, what] = key.split('|'); if (what === 'strip') continue; const m = join(G.merge(L));
    if (what === 'in') { put(0, G.split(m));   // the cabin of L1: as coarse as its share of the budget asks for, never beyond 20 mm
      const share = (limits.L1 ? 0.12 * limits.L1 : 6000) * G.triCount(L) / Math.max(1, nCab); let s; for (const e of [0.008, 0.012, 0.016, 0.02]) { s = fit(S, m, { error: e, nw: 0.02, aw: 0.01 }); stat.cabin_L1_error = Math.max(stat.cabin_L1_error || 0, e); if (s.idx.length / 3 <= share) break; }
      put(1, G.split(G.relight(s, m, { reach: 0.03 }))); continue; }
    late.push([m, what, grp]); }
  // L0: weights 1, less where the triangle limit asks for it
  { const cap = limits.L0 ? 0.9 * limits.L0 - levels.reduce((s, l) => s + G.triCount(l[0]), 0) - src.parts.reduce((s, p) => s + G.triCount(p.prims.filter(x => STRIP.test(x.name))), 0) : Infinity; let S0; for (const w of exact ? [0] : [1, 0.4, 0.15, 0.05]) { S0 = late.map(([m]) => (exact ? m : fit(S, m, { ...T.L0, nw: w * T.L0.nw, aw: w * T.L0.aw }))); stat.L0_weight = w; if (S0.reduce((q, m) => q + m.idx.length / 3, 0) <= cap) break; }
    if (!exact) S0.forEach((q, i) => { const [r, n] = upright(q, late[i][0]); S0[i] = r; stat.L0_relit = (stat.L0_relit || 0) + n; });
    late.forEach(([m, what, grp], i) => { put(0, G.split(S0[i])); const strips = groups.get(grp + '|strip'); if (what === 'out' && strips) { const r = reseat(S, strips, m, S0[i]); put(0, r.prims); if (r.low) stat.strips_low[grp] = +r.low.toFixed(4); } }); }
  // L1: within 1 mm where its limit leaves room, within 1.5 mm otherwise (up to 2 mm, a twelfth of a pixel where the level begins, for a type that would pass its limit)
  { const cap = limits.L1 ? 0.9 * limits.L1 - levels.reduce((s, l) => s + G.triCount(l[1]), 0) : Infinity; let S1, n = Infinity; for (const [e, w, last] of [[T.L1.error / 1.5, 1], [T.L1.error / 1.5, 0.3], [T.L1.error, 0.3], [T.L1.error, 0.05], [1.1 * T.L1.error, 0, true], [1.2 * T.L1.error, 0, true], [T.L1.error / 0.75, 0, true]]) { if (last && n <= cap + 0.1 * limits.L1) break; S1 = late.map(([m, what]) => fit(S, m, { ...T.L1, nw: w * T.L1.nw, aw: (last ? 0.1 : w) * T.L1.aw, error: what === 'lamp' ? Math.min(e, 0.001) : e, reach: last ? 1.9 * T.L1.error : 2 * e, dense: last ? 4 : 0 })); stat.L1_error_mm = +(1000 * e).toFixed(2); stat.L1_weight = +(w * T.L1.nw).toFixed(3); n = S1.reduce((q, m) => q + m.idx.length / 3, 0); if (n <= cap) break; }
    stat.L1_beyond_reach = S1.reduce((q, m) => q + m.far, 0); late.forEach(([m], i) => put(1, G.split(G.relight(S1[i], m, { reach: 0.004 })))); }
  say('L0', levels.reduce((s, l) => s + G.triCount(l[0]), 0), `(${stat.L0_relit || 0} relit)`, 'L1', levels.reduce((s, l) => s + G.triCount(l[1]), 0));

  // ---- L2 and S0: merged into the kept movers
  // (the kinds of LEVELS.L2.keep, and any other mover that swings more than half a pixel where L2 begins, 40 mm, over the deflections the app draws)
  const swing = (p) => { const v = p.extras.pivot, deg = v.kind === 'aileron' ? DRAWN.roll * Math.max(...v.range.map(Math.abs)) : v.kind === 'steer' ? DRAWN.yaw * v.pedal_deg : 0; if (!deg) return 0; const l = Math.hypot(...v.axis), a = v.axis.map(x => x / l); let r = 0; for (const x of p.prims) for (let i = 0; i < x.pos.length; i += 3) { const d = [0, 1, 2].map(k => x.pos[i + k] - v.origin[k]), h = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; r = Math.max(r, d[0] * d[0] + d[1] * d[1] + d[2] * d[2] - h * h); } return 2 * Math.sin(deg * Math.PI / 360) * Math.sqrt(r); };
  const swings = new Set(kept.filter(p => kindOf(p) && !LEVELS.L2.keep.has(kindOf(p)) && swing(p) > 0.04).map(p => p.id)); if (swings.size) stat.L2_also_moves = [...swings];
  const at = new Map(kept.map((p, i) => [p.node, i])), host = (p, keep) => { for (let q = p; q; q = byNode.get(q.parent)) if (kindOf(q) && (keep.has(kindOf(q)) || (keep === LEVELS.L2.keep && swings.has(q.id)))) return at.get(q.node); return -1; }, bodyLevels = empty(), l2 = LEVELS.L2.lod, l3 = LEVELS.L3.lod, s0 = LEVELS.S0.lod;
  const slotOf = (h) => (h < 0 ? bodyLevels : levels[h]), sets = { L2: new Map(), S0: new Map() };
  // fan blades end with L1: farther away the dark disc behind them is what one sees of them, and they cast no shadow of their own out of the duct
  // a surface that is no mover here stands in its slot at rest: a tab overlaps the slot by 8 mm (the sun drew the slot of a tab as a row of dots in the shadow)
  const widen = (p) => { const L = p.prims, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const x of L) for (let k = 0; k < x.pos.length; k++) { lo[k % 3] = Math.min(lo[k % 3], x.pos[k]); hi[k % 3] = Math.max(hi[k % 3], x.pos[k]); }
    return L.map(x => { const pos = Float64Array.from(x.pos); for (let k = 0; k < pos.length; k++) { const c = k % 3; if (hi[c] - lo[c] < 0.05) continue; const m = (lo[c] + hi[c]) / 2; pos[k] = m + (pos[k] - m) * (1 + 0.016 / (hi[c] - lo[c])); } return { ...x, pos }; }); };
  // plain shapes of a leg: they take the place of everything that hangs on that mover here
  const plain = new Map((src.mid || []).map(p => { const h = at.get(p.parent), two = kept.filter(q => q.both2 && host(q, LEVELS.L2.keep) === h);   // leg -> [part it is drawn with in L2, shape, 'air' for the round tyre]
    return [h, p.prims.flatMap(x => (two.length && TYRE.test(x.name) ? two.map(q => [at.get(q.node), q.axle ? { ...G.mirrored(x, q.axle), name: x.name } : x, q.extras.show]) : [[h, x, 'both']]))]; }));
  if (plain.size && !fast) { const hull = kept.filter(p => still(p) && p.extras.show !== 'air').flatMap(p => p.prims.filter(x => opaque(x) && !STRIP.test(x.name)));
    const turned = (p, x) => { const pv = p.extras.pivot; if (kindOf(p) !== 'gear_door' || (pv.seq || 'transit') !== 'down' || pv.rest) return x; const R = rotAbout(pv.origin, pv.axis, (pv.open || 0) * Math.PI / 180), pos = x.pos.slice(), nrm = x.nrm.slice();   // (as above: baked in the pose it is seen in)
      for (let i = 0; i < pos.length; i += 3) { pos.set(xform(R, [pos[i], pos[i + 1], pos[i + 2]]), i); nrm.set(xdir(R, [nrm[i], nrm[i + 1], nrm[i + 2]]), i); } return { ...x, pos, nrm, ao: null, src: x }; };
    const all = [...plain].flatMap(([h, L]) => L.map(q => [turned(kept[h], q[1]), q[2]])), of = (w) => all.filter(q => q[1] === w).map(q => q[0]), prims = all.map(q => q[0]);
    await G.bakeAmbient([{ prims: [...of('both'), ...of('ground')], occ: 0 }, { prims: of('air'), occ: 1 }], [soupOf([...hull, ...of('both'), ...of('ground')]), soupOf([...hull, ...of('both'), ...of('air')])], { rays, threads }); G.smoothAmbient(prims, { fill: true, reach: 0.1, passes: 1 }); for (const x of prims) if (x.src) x.src.ao = x.ao; }
  // a tyre that is pressed in by more than an outline of L2 may be off (the main wheels of a jet: 23 mm) keeps both its shapes there too, each on its own part (both2)
  const push = (k, h, y) => { if (!sets[k].has(h)) sets[k].set(h, []); sets[k].get(h).push(y); };
  for (const p of kept) { if (p.extras.detail || (p.extras.show === 'air' && !p.both2)) continue; const prims = kindOf(p) === 'tab' ? widen(p) : p.prims;
    for (const x of prims) { if (STRIP.test(x.name) || (/^fan_[LR]/.test(p.id) && /^(fan|titanium)/.test(x.name))) continue; const h2 = p.both2 ? at.get(p.node) : host(p, LEVELS.L2.keep), hs = host(p, LEVELS.L2.keep); if (plain.has(hs)) continue;
      if (opaque(x) && p.extras.show !== 'air') push('S0', hs, x); if (x.inside) continue; let mat = x.mat; const f = FOLD[M[mat].name]; if (f) { const i = matId(f); if (i >= 0 && M[i].alphaMode !== 'BLEND') mat = i; } if (M[mat].alphaMode === 'BLEND') mat = matId('glass_far'); push('L2', h2, { ...x, mat }); } }
  for (const [h, L] of plain) for (const [i, x, when] of L) { push('L2', i, x); if (when !== 'air') push('S0', h, x); }
  // within its budget and never coarser than the level's error.  The simplifier's results scatter: of the settings that fit, finest first, up to four are held against the
  // surfaces they came from (sil.mjs compare: area over all, gap for every mover on its own, so that a cove counts whose flap covers it at rest) and the best is kept
  { const { crumbs, flat, wires, judge = !fast, ...how } = T.L2, M2 = [...sets.L2].map(([h, L]) => [h, sift(join(G.merge(L), 180), { crumbs, flat, wires })]).filter(([, m]) => m.idx.length), uncut = () => M2.map(([h]) => [h, sift(join(G.merge(sets.L2.get(h).map(x => (x.whole ? { ...x, idx: x.whole } : x))), 180), { crumbs, flat, wires })]), cap = limits.L2 || Infinity, whole = (L) => { const S = L.map(m => soupOfMesh(m)), o = new Float32Array(S.reduce((s, x) => s + x.length, 0)); let k = 0; for (const x of S) { o.set(x, k); k += x.length; } return o; }, D = directions13(), A = whole(M2.map(([, m]) => m)); let S2 = null, from = M2, best = Infinity, tried = 0;
    const score = (X) => { const a = compare(A, whole(X), D, 0.01), g = M2.map(([, m], i) => (X[i].idx.length ? compare(soupOfMesh(m), soupOfMesh(X[i]), D, 0.01) : { gap: 0 })), w = g.reduce((b, x, i) => (x.gap > g[b].gap ? i : b), 0), { gap, side, at: p } = g[w]; stat.L2_tried[stat.L2_tried.length - 1].push(+(100 * a.area).toFixed(2), +(1000 * gap).toFixed(1), `${M2[w][0] < 0 ? 'body' : kept[M2[w][0]].id} ${side} ${p && p.map(v => v.toFixed(3))}`); return Math.max(a.area / LEVELS.L2.silhouette, gap / (2 * LEVELS.L2.error)); }; stat.L2_tried = [];   // [error, rim, reach, even, triangles, area %, gap mm, where]
    for (const [k, rim, reach, gain, last] of [[0.5, 0.6, 1.5], [0.7, 0.6, 1.5], [1, 0.6, 1.5], [1, 1, 1.5], [1, 1, 1.7], [1, 2, 1.5], [1, 2, 1.7], [1, 2, 1.7, 0.8], [1, 2, 2], [1, 2, 2, 0.8], [1, 2, 2, 0.4, true]]) { if (last && best < 1) break;   // (the last only where nothing else keeps both the limit and the outline: from the surfaces with their hidden triangles, whose ragged edges cost more than they do, and by the place of every point alone: its light and its normal are taken anew from the original below)
      if (S2 && best < 1 && (rim > 1 || tried > 3)) break; if (!judge && rim < 1) continue; const e = k * T.L2.error, F = last ? uncut() : M2, X = F.map(([h, m]) => fit(S, m, { ...how, ...(last ? { nw: 0, aw: 0, dense: 8 } : {}), gain: gain || 0.4, error: h < 0 ? e : Math.min(e, T.L2.error / 2), reach: reach * e, rim: rim * e })), n = X.reduce((q, m) => q + m.idx.length / 3, 0); stat.L2_tried.push([k, rim, reach, gain || 0.4, n]); if (last) stat.L2_by_place = true;
      const q = n > cap ? 1e6 + n : !judge ? 0.99 : score(X); if (q < best) { best = q; S2 = X; from = F; stat.L2_error_mm = +(1000 * e).toFixed(1); stat.L2_rim_mm = +(1000 * Math.min(rim, reach) * e).toFixed(1); stat.L2_reach_mm = +(1000 * reach * e).toFixed(1); stat.L2_even = gain || 0.4; stat.L2_outline = +q.toFixed(2); } if (q < 1e6) tried++; if (tried && (best < 0.7 || !judge)) break; }
    stat.L2_beyond_reach = S2.reduce((q, m) => q + m.far, 0); from.forEach(([h, m], i) => slotOf(h)[l2].push(...G.split(G.relight(S2[i], m, { reach: 0.012 })))); }
  // S0 within its 4 mm; where that passes the type's limit (a jet) within 6, 8 or 10 mm: getShadow (js/shaders/common.js) asks 1.5 texels in front of a surface, 4 cm in the finest map
  { const J = [...sets.S0].flatMap(([h, L]) => [false, true].map(inn => [h, L.filter(x => !!x.inside === inn), inn, L[0].mat])).filter(([, L]) => L.length).map(([h, L, inn, mat]) => [h, bare(G.merge(L), mat), inn]); let X = null;
    for (const k of [1, 1.5, 2, 2.5]) { X = J.map(([, m, inn], i) => (inn ? (X ? X[i] : fit(S, m, { error: 0.03, nw: 0, prune: true, crumbs: 0.05 })) : fit(S, m, k === 1 ? T.S0 : { ...T.S0, error: k * T.S0.error, reach: k * T.S0.reach, rim: k * T.S0.rim }))); stat.S0_error_mm = +(1000 * k * T.S0.error).toFixed(1); if (X.reduce((q, m) => q + m.idx.length / 3, 0) <= (limits.S0 || Infinity)) break; }
    J.forEach(([h], i) => slotOf(h)[s0].push(...G.split(X[i]))); }

  // ---- L3: the builder's far shapes
  if (src.far.length) { stat.l3 = 'far shapes of the builder'; const by3 = new Map(); for (const p of src.far) { const q = byNode.get(p.parent), h = q ? host(q, LEVELS.L3.keep) : -1; if (!by3.has(h)) by3.set(h, []); by3.get(h).push(...p.prims); }
    if (!fast) { const st = by3.get(-1) || [], all = [...by3.values()].flat(); await G.bakeAmbient([...by3].map(([h, prims]) => ({ prims, occ: h < 0 ? 0 : 1 })), [soupOf(st), soupOf(all)], { rays, threads }); for (const L of by3.values()) G.smoothAmbient(L, { fill: true, reach: 0.3, passes: 1 }); }
    for (const [h, L] of by3) slotOf(h)[l3].push(...G.split(G.merge(L))); }
  else { stat.l3 = 'L2 within 40 mm: the type brings no far shape'; for (const l of [bodyLevels, ...levels]) if (l[l2].length) { const m = G.merge(l[l2]); l[l3].push(...G.split(G.relight(fit(S, m, T.L3), m, { reach: 0.05 }))); } }
  const parts = kept.map((p, i) => ({ ...p, levels: levels[i] })); if (bodyLevels.some(l => l.length)) parts.push({ ...body, levels: bodyLevels });
  stat.triangles = Object.fromEntries(Object.entries(LEVELS).map(([k, L]) => [k, parts.reduce((s, p) => s + G.triCount(p.levels[L.lod]), 0)])); stat.triangles.interior = kept.reduce((s, p, i) => s + G.triCount(levels[i][0].filter(x => inside(p, { name: M[x.mat].name }))), 0);
  stat.movers = Object.fromEntries(['L2', 'S0', 'L3'].map(k => [k, parts.filter(p => p.id !== 'lod_body' && p.levels[LEVELS[k].lod].length).map(p => p.id)]));
  say('triangles', JSON.stringify(stat.triangles), '; movers L2', stat.movers.L2.length, 'L3', stat.movers.L3.length); return { json, parts, stat };
}
