// Push-back tug at the nose gear while the engine has the aircraft under tow (js/live/traffic.js towOn). Off by default:
// js/live/app.js imports this module only with ?pushtug=1 (the film renderer sets it).
//
// Shape and size: Goldhofer AST-1X towbarless tractor, data sheet DSH_AST-1X_EN-imp, 09/2023 (side and front elevation):
// 374 in long, 177 in wide, wheelbase 217 in, rear overhang 43 in, deck 65 / 56 in, cab lifted 87 in, tyres 17.5-25, for the
// B777-300ER among others. The heights of the other parts were read off that drawing. Colours are generic [inferred]; the
// tractor type at this gate on the day is not known [inferred: towbarless, as in public photos of the airline's
// 777s being moved]. Narrow-bodies get the same shape at 0.78 of the size [inferred].
//
// Frame: x forward (cab end), y up, origin on the ground at the rear axle. The nose wheels stand in the open cradle, 1.8 m
// ahead of the rear axle, and the tractor points along the nose wheels: away from the aircraft, turned by the steering
// angle its own motion implies. After the release it drives off ahead and to the side [inferred].
// ?pushtugfrom=a28dc8:1794170400 keeps it at the nose from that display time (epoch s) on: coupled before the first move.
import { Geo } from '../geom.js';
import { Mesh } from '../gl.js';
import { m4 } from '../math.js';
import { inst } from '../world/gates.js';
import { TYPES } from '../aircraft/types.js';
import { antOf } from '../live/traffic.js';

const WB = 5.51, FRONT = 8.41, REAR = -1.09, HALF = 2.25, NOSE = 1.8, STEER = 62 * Math.PI / 180;
const GONE_M = 170, V_OFF = 3.0, R_OFF = 10.5;               // drive-off: metres until it is taken away, m/s, turning circle (data sheet)

export function tugGeo() {
  const g = new Geo(); const white = [0.80, 0.81, 0.81, 1], dark = [0.035, 0.036, 0.04, 1], grey = [0.22, 0.225, 0.23, 1], glass = [0.03, 0.035, 0.04, 1], amber = [0.95, 0.42, 0.03, 1], lamp = [0.85, 0.86, 0.85, 1], red = [0.5, 0.03, 0.02, 1];
  const P = [0.42, 0, 0, 0], D = [0.85, 0, 0, 0], M = [0.45, 0.75, 0, 0], GL = [0.07, 0, 0, 0], RUB = [0.92, 0, 0, 0];
  // side profile polygon (x, y), counter-clockwise seen from the left, swept from z0 to z1
  const slab = (poly, z0, z1, c, e) => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } const S = a > 0 ? poly : poly.slice().reverse();
    for (let i = 0; i < S.length; i++) { const p = S[i], q = S[(i + 1) % S.length]; g.quad([p[0], p[1], z1], [q[0], q[1], z1].map((v, k) => k === 2 ? z0 : v), [q[0], q[1], z0], [p[0], p[1], z0], c, e); g.idx.length -= 6; const b = g.nv - 4; g.pos.splice(b * 3, 12, p[0], p[1], z1, p[0], p[1], z0, q[0], q[1], z0, q[0], q[1], z1); const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0]; for (let k = 0; k < 4; k++) g.nrm.splice((b + k) * 3, 3, ...n); g.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    for (const [z, s] of [[z1, 1], [z0, -1]]) { const h = new Geo(); h.cap(S.map(p => [p[0], p[1]]), 0, c, e, true); const b = g.nv; for (let i = 0; i < h.nv; i++) { g.pos.push(h.pos[i * 3], h.pos[i * 3 + 2], z); g.nrm.push(0, 0, s); } g.col.push(...h.col); g.ext.push(...h.ext); g.uv.push(...h.uv); for (let i = 0; i < h.idx.length; i += 3) { const [i0, i1, i2] = [h.idx[i], h.idx[i + 1], h.idx[i + 2]]; const A = (u, v, w) => (h.pos[v * 3] - h.pos[u * 3]) * (h.pos[w * 3 + 2] - h.pos[u * 3 + 2]) - (h.pos[v * 3 + 2] - h.pos[u * 3 + 2]) * (h.pos[w * 3] - h.pos[u * 3]); if ((A(i0, i1, i2) > 0) === (s > 0)) g.idx.push(b + i0, b + i1, b + i2); else g.idx.push(b + i0, b + i2, b + i1); } } };
  const arch = (cx, from, to, r = 0.79, n = 14) => { const y = 0.68, d = Math.asin((y - 0.27) / r), out = []; for (let i = 0; i <= n; i++) { const a = -d + (Math.PI + 2 * d) * i / n; out.push([cx + r * Math.cos(a), y + r * Math.sin(a)]); } return out; };
  const beam = [[7.62, 0.27], [7.62, 1.09], [6.5, 1.09], [6.5, 1.66], [6.42, 1.70], [4.6, 1.70], [2.92, 1.46], [-0.70, 1.42], [-0.86, 0.27], ...arch(0).reverse(), ...arch(WB).reverse()];
  for (const s of [-1, 1]) { slab(beam, s > 0 ? 0.98 : -HALF, s > 0 ? HALF : -0.98, white, P);
    slab([[7.5, 0.24], [7.5, 0.36], [-0.8, 0.36], [-0.8, 0.24]], s > 0 ? 1.0 : -HALF - 0.012, s > 0 ? HALF + 0.012 : -1.0, dark, D);            // dark sill (it closes the arches' lower edge)
    const z = s * (HALF + 0.004), zz = (a, b) => [Math.min(a, b), Math.max(a, b)]; const pan = (x0, y0, x1, y1, c, e) => { const [a, b] = zz(z, z + s * 0.012); g.box([x0, y0, a], [x1, y1, b], c, e); };
    for (let k = 0; k < 3; k++) for (const x of [1.05, 1.78]) pan(x, 0.80 + k * 0.10, x + 0.62, 0.84 + k * 0.10, grey, D); pan(3.4, 0.95, 3.52, 1.2, grey, D); pan(4.45, 0.95, 4.57, 1.3, grey, D); pan(6.6, 0.4, 7.5, 1.02, grey, P);          // louvres, door
    for (const x of [0, WB]) { const Mx = m4.mul(m4.translate(x, 0.68, s > 0 ? HALF - 0.46 : -HALF + 0.46), m4.rotX(s > 0 ? Math.PI / 2 : -Math.PI / 2)); g.lathe([[0.36, 0.02], [0.62, 0], [0.675, 0.06], [0.68, 0.22], [0.675, 0.38], [0.62, 0.45], [0.38, 0.43]], 28, dark, RUB, Mx); g.lathe([[0.38, 0.43], [0.35, 0.34], [0.20, 0.33], [0.19, 0.40], [0.001, 0.40]], 28, lamp, [0.5, 0.2, 0, 0], Mx); }
    g.box([7.72, 1.0, s * 2.42 - 0.13], [7.80, 1.42, s * 2.42 + 0.13], dark, D); g.box([7.7, 1.38, Math.min(s * 1.2, s * 2.4)], [7.74, 1.42, Math.max(s * 1.2, s * 2.4)], dark, D);       // mirrors
    g.box([-0.86, 1.05, s * 1.6 - 0.2], [-0.78, 1.2, s * 1.6 + 0.2], red, P); }
  slab([[FRONT, 0.29], [FRONT, 0.45], [8.1, 0.5], [3.35, 0.5], [3.35, 0.27]], -0.98, 0.98, dark, D);                               // chassis between the beams, front half
  slab([[6.5, 0.5], [6.5, 1.6], [6.42, 1.64], [4.6, 1.64], [3.5, 1.45], [3.35, 1.3], [3.35, 0.5]], -0.98, 0.98, white, P);                 // engine deck
  slab([[8.41, 0.3], [8.41, 0.75], [8.2, 0.85], [7.62, 0.85], [7.62, 0.3]], -1.24, 1.24, white, P);                                    // bumper
  for (const s of [-1, 1]) for (const y of [0.55, 0.68]) for (const d of [0.92, 1.08]) g.box([8.405, y - 0.045, s * d - 0.055], [8.425, y + 0.045, s * d + 0.055], lamp, [0.15, 0, 14, 0]);
  g.box([8.41, 0.36, -0.2], [8.64, 0.55, 0.2], dark, M);                                                                                    // tow hitch
  slab([[8.3, 0.5], [8.28, 1.12], [6.62, 1.12], [6.62, 0.5]], -0.96, 0.96, white, P);                                                     // cab, lower part
  slab([[8.27, 1.12], [8.36, 2.12], [6.86, 2.12], [6.60, 1.62], [6.60, 1.12]], -0.93, 0.93, glass, GL);                                       // cab glazing
  slab([[8.50, 2.13], [8.48, 2.21], [6.90, 2.21], [6.80, 2.13]], -0.97, 0.97, white, P);                                                      // roof
  for (const s of [-1, 1]) for (const [x0, x1, t0, t1] of [[8.20, 8.28, 8.29, 8.37], [7.36, 7.44, 7.36, 7.44], [6.6, 6.68, 6.86, 6.94]]) slab([[x0, 1.1], [x1, 1.1], [t1, 2.14], [t0, 2.14]], s > 0 ? 0.90 : -0.955, s > 0 ? 0.955 : -0.90, white, P);
  g.lathe([[0.085, 2.21], [0.085, 2.33], [0.06, 2.37], [0.001, 2.375]], 14, amber, [0.3, 0, 0, 0], m4.translate(7.1, 0, 0.6));                        // beacon (not flashing)
  // cradle: side rails, the shovel ahead of the nose wheels and the gates behind them
  for (const s of [-1, 1]) g.box([0.75, 0.10, Math.min(s * 0.66, s * 0.98)], [3.36, 0.42, Math.max(s * 0.66, s * 0.98)], grey, M); slab([[2.42, 0.06], [2.62, 0.62], [3.35, 0.62], [3.35, 0.06]], -0.7, 0.7, grey, M); slab([[1.16, 0.06], [1.02, 0.42], [0.86, 0.42], [0.86, 0.06]], -0.7, 0.7, grey, M);
  return g;
}

export class PushTug {
  constructor(traffic, { from = '' } = {}) {
    this.traffic = traffic; this.from = new Map(from.split(',').filter(Boolean).map(s => { const [h, t] = s.split(':'); return [h.toLowerCase(), +t * 1000]; })); this.mesh = new Mesh(tugGeo().data());
    const up = traffic.update.bind(traffic); traffic.update = (now, dt) => { const r = up(now, dt); this.step(now, dt); return r; };
  }
  dims(tr) { const T = tr.model && TYPES[tr.model.t]; if (!T || T.xNose == null) return null; const wide = T.R > 2.3; return { T, back: T.xMain - antOf(T), s: wide ? 1 : 0.78, h: wide ? 1 : 0.7 }; }
  noseGear(d, q) { const h = [Math.sin(d.hdg), -Math.cos(d.hdg)], a = q.T.xMain - q.back - q.T.xNose; return [d.x + h[0] * a, d.z + h[1] * a]; }      // (world x, z; reported point = antenna)
  // (tr._tugDone: the push is over; without it ?pushtugfrom coupled a second tug as soon as the first was out of sight, and the 777 took off with it)
  // on the engine's own step: coupled or not, steering angle, metres driven since the release (fields of tr.disp: tugOn, tugD, tugS)
  step(now, dt) {
    if (!(dt > 0)) return; const t = this.traffic.displayTime(now);
    for (const tr of this.traffic.tracks.values()) {
      const d = tr.disp; if (!d.valid || tr.vehicle) continue; const st = tr._tug; const f0 = this.from.get(tr.hex); const want = d.ground && (this.traffic.towOn(tr, t) || (f0 != null && t >= f0 && !tr._tugDone && !(st && st.towed))); if (!want && !st) continue;
      const q = this.dims(tr); if (!q) continue; const N = this.noseGear(d, q); const S = st || (tr._tug = { x: N[0], z: N[1], on: true, towed: false, d: 0, s: 0, rel: null });
      if (want) { if (!S.on) { S.on = true; S.s = 0; } if (this.traffic.towOn(tr, t)) S.towed = true; const vx = (N[0] - S.x) / dt, vz = (N[1] - S.z) / dt, v = Math.hypot(vx, vz);
        if (v > 0.08 && v < 12) { let a = Math.atan2(vx, -vz) - d.hdg; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) > Math.PI / 2) a -= Math.sign(a) * Math.PI; a = Math.max(-STEER, Math.min(STEER, a)); S.d += (a - S.d) * (1 - Math.exp(-dt / 1.2)); }
        S.rel = [N[0], N[1], d.hdg + S.d]; }
      else { if (S.on) { S.on = false; S.s = 0; } S.s += V_OFF * Math.min(1, 0.15 + S.s / 6) * dt; if (S.s > GONE_M) { tr._tug = null; tr._tugDone = true; d.tugOn = 0; continue; } }
      S.x = N[0]; S.z = N[1]; d.tugOn = S.on ? 1 : 0.5; d.tugD = S.d; d.tugS = S.s; d.tugRX = S.rel[0]; d.tugRZ = S.rel[1]; d.tugRH = S.rel[2];
    }
  }
  /** instances at the drawn pose (tr.disp) */
  pose(tr) {
    const d = tr.disp; if (!d.valid || !d.tugOn || d.alpha < 0.5) return null; const q = this.dims(tr); if (!q) return null; let x, z, h;
    if (d.tugOn > 0.75) { [x, z] = this.noseGear(d, q); h = d.hdg + d.tugD; }
    else { const s = d.tugS, L0 = 13; x = d.tugRX; z = d.tugRZ; h = d.tugRH; const a = Math.min(1.75, Math.max(0, (s - L0) / R_OFF)), l1 = Math.min(s, L0); x += Math.sin(h) * l1; z -= Math.cos(h) * l1; const R = R_OFF; x += R * (-Math.cos(h + a) + Math.cos(h)); z += R * (-Math.sin(h + a) + Math.sin(h)); h += a; const l2 = Math.max(0, s - L0 - 1.75 * R); x += Math.sin(h) * l2; z -= Math.cos(h) * l2; }
    const f = [Math.sin(h), 0, -Math.cos(h)]; return { f, p: [x - f[0] * NOSE * q.s, 3, z - f[2] * NOSE * q.s], s: q.s, h: q.h, hdg: h };
  }
  item(now, bbox) {
    const L = []; for (const tr of this.traffic.tracks.values()) { const P = this.pose(tr); if (P) L.push(inst(m4.mul(m4.basis(P.f, [0, 1, 0], P.p), m4.scale(P.s, P.h, P.s)), [1, 1, 1, 1])); }
    this.mesh.setInstances(new Float32Array(L.flat()), L.length); return { mesh: this.mesh, prog: 'objI', bbox, castShadow: true, uniforms: { uEmissiveBoost: 1 }, shadowMaxCascade: 2 };
  }
}
export function installPushTug(traffic, gateSys, from) { const P = new PushTug(traffic, { from: from || '' }); const items = gateSys.items.bind(gateSys); gateSys.items = (now) => { const out = items(now); out.push(P.item(now, gateSys.bbox)); return out; }; gateSys.pushTug = P; return P; }
