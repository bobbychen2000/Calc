// SHA Live 3D surroundings: what stands where (new; no WebGL in here, runs in node: tools/terrain/test_surroundings.mjs).
//   inside the 23.5 km2 extent   the generic buildings and trees of data/sha_surroundings.json (tools/terrain/build_surroundings.py)
//   beyond it, to 10 km          a street grid with blocks (housing rows, towers, halls, offices, villages, schools, parks, woods, fields), made here by rule
//                                and seed; the only thing that steers it is the share of trees, open land, buildings and water of each 100 m cell (ESA WorldCover)
// Everything is generic [inf]: no street, building or tree out there exists. The same seed always gives the same city.
// Frame: x east, z south, metres. Angles: yaw turns the long side of a building from +x towards +z.
export const KIND = { slab: 0, hall: 1, low: 2, office: 3, tower: 4, round: 5, site: 6, block: 7 };   // (round, site, block: given out by vary() below)
export const ROOF = { metal: 0, blue: 1, red: 2, tile: 3, flat: 4 };
export const BF = 16;   // numbers per building: x, z, cos, sin | w, d, h, roof height | kind + 8 roof, tone, seed, hue | open side to the west, spare, spare, spare
export const FAR_PLAN = { step: [352, 318], turn: -0.14, seed: 20261110, reach: 9900, src: 'inf' };

export const rngOf = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const mix2 = (a, b, k = 0) => (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(k | 0, 83492791)) >>> 0;
const h01 = (a, b, k) => rngOf(mix2(a, b, k))();
const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const bytes = (b64) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i); return u; };
/** value noise 0..1, wavelength 1 */
export function noise2(x, y, k = 0) { const i = Math.floor(x), j = Math.floor(y), u = sm(0, 1, x - i), v = sm(0, 1, y - j); return (h01(i, j, k) * (1 - u) + h01(i + 1, j, k) * u) * (1 - v) + (h01(i, j + 1, k) * (1 - u) + h01(i + 1, j + 1, k) * u) * v; }

/** signed distance to a closed ring (outside positive) */
export function ringDistance(ring) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of ring) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  return (x, z, cap = 1e9) => {
    const bx = Math.max(x0 - x, x - x1, 0), bz = Math.max(z0 - z, z - z1, 0); if (bx * bx + bz * bz > cap * cap) return Math.hypot(bx, bz);
    let d2 = 1e18, inside = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[j], b = ring[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), ex = a[0] + dx * t - x, ez = a[1] + dz * t - z; d2 = Math.min(d2, ex * ex + ez * ez); if ((a[1] > z) !== (b[1] > z) && x < (dx * (z - a[1])) / dz + a[0]) inside = !inside; }
    return inside ? -Math.sqrt(d2) : Math.sqrt(d2);
  };
}
/** the obstacle limitation surfaces of both runways as build_surroundings.py height_limit(): metres above the ground */
export function heightLimit(airport) {
  const E = []; for (const r of airport.runways) { const a = r.ends[0].end.xz, b = r.ends[1].end.xz, L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; E.push([a, [-u[0], -u[1]], L], [b, u, L]); }
  return (x, z) => { let lim = 145, inner = 1e9; for (const [p, u, L] of E) { const qx = x - p[0], qz = z - p[1], s = qx * u[0] + qz * u[1], t = Math.abs(-qx * u[1] + qz * u[0]), f = s - 60;
      if (f > 0) lim = Math.min(lim, (f < 3000 ? 0.02 * f : 60 + 0.025 * (f - 3000)) + Math.max(t - 150 - 0.15 * f, 0) / 7); else if (s > -L - 60) lim = Math.min(lim, Math.max(t - 150, 0) / 7);
      inner = Math.min(inner, Math.hypot(Math.max(s, -L - s, 0), t)); }
    return Math.min(lim, inner < 4000 ? 45 : 45 + 0.05 * (inner - 4000)); };
}

// ---------------------------------------------------------------------------------------------- inside the extent: the stored objects
/** {b: Float32Array (BF each), n, trees: {n, cell, nx, nz, rect, start (first tree of a cell), x, z, h, wood}} */
export function decodeNear(D) {
  const u = bytes(D.buildings), R = D.rect, n = u.length / 10, b = new Float32Array(n * BF);
  for (let i = 0; i < n; i++) {
    const o = i * 10, x = R[0] + (u[o] | u[o + 1] << 8) / 10, z = R[1] + (u[o + 2] | u[o + 3] << 8) / 9; let yaw = u[o + 4] / 256 * Math.PI; if (yaw > Math.PI * 0.75) yaw -= Math.PI; const kind = u[o + 8] & 7, roof = u[o + 8] >> 3;
    const ci = Math.floor(x / 260), cj = Math.floor(z / 230), hue = kind === 0 || kind === 4 ? h01(ci, cj, 5) : h01(i, 3, 5);   // (an estate has one colour)
    putB(b, i, x, z, yaw, u[o + 5] / 2, u[o + 6] / 2, u[o + 7] / 4, roofHeight(kind, roof, u[o + 6] / 2), kind, roof, u[o + 9] / 180, h01(i, 7, 9), hue);
  }
  const T = D.trees, C = bytes(T.counts), q = bytes(T.data), N = T.n, start = new Uint32Array(T.nx * T.nz + 1); let k = 0, s = 0; for (let i = 0; i < C.length; i++) { if (C[i] === 0) { for (let r = C[++i]; r > 0; r--) start[k++] = s; } else { start[k++] = s; s += C[i]; } } while (k <= T.nx * T.nz) start[k++] = s;
  const x = new Float32Array(N), z = new Float32Array(N), h = new Float32Array(N), wood = new Uint8Array(N);
  for (let c = 0; c < T.nx * T.nz; c++) for (let i = start[c]; i < start[c + 1]; i++) { x[i] = R[0] + (c % T.nx + (q[i] + 0.5) / 256) * T.cell; z[i] = R[1] + (Math.floor(c / T.nx) + (q[N + i] + 0.5) / 256) * T.cell; h[i] = 3 + (q[2 * N + i] & 63) / 5.6; wood[i] = q[2 * N + i] >> 6; }
  return { b, n, trees: { n: N, cell: T.cell, nx: T.nx, nz: T.nz, rect: R, start, x, z, h, wood } };
}
const roofHeight = (kind, roof, d) => (kind === KIND.hall ? 0.09 * d : roof === ROOF.red || roof === ROOF.tile ? 0.24 * d + 0.4 : 0);
function putB(b, i, x, z, yaw, w, d, h, rh, kind, roof, tone, seed, hue, open = 0) { b.set([x, z, Math.cos(yaw), Math.sin(yaw), w, d, h, rh, kind + 8 * roof, tone, seed, hue, open, 0, 0, 0], i * BF); }

/** Lines to a low sun that generic houses and trees stay below: from a camera (x, z, y above the ground) towards azimuth az, `half` degrees to either side, tops under `up` degrees; `to`: [x, z] where a camera
 *  that moves in a straight line ends (everything between the two lines). The film's shot b07 (the sun in the gap under the belly, 1.5 degrees up) looks along the first one (its y is generous, and enough), the end of c12 and the
 *  slow lift-off of c13 (the sun, 0.96 degrees up, between the wheels) along the second: node tools/film/sight.mjs --sun. Nothing the map outlines is touched [inf] */
export const SUN_LINES = [{ x: -460.7, z: 710.8, y: 3.1, az: 249.04, half: 1.4, up: 0.8 }, { x: -238.7, z: -496.5, y: 0.4, az: 249.43, half: 0.5, up: 0.62, to: [-389.7, -914.5], trees: true }];
export function clearSun(b, n, lines = SUN_LINES, trees = null) {
  const G = Math.PI / 180; let k = 0; for (const L of lines) { const ux = Math.sin(L.az * G), uz = -Math.cos(L.az * G), t = Math.tan(L.up * G), T = L.to ? [L.to[0] - L.x, L.to[1] - L.z] : [0, 0], ve = T[0] * uz - T[1] * ux, re = T[0] * ux + T[1] * uz;
    // how high something at x, z may be (R: half its width), null: it is not on the line
    const under = (x, z, R) => { const dx = x - L.x, dz = z - L.z, v = dx * uz - dz * ux, s = ve ? Math.min(1, Math.max(0, v / ve)) : 0, r = dx * ux + dz * uz - s * re; return r < 100 || Math.abs(v - s * ve) - R > r * Math.tan(L.half * G) ? null : L.y + (r - R) * t; };
    for (let i = 0; i < n; i++) { const o = i * BF, m = under(b[o], b[o + 1], Math.hypot(b[o + 4], b[o + 5]) / 2); if (m === null) continue; const top = Math.max(5.5, m); const h = Math.max(3.2, top - b[o + 7]); if (b[o + 6] > h + 0.01) { b[o + 6] = h; k++; } }
    if (trees && L.trees) for (let i = 0; i < trees.n; i++) { const m = under(trees.x[i], trees.z[i], 2); if (m !== null && trees.h[i] > Math.max(3, m) + 0.01) { trees.h[i] = Math.max(3, m); k++; } } }
  return k;
}

/** What makes a town less even: a few offices become round or a tower on a wide block, a few houses are still being built (the bare frame in its nets, with a crane where the obstacle
 *  surfaces leave room above it), a few small halls are round ones with a dome [inf: about one building in 25 of those that can]. Footprints and heights stay. Changes b in place -> counts */
export const VARY = { round: 0.17, block: 0.26, site: [0.022, 0.007], dome: 0.03, crane: [13, 21], jib: 48 };
export function vary(b, n, lim, seed = 0) {
  const c = { round: 0, block: 0, site: 0, crane: 0, dome: 0 }; for (let i = 0; i < n; i++) { const o = i * BF, k = b[o + 8] % 8, x = b[o], z = b[o + 1], w = b[o + 4], d = b[o + 5], h = b[o + 6], q = h01(Math.round(x * 10), Math.round(z * 10), 401 + seed), r = b[o + 8] - k; if (k > 4) { if (k === KIND.site) { c.site++; c.crane += b[o + 7] > 0 ? 1 : 0; } continue; }
    if (k === KIND.office && q < VARY.round && w < 1.9 * d && h > 14) { const m = Math.min(w, 1.15 * d); b[o + 4] = b[o + 5] = m; b[o + 7] = 0; b[o + 8] = KIND.round + 8 * ROOF.flat; c.round++; }
    else if (k === KIND.office && q > 1 - VARY.block && w > 28 && h > 22) { b[o + 7] = 0; b[o + 8] = KIND.block + 8 * ROOF.flat; c.block++; }
    else if ((k === KIND.slab || k === KIND.tower || k === KIND.office) && h > 16 && q > 0.5 && q < 0.5 + VARY.site[seed ? 1 : 0]) { b[o + 7] = craneOver(b, o, lim, q * 997); b[o + 8] = KIND.site + 8 * ROOF.flat; c.site++; c.crane += b[o + 7] > 0 ? 1 : 0; }
    else if (k === KIND.hall && w < 46 && w < 1.8 * d && q < VARY.dome * 4) { b[o + 4] = b[o + 5] = Math.min(w, 1.1 * d); b[o + 7] = Math.max(0, Math.min(0.16 * b[o + 4], lim(x, z) - h - 2)); b[o + 8] = KIND.round + r; c.dome++; } }
  return c;
}
/** how far the jib of a crane may stand over the roof of building o (0: no room for one) */
function craneOver(b, o, lim, u) { const x = b[o], z = b[o + 1], J = VARY.jib; let m = lim(x, z); for (let k = 0; k < 8; k++) m = Math.min(m, lim(x + J * Math.cos(k * 0.785), z + J * Math.sin(k * 0.785))); const over = Math.min(VARY.crane[0] + (VARY.crane[1] - VARY.crane[0]) * (u % 1), m - b[o + 6] - 9); return over < 8 ? 0 : over; }

// ---------------------------------------------------------------------------------------------- beyond the extent
/** shares of the 100 m cells: at(x, z) -> [trees, open land, built-up, water] 0..1 */
export function fractions(F) {
  const u = bytes(F.data), { rect, res_m: res, w, h } = F, g = (i, j, k) => { const o = (Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))) * 2, v = u[o + (k >> 1)]; return (k & 1 ? v & 15 : v >> 4) / 15; };
  return (x, z) => { const X = (x - rect[0]) / res - 0.5, Z = (z - rect[1]) / res - 0.5, i = Math.floor(X), j = Math.floor(Z), p = X - i, q = Z - j; return [0, 1, 2, 3].map(k => (g(i, j, k) * (1 - p) + g(i + 1, j, k) * p) * (1 - q) + (g(i, j + 1, k) * (1 - p) + g(i + 1, j + 1, k) * p) * q); };
}
const inQuad = (Q, x, z, m = 0) => { for (const e of Q) if ((x - e[0]) * e[2] + (z - e[1]) * e[3] < m) return false; return true; };
/** the four sides of a block as half planes (point, inward normal), moved in by `inset[k]` */
function sides(P, inset) { let cx = 0, cz = 0; for (const p of P) { cx += p[0] / 4; cz += p[1] / 4; } return P.map((p, k) => { const q = P[(k + 1) % 4], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1; let nx = -dz / l, nz = dx / l; if ((cx - p[0]) * nx + (cz - p[1]) * nz < 0) { nx = -nx; nz = -nz; } return [p[0] + nx * inset[k], p[1] + nz * inset[k], nx, nz]; }); }

/**
 * The far city. airport: runways (height limits), extent.ring; F: data .far; opts: {reach (m), keep(x, z) false = nothing here}.
 * -> {blocks: [{i, j, P (corners), S (inner sides), kind, f, b0, b1, bb, seed, ...}], b (buildings, BF each), n, roads: [{pts, w, cls}], canals: [{pts, w}]}
 * cls: 0 expressway, 1 main road, 2 street, 3 lane through fields.
 */
export function farCity(airport, F, opts) { const g = farCitySlices(airport, F, opts); let r; while (!(r = g.next()).done); return r.value; }
/** the same, yielding every few milliseconds */
export function* farCitySlices(airport, F, opts = {}) {
  const P0 = FAR_PLAN, reach = Math.min(opts.reach || P0.reach, P0.reach), at = fractions(F), lim = heightLimit(airport), out = ringDistance(airport.extent.ring), c0 = Math.cos(P0.turn), s0 = Math.sin(P0.turn), [SX, SZ] = P0.step, N = Math.ceil(reach * 1.25 / Math.min(SX, SZ));
  const cx0 = F.rect[0] + F.w * F.res_m / 2, cz0 = F.rect[1] + F.h * F.res_m / 2, memo = new Map();
  // the corners of the grid: a turned lattice, bent by slow noise and shaken a little
  const node = (i, j) => { const k = i * 4096 + j; let p = memo.get(k); if (!p) { const x = i * SX, z = j * SZ, X = x * c0 - z * s0, Z = x * s0 + z * c0; const w = (k) => 1500 * (noise2(X / 8200 + k, Z / 8200, 1) - 0.5) + 640 * (noise2(X / 2900 + 9 * k, Z / 2900, 3) - 0.5) + 84 * (h01(i, j, 2 + k) - 0.5); p = [X + w(0), Z + w(2)]; memo.set(k, p); } return p; };
  const cls = (n, k) => { const m = ((n % 12) + 12) % 12; return m === 5 ? 0 : m % 3 === 2 ? 1 : 2; }, WID = [33, 24, 12, 5];      // which lines of the grid are main roads
  const canal = (n) => ((n % 8) + 8) % 8 === 4;                                             // every eighth line has a canal beside it
  const blocks = [], roads = [], canals = [], B = []; let nb = 0;
  const push = (x, z, yaw, w, d, h, kind, roof, tone, seed, hue) => { const i = nb++; if (B.length <= i >> 12) B.push(new Float32Array(4096 * BF)); putB(B[i >> 12], i & 4095, x, z, yaw, w, d, h, roofHeight(kind, roof, d), kind, roof, tone, seed, hue); };
  const use = new Map(), rural = (i, j) => { const u = use.get(i * 4096 + j); return u ? u.f[2] < 0.3 : true; };
  for (let j = -N; j < N; j++) { yield; for (let i = -N; i < N; i++) {
    const P = [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)], cx = (P[0][0] + P[1][0] + P[2][0] + P[3][0]) / 4, cz = (P[0][1] + P[1][1] + P[2][1] + P[3][1]) / 4; if (Math.abs(cx - cx0) > reach || Math.abs(cz - cz0) > reach) continue;
    const d = out(cx, cz, 400); if (d < -200) continue; const f = [0, 0, 0, 0]; for (const [u, v] of [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]]) { const q = at(P[0][0] * (1 - u) * (1 - v) + P[1][0] * u * (1 - v) + P[2][0] * u * v + P[3][0] * (1 - u) * v, P[0][1] * (1 - u) * (1 - v) + P[1][1] * u * (1 - v) + P[2][1] * u * v + P[3][1] * (1 - u) * v); for (let k = 0; k < 4; k++) f[k] += q[k] / 5; }
    use.set(i * 4096 + j, { i, j, P, cx, cz, d, f, seed: mix2(i, j, 77) });
  } }
  // roads between the blocks: a line of the grid from corner to corner
  const edge = (i, j, di, dj, line, A, Bq) => {
    let c = cls(line, 0); const ra = rural(...A), rb = rural(...Bq); if (c === 2 && ra && rb) { if (h01(i * 2 + di, j, 11) < 0.45) return; c = 3; } else if (c === 2 && h01(i * 2 + di, j, 13) < 0.24) c = 3;
    const a = node(i, j), b = node(i + di, j + dj), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (Math.abs(m[0] - cx0) > reach || Math.abs(m[1] - cz0) > reach) return; const K = 6, pts = []; for (let k = 0; k <= K; k++) { const t = k / K; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    // (only the part beyond the extent)
    let run = []; for (const p of pts) { if (out(p[0], p[1], 60) > 4) run.push(p); else { if (run.length > 1) roads.push({ pts: run, w: WID[c], cls: c }); run = []; } } if (run.length > 1) roads.push({ pts: run, w: WID[c], cls: c });
    if (canal(line) && run.length > 1) { const n = [-(b[1] - a[1]), b[0] - a[0]], l = Math.hypot(...n), o = WID[c] / 2 + 15; canals.push({ pts: run.map(p => [p[0] + n[0] / l * o, p[1] + n[1] / l * o]), w: 13 + 6 * h01(line, di, 12) }); }
  };
  let ny = 0; for (const u of use.values()) { if (!(++ny & 127)) yield; edge(u.i, u.j, 1, 0, u.j, [u.i, u.j], [u.i, u.j - 1]); edge(u.i, u.j, 0, 1, u.i + 1000, [u.i, u.j], [u.i - 1, u.j]); }
  // what stands on the blocks
  for (const u of use.values()) {
    if (!(++ny & 63)) yield; const { i, j, P, f, cx, cz } = u, R = rngOf(u.seed), side = [[j, 0], [i + 1001, 1], [j + 1, 0], [i + 1000, 1]].map(([n, k]) => { const c = cls(n, k); return WID[c] / 2 + (c < 2 ? 9 : 5) + (canal(n) && (k === 0 ? n === j : n === i + 1000) ? 26 : 0); });
    const S = sides(P, side), ux = P[1][0] - P[0][0] + P[2][0] - P[3][0], uz = P[1][1] - P[0][1] + P[2][1] - P[3][1], L = Math.hypot(ux, uz), ex = ux / L, ez = uz / L, yaw0 = Math.atan2(ez, ex);
    const near = u.d < 330, free = (x, z, r) => inQuad(S, x, z, 0) && (!near || out(x, z, 60) > r), w0 = L / 2, d0 = (Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1]) + Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1])) / 2;
    const b0 = nb, east = sm(2500, 9000, cx), zone = noise2(cx / 1500, cz / 1500, 21), tall = noise2(cx / 2100, cz / 2100, 22), H = Math.max(6, lim(cx, cz) - 4), W = {}; let kind;
    if (f[3] > 0.5) kind = 'water'; else if (f[2] < 0.2) kind = f[0] > f[1] * 1.1 ? 'wood' : 'field';
    else { const w = { rows: 0.36, high: 0.20 + 0.35 * east * tall, halls: zone > 0.58 ? 0.75 : 0.05, office: 0.05 + 0.12 * east + (tall > 0.62 ? 0.12 : 0), village: 0.05 * (1 - east) + (f[2] < 0.5 ? 0.12 : 0), school: 0.05, park: 0.04 + 0.35 * f[0], site: 0.025 }; let s = 0; for (const k in w) s += w[k]; let q = R() * s; for (const k in w) { q -= w[k]; if (q <= 0) { kind = k; break; } } kind = kind || 'rows'; }
    const hue = R(), fill = Math.min(1, 0.35 + f[2] * 0.85), T = (a, b) => [cx + ex * a - ez * b, cz + ez * a + ex * b];     // block axes: a along the street, b across (towards the south)
    const rim = sm(0, 1700, reach - Math.max(Math.abs(cx - cx0), Math.abs(cz - cz0))), put = (a, b, w, d, h, k, roof, tone, turn = 0) => { if (rim < 1 && R() > rim) return false; const [x, z] = T(a, b), hw = w / 2 + 1, hd = d / 2 + 1; for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [px, pz] = T(a + s * hw, b + t * hd); if (!free(px, pz, 6)) return false; } push(x, z, yaw0 + turn, w, d, Math.min(h, lim(x, z) - 2), k, roof, tone, R(), hue); return true; };
    const rows = (n, w, d, gap, sp, k, roof, tone, keep = 1) => { const h = n * 2.9 + 0.8, m = Math.floor(d0 / (d + sp)) + 1, off = (R() - 0.5) * 8; for (let r = -m; r <= m; r++) { const sh = R() * 14; for (let a = -w0 - 20 + sh; a < w0; a += w + gap) if (R() < 0.965 && (keep >= 1 || noise2(a / 90 + i * 7, r * (d + sp) / 90 + j * 5, 31) < keep)) put(a, off + r * (d + sp), w, d, h, k, roof, tone * (0.96 + 0.08 * R())); } };
    if (kind === 'rows') { const n = R() < 0.72 ? 6 : 5, red = R(); rows(n, 40 + 26 * R(), 11.5 + 1.5 * R(), 7 + 5 * R(), 1.18 * n * 2.9 - 1, KIND.slab, red < 0.55 ? ROOF.red : red < 0.8 ? ROOF.tile : ROOF.flat, 0.85 + 0.3 * R(), fill); }
    else if (kind === 'high') { const top = Math.min(34, Math.floor(H / 2.95)), n = Math.max(7, Math.min(top, 11 + Math.floor((R() * 8 + 16 * tall * east)))), pt = R() < 0.4; W.n = n; rows(n, pt ? 26 + 6 * R() : 34 + 20 * R(), pt ? 20 : 14.5, pt ? 22 : 12, Math.min(62, 0.95 * n * 2.9), pt ? KIND.tower : KIND.slab, ROOF.flat, 0.85 + 0.3 * R(), fill); for (let a = -w0; a < w0; a += 34) if (R() < 0.6) put(a, d0 / 2 - side[2] - 8, 31, 11, 5.5 + 4 * (R() < 0.4), KIND.low, ROOF.flat, 0.9); }
    else if (kind === 'halls') { const w = 44 + 62 * R(), d = 24 + 34 * R(), g = 13 + 8 * R(), h = 8 + 5 * R(), blue = R() < 0.42; for (let b = -d0 / 2; b < d0 / 2; b += d + g) for (let a = -w0; a < w0; a += w + g) if (R() < fill) put(a + w / 2, b + d / 2, w * (0.8 + 0.2 * R()), d, h, KIND.hall, blue && R() < 0.8 ? ROOF.blue : ROOF.metal, 0.55 + 0.4 * R()); put(w0 * 0.6, d0 / 2 - side[2] - 14, 36, 15, 14, KIND.office, ROOF.flat, 1); }
    else if (kind === 'office') { const top = Math.min(32, Math.floor(H / 3.8)); for (let b = -d0 / 2 + 30; b < d0 / 2; b += 62) for (let a = -w0 + 30; a < w0; a += 66) if (R() < 0.8 * fill) { const n = Math.max(3, Math.min(top, 5 + Math.floor(R() * R() * 26 * (0.5 + tall)))), w = 28 + 24 * R(), d = 22 + 14 * R(); put(a + 8 * R(), b + 8 * R(), w, d, n * 3.8 + 1, KIND.office, ROOF.flat, 0.8 + 0.4 * R(), R() < 0.3 ? Math.PI / 2 : 0); } }
    else if (kind === 'village') { const g = 7 + 3 * R(); for (let b = -d0 / 2; b < d0 / 2; b += 12 + g + (R() < 0.3 ? 6 : 0)) for (let a = -w0; a < w0; a += 13 + 5 * R()) if (noise2(a / 80 + i * 3, b / 80 + j * 9, 33) < fill * 0.62) put(a, b, 9.5 + 3 * R(), 9 + 2.5 * R(), 6.2 + 3.1 * (R() < 0.45), KIND.low, R() < 0.5 ? ROOF.tile : R() < 0.5 ? ROOF.red : ROOF.flat, 0.75 + 0.5 * R(), (R() - 0.5) * 0.10); }
    else if (kind === 'school') { u.track = [T(-w0 * 0.30, 0), yaw0 + Math.PI / 2]; for (let k = 0; k < 5; k++) put(w0 * 0.34, -d0 * 0.32 + k * 34, 58, 13, 15.5, KIND.slab, ROOF.flat, 1.15); put(-w0 * 0.30, d0 * 0.36, 40, 26, 11, KIND.hall, ROOF.metal, 0.9); }
    else if (kind === 'field') { if (f[2] > 0.06) for (let k = 0; k < 14; k++) put((k - 7) * 14 + 3 * R(), d0 * 0.36 + 14 * (k & 1), 10.5, 9.5, 6.2 + 3 * (R() < 0.4), KIND.low, R() < 0.6 ? ROOF.tile : ROOF.red, 0.9); }
    else if (kind === 'site') { u.bare = 1; for (let k = 0; k < 3; k++) put((k - 1) * 40, -d0 * 0.3, 30, 6, 6, KIND.low, ROOF.blue, 0.9); const n = Math.max(3, Math.min(Math.floor(H / 3.1) - 3, 6 + Math.floor(14 * R()))); for (let k = 0; k < 4; k++) { const i = nb; if (put((k - 1.5) * 58, d0 * (0.02 + 0.2 * (k & 1)), 32 + 8 * R(), 17, 3.1 * (n - Math.floor(4 * R())), KIND.site, ROOF.flat, 1)) { const q = B[i >> 12], o = (i & 4095) * BF; q[o + 7] = k & 1 ? 0 : craneOver(q, o, lim, R() * 9); } } }
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    blocks.push({ ...u, S, kind, b0, b1: nb, bb: [x0, z0, x1, z1], ex, ez, w0, d0, near, side });
  }
  const b = new Float32Array(nb * BF); for (let k = 0; k < B.length; k++) b.set(k === B.length - 1 ? B[k].subarray(0, (nb - k * 4096) * BF) : B[k], k * 4096 * BF);
  return { blocks, b, n: nb, roads, canals, out, at };
}

/** share of a block's open ground under trees, by kind */
export const TREE_SHARE = { wood: 0.92, park: 0.55, field: 0.015, rows: 0.42, high: 0.44, halls: 0.06, office: 0.17, village: 0.20, school: 0.16, site: 0.01, water: 0.02 };
/** the trees of a far block, made when they are needed: Float32Array of x, z, height, wood (0..1) */
export function blockTrees(C, u, dense = 1) {
  const R = rngOf(u.seed ^ 0x5bd1e995), T = [], { P, S, f, kind } = u, ok = (x, z) => !u.near || C.out(x, z, 40) > 3, add = (x, z, h, w) => { if (ok(x, z)) T.push(x, z, h, w); };
  // rows along the streets
  if (kind !== 'water') for (let k = 0; k < 4; k++) { const p = P[k], q = P[(k + 1) % 4], l = Math.hypot(q[0] - p[0], q[1] - p[1]), s = S[k], town = kind !== 'field' && kind !== 'wood', step = (town ? 8.5 : 15) / dense, off = u.side[k] - 3; if (!town && R() < 0.35) continue; for (let a = 9 + step * R(); a < l - 9; a += step * (0.85 + 0.3 * R())) { if (R() < 0.10) continue; const t = a / l; add(p[0] + (q[0] - p[0]) * t + s[2] * (off + R() - 0.5), p[1] + (q[1] - p[1]) * t + s[3] * (off + R() - 0.5), 7 + 4 * R(), 0); } }
  // on the block
  const share = TREE_SHARE[kind] ?? 0.1, p = Math.min(0.95, share * (0.6 + 1.2 * f[0])) * dense, g = 8.4, H = [], b = C.b;
  for (let i = u.b0; i < u.b1; i++) H.push(i * BF);
  for (let z = u.bb[1]; z < u.bb[3]; z += g) for (let x = u.bb[0]; x < u.bb[2]; x += g) {
    if (R() > p) continue; const X = x + g * R(), Z = z + g * R(); if (!inQuad(S, X, Z, 1)) continue; if (kind === 'park' && noise2(X / 60, Z / 60, 41) < 0.42) continue; if (u.track && Math.abs((X - u.track[0][0])) < 58 && Math.abs(Z - u.track[0][1]) < 95) continue;
    let hit = false; for (const o of H) { const dx = X - b[o], dz = Z - b[o + 1]; if (Math.abs(dx * b[o + 2] + dz * b[o + 3]) < b[o + 4] / 2 + 2.4 && Math.abs(-dx * b[o + 3] + dz * b[o + 2]) < b[o + 5] / 2 + 2.4) { hit = true; break; } }
    if (!hit) add(X, Z, (kind === 'wood' ? 9 : 7) + 4.5 * R(), kind === 'wood' ? 1 : 0);
  }
  return new Float32Array(T);
}
