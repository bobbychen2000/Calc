// Silhouettes and closed surfaces (package B; docs/phase3_fleet_design.md 5.3): parallel rays on a square grid, done as a z-buffer: one pixel = one ray through its centre.
//
//   directions26() / directions13()    the 26 directions of the closed test; the 13 distinct outlines among them (opposite directions show the same one)
//   render(tri, d, h)                  -> { w, h.., zF, zB, iF, iB, .. }  nearest front and nearest back face per pixel (metres along the ray; Infinity = none)
//   closed(tri, dirs, h, opts)         rays whose first surface is a back face -> { hits, back, share, clusters: [{ n, w, h, at, tri }], .. }
//   compare(triA, triB, dirs, h)       outline of B against A -> { area (largest relative difference), gap (largest distance of a ray inside one outline and outside the other to that other outline, m) }
//   picture(tri, d, h, opts)           -> PNG Buffer: the surfaces as those rays see them, back faces red (what the closed test complains about)
//
// Front = the triangle's winding turns counter-clockwise towards the viewer (glTF 2.0).  Both windings of an edge cover a pixel centre that lies exactly on it, so two triangles that share
// an edge never leave a ray between them; a ray that slips between two surfaces that do not share it is what the test looks for.
import zlib from 'node:zlib';
import { GLB } from './common.mjs';
const { bvhBuild, bvhFirst, BVH_HIT } = GLB;

export function directions26() { const o = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) { const l = Math.hypot(x, y, z); o.push([x / l, y / l, z / l]); } return o; }
export const directions13 = () => directions26().filter(d => (d[0] || d[1] || d[2]) > 0);
/** Right-handed picture axes of a ray direction d (the way the rays fly): u right, v up. */
export function axes(d) { const up = Math.abs(d[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]; let u = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]; const l = Math.hypot(...u); u = u.map(x => x / l); return { u, v: [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]] }; }

export function frameOf(list, d, h) {   // the picture that holds every triangle list
  const { u, v } = axes(d); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const T of list) for (let i = 0; i < T.length; i += 3) { const a = T[i] * u[0] + T[i + 1] * u[1] + T[i + 2] * u[2], b = T[i] * v[0] + T[i + 1] * v[1] + T[i + 2] * v[2]; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
  // (a grid origin that falls on no vertex row: model coordinates are multiples of 0.1 mm)
  return { u, v, d, h, a0: a0 - 2 * h - 3.7e-5, b0: b0 - 2 * h - 5.3e-5, w: Math.ceil((a1 - a0) / h) + 5, n: Math.ceil((b1 - b0) / h) + 5 };
}
const EPS = 1e-9;
/** mask: only covered / not covered (Uint8Array, faster). */
export function render(T, F, mask = false) {
  const { u, v, d, h, a0, b0, w, n } = F, N = w * n, cov = mask ? new Uint8Array(N) : null, zF = mask ? null : new Float32Array(N).fill(Infinity), zB = mask ? null : new Float32Array(N).fill(Infinity), iF = mask ? null : new Int32Array(N).fill(-1), iB = mask ? null : new Int32Array(N).fill(-1), q = 1 / h;
  for (let t = 0, id = 0; t < T.length; t += 9, id++) {
    const X0 = T[t], Y0 = T[t + 1], Z0 = T[t + 2], X1 = T[t + 3], Y1 = T[t + 4], Z1 = T[t + 5], X2 = T[t + 6], Y2 = T[t + 7], Z2 = T[t + 8];
    let ax = (X0 * u[0] + Y0 * u[1] + Z0 * u[2] - a0) * q - 0.5, ay = (X0 * v[0] + Y0 * v[1] + Z0 * v[2] - b0) * q - 0.5, bx = (X1 * u[0] + Y1 * u[1] + Z1 * u[2] - a0) * q - 0.5, by = (X1 * v[0] + Y1 * v[1] + Z1 * v[2] - b0) * q - 0.5, cx = (X2 * u[0] + Y2 * u[1] + Z2 * u[2] - a0) * q - 0.5, cy = (X2 * v[0] + Y2 * v[1] + Z2 * v[2] - b0) * q - 0.5;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - EPS)), y1 = Math.min(n - 1, Math.floor(Math.max(ay, by, cy) + EPS)); if (y0 > y1) continue; const xl = Math.min(ax, bx, cx), xh = Math.max(ax, bx, cx); if (Math.ceil(xl - EPS) > Math.floor(xh + EPS)) continue;
    let ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(ar) < 1e-12) continue; const front = ar > 0;   // (u right, v up, rays fly along d: counter-clockwise = facing the viewer)
    const za = X0 * d[0] + Y0 * d[1] + Z0 * d[2], zb = X1 * d[0] + Y1 * d[1] + Z1 * d[2], zc = X2 * d[0] + Y2 * d[1] + Z2 * d[2]; const gx = ((zb - za) * (cy - ay) - (zc - za) * (by - ay)) / ar, gy = ((zc - za) * (bx - ax) - (zb - za) * (cx - ax)) / ar;
    for (let y = y0; y <= y1; y++) { let l = Infinity, r = -Infinity;   // the span of the row
      const e = (px, py, qx, qy) => { if (py > qy) { const s = px; px = qx; qx = s; const m = py; py = qy; qy = m; } if (y < py - EPS || y > qy + EPS) return; if (qy - py < 1e-12) { if (px < l) l = px; if (qx < l) l = qx; if (px > r) r = px; if (qx > r) r = qx; return; } const x = px + (qx - px) * Math.min(1, Math.max(0, (y - py) / (qy - py))); if (x < l) l = x; if (x > r) r = x; };
      e(ax, ay, bx, by); e(bx, by, cx, cy); e(cx, cy, ax, ay); const x0 = Math.max(0, Math.ceil(l - EPS)), x1 = Math.min(w - 1, Math.floor(r + EPS)); if (x0 > x1) continue; let o = y * w + x0;
      if (mask) { for (let x = x0; x <= x1; x++) cov[o++] = 1; continue; }
      let z = za + (x0 - ax) * gx + (y - ay) * gy; if (front) for (let x = x0; x <= x1; x++, o++, z += gx) { if (z < zF[o]) { zF[o] = z; iF[o] = id; } } else for (let x = x0; x <= x1; x++, o++, z += gx) { if (z < zB[o]) { zB[o] = z; iB[o] = id; } } } }
  return mask ? cov : { zF, zB, iF, iB };
}
const at = (F, o, z) => { const a = F.a0 + (o % F.w + 0.5) * F.h, b = F.b0 + (Math.floor(o / F.w) + 0.5) * F.h; return [0, 1, 2].map(k => F.u[k] * a + F.v[k] * b + F.d[k] * z); };
/** Does the ray through p along d pass a box [x0, y0, z0, x1, y1, z1]? */
const through = (p, d, b) => { let t0 = -1e9, t1 = 1e9; for (let k = 0; k < 3; k++) { const i = 1 / (Math.abs(d[k]) < 1e-12 ? 1e-12 : d[k]), a = (b[k] - p[k]) * i, c = (b[k + 3] - p[k]) * i; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); } return t0 <= t1; };
/** Mean width (m) of the back-face area in a small window of a picture, on a grid 16 times finer: tells a hairline that happens to run along a row of rays from a slot. */
function width(T, F, x0, y0, x1, y1, tol) {
  const k = 16, h = F.h / k, W = { ...F, h, a0: F.a0 + (x0 - 1) * F.h, b0: F.b0 + (y0 - 1) * F.h, w: (x1 - x0 + 3) * k, n: (y1 - y0 + 3) * k }, a1 = W.a0 + W.w * h, b1 = W.b0 + W.n * h, near = [], { u, v } = F; if (W.w * W.n > 6e6) return Infinity;
  for (let i = 0; i < T.length; i += 9) { let l = Infinity, r = -Infinity, d = Infinity, e = -Infinity; for (let c = i; c < i + 9; c += 3) { const a = T[c] * u[0] + T[c + 1] * u[1] + T[c + 2] * u[2], b = T[c] * v[0] + T[c + 1] * v[1] + T[c + 2] * v[2]; if (a < l) l = a; if (a > r) r = a; if (b < d) d = b; if (b > e) e = b; } if (r > W.a0 && l < a1 && e > W.b0 && d < b1) for (let c = i; c < i + 9; c++) near.push(T[c]); }
  const { zF, zB } = render(near, W); let n = 0; for (let o = 0; o < zF.length; o++) if (zB[o] < zF[o] - tol) n++; return n * h / Math.max(1, (Math.hypot(x1 - x0 + 1, y1 - y0 + 1) * k));
}
/** tol: a back face counts only when it lies this much in front of the first front face (two sheets closer than that are one wall); wide: a cluster no broader than this
 *  (its area over its length; a row of single rays is measured 16 times finer; a speck of up to 2 x 2 rays by its diagonal) does not count: the edge of a thin sheet whose other side ends that much earlier; boxes: the listed openings (local frame), a back face seen through one is allowed. */
export function closed(T, dirs, h, { tol = 0.001, wide = 0, boxes = [] } = {}) {
  const out = { hits: 0, back: 0, allowed: 0, thin: 0, clusters: [] };
  for (const d of dirs) { const F = frameOf([T], d, h), { zF, zB, iB } = render(T, F), bad = new Uint8Array(F.w * F.n); let nb = 0;
    for (let o = 0; o < zF.length; o++) { if (zF[o] === Infinity && zB[o] === Infinity) continue; out.hits++; if (!(zB[o] < zF[o] - tol)) continue; if (boxes.length && boxes.some(b => through(at(F, o, zB[o]), d, b))) { out.allowed++; continue; } bad[o] = 1; nb++; }
    out.back += nb; if (!nb) continue; const st = [];
    for (let o = 0; o < bad.length; o++) { if (bad[o] !== 1) continue; let n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; st.push(o); bad[o] = 2; const tris = new Map();
      while (st.length) { const c = st.pop(), x = c % F.w, y = (c - x) / F.w; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); tris.set(iB[c], (tris.get(iB[c]) || 0) + 1); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const e = c + i + j * F.w; if (bad[e] === 1) { bad[e] = 2; st.push(e); } } }
      if (x1 - x0 < 2 && y1 - y0 < 2 && Math.hypot(x1 - x0 + 1, y1 - y0 + 1) * h <= wide) { out.thin += n; continue; }
      if (x1 - x0 > 1 || y1 - y0 > 1) { const est = n * h / Math.hypot(x1 - x0 + 1, y1 - y0 + 1); if (wide && (est <= wide || (est <= 2 * h && width(T, F, x0, y0, x1, y1, tol) <= wide))) { out.thin += n; continue; } const m = Math.round((x0 + x1) / 2) + Math.round((y0 + y1) / 2) * F.w, z = isFinite(zB[m]) ? zB[m] : zB[o]; out.clusters.push({ n, w: x1 - x0 + 1, h: y1 - y0 + 1, d, at: at(F, isFinite(zB[m]) ? m : o, z), tri: [...tris].sort((a, b) => b[1] - a[1])[0][0] }); } } }
  out.share = (out.back - out.thin) / Math.max(1, out.hits); out.clusters.sort((a, b) => b.n - a.n); return out;
}
// distance (in the picture) of a ray to the nearest projected triangle of a BVH, at most `best`
function lineDist(B, a, b, F, best) {
  const { T, idx, lo, hi, left, start, cnt } = B, { u, v } = F, st = [0], au = u.map(Math.abs), av = v.map(Math.abs);
  while (st.length && best > 0) { const n = st.pop() , c = [0, 1, 2].map(k => (lo[n * 3 + k] + hi[n * 3 + k]) / 2), e = [0, 1, 2].map(k => (hi[n * 3 + k] - lo[n * 3 + k]) / 2), dx = Math.max(0, Math.abs(c[0] * u[0] + c[1] * u[1] + c[2] * u[2] - a) - (e[0] * au[0] + e[1] * au[1] + e[2] * au[2])), dy = Math.max(0, Math.abs(c[0] * v[0] + c[1] * v[1] + c[2] * v[2] - b) - (e[0] * av[0] + e[1] * av[1] + e[2] * av[2])); if (Math.hypot(dx, dy) >= best) continue;
    if (left[n] >= 0) { st.push(left[n], start[n]); continue; }
    for (let j = start[n], z = j + cnt[n]; j < z; j++) { const o = idx[j] * 9, P = [0, 3, 6].map(k => [T[o + k] * u[0] + T[o + k + 1] * u[1] + T[o + k + 2] * u[2] - a, T[o + k] * v[0] + T[o + k + 1] * v[1] + T[o + k + 2] * v[2] - b]); let s = 0;
      for (let k = 0; k < 3; k++) { const p = P[k], q = P[(k + 1) % 3], x = q[0] - p[0], y = q[1] - p[1], l = x * x + y * y, t = l > 0 ? Math.max(0, Math.min(1, -(p[0] * x + p[1] * y) / l)) : 0; best = Math.min(best, Math.hypot(p[0] + x * t, p[1] + y * t)); s += Math.sign(p[0] * q[1] - p[1] * q[0]); } if (Math.abs(s) === 3) return 0; } }
  return best;
}
/** A = the reference (L0), B = the level; whole: the reference with the pieces the level may or may not have (what A lacks of it is not missed, what B has of it is not extra).  Every ray inside one outline and outside the other is measured, at most `most` per direction (evenly picked). */
export function compare(TA, TB, dirs, h, { cap = 0.3, most = 1500, whole = null } = {}) {
  const out = { area: 0, gap: 0, area_dir: null, gap_dir: null, at: null, side: null }, BA = bvhBuild(Float32Array.from(whole || TA)), BB = bvhBuild(Float32Array.from(TB)), BM = whole ? bvhBuild(Float32Array.from(TA)) : BA;
  for (const d of dirs) { const F = frameOf([whole || TA, TB], d, h), A = render(TA, F, true), B = render(TB, F, true), W = whole ? render(whole, F, true) : A; let na = 0, nb = 0, nw = 0; const onlyA = [], onlyB = []; for (let o = 0; o < A.length; o++) { na += A[o]; nb += B[o]; nw += W[o]; if (A[o] && !B[o]) onlyA.push(o); else if (B[o] && !W[o]) onlyB.push(o); }
    const e = Math.max(na - nb, nb - nw, 0) / Math.max(1, na); if (e > out.area) { out.area = e; out.area_dir = d; }
    for (const [L, tree, side] of [[onlyA, BB, 'missing'], [onlyB, BA, 'extra']]) { const step = Math.max(1, Math.floor(L.length / most)); for (let i = 0; i < L.length; i += step) { const o = L[i], g = lineDist(tree, F.a0 + (o % F.w + 0.5) * h, F.b0 + (Math.floor(o / F.w) + 0.5) * h, F, cap); if (g > out.gap) { out.gap = g; out.gap_dir = d; out.at = at(F, o, 0); out.side = side; } } } }
  // the place: where that ray meets the surface that is there in one level only
  if (out.gap) { const o = out.at.map((v, k) => v - out.gap_dir[k] * 60), t = bvhFirst(out.side === 'missing' ? BM : BB, ...o, ...out.gap_dir, 0, 120); if (t >= 0) { out.at = o.map((v, k) => v + out.gap_dir[k] * t); out.tri = BVH_HIT[0]; } }
  return out;
}
/** size: longest side in pixels; at + half: only the surroundings (metres) of a point. */
export function picture(T, d, { size = 1400, at: p = null, half = 0.5, tol = 0.001 } = {}) {
  let F = frameOf([T], d, 0.01); const { u, v } = F; if (p) { const a = p[0] * u[0] + p[1] * u[1] + p[2] * u[2], b = p[0] * v[0] + p[1] * v[1] + p[2] * v[2], h = 2 * half / size; F = { ...F, h, a0: a - half, b0: b - half, w: size, n: size }; } else F = frameOf([T], d, Math.max(F.w, F.n) * 0.01 / size);
  const { zF, zB, iF, iB } = render(T, F), { w, n } = F, raw = Buffer.alloc(n * (1 + w * 3)), L = [0.35 * u[0] + 0.55 * v[0] - 0.76 * d[0], 0.35 * u[1] + 0.55 * v[1] - 0.76 * d[1], 0.35 * u[2] + 0.55 * v[2] - 0.76 * d[2]];
  for (let y = 0; y < n; y++) for (let x = 0; x < w; x++) { const o = (n - 1 - y) * w + x, q = y * (1 + w * 3) + 1 + x * 3; let c = [228, 234, 242]; if (zF[o] < Infinity || zB[o] < Infinity) { const back = zB[o] < zF[o] - tol, i = (back ? iB[o] : iF[o] >= 0 && zF[o] <= zB[o] + tol ? iF[o] : iB[o]) * 9, a = [T[i + 3] - T[i], T[i + 4] - T[i + 1], T[i + 5] - T[i + 2]], b = [T[i + 6] - T[i], T[i + 7] - T[i + 1], T[i + 8] - T[i + 2]], m = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...m) || 1, k = 0.35 + 0.65 * Math.abs((m[0] * L[0] + m[1] * L[1] + m[2] * L[2]) / l); c = back ? [235 * k, 40 * k, 30 * k] : [170 * k + 40, 172 * k + 40, 176 * k + 40]; } raw[q] = c[0]; raw[q + 1] = c[1]; raw[q + 2] = c[2]; }
  const crc = (B) => { let c = ~0; for (const x of B) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }, chunk = (t, D) => { const B = Buffer.concat([Buffer.from(t), D]), o = Buffer.alloc(8 + D.length + 4); o.writeUInt32BE(D.length, 0); B.copy(o, 4); o.writeUInt32BE(crc(B), 8 + D.length); return o; }, I = Buffer.alloc(13); I.writeUInt32BE(w, 0); I.writeUInt32BE(n, 4); I[8] = 8; I[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', I), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
