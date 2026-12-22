// sha3d close-range ground (film round, package GROUND; new module): what the ground needs when the camera is a metre or two
// above it. Used by js/world/ground.js on the medium / high / ultra tiers only; the low tier never loads any of it.
//   1. one small texture array (4 layers of 1,024 x 1,024, baked here in slices after the start, no download), read by js/shaders/ground_close.js:
//      0 asphalt grain (stones 2-7 mm in bitumen), 1 concrete (broomed surface, pits), 2 turf (blades from above),
//      3 tyre rubber of the runway ends (R, G, B, A = one end each), laid down by simulated landings;
//   2. grass blades as real triangles around a low camera (three rings, each thinner and wider than the one before).
// Every number here is a rendering default [inf] unless it names a source. Measured inputs: the Sentinel-2 hint of the repository
// (scene 2026-10-14, 10 m, data/sha_ground_s2.js), see docs/phase5/ground_close.md.
import { gl } from '../gl.js';

export const CLOSE = {
  N: 1024,
  tile: { asph: 1.21, conc: 1.63, turf: 2.35 },          // metres one tile covers [inf]
  slopeMax: 1.0,                                          // slopes are stored as 0.5 + slope / (2 slopeMax)
  rubber: { len: 2048, half: 15 },                        // metres from the displaced threshold inwards, and to each side
  // landings per end that left the marks still visible [inf]. Sentinel-2 (10 m): on 18L/36R the middle of the runway is darkest
  // 350-850 m past the 18L threshold and 650-950 m past the 36R one (0.052-0.058 / 0.044-0.048 against 0.06-0.07 beside it);
  // on 18R/36L no dark zone shows (0.17-0.20 throughout), so few landings are assumed there.
  landings: { '18L': 1500, '36R': 1500, '18R': 60, '36L': 60 }, touch: { '18L': 520, '36R': 610, '18R': 480, '36L': 480 },   // touch: mean first contact of the wheels, metres past the threshold
  blades: { rings: [ { r0: 0, r1: 8, cell: 1.0, n: 1500, w: 0.0042, h: 0.062, v: 9 }, { r0: 6.5, r1: 21, cell: 2.0, n: 1500, w: 0.0085, h: 0.066, v: 3 }, { r0: 17, r1: 72, cell: 5.0, n: 1200, w: 0.024, h: 0.072, v: 3 } ], maxUp: 11 },
};

const rngOf = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const gauss = (R) => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.2831853 * R());
const clamp255 = (v) => v < 0 ? 0 : v > 255 ? 255 : v;

// periodic value noise of p cells per side (p divides N) added into f
function* addNoise(f, N, p, amp, R, py = p) {
  const g = new Float32Array(p * py); for (let i = 0; i < g.length; i++) g[i] = R() * 2 - 1;
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) { if (!(y & 127)) yield; const Y = y * py / N, j = Y | 0, v = sm(Y - j), a = j * p, b = ((j + 1) % py) * p;
    for (let x = 0; x < N; x++) { const X = x * p / N, i = X | 0, u = sm(X - i), i1 = (i + 1) % p; const t = g[a + i] + (g[a + i1] - g[a + i]) * u, q = g[b + i] + (g[b + i1] - g[b + i]) * u; f[y * N + x] += amp * (t + (q - t) * v); } }
}
// remove everything wider than ~2 r pixels (periodic box high-pass), so a repeated tile shows no pattern from afar
function* highPass(f, N, r) {
  const t = new Float32Array(N * N), b = new Float32Array(N * N), k = 1 / (2 * r + 1), m = N - 1;
  for (let y = 0; y < N; y++) { if (!(y & 127)) yield; const o = y * N; let s = 0; for (let x = -r; x <= r; x++) s += f[o + (x & m)]; for (let x = 0; x < N; x++) { t[o + x] = s * k; s += f[o + ((x + r + 1) & m)] - f[o + ((x - r) & m)]; } }
  for (let x = 0; x < N; x++) { if (!(x & 63)) yield; let s = 0; for (let y = -r; y <= r; y++) s += t[(y & m) * N + x]; for (let y = 0; y < N; y++) { b[y * N + x] = s * k; s += t[((y + r + 1) & m) * N + x] - t[((y - r) & m) * N + x]; } }
  yield; let mean = 0; for (let i = 0; i < f.length; i++) { f[i] -= b[i]; mean += f[i]; } mean /= f.length; for (let i = 0; i < f.length; i++) f[i] -= mean;
}
// height (metres) + tone (-1..1) -> RG slope along x / y, B tone, A height (0..1 between the 2nd and 98th percentile)
function* pack(h, tone, N, S, slopeMax) {
  const out = new Uint8Array(N * N * 4), m = N - 1, k = N / S / 2;
  let lo = 1e9, hi = -1e9; { const s = []; for (let i = 0; i < h.length; i += 97) s.push(h[i]); s.sort((a, b) => a - b); lo = s[s.length * 0.02 | 0]; hi = s[s.length * 0.98 | 0]; }
  for (let y = 0; y < N; y++) { if (!(y & 63)) yield; for (let x = 0; x < N; x++) { const i = y * N + x, sx = (h[y * N + ((x + 1) & m)] - h[y * N + ((x - 1) & m)]) * k, sy = (h[((y + 1) & m) * N + x] - h[((y - 1) & m) * N + x]) * k;
    out[i * 4] = clamp255(127.5 + 127.5 * sx / slopeMax); out[i * 4 + 1] = clamp255(127.5 + 127.5 * sy / slopeMax); out[i * 4 + 2] = clamp255(127.5 + 127.5 * tone[i]); out[i * 4 + 3] = clamp255(255 * (h[i] - lo) / (hi - lo)); } }
  return out;
}

export function* bakeAsphalt(N = CLOSE.N, S = CLOSE.tile.asph) {
  const R = rngOf(1811), px = N / S, h = new Float32Array(N * N), tone = new Float32Array(N * N).fill(-0.42), m = N - 1;
  // stones: worn flat on top, 2-7 mm radius, many small ones; the highest wins
  const area = N * N, stones = []; let cov = 0;
  while (cov < area * 1.15) { const q = R(), r = (0.0020 + 0.0052 * q * q * (0.4 + 0.6 * q)) * px; stones.push(r); cov += 3.1 * r * r; }
  let c0 = 0;
  for (const r of stones) {
    if (!(++c0 & 1023)) yield;
    const cx = R() * N, cy = R() * N, a = R() * 3.1416, e = 0.66 + 0.34 * R(), ca = Math.cos(a), sa = Math.sin(a), H = 0.0006 + 0.00026 * r / px / 0.004 + 0.0004 * R(), tx = (R() - 0.5) * 0.10, ty = (R() - 0.5) * 0.10;
    const q = R(), tn = q < 0.07 ? 0.55 + 0.4 * R() : q < 0.3 ? -0.3 + 0.2 * R() : -0.05 + 0.4 * R(), b = Math.ceil(r / e) + 1;
    for (let y = -b; y <= b; y++) for (let x = -b; x <= b; x++) {
      const u = (x * ca + y * sa) / r, v = (y * ca - x * sa) / (r * e); const u2 = u * u, v2 = v * v, d = 0.6 * (u2 + v2) + 0.4 * (u2 * u2 + v2 * v2); if (d > 1) continue;
      const z = H * Math.min(1, 1.9 * (1 - d)) + (x * tx + y * ty) / px * 0.5; const i = (((cy + y) | 0) & m) * N + (((cx + x) | 0) & m); if (z > h[i]) { h[i] = z; tone[i] = tn * Math.min(1, 2.4 * (1 - d) + 0.25); }
    }
  }
  yield* addNoise(h, N, 512, 0.00008, R); yield* addNoise(tone, N, 512, 0.10, R); yield* highPass(tone, N, 40);
  return yield* pack(h, tone, N, S, CLOSE.slopeMax);
}

export function* bakeConcrete(N = CLOSE.N, S = CLOSE.tile.conc) {
  const R = rngOf(4021), h = new Float32Array(N * N), tone = new Float32Array(N * N), m = N - 1, px = N / S;
  // broomed across the traffic: fine ridges along x with a pitch of about 3-6 mm along y, wandering and partly worn away
  const warp = new Float32Array(N * N), worn = new Float32Array(N * N); yield* addNoise(warp, N, 4, 5, R, 8); yield* addNoise(warp, N, 24, 1.2, R, 32); yield* addNoise(worn, N, 16, 0.6, R); yield* addNoise(worn, N, 64, 0.4, R);
  const line = new Float32Array(N); for (const [p, a] of [[512, 0.55], [256, 0.5], [128, 0.22]]) { const g = Array.from({ length: p }, () => R() * 2 - 1); for (let y = 0; y < N; y++) { const Y = y * p / N, j = Y | 0, t = Y - j; line[y] += a * (g[j] * (1 - t) + g[(j + 1) % p] * t); } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (!x && !(y & 63)) yield; const i = y * N + x, Y = y + warp[i], j = Math.floor(Y), t = Y - j, l = line[j & m] * (1 - t) + line[(j + 1) & m] * t, w = 0.55 + 0.45 * Math.max(-1, Math.min(1, worn[i] * 1.6)); h[i] = 0.00042 * l * w; tone[i] = 0.24 * l * w; }
  yield* addNoise(h, N, 512, 0.00012, R); yield* addNoise(tone, N, 512, 0.20, R); yield* addNoise(tone, N, 256, 0.09, R); yield* addNoise(tone, N, 64, 0.045, R); yield* addNoise(tone, N, 16, 0.05, R);
  // pits and exposed fine stones
  for (let k = 0; k < 5200; k++) { if (!(k & 1023)) yield; const r = (0.0007 + 0.0017 * R() * R()) * px, cx = R() * N, cy = R() * N, pit = R() < 0.62, b = Math.ceil(r) + 1, q = R();
    for (let y = -b; y <= b; y++) for (let x = -b; x <= b; x++) { const d = Math.hypot(x, y) / Math.max(r, 0.8); if (d > 1) continue; const i = (((cy + y) | 0) & m) * N + (((cx + x) | 0) & m); if (pit) { h[i] -= 0.0008 * (1 - d * d); tone[i] -= 0.5 * (1 - d); } else tone[i] += (q - 0.6) * 0.7 * (1 - d); } }
  yield* highPass(tone, N, 56);
  return yield* pack(h, tone, N, S, CLOSE.slopeMax);
}

// turf from above: R greenness (0 straw .. 1 green), G clump density, B tone, A height
export function* bakeTurf(N = CLOSE.N, S = CLOSE.tile.turf) {
  const R = rngOf(733), px = N / S, m = N - 1, h = new Float32Array(N * N), tone = new Float32Array(N * N).fill(-0.6), grn = new Float32Array(N * N).fill(0.35);
  const clump = new Float32Array(N * N); yield* addNoise(clump, N, 8, 0.5, R); yield* addNoise(clump, N, 16, 0.6, R); yield* addNoise(clump, N, 32, 0.4, R);
  const nB = 46000;
  for (let k = 0; k < nB; k++) {
    if (!(k & 1023)) yield;
    let x = R() * N, y = R() * N; const c = clump[((y | 0) & m) * N + ((x | 0) & m)]; if (c < -0.45 && R() < 0.75) continue;
    const L = (0.022 + 0.05 * R()) * px, a = R() * 6.2832, bend = (R() - 0.5) * 0.05, lvl = k / nB, w = (0.0016 + 0.0016 * R()) * px, g = R() < 0.42 ? 0.7 + 0.3 * R() : 0.32 * R(), t0 = -0.5 + 1.15 * lvl + 0.25 * c + 0.4 * (R() - 0.5); let an = a;
    for (let s = 0; s < L; s += 0.8) { const f = s / L, ww = w * (1 - f * 0.8), z = lvl + 0.35 * f; x += Math.cos(an) * 0.8; y += Math.sin(an) * 0.8; an += bend; const b = Math.ceil(ww / 2);
      for (let q = -b; q <= b; q++) { if (Math.abs(q) > ww / 2 + 0.35) continue; const X = (x - Math.sin(an) * q) | 0, Y = (y + Math.cos(an) * q) | 0, i = (Y & m) * N + (X & m); if (z >= h[i]) { h[i] = z; tone[i] = t0 + 0.35 * f - 0.18; grn[i] = g; } } }
  }
  const lo = new Float32Array(tone); yield* highPass(lo, N, 90); const out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { out[i * 4] = clamp255(255 * grn[i]); out[i * 4 + 1] = clamp255(127.5 + 90 * clump[i]); out[i * 4 + 2] = clamp255(127.5 + 127.5 * lo[i]); out[i * 4 + 3] = clamp255(200 * h[i]); }
  return out;
}

// tyre rubber: every landing leaves two (narrow-body) or more parallel streaks where the wheels spin up, and thinner ones as they
// brake. Channel k = runway end k. Column = metres past the displaced threshold (2 m each), row = metres across (3 cm each).
// Tracks (main-gear track and tyre pairs) of the types that fly here, from the makers' airport-planning manuals [rounded]; shares,
// spread and strength inf. [track m, tyre pair spacing m, tyre width m, axles, share]
const GEARS = [[7.59, 0.93, 0.41, 1, 0.62], [5.72, 0.86, 0.42, 1, 0.16], [10.68, 1.40, 0.46, 2, 0.13], [9.8, 1.5, 0.46, 2, 0.04], [10.97, 1.40, 0.48, 3, 0.05]];
export function* bakeRubber(ends, N = CLOSE.N, len = CLOSE.rubber.len, half = CLOSE.rubber.half) {
  const acc = new Float32Array(N * N * 4), kx = N / len, ky = N / (2 * half);
  for (let ch = 0; ch < Math.min(4, ends.length); ch++) { const e = ends[ch]; if (!e) continue; const R = rngOf(90 + ch * 17), n = CLOSE.landings[e.id] ?? 200;
    for (let i = 0; i < n; i++) {
      if (!(i & 31)) yield; let u = R(), G = GEARS[0]; for (const g of GEARS) { if (u < g[4]) { G = g; break; } u -= g[4]; }
      const off = gauss(R) * 1.15, s0 = Math.max(120, (CLOSE.touch[e.id] || 520) + gauss(R) * 165 + (R() < 0.25 ? 200 * R() : 0)), roll = R();
      for (const side of [-1, 1]) for (const tw of [-1, 1]) {
        const y = off + side * G[0] / 2 + tw * G[1] / 2, wpx = G[2] * ky, y0 = (y + half) * ky - wpx / 2, ds = gauss(R) * 9, L1 = 34 + 95 * R() * R() + 14 * G[3], k1 = (0.10 + 0.16 * R()) * (0.8 + 0.2 * G[3]);
        const put = (sa, sb, k, fadeIn) => { const x0 = Math.max(0, (sa * kx) | 0), x1 = Math.min(N - 1, (sb * kx) | 0), drift = (R() - 0.5) * 0.0025 * ky / kx; for (let x = x0; x <= x1; x++) { const f = (x - x0) / Math.max(1, x1 - x0), a = k * Math.min(1, f * fadeIn + 0.15) * (1 - f) * (1 + 0.6 * f); const yb = y0 + (x - x0) * drift, r0 = Math.max(0, Math.ceil(yb)), r1 = Math.min(N - 1, Math.floor(yb + wpx)); for (let r = r0; r <= r1; r++) acc[(r * N + x) * 4 + ch] += a; } };
        put(s0 + ds, s0 + ds + L1, k1, 12);                                                    // spin-up
        if (roll < 0.6) put(s0 + ds + L1 * 0.7, s0 + ds + 260 + 620 * R(), 0.012 + 0.014 * R(), 3);   // braking
      }
    } }
  yield; const out = new Uint8Array(N * N * 4); for (let i = 0; i < acc.length; i++) out[i] = clamp255(255 * (1 - Math.exp(-0.46 * acc[i])));
  return out;
}

/** The texture array of the close-range ground, baked in slices so that no frame waits for it. ends = [{id}, ...] in channel order.
 *  step(ms) works for about that long and returns true once all layers are up; finish() does all that is left. Before that the
 *  array is all zero and the shader does not look at it (uGdK x and y are 0). */
export class CloseTexture {
  constructor(ends, aniso, onReady) {
    const N = CLOSE.N, T = gl.TEXTURE_2D_ARRAY; this.tex = gl.createTexture(); this.ms = 0; this.done = false; this.onReady = onReady; gl.bindTexture(T, this.tex); gl.texStorage3D(T, Math.log2(N) + 1, gl.RGBA8, N, N, 4);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(T, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    const put = (i, d) => { gl.bindTexture(T, this.tex); gl.texSubImage3D(T, 0, 0, 0, i, N, N, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); };
    this.gen = (function* () { let i = 0; for (const b of [bakeAsphalt(), bakeConcrete(), bakeTurf(), bakeRubber(ends)]) { const d = yield* b; yield; put(i++, d); yield; } gl.bindTexture(T, this.tex); gl.generateMipmap(T); }).call(this);
  }
  step(ms) { if (this.done) return true; const t0 = performance.now(); do { if (this.gen.next().done) { this.done = true; this.gen = null; break; } } while (performance.now() - t0 < ms); this.ms += performance.now() - t0; if (this.done && this.onReady) this.onReady(); return this.done; }
  finish() { return this.step(1e9); }
}

// ---------------------------------------------------------------------------------------------- grass blades (geometry)
// The renderer calls draw() with the program, uCamPos and the matrices already set. Cells of each ring that are in view and not
// wholly paved are collected per frame; nothing is drawn when the camera is higher than CLOSE.blades.maxUp above the ground.
class BladeMesh {
  constructor(R, groundY, pavedAt, tex, blades) {
    this.R = R; this.gy = groundY; this.pavedAt = pavedAt; this.on = true; this.tex = tex; this.blades = blades; this.stats = { cells: 0, blades: 0 };
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1); gl.bindVertexArray(null);
    this.cells = new Float32Array(2 * 4096);
  }
  draw() {
    // (the item is drawn every frame, so the textures are baked from here: 5 ms a frame, or a tenth of a slow frame; at once for the film recorder, whose pictures must not depend on time)
    if (!this.tex.done) { const n = performance.now(), dt = n - (this.last || n); this.last = n; this.tex.step(typeof window !== 'undefined' && window.SHA_FILM && window.SHA_FILM.on ? 1e9 : Math.max(5, Math.min(100, 0.1 * dt))); }
    const R = this.R, C = R.curCam; if (!this.on || !this.blades || !this.tex.done || !C) return; const up = C.pos[1] - this.gy, B = CLOSE.blades; if (up > B.maxUp || up < 0) return;
    const planes = R.frustumPlanes(C.vpNear), p = R.progs.grass.main, bb = [0, this.gy, 0, 0, this.gy + 0.15, 0]; let total = 0, cells = 0;
    p.set('uGbB', [0, 0, 0, 0]); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const g of B.rings) {
      if (up > g.r1) continue; const c = g.cell, x0 = Math.floor((C.pos[0] - g.r1) / c), x1 = Math.floor((C.pos[0] + g.r1) / c), z0 = Math.floor((C.pos[2] - g.r1) / c), z1 = Math.floor((C.pos[2] + g.r1) / c); let n = 0;
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const X = i * c, Z = j * c, dx = Math.max(X - C.pos[0], 0, C.pos[0] - X - c), dz = Math.max(Z - C.pos[2], 0, C.pos[2] - Z - c), d2 = dx * dx + dz * dz + up * up; if (d2 > g.r1 * g.r1) continue;
        const ex = Math.max(Math.abs(X - C.pos[0]), Math.abs(X + c - C.pos[0])), ez = Math.max(Math.abs(Z - C.pos[2]), Math.abs(Z + c - C.pos[2])); if (ex * ex + ez * ez + up * up < g.r0 * g.r0) continue;
        bb[0] = X - 0.2; bb[2] = Z - 0.2; bb[3] = X + c + 0.2; bb[5] = Z + c + 0.2; if (!R.boxVisible(planes, bb, C.pos)) continue;
        const P = this.pavedAt; if (P(X, Z) > 0.95 && P(X + c, Z) > 0.95 && P(X, Z + c) > 0.95 && P(X + c, Z + c) > 0.95 && P(X + c / 2, Z + c / 2) > 0.95) continue;
        if (n < 4096) { this.cells[n * 2] = X; this.cells[n * 2 + 1] = Z; n++; }
      }
      if (!n) continue; gl.bufferData(gl.ARRAY_BUFFER, this.cells.subarray(0, n * 2), gl.DYNAMIC_DRAW);
      p.set('uGbA', [c, g.w, g.h, g.v]); p.set('uGbB', [g.r0, g.r1, 2 * Math.tan(C.fov / 2) / R.H, up / B.maxUp]);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, g.n * g.v, n); total += g.n * n; cells += n;
    }
    gl.bindVertexArray(null); this.stats = { cells, blades: total };
  }
}

/** Everything the close range adds to the ground: uniforms (into `uniforms`, shared by all ground tiles), the grass item, the tile
 *  test. opts: {blades: false on the medium tier, aniso: samples along a slanted footprint (8 on ultra, else 4: a fifth of the cost)}. Only called on tiers with a fine airfield map (js/world/ground.js). */
export function buildClose(R, airport, uniforms, pavedAt, groundY, opts = {}) {
  const rw = (airport.runways || []).slice(0, 2), ends = []; const A = new Float32Array(8), B = new Float32Array(8);
  rw.forEach((r, i) => { const E = r.ends, f = r.aip_facts || {}, a = E[0].end.xz, b = E[1].end.xz, L = Math.hypot(b[0] - a[0], b[1] - a[1]); ends[2 * i] = { id: E[0].id }; ends[2 * i + 1] = { id: E[1].id };
    const d = (id) => ((f.ends || {})[id] || {}).thr_displaced_m || 0;
    A.set([a[0], a[1], (b[0] - a[0]) / L, (b[1] - a[1]) / L], i * 4); B.set([L, (f.width_m || 45) / 2, d(E[0].id), d(E[1].id)], i * 4); });
  const K = [0, 0, 1, 1], T = new CloseTexture(ends, opts.aniso || 4, () => { K[0] = K[1] = 1; });   // (no detail, no rubber before the textures are there)
  Object.assign(uniforms, { uGdTex: { tex: T.tex }, uGdRwA: A, uGdRwB: B, uGdNRw: rw.length, uGdK: K });
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const r of (airport.aerodrome && airport.aerodrome.rings) || []) for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const inAero = (bb) => bb[3] > x0 - 60 && bb[0] < x1 + 60 && bb[5] > z0 - 60 && bb[2] < z1 + 60 && bb[3] - bb[0] < 2000;
  const mesh = new BladeMesh(R, groundY, pavedAt, T, opts.blades !== false);
  const items = [{ mesh, prog: 'grass', uniforms, castShadow: false, nearOnly: true, noCull: true, grass: true, src: 'inf' }];
  return { items, inAero, mesh, textures: T, finish: () => T.finish() };
}
