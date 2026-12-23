// The model's own nose brought onto the maker's outline before js/aircraft/flightdeck.js cuts the windows into it: crown line, keel line and half breadth by
// station (table: spec.line). The 777s' .sfom files are up to 14 cm off there (chin too deep, with a corner; nose up to 9 cm too wide), and their lower nose is made of
// triangles a metre long: an outline of straight pieces.
//
//   refineSkin   long edges of the hull at the nose and below the new skin are halved until they are short enough for the bend at their place. A new
//                corner lies on the curve through both ends that is square to their normals (the middle of the edge of a PN triangle), so the skin gets rounder; across a
//                crease or a free edge it lies on the straight line. Both neighbours halve the same edge at the same place: no cracks. Paint (uv) follows linearly.
//   shapeNose    does that, measures crown, keel and half breadth of that skin at the stations of the table and moves every corner by the difference: above the widest place up or
//                down near the crown only, below it by scaling towards the keel; sideways from the sills of the windows down. `full` makes the sections fuller than ellipses between keel and side. `fade`: where each correction ends.
//
// Only corners of the fuselage ahead of the last station move (gear, wheels, doors of the gear bay: zone 3, stay). uv stays: the paint moves with the skin.
// Pure arithmetic, no WebGL; the same model gives the same result.
import { spline, at } from './flightdeck_nose.js';

const RAD = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** the painted hull ahead of `reach` metres aft in welded pieces, the largest (the skin) first: [{ t: triangles, b: [x0, y0, x1, y1] in metres }, ...] */
export function hullPieces(M, s, reach) {
  const { pos, idx, zone } = M, own = [], P = new Map(); for (let t = 0; t < idx.length / 3; t++) { const a = idx[t * 3], z = zone[a]; if (z !== 0 && z !== 5) continue; if (Math.max(pos[a * 3], pos[idx[t * 3 + 1] * 3], pos[idx[t * 3 + 2] * 3]) * s > -reach) own.push(t); }
  const id = new Map(), up = [], root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, weld = (i) => { const q = Math.round(pos[i * 3] * 2000) + ',' + Math.round(pos[i * 3 + 1] * 2000) + ',' + Math.round(pos[i * 3 + 2] * 2000); let j = id.get(q); if (j === undefined) { id.set(q, j = up.length); up.push(j); } return j; };
  const first = own.map(t => { const a = root(weld(idx[t * 3])); for (let k = 1; k < 3; k++) up[root(weld(idx[t * 3 + k]))] = root(a); return a; });
  own.forEach((t, i) => { const r = root(first[i]); let p = P.get(r); if (!p) P.set(r, p = { t: [], b: [1e9, 1e9, -1e9, -1e9] }); p.t.push(t); for (let k = 0; k < 3; k++) { const j = idx[t * 3 + k] * 3; p.b[0] = Math.min(p.b[0], pos[j] * s); p.b[1] = Math.min(p.b[1], pos[j + 1] * s); p.b[2] = Math.max(p.b[2], pos[j] * s); p.b[3] = Math.max(p.b[3], pos[j + 1] * s); } });
  return [...P.values()].sort((a, b) => b.t.length - a.t.length);
}

/** M: { pos, nrm, uv, zone, idx, nv, draws, mats } in model units, s = metres per unit, own(t) = is triangle t to be looked at, want(x aft, y) = longest edge allowed there (0: leave) */
export function refineSkin(M, s, own, want) {
  // corners in metres; `at` = place of a corner (corners at one place on both sides of a paint seam are one), `pn` = normal of a place, null where a crease runs through it
  const P = [], N = [], U = [], from = [], at = [], pn = [], loc = new Map(), ids = new Map(), rest = [], E = new Map(), KEY = 1 << 21, edge = (a, b) => (a < b ? a * KEY + b : b * KEY + a);
  const corner = (i) => { let j = loc.get(i); if (j === undefined) { loc.set(i, j = P.length); const p = [M.pos[i * 3] * s, M.pos[i * 3 + 1] * s, M.pos[i * 3 + 2] * s], n = [M.nrm[i * 3], M.nrm[i * 3 + 1], M.nrm[i * 3 + 2]], k = Math.round(p[0] * 5000) + ',' + Math.round(p[1] * 5000) + ',' + Math.round(p[2] * 5000); P.push(p); N.push(n); U.push([M.uv[i * 2], M.uv[i * 2 + 1]]); from.push(i); let q = ids.get(k); if (q === undefined) { ids.set(k, q = pn.length); pn.push([]); } at.push(q); pn[q].push(n); } return j; };
  let todo = []; M.draws.forEach((d, k) => { for (let i = d.first; i < d.first + d.count; i += 3) if (own(i / 3)) todo.push([corner(M.idx[i]), corner(M.idx[i + 1]), corner(M.idx[i + 2]), k]); else rest.push([M.idx[i], M.idx[i + 1], M.idx[i + 2], k]); });
  for (let q = 0; q < pn.length; q++) { const n = unit(pn[q].reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0])); pn[q] = pn[q].every(m => dot(m, n) > 0.94) ? n : null; }
  for (const t of todo) for (let k = 0; k < 3; k++) { const e = edge(at[t[k]], at[t[(k + 1) % 3]]); E.set(e, (E.get(e) || 0) + 1); }
  const mid = new Map(), place = new Map(), half = (i, j) => {       // the new corner between i and j, or -1: one for each pair of corners, one place for each edge
    const a = at[i], b = at[j]; if (a === b) return -1; const q = edge(i, j), old = mid.get(q); if (old !== undefined) return old; const p = P[a < b ? i : j], r = P[a < b ? j : i], l = Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]), w = want(-(p[0] + r[0]) / 2, (p[1] + r[1]) / 2); if (!w || l <= w) { mid.set(q, -1); return -1; }
    const g = P.length, e = edge(a, b), na = pn[Math.min(a, b)], nb = pn[Math.max(a, b)], both = E.get(e) === 2 && na && nb, d = sub(r, p), u = both ? dot(d, na) / 8 : 0, v = both ? -dot(d, nb) / 8 : 0; P.push([0, 1, 2].map(k => (p[k] + r[k]) / 2 - (both ? u * na[k] + v * nb[k] : 0)));
    N.push(unit([N[i][0] + N[j][0], N[i][1] + N[j][1], N[i][2] + N[j][2]])); U.push([(U[i][0] + U[j][0]) / 2, (U[i][1] + U[j][1]) / 2]); from.push(from[i]); let c = place.get(e); if (c === undefined) { place.set(e, c = pn.length); pn.push(na && nb ? unit([na[0] + nb[0], na[1] + nb[1], na[2] + nb[2]]) : null); E.set(edge(a, c), E.get(e)); E.set(edge(c, b), E.get(e)); } at.push(c); mid.set(q, g); return g; };
  const done = [], inner = (i, j) => E.set(edge(at[i], at[j]), 2), far = (i, j) => (P[i][0] - P[j][0]) ** 2 + (P[i][1] - P[j][1]) ** 2 + (P[i][2] - P[j][2]) ** 2;
  for (let pass = 0; todo.length; pass++) {
    const next = []; for (const t of todo) {
      const m = t[3], h = pass < 6 ? [half(t[0], t[1]), half(t[1], t[2]), half(t[2], t[0])] : [-1, -1, -1], c = (h[0] >= 0) + (h[1] >= 0) + (h[2] >= 0); if (!c) { done.push(t); continue; }
      if (c === 3) { next.push([t[0], h[0], h[2], m], [h[0], t[1], h[1], m], [h[2], h[1], t[2], m], [h[0], h[1], h[2], m]); inner(h[0], h[1]); inner(h[1], h[2]); inner(h[2], h[0]); continue; }
      const k = c === 1 ? h.findIndex(v => v >= 0) : h.findIndex(v => v < 0), a = t[k], b = t[(k + 1) % 3], e = t[(k + 2) % 3]; if (c === 1) { next.push([a, h[k], e, m], [h[k], b, e, m]); inner(h[k], e); continue; }
      const p = h[(k + 1) % 3], q = h[(k + 2) % 3]; next.push([e, q, p, m]); inner(p, q); if (far(a, p) < far(b, q)) { next.push([a, b, p, m], [a, p, q, m]); inner(a, p); } else { next.push([a, b, q, m], [b, p, q, m]); inner(b, q); }
    } todo = next;
  }
  // old corners keep their numbers, new ones follow
  let nv = M.nv; const num = [], add = []; for (let i = 0; i < P.length; i++) if (loc.get(from[i]) === i) num.push(from[i]); else { num.push(nv++); add.push(i); }
  const grow = (A, Ty, k, f) => { const R = new Ty(nv * k); R.set(A.subarray(0, M.nv * k)); add.forEach((i, j) => { const v = f(i); for (let q = 0; q < k; q++) R[(M.nv + j) * k + q] = k > 1 ? v[q] : v; }); return R; };
  const by = M.draws.map(() => []); for (const t of rest) by[t[3]].push(t[0], t[1], t[2]); for (const t of done) by[t[3]].push(num[t[0]], num[t[1]], num[t[2]]); const idx = new Uint32Array(by.reduce((a, L) => a + L.length, 0)); let first = 0; const draws = by.map((L, k) => { idx.set(L, first); first += L.length; return { ...M.draws[k], first: first - L.length, count: L.length }; });
  return { ...M, pos: grow(M.pos, Float32Array, 3, i => P[i].map(v => v / s)), nrm: grow(M.nrm, Float32Array, 3, i => N[i]), uv: grow(M.uv, Float32Array, 2, i => U[i]), zone: grow(M.zone, Uint8Array, 1, i => M.zone[from[i]]), idx, draws, nv };
}

// ---------------------------------------------------------------- crown, keel, half breadth
/** at the stations X (metres aft, rising): [crown, keel, half breadth, height of the widest place] of the skin made of triangles T = flat list of corners (metres) */
export function outlineOf(T, X) {
  const R = X.map(() => [-9, 9, -1, 0]); for (let t = 0; t < T.length; t += 9) for (let i = 0; i < 3; i++) {
    const a = t + i * 3, b = t + (i + 1) % 3 * 3, u = -T[a], v = -T[b], lo = Math.min(u, v), hi = Math.max(u, v); let k = 0; if (hi < X[0] || lo >= X[X.length - 1]) continue; while (X[k] <= lo) k++;
    for (; k < X.length && X[k] <= hi; k++) { const f = (X[k] - u) / (v - u), y = T[a + 1] + (T[b + 1] - T[a + 1]) * f, z = Math.abs(T[a + 2] + (T[b + 2] - T[a + 2]) * f), r = R[k]; if (z < 0.12) { r[0] = Math.max(r[0], y); r[1] = Math.min(r[1], y); } if (z > r[2]) { r[2] = z; r[3] = y; } }
  } return R;
}
/** the move for one skin: L = table (x, crown, keel, half, mid = height of the widest place, fade), own = outlineOf(that skin, L.x). -> f([x fwd, y, z]) in metres */
export function mover(L, own) {
  const X = L.x.map(Math.sqrt), fade = ([a, b], x) => 1 - smooth((x - a) / (b - a)), line = [L.crown, L.keel, L.half];
  // (a station without skin at the crown, where the model's window glass is, takes the difference of its neighbours)
  const E = line.map((q, k) => { const d = own.map((o, i) => (Math.abs(o[k] - q[i]) < 0.25 ? o[k] - q[i] : null)); return d.map((v, i) => { if (v !== null) return v; let a = i, b = i; while (a >= 0 && d[a] === null) a--; while (b < d.length && d[b] === null) b++; return a < 0 ? d[b] || 0 : b >= d.length ? d[a] : d[a] + (d[b] - d[a]) * (X[i] - X[a]) / (X[b] - X[a]); }); });
  const D = E.map((d, k) => d.map((v, i) => v * fade(L.fade[k], L.x[i]))), S = D.map(d => spline(X, d)), O = E.map((d, k) => d.map((v, i) => v + line[k][i])), SO = O.map(o => spline(X, o)), SM = spline(X, L.mid), end = L.x[L.x.length - 1], F = L.full, FX = F && F.x.map(Math.sqrt), FS = F && spline(FX, F.b);
  const val = (A, B, u) => at(X, A, B, u);
  return (p) => {
    const x = -p[0]; if (x <= -1e-3 || x >= end) return p; const u = Math.max(X[0], Math.sqrt(Math.max(0, x))), dc = val(D[0], S[0], u), dk = val(D[1], S[1], u), dh = val(D[2], S[2], u), m = val(L.mid, SM, u), y = p[1] - m, a = Math.atan2(Math.abs(p[2]), y) / RAD;
    const h = val(O[2], SO[2], u), k = val(O[1], SO[1], u), c = val(O[0], SO[0], u), tip = 1 - smooth((x - 0.25) / 0.45), a0 = 40 + 22 * smooth((x - 1.2) / 0.8), wide = smooth((a - a0) / (90 - a0)), crown = 1 - smooth((a - L.top[0]) / (L.top[1] + 22 * smooth((x - 1.6) / 2) - L.top[0]));
    let v = y >= 0 ? p[1] - dc * crown : m + y * (m - (k - dk)) / Math.max(1e-3, m - k), w = p[2] * (1 - dh / h * (wide + (1 - wide) * tip));       // (the tip: every section stretched as a whole)
    if (tip) v += (k - dk + (p[1] - k) * (c - dc - k + dk) / (c - k) - v) * tip;
    // fuller between keel and side than an ellipse; not beside the bay of the nose gear, whose walls and doors stay
    if (y < 0 && F) { const b = x < F.x[F.x.length - 1] ? Math.max(0, at(FX, F.b, FS, u)) : 0, H = h - dh, V = m - (k - dk), f = Math.atan2(Math.abs(w) / H, (m - v) / V), g = 1 + b * Math.sin(2 * f) ** 2 * (1 - smooth((x - 4.6) / 0.5) * (1 - smooth((Math.abs(p[2]) - 0.55) / 0.5))); v = m + (v - m) * g; w *= g; }
    return [p[0], v, w];
  };
}
/** moves the corners of M (metres = units x s) by f, with their normals; keep(i) = corner i stays */
export function moveSkin(M, s, f, end, keep) {
  const pos = Float32Array.from(M.pos), nrm = Float32Array.from(M.nrm), e = 1e-3;
  for (let i = 0; i < M.nv; i++) {
    const p = [pos[i * 3] * s, pos[i * 3 + 1] * s, pos[i * 3 + 2] * s]; if (p[0] <= -end || keep(i)) continue; const q = f(p); if (Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < 1e-7) continue;
    // normal: x stays, so J = [1 0 0; a b c; d e f]; the new normal solves n = J' m
    const x = Math.min(p[0], -2e-3), g = (k) => { const a = p.slice(), b = p.slice(); a[0] = b[0] = x; a[k] += e; b[k] -= e; const A = f(a), B = f(b); return [(A[1] - B[1]) / (2 * e), (A[2] - B[2]) / (2 * e)]; }, X = g(0), Y = g(1), Z = g(2), n = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], D = Y[0] * Z[1] - Y[1] * Z[0];
    if (D > 0.2) { const my = (n[1] * Z[1] - n[2] * Y[1]) / D, mz = (n[2] * Y[0] - n[1] * Z[0]) / D; nrm.set(unit([n[0] - X[0] * my - X[1] * mz, my, mz]), i * 3); }
    for (let k = 1; k < 3; k++) pos[i * 3 + k] = q[k] / s;
  }
  return { ...M, pos, nrm };
}

/** the whole step for one model: its hull made finer where the old skin stays in sight, then moved onto the outline. L = table entry `line`, S.cut = box of the new skin */
export function shapeNose(M, S) {
  const s = S.scale, L = S.line, K = S.cut, end = L.x[L.x.length - 1], { pos, idx } = M, H = hullPieces(M, s, end)[0]; if (!H || H.t.length < 200) return M;
  // only triangles that reach into the region matter: below the new skin and ahead of it
  const low = K.y + 0.12, front = K.x0 + 0.08, back = L.fade[1][1], look = new Set(H.t.filter(t => { let x = -1e9, y = 1e9; for (let k = 0; k < 3; k++) { const i = idx[t * 3 + k] * 3; x = Math.max(x, pos[i] * s); y = Math.min(y, pos[i + 1] * s); } return x > -back && (y < low || x > -front); }));
  const R = refineSkin(M, s, (t) => look.has(t), (x, y) => (x < back && (y < low || x < front) ? Math.min(0.30, 0.055 + 0.17 * x) : 0)), skin = (hullPieces(R, s, end)[0]).t, T = new Float32Array(skin.length * 9); skin.forEach((t, j) => { for (let k = 0; k < 9; k++) T[j * 9 + k] = R.pos[R.idx[t * 3 + (k / 3 | 0)] * 3 + k % 3] * s; });
  return moveSkin(R, s, mover(L, outlineOf(T, L.x)), end, (i) => R.zone[i] !== 0 && R.zone[i] !== 5);
}
