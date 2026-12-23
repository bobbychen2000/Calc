// Close-up detail of the 777-300ER, joined to the imported model when it is loaded (docs/phase4/moving_parts.md "Detail"): the back of the engines, flaps, slats and
// their fairings, the undercarriage with doors and bays, aerials, lamps, dischargers. Pure (no WebGL, no DOM); js/live/models.js joins it, js/live/aircraft.js shows it
// near the camera. Positions are taken from the model that is being detailed; what no source gives is [inf]. Coordinates: x forward (nose 0), y up, z starboard.
import { Kit, V, outside } from './detail_kit.js'; import { MAT } from './detail_mats.js'; import { engine, strake, inlet, cowls } from './detail_engine.js';
import { flaps, spoilers, bayOutlines, slats, fairings, AXES } from './detail_wing.js';
import { mainGear, mainBay, doorBack, bellyDoor, noseGear, noseBay, braceDoor } from './detail_gear.js';
import { aerials, wick, rootLamps, tipLamp, apu, APU, finNose } from './detail_small.js'; import { bow, behind, BOW_END, ramInlet, ramOutline } from './detail_belly.js';
import { PART, PARTS as P } from './rig.js'; import { cutNose, putNose } from './flightdeck_join.js';

/** the surfaces of the wing as functions of x at a given z, from the triangles of the model */
function wingOf(M, piece) {
  const T = []; for (let t = 0; t < M.find.of.length; t++) if (piece(M.find.of[t], t)) { const q = [0, 1, 2].map(c => { const i = M.idx[t * 3 + c] * 3; return [M.pos[i], M.pos[i + 1], M.pos[i + 2]]; }); T.push(q); }
  const cache = new Map(), sec = (z) => { const k = Math.round(z * 200); let s = cache.get(k); if (!s) { s = []; for (const q of T) { if (Math.max(q[0][2], q[1][2], q[2][2]) < z || Math.min(q[0][2], q[1][2], q[2][2]) > z) continue; const cr = []; for (let c = 0; c < 3; c++) { const a = q[c], b = q[(c + 1) % 3]; if ((a[2] - z) * (b[2] - z) < 0) { const u = (z - a[2]) / (b[2] - a[2]); cr.push([a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])]); } } if (cr.length === 2) s.push(cr); } cache.set(k, s); } return s; };
  const at = (x, z, f) => { let y = null; for (const [a, b] of sec(z)) { if (Math.max(a[0], b[0]) < x || Math.min(a[0], b[0]) > x || Math.abs(a[0] - b[0]) < 1e-6) continue; const v = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); if (y === null || f(v, y)) y = v; } return y; };
  return { up: (x, z) => at(x, z, (a, b) => a > b), lo: (x, z) => at(x, z, (a, b) => a < b), le: (z) => Math.max(...sec(z).flat().map(p => p[0])), te: (z) => Math.min(...sec(z).flat().map(p => p[0])), sec };
}

/**
 * M: { pos, nrm, uv, col, extra, idx, nv, zone, find (rig.js findParts), rig (buildRig), gear (gearPivots), tex: texture number per triangle, dims }
 * -> { hide: 1 for each triangle of the model that the detail replaces, G: Map texture -> arrays (detail_kit.js), info }
 */
export function buildDetail(M) {
  rounder.cut = []; const K = new Kit(), { find, idx, pos } = M, nT = find.of.length, hide = new Uint8Array(nT), G = find.pieces, mid = (g) => (g.bb[2] + g.bb[5]) / 2; const pc = (f) => G.map((g, i) => (f(g, i) ? i : -1)).filter(i => i >= 0), drop = (f) => { const S = new Set(pc(f)); for (let t = 0; t < nT; t++) if (S.has(find.of[t])) hide[t] = 1; return S.size; };
  const wingK = new Set(pc(g => g.bb[0] < -48 && g.bb[3] > -27.5 && Math.abs(mid(g)) > 10 && g.n > 400)), slatK = new Set(pc(g => g.n === 10 && g.bb[3] > -28 && g.bb[0] < -30)), W = wingOf(M, (k) => wingK.has(k) || slatK.has(k));   // (with its inboard slat)
 
  for (const side of [1, 0]) { K.mir = side ? 1 : -1; engine(K); inlet(K, { wall: false }); strake(K); }   // (where and how large: ENG_77W in stretch.js, which has moved the model's own nacelle there)
  // trailing and leading edges
  const S = M.rig.surf, axis2 = (n, h) => { for (const side of [0, 1]) { const m = side ? 1 : -1, pt = P[n + (side ? 'R' : 'L')]; S[pt] = { p: [h.p[0], h.p[1], h.p[2] * m], a: [h.a[0] * m, h.a[1] * m, h.a[2]], ...(h.f ? { f: [h.f[0], h.f[1], h.f[2] * m] } : null) }; } };
  for (const side of [1, 0]) { K.mir = side ? 1 : -1; flaps(K, side); const h = { ...slats(K, side, W), ...fairings(K, side, W) }; if (side) for (const n in h) axis2(n, h[n]); const Q = panels(M, side); spoilers(K, side, Q); carve(M, K, hide, (t) => wingK.has(find.of[t]), bayOutlines(Q, side), side); } for (const n in AXES) axis2(n, AXES[n]);
  drop((g) => g.panel); drop((g, i) => slatK.has(i)); for (let t = 0; t < nT; t++) { const i = idx[t * 3]; if (wingK.has(find.of[t]) && M.tex[t] < 0 && Math.abs(pos[i * 3 + 2]) > 11 && Math.abs(M.col[i * 4] - 0.8) < 0.01) hide[t] = 1; }   // (its strip for a slat)
  drop((g, i) => [30, 28, 80, 92, 12].includes(g.n) && parted(find, i)); drop(g => g.n === 28 && g.bb[0] < -38 && Math.abs(mid(g)) > 13 && Math.abs(mid(g)) < 20); drop(g => g.n === 42 && g.bb[0] < -37);
  // the two cowls of each nacelle made round (they have 32 sides); their inner sides go
  const nac = new Set(pc(g => Math.abs(mid(g)) > 8 && Math.abs(mid(g)) < 12 && (g.n === 512 || g.n === 1216) && g.bb[3] < -26 && g.bb[0] > -33)), L = []; for (let t = 0; t < nT; t++) if (nac.has(find.of[t])) { hide[t] = 1; L.push(t); } cowls(M, K, L);
  small(M, K, W, hide, drop, pc); finNose(M, K);
  undercarriage(M, K, hide, drop, pc); const nose = M.head ? cutNose(M, hide, rounder.cut) : null;   // (the new nose with its cockpit windows: js/aircraft/flightdeck.js)
  // round outlines: the body has 36 sides
  const skin = new Set(pc(g => g.n > 300 && !g.gear && Math.abs(mid(g)) < 0.4)); rounder(M, K, hide, (t) => skin.has(find.of[t]) && !hide[t], () => 2);
  { for (let t = 0; t < nT; t++) { const g = G[find.of[t]]; if (Math.abs(mid(g)) < 8 || Math.abs(mid(g)) > 12 || g.bb[3] < -26.6 && g.n !== 224 || ![704, 224, 1216].includes(g.n)) continue; if (g.n === 1216 ? M.extra[idx[t * 3] * 4 + 1] % 8 > 1.5 : g.bb[3] > -27.6) hide[t] = 1; } }   // (its inlet lip and inner wall; one of the two is a piece with the cowl)
  drop(g => g.n === 12 && g.bb[0] > -27.3 && g.bb[3] < -27.0 && g.bb[1] < -3.4 && g.bb[4] < -3.1 && Math.abs(mid(g)) < 2.7);   // (a loose white box under the port air inlet of the fairing; starboard has none)
  // the model's core, its spikes, its slab of a pylon and its strake
  const n1 = drop(g => Math.abs(mid(g)) > 8 && Math.abs(mid(g)) < 12 && ((g.n === 224 && g.bb[0] < -34) || g.n === 64 || g.n === 96 || g.n === 152 || (g.n === 12 && g.bb[3] < -27.5 && g.bb[0] > -29)));
  M.rig.fine = true;   // (rounder wheels that flatten under load: rig.js)
  const deck = nose ? putNose(K, nose) : null; return { hide, G: K.done(), deck, info: { pieces: n1, tris: K.tris, clash: nose ? nose.clash : 0 } };
}

/** triangle t of the model without what lies inside the outline O (seen along the axis ax): the rest goes to K; -> the corners of what was cut out, or null when nothing was */
function cutOut(M, K, t, O, ax, ok) {
  const { idx, pos, nrm, uv, col, extra } = M, I = [0, 1, 2].map(c => idx[t * 3 + c]), C = I.map(i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]]); if (!ok(C)) return null; const [i, j] = ax === 1 ? [0, 2] : [0, 1], ccw = (C[1][i] - C[0][i]) * (C[2][j] - C[0][j]) - (C[2][i] - C[0][i]) * (C[1][j] - C[0][j]) > 0 ? C : [C[0], C[2], C[1]], r = outside(ccw, O, ax); if (!r) return null;
  const q = I[2]; for (const L of r.out) K.raw(M.tex[t], L.map(v => ({ p: v.slice(0, 3), n: V.unit(v.slice(3, 6)), u: v.slice(6, 8), c: [...col.subarray(q * 4, q * 4 + 4)], e: [...extra.subarray(q * 4, q * 4 + 4)] }))); rounder.cut.push(t); return r.inner;
}

/** openings in the upper skin of one wing, seen from above: every outline of O (counter-clockwise [x, z], convex) is cut out of the triangles that look up */
function carve(M, K, hide, has, O, side) {
  const { idx, pos, nrm, uv, col, extra } = M, m = side ? 1 : -1, box = O.map(L => [0, 1].flatMap(c => [Math.min(...L.map(p => p[c])), Math.max(...L.map(p => p[c]))]));
  for (let t = 0; t < hide.length; t++) {
    if (hide[t] || !has(t)) continue; const I = [0, 1, 2].map(c => idx[t * 3 + c]); if (I.some(i => pos[i * 3 + 2] * m < 2) || I.reduce((s, i) => s + nrm[i * 3 + 1], 0) < 0.9) continue; let L = [I.map(i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]])], cut = false; const c = L[0]; if ((c[1][0] - c[0][0]) * (c[2][2] - c[0][2]) - (c[2][0] - c[0][0]) * (c[1][2] - c[0][2]) < 0) L = [[c[0], c[2], c[1]]];
    O.forEach((o, k) => { const b = box[k], N = []; for (const p of L) { if (Math.max(...p.map(v => v[0])) < b[0] || Math.min(...p.map(v => v[0])) > b[1] || Math.max(...p.map(v => v[2])) < b[2] || Math.min(...p.map(v => v[2])) > b[3]) { N.push(p); continue; } const r = outside(p, o, 1); if (!r) { N.push(p); continue; } cut = true; N.push(...r.out); } L = N; });
    if (!cut) continue; hide[t] = 1; const q = I[2]; for (const p of L) K.raw(M.tex[t], p.map(v => ({ p: v.slice(0, 3), n: V.unit(v.slice(3, 6)), u: v.slice(6, 8), c: [...col.subarray(q * 4, q * 4 + 4)], e: [...extra.subarray(q * 4, q * 4 + 4)] })));
  }
}

/** aerials, dischargers, lamps; the model's boxes, its half-metre dischargers and the little fences on its wing tips (this type has none) go */
function small(M, K, W, hide, drop, pc) {
  const { find, idx, pos, rig } = M, G = find.pieces, mid = (g) => (g.bb[2] + g.bb[5]) / 2; const body = new Set(pc(g => g.n > 300 && !g.gear && Math.abs(mid(g)) < 0.4)), C = []; for (let t = 0; t < find.of.length; t++) if (body.has(find.of[t])) { const q = [0, 1, 2].map(c => { const i = idx[t * 3 + c] * 3; return [pos[i], pos[i + 1], pos[i + 2]]; }); if (Math.min(...q.map(p => p[2])) <= 0.05 && Math.max(...q.map(p => p[2])) >= 0.05) C.push(q); }
  const line = (x, f, d) => { let y = null; for (const q of C) for (let c = 0; c < 3; c++) { const a = q[c], b = q[(c + 1) % 3]; if ((a[0] - x) * (b[0] - x) > 0 || Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[2]) > 0.6 || Math.abs(b[2]) > 0.6) continue; const v = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); if (y === null || f(v, y)) y = v; } return y ?? d; };
  const drawn = (g) => { const k = G.indexOf(g), b = [-1e9, 1e9, -1e9, 1e9, -1e9]; for (let t = 0; t < find.of.length; t++) if (find.of[t] === k) for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c] * 3; b[0] = Math.max(b[0], pos[i]); for (const a of [1, 2]) { b[a * 2 - 1] = Math.min(b[a * 2 - 1], pos[i + a]); b[a * 2] = Math.max(b[a * 2], pos[i + a]); } } return [b[0], (b[1] + b[2]) / 2, (b[3] + b[4]) / 2]; };
  const box = (g) => g.n <= 24 && Math.abs(mid(g)) < 0.2 && g.bb[3] < -9 && g.bb[0] > -56 && !g.gear && (g.bb[4] > 3 || g.bb[1] < -3), rod = (g) => g.n === 12 && !g.gear && !g.panel && g.bb[3] - g.bb[0] > 0.3 && g.bb[4] - g.bb[1] < 0.06 && g.bb[5] - g.bb[2] < 0.06 && g.bb[3] < -40; for (const g of G) if (rod(g) && Math.abs(Math.abs(mid(g)) - 21) > 0.2) { const y = (g.bb[1] + g.bb[4]) / 2; if (g.bb[3] < -66) { const b = drawn(g); wick(K, [b[0] - 0.045, b[1], b[2]]); } else wick(K, [g.bb[3] - 0.1, y, mid(g)]); }   // (those of the tail stand where js/aircraft/stretch.js has put the model's, whose front ends lie 6 cm inside the trailing edge)
  drop(box); drop(rod); drop(g => g.n === 8 && g.bb[3] < -44 && Math.abs(mid(g)) > 30.5); drop(g => g.n === 8 && g.bb[3] < -32 && Math.abs(mid(g)) > 11 && Math.abs(mid(g)) < 29);
  const L = aerials(K, (x) => line(x, (a, b) => a > b, 3.18), (x) => line(x, (a, b) => a < b, -3.18)); let land; for (const side of [0, 1]) { K.mir = side ? 1 : -1; land = rootLamps(K, W); tipLamp(K, side, W); }
  { const L = [], port = (p) => p.every(q => q[2] < 0.021) && p.some(q => q[0] < -70), seam = (p) => p.every(q => q[0] < -72.79); for (let t = 0; t < hide.length; t++) { if (!body.has(find.of[t]) || hide[t] || idx.length <= t * 3) continue; const p = [0, 1, 2].map(c => { const i = idx[t * 3 + c] * 3; return [pos[i], pos[i + 1], pos[i + 2]]; }); if (!p.some(q => q[0] < -70)) continue; if (seam(p)) hide[t] = 1; else if (port(p)) L.push({ t, p }); }
    const skin = (x, y) => { let z = null; for (const { p: [a, b, c] } of L) { const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-7) continue; const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) { const h = u * a[2] + v * b[2] + (1 - u - v) * c[2]; if (z === null || h < z) z = h; } } return z ?? -0.09; };
    apu(K, skin); for (const { t } of L) if (cutOut(M, K, t, APU, 2, () => true)) hide[t] = 1; }
  rig.lamps = { ...L, land, taxi: [-5.0, -2.85, 0] };
}

/** the legs, the wells with the model's walls in the colour of a bay, the doors of the nose gear cut out of the skin (it has none) */
function undercarriage(M, K, hide, drop, pc) {
  const { find, idx, pos, nrm, uv, col, extra, rig } = M, G = find.pieces, tri = (t) => [0, 1, 2].map(c => idx[t * 3 + c]), at = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], nr = (i) => [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], R = M.gear, braces = [];
  for (const side of [1, 0]) {
    K.mir = side ? 1 : -1; const T = rig.trucks[side], w = rig.wheels.find(q => q.group === side), zs = rig.wheels.filter(q => q.group === side).map(q => Math.abs(q.c[2])), br = mainGear(K, side, { x: T.x, y: T.y, z: Math.abs(T.z), arm: T.arm, r: T.r, zw: (Math.max(...zs) - Math.min(...zs)) / 2, w: w.w }, { y: R[2], z: R[3] }); for (const b of br) braces.push({ ...b, up: b.up, lo: b.lo, len: V.len(V.sub(b.a, b.k)) }); mainBay(K, side); rig.braceDoor = braceDoor(K, side);
  }
  rig.braces = braces; const patch = (g) => g.n === 12 && g.zones.has(4); for (let t = 0; t < hide.length; t++) if (patch(G[find.of[t]])) for (const i of tri(t)) extra[i * 4] = 0;   // (the skin around the head of the leg stays with the wing)
  drop(g => g.gear && !g.wheel && !g.hub && !g.panel && g.bb[3] < -32 && !patch(g)); drop(g => g.gear && !g.wheel && !g.hub && !g.panel && g.bb[3] > -8);
  // the walls of the wells: what lies above the opening, between the keel and the side of the fairing, and the slot in the wing
  const body = new Set(pc(g => g.n > 300 && !g.gear)), bay = (c) => (Math.abs(c[2]) < 3.02 && c[0] > -39.36 && c[0] < -34.5 && c[1] > -3.36 && c[1] < -1.2) || (Math.abs(c[2]) > 3.05 && Math.abs(c[2]) < 5.4 && c[0] > -37.95 && c[0] < -36.05 && c[1] > -2.3 && c[1] < -1.1); let nb = 0;
  for (let t = 0; t < hide.length; t++) { if (hide[t] || !body.has(find.of[t]) || G[find.of[t]].bb[0] < -48 || G[find.of[t]].bb[3] < -34) continue; const I = tri(t), p = I.map(at); if (!p.every(q => q[0] > -39.4 && q[0] < -34.45)) continue; const c = V.mul(V.add(V.add(p[0], p[1]), p[2]), 1 / 3); if (!bay(c) || nr(I[0])[1] > 0.6) continue; hide[t] = 1; nb++; const d = Math.min(1, Math.max(0.3, 1 - (c[1] + 3.4) / 2.2)); K.raw(-1, I.map(i => ({ p: at(i), n: nr(i), u: [0.5, 0.5], c: [0.25 * d, 0.25 * d, 0.215 * d, 1], e: [7, 3, 0.7, 0] }))); }
  // the belly doors: their outer sheet again in finer pieces, round where the model's is made of flat strips (their free edge was a polygon), and a lining behind it instead of the model's own inner sheet
  for (const side of [1, 0]) { const L = [], O = new Set(), m = side ? 1 : -1; for (let t = 0; t < hide.length; t++) { const I = tri(t); if (Math.floor(extra[I[0] * 4] + 0.5) !== 4 || Math.round((extra[I[0] * 4] - 4) * 20) !== 7 + side) continue; if (I.some(i => { const q = at(i), n = nr(i); return (n[1] * (q[1] + 1.9) + n[2] * q[2]) < 0.5 * Math.hypot(q[1] + 1.9, q[2]); })) { hide[t] = 1; continue; } O.add(t); } rounder(M, K, hide, (t) => O.has(t), () => 6, { free: true, move: doorEdge, out: (T) => L.push({ p: T.map(q => [q.p[0], q.p[1], q.p[2] * m]), n: T.map(q => [q.n[0], q.n[1], q.n[2] * m]) }) }); K.mir = m; const low = (x, z) => { for (const { p: [a, b, c] } of L) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return u * a[1] + v * b[1] + (1 - u - v) * c[1]; } return null; }; if (L.length) bellyDoor(K, L, 4 + 0.05 * (7 + side), low); }
  // nose: cut the opening out of the skin; the pieces cut out are the doors
  K.mir = 1; const w = 0.60, x0 = -6.5, x1 = -2.7, xm = -4.7, rect = (a, b, c, d) => [[a, c], [b, c], [b, d], [a, d]], all = rect(x0, x1, -w, w), g = 0.006, D = [['noseDoorR', rect(x0 + g, xm - g, g, w - g)], ['noseDoorL', rect(x0 + g, xm - g, -w + g, -g)], ['noseFrontR', rect(xm + g, x1 - g, g, w - g)], ['noseFrontL', rect(xm + g, x1 - g, -w + g, -g)]], skins = D.map(() => []);
  for (let t = 0; t < hide.length; t++) {
    if (hide[t] || !body.has(find.of[t])) continue; const I = tri(t), p = I.map(at); if (Math.min(...p.map(q => q[0])) > x1 || Math.max(...p.map(q => q[0])) < x0 || Math.max(...p.map(q => q[1])) > -1.6 || p.every(q => q[2] > w) || p.every(q => q[2] < -w)) continue;
    const C = I.map(i => [...at(i), ...nr(i), uv[i * 2], uv[i * 2 + 1]]), ccw = (C[1][0] - C[0][0]) * (C[2][2] - C[0][2]) - (C[2][0] - C[0][0]) * (C[1][2] - C[0][2]) > 0 ? C : [C[0], C[2], C[1]], r = outside(ccw, all); if (!r) continue; hide[t] = 1; rounder.cut.push(t); const q = I[2], corner = (e) => (v) => ({ p: v.slice(0, 3), n: V.unit(v.slice(3, 6)), u: v.slice(6, 8), c: [...col.subarray(q * 4, q * 4 + 4)], e: [e ?? extra[q * 4], ...extra.subarray(q * 4 + 1, q * 4 + 4)] }); for (const L of r.out) K.raw(M.tex[t], L.map(corner()));
    // (the model has an inner sheet of its own here, facing up: no lining is made from that one, it came out through the outer skin as a dark patch)
    D.forEach(([n, o], k) => { const s = outside(ccw, o); if (!s) return; K.raw(M.tex[t], s.inner.map(corner(4.2 + PART * P[n]))); if (s.inner[0][4] > 0) return; for (let i = 1; i + 1 < s.inner.length; i++) skins[k].push({ p: [s.inner[0], s.inner[i], s.inner[i + 1]].map(v => v.slice(0, 3)), n: [s.inner[0], s.inner[i], s.inner[i + 1]].map(v => v.slice(3, 6)) }); });
  }
  const belly = (x) => -2.90 + (x + 6.5) / 3.8 * 0.60; D.forEach(([n], k) => { const f = n.startsWith('noseFront'), s = n.endsWith('R') ? 1 : -1, a = f ? xm : x0, b = f ? x1 : xm, rb = [0.12, 0.37, 0.63, 0.88].map(u => { const x = a + (b - a) * u; return [[x, belly(x) + 0.07, 0.07 * s], [x, belly(x) + 0.1, (w - 0.06) * s], 0.045]; }); rb.push([[a + 0.12, belly(a + 0.12) + 0.075, 0.12 * s], [b - 0.12, belly(b - 0.12) + 0.075, 0.12 * s], 0.04]); if (skins[k].length) doorBack(K, skins[k], 4.2 + PART * P[n], 0.03, rb); });
  const hy = (x) => belly(x) + 0.05, h = (a, b, o) => { const A = [a, hy(a), w], B = [b, hy(b), w]; return { p: A, a: V.unit(V.sub(B, A)), open: o * Math.PI / 180 }; }; rig.noseDoors = { noseDoor: h(x0, xm, 98), noseFront: h(xm, x1, 96) };
  // the front of the belly fairing made smooth, and its two air inlets: the model has black wedges there; they go, the true outline is cut out of the skin and the recess built into it (detail_belly.js)
  const wedge = (p) => p.every(q => q[0] > -27.05 && q[0] < -26.09 && Math.abs(q[2]) > 2.47 && Math.abs(q[2]) < 2.84 && q[1] > -3.19 && q[1] < -2.82), S = [[], []], fair = new Set(pc(g => g.n > 300 && !g.gear && Math.abs(g.bb[2] + g.bb[5]) < 0.8 && g.bb[3] < -24)), flip = (v, m) => [v[0], v[1], v[2] * m];   // (the port one is a piece of its own, cut a little differently)
  for (let t = 0; t < hide.length; t++) { if (hide[t]) continue; const I = tri(t), p = I.map(at); if (wedge(p)) { hide[t] = 1; continue; } if (fair.has(find.of[t]) && p.some(q => q[0] > -28.8)) for (const side of [0, 1]) if (p.some(q => q[2] * (side * 2 - 1) > 0.001)) { const m = side ? 1 : -1, P = p.map(q => flip(q, m)); S[side].push({ t, i: I[2], p: P, f: V.cross(V.sub(P[1], P[0]), V.sub(P[2], P[0])), u: I.map(i => [uv[i * 2], uv[i * 2 + 1]]) }); } }
  let keel = null; for (const side of [1, 0]) {
    const m = side ? 1 : -1; K.mir = m; const { tris, keel: k0 } = bow(M, K, S[side], ramOutline(1), keel), low = (L) => L.filter(p => p.every(v => v[1] < -2.2)), L0 = low(tris), L1 = low(S[side].filter(q => q.p.some(v => v[0] < BOW_END)).map(q => q.p));
    const skin = (x, z) => { let y = null; for (const [a, b, c] of x > BOW_END ? L0 : L1) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) { const h = u * a[1] + v * b[1] + (1 - u - v) * c[1]; if (y === null || h < y) y = h; } } return y ?? -3.0; };
    keel ??= k0; ramInlet(K, skin);
  } K.mir = 1;
  for (const { t } of [...S[0], ...S[1]]) {   // (what is left of the model's own triangles behind the new front)
    if (hide[t]) continue; const I = tri(t), C = I.map(i => [...at(i), ...nr(i), uv[i * 2], uv[i * 2 + 1]]); if (C.every(v => v[0] <= BOW_END)) { if (cutOut(M, K, t, ramOutline(C[0][2] > 0 ? 1 : -1), 1, (c) => c.every(v => v[1] < -2.2))) hide[t] = 1; continue; }
    hide[t] = 1; const P = behind(C, BOW_END); if (!P) continue; rounder.cut.push(t); const q = I[2]; for (let k = 1; k + 1 < P.length; k++) { const F = [P[0], P[k], P[k + 1]], O = ramOutline(F[0][2] > 0 ? 1 : -1), r = F.every(v => v[1] < -2.2) ? outside((F[1][0] - F[0][0]) * (F[2][2] - F[0][2]) - (F[2][0] - F[0][0]) * (F[1][2] - F[0][2]) > 0 ? F : [F[0], F[2], F[1]], O) : null; for (const L of r ? r.out : [F]) K.raw(M.tex[t], L.map(v => ({ p: v.slice(0, 3), n: V.unit(v.slice(3, 6)), u: v.slice(6, 8), c: [...col.subarray(q * 4, q * 4 + 4)], e: [...extra.subarray(q * 4, q * 4 + 4)] }))); }
  }
  // dark: the walls round the head of the leg
  for (let t = 0; t < hide.length; t++) { const I = tri(t); if (hide[t] || !(body.has(find.of[t]) && M.tex[t] === 1 && Math.abs(col[I[2] * 4] - 0.604) < 0.01)) continue; hide[t] = 1; K.raw(-1, I.map(i => ({ p: at(i), n: nr(i), u: [0.5, 0.5], c: [0.03, 0.03, 0.032, 1], e: [7, 3, 0.7, 0] }))); }
  const N = rig.nose, nw = rig.wheels.find(q => q.nose); noseGear(K, { x: N.x, y: N.y, r: N.r, zw: Math.abs(nw.c[2]), w: nw.w }, { x: R[0], y: R[1] }); noseBay(K, [x0, x1, w, -1.35]); return nb;
}

/** corner points of the model's spoiler panels of one side (z > 0): [front inboard, front outboard, rear outboard, rear inboard]; the inboard strip is two panels */
function panels(M, side) {
  const o = [], { find, idx, pos } = M; find.pieces.forEach((g, k) => {
    if (!g.panel || g.side !== side) return; const pt = find.part[find.of.indexOf(k)], h = M.rig.surf[pt]; if (!h) return; const L = []; for (let t = 0; t < find.of.length; t++) if (find.of[t] === k) for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c] * 3; L.push([pos[i], pos[i + 1], Math.abs(pos[i + 2])]); }
    const m = side ? 1 : -1, a = V.unit([h.a[0] * m, 0, h.a[2]]), f = [a[2], 0, -a[0]], z0 = Math.min(...L.map(p => p[2])), z1 = Math.max(...L.map(p => p[2])), top = L.filter(p => !L.some(q => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.05 && q[1] > p[1] + 0.004)), W = Math.max(...top.map(p => V.dot(p, f))) - Math.min(...top.map(p => V.dot(p, f))), U = z1 - z0, best = (su, sf) => top.reduce((b, p) => { const v = su * V.dot(p, a) / U + sf * V.dot(p, f) / W; return v > b[0] ? [v, p] : b; }, [-1e9, null])[1];
    const q = [best(-1, 1), best(1, 1), best(1, -1), best(-1, -1)]; if (pt === P.spInL || pt === P.spInR) { const A = V.mix(q[0], q[1], 0.5), B = V.mix(q[3], q[2], 0.5); o.push({ part: pt, q: [q[0], A, B, q[3]] }, { part: pt, q: [A, q[1], q[2], B] }); } else o.push({ part: pt, q });
  }); return o;
}
/** the outboard edge of a belly door is two straight lines in the model, with a corner at -37.99 (seen from ahead a door with cut-off corners): its points are moved on to a curve through the same three ends, 9 cm outside at
 *  most, where the closed door lies on the side of the fairing. Shape inf. */
function doorEdge(p) {
  if (p[1] < -2.32 || Math.abs(p[2]) < 3) return; const xp = -37.989, yp = -1.952, front = p[0] > xp, u = front ? (p[0] - xp) / 3.405 : (xp - p[0]) / 1.291, h = front ? 0.350 : 0.334; if (Math.abs(p[1] - (yp - h * u)) < 0.008) p[1] = yp - h * u * u;
}
/** the piece belongs to a flap or an aileron */
const parted = (find, i) => { const p = find.part[find.of.indexOf(i)]; return p >= P.mainL && p <= P.ailR; };

/** the chosen triangles again, each in n x n pieces that follow the curve its normals describe (Boubekeur and Alexa 2008, Phong tessellation): round outlines, the same paint. free: edges to other parts are
 *  rounded too (a door); move(p): may shift a new point; out: gets every new triangle */
function rounder(M, K, hide, want, n, { free = false, move = null, out = null } = {}) {
  const { idx, pos, nrm, uv, col, extra } = M, w = new Map(), key = (i) => Math.round(pos[i * 3] * 500) + ',' + Math.round(pos[i * 3 + 1] * 500) + ',' + Math.round(pos[i * 3 + 2] * 500), L = []; for (let t = 0; t < idx.length / 3; t++) if (want(t)) L.push(t);
  for (const t of L) for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c], k = key(i); let a = w.get(k); if (!a) w.set(k, a = new Map()); a.set(i, [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]); }   // (one direction per place for the shape, so that no crack opens where the shading has an edge)
  const fixed = new Set(), chosen = new Set(L); for (let t = 0; t < idx.length / 3; t++) if (!chosen.has(t) && hide[t] !== 1) for (let c = 0; c < 3; c++) fixed.add(key(idx[t * 3 + c])); for (const t of rounder.cut) for (let c = 0; c < 3; c++) fixed.add(key(idx[t * 3 + c]));   // (edges to what stays flat stay straight)
  const dir = (i) => { const o = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]; let s = [0, 0, 0]; for (const q of w.get(key(i)).values()) if (V.dot(q, o) > 0.5) s = V.add(s, q); return V.unit(s); };
  for (const t of L) {
    const I = [0, 1, 2].map(c => idx[t * 3 + c]), k = n(t), p = I.map(i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), d = I.map(dir), fx = I.map(i => !free && fixed.has(key(i))), at = (a, b, c) => { const u = [a, b, c], q = [0, 1, 2].map(j => p[0][j] * a + p[1][j] * b + p[2][j] * c); let o = [0, 0, 0]; for (let j = 0; j < 3; j++) o = V.add(o, fx[j] ? q : V.sub(q, V.mul(d[j], V.dot(V.sub(q, p[j]), d[j]))), u[j]); const mix = (A, m) => Array.from({ length: m }, (_, j) => A[I[0] * m + j] * a + A[I[1] * m + j] * b + A[I[2] * m + j] * c); const P = V.mix(q, o, 0.78); if (move) move(P); return { p: P, n: V.unit(mix(nrm, 3)), u: mix(uv, 2), c: [...col.subarray(I[2] * 4, I[2] * 4 + 4)], e: [...extra.subarray(I[2] * 4, I[2] * 4 + 4)] }; };
    hide[t] = 1; const row = (r) => Array.from({ length: k - r + 1 }, (_, s) => at((k - r - s) / k, s / k, r / k)); let A = row(0); for (let r = 0; r < k; r++) { const B = row(r + 1), put = (T) => { K.raw(M.tex[t], T); if (out) out(T); }; for (let s = 0; s < k - r; s++) { put([A[s], A[s + 1], B[s]]); if (s < k - r - 1) put([A[s + 1], B[s + 1], B[s]]); } A = B; }
  }
}

/** model and detail in one set of arrays. Order of the triangles of each texture: replaced ones, common ones, detail: far = the first two, near = the last two, each in one piece */
export function join(M, D) {
  const nT = M.idx.length / 3, tex = [...new Set([...M.tex, ...(D ? D.G.keys() : [])])], out = { draws: [] }; const extraV = D ? [...D.G.values()].reduce((a, g) => a + g.pos.length / 3, 0) : 0, extraI = D ? [...D.G.values()].reduce((a, g) => a + g.idx.length, 0) : 0;
  for (const [n, c] of [['pos', 3], ['nrm', 3], ['uv', 2], ['col', 4], ['extra', 4]]) { const a = new Float32Array((M.nv + extraV) * c); a.set(M[n]); out[n] = a; } const idx = new Uint32Array(nT * 3 + extraI); let v = M.nv, w = 0;
  for (const t of tex) {
    const a = w; if (D) for (let k = 0; k < nT; k++) if (M.tex[k] === t && D.hide[k]) for (let c = 0; c < 3; c++) idx[w++] = M.idx[k * 3 + c]; const b = w; for (let k = 0; k < nT; k++) if (M.tex[k] === t && !(D && D.hide[k])) for (let c = 0; c < 3; c++) idx[w++] = M.idx[k * 3 + c]; const e = w, g = D && D.G.get(t);
    if (g) { for (const [n, c] of [['pos', 3], ['nrm', 3], ['uv', 2], ['col', 4], ['extra', 4]]) out[n].set(g[n], v * c); for (const i of g.idx) idx[w++] = i + v; v += g.pos.length / 3; } out.draws.push({ tex: t, first: a, count: e - a, near: [b, w - b], pit: [b, w - b - (t < 0 && D && D.deck ? D.deck.far : 0)] });   // (pit: near, without the dark panes of the cockpit)
  }
  out.deck = D ? D.deck : null; out.idx = idx; out.nv = v; return out;
}
