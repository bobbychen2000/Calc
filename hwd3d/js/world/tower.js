// The control tower (phase 4, builder W2; docs/phase4_design.md 5.3), from data/buildings/buildings.js `tower`: shaft with its closed ribbed side and its rows
// of windows, walkway with railing, cab with glass that leans outward, roof with railing, drum of the beacon, 16 antennas, ladder, dish, the blocks at
// its foot. Every height and place is measured in the laser survey; windows, colours and the air conditioners are read on photographs P1, P8, P9.
// Module of the world (3.3): build(ctx) -> { items(camPos), inventory, stats, solids }. The view "Tower" stands in the cab: while the camera is in there,
// cab, roof, railings and the dish are left out, so that nothing hides the field.
// Here the lamps of all buildings are also handed to world.lamps ([x, y, z, kind, src], absolute heights) for js/live/lights.js.
import { Mesh } from '../gl.js';
import { SITE } from './site_model.js';
import { BUILDINGS } from '../../data/buildings/buildings.js';
import { Kit, MAT, facesOf, faceAt, sideFor, inset, ccw, PITCH } from './building_kit.js';

const c4 = (c, k = 1) => [c[0] * k, c[1] * k, c[2] * k, 1], ST = [0.45, 0.35, 0, 0], SH = [0.5, 0, 0, 0], CONC = [0.42, 0.41, 0.39, 1], PL = [0.85, 0, MAT.PLASTER, 0], GREY = [0.36, 0.36, 0.35, 1];

/** tower as two kits: `foot` (shaft, blocks, walkway deck) and `head` (cab, roof, railings, antennas, dish) */
export function towerShape(T, y0) {
  const foot = new Kit(() => y0), head = new Kit(() => y0), M = T.mat, col = c4(M.column.c), pan = c4(M.panel.c), cab = c4(M.cab.c), rail = c4(M.rail.c), frame = [0.10, 0.11, 0.12, 1];
  // ---- shaft
  const S = ccw(T.shaft.ring), F = facesOf(S), top = T.shaft.top_h, cw = 0.95;
  for (const f of F) {
    const L = f.l / 2, win = T.windows.sides.some(h => Math.abs(((f.hdg - h + 540) % 360) - 180) < 8), closed = Math.abs(((f.hdg - T.closed_side + 540) % 360) - 180) < 8;
    for (const s of [-1, 1]) foot.box(f, Math.min(s * L, s * (L - cw)), Math.max(s * L, s * (L - cw)), -0.5, T.walkway.deck_h - 0.28, -0.3, 0, col, [0.55, 0, MAT.RIB, 0.2], 'bdt');
    if (win) { const h = T.windows.rows, holes = h.map(r => ({ u0: -L + cw + 0.08, u1: L - cw - 0.08, h0: r[0], h1: r[1] })); foot.wall(f, -0.5, [[-L + cw, T.walkway.deck_h - 0.28], [L - cw, T.walkway.deck_h - 0.28]], holes, c4(M.panel.c, 0.86), [0.6, 0, MAT.PLASTER, 1.2], -0.12);
      holes.forEach((q, i) => { foot.reveal(f, q, -0.12, 0.14, frame, SH); const n = 5, off = Math.round(f.hdg) % 11 * 7 + i * 13; foot.panel(f, q.u0, q.u1, q.h0, q.h1, -0.24, [0.13, 0.13, 0.13, (q.h1 - q.h0) / 10], [0.06, 0, MAT.WINDOW, (q.u1 - q.u0) / n], [[off, 0], [off + n, 0], [off + n, 1], [off, 1]]); }); }
    else foot.panel(f, -L + cw, L - cw, -0.5, T.walkway.deck_h - 0.28, -0.12 + (closed ? 0.2 : 0), pan, [0.55, 0, MAT.RIB, PITCH]);
    if (closed) { for (const s of [-1, 1]) foot.cheek(f, s * (L - cw), -0.12, 0.08, -0.5, T.walkway.deck_h - 0.28, s > 0, pan, SH);   // the closed side carries its sheet 8 cm in front of the columns
      for (const y of T.units) { foot.box(f, 1.0, 1.75, y, y + 0.55, 0.08, 0.55, [0.62, 0.58, 0.50, 1], SH, 'b'); foot.box(f, 1.06, 1.69, y + 0.06, y + 0.49, 0.55, 0.56, [0.12, 0.12, 0.12, 1], SH, 'b'); } }
    // wall of the cab below the glass
    head.panel(f, -L, L, T.walkway.deck_h - 0.02, top - 0.12, 0, cab, [0.55, 0, MAT.PLASTER, 1.2]);
  }
  // ---- walkway: deck, brackets, railing
  const W = ccw(T.walkway.ring), WF = facesOf(W), d = T.walkway.deck_h; foot.cap(W, d, true, [0.34, 0.34, 0.33, 1], [0.7, 0.1, 0, 0]); foot.cap(W, d - 0.12, false, rail, ST); WF.forEach(f => foot.panel(f, -f.l / 2, f.l / 2, d - 0.3, d + 0.1, 0, rail, ST)); { const inn = inset(W, 0.1); foot.strip(W, inn, d - 0.3, false, rail, ST); foot.strip(W, inn, d + 0.1, true, rail, ST); facesOf(inn).forEach(f => { foot.back(f, -f.l / 2, f.l / 2, d, d + 0.1, 0, rail, ST); foot.back(f, -f.l / 2, f.l / 2, d - 0.3, d - 0.12, 0, rail, ST); }); }
  for (const f of F) for (const u of [-f.l / 2 + 0.3, 0, f.l / 2 - 0.3]) { foot.bar(foot.F(f, u, d - 1.35, 0.02), foot.F(f, u, d - 0.16, 1.15), 0.09, 0.09, rail, ST); foot.bar(foot.F(f, u, d - 0.2, 0.0), foot.F(f, u, d - 0.2, 1.3), 0.16, 0.1, rail, ST); }
  head.railing(inset(W, 0.06), d + 0.02, T.walkway.rail_h, true, rail, ST, 1.35, [0.36, 0.68, 1], 0.024);
  // ---- cab: glass leaning outward, corner posts, roof
  const G0 = inset(S, -0.06), R = ccw(T.cab.ring), G1 = inset(R, 0.16), sill = T.cab.sill_h, so = T.cab.soffit_h, near = (p, r) => r.reduce((a, q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(a[0] - p[0], a[1] - p[1]) ? q : a);
  const V = (p, h) => [p[0], y0 + h, p[1]]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, a = G0[i], b = G0[j], A = near(a, G1), B = near(b, G1), f = faceAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], F[i].hdg, F[i].l), n = 4, off = i * 17;
    for (let k = 0; k < n; k++) { const L = (P, Q, t) => [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t], t0 = k / n, t1 = (k + 1) / n, u = off + n - 1 - k; head.quad(V(L(a, b, t1), sill), V(L(a, b, t0), sill), V(L(A, B, t0), so), V(L(A, B, t1), so), [0.10, 0.11, 0.12, (so - sill) / 10], [0.05, 0, MAT.CAB, f.l / n], [[u, 0], [u + 1, 0], [u + 1, 1], [u, 1]]); }
    for (let k = 0; k <= n; k++) { const t = k / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], w = k % n ? 0.07 : 0.14; if (k < n) head.bar(V(p, sill - 0.05), V(q, so + 0.05), w, w, frame, ST, [f.n[0], 0, f.n[1]], false); }
    head.box(f, -f.l / 2 - 0.05, f.l / 2 + 0.05, sill - 0.14, sill + 0.02, -0.12, 0.05, rail, ST, 'b'); }
  const RF = facesOf(R), rh = T.cab.roof_h; RF.forEach(f => head.panel(f, -f.l / 2, f.l / 2, so - 0.03, rh, 0, rail, [0.5, 0, 0, 0])); head.strip(R, G1, so - 0.03, false, c4(M.rail.c, 0.8), SH); head.strip(R, inset(R, 0.14), rh, true, rail, SH); facesOf(inset(R, 0.14)).forEach(f => head.back(f, -f.l / 2, f.l / 2, rh - 0.1, rh, 0, rail, SH)); head.cap(inset(R, 0.14), rh - 0.1, true, [0.40, 0.38, 0.34, 1], [0.85, 0, MAT.ROOF, 0]);
  head.railing(inset(R, T.cab.rail_inset), rh, T.cab.rail_h, true, rail, ST, 1.25, [0.5, 1], 0.024);
  // ---- beacon: a drum on a stand with four legs, a thin rod above it
  const B = T.beacon, bx = B.c[0], bz = B.c[1], sh = B.low_h - (rh - 0.1); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) head.rod([bx + i * 0.42, y0 + rh - 0.1, bz + j * 0.42], [bx + i * 0.3, y0 + B.low_h, bz + j * 0.3], 0.035, rail, ST, 6); for (const h of [0.35, 0.8]) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) { const k = 0.42 - 0.12 * h; head.rod([bx + a[0] * k, y0 + rh - 0.1 + sh * h, bz + a[1] * k], [bx + b[0] * k, y0 + rh - 0.1 + sh * h, bz + b[1] * k], 0.02, rail, ST, 5); }
  head.post(bx, bz, B.low_h, B.low_h + 0.12, B.d / 2, rail, ST, 18); head.post(bx, bz, B.low_h + 0.12, B.top_h - 0.1, B.d / 2 - 0.05, [0.60, 0.62, 0.60, 1], [0.12, 0, 0, 0], 18); head.post(bx, bz, B.top_h - 0.1, B.top_h, B.d / 2, rail, ST, 18); for (let k = 0; k < 6; k++) { const a = k / 3 * Math.PI, r = B.d / 2 - 0.02; head.rod([bx + Math.cos(a) * r, y0 + B.low_h + 0.1, bz + Math.sin(a) * r], [bx + Math.cos(a) * r, y0 + B.top_h - 0.08, bz + Math.sin(a) * r], 0.018, rail, ST, 5); }
  head.rod([bx, y0 + B.top_h, bz], [bx, y0 + B.rod_h, bz], 0.012, GREY, ST, 5);
  // ---- antennas: whips on the railing and the roof; the thick ones are folded dipoles in a tube
  T.antennas.forEach((a, i) => { const tall = a[2] > 23.0, h0 = rh - 0.1, m = Math.min(T.cab.rail_h + 0.25, a[2] - 0.35); head.rod([a[0], y0 + h0, a[1]], [a[0], y0 + m, a[1]], 0.028, GREY, ST, 6); head.rod([a[0], y0 + m, a[1]], [a[0], y0 + a[2], a[1]], tall ? 0.011 : 0.03, tall ? [0.12, 0.12, 0.12, 1] : [0.62, 0.62, 0.60, 1], SH, 6, true); head.rod([a[0], y0 + m - 0.08, a[1]], [a[0], y0 + m + 0.1, a[1]], 0.045, [0.15, 0.15, 0.15, 1], SH, 6, true); });
  // ---- dish outside the south corner of the walkway, aimed away from the tower; part of the head: seen from the cab it would cover the lower left of the picture
  { const q = T.dish, c = [T.shaft.ring.reduce((s, p) => s + p[0], 0) / 4, T.shaft.ring.reduce((s, p) => s + p[1], 0) / 4], v = [q.c[0] - c[0], q.c[1] - c[1]], l = Math.hypot(...v), a = [v[0] / l, v[1] / l], r = q.d / 2, y = y0 + (q.h0 + q.h1) / 2, n = 36, m = 5, deep = 0.18, W2 = [0.66, 0.66, 0.64, 1], s = [-a[1], a[0]], G = head.g, W3 = (u, v, w) => [q.c[0] + s[0] * u + a[0] * w, y + v, q.c[1] + s[1] * u + a[1] * w];
    for (const side of [1, -1]) { const i0 = G.nv;   // front and back of a smooth paraboloid, the back 2 cm behind
      for (let j = 0; j <= m; j++) for (let k = 0; k <= n; k++) { const t = k / n * 2 * Math.PI, e = j / m, u = Math.cos(t), v = Math.sin(t), g = 2 * deep * e / r, l1 = Math.hypot(1, g) * side, N = [(s[0] * -u * g + a[0]) / l1, -v * g / l1, (s[1] * -u * g + a[1]) / l1]; G.vert(W3(u * r * e, v * r * e, deep * (e * e - 1) - (side < 0 ? 0.02 : 0)), N, side < 0 ? [0.46, 0.46, 0.45, 1] : W2, SH, [0, 0]); }
      const T1 = (x, y2, z) => { const p = (i) => [G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]], A = p(x), B = p(y2), C = p(z), c1 = [0, 1, 2].map(i => B[i] - A[i]), c2 = [0, 1, 2].map(i => C[i] - A[i]), nn = [c1[1] * c2[2] - c1[2] * c2[1], c1[2] * c2[0] - c1[0] * c2[2], c1[0] * c2[1] - c1[1] * c2[0]]; if (Math.hypot(...nn) < 1e-9) return; (nn[0] * a[0] + nn[2] * a[1]) * side > 0 ? G.tri(x, y2, z) : G.tri(x, z, y2); };
      for (let j = 0; j < m; j++) for (let k = 0; k < n; k++) { const A = i0 + j * (n + 1) + k, B = A + 1, C = A + n + 1, D = C + 1; T1(A, C, D); T1(A, D, B); } }
    for (let k = 0; k < n; k++) { const t0 = k / n * 2 * Math.PI, t1 = (k + 1) / n * 2 * Math.PI, P2 = (t, w) => W3(Math.cos(t) * r, Math.sin(t) * r, w), A = P2(t0, -0.02), B = P2(t1, -0.02), C = P2(t1, 0), D = P2(t0, 0); head.quad(A, B, C, D, W2, SH); head.quad(B, A, D, C, W2, SH); }   // rim
    head.rod([q.c[0] - a[0] * 0.2, y, q.c[1] - a[1] * 0.2], [q.c[0] - a[0] * 0.75, y, q.c[1] - a[1] * 0.75], 0.05, rail, ST, 8); head.rod([q.c[0] - a[0] * 0.18, y, q.c[1] - a[1] * 0.18], [q.c[0] + a[0] * 0.35, y, q.c[1] + a[1] * 0.35], 0.02, rail, ST, 6); head.rod([q.c[0] + a[0] * 0.33, y, q.c[1] + a[1] * 0.33], [q.c[0] + a[0] * 0.42, y, q.c[1] + a[1] * 0.42], 0.06, rail, ST, 8, true); }
  // ---- caged ladder from the walkway to the roof
  { const q = T.ladder, f0 = facesOf(R).reduce((a, f) => { const k = Math.abs((q.c[0] - f.m[0]) * f.n[0] + (q.c[1] - f.m[1]) * f.n[1]); return k < a.k ? { k, f } : a; }, { k: 1e9 }).f, f = faceAt(q.c, f0.hdg, 1), rl = (u, o) => [f.F0 ? 0 : head.F(f, u, q.h0, o), head.F(f, u, q.h1, o)];
    const o = Math.max(0.12, 0.12 - ((q.c[0] - f0.m[0]) * f0.n[0] + (q.c[1] - f0.m[1]) * f0.n[1])); for (const u of [-0.21, 0.21]) { const [a, b] = rl(u, o); head.bar(a, b, 0.05, 0.02, rail, ST); } for (let h = q.h0 + 0.25; h < q.h1; h += 0.3) head.rod(head.F(f, -0.21, h, o), head.F(f, 0.21, h, o), 0.012, rail, ST, 5);
    const hoop = (h) => { const n = 8, pt = (k) => { const t = k / n * Math.PI; return head.F(f, -Math.cos(t) * 0.36, h, o + Math.sin(t) * 0.7); }; for (let k = 0; k < n; k++) head.bar(pt(k), pt(k + 1), 0.04, 0.01, rail, ST, [0, 1, 0], false); }; for (let h = q.h0 + 2.2; h <= q.h1; h += 0.85) hoop(h); for (const k of [1, 2.4, 4, 5.6, 7]) { const t = k / 8 * Math.PI; head.bar(head.F(f, -Math.cos(t) * 0.36, q.h0 + 2.2, o + Math.sin(t) * 0.7), head.F(f, -Math.cos(t) * 0.36, q.h1, o + Math.sin(t) * 0.7), 0.03, 0.01, rail, ST, [f.n[0], 0, f.n[1]], false); } }
  // ---- the blocks at the foot
  for (const b of T.base) {
    const r = ccw(b.ring), BF = facesOf(r), can = b.id === 'canopy', wc = c4(M.panel.c, 0.94);
    if (can) { foot.cap(r, b.h, true, c4(M.awning.c), SH); foot.cap(r, b.h - 0.22, false, c4(M.awning.c, 0.5), SH); BF.forEach(f => foot.panel(f, -f.l / 2, f.l / 2, b.h - 0.22, b.h, 0, c4(M.awning.c), SH)); for (const p of inset(r, 0.12)) foot.post(p[0], p[1], -0.3, b.h - 0.2, 0.045, rail, ST, 8); continue; }
    const cap = inset(r, 0.22); BF.forEach(f => { const holes = [], two = b.id === 'block_a'; if (f.l > 3) for (const lv of two ? [1.0, 3.9] : [1.0]) for (let u = -f.l / 2 + 1.5; u < f.l / 2 - 1.0; u += 2.6) holes.push({ u0: u - 0.6, u1: u + 0.6, h0: lv, h1: lv + 1.2 }); foot.wall(f, -0.6, [[-f.l / 2, b.h], [f.l / 2, b.h]], holes, wc, PL); holes.forEach((q, i) => { foot.reveal(f, q, 0, 0.12, frame, SH); foot.panel(f, q.u0, q.u1, q.h0, q.h1, -0.1, [0.09, 0.09, 0.09, 0.12], [0.06, 0, MAT.WINDOW, 0.6], [[i * 5, 0], [i * 5 + 2, 0], [i * 5 + 2, 1], [i * 5, 1]]); }); foot.panel(f, -f.l / 2 - 0.02, f.l / 2 + 0.02, b.h - 0.3, b.h + 0.02, 0.03, c4(M.column.c), SH); });
    foot.strip(inset(r, -0.03), cap, b.h + 0.02, true, c4(M.column.c), SH); foot.strip(inset(r, -0.03), r, b.h - 0.3, false, c4(M.column.c, 0.7), SH); facesOf(cap).forEach(f => foot.back(f, -f.l / 2, f.l / 2, b.h - 0.12, b.h + 0.02, 0, c4(M.column.c), SH)); foot.cap(cap, b.h - 0.12, true, [0.36, 0.36, 0.38, 1], [0.85, 0, MAT.ROOF, 0]);
    if (b.units_h) { const f = BF.reduce((a, q) => a.l > q.l ? a : q), up = b.units_h - b.h, w = BF[(f.i + 1) % 4].l;   // boxes and white ducts on the roof (NAIP 2022, 2024)
      if (b.id === 'block_c') { for (const [u0, u1, o0, o1, h] of [[-6.6, -4.6, -3.0, -1.4, up], [-1.2, 0.6, -6.6, -5.0, up * 0.8]]) foot.box(f, u0, u1, b.h - 0.12, b.h + h, -w + 2 - o1 - 3, -w + 2 - o0 - 3, [0.55, 0.55, 0.53, 1], SH, 'd'); for (const [u0, u1, o0, o1] of [[-7.4, 1.8, -4.2, -3.7], [-4.0, -3.5, -7.6, -4.2], [-0.6, -0.1, -7.2, -1.6], [2.4, 7.6, -3.4, -2.9]]) foot.box(f, u0, u1, b.h + 0.1, b.h + 0.6, o0, o1, [0.68, 0.68, 0.66, 1], SH); }
      else foot.box(f, -2.4, -0.6, b.h - 0.12, b.h + up, -3.0, -1.6, [0.55, 0.55, 0.53, 1], SH, 'd'); } }
  // blue awning before the entrance, on the side of the closed wall (photograph P9)
  { const b = T.base.find(q => q.id === 'block_b'), f = sideFor(facesOf(ccw(b.ring)), T.closed_side), n = 7, w = 3.4, dp = 3.0, bl = c4(M.awning.c); const pt = (k, o) => { const a = k / n * Math.PI; return foot.F(f, -Math.cos(a) * w / 2, 2.35 + Math.sin(a) * 0.55, o); }; for (let k = 0; k < n; k++) { const q = [pt(k, dp), pt(k + 1, dp), pt(k + 1, 0.02), pt(k, 0.02)]; foot.quad(q[3], q[2], q[1], q[0], [bl[0] * 0.5, bl[1] * 0.5, bl[2] * 0.5, 1], [0.7, 0, 0, 0]); foot.quad(q[0], q[1], q[2], q[3], bl, [0.7, 0, 0, 0]); }
    for (const u of [-w / 2 + 0.05, w / 2 - 0.05]) for (const o of [dp - 0.1, dp * 0.5]) { const p = foot.F(f, u, 0, o); foot.post(p[0], p[2], -0.3, 2.4, 0.04, rail, ST, 8); } foot.box(f, -0.5, 0.5, -0.4, 2.1, 0, 0.03, [0.05, 0.06, 0.07, 1], [0.1, 0, 0, 0], 'b'); }
  return { foot, head };
}

export function build(ctx) {
  const lamps = SITE.buildings === 'new' ? BUILDINGS.lamps.map(l => [l[0], ctx.site.groundY(l[0], l[2]) + l[1], l[2], l[3], l[4]]) : []; if (ctx.world && ctx.world.lamps) ctx.world.lamps.push(...lamps);
  if (SITE.buildings !== 'new') return { items: [] };
  const T = BUILDINGS.tower, c = [0, 1].map(k => T.shaft.ring.reduce((s, p) => s + p[k], 0) / 4), y0 = ctx.site.groundY(c[0], c[1]), { foot, head } = towerShape(T, y0);
  const I4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), item = (k) => { const d = k.data(); return { mesh: new Mesh(d), prog: 'obj', model: I4, bbox: d.bbox, castShadow: true, groundRef: y0, uniforms: { uEmissiveBoost: 1 }, building: T.id, tris: d.idx.length / 3 }; };
  const A = item(foot), B = item(head), both = [A, B], one = [A];
  const inside = (p) => p && Math.hypot(p[0] - c[0], p[2] - c[1]) < 4.6 && p[1] > y0 + T.walkway.deck_h && p[1] < y0 + T.cab.roof_h + 0.3;
  return { items: (p) => inside(p) ? one : both, stats: { tris: Math.round(A.tris + B.tris) }, solids: [],
    inventory: [{ element: 'control tower', count: 1, obs: 1, inf: 0, src: 'obs', note: 'all heights, walkway, cab, roof, railings, 16 antennas, ladder, dish and the blocks at its foot: USGS laser survey 2019; window rows, colours, air conditioners: photographs P1, P8, P9' },
      { element: 'rotating beacon (drum on the cab roof)', count: 1, obs: 0, inf: 1, src: 'inf', note: BUILDINGS.why[T.beacon.why] }, { element: 'windows on the side of ' + T.windows.sides[1] + ' degrees', count: 1, src: 'inf', note: 'the opposite side was seen' }] };
}
export const ABOUT = [
  { what: 'Buildings', src: 'mixed', text: 'Outlines, roofs and heights of the buildings and the tower are measured in a public laser survey (USGS, flown August 2019). Two hangars built later are placed from satellite pictures, to about 2 m; the fire station and its training ground from shadows on the aerial photograph, to about 1 m.' },
  { what: 'Hangar doors', src: 'mixed', text: 'Door sides come from marks on the roofs, rails, lead-in lines, photographs and the city\'s own papers. For three hangars two sides are possible and the likelier one is drawn.' },
  { what: 'Colours and open doors', src: 'inf', text: 'Colours are read on photographs where there is one; hangar rows A to E and some small buildings have none and take the grey of their neighbours. Which doors stand open is made up: one in fifteen.' },
  { what: 'Company names', src: 'inf', text: 'No name or logo is painted on a building. The letters of the hangar rows are the airport\'s own.' },
];
