// Shot list -> camera and film time at any instant of a shot. Pure functions: the same shot, time and pose table give the
// same camera in the gate, the plan, the render and a resumed render. The schema is described in README.md.
//
// World: x east, y up, z south (metres, js/geo.js); GROUND_Y = 3. Film time T = seconds after the shot list's F0.
import fs from 'fs'; import path from 'path'; import { Hull } from './hull.mjs';

export const GROUND_Y = 3, DEG = Math.PI / 180; const clamp = (x, a, b) => Math.min(b, Math.max(a, x)); const lerp = (a, b, u) => a + (b - a) * u; const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => mul(a, 1 / (len(a) || 1)); const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
export const V = { add, sub, mul, dot, len, cross, norm, wrap, clamp, lerp, sstep };

// ---------------------------------------------------------------- pose table (film.mjs probe): the simulation grid, exact
// {tick, T0, n, craft: {hex: {k0, n, xMain, back, L, ...}}} + float64 rows [x y z hdg pitch roll gs gear alpha ground vs flaps spoilers lift]
// y is the track's height (events read it); the body is drawn `lift` m higher on its legs (js/aircraft/gearmotion.js rideStep)
export const COLS = ['x', 'y', 'z', 'hdg', 'pitch', 'roll', 'gs', 'gear', 'alpha', 'ground', 'vs', 'flaps', 'spoilers', 'lift']; const ANG = new Set(['hdg', 'roll', 'pitch']);
export class Poses {
  constructor(dir) { this.dir = dir; this.meta = JSON.parse(fs.readFileSync(path.join(dir, 'probe.json'), 'utf8')); if (this.meta.cols && this.meta.cols.join() !== COLS.join()) throw new Error('probe.bin was made by an older film tool: run probe again'); const b = fs.readFileSync(path.join(dir, 'probe.bin')); this.d = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
  craft(hex) { return this.meta.craft[hex] || null; }
  // same interpolation as page.js pose(): linear between the two grid states, angles the short way
  at(hex, T) {
    const c = this.meta.craft[hex]; if (!c) return null; const st = this.meta.tick, N = COLS.length; const f = (T - this.meta.T0) / st; let k = Math.floor(f + 1e-9); const u = clamp(f - k, 0, 1);
    k = clamp(k, c.k0, c.k0 + c.n - 2); if (f < c.k0 - 1e-6 || f > c.k0 + c.n - 1 + 1e-6) return null; const o = c.off + (k - c.k0) * N, p = {};
    for (let i = 0; i < N; i++) { const a = this.d[o + i], b = this.d[o + N + i], q = COLS[i]; p[q] = ANG.has(q) ? a + wrap(b - a) * u : a + (b - a) * u; }
    if (!(this.d[o + 8] >= 0) || !(this.d[o + N + 8] >= 0)) return null;     // (not drawn at this step)
    p.ground = this.d[o + (u < 0.5 ? 0 : N) + 9] > 0.5; return p;
  }
  // zero-lag smoothing (a Gaussian over film time, +-2.5 sigma): a stabilised anchor for chase and orbit cameras
  smooth(hex, T, sig) {
    if (!(sig > 0)) return this.at(hex, T); let w = 0, x = 0, y = 0, z = 0, up = 0, cs = 0, sn = 0; const p0 = this.at(hex, T); if (!p0) return null;
    for (let i = -10; i <= 10; i++) { const q = this.at(hex, T + i * sig / 4); if (!q) continue; const g = Math.exp(-0.5 * (i / 4) ** 2); w += g; x += g * q.x; y += g * q.y; up += g * (q.lift || 0); z += g * q.z; cs += g * Math.cos(q.hdg); sn += g * Math.sin(q.hdg); }
    return { ...p0, x: x / w, y: y / w, z: z / w, lift: up / w, hdg: Math.atan2(sn, cs), pitch: 0, roll: 0 };
  }
}
export const hdgVec = (h) => [Math.sin(h), 0, -Math.cos(h)];
// aircraft axes at a pose: js/live/app.js syncViews (origin = main gear on the ground) and js/aircraft/fleet.js matrix()
export function axes(c, p) {
  const h = hdgVec(p.hdg), pos = [p.x - h[0] * c.back, p.y + (p.lift || 0), p.z - h[2] * c.back]; const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch); const f = [h[0] * cp, sp, h[2] * cp];
  const r0 = norm(cross(f, [0, 1, 0])), u0 = cross(r0, f), cr = Math.cos(p.roll), sr = Math.sin(p.roll); const u = add(mul(u0, cr), mul(r0, sr)); return { pos, f, u, r: cross(f, u) };
}
// a point in aircraft coordinates: x from the nose tip (aft is negative), y above the main-gear ground plane, z to the right
export const acPoint = (c, A, q) => add(A.pos, add(add(mul(A.f, c.xMain + q[0]), mul(A.u, q[1])), mul(A.r, q[2])));
export const acLocal = (c, A, w) => { const d = sub(w, A.pos); return [dot(d, A.f) - c.xMain, dot(d, A.u), dot(d, A.r)]; };

// ---------------------------------------------------------------- shot list
/** The shot list; fps / size: another frame rate (counts and marks given in frames are converted) or picture size than the list's own. */
export function loadShots(file, { fps = null, size = null } = {}) {
  const L = JSON.parse(fs.readFileSync(file, 'utf8')); if (!/^sfo-film\/1/.test(L.schema || '')) throw new Error(file + ': schema must be sfo-film/1');
  L.file = file; L.F0s = Date.parse(L.F0) / 1000; const own = L.fps || 24, kf = (fps || own) / own; L.fps = fps || own; L.size = size || L.size || [2560, 1440]; for (const m of [...(L.labels || []), ...L.shots.flatMap(s => s.marks || [])]) if (m.frame != null) m.frame *= kf; L.pack = path.resolve(path.dirname(file), L.pack); if (L.parked) L.parked = path.resolve(path.dirname(file), L.parked);
  let f0 = 0; const ids = new Set(); L.shots.forEach((s, i) => { if (ids.has(s.id)) throw new Error('two shots named ' + s.id); ids.add(s.id); s.i = i; s.frames = Math.round(s.frames != null ? s.frames * kf : s.dur * L.fps); if (!(s.frames > 0)) throw new Error(s.id + ': dur or frames'); s.hex = s.hex || L.hex; s.track = s.track || L.track || []; s.spin = { wheels: !!(L.params || {}).wheelspin, fans: !!(L.params || {}).fanspin }; s.f0 = f0; f0 += s.frames; for (const k of ['light', 'ev', 'blur']) if (s[k] === undefined && L[k] !== undefined) s[k] = L[k]; });
  L.frames = f0; return L;
}
// film second s of a shot -> T. time: {T0, speed} (speed: number or [[s, speed], ...], linear between keys) or {keys: [[s, T], ...]}
export function timeAt(shot, s) {
  const t = shot.time; if (t.keys) { const K = t.keys; if (s <= K[0][0]) return K[0][1] + (s - K[0][0]) * slope(K, 0); for (let i = 1; i < K.length; i++) if (s <= K[i][0]) return lerp(K[i - 1][1], K[i][1], (s - K[i - 1][0]) / (K[i][0] - K[i - 1][0])); const n = K.length - 1; return K[n][1] + (s - K[n][0]) * slope(K, n - 1); }
  const v = t.speed ?? 1; if (typeof v === 'number') return t.T0 + v * s; if (s <= v[0][0]) return t.T0 + v[0][1] * s; let T = t.T0 + v[0][0] * v[0][1];
  for (let i = 1; i < v.length; i++) { const [a, va] = v[i - 1], [b, vb] = v[i]; if (s <= b) { const u = s - a; return T + va * u + (vb - va) * u * u / (2 * (b - a)); } T += (va + vb) / 2 * (b - a); }
  const e = v[v.length - 1]; return T + (s - e[0]) * e[1];
}
/** Film time whose sun and weather light second s of a shot: the shot's start; when it covers more than a minute (time lapse), of each minute. */
export function envTime(shot, s) { const a = timeAt(shot, 0); return a + 60 * Math.max(0, Math.floor((timeAt(shot, s) - a) / 60)); }
const slope = (K, i) => K.length < 2 ? 0 : (K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0]);
export const speedAt = (shot, s) => (timeAt(shot, s + 1e-3) - timeAt(shot, s - 1e-3)) / 2e-3;

const EASE = { linear: u => u, smooth: u => u * u * (3 - 2 * u), smoother: u => u * u * u * (u * (6 * u - 15) + 10), in: u => u * u, out: u => u * (2 - u), expo: u => u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? Math.pow(2, 20 * u - 10) / 2 : (2 - Math.pow(2, -20 * u + 10)) / 2, hold: u => (u < 1 ? 0 : 1) };
// value keys: v | {keys: [[s, v, {ease}?], ...], ease}: `mix(a, b, u)` between keys; ease "spline" = Catmull-Rom through the keys, at rest at both ends
function keyed(tr, s, val, mix) {
  if (!tr || !Array.isArray(tr.keys)) return val(tr); const K = tr.keys; if (s <= K[0][0]) return val(K[0][1], K[0][2]); const n = K.length - 1; if (s >= K[n][0]) return val(K[n][1], K[n][2]);
  let i = 1; while (s > K[i][0]) i++; const a = K[i - 1], b = K[i], h = b[0] - a[0], u = (s - a[0]) / h; const e = (b[2] && b[2].ease) || tr.ease || 'smooth'; const A = val(a[1], a[2]), Bv = val(b[1], b[2]);
  if (e !== 'spline') { const E = EASE[e]; if (!E) throw new Error('unknown ease ' + e); return mix(A, Bv, E(u)); }
  const P = (j) => { const k = K[clamp(j, 0, n)]; return val(k[1], k[2]); }; const arr = Array.isArray(A), at = (v, q) => arr ? v[q] : v; const out = []; const u2 = u * u, u3 = u2 * u;
  for (let q = 0; q < (arr ? A.length : 1); q++) { const m = (j) => j <= 0 || j >= n ? 0 : (at(P(j + 1), q) - at(P(j - 1), q)) / (K[j + 1][0] - K[j - 1][0]); out.push((2 * u3 - 3 * u2 + 1) * at(A, q) + (u3 - 2 * u2 + u) * h * m(i - 1) + (-2 * u3 + 3 * u2) * at(Bv, q) + (u3 - u2) * h * m(i)); }
  return arr ? out : out[0];
}
export const RUNWAYS = {};                                                    // name -> {thr: [x, z], dir: [x, z]} (set by loadSite, from data/sfo_airport.json through the page)
// a point track at film second s: {in: frame, hex, smooth, keys | at}: frames
//   world [x, y, z]      ground [x, height above the airfield, z]      rwy:28R [along from the threshold, height, right of the centreline]
//   ac [aft-negative from the nose, up, right] with the aircraft's attitude; acyaw: heading only, stabilised over `smooth` s;
//   acpos: world axes [east, up, south] around the (stabilised) aircraft; polar: [bearing deg from the aircraft, height, distance] in world axes
export function point(P, shot, tr, s, T) {
  if (Array.isArray(tr)) tr = { in: 'world', at: tr }; if (tr.at) tr = { ...tr, keys: undefined };
  const val = (v, o) => { const fr = (o && o.in) || tr.in || 'world', hex = (o && o.hex) || tr.hex || shot.hex, sig = (o && o.smooth) ?? tr.smooth;
    if (fr === 'world') return v; if (fr === 'ground') return [v[0], GROUND_Y + v[1], v[2]];
    if (fr.startsWith('rwy:')) { const R = RUNWAYS[fr.slice(4)]; if (!R) throw new Error('unknown runway ' + fr); return [R.thr[0] + R.dir[0] * v[0] - R.dir[1] * v[2], GROUND_Y + v[1], R.thr[1] + R.dir[1] * v[0] + R.dir[0] * v[2]]; }
    const c = P.craft(hex); if (!c) throw new Error(shot.id + ': no pose table for ' + hex + ' (list it in "track")');
    const p = fr === 'ac' ? P.at(hex, T) : P.smooth(hex, T, sig ?? 1.0); if (!p) throw new Error(`${shot.id}: ${hex} is not drawn at T ${T.toFixed(2)}`);
    if (fr === 'ac') return acPoint(c, axes(c, p), v); const A = axes(c, { ...p, pitch: 0, roll: 0 });
    if (fr === 'acyaw') return acPoint(c, A, v); const o0 = add(A.pos, mul(A.f, c.xMain - c.L / 2)); if (fr === 'acpos') return add(o0, v);
    if (fr === 'polar') { const b = v[0] * DEG; return [o0[0] + Math.sin(b) * v[2], o0[1] + v[1], o0[2] - Math.cos(b) * v[2]]; } throw new Error('unknown frame ' + fr); };
  return keyed(tr.at ? tr.at : tr, s, val, (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)]);
}
export const num = (tr, s, log) => keyed(tr, s, v => v, log ? (a, b, u) => 2 * Math.atan(Math.exp(lerp(Math.log(Math.tan(a * DEG / 2)), Math.log(Math.tan(b * DEG / 2)), u))) / DEG : (a, b, u) => Array.isArray(a) ? a.map((q, i) => lerp(q, b[i], u)) : lerp(a, b, u));
const noise = (s, f, k) => Math.sin(2 * Math.PI * f * s + k) * 0.5 + Math.sin(2 * Math.PI * f * 1.83 * s + k * 2.7) * 0.3 + Math.sin(2 * Math.PI * f * 3.1 * s + k * 5.1) * 0.2;

/** Camera of a shot at film second s: {T, pos, aim, dir, fov (deg, vertical), dist, rec} (rec = the record page.js draws with). */
export function camAt(P, shot, s, asp = 16 / 9) {
  const T = timeAt(shot, s), pos = point(P, shot, shot.eye, s, T), aim = point(P, shot, shot.aim, s, T); let d = sub(aim, pos); const dist = len(d); let f = norm(d);
  let fov; const z = shot.fov; if (z && z.frame_m) { const m = num(z.frame_m, s); fov = 2 * Math.atan(m / 2 / dist) / DEG; fov = clamp(fov, z.min ?? 0.8, z.max ?? 75); } else fov = num(z ?? 35, s, true);
  const th = Math.tan(fov * DEG / 2); let yaw = Math.atan2(f[0], -f[2]), pit = Math.asin(clamp(f[1], -1, 1));
  if (shot.place) { const q = num(shot.place, s); pit -= Math.atan(q[1] * th); yaw -= Math.atan(q[0] * th * asp / Math.max(0.2, Math.cos(pit))); }   // the aim point at (x, y) of the half frame, + right / up
  if (shot.shake) { const k = shot.shake, a = (k.deg ?? 0.05) * DEG, fr = k.hz ?? 1.1, sd = k.seed ?? 1; yaw += a * noise(s, fr, sd); pit += a * 0.8 * noise(s, fr * 0.87, sd + 4); }
  const cp = Math.cos(pit), dir = [Math.sin(yaw) * cp, Math.sin(pit), -Math.cos(yaw) * cp];
  // shadow cascades: the app's own splits for this subject distance (js/live/controls.js camera()); long lenses get a cascade
  // of their own around the subject instead (three's CSM sizes a cascade by its slice's diagonal: at 700 m the app's first
  // one is ~1 km long, 0.5 m per texel), blended in from 14 to 10 degrees so that no split jumps
  const D0 = [clamp(dist * 1.4, 70, 1800), clamp(dist * 5, 450, 7000), clamp(dist * 16, 2500, 22000)]; const hw = Math.max(45, shot.shadow_half ?? 60); const w = shot.csmtele === false || dist < 2.5 * hw ? 0 : 1 - sstep(10, 14, fov); const near = clamp(dist * 0.004, 0.25, 4);
  const S3 = w > 0 ? [lerp(D0[0], dist - hw, w), lerp(D0[1], dist + hw, w), D0[2]] : D0;
  return { s, T, pos, aim, dir, fov, dist, rec: { pos, dir, target: add(pos, mul(dir, dist)), fov: fov * DEG, near, far: 180000, split: clamp(dist * 3.5, 350, 6000), shadowSplits: S3 } };
}
// world point -> pixels (x right, y down), depth
export function project(c, w, W, H) { const f = c.dir, r = norm([-f[2], 0, f[0]]), u = cross(r, f), d = sub(w, c.pos), z = dot(d, f), k = H / 2 / Math.tan(c.fov * DEG / 2); return [W / 2 + dot(d, r) / z * k, H / 2 - dot(d, u) / z * k, z]; }
export function ray(c, px, py, W, H) { const f = c.dir, r = norm([-f[2], 0, f[0]]), u = cross(r, f), t = Math.tan(c.fov * DEG / 2) / (H / 2); return norm(add(f, add(mul(r, (px - W / 2) * t), mul(u, (H / 2 - py) * t)))); }

// ---------------------------------------------------------------- motion blur: how far does the picture move during the shutter?
const REF = [[0, 5.5, 0], [-36, 6, 0], [-73, 6, 0], [-44, 6.6, 31.5], [-44, 6.6, -31.5], [-70, 18, 0], [-37, 0.3, 5.6], [-37, 0.3, -5.6], [-6.3, 0.3, 0], [-26.6, 2.8, 9.9], [-26.6, 2.8, -9.9]];   // nose, middle, tail, wing tips, fin, trucks, nose wheels, intakes (777-300ER model, metres; scaled by length)
/** Largest displacement (px, at height H) of anything the frame shows between shutter opening and closing: points at rest at the
 *  frame's corners, edges and centre (on the ground, at the subject's distance and far away: pan, zoom, parallax) and points of
 *  the tracked aircraft in the frame. */
export function motionPx(P, shot, i, fps, W, H, shutter = 0.5) {
  const s0 = (i + 0.5 - shutter / 2) / fps, s1 = (i + 0.5 + shutter / 2) / fps, asp = W / H; const a = camAt(P, shot, s0, asp), b = camAt(P, shot, s1, asp); let m = 0, who = '';
  const inF = (q) => q[2] > 0.3 && q[0] >= -20 && q[0] <= W + 20 && q[1] >= -20 && q[1] <= H + 20;
  const test = (wa, wb, n) => { const p = project(a, wa, W, H), q = project(b, wb, W, H); if (!(p[2] > 0.3 && q[2] > 0.3) || !(inF(p) || inF(q))) return; const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > m) { m = d; who = n; } };
  for (const gx of [0, 0.25, 0.5, 0.75, 1]) for (const gy of [0, 0.5, 1]) { const r = ray(a, gx * W, gy * H, W, H); const g = r[1] < -1e-4 ? (GROUND_Y - a.pos[1]) / r[1] : 1e9; const L = [Math.min(g, 60000)]; if (a.dist * 1.3 < g) L.push(a.dist * 1.3, 4 * a.dist); for (const t of L) { const w = add(a.pos, mul(r, Math.min(t, g))); test(w, w, 'background'); } }
  for (const hex of new Set([shot.hex, ...(shot.track || [])])) { const c = P.craft(hex); if (!c) continue; const pa = P.at(hex, a.T), pb = P.at(hex, b.T); if (!pa || !pb || pa.alpha < 0.5) continue; const A = axes(c, pa), B = axes(c, pb), k = c.L / 73.9; for (const q of REF) { const l = mul(q, k); test(acPoint(c, A, l), acPoint(c, B, l), 'aircraft ' + hex); } }
  return { px: m, who };
}
// Turning parts that are large in the picture need copies of their own (only with the hooks that turn them: params wheelspin / fanspin):
// a tyre so many that its rim moves at most blur.px between two copies (12 at most), a fan disc 9 (its 18 or 22 blades then merge); blur.fan = another
// number (odd: 5 or 7 also spread over a blade pitch), blur.fan_px = the disc radius (px at 1440p) from which on
function spinCopies(P, shot, i, fps, W, H, b) {
  if (!shot.spin || !(shot.spin.wheels || shot.spin.fans)) return 0; const c = camAt(P, shot, (i + 0.5) / fps, W / H), px = (w, m) => { const v = project(c, w, W, H); return v[2] < 0.5 || v[0] < 0 || v[0] > W || v[1] < 0 || v[1] > H ? 0 : m * H / 2 / Math.tan(c.fov * DEG / 2) / v[2]; }; let n = 0;
  for (const hex of new Set([shot.hex, ...(shot.track || [])])) { const C = P.craft(hex), q = C && P.at(hex, c.T); if (!q || q.alpha < 0.5) continue; const A = axes(C, q), k = C.L / 73.9, v = norm(sub(c.pos, A.pos)), rate = Math.abs(speedAt(shot, (i + 0.5) / fps));
    if (shot.spin.wheels && q.ground && q.gs > 1) { const side = Math.abs(dot(v, A.r)); if (side > 0.25) for (const l of [[-37 * k, 0.65, 5.6 * k], [-37 * k, 0.65, -5.6 * k], [-6.3 * k, 0.5, 0]]) { const r = px(acPoint(C, A, l), 0.65); if (r > 25 * H / 1440) n = Math.max(n, Math.min(12, Math.ceil(q.gs / 0.65 * rate * b.shutter / fps * r / b.px))); } }
    const ev = (P.meta.events || {})[hex] || {}; if (shot.spin.fans && (q.gs > 0.2 || !q.ground || (ev.push != null && c.T > ev.push))) for (const e of Hull.fansOf(C.type, P.meta)) { const w = acPoint(C, A, e.at); if (dot(norm(sub(c.pos, w)), A.f) > 0.2 && px(w, e.R) > (b.fan_px ?? 50) * H / 1440) n = Math.max(n, b.fan ?? 9); } }   // (9: at ground idle 8 copies fall on every other half blade pitch and show 44 blades instead of a disc)
  return n;
}
/** Sub-frames of output frame i: {n, px, S: [film seconds]}; n so that two copies are at most blur.px apart, at the shutter's midpoints. */
export function subframes(P, shot, i, fps, W, H) {
  const b = { px: 6, shutter: 0.5, max: 40, min: 1, ...(shot.blur || {}) }; const m = motionPx(P, shot, i, fps, W, H, b.shutter); const n = clamp(Math.max(m.px < b.px * 0.5 ? 1 : Math.ceil(m.px / b.px), spinCopies(P, shot, i, fps, W, H, b)), b.min, b.max);
  return { n, px: +m.px.toFixed(1), who: m.who, over: m.px / n > b.px + 1e-6, S: Array.from({ length: n }, (_, j) => (i + 0.5 + ((j + 0.5) / n - 0.5) * (n > 1 ? b.shutter : 0)) / fps) };
}
/** Renders before the first output frame of a chunk (they fill the temporal anti-aliasing). */
export const PREROLL = 12;
/** What is still to render (missing(shot) -> [[first, last], ...]; every shot carries .F, its sub-frames), cut into chunks and browser sessions of at
 *  most L.budget renders and MAX_FRAMES frames. Film time only runs forward inside a session. */
export const MAX_FRAMES = 200;
export function sessions(L, missing) {
  const C = []; for (const s of L.shots) for (const [a, b] of missing(s)) { let i = a, r = PREROLL; for (let q = a; q <= b; q++) { if ((r + s.F[q].n > L.budget || q - i >= MAX_FRAMES) && q > i) { C.push({ shot: s.id, a: i, b: q - 1, r }); i = q; r = PREROLL; } r += s.F[q].n; } C.push({ shot: s.id, a: i, b, r }); }
  for (const c of C) { const s = L.shots.find(q => q.id === c.shot); c.T0 = Math.min(timeAt(s, c.a / L.fps), timeAt(s, (c.a - 13) / L.fps)); c.T1 = timeAt(s, (c.b + 1) / L.fps); }
  const out = []; for (const c of C) { const S = out[out.length - 1]; const f = c.b - c.a + 1; if (S && S.r + c.r <= L.budget && S.f + f <= MAX_FRAMES && c.T0 > S.T1 + 0.3) { S.chunks.push(c); S.r += c.r; S.f += f; S.T1 = c.T1; } else out.push({ chunks: [c], r: c.r, f, T1: c.T1 }); } return out;
}
/** Sub-frames of a whole shot. The count of a frame is the largest needed within two frames of it: a count that flips between
 *  1 and 2 on a slow pan would make the picture shimmer. */
export function shotSubframes(P, shot, fps, W, H) {
  const F = Array.from({ length: shot.frames }, (_, i) => subframes(P, shot, i, fps, W, H)); const n = F.map((f, i) => Math.max(...F.slice(Math.max(0, i - 2), i + 3).map(q => q.n))); const b = { shutter: 0.5, ...(shot.blur || {}) };
  return F.map((f, i) => n[i] === f.n ? f : { ...f, n: n[i], S: Array.from({ length: n[i] }, (_, j) => (i + 0.5 + ((j + 0.5) / n[i] - 0.5) * b.shutter) / fps) });
}
