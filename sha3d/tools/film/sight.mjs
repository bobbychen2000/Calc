// SHA Live 3D film recorder: what a shot sees, without a browser (a second or two a picture): the hero as it is posed (legs, wheels, flaps), the airport's buildings, the generic
// houses and trees round it, the other aircraft as simple solids, the runway edges, and the disc of the sun where it stands.
//   node tools/film/sight.mjs <list.json> --shots c13_liftoff@1.5,b07_sunwheels@* --out <dir> [--size 960x540] [--every 6]   pictures <shot>_<second>.png (@*: five through the shot)
//   node tools/film/sight.mjs <list.json> --sun [--shots b07_sunwheels,c13_liftoff] [--every 6]                             the sun through the shot: its place in the picture, how much of
//                                                                                                                         its disc is seen, and what stands in front of the rest
//   const V = await sights(list); V.sun(S, t) -> {seen, by: {hero, house, tree, building, aircraft}, at: [x, y] (-1..1), size (share of the height), el, az};  V.picture(S, t, w, h, file)
// Shapes only: no light, no ground colours, no bridge, no vehicle. The recorder's still is the last word.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { loadFacts, SHA3D } from './hero.mjs'; import { openFilm, axes, inFrame, project, sub, dot, norm, cross, len } from './cam.mjs'; import { solids } from './check.mjs'; import { args } from './record.mjs';
import { posed, posedRotor, detailed } from '../aircraft/pose.mjs'; import { writePng } from '../aircraft/raster.mjs'; import * as SP from '../../js/world/surroundings_plan.js';
const DEG = Math.PI / 180, SUN_R = 0.266 * DEG, NAMES = ['', 'hero', 'house', 'tree', 'building', 'aircraft'], RGB = [null, [0.8, 0.8, 0.82], [0.62, 0.55, 0.5], [0.25, 0.4, 0.2], [0.55, 0.6, 0.68], [0.7, 0.5, 0.45]];

/** triangles {pos, idx, id} from an eye along dir: z buffer with the id and the brightness of what is nearest */
function raster(parts, C, w, h) {
  const Z = new Float32Array(w * h).fill(1e9), I = new Uint8Array(w * h), Q = new Float32Array(w * h), f = C.dir, r = norm(cross(f, C.up)), u = cross(r, f), k = h / 2 / Math.tan(C.fov / 2), E = C.pos;
  for (const { pos, idx, id } of parts) { const n = pos.length / 3, X = new Float32Array(n), Y = new Float32Array(n), D = new Float32Array(n); for (let i = 0; i < n; i++) { const a = pos[i * 3] - E[0], b = pos[i * 3 + 1] - E[1], c = pos[i * 3 + 2] - E[2], z = a * f[0] + b * f[1] + c * f[2]; D[i] = z; X[i] = w / 2 + (a * r[0] + b * r[1] + c * r[2]) * k / z; Y[i] = h / 2 - (a * u[0] + b * u[1] + c * u[2]) * k / z; }
    for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (!(D[a] > 0.05 && D[b] > 0.05 && D[c] > 0.05)) continue; const x0 = Math.max(0, Math.ceil(Math.min(X[a], X[b], X[c]) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(X[a], X[b], X[c]) - 0.5)); if (x0 > x1) continue; const y0 = Math.max(0, Math.ceil(Math.min(Y[a], Y[b], Y[c]) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(Y[a], Y[b], Y[c]) - 0.5)); if (y0 > y1) continue;
      const A = (X[b] - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (Y[b] - Y[a]); if (Math.abs(A) < 1e-9) continue; const e1 = [0, 1, 2].map(j => pos[b * 3 + j] - pos[a * 3 + j]), e2 = [0, 1, 2].map(j => pos[c * 3 + j] - pos[a * 3 + j]), N = norm(cross(e1, e2)), s = 0.45 + 0.3 * Math.abs(N[1]) + 0.25 * Math.abs(dot(N, f));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5, py = y + 0.5, wb = ((px - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (py - Y[a])) / A, wc = ((X[b] - X[a]) * (py - Y[a]) - (px - X[a]) * (Y[b] - Y[a])) / A, wa = 1 - wb - wc; if (wa < 0 || wb < 0 || wc < 0) continue; const z = 1 / (wa / D[a] + wb / D[b] + wc / D[c]), i = y * w + x; if (z < Z[i]) { Z[i] = z; I[i] = id; Q[i] = s; } } } }
  return { Z, I, Q };
}
class Tris { constructor(id) { this.id = id; this.pos = []; this.idx = []; } quad(a, b, c, d) { const n = this.pos.length / 3; this.pos.push(...a, ...b, ...c, ...d); this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  box(x, z, cx, sx, w, d, y0, y1) { const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * w / 2 * cx - b * d / 2 * sx, z + a * w / 2 * sx + b * d / 2 * cx]); for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]); } this.quad(...P.map(p => [p[0], y1, p[1]])); } }

export async function sights(list) {
  const F = await loadFacts(SHA3D, list.film), G = F.groundY, size = list.film.size || [1920, 1080], ctx = { events: F.events, pose: F.pose, rwy: F.rwy, stand: F.stand, groundY: G, dims: F.dims, aspect: size[0] / size[1] }, film = openFilm(list, ctx, list.film.fps || 24);
  const J = (n) => JSON.parse(fs.readFileSync(path.join(SHA3D, 'data', n), 'utf8')), A = J('sha_airport.json'), D = J('sha_surroundings.json'), lim = SP.heightLimit(A), N = SP.decodeNear(D), L = SP.farCity(A, D.far); SP.vary(N.b, N.n, lim); SP.clearSun(N.b, N.n, undefined, N.trees); SP.vary(L.b, L.n, lim, 1); SP.clearSun(L.b, L.n); const B = solids();
  const M = F.model(), K = await detailed(M);
  const sunAt = (t) => { const s = F.EPH.sunPosition(new Date(t)); return { az: s.az, el: s.el, dir: F.EPH.directionWorld(s.az, s.el) }; };
  /** the hero at t in the world, as rig.js poses it */
  function hero(t) {
    const st = F.motion(t), { pos, U } = posed(K, st, { rotor: true }), W = posedRotor(K, st, U, { fast: st.n1[0] > 20 }), X = axes({ kind: 'body' }, t, ctx), P = K.placement, out = [];
    for (const m of [{ pos, idx: K.idx }, { pos: W.pos, idx: W.idx }]) { const n = m.pos.length / 3, o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = m.pos[i * 3], b = m.pos[i * 3 + 1], c = m.pos[i * 3 + 2], p = inFrame(X, [P[0] * a + P[4] * b + P[8] * c + P[12], P[1] * a + P[5] * b + P[9] * c + P[13], P[2] * a + P[6] * b + P[10] * c + P[14]]); o[i * 3] = p[0]; o[i * 3 + 1] = p[1]; o[i * 3 + 2] = p[2]; } out.push({ pos: o, idx: m.idx, id: 1 }); }
    return out;
  }
  /** what stands within half angle `half` (rad) of dir as seen from p */
  function scenery(p, dir, half, t) {
    const h0 = Math.hypot(dir[0], dir[2]), ux = dir[0] / h0, uz = dir[2] / h0, th = Math.tan(Math.min(1.4, half)), inside = (x, z, R) => { const dx = x - p[0], dz = z - p[2], r = dx * ux + dz * uz; return r > -R && Math.abs(dx * uz - dz * ux) - R < Math.max(0, r) * th + R; };
    const H = new Tris(2), T = new Tris(3), S = new Tris(4), O = new Tris(5); for (const [b, n] of [[N.b, N.n], [L.b, L.n]]) for (let i = 0; i < n; i++) { const o = i * SP.BF; if (inside(b[o], b[o + 1], Math.hypot(b[o + 4], b[o + 5]) / 2)) H.box(b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4], b[o + 5], G, G + b[o + 6] + 0.6 * b[o + 7]); }
    const q = N.trees; for (let i = 0; i < q.n; i++) if (inside(q.x[i], q.z[i], 3)) { const w = 0.32 * q.h[i], x = q.x[i], z = q.z[i], y = G + q.h[i]; if (Math.hypot(x - p[0], z - p[2]) < 6) continue; T.quad([x - uz * w, G, z + ux * w], [x + uz * w, G, z - ux * w], [x + uz * w * 0.8, y, z - ux * w * 0.8], [x - uz * w * 0.8, y, z + ux * w * 0.8]); }
    for (const b of B) { const c = [(b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2]; if (!inside(...c, Math.hypot(b.box[2] - b.box[0], b.box[3] - b.box[1]) / 2)) continue; for (const P of b.polys) { const R = P[0], y = G + b.h; for (let i = 0; i < R.length; i++) { const a = R[i], e = R[(i + 1) % R.length]; S.quad([a[0], G, a[1]], [e[0], G, e[1]], [e[0], y, e[1]], [a[0], y, a[1]]); } } }
    for (const a of F.others(t)) { if (!inside(a.o[0], a.o[2], a.L)) continue; const X = axes({ kind: 'body' }, 0, { pose: () => a }), q = (...c) => inFrame(X, c), n = a.xMain, e = a.xMain - a.L, R = a.R, ring = (x, r, y) => [...Array(8)].map((_, i) => q(x, y + r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4))), Z = [ring(n, 0.2, a.Hc - 0.4), ring(n - 5, R, a.Hc), ring(e + 0.25 * a.L, R, a.Hc), ring(e, 0.3, a.Hc + 0.7 * R)]; for (let k = 0; k < 3; k++) for (let i = 0; i < 8; i++) O.quad(Z[k][i], Z[k][(i + 1) % 8], Z[k + 1][(i + 1) % 8], Z[k + 1][i]);
      const w = a.xMain - 0.46 * a.L; for (const s of [-1, 1]) { O.quad(q(w + 6, a.Hc - 1, s * R), q(w - 4, a.Hc - 1, s * R), q(w - 0.19 * a.L, a.Hc + 1.4, s * a.span / 2), q(w - 0.16 * a.L, a.Hc + 1.4, s * a.span / 2)); O.quad(q(e + 8, a.Hc + 1, 0), q(e + 2, a.Hc + 1, 0), q(e, a.Hc + 1.5, s * a.span * 0.17), q(e + 2, a.Hc + 1.5, s * a.span * 0.17)); } O.quad(q(e + 11, a.Hc + R, 0), q(e + 2.5, a.Hc + R, 0), q(e - 0.5, a.H, 0), q(e + 3, a.H, 0)); }
    return [H, T, S, O].filter(x => x.idx.length);
  }
  const near = new Map(), heroAt = (t) => { const k = Math.round(t); if (!near.has(k)) { if (near.size > 3) near.clear(); near.set(k, hero(t)); } return near.get(k); };
  /** the disc of the sun from the camera of S at film second t: 48 x 48 pixels over it */
  function sun(S, t) {
    const ts = S.sim(t), C = S.camera(t), s = sunAt(ts), up = Math.abs(s.dir[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], n = 48, V = { pos: C.pos, dir: s.dir, up, fov: 2 * SUN_R }, R = raster([...heroAt(ts), ...scenery(C.pos, s.dir, 0.02, ts)], V, n, n), by = {}; let all = 0, free = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = (x + 0.5) / n * 2 - 1, b = 1 - (y + 0.5) / n * 2; if (a * a + b * b > 1) continue; all++; const i = R.I[y * n + x], e = s.el * DEG + b * SUN_R; if (i) by[NAMES[i]] = (by[NAMES[i]] || 0) + 1; else if (e < 0) by.horizon = (by.horizon || 0) + 1; else free++; } for (const k in by) by[k] = +(by[k] / all).toFixed(2);
    const q = project(C, ctx.aspect, C.pos.map((v, i) => v + s.dir[i] * 1e5)); return { seen: free / all, by, at: q && q.slice(0, 2), size: SUN_R / Math.tan(C.fov / 2), el: s.el, az: s.az };
  }
  function picture(S, t, w, h, file) {
    const ts = S.sim(t), C = S.camera(t), R = raster([...heroAt(ts), ...scenery(C.pos, C.dir, Math.atan(Math.tan(C.fov / 2) * w / h * 1.15) + Math.abs(C.dir[1]) * 0.6, ts)], C, w * 2, h * 2), s = sunAt(ts), r = norm(cross(C.dir, C.up)), ty = Math.tan(C.fov / 2), W = w * 2, H = h * 2, o = new Uint8Array(w * h * 3), rw = ['36R', '36L'].map(n => F.rwy(n)), cs = Math.cos(SUN_R);
    const bare = (x, y) => { const a = ((x + 0.5) / W * 2 - 1) * ty * w / h, b = (1 - (y + 0.5) / H * 2) * ty, d = norm([0, 1, 2].map(i => C.dir[i] + r[i] * a + C.up[i] * b)); if (d[1] >= 0) return dot(d, s.dir) > cs ? [1, 0.85, 0.3] : [0.45 + 0.4 * Math.exp(-d[1] * 9), 0.55 + 0.25 * Math.exp(-d[1] * 9), 0.7]; const k = (C.pos[1] - G) / -d[1], X = C.pos[0] + d[0] * k, Z = C.pos[2] + d[2] * k; for (const R of rw) { const qx = X - R.a[0], qz = Z - R.a[1], q = qx * R.dir[0] + qz * R.dir[1], l = Math.abs(-qx * R.dir[1] + qz * R.dir[0]); if (q > 0 && q < R.len && l < 23) return l < 0.45 && q % 50 < 30 ? [0.9, 0.9, 0.9] : [0.3, 0.3, 0.32]; } return [0.36, 0.4, 0.3]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = [0, 0, 0]; for (let j = 0; j < 4; j++) { const X = x * 2 + (j & 1), Y = y * 2 + (j >> 1), i = Y * W + X, q = R.I[i] ? RGB[R.I[i]].map(v => v * R.Q[i]) : bare(X, Y); for (let k = 0; k < 3; k++) c[k] += q[k] / 4; } for (let k = 0; k < 3; k++) o[(y * w + x) * 3 + k] = Math.max(0, Math.min(255, 255 * Math.sqrt(c[k]))); } writePng(file, w, h, o);
  }
  return { F, film, ctx, sun, picture, sunAt, model: K };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const o = args(process.argv.slice(2)); if (!o._[0]) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); process.exit(2); }
  const list = JSON.parse(fs.readFileSync(o._[0], 'utf8')), V = await sights(list), [w, h] = String(o.size || '960x540').split('x').map(Number), pick = o.shots ? String(o.shots).split(',').map(s => s.split('@')) : V.film.map(f => [f.shot.id]), fps = list.film.fps || 24;
  for (const [id, at] of pick) { const f = V.film.find(f => f.shot.id === id); if (!f) throw new Error('no shot ' + id);
    if (o.sun) { let any = false; for (let k = 0; k < f.frames; k += +(o.every || 6)) { const s = V.sun(f.S, k / fps); if (!s.at || Math.abs(s.at[0]) > 1.1 || Math.abs(s.at[1]) > 1.1) continue; any = true; console.log(`${id.padEnd(16)} ${(k / fps).toFixed(3)} s  sun ${s.el.toFixed(2)} deg high at ${s.at.map(v => v.toFixed(2)).join(', ')}, ${(s.size * 100).toFixed(1)} % of the height, seen ${(s.seen * 100).toFixed(0)} %${Object.keys(s.by).length ? '  hidden by ' + Object.entries(s.by).map(([k, v]) => `${k} ${(v * 100).toFixed(0)} %`).join(', ') : ''}`); } if (!any && o.shots) console.log(`${id}: the sun is not in the picture`); continue; }
    fs.mkdirSync(o.out || '.', { recursive: true }); for (const t of at === '*' ? [0, 1, 2, 3, 4].map(i => Math.min(f.shot.dur - 1 / fps, i * f.shot.dur / 4)) : [at === undefined ? f.shot.dur / 2 : +at]) { const p = path.join(o.out || '.', `${id}_${t.toFixed(2)}.png`), t0 = performance.now(); V.picture(f.S, t, w, h, p); console.log(`${p}  ${((performance.now() - t0) / 1000).toFixed(1)} s`); } }
}
