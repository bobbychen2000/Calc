// A towbarless push-back tractor of the class used for wide-body aircraft: low, U-shaped, the nose wheels stand in a cradle between two arms [inf: overall size
// 9.1 x 4.5 x 2.2 m as such tractors have (maker's sheets of that class: 9.2-9.5 x 4.5-4.6 x 1.8-2.3 m); form, colours and fittings are generic, no make is copied].
// x = 0: the nose-wheel axle in the cradle, x forward = away from the aircraft, z right.
import { Kit, roundPoly } from './gse_kit.js';
import { P } from './gse_mats.js';

export const TUG_SIZE = { len: 9.1, w: 4.5, h: 2.2, front: 6.05, rear: -3.05, src: 'inf' };
const arch = (x, r, y0, n = 9) => { const a0 = Math.asin(Math.min(0.99, y0 / r)); const o = []; for (let i = 0; i <= n; i++) { const a = Math.PI - a0 - (Math.PI - 2 * a0) * i / n; o.push([x + r * Math.cos(a), Math.max(0.02, r * Math.sin(a))]); } return o; };
// plan(k, P, y0, y1): a shape in plan ([x, z], any order) drawn up from y0 to y1
const RX = new Float32Array([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
export const plan = (k, Q, y0, y1, m, r = 0.02, o = {}) => { let R = Q.map(p => [p[0], -p[1]]), a = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; a += p[0] * q[1] - q[0] * p[1]; } if (a < 0) R.reverse(); k.at(RX, () => k.prism(R, y0, y1, m, r, o)); };
const louvre = (k, x0, x1, y0, y1, z, n, s = 1) => { k.quad(...(s > 0 ? [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]] : [[x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]]), P.hole); for (let i = 0; i < n; i++) { const y = y0 + (y1 - y0) * (i + 0.5) / n, h = (y1 - y0) / n * 0.3; k.box([x0, y - h, Math.min(z, z + s * 0.022)], [x1, y + h, Math.max(z, z + s * 0.022)], P.body, 0.006, s > 0 ? 'nz' : 'pz'); } };

/** {body, glass}: two kits (the panes are drawn after everything else, see-through); far: the form alone, for a distance */
export function tug(far = false) {
  const k = new Kit(), g = new Kit(), seg = far ? 12 : 26, W = P.body, D = P.grey, y1 = 1.60, y2 = 1.27, zo = 2.2, fx = 1.95, fr = 0.70, rx = -2.22, rr = 0.62;
  // ---- the two arms: an inner beam and an outer skin with the wheel arches
  const top = [[rx - 0.86, y2 - 0.02], [-0.75, y2], [0.85, y1], [2.95, y1]];
  const skin = roundPoly([[rx - 0.86, 0.52], ...arch(rx, rr + 0.1, 0.5).slice(0, 1)], 0, 1);
  const outline = [...arch(rx, rr + 0.11, 0.36), ...arch(fx, fr + 0.12, 0.30), [2.95, 0.30], [2.95, y1, 0.05], [0.85, y1, 0.25], [-0.75, y2, 0.3], [rx - 0.84, y2, 0.06], [rx - 0.84, 0.42]];
  k.both((k) => {
    k.prism(roundPoly([[rx - 0.80, 0.30], [2.95, 0.30], [2.95, y1 - 0.02], [0.85, y1 - 0.02], [-0.75, y2 - 0.02], [rx - 0.80, y2 - 0.02]], 0.03, 2), 1.12, 1.60, D, 0.02);
    k.prism(outline.map(p => [p[0], p[1]]), 1.60, zo, W, far ? 0 : 0.035, { soft: 25 });
    if (!far) {
      // darker wings over the wheels, with their lip
      for (const [x, r, w0, w1, ty] of [[fx, fr + 0.12, 0.98, 1.0, y1], [rx, rr + 0.11, 0.84, 0.8, y2]]) { const A = arch(x, r, x > 0 ? 0.30 : 0.36, 12), N = A.length; for (let i = 0; i + 1 < N; i++) { const p = A[i], q = A[i + 1], o = 0.05, f = (t) => [x + (t[0] - x) * (1 + o / r), t[1] * (1 + o / r)]; const a = f(p), b = f(q); k.quad([p[0], p[1], zo + 0.018], [q[0], q[1], zo + 0.018], [b[0], b[1], zo + 0.018], [a[0], a[1], zo + 0.018], P.black); k.quad([a[0], a[1], zo + 0.018], [b[0], b[1], zo + 0.018], [b[0], b[1], zo - 0.01], [a[0], a[1], zo - 0.01], P.black); k.quad([q[0], q[1], zo + 0.018], [p[0], p[1], zo + 0.018], [p[0], p[1], 1.6], [q[0], q[1], 1.6], P.matt); } }
      // skirt between the wheels, seams, service flaps, handles, vents
      k.box([rx + 0.82, 0.24, zo - 0.10], [fx - 0.90, 0.56, zo + 0.022], P.greyL, 0.02); k.box([-0.62, 0.66, zo], [-0.45, 0.70, zo + 0.02], P.black, 0.006); k.box([0.35, 0.98, zo], [0.52, 1.02, zo + 0.02], P.black, 0.006);
      const seam = (a, b, h = 0.011) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [-d[1] / l * h / 2, d[0] / l * h / 2], z = zo + 0.0035; k.quad([a[0] - n[0], a[1] - n[1], z], [b[0] - n[0], b[1] - n[1], z], [b[0] + n[0], b[1] + n[1], z], [a[0] + n[0], a[1] + n[1], z], P.hole); };
      seam([-1.36, 0.92], [0.98, 0.92]); seam([-0.28, 0.57], [-0.28, 1.33]); seam([-1.36, 1.12], [-0.28, 1.12]); seam([0.92, 1.10], [0.92, 1.56]); seam([2.86, 0.34], [2.86, 1.55]);
      louvre(k, -0.18, 0.62, 0.66, 0.86, zo + 0.002, 4); k.box([fx - 0.05, 1.50, zo], [fx + 0.07, 1.57, zo + 0.045], P.amber, 0.015); k.box([rx - 0.05, 1.17, zo], [rx + 0.05, 1.23, zo + 0.045], P.amber, 0.015);
      // top: grating, filler caps, anti-slip strip, lashing eyes
      k.box([1.30, y1 - 0.005, 1.55], [2.65, y1 + 0.012, 2.08], P.tread, 0.004); k.move(0.98, y1, 1.85, () => k.lathe([[0.09, 0], [0.09, 0.035], [0.075, 0.045], [0, 0.045]], 14, P.black)); k.box([-2.05, y2 - 0.005, 1.3], [-0.95, y2 + 0.012, 2.1], P.tread, 0.004);
      for (const x of [-2.6, -0.4]) k.tube([[x - 0.06, y2 - 0.01, 1.22], [x - 0.05, y2 + 0.07, 1.22], [x + 0.05, y2 + 0.07, 1.22], [x + 0.06, y2 - 0.01, 1.22]], 0.012, P.steel, 6);
      // the end of the arm: lamps, a bumper block, reflector
      k.box([rx - 0.90, 0.34, 1.30], [rx - 0.80, 0.62, 2.12], P.black, 0.02); k.box([rx - 0.87, 0.80, 1.84], [rx - 0.835, 1.10, 2.10], P.black, 0.01); for (const [y, m] of [[0.86, P.redL], [0.95, P.amber], [1.04, P.lens]]) k.move(rx - 0.87, y, 1.97, (k) => k.at(new Float32Array([0, 0, 1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]), () => k.lathe([[0.038, 0], [0.036, 0.014], [0, 0.018]], 12, m)));
      k.box([rx - 0.845, 0.66, 1.2], [rx - 0.838, 0.76, 1.75], P.chevY, 0); k.stripes([rx - 0.847, 0.64, 1.18], [0, 0, 0.62], [0, 0.13, 0], 4, P.chevY, P.chevK);
    }
    k.wheel(fx, 1.90, fr, 0.50, 1, { seg, rim: 0.55, tyre: P.tyre, metal: P.rimW, hub: P.hub, lugs: far ? 0 : 10, dish: 0.42 }); k.wheel(rx, 1.93, rr, 0.46, 1, { seg, rim: 0.55, tyre: P.tyre, metal: P.rimW, hub: P.hub, lugs: far ? 0 : 10, dish: 0.42 });
    // ---- engine hood beside the cab
    k.box([2.93, 0.42, 1.05], [4.20, y1, zo], W, 0.045); k.box([2.95, 0.30, 1.05], [4.15, 0.43, zo - 0.02], D, 0.02);
    if (!far) {
      k.at(new Float32Array([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 4.2, 0, 1.62, 1]), () => { louvre(k, -0.42, 0.42, 1.18, 1.48, 0.003, 5); k.quad([-0.36, 0.52, 0.004], [0.30, 0.52, 0.004], [0.30, 1.10, 0.004], [-0.36, 1.10, 0.004], P.greyL); k.box([0.20, 0.78, 0.004], [0.26, 0.86, 0.02], P.black, 0.005); k.move(-0.45, 0, 0, () => 0); });
      louvre(k, 3.12, 4.02, 1.16, 1.46, zo + 0.002, 5); for (let i = 0; i < 9; i++) k.box([3.10 + i * 0.105, y1 - 0.004, 1.35], [3.15 + i * 0.105, y1 + 0.006, 2.0], P.hole, 0); k.quad([2.99, 1.08, zo + 0.0035], [4.16, 1.08, zo + 0.0035], [4.16, 1.091, zo + 0.0035], [2.99, 1.091, zo + 0.0035], P.hole);
      k.box([3.42, 0.62, zo], [3.72, 0.66, zo + 0.02], P.black, 0.006);
    }
  });
  // ---- body between the arms, cradle, lifting gear
  k.box([0.92, 0.32, -1.14], [2.96, 1.42, 1.14], D, 0.03); k.box([2.6, 0.42, -1.07], [3.72, 1.52, 1.07], W, 0.04); k.box([0.62, 0.16, -1.10], [0.94, 0.98, 1.10], P.greyL, 0.03);
  if (!far) {
    k.box([1.05, 1.415, -0.95], [2.5, 1.43, 0.95], P.tread, 0.004); k.box([-0.62, 0.05, -0.98], [0.64, 0.115, 0.98], P.dsteel, 0.015);
    for (const s of [-1, 1]) { k.box([-0.86, 0.12, s > 0 ? 0.10 : -0.98], [-0.62, 0.62, s > 0 ? 0.98 : -0.10], P.greyL, 0.03); k.box([-0.70, 0.30, s > 0 ? 0.95 : -1.14], [0.70, 0.60, s > 0 ? 1.14 : -0.95], P.yellowD, 0.02); k.rod([-0.75, 0.80, s * 1.02], [0.75, 0.62, s * 1.02], 0.055, P.dsteel, 10, 0.01); k.rod([-0.2, 0.735, s * 1.02], [0.72, 0.623, s * 1.02], 0.036, P.chrome, 10); k.move(0.60, 0.42, s * 0.55, () => k.box([-0.04, -0.2, -0.26], [0.04, 0.3, 0.26], P.rubber, 0.02)); k.tube([[0.9, 1.0, s * 0.85], [0.5, 1.05, s * 0.98], [0.0, 0.9, s * 1.06], [-0.5, 0.86, s * 1.06]], 0.016, P.hoseK, 6); k.tube([[0.9, 0.93, s * 0.82], [0.5, 0.97, s * 0.95], [0.1, 0.84, s * 1.06], [-0.3, 0.7, s * 1.07]], 0.016, P.hoseK, 6); }
  }
  // ---- low deck and bumper round the cab (plan), warning stripes on its edge
  const F = [[4.12, 2.18], [5.10, 2.18], [5.72, 1.22], [6.02, 1.12], [6.02, -1.12], [5.72, -1.22], [5.10, -2.18], [4.12, -2.18]], deck = [[4.12, 2.18], [5.10, 2.18], [5.74, 1.18], [5.74, -1.18], [5.10, -2.18], [4.12, -2.18]];
  plan(k, deck, 0.20, 0.34, D, 0.012); plan(k, [[5.55, 1.24], [6.0, 1.14], [6.0, -1.14], [5.55, -1.24]], 0.20, 0.46, D, 0.02);
  const band = (a, b, y0, y1, n) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), o = [-d[1] / l * 0.006, d[0] / l * 0.006]; k.stripes([a[0] + o[0], y0, a[1] + o[1]], [d[0], 0, d[1]], [0, y1 - y0, 0], n, P.chevY, P.chevK); };
  band([6.0, 1.10], [6.0, -1.10], 0.215, 0.445, far ? 7 : 9); band([5.10, 2.16], [5.72, 1.20], 0.205, 0.335, 6); band([5.72, -1.20], [5.10, -2.16], 0.205, 0.335, 6);
  if (!far) {
    k.both((k) => { k.box([4.16, 0.338, 1.02], [5.05, 0.352, 2.10], P.tread, 0.003); k.stripes([4.2, 0.205, 2.187], [0.88, 0, 0], [0, 0.13, 0], 5, P.chevY, P.chevK);
      // lamp boxes on the bumper, guard rail, mirror on its arm
      k.box([5.62, 0.46, 0.80], [5.98, 0.86, 1.14], P.black, 0.03); for (const z of [0.885, 1.045]) { k.at(new Float32Array([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 5.98, 0.74, z, 1]), () => k.lathe([[0.062, 0], [0.062, 0.012], [0.05, 0.016, P.lens], [0, 0.03, P.lens]], 14, P.black)); k.box([5.975, 0.52, z - 0.065], [5.995, 0.63, z + 0.065], z < 1 ? P.redL : P.amber, 0.01); }
      k.tube([[5.78, 0.44, 0.74], [5.86, 0.86, 0.74], [5.86, 0.93, 0.80], [5.80, 0.95, 1.16], [5.64, 0.95, 1.22], [5.58, 0.88, 1.24], [5.55, 0.34, 1.26]], 0.022, P.black, 8);
      k.tube([[4.32, 0.34, 2.10], [4.32, 1.26, 2.10], [4.38, 1.32, 2.10], [4.86, 1.32, 2.10], [4.92, 1.26, 2.10], [4.92, 0.34, 2.10]], 0.021, P.black, 8); k.rod([4.32, 0.86, 2.10], [4.92, 0.86, 2.10], 0.016, P.black, 7);
      k.tube([[4.92, 1.18, 2.10], [5.02, 1.22, 2.22], [5.05, 1.36, 2.30], [5.05, 1.48, 2.30]], 0.017, P.black, 7); k.box([5.02, 1.30, 2.18], [5.10, 1.68, 2.42], P.black, 0.03); k.quad([5.017, 1.34, 2.21], [5.017, 1.34, 2.39], [5.017, 1.64, 2.39], [5.017, 1.64, 2.21], P.chrome); k.move(5.06, 1.20, 2.32, () => k.lathe([[0, 0], [0.06, 0.02], [0.085, 0.07], [0.06, 0.11], [0, 0.12]], 12, P.black)); });
    // towing jaw, fire extinguisher, wheel chocks on their bracket, handles
    k.box([5.98, 0.30, -0.16], [6.14, 0.40, 0.16], P.red, 0.015); k.box([5.98, 0.52, -0.16], [6.14, 0.60, 0.16], P.red, 0.015); k.rod([6.08, 0.27, 0], [6.08, 0.68, 0], 0.028, P.steel, 10, 0.006); k.box([5.96, 0.26, -0.19], [6.0, 0.64, 0.19], P.red, 0.01);
    k.move(4.32, 0.36, 1.92, () => { k.lathe([[0, 0], [0.075, 0.01], [0.08, 0.03], [0.08, 0.46], [0.055, 0.53], [0.022, 0.55], [0.022, 0.60], [0, 0.61]], 14, P.red); k.tube([[0, 0.60, 0], [0.09, 0.56, 0], [0.11, 0.40, 0], [0.10, 0.18, 0.02]], 0.011, P.black, 6); });
  }
  // ---- cab: sill, doors, pillars, roof; seat, console and driver inside
  const cx0 = 3.72, cx1 = 5.62, cz = 0.98, sy = 1.02, ry = 2.05;
  k.prism(roundPoly([[cx0, 0.36], [cx1 + 0.045, 0.36], [cx1 + 0.045, 0.76], [cx1 - 0.06, sy], [cx0, sy]], 0.05, 2), -cz, cz, W, 0.035, { caps: 'both' });
  if (!far) { // its front: a grille in a dark frame, the number, a handle, a seam under the screen, a plate without a name; number and stickers on the hoods, marks of use on the arms
    const X = cx1 + 0.047, u = [0, 0, -1], v = [0, 1, 0]; k.box([X - 0.01, 0.40, -0.47], [X + 0.012, 0.60, 0.47], P.black, 0.008); for (let i = 0; i < 5; i++) k.box([X + 0.008, 0.420 + i * 0.034, -0.44], [X + 0.022, 0.436 + i * 0.034, 0.44], P.greyL, 0.003); k.text('P 12', [X + 0.001, 0.645, -0.30], u, v, 0.10, P.black); k.quad([X + 0.001, 0.655, 0.40], [X + 0.001, 0.655, 0.16], [X + 0.001, 0.725, 0.16], [X + 0.001, 0.725, 0.40], P.lens); k.quad([X + 0.0005, 0.618, 0.95], [X + 0.0005, 0.618, -0.95], [X + 0.0005, 0.626, -0.95], [X + 0.0005, 0.626, 0.95], P.hole); for (const z of [-0.78, 0.78]) k.stripes([X + 0.001, 0.655, z + 0.13], [0, 0, -0.26], [0, 0.07, 0], 2, P.chevR, P.chevW); k.tube([[5.60, 0.985, -0.62], [5.67, 1.0, -0.60], [5.67, 1.0, -0.30], [5.60, 0.985, -0.28]], 0.011, P.black, 6);
    let r = 4711; const R = () => (r = (r * 16807) % 2147483647) / 2147483647, dk = [P.dsteel, P.galv, P.wood]; for (const s of [-1, 1]) { const U = [s, 0, 0], q = s * (zo + 0.0045); k.text('P 12', [s > 0 ? 3.05 : 3.62, 0.74, q], U, v, 0.20, P.black); k.text('NO STEP', [s > 0 ? -1.95 : -1.45, 1.06, q], U, v, 0.065, P.red); k.shape([[-0.09, -0.05], [0.09, -0.05], [0, 0.105]], [2.70, 1.28, q], U, v, P.black); k.shape([[-0.062, -0.034], [0.062, -0.034], [0, 0.073]], [2.70, 1.28, q + s * 0.0015], U, v, P.chevY); k.quad(...(s > 0 ? [[1.10, 1.30, q], [1.36, 1.30, q], [1.36, 1.42, q], [1.10, 1.42, q]] : [[1.36, 1.30, q], [1.10, 1.30, q], [1.10, 1.42, q], [1.36, 1.42, q]]), P.greyL);
      for (let i = 0; i < 26; i++) { const a = -1.3 + 5.2 * R(), b = 0.30 + 0.32 * R() + (a > 2.9 ? 0.15 : a < 0.9 ? 0.25 * R() : 0), l = 0.05 + 0.30 * R() * R(), h = 0.003 + 0.008 * R(), e = (R() - 0.5) * 0.08, Z = q + s * (a > -1.4 && a + l < 1.06 && b < 0.57 ? 0.0215 : 0); if (a + l > 4.15 || (a < 2.85 && a + l > 1.1)) continue; const p = [[a, b, Z], [a + l, b + e * l, Z], [a + l * 0.97, b + e * l + h, Z], [a + l * 0.04, b + h, Z]]; k.quad(...(s > 0 ? p : [p[1], p[0], p[3], p[2]]), dk[Math.floor(R() * 3)]); } } }
  k.prism(roundPoly([[cx0 - 0.10, ry], [cx1 - 0.02, ry], [cx1 + 0.03, ry + 0.045], [cx1 - 0.12, ry + 0.12], [cx0 - 0.02, ry + 0.13], [cx0 - 0.12, ry + 0.07]], 0.03, 2), -cz - 0.05, cz + 0.05, P.yellow, 0.04);
  const ws = [[cx1 - 0.09, sy - 0.01], [cx1 - 0.24, ry + 0.01]], pil = (a, b, z0, z1, w, m = D) => k.prism([[a[0], a[1]], [a[0] + w, a[1]], [b[0] + w, b[1]], [b[0], b[1]]], z0, z1, m, 0.012);
  for (const s of [-1, 1]) { const z = (a, b) => s > 0 ? [a, b] : [-b, -a]; pil([ws[0][0] - 0.05, ws[0][1]], [ws[1][0] - 0.05, ws[1][1]], ...z(cz - 0.075, cz - 0.005), 0.075); pil([4.52, sy], [4.52, ry], ...z(cz - 0.06, cz - 0.005), 0.07); pil([cx0, sy], [cx0, ry], ...z(cz - 0.08, cz - 0.005), 0.085);
    if (!far) { k.box([cx0 + 0.02, sy - 0.012, s * cz - 0.008], [cx1 - 0.1, sy + 0.02, s * cz + 0.008], P.black, 0.004); k.box([4.60, 0.86, s > 0 ? cz : -cz - 0.02], [4.78, 0.90, s > 0 ? cz + 0.02 : -cz], P.black, 0.006); const q = s * (cz + 0.0035), L = (a, b, c, d) => { const A = [a, b, q], B = [c, b, q], C = [c, d, q], E = [a, d, q]; if (s > 0) k.quad(A, B, C, E, P.hole); else k.quad(B, A, E, C, P.hole); }; L(4.50, 0.44, 4.511, sy); L(5.40, 0.44, 5.411, sy); L(4.5, 0.44, 5.41, 0.451); } }
  k.box([cx0 + 0.02, 0.60, -cz + 0.05], [cx1 - 0.14, 0.66, cz - 0.05], P.inside, 0);
  if (!far) {
    k.box([cx1 - 0.42, 0.66, -0.75], [cx1 - 0.13, 1.08, 0.75], P.inside, 0.05); k.box([4.10, 0.66, -0.18], [4.60, 0.98, 0.34], P.seat, 0.05); k.at(new Float32Array([0.97, 0.24, 0, 0, -0.24, 0.97, 0, 0, 0, 0, 1, 0, 4.13, 0.95, 0.08, 1]), () => k.box([-0.07, 0, -0.25], [0.07, 0.72, 0.25], P.seat, 0.05));
    k.at(new Float32Array([0.72, 0.69, 0, 0, -0.69, 0.72, 0, 0, 0, 0, 1, 0, 4.82, 1.30, 0.08, 1]), () => { k.tube(Array.from({ length: 13 }, (_, i) => [0.19 * Math.cos(i / 6 * Math.PI), 0, 0.19 * Math.sin(i / 6 * Math.PI)]), 0.014, P.black, 6); k.rod([0, -0.42, 0], [0, 0, 0], 0.022, P.black, 6); for (const a of [0, 2.2, 4.1]) k.rod([0, -0.02, 0], [0.18 * Math.cos(a), 0, 0.18 * Math.sin(a)], 0.011, P.black, 5); k.lathe([[0.045, -0.02], [0.05, 0], [0.03, 0.012], [0, 0.014]], 10, P.black); });
    for (const z of [-0.45, 0.35]) k.tube([[cx1 - 0.05, sy + 0.03, z], [cx1 - 0.10, sy + 0.26, z + 0.14], [cx1 - 0.145, sy + 0.52, z + 0.30]], 0.009, P.black, 5);
    // roof: amber beacon each side, work lamps, aerial
    for (const z of [-0.78, 0.78]) { k.move(3.95, ry + 0.12, z, () => k.lathe([[0.075, 0, P.black], [0.075, 0.035, P.black], [0.066, 0.04], [0.064, 0.13], [0.045, 0.165], [0, 0.172]], 14, P.beacon)); k.box([5.44, ry + 0.10, z - 0.10], [5.56, ry + 0.21, z + 0.10], P.black, 0.02); k.quad([5.562, ry + 0.115, z + 0.085], [5.562, ry + 0.115, z - 0.085], [5.562, ry + 0.195, z - 0.085], [5.562, ry + 0.195, z + 0.085], P.lens); }
    k.rod([3.9, ry + 0.12, 0.2], [3.72, ry + 0.95, 0.2], 0.006, P.black, 5); k.box([4.3, ry + 0.125, -0.3], [4.9, ry + 0.16, 0.3], P.black, 0.02);
  }
  // panes
  const G = P.glass, wx = (y) => ws[0][0] + (ws[1][0] - ws[0][0]) * (y - ws[0][1]) / (ws[1][1] - ws[0][1]) + 0.012, a = sy, b = ry - 0.01;
  g.quad([wx(a), a, cz - 0.03], [wx(a), a, -cz + 0.03], [wx(b), b, -cz + 0.03], [wx(b), b, cz - 0.03], G); g.quad([cx0 + 0.03, a, -cz + 0.05], [cx0 + 0.03, a, cz - 0.05], [cx0 + 0.03, b, cz - 0.05], [cx0 + 0.03, b, -cz + 0.05], G);
  for (const s of [-1, 1]) { const z = s * (cz - 0.02); for (const [x0, x1, t] of [[cx0 + 0.08, 4.52, 0], [4.59, 0, 1]]) { const A = [x0, a, z], B = [t ? wx(a) - 0.04 : x1, a, z], C = [t ? wx(b) - 0.04 : x1, b, z], E = [x0, b, z]; if (s > 0) g.quad(A, B, C, E, G); else g.quad(B, A, E, C, G); } }
  return { body: k, glass: g, ao: { floor: 0.45 }, riders: [['drv_push', 4.36, 0.98, 0.08]] };
}
