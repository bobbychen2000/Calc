// Flap / slat lever and ground spoilers of a drawn aircraft by phase of flight (js/live/traffic.js attitude()). None of this is in
// ADS-B: everything here is inferred ('inf') from what the aircraft does.
//
// The state is a pure function of time between two selections: each selection keeps the moment it was made and the position the
// surfaces had then, so the position at a time does not depend on how many frames were drawn on the way. Moments come from the
// track's own events (touchdown, start of the taxi, start of a phase); a speed or height gate passed between two frames is dated
// by interpolation.
//
// Lever positions as a share of the full travel (js/aircraft/highlift_table.js gives the angles): slats first, last in.
export const LEVER = { up: 0, 1: 0.12, 5: 0.35, 15: 0.55, 20: 0.66, 25: 0.85, 30: 1 };
// Full travel up -> 30 in s. Forum statements for large transports (no maker's figure): trailing-edge flaps of a 747 40-55 s (avsim.com topic
// 115955), 32 s for one detent on a 747-400 (pprune.org engineers & technicians 379289); no 777 / 787 figure found; the value is an assumption within that range.
export const TRAVEL_S = 45;
// up: obs for the 777-300: "the auto speedbrake lever will fully extend ... in 1.5 seconds on landing" (UAE final report AIFN/0008/2016, p. 20);
// down, delay, and all other types: inf
export const SPOILER_UP_S = 1.5, SPOILER_DOWN_S = 3, SPOILER_DELAY_S = 0.4;
// Take-off setting and speed scale by type class: 777: 5 or 15 usual, 20 on short runways (avsim.com forum topic 371793); a heavy long-haul
// departure: 15. Speeds: 777-300ER flaps 15/20 -> 5 at Vref30 + 20, then 1 and up as each position is reached (same topic, FCOM
// quoted by a pilot); the scale brings them to the smaller types' speeds.
const CLASS = [
  { k: 1.0, to: LEVER[15], m: /^(B77|B78X|B789|B788|B74|A38|A35|A34|A33|MD11|DC10|A30B|A306|B76)/ },
  { k: 0.92, to: LEVER[15], m: /^B75/ },
  { k: 0.88, to: LEVER[5], m: /^(A3|A2|B73|B3|MD8|MD9|B71)/ },
  { k: 0.8, to: LEVER[5], m: /^/ },
];
export const flapClass = (icao) => { const s = String(icao || ''); for (const c of CLASS) if (c.m.test(s)) { return /^B78/.test(s) ? { ...c, to: LEVER[5], k: 0.95 } : c; } return CLASS[3]; };

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const at = (S, t) => { const d = (t - S.t0) / 1000 / TRAVEL_S; return d <= 0 ? S.v0 : S.v0 < S.v1 ? Math.min(S.v1, S.v0 + d) : Math.max(S.v1, S.v0 - d); };
const FT = 0.3048;

/** S: state (made by the first call: pass null), i: { t ms, ph, phT ms (start of the phase), ground, kt (ground speed), agl m, dep (departing),
 *  arrived, offT ms (off block), tdT ms (touchdown), gear (down asked for), gearFt (the height at which that is), icao }.
 *  Returns S with .flaps and .spoilers (0..1). */
export function stepConfig(S, i) {
  const C = flapClass(i.icao), first = !S || i.t < S.t - 50 || i.t - S.t > 5000;   // (a jump in time: as if seen for the first time)
  if (first) S = { t: i.t, kt: i.kt, agl: i.agl, gear: i.gear, L: null, v0: 0, v1: 0, t0: 0, s0: 0, s1: 0, st: 0, flaps: 0, spoilers: 0 };
  // when a value passed a gate since the last call
  const when = (a, b, g) => (a === b || first ? i.t : S.t + (i.t - S.t) * clamp01((g - a) / (b - a)));
  if (S.ph !== i.ph) { S.ph = i.ph; S.phS = i.t; } const phT = i.phT != null && i.phT <= i.t ? i.phT : S.phS;
  let L = S.L, t0 = i.t; const set = (v, t) => { if (v !== L) { L = v; t0 = first ? t : Math.min(i.t, Math.max(S.t, t)); } };   // (never in the part already shown: no jump)
  const kt = i.kt / C.k, k0 = S.kt / C.k, ft = i.agl / FT, f0 = S.agl / FT;
  if (i.ground) {
    if (['rollout', 'flare', 'final', 'approach'].includes(i.ph)) { if (L === null) set(1, i.t); }                         // as landed
    else if (i.ph === 'takeoff' || i.ph === 'lineup') { if (L === null || L < C.to) set(C.to, phT); }
    else if (i.dep && !i.arrived) {                                                 // set after the engine start, before the taxi
      if (i.ph === 'taxi') { if (L !== C.to) set(C.to, phT); }
      else if (i.ph === 'still' && i.offT != null && i.phT > i.offT && i.t - phT > 45000) set(C.to, phT + 45000);   // (stopped at the end of the push-back)
      else if (L === null) set(0, i.t);
    }
    else if (L === null) set(0, i.t); else if (L > 0 && i.t >= phT + 6000) set(0, phT + 6000);   // clear of the runway: up
  } else if (i.ph === 'final' || i.ph === 'flare' || i.ph === 'approach') {
    // intermediate approach: slats and flaps 1, then 5; 20 with the gear; 30 below about 2000 ft, once slow enough
    const low = ft < 9000; if (L === null) L = 0;
    if (low && kt < 232 && L < LEVER[1]) set(LEVER[1], when(k0, kt, 232));
    if (low && kt < 208 && L < LEVER[5]) set(LEVER[5], when(k0, kt, 208));
    if (i.gear && L < LEVER[20]) { const g = i.gearFt; set(LEVER[20], S.gear || g == null || f0 <= g ? i.t : when(f0, ft, g)); }
    if (i.gear && L < 1 && ((ft < 2000 && kt < 175) || ft < 1300)) set(1, f0 >= 2000 && ft < 2000 && k0 < 175 ? when(f0, ft, 2000) : f0 >= 1300 && ft < 1300 ? when(f0, ft, 1300) : when(k0, kt, 175));
  } else if (i.ph === 'goaround') { if (L === null || L > LEVER[20]) set(LEVER[20], phT); }
  else if (i.ph === 'climb' || i.ph === 'departure') {
    if (L === null) L = kt < 215 && ft < 1500 ? C.to : 0;
    // from about 1000 ft: to 5 at Vref30 + 20, then 1 and up as the speed grows
    const step = (from, v, to) => { if (L > to && L <= from && ft > 1000 && kt > v) set(to, Math.max(when(k0, kt, v), f0 <= 1000 ? when(f0, ft, 1000) : S.t)); };
    step(1, 185, LEVER[5]); step(LEVER[5], 205, LEVER[1]); step(LEVER[1], 222, 0); if (ft > 4500 && L > 0) set(0, when(f0, ft, 4500));
  } else if (i.ph === 'takeoff' || i.ph === 'lineup' || i.ph === 'rollout' || i.ph === 'taxi' || i.ph === 'still') { if (L === null) L = i.ph === 'rollout' ? 1 : i.ph === 'takeoff' || i.ph === 'lineup' ? C.to : 0; }   // (the wheels are drawn off the ground a moment longer than the track says, or sooner)
  else set(0, i.t);
  if (first) { S.v0 = S.v1 = L; S.t0 = i.t; if (t0 < i.t) { S.t0 = t0; S.v0 = 0; } if (L === 0) S.v0 = 0; }
  else if (L !== S.L) { S.v0 = at(S, t0); S.v1 = L; S.t0 = t0; }
  S.L = L; S.flaps = at(S, i.t);
  // ground spoilers: up with the main wheels on the runway, in as the taxi begins (off the runway, or slow)
  const up = i.ground && ['rollout', 'flare', 'final'].includes(i.ph) && i.tdT != null && i.t >= i.tdT + SPOILER_DELAY_S * 1000, sp = (t) => { const d = (t - S.st) / 1000; return S.s1 > S.s0 ? Math.min(1, S.s0 + d / SPOILER_UP_S) : Math.max(0, S.s0 - d / SPOILER_DOWN_S); };
  if (first) { S.s0 = S.s1 = up ? 1 : 0; S.st = i.t; if (up) { S.s0 = 0; S.st = i.tdT + SPOILER_DELAY_S * 1000; } }
  else if (up !== S.s1 > 0) { const t = up ? i.tdT + SPOILER_DELAY_S * 1000 : Math.max(phT, S.st); S.s0 = sp(t); S.s1 = up ? 1 : 0; S.st = t; }
  S.spoilers = sp(i.t); S.t = i.t; S.kt = i.kt; S.agl = i.agl; S.gear = i.gear; return S;
}
