// Motorways (US-101, I-280, I-380, CA-1, CA-35, CA-92), their ramps and the bridges over / under them as geometry that follows the measured
// ground (data/terrain/roads.bin; built by tools/terrain/build_roads.py: OSM alignment and lanes, 3DEP ground, lidar deck heights).
//   buildRoads(file, terrain) -> { ribbons, structures, at(x, z), stats }
//     ribbons:    paved surfaces, [{ pos, nrm, uv, col, extra, idx, bbox }] with the lane layout per vertex for js/three/roads.js:
//                 uv = (offset right of the axis, distance along the way), col = (half width, lanes, left shoulder, right shoulder),
//                 extra = (left edge line hidden, right edge line hidden, bridge, 4 * two-way + 2 * concrete + street; 16 = gore strip)
//     structures: barriers, deck sides and soffits, columns ('obj' vertex layout of js/geom.js)
//     at:         height of the highest road surface over (x, z), -Infinity without one (floor of js/world/terrain.js floorAt)
// A surface lies at least CLEAR above the drawn terrain triangles. Of two surfaces at one level the senior class lies a few mm higher.
const CLEAR = 0.07, EDGE_UP = 0.3, RANK_DY = 0.012, CELL = 40;
const F_BRIDGE = 1, F_OBS = 2, F_LCOV = 4, F_RCOV = 8, F_LBAR = 16, F_RBAR = 32, F_STREET = 64, F_TOE = 128;   // F_TOE: the slope behind the open end of a street, all of it under the ground
const BAR_H = 0.91, BAR_W = 0.4;   // concrete barrier: 36 in (Caltrans type 60 median / 836 bridge rail class)
const CONC = [0.44, 0.43, 0.40, 1], SOFF = [0.36, 0.355, 0.335, 1], ROUGH = [0.92, 0, 0, 0], LEG_R = [0.9, 0, 0, 0], ASPH = [0.13, 0.13, 0.132, 1], PCC = [0.27, 0.262, 0.245, 1];

class Buf {   // growing vertex buffer of one chunk
  constructor(ribbon) { this.r = ribbon; this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.extra = []; this.idx = []; this.n = 0; }
  v(x, y, z, nx, ny, nz, c, e, u, w) { this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.col.push(c[0], c[1], c[2], c[3]); this.extra.push(e[0], e[1], e[2], e[3]); if (this.r) this.uv.push(u, w); return this.n++; }
  data() {
    const P = this.pos, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < b[k]) b[k] = P[i + k]; if (P[i + k] > b[k + 3]) b[k + 3] = P[i + k]; }
    const o = { pos: new Float32Array(P), nrm: new Float32Array(this.nrm), col: new Float32Array(this.col), extra: new Float32Array(this.extra), idx: this.n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), bbox: b }; o.uv = this.r ? new Float32Array(this.uv) : new Float32Array(this.n * 2); return o;   // (the object material reads uv on every mesh)
  }
}

export function buildRoads(file, terrain, opts = {}) {
  const S = file.S, N = S.x.data.length, W = S.ways.data, NW = S.ways.shape[0], C = S.ways.shape[1]; const legacy = !!opts.legacy;
  const x = new Float64Array(N), z = new Float64Array(N), y = new Float64Array(N); { let a = 0, b = 0, c = 0; for (let i = 0; i < N; i++) { x[i] = (a += S.x.data[i]) * 0.01; z[i] = (b += S.z.data[i]) * 0.01; y[i] = (c += S.y.data[i]) * 0.01; } }
  const tilt = S.tilt.data, sb = S.sb.data, tl = (i) => tilt[i] * 1e-4;
  // unit normals (to the right of the way), mitred at the bends; tangent = (nz, -nx)
  const nx = new Float32Array(N), nz = new Float32Array(N), along = new Float64Array(N);
  for (let w = 0; w < NW; w++) { const o = W[w * C], n = W[w * C + 1];
    for (let i = o; i < o + n; i++) { const a = Math.max(o, i - 1), b = Math.min(o + n - 1, i + 1); let tx = x[b] - x[a], tz = z[b] - z[a]; const l = Math.hypot(tx, tz) || 1; nx[i] = -tz / l; nz[i] = tx / l; if (i > o) along[i] = along[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); } }
  // heights: above the drawn ground
  let lifted = 0, lift1 = 0, liftMax = 0;
  for (let w = 0; w < NW; w++) { const o = W[w * C], n = W[w * C + 1], rk = W[w * C + 3];
    for (let i = o; i < o + n; i++) { y[i] -= RANK_DY * rk; const wl = sb[i * 4] / 10, wr = sb[i * 4 + 1] / 10; let up = 0;
      if (sb[i * 4 + 2] & F_TOE) { for (const u of [-wl, -wl * 0.5, 0, wr * 0.5, wr]) y[i] = Math.min(y[i], terrain.meshY(x[i] + nx[i] * u, z[i] + nz[i] * u) - 0.1 - tl(i) * u); continue; }   // never lifted, always under the ground
      // the middle half of the carriageway stays above the drawn ground; an edge that touches a cutting or an abutment slope lifts the whole
      // section by at most EDGE_UP (the toe of the slope then covers the shoulder)
      for (const u of [-wl - 0.2, -wl * 0.5, 0, wr * 0.5, wr + 0.2]) { let d = terrain.meshY(x[i] + nx[i] * u, z[i] + nz[i] * u) + CLEAR - RANK_DY * rk * 0.5 - (y[i] + tl(i) * u); if (u < -wl || u > wr) d = Math.min(d, EDGE_UP); if (d > up) up = d; }
      if (up > 0) { up = Math.min(up, sb[i * 4 + 2] & F_BRIDGE ? 1.5 : 4); y[i] += up; lifted++; if (up > 1) lift1++; if (up > liftMax) liftMax = up; } } }
  // merges and diverges: an edge line stops where it runs inside the lanes of another way at its level (hid), and between the right edge line of
  // one way and the left edge line of the next, from the point where they part, lies the painted gore (drawn as its own strip)
  const half = (w) => ((W[w * C + 2] * (W[w * C + 3] <= 1 || W[w * C + 3] === 4 || W[w * C + 3] === 5 ? 3.66 : 3.35)) + W[w * C + 4] / 10 + W[w * C + 5] / 10) / 2; const hid = new Uint8Array(N * 2), gores = [];
  { const seg = new Map(), Q = 40; const cells = (i, w) => { const a = Math.floor((x[i] + x[i - 1]) / 2 / Q) * 100000 + Math.floor((z[i] + z[i - 1]) / 2 / Q); const g = seg.get(a); if (g) g.push(i, w); else seg.set(a, [i, w]); };
    for (let w = 0; w < NW; w++) if (!(sb[W[w * C] * 4 + 2] & F_STREET)) for (let i = W[w * C] + 1; i < W[w * C] + W[w * C + 1]; i++) cells(i, w);
    const near = (px, py, pz, own, f) => { const a = Math.floor(px / Q), b = Math.floor(pz / Q); for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const g = seg.get((a + p) * 100000 + b + q); if (!g) continue;
      for (let k = 0; k < g.length; k += 2) { const j = g[k], w = g[k + 1], i = j - 1; if (w === own) continue; const dx = x[j] - x[i], dz = z[j] - z[i], l2 = dx * dx + dz * dz || 1, t = ((px - x[i]) * dx + (pz - z[i]) * dz) / l2; if (t < -0.01 || t > 1.01) continue; const l = Math.sqrt(l2), u = ((px - x[i]) * -dz + (pz - z[i]) * dx) / l; if (Math.abs(u) > 16) continue;
        if (Math.abs(y[i] * (1 - t) + y[j] * t + tl(i) * u - py) < 1.3) f(w, i, j, t, u, dx / l, dz / l); } } };
    for (let w = 0; w < NW; w++) { const o = W[w * C], n = W[w * C + 1], hw = half(w), ls = W[w * C + 4] / 10, rs = W[w * C + 5] / 10; if (sb[o * 4 + 2] & F_STREET) continue; let run = null;
      for (let i = o; i < o + n; i++) { let best = null;
        for (const [k, u] of [[0, ls - hw], [1, hw - rs]]) { const px = x[i] + nx[i] * u, pz = z[i] + nz[i] * u, py = y[i] + tl(i) * u;
          near(px, py, pz, w, (w2, a, b, t, u2, tx, tz) => { const h2 = half(w2), l2 = W[w2 * C + 4] / 10 - h2, r2 = h2 - W[w2 * C + 5] / 10; if (u2 > l2 + 0.45 && u2 < r2 - 0.45) hid[i * 2 + k] = 1;
            const g = l2 - u2; if (k === 1 && g > 0.15 && g < 7.5 && tx * nz[i] - tz * nx[i] > 0.9 && W[w * C + 6] && W[w2 * C + 6] && (!best || g < best.g)) { const X = x[a] + (x[b] - x[a]) * t + -tz * l2, Z = z[a] + (z[b] - z[a]) * t + tx * l2; best = { g, a: [px, py, pz], b: [X, y[a] * (1 - t) + y[b] * t + tl(a) * l2, Z], s: along[i], m: Math.max(W[w * C + 2], W[w2 * C + 2]) }; } }); }
        if (best && !hid[i * 2 + 1]) { (run || (run = [])).push(best); } else if (run) { gores.push(run); run = null; } }
      if (run) gores.push(run); } }
  // only gaps that open from (or close to) a point; at most 160 m of them
  const goreRuns = gores.map(r => { let m = 0; r.forEach((q, k) => { if (q.g < r[m].g) m = k; }); if (r.length < 3 || r[m].g > 1.6) return null; const s0 = r[m].s; return r.filter(q => Math.abs(q.s - s0) < 160 && q.g < 7); }).filter(r => r && r.length > 2 && Math.max(...r.map(q => q.g)) > 1.2);
  const R = new Map(), T = new Map(); const chunk = (M, i, rib) => { const k = Math.floor(x[i] / 3000) * 1000 + Math.floor(z[i] / 3000); let b = M.get(k); if (!b || b.n > 60000) { b = new Buf(rib); M.set(k, b); (M.all || (M.all = [])).push(b); } return b; };
  const grid = new Map(); let km = 0, kmB = 0;
  for (let w = 0; w < NW; w++) {
    const o = W[w * C], n = W[w * C + 1], lanes = W[w * C + 2], ls = W[w * C + 4] / 10, rs = W[w * C + 5] / 10, one = W[w * C + 6], conc = W[w * C + 8]; const w0 = Math.min(...[o, o + 1, o + (n >> 1)].map(i => Math.min(sb[i * 4], sb[i * 4 + 1]))) / 10;
    const hw = ((lanes * (W[w * C + 3] <= 1 || W[w * C + 3] === 4 || W[w * C + 3] === 5 ? 3.66 : 3.35)) + ls + rs) / 2; const col = [hw, lanes, ls, rs]; const rb = chunk(R, o + (n >> 1), true), st = chunk(T, o + (n >> 1), false);
    const P = (i, u, dy = 0) => [x[i] + nx[i] * u, y[i] + tl(i) * u + dy, z[i] + nz[i] * u];
    let prev = -1;
    for (let i = o; i < o + n; i++) {
      const f = sb[i * 4 + 2], wl = sb[i * 4] / 10, wr = sb[i * 4 + 1] / 10, br = f & F_BRIDGE ? 1 : 0; const l1 = Math.hypot(1, tl(i)), ny = 1 / l1, s = -tl(i) / l1; const e = [hid[i * 2], hid[i * 2 + 1], br, (one ? 0 : 4) + (conc || br ? 2 : 0) + (f & F_STREET ? 1 : 0)];
      const A = P(i, -wl), B = P(i, wr); const c0 = legacy ? (conc || br ? PCC : ASPH) : col, e0 = legacy ? ROUGH : e; const a0 = rb.v(...A, nx[i] * s, ny, nz[i] * s, c0, e0, -wl, along[i]); rb.v(...B, nx[i] * s, ny, nz[i] * s, c0, e0, wr, along[i]);
      if (!br) { const ya = Math.min(A[1] - 0.25, terrain.meshY(A[0] - nx[i] * 0.5, A[2] - nz[i] * 0.5) - 0.3), yb = Math.min(B[1] - 0.25, terrain.meshY(B[0] + nx[i] * 0.5, B[2] + nz[i] * 0.5) - 0.3);   // the pavement edge goes down into the ground
        rb.v(...A, -nx[i], 0, -nz[i], c0, e0, -wl - 0.35, along[i]); rb.v(A[0] - nx[i] * 0.4, ya, A[2] - nz[i] * 0.4, -nx[i], 0, -nz[i], c0, e0, -wl - 0.6, along[i]); rb.v(...B, nx[i], 0, nz[i], c0, e0, wr + 0.35, along[i]); rb.v(B[0] + nx[i] * 0.4, yb, B[2] + nz[i] * 0.4, nx[i], 0, nz[i], c0, e0, wr + 0.6, along[i]); }
      if (i > o) { const q = a0, p = prev; rb.idx.push(p, p + 1, q, p + 1, q + 1, q); const pf = sb[(i - 1) * 4 + 2] & F_BRIDGE; const L = Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); km += L; 
        if (!br && !pf) { rb.idx.push(p + 2, q + 2, p + 3, p + 3, q + 2, q + 3, p + 4, p + 5, q + 4, q + 4, p + 5, q + 5); }
        structure(st, i - 1, i, br && pf); if (br && pf) kmB += L;
        const cx = (x[i] + x[i - 1]) / 2, cz = (z[i] + z[i - 1]) / 2, r = Math.max(wl, wr) + L / 2; for (let a = Math.floor((cx - r) / CELL); a <= Math.floor((cx + r) / CELL); a++) for (let b = Math.floor((cz - r) / CELL); b <= Math.floor((cz + r) / CELL); b++) { const k = a * 100000 + b; const g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); } }
      prev = a0;
    }
    // barriers (both kinds), deck sides, soffit of the segment i -> j
    function structure(G, i, j, deck) {
      const quad = (a, b, c, d, n3, cl) => { const k = G.v(...a, ...n3, cl, ROUGH); G.v(...b, ...n3, cl, ROUGH); G.v(...c, ...n3, cl, ROUGH); G.v(...d, ...n3, cl, ROUGH);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; const s = (uy * vz - uz * vy) * n3[0] + (uz * vx - ux * vz) * n3[1] + (ux * vy - uy * vx) * n3[2]; if (s >= 0) G.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); else G.idx.push(k, k + 2, k + 1, k, k + 3, k + 2); };
      const ni = [nx[i], 0, nz[i]], di = sb[i * 4 + 3] / 10, dj = sb[j * 4 + 3] / 10;
      for (const sd of [-1, 1]) {
        const fb = sd < 0 ? F_LBAR : F_RBAR, fc = sd < 0 ? F_LCOV : F_RCOV; const fi = sb[i * 4 + 2], fj = sb[j * 4 + 2]; const wi = sd * sb[i * 4 + (sd < 0 ? 0 : 1)] / 10, wj = sd * sb[j * 4 + (sd < 0 ? 0 : 1)] / 10; const nn = [ni[0] * sd, 0, ni[2] * sd];
        const cov = (fi & fc) && (fj & fc), bar = (fi & fb) && (fj & fb);
        if (bar) { const h = cov ? BAR_H : BAR_H * 0.92, t = sd * (cov ? BAR_W / 2 : BAR_W); quad(P(i, wi - t), P(j, wj - t), P(j, wj - t * 0.7, h), P(i, wi - t * 0.7, h), [-nn[0], 0, -nn[2]], CONC); quad(P(i, wi - t * 0.7, h), P(j, wj - t * 0.7, h), P(j, wj, h), P(i, wi, h), [0, 1, 0], CONC); if (deck || !cov) quad(P(i, wi, h), P(j, wj, h), P(j, wj, deck ? -0.35 : 0), P(i, wi, deck ? -0.35 : 0), nn, CONC); }
        if (deck) { // overhang under the slab edge, then the girder / box side set back
          const inn = Math.min(1.1, Math.abs(wi) * 0.2) * sd; quad(P(i, wi, bar ? -0.35 : 0), P(j, wj, bar ? -0.35 : 0), P(j, wj - inn, -0.55), P(i, wi - inn, -0.55), [nn[0] * 0.3, -0.95, nn[2] * 0.3], SOFF); quad(P(i, wi - inn, -0.55), P(j, wj - inn, -0.55), P(j, wj - inn * 1.5, -dj), P(i, wi - inn * 1.5, -di), nn, SOFF); }
      }
      if (deck) { const a = -sb[i * 4] / 10, b = sb[i * 4 + 1] / 10, c = -sb[j * 4] / 10, d = sb[j * 4 + 1] / 10; quad(P(i, a + Math.min(1.65, -a * 0.3), -di), P(i, b - Math.min(1.65, b * 0.3), -di), P(j, d - Math.min(1.65, d * 0.3), -dj), P(j, c + Math.min(1.65, -c * 0.3), -dj), [0, -1, 0], SOFF);
        const first = i === o || !(sb[(i - 1) * 4 + 2] & F_BRIDGE), last = j === o + n - 1 || !(sb[(j + 1) * 4 + 2] & F_BRIDGE); // closed ends at the abutments
        if (first) quad(P(i, a), P(i, b), P(i, b, -di), P(i, a, -di), [-nz[i], 0, nx[i]], SOFF); if (last) quad(P(j, c), P(j, d), P(j, d, -dj), P(j, c, -dj), [nz[j], 0, -nx[j]], SOFF); }
    }
  }
  if (!legacy) for (const r of goreRuns) { const k = [r[0].a[0], r[0].a[2]]; const key = Math.floor(k[0] / 3000) * 1000 + Math.floor(k[1] / 3000); let b = R.get(key); if (!b || b.n > 60000) { b = new Buf(true); R.set(key, b); (R.all || (R.all = [])).push(b); }
    const hatched = r[0].m >= 3;   // inferred: NAIP shows chevrons at some exits of the main carriageways and none on the connectors looked at
    r.forEach((q, i) => { const c = [q.g / 2, hatched ? 2 : 1, 0, 0], e = [0, 0, 0, 16], v = b.v(q.a[0], q.a[1] + 0.03, q.a[2], 0, 1, 0, c, e, -q.g / 2, q.s); b.v(q.b[0], q.b[1] + 0.03, q.b[2], 0, 1, 0, c, e, q.g / 2, q.s); if (i) b.idx.push(v - 2, v - 1, v, v - 1, v + 1, v); }); }
  // columns: octagonal, from the soffit into the ground (or the bed)
  const Q = S.piers ? S.piers.data : []; let cols = 0; const cM = new Map();
  for (let i = 0; i < Q.length; i += 4) { const px = Q[i], pz = Q[i + 1], yt = Q[i + 2], r = Q[i + 3]; const yb = Math.min(terrain.meshY(px, pz), yt - 0.5) - 0.8; const k = Math.floor(px / 3000) * 1000 + Math.floor(pz / 3000); let G = cM.get(k); if (!G || G.n > 60000) { G = new Buf(false); cM.set(k, G); (cM.all || (cM.all = [])).push(G); }
    const M = r < 0.4 ? 4 : 8; const b = G.n; for (let a = 0; a <= M; a++) { const t = (a + 0.5) / M * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t); G.v(px + c * r, yt, pz + s * r, c, 0, s, SOFF, LEG_R); G.v(px + c * r, yb, pz + s * r, c, 0, s, SOFF, LEG_R); } for (let a = 0; a < M; a++) { const p = b + a * 2; G.idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); } cols++; }
  const at = (px, pz) => { const g = grid.get(Math.floor(px / CELL) * 100000 + Math.floor(pz / CELL)); let best = -Infinity; if (!g) return best;
    for (const j of g) { const i = j - 1, dx = x[j] - x[i], dz = z[j] - z[i], l2 = dx * dx + dz * dz || 1, t = ((px - x[i]) * dx + (pz - z[i]) * dz) / l2; if (t < -0.02 || t > 1.02) continue; const l = Math.sqrt(l2), u = ((px - x[i]) * -dz + (pz - z[i]) * dx) / l; const a = -(sb[i * 4] * (1 - t) + sb[j * 4] * t) / 10 - 0.3, b = (sb[i * 4 + 1] * (1 - t) + sb[j * 4 + 1] * t) / 10 + 0.3; if (u < a || u > b) continue;
      const h = (y[i] + tl(i) * u) * (1 - t) + (y[j] + tl(j) * u) * t; if (h > best) best = h; }
    return best; };
  const ribbons = (R.all || []).map(b => b.data()), structures = [...(T.all || []), ...(cM.all || [])].filter(b => b.n).map(b => b.data());
  return { ribbons, structures, at, stats: { stations: N, gores: goreRuns.length, km: +(km / 1000).toFixed(1), kmBridges: +(kmB / 1000).toFixed(1), columns: cols, lifted, lift1, liftMax: +liftMax.toFixed(2), vertices: ribbons.concat(structures).reduce((a, b) => a + b.pos.length / 3, 0), triangles: ribbons.concat(structures).reduce((a, b) => a + b.idx.length / 3, 0) }, raw: { hid, goreRuns, half, x, y, z, sb, tilt, ways: W, C } };
}

// scene items of the roads for buildLiveWorld / buildBaseWorld; three: js/three/renderer3.js draws the ribbons with the material of
// js/three/roads.js (prog 'road'), the WebGL2 renderer with the object program (no lane lines)
export function roadItems(terrain, Mesh, three) {
  if (!terrain.data || !terrain.data.roads) return [];
  const B = buildRoads(terrain.data.roads, terrain, { legacy: !three }); terrain.decks = { at: B.at }; terrain.roadStats = B.stats; terrain.roadRaw = B.raw; const I4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return [...B.ribbons.map(d => ({ mesh: new Mesh(d), prog: three ? 'road' : 'obj', model: I4, bbox: d.bbox, castShadow: false, polyOffset: [-1, -2], uniforms: { uEmissiveBoost: 1 }, road: 1 })), ...B.structures.map(d => ({ mesh: new Mesh(d), prog: 'obj', model: I4, bbox: d.bbox, castShadow: true, uniforms: { uEmissiveBoost: 1 }, road: 2 }))];
}
