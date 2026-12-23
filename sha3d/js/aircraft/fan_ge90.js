// The fan of the General Electric GE90-115B (777-300ER, 777-200LR, 777F): blades, hub, spinner, casing. Pure: no WebGL, no DOM, no imports; every function returns plain arrays.
//
// Use in another project:
//   1. Metres of the real engine. Origin on the axis in the inlet plane; x forward (against the flight wind; everything inside has x < 0), y up, z to starboard (left as seen from the
//      front). s = -x is the station aft of the inlet plane. An angle a stands for (y, z) = r (cos a, sin a); + is counter-clockwise seen from the front, and that is the way the fan turns.
//   2. bladeMesh({ nr, nc }) is one closed blade (thickness, round nose, tip face); place it 22 times, FAN.pitch apart. fanMesh() does that. hubMesh() is spinner, ring and platforms, caseMesh() the wall of the inlet, lipMesh() its lip.
//      uv of a blade: u = share of the chord from the leading edge, v = (radius - r0) / (tipR - r0). bladeMesh({ occlusion: occlusion() }) adds the light that gets in between the blades.
//   3. Too fast to see single blades: shellProfile() is the surface their leading edges describe, fanMap() a small picture of one blade spacing seen from the front (direction of the
//      surface, depth, share of bare metal) to be averaged over the angle turned while the shutter is open.
//   4. Or, exactly and at any speed, without a triangle for the blades: draw the shell with the GLSL of fan_ge90_glsl.js; it follows each line of sight through the turning blades with the
//      table of fanForm(). Smear, edges and light come out of the same formula from standstill to take-off thrust, so nothing changes when the fan speeds up.
//   5. SECTIONS is the only place where the form of the blade is kept: change a number there and mesh, shell, picture and table follow. bladeAt(r, c, side) is a single point of it.
//
// Sources: [TC] EASA type-certificate data sheet IM.E.002 (100 % N1 = 2355 rpm). [GE] the maker's pages: fan 128 in, 22 blades of carbon-fibre composite with a titanium leading edge, 4 ft long.
// [SFO] the 777 of the sister project (tools/models/hero_777.py): course of chord, stagger, camber and thickness. [ph] read off photographs by eye and with the camera of two of them worked
// out from the engine's own circles (Wikimedia Commons 192342 and 228608; docs/phase4/moving_parts.md): all of it [inf], about +- 1 cm. Nothing here is the maker's geometry.
const TAU = 2 * Math.PI, DEG = Math.PI / 180, clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), mix = (a, b, k) => a + (b - a) * k, ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

export const FAN = {
  blades: 22, pitch: TAU / 22,      // [GE], counted on five photographs
  tipR: 1.6256,                     // [GE] 128 in
  caseR: 1.6316,                    // 6 mm from tip to casing at rest [inf]
  r0: 0.47,                         // the sections begin inside the platforms
  tipS: 1.24,                       // station of the leading edge at the tip [inf; SFO 1.23]
  turns: 1,                         // + angle: counter-clockwise from the front [ph: the bright edge leads, and the chord trails clockwise from it]
  rpm: 2355,                        // [TC] at 100 % N1
};

/**
 * Sections of the blade on cylinders of radius r (m):
 *   chord m | stagger: mean angle of the chord from the axis, deg | camber: turning from leading to trailing edge, deg | sweep: the leading edge lies this much aft of the one at the tip, m |
 *   lean: angle of the leading edge ahead (+) of the one at the root, deg | thick: greatest thickness, m | strip: width of the bare metal along the chord, m
 */
export const SECTIONS = [
  //  r      chord  stag  camb   sweep    lean   thick  strip
  [0.470, 0.405, 7.0, 57.0, -0.158, 0.0, 0.048, 0.036],
  [0.600, 0.430, 11.5, 51.0, -0.156, 1.35, 0.044, 0.043],
  [0.760, 0.470, 18.5, 44.5, -0.158, 3.4, 0.037, 0.053],
  [0.920, 0.505, 28.5, 33.0, -0.154, 4.75, 0.031, 0.065],
  [1.080, 0.530, 38.5, 23.0, -0.126, 4.5, 0.026, 0.077],
  [1.240, 0.543, 47.5, 15.0, -0.073, 3.1, 0.021, 0.088],
  [1.400, 0.545, 54.5, 9.5, -0.031, 2.15, 0.017, 0.099],
  [1.520, 0.540, 58.7, 6.8, -0.010, 2.45, 0.014, 0.105],
  [1.6256, 0.530, 61.5, 5.0, 0.0, 3.6, 0.012, 0.110],
];
export const COLUMNS = ['r', 'chord', 'stagger', 'camber', 'sweep', 'lean', 'thick', 'strip'];

/** natural cubic spline through (X, Y): smooth to the second derivative, so that no gloss breaks at a section */
export function spline(X, Y) {
  const n = X.length, h = [], a = [], l = [1], m = [0], z = [0], c = new Array(n).fill(0); for (let i = 0; i < n - 1; i++) h.push(X[i + 1] - X[i]);
  for (let i = 1; i < n - 1; i++) { a[i] = 3 * ((Y[i + 1] - Y[i]) / h[i] - (Y[i] - Y[i - 1]) / h[i - 1]); l[i] = 2 * (X[i + 1] - X[i - 1]) - h[i - 1] * m[i - 1]; m[i] = h[i] / l[i]; z[i] = (a[i] - h[i - 1] * z[i - 1]) / l[i]; }
  for (let i = n - 2; i >= 0; i--) c[i] = z[i] - m[i] * c[i + 1];
  return (x) => { let i = 0; while (i < n - 2 && x > X[i + 1]) i++; const d = x - X[i], b = (Y[i + 1] - Y[i]) / h[i] - h[i] * (c[i + 1] + 2 * c[i]) / 3; return Y[i] + d * (b + d * (c[i] + d * (c[i + 1] - c[i]) / (3 * h[i]))); };
}
const COL = Object.fromEntries(COLUMNS.slice(1).map((n, k) => [n, spline(SECTIONS.map(q => q[0]), SECTIONS.map(q => q[k + 1]))]));
/** the section at radius r: { chord, b0: angle of the camber line at the leading edge, kap: its turning (rad), s: station of the leading edge, a: its angle (rad), thick, strip } */
export function section(r) { const st = COL.stagger(r) * DEG, ca = COL.camber(r) * DEG; return { r, chord: COL.chord(r), b0: st + ca / 2, kap: ca, s: FAN.tipS + COL.sweep(r), a: COL.lean(r) * DEG, thick: COL.thick(r), strip: COL.strip(r) }; }
/** half the thickness at the share c of the chord: a round nose of the radius noseR, from there a lens that is thickest in the middle, a trailing edge of 2.4 mm */
export const half = (S, c) => { const rn = noseR(S), x = Math.min(1, Math.max(0, c) * S.chord / rn); return Math.max(rn * Math.sqrt(1 - (1 - x) ** 2) * (1 - c) + 0.0012 * c, 0) + (S.thick / 2 - rn * 0.5) * (1 - Math.abs(2 * clamp(c) - 1) ** 2.1); };
/** radius of the round nose, m [inf] */
export const noseR = (S) => clamp(S.thick * 0.07, 0.0013, 0.0032);
/** camber line at c: a circular arc, its angle from the axis falls evenly by `kap` -> [aft of the leading edge, against the rotation], m */
const arc = (S, c, k = 1) => { const b = S.b0 - S.kap * c, R = S.chord * k / S.kap; return [R * (Math.sin(S.b0) - Math.sin(b)), R * (Math.cos(b) - Math.cos(S.b0)), b]; };
/**
 * A point of the surface: radius r (m), share c of the chord, side +1 the face seen from the front (suction side: turned forward and against the
 * rotation), -1 the one seen from behind (pressure side), 0 the camber line;
 * k: chord and thickness times k (fans with more blades) -> { s, r, a, n: [aft, outward, + angle] }
 */
export function bladeAt(r, c, side = 0, k = 1) {
  const raw = (r, c) => { const S = section(r), [x, y, b] = arc(S, c, k), t = half(S, c) * k * side; return [S.s + x - Math.sin(b) * t, S.a - y / r - Math.cos(b) * t / r]; };
  const p = raw(r, c), S = section(r), b = S.b0 - S.kap * c, f = [-Math.sin(b), 0, -Math.cos(b)]; if (!side) return { s: p[0], r, a: p[1], n: f };
  if (c < 1e-4) return { s: p[0], r, a: p[1], n: [-Math.cos(S.b0), 0, Math.sin(S.b0)] };   // (the nose itself looks along the camber line, forward and with the rotation)
  const e = 0.004, d = Math.min(0.01, Math.max(0.0008, c * 0.35)), at = (r, c) => { const q = raw(r, c); return [q[0], r * Math.cos(q[1] - p[1]), r * Math.sin(q[1] - p[1])]; };
  const lo = Math.max(FAN.r0, r - e), hi = Math.min(FAN.tipR, r + e), A = at(hi, c), B = at(lo, c), C = at(r, Math.min(1, c + d)), D = at(r, Math.max(0, c - d)), u = [A[0] - B[0], A[1] - B[1], A[2] - B[2]], v = [C[0] - D[0], C[1] - D[1], C[2] - D[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = (Math.hypot(...n) || 1) * ((n[0] * f[0] + n[2] * f[2]) * side < 0 ? -1 : 1); return { s: p[0], r, a: p[1], n: n.map(x => x / l) };
}
/** the camber surface as a function of station and radius -> { v: share of the axial chord, c: of the chord, a: angle } */
export function sheet(r, s, S = section(r)) { const sT = arc(S, 1)[0], v = (s - S.s) / sT, sb = clamp(Math.sin(S.b0) - (s - S.s) * S.kap / S.chord, -1, 1), b = Math.asin(sb), R = S.chord / S.kap; return { v, c: (S.b0 - b) / S.kap, a: S.a - R * (Math.cos(b) - Math.cos(S.b0)) / r, S }; }

// ---------------------------------------------------------------- hub, spinner, casing (all of it [inf], read off photographs)
/** outline of what turns in the middle, [s, r]: the spinner, a rounded cone; a step at its edge; the ring in front of the blades; the platforms between their roots, which climb aft.
 *  bolts: heads at the edge of the spinner, three between every two blades, `group` deg apart, head: their width, m; the middle one is a longer stud [ph: Flickr 28304496511, 50017329443, 21282606725] */
export const HUB = { spinner: [[0.357, 0], [0.360, 0.012], [0.370, 0.027], [0.387, 0.042], [0.417, 0.064], [0.477, 0.111], [0.557, 0.180], [0.657, 0.260], [0.777, 0.344], [0.897, 0.424], [0.981, 0.474]], edge: [0.981, 0.474], ring: [[0.985, 0.480], [1.03, 0.489], [1.08, 0.500]], platform: [[1.08, 0.500], [1.26, 0.544], [1.42, 0.582], [1.56, 0.612]], slope: 0.236, bolts: 66, group: 4.2, head: 0.023 };
/** radius of the hub's surface behind the spinner's edge at station s: as good as a cone */
export const hubR = (s) => HUB.ring[2][1] + (s - HUB.ring[2][0]) * HUB.slope;
/** the casing from the inlet's throat to behind the fan, [s, r]: acoustic lining with its seams; a dark ring with two rows of screws; the light, soft strip the blade tips run in */
export const CASE = { lip: 1.735, throat: [0.42, 1.548], liner: [[0.419, 1.5494], [0.49, 1.5504], [0.58, 1.558], [0.70, 1.578], [0.80, 1.601], [0.89, 1.6225]], ring: [[0.896, 1.6270], [1.12, 1.6316]], strip: [[1.12, 1.6316], [1.62, 1.6316]], rows: [0.955, 1.045], screws: 44 };
/** the white comma on the spinner: its middle line, turns counter-clockwise from its outer end (at the angle `from`, deg, on the blade 0's zero) against the share of the spinner's radius, its width, half its width at the
 *  round inner end, which holds the tip. Unrolled from four photographs (Commons 57762173 of a 777-300ER, Flickr 21282606725, 25416355463 and one from straight ahead), +- 0.02 */
export const COMMA = { turn: [0, 0.056, 0.111, 0.167, 0.25, 0.361, 0.472, 0.583, 0.694, 0.806, 0.917, 1.014, 1.097, 1.167, 1.25], q: [0.532, 0.479, 0.439, 0.411, 0.388, 0.373, 0.351, 0.312, 0.262, 0.197, 0.137, 0.100, 0.065, 0.040, 0.020], from: 35, w: 0.125, end: 0.066 };
/** the comma as a table: between which angles (rad, from blade 0's zero, + as everywhere) it is white, at n shares q = qMax (i / (n - 1))^1.5 of the spinner's radius, and the square cut at its outer end, white
 *  from the angle cut[0] + cut[1] q on -> { qMax, data: [from, to] x n, cut } */
export function commaTable(n = 64) {
  const C = COMMA, f = spline(C.turn, C.q), T = C.turn[C.turn.length - 1], q0 = C.q[0], k = (f(0.01) - q0) / 0.01, m = 900, l = Math.hypot(k / TAU, q0), w = C.w / 2, e = [q0 / l * w, -k / TAU / l * w], qMax = Math.hypot(q0 + e[0], e[1]), data = [], at = (u) => [Math.hypot(q0 + u * e[0], u * e[1]), Math.atan2(u * e[1], q0 + u * e[0]) + C.from * DEG];
  const line = Array.from({ length: m + 1 }, (_, i) => { const t = -0.08 + (T + 0.08) * i / m; return [t < 0 ? q0 + k * t : Math.max(f(t), 1e-4), t * TAU, w + (C.end - w) * clamp(t / T * 2.5 - 1.5) ** 2]; });   // (its middle line, a little longer than it is)
  for (let i = 0; i < n; i++) { const q = Math.max(qMax * (i / (n - 1)) ** 1.5, 1e-4); let a = 1e9, b = -1e9; for (const [c, t, h] of line) { if (Math.abs(q - c) > h) continue; const d = q + c <= h ? Math.PI : Math.acos(clamp((q * q + c * c - h * h) / (2 * q * c), -1, 1)); a = Math.min(a, t - d); b = Math.max(b, t + d); } data.push(a + C.from * DEG, b + C.from * DEG); }
  const [A, B] = [at(-1), at(1)], c1 = (B[1] - A[1]) / (B[0] - A[0]); return { qMax, data, cut: [A[1] - c1 * A[0], c1] };
}

/** the surface the leading edges describe: [[s, r], ..] from the hub to the casing */
export function shellProfile(n = 24, ahead = 0) { return Array.from({ length: n + 1 }, (_, i) => { const r = mix(FAN.r0, FAN.tipR, i / n); return [section(r).s - ahead, r]; }).concat([[FAN.tipS - ahead, FAN.caseR]]); }

// ---------------------------------------------------------------- meshes
const mesh = () => ({ pos: [], nrm: [], uv: [], part: [], idx: [] });
const pt = (M, s, r, a, n, u, v, part) => { const c = Math.cos(a), q = Math.sin(a); M.pos.push(-s, r * c, r * q); M.nrm.push(-n[0], n[1] * c - n[2] * q, n[1] * q + n[2] * c); M.uv.push(u, v); M.part.push(part); return M.pos.length / 3 - 1; };
/** shares of the chord: close together at the round nose, coarser aft */
export const chordSteps = (n) => Array.from({ length: n + 1 }, (_, j) => { const x = j / n; return j === n ? 1 : 0.35 * x * x + 0.65 * x ** 3 * (1.6 - 0.6 * x); });
/**
 * One blade at the angle `a0`: nr steps along the radius, nc along each face. One closed skin from the trailing edge round the nose and back, and the face of the tip.
 * -> { pos, nrm, uv, part: +1 / -1 face (bladeAt), 2 tip, idx, light?: per vertex the share of the light from the front that gets here (occlusion()) }
 */
export function bladeMesh({ nr = 40, nc = 16, a0 = 0, k = 1, occlusion: O = null, r1 = FAN.tipR } = {}) {
  const M = mesh(), C = chordSteps(nc), L = [...C.slice(1).reverse().map(c => [c, 1]), [0, 1], ...C.slice(1).map(c => [c, -1])], w = L.length, rows = Array.from({ length: nr + 1 }, (_, i) => mix(FAN.r0, r1, i / nr)); if (O) M.light = [];
  for (const r of rows) for (const [c, side] of L) { const p = bladeAt(r, c, side, k); pt(M, p.s, r, p.a + a0, p.n, c, (r - FAN.r0) / (FAN.tipR - FAN.r0), side); if (O) M.light.push(O.at(r, c, c === 0 ? 0 : side)); }
  for (let i = 0; i < nr; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j; M.idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  const t0 = M.pos.length / 3; for (const [c, side] of L) { const p = bladeAt(r1, c, side, k); pt(M, p.s, r1, p.a + a0, [0, 1, 0], c, 1, 2); if (O) M.light.push(O.at(r1, c, 1) * 0.5); } for (let j = 0; j < nc; j++) { const a = t0 + j, b = t0 + w - 1 - j; M.idx.push(a, b, a + 1); if (j < nc - 1) M.idx.push(a + 1, b, b - 1); }
  for (const q in M) if (!M[q].length) delete M[q]; return M;
}
/** all blades; o as bladeMesh */
export function fanMesh(o = {}) { const M = mesh(), n = o.blades || FAN.blades; for (let b = 0; b < n; b++) { const B = bladeMesh({ ...o, a0: b / n * TAU }), v = M.pos.length / 3; for (const q of ['pos', 'nrm', 'uv', 'part']) for (const x of B[q]) M[q].push(x); if (B.light) { M.light ||= []; M.light.push(...B.light); } for (const i of B.idx) M.idx.push(i + v); } return M; }
/** a surface of revolution from a profile [[s, r], ..]; out: +1 its outside is seen, -1 its inside; uv = [s, r], part */
export function lathe(M, prof, { seg = 96, out = 1, part = 0, crease = 40 } = {}) {
  const dir = prof.slice(1).map((q, i) => { const a = q[0] - prof[i][0], b = q[1] - prof[i][1], l = Math.hypot(a, b) || 1; return [-b / l * out, a / l * out]; }), join = (A, B) => { if (!A) return B; if (!B || A[0] * B[0] + A[1] * B[1] < Math.cos(crease * DEG)) return null; const x = A[0] + B[0], y = A[1] + B[1], l = Math.hypot(x, y); return [x / l, y / l]; };
  for (let i = 0; i < prof.length - 1; i++) { const nA = join(dir[i - 1], dir[i]) || dir[i], nB = join(dir[i + 1], dir[i]) || dir[i], b = M.pos.length / 3; for (let j = 0; j <= seg; j++) { const a = j / seg * TAU; for (const [q, n] of [[prof[i], nA], [prof[i + 1], nB]]) pt(M, q[0], q[1], a, [n[0], n[1], 0], q[0], q[1], part); } for (let j = 0; j < seg; j++) { const a = b + j * 2; M.idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } return M;
}
/** a finer outline through the points of a profile */
export function fine(prof, n) { const L = [0]; for (let i = 1; i < prof.length; i++) L.push(L[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1])); const f = spline(L, prof.map(q => q[0])), g = spline(L, prof.map(q => q[1])), T = L[L.length - 1]; return Array.from({ length: n + 1 }, (_, i) => { const l = T * (i / n) ** 1.5; return [f(l), Math.max(0, g(l))]; }); }
export const PART = { spinner: 10, ring: 11, platform: 12, liner: 13, screws: 14, strip: 15, shell: 16, lip: 17 };
/** spinner, ring and platforms */
export function hubMesh({ seg = 128, rows = 28, platform = true } = {}) { const M = mesh(); lathe(M, fine(HUB.spinner, rows), { seg, part: PART.spinner }); lathe(M, [HUB.edge, [HUB.edge[0] + 0.006, HUB.edge[1] - 0.006], HUB.ring[0]], { seg, part: PART.ring }); lathe(M, HUB.ring, { seg, part: PART.ring }); if (platform) lathe(M, HUB.platform, { seg, part: PART.platform }); return M; }
/** the inside of the inlet from the throat to the blades (behind: to the end of the strip they run in) */
export function caseMesh({ seg = 128, behind = false } = {}) { const M = mesh(); lathe(M, fine(CASE.liner, 10).map(q => q), { seg, out: -1, part: PART.liner }); lathe(M, [CASE.liner[CASE.liner.length - 1], CASE.ring[0]], { seg, out: -1, part: PART.screws }); lathe(M, CASE.ring, { seg, out: -1, part: PART.screws }); lathe(M, behind ? CASE.strip : [CASE.strip[0], [FAN.tipS, FAN.caseR]], { seg, out: -1, part: PART.strip }); return M; }
/** the lip of the inlet: a quarter of an ellipse from the throat to its front edge (radius CASE.lip), then the outline `out` [[s, r], ..] along the outside to where the paint begins; lift: m outside of that */
export function lipMesh({ out = [], seg = 128, n = 14, lift = 0 } = {}) { const [ts, tr] = CASE.throat, P = Array.from({ length: n + 1 }, (_, i) => { const t = (1 - i / n) * Math.PI / 2; return [ts * (1 - Math.cos(t)), CASE.lip - (CASE.lip - tr) * Math.sin(t)]; }).concat(out), Q = P.map(([s, r], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [s - (b[1] - a[1]) / l * lift, r + (b[0] - a[0]) / l * lift]; }); return lathe(mesh(), Q, { seg, part: PART.lip, crease: 70 }); }
/** the shell of the leading edges as a mesh */
export function shellMesh({ seg = 128, rows = 32 } = {}) { return lathe(mesh(), shellProfile(rows), { seg, part: PART.shell }); }

// ---------------------------------------------------------------- light between the blades
/**
 * How much of the light that comes in from the front reaches the faces of a blade past its two neighbours and the hub: rays from a grid of points, followed forward through the gap.
 * -> { nu, nv, open: Float32Array(2 nu nv), wall: the same for the rays that end on the casing, at(r, c, side) } (first the face seen from the front, then the other; 1 = nothing in the way)
 */
export function occlusion({ nu = 24, nv = 12, rays = 56 } = {}) {
  const cut = [], near = (r) => { const k = Math.round(r * 400); return (cut[k] ||= section(k / 400)); }, open = new Float32Array(2 * nu * nv), wall = new Float32Array(2 * nu * nv), P = FAN.pitch, D = Array.from({ length: rays }, (_, i) => { const z = Math.sqrt(1 - (i + 0.5) / rays), q = Math.sqrt(1 - z * z), a = i * 2.399963; return [q * Math.cos(a), q * Math.sin(a), z]; });   // (cosine weighted)
  for (let f = 0; f < 2; f++) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const r = mix(0.52, FAN.tipR - 0.004, i / (nu - 1)), c = mix(0.02, 0.985, j / (nv - 1)), side = f ? -1 : 1, p = bladeAt(r, c, side), S0 = sheet(r, p.s), n = p.n, h = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; let u = [n[1] * h[2] - n[2] * h[1], n[2] * h[0] - n[0] * h[2], n[0] * h[1] - n[1] * h[0]]; const l = Math.hypot(...u); u = u.map(x => x / l); const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]; let all = 0, o = 0, cs = 0;
    for (const d of D) { const e = [0, 1, 2].map(k => u[k] * d[0] + w[k] * d[1] + n[k] * d[2]); if (e[0] > -0.06) continue; all++;   // (aft: nothing comes from there)
      let hit = 0; const step = 0.03; for (let t = step; t < 1.5; t += step) { const s = p.s + e[0] * t, y = r + e[1] * t, z = e[2] * t, q = Math.hypot(y, z); if (q > FAN.caseR) { hit = 2; break; } if (q < hubR(s)) { hit = 1; break; } const S = sheet(q, s, near(q)); if (S.v < 0) break; if (S.v > 1) { hit = 1; break; } const x = (Math.atan2(z, y) + S0.a - S.a) / P; if (Math.abs(x) >= 0.97) { hit = 1; break; } } if (!hit) o++; else if (hit === 2) cs++; }
    const k = (f * nv + j) * nu + i; open[k] = all ? o / all : 0; wall[k] = all ? cs / all : 0; }
  const blur = (A) => { for (let f = 0; f < 2; f++) { const B = A.slice(f * nu * nv, (f + 1) * nu * nv), g = (i, j) => B[clamp(j, 0, nv - 1) * nu + clamp(i, 0, nu - 1)]; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) A[(f * nv + j) * nu + i] = (4 * g(i, j) + 2 * (g(i - 1, j) + g(i + 1, j) + g(i, j - 1) + g(i, j + 1)) + g(i - 1, j - 1) + g(i + 1, j - 1) + g(i - 1, j + 1) + g(i + 1, j + 1)) / 16; } }; blur(open); blur(wall);   // (the rays are few: smooth their grain away)
  const get = (A, r, c, side) => { const x = clamp((r - 0.52) / (FAN.tipR - 0.004 - 0.52)) * (nu - 1), y = clamp((c - 0.02) / 0.965) * (nv - 1), i = Math.min(nu - 2, x | 0), j = Math.min(nv - 2, y | 0), a = x - i, b = y - j, o = side < 0 ? nu * nv : 0, g = (i, j) => A[o + j * nu + i]; return mix(mix(g(i, j), g(i + 1, j), a), mix(g(i, j + 1), g(i + 1, j + 1), a), b); };
  return { nu, nv, open, wall, at: (r, c, side) => (side ? get(open, r, c, side) : 1), wallAt: (r, c, side) => (side ? get(wall, r, c, side) : 0) };
}

// ---------------------------------------------------------------- pictures
/**
 * The blade as a table for the shader of fan_ge90_glsl.js. RGBA32F, w = nu radii (r0 .. tipR), rows: nv of the share v of the axial chord, each with [angle (rad), d angle / d r, d angle / d s, half
 * the thickness as an angle]; then nv rows [open, wall of the face seen from the front, open, wall of the other] (occlusion()); then 2 equal rows [station of the leading edge - tipS, axial length, strip as a share v, radius of the nose (m)], then 2 equal
 * rows [sine of the blade's angle at the leading edge, at the trailing edge (in between it goes evenly with v), thickness / chord, turning (rad)], then 2 equal rows [commaTable(), 0, 0]
 */
export function fanForm({ nu = 64, nv = 32, light = occlusion() } = {}) {
  const h = 2 * nv + 6, d = new Float32Array(nu * h * 4), white = commaTable(nu).data; for (let i = 0; i < nu; i++) {
    const r = mix(FAN.r0, FAN.tipR, i / (nu - 1)), S = section(r), len = arc(S, 1)[0], e = 0.003, vs = arc(S, S.strip / S.chord)[0] / len; for (let j = 0; j < nv; j++) {
      const s = S.s + len * j / (nv - 1), q = sheet(r, s), b = S.b0 - S.kap * q.c, k = (j * nu + i) * 4, lo = Math.max(FAN.r0, r - e), hi = Math.min(FAN.tipR, r + e); d[k] = q.a; d[k + 1] = (sheet(hi, s).a - sheet(lo, s).a) / (hi - lo); d[k + 2] = -Math.tan(b) / r; d[k + 3] = (j ? half(S, q.c) : noseR(S)) / Math.cos(b) / r;   // (the nose is drawn by itself)
      const m = ((nv + j) * nu + i) * 4; d[m] = light.at(r, q.c, 1); d[m + 1] = light.wallAt(r, q.c, 1); d[m + 2] = light.at(r, q.c, -1); d[m + 3] = light.wallAt(r, q.c, -1); }
    for (const j of [2 * nv, 2 * nv + 1]) { const k = (j * nu + i) * 4; d[k] = S.s - FAN.tipS; d[k + 1] = len; d[k + 2] = vs; d[k + 3] = noseR(S); }
    for (const j of [2 * nv + 2, 2 * nv + 3]) { const k = (j * nu + i) * 4; d[k] = Math.sin(S.b0); d[k + 1] = Math.sin(S.b0 - S.kap); d[k + 2] = S.thick / S.chord; d[k + 3] = S.kap; }
    for (const j of [2 * nv + 4, 2 * nv + 5]) { const k = (j * nu + i) * 4; d[k] = white[2 * i]; d[k + 1] = white[2 * i + 1]; } }
  return { w: nu, h, nu, nv, data: d };
}
/**
 * One blade spacing seen from the front, for a fan that turns too fast for single blades and a shader without the table: RGBA8, W angles x H radii (hub .. tip), row major, then the same rows averaged
 * over the angle. r: tangential part of the normal (0.5 + 0.5 n), g: depth behind the leading edges / 0.4 tipR, b: share of bare metal. blades, k: fans with another number of narrower blades
 */
export function fanMap({ blades = FAN.blades, k = 1, W = 128, H = 48, u0 = 0.3 } = {}) {
  const S4 = 4, NA = W * S4, o = new Uint8Array(W * H * 8), NC = 300, P = TAU / blades, Z = new Float32Array(NA), V = new Float32Array(NA * 3);
  for (let i = 0; i < H; i++) {
    const r = mix(u0, 1, (i + 0.5) / H) * FAN.tipR, S = section(r), put = (q, a, b, c) => { o[q] = Math.round(255 * clamp(a)); o[q + 1] = Math.round(255 * clamp(b)); o[q + 2] = Math.round(255 * clamp(c)); o[q + 3] = 255; }; Z.fill(1e9); for (let q = 0; q < NA; q++) { V[q * 3] = 0.5; V[q * 3 + 1] = 1; V[q * 3 + 2] = 0; }
    for (const side of [1, -1]) for (let j = 0; j < NC; j++) { const c = (j + 0.5) / NC, [x, y, b] = arc(S, c, k), t = half(S, c) * k * side; if (Math.sin(b) * side < 0) continue; const s = S.s + x - Math.sin(b) * t, a = S.a - (y + Math.cos(b) * t) / r, q = Math.floor((((a / P) % 1) + 1) % 1 * NA) % NA; if (s >= Z[q]) continue; Z[q] = s; V[q * 3] = 0.5 - 0.5 * Math.cos(b) * side; V[q * 3 + 1] = (s - S.s) / (0.4 * FAN.tipR); V[q * 3 + 2] = c < S.strip / S.chord ? 1 : 0; }
    const m = [0, 0, 0]; for (let x = 0; x < W; x++) { const a = [0, 0, 0]; for (let q = 0; q < S4; q++) for (let c = 0; c < 3; c++) a[c] += V[(x * S4 + q) * 3 + c] / S4; for (let c = 0; c < 3; c++) m[c] += a[c] / W; put((i * W + x) * 4, ...a); } for (let x = 0; x < W; x++) put(((H + i) * W + x) * 4, ...m);
  }
  return { w: W, h: 2 * H, data: o };
}
