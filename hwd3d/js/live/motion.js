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
  { const cw = Math.max(1, Math.round(8 / h)), cm = new Float64Array(n);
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
