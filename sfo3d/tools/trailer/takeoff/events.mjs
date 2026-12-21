// Flight events of one aircraft, from its drawn pose as a function of film time. The same definitions are used on the
// simulation's pose table (film.mjs probe) and on the per-frame logs of the rendered film (verify.mjs), so a label or a cut
// can be checked against what the picture shows. at(T) -> {x, y, z, gs (m/s), pitch (rad), gear 0..1, ground} or null.
//   push        first movement backwards after standing: ground speed above 0.3 m/s for at least 3 s, against the heading
//   roll        take-off roll start: the last time before lift-off that ground speed passes 5 kt upwards
//   rotate      nose starts up: pitch passes 1 degree, and stays above it until lift-off
//   liftoff     main gear 0.10 m above the ground
//   gear_move / gear_up      the gear leaves "down" (0.5 %) / is fully up (0.5 % left)
//   gear_out / gear_down     the same before a landing
//   touchdown   main gear back within 0.10 m of the ground
//   park        after a landing: ground speed falls below 0.3 m/s for the last time in the record
export const GROUND_Y = 3, KT = 0.514444;
export const DEFS = { push: 'ground speed above 0.3 m/s for 3 s against the heading, first time', roll: 'last upward crossing of 5 kt before lift-off', rotate: 'pitch above 1 deg', liftoff: 'main gear 0.10 m above the ground', gear_move: 'gear 0.5 % off its down position', gear_up: 'gear 0.5 % from its up position', gear_out: 'gear 0.5 % off its up position', gear_down: 'gear 0.5 % from its down position', touchdown: 'main gear within 0.10 m of the ground', park: 'ground speed below 0.3 m/s for good, after a landing' };
export function findEvents(at, Ta, Tb, step = 0.1) {
  const rows = []; for (let T = Ta; T <= Tb + 1e-9; T += step) { const p = at(T); if (p) rows.push([T, p]); } return eventsOf(rows);
}
/** rows: [[T, pose], ...] in time order (any spacing); crossings are interpolated between rows. */
export function eventsOf(rows) {
  const E = {}; const agl = p => p.y - GROUND_Y, cross = (i, f, v) => { const a = f(rows[i - 1][1]), b = f(rows[i][1]); const u = a === b ? 1 : (v - a) / (b - a); return +(rows[i - 1][0] + (rows[i][0] - rows[i - 1][0]) * Math.min(1, Math.max(0, u))).toFixed(3); };
  for (let i = 1; i < rows.length; i++) {
    const [T, p] = rows[i], q = rows[i - 1][1]; if (T - rows[i - 1][0] > 5) continue;   // (not across a gap)
    if (E.push == null && p.ground && p.gs > 0.3 && q.gs <= 0.3) { let ok = true, z = p; for (let j = i; j < rows.length && rows[j][0] < T + 3; j++) { z = rows[j][1]; if (z.gs < 0.3) ok = false; } if ((z.x - p.x) * Math.sin(p.hdg) - (z.z - p.z) * Math.cos(p.hdg) > -0.5) ok = false; if (ok) E.push = cross(i, r => r.gs, 0.3); }
    if (E.liftoff == null && agl(p) > 0.1 && agl(q) <= 0.1) { E.liftoff = cross(i, agl, 0.1);
      for (let j = i; j > 0 && E.roll == null; j--) { if (rows[j][1].gs > 5 * KT && rows[j - 1][1].gs <= 5 * KT) E.roll = cross(j, r => r.gs, 5 * KT); if (rows[j][0] - rows[j - 1][0] > 5) break; }
      for (let j = i; j > 0; j--) { if (rows[j - 1][1].pitch <= Math.PI / 180) { if (rows[j][1].pitch > Math.PI / 180) E.rotate = cross(j, r => r.pitch, Math.PI / 180); break; } } }
    if (E.touchdown == null && E.liftoff == null && agl(p) <= 0.1 && agl(q) > 0.1) E.touchdown = cross(i, agl, 0.1);
    if (!p.ground || !q.ground) { const g = r => r.gear;
      if (E.gear_move == null && E.liftoff != null && p.gear < 0.995 && q.gear >= 0.995) E.gear_move = cross(i, g, 0.995); if (E.gear_up == null && p.gear <= 0.005 && q.gear > 0.005) E.gear_up = cross(i, g, 0.005);
      if (E.gear_out == null && p.gear > 0.005 && q.gear <= 0.005) E.gear_out = cross(i, g, 0.005); if (E.gear_down == null && p.gear >= 0.995 && q.gear < 0.995) E.gear_down = cross(i, g, 0.995); }
  }
  if (E.touchdown != null) for (let i = rows.length - 1; i > 0 && rows[i][0] > E.touchdown; i--) { const p = rows[i][1], q = rows[i - 1][1]; if (p.gs > 0.3) break; if (q.gs > 0.3 && rows[i][0] - rows[i - 1][0] <= 5) { E.park = cross(i, r => r.gs, 0.3); break; } }
  return E;
}
// the same thresholds as single crossings: [value, threshold, direction]
export const CROSS = { push: [p => p.gs, 0.3, 1], roll: [p => p.gs, 5 * KT, 1], rotate: [p => p.pitch, Math.PI / 180, 1], liftoff: [p => p.y - GROUND_Y, 0.1, 1], touchdown: [p => p.y - GROUND_Y, 0.1, -1], park: [p => p.gs, 0.3, -1], gear_move: [p => p.gear, 0.995, -1], gear_up: [p => p.gear, 0.005, -1], gear_out: [p => p.gear, 0.005, 1], gear_down: [p => p.gear, 0.995, 1] };
/** The crossing of an event's threshold in rows [[T, pose], ...] that lies closest to T0, or null. */
export function crossingNear(rows, event, T0) {
  const [f, v, s] = CROSS[event]; let best = null; for (let i = 1; i < rows.length; i++) { const a = (f(rows[i - 1][1]) - v) * s, b = (f(rows[i][1]) - v) * s; if (!(a <= 0 && b > 0) && !(s < 0 && a < 0 && b >= 0)) continue; const T = rows[i - 1][0] + (rows[i][0] - rows[i - 1][0]) * Math.min(1, Math.max(0, -a / (b - a || 1))); if (best == null || Math.abs(T - T0) < Math.abs(best - T0)) best = T; } return best;
}
