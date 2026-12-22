// sha3d Phase 3 (P3-B): time-parameterised trajectories (new; the physical priors are cited in js/sim/perf.js).
// Pure ES module (node + browser). A Traj is a list of constant-acceleration segments along one path:
//   Traj = { kind, t0, t1, segs: [{t0, t1, s0Cm, s1Cm, v0Cms, v1Cms, aCms2, kind}], route, phases: [[t, phase]], ... }
// Segment boundaries are integers (ms, cm, cm/s). Inside a segment the position is the quadratic through (t0, s0) and
// (t1, s1) with the start speed v0 (so every segment ends exactly at its integer s1).
//
// Commit path (design §1.4): building a trajectory (groundTraj, pushTraj, approachTraj, landingTraj, takeoffTraj),
// timeAtS and sAt use integers, + - * /, Math.round / floor and Math.sqrt only. No Math.sin / cos / atan2 / hypot / exp /
// pow (tools/sim/test_traj.mjs wraps them and counts calls). evalTraj is DISPLAY evaluation and may use trigonometry.
// groundTraj also caps the speed where the displayed main gear would exceed a_lat / the yaw guard or the nose wheel would turn too fast (mainGearZones), so
// the gear follower is on the commit path and deterministic; every speed maximum of a taxi profile is held about 1 s (holdPeaks).
//
// Pose (docs/phase3/movement.md §1.1): evalTraj's x, z, hdg are one rigid body, the displayed nose-gear contact and body axis; ref is
// the centreline reference point of the commit path, which moves at gs; noseGs / mainGs are the displayed gears' own speeds.
// Heights stand on the drawn ground (js/geo.js groundY) in every phase; attitude and configuration are closed-form ramps of t.
//
// Reference point: s is the NOSE-GEAR station along the path (the taxi-graph centreline; the stand stop node is the
// nose-wheel stop, CLAUDE.md "Conventions"). The displayed gears are those of the main-gear model below. Air and runway trajectories use the runway axis: s = distance from the physical runway end of
// that landing / take-off direction (negative on the approach).

import { pointAt, pointAtDet, sinCosDet } from './path.js';
import { PERF } from './perf.js';
import { drawRange, PURPOSE } from './rng.js';
import { hdgVec, vecHdg, groundY } from '../geo.js';

export const TRAJ = {
  glideDeg: 3, tanGlide: 0.052407779283041196,      // AIP (mirror) PAPI 3 deg (aip_facts.ends.*.papi.angle_deg); tan 3 deg as a literal
  approachCm: 1200000,                              // straight-in from 12 km before the threshold (design §4.4) [inf]
  flareFromCm: 1200,                                // flare from 12 m (sfo3d attitude rule :3135) [inf]
  tdSinkCms: 100,                                   // touchdown sink 1 m/s (design §4.4) [inf]
  climbInMs: 5000,                                  // the climb angle of the type (perf.js climbCdeg +- climbSpreadCdeg per movement) builds up over 5 s x Vlof (a parabola, <= 0.3 g) and stays to the fade [inf]
  climbSpreadCdeg: 60, climbPitchDeg: 5,            // +- 0.6 deg between flights of one type (weight, day); the body stands 5 deg above the climb path [inf]
  flarePitchDeg: 4.5,                               // the flare raises the approach attitude (perf.js appPitchCdeg) to 4.5 deg [inf]
  fadeBeyondEndCm: 1500000,                         // the climb-out fades 15 km beyond the far runway end (design §4.4) [inf]
  rotateDegS: 3, rotatePitchDeg: 8,                 // rotate 3 deg/s to 8 deg at lift-off (sfo3d attitude :3138), on to the climb angle + 5 at the same rate [inf]
  gearMs: 7000, flapsMs: 12000, spoilersMs: 1500, flapsUpCms: 10546, spoilersDownCms: 2058,   // full travel times; take-off flaps in from 205 kt, spoilers from 40 kt (sfo3d attitude :3149-3152) [inf]
  rotMaxMs: 50000,                                  // AIP (mirror) AD 2.20 2.1.4.2: vacate within 50 s after touchdown
  rolloutDecCms2: 50,                                // roll-out before braking: idle reverse + drag 0.5 m/s^2 (inf)
  peakHoldMs: 1000,                                  // fix round 3 (V3-2): a taxi speed maximum holds >= 1 s (no 1 s step beyond its end speeds x 1 s + 0.1 m, design §5) [inf]
  src: 'inf', basis: 'design.md §4.2, §4.4; sfo3d@e3218d6 js/live/traffic.js attitude :3129-3154 (pitch, flare, gear / flap rules)',
};

// ------------------------------------------------------------------------------------------ runway geometry (integers)
let RWY = null;
/** runway-end geometry in integer cm (baked into data/sha_routes.json `runwayEnds` by tools/sim/build_routes.mjs) */
export function runwayGeom(airport) {
  const out = {};
  const ext = airport.extent && airport.extent.ring;
  for (const r of airport.runways) {
    const f = r.aip_facts || {};
    const E = r.ends;
    for (let i = 0; i < 2; i++) {
      const e = E[i], o = E[1 - i]; const fe = (f.ends || {})[e.id] || {};
      const p = [Math.round(e.end.xz[0] * 100), Math.round(e.end.xz[1] * 100)], q = [Math.round(o.end.xz[0] * 100), Math.round(o.end.xz[1] * 100)];
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.sqrt(dx * dx + dz * dz); const h = [dx / len, dz / len];
      const along = (xz) => Math.round((xz[0] * 100 - p[0]) * h[0] + (xz[1] * 100 - p[1]) * h[1]);
      const thrS = e.dthr ? along(e.dthr.xz) : 0;
      const papiIn = fe.papi && fe.papi.inward_of_dthr_m != null ? Math.round(fe.papi.inward_of_dthr_m * 100) : 30000;
      const D = fe.declared_m || {};
      const inter = {}; for (const it of D.intersection || []) inter[it.from_twy] = { toraCm: Math.round(it.TORA * 100), todaCm: Math.round(it.TODA * 100), asdaCm: Math.round(it.ASDA * 100) };
      // the runway profile as [s, y] from this end (data runways[].profile_y: s from the OSM north end node); not used for poses: the drawn ground is flat
      const s0 = E[0].end.s_m; const prof = ((r.profile_y && r.profile_y.points_s_y) || []).map(([s, y]) => [i === 0 ? Math.round((s - s0) * 100) : Math.round(len - (s - s0) * 100), y]).sort((a, b) => a[0] - b[0]);
      const rec = { id: e.id, runway: r.id, pCm: p, h, hdg: e.heading_true_deg, lenCm: Math.round(len), thrSCm: thrS, aimSCm: thrS + papiIn,
        toraCm: D.TORA != null ? Math.round(D.TORA * 100) : null, todaCm: D.TODA != null ? Math.round(D.TODA * 100) : null,
        asdaCm: D.ASDA != null ? Math.round(D.ASDA * 100) : null, ldaCm: D.LDA != null ? Math.round(D.LDA * 100) : null,
        intersections: inter, profile: prof, papiAngleDeg: fe.papi ? fe.papi.angle_deg : 3, src: 'AIP (mirror) + data/sha_airport.json' };
      if (ext) { rec.extentBeforeThrCm = rayToRing(ext, p, h, thrS, -1); rec.extentBeyondEndCm = rayToRing(ext, p, h, Math.round(len), 1); }
      out[e.id] = rec;
    }
  }
  return out;
}
function rayToRing(ring, p, h, s0, dir) {   // distance from s0 along +-h to the extent ring (cm), 10 m steps
  const inR = (x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  for (let d = 0; d < 3000000; d += 1000) { const s = s0 + dir * d; const x = (p[0] + h[0] * s) / 100, z = (p[1] + h[1] * s) / 100; if (!inR(x, z)) return d; }
  return null;
}
/** set the runway geometry used when a call does not pass opts.rwy: a route table (its runwayEnds) or runwayGeom(airport) */
export function initTraj(src) { RWY = src && src.runwayEnds ? src.runwayEnds : src; return RWY; }
const rwyOf = (end, opts) => { const R = (opts && opts.rwy) || RWY; if (!R || !R[end]) throw new Error('traj: no runway geometry for ' + end + ' (initTraj)'); return R[end]; };

// ------------------------------------------------------------------------------------------ integer kinematics
export function isqrt(n) { if (!(n > 0)) return 0; let r = Math.floor(Math.sqrt(n)); while (r * r > n) r--; while ((r + 1) * (r + 1) <= n) r++; return r; }
/**
 * One constant-acceleration segment from the ACTUAL start speed v0 toward the target end speed v1t over [s0, s1] (fix round
 * 1, V7). T = ceil(2 d / (v0 + v1t)) ms, so the quadratic through (t0, s0) and (t1, s1) with start speed v0 ends at
 * vEnd <= v1t; v1Cms = floor(vEnd) (>= 0), so |vEnd - v1Cms| < 1 cm/s and the next segment starts at v1Cms (speed
 * continuous to 1 cm/s); aCms2 is that quadratic's acceleration, rounded. An accelerating target is lowered so that
 * the leg never exceeds aCapCms2 from the actual v0. Integers in, integers out; + - * / sqrt only.
 */
function legSeg(t0, s0, s1, v0, v1t, kind, aCapCms2 = 0, dCapCms2 = 0) {
  const d = s1 - s0; if (d <= 0) return null;
  if (aCapCms2 > 0 && v1t > v0) v1t = Math.min(v1t, isqrt(v0 * v0 + 2 * aCapCms2 * d));
  const sum = v0 + v1t > 0 ? v0 + v1t : 1; const Tx = 2000 * d / sum;
  // T: the whole ms within 3 of the exact duration whose quadratic ends at the target, within the caps + 2 % + 1 cm/s^2
  // (the 1 ms quantization of short legs: one ms moves the end speed by (v0 + v1) / T); else ceil
  let best = null; const aLim = aCapCms2 ? aCapCms2 * 1.02 + 1 : 0, dLim = dCapCms2 ? dCapCms2 * 1.02 + 1 : 0;
  // ranking: exactly the target; else the highest end speed <= the target; else at most 2 cm/s above it (within the
  // speed tolerance of the caps), the lowest first
  // fix round 3: when no duration meets both, keep the acceleration caps (the end speed then misses the target by up to one
  // ms of quantization, (v0 + v1) / T; the next leg starts from it)
  const rank = (c) => (!c.ok ? (c.capOk ? 5e8 - Math.abs(c.v1 - v1t) : 0) : c.v1 === v1t ? 4e9 : c.v1 < v1t ? 2e9 + c.v1 : 1e9 - c.v1);
  const T0 = Math.max(1, Math.ceil(Tx));
  for (const T of [T0, T0 - 1, T0 + 1, T0 - 2, T0 + 2, T0 - 3, T0 + 3]) {
    if (T < 1) continue;
    const vEnd = 2000 * d / T - v0; if (vEnd < -0.5) continue; const v1 = Math.max(0, Math.floor(vEnd + 1e-9)); const a = (v1 * v1 - v0 * v0) / (2 * d);
    const capOk = (!aLim || a <= aLim) && (!dLim || -a <= dLim);
    const c = { T, vEnd, v1, capOk, ok: v1 <= v1t + 2 && capOk };
    if (!best || rank(c) > rank(best)) best = c; if (c.ok && v1 === v1t) break;   // (the target itself: no better candidate)
  }
  const { T, vEnd, v1 } = best;
  return { t0, t1: t0 + T, s0Cm: s0, s1Cm: s1, v0Cms: v0, v1Cms: v1, aCms2: Math.round((vEnd - v0) * 1000 / T), kind };
}
const SEG_MAX_MS = 4000, CRUISE_MAX_MS = 10000;   // accelerating / braking legs are cut into <= 4 s segments, cruise legs into
                          // <= 10 s: integrating the frozen integer fields (t0, s0Cm, v0Cms, aCms2) then ends within ~10 cm of s1Cm (V7) [inf]
/** chain planned legs [{s0, s1, v1}] into segments from start speed v; returns {segs, t, v} */
function chainLegs(legs, t, v, kind, aCapCms2, out = [], dCapCms2 = 0) {
  for (let li = 0; li < legs.length; li++) {
    const q = legs[li]; const d = q.s1 - q.s0; if (d <= 0) continue;
    // a rounding residue (<= 0.2 %): keep the speed (an exact cruise); fix round 3: a planned cruise before a braking leg (a
    // held speed maximum, holdPeaks) entered below its speed (an accelerating leg ended lower: its target is capped from the
    // actual start) stays at the actual speed - accelerating there makes a peak without its hold and steepens the braking
    const nx = legs[li + 1]; const plateau = q.v0 === q.v1 && v > 0 && v < q.v1 && nx && nx.v1 < nx.v0;
    const tgt = plateau || (q.v1 > 0 && v > 0 && Math.abs(q.v1 - v) <= Math.max(2, Math.floor(v / 500))) ? v : q.v1;
    const sum = v + tgt; const n = sum > 0 ? Math.ceil(2000 * d / sum / (tgt !== v ? SEG_MAX_MS : CRUISE_MAX_MS)) : 1;
    let s0 = q.s0; const aLeg = (tgt * tgt - v * v) / (2 * d);   // the leg's constant acceleration (cm/s^2, signed)
    for (let k = 1; k <= n; k++) {   // equal-speed-step cuts; each cut distance rounded UP so no cut exceeds aLeg
      const vNow = out.length && k > 1 ? out[out.length - 1].v1Cms : v;
      let s1 = q.s1, vk = tgt;
      if (k < n) { if (tgt === v) s1 = q.s0 + Math.round(d * k / n); else { vk = Math.round(v + (tgt - v) * k / n); s1 = s0 + Math.ceil((vk * vk - vNow * vNow) / (2 * aLeg)); } if (s1 <= s0 || s1 >= q.s1) continue; }
      const g = legSeg(t, s0, s1, vNow, vk, kind, aCapCms2, dCapCms2); if (!g) continue; out.push(g); t = g.t1; s0 = s1;
    }
    v = out.length ? out[out.length - 1].v1Cms : v;
  }
  return { segs: out, t, v };
}
const LEG_MIN_MS = 500;   // planned legs shorter than this are merged into a neighbour (V7) [inf]
const SHORT_MOVE_CM = 300;   // longer moves reach >= 1 m/s: no leg from or to rest is that short [inf]
/**
 * Merge short legs (their duration would be rounded to whole ms) so that no speed rises above the plan and no leg's
 * acceleration exceeds its neighbours': an accelerating leg joins the next one, a decelerating leg the previous one, a
 * cruise leg the neighbour that turns down from it; a cruise leg in a speed valley (decelerate, cruise, accelerate) is
 * cut at x = d aAcc / (aAcc + aDec) and its two parts join the neighbours with the valley speed lowered to
 * sqrt(v^2 - 2 aDec x) (both parts then stay within the caps). Integers, + - * / and isqrt.
 */
function mergeShortLegs(legs, aAcc, aDec) {
  const L = legs.map(q => ({ ...q }));
  const short = (q) => { const sum = q.v0 + q.v1; return q.s1 > q.s0 && (sum <= 0 || 2000 * (q.s1 - q.s0) / sum < LEG_MIN_MS); };
  let from = 0;   // (the legs before the last change are not short)
  for (let guard = 0; guard < 4 * legs.length + 4 && L.length > 1; guard++) {
    let k = -1; for (let i = from; i < L.length; i++) if (short(L[i]) && !L[i].keep) { k = i; break; }
    if (k < 0) break; from = Math.max(0, k - 1);
    const q = L[k], pv = L[k - 1], nx = L[k + 1];
    const withNext = () => { L.splice(k, 2, { s0: q.s0, s1: nx.s1, v0: q.v0, v1: nx.v1 }); };
    const withPrev = () => { L.splice(k - 1, 2, { s0: pv.s0, s1: q.s1, v0: pv.v0, v1: q.v1 }); };
    // fix round 2: two legs A, B merge into one constant-acceleration leg without exceeding the plan at their joint only when
    // B accelerates no harder than A (v^2 concave): a short braking leg after a harder one stays apart (it had lifted 6.76 m/s
    // over a 6.54 m/s turn cap)
    const acc = (x) => (x.v1 * x.v1 - x.v0 * x.v0) / (2 * (x.s1 - x.s0));
    const okNext = nx && acc(nx) <= acc(q), okPrev = pv && acc(q) <= acc(pv);
    // neither is safe: the previous leg's own acceleration is carried over the short leg (every speed at or below the plan;
    // the next leg then starts lower, and chainLegs keeps its acceleration within the cap)
    const withPrevLow = () => { const v2 = pv.v0 * pv.v0 + (pv.v1 * pv.v1 - pv.v0 * pv.v0) * (q.s1 - pv.s0) / (pv.s1 - pv.s0); const v1 = Math.min(q.v1, isqrt(Math.floor(v2)));
      L.splice(k - 1, 2, { s0: pv.s0, s1: q.s1, v0: pv.v0, v1 }); if (L[k]) L[k] = { ...L[k], v0: v1 }; };
    if (q.v1 > q.v0) { if (okNext) withNext(); else if (okPrev) withPrev(); else if (pv) withPrevLow(); else q.keep = true; continue; }
    if (q.v1 < q.v0) { if (okPrev) withPrev(); else if (okNext) withNext(); else if (pv) withPrevLow(); else q.keep = true; continue; }
    if (nx && nx.v1 <= q.v1) { withNext(); continue; }      // cruise, then down (or level)
    if (pv && pv.v0 <= q.v0) { withPrev(); continue; }      // up (or level), then cruise
    if (pv && nx) {                                         // a valley: decelerate, short cruise, accelerate
      const d = q.s1 - q.s0, x = Math.floor(d * aAcc / (aAcc + aDec)), vv = isqrt(q.v0 * q.v0 - 2 * aDec * x);
      L.splice(k - 1, 3, { s0: pv.s0, s1: q.s0 + x, v0: pv.v0, v1: vv }, { s0: q.s0 + x, s1: nx.s1, v0: vv, v1: nx.v1 });
      continue;
    }
    q.keep = true;
  }
  return L;
}
/**
 * Fix round 3 (V3-2): every speed maximum of a planned profile is held for at least TRAJ.peakHoldMs (1 s): a triangular peak
 * (accelerate, then brake at once) puts up to 0.3 m more into a 1 s step than its larger end speed x 1 s (design §5
 * kinematics row read with the step's end speeds; the excess is a1 a2 / 2 (a1 + a2) (1 - P^2) for a plateau of P s). The
 * peak is lowered to the largest integer speed vq whose stretch above vq, [r, f], is at least vq x peakHoldMs long: the
 * legs over [r, f] become a cruise at vq (speeds only lowered; the cut legs keep their accelerations: r rounded up, f down).
 * legs: [{s0, s1, v0, v1}] contiguous (cm, cm/s, integers). Integers, + - * / and isqrt only.
 */
function holdPeaks(legs) {
  const L = legs.slice(); const hold = TRAJ.peakHoldMs;
  const vAtS = (q, s) => { if (s <= q.s0) return q.v0; if (s >= q.s1) return q.v1; return Math.sqrt(q.v0 * q.v0 + (q.v1 * q.v1 - q.v0 * q.v0) * (s - q.s0) / (q.s1 - q.s0)); };
  // station where leg q passes speed v (q monotone, v between its ends)
  const sAtV = (q, v) => (q.v1 === q.v0 ? q.s0 : q.s0 + (v * v - q.v0 * q.v0) * (q.s1 - q.s0) / (q.v1 * q.v1 - q.v0 * q.v0));
  let from = 0;   // (the maxima before the last change hold long enough)
  for (let guard = 0; guard < 4 * legs.length + 4; guard++) {
    let done = true;
    for (let i = from; i < L.length; i++) {
      // a maximum: legs i..j at the top speed vp (cruises) or one leg ending at vp; rising into it, falling out of it
      const vp = L[i].v1; if (!(L[i].v1 > L[i].v0) && !(i === 0 ? false : L[i].v0 === vp && L[i - 1].v1 === vp && L[i - 1].v0 < vp)) continue;
      if (L[i].v0 === L[i].v1) continue;   // (the rising leg is the anchor)
      let j = i + 1; while (j < L.length && L[j].v0 === vp && L[j].v1 === vp) j++;
      if (j >= L.length || !(L[j].v1 < L[j].v0) || L[j].v0 !== vp) continue;   // no fall: not a maximum (or the profile end)
      const plat = L[j].s0 - L[i].s1; if (plat * 1000 >= vp * hold) continue;
      // the stretch above vq: back through rising legs from i, forward through falling legs from j
      let ia = i; while (ia > 0 && L[ia - 1].v1 > L[ia - 1].v0 && L[ia - 1].v1 === L[ia].v0) ia--;
      let jb = j; while (jb < L.length - 1 && L[jb + 1].v1 < L[jb + 1].v0 && L[jb + 1].v0 === L[jb].v1) jb++;
      const vMin = Math.max(L[ia].v0, L[jb].v1);
      const span = (vq) => {   // [r, f] where the profile is >= vq
        let r = L[i].s1, f = L[j].s0;
        for (let k = i; k >= ia; k--) { if (L[k].v0 <= vq) { r = sAtV(L[k], vq); break; } r = L[k].s0; }
        for (let k = j; k <= jb; k++) { if (L[k].v1 <= vq) { f = sAtV(L[k], vq); break; } f = L[k].s1; }
        return [r, f];
      };
      let lo = vMin, hi = vp - 1;
      { const [r, f] = span(lo); if ((f - r) * 1000 < lo * hold) hi = lo; }
      while (lo < hi) { const m = (lo + hi + 1) >> 1; const [r, f] = span(m); if ((Math.floor(f) - Math.ceil(r)) * 1000 >= m * hold) lo = m; else hi = m - 1; }
      const vq = lo; const [r0, f0] = span(vq); const r = Math.ceil(r0), f = Math.floor(f0);
      // rebuild: legs before the rising crossing, the cut rising leg, the cruise, the cut falling leg, the rest
      let kr = i; while (kr > ia && L[kr].v0 > vq) kr--; let kf = j; while (kf < jb && L[kf].v1 > vq) kf++;
      const out = L.slice(0, kr);
      if (r > L[kr].s0) out.push({ s0: L[kr].s0, s1: r, v0: L[kr].v0, v1: vq });
      if (f > r) out.push({ s0: Math.max(r, L[kr].s0), s1: Math.min(f, L[kf].s1), v0: vq, v1: vq });
      if (L[kf].s1 > f) out.push({ s0: f, s1: L[kf].s1, v0: vq, v1: L[kf].v1 });
      for (let k = kf + 1; k < L.length; k++) out.push(L[k]);
      if (out.length && out.every((q, k) => q.s1 > q.s0 && (k === 0 || out[k - 1].s1 === q.s0))) { L.length = 0; for (const q of out) L.push(q); done = false; from = Math.max(0, kr - 1); break; }
    }
    if (done) break;
  }
  return L;
}
/**
 * Speed profile over [s0, s1] with piecewise caps; forward-backward pass in v^2 (integers), then constant-acceleration
 * segments (accelerate / cruise / brake per cap interval).
 * caps: [{a, b, c}] sorted, contiguous; returns [{s0, s1, v0, v1}] and warnings.
 */
function speedProfile(s0, s1, v0, v1, caps, aAcc, aDec) {
  const X = [s0], C = [];
  for (const k of caps) { if (k.b <= s0 || k.a >= s1) continue; const b = Math.min(k.b, s1); if (b > X[X.length - 1]) { X.push(b); C.push(k.c); } }
  if (X[X.length - 1] < s1) { X.push(s1); C.push(C.length ? C[C.length - 1] : 1e6); }
  const n = X.length - 1;
  // boundary speed limits (integers): the start and end speeds, else the lower of the two adjacent caps
  const W = new Array(n + 1); W[0] = v0; W[n] = v1; for (let k = 1; k < n; k++) W[k] = Math.min(C[k - 1], C[k]);
  // forward / backward passes on INTEGER speeds: v[k]^2 <= v[k-1]^2 + 2 a l holds exactly, so every leg is feasible
  const F = new Array(n + 1); F[0] = W[0];
  for (let k = 1; k <= n; k++) F[k] = Math.min(W[k], isqrt(F[k - 1] * F[k - 1] + 2 * aAcc * (X[k] - X[k - 1])));
  const B = new Array(n + 1); B[n] = Math.min(F[n], W[n]);
  for (let k = n - 1; k >= 0; k--) B[k] = Math.min(F[k], isqrt(B[k + 1] * B[k + 1] + 2 * aDec * (X[k + 1] - X[k])));
  const warn = []; if (B[0] < W[0]) { warn.push('start speed above the braking envelope'); B[0] = W[0]; }
  const out = [];
  // a leg u -> w gets d = ceil((w^2 - u^2) / 2a): its effective acceleration never exceeds the cap; the peak speed of an
  // interval is the largest integer for which both legs fit
  const need = (u, w, a) => (w > u ? Math.ceil((w * w - u * u) / (2 * a)) : 0);
  for (let k = 1; k <= n; k++) {
    const d = X[k] - X[k - 1]; if (d <= 0) continue;
    const va = B[k - 1], vb = B[k], c = C[k - 1];
    const vTop = Math.max(va, vb, Math.min(c, isqrt(Math.floor((va * va * aDec + vb * vb * aAcc + 2 * aAcc * aDec * d) / (aAcc + aDec)))));
    let lo = Math.max(va, vb), hi = vTop;
    const fits = (vm) => need(va, vm, aAcc) + need(vb, vm, aDec) <= d;
    if (fits(lo)) { while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fits(m)) lo = m; else hi = m - 1; } }
    else warn.push('infeasible leg ' + va + ' -> ' + vb + ' over ' + d + ' cm');
    const vm = lo;
    let d1 = need(va, vm, aAcc), d3 = need(vb, vm, aDec); if (d1 + d3 > d) { d1 = va < vb ? d : 0; d3 = d - d1; }
    const d2 = d - d1 - d3; let s = X[k - 1];
    if (d1 > 0) { out.push({ s0: s, s1: s + d1, v0: va, v1: vm }); s += d1; }
    if (d2 > 0) { out.push({ s0: s, s1: s + d2, v0: d1 > 0 ? vm : va, v1: vm }); s += d2; }
    if (d3 > 0) { out.push({ s0: s, s1: s + d3, v0: d1 > 0 || d2 > 0 ? vm : va, v1: vb }); s += d3; }
  }
  // round 5 (BV-5): a move of under 3 m from rest to rest keeps its short legs (merged into one leg 0 -> 0 it crept at 1 cm/s)
  if (v0 === 0 && v1 === 0 && s1 - s0 < SHORT_MOVE_CM) return { segs: holdPeaks(out), warn };
  // fix round 3: hold every speed maximum >= peakHoldMs, merge the short legs that cuts, until stable (both only lower or merge)
  let Lg = mergeShortLegs(out, aAcc, aDec);
  for (let it = 0; it < 6; it++) { const H = holdPeaks(Lg); if (H.length === Lg.length && H.every((q, k) => q.s0 === Lg[k].s0 && q.s1 === Lg[k].s1 && q.v0 === Lg[k].v0 && q.v1 === Lg[k].v1)) break; Lg = mergeShortLegs(H, aAcc, aDec); }
  return { segs: Lg, warn };
}
/** the lowest cap per stretch of [sMin, sMax]: [{a, b, c}], cut at every piece and zone boundary inside (fix round 4: one sweep;
 *  a start inside a piece keeps that piece's cap - it was dropped up to the next boundary) */
function capsOf(route, path, zones, sMin, sMax) {
  const caps = []; for (const p of path.pieces) if (p.s0Cm + p.lenCm > sMin && p.s0Cm < sMax) caps.push({ a: p.s0Cm, b: p.s0Cm + p.lenCm, c: p.vmaxCms });
  if (!caps.length && path.pieces.length) caps.push({ a: sMin, b: sMax, c: path.pieces[path.pieces.length - 1].vmaxCms });
  if (caps.length && caps[caps.length - 1].b < sMax) caps.push({ a: caps[caps.length - 1].b, b: sMax, c: caps[caps.length - 1].c });
  const zs = []; for (const z of zones || []) if (z.s1Cm > sMin && z.s0Cm < sMax) zs.push(z);
  zs.sort((p, q) => p.s0Cm - q.s0Cm);
  const xs = new Float64Array(2 * (caps.length + zs.length) + 2); let m = 0; const add = (x) => { if (x >= sMin && x <= sMax) xs[m++] = x; };
  add(sMin); add(sMax); for (const k of caps) { add(k.a); add(k.b); } for (const z of zs) { add(z.s0Cm); add(z.s1Cm); }
  const X = xs.subarray(0, m).sort(); const out = []; const live = [];   // live: the zones that cover the current stretch
  let j = 0, iz = 0, a = X[0];
  for (let i = 1; i < m; i++) {
    const b = X[i]; if (b <= a) continue;
    while (j < caps.length - 1 && caps[j].b <= a) j++;
    while (iz < zs.length && zs[iz].s0Cm <= a) live.push(zs[iz++]);
    let c = caps[j] ? caps[j].c : 1e6; for (let k = live.length - 1; k >= 0; k--) { if (live[k].s1Cm <= a) { live[k] = live[live.length - 1]; live.pop(); } else if (live[k].vmaxCms < c) c = live[k].vmaxCms; }
    out.push({ a, b, c }); a = b;
  }
  return out;
}

/**
 * Turn zones (fix round 2, M1): the speed cap of every arc held until the main gear has left it, [s0, s0 + len + wheelbase]
 * (the body yaws while the main gear is on the arc; with the oversteered display the main gear follows the arc itself).
 * Integers; route.zones (stand stop) appended. Fix round 3 (V3-2): plus mainGearZones (where the displayed main gear cuts
 * inside, its lateral acceleration / yaw would exceed a_lat / the yaw guard at the arc's cap).
 */
function baseTurnZones(route, perf) {
  const wb = perf.wheelbaseCm || 0; const z = (route.zones || []).slice(); if (!wb) return z;
  for (const p of route.path.pieces) if (p.kind === 'arc' && p.vmaxCms < 1e6) z.push({ s0Cm: p.s0Cm, s1Cm: p.s0Cm + p.lenCm + wb, vmaxCms: p.vmaxCms, why: 'turn (main gear)' });
  return z;
}
export function turnZones(route, perf) {
  const z = baseTurnZones(route, perf); if (!(perf.wheelbaseCm > 0) || !route.path) return z;
  // fix round 3 (V3-2): plus the main-gear zones of the displayed gear model (mainGearZones)
  const G = mainGearZones(route, perf, z); return G.length ? z.concat(G) : z;
}
/**
 * Highest speed (cm/s) at s = 0 of an arrival route from which the caps ahead can be met with taxi braking (backward pass).
 * Fix round 4: a cap at station d cannot bind when sqrt(2 aDec d) > vMax (208 m at 25 m/s), so only the first
 * 1.44 x that distance is looked at (the same value; the exit model asks this for routes it then does not use).
 */
export function arrivalEntryCms(route, perf, vMax = PERF.vExitCms) {
  const aDec = perf.taxiDecCms2 ?? PERF.taxiDecCms2, m = cacheOf(route.path), key = 'entry|' + perf.wheelbaseCm + '|' + aDec + '|' + vMax; const known = m.get(key); if (known !== undefined) return known;
  const sEnd = Math.min(route.lenCm, Math.ceil(1.44 * vMax * vMax / (2 * aDec)));
  const caps = capsOf(route, route.path, turnZones(route, perf), 0, sEnd);   // (the zones of the whole way: the taxi-in needs them too)
  let v = sEnd < route.lenCm ? 1e6 : 0;   // 0: the stop at the stand
  for (let i = caps.length - 1; i >= 0; i--) { const c = caps[i]; v = Math.min(c.c, isqrt(v * v + 2 * aDec * (c.b - c.a))); if (i > 0) v = Math.min(v, caps[i - 1].c); }
  v = Math.min(vMax, v); m.set(key, v); return v;
}
/** The way off the runway: a cap never above the ones before it until they are down to taxi speed (12 m/s). Without this the 25 m/s of the rapid-exit links after
 *  the exit arc (18-20 m/s) made aircraft speed up again after the landing roll. Changes and returns `caps`; the entry speed (arrivalEntryCms) fits either way */
function landingCaps(caps, on) { if (on) { let m = 1e9; for (const k of caps) { if (m <= PERF.taxiMaxCms.narrow) break; if (k.c > m) k.c = m; else m = k.c; } } return caps; }
/**
 * Ground trajectory along route.path (taxi) from s = sStart at time t0.
 * opts: {vStart, vEnd, stops: [{sCm, dwellMs} | {sCm, untilMs}], leadinStop (default true: the route's 'leadin' holds),
 *        sStart, sEnd, phase}
 * A stop at sStart is held before moving off when vStart = 0 (fix round 4; it was ignored); stops outside [sStart, sEnd) are
 * ignored. A run of no length (sEnd <= sStart) is one hold segment of 0 ms at sStart, so evalTraj, sAt and the marks work on it.
 */
export function groundTraj(route, perf, t0, opts = {}) {
  const path = route.path; const sStart = opts.sStart ?? 0, sEnd = opts.sEnd ?? route.lenCm;
  const vStart = opts.vStart ?? (route.kind === 'arr' && sStart === 0 ? arrivalEntryCms(route, perf) : 0), vEnd = opts.vEnd ?? 0;
  const aAcc = perf.taxiAccCms2 ?? PERF.taxiAccCms2, aDec = perf.taxiDecCms2 ?? PERF.taxiDecCms2;
  const stops = [];
  if (opts.leadinStop !== false) for (const h of route.holds || []) if (h.kind === 'leadin' && h.dwellMs) stops.push({ sCm: h.sCm, dwellMs: h.dwellMs, why: 'leadin' });
  for (const s of opts.stops || []) stops.push(s);
  const st = stops.filter(s => (s.sCm > sStart || (s.sCm === sStart && !vStart)) && s.sCm < sEnd).sort((a, b) => a.sCm - b.sCm);
  const caps = landingCaps(capsOf(route, path, turnZones(route, perf), sStart, sEnd), route.kind === 'arr' && sStart === 0);
  const segs = []; const warn = []; let t = t0, s = sStart, v = vStart;
  const legs = st.map(x => ({ ...x })).concat([{ sCm: sEnd, end: true }]);
  for (const lg of legs) {
    const vTo = lg.end ? vEnd : 0;
    if (lg.sCm > s) {
      const P = speedProfile(s, lg.sCm, v, vTo, caps, aAcc, aDec); warn.push(...P.warn);
      const c = chainLegs(P.segs, t, v, 'taxi', aAcc, segs, aDec); t = c.t; v = c.v;
      s = lg.sCm; if (!lg.end) v = 0;
    }
    if (!lg.end) {
      const dw = lg.untilMs != null ? Math.max(0, lg.untilMs - t) : (lg.dwellMs || 0);
      if (dw > 0) { segs.push({ t0: t, t1: t + dw, s0Cm: s, s1Cm: s, v0Cms: 0, v1Cms: 0, aCms2: 0, kind: 'hold', why: lg.why || 'stop' }); t += dw; }
    }
  }
  if (!segs.length) segs.push({ t0, t1: t0, s0Cm: sStart, s1Cm: sStart, v0Cms: 0, v1Cms: 0, aCms2: 0, kind: 'hold', why: 'no length' });
  const tr = { kind: 'ground', role: route.kind, t0, t1: t, segs, route, path, dir: 1, perf: slimPerf(perf), warn, phases: [] };
  // phases: landing roll-out on the exit until the tail is clear of the vacate point; holding at stops; line-up
  const ph = []; const tailBehind = perf.lenCm - perf.noseGearCm;
  if (route.kind === 'arr' && route.vacate && sStart < route.vacate.sCm + tailBehind) { ph.push([t0, 'landing']); const tv = timeAtS(tr, Math.min(sEnd, route.vacate.sCm + tailBehind)); if (tv != null) ph.push([tv, 'taxi']); }
  else ph.push([t0, opts.phase || 'taxi']);
  for (const g of segs) if (g.kind === 'hold') { ph.push([g.t0, 'holding']); ph.push([g.t1, phaseAtS(route, g.s0Cm, tailBehind)]); }
  if (route.kind === 'dep' && route.lineup) { const tl = timeAtS(tr, route.lineup.holdSCm); if (tl != null && tl < t) ph.push([tl, 'lineup']); }
  ph.sort((a, b) => a[0] - b[0]);
  tr.phases = ph;
  tr.marks = marksOf(tr, route, perf);
  return tr;
}
const phaseAtS = (route, s, tail) => (route.kind === 'arr' && route.vacate && s < route.vacate.sCm + tail ? 'landing' : route.kind === 'dep' && route.lineup && s >= route.lineup.holdSCm ? 'lineup' : 'taxi');
function marksOf(tr, route, perf) {
  const m = {}; const tail = perf.lenCm - perf.noseGearCm;
  if (route.kind === 'arr' && route.vacate) { const sv = route.vacate.sCm + tail; m.vacateTailMs = sv <= tr.segs[tr.segs.length - 1].s1Cm ? timeAtS(tr, sv) : null; }
  if (route.kind === 'dep' && route.lineup) { m.lineupHoldMs = timeAtS(tr, route.lineup.holdSCm); m.lineupMs = tr.t1; }
  for (const c of route.crossings || []) (m.crossings || (m.crossings = [])).push({ runway: c.runway, node: c.node, inMs: timeAtS(tr, c.sInCm), outTailMs: timeAtS(tr, Math.min(c.sOutCm + tail, tr.segs[tr.segs.length - 1].s1Cm)) });
  return m;
}
const slimPerf = (p) => ({ icao: p.icao, typeKey: p.typeKey, wheelbaseCm: p.wheelbaseCm, noseGearCm: p.noseGearCm, lenCm: p.lenCm, spanCm: p.spanCm, wide: p.wide, vlofCms: p.vlofCms, vappCms: p.vappCms, climbCdeg: p.climbCdeg, appPitchCdeg: p.appPitchCdeg });

/** Push-back along route.push.path (tail first), then the start-up hold at the push end. */
export function pushTraj(route, perf, t0, opts = {}) {
  const P = route.push; const v = opts.pushCms ?? PERF.pushCms, a = opts.pushAccCms2 ?? PERF.pushAccCms2;
  const prof = speedProfile(0, P.lenCm, 0, 0, [{ a: 0, b: P.lenCm, c: v }], a, a);
  const segs = []; let t = t0;
  t = chainLegs(prof.segs, t, 0, 'push', a, segs, a).t;
  const tPushEnd = t;
  const su = opts.startupMs ?? PERF.startupMs;
  if (su > 0) { segs.push({ t0: t, t1: t + su, s0Cm: P.lenCm, s1Cm: P.lenCm, v0Cms: 0, v1Cms: 0, aCms2: 0, kind: 'hold', why: 'start-up' }); t += su; }
  return { kind: 'push', role: 'dep', t0, t1: t, segs, route, path: P.path, dir: -1, perf: slimPerf(perf), phases: [[t0, 'pushback'], [tPushEnd, 'holding']], marks: { pushEndMs: tPushEnd }, warn: prof.warn };
}

// ------------------------------------------------------------------------------------------ air and runway
/** distance from the GP intercept (aim point) to touchdown: the flare from 12 m with a 1 m/s touchdown sink (cm, integer) */
export function flareOverrunCm(vappCms) {
  const uF = 2 * TRAJ.flareFromCm / (TRAJ.tanGlide + TRAJ.tdSinkCms / vappCms);   // flare length (cm)
  return Math.round(uF - TRAJ.flareFromCm / TRAJ.tanGlide);
}
/** where the WHEEL path meets the runway (cm from the runway end): the PAPI 3 deg path is the pilot's eye path through the
 *  PAPI abeam point; the main-gear wheels fly eyeToWheel lower, so their path meets the ground that much earlier */
export function wheelAimSCm(end, perf, opts = {}) { const R = rwyOf(end, opts); return R.aimSCm - Math.round((perf.eyeToWheelCm || 0) / TRAJ.tanGlide); }
/** nominal touchdown station (cm from the runway end): wheel-path intercept + flare float (+ opts.tdOffsetCm, the caller's
 *  seeded +-60 m). Nominal touchdown -9 .. +69 m from the PAPI abeam point over the types (test_traj INFO; design §4.2 said +-60). */
export function touchdownSCm(end, perf, opts = {}) { return wheelAimSCm(end, perf, opts) + flareOverrunCm(perf.vappCms) + (opts.tdOffsetCm || 0); }
/**
 * Straight-in approach on the 3 deg glide path from 12 km before the threshold to touchdown at tTd (ms).
 * opts: {tdOffsetCm (seeded +-60 m by the caller), rwy, route (the arrival route, carried as Traj.route)}
 * Stations (fix round 1, V9): the glide path, the flare and touchdown are defined for the MAIN GEAR (the wheels touch
 * down at marks.tdSCm); the segments carry the NOSE-GEAR station (main + wheelbase), like every other trajectory, so that
 * the landing roll and the arrival route continue without a jump. Threshold / extent marks: main gear over that point.
 */
export function approachTraj(end, perf, tTd, opts = {}) {
  const R = rwyOf(end, opts); const v = perf.vappCms; const wb = perf.wheelbaseCm || 0;
  const sTd = touchdownSCm(end, perf, opts), sA = R.thrSCm - (opts.approachCm ?? TRAJ.approachCm);
  const sWi = wheelAimSCm(end, perf, opts); const sFl = sWi - Math.round(TRAJ.flareFromCm / TRAJ.tanGlide);
  const tA = tTd - Math.round(1000 * (sTd - sA) / v), tFl = tTd - Math.round(1000 * (sTd - sFl) / v);
  const segs = [{ t0: tA, t1: tFl, s0Cm: sA + wb, s1Cm: sFl + wb, v0Cms: v, v1Cms: v, aCms2: 0, kind: 'air' }, { t0: tFl, t1: tTd, s0Cm: sFl + wb, s1Cm: sTd + wb, v0Cms: v, v1Cms: v, aCms2: 0, kind: 'flare' }];
  const tFinal = tTd - Math.round(1000 * (sTd - (R.thrSCm - 800000)) / v);
  const tThr = tTd - Math.round(1000 * (sTd - R.thrSCm) / v);
  const marks = { thresholdMs: tThr, touchdownMs: tTd, tdSCm: sTd, tdNoseSCm: sTd + wb, flareMs: tFl };
  if (R.extentBeforeThrCm != null) marks.extentMs = tTd - Math.round(1000 * (sTd - (R.thrSCm - R.extentBeforeThrCm)) / v);
  marks.wheelTchCm = Math.round((sWi - R.thrSCm) * TRAJ.tanGlide);
  return { kind: 'approach', role: 'arr', end, t0: tA, t1: tTd, segs, route: opts.route ?? null, rwy: R, perf: slimPerf(perf), dir: 1, phases: [[tA, 'approach'], [tFinal, 'final']], marks, flare: { sFl, sTd, sWi, wb } };
}
/**
 * Landing roll from touchdown to the arrival route's start (route.exit.startRwySCm): brake at aDec to vExit, then roll at
 * vExit. Returns null when the exit is too close for the type (the exit model never picks such an exit).
 */
export function landingTraj(end, perf, tTd, opts = {}) {
  // opts.tdSCm: the MAIN-GEAR touchdown station (approachTraj marks.tdSCm); the roll's s is the nose-gear station (V9)
  const R = rwyOf(end, opts); const sTd = (opts.tdSCm ?? touchdownSCm(end, perf, opts)) + (perf.wheelbaseCm || 0);
  const sTo = opts.toSCm ?? (opts.route ? opts.route.exit.startRwySCm : null); if (sTo == null) throw new Error('landingTraj: toSCm or route');
  const v0 = opts.vTdCms ?? perf.vappCms, a2 = perf.aDecCms2, a1 = opts.rolloutDecCms2 ?? TRAJ.rolloutDecCms2;
  const v1 = opts.vExitCms ?? (opts.route ? arrivalEntryCms(opts.route, perf) : PERF.vExitCms);   // the turn-off speed the exit allows
  const d = sTo - sTd; const need = (v0 * v0 - v1 * v1) / (2 * a2);
  if (need > d) return null;
  // two phases [inf]: roll-out at a1 (idle reverse + drag) down to vb, then braking at the type's a_dec to vExit exactly at
  // the exit; an exit beyond the a1-only stopping point: a1 to vExit, then roll at vExit
  let vb2 = Math.floor((a2 * v0 * v0 - a1 * v1 * v1 - 2 * a1 * a2 * d) / (a2 - a1));
  const segs = []; const s = sTd; const legs = [];
  if (vb2 > v0 * v0) vb2 = v0 * v0;
  if (vb2 >= v1 * v1) {
    const vb = isqrt(vb2); const d1 = Math.round((v0 * v0 - vb2) / (2 * a1));
    if (d1 > 0) legs.push({ s0: s, s1: s + d1, v0, v1: vb });
    legs.push({ s0: s + Math.max(0, d1), s1: sTo, v0: d1 > 0 ? vb : v0, v1 });
  } else {
    const d1 = Math.round((v0 * v0 - v1 * v1) / (2 * a1)); legs.push({ s0: s, s1: s + d1, v0, v1 });
    if (sTo > s + d1) legs.push({ s0: s + d1, s1: sTo, v0: v1, v1 });
  }
  const c = chainLegs(mergeShortLegs(legs, a2, a2), tTd, v0, 'roll', 0, segs, a2);
  const t1 = c.t;
  return { kind: 'landing', role: 'arr', end, t0: tTd, t1, segs, route: opts.route ?? null, rwy: R, perf: slimPerf(perf), dir: 1, phases: [[tTd, 'landing']], marks: { touchdownMs: tTd, exitStartMs: t1, vExitCms: c.v, tdSCm: sTd - (perf.wheelbaseCm || 0) } };
}
/** climb angle (0.01 deg) of one movement: its type's, with a spread drawn from the movement id [inf]. Heights and pitch only: no time, station or speed reads it */
export const climbCdegOf = (perf, seed, mv) => perf.climbCdeg + drawRange(seed, mv, PURPOSE.CLIMB, -TRAJ.climbSpreadCdeg, TRAJ.climbSpreadCdeg);
/** Take-off from the line-up point (entry = route.lineup or {rwySCm}) at tRoll: roll at aTo to Vlof, then climb to the fade (opts.climbCdeg: the climb angle, else the type's). */
export function takeoffTraj(end, entry, perf, tRoll, opts = {}) {
  const R = rwyOf(end, opts); const s0 = entry.rwySCm ?? entry.sCm ?? 0; const a = perf.aToCms2, vl = perf.vlofCms;
  const dRoll = Math.round(vl * vl / (2 * a));
  const segs = []; const g1 = legSeg(tRoll, s0, s0 + dRoll, 0, vl, 'roll'); segs.push(g1);
  const va = PERF.vClimbCms, ac = PERF.climbAccCms2; const vlA = g1.v1Cms;
  const dAcc = Math.round((va * va - vlA * vlA) / (2 * ac));
  const sFade = R.lenCm + (opts.fadeBeyondEndCm ?? TRAJ.fadeBeyondEndCm);
  const sLof = s0 + dRoll;
  if (sLof + dAcc < sFade) chainLegs([{ s0: sLof, s1: sLof + dAcc, v1: va }, { s0: sLof + dAcc, s1: sFade, v1: va }], g1.t1, vlA, 'climb', 0, segs);
  else chainLegs([{ s0: sLof, s1: sFade, v1: isqrt(vlA * vlA + 2 * ac * (sFade - sLof)) }], g1.t1, vlA, 'climb', 0, segs);
  const tLof = g1.t1;
  const marks = { rollMs: tRoll, liftoffMs: tLof, liftoffSCm: sLof, rollCm: dRoll, fadeMs: segs[segs.length - 1].t1 };
  const route = opts.route ?? entry.route ?? null;   // the departure route (router.js gives route.lineup a non-enumerable back-reference)
  const tr = { kind: 'takeoff', role: 'dep', end, t0: tRoll, t1: segs[segs.length - 1].t1, segs, route, rwy: R, perf: slimPerf(perf), climbCdeg: opts.climbCdeg ?? perf.climbCdeg, dir: 1, phases: [[tRoll, 'takeoff'], [tLof, 'departure']], marks };
  marks.farEndMs = timeAtS(tr, R.lenCm);
  if (R.extentBeyondEndCm != null) marks.extentMs = timeAtS(tr, R.lenCm + R.extentBeyondEndCm);
  const toraLeft = (entry.toraLeftCm != null) ? entry.toraLeftCm : (R.toraCm != null ? R.toraCm - s0 : null);
  marks.toraLeftCm = toraLeft; marks.rollOk = toraLeft == null ? null : dRoll <= toraLeft - 40000;
  return tr;
}

// ------------------------------------------------------------------------------------------ time <-> position (integers)
function segIdxT(tr, t) { const S = tr.segs; let lo = 0, hi = S.length - 1; if (t <= S[0].t0) return 0; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m].t0 <= t) lo = m; else hi = m - 1; } return lo; }
/** s (cm, integer) at time t (ms) */
export function sAt(tr, t) {
  const g = tr.segs[segIdxT(tr, t)]; if (t <= g.t0) return g.s0Cm; if (t >= g.t1) return g.s1Cm;
  const T = g.t1 - g.t0, tau = t - g.t0, b = g.v0Cms / 1000, A = (g.s1Cm - g.s0Cm - b * T) / (T * T);
  return Math.round(g.s0Cm + b * tau + A * tau * tau);
}
/** first time (ms, integer) at which s reaches sCm, or null if it never does */
export function timeAtS(tr, sCm) {
  for (const g of tr.segs) {
    if (g.s1Cm < sCm) continue; if (g.s0Cm >= sCm) return g.t0;
    const T = g.t1 - g.t0; if (T <= 0) return g.t0;
    const b = g.v0Cms / 1000, A = (g.s1Cm - g.s0Cm - b * T) / (T * T), d = sCm - g.s0Cm;
    const disc = b * b + 4 * A * d; const tau = 2 * d / (b + Math.sqrt(disc > 0 ? disc : 0));
    return g.t0 + Math.round(Math.min(T, Math.max(0, tau)));
  }
  return null;
}
/** speed (cm/s) at t, from the segment quadratic */
export function vAt(tr, t) { const g = tr.segs[segIdxT(tr, t)]; const T = g.t1 - g.t0; if (T <= 0) return g.v1Cms; const tau = Math.min(T, Math.max(0, t - g.t0)); const b = g.v0Cms / 1000, A = (g.s1Cm - g.s0Cm - b * T) / (T * T); return (b + 2 * A * tau) * 1000; }
export const phaseAt = (tr, t) => { let p = tr.phases.length ? tr.phases[0][1] : null; for (const [tt, q] of tr.phases) if (tt <= t) p = q; return p; };

// ------------------------------------------------------------------------------------------ exit model and ROT (design §4.2)
/**
 * Exit choice (design §4.2): exits on the stand's side of the landing runway; the first (rank 1) the stopping distance
 * reaches, else the second; when both are reachable, rank 1 if u < 0.7 (u: the caller's seeded draw in [0, 1)), but a
 * second-exit pick whose predicted ROT exceeds rotMaxMs (50 s, AIP (mirror) AD 2.20 2.1.4.2) while the first exit meets it
 * goes to the first exit [inf]. Falls back to the later named exits of the side, then to any reachable exit.
 * opts: {tdOffsetCm | tdSCm, spanCm (route class; default perf.spanCm), rotMaxMs}
 * Returns {exit, why, needSCm, side, rotMs, route}. Commit path: integer kinematics only.
 */
export function chooseExit(router, end, stand, perf, u, opts = {}) {
  const R = rwyOf(end, opts); const rw = R.runway; const side = router.standSide(stand, rw);
  const sTd = opts.tdSCm ?? touchdownSCm(end, perf, opts);   // main-gear touchdown station
  const sTdN = sTd + (perf.wheelbaseCm || 0);                  // the nose-gear station at touchdown (route starts are nose stations, V9)
  const need = sTdN + Math.round((perf.vappCms * perf.vappCms - PERF.vExitCms * PERF.vExitCms) / (2 * perf.aDecCms2));
  const all = router.exits(end, true); const same = all.filter(e => e.side === side);
  const rotMax = opts.rotMaxMs ?? TRAJ.rotMaxMs;
  const span = opts.spanCm ?? perf.spanCm;
  // reachable: braking at a_dec from touchdown reaches the turn-off speed this exit's path allows before the route start
  const reach = (e) => { if (e.startCm < need) return false; const rt = (router.arrivalWay || router.arrival)(e.id, stand, { spanCm: span }); if (!rt) return false; const v = arrivalEntryCms(rt, perf); return e.startCm >= sTdN + (perf.vappCms * perf.vappCms - v * v) / (2 * perf.aDecCms2); };
  const rot = (e) => { const rt = router.arrival(e.id, stand, { spanCm: span }); if (!rt) return { ms: null, rt: null }; const ld = landingTraj(end, perf, 0, { tdSCm: sTd, route: rt, rwy: opts.rwy }); if (!ld) return { ms: null, rt }; // (up to 400 m past the point the tail has to reach: no cap further on can bind before it)
    const g = groundTraj(rt, perf, ld.t1, { vStart: ld.marks.vExitCms, leadinStop: false, ...(rt.vacate && rt.vacate.sCm + 50000 < rt.lenCm ? { sEnd: rt.vacate.sCm + 50000, vEnd: PERF.vExitCms } : {}) }); return { ms: rotMs(ld, g), rt }; };
  const r1 = same.find(e => e.rank === 1), r2 = same.find(e => e.rank === 2);
  let pick = null, why = '', q = null;
  const ok1 = !!r1 && reach(r1);   // (with u < 0.7 the second exit's way is not needed: round 6)
  if (ok1 && u < 0.7) { pick = r1; why = 'first (drawn, 70 %)'; }
  else if (ok1 && r2 && reach(r2)) {
    const q2 = rot(r2); if (q2.ms != null && q2.ms > rotMax) { const q1 = rot(r1); if (q1.ms != null && q1.ms <= rotMax) { pick = r1; q = q1; why = 'both reachable: second drawn, ROT > 50 s there: first'; } } if (!pick) { pick = r2; q = q2; why = 'both reachable: second (30 %)'; }
  } else if (ok1) { pick = r1; why = 'first'; }
  else if (r2 && reach(r2)) { pick = r2; why = 'second (first not reachable)'; }
  else { pick = same.find(reach) || all.find(reach) || same[same.length - 1] || null; why = pick && pick.kind === 'end' ? 'far-end connector (no rapid exit of the side reachable)' : 'fallback (a later rapid exit)'; }
  if (pick && !q) q = rot(pick);
  return { exit: pick, why, needSCm: need, side, rotMs: q ? q.ms : null, route: q ? q.rt : null };
}
/** runway occupancy time from touchdown to the tail clear of the vacate point (ms), from a landing and a ground traj */
export function rotMs(landing, ground) { return ground && ground.marks && ground.marks.vacateTailMs != null ? ground.marks.vacateTailMs - landing.t0 : null; }

// ------------------------------------------------------------------------------------------ DISPLAY evaluation
const D2R = Math.PI / 180, KT = 0.514444;
const _a = {}, _b = {}, _c = {}, _h = {};
/** the drawn ground (js/geo.js groundY; flat unless setGroundModel) under the main gear at runway station s (cm); off the runway the height at its end */
function rwyGroundY(R, s) { const c = Math.max(0, Math.min(R.lenCm, s)); return groundY((R.pCm[0] + R.h[0] * c) / 100, (R.pCm[1] + R.h[1] * c) / 100); }
/** vertical path of an air / runway trajectory at NOSE-GEAR station s (cm): out.h = height (m) of the main gear above the runway, out.k = its slope
 *  dh / ds, continuous but at touchdown. The approach's glide path, flare and touchdown are main-gear stations (V9): evaluated at s - wheelbase */
function airPath(tr, s, out) {
  out.h = 0; out.k = 0; const g = TRAJ.tanGlide;
  if (tr.kind === 'approach') {
    const { sFl, sTd } = tr.flare; const sm = s - (tr.flare.wb || 0);
    if (sm <= sFl) { out.h = (tr.flare.sWi - sm) * g / 100; out.k = -g; return out; }
    const uF = sTd - sFl, u = Math.max(0, sTd - sm);
    const b = 2 * TRAJ.flareFromCm / uF - g, a = (g - b) / (2 * uF);   // h = a u^2 + b u, h(uF) = 12 m, h'(uF) = tan 3
    out.h = (a * u * u + b * u) / 100; out.k = -(2 * a * u + b); return out;
  }
  if (tr.kind === 'takeoff') {   // lift-off: a parabola up to the movement's climb angle, then a straight climb to the fade
    const u = s - tr.marks.liftoffSCm; if (u <= 0) return out;
    const L1 = tr.perf.vlofCms * TRAJ.climbInMs / 1000, c = Math.tan(tr.climbCdeg / 100 * D2R);
    if (u < L1) { out.h = c * u * u / (2 * L1) / 100; out.k = c * u / L1; } else { out.h = c * (u - L1 / 2) / 100; out.k = c; }
  }
  return out;
}
/** first time (ms) at which the speed is <= vCms (up false) or >= vCms (up true), or Infinity */
function timeAtV(tr, vCms, up) {
  for (const g of tr.segs) { if (up ? g.v0Cms >= vCms : g.v0Cms <= vCms) return g.t0; if (up ? g.v1Cms >= vCms : g.v1Cms <= vCms) return g.t0 + (g.t1 - g.t0) * (vCms - g.v0Cms) / (g.v1Cms - g.v0Cms); }
  return Infinity;
}
const cfgCache = new WeakMap(), clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** display: the times at which a trajectory's gear, flaps and spoilers start to move (evalTraj ramps them from there: a pure function of t) */
function cfgOf(tr) {
  let c = cfgCache.get(tr); if (c) return c; c = {};
  if (tr.kind === 'approach') c.gear = tr.marks.flareMs - (60000 - TRAJ.flareFromCm) / TRAJ.tanGlide / tr.perf.vappCms * 1000;   // down from 600 m
  else if (tr.kind === 'takeoff') c.flaps = timeAtV(tr, TRAJ.flapsUpCms, true);
  else if (tr.kind === 'ground' && tr.role === 'arr') {   // the landing configuration until the tail is clear of the vacate point; the spoilers go in from 40 kt
    let k = -1; tr.phases.forEach((p, i) => { if (p[1] === 'landing') k = i; }); c.flaps = k < 0 ? -Infinity : k + 1 < tr.phases.length ? tr.phases[k + 1][0] : tr.t1;
    c.spoilers = Math.min(c.flaps, timeAtV(tr, TRAJ.spoilersDownCms, false));
  }
  cfgCache.set(tr, c); return c;
}
/** approach / landing flaps by speed (sfo3d attitude :3150) */
const appFlaps = (P) => clamp01((235 - P.vappCms / 100 / KT) / 80);

// ---- main-gear model (display, outlines and speed caps of the commit path; deterministic: + - * / sqrt)
// The main gear cannot slip sideways: it always moves along the aircraft's axis.
// - Push-back: the tug (nose gear) is on the push path; the main gear is the TRACTRIX (pursuit curve at the wheelbase) of that path traversed BACKWARDS
//   from the push end, where both gears are aligned (router pushAlignCm). So the push is a forward taxi in reverse, and the first taxi pose is the last
//   push pose.
// - Taxi: JUDGEMENTAL OVERSTEERING. With the nose gear on the centreline P the main gear would cut every corner by up to R - sqrt(R^2 - wb^2) (9.7 m for a
//   B77W on a 55 m fillet), onto the shoulders. So the nose gear is steered outward such that the main gear follows the centreline - since round 6 its AVERAGE
//   over a few metres (section 'smooth steering' below), because lines and arcs without transition curves would turn the nose wheel in jumps.
//   The nose stays within oversteer.maxOffCm (10 m) of the centreline [inf]: inside the 23 m main taxiway (AIP (mirror) AD 2.8, taxigraph halfWidth 11.5 m)
//   and, at a junction, over its outer corner (measured over all routes, test_router M1: a 6 m cap left the wide-bodies' main gear 3.5 x as often off the
//   load-bearing pavement as 10 m, 15 m put 4 x more noses off). Where that limits it, on tight fillets (R <= r0Cm 10 m; partly up to r1Cm 20 m), over a
//   departure's first wheelbase (the main gear is where the push left it) and in the stand zone the weight w of the oversteering is below 1 and the main gear
//   is the tractrix of the displayed nose.
// - Stand (the end of an arrival, the start of a push): over alignCm the main gear is blended onto the lead-in turned onto the stand heading
//   (route.standDir), so that the pose at the stop node is the gate engine's parked pose (round 5, BV-3): the OSM lead-ins are often too short for the
//   tractrix to align (up to 14 deg off) and end up to 5.3 deg off the stand heading. The blend is the pilot's / tug's alignment (slip at low speed).
// - Take-off roll: the tractrix goes on from the line-up pose until it is on the centreline.
// s keeps its meaning on the commit path: the station along the centreline (= the nose gear on straights); in corners the displayed nose gear is up to 10 m
// outside it and moves at v / cos(steering angle). groundTraj lowers the speed wherever the displayed main gear would turn harder than the piece's a_lat
// (1.0 m/s^2, 1.5 on rapid exits and the runway lead, design §4.4 / D8), the body yaw faster than yawMaxDegS or the nose wheel turn faster than
// steerRateDegS (mainGearZones, part of turnZones). The scheduler's outlines (resv.js Way) use the same poses.
// pose.main is this model; pose.mainChord is the round-0 chord model (both gears on the path), kept for comparison (C2).
export const FOLLOW = { stepCm: 10, sampleCm: 100, alignWb: 2.5, alignAddCm: 1000, oversteer: { maxOffCm: 1000, rampCm: 1000, rampK: 5, r0Cm: 1000, r1Cm: 2000, gridCm: 500 },
  // speed caps from the follower: the yaw guard 20 deg/s (the test bound since fix round 1, V2) and the nose-wheel rate: 18 deg/s, below the 20 deg/s that a
  // paper on an electric nose-wheel steering takes as its design index (Trans. NUAA 35(1) 2018, s.1.2, read); no airline type's figure is known to us [inf].
  // kinRCm: arcs of a larger radius cannot need a cap and are not looked at. Zones are merged while their caps stay within 5 % [inf]
  yawMaxDegS: 20, steerRateDegS: 18, kinRCm: 25000, capJoin: 1.05,
  snapCm: 0.05,   // a main gear within 0.5 mm of the averaged centreline where the oversteer weight is 1 stays on it exactly [inf]
  // smooth steering (round 6): the average runs over +-L, L = wbK x wheelbase (5.5-15.6 m), less where it would lie more than devCm from the centreline;
  // L changes by at most `slope` per metre (control values every gridCm) [inf]
  smooth: { wbK: 0.5, devCm: 40, slope: 0.15, gridCm: 1000 },
  src: 'inf',
  basis: 'non-holonomic main gear (no lateral slip): forward taxi: on the averaged centreline (oversteered nose), else the tractrix of the displayed nose gear; push: the tug on the push path, backwards from the push end; aligned onto the stand heading over 2.5 wheelbases + 10 m at the stand; speed caps: main-gear lateral acceleration <= a_lat of the piece (design §4.4, D8), yaw <= 20 deg/s, nose wheel <= 18 deg/s' };
const _g2 = {};
/** length (cm) of the stand alignment zone: 2.5 wheelbases + 10 m */
const alignLen = (lenCm, wbCm) => Math.min(lenCm, Math.round(FOLLOW.alignWb * wbCm + FOLLOW.alignAddCm));
/** the turn [cos, sin] from the lead-in's direction at the stop node (n: the stop node, q: one wheelbase behind it on the lead-in, cm) to the stand
 *  heading (route.standDir), up to 5.3 deg in the data; null without it (round 5, BV-3) */
function standTurn(sd, nx, nz, qx, qz) {
  if (!sd) return null; const dx = nx - qx, dz = nz - qz, d = Math.sqrt(dx * dx + dz * dz) || 1; return [(dx * sd[0] + dz * sd[1]) / d, (dx * sd[1] - dz * sd[0]) / d];
}
/** main gear (mx, mz) (cm) moved by the weight w towards the lead-in position q turned by w x the turn tn about the nose n, one wheelbase from n:
 *  [x, z] cm. w = 1 at the stop node: the gate engine's parked pose (nose gear on the node, stand heading) */
function toStand(mx, mz, q, nx, nz, w, wbCm, tn, out) {
  let qx = q.x, qz = q.z; if (tn) { const rx = qx - nx, rz = qz - nz, c = tn[0] - 1, s = tn[1]; qx += w * (rx * c - rz * s); qz += w * (rx * s + rz * c); }
  const x = (1 - w) * mx + w * qx, z = (1 - w) * mz + w * qz, dx = nx - x, dz = nz - z, d = Math.sqrt(dx * dx + dz * dz) || 1; out[0] = nx - dx * wbCm / d; out[1] = nz - dz * wbCm / d; return out;
}
const followCache = new WeakMap();
const cacheOf = (path) => { let m = followCache.get(path); if (!m) followCache.set(path, m = new Map()); return m; };
let SB = new Float64Array(0);   // scratch: the main gear (cm) at every node of the stretch being solved
/**
 * Smooth steering (round 6). The centreline is lines and arcs: its curvature steps at every arc end, and with it the yaw rate and the nose-wheel angle of a
 * main gear that follows it exactly. The main gear is therefore steered along the AVERAGE of the centreline over u - L .. u + L (u = s - wb, the main gear's
 * station): A = (1 / 2L) (I(u + L) - I(u - L)), I the centreline's integral (exact for lines and arcs). A's direction t is that of the chord P(u + L) - P(u - L)
 * (plus the terms of a changing L); a curvature step becomes a ramp over 2L of travel, and in a curve of radius R the gear runs L^2 / 6R inside.
 * The oversteered nose gear is O = A + wb t; the displayed one N = P(s) + w (O - P(s)) with the oversteer weight w. L and w are cubic B-splines, so N has no
 * corner anywhere and the main gear's yaw rate no step. Where w = 1 the main gear is on A and the body axis is t: no slip, a pure function of s. Elsewhere the
 * main gear is the tractrix of N.
 */
const _e = new Float64Array(6), _e2 = new Float64Array(6), _sc = [0, 0];   // a point x, z; the unit tangent there; the point's integral
const PW = 14;   // per piece: s0, x0, z0, the derivative vx, vz at its start, the angle per cm (0: a line), cx, cz, x0 - cx, z0 - cz, the integral Ix, Iz (cm^2) from s = 0, the end station, 1 / the derivative's length (the length over its whole cm: 10 % off 1 on a piece of 4 cm)
/** the centreline as a flat array for lineAt, one per path */
function flatPath(path) {
  const m = cacheOf(path); let K = m.get('flat'); if (K) return K; const P = path.pieces, n = P.length; K = new Float64Array(PW * n); const f = { FP: K, np: n, hint: [0, 0, 0] }, o = new Float64Array(6); let ix = 0, iz = 0;
  for (let i = 0, k = 0; i < n; i++, k += PW) { const p = P[i], g = p.g, q = g.len / p.lenCm, arc = p.kind === 'arc' && g.th >= 1e-5; K[k] = p.s0Cm; K[k + 1] = g.x0; K[k + 2] = g.z0; K[k + 3] = g.hx * q; K[k + 4] = g.hz * q; K[k + 12] = p.s0Cm + p.lenCm; K[k + 13] = 1 / (q || 1);
    if (arc) { K[k + 5] = p.turn * g.th / p.lenCm; K[k + 6] = g.cx; K[k + 7] = g.cz; K[k + 8] = g.x0 - g.cx; K[k + 9] = g.z0 - g.cz; } K[k + 10] = ix; K[k + 11] = iz; f.np = i + 1; f.hint[0] = i; lineAt(f, K[k + 12], o, 0); ix = o[4]; iz = o[5]; }
  m.set('flat', K); return K;
}
/** the centreline at station u (before 0 and beyond the end: straight on): point, unit tangent, integral from 0. h: which of the follower's piece hints to use (the stations asked for move on slowly; no effect on the result) */
function lineAt(f, u, o, h) {
  const K = f.FP, last = f.np - 1; let i = f.hint[h]; while (i < last && K[PW * i + PW] <= u) i++; while (i > 0 && K[PW * i] > u) i--; f.hint[h] = i;
  const k = PW * i, a = K[k + 5]; let d = u - K[k], e = 0; if (u > K[k + 12]) { e = u - K[k + 12]; d = K[k + 12] - K[k]; }   // (only beyond the last piece)
  if (a === 0 || d <= 0) { const vx = K[k + 3], vz = K[k + 4], q = K[k + 13]; o[0] = K[k + 1] + vx * d; o[1] = K[k + 2] + vz * d; o[2] = vx * q; o[3] = vz * q; o[4] = K[k + 10] + d * (K[k + 1] + vx * d / 2); o[5] = K[k + 11] + d * (K[k + 2] + vz * d / 2); }
  else {
    const ph = a * d; sinCosDet(ph, _sc); const sn = _sc[0], c = _sc[1], y = ph * ph, v = y < 1e-4 ? y / 2 * (1 - y / 12) : 1 - c, vx = K[k + 3], vz = K[k + 4], rx = K[k + 8], rz = K[k + 9], q = K[k + 13];   // v = 1 - cos
    o[0] = K[k + 6] + rx * c - rz * sn; o[1] = K[k + 7] + rx * sn + rz * c; o[2] = (vx * c - vz * sn) * q; o[3] = (vx * sn + vz * c) * q; o[4] = K[k + 10] + K[k + 6] * d + (rx * sn - rz * v) / a; o[5] = K[k + 11] + K[k + 7] * d + (rx * v + rz * sn) / a;
  }
  if (e > 0) { const hx = o[2], hz = o[3]; o[4] += e * (o[0] + hx * e / 2); o[5] += e * (o[1] + hz * e / 2); o[0] += hx * e; o[1] += hz * e; }
}
/** cubic B-spline with control values c[i] at (i - 1) g: value, first and second derivative at s into o.v, o.d, o.e; exact where the four values are equal */
function splineAt(c, g, s, o) {
  const x = s / g, k = Math.min(c.length - 4, Math.floor(x)), a = c[k], b = c[k + 1], d = c[k + 2], e = c[k + 3]; if (a === b && b === d && d === e) { o.v = b; o.d = 0; o.e = 0; return; }
  const t = x - k, t2 = t * t, u = 1 - t; o.v = (u * u * u * a + (3 * t2 * t - 6 * t2 + 4) * b + (3 * t + 3 * t2 - 3 * t2 * t + 1) * d + t2 * t * e) / 6;
  o.d = (-u * u * a + (3 * t2 - 4 * t) * b + (1 + 2 * t - 3 * t2) * d + t2 * e) / (2 * g); o.e = (u * a + (3 * t - 2) * b + (1 - 3 * t) * d + t * e) / (g * g);
}
const _l = { v: 0, d: 0, e: 0 }, _w = { v: 0, d: 0, e: 0 };
const newState = () => ({ x: 0, z: 0, fx: 0, fz: 0, r: 1, k: 0, nx: 0, nz: 0, vx: 0, vz: 0, w: 1, rn: 1 });
/**
 * The averaged centreline and the steered nose gear at nose station s: o.x, z, fx, fz: A and its direction; r = |dA / ds|; k = wb x A's curvature (tan of the
 * nose-wheel angle where w = 1); nx, nz, vx, vz: N and dN / ds; w. All in cm, + - * / sqrt.
 */
function steered(f, s, o) {
  const wb = f.wbCm, u = s - wb; let x, z, vx, vz, ax, az; if (f.L) splineAt(f.L, FOLLOW.smooth.gridCm, s, _l); else _l.v = 0; const L = _l.v, l = _l.d;
  if (L < 1) { lineAt(f, u, _e, 0); const c = u > 0 ? f.FP[PW * f.hint[0] + 5] : 0; x = _e[0]; z = _e[1]; vx = _e[2]; vz = _e[3]; ax = -vz * c; az = vx * c; }   // no average (the comparison models)
  else {
    lineAt(f, u - L, _e, 0); lineAt(f, u + L, _e2, 1); const q = 1 / (2 * L), a = 1 + l, b = 1 - l; x = (_e2[4] - _e[4]) * q; z = (_e2[5] - _e[5]) * q;
    vx = (a * _e2[0] - b * _e[0] - 2 * l * x) * q; vz = (a * _e2[1] - b * _e[1] - 2 * l * z) * q;
    ax = (a * a * _e2[2] - b * b * _e[2] - 4 * l * vx + _l.e * (_e2[0] + _e[0] - 2 * x)) * q; az = (a * a * _e2[3] - b * b * _e[3] - 4 * l * vz + _l.e * (_e2[1] + _e[1] - 2 * z)) * q;
  }
  const r = Math.sqrt(vx * vx + vz * vz) || 1, fx = vx / r, fz = vz / r, k = wb * (vx * az - vz * ax) / (r * r * r); o.x = x; o.z = z; o.fx = fx; o.fz = fz; o.r = r; o.k = k;
  o.nx = x + fx * wb; o.nz = z + fz * wb; o.vx = r * (fx - k * fz); o.vz = r * (fz + k * fx); if (f.W) splineAt(f.W, FOLLOW.oversteer.gridCm, s, _w); else _w.v = f.w0; const w = o.w = _w.v;
  if (w < 1) { lineAt(f, s, _e, 2); const dx = o.nx - _e[0], dz = o.nz - _e[1]; o.nx = _e[0] + w * dx; o.nz = _e[1] + w * dz; o.vx = _e[2] + w * (o.vx - _e[2]) + _w.d * dx; o.vz = _e[3] + w * (o.vz - _e[3]) + _w.d * dz; } return o;
}
/**
 * The control values of the averaging length L(s), every smooth.gridCm: L0, but
 * - where the average would lie more than devCm from the middle of an arc, the length at which it lies that far;
 * - at a departure's line-up point at most the straight behind the last arc, so that the body is aligned there as before;
 * - changing by at most smooth.slope. (An arrival starts on the runway's straight; at a departure's start w = 0; in the stand zone bodyAt blends.)
 */
function smoothing(f, route, L0) {
  const g = FOLLOW.smooth.gridCm, P = f.path.pieces, wb = f.wbCm, dev = FOLLOW.smooth.devCm; const n = Math.floor(f.lenCm / g) + 4, c = new Float32Array(n).fill(L0); let low = false;
  const cap = (a, b, v) => { low = true; for (let i = Math.max(0, Math.floor(a / g)), e = Math.min(n - 1, Math.ceil(b / g) + 2); i <= e; i++) if (v < c[i]) c[i] = v; };
  const at = (u, L) => { lineAt(f, u - L, _e, 0); lineAt(f, u + L, _e2, 1); const x = (_e2[4] - _e[4]) / (2 * L), z = (_e2[5] - _e[5]) / (2 * L); lineAt(f, u, _e, 2); const dx = x - _e[0], dz = z - _e[1]; return Math.sqrt(dx * dx + dz * dz); };
  const rMin = L0 * L0 / (6 * dev);   // (an arc of a larger radius cannot do that)
  for (const p of P) if (p.kind === 'arc' && p.g.R < rMin) { const u = p.s0Cm + p.lenCm / 2; let L = L0; for (let k = 0; k < 6; k++) { const d = at(u, L); if (d <= 1.01 * dev) break; L *= Math.max(0.5, Math.sqrt(dev / d)); } if (L < L0) cap(p.s0Cm + wb, p.s0Cm + p.lenCm + wb, Math.floor(L)); }
  if (route.kind === 'dep') { let i = P.length - 1; while (i > 0 && P[i].kind !== 'arc') i--; const d = f.lenCm - wb - (P[i].kind === 'arc' ? P[i].s0Cm + P[i].lenCm : 0); if (d < L0) cap(f.lenCm - g, f.lenCm, Math.max(0, d)); }
  if (low) { const dl = Math.round(FOLLOW.smooth.slope * g); for (let i = 1; i < n; i++) if (c[i] > c[i - 1] + dl) c[i] = c[i - 1] + dl; for (let i = n - 2; i >= 0; i--) if (c[i] > c[i + 1] + dl) c[i] = c[i + 1] + dl; }
  f.L = c; f.padCm = L0;
}
/**
 * The control values of the oversteer weight w(s), every oversteer.gridCm (null: 1 everywhere): below 1 around tight fillets and where O would be more than
 * maxOffCm from the centreline, 0 over a departure's first wheelbase (then rising), falling to 0 in the arrival's stand zone.
 */
function weights(f, route, alignL) {
  const OS = FOLLOW.oversteer, g = OS.gridCm, wb = f.wbCm, P = f.path.pieces; let c = null; const n = Math.floor(f.lenCm / g) + 4; const all = () => c || (c = new Float32Array(n).fill(1));
  const reach = OS.rampK * 2 * wb + OS.rampCm + 2 * g; let jLo = 0;   // reach: the longest ramp (|O - P| <= 2 wheelbases)
  for (let k = 0; k < P.length; k++) {
    const p = P[k]; if (p.kind !== 'arc') continue; const s0 = p.s0Cm, s1 = p.s0Cm + p.lenCm + wb;
    const wR = p.rCm <= OS.r0Cm ? 0 : p.rCm >= OS.r1Cm ? 1 : (p.rCm - OS.r0Cm) / (OS.r1Cm - OS.r0Cm);
    // |O - P| <= wb x (the largest heading change within one wheelbase), so most arcs need no search for D
    while (jLo < k && P[jLo].s0Cm + P[jLo].lenCm < s0 - wb) jLo++;
    let dh = 0; for (let j = jLo; j < P.length && P[j].s0Cm < s1; j++) if (P[j].kind === 'arc') dh += Math.min(P[j].g.th, wb / P[j].g.R);
    let D = 0; if (wb * dh > OS.maxOffCm || wR < 1) for (let s = s0; s <= s1; s += 2 * FOLLOW.sampleCm) { lineAt(f, s, _e, 2); lineAt(f, s - wb, _e2, 0); const dx = _e2[0] + _e2[2] * wb - _e[0], dz = _e2[1] + _e2[3] * wb - _e[1], d = Math.sqrt(dx * dx + dz * dz); if (d > D) D = d; }   // (O of the centreline itself)
    const w = Math.min(wR, D > OS.maxOffCm ? OS.maxOffCm / D : 1); if (w >= 1) continue; all();
    const ramp = Math.max(OS.rampCm, OS.rampK * (1 - w) * D);   // the nose's sideways shift (1 - w) D changes by at most 1 / rampK per metre of travel
    for (let i = Math.max(0, Math.floor((s0 - ramp) / g)), e = Math.min(n - 1, Math.ceil((s1 + ramp) / g) + 2); i <= e; i++) { const s = (i - 1) * g, d = s < s0 ? s0 - s : s > s1 ? s - s1 : 0, v = d >= ramp ? 1 : w + (1 - w) * d / ramp; if (v < c[i]) c[i] = v; }
  }
  if (alignL > 0) { all(); const sA = f.lenCm - alignL; for (let i = Math.max(0, Math.floor(sA / g)); i < n; i++) { const s = (i - 1) * g; if (s <= sA) continue; const u = Math.min(1, (s - sA) / alignL); c[i] *= 1 - u * u * (3 - 2 * u); } }
  if (route.kind === 'dep') { all(); const r = OS.rampK * OS.maxOffCm; for (let i = 0; i < n; i++) { const s = (i - 1) * g; if (s >= wb + r) break; c[i] *= s <= wb ? 0 : (s - wb) / r; } }
  return c;
}
/** angle (rad) of a small turn, 0 <= t = its tangent < 0.5 (+ - * /, error below 1 %) */
const smallTurn = (t) => t / (1 + 0.28 * t * t);
/**
 * The main-gear follower of a route for a wheelbase (deterministic: groundTraj's main-gear caps use it since fix round 3): the
 * main gear of the displayed aircraft along the route. opts.model: 'over' (default, the displayed model: oversteered nose, FOLLOW), 'raw' (the same law without
 * the average) or 'tractrix' (round 1: nose gear on the path); the last two for comparison only.
 *
 * Where the oversteer weight is 1 and the main gear is on the averaged centreline A it stays there: those stretches (about 90 % of a narrow-body's route)
 * need no solution. The others are solved node by node, SUB = 2 per sampleCm: over a node step the nose moves along a chord of length d and the angle a between
 * body axis and chord follows the exact tractrix of a straight line, tan(a' / 2) = tan(a / 2) exp(-d / wb) (exp as a Pade fraction). A main gear within snapCm
 * of A at the end of an interval with weight 1 is on it from there.
 *
 * f = {n (samples, one per sampleCm), wbCm, lenCm, FP: the centreline (flatPath), L, W: control values of the averaging length and the
 * weight, padCm: the largest averaging length, S: [the solved stretches {sa, sb (stations), x0, z0, M: the main gear at nodes HN apart from sa - HN to sb + HN,
 * cm from x0, z0}], AI[i] = 1: over interval i (sample i - 1 -> i) the displayed body only moves along its own axis on the centreline, alignCm: the stand zone,
 * tn: the turn onto the stand heading, caps[i]: the speed (cm/s) that interval i allows (capAt; mainGearZones reads and drops them)}.
 */
const SUB = 2, HN = 50, STR = SUB / 2;   // stored nodes: every STR-th one
let ACT = new Uint8Array(0); const SA = newState(), SQ = newState();   // scratch
export function gearFollower(route, wbCm, opts = {}) {
  const model = opts.model || 'over'; const path = route.path; const m = cacheOf(path);
  const key = wbCm + '|' + route.kind + '|' + model; let f = m.get(key); if (f) return f;
  const sc = FOLLOW.sampleCm, h = sc / SUB, L0 = model === 'over' ? Math.round(FOLLOW.smooth.wbK * wbCm) : 0; const n = Math.floor(route.lenCm / sc) + 2;
  const alignL = route.kind === 'arr' ? alignLen(route.lenCm, wbCm) : 0, sStand = alignL ? route.lenCm - alignL : Infinity;
  f = { n, wbCm, lenCm: route.lenCm, model, path, FP: flatPath(path), np: path.pieces.length, hint: [0, 0, 0], L: null, W: null, w0: model === 'tractrix' ? 0 : 1, padCm: 0, S: [], AI: null, kin: null, alignCm: alignL, tn: null };
  if (alignL && route.standDir) { const a = pointAtDet(path, route.lenCm, {}), b = pointAtDet(path, route.lenCm - wbCm, {}); f.tn = standTurn(route.standDir, a.x, a.z, b.x, b.z); }
  if (L0) smoothing(f, route, L0); if (model !== 'tractrix') f.W = weights(f, route, alignL);
  // AI: no arc within the average's reach of the main gear (and, below, no solved stretch); act: an arc under kinRCm there: only those bend the way enough for a cap
  const AI = f.AI = new Uint8Array(n).fill(1), P = path.pieces; if (ACT.length < n) ACT = new Uint8Array(n + 1000); const act = ACT.fill(0, 0, n); if (SB.length < 2 * SUB * n + 2) SB = new Float64Array(2 * SUB * n + 1024);
  for (const p of P) if (p.kind === 'arc') { const t = p.g.R < FOLLOW.kinRCm; for (let i = Math.max(1, Math.floor((p.s0Cm + wbCm - L0) / sc) + 1), e = Math.min(n - 1, Math.ceil((p.s0Cm + p.lenCm + wbCm + L0) / sc)); i <= e; i++) { AI[i] = 0; if (t) act[i] = 1; } }
  const caps = new Uint16Array(n).fill(65535), snap2 = FOLLOW.snapCm * FOLLOW.snapCm, o = SA, q = SQ, pc = { i: 0 };
  // state at the last node: the nose (nx, nz) and the unit body axis (bx, bz)
  let nx = 0, nz = 0, bx = 0, bz = 0, px, pz, onLine = false, nb = 0, sa = 0, zx = 0, zz = 0, zfx = 0, zfz = 0; if (route.kind === 'dep' && route.push && route.push.path) { const g = pushEndMain(route, wbCm); px = g[0]; pz = g[1]; } else { const q = pointAtDet(path, -wbCm, {}); px = q.x; pz = q.z; }   // where the push left it | on the centreline
  steered(f, 0, o); nx = o.nx; nz = o.nz; { const dx = nx - px, dz = nz - pz, d = Math.sqrt(dx * dx + dz * dz) || 1; bx = dx / d; bz = dz / d; }
  const near = () => { const ex = (o.fx - bx) * wbCm, ez = (o.fz - bz) * wbCm; return o.w >= 1 && ex * ex + ez * ez <= snap2; };   // (o at the last node)
  onLine = near(); const ax0 = bx, az0 = bz, on0 = onLine;
  const store = (last) => {   // the solved stretch: every second node, and one more on either side (on A, or continued beyond the ends of the route)
    const c = (nb / 2 - 1) / STR + 1, sb = sa + (c - 1) * HN, x0 = SB[0], z0 = SB[1], M = new Float32Array(2 * c + 4); for (let k = 0; k < c; k++) { M[2 * k + 2] = SB[2 * STR * k] - x0; M[2 * k + 3] = SB[2 * STR * k + 1] - z0; }
    if (!sa && !on0) { const d = 2 * (M[4] * ax0 + M[5] * az0); M[0] = M[4] - d * ax0; M[1] = M[5] - d * az0; }   // (mirrored at the axis: the turn of a taxi that starts with the nose wheel over)
    else { steered(f, sa - HN, q); M[0] = q.x - x0; M[1] = q.z - z0; }
    if (last) { M[2 * c + 2] = 2 * M[2 * c] - M[2 * c - 2]; M[2 * c + 3] = 2 * M[2 * c + 1] - M[2 * c - 1]; } else { steered(f, sb + HN, q); M[2 * c + 2] = q.x - x0; M[2 * c + 3] = q.z - z0; }
    f.S.push({ sa, sb, x0, z0, M }); nb = 0; };
  let at = 0, k0 = 0, r0 = 1; const turn = () => { const c = bx * o.vx + bz * o.vz; r0 = c; k0 = c > 0 ? (bx * o.vz - bz * o.vx) / c : 0; }; turn();   // o belongs to sample at; k0, r0: tan of the nose-wheel angle and main-gear speed ratio there
  for (let i = 1; i < n; i++) {
    if (onLine) {
      if (!f.W || wOne(f.W, (i - 1) * sc, i * sc)) {   // on A: its curvature only matters for the caps, looked at every 2 m
        if (!act[i]) { if (!act[i - 1]) k0 = 0; continue; }
        if (at !== i - 1) { steered(f, (i - 1) * sc, o); k0 = o.k; r0 = o.r; } const e = i + 1 < n && act[i + 1] && (!f.W || wOne(f.W, i * sc, (i + 1) * sc)) ? i + 1 : i;
        steered(f, e * sc, o); at = e; const c = capAt(f, pc, (i - 1) * sc, e * sc, k0, r0, o.k, o.r); caps[i] = caps[e] = c; k0 = o.k; r0 = o.r; i = e; continue;
      }
      if (at !== i - 1) { steered(f, (i - 1) * sc, o); at = i - 1; k0 = o.k; r0 = o.r; }
      sa = (i - 1) * sc; nx = o.nx; nz = o.nz; bx = o.fx; bz = o.fz; SB[nb++] = o.x; SB[nb++] = o.z;
    } else if (!nb) { SB[nb++] = nx - bx * wbCm; SB[nb++] = nz - bz * wbCm; }
    AI[i] = 0;
    for (let k = 1; k <= SUB; k++) {
      const x0 = nx, z0 = nz; steered(f, (i - 1) * sc + k * h, o); nx = o.nx; nz = o.nz; let ex = nx - x0, ez = nz - z0; const d2 = ex * ex + ez * ez;
      if (d2 > 0) { const d = Math.sqrt(d2), x = d / wbCm; ex /= d; ez /= d; const t = (bx * ez - bz * ex) / (1 + bx * ex + bz * ez) * (12 - 6 * x + x * x) / (12 + 6 * x + x * x), q = 1 + t * t, co = (1 - t * t) / q, si = 2 * t / q; bx = co * ex + si * ez; bz = co * ez - si * ex; }
      SB[nb++] = nx - bx * wbCm; SB[nb++] = nz - bz * wbCm; const k1 = k0, r1 = r0, s = (i - 1) * sc + k * h; turn(); caps[i] = Math.min(caps[i], capAt(f, pc, s - h, s, k1, r1, k0, r0));
      if (s > sStand) {   // the blend onto the stand turns the body too: its yaw and main-gear way over this step
        q.x = nx - bx * wbCm; q.z = nz - bz * wbCm; q.nx = nx; q.nz = nz; standBody(f, s, q); if (s - h >= sStand) { const dx = q.x - zx, dz = q.z - zz, r = Math.sqrt(dx * dx + dz * dz) / h, y = Math.abs(zfx * q.fz - zfz * q.fx) / h; if (r > 0.01) caps[i] = Math.min(caps[i], capAt(f, pc, s - h, s, y * wbCm / r, r, y * wbCm / r, r)); }
        zx = q.x; zz = q.z; zfx = q.fx; zfz = q.fz;
      }
    }
    at = i; onLine = near(); if (onLine) store(false);
  }
  if (nb) store(true); f.caps = caps; m.set(key, f); return f;
}
/**
 * The speed (cm/s, at most 65535) that the stretch [a, b] allows, from tan of the nose-wheel angle k and the main-gear speed ratio r at both ends: with v the
 * station's speed, y = r |k| / wb is the yaw per cm and v^2 r y the main gear's lateral acceleration (<= a_lat of the piece under it); v y <= the yaw guard; the
 * change of the nose-wheel angle per cm x v <= the steering rate (FOLLOW.yawMaxDegS, steerRateDegS).
 */
function capAt(f, pc, a, b, k0, r0, k1, r1) {
  const P = f.path.pieces, y0 = Math.abs(k0) * r0, y1 = Math.abs(k1) * r1, y = Math.max(y0, y1), q = Math.max(y0 * r0, y1 * r1), t = Math.abs((k1 - k0) / (1 + k0 * k1)); let c = 65535;
  if (q > 1e-6) { while (pc.i < P.length - 1 && P[pc.i + 1].s0Cm <= a - f.wbCm) pc.i++; let al = P[pc.i].aLatCms2 || PERF_ALAT; if (pc.i < P.length - 1 && P[pc.i + 1].s0Cm < b - f.wbCm) al = Math.min(al, P[pc.i + 1].aLatCms2 || PERF_ALAT); c = Math.min(c, Math.sqrt(al * f.wbCm / q), YAW_MAX * f.wbCm / y); }
  if (t > 1e-6) c = Math.min(c, STEER_MAX * (b - a) / smallTurn(t)); return Math.floor(c);
}
const YAW_MAX = FOLLOW.yawMaxDegS * Math.PI / 180, STEER_MAX = FOLLOW.steerRateDegS * Math.PI / 180;
/** is the weight 1 over [a, b] */
function wOne(c, a, b) { const g = FOLLOW.oversteer.gridCm; for (let i = Math.floor(a / g), e = Math.min(c.length - 1, Math.floor(b / g) + 3); i <= e; i++) if (c[i] < 1) return false; return true; }
/** the body without the stand's blend at s: main gear x, z (cm), axis fx, fz, nose nx, nz, speeds r (main gear) and rn (nose) by the station's, k = tan of the nose-wheel angle (signed) */
function meanBody(f, s, o) {
  steered(f, s, o); const S = f.S; let lo = 0, hi = S.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m].sa <= s) lo = m; else hi = m - 1; }
  const T = S[lo]; if (!T || s < T.sa || s >= T.sb) { o.rn = o.r * Math.sqrt(1 + o.k * o.k); return o; }
  // in a solved stretch: the quadratic B-spline through its nodes (no corner), put one wheelbase from the nose
  const y = (s - T.sa) / HN, j = Math.floor(y + 0.5), x = y - j, a = 0.5 - x, b = 0.5 + x, c = 0.75 - x * x, M = T.M, i = 2 * j, wb = f.wbCm;
  const dx = o.nx - T.x0 - M[i + 2] * c - (M[i] * a * a + M[i + 4] * b * b) / 2, dz = o.nz - T.z0 - M[i + 3] * c - (M[i + 1] * a * a + M[i + 5] * b * b) / 2, d = Math.sqrt(dx * dx + dz * dz) || 1, fx = o.fx = dx / d, fz = o.fz = dz / d;
  o.x = o.nx - fx * wb; o.z = o.nz - fz * wb; const v = o.r = fx * o.vx + fz * o.vz; o.k = v > 0 ? (fx * o.vz - fz * o.vx) / v : 0; o.rn = Math.sqrt(o.vx * o.vx + o.vz * o.vz); return o;
}
const BO = newState(), BS = newState(); let bF = null, bS = 0;
/**
 * The displayed body of a taxiing aircraft at nose-gear station s (cm): {x, z: main-gear centre (cm); fx, fz: body axis; nx, nz: nose gear; r: main-gear
 * speed / speed of s; rn: the nose gear's; k: tan of the nose-wheel angle}. Deterministic. Over the last alignCm of an arrival the nose gear is blended onto the lead-in
 * and the main gear onto the stand heading (slip, D11): the parked pose at the stop node. The object is reused: read it before the next call.
 */
export function bodyAt(f, s) {
  s = s < 0 ? 0 : s > f.lenCm ? f.lenCm : s; if (bF === f && bS === s) return BO; const o = BO; bF = f; bS = s; meanBody(f, s, o); const sA = f.lenCm - f.alignCm;
  if (f.alignCm && s > sA) {
    standBody(f, s, o); const a = Math.max(sA, s - 25), b = Math.min(f.lenCm, s + 25), d = b - a || 1; standBody(f, a, meanBody(f, a, BS)); const mx = BS.x, mz = BS.z, nx = BS.nx, nz = BS.nz; standBody(f, b, meanBody(f, b, BS));
    const ex = BS.nx - nx, ez = BS.nz - nz, dx = BS.x - mx, dz = BS.z - mz, c = o.fx * ex + o.fz * ez; o.r = Math.sqrt(dx * dx + dz * dz) / d; o.rn = Math.sqrt(ex * ex + ez * ez) / d; o.k = c > 0 ? (o.fx * ez - o.fz * ex) / c : 0;
  }
  return o;
}
const _q0 = { x: 0, z: 0 }, _ms = [0, 0];
/** blends a body in the stand zone: the nose gear onto the path, the main gear onto the lead-in turned onto the stand heading (toStand) */
function standBody(f, s, o) {
  const u = Math.max(0, Math.min(1, (s - f.lenCm + f.alignCm) / f.alignCm)), w = u * u * (3 - 2 * u), wb = f.wbCm; lineAt(f, s, _e, 2); o.nx += w * (_e[0] - o.nx); o.nz += w * (_e[1] - o.nz); lineAt(f, s - wb, _e, 0); _q0.x = _e[0]; _q0.z = _e[1];
  toStand(o.x, o.z, _q0, o.nx, o.nz, w, wb, f.tn, _ms); o.x = _ms[0]; o.z = _ms[1]; o.fx = (o.nx - o.x) / wb; o.fz = (o.nz - o.z) / wb; return o;
}
/** main-gear centre [x, z] (m) of the displayed body at nose-gear station s (cm) */
export function followAt(f, s, out = [0, 0]) { const o = bodyAt(f, s); out[0] = o.x / 100; out[1] = o.z / 100; return out; }
/** the displayed nose gear [x, z] (cm, out.x / out.z) of a forward-taxi follower at station s (cm); the point of the path without a follower. Deterministic */
export function noseAt(f, path, s, out = {}) { if (!f) return pointAtDet(path, s, out); const o = bodyAt(f, s); out.x = o.nx; out.z = o.nz; return out; }
/** main-gear speed / nose-station speed at s (1 on a straight) */
export function followRatio(f, s) { return f ? bodyAt(f, s).r : 1; }
/** the main gear (cm) at the push end = at the taxi start: straight behind the nose gear in the push path's direction there, the start-up pose the router checks
 *  (its resources, clear of parked aircraft) and the direction the taxi begins in; until round 6 it was on the push path one wheelbase further, turned by up to 50 deg where the lane bends */
function pushEndMain(route, wbCm) { const P = route.push, q = pointAtDet(P.path, P.lenCm, {}); return [q.x + q.hx * wbCm, q.z + q.hz * wbCm]; }
const _mo = [0, 0];
/** the push's main-gear follower: tractrix of the push path from the push end back to the stand (samples by nose station) */
export function pushFollower(route, wbCm) {
  const P = route.push; const path = P.path; let m = followCache.get(path); if (!m) { m = new Map(); followCache.set(path, m); }
  const key = wbCm + '|push|' + P.lenCm; let f = m.get(key); if (f) return f;
  const n = Math.floor(P.lenCm / FOLLOW.sampleCm) + 2; const X = new Float64Array(n), Z = new Float64Array(n);
  let [mx, mz] = pushEndMain(route, wbCm);
  const pull = (s) => { const q = pointAtDet(path, s, _c); const dx = q.x - mx, dz = q.z - mz, d = Math.sqrt(dx * dx + dz * dz) || 1; mx = q.x - dx * wbCm / d; mz = q.z - dz * wbCm / d; };
  // from the push end (s = lenCm) down to 0; sample i holds s = i * sampleCm (the last sample: the push end itself)
  pull(P.lenCm); const last = n - 1; X[last] = mx / 100; Z[last] = mz / 100;   // index n - 1 stands for s = lenCm
  let sPrev = P.lenCm;
  for (let i = n - 2; i >= 0; i--) { const s1 = i * FOLLOW.sampleCm; for (let s = sPrev - FOLLOW.stepCm; s > s1; s -= FOLLOW.stepCm) pull(s); pull(s1); X[i] = mx / 100; Z[i] = mz / 100; sPrev = s1; }
  const sOf = (i) => (i === n - 1 ? P.lenCm : i * FOLLOW.sampleCm); const L = alignLen(P.lenCm, wbCm);
  const e0 = pointAtDet(path, 0, _g2), e0x = e0.x, e0z = e0.z, e1 = pointAtDet(path, wbCm, _c), tn = standTurn(route.standDir, e0x, e0z, e1.x, e1.z);
  for (let i = 0; i < n && sOf(i) <= L; i++) { const s = sOf(i), u = 1 - s / Math.max(1, L); const q = pointAtDet(path, s + wbCm, _c), a = pointAtDet(path, s, _g2); toStand(X[i] * 100, Z[i] * 100, q, a.x, a.z, u * u * (3 - 2 * u), wbCm, tn, _mo); X[i] = _mo[0] / 100; Z[i] = _mo[1] / 100; }   // the stand zone (D11)
  f = { X, Z, n, wbCm, lenCm: P.lenCm, alignCm: L }; m.set(key, f); return f;
}
function pushFollowAt(f, s, out = [0, 0]) {   // samples at i * sampleCm for i < n - 1 and the push end at n - 1
  const iLast = f.n - 1, sLast = (iLast - 1) * FOLLOW.sampleCm;
  if (s >= f.lenCm) { out[0] = f.X[iLast]; out[1] = f.Z[iLast]; return out; }
  if (s <= 0) { out[0] = f.X[0]; out[1] = f.Z[0]; return out; }
  let i = Math.floor(s / FOLLOW.sampleCm), j = i + 1, s0 = i * FOLLOW.sampleCm, s1 = j * FOLLOW.sampleCm;
  if (i >= iLast - 1) { i = iLast - 1; j = iLast; s0 = sLast; s1 = f.lenCm; }
  const k = s1 > s0 ? (s - s0) / (s1 - s0) : 0; out[0] = f.X[i] + (f.X[j] - f.X[i]) * k; out[1] = f.Z[i] + (f.Z[j] - f.Z[i]) * k; return out;
}
/** main-gear speed / nose-gear speed on the push at s (the sample chord) */
function pushFollowRatio(f, s) { const iLast = f.n - 1; let j = s >= f.lenCm ? iLast : Math.floor(s / FOLLOW.sampleCm) + 1; if (j > iLast) j = iLast; if (j < 1) j = 1;
  const ds = ((j === iLast ? f.lenCm : j * FOLLOW.sampleCm) - (j - 1) * FOLLOW.sampleCm) / 100, dx = f.X[j] - f.X[j - 1], dz = f.Z[j] - f.Z[j - 1]; return ds > 0 ? Math.sqrt(dx * dx + dz * dz) / ds : 1; }
/**
 * Speed caps of a forward route for a type (fix round 3, V3-2; round 6), integers: zones [{s0Cm, s1Cm, vmaxCms, why}] where the follower's caps (capAt: a_lat of
 * the main gear, the yaw guard, the steering rate) are below those the route already has (pieces, turn zones, route zones). Commit path: deterministic.
 */
export function mainGearZones(route, perf, baseZones = null) {
  const wb = perf.wheelbaseCm || 0; if (!wb || !route.path || !route.path.pieces.length || route.kind === 'push') return [];
  const path = route.path, P = path.pieces; const m = cacheOf(path);
  const key = 'zones|' + wb + '|' + route.kind; let Zs = m.get(key); if (Zs) return Zs;
  const f = gearFollower(route, wb), V = f.caps, sc = FOLLOW.sampleCm, n = Math.min(V.length, Math.ceil(route.lenCm / sc) + 1);
  const base = capsOf(route, path, baseZones || baseTurnZones(route, perf), 0, Math.min(route.lenCm, n * sc)); Zs = []; let cur = null, j = 0;
  for (let i = 1; i < n; i++) {
    const c = V[i]; if (c >= CAP_FREE) { if (cur) { Zs.push(cur); cur = null; } continue; } const a = (i - 1) * sc, b = Math.min(route.lenCm, i * sc); if (b <= a) break;
    while (j < base.length - 1 && base[j].b <= a) j++; let bc = 1e9; for (let e = j; e < base.length && base[e].a < b; e++) bc = Math.min(bc, base[e].c);
    if (c * 1.001 >= bc) { if (cur) { Zs.push(cur); cur = null; } continue; }
    if (cur && cur.s1Cm === a && c <= cur.vmaxCms * FOLLOW.capJoin && cur.vmaxCms <= c * FOLLOW.capJoin) { cur.s1Cm = b; cur.vmaxCms = Math.min(cur.vmaxCms, c); }
    else { if (cur) Zs.push(cur); cur = { s0Cm: a, s1Cm: b, vmaxCms: c, why: 'main gear' }; }
  }
  if (cur) Zs.push(cur);
  m.set(key, Zs); f.caps = null; return Zs;
}
const CAP_FREE = 2600;   // above every speed on the ground route (25 m/s turn-off)
const PERF_ALAT = 100;
const toCache = new WeakMap();
/** take-off roll follower: from the line-up pose (the route's follower at its end) along the runway axis until aligned */
function takeoffFollower(tr) {
  let f = toCache.get(tr); if (f !== undefined) return f;
  f = null; const rt = tr.route; const wb = tr.perf.wheelbaseCm;
  if (rt && rt.path && wb > 0) {
    const g = followAt(gearFollower(rt, wb), rt.lenCm); let mx = g[0] * 100, mz = g[1] * 100;
    const R = tr.rwy, h = R.h, s0 = tr.segs[0].s0Cm; const X = [], Z = [];
    for (let k = 0; k < 4000; k++) {   // samples every sampleCm, up to 4 km
      const s1 = s0 + k * FOLLOW.sampleCm;
      for (let s = (k ? s1 - FOLLOW.sampleCm + FOLLOW.stepCm : s1); s <= s1; s += FOLLOW.stepCm) { const nx = R.pCm[0] + h[0] * s, nz = R.pCm[1] + h[1] * s; const dx = nx - mx, dz = nz - mz, d = Math.sqrt(dx * dx + dz * dz) || 1; mx = nx - dx * wb / d; mz = nz - dz * wb / d; }
      X.push(mx / 100); Z.push(mz / 100);
      const nx = R.pCm[0] + h[0] * s1, nz = R.pCm[1] + h[1] * s1; const lat = Math.abs((mx - nx) * h[1] - (mz - nz) * h[0]);
      if (lat < 0.1 && k > 0) break;   // within 1 mm of the centreline
    }
    const RM = new Float32Array(X.length); for (let i = 1; i < X.length; i++) RM[i] = Math.sqrt((X[i] - X[i - 1]) * (X[i] - X[i - 1]) + (Z[i] - Z[i - 1]) * (Z[i] - Z[i - 1])); if (X.length > 1) RM[0] = RM[1];
    f = { s0, X: Float64Array.from(X), Z: Float64Array.from(Z), n: X.length, RM };
  }
  toCache.set(tr, f); return f;
}
/** the turn (degrees, -180 .. 180, + to the right) from heading a to heading b */
const turnTo = (a, b) => { const d = (b - a) % 360; return d > 180 ? d - 360 : d <= -180 ? d + 360 : d; };
/** one rigid body from the displayed nose gear n and the followed main gear m ([x, z] m): x, z, nose, hdg, main, tip of the pose */
function setBody(out, nx, nz, mx, mz, wb, ng) {
  const dx = nx - mx, dz = nz - mz, d = Math.sqrt(dx * dx + dz * dz) || 1, fx = dx / d, fz = dz / d;
  out.x = nx; out.z = nz; out.nose = [nx, nz]; out.hdg = vecHdg(dx, dz); out.main = [nx - fx * wb / 100, nz - fz * wb / 100]; out.tip = [nx + fx * ng / 100, nz + fz * ng / 100];
}
/**
 * DISPLAY: pose at time t (floats, metres, degrees true). Fix round 4: x, z, hdg are ONE rigid body, the displayed aircraft:
 * - x, z: the displayed nose-gear contact (nose: the same as [x, z]); hdg: the body axis main gear -> nose gear; main: [x, z] of
 *   the main-gear centre, exactly one wheelbase behind; tip: [x, z] of the nose tip on the same axis. Every phase, air included.
 * - ref: [x, z] of the centreline reference point, the nose-gear station s of the commit path (push: the tug on the push path;
 *   runway / air: the runway axis). ref = [x, z] except in taxi corners, where the nose gear is steered up to 10 m outward.
 * - gs: speed of ref (the label speed); noseGs, mainGs: speeds of the displayed nose and main gear; vs: vertical speed (m/s).
 * - y: height of the main-gear contact (world y; on the ground js/geo.js groundY); pitch, roll: degrees, about the main gear (the body
 *   above is the level one). pitch, gear, flaps, spoilers: sfo3d's attitude rule with its rates, as ramps of t (cfgOf).
 * - steer: nose-wheel angle against the body axis, + to the right; steerDeg: its size (0 at the push end and where the taxi begins, V5).
 * - mainChord: the chord model's main gear (on the path, wheelbase behind; comparison only).
 */
export function evalTraj(tr, t, out = {}) {
  const tt = Math.max(tr.t0, Math.min(tr.t1, t));
  const s = sAtFloat(tr, tt), v = vAt(tr, tt) / 100;
  const P = tr.perf; const wb = P.wheelbaseCm, ng = P.noseGearCm;
  out.phase = phaseAt(tr, tt); out.t = tt;
  if (tr.kind === 'push') {   // nose gear (tug) on the push path; main gear: the backward tractrix from the push end
    const n = pointAt(tr.path, s, _a); const mc = pointAt(tr.path, s + wb, _b); out.mainChord = [mc.x / 100, mc.z / 100];
    const PF = tr.route && tr.route.push && tr.route.push.path === tr.path ? pushFollower(tr.route, wb) : null;
    const M = PF ? pushFollowAt(PF, s) : out.mainChord;
    setBody(out, n.x / 100, n.z / 100, M[0], M[1], wb, ng); out.ref = [out.x, out.z]; out.y = groundY(out.main[0], out.main[1]);
    out.steer = turnTo(out.hdg, vecHdg(-n.hx, -n.hz));
    out.steerDeg = Math.abs(out.steer); out.gs = Math.abs(v); out.noseGs = out.gs; out.mainGs = out.gs * (PF ? pushFollowRatio(PF, s) : 1);
    out.vs = 0; out.ground = true; out.gear = 1; out.pitch = 0; out.roll = 0; out.flaps = 0; out.spoilers = 0;
    return out;
  }
  if (tr.kind === 'ground') {
    const route = tr.route; const F = route && route.path === tr.path && wb > 0 ? gearFollower(route, wb) : null;
    const pc = pointAt(tr.path, s, _a); out.ref = [pc.x / 100, pc.z / 100]; const mc = pointAt(tr.path, s - wb, _b); out.mainChord = [mc.x / 100, mc.z / 100]; out.gs = Math.abs(v);
    if (F) { const o = bodyAt(F, s); setBody(out, o.nx / 100, o.nz / 100, o.x / 100, o.z / 100, wb, ng); out.steer = Math.atan(o.k) / D2R; out.noseGs = out.gs * o.rn; out.mainGs = out.gs * o.r; }
    else { setBody(out, pc.x / 100, pc.z / 100, mc.x / 100, mc.z / 100, wb, ng); out.steer = turnTo(out.hdg, vecHdg(pc.hx, pc.hz)); out.noseGs = out.mainGs = out.gs; }
    out.steerDeg = Math.abs(out.steer); out.y = groundY(out.main[0], out.main[1]);
    out.vs = 0; out.ground = true; out.gear = 1; out.pitch = 0; out.roll = 0;
    if (tr.role === 'dep') { out.flaps = tr.segs[0].s0Cm > 0 ? 0.35 : Math.min(0.35, (tt - tr.t0) / TRAJ.flapsMs); out.spoilers = 0; }   // out from the taxi start
    else { const c = cfgOf(tr); out.flaps = clamp01(1 - (tt - c.flaps) / TRAJ.flapsMs); out.spoilers = clamp01(1 - (tt - c.spoilers) / TRAJ.spoilersMs); }
    return out;
  }
  // runway axis: the nose gear on it; the main gear too, but for the start of the take-off roll
  const R = tr.rwy; const h = R.h;
  const x = (R.pCm[0] + h[0] * s) / 100, z = (R.pCm[1] + h[1] * s) / 100;
  const { h: agl, k: slope } = airPath(tr, s, _h);
  out.ref = [x, z]; out.y = rwyGroundY(R, s - wb) + agl;
  out.mainChord = [x - h[0] * wb / 100, z - h[1] * wb / 100]; let mx = out.mainChord[0], mz = out.mainChord[1], rm = 1;
  if (tr.kind === 'takeoff') {   // the roll continues the taxi's main-gear follower until it is on the centreline
    const tf = takeoffFollower(tr); const k = tf ? (s - tf.s0) / FOLLOW.sampleCm : 0;
    if (tf && k >= 0 && k < tf.n - 1) { const i = Math.floor(k), u = k - i; mx = tf.X[i] + (tf.X[i + 1] - tf.X[i]) * u; mz = tf.Z[i] + (tf.Z[i + 1] - tf.Z[i]) * u; rm = tf.RM[i + 1]; }
  }
  setBody(out, x, z, mx, mz, wb, ng); out.steer = turnTo(out.hdg, vecHdg(h[0], h[1])); out.steerDeg = Math.abs(out.steer);
  out.gs = v; out.noseGs = v; out.mainGs = v * rm; out.ground = agl <= 0.001; out.roll = 0; out.spoilers = 0;
  out.vs = slope * v; const c = cfgOf(tr);
  // round 5 (BV-2): sfo3d's attitude rule with its rates (pitch <= 3 deg/s, gear 7 s, flaps 12 s, spoilers 1.5 s) as closed-form ramps of t
  if (tr.kind === 'approach') {
    const p0 = P.appPitchCdeg / 100, u = clamp01((tt - tr.marks.flareMs) / (tr.t1 - tr.marks.flareMs));
    out.pitch = p0 + (TRAJ.flarePitchDeg - p0) * u * u * (3 - 2 * u);   // raised to 4.5 deg over the flare
    out.gear = clamp01((tt - c.gear) / TRAJ.gearMs); out.flaps = appFlaps(P);
  } else if (tr.kind === 'landing') {
    const since = tt - tr.t0; out.pitch = Math.max(0, TRAJ.flarePitchDeg - 1.5 * since / 1000); out.gear = 1; out.flaps = Math.min(1, appFlaps(P) + since / TRAJ.flapsMs);
    out.spoilers = clamp01((since - 500) / TRAJ.spoilersMs); out.ground = true;   // out until the turn-off (the taxi-in retracts them)
  } else {   // takeoff
    const since = tt - tr.marks.liftoffMs;
    out.pitch = Math.max(0, Math.min(tr.climbCdeg / 100 + TRAJ.climbPitchDeg, TRAJ.rotatePitchDeg + since / 1000 * TRAJ.rotateDegS));
    out.gear = clamp01(1 - (since - 4000) / TRAJ.gearMs); out.flaps = Math.max(0, 0.35 - Math.max(0, tt - c.flaps) / TRAJ.flapsMs); out.ground = since < 0;
  }
  return out;
}
function sAtFloat(tr, t) { const g = tr.segs[segIdxT(tr, t)]; if (t <= g.t0) return g.s0Cm; if (t >= g.t1) return g.s1Cm; const T = g.t1 - g.t0, tau = t - g.t0, b = g.v0Cms / 1000, A = (g.s1Cm - g.s0Cm - b * T) / (T * T); return g.s0Cm + b * tau + A * tau * tau; }
/** internals for tools/sim tests (not an interface) */
export const _internal = { speedProfile, mergeShortLegs, legSeg, chainLegs, holdPeaks, capsOf };
