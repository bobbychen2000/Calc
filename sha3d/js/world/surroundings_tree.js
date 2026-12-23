// SHA Live 3D surroundings: the pictures of the trees, computed at the start (new; no download, no photograph). A crown is a heap of leaf clusters; each picture
// holds what light needs: R, G = the surface normal towards the picture's right and up, B = how far out in the crown (0 deep and dark, 1 at the outside), A = cover.
// 8 columns x 3 rows of N x N: rows seen from 8 deg, from 48 deg, and groups of trees (two columns each). Rendering defaults [inf].
import { TREE_COLS, TREE_ROWS } from '../shaders/surroundings.js';
const rngOf = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** the clusters of a crown in a box of width 1 (x, z: -0.5..0.5) and height 1 (y: 0..1): [x, y, z, radius] and the trunk */
function crown(kind, R) {
  const C = [], open = kind === 4 || kind === 5, slim = kind === 6, cone = kind === 7, y0 = slim || cone ? 0.10 : open ? 0.26 : 0.20, n = slim ? 230 : cone ? 260 : open ? 250 : 340;
  const lobes = Array.from({ length: 5 }, () => [R() * 6.283, 0.55 + 0.45 * R(), 0.10 + 0.10 * R()]);      // a crown is not round: a few big limbs push out
  for (let i = 0; i < n; i++) {
    const u = R(), a = R() * 6.283, q = Math.pow(R(), open ? 0.42 : 0.36); let w;   // u height in the crown, q distance from the axis
    if (cone) w = 0.46 * Math.pow(1 - u, 0.8) + 0.03; else if (slim) w = 0.42 * Math.pow(Math.sin(Math.PI * (0.10 + 0.86 * u)), 0.75); else w = 0.40 * Math.pow(Math.max(Math.sin(Math.PI * (0.06 + 0.88 * Math.pow(u, 0.86))), 0), 0.55);
    if (!cone && !slim) for (const [b, h, k] of lobes) w += k * Math.max(0, Math.cos(a - b)) ** 3 * Math.exp(-((u - h) ** 2) * 9) * 0.8;
    const r = (cone || slim ? 0.040 : 0.043) * (0.6 + 0.9 * R()); C.push([Math.cos(a) * w * q, y0 + (1 - y0 - 0.05) * u + 0.02 * (R() - 0.5), Math.sin(a) * w * q, r]);
  }
  return { C, y0 };
}
/** draws crowns [[clusters, x shift, size]] seen from `el` radians above the horizon into out (W x H, RGBA8) at (ox, oy), row 0 = bottom */
function render(list, el, out, stride, ox, oy, W, H, seed, spanX) {
  const zb = new Float32Array(W * H).fill(-1e9), nx = new Float32Array(W * H), ny = new Float32Array(W * H), dp = new Float32Array(W * H), al = new Float32Array(W * H), ce = Math.cos(el), se = Math.sin(el), R = rngOf(seed), N2 = 64, nz = new Float32Array(N2 * N2).map(() => R());
  const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, g = (a, b) => nz[((b & 63) << 6) | (a & 63)]; return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; };
  let lo = 1e9, hi = -1e9; const P = []; for (const [{ C, y0 }, dx, dz, s] of list) for (const [x, y, z, r] of C) { const X = x * s + dx, Y = y * s, Z = z * s + dz, v = Y * ce - Z * se, d = Y * se + Z * ce; P.push([X, v, d, r * s, x, (y - y0) / (1 - y0) - 0.42, z, s, y]); lo = Math.min(lo, v - r * s); hi = Math.max(hi, v + r * s); }
  lo = Math.min(lo, el < 0.3 ? 0 : lo); const kx = (W - 4) / spanX, ky = (H - 4) / (hi - lo), X0 = W / 2, put = (i, z, a, b, d) => { if (z <= zb[i]) return; zb[i] = z; nx[i] = a; ny[i] = b; dp[i] = d; al[i] = 1; };
  // trunk
  if (el < 0.3) for (const [{ y0 }, dx, , s] of list) for (let j = 0; j < (y0 + 0.12) * s * ky; j++) for (let k = -1.6; k <= 1.6; k += 0.5) { const i = Math.round(X0 + dx * kx + k * W / 128); if (i >= 0 && i < W && j < H) put((2 + j) * W + i, -5, k * 0.5, 0, 0.12); }
  for (const [X, v, d, r, x, yy, z, , y] of P) {
    const cx = X0 + X * kx, cy = 2 + (v - lo) * ky, rx = r * kx * 1.3, ry = r * ky * 1.3, e = 1 / Math.max(Math.hypot(x, yy * 0.9, z), 0.05), ox3 = x * e, oy3 = (yy * 0.9 * ce - z * se) * e, out3 = Math.min(1, Math.hypot(x * 1.15, yy * 0.95, z * 1.15) / 0.52);
    for (let j = Math.max(0, Math.floor(cy - ry)); j <= Math.min(H - 1, cy + ry); j++) for (let i = Math.max(0, Math.floor(cx - rx)); i <= Math.min(W - 1, cx + rx); i++) {
      const a = (i + 0.5 - cx) / (r * kx), b = (j + 0.5 - cy) / (r * ky), n = n2(i * 0.55 + X * 40, j * 0.55) * 0.75 + n2(i * 0.2, j * 0.2 + v * 30) * 0.25, q = (a * a + b * b) / (0.18 + 1.45 * n); if (q > 1) continue;
      const zz = Math.sqrt(1 - q), m = 0.55, s1 = 0.7 * (n2(i * 0.9 + 7, j * 0.9 + X * 9) - 0.5); put(j * W + i, d + r * zz * 0.9, a * 0.85 * (1 - m) + ox3 * m + s1, b * 0.85 * (1 - m) + oy3 * m + s1, Math.min(1, Math.max(0.05, out3 * (0.50 + 0.30 * (b * 0.5 + 0.5) + 0.42 * (y - 0.3)) * (0.72 + 0.42 * n) + 0.10)));
    }
  }
  // clusters behind others lie in their shade: compare with the depth of the surroundings (a cheap occlusion)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i, o = ((oy + j) * stride + ox + i) * 4; if (!al[k]) continue; let s = 0, c = 0; for (const [p, q] of [[3, 0], [-3, 0], [0, 4], [0, -3], [5, 5], [-5, 5]]) { const a = i + p, b = j + q; if (a < 0 || b < 0 || a >= W || b >= H) continue; const t = b * W + a; if (al[t]) { s += Math.min(0.16, Math.max(0, zb[t] - zb[k])); c++; } } const occ = c ? 1 - 5.5 * s / c : 1, l = Math.hypot(nx[k], ny[k]), f = l > 0.97 ? 0.97 / l : 1;
    out[o] = 127.5 + 127.5 * nx[k] * f; out[o + 1] = 127.5 + 127.5 * ny[k] * f; out[o + 2] = 255 * Math.min(1, Math.max(0.03, dp[k] * Math.max(occ, 0.25))); out[o + 3] = 255; }
  // the colour of empty pixels next to the crown (for the smaller copies of the picture)
  for (let it = 0; it < 3; it++) { const add = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = ((oy + j) * stride + ox + i) * 4; if (out[o + 3] || out[o + 2]) continue; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + p, b = j + q; if (a < 0 || b < 0 || a >= W || b >= H) continue; const t = ((oy + b) * stride + ox + a) * 4; if (out[t + 2]) { add.push([o, out[t], out[t + 1], out[t + 2]]); break; } } } for (const [o, r, g, b] of add) { out[o] = r; out[o + 1] = g; out[o + 2] = b; } }
}
/** RGBA8 picture, N x TREE_COLS wide, N x TREE_ROWS high; a generator that yields between the pictures */
export function* bakeTrees(N = 96) {
  const W = N * TREE_COLS, H = N * TREE_ROWS, out = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) out[i * 4] = out[i * 4 + 1] = 128;
  for (let k = 0; k < TREE_COLS; k++) { const c = crown(k, rngOf(511 + 97 * k)); render([[c, 0, 0, 1]], 0.14, out, W, k * N, 0, N, N, 31 + k, 1.12); yield; render([[c, 0, 0, 1]], 0.84, out, W, k * N, N, N, N, 61 + k, 1.12); yield; }
  for (let g = 0; g < TREE_COLS / 2; g++) { const R = rngOf(901 + 13 * g), L = []; for (let i = 0; i < 11; i++) { const s = 0.62 + 0.40 * R(); L.push([crown(R() < 0.8 ? Math.floor(R() * 6) : 7, rngOf(1200 + 31 * g + i)), -0.98 + 0.196 * i + 0.12 * (R() - 0.5), 0.9 * (R() - 0.5), s]); } render(L, 0.30, out, W, 2 * g * N, 2 * N, 2 * N, N, 91 + g, 2.9); yield; }
  return { data: out, w: W, h: H };
}
