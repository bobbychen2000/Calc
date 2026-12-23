// Jet bridges in detail for the apron close-range layer (quality high and ultra). The gate engine (js/live/gate_system.js) keeps everything that is a decision:
// where the rotunda stands, how long the tunnels are, where the cab, the drive columns, the stair and the cooling unit are at any moment, what is solid. This file
// draws the same bridge on the same pose: ribbed steel tunnels of growing width with end frames, lift columns that stand up past the roof, two wheel bogies, a cab with
// a ribbed drum, an open canopy and a lit inside, a service stair with treads, a glazed link with white frames on columns, a rotunda on a kerbed pad. The look is that of
// the bridges at Terminal 2 in the open-licence photograph 09 (docs/phase1/photos_credits.md: grey ribbed tunnels, white panel, glazed links) [obs, appearance only];
// every size not taken from the engine is inf. Two forms: `near` (some 25,000 triangles a bridge) and `far` (about 1,500, less than the engine's own).
import { m4, v3 } from '../math.js';
import { Kit, mat, roundPoly, bakeAO } from './gse_kit.js';
import { P, ID } from './gse_mats.js';
import { plan } from './gse_tug.js';

const RIB = mat([0.40, 0.425, 0.435], 0.5, 0.05, ID.rib, 0.19), DRUM = mat([0.235, 0.255, 0.265], 0.5, 0.05, ID.rib, 0.10), FLAT = mat([0.45, 0.475, 0.48], 0.45, 0.05, ID.paint), FRAME = mat([0.36, 0.38, 0.39], 0.48, 0.1, ID.paint), POST = mat([0.20, 0.215, 0.23], 0.48, 0.1, ID.paint), ROOF = mat([0.44, 0.455, 0.46], 0.6, 0.05, ID.paint), LINK = mat([0.54, 0.55, 0.55], 0.45, 0.05, ID.paint), BEAM = mat([0.21, 0.225, 0.24], 0.55, 0.1, ID.paint), CONC = mat([0.33, 0.32, 0.30], 0.92, 0, ID.paint), GRATE = mat([0.07, 0.073, 0.077], 0.6, 0.5, ID.tread), LINER = mat([0.44, 0.44, 0.42], 0.7, 0, ID.plain), CARPET = mat([0.06, 0.065, 0.075], 0.95, 0, ID.cloth), GLOW = mat([1.0, 0.88, 0.70], 0.5, 0, ID.plain, 0.55);
const TUN = (w) => mat([0.02, 0.022, 0.022], 0.05, 0, ID.tunnel, w), CANOPY = mat([0.20, 0.195, 0.185], 0.85, 0, ID.canvas);
export const CANOPY_MAT = CANOPY, NECK_MAT = FLAT;
// boards on the outer tunnel, as they hang on bridges at Chinese airports: a printed picture of the city with a welcome, or painted panels with a stripe; no firm, no brand, nothing copied [inf]
const BOARD = [[[0.62, 0.62, 0.61], [0.40, 0.03, 0.03]], [[0.60, 0.61, 0.62], [0.03, 0.10, 0.30]], [[0.58, 0.60, 0.61], [0.02, 0.20, 0.23]], null].map(c => c && c.map(x => mat(x, 0.35, 0, ID.paint)));
export const BOARDS = BOARD.length;
const PRINT = { 0: true, 1: true };
/** the board between x0 and x1, y0 and y1 on the side s, its back z from the middle: sheets of about 1.2 m that are not quite in one plane, a picture or a stripe on them, an aluminium frame, joints, streaks of dirt */
function print(k, x0, x1, y0, y1, z, s, kind, far) {
  const W = x1 - x0, H = y1 - y0, n = [0, 0, s], u = [s, 0, 0], v = [0, 1, 0], at = (a, b, g) => [s > 0 ? x0 + a : x1 - a, y0 + b, s * (z + 0.03 + g)], hs = (i) => { const q = Math.sin(i * 91.7 + kind * 13.1) * 43758.5; return q - Math.floor(q); }, pic = PRINT[kind], ink = (c, r = 0.32) => mat(c, r, 0, ID.paint), mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * Math.min(1, Math.max(0, t)));
  // dirt: runs down from the upper edge and from the screws, splashes at the foot, the sun has bleached the top
  const dirt = (a, b) => { const c = 0.5 + 0.5 * Math.sin(a * 7.3 + 1.7 * Math.sin(a * 2.9 + kind)) * Math.sin(a * 17.1 + 0.6), run = Math.pow(c, 3); return 1 - 0.20 * run * Math.pow(b / H, 0.7) - 0.10 * Math.exp(-(H - b) * 6) - 0.12 * Math.exp(-b * 5) * (0.6 + 0.4 * Math.sin(a * 5)); };
  const SKY = kind === 0 ? [[0.60, 0.55, 0.46], [0.24, 0.42, 0.55], [0.055, 0.17, 0.34]] : [[0.50, 0.60, 0.60], [0.55, 0.64, 0.64], [0.62, 0.66, 0.65]], base = (b) => (pic ? (b < 0.45 * H ? mix(SKY[0], SKY[1], b / (0.45 * H)) : mix(SKY[1], SKY[2], (b - 0.45 * H) / (0.55 * H))) : BOARD[kind][0].c);
  const nS = far ? 1 : Math.max(1, Math.round(W / 1.22)), nx = far ? 1 : 7, ny = far ? 3 : 8; for (let q = 0; q < nS; q++) { const a0 = W * q / nS, a1 = W * (q + 1) / nS, t1 = far ? 0 : (hs(q) - 0.5) * 0.030, t2 = far ? 0 : (hs(q + 40) - 0.5) * 0.022, b0 = k.nv; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = a0 + (a1 - a0) * i / nx, b = H * j / ny, d = far ? 1 : dirt(a, b), w = far ? 0 : 0.012 * Math.sin(Math.PI * 2 * i / nx + q); k.v(at(a, b, 0), v3.norm([s * (t1 + w), t2 + 0.010 * Math.cos(Math.PI * j / ny), s]), ink(base(b).map(x => x * d)), a, b); } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const e = b0 + j * (nx + 1) + i; k.triN(e, e + 1, e + nx + 2, n); k.triN(e, e + nx + 2, e + nx + 1, n); } }
  const o = (g) => at(0, 0, g), paint = (c, g = 0) => (x, y) => ink(c.map((t, i) => (t + g * (SKY[1][i] - t) * Math.max(0, 1 - y / (0.3 * H))) * (far ? 1 : dirt(x, y)))), put = (R, g, m) => k.shape(R, o(g), u, v, m), rect = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
  if (kind === 0) { // towers in two depths, one with spheres, one twisted, one with an opening at its head; the river; the welcome
    const S = H / 2.7, X = (t) => W * t, far1 = [0.16, 0.31, 0.43], near1 = [0.030, 0.085, 0.17], N = Math.floor(W / (0.42 * S)); for (let i = 0; i < N; i++) { const a = 0.03 + i * (W - 0.06) / N, w = (W - 0.06) / N * (0.75 + 0.35 * hs(i + 3)), t = S * (0.42 + 0.62 * hs(i + 9) * (0.6 + 0.6 * Math.sin(Math.PI * Math.min(1, a / W * 1.1)))); put([[a, 0.16 * S], [Math.min(W - 0.02, a + w), 0.16 * S], [Math.min(W - 0.02, a + w), t], ...(hs(i) < 0.35 ? [[a + w * 0.5, t + 0.10 * S]] : []), [a, t]], 0.004, paint(far1, 0.6)); }
    const M = far ? 5 : 11; for (let i = 0; i < M; i++) { const a = 0.04 + hs(i + 60) * (W - 0.6), w = S * (0.16 + 0.22 * hs(i + 70)), t = S * (0.30 + 0.45 * hs(i + 80)); put(rect(a, 0.10 * S, Math.min(W - 0.03, a + w), t), 0.008, paint(near1, 0.12)); }
    const cx = X(0.70), disc = (y, r) => Array.from({ length: far ? 8 : 20 }, (_, i, A = far ? 8 : 20) => [cx + r * Math.cos(2 * Math.PI * i / A), y + r * Math.sin(2 * Math.PI * i / A)]), T = paint(near1, 0.12); put([[cx - 0.035 * S, 0.1 * S], [cx + 0.035 * S, 0.1 * S], [cx + 0.028 * S, 1.45 * S], [cx + 0.006 * S, 1.55 * S], [cx, 2.02 * S], [cx - 0.006 * S, 1.55 * S], [cx - 0.028 * S, 1.45 * S]], 0.012, T); for (const [y, r] of [[0.62, 0.155], [1.20, 0.105], [1.47, 0.040]]) put(disc(y * S, r * S), 0.012, T); for (const e of [-1, 1]) put(e > 0 ? [[cx + 0.10 * S, 0.1 * S], [cx + 0.19 * S, 0.1 * S], [cx + 0.06 * S, 0.60 * S], [cx + 0.02 * S, 0.58 * S]] : [[cx - 0.19 * S, 0.1 * S], [cx - 0.10 * S, 0.1 * S], [cx - 0.02 * S, 0.58 * S], [cx - 0.06 * S, 0.60 * S]], 0.012, T);
    { const a = X(0.82), w = 0.30 * S; put([[a, 0.1 * S], [a + w, 0.1 * S], [a + w * 0.93, 1.0 * S], [a + w * 0.72, 1.72 * S], [a + w * 0.40, 1.83 * S], [a + w * 0.16, 1.2 * S]], 0.012, T); const b = X(0.90); put([[b, 0.1 * S], [b + w * 0.9, 0.1 * S], [b + w * 0.80, 1.30 * S], [b + w * 0.62, 1.58 * S], [b + w * 0.54, 1.58 * S], [b + w * 0.52, 1.38 * S], [b + w * 0.34, 1.38 * S], [b + w * 0.32, 1.58 * S], [b + w * 0.24, 1.58 * S], [b + w * 0.12, 1.20 * S]], 0.012, T); }
    put(rect(0.0, 0.0, W, 0.13 * S), 0.014, paint([0.10, 0.23, 0.33])); if (!far) for (let i = 0; i < 26; i++) { const a = hs(i + 100) * (W - 0.7), b = 0.012 + 0.10 * S * hs(i + 130), l = 0.15 + 0.4 * hs(i + 160); put([[a, b], [a + l, b + 0.002], [a + l * 0.9, b + 0.010], [a + l * 0.1, b + 0.009]], 0.018, paint([0.48, 0.50, 0.46])); }
    if (!far) { const h = Math.min(0.44 * S, 0.40 * W / 6), t = W * 0.045, y = H - 0.30 * S - h; k.text('上海欢迎您', at(t, y, 0.016), u, v, h, ink([0.66, 0.67, 0.66]), { gap: 0.10 }); k.text('WELCOME TO SHANGHAI', at(t, y - 0.36 * S, 0.016), u, v, h * 0.42, ink([0.62, 0.63, 0.62]), { gap: 0.12 }); put(rect(t, y - 0.14 * S, t + h * 2.4, y - 0.12 * S), 0.016, paint([0.52, 0.05, 0.04])); }
  } else if (kind === 1) { // calm bands of water and light, the city's name
    const n = far ? 8 : 40, B = [[0.30, 0.46, 0.50, 0.24], [0.44, 0.24, 0.40, 0.43], [0.28, 0.035, 0.22, 0.29], [0.13, 0.020, 0.12, 0.19]]; B.forEach(([y, ...c], i) => { const f = (a) => H * (y + (0.10 - 0.015 * i) * Math.sin(a / W * 5.2 + i * 1.3) + 0.04 * Math.sin(a / W * 11 + i * 2.1)), R = []; for (let q = 0; q <= n; q++) R.push([W * q / n, Math.max(0.02, f(W * q / n))]); for (let q = 0; q < n; q++) put([[R[q][0], 0], [R[q + 1][0], 0], R[q + 1], R[q]], 0.004 * (i + 1), paint(i === 0 ? [0.36, 0.50, 0.54] : i === 1 ? [0.16, 0.36, 0.42] : c)); });
    if (!far) { const h = 0.24 * H, t = W * 0.60; k.text('上海', at(t, H * 0.62, 0.020), u, v, h, ink([0.03, 0.11, 0.18]), { gap: 0.14 }); k.text('SHANGHAI', at(t, H * 0.62 - h * 0.46, 0.020), u, v, h * 0.26, ink([0.03, 0.11, 0.18]), { gap: 0.30 }); }
  } else { put(rect(0.0, 0.03, W, 0.03 + 0.17 * H), 0.004, paint(BOARD[kind][1].c)); put(rect(0.0, 0.05 + 0.17 * H, W, 0.05 + 0.19 * H), 0.004, paint(BOARD[kind][1].c)); }
  if (far) return; const J = 0.022, bar = (a, b, c, d, g0, g1, m) => { const p = at(a, b, g0), q = at(c, d, g1); k.box([Math.min(p[0], q[0]), p[1], Math.min(p[2], q[2])], [Math.max(p[0], q[0]), q[1], Math.max(p[2], q[2])], m, 0.006); }; for (let q = 1; q < nS; q++) put(rect(W * q / nS - 0.005, 0, W * q / nS + 0.005, H), J, P.hole);
  bar(-0.03, -0.03, W + 0.03, 0.03, -0.035, 0.034, P.alu); bar(-0.03, H - 0.03, W + 0.03, H + 0.03, -0.035, 0.034, P.alu); bar(-0.03, 0, 0.03, H, -0.035, 0.034, P.alu); bar(W - 0.03, 0, W + 0.03, H, -0.035, 0.034, P.alu); bar(0.02, 0.02, W - 0.02, H - 0.02, -0.03, -0.004, P.greyL);
}

const wall = (k, x0, x1, y0, y1, z, s, m) => { const A = [x0, y0, z], B = [x1, y0, z], C = [x1, y1, z], D = [x0, y1, z], uv = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; if (s > 0) k.quad(A, B, C, D, m, uv); else k.quad(B, A, D, C, m, [uv[1], uv[0], uv[3], uv[2]]); };
/** one telescoping tunnel section: length L, width w, height h, floor on y = 0; i of n; board: the panel's index or null; col: where the lift columns hold it (x from its start) */
export function section(L, w, h, i, n, board, col, far) {
  const k = new Kit(), hw = w / 2, outer = i === n - 1, r = far ? 0 : 0.05;
  for (const s of [-1, 1]) wall(k, 0, L, 0.02, h - 0.08, s * hw, s, RIB);
  k.box([0, h - 0.14, -hw - 0.05], [L, h, hw + 0.05], ROOF, r, ''); k.box([0, -0.24, -hw + 0.05], [L, 0.03, hw - 0.05], BEAM, far ? 0 : 0.02);
  // portal frames at both ends
  for (const x of [0.02, L - 0.20]) { k.box([x, -0.16, -hw - 0.10], [x + 0.18, h + 0.09, -hw + 0.02], FRAME, r * 0.5); k.box([x, -0.16, hw - 0.02], [x + 0.18, h + 0.09, hw + 0.10], FRAME, r * 0.5); k.box([x, h - 0.02, -hw - 0.10], [x + 0.18, h + 0.09, hw + 0.10], FRAME, r * 0.5); k.box([x, -0.18, -hw - 0.10], [x + 0.18, 0.0, hw + 0.10], FRAME, r * 0.5); }
  if (far) { if (board != null && BOARD[board] && col > 3.2) for (const s of [-1, 1]) if (PRINT[board]) print(k, 0.42, col - 0.55, 0.08, h - 0.2, hw + 0.045, s, board, true); else { const z = s * (hw + 0.045); wall(k, 0.5, col - 0.6, 0.12, h - 0.2, z, s, BOARD[board][0]); wall(k, 0.5, col - 0.6, 0.12, 0.12 + 0.22 * h, z + s * 0.01, s, BOARD[board][1]); } return k; }
  // chords, posts between them, floor beams, cable tray, roof seams
  for (const s of [-1, 1]) { const zz = (a, b) => s > 0 ? [a, b] : [-b, -a], bx = (x0, x1, y0, y1, a, b, m, q = 0.012) => { const [z0, z1] = zz(a, b); k.box([x0, y0, z0], [x1, y1, z1], m, q); };
    bx(0.2, L - 0.2, -0.10, 0.10, hw - 0.03, hw + 0.075, FRAME, 0.02); bx(0.2, L - 0.2, h - 0.17, h - 0.02, hw - 0.03, hw + 0.075, FRAME, 0.02);
    const np = Math.max(2, Math.round(L / 2.4)); for (let j = 1; j < np; j++) { const x = L * j / np; bx(x - 0.035, x + 0.035, 0.1, h - 0.17, hw - 0.01, hw + 0.045, FRAME, 0.008); }
    if (outer && s > 0) { k.tube([[0.3, -0.30, hw - 0.12], [L * 0.5, -0.33, hw - 0.12], [L - 0.4, -0.30, hw - 0.12]], 0.03, P.black, 6); bx(0.3, L - 0.3, h + 0.0, h + 0.10, hw - 0.34, hw - 0.16, P.galv, 0.01); }
    if (board != null && BOARD[board] && col > 3.2) { print(k, 0.42, col - 0.55, 0.08, h - 0.2, hw + 0.07, s, board, false); for (let x = 0.9; x < col - 0.8; x += 1.22) for (const y of [0.35, h - 0.5]) bx(x - 0.04, x + 0.04, y - 0.03, y + 0.03, hw, hw + 0.07, P.dsteel, 0.004); }
    // slide rail and rollers of the next section show at its mouth
    bx(-0.02, 0.24, -0.20, -0.08, hw - 0.20, hw - 0.02, P.dsteel, 0.02); }
  for (let x = 0.9; x < L - 0.4; x += 1.15) k.box([x - 0.05, -0.36, -hw + 0.08], [x + 0.05, -0.23, hw - 0.08], BEAM, 0.01);
  for (const z of [-hw * 0.55, hw * 0.55]) k.box([0.1, -0.42, z - 0.06], [L - 0.1, -0.22, z + 0.06], BEAM, 0.012);
  for (let x = 1.2; x < L - 0.6; x += 1.2) k.box([x - 0.012, h - 0.003, -hw + 0.02], [x + 0.012, h + 0.028, hw - 0.02], ROOF, 0.006);
  if (i === 0) { k.at(m4.translate(L * 0.35, h, 0.3), () => { k.box([-0.55, 0, -0.45], [0.55, 0.32, 0.45], P.greyL, 0.03); k.move(0, 0.32, 0, () => k.lathe([[0.3, 0], [0.3, 0.05], [0.27, 0.06, P.black], [0, 0.06, P.black]], 16, P.greyL)); }); }
  return k;
}
/** what hangs on the outer tunnel at its lift point (y = 0 its floor): outer posts up past the roof, cross heads, beam; w, h: width and height of the tunnel */
export function driveUp(w, h, far) {
  const k = new Kit(), z0 = w / 2 + 0.33, low = -1.70;
  k.both((k) => {
    k.box([-0.19, low, z0 - 0.17], [0.19, h + 0.72, z0 + 0.17], POST, far ? 0 : 0.03); k.box([-0.27, h + 0.70, z0 - 0.25], [0.27, h + 0.80, z0 + 0.25], POST, far ? 0 : 0.02); k.box([-0.10, h + 0.80, z0 - 0.10], [0.10, h + 1.02, z0 + 0.10], P.grey, far ? 0 : 0.02);
    if (!far) { k.box([-0.21, low + 0.02, z0 - 0.19], [0.21, low + 0.14, z0 + 0.19], P.yellowD, 0.015); k.box([-0.05, 0.1, z0 - 0.30], [0.05, h - 0.2, z0 - 0.16], FRAME, 0.01); k.tube([[-0.1, -0.35, z0 - 0.45], [-0.36, -0.95, z0 - 0.42], [-0.42, -1.35, z0 - 0.30], [-0.30, -1.62, z0 - 0.12], [-0.18, -1.50, z0 - 0.05]], 0.022, P.hoseK, 6); k.box([-0.22, -0.30, z0 - 0.24], [0.22, -0.05, z0 + 0.2], P.dsteel, 0.02); }
  });
  k.box([-0.22, -0.62, -z0], [0.22, -0.28, z0], BEAM, far ? 0 : 0.03); return k;
}
/** what stands on the ground below it: inner posts, axle beam, control box */
export function driveLow(w, far) {
  const k = new Kit(), z0 = w / 2 + 0.33;
  k.both((k) => { k.box([-0.125, 0.96, z0 - 0.115], [0.125, 3.2, z0 + 0.115], P.steel, far ? 0 : 0.02); k.box([-0.55, 0.62, z0 - 0.19], [0.55, 0.98, z0 + 0.19], BEAM, far ? 0 : 0.05); if (!far) { k.rod([0.05, 1.0, z0 - 0.23], [0.05, 2.9, z0 - 0.23], 0.05, P.chrome, 10); k.box([-0.04, 0.96, z0 - 0.30], [0.14, 1.30, z0 - 0.16], P.grey, 0.02); } });
  k.box([-0.13, 0.70, -z0], [0.13, 0.92, z0], BEAM, far ? 0 : 0.03);
  if (!far) { k.box([-0.25, 1.02, z0 + 0.18], [0.25, 1.74, z0 + 0.36], P.greyL, 0.03); k.box([-0.17, 1.12, z0 + 0.355], [0.17, 1.66, z0 + 0.375], P.yellow, 0.01); k.box([0.12, 1.56, z0 + 0.37], [0.19, 1.63, z0 + 0.40], P.red, 0.01); }
  return k;
}
/** one bogie, x along its wheels */
export function bogie(far) {
  const k = new Kit(), seg = far ? 10 : 18, W = { seg, rim: 0.52, tyre: P.tyre, metal: P.rimG, hub: P.hub, lugs: far ? 0 : 6, dish: 0.2 };
  k.box([-0.62, 0.40, -0.13], [0.62, 0.70, 0.13], BEAM, far ? 0 : 0.03); for (const x of [-0.56, 0.56]) if (far) { k.drumWheel(x, 0.26, 0.45, 0.26, 1, P.tyre, P.rimG); k.drumWheel(x, -0.26, 0.45, 0.26, -1, P.tyre, P.rimG); } else { k.wheel(x, 0.26, 0.45, 0.26, 1, W); k.wheel(x, -0.26, 0.45, 0.26, -1, W); }
  if (!far) { k.tube([[-1.12, 0.30, 0], [-1.12, 0.30, 0.46], [1.12, 0.30, 0.46], [1.12, 0.30, -0.46], [-1.12, 0.30, -0.46], [-1.12, 0.30, 0]], 0.028, P.yellow, 7); for (const x of [-1.12, 1.12]) k.rod([x * 0.55, 0.52, 0], [x, 0.30, 0], 0.022, P.yellow, 6); } return k;
}
/** pre-conditioned-air unit under the tunnel with its coil of yellow hose; y = 0 its top */
export function pca(basket, far) {
  const k = new Kit(); if (far) { k.box([-0.6, -1.36, -1.15], [0.6, -0.06, 1.15], P.greyL, 0); k.box([-0.5, -2.0, -0.5], [0.5, -1.4, 0.5], P.hose, 0); return k; } k.box([-0.6, -1.36, -1.15], [0.6, -0.06, 1.15], P.greyL, 0.04); for (const s of [-1, 1]) { const z = s * 1.153; wall(k, -0.48, 0.48, -1.1, -0.4, z, s, P.hole); for (let i = 0; i < 9; i++) k.box([-0.48, -1.08 + i * 0.076, s > 0 ? 1.15 : -1.172], [0.48, -1.045 + i * 0.076, s > 0 ? 1.172 : -1.15], P.greyL, 0.004); }
  for (const x of [-0.603, 0.603]) for (let i = 0; i < 2; i++) { const z = -0.55 + i * 1.1, A = [x, -1.2, z - 0.42], B = [x, -1.2, z + 0.42], C = [x, -0.25, z + 0.42], D = [x, -0.25, z - 0.42]; if (x > 0) k.quad(B, A, D, C, P.grey); else k.quad(A, B, C, D, P.grey); }
  for (const x of [-0.45, 0.45]) for (const z of [-0.9, 0.9]) k.rod([x, -0.08, z], [x, 0.14, z], 0.03, P.dsteel, 6);
  if (basket) for (let i = 0; i < 4; i++) { const y = -1.50 - i * 0.12, R = 0.50 - 0.03 * (i % 2), n = 20; k.tube(Array.from({ length: n + 1 }, (_, j) => [R * Math.cos(2 * Math.PI * j / n), y, R * Math.sin(2 * Math.PI * j / n)]), 0.075, P.hose, 7); }
  if (basket) { k.box([-0.62, -2.02, -0.62], [0.62, -1.97, 0.62], P.galv, 0.01); for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) k.rod([x, -2.0, z], [x, -1.3, z], 0.018, P.galv, 6); }
  return k;
}
/** the cab at the pivot, x towards the aircraft: ribbed drum, body from -1.6 to fr, roof, open front with its canopy when `open` (the closure itself is the engine's shape once it is out) */
export const BEACON = [-0.9, 3.38, 1.3];
export function cab(fr, open, far, moving = false) {
  const k = new Kit(), W = 1.8, R = 1.58, b = -1.52, seg = far ? 14 : 30, wt = 0.09;
  // drum: the part that turns against the tunnel
  { const a0 = far ? 0 : 0.30 * Math.PI, u = R; const n = seg, v0 = []; for (let i = 0; i <= n; i++) { const a = a0 + (2 * Math.PI - 2 * a0) * i / n + 0; v0.push(a); } for (let i = 0; i < n; i++) { const A = v0[i], B = v0[i + 1], p = (a, y) => [R * Math.cos(a), y, R * Math.sin(a)], na = [Math.cos(A), 0, Math.sin(A)], nb = [Math.cos(B), 0, Math.sin(B)], q = [k.v(p(A, 0), na, DRUM, A * u, 0), k.v(p(B, 0), nb, DRUM, B * u, 0), k.v(p(B, 2.98), nb, DRUM, B * u, 3), k.v(p(A, 2.98), na, DRUM, A * u, 3)]; k.triN(q[0], q[1], q[2], [(na[0] + nb[0]) / 2, 0, (na[2] + nb[2]) / 2]); k.triN(q[0], q[2], q[3], [(na[0] + nb[0]) / 2, 0, (na[2] + nb[2]) / 2]); } }
  k.move(0, -0.22, 0, () => k.lathe([[0, 0], [R + 0.02, 0], [R + 0.06, 0.03], [R + 0.06, 0.22], [R, 0.24]], seg, BEAM)); k.move(0, 2.96, 0, () => k.lathe([[R, 0], [R + 0.07, 0.02], [R + 0.07, 0.14], [R, 0.18], [0, 0.22]], seg, ROOF));
  // side walls with a window each, roof, floor
  for (const s of [-1, 1]) { const z = s * W, x0 = -0.55, wx0 = fr - 0.92, wx1 = fr - 0.40, wy0 = 1.02, wy1 = 2.05, zb = (d0, d1) => s > 0 ? [z + d0, z + d1] : [z - d1, z - d0];
    if (far) { wall(k, x0, fr, -0.1, 3.05, z, s, FLAT); wall(k, wx0, wx1, wy0, wy1, z + s * 0.012, s, P.black); }
    else { const bx = (a, c, y0, y1, d0, d1, m, r = 0.02) => { const [z0, z1] = zb(d0, d1); k.box([a, y0, z0], [c, y1, z1], m, r); }; bx(x0, wx0, -0.1, 3.05, -wt, 0, FLAT, 0.035); bx(wx1, fr, -0.1, 3.05, -wt, 0, FLAT, 0.035); bx(wx0 - 0.03, wx1 + 0.03, -0.1, wy0, -wt, -0.004, FLAT); bx(wx0 - 0.03, wx1 + 0.03, wy1, 3.05, -wt, -0.004, FLAT);
      bx(wx0 - 0.05, wx1 + 0.05, wy0 - 0.05, wy0 + 0.02, -0.02, 0.02, P.black, 0.01); bx(wx0 - 0.05, wx1 + 0.05, wy1 - 0.02, wy1 + 0.05, -0.02, 0.02, P.black, 0.01); bx(wx0 - 0.05, wx0 + 0.02, wy0, wy1, -0.02, 0.02, P.black, 0.01); bx(wx1 - 0.02, wx1 + 0.05, wy0, wy1, -0.02, 0.02, P.black, 0.01); wall(k, wx0, wx1, wy0, wy1, z - s * 0.03, s, TUN(3.3));
      for (const x of [x0 + 0.02, 0.36]) bx(x, x + 0.05, 0, 2.95, -0.01, 0.03, FRAME, 0.008); bx(x0, fr, -0.12, 0.10, -0.02, 0.035, FRAME, 0.015); bx(x0, fr, 2.86, 3.06, -0.02, 0.035, FRAME, 0.015); } }
  k.box([-1.0, 3.04, -W - 0.12], [fr + 0.16, 3.26, W + 0.12], ROOF, far ? 0 : 0.05); k.box([-1.2, -0.26, -W + 0.02], [fr + 0.05, 0, W - 0.02], BEAM, far ? 0 : 0.03);
  if (far && moving) k.move(-0.9, 3.26, 1.3, () => k.lathe([[0.08, 0], [0.07, 0.17], [0, 0.2]], 6, P.beaconOn));
  if (far) { if (open) { k.quad([fr, 0, W], [fr, 0, -W], [fr, 3.05, -W], [fr, 3.05, W], P.inside); canopy(k, fr, W, true); } return k; }
  // inside: liner, floor, console, ceiling light, the doorway to the tunnel
  for (const s of [-1, 1]) wall(k, 0.2, fr - 0.01, 0, 3.04, s * (W - wt - 0.004), -s, LINER);
  { const zc = W - wt; k.quad([0.2, 0.012, zc], [fr + 0.06, 0.012, zc], [fr + 0.06, 0.012, -zc], [0.2, 0.012, -zc], CARPET); k.quad([0.2, 2.62, -zc], [fr, 2.62, -zc], [fr, 2.62, zc], [0.2, 2.62, zc], LINER); k.quad([0.2, 0, 0.75], [0.2, 0, zc], [0.2, 2.62, zc], [0.2, 2.62, 0.75], LINER); k.quad([0.2, 0, -zc], [0.2, 0, -0.75], [0.2, 2.62, -0.75], [0.2, 2.62, -zc], LINER); k.quad([0.2, 2.2, -0.75], [0.2, 2.2, 0.75], [0.2, 2.62, 0.75], [0.2, 2.62, -0.75], LINER); k.quad([-1.2, 0, -0.75], [-1.2, 0, 0.75], [-1.2, 2.2, 0.75], [-1.2, 2.2, -0.75], P.inside); for (const s of [-1, 1]) wall(k, -1.2, 0.2, 0, 2.2, s * 0.75, -s, LINER); k.quad([-1.2, 2.2, -0.75], [0.2, 2.2, -0.75], [0.2, 2.2, 0.75], [-1.2, 2.2, 0.75], LINER); k.quad([-1.2, 0.01, 0.75], [0.2, 0.01, 0.75], [0.2, 0.01, -0.75], [-1.2, 0.01, -0.75], CARPET);
    for (const z of [-0.8, 0.8]) k.quad([0.5, 2.61, z - 0.12], [fr - 0.3, 2.61, z - 0.12], [fr - 0.3, 2.61, z + 0.12], [0.5, 2.61, z + 0.12], GLOW); }
  k.box([fr - 0.75, 0, -W + 0.12], [fr - 0.25, 0.98, -W + 0.62], P.greyL, 0.03); k.at(m4.mul(m4.translate(fr - 0.52, 1.0, -W + 0.36), m4.rotZ(-0.35)), () => { k.box([-0.24, 0, -0.24], [0.24, 0.05, 0.24], P.black, 0.015); k.rod([0.05, 0.05, 0], [0.05, 0.15, 0], 0.018, P.black, 6); });
  // sill: bumper, yellow edge, lamps over the door, roof rail, camera
  k.box([fr - 0.02, -0.16, -W + 0.05], [fr + 0.13, 0.03, W - 0.05], P.rubber, 0.04); k.stripes([fr + 0.052, 0.034, W - 0.12], [0, 0, -(2 * W - 0.24)], [-0.12, 0, 0], 12, P.chevY, P.chevK);
  for (const z of [-0.95, 0.95]) { k.box([fr + 0.06, 3.10, z - 0.20], [fr + 0.22, 3.24, z + 0.20], P.black, 0.02); k.quad([fr + 0.10, 3.095, z - 0.16], [fr + 0.20, 3.095, z - 0.16], [fr + 0.20, 3.095, z + 0.16], [fr + 0.10, 3.095, z + 0.16], P.lamp); }
  k.rail([[-0.85, 3.26, -W + 0.1], [0.4, 3.26, -W + 0.1]], 1.0, 0.018, P.galv); k.rail([[-0.85, 3.26, W - 0.1], [0.4, 3.26, W - 0.1]], 1.0, 0.018, P.galv); k.box([-0.5, 3.24, -0.7], [0.5, 3.62, 0.5], P.greyL, 0.04);
  k.move(-0.9, 3.26, 1.3, () => k.lathe([[0.08, 0, P.black], [0.08, 0.04, P.black], [0.068, 0.045], [0.066, 0.15], [0.045, 0.19], [0, 0.20]], 14, moving ? P.beaconOn : P.beacon));
  for (const z of [-1.2, 0, 1.2]) k.box([-0.9, -0.40, z - 0.06], [fr - 0.1, -0.24, z + 0.06], BEAM, 0.012); for (const z of [-0.7, 0.65]) k.tube(Array.from({ length: 15 }, (_, i) => { const a = Math.PI * (0.15 + 1.7 * i / 14); return [0.4 + 0.03 * i / 14, -0.62 - 0.26 * Math.cos(a) * -1, z + 0.24 * Math.sin(a)]; }), 0.022, P.hose, 6);
  // ground-power cable drum and its hook
  k.at(new Float32Array([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, -0.3, -0.52, 1.0, 1]), () => k.lathe([[0.1, -0.16], [0.26, -0.16, P.black], [0.26, -0.13, P.black], [0.2, -0.12, P.hoseK], [0.2, 0.12, P.hoseK], [0.26, 0.13, P.black], [0.26, 0.16, P.black], [0.1, 0.16]], 16, P.dsteel));
  if (open) canopy(k, fr, W, false);
  return k;
}
// the canopy folded back: hollow frames of grey canvas round the open front
function canopy(k, fr, W, far) { const n = far ? 2 : 6, d = 0.46; for (let i = 0; i < n; i++) { const x = fr + d * i / n, x1 = fr + d * (i + 1) / n + 0.01, o = i % 2 ? 0.0 : 0.045, w = 1.62 + o, t = 0.20, y1 = 2.98 + o; for (const s of [-1, 1]) { const [z0, z1] = s > 0 ? [w - t, w] : [-w, -w + t]; k.box([x, 0.05, z0], [x1, y1, z1], CANOPY, far ? 0 : 0.03); } k.box([x, y1 - t, -w + 0.05], [x1, y1 + 0.02, w - 0.05], CANOPY, far ? 0 : 0.03); } }
/** landing and flight beside the tunnel: x = down the flight's direction, y = 0 the landing; H: landing over the ground (at 40 deg, as the engine) */
export function stair(H, far) {
  const k = new Kit(), an = 40 * Math.PI / 180, run = (H - 0.05) / Math.tan(an), n = Math.max(2, Math.round(H / (far ? 0.42 : 0.21))), hw = 0.48;
  k.box([-0.65, -0.12, -0.55], [0.65, 0, 0.55], GRATE, far ? 0 : 0.012); const x0 = 0.65;
  for (const z of [-hw - 0.03, hw + 0.03]) { k.prism([[x0 - 0.05, -0.10], [x0 + run - 0.05, -H + 0.03], [x0 + run + 0.16, -H + 0.03], [x0 + run + 0.16, -H + 0.16], [x0 + 0.12, 0.03], [x0 - 0.05, 0.03]], z - 0.025, z + 0.025, P.grey, far ? 0 : 0.008); }
  for (let i = 1; i < n; i++) { const x = x0 + run * i / n, y = -H * i / n; k.box([x - 0.02, y - 0.035, -hw], [x + 0.25, y, hw], GRATE, far ? 0 : 0.006); if (!far) k.box([x + 0.235, y - 0.04, -hw], [x + 0.255, y + 0.004, hw], P.yellowD, 0.003); }
  const R = P.galv, r = far ? 0.026 : 0.019, sg = far ? 3 : 7; for (const z of [-hw - 0.05, hw + 0.05]) { const m = far ? 1 : 5, T = Array.from({ length: m + 1 }, (_, i) => [x0 + run * i / m, -H * i / m + 0.02, z]); k.rail(T, 0.98, r, R, { mid: true, seg: sg }); } k.rail([[-0.62, 0, 0.52], [-0.62, 0, -0.52]], 1.05, r, R, { seg: sg }); k.rail([[0.6, 0, 0.52], [-0.62, 0, 0.52]], 1.05, r, R, { seg: sg });
  if (!far) for (const z of [-0.42, 0.42]) k.wheel(x0 + run + 0.05, z, 0.09, 0.05, z > 0 ? 1 : -1, { seg: 12, rim: 0.5, tyre: P.rubber, metal: P.steel, lugs: 0, y: -H + 0.09 });
  return k;
}
/** the glazed link from the building to the rotunda: length L, x along it, y = 0 its floor; ends: the walls at the ends */
export function link(L, w, h, far) {
  const k = new Kit(), hw = w / 2, n = Math.max(1, Math.round(L / 2.7)), g = TUN(w - 0.2);
  for (const s of [-1, 1]) wall(k, 0, L, 0.10, h - 0.42, s * (hw - 0.08), s, g);
  k.box([0, -0.34, -hw], [L, 0.10, hw], LINK, far ? 0 : 0.03); k.box([0, h - 0.42, -hw], [L, h - 0.08, hw], LINK, far ? 0 : 0.03); k.box([-0.02, h - 0.09, -hw - 0.10], [L + 0.02, h, hw + 0.10], ROOF, far ? 0 : 0.03);
  for (let i = 0; i <= n; i++) { const x = Math.min(L - 0.09, Math.max(0.09, L * i / n)); for (const s of [-1, 1]) k.box([x - 0.075, 0.08, s > 0 ? hw - 0.10 : -hw], [x + 0.075, h - 0.40, s > 0 ? hw : -hw + 0.10], LINK, far ? 0 : 0.012, far ? (s > 0 ? 'py ny nz' : 'py ny pz') : ''); }
  if (!far) { for (const s of [-1, 1]) { const z0 = s > 0 ? hw - 0.09 : -hw + 0.05; k.box([0.1, 1.02, z0], [L - 0.1, 1.07, z0 + 0.04], LINK, 0.006); k.rod([0.1, h - 0.05, s * (hw + 0.13)], [L - 0.1, h - 0.05, s * (hw + 0.13)], 0.05, LINK, 7); } for (let x = 1.4; x < L - 1; x += 2.7) k.box([x - 0.1, -0.46, -hw + 0.1], [x + 0.1, -0.33, hw - 0.1], BEAM, 0.01); }
  return k;
}
/** a column pair under the link: y from the ground to H */
export function linkColumn(H, far) { const k = new Kit(); if (far) { for (const z of [-0.62, 0.62]) k.move(0, 0, z, () => k.lathe([[0.19, 0], [0.19, H - 0.2]], 8, LINK)); k.box([-0.22, H - 0.34, -1.12], [0.22, H - 0.02, 1.12], LINK, 0); return k; } for (const z of [-0.62, 0.62]) { k.move(0, 0, z, () => k.lathe([[0.34, 0.0], [0.34, 0.07], [0.22, 0.10], [0.19, 0.12], [0.19, H - 0.3], [0.24, H - 0.28], [0.24, H - 0.2]], 14, LINK, { soft: 30 })); k.box([-0.4, 0, z - 0.4], [0.4, 0.035, z + 0.4], CONC, 0.01); } k.box([-0.22, H - 0.34, -1.12], [0.22, H - 0.02, 1.12], LINK, 0.03); return k; }
/** rotunda: pad with warning kerb, pedestal, drum of radius R with its floor at Hr, roof */
export function rotunda(R, Hr, far) {
  const k = new Kit(), seg = far ? 16 : 36, ro = Math.min(2.05, R - 0.15);
  k.lathe([[0, 0.17], [ro - 0.03, 0.17], [ro, 0.15], [ro, 0]].reverse(), seg, CONC, { soft: 50 }); { const n = far ? 9 : 26; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, b = 2 * Math.PI * (i + 0.5) / n, c = 2 * Math.PI * (i + 1) / n, rr = ro + 0.004, q = (t, y) => [rr * Math.cos(t), y, rr * Math.sin(t)], sl = 0.06; k.quad(q(b, 0.01), q(a, 0.01), q(a + sl, 0.15), q(b + sl, 0.15), P.chevY); k.quad(q(c, 0.01), q(b, 0.01), q(b + sl, 0.15), q(c + sl, 0.15), P.chevK); } }
  k.lathe([[0.86, 0.17], [0.86, 0.26], [0.64, 0.30], [0.60, 0.50], [0.60, Hr - 0.75], [0.95, Hr - 0.36], [R - 0.12, Hr - 0.30], [R - 0.05, Hr - 0.26]].filter((q, i) => !far || i > 3), far ? 10 : 24, FRAME, { soft: 35 }); if (!far) for (let i = 0; i < 10; i++) { const a = 2 * Math.PI * i / 10; k.move(0.74 * Math.cos(a), 0.26, 0.74 * Math.sin(a), () => k.lathe([[0.035, 0], [0.035, 0.05], [0, 0.05]], 6, P.dsteel)); }
  { const p = (a, y, r) => [r * Math.cos(a), y, r * Math.sin(a)]; for (let i = 0; i < seg; i++) { const a = 2 * Math.PI * i / seg, b = 2 * Math.PI * (i + 1) / seg, na = [Math.cos(a), 0, Math.sin(a)], nb = [Math.cos(b), 0, Math.sin(b)], y0 = Hr - 0.26, y1 = Hr + 3.0, q = [k.v(p(a, y0, R), na, RIB, a * R, 0), k.v(p(b, y0, R), nb, RIB, b * R, 0), k.v(p(b, y1, R), nb, RIB, b * R, 3), k.v(p(a, y1, R), na, RIB, a * R, 3)], o = [na[0] + nb[0], 0, na[2] + nb[2]]; k.triN(q[0], q[1], q[2], o); k.triN(q[0], q[2], q[3], o); } }
  k.move(0, Hr, 0, () => { k.lathe([[R, -0.30], [R + 0.06, -0.28], [R + 0.06, -0.12], [R, -0.10]], seg, FRAME); k.lathe([[R, 2.96], [R + 0.09, 2.99], [R + 0.09, 3.16], [R + 0.02, 3.22], [0, 3.30]], seg, ROOF, { soft: 35 }); });
  if (!far) { k.at(m4.translate(0.9, Hr + 3.24, -0.9), () => k.box([-0.5, 0, -0.4], [0.5, 0.42, 0.4], P.greyL, 0.04)); k.box([0.70, 0.17, -0.35], [1.0, 1.75, 0.35], P.greyL, 0.03); k.box([1.0, 0.95, -0.22], [1.015, 1.5, 0.22], P.yellow, 0.004); k.tube([[0.85, 1.75, 0.1], [0.82, Hr * 0.6, 0.1], [0.75, Hr - 0.5, 0.12]], 0.04, P.black, 7); }
  return k;
}

/** the parts are built once and kept as typed arrays; emit() writes one into the engine's GeoBuf at a matrix */
const CACHE = new Map(), KEEP = 40e6; let left = Infinity, bytes = 0;   // (the parts used last, up to 40 MB: a stair has one for every 5 cm of height)
/** how many parts may still be built before part() throws NOT_YET (js/world/gse_bridge_fit.js: a bridge is prepared a part at a time) */
export const NOT_YET = { notYet: true }, budget = (n) => { left = n; };
export function part(key, f, ao = {}, far = false) {
  let D = CACHE.get(key); if (D) { CACHE.delete(key); CACHE.set(key, D); return D; } if (left <= 0) throw NOT_YET; left--; D = f().data(false); if (ao) bakeAO(D, { ground: null, dirs: far ? 12 : 22, res: far ? 40 : 72, ...ao });
  let h = 0; for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) | 0; D.sig = h; CACHE.set(key, D); bytes += D.n = D.pos.length / 3 * 52 + D.idx.length * 4;
  while (bytes > KEEP) { const [k, o] = CACHE.entries().next().value; CACHE.delete(k); bytes -= o.n; } return D;
}
export function emit(geo, D, M) {
  const n = D.pos.length / 3, ni = D.idx.length; geo.need(n, ni); const o = geo.nv, P0 = D.pos, N0 = D.nrm, X = geo.pos, N = geo.nrm; let a = 3 * o;
  for (let i = 0; i < 3 * n; i += 3, a += 3) { const x = P0[i], y = P0[i + 1], z = P0[i + 2], u = N0[i], v = N0[i + 1], w = N0[i + 2]; X[a] = M[0] * x + M[4] * y + M[8] * z + M[12]; X[a + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; X[a + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; N[a] = M[0] * u + M[4] * v + M[8] * w; N[a + 1] = M[1] * u + M[5] * v + M[9] * w; N[a + 2] = M[2] * u + M[6] * v + M[10] * w; }
  geo.uv.set(D.uv, 2 * o); geo.col.set(D.col, 4 * o); geo.extra.set(D.extra, 4 * o); const I = geo.idx, J = D.idx; let b = geo.ni; for (let i = 0; i < ni; i++) I[b++] = J[i] + o; geo.nv = o + n; geo.ni = b; geo.lay = Math.imul(geo.lay ^ D.sig, 0x01000193) ^ n;
}
