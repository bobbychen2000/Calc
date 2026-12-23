// SHA Live 3D: what use and work leave on the aprons, and the lesser markings (new; medium, high and ultra tiers only, loaded by js/live/markings.js). It adds to the layers of
// js/live/caac_decals.js, so it costs no draw call of its own.
//   apronMore:   strips with type codes beside the stop line, slanting stalls in the equipment areas, chock boxes, pits with their red ring, taxiway shoulder bars, the service road along
//                the terminal faces, service roads across aprons and taxiways, drains in the lawns. Kinds and sizes: MH 5001-2021 (CAAC.apron, CAAC.road in js/live/caac_markings.js, with
//                clauses) and photographs 09, 14, 16, 17 and 22 of docs/phase1/photos_credits.md; where each one lies is inferred, except the lines of roads and drains (OpenStreetMap).
//   apronWear:   tyre tracks along the lead-ins and the taxiway centrelines, oil under the engines and the gears of the parked aircraft, scuffs of the ground equipment. All of it inferred.
// Every place follows from the stand's name and geometry: the same page always shows the same stains.
import { CAAC, val } from './caac_markings.js';

const Q = CAAC.apron, R_ = CAAC.road, AL = CAAC.albedo, WHT = val(AL.white), YEL = val(AL.yellow), RED = val(AL.red), BLK = val(AL.black);
const LID = [0.075, 0.075, 0.078], LIP = [0.225, 0.212, 0.182], SLOT = [0.035, 0.036, 0.030], RUBBER = [0.027, 0.026, 0.025], OIL = [0.036, 0.031, 0.026];   // [inf: rendering albedos]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = (a) => Math.hypot(a[0], a[1]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; }, rightOf = (u) => [-u[1], u[0]];
const cum = (p) => { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + len(sub(p[i], p[i - 1]))); return c; };
function at(p, c, s) { s = Math.max(0, Math.min(c[c.length - 1], s)); let i = 1; while (i < c.length - 1 && c[i] < s) i++; const L = c[i] - c[i - 1] || 1e-9, k = (s - c[i - 1]) / L; return { p: [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k], t: norm(sub(p[i], p[i - 1])) }; }
function part(p, c, s0, s1) { const o = [at(p, c, s0).p]; for (let i = 0; i < p.length; i++) if (c[i] > s0 + 1e-6 && c[i] < s1 - 1e-6) o.push(p[i]); o.push(at(p, c, s1).p); return o; }
/** the runs of a line along which ok(point) holds, sampled every `step` m */
export function runsOf(p, ok, step = 1) { const c = cum(p), L = c[c.length - 1], n = Math.max(1, Math.ceil(L / step)), out = []; let s0 = null; for (let k = 0; k <= n; k++) { const s = L * k / n, y = ok(at(p, c, s).p); if (y && s0 == null) s0 = s; if ((!y || k === n) && s0 != null) { const s1 = y ? s : s - L / n; if (s1 - s0 > step) out.push(part(p, c, s0, s1)); s0 = null; } } return out; }
const inRing = (r, p) => { let y = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) y = !y; } return y; };
const inAny = (rs, p) => rs.some(r => inRing(r, p));
/** a line moved sideways by d (+ = to the right of travel), mitred; corners sharper than about 100 deg are cut */
export function offset(p, d) { return p.map((q, i) => { const a = i ? norm(sub(q, p[i - 1])) : null, b = i < p.length - 1 ? norm(sub(p[i + 1], q)) : null, na = a && rightOf(a), nb = b && rightOf(b); if (!na || !nb) return add(q, mul(na || nb, d)); const m = norm(add(na, nb)); return add(q, mul(m, d / Math.max(0.6, dot(m, na)))); }); }
const rngOf = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const hashOf = (t) => { let h = 2166136261; for (const c of String(t)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const disc = (c, r, n = 20) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(i / n * 2 * Math.PI), c[1] + r * Math.sin(i / n * 2 * Math.PI)]);

// ------------------------------------------------------------------------------------------------ use
// half the main-gear track, half width over one leg's tyres, nose gear -> main gear, engine (aft of the nose gear, beside the centre line; 0 = at the tail), by stand class. Metres, rounded values of the
// makers' airport-planning manuals, from memory [inf]
const FEET = { B: [2.0, 0.35, 13, 0, 0], C: [3.8, 0.7, 17, 10.5, 5.75], CL: [3.7, 0.9, 22, 15, 6.5], D: [4.65, 0.95, 22.8, 15, 7.9], E: [5.35, 1.0, 25.4, 16, 9.4], EL: [5.5, 1.0, 31.2, 19.5, 9.6], F: [5.6, 1.5, 29.7, 17, 11.7] };
/** D: the dirt layer (drawn last). W: the stands of caac_decals.js buildStands ({s, h, rn}); lines: taxiway centrelines [{pts}] */
export function apronWear(D, W, lines) {
  const info = { tracks: 0, stains: 0, scuffs: 0, src: 'inf: all of it' };
  const track = (pts, hw, a, off, seed) => { D.line(pts, hw, RUBBER, a, off, null, 0, [-2, seed]); info.tracks++; };
  const stain = (c, u, a, b, k, seed, col = OIL) => { D.blot(c, u, a, b, col, k, seed); info.stains++; };
  lines.forEach((l, i) => { const e = (i * 0.137) % 1; track(l.pts, 0.55, 0.24, 0.06, e); track(l.pts, 1.5, 0.20, -4.6, e + 0.31); track(l.pts, 1.5, 0.20, 4.6, e + 0.57); });   // nose wheels on the line, main wheels beside it
  for (const w of W) {
    const s = w.s, R = rngOf(hashOf(s.name)), F = FEET[s.cls] || FEET.C, P = (u, v) => add(s.nose, add(mul(w.h, u), mul(w.rn, v))), used = s.contact ? 1 : 0.7;
    if (s.leadin && s.leadin.length > 1) { track(s.leadin, 0.5, 0.36 * used, 0, R()); for (const sg of [-1, 1]) track(s.leadin, F[1] + 0.25, 0.30 * used, sg * F[0], R()); }
    stain(P(-0.1, 0), w.h, 1.3, 0.85, 0.55 * used, R(), RUBBER);                                                    // where the nose wheels stop and turn: a smear, and the two dark lanes they always roll in
    { const a = s.cls === 'B' || s.cls === 'C' ? 0.24 : 0.36; for (const sg of [-1, 1]) track([P(-7 - 5 * R(), sg * a), P(-2, sg * a), P(0.35 + 0.3 * R(), sg * a)], a * 0.62, 0.62 * used, 0, R()); }
    if (s.contact) {   // round the nose wheels, where tugs couple up and turn at every departure: hard tyre arcs, grease and drips
      for (let k = 0; k < 6; k++) { const c = P(-1.5 + 5 * R(), (k & 1 ? -1 : 1) * (0.8 + 2.6 * R())), r = 2.5 + 4 * R(), a0 = R() * 6.283, da = (0.5 + 0.9 * R()) * (R() < 0.5 ? -1 : 1), e = R(); for (const g of [0, 1.55]) { const pts = []; for (let q = 0; q <= 14; q++) { const a = a0 + da * q / 14; pts.push([c[0] + (r + g) * (Math.cos(a) - Math.cos(a0)), c[1] + (r + g) * (Math.sin(a) - Math.sin(a0))]); } track(pts, 0.16, 0.60, g, e); } info.scuffs++; }
      for (let k = 0; k < 9; k++) { const r = 0.10 + 0.50 * R() * R(); stain(P(-4 + 9 * R(), ((k % 3) - 1) * 3 + (R() - 0.5) * 3), w.h, r * (1 + R()), r, 0.55 + 0.30 * R(), R()); }
    }
    for (const sg of [-1, 1]) {
      stain(P(-F[2] + 0.4 * (R() - 0.5), sg * F[0]), w.h, 2.6, F[1] + 0.9, 0.55 * used, R(), RUBBER);
      if (R() < 0.8) stain(P(-F[2] - 1 - 2 * R(), sg * (F[0] + R() - 0.5)), w.h, 0.8 + 1.2 * R(), 0.5 + 0.7 * R(), 0.70 * used, R());   // hydraulic fluid
      const eu = F[4] ? -F[3] : -w.env.L * 0.72, ev = F[4] || 2.6; stain(P(eu + 0.5 * (R() - 0.5), sg * ev), w.h, 1.9 + 1.4 * R(), 1.1 + 0.8 * R(), (0.35 + 0.35 * R()) * used, R());   // under an engine that has drained and dripped for years
      if (s.cls === 'F') stain(P(eu - 8, sg * 20.8), w.h, 1.8, 1.2, 0.45, R());
    }
    for (let k = 0; k < 5; k++) stain(P(4 - 40 * R(), (R() - 0.5) * 2 * (w.env.Sp * 0.40)), w.h, 0.5 + 1.3 * R() * R(), 0.4 + 0.9 * R() * R(), 0.30 + 0.35 * R(), R());                     // spilt here and there
    // scuffs: a tug or a loader turning hard, two tracks 1.7 m apart
    const n = s.contact ? 5 : 2; for (let k = 0; k < n; k++) { const c = P(8 - 34 * R(), (R() < 0.5 ? -1 : 1) * (4 + 11 * R())), r = 5 + 9 * R(), a0 = R() * 6.283, da = (0.35 + 0.8 * R()) * (R() < 0.5 ? -1 : 1), e = R();
      for (const g of [0, 1.7]) { const pts = []; for (let q = 0; q <= 14; q++) { const a = a0 + da * q / 14; pts.push([c[0] + (r + g) * (Math.cos(a) - Math.cos(a0)), c[1] + (r + g) * (Math.sin(a) - Math.sin(a0))]); } track(pts, 0.17, 0.45, g, e); } info.scuffs++; }
  }
  return info;
}

// ------------------------------------------------------------------------------------------------ lesser markings
/** g = {ctx, B, P, T, chars, W, edges, aprons, runwayAt, hatch, textQuads, bridges}: see js/live/caac_decals.js. Returns counts */
export function apronMore(g) {
  const { ctx, B, P, T, chars, W } = g, info = { typeStrips: 0, stalls: 0, chockBoxes: 0, pits: 0, shoulderBars: 0, serviceRoad_m: 0, roadCrossings: 0, drains: 0, src: 'inf: places; kinds and sizes MH 5001-2021 and photographs 09, 14, 16, 22' };
  const paved = (p) => ctx.ground.pavedAt(p[0], p[1]) > 0.5, text = (t, c, right, up, h, col) => g.textQuads(T, chars, t, c, right, up, h, col);
  // ---- beside the stop line: one black strip per type, its code in yellow again and again (6.2.16-7, photograph 16)
  for (const w of W) {
    const s = w.s, wide = ['D', 'E', 'EL', 'F'].includes(s.cls), side = bridgeSide(s, w) > 0 ? -1 : 1, X = (u, v) => add(s.nose, add(mul(w.h, u), mul(w.rn, side * v))); if (!s.leadin) continue;
    const codes = val(wide ? Q.typeBars : Q.typeBarsC), Lb = wide ? val(Q.typeLen) : val(Q.typeLen) * 0.7, hw = val(Q.typeW) / 2, ch = val(Q.typeCharH), up = mul(w.h, -1), rt = rightOf(up);
    if (s.contact) codes.forEach((t, k) => { const u = -(k + 0.55) * val(Q.typeStep), v0 = 0.45, L = Lb * (k ? 1 : 0.7); if (u < w.env.uRoot) return; B.poly([[X(u - hw, v0), X(u + hw, v0), X(u + hw, v0 + L), X(u - hw, v0 + L)]], BLK, 0.92); P.line([X(u + hw - 0.13, v0), X(u + hw - 0.13, v0 + L)], 0.05, YEL);
      const tw = t.length * ch * 0.33 + 0.28; for (let x = v0 + tw * 0.6; x < v0 + L - tw * 0.4; x += tw) text(t, X(u - 0.06, x), rt, up, ch, YEL); info.typeStrips++; });
    // chock box ahead of the nose wheels (6.2.20-2)
    { const q = val(Q.chock) / 2, c = [2.6, 2.4], ring = [[-q, -q], [q, -q], [q, q], [-q, q], [-q, -q]].map(([a, b]) => X(c[0] + a, c[1] + b)); if (ring.every(paved)) { P.line(ring, 0.05, WHT); text(val(Q.chockText), X(c[0], c[1]), rt, up, val(Q.chockCharH), WHT); info.chockBoxes++; } }
    // pits: one under the wing for the fuel, one at the corner of the stand (photograph 16)
    const F = FEET[s.cls] || FEET.C, pits = s.contact ? [[-F[2] * 0.62, F[4] ? F[4] + 4.2 : 6], [w.env.E + 1.6, w.env.f + w.env.B + 0.6]] : [[-F[2] * 0.62, F[4] ? F[4] + 4.2 : 6]];
    for (const [u, v] of pits) { const c = X(u, v), r = val(Q.pitR), o = r + val(Q.pitClear), i = o - val(Q.pitRing); if (!disc(c, o + 0.3, 6).every(paved)) continue; P.poly([disc(c, o), disc(c, i).reverse()], RED, 0.95); B.poly([disc(c, r)], LID); B.line([...disc(c, r), disc(c, r)[0]], 0.025, BLK); info.pits++; }
  }
  // ---- stalls: slanting white lines in the equipment areas of the contact stands (photographs 14, 16)
  for (const e of g.equipment) { const w = W.find(q => q.s.name === e.stand); if (!w || !w.s.contact) continue; info.stalls += g.hatch(P, [e.ring], [], w.h, val(Q.stallPitch), val(Q.stallW) / 2, WHT); }
  // ---- taxiway shoulder bars at curves (6.2.15): from the edge line outwards
  const step = val(Q.shoulderPitch), turn = val(Q.shoulderTurn) * Math.PI / 180, bar = val(Q.shoulderLen);
  for (const { pts, out } of g.edges) { const c = cum(pts), L = c[c.length - 1]; let last = -1e9; for (let s = 3; s < L - 3; s += 1.5) { if (s - last < step - 0.1) continue; const a = at(pts, c, s - 15).t, b = at(pts, c, s + 15).t; if (Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) < turn) continue;
    const q = at(pts, c, s), n = mul(rightOf(q.t), out), E = (d) => add(q.p, mul(n, d)); let r = bar; while (r > 2 && !paved(E(r + 1.5))) r -= 0.5; if (r <= 2.5 || g.runwayAt(E(4), 2) || inAny(g.aprons, E(4))) continue; P.line([E(0.35), E(r)], val(Q.shoulderW) / 2, YEL, 0.95); info.shoulderBars++; last = s; } }
  // ---- the service road along the terminal faces (photograph 09)
  const fill = (typeof window !== 'undefined' && window.SHA_BUILDINGS3D && window.SHA_BUILDINGS3D.airside_fill) || null, wBand = (fill && fill.service_w_m) || 12;
  for (const poly of (fill && fill.polys) || []) serviceRoad(g, poly[0], wBand, info, paved, text);
  // ---- service roads of the map where they cross pavement, and the drains in the lawns (OpenStreetMap)
  const D = (typeof window !== 'undefined' && window.SHA_AIRFIELD_ROADS) || { roads: [], drains: [] }, ap = (p) => inAny(g.aprons, p), LW = val(R_.lineW);
  // (the road the map has beside the terminal is the one just drawn, a few metres off: not a second one)
  const bands = ((fill && fill.polys) || []).map(q => q[0]), twin = (p) => bands.some(r => { for (let i = 0; i < r.length; i++) if (segD(p, r[i], r[(i + 1) % r.length]) < 16) return true; return false; });
  for (const r of D.roads) for (const sg of [-1, 1]) { const e = offset(r.pts, sg * (r.w / 2 - 0.2)); for (const q of runsOf(e, (p) => paved(p) && !g.runwayAt(p, 8) && !g.stands(p) && !twin(p))) { const over = g.taxiway(at(q, cum(q), cum(q)[q.length - 1] / 2).p);
    if (!over) P.line(q, LW / 2, WHT, 0.9); else for (const k of [-1, 1]) P.line(q, LW / 2, WHT, 0.9, k * LW / 2, [1.5, 0.75], k > 0 ? 0.75 : 0); info.roadCrossings++; } }   // (across a taxiway the edges are staggered, 6.2.23)
  for (const r of D.roads) if (r.kind === 'apron') for (const q of runsOf(r.pts, (p) => ap(p) && !g.stands(p) && !twin(p))) P.line(q, LW / 2, WHT, 0.9, 0, [6, 2]);
  for (const d of D.drains) { B.line(d.pts, d.w / 2, LIP); P.line(d.pts, 0.34, SLOT, 0.95); info.drains++; }
  return info;
}
function bridgeSide(s, w) { const b = s.bridges && s.bridges[0]; return b && b.cab ? Math.sign(dot(sub(b.cab, s.nose), w.rn)) || 0 : 0; }
/** ring: outline of the asphalt band (outer ring); its apron side is found by looking at what lies outside it */
function serviceRoad(g, ring, width, info, paved, text) {
  const n = ring.length, area = ring.reduce((a, p, i) => a + p[0] * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * p[1], 0), sg = area > 0 ? 1 : -1;   // the band lies to the right of travel (sg 1) or to the left
  const outer = ring.map((p, i) => { const q = ring[(i + 1) % n], t = norm(sub(q, p)), m = add(mul(add(p, q), 0.5), mul(rightOf(t), -sg * 2.2)); return len(sub(q, p)) > 0.5 && g.ctx.ground.pavedAt(m[0], m[1]) > 0.5; });
  const s0 = outer.findIndex((v, i) => v && !outer[(i + n - 1) % n]); if (s0 < 0) return; const chains = []; for (let k = 0, cur = null; k < n; k++) { const i = (s0 + k) % n; if (outer[i]) { if (!cur) chains.push(cur = [ring[i]]); cur.push(ring[(i + 1) % n]); } else cur = null; }
  const { P } = g, LW = val(R_.lineW), lane = val(R_.lane), e0 = val(R_.edgeIn), [da, db] = val(R_.dash), pr = val(R_.pair) / 2, three = width >= e0 + 3 * lane, inBand = (p) => inRing(ring, p);
  for (const ch of chains) {
    const c = cum(ch), L = c[c.length - 1]; if (L < 40) continue; const lines = (d, f) => { for (const q of runsOf(offset(ch, sg * d), inBand)) f(q); };
    // how wide the band really is here: the widest road that lies inside it for most of its length
    const share = (d) => { const o = offset(ch, sg * d), k = cum(o), T = k[k.length - 1]; let y = 0, m = 0; for (let s = 1; s < T; s += 4) { m++; if (inBand(at(o, k, s).p)) y++; } return m ? y / m : 0; };
    const full = three && share(e0 + 3 * lane) > 0.75, wr = full ? 3 * lane : Math.min(2 * lane, 6.4); if (share(e0 + wr) < 0.5) continue;
    lines(e0, q => P.line(q, LW / 2, WHT)); lines(e0 + wr, q => P.line(q, LW / 2, WHT)); info.serviceRoad_m += Math.round(L);
    for (const d of full ? [lane, 2 * lane] : [wr / 2]) lines(e0 + d, q => { for (const k of full ? [-pr, pr] : [0]) P.line(q, LW / 2, YEL, 1, k, [da + db, da]); });   // (both of a pair from one line, so that they stay side by side)
    // words, arrows and the speed limit, again and again along the straights
    const mid = offset(ch, sg * (e0 + wr / 2)), m = cum(mid), end = m[m.length - 1], cw = val(R_.charW), cl = val(R_.charL), words = val(R_.text), used = m.slice(1, -1).map(s => [s - 5, s + 5]), free = (a, b) => !used.some(u => u[0] < b && u[1] > a);
    for (let s = 28; s < end - 22; s += val(R_.textEvery)) {
      const q = at(mid, m, s), v = at(mid, m, s + 18); if (dot(q.t, v.t) < 0.999 || !free(s - 6, s + 21)) continue; used.push([s - 6, s + 21]); const u = q.t, rt = rightOf(u), O = (a, b) => add(q.p, add(mul(u, a), mul(rt, b)));
      if (full) [...words].forEach((t, k) => { const r = g.chars.map[t]; if (r) g.T.quad(O(k * (cl + 1.1), 0), rt, u, cw, cl, r, WHT); });
      for (const d of [-1, 1]) {   // keep right: the lane to the right of u goes along u
        const b = d * (full ? lane : wr / 4), a0 = d > 0 ? 4 : 11, A = (a, y) => O(a0 + d * a, b + d * y); P.poly([[A(0, -0.075), A(1.9, -0.075), A(1.9, -0.36), A(3.0, 0), A(1.9, 0.36), A(1.9, 0.075), A(0, 0.075)]], WHT);
        if ((Math.round(s / val(R_.textEvery)) & 1) === (d > 0 ? 0 : 1)) { const o = O(d > 0 ? -4 : 19, b), r = val(R_.speedR), k = val(R_.speedRing); P.poly([disc(o, r + k, 24)], RED); g.T.poly([disc(o, r, 24)], WHT); text(val(R_.speed), o, mul(rt, d), mul(u, d), val(R_.speedCharH), BLK); }
      }
    }
    // a zebra crossing at every fixed link (photograph 09)
    const [zw, zl, zp] = val(R_.zebra); for (const b of g.bridges) { if (!b.attach || !b.rotunda) continue; let best = null; for (let s = 6; s < end - 6; s += 1) { const p = at(mid, m, s).p, d = segD(p, b.attach, b.rotunda); if (!best || d < best[0]) best = [d, s]; } if (!best || best[0] > 2) continue;
      let s = best[1] + 6; for (const k of [6, -6, 10, -10, 28, -28]) if (free(best[1] + k - 5, best[1] + k + 5)) { s = best[1] + k; break; } if (s < 5 || s > end - 5 || !free(s - 5, s + 5)) continue; used.push([s - 5, s + 5]);
      const q = at(mid, m, s), rt = rightOf(q.t); for (let y = -wr / 2 + 0.6; y < wr / 2 - 0.3; y += zp) { const p = add(q.p, mul(rt, y)); if (inBand(p)) P.line([add(p, mul(q.t, -zl / 2)), add(p, mul(q.t, zl / 2))], zw / 2, WHT, 0.92); } }
  }
}
function segD(p, a, b) { const d = sub(b, a), k = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1e-9))); return len(sub(sub(p, a), mul(d, k))); }
