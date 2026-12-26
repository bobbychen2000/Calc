// GA placeholder aircraft (hwd3d Phase 2, P3; new file, fork map 2.9). Real models are Phase 3: these are plainly
// placeholders - sized from the dimension record (js/aircraft/ga_dims.js: FAA ACD length / span / tail height, class
// rules for the layout), shaped by class (high / low wing, tail-wheel or tricycle gear, fixed gear on singles, V- / T-tail,
// propellers on the nose or on the wing engines, rear- or wing-mounted jet engines, rotors and skids for helicopters), in
// neutral colours, with generic windows and no registration or livery. Nothing here imitates a particular airframe.
//
//   placeholderGeo(dims, { colour }) -> { body, gear, rotors, lights }   pure (Node-importable): Geo data in the
//       local frame +x forward, +y up, +z right (starboard), origin = main-gear ground contact (skid centre); `rotors` =
//       propellers, main and tail rotor (rotorOf below), each with its own geometry; `lights` =
//       local light anchors {navL, navR, tail, beaconTop, beaconBot, strobeL, strobeR, landL, landR, taxi}
//   class GaAircraft  (a drawable of js/scene.js: items(camPos), lightSprites(t), commit(), visible)
//       constructor(dims, { id, colour, lodDist, shadowDist, R }); fields pos [x, y, z] (main-gear contact, world),
//       fwd [x, 0, z] unit, pitch, roll (rad: nose up / right wing down positive), gear 0..1, rotor (rad/s: propellers or main
//       rotor), visible, selected, lightsOn {nav, beacon, strobe, landing, taxi}; T = dims; ready (Promise); dispose()
//   installStandInRotors(R)   the program of the blurred discs ('garotor'); without it the solid blades stay at every speed
// Light anchor positions follow 14 CFR 23.1385-1401 / 25.1385 placement in general terms (red left / green right wingtip,
// white aft, anticollision on top and bottom) [inf: positions on the placeholder, not on any surveyed airframe]; their
// intensities are js/env/aircraft_lights.js (P2; Part 25 values, the Part 23 check is open there).
import { Geo } from '../geom.js';
import { m4 } from '../math.js';
import { Mesh, Program } from '../gl.js';
import { aircraftSprites, lightPx } from '../env/aircraft_lights.js';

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
  // the port side runs through its angles the other way round: its triangles are turned too, or the shader takes the panes for the inside of a skin and lights them as mirrors
  for (let i = 0; i < nu; i++) for (let j = 0; j < nt; j++) { const k = b + i * (nt + 1) + j, r = k + nt + 1, [m, n] = t1 > t0 ? [r, k + 1] : [k + 1, r]; g.idx.push(k, m, n, n, m, r + 1); }
}
// every triangle of g from index `from` on turned so that it faces the way the normals of its corners point: the shader takes a triangle seen from behind for the inside of a skin and turns its normal
function faceOut(g, from) {
  const P = g.pos, N = g.nrm, I = g.idx; for (let k = from; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, u = [0, 1, 2].map(i => P[b + i] - P[a + i]), v = [0, 1, 2].map(i => P[c + i] - P[a + i]);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], d = [0, 1, 2].reduce((q, i) => q + f[i] * (N[a + i] + N[b + i] + N[c + i]), 0); if (d < 0) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } }
}
// a lifting surface between two sections { le, y, z, c, t }: chord c aft of le, thickness ratio t, a rounded-nose symmetric section; vert = a fin (thickness along z)
const SEC = [[1, 0.0], [0.75, 0.55], [0.45, 0.94], [0.25, 1], [0.1, 0.78], [0.025, 0.42], [0, 0]];
function foil(g, secs, col, ext, vert = false) {
  const from = g.idx.length, ring = [...SEC.map(([x, y]) => [x, y]), ...SEC.slice(1, -1).reverse().map(([x, y]) => [x, -y])], m = ring.length;
  for (let k = 0; k + 1 < secs.length; k++) { const A = secs[k], Z = secs[k + 1], b = g.nv;
    for (const S of [A, Z]) for (let i = 0; i < m; i++) { const [x, y] = ring[i], h = y * S.c * S.t / 2, pr = ring[(i + m - 1) % m], nx = ring[(i + 1) % m]; let n = [-(nx[1] - pr[1]) * S.t / 2, -(nx[0] - pr[0])];
      const sgn = y === 0 ? 0 : Math.sign(y); if (i === 0) n = [-1, 0]; else if (y === 0) n = [1, 0]; else if (n[1] * sgn < 0) n = [-n[0], -n[1]]; const l = Math.hypot(n[0], n[1]) || 1; n = [n[0] / l, n[1] / l];
      g.vert([S.le - x * S.c, S.y + (vert ? 0 : h), S.z + (vert ? h : 0)], vert ? [n[0], 0, n[1]] : [n[0], n[1], 0], col, ext, [x, k]); }
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; g.idx.push(b + i, b + m + i, b + j, b + j, b + m + i, b + m + j); } }
  const S = secs[secs.length - 1], b = g.nv, dz = vert ? [0, 1, 0] : [0, 0, Math.sign(S.z) || 1];   // the tip cap
  for (let i = 0; i < m; i++) { const [x, y] = ring[i], h = y * S.c * S.t / 2; g.vert([S.le - x * S.c, S.y + (vert ? 0 : h), S.z + (vert ? h : 0)], dz, col, ext, [x, 0]); }
  for (let i = 1; i + 1 < m; i++) g.idx.push(b, b + i, b + i + 1);
  faceOut(g, from);   // (the port side and the tip cap run the other way round)
}
// a round leg / strut from a to b
function leg(g, a, b, r, col, ext, seg = 8) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1e-6, y = d.map(v => v / L), h = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let x = [h[1] * y[2] - h[2] * y[1], h[2] * y[0] - h[0] * y[2], h[0] * y[1] - h[1] * y[0]]; const lx = Math.hypot(...x); x = x.map(v => v / lx); const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  const s = new Geo(); s.cylinder(r, L, seg, col, ext, null, true); g.merge(s, new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, a[0], a[1], a[2], 1]));
}

// ---- propellers and rotors (A-124, A-123). A rotor's own frame: +y the axis, the way its thrust points; a blade along +x; it turns by +y, so a propeller runs
// clockwise seen from the cockpit and a main rotor counter-clockwise seen from above. Blades of one law, used by the solid blade and by the shader of its blur:
// chord cm x (share at the root .. 1 at half the radius .. share at the tip), tangent of the pitch angle a / s + b at the radius share s, thickness k x chord.
// The propellers have the chord and the twist of the light singles of js/aircraft/fleet_index.js (C172: 0.137 m on 1.93 m, a = 0.25); the rotors a chord of a 17th of
// the radius (R44 and 206B: a 20th and a 15th there), the tail rotor 0.165 of the main rotor's diameter (0.146 and 0.162) and six times its speed (5.95 and 6.47). All [inf].
const BLADE = [0.045, 0.045, 0.05, 1], TIP = [0.62, 0.62, 0.60, 1], sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const chordAt = (r, s) => r.cm * lerp(r.c0, 1, sstep(0.1, 0.5, s)) * lerp(1, r.c1, sstep(0.55, 1, s)) * Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.max(0, s - 0.965) / 0.036, 2)));
/** role 'prop' | 'main' | 'tail', hub [x, y, z] in the aircraft's frame, n blades of radius R from the radius r0, blur: rad/s between which the blades give way to the disc (js/aircraft/fleet.js SPIN_BLUR, ROTOR_BLUR) -> the record with `geo`, the solid blades with their arms, and `head`, the hub of a rotor, which stays when the blades turn into their blur */
function rotorOf(role, hub, n, R, o) {
  const r = { role, hub, n, R, tip: 0.92, k: 0.11, droop: 0, cone: 0, ratio: 1, rh: o.r0, arm: 0, head: null, blur: role === 'prop' ? [14, 20] : [8, 11], ...o }, g = new Geo(), rest = r.rest || r.twist;
  r.turn = role === 'prop' ? m4.rotZ(-Math.PI / 2) : role === 'tail' ? m4.rotX(Math.PI / 2) : m4.ident();
  const SS = [r.r0 / R, 0.24, 0.34, 0.46, 0.60, 0.74, 0.86, r.tip - 0.003, r.tip + 0.003, 0.97, 0.985, 0.995, 1].sort((a, b) => a - b).filter((s, i, a) => !i || (s > a[0] + 0.03 && s - a[i - 1] > 0.0025)), PF = [[0, 0], [0.07, 0.55], [0.3, 1], [0.65, 0.62], [1, 0.04], [1, -0.04], [0.65, -0.35], [0.3, -0.6], [0.07, -0.4]], m = PF.length;
  for (let b = 0; b < n; b++) {
    const s0 = new Geo(), at = (i, j) => { const s = SS[i], c = chordAt(r, s), t = Math.atan(rest[0] / Math.max(s, 0.12) + rest[1]), q = PF[(j + m) % m], u = (0.35 - q[0]) * c, h = q[1] * c * r.k * 0.62; return [s * R, u * Math.sin(t) + h * Math.cos(t) - s * R * Math.tan(r.droop), -(u * Math.cos(t) - h * Math.sin(t))]; };
    for (let i = 0; i < SS.length; i++) for (let j = 0; j < m; j++) { const a = at(i, j + 1), z = at(i, j - 1), p = at(Math.min(SS.length - 2, i + 1), j), q = at(Math.max(0, Math.min(SS.length - 3, i - 1)), j), d = [a[0] - z[0], a[1] - z[1], a[2] - z[2]], e = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
      const N = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], l = Math.hypot(...N) || 1; s0.vert(at(i, j), N.map(v => v / l), SS[i] > r.tip ? TIP : BLADE, MAT.dark, [j / m, SS[i]]); }
    for (let i = 0; i + 1 < SS.length; i++) for (let j = 0; j < m; j++) { const a = i * m + j, c = i * m + (j + 1) % m; s0.idx.push(a, c, a + m, c, c + m, a + m); }
    g.merge(s0, m4.rotY(b * 2 * Math.PI / n));
    if (role !== 'prop') { const grip = new Geo(); grip.box([0, -r.arm * 0.28, -r.arm / 2], [r.r0 * 1.2, r.arm * 0.28, r.arm / 2], PAINT.metal, MAT.metal); g.merge(grip, m4.mul(m4.rotY(b * 2 * Math.PI / n), m4.rotZ(-r.droop))); }   // the arm from the hub to the blade
  }
  if (role !== 'prop') { const q = r.rh, h = role === 'main' ? 0.10 : 0.05, k = new Geo(); k.lathe([[0.001, -h], [q * 0.8, -h], [q, -h * 0.6], [q, h * 0.5], [q * 0.6, h], [0.001, h]], 16, PAINT.metal, MAT.metal); r.head = k.data(); }   // (a propeller's hub is under its spinner)
  const t = Math.atan(r.twist[0] / 0.5 + r.twist[1]); r.thick = chordAt(r, 0.5) * (Math.sin(t) + r.k * Math.cos(t)); r.geo = g.data(); return r;   // thick: extent of a blade along the axis at half the radius
}
// two or three blades by class: two on the light singles, three from 1,300 kg, on twins and on turboprops; the diameter by the length, but with 0.18 m of room to the ground (the stand-ins' engines sit low) [inf]
function propOf(T, hub, room = 9) {
  const tp = T.cls === 'turboprop', n = tp || T.cls === 'twin' || (T.mtow_kg || 0) > 1300 ? 3 : 2, D = tp ? Math.min(4.1, 1.45 + 0.085 * T.L) : Math.min(2.1, Math.max(1.6, 0.235 * T.L)), R = Math.min(D / 2, hub[1] - 0.18, room);
  return rotorOf('prop', hub, n, R, { r0: 0.13, cm: (n > 2 ? 0.168 : 0.142) * R, c0: 0.62, c1: 0.72, twist: [0.25, 0], ...(tp ? { rest: [0, 5.7] } : {}) });   // (a turboprop's blades stand feathered, 80 degrees, once it is shut down)
}
// blades of the main rotor by type, as generally known, not read from a document [inf]; two for the types not named
const HELI_BLADES = { 3: /^(AS50|AS55|EC20|EC30)$/, 4: /^(EC35|EC45|BK17|B407|B427|B429|B412|A109|A119|AS65|H60|S76|S92)$/, 5: /^(A139|A169|EC25|EC55|EC75|H500|MD52)$/, 6: /^MD60$/ };

export function placeholderGeo(T, { colour = null } = {}) {
  const B = new Geo(), Gr = new Geo(), Ro = [];
  const cBody = colour || PAINT.body;
  const L = T.L, nose = T.xMain, tail = T.xMain - T.L, R = T.R, Hc = T.Hc;
  const lights = {};
  if (T.cls === 'heli') {
    // pod + tail boom + fin + skids + mast; rotor separate (it turns)
    const pl = 0.42 * L, px0 = nose - pl;
    body(B, [[0.05, px0], [R * 0.9, px0 + 0.15 * pl], [R, px0 + 0.5 * pl], [R * 0.85, px0 + 0.85 * pl], [0.25, nose]], Hc, 0, cBody, MAT.paint);
    body(B, [[R * 0.35, tail + 0.4], [R * 0.3, px0 + 0.1]], Hc + 0.25 * R, 0, cBody, MAT.paint, 8);
    slab(B, [[tail, Hc], [tail + 0.9, Hc], [tail + 0.5, Hc + 1.3], [tail - 0.1, Hc + 1.2]], 0.12, cBody, MAT.paint, m4.mul(m4.translate(0, 0, 0), m4.rotX(-Math.PI / 2)));
    const rT = 0.0825 * T.rotor, xS = tail + 0.3 + rT + 0.15;   // tail rotor radius; the tailplane stands clear of it
    slab(B, [[xS, -0.9], [xS + 0.6, -0.9], [xS + 0.6, 0.9], [xS, 0.9]], 0.06, cBody, MAT.paint, m4.translate(0, Hc + 0.2, 0));
    box(B, [px0 + 0.62 * pl, Hc + R + 0.25, 0], [0.12, 0.25, 0.12], PAINT.metal, MAT.metal);
    // windscreen band [neutral dark, no glazing detail]
    body(B, [[R * 0.55, nose - 0.32 * pl], [R * 0.62, nose - 0.18 * pl], [0.2, nose - 0.02]], Hc + 0.12, 0, PAINT.glass, MAT.glass, 12);
    const sl = T.skidLen || 2.6, st = T.track / 2;
    for (const sz of [-st, st]) { box(B, [0, 0.06, sz], [sl / 2, 0.05, 0.05], PAINT.metal, MAT.metal); for (const sx of [-sl * 0.3, sl * 0.3]) box(B, [sx, (Hc - R) * 0.5 + 0.05, sz * 0.8], [0.04, (Hc - R) * 0.5, 0.04], PAINT.metal, MAT.metal); }
    for (const sx of [-sl * 0.3, sl * 0.3]) box(B, [sx, Hc - R + 0.02, 0], [0.04, 0.04, st * 0.8], PAINT.metal, MAT.metal);
    const nb = +(Object.keys(HELI_BLADES).find(k => HELI_BLADES[k].test(T.type || '')) || 2), rM = T.rotor / 2, yT = Math.max(Hc + 0.25 * R + 0.3, rT + 0.55), zT = 0.35 * R + 0.10;
    Ro.push(rotorOf('main', [px0 + 0.62 * pl, Hc + R + 0.55, 0], nb, rM, { r0: 0.12 * rM, rh: 0.11, arm: 0.09, cm: rM / 17, c0: 1, c1: 1, tip: 0.95, twist: [0, 0.10], rest: [0, 0.05], droop: 0.026, cone: 0.044 }));
    if (!/^MD(52|60)$/.test(T.type || '')) { box(B, [tail + 0.3, yT, -zT / 2], [0.06, 0.06, zT / 2 - 0.03], PAINT.metal, MAT.metal); Ro.push(rotorOf('tail', [tail + 0.3, yT, -zT], T.rotor > 13 ? 4 : 2, rT, { r0: 0.14 * rT, rh: 0.045, arm: 0.036, cm: (T.rotor > 13 ? 0.13 : 0.165) * rT, c0: 1, c1: 1, tip: 0.86, twist: [0, 0.12], ratio: 6 })); }   // on the port side, clear of the boom (the MD 520N and 600N have none)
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
      const rs = Math.min(0.24, T.R * 0.32); if (T.cls !== 'glider') Ro.push(propOf(T, [x0 + 0.10, Hc, 0])); body(B, [[rs, x0], [rs * 0.96, x0 + 0.10], [rs * 0.75, x0 + 0.21], [rs * 0.4, x0 + 0.29], [0.01, nose]], Hc, 0, PAINT.metal, MAT.metal, 16); }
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
        body(B, [[er * 0.48, le + nl * 0.31], [er * 0.40, le + nl * 0.38], [0.02, le + nl * 0.47]], ey, ez, PAINT.metal, MAT.metal, 14);
        Ro.push(propOf(T, [le + nl * 0.31 + 0.09, ey, ez], Math.abs(ez) - R - 0.1)); }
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
  return { body: B.data(), gear: Gr.nv ? Gr.data() : null, rotors: Ro, lights };
}

// ---------------------------------------------------------------- the blurred disc of a turning propeller or rotor
// After js/aircraft/fleet.js ROTOR_VS / ROTOR_FS, where the reasoning stands: the blades of a ring stand in a line of sight for the share of the time that the width they show from there takes of the way from blade to blade; each
// blade sweeps the sector it turns through in 1/60 s, over an even part that the eye keeps. There what a blade shows is measured on its triangles; here the blades follow a law (rotorOf), so it is worked out in the shader.
const SHUTTER = 1 / 60, AFTER = 0.3;   // s; share of the light spread over the whole disc: the values of js/aircraft/fleet.js
const DISC_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos;   // (cos, share of the way from the hub to the blades' tips, sin)
uniform mat4 uModel; uniform mat4 uPrevModel; uniform vec4 uRotor;   // radius of the tips and of the hub (m), cone (rad), extent of a blade along the axis (m)
out vec3 vRel; out vec3 vN; out vec3 vT; out vec2 vP;
void main(){
  vec3 e = vec3(aPos.x, 0.0, aPos.z); float r = mix(uRotor.y, uRotor.x, aPos.y), c = cos(uRotor.z), s = sin(uRotor.z);
  vec3 D = (uCamPos - uModel[3].xyz) * mat3(uModel); float up = D.y; D.y = 0.0;   // level with the hub the disc would be thinner than the blades: its near and its far half are moved apart by their extent along the axis
  vec3 q = e * (r * c) + vec3(0.0, r * s + dot(e, D) / max(length(D), 1e-4) * (up < 0.0 ? 0.5 : -0.5) * uRotor.w, 0.0), wp = (uModel * vec4(q, 1.0)).xyz;
  vRel = wp - uCamPos; vN = mat3(uModel) * vec3(-e.x * s, c, -e.z * s); vT = mat3(uModel) * vec3(e.z, 0.0, -e.x); vP = vec2(e.x, -e.z) * r;
  emitClip(wp, (uPrevModel * vec4(q, 1.0)).xyz);
}`;
const DISC_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vRel; in vec3 vN; in vec3 vT; in vec2 vP;
uniform vec4 uRotor; uniform vec4 uChord; uniform vec4 uTwist;   // chord (m), its shares at root and tip, thickness by chord; tangent of the pitch angle: x / s + y, radius share where the blades begin, width of the arms inside it (m)
uniform vec4 uSector;   // angle of a blade, half the angle it turns while the shutter is open, angle from blade to blade, share of the light that is spread over the whole disc
uniform vec4 uBlade; uniform vec3 uTip;   // colour of the blades and radius share where their tips begin, colour of the tips
uniform float uDisc; uniform float uAlpha;
void main(){
  vec3 G = cross(dFdx(vRel), dFdy(vRel)); float dist = length(vRel); vec3 V = -vRel / dist, N = normalize(vN), T = normalize(vT), wp = vRel + uCamPos;
  float r = length(vP), s = r / uRotor.x, n = dot(N, V), t = dot(T, V), tb = uTwist.x / max(s, 0.12) + uTwist.y, cb = inversesqrt(1.0 + tb * tb), sb = tb * cb;
  float c = uChord.x * mix(uChord.y, 1.0, smoothstep(0.1, 0.5, s)) * mix(1.0, uChord.z, smoothstep(0.55, 1.0, s)); if (s < uTwist.z) c = uTwist.w; float face = n * cb - t * sb, w = c * length(vec2(face, uChord.w * (n * sb + t * cb)));
  float st = uSector.z, a = min(w / (r * st) / max(abs(dot(G, V)) / max(length(G), 1e-20), 1e-4), 1.0);
  float h = 0.5 * (a * st + 0.1), sw = min(uSector.y, 0.5 * st), d = mod(atan(vP.y, vP.x) - uSector.x + 0.5 * st, st) - 0.5 * st, k = 0.0;
  for (int i = -1; i <= 1; i++) { float e = d + float(i) * st; k += clamp((min(e + h, sw) - max(e - h, -sw)) / (2.0 * sw), 0.0, 1.0); }
  float al = min(1.0, mix(k * a * st / (2.0 * h), a, uSector.w)) * (1.0 - smoothstep(0.985, 1.0, s)) * uDisc * clamp(uAlpha, 0.0, 1.0); if (al < 0.0005) discard;
  vec3 m = (N * cb - T * sb) * (face < 0.0 ? -1.0 : 1.0); float sh = getShadow(wp, uSunDir.y * N.y < 0.0 ? -N : N, dist) * cloudShadow(wp);
  writeOut(applyFog(shadePBR(mix(uBlade.rgb, uTip, smoothstep(uBlade.a - 0.004, uBlade.a + 0.004, s)), m, V, 0.5, 0.0, sh, 1.0, 0.6), wp), wp, al);
}`;
let discs = false, ring = null;   // the program is there; the ring all discs are drawn with
export function installStandInRotors(R) { if (R && R.progs && !R.progs.garotor) R.progs.garotor = { main: new Program(DISC_VS, DISC_FS, {}), shadow: null }; discs = discs || !!(R && R.progs); }
function ringMesh() {
  if (ring) return ring; const NR = 12, SG = 96, pos = [], idx = []; for (let j = 0; j <= NR; j++) for (let i = 0; i <= SG; i++) { const f = i / SG * 2 * Math.PI; pos.push(Math.cos(f), j / NR, Math.sin(f)); }
  for (let j = 0; j < NR; j++) for (let i = 0; i < SG; i++) { const p = j * (SG + 1) + i, q = p + SG + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  return (ring = new Mesh({ pos: new Float32Array(pos), idx: new Uint32Array(idx) }));
}

// ---------------------------------------------------------------- drawable
const KEEP = new Map();   // geometry cache per dims record (types repeat: C172 x 40)
export class GaAircraft {
  constructor(T, { id = null, colour = null, lodDist = 6000, shadowDist = 2500, R = null } = {}) {
    if (R) installStandInRotors(R); this.T = T; this.id = id; this.colour = colour; this.lodDist = lodDist; this.shadowDist = shadowDist;
    this.pos = [0, 0, 0]; this.fwd = [0, 0, -1]; this.pitch = 0; this.roll = 0; this.gear = 1; this.rotor = 0; this.rotorAng = 0;
    this.visible = true; this.alpha = 1; this.selected = false; this.lightsOn = { nav: false, beacon: false, strobe: false, landing: false, taxi: false };
    this.seed = Math.random() * 10; this.model = m4.ident(); this.prevModel = null; this.spun = []; this.prevSpun = null;   // spun: the matrices of the rotors in this frame
    if (T.cls !== 'heli') this.rotorAng = this.seed;   // a parked propeller stands as it stopped; a helicopter's rotor rests fore and aft
    this.ready = Promise.resolve(this); this.meshes = null;
  }
  geo() { const k = this.T; if (!KEEP.has(k)) KEEP.set(k, placeholderGeo(this.T, { colour: this.colour })); return KEEP.get(k); }
  ensure() {
    if (this.meshes) return this.meshes;
    const G = this.geo();
    // meshes are shared per geometry record as well (GPU memory: one per type, not per aircraft)
    if (!G._meshes) G._meshes = { body: new Mesh(G.body), gear: G.gear ? new Mesh(G.gear) : null, rotors: G.rotors.map(r => new Mesh(r.geo)), heads: G.rotors.map(r => (r.head ? new Mesh(r.head) : null)) };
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
    for (const it of out) { if (!it.uniforms) delete it.uniforms; it.noCull = true; it.alpha = this.alpha; }   // (slab winding is not checked face by face); alpha: screen-door fade
    this.rotorItems(out, camPos, d, bbox, sh);
    return out;
  }
  // The propellers and rotors: solid blades at rest and slowly turning, a see-through disc with the blades' blurred sectors at speed, both in between (as js/aircraft/fleet.js has them); none where a disc is under a pixel and a half
  rotorItems(out, camPos, d, bbox, sh) {
    const px = (lightPx(camPos) || 0.0008) * d; this.spun = [];
    this.geo().rotors.forEach((r, i) => {
      if (r.R * 2 < 1.5 * px) return; const w = Math.abs(this.rotor) * r.ratio, ang = this.rotorAng * r.ratio + i * (r.role === 'prop' ? 1.9 : 0), on = discs ? Math.min(1, Math.max(0, (w - r.blur[0]) / (r.blur[1] - r.blur[0]))) : 0, at = m4.mul(m4.translate(...r.hub), r.turn), still = this.prevModel || this.model;
      const S = this.spun[i] = m4.mul(this.model, m4.mul(at, m4.rotY(ang))), fast = w > r.blur[0];   // (motion vectors: what turns fast carries the motion of the aircraft only)
      const solid = { prog: 'obj', model: S, prevModel: fast ? m4.mul(still, m4.mul(at, m4.rotY(ang))) : (this.prevSpun && this.prevSpun[i]) || S, bbox, castShadow: sh, shadowMaxCascade: r.role === 'main' ? 2 : 1, noCull: true, alpha: this.alpha };   // (in the farther shadow maps a blade is thinner than a texel)
      if (this.meshes.heads[i]) out.push({ ...solid, mesh: this.meshes.heads[i] }); if (on < 1) out.push({ ...solid, mesh: this.meshes.rotors[i], castShadow: sh && on < 0.5, alpha: this.alpha * (1 - on) });
      if (on > 0) { const D = m4.mul(this.model, at), c = [D[12], D[13], D[14]], st = 2 * Math.PI / r.n, half = 0.5 * w * SHUTTER, k = Math.min(1, w / 40);
        out.push({ mesh: ringMesh(), prog: 'garotor', blend: 'alpha', model: D, prevModel: m4.mul(still, at), bbox, castShadow: false, noCull: true, alpha: this.alpha, sortKey: (p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]),
          uniforms: { uRotor: [r.R, r.rh, -r.droop + (r.cone + r.droop) * k * k, r.thick], uChord: [r.cm, r.c0, r.c1, r.k], uTwist: [r.twist[0], r.twist[1], r.r0 / r.R, r.arm], uSector: [ang % (2 * Math.PI), half, st, AFTER * Math.min(1, 8 * half / st)], uBlade: [BLADE[0], BLADE[1], BLADE[2], r.tip], uTip: TIP.slice(0, 3), uDisc: on } }); }
    });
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
  commit() { this.prevModel = this.model; this.prevSpun = this.spun; }
  dispose() { this.meshes = null; }   // meshes are shared per type (released with the page)
}
