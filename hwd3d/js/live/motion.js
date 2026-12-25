// Motion primitives of the HWD traffic engine (hwd3d Phase 2, fix round 1; new file, P3 package). Node-pure, no imports.
//
// Why (review of Phase 2, docs/phase2_run.md section 6): the kinematic bodies of traffic.js FOLLOW a target with bounded
// acceleration and turn rate. Where the target itself was not drivable - a taxi route taken at 23 kt through a 115-deg
// corner, a take-off roll that restarted from 0 kt under an aircraft rolling at 58 kt, a Hermite across a 46-s air hole
// whose middle ran at 1.5 x the reported speed - the body fell behind and was re-placed (a 0.4-s fade, i.e. a visual
// teleport). The primitives below make the TARGET physically drivable, so the body can follow it without a cut:
//
//   polyOf(pts)                      -> { pts, cum, len }       polyline with cumulative arc length
//   polyAt(R, s)                     -> { x, z, ux, uz }        point and unit tangent at arc length s
//   filletPath(pts, r, ok)           -> pts                     corners rounded with radius <= r (arcs every <= 10 deg);
//                                                               `ok(x, z, tx, tz)` (tangent) rejects an arc point (a wheel
//                                                               off pavement / in a
//                                                               building) and the radius is halved down to 1 m; turns
//                                                               above 150 deg (a turn-around) stay sharp (pivot there)
//   drivePath(R, opt)                -> { R, n, left } | null   (round 7) a taxi path no tighter than a nose wheel turns: sharp
//                                                               corners, spurs and a start / end heading off the path are
//                                                               replaced by turn-straight-turn arcs on pavement
//   straightenJogs(R, opt)           -> R | null                (round 7) small swings of a taxi line (a jog of a few metres, a
//                                                               node beside the line) taken in one shallow S
//   profilePath(R, D, v0, v1, opt)   -> profile                 a speed profile along R that starts at v0, ends at v1 and
//                                                               respects corner speeds (v <= sqrt(lat * r), v <= w * r),
//                                                               per-section caps and the accel / brake limits, timed to
//                                                               take D seconds: slack is taken by a lower cruise speed
//                                                               (not below vTyp; both ends moving: down to max(vCont, half
//                                                               the slower end speed)) and then by one stop (wait); a path that
//                                                               cannot be driven in D (tmin > D) is reported (feasible)
//   profAt(P, t)                     -> { s, v }                arc length and speed at time t in [0, D]
//   geoHermite(p0, d0, s0, p1, d1, s1, D)                       an air-hole curve: the Hermite SHAPE between two fixes with
//                                                               the reported directions d0 / d1 (unit), its tangent scale
//                                                               chosen so that the curve length is what the reported
//                                                               speeds s0 / s1 fly in D, travelled by arc length with the
//                                                               end speeds -> .at(t) = { x, z, vx, vz, s, v }
// All limits are passed in by the caller (traffic.js LIM, every value [inf]).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

export function polyOf(pts) {
  const P = [pts[0]]; for (const p of pts.slice(1)) if (Math.hypot(p[0] - P[P.length - 1][0], p[1] - P[P.length - 1][1]) > 0.05) P.push(p);
  if (P.length === 1) P.push([P[0][0] + 1e-3, P[0][1]]);
  const cum = [0]; for (let q = 1; q < P.length; q++) cum.push(cum[q - 1] + Math.hypot(P[q][0] - P[q - 1][0], P[q][1] - P[q - 1][1]));
  return { pts: P, cum, len: cum[cum.length - 1] };
}
export function polyAt(R, s) {
  const c = R.cum; s = clamp(s, 0, R.len); let lo = 0, hi = c.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
  const a = R.pts[lo], b = R.pts[hi], l = c[hi] - c[lo] || 1e-9, u = (s - c[lo]) / l;
  return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l };
}

// (round 5 iteration 2, G3) polyAt with a CONTINUOUS direction: the unit direction is interpolated along each segment between the tangents
// at its two vertices (the mean of the adjoining segments' directions), so a polyline air path (a Dubins arc drawn in <= 5-deg steps, a
// sampled Hermite join) turns smoothly instead of stepping at every vertex - the body following it got a turn-rate pulse at each vertex
// and its bank rocked by 8-10 deg (video S's crosswind turn). The position is polyAt's
export function polyAtSmooth(R, s) {
  const c = R.cum, P = R.pts, n = c.length; s = clamp(s, 0, R.len); let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
  const dir = (i) => { const l = c[i + 1] - c[i] || 1e-9; return [(P[i + 1][0] - P[i][0]) / l, (P[i + 1][1] - P[i][1]) / l]; };
  const a = P[lo], l = c[hi] - c[lo] || 1e-9, u = (s - c[lo]) / l, d = dir(lo);
  const tan = (i, e) => { if (i < 0 || i > n - 2) return d; const q = dir(i), x = d[0] + q[0], z = d[1] + q[1], m = Math.hypot(x, z); return m > 1e-6 ? [x / m, z / m] : d; };
  const t0 = tan(lo - 1), t1 = tan(hi), x = t0[0] * (1 - u) + t1[0] * u, z = t0[1] * (1 - u) + t1[1] * u, m = Math.hypot(x, z) || 1e-9;
  return { x: a[0] + d[0] * (s - c[lo]), z: a[1] + d[1] * (s - c[lo]), ux: x / m, uz: z / m };
}

// ---------------------------------------------------------------- corners
export function filletPath(pts, r, ok = null) {
  if (pts.length < 3 || !(r > 0)) return pts.slice();
  const out = [pts[0]];
  for (let k = 1; k < pts.length - 1; k++) {
    const A = out[out.length - 1], B = pts[k], C = pts[k + 1];
    const ax = B[0] - A[0], az = B[1] - A[1], bx = C[0] - B[0], bz = C[1] - B[1];
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) { out.push(B); continue; }
    const th = Math.abs(wrapPi(Math.atan2(bx, -bz) - Math.atan2(ax, -az)));
    if (th < 3 * Math.PI / 180 || th > 150 * Math.PI / 180) { out.push(B); continue; }
    const tn = Math.tan(th / 2);
    let rr = Math.min(r, 0.45 * Math.min(la, lb) / tn);
    let arc = null;
    for (let it = 0; it < 5 && rr >= 1; it++, rr /= 2) {
      const t = rr * tn; const P0 = [B[0] - ax / la * t, B[1] - az / la * t], P1 = [B[0] + bx / lb * t, B[1] + bz / lb * t];
      // arc centre: from P0 along the inward normal
      const cr = ax * bz - az * bx > 0 ? 1 : -1;      // turn sign (z-south frame: cross > 0 = turn to the left? either way consistent)
      const nx = -az / la * cr, nz = ax / la * cr; const Cx = P0[0] + nx * rr, Cz = P0[1] + nz * rr;
      const a0 = Math.atan2(P0[1] - Cz, P0[0] - Cx), a1 = Math.atan2(P1[1] - Cz, P1[0] - Cx);
      const da = wrapPi(a1 - a0); const m = Math.max(2, Math.ceil(Math.abs(da) / (10 * Math.PI / 180)));
      const pts2 = []; let good = true;
      for (let q = 0; q <= m; q++) { const an = a0 + da * q / m; const p = [Cx + Math.cos(an) * rr, Cz + Math.sin(an) * rr]; const tx = -Math.sin(an) * Math.sign(da), tz = Math.cos(an) * Math.sign(da); if (ok && q > 0 && q < m && !ok(p[0], p[1], tx, tz)) { good = false; break; } pts2.push(p); }
      if (good) { arc = pts2; break; }
    }
    if (arc) for (const p of arc) out.push(p); else out.push(B);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// (round 7, N1 / N3) a DRIVABLE taxi path. A route is a polyline of the taxi graph: its corners are rounded where the pavement and the segment
// lengths allow (filletPath), but a spur, a doubled-back vertex, a short jog between two lines or a first segment that does not point where the
// nose does stayed sharp, and the body turned on the spot there - a business jet through 470 deg at 1 kt on the ramp, a single turboprop from its hold
// bar toward the first route point and back. Every stretch of R that turns tighter than radius opt.r (heading change over 3 m against 3 m / 1.25 r + 5 deg)
// and a start / end whose direction is more than tol0 / tol1 off the given heading h0 / h1 is replaced by the cheapest turn-straight-turn path
// (dubinsCSC, radius 1.5 r, else - as if 2.5 r longer - r) between a point of R up to 35 m before it and one up to 35 m after it - cost: length + 1.5 r per radian turned -
// whose points all pass opt.ok (wheels on pavement, wings clear of buildings) and which turns by no more than maxTurn. A start at h0 with no end
// heading may also run straight to the path's end (12 end directions tried). What finds no such path stays as it was (left counts them).
//   opt: { r, rT (a tighter one, tried last | null), ok(x, z, tx, tz), h0, h1 (rad | null), tol0, tol1, maxTurn, keepEnd (m), only(x, z, tx, tz), lag (m) } -> { R, n (replaced), left } | null (nothing to replace) [inf: all]
const DP_OFF = [0, 2, 4, 6, 9, 13, 18, 25, 35];
export function drivePath(R0, opt) {
  const D2 = Math.PI / 180, r = opt.r, ok = opt.ok, tol0 = opt.tol0 ?? 8 * D2, tol1 = opt.tol1 ?? 12 * D2, maxTurn = opt.maxTurn ?? 250 * D2;
  let R = R0; const L0 = R.len; if (!(L0 > 1.5)) return null;
  const hA = (s) => { const p = polyAt(R, clamp(s, 0, R.len)); return Math.atan2(p.ux, -p.uz); };
  const chord = (a, b) => { const p = polyAt(R, a), q = polyAt(R, b); return Math.atan2(q.x - p.x, -(q.z - p.z)); };
  const thr = Math.max(30 * D2, 3 / (1.25 * r) + 5 * D2), I = [];
  // (round 9, T-180: opt.only(x, z, tx, tz) - a pass of its own for the stretches where that test fails, whatever their radius, instead of the tight ones: a rounded corner is tested for the main wheels
  // only (filletPath), and the nose wheel of a long aircraft, far ahead of them, swung over the grass beside the taxi line. opt.lag: the heading of a body close behind its target is the mean of its last lag
  // metres, so the test is asked for that direction too)
  if (opt.only) { for (let s = 4; s < L0 - 4; s += 0.5) { const p = polyAt(R, s), g = chord(s - 1.5, s + 1.5), gl = opt.lag ? chord(Math.max(0, s - opt.lag), s) : g; if (opt.only(p.x, p.z, Math.sin(g), -Math.cos(g)) && (!opt.lag || opt.only(p.x, p.z, Math.sin(gl), -Math.cos(gl)))) continue; const Q = I[I.length - 1]; if (Q && s - Q.b <= 2 * r) Q.b = s; else I.push({ a: s, b: s }); } }
  else for (let s = 0.5; s < L0 - 0.4; s += 0.5) if (Math.abs(wrapPi(hA(s + 1.5) - hA(s - 1.5))) > thr) { const Q = I[I.length - 1]; if (Q && s - Q.b <= 2 * r) Q.b = s; else I.push({ a: s, b: s }); }
  if (!opt.only && opt.h0 != null && Math.abs(wrapPi(chord(0, Math.min(3, L0)) - opt.h0)) > tol0) { if (I.length && I[0].a <= 2 * r) { I[0].a = 0; I[0].start = true; } else I.unshift({ a: 0, b: 0, start: true }); }
  if (!opt.only && opt.h1 != null && Math.abs(wrapPi(chord(Math.max(0, L0 - 3), L0) - opt.h1)) > tol1) { const Q = I[I.length - 1]; if (Q && L0 - Q.b <= Math.max(2 * r, 2.5 * (opt.rEnd || 0))) { Q.b = L0; Q.end = true; } else I.push({ a: L0, b: L0, end: true }); }
  if (!I.length) return null;
  const sub = (a, b) => { const out = []; if (b - a < 1e-6) return out; const p = polyAt(R, a), q = polyAt(R, b); out.push([p.x, p.z]); for (let k = 0; k < R.cum.length; k++) if (R.cum[k] > a + 1e-6 && R.cum[k] < b - 1e-6) out.push(R.pts[k]); out.push([q.x, q.z]); return out; };
  // (the first and last 4 m may start / end beside the pavement's edge or a building, where the fix is: the centre only)
  const clear = (P, s0, len) => { let s = 0; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, n = Math.max(1, Math.ceil(l));
      for (let q = 1; q <= n; q++) { const x = a[0] + (b[0] - a[0]) * q / n, z = a[1] + (b[1] - a[1]) * q / n, sq = s0 + s + l * q / n; if (!ok(x, z, tx, tz) && !((sq < 4 || len - sq < 4) && ok(x, z, 0, 0, true))) return false; } s += l; } return true; };
  const lagOk = (P, s0) => { const W = polyOf(sub(Math.max(0, s0 - opt.lag), s0).concat(P)), z0 = Math.min(s0, opt.lag); for (let s = z0 + 0.5; s < W.len; s += 1) { const p = polyAt(W, s), q = polyAt(W, Math.max(0, s - opt.lag)), l = Math.hypot(p.x - q.x, p.z - q.z) || 1; if (s0 - z0 + s > 4 && !opt.only(p.x, p.z, (p.x - q.x) / l, (p.z - q.z) / l)) return false; } return true; };
  const keep = opt.keepEnd || 0;   // (the last keepEnd m stay as they are: the straight of a line-up)
  if (keep > 0 && I[I.length - 1].b > L0 - keep) { I[I.length - 1].b = Math.max(I[I.length - 1].a, L0 - keep); }
  let hi = L0 - keep, n = 0, left = 0, tail = keep > 0 ? sub(L0 - keep, L0) : null;   // tail: the finished points from hi on (null: R itself)
  for (let i = I.length - 1; i >= 0; i--) { const Q = I[i], lo = i ? I[i - 1].b : 0, C = [];
    const end1 = Q.end && opt.h1 != null, last = hi >= L0 - 1e-6;   // (keepEnd: never)
    for (const p of Q.start ? [0] : DP_OFF) { const sa = Q.a - p; if (sa < lo - 1e-6) break;
      const P0 = polyAt(R, sa), g0 = Q.start && opt.h0 != null && p === 0 ? opt.h0 : hA(sa - 0.01), d0 = [Math.sin(g0), -Math.cos(g0)], a = [P0.x, P0.z];
      const add = (b, d1, sb) => { for (const rr of opt.rT ? [1.5 * r, r, opt.rT] : opt.only ? [1.5 * r, 1.2 * r, r] : [1.5 * r, r]) { const K = dubinsCSC(a, d0, b, d1, rr, 0, true); if (!K || K.A0 + K.A1 > maxTurn + (end1 && last && opt.rEnd && rr >= opt.rEnd - 1e-6 ? 50 * D2 : 0)) continue;
          C.push({ sa, sb, a, d0, b, d1, rr, cost: sa + K.plen + (hi - sb) + 1.5 * r * (K.A0 + K.A1) + (rr < r ? 5 * r : rr === r ? 2.5 * r : 0) }); } };
      for (const q of end1 ? [0] : DP_OFF) { const sb = Q.b + q; if (sb > hi + 1e-6) break; if (sb - sa < 0.5) continue;
        const P1 = polyAt(R, sb), g1 = end1 ? opt.h1 : hA(sb + 0.01); add([P1.x, P1.z], [Math.sin(g1), -Math.cos(g1)], sb); }
      if (last && !end1 && hi - Q.b < 60) { const E = R.pts[R.pts.length - 1]; for (let k = 0; k < 12; k++) { const g = opt.h1 != null ? opt.h1 : k * Math.PI / 6; add(E, [Math.sin(g), -Math.cos(g)], hi); if (opt.h1 != null) break; } } }
    const nar = (c) => (end1 && last && c.rr < (opt.rEnd || 0) - 1e-6 ? 1 : 0); C.sort((x, y) => nar(x) - nar(y) || x.cost - y.cost);   // (round 10: opt.rEnd - a last turn at least that wide first, and up to 50 deg more of it)
    let best = null; for (const c of C) { const K = dubinsCSC(c.a, c.d0, c.b, c.d1, c.rr); if (clear(K.pts, c.sa, c.sa + K.plen + (hi - c.sb) + (tail ? 1e3 : 0)) && (!(opt.only && opt.lag) || lagOk(K.pts, c.sa))) { best = { ...c, pts: K.pts }; break; } }
    if (!best) { left++; continue; }
    tail = best.pts.concat(sub(best.sb, hi), tail || []); hi = best.sa; n++; }
  if (!n) return { R: R0, n, left };
  const out = { R: polyOf(sub(0, hi).concat(tail)), n, left };
  // (round 7 iteration 2, Q1: what is left is tried once more on the cleaned path - a corner replaced from 30 m before it had left a start no room for its own arc)
  if (left && !opt.again) { const Q = drivePath(out.R, { ...opt, again: true }); if (Q && Q.n) return { R: Q.R, n: n + Q.n, left: Q.left }; }
  return out;
}

// (round 7) an S at the start of a path: from a parking place the graph's way out may lead right first and then back left - spur, lane, taxiway - where the
// aircraft would turn left at once (video S's hero: 40 deg right, then 134 deg left, in its first 40 m). When the path swings by >= 15 deg BOTH ways within its first opt.reach
// (90) m, one turn-straight-turn path from its start (direction opt.h0) to a point of it at most that far along replaces the stretch if it costs <= 0.85 x as much (length +
// 1.5 r per radian turned, up to the reach), swings back by no more than half as much, and passes opt.ok all along (its first 4 m: the centre only). The end of a path: the same on
// the reversed path (opt.end, h0 = the direction of travel at the end) -> the new path | null [inf: every limit]
export function shortcutS(R0, opt) {
  const D2 = Math.PI / 180, r = opt.r, ok = opt.ok, rev = !!opt.end, R = rev ? polyOf(R0.pts.slice().reverse()) : R0, h0 = rev ? opt.h0 + Math.PI : opt.h0, S = Math.min(opt.reach ?? 90, R.len);
  if (h0 == null || !(S > 8)) return null; const sg = rev ? -1 : 1;
  const tvOf = (Q, hs, s0, s1) => { const n = Math.max(1, Math.ceil(s1 - s0)); let h = hs, rt = 0, lt = 0; for (let k = 0; k <= n; k++) { const s = s0 + (s1 - s0) * k / n, a = polyAt(Q, Math.max(0, s - 1)), b = polyAt(Q, Math.min(Q.len, s + 1)), g = Math.atan2(b.x - a.x, -(b.z - a.z)); if (h != null) { const d = wrapPi(g - h); if (d > 0) rt += d; else lt -= d; } h = g; } return { rt, lt, tv: rt + lt, h }; };
  const T0 = tvOf(R, h0, 0, S), sw0 = Math.min(T0.rt, T0.lt); if (sw0 < 15 * D2) return null;
  const base = S + 1.5 * r * T0.tv, d0 = [Math.sin(h0), -Math.cos(h0)], a = [R.pts[0][0], R.pts[0][1]], C = [];
  for (let sb = 6; sb <= S + 1e-6; sb = sb < S && sb + 3 > S ? S : sb + 3) { const P = polyAt(R, sb), T1 = tvOf(R, null, sb, S);
    for (const rr of opt.rT ? [3 * r, 3 * opt.rT, 2 * r, 2 * opt.rT, 1.5 * r, r, opt.rT] : [3 * r, 2 * r, 1.5 * r, r]) { const K = dubinsCSC(a, d0, [P.x, P.z], [P.ux, P.uz], rr, 0, true); if (!K || K.A0 + K.A1 > 250 * D2) continue;
      const cost = K.plen + 1.5 * r * (K.A0 + K.A1 + T1.tv) + (S - sb) + (rr < r ? r : rr === r ? 0.5 * r : 0); if (cost <= 0.85 * base) C.push({ cost, sb, rr, b: [P.x, P.z], d1: [P.ux, P.uz] }); } if (sb >= S) break; }
  // (round 10: opt.rEnd, the radius the speed at the end asks for: the wide ones first, and no narrow one where the path already ends in a turn that wide)
  const nar = (c) => (c.rr < (opt.rEnd || 0) - 1e-6 ? 1 : 0), e0 = polyAt(R, 0.5), e1 = polyAt(R, 7), wide = opt.rEnd > 0 && Math.abs(wrapPi(Math.atan2(e1.ux, -e1.uz) - Math.atan2(e0.ux, -e0.uz))) < 1.15 * 6.5 / opt.rEnd; C.sort((x, y) => nar(x) - nar(y) || x.cost - y.cost);
  for (const c of C) { if (wide && nar(c)) break; const P = dubinsCSC(a, d0, c.b, c.d1, c.rr).pts, Q = polyOf(P), T1 = tvOf(Q, h0, 0, Q.len), T2 = tvOf(R, T1.h, c.sb, S); if (Math.min(T1.rt + T2.rt, T1.lt + T2.lt) > (opt.rEnd && !nar(c) ? 0.7 : 0.5) * sw0) continue;
    let s = 0, good = true; for (let k = 1; k < P.length && good; k++) { const l = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (l < 1e-6) continue; const tx = sg * (P[k][0] - P[k - 1][0]) / l, tz = sg * (P[k][1] - P[k - 1][1]) / l, n = Math.max(1, Math.ceil(l));
      for (let q = 1; q <= n && good; q++) { const x = P[k - 1][0] + (P[k][0] - P[k - 1][0]) * q / n, z = P[k - 1][1] + (P[k][1] - P[k - 1][1]) * q / n; good = ok(x, z, tx, tz) || (s + l * q / n < 4 && ok(x, z, 0, 0, true)); } s += l; }
    if (!good) continue; const out = P.map(q => [q[0], q[1]]); for (let k = 0; k < R.cum.length; k++) if (R.cum[k] > c.sb + 0.2) out.push(R.pts[k]);
    return polyOf(rev ? out.reverse() : out); }
  return null;
}

// (round 7, N1) a JOG of a taxi route: its direction swings by >= 5 deg one way and back within 30 m either side - a painted line that shifts by 3 m round a sign, a graph
// node a metre or two beside the taxiway, the lead-off curves of both sides of a crossing. The nose followed every one of them (at 8 x video speed it wagged by 11 deg in
// half a second). Each is replaced by one cubic from up to 40 m before it to up to 40 m after it, tangent to the route at both ends, when that stays within opt.dev (2 m)
// of the route and passes opt.ok, and swings by at most 0.7 x as much; the one that swings least is taken. opt.s0: nothing before this arc length is touched
// -> the new { pts, cum, len } | null (no jog replaced) [inf: every limit]
export function straightenJogs(R0, opt) {
  const D2 = Math.PI / 180, ok = opt.ok, dev = opt.dev ?? 2, s0 = Math.max(0, opt.s0 || 0); let R = R0, done = 0; const skip = [];
  const amp = (H, k, w) => { let l = [0, 0], r = [0, 0]; for (let j = Math.max(0, k - w); j < k; j++) { const d = wrapPi(H[k] - H[j]); l = [Math.min(l[0], d), Math.max(l[1], d)]; } for (let j = k + 1; j <= Math.min(H.length - 1, k + w); j++) { const d = wrapPi(H[k] - H[j]); r = [Math.min(r[0], d), Math.max(r[1], d)]; }
    return Math.max(Math.min(l[1], r[1]), Math.min(-l[0], -r[0])); };
  const heads = (Q) => { const n = Math.max(2, Math.ceil(Q.len)), H = []; for (let k = 0; k <= n; k++) { const a = polyAt(Q, Math.max(0, Q.len * k / n - 1)), b = polyAt(Q, Math.min(Q.len, Q.len * k / n + 1)); H.push(Math.atan2(b.x - a.x, -(b.z - a.z))); } return H; };
  // (cum: the summed heading change up to each sample - amp is never more than the sum on its smaller side, so most samples need no look)
  const cum = (H) => { const C = new Float64Array(H.length); for (let k = 1; k < H.length; k++) C[k] = C[k - 1] + Math.abs(wrapPi(H[k] - H[k - 1])); return C; }, most = (C, k, w) => Math.min(C[k] - C[Math.max(0, k - w)], C[Math.min(C.length - 1, k + w)] - C[k]);
  for (let it = 0; it < 6; it++) {
    if (!(R.len > 12)) break; const H = heads(R), CH = cum(H), n = H.length - 1, h = R.len / n; let k0 = -1, a0 = 5 * D2;
    for (let k = Math.ceil(s0 / h) + 1; k < n; k++) { if (most(CH, k, 30) + 1e-9 <= a0) continue; const s = k * h; if (skip.some(q => Math.abs(q - s) < 6)) continue; const a = amp(H, k, 30); if (a > a0 && a < 45 * D2) { a0 = a; k0 = k; } }
    if (k0 < 0) break; const sK = k0 * h; let best = null;
    for (const la of [8, 14, 22, 30, 40]) for (const lb of [8, 14, 22, 30, 40]) { const sa = Math.max(s0, sK - la), sb = Math.min(R.len, sK + lb); if ((sa > s0 && sK - la < s0) || sb - sa < 8) continue;
      const A = polyAt(R, sa), B = polyAt(R, sb), hA = H[Math.round(sa / h)], hB = H[Math.min(n, Math.round(sb / h))], ch = Math.hypot(B.x - A.x, B.z - A.z), m = Math.max(4, Math.ceil(ch / 1.5)), P = []; let good = true;
      const tA = sa <= s0 + 1e-6 ? [A.ux, A.uz] : [Math.sin(hA), -Math.cos(hA)], tB = [Math.sin(hB), -Math.cos(hB)];
      for (let j = 0; j <= m; j++) { const u = j / m, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c = 3 * u2 - 2 * u3, d = u3 - u2; P.push([a * A.x + b * ch * tA[0] + c * B.x + d * ch * tB[0], a * A.z + b * ch * tA[1] + c * B.z + d * ch * tB[1]]); }
      for (let j = 1; j < m && good; j++) { let q = 1e9; for (let s = Math.max(sa, sa + (sb - sa) * j / m - 6); q > dev && s <= Math.min(sb, sa + (sb - sa) * j / m + 6); s += 1) { const g = polyAt(R, s); q = Math.min(q, Math.hypot(g.x - P[j][0], g.z - P[j][1])); } if (q > dev) good = false; }
      if (!good) continue; const Q = polyOf(P), HQ = heads(Q), CQ = cum(HQ); let w = 0; for (let k = 1; k < HQ.length - 1; k++) if (most(CQ, k, 30) + 1e-9 > w) w = Math.max(w, amp(HQ, k, 30)); if (w > 0.7 * a0 || (best && w >= best.w - 0.3 * D2)) continue;
      for (let j = 1; j < P.length && good; j++) { const l = Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]) || 1; if (!ok(P[j][0], P[j][1], (P[j][0] - P[j - 1][0]) / l, (P[j][1] - P[j - 1][1]) / l, j < 3 || j > m - 3)) good = false; }
      if (good) best = { w, sa, sb, P }; }
    if (!best) { skip.push(sK); continue; }
    const sub = (a, b) => { const out = []; if (b - a < 1e-6) return out; const p = polyAt(R, a), q = polyAt(R, b); out.push([p.x, p.z]); for (let k = 0; k < R.cum.length; k++) if (R.cum[k] > a + 1e-6 && R.cum[k] < b - 1e-6) out.push(R.pts[k]); out.push([q.x, q.z]); return out; };
    R = polyOf(sub(0, best.sa).concat(best.P, sub(best.sb, R.len))); done++; }
  return done ? R : null;
}

// (round 7 iteration 2, Q7) an EVEN turn: the path resampled every 0.5 m and smoothed along its length (biweight, half-width W m, shrinking to 0 at both ends, so
// both ends and their directions stay). A painted lead-off curve is a polyline of vertices 2-5 m apart that turn 5-25 deg each, and the fillets between two
// graph links are arcs with straights between them: the nose followed every change of curvature (at 8 x video speed 0.5 -> 3.6 -> 1.3 -> 4.2 deg per frame in one turn).
// A turn of radius r moves inward by W^2 / 14 r (W = 7 m, r = 12 m: 0.3 m). Where a smoothed point would fail opt.ok and the path's own point passes it, the
// path stays as it was over +-W -> the new { pts, cum, len } | null [inf: W]
export function smoothPath(R0, opt) {
  const W = opt.W ?? 7, ok = opt.ok, m = Math.max(4, Math.ceil(R0.len / 0.5)), h = R0.len / m; if (!(R0.len > 2 * W)) return null;
  const X = new Float64Array(m + 1), Z = new Float64Array(m + 1), GX = new Float64Array(m + 1), GZ = new Float64Array(m + 1), keep = new Float64Array(m + 1);
  for (let k = 0; k <= m; k++) { const q = polyAt(R0, k * h); X[k] = q.x; Z[k] = q.z; }
  for (let k = 0; k <= m; k++) { const w = Math.min(W, k * h, (m - k) * h), n = Math.ceil(w / h); if (w < h) { GX[k] = X[k]; GZ[k] = Z[k]; continue; }
    let sw = 0, sx = 0, sz = 0; for (let j = -n; j <= n; j++) { const u = j * h / w; if (u <= -1 || u >= 1) continue; const g = (1 - u * u) ** 2; sw += g; sx += g * X[k + j]; sz += g * Z[k + j]; } GX[k] = sx / sw; GZ[k] = sz / sw; }
  const dirOf = (A, B, k) => { const i = Math.max(0, k - 1), j = Math.min(m, k + 1), x = A[j] - A[i], z = B[j] - B[i], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  if (ok) for (let it = 0; it < 2; it++) { let bad = 0; for (let k = 1; k < m; k++) { if (Math.hypot(GX[k] - X[k], GZ[k] - Z[k]) < 0.02) continue; const d = dirOf(GX, GZ, k); if (ok(GX[k], GZ[k], d[0], d[1])) continue; const e = dirOf(X, Z, k); if (!ok(X[k], Z[k], e[0], e[1])) continue;
      bad++; const n = Math.ceil(W / h); for (let j = Math.max(0, k - 2 * n); j <= Math.min(m, k + 2 * n); j++) keep[j] = Math.max(keep[j], Math.min(1, 2 - Math.abs(j - k) / n)); }
    if (!bad) break; if (it) return null; for (let k = 0; k <= m; k++) { GX[k] += (X[k] - GX[k]) * keep[k]; GZ[k] += (Z[k] - GZ[k]) * keep[k]; } }
  const P = []; for (let k = 0; k <= m; k++) P.push([GX[k], GZ[k]]); return polyOf(P);
}

// (round 7 iteration 2, Q7) the first metres of an arrival's next path: it starts at a report, where smoothPath leaves both ends as they are, and the way from there to the graph's line
// turned the nose by 12 deg in a second, held it for a second and then turned it by the other 20 deg of the corner (video P, the corner into the hangar row). One cubic from the
// start - along opt.h0, the direction the aircraft arrives there with - to a point 12 to 45 m along the path, tangent to it there, replaces the stretch where that halves the changes
// of curvature (the sum of their squares over 1-m steps, the straight arrival included), stays within opt.dev (1.5 m) of the path and passes opt.ok -> the new path | null [inf: every limit]
export function evenStart(R, opt) {
  const D2 = Math.PI / 180, ok = opt.ok, dev = opt.dev ?? 1.5, h0 = opt.h0; if (h0 == null || !(R.len > 15)) return null; const S = Math.min(60, R.len);
  const rough = (Q, L) => { const n = Math.max(3, Math.ceil(L)), H = []; for (let k = 0; k <= n; k++) { const s = Q.len * 0 + L * k / n, a = polyAt(Q, Math.max(0, s - 1)), b = polyAt(Q, Math.min(Q.len, s + 1)); H.push(Math.atan2(b.x - a.x, -(b.z - a.z))); }
    let j = 0, q = wrapPi(H[0] - h0), tv = Math.abs(q), sum = q; j += q * q; for (let k = 1; k <= n; k++) { const d = wrapPi(H[k] - H[k - 1]); j += (d - q) ** 2; q = d; tv += Math.abs(d); sum += d; } return { j, tv, net: Math.abs(sum) }; };
  const T0 = rough(R, S); if (T0.tv < 15 * D2 || T0.tv > 120 * D2) return null; const A = R.pts[0], tA = [Math.sin(h0), -Math.cos(h0)]; let best = null;
  for (let sb = 12; sb <= Math.min(45, R.len - 2); sb += 3) { const B = polyAt(R, sb), ch = Math.hypot(B.x - A[0], B.z - A[1]); if (ch < 6) continue;
    for (const ma of [0.6, 0.8, 1, 1.2, 1.4]) for (const mb of [0.6, 0.8, 1, 1.2, 1.4]) { const m = Math.max(6, Math.ceil(ch)), P = []; let good = true;
      for (let j = 0; j <= m; j++) { const u = j / m, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * ch * ma, c = 3 * u2 - 2 * u3, d = (u3 - u2) * ch * mb; P.push([a * A[0] + b * tA[0] + c * B.x + d * B.ux, a * A[1] + b * tA[1] + c * B.z + d * B.uz]); }
      for (let j = 1; j < m && good; j++) { let q = 1e9; for (let s = Math.max(0, sb * j / m - 6); q > dev && s <= Math.min(R.len, sb * j / m + 6); s += 1) { const g = polyAt(R, s); q = Math.min(q, Math.hypot(g.x - P[j][0], g.z - P[j][1])); } good = q <= dev; }
      if (!good) continue; const out = P.map(q => [q[0], q[1]]); for (let k = 0; k < R.cum.length; k++) if (R.cum[k] > sb + 0.2) out.push(R.pts[k]); const Q = polyOf(out), T = rough(Q, Math.min(S, Q.len)); if (T.j > 0.5 * T0.j || T.tv > T0.tv + 3 * D2 || (best && T.j >= best.j)) continue;
      for (let j = 1; j < P.length && good; j++) { const l = Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]) || 1; good = ok(P[j][0], P[j][1], (P[j][0] - P[j - 1][0]) / l, (P[j][1] - P[j - 1][1]) / l, j < 3 || j > m - 3); }
      if (good) best = { j: T.j, Q }; } }
  return best ? best.Q : null;
}

// ---------------------------------------------------------------- ground speed profile
// opt: { acc, dec, lat, w (rad/s), pivotW (rad/s), cap(s) -> m/s, vTyp (cruise floor before a stop is added), vCont (round 4),
//        lu: { len (m), lat (m/s2), w (rad/s), vmax (m/s) } (round 4 iteration 2: a line-up section at the end of the path) }
export function profilePath(R, D, v0, v1, opt) {
  const L = Math.max(R.len, 1e-3), n = Math.max(3, Math.min(1200, Math.ceil(L / 1.0) + 1)), h = L / (n - 1);
  const S = new Float64Array(n), cap = new Float64Array(n), dwell = new Float64Array(n);
  const hd = new Float64Array(n);
  for (let i = 0; i < n; i++) { S[i] = i * h; const p = polyAt(R, Math.min(L, S[i] + 1e-6)); hd[i] = Math.atan2(p.ux, -p.uz); }
  const w = Math.max(2, 2 * h), wi = Math.max(1, Math.round(w / h));
  const rr = new Float64Array(n); let iM = -1;   // local radius; iM: the first sample of a line-up section (the speed only falls from there)
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - wi), b = Math.min(n - 1, i + wi);
    const dth = Math.abs(wrapPi(hd[b] - hd[a])), span = (b - a) * h || h;
    const r = dth > 1e-3 ? span / dth : 1e6;
    cap[i] = Math.min(opt.cap ? opt.cap(S[i]) : 10, Math.sqrt(opt.lat * r), opt.w * r);
    rr[i] = r;
  }
  // (round 5, V3) through a corner (local radius < 100 m) the cap is the corner's lowest within +-8 m: the local radius of a filleted polyline
  // (arc points every <= 10 deg) varies from sample to sample, and the profile ran a speed sawtooth through case P's exit turn (9.4 -> 8.7 ->
  // 9.2 -> 8.2 -> 10.3 -> 8.5 kt, 1-2.6 m/s2) [inf: 8 m, 100 m]
  // (only where the path is still drivable in time with it: a tight hole keeps the per-sample caps)
  const capRaw = cap.slice();
  { const cw = Math.max(1, Math.round((opt.cornerW ?? 8) / h)), cm = new Float64Array(n);
    for (let i = 0; i < n; i++) { let mn = cap[i]; if (rr[i] < 100) for (let j = Math.max(0, i - cw); j <= Math.min(n - 1, i + cw); j++) if (rr[j] < 100) mn = Math.min(mn, cap[j]); cm[i] = mn; }
    cap.set(cm); }
  // (round 4 iteration 2, F2) a LINE-UP section (a taxi onto the runway for a take-off): from the first turning sample (radius < 60 m)
  // of the last opt.lu.len m of the path to its end - the turn onto the runway and whatever bends follow it. There: gentler corner speeds
  // (lateral opt.lu.lat, turn rate opt.lu.w), at most opt.lu.vmax, and (run below) a speed that never rises again - case S turned 85 deg
  // onto 28L at 10-14 kt with ~2 m/s2 lateral and a speed sawtooth
  const turnI = [];
  const luCaps = () => { if (iM >= 0) for (let k = iM; k < n; k++) { const r = rr[k]; cap[k] = Math.min(cap[k], Math.sqrt(opt.lu.lat * r), opt.lu.w * r, opt.lu.vmax); } };
  if (opt.lu) {
    for (let k = 0; k < n; k++) if (S[k] >= L - opt.lu.len && rr[k] < 60) { iM = k; break; }
    luCaps();
  }
  // turn-arounds (sharp vertices > 150 deg kept by filletPath): stop and pivot there
  for (let k = 1; k < R.pts.length - 1; k++) {
    const A = R.pts[k - 1], B = R.pts[k], C = R.pts[k + 1];
    const th = Math.abs(wrapPi(Math.atan2(C[0] - B[0], -(C[1] - B[1])) - Math.atan2(B[0] - A[0], -(B[1] - A[1]))));
    if (th > 150 * Math.PI / 180) { const i = clamp(Math.round(R.cum[k] / h), 0, n - 1); cap[i] = 0; dwell[i] += th / opt.pivotW; turnI.push(i); }
  }
  // (round 4 iteration 3, F10) a pivot before the start: the body stands at rest heading away from the path's first direction
  if (opt.dwell0 > 0) dwell[0] += opt.dwell0;
  const start = Math.max(0, v0), end = Math.max(0, v1);
  const run = (vc, stopAt) => {
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let c = cap[i];
      if (vc != null) c = Math.min(c, Math.max(vc, Math.sqrt(Math.max(0, start * start - 2 * opt.dec * S[i])), Math.sqrt(Math.max(0, end * end - 2 * opt.acc * (L - S[i])))));
      if (stopAt === i) c = 0;
      v[i] = c;
    }
    v[0] = Math.min(Math.max(v[0], start), start); v[n - 1] = Math.min(v[n - 1], end);
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * opt.acc * h));
    // (round 5, V3: opt.decLo below opt.vLo - a roll-out brakes at its roll-out rate at speed and gently at taxi speed)
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * (opt.decLo != null && v[i + 1] < (opt.vLo ?? 0) ? opt.decLo : opt.dec) * h));
    // (F2) monotonic line-up: from the first turn of the line-up section on, the speed never rises again (only lowers values, so the
    // acceleration / braking limits above still hold)
    if (iM >= 0) for (let i = Math.max(iM, stopAt) + 1; i < n; i++) v[i] = Math.min(v[i], v[i - 1]);
    let T = 0; const tA = new Float64Array(n);
    for (let i = 1; i < n; i++) { T += dwell[i - 1]; T += 2 * h / Math.max(0.05, v[i - 1] + v[i]); tA[i] = T; }
    T += dwell[n - 1];
    return { v, tA, T };
  };
  let base = run(null, -1);
  if (base.T > D * 1.15) { const capSm = cap.slice(); cap.set(capRaw); luCaps(); for (const i of turnI) cap[i] = 0; const b2 = run(null, -1); if (b2.T < base.T) base = b2; else cap.set(capSm); }
  const out = { R, D, S, h, n, dwell, startErr: start - base.v[0], tmin: base.T, feasible: base.T <= D * 1.15 };
  let pr = base;
  if (base.T < D) {
    // slack: lower cruise speed first (not below vTyp), then one stop
    // (round 4, E7: when BOTH ends move (> 1 m/s) the cruise may go down to half the slower end speed, >= opt.vCont (1.5 m/s) - a
    // continuous taxi that fits the two fixes is preferred to a stop in the middle of the hole: case S stopped for ~16 s inside a
    // 48-s hole whose two fixes both moved at 6-9 kt, nobody within 81 m) [inf: 0.5, 1.5 m/s]
    const vMax = Math.max(...base.v), vC = start > 1 && end > 1 ? Math.max(opt.vCont ?? 1.5, 0.5 * Math.min(start, end)) : Infinity, vTyp = Math.min(opt.vTyp ?? 4, vMax, vC);
    const tTyp = run(vTyp, -1);
    if (tTyp.T >= D) {
      let lo = vTyp, hi = vMax;
      for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (run(m, -1).T > D) lo = m; else hi = m; }
      pr = run(hi, -1);
    } else {
      // (round 5 iteration 3, G7) unless the path starts or ends at rest (a wait there, below), the spare time is spread over the whole path
      // first: the cruise goes on down to opt.vSlow before a stop is put in - a stop at the slowest point of a route that crossed 28R put the
      // landed PC-12 of case P to 0.6 kt at the far runway edge, then it accelerated again
      let spread = null;
      if (start >= 0.5 && end >= 0.5 && opt.vSlow > 0 && opt.vSlow < vTyp && run(opt.vSlow, -1).T >= D) {
        let lo = opt.vSlow, hi = vTyp;
        for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (run(m, -1).T > D) lo = m; else hi = m; }
        spread = run(hi, -1); out.spread = hi;
      }
      if (spread) pr = spread;
      else {
      // where to stop: at the start if v0 is (nearly) zero, at the end if v1 is, else at the slowest interior point
      let k;
      if (start < 0.5) k = 0;
      else if (end < 0.5) k = n - 1;
      // (F2: never inside a line-up section - the speed there only falls - but before it)
      // (round 5 iteration 3, G7: and never where opt.stopOk says no - on a runway or between it and its holding position)
      else { const iEnd = iM > 1 ? iM : n - 1; let bi = -1, bv = 1e9; for (let i = 1; i < iEnd; i++) if (cap[i] < bv - 1e-6 && (!opt.stopOk || opt.stopOk(S[i]))) { bv = cap[i]; bi = i; }
        if (bi < 0) { bv = 1e9; bi = Math.floor(iEnd / 2); for (let i = 1; i < iEnd; i++) if (cap[i] < bv - 1e-6) { bv = cap[i]; bi = i; } } k = bi; }
      const pr2 = run(vTyp, k); const extra = Math.max(0, D - pr2.T); dwell[k] += extra; pr = run(vTyp, k);
      out.stop = { i: k, s: S[k], dur: extra };
      }
    }
  }
  out.v = pr.v; out.tA = pr.tA; out.T = pr.T; out.scale = pr.T > 0 ? pr.T / D : 1;
  return out;
}
export function profAt(P, t) {
  const tt = clamp(t, 0, P.D) * P.scale; const { v, tA, dwell, S, h, n } = P;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tA[m] <= tt) lo = m; else hi = m; }
  // within the dwell at lo?
  const dep = tA[lo] + dwell[lo];
  if (tt < dep) return { s: S[lo], v: 0 };
  if (lo >= n - 1) return { s: S[n - 1], v: v[n - 1] };
  const tau = Math.min(tt - dep, tA[lo + 1] - dep), a = (v[lo + 1] * v[lo + 1] - v[lo] * v[lo]) / (2 * h);
  let s, vv;
  if (Math.abs(a) < 1e-6) { s = S[lo] + v[lo] * tau; vv = v[lo]; }
  else { s = S[lo] + v[lo] * tau + 0.5 * a * tau * tau; vv = v[lo] + a * tau; }
  return { s: Math.min(S[lo + 1], Math.max(S[lo], s)), v: Math.max(0, vv * P.scale) };   // d s / d t_real = v_profile * scale
}

// ---------------------------------------------------------------- air-hole curve
export function geoHermite(p0, d0, s0, p1, d1, s1, D) {
  const ch = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1e-3;
  const sm = Math.max(1e-3, (s0 + s1) / 2), w0 = s0 / sm, w1 = s1 / sm;
  const pt = (k, u) => { const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return [h00 * p0[0] + h10 * k * w0 * d0[0] + h01 * p1[0] + h11 * k * w1 * d1[0], h00 * p0[1] + h10 * k * w0 * d0[1] + h01 * p1[1] + h11 * k * w1 * d1[1]]; };
  const len = (k, m = 32) => { let L = 0, q = pt(k, 0); for (let j = 1; j <= m; j++) { const r = pt(k, j / m); L += Math.hypot(r[0] - q[0], r[1] - q[1]); q = r; } return L; };
  const Ld = D * sm;
  let k = ch; const Lnat = len(ch);
  if (Ld < Lnat) { let lo = 0.25 * ch, hi = ch; if (len(lo) < Ld) { for (let it = 0; it < 18; it++) { const m = (lo + hi) / 2; if (len(m) < Ld) lo = m; else hi = m; } k = (lo + hi) / 2; } else k = lo; }
  else if (Ld > Lnat) { let lo = ch, hi = Math.max(ch, 1.6 * Ld); if (len(hi) > Ld) { for (let it = 0; it < 20; it++) { const m = (lo + hi) / 2; if (len(m) > Ld) hi = m; else lo = m; } k = (lo + hi) / 2; } else k = hi; }
  // arc-length table
  const M = 64, U = new Float64Array(M + 1), Ls = new Float64Array(M + 1); let q = pt(k, 0);
  for (let j = 1; j <= M; j++) { const r = pt(k, j / M); Ls[j] = Ls[j - 1] + Math.hypot(r[0] - q[0], r[1] - q[1]); U[j] = j / M; q = r; }
  const Lc = Ls[M];
  // speed along the curve: linear from s0 to s1 plus a flat-topped correction (ramps of RAMP x D) that makes the length Lc -
  // the excess over the reported speeds is spread over the hole instead of peaking in its middle (a cubic would put 1.5 x
  // the mean excess there)
  const RAMP = 0.15, a0 = Math.min(s0, 2.1 * Lc / D), a1 = Math.min(s1, 2.1 * Lc / D);
  const wU = (u) => Math.min(1, u / RAMP, (1 - u) / RAMP);
  const E = (Lc / D - (a0 + a1) / 2) / (1 - RAMP);
  const vU = (u) => Math.max(0.3 * Math.min(a0, a1), a0 + (a1 - a0) * u + E * wU(u));
  const NS = 96, SU = new Float64Array(NS + 1); for (let j = 1; j <= NS; j++) SU[j] = SU[j - 1] + D / NS * 0.5 * (vU((j - 1) / NS) + vU(j / NS));
  const sc = SU[NS] > 0 ? Lc / SU[NS] : 1;
  const at = (t) => {
    const u = clamp(t / D, 0, 1), jf = u * NS, j0 = Math.min(NS - 1, Math.floor(jf)), fr = jf - j0;
    const v = vU(u) * sc, s = (SU[j0] + (SU[j0 + 1] - SU[j0]) * fr) * sc;
    let lo = 0, hi = M; const ss = clamp(s, 0, Lc); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (Ls[m] <= ss) lo = m; else hi = m; }
    const f = (ss - Ls[lo]) / ((Ls[hi] - Ls[lo]) || 1e-9), uu = U[lo] + (U[hi] - U[lo]) * f;
    const P = pt(k, uu), P2 = pt(k, Math.min(1, uu + 1e-3)), P1 = pt(k, Math.max(0, uu - 1e-3));
    const tx = P2[0] - P1[0], tz = P2[1] - P1[1], tl = Math.hypot(tx, tz) || 1e-9;
    return { x: P[0], z: P[1], vx: tx / tl * v, vz: tz / tl * v, s, v };
  };
  return { at, len: Lc, k, chord: ch, Ld };
}

// ---------------------------------------------------------------- turn-limited flight path (fix round 2)
// geoHermite can turn far tighter than an aircraft does when the two reported directions differ a lot (downwind -> final:
// a 180-deg hairpin of < 100 m radius; the kinematic body swung wide by 300-700 m and was re-placed). The maximum curvature
// of the Hermite shape is checked (hermiteMaxCurv); above 1 / rMin the hole is flown as a Dubins path instead:
//   dubinsCSC(p0, d0, p1, d1, r)            -> { pts, len }   shortest turn-straight-turn path (LSL, RSR, LSR, RSL) of radius r
//                                                            from p0 heading d0 (unit) to p1 heading d1 (world x east, z south)
//   turnFlight(p0, d0, s0, p1, d1, s1, D, r, opt) -> like geoHermite (.at(t) = { x, z, vx, vz, s, v }, .len): the Dubins
//                                                            path, lengthened by a straight on the initial heading (a longer
//                                                            downwind / upwind) until it is as long as the reported speeds fly
//                                                            in D; opt.final = m of straight final into p1 (a landing);
//                                                            opt.initial = m straight on d0 before the first turn (a climb-out)
//   climbTurn(p0, d0, s0, p1, d1, s1, D, q, Lr) -> the same (round 9) for one turn onto p1: straight on d0, rolled into over Lr m, then a constant radius that reaches p1 along d1 - the widest there
//                                                            is for q = 1, q x that one with a roll-out and a straight behind it for q < 1. null: p1 does not lie on the side d1 turns to, or
//                                                            leaves no room for it
export function climbTurn(p0, d0, s0, p1, d1, s1, D, q, Lr) {
  const n = [-d0[1], d0[0]], px = p1[0] - p0[0], pz = p1[1] - p0[1], along = px * d0[0] + pz * d0[1], ac = px * n[0] + pz * n[1], dA = Math.atan2(d1[0] * n[0] + d1[1] * n[1], d1[0] * d0[0] + d1[1] * d0[1]), sg = Math.sign(dA), A = Math.abs(dA), lat = ac * sg;
  if (!(A > 0.05 && A < 2 && lat > 1 && along > 0)) return null;
  // the turn alone, from its first metre: rolled into over Lr, out over Lo -> points [along, beside]
  const turn = (r, Lo) => { const Li = Math.min(Lr, r * A * (Lo > 0 ? 0.9 : 1.9)), Le = Math.min(Lo, Li), Lc = Math.max(0, r * A - (Li + Le) / 2), L = Li + Lc + Le, m = Math.max(16, Math.ceil(L / 6)), h = L / m, k = (s) => (s < Li ? s / Li : s > L - Le ? (L - s) / Math.max(1e-6, Le) : 1) / r, P = [[0, 0]]; let a = 0, x = 0, y = 0;
    for (let j = 0; j < m; j++) { const am = a + k((j + 0.25) * h) * h / 2; x += Math.cos(am) * h; y += Math.sin(am) * h; a += k((j + 0.5) * h) * h; P.push([x, y]); } return P; };
  const beside = (r, Lo) => turn(r, Lo).at(-1)[1], root = (f, lo, hi) => { for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (f(m) < lat) lo = m; else hi = m; } return lo; };
  let R = root((r) => beside(r, 0), 50, 20000), Lo = 0, s = 0; if (q < 1) { R *= q; Lo = beside(R, Lr) <= lat ? Lr : root((l) => beside(R, l), 0, Lr); }
  const P = turn(R, Lo), E = P.at(-1); if (Lo >= Lr) s = Math.max(0, lat - E[1]) / Math.sin(A);
  const e = along - E[0] - s * Math.cos(A); if (!(e >= 0)) return null;
  const pts = e > 0.5 ? [p0] : []; for (const [x, y] of P) pts.push([p0[0] + d0[0] * (e + x) + n[0] * sg * y, p0[1] + d0[1] * (e + x) + n[1] * sg * y]);
  if (s > 0.5) pts.push(p1); else pts[pts.length - 1] = p1;
  const W = polyOf(pts), k = W.len / (D * Math.max(1e-3, (s0 + s1) / 2)), on = (g) => (t) => { const tt = clamp(t, 0, D), v = k * (s0 + (s1 - s0) * tt / D), l = k * (s0 * tt + (s1 - s0) * tt * tt / (2 * D)), p = g(W, l); return { x: p.x, z: p.z, vx: p.ux * v, vz: p.uz * v, s: l, v }; };
  return { at: on(polyAtSmooth), atRaw: on(polyAt), atS: (l) => polyAtSmooth(W, l), len: W.len, k, R, e, gentle: true };
}
export function hermiteMaxCurv(G, D, n = 48) {
  let kMax = 0, prev = null, pp = null;
  for (let j = 0; j <= n; j++) { const q = G.at(D * j / n); if (pp && prev) { const a1 = Math.atan2(prev[0] - pp[0], prev[1] - pp[1]), a2 = Math.atan2(q.x - prev[0], q.z - prev[1]), ds = Math.hypot(q.x - prev[0], q.z - prev[1]); if (ds > 0.5) kMax = Math.max(kMax, Math.abs(wrapPi(a2 - a1)) / ds); } pp = prev; prev = [q.x, q.z]; }
  return kMax;
}
// (round 6, H3) only = +1 / -1: a turn-straight-turn path whose two turns are both left (CCW) / both right and together turn by no more than
// the heading change itself (no loop) - null when there is none
// lenOnly: no points, only the drawn polyline's length (plen) - the bisections of turnFlight need no more, and the take-off ladder builds 1e5 paths
export function dubinsCSC(p0, d0, p1, d1, r, only = 0, lenOnly = false) {
  // standard frame: X = x, Y = -z (north up, CCW positive)
  const P0 = [p0[0], -p0[1]], P1 = [p1[0], -p1[1]], a0 = Math.atan2(-d0[1], d0[0]), a1 = Math.atan2(-d1[1], d1[0]);
  const ctr = (P, a, s) => [P[0] - s * r * Math.sin(a), P[1] + s * r * Math.cos(a)];   // s = +1 left (CCW), -1 right
  const mod2 = (x) => { x %= 2 * Math.PI; return x < 0 ? x + 2 * Math.PI : x; };
  let best = null;
  for (const s0 of [1, -1]) for (const s1 of [1, -1]) {
    if (only && (s0 !== only || s1 !== only)) continue;
    const c0 = ctr(P0, a0, s0), c1 = ctr(P1, a1, s1), vx = c1[0] - c0[0], vy = c1[1] - c0[1], Dd = Math.hypot(vx, vy), phi = Math.atan2(vy, vx);
    let al, L;
    if (s0 === s1) { al = phi; L = Dd; }
    else { if (Dd < 2 * r) continue; const q = Math.asin(clamp(2 * r * s0 / Dd, -1, 1)); al = phi + q; L = Dd * Math.cos(q); }
    const t0 = [c0[0] + s0 * r * Math.sin(al), c0[1] - s0 * r * Math.cos(al)], t1 = [c1[0] + s1 * r * Math.sin(al), c1[1] - s1 * r * Math.cos(al)];
    const A0 = s0 > 0 ? mod2(al - a0) : mod2(a0 - al), A1 = s1 > 0 ? mod2(a1 - al) : mod2(al - a1);
    const tot = r * A0 + Math.max(0, L) + r * A1;
    if (only && A0 + A1 > Math.abs(wrapPi(a1 - a0)) + 0.02) continue;
    if (!best || tot < best.tot) best = { tot, L, s0, s1, c0, c1, t0, t1, A0, A1, a0, al };
  }
  if (!best) return null;
  const chord = (A) => { const m = Math.max(1, Math.ceil(A / (5 * Math.PI / 180))); return m * 2 * r * Math.sin(A / (2 * m)); }, plen = chord(best.A0) + Math.max(0, best.L) + chord(best.A1);
  if (lenOnly) return { plen, s0: best.s0, s1: best.s1, A0: best.A0, A1: best.A1 };
  const pts = [], B = best, push = (X, Y) => pts.push([X, -Y]);
  const arc = (c, s, aStart, A) => { const m = Math.max(1, Math.ceil(A / (5 * Math.PI / 180))); for (let k = 0; k <= m; k++) { const a = aStart + s * A * k / m; push(c[0] + s * r * Math.sin(a), c[1] - s * r * Math.cos(a)); } };
  arc(B.c0, B.s0, B.a0, B.A0); arc(B.c1, B.s1, B.al, B.A1);
  return { pts, plen, len: B.tot, s0: B.s0, s1: B.s1, A0: B.A0, A1: B.A1 };
}
// (round 5, V2 / V6) a GENTLE join for small heading / offset changes: e m straight on d0 from p0, a natural cubic Hermite (tangent
// scale = its own chord) to the point fin m before p1, arriving along d1, then fin m straight into p1. Its curvature is continuous inside
// the Hermite and small where the join turns little - the Dubins path of turnFlight turns at its full bank radius for any change, so a
// 1-deg / 1-m join after a take-off became two short 25-deg arcs (case S rocked -4.5 -> +5.5 deg at 45-70 ft).
//   -> { at, len, k, kMax (1/m, the Hermite part), gentle: true } | null (the Hermite would run backward / too short)
export function straightHermite(p0, d0, s0, p1, d1, s1, D, e, fin = 0, n = 48) {
  const S = [p0[0] + d0[0] * e, p0[1] + d0[1] * e], F = [p1[0] - d1[0] * fin, p1[1] - d1[1] * fin];
  const cx = F[0] - S[0], cz = F[1] - S[1], ch = Math.hypot(cx, cz); if (ch < 5 || (cx * d0[0] + cz * d0[1]) / ch < 0.1 || (cx * d1[0] + cz * d1[1]) / ch < 0.1) return null;
  const pts = e > 0.5 ? [p0] : [];
  for (let j = 0; j <= n; j++) { const u = j / n, u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    pts.push([h00 * S[0] + h10 * ch * d0[0] + h01 * F[0] + h11 * ch * d1[0], h00 * S[1] + h10 * ch * d0[1] + h01 * F[1] + h11 * ch * d1[1]]); }
  if (fin > 0.5) pts.push(p1);
  const i0 = e > 0.5 ? 1 : 0; let kMax = 0;
  for (let j = i0 + 1; j < i0 + n; j++) { const a = pts[j - 1], b = pts[j], c = pts[j + 1], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l1 > 1e-6 && l2 > 1e-6) kMax = Math.max(kMax, Math.abs(wrapPi(Math.atan2(c[0] - b[0], -(c[1] - b[1])) - Math.atan2(b[0] - a[0], -(b[1] - a[1])))) / (0.5 * (l1 + l2))); }
  const R = polyOf(pts), k = R.len / (D * Math.max(1e-3, (s0 + s1) / 2));
  const at = (t) => { const tt = clamp(t, 0, D), v = k * (s0 + (s1 - s0) * tt / D), s = k * (s0 * tt + (s1 - s0) * tt * tt / (2 * D)); const p = polyAtSmooth(R, s); return { x: p.x, z: p.z, vx: p.ux * v, vz: p.uz * v, s, v }; };
  // (round 5 iteration 2: atRaw - the direction of the polyline segment, as before polyAtSmooth; the plan validators' bank checks read it,
  // so a plan is chosen as it was)
  const atRaw = (t) => { const tt = clamp(t, 0, D), v = k * (s0 + (s1 - s0) * tt / D), s = k * (s0 * tt + (s1 - s0) * tt * tt / (2 * D)); const p = polyAt(R, s); return { x: p.x, z: p.z, vx: p.ux * v, vz: p.uz * v, s, v }; };
  // (round 5 iteration 3, G3) atS(s): the point and smooth direction at arc length s (traffic.js retimePath re-times the path along it)
  const atS = (s) => polyAtSmooth(R, s);
  return { at, atRaw, atS, len: R.len, k, kMax, gentle: true };
}
export function turnFlight(p0, d0, s0, p1, d1, s1, D, r, opt = {}) {
  // opt.initial: m flown straight on the initial heading first (a climb-out before the first turn)
  const fin = opt.final || 0, P1f = fin > 0 ? [p1[0] - d1[0] * fin, p1[1] - d1[1] * fin] : p1, e0 = opt.initial || 0;
  // (round 6, H3) opt.noRev (a hole between two observed fixes): where the heading changes one way by more than 3 deg, the two turns go
  // that way too (LSL / RSR without a loop) whenever such a path fits the time the reported speeds fly; the shortest path otherwise. The
  // shortest (LSR) turned case S's climbing turn 10 deg past the first observed fix's track and back the other way into it: the wings rolled
  // -22 -> +21 -> 0 deg within 4 s at the end of the turn
  // (only where the shortest path itself turns back by more than 3 deg at either end - every other path stays as it was: applied to every path,
  // the one-way variant changed which climb-out a forced touch-and-go took, weekday window)
  const dA = wrapPi(Math.atan2(-d1[1], d1[0]) - Math.atan2(-d0[1], d0[0])), only = opt.noRev && Math.abs(dA) > 3 * Math.PI / 180 ? Math.sign(dA) : 0;
  let one = 0;
  const build = (e) => { const S = [p0[0] + d0[0] * (e + e0), p0[1] + d0[1] * (e + e0)]; const C = dubinsCSC(S, d0, P1f, d1, r, one); if (!C) return null;
    const pts = (e + e0 > 0.5 ? [p0] : []).concat(C.pts); if (fin > 0) pts.push(p1); pts.C = C; return pts; };
  const Lreq = D * Math.max(1e-3, (s0 + s1) / 2);
  // (round 6: the bisection on the lengths alone, the points built once at the end - the same lengths, 5 x faster)
  const lenAt = (e) => { const C = dubinsCSC([p0[0] + d0[0] * (e + e0), p0[1] + d0[1] * (e + e0)], d0, P1f, d1, r, one, true); return C ? (e + e0 > 0.5 ? e + e0 : 0) + C.plen + fin : null; };
  const fit = () => { const L0 = lenAt(0); if (L0 == null) return null; let eB = 0;
    if (L0 < 0.97 * Lreq) {           // time to spare: fly on along the initial heading first (bisection on the extension)
      let lo = 0, hi = Lreq, bestE = Math.abs(L0 - Lreq);
      for (let it = 0; it < 30 && hi - lo > 1e-3; it++) { const m = (lo + hi) / 2, Lm = lenAt(m); if (Lm == null) { hi = m; continue; } if (Math.abs(Lm - Lreq) < bestE) { bestE = Math.abs(Lm - Lreq); eB = m; } if (Lm < Lreq) lo = m; else hi = m; } }
    return build(eB); };
  let pts = fit(); if (!pts) return null;
  // the arc turned AGAINST the heading change (a C of the other sign), deg
  const backDeg = (C) => !C || !only ? 0 : ((C.s0 !== only ? C.A0 : 0) + (C.s1 !== only ? C.A1 : 0)) * 180 / Math.PI;
  if (only && backDeg(pts.C) > 3) { one = only; const L2 = lenAt(0); if (L2 != null && L2 <= 1.03 * Lreq) { const P3 = fit(); if (P3) pts = P3; else one = 0; } else one = 0; }
  const R = polyOf(pts);
  // speed: linear from s0 to s1, scaled so that the path is flown in D (k > 1: the data say faster than reported)
  const k = R.len / (D * Math.max(1e-3, (s0 + s1) / 2));
  const at = (t) => { const tt = clamp(t, 0, D), v = k * (s0 + (s1 - s0) * tt / D), s = k * (s0 * tt + (s1 - s0) * tt * tt / (2 * D)); const p = polyAtSmooth(R, s); return { x: p.x, z: p.z, vx: p.ux * v, vz: p.uz * v, s, v }; };
  const atRaw = (t) => { const tt = clamp(t, 0, D), v = k * (s0 + (s1 - s0) * tt / D), s = k * (s0 * tt + (s1 - s0) * tt * tt / (2 * D)); const p = polyAt(R, s); return { x: p.x, z: p.z, vx: p.ux * v, vz: p.uz * v, s, v }; };
  const atS = (s) => polyAtSmooth(R, s);
  return { at, atRaw, atS, len: R.len, k, dubins: true, noRev: !!one };
}

// the smooth height track through a run of reports (round 6 iteration 2, K3 / K4): nodes N = [{ t (s), y, sy, v, sv }] - heights y (m) with
// their standard error sy, vertical speeds v (m/s; null: none) with sv - and the values (yS, vS) at every node that minimise
//   sum w_i ((yS - y) / sy)^2 + sum ((vS - v) / sv)^2 + (1 / q) x integral of y''^2 dt
// over the piecewise cubics (Hermite) between the nodes: a cubic smoothing spline that also reads the reported vertical speeds. The integral
// term keeps the vertical acceleration small (q: m2/s3 - the larger, the closer to the reports). Outliers of both are down-weighted
// (w = 1 / (1 + (r / 2.5 s)^2), 4 rounds), unless both say the same. Banded Cholesky (half-bandwidth 3), O(n). -> { y: [], v: [] }
export function smoothHeights(N, q) {
  const n = N.length, m = 2 * n, w = new Array(n).fill(1), wr = new Array(n).fill(1), keep = new Uint8Array(n); let X = null;
  for (let it = 0; it < 4; it++) {
    const A = Array.from({ length: m }, () => [0, 0, 0, 0]), B = new Array(m).fill(0);     // A[i][k] = element (i, i - k), k = 0..3
    const add = (i, j, x) => { if (i >= j) A[i][i - j] += x; };
    for (let i = 0; i < n; i++) { const a = N[i], wy = w[i] / (a.sy * a.sy); A[2 * i][0] += wy; B[2 * i] += wy * a.y;
      if (a.v != null) { const wv = wr[i] / (a.sv * a.sv); A[2 * i + 1][0] += wv; B[2 * i + 1] += wv * a.v; } }
    for (let i = 0; i + 1 < n; i++) { const h = Math.max(0.05, N[i + 1].t - N[i].t), c = 1 / (q * h * h * h), K = [[12, 6 * h, -12, 6 * h], [6 * h, 4 * h * h, -6 * h, 2 * h * h], [-12, -6 * h, 12, -6 * h], [6 * h, 2 * h * h, -6 * h, 4 * h * h]];
      for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) add(2 * i + r, 2 * i + k, c * K[r][k]); }
    for (let i = 0; i < m; i++) A[i][0] += 1e-9;
    // Cholesky L (same band) and the two solves
    for (let i = 0; i < m; i++) for (let k = Math.min(3, i); k >= 0; k--) { const j = i - k; let x = A[i][k]; for (let l = Math.max(0, i - 3, j - 3); l < j; l++) x -= A[i][i - l] * A[j][j - l]; A[i][k] = k === 0 ? Math.sqrt(Math.max(1e-12, x)) : x / A[j][0]; }
    X = B; for (let i = 0; i < m; i++) { for (let k = 1; k <= Math.min(3, i); k++) X[i] -= A[i][k] * X[i - k]; X[i] /= A[i][0]; }
    for (let i = m - 1; i >= 0; i--) { for (let k = 1; k <= 3 && i + k < m; k++) X[i] -= A[i + k][k] * X[i + k]; X[i] /= A[i][0]; }
    for (let i = 0; i < n; i++) { const r = (X[2 * i] - N[i].y) / (2.5 * N[i].sy); w[i] = 1 / (1 + r * r); if (N[i].v != null) { const d = (X[2 * i + 1] - N[i].v) / (2.5 * N[i].sv); wr[i] = 1 / (1 + d * d); } }
    // (a report whose height AND vertical speed both lie off the fit on the same side is no outlier: it keeps its full weight from then on, with the reports beside it whose
    // vertical speeds lie off that way too - a climb that turned into a descent was drawn climbing on, 130 ft above its last two reports)
    const dv = (i) => N[i].v == null ? 0 : (N[i].v - X[2 * i + 1]) / N[i].sv;
    for (let i = 0; i < n; i++) { const d = dv(i), h = (N[i].y - X[2 * i]) / N[i].sy; if (!(d * h > 0 && Math.abs(d) > 2 && Math.abs(h) > 1)) continue;
      for (const s of [-1, 1]) for (let j = i; j >= 0 && j < n && dv(j) * d > 0 && Math.abs(dv(j)) > 1; j += s) keep[j] = 1; }
    for (let i = 0; i < n; i++) if (keep[i]) w[i] = wr[i] = 1;
  }
  return { y: N.map((_, i) => X[2 * i]), v: N.map((_, i) => X[2 * i + 1]) };
}
