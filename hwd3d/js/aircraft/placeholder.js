// GA placeholder aircraft (hwd3d Phase 2, P3; new file, fork map 2.9). Real models are Phase 3: these are plainly
// placeholders - sized from the dimension record (js/aircraft/ga_dims.js: FAA ACD length / span / tail height, class
// rules for the layout), shaped by class (high / low wing, tail-wheel or tricycle gear, fixed gear on singles, V- / T-tail,
// one or two spinners, rear- or wing-mounted jet engines, a rotor and skids for helicopters), in neutral colours, with
// generic windows and no registration or livery. Nothing here imitates a particular airframe.
//
//   placeholderGeo(dims, { colour }) -> { body, gear, rotor | null, lights }   pure (Node-importable): Geo data in the
//       local frame +x forward, +y up, +z right (starboard), origin = main-gear ground contact (skid centre); `lights` =
//       local light anchors {navL, navR, tail, beaconTop, beaconBot, strobeL, strobeR, landL, landR, taxi}
//   class GaAircraft  (a drawable of js/scene.js: items(camPos), lightSprites(t), commit(), visible)
//       constructor(dims, { id, colour, lodDist, shadowDist }); fields pos [x, y, z] (main-gear contact, world),
//       fwd [x, 0, z] unit, pitch, roll (rad: nose up / right wing down positive), gear 0..1, rotor (rad/s), visible,
//       selected, lightsOn {nav, beacon, strobe, landing, taxi}; T = dims; ready (Promise); dispose()
// Light anchor positions follow 14 CFR 23.1385-1401 / 25.1385 placement in general terms (red left / green right wingtip,
// white aft, anticollision on top and bottom) [inf: positions on the placeholder, not on any surveyed airframe]; their
// intensities are js/env/aircraft_lights.js (P2; Part 25 values, the Part 23 check is open there).
import { Geo } from '../geom.js';
import { m4 } from '../math.js';
import { Mesh } from '../gl.js';
import { aircraftSprites } from '../env/aircraft_lights.js';

const PAINT = { body: [0.86, 0.87, 0.89, 1], wing: [0.80, 0.81, 0.83, 1], dark: [0.16, 0.17, 0.19, 1], tyre: [0.07, 0.07, 0.08, 1], metal: [0.55, 0.56, 0.58, 1], glass: [0.12, 0.15, 0.19, 1] };
const MAT = { paint: [0.45, 0.0, 0, 0], dark: [0.6, 0.0, 0, 0], tyre: [0.9, 0.0, 0, 0], metal: [0.35, 0.8, 0, 0], glass: [0.08, 0.0, 0, 0] };

// a flat prism: polygon [[u, v], ...] (CCW seen from +w), thickness t along w, placed by matrix M (local u -> x, w -> y,
// v -> z before M, i.e. Geo.extrude's (x, z) plane)
function slab(g, poly, t, col, ext, M) {
  const s = new Geo(); s.extrude(poly, -t / 2, t / 2, col, ext, col, ext); s.cap(poly, -t / 2, col, ext, false); g.merge(s, M);
}
function box(g, c, h, col, ext, M = null) {   // centre c, half sizes h
  const s = new Geo(); s.box([c[0] - h[0], c[1] - h[1], c[2] - h[2]], [c[0] + h[0], c[1] + h[1], c[2] + h[2]], col, ext); g.merge(s, M);
}
// lathe along +x: profile [[r, x], ...] (x ascending), centred at (y, z)
function body(g, prof, y, z, col, ext, seg = 14) {
  const s = new Geo(); s.lathe(prof.map(([r, x]) => [r, x]), seg, col, ext);
  // lathe is about +y: rotate y -> x (rotZ(-90 deg): (x, y, z) -> (y, -x, z)), then place
  g.merge(s, m4.mul(m4.translate(0, y, z), m4.rotZ(-Math.PI / 2)));
}
function wheel(g, x, z, r, w, yAxle) {
  // a tyre with rounded shoulders and a metal hub, w wide, centred on z
  const s = new Geo(); s.lathe([[r * 0.62, 0], [r * 0.90, w * 0.02], [r * 0.985, w * 0.2], [r, w * 0.5], [r * 0.985, w * 0.8], [r * 0.90, w * 0.98], [r * 0.62, w]], 28, PAINT.tyre, MAT.tyre);
  s.lathe([[0.001, w * 0.16], [r * 0.5, w * 0.16], [r * 0.63, w * 0.02]], 24, PAINT.metal, MAT.metal); s.lathe([[r * 0.63, w * 0.98], [r * 0.5, w * 0.84], [0.001, w * 0.84]], 24, PAINT.metal, MAT.metal);
  g.merge(s, m4.mul(m4.translate(x, yAxle, z - w / 2), m4.rotX(Math.PI / 2)));
}

// ---- lofted shapes (2026-12-22): smooth bodies, wing sections and gear legs that reach the airframe. Proportions are class rules [inf];
// no part imitates a particular type.
const SPIN = 0.33;   // m, the spinner ahead of a nose engine's cowling (inside the type's length) [inf]
const lerp = (a, b, t) => a + (b - a) * t;
// piecewise curve through [u, value] knots with smooth (cosine) blends
function curve(K) { return (u) => { if (u <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (u <= K[i][0]) { const t = (u - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); return lerp(K[i - 1][1], K[i][1], (1 - Math.cos(Math.PI * t)) / 2); } return K[K.length - 1][1]; }; }
const blunt = (u, n, p) => u >= n ? 1 : Math.pow(Math.max(0, 1 - Math.pow(1 - u / n, 2)), p);   // a rounded nose of length n
// fuselage section laws: u = distance behind the nose / L -> { top, bot, side } half extents and yc centre offset, all / R
function hullOf(T) {
  const single = T.cls !== 'jet' && (T.engines || 1) < 2;
  if (T.cls === 'jet' || T.cls === 'twin' || T.cls === 'turboprop' && !single || T.cls === 'glider') {
    const nl = T.sub === 'airliner' ? 0.11 : T.cls === 'jet' ? 0.20 : 0.24, tl = T.sub === 'airliner' ? 0.68 : T.cls === 'jet' ? 0.60 : 0.46;
    const tail = (u) => u <= tl ? 1 : 1 - 0.86 * Math.pow((u - tl) / (1 - tl), 1.5), f = (u) => blunt(u, nl, 0.62) * tail(u);
    return { top: f, bot: f, side: f, yc: (u) => (u < nl ? -0.30 * Math.pow(1 - u / nl, 2) : 0) + (u > tl ? 0.52 * Math.pow((u - tl) / (1 - tl), 1.6) : 0), ws: [nl * 0.42, nl * 0.80], win: [nl + 0.03, tl - 0.02], single };
  }
  const tp = T.cls === 'turboprop', hi = T.wing && T.wing.pos === 'high';   // one engine in the nose: a cowling, then the windscreen up to the cabin roof
  const c0 = tp ? 0.20 : 0.17, c1 = tp ? 0.28 : 0.28, e = tp ? 0.62 : 0.45;
  return { top: curve([[0, 0.34], [0.05, 0.46], [c0, 0.55], [c1, 0.98], [e, 0.98], [e + 0.2, 0.42], [1, 0.16]]), bot: curve([[0, 0.42], [0.05, 0.72], [c0, 0.90], [e, 0.92], [1, 0.10]]),
    side: curve([[0, 0.40], [0.05, 0.74], [c0, 0.90], [c1, 0.98], [e, 0.98], [e + 0.25, 0.45], [1, 0.07]]), yc: curve([[0, 0], [e, 0], [1, 0.30]]), ws: [c0 + 0.004, c1 - 0.006], win: [c1 + 0.012, e + (hi ? 0.05 : 0.0)], single };
}
// a point and the outward normal of the hull at u, angle th from the top (starboard positive); off = metres outside the skin
function hullPt(T, H, u, th, off = 0) {
  const sp = H.single ? SPIN : 0, P = (uu, t) => { const c = Math.cos(t), q = Math.sin(t), R = T.R, v = c >= 0 ? H.top(uu) : H.bot(uu), k = 0.88;
    return [T.xMain - sp - uu * (T.L - sp), T.Hc + R * (H.yc(uu) + v * Math.sign(c) * Math.pow(Math.abs(c), k)), R * H.side(uu) * Math.sign(q) * Math.pow(Math.abs(q), k)]; };
  const p = P(u, th), d = 1e-3, a = P(Math.min(1, u + d), th), b = P(Math.max(0, u - d), th), a2 = P(u, th + 0.02), b2 = P(u, th - 0.02);
  const du = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dt = [a2[0] - b2[0], a2[1] - b2[1], a2[2] - b2[2]];
  let n = [dt[1] * du[2] - dt[2] * du[1], dt[2] * du[0] - dt[0] * du[2], dt[0] * du[1] - dt[1] * du[0]]; const l = Math.hypot(...n) || 1; n = n.map(x => x / l);
  if (n[1] * (p[1] - T.Hc - T.R * H.yc(u)) + n[2] * p[2] < 0) n = n.map(x => -x);
  return { p: [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off], n };
}
function hullPatch(g, T, H, u0, u1, t0, t1, nu, nt, off, col, ext) {
  const b = g.nv; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nt; j++) { const q = hullPt(T, H, lerp(u0, u1, i / nu), lerp(t0, t1, j / nt), off); g.vert(q.p, q.n, col, ext, [i / nu, j / nt]); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nt; j++) { const k = b + i * (nt + 1) + j; g.idx.push(k, k + nt + 1, k + 1, k + 1, k + nt + 1, k + nt + 2); }
}
// a lifting surface between two sections { le, y, z, c, t }: chord c aft of le, thickness ratio t, a rounded-nose symmetric section; vert = a fin (thickness along z)
const SEC = [[1, 0.0], [0.75, 0.55], [0.45, 0.94], [0.25, 1], [0.1, 0.78], [0.025, 0.42], [0, 0]];
function foil(g, secs, col, ext, vert = false) {
  const ring = [...SEC.map(([x, y]) => [x, y]), ...SEC.slice(1, -1).reverse().map(([x, y]) => [x, -y])], m = ring.length;
  for (let k = 0; k + 1 < secs.length; k++) { const A = secs[k], Z = secs[k + 1], b = g.nv;
    for (const S of [A, Z]) for (let i = 0; i < m; i++) { const [x, y] = ring[i], h = y * S.c * S.t / 2, pr = ring[(i + m - 1) % m], nx = ring[(i + 1) % m]; let n = [-(nx[1] - pr[1]) * S.t / 2, -(nx[0] - pr[0])];
      const sgn = y === 0 ? 0 : Math.sign(y); if (i === 0) n = [-1, 0]; else if (y === 0) n = [1, 0]; else if (n[1] * sgn < 0) n = [-n[0], -n[1]]; const l = Math.hypot(n[0], n[1]) || 1; n = [n[0] / l, n[1] / l];
      g.vert([S.le - x * S.c, S.y + (vert ? 0 : h), S.z + (vert ? h : 0)], vert ? [n[0], 0, n[1]] : [n[0], n[1], 0], col, ext, [x, k]); }
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; g.idx.push(b + i, b + m + i, b + j, b + j, b + m + i, b + m + j); } }
  const S = secs[secs.length - 1], b = g.nv, dz = vert ? [0, 1, 0] : [0, 0, Math.sign(S.z) || 1];   // the tip cap
  for (let i = 0; i < m; i++) { const [x, y] = ring[i], h = y * S.c * S.t / 2; g.vert([S.le - x * S.c, S.y + (vert ? 0 : h), S.z + (vert ? h : 0)], dz, col, ext, [x, 0]); }
  for (let i = 1; i + 1 < m; i++) g.idx.push(b, b + i, b + i + 1);
}
// a round leg / strut from a to b
function leg(g, a, b, r, col, ext, seg = 8) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1e-6, y = d.map(v => v / L), h = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let x = [h[1] * y[2] - h[2] * y[1], h[2] * y[0] - h[0] * y[2], h[0] * y[1] - h[1] * y[0]]; const lx = Math.hypot(...x); x = x.map(v => v / lx); const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  const s = new Geo(); s.cylinder(r, L, seg, col, ext, null, true); g.merge(s, new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, a[0], a[1], a[2], 1]));
}

export function placeholderGeo(T, { colour = null } = {}) {
  const B = new Geo(), Gr = new Geo(); let Ro = null;
  const cBody = colour || PAINT.body;
  const L = T.L, nose = T.xMain, tail = T.xMain - T.L, R = T.R, Hc = T.Hc;
  const lights = {};
  if (T.cls === 'heli') {
    // pod + tail boom + fin + skids + mast; rotor separate (it turns)
    const pl = 0.42 * L, px0 = nose - pl;
    body(B, [[0.05, px0], [R * 0.9, px0 + 0.15 * pl], [R, px0 + 0.5 * pl], [R * 0.85, px0 + 0.85 * pl], [0.25, nose]], Hc, 0, cBody, MAT.paint);
    body(B, [[R * 0.35, tail + 0.4], [R * 0.3, px0 + 0.1]], Hc + 0.25 * R, 0, cBody, MAT.paint, 8);
    slab(B, [[tail, Hc], [tail + 0.9, Hc], [tail + 0.5, Hc + 1.3], [tail - 0.1, Hc + 1.2]], 0.12, cBody, MAT.paint, m4.mul(m4.translate(0, 0, 0), m4.rotX(-Math.PI / 2)));
    slab(B, [[tail + 0.6, -0.9], [tail + 1.2, -0.9], [tail + 1.2, 0.9], [tail + 0.6, 0.9]], 0.06, cBody, MAT.paint, m4.translate(0, Hc + 0.2, 0));
    box(B, [px0 + 0.62 * pl, Hc + R + 0.25, 0], [0.12, 0.25, 0.12], PAINT.metal, MAT.metal);
    // windscreen band [neutral dark, no glazing detail]
    body(B, [[R * 0.55, nose - 0.32 * pl], [R * 0.62, nose - 0.18 * pl], [0.2, nose - 0.02]], Hc + 0.12, 0, PAINT.glass, MAT.glass, 12);
    const sl = T.skidLen || 2.6, st = T.track / 2;
    for (const sz of [-st, st]) { box(B, [0, 0.06, sz], [sl / 2, 0.05, 0.05], PAINT.metal, MAT.metal); for (const sx of [-sl * 0.3, sl * 0.3]) box(B, [sx, (Hc - R) * 0.5 + 0.05, sz * 0.8], [0.04, (Hc - R) * 0.5, 0.04], PAINT.metal, MAT.metal); }
    for (const sx of [-sl * 0.3, sl * 0.3]) box(B, [sx, Hc - R + 0.02, 0], [0.04, 0.04, st * 0.8], PAINT.metal, MAT.metal);
    // rotor: blades about the mast (local frame of the mast top: origin at the hub)
    Ro = new Geo(); const nb = /^(EC45|EC35|A109|A139|H60|S76|B429|B407)$/.test(T.type || '') ? 4 : 2;   // blade count [inf]
    for (let k = 0; k < nb; k++) box(Ro, [T.rotor / 4, 0, 0], [T.rotor / 4, 0.03, 0.14], PAINT.dark, MAT.dark, m4.rotY(k * 2 * Math.PI / nb));
    box(Ro, [0, 0.05, 0], [0.18, 0.1, 0.18], PAINT.metal, MAT.metal);
    Ro.hub = [px0 + 0.62 * pl, Hc + R + 0.55, 0];
    Object.assign(lights, { navL: [px0 + 0.5 * pl, Hc, -R - 0.02], navR: [px0 + 0.5 * pl, Hc, R + 0.02], tail: [tail + 0.1, Hc + 0.6, 0],
      beaconTop: [px0 + 0.4 * pl, Hc + R + 0.02, 0], beaconBot: [px0 + 0.5 * pl, Hc - R - 0.02, 0], strobeL: null, strobeR: null,
      landL: [nose - 0.1, Hc - R * 0.5, -0.2], landR: [nose - 0.1, Hc - R * 0.5, 0.2], taxi: [nose - 0.2, Hc - R * 0.6, 0] });
  } else {
    const W = T.wing, jet = T.cls === 'jet', prop = !jet;
    // fuselage: a lofted hull with windscreen and cabin windows on its skin
    const HU = hullOf(T), nSt = 52, nTh = 40, us = Array.from({ length: nSt + 1 }, (_, k) => Math.pow(k / nSt, HU.single ? 1.35 : 2.1));
    { const b0 = B.nv; for (const u of us) for (let k = 0; k <= nTh; k++) { const q = hullPt(T, HU, u, k / nTh * 2 * Math.PI); B.vert(q.p, q.n, cBody, MAT.paint, [u, k / nTh]); }
      for (let r = 0; r < nSt; r++) for (let k = 0; k < nTh; k++) { const v = b0 + r * (nTh + 1) + k; B.idx.push(v, v + nTh + 1, v + 1, v + 1, v + nTh + 1, v + nTh + 2); } }
    if (HU.single) { const x0 = nose - SPIN, r = T.R * 0.40; body(B, [[0.02, x0 - 0.01], [r, x0 + 0.005], [r * 0.98, x0 + 0.02]], Hc, 0, PAINT.dark, MAT.dark, 20);   // the cowling's front
      const rs = Math.min(0.24, T.R * 0.32); body(B, [[rs, x0], [rs * 0.96, x0 + 0.10], [rs * 0.75, x0 + 0.21], [rs * 0.4, x0 + 0.29], [0.01, nose]], Hc, 0, PAINT.metal, MAT.metal, 16); }
    const wsT = HU.single ? 1.0 : 0.95;   // windscreen: two panes with a centre post, then the side panes
    for (const sg of [1, -1]) { hullPatch(B, T, HU, HU.ws[0], HU.ws[1], sg * 0.035, sg * wsT, 8, 8, 0.012, PAINT.glass, MAT.glass);
      const [w0, w1] = HU.win, nw = T.sub === 'airliner' ? 40 : HU.single && T.cls !== 'turboprop' ? 2 : T.cls === 'twin' ? 3 : Math.max(4, Math.min(8, Math.round(L * (w1 - w0) / 1.25))), p = (w1 - w0) / nw;
      const tA = HU.single && T.cls !== 'turboprop' ? 0.62 : 0.98, tB = HU.single && T.cls !== 'turboprop' ? 1.28 : T.sub === 'airliner' ? 1.14 : 1.30, fill = T.sub === 'airliner' ? 0.5 : HU.single ? 0.86 : 0.55;
      for (let k = 0; k < nw; k++) hullPatch(B, T, HU, w0 + k * p, w0 + (k + fill) * p, sg * tA, sg * tB, 3, 4, 0.012, PAINT.glass, MAT.glass); }
    // wing: root in the hull, dihedral, a winglet on business jets and airliners [inf]
    const yW = W.pos === 'high' ? Hc + R * 0.88 : Hc - R * 0.68, le = nose - W.rootLE, hs = W.span / 2, sw = Math.tan((W.sweep || 0) * Math.PI / 180), dh = Math.tan((W.dihedral || 0) * Math.PI / 180);
    const tk = jet ? 0.12 : 0.14, wl = jet && T.sub !== 'light', hsW = wl ? hs - 0.02 * hs : hs, tipLE = le - hsW * sw, yT = yW + hsW * dh;
    for (const sg of [1, -1]) {
      const S = [{ le, y: yW, z: 0, c: W.rootC, t: tk }, { le: tipLE, y: yT, z: sg * hsW, c: W.tipC, t: tk * 0.85 }];
      if (wl) S.push({ le: tipLE - 0.35 * W.tipC, y: yT + 0.25 * W.tipC, z: sg * (hsW + 0.012 * hs), c: W.tipC * 0.75, t: 0.09 }, { le: tipLE - 0.95 * W.tipC, y: yT + 0.95 * W.tipC, z: sg * hs, c: W.tipC * 0.4, t: 0.08 });
      foil(B, S, PAINT.wing, MAT.paint);
      if (W.pos === 'high' && T.L < 12) { const zq = sg * hs * 0.42, xq = le - W.rootC * 0.32, yq = yW + hs * 0.42 * dh; foil(B, [{ le: xq + 0.02, y: Hc - R * 0.72, z: sg * R * 0.72, c: 0.13, t: 0.4 }, { le: xq + 0.02, y: yq, z: zq, c: 0.13, t: 0.4 }], PAINT.wing, MAT.paint); }   // lift strut [inf]
    }
    lights.navL = [tipLE - W.tipC * 0.3, yT, -hs - 0.03]; lights.navR = [tipLE - W.tipC * 0.3, yT, hs + 0.03];
    lights.strobeL = [tipLE - W.tipC * 0.8, yT, -hs - 0.03]; lights.strobeR = [tipLE - W.tipC * 0.8, yT, hs + 0.03];
    const zL = Math.min(2.0, hs * 0.35), yL = yW + zL * dh; lights.landL = [le - zL * sw + 0.02, yL, -zL]; lights.landR = [le - zL * sw + 0.02, yL, zL];
    // tail: fin + horizontal stabiliser (conventional / T) or a V-tail
    const hx = nose - T.hstab.x, finC = T.hstab.rootC * 1.35, topY = Math.max(T.H, Hc + R + 0.8), hsS = T.hstab.span / 2, hC = T.hstab.rootC, yTail = hullPt(T, HU, 0.93, 0).p[1];
    if (T.tail === 'V') {
      for (const sg of [1, -1]) foil(B, [{ le: hx + 0.1 * finC, y: yTail - 0.12, z: 0, c: finC, t: 0.10 }, { le: hx - 0.45 * finC, y: topY, z: sg * hsS * 0.92, c: finC * 0.55, t: 0.09 }], cBody, MAT.paint);
      lights.tail = [tail + 0.02, Hc + R * 0.35, 0]; lights.beaconTop = [nose - 0.45 * L, hullPt(T, HU, 0.45, 0).p[1] + 0.03, 0];
    } else {
      const tt = T.tail === 'T', fr = tail + finC + 0.05, ft = tt ? Math.max(tail + (jet ? 0.72 : 0.80) * finC, tail + 1.12 * hC) : tail + 0.52 * finC;
      foil(B, [{ le: fr + (jet ? 0.55 : 0.25) * finC, y: hullPt(T, HU, 0.80, 0).p[1] - 0.12, z: 0, c: finC * (jet ? 1.45 : 1.2), t: 0.09 }, { le: ft, y: topY - (tt ? 0.06 : 0), z: 0, c: finC * (tt ? 0.72 : 0.48), t: 0.09 }], cBody, MAT.paint, true);
      const yH = tt ? topY - 0.05 : Hc + R * (HU.yc(0.93) + 0.05), hl = tt ? ft + 0.04 : hx;
      for (const sg of [1, -1]) foil(B, [{ le: hl, y: yH, z: 0, c: hC, t: 0.10 }, { le: hl - (jet ? 0.42 : 0.2) * hC, y: yH, z: sg * hsS, c: hC * 0.6, t: 0.09 }], cBody, MAT.paint);
      lights.tail = [tail + 0.02, Hc + R * HU.yc(1), 0]; lights.beaconTop = [ft - 0.2 * finC, topY + 0.05, 0];
    }
    lights.beaconBot = [nose - 0.5 * L, hullPt(T, HU, 0.5, Math.PI).p[1] - 0.03, 0];
    // engines
    const nac = (x0, el, er, y, z, dark) => {   // a nacelle: rounded intake lip, a dark duct, a tapering tail pipe
      body(B, [[er * 0.62, x0 - el], [er * 0.86, x0 - el * 0.72], [er, x0 - el * 0.40], [er * 0.98, x0 - el * 0.10], [er * 0.90, x0 - 0.01], [er * 0.80, x0]], y, z, cBody, MAT.paint, 24);
      body(B, [[er * 0.80, x0], [er * 0.74, x0 - 0.02], [er * 0.72, x0 - el * 0.16]], y, z, PAINT.metal, MAT.metal, 24); body(B, [[0.01, x0 - el * 0.15], [er * 0.73, x0 - el * 0.151]], y, z, PAINT.dark, MAT.dark, 24);
      body(B, [[0.01, x0 - el * 0.97], [er * 0.61, x0 - el * 0.969]], y, z, PAINT.dark, MAT.dark, 20); };
    if (T.cls === 'twin' || (T.cls === 'turboprop' && T.sub === 'twin')) {
      for (const sg of [1, -1]) { const ez = sg * Math.max(R + 0.9, hs * 0.3), nl = Math.max(1.6, 0.22 * L), ey = yW + Math.abs(ez) * dh + 0.05, er = T.cls === 'twin' ? 0.40 : 0.46;
        body(B, [[0.03, le - nl * 0.85], [er * 0.55, le - nl * 0.6], [er * 0.95, le - nl * 0.1], [er, le + nl * 0.1], [er * 0.86, le + nl * 0.27], [er * 0.5, le + nl * 0.31]], ey, ez, cBody, MAT.paint, 20);
        body(B, [[er * 0.48, le + nl * 0.31], [er * 0.40, le + nl * 0.38], [0.02, le + nl * 0.47]], ey, ez, PAINT.metal, MAT.metal, 14); }
    }
    if (jet) {
      const n = T.engines || 2, el = Math.max(1.5, 0.145 * L), er = Math.max(0.3, 0.031 * L);
      if (T.sub === 'airliner') {
        for (const sg of [1, -1]) { const ez = sg * hs * 0.34, er2 = er * 1.15, ex = le - hs * 0.34 * sw + el * 0.75, ey = yW + hs * 0.34 * dh - er2 * 1.05; nac(ex, el, er2, ey, ez);
          foil(B, [{ le: ex - el * 0.25, y: ey + er2 * 0.8, z: ez, c: el * 0.9, t: 0.06 }, { le: ex - el * 0.62, y: yW + hs * 0.34 * dh, z: ez, c: el * 0.8, t: 0.06 }], cBody, MAT.paint, true); }
      } else if (n === 1) {   // single jet on the upper rear fuselage (V-tail single) [inf]
        nac(tail + 0.44 * L, el * 1.2, er * 1.2, hullPt(T, HU, 0.64, 0).p[1] + er * 0.75, 0);
      } else {
        for (const sg of (n >= 3 ? [1, -1, 0] : [1, -1])) { const ex = tail + 0.24 * L + el, u = (nose - (ex - el * 0.5)) / L, side = R * HU.side(u);
          const ez = sg * (side + er + 0.12 * R + 0.08), ey = sg === 0 ? hullPt(T, HU, u, 0).p[1] + er * 0.7 : Hc + R * (HU.yc(u) + 0.42); nac(ex, el, er, ey, ez);
          if (sg) foil(B, [{ le: ex - el * 0.22, y: Hc + R * (HU.yc(u) + 0.36), z: sg * side * 0.7, c: el * 0.6, t: 0.12 }, { le: ex - el * 0.22, y: ey, z: ez - sg * er * 0.7, c: el * 0.6, t: 0.12 }], cBody, MAT.paint); }   // pylon
      }
    }
    // gear (separate mesh: retractable gear is hidden in flight); every leg runs from the axle into the wing or the hull
    const wr = Math.max(0.2, Math.min(0.55, 0.12 + 0.0125 * L)), big = jet && (T.mtow_kg || 0) > 9000, ww = wr * (big ? 0.42 : 0.5), lr = Math.max(0.035, wr * (big ? 0.2 : 0.17)), dz = big ? wr * 0.36 : 0;   // big: two wheels a leg [inf: MTOW > 9 t]
    for (const sg of [1, -1]) { const zw = sg * T.track / 2, low = W.pos === 'low' && Math.abs(zw) > R * 0.8, inWing = le - W.rootC < -0.1 && le > 0.1;
      for (const q of big ? [-dz, dz] : [0]) wheel(Gr, 0, zw + q, wr, ww, wr); const zi = big ? zw : zw - sg * (ww * 0.5 + lr), up = low ? [inWing ? 0 : le - W.rootC * 0.6, yW + Math.abs(zi) * dh, zi] : [0.02, hullPt(T, HU, nose / L, Math.PI).p[1] + R * 0.35, sg * R * 0.55];
      leg(Gr, [0, wr, zi], up, low ? lr : lr * 0.9, PAINT.metal, MAT.metal); leg(Gr, [0, wr, zi - sg * 0.02], [0, wr, zw], lr * 0.7, PAINT.metal, MAT.metal); }
    const xw = T.xMain - T.xNose, tw = T.gearKind === 'tail', wr2 = tw ? wr * 0.45 : wr * 0.8, uN = Math.min(0.99, T.xNose / L), yN = hullPt(T, HU, uN, Math.PI).p[1];
    for (const q of big ? [-dz * 0.8, dz * 0.8] : [0]) wheel(Gr, xw, q, wr2, ww * 0.8, wr2); const zf = big ? 0.001 : ww * 0.4 + lr * 0.8;
    leg(Gr, [xw + (tw ? 0.12 : -0.05), Math.max(wr2 * 2.15, wr2 + 0.05), 0], [xw + (tw ? 0.3 : -0.12), yN + T.R * (tw ? 0.05 : 0.25), 0], lr, PAINT.metal, MAT.metal);   // the leg into the hull, above the fork
    for (const sg of [1, -1]) leg(Gr, [xw, wr2, sg * zf], [xw + (tw ? 0.12 : -0.05), wr2 * 2.2, 0], lr * 0.6, PAINT.metal, MAT.metal);
    lights.taxi = tw ? lights.landR : [xw + 0.1, Math.min(yN - 0.05, wr2 * 2.2 + 0.1), 0];
  }
  return { body: B.data(), gear: Gr.nv ? Gr.data() : null, rotor: Ro ? Object.assign(Ro.data(), { hub: Ro.hub }) : null, lights };
}

// ---------------------------------------------------------------- drawable
const KEEP = new Map();   // geometry cache per dims record (types repeat: C172 x 40)
export class GaAircraft {
  constructor(T, { id = null, colour = null, lodDist = 6000, shadowDist = 2500 } = {}) {
    this.T = T; this.id = id; this.colour = colour; this.lodDist = lodDist; this.shadowDist = shadowDist;
    this.pos = [0, 0, 0]; this.fwd = [0, 0, -1]; this.pitch = 0; this.roll = 0; this.gear = 1; this.rotor = 0; this.rotorAng = 0;
    this.visible = true; this.alpha = 1; this.selected = false; this.lightsOn = { nav: false, beacon: false, strobe: false, landing: false, taxi: false };
    this.seed = Math.random() * 10; this.model = m4.ident(); this.prevModel = null; this.rotModel = m4.ident(); this.prevRot = null;
    this.ready = Promise.resolve(this); this.meshes = null;
  }
  geo() { const k = this.T; if (!KEEP.has(k)) KEEP.set(k, placeholderGeo(this.T, { colour: this.colour })); return KEEP.get(k); }
  ensure() {
    if (this.meshes) return this.meshes;
    const G = this.geo();
    // meshes are shared per geometry record as well (GPU memory: one per type, not per aircraft)
    if (!G._meshes) G._meshes = { body: new Mesh(G.body), gear: G.gear ? new Mesh(G.gear) : null, rotor: G.rotor ? new Mesh(G.rotor) : null };
    return (this.meshes = G._meshes);
  }
  basis() {
    const f = this.fwd, up = [0, 1, 0], r = [-f[2], 0, f[0]];
    const B = new Float32Array([f[0], 0, f[2], 0, 0, 1, 0, 0, r[0], 0, r[2], 0, this.pos[0], this.pos[1], this.pos[2], 1]);
    return m4.mul(m4.mul(B, m4.rotZ(this.pitch)), m4.rotX(this.roll));
  }
  items(camPos) {
    const M = this.ensure(); this.model = this.basis();
    const d = camPos ? Math.hypot(camPos[0] - this.pos[0], camPos[1] - this.pos[1], camPos[2] - this.pos[2]) : 0;
    if (d > this.lodDist) return [];
    const ext = Math.max(this.T.L, this.T.span, this.T.rotor || 0) * 0.6 + 1;
    const bbox = [this.pos[0] - ext, this.pos[1] - 1, this.pos[2] - ext, this.pos[0] + ext, this.pos[1] + this.T.H + 2, this.pos[2] + ext];
    const sh = d < this.shadowDist;
    const out = [{ mesh: M.body, prog: 'obj', model: this.model, prevModel: this.prevModel || this.model, bbox, castShadow: sh, uniforms: this.selected ? { uEmissiveBoost: 0.15 } : null }];
    if (M.gear && this.gear > 0.5) out.push({ mesh: M.gear, prog: 'obj', model: this.model, prevModel: this.prevModel || this.model, bbox, castShadow: sh });
    if (M.rotor) {
      const h = this.geo().rotor.hub; this.rotModel = m4.mul(this.model, m4.mul(m4.translate(h[0], h[1], h[2]), m4.rotY(this.rotorAng)));
      out.push({ mesh: M.rotor, prog: 'obj', model: this.rotModel, prevModel: this.prevRot || this.rotModel, bbox, castShadow: sh });
    }
    for (const it of out) { if (!it.uniforms) delete it.uniforms; it.noCull = true; it.alpha = this.alpha; }   // (slab winding is not checked face by face); alpha: screen-door fade
    return out;
  }
  step(dt) { this.rotorAng = (this.rotorAng + this.rotor * dt) % (Math.PI * 2); }
  worldPt(p) { return m4.xform(this.model, p); }
  lightSprites(t) {
    const on = this.lightsOn; if (!on || !(on.nav || on.beacon || on.strobe || on.landing || on.taxi)) return [];
    const Lc = this.geo().lights, W = {};
    for (const k in Lc) W[k] = Lc[k] ? this.worldPt(Lc[k]) : null;
    const fwd = m4.xdir(this.model, [1, 0, 0]), up = m4.xdir(this.model, [0, 1, 0]), right = m4.xdir(this.model, [0, 0, 1]);
    const landDir = m4.xdir(this.model, [Math.cos(0.05), -Math.sin(0.05), 0]), taxiDir = m4.xdir(this.model, [Math.cos(0.1), -Math.sin(0.1), 0]);
    try { return aircraftSprites(W, { fwd, right, up, landDir, taxiDir }, on, this.seed, t, this.gear); } catch (e) { return []; }
  }
  commit() { this.prevModel = this.model; this.prevRot = this.rotModel; }
  dispose() { this.meshes = null; }   // meshes are shared per type (released with the page)
}
