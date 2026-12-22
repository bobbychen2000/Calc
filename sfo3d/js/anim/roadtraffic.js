// Vehicles on US-101, I-380, I-280, CA-92 with the San Mateo-Hayward Bridge and the airport's departures roads: where each of them is at a time.
// data/terrain/traffic.bin (tools/terrain/build_traffic.py) holds the lanes and a timetable that repeats every slots x head seconds; volumes from the
// Caltrans counts for a Sunday early afternoon, single vehicles inferred. A vehicle in slot m passes node p of a lane at m x head + T(p) + its
// own offset, so its place is a pure function of the time: nothing is stored from frame to frame, any time can be asked for in any order. No DOM, no
// three.js here (tools/terrain/test_traffic.mjs); js/three/roadtraffic.js draws the result.
//
// Heights come from the drawn road (js/world/terrain_roads.js raw: the same stations, lifted above the drawn ground at load) and for the airport's
// decks from the file (tops of data/buildings3d/roadways.glb).
export const STRIDE = 19;                       // per vehicle: x, y, z, metres since the last call | forward x, y, z, cross slope | length, width, height, near | r, g, b, type | room left, right, 1 on a road of roads.bin, 0 on the airport's own
const CHUNK = 180, GROW = 0.6, LANE_WOBBLE = 0.25;
// paint, linear (the shares of new-car colours in the United States: white, black, grey, silver, red, blue, others) [inferred, as on the garage roofs]
const PAINT = [[0.25, 0.70, 0.70, 0.69], [0.46, 0.022, 0.022, 0.024], [0.64, 0.13, 0.135, 0.14], [0.75, 0.40, 0.41, 0.42], [0.84, 0.30, 0.022, 0.02], [0.94, 0.02, 0.05, 0.17], [1.01, 0.24, 0.20, 0.13]];
const TRUCK = [[0.72, 0.66, 0.66, 0.64], [0.82, 0.50, 0.52, 0.54], [0.90, 0.36, 0.05, 0.03], [1.01, 0.05, 0.11, 0.26]];

/** file: parsed traffic.bin (js/world/terrain_data.js), raw: buildRoads(...).raw, groundY(x, z): the drawn ground, surface(x, z): the top road surface (buildRoads(...).at).
 *  null = the file does not fit the roads. */
export function buildTraffic(file, raw, groundY, surface = null) {
  if (!file || !raw) return null; const H = file.head, D = (k) => file.S[k].data, N0 = raw.x.length;
  if (H.stations !== N0 || Math.abs(raw.x[N0 - 1] * 100 - H.check[0]) > 1 || Math.abs(raw.z[N0 - 1] * 100 - H.check[1]) > 1) { console.warn('traffic: the timetable belongs to other roads, no vehicles (run tools/terrain/build_traffic.py)'); return null; }
  // stations: the roads' own and those of the airport
  const NA = D('apx').length, N = N0 + NA, sx = new Float64Array(N), sz = new Float64Array(N), sy = new Float64Array(N), nx = new Float32Array(N), nz = new Float32Array(N), sl = new Float32Array(N);
  sx.set(raw.x); sz.set(raw.z); sy.set(raw.y); for (let i = 0; i < N0; i++) sl[i] = raw.tilt[i] * 1e-4;
  { let a = 0, b = 0; const X = D('apx'), Z = D('apz'), Y = D('apy'), G = D('apg'); for (let i = 0; i < NA; i++) { sx[N0 + i] = (a += X[i]) * 0.01; sz[N0 + i] = (b += Z[i]) * 0.01; sy[N0 + i] = G[i] ? groundY(a * 0.01, b * 0.01) : Y[i] * 0.01; } }
  const normals = (o, n) => { for (let i = o; i < o + n; i++) { const a = Math.max(o, i - 1), b = Math.min(o + n - 1, i + 1), tx = sx[b] - sx[a], tz = sz[b] - sz[a], l = Math.hypot(tx, tz) || 1; nx[i] = -tz / l; nz[i] = tx / l; } };
  for (let w = 0; w < raw.ways.length; w += raw.C) normals(raw.ways[w], raw.ways[w + 1]); { let o = N0; for (const n of D('aps')) { normals(o, n); o += n; } }
  // lanes: nodes with place, direction and the time from the start of the lane
  const cn = D('cn'), NC = cn.length, M = D('st').length, T = new Float64Array(M), X = new Float32Array(M), Y = new Float32Array(M), Z = new Float32Array(M), fx = new Float32Array(M), fy = new Float32Array(M), fz = new Float32Array(M), tl = new Float32Array(M), wl = new Float32Array(M).fill(99), wr = new Float32Array(M).fill(99), own = new Uint8Array(M), c0 = new Int32Array(NC + 1), up = new Float32Array(M);
  { const st = D('st'), fr = D('fr'), u = D('u'), dt = D('dt'), t0 = D('t0'); let i = 0, s = 0;
    for (let c = 0; c < NC; c++) { let t = t0[c]; c0[c] = i; for (let k = 0; k < cn[c]; k++, i++) { s += st[i]; t += dt[i]; const f = fr[i] / 250, j = f > 0 ? s + 1 : s, q = u[i] / 200; T[i] = t / 1000;
        X[i] = (sx[s] + nx[s] * q) * (1 - f) + (sx[j] + nx[j] * q) * f; Z[i] = (sz[s] + nz[s] * q) * (1 - f) + (sz[j] + nz[j] * q) * f; Y[i] = (sy[s] + sl[s] * q) * (1 - f) + (sy[j] + sl[j] * q) * f; tl[i] = sl[s] * (1 - f) + sl[j] * f;
        if (surface && s < N0) { const h = surface(X[i], Z[i]) - Y[i]; if (h > 0 && h < 0.6) up[i] = h; } } }      // (where a ramp's strip lies over the road's edge)
    c0[NC] = i; const step = (a, b) => { const h = up[a] - 0.04 * Math.hypot(X[a] - X[b], Z[a] - Z[b]); if (h > up[b]) up[b] = h; };
    if (surface) for (let c = 0; c < NC; c++) { for (let k = c0[c] + 1; k < c0[c + 1]; k++) step(k - 1, k); for (let k = c0[c + 1] - 1; k > c0[c]; k--) step(k, k - 1); for (let k = c0[c]; k < c0[c + 1]; k++) Y[k] += up[k]; }
    for (let c = 0; c < NC; c++) for (let k = c0[c]; k < c0[c + 1]; k++) { let a = Math.max(c0[c], k - 1), b = Math.min(c0[c + 1] - 1, k + 1), l = 0; for (let g = 0; g < 8; g++) { l = Math.hypot(X[b] - X[a], Y[b] - Y[a], Z[b] - Z[a]); if (l > 9) break; a = Math.max(c0[c], a - 1); b = Math.min(c0[c + 1] - 1, b + 1); } l = l || 1; fx[k] = (X[b] - X[a]) / l; fy[k] = (Y[b] - Y[a]) / l; fz[k] = (Z[b] - Z[a]) / l; } }
  // room to the left and right of a lane on a deck: up to its barrier or edge (F_BRIDGE 1, covered 4 / 8, barrier 16 / 32 of js/world/terrain_roads.js); 99 = no limit
  { const st = D('st'), u = D('u'), dl = file.S.dl && D('dl'), dr = file.S.dr && D('dr'), sb = raw.sb; const edge = (s, k) => { const f = sb[s * 4 + 2], bar = f & (16 << k), cov = f & (4 << k); return !(f & 1) || (cov && !bar) ? 99 : sb[s * 4 + k] / 10 - (bar ? (cov ? 0.2 : 0.4) : 0); };
    for (let i = 0, s = 0, a = 0; i < M; i++) { s += st[i]; if (s >= N0) { if (dl && dr) { if (dl[a] < 255) wl[i] = dl[a] / 10; if (dr[a] < 255) wr[i] = dr[a] / 10; } a++; } else own[i] = 1; if (s < N0 && sb) { wl[i] = Math.max(0, edge(s, 0) + u[i] / 200); wr[i] = Math.max(0, edge(s, 1) - u[i] / 200); } } }
  // segments between two joints: which vehicle has which slot
  const cc = D('cc'), cuts = D('cuts'), sg0 = new Int32Array(NC + 1), SL = H.slots; { let s = 0; for (let c = 0; c < NC; c++) { sg0[c] = s; s += cc[c] - 1; } sg0[NC] = s; }
  const occ = new Uint16Array(sg0[NC] * SL), NV = D('vr').length, starts = new Uint8Array(NC), ends = new Uint8Array(NC);
  const rn = D('rn'), lc = D('lc'), la = D('la'), lb = D('lb'), lm = D('lm'), r0 = new Int32Array(rn.length + 1); for (let r = 0; r < rn.length; r++) r0[r + 1] = r0[r] + rn[r];
  for (let r = 0; r < rn.length; r++) { if (la[r0[r]] === 0) starts[lc[r0[r]]] = 1; ends[lc[r0[r + 1] - 1]] = 1; }
  const vs = D('vs'), vt = Uint8Array.from(D('vt')), vh = Uint8Array.from(D('vh')), off = new Float32Array(NV); { const vr = D('vr'), vo = D('vo'); let r = 0; for (let v = 0; v < NV; v++) { r = (r + vr[v]) & 65535; off[v] = (vo[v] - 127) / 127 * H.jitter; for (let l = r0[r]; l < r0[r + 1]; l++) { const m = (((vs[v] + lm[l]) % SL) + SL) % SL; for (let g = la[l]; g < lb[l]; g++) occ[(sg0[lc[l]] + g) * SL + m] = v + 1; } } }
  // pieces of at most CHUNK m with a sphere around them
  const C = []; { let q = 0; for (let c = 0; c < NC; c++) { for (let g = 0; g < cc[c] - 1; g++) { const a = c0[c] + cuts[q + g], b = c0[c] + cuts[q + g + 1]; let i = a, d = 0;
        for (let k = a + 1; k <= b; k++) { d += Math.hypot(X[k] - X[k - 1], Z[k] - Z[k - 1]); if (d < CHUNK && k < b) continue; const mx = (X[i] + X[k]) / 2, my = (Y[i] + Y[k]) / 2, mz = (Z[i] + Z[k]) / 2; let R = 0; for (let e = i; e <= k; e++) R = Math.max(R, Math.hypot(X[e] - mx, Y[e] - my, Z[e] - mz)); C.push([sg0[c] + g, c, i, k, mx, my, mz, R + 12]); i = k; d = 0; } }
      q += cc[c]; } }
  const NK = C.length, kI = new Int32Array(NK * 4), kS = new Float32Array(NK * 4); C.forEach((k, i) => { kI.set(k.slice(0, 4), i * 4); kS.set(k.slice(4), i * 4); });
  const paint = vt.reduce((A, t, v) => { const h = vh[v] / 256, P = t < 4 ? PAINT : TRUCK; const p = P.find(e => h < e[0]); A.set([p[1], p[2], p[3]], v * 3); return A; }, new Float32Array(NV * 3)), L = H.types.map(t => t.slice(1));
  return { head: H, vehicles: NV, lanes: NC, chunks: NK, T, X, Y, Z, fx, fy, fz, tl, wl, wr, own, c0, starts, ends, occ, off, vt, vh, paint, dims: L, kI, kS, SL, head_s: H.head, jit: H.jitter };
}

/**
 * Vehicles at time t (s) that the camera can see -> their number; out = Float32Array(cap x STRIDE), ids = optional Int32Array of vehicle numbers.
 * view: { pos, planes: [[nx, ny, nz, d], ...] (inside: n . p + d > 0) or null, px: pixels per radian, minPx: a vehicle shorter than this is left out (it shrinks away over the last 60 %) , nearPx: a metre larger than this = near }
 */
export function vehiclesAt(R, t, dt, view, out, ids = null) {
  const cap = out.length / STRIDE | 0, HD = R.head_s, SL = R.SL, J = R.jit, PER = HD * SL, { pos = [0, 0, 0], planes = null, px = 1e9, minPx = 1.2, nearPx = 1e9 } = view; t = ((t % PER) + PER) % PER; const { T, X, Y, Z, fx, fy, fz, tl, wl, wr, own, kI, kS } = R; let n = 0, seen = 0;
  const far = px * 22 / minPx; if (!(dt > 0 && dt < 0.5)) dt = 0;
  chunk: for (let k = 0, q = 0; q < R.chunks; q++, k += 4) {
    const cx = kS[k], cy = kS[k + 1], cz = kS[k + 2], r = kS[k + 3], dx = cx - pos[0], dy = cy - pos[1], dz = cz - pos[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d - r > far) continue;
    if (planes) for (const p of planes) if (p[0] * cx + p[1] * cy + p[2] * cz + p[3] < -r) continue chunk;
    const base = kI[k] * SL, c = kI[k + 1], a = kI[k + 2], b = kI[k + 3], Ta = T[a], Tb = T[b], first = R.starts[c] ? T[R.c0[c]] : -1e9, last = R.ends[c] ? T[R.c0[c + 1] - 1] : 1e9; seen++;
    // the same slot comes round again when the lane is longer than the period: m runs over all integers
    for (let m = Math.ceil((t - J - Tb) / HD), m1 = Math.floor((t + J - Ta) / HD); m <= m1; m++) {
      const v = R.occ[base + (((m % SL) + SL) % SL)] - 1; if (v < 0) continue; const s = t - m * HD - R.off[v]; if (s < Ta || s >= Tb) continue;
      let i = a, e = b; while (e - i > 1) { const g = (i + e) >> 1; if (T[g] <= s) i = g; else e = g; }
      const h = T[e] - T[i], f = h > 0 ? (s - T[i]) / h : 0, g = 1 - f; const ty = R.vt[v], D = R.dims[ty], hv = R.vh[v] / 255, side = (((v * 37) & 63) / 63 - 0.5) * 2 * LANE_WOBBLE * (ty < 4 ? 1 : 0.4);
      let Fx = fx[i] * g + fx[e] * f, Fy = fy[i] * g + fy[e] * f, Fz = fz[i] * g + fz[e] * f; const l = Math.hypot(Fx, Fy, Fz) || 1; Fx /= l; Fy /= l; Fz /= l; const lh = Math.hypot(Fx, Fz) || 1, slope = tl[i] * g + tl[e] * f;
      const x = X[i] * g + X[e] * f - Fz / lh * side, y = Y[i] * g + Y[e] * f + slope * side, z = Z[i] * g + Z[e] * f + Fx / lh * side;
      const w = Math.sqrt((x - pos[0]) ** 2 + (y - pos[1]) ** 2 + (z - pos[2]) ** 2), len = D[0] * px / Math.max(w, 1); let sc = (len / minPx - 1) / 0.6; if (sc <= 0) continue; sc = Math.min(1, sc, (s - first) / GROW, (last - s) / GROW); if (sc <= 0.02) continue;
      if (n >= cap) return n; const o = n * STRIDE, vary = 1 + (((v * 53) & 31) / 31 - 0.5) * (ty < 4 ? 0.09 : 0.04) * sc; const P = R.paint, near = px / Math.max(w, 1) > nearPx ? 1 : 0;
      out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = h > 0 ? Math.hypot(X[e] - X[i], Z[e] - Z[i]) / h * dt : 0; out[o + 4] = Fx; out[o + 5] = Fy; out[o + 6] = Fz; out[o + 7] = slope;
      out[o + 8] = D[0] * sc * vary; out[o + 9] = D[1] * sc; out[o + 10] = D[2] * sc * (2 - vary); out[o + 11] = near; out[o + 12] = P[v * 3]; out[o + 13] = P[v * 3 + 1]; out[o + 14] = P[v * 3 + 2]; out[o + 15] = ty + Math.min(0.99, hv) * 0.5; out[o + 16] = Math.min(wl[i], wl[e]) + side; out[o + 17] = Math.min(wr[i], wr[e]) - side; out[o + 18] = own[i] | own[e]; if (ids) ids[n] = v; n++;
    }
  }
  R.seen = seen; return n;
}

/** side planes of a camera: pos, dir, up (unit), fov (rad, vertical), aspect */
export function viewPlanes({ pos, dir: f, up: u, fov, aspect }) {
  const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]], tv = Math.tan(fov / 2), th = tv * aspect, P = [];
  const add = (a, s, k) => { const n = [0, 1, 2].map(i => f[i] * k + a[i] * s), l = Math.hypot(...n); for (let i = 0; i < 3; i++) n[i] /= l; P.push([...n, -(n[0] * pos[0] + n[1] * pos[1] + n[2] * pos[2])]); };
  add(r, 1, th); add(r, -1, th); add(u, 1, tv); add(u, -1, tv); P.push([...f, -(f[0] * pos[0] + f[1] * pos[1] + f[2] * pos[2])]); return P;
}
