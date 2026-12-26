// Forked from sfo3d/js/live/traffic.js @ a967f9b (3,247 lines). Kept (re-written compactly, same design): the report
// buffer per track with position time = relay _pt + clock offset; ingest hygiene (duplicate / out-of-order reports, the
// position-jump test with "three consistent jumps = real", the altitude-step plausibility test, sticky vehicles, '~'
// anonymous ground targets as vehicles); the Hermite sample between real reports with the reported velocities and the
// chord fallback; dead reckoning <= DR_MAX_S with constant turn, then a smooth stop on the ground; the kinematic body that
// FOLLOWS the target with bounded acceleration and turn rate, moving along its nose on the ground (no sideways sliding);
// fades instead of jumps (CUT_S re-placement); stale / parked persistence (localStorage, now 'hwdlive.parked.v1'); TaxiNet
// (map matching of taxiing reports + paved test) with the adaptive display delay.
// Changed for HWD / GA (fork map 2.7, risks R1-R5):
//  - headings in DEGREES TRUE at the package boundary (disp.hdg, park.pose.hdg); radians only inside (tr.ctl.psi);
//  - heights from the Phase 1 calibration (classifier.js prep: h = alt_geom - GEOM_OFF - NASR runway surface, GEOM_OFF
//    -108.09 ft) and ground from site.groundY (NAVD 88 field surface, 8.44-15.88 m), never a constant GROUND_Y;
//  - ground = the ground flag OR 'ground by kinematics' (h <= 30 ft, gs < 35 kt: GA units without weight-on-wheels report
//    airborne while rolling; hwd_events.json rules_text) OR runway contact (R state); helicopters keep the flag (hover);
//  - THE 46-S HOLES (docs/PLAN.md section 3, fork map R3): in replay the display runs lookahead_s (packs: 120 s since round 4, decision (c); 60 s before) behind, so a hole
//    lies between two real fixes. On the ground a hole longer than HOLE_S is bridged ALONG THE TAXI GRAPH
//    (data/hwd_taxigraph.json links, TaxiNet.routeXY), never straight across grass or buildings; in the air by Hermite;
//  - phases from js/live/classifier.js (GA rules of hwd_events.json, back-dated revisions), parking from js/live/parking.js
//    (tie-downs, ramp, hangar aprons, helipads, hangared), solid planforms from js/aircraft/ga_dims.js;
//  - D6 scope (tr.scope) and display window (tr.inView: <= 5 NM, <= 3,000 ft AGL); identity with D1 (lookup.js).
// Dropped (SFO only): stands, jet bridges and docking, silent docking, push-back / tow logic, the flysfo plan, routes,
// liveries, the 4-runway airliner phase machine (airLogic / groundLogic, LIFTOFF_KT, the 40-kt rule), inAirport, GEOID_M.
//
// Node-pure (fork map 2.0): imports geo.js, the P3 modules and nothing that touches the DOM or WebGL at module scope.
import { wgs84ToWorld, FT, RWY_ENDS, thrDispM } from '../geo.js';
import { PhaseClassifier, PHASES, RULES as CR, towerStatus } from './classifier.js';
import { identity, isVehicle } from './lookup.js';
// (round 8, item 3: the dims record with the detailed model's own gear, length and span where a type has a model, so that what the engine and js/live/ground.js keep clear is the body that is drawn)
import { MODELS, modelDims, fleetEntry } from '../aircraft/models.js';
import { pavedWith, bodyOf, overlaps, samples } from './ground.js';
import { PARK_RULES } from './parking.js';
import { drawnGrass } from './paving.js';
import { polyOf, polyAt, polyAtSmooth, filletPath, drivePath, dubinsCSC, straightenJogs, shortcutS, smoothPath, evenStart, profilePath, profAt, geoHermite, hermiteMaxCurv, turnFlight, climbTurn, straightHermite, smoothHeights } from './motion.js';

export const DELAY_MS = 3000;                 // initial live display delay
export const DELAY_MIN = 1500, DELAY_MAX = 65000;   // live: adapted to the report ages, up to the relay's poll period (fork map 2.7)
const KT = 1852 / 3600, NM = 1852, D2R = Math.PI / 180, GRAV = 9.81;
const DR_MAX_S = 5;                           // dead reckoning past the newest fix (constant turn), sfo3d
const DR_STOP_TAU_S = 3;                      // then the ground body stops smoothly (sfo3d DRG: tau 3 s)
const CUT_S = 0.4;                            // fade out / in of a re-placement (sfo3d)
const HOLE_S = CR.HOLE_S;                     // s: a gap longer than this between fixes is a polling hole (derive.py)
const ROUTE_MIN_M = 12;                       // m: a ground hole shorter than this is interpolated directly [inf]
const ROUTE_RATIO = 1.8, ROUTE_EXTRA_M = 80;  // a taxi-graph route is used when <= 1.8 x the chord + 80 m [inf]
const TAXI_MAX_KT = 30;                       // the route's mean speed must not exceed this (GA taxi <= ~20 kt) [inf]
const STALL_CATCH_S = 60;   // s of a stalled frame caught up by sub-stepping (review round 3) [inf: > the 28-s stall measured]
const STALE_AIR_MS = 60000, MOVING_LOST_MS = 45000, VEH_KEEP_MS = 120000, PARK_KEEP_MS = 8 * 3600e3;   // sfo3d values
// fix round 2 (review round 2, finding 2): a ground aircraft whose signal ends is KEPT where it was last placed (stale,
// 'No signal', inferred) - also on a taxiway, a taxilane or a run-up pad - and fades out only after this long without a
// report [inf]; it used to fade out at once off aprons and reappear minutes later where it had stood
const LOST_KEEP_MS = 30 * 60000;
// report latency: the relay sends a position up to seen_pos old (adsb.lol / readsb README-json.md); a ground track is
// declared silent only when the display is this far past its newest fix AND no report arrived for MOVING_LOST_MS plus
// this allowance [inf: the latencies seen in the recordings reach ~25 s]
const LATENCY_ALLOW_MS = 30000;
const REACQ_PARK_M = 15;                      // a parked aircraft heard again within this of its pose has not moved (sfo3d)
const VIEW_NM = 5, VIEW_FT = 3000, VIEW_HYST = 1.1;     // D6 display window, with 10 % hysteresis [inf]
const PAVED_NEAR_M = 8;                       // m: GNSS error of a ground fix (NACp 9-10 EPU < 10-30 m [verify]) [inf]
const SIM_NM = 7;                             // bodies are simulated within this (a track entering the view is already moving)
// fix round 1 (docs/phase2_run.md section 6) [inf, all design values]:
const TAXI_V = 10.3;                          // m/s (20 kt): speed cap of a planned taxi path (GA taxi ~5-20 kt)
const TAXI_V_FAST = 12.9;                     // m/s (25 kt): the cap tried when a hole cannot be taxied at TAXI_V
const TAXI_TYP = 4.5;                         // m/s (~9 kt): a planned path is not driven slower than this; spare time is a stop
const FILLET_M = 20;                          // m: corner radius of a planned taxi path where the pavement allows (halved down to 1 m; runway exits are paved for ~25-30 m radii) [inf]
const CATCH_MS = 3;                           // m/s: a lagging ground body may run this much faster than its target, no more
const TAXI_BODY_MAX = 12.9;                   // m/s (25 kt): a taxiing body (not on a roll) never runs faster than this
const ERR_G = 150, ERR_ROLL = 400, ERR_AIR = 250, ERR_AIR_V = 8;   // m, m, m, s: re-placement thresholds (air: max(250, 8 s x v))
const JUMP_G_M = 10;                          // m: a ground target that moves farther than this in one step jumped (re-placed)
const AIR_HIDE_S = 20;                        // s: an airborne track dead-reckoned longer than this fades out (live mode)
const GROUND_VIEW_M = 3000;                   // m: ground bodies farther than this from the ARP are not drawn (no pavement model: OAK)
const SLOW_FRAC = 0.45;                       // a fixed-wing fix below 0.45 x its ACD approach speed is on the ground [inf]
const HELD_H_FT = 250;                        // ft: one airborne-by-altitude fix of a slow aircraft after a ground fix is held on the ground
// type speeds [inf]: lift-off groundspeed VLOF = 0.85 x the FAA ACD approach speed (Approach_Speed_knot, the AAC speed,
// defined as 1.3 x the stall speed in landing configuration [recalled, verify]; so VLOF ~ 1.1 Vso); touchdown 0.95 x;
// the slowest drawn airborne speed 0.7 x (~0.9 Vso in still air - a headwind lowers the groundspeed). Class defaults (kt)
// where the ACD has no row.
const VAPP_DEF = { jet: 120, turboprop: 85, twin: 80, default: 62 };
// take-off performance (review round 3, M3: a reconstructed take-off rolls at a type-appropriate acceleration - the class
// table of fix round 2 (2.5-4.5 m/s2) drew a 175-m 'jet' roll for an SF50 whose AFM ground roll is 2,036 ft). The drawn roll
// accelerates at the constant mean rate a = VR^2 / (2 x roll) that gives the ground roll below at the rotation speed VR
// (sea level, ISA, calm, maximum weight; the field is at 52 ft). climb: m/s, the initial climb of a reconstructed take-off
// (never steeper than the class vertical-speed limit LIM.airVs). Each row says its basis.
const PERF_CLS = {
  single_hw: { roll: 290, climb: 3.7, basis: 'C172S POH: 960 ft ground roll (SL, 15 C, 2,550 lb), 730 ft/min climb [recalled, not re-read: inf]' },
  single_lw: { roll: 300, climb: 3.5, basis: 'PA-28 / SR2x singles ~1,000 ft ground roll [inf]' },
  twin: { roll: 340, climb: 6.0, basis: 'light piston twins ~1,100 ft ground roll [inf]' },
  turboprop: { roll: 450, climb: 7.0, basis: 'single turboprops (PC-12 / TBM class) ~1,500 ft ground roll [inf: no POH read]' },
  turboprop_twin: { roll: 600, climb: 8.0, basis: 'King Air 200 class ~2,000 ft ground roll [inf]' },
  jet: { roll: 750, climb: 10, basis: 'light jets (Citation / Phenom 100 class) ~2,500 ft ground roll [inf]' },
  jet_biz: { roll: 1000, climb: 12, basis: 'business jets ~3,300 ft ground roll [inf]' },
  jet_airliner: { roll: 1700, climb: 12, basis: 'airliners [inf]' },
  heli: { roll: 0, climb: 4, basis: 'not used (helicopters lift off vertically)' },
  other: { roll: 250, climb: 3.0, basis: 'gliders / ultralights / unknown: single-like [inf]' },
};
const PERF_TYPE = {
  SF50: { roll: 621, vr_kt: 85, climb: 9.6, basis: 'Cirrus SF50 AFM P/N 31452-001 Rev 4 (tools/models/sf50/SF50_FACTS.md S5): take-off ground roll 2,036 ft at SL ISA, 6,000 lb, flaps 50 % (sec. 5; 1,483-2,231 ft over 5,000-6,000 lb and -20 to +20 C); normal take-off "VR ... 80-90 KIAS" (sec. 4; 85 used); take-off rate of climb 1,892 ft/min at SL 10 C 6,000 lb (sec. 5) [obs; the mid VR and the weight are inf]' },
};
const SPD = new WeakMap();
function speedsOf(T) {
  if (T && SPD.has(T)) return SPD.get(T);
  const va = (T && T.vapp_kt) || VAPP_DEF[T && T.cls] || VAPP_DEF.default;
  const ty = T && PERF_TYPE[T.icao || T.type || ''];
  const pc = !T ? PERF_CLS.other : T.cls === 'jet' ? (T.sub === 'biz' ? PERF_CLS.jet_biz : T.sub === 'airliner' ? PERF_CLS.jet_airliner : PERF_CLS.jet) : T.cls === 'turboprop' && T.sub === 'twin' ? PERF_CLS.turboprop_twin : PERF_CLS[T.cls] || PERF_CLS.other;
  const vr = ty && ty.vr_kt ? ty.vr_kt * KT : 0.85 * va * KT, roll = ty ? ty.roll : pc.roll;
  const S = { vapp: va * KT, vr, vtd: Math.max(0.95 * va * KT, vr * 1.05), vmin: 0.7 * va * KT, src: T && T.vapp_kt ? 'FAA ACD approach speed x factor [inf]' : 'class default [inf]',
    roll, accTO: roll > 0 ? vr * vr / (2 * roll) : 2, climb: ty ? ty.climb : pc.climb, perf: (ty || pc).basis };
  if (T) SPD.set(T, S);
  return S;
}
// (round 8, item 3) the largest pitch (rad) at which a model's tail stays clear of the ground, its main wheels hM metres up: the point { d, h } (m behind the main wheels, m above their contact)
// that touches first, measured from the model (frame.tail of its registry entry), less TAIL_MARGIN; null for a type without that point [inf: 0.5 deg]
const TAIL_MARGIN = 0.5;
export function tailLimit(T, hM = 0) {
  const m = T && T.type && (MODELS[T.type] || fleetEntry(T.type)), q = T && (T.tail || (m && m.frame && m.frame.tail)); if (!q || !(q.d > 0) || !(q.h > 0)) return null;
  return Math.atan2(q.h + Math.max(0, hM), q.d) - TAIL_MARGIN * D2R;
}
// (round 5 iteration 2, G4) the largest mean take-off-roll acceleration a FORCED take-off plan of decision (e) may draw for a type: the class
// limit LIM.rollAcc, capped by the weight (FAA ACD MTOW) for jets and heavier turboprops - jets <= 10,000 kg 2.5, <= 20,000 kg 2.1, heavier
// (large-cabin business jets) 1.8 m/s2; turboprops > 5,700 kg 3.0 m/s2. The class limit of 4.5 m/s2 let a large-cabin business jet roll
// 0 -> 118 kt in 13 s over ~410 m (weekend case J); such an aircraft needs well over 1 km and 30-40 s [inf: a large-cabin jet's ~1,000-1,200 m
// ground roll at VR ~120-130 kt is a mean 1.7-2.2 m/s2, recalled, not read; the SF50 AFM roll is 1.54 m/s2 at MTOW (PERF_TYPE)]. Forced plans
// of aircraft that WERE rolling keep their own rungs (<= 1.3 x the table) and are capped by it too
// (never below the type's own table roll acceleration speedsOf().accTO, which is within its limits by definition)
function rollLimOf(T) {
  const base = LIM.rollAcc[T && T.cls] || 2.5, m = T && T.mtow_kg, tab = T ? speedsOf(T).accTO : 0;
  if (!T || !(m > 0)) return Math.max(base, tab);
  if (T.cls === 'jet') return Math.max(tab, Math.min(base, m <= 10000 ? 2.5 : m <= 20000 ? 2.1 : 1.8));
  if (T.cls === 'turboprop' && m > 5700) return Math.max(tab, Math.min(base, 3.0));
  return Math.max(base, tab);
}
export { speedsOf, PERF_CLS, PERF_TYPE, rollLimOf };
export const STORE_KEY = 'hwdlive.parked.v1';
// kinematic limits [inf: typical GA handling, not measured; tools/traffic reports what the drawn motion does]
const LIM = {
  taxiAcc: 1.2, taxiDec: 2.0, latGround: 2.0, wGround: 25, wPivot: 20,      // m/s2, m/s2, m/s2 lateral, deg/s, deg/s at rest
  rollAcc: { single_hw: 2.5, single_lw: 2.5, twin: 3.0, turboprop: 3.5, jet: 4.5, heli: 2.0, glider: 2.0, ultralight: 2.0, unknown: 2.5 },
  rollDec: 3.5, airAcc: 4.5, airAccGA: 6.0,   // airAccGA: lateral 6 m/s2 = 31 deg bank, GA pattern turns (fix round 1) [inf]
  airAccMax: 9.8,                             // 45 deg bank: only where the data path itself turns that hard (fix round 2) [inf]
  airVAcc: 2.5, airVs: { jet: 25, turboprop: 15, default: 12 }, bankMax: 35,   // vs m/s: 4,900 / 2,950 / 2,360 ft/min
};
// (round 4, E7) drawn attitude per class [inf]: app = the nose-up pitch on a 3-deg approach at the approach speed; rot = the lift-off
// attitude (rotation) and the minimum attitude of the initial climb; climbMax = the highest climb attitude drawn; flare = the
// attitude at the touchdown. Typical light-aircraft values recalled from flight training material (lift-off / initial climb
// ~7-10 deg nose up, touchdown on the main wheels ~4-7 deg, approach ~0-3 deg) - not read from a POH / AFM of any type: inf
const ATT_CLS = {
  single_hw: { app: 1.5, rot: 8, climbMax: 11, flare: 6 }, single_lw: { app: 1.5, rot: 8, climbMax: 11, flare: 6 },
  twin: { app: 1.5, rot: 8, climbMax: 11, flare: 5.5 }, turboprop: { app: 1.0, rot: 8.5, climbMax: 12, flare: 5 },
  turboprop_twin: { app: 1.0, rot: 8.5, climbMax: 12, flare: 5 }, jet: { app: 2.0, rot: 9, climbMax: 13, flare: 5 },
  jet_biz: { app: 2.5, rot: 10, climbMax: 15, flare: 5 }, jet_airliner: { app: 2.5, rot: 9, climbMax: 15, flare: 5.5 },
  other: { app: 1.5, rot: 8, climbMax: 11, flare: 6 },
};
const attOf = (T) => !T ? ATT_CLS.other : T.cls === 'jet' ? (T.sub === 'biz' ? ATT_CLS.jet_biz : T.sub === 'airliner' ? ATT_CLS.jet_airliner : ATT_CLS.jet) : T.cls === 'turboprop' && T.sub === 'twin' ? ATT_CLS.turboprop_twin : ATT_CLS[T.cls] || ATT_CLS.other;
const SOFT_HD = 20;           // deg: at the waiting start of a cleaned path the body pivots in place only for more than this; less is steered as it moves off [inf] (round 7)
const REST_LOCK_M = 3.0;      // m: a resting body keeps its pose while its rest target stays this close (2 x a 1.5-m GA fix error) [inf]
// (round 4, E1) unseen touch-and-go roll: braking rungs, the highest roll speed between braking and re-acceleration (x VR), and the
// longest time a fixed-wing body is drawn on the ground at >= 0.9 VR (gate ground_fast_roll_frames) [inf]
const TG_BRAKE = [2.0, 1.5, 2.5], TG_VM_MAX = 0.75, TG_VM_HI = 0.88, TG_HOLD_S = 3, FAST_ROLL_S = 8;
// (round 4 iteration 2, F5) and at most SLOW_FAST_S at >= SLOW_FAST_K x VR (the type's): reconstructed touch-and-go and landing rolls held
// 18-42 kt for 8-22 s - a weekday single 'case T2' rolled 22 s at a constant 41.7 kt, just under the 0.9-VR gate [inf]
const SLOW_FAST_K = 0.75, SLOW_FAST_S = 12;
// (round 4, E1) airborne speed changes of a fixed-wing body: <= AIR_ACC_K x the type's take-off acceleration (speedsOf accTO) gained,
// <= max(AIR_DEC_MIN, that) lost per second; a reconstructed climb-out (take-off, touch-and-go) accelerates at <= AIR_ACC_K x accTO [inf]
const AIR_ACC_K = 1.15, AIR_DEC_MIN = 1.5, CLIMB_DEC = 1.0;   // (round 10) CLIMB_DEC m/s2: the most a climb-out slows down, about what raising the nose by 6 deg does [inf]
const FAST_AIR_K = 1.1;        // (round 4, E4) an accelerating fixed-wing 'ground' fix this many x VR is flying [inf]
// (round 4 iteration 2, F1 / F4) a reconstructed climb-out (take-off, touch-and-go) is rejected when it banks more than LOW_BANK_DEG below
// LOW_BANK_FT above the ground - the limit rising linearly to BANK_HI_DEG (LIM.bankMax, 35 deg) at BANK_HI_FT (a crosswind turn of the
// pattern starts around 300-400 ft; a touch-and-go's first fix is often already on crosswind at ~300-350 ft) - (a 35-deg turn through 180 deg at 29-49 ft over the grass was drawn for a weekend single 'case W1'), when it
// climbs to min(its fix, LOW_BANK_FT) at less than CLIMB_MIN_K x the type's take-off climb (70 ft/min for 20 s), or when it is flown
// slower than LO_STALL_K x the stall estimate (the ACD approach speed / 1.3; 44-47 kt against 47-48 kt). The take-off is then hidden
// until its first airborne fix (the owner's M3 rule: no plausible climb-out on that runway reaches it) [inf: every value; light-aircraft
// practice recalled, not read from a handbook]
const LOW_BANK_FT = 100, LOW_BANK_DEG = 15, BANK_HI_FT = 300, BANK_HI_DEG = LIM.bankMax, CLIMB_MIN_K = 0.35, CLIMB_TOP_FT = 400, LO_STALL_K = 1.05;
// deg: the bank a reconstructed climb-out may always use below 300 ft - the 15-deg floor of the recheck's suggestion hid 25 take-offs and
// touch-and-goes in the seven windows whose first airborne fix is already on crosswind at 200-400 ft, and left sub-stall low passes in
// place of touch-and-goes; a 35-deg turn at 29-49 ft ('case W1') or a 43-45-deg one at 240-270 ft is still refused [inf]
// BANK_TOL: when no option fits that rule, the plan ladder runs once more with 6 deg of tolerance (a take-off a runway explains is drawn,
// not hidden - the owner's M3 rule; a touch-and-go is not replaced by a sub-stall low pass) [inf]
const BANK_TOL = 6, CLIMB_BANK_MIN = 25, TG_BANK_MIN = 25, CLIMB_MIN_S = 15;
const bankLimAt = (hFt) => LOW_BANK_DEG + (BANK_HI_DEG - LOW_BANK_DEG) * clamp((hFt - LOW_BANK_FT) / (BANK_HI_FT - LOW_BANK_FT), 0, 1);
// (round 4 iteration 2, F3) a fixed-wing body turns about a braked main wheel, never about its own reference point (the main-gear
// midpoint): when it turns faster than its speed allows on a radius of half its track, the reference point moves on that radius
// (PIVOT_V: the reference point's speed in such a pivot, <= 0.5 m/s - the outer wheel at <= 1 m/s; the pivot rate is the lower of
// LIM.wPivot and PIVOT_V / (track / 2)). The displacement is carried as an offset c.po on the trail position; it fades over PO_FADE_M m
// of travel. Bodies stood turning 90-174 deg with 0.00 m of movement [inf: 0.5 m/s, 6 m]
const PIVOT_V = 0.5, PO_FADE_M = 6;
const STOP_LABEL_S = 3;        // (round 4, E7) s still before 'Taxiing' reads 'Stopped' / 'Parked' (was 10 s) [inf]
const STOP_SURE_S = 1;         // (round 7 iteration 3, Q5) s: and at once where the reports show that it stands there for at least 5 s more (staysPut) [inf]
const ROT_S = 2.5;            // s: the take-off rotation ends at the lift-off [inf: ~3 deg/s pitch rate]
const CLIMB_LEVELS_FT = [100, 50];   // (round 6, H5; iteration 2, K5: 100 ft first) ft: a reconstructed climb-out keeps the runway heading at least this high above its lift-off, where a path that does fits [inf]
// (K5) the most bank drawn after a lift-off: 3 deg at the wheels, 5 deg at 60 ft, 15 deg at LIFT_BANK_FT, then free [inf]
const LIFT_BANK_FT = 110, liftBankMax = (hFt) => hFt < 60 ? 3 + 2 * Math.max(0, hFt) / 60 : 5 + 10 * (hFt - 60) / (LIFT_BANK_FT - 60);
const TAN_JUMP_DEG = 6;   // (round 6, H2) deg: a fix whose two Hermite intervals' tangents disagree by more takes one shared tangent [inf]
const A_ROLL0 = 0.5;   // (round 6, H4) m/s2: the least deceleration of a landing roll-out from its touchdown (idle, drag + rolling resistance) [inf]
const MERGE_LD = 2.5, MERGE_S = 15;   // (round 6, H1) s: the merge's pursuit point on the target's way ahead (0.8 x this x the speed, >= 6 m); its longest duration [inf]
const BEHIND_S = 20;           // (round 4) s: the longest a body that touched down ahead of its target rolls on along its own line [inf]
const LINEUP_M = 12;          // (round 4) the nose of a body lining up blends onto the runway heading over its last 12 m [inf]
const PITCH_RATE = 4, ROLL_RATE = 15, PITCH_DN = 5;   // deg/s: the drawn pitch / bank rates; deg: the most nose-down pitch drawn below 1,500 ft [inf]
const FLAPS_TO = 0.4;         // take-off flap fraction of the landing setting [inf]
// (round 4 iteration 2, F2) the line-up of a planned take-off (from the first turn in the last LU_LEN m of the taxi onto the runway to its
// end): corner speeds for LU_LAT lateral and LU_W turn rate, at most LU_V, and a speed that only falls from that turn on (motion.js profilePath
// opt.lu) - case S turned 85 deg onto 28L at 10-14 kt (~2 m/s2 lateral, 23 deg/s) with a speed sawtooth [inf: GA line-up ~5 kt]
// When no take-off option fits the hole with that line-up, the next rung is tried (8 kt / 1.0 m/s2 / 15 deg/s, then 10 kt / 1.5 m/s2 /
// 20 deg/s; the speed still never rises in the line-up); P.lineup records the rung used [inf: the rungs]
// (last rungs: the taxi limits without the line-up cap - 25 kt then no line-up section at all, the round-4 behaviour - so that a hole the
// slower line-ups cannot fit is still planned, never hidden for it: a single's 47-s take-off hole in od3s)
const LU_LEN = 60, LU_RUNGS = [{ v: 3.0, lat: 0.6, w: 12 }, { v: 4.1, lat: 1.0, w: 15 }, { v: 5.1, lat: 1.5, w: 20 }, { v: 12.9, lat: 2.0, w: 25 }, null];
// (round 4 iteration 3, F1) runway roll smoothing of observed ground fixes (rollRunOf): fixes at >= ROLLSM_V m/s, within ROLLSM_ALIGN deg
// of the runway axis; kernel half-width ROLLSM_H s; the blend to the first / last roll fix over ROLLSM_RAMP s [inf]
const ROLLSM_V = 10, ROLLSM_ALIGN = 15, ROLLSM_H = 5, ROLLSM_RAMP = 2.5, ROLLSM_VH = 2.5;
// (round 4 iteration 3, F2) s: the fade-out of an M3 hidden take-off, during which the body keeps its speed and direction [inf]
const HIDE_FADE_S = 1.5, FORCE_V = 8;
// (round 4 iteration 3, F5) s: the lift-off attitude is held this long after a lift-off while the body does not descend, then blended out [inf]
const LO_HOLD_S = 4;
// (round 4 iteration 3, F5) s: the attitude reached after a lift-off is held (within 1 deg) this long while the body does not descend [inf]
const LO_PEAK_S = 3;
// (round 4 iteration 3, F10) the gentle taxi profile (profiled): lateral m/s2, turn rate deg/s, braking m/s2, ramp (apron) speed m/s
// (10 kt) [inf: ~0.1 g lateral and braking, recalled taxi practice]
const TAXI_LAT_G = 1.0, TAXI_W_G = 20, TAXI_DEC_G = 1.5, RAMP_V = 5.14;
// (round 6, H4) m/s2: the roll-out's braking where the hole leaves time for it (~0.2 g, normal braking; the 2.5-3.0 m/s2 limits only where it does not) [inf]
const ROLL_DEC_G = 1.8;
// (round 4 iteration 3, F7) s: the longest steady part of a reconstructed touch-and-go roll in the first planning pass [inf]
const TG_PLATEAU_S = 3, TG_ROLL_S = 3;
// (round 4 iteration 3) s: the longest a reconstructed touch-and-go approach may spend below 15 ft before its touchdown (no float) [inf]
const TG_FLOAT_S = 6;
// (round 4 iteration 3, F1) a planned ground path on a runway is driven above ROLL_YAW_V (m/s) only where it turns at <= ROLL_YAW_W deg/s [inf]
const ROLL_YAW_V = 15, ROLL_YAW_W = 3;
// (round 4 iteration 3, F9) the bank limit of a reconstructed landing approach below LAND_BANK_FT ft (no steep turn onto a short final) [inf]
const LAND_BANK_FT = 200, LAND_BANK_DEG = 15;
// (round 4 iteration 3) deg/s2: the angular acceleration of a pivot at walking speed [inf]
const PIV_ACC = 40;   // FORCE_V m/s: 'rolling' for the forced take-off continuation
// (round 5, V2 / V6) the bank of a gentle climb-out join (traffic.flightCurve / gentleJoin) [inf]
const GENTLE_BANK = 12;
// (round 5, V2 / V6) s: the plan -> fix hand-over blend (target) lasts HO_MIN_S..HO_MAX_S [inf]; deg/s: the drawn roll rate below 200 ft
// AGL (ROLL_RATE_LO, rising to ROLL_RATE at 400 ft) [inf]
const HO_MIN_S = 5, HO_MAX_S = 12, HO_AL_V = 0.6, HO_AL_MAX_S = 90, ROLL_RATE_LO = 4.8, HO_LAT_M = 5, HO_DH = 4, LOWJ_R = 3500, ROLL_LAG_MAX = 8;
// (round 5, V3) taxi smoothing on observed ground fixes (taxiRunOf): m/s, s, s, s, s [inf]
const EVEN_M = 7, EVEN_CORNER_M = 14, ARR_S = 600;   // (round 7 iteration 2, Q7) m: smoothPath's half-width; m: one speed within this of a corner; s after a landing [inf]
// (round 7 iteration 2, Q1) a body turned at rest - pushed or pulled round by its nose wheel, by hand or tug: deg/s, deg/s2, s it then stands before it moves off; the
// smallest turn that is planned so; a resting target closer than STAY_M that is not ahead of the nose (STAY_DEG) is no reason to turn round [inf: all]
const TUG_W = 5, TUG_ACC = 3, TUG_LEAD = 7, TUG_MIN = 12, STAY_M = 8, STAY_DEG = 50;
// (round 10, second look) an aircraft whose signal ended on a taxi lane is pushed back onto a tie-down beside it (Traffic.handBack). s after its last report: of the 43 recorded
// aircraft that were silent on such a lane for more than 5 minutes two taxied on, both within 10; the others were never heard there again; m: this near to the line of the lane; m, deg: the place this near, and its direction this close to the way back [obs: all three from the recorded silences];
// m/s, m/s2, s, m: the pace of a push, how it starts and stops, the rest between the turn and the push, the radius of the turn [inf]
const HAND_WAIT_S = 300, HAND_LANE_M = 3, HAND_M = 13, HAND_DEG = 40, HAND_V = 0.45, HAND_ACC = 0.2, HAND_PAUSE_S = 4, HAND_R = 2;
const GF_ZIG = 30, GF_STEP = 0.4, GF_LEN = 15, GF_SCAT = 12, GF_Q = 0.2, GF_SLOW_V = 3.1, GF_SLOW_Z = 25, GF_SLOW_S = 1.2, GF_SLOW_Q = 0.02;   // (round 7 iteration 2, groundFit) deg; -; m; m; m2/s3; m/s; deg; m; m2/s3 [inf]
const FWD_DEG = 60, FWD_M = 40, FWD_V = 1.5, FWD_CH = 200, FAST_RT = 6.7, APRON_V = 7.7, TD_CLEAR = 3;   // (round 7 iteration 3, Q1: routeFwd, crossApron) deg, m, m/s, m; m/s; m/s (15 kt): the most on an apron or a taxi lane where the time allows; m beside a tie-down [inf]
const LK_D = 2.5, LK_DM = 4.2, LK_OWN = 2, LK_DH = 12, LK_NEED = 6;   // (round 7 iteration 3, Q2: lineLock) m, m, m, deg, deg [inf]
const ROLL_OUT_V = 1.5;   // m/s (ctlGround) [inf]
const ROLL_GAP_M = 25;   // m (ctlGround) [inf]
const BACK_M = 10, DOOR_M = 8;   // m, m (cutBack, parkablePlace) [inf]
const HOP_MIN_M = 5;   // m: two standing reports closer than this are one place (Q2) [inf]
const CREEP_M = 2.5;   // (round 7, creepOf) m
const TSM_V = 1.5, TSM_W = 6, TSM_HC = 4, TSM_VH = 2.0, TSM_RAMP = 3.5, TSM_HANGAR_M = 15;
// (round 5, V6) the bank of a FORCED take-off's climb-out: 15 deg below 100 ft, 20 deg at 300 ft, then up to 30 deg; the turn ladder of its
// join; the speed ratio the forced climb-out may fly over the reported one (FORCE_KMAX); decision (e): recorded packs (display lookahead >=
// REC_LOOK_S) also force a take-off of an aircraft that was not yet rolling, within FORCE_ACC x the class roll limit [inf]
const forcedBankLim = (hFt) => hFt < 100 ? 15 : hFt < 300 ? 15 + 5 * (hFt - 100) / 200 : 30;
const FORCE_BANKS = [[15, 1], [18, 1], [20, 1], [25, 1], [30, 0.6]], FORCE_KMAX = 1.5, REC_LOOK_S = 90, FORCE_DEC = 0.2, TO_OVER_V = 0.25, FORCE_STRAIGHT_S = 13, EARLY_BANK = 15;
// (round 5 iteration 2, G3; round 6, H2) s: the smoothing of the body's own turn rate where it sets the drawn bank, and the half-width of the
// window over which a PLAN's low-height bank is judged (segLowBankDrawn); s: the drawn bank's lag behind that bank; deg: the band around the coordinated bank of the
// body's own turn (smoothed over 0.4 s) that the drawn bank stays in [inf]
const BANK_H = 1.0, BANK_LAG_S = 0.3, BANK_BAND = 9;   // (round 6: 8 -> 9 - the band kept the noise of the body's own heading rate in the bank; 10 and 14 let it leave the turn by > 10 deg)
// (round 6, H2) the drawn bank's window: a Hann-weighted mean of the target's turn rate over +-BANK_W s around now (its own history and the target
// sampled ahead) - pulses shorter than a pilot rolls in and out of are averaged, a turn is rolled into and out of on time [inf: 2.5 s]
const BANK_W = 2.5;
// (round 6, H7) ft; m/s: the dip of a climb-out's target below the body that is not flown as a descent, and the sink rate it is flown at [inf]
const CO_DIP_FT = 20, CO_DIP_VS = 200 * FT / 60;
// (round 6 iteration 2, K3 / K4) the HEIGHT TRACK of a fixed-wing aircraft is fitted through each run of its airborne reports (vertFit, motion.js
// smoothHeights): the standard error of a reported height in 25-ft and in 100-ft units (m), of a reported vertical speed (m/s), and the
// smoothness q (m2/s3) - the heights of one approach read 208, 208, 208, 66, 66 ft while the reported vertical speed stayed at -450 to
// -700 ft/min, and the drawn aircraft levelled off and then dived at -1,400 ft/min [inf: every value]
const VF_SY25 = 12 * FT, VF_SY100 = 35 * FT, VF_SV = 0.6, VF_Q = 0.1, VF_MAX = 80, VF_WIN = 4, VF_JUMP = 60;
// (K8) scatterFit: m: the scatter of a run's positions from which it is fitted; m/s: the standard error of a reported velocity; m2/s3 [inf]
const HF_MED = 5, HF_SV = 1.2, HF_Q = 20;
// (K4) the FLARE of the drawn body: over the last metres above the ground it sinks no faster than FLARE_V + height / FLARE_T (m/s, m, s), whatever
// its target does - 1.1 m/s (217 ft/min) at the wheels, ~3.9 m/s at 24 ft; braked at <= FLARE_A m/s2; FLARE_PITCH deg [inf]
const FLARE_V = 1.1, FLARE_T = 2.6, FLARE_A = 3.5, FLARE_PITCH = 7.5;
const LO_VS_K = 1.25, LO_VS_D = 0.95;   // (K4) -; m/s: the most a body climbs in the first 30 s of a data-following climb-out [inf]
// (round 5 iteration 2, G5) m/s2: the hardest a drawn ground body brakes where its moving target falls back to it at a mode hand-over [inf]
const G_DEC = 3.0;
// (round 5 iteration 3, G2) ground ANTICIPATION: s ahead at which a moving ground body samples its target (up to GA_H_MAX, and no further than
// its braking time + 1.5 s); m/s2: the braking it plans with on a roll (G_DEC) and taxiing (LIM.taxiDec); m: the margin it keeps [inf]
const GA_TAUS = [0.3, 0.6, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8], GA_H_MAX = 8, GA_M = 0.3;
// (round 8, item 2) CORNERS of a ground target's path (cornerScan): ms: the grid it is sampled on; s: how far ahead, and the longest half-window; m/s2: the lateral acceleration its corners
// are rounded for, and the most where the pavement or CS_DEV m (how far the way may pass inside the corner) asks for a tighter turn; deg/s; deg: no more than this is a turn, not a reversal [inf]
const CS_G = 250, CS_H = 8.5, CS_WMAX = 2.75, CS_LAT = 1.8, CS_LATX = 3.0, CS_DEV = 3, CS_W = 20, CS_WX = 25, CS_WB = 29, CS_TURN = 125, RW_SOON_MS = 1200;
// (round 5 iteration 3, G7) m/s (3.9 kt): the slowest cruise a route with spare time is spread to before a stop is put in [inf]
const TAXI_SLOW = 2.0;
// (round 7, N2) deg: a runway exit's lead-off curve starts within this of the way the aircraft rolls [inf]
const EXIT_DEG = 50;
// (round 7, N1 / N3) m: the tightest radius (reference point: main-gear midpoint) a taxiing fixed-wing aircraft turns with under its own power: 1.2 x its wheelbase - a nose
// wheel at 40 deg - at least 4 m; tail-draggers 5 m (one braked wheel) [inf]
// (round 7 iteration 2: >= 5 m for the light ones, whose 4 m are tried last - rTight)
const turnR = (T) => { if (!T || T.gearKind === 'tail') return 5; const r = 1.2 * Math.abs((T.xMain || 0) - (T.xNose || 0)); return r < 4.5 ? 5 : Math.min(r, 18); }, rTight = (T) => T && turnR(T) === 5 ? 4 : null;
export { ATT_CLS };
// (round 6 iteration 2, K8) the plan builders' scratch fields that prebuild() swaps; ms of data past a hole, or ms without a new report, before its plan is built ahead [inf]
const SENSE_S = 3, SENSE_V = 10, SENSE_NX = 1000, TO_DEP_S = 180, AWAY_S = 1.5;   // s, m/s, ms, s, s (senseLabel)
const NOSE_EDGE = 0.5;   // m (profiled) [inf]
const HELI_DEC = 1.0, HELI_TD_V = 1.0;   // m/s2, m/s: how a helicopter slows to a report on the ground, and the speed at which it sets down where it stands (target0) [inf]
const LINE_ACROSS = 60, LINE_LOW = 152, FINAL_BANK = 10;   // m, m, deg (lineCurve, lineFinal)
const EVEN_A0 = 0.25, EVEN_A = 0.5;   // (round 10) m/s2: no ramp of evenRamps() is gentler than the first; no last one steeper than the second where the first ramp can take the rest [inf]
// (round 10, planLanding) kt: the most the speed of a planned approach changes within 6 s below 100 ft before other ways to plan it are tried; those ways - up: the touchdown of a touch-and-go is not given the speed of the
// report on the runway after it; k: a touchdown at this part of the usual speed; fast: from a report below 100 ft at no less than 0.9 x its speed, however slowly the type is taken to touch down; how many touchdown points each of them tries [inf]
const SURGE_KT = 6, FINAL_ALTS = [{ fast: true }, { up: true }, { up: true, k: 0.93 }, { up: true, k: 0.86 }, {}], ALT_TRIES = 12;
const PRE_CTX = ['_forceTO', '_forceAny', '_early', '_luRung', '_bankTol', '_tkMemo', '_fcMemo', '_forceCost', '_why', '_taWhy', '_taCls', '_tgStrictP', '_peekKeys'], PRE_AFTER_MS = 15000, PRE_QUIET_MS = 6000;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const D_OK = (c) => [c.x, c.z, c.y, c.vx, c.vz].every(Number.isFinite);
const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const hvR = (h) => [Math.sin(h), -Math.cos(h)];            // radians -> world (x, z)
const bearR = (x, z) => Math.atan2(x, -z);                 // world (x, z) -> radians
const toDeg = (r) => ((r / D2R) % 360 + 360) % 360;
const median = (a) => { if (!a.length) return null; const s = a.slice().sort((p, q) => p - q); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const circMedianDeg = (hs) => { if (!hs.length) return null; let sx = 0, sz = 0; for (const h of hs) { sx += Math.sin(h * D2R); sz += Math.cos(h * D2R); } const m = Math.atan2(sx, sz) / D2R; return ((m + median(hs.map(h => ((h - m + 540) % 360) - 180))) % 360 + 360) % 360; };
// the tangent of a path at a report between two of them close together: its reported velocity v, or the chord's (kx, kz; speed ks) where the two are farther apart than max(3 m/s, 0.35 x the chord's speed).
// (round 10) From 0.85 to 1.15 of that limit the one goes over into the other: it was one or the other, and 0.1 m in the place of a report, which came from the height of the ground under it, took 5 m/s off a
// climbing single for half a second [inf]
const tanSoft = (v, kx, kz, ks) => { const w = clamp((Math.hypot(v[0] - kx, v[1] - kz) / Math.max(3, 0.35 * ks) - 0.85) / 0.3, 0, 1); return [v[0] + (kx - v[0]) * w, v[1] + (kz - v[1]) * w]; };
// runs a generator to its end (the sliced plan builders, Traffic.prebuild): -> its return value
const drain = (G) => { let r = G.next(); while (!r.done) r = G.next(); return r.value; };
function inRing(r, x, z) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }

// ---------------------------------------------------------------- taxi network: map matching, paved test, routing
export class TaxiNet {
  constructor(G, site = null) {
    this.ok = !!(G && G.edges && G.edges.length); if (!this.ok) return;
    this.hw = G.halfWidth || 5.33; this.ways = G.ways || []; this.C = 40; this.grid = new Map();
    this.E = G.edges.map(e => { const dx = e[2] - e[0], dz = e[3] - e[1], L = Math.hypot(dx, dz) || 1e-6; return { x0: e[0], z0: e[1], x1: e[2], z1: e[3], ux: dx / L, uz: dz / L, L, w: e[4], rw: (this.ways[e[4]] || {}).kind === 'runway' }; });
    this.E.forEach((e, i) => { const n = Math.ceil(e.L / 10); for (let k = 0; k <= n; k++) { const x = e.x0 + (e.x1 - e.x0) * k / n, z = e.z0 + (e.z1 - e.z0) * k / n; const key = Math.floor(x / this.C) + ',' + Math.floor(z / this.C); let s = this.grid.get(key); if (!s) this.grid.set(key, s = new Set()); s.add(i); } });
    this.aprons = (G.aprons || []).map(r => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } return { r, bb: [x0, z0, x1, z1] }; });
    // routing graph (hwd-taxigraph/1 nodes + links); air links (helicopter-only connectors) are kept apart
    this.nodes = G.nodes || []; this.links = (G.links || []).map((l, i) => {
      const pts = l.pts && l.pts.length >= 2 ? l.pts : [[this.nodes[l.a].x, this.nodes[l.a].z], [this.nodes[l.b].x, this.nodes[l.b].z]];
      const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const way = this.ways[l.way] || {};
      return { i, a: l.a, b: l.b, pts, cum, len: cum[cum.length - 1], air: !!l.air, runway: l.runway || null, maxSpan: way.max_span_m ?? null, way: l.way, alongRwy: way.kind === 'runway' };
    });
    this.adj = this.nodes.map(() => []); for (const L of this.links) { this.adj[L.a].push(L); this.adj[L.b].push(L); }
    // (iteration 3 of review round 3, F5) building clearance of every link: the smallest distance, either side of its line, to a
    // building / hangar footprint (site.building, 1-m raster), sampled every 2 m, searched out to 25 m. A route for an aircraft
    // whose half span (+ 1 m) is wider than that is penalised (dijkstra, projLinks: + 400 m), so a C172 no longer taxis along an
    // apron connector whose line passes 3 m from a T-hangar row with its wings through the footprint; a link the aircraft cannot
    // avoid is still used [inf: 2 m, 25 m, 1 m, 400 m]
    if (site && site.building) for (const L of this.links) { let clr = 25;
      for (let k = 1; k < L.pts.length && clr > 0; k++) { const a = L.pts[k - 1], b = L.pts[k], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-9, nx = -dz / l, nz = dx / l, n = Math.max(1, Math.ceil(l / 2));
        for (let q = 0; q <= n && clr > 0; q++) { const x = a[0] + dx * q / n, z = a[1] + dz * q / n;
          for (const sd of [1, -1]) for (let d = 0; d < clr; d += 0.5) if (site.building(x + nx * d * sd, z + nz * d * sd)) { clr = d; break; } } }
      L.clr = clr; }
    this.holds = G.holds || [];
    this.LC = 30; this.lgrid = new Map();
    for (const L of this.links) for (let k = 1; k < L.pts.length; k++) { const a = L.pts[k - 1], b = L.pts[k]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
      for (let q = 0; q <= n; q++) { const x = a[0] + (b[0] - a[0]) * q / n, z = a[1] + (b[1] - a[1]) * q / n; const key = Math.floor(x / this.LC) + ',' + Math.floor(z / this.LC); let s = this.lgrid.get(key); if (!s) this.lgrid.set(key, s = []); if (!s.length || s[s.length - 1][0] !== L.i || s[s.length - 1][1] !== k) s.push([L.i, k]); } }
    this.routes = 0; this.routeFails = 0;
  }
  tight(L, opt) { return opt.span && L.clr != null && opt.span / 2 + 1 > L.clr ? 400 : 0; }   // wings would reach a building (F5)
  cand(x, z) { const out = new Set(); const i = Math.floor(x / this.C), j = Math.floor(z / this.C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const s = this.grid.get((i + a) + ',' + (j + b)); if (s) for (const k of s) out.add(k); } return out; }
  proj(e, x, z) { const u = clamp((x - e.x0) * e.ux + (z - e.z0) * e.uz, 0, e.L); const px = e.x0 + e.ux * u, pz = e.z0 + e.uz * u; return { px, pz, d: Math.hypot(x - px, z - pz), u }; }
  // best centreline segment for a moving aircraft (h: radians or null): lateral distance + heading agreement (either way) +
  // continuity with the previously matched way (sfo3d one-step Viterbi)
  match(x, z, h, prevWay, maxD = 10, maxDh = 35 * D2R) {
    if (!this.ok) return null; let best = null, bs = 1e9;
    for (const k of this.cand(x, z)) {
      const e = this.E[k]; const p = this.proj(e, x, z); if (p.d > maxD) continue;
      let dh = 0; if (h != null) { const eh = bearR(e.ux, e.uz); dh = Math.min(Math.abs(wrapPi(h - eh)), Math.abs(wrapPi(h - eh - Math.PI))); if (dh > maxDh) continue; }
      const s = (p.d / 4) ** 2 + (dh / (12 * D2R)) ** 2 + (prevWay != null && e.w !== prevWay ? 0.6 : 0);
      if (s < bs) { bs = s; best = { ...p, e, k, way: e.w, ux: e.ux, uz: e.uz }; }
    }
    return best;
  }
  inApron(x, z) { for (const a of this.aprons) { if (x < a.bb[0] || x > a.bb[2] || z < a.bb[1] || z > a.bb[3]) continue; if (inRing(a.r, x, z)) return true; } return false; }
  paved(x, z) { if (!this.ok) return false; for (const k of this.cand(x, z)) { const e = this.E[k]; const p = this.proj(e, x, z); if (p.d < (e.rw ? 23 : this.hw)) return true; } return this.inApron(x, z); }
  // projection of (x, z) on the routing links: [{L, s (arc position), d, ux, uz}] best first
  projLinks(x, z, h = null, opt = {}) {
    const out = []; const seen = new Map(); const i0 = Math.floor(x / this.LC), j0 = Math.floor(z / this.LC);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const s = this.lgrid.get((i0 + a) + ',' + (j0 + b)); if (!s) continue;
      for (const [li, k] of s) {
        const L = this.links[li]; if (L.air && !opt.air) continue; if (opt.span && L.maxSpan != null && opt.span > L.maxSpan) continue;
        const p = L.pts[k - 1], q = L.pts[k], dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1e-9;
        const u = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / l2, 0, 1); const px = p[0] + dx * u, pz = p[1] + dz * u, d = Math.hypot(x - px, z - pz);
        const sc = d + (h != null ? 6 * Math.min(Math.abs(wrapPi(h - bearR(dx, dz))), Math.abs(wrapPi(h - bearR(dx, dz) - Math.PI))) : 0) + this.tight(L, opt) * 0.05;
        const prev = seen.get(li); if (prev && prev.sc <= sc) continue;
        const l = Math.sqrt(l2); seen.set(li, { L, s: L.cum[k - 1] + u * l, d, sc, ux: dx / l, uz: dz / l, px, pz });
      } }
    for (const v of seen.values()) out.push(v);
    return out.sort((p, q) => p.sc - q.sc).slice(0, 4);
  }
  // out-and-back spurs of a route (fix round 2): where the graph's nodes at a crossing are offset along a runway or a
  // taxiway, the shortest path runs 30-45 m past the crossing and turns round (a 180-deg pivot, ~9 s of dwell); a stretch
  // that returns within 15 m of where it left, after more than 2.5 x that distance + 20 m, is cut short when the shortcut
  // is on the taxi pavement [inf]
  despur(P) {
    // micro-reversals: a vertex where the route doubles back (> 150 deg) next to a segment shorter than 8 m (two link ends a
    // metre apart) would be a stop-and-pivot in the speed profile - the vertex is dropped
    for (let k = 1; k < P.length - 1; k++) {
      const a = P[k - 1], b = P[k], c = P[k + 1], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
      if (Math.min(l1, l2) < 8 && Math.abs(wrapPi(bearR(c[0] - b[0], c[1] - b[1]) - bearR(b[0] - a[0], b[1] - a[1]))) > 150 * D2R) { P.splice(k, 1); k = Math.max(0, k - 2); this.spurs = (this.spurs || 0) + 1; }
    }
    for (let i = 0; i < P.length - 2; i++) {
      let cum = 0, cut = -1;
      for (let j = i + 1; j < P.length && cum < 160; j++) { cum += Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]); const d = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]);
        if (j > i + 1 && d < 15 && cum > 2.5 * d + 20) cut = j; }
      if (cut < 0) continue;
      const A = P[i], B = P[cut], L = Math.hypot(B[0] - A[0], B[1] - A[1]); let ok = true;
      for (let q = 1; q < Math.max(2, Math.ceil(L / 2)); q++) { const u = q / Math.max(2, Math.ceil(L / 2)); if (!this.paved(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u)) { ok = false; break; } }
      if (ok) { P.splice(i + 1, cut - i - 1); this.spurs = (this.spurs || 0) + 1; }
    }
    return P;
  }
  // ---- runway exits (review round 3, M1 / M2): graph nodes on runway r's centreline (taxigraph node kind 'runway') with a
  // link that is not a runway link - the junctions of the exit / crossing taxiways - as { n, al, x, z, out: [links] } by along
  // position; and the path from such a node out along one of its links until an aircraft of length Lm standing there is clear
  // of the runway: its tail past the runway holding position (the hold bars of data/hwd_taxigraph.json on runway r: median
  // centreline distance 39 m for 10L/28R, 61 m for 10R/28L [obs]), 38 m where r has none [inf: AC 150/5300-13B Table 3-2,
  // 125 ft for small aircraft - recalled]
  exitsOf(r) {
    this._ex = this._ex || new Map(); if (this._ex.has(r.id)) return this._ex.get(r.id);
    const out = [];
    this.nodes.forEach((N, n) => {
      if (N.runway && N.runway !== r.id) return;
      const px = N.x - r.origin[0], pz = N.z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1];
      if (Math.abs(ac) > Math.min(6, r.halfWidth) || al < -5 || al > r.length + 5) return;
      // (links of taxiway / connector ways, also where they lie on the runway pavement - the graph flags those 'runway')
      const ls = this.adj[n].filter(L => !L.air && !L.alongRwy);
      // (round 7, N2) cos: each link's direction over its first 10 m against the runway's own (al increasing): +1 = a lead-off curve for a roll toward increasing al
      const cos = ls.map(L => { const e = this.sub(L, L.a === n ? 0 : L.len, L.a === n ? Math.min(10, L.len) : Math.max(0, L.len - 10)), q = e[e.length - 1], dx = q[0] - N.x, dz = q[1] - N.z; return (dx * r.dir[0] + dz * r.dir[1]) / (Math.hypot(dx, dz) || 1e-9); });
      if (ls.length) out.push({ n, al, x: N.x, z: N.z, out: ls, cos });
    });
    out.sort((p, q) => p.al - q.al); this._ex.set(r.id, out); return out;
  }
  // (round 7, N2) the exits a roll in direction sgn (+1: al increasing) turns off by, nearest first, with only the links it can take: lead-off curves that start within
  // EXIT_DEG of the way it rolls (tier 0) and square taxiways, up to 100 deg (tier 1) - never a curve painted for traffic rolling the other way: a light
  // single stopped on 28R, looped right round to such a curve and swung back out of it
  exitsFor(r, sgn) {
    const k = r.id + sgn; this._exF = this._exF || new Map(); if (this._exF.has(k)) return this._exF.get(k);
    const out = []; for (const e of this.exitsOf(r)) for (const [tier, c1, c0] of [[0, 2, Math.cos(EXIT_DEG * D2R)], [1, Math.cos(EXIT_DEG * D2R), Math.cos(100 * D2R)]]) {
      const ls = e.out.filter((L, i) => e.cos[i] * sgn < c1 && e.cos[i] * sgn >= c0); if (ls.length) out.push({ ...e, out: ls, tier, first: new Set(ls.map(L => L.i)) }); }
    out.sort((p, q) => (p.al - q.al) * sgn || p.tier - q.tier); this._exF.set(k, out); return out;
  }
  holdDist(r) { if (!this._hd) this._hd = new Map(); if (!this._hd.has(r.id)) { const H = (this.holds || []).filter(h => h.runway === r.id).map(h => h.cl_dist_m).filter(Number.isFinite).sort((p, q) => p - q); this._hd.set(r.id, H.length ? H[H.length >> 1] : 38); } return this._hd.get(r.id); }
  exitPath(r, ex, L, Lm) {
    const acOf = (p) => Math.abs((p[0] - r.origin[0]) * r.right[0] + (p[1] - r.origin[1]) * r.right[1]);
    const clear = this.holdDist(r) + 0.6 * Lm;
    const pts = [[ex.x, ex.z]]; let n = ex.n, link = L, seen = new Set([n]);
    for (let k = 0; k < 6 && link; k++) {
      const fwd = link.a === n, P = fwd ? link.pts : link.pts.slice().reverse();
      for (let q = 1; q < P.length; q++) {
        const A = pts[pts.length - 1], B = P[q], dA = acOf(A), dB = acOf(B);
        if (dB >= clear) { const u = dB > dA ? clamp((clear - dA) / (dB - dA), 0, 1) : 1; pts.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u]); return pts; }
        pts.push(B);
      }
      n = fwd ? link.b : link.a; if (seen.has(n)) return null; seen.add(n);
      // on: the link from the far node that leads furthest from the runway (not a runway link)
      let best = null, bd = -1; for (const L2 of this.adj[n]) { if (L2 === link || L2.air || L2.alongRwy) continue; const far = L2.a === n ? L2.pts[L2.pts.length - 1] : L2.pts[0]; const d = acOf(far); if (d > bd) { bd = d; best = L2; } }
      if (!best || bd <= acOf(pts[pts.length - 1]) + 1) return pts.length > 1 && acOf(pts[pts.length - 1]) > r.halfWidth + 10 ? pts : null;
      link = best;
    }
    return null;
  }
  // shortest path between two nodes (Dijkstra; 742 nodes): -> { nodes, len, pts } | null   (fork map 2.7 net.route)
  route(from, to, opt = {}) { const r = this.dijkstra([[from, 0, null]], new Map([[to, 0]]), opt); return r ? { nodes: r.nodes, len: r.len, pts: r.pts } : null; }
  dijkstra(starts, goals, opt) {
    const N = this.nodes.length, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), via = new Array(N).fill(null);
    const heap = []; const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const t = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
    for (const [n, d] of starts) if (d < dist[n]) { dist[n] = d; push(d, n); }
    let best = null;
    while (heap.length) {
      const [d, n] = pop(); if (d > dist[n]) continue; if (best && d >= best.len) break;
      if (goals.has(n)) { const tot = d + goals.get(n); if (!best || tot < best.len) best = { node: n, len: tot }; }
      for (const L of this.adj[n]) {
        if (L.air && !opt.air) continue; if (opt.span && L.maxSpan != null && opt.span > L.maxSpan) continue;
        if (opt.first && n === opt.firstN && !opt.first.has(L.i)) continue;   // (round 7, N2: the links a roll leaves its runway by)
        // runways only when needed [inf]; (review round 3, M2) opt.noRunway: never along a runway (x 8 - crossing one is a taxiway
        // link through its centreline node, not a runway link)
        const m = L.a === n ? L.b : L.a, nd = d + L.len * (L.alongRwy && opt.noRunway ? 8 : 1) + (L.runway && !opt.runway ? 40 : 0) + (opt.block ? opt.block(L) : 0) + this.tight(L, opt);
        if (nd < dist[m]) { dist[m] = nd; prev[m] = n; via[m] = L; push(nd, m); }
      }
    }
    if (!best) return null;
    const nodes = []; const ls = []; for (let n = best.node; n >= 0; n = prev[n]) { nodes.push(n); if (via[n]) ls.push(via[n]); }
    nodes.reverse(); ls.reverse();
    const pts = [[this.nodes[nodes[0]].x, this.nodes[nodes[0]].z]];
    for (let k = 0; k < ls.length; k++) { const L = ls[k]; const fwd = L.a === nodes[k]; const P = fwd ? L.pts : L.pts.slice().reverse(); for (let q = 1; q < P.length; q++) pts.push(P[q]); }
    return { nodes, len: best.len, pts, end: best.node };
  }
  // a taxi route from graph node n to the world position (x1, z1) (review round 3: exit routes) -> { pts, cum, len } | null
  routeFrom(n, x1, z1, h1, opt = {}) {
    const B = this.projLinks(x1, z1, h1, opt).filter(b => b.d <= 40); if (!B.length) return null; let best = null;
    for (const b of B.slice(0, 2)) {
      const goals = new Map([[b.L.a, b.s], [b.L.b, b.L.len - b.s]]), g = this.dijkstra([[n, 0]], goals, opt); if (!g) continue;
      const tail = this.sub(b.L, g.end === b.L.a ? 0 : b.L.len, b.s), pts = g.pts.concat(tail.slice(1), [[x1, z1]]);
      if (!best || g.len + b.d < best.c) best = { pts, c: g.len + b.d };
    }
    if (!best) return null;
    const P = [best.pts[0]]; for (const p of best.pts.slice(1)) if (Math.hypot(p[0] - P[P.length - 1][0], p[1] - P[P.length - 1][1]) > 0.05) P.push(p);
    this.despur(P); const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
    return { pts: P, cum, len: cum[cum.length - 1] };
  }
  // sub-polyline of link L from arc s0 to s1 (either direction)
  sub(L, s0, s1) {
    const at = (s) => { let k = 1; while (k < L.cum.length - 1 && L.cum[k] < s) k++; const a = L.pts[k - 1], b = L.pts[k], l = L.cum[k] - L.cum[k - 1] || 1e-9, u = clamp((s - L.cum[k - 1]) / l, 0, 1); return [[a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], k]; };
    const [p0, k0] = at(s0), [p1, k1] = at(s1); const out = [p0];
    if (s1 >= s0) for (let k = k0; k < k1; k++) out.push(L.pts[k]); else for (let k = k0 - 1; k >= k1; k--) out.push(L.pts[k]);
    out.push(p1); return out;
  }
  // (round 7 iteration 3, Q1) a route for an aircraft already TAXIING along h0: it leaves along its line in the direction it moves and takes no link that turns more than FWD_DEG off the way it
  // arrives there (a branch painted for the other direction, or straight back), within its first FWD_M m; later such a turn costs 60 m. Dijkstra over directed links -> { pts, len } | null [inf]
  routeFwd(x0, z0, h0, x1, z1, h1, opt = {}) {
    if (!this.ok || !this.links.length) return null; const N = this.links.length, A = this.projLinks(x0, z0, h0, opt).filter(a => a.d <= 15), B = this.projLinks(x1, z1, h1, opt).filter(b => b.d <= 40).slice(0, 3); if (!A.length || !B.length) return null;
    if (!this._ldir) this._ldir = this.links.map(L => { const h = (s0, s1) => { const e = this.sub(L, s0, s1), q = e[e.length - 1]; return bearR(q[0] - e[0][0], q[1] - e[0][1]); }, d = Math.min(8, L.len); return [h(0, d), h(L.len - d, L.len)]; });   // direction at its start and its end, a -> b
    const dirIn = (l, f) => f ? this._ldir[l][0] : wrapPi(this._ldir[l][1] + Math.PI), dirOut = (l, f) => f ? this._ldir[l][1] : wrapPi(this._ldir[l][0] + Math.PI); let best = null;
    for (const a of A.slice(0, 2)) { const f0 = Math.cos(bearR(a.ux, a.uz) - h0) >= 0 ? 1 : 0; if (Math.abs(Math.cos(bearR(a.ux, a.uz) - h0)) < 0.5) continue;
      const dist = new Float64Array(2 * N).fill(Infinity), run = new Float64Array(2 * N), prev = new Int32Array(2 * N).fill(-1), done = new Uint8Array(2 * N), s0 = 2 * a.L.i + f0, Q = [[f0 ? a.L.len - a.s : a.s, s0]]; dist[s0] = run[s0] = Q[0][0];
      const goal = (st) => { let g = Infinity, gb = null; for (const b of B) if (st >> 1 === b.L.i) { const c = (st & 1 ? b.s : b.L.len - b.s) + b.d; if (c < g) { g = c; gb = b; } } return [g, gb]; };
      for (const b of B) if (b.L === a.L && (b.s - a.s) * (f0 ? 1 : -1) > 2) { const pts = [[x0, z0], ...this.sub(a.L, a.s, b.s), [x1, z1]], len = Math.abs(b.s - a.s) + a.d + b.d; if (!best || len < best.len) best = { pts, len }; }
      while (Q.length) { let k = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[k][0]) k = i; const [d, st] = Q[k]; Q[k] = Q[Q.length - 1]; Q.pop(); if (done[st]) continue; done[st] = 1; if (d > (best ? best.len : 1500)) break;
        const L = this.links[st >> 1], n = st & 1 ? L.b : L.a, hi = dirOut(st >> 1, st & 1);
        for (const M of this.adj[n]) { if (M === L || M.air || (opt.span && M.maxSpan != null && opt.span > M.maxSpan) || (M.alongRwy && !opt.runway)) continue; const f = M.a === n ? 1 : 0, t = 2 * M.i + f, tn = Math.abs(wrapPi(dirIn(M.i, f) - hi)); if (tn > FWD_DEG * D2R && run[st] < FWD_M) continue;
          const pen = (tn > FWD_DEG * D2R ? 60 : 0) + (M.runway && !opt.runway ? 40 : 0) + (opt.block ? opt.block(M) : 0) + this.tight(M, opt), [g, gb] = goal(t);
          if (g < Infinity && d + pen + g + a.d < (best ? best.len : Infinity)) { const ls = [t]; for (let q = st; q >= 0; q = prev[q]) ls.push(q); ls.reverse(); let pts = [[x0, z0], ...this.sub(a.L, a.s, f0 ? a.L.len : 0)];
            for (const q of ls.slice(1, -1)) { const l = this.links[q >> 1]; pts = pts.concat((q & 1 ? l.pts : l.pts.slice().reverse()).slice(1)); } pts = pts.concat(this.sub(gb.L, f ? 0 : gb.L.len, gb.s).slice(1), [[x1, z1]]); best = { pts, len: d + pen + g + a.d }; }
          const nd = d + M.len + pen; if (nd < dist[t]) { dist[t] = nd; run[t] = run[st] + M.len; prev[t] = st; Q.push([nd, t]); } } } }
    if (!best) return null; const P = [best.pts[0]]; for (const p of best.pts.slice(1)) if (Math.hypot(p[0] - P[P.length - 1][0], p[1] - P[P.length - 1][1]) > 0.05) P.push(p); if (P.length < 2) return null;
    const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); return { pts: P, cum, len: cum[cum.length - 1] };
  }
  // a taxi route between two world positions with headings (radians or null) -> { pts, len } | null
  routeXY(x0, z0, h0, x1, z1, h1, opt = {}) {
    if (!this.ok || !this.links.length) return null;
    const A = this.projLinks(x0, z0, h0, opt), B = this.projLinks(x1, z1, h1, opt);
    if (!A.length || !B.length) { this.routeFails++; return null; }
    let best = null;
    for (const a of A.slice(0, 2)) for (const b of B.slice(0, 2)) {
      if (a.d > (opt.far ? 60 : 40) || b.d > (opt.far ? 60 : 40)) continue;
      let r;
      if (a.L === b.L) { const P = this.sub(a.L, a.s, b.s); r = { pts: P, len: Math.abs(b.s - a.s) }; }
      else {
        const starts = [[a.L.a, a.s], [a.L.b, a.L.len - a.s]];
        const goals = new Map([[b.L.a, b.s], [b.L.b, b.L.len - b.s]]);
        const g = this.dijkstra(starts, goals, opt); if (!g) continue;
        const n0 = g.nodes[0], n1 = g.end;
        const head = this.sub(a.L, a.s, n0 === a.L.a ? 0 : a.L.len), tail = this.sub(b.L, n1 === b.L.a ? 0 : b.L.len, b.s);
        r = { pts: head.concat(g.pts.slice(1), tail.slice(1)), len: g.len };
      }
      const pts = [[x0, z0], ...r.pts, [x1, z1]];
      // reversal penalty: the route starts against the aircraft's heading / ends against its heading [inf]
      // (review round 3: and the obstacle penalty of the start / end links themselves, opt.block)
      let cost = r.len + a.d + b.d + (opt.block ? opt.block(a.L) + (b.L !== a.L ? opt.block(b.L) : 0) : 0);
      // (fix round 2: the direction over the first / last 15 m of the route, not of its first 1-2-m segment - a route that
      // stepped forward 1 m and then doubled back escaped the penalty and a jet turned round instead of taxiing to the end)
      const along = (P, k0, step, dist) => { let d = 0, k = k0; while (k + step >= 0 && k + step < P.length && d < dist) { d += Math.hypot(P[k + step][0] - P[k][0], P[k + step][1] - P[k][1]); k += step; } return k; };
      const k15 = pts.length > 2 ? along(pts, 1, 1, 15) : 1, d0 = pts.length > 2 && k15 !== 1 ? bearR(pts[k15][0] - pts[1][0], pts[k15][1] - pts[1][1]) : null;
      if (h0 != null && d0 != null && Math.abs(wrapPi(d0 - h0)) > 100 * D2R) cost += 60 + 40 * (opt.v0 || 0);   // a moving aircraft does not turn round at once (fix round 1: +40 m per m/s)
      const m = pts.length, kE = m > 2 ? along(pts, m - 2, -1, 15) : m - 2, d1 = m > 2 && kE !== m - 2 ? bearR(pts[m - 2][0] - pts[kE][0], pts[m - 2][1] - pts[kE][1]) : null;
      if (h1 != null && d1 != null && (opt.v1 || 0) > 1 && Math.abs(wrapPi(d1 - h1)) > 100 * D2R) cost += 60 + 40 * (opt.v1 || 0);
      if (!best || cost < best.cost) best = { pts, len: r.len + a.d + b.d, cost };
    }
    if (!best) { this.routeFails++; return null; }
    // clean: drop consecutive duplicates; cumulative length
    const P = [best.pts[0]]; for (const p of best.pts.slice(1)) if (Math.hypot(p[0] - P[P.length - 1][0], p[1] - P[P.length - 1][1]) > 0.05) P.push(p);
    this.despur(P);
    const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
    this.routes++;
    return { pts: P, cum, len: cum[cum.length - 1] };
  }
}

// a flight path re-timed (review round 3): the path of C (anything with .at(t) over [0, D]) flown in D seconds starting at
// speed s0, ramping at <= acc to one cruise speed vc that makes the length fit, and - when s1 is given - ramping from vc to s1 at
// <= acc before the end (no speed step where the next segment starts). (iteration 2, F9: the final blend used to take a fixed
// min(0.25 D, 6) s - 2.7-6 m/s2 after a 1.5-2 m/s2 roll; its ramp is now limited like the first.) When the two ramps do not fit
// in D they are compressed and a1 / a2 report the accelerations that would need (the caller rejects them) -> { at(t), len, vc,
// a1, a2 }
// (round 6, H2: lin - after the first ramp the speed goes on changing evenly to s1 at the end, instead of one steady speed and a last ramp: a forced
// climb-out ran 99 kt and then 99 -> 117 kt in its last 5 s)
// (round 10: dec - the last ramp, where it slows down, at that gentler rate as far as the time allows, at acc where it does not; acc0 - the first ramp at that rate, or as slowly as the last one leaves it time for)
function retimePath(C, D, s0, acc, s1 = null, lin = false, dec = acc, acc0 = acc) {
  const N = 96, pts = []; for (let j = 0; j <= N; j++) { const q = C.at(D * j / N); pts.push([q.x, q.z]); }
  const R = polyOf(pts), L = R.len;
  let parts2 = null; const parts = (vc) => { if (parts2) return parts2(vc); let t1 = Math.abs(vc - s0) / acc0, t2 = s1 != null ? Math.abs(s1 - vc) / acc : 0; if (dec < acc && s1 != null && vc > s1) t2 = clamp(D - t1, t2, (vc - s1) / dec); if (acc0 < acc) t1 = Math.min(t1, Math.max(D - t2, Math.abs(vc - s0) / acc)); if (t1 + t2 > D) { const f = D / (t1 + t2); t1 *= f; t2 *= f; } return [t1, t2]; };
  const lenOf = (vc) => { const [t1, t2] = parts(vc); return [(s0 + vc) / 2 * t1 + vc * (D - t1 - t2) + (s1 != null ? (vc + s1) / 2 * t2 : 0), t1, t2]; };
  if (lin && s1 != null) { parts2 = (vc) => { const t1 = Math.min(0.8 * D, Math.abs(vc - s0) / acc); return [t1, D - t1]; }; }
  // (round 10: C.ramps - the two ramps and the steady speed of evenRamps(), taken as they are)
  const ev = C.ramps; if (ev) parts2 = (vc) => [Math.abs(vc - s0) / ev.a1, Math.abs(s1 - vc) / ev.a2];
  let vc = ev ? ev.vc : L / D; for (let it = 0; it < 60 && !ev; it++) { const [len, t1, t2] = lenOf(vc); vc += (L - len) / Math.max(1, D - 0.5 * t1 - 0.5 * t2); }
  const [Ltot, t1, t2] = lenOf(vc), a1 = t1 > 1e-6 ? (vc - s0) / t1 : 0, a2 = t2 > 1e-6 ? ((s1 ?? vc) - vc) / t2 : 0, tB = D - t2;
  const at = (t) => { const tt = clamp(t, 0, D); let sA, v;
    if (tt <= t1) { sA = s0 * tt + 0.5 * a1 * tt * tt; v = s0 + a1 * tt; }
    else if (tt <= tB) { sA = (s0 + vc) / 2 * t1 + vc * (tt - t1); v = vc; }
    else { const u = tt - tB; sA = (s0 + vc) / 2 * t1 + vc * (tB - t1) + vc * u + 0.5 * a2 * u * u; v = vc + a2 * u; }
    // (round 5 iteration 3, G3) a path that can be evaluated along its own arc length (motion.js turnFlight / straightHermite atS) is re-timed
    // ALONG IT, not along the resampled polyline: the resampled points lie on the chords of a Dubins arc drawn in 5-deg steps (66 m at a 760-m
    // radius), and every resampled segment that straddled a vertex turned while the others did not - a forced climb-out's target turned
    // 1.3 -> 4.3 -> 5.5 -> 1.3 deg/s about once a second, and its body banked 13 <-> 22 deg (14 bank_rock_episodes in the weekend window). The
    // plan validators keep reading atRaw (the resampled segments), so no plan choice changes
    const p = C.atS ? C.atS(sA * (C.len || L) / Math.max(1e-6, Ltot)) : polyAtSmooth(R, sA * L / Math.max(1e-6, Ltot)); return { x: p.x, z: p.z, vx: p.ux * v, vz: p.uz * v, s: sA, v }; };
  // (round 5 iteration 2: atRaw - the segment direction, as before polyAtSmooth: the plan validators' bank checks read it)
  const atRaw = (t) => { const q = at(t), p = polyAt(R, q.s * L / Math.max(1e-6, Ltot)); return { ...q, vx: p.ux * q.v, vz: p.uz * q.v }; };
  return { at, atRaw, len: L, vc, a1, a2, dubins: C.dubins, k: C.k };
}

// (round 10, T-189) the gentlest change of speed on a way of length L flown in D s, from s0 to s1: a ramp to one steady speed vc and a ramp to s1, both with the smallest acceleration that fits. vc lies between s0
// and s1 where the mean speed does. Where the mean is lower than both it lies below them, down to lo and no further, where it is higher than both above them, and the ramps begin at EVEN_A, so that it strays no more than it must.
// Where even ramps would be steeper than EVEN_A, the first one, high above the ground, takes the greater part (up to aMax) and the last one only what is left -> { a1, a2, vc } | null (nothing within aMax fits)
function evenRamps(L, D, s0, s1, lo, aMax) {
  const vm = L / D, mn = Math.min(s0, s1), mx = Math.max(s0, s1), A = vm < mn ? Math.min(lo, vm) : mn, B = vm > mx ? Math.max(1.08 * mx, 1.02 * vm) : mx;
  const fit = (a1, a2) => { const w = 1 / a1 + 1 / a2, m = s0 / a1 + s1 / a2, vl = (m - D) / w, vu = (m + D) / w, F = (v) => v * D + (s0 - v) * Math.abs(s0 - v) / (2 * a1) + (s1 - v) * Math.abs(s1 - v) / (2 * a2) - L;
    let p = vl < mn ? Math.max(A, vl) : A, q = vu > mx ? Math.min(B, vu) : B; if (!(p <= q)) return null; for (let k = 0; k < 40; k++) { const v = (p + q) / 2; if (F(v) < 0) p = v; else q = v; }
    const v = (p + q) / 2; return Math.abs(F(v)) < 0.5 && Math.abs(s0 - v) / a1 + Math.abs(s1 - v) / a2 <= D + 1e-6 ? { a1, a2, vc: v } : null; };
  const least = (f, x0) => { let q = f(aMax), p = x0; if (!q) return null; const e = f(p); if (e) return e; let h = aMax; for (let k = 0; k < 24; k++) { const x = (p + h) / 2, g = f(x); if (g) { q = g; h = x; } else p = x; } return q; };
  const E = least((a) => fit(a, a), Math.min(vm < mn || vm > mx ? EVEN_A : EVEN_A0, aMax)); if (!E || E.a2 <= EVEN_A) return E;
  const Q = least((a) => fit(aMax, a), Math.min(EVEN_A, aMax)); return Q ? least((a) => fit(a, Q.a2), Q.a2) || Q : E;
}

// a vertical profile across a recorder hole (iteration 2 of review round 3): from the vertical speed v0 at the first fix, a ramp
// at <= A m/s2 to one steady vertical speed vc that makes the height change fit, and a ramp to v1 at the second fix. The cubic
// Hermite it replaces peaks at 1.5 x the mean rate when both fixes report a level-ish climb - C172s were drawn climbing out at
// 1,600-2,300 ft/min between fixes that reported 500-900 [inf: A = 1 m/s2] -> { vc, t1, t2, a1, a2, y0, v0, D }
function vTrap(y0, y1, v0, v1, D, A = 1.0) {
  const dY = y1 - y0;
  const parts = (vc) => { let t1 = Math.abs(vc - v0) / A, t2 = Math.abs(vc - v1) / A; if (t1 + t2 > D) { const f = D / (t1 + t2); t1 *= f; t2 *= f; } return [t1, t2]; };
  const lenOf = (vc) => { const [t1, t2] = parts(vc); return [(v0 + vc) / 2 * t1 + vc * (D - t1 - t2) + (vc + v1) / 2 * t2, t1, t2]; };
  let vc = dY / Math.max(0.5, D); for (let it = 0; it < 60; it++) { const [len, t1, t2] = lenOf(vc); vc += (dY - len) / Math.max(1, D - 0.5 * t1 - 0.5 * t2); }
  const [t1, t2] = parts(vc);
  return { vc, t1, t2, a1: t1 > 1e-6 ? (vc - v0) / t1 : 0, a2: t2 > 1e-6 ? (v1 - vc) / t2 : 0, y0, v0, D };
}
function vTrapAt(P, tau) {
  const t = clamp(tau, 0, P.D), tB = P.D - P.t2;
  if (t <= P.t1) return { y: P.y0 + P.v0 * t + 0.5 * P.a1 * t * t, vy: P.v0 + P.a1 * t };
  const y1 = P.y0 + (P.v0 + P.vc) / 2 * P.t1;
  if (t <= tB) return { y: y1 + P.vc * (t - P.t1), vy: P.vc };
  const u = t - tB; return { y: y1 + P.vc * (tB - P.t1) + P.vc * u + 0.5 * P.a2 * u * u, vy: P.vc + P.a2 * u };
}

// the vertical profile of an approach to a touchdown (iteration 2 of review round 3): from the reported vertical speed into one
// steady glide over <= 4 s, the glide, and a flare to vy1 over the last <= 5 s (constant vertical accelerations). The cubic
// Hermite of fix round 3 dived early at the fix's -512 ft/min and then dragged in flat - 34 ft up 330 m before the threshold,
// over the approach apron [inf: 4 s, 5 s] -> { y, vy }
function glideY(S, tau, D) {
  const tb = Math.min(4, 0.2 * D), tf = Math.min(5, 0.25 * D), v0 = S.vy0, v1 = S.vy1, dY = S.y1 - S.y0;
  const g = (dY - (v0 * tb + v1 * tf) / 2) / Math.max(0.5, D - (tb + tf) / 2);
  if (tau <= tb) { const a = (g - v0) / Math.max(1e-3, tb); return { y: S.y0 + v0 * tau + 0.5 * a * tau * tau, vy: v0 + a * tau }; }
  const yb = S.y0 + (v0 + g) / 2 * tb, tm = D - tf;
  if (tau <= tm) return { y: yb + g * (tau - tb), vy: g };
  const ym = yb + g * (tm - tb), a = (v1 - g) / Math.max(1e-3, tf), u = tau - tm; return { y: ym + g * u + 0.5 * a * u * u, vy: g + a * u };
}

// a landing roll of length d from v0 to v1 that must take T s, longer than its natural 2 d / (v0 + v1) (review round 3):
// a full stop (aUp = 0) brakes to v1 early - at the deceleration a (<= aMax) that makes the time fit - and rolls on at v1;
// a touch-and-go (aUp > 0) brakes at aMax to a lower vm, rolls at vm and accelerates at aUp back to v1 -> [{ s0, v0, acc,
// dt }] | null when no such roll fits
function rollParts(d, v0, v1, T, aUp, aMax) {
  if (aUp > 0) {
    const build = (vm) => { const a = aMax, tA = Math.max(0, (v0 - vm) / a), sA = (v0 + vm) / 2 * tA, tC = Math.max(0, (v1 - vm) / aUp), sC = (vm + v1) / 2 * tC, sB = d - sA - sC; if (sB < 0) return null;
      return { T: tA + sB / Math.max(0.1, vm) + tC, parts: [{ s0: 0, v0, acc: -a, dt: tA }, { s0: sA, v0: vm, acc: 0, dt: sB / Math.max(0.1, vm) }, { s0: sA + sB, v0: vm, acc: aUp, dt: tC }] }; };
    let lo = 2.5, hi = Math.min(v0, v1), best = null;
    for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2, B = build(m); if (!B || B.T > T) lo = m; else { hi = m; best = B; } }
    return best ? best.parts.filter(q => q.dt > 0.01) : null;
  }
  if (!(v1 > 0.5) || v1 >= v0) return null;
  // (review round 3) less time than one constant deceleration over d takes: hold v0, then brake to v1 (it used to return that
  // slower deceleration anyway - the roll ended ~50 m short of the fix and the body jumped)
  if (T < 2 * d / (v0 + v1)) {
    const build2 = (a) => { const tB = (v0 - v1) / a, sB = (v0 + v1) / 2 * tB, sA = d - sB; if (sA < 0) return null; return { T: sA / v0 + tB, parts: [{ s0: 0, v0, acc: 0, dt: sA / v0 }, { s0: sA, v0, acc: -a, dt: tB }] }; };
    const Bx = build2(aMax); if (!Bx || Bx.T > T) return null;          // even the latest, hardest braking takes longer
    let lo = 0.05, hi = aMax; for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2, B = build2(m); if (!B || B.T > T) lo = m; else hi = m; }
    const B = build2(hi); return B ? B.parts.filter(q => q.dt > 0.01) : null;
  }
  const build = (a) => { const tA = (v0 - v1) / a, sA = (v0 + v1) / 2 * tA, sB = d - sA; if (sB < 0) return null; return { T: tA + sB / v1, parts: [{ s0: 0, v0, acc: -a, dt: tA }, { s0: sA, v0: v1, acc: 0, dt: sB / v1 }] }; };
  const Bm = build(aMax); if (!Bm || Bm.T < T) return null;           // even the hardest braking cannot take that long
  let lo = 0.05, hi = aMax; for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2, B = build(m); if (!B || B.T < T) lo = m; else hi = m; }
  const B = build(hi); return B && Math.abs(B.T - T) < 0.5 ? B.parts.filter(q => q.dt > 0.01) : null;
}

// (round 4, E1) seconds a roll (parts [{v0, acc, dt}]) / a ground profile (motion.js profilePath) spends at or above speed thr
function fastPartsS(parts, thr) { let T = 0; for (const q of parts) { const v1 = q.v0 + q.acc * q.dt;
  if (Math.abs(q.acc) < 1e-9) { if (q.v0 >= thr) T += q.dt; } else if (q.acc < 0) { if (q.v0 >= thr) T += Math.min(q.dt, (q.v0 - thr) / -q.acc); } else if (v1 >= thr) T += q.dt - Math.max(0, (thr - q.v0) / q.acc); } return T; }
function fastProfS(P, thr) { if (!P || !P.v) return 0; let T = 0; for (let i = 1; i < P.n; i++) { const v = 0.5 * (P.v[i - 1] + P.v[i]) * P.scale; if (v >= thr) T += (P.tA[i] - P.tA[i - 1]) / P.scale; } return T; }
// ---------------------------------------------------------------- track
class Track {
  constructor(key) {
    this.key = key; this.fx = []; this.info = {}; this.firstSeen = 0; this.lastFixT = 0; this.lastRecv = 0;
    this.ident = null; this.dims = null; this.phase = 'unknown'; this.phaseInfo = { label: 'Unknown', rwy: null, leg: null, src: null, rule: null, since: 0, provisional: false, tower: null };
    this.scope = 'pending'; this.inView = false; this.park = null; this.stale = false; this.removed = false; this.noData = false; this.vehicle = false; this.hidden = false;
    this.disp = { x: 0, y: 0, z: 0, hdg: 0, pitch: 0, roll: 0, gs: 0, vs: 0, ground: true, valid: false, alpha: 0, gear: 1, flaps: 0, extrap: 0 };
    this.ctl = null; this.physOff = null; this.restPose = null; this.rests = new Map(); this.rejects = 0; this.matchWay = null; this.routeCache = new Map();
  }
  get last() { return this.fx[this.fx.length - 1]; }
}

// time of a way of length d that speeds up to v at a, and slows down so at its end; the way done after t, and the speed then
const trapT = (d, v, a) => d < v * v / a ? 2 * Math.sqrt(d / a) : d / v + v / a;
const trapS = (d, v, a, t) => { const T = trapT(d, v, a), vm = Math.min(v, a * T / 2), tr = vm / a; if (t <= 0) return [0, 0]; if (t >= T) return [d, 0]; return t < tr ? [a * t * t / 2, a * t] : t > T - tr ? [d - a * (T - t) ** 2 / 2, a * (T - t)] : [vm * tr / 2 + vm * (t - tr), vm]; };
// the pose of a push (Traffic.handPlan) t s after its start: { x, z, h, v (backwards), w (rad/s), pv (speed of the point between the main wheels in the turn) }
function handAt(P, t) {
  const U = P.turn, A = P.arc; if (t < U.T) { const [a, w] = trapS(U.a / D2R, TUG_W, TUG_ACC, t), h = U.h + U.sg * a * D2R; return { x: U.x - Math.cos(h) * U.r, z: U.z - Math.sin(h) * U.r, h, v: 0, w: U.sg * w * D2R, pv: w * D2R * Math.abs(U.r) }; }
  const [d, v] = trapS(A.len, HAND_V, HAND_ACC, t - U.T), s = A.len - d, h = A.h + A.k * s, S = Math.abs(A.k) < 1e-6;
  return { x: A.x + (S ? Math.sin(A.h) * s : (Math.cos(A.h) - Math.cos(h)) / A.k), z: A.z - (S ? Math.cos(A.h) * s : (Math.sin(h) - Math.sin(A.h)) / A.k), h, v, w: -A.k * v, pv: 0 };
}

export class Traffic {
  constructor({ airport = null, taxigraph = null, site = null, parking = null, persist = true, delay = DELAY_MS } = {}) {
    this.airport = airport; this.site = site; this.parking = parking; this.persist = persist;
    this.tracks = new Map(); this.events = []; this.onEvent = null; this.net = new TaxiNet(taxigraph, site);
    this.classifier = new PhaseClassifier({ airport, site });
    this.classifier.parkable = (x, z, heli) => this.parkablePlace(x, z, heli);
    this.delay = delay; this.delayTarget = delay; this.adaptDelay = true; this.ages = [];
    this.offset = null; this.dataNow = 0; this.version = 0; this._tgt = {};
    this.counters = { reports: 0, rejects: 0, altRejects: 0, reacquire: 0, cuts: 0, routes: 0, routeFallback: 0, parked: 0, hangared: 0, removed: 0, vehicles: 0 };
    this.groundY = site ? (x, z) => site.groundY(x, z) : () => 11.4;
    this.paved = pavedWith(site); this.drawnGrass = site && site.surface ? drawnGrass(site) : () => false;
    if (persist) this.loadParked();
  }
  displayTime(now) { return now - this.delay; }
  // the type speeds of one track (review round 3): the class / ACD speeds (speedsOf), scaled down when the track has been
  // OBSERVED flying slower than the minimum drawn airborne speed (a groundspeed into a headwind, or an ACD approach speed that
  // does not fit the type: a TF19 reported 48 kt climbing out against an ACD-derived 49-kt minimum and a 59.5-kt VR) - the
  // drawn body then neither outruns the data nor lifts off later than the aircraft did [inf]
  spd(tr) {
    const S = speedsOf(tr && tr.dims); if (!tr || !(tr.vAirMin > 0) || tr.vAirMin >= 1.05 * S.vmin) return S;
    const k = Math.max(0.6, tr.vAirMin / (1.05 * S.vmin)), kq = Math.round(k * 50) / 50;
    if (tr._spd && tr._spdK === kq) return tr._spd;
    tr._spdK = kq; tr._spd = { ...S, vapp: S.vapp * kq, vr: S.vr * kq, vtd: S.vtd * kq, vmin: S.vmin * kq, accTO: S.accTO * kq * kq, src: S.src + '; scaled x' + kq.toFixed(2) + ' to the observed airborne speeds [inf]' };
    return tr._spd;
  }
  pavedNear(x, z, r = PAVED_NEAR_M) { const P = this.paved; if (!this.site) return true; if (P(x, z)) return true; for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (P(x + dx, z + dz)) return true; return false; }
  // replay / pack: display lookahead_s behind, fixed (fork map 2.7)
  // is there pavement half a track and 0.3 m round (x, z), whichever way the aircraft points?
  // (eight points round it: with four, an aircraft on a slanting edge stood with one wheel over it)
  wheelsOn(tr, x, z) { const hw = tr.dims ? tr.dims.track / 2 + 0.3 : 1.5, d = hw * Math.SQRT1_2; return this.paved(x, z) && [[hw, 0], [-hw, 0], [0, hw], [0, -hw], [d, d], [d, -d], [-d, d], [-d, -d]].every(q => this.paved(x + q[0], z + q[1])); }
  setLookahead(s) { this.delay = this.delayTarget = s * 1000; this.adaptDelay = false; }
  event(e) { if (e.key && (e.kind === 'touch_and_go' || e.kind === 'low_pass' || e.type === 'stop_and_go')) { const q = this.tracks.get(e.key); if (q) q.patternT = Math.max(q.patternT || 0, e.t); }
    this.events.push(e); if (this.events.length > 2000) this.events.splice(0, 500); if (this.onEvent) try { this.onEvent(e); } catch (err) { } }

  // ---------------------------------------------------------------- ingest
  ingest(payload, recvNow = Date.now()) {
    const off = recvNow - payload.now;
    // relay clock -> this clock (sfo3d: the minimum of recvNow - now, drifting up slowly). A first payload more than 5 s old is
    // history (the relay's / shim's ?history replay of the last lookahead_s): it says nothing about the clock skew -> 0
    if (this.offset == null) this.offset = Math.abs(off) < 5000 ? off : 0;
    else this.offset = Math.min(this.offset + (recvNow - (this._lastRecv || recvNow)) * 0.002, off);
    this._lastRecv = recvNow; this.dataNow = Math.max(this.dataNow, recvNow);
    if (payload.msg && /restarts/.test(payload.msg)) this.onReplayRestart(recvNow);
    const seen = new Set();
    for (const a of payload.aircraft) {
      if (!a.hex || seen.has(a.hex)) continue; seen.add(a.hex);
      const w = wgs84ToWorld(a.lat, a.lon, 0); const x = w[0], z = w[2];
      if (Math.hypot(x, z) > 30000) continue;
      let tr = this.tracks.get(a.hex);
      const tf = a.t + this.offset;
      if (!tr && recvNow - tf > MOVING_LOST_MS) continue;
      let anc = null;
      if (!tr) { tr = new Track(a.hex); tr.firstSeen = recvNow; this.tracks.set(a.hex, tr); if (this.restoredN && a.ground) this.reconcileRestored(tr, a, x, z); }
      else if (!tr.last || tf > tr.last.t + 20) {
        // a NEW report while the display is already past the newest ground fix (extrapolated stop, or a stale track): the body
        // moves on from where its target is now - a continuation anchor, the start of the next segment (fix round 2; it used to
        // be re-placed with a fade, or faded out at the signal loss and faded in at the new fix)
        anc = this.anchorAt(tr, recvNow, tf);
        if (tr.stale) {
          const P = tr.stalePose || tr.restPose; const gap = recvNow - tr.lastRecv;
          const same = P && a.ground && (a.gs ?? 0) < 3 && Math.hypot(x - P.x, z - P.z) < (tr.handed ? 5 : REACQ_PARK_M);   // (handed: pushed back onto a place by handBack, which was a guess; heard 5 m off it, it is not there [inf])
          tr.stale = false; tr.stalePose = null; tr.staleAir = false; if (tr.hand && tr.ctl) { tr.ctl.v = 0; this.parking.release(tr.key); } tr.hand = null; tr.handT = null; tr.handed = false;
          if (!same) { if (!anc) tr.reacquire = true; this.releasePark(tr, tf, 'moved while silent'); }
          else if (tr.park && tr.park.inside) { tr.park.inside = false; tr.hidden = false; this.event({ t: tf, kind: 'hangar_out', type: 'hangar_out', key: tr.key, rwy: null, spot: tr.park.spotId || null, src: 'inf', rule: 'heard again at its hangar', cls: tr.dims && tr.dims.cls, tower: towerStatus(tf) }); }
          if (gap > 600000 && !anc) tr.reacquire = true;
        }
      }
      this.setInfo(tr, a);
      const L = tr.last;
      if (L && tf <= L.t + 20) { tr.lastRecv = recvNow; continue; }    // same report again / out of order
      if (L && !tr.stale) this.ages.push([recvNow, (recvNow - L.t) / 1000, !L.ground || (L.gs || 0) > 1]);
      if (L && tf - L.t > 90000 && !anc) tr.reacquire = true;            // longer than any polling hole: re-placed (fade)
      const f = this.report(tr, a, x, z, tf);
      if (!f) { tr.lastRecv = recvNow; continue; }
      // (fix round 2: never drop a fix the display still needs - after a long silence the buffer was trimmed under the display
      // time, the target fell back to 'before the first fix' and the aircraft was re-placed)
      tr.fx.push(f); this.vertFit(tr); if (!f.ground && tr.fx.length > 2 && !tr.vehicle && tr.dims && tr.dims.cls !== 'heli') this.loneGround(tr); if (f.ground && tr.fx.length > 2 && !tr.vehicle && tr.dims && tr.dims.cls !== 'heli') this.backStep(tr); const tKeep = recvNow - this.delay - 120000;
      while (tr.fx.length > 2 && (tr.fx.length > 700 || (tr.fx.length > 4 && f.t - tr.fx[0].t > 20 * 60000)) && tr.fx[1].t < tKeep) tr.fx.shift();
      tr.lastFixT = tf; tr.lastRecv = recvNow; this.counters.reports++;
      if (tr.vehicle) { tr.phase = 'vehicle'; f.ph = 'vehicle'; f.pi = { src: 'obs', rule: 'emitter category / type / relay _veh' }; continue; }
      const res = this.classifier.step(tr, f, recvNow);
      for (const e of res.events) this.event(e);
      this.groundFit(tr, this.displayTime(recvNow));
      // a parked aircraft that moves away from its parking pose while transmitting has left it: the spot is free again and
      // the record no longer describes it (fix round 1; it used to be released only by silence or removal)
      if (tr.park && !tr.park.inside && tr.park.pose) { const dp = Math.hypot(f.x - tr.park.pose.x, f.z - tr.park.pose.z); if (dp > REACQ_PARK_M || !f.ground) this.releasePark(tr, f.t, 'left the spot'); }
      // rest poses of the newest still runs now (not lazily at display time): a segment that ends at a still fix then
      // already ends at the pose drawn there (spot pose / median), so arriving at a spot is continuous
      for (let q = Math.max(0, tr.fx.length - 3); q < tr.fx.length; q++) if (tr.fx[q].ground && tr.fx[q].stillRun) this.restOf(tr, tr.fx[q]);
    }
    if (this.adaptDelay) this.adapt(recvNow);
    this.version++;
  }
  // (round 7, N4) the same for a flag between airborne reports, away from HWD (no ground there is drawn): one ground fix at flying speed with airborne ones <= 10 s before and after
  // it is airborne; its height is the line between theirs
  loneGround(tr) {
    const F = tr.fx, n = F[F.length - 1], k = F[F.length - 2], p = F[F.length - 3]; if (n.ground || !k.ground || p.ground || n.t - k.t > 10000 || k.t - p.t > 10000 || Math.hypot(k.x, k.z) < GROUND_VIEW_M || !(k.gsm >= this.spd(tr).vr)) return;
    k.ground = false; k.y = k.yRaw = p.y + (n.y - p.y) * (k.t - p.t) / (n.t - p.t); k.vsm = k.vRaw = null; k.stillRun = null; tr.routeCache.clear(); this.counters.falseGround = (this.counters.falseGround || 0) + 1; this.vertFit(tr);
  }
  // (round 7, N3) a ground fix that lies BEHIND the way the aircraft moves: of three fixes <= 5 s apart, all faster than 2 m/s, the first and the last agree with the
  // reported speed (+-40 %) and the one between them lies outside the stretch between them by more than 3 m along it - a position up to a second old. It is moved to where
  // the reported speed puts it on that stretch: a single turboprop's target stepped 8 m back at 14 kt, and the body turned round for it, 320 deg in 20 s [inf: every limit]
  backStep(tr) {
    const F = tr.fx, n = F[F.length - 1], k = F[F.length - 2], p = F[F.length - 3]; if (![p, k, n].every(f => f.ground && (f.gsm || 0) > 2) || n.t - k.t > 5000 || k.t - p.t > 5000) return;
    const dx = n.px - p.px, dz = n.pz - p.pz, D = Math.hypot(dx, dz), dt = (n.t - p.t) / 1000, v = (p.gsm + k.gsm + n.gsm) / 3; if (!(D > 3) || Math.abs(D / dt - v) > 0.4 * v) return;
    const al = ((k.px - p.px) * dx + (k.pz - p.pz) * dz) / D; if (al > -3 && al < D + 3) return;
    const u = clamp((k.t - p.t) / (n.t - p.t), 0, 1), h = bearR(dx, dz), w = hvR(h);
    k.px = p.px + dx * u; k.pz = p.pz + dz * u; for (const f of [k, n]) { f.dir = h; if (!f.hdReal) f.hd = h; f.vx = w[0] * f.gsm; f.vz = w[1] * f.gsm; f.gf0 = null; } k.backStep = true; this.counters.backStep = (this.counters.backStep || 0) + 1;
  }
  // (round 7 iteration 2, Q2) the drawn places of a run of ground reports (<= HOLE_S apart, at taxi speed) as ONE path. Two things made them zig-zag:
  // - the map matching (report()) moves each report onto the nearest aligned taxi line by itself, less below 4 kt: a single turboprop slowing down for its hold was moved 4.6 m aside
  //   and back within three reports, its reported positions one smooth curve; another report was moved onto the next line. Where the moved places turn more than the reports do
  //   (GF_ZIG), or the offset changes by more than GF_STEP x the distance moved, the offsets of the run are fitted instead: near each one, changing slowly along the way
  //   (least squares, a change of offset over ~GF_LEN m); the runway's axis holds its own, standing reports follow the way in. Every other run keeps its places exactly.
  // - scattered positions (a homebuilt single: 23 m in 1.3 s at 12 kt): where the steps of >= 4 reports exceed what 1.3 x their speeds cover by more than GF_SCAT m in all, the
  //   run is a smoothing spline through them (motion.js smoothHeights on x and z), without snapping.
  // Only reports the display is more than 8 s short of are moved [inf: every limit]
  groundFit(tr, tD) {
    const F = tr.fx, n = F.length, T = tr.dims; if (!T || T.cls === 'heli' || tr.vehicle || n < 2 || !F[n - 1].ground) return;
    const okG = (f) => f.ground && (f.gsm || 0) <= TAXI_BODY_MAX && Math.hypot(f.x, f.z) < GROUND_VIEW_M; let k1 = n - 1, k0 = k1; if (!okG(F[k1])) return;
    while (k0 > 0 && k1 - k0 < 60 && okG(F[k0 - 1]) && F[k0].t - F[k0 - 1].t <= HOLE_S * 1000) k0--; if (k1 === k0) return;
    const free = (f) => f.t > tD + GA_H_MAX * 1000; let nf = 0, mv = false;
    for (let k = k0; k <= k1; k++) { const f = F[k]; if (!f.gf0) f.gf0 = [f.px, f.pz, f.vx, f.vz, f.dir, f.hd]; if (free(f)) { nf++; if (f.gfit) { [f.px, f.pz, f.vx, f.vz, f.dir, f.hd] = f.gf0; f.gfit = false; mv = true; } } }
    if (!nf) return; const R = F.slice(k0, k1 + 1), m = R.length, D = [0];
    let exc = 0; for (let k = 1; k < m; k++) { const d = Math.hypot(R[k].x - R[k - 1].x, R[k].z - R[k - 1].z); D.push(d); exc += Math.max(0, d - 1.3 * Math.max(R[k].gsm, R[k - 1].gsm) * (R[k].t - R[k - 1].t) / 1000 - 2); }
    if (m >= 4 && exc > GF_SCAT && !R.some(f => f.strip && f.gsm > TAXI_V)) {
      const nod = (p) => R.map(f => ({ t: (f.t - R[0].t) / 1000, y: free(f) ? f[p] : f['p' + p], sy: free(f) ? (f.stillRun ? 2 : 8) : 0.3, v: f.stillRun ? 0 : null, sv: 0.3 })), X = smoothHeights(nod('x'), GF_Q), Z = smoothHeights(nod('z'), GF_Q);
      for (let k = 0; k < m; k++) { const f = R[k]; if (!free(f) || f.stillRun || !this.paved(X.y[k], Z.y[k])) continue; f.px = X.y[k]; f.pz = Z.y[k]; const v = Math.hypot(X.v[k], Z.v[k]); if (v > 0.5) { f.dir = bearR(X.v[k], Z.v[k]); if (!f.hdReal) f.hd = f.dir; f.vx = X.v[k] / v * f.gsm; f.vz = Z.v[k] / v * f.gsm; } f.gfit = true; mv = true; }
      this.counters.groundScatter = (this.counters.groundScatter || 0) + 1; }
    else {
      // (a report moved back into line by backStep() has no place of its own: what it was moved to counts)
      const X = R.map(f => f.backStep ? f.px : f.x), Z = R.map(f => f.backStep ? f.pz : f.z), PX = R.map(f => f.px), PZ = R.map(f => f.pz);
      const zig = (P, Q) => { let a = null, h = null, z = 0; for (let k = 0; k < m; k++) { if (R[k].stillRun || !(R[k].gsm > 1)) continue; const b = [P[k], Q[k]]; if (a) { const dx = b[0] - a[0], dz = b[1] - a[1]; if (Math.hypot(dx, dz) < 2) continue; const g = bearR(dx, dz); if (h != null) z += Math.abs(wrapPi(g - h)); h = g; } a = b; } return z; };
      const badFit = () => { let bad = false; for (let k = 1; k < m && !bad; k++) bad = D[k] >= 3.5 && Math.hypot(PX[k] - X[k] - PX[k - 1] + X[k - 1], PZ[k] - Z[k] - PZ[k - 1] + Z[k - 1]) > GF_STEP * D[k];
        // (or a step of the moved places points > 35 deg off the way the reports go there - the chord over >= 5 m of them - and the reports' own step does not: the last metre before a stop)
        for (let k = 1; k < m && !bad; k++) { const sx = PX[k] - PX[k - 1], sz = PZ[k] - PZ[k - 1]; if (Math.hypot(sx, sz) < 0.5 || (R[k].stillRun && R[k - 1].stillRun)) continue; let a = k - 1, b = k; while ((a > 0 || b < m - 1) && Math.hypot(X[b] - X[a], Z[b] - Z[a]) < 5) { if (a > 0) a--; if (b < m - 1) b++; }
          if (Math.hypot(X[b] - X[a], Z[b] - Z[a]) < 5) continue; const g = bearR(X[b] - X[a], Z[b] - Z[a]), rx = X[k] - X[k - 1], rz = Z[k] - Z[k - 1], dv = Math.abs(wrapPi(bearR(sx, sz) - g)), dr = Math.hypot(rx, rz) < 0.3 ? 0 : Math.abs(wrapPi(bearR(rx, rz) - g)); bad = dv > 35 * D2R && dv > dr + 15 * D2R; }
        return bad || zig(PX, PZ) > zig(X, Z) + GF_ZIG * D2R; };
      // (iteration 3, Q2: with the reports of one straight line put on it first (lineLock) - what is left over is fitted to them - or without, whichever turns less in all: a locked stretch in the
      // middle of a run may ask for a sharper way back to the others than the old fit did)
      this.thCheck(tr, R, X, Z, free); const fr = R.map(free), [L0, off] = this.lineLock(tr, R, X, Z, PX, PZ), PX0 = PX.slice(), PZ0 = PZ.slice(), none = new Array(m).fill(null); for (let k = 0; k < m; k++) if (!fr[k]) L0[k] = null;
      const solve = (lk) => { for (let k = 0; k < m; k++) { PX[k] = lk[k] ? lk[k][0] : PX0[k]; PZ[k] = lk[k] ? lk[k][1] : PZ0[k]; } const S = { x: PX.slice(), z: PZ.slice(), lk, fit: badFit() }; if (!S.fit) return S;
        const L = GF_LEN * GF_LEN / 6, w = R.map((f, k) => !fr[k] ? 1e3 : lk[k] ? 50 : f.stillRun ? 0.15 : f.backStep ? 0.05 : f.strip && f.snap != null ? 5 : 1), a = new Array(m), c = D.map(d => L / Math.max(1, d));
        for (let k = 0; k < m; k++) a[k] = w[k] + (k ? c[k] : 0) + (k < m - 1 ? c[k + 1] : 0);
        for (const [V, U, O] of [[PX, X, S.x], [PZ, Z, S.z]]) { const A = a.slice(), b = V.map((v, k) => w[k] * (v - U[k])); for (let k = 1; k < m; k++) { const g = c[k] / A[k - 1]; A[k] -= g * c[k]; b[k] += g * b[k - 1]; } const o = new Array(m); o[m - 1] = b[m - 1] / A[m - 1]; for (let k = m - 2; k >= 0; k--) o[k] = (b[k] + c[k + 1] * o[k + 1]) / A[k]; for (let k = 0; k < m; k++) if (fr[k]) O[k] = U[k] + o[k]; }
        return S; };
      const turns = (S) => { let q = null, h = null, n = 0; for (let k = 0; k < m; k++) { if (q) { const dx = S.x[k] - q[0], dz = S.z[k] - q[1]; if (Math.hypot(dx, dz) < 0.8) continue; const g = bearR(dx, dz); if (h != null) n += Math.abs(wrapPi(g - h)); h = g; } q = [S.x[k], S.z[k]]; } return n; };
      let LK = none; const bad = badFit(); if (off || bad) { let S = solve(none); if (L0.some(Boolean)) { const S1 = solve(L0); if (turns(S1) < turns(S) - 5 * D2R) S = S1; } LK = S.lk;
        R.forEach((f, k) => { if (!fr[k] || !(S.fit || LK[k])) return; f.px = S.x[k]; f.pz = S.z[k]; f.gfit = true; mv = true; if (LK[k] && f.gsm > 0.5) { const v = hvR(LK[k][2]); f.dir = LK[k][2]; if (!f.hdReal) f.hd = f.dir; f.vx = v[0] * f.gsm; f.vz = v[1] * f.gsm; } });
        R.forEach((f, k) => { if (!fr[k] || !(S.fit || LK[k]) || !f.stillRun) return; const o = [S.x[k] - X[k], S.z[k] - Z[k]], P = tr.rests.get(f.stillRun[0]); if (P && !tr.stale && !(P.gfO && Math.hypot(P.gfO[0] - o[0], P.gfO[1] - o[1]) < 0.2)) { tr.rests.delete(f.stillRun[0]); const Q = this.restOf(tr, f); if (Q) Q.gfO = o; } });
        if (S.fit) this.counters.groundSnapFit = (this.counters.groundSnapFit || 0) + 1; if (LK !== none) this.counters.lineLock = (this.counters.lineLock || 0) + 1; }
      // (at a walking pace a report every second or two is off by as much as the aircraft moved: a slow stretch whose steps swing by >= GF_SLOW_Z deg BOTH ways is a smoothing spline of
      // GF_SLOW_S m through them; its ends stay, and a stretch that swings one way only - a real turn - keeps its places)
      for (let i = 0; i < m;) { let j = i; const sl = (f) => (f.gsm || 0) < GF_SLOW_V && !f.strip && !f.stillRun && !LK[R.indexOf(f)]; if (!sl(R[i])) { i++; continue; } while (j + 1 < m && sl(R[j + 1]) && R[j + 1].t - R[j].t < 12000) j++;
        const a = i && R[i].t - R[i - 1].t < 12000 ? i - 1 : i, b = j < m - 1 && R[j + 1].t - R[j].t < 12000 ? j + 1 : j; i = j + 1; if (b - a < 3) continue; let h = null, rt = 0, lt = 0, q = [R[a].px, R[a].pz];
        for (let k = a + 1; k <= b; k++) { const dx = R[k].px - q[0], dz = R[k].pz - q[1]; if (Math.hypot(dx, dz) < 0.8) continue; const g = bearR(dx, dz); if (h != null) { const e = wrapPi(g - h); if (e > 0) rt += e; else lt -= e; } h = g; q = [R[k].px, R[k].pz]; }
        if (Math.min(rt, lt) < GF_SLOW_Z * D2R) continue; const S = R.slice(a, b + 1), end = (k) => k === 0 || k === S.length - 1, nod = (p) => S.map((f, k) => ({ t: (f.t - S[0].t) / 1000, y: f[p], sy: free(f) && !end(k) ? GF_SLOW_S : 0.15, v: f.stillRun ? 0 : null, sv: 0.3 }));
        const X2 = smoothHeights(nod('px'), GF_SLOW_Q), Z2 = smoothHeights(nod('pz'), GF_SLOW_Q); if (S.some((f, k) => free(f) && !this.paved(X2.y[k], Z2.y[k]) && this.paved(f.px, f.pz))) continue;
        S.forEach((f, k) => { if (!free(f) || end(k)) return; f.px = X2.y[k]; f.pz = Z2.y[k]; const v = Math.hypot(X2.v[k], Z2.v[k]); if (v > 0.3) { f.dir = bearR(X2.v[k], Z2.v[k]); if (!f.hdReal) f.hd = f.dir; f.vx = X2.v[k] / v * f.gsm; f.vz = Z2.v[k] / v * f.gsm; } f.gfit = true; mv = true; });
        this.counters.groundSlowFit = (this.counters.groundSlowFit || 0) + 1; } }
    if (mv) tr._tsC = null;
  }
  // (round 7 iteration 3, Q2) reports that belong to ONE straight taxi line - or, off the lines, to one straight way of their own - are drawn on it, the standing ones included. A single on the
  // parallel taxiway, its reports 1-2 m either side of the line with the same track to a degree, wove through them at 13 kt (+-20 deg); at the hold bar its last report before the stop lay
  // 1.3 m beside the line, and the nose swung 37 deg over there and back. From each report at taxi speed next to an aligned line (<= LK_D m, its reported track within LK_DH deg):
  // as many neighbours either way as lie within LK_D m (LK_DM where the way of a taxiing one, reported or by its neighbours, agrees with it) of that straight line, move along it, and where the taxi graph has the line all the way between them. The own way: >= 3 reports
  // whose reported directions agree within LK_DH deg, all within LK_OWN m of the straight line along their mean -> [the place of each report | null, does a drawn step now leave its
  // line by more than LK_NEED deg?]; groundFit uses the places when one does, or when it would fit the run anyway [inf: every limit]
  // the way at report j of a run: from the last one >= 6 m before to the first one >= 6 m after it, >= 12 m in all (rad | null)
  wayAt(X, Z, j) { let a = j, b = j; const n = X.length; while (a > 0 && Math.hypot(X[j] - X[a], Z[j] - Z[a]) < 6) a--; while (b < n - 1 && Math.hypot(X[b] - X[j], Z[b] - Z[j]) < 6) b++; return Math.hypot(X[b] - X[a], Z[b] - Z[a]) >= 12 ? bearR(X[b] - X[a], Z[b] - Z[a]) : null; }
  // (iteration 3, Q2) a true heading > 30 deg off the way of two taxiing reports of the run (> 40 deg off that of one between two others) is not one (as report()'s thOff, which needs two in a row): a single stopping at the hold bar on the
  // taxiway's heading was turned 45 deg on the spot toward it. Not used in the whole run then
  thCheck(tr, R, X, Z, free) {
    if (!R.some(f => f.hdReal && f.th != null)) return; let n = R.some(f => f.thBad) ? 2 : 0; for (let j = 0; j < R.length; j++) { const f = R[j]; if (!f.hdReal || f.th == null || !(f.gsm > 2)) continue; const w = this.wayAt(X, Z, j), e = w != null ? Math.abs(wrapPi(w - f.th * D2R)) : 0; if (e > 30 * D2R) n += e > 40 * D2R && j > 0 && j < R.length - 1 ? 2 : 1; }
    if (n < 2) return; this.counters.thBadRun = (this.counters.thBadRun || 0) + 1;
    for (const f of R) if (f.hdReal && free(f)) { f.thBad = true; f.th = null; f.hdReal = false; f.hd = f.dir; f.gf0 = [f.gf0[0], f.gf0[1], f.gf0[2], f.gf0[3], f.gf0[4], f.dir]; if (f.stillRun && !tr.stale) tr.rests.delete(f.stillRun[0]); }
  }
  lineLock(tr, R, X, Z, PX, PZ) {
    const m = R.length, LK = new Array(m).fill(null); let any = false; if (!this.net.ok) return [LK, false];
    const still = (f) => !!f.stillRun, vT = 2;
    const way = (j) => this.wayAt(X, Z, j), rd = (f) => f.th != null && f.hdReal ? f.hd : f.trk0 != null && f.gsm > 1 ? f.trk0 * D2R : null;
    const spotted = (f) => { if (f.ph === 'parked') return true; const P = f.stillRun ? tr.rests.get(f.stillRun[0]) : null; return !!(P && (P.spot || P.isPark || P.inHangar)); };
    const fits = (L, j, dMax) => { const f = R[j]; if (f.strip && f.snap != null) return null; if (still(f) && spotted(f)) return null; const h = rd(f); if (h != null && Math.abs(wrapPi(h - L.h)) > (f.gsm > vT ? LK_DH : 25) * D2R) return null;
      const dx = X[j] - L.x, dz = Z[j] - L.z, al = dx * L.ux + dz * L.uz, d = Math.abs(dx * -L.uz + dz * L.ux); let dm = dMax; if (dMax === LK_D && f.gsm > vT && d > dMax) { const w = h ?? way(j); if (w != null && Math.abs(wrapPi(w - L.h)) <= (h != null ? LK_DH : LK_DH + 4) * D2R) dm = LK_DM; } return d <= dm ? [L.x + L.ux * al, L.z + L.uz * al, al] : null; };
    const onLine = (L, p, q) => { const D = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(D / 5)); for (let i = 0; i <= n; i++) if (!this.net.match(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n, L.h, null, 0.8, 4 * D2R)) return false; return true; };
    const grow = (L, k, dMax, chk) => { const P = new Array(m).fill(null); P[k] = fits(L, k, dMax); if (!P[k]) return null; let a = k, b = k;
      for (const sg of [-1, 1]) for (let j = k + sg, p = k; j >= 0 && j < m; p = j, j += sg) { let Q = LK[j] ? null : fits(L, j, dMax); if (!Q) break; const bk = (P[p][2] - Q[2]) * sg; if (bk > (R[j].gsm < 1 ? 3 : 1)) break; if (bk > 0 && R[j].gsm < 1) Q = P[p];   // (a standing report does not lie behind the way it came)
        if (chk && !onLine(L, P[p], Q)) break; P[j] = Q; if (sg < 0) a = j; else b = j; } return { P, a, b, L }; };
    const need = (G) => { const h = G.L.h; let e = 0; for (let j = G.a + 1; j <= G.b; j++) { const dx = PX[j] - PX[j - 1], dz = PZ[j] - PZ[j - 1]; if (Math.hypot(dx, dz) >= 0.4 && !(still(R[j]) && still(R[j - 1]))) e = Math.max(e, Math.abs(wrapPi(bearR(dx, dz) - h))); } return e > LK_NEED * D2R; };
    const take = (G) => { const mv = []; for (let j = G.a; j <= G.b; j++) if (R[j].gsm > vT) mv.push(j); if (mv.length < 2 || G.P[G.b][2] - G.P[G.a][2] < 5) return false; for (let j = G.a; j <= G.b; j++) LK[j] = [G.P[j][0], G.P[j][1], G.L.h]; if (need(G)) any = true; return true; };
    for (let k = 0; k < m; k++) { const f = R[k]; if (LK[k] || still(f) || !(f.gsm > vT) || (f.strip && f.snap != null)) continue; const h = rd(f) ?? f.dir, M = this.net.match(X[k], Z[k], h, null, LK_D, LK_DH * D2R); if (!M) continue;
      const sg = Math.cos(bearR(M.ux, M.uz) - h) >= 0 ? 1 : -1, L = { x: M.px, z: M.pz, ux: M.ux * sg, uz: M.uz * sg, h: bearR(M.ux * sg, M.uz * sg) }, G = grow(L, k, LK_D, true); if (G && take(G)) k = G.b; }
    for (let k = 0; k < m; k++) { if (LK[k] || still(R[k]) || rd(R[k]) == null) continue; let b = k, sx = Math.sin(rd(R[k])), sz = -Math.cos(rd(R[k])), x = X[k], z = Z[k], n = 1; const h0 = rd(R[k]);
      while (b + 1 < m && !LK[b + 1] && rd(R[b + 1]) != null && !(R[b + 1].strip && R[b + 1].snap != null) && Math.abs(wrapPi(rd(R[b + 1]) - h0)) <= LK_DH * D2R) { b++; const h = rd(R[b]); sx += Math.sin(h); sz -= Math.cos(h); x += X[b]; z += Z[b]; n++; }
      // (a stretch of a turn is not a straight way: the run ends there, or the aircraft stands or creeps)
      const slow = (j) => j < 0 || j >= m || still(R[j]) || !(R[j].gsm > 1) || rd(R[j]) == null; if (n < 3 || !slow(b + 1) || !slow(k - 1) || Math.abs(wrapPi(rd(R[b]) - h0)) > 8 * D2R) { k = b; continue; } const l = Math.hypot(sx, sz) || 1, L = { x: x / n, z: z / n, ux: sx / l, uz: sz / l, h: bearR(sx, sz) }, G = grow(L, k, LK_OWN, false); if (G && G.b >= b && take(G)) k = G.b; }
    return [LK, any];
  }
  anchorAt(tr, recvNow, tf) {
    const L = tr.last; if (!L || !L.ground || tr.vehicle || !tr.ctl || !tr.disp.valid) return null;
    const tD = this.displayTime(recvNow);
    if (!(tD > L.t + 1000 && tf > tD + 1000)) return null;        // the display is past the newest fix and before the new one
    const o = this.target(tr, tD, {}), gs = o.gs || 0;
    // (iteration 3, F3: a silent take-off continued in the air - the climb-out / crosswind of runwayCont - is joined from the drawn
    // continuation by an AIRBORNE anchor; the body used to fly the continuation to its end, vanish there and appear at the new fix)
    // (round 4, E2: also when the continuation has ENDED and the body is hidden - it used to pop in elsewhere at another height, heading
    // and speed, on the take-off reconstruction from the last ground fix to the new one; now the hole is flown from the hidden body's own
    // state at the end of the continuation, so it reappears where that state has carried it)
    let oa = o, tA = tD;
    if (o.hideSeg && /^cont:/.test(o.mode)) { const C = L.ground ? this.runwayCont(tr, L) : null;
      if (C && C.depart && C.t1 < tD) { oa = {}; this.samplePlan(C, C.t1, oa); oa.planPh = C.segs[C.segs.length - 1].ph || 'initial_climb'; tA = C.t1; this.counters.anchorsHidden = (this.counters.anchorsHidden || 0) + 1;
        // (round 4 iteration 2, F12) the new fix arrived after the display had passed the end of the hidden continuation (live mode, 60 s:
        // a silent low pass hidden for 28.6 s came back 284 ft higher and 42 deg off on the hole planned from that end): the anchor is the
        // end state carried on by dead reckoning to the display time (<= 60 s) - the body reappears where its own motion took it, and
        // the hole is flown from there
        const dA = Math.min(60, (tD - C.t1) / 1000); if (dA > 0.5) { oa.x += oa.vx * dA; oa.z += oa.vz * dA; oa.y = Math.max(this.groundY(oa.x, oa.z) + 30, oa.y + (oa.vy || 0) * dA); tA = C.t1 + dA * 1000; this.counters.anchorsCarried = (this.counters.anchorsCarried || 0) + 1; } } }
    const gsA = oa.gs || 0;
    if (!oa.ground && (oa === o ? !o.hideSeg : true) && /^cont:/.test(o.mode) && gsA > 10) {
      const dir = bearR(oa.vx, oa.vz), A = { t: tA, x: oa.x, z: oa.z, px: oa.x, pz: oa.z, y: oa.y, ground: false, g: false, gs: gsA / KT, gsm: gsA, vx: oa.vx, vz: oa.vz, vsm: oa.vy || 0, vs: (oa.vy || 0) / FT * 60,
        dir, hd: dir, hdReal: false, trk: toDeg(dir), strip: null, h: (oa.y - this.groundY(oa.x, oa.z)) / FT, ph: oa.planPh || 'initial_climb', pi: { src: 'inf', rule: 'continued while silent (reconstructed)', provisional: true }, turn: 0, synthetic: true, after: L };
      tr.anchor = A; this.counters.anchorsAir = (this.counters.anchorsAir || 0) + 1; return A;
    }
    if (!o.ground || o.hideSeg) return null;      // (review round 3: a silent take-off continued in the air - no ground anchor)
    const A = { t: tD, x: o.x, z: o.z, px: o.x, pz: o.z, y: this.groundY(o.x, o.z), ground: true, g: true, gs: gs / KT, gsm: gs, vx: o.vx || 0, vz: o.vz || 0,
      dir: gs > 0.5 ? bearR(o.vx, o.vz) : (o.hd ?? L.dir), hd: o.hd ?? L.hd, hdReal: false, strip: L.strip, h: L.h, surfFt: L.surfFt, ph: L.ph, pi: L.pi, turn: 0, synthetic: true, after: L };
    tr.anchor = A; this.counters.anchors = (this.counters.anchors || 0) + 1;
    return A;
  }
  // a TIS-B trackfile ('~' key, or a TIS-B source type: the ground station's own track of a target, e.g. a radar return) right
  // beside an ADS-B track of the same aircraft is an echo, not a second aircraft: it is not drawn while it stays within 150 m (+
  // 0.3 x its speed x the time between the two fixes) / 300 ft of a track heard within 10 s, flying the same way (groundspeed
  // within 12 kt, track within 25 deg) [inf]. (iteration 2 of review round 3, F3: a published pack masks every key to 'x...', so
  // the '~' test alone never ran - a tisb_other copy of a TF19, same speed and pressure altitude, a garbled geometric one, was
  // drawn 21-103 m beside it for 100 s; another one beside an R44 29 m away. The comparison also extrapolates the ADS-B fix
  // to the echo's time: at 94 kt a 10-s-old fix is 480 m back)
  isEchoSrc(tr) { return String(tr.key)[0] === '~' || /^tisb/.test(tr.info.src || ''); }
  // the echo decision at display time t, per fix (it used to be one flag set when a report ARRIVED, i.e. lookahead_s ahead of the
  // drawing, and cleared whenever the ADS-B track had no fix in the last 10 s - an echo was drawn again in its primary's recorder
  // hole). A fix is an echo of track o when o has a fix within 10 s of it (before or after) that matches; a fix with no o fix
  // that near keeps the decision of the echo's previous fix while o has fixes within 60 s (o is in a hole, the echo is not).
  // The decision is final once the data are 15 s past the fix (every fix around it is in).
  echoAt(tr, t) {
    const F = tr.fx; let i = F.length - 1; while (i > 0 && F[i].t > t) i--;
    const f = F[i]; if (!f) return null;
    if (f._dupFinal) return f._dup;
    let dup = null, near = false;
    for (const o of this.tracks.values()) {
      if (o === tr || o.vehicle || this.isEchoSrc(o) || !o.fx.length) continue;
      const G = o.fx; let lo = 0, hi = G.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (G[m].t <= f.t) lo = m; else hi = m; }
      for (const L of [G[lo], G[hi]]) { if (!L || Math.abs(L.t - f.t) > 10000) continue; near = true;
        const dts = (f.t - L.t) / 1000, ex = L.x + (L.ground ? 0 : (L.vx || 0) * dts), ez = L.z + (L.ground ? 0 : (L.vz || 0) * dts);
        if (Math.hypot(ex - f.x, ez - f.z) > 150 + 0.3 * (f.gsm || 0) * Math.abs(dts)) continue;
        if (!!f.ground !== !!L.ground) continue;
        if (f.altB != null && L.altB != null && Math.abs(f.altB - L.altB) > 300) continue;
        if (!f.ground && f.gs != null && L.gs != null && Math.abs(f.gs - L.gs) > 12) continue;
        if (!f.ground && f.trk != null && L.trk != null && Math.abs(wrapPi((f.trk - L.trk) * D2R)) > 25 * D2R) continue;
        dup = o.key; break; }
      if (dup) break;
    }
    if (!dup && i > 0) { const p = F[i - 1], o = p._dup ? this.tracks.get(p._dup) : null;
      if (o && o.fx.some(q => Math.abs(q.t - f.t) < 60000) && !o.fx.some(q => Math.abs(q.t - f.t) <= 10000)) dup = p._dup; }
    f._dup = dup; if (this.dataNow - f.t > 15000) f._dupFinal = true;
    if (dup && !tr.dupOf) this.counters.tisbEcho = (this.counters.tisbEcho || 0) + 1;
    return dup;
  }
  // live persistence: a remembered (restored) parked aircraft and a new track standing at the same place with the same type
  // are one aircraft (its key can change: D1-masked keys are salted per relay process) - the remembered one is dropped
  reconcileRestored(tr, a, x, z) {
    if ((a.gs ?? 0) > 3) return;
    for (const o of [...this.tracks.values()]) {
      if (!o.restored || !o.stale || o === tr || !o.stalePose) continue;
      if (Math.hypot(o.stalePose.x - x, o.stalePose.z - z) > REACQ_PARK_M) continue;
      if (o.info.icao && a.icao && o.info.icao !== a.icao) continue;
      this.remove(o); this.restoredN--; this.counters.restoredMerged = (this.counters.restoredMerged || 0) + 1;
    }
  }
  // the relay learned only now that these keys are LADD / PIA (D1): their identity goes at once - the track becomes type-only
  // and is not persisted (the relay re-publishes the aircraft under its masked key)
  forget(keys) {
    for (const k of keys || []) { const tr = this.tracks.get(k); if (!tr) continue;
      // (maskWhy 'd1': the relay learned a LADD / PIA flag - the card says so, not 'type-only feed'; fix round 2)
      Object.assign(tr.info, { masked: true, maskWhy: 'd1', flight: null, reg: null, ownOp: null, squawk: null, mx: tr.info.mx ? { r: null, t: tr.info.mx.t, d: tr.info.mx.d, op: null } : null });
      tr.ident = identity(tr.info, tr.key, { masked: true }); tr.d1Late = true; this.gone(tr, 'D1 late flag'); this.saveParkedSoon(); this.counters.d1Forget = (this.counters.d1Forget || 0) + 1; }
  }
  onReplayRestart(now) { for (const tr of this.tracks.values()) { tr.reacquire = true; } }
  adapt(now) {
    while (this.ages.length && now - this.ages[0][0] > 120000) this.ages.shift();
    const a = this.ages.filter(q => q[2]).map(q => q[1]).filter(v => v < 70).sort((p, q) => p - q);
    if (a.length < 10) return;
    // the age the newest report reaches before the next arrives (p90) + 0.5 s: interpolation between real fixes nearly
    // always (sfo3d used p50 + 0.3 s at a 1 Hz relay; the HWD relay polls every >= 6.5 s, docs/phase2_relay.md)
    this.delayTarget = clamp((a[Math.floor(a.length * 0.9)] + 0.5) * 1000, DELAY_MIN, DELAY_MAX);
  }
  setInfo(tr, a) {
    const I = tr.info;
    Object.assign(I, { flight: a.flight || I.flight || null, reg: a.reg || I.reg || null, icao: a.icao || I.icao || null, desc: a.desc || I.desc || null, ownOp: a.ownOp || I.ownOp || null,
      category: a.category || I.category || null, masked: !!(a.masked || I.masked), maskWhy: I.maskWhy === 'd1' || a.maskWhy === 'd1' ? 'd1' : (a.maskWhy || I.maskWhy || null), mx: a.mx || I.mx || null, src: a.srcType || I.src, nacp: a.nacp ?? I.nacp, squawk: tr.ident && tr.ident.masked ? null : (a.squawk ?? I.squawk ?? null),
      emergency: a.emergency, vehFlag: a.veh || I.vehFlag });
    if (I.masked) { I.flight = null; I.reg = null; I.ownOp = null; I.squawk = null; if (I.mx) I.mx = { r: null, t: I.mx.t, d: I.mx.d, op: null }; }
    if (!I.icao && I.mx && I.mx.t) I.icao = I.mx.t;
    tr.ident = identity(I, tr.key, tr.ident);
    const dk = (I.icao || '-') + '|' + (I.category || '-');
    if (dk !== tr._dimsKey) { tr._dimsKey = dk; tr.dims = modelDims(I.icao, I.category); }
    if (!tr.vehicle && (I.vehFlag || isVehicle({ category: I.category, icao: I.icao }) || a.srcType === 'adsb_icao_nt')) { tr.vehicle = true; this.counters.vehicles++; }
    if (!tr.vehicle && String(tr.key)[0] === '~' && a.ground && !a.flight && !a.reg && !a.icao) { tr.vehicle = true; tr.anon = true; this.counters.vehicles++; }
  }
  // one report: hygiene (position jump, altitude step), derived heights (classifier.prep), heading, velocity, map matching
  report(tr, a, x, z, tf) {
    const L = tr.last; let g = !!a.ground;
    // (round 7, N4) a ground report the aircraft cannot have reached from its last airborne one - >= 500 ft up <= 60 s before, at a sink rate of more than 1.5 x the most its class
    // flies - while it still moves at flying speed is a faulty flag, not a landing: one such report at 128 kt, 9 km out, 10 s after a 1,250-ft one was planned as a landing,
    // and a departing homebuilt single dived at -2,360 ft/min and climbed away again [inf: 500 ft, 60 s, 1.5]
    if (g && L && !L.ground && !tr.vehicle && tr.dims && tr.dims.cls !== 'heli' && tf > L.t && tf - L.t < 60000 && (a.gs ?? 0) * KT >= this.spd(tr).vr) {
      const hL = L.y - this.groundY(L.x, L.z); if (hL > 500 * FT && hL / ((tf - L.t) / 1000) > 1.5 * (LIM.airVs[tr.dims.cls] || LIM.airVs.default)) { g = false; this.counters.falseGround = (this.counters.falseGround || 0) + 1; } }
    const f = { t: tf, x, z, g, gs: a.gs, trk: g ? null : a.track, trk0: a.track ?? null, th: a.trueHeading, altB: a.altBaro, altG: a.altGeom, vs: a.baroRate ?? a.geomRate ?? null, nacp: a.nacp, src: a.srcType };
    if (L) {   // position jump test (sfo3d): faster than physically possible; three consistent "jumps" = real
      // (fix round 2: the SAME rejected report repeated in the next payloads - the relay re-sends an unchanged record - is not
      // a second or third agreeing report; it used to be accepted on its third copy)
      if (tr.rejT != null && Math.abs(tf - tr.rejT) < 20) return null;
      const dt = Math.max(0.2, (tf - L.t) / 1000), d = Math.hypot(x - L.x, z - L.z);
      const vmax = Math.max(a.gs ?? 0, L.gs ?? 0, g ? 10 : 160) * KT;
      if (d > 1.5 * vmax * dt + (g ? 30 : 250) && dt < 60) {
        const R0 = tr.rejPt; tr.rejects = R0 && Math.hypot(x - R0[0], z - R0[1]) < 40 ? tr.rejects + 1 : 1; tr.rejPt = [x, z]; this.counters.rejects++;
        if (tr.rejects < 3) { tr.rejT = tf; return null; }
        tr.reacquire = true; this.counters.reacquire++;
      }
      // (fix round 2) airborne kinematic consistency: a fix whose position implies a velocity change of more than 2 g against
      // the previous fix's reported velocity over 2-20 s (a 154-kt single 'reversing' in 4.6 s: a garbled TIS-B position) is
      // rejected like a position jump - unless the next two agree with it [inf: 2 g, GA normal-category limit is 3.8 g but a
      // sustained 2 g of horizontal acceleration is not flown in a pattern]
      else if (!g && !L.ground && dt >= 2 && dt <= 20 && L.gs != null && L.trk != null && !tr.vehicle) {
        const vL = hvR(L.trk * D2R), sL = L.gs * KT, vcx = (x - L.x) / dt, vcz = (z - L.z) / dt;
        const aImp = Math.hypot(vcx - vL[0] * sL, vcz - vL[1] * sL) / dt;
        if (aImp > 2 * GRAV) {
          const R0 = tr.rejPt; tr.rejects = R0 && Math.hypot(x - R0[0], z - R0[1]) < 40 + 100 * dt ? tr.rejects + 1 : 1; tr.rejPt = [x, z]; this.counters.airKinRejects = (this.counters.airKinRejects || 0) + 1;
          if (tr.rejects < 3) { tr.rejT = tf; return null; }
        }
      }
    }
    tr.rejects = 0; tr.rejPt = null; tr.rejT = null;
    this.classifier.prep(tr, f);
    const heli = tr.dims && tr.dims.cls === 'heli';
    const hc = (tr._k && tr._k.q === 100) ? CR.H_CONTACT_COARSE : CR.H_CONTACT;
    // display ground: the flag, runway contact, or ground by kinematics ON (or within PAVED_NEAR_M of) pavement - a low slow
    // fix over the approach grass (a per-unit altitude bias of tens of ft, derive.py) stays airborne in the drawing; the
    // classifier keeps the offline G state for its counts
    f.ground = heli ? g : (g || (!!f.strip && f.h != null && f.h <= hc && (f.gs == null || f.gs < 120)) || (f.gk && this.pavedNear(x, z)));
    // debounce (fix round 1): leaving the ground needs speed or a second airborne fix. One airborne-by-altitude fix of a slow
    // fixed-wing aircraft right after a ground fix is altitude noise (100-ft units, no weight-on-wheels: a parked C172 was
    // drawn taking off to 99 ft and landing back) - it is held on the ground; the next fix confirms or revises it
    if (!heli && !tr.vehicle && !f.ground && L && L.ground && !g && (f.gs ?? 0) < CR.GK_GS && f.h != null && f.h < HELD_H_FT && tf - L.t < 30000) { f.ground = true; f.held = true; this.counters.groundHeld = (this.counters.groundHeld || 0) + 1; }
    // a fixed-wing aircraft reported slower than SLOW_FRAC x its approach speed cannot be flying (no weight-on-wheels, an
    // altitude bias): it is on the ground where there is pavement near it, or anywhere off the HWD site (not drawn there) [inf]
    else if (!heli && !tr.vehicle && !f.ground && f.gs != null && f.gs < SLOW_FRAC * (tr.dims && tr.dims.vapp_kt || 62) && (f.h == null || f.h < 500) && (Math.hypot(x, z) > GROUND_VIEW_M || this.pavedNear(x, z, 30))) { f.ground = true; f.slowGround = true; this.counters.slowGround = (this.counters.slowGround || 0) + 1; }
    // (fix round 2) slower than the minimum flying speed (0.7 x the approach speed) ON a runway, whatever the altitude: a
    // landing / take-off roll with a garbled altitude (a C172 'at 990 ft' rolling out at 40 -> 31 kt along 28L, then taxiing
    // on 28R 48 s later) - not a fixed-wing aircraft hanging in the air [inf]
    // (review round 3: not a fix well above the runway with a consistent altitude - a light single climbing out at 48 kt, 290 ft up,
    // was put on the runway because its ACD approach speed is 70 kt; the speeds are the track's own, spd)
    // (not when the height is corroborated - barometric and geometric altitude both reported and agreeing, >= 150 ft up: the
    // garbled case was a geometric altitude alone, constant at 925 ft while the speed fell from 40 to 31 kt)
    // (round 6 iteration 2, K4: nor one no slower than 0.9 x the slowest this track has been seen flying - a homebuilt single on final at 49 kt, 100 ft up, was put
    // on the runway and drawn 15 ft over its approach end: a 90-ft step down. After a ground fix the first limit stays: a roll-through whose heights read 44-70 ft for
    // 3 s at 48 kt was drawn as a 5-s hop)
    else if (!heli && !tr.vehicle && !f.ground && f.gs != null && f.gs < Math.min(0.7 * (tr.dims && tr.dims.vapp_kt || 62), tr.vAirMin != null && !(L && L.ground && tf - L.t < 30000 && (f.h == null || f.h < HELD_H_FT)) ? 0.9 * tr.vAirMin / KT : 1e9) && !(f.h != null && f.h >= 150 && f.altB != null && f.altG != null && Math.abs(f.altG - f.altB) < 200) && f.strip && this.onRunway(x, z, 10)) { f.ground = true; f.slowGround = true; this.counters.slowRunway = (this.counters.slowRunway || 0) + 1; }
    else if (!heli && L && L.held && !f.ground) { L.ground = false; L.held = false; if (L.yAir != null) L.y = L.yRaw = L.yAir; tr.routeCache.clear(); }
    // (fix round 2) a fast fix in runway contact by ALTITUDE only (no ground flag) that has not yet crossed the landing threshold
    // of the runway it is aligned with is still over the approach end (a 100-ft altitude unit reading 56 ft): it is drawn
    // airborne, low over the threshold - a touchdown is drawn past the threshold, never on the overrun / approach area
    if (f.ground && !g && !heli && !tr.vehicle && (a.gs ?? 0) > 30 && f.trk != null) {
      const B = this.rwyFor(x, z, f.trk * D2R, 60);
      if (B) { const endName = B.sgn > 0 ? B.r.id.split('/')[0] : B.r.id.split('/')[1], thrAl = B.sgn > 0 ? thrDispM(endName) : B.r.length - thrDispM(endName);
        if ((B.al - thrAl) * B.sgn < 0) { f.ground = false; f.lowThr = true; this.counters.beforeThreshold = (this.counters.beforeThreshold || 0) + 1; } }
    }
    // (iteration 3 of review round 3, F7) a fixed-wing GROUND fix at >= 0.9 x VR more than the runway half-width beside the centreline
    // of the runway it moves along (+-30 deg) is not rolling there - a roll is on the centreline: the aircraft has lifted off (weekday
    // 'case A', a C152 reported 'ground' at 56-64 kt up to 38 m beside 28R, was drawn rolling 838 m to 63 kt and lifting off 96 m
    // before the runway end). It is drawn airborne, low over the runway (then on its axis, f.lowPass below), 3 m up at 0.9 VR plus
    // 2 m per m/s above that (<= 15 m); the take-off plan lifts off before it [inf: 0.9 VR, the half-width, the heights]
    if (f.ground && !heli && !tr.vehicle && (a.gs ?? 0) * KT >= 0.9 * this.spd(tr).vr && Math.hypot(x, z) < GROUND_VIEW_M) {
      const trk = a.track != null ? a.track * D2R : (L && Math.hypot(x - L.x, z - L.z) > 3 ? bearR(x - L.x, z - L.z) : null), B = trk != null ? this.rwyFor(x, z, trk, 80) : null;
      if (B && B.al >= 0 && B.al <= B.r.length && Math.abs(B.ac) > B.r.halfWidth) { f.ground = false; f.fastOff = true; this.counters.fastOffAir = (this.counters.fastOffAir || 0) + 1; }
    }
    // (round 4, E4) a fixed-wing GROUND fix at >= FAST_AIR_K x VR that is accelerating (faster than the ground fix before it, within 30 s:
    // a take-off roll, not a landing roll at its touchdown speed) is flying, also over the runway: weekday 'case A', a single-engine piston flagged
    // 'ground' at 59.5-61.5 kt (VR ~48 kt) on 28R, was drawn rolling at those speeds. Its height comes from a climb since the lift-off
    // (fastClimbY), not from a fixed band [inf: 1.1 VR, 30 s]
    // (at >= 1.3 VR, i.e. ~1.1 x the approach speed, whatever the trend: faster than any touchdown is drawn)
    // (not decelerating against the fix before it - ground or airborne, <= 30 s: a ground flag flickering in the climb-out of a single-engine piston at
    // 64-72 kt alternated the drawing between the runway and 25-52 ft)
    if (f.ground && !heli && !tr.vehicle && (a.gs ?? 0) * KT >= FAST_AIR_K * this.spd(tr).vr && Math.hypot(x, z) < GROUND_VIEW_M && ((L && tf - L.t < 30000 && (a.gs ?? 0) * KT >= (L.gsm || 0) - 0.5 && (L.ground ? (a.gs ?? 0) * KT > (L.gsm || 0) + 0.5 : true)) || (a.gs ?? 0) * KT >= 1.3 * this.spd(tr).vr)) {
      f.ground = false; f.fastAir11 = true; this.counters.fastAirVR = (this.counters.fastAirVR || 0) + 1; }
    const gy = this.groundY(x, z);
    if (f.ground) f.y = gy;
    else {
      let y = f.h != null ? f.surfFt * FT + f.h * FT : (L ? L.y : gy + 300);
      // altitude plausibility (sfo3d): a step implying > ~6,000 ft/min against the previous fix is garbled unless 3 agree
      if (L && tf > L.t) {
        const dt = (tf - L.t) / 1000, vL = L.ground ? 0 : L.vRaw !== undefined ? (this.rateOk(tr, L) ? L.vRaw : 0) : L.vsm || 0;   // (K4: not a rate no such aircraft flies - it carried the heights away)
        const pred = L.ground ? L.y : (L.yRaw ?? L.y) + vL * Math.min(dt, 10), lim = 30.5 * dt + 25 + (L.ground ? 0 : Math.abs(vL) * 0.5 * dt);
        if (Math.abs(y - pred) > lim && dt < 20) { const q = tr.altRej; tr.altRej = q && Math.abs(q.y - y) < 60 ? { y, n: q.n + 1 } : { y, n: 1 };
          if (tr.altRej.n < 3) { y = pred + clamp(y - pred, -lim, lim); this.counters.altRejects++; } } else tr.altRej = null;
      }
      f.y = Math.max(gy + 0.3, y);
    }
    // (iteration 2 of review round 3, F9) airborne heights come in 25-ft steps: a fix <= 5 s after an airborne one, within one step
    // (9 m) of where the two reported vertical speeds put it, is drawn 70 % of the way to that prediction - the climb no longer
    // pauses at a quantum (case S: +1,381 -> -269 -> +1,500 ft/min around 93 ft) and the error to the reports stays inside the
    // step [inf: 5 s, 9 m, 0.3]
    if (!f.ground && L && !L.ground && f.vsm == null && f.vs != null) f.vsm = f.vs * FT / 60;
    if (!f.ground && L && !L.ground && !heli && !tr.vehicle && f.vsm != null && L.vsm != null && tf > L.t && tf - L.t <= 5000 && !f.lowThr) {
      const dtq = (tf - L.t) / 1000, pred = L.y + (L.vsm + f.vsm) / 2 * dtq;
      if (Math.abs(f.y - pred) < 9) { f.yRep = f.y; f.y = Math.max(gy + 0.3, pred + 0.3 * (f.y - pred)); }
    }
    if (f.held) f.yAir = Math.max(gy + 0.3, f.surfFt * FT + f.h * FT);
    if (f.lowThr) f.y = gy + Math.max(3, Math.min(f.h ?? 15, 15)) * FT;
    f.yRaw = f.lowThr ? f.y : (f.yRep ?? f.y);   // (K3 / K4: what vertFit reads; f.y becomes the fitted height)
    // (round 4, E4) a fix flying by its speed (fastOff / fastAir11): the height of a climb that began at the lift-off - estimated from the
    // last slower ground fix (<= 30 s before) reaching VR at the type's take-off acceleration - at 0.7 x the type's climb rate, >= 3 m;
    // it used to be 3 m + 2 m per m/s above 0.9 VR capped at 15 m, and successive fixes at the cap drew a level segment at ~47 ft just
    // after the lift-off ('Low pass') [inf: 0.7]
    const fastY = (f.fastOff || f.fastAir11) ? this.fastClimbY(tr, f, gy, a) : null;
    if (fastY != null) f.y = fastY.y;
    f.vsm = f.vs != null ? f.vs * FT / 60 : null;
    if (fastY != null) { f.vsm = fastY.vs; f.yRaw = f.y; }
    f.vRaw = f.vsm;
    // direction of motion and nose (radians internally)
    let chord = null, dtL = L ? (tf - L.t) / 1000 : 0;
    if (L) { const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz); if (d > (f.ground ? 3 : 20)) chord = bearR(dx, dz); if (f.gs == null && dtL > 0) f.gs = d / dtL / KT; }
    f.gsm = (f.gs ?? 0) * KT;
    // (review round 3) the slowest this track has been seen flying: airborne, >= 150 ft above the field, with a speed
    if (!f.ground && !tr.vehicle && f.h != null && f.h >= 150 && f.gs != null && f.gs > 20 && f.altB != null && f.altG != null && Math.abs(f.altG - f.altB) < 200) tr.vAirMin = Math.min(tr.vAirMin ?? 1e9, f.gsm);
    // (round 7, N3) a true heading that stays > 30 deg off the way the aircraft taxies (> 2 m/s, two fixes in a row, <= HOLE_S apart) is not one - a single turboprop sent 345 deg
    // for minutes while it taxied at 30 - and is not used until it agrees again [inf: 30 deg, 2 m/s]
    if (f.th != null && f.ground && chord != null && f.gsm > 2 && dtL <= HOLE_S && !(tr.dims && tr.dims.cls === 'heli')) { const off = Math.abs(wrapPi(f.th * D2R - chord)) > 30 * D2R; tr.thOff = off ? Math.min(3, (tr.thOff || 0) + 1) : Math.max(0, (tr.thOff || 0) - 1); }
    const th = f.th != null && !((tr.thOff || 0) >= 2) ? f.th * D2R : null;
    if (!f.ground) { f.dir = f.trk != null ? f.trk * D2R : chord ?? (L ? L.dir : th ?? 0); f.hd = th ?? f.dir; f.hdReal = th != null; }
    else {
      const moving = f.gsm > 0.5;
      // (review round 3: the first fix of a track heard moving fast on the ground has no chord - its reported ground track
      // is used, > 10 kt only [inf limit]; it used to point north (0) and the body started turning off the runway)
      const trkG = !L && a.track != null && (a.gs ?? 0) > 5 ? a.track * D2R : null;
      // (round 4, E7: after a hole the chord to the fix before it is not the direction the aircraft moves in now - a single turboprop taxiing
      // north-east (true heading 35 deg) got the 109-deg chord of a 66-s hole, the taxi route's end speed became 0 and the body
      // stopped for 14 s in the middle of a moving hole; there the fix's true heading, else its reported track (> 3 kt), wins)
      const trkH = dtL > HOLE_S ? (th ?? (a.track != null && (a.gs ?? 0) > 3 ? a.track * D2R : null)) : null;
      f.dir = moving ? (trkH ?? chord ?? th ?? trkG ?? (L ? L.dir : 0)) : (L ? L.dir : th ?? 0);
      f.hd = th ?? (moving ? f.dir : (L ? L.hd : null)); f.hdReal = th != null;
      // map matching onto the taxiway centrelines (sfo3d): snap laterally when close, aligned and at taxi speed
      if (moving && f.gs > 2 && this.net.ok && !tr.vehicle && !heli && !f.strip) {
        const mm = this.net.match(x, z, f.dir, tr.matchWay, 10, (th != null ? 20 : 35) * D2R);
        if (mm) { const s = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
          const wgt = (1 - s(5, 10, mm.d)) * s(2, 4, f.gs); f.px = x + (mm.px - x) * wgt; f.pz = z + (mm.pz - z) * wgt; tr.matchWay = mm.way; f.snap = mm.d * wgt; }
        else tr.matchWay = null;
      }
    }
    // a ground roll (faster than taxi speed) on a runway strip is matched to the runway centreline - for EVERY segment that
    // starts or ends at the fix (fix round 2: only the taxi-route profile snapped it, so a landing plan or a Hermite ended at
    // the raw GNSS point 12-30 m beside the axis and the next route started on the axis - a target jump and a re-placement)
    if (f.px == null && f.ground && f.strip && f.gsm > TAXI_V && !heli && !tr.vehicle) {
      const B = this.rwyFor(x, z, f.dir, 30); if (B) { const p = this.axisPt(B.r, clamp(B.al, 0, B.r.length)); f.px = p[0]; f.pz = p[1]; f.snap = Math.abs(B.ac);
        // (round 7, N6: and it rolls along it - its direction is the chord of two fixes 1-2 m off: two ground reports of a touchdown 11 m apart pointed 15 deg off the runway, and
        // the drawn aircraft yawed 3 deg and banked 4 deg just above it) [inf: 10 m/s, 20 deg, 8 m]
        const hB = bearR(B.r.dir[0] * B.sgn, B.r.dir[1] * B.sgn); if (f.gsm > ROLLSM_V && Math.abs(B.ac) < 8 && Math.abs(wrapPi(f.dir - hB)) < 20 * D2R) { f.dir = hB; if (!f.hdReal) f.hd = hB; } }
    }
    // (round 4, E7) a slower ground fix (> 1.5 m/s) moving ALONG a runway (within 20 deg of its axis, either way) inside its pavement is
    // on the centreline too: the GNSS scatter of 1-3 m across, between fixes ~10 m apart, yawed a take-off roll's start 3-19 deg on
    // the centreline (the fixes at > 20 kt were already snapped) [inf: 1.5 m/s, 20 deg]
    if (f.px == null && f.ground && f.strip && !heli && !tr.vehicle && f.gsm > 1.5 && f.gsm <= TAXI_V) {
      const B = this.rwyFor(x, z, f.dir, 40);
      if (B && Math.abs(B.ac) <= B.r.halfWidth && B.al >= 0 && B.al <= B.r.length) { const hR = bearR(B.r.dir[0], B.r.dir[1]), d = Math.abs(wrapPi(f.dir - hR));
        if (d < 20 * D2R || d > 160 * D2R) { const p = this.axisPt(B.r, B.al); f.px = p[0]; f.pz = p[1]; f.snap = Math.abs(B.ac); this.counters.slowRunwaySnap = (this.counters.slowRunwaySnap || 0) + 1; } }
    }
    // (review round 3, m5) a fixed-wing fix flagged on the ground faster than any taxiing (25 kt) is a take-off / landing roll:
    // drawn on the centreline of the runway its track follows when one is within 60 m (GNSS drift of 38 m beside 28R at
    // 56-63 kt was drawn as 'taxiing' across the grass); at >= 0.8 VR with no runway under it, it is flying (low) [inf]
    if (f.px == null && f.ground && !heli && !tr.vehicle && f.gsm > TAXI_BODY_MAX && Math.hypot(x, z) < GROUND_VIEW_M) {
      const B = this.rwyFor(x, z, f.dir, 60);
      // (f.rwy, not f.strip: the classifier keeps the offline strip rule)
      if (B && B.al >= -30 && B.al <= B.r.length + 30) { const p = this.axisPt(B.r, clamp(B.al, 0, B.r.length)); f.px = p[0]; f.pz = p[1]; f.snap = Math.abs(B.ac); f.rwy = B.r.id; this.counters.fastGroundSnap = (this.counters.fastGroundSnap || 0) + 1; }
      else if (f.gsm >= 0.8 * this.spd(tr).vr && !this.pavedNear(x, z, 3)) { f.ground = false; f.fastAir = true; f.y = f.yRaw = this.groundY(x, z) + Math.max(3, Math.min(f.h ?? 15, 50)) * FT; this.counters.fastGroundAir = (this.counters.fastGroundAir || 0) + 1; }
    }
    // (fix round 2) a fixed-wing ground fix off the pavement (site + NAIP) by GNSS error - a run-up pad the pavement model does
    // not have, 15 m of position error - is drawn at the nearest point within 25 m where its wheels stand on pavement: routes
    // then end on pavement, and the body no longer drives across the grass to a placement offset [inf: SEEK_MAX_M of ground.js]
    if (f.ground && !heli && !tr.vehicle && this.site) {
      const px0 = f.px ?? x, pz0 = f.pz ?? z, okAt = (qx, qz) => this.wheelsOn(tr, qx, qz);
      // (not a fix inside a building footprint: an aircraft entering its hangar is detected and faded there - step() inH)
      if (!okAt(px0, pz0) && !this.site.buildingAt(px0, pz0)) { let best = null;
        for (let r = 1; r <= 25 && !best; r += 1) { const n = Math.max(8, Math.round(r * 2)); for (let k = 0; k < n; k++) { const an = k / n * 2 * Math.PI, qx = px0 + Math.cos(an) * r, qz = pz0 + Math.sin(an) * r; if (okAt(qx, qz)) { best = [qx, qz]; break; } } }
        if (best) { f.px = best[0]; f.pz = best[1]; f.paveSnap = Math.hypot(best[0] - x, best[1] - z); this.counters.paveSnap = (this.counters.paveSnap || 0) + 1; } }
    }
    if (f.px == null) { f.px = x; f.pz = z; }
    const v = hvR(f.dir); f.vx = v[0] * f.gsm; f.vz = v[1] * f.gsm;
    // (iteration 2 of review round 3) an airborne fix <= 3 s after an airborne one whose position disagrees with both reported
    // velocities (the chord implies > 1.3 x / < 0.7 x the reported speed - ADS-R / TIS-B positions 0.2-0.4 s apart and 40 m
    // apart, i.e. 'flying' at 200 kt, of a C172 reported at 75 kt): it is drawn half way between its position and where the
    // previous fix's position and the two velocities put it (an alpha filter, alpha 0.5: the error halves at each fix, no
    // lasting lag). The drawn target zig-zagged 49-101 kt there [inf: 3 s, 1.3 x, 0.5]
    if (!f.ground && L && !L.ground && !tr.vehicle && dtL > 0.05 && dtL <= 3 && f.gs != null && L.gs != null && f.gsm > 10) {
      const ex = L.px + (L.vx + f.vx) / 2 * dtL, ez = L.pz + (L.vz + f.vz) / 2 * dtL, cs = Math.hypot(x - L.px, z - L.pz) / dtL, vr = (L.gsm + f.gsm) / 2;
      if (cs > 1.3 * vr || cs < 0.7 * vr) { f.px = ex + (x - ex) * 0.5; f.pz = ez + (z - ez) * 0.5; f.airSmooth = true; this.counters.airSmooth = (this.counters.airSmooth || 0) + 1; }
    }
    // (iteration 2 of review round 3, F2) a fixed-wing fix flying lower than 100 ft over a runway or its extended centreline (<= 60 m
    // beside the axis, from 300 m before the runway to 300 m past it, track within 30 deg of the runway) is drawn on the axis -
    // fully below 35 ft, fading to its own position at 100 ft: a GA aircraft that low beside the runway is GNSS / ADS-B position
    // error (a TAYD's low pass along 28R was drawn at 0-50 ft over the grass between the runways). f.lowPass marks it for the
    // hole that follows / precedes it (airCurveFor: the low part stays on the centreline) [inf: 100 / 35 ft, 60 m, 300 m]
    if (!f.ground && !heli && !tr.vehicle && Math.hypot(x, z) < GROUND_VIEW_M && f.dir != null) {
      const hA = (f.y - gy) / FT;
      if (hA < 100) { const B = this.rwyFor(f.px, f.pz, f.dir, 60);
        if (B && B.al >= -300 && B.al <= B.r.length + 300) { const w = clamp((100 - hA) / 65, 0, 1), d = B.ac * w;
          f.px -= B.r.right[0] * d; f.pz -= B.r.right[1] * d; f.lowPass = { rid: B.r.id, sgn: B.sgn, al: B.al, h: hA }; if (Math.abs(d) > 1) f.lowSnap = d;
          this.counters.lowSnap = (this.counters.lowSnap || 0) + 1; } }
    }
    f.turn = 0; if (L && L.dir != null && dtL > 0.3 && dtL < 6) { const w = wrapPi(f.dir - L.dir) / dtL; f.turn = Math.abs(w) < (f.ground ? 20 : 6) * D2R ? w : 0; }
    return f;
  }

  // (round 6 iteration 2, K3 / K4) the fitted height and vertical speed (f.y, f.vsm; the reported ones stay in f.yRaw, f.vRaw) of the run of
  // airborne fixes (<= HOLE_S apart) that ends at the newest fix: smoothHeights over the reported heights and vertical speeds. A height moves in
  // 25-ft steps (some aircraft: 100-ft steps, and a geometric altitude jumps by 100 ft and back), the reported vertical speed is smooth: the old
  // per-fix filter (70 % toward the prediction, only within 9 m of it) let every larger step through, and the drawn aircraft levelled off,
  // dived and climbed with them (59 swings of >= 1,300 ft/min through zero within 6 s in the seven windows). A ground fix next to the run
  // pulls its end toward the ground. Every curve through the fixes - between reports, across a hole, a plan's end - uses the fitted values, so a
  // climb-out ends at the climb rate the reports continue with [inf]
  // a reported vertical speed vertFit uses: a multiple of 64 ft/min (the ADS-B unit; other values - MLAT and TIS-B derivatives - stood still for 12 s
  // while the height rose, or read -4,253 ft/min in level flight) within the class's limit
  rateOk(tr, f) { return f.vs != null && Math.abs(f.vs) % 64 === 0 && Math.abs(f.vs) * FT / 60 <= (LIM.airVs[tr.dims && tr.dims.cls] || LIM.airVs.default); }
  vertFit(tr) {
    const F = tr.fx, n = F.length, T = tr.dims; if (!T || T.cls === 'heli' || tr.vehicle || !n || F[n - 1].ground) {
      if (!T || T.cls === 'heli' || tr.vehicle || n < 2 || F[n - 2].ground || F[n - 1].t - F[n - 2].t > HOLE_S * 1000) return; }
    let k1 = n - 1; if (F[k1].ground) k1--; let k0 = k1; while (k0 > 0 && k1 - k0 < VF_MAX && !F[k0 - 1].ground && F[k0].t - F[k0 - 1].t <= HOLE_S * 1000) k0--;
    // the unit of the heights: 100 ft where at least 3 of 4 of the last airborne altitudes (the ones the heights came from) leave the same remainder over 100
    // ft (a geometric altitude derived from a 100-ft pressure altitude read 325, 425, 525 ft)
    const mod = new Map(); let c = 0, m = 0; for (let k = k1; k >= 0 && c < 30; k--) { const f = F[k], q = f.hSrc === 'geom' ? f.altG : f.altB; if (f.ground || q == null) continue; c++; const r = ((q % 100) + 100) % 100, x = (mod.get(r) || 0) + 1; mod.set(r, x); m = Math.max(m, x); }
    // ... or where the geometric altitude jumps with a 100-ft step of the pressure altitude (>= 3 of 5 such steps, <= 3 s apart, within 30 ft of it: 525, 500, 600, 575, 475 ft)
    let nS = 0, nM = 0; for (let k = k1; k > 0 && k > k1 - 30; k--) { const f = F[k], g = F[k - 1]; if (f.hSrc !== 'geom' || f.t - g.t > 3000 || f.altB == null || g.altB == null || f.altG == null || g.altG == null) continue; const dB = f.altB - g.altB; if (!dB || dB % 100) continue; nS++; if (Math.abs(f.altG - g.altG - dB) <= 30) nM++; }
    // (round 7 iteration 2, Q6: ... or where the last pressure altitudes take >= 4 values, all of them whole hundreds - the 25-ft unit does that once in 256: a homebuilt single 9 km
    // out followed the steps of its unit, +520 -> -995 -> +1,699 ft/min in 10 s, while it reported 384 to 704 - and the geometric altitude, where the heights come from it, jumps with
    // them: > VF_JUMP ft beyond its own vertical speed within 3 s. A geometric altitude that runs smoothly in 25-ft steps beside a 100-ft pressure altitude keeps its unit)
    const hB = new Set(); let b100 = true, cB = 0; for (let k = k1; k >= 0 && cB < 40; k--) { const q = F[k].altB; if (F[k].ground || q == null) continue; cB++; hB.add(q); if (q % 100) { b100 = false; break; } }
    let jG = false; if (b100 && hB.size >= 4) for (let k = k1; k > 0 && k > k1 - 40 && !jG; k--) { const f = F[k], g = F[k - 1]; if (f.ground || g.ground) break; if (f.hSrc !== 'geom') { jG = true; break; } if (f.t - g.t <= 3000 && f.altG != null && g.altG != null) jG = Math.abs(f.altG - g.altG - (f.vs || 0) * (f.t - g.t) / 60000) > VF_JUMP; }
    const sy = (c >= 3 && m >= 0.75 * c) || (nS && nM >= 0.6 * nS) || jG ? VF_SY100 : VF_SY25, N = [], t0 = F[k0].t;
    const gnd = (f) => ({ t: (f.t - t0) / 1000, y: f.y, sy: 2.5, v: null, sv: 1 });
    // (the unit's own altitude offset (classifier.js per-aircraft calibration) may be learned inside a run: the earlier heights are moved to the newest offset - a
    // touch-and-go's approach read 158, 158, 67, 67 ft at one reported altitude)
    let gN = null; for (let k = k1; k >= k0 && gN == null; k--) gN = F[k].gOff; const dOff = (f) => gN != null && f.gOff != null && !f.lowThr && !f.fastOff && !f.fastAir11 && !f.fastAir ? (f.gOff - gN) * FT : 0;
    const g0 = k0 > 0 && F[k0 - 1].ground && F[k0].t - F[k0 - 1].t <= HOLE_S * 1000, g1 = k1 < n - 1;
    if (g0) N.push(gnd(F[k0 - 1]));
    for (let k = k0; k <= k1; k++) { const f = F[k]; N.push({ t: (f.t - t0) / 1000, y: (f.yRaw ?? f.y) + dOff(f), sy: f.lowThr ? 1.5 : sy, v: f.lowThr ? null : f.fastOff || f.fastAir11 ? f.vRaw ?? null : this.rateOk(tr, f) ? f.vRaw : null, sv: VF_SV }); }
    if (g1) N.push(gnd(F[n - 1]));
    // (a vertical speed the heights around it contradict counts less: within +-VF_WIN s the integral of the reported vertical speeds and the change of the reported
    // heights differ by more than 1.4 / 1.1 height units - a climb-out repeated 1,088 ft/min for 5 s at one height)
    { const o = g0 ? 1 : 0, tol = sy === VF_SY100 ? 110 * FT : 35 * FT; for (let k = k0; k <= k1; k++) { const q = N[k - k0 + o]; if (q.v == null) continue;
        let a = k, b = k; while (a > k0 && F[k].t - F[a - 1].t <= VF_WIN * 1000 && N[a - 1 - k0 + o].v != null) a--; while (b < k1 && F[b + 1].t - F[k].t <= VF_WIN * 1000 && N[b + 1 - k0 + o].v != null) b++;
        if (b === a) continue; let iv = 0; for (let j = a; j < b; j++) { const p = N[j - k0 + o], r = N[j + 1 - k0 + o]; iv += 0.5 * ((this.rateOk(tr, F[j]) ? F[j].vRaw : p.v) + (this.rateOk(tr, F[j + 1]) ? F[j + 1].vRaw : r.v)) * (r.t - p.t); }
        const e = Math.abs(N[b - k0 + o].y - N[a - k0 + o].y - iv); if (e > tol) q.sv = VF_SV * (1 + 4 * (e - tol) / tol); } }
    if (N.length < 2) return; const R = smoothHeights(N, VF_Q), o = g0 ? 1 : 0;
    for (let k = k0; k <= k1; k++) { const f = F[k], j = k - k0 + o; f.y = Math.max(this.groundY(f.px, f.pz) + 0.3, R.y[j]); f.vsm = R.v[j]; f.vf = true; }
    this.counters.vertFits = (this.counters.vertFits || 0) + 1;
    this.scatterFit(tr, k0, k1);
  }
  // (round 6 iteration 2, K8) a run of >= 4 airborne fixes whose POSITIONS scatter - their median distance from the path the reported velocities fly is over
  // HF_MED m (most tracks: 2-3 m; a homebuilt single: 6.5 m, 18 m at the 90th percentile) - is drawn through smoothHeights' fit of x and z, the
  // positions weighted by that scatter and the reported velocities by HF_SV: the path through each fix zig-zagged and the wings rolled +8 -> -6 ->
  // +10 deg in 2.7 s. Fixes snapped to a runway axis (f.lowPass) keep their place. Every other run keeps its fixes exactly [inf: every value]
  scatterFit(tr, k0, k1) {
    const F = tr.fx, n = k1 - k0 + 1; for (let k = k0; k <= k1; k++) { const f = F[k]; if (f.hf) { f.px = f.hf[0]; f.pz = f.hf[1]; f.vx = f.hf[2]; f.vz = f.hf[3]; f.hf = null; } }
    if (n < 4) return; const ix = [0], iz = [0]; let mx = 0, mz = 0;
    for (let k = k0; k <= k1; k++) { const f = F[k]; if (!(f.gsm > 5)) return; if (k > k0) { const p = F[k - 1], d = (f.t - p.t) / 1000; ix.push(ix[ix.length - 1] + 0.5 * (p.vx + f.vx) * d); iz.push(iz[iz.length - 1] + 0.5 * (p.vz + f.vz) * d); } mx += (f.x - ix[k - k0]) / n; mz += (f.z - iz[k - k0]) / n; }
    const e = []; for (let k = k0; k <= k1; k++) e.push(Math.hypot(F[k].x - ix[k - k0] - mx, F[k].z - iz[k - k0] - mz)); const med = median(e);
    if (!(med > HF_MED)) return;
    const nod = (p, v) => { const N = []; for (let k = k0; k <= k1; k++) { const f = F[k]; N.push({ t: (f.t - F[k0].t) / 1000, y: f.lowPass ? f['p' + p] : f[p], sy: f.lowPass ? 1 : med, v: f[v], sv: HF_SV }); } return smoothHeights(N, HF_Q); };
    const X = nod('x', 'vx'), Z = nod('z', 'vz');
    for (let k = k0; k <= k1; k++) { const f = F[k], j = k - k0; if (f.lowPass) continue; f.hf = [f.px, f.pz, f.vx, f.vz]; f.px = X.y[j]; f.pz = Z.y[j]; f.vx = X.v[j]; f.vz = Z.v[j]; }
    this.counters.scatterFits = (this.counters.scatterFits || 0) + 1;
  }
  fastClimbY(tr, f, gy, a) {
    const SP = this.spd(tr), v = (a.gs ?? 0) * KT; let L0 = null;
    for (let k = tr.fx.length - 1; k >= 0; k--) { const q = tr.fx[k]; if (f.t - q.t > 30000) break; if (q.ground && (q.gsm || 0) < SP.vr) { L0 = q; break; } }
    const vs = 0.7 * SP.climb, Lp = tr.last;
    // (no lift-off seen - no slower ground fix within 30 s: a pass over the runway at a steady speed with a coarse altitude: level with the
    // airborne fix before it, else 3 m + 2 m per m/s above 0.9 VR (<= 15 m); no climb is invented)
    if (!L0) return Lp && !Lp.ground && f.t - Lp.t < 30000 ? { y: Math.max(gy + 3, Lp.yRaw ?? Lp.y), vs: 0 } : { y: gy + Math.min(15, 3 + 2 * Math.max(0, v - 0.9 * SP.vr)), vs: 0 };
    const tLO = L0.t + clamp((SP.vr - (L0.gsm || 0)) / Math.max(0.5, SP.accTO), 0, (f.t - L0.t) / 1000) * 1000;
    return { y: gy + Math.max(3, vs * (f.t - tLO) / 1000), vs };
  }
  // ---------------------------------------------------------------- per frame
  update(now, dt) {
    // (review round 3) a stalled frame is caught up in 0.1-s sub-steps for up to STALL_CATCH_S: the app passes dt <= 0.1 and
    // the engine used to integrate at most 5 s of a longer gap - the bodies fell kilometres behind their targets and were
    // re-placed (a 28-s rAF stall measured in the SwiftShader sandbox gave most of the 59 in-app cuts in 8 min). A longer
    // gap (a hidden tab) re-places the bodies at their targets with a fade-in, not counted as a cut.
    // (round 4, E8) the engine clock standing still - snapshot mode freezes it at S + lookahead_s (js/live/app.js) - moves nothing:
    // a body used to be integrated by the frame's dt toward a target that no longer moved (an airborne one flew on and circled
    // its frozen target; the card's speed and height changed). Rotors and lights are the views' own (js/live/aircraft.js)
    if (this._lastNow != null && now === this._lastNow) { this.counters.frozenFrames = (this.counters.frozenFrames || 0) + 1; return; }
    const raw = this._lastNow != null ? Math.max(0, (now - this._lastNow) / 1000) : dt; this._lastNow = now;
    const el = Math.min(raw, STALL_CATCH_S), resync = raw > STALL_CATCH_S;
    const nSub = Math.max(1, Math.ceil(el / 0.1 - 1e-6)), h = el / nSub || dt;
    if (this.adaptDelay) this.delay += clamp(this.delayTarget - this.delay, -500 * el, 500 * el);
    const tDisp = this.displayTime(now);
    const removed = [];
    for (const tr of this.tracks.values()) {
      if (tr.fadeOut && !(tr.disp.alpha > 0.01)) { removed.push(tr); continue; }
      if (!tr.vehicle) for (const e of this.classifier.tick(tr, now)) this.event(e);
      const lf = tr.last; if (!lf) continue;
      const age = now - lf.t; tr.noData = age > 20000;
      const shownLast = tDisp - lf.t;         // how far the display is past the newest fix
      if (!tr.stale && !tr.fadeOut) {
        if (tr.vehicle && age > VEH_KEEP_MS) this.gone(tr, 'vehicle');
        else if (!lf.ground && age > STALE_AIR_MS && shownLast > 15000) this.gone(tr, 'air');
        else if (lf.ground && shownLast > 15000 && age > MOVING_LOST_MS + LATENCY_ALLOW_MS) this.groundLost(tr, now, lf);
      } else if (tr.stale && now - tr.lastRecv > (tr.park ? PARK_KEEP_MS : LOST_KEEP_MS)) this.gone(tr, 'expired');
      else if (tr.stale && tr.staleOverrun && !tr.fadeOut) { this.counters.staleOverrun = (this.counters.staleOverrun || 0) + 1; this.gone(tr, 'a heard aircraft drove through its last position'); }
      else if (tr.stale && !tr.fadeOut) this.handBack(tr, tDisp);
      // airborne and dead-reckoned for longer than AIR_HIDE_S (live: reports stopped): fade out instead of flying on - or
      // hovering - on invented positions; drawn again (a fresh body, faded in) once a new report puts the display between fixes
      if (!lf.ground && !tr.vehicle) { const hide = shownLast > AIR_HIDE_S * 1000; if (hide && !tr.airHidden) { tr.airHidden = true; this.counters.airHidden = (this.counters.airHidden || 0) + 1; } else if (!hide && tr.airHidden) { tr.airHidden = false; tr.reacquire = true; } }
      else if (tr.airHidden) { tr.airHidden = false; tr.reacquire = true; }
      // simulate bodies near HWD only (SIM_NM); others keep their fixes but are not drawn
      // (ground tracks only on and around HWD: aircraft on the ground at OAK, 6 NM away, are outside the D6 window)
      if (this.isEchoSrc(tr) && !tr.vehicle) tr.dupOf = this.echoAt(tr, tDisp);
      const rl = Math.hypot(lf.x, lf.z);
      const near = (lf.ground ? rl < 4000 : rl < SIM_NM * NM) || (tr.ctl && !tr.ctl.ground && Math.hypot(tr.ctl.x, tr.ctl.z) < SIM_NM * NM);
      tr._far = !near;
      if (!near) { tr.disp.valid = false; tr.inView = false; tr.ctl = null; continue; }
      if (resync) { tr.ctl = null; tr.cutting = null; }
      for (let i = 0; i < nSub; i++) this.step(tr, tDisp - (nSub - 1 - i) * h * 1000, h);
      this.view(tr);
    }
    for (const tr of removed) this.remove(tr);
    this.staleAhead(tDisp);
    this.airSeparate(tDisp, el || dt);
  }
  // the reported position of a track at display time t: its two fixes around t, linearly (raw positions) -> { x, y, z, gapS }
  // (gapS: seconds to the nearer fix) | null
  repAt(tr, t) {
    const F = tr.fx; if (!F.length) return null; let i = F.length - 1; while (i > 0 && F[i - 1].t > t) i--;
    const b = F[i], a = i > 0 ? F[i - 1] : null;
    if (!a || t >= b.t) return { x: b.x, y: b.y, z: b.z, gapS: Math.abs(t - b.t) / 1000 };
    const u = clamp((t - a.t) / Math.max(1, b.t - a.t), 0, 1);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, gapS: Math.min(t - a.t, b.t - t) / 1000 };
  }
  // (iteration 2 of review round 3, F3) two airborne bodies drawn closer than a planform clearance (half the sum of the two spans
  // + 15 m) while their reports, interpolated at the display time, are at least twice that apart, are pushed apart along their
  // separation: a separation offset (tr.sepOff, added to the target in step()) grows at <= 3 m/s where it is needed and decays at
  // 1 m/s where it is not; the body farther from a real fix (inside a recorder hole) takes the larger share. Two pattern
  // aircraft on base / final were drawn 9 m apart inside a hole whose reports kept them 270-600 m apart. [inf: 15 m, 3 / 1 m/s]
  airSeparate(tDisp, dt) {
    const A = []; for (const tr of this.tracks.values()) { const D = tr.disp; if (D.valid && !D.ground && tr.inView && !tr.hidden && D.alpha > 0.02 && tr.dims && !tr.vehicle) A.push(tr); else if (tr.sepOff) tr.sepOff = null; }
    if (A.length < 2 && !A.some(t => t.sepOff)) return;
    const need = new Map();
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const p = A[i], q = A[j], P = p.disp, Q = q.disp, dx = P.x - Q.x, dy = P.y - Q.y, dz = P.z - Q.z, d = Math.hypot(dx, dy, dz);
      const clr = 0.5 * ((p.dims.span || 11) + (q.dims.span || 11)) + 15; if (d >= clr) continue;
      const rp = this.repAt(p, tDisp), rq = this.repAt(q, tDisp); if (!rp || !rq) continue;
      if (Math.hypot(rp.x - rq.x, rp.y - rq.y, rp.z - rq.z) < 2 * clr) continue;      // reported that close: formation / an unresolved echo
      const wp = rp.gapS + rq.gapS > 0.1 ? rp.gapS / (rp.gapS + rq.gapS) : 0.5, ex = clr - d + 2;
      const u = d > 0.5 ? [dx / d, dy / d, dz / d] : [1, 0, 0];
      const np = need.get(p) || [0, 0, 0], nq = need.get(q) || [0, 0, 0];
      for (let k = 0; k < 3; k++) { np[k] += u[k] * ex * wp; nq[k] -= u[k] * ex * (1 - wp); }
      need.set(p, np); need.set(q, nq); this.counters.airSeparate = (this.counters.airSeparate || 0) + 1;
    }
    for (const tr of A) {
      const n = need.get(tr), o = tr.sepOff || [0, 0, 0];
      const tgt = n ? [o[0] + n[0], o[1] + n[1], o[2] + n[2]] : [0, 0, 0], lim = (n ? 3 : 1) * dt;
      const dv = [tgt[0] - o[0], tgt[1] - o[1], tgt[2] - o[2]], m = Math.hypot(...dv), f = m > lim ? lim / m : 1;
      const nx = [o[0] + dv[0] * f, o[1] + dv[1] * f, o[2] + dv[2] * f];
      tr.sepOff = Math.hypot(...nx) > 0.01 ? nx : null;
    }
  }
  // (review round 3, M1 / m4) a SILENT aircraft (stale: drawn where it was last placed, inferred) that lies in the way of a heard
  // ground aircraft's next 5 s of motion - its own target path, sampled - is faded out before the two touch (planforms within
  // 1 m): the heard aircraft's fixes are observed, the silent one's position only inferred, and it has evidently moved. Fix
  // round 2 faded it only after a margin-0 overlap. [inf: 5 s, 1 m]
  staleAhead(tDisp) {
    const S = []; for (const q of this.tracks.values()) if (q.stale && !q.staleAir && !q.fadeOut && q.disp.valid && q.disp.ground && q.dims && !q.hidden && !(q.park && q.park.inside) && q.disp.alpha > 0.01) S.push(q);
    if (!S.length) return;
    const o = { peek: true };
    for (const tr of this.tracks.values()) {
      if (tr.stale || tr.fadeOut || tr.vehicle || !tr.dims || !tr.disp.valid || !tr.disp.ground || !(tr.disp.gs > 0.3) || !(tr.disp.alpha > 0.01)) continue;
      const near = S.filter(q => !q.staleOverrun && Math.hypot(q.disp.x - tr.disp.x, q.disp.z - tr.disp.z) < 140); if (!near.length) continue;
      const rp = tr.restPose, rh = tr._raw;
      // (a silent aircraft PARKED at a spot - an apron, a tie-down - is avoided by the routes, routeBlock, and faded only when
      // the heard one is about to touch it (<= 1.5 s, 0.5 m): faded early it would come back somewhere else when heard again)
      for (const dtF of [0.5, 1.5, 3, 5]) {
        const q = this.target(tr, tDisp + dtF * 1000, o); if (!q.ground) break;
        const B = bodyOf(tr.dims, q.x, q.z, q.gs > 0.5 ? toDeg(bearR(q.vx, q.vz)) : tr.disp.hdg);
        for (const sq of near) { if (sq.staleOverrun || (sq.park && dtF > 1.5)) continue;
          if (overlaps(B, bodyOf(sq.dims, sq.disp.x, sq.disp.z, sq.disp.hdg), sq.park ? 0.5 : 1.0)) { sq.staleOverrun = true; this.counters.staleAhead = (this.counters.staleAhead || 0) + 1; } }
      }
      tr.restPose = rp; tr._raw = rh;
    }
  }
  gone(tr, why) { if (!tr.disp.valid || !(tr.disp.alpha > 0.01)) { this.remove(tr); return; } tr.fadeOut = true; tr.goneWhy = why; }
  // a ground track without a position for MOVING_LOST_MS: parked (kept), hangared (hidden), or lost (faded out)
  // the pose a ground track rests at when its signal ends: the rest pose of its NEWEST still run, else its newest fix -
  // never an older parking pose (fix round 1: a departed aircraft went back to the spot it had left, up to 1.3 km away)
  lastPose(tr, lf) {
    const R = lf.stillRun ? (tr.rests.get(lf.stillRun[0]) || this.restOf(tr, lf)) : null;
    if (R) return { x: R.x, z: R.z, hdg: R.hdg, spot: R.spot || null, rule: R.rule };
    // (fix round 2) a moving fix: where the drawn target came to rest after it - the braking stop of extrapolate(), which the
    // body has followed - so the stale pose is continuous with the drawing
    const o = this.extrapolate(tr, lf, 600, {}), h = o.hd != null ? o.hd : (lf.gsm > 0.5 ? lf.dir : lf.hd);
    return { x: o.x, z: o.z, hdg: h != null ? toDeg(h) : null, spot: null, rule: lf.gsm > 0.5 ? 'stopped after the newest fix [inf]' : 'newest fix' };
  }
  // where an aircraft can be left standing: an apron / helipad, or a taxilane at a hangar door (T-hangar rows); never a
  // runway or a taxiway (data/hwd_airport.json: every Phase 1 spot lies on 'apron' or 'helipad') [inf]
  // (round 10) ended: the signal ended here - on a taxi lane too, between the hangars, the aircraft has been left there. It took the lane's mapped strip for a taxiway, and one that fell silent 3 to 4 m beside the
  // line was parked on one map and not on the next. An aircraft that is still heard stands on a lane at a hangar's door only within DOOR_M of it (was 15 m: between two rows of T-hangars every place of the lane, its
  // centre line too, lies within 15 m of one, and an aircraft standing there has stopped) [inf]
  parkablePlace(x, z, heli, ended = false) {
    if (!this.site) return true;
    const s = this.site.surface(x, z);
    if (s === 'apron' || s === 'helipad') return true;
    if (s === 'taxilane') return ended || !!(this.parking && this.parking.hangarNear(x, z, DOOR_M));
    return heli && s === 'grass';
  }
  groundLost(tr, now, lf) {
    const P = this.lastPose(tr, lf), heli = tr.dims && tr.dims.cls === 'heli';
    const H = this.parking && this.parking.hangarNear(P.x, P.z);
    const slow = (lf.gs ?? 0) < 8;
    if (H && slow) {
      if (tr.park && tr.park.pose && Math.hypot(tr.park.pose.x - P.x, tr.park.pose.z - P.z) > REACQ_PARK_M) this.releasePark(tr, lf.t, 'left the spot');
      tr.stale = true; tr.hidden = true; tr.stalePose = { x: P.x, z: P.z, hdg: P.hdg };
      tr.park = { ...(tr.park || {}), spotId: tr.park ? tr.park.spotId : null, kind: 'hangar', zone: H.hangar.name || 'hangar', src: 'inf', inside: true, hangar: H.hangar.id, pose: tr.stalePose };
      this.counters.hangared++; this.event({ t: lf.t, kind: 'hangar_in', type: 'hangar_in', key: tr.key, rwy: null, spot: tr.park.spotId || null, src: 'inf', rule: `signal ended ${H.d.toFixed(1)} m from ${H.hangar.name || 'a hangar'} (<= 8 m)`, cls: tr.dims && tr.dims.cls, tower: towerStatus(lf.t) });
      this.saveParkedSoon(); return;
    }
    // fix round 2: the aircraft STAYS where it was last placed, whatever the surface - it is drawn there, stale, until it is
    // heard again (then it moves on from this pose: the continuation anchor of ingest) or LOST_KEEP_MS / PARK_KEEP_MS pass.
    // Standing still on an apron / helipad / taxilane it is parked there; elsewhere (a taxiway, a run-up pad, a
    // runway) its phase is 'no_signal' (inferred). Before, it faded out and reappeared minutes later where it had stood.
    if (Math.hypot(P.x, P.z) > GROUND_VIEW_M) { this.gone(tr, 'ground lost off the HWD site'); return; }   // (OAK: not drawn anyway)
    // (review round 3, M1) a take-off that continued silently (runwayCont) has left: hidden, kept until heard again
    { const C = !heli && !tr.vehicle ? this.runwayCont(tr, lf) : null;
      if (C && C.depart) { tr.stale = true; tr.staleAir = true; tr.staleSince = now; tr.stalePose = null; this.releasePark(tr, lf.t, 'departed'); this.counters.silentDeparted = (this.counters.silentDeparted || 0) + 1; return; } }
    tr.stale = true; tr.staleSince = now; tr.stalePose = { x: P.x, z: P.z, hdg: P.hdg, rule: P.rule, src: 'inf' };
    // the park record is the one at this pose; a record of another (older) pose is released
    if (tr.park && tr.park.pose && Math.hypot(tr.park.pose.x - P.x, tr.park.pose.z - P.z) > REACQ_PARK_M) this.releasePark(tr, lf.t, 'left the spot');
    if ((lf.gs ?? 0) < 1 && !lf.strip && this.parkablePlace(P.x, P.z, heli, true)) { if (!tr.park) this.parkAt(tr, P, lf.t, 'signal ended standing here'); }
    else this.counters.groundLostKept = (this.counters.groundLostKept || 0) + 1;
    this.saveParkedSoon();
  }
  // (round 10, second look) an aircraft whose signal ended on a taxi lane between tie-downs was drawn there, across the painted lines, until the end of the hour. It did not stay there: in all recorded hours 44 silences
  // of more than 2.5 minutes begin on such a lane, and not one of the aircraft was heard again at the same place. The three silent for less than 10 minutes had taxied on; of the other 41, 20 stood on a tie-down within
  // 15 m of it when heard again [obs]. The pilot stops in front of the place, switches off, and the aircraft is pushed back onto it. So after HAND_WAIT_S without a report it is turned slowly and pushed back,
  // tail first all the way, on a curve of one radius that ends on the place in its direction. Which place: the free one that fits and takes the least time; that is the right one in 12 of the 20 recorded cases, the
  // nearest one in 3 [obs]. Movement and place are inferred and marked so. Where no place fits, or the way is not clear, it stays where it was heard. Heard again, it drives on from where it is drawn (anchorAt)
  handBack(tr, t) {
    const c = tr.ctl, T = tr.dims; if (tr.hand || t < (tr.handT ?? tr.last.t + HAND_WAIT_S * 1000)) return;
    tr.handT = Infinity;
    if (!T || T.cls === 'heli' || T.cls === 'jet' || tr.vehicle || tr.staleAir || tr.hidden || !tr.stalePose || (tr.park && tr.park.inside) || !this.parking || !this.net.ok) return;
    if (!c || !c.ground || Math.abs(c.v) > 0.05 || !(tr.disp.alpha > 0.99)) { tr.handT = t + 5000; return; }
    const f = hvR(c.psi), a = T.xMain - T.ant, x = c.x + f[0] * a, z = c.z + f[1] * a;   // (its antenna)
    let lane = false; for (const k of this.net.cand(x, z)) { const e = this.net.E[k]; if (/^taxi(lane|way)$/.test((this.net.ways[e.w] || {}).kind) && this.net.proj(e, x, z).d <= HAND_LANE_M) { lane = true; break; } } if (!lane) return;
    const P = this.handPlan(tr, t); if (!P) return; if (P.busy) { tr.handT = t + P.busy * 1000; return; }
    tr.hand = P; this.parking.occupy(tr.key, P.spot); this.counters.handBack = (this.counters.handBack || 0) + 1;
  }
  // -> { spot, t0, dur, turn: { x, z: the point it turns about, abeam the main wheels, r, h, sg, a, T }, arc: { x, z, h: the place, k: curvature, len }, end } | { busy: s to wait } where another aircraft is in the way or comes by | null
  handPlan(tr, t) {
    const c = tr.ctl, T = tr.dims, r = Math.max((T.track || 2.4) / 2, HAND_R), L = [];
    for (const s of this.parking.near(c.x, c.z, HAND_M + 3)) {
      const own = this.parking.occupancy().get(s.id) === tr.key;   // (the place it counts as parked at while it stands on the lane beside it: matched within MATCH_R, not driven onto)
      if (s.kind !== 'tiedown' || s.hdg == null || s.ref !== 'tee_junction' || (this.parking.occupancy().has(s.id) && !own) || (tr.park && tr.park.spotId && !own) || (s.cap != null && T.span > s.cap + PARK_RULES.SPAN_TOL)) continue;
      const p = this.parking.parkPose(s, T, { x: c.x, z: c.z, hdg: null }), hE = p.hdg * D2R, D = Math.hypot(c.x - p.x, c.z - p.z); if (D > HAND_M || D < 1) continue;
      // the smallest turn, the tail going back in it, after which a curve of one radius, driven backwards, ends at p in the direction hE: its direction is then as far off the chord as hE, on the other side
      for (const sg of [1, -1]) {
        const wx = c.x - Math.cos(c.psi) * r * sg, wz = c.z - Math.sin(c.psi) * r * sg, at = (a) => { const h = c.psi + sg * a; return [wx + Math.cos(h) * r * sg, wz + Math.sin(h) * r * sg, h]; };
        const err = (a) => { const q = at(a); return wrapPi(q[2] - 2 * bearR(q[0] - p.x, q[1] - p.z) + hE) * sg; }; let a = null, e0 = err(0);
        if (Math.abs(e0) < D2R) a = 0; else for (let u = 2 * D2R; u <= Math.PI && a == null; u += 2 * D2R) { const e1 = err(u); if (e0 < 0 && e1 >= 0 && e1 - e0 < 0.5) { let lo = u - 2 * D2R, hi = u; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (err(m) < 0) lo = m; else hi = m; } a = hi; } e0 = e1; }
        if (a == null) continue; const q = at(a), D1 = Math.hypot(q[0] - p.x, q[1] - p.z), off = wrapPi(bearR(q[0] - p.x, q[1] - p.z) - hE); if (Math.abs(off) > HAND_DEG * D2R || D1 < 1) continue;
        const len = Math.abs(off) < 1e-3 ? D1 : D1 * off / Math.sin(off), Tt = a > 0 ? trapT(a / D2R, TUG_W, TUG_ACC) + HAND_PAUSE_S : 0;
        L.push({ spot: s, t0: t, dur: Tt + trapT(len, HAND_V, HAND_ACC), turn: { x: wx, z: wz, r: -r * sg, h: c.psi, sg, a, T: Tt }, arc: { x: p.x, z: p.z, h: hE, k: 2 * off / len, len }, end: { x: p.x, z: p.z, hdg: p.hdg } });
      } }
    if (!L.length) return null; L.sort((a, b) => a.dur - b.dur);
    const obs = []; for (const q of this.tracks.values()) if (q !== tr && q.dims && !q.vehicle && q.disp.valid && q.disp.ground && !q.hidden && !q.staleAir && !(q.park && q.park.inside) && q.disp.alpha > 0.01 && Math.hypot(q.disp.x - c.x, q.disp.z - c.z) < 60) obs.push(bodyOf(q.dims, q.disp.x, q.disp.z, q.disp.hdg));
    // (nobody comes by in that time, by the reports already received: no way between two of them within 35 m)
    for (const q of this.tracks.values()) { if (q === tr || q.stale || !q.disp.ground || !q.dims) continue; const F = q.fx; for (let i = 0; i + 1 < F.length; i++) { const a = F[i], b = F[i + 1]; if (b.t < t || a.t > t + (L[0].dur + 20) * 1000 || !a.ground || !b.ground) continue; const dx = b.px - a.px, dz = b.pz - a.pz, l2 = dx * dx + dz * dz; if (l2 < 9 && (b.gsm || 0) < 1) continue; const u = clamp(((c.x - a.px) * dx + (c.z - a.pz) * dz) / (l2 || 1), 0, 1); if (Math.hypot(a.px + dx * u - c.x, a.pz + dz * u - c.z) < 35) return { busy: 10 }; } }
    const ok = (q, m) => { const B = bodyOf(T, q.x, q.z, toDeg(q.h)), S = B.S = samples(T, q.x, q.z, toDeg(q.h)); return S.gear.every(p => this.paved(p[0], p[1])) && !(this.site && S.outline.concat(S.fus).some(p => this.site.building(p[0], p[1]))) && !obs.some(o => overlaps(B, o, m)); };
    for (const P of L) { let good = ok(handAt(P, P.dur), 1.0); for (let k = 1; k <= 40 && good; k++) good = ok(handAt(P, P.dur * k / 40), 0.3); if (good) return P; }
    return obs.length ? { busy: 60 } : null;
  }
  // the pose of a pushed aircraft as the target of the display time t, and its end: parked on the place
  handPose(tr, t, o) {
    const P = tr.hand, q = handAt(P, (t - P.t0) / 1000), end = t >= P.t0 + P.dur * 1000, why = 'signal ended on the taxi lane; pushed back onto a free tie-down beside it [inf]'; tr.physOff = null;
    if (end) { Object.assign(q, { x: P.end.x, z: P.end.z, h: P.end.hdg * D2R, v: 0, w: 0, pv: 0 }); }
    tr.stalePose = { x: q.x, z: q.z, hdg: toDeg(q.h), rule: why, src: 'inf' };
    Object.assign(o, { x: q.x, z: q.z, y: this.groundY(q.x, q.z), vx: 0, vz: 0, vy: 0, gs: Math.max(q.v, q.pv), hd: q.h, stop: end, rest: end ? tr.stalePose : null, mode: 'hand' });
    const c = tr.ctl; if (!c) { tr.hand = null; return; } const f = hvR(q.h);
    Object.assign(c, { x: q.x, z: q.z, y: o.y, psi: wrapPi(q.h), v: -q.v, vx: -f[0] * q.v, vz: -f[1] * q.v, vy: 0, w: q.w, pv: q.pv, trail: { x: [q.x], z: [q.z], s: [0] }, s: 0, hw: 0, po: [0, 0], lock: end ? { x: q.x, z: q.z, psi: wrapPi(q.h), t, chk: true } : null, push: false, behind: false, pivotObs: false });
    if (!end) return; tr.hand = null; tr.handed = true; tr.phys = null; tr._stT = null; tr._stH = c.psi;   // (it stands: no label of a turn after it)
    if (tr.park) Object.assign(tr.park, { spotId: P.spot.id, kind: P.spot.kind, zone: P.spot.zone, src: 'inf', pose: { ...P.end }, headed: true, hdgSrc: 'the direction of the place', t0: t });
    else this.parkAt(tr, { ...P.end, spot: P.spot }, t, why);
    this.saveParkedSoon();
  }
  parkAt(tr, P, t, why) {
    let spot = P.spot || null;
    if (!spot && this.parking && tr.dims) { const m = this.parking.match({ x: P.x, z: P.z, hdg: P.hdg, ant: [P.x, P.z] }, tr.dims, { heli: tr.dims.cls === 'heli', key: tr.key }); if (m && m.ok) spot = m.spot; }
    if (spot && this.parking) this.parking.occupy(tr.key, spot);
    tr.park = { spotId: spot ? spot.id : null, kind: spot ? spot.kind : 'unspotted', zone: spot ? spot.zone : (this.site && this.site.apronAt(P.x, P.z) ? this.site.apronAt(P.x, P.z).name : null), src: 'inf', inside: false, pose: { x: P.x, z: P.z, hdg: P.hdg }, headed: false, hdgSrc: null, t0: t };
    this.counters.parked++;
    this.event({ t, kind: 'park', type: 'park', key: tr.key, rwy: null, spot: tr.park.spotId, src: 'inf', rule: why, cls: tr.dims && tr.dims.cls, tower: towerStatus(t) });
  }
  remove(tr) { tr.removed = true; if (tr.hand) this.parking.release(tr.key); this.releasePark(tr, this.dataNow, 'removed'); for (const e of this.classifier.flush(tr, this.dataNow)) this.event(e); this.tracks.delete(tr.key); this.counters.removed++; if (tr.park || tr.stale) this.saveParkedSoon(); }
  clearParked() { for (const tr of [...this.tracks.values()]) if (tr.stale) this.remove(tr); this.saveParked(); }
  releasePark(tr, t, why) {
    if (!tr.park) return; const p = tr.park; tr.park = null; tr.hidden = false; tr.unparkT = Math.max(tr.unparkT || 0, t);
    if (this.parking) this.parking.release(tr.key);
    if (p.spotId || p.kind) this.event({ t, kind: 'unpark', type: 'unpark', key: tr.key, rwy: null, spot: p.spotId || null, src: p.src || 'obs', rule: why, cls: tr.dims && tr.dims.cls, tower: towerStatus(t) });
  }
  // D6 display window with hysteresis: <= 5 NM and <= 3,000 ft AGL (on the ground: anywhere within the window)
  view(tr) {
    const D = tr.disp; if (!D.valid) { tr.inView = false; return; }
    tr._viewT = this._lastNow; if (!tr.hidden && D.alpha > 0.02) tr._visT = this._lastNow;   // (listed() below)
    const r = Math.hypot(D.x, D.z) / NM, hAgl = (D.y - this.groundY(D.x, D.z)) / FT;
    const k = tr.inView ? VIEW_HYST : 1;
    tr.inView = r <= VIEW_NM * k && (D.ground ? r * NM <= GROUND_VIEW_M && !tr.dupOf : hAgl <= VIEW_FT * k) && !tr.dupOf;
  }

  // ---------------------------------------------------------------- display target at display time t
  restOf(tr, f) {
    if (!f || !f.stillRun) return null; const k = f.stillRun[0];
    let P = tr.rests.get(k); const run = tr.fx.filter(q => q.stillRun && q.stillRun[0] === k);
    // (round 10: a heading that was only assumed is looked at again with every new report as long as nothing of the aircraft has been drawn: the first report of a stand comes before the one that shows its way out)
    const tN = tr.fx[tr.fx.length - 1].t, again = P && P.assumed && P.assumed !== tN && !(tr.disp.valid && tr.disp.alpha > 0.01);
    if (P && !again && (P.n === run.length || run.length < P.n)) return P;   // (fewer: older fixes dropped from the buffer)
    // median antenna position of the still fixes -> main-gear origin (dims.ant behind the nose, xMain behind the nose)
    // (fix round 2: the DISPLAY positions - px / pz, snapped onto the pavement where the GNSS fix fell beside it)
    const xs = run.map(q => q.px ?? q.x), zs = run.map(q => q.pz ?? q.z); const ax = median(xs), az = median(zs);
    const hs = run.filter(q => q.th != null).map(q => q.th);
    let hdg = hs.length ? circMedianDeg(hs) : null, hdgReal = hs.length > 0, hsrc = hs.length ? 'obs (true_heading)' : null;
    if (hdg == null) { const i0 = tr.fx.indexOf(run[0]); for (let i = i0; i >= Math.max(0, i0 - 6); i--) { const q = tr.fx[i]; if (q.gsm > 1 && q.dir != null) { hdg = toDeg(q.dir); hsrc = 'inf (direction of the last motion)'; break; } } }
    const isPark = run.some(q => q.ph === 'parked' || (q.pi && q.pi.heliPark));
    let pose = { x: ax, z: az, hdg, hdgReal, ant: [ax, az], src: 'obs', rule: 'median of the still fixes' };
    const T = tr.dims; const toOrigin = (p, hd) => { if (hd == null || !T) return p; const fv = hvR(hd * D2R), d = T.xMain - T.ant; return { ...p, x: p.ant[0] - fv[0] * d, z: p.ant[1] - fv[1] * d }; };
    let spot = null;
    if (isPark && this.parking && T) {
      const m = this.parking.match(toOrigin(pose, hdg), T, { heli: T.cls === 'heli', key: tr.key });
      if (m && m.ok) { spot = m.spot; const pp = this.parking.parkPose(spot, T, toOrigin(pose, hdg)); pose = { ...pose, x: pp.x, z: pp.z, hdg: pp.hdg ?? hdg, src: pp.src, rule: pp.rule, headed: spot.hdg != null && (spot.ref === 'tee_junction' || spot.ref === 'rule_point') };
        if (pose.hdg == null) { pose.hdg = this.faceTaxi(pose.x, pose.z); hsrc = 'inf (nose toward the nearest taxi line)'; } else if (pose.headed) hsrc = 'spot heading (' + (spot.hdgSrc || 'inf') + ')'; }
    }
    // (round 10: no true heading and never heard moving before it stood here: it faces the way it leaves by, where the reports already received show it (leaveDir), else the nearest taxi line as before. Facing the line,
    // two aircraft of the pat window turned through 175 and 200 deg within a few metres to set off)
    // (and one that was not heard moving since its last stand, a position error away, still stands the way it stood there: the search above ends six reports back, and a single at its hold for eight minutes
    // was turned to 120, 217 and 213 deg from one stand to the next, by the taxi lines beside it)
    let q0 = null; if (!spot && T && T.cls !== 'heli') { const i0 = tr.fx.indexOf(run[0]); for (let i = i0 - 1; i >= 0; i--) { const q = tr.fx[i]; if (!q.ground || (q.gsm || 0) > 1) break; if (q.stillRun && q.stillRun[0] !== k) { q0 = tr.rests.get(q.stillRun[0]); break; } } if (q0 && (q0.hdg == null || q0.inHangar)) q0 = null; }
    const nac = Math.min(...run.map(q => q.nacp ?? 8)), lim = nac >= 11 ? 3 : nac >= 10 ? 10 : nac >= 9 ? 20 : 25;
    if (!spot) { if (pose.hdg == null) { const st = q0 && !q0.assumed && Math.hypot(ax - q0.x, az - q0.z) <= lim, lv = !st && T && T.cls !== 'heli' && !tr.vehicle && !isPark ? this.leaveDir(tr, run[run.length - 1]) : null;
        pose.hdg = st ? q0.hdg : lv != null ? toDeg(lv) : this.faceTaxi(ax, az); hsrc = st ? 'inf (as at its last stand)' : lv != null ? 'inf (the way it leaves by)' : 'inf (nose toward the nearest taxi line)'; if (!st) pose.assumed = tN; } pose = toOrigin(pose, pose.hdg); }
    // (round 7, N3) an aircraft does not back up under its own power: a rest run whose positions lie behind or beside the last rest pose (more than 60 deg off its nose), no
    // farther than the reported position accuracy (NACp 8: 25 m, 9: 20 m, 10: 10 m, 11: 3 m), with no fix faster than 1 m/s between them, is the same place - a single holding
    // short with NACp 9 was driven 18 m back and forth across its hold bar, turning 215 deg each time [inf: the angle, the use of NACp]
    if (q0 && pose.hdg != null) { { const dx = pose.x - q0.x, dz = pose.z - q0.z, d = Math.hypot(dx, dz);
        if (d > 0.5 && d <= lim && Math.abs(wrapPi(bearR(dx, dz) - q0.hdg * D2R)) > 60 * D2R && !(hdgReal && Math.abs(wrapPi((hdg - q0.hdg) * D2R)) > 60 * D2R)) { pose = { ...pose, x: q0.x, z: q0.z, hdg: hdgReal ? hdg : q0.hdg, rule: 'the last rest pose (scatter behind the nose)' }; this.counters.restScatter = (this.counters.restScatter || 0) + 1; } } }
    if (spot && spot.door && T) pose = this.clearOfDoor(pose, T);
    P = { ...pose, n: run.length, spot, isPark, hsrc, t0: k };   // t0 = the run's stable start (classifier run0)
    // standing inside a hangar footprint (its own still fixes put it there): it is in the hangar - not drawn through the walls
    // (fix round 1: helicopters and a T-hangar single were drawn inside closed hangars) [inf: no doors are modelled]
    if (this.site) { const bA = this.site.buildingAt(ax, az); const bd = bA && (/hangar/.test(bA.kind || '')); if (bd && !(spot && this.parking && (this.parking.byId.get(spot.id) || {}).door)) { P.inHangar = bA.name || bA.kind; } }
    if (pose.inWall) P.inHangar = pose.inWall;
    tr.rests.set(k, P); if (tr.rests.size > 12) tr.rests.delete(tr.rests.keys().next().value);
    if (isPark) this.notePark(tr, P, run[run.length - 1].t);
    return P;
  }
  // (2026-12-24) the parking place at a hangar door (data/hwd_airport.json door_spot). Its position is that of the antenna, a few metres off the wall; whether aircraft stand there nose in or tail in is
  // not known (F-064), and no door is modelled: an aircraft whose own reports have it nose out stood with its tail 4 m deep in the closed wall. It is drawn in front of the wall instead: moved along its own axis,
  // away from the hangar, until nothing of it is over the building, and half a metre more [inf]. Where 12 m do not do, it counts as in the hangar, like everybody else
  clearOfDoor(p, T) {
    if (!this.site || p.hdg == null) return p; const f = hvR(p.hdg * D2R), over = (d) => { const S = samples(T, p.x + f[0] * d, p.z + f[1] * d, p.hdg); return S.outline.concat(S.fus, S.gear).filter(q => this.site.building(q[0], q[1])); }, h = over(0); if (!h.length) return p;
    const sg = h.reduce((a, q) => a + (q[0] - p.x) * f[0] + (q[1] - p.z) * f[1], 0) > 0 ? -1 : 1; for (let d = 0.25; d <= 12; d += 0.25) if (!over(sg * d).length) { const m = sg * (d + 0.5); return { ...p, x: p.x + f[0] * m, z: p.z + f[1] * m, src: 'inf', rule: `${p.rule}; moved ${Math.abs(m).toFixed(1)} m ${m > 0 ? 'forward' : 'back'}, clear of the closed hangar [inf]` }; }
    const b = this.site.buildingAt(h[0][0], h[0][1]); return { ...p, inWall: (b && (b.name || b.kind)) || 'hangar' };
  }
  faceTaxi(x, z) { const L = this.net.ok ? this.net.projLinks(x, z) : []; if (!L.length) return 0; if (L[0].d >= 1) return toDeg(bearR(L[0].px - x, L[0].pz - z));
    // (round 7 iteration 2, Q1: on the line itself - along it, toward its end that leads on, else the farther one: it used to be north, and a single at the end of a lane swung round for it)
    const q = L[0], E = q.L, dA = this.net.adj[E.a].length, dB = this.net.adj[E.b].length, fwd = (dA > 1) !== (dB > 1) ? dB > 1 : q.s < E.len / 2; return toDeg(fwd ? bearR(q.ux, q.uz) : bearR(-q.ux, -q.uz)); }
  notePark(tr, P, t) {
    if (tr.unparkT && t <= tr.unparkT) return;     // a still run that ended before the aircraft left its spot: not parked again
    if (tr.stale) return;                          // a silent track keeps the record groundLost gave it
    const prev = tr.park;
    if (prev && prev.t0 === P.t0 && (prev.spotId || null) === (P.spot ? P.spot.id : null)) { prev.pose = { x: P.x, z: P.z, hdg: P.hdg }; return; }
    if (prev && prev.t0 !== P.t0) this.releasePark(tr, t, 'parked elsewhere');
    if (P.spot && this.parking) this.parking.occupy(tr.key, P.spot);
    tr.park = { spotId: P.spot ? P.spot.id : null, kind: P.spot ? P.spot.kind : 'unspotted', zone: P.spot ? P.spot.zone : (this.site && this.site.apronAt(P.x, P.z) ? this.site.apronAt(P.x, P.z).name : null), src: P.spot ? P.spot.src : 'obs',
      inside: false, pose: { x: P.x, z: P.z, hdg: P.hdg }, headed: !!P.headed, hdgSrc: P.hsrc, t0: P.t0 };
    this.counters.parked++;
    this.event({ t: P.t0, kind: 'park', type: 'park', key: tr.key, rwy: null, spot: tr.park.spotId, src: tr.park.src, rule: P.spot ? `matched to ${P.spot.kind} spot (${P.rule})` : 'parked off the Phase 1 spots (own pose)', cls: tr.dims && tr.dims.cls, tower: towerStatus(P.t0) });
    this.saveParkedSoon();
  }
  // (round 5, V2 / V6) the target with the PLAN -> FIX HAND-OVER blended: when a reconstructed take-off (tr.xplan, ending airborne at its
  // first airborne fix) hands over to fix-following, the plan's end state (position, height, velocity, vertical speed) and the
  // fix-following target at that instant differ a little (a 1-m lateral step and a 1-deg turn in case S; 438 -> 977 ft/min and +6 kt in 3 s
  // on a forced climb-out). The difference is blended out over Tb = 5-12 s with quintic weights (value and slope at the hand-over,
  // no step in acceleration at either end), Tb long enough that the blend adds <= 0.6 m/s2 of speed change, <= 1 m/s2 of vertical and
  // <= 0.5 m/s2 (3 deg of bank) + 0.2 m/s2 of lateral acceleration [inf: the limits]. Only fix-following airborne targets are blended
  target(tr, t, o) {
    const r = this.target0(tr, t, o), H = tr._ho;
    if (!H || t <= H.t1) return r;
    const tau = (t - H.t1) / 1000;
    if (!H.d) { if (tau > 1) { tr._ho = null; return r; }
      const X = H.X, E = {}; this.samplePlan(X, X.t1, E); const Q = this.target0(tr, X.t1, { peek: true, noX: true });
      // (the blend starts from the BODY's state when it is airborne: a body that left the roll a few metres behind its plan - TO_OVER_V
      // keeps it from racing to close the gap - is not pulled onto the fix-following target at the full follower stiffness after the join)
      { const c = tr.ctl; if (c && !c.ground && D_OK(c)) Object.assign(E, { x: c.x, z: c.z, y: c.y, vx: c.vx, vz: c.vz, vy: c.vy || 0, ground: false }); }
      if (Q.ground || E.ground) { tr._ho = null; return r; }
      const d = { x: E.x - Q.x, z: E.z - Q.z, y: E.y - Q.y, vx: E.vx - Q.vx, vz: E.vz - Q.vz, vy: (E.vy || 0) - (Q.vy || 0) };
      const sp = Math.max(1, Math.hypot(Q.vx, Q.vz)), ux = Q.vx / sp, uz = Q.vz / sp, dAl = d.vx * ux + d.vz * uz, dLat = -d.vx * uz + d.vz * ux;
      // (the ALONG-track position difference - the body a few tens of metres behind the fix-following target after a plan whose roll it could
      // not quite follow - is taken out separately and slowly, at <= HO_AL_V of extra speed (TbA up to HO_AL_MAX_S): closing 40 m in a 12-s
      // blend flew a forced single 18 kt faster than its fixes; an along-track offset of that size is within the ADS-B position latency
      // at that speed) [inf: 0.6 m/s, 90 s]
      const pAl = d.x * ux + d.z * uz; d.x -= pAl * ux; d.z -= pAl * uz; H.dAl = pAl; H.TbA = Math.max(HO_MIN_S, Math.min(HO_AL_MAX_S, 1.875 * Math.abs(pAl) / HO_AL_V));
      H.Tb = clamp(Math.max(HO_MIN_S, 3.94 * Math.abs(dAl) / 0.6, 3.94 * Math.abs(dLat) / 0.5, Math.sqrt(5.8 * Math.hypot(d.x, d.z) / 0.2)), HO_MIN_S, HO_MAX_S);
      // (round 6 iteration 2, K3) the VERTICAL part has its own, short time: blended over the 5-12 s of the lateral part, a plan's surplus climb rate carried
      // the body up to 99 ft above its reports, and it dived back at -1,000 ft/min [inf: 3-6 s]
      H.TbV = clamp(Math.max(3, 3.94 * Math.abs(d.vy) / 1.5, Math.sqrt(5.8 * Math.abs(d.y) / 0.5)), 3, 6);
      // (round 6, H2 / H5) and the LATERAL ACCELERATION difference (the plan's turn at its end against the fix-following target's), blended out
      // over Tb as well, so the target's turn rate is continuous at the hand-over: matching only position and velocity, it stepped from the
      // plan's to the fixes' at the join - a forced climb-out banked at +19 deg rolled to -14 and back to +5 deg within ~5 s
      { const X0 = {}, X1 = {}; this.samplePlan(X, X.t1 - 200, X0); this.samplePlan(X, X.t1, X1); const Q1 = this.target0(tr, X.t1 + 200, { peek: true, noX: true });
        if (!X0.ground && !X1.ground && !Q1.ground) { const ex = (X1.vx - X0.vx) / 0.2, ez = (X1.vz - X0.vz) / 0.2, qx = (Q1.vx - Q.vx) / 0.2, qz = (Q1.vz - Q.vz) / 0.2;
          // (the LATERAL part only - across the fix target's track: the turn rate; the along-track and vertical acceleration differences were
          // carried into the blend too in a first version and pushed the speed / climb rate past both - handover_rate_frames pat 15 -> 56)
          const sQ = Math.max(1, Math.hypot(Q.vx, Q.vz)), nx = -Q.vz / sQ, nz = Q.vx / sQ, aL = clamp((ex - qx) * nx + (ez - qz) * nz, -6, 6);
          d.ax = aL * nx; d.az = aL * nz; } }
      H.d = d; this.counters.handoverBlend = (this.counters.handoverBlend || 0) + 1; if (this.debugHo) this.debugHo.push({ type: tr.info.icao, t1: H.t1, d, dAl, dLat, Tb: H.Tb, E: [E.x, E.z, E.vx, E.vz, E.vy], Q: [Q.x, Q.z, Q.vx, Q.vz, Q.vy, Q.mode] }); }
    if (tau >= Math.max(H.Tb, H.TbA || 0)) { if (!o.peek) tr._ho = null; return r; }
    if (r.ground || !/^(aa|extrap)/.test(r.mode || '')) return r;
    const u = Math.min(1, tau / H.Tb), u2 = u * u, u3 = u2 * u, u4 = u3 * u, u5 = u4 * u, Tb = H.Tb, d = H.d;
    const f = 1 - 10 * u3 + 15 * u4 - 6 * u5, f1 = (-30 * u2 + 60 * u3 - 30 * u4) / Tb, g = Tb * (u - 6 * u3 + 8 * u4 - 3 * u5), g1 = 1 - 18 * u2 + 32 * u3 - 15 * u4;
    r.x += d.x * f + d.vx * g; r.z += d.z * f + d.vz * g; r.vx += d.x * f1 + d.vx * g1; r.vz += d.z * f1 + d.vz * g1;
    // (round 6) the acceleration term: h(0) = h'(0) = 0, h''(0) = 1, and h, h', h'' all 0 at u = 1
    const hA = Tb * Tb * (0.5 * u2 - 1.5 * u3 + 1.5 * u4 - 0.5 * u5), hA1 = Tb * (u - 4.5 * u2 + 6 * u3 - 2.5 * u4);
    if (d.ax != null) { r.x += d.ax * hA; r.z += d.az * hA; r.vx += d.ax * hA1; r.vz += d.az * hA1; }
    if (H.dAl && tau < H.TbA) { const w = tau / H.TbA, w2 = w * w, w3 = w2 * w, fa = 1 - 10 * w3 + 15 * w2 * w2 - 6 * w3 * w2, fa1 = (-30 * w2 + 60 * w3 - 30 * w2 * w2) / H.TbA, sp = Math.hypot(r.vx, r.vz);
      if (sp > 1) { const ux = r.vx / sp, uz = r.vz / sp; r.x += ux * H.dAl * fa; r.z += uz * H.dAl * fa; r.vx += ux * H.dAl * fa1; r.vz += uz * H.dAl * fa1; } }
    { const Tv = H.TbV, w = Math.min(1, tau / Tv), w2 = w * w, w3 = w2 * w, w4 = w3 * w, w5 = w4 * w;
      r.y = Math.max(r.y + d.y * (1 - 10 * w3 + 15 * w4 - 6 * w5) + d.vy * Tv * (w - 6 * w3 + 8 * w4 - 3 * w5), this.groundY(r.x, r.z) + 0.3); r.vy = (r.vy || 0) + d.y * (-30 * w2 + 60 * w3 - 30 * w4) / Tv + d.vy * (1 - 18 * w2 + 32 * w3 - 15 * w4); }
    r.gs = Math.hypot(r.vx, r.vz); r.mode += '+ho'; r.recon = true;
    return r;
  }
  target0(tr, t, o) {
    const F = tr.fx, n = F.length; o.stop = false; o.hd = null; o.route = false; o.mode = ''; o.before = false; o.hideSeg = false; o.hideFade = null; o.rest = null; o.planPh = null; o.vRep = null; o.recon = false; o.rollSeg = false; o.rollUp = false; o.hdNext = null; o.dEnd = null; o.wx = o.wz = null; o.planWait = false; o.softHd = false; o.forced = false; o.planEnd = null; o.gentle = false; o.pivW = null; o.preTurn = false;
    // a stale (silent, parked) track rests where it was last heard (its newest rest pose), never at an older parking pose
    if (tr.stale && tr.stalePose) { const p = tr.stalePose; o.mode = 'stale'; Object.assign(o, { x: p.x, z: p.z, y: this.groundY(p.x, p.z), vx: 0, vz: 0, vy: 0, gs: 0, ground: true, ex: 0, stop: true, hd: p.hdg != null ? p.hdg * D2R : null }); o.rest = p; return o; }
    // a reconstructed take-off / landing that runs past the fix it was planned to (late join, review round 3): the plan, until
    // it has joined the track again
    if (tr.xplan && !o.noX) { const X = tr.xplan;
      if (t > X.t1 && !X.hoSet && !o.peek && X.segs && X.segs.length && X.segs[X.segs.length - 1].kind === 'air' && t - X.t1 < 1000) { X.hoSet = true; tr._ho = { X, t1: X.t1 }; }
      if (t >= X.t0 && t <= X.t1) { this.samplePlan(X, t, o); o.mode = 'xplan:' + X.kind + ':' + o.seg; o.recon = true; o.forced = !!X.forcedPlan; o.planEnd = X.end || null; if (X.hideSeg || X.hidden) o.hideSeg = true; return o; }
      if (t > X.t1 + 2000 && !o.peek) tr.xplan = null; }
    let i = n - 1; while (i > 0 && F[i - 1].t > t) i--;
    if (t <= F[0].t) {   // before the first fix: hidden (alpha stays 0); airborne: back along its velocity (sfo3d), <= 10 s
      this.fill(o, F[0]); o.ex = 0; o.before = true; o.mode = 'before';
      if (!F[0].ground) { const b = Math.min(10, (F[0].t - t) / 1000); o.x -= o.vx * b; o.z -= o.vz * b; o.y -= (o.vy || 0) * b; }
      // (review round 3: a ground track first heard moving - e.g. mid take-off roll after a recorder hole - keeps the fix's
      // velocity while it waits hidden at the fix, so the body appears at that speed; it used to start from rest and trail the
      // track by ~180 m, then 'hop' off the ground flag flicker of the roll)
      else if (!((F[0].gsm || 0) > 3)) { o.vx = o.vz = 0; o.gs = 0; }
      return this.restTarget(tr, o, F[0], F[0]) || o;
    }
    if (t >= F[n - 1].t) return this.extrapolate(tr, F[n - 1], (t - F[n - 1].t) / 1000, o);
    let a = F[i - 1]; const b = F[i];
    if (tr.anchor && tr.anchor.after === a && tr.anchor.t < b.t) {    // continuation anchor (ingest)
      // (round 6 iteration 2, K4: just BEFORE the anchor - a sub-step of the frame in which the new fix arrived - the continuation goes on: the segment
      // from the fix before the silence to the new one was built there, a take-off plan from the runway that then held the target for the rest of
      // the hole, and a single climbing out at 164 ft dived back to the runway at -1,800 ft/min)
      if (t < tr.anchor.t) return this.extrapolate(tr, a, (t - a.t) / 1000, o);
      a = tr.anchor; }
    // the REPORTED speeds around the display time (fix round 2): the air follower's speed cap and the re-placement limit use
    // them, not the instantaneous speed of a short-hole Hermite, which jitters with the fix timing (64 / 213 / 44 kt between
    // fixes 0.5-1 s apart of a 145-kt aircraft: the cap braked the body from 175 to 80 kt in 0.5 s and it was re-placed)
    o.vRep = Math.max(a.gsm || 0, b.gsm || 0);
    const dtm = b.t - a.t, dt = dtm / 1000, u = (t - a.t) / dtm;
    const heli = tr.dims && tr.dims.cls === 'heli';
    // a take-off or landing inside a polling hole: a timed plan - taxi path, runway roll from the ground fix's own speed,
    // climb-out / approach curve, roll-out and exit (transitionFor)
    if (a.ground !== b.ground && dt > HOLE_S && tr.dims && !heli) {
      const P = this.transitionFor(tr, a, b, dt); if (P) { if (tr.xplan === P && !o.noX) return this.target0(tr, t, o); this.samplePlan(P, t, o); o.mode = 'plan:' + P.kind + (P.fallback ? 'F' : '') + ':' + o.seg; o.forced = !!P.forcedPlan; o.planEnd = P.end || null; if ((P.far && o.ground) || P.hidden) { o.hideSeg = true; if (P.hideFade) o.hideFade = P.hideFade; } o.recon = true; return o; }
    }
    if (a.ground && b.ground) {
      // a take-off roll that starts inside the hole (taxiing / holding at a, rolling fast on the runway at b): taxi, line up
      // and roll from the line-up point to b, reaching b's speed there (fix round 1: the taxi-speed path could not do it
      // and the aircraft was re-placed onto the runway)
      if (dt > HOLE_S && tr.dims && !heli && b.gsm > TAXI_BODY_MAX && b.gsm > (a.gsm || 0) + 8) {
        const P = this.rollFor(tr, a, b, dt); if (P) { this.samplePlan(P, t, o); o.mode = 'plan:' + P.kind + ':' + o.seg; return o; }
      }
      const rt = this.restTarget(tr, o, a, b); if (rt) return rt;
      const A0 = this.endPt(tr, a), B0 = this.endPt(tr, b);
      const d = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]);
      // (round 7 iteration 2, Q1 / Q2) a hop of 3.5 to 12 m across a recorder hole: one move of its own (shortHop), or none - not a creep over the whole hole at 0.1 m/s, which the body
      // followed with a turn on the spot
      // (round 10: of up to 6 m also to a report that has it taxiing already: a single in front of the runway crept 3 m in a minute, turned 34 deg toward its way on, back, and there again)
      if (d > (a.gsm > 0.3 || b.gsm > 0.3 ? 3.5 : 2.5) && d <= ROUTE_MIN_M && dt > 20 && !heli && !tr.vehicle && (a.gsm || 0) < 2.5 && (b.gsm || 0) < (d <= 6 ? TAXI_V : 2.5) && Math.hypot(A0[0], A0[1]) < GROUND_VIEW_M) { const G = this.shortHop(tr, a, b, dt);
        if (G) { this.sampleGround(G, (t - a.t) / 1000, o); if (G.kind === 'hold') o.route = false; o.mode = G.kind; return o; } }
      // (only on the HWD site: elsewhere - OAK, 10 km away - there is no pavement model and the body is not drawn)
      if (d > ROUTE_MIN_M && !heli && Math.hypot(A0[0], A0[1]) < GROUND_VIEW_M && (dt > HOLE_S || this.offPaveSeg(tr, a, b))) {
        const G = this.groundPathFor(tr, a, b, dt);
        if (G && G.kind === 'late') { if (tr.xplan && t >= tr.xplan.t0 && t <= tr.xplan.t1) return this.target0(tr, t, o); }
        else if (G && !(G.kind === 'hold' && dt <= 20)) { this.sampleGround(G, (t - a.t) / 1000, o); o.mode = G.kind; return o; }
      }
    }
    // (round 4 iteration 3, F1) a runway roll on observed ground fixes: the smoothed roll (rollRunOf / rollSmoothAt), not the
    // Hermite through each fix - the fix TIMES of a roll jitter by 0.1-0.3 s, so a Hermite between fixes 0.4-0.7 s apart ran at
    // 37-52 kt while the reported speed (its tangents, the body's speed) stayed at 50 kt: case P's roll-out stuttered and yawed 4 deg
    if (a.ground && b.ground && dt <= HOLE_S && a === F[i - 1] && tr.dims && !heli && !tr.vehicle) {
      const Cr = this.creepOf(tr, F, i); if (Cr) { this.sampleGround(Cr.G, (t - Cr.t0) / 1000, o); o.route = false; o.mode = 'gg:creep'; return o; }
      const R = this.rollRunOf(tr, F, i); if (R) { this.rollSmoothTarget(R, t, o); return o; }
      // (round 5, V3) and a TAXI on observed ground fixes: the smoothed taxi run (taxiRunOf), not the Hermite through each fix
      const Q = this.taxiRunOf(tr, F, i); if (Q) { this.taxiSmoothTarget(Q, t, o); return o; }
    }
    // an air hole: the Hermite shape with the reported directions, travelled at the reported speeds (motion.js geoHermite) -
    // the drawn speed stays between the two reports instead of bulging to 1.5 x in the middle of a 46-s hole
    // (iteration 2, F1: a helicopter accelerating out of a hover-taxi - 17 -> 63 kt across a hole - is no exception: the plain
    // Hermite below dropped its end direction and kinked 75 deg at the next fix; the body lagged 175 m behind its reports)
    if (!a.ground && !b.ground && dt > HOLE_S && a.gsm > (heli ? 4 : 10) && b.gsm > (heli ? 4 : 10) && Math.max(a.gsm, b.gsm) < (heli ? 6 : 2.5) * Math.min(a.gsm, b.gsm)) {
      const G = this.airCurveFor(tr, a, b, dt);
      // (iteration 3) an unseen touch-and-go: the air curve between two reports lined up with a runway would have to be flown slower
      // than the type flies (the hole is too short a distance for their speeds)
      // - or the classifier has decided a touch-and-go / stop-and-go from the fixes around the hole (their runway contact by altitude)
      const tgPh = (f) => f.ph === 'touch_and_go' || f.ph === 'stop_and_go';
      if (!heli && tr.dims && G && Math.hypot(a.px, a.pz) < GROUND_VIEW_M && (tgPh(a) || tgPh(b) || this.curveMinV(tr, G, dt, a, b) < 0.93 * this.airFloor(tr, Math.min(a.gsm, b.gsm)))) {
        const P = this.touchGoFor(tr, a, b, dt, tgPh(a) || tgPh(b)); if (P) { this.samplePlan(P, t, o); o.mode = 'plan:touchgo:' + o.seg; o.recon = true; return o; }
        // (round 4, E1) no touch-and-go fits (a roll that slow and short cannot take the time): a LOW PASS on the same path, re-timed to
        // one steady speed with gentle ramps from / to the reported speeds (the Hermite speed profile dipped below the stall speed in
        // the middle of the hole: 43 kt for a 51-kt stall)
        // (round 6: on the shortest hole path, as before - the one-way path, longer, put a low pass at the stall speed)
        const G2 = G.line || this.lowPassCurve(tr, G.noRev ? (this.airCurveFor(tr, a, b, dt, true) || G) : G, a, b, dt);
        if (G2) { const q = G2.at((t - a.t) / 1000); Object.assign(o, { x: q.x, z: q.z, vx: q.vx, vz: q.vz, gs: q.v, ground: false, ex: 0, mode: 'aa:low' }); this.vertHermite(o, a, b, dt, u, G.lowA); o.y = Math.max(o.y, this.groundY(o.x, o.z) + 0.3); o.hd = null; o.recon = true; o.planPh = 'low_pass'; return o; } }
      if (G) { const q = (G.line || G).at((t - a.t) / 1000); Object.assign(o, { x: q.x, z: q.z, vx: q.vx, vz: q.vz, gs: q.v, ground: false, ex: 0, mode: 'aa:geo' + (G.lowA ? ':pass' : '') }); this.vertHermite(o, a, b, dt, u, G.lowA); o.y = Math.max(o.y, this.groundY(o.x, o.z) + 0.3); o.hd = null; if (G.lowA || b.lowPass) o.recon = true; return o; }
    }
    // Hermite between real reports (sfo3d sampleReps)
    const [apx, apz] = a.ground ? this.endPt(tr, a) : [a.px, a.pz], [bpx, bpz] = b.ground ? this.endPt(tr, b) : [b.px, b.pz];
    const cx = (bpx - apx) / dt, cz = (bpz - apz) / dt, cs = Math.hypot(cx, cz);
    let va = [a.vx, a.vz], vb = [b.vx, b.vz];
    const lin = dt > (a.ground ? 20 : 60) || a.ground !== b.ground; o.mode = (a.ground ? 'g' : 'a') + (b.ground ? 'g' : 'a') + (lin ? ':lin' : ':herm');
    // a take-off or landing away from HWD (OAK, 10 km; no pavement model) in a SHORT hole (the long ones fly the fallback plan
    // above): drawn in the air, faded only while it is on the ground (fix round 2: the whole segment used to be hidden, so OAK
    // arrivals faded out at 125-460 ft on short final)
    const farX = a.ground !== b.ground && !heli && Math.hypot((a.ground ? a : b).px, (a.ground ? a : b).pz) > GROUND_VIEW_M;
    const jump = !lin && a.ground && b.ground && cs * dt > 1.6 * Math.max(a.gsm || 0, b.gsm || 0, 0.8) * dt + 3;
    if (lin) { va = [cx, cz]; vb = [cx, cz]; } else if (!jump) { va = tanSoft(va, cx, cz, cs); vb = tanSoft(vb, cx, cz, cs); }
    // (round 6, H2) a SHARED TANGENT at a fix whose two intervals' tangents disagree by more than TAN_JUMP_DEG: a fix whose reported velocity
    // agrees with one chord and not the other got the report on one side and the chord on the other, so the target's direction jumped at the
    // fix (25 deg in one frame, pat window) and swung back inside the next interval - an S the wings rocked through. There both intervals take
    // the same tangent: the report itself where it is within 45 deg of both chords, else the mean direction of the two old tangents at their
    // mean speed. Fixes whose tangents already agree (both sides on the report) and every other interval keep their curves exactly; the
    // round-5 shared tangent (at every fix, the mean of the chords) moved every fix-following path and was dropped [inf: TAN_JUMP_DEG, 45 deg]
    if (!a.ground && !b.ground && !lin && !heli && a === F[i - 1]) {
      const tanOf = (p, q) => { if (!p || !q || p.ground || q.ground) return null; const d = (q.t - p.t) / 1000; if (!(d > 0) || d > HOLE_S || d > 60) return null;
        const kx = (q.px - p.px) / d, kz = (q.pz - p.pz) / d, ks = Math.hypot(kx, kz);
        return { ch: [kx, kz], va: tanSoft([p.vx, p.vz], kx, kz, ks), vb: tanSoft([q.vx, q.vz], kx, kz, ks) }; };
      const share = (f, vL, vR, chL, chR) => { const sL = Math.hypot(vL[0], vL[1]), sR = Math.hypot(vR[0], vR[1]); if (!(sL > 1) || !(sR > 1)) return null;
        if (Math.abs(wrapPi(bearR(vR[0], vR[1]) - bearR(vL[0], vL[1]))) <= TAN_JUMP_DEG * D2R) return null;
        const rv = [f.vx || 0, f.vz || 0], rs = Math.hypot(rv[0], rv[1]), dev = (ch) => Math.abs(wrapPi(bearR(rv[0], rv[1]) - bearR(ch[0], ch[1])));
        if (rs > 5 && dev(chL) < 45 * D2R && dev(chR) < 45 * D2R) return rv;
        const m = [vL[0] / sL + vR[0] / sR, vL[1] / sL + vR[1] / sR], ms = Math.hypot(m[0], m[1]); if (!(ms > 0.2)) return null; const sp = 0.5 * (sL + sR);
        return [m[0] / ms * sp, m[1] / ms * sp]; };
      // (beside a recorder hole the other side is the hole's path, which starts / ends along the REPORTED velocity (airCurveFor): the tangent there is the
      // report too, where it is within 45 deg of this side's chord)
      const hole = (p, q) => p && q && !p.ground && !q.ground && q.t - p.t > HOLE_S * 1000, atHole = (f, v) => { const rs = Math.hypot(f.vx || 0, f.vz || 0); if (!(rs > 5) || !(Math.hypot(v[0], v[1]) > 1)) return v;
        const hr = bearR(f.vx, f.vz); if (Math.abs(wrapPi(hr - bearR(v[0], v[1]))) <= TAN_JUMP_DEG * D2R || Math.abs(wrapPi(hr - bearR(cx, cz))) > 45 * D2R) return v; this.counters.tanHole = (this.counters.tanHole || 0) + 1; return [f.vx, f.vz]; };
      if (i >= 2 && hole(F[i - 2], a)) va = atHole(a, va); if (i + 1 < n && hole(b, F[i + 1])) vb = atHole(b, vb);
      const Lf = i >= 2 ? tanOf(F[i - 2], a) : null; if (Lf) { const s2 = share(a, Lf.vb, va, Lf.ch, [cx, cz]); if (s2) { va = s2; this.counters.tanShare = (this.counters.tanShare || 0) + 1; } }
      const Rf = i + 1 < n ? tanOf(b, F[i + 1]) : null; if (Rf) { const s2 = share(b, vb, Rf.va, [cx, cz], Rf.ch); if (s2) vb = s2; }
    }
    // (round 9, T-176) a helicopter on its way to a report on the ground that says it is slower there, or stands: the same way, flown at one speed and slowed to the reported one at its end
    // (HELI_DEC, harder only where the time is too short: the cruise is faster than the mean speed by half the difference at most). It ran at the mean speed right up to the report and stopped dead or
    // fell to walking pace there. No body can follow that: at 30 frames a second it was clamped to its trail end, 12 m/s to 0 within a frame or two, at 10 it slid 12 m past, turned round and came back [inf]
    const vE = heli && b.ground ? (b.stillRun ? 0 : Math.min(cs, b.gsm || 0)) : cs, cE = cs - vE, hSlow = cE > 0.5 && Math.hypot(vb[0], vb[1]) > vE + 0.5; let w = u, wv = 1, hDec = 0;
    if (hSlow) { hDec = Math.max(HELI_DEC, 2.25 * cE / dt); const w1 = hDec * dt - Math.sqrt(Math.max(0, hDec * hDec * dt * dt - 2 * hDec * cE * dt)), v1 = vE + w1, tE = dt * (1 - u), tB = w1 / hDec;
      w = tE < tB ? 1 - (vE * tE + 0.5 * hDec * tE * tE) / (cs * dt) : v1 * u / cs; wv = (tE < tB ? vE + hDec * tE : v1) / cs; this.counters.heliSlow = (this.counters.heliSlow || 0) + 1; }
    const u2 = w * w, u3 = u2 * w;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + w, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    o.x = h00 * apx + h10 * dt * va[0] + h01 * bpx + h11 * dt * vb[0];
    o.z = h00 * apz + h10 * dt * va[1] + h01 * bpz + h11 * dt * vb[1];
    o.vx = (va[0] + (vb[0] - va[0]) * w) * wv; o.vz = (va[1] + (vb[1] - va[1]) * w) * wv;
    if (!a.ground && !b.ground) this.vertHermite(o, a, b, dt, u);
    else { o.y = a.y + (b.y - a.y) * u; o.vy = (b.y - a.y) / dt; }
    o.gs = Math.hypot(o.vx, o.vz); o.ex = 0;
    // ground <-> air without a plan: lift-off soon after a ground fix, touchdown shortly before one (VR from the type)
    if (a.ground !== b.ground) {
      const T = tr.dims, VR = this.spd(tr).vr;
      // (round 6 iteration 2, K4) the height leaves / meets the ground where the wheels do, level at the lift-off and at 200 ft/min at the touchdown: it ran in
      // a straight line between the two fixes, so a body put in the air at the lift-off was already several feet up, and a touchdown came at the
      // chord's sink rate
      const cub = (y0, v0, y1, v1, D, tq) => { const sc = (y1 - y0) / D, lo = Math.min(0, 3 * sc), hi = Math.max(0, 3 * sc), q0 = clamp(v0, lo, hi), q1 = clamp(v1, lo, hi), q = clamp(tq / D, 0, 1), q2 = q * q, q3 = q2 * q;
        o.y = (2 * q3 - 3 * q2 + 1) * y0 + (q3 - 2 * q2 + q) * D * q0 + (3 * q2 - 2 * q3) * y1 + (q3 - q2) * D * q1; o.vy = 6 * (q2 - q) * (y0 - y1) / D + (3 * q2 - 4 * q + 1) * q0 + (3 * q2 - 2 * q) * q1; };
      if (a.ground) { const tl = heli ? Math.min(3, dt * 0.5) : clamp((VR - a.gsm) / 2.5, 0, 0.8 * dt); o.ground = (t - a.t) / 1000 < tl; if (!o.ground && b.vf) cub(a.y, 0, b.y, b.vsm, dt - tl, (t - a.t) / 1000 - tl); }
      else { const tt = heli ? Math.min(hSlow && vE < HELI_TD_V ? (HELI_TD_V - vE) / hDec : 3, dt * 0.5) : clamp((Math.max(a.gsm * 0.9, VR) - b.gsm) / 2.0, 0, 0.8 * dt); o.ground = (b.t - t) / 1000 < tt; if (!o.ground && a.vf) cub(a.y, a.vsm, b.y, -1.0, dt - tt, (t - a.t) / 1000); }
    } else o.ground = a.ground;
    if (o.ground) o.y = this.groundY(o.x, o.z);
    else o.y = Math.max(o.y, this.groundY(o.x, o.z) + 0.3);
    if (farX && o.ground) o.hideSeg = true;
    const ha = a.hdReal ? a.hd : null, hb = b.hdReal ? b.hd : null;
    o.hd = ha != null && hb != null ? ha + wrapPi(hb - ha) * u : null;
    return o;
  }
  // ---- (round 4 iteration 3, F1) RUNWAY ROLL SMOOTHING. A take-off / landing / touch-and-go roll followed on observed ground fixes
  // (both bracketing fixes on one runway, aligned within ROLLSM_ALIGN deg, at >= ROLLSM_V) is drawn along the runway axis as
  //   s(t) = S(t) + c(t),   l(t) = kernel mean of the fixes' lateral offsets,
  // where S is the integral of the REPORTED along-track speed (linear between fixes), c the kernel-weighted mean (biweight,
  // half-width ROLLSM_H s, >= 0.75 x the run's longest fix gap + 0.5 s) of the fixes' residuals (along position - S), so the drawn speed
  // is the reported speed plus a slow correction and the position stays on the fixes' mean. At both ends of the run of such fixes the
  // correction blends (smoothstep, ROLLSM_RAMP s) to the end fix's own residual, so the drawn roll passes exactly through the first and
  // the last roll fix and joins the plan / Hermite / route before and after it without a step. A fix whose residual is a spike (> 15 m
  // from its neighbours' mean) is left out. Case P (OD3): fixes 0.44-0.70 s apart whose chords ran at 41.7 / 45.5 / 49.5 kt while
  // reporting 50.5 kt - the Hermite held the body against its trail end and its heading followed the last 3.6 m of an S-shaped curve
  // (301.2 -> 298.4 -> 302.1 deg in 0.8 s at 50 kt) [inf: 10 m/s, 15 deg, 3 s, 2.5 s, 15 m]
  rollRunOf(tr, F, i) {
    const a = F[i - 1], b = F[i], U = this.runwayAt(a.px, a.pz, 3); if (!U) return null;
    const r = U.r, hR = bearR(r.dir[0], r.dir[1]), sg = Math.cos(a.dir - hR) >= 0 ? 1 : -1, cA = Math.cos(ROLLSM_ALIGN * D2R);
    // (round 7, N6: its direction is the chord from the fix before it, over ~10 m of 1-2-m fixes; where that is off, the chord between its two neighbours decides - a light single's
    // roll fell out of the smoothed roll for one fix 17 deg off the axis, and yawed 4 deg and back at 38 kt)
    const alg = (f) => { if (Math.cos(f.dir - hR) * sg >= cA) return true; const j = F.indexOf(f), p = F[j - 1], q = F[j + 1]; if (!p || !q || !p.ground || !q.ground || q.t - p.t > 8000) return false; const dx = q.px - p.px, dz = q.pz - p.pz; return Math.hypot(dx, dz) > 8 && Math.cos(bearR(dx, dz) - hR) * sg >= cA; };
    const ok = (f) => { if (!f.ground || f.stillRun || !((f.gsm || 0) >= ROLLSM_V) || !alg(f)) return false;
      const px = f.px - r.origin[0], pz = f.pz - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1];
      return al >= -5 && al <= r.length + 5 && Math.abs(ac) <= r.halfWidth + 3; };
    if (!ok(a) || !ok(b)) return null;
    let k0 = i - 1, k1 = i;
    while (k0 > 0 && i - 1 - k0 < 120 && F[k0].t - F[k0 - 1].t <= HOLE_S * 1000 && ok(F[k0 - 1])) k0--;
    while (k1 < F.length - 1 && k1 - i < 120 && F[k1 + 1].t - F[k1].t <= HOLE_S * 1000 && ok(F[k1 + 1])) k1++;
    const key = r.id + sg + ':' + F[k0].t + ':' + F[k1].t + ':' + (k1 - k0);
    const C = tr._rsC || (tr._rsC = new Map()); if (C.has(key)) return C.get(key);
    const n = k1 - k0 + 1, T = [], S = [], L = [], V = [], Sr = [], E = [];
    for (let j = 0; j < n; j++) { const f = F[k0 + j], px = f.px - r.origin[0], pz = f.pz - r.origin[1];
      T.push(f.t); S.push((px * r.dir[0] + pz * r.dir[1]) * sg); L.push(px * r.right[0] + pz * r.right[1]); V.push(Math.max(0, (f.gsm || 0) * Math.max(cA, Math.cos(f.dir - hR) * sg))); }
    let gapMax = 0; for (let j = 1; j < n; j++) gapMax = Math.max(gapMax, (T[j] - T[j - 1]) / 1000);
    // (the reported speeds themselves are smoothed too - biweight, half-width max(ROLLSM_VH, 0.75 x the longest gap): they come in 0.5-1-kt
    // steps at fix times 0.4-0.7 s apart, and the linear speed between them braked case P's roll-out at 0 -> 3.6 -> 1 m/s2 within 1 s) [inf: 1.5 s]
    { const Hv = Math.max(ROLLSM_VH, 0.75 * gapMax) * 1000, V0 = V.slice();
      for (let j = 0; j < n; j++) { let W = 0, v = 0; for (let k = 0; k < n; k++) { const u = (T[k] - T[j]) / Hv; if (u <= -1 || u >= 1) continue; const w = (1 - u * u) ** 2; W += w; v += w * V0[k]; } V[j] = W > 0 ? v / W : V0[j]; }
      // (the end fixes keep their own speeds: the roll joins the plan / route before and after it at the reported speed)
      if (n > 1) { V[0] = V0[0]; V[n - 1] = V0[n - 1]; } }
    for (let j = 0; j < n; j++) { Sr.push(j ? Sr[j - 1] + 0.5 * (V[j - 1] + V[j]) * (T[j] - T[j - 1]) / 1000 : 0); E.push(S[j] - Sr[j]); }
    const use = E.map((e, j) => j === 0 || j === n - 1 || Math.abs(e - 0.5 * (E[j - 1] + E[j + 1])) <= 15);
    const R = { r, sg, T, S, L, V, Sr, E, use, n, H: Math.max(ROLLSM_H, 0.75 * gapMax + 0.5), ramp: Math.min(ROLLSM_RAMP, (T[n - 1] - T[0]) / 2000) };
    R.c0 = this.rollKernel(R, T[0]); R.c1 = this.rollKernel(R, T[n - 1]);
    C.set(key, R); if (C.size > 6) C.delete(C.keys().next().value);
    this.counters.rollSmoothRuns = (this.counters.rollSmoothRuns || 0) + 1;
    return R;
  }
  // the kernel means [c, l] at time t (ms)
  rollKernel(R, t) {
    let W = 0, c = 0, l = 0; const H = R.H * 1000;
    for (let j = 0; j < R.n; j++) { const u = (R.T[j] - t) / H; if (!R.use[j] || u <= -1 || u >= 1) continue; const w = (1 - u * u) ** 2; W += w; c += w * R.E[j]; l += w * R.L[j]; }
    if (!(W > 1e-9)) { let j = 0; while (j < R.n - 2 && R.T[j + 1] < t) j++; const u = clamp((t - R.T[j]) / ((R.T[j + 1] - R.T[j]) || 1), 0, 1); return [R.E[j] + (R.E[j + 1] - R.E[j]) * u, R.L[j] + (R.L[j + 1] - R.L[j]) * u]; }
    return [c / W, l / W];
  }
  // along s / beside l of the smoothed roll at t (ms)
  rollSmoothAt(R, t) {
    const { T, V, Sr, n } = R; let j = 0; while (j < n - 2 && T[j + 1] <= t) j++;
    const dtj = (T[j + 1] - T[j]) / 1000, tau = (t - T[j]) / 1000, vj = V[j], vt = dtj > 0 ? vj + (V[j + 1] - vj) * clamp(tau / dtj, 0, 1) : vj;
    const sref = tau <= 0 ? Sr[j] + vj * tau : tau >= dtj ? Sr[j + 1] + V[j + 1] * (tau - dtj) : Sr[j] + 0.5 * (vj + vt) * tau;
    let [c, l] = this.rollKernel(R, t);
    if (R.ramp > 0.05) { const ss = (x) => { const q = clamp(x, 0, 1); return q * q * (3 - 2 * q); };
      const w0 = 1 - ss((t - T[0]) / 1000 / R.ramp), w1 = 1 - ss((T[n - 1] - t) / 1000 / R.ramp);
      c += (R.E[0] - R.c0[0]) * w0 + (R.E[n - 1] - R.c1[0]) * w1; l += (R.L[0] - R.c0[1]) * w0 + (R.L[n - 1] - R.c1[1]) * w1; }
    return [sref + c, l];
  }
  rollSmoothTarget(R, t, o) {
    const r = R.r, P = (q) => { const al = q[0] * R.sg; return [r.origin[0] + r.dir[0] * al + r.right[0] * q[1], r.origin[1] + r.dir[1] * al + r.right[1] * q[1]]; };
    const p = P(this.rollSmoothAt(R, t)), pa = P(this.rollSmoothAt(R, t - 50)), pb = P(this.rollSmoothAt(R, t + 50));
    o.x = p[0]; o.z = p[1]; o.vx = (pb[0] - pa[0]) / 0.1; o.vz = (pb[1] - pa[1]) / 0.1; o.gs = Math.hypot(o.vx, o.vz);
    o.y = this.groundY(o.x, o.z); o.vy = 0; o.ground = true; o.ex = 0; o.hd = null; o.mode = 'gg:roll';
    return o;
  }
  // ---- (round 5, V3) TAXI SMOOTHING. A taxi followed on observed ground fixes (a run of >= 2 consecutive ground fixes, each moving at
  // >= TSM_V, <= HOLE_S apart, no jump between them, not a runway roll) is drawn along a SMOOTHED path at a SMOOTHED speed:
  //   path: the polyline of the fixes' (map-matched) positions smoothed along its length (biweight, half-width TSM_W m, shrinking to 0 at
  //         both ends: it passes exactly through the first and the last fix of the run, so the route / plan / stop before and after it joins
  //         without a step) - geometric, the fix-time jitter (0.6 m in 0.64 s, then 4.4 m in 0.53 s at a reported 8 kt) does not bend it;
  //   speed: along that path s(t) = S(t) + c(t) - S the integral of the reported speed (biweight-smoothed over TSM_VH s, the end fixes keep
  //         their own), c the kernel mean (half-width TSM_HC s) of the residuals (arc length of the fix's path point - S at the fix), ramped
  //         to the end residuals - as the runway roll smoothing (rollRunOf) does on the runway axis.
  // The Hermite through each fix followed the GNSS scatter of every fix (1-3 m, chord directions from 0.5-1-s fix pairs): its trail zig-zagged,
  // the box-filtered body cut the zig-zags and its drawn speed ran 7.9 -> 4.6 -> 6.3 -> 5.5 -> 7.1 kt while 7.8 kt was shown (case S taxiing to
  // 28L, filmed in the line-up chase; the chase camera followed the hitch) [inf: 1.5 m/s, 6 m, 4 s, 2 s, 3.5 s]
  taxiRunOf(tr, F, i) {
    const a = F[i - 1], b = F[i];
    // (not in front of a hangar door - within TSM_HANGAR_M of a hangar footprint the fixes of an aircraft turning round scatter, and the
    // smoothed run of an aerobatic single there was driven at its 14-kt reported speeds while the body pivoted: its wings swept the T-hangar
    // row for 0.6 s longer than on the fix-to-fix path) [inf: 15 m]
    const ok = (f) => f.ground && !f.stillRun && (f.gsm || 0) >= TSM_V && (f.gsm || 0) <= TAXI_BODY_MAX && Math.hypot(f.px, f.pz) < GROUND_VIEW_M && !(this.parking && this.parking.hangarNear && this.parking.hangarNear(f.px, f.pz, TSM_HANGAR_M));
    const link = (p, q) => q.t - p.t <= HOLE_S * 1000 && q.t > p.t && Math.hypot(q.px - p.px, q.pz - p.pz) <= 1.6 * Math.max(p.gsm, q.gsm) * (q.t - p.t) / 1000 + 4;
    if (!ok(a) || !ok(b) || !link(a, b)) return null;
    let k0 = i - 1, k1 = i;
    // (round 6, H1) nor across an interval the smoothed runway roll takes (rollRunOf: a fix at 10-12.9 m/s on the runway qualifies for both): the
    // taxi run ends at the fix where the roll run starts (and starts where one ends), so both pass exactly through that fix - the taxi run ran on
    // past it, its smoothed point there lay 0.9 m behind the roll run's, and the target stepped back at the hand-over
    while (k0 > 0 && i - 1 - k0 < 120 && ok(F[k0 - 1]) && link(F[k0 - 1], F[k0]) && !this.rollRunOf(tr, F, k0)) k0--;
    while (k1 < F.length - 1 && k1 - i < 120 && ok(F[k1 + 1]) && link(F[k1], F[k1 + 1]) && !this.rollRunOf(tr, F, k1 + 1)) k1++;
    const key = F[k0].t + ':' + F[k1].t + ':' + (k1 - k0);
    const Cc = tr._tsC || (tr._tsC = new Map()); if (Cc.has(key)) return Cc.get(key);
    const n = k1 - k0 + 1, T = [], X = [], Z = [], V0 = [];
    for (let j = 0; j < n; j++) { const f = F[k0 + j]; T.push(f.t); X.push(f.px); Z.push(f.pz); V0.push(f.gsm || 0); }
    // (no reversal inside a run: a chord turning > 120 deg against the one before - a pivot / push-back - leaves it to the Hermite)
    for (let j = 2; j < n; j++) { const h1 = bearR(X[j - 1] - X[j - 2], Z[j - 1] - Z[j - 2]), h2 = bearR(X[j] - X[j - 1], Z[j] - Z[j - 1]);
      if (Math.hypot(X[j - 1] - X[j - 2], Z[j - 1] - Z[j - 2]) > 0.5 && Math.hypot(X[j] - X[j - 1], Z[j] - Z[j - 1]) > 0.5 && Math.abs(wrapPi(h2 - h1)) > 120 * D2R) { Cc.set(key, null); return null; } }
    let gapMax = 0; for (let j = 1; j < n; j++) gapMax = Math.max(gapMax, (T[j] - T[j - 1]) / 1000);
    const span = (T[n - 1] - T[0]) / 1000, ramp = Math.min(TSM_RAMP, span / 3);
    // the smoothed path: the fixes' polyline resampled every 0.5 m and smoothed ALONG ITS LENGTH (biweight, half-width TSM_W m, the window
    // shrinking to 0 at both ends so that the path starts and ends on the first and the last fix) - geometric, so the fix-time jitter does
    // not bend it; then a 0.5-m polyline with its arc length GA
    const P0 = polyOf(X.map((x, j) => [x, Z[j]])), Ls = P0.len, m = Math.max(2, Math.ceil(Ls / 0.5)), dsg = Ls / m;
    const RX = new Float64Array(m + 1), RZ = new Float64Array(m + 1); for (let k = 0; k <= m; k++) { const q = polyAt(P0, k * dsg); RX[k] = q.x; RZ[k] = q.z; }
    const GX = new Float64Array(m + 1), GZ = new Float64Array(m + 1), GA = new Float64Array(m + 1);
    const smAt = (k, Wm) => { const sg = k * dsg, W = Math.min(Wm, sg, Ls - sg); if (W < dsg) return [RX[k], RZ[k]];
      const kw = Math.ceil(W / dsg); let sw = 0, sx = 0, sz = 0; for (let q = Math.max(0, k - kw); q <= Math.min(m, k + kw); q++) { const u = (q - k) * dsg / W; if (u <= -1 || u >= 1) continue; const w = (1 - u * u) ** 2; sw += w; sx += w * RX[q]; sz += w * RZ[q]; }
      return [sx / sw, sz / sw]; };
    for (let k = 0; k <= m; k++) { const q = smAt(k, TSM_W); GX[k] = q[0]; GZ[k] = q[1]; }
    // (a smoothed point whose main wheels would leave the pavement where the fixes' own line keeps them on it - a corner cut over a grass
    // fillet - is smoothed less there: a third of the window, else not at all; a 6-m window put a twin turboprop's wheel on the grass at a
    // taxiway corner)
    // (round 5: and the nose wheel, one wheelbase ahead along the path - a twin turboprop's nose wheel ran over a fillet's grass edge)
    if (tr.dims && tr.dims.track) { const hw = tr.dims.track / 2, wb = tr.dims.gearKind !== 'tail' && tr.dims.gearKind !== 'skid' ? Math.max(0, (tr.dims.xMain || 0) - (tr.dims.xNose || 0)) : 0;
      const wOff = (x, z, k) => { const k0 = Math.max(0, k - 1), k1 = Math.min(m, k + 1), tx = GX[k1] - GX[k0], tz = GZ[k1] - GZ[k0], tl = Math.hypot(tx, tz) || 1;
        const nx = -tz / tl * hw, nz = tx / tl * hw; return !this.paved(x + nx, z + nz) || !this.paved(x - nx, z - nz) || (wb > 0.5 && !this.paved(x + tx / tl * wb, z + tz / tl * wb)); };
      for (let k = 0; k <= m; k += 2) { if (!wOff(GX[k], GZ[k], k) || wOff(RX[k], RZ[k], k)) continue;
        // (blended in and out over the window: no step at the edges of the less smoothed stretch)
        const kr = Math.ceil(1.5 * TSM_W / dsg); for (let q = Math.max(0, k - kr); q <= Math.min(m, k + kr); q++) { const be = 1 - Math.abs(q - k) / (kr + 1), p3 = smAt(q, TSM_W / 3); GX[q] += (p3[0] - GX[q]) * be; GZ[q] += (p3[1] - GZ[q]) * be; }
        if (wOff(GX[k], GZ[k], k)) { const kq = Math.ceil(TSM_W / dsg); for (let q = Math.max(0, k - kq); q <= Math.min(m, k + kq); q++) { const be = 1 - Math.abs(q - k) / (kq + 1); GX[q] += (RX[q] - GX[q]) * be; GZ[q] += (RZ[q] - GZ[q]) * be; } }
        this.counters.taxiSmoothPave = (this.counters.taxiSmoothPave || 0) + 1; } }
    for (let k = 1; k <= m; k++) GA[k] = GA[k - 1] + Math.hypot(GX[k] - GX[k - 1], GZ[k] - GZ[k - 1]);
    // the arc position of each fix on the smoothed path (its point at the fix's own arc length on the raw polyline, scaled)
    const sc = GA[m] / Math.max(1e-6, Ls); const fixA = []; { let c = 0; for (let j = 0; j < n; j++) { if (j) c += Math.hypot(X[j] - X[j - 1], Z[j] - Z[j - 1]); fixA.push(c * sc); } }
    // the reported speeds smoothed (the end fixes keep their own), their integral, the residuals
    const Hv = Math.max(TSM_VH, 0.75 * gapMax) * 1000, V = V0.slice();
    for (let j = 1; j < n - 1; j++) { let W = 0, v = 0; for (let k = 0; k < n; k++) { const u = (T[k] - T[j]) / Hv; if (u <= -1 || u >= 1) continue; const w = (1 - u * u) ** 2; W += w; v += w * V0[k]; } V[j] = W > 0 ? v / W : V0[j]; }
    const Sr = [], E = []; for (let j = 0; j < n; j++) { Sr.push(j ? Sr[j - 1] + 0.5 * (V[j - 1] + V[j]) * (T[j] - T[j - 1]) / 1000 : 0); E.push(fixA[j] - Sr[j]); }
    const R = { T, V, Sr, E, n, use: E.map(() => true), L: E.map(() => 0), H: Math.max(TSM_HC, 0.75 * gapMax + 0.5), ramp, GX, GZ, GA, m };
    R.c0 = this.rollKernel(R, T[0]); R.c1 = this.rollKernel(R, T[n - 1]);
    Cc.set(key, R); if (Cc.size > 6) Cc.delete(Cc.keys().next().value);
    this.counters.taxiSmoothRuns = (this.counters.taxiSmoothRuns || 0) + 1;
    return R;
  }
  // ---- (round 7, N1 / N3) CREEPING. Fixes slower than TSM_V between a moving fix (or a recorder hole) and a standstill, or the other way round, move by less than their own
  // position error: the Hermite through them swung video P's hero 11 deg left and 9 deg right while it rolled the last 4 m to its stop, and a single parked at the FBO, two
  // clusters of fixes 3 m apart, through 210 deg. The span from the last fix that is not creeping (k0) to the next one that is not (k1; <= 30 s, no hole inside) is drawn as
  // one path from the one to the other (profiled: gentle speeds, no corner tighter than a nose wheel turns) when every fix between lies within CREEP_M of the straight line;
  // between two standstills <= 4 m apart with every fix between within 5 m, the aircraft stays where it is [inf: every limit] -> { G, t0 } | null
  creepOf(tr, F, i) {
    const slow = (f) => f.ground && !f.stillRun && (f.gsm || 0) < TSM_V, link = (p, q) => p.ground && q.ground && q.t - p.t <= HOLE_S * 1000;
    let k0 = i - 1, k1 = i, lim = TSM_V;
    // two standstills: any fix up to 2.5 m/s between them
    { let p = i - 1, q = i; while (p > 0 && !F[p].stillRun && (F[p].gsm || 0) < 2.5 && link(F[p - 1], F[p]) && F[i].t - F[p].t < 30000) p--; while (q < F.length - 1 && !F[q].stillRun && (F[q].gsm || 0) < 2.5 && link(F[q], F[q + 1]) && F[q].t - F[i - 1].t < 30000) q++;
      if (q - p > 1 && F[p].stillRun && F[q].stillRun && F[p].stillRun[0] !== F[q].stillRun[0] && F[q].t - F[p].t <= 30000) { const A = this.endPt(tr, F[p]), B = this.endPt(tr, F[q]); let far = Math.hypot(B[0] - A[0], B[1] - A[1]) > 4;
        for (let k = p + 1; k < q && !far; k++) far = Math.hypot(F[k].px - A[0], F[k].pz - A[1]) > 5;
        if (!far) { const k = 'cs' + F[p].t + ':' + F[q].t; let G = tr.routeCache.get(k); if (!G) { const P = tr.rests.get(F[p].stillRun[0]); G = { kind: 'hold', x: A[0], z: A[1], hd: P && P.hdg != null ? P.hdg * D2R : null, rest: P || undefined }; this.cacheSet(tr, k, G); this.counters.creepStay = (this.counters.creepStay || 0) + 1; } return { G, t0: F[p].t }; } } }
    while (k0 > 0 && slow(F[k0]) && link(F[k0 - 1], F[k0])) k0--;
    while (k1 < F.length - 1 && slow(F[k1]) && link(F[k1], F[k1 + 1])) k1++;
    const a = F[k0], b = F[k1]; if (k1 - k0 < 2 || b.t - a.t > 30000 || (a.stillRun && b.stillRun)) return null;
    const key = 'cr' + a.t + ':' + b.t; if (tr.routeCache.has(key)) return tr.routeCache.get(key);
    const A = this.endPt(tr, a); let B = this.endPt(tr, b), stop = false;
    // (iteration 3, Q2) an arrival whose rest pose does not lie ahead of it - the main gear of a long jet, up to 4.5 m behind the reported antenna, or a last report beside the way - stops
    // straight ahead: a business jet, its true heading steady, crept 2 m aside after its stop at the hold and swung its nose 33 deg over and back
    if (b.stillRun && !a.stillRun && a.gsm > 0.8) { const P = tr.rests.get(b.stillRun[0]), hA = a.hdReal ? a.hd : this.runDir(tr, a, -1); if (P && P.hdg != null && !P.spot && hA != null && Math.abs(wrapPi(P.hdg * D2R - hA)) < 25 * D2R) { const u = hvR(P.hdg * D2R), al = (B[0] - A[0]) * u[0] + (B[1] - A[1]) * u[1], lat = Math.abs((B[1] - A[1]) * u[0] - (B[0] - A[0]) * u[1]);
      if (al < Math.max(0.5, lat)) { const d = clamp(a.gsm * a.gsm / 2, 0.4, 2.5), Q = [A[0] + u[0] * d, A[1] + u[1] * d]; if (this.paved(Q[0], Q[1])) { B = Q; stop = true; } } } }
    const dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz); let C = null;
    let ok = L > 0.3 && L < 25 && this.chordClear(tr, A, B); for (let k = k0 + 1; k < k1 && ok && !stop; k++) { const u = clamp(((F[k].px - A[0]) * dx + (F[k].pz - A[1]) * dz) / (L * L), 0, 1); ok = Math.hypot(F[k].px - A[0] - dx * u, F[k].pz - A[1] - dz * u) <= CREEP_M; }
    if (ok) { const G = this.profiled(tr, [A, B], (b.t - a.t) / 1000, a, b, 'creep', true, { ...(a.stillRun ? { v0: 0 } : !a.hdReal && k0 > 0 && a.t - F[k0 - 1].t > HOLE_S * 1000 ? { v0: a.gsm } : {}), ...(b.stillRun ? { v1: 0 } : {}) }); if (G) { C = { G, t0: a.t }; this.counters.creepRuns = (this.counters.creepRuns || 0) + 1; } }
    this.cacheSet(tr, key, C); return C;
  }
  // the point of the smoothed taxi path at arc length s
  taxiPathAt(R, s) {
    const A = R.GA, m = R.m, sc = clamp(s, 0, A[m]); let lo = 0, hi = m; while (hi - lo > 1) { const md = (lo + hi) >> 1; if (A[md] <= sc) lo = md; else hi = md; }
    const u = (sc - A[lo]) / ((A[hi] - A[lo]) || 1e-9); return [R.GX[lo] + (R.GX[hi] - R.GX[lo]) * u, R.GZ[lo] + (R.GZ[hi] - R.GZ[lo]) * u];
  }
  taxiSmoothTarget(R, t, o) {
    const sA = (tq) => this.rollSmoothAt(R, tq)[0];
    const s = sA(t), p = this.taxiPathAt(R, s), sb = sA(t + 100), sa = sA(t - 100), v = Math.max(0, (sb - sa) / 0.2);
    const pa = this.taxiPathAt(R, s - 0.5), pb = this.taxiPathAt(R, s + 0.5), dl = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) || 1;
    o.x = p[0]; o.z = p[1]; o.vx = (pb[0] - pa[0]) / dl * v; o.vz = (pb[1] - pa[1]) / dl * v; o.gs = v;
    o.y = this.groundY(o.x, o.z); o.vy = 0; o.ground = true; o.ex = 0; o.hd = null; o.mode = 'gg:taxi';
    return o;
  }
  vertHermite(o, a, b, dt, u, lowA = false) {
    const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const cy = (b.y - a.y) / dt; let sa = a.vsm ?? cy, sb = b.vsm ?? cy;
    // (round 6 iteration 2: not a fitted slope - replaced by the chord's, the climb rate stepped by up to 800 ft/min where a hole starts or ends)
    if (!a.vf && Math.abs(sa - cy) > Math.max(3, Math.abs(cy))) sa = cy; if (!b.vf && Math.abs(sb - cy) > Math.max(3, Math.abs(cy))) sb = cy;
    // (a runway pass climbing away from a low fix levels off, it does not sink on to the ground first - F2)
    // (round 6 iteration 2, K4: it rounds out over the runway - its descent braked at 1 m/s2, harder (<= 2 m/s2) only where that would come below 10 ft -
    // instead of stopping its descent at the fix: the body went from -1,050 to +1,190 ft/min in 5 s)
    let A = 1.0; if (lowA && cy > 0 && sa < 0) { const hA = a.y - this.groundY(a.px, a.pz) - 3, A0 = hA > 0 ? sa * sa / (2 * hA) : 9; if (a.vf && dt > HOLE_S && A0 <= 2) A = Math.max(1, A0); else sa = 0; }
    // (iteration 2: across a recorder hole a ramp - steady rate - ramp profile, not the cubic that peaks at 1.5 x the mean rate)
    if (dt > HOLE_S) { const k = 'vt' + a.t; let P = this._vtc && this._vtc.get(k); if (!P || P.a !== a || P.b !== b || P.k !== a.y + b.y + sa + sb) { P = vTrap(a.y, b.y, sa, sb, dt, A); P.a = a; P.b = b; P.k = a.y + b.y + sa + sb; (this._vtc || (this._vtc = new Map())).set(k, P); if (this._vtc.size > 400) this._vtc.delete(this._vtc.keys().next().value); }
      const V = vTrapAt(P, u * dt); o.y = V.y; o.vy = V.vy; return; }
    // (o.vy stays the linear blend of the end slopes, not the cubic's derivative: between fixes 0.5-1 s apart whose heights step by the
    // 25-ft altitude quantum the derivative wobbles, and a body fed it climbed 740 -> 515 -> 1,270 ft/min within 4 s after case S's
    // hand-over (round 5, tried and dropped); the position term of the follower takes the cubic's shape out smoothly)
    // (round 6 iteration 2: between two fitted fixes the cubic's own derivative - the fitted heights carry no steps)
    o.y = h00 * a.y + h10 * dt * sa + h01 * b.y + h11 * dt * sb; o.vy = a.vf && b.vf ? ((6 * u2 - 6 * u) * (a.y - b.y)) / dt + (3 * u2 - 4 * u + 1) * sa + (3 * u2 - 2 * u) * sb : sa + (sb - sa) * u;
  }
  // ---- an unseen touch-and-go (iteration 3 of review round 3, F1 / F4): two AIRBORNE fixes across a hole, both low and lined up
  // with one runway - the first on final (or over the runway), the second climbing out beyond it - whose air curve would have to
  // be flown below airFloor (target(); the chord is < 0.95 x their mean speed x the hole: the aircraft spent part of the hole
  // slower, on the runway). The pat 'case E' C172 at 84 ft / 48 kt and 151 ft / 64 kt, 1,012 m and 48 s apart (mean 41 kt), was drawn as a low
  // pass at its 43-kt floor, never below 84 ft, labelled 'Touch-and-go'. Drawn: the approach (glide <= 5 deg, never slower
  // than airFloor) to a touchdown in or past the touchdown zone, a roll that brakes, rolls and accelerates again (rollParts),
  // lift-off at VR far enough before the second fix to climb to its height at the type's climb rate, the climb-out
  // (takeoffAir). null when that does not fit [inf: 0.92, 5 deg, 700 / 900 ft, 150 / 300 m, 45 deg]
  lowPassCurve(tr, G, a, b, D) { const k = 'lp' + a.t; if (tr.routeCache.has(k)) return tr.routeCache.get(k); const A = clamp(AIR_ACC_K * this.spd(tr).accTO, 0.6, 1.5);
    const G2 = retimePath(G, D, a.gsm || 0, A, b.gsm || 0); G2.lowPass = true; this.counters.lowPassRetimed = (this.counters.lowPassRetimed || 0) + 1; this.cacheSet(tr, k, G2); return G2; }
  curveMinV(tr, G, D, a, b) { const k = 'm' + a.t; if (tr.routeCache.has(k)) return tr.routeCache.get(k); let m = 1e9; for (let j = 0; j <= 24; j++) m = Math.min(m, G.at(D * j / 24).v); this.cacheSet(tr, k, m); return m; }
  touchGoFor(tr, a, b, dt, decided = false) {
    const k = 'g' + a.t + (decided ? 'd' : ''); if (tr.routeCache.has(k)) return tr.routeCache.get(k);
    let P = null; try { P = this.planTouchGo(tr, a, b, dt, decided); } catch (e) { P = null; if (this.debugCuts) console.error(e); }
    if (P) this.counters.touchGoPlans = (this.counters.touchGoPlans || 0) + 1;
    this.cacheSet(tr, k, P); return P;
  }
  // (round 4, E1) the unseen touch-and-go rewritten. The round-3 plan rolled 20-34 s at 44-59 kt (0.9-1.1 VR) and then accelerated
  // at 3.1-4.5 m/s2 in the air (the climb-out was forced when its acceleration check failed), where the class table implies
  // ~1.2 m/s2. Now:
  //  - the roll brakes (TG_BRAKE: 2.0, then 1.5 / 2.5 m/s2) to a speed well below VR (<= TG_VM_MAX x VR; up to TG_VM_HI x VR only for
//    a short roll whose steady part lasts <= TG_HOLD_S), rolls on at it, and
  //    accelerates again at the type's take-off acceleration (x 1, then x 1.15: a lighter aircraft) to VR - on the ground at
  //    >= 0.9 VR for at most FAST_ROLL_S; with more time than such a roll takes (vm down to 2.5 m/s), a stop-and-go (a full stop
  //    and a wait);
  //  - after the lift-off it accelerates no harder than the type's take-off acceleration (x 1, or x 1.15 with the lighter rung):
  //    the climb-out is never forced;
  //  - the hole is split between the approach (flown between 1.1 x the faster speed and the air floor), the roll and the climb-out
  //    (0.75-1.3 x the reported speed): the touchdown moves later (25-m steps) and the lift-off earlier (40-m steps) until a roll
  //    fits; nothing fits -> null (target() flies the air curve: a low pass);
  //  - every roll sample is labelled 'Touch-and-go' / 'Stop-and-go' (provisional, inferred) [inf: every value]
  // (round 4 iteration 2) a touch-and-go whose climb-out fits only with BANK_TOL deg over the low-height bank rule is drawn with it (the
  // second pass): refusing it leaves a low pass across the hole, below the stall estimate (pat singles at 42-45 kt)
  planTouchGo(tr, a, b, dt, decided = false) {
    // (round 4 iteration 3, F7) first with the plateau rule (no steady roll part longer than TG_PLATEAU_S), then without it
    let P = null; for (const tol of [0, BANK_TOL]) { for (const sp of [true, false]) { this._bankTol = tol; this._tgStrictP = sp; P = this.planTouchGo1(tr, a, b, dt, decided); if (P) { if (tol) this.counters.climbOutBankTol = (this.counters.climbOutBankTol || 0) + 1; if (!sp) this.counters.touchGoPlateau = (this.counters.touchGoPlateau || 0) + 1; break; } } if (P) break; }
    this._bankTol = 0; this._tgStrictP = false; return P;
  }
  planTouchGo1(tr, a, b, dt, decided = false) {
    const T = tr.dims; if (!T || T.cls === 'heli' || tr.vehicle || !this.site) return null;
    const ch = Math.hypot(b.px - a.px, b.pz - a.pz); if (!(ch / dt < (decided ? 1.02 : 0.95) * ((a.gsm || 0) + (b.gsm || 0)) / 2)) return null;
    const A_ = this.rwyFor(a.px, a.pz, a.dir, 150); if (!A_) return null;
    const r = A_.r, sgn = A_.sgn, dirR = [r.dir[0] * sgn, r.dir[1] * sgn], hR = bearR(dirR[0], dirR[1]);
    const ax = (p) => { const px = p[0] - r.origin[0], pz = p[1] - r.origin[1]; return [px * r.dir[0] + pz * r.dir[1], px * r.right[0] + pz * r.right[1]]; };
    const [pa] = ax([a.px, a.pz]), [pb, acb] = ax([b.px, b.pz]);
    const hA = a.y - this.groundY(a.px, a.pz), hB = b.y - this.groundY(b.px, b.pz);
    if (hA > 700 * FT || hB > 900 * FT || hB < 0 || Math.abs(acb) > 300 || Math.abs(wrapPi(b.dir - hR)) > 45 * D2R) return null;
    const endName = sgn > 0 ? r.id.split('/')[0] : r.id.split('/')[1], thrAl = sgn > 0 ? thrDispM(endName) : r.length - thrDispM(endName);
    const SP = this.spd(tr), tdz = T.cls === 'jet' ? 300 : T.cls === 'turboprop' ? 200 : 150;
    const left = (al) => sgn > 0 ? r.length - al : al;
    const va = Math.max(a.gsm || 0, 10), vb = b.gsm || 0, vTD = clamp((hA < 100 * FT ? 0.955 : 1) * Math.min(va, SP.vtd), Math.min(SP.vr, 0.955 * va), SP.vtd * 1.3);
    const fA = this.airFloor(tr, va), fB = this.airFloor(tr, vb);
    // (lift-off at VR, or at the climb-out fix's own speed when it is reported slower - a groundspeed into a headwind)
    // (round 4 iteration 2, F4: never below LO_STALL_K x the stall estimate, unless the climb-out fix was reported slower - a groundspeed
    // into a headwind; reconstructed lift-offs were drawn at 44-47 kt against a 47-48-kt stall estimate)
    const VR = Math.max(Math.min(SP.vr, Math.max(fB, 0.97 * vb)), Math.min(LO_STALL_K * SP.vapp / 1.3, Math.max(SP.vmin, 0.97 * vb)));
    const climbD = Math.max(60, Math.max(0, hB) / Math.max(1, SP.climb) * (VR + vb) / 2);
    let alLO0 = pb - sgn * climbD; if (left(alLO0) < 30) alLO0 = sgn > 0 ? r.length - 30 : 30;
    // touchdown: the touchdown zone, or where a 5-deg glide from a ends (+ a 2.5-s flare from a low fix), never before the threshold
    // (glide 5 deg first, then 6.5 / 8 deg: an earlier touchdown, a longer roll)
    const tdOf = (gl) => { let al = thrAl + sgn * tdz; const glide = Math.max(60, Math.max(0, hA) / Math.tan(gl * D2R) + (hA < 100 * FT ? 2.5 * va : 0)); if ((pa + sgn * glide - al) * sgn > 0 || hA < 100 * FT) al = pa + sgn * glide; if ((al - thrAl) * sgn < 10) al = thrAl + sgn * 10; return al; };
    const TD0s = [...new Set([5, 6.5, 8].map(g => Math.round(tdOf(g))))];
    const finDef = T.cls === 'jet' ? 800 : 400, sa = Math.max(1, Math.hypot(a.vx, a.vz));
    // the roll from v0 to v1 over d in Tg: brake at aB to vm, roll at vm, accelerate at aUp; vm in [2.5, TG_VM_MAX x VR]; with more time
    // than that a full stop and a wait (stop-and-go) -> { parts, stop } | null; and its shortest / longest time
    const vmHi = Math.min(TG_VM_HI * VR, vTD - 0.01);
    const rollT = (d, vm, aB, aUp) => { const tA = (vTD - vm) / aB, sA = (vTD + vm) / 2 * tA, tC = (VR - vm) / aUp, sC = (vm + VR) / 2 * tC, sB = d - sA - sC; return sB < 0 ? null : { T: tA + sB / Math.max(0.1, vm) + tC, tA, sA, tC, sB }; };
    // (F7) brake at aB2 <= aBmax (>= 0.3 m/s2) from vTD to vm, hold vm for TG_PLATEAU_S, accelerate at aUp to VR: vm and aB2 from distance d
    // and time Tg -> { stop: false, parts, vm } | null
    const vFit = (d, Tg, aBmax, aUp) => { const P = TG_PLATEAU_S, vTop = Math.min(vTD, VR) - 0.05;
      const ev = (vm) => { const tC = (VR - vm) / aUp, tA = Tg - P - tC; if (!(tA > 0.2)) return null; const aB2 = (vTD - vm) / tA; return { vm, tA, tC, aB2, err: (vTD + vm) / 2 * tA + vm * P + (vm + VR) / 2 * tC - d }; };
      let prev = null, best = null;
      for (let j = 0; j <= 60; j++) { const q = ev(2.5 + (vTop - 2.5) * j / 60); if (!q) { prev = null; continue; }
        if (prev && Math.sign(prev.err) !== Math.sign(q.err)) { let lo = prev, hi = q; for (let it = 0; it < 40; it++) { const m = ev((lo.vm + hi.vm) / 2); if (!m) break; if (Math.sign(m.err) === Math.sign(lo.err)) lo = m; else hi = m; } const c = Math.abs(lo.err) < Math.abs(hi.err) ? lo : hi;
          if (Math.abs(c.err) < 0.5 && c.aB2 >= 0.3 && c.aB2 <= aBmax + 1e-6 && (!best || c.vm > best.vm)) best = c; }
        prev = q; }
      if (!best) return null;
      const th = SLOW_FAST_K * SP.vr, tAbove = Math.max(0, vTD - Math.max(th, best.vm)) / best.aB2 + (best.vm >= th ? P : 0) + Math.max(0, VR - Math.max(th, best.vm)) / aUp; if (tAbove > SLOW_FAST_S) return null;
      const sA = (vTD + best.vm) / 2 * best.tA; this.counters.touchGoVfit = (this.counters.touchGoVfit || 0) + 1;
      return { stop: false, parts: [{ s0: 0, v0: vTD, acc: -best.aB2, dt: best.tA }, { s0: sA, v0: best.vm, acc: 0, dt: P }, { s0: sA + best.vm * P, v0: best.vm, acc: aUp, dt: best.tC }].filter(p => p.dt > 0.01), vm: best.vm }; };
    const rollFit = (d, Tg, aB, aUp) => {
      const hi = rollT(d, vmHi, aB, aUp); if (!hi || hi.T > Tg + 0.05) return null;        // too long a distance / too little time even at vmHi
      const lo = rollT(d, 2.5, aB, aUp);
      if (lo && lo.T >= Tg) {   // a rolling touch-and-go: vm in [2.5, vmHi]
        let a0 = 2.5, a1 = vmHi; for (let it = 0; it < 40; it++) { const m = (a0 + a1) / 2, q = rollT(d, m, aB, aUp); if (!q || q.T < Tg) a1 = m; else a0 = m; }
        const vm = a1, q = rollT(d, vm, aB, aUp); if (!q) return null;
        // (a roll that stays above TG_VM_MAX x VR is a short one: its steady part <= TG_HOLD_S - the round-3 plan held 44-59 kt for 20-34 s)
        if (vm > TG_VM_MAX * VR && q.sB / vm > TG_HOLD_S) return null;
        // (round 4 iteration 2, F5: <= SLOW_FAST_S on the ground at >= SLOW_FAST_K x the type's VR - braking, steady part and acceleration)
        { const th = SLOW_FAST_K * SP.vr, tAbove = Math.max(0, vTD - Math.max(th, vm)) / aB + (vm >= th ? q.sB / vm : 0) + Math.max(0, VR - Math.max(th, vm)) / aUp; if (tAbove > SLOW_FAST_S) { W('slow75'); return null; } }
        // (round 4 iteration 3, F7) no long steady part: a plateau longer than TG_PLATEAU_S is replaced by a gentler braking straight into the
        // re-acceleration (vFit: the braking rate and the lowest speed solved for the distance and the time, TG_PLATEAU_S at the bottom); none
        // fits -> this roll is refused in the strict pass (planTouchGo then tries later touchdowns / other splits, and only after that accepts
        // a plateau) - weekday 'case T2' rolled ~20 s at a constant 41.4-41.7 kt just under 0.75 VR, then accelerated
        if (this._tgStrictP && q.sB / vm > TG_PLATEAU_S) { const V = vFit(d, Tg, aB, aUp); if (V) return V; W('plateau'); return null; }
        return { stop: false, parts: [{ s0: 0, v0: vTD, acc: -aB, dt: q.tA }, { s0: q.sA, v0: vm, acc: 0, dt: q.sB / vm }, { s0: q.sA + q.sB, v0: vm, acc: aUp, dt: q.tC }].filter(p => p.dt > 0.01), vm };
      }
      // stop-and-go: brake to rest, wait W, accelerate from rest
      const sA = vTD * vTD / (2 * aB), sC = VR * VR / (2 * aUp); if (sA + sC > d) return null;
      // (round 4 iteration 3: the wait was a local 'W' that shadowed the reason counter W() for the whole of rollFit - W('slow75') above
      // threw a ReferenceError (temporal dead zone), touchGoFor caught it and the touch-and-go became a low pass)
      const tA = vTD / aB, tC = VR / aUp, Wst = Tg - tA - tC - 0; if (Wst < 0) return null;
      // (the stop is where the braking ends; the remaining distance is rolled at the end of the acceleration: none - the lift-off moves)
      return { stop: true, parts: [{ s0: 0, v0: vTD, acc: -aB, dt: tA }, { s0: sA, v0: 0, acc: 0, dt: Wst }, { s0: sA, v0: 0, acc: aUp, dt: tC }], vm: 0, dUsed: sA + sC };
    };
    let tried = 0; const WH = this._tgWhyLast = {}, W = (k) => { WH[k] = (WH[k] || 0) + 1; };
    for (let kLO = 0; kLO < 10; kLO++) {
      const alLO = alLO0 - sgn * 40 * kLO; if ((alLO - TD0s[0]) * sgn < 80) break;
      const LO = this.axisPt(r, alLO), L2 = Math.hypot(b.px - LO[0], b.pz - LO[1]) * (Math.abs(wrapPi(b.dir - hR)) < 15 * D2R ? 1 : 1.1);
      const t2n = L2 / ((VR + Math.max(vb, VR)) / 2), t2lo = L2 / (1.1 * Math.max(vb, VR)), t2hi = L2 / Math.min(fB, VR);
      for (let kTD = 0; kTD < 16 + TD0s.length - 1; kTD++) {
        const alTD = kTD < TD0s.length ? TD0s[kTD] : TD0s[0] + sgn * 25 * (kTD - TD0s.length + 1); if ((alLO - alTD) * sgn < 80 || (pb - alTD) * sgn < 100) { if (kTD < TD0s.length) continue; break; }
        const TD = this.axisPt(r, alTD), dR0 = Math.abs(alLO - alTD), L1 = Math.hypot(TD[0] - a.px, TD[1] - a.pz);
        const t1n = L1 / ((va + vTD) / 2), t1lo = L1 / (1.1 * Math.max(va, vTD)), t1hi = L1 / fA;
        for (const af of [1, 1.15]) for (const aB of TG_BRAKE) {
          const aUp = SP.accTO * af, accA = SP.accTO * Math.min(af, 1.15);
          // the roll's time range for this distance, and the air time that leaves it
          const qHi = rollT(dR0, vmHi, aB, aUp); if (!qHi) { W('dist'); continue; }
          const fastS = Math.max(0, vTD - 0.9 * VR) / aB + Math.max(0, VR - Math.max(vmHi, 0.9 * VR)) / aUp; if (fastS > FAST_ROLL_S) { W('fast'); continue; }
          const airLo = t1lo + t2lo, airHi = t1hi + t2hi, airNat = t1n + t2n;
          let air = clamp(airNat, airLo, airHi); air = Math.min(air, dt - qHi.T); if (air < airLo - 1e-6) { W('time'); continue; }
          const Tg = dt - air; if (Tg < 2) { W('tg2'); continue; }
          const R0 = rollFit(dR0, Tg, aB, aUp); if (!R0) { W('roll'); continue; }
          // split the air time between the approach and the climb-out in proportion to their ranges
          const u = airHi - airLo > 1e-6 ? (air - airLo) / (airHi - airLo) : 0, t1 = t1lo + (t1hi - t1lo) * u, t2 = air - t1;
          if (++tried > 60) break;
          const tTD = a.t + t1 * 1000, tLO = tTD + Tg * 1000;
          const S1 = this.airSeg(a.t, tTD, [a.px, a.pz], [a.vx / sa, a.vz / sa], va, TD, dirR, vTD, a.y, this.groundY(TD[0], TD[1]), a.vsm || -2, -0.8, tr, { final: Math.min(finDef, 0.6 * L1), keepFinal: Math.min(finDef, 0.6 * L1) });
          S1.vglide = true; S1.ph = 'final';
          if (this.segMinV(S1) < 0.93 * fA) { W('s1slow'); continue; }
          // (round 4 iteration 3) no float: an approach from a low fix to a touchdown moved down the runway (the plateau rule's later
          // touchdowns) glided to 8 ft within 2 s and then floated 10 s at 4-9 ft and one speed (a weekday twin, 47 kt) - an approach
          // that spends more than TG_FLOAT_S below 15 ft is refused [inf: 6 s]
          { const D1 = (S1.t1 - S1.t0) / 1000, gyT = this.groundY(TD[0], TD[1]); let low = 0;
            for (let j = 0; j < 40; j++) { const h = glideY(S1, D1 * (j + 0.5) / 40, D1).y - gyT; if (h < 15 * FT) low += D1 / 40; }   // (round 6 iteration 2: also where the glide dips below the runway - it is drawn just above it)
            if (low > TG_FLOAT_S) { W('float'); this.counters.touchGoFloatRefused = (this.counters.touchGoFloatRefused || 0) + 1; continue; } }
          // (a stop-and-go uses less runway than dR0: the lift-off moves back to where its acceleration from rest ends)
          const LOe = R0.stop ? this.axisPt(r, alTD + sgn * R0.dUsed) : LO;
          // (round 4 iteration 2: the climb-out of a touch-and-go may bank up to TG_BANK_MIN below 300 ft - its next fix is often low and up to
          // 45 deg off the runway heading; refusing it left a sub-stall low pass across the hole, which is worse)
          const air2 = { LO: LOe, dirR, vLO: VR, gyLO: this.groundY(LOe[0], LOe[1]), tL: tLO, ini: Math.min(finDef, 0.7 * L2), keep: Math.min(finDef, 0.7 * L2), climb: SP.climb, accA, bankMin: TG_BANK_MIN };
          const S2 = this.takeoffAir(tr, air2, b, false, 1.3);
          if (!S2 || S2.k > 1.3 || S2.k < 0.75 || this.segMinV(S2) < 0.93 * Math.min(fB, VR)) { W(S2 ? 's2k' : 's2:' + (this._taWhy || '').split(' ')[0]); continue; }
          S2.ph = 'initial_climb';
          const ph = R0.stop ? 'stop_and_go' : 'touch_and_go', segs = [S1], RP = polyOf([TD, this.axisPt(r, alTD + sgn * (R0.stop ? R0.dUsed + 1 : dR0 + 1))]); let tq = tTD;
          R0.parts.forEach((q, kq) => { const t2b = kq === R0.parts.length - 1 ? tLO : tq + q.dt * 1000; segs.push(q.acc === 0 && q.v0 === 0
            ? { kind: 'wait', t0: tq, t1: t2b, x: this.axisPt(r, alTD + sgn * q.s0)[0], z: this.axisPt(r, alTD + sgn * q.s0)[1], hd: hR, ph }
            : { kind: 'roll', t0: tq, t1: t2b, dtN: q.dt, R: RP, s0: q.s0, v0: q.v0, acc: q.acc, landing: q.acc < 0, takeoff: q.acc > 0, ph }); tq = t2b; });
          segs.push(S2);
          if (kTD >= TD0s.length || kLO || af > 1 || aB !== TG_BRAKE[0]) this.counters.touchGoMoved = (this.counters.touchGoMoved || 0) + 1;
          if (R0.stop) this.counters.stopGoPlans = (this.counters.stopGoPlans || 0) + 1;
          return { segs, kind: 'touchgo', rwy: r.id, recon: true, t0: a.t, t1: b.t, alTD, alLO: R0.stop ? alTD + sgn * R0.dUsed : alLO, vm: R0.vm, stop: R0.stop, accA };
        }
      }
    }
    this.counters.touchGoNone = (this.counters.touchGoNone || 0) + 1; if (this.debugPlan) console.log('planTouchGo none', JSON.stringify({ dt, ch: Math.round(ch), va: +(va / KT).toFixed(0), vb: +(vb / KT).toFixed(0), hA: Math.round(hA / FT), hB: Math.round(hB / FT), why: WH }));
    return null;
  }
  // (round 9, T-174) two reports low on ONE runway's line (<= LINE_ACROSS beside its centreline, within 20 deg of it, both below 500 ft) that lie closer together
  // than their speeds fly: the way between them is the line itself, flown slower in the middle (retimePath), as long as it stays above the type's air floor. flightCurve()
  // makes up the time with turns: a single swung to the parallel runway and back at 100 ft, with 24 deg of bank each way. The way leaves and meets the line in the directions the reports give, in one
  // shallow curve over the whole gap: laid straight along the line it turned the body by 16 deg within 2 s at the first report, 20 deg of bank at 160 ft. null: not such a pair [inf: every value]
  lineCurve(tr, a, b, dA, dB, sa, sb, dt) {
    if (!tr.dims || tr.dims.cls === 'heli') return null; const ch = Math.hypot(b.px - a.px, b.pz - a.pz); if (ch >= 0.98 * 0.5 * (sa + sb) * dt || ch < 50) return null;
    if (Math.max(a.y - this.groundY(a.px, a.pz), b.y - this.groundY(b.px, b.pz)) > LINE_LOW) return null;
    for (const r of this.site.runways || []) { const sg = Math.sign((b.px - a.px) * r.dir[0] + (b.pz - a.pz) * r.dir[1]) || 1, d = [r.dir[0] * sg, r.dir[1] * sg], ac = (f) => Math.abs((f.px - r.origin[0]) * r.right[0] + (f.pz - r.origin[1]) * r.right[1]);
      if (ac(a) > LINE_ACROSS || ac(b) > LINE_ACROSS || Math.min(dA[0] * d[0] + dA[1] * d[1], dB[0] * d[0] + dB[1] * d[1]) < Math.cos(20 * D2R)) continue;
      const H = (t) => { const u = clamp(t / dt, 0, 1), u2 = u * u, u3 = u2 * u, h = [2 * u3 - 3 * u2 + 1, (u3 - 2 * u2 + u) * ch, 3 * u2 - 2 * u3, (u3 - u2) * ch]; return { x: h[0] * a.px + h[1] * dA[0] + h[2] * b.px + h[3] * dB[0], z: h[0] * a.pz + h[1] * dA[1] + h[2] * b.pz + h[3] * dB[1] }; };
      const G = retimePath({ at: H }, dt, sa, clamp(AIR_ACC_K * this.spd(tr).accTO, 0.6, 1.5), sb), floor = this.airFloor(tr, Math.min(sa, sb));
      for (let j = 0; j <= 24; j++) { const t = clamp(dt * j / 24, 0.5, dt - 0.5), p = G.at(dt * j / 24), p0 = G.at(t - 0.5), p1 = G.at(t + 0.5); if (p.v < 0.93 * floor || p.v * Math.abs(wrapPi(bearR(p1.vx, p1.vz) - bearR(p0.vx, p0.vz))) > 9.81 * Math.tan(LOW_BANK_DEG * D2R)) return null; }
      this.counters.lineCurve = (this.counters.lineCurve || 0) + 1; return G; }
    return null;
  }
  // (round 9, T-182) the approach part of a planned landing whose report lies on the line of the runway it lands on (<= LINE_ACROSS beside the centreline, within 20 deg of it): one shallow
  // curve onto the centreline (a cubic, leaving in the direction of the report), then straight to the touchdown point E. flightCurve() took the 10 to 20 deg the report points off the line with
  // full turns: 23 deg of bank to the left and 20 to the right at 300 ft, 53 m beside the line. The shortest curve that asks for no more than FINAL_BANK is flown, so that it strays least from the line;
  // up to LAND_BANK_DEG where the way is short. Arguments as for airSeg. null: no such report, or no such curve - then as before [inf: every value]
  lineFinal(tr, t0, t1, p0, d0, s0, E, dir, s1, y0, y1, vy0, vy1) {
    if (!tr.dims || tr.dims.cls === 'heli') return null; const D = (t1 - t0) / 1000, px = E[0] - p0[0], pz = E[1] - p0[1], al = px * dir[0] + pz * dir[1], ac = px * dir[1] - pz * dir[0], cs = d0[0] * dir[0] + d0[1] * dir[1];
    if (!(D > 2) || al < 100 || Math.abs(ac) > LINE_ACROSS || cs < Math.cos(20 * D2R)) return null;
    const m0 = (d0[1] * dir[0] - d0[0] * dir[1]) / cs, aMax = clamp(AIR_ACC_K * this.spd(tr).accTO, 0.6, 1.5);   // metres beside the line per metre along it, to the right; ac: the report's place, to the right
    const at = (L) => (t) => { const x = al * clamp(t / D, 0, 1), u = Math.min(1, x / L), y = ac * (2 * u * u * u - 3 * u * u + 1) + m0 * L * (u * u * u - 2 * u * u + u); return { x: E[0] - dir[0] * (al - x) - dir[1] * y, z: E[1] - dir[1] * (al - x) + dir[0] * y }; };
    for (const bank of [FINAL_BANK, LAND_BANK_DEG]) { const kMax = GRAV * Math.tan(bank * D2R) / (Math.max(s0, s1) ** 2); let L = 40; const kOf = (l) => Math.max(Math.abs(6 * ac / l + 4 * m0), Math.abs(6 * ac / l + 2 * m0)) / l; while (L < 0.8 * al && kOf(L) > kMax) L += 10;
      if (kOf(L) > kMax) continue; L = Math.min(Math.max(L, 3 * s0), 0.8 * al);
      let C = retimePath({ at: at(L) }, D, s0, aMax, s1); if (!C || !isFinite(C.vc) || !(C.vc > 0) || Math.max(Math.abs(C.a1), Math.abs(C.a2)) > 1.05 * aMax) return null;
      // (round 10, T-189) one steady speed and the whole change in the last seconds above the runway: light singles gained 15 kt in the 6 s before the wheels touched. The change is spread over the approach
      { const SP = this.spd(tr), ev = evenRamps(C.len, D, s0, s1, Math.max(0.935 * this.airFloor(tr, s0), LO_STALL_K * SP.vapp / 1.3), aMax); if (ev) C = retimePath({ at: at(L), ramps: ev }, D, s0, aMax, s1); } C.k = C.len / (D * Math.max(1, (s0 + s1) / 2));
      const S = { kind: 'air', t0, t1, C, y0, y1, vy0, vy1, line: true }; if (this.segLowBankDrawn(S, y1, () => LAND_BANK_DEG, 1e9) > 0) continue; this.counters.lineFinal = (this.counters.lineFinal || 0) + 1; return S; }
    return null;
  }
  // (round 6: plain - the shortest path, without the one-way rule of turnFlight (opt.noRev); a low pass re-timed on the hole's path keeps it)
  airCurveFor(tr, a, b, dt, plain = false) {
    const k = 'h' + a.t + (plain ? 'p' : ''); if (tr.routeCache.has(k)) return tr.routeCache.get(k);
    const sa = Math.hypot(a.vx, a.vz), sb = Math.hypot(b.vx, b.vz);
    let dA = sa > 1 ? [a.vx / sa, a.vz / sa] : null, dB = sb > 1 ? [b.vx / sb, b.vz / sb] : null; const opt = plain ? { noRev: false } : {};
    // (iteration 2 of review round 3, F2) a runway pass inside the hole - a low pass, touch-and-go or go-around: the part below
    // ~100 ft stays a straight on the runway centreline (f.lowPass, report()) and the lateral join to the other fix is flown
    // above it (it was a Hermite S-curve over the infield grass at 0-50 ft, drifting toward the parallel runway). From a low fix
    // a: along the runway to its far end, but no closer than 400 m to b's abeam point; into a low fix b: a straight final of up
    // to 400 m [inf]
    const rwOf = (f) => f.lowPass ? (this.site.runways || []).find(r => r.id === f.lowPass.rid) : null;
    const rA = rwOf(a), rB = rwOf(b);
    if (rA && dA) { const sg = a.lowPass.sgn, dir = [rA.dir[0] * sg, rA.dir[1] * sg], rem = sg > 0 ? rA.length - a.lowPass.al : a.lowPass.al;
      const toB = (b.px - a.px) * dir[0] + (b.pz - a.pz) * dir[1], L0 = Math.max(0, Math.min(rem + 100, toB - 400, 0.8 * toB));
      dA = dir; if (L0 > 30) { opt.initial = L0; opt.keepInitial = L0; } }
    if (rB && dB) { const sg = b.lowPass.sgn, dir = [rB.dir[0] * sg, rB.dir[1] * sg], back = (b.px - a.px) * dir[0] + (b.pz - a.pz) * dir[1], L1 = Math.max(0, Math.min(400, 0.6 * back));
      dB = dir; if (L1 > 30) { opt.final = L1; opt.keepFinal = L1; } }
    let G = dA && dB ? this.flightCurve(tr, [a.px, a.pz], dA, sa, [b.px, b.pz], dB, sb, dt, opt) : null;
    // (round 9, T-174) on one runway's line the straight way - but not in place of a touch-and-go: where the first way is too slow for the type, target0() tries one before anything else, and the line
    // comes only after it (G.line). Tried first, the line, just fast enough, turned a touch-and-go into a long low pass at stalling speed
    const Ln = sa > 1 && sb > 1 ? this.lineCurve(tr, a, b, [a.vx / sa, a.vz / sa], [b.vx / sb, b.vz / sb], sa, sb, dt) : null;
    if (Ln) { if (!plain && G && this.curveMinV(tr, G, dt, a, b) < 0.93 * this.airFloor(tr, Math.min(a.gsm, b.gsm))) G.line = Ln; else G = Ln; }
    if (G) G.lowA = !!rA; this.cacheSet(tr, k, G); return G;
  }
  // the air path between two poses (fix round 2): geoHermite, unless its tightest turn needs more than ~30 deg of bank at the
  // flown speed - then a Dubins turn-straight-turn path at a 25-deg-bank radius, lengthened on the initial heading to the
  // length the reported speeds fly (motion.js turnFlight). opt.final: m of straight final into p1 (landings) [inf]
  flightCurve(tr, p0, d0, s0, p1, d1, s1, D, opt = {}) {
    // (round 6, H3: every fixed-wing air path - a hole between fixes, a planned climb-out's join to its first airborne fix - turns
    // only the way its heading changes when that fits its time: turnFlight opt.noRev; the forced climb-out of a light single turned right to
    // its join heading + 6 deg and back left into it, +19 -> -14 deg of bank within 4 s at ~500 ft)
    // (not an approach into a touchdown - opt.final: its time split and touchdown point are chosen against the path's length, and the longer
    // one-way path moved touchdowns and the take-offs that follow them, weekday window)
    if (opt.noRev == null && !opt.final) opt = { ...opt, noRev: true };
    const G = geoHermite(p0, d0, s0, p1, d1, s1, D);
    if (tr.dims && tr.dims.cls === 'heli') return G;
    // (round 5, V2 / V6) a climb-out whose join to the first airborne fix turns little is flown as the longest straight on the runway
    // heading that still leaves a natural Hermite join within GENTLE_BANK deg (straightHermite): the Dubins join below turns at its full
    // 25-deg radius for any change, and case S's 1-deg / 1-m join became two short arcs that rocked the wings at 45-70 ft
    if (opt.initial && !opt.final) { const J = this.gentleJoin(p0, d0, s0, p1, d1, s1, D, opt); if (J) { this.counters.gentleJoin = (this.counters.gentleJoin || 0) + 1; return J; } }
    // (the radius from the speed the path is FLOWN at - a path longer than the reported speeds fly is flown faster, and the
    // bank needed grows with the square of it)
    const vG = Math.max(s0, s1, G.len / D, 20);
    if (!opt.final && !opt.initial && hermiteMaxCurv(G, D) <= GRAV * Math.tan(30 * D2R) / (vG * vG)) return G;
    // (a straight-ahead join - the target lies on the initial heading - needs no Dubins path)
    if ((opt.initial || opt.final) && hermiteMaxCurv(G, D) <= 1e-4) return G;
    if (opt.final === 0) delete opt.final; if (opt.initial === 0) delete opt.initial;
    // bank 25 deg first; when the path is then too long for the hole, 30 and 35 deg and a shorter final [inf]
    let best = null;
    for (const [bank, fs] of (opt.banks || [[25, 1], [30, 0.6], [35, 0.35]])) {
      let v = Math.max(s0, s1, 20), F = null;
      // (review round 3: opt.keepInitial / keepFinal - metres of the straight that are never shortened: the reconstructed
      // climb-out and final stay aligned with the runway for the first / last ~12 s)
      const ini = Math.max((opt.initial || 0) * fs, Math.min(opt.initial || 0, opt.keepInitial || 0)), fin = Math.max((opt.final || 0) * fs, Math.min(opt.final || 0, opt.keepFinal || 0));
      for (let it = 0; it < 3; it++) { F = turnFlight(p0, d0, s0, p1, d1, s1, D, Math.max(60, v * v / (GRAV * Math.tan(bank * D2R))), { ...opt, final: fin, initial: ini }); if (!F) break; const v2 = Math.max(s0, s1) * F.k; if (Math.abs(v2 - v) < 1) break; v = v2; }
      if (F && (!best || F.k < best.k)) best = F;
      if (F && F.k <= (opt.kOk || 1.15)) break;
    }
    if (opt.keepInitial || opt.keepFinal) {
      if (best && best.k <= 1.35) return best;
      // (no room for the kept straight at a sane speed: shorten it, down to none - never a path flown at 2-3 x the speed)
      const ki = (opt.keepInitial || 0) * 0.5, kf = (opt.keepFinal || 0) * 0.5;
      if (ki >= 100 || kf >= 100) return this.flightCurve(tr, p0, d0, s0, p1, d1, s1, D, { ...opt, initial: Math.min(opt.initial || 0, Math.max(ki, opt.initial ? 0 : 0)), final: Math.min(opt.final || 0, Math.max(kf, 0)), keepInitial: ki >= 100 ? ki : 0, keepFinal: kf >= 100 ? kf : 0 });
      return this.flightCurve(tr, p0, d0, s0, p1, d1, s1, D, { ...opt, keepInitial: 0, keepFinal: 0 });
    }
    // (round 6, H5) a climb-out keeps at least opt.minInitial of its straight (to 100 ft, else 50 ft, after the lift-off) before the straight is
    // dropped altogether: with none, a forced touch-and-go climb-out turned at once and banked 12-15 deg at 1-5 ft over the runway
    // (only where that path is flown at <= 1.15 x the reported speeds - the air_overspeed limit; else no straight, as before)
    if (best && best.k > 1.35 && opt.minInitial) for (const [q, mi] of opt.minInitial.entries()) { if (!(mi > 1 && (opt.initial || 0) > mi + 1)) continue;
      const M = this.flightCurve(tr, p0, d0, s0, p1, d1, s1, D, { ...opt, initial: mi, keepInitial: Math.min(opt.keepInitial || 0, mi), minInitial: null, noFallback: true });
      if (M && M.k != null && M.k <= 1.15) { this._mi = q + 1; this.counters.climbMinInitial = (this.counters.climbMinInitial || 0) + 1; return M; } }
    if (opt.noFallback && (!best || best.k > 1.35)) return null;
    if (best && best.k > 1.35 && (opt.final || opt.initial)) return this.flightCurve(tr, p0, d0, s0, p1, d1, s1, D, { ...opt, final: 0, initial: 0 });   // no room for a final / straight climb-out
    if (!best || best.k > 1.35) return G;
    this.counters.turnFlight = (this.counters.turnFlight || 0) + 1;
    return best;
  }
  // (round 5) the gentle straight + Hermite climb-out join: the largest straight e (>= opt.keepInitial, the kept climb-out) whose Hermite
  // join stays within GENTLE_BANK deg of coordinated bank at the faster end speed; null when none does [inf: 12 deg, 10 steps]
  gentleJoin(p0, d0, s0, p1, d1, s1, D, opt) {
    const dAl = (p1[0] - p0[0]) * d0[0] + (p1[1] - p0[1]) * d0[1]; if (!(dAl > 60)) return null;
    // a join within HO_LAT_M beside the straight and HO_DH deg off its heading is no turn at all: the climb-out stays straight on the
    // runway heading to the fix's point abeam, and the hand-over blend (target) takes the rest out over 5-12 s - case S's fix lay 0.9 m
    // beside the line at 0.84 deg, which no join within the bank limit reaches after its kept 266-m straight [inf: 5 m, 4 deg]
    const dLat = (p1[0] - p0[0]) * d0[1] - (p1[1] - p0[1]) * d0[0], dH = Math.acos(clamp(d0[0] * d1[0] + d0[1] * d1[1], -1, 1));
    if (Math.abs(dLat) <= HO_LAT_M && dH <= HO_DH * D2R) { const J = straightHermite(p0, d0, s0, [p0[0] + d0[0] * dAl, p0[1] + d0[1] * dAl], d0, s1, D, Math.max(0, dAl - 20)); if (J) { J.straight = true; this.counters.straightJoin = (this.counters.straightJoin || 0) + 1; return J; } }
    // (and at least FORCE_STRAIGHT_S of the climb-out straight before the gentle turn starts: with no kept straight the Hermite turned a
    // touch-and-go's climb-out 25 deg off the runway heading within 12 s of the lift-off - misaligned_transitions)
    const v = Math.max(s0, s1, 20), kLim = GRAV * Math.tan(GENTLE_BANK * D2R) / (v * v), eMax = 0.85 * dAl, eMin = Math.min(eMax, Math.max(0, opt.keepInitial || 0, v * FORCE_STRAIGHT_S));
    for (let j = 0; j <= 10; j++) { const e = eMax - (eMax - eMin) * j / 10; if (e < eMin - 1e-6) break;
      const J = straightHermite(p0, d0, s0, p1, d1, s1, D, e); if (J && J.kMax <= kLim) return J; }
    return null;
  }
  cacheSet(tr, k, v) { tr.routeCache.set(k, v); if (this._peekKeys) this._peekKeys.push(k); if (tr.routeCache.size > 60) tr.routeCache.delete(tr.routeCache.keys().next().value); }
  // the position a segment starts / ends at: a fix of a still run stands for the run's rest pose (spot pose, median, physics
  // offset) - so leaving a parking spot or arriving at one is continuous with the pose drawn there
  // (round 7, N1: a creeping fix (< TSM_V) beside a recorder hole, with a standstill <= 10 s on its other side whose rest pose lies within REST_LOCK_M: that pose - the aircraft
  // stood there when it went silent, or has just arrived there; the route used to start at the fix, 2.5 m ahead and 0.5 m beside the pose, 18 deg off the taxiway)
  endPt(tr, f) {
    if (f.ground && f.stillRun) { const P = tr.rests.get(f.stillRun[0]); if (P) return [P.x, P.z]; }
    else if (f.ground && (f.gsm || 0) < TSM_V && tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle) { const F = tr.fx, tL = F[F.length - 1].t;
      if (f._epT !== tL) { f._epT = tL; f._ep = null; const i = F.indexOf(f), hole = (p, q) => p && q && q.t - p.t > HOLE_S * 1000;
        if (i >= 0) for (const sg of [-1, 1]) { if (f._ep || !(sg < 0 ? hole(f, F[i + 1]) : hole(F[i - 1], f))) continue;
          for (let k = i + sg; k >= 0 && k < F.length && Math.abs(F[k].t - f.t) <= 10000; k += sg) { const q = F[k]; if (!q.ground || (q.gsm || 0) >= TSM_V) break; if (q.stillRun) { const P = tr.rests.get(q.stillRun[0]); if (P && Math.hypot(P.x - f.px, P.z - f.pz) <= REST_LOCK_M) f._ep = [P.x, P.z]; break; } } } }
      if (f._ep) return f._ep; }
    return [f.px, f.pz]; }
  // (round 8, item 4) where a path across a hole ENDS that arrives at a standing aircraft: where its FIRST report of that stand puts it, not the stand's rest pose, the median of its reports,
  // which moves by a few tenths of a metre as they come in. A path is planned when it is first asked for, and that moment follows the frame rate: a single at a run-up stand was planned to a rest
  // pose of one report at 30 fps and of two at 10; the pose then moved 0.73 m from the one and 0.4 m from the other, on either side of staleEnd's 0.7 m, so one path was planned again and the
  // other was not, and the aircraft stood there for two minutes at 239 or at 261 deg. The body stops within the rest lock of the pose either way. Not for a parking spot, whose pose is fixed [inf: 1.5 m]
  arrPt(tr, b) { const B = this.endPt(tr, b); if (!b.ground || !b.stillRun || !tr.dims || tr.dims.cls === 'heli' || tr.vehicle) return B; const P = tr.rests.get(b.stillRun[0]); if (!P || P.spot || P.inHangar || !P.ant || P.rule !== 'median of the still fixes') return B;
    const dx = b.px - P.ant[0], dz = b.pz - P.ant[1]; return Math.hypot(dx, dz) <= 1.5 ? [B[0] + dx, B[1] + dz] : B; }
  // (round 7 iteration 2, Q1) where the next path starts: at the body, when it stands farther from its rest pose than the lock's offset reaches (STAY_M)
  // (iteration 3, Q2: a short hop from 0.5 m off - its 9 m left no room to take out the 2 m the physics had moved it, and the nose swung 50 deg at the end)
  startPt(tr, f, off = null) { const A = this.endPt(tr, f), c = tr.ctl; if (!(f.ground && f.stillRun && c && c.ground && c.lock && tr.dims)) return A; const d = Math.hypot(c.x - A[0], c.z - A[1]); return d > (off ?? Math.max(REST_LOCK_M, (tr.dims.track || 0) + 1)) && d <= STAY_M ? [c.x, c.z] : A; }
  // (round 7 iteration 2, Q1) an aircraft standing at rest whose next movement - by the reports already received - leads more than 30 deg off its nose is turned before it
  // moves off, slowly, as at the start of a planned route: it swung round at 20 deg/s when the movement began (its true heading, where its last standing report gives one within 60 deg of that
  // way; not by less than 30 deg: that is taken rolling). The target is sampled ahead once per second of waiting (no
  // instant past the newest report, no take-off / landing transition; planned routes turn it themselves) -> [the moment it moves off (ms), its direction (rad)] | null
  nextMove(tr, tD) {
    const F = tr.fx, tL = F[F.length - 1].t, N = tr._nm; if (N && N.tL === tL && (N.r == null || tD < N.r[0])) return N.r;
    const M = tr._nm = { tL, r: null }, q = {}, rp = tr.restPose, rh = tr._raw, xp = tr.xplan, lu = this._luRung, own = !this._peekKeys; if (own) this._peekKeys = []; let x0 = null, z0 = null, tM = null, i = 0;
    try { for (let t = tD; t < tL && t < tD + 150000; t += tM == null ? 1000 : 250) {
        while (i + 1 < F.length && F[i + 1].t <= t) i++; if (i + 1 >= F.length || !F[i].ground || !F[i + 1].ground || (tr.xplan && t >= tr.xplan.t0)) break;
        q.peek = true; this.target0(tr, t, q); if (!q.ground || q.before) break; if (x0 == null) { x0 = q.x; z0 = q.z; }
        const d = Math.hypot(q.x - x0, q.z - z0); if (tM == null) { if ((/^(route|chord)/.test(q.mode) && q.stop) || /^x?plan:/.test(q.mode)) break; if ((q.gs || 0) > 0.4 && d > 0.8) tM = t; } if (d > 5) { let g = bearR(q.x - x0, q.z - z0), k = i + 1; while (k > 0 && (F[k].t > (tM ?? t) || !F[k].stillRun)) k--; if (F[k].stillRun && F[k].hdReal && Math.abs(wrapPi(F[k].hd - g)) < 60 * D2R) g = F[k].hd; M.r = [tM ?? t, g]; break; } } }
    finally { if (tr.xplan !== xp) { for (const k of this._peekKeys) tr.routeCache.delete(k); tr.xplan = xp; } if (own) this._peekKeys = null; tr.restPose = rp; tr._raw = rh; this._luRung = lu; }
    return M.r;
  }
  // both bracket fixes in the same still run: the run's rest pose
  restTarget(tr, o, a, b) {
    if (!a.stillRun || !b.stillRun || a.stillRun[0] !== b.stillRun[0]) return null;
    const P = this.restOf(tr, a); if (!P) return null;
    tr.restPose = P;
    Object.assign(o, { x: P.x, z: P.z, y: this.groundY(P.x, P.z), vx: 0, vz: 0, vy: 0, gs: 0, ground: true, ex: 0, stop: true, rest: P, hd: P.hdg != null ? P.hdg * D2R : null, mode: 'rest' });
    return o;
  }
  fill(o, r) { Object.assign(o, { x: r.px, z: r.pz, y: r.y, vx: r.vx, vz: r.vz, vy: r.ground ? 0 : (r.vsm || 0), gs: r.gsm, ground: r.ground, hd: r.hdReal ? r.hd : null }); return o; }
  // past the newest fix: dead reckoning with constant turn for DR_MAX_S, then on the ground a smooth stop (sfo3d) and in the
  // air straight and level at constant speed (a fixed-wing aircraft never comes to rest in the air; the track fades out
  // after AIR_HIDE_S, update())
  extrapolate(tr, L, dt, o) {
    o.ex = dt; o.mode = 'extrap';
    // (review round 3, M1) on a runway: the take-off continues (then hidden) or the aircraft rolls off at the exit ahead
    if (L.ground && tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle) { const C = this.runwayCont(tr, L);
      if (C) { const t = L.t + dt * 1000; this.samplePlan(C, Math.min(t, C.t1), o); o.mode = 'cont:' + C.kind + ':' + o.seg; o.ex = dt; o.recon = true; o.route = true;
        if (C.depart && t > C.t1) o.hideSeg = true; return o; } }
    if (L.ground && L.stillRun) { const rt = this.restTarget(tr, o, L, L); if (rt) return rt; }
    if (L.ground) return this.groundStop(tr, L, dt, o);
    // (iteration 3, F1) a fixed-wing aircraft last heard low on final, lined up with a runway: the landing continues - touchdown in the
    // touchdown zone, roll-out to the first exit it can make (airLandCont); it used to fly on level at its last speed a few feet over
    // the runway until it was hidden
    if (tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle) { const C = this.airLandCont(tr, L);
      if (C) { const t = L.t + dt * 1000; this.samplePlan(C, Math.min(t, C.t1), o); o.mode = 'cont:land:' + o.seg; o.ex = dt; o.recon = true; return o; } }
    // an airborne fixed-wing fix without a usable speed (a first TIS-B / MLAT position, gs missing): no velocity to fly on -
    // not drawn until a second fix gives one (fix round 2: the body circled away from a target standing still in the air)
    if (!tr.vehicle && tr.dims && tr.dims.cls !== 'heli' && !(L.gsm > 5)) o.hideSeg = true;
    let vx = L.vx, vz = L.vz, x = L.px, z = L.pz; const w = L.turn || 0; const t1 = Math.min(dt, DR_MAX_S);
    if (Math.abs(w) > 1e-4) { const sp = Math.hypot(vx, vz), h0 = bearR(vx, vz), h1 = h0 + w * t1; x += sp / w * (Math.cos(h0) - Math.cos(h1)); z -= sp / w * (Math.sin(h1) - Math.sin(h0)); const v = hvR(h1); vx = v[0] * sp; vz = v[1] * sp; }
    else { x += vx * t1; z += vz * t1; }
    const rest = dt - t1;
    if (rest > 0) { if (L.ground) { const k = DR_STOP_TAU_S * (1 - Math.exp(-rest / DR_STOP_TAU_S)); x += vx * k; z += vz * k; const d = Math.exp(-rest / DR_STOP_TAU_S); vx *= d; vz *= d; } else { x += vx * rest; z += vz * rest; } }
    Object.assign(o, { x, z, vx, vz, gs: Math.hypot(vx, vz), ground: L.ground, hd: L.hdReal ? L.hd : null });
    o.y = L.ground ? this.groundY(x, z) : Math.max(this.groundY(x, z) + 0.3, L.y + (L.vsm || 0) * Math.min(dt, 10)); o.vy = L.ground || dt > 10 ? 0 : (L.vsm || 0);
    return o;
  }
  // ---- a silent aircraft on a runway (review round 3, M1). The display has passed the newest fix of a fixed-wing aircraft
  // that is on a runway (rolling, or standing lined up): it is never left standing there. Either it was taking off - lined up,
  // accelerating, at >= 0.9 VR, or a pattern aircraft (a touch-and-go / low pass in the last 30 min) last heard airborne at
  // >= 0.6 VR over the runway - and the take-off continues: the roll on the centreline at the type's take-off acceleration,
  // lift-off at VR inside the runway, 20 s of straight climb-out, then the aircraft is hidden (departed, no signal; drawn again
  // when it is heard). Or it was landing / moving along the runway: it brakes on the centreline (<= 2 m/s2 GA, 2.5 others) to
  // the first exit ahead it can make and rolls off until it is clear of the runway (TaxiNet.exitPath), where groundLost keeps
  // it ('No signal'). [inf: every rule; review round 3 found a silent C172 drawn stopped ON 28L and another landing through it]
  airLandCont(tr, L) {
    const k = 'al' + L.t; if (tr.routeCache.has(k)) return tr.routeCache.get(k);
    let P = null; try { P = this.planAirLandCont(tr, L); } catch (e) { P = null; if (this.debugCuts) console.error(e); }
    this.cacheSet(tr, k, P); if (P) this.counters.silentFinal = (this.counters.silentFinal || 0) + 1; return P;
  }
  // last heard <= 150 ft above the runway (or <= 300 ft and descending), within 25 deg and 100 m of its extended centreline, before
  // its far end: glide to a touchdown in the touchdown zone (or 3.5 deg down from the fix), roll out to the first exit it can brake
  // to, along it until clear of the runway [inf: 150 / 300 ft, 25 deg, 100 m, 3.5 deg]
  planAirLandCont(tr, L) {
    const T = tr.dims; if (!this.site || !this.net.ok || Math.hypot(L.px, L.pz) > GROUND_VIEW_M || !(L.gsm > 10)) return null;
    const B = this.rwyFor(L.px, L.pz, L.dir, 100); if (!B) return null;
    const r = B.r, sgn = B.sgn, hR = bearR(r.dir[0] * sgn, r.dir[1] * sgn); if (Math.abs(wrapPi(L.dir - hR)) > 25 * D2R) return null;
    const h = (L.y - this.groundY(L.px, L.pz)) / FT; if (!(h <= 150 || (h <= 300 && (L.vsm ?? 0) < -1))) return null;
    const left = (al) => sgn > 0 ? r.length - al : al; if (left(B.al) < 300) return null;
    const SP = this.spd(tr), endName = sgn > 0 ? r.id.split('/')[0] : r.id.split('/')[1], thrAl = sgn > 0 ? thrDispM(endName) : r.length - thrDispM(endName);
    const tdz = T.cls === 'jet' ? 300 : T.cls === 'turboprop' ? 200 : 150;
    let alTD = thrAl + sgn * tdz; const gl = Math.max(60, Math.max(0, h * FT) / Math.tan(3.5 * D2R)); if ((B.al + sgn * gl - alTD) * sgn > 0) alTD = B.al + sgn * gl;
    if (left(alTD) < 200) return null;
    const vTD = clamp((h < 100 ? 0.955 : 1) * Math.min(L.gsm, SP.vtd), Math.min(SP.vr, 0.955 * L.gsm), SP.vtd * 1.3), TD = this.axisPt(r, alTD), dirR = [r.dir[0] * sgn, r.dir[1] * sgn];
    const dA = Math.hypot(TD[0] - L.px, TD[1] - L.pz), tAir = Math.max(1, dA / ((L.gsm + vTD) / 2)), sa = Math.max(1, Math.hypot(L.vx, L.vz));
    const S = this.airSeg(L.t, L.t + tAir * 1000, [L.px, L.pz], [L.vx / sa, L.vz / sa], L.gsm, TD, dirR, vTD, L.y, this.groundY(TD[0], TD[1]), Math.min(0, L.vsm ?? -2), -0.8, tr, { final: Math.min(400, 0.6 * dA), keepFinal: Math.min(400, 0.6 * dA) });
    S.vglide = true; S.ph = 'final';
    if (this.segMinV(S) < 0.93 * this.airFloor(tr, L.gsm)) return null;
    const dec = T.cls === 'jet' || T.cls === 'turboprop' ? 2.5 : 2.0, dMin = Math.max(5, (vTD * vTD - 36) / (2 * dec));
    const EX = this.net.exitsFor(r, sgn).filter(e => (e.al - alTD) * sgn >= dMin); EX.sort((p, q) => p.tier - q.tier || (p.al - q.al) * sgn);
    for (const e of EX) {
      let best = null; for (const Lk of e.out) { const X = this.net.exitPath(r, e, Lk, T.L); if (!X) continue; let len = 0; for (let q = 1; q < X.length; q++) len += Math.hypot(X[q][0] - X[q - 1][0], X[q][1] - X[q - 1][1]); if (!best || len < best.len) best = { X, len }; }
      if (!best) continue;
      const pts = [TD, [e.x, e.z], ...best.X.slice(1)], G0 = this.profiled(tr, pts, 1e-3, null, null, 'exit', true, { v0: vTD, v1: 0, rwyHead: Math.abs(e.al - alTD) });
      // (round 4: re-profiled over its own shortest time - a 1-ms profile sampled at real time jumped to its end at once: the body drove
      // the straight line from the touchdown to the exit's end across the grass)
      const G = G0 && this.profiled(tr, pts, Math.max(1e-3, G0.P.tmin), null, null, 'exit', true, { v0: vTD, v1: 0, rwyHead: Math.abs(e.al - alTD) });
      if (!G) continue;
      const t1 = S.t1 + G.P.tmin * 1000;
      return { segs: [S, { kind: 'prof', t0: S.t1, t1, G }], kind: 'exit', rwy: r.id, t0: L.t, t1, recon: true, landing: true };
    }
    return null;
  }
  runwayCont(tr, L) {
    const k = 'rc' + L.t; if (tr.routeCache.has(k)) return tr.routeCache.get(k);
    let P = null; try { P = this.planRunwayCont(tr, L); } catch (e) { P = null; if (this.debugCuts) console.error(e); }
    this.cacheSet(tr, k, P); if (P) this.counters['silentRunway_' + P.kind] = (this.counters['silentRunway_' + P.kind] || 0) + 1; return P;
  }
  // (round 5 iteration 3, G7) inside a runway's protected zone: along it (+-60 m past its ends) and nearer its centreline than its runway holding
  // position (taxigraph hold bars, TaxiNet.holdDist) + m
  rwyZone(x, z, m = 0) {
    for (const r of (this.site && this.site.runways) || []) { const px = x - r.origin[0], pz = z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1];
      if (al >= -60 && al <= r.length + 60 && Math.abs(ac) < (this.net && this.net.holdDist ? this.net.holdDist(r) : 38) + m) return true; }
    return false;
  }
  runwayAt(x, z, m = 3) {
    for (const r of (this.site && this.site.runways) || []) { const px = x - r.origin[0], pz = z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1];
      if (al >= -5 && al <= r.length + 5 && Math.abs(ac) <= r.halfWidth + m) return { r, al, ac }; }
    return null;
  }
  planRunwayCont(tr, L) {
    const T = tr.dims; if (!T || T.cls === 'heli' || tr.vehicle || !this.site || !this.net.ok) return null;
    if (Math.hypot(L.px, L.pz) > GROUND_VIEW_M) return null;
    const RW = this.runwayAt(L.px, L.pz, 3); if (!RW) return null;
    const { r } = RW, SP = this.spd(tr), moving = L.gsm > 1.5;
    const h = moving ? L.dir : (L.hdReal ? L.hd : (L.hd ?? L.dir));
    const hR = bearR(r.dir[0], r.dir[1]); let sgn = h != null ? (Math.cos(h - hR) >= 0 ? 1 : -1) : (this.classifier.flow.end === '10' ? 1 : -1);
    const aligned = h != null && Math.abs(Math.cos(h - hR)) > Math.cos(25 * D2R);
    const i = tr.fx.indexOf(L), prev = i > 0 ? tr.fx[i - 1] : null;
    const dv = prev && prev.ground && L.t - prev.t < 20000 && L.t > prev.t ? (L.gsm - (prev.gsm || 0)) / ((L.t - prev.t) / 1000) : 0;
    const pattern = tr.patternT != null && L.t - tr.patternT < 1800e3;
    const vAl = moving ? L.gsm * Math.abs(Math.cos(h - hR)) : 0;
    const depart = (!moving && aligned && (L.ph === 'line_up' || L.ph === 'takeoff_roll')) || (moving && aligned && (vAl >= 0.9 * SP.vr || (dv > 0.3 && vAl > 8) || (!L.g && pattern && vAl >= 0.6 * SP.vr)));
    const al0 = clamp(RW.al, 0, r.length), left = (al) => sgn > 0 ? r.length - al : al, A0 = this.axisPt(r, al0), dirR = [r.dir[0] * sgn, r.dir[1] * sgn];
    if (depart) {
      const v0 = Math.min(vAl, SP.vr), acc = SP.accTO; let d = Math.max(0, (SP.vr * SP.vr - v0 * v0) / (2 * acc));
      d = Math.max(Math.min(d, left(al0) - 30), 0);
      const accE = d > 1 ? Math.max(0, (SP.vr * SP.vr - v0 * v0) / (2 * d)) : 0, tR = accE > 0 ? (SP.vr - v0) / accE : 0, LO = this.axisPt(r, al0 + sgn * d), segs = [];
      if (tR > 0.05) segs.push({ kind: 'roll', t0: L.t, t1: L.t + tR * 1000, R: polyOf([A0, this.axisPt(r, al0 + sgn * (d + 1))]), s0: 0, v0, acc: accE, takeoff: true });
      const tA = 20, v2 = 1.2 * SP.vr, len = (SP.vr + v2) / 2 * tA, P1 = [LO[0] + dirR[0] * len, LO[1] + dirR[1] * len], gy = this.groundY(LO[0], LO[1]), t1 = L.t + tR * 1000;
      const yTop = gy + (T.cls === 'jet' ? 1500 : r.id === '10L/28R' ? 800 : 600) * FT, y1a = Math.min(yTop, gy + SP.climb * 0.8 * tA);
      segs.push({ kind: 'air', t0: t1, t1: t1 + tA * 1000, C: geoHermite(LO, dirR, SP.vr, P1, dirR, v2, tA), y0: gy, y1: y1a, vy0: SP.climb * 0.5, vy1: y1a < yTop ? SP.climb * 0.8 : 0, ph: 'initial_climb' });
      // (iteration 3 of review round 3, F3) a pattern aircraft then turns crosswind on its runway's pattern side (FAA NASR traffic
      // direction: 28L / 10L left, 28R / 10R right, RWY_ENDS.rhTraffic [obs]) at a 25-deg bank, climbing on toward the pattern
      // altitude (TPA 600 ft AGL, 800 ft for 10L/28R [obs NASR]), for up to 40 s more before it is hidden - the touch-and-go
      // C172 used to vanish 205 ft over 28L after 20 s; a new fix heard meanwhile joins from where the body is (anchorAt) [inf: 25 deg,
      // the 40 s]
      let tEnd = t1 + tA * 1000;
      if (pattern && !(T.cls === 'jet')) {
        const end = sgn > 0 ? r.id.split('/')[0] : r.id.split('/')[1], side = RWY_ENDS[end] && RWY_ENDS[end].rhTraffic ? 1 : -1;
        const Rt = v2 * v2 / (GRAV * Math.tan(25 * D2R)), rgt = [-dirR[1], dirR[0]], nrm = [rgt[0] * side, rgt[1] * side], Cc = [P1[0] + nrm[0] * Rt, P1[1] + nrm[1] * Rt];
        const pts = []; for (let j = 0; j <= 12; j++) { const th = (Math.PI / 2) * j / 12; pts.push([Cc[0] - nrm[0] * Rt * Math.cos(th) + dirR[0] * Rt * Math.sin(th), Cc[1] - nrm[1] * Rt * Math.cos(th) + dirR[1] * Rt * Math.sin(th)]); }
        const E = pts[pts.length - 1]; for (let j = 1; j <= 4; j++) pts.push([E[0] + nrm[0] * v2 * 4 * j, E[1] + nrm[1] * v2 * 4 * j]);
        const Rp = polyOf(pts), tB = Rp.len / v2, y1b = Math.min(yTop, y1a + SP.climb * 0.8 * tB);
        const Cb = { len: Rp.len, at: (tau) => { const p = polyAtSmooth(Rp, clamp(tau, 0, tB) * v2); return { x: p.x, z: p.z, vx: p.ux * v2, vz: p.uz * v2, s: v2 * tau, v: v2 }; } };
        segs.push({ kind: 'air', t0: tEnd, t1: tEnd + tB * 1000, C: Cb, y0: y1a, y1: y1b, vy0: y1a < yTop ? SP.climb * 0.8 : 0, vy1: y1b < yTop ? SP.climb * 0.8 : 0, ph: 'crosswind' });
        tEnd += tB * 1000;
      }
      return { segs, kind: 'depart', depart: true, rwy: r.id, t0: L.t, t1: tEnd, recon: true };
    }
    // the exit ahead: the first exit junction the aircraft can brake to (to <= 6 m/s), then out along its link until clear
    const vR = Math.max(vAl, moving ? 1.5 : 0), dec = T.cls === 'jet' || T.cls === 'turboprop' ? 2.5 : 2.0, dMin = Math.max(5, (vR * vR - 36) / (2 * dec));
    const EX = this.net.exitsFor(r, sgn).filter(e => (e.al - al0) * sgn >= dMin); EX.sort((p, q) => p.tier - q.tier || (p.al - q.al) * sgn);
    for (const e of EX) {
      let best = null; for (const Lk of e.out) { const X = this.net.exitPath(r, e, Lk, T.L); if (!X) continue; let len = 0; for (let q = 1; q < X.length; q++) len += Math.hypot(X[q][0] - X[q - 1][0], X[q][1] - X[q - 1][1]); if (!best || len < best.len) best = { X, len }; }
      if (!best) continue;
      const pts = [A0, ...(Math.abs(e.al - al0) > 1 ? [[e.x, e.z]] : []), ...best.X.slice(1)];
      const G0 = this.profiled(tr, pts, 1e-3, null, null, 'exit', true, { v0: vR, v1: 0, rwyHead: Math.abs(e.al - al0) });
      const G = G0 && this.profiled(tr, pts, Math.max(1e-3, G0.P.tmin), null, null, 'exit', true, { v0: vR, v1: 0, rwyHead: Math.abs(e.al - al0) });   // (round 4: see planAirLandCont)
      if (!G) continue;
      return { segs: [{ kind: 'prof', t0: L.t, t1: L.t + G.P.tmin * 1000, G }], kind: 'exit', rwy: r.id, t0: L.t, t1: L.t + G.P.tmin * 1000, recon: true };
    }
    return null;
  }
  // past the newest GROUND fix (fix round 2): a braking stop straight ahead from the fix's speed - taxi deceleration at taxi
  // speeds, LIM.rollDec on a roll [inf] - that ends before the centre would leave the pavement (sfo3d dead-reckoned 5 s and
  // then stopped with tau 3 s: ~8 s of travel, 45 m at 11 kt, onto the grass; and the signal-loss pose then jumped back)
  groundStop(tr, L, dt, o) {
    const v0 = L.gsm || 0, x0 = L.px, z0 = L.pz;
    if (v0 < 0.3) { const hd = L.hdReal ? L.hd : (L.gsm > 0.5 ? L.dir : L.hd); const R = L._dsRest || (L._dsRest = { x: x0, z: z0, hdg: hd != null ? toDeg(hd) : 0, planned: true });
      Object.assign(o, { x: x0, z: z0, y: this.groundY(x0, z0), vx: 0, vz: 0, vy: 0, gs: 0, ground: true, hd, stop: true, rest: R }); return o; }
    const k = 'ds' + L.t; let C = tr.routeCache.get(k);
    if (!C) {
      const ux = L.vx / v0, uz = L.vz / v0, dec = v0 > TAXI_BODY_MAX ? LIM.rollDec : LIM.taxiDec;
      let sMax = v0 * v0 / (2 * dec);
      if (this.site) for (let sq = 2; sq <= sMax + 2; sq += 2) { if (!this.paved(x0 + ux * sq, z0 + uz * sq)) { sMax = Math.max(0, sq - 4); break; } }
      // (round 10: with its wheels, by the rule that places a report beside the pavement (wheelsOn): it stopped with one of them over the edge of the taxiway, and no way led on from there)
      if (this.site && tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle) for (let sq = 0.25; sq <= sMax + 0.249; sq += 0.25) if (!this.wheelsOn(tr, x0 + ux * Math.min(sq, sMax), z0 + uz * Math.min(sq, sMax))) { sMax = Math.max(0, sq - 0.25); break; }
      const decE = sMax > 0.1 ? v0 * v0 / (2 * sMax) : 1e9;          // the deceleration that stops within sMax
      C = { ux, uz, dec: Math.max(dec, decE), sMax }; this.cacheSet(tr, k, C);
    }
    const tS = v0 / C.dec, tt = Math.min(dt, tS), s = Math.min(C.sMax, v0 * tt - 0.5 * C.dec * tt * tt), v = Math.max(0, v0 - C.dec * tt);
    const x = x0 + C.ux * s, z = z0 + C.uz * s;
    Object.assign(o, { x, z, y: this.groundY(x, z), vx: C.ux * v, vz: C.uz * v, vy: 0, gs: v, ground: true, hd: v < 0.05 ? bearR(C.ux, C.uz) : (L.hdReal ? L.hd : null), stop: v < 0.05 });
    if (v < 0.05) o.rest = C.rest || (C.rest = { x, z, hdg: toDeg(bearR(C.ux, C.uz)), planned: true });
    return o;
  }
  // ---- ground paths across a hole: a taxi-graph route (or a paved chord) with a drivable speed profile (motion.js)
  //   {kind: 'route'|'chord', R, P (profile), t0}  |  {kind: 'hold', x, z, hd}   (cached per segment)
  groundPathFor(tr, a, b, dt) {
    const k = 'g' + a.t; if (tr.routeCache.has(k)) { const G0 = tr.routeCache.get(k); if (!this.staleEnd(tr, G0, a, b)) return G0; tr.routeCache.delete(k); this.counters.routeReplan = (this.counters.routeReplan || 0) + 1; }
    const span = tr.dims ? tr.dims.span : null;
    const onRwy = !!(a.strip || b.strip);
    const A0 = this.startPt(tr, a), B0 = this.arrPt(tr, b), chord = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]);
    // (round 7: from the fixes on its own side of the hole (runDir); a creeping or first fix's own direction is a chord of noise, or the chord across the hole)
    const fwG = tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle, h0 = fwG ? (a.gsm > TSM_V || (!tr.park && a.ph !== 'parked') ? this.runDir(tr, a, -1) : a.hdReal ? a.hd : null) : a.gsm > 0.5 ? a.dir : (a.hdReal ? a.hd : null);
    const h1 = fwG ? (b.gsm > 0.5 ? this.runDir(tr, b, 1) : b.hdReal ? b.hd : null) : b.gsm > 0.5 ? b.dir : (b.hdReal ? b.hd : null);
    let G = null, why = null;
    // (review round 3, M2) a roll on a runway stays on THAT runway until it has slowed to an exit (rollExitRoute)
    const RWa = !tr.vehicle && tr.dims && tr.dims.cls !== 'heli' && a.gsm > TAXI_V ? this.runwayAt(A0[0], A0[1], 5) : null;
    if (RWa) { const X = this.rollExitRoute(tr, a, b, dt, RWa, A0, B0); if (X) { if (X.kind === 'late') return this.cacheSet(tr, k, X), X; this.counters.rollExit = (this.counters.rollExit || 0) + 1; this.cacheSet(tr, k, X); return X; } }
    const block = this.routeBlock(tr);
    let R = this.net.routeXY(A0[0], A0[1], h0, B0[0], B0[1], h1, { span, runway: onRwy, v0: a.gsm, v1: b.gsm, noRunway: !!RWa, block });
    if (!R) R = this.net.routeXY(A0[0], A0[1], h0, B0[0], B0[1], h1, { span: null, runway: true, far: true, v0: a.gsm, v1: b.gsm, block });   // relaxed: no span limit, runway links, 60 m
    const long = R && R.len > ROUTE_RATIO * chord + ROUTE_EXTRA_M;
    if (R && fwG) { const Q = this.roundStanding(tr, R.pts); if (Q !== R.pts) R = { ...R, pts: Q, len: polyOf(Q).len }; }
    if (R && fwG && !onRwy) { const Q = this.cutBack(tr, R.pts, h1); if (Q !== R.pts) R = { ...R, pts: Q, len: polyOf(Q).len }; }
    if (fwG && !onRwy && !(a.gsm > TSM_V)) { const c0 = tr.ctl, still = c0 && c0.ground && Math.abs(c0.v) < 0.5 && Math.hypot(c0.x - A0[0], c0.z - A0[1]) < 6, H = this.directHop(tr, a, b, A0, B0, still ? c0.psi : h0, h1 ?? (b.gsm > 0.5 ? null : this.leaveDir(tr, b)), R && R.pts);
      if (H) { G = this.profiled(tr, H, dt, a, b, 'route'); if (G) this.counters.directHop = (this.counters.directHop || 0) + 1; } }
    // (round 7 iteration 3, Q1) an aircraft that taxies when it falls silent goes on the way it moves: a route that begins with a turn of more than FWD_DEG deg there, or back, is replaced by the way
    // straight across the apron or the next branch ahead, whichever costs less. A single on the parallel taxiway at 13 kt stopped, turned round where it stood and drove 35 m back to a
    // branch painted for the other direction, though its parking place lay ahead of it
    if (!G && fwG && !onRwy && !RWa && a.gsm > FWD_V && h0 != null && R && this.offMotion(R, h0, a.gsm)) { const C = this.crossApron(tr, a, b, A0, B0, h0, h1), F = this.net.routeFwd(A0[0], A0[1], h0, B0[0], B0[1], h1, { span, block }), c = [];
      if (C) c.push([C.cost, C.pts, 'crossApron']); if (F && F.len <= 3 * chord + 150) c.push([F.len + 10, F.pts, 'routeFwd']); c.sort((p, q) => p[0] - q[0]);
      for (const [, P, nm] of c) { for (const o2 of [{}, { taxiV: TAXI_V_FAST }]) if (!G) G = this.profiled(tr, P, dt, a, b, 'route', false, o2); if (G) { this.counters[nm] = (this.counters[nm] || 0) + 1; break; } }
      if (!G) this.counters.fwdNone = (this.counters.fwdNone || 0) + 1; }
    // (iteration 3, Q7) nor is it hurried round the taxi lines (> FAST_RT m/s on average) where the apron lies open: the graph joins the tie-down lanes of the ramp at their far end only, and a
    // low-wing single went 460 m at 25 kt to a place 130 m away, between the tie-downs, and turned back there to face the way it was next heard moving
    if (!G && fwG && !onRwy && !RWa && h0 != null && R && R.len > FAST_RT * dt) { const C = this.crossApron(tr, a, b, A0, B0, h0, h1); if (C && C.cost < R.len) { G = this.profiled(tr, C.pts, dt, a, b, 'route'); if (G) this.counters.crossApron = (this.counters.crossApron || 0) + 1; } }
    if (G) { }
    else if (!R) why = 'routeNone';
    else if (!long) {
      G = this.profiled(tr, R.pts, dt, a, b, 'route');
      if (!G) { G = this.profiled(tr, R.pts, dt, a, b, 'route', false, { taxiV: TAXI_V_FAST }); if (G) this.counters.routeFastTaxi = (this.counters.routeFastTaxi || 0) + 1; }
      if (!G) why = 'routeTooFast';
    } else why = 'routeTooLong';
    // no drivable route: the straight chord only where all of it is paved and clear of buildings (an apron), never across grass
    // (round 7: nor through a standing aircraft where the taxi route round it, however long, can be driven in the time)
    if (!G && this.chordClear(tr, A0, B0)) { const obs = fwG ? this.standing(tr) : [], l = chord || 1, ux = (B0[0] - A0[0]) / l, uz = (B0[1] - A0[1]) / l; let free = true;
      if (obs.length) for (let q = 3; q < chord - 3 && free; q += 2) free = this.offStanding(tr, obs, A0[0] + ux * q, A0[1] + uz * q, ux, uz);
      if (!free && R && R.len <= 3.5 * chord + 150) { G = this.profiled(tr, R.pts, dt, a, b, 'route', false, { taxiV: TAXI_V_FAST }); if (G) this.counters.routeRound = (this.counters.routeRound || 0) + 1; }
      // (else round it on the apron: by one point 10-34 m beside the chord)
      if (!free && !G) for (const off of [10, 16, 22, 28, 34]) for (const sd of [1, -1]) for (const u of [0.5, 0.35, 0.65]) { if (G) break; const V = [A0[0] + (B0[0] - A0[0]) * u - uz * off * sd, A0[1] + (B0[1] - A0[1]) * u + ux * off * sd];
        const legOk = (P, Q) => { const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1, tx = (Q[0] - P[0]) / L, tz = (Q[1] - P[1]) / L; if (!this.chordClear(tr, P, Q)) return false; for (let q = 3; q < L; q += 2) if (Math.hypot(P[0] + tx * q - B0[0], P[1] + tz * q - B0[1]) > 3 && !this.offStanding(tr, obs, P[0] + tx * q, P[1] + tz * q, tx, tz)) return false; return true; };
        if (legOk(A0, V) && legOk(V, B0)) { G = this.profiled(tr, [A0, V, B0], dt, a, b, 'chord', true); if (G) this.counters.chordRound = (this.counters.chordRound || 0) + 1; } }
      if (!G) G = this.profiled(tr, [A0, B0], dt, a, b, 'chord', true); }
    // a route that is too long or too fast for the hole is still driven (faster than the taxi limits) rather than a chord across
    // grass or a jump: the taxi graph may miss the connector the aircraft used [inf]
    // (review round 3, M2: never above TAXI_BODY_MAX - the forced profile is driven at most 25 kt; not for a roll on a runway)
    let fScale = null;
    if (!G && !RWa && R && R.len <= 3.5 * chord + 150) { let Gf = this.profiled(tr, R.pts, dt, a, b, 'route', true, { taxiV: TAXI_V });
      // (round 7: its wide arcs may cost the second that is missing - then with the route's plain corners: a light single waited 49 s and was re-placed 128 m further on)
      if (Gf.P.scale > TAXI_BODY_MAX / TAXI_V) { const Gp = this.profiled(tr, R.pts, dt, a, b, 'route', true, { taxiV: TAXI_V, plain: true }); if (Gp && Gp.P.scale < Gf.P.scale) Gf = Gp; }
      fScale = Gf.P.scale; if (Gf.P.scale <= TAXI_BODY_MAX / TAXI_V) { G = Gf; G.forced = true; this.counters.routeForced = (this.counters.routeForced || 0) + 1; } }
    // (review round 3) still nothing: the aircraft is drawn LATE - it drives the route at taxi speed and joins its track at a
    // later ground fix it can reach in time (tr.xplan), instead of a hold and a re-placement
    if (!G && !tr.vehicle && tr.dims && tr.dims.cls !== 'heli') { const X = this.lateGround(tr, a, b, A0, h0, span); if (X) { this.cacheSet(tr, k, X); return X; } }
    // nothing drivable: hold at the first fix and be re-placed at the second (a fade, counted as a re-placement)
    if (this.debugPlan && !G) console.log('groundPathFor', JSON.stringify({ why, t: a.t, chord: +chord.toFixed(0), dt, R: R ? +R.len.toFixed(0) : null, v0: +a.gsm.toFixed(1), v1: +b.gsm.toFixed(1), onRwy, fScale }));
    if (!G) { G = { kind: 'hold', x: A0[0], z: A0[1], hd: a.hdReal ? a.hd : (a.gsm > 0.5 ? a.dir : null) }; this.counters.routeHold = (this.counters.routeHold || 0) + 1; }
    if (why) this.counters[why] = (this.counters[why] || 0) + 1;
    if (G.kind === 'route') this.counters.routes++; else this.counters.routeFallback++;
    this.cacheSet(tr, k, G); return G;
  }
  // (round 7 iteration 3, Q2) a path planned when its far report was the newest one ends in the direction that was known then. More reports show which way the aircraft moves on there, and may
  // move that report's place (groundFit): as long as the display has not reached the path's start it is planned again when its end lies > 0.7 m off or points > 25 deg off that way (checked
  // once per new report). A single lining up on 28R arrived across the runway, stopped on the centreline and pivoted 65 deg [inf]
  staleEnd(tr, G, a, b) {
    if (!G || !G.R || !tr.dims || tr.dims.cls === 'heli' || tr.vehicle || this._stepT == null || this._stepT >= a.t) return false; const tL = tr.fx[tr.fx.length - 1].t; if (G._tL === tL || tL <= b.t || tL - b.t > 60000) return false; G._tL = tL;
    const E = G.R.pts[G.R.pts.length - 1], B = this.arrPt(tr, b); if (Math.hypot(E[0] - B[0], E[1] - B[1]) > 0.7 && !(b.gsm > TAXI_V)) return true; if (!(b.gsm > 0.5) || b.gsm > TAXI_V || b.hdReal || !(G.R.len > 5)) return false;   // (its true heading was known at once)
    const h = this.runDir(tr, b, 1), p = polyAt(G.R, G.R.len - 3), k = h != null ? Math.round(h / (5 * D2R)) : null; if (k == null || G._hE === k) return false; G._hE = k; return Math.abs(wrapPi(bearR(E[0] - p.x, E[1] - p.z) - h)) > 25 * D2R;
  }
  // (Q1) does route R leave an aircraft moving along h0 at v no room: a direction (over 6 m) of more than FWD_DEG deg off its motion before it can have braked (1.5 m/s2) to a turning speed
  offMotion(R, h0, v) { let q0 = R.pts; while (q0.length > 2 && Math.hypot(q0[1][0] - q0[0][0], q0[1][1] - q0[0][1]) < 10 && Math.abs(wrapPi(bearR(q0[2][0] - q0[1][0], q0[2][1] - q0[1][1]) - bearR(q0[1][0] - q0[0][0], q0[1][1] - q0[0][1]))) > 30 * D2R) q0 = [q0[0], ...q0.slice(2)];   // (its lateral connector, as in profiled())
    const P = polyOf(q0), d0 = Math.max(4, (v * v - 6.25) / 3); let far = 0; for (let s = 0; s <= Math.min(P.len - 3, 40); s += 1) { const p = polyAt(P, s), q = polyAt(P, Math.min(P.len, s + 6)), al = (p.x - P.pts[0][0]) * Math.sin(h0) - (p.z - P.pts[0][1]) * Math.cos(h0); far = Math.max(far, al);
    if (s <= d0 && Math.abs(wrapPi(bearR(q.x - p.x, q.z - p.z) - h0)) > FWD_DEG * D2R) return true; if (al < far - 4) return true; } return false; }
  // (round 10) a way along the taxi lines that drives past its end and comes back to it (more than BACK_M m beyond it, no more than 40 m beside it, over its last 160 m) although the apron lies open: it leaves the lines
  // sooner, by a straight leg to its end, or two with a bend of up to 10 m between them, that asks for no turn of more than 60 deg at either end, saves 20 m or more and holds to pathOk; the shortest of them. None:
  // the way as it was. The taxi lines join the places of the ramp on one side only, and a high-wing single went round a parked one to a place that lay straight ahead of it [inf: every value]
  cutBack(tr, pts, h1) {
    const P = polyOf(pts), B = pts[pts.length - 1]; if (!(P.len > 50)) return pts; const N = [], s0 = Math.max(0, P.len - 160); for (let s = s0; s < P.len; s += 4) { const p = polyAt(P, s), q = polyAt(P, Math.min(P.len, s + 2)), l = Math.hypot(q.x - p.x, q.z - p.z) || 1; N.push([s, p.x, p.z, (q.x - p.x) / l, (q.z - p.z) / l]); }
    const back = N.some(([, x, z, ux, uz], i) => { const al = (B[0] - x) * ux + (B[1] - z) * uz; return al > 0 && Math.abs((B[0] - x) * uz - (B[1] - z) * ux) < 40 && N.some((q, k) => k > i && (q[1] - x) * ux + (q[2] - z) * uz > al + BACK_M); }); if (!back) return pts;
    const C = []; N.forEach(([s, x, z, ux, uz], i) => { if (i % 2) return; const dx = B[0] - x, dz = B[1] - z, l = Math.hypot(dx, dz); if (l < 12 || s + l > P.len - 20) return;
      for (const off of [0, 5, -5, 10, -10]) { if (off && l < 40) continue; const V = off ? [x + dx / 2 - dz / l * off, z + dz / 2 + dx / l * off] : B, l1 = Math.hypot(V[0] - x, V[1] - z), l2 = off ? Math.hypot(B[0] - V[0], B[1] - V[1]) : 0, e = off ? [B[0] - V[0], B[1] - V[1]] : [dx, dz];
        if (s + l1 + l2 > P.len - 20 || ((V[0] - x) * ux + (V[1] - z) * uz) / l1 < 0.5 || (h1 != null && Math.abs(wrapPi(bearR(e[0], e[1]) - h1)) > Math.PI / 3)) continue; C.push([s + l1 + l2, s, x, z, off ? [V, B] : [B]]); } });
    C.sort((p, q) => p[0] - q[0]); for (const [, s, x, z, E] of C) { if (!this.pathOk(tr, [[x, z], ...E], B)) continue; const out = []; let c = 0;
      for (let k = 0; k < pts.length; k++) { if (k) c += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (c < s - 0.5) out.push(pts[k]); else break; } if (!out.length && s > 0.5) out.push(pts[0]); out.push([x, z], ...E); this.counters.cutBack = (this.counters.cutBack || 0) + 1; return out; }
    return pts;
  }
  // (Q1) straight across the apron: on along h0 until it has braked, then one turn-straight-turn path to B0, clear of buildings, standing aircraft, runways and unpaved ground -> { pts (drv), cost } | null
  crossApron(tr, a, b, A0, B0, h0, h1) {
    const T = tr.dims, r = turnR(T), ch = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]); if (ch < 8 || ch > FWD_CH || this.onRunway(B0[0], B0[1], 3)) return null; const u = hvR(h0), dB = Math.max(0, (a.gsm * a.gsm - 6.25) / 3), C = [];
    for (const d of [dB, dB + 8, dB + 16, dB + 28]) for (const rr of [3 * r, 2 * r, 1.5 * r, r]) for (const g of h1 != null ? [h1] : Array.from({ length: 12 }, (_, k) => k * Math.PI / 6)) { const A = [A0[0] + u[0] * d, A0[1] + u[1] * d], K = dubinsCSC(A, u, B0, hvR(g), rr, 0, true);
      if (K && K.A0 + K.A1 < 200 * D2R) C.push({ d, rr, g, A, cost: d + K.plen + 1.5 * r * (K.A0 + K.A1) + (rr === r ? 2.5 * r : 0) }); }
    C.sort((p, q) => p.cost - q.cost); for (const c of C) { if (c.cost > 3 * ch + 60) break; const P = [[A0[0], A0[1]], ...(c.d > 0.1 ? [[c.A[0], c.A[1]]] : []), ...dubinsCSC(c.A, u, B0, hvR(c.g), c.rr).pts.slice(1)]; if (this.pathOk(tr, P, B0)) { P.drv = true; return { pts: P, cost: c.cost }; } }
    return null;
  }
  // every point of polyline P drivable: the wheels on drawn pavement, the wings clear of buildings, off the runways and clear of the aircraft standing there (its first and last 3 m: the centre only), and not
  // through a tie-down row: half its span + TD_CLEAR m from every tie-down place, occupied or not, that is not beside its start or end [inf]
  pathOk(tr, P, B0) {
    const T = tr.dims, hw = T.track / 2 + 0.3, hs = T.span / 2 + 0.5, wb = T.gearKind === 'tail' || T.gearKind === 'skid' ? 0 : Math.max(0, (T.xMain || 0) - (T.xNose || 0)), obs = this.standing(tr), bld = (x, z) => this.site && this.site.building(x, z), pv = (x, z) => this.paved(x, z), rT = T.span / 2 + TD_CLEAR; let s = 0;
    const td = ((this.parking && this.parking.spots) || []).filter(q => q.kind === 'tiedown' && Math.hypot(q.x - B0[0], q.z - B0[1]) > rT + 3 && Math.hypot(q.x - P[0][0], q.z - P[0][1]) > rT + 3);
    for (let k = 1; k < P.length; k++) { const l = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (l < 1e-6) continue; const tx = (P[k][0] - P[k - 1][0]) / l, tz = (P[k][1] - P[k - 1][1]) / l, n = Math.max(1, Math.ceil(l));
      for (let i = 1; i <= n; i++) { const x = P[k - 1][0] + tx * l * i / n, z = P[k - 1][1] + tz * l * i / n; s += l / n; const near = s < 3 || Math.hypot(x - B0[0], z - B0[1]) < 3; if (!pv(x, z) || bld(x, z) || this.onRunway(x, z, 0) || td.some(q => Math.abs(q.x - x) < rT && Math.abs(q.z - z) < rT && Math.hypot(q.x - x, q.z - z) < rT)) return false;
        if (!near && !(pv(x - tz * hw, z + tx * hw) && pv(x + tz * hw, z - tx * hw) && (wb < 0.5 || pv(x + tx * wb, z + tz * wb)) && !bld(x - tz * hs, z + tx * hs) && !bld(x + tz * hs, z - tx * hs) && !this.drawnGrass(x, z) && this.offStanding(tr, obs, x, z, tx, tz))) return false; } }
    return true;
  }
  // a fixed-wing fix rolling on runway RW (review round 3, M2): the roll continues on the centreline - never faster than at a -
  // and turns off at an exit ahead it can brake to (<= 3 m/s2 to 7 m/s), then taxis to b on taxiways (no running along any
  // runway: noRunway); b still on this runway ahead: the roll runs along the axis to it. The exit whose drive fits the hole
  // best wins; none fits: a late join (lateGround) -> a profiled path | null
  rollExitRoute(tr, a, b, dt, RW, A0, B0) {
    const r = RW.r, T = tr.dims, hR = bearR(r.dir[0], r.dir[1]), sgn = Math.cos(a.dir - hR) >= 0 ? 1 : -1, al0 = clamp(RW.al, 0, r.length);
    const v0 = a.gsm * Math.abs(Math.cos(a.dir - hR)), Ax = this.axisPt(r, al0);
    const RWb = this.runwayAt(B0[0], B0[1], 5), h1 = b.gsm > 0.5 ? b.dir : (b.hdReal ? b.hd : null);
    if (RWb && RWb.r === r && (RWb.al - al0) * sgn > 0) {     // still on this runway, ahead: along the axis
      const Bx = this.axisPt(r, clamp(RWb.al, 0, r.length)), pts = [Ax, Bx]; if (Math.hypot(B0[0] - Bx[0], B0[1] - Bx[1]) > 3) pts.push(B0);
      const G = this.profiled(tr, pts, dt, a, b, 'route', false, { rwyHead: 1e9, v0 }); if (G) return G;
    }
    const dMin = Math.max(5, (v0 * v0 - 49) / (2 * 3.0)), C = [], E = [], blk = this.routeBlock(tr);
    for (const e of this.net.exitsFor(r, sgn)) {
      const d = (e.al - al0) * sgn; if (d < dMin) continue;
      const R = this.net.routeFrom(e.n, B0[0], B0[1], h1, { span: T.span, noRunway: true, block: blk, first: e.first, firstN: e.n }); if (!R) continue;
      E.push({ e, d, R, raw: d + R.len + (e.tier ? 60 : 0) });
    }
    // (round 7: the shortest first, and none whose route is longer than the shortest one that fits, however much its corners are cut - all of them took up to 0.4 s in one frame) [inf: 0.85, 20 m]
    E.sort((p, q) => p.raw - q.raw); let bestL = 1e9;
    for (const { e, d, R, raw } of E) { if (0.85 * raw - 20 > bestL) break;
      const pts = [Ax, [e.x, e.z], ...R.pts.slice(1)];
      const G = this.profiled(tr, pts, dt, a, b, 'route', true, { rwyHead: d, v0 }); if (!G) continue;
      const len = G.R.len + (e.tier ? 60 : 0); C.push({ G, d, tmin: G.P.tmin, len }); if (G.P.tmin <= dt * 1.05) bestL = Math.min(bestL, len);
    }
    if (!C.length) return null;
    const ok = C.filter(c => c.tmin <= dt * 1.05); if (ok.length) { ok.sort((p, q) => p.len - q.len); return ok[0].G; }
    return this.lateGround(tr, a, b, A0, a.dir, T.span, C.sort((p, q) => p.tmin - q.tmin)[0].G.R.pts);
  }
  // late join on the ground: the route from a (or the given polyline start) to a LATER known ground fix c whose drive at taxi
  // speed fits [a.t, c.t]; drawn as tr.xplan (inferred) -> { kind: 'late' } | null
  lateGround(tr, a, b, A0, h0, span, head = null) {
    const i = tr.fx.indexOf(b); if (i < 0) return null;
    for (let j = i + 1; j < tr.fx.length && j < i + 40; j++) {
      const c = tr.fx[j]; if (!c.ground) return null; const D = (c.t - a.t) / 1000; if (D > 240) return null;
      const C0 = this.endPt(tr, c), hc = c.gsm > 0.5 ? c.dir : (c.hdReal ? c.hd : null);
      let pts = null;
      if (head) { const e = head[head.length - 1], R = this.net.routeXY(e[0], e[1], null, C0[0], C0[1], hc, { span, noRunway: true }); if (R) pts = head.concat(R.pts.slice(1)); }
      else { const R = this.net.routeXY(A0[0], A0[1], h0, C0[0], C0[1], hc, { span, runway: true, v0: a.gsm, v1: c.gsm }); if (R) pts = R.pts; }
      if (!pts) continue;
      const RW0 = this.runwayAt(A0[0], A0[1], 5), G = this.profiled(tr, pts, D, a, c, 'route', false, RW0 && a.gsm > TAXI_V ? { rwyHead: head ? Math.hypot(head[1][0] - head[0][0], head[1][1] - head[0][1]) : undefined } : {});
      if (!G) continue;
      tr.xplan = { segs: [{ kind: 'prof', t0: a.t, t1: c.t, G }], kind: 'ground', t0: a.t, t1: c.t, recon: true, late: true };
      this.counters.groundLate = (this.counters.groundLate || 0) + 1;
      return { kind: 'late' };
    }
    return null;
  }
  // the aircraft standing on the ground that a taxi route of tr must not drive through (review round 3, m4: routes went through
  // parked aircraft): parked, resting or silent ones. -> a routing-link penalty (Dijkstra opt.block) of 2,000 m for a link along
  // which tr's planform would come within 0.3 m of one of them - avoided when any other way exists [inf]
  standing(tr) {
    const obs = []; if (!tr.dims || tr.vehicle) return obs; for (const q of this.tracks.values()) {
      if (q === tr || !q.dims || q.vehicle || !q.disp.valid || !q.disp.ground || q.hidden || q.staleAir || (q.park && q.park.inside) || !(q.disp.alpha > 0.01)) continue;
      if (!(q.stale || q.restPose || (q.disp.gs || 0) < 0.3)) continue;
      obs.push(bodyOf(q.dims, q.disp.x, q.disp.z, q.disp.hdg));
    }
    return obs;
  }
  // (round 7, N3: the same test for a path of its own - a chord across an apron, the arcs of drivePath) does tr's planform at (x, z), moving along (tx, tz), keep 0.3 m off them?
  offStanding(tr, obs, x, z, tx, tz) { const T = tr.dims, R0 = Math.max(T.L, T.span) / 2; let B = null;
    for (const O of obs) { if (Math.hypot(x - O.x, z - O.z) > R0 + Math.max(O.T.L, O.T.span) / 2 + 1) continue; if (overlaps(B || (B = bodyOf(T, x, z, toDeg(bearR(tx, tz)))), O, 0.3)) return false; } return true; }
  // (round 9, T-173) routeBlock() keeps a route off the taxi lines on which an aircraft stands; the free pieces between a stand and the lines were never tested, and the parked
  // aircraft in the way faded from the ramp (staleAhead). A route that touches one gets the shortest way round it: two points 6-32 m beside it, every leg on pavement, clear of
  // buildings and of all that stand there. No such way: the route as it was [inf: distances]
  roundStanding(tr, pts, depth = 0) {
    const obs = this.standing(tr); if (!obs.length || !pts || pts.length < 2 || depth > 2) return pts;
    const P = polyOf(pts), at = (s) => { const q = polyAt(P, clamp(s, 0, P.len)); return [q.x, q.z]; }; let s0 = null, s1 = null;
    for (let s = 3; s < P.len - 3; s += 1.5) { const p = at(s), q = at(s + 0.5), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; if (this.offStanding(tr, obs, p[0], p[1], (q[0] - p[0]) / l, (q[1] - p[1]) / l)) { if (s0 != null && s - s1 > 12) break; continue; } if (s0 == null) s0 = s; s1 = s; }
    if (s0 == null) return pts;
    const leg = (A, B) => { const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 0.5) return true; const tx = (B[0] - A[0]) / L, tz = (B[1] - A[1]) / L; if (!this.chordClear(tr, A, B)) return false; for (let q = 0; q <= L; q += 1.5) if (!this.offStanding(tr, obs, A[0] + tx * q, A[1] + tz * q, tx, tz)) return false; return true; };
    // (its corners are rounded later, inside or outside of the legs: pavement 7 m round each of them, 2 m beside the wheels on the legs)
    const hw2 = tr.dims.track / 2 + 2, room = (V) => { for (let k = 0; k < 8; k++) if (!this.paved(V[0] + 7 * Math.cos(k * Math.PI / 4), V[1] + 7 * Math.sin(k * Math.PI / 4))) return false; return true; };
    const wide = (A, B) => { const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, tx = (B[0] - A[0]) / L, tz = (B[1] - A[1]) / L; for (let q = 0; q <= L; q += 3) for (const h of [-hw2, hw2]) if (!this.paved(A[0] + tx * q - tz * h, A[1] + tz * q + tx * h)) return false; return true; };
    let best = null; for (const m of [8, 14, 22, 32]) { const a0 = Math.max(0, s0 - m), a1 = Math.min(P.len, s1 + m), A = at(a0), B = at(a1), L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 4) continue; const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, k = Math.min(0.8 * m, 0.4 * L);
      for (const off of [6, 9, 12, 16, 20, 26, 32]) for (const sd of [1, -1]) { const V = [A[0] + ux * k - uz * off * sd, A[1] + uz * k + ux * off * sd], W = [B[0] - ux * k - uz * off * sd, B[1] - uz * k + ux * off * sd], c = Math.hypot(V[0] - A[0], V[1] - A[1]) + Math.hypot(W[0] - V[0], W[1] - V[1]) + Math.hypot(B[0] - W[0], B[1] - W[1]) - (a1 - a0);
        if ((!best || c < best.c) && room(V) && room(W) && wide(A, V) && wide(V, W) && wide(W, B) && leg(A, V) && leg(V, W) && leg(W, B)) best = { c, a0, a1, A, V, W, B }; } }
    if (!best) { this.counters.roundNone = (this.counters.roundNone || 0) + 1; return pts; }
    this.counters.roundStanding = (this.counters.roundStanding || 0) + 1; const out = []; let s = 0;
    for (let k = 0; k < pts.length; k++) { if (k) s += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (s < best.a0 - 0.5) out.push(pts[k]); }
    if (best.a0 <= 0.5) out.push(pts[0]); else out.push(best.A); out.push(best.V, best.W); s = 0; let first = true;
    for (let k = 0; k < pts.length; k++) { if (k) s += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (s > best.a1 + 0.5) { if (first) out.push(best.B); first = false; out.push(pts[k]); } }
    if (first) out.push(pts[pts.length - 1]);
    return this.roundStanding(tr, out, depth + 1);
  }
  routeBlock(tr) {
    if (!tr.dims || tr.vehicle) return null;
    const obs = this.standing(tr);
    if (!obs.length) return null;
    const T = tr.dims, R0 = Math.max(T.L, T.span) / 2, cache = new Map();
    return (L) => {
      let v = cache.get(L.i); if (v != null) return v; v = 0;
      for (let k = 1; k < L.pts.length && !v; k++) { const a = L.pts[k - 1], b = L.pts[k], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / 2)), h = toDeg(bearR(b[0] - a[0], b[1] - a[1]));
        for (let q = 0; q <= n && !v; q++) { const x = a[0] + (b[0] - a[0]) * q / n, z = a[1] + (b[1] - a[1]) * q / n;
          for (const O of obs) { if (Math.hypot(x - O.x, z - O.z) > R0 + Math.max(O.T.L, O.T.span) / 2 + 1) continue; if (overlaps(bodyOf(T, x, z, h), O, 0.3)) { v = 2000; break; } } } }
      cache.set(L.i, v); return v;
    };
  }
  chordClear(tr, A, B) {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(2, Math.ceil(L / 2)), hw = tr.dims ? tr.dims.track / 2 + 0.3 : 1.5;
    const ux = (B[0] - A[0]) / (L || 1), uz = (B[1] - A[1]) / (L || 1), rx = -uz, rz = ux;
    for (let i = 0; i <= n; i++) { const x = A[0] + (B[0] - A[0]) * i / n, z = A[1] + (B[1] - A[1]) * i / n;
      for (const s of [-hw, 0, hw]) { const px = x + rx * s, pz = z + rz * s; if (!this.paved(px, pz) || (this.site && this.site.building(px, pz))) return false; } }
    return true;
  }
  // (round 4 iteration 3, F8) see profiled(): -> pts with grass-crossing end connectors replaced (counters.paveConn)
  pavedEnds(tr, pts) {
    const clr = (A, B, skipA, skipB) => { const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L <= skipA + skipB + 0.5) return true; const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L;
      return this.chordClear(tr, [A[0] + ux * skipA, A[1] + uz * skipA], [B[0] - ux * skipB, B[1] - uz * skipB]); };
    const m0 = pts.length;
    if (!clr(pts[0], pts[1], 4, 0)) { let d = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      for (let k = 2; k < pts.length - 1 && d <= 150; k++) { d += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (clr(pts[0], pts[k], 4, 0)) { pts = [pts[0], ...pts.slice(k)]; this.counters.paveConn = (this.counters.paveConn || 0) + 1; break; } } }
    const m = pts.length;
    if (m >= 3 && !clr(pts[m - 2], pts[m - 1], 0, 4)) { let d = Math.hypot(pts[m - 1][0] - pts[m - 2][0], pts[m - 1][1] - pts[m - 2][1]);
      for (let k = m - 3; k > 0 && d <= 150; k--) { d += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]); if (clr(pts[k], pts[m - 1], 0, 4)) { pts = [...pts.slice(0, k + 1), pts[m - 1]]; this.counters.paveConn = (this.counters.paveConn || 0) + 1; break; } } }
    return pts.length === m0 ? pts : pts;
  }
  // a polyline driven between two ground fixes (or plan points) in D seconds: corners filleted on pavement, speed profile with
  // the end speeds; null when it cannot be driven in D (unless force)
  profiled(tr, pts, D, a, b, kind, force = false, o2 = {}) {
    // an arc point is acceptable when both main wheels (track / 2 + 0.3 m either side of the path) are on pavement and nothing
    // of the centre is in a building
    const hw = tr.dims ? tr.dims.track / 2 + 0.3 : 1.5, hs = tr.dims ? tr.dims.span / 2 + 0.5 : 6;
    const bld = (x, z) => this.site && this.site.building(x, z);
    // (light: drivePath's test beside the path's ends)
    const ok = (x, z, tx = 0, tz = 0, light = false) => light ? this.paved(x, z) && !bld(x, z) : this.paved(x, z) && this.paved(x - tz * hw, z + tx * hw) && this.paved(x + tz * hw, z - tx * hw) && !bld(x, z) && !bld(x - tz * hs, z + tx * hs) && !bld(x + tz * hs, z - tx * hs);   // wheels on pavement, wingtips clear of buildings
    // the short lateral connectors of a projected route (fix -> centreline, a few m at 90 deg) are merged: the aircraft joins
    // the line at an angle instead of stopping for two right-angle turns
    const drv = !!pts.drv; pts = pts.slice();
    const turn = (p, q, r) => Math.abs(wrapPi(bearR(r[0] - q[0], r[1] - q[1]) - bearR(q[0] - p[0], q[1] - p[1])));
    const dd = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    // a fast fix on a runway strip (a roll) stands for its point on the centreline: the roll is drawn on the axis, not as a
    // kink to a GNSS position 12 m beside it (the next segment continues from the fix; the body absorbs the offset)
    const snap = (p, f) => { if (!f || !(f.gsm > TAXI_V) || !(f.strip || f.rwy)) return p; const B = this.rwyFor(p[0], p[1], null, 30); return B ? this.axisPt(B.r, clamp(B.al, 0, B.r.length)) : p; };
    if (!drv) {
    pts[0] = snap(pts[0], a); pts[pts.length - 1] = snap(pts[pts.length - 1], b);
    pts = this.straightCrossings(pts);
    // (a fix moving faster than 5 m/s merges over up to 25 m: a roll fix 12 m off the centreline is not reached by a right angle)
    const L0 = a && a.gsm > 5 ? 25 : 10, L1 = b && b.gsm > 5 ? 25 : 10;
    while (pts.length > 2 && ((dd(pts[1], pts[0]) < L0 && turn(pts[0], pts[1], pts[2]) > 30 * D2R) || (dd(pts[1], pts[0]) < 25 && turn(pts[0], pts[1], pts[2]) > 120 * D2R))) pts.splice(1, 1);
    while (pts.length > 2) { const m = pts.length; const l = dd(pts[m - 1], pts[m - 2]), tn = turn(pts[m - 3], pts[m - 2], pts[m - 1]); if ((l < L1 && tn > 30 * D2R) || (l < 25 && tn > 120 * D2R)) pts.splice(m - 2, 1); else break; }
    // (round 4 iteration 3, F8) a connector between a fix and its route (the first / last leg) that crosses grass is replaced by the
    // shortest PAVED straight to a route point up to 150 m along (chordClear from 4 m past the fix, whose GNSS position may itself be
    // just off the pavement): case W1's planned taxi out of a run-up area crossed grass at 6-9 kt
    if (!(a && a.gsm > TAXI_V) && pts.length >= 3) pts = this.pavedEnds(tr, pts);
    }
    let hEnd = null, even = false, R = polyOf(drv ? pts : filletPath(pts, FILLET_M, ok)); if (drv) R.pts.drv = true;
    // (round 7, N1 / N3) the path a nose wheel can follow (motion.js drivePath): the sharp corners and spurs of the route, and a start / end off the direction the
    // aircraft moves in there, become turn-straight-turn arcs. A start from rest at a parking place more than 45 deg off keeps its one slow pivot (dwell0 below: pushed or
    // pulled round by its nose wheel); an end at rest takes the path's own direction, unless the true heading there is reported
    else if (!o2.plain && tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle) {
      const v0J = o2.v0 ?? (a ? a.gsm : 0), c0 = tr.ctl, still = c0 && c0.ground && Math.abs(c0.v) < 0.5 && Math.hypot(c0.x - R.pts[0][0], c0.z - R.pts[0][1]) < 6;
      let h0 = o2.h0 !== undefined ? o2.h0 : a && a.gsm > TSM_V ? (a.gsm > TAXI_V ? null : this.runDir(tr, a, -1)) : a ? (still ? c0.psi : this.runDir(tr, a, -1)) : null;
      // (round 7 iteration 2: a report between two recorder holes says nothing about its direction: the body's own, where it is taxiing up to the path's start)
      // (round 8, item 4: that way whenever it is known, however far off the body still is - a path asked for a few seconds sooner was planned without it and began with a turn on the spot)
      if (h0 == null && a && o2.h0 === undefined && !(a.gsm > TAXI_V)) { if (this._stepT != null && a.t - this._stepT > 700) h0 = this.arrDir(tr, a); if (h0 == null && c0 && c0.ground && Math.abs(c0.v) > 0.5 && Math.hypot(c0.x - R.pts[0][0], c0.z - R.pts[0][1]) < 15) h0 = c0.psi; }   // (iteration 3: not the heading it still has seconds before it gets there, where its way there is known)
      let pk = !!(tr.park || (a && a.ph === 'parked')); if (!pk && a && !(a.gsm > 0.5)) for (const q of tr.rests.values()) if ((q.spot || q.isPark) && Math.hypot(q.x - a.px, q.z - a.pz) < REST_LOCK_M + 1) pk = true;   // (at a parking place)
      if (h0 != null && a && !(a.gsm > 0.5) && pk) { const q = polyAt(R, Math.min(4, R.len)); if (Math.abs(wrapPi(bearR(q.x - R.pts[0][0], q.z - R.pts[0][1]) - h0)) > 45 * D2R) h0 = null; }
      const h1 = o2.h1 !== undefined ? o2.h1 : b && b.gsm > 0.5 ? (b.gsm > TAXI_V ? null : this.runDir(tr, b, 1)) : b && b.hdReal ? b.hd : b && b.ground ? this.leaveDir(tr, b) : null;
      // (its arcs and its S-curves keep the nose wheel, one wheelbase ahead, on the pavement too, and clear of the aircraft standing there)
      const wb = tr.dims.gearKind === 'tail' || tr.dims.gearKind === 'skid' ? 0 : Math.max(0, (tr.dims.xMain || 0) - (tr.dims.xNose || 0)); let obs = null;
      const ok3 = (x, z, tx, tz, light) => ok(x, z, tx, tz, light) && (light || ((wb < 0.5 || this.paved(x + tx * wb, z + tz * wb)) && this.offStanding(tr, obs || (obs = this.standing(tr)), x, z, tx, tz)));
      // (round 7 iteration 2, Q1: an aircraft that stops there and is heard taxiing on arrives facing its way on - it turned round on the spot when its next route began)
      // (round 10: and comes out of its last turn as fast as the report there says, so the turn is as wide as that speed asks for at TAXI_LAT_G, where there is room: an aircraft heard at 6 kt had
      // turned round at 2 kt on a radius of 4 m just before)
      hEnd = h1; const rEnd = b && b.gsm > 0.5 && !(b.gsm > TAXI_V) ? Math.min(1.5 * turnR(tr.dims), b.gsm * b.gsm / TAXI_LAT_G) : 0;
      const V = drivePath(R, { r: turnR(tr.dims), rT: rTight(tr.dims), ok: ok3, h0, h1, keepEnd: o2.lineup ? 8 : 0, rEnd });
      if (V && V.n) { R = V.R; R.pts.drv = true; this.counters.drivePath = (this.counters.drivePath || 0) + V.n; }
      // (round 9, T-180) and a turn in which the nose wheel leaves the pavement, whatever its radius, is taken wider or sooner where there is room for it: the main wheels cut the corner and the nose stays
      // on the line. NOSE_EDGE m of pavement are kept round the wheel: the body's heading is the mean of its way, so its nose swings out a little beyond the path's [inf]
      if (wb >= 0.5) { const nose = (x, z, tx, tz) => { const nx = x + tx * wb, nz = z + tz * wb; return this.paved(nx, nz) && this.paved(nx - tz * NOSE_EDGE, nz + tx * NOSE_EDGE) && this.paved(nx + tz * NOSE_EDGE, nz - tx * NOSE_EDGE) && this.paved(nx + tx * NOSE_EDGE, nz + tz * NOSE_EDGE); };
        // (first for the heading a body close behind its target has - the mean of its last metres, ctlGround h1 -, else for the way's own)
        for (const lag of [clamp(0.25 * tr.dims.L, 1.5, 6), 0]) { const e = polyAt(R, R.len), W = drivePath(R, { r: turnR(tr.dims), ok: (x, z, tx, tz, light) => ok3(x, z, tx, tz, light) && (light || nose(x, z, tx, tz)), h1: h1 ?? bearR(e.ux, e.uz), keepEnd: o2.lineup ? 8 : 0, only: nose, lag });
          if (W && W.n) { R = W.R; R.pts.drv = true; this.counters.noseWide = (this.counters.noseWide || 0) + W.n; } if (!W || !W.left) break; if (!lag) this.counters.noseLeft = (this.counters.noseLeft || 0) + W.left; } }
      // (and an S out of its parking place or into it as one turn: shortcutS; a path that starts on a runway roll, or ends in a line-up, keeps that end; never over a runway, nor over
      // ground the scene draws unpaved - the imagery shows asphalt in some gaps between the mapped apron and taxiway, the drawn world does not - unless the route itself crosses it there)
      const gr = (x, z) => !!this.site && this.site.surface(x, z) === 'grass', grR = (e) => { for (let q = 4; q < Math.min(90, R.len); q += 2) { const p = polyAt(R, e ? R.len - q : q); if (gr(p.x, p.z)) return true; } return false; };
      const okS = (e) => { const g0 = grR(e); return (x, z, tx, tz, light) => ok3(x, z, tx, tz, light) && !this.onRunway(x, z, 0) && (g0 || !gr(x, z)); };
      // (iteration 3, Q2: the way out of a run-up pad to a line-up too, up to 40 m before its end - a single turned 170 deg right and then 130 deg left on the pad for the graph's way round)
      if (h0 != null && !(o2.rwyHead > 0) && (!o2.lineup || R.len > 60)) { const Q = shortcutS(R, { r: turnR(tr.dims), rT: rTight(tr.dims), ok: okS(false), h0, reach: o2.lineup ? Math.min(90, R.len - 40) : 90 }); if (Q) { R = Q; R.pts.drv = true; this.counters.shortcutS = (this.counters.shortcutS || 0) + 1; } }
      if (h1 != null && !o2.lineup && !(o2.rwyHead > R.len - 60)) { const Q = shortcutS(R, { r: turnR(tr.dims), rT: rTight(tr.dims), ok: okS(true), h0: h1, end: true, reach: 110, rEnd }); if (Q) { R = Q; R.pts.drv = true; this.counters.shortcutSEnd = (this.counters.shortcutSEnd || 0) + 1; } }
      // (and its small jogs in one shallow S - not on a line-up, nor on the runway part of a roll-out)
      if (!o2.lineup && !(v0J > TAXI_V && o2.rwyHead == null)) { const J = straightenJogs(R, { ok: ok3, s0: o2.rwyHead > 0 ? Math.min(o2.rwyHead, R.len) : 0 }); if (J) { R = J; R.pts.drv = true; this.counters.jogs = (this.counters.jogs || 0) + 1; } }
      // (round 7 iteration 2, Q7) and an aircraft taxiing IN after its landing turns evenly (smoothPath): the turn off 28L and the corner into the hangar row of video P were driven in
      // steps. (Only then: a taxi out keeps its path to the centimetre - video S must not change on camera)
      if (!o2.lineup && this.landedAgo(tr, a) < ARR_S) { const hA = a && a.gsm > 1 && a.gsm <= TAXI_BODY_MAX ? this.runDir(tr, a, -1) : null, E = hA != null ? evenStart(R, { h0: hA, ok: ok3 }) : null; if (E) { R = E; R.pts.drv = true; this.counters.evenStart = (this.counters.evenStart || 0) + 1; }
        const Q = smoothPath(R, { W: EVEN_M, ok: ok3 }); if (Q) { R = Q; R.pts.drv = true; even = true; this.counters.smoothPath = (this.counters.smoothPath || 0) + 1; } else this.counters.smoothPathNo = (this.counters.smoothPathNo || 0) + 1; }
      if (V && V.left) this.counters.drivePathLeft = (this.counters.drivePathLeft || 0) + V.left; }
    // the fix's speed along the path's direction near the end it is at (a fix moving against it: 0, a turn-around)
    const along = (f, at, sg) => { if (!f || !(f.gsm > 0.3)) return 0; let best = 0; for (const d of [2, 8, 15]) { const p = polyAt(R, clamp(at + sg * d, 0, R.len)); const c = Math.cos(f.dir - bearR(p.ux, p.uz)); best = Math.max(best, c); } return best > 0.5 ? f.gsm * best : 0; };
    const v0 = o2.v0 ?? along(a, 0, 1), v1 = o2.v1 ?? Math.max(along(b, R.len, -1), hEnd != null && b && b.gsm > 0.5 && !(b.gsm > TAXI_V) && Math.cos(bearR(polyAt(R, R.len - 2).ux, polyAt(R, R.len - 2).uz) - hEnd) > 0.85 ? 0.9 * b.gsm : 0);   // (round 10: a way laid to end in the direction hEnd in which the reports go on does not stop there: the report's own direction, in a turn, was 60 deg off it)
    const TV = o2.taxiV || TAXI_V;
    // speed caps: a runway part at the start (a roll-out) or the end keeps its speed; elsewhere TAXI_V
    let sR0 = -1, sR1 = R.len + 1;
    // (review round 3, M2: the head is the runway the roll is ON - a route that turned off it onto the infield taxiway and ran
    // down the other runway kept the roll-out speed all the way)
    const RW0 = a && a.strip && v0 > TAXI_V ? this.runwayAt(pts[0][0], pts[0][1], 15) : null;
    const onR0 = (x, z) => { const r = RW0.r, px = x - r.origin[0], pz = z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1]; return al >= -30 && al <= r.length + 30 && Math.abs(ac) <= r.halfWidth + 5; };
    if (o2.rwyHead != null) sR0 = o2.rwyHead; else if (RW0) { for (let s = 0; s <= R.len; s += 4) { const p = polyAt(R, s); if (!onR0(p.x, p.z)) break; sR0 = s; } }
    if (o2.rwyTail != null) sR1 = o2.rwyTail; else if (b && b.strip && v1 > TAXI_V) { for (let s = R.len; s >= 0; s -= 4) { const p = polyAt(R, s); if (!this.onRunway(p.x, p.z, 15)) break; sR1 = s; } }
    const cls = tr.dims ? tr.dims.cls : 'unknown';
    // (fix round 2) a roll-out that continues along runway pavement further on (the route crosses to or follows another runway,
    // or runs back onto this one): those runway stretches keep up to the roll-out speed (<= 20 m/s, ~39 kt) too - the taxi cap
    // made a landing that rolled to the far end of the runway undrivable in its hole [inf]
    // (review round 3, M2: no later runway stretch keeps roll speed - a roll stays on its runway until it has slowed to an exit,
    // rollExitRoute; anything after the head is taxiing)
    const rwyS = null, vRw = Math.min(v0, 20);
    // (round 4 iteration 3, F1) on the runway head / tail (a roll-out turning off, a roll start turning on) the path is driven above
    // ROLL_YAW_V only where it turns at <= ROLL_YAW_W: the roll-out kept its roll speed into the exit fillet and turned off at 32-35 kt and
    // 6.7 deg/s (the lateral limit at that speed) - the profile now brakes to ROLL_YAW_V before it [inf: 3 deg/s, 15 m/s ~ 29 kt]
    const capYaw = (s, c) => { if (!(c > ROLL_YAW_V)) return c; const p0 = polyAt(R, clamp(s - 4, 0, R.len)), p1 = polyAt(R, clamp(s + 4, 0, R.len)), L8 = Math.min(R.len, s + 4) - Math.max(0, s - 4);
      const k = L8 > 0.5 ? Math.abs(wrapPi(bearR(p1.ux, p1.uz) - bearR(p0.ux, p0.uz))) / L8 : 0; return k > 1e-5 ? Math.min(c, Math.max(ROLL_YAW_V, ROLL_YAW_W * D2R / k)) : c; };
    // (the profile accelerates at 0.8 x the body's limit, so a body that fell behind can catch up on the way)
    // (round 5 iteration 3, G7) spare time: the cruise down to TAXI_SLOW before a stop (motion.js profilePath), and a stop never on a runway
    // or between a runway and its holding position (+ half the aircraft's length)
    // (round 6, H4) a ROLL-OUT (a landing's ground part from the touchdown: 'rollout', 'exit') never holds its touchdown speed on the runway head:
    // at idle the aircraft decelerates from the touchdown on (drag and rolling resistance, A_ROLL0), so the head's cap falls along that curve
    // and the profile's own braking takes over where it must; the shortest profile used to roll on at the touchdown speed for ~5 s and brake late
    const rollOut = (kind === 'rollout' || kind === 'exit') && v0 > TAXI_V;
    const Lh = tr.dims ? 0.5 * tr.dims.L : 5, stopOk = (s) => { const p = polyAt(R, clamp(s, 0, R.len)); return !this.rwyZone(p.x, p.z, Lh); };
    // (round 7 iteration 3, Q5) the last metres before a stop - or the first after one - at one falling (rising) speed: with time to spare the profile sped up first (case P: 3.3 -> 4.7 -> 0 kt over 4 m)
    let creepV = null; if (kind === 'creep') { const vm = Math.max(v0, v1), L = R.len; if (v0 > 0.3 && v1 <= 0.3 && 2 * L / v0 <= D) creepV = (s) => v0 * Math.sqrt(Math.max(0, 1 - s / L)); else if (v1 > 0.3 && v0 <= 0.3 && 2 * L / v1 <= D) creepV = (s) => v1 * Math.sqrt(Math.min(1, Math.max(0, s / L)));
      else if (vm > 0.5 && L / vm + vm <= D) creepV = () => vm; }
    const opt = { acc: 0.8 * (v1 > TAXI_V ? (LIM.rollAcc[cls] || 2.5) : LIM.taxiAcc), dec: o2.dec ?? (v0 > TAXI_V ? (cls === 'jet' || cls === 'turboprop' ? 3.0 : 2.5) : LIM.taxiDec), lat: LIM.latGround, w: LIM.wGround * D2R, pivotW: LIM.wPivot * D2R, vTyp: TAXI_TYP, vSlow: TAXI_SLOW, stopOk, cornerW: even ? EVEN_CORNER_M : 8,
      lu: o2.lineup ? (() => { const g = LU_RUNGS[this._luRung || 0]; return g ? { len: LU_LEN, lat: g.lat, w: g.w * D2R, vmax: g.v } : null; })() : null,
      cap: (s) => (s <= sR0 ? capYaw(s, Math.max(TV, rollOut ? Math.min(v0, Math.sqrt(Math.max(0, v0 * v0 - 2 * A_ROLL0 * s))) : v0)) : s >= sR1 ? capYaw(s, Math.max(TV, v1)) : rwyS && rwyS[Math.min(rwyS.length - 1, Math.round(s / 4))] && rwyS[Math.min(rwyS.length - 1, Math.round((s + 8) / 4))] ? Math.max(TV, vRw) : TV) };
    if (creepV) { const c0 = opt.cap; opt.cap = (s) => Math.min(c0(s), creepV(s)); }
    // (round 4 iteration 3, F10) a start from rest with the nose off the path's first direction pivots first (about the inner wheel) - in the profile as a dwell at the start, during
    // which the target is a planned wait with the path's heading (sampleGround): case S's body pivoted 65 deg off its FBO spot while its target had already left, then caught
    // up at 11.7 kt (1.4 m/s2) and braked into the next turn
    // (round 7 iteration 2, Q1) the aircraft keeps its heading until shortly before it leaves, then is turned slowly (TUG_W) and stands TUG_LEAD s more; it swung round at 15-20 deg/s
    // as soon as its route was known, up to 80 s before it left, 'Parked'. Where the hole is too short for that: as much of it as fits, at worst the old rate
    let piv = null;
    { const c0 = tr.ctl, h0 = o2.h0 !== undefined ? o2.h0 : c0 && c0.ground && Math.abs(c0.v) < 0.5 ? c0.psi : (a && a.hdReal && !(a.gsm > 0.5) ? a.hd : null);
      if (!(v0 > 0.3) && h0 != null && R.len > 4) { const q = polyAt(R, Math.min(4, R.len)), dH = Math.abs(wrapPi(bearR(q.x - R.pts[0][0], q.z - R.pts[0][1]) - h0)) / D2R;
        if (dH > (R.pts.drv ? SOFT_HD : TUG_MIN)) { const hT = Math.max(0.6, ((tr.dims && tr.dims.track) || 2.4) / 2), wF = Math.min(LIM.wPivot, PIVOT_V / hT / D2R); piv = { dH, fast: dH / wF + 0.5, slow: dH / TUG_W + TUG_W / TUG_ACC + 0.5 }; this.counters.taxiStartPivot = (this.counters.taxiStartPivot || 0) + 1; } } }
    const prof = (o) => { if (!piv) return profilePath(R, D, v0, v1, o); const room = D - profilePath(R, D, v0, v1, o).tmin, dw = clamp(room, piv.fast, piv.slow + TUG_LEAD), P = profilePath(R, D, v0, v1, { ...o, dwell0: dw });
      const lead = clamp(dw - piv.slow, 0, TUG_LEAD), dur = dw - lead; P.piv = { lead, dur, w: dur >= piv.slow - 1e-6 ? TUG_W : piv.dH / Math.max(0.5, dur - 0.5) }; return P; };
    // (round 4 iteration 3, F10) a taxi is profiled GENTLY first: corners at <= TAXI_LAT_G lateral and TAXI_W_G turn rate, braking at
    // <= TAXI_DEC_G, and <= RAMP_V on an apron (a ramp); the old limits (2 m/s2 lateral, 25 deg/s, 2.0 m/s2) only when the hole leaves no
    // time for that. Case S left the FBO at 12.5 kt across the ramp, braked at 3.1 m/s2 into a 25-deg/s turn and turned at 18-22 deg/s at
    // 10-13 kt (~2 m/s2 lateral), filmed at 8x. Not for a roll-out (a runway head at roll speed) or a line-up rung (its own limits)
    const site = this.site, gentleOk = !(v0 > TAXI_V) && !(v1 > TAXI_V) && sR0 < 0 && sR1 > R.len;
    if (gentleOk) { const capO = opt.cap, onApron = (q) => site && site.surface && site.surface(q.x, q.z) === 'apron';
      const og = { ...opt, lat: Math.min(opt.lat, TAXI_LAT_G), w: Math.min(opt.w, TAXI_W_G * D2R), dec: Math.min(opt.dec, TAXI_DEC_G),
        cap: (s) => { const c = capO(s); const q = polyAt(R, clamp(s, 0, R.len)); return onApron(q) ? Math.min(c, RAMP_V) : c; } };
      const Pg = prof(og);
      if (Pg.feasible) { this.counters.taxiGentle = (this.counters.taxiGentle || 0) + 1; return { kind, R, P: Pg, t0: a ? a.t : 0, v0, v1, gentle: true }; }
      this.counters.taxiGentleNo = (this.counters.taxiGentleNo || 0) + 1; }
    // (round 7 iteration 3, Q7) else at the old limits, but at <= APRON_V on an apron and in its taxi lanes
    if (gentleOk) { const capO = opt.cap, Pa = prof({ ...opt, cap: (s) => { const c = capO(s), q = polyAt(R, clamp(s, 0, R.len)); return c > APRON_V && site && site.surface && /^(apron|taxilane)$/.test(site.surface(q.x, q.z)) ? APRON_V : c; } }); if (Pa.feasible && Pa.T <= D + 1e-6) { this.counters.taxiApron = (this.counters.taxiApron || 0) + 1; return { kind, R, P: Pa, t0: a ? a.t : 0, v0, v1 }; } }
    // (round 5, V3) a roll-out that turns off the runway takes the turn-off at the gentle corner limits too (TAXI_LAT_G lateral, TAXI_W_G
    // turn rate; the roll-out braking stays): case P turned off 28L at 10-12 kt and 20 deg/s, 1.6-1.9 m/s2 lateral, in the video's exit
    // shot. The old limits only when the hole leaves no time for that
    // (braking at <= 2 m/s2 below TAXI_V first, the roll-out rate above it: the turn-off braked from 14 to 8 kt at the 3-m/s2 roll-out limit;
    // a whole roll-out at 2 m/s2 rolled a single turboprop 10 s at >= 0.9 VR)
    // (and only when it does not keep the roll at >= 0.9 VR longer than the plain profile: slower exits spend the hole's time faster on the
    // runway - a single turboprop held 70 kt for 10 s before braking to its gentle exit)
    const P = prof(opt);
    if (!gentleOk && v0 > TAXI_V && !(v1 > TAXI_V) && tr.dims) { const thr = 0.9 * this.spd(tr).vr, f0 = fastProfS(P, thr), thL = SLOW_FAST_K * this.spd(tr).vr, l0 = Math.max(SLOW_FAST_S, fastProfS(P, thL));
      // (round 6, H4: and with time to spare the whole roll-out brakes at ROLL_DEC_G first: case P braked 38 -> 17 kt at 3 m/s2 in 4 s, then
      // rolled 20 s at 14 kt to its exit)
      for (const [dec, decLo] of [[Math.min(opt.dec, ROLL_DEC_G), Math.min(opt.dec, ROLL_DEC_G)], [opt.dec, Math.min(opt.dec, 2.0)], [opt.dec, opt.dec]]) { const Pr = profilePath(R, D, v0, v1, { ...opt, dec, decLo, vLo: TAXI_V, lat: Math.min(opt.lat, TAXI_LAT_G), w: Math.min(opt.w, TAXI_W_G * D2R) });
        // (round 6, H4: only within its time, never time-compressed - a profile that needs up to 1.15 x its time is played up to 15 % fast,
        // and the roll-out of a reconstructed landing ran from its 60.5-kt touchdown up to 66.5 kt, held there ~4 s above lift-off speed and was
        // labelled a take-off roll; the plain roll-out profile, which brakes from the touchdown, is used instead)
        if (Pr.feasible && Pr.T <= D + 1e-6 && fastProfS(Pr, thr) <= f0 + 0.5
          && fastProfS(Pr, thL) <= l0 + 0.5) {   // (round 7: nor above 0.75 VR for longer than planLanding allows, SLOW_FAST_S, unless the plain one does)
           this.counters.rollOutGentle = (this.counters.rollOutGentle || 0) + 1; return { kind, R, P: Pr, t0: a ? a.t : 0, v0, v1, gentle: true }; } }
      this.counters.rollOutGentleNo = (this.counters.rollOutGentleNo || 0) + 1; }
    if (!P.feasible && !force) return null;
    return { kind, R, P, t0: a ? a.t : 0, v0, v1 };
  }
  // (round 7 iteration 2, Q1) the direction (rad) in which an aircraft standing at ground fix b - not at a parking place - moves on, by the reports already received: the
  // straight way where it is clear and short, else the first metres of its route; null: not heard moving within 5 min, or not known [inf]
  leaveDir(tr, b) {
    const F = tr.fx, tL = F[F.length - 1].t; if (b._lvT === tL) return b._lv; b._lvT = tL; b._lv = null;
    if (b.ph === 'parked' || !tr.dims) return null; const i = F.findIndex(q => q.t === b.t), A = this.endPt(tr, b); if (i < 0) return null;
    for (let k = i + 1; k < F.length && F[k].t - b.t < 300000; k++) { const q = F[k]; if (!q.ground) break; if (q.ph === 'parked') return null; const d = Math.hypot(q.px - A[0], q.pz - A[1]); if (d < 5 || q.stillRun) continue;
      if (d < 60 && this.chordClear(tr, A, [q.px, q.pz])) return (b._lv = bearR(q.px - A[0], q.pz - A[1]));
      const R = this.net.routeXY(A[0], A[1], null, q.px, q.pz, q.gsm > 0.5 ? q.dir : null, { span: tr.dims.span, runway: true }); if (!R || R.len < 6) return null; const P = polyOf(R.pts), e = polyAt(P, 8); return (b._lv = bearR(e.x - A[0], e.z - A[1])); }
    return null;
  }
  // (round 7 iteration 2, Q1) a SHORT hop of an aircraft standing or creeping on an apron or a run-up pad as one turn-straight-turn path from its own heading, where that is shorter
  // and turns less than the taxi route (R: its polyline | null): the route from a run-up pad led out to the taxiway and back, and the aircraft turned round on the spot for it.
  // Not over a runway, nor over ground the scene draws unpaved -> points (drv) | null [inf: 45 m, 0.8 x]
  directHop(tr, a, b, A0, B0, h0, h1, Rp, tvMax = 250 * D2R) {
    const T = tr.dims, r = turnR(T), ch = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]); if (h0 == null || !(ch > 2.5) || ch > 45 || this.onRunway(A0[0], A0[1], 3) || this.onRunway(B0[0], B0[1], 3)) return null;
    let base = Infinity; if (Rp) { const P = polyOf(Rp); let h = h0, tv = 0; for (let s = 1; s < P.len; s += 2) { const u = polyAt(P, Math.max(0, s - 2)), v = polyAt(P, Math.min(P.len, s + 2)), g = bearR(v.x - u.x, v.z - u.z); tv += Math.abs(wrapPi(g - h)); h = g; } if (h1 != null) tv += Math.abs(wrapPi(h1 - h)); base = P.len + 1.5 * r * tv; }
    const C = []; for (const rr of [2 * r, 1.5 * r, r, ...(rTight(T) ? [rTight(T)] : [])]) for (const g of h1 != null ? [h1] : Array.from({ length: 12 }, (_, k) => k * Math.PI / 6)) { const K = dubinsCSC(A0, hvR(h0), B0, hvR(g), rr, 0, true); if (K && K.A0 + K.A1 < tvMax) C.push({ rr, g, cost: K.plen + 1.5 * r * (K.A0 + K.A1) + (rr < r ? 5 * r : rr === r ? 2.5 * r : 0) }); }
    C.sort((p, q) => p.cost - q.cost); const hw = T.track / 2 + 0.3, hs = T.span / 2 + 0.5, wb = T.gearKind === 'tail' || T.gearKind === 'skid' ? 0 : Math.max(0, (T.xMain || 0) - (T.xNose || 0)), obs = this.standing(tr), bld = (x, z) => this.site && this.site.building(x, z), pv = (x, z) => this.paved(x, z);
    for (const c of C) { if (c.cost > 0.8 * base) break; const P = dubinsCSC(A0, hvR(h0), B0, hvR(c.g), c.rr).pts; let good = true, s = 0; const L = c.cost;
      for (let k = 1; k < P.length && good; k++) { const l = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (l < 1e-6) continue; s += l; const x = P[k][0], z = P[k][1], tx = (x - P[k - 1][0]) / l, tz = (z - P[k - 1][1]) / l, near = s < 3 || Math.hypot(x - B0[0], z - B0[1]) < 3;
        good = pv(x, z) && !bld(x, z) && !this.onRunway(x, z, 0) && (near || (pv(x - tz * hw, z + tx * hw) && pv(x + tz * hw, z - tx * hw) && (wb < 0.5 || pv(x + tx * wb, z + tz * wb)) && !bld(x - tz * hs, z + tx * hs) && !bld(x + tz * hs, z - tx * hs) && !this.drawnGrass(x, z) && this.offStanding(tr, obs, x, z, tx, tz))); }
      if (good) { P.drv = true; return P; } }
    return null;
  }
  // (Q1 / Q2) -> the path of a short hop: one turn-straight-turn path of <= 120 deg from the aircraft's own heading (directHop), else the straight way after a slow turn (over 6 m); a hop of
  // <= 6 m that needs more turning than that, or one shorter than HOP_MIN_M between two reports at 0 kt, is position error: it stays where it is, and the next movement starts from there
  // [inf: 6 m, 120 deg]
  shortHop(tr, a, b, dt) {
    const k = 'h' + a.t; if (tr.routeCache.has(k)) return tr.routeCache.get(k); const A0 = this.startPt(tr, a, 0.5), B0 = this.endPt(tr, b), c0 = tr.ctl, d = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]);
    const still = c0 && c0.ground && Math.abs(c0.v) < 0.5 && Math.hypot(c0.x - A0[0], c0.z - A0[1]) < STAY_M, h0 = still ? c0.psi : this.runDir(tr, a, -1), h1 = b.gsm > 0.5 ? this.runDir(tr, b, 1) : b.hdReal ? b.hd : this.leaveDir(tr, b); let G = null;
    const H = d > (a.gsm > 0.3 || b.gsm > 0.3 ? 1 : HOP_MIN_M) ? this.directHop(tr, a, b, A0, B0, h0, h1, null, 120 * D2R) || (h1 != null ? this.directHop(tr, a, b, A0, B0, h0, null, null, 120 * D2R) : null) : null;
    if (H) { G = this.profiled(tr, H, dt, a, b, 'route', true); } else if (d > 6 && this.chordClear(tr, A0, B0)) G = this.profiled(tr, [A0, B0], dt, a, b, 'chord', true);
    if (!G) G = { kind: 'hold', x: A0[0], z: A0[1], hd: null }; this.counters['shortHop' + (H ? '' : G.kind === 'hold' ? 'Stay' : 'Chord')] = (this.counters['shortHop' + (H ? '' : G.kind === 'hold' ? 'Stay' : 'Chord')] || 0) + 1;
    this.cacheSet(tr, k, G); return G;
  }
  // (iteration 3) the direction (rad) in which the path across the hole before ground fix f arrives there, where that path is planned already | null
  arrDir(tr, f) { const F = tr.fx, i = F.findIndex(q => q.t === f.t); if (i < 1) return null; for (const k of ['g', 'h']) { const G = tr.routeCache.get(k + F[i - 1].t); if (!G || !G.R || !(G.R.len > 4)) continue; const e = G.R.pts[G.R.pts.length - 1], p = polyAt(G.R, G.R.len - 2); return Math.hypot(e[0] - f.px, e[1] - f.pz) < 3 ? bearR(e[0] - p.x, e[1] - p.z) : null; } return null; }
  // (round 7 iteration 3, Q5) do the reports already received keep the body where it stands (<= 4 m, < 1.2 m/s) from t until one at least 5 s later? (looked at once a second; not where one
  // of them has a label of its own for a standing aircraft - 'Stopped' was up for 0.1 s before 'Holding short') [inf]
  staysPut(tr, t) {
    const c = tr.ctl, F = tr.fx, M = tr._sp; if (M && t >= M.t && t - M.t < 1000) return M.r; let r = false;
    for (let k = 0; k < F.length; k++) { const f = F[k]; if (f.t < t) continue; if (!f.ground || !((f.gsm || 0) < 1.2) || Math.hypot(f.px - c.x, f.pz - c.z) > 4 || (f.ph && f.ph !== 'taxi' && f.ph !== 'runway_taxi')) break; if (f.t - t >= 5000) { r = true; break; } }
    tr._sp = { t, r }; return r;
  }
  // s since the newest airborne fix before ground fix (or plan point) f; Infinity: none in the buffer
  landedAgo(tr, f) { const t = f && f.t != null ? f.t : this._stepT; for (let k = tr.fx.length - 1; k >= 0; k--) { const q = tr.fx[k]; if (q.t < t && !q.ground) return (t - q.t) / 1000; } return Infinity; }
  // (round 7, N1) the direction (rad) an aircraft moves in at ground fix f, from the fixes on one side of it (sg -1: before, 1: after): the chord to the first fix >= 4 m
  // (creeping, below 1.5 m/s: >= 8 m) away within 15 s and without a recorder hole between, else to the farthest one >= 3 m away - a GA fix is 1-2 m off, a longer chord
  // blurs a turn that has begun; none: its true heading, else its own reported direction above 1.5 m/s, else null (unknown) [inf]
  runDir(tr, f, sg) {
    const F = tr.fx, i = F.findIndex(q => q.t === f.t), x = f.px, z = f.pz; const dW = f.gsm > 1.5 ? 4 : 8; let near = null, dN = 3;
    if (i >= 0) for (let k = i + sg, p = f; k >= 0 && k < F.length; p = F[k], k += sg) { const q = F[k]; if (!q.ground || Math.abs(q.t - p.t) > HOLE_S * 1000 || Math.abs(q.t - f.t) > 15000) break;
      const dx = (q.px - x) * sg, dz = (q.pz - z) * sg, d = Math.hypot(dx, dz); if (d >= dN) { near = bearR(dx, dz); dN = d; } if (d >= dW) return near; }
    if (near != null && !f.hdReal) return near;
    if (f.hdReal) return f.hd; const L = i > 0 ? F[i - 1] : null;
    if (sg < 0 && !(f.gsm > 1.5)) { for (let k = i - 1; k >= 0 && F[k].ground; k--) { if (F[k].hdReal) return F[k].hd; if (F[k + 1].t - F[k].t > HOLE_S * 1000) break; if (F[k].gsm > 1) return F[k].dir; } return null; }   // (standing: the direction it last moved in)
    return f.gsm > 1.5 && f.trk0 != null ? f.trk0 * D2R : f.gsm > 1.5 && L && f.t - L.t <= HOLE_S * 1000 ? f.dir : null;
  }
  // (iteration 2 of review round 3, F9) a taxi route that CROSSES a runway (enters on one side and leaves on the other) runs
  // straight across it, from where it enters the runway rectangle to where it leaves it: the taxi graph's nodes on the runway
  // (a centreline junction a few metres off the taxiway's line) made a crossing PC-12 slow to 0.5 kt on the runway and swing
  // its nose 2 -> 347 -> 30 -> 71 -> 30 deg there. Along-runway parts (a roll-out, a back-taxi) are not touched [inf]
  straightCrossings(pts) {
    if (!this.site || !this.site.runways || pts.length < 3) return pts;
    for (const r of this.site.runways) {
      const hw = r.halfWidth + 3, hwc = hw + 0.5;
      const axOf = (p) => { const px = p[0] - r.origin[0], pz = p[1] - r.origin[1]; return [px * r.dir[0] + pz * r.dir[1], px * r.right[0] + pz * r.right[1]]; };
      let A = pts.map(axOf); const inside = (k) => Math.abs(A[k][1]) <= hw && A[k][0] >= -10 && A[k][0] <= r.length + 10;
      for (let i0 = 1; i0 < pts.length - 1; i0++) {
        if (!inside(i0) || inside(i0 - 1)) continue;
        let i1 = i0; while (i1 + 1 < pts.length && inside(i1 + 1)) i1++;
        if (i1 + 1 >= pts.length || Math.sign(A[i0 - 1][1]) === Math.sign(A[i1 + 1][1]) || Math.abs(A[i1][0] - A[i0][0]) > 2 * hw + 20) { i0 = i1; continue; }   // not a crossing (or along the runway)
        // the points where the route meets the band edges (0.5 m outside the tested band, so they are not 'inside' again)
        const cut = (p, q, ap, aq) => { const e = Math.sign(ap[1]) * hwc, t = clamp((e - ap[1]) / ((aq[1] - ap[1]) || 1e-9), 0, 1); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
        const E0 = cut(pts[i0 - 1], pts[i0], A[i0 - 1], A[i0]), E1 = cut(pts[i1 + 1], pts[i1], A[i1 + 1], A[i1]);
        pts = [...pts.slice(0, i0), E0, E1, ...pts.slice(i1 + 1)]; A = pts.map(axOf); i0 += 1;
        this.counters.straightCross = (this.counters.straightCross || 0) + 1;
      }
    }
    return pts;
  }
  // on a runway's own pavement (no margin: the runway rectangle) - what a 'runway taxi' / 'lined up' label claims
  // (inset: m inside the edges - the label is decided before GroundPhysics places the body, which may move it ~1 m)
  runwayStrict(x, z, inset = 2) { for (const r of (this.site && this.site.runways) || []) { const px = x - r.origin[0], pz = z - r.origin[1]; const al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1]; if (al >= inset && al <= r.length - inset && Math.abs(ac) <= r.halfWidth - inset) return true; } return false; }
  onRunway(x, z, m = 3) { for (const r of (this.site && this.site.runways) || []) { const px = x - r.origin[0], pz = z - r.origin[1]; const al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1]; if (al >= -30 && al <= r.length + 30 && Math.abs(ac) <= r.halfWidth + m) return true; } return false; }
  sampleGround(G, tRel, o) {
    o.ex = 0; o.route = true; o.hd = null; o.gentle = !!G.gentle;
    if (G.kind === 'hold') { Object.assign(o, { x: G.x, z: G.z, y: this.groundY(G.x, G.z), vx: 0, vz: 0, vy: 0, gs: 0, ground: true, stop: true, hd: G.hd, rest: G.rest || (G.rest = { x: G.x, z: G.z, hdg: G.hd != null ? toDeg(G.hd) : 0, planned: true }) }); return o; }
    const q = profAt(G.P, tRel), p = polyAt(G.R, q.s);
    Object.assign(o, { x: p.x, z: p.z, y: this.groundY(p.x, p.z), vx: p.ux * q.v, vz: p.uz * q.v, vy: 0, gs: q.v, ground: true, hd: q.v < 0.05 ? bearR(p.ux, p.uz) : null });
    // a planned stop (the profile's wait) is a rest pose too: GroundPhysics places it on pavement and clear of the others
    if (q.v < 0.05) { o.stop = true; const k = Math.round(q.s); if (!G.rests) G.rests = new Map(); let P = G.rests.get(k); if (!P) G.rests.set(k, P = { x: p.x, z: p.z, hdg: toDeg(bearR(p.ux, p.uz)), planned: true }); o.rest = P;
      // (round 4 iteration 3, F10) a planned dwell (the start pivot, a turn-around) is a planned wait with the path's heading: the body pivots there
      // (round 7: at the start of a cleaned path - drivePath begins it along the body's own heading, its first chord a few degrees round the first arc - no small pivot:
      // a parked jet yawed 11 deg on the spot, and read 'Taxiing', more than a minute before it left its spot)
      o.planWait = true; o.softHd = q.s < 0.5 && !!G.R.pts.drv;
      // (round 7 iteration 2, Q1: the start's turn comes last - until then the body keeps the heading it stands at)
      const pv = G.P.piv; if (pv && q.s < 0.5) { const t0 = G.P.dwell[0] / G.P.scale - pv.lead - pv.dur; if (tRel < t0) { o.planWait = false; o.softHd = false; o.hd = null; } else o.pivW = pv.w; } }
    return o;
  }
  // ---- take-off / landing in a hole: a timed plan of segments
  //   {kind: 'wait', t0, t1, x, z, hd} | {kind: 'prof', t0, t1, G (profiled ground path)} | {kind: 'roll', t0, t1, R, s0, v0, acc}
  //   | {kind: 'air', t0, t1, C (geoHermite), y0, y1, vy0, vy1}
  // Values [inf, GA]: lift-off at VLOF (speedsOf: 0.85 x the ACD approach speed), roll acceleration LIM.rollAcc (stretched
  // down to ROLL_ACC_MIN when the hole leaves spare time on a rolling start), touchdown 150 m past the landing threshold at
  // 0.95 x the approach speed, roll-out braking 2.5 m/s2 to the exit, taxi TAXI_V.
  transitionFor(tr, a, b, dt) {
    const k = 'x' + a.t; if (tr.routeCache.has(k)) return tr.routeCache.get(k);
    let P = null;
    const Gf = a.ground ? a : b, far = Math.hypot(Gf.px, Gf.pz) > GROUND_VIEW_M;    // where the ground part is: OAK or HWD
    // (round 6 iteration 2, K8) a take-off plan built ahead of time (prebuild), if its inputs are still the same
    let J = a.ground && !far ? this.takePrebuilt(tr, a, b) : null;
    // (no job yet: it is run to its end here)
    if (!J && a.ground && !far) { J = { tr, a, b, key: this.preKey(tr, a, b), ctx: {}, G: null, stage: 0, P: null, forced: false, why: null, done: false }; while (!J.done) this.preStep(J); tr._preTO = J; }
    if (J && J.P) { P = J.P; if (J.forced) { tr.xplan = P; this.counters.takeoffForced = (this.counters.takeoffForced || 0) + 1; this.cacheSet(tr, k, P); return P; } }
    else if (J) this._why = J.why;
    else if (!far) { try { P = this.planLanding(tr, a, b, dt); } catch (e) { P = null; if (this.debugCuts) console.error(e); } }
    if (far) { P = this.farTransition(tr, a, b, dt); this.counters.transitionFar = (this.counters.transitionFar || 0) + 1; this.cacheSet(tr, k, P); return P; }
    if (P && P.recon) tr.xplan = P;   // (review round 3: a reconstruction may run past b - target() follows it until it joins)
    // (review round 3, M3) a take-off that no runway explains (or that cannot be drawn on one) is NOT drawn rolling or lifting
    // off anywhere else: the aircraft stays hidden until its first airborne fix and appears there, at its reported height
    // (iteration 2, F1: also every take-off whose taxi, roll and climb-out cannot be timed to reach b - a silent aircraft heard
    // again airborne - instead of a climb-out that pursued the track for minutes. tr.m3Log lists where and when it reappears:
    // tools/traffic/replay_engine.mjs checks that the body appears THERE, not as a teleport)
    // (round 4 iteration 3, F2) an aircraft ALREADY ROLLING on a runway (a touch-and-go, seen mid-roll) is never hidden: when no plan
    // fits the limits, the least implausible continuation is drawn (planTakeoffForced: the roll goes on to its lift-off and the climb-out
    // to the first airborne fix is flown with whatever bank / acceleration it needs, the smallest excess over the limits chosen) - a
    // weekend aerobatic single ('case H') used to stop from 47 kt to 0 in 0.2 s mid-runway while it faded out, and re-appeared 944 m away
    // at 378 ft 47 s later. counters.takeoffForced; the excess is kept on the plan (P.forced) [inf]. (Both builders run in preStep above)
    // the owner's M3 fallback (hidden until the first airborne fix). (round 4 iteration 3, F2) never a stop: the body goes on at its own
    // speed along its own direction (on a runway: along the runway axis) while it fades out over HIDE_FADE_S - it used to stop at once at
    // its last fix ('wait', 47 -> 0 kt in 0.2 s) and fade in 0.4 s
    if (!P && a.ground) { const segs = [], v = a.gsm || 0;
      if (v > 0.5) { let dir = hvR(a.dir); const U = this.runwayAt(a.px, a.pz, 3); if (U) { const sg = Math.cos(a.dir - bearR(U.r.dir[0], U.r.dir[1])) >= 0 ? 1 : -1; if (Math.abs(Math.cos(a.dir - bearR(U.r.dir[0], U.r.dir[1]))) > Math.cos(30 * D2R)) dir = [U.r.dir[0] * sg, U.r.dir[1] * sg]; }
        const tC = Math.min((b.t - a.t) / 1000, HIDE_FADE_S + 0.5), E = [a.px + dir[0] * v * tC, a.pz + dir[1] * v * tC];
        segs.push({ kind: 'roll', t0: a.t, t1: a.t + tC * 1000, R: polyOf([[a.px, a.pz], [E[0] + dir[0], E[1] + dir[1]]]), s0: 0, v0: v, acc: 0, hidCont: true, ...(v < TAXI_V ? { ph: 'taxi' } : {}) });
        if (b.t > a.t + tC * 1000) segs.push({ kind: 'wait', t0: a.t + tC * 1000, t1: b.t, x: E[0], z: E[1], hd: a.dir }); }
      else segs.push({ kind: 'wait', t0: a.t, t1: b.t, x: a.px, z: a.pz, hd: a.dir });
      P = { segs, kind: 'takeoff', rwy: null, hidden: true, hideFade: HIDE_FADE_S, fallback: true, t0: a.t, t1: b.t };
      (tr.m3Log || (tr.m3Log = [])).push({ t0: a.t, t1: b.t, x: b.px, y: b.y, z: b.pz, why: this._why || 'no plan' }); if (tr.m3Log.length > 20) tr.m3Log.shift();
      this.counters.takeoffHidden = (this.counters.takeoffHidden || 0) + 1; this.cacheSet(tr, k, P); return P; }
    if (P) this.counters.transitionPlans = (this.counters.transitionPlans || 0) + 1;
    else {
      // (fix round 2) no full plan (or away from HWD: OAK, no pavement model): the aligned fallback - a final straight along
      // the runway / the roll direction, touchdown past the threshold, a roll to the ground fix (or the mirror for a take-off);
      // before, a straight chord from a base-leg fix to the runway (24-28 deg off it), or a hidden segment at OAK
      try { P = this.fallbackTransition(tr, a, b, dt, far); } catch (e) { P = null; if (this.debugCuts) console.error(e); }
      this.counters[P ? 'transitionFallback' : 'transitionLinear'] = (this.counters[P ? 'transitionFallback' : 'transitionLinear'] || 0) + 1;
    }
    this.cacheSet(tr, k, P); return P;
  }
  // ---- (round 6 iteration 2, K8) take-off plans built AHEAD, in slices off the frame's critical path. A plan tries up to a few thousand climb-outs (0.7-4 s
  // of CPU): built when the display reaches its hole, the page stood still that long. In a recorded pack the fixes on both sides of a hole are in
  // ~1 min before the display gets there, so the app calls prebuild(budget ms) once per frame: it takes the next ground -> air hole ahead of the
  // display whose later side is complete (PRE_AFTER_MS of data past it, or PRE_QUIET_MS without a new report: the recorder's burst is over), and runs the same builders (planTakeoffG, planTakeoffForcedG) a few climb-outs at a
  // time. transitionFor takes the finished plan if the hole's inputs are unchanged; a hole the display reaches first is finished at once, as before.
  // The builders keep their state in fields of this object: they are swapped in and out around every slice.
  prebuild(budgetMs = 6) {
    if (this._lastNow == null) return false; const t0 = performance.now(), tD = this.displayTime(this._lastNow); let J = this._pre;
    if (J && (J.tr.removed || J.tr.stale || J.a.t < tD - 1000)) J = this._pre = null;
    if (!J) J = this._pre = this.preNext(tD);
    if (!J) return false;
    do { this.preStep(J); } while (!J.done && performance.now() - t0 < budgetMs);
    if (J.done) { J.tr._preTO = J; this._pre = null; }
    return true;
  }
  preKey(tr, a, b) { const e = this.endPt(tr, a); return [a.t, a.gsm, a.dir, a.hd, e[0], e[1], b.t, b.px, b.pz, b.y, b.vsm, b.vx, b.vz, this.spd(tr).vr, this.classifier.flow && this.classifier.flow.end].join('|'); }
  // the aircraft standing on the ground that a taxi route goes round (routeBlock): when they change, a plan built ahead is built once more, still ahead
  blockSig(tr) { const o = []; for (const q of this.tracks.values()) { if (q === tr || !q.dims || q.vehicle || !q.disp.valid || !q.disp.ground || q.hidden || !(q.stale || q.restPose || (q.disp.gs || 0) < 0.3)) continue; o.push(Math.round(q.disp.x) + ',' + Math.round(q.disp.z)); } return o.sort().join(';'); }
  preNext(tD) {
    for (const tr of this.tracks.values()) { const T = tr.dims, F = tr.fx; if (!T || T.cls === 'heli' || tr.vehicle || tr.stale || !tr.last || F.length < 2) continue;
      for (let i = F.length - 1; i > 0 && F[i].t > tD; i--) { const a = F[i - 1], b = F[i];
        if (!a.ground || b.ground || a.t < tD + 500 || b.t - a.t <= HOLE_S * 1000 || Math.hypot(a.px, a.pz) > GROUND_VIEW_M || (tr.last.t < b.t + PRE_AFTER_MS && this._lastNow - tr.last.t < PRE_QUIET_MS) || (tr.anchor && tr.anchor.after === a)) continue;
        if (tr.routeCache.has('x' + a.t)) continue; const key = this.preKey(tr, a, b), Q = tr._preTO, same = Q && Q.a === a && Q.b === b && Q.key === key, sig = this.blockSig(tr);
        if ((same && Q.sig === sig) || tr._preK === key + sig) continue;
        tr._preK = key + sig; return { tr, a, b, key, sig, ctx: {}, G: null, stage: 0, P: null, forced: false, why: null, done: false }; } }
    return null;
  }
  preSwap(J) { for (const k of PRE_CTX) { const x = this[k]; this[k] = J.ctx[k]; J.ctx[k] = x; } }
  preStep(J) {
    this.preSwap(J);
    try { const dt = (J.b.t - J.a.t) / 1000; if (!J.G) J.G = J.stage === 0 ? this.planTakeoffG(J.tr, J.a, J.b, dt) : this.planTakeoffForcedG(J.tr, J.a, J.b, dt);
      const r = J.G.next();
      if (r.done) { J.G = null; if (r.value) { J.P = r.value; J.forced = J.stage === 1; J.done = true; } else if (J.stage === 0) { J.why = this._why; J.stage = 1; } else J.done = true; } }
    catch (e) { J.G = null; if (J.stage === 0) J.stage = 1; else J.done = true; if (this.debugCuts) console.error(e); }
    finally { this.preSwap(J); }
  }
  takePrebuilt(tr, a, b) {
    let J = tr._preTO; if (!(J && J.a === a && J.b === b) && this._pre && this._pre.tr === tr && this._pre.a === a && this._pre.b === b) { J = this._pre; this._pre = null; }
    if (!J || J.a !== a || J.b !== b) return null;
    if (J.key !== this.preKey(tr, a, b)) { tr._preTO = null; this.counters.prebuiltStale = (this.counters.prebuiltStale || 0) + 1; return null; }
    while (!J.done) this.preStep(J); tr._preTO = J;
    // (the wait before the taxi keeps the heading the body stands at NOW)
    if (J.P) for (const S of J.P.segs) if (S.preHd) { const c0 = tr.ctl; S.hd = c0 && c0.ground && Math.abs(c0.v) < 0.5 ? c0.psi : (a.hdReal ? a.hd : a.hd ?? a.dir); }
    this.counters.prebuilt = (this.counters.prebuilt || 0) + 1; return J;
  }
  // a take-off / landing away from HWD (OAK, 7-10 km; no runway or pavement model, ground bodies are not drawn there): the
  // approach is drawn along the reported track (geoHermite from the approach fix to the touchdown point on the roll fix's own
  // line, back from it by the braking distance) and the body fades out at touchdown; a departure fades in at lift-off, on the
  // reported climb-out track back from the airborne fix (fix round 2: the whole segment was hidden - arrivals vanished at
  // 125-460 ft on short final) [inf: 1.5 m/s2 braking, lift-off at VLOF]
  farTransition(tr, a, b, dt) {
    const T = tr.dims, SP = this.spd(tr), land = !a.ground, G = land ? b : a, A = land ? a : b;
    const sA = Math.max(A.gsm || 0, 10), gv = G.gsm || 0, ch = Math.hypot(A.px - G.px, A.pz - G.pz);
    const dirA = [A.vx / sA, A.vz / sA];
    const segs = [];
    if (land) {
      const dir = gv > 3 ? hvR(G.dir) : dirA, vtd = clamp(Math.min(sA, SP.vtd), SP.vr, SP.vtd * 1.3);
      const dRoll = Math.min(Math.max(0, (vtd * vtd - gv * gv) / 3), 0.4 * ch), tRoll = Math.min(0.5 * dt, dRoll > 0.5 ? 2 * dRoll / Math.max(1, vtd + gv) : 0);
      const TD = [G.px - dir[0] * dRoll, G.pz - dir[1] * dRoll]; let tTD = b.t - tRoll * 1000;
      // (iteration 3, F1: the approach is never flown slower than airFloor - a long hole touches down earlier and the hidden roll
      // takes the rest; a B737 was drawn at 69 kt on final)
      const Lch = Math.hypot(TD[0] - a.px, TD[1] - a.pz) * 1.05, tAirMax = Lch / this.airFloor(tr, sA);
      if ((tTD - a.t) / 1000 > tAirMax) { const tAir = clamp(Lch / Math.max(10, (sA + vtd) / 2), Lch / (1.1 * Math.max(sA, vtd)), tAirMax); tTD = a.t + tAir * 1000; this.counters.farEarlyTD = (this.counters.farEarlyTD || 0) + 1; }
      segs.push({ kind: 'air', t0: a.t, t1: tTD, C: geoHermite([a.px, a.pz], dirA, sA, TD, dir, vtd, (tTD - a.t) / 1000), y0: a.y, y1: this.groundY(TD[0], TD[1]), vy0: a.vsm || -3, vy1: -1.0 });
      const Tg = (b.t - tTD) / 1000;
      if (Tg > 0.05 && dRoll > 0.5) segs.push(...this.rollSegs(polyOf([TD, [G.px, G.pz]]), vtd, gv, tTD, b.t));
    } else {
      const vlo = Math.max(SP.vr, Math.min(sA, SP.vr * 1.3)), tAir = Math.min(0.6 * dt, 25), dAir = tAir * (vlo + sA) / 2;
      const LO = [b.px - dirA[0] * dAir, b.pz - dirA[1] * dAir], tLO = b.t - tAir * 1000;
      segs.push({ kind: 'wait', t0: a.t, t1: tLO, x: LO[0], z: LO[1], hd: bearR(dirA[0], dirA[1]) });
      segs.push({ kind: 'air', t0: tLO, t1: b.t, C: geoHermite(LO, dirA, vlo, [b.px, b.pz], dirA, sA, tAir), y0: this.groundY(LO[0], LO[1]), y1: b.y, vy0: 1.5, vy1: b.vsm || 0 });
    }
    return { segs, kind: land ? 'landing' : 'takeoff', rwy: null, far: true, fallback: true };
  }
  // the fallback ground <-> air plan: runway axis from the runway beside the ground fix (or, away from HWD, the ground fix's
  // own direction of motion); roll at 1.5 m/s2 braking / the class take-off acceleration [inf]; P.far: the ground part is not
  // drawn (target() fades the body at touchdown / until lift-off)
  fallbackTransition(tr, a, b, dt, far) {
    const T = tr.dims, SP = this.spd(tr), land = !a.ground, G = land ? b : a, A = land ? a : b;
    const Gp = this.endPt(tr, G), gv = G.gsm || 0;
    let dir = null, r = null, sgn = 1, thrAl = null;
    if (!far) { const B = this.rwyFor(Gp[0], Gp[1], gv > 3 ? G.dir : null, 120) || this.rwyFor(Gp[0], Gp[1], null, 600); if (B) { r = B.r; sgn = gv > 3 ? B.sgn : Math.sign(((A.px - Gp[0]) * r.dir[0] + (A.pz - Gp[1]) * r.dir[1]) * (land ? -1 : 1)) || 1; dir = [r.dir[0] * sgn, r.dir[1] * sgn];
      const endName = sgn > 0 ? r.id.split('/')[0] : r.id.split('/')[1]; thrAl = sgn > 0 ? thrDispM(endName) : r.length - thrDispM(endName); } }
    if (!dir) { if (gv > 3) dir = hvR(G.dir); else { const dx = (land ? Gp[0] - A.px : A.px - Gp[0]), dz = (land ? Gp[1] - A.pz : A.pz - Gp[1]), l = Math.hypot(dx, dz) || 1; dir = [dx / l, dz / l]; } }
    const ch = Math.hypot(A.px - Gp[0], A.pz - Gp[1]);
    // (iteration 3: an approach fix already low (< 100 ft) bleeds 4.5 % in the flare, as planLanding)
    const hAf = land ? (A.y - this.groundY(A.px, A.pz)) / FT : 1e9, sA = Math.max(A.gsm || 0, 10);
    let vfly = land ? clamp((hAf < 100 ? 0.955 : 1) * Math.min(A.gsm, SP.vtd), Math.min(SP.vr, 0.955 * sA), SP.vtd * 1.3) : Math.max(SP.vr, gv);
    const acc = land ? 1.5 : (LIM.rollAcc[T.cls] || 2.5);
    let dRoll = Math.max(0, (vfly * vfly - gv * gv) / (2 * acc));
    dRoll = Math.min(dRoll, 0.45 * ch);
    if (r && thrAl != null && land) {   // touchdown past the landing threshold (+ 30 m) when the ground fix allows it
      const alG = (Gp[0] - r.origin[0]) * r.dir[0] + (Gp[1] - r.origin[1]) * r.dir[1], room = (alG - thrAl) * sgn - 30;
      dRoll = Math.max(0, Math.min(dRoll, room));
    }
    // (round 6, H1) a touchdown with too little room to the ground fix for the roll-out's braking is slower (>= 0.93 x the slowest flying speed), so
    // the roll brakes at <= 3 m/s2: a single touching down 25 m before a 49-kt fix braked at 5 m/s2 (weekday window)
    if (land && dRoll > 1) vfly = Math.min(vfly, Math.max(Math.sqrt(gv * gv + 2 * 3.0 * dRoll), 0.93 * this.airFloor(tr, sA), gv));
    let E = land ? [Gp[0] - dir[0] * dRoll, Gp[1] - dir[1] * dRoll] : [Gp[0] + dir[0] * dRoll, Gp[1] + dir[1] * dRoll];   // touchdown / lift-off point
    let rollPts = land ? [E, Gp] : [Gp, E];
    // on a runway the roll runs ON ITS AXIS (fix round 2: a roll parallel to the runway through a ground fix on a taxiway beside
    // it crossed 11-30 m of grass), joined to a ground fix beside the runway by a taxi route
    if (r) {
      const alOf = (p) => (p[0] - r.origin[0]) * r.dir[0] + (p[1] - r.origin[1]) * r.dir[1];
      const alG = clamp(alOf(Gp), 0, r.length), X = this.axisPt(r, alG), hR = bearR(dir[0], dir[1]);
      let exit = [];
      if (Math.hypot(Gp[0] - X[0], Gp[1] - X[1]) > 5) { const R = land ? this.net.routeXY(X[0], X[1], hR, Gp[0], Gp[1], gv > 0.5 ? G.dir : null, { span: T.span, runway: true }) : this.net.routeXY(Gp[0], Gp[1], gv > 0.5 ? G.dir : null, X[0], X[1], hR, { span: T.span, runway: true });
        exit = R ? R.pts : [land ? Gp : X]; }
      let exLen = 0; const EP = land ? [X, ...exit] : [...exit, X]; for (let k = 1; k < EP.length; k++) exLen += Math.hypot(EP[k][0] - EP[k - 1][0], EP[k][1] - EP[k - 1][1]);
      let alE = alG - (land ? 1 : -1) * sgn * Math.max(0, dRoll - exLen);
      if (land && thrAl != null && (alE - thrAl) * sgn < 30) alE = (alG - thrAl) * sgn > 30 ? thrAl + sgn * 30 : alG;
      alE = clamp(alE, 0, r.length); E = this.axisPt(r, alE);
      rollPts = land ? [E, X, ...exit.slice(1)] : [...exit.slice(0, -1), X, E];
      dRoll = Math.abs(alE - alG) + exLen;
      // a take-off whose ground fix is away from the runway (> 30 m of taxi route) and that no plan can time (the aircraft taxied
      // out and took off unheard - a 'no signal' aircraft heard again airborne 1.3 km away): it is NOT drawn rolling along
      // taxilanes at take-off speed - it fades out where it stood and fades in on its climb-out (a re-placement after a signal
      // loss, counted by tools/traffic as one) [inf]
      if (!land && exLen > 30) { this.counters.replaceSignal = (this.counters.replaceSignal || 0) + 1; return this.farTransition(tr, a, b, dt); }
    }
    let tRoll = dRoll > 0.5 ? 2 * dRoll / Math.max(1, vfly + gv) : 0;
    if (tRoll > 0.5 * dt) tRoll = 0.5 * dt;
    const tE = land ? b.t - tRoll * 1000 : a.t + tRoll * 1000, gyE = this.groundY(E[0], E[1]);
    const alOfR = (p) => r ? (p[0] - r.origin[0]) * r.dir[0] + (p[1] - r.origin[1]) * r.dir[1] : 0;
    const dA = [A.vx / sA, A.vz / sA], distAE = Math.hypot(A.px - E[0], A.pz - E[1]);
    const fin = Math.min(T.cls === 'jet' ? 600 : 300, 0.4 * distAE);
    const segs = [];
    if (land) {
      // (iteration 3, F1: the approach is never flown slower than airFloor - with more time than that, the touchdown is earlier and
      // the roll-out takes the rest; a jet's fallback approach was flown far below its stall speed, low over the runway)
      const vF = this.airFloor(tr, sA), tdAt = (Lch) => { const tM = Lch / vF; return (tE - a.t) / 1000 > tM ? a.t + clamp(Lch / Math.max(10, (sA + vfly) / 2), Lch / (1.1 * Math.max(sA, vfly)), tM) * 1000 : tE; };
      // (round 9, T-182: and where the shallow way of lineFinal(), hardly longer than the chord, would be flown below LO_STALL_K x the stall estimate in the time of a way 5 % longer, the time is its own)
      const sl = (t) => this.lineFinal(tr, a.t, t, [a.px, a.pz], dA, sA, E, dir, vfly, a.y, gyE, a.vsm || -3, -1.0);
      let tE2 = tdAt(distAE * 1.05), SL = sl(tE2); if (SL && this.segMinV(SL) < LO_STALL_K * SP.vapp / 1.3) { tE2 = tdAt(distAE * 1.002); SL = sl(tE2); }
      if (tE2 < tE) this.counters.fallbackEarlyTD = (this.counters.fallbackEarlyTD || 0) + 1;
      // (round 4 iteration 3, F9) the fallback approach keeps the landing bank limit too (LAND_BANK_DEG below LAND_BANK_FT): longer straight
      // finals (1.5-3 x, <= 0.8 x the distance) are tried and the least steep kept - a weekday twin's fallback final banked 16-24 deg at 55-59 ft
      const okL = SL && this.segMinV(SL) >= 0.93 * vF;
      let SA = okL ? SL : this.airSeg(a.t, tE2, [a.px, a.pz], dA, sA, E, dir, vfly, a.y, gyE, a.vsm || -3, -1.0, tr, { final: fin });
      if (!okL) { const limL = (hf) => hf < LAND_BANK_FT ? LAND_BANK_DEG : Math.max(bankLimAt(hf), CLIMB_BANK_MIN); let ex = this.segBankExcess(SA, gyE, limL);
        for (const kF of [1.5, 2, 2.5, 3]) { if (ex <= 0.5) break; const f2 = Math.min(kF * fin, 0.8 * distAE); if (f2 <= fin + 20) continue;
          const S2 = this.airSeg(a.t, tE2, [a.px, a.pz], dA, sA, E, dir, vfly, a.y, gyE, a.vsm || -3, -1.0, tr, { final: f2, keepFinal: f2 }); const e2 = this.segBankExcess(S2, gyE, limL);
          if (e2 < ex && this.segMinV(S2) >= 0.93 * vF) { SA = S2; ex = e2; this.counters.fallbackLongFinal = (this.counters.fallbackLongFinal || 0) + 1; } }
        if (ex > 0.5) this.counters.fallbackBankOver = (this.counters.fallbackBankOver || 0) + 1; }
      segs.push(SA);
      if (tE2 < tE) { const R = polyOf(rollPts); if (R.len > 0.5) { const G2 = !far && rollPts.length > 2 ? this.profiled(tr, rollPts, (b.t - tE2) / 1000, null, G, 'rollout', true, { v0: vfly, rwyHead: Math.abs(alOfR(rollPts[0]) - alOfR(rollPts[1])) }) : null;
          if (G2) segs.push({ kind: 'prof', t0: tE2, t1: b.t, G: G2 }); else segs.push(...this.rollSegs(R, vfly, gv, tE2, b.t)); } }
      else if (tRoll > 0) { const R = polyOf(rollPts); segs.push({ kind: 'roll', t0: tE, t1: b.t, R, s0: 0, v0: 2 * R.len / tRoll - gv > 0 ? 2 * R.len / tRoll - gv : vfly, acc: 0, landing: true }); const sg = segs[segs.length - 1]; sg.acc = (gv - sg.v0) / tRoll; }
    } else {
      if (tRoll > 0) { const R = polyOf(rollPts); const v1 = Math.max(vfly, 2 * R.len / tRoll - gv); segs.push({ kind: 'roll', t0: a.t, t1: tE, R, s0: 0, v0: gv, acc: (v1 - gv) / tRoll, takeoff: true }); }
      segs.push(this.airSeg(tE, b.t, E, dir, vfly, [b.px, b.pz], dA, sA, gyE, b.y, 1.5, b.vsm || 0, tr, { initial: Math.min(T.cls === 'jet' ? 1500 : 500, 0.4 * Math.hypot(b.px - E[0], b.pz - E[1])) }));
    }
    return { segs, kind: land ? 'landing' : 'takeoff', rwy: r ? r.id : null, far, fallback: true };
  }
  rwyFor(x, z, trk, near = 150) {   // runway whose axis is within `near` m across and aligned (+-30 deg) with trk (rad)
    let best = null;
    for (const r of (this.site && this.site.runways) || []) {
      const px = x - r.origin[0], pz = z - r.origin[1]; const al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1];
      if (Math.abs(ac) > near || al < -2100 || al > r.length + 1100) continue;
      let sgn = 1; if (trk != null) { const h = bearR(r.dir[0], r.dir[1]); const d = Math.abs(wrapPi(trk - h)); if (d > 150 * D2R) sgn = -1; else if (d > 30 * D2R) continue; }
      if (!best || Math.abs(ac) < Math.abs(best.ac)) best = { r, al, ac, sgn };
    }
    return best;
  }
  axisPt(r, al) { return [r.origin[0] + r.dir[0] * al, r.origin[1] + r.dir[1] * al]; }
  polyOf(pts) { return polyOf(pts); }
  // a landing roll along R from v0 to v1 that takes t0 -> t1 (iteration 3): one constant deceleration when that fits, else
  // rollParts (brake early to v1, or below it and taxi up again; hold v0 and brake late when shorter) - else one roll at the
  // deceleration that ends on R's end at t1 (the old form) [inf: 2.5 m/s2]
  rollSegs(R, v0, v1, t0, t1) {
    const T = (t1 - t0) / 1000, d = R.len, v1e = Math.max(v1, 0.6), nat = 2 * d / Math.max(1, v0 + v1);
    const P = Math.abs(T - nat) < 0.3 ? null : rollParts(d, v0, v1e, T, 0, 2.5) || rollParts(d, v0, v1e, T, LIM.taxiAcc, 2.5);
    if (!P) { const vv0 = Math.max(0, 2 * d / Math.max(0.1, T) - v1); return [{ kind: 'roll', t0, t1, R, s0: 0, v0: vv0, acc: (v1 - vv0) / Math.max(0.1, T), landing: true }]; }
    const out = []; let tq = t0; P.forEach((q, k) => { const t2 = k === P.length - 1 ? t1 : tq + q.dt * 1000; out.push({ kind: 'roll', t0: tq, t1: t2, dtN: q.dt, R, s0: q.s0, v0: q.v0, acc: q.acc, landing: q.acc <= 0, takeoff: q.acc > 0 }); tq = t2; });
    return out;
  }
  airSeg(t0, t1, p0, d0, s0, p1, d1, s1, y0, y1, vy0, vy1, tr = null, opt = {}) {
    const D = (t1 - t0) / 1000; let C = tr ? this.flightCurve(tr, p0, d0, s0, p1, d1, s1, D, opt) : geoHermite(p0, d0, s0, p1, d1, s1, D);
    // (round 4 iteration 2, F11) a planned air segment of a fixed-wing body changes speed no faster than the E1 airborne gain limit
    // (AIR_ACC_K x the type's take-off acceleration, used for both ramps, >= 0.6 m/s2): a curve whose own speed profile does is re-timed
    // (retimePath: ramps at that rate from / to the end speeds, one speed between) - the fallback final of a weekend homebuilt single
    // gained 11 kt at +4.8-5.5 m/s2 and lost 48 kt at -2.9 to -4.5 m/s2 at ~1,240 ft
    if (tr && tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle && D > 2) { const SP = this.spd(tr), aLim = Math.max(0.6, AIR_ACC_K * SP.accTO);
      let mx = 0, pv = null; for (let j = 0; j <= 48; j++) { const tau = D * j / 48, v = C.at(tau).v; if (pv) mx = Math.max(mx, Math.abs(v - pv.v) / (tau - pv.t)); pv = { t: tau, v }; }
      if (mx > 1.05 * aLim) { const C2 = retimePath(C, D, s0, aLim, s1); if (C2 && isFinite(C2.vc) && C2.vc > 0) { C = C2; this.counters.airSegRetimed = (this.counters.airSegRetimed || 0) + 1; } } }
    return { kind: 'air', t0, t1, C, y0, y1, vy0, vy1 };
  }
  // ---- take-off reconstruction (review round 3, M3): an aircraft on the ground (holding, lined up, taxiing, or silent at its
  // last position - the continuation anchor) whose next fix is airborne took off unheard. The take-off is drawn on the runway
  // that first airborne fix is consistent with (departureRunway): taxi to the line-up point, a roll along the centreline at the
  // type's mean take-off acceleration (speedsOf accTO = VR^2 / 2 x ground roll), lift-off at VR inside the runway, a straight
  // climb-out on the runway heading, then a bank-limited join to the airborne track (flightCurve). Every sample is inferred.
  // When the hole is too short for that (a silent aircraft heard again airborne: the display is only lookahead_s behind), no
  // plan is returned and the take-off is hidden until its first airborne fix (transitionFor, the owner's M3 rule) - never a
  // roll that is shorter or faster than the type can do, and (iteration 2) never a climb-out minutes late behind the track.
  planTakeoff(tr, a0, b, dt, t0 = a0.t) { return drain(this.planTakeoffG(tr, a0, b, dt, t0)); }
  * planTakeoffG(tr, a0, b, dt, t0 = a0.t) {
    // (round 4 iteration 2, F2) the line-up rungs, slowest first (LU_RUNGS); the first rung's failure reason is kept for tr.m3Log
    // (a gentle roll - <= 1.3 x the table acceleration, lift-off at VR, no fast taxi - with a quicker line-up is preferred to a harder roll
    // after a slow one: the first pass tries only those options on every rung, the second the whole option ladder)
    // (and when no option has a climb-out within the low-height bank rule, the ladder is run once more with BANK_TOL deg of tolerance:
    // a take-off a runway explains is drawn, not hidden - the owner's M3 rule - with the least implausible turn; counters.climbOutBankTol)
    // (round 6 iteration 2, K8: the ladder re-tried the same options - every gentle one again in the second pass, and with BANK_TOL those that had failed on
    // the speed, not the bank; _tkMemo keeps what failed and why. One plan took up to 12 s - the page stood still. Same plans, by the 10-Hz tracks)
    let P = null, why0 = null; this._tkMemo = new Map(); this._fcMemo = null;
    // (round 6 iteration 2: and once more with 1.5 deg on top - the fitted heights of the first airborne fix lie up to ~40 ft lower than its report, so the same
    // turn comes a little lower: a touch-and-go that had just fitted fell to the forced ladder, a stop-and-roll and a 35-deg turn)
    for (const tol of [0, BANK_TOL, BANK_TOL + 1.5]) { if (P) break; this._bankTol = tol;
      for (const gentle of [true, false]) for (let g = 0; g < LU_RUNGS.length && !P; g++) { this._luRung = g; P = yield* this.planTakeoff1(tr, a0, b, dt, t0, gentle); if (!P && g === 0 && !gentle && !tol) why0 = this._why; if (P) P.lineup = LU_RUNGS[g]; }
      if (P && tol) this.counters.climbOutBankTol = (this.counters.climbOutBankTol || 0) + 1; }
    this._bankTol = 0; this._luRung = 0; this._tkMemo = null;
    if (!P) this._why = why0; else if (P.lineup !== LU_RUNGS[0]) this.counters.lineupFaster = (this.counters.lineupFaster || 0) + 1;
    return P;
  }
  // (a generator: it yields after every lift-off time it tries, so prebuild() can build the plan in slices of a few ms)
  * planTakeoff1(tr, a0, b, dt, t0 = a0.t, gentle = false) {
    const T = tr.dims, SP = this.spd(tr), VR = SP.vr;
    const ep = this.startPt(tr, a0); const a = ep[0] === a0.px && ep[1] === a0.pz ? a0 : { ...a0, px: ep[0], pz: ep[1] };
    const D = this.departureRunway(tr, a, b); if (!D) return this.why(1);
    const { r, sgn } = D, dirR = [r.dir[0] * sgn, r.dir[1] * sgn], hR = bearR(dirR[0], dirR[1]);
    const onAx = (p) => { const px = p[0] - r.origin[0], pz = p[1] - r.origin[1]; return [px * r.dir[0] + pz * r.dir[1], px * r.right[0] + pz * r.right[1]]; };
    const [pa, acA] = onAx([a.px, a.pz]);
    const left = (al) => sgn > 0 ? r.length - al : al;              // runway ahead of an along position
    const need = SP.roll * 1.1 + 40;                               // runway needed from the line-up point [inf: 10 % + 40 m margin]
    const vAlong = a.gsm > 0.5 ? a.gsm * Math.cos(a.dir - hR) : 0;
    const onR = Math.abs(acA) <= r.halfWidth + 6 && pa >= -5 && pa <= r.length + 5;
    let alE, taxi = null, v0 = 0, tPiv = 0, rolling = false;
    const justDown = (() => { const i = tr.fx.findIndex(q => q.t === a0.t); for (let k = i; k >= 0 && a0.t - tr.fx[k].t <= 4000; k--) if (!tr.fx[k].ground) return true; return false; })();
    // rolling start (touch-and-go / seen mid-roll). (iteration 2 of review round 3, F1: an aircraft rolling at >= 0.9 VR is never
    // stopped, turned round and launched again - it lifts off on the runway it is on, ahead of it, at its own speed, as long as
    // it can still reach VR at 1.3 x the table acceleration >= 30 m before the end; the case-A C152, 64 kt and 112 m before
    // the 28R end, was braked to 1 kt, back-taxied 740 m and launched a second time) [inf]
    if (onR && vAlong > 3 && (left(pa) > SP.roll * 0.5 + 40 || (vAlong >= 0.9 * VR && left(pa) >= this.dToVR(SP, vAlong) + 30))) { alE = clamp(pa, 0, r.length); v0 = Math.min(vAlong, VR); rolling = true; }
    else if (onR && a.gsm < 1.5 && left(pa) >= need) {
      // standing on the runway (lined up / holding in position): pivot onto the centreline heading if needed, then roll from rest
      alE = clamp(pa, 0, r.length); const hA = a.hdReal ? a.hd : a.hd ?? a.dir; const turnA = hA != null ? Math.abs(wrapPi(hR - hA)) : 0;
      if (turnA > 20 * D2R) tPiv = turnA / (LIM.wPivot * D2R) + 1.5;
    } else {
      // taxi to a line-up point with enough runway ahead (the runway end or an intersection ahead of the aircraft)
      const C = this.entryCands(tr, a, r, sgn, hR, clamp(pa, 0, r.length)).filter(c => left(c.alE) >= need);
      if (!C.length) return this.why(3);
      C.sort((p, q) => p.taxi.P.tmin - q.taxi.P.tmin); taxi = C[0].taxi; alE = C[0].alE; v0 = 3;
      const hA = a.hdReal ? a.hd : a.hd ?? a.dir;
      if (a.gsm < 0.5 && hA != null && taxi.R.pts.length > 1) { const q = polyAt(taxi.R, Math.min(8, taxi.R.len)); const turnA = Math.abs(wrapPi(bearR(q.x - taxi.R.pts[0][0], q.z - taxi.R.pts[0][1]) - hA)); if (turnA > 45 * D2R) tPiv = turnA / (LIM.wPivot * D2R) + 1.5; }
    }
    // ---- timing (iteration 2 of review round 3, F1): planned BACKWARDS from the first airborne fix b. The late join of round 3
    // (a climb-out that could not reach b pursued the track for up to 4 min, kilometres behind its reports) is gone. For each
    // ground option, in this order: the table acceleration, then 1.15 x and 1.3 x (a lighter aircraft rolls shorter [inf: C172S
    // POH ~0.7 x the ground roll at 2,200 vs 2,550 lb, recalled; SF50 AFM 1,483 ft at 5,000 lb -20 C vs 2,036 ft at 6,000 lb ISA
    // = 1.37 x]); the straight climb-out of 400 m (jets 800 m), then 250 m and 150 m (an early crosswind turn); last, a faster taxi
    // (TAXI_V_FAST) with a climb-out at up to 1.3 x the reported speed - the earliest lift-off (no wait) is tried first, and the
    // climb-out must then reach b at <= kMax x its reported speed (takeoffAir). Spare time is spent on the ground, as long as
    // the climb-out still flies no faster than reported: lined up and waiting <= 30 s, the rest in the taxi (standing on the
    // runway: waiting there; rolling: none). No option fits -> null: transitionFor hides the take-off (the owner's M3 rule -
    // hidden from its last ground position until the first airborne fix, drawn there at its reported height) [inf: all values]
    const budget = (b.t - t0) / 1000, keepDef = T.cls === 'jet' ? 800 : 400, E = this.axisPt(r, alE);
    // (1.6 x: the class table is one row per class - an RV-4 rolls far shorter than a PA-28 - and wind is not modelled: a 12-kt
    // headwind shortens a 55-kt ground roll to ~0.6 x [inf: ground roll ~ (1 - Vw / VLOF)^1.85, recalled]. Used only when the
    // data leave no other way)
    // (2.0 x, last: a bizjet reported at 148 kt 44 ft up 824 m from its line-up point - ADS-B position latency of 1-2 s, i.e.
    // 75-150 m at that speed, is not modelled either) [inf]
    const OPTS = [[1, keepDef, 1.2, 0], [1.15, keepDef, 1.2, 0], [1.3, keepDef, 1.2, 0], [1, 250, 1.2, 0], [1.3, 250, 1.2, 0], [1.3, 150, 1.2, 0], [1.6, 150, 1.2, 0], [1.6, 150, 1.3, 1], [2.0, 150, 1.3, 1]];
    // (round 5, decision (e)) a forced take-off from a taxi / hold may also roll at the class's roll limit and fly up to FORCE_KMAX x the reported speed
    // (round 5 iteration 2, G4: up to the TYPE's limit rollLimOf, not the class's; every rung above it is skipped below)
    if (this._forceAny) { const fMax = rollLimOf(T) / Math.max(0.3, SP.accTO); if (fMax > 2.0) OPTS.push([fMax, 150, FORCE_KMAX, 1]); OPTS.push([Math.min(2.0, fMax), 150, FORCE_KMAX, 1]); }
    // the first airborne fix on the climb-out (aligned within 45 deg, <= 150 m beside the extended centreline): the lift-off must
    // lie BEFORE it, by at least the distance to climb to its height at twice the type's climb rate + 30 m (a heavy jet's
    // table roll ended past such a fix - the body flew on and the plan turned back to the fix behind it) [inf]
    const bAl = (b.px - r.origin[0]) * r.dir[0] + (b.pz - r.origin[1]) * r.dir[1], bAc = (b.px - r.origin[0]) * r.right[0] + (b.pz - r.origin[1]) * r.right[1];
    const bOnCl = Math.abs(bAc) <= 150 && Math.abs(wrapPi((b.trk != null ? b.trk * D2R : b.dir) - hR)) < 45 * D2R;
    const bH = Math.max(0, b.y - this.groundY(b.px, b.pz));
    // (a fix that is already much faster than VR, low on the climb-out: the roll may run on to 1.2 x VR before the wheels leave)
    const vTops = [VR]; if (bOnCl && bH < 100 && (b.gsm || 0) > 1.1 * VR) vTops.push(Math.min(1.2 * VR, b.gsm));
    let pick = null, forced = null; const pool = [];
    for (const [f, keep, kMax, fast] of OPTS) for (const VT of vTops) {
      if (pick) break;
      if (gentle && (f > 1.3 || fast || VT !== VR)) continue;
      if (this._forceTO && !this._forceAny && (fast || f > 1.3 || !rolling)) continue;
      if (this._forceTO && SP.accTO * f > rollLimOf(T) * 1.001) continue;
      // (round 10: no harder than the body can follow: at 2.0 x a light single's plan rolled at 3.1 m/s2, the body at 2.5, and it left the ground at 0.8 x the speed of the plan)
      if (f > 1 && SP.accTO * f > (LIM.rollAcc[T.cls] || 2.5) * 1.02) continue;
      const ACC = SP.accTO * f, DEC = 1.5;   // DEC: the roll-out braking of a touch-and-go that has time to spare [inf]
      const tx = taxi && fast ? (this.profiled(tr, taxi.R.pts, 1e-3, a, null, 'taxi', true, { v1: 3, taxiV: TAXI_V_FAST, lineup: true }) || taxi) : taxi;
      const vE = taxi ? 3 : v0;
      // the roll as parts [{v0, acc, dt}]: from v up to VR at ACC; a rolling start with W s to spare first slows down (DEC, to >=
      // half its speed) and holds that speed, then accelerates - the touch-and-go roll-out (a TF19 at 44 kt whose climb-out would
      // otherwise have been flown at 43 kt, below its minimum speed)
      const rollOf = (v, W = 0) => { const q = Math.min(v, VT); let parts;
        if (W > 0.01 && rolling) { const c = 1 / DEC + 1 / ACC, dv = Math.min(W / c, 0.5 * q), vm = q - dv, hold = W - dv * c;
          parts = [{ v0: q, acc: -DEC, dt: dv / DEC }, { v0: vm, acc: 0, dt: hold }, { v0: vm, acc: ACC, dt: (VT - vm) / ACC }]; }
        else parts = [{ v0: q, acc: ACC, dt: (VT - q) / ACC }];
        parts = parts.filter(p => p.dt > 0.01); let s0 = 0, tR = 0; for (const p of parts) { p.s0 = s0; s0 += p.v0 * p.dt + 0.5 * p.acc * p.dt * p.dt; tR += p.dt; }
        return { tR, dR: s0, parts }; };
      const R0 = rollOf(vE); if (left(alE + sgn * R0.dR) < 30) continue;              // lift-off >= 30 m before the runway end
      const Tg = tPiv + (tx ? tx.P.tmin : 0) + R0.tR; if (Tg > budget - 2) continue;
      const Wmax = budget - Tg - 2;
      // (from rest: standing on the runway, or a taxi that has the time to stop on the line-up point - it then rolls from 0)
      const fromRest = (W) => !rolling && (!taxi || (W >= 3 / ACC + 1.5 && left(alE + sgn * VT * VT / (2 * ACC)) >= 30));
      const evalW = (W) => { const rest = fromRest(W), R = rest ? rollOf(0) : rolling ? rollOf(v0, W) : R0, alLO = alE + sgn * R.dR, LO = this.axisPt(r, alLO);
        if (left(alLO) < 30) return null;
        // (round 4 iteration 2, F5: a rolling start that slows and rolls on is on the ground at >= SLOW_FAST_K x VR for <= SLOW_FAST_S)
        if (rolling && W > 0.01 && fastPartsS(R.parts, SLOW_FAST_K * SP.vr) > SLOW_FAST_S) { this._taWhy = 'slow75'; return null; }
        if (bOnCl && (bAl - alLO) * sgn < 30 + bH / (2 * SP.climb) * VT) return null;
        // (the climb-out starts at the speed the roll ended at: a rolling start already above VR lifts off at its own speed; after
        // lift-off it accelerates no harder than it rolled, <= 2.5 m/s2 - case S gained 24 kt in 6 s right after lift-off)
        const air = { LO, dirR, vLO: rolling && W < 0.01 ? Math.max(VT, Math.min(vAlong, 1.3 * VR)) : VT, gyLO: this.groundY(LO[0], LO[1]), tL: t0 + (Tg + W) * 1000, ini: keep, keep, climb: SP.climb, accA: Math.min(2.5, Math.max(1.0, Math.min(ACC, AIR_ACC_K * SP.accTO))) };
        // (round 6 iteration 2, K8: a plan that must fit the limits (forcedFits) cannot, whatever its path: the climb, or the straight line at 1.5 x the reported speed)
        if (this._forceTO && this._forceAny) { const Dq = (b.t - air.tL) / 1000, vq = Math.max(FORCE_KMAX * Math.max(b.gsm || 0, 0.8 * air.vLO), air.vLO); if (Dq > 1.5 && ((b.y - air.gyLO) / Dq > (LIM.airVs[T.cls] || LIM.airVs.default) || 0.998 * Math.hypot(b.px - LO[0], b.pz - LO[1]) / Dq > vq)) return null; }
        if (this._forceTO) { const S = this.takeoffAir(tr, air, b, true, kMax); return S ? { W, S, rest, R, alLO, air, cost: this.forceCost(tr, S, air, b, kMax) } : null; }
        const S = this.takeoffAir(tr, air, b, false, kMax); return S ? { W, S, rest, R, alLO, air } : null; };
      const MK = !this._forceTO && this._tkMemo, mk = MK ? [this._luRung, f, keep, kMax, fast, VT].join('|') : null, was = MK && MK.get(mk);
      if (was && (!was.low || was.tol === this._bankTol)) continue;
      const N = Wmax > 0.5 ? 12 : 0, why = []; let C = [], low = false;
      const tryW = (W) => { this._taWhy = this._taCls = null; const q = evalW(W); if (!q && !/^(fast|slow)$/.test(this._taCls || '')) low = true; return q; };
      for (let j = 0; j <= N; j++) { const q = tryW(N ? Wmax * j / N : 0); why.push(q ? 'ok' : this._taCls); yield; if (q) C.push(q); else if (this.debugPlan > 1) console.log('    W', +(Wmax * j / N).toFixed(1), this._taWhy); }
      // (round 4 iteration 2) none on the 12-step grid: the window between a climb-out flown too slowly (an early lift-off) and one that
      // must accelerate too hard (a late one) can be narrower than a step - case S fitted at ~4.3 s and failed at 3.7 / 4.7 s; the grid
      // is refined twice (24, 48 steps) before the rung is given up
      // (K8: not between two neighbours that are both too fast, or both too slow - the needed speed only rises with a later lift-off)
      for (let rf = 2; !C.length && N && rf <= 4; rf *= 2) for (let j = 0; j < N * rf; j += 2) { const i = Math.floor((j + 1) / rf); if (why[i] && why[i] === why[i + 1] && /^(fast|slow)$/.test(why[i])) continue; const q = tryW(Wmax * (j + 1) / (N * rf)); if (q) C.push(q); yield; }
      if (MK && !C.length) MK.set(mk, { low, tol: this._bankTol });
      // (round 7, N6) a touch-and-go heard on the ground right after its last airborne report (<= 4 s) rolls for >= TG_ROLL_S where a climb-out from there fits: a light single with two
      // ground reports at 62 kt was lifted off again at once, drawn 2-4 ft up over the runway and 'Climbing out'
      if (rolling && justDown) { const q = C.filter(c => c.W >= TG_ROLL_S); if (q.length) C = q; else if (Wmax > TG_ROLL_S) { const w = tryW(TG_ROLL_S); if (w) C = [w]; } }
      if (this.debugPlan) console.log('  opt', f, keep, kMax, fast, +VT.toFixed(1), 'Tg', +Tg.toFixed(1), 'Wmax', +Wmax.toFixed(1), 'fits', C.length, C.length ? C.map(q => +q.S.k.toFixed(2)).join('/') : this._taWhy);
      if (!C.length) continue;
      // (round 4 iteration 3, F2) forced: the smallest excess over the limits, over the options below
      // (round 5 iteration 2, G4) decision (e): among the lift-off times / options whose plan is within the limits (forcedFits), the SLOWEST
      // roll, then the lowest cost - case J's plan stood lined up 8 s and then rolled at the class limit; a plan that rolls slower and waits
      // less is preferred. None within the limits: the lowest cost, as before (forcedOk then rejects it: M3)
      if (this._forceTO) for (const q of C) pool.push({ ...q, ACC, tx, f, keep, kMax, fast, VT });
      if (this._forceTO && this._forceAny) { for (const q of C) { q.fit = this.forcedFits(tr, q.S, ACC, b); q.acc = ACC; }
        const better = (x, y) => !y || (x.fit && !y.fit) || (x.fit === y.fit && (x.fit ? (x.acc < y.acc - 1e-6 || (Math.abs(x.acc - y.acc) <= 1e-6 && x.cost < y.cost - 1e-6)) : x.cost < y.cost - 1e-6));
        for (const q of C) if (better(q, forced)) forced = { ...q, ACC, tx, f, keep, kMax, fast, VT }; continue; }
      if (this._forceTO) { const q = C.reduce((m, x) => x.cost < m.cost ? x : m); if (!forced || q.cost < forced.cost - 1e-6) forced = { ...q, ACC, tx, f, keep, kMax, fast, VT }; continue; }
      // the latest lift-off whose climb-out flies no faster than reported (k <= 1); none: the earliest that fits
      const slow = C.filter(q => q.S.k <= 1.0); let P0 = slow.length ? slow[slow.length - 1] : C[0];
      if (slow.length && N) { let lo = P0.W, hi = Math.min(Wmax, P0.W + Wmax / N); for (let it = 0; it < 6; it++) { const m = (lo + hi) / 2, q = evalW(m); if (q && q.S.k <= 1.0) { lo = m; P0 = q; } else hi = m; } }
      pick = { ...P0, ACC, tx, f, keep, kMax, fast, VT };
    }
    if (this.debugPlan) console.log('planTakeoff', JSON.stringify({ rw: r.id, sgn, cost: +D.cost.toFixed(2), rolling, alE: +alE.toFixed(0), v0: +v0.toFixed(1), tPiv, taxi: taxi ? +taxi.P.tmin.toFixed(1) : null, budget: +budget.toFixed(1), pick: pick ? { f: pick.f, keep: pick.keep, fast: pick.fast, VT: +pick.VT.toFixed(1), W: +pick.W.toFixed(1), k: +pick.S.k.toFixed(2) } : null }));
    // (round 6, H2 / H3) the climb-out about to be drawn turns onto its fix one way where that fits (easeJoin); a forced one that does not is replaced by
    // another lift-off time that does, among the 8 cheapest within 1.5 of its cost and no faster a roll
    if (this._forceTO && forced && this.segOvershoot(forced.S) > 3) { const near = pool.filter(q => q.cost <= forced.cost + 1.5 && q.ACC <= forced.ACC + 1e-6 && (!this._forceAny || !forced.fit || this.forcedFits(tr, q.S, q.ACC, b))).sort((x, y) => x.cost - y.cost).filter((q, k, Q) => !Q.slice(0, k).some(p => Math.abs(p.air.tL - q.air.tL) < 150 && Math.abs(p.ACC - q.ACC) < 0.01)).slice(0, 8);
      if (this.debugPlan) console.log('ease pool', JSON.stringify(near.map(q => [+q.W.toFixed(1), +q.cost.toFixed(2), +q.ACC.toFixed(2), +q.air.tL / 1000 % 10000, +q.S.k.toFixed(2)])), 'forced', forced.cost, forced.ACC, 'pool', pool.length);
      for (const q of near) { yield; const E = this.easeJoin(tr, q.S, q.air, b, FORCE_KMAX, true); if (E && (!this._forceAny || !forced.fit || this.forcedFits(tr, E, q.ACC, b))) { forced = { ...q, fit: forced.fit, S: E }; break; } } }
    if (!this._forceTO && pick) { const E = this.easeJoin(tr, pick.S, pick.air, b, pick.kMax); if (E) pick = { ...pick, S: E }; }
    if (this._forceTO) { pick = forced; this._forceCost = forced ? forced.cost : null; }
    if (!pick) return this.why(11);
    const { W, rest, R, alLO, S, ACC } = pick; let tx = pick.tx;
    const segs = []; let t = t0, wait = 0, tTx = tx ? tx.P.tmin : 0;
    if (rest && taxi) { const s2 = W - 3 / ACC; wait = Math.min(30, s2); tTx += s2 - wait; }
    else if (taxi) tTx += W;
    else if (!rolling) wait = W;
    // (round 4: a taxi that stops on the line-up point to wait there ends AT REST - it ended at 3 m/s into the wait, and the body of
    // case S stood still from 5.6 kt in one frame; the time to stop comes out of the wait)
    // (round 4 iteration 3: after the plan's own pivot wait (tPiv) the taxi starts with the nose already on the path - no second pivot
    // dwell in the profile: a weekend single stood 8 s 'Stopped' after its pivot at the run-up area)
    // (round 5, V5: and the profile's spare time, which profilePath spends as a stop at the start of a taxi from rest, is spent BEFORE the
    // pivot wait - the aircraft stands where it is (its own heading, the fix's label: run-up / holding short), then turns and taxis off
    // without stopping again: case W1 still stood 9.6 s 'Stopped' between its pivot and the taxi)
    let tPre = 0; const oT = tx ? { v1: wait > 0.05 ? 0 : 3, lineup: true, ...(pick.fast ? { taxiV: TAXI_V_FAST } : {}), ...(tPiv > 0 ? { h0: null } : {}) } : null;
    if (tx) { if (oT.v1 === 0) { const G0 = this.profiled(tr, tx.R.pts, 1e-3, a, null, 'taxi', true, oT); if (G0 && G0.P.tmin > tTx) { const d = Math.min(wait, G0.P.tmin - tTx); tTx += d; wait -= d; } }
      tx = this.profiled(tr, tx.R.pts, Math.max(1e-3, tTx), a, null, 'taxi', true, oT);
      if (tPiv > 0 && tx && tx.P.stop && tx.P.stop.i === 0 && tx.P.stop.dur > 0.3) { const tx2 = this.profiled(tr, tx.R.pts, Math.max(1e-3, tTx - tx.P.stop.dur), a, null, 'taxi', true, oT);
        if (tx2 && !(tx2.P.stop && tx2.P.stop.dur > 0.3)) { tPre = tTx - Math.max(1e-3, tTx - tx.P.stop.dur); tTx -= tPre; tx = tx2; this.counters.takeoffPreWait = (this.counters.takeoffPreWait || 0) + 1; } } }
    const phA = ['runup', 'hold_short'].includes(a0.ph) ? a0.ph : undefined;
    // (round 7 iteration 2, Q1: the turn at the start takes its time from the wait before it: TUG_W where there is enough)
    let pivW = null; if (tPiv > 0 && taxi) { const dH = (tPiv - 1.5) * LIM.wPivot, d = clamp(dH / TUG_W + TUG_W / TUG_ACC + 3 - tPiv, 0, tPre); tPre -= d; tPiv += d; pivW = Math.max(TUG_W, dH / Math.max(1, tPiv - 1.5)); }
    if (tPre > 0) { const c0 = tr.ctl, hS = c0 && c0.ground && Math.abs(c0.v) < 0.5 ? c0.psi : (a.hdReal ? a.hd : a.hd ?? a.dir); const t1 = t + tPre * 1000; segs.push({ kind: 'wait', t0: t, t1, x: a.px, z: a.pz, hd: hS, ph: phA, preHd: true }); t = t1; }
    if (tPiv > 0) { const t1 = t + tPiv * 1000; segs.push({ kind: 'wait', t0: t, t1, x: taxi ? a.px : E[0], z: taxi ? a.pz : E[1], hd: taxi ? bearR(taxi.R.pts[Math.min(1, taxi.R.pts.length - 1)][0] - taxi.R.pts[0][0], taxi.R.pts[Math.min(1, taxi.R.pts.length - 1)][1] - taxi.R.pts[0][1]) : hR, ph: taxi ? phA : undefined, pivW }); t = t1; }
    if (tx) { const t1 = t + tTx * 1000; segs.push({ kind: 'prof', t0: t, t1, G: tx }); t = t1; }
    if (wait > 0.05) { const t1 = t + wait * 1000; segs.push({ kind: 'wait', t0: t, t1, x: E[0], z: E[1], hd: hR }); t = t1; }
    // (round 4 iteration 3, F1) a ROLLING start begins where the body is - the fix beside the centreline (GNSS 0.2-2 m) - and merges onto
    // the axis over max(40 m, 3 s) of the roll: the target used to step onto the axis at once and the body yawed 6.7 deg/s at 42 kt
    const mergeAl = alE + sgn * Math.max(40, 3 * Math.max(v0, 5)), mergeOk = rolling && Math.abs(acA) > 0.2 && Math.abs(acA) < r.halfWidth + 6 && (alLO - mergeAl) * sgn > 5;
    const RP = mergeOk ? polyOf([[a.px, a.pz], this.axisPt(r, mergeAl), this.axisPt(r, alLO + sgn * 1)]) : polyOf([E, this.axisPt(r, alLO + sgn * 1)]), v0r = rest ? 0 : null;
    for (const q of R.parts) { const t1 = t + q.dt * 1000; segs.push({ kind: 'roll', t0: t, t1, R: RP, s0: q.s0, v0: v0r ?? q.v0, acc: q.acc, takeoff: q.acc > 0, landing: q.acc < 0 }); t = t1; }
    S.t0 = t; segs.push(S);
    if (pick.f > 1 || pick.keep < keepDef || pick.fast || (rolling && W > 0.01)) this.counters.takeoffCompressed = (this.counters.takeoffCompressed || 0) + 1;
    return { segs, kind: 'takeoff', rwy: r.id, end: sgn > 0 ? r.id.split('/')[0] : r.id.split('/')[1], rolling, t0, t1: b.t, recon: true, roll: R.dR, alLO, alE, rLen: r.length, sgn, acc: ACC, k: S.k };
  }
  // (round 4 iteration 3, F2) the least implausible take-off of an aircraft already rolling on a runway (>= FORCE_V, aligned) whose
  // planTakeoff found nothing within the limits: planTakeoff1 in forced mode - every lift-off time on the option grid (table and 1.3 x
  // table acceleration, the 150-m straight climb-out) is flown (takeoffAir force) and scored by its excess over the limits:
  // bank above the low-height rule (per 10 deg), acceleration above the air limit (per 0.5 m/s2), the climb-out speed off 0.75-1.2 x the
  // reported one (per 0.2), the climb above twice the type's rate (per 2 m/s); the smallest score is drawn (all samples inferred,
  // provisional). null when the aircraft is not rolling on a runway [inf: weights]
  // (round 5, decision (e), docs/PLAN.md 6b) a recorded pack (display >= REC_LOOK_S behind the recording: replay / snapshot, 120-s lookahead)
  // also forces the take-off of an aircraft that was NOT yet rolling - taxiing, holding or standing when it fell silent: taxi onto the runway
  // (up to TAXI_V_FAST, the fastest line-up rung), line up, roll (up to the class's roll limit LIM.rollAcc), lift off and join the first
  // airborne fix - when the least implausible such plan stays within the physical limits (forcedOk); only when none does is it hidden with
  // the 1.5-s fade (M3). Live mode (adaptive delay) keeps M3
  recorded() { return !this.adaptDelay && this.delay >= REC_LOOK_S * 1000; }
  forcedOk(tr, P) {
    const S = P && P.segs[P.segs.length - 1]; if (!S || S.kind !== 'air') return false;
    const D = (S.t1 - S.t0) / 1000, gy = this.groundY(S.C.at(0).x, S.C.at(0).z), vsMax = LIM.airVs[tr.dims.cls] || LIM.airVs.default;
    return this.segBankExcess(S, gy, forcedBankLim) <= 0.5 && S.k <= FORCE_KMAX && S.k >= 0.7 && (S.y1 - S.y0) / Math.max(1, D) <= vsMax && P.acc <= rollLimOf(tr.dims) * 1.001;
  }
  // (round 5 iteration 2, G4) the same test on a candidate climb-out S (its t0 not yet set: from the lift-off time air.tL) and roll ACC
  forcedFits(tr, S, ACC, b) {
    if (!S || !S.C) return false;
    const D = (b.t - (S.t0 ?? S.tL ?? b.t - 1000)) / 1000, gy = this.groundY(S.C.at(0).x, S.C.at(0).z), vsMax = LIM.airVs[tr.dims.cls] || LIM.airVs.default;
    return this.segBankExcess(S, gy, forcedBankLim) <= 0.5 && S.k <= FORCE_KMAX && S.k >= 0.7 && (S.y1 - S.y0) / Math.max(1, D) <= vsMax && ACC <= rollLimOf(tr.dims) * 1.001;
  }
  planTakeoffForced(tr, a, b, dt) { return drain(this.planTakeoffForcedG(tr, a, b, dt)); }
  * planTakeoffForcedG(tr, a, b, dt) {
    if (!tr.dims || tr.dims.cls === 'heli' || tr.vehicle) return null;
    const U = this.runwayAt(a.px, a.pz, 3), hR = U ? bearR(U.r.dir[0], U.r.dir[1]) : 0;
    const rolling = (a.gsm || 0) >= FORCE_V && !!U && Math.abs(Math.cos(a.dir - hR)) >= Math.cos(20 * D2R);
    if (!rolling && !this.recorded()) return null;
    this._forceTO = true; this._forceAny = !rolling; this._fcMemo = null; let P = null, cost = null;
    try { if (rolling) { P = yield* this.planTakeoff1(tr, a, b, dt, a.t, false); cost = this._forceCost; }
      // (round 9: and where the take-off would be hidden, once more with a climbing turn that begins sooner after the lift-off, takeoffAirForced)
      else for (const early of [false, true]) { if (P) break; this._early = early; this._fcMemo = null; for (const g of [2, 3, 4]) { this._luRung = g; const Q = yield* this.planTakeoff1(tr, a, b, dt, a.t, false);
        if (Q && this.forcedOk(tr, Q) && (!P || this._forceCost < cost)) { P = Q; cost = this._forceCost; if (LU_RUNGS[g]) P.lineup = LU_RUNGS[g]; } } } }
    finally { this._forceTO = false; this._forceAny = false; this._early = false; this._luRung = 0; }
    if (!rolling && !P) this.counters.takeoffForcedNoFit = (this.counters.takeoffForcedNoFit || 0) + 1;
    if (P) { P.forced = cost; P.forcedPlan = true; P.forcedAny = !rolling; if (P.segs[P.segs.length - 1].early) this.counters.forcedEarly = (this.counters.forcedEarly || 0) + 1; this.counters.takeoffForcedCost = Math.max(this.counters.takeoffForcedCost || 0, +(cost || 0).toFixed(2)); if (!rolling) this.counters.takeoffForcedAny = (this.counters.takeoffForcedAny || 0) + 1; }
    return P;
  }
  forceCost(tr, S, air, b, kMax) {
    // (round 5, V6) the bank against the forced climb-out rule (forcedBankLim: 15 -> 20 deg below 300 ft), per 2 deg - the forced plans of
    // iteration 3 turned crosswind at 25-31 deg at 146-220 ft
    const gy = air.gyLO, bank = Math.max(0, this.segBankExcess(S, gy, forcedBankLim)) * 5, aLim = (air.accA ?? 1.2) * 1.02 + 0.02, acc = Math.max(0, Math.max(Math.abs(S.C.a1 || 0), Math.abs(S.C.a2 || 0)) - aLim);
    const k = S.k, kE = k > kMax ? k - kMax : k < 0.75 ? 0.75 - k : 0, D = (S.t1 - S.t0) / 1000, vsMax = Math.max(2 * (air.climb || 3), 1.25 * (b.vsm || 0)), vsE = Math.max(0, (S.y1 - S.y0) / Math.max(1, D) - vsMax);
    // (round 6 iteration 2, K5) and, lightly, the drawn bank over 8 deg below 100 ft: of two plans within the rule the one that turns higher up
    const low = Math.max(0, this.segLowBankDrawn(S, gy, () => 8, 100));
    // (round 9: and of an early turn (takeoffAirForced) the speeds that lie nearest to the reported one - at 0.75 x it the body had to gain 24 kt after its first airborne report)
    return bank / 10 + acc / 0.5 + kE / 0.2 + vsE / 2 + low / 40 + (S.early ? 2 * Math.abs(1 - k) : 0);
  }
  // the distance to reach VR from v at 1.3 x the table take-off acceleration (the shortest roll the plans allow) [inf]
  dToVR(SP, v) { return Math.max(0, (SP.vr * SP.vr - v * v) / (2 * 1.3 * SP.accTO)); }
  // the climb-out from the lift-off point to an airborne fix c over [air.tL, c.t]: straight on the runway heading first (air.ini),
  // then a bank-limited join; the height climbs monotonically from the runway to c's (at most the type's climb rate at the
  // start) -> an air segment, or null when it would need more than 1.2 x / less than 0.75 x the reported speeds [inf]
  takeoffAir(tr, air, c, force = false, kMax = 1.2) {
    // (K5: a climb-out kept straight to the higher of CLIMB_LEVELS_FT that then fails a limit is tried with the lower one, as before)
    this._mi = 0; const S = this.takeoffAir1(tr, air, c, force, kMax); if (S || force || this._mi !== 1 || air._lv) return S;
    return this.takeoffAir1(tr, { ...air, _lv: CLIMB_LEVELS_FT.slice(1) }, c, force, kMax);
  }
  takeoffAir1(tr, air, c, force = false, kMax = 1.2) {
    const D = (c.t - air.tL) / 1000; if (!(D > 1.5)) return null;
    const sc = Math.max(1, Math.hypot(c.vx, c.vz)), dC = [c.vx / sc, c.vz / sc], vc = Math.max(c.gsm || 0, 0.8 * air.vLO);
    const dist = Math.hypot(c.px - air.LO[0], c.pz - air.LO[1]), ini = Math.max(0, Math.min(air.ini - (air.flown || 0), 0.5 * dist));
    const keep = Math.max(0, (air.keep ?? (tr.dims && tr.dims.cls === 'jet' ? 800 : 400)) - (air.flown || 0));
    // (round 6 iteration 2, K8: too late for even the straight line - the farthest it gets in D from vLO to vc at the acceleration and speed limits the
    // checks below apply - before any path is built)
    if (!force) { const aM = (air.accA ?? 1.2) * 1.02 + 0.02, vT = Math.max(kMax * vc, air.vLO, vc), v2 = Math.min(vT, (aM * D + air.vLO + vc) / 2);
      if (v2 >= Math.max(air.vLO, vc)) { const t1 = (v2 - air.vLO) / aM, t2 = (v2 - vc) / aM, far = 0.5 * (air.vLO + v2) * t1 + v2 * Math.max(0, D - t1 - t2) + 0.5 * (v2 + vc) * t2; if (0.998 * dist > far + 1) { this._taWhy = 'far'; this._taCls = 'fast'; return null; } } }
    // (the path is sized for the climb speed at both ends - the re-timing below adds the acceleration from the lift-off speed;
    // sized for a linear VR -> vc profile it came out short and was flown below the minimum flying speed)
    // (round 5, V6: a forced climb-out joins with the gentlest bank of FORCE_BANKS that flies the path at <= 1.3 x the reported speed)
    if (force && !air._rung && !air._turn) return this.takeoffAirForced(tr, air, c, kMax, ini, keep, dist, vc, dC, D);
    // (round 6, H5) the straight the climb-out keeps at least: to ~CLIMB_LEVELS_FT above the lift-off at the climb the plan flies there (the
    // type's climb, or the forced plan's mean climb to the fix), never more than 0.5 x the distance to the fix
    // (K5: with the time the climb itself takes to build up from level, at 1 m/s2 as vTrap does)
    const vsLO = Math.max(1, Math.min((this.spd(tr).climb || 3), Math.max(0.5, (c.y - (air.y ?? air.gyLO)) / D))), minIni = (air._lv || CLIMB_LEVELS_FT).map(h => Math.min(0.5 * dist, Math.max(0, air.vLO * (h * FT / vsLO + vsLO / 2 + 0.5) - (air.flown || 0))));
    const pJ = air._off ? [c.px - dC[1] * air._off, c.pz + dC[0] * air._off] : [c.px, c.pz];   // (easeJoin: m to the right of the fix's track)
    const C0 = air._turn ? climbTurn(air.LO, air.dirR, vc, [c.px, c.pz], dC, vc, D, air._turn, 3 * vc) : air._rung ? this.flightCurve(tr, air.LO, air.dirR, vc, pJ, dC, vc, D, { initial: Math.max(ini, air._rung.e), keepInitial: air._rung.e, banks: [[air._rung.bank, 1]], kOk: 9, minInitial: minIni, ...(air._noRev === true ? {} : { noRev: false }) })
      : this.flightCurve(tr, air.LO, air.dirR, vc, pJ, dC, vc, D, { initial: Math.max(ini, Math.min(keep, 0.7 * dist)), keepInitial: Math.min(keep, 0.7 * dist), minInitial: minIni, ...(force ? { banks: FORCE_BANKS, kOk: 1.3 } : {}), ...(air._noRev === true ? {} : { noRev: false }) });
    if (!C0) return null;
    // (re-timed: after lift-off the aircraft accelerates at <= 1.2 m/s2 from its lift-off speed and then flies the path at one
    // speed vc'; k = vc' / the reported speed at c - the linear VR -> vc profile of the curve made a late, slow start look like a
    // too-long path) [inf: 1.2 m/s2]
    // (round 5, V6) a FORCED climb-out's speed only rises until the join: one whose steady speed is above the fix's ends at that speed (no
    // slowing to the fix's in the last seconds - the hand-over blend, target(), takes the difference out over 5-12 s); a forced homebuilt
    // single ran 49 -> 112 -> 92 -> 117 kt in 46 s. (A plan within the limits keeps its end ramp at <= accA: it flies <= 1.2-1.3 x the
    // reported speed, and a 12-s blend of a 12-kt difference braked a single at 2 m/s2 after the hand-over)
    // (round 10: that end ramp, where it slows down, at CLIMB_DEC as far as the time allows: two climb-outs flown 7 kt over the reported speed lost them in their last 2 s, at 1.5 m/s2, still climbing)
    let C = retimePath(C0, D, air.vLO, air.accA ?? 1.2, vc, !!air._lin, Math.min(air.accA ?? 1.2, CLIMB_DEC)); if (force && !air._lin && !air._end && C.vc > vc + 0.05) { const C2 = retimePath(C0, D, air.vLO, air.accA ?? 1.2, null); if (C2 && isFinite(C2.vc)) C = C2; }
    // (round 5, V6) and one whose steady speed is BELOW its lift-off speed eases down to it at <= FORCE_DEC m/s2 (the pitch-up to the climb
    // speed; a forced light single slowed 62 -> 60 kt at 0.35 m/s2 at 18-39 ft) [inf: 0.2 m/s2]
    // (round 10: with the ramp to the reported speed at its end where the time allows both, else without it as before, but only where its steady speed then stays the lower one, else with the ramp and up to 0.5 m/s2
    // [inf]: one steady speed, 0.1 m/s below its lift-off speed, came out above it without the ramp, and the plan reached the first report 16 kt too slow)
    if (force && !air._lin && C.vc < air.vLO - 0.05) for (const [s1, aM] of [[vc, FORCE_DEC * 1.02], [null, FORCE_DEC * 1.02], [vc, 0.5]]) { const C3 = retimePath(C0, D, air.vLO, air.accA ?? 1.2, s1, false, Math.min(air.accA ?? 1.2, CLIMB_DEC), FORCE_DEC); if (C3 && isFinite(C3.vc) && Math.abs(C3.a1) <= aM && C3.vc <= air.vLO) { C = C3; break; } }
    const k = C.vc / Math.max(1, vc);
    this._taWhy = this._taCls = null;
    if (!force && C.vc < 0.98 * this.spd(tr).vmin) { this._taWhy = 'slow ' + C.vc.toFixed(1); this._taCls = 'slow'; return null; }
    // (iteration 2, F9: the speed must be reachable at that acceleration - a climb-out of 6 s had to gain 27 kt, 2.3-3.6 m/s2 in
    // the air after a 1.55 m/s2 roll; retimePath then shortens the ramp and steepens it. Such a lift-off is too late)
    if (!force && Math.max(Math.abs(C.a1), Math.abs(C.a2)) > (air.accA ?? 1.2) * 1.02 + 0.02) { this._taWhy = 'acc ' + C.a1.toFixed(2) + '/' + C.a2.toFixed(2); this._taCls = C.vc > Math.max(vc, air.vLO) ? 'fast' : C.vc < Math.min(vc, air.vLO) ? 'slow' : null; return null; }
    // the straight climb-out is really there: over the first `keep` metres the path stays within 5 m (+ 3 %) of the runway
    // heading line through the lift-off point (flightCurve may have had to drop it)
    if (!force && keep > 30) { const tK = Math.min(D, Math.min(keep, 0.5 * dist) / Math.max(10, air.vLO)); for (let j = 1; j <= 12; j++) { const q = C.at(tK * j / 12), ax = q.x - air.LO[0], az = q.z - air.LO[1], al = ax * air.dirR[0] + az * air.dirR[1];
      if (Math.abs(ax * air.dirR[1] - az * air.dirR[0]) > 5 + 0.03 * Math.max(0, al) || al < -1) { this._taWhy = 'straight ' + j + ' k ' + k.toFixed(2) + ' len ' + C.len.toFixed(0) + ' dist ' + dist.toFixed(0); return null; } } }
    // (iteration 2, F1: the mean climb from the lift-off to c is at most twice the type's take-off climb rate, or 1.25 x the climb
    // reported at c - an RV-4 lifted off 2.8 s before a fix 75 ft up; the class limit LIM.airVs alone allowed 2,400 ft/min) [inf]
    const y0 = air.y ?? air.gyLO, dy = c.y - y0, vsMax = Math.min(LIM.airVs[tr.dims && tr.dims.cls] || LIM.airVs.default, Math.max(2 * (air.climb || 3), 1.25 * (c.vsm || 0)));
    if (!force && (k > kMax || k < 0.75 || dy / D > vsMax)) { this._taCls = k > kMax ? 'fast' : k < 0.75 ? 'slow' : null; this._taWhy = 'k ' + k.toFixed(2) + ' vs ' + (dy / D).toFixed(1) + ' len ' + C.len.toFixed(0) + ' dist ' + dist.toFixed(0); return null; }
    // (monotone cubic: both end slopes within 3 x the mean climb - Fritsch-Carlson - so the height never dips or overshoots)
    // (iteration 2, F9: the climb starts from level at the wheels - vertical speed 0, built up in the ramp of the profile; it used
    // to start at up to 3 x the mean climb and then had to level off for 3 s at ~57 ft to arrive at the fix's height)
    const sec = Math.max(0, dy) / D, vy0 = Math.min(air.vy ?? 0, 3 * sec), vy1 = clamp(c.vsm ?? sec, 0, 3 * sec);
    const S = { kind: 'air', t0: air.tL, t1: c.t, C, y0, y1: Math.max(c.y, y0), vy0, vy1, k };
    if (!force && !this.climbOutOk(tr, S, air, c)) return null;
    return S;
  }
  // (round 6, H2 / H3) the turn (deg) an air segment flies PAST its end heading before it comes back to it (or away from it at the start)
  segOvershoot(S) {
    const D = (S.t1 - S.t0) / 1000, n = Math.max(24, Math.ceil(D / 0.5)); let p = null, h = 0, mx = 0, mn = 0;
    for (let j = 0; j <= n; j++) { const q = S.C.at(D * j / n), a = Math.atan2(q.vx, -q.vz); if (p != null) { h += wrapPi(a - p); mx = Math.max(mx, h); mn = Math.min(mn, h); } p = a; }
    return (h >= 0 ? mx - h - mn : h - mn + mx) / D2R;
  }
  // (round 6, H2 / H3) a planned climb-out that has no room to turn onto its first airborne fix one way at its radius - it turned 10 deg past the fix's
  // track and back the other way into it, +18 -> -18 -> +8 deg of bank within 5 s at ~500 ft (a forced homebuilt single, a touch-and-go single) - is
  // re-drawn: a turn of the widest radius that goes one way all along, starting a little earlier, at a speed that rises evenly to the fix's (retimePath
  // lin; the 99 -> 117 kt of its last 5 s spread over the climb-out); where that does not fit, a path that ends on the fix's track up to 40 m beside the
  // fix, which the hand-over blend (target()) takes out over up to 12 s at <= 7 deg of bank. It must fly no faster than allowed, bank no more below
  // 300 ft than the low-height rule or than the plan it replaces, <= 30 deg above, and keep the runway heading for its first 8 s; null when
  // nothing fits. Run once, on the plan that is about to be drawn [inf: 3 deg, the rungs, 40 m]
  // (round 10: a plan within the limits keeps the ramp to the reported speed at its end (_end). Drawn anew it lost it, came to the first report 6 kt too fast, and the hand-over blend then flew a light single at 50 kt,
  // below its stall speed, to give the distance back)
  easeJoin(tr, S, air, c, kMax, forced = false) {
    if (!S || !(this.segOvershoot(S) > 3)) return null;
    const lim = forced ? forcedBankLim : (h) => Math.max(bankLimAt(h), CLIMB_BANK_MIN), D = (c.t - air.tL) / 1000, vAvg = 0.5 * (air.vLO + Math.max(c.gsm || 0, 0.8 * air.vLO)), all30 = (Q) => this.segLowBankDrawn(Q, air.gyLO, () => 30, 1e9);
    const hR = bearR(air.dirR[0], air.dirR[1]), dev = (Q, t) => { const q = Q.C.at(Math.min(t, 0.4 * D)); return Math.abs(wrapPi(Math.atan2(q.vx, -q.vz) - hR)) / D2R; }, low0 = Math.max(0.5, this.segLowBankDrawn(S, air.gyLO, lim)), dev0 = Math.max(10, dev(S, 8) + 2);
    const tryIt = (o) => { const S2 = this.takeoffAir(tr, { ...air, _noRev: true, _end: !forced, ...o }, c, true, kMax); if (!S2 || this.segOvershoot(S2) > 3) return null;
      if (S2.k > Math.max(S.k, kMax) + 0.05 || S2.k < 0.75 || dev(S2, 8) > dev0 || this.segLowBankDrawn(S2, air.gyLO, lim) > low0 || all30(S2) > 0.5) return null;
      if (!forced && (Math.max(Math.abs(S2.C.a1 || 0), Math.abs(S2.C.a2 || 0)) > (air.accA ?? 1.2) * 1.02 + 0.02 || S2.C.vc < 0.98 * this.spd(tr).vmin || !this.climbOutOk(tr, S2, air, c))) return null;
      return S2; };
    // (first the same rung, one way)
    { const S2 = S._rg ? tryIt({ _rung: S._rg, _off: 1e-6 }) : forced ? null : tryIt({ _off: 1e-6 }); if (S2) { this.counters.joinOneWay = (this.counters.joinOneWay || 0) + 1; return S2; } }
    // (one radius for both turns, sized for the speeds of the early part of the climb-out; flightCurve sizes its radii at the reported speed and spends the
    // spare time on the runway heading first, so a wider turn starts earlier)
    const vF = Math.max(c.gsm || 0, 0.8 * air.vLO, 20), vE = Math.max(air.vLO, 0.5 * (vAvg + vF) * 0.95); let best = null, bS = Infinity;
    for (const kE of [1.2, 0.6]) for (let b1 = 15; b1 <= 26; b1 += b1 < 20 ? 0.5 : 1) { const r = vE * vE / (GRAV * Math.tan(b1 * D2R));
      const S2 = tryIt({ _rung: { e: vAvg * kE * FORCE_STRAIGHT_S, bank: Math.atan(vF * vF / (GRAV * r)) / D2R }, _off: 1e-6, _lin: true }); if (!S2) continue;
      const sc = Math.max(0, this.segLowBankDrawn(S2, air.gyLO, lim)) + 4 * Math.max(0, this.segLowBankDrawn(S2, air.gyLO, () => 20)) + 0.05 * dev(S2, 10); if (sc < bS) { bS = sc; best = S2; S2.eased = b1; } }
    if (best) { this.counters.joinOneWay = (this.counters.joinOneWay || 0) + 1; return best; }
    for (const m of [8, 16, 25, 40]) for (const sg of [1, -1]) { const S2 = tryIt({ _off: sg * m, _rung: { e: vAvg * 0.6 * FORCE_STRAIGHT_S, bank: 25 } }); if (S2) { S2.off = sg * m; this.counters.joinOffset = (this.counters.joinOffset || 0) + 1; return S2; } }
    this.counters.joinNotEased = (this.counters.joinNotEased || 0) + 1; return null;
  }
  // (round 5, V6) a FORCED climb-out (the least implausible one, drawn because the aircraft was already rolling - or, decision (e), any
  // take-off of a recorded pack): every bank rung of FORCE_BANKS is tried with a straight climb on the runway heading long enough to reach
  // the height at which the forced rule (forcedBankLim) allows that bank before the turn starts (15 deg from the wheels, 20 deg from 300 ft,
  // 30 deg above), and the gentle straight + Hermite join; the cheapest by forceCost - the bank above the rule weighs most - is drawn. The
  // ladder used to stop at its first rung that flew the path at <= 1.3 x the reported speed: the iteration-3 forced plans turned
  // crosswind at 25-31 deg at 146-220 ft [inf: the rungs, 3 s of ramp]
  takeoffAirForced(tr, air, c, kMax, ini, keep, dist, vc, dC, D) {
    const y0 = air.y ?? air.gyLO, vsm = Math.max(0.5, (c.y - y0) / D), vAvg = 0.5 * (air.vLO + vc), base = Math.min(keep, 0.7 * dist);
    const hMin = (b) => (b <= 15 ? 0 : b <= 20 ? 100 + (b - 15) * 40 : 300) * FT;
    // (K8: options that differ only in a straight shorter than the forced one give the same climb-out)
    const mk = [air.tL, c.y, c.vsm, air.LO[0], air.LO[1], air.vLO, air.accA, air.flown || 0, c.t, kMax, base <= Math.min(0.9 * dist, vAvg * FORCE_STRAIGHT_S) ? 0 : base, ini <= Math.min(0.9 * dist, vAvg * FORCE_STRAIGHT_S) ? 0 : ini].join('|'), FM = this._fcMemo && this._fcMemo.c === c ? this._fcMemo : (this._fcMemo = { c, m: new Map() });
    if (FM.m.has(mk)) return FM.m.get(mk);
    const rungs = (noRev) => { let best = null, bestC = Infinity;
      for (const bank of [15, 18, 20, 25, 30]) {
        // (and at least FORCE_STRAIGHT_S of straight climb after the lift-off: a 15-deg rung turned off the runway heading 25 deg within 12 s)
        const e = Math.min(0.9 * dist, Math.max(base, vAvg * (hMin(bank) / vsm + 3), vAvg * FORCE_STRAIGHT_S));
        const S0 = this.takeoffAir(tr, { ...air, _rung: { e, bank }, _noRev: noRev }, c, true, kMax); if (!S0) continue;
        // (a climb front-loaded to turn higher - the fix's vertical speed eased to 1/2 or 0 at the join - was tried and dropped: the level-off
        // before the join and the hand-over back to the fixes' climb drew a light single climbing at 1,080 ft/min on its crosswind leg)
        const cost = this.forceCost(tr, S0, air, c, kMax); if (cost < bestC - 1e-6) { best = S0; bestC = cost; best._rg = { e, bank }; }
        if (bestC <= 1e-6) break;
      }
      return { best, bestC }; };
    // (round 6: chosen on the shortest joins; the plan that is about to be drawn is then turned onto its fix one way where that fits - easeJoin)
    let { best, bestC } = rungs(false); const b0 = best;
    // (round 9, T-004; second pass of planTakeoffForcedG) none of them inside the forced rule: one climbing turn onto the fix (motion.js climbTurn) that begins earlier. The FORCE_STRAIGHT_S of straight climb are this
    // builder's own measure against a turn off the runway heading, not a limit of an aircraft: a take-off in the weekday window was hidden for it, though 15 deg of bank do. What holds in its place:
    // the first 2-12 s run along the runway (axisChord), the turn asks for no more bank than is drawn after a lift-off (liftBankMax: 5 deg at 60 ft, 15 deg at 110 ft), and for EARLY_BANK at the most [inf]
    if (this._early && !(best && this.forcedFits(tr, best, 0, c))) { const eB = (h) => h < LIFT_BANK_FT ? liftBankMax(h) + 0.5 : EARLY_BANK; best = null; bestC = Infinity;
      for (const q of [1, 0.93, 0.86, 0.78, 0.7, 0.6]) { const S0 = this.takeoffAir(tr, { ...air, _turn: q }, c, true, kMax); if (!S0 || !this.forcedFits(tr, S0, 0, c) || !this.axisChord(S0, air.dirR, D) || this.segLowBankDrawn(S0, y0, eB, 1e9) > 0) continue;
        S0.early = true; const cost = this.forceCost(tr, S0, air, c, kMax); if (cost < bestC - 1e-6) { best = S0; bestC = cost; } }
      if (!best) best = b0; }
    if (best) this.counters.forcedRung = (this.counters.forcedRung || 0) + 1;
    if (FM.m.size > 4000) FM.m.clear(); FM.m.set(mk, best); return best;
  }
  // (round 4 iteration 2, F1 / F4) is a reconstructed climb-out plausible? Sampled every 0.5 s: below LOW_BANK_FT the coordinated bank
  // of the drawn turn <= LOW_BANK_DEG; the climb to min(the fix's height, LOW_BANK_FT) at >= CLIMB_MIN_K x the type's take-off climb;
  // the speed >= LO_STALL_K x the stall estimate, or 0.97 x the slower reported speed when the aircraft was reported slower (a
  // groundspeed into a headwind) - this._taWhy says why not
  // (round 4 iteration 2, F1) the largest excess of the drawn coordinated bank over the low-height limit (max(CLIMB_BANK_MIN, bankLimAt)) along
  // an air segment, 0.5-s samples: <= 0 = within it
  // (round 4 iteration 3, F9) lim(h ft) -> deg: the landing approach's own limit (LAND_BANK_DEG below LAND_BANK_FT; above it the climb-out rule)
  // (round 6, H7) the largest excess of the DRAWN bank below 300 ft over lim(h ft): the coordinated bank of the mean turn rate over
  // +-BANK_H s (narrower than the +-BANK_W s turnRateS draws it with: the strict side) along the re-timed path S.C.at, 0.25-s samples; <= 0 = within it
  segLowBankDrawn(S, gy, lim, hTop = 300) {
    const D = (S.t1 - S.t0) / 1000, n = Math.max(8, Math.ceil(D / 0.25)), hd = [], vv = [], hh = [];
    const yAt = (tau) => S.vglide ? glideY(S, tau, D).y : D > HOLE_S ? vTrapAt(S._vt || (S._vt = vTrap(S.y0, S.y1, S.vy0, S.vy1, D)), tau).y
      : (() => { const u = tau / D, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * S.y0 + (u3 - 2 * u2 + u) * D * S.vy0 + (-2 * u3 + 3 * u2) * S.y1 + (u3 - u2) * D * S.vy1; })();
    for (let j = 0; j <= n; j++) { const tau = D * j / n, q = S.C.at(tau); hd.push(Math.atan2(q.vx, -q.vz)); vv.push(Math.hypot(q.vx, q.vz)); hh.push((yAt(tau) - gy) / FT); }
    const w = Math.max(1, Math.round(BANK_H / (D / n))); let worst = -1e9;
    for (let j = 0; j <= n; j++) { if (hh[j] >= hTop) continue; const a = Math.max(0, j - w), b = Math.min(n, j + w); if (b <= a) continue;
      const rate = wrapPi(hd[b] - hd[a]) / ((b - a) * D / n), bank = Math.atan(Math.abs(vv[j] * rate) / GRAV) / D2R; worst = Math.max(worst, bank - lim(hh[j])); }
    return worst;
  }
  segBankExcess(S, gy, lim = null) {
    const D = (S.t1 - S.t0) / 1000, n = Math.max(4, Math.ceil(D / 0.5)); let prev = null, worst = -1e9;
    const yAt = (tau) => S.vglide ? glideY(S, tau, D).y : D > HOLE_S ? vTrapAt(S._vt || (S._vt = vTrap(S.y0, S.y1, S.vy0, S.vy1, D)), tau).y
      : (() => { const u = tau / D, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * S.y0 + (u3 - 2 * u2 + u) * D * S.vy0 + (-2 * u3 + 3 * u2) * S.y1 + (u3 - u2) * D * S.vy1; })();
    for (let j = 0; j <= n; j++) { const tau = D * j / n, q = (S.C.atRaw || S.C.at)(tau), h = yAt(tau) - gy, v = Math.hypot(q.vx, q.vz), hd = Math.atan2(q.vx, -q.vz);
      if (prev && h < BANK_HI_FT * FT) { const w = wrapPi(hd - prev.h) / (tau - prev.t), bank = Math.atan(Math.abs(v * w) / GRAV) / D2R; worst = Math.max(worst, bank - (lim ? lim(h / FT) : Math.max(bankLimAt(h / FT), CLIMB_BANK_MIN))); }
      prev = { t: tau, h: hd }; }
    return worst;
  }
  // the first 2-12 s after a lift-off run along the runway: within 14 deg of it, as a chord (the harness's misaligned-transition rule)
  axisChord(S, dirR, D) { if (!(dirR && D > 2.5)) return true; const p0 = S.C.at(2), p1 = S.C.at(Math.min(12, D)), cx = p1.x - p0.x, cz = p1.z - p0.z, L = Math.hypot(cx, cz); return L < 30 || (cx * dirR[0] + cz * dirR[1]) / L >= Math.cos(14 * D2R); }
  climbOutOk(tr, S, air, c) {
    const SP = this.spd(tr), D = (S.t1 - S.t0) / 1000, gy = air.gyLO ?? S.y0, vSt = SP.vapp / 1.3;
    const vMin = Math.min(LO_STALL_K * vSt, Math.max(SP.vmin, 0.97 * ((c && c.gsm) || 1e9)));
    const yAt = (tau) => { if (D > HOLE_S) return vTrapAt(S._vt || (S._vt = vTrap(S.y0, S.y1, S.vy0, S.vy1, D)), tau).y;
      const u = tau / D, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * S.y0 + (u3 - 2 * u2 + u) * D * S.vy0 + (-2 * u3 + 3 * u2) * S.y1 + (u3 - u2) * D * S.vy1; };
    const n = Math.max(4, Math.ceil(D / 0.5)); let prev = null, hTop = Math.min(S.y1 - gy, CLIMB_TOP_FT * FT), tTop = null;
    for (let j = 0; j <= n; j++) { const tau = D * j / n, q = (S.C.atRaw || S.C.at)(tau), h = yAt(tau) - gy, v = Math.hypot(q.vx, q.vz);
      if (v < vMin - 0.05) { this._taWhy = 'lo-stall ' + (v / KT).toFixed(0) + ' kt'; return false; }
      if (tTop == null && h >= hTop - 0.3) tTop = tau;
      if (prev && h < BANK_HI_FT * FT) { const w = wrapPi(Math.atan2(q.vx, -q.vz) - prev.h) / (tau - prev.t), bank = Math.atan(Math.abs(v * w) / GRAV) / D2R;
        if (bank > Math.max(bankLimAt(h / FT), air.bankMin ?? CLIMB_BANK_MIN) + 0.5 + (this._bankTol || 0)) { this._taWhy = 'lowbank ' + bank.toFixed(0) + ' deg at ' + (h / FT).toFixed(0) + ' ft'; return false; } }
      prev = { t: tau, h: Math.atan2(q.vx, -q.vz) }; }
    // (round 4 iteration 2: and the first 2-12 s after the lift-off run along the runway - within 14 deg, as a chord, the harness's
    // misaligned-transition rule; a climb-out allowed BANK_TOL more bank otherwise turned off the axis within 12 s of a touch-and-go)
    if (!this.axisChord(S, air.dirR, D)) { this._taWhy = 'earlyturn'; return false; }
    // (over more than CLIMB_MIN_S: right after the lift-off a low first fix may be reached at a shallow climb - case S reached 84 ft in 10 s)
    if (hTop > 3 && tTop != null && tTop > CLIMB_MIN_S && hTop / tTop < CLIMB_MIN_K * (SP.climb || 3)) { this._taWhy = 'climb ' + (hTop / tTop / FT * 60).toFixed(0) + ' ft/min'; return false; }
    return true;
  }
  // the runway (and direction) a take-off from ground fix a toward airborne fix b used. An aircraft already on a runway - rolling
  // along it, or standing lined up - takes off on that one, the way it points (a touch-and-go). Otherwise the runway end the
  // airborne fix is most consistent with: ahead of the lift-off area, within 150 deg of the runway heading (the first fix after
  // a 46-s hole is often on crosswind or downwind), close to the extended centreline for the distance flown, near the aircraft
  // and in the current flow [inf weights] -> { r, sgn, cost } | null
  departureRunway(tr, a, b) {
    const SP = this.spd(tr); let best = null;
    const RWa = this.runwayAt(a.px, a.pz, 6);
    if (RWa) { const r = RWa.r, hR = bearR(r.dir[0], r.dir[1]), h = a.gsm > 1.5 ? a.dir : (a.hdReal ? a.hd : null);
      if (h != null && Math.abs(Math.cos(h - hR)) > Math.cos(30 * D2R)) { const sgn = Math.cos(h - hR) >= 0 ? 1 : -1, left = sgn > 0 ? r.length - RWa.al : RWa.al;
        const vAl = a.gsm * Math.abs(Math.cos(h - hR));
        if ((vAl > 3 && left > SP.roll * 0.5 + 40) || left >= SP.roll * 1.1 + 40 || (vAl >= 0.9 * SP.vr && left >= this.dToVR(SP, vAl) + 30)) return { r, sgn, cost: 0, onRunway: true }; } }
    for (const r of (this.site && this.site.runways) || []) for (const sgn of [1, -1]) {
      const hR = bearR(r.dir[0] * sgn, r.dir[1] * sgn), dpsi = Math.abs(wrapPi((b.trk != null ? b.trk * D2R : b.dir) - hR));
      if (dpsi > 150 * D2R) continue;
      const dep = sgn > 0 ? 0 : r.length, al = (p) => ((p[0] - r.origin[0]) * r.dir[0] + (p[1] - r.origin[1]) * r.dir[1]), ac = (p) => ((p[0] - r.origin[0]) * r.right[0] + (p[1] - r.origin[1]) * r.right[1]);
      const sB = (al([b.px, b.pz]) - dep) * sgn, acB = Math.abs(ac([b.px, b.pz])), sLO = SP.roll + 30;
      if (sB < 0.6 * sLO) continue;                                  // the airborne fix is behind the lift-off area
      if (r.length < SP.roll * 1.1 + 40) continue;                   // too short for this type
      // heading change since lift-off; still within 45 deg of the runway: near its extended centreline for the distance flown;
      // turned further: at least about a turn radius (25 deg bank at 1.3 VR) off it; then the taxi distance to the line-up point
      // (the departure end, or the runway beside the aircraft when enough of it lies ahead) - m / 400 m
      const ext = Math.max(0, sB - sLO), Rt = (1.3 * SP.vr) ** 2 / (GRAV * Math.tan(25 * D2R));
      let cost = dpsi / (90 * D2R) + (dpsi < 45 * D2R ? acB / Math.max(60, 0.15 * ext) : 0.5 * Math.max(0, Rt - acB) / Rt);
      const pa = al([a.px, a.pz]), aa = Math.abs(ac([a.px, a.pz]));
      const dEnd = Math.hypot(a.px - this.axisPt(r, dep)[0], a.pz - this.axisPt(r, dep)[1]), ahead = sgn > 0 ? r.length - pa : pa;
      cost += (pa >= 0 && pa <= r.length && ahead >= SP.roll * 1.1 + 40 ? Math.min(dEnd, aa) : dEnd) / 400;
      if (this.classifier.flow && this.classifier.flow.end && (this.classifier.flow.end === '10') !== (sgn > 0)) cost += 0.5;
      if (!best || cost < best.cost) best = { r, sgn, cost, sB, acB, dpsi: dpsi / D2R };
    }
    return best && best.cost < 5 ? best : null;
  }
  // runway entries for a take-off from ground fix a (fix round 2): routes to points down the runway (200 m / 60 m from a's
  // abeam point al0) and to the runway end behind it; each joins the centreline where the route reaches it (+ 15 m of
  // line-up). -> [{ al0, alE, taxi (profiled, tmin) }]
  entryCands(tr, a, r, sgn, hR, al0) {
    const T = tr.dims, out = [];
    const onAx = (p) => { const px = p[0] - r.origin[0], pz = p[1] - r.origin[1]; return [px * r.dir[0] + pz * r.dir[1], Math.abs(px * r.right[0] + pz * r.right[1])]; };
    const endAl = sgn > 0 ? 0 : r.length;
    for (const gAl of [al0 + sgn * 200, al0 + sgn * 60, endAl + sgn * 40]) {
      const g = clamp(gAl, 0, r.length), G = this.axisPt(r, g);
      if (out.some(c => Math.abs(c.al0 - g) < 20)) continue;
      const dA = Math.hypot(a.px - G[0], a.pz - G[1]);
      const R = this.net.routeXY(a.px, a.pz, a.gsm > 0.5 ? a.dir : (a.hdReal ? a.hd : null), G[0], G[1], hR, { span: T.span, runway: true, v0: a.gsm, block: this.routeBlock(tr) });
      if (!R || R.len > 4 * dA + 400) continue;
      let kk = R.pts.length - 1; while (kk > 0 && onAx(R.pts[kk - 1])[1] < 3 && (onAx(R.pts[kk])[0] - onAx(R.pts[kk - 1])[0]) * sgn >= -0.5) kk--;
      // (round 4 iteration 2, F2) the line-up straight runs ON the centreline: the route's first point on the runway (up to 3 m beside the
      // axis) is moved onto it - from 1.5 m beside it the last 15 m joined the axis at ~5 deg, and the nose yawed 294 -> 300 deg on the
      // runway (at rest or at the start of the roll)
      const aK = clamp(onAx(R.pts[kk])[0], 0, r.length), aE = clamp(aK + sgn * 15, 0, r.length);
      const taxi = this.profiled(tr, R.pts.slice(0, kk).concat([this.axisPt(r, aK), this.axisPt(r, aE)]), 1e-3, a, null, 'taxi', true, { v1: 3, lineup: true });
      if (taxi) out.push({ al0: g, alE: aE, taxi });
    }
    return out;
  }
  // taxi from the ground fix a, line up, and roll to the fast ground fix b on the runway, arriving with b's speed (constant
  // acceleration 0.6-4 m/s2 [inf]); spare time is a wait before the roll (holding short / lined up). null = no plan.
  rollFor(tr, a0, b, dt) {
    const k = 'r' + a0.t; if (tr.routeCache.has(k)) return tr.routeCache.get(k);
    // (round 4 iteration 2: the line-up rungs as in planTakeoff - with only the slowest rung a weekend business jet's taxi onto the runway
    // and roll to its fast ground fix found no plan, and the fix-to-fix route drew it turning 90 deg onto the runway at 36-63 kt)
    let P = null; try { for (let g = 0; g < LU_RUNGS.length && !P; g++) { this._luRung = g; P = this.planRollTo(tr, a0, b, dt); if (P) P.lineup = LU_RUNGS[g]; } } catch (e) { P = null; if (this.debugCuts) console.error(e); }
    this._luRung = 0;
    this.counters[P ? 'rollPlans' : 'rollPlanFail'] = (this.counters[P ? 'rollPlans' : 'rollPlanFail'] || 0) + 1;
    this.cacheSet(tr, k, P); return P;
  }
  rwhy(k, x) { if (this.debugPlan) console.log('planRollTo fail', k, x != null ? JSON.stringify(x) : ''); return null; }
  planRollTo(tr, a0, b, dt) {
    const T = tr.dims;
    const ep = this.startPt(tr, a0); const a = ep[0] === a0.px && ep[1] === a0.pz ? a0 : { ...a0, px: ep[0], pz: ep[1] };
    const B = this.rwyFor(b.px, b.pz, b.dir, 40); if (!B) return this.rwhy(1);
    const r = B.r, sgn = B.sgn, hR = bearR(r.dir[0] * sgn, r.dir[1] * sgn);
    const onAx = (p) => { const px = p[0] - r.origin[0], pz = p[1] - r.origin[1]; return [px * r.dir[0] + pz * r.dir[1], Math.abs(px * r.right[0] + pz * r.right[1])]; };
    const [pa, acA] = onAx([a.px, a.pz]), alB = onAx([b.px, b.pz])[0];
    if ((alB - pa) * sgn < 50) return this.rwhy(2);   // b must lie down the runway from a
    let alE, taxi = null, v0 = 3, acc, tRoll, tTaxi, slack;
    const vAlong = a.gsm > 0.5 ? a.gsm * Math.cos(a.dir - hR) : 0, vb = b.gsm;
    if (acA <= r.halfWidth + 5 && vAlong > 3) {
      alE = pa; v0 = vAlong;
      const dR = (alB - alE) * sgn; if (dR < 30) return this.rwhy(5);
      acc = (vb * vb - v0 * v0) / (2 * dR); if (!(acc >= 0.6 && acc <= 4.0)) return this.rwhy(6);
      tRoll = (vb - v0) / acc; tTaxi = 0; slack = dt - tRoll;
    } else {
      // (fix round 2) the runway entry: candidates ahead of the aircraft along the runway (200 m and 60 m down from its
      // abeam point) and the runway end it is taxiing toward (a full-length departure); the one whose taxi + roll fits the
      // hole best wins [inf]
      const cands = [];
      for (const c of this.entryCands(tr, a, r, sgn, hR, pa)) {
        const dR = (alB - c.alE) * sgn; if (dR < 30) continue;
        const ac = (vb * vb - 9) / (2 * dR); if (!(ac >= 0.6 && ac <= 4.0)) continue;
        const tR = (vb - 3) / ac; cands.push({ ...c, acc: ac, tRoll: tR, tTaxi: c.taxi.P.tmin, slack: dt - c.taxi.P.tmin - tR });
      }
      if (!cands.length) return this.rwhy(3);
      cands.sort((p, q) => (q.slack >= 0) - (p.slack >= 0) || (p.slack >= 0 ? p.tTaxi + p.tRoll - (q.tTaxi + q.tRoll) : q.slack - p.slack));
      ({ alE, taxi, acc, tRoll, tTaxi, slack } = cands[0]);
    }
    if (this.debugPlan) console.log('planRollTo', JSON.stringify({ rw: r.id, sgn, alE: +alE.toFixed(0), alB: +alB.toFixed(0), v0, vb, acc: +acc.toFixed(2), tTaxi: +tTaxi.toFixed(1), tRoll: +tRoll.toFixed(1), dt }));
    if (slack < 0) return this.rwhy(7);
    const Ep = this.axisPt(r, alE), segs = []; let t0 = a.t;
    if (taxi) { const tTx = tTaxi + slack; taxi = this.profiled(tr, taxi.R.pts, tTx, a, null, 'taxi', true, { v1: 3, lineup: true }); if (!taxi) return this.rwhy(8); const t1 = t0 + tTx * 1000; segs.push({ kind: 'prof', t0, t1, G: taxi }); t0 = t1; }
    else if (slack > 0) { const t1 = t0 + slack * 1000; segs.push({ kind: 'wait', t0, t1, x: Ep[0], z: Ep[1], hd: hR }); t0 = t1; }
    segs.push({ kind: 'roll', t0, t1: b.t, R: polyOf([Ep, this.axisPt(r, alB)]), s0: 0, v0, acc, takeoff: true });
    return { segs, kind: 'roll', rwy: r.id, rolling: !taxi };
  }
  // the slowest a reconstructed airborne segment is flown (iteration 3 of review round 3, F1): 1.1 x the stall speed - about VR
  // here (speedsOf: VR = 0.85 x the ACD approach speed, the approach speed being 1.3 x the stall speed [recalled]) - or 0.97 x
  // the reported speed when the aircraft was observed slower (a groundspeed into a headwind), never below the engine's minimum
  // drawn airborne speed vmin (0.7 x the approach speed, ~0.9 x the stall speed: a groundspeed with a headwind). A landing whose hole leaves more time than the approach takes at that speed spends it on the ground (an earlier
  // touchdown, a longer, slower roll-out, a stop) - it used to be planned far below any flying speed (the body then
  // floated at its floor speed, low over the runway, and was re-placed) [inf]
  airFloor(tr, vRep) { const SP = this.spd(tr); return Math.max(SP.vmin, Math.min(SP.vr, 0.97 * (vRep || SP.vr))); }
  // the slowest speed sampled along an air segment's curve
  segMinV(S, n = 24) { const D = (S.t1 - S.t0) / 1000; let m = 1e9; for (let j = 0; j <= n; j++) m = Math.min(m, S.C.at(D * j / n).v); return m; }
  // a U-turn on the runway (iteration 3, F1): the ground fix after the hole is back-taxiing against the landing direction - the
  // aircraft rolled out past it, turned round on the runway and taxied back. Points along the centreline from the touchdown,
  // across to the far side, a half circle as wide as the runway allows (wheels >= 1.5 m inside the edge) and a straight of
  // >= 30 m back to the fix [inf: 30 m, the 2.5-m/s2 braking that places the turn]
  uTurnPts(tr, r, sgn, alTD, b, pb, acB, vTD) {
    const m = ((tr.dims && tr.dims.track) || 3) / 2 + 1.5, yMax = r.halfWidth - m; if (yMax < 3) return null;
    const y1 = clamp(acB, -yMax, yMax), side = y1 >= 0 ? 1 : -1, Rt = Math.max(3, (Math.abs(y1) + yMax) / 2), y0 = y1 - side * 2 * Rt;
    const dStop = Math.max(0, (vTD * vTD - 25) / (2 * 2.5)) + 20, Ls = 30;
    let alT = sgn > 0 ? Math.max(pb + Ls, alTD + dStop) : Math.min(pb - Ls, alTD - dStop);
    const lim = sgn > 0 ? r.length - Rt - 5 : Rt + 5; if ((alT - lim) * sgn > 0) alT = lim;
    if ((alT - alTD) * sgn < 0.6 * dStop || (alT - pb) * sgn < 10) return null;
    const P = (al, y) => [r.origin[0] + r.dir[0] * al + r.right[0] * y, r.origin[1] + r.dir[1] * al + r.right[1] * y];
    const pts = [P(alTD, 0), P(alT - sgn * Math.max(40, 4 * Math.abs(y0)), 0), P(alT, y0)];
    for (let j = 1; j <= 12; j++) { const th = Math.PI * j / 12; pts.push(P(alT + sgn * Rt * Math.sin(th), y0 + side * Rt * (1 - Math.cos(th)))); }
    pts.push([b.px, b.pz]);
    return { pts, head: Math.abs(alT - alTD) - Math.max(40, 4 * Math.abs(y0)), Rt };
  }
  // (round 10, T-189) a landing whose speed would change by more than SURGE_KT within 6 s below 100 ft is planned once more in other ways that the reports allow as well (FINAL_ALTS), and the first calm one, or the calmest, is flown. The
  // first plan squeezed the approach where its roll left it too much or too little time: the touchdown of a touch-and-go was given the speed of the report on the runway, 67 kt on its way to the next lift-off, and the
  // approach before it was flown at 52; others flew in at up to 100 kt between reports of 75 and 33 kt, and braked in the last seconds. No other plan is touched
  planLanding(tr, a, b, dt) {
    const P = this.planLandingAt(tr, a, b, dt); let q = P ? this.finalSurge(P.segs[0], a.gsm, P.vTD) : 0, best = P; if (!P || q <= SURGE_KT * KT) return P;
    const why = this._why, lo = Math.min(...P.segs.filter(s => s.kind === 'roll').map(s => Math.min(s.v0, s.v0 + s.acc * s.dtN)));   // (no slower roll of a touch-and-go for it)
    const low = a.y - this.groundY(a.px, a.pz) < 100 * FT;
    for (const alt of FINAL_ALTS) { if (alt.fast && !low) continue; const Q = this.planLandingAt(tr, a, b, dt, { ...alt, lo }); if (!Q || (Q.fs || 0) > (P.fs || 0) + 0.5 || (P.segs[0].line && !Q.segs[0].line)) continue; const z = this.finalSurge(Q.segs[0], a.gsm, Q.vTD);
      if (z < q - 0.25) { best = Q; q = z; } if (q <= SURGE_KT * KT) break; }
    this._why = why; if (best !== P) this.counters.finalEvened = (this.counters.finalEvened || 0) + 1; return best;
  }
  // the largest change of speed within 6 s of an approach below 100 ft above its touchdown point, or, if that is more, what it gains from its slowest place to the touchdown (m/s)
  // (s0, v1: the speed of the report it begins at and the one its roll begins with, which not every curve meets)
  finalSurge(S, s0, v1) {
    if (!S || S.kind !== 'air') return 0; const D = (S.t1 - S.t0) / 1000, n = Math.ceil(D / 0.5), V = []; let m = 0, lo = 1e9;
    for (let j = 0; j <= n; j++) { const v = j === 0 ? s0 : j === n && v1 != null ? v1 : S.C.at(D * j / n).v; lo = Math.min(lo, v); if (j === n) m = v - lo; if (glideY(S, D * j / n, D).y - S.y1 < 100 * FT) V.push(v); }
    const w = Math.max(1, Math.round(6 * n / D)); for (let j = 0; j < V.length; j++) m = Math.max(m, Math.abs(V[Math.min(V.length - 1, j + w)] - V[j])); return m;
  }
  planLandingAt(tr, a, b0, dt, alt = null) {
    const T = tr.dims, SP = this.spd(tr);
    const ep = this.endPt(tr, b0); const b = ep[0] === b0.px && ep[1] === b0.pz ? b0 : { ...b0, px: ep[0], pz: ep[1] };
    // the runway: aligned with the approach fix a (within 150 m of its axis), else the runway beside the ground fix b in the
    // current flow direction (the turn to final happened in the hole: the approach curve flies it) [inf]
    let A_ = this.rwyFor(a.x, a.z, a.dir, 150), sgn;
    if (A_) sgn = A_.sgn;
    else { A_ = this.rwyFor(b.px, b.pz, null, 200); if (!A_) return this.why(5); sgn = this.classifier.flow.end === '10' ? 1 : -1; }
    const r = A_.r, dirR = [r.dir[0] * sgn, r.dir[1] * sgn], hR = bearR(dirR[0], dirR[1]);
    const endName = sgn > 0 ? r.id.split('/')[0] : r.id.split('/')[1];
    const thrAl = sgn > 0 ? thrDispM(endName) : r.length - thrDispM(endName);
    // (review round 3) touchdown in the touchdown zone: 150 m past the landing threshold for pistons, 200 m turboprops, 300 m
    // jets [inf: the aiming point marking is 1,020 ft (311 m) past the threshold on precision runways, AC 150/5340-1M; light
    // aircraft touch down before it]
    const tdz = T.cls === 'jet' ? 300 : T.cls === 'turboprop' ? 200 : 150;
    const alOf = (x, z) => (x - r.origin[0]) * r.dir[0] + (z - r.origin[1]) * r.dir[1];
    const pa = alOf(a.px, a.pz), pb = alOf(b.px, b.pz), acB = (b.px - r.origin[0]) * r.right[0] + (b.pz - r.origin[1]) * r.right[1];
    // the ground fix is still ON the runway (mid roll-out, the usual case with 46-s holes): touchdown at least 60 m before it
    // and a roll along the centreline to it - no exit (fix round 1: the plan used to exit before b and taxi back to it)
    const bOn = Math.abs(acB) <= r.halfWidth + 12 && pb >= -30 && pb <= r.length + 30;
    // (iteration 3, F1) b on the runway moving AGAINST the landing direction: rolled out past it, turned round, back-taxiing
    // (its direction of motion from the NEXT fix when that is close: the chord from the fix before the hole - the approach -
    // points the way the aircraft landed, not the way it taxis now)
    const bDir = (() => { const i = tr.fx.indexOf(b0); if (i < 0) return b.dir; for (let k = i + 1; k < tr.fx.length; k++) { const nx = tr.fx[k]; if (!nx.ground || nx.t - b0.t > 15000) break; const dx = nx.px - b0.px, dz = nx.pz - b0.pz; if (Math.hypot(dx, dz) > 4) return bearR(dx, dz); } return b.dir; })();
    const back = bOn && (b.gsm || 0) > 0.5 && Math.cos(bDir - hR) < -0.5, bb = back ? { ...b, dir: bDir } : b;
    let alTD = thrAl + sgn * tdz;
    if ((pa - alTD) * sgn > -30) alTD = pa + sgn * 60;
    // (iteration 3, F1) an approach fix already low (< 100 ft) touches down where a 3.5-deg path from it plus a 2.5-s flare ends, if
    // that is before the touchdown zone - a C172 8 ft over the threshold floated 190 m to the 150-m point at a held 54 kt [inf]
    { const hA = (a.y - this.groundY(a.px, a.pz)) / FT; if (hA < 100) { const gD = Math.max(60, Math.max(0, hA) * FT / Math.tan(3.5 * D2R) + 2.5 * (a.gsm || 0)), alG = pa + sgn * gD; if ((alG - alTD) * sgn < 0) alTD = alG; } }
    if (bOn && !back && (pb - alTD) * sgn < 60) alTD = pb - sgn * 60;
    // (review round 3) never before the landing threshold; a fast ground fix right past it (a threshold crossing at a few
    // feet that counts as runway contact) is the touchdown itself
    let tdAtB = false;
    if ((alTD - thrAl) * sgn < 10) { alTD = thrAl + sgn * 10; if (bOn && !back && (pb - alTD) * sgn < 15) { alTD = pb; tdAtB = true; } }
    alTD = clamp(alTD, 0, r.length);
    if ((alTD - pa) * sgn < -50 && Math.hypot(a.px - r.origin[0], a.pz - r.origin[1]) < r.length + 2500) return this.why(8);   // touchdown behind the approach fix
    // (a landing roll does not speed up: the touchdown is at least as fast as the roll fix b, up to 1.3 x vtd)
    // (iteration 3: from a fix already low (< 100 ft) the flare bleeds 4.5 % of the speed - it used to be held, a float at one speed) [inf]
    const hA0 = (a.y - this.groundY(a.px, a.pz)) / FT, flr = hA0 < 100 ? 0.955 : 1;
    const tgNext = (() => { const i = tr.fx.indexOf(b0), nx = i >= 0 ? tr.fx[i + 1] : null; return !!(nx && nx.t - b0.t < 20000 && (!nx.ground || ((nx.gsm || 0) >= (b0.gsm || 0) - 0.5 && (b0.gsm || 0) > 0.6 * SP.vr))); })();
    // (round 10: not where the report belongs to a touch-and-go - it is then speeding up for its next lift-off; alt.k: and a slower touchdown, not below the lowest speed of an approach)
    const up = !!(alt && alt.up && tgNext && bOn && !back), vLow = LO_STALL_K * SP.vapp / 1.3;
    let vTD = clamp(Math.max(flr * Math.min(a.gsm, SP.vtd), bOn && !back && !up ? (b.gsm || 0) + 0.5 : 0), Math.min(SP.vr, 0.955 * (a.gsm || SP.vr)), SP.vtd * 1.3); if (alt && alt.k && (up || !bOn || back || (b.gsm || 0) + 0.5 < alt.k * vTD)) vTD = Math.max(Math.min(vTD, vLow), alt.k * vTD);
    if (alt && alt.fast) vTD = Math.max(vTD, 0.9 * (a.gsm || 0));
    const vFloor = this.airFloor(tr, a.gsm), tot = (b.t - a.t) / 1000, sa = Math.max(1, Math.hypot(a.vx, a.vz)), dA0 = [a.vx / sa, a.vz / sa];
    const okLine = (S) => S && this.segMinV(S) >= 0.93 * vFloor && S.C.k <= 1.35 ? S : null;
    if (tdAtB) {   // the approach ends at b, on the runway at b's speed; b's own segment rolls on
      const alongA = (b.px - a.px) * dirR[0] + (b.pz - a.pz) * dirR[1], dAir = Math.hypot(b.px - a.px, b.pz - a.pz);
      const fin = Math.min(T.cls === 'jet' ? 800 : 400, alongA > 0 ? 0.6 * alongA : 400);
      const S = okLine(this.lineFinal(tr, a.t, b.t, [a.px, a.pz], dA0, Math.max(a.gsm, 10), [b.px, b.pz], dirR, Math.max(b.gsm, SP.vr), a.y, this.groundY(b.px, b.pz), a.vsm || -3, -0.8)) || this.airSeg(a.t, b.t, [a.px, a.pz], dA0, Math.max(a.gsm, 10), [b.px, b.pz], dirR, Math.max(b.gsm, SP.vr), a.y, this.groundY(b.px, b.pz), a.vsm || -3, -0.8, tr, { final: fin, keepFinal: Math.min(fin, 0.6 * dAir) });
      if (!(S.C.k != null ? S.C.k <= 1.35 : S.C.len / Math.max(1e-3, S.C.Ld) <= 1.35)) return this.why(10);
      if (this.segMinV(S) < 0.93 * vFloor) return this.why(12);
      S.vglide = true;
      return { segs: [S], kind: 'landing', rwy: r.id, bOn, recon: true, t0: a.t, t1: b.t, tdAtB: true };
    }
    // ---- the touchdown point and the time split (iteration 3 of review round 3, F1). For each touchdown point - the one above
    // first, then 25-m steps back to 10 m past the threshold and on to twice the touchdown-zone distance (never past b - 60 m) -
    // the approach takes tAir in [L / (1.1 x the faster of the reported and touchdown speeds), L / vFloor] (L: the straight
    // distance, x 1.12 when the approach fix is not lined up), as close as it can to L / their mean; the ground part takes the
    // rest and must be drivable in it (no faster than its hardest-braking time). The first point that fits, whose air curve
    // stays >= 0.93 x vFloor all along, is used. The round-3 split gave the roll its natural time and ALL the rest to the
    // approach, with no upper bound on the approach time [inf: 1.1, 1.12, 0.93]
    const alMin = thrAl + sgn * 10, alMax = bOn && !back ? pb - sgn * 60 : thrAl + sgn * 2 * tdz;
    const cands = [alTD];
    for (let k = 1; k < 80; k++) { const lo = alTD - sgn * 25 * k, hi = alTD + sgn * 25 * k; let any = false;
      if ((lo - alMin) * sgn >= -0.5 && (lo - pa) * sgn > 30) { cands.push(lo); any = true; }
      if ((alMax - hi) * sgn >= -0.5 && hi >= 0 && hi <= r.length) { cands.push(hi); any = true; }
      if (!any) break; }
    let best = null, soft = null, nSoft = 0, lastWhy = 7, fastBest = null, EXL = null;
    for (const al of cands) {
      const TD = this.axisPt(r, clamp(al, 0, r.length));
      let pts, rwyHead, straight = false;
      if (back) { const U = this.uTurnPts(tr, r, sgn, al, b, pb, acB, vTD); if (!U) { lastWhy = 13; continue; } pts = U.pts; rwyHead = Math.max(0, U.head); }
      else if (bOn) { const Bx = this.axisPt(r, clamp(pb, 0, r.length)); pts = [TD, Bx]; if (Math.hypot(b.px - Bx[0], b.pz - Bx[1]) > 3) pts.push([b.px, b.pz]); rwyHead = 1e9; straight = pts.length === 2 && ((b.gsm || 0) <= vTD || up); }
      else {
        // exit: where the ground fix b projects on the runway, but not before the roll-out has slowed to a turn-off speed
        // (2.5 m/s2 to 4 m/s + 20 m) [inf]
        const dStop = (vTD * vTD - 16) / (2 * 2.5) + 20;
        const alX = clamp((pb - al) * sgn >= dStop ? pb : al + sgn * dStop, 0, r.length);
        if (Math.abs(alX - al) < 0.6 * dStop) { lastWhy = 9; continue; }
        // (round 7, N2) the turn-off: the exit whose lead-off curve starts ahead of the roll-out and whose way to b is shortest (exitsFor); only where the graph has
        // none, straight off the runway abeam b as before
        if (EXL === null) { const hb = this.runDir(tr, b0, 1); EXL = this.net.exitsFor(r, sgn).map(e => ({ e, R: this.net.routeFrom(e.n, b.px, b.pz, hb, { span: T.span, noRunway: true, first: e.first, firstN: e.n }) })).filter(q => q.R); }
        let ex = null; for (const q of EXL) { const d = (q.e.al - al) * sgn; if (d < dStop) continue; const c = d + q.R.len + (q.e.tier ? 60 : 0); if (!ex || c < ex.c) ex = { q, d, c }; }
        const X = this.axisPt(r, alX), dB = Math.hypot(b.px - X[0], b.pz - X[1]);
        if (ex && ex.c <= Math.abs(alX - al) + 4 * dB + 150) { pts = [TD, [ex.q.e.x, ex.q.e.z], ...ex.q.R.pts.slice(1)]; rwyHead = ex.d; this.counters.landingExit = (this.counters.landingExit || 0) + 1; }
        else { pts = [TD, X]; rwyHead = Math.abs(alX - al); }
        if (dB > 8 && pts.length === 2) { const taxi = this.net.routeXY(X[0], X[1], hR, b.px, b.pz, b.gsm > 0.5 ? b.dir : (b.hdReal ? b.hd : null), { span: T.span, runway: true, noRunway: true });
          if (!taxi || taxi.len > 4 * dB + 150) { lastWhy = 6; continue; } pts = [TD, ...taxi.pts]; }
      }
      const dAir = Math.hypot(TD[0] - a.px, TD[1] - a.pz), alongA = (TD[0] - a.px) * dirR[0] + (TD[1] - a.pz) * dirR[1], latA = Math.abs((TD[0] - a.px) * dirR[1] - (TD[1] - a.pz) * dirR[0]);
      const lined = alongA > 0 && latA < 0.3 * alongA, Lair = dAir * (lined ? 1.0 : 1.12);
      const vb = b.gsm || 0, vHi = (alt ? 1.02 : 1.1) * Math.max(a.gsm || 0, vTD);
      const tAirNat = Lair / Math.max(10, ((a.gsm || 0) + vTD) / 2), tAirLo = Lair / vHi, tAirHi = Lair / vFloor;
      // the ground part's shortest time
      // (and its longest: a straight roll to a FAST ground fix b brakes early to b's speed at most - it does not slow below it and
      // speed up again; to a slow b, a touch-and-go, an exit or a back-taxi it can roll slower or stop: no bound)
      let tGmin, tGmax = 1e9, dR = 0;
      if (straight && vb > vTD) { dR = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]); const aUp = Math.max(0.8, SP.accTO), sC = (vb * vb - vTD * vTD) / (2 * aUp); if (sC > dR) { lastWhy = 14; continue; } tGmin = (vb - vTD) / aUp + (dR - sC) / vTD; }
      else if (straight) { dR = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]); const aMax = 2.5, sB = (vTD * vTD - vb * vb) / (2 * aMax);
        tGmin = sB <= dR ? (dR - sB) / vTD + (vTD - vb) / aMax : 2 * dR / (vTD + vb);
        if (!tgNext && vb > TAXI_V) tGmax = sB <= dR ? (vTD - vb) / aMax + (dR - sB) / Math.max(0.5, vb) : 2 * dR / (vTD + vb); }
      else { const G0 = this.profiled(tr, pts, 1e-3, null, bb, 'rollout', true, { v0: vTD, rwyHead }); if (!G0) { lastWhy = 7; continue; } tGmin = G0.P.tmin; dR = G0.R.len; }
      // (no time for the roll-out at the normal braking: firm braking - jets / turboprops 3.6 m/s2 with reversers, pistons 3.0 [inf:
      // ~0.35 g; a long roll-out, a turn on the runway and the start of the back-taxi inside one recorder hole])
      let dec = null;
      if (!straight && tot - tGmin < Math.max(tAirLo, 0.5) && vTD > TAXI_V) { dec = T.cls === 'jet' || T.cls === 'turboprop' ? 3.6 : 3.0; const G1 = this.profiled(tr, pts, 1e-3, null, bb, 'rollout', true, { v0: vTD, rwyHead, dec }); if (G1) tGmin = G1.P.tmin; }
      // (round 6, H4: where the ground part leaves an aircraft already in its flare (< 50 ft, < 5 s to go) less than its natural time, it may be played 0.5 % fast: a plan flew the
      // last seconds before a touchdown well above the reported speed to gain a fraction of a second)
      if (!straight && lined && hA0 < 50 && tAirNat < 5 && tot - tGmin < 0.98 * tAirNat) tGmin = Math.max(tGmin / 1.005, Math.min(tGmin, tot - tAirNat));
      const lo = Math.max(tAirLo, 0.5, tot - tGmax), hi = Math.min(tAirHi, tot - tGmin);
      if (this.debugPlan) console.log('planLanding cand', JSON.stringify({ al: Math.round(al), back, Lair: Math.round(Lair), tAirLo: +tAirLo.toFixed(1), tAirNat: +tAirNat.toFixed(1), tAirHi: +tAirHi.toFixed(1), tGmin: +tGmin.toFixed(1), tot: +tot.toFixed(1) }));
      if (hi < lo) { lastWhy = 7; continue; }
      // (round 4, E1) the time split is chosen so that the roll-out is not drawn at >= 0.9 VR for more than FAST_ROLL_S (a gentle constant
      // deceleration from the touchdown held 0.9-1.1 VR on the ground for 9-15 s): the natural split first, then others in [lo, hi]
      // toward a longer approach / a shorter roll; none: the split with the least fast-roll time (a later touchdown point may still do it)
      const VRf = 0.9 * SP.vr, splits = [clamp(tAirNat, lo, hi)]; for (let k = 0; k <= 4; k++) splits.push(hi - (hi - lo) * k / 4);
      let Gk = null, why2 = 7;
      for (const tAir of splits) {
        const tG = tot - tAir; let G = null;
        if (straight && dR > 2) {
          const nat = 2 * dR / (vTD + vb);
          if (Math.abs(tG - nat) < 0.3 && !(vb > vTD && (vb * vb - vTD * vTD) / (2 * dR) > Math.max(0.8, SP.accTO))) G = { roll: true, R: polyOf(pts), parts: [{ s0: 0, v0: vTD, acc: (vb * vb - vTD * vTD) / (2 * dR), dt: nat }] };
          else {
            // longer than one constant deceleration: a full stop brakes to b's speed early (or below it and taxis up again); a
            // touch-and-go (airborne again within 20 s of b) brakes, rolls slower and accelerates again to b's speed; shorter:
            // holds the touchdown speed, then brakes [inf: <= 2.5 m/s2]
            let P2 = rollParts(dR, vTD, vb, tG, tgNext ? Math.max(0.8, SP.accTO) : 0, 2.5) || (!tgNext ? rollParts(dR, vTD, vb, tG, LIM.taxiAcc, 2.5) : null);
            // (a touch-and-go roll that cannot take that long - rollParts returns its slowest - does not run on accelerating past b's speed)
            if (P2 && Math.abs(P2.reduce((s, q) => s + q.dt, 0) - tG) > 0.5) P2 = null;
            if (!P2) { why2 = 14; continue; }
            G = { roll: true, R: polyOf(pts), parts: P2 }; this.counters.landingSlowRoll = (this.counters.landingSlowRoll || 0) + 1;
          }
        } else { G = this.profiled(tr, pts, tG, null, bb, 'rollout', true, { v0: vTD, rwyHead, ...(dec ? { dec } : {}) }); if (!G) { why2 = 7; continue; } }
        // (round 4 iteration 2, F5: and <= SLOW_FAST_S at >= SLOW_FAST_K x VR - a P28A landing roll was held at 49 kt for 12-17 s; the score
        // weighs the 0.9-VR excess first)
        const f90 = G.roll ? fastPartsS(G.parts, VRf) : fastProfS(G.P, VRf), f75 = G.roll ? fastPartsS(G.parts, SLOW_FAST_K * SP.vr) : fastProfS(G.P, SLOW_FAST_K * SP.vr);
        const fs = Math.max(0, f90 - FAST_ROLL_S) * 10 + Math.max(0, f75 - SLOW_FAST_S);
        if (!Gk || fs < Gk.fs) Gk = { G, tG, fs };
        if (fs <= 0) break;
      }
      if (!Gk) { lastWhy = why2; continue; }
      if (alt && tgNext && Gk.G.roll && Gk.G.parts.some(p => Math.min(p.v0, p.v0 + p.acc * p.dt) < Math.min(alt.lo, 0.6 * SP.vr) - 0.5)) { lastWhy = 14; continue; }   // (no slower roll of a touch-and-go for a calmer approach: T-185)
      // (round 7: nor is an aircraft already in its flare carried far along the runway for it - 7 s at 1-4 ft, up and down again, for a slower roll-out: a second in the air beyond 4 s
      // weighs as much as 2 s of too fast a roll) [inf: 4 s, 2]
      const cF = Gk.fs + (hA0 < 50 && lined ? 2 * Math.max(0, tAirNat - 4) : 0);
      if (Gk.fs > 0 || (cF > 0 && fastBest && fastBest.cF <= cF)) { if (!fastBest || cF < fastBest.cF) fastBest = { ...Gk, cF, al, TD, dAir, alongA, lined }; lastWhy = 15; continue; }
      const { G, tG } = Gk, t1 = b.t - tG * 1000;
      // (fix round 2) a straight final into the touchdown point: 400 m (jets 800 m) or 0.6 x the distance of an approach fix that is
      // already lined up; the turn onto it at a 25-deg-bank radius (flightCurve). (review round 3: the final straight is kept -
      // the last ~12 s before the wheels touch - so the touchdown is aligned with the runway; keepFinal) [inf]
      const finDef = T.cls === 'jet' ? 800 : 400, fin = lined ? Math.min(finDef, 0.6 * alongA) : finDef;
      const SL = okLine(this.lineFinal(tr, a.t, t1, [a.px, a.pz], dA0, Math.max(a.gsm, 10), TD, dirR, vTD, a.y, this.groundY(TD[0], TD[1]), a.vsm || -3, -1.0));
      let S = SL || this.airSeg(a.t, t1, [a.px, a.pz], dA0, Math.max(a.gsm, 10), TD, dirR, vTD, a.y, this.groundY(TD[0], TD[1]), a.vsm || -3, -1.0, tr, { final: fin, keepFinal: Math.min(fin, 0.6 * dAir) });
      S.vglide = true;
      // (round 4 iteration 2, F1) the turn onto final is not flown steeply near the ground: when it banks more than the climb-out limit below
      // 300 ft, longer straight finals (1.5 x, 2 x, <= 0.8 x the distance) are tried and the first within it - else the least steep - is
      // kept (turns onto the 400-m final banked 20-28 deg at 94-146 ft) [inf]
      // (round 4 iteration 3, F9: with the landing limit - LAND_BANK_DEG below LAND_BANK_FT, where a reconstructed final turned at 26 deg at 73 ft -
      // and finals up to 3 x as long)
      if (!SL) { const gyT = this.groundY(TD[0], TD[1]), limL = (hf) => hf < LAND_BANK_FT ? LAND_BANK_DEG : Math.max(bankLimAt(hf), CLIMB_BANK_MIN); let ex = this.segBankExcess(S, gyT, limL);
        for (const kF of [1.5, 2, 2.5, 3]) { if (ex <= 0.5) break; const f2 = Math.min(kF * finDef, 0.8 * dAir); if (f2 <= fin + 20) continue;
          const S2 = this.airSeg(a.t, t1, [a.px, a.pz], dA0, Math.max(a.gsm, 10), TD, dirR, vTD, a.y, gyT, a.vsm || -3, -1.0, tr, { final: f2, keepFinal: Math.min(f2, 0.8 * dAir) }); S2.vglide = true;
          const e2 = this.segBankExcess(S2, gyT, limL); if (e2 < ex && this.segMinV(S2) >= 0.93 * vFloor) { S = S2; ex = e2; this.counters.landingLongFinal = (this.counters.landingLongFinal || 0) + 1; } }
        if (ex > 0.5) this.counters.landingBankOver = (this.counters.landingBankOver || 0) + 1; }
      const mv = this.segMinV(S); if (mv < 0.93 * vFloor) { lastWhy = 12; continue; }
      if (alt) { const z = this.finalSurge(S, a.gsm, vTD); if (z > SURGE_KT * KT) { if (!soft || z < soft.z) soft = { S, G, t1, al, TD, z }; if (++nSoft >= ALT_TRIES) break; lastWhy = 12; continue; } }
      best = { S, G, t1, al, TD }; break;
    }
    if (!best && soft) best = soft;
    // (no touchdown point keeps the fast roll short: the one that comes closest)
    if (!best && fastBest) { const F = fastBest, t1 = b.t - F.tG * 1000, finDef = T.cls === 'jet' ? 800 : 400, fin = F.lined ? Math.min(finDef, 0.6 * F.alongA) : finDef;
      const S = okLine(this.lineFinal(tr, a.t, t1, [a.px, a.pz], dA0, Math.max(a.gsm, 10), F.TD, dirR, vTD, a.y, this.groundY(F.TD[0], F.TD[1]), a.vsm || -3, -1.0)) || this.airSeg(a.t, t1, [a.px, a.pz], dA0, Math.max(a.gsm, 10), F.TD, dirR, vTD, a.y, this.groundY(F.TD[0], F.TD[1]), a.vsm || -3, -1.0, tr, { final: fin, keepFinal: Math.min(fin, 0.6 * F.dAir) }); S.vglide = true;
      if (this.segMinV(S) >= 0.93 * vFloor) { best = { S, G: F.G, t1, al: F.al, TD: F.TD, fs: F.fs }; this.counters.landingFastRoll = (this.counters.landingFastRoll || 0) + 1; } }
    if (!best) return this.why(lastWhy);
    const { S, G, t1 } = best; const segs = [S];
    if (best.al !== cands[0]) this.counters.landingTDMoved = (this.counters.landingTDMoved || 0) + 1;
    if (back) this.counters.landingBackTaxi = (this.counters.landingBackTaxi || 0) + 1;
    if (G.roll) { let tq = t1; G.parts.forEach((q, k) => { const t2 = k === G.parts.length - 1 ? b.t : tq + q.dt * 1000; segs.push({ kind: 'roll', t0: tq, t1: t2, dtN: q.dt, R: G.R, s0: q.s0, v0: q.v0, acc: q.acc, landing: q.acc <= 0, takeoff: q.acc > 0 }); tq = t2; }); }
    else segs.push({ kind: 'prof', t0: t1, t1: b.t, G });
    return { segs, kind: 'landing', rwy: r.id, bOn, back, recon: true, t0: a.t, t1: b.t, fs: best.fs, vTD, again: tgNext };
  }
  why(k) { this._why = 'plan fail ' + k; this.counters['planFail' + k] = (this.counters['planFail' + k] || 0) + 1; if (this.debugPlan) console.log('plan fail', k); return null; }
  samplePlan(P, t, o) {
    let S = P.segs.find(q => t >= q.t0 && t <= q.t1) || (t < P.segs[0].t0 ? P.segs[0] : P.segs[P.segs.length - 1]); o.seg = S.kind + (S.takeoff ? 'R' : '');
    const D = Math.max(1e-3, (S.t1 - S.t0) / 1000), tau = clamp((t - S.t0) / 1000, 0, D), u = tau / D;
    o.ex = 0; o.route = true; o.hd = null;
    // the phase the plan is drawing (drawnPhase uses it where the fix label lags the drawn motion)
    o.planPh = S.ph || (S.kind === 'air' ? (P.kind === 'takeoff' ? 'initial_climb' : 'final') : S.kind === 'roll' ? (S.landing ? 'landing_roll' : 'takeoff_roll') : S.kind === 'wait' ? (this.onRunway(S.x, S.z) ? 'line_up' : 'hold_short') : null);
    // (round 10, T-186: a landing with more time than its braking takes slows below the speed of the report after it and rolls up to that speed again. Whether it takes off then is for the reports to say: step())
    o.rollUp = S.kind === 'roll' && P.kind === 'landing' && !S.landing && !S.ph; o.rollTG = !!P.again;
    if (S.kind === 'wait') { o.planWait = true; o.pivW = S.pivW || null; Object.assign(o, { x: S.x, z: S.z, y: this.groundY(S.x, S.z), vx: 0, vz: 0, vy: 0, gs: 0, ground: true, stop: true, hd: S.hd, rest: S.rest || (S.rest = { x: S.x, z: S.z, hdg: S.hd != null ? toDeg(S.hd) : 0, planned: true }) });
      // (round 4 iteration 2, F2) the wait after a line-up taxi keeps the line-up nose blend: the body is still closing the last 0.5 m
      // when the wait starts, and its nose fell back to the taxi path's heading - case S yawed 299.6 -> 294.4 deg at 1 kt, then snapped back
      { const pv = P.segs[P.segs.indexOf(S) - 1]; if (pv && pv.kind === 'prof' && S.hd != null && this.onRunway(S.x, S.z)) { o.hdNext = S.hd; o.wx = S.x; o.wz = S.z; o.dEnd = 0; } }
      return o; }
    // (iteration 2, F6: a roll-out / exit continuation on the runway is a landing roll; taxiing on to the runway is 'lined up' only
    // while it is slow - a back-taxi along it at 20 kt is 'runway taxi')
    if (S.kind === 'prof') { this.sampleGround(S.G, tau, o); const rw = this.onRunway(o.x, o.z);
      // (round 4: a taxi into a planned wait on a runway - a line-up - carries the wait's heading and the distance left, so the body
      // steers its nose onto the runway heading in the last metres instead of pivoting at rest)
      { const nx = P.segs[P.segs.indexOf(S) + 1]; if (nx && nx.kind === 'wait' && nx.hd != null && this.onRunway(nx.x, nx.z)) { o.hdNext = nx.hd; o.wx = nx.x; o.wz = nx.z; o.dEnd = Math.hypot(nx.x - o.x, nx.z - o.z); }
        // (round 4 iteration 2, F2: and a taxi straight into a take-off roll - a rolling start - blends onto the roll's heading too)
        else if (nx && nx.kind === 'roll' && nx.R && nx.R.pts.length > 1) { const p0 = nx.R.pts[0], p1 = nx.R.pts[nx.R.pts.length - 1]; o.hdNext = bearR(p1[0] - p0[0], p1[1] - p0[1]); o.wx = p0[0]; o.wz = p0[1]; o.dEnd = Math.hypot(p0[0] - o.x, p0[1] - o.z); } } // (round 4 iteration 2, F1: 'Lined up' only within 30 deg of the runway heading - 'Lined up 10L/28R' was shown at 10.5 kt 90 deg off it)
      const alg = o.hdNext != null && (o.gs > 0.3 ? Math.abs(wrapPi(bearR(o.vx, o.vz) - o.hdNext)) : 0) <= 30 * D2R;
      o.planPh = P.kind === 'landing' || P.kind === 'exit' ? (rw ? (o.gs > 7.7 ? 'landing_roll' : 'runway_taxi') : 'taxi') : (rw && alg && o.dEnd < 40 ? 'line_up' : rw && o.gs > 3 ? (o.gs > 4 || o.hdNext != null ? 'runway_taxi' : 'line_up') : 'taxi');
      // (round 4 iteration 2, F1/F2) a taxi straight into a rolling start that speeds up on the runway is not 'Lined up' (the line-up
      // rung without a slow section, od3s single: 'Lined up 28R' at 6-9 kt while accelerating): it is runway taxi until the roll
      // segment starts (a 'Take-off roll' label here began while the drawn nose was still 19.5 deg off the axis)
      if (o.planPh === 'line_up' && o.gs > 2.5) { const nx = P.segs[P.segs.indexOf(S) + 1];
        if (nx && nx.kind === 'roll' && profAt(S.G.P, Math.min(D, tau + 1)).v - o.gs > 0.3) o.planPh = 'runway_taxi'; }
      return o; }
    if (S.kind === 'roll') {
      // (round 4, E7) a roll part whose natural duration dtN differs from its slot (the last part is stretched to end at the fix, up
      // to 0.5 s) runs on a scaled clock: it used to reach the end of its polyline early and stand there (case P: 3 frames at 0.000 m
      // against 3.2 m per frame at 63 kt, at the end of the landing roll). The clock is warped with a smoothstep, not scaled: its
      // rate is 1 at both ends, so the roll starts at the touchdown speed of the air segment and ends at the speed it was planned to
      // reach (a uniform scale of 0.967 dropped case P's speed by 2.6 kt in one frame at the touchdown)
      // (round 4 iteration 3) the warp runs backward where 1 + (dN / D) x 6u(1 - u) < 0 (dN < -2/3 D): a fallback landing roll whose last part
      // was squeezed into a slot ~3 x shorter drew its target at -7 kt (backward), the body stopped behind it and turned round (weekday
      // touch-and-go). Squeezed beyond dN / D < -0.45, the clock keeps rate 1 over smoothstep edges at both ends and runs at one slower
      // rate between (never backward; counters.rollWarpEdge)
      let dN = S.dtN > 0 ? S.dtN - D : 0, uq = tau / D, tq, kq;
      if (dN / D < -0.45) {   // rate 1 at both ends (smoothstep edges of eps), a uniform slower rate rr between: integral = dtN
        const q = (D + dN) / D, eps = Math.min(0.3, 0.5 * q), rr = (q - eps) / (1 - eps), SS = (y) => y * y * y - y * y * y * y / 2, ssf = (y) => y * y * (3 - 2 * y);
        const w = uq < eps ? 1 - ssf(uq / eps) : uq > 1 - eps ? ssf((uq - 1 + eps) / eps) : 0, W = uq < eps ? uq - eps * SS(uq / eps) : uq > 1 - eps ? eps / 2 + eps * SS((uq - 1 + eps) / eps) : eps / 2;
        tq = D * (rr * uq + (1 - rr) * W); kq = rr + (1 - rr) * w; if (!S._wu) { S._wu = true; this.counters.rollWarpEdge = (this.counters.rollWarpEdge || 0) + 1; } }
      else { tq = tau + dN * uq * uq * (3 - 2 * uq); kq = 1 + (dN / D) * 6 * uq * (1 - uq); }
      const s = S.s0 + S.v0 * tq + 0.5 * S.acc * tq * tq, v = (S.v0 + S.acc * tq) * kq;
      const p = polyAt(S.R, s); Object.assign(o, { x: p.x, z: p.z, y: this.groundY(p.x, p.z), vx: p.ux * v, vz: p.uz * v, vy: 0, gs: v, ground: true, rollSeg: true });
      return o;
    }
    const q = S.C.at(tau);
    const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    o.x = q.x; o.z = q.z; o.vx = q.vx; o.vz = q.vz; o.gs = q.v;
    if (S.vglide) { const V = glideY(S, tau, D); o.y = V.y; o.vy = V.vy; }
    else if (D > HOLE_S) { const V = vTrapAt(S._vt || (S._vt = vTrap(S.y0, S.y1, S.vy0, S.vy1, D)), tau); o.y = V.y; o.vy = V.vy; }
    else { o.y = h00 * S.y0 + h10 * D * S.vy0 + h01 * S.y1 + h11 * D * S.vy1; o.vy = ((6 * u * u - 6 * u) * S.y0 + (3 * u * u - 4 * u + 1) * D * S.vy0 + (6 * u - 6 * u * u) * S.y1 + (3 * u * u - 2 * u) * D * S.vy1) / D; }
    o.ground = false; o.y = Math.max(o.y, this.groundY(o.x, o.z) + 0.3);
    return o;
  }
  // does the straight / Hermite path between two ground fixes leave the pavement? (5 samples; cached per segment)
  offPaveSeg(tr, a, b) {
    const k = 'o' + a.t; if (tr.routeCache.has(k)) return tr.routeCache.get(k);
    const dt = (b.t - a.t) / 1000; let off = false; const A0 = this.endPt(tr, a), B0 = this.endPt(tr, b);
    for (let q = 1; q <= 5 && !off; q++) { const u = q / 6, u2 = u * u, u3 = u2 * u;
      const x = (2 * u3 - 3 * u2 + 1) * A0[0] + (u3 - 2 * u2 + u) * dt * a.vx + (-2 * u3 + 3 * u2) * B0[0] + (u3 - u2) * dt * b.vx;
      const z = (2 * u3 - 3 * u2 + 1) * A0[1] + (u3 - 2 * u2 + u) * dt * a.vz + (-2 * u3 + 3 * u2) * B0[1] + (u3 - u2) * dt * b.vz;
      if (!this.paved(x, z)) off = true; }
    this.cacheSet(tr, k, off); return off;
  }

  // ---------------------------------------------------------------- kinematic body
  step(tr, tDisp, dt) {
    this._stepT = tDisp; const o = this.target(tr, tDisp, this._tgt), hand = !!tr.hand; if (hand) this.handPose(tr, tDisp, o); const D = tr.disp; const T = tr.dims; if (this.debugCtl) this._dbgT = tDisp;
    o.cornerW = 0; this.cornerScan(tr, o, tDisp); if (tr._cs) this.cornerCut(tr, tDisp, o);
    if (tr.ctl && (tr.ctl.lock || (tr.ctl.preT && Math.abs(tr.ctl.v) < 0.05)) && o.ground && !o.planWait && !o.hideSeg && !tr.stale && T && T.cls !== 'heli' && !tr.vehicle && tr.fx.length > 1 && tDisp < tr.fx[tr.fx.length - 1].t && !(o.rest && o.rest.inHangar) && !tr.xplan && (o.stop || (o.gs || 0) < 0.3)) {
      const M = this.nextMove(tr, tDisp); if (M) { const dH = Math.abs(wrapPi(M[1] - tr.ctl.psi)) / D2R; if (dH > (tr.ctl.preT ? 1 : 30) && tDisp >= M[0] - 1000 * (dH / TUG_W + TUG_W / TUG_ACC + 3)) { o.stop = true; o.planWait = true; o.softHd = false; o.hd = M[1]; o.pivW = TUG_W; o.preTurn = true; o.x = tr.ctl.x - tr.ctl.po[0]; o.z = tr.ctl.z - tr.ctl.po[1]; this.counters.preTurn = (this.counters.preTurn || 0) + 1; } } }
    if (tr.ctl) tr.ctl.preT = !!o.preTurn;
    const rawX = o.x, rawZ = o.z, rawPrev = tr._raw; o.vPos = rawPrev && o.ground && dt > 0 ? Math.hypot(rawX - rawPrev[0], rawZ - rawPrev[1]) / dt : null; tr._raw = o.ground ? [rawX, rawZ] : null;
    if (tr.physOff && o.ground) { o.x += tr.physOff[0]; o.z += tr.physOff[1]; }
    if (tr.sepOff && !o.ground) { o.x += tr.sepOff[0]; o.z += tr.sepOff[2]; o.y = Math.max(this.groundY(o.x, o.z) + 0.3, o.y + tr.sepOff[1]); }
    let c = tr.ctl;
    // hidden (OAK ground part): re-created where it reappears (also on the first visible step), no cut
    if (c && (o.hideSeg || tr._hidPrev) && !(D.alpha > 0.01)) { c = null; }
    tr._hidPrev = !!o.hideSeg;
    const fw = T && T.cls !== 'heli' && !tr.vehicle;
    // lift-off guard: a fixed-wing body on the ground does not leave it below its lift-off speed - it keeps rolling straight
    // ahead (along its nose) and accelerating until it reaches it, then climbs after the target [inf]
    let synth = false;
    if (c && c.ground && fw && !o.ground && c.v < 0.8 * this.spd(tr).vr && (o.y - this.groundY(o.x, o.z)) < 60) {
      const f = hvR(c.psi), ahead = Math.max(2, c.v * dt + 0.5 * (LIM.rollAcc[T.cls] || 2.5) * dt * dt + 1), VRt = this.spd(tr).vr;
      // the point it rolls toward: the end of its trail pushed on along the nose (or a point just ahead of it)
      let px = c.x + f[0] * ahead, pz = c.z + f[1] * ahead;
      if (c.trail) { const Tq = c.trail, nq = Tq.x.length; const ex = Tq.x[nq - 1], ez = Tq.z[nq - 1]; if ((ex - c.x) * f[0] + (ez - c.z) * f[1] > ahead) { px = ex + f[0] * VRt * dt; pz = ez + f[1] * VRt * dt; } }
      Object.assign(o, { x: px, z: pz, vx: f[0] * VRt, vz: f[1] * VRt, gs: VRt, ground: true, stop: false, hd: null, mode: o.mode + '+lo' }); synth = true;
      o.y = this.groundY(o.x, o.z); this.counters.liftoffHeld = (this.counters.liftoffHeld || 0) + 1;
    }
    if (this.debugCuts) { const H = tr._mh || (tr._mh = []); const m = o.mode; if (!H.length || H[H.length - 1][1] !== m) H.push([Math.round(tDisp / 100) / 10, m, Math.round(o.gs), c ? Math.round(c.v) : null]); if (H.length > 12) H.shift(); }
    const err = c ? Math.max(Math.hypot(o.x - c.x, o.z - c.z), !o.ground && !c.ground ? Math.abs(o.y - c.y) * 1.5 : 0) : 0;
    const roll = o.ground && Math.max(o.gs || 0, c ? Math.abs(c.v) : 0) > 15;
    // (air, fix round 2: from the larger of the target's and the body's speed - a short-hole Hermite whose speed dips for a
    // moment shrank the limit under a body still catching up after a tight data turn, and it was re-placed)
    const errMax = o.ground ? (roll ? ERR_ROLL : ERR_G) : Math.max(ERR_AIR, ERR_AIR_V * Math.max(Math.hypot(o.vx, o.vz), c ? Math.abs(c.v) : 0, o.vRep || 0));
    // a ground target that moved farther than JUMP_G_M in one step has jumped (a new segment that does not start where the
    // last one ended): following it would drive the straight jump - across grass - so it is a re-placement
    let jumpG = false;
    // (measured on the target itself, before the physics offset: a placement offset appearing is not a jump)
    if (c && c.ground && o.ground && rawPrev && !c.behind && !synth && !tr.cutting) { const dj = Math.hypot(rawX - rawPrev[0], rawZ - rawPrev[1]); jumpG = dj > Math.max(JUMP_G_M, 4 * Math.max(o.gs || 0, c.v) * dt + 5); }
    const reacq = tr.reacquire && c && err > (o.ground ? 20 : Math.max(30, 2 * Math.hypot(o.vx, o.vz)));
    if (tr.reacquire && c && !reacq && !tr.cutting) tr.reacquire = false;
    if (c && !tr.cutting && (reacq || err > errMax || jumpG)) { const k = 'cut_' + (reacq ? 'gap' : jumpG ? 'jump' : 'err') + (o.ground ? '_g' : '_a'); this.counters[k] = (this.counters[k] || 0) + 1;
      if (this.debugCuts) this.debugCuts.push({ key: tr.key, type: tr.info.icao, cls: T && T.cls, ground: o.ground, cground: c.ground, err: Math.round(err), errMax: Math.round(errMax), v: Math.round(Math.hypot(o.vx, o.vz)), cv: Math.round(c.v), dy: Math.round(o.y - c.y), t: tDisp, reacq, jumpG, mode: o.mode, hist: (tr._mh || []).slice() });
      if (D.valid && D.alpha > 0.01) tr.cutting = reacq ? 'gap' : jumpG ? 'jump' : 'err'; else c = null; }
    if (tr.fadeOut || tr.airHidden || o.hideSeg) { D.alpha = Math.max(0, (D.alpha ?? 0) - dt / (o.hideSeg && o.hideFade ? o.hideFade : CUT_S)); tr.cutting = null; }
    if (tr.cutting) { D.alpha = Math.max(0, D.alpha - dt / CUT_S); if (D.alpha <= 0) { this.counters.cuts++; tr.cutting = null; c = null; } }
    if (o.before || tr._befPrev) c = null;       // before the first fix the hidden body is the target itself (no lag when it appears)
    // (round 6, H1: and on its first frame - the first fix's track may be missing or stale (0 deg), and the body, still unseen, set off the wrong way)
    tr._befPrev = !!o.before;
    if ((tr.airHidden || o.hideSeg) && D.alpha <= 0) c = null;   // hidden: re-created at the target when it is drawn again
    if (!c) {
      tr.reacquire = false;
      const hd0 = o.hd != null ? o.hd : (o.gs > 0.5 ? bearR(o.vx, o.vz) : (tr.last && tr.last.hd != null ? tr.last.hd : 0));
      c = tr.ctl = { x: o.x, z: o.z, y: o.y, psi: wrapPi(hd0), v: o.gs, vx: o.vx, vz: o.vz, vy: o.vy || 0, ground: o.ground, w: 0, roll: 0, gear: 1, guess: !!(o.ground && o.stop && !(o.rest && o.rest.hdgReal)) };
      D.alpha = 0;
    }
    if (!tr.cutting && !tr.fadeOut && !tr.airHidden && !o.hideSeg && D.alpha < 1 && !o.before && !tr.hidden) D.alpha = Math.min(1, D.alpha + dt / CUT_S);
    if (tr.hidden) D.alpha = 0;
    // in a hangar: a rest pose inside a hangar footprint, or a slow ground target (< 3 m/s) whose centre is inside one - it is
    // in (or entering / leaving) the hangar, which has no modelled doors: faded out, never drawn through the walls [inf]
    let inH = o.ground && o.stop && o.rest && o.rest.inHangar ? o.rest.inHangar : null;
    if (!inH && o.ground && (o.gs || 0) < 3 && this.site && !tr.vehicle) { const b = this.site.buildingAt(rawX, rawZ); if (b && /hangar/.test(b.kind || '')) { const sp = tr.park && tr.park.spotId && this.parking ? this.parking.byId.get(tr.park.spotId) : null; if (!(sp && sp.door)) inH = b.name || b.kind; } }
    // (iteration 3 of review round 3, F5) a slow fixed-wing body (< 2.5 m/s) with any part of its planform - wing tip, tail - inside a
    // hangar footprint is in that hangar's door: going in or coming out. The doors are not modelled, so it is faded like a body
    // inside (it was drawn with its wings through the hangar wall: a DA40 at a box hangar's door, a TAYD at a T-hangar unit) [inf]
    if (!inH && o.ground && (o.gs || 0) < 2.5 && this.site && !tr.vehicle && T && T.cls !== 'heli' && T.wing) {
      const sp = tr.park && tr.park.spotId && this.parking ? this.parking.byId.get(tr.park.spotId) : null;
      if (!(sp && sp.door)) { const S = samples(T, rawX, rawZ, toDeg(o.hd != null ? o.hd : (c ? c.psi : 0)));
        for (const q of S.outline) { const b = this.site.buildingAt(q[0], q[1]); if (b && /hangar/.test(b.kind || '')) { inH = (b.name || b.kind) + ' (door)'; break; } }
        // (round 5, V7) and the drawn BODY's planform, while the target heads into a hangar (its point 5 s ahead inside a hangar footprint): the
        // body runs ~1 m beside / behind its fix-following target, and a single entering a maintenance hangar door at 2-3 kt had its wing tips
        // over the door jamb for 1.2 s before the target's own planform reached it; the body's pose 0.6 s ahead is tested, so the 0.2-s fade ends
        // before a wing tip crosses the jamb [inf: 5 s, 0.6 s]
        if (!inH && c && c.ground && Math.abs(c.v) < 2.5) { const bA = this.site.buildingAt(rawX + (o.vx || 0) * 5, rawZ + (o.vz || 0) * 5);
          if (bA && /hangar/.test(bA.kind || '')) { const S2 = samples(T, c.x + (c.vx || 0) * 0.6, c.z + (c.vz || 0) * 0.6, toDeg(c.psi)); for (const q of S2.outline) { const b = this.site.buildingAt(q[0], q[1]); if (b && /hangar/.test(b.kind || '')) { inH = (b.name || b.kind) + ' (door)'; this.counters.doorBody = (this.counters.doorBody || 0) + 1; break; } } } } } }
    // (sticky: once in, it stays in while it stays slow within 10 m of a hangar - the GNSS fixes of an aircraft in a hangar
    // door scatter in and out of the footprint)
    if (!inH && tr.inHangarRest && o.ground && (o.gs || 0) < 3 && this.parking && this.parking.hangarNear(rawX, rawZ, 10)) inH = tr.inHangarRest;
    if (inH) { D.alpha = Math.max(0, D.alpha - 2 * dt / CUT_S); tr.inHangarRest = inH; } else tr.inHangarRest = null;
    // (before the first fix the hidden body is held at the target with its heading and speed, not driven towards itself)
    if (o.before || hand) { }   // (hand: handPose has set the body)
    else if (o.ground && !c.ground) { this.ctlAir(tr, T, c, o, dt, true); }
    else if (o.ground) this.ctlGround(tr, T, c, o, dt);
    else this.ctlAir(tr, T, c, o, dt, false);
    this.attitude(tr, T, c, o, dt, tDisp);
    D.x = c.x; D.y = c.y; D.z = c.z; D.gs = Math.max(Math.abs(c.v), c.ground ? c.pv || 0 : 0); D.vs = c.vy; D.ground = c.ground; D.extrap = o.ex || 0; D.valid = true; D.hdg = toDeg(c.psi);   // (F3: D.gs - a wheel pivot moves the reference point)
    D.route = !!o.route;
    // the rest pose GroundPhysics places: only the target's own rest pose (a still run, a stale track) - never an older
    // parking pose (fix round 1: a stop on a taxiway used to inherit the pose of the spot the aircraft had left)
    tr.restPose = o.stop && o.rest ? o.rest : null;
    tr._planPh = o.rollUp && !(this.fliesOn(tr) ?? o.rollTG) ? 'runway_taxi' : o.planPh; tr._hideSeg = !!o.hideSeg; tr._recon = !!o.recon;
    tr._tgtV = o.gs || 0; tr._tgtAir = !o.ground; tr._tgtMode = o.mode; tr._tgtForced = !!o.forced; tr._planEnd = o.planEnd || null;   // (the target the body follows: tools/traffic reads it)
    this.displayPhase(tr, tDisp);
  }
  // Ground body = TRAIL FOLLOWING (new for HWD; replaces sfo3d's pursuit of the target point): the target's positions are
  // laid down as a trail (a polyline) and the body moves ALONG it, at a speed that closes the gap to the target, braked for
  // the curvature ahead (v <= sqrt(latGround x R)) and limited by its acceleration. The body therefore never cuts a corner
  // the target path does not cut: a target routed along the taxi graph keeps the body on the pavement even when the body
  // lags. Heading = the trail tangent over +-h1 (smoothed corners), turned at <= wGround; at rest it pivots to the rest
  // pose heading (wPivot).
  trailPush(c, x, z) {
    const T = c.trail; let n = T.x.length;
    if (n && Math.hypot(x - T.x[n - 1], z - T.z[n - 1]) < 0.25) return;
    // loop removal (fix round 1): a new point that returns to within 2 m of a trail point still ahead of the body closes a
    // spur or a loop (a target that went back and forth: GNSS jitter, a placement offset coming and going) - the body drives
    // the direct way instead of stopping to pivot at every reversal
    for (let k = n - 2, m = 0; k >= 0 && T.s[k] > c.s + 0.5 && m < 400; k--, m++) if (Math.hypot(x - T.x[k], z - T.z[k]) < 2) { T.x.length = T.z.length = T.s.length = k + 1; n = k + 1; break; }
    T.s.push(n ? T.s[n - 1] + Math.hypot(x - T.x[n - 1], z - T.z[n - 1]) : 0); T.x.push(x); T.z.push(z);
    // drop what lies more than 60 m behind the body
    let k = 0; while (k < T.s.length - 2 && T.s[k + 1] < c.s - 60) k++;
    if (k > 50) { T.s.splice(0, k); T.x.splice(0, k); T.z.splice(0, k); }
  }
  // (round 5 iteration 2, G5: ext - past the trail end the point runs on along the last segment, for a body that overran a target which
  // fell back to it while it moved; c.s may then exceed the trail's length)
  trailAt(T, s, ext = false) {
    const S = T.s, n = S.length; if (n === 1) return [T.x[0], T.z[0]];
    if (s <= S[0]) return [T.x[0], T.z[0]];
    if (s >= S[n - 1]) { if (!ext || s <= S[n - 1] + 1e-6) return [T.x[n - 1], T.z[n - 1]];
      let k = n - 2; while (k > 0 && S[n - 1] - S[k] < 0.5) k--; const L = S[n - 1] - S[k] || 1e-9, d = s - S[n - 1];
      return [T.x[n - 1] + (T.x[n - 1] - T.x[k]) / L * d, T.z[n - 1] + (T.z[n - 1] - T.z[k]) / L * d]; }
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const u = (s - S[lo]) / ((S[hi] - S[lo]) || 1e-9); return [T.x[lo] + (T.x[hi] - T.x[lo]) * u, T.z[lo] + (T.z[hi] - T.z[lo]) * u];
  }
  trailHdg(T, s, h1) {
    const end = T.s[T.s.length - 1], beg = T.s[0]; s = Math.min(s, end);
    const a = this.trailAt(T, Math.max(beg, s - h1)), b = this.trailAt(T, Math.min(end, s + h1));
    return Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.3 ? bearR(b[0] - a[0], b[1] - a[1]) : null;
  }
  // (round 5 iteration 3, G2) ANTICIPATION: the highest speed at which a moving ground body can still brake, at aP, to every speed its target
  // will have over the next seconds by the time it reaches the point where the target has it. The target is sampled ahead (GA_TAUS) along
  // its own path; the distance to each sample is the trail gap plus the target's path length to it. Where the target stops or slows
  // abruptly - a fix-following run handing over to a route that starts by turning round, a planned landing roll handing over to the fixes at
  // half its speed, a Hermite that stops between two fixes - the body starts braking BEFORE the target does, and arrives behind it at the
  // target's speed instead of being clamped to its trail end (it used to drop 13 -> 5 -> 0 kt or 36 -> 18 kt in 0.3 s). Sampled without
  // side effects: no instant past the newest fix, no take-off / landing transition or airborne interval (they would build a plan), the
  // rest pose / raw position / reconstruction the samples touch are restored, and a late-join plan built during the samples is dropped
  // with its cache entries (it is built again at its own time) -> m/s (Infinity: no limit)
  groundAhead(tr, c, o, gap, aP) {
    this._gaV0 = null; const P = this._gaP || (this._gaP = []); P.length = 0; const F = tr.fx, n = F ? F.length : 0, t0 = this._stepT; if (n < 2 || t0 == null) return Infinity;
    const H = Math.min(GA_H_MAX, Math.abs(c.v) / aP + 1.5), tLast = F[n - 1].t;
    const q = this._tgtGa || (this._tgtGa = {}); const rp = tr.restPose, rh = tr._raw, xp = tr.xplan, lu = this._luRung;
    this._peekKeys = [];
    // (the samples carry the body's current physics offset, as its target o does - GroundPhysics' separation / placement offset, tr.physOff: a
    // 0.4-m offset read as 1.2 m/s of extra path speed in the first secant, and video S's hero taxied 7.9 kt behind a 5.2-kt route target and
    // ran past its trail end at a corner)
    const fo = tr.physOff || [0, 0];
    let px = o.x, pz = o.z, L = Math.max(0, gap), vMin = Infinity, i = n - 1, tPrev = 0, ux = Math.sin(c.psi), uz = -Math.cos(c.psi), air = false;
    const heliG = !!(tr.dims && tr.dims.cls === 'heli');
    try {
      for (const tau of GA_TAUS) {
        if (tau > H) break;
        const tq = t0 + tau * 1000; if (tq >= tLast) break;
        const X = tr.xplan, inX = X && tq >= X.t0 && tq <= X.t1;
        // (round 6, H1: a helicopter's interval into or out of the air is sampled too - no plan is ever built for one - and its target's own
        // ground flag decides below: a hover-taxi at 18 kt into a fix at 5 kt 64 deg off its line is braked for)
        if (!inX) { i = n - 1; while (i > 0 && F[i - 1].t > tq) i--; if (i < 1) break; if (!heliG && (!F[i - 1].ground || !F[i].ground)) { air = true; break; } }
        q.peek = true; const r = this.target0(tr, tq, q);
        if (r.before) break; if (!r.ground) { air = true; break; }
        if (tr._cs) this.cornerCut(tr, tq, r);
        const rx = r.x + fo[0], rz = r.z + fo[1]; P.push([rx, rz, r.stop ? 1 : 0]); const dx = rx - px, dz = rz - pz, dL = Math.hypot(dx, dz);
        // (a target that turns back - a route that turns round, a spur - stops there first: the point where it turns back is a stop, and the
        // samples beyond it are not on the body's way)
        if (dL > 0.3) { if (ux != null && (dx * ux + dz * uz) / dL < -0.5) { const vs = Math.sqrt(2 * aP * Math.max(0, L - GA_M)); if (vs < vMin) vMin = vs; break; } ux = dx / dL; uz = dz / dL; }
        L += dL; px = rx; pz = rz;
        // (the target's speed there is its PATH speed - the secant since the previous sample: a fix-to-fix Hermite whose speed field dips to the
        // reported 31 kt at a fix while its positions cover 45 kt is not a slow-down; a target that stands still has a secant of 0 from then on)
        const vq = r.stop ? 0 : dL / Math.max(0.05, tau - tPrev), va = Math.sqrt(vq * vq + 2 * aP * Math.max(0, L - GA_M)); tPrev = tau;
        if (this._gaV0 == null) this._gaV0 = vq;
        if (va < vMin) vMin = va;
      }
    } finally {
      if (tr.xplan !== xp) { for (const k of this._peekKeys) tr.routeCache.delete(k); tr.xplan = xp; this.counters.groundAheadUndo = (this.counters.groundAheadUndo || 0) + 1; }
      this._peekKeys = null; tr.restPose = rp; tr._raw = rh; this._luRung = lu;
    }
    // (a target that lifts off within the horizon - a touch-and-go whose reconstructed roll hands over to the fixes at a lower speed just before
    // they climb away - is not braked for: the body slowed to the hand-over speed in advance and lifted off 15 kt slower, below the
    // type's lift-off speed, then over-sped after its target - pat window, a light single; the trail-follower's own limits handle the dip)
    return air ? Infinity : vMin;
  }
  // ---- (round 8, item 2) SIDE SLIPS. A body on wheels moves along its nose. The target's way has corners where one kind of target hands over to the next - a landing plan rolls straight on to
  // the first report of the turn-off and the way to the next report leaves it 47-74 deg aside; two reports a metre off a taxi line - and a body that reached such a corner at 9-18 kt could
  // turn its nose at 10-20 deg/s only: it slid up to 64 deg sideways for 1-2 s, or stopped nearly dead. So the target itself takes the corner as an aircraft does: its position is the mean of
  // its way over +-W s (cornerCut), which begins the turn before the corner and ends it as far behind it, at the reported speed. W is what the turn needs, tan(turn / 2) / turn rate, for a
  // turn rate of <= CS_LAT m/s2 lateral and CS_W deg/s; where that would pass more than CS_DEV m inside the corner, or bring a wheel off the pavement that the corner itself keeps on it, a
  // tighter turn (up to CS_LATX, CS_WX). No corner, no change. The way is sampled on a fixed time grid (the same at every frame rate), without side effects, as groundAhead does [inf]
  // tr._cs = { g: Map(grid index -> [x, z, v] | null: no moving ground target there), C: [[t of the corner, W ms, turn rate rad/s]], t }
  cornerScan(tr, o, t) {
    const T = tr.dims, c = tr.ctl, X = tr._cs;
    if (!c || !c.ground || !o.ground || o.hideSeg || o.before || o.stop || !T || T.cls === 'heli' || tr.vehicle || tr.cutting || tr.stale || Math.hypot(o.x, o.z) > GROUND_VIEW_M) { if (X && !(o.stop && o.ground)) tr._cs = null; return; }
    // (a body at rest or just starting looks no further than it did: a path asked for before the aircraft's heading was known - in the frame it was first drawn - was planned from the wrong one)
    if (Math.abs(c.v) < 0.5) { tr._cs = null; return; }
    const i0 = Math.floor(t / CS_G); let S = X;
    if (!S || t < S.t || t - S.t > 1500) S = tr._cs = { g: new Map(), C: [], t, i: null };
    S.t = t; if (S.i === i0) return; const first = S.i == null; S.i = i0;
    const F = tr.fx, n = F.length, tLast = n ? F[n - 1].t : 0, i1 = i0 + Math.ceil(CS_H * 1000 / CS_G), q = this._tgtCs || (this._tgtCs = {});
    const rp = tr.restPose, rh = tr._raw, xp = tr.xplan, lu = this._luRung, pk = this._peekKeys; this._peekKeys = [];
    const at = (i) => { const tq = i * CS_G; if (tq >= tLast) return undefined; const P = tr.xplan, inX = P && tq >= P.t0 && tq <= P.t1;
      if (!inX) { let k = n - 1; while (k > 0 && F[k - 1].t > tq) k--; if (k < 1 || !F[k - 1].ground || !F[k].ground) return null; }
      q.peek = true; const r = this.target0(tr, tq, q); return r.before || !r.ground || r.hideSeg || r.stop || !((r.gs || 0) > 0.3) ? null : [r.x, r.z, r.gs]; };
    let fresh = first;
    try {
      // (the way known so far stands while three points of it, sampled again, have not moved: a new report may have changed it)
      if (!fresh) for (const k of [i0 + 2, i0 + 12, i0 + 32]) { const e = S.g.get(k); if (e === undefined) continue; const w = at(k); if (w !== undefined && (w == null) !== (e == null) || (w && Math.hypot(w[0] - e[0], w[1] - e[1]) > 0.05)) { fresh = true; break; } }
      for (const k of [...S.g.keys()]) if (k < i0 - 14 || (fresh && k > i0)) S.g.delete(k);
      for (let i = first ? i0 - 1 : i0; i <= i1; i++) { const e = S.g.get(i); if (e !== undefined) continue; const w = at(i); if (w === undefined || tr.xplan !== xp) break; S.g.set(i, w); }
    } finally { if (tr.xplan !== xp) { for (const k of this._peekKeys) tr.routeCache.delete(k); tr.xplan = xp; } this._peekKeys = pk; tr.restPose = rp; tr._raw = rh; this._luRung = lu; }
    // the corners: at each grid point the shortest half-window whose turn the nose can follow
    S.C.length = 0; const G = S.g, get = (i) => G.get(i) || null, D2 = D2R, R0 = Math.max(4, 0.8 * turnR(T));
    const dir = (i) => { const a = get(i - 1), b = get(i + 1); if (!a || !b) return null; const dx = b[0] - a[0], dz = b[1] - a[1]; return Math.hypot(dx, dz) > 0.15 ? bearR(dx, dz) : null; };
    const kMax = Math.floor(CS_WMAX * 1000 / CS_G), cand = [];
    for (let i = i0 - kMax; i <= i1 - 1; i++) { const p = get(i); if (!p || p[2] < 1) continue; const v = p[2];
      const wl = (lat, w) => Math.min(w * D2, lat / v, v / R0), need = (w) => { for (let k = 1; k <= kMax; k++) { const a = dir(i - k), b = dir(i + k); if (a == null || b == null) return k === 1 ? null : [k - 1, turnOf(k - 1)]; const d = Math.abs(wrapPi(b - a)); if (d > CS_TURN * D2) return null; if (Math.tan(d / 2) <= w * k * CS_G / 1000) return k === 1 ? null : [k, d]; } return [kMax, turnOf(kMax)]; };
      const turnOf = (k) => { const a = dir(i - k), b = dir(i + k); return a == null || b == null ? 0 : Math.abs(wrapPi(b - a)); };
      const N = need(wl(CS_LAT, CS_W)); if (!N || !(N[1] > 8 * D2)) continue;
      { const a = dir(i - N[0]), m = dir(i), b = dir(i + N[0]), h1 = m == null || a == null ? 0 : Math.abs(wrapPi(m - a)), h2 = m == null || b == null ? 0 : Math.abs(wrapPi(b - m)); cand.push([i, N, wl, need, v, Math.min(h1, h2) / Math.max(h1, h2, 1e-6)]); } }
    // (the middle of each turn only: the grid points on either side of a corner see it too)
    for (let j = 0; j < cand.length;) { let k = j; while (k + 1 < cand.length && cand[k + 1][0] === cand[k][0] + 1) k++; const any = cand.slice(j, k + 1).some(q => q[5] >= 0.2), md = (j + k) >> 1;
      for (let m = j; m <= k; m++) if (any ? cand[m][5] < 0.2 : m !== md) cand[m] = null; j = k + 1; }
    for (const Q of cand) { if (!Q) continue; const [i, N, wl, need, v] = Q;
      let W = Math.min(CS_WMAX, Math.max(N[0] - 1, Math.tan(Math.min(N[1], 2.2) / 2) / wl(CS_LAT, CS_W) * 1000 / CS_G) * CS_G / 1000);
      const N2 = need(wl(CS_LATX, CS_WX)), W0 = N2 ? Math.min(W, Math.max(0.25, Math.tan(Math.min(N2[1], 2.2) / 2) / wl(CS_LATX, CS_WX))) : 0.25, dev = (w) => w * v * Math.sin(N[1] / 2) / 2;
      if (dev(W) > CS_DEV) W = Math.max(W0, 2 * CS_DEV / (v * Math.sin(N[1] / 2)));
      if (T.track && !this.csWheels(tr, S, T, i, W) && this.csWheels(tr, S, T, i, 0)) { let w = W; while (w > W0 + 0.05 && !this.csWheels(tr, S, T, i, w)) w = Math.max(W0, w - 0.25); if (!this.csWheels(tr, S, T, i, w)) this.counters.cornerGrass = (this.counters.cornerGrass || 0) + 1; W = w; }
      S.C.push([i * CS_G, W * 1000, N[1] / Math.max(0.25, 2 * W)]); this.counters.cornerCut = (this.counters.cornerCut || 0) + 1; }
  }
  // are the wheels on drawn pavement at a corner (grid point i) taken with half-window W, half a window before and after it too
  csWheels(tr, S, T, i, W) {
    for (const k of [-0.5, 0, 0.5]) { const t = i * CS_G + k * W * 1000, p = this.csMean(S, t, W * 1000), a = this.csMean(S, t - 150, W * 1000), b = this.csMean(S, t + 150, W * 1000); if (!p || !a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) continue;
      if (samples(T, p[0], p[1], toDeg(bearR(b[0] - a[0], b[1] - a[1]))).gear.some(g => !this.paved(g[0], g[1]))) return false; }
    return true;
  }
  csAt(S, t) { const u = t / CS_G, i = Math.floor(u), a = S.g.get(i), b = S.g.get(i + 1), f = u - i; if (!a) return b && f > 0.999 ? b : null; if (!b) return f < 0.001 ? a : null; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
  csMean(S, t, W) { if (W < 20) return this.csAt(S, t); let x = 0, z = 0; for (let k = -8; k <= 8; k++) { const q = this.csAt(S, t + W * k / 8); if (!q) return null; const w = k === -8 || k === 8 ? 0.5 : 1; x += q[0] * w; z += q[1] * w; } return [x / 16, z / 16]; }
  // does the way ahead (cornerScan's samples) lie off the runway RW_SOON_MS from now
  offRwySoon(tr, t) { const q = tr._cs && this.csAt(tr._cs, t + RW_SOON_MS); return !!q && !this.runwayStrict(q[0], q[1], 0); }
  // the half-window (ms) at time t: full from W before a corner to W after it, growing and shrinking by 1 s/s around it, and never over the end of the moving way
  csWin(S, t) {
    let W = 0; for (const c of S.C) { const d = Math.abs(t - c[0]), w = d <= c[1] ? c[1] : 2 * c[1] - d; if (w > W) W = w; }
    if (W < 20) return 0; const ok = (q) => !!this.csAt(S, q);
    if (!ok(t - W)) { let a = 0, b = W; for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (ok(t - m)) a = m; else b = m; } W = a; }
    if (!ok(t + W)) { let a = 0, b = W; for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (ok(t + m)) a = m; else b = m; } W = a; }
    return W;
  }
  cornerCut(tr, t, o) {
    const S = tr._cs; if (!S || !S.C.length || !o.ground || o.stop) return; const W = this.csWin(S, t); if (W < 20) return;
    const p0 = this.csAt(S, t), p = this.csMean(S, t, W); if (!p0 || !p) return;
    // (while the window is short, as an offset on the target's own position; then the mean itself - where a plan hands over to the reports the target steps up to 3 m aside within one frame)
    const k = Math.max(0, 1 - W / CS_G), vx = o.vx || 0, vz = o.vz || 0; o.x = p[0] + (o.x - p0[0]) * k; o.z = p[1] + (o.z - p0[1]) * k;
    const Wa = this.csWin(S, t - 100), Wb = this.csWin(S, t + 100), a = this.csMean(S, t - 100, Wa), b = this.csMean(S, t + 100, Wb), a0 = this.csAt(S, t - 100), b0 = this.csAt(S, t + 100);
    if (a && b && a0 && b0) { o.vx = (b[0] - a[0]) / 0.2 + (vx - (b0[0] - a0[0]) / 0.2) * k; o.vz = (b[1] - a[1]) / 0.2 + (vz - (b0[1] - a0[1]) / 0.2) * k; o.gs = Math.hypot(o.vx, o.vz); }
    o.cornerW = 0; for (const c of S.C) if (Math.abs(t - c[0]) <= 2 * c[1]) o.cornerW = Math.max(o.cornerW, c[2]);
    o.y = this.groundY(o.x, o.z);
  }
  ctlGround(tr, T, c, o, dt) {
    // (the 'behind' mode is for a TOUCHDOWN - a body that comes from the air; a body created on the ground follows its trail at once)
    if (!c.ground || !c.trail) { c.behind = !c.ground || !!c.td; c.behindT = null; c.mergeT = null; c.td = false; c.ground = true; c.vy = 0; c.trail = { x: [c.x], z: [c.z], s: [0] }; c.s = 0; c.lock = null; c.hw = 0; c.po = [0, 0];
      // (round 6, H1) a body CREATED on the ground while its target rolls (an aircraft first drawn mid-roll, the start of a replay) has a trail with a
      // direction from its first frame: on a one-point trail the clamp to the trail end stopped it dead in that frame - a single drawn from a 49-kt
      // landing roll started from 0 kt and ran 110 m behind its target
      if (!c.behind && c.v > 1) { const f0 = hvR(c.psi); c.trail = { x: [c.x - f0[0], c.x], z: [c.z - f0[1], c.z], s: [0, 1] }; c.s = 1; this.counters.createSeed = (this.counters.createSeed || 0) + 1; } }
    // (round 4, E6) REST LOCK: a body standing still whose target rests (a rest pose, a planned wait, a stop) within REST_LOCK_M - the
    // position error of a GA ADS-B fix - keeps its pose exactly: no trail is laid from the target's centimetre jitter, no pivot
    // toward a new rest heading, no physics re-placement (GroundPhysics places a locked body where it is drawn). It moves again only
    // when the target moves away (a fix moved the aircraft beyond its position error) or starts to move (> 0.5 m/s), from its own
    // pose on a fresh trail. Before: parked aircraft swung on position jitter (up to 176 deg in a few s), 0.07-0.14-m hops at the
    // FBO spot of case S, a twitch at the hold; and the old trail behind a lined-up body yawed it ~5 deg at the start of the roll
    // (299.2 -> 294.4 -> 299.7 deg). The heading at rest is the one the body arrived with (its last motion) or, created at rest,
    // the rest pose's (spot / observed true heading / last track). A rest pose whose OBSERVED true heading differs by > 30 deg
    // (the aircraft was turned on the spot) releases it to turn [inf: REST_LOCK_M, 0.5 m/s, 30 deg]
    // (a planned roll releases the lock from its first cm/s: the body stood locked while its take-off roll had started, then jumped)
    if (!c.po) c.po = [0, 0];
    // (round 6, H7) a rest pose off the parking spots is the main-gear origin of the reported ANTENNA position (restOf toOrigin: up to 4.5 m behind it
    // for a long jet), while a moving target is the antenna position itself: a long aircraft that stops at a hold saw its target step back by that much,
    // turned round on the spot to drive there and back again - a business jet turned twice through 360 deg at its hold in 40 s. Such a rest target
    // is taken as reached within that distance + 1.5 m [inf: 1.5 m]
    const dAnt = T && T.cls !== 'heli' && T.ant != null && T.xMain != null ? Math.abs(T.xMain - T.ant) : 0, rLock = dAnt > 1.5 && !(o.rest && o.rest.spot) ? Math.max(REST_LOCK_M, dAnt + 1.5) : REST_LOCK_M;
    { const atRest = o.stop || (!o.rollSeg && (o.gs || 0) < 0.3), dT = Math.hypot(o.x + c.po[0] - c.x, o.z + c.po[1] - c.z);
      // (an observed true heading > 30 deg off: one pivot to it, then locked again)
      // (and a planned LINE-UP: the nose is brought onto the runway heading before the body is held - case S was held 5.5 deg off the
      // 28L axis at the end of its line-up turn and yawed onto it at the start of the roll)
      // (and any PLANNED wait with a heading - the pivot a take-off plan gives a body before it taxis off at an angle: the lock held
      // a weekend single-engine piston at its arrival heading through its 10-s pivot wait, and it pivoted 134 deg after its target had left)
      const dH = o.hd != null ? Math.abs(wrapPi(o.hd - c.psi)) : 0, planned = !!o.planWait;
      // (round 7 iteration 2, Q1) a resting target a few metres behind or beside a body at rest - the antenna's offset, a creeping Hermite, the scatter of the fixes - is where it stands:
      // a light single turned through 171 deg on its spot for a target 3 m behind it, a business jet through 168 deg
      const fwR = T && T.cls !== 'heli' && !tr.vehicle, fR = hvR(c.psi), beh = atRest && fwR && !c.push && Math.abs(c.v) < 0.3 && dT > rLock && dT <= STAY_M && (o.x + c.po[0] - c.x) * fR[0] + (o.z + c.po[1] - c.z) * fR[1] < Math.cos(STAY_DEG * D2R) * dT, rLk = beh ? STAY_M : c.lock && atRest && o.rest && fwR && !c.push ? Math.max(rLock, HOP_MIN_M) : rLock;
      // (and a heading that was only assumed - a parked aircraft drawn before its true heading was heard - is corrected by a fade, not by a turn that never happened)
      if (Math.abs(c.v) > 0.5) c.guess = false;
      if (c.guess && atRest && !planned && fwR && o.hd != null && o.rest && o.rest.hdgReal && !tr.cutting) { if (dH > 30 * D2R && tr.disp.alpha > 0.5) { tr.cutting = 'hdg'; this.counters.cut_hdg = (this.counters.cut_hdg || 0) + 1; } else c.guess = false; }
      c.pivotObs = !!(atRest && o.hd != null && tr.cutting !== 'hdg' && ((dT < (c.pivotObs ? rLk : 0.5) && o.rest && o.rest.hdgReal && dH > (c.pivotObs ? 2 : 30) * D2R) || (planned && dT < REST_LOCK_M && Math.abs(c.v) < 0.3 && dH > (c.pivotObs ? 0.3 : o.softHd ? SOFT_HD : 1) * D2R)));
      // (F3: the trail restarts at the body, so the pivot offset is folded into it; a lock keeps the absolute pose, offset included)
      if (c.lock && (!atRest || dT > rLk || c.pivotObs)) { c.lock = null; c.trail = { x: [c.x], z: [c.z], s: [0] }; c.s = 0; c.hw = 0; c.po = [0, 0]; this.counters.restUnlock = (this.counters.restUnlock || 0) + 1; }
      // (round 4 iteration 2, F4: a body GroundPhysics pushed clear - c.push - drives to its new pose and locks only on arrival)
      if (c.push && (!atRest || dT < 0.15)) c.push = false;
      else if (!c.lock && atRest && Math.abs(c.v) < 0.05 && dT < (c.push ? 0.15 : rLk) && !c.behind && !c.pivotObs) { c.lock = { x: c.x, z: c.z, psi: c.psi, t: this._stepT }; c.po = [0, 0]; this.counters.restLock = (this.counters.restLock || 0) + 1; }
      if (c.lock) { c.x = c.lock.x; c.z = c.lock.z; c.psi = c.lock.psi; c.v = 0; c.vx = c.vz = 0; c.w = 0; c.pv = 0; c.y = this.groundY(c.x, c.z); return; } }
    // a body that reaches the ground AHEAD of its target (it touched down beyond it) must not turn round to drive back along a
    // trail laid behind it: it holds its line and brakes until the target is ahead of it again, then follows (fix round 1)
    // (round 4, E7: also while the target is level with it or < 1 m ahead - it then rolls on at the target's speed; a target 0-1 m
    // behind at the touchdown was the end of a backward trail, and the body stood still for one frame at 80 kt: case P, 0.000 m
    // against 1.38 m per frame)
    if (c.behind) {
      const f = hvR(c.psi), ahead = (o.x - c.x) * f[0] + (o.z - c.z) * f[1], lat = Math.abs((o.x - c.x) * f[1] - (o.z - c.z) * f[0]);
      // (only while the target is on the body's line - a body created with a wrong heading, its target beside it, follows the trail)
      // (round 4: and only while the target moves along the body's heading (within 30 deg) and for at most BEHIND_S - a landing roll
      // whose target turned round for a back-taxi was driven on straight down the runway at 8.5 kt until it was 150 m away and cut)
      const tAl = (o.gs || 0) < 1 || ((o.vx || 0) * f[0] + (o.vz || 0) * f[1]) / o.gs > Math.cos(30 * D2R);
      if (c.behindT == null) c.behindT = this._stepT;
      // (the time limit ends it only once the target is >= 0.3 m ahead: released with the target still behind, the body's new
      // trail pointed back and it stood still for a frame at 28 kt)
      // (and, behind, only while it is on the body's line: within 3 m or 0.3 x the distance - a touch-and-go body 15 m beside its
      // centreline target rolled on straight over the grass)
      // (round 4 iteration 3, F1: released only once the target leads by more than the follower's own lead - 1.5 frames of travel, >= 1 m:
      // released at 1 m with 3.5 m of travel per frame, the new trail held the body to 1 m - one frame at 20 kt in case P's landing roll)
      const leadR = Math.max(1, 1.5 * c.v * dt);
      const hold = c.v > 1 && tAl && ((ahead < -1 && lat < Math.max(3, -0.3 * ahead)) || (ahead < leadR && lat < 3 && (ahead < 0.3 || this._stepT - c.behindT < BEHIND_S * 1000)));
      // (round 6, H1) MERGE: a body still moving (> 1 m/s) whose moving target (> 0.5 m/s, within 90 deg of its nose, < 15 m away) is not yet
      // ahead of it by the follower's own lead but has left the body's line (> 3 m beside it, or turned
      // > 30 deg away: a planned landing roll swinging toward the runway edge for its back-taxi turn, a hover-taxi turning into its next fix)
      // stays in this mode and STEERS onto the target's line (a pursuit point MERGE_LD s ahead on it), its speed rate-limited from its own as
      // above and held down while its nose is turning; once the target leads it is released onto its trail. Released at once, its new
      // trail ran from the body to a target level with it and beside it: no direction, and the clamp to the trail end stopped it dead
      // (14.3 -> 0 kt in one frame, then a 14-deg pivot in place) [inf: 15 m, 90 deg, MERGE_LD, MERGE_S]
      const tCos = (o.gs || 0) > 0.5 ? ((o.vx || 0) * f[0] + (o.vz || 0) * f[1]) / o.gs : 1, dTo = Math.hypot(o.x - c.x, o.z - c.z);
      if (!hold && c.mergeT == null) c.mergeT = this._stepT;
      // (only while the target is not yet ahead by the follower's lead: a target that leads is followed on its trail)
      const merge = !hold && c.v > 1 && (o.gs || 0) > 0.5 && !o.stop && tCos > 0 && dTo < 15 && ahead < leadR && this._stepT - c.mergeT < MERGE_S * 1000 && T && !tr.vehicle;
      if (hold) c.mergeT = null;
      if (hold || merge) {
        const aDec = Math.max(o.gs, c.v) > 15 ? LIM.rollDec : LIM.taxiDec, aAcc = Math.max(o.gs, c.v) > 15 ? (LIM.rollAcc[T ? T.cls : 'unknown'] || 2.5) : LIM.taxiAcc;
        // (round 4: a target behind lets the body slow gently - 0.3 m/s per m, >= 0.9 x its speed - not to 0.8 x: case P lost 8 kt in 2 s
        // after the touchdown and then sped up again to rejoin)
        // A lead of up to 1.5 frames is the follower's own (the body is integrated one step past the sampled target): it rolls on
        // at the target's speed
        const lead = Math.max(1, 1.5 * c.v * dt), xs = Math.max(0, -ahead - lead);
        // (level with it: 0.5 m/s below the target - not 0.97 x, 1.2 m/s at 80 kt - until the target is 1 m ahead)
        // (round 5 iteration 3, G2) the target's speed is its PATH speed over the next 0.3 s where its speed field disagrees with its motion by
        // more than 0.5 m/s (a fix-to-fix Hermite whose field reads the reported 31 kt at its first fix while its positions cover 40-45 kt:
        // the body braked to the field), and the body anticipates its target's abrupt slow-downs as a trail-following body does (groundAhead): a
        // planned landing roll handing over to the fixes braked the body at 5 m/s2 (36 -> 18 kt in 0.3 s before)
        // (round 6, H1: helicopters too - a hover-taxi held at 18 kt behind its touchdown stopped dead where its target turned into a 5-kt fix)
        // (round 6, H1: planned at the braking the body will have once released - G_DEC on a roll, LIM.taxiDec below 15 m/s - and braked to it at up to
        // 1.5 x that, as a trail-following body is: planned at G_DEC while held at the 2-m/s2 hold braking, a hover-taxi fell behind its own
        // anticipation and reached its slowed target at 10 kt above its speed)
        const rB = Math.max(o.gs || 0, c.v) > 15, aPB = rB ? G_DEC : LIM.taxiDec;
        const fwB = T && !tr.vehicle, vA = fwB ? this.groundAhead(tr, c, o, Math.max(0, ahead), aPB) : Infinity;
        const og = fwB && this._gaV0 != null && Math.abs(this._gaV0 - (o.gs || 0)) > 0.5 ? this._gaV0 : (o.gs || 0);
        let vT = ahead < -1 ? Math.max(og - 0.3 * xs - 0.3, og * 0.8, 0) : Math.max(og - 0.5, og * 0.97, 0);
        const aTs = tr._ogsB != null ? (tr._ogsB - (o.gs || 0)) / dt : 0, aT = Math.max(0, aTs); tr._ogsB = o.gs || 0;
        // (round 6, H1: a target that speeds up for take-off again - a touch-and-go - while the body is still ahead of it: the body rolls on with it; braked to
        // 0.8 x its speed for its lead, a single 25 m ahead slowed to 37 kt and lifted off at 44 kt, below its stall speed)
        // (round 10, T-186: not on a roll-out whose reports take off no more: the last of them made a target gain 2 kt, and the body, braked for its lead, gained 4)
        const tUp = aTs < -0.2 && Math.max(o.gs || 0, c.v) > 15 && T && T.cls !== 'heli' && this.fliesOn(tr) !== false;
        if (tUp) vT = Math.max(vT, 0.97 * og);
        const antB = vA < vT; if (antB) { vT = vA; this.counters.groundAnticip = (this.counters.groundAnticip || 0) + 1; }
        // (braking toward it at <= 2 m/s2 while the lead is the follower's own - the 3.5-m/s2 roll limit was a jolt right after
        // case P's touchdown; a body really ahead brakes at the roll limit: a body 20 m ahead of a target braking at 3 m/s2
        // overran it by 55 m, turned round and was cut)
        // (and never more gently than the target itself brakes: a business jet whose landing roll braked at 3.6 m/s2 was followed
        // at 2 m/s2 and rolled 60 m ahead of it into the U-turn, then was cut)
        // (round 5 iteration 3, G2: a body ahead of or faster than its target brakes as hard as the target does and no harder - aT + 0.1, was
        // + 0.2 - up to 5 m/s2. Capped at LIM.rollDec in an intermediate tree of this iteration, a large business jet rolled 17 m ahead of its
        // planned landing roll braking at 3.7 m/s2, into the plan's back-taxi turn, stopped there and pivoted while its target ran on, and was
        // cut 155 m away: the case this rule was made for in round 4. The anticipation above starts the braking earlier)
        // (round 6, H1: never harder than LIM.rollDec now - the merge below steers a body that runs on past its target's turn onto the target's line, the
        // case the 5 m/s2 was kept for; a planned roll braking at 5-8 m/s2 was copied by the body)
        // (and up to 1 m/s2 harder than the target when it is ahead of it: at the target's own braking it stayed 2.4 m ahead all the way into the
        // target's turn-off)
        let aB = xs > 0 || c.v > o.gs + 1 ? Math.max(aDec, Math.min(aT + (xs > 0 ? 1.0 : 0.1), LIM.rollDec)) : Math.min(aDec, Math.max(2.0, aT + 0.5));
        if (antB) aB = Math.max(aB, rB ? LIM.rollDec : 1.5 * LIM.taxiDec);
        let fM = f, wM = 0;
        // (the pursuit point: the first of the target's future positions - sampled by groundAhead - at least Ld from the body and ahead of it, else the last
        // one ahead; steered at the rate of the arc through it. In the hold too, at taxi speed: a body 2.4 m ahead of its target rolled straight on past the target's turn-off, was released beside it and slowed to 0.6 kt)
        let PP = null; if (fwB && Math.max(o.gs || 0, c.v) < 15) { const Ld = Math.max(6, MERGE_LD * 0.8 * Math.max(c.v, o.gs || 0)); for (const q of this._gaP) { const dx = q[0] - c.x, dz = q[1] - c.z, dL = Math.hypot(dx, dz); if (dL < 1 || dx * f[0] + dz * f[1] < 0.2 * dL) continue; PP = [dx, dz, dL]; if (dL >= Ld) break; } }
        const eP = PP ? wrapPi(bearR(PP[0], PP[1]) - c.psi) : 0;
        if (PP && PP[2] > 2.5) {
          const wMx = Math.min(LIM.wGround * D2R, LIM.latGround / Math.max(c.v, 0.3));
          wM = clamp(2 * c.v * Math.sin(eP) / PP[2], -wMx, wMx) * dt; c.psi = wrapPi(c.psi + wM); fM = hvR(c.psi);
          // (the way ahead more than 20 deg off the nose: slower, so that it turns inside its limits - never below walking speed)
          const mis = Math.abs(eP) / D2R; if (mis > 20) vT = Math.min(vT, Math.max(1.2, Math.sqrt(LIM.latGround * PP[2] / (2 * Math.sin(Math.min(Math.abs(eP), Math.PI / 2))))));
          this.counters.groundMerge = (this.counters.groundMerge || 0) + 1; }
        // (round 6, H4: and never faster on a planned LANDING roll - the body touched down at 59.5 kt behind a roll-out planned from 61.3 kt,
        // sped up 0.4 m/s within the first second with its nose still up, and read 'Take-off roll' for 2.5 s of a full-stop landing)
        // (but it follows a reconstructed roll that is more than 4 kt faster - a touch-and-go rolling on at 67 kt after a 56-kt touchdown: held at 56 kt the
        // body fell 50 m behind and climbed out at 82 kt to catch up)
        const noUp = !tUp && ahead < -1 || (o.planPh === 'landing_roll' && (o.gs || 0) < c.v + 2);
        c.v = clamp(vT, c.v - aB * dt, noUp ? c.v : c.v + aAcc * dt); const ox = c.x, oz = c.z; c.x += fM[0] * c.v * dt; c.z += fM[1] * c.v * dt;
        c.vx = (c.x - ox) / dt; c.vz = (c.z - oz) / dt; c.y = this.groundY(c.x, c.z); c.w = wM / dt; c.trail = { x: [c.x], z: [c.z], s: [0] }; c.s = 0; c.hw = 0; c.po = [0, 0];
        c.pv = 0; this.counters.groundAhead = (this.counters.groundAhead || 0) + 1; return;
      }
      c.behind = false; c.behindT = null; c.mergeT = null; tr._ogsB = null;
      // (round 4 iteration 3, F1) released on a roll, the body's offset BESIDE the target's line (a touchdown 0.5-1 m beside the centreline)
      // is not driven out at once: the new trail starts on the target's line and the offset fades over max(30 m, 1.5 s) of the roll -
      // released with the trail starting at the body, its first metre pointed 15-30 deg at the centreline and the body yawed 4 deg in
      // 0.3 s while it moved 0.7 m sideways (a landing roll at 51 kt) [inf: 30 m, 1.5 s, 5 m]
      if (c.v > 5 && (o.gs || 0) > 1) { const ux = (o.vx || 0) / o.gs, uz = (o.vz || 0) / o.gs, lat = -(c.x - o.x) * uz + (c.z - o.z) * ux;
        if (Math.abs(lat) > 0.05 && Math.abs(lat) < 5) { const ox = -uz * lat, oz = ux * lat; c.trail = { x: [c.x - ox], z: [c.z - oz], s: [0] }; c.s = 0; c.hw = 0;
          c.po = [ox, oz]; c.poFade = Math.max(30, 1.5 * c.v); this.counters.behindLatFade = (this.counters.behindLatFade || 0) + 1; } }
      // (round 6, H1) released while still moving with a one-point trail - the target level with or beside the body (a planned landing roll
      // swinging toward the runway edge for its back-taxi turn 3 m beside the body, 14 deg off its nose; a hover-taxi turning 64 deg into its next
      // fix): the trail gets a point 1 m behind its start along the body's nose, so it has a direction. The body runs on from its OWN speed
      // (rate-limited at the follower's limits, past the trail end where needed) and turns onto the target's path as the target's points are laid
      // ahead of it. With no direction the clamp to the one-point trail stopped it dead: 14.3 -> 0 kt in one frame, then a 14-deg pivot in place
      // (not for a body at walking speed, nor when the target moves more than 90 deg away from the nose - a back-taxi that loops round on the
      // runway: there the old clamp's stop from < 1.2 m/s is the gentler way, the seeded body ran on 3 m past a target turning back, was
      // restarted behind it and fell 51 m behind - an engine cut)
      // (a helicopter: along the way it MOVES - it may touch down moving sideways: a hover at 6 kt, 104 deg off its nose, stopped dead at the touchdown)
      const hG = !!(T && T.cls === 'heli'), f0 = hG ? (Math.hypot(c.vx, c.vz) > 0.5 ? [c.vx / Math.hypot(c.vx, c.vz), c.vz / Math.hypot(c.vx, c.vz)] : null) : hvR(c.psi);
      const tCosR = f0 && (o.gs || 0) > 0.5 ? ((o.vx || 0) * f0[0] + (o.vz || 0) * f0[1]) / o.gs : -1;
      if (f0 && Math.abs(c.v) > (hG ? 0.5 : 1.2) && (tCosR > 0 || hG) && c.trail.x.length === 1) { const x0 = c.trail.x[0], z0 = c.trail.z[0];
        c.trail = { x: [x0 - f0[0], x0], z: [z0 - f0[1], z0], s: [0, 1] }; c.s = 1; c.hw = 0; this.counters.releaseSeed = (this.counters.releaseSeed || 0) + 1; }
    }
    // (round 4 iteration 3, F9) a body at rest whose target starts to move from just behind or beside it, along its nose (a route that
    // begins at the fix 1-3 m behind the parked pose), waits where it is - nose held, no trail laid - until the target is ahead of it:
    // the trail used to run back to the target first, and a C182 leaving its hangar pivoted 80 deg right toward it and 80 deg back as
    // the target passed, its wings over the hangar for ~6 s [inf: REST_LOCK_M + 1 m, 60 deg]
    if (Math.abs(c.v) < 0.3 && !c.pivotObs && !o.stop && (o.gs || 0) > 0.3 && T && T.cls !== 'heli' && !tr.vehicle) { const f = hvR(c.psi), dx = o.x + c.po[0] - c.x, dz = o.z + c.po[1] - c.z, ahead = dx * f[0] + dz * f[1];
      if (Math.hypot(dx, dz) < rLock + 1 && ahead < 0.5 && ((o.vx || 0) * f[0] + (o.vz || 0) * f[1]) / o.gs > Math.cos(60 * D2R)) {
        // (round 6, H1: the pivot offset is folded into the new trail - kept, it was added again at every restart of the wait and a single waiting at a hold
        // jumped 0.8 m sideways four times at 0 kt)
        c.v = 0; c.vx = c.vz = 0; c.w = 0; c.pv = 0; c.trail = { x: [c.x], z: [c.z], s: [0] }; c.s = 0; c.hw = 0; c.po = [0, 0]; c.y = this.groundY(c.x, c.z);
        this.counters.restWaitBehind = (this.counters.restWaitBehind || 0) + 1; return; } }
    // (round 6, H7) a body that has stopped (or creeps) with its nearly standing target just behind it - the step back to the main-gear origin above, a
    // Hermite creeping back into its rest pose - waits there for the rest lock instead of turning round for it
    // (round 10) and every fixed-wing body still rolling out (< ROLL_OUT_V) when its target comes to rest at a pose within the lock distance that is not ahead of its nose: the way in ends at the first report of
    // the stand, the rest pose is the median of all of them, up to 1.5 m away. A body that had already stopped was locked and stood; one that came half a second later, at 0.3 m/s, turned round for it (38 deg in 2 s)
    const rst = !!(o.stop && o.rest && !c.push);
    if (Math.abs(c.v) < (rst ? ROLL_OUT_V : 0.6) && !c.pivotObs && !o.planWait && (o.gs || 0) < 0.6 && T && T.cls !== 'heli' && !tr.vehicle && (dAnt > 1.5 || rst)) { const f = hvR(c.psi), dx = o.x + c.po[0] - c.x, dz = o.z + c.po[1] - c.z, ahead = dx * f[0] + dz * f[1], dq = Math.hypot(dx, dz);
      if (dq < rLock && ((ahead < 0 && Math.abs(dx * f[1] - dz * f[0]) < 0.5 * -ahead + 0.5) || (rst && dq > 0.05 && ahead < Math.cos(STAY_DEG * D2R) * dq))) {
        c.v = Math.max(0, Math.abs(c.v) - LIM.taxiDec * dt); c.x += f[0] * c.v * dt; c.z += f[1] * c.v * dt; c.vx = f[0] * c.v; c.vz = f[1] * c.v; c.w = 0; c.pv = 0; c.trail = { x: [c.x], z: [c.z], s: [0] }; c.s = 0; c.hw = 0; c.po = [0, 0]; c.y = this.groundY(c.x, c.z);
        this.counters.restStepBack = (this.counters.restStepBack || 0) + 1; return; } }
    // (round 7, N1) a body that starts from rest beside its target's line - its rest pose is held within REST_LOCK_M of the reported one - joins the line gradually: the new trail
    // starts on the line abeam the body, and the offset beside it fades over >= 12 m (a slip of <= 5 deg). Its trail used to run from the body straight to the target: 0.5 m
    // beside it and 2.5 m ahead, video P's hero turned 17 deg left at its hold bar and 21 deg right again within 8 s [inf: 40 deg, 12 m, 11 x]
    if (c.trail.x.length === 1 && Math.abs(c.v) < 0.5 && !c.pivotObs && !c.push && !o.stop && (o.gs || 0) > 0.1 && Math.hypot(o.vx || 0, o.vz || 0) > 0.05 && T && T.cls !== 'heli' && !tr.vehicle && !(c.po[0] || c.po[1])) {
      const vq = Math.hypot(o.vx, o.vz), ux = o.vx / vq, uz = o.vz / vq, f = hvR(c.psi), dx = o.x - c.x, dz = o.z - c.z, al = dx * ux + dz * uz, bx = o.x - ux * al, bz = o.z - uz * al, lat = Math.hypot(bx - c.x, bz - c.z);
      if (ux * f[0] + uz * f[1] > Math.cos(40 * D2R) && al > 0.05 && al < 8 && lat > 0.05 && lat < rLock + 1) { c.trail = { x: [bx], z: [bz], s: [0] }; c.s = 0; c.hw = 0; c.po = [c.x - bx, c.z - bz]; c.poFade = Math.max(12, 11 * lat); this.counters.startOnLine = (this.counters.startOnLine || 0) + 1; } }
    const cls = T ? T.cls : 'unknown';
    // (review round 3: a planned take-off / landing roll is a roll from its first metre - below 15 m/s the taxi limit of
    // 1.2 m/s2 left the body behind a 1.5 m/s2 SF50 roll)
    const roll = o.rollSeg || Math.max(o.gs, c.v) > 15;
    const aAcc = roll ? (LIM.rollAcc[cls] || 2.5) : LIM.taxiAcc, aDec = roll ? LIM.rollDec : LIM.taxiDec;
    { const Tq = c.trail, n = Tq.x.length; const dEnd = Math.hypot(o.x - Tq.x[n - 1], o.z - Tq.z[n - 1]);
      // a resting target's centimetre jitter is not a path (fix round 2: 0.6 -> 0.3 m - a 0.57-m placement offset of GroundPhysics
      // was filtered out as 'jitter' and the body stayed with its nose 1 sample inside a hangar)
      // (round 5 iteration 2, G5) while the body has run past the trail end - c.s beyond it - a target point that is still behind the body is not laid: the trail
      // would bend back from the old end to it and the body's place on it would jump; once the target is ahead of the body again it is laid)
      // (round 6, H1: a target that has turned off BESIDE the body is laid - the body ran on straight past a hover-taxi turning 100 deg at a fix)
      const pastEnd0 = c.s > Tq.s[n - 1] + 0.05, fh = hvR(c.psi), tAhead = (o.x - c.x) * fh[0] + (o.z - c.z) * fh[1], tLat = Math.abs((o.x - c.x) * fh[1] - (o.z - c.z) * fh[0]);
      const beside = pastEnd0 && tAhead < 0.3 && tLat > (T && T.cls === 'heli' ? 0.4 : 1.2) && tAhead > -0.5 * tLat && (o.gs || 0) > 0.5, pastEnd = pastEnd0;
      // (bounded, a safeguard: run past the end by more than its overrun allowance + 1 m, or with the target > max(10 m, 3 s of travel) away
      // and still not ahead, the trail restarts at the body and the target is laid - the body then follows it; counters.groundOverrunReset)
      if (pastEnd && tAhead < 0.3 && (c.s - Tq.s[n - 1] > Math.max(3, 0.6 * Math.abs(c.v)) + 1 || Math.hypot(o.x - c.x, o.z - c.z) > Math.max(10, 3 * Math.abs(c.v)))
        // (round 6, H1: and only once it has stopped - restarted while it moved, the new trail led back and the body stopped dead from 8 kt)
        && (Math.abs(c.v) < 0.6 || Math.hypot(o.x - c.x, o.z - c.z) > 40)) {
        c.trail = { x: [c.x], z: [c.z], s: [0] }; c.s = 0; c.hw = 0; c.po = [0, 0]; this.counters.groundOverrunReset = (this.counters.groundOverrunReset || 0) + 1;
        this.trailPush(c, o.x, o.z); }
      // (round 6, H1) a moving target that steps BACK along the trail by a little (< 3 m behind the trail end along its last direction, the
      // target itself moving forward along it) is not laid as a spur: a fix-following taxi handing over to the smoothed runway roll stepped
      // 0.9 m back, the trail ran end -> back -> forward again and the box-filtered body crawled 0.2 / 0.03 m per frame while it showed 18 kt; the
      // target crosses the old end again a few frames later and is laid from there
      else if (n >= 2 && (o.gs || 0) > 0.5 && !o.stop && (() => { let k = n - 2; while (k > 0 && Tq.s[n - 1] - Tq.s[k] < 0.5) k--; const L = Tq.s[n - 1] - Tq.s[k]; if (L < 0.2) return false;
        const ux = (Tq.x[n - 1] - Tq.x[k]) / L, uz = (Tq.z[n - 1] - Tq.z[k]) / L, al = (o.x - Tq.x[n - 1]) * ux + (o.z - Tq.z[n - 1]) * uz;
        return al < -0.05 && dEnd < 3 && ((o.vx || 0) * ux + (o.vz || 0) * uz) / o.gs > 0.5; })()) { this.counters.trailBackStep = (this.counters.trailBackStep || 0) + 1; }
      // (round 6, H7: nor is a standing target laid by a standing body within the lock distance whose trail starts anew - released only to turn onto its
      // first heading; a parked single turned 33 deg for its taxi route, then crept 0.8 m sideways to its target for 10 s, 'Parked')
      else if (!(o.stop && (dEnd < 0.3 || (n === 1 && !c.push && Math.abs(c.v) < 0.3 && dEnd < rLock))) && !(pastEnd && tAhead < 0.3 && !beside)) {
        // (round 5 iteration 3, G2) a body that has run past the trail end - along the last segment's direction - is anchored where it is
        // before the target is laid: the trail used to bend from its OLD end to the target, and the body's place on it jumped sideways by
        // its run-past x the bend (0.27 m in one frame at a taxi corner on an intermediate tree of this iteration, a body that had caught up with
        // a route target turning a corner: video S's hero, the plan's hero-motion gate failed)
        if (pastEnd) { const q = this.trailAt(Tq, c.s, true); this.trailPush(c, q[0], q[1]); this.counters.overrunAnchor = (this.counters.overrunAnchor || 0) + 1; }
        this.trailPush(c, o.x, o.z); } }
    const Tr = c.trail; let sEnd = Tr.s[Tr.s.length - 1]; const gap = Math.max(0, sEnd - c.s);
    // (round 6, H1) a body on a runway roll that has closed on its slower, still rolling target - a touchdown behind its target but 6 kt faster (pat
    // window) - goes back to the touchdown hold ('behind' above: it rolls on along its own line and brakes at the roll limit until the target leads
    // again) one step before it would be clamped to its trail end (57.5 -> 54.8 -> 51.2 kt in 0.2 s)
    if (roll && T && !tr.vehicle && T.cls !== 'heli' && c.v > 5 && !o.stop && (o.gs || 0) > 5 && c.v > o.gs + 0.5 && c.v * dt > gap && c.v - gap / dt > LIM.rollDec * dt && !c.reB) {
      const f = hvR(c.psi), lat = Math.abs((o.x - c.x) * f[1] - (o.z - c.z) * f[0]);
      if (((o.vx || 0) * f[0] + (o.vz || 0) * f[1]) / o.gs > Math.cos(15 * D2R) && lat < 2 && this.onRunway(c.x, c.z, 0)) {
        c.behind = true; c.behindT = null; c.mergeT = null; c.reB = true; this.counters.rollRehold = (this.counters.rollRehold || 0) + 1;
        this.ctlGround(tr, T, c, o, dt); c.reB = false; return; } }
    const h1 = T ? clamp(0.25 * T.L, 1.5, 6) : 2.5;
    // closing speed: the target's speed plus a bounded catch-up (CATCH_MS; a taxiing body never above TAXI_BODY_MAX) [inf]
    // (round 4, E6: to a stop at a gentle constant 0.6 m/s2, not the exponential creep 0.6 x gap that crawled the last metre at
    // 0.1-0.3 m/s for several seconds) [inf]
    // (round 4: the catch-up counts the gap left after this frame's advance at the target's speed - the gap before the step holds one
    // frame of the target's own travel, 3.8 m at 74 kt and 10 Hz, and the body's speed read 3.3 kt above its motion on a roll, held
    // there by the no-speed-up rule below while the target slowed: case P's 2-s plateau after the touchdown)
    const gapN = Math.max(0, gap - (o.gs || 0) * dt);
    // (round 5 iteration 3, G2) a moving body samples its target ahead (groundAhead: the anticipation limit vA below) and takes the target's PATH
    // speed over the next 0.3 s where its speed field disagrees with its motion by more than 0.5 m/s
    // (round 6, H1: and so does a helicopter on the ground - the rate limit of its hover-to-ground transition)
    const fwG = T && !tr.vehicle, aP = roll ? G_DEC : LIM.taxiDec, vA = fwG && c.v > 0.5 ? this.groundAhead(tr, c, o, gap, aP) : Infinity;
    const og = fwG && c.v > 0.5 && this._gaV0 != null && !o.stop && Math.abs(this._gaV0 - (o.gs || 0)) > 0.5 ? this._gaV0 : (o.gs || 0);
    let vDes = o.stop ? (gap < 0.05 ? 0 : Math.min(2.5, Math.sqrt(2 * 0.6 * gap))) : Math.max(0, og + Math.min(0.5 * gapN, CATCH_MS) - Math.min(0.2, 0.15 * og));   // (the lag bias fades below 1.3 m/s: a body arrived 0.5 m short and crept on)
    // (round 5 iteration 3, G2) a body still moving faster than the creep when its target stops brakes along its own braking curve to the stop
    // (at LIM.taxiDec / G_DEC, GA_M short of it) instead of dropping to the 2.5-m/s creep at once
    if (o.stop && fwG && c.v > 2.5 && gap >= 0.05) vDes = Math.max(vDes, Math.min(c.v, Math.sqrt(2 * aP * Math.max(0, gap - GA_M))));
    if (!roll && !o.stop) vDes = Math.min(vDes, Math.max(o.gs, TAXI_BODY_MAX));
    // (round 5 iteration 2, G5) a body that has run past its trail end (below) lets its moving target catch up: 0.3 m/s slower per m ahead,
    // >= 0.8 x the target's speed - as a body that touched down ahead of its target does (c.behind)
    // (round 6, H1: a target that moves away behind it - the body stops first, then turns round)
    if (c.s > sEnd + 0.05 && !o.stop) vDes = (o.vx || 0) * Math.sin(c.psi) - (o.vz || 0) * Math.cos(c.psi) < 0 ? 0 : Math.min(vDes, Math.max(0.8 * (o.gs || 0), (o.gs || 0) - 0.3 * (c.s - sEnd) - 0.3, 0));
    if (gap > 0.05) vDes = Math.min(vDes, Math.sqrt(2 * aDec * 0.8 * gap) + (o.stop ? 0 : o.gs));    // never overrun the target
    // (review round 3) on a roll a body already at least as fast as its target does not speed up to close the gap - it closes
    // anyway; the catch-up made a landing roll accelerate by ~1.5 kt right after the touchdown
    if (roll && c.v >= o.gs) vDes = Math.min(vDes, c.v);
    // (round 4: nor while the target decelerates on a landing roll - the body waits for the gap to close instead of speeding up)
    // (round 10, T-186: nor while it follows its reports on a roll-out that takes off no more (fliesOn), unless it falls ROLL_GAP_M behind: the scatter of the last reports of a roll, and the step from them to
    // the way off the runway, made two landing rolls slow by 1 and 4 m/s too much and gain it back)
    if (roll && ((o.planPh === 'landing_roll' && (o.gs || 0) < c.v + 2) || (tr.phase === 'landing_roll' && ((o.gs || 0) <= (tr._ogsG ?? 1e9) + 0.01 || (gap < ROLL_GAP_M && this.fliesOn(tr) === false))))) vDes = Math.min(vDes, c.v);
    tr._ogsG = o.gs || 0;
    // curvature ahead: braking distance + 10 m, sampled every 2 m
    if (!roll && gap > 2) {
      const h0 = this.trailHdg(Tr, c.s, h1); const look = Math.min(gap, c.v * c.v / (2 * (o.gentle ? Math.min(aDec, TAXI_DEC_G) : aDec)) + 10);
      if (h0 != null) for (let d = 2; d <= look; d += 2) {
        const hd = this.trailHdg(Tr, c.s + d, h1); if (hd == null) continue;
        const dth = Math.abs(wrapPi(hd - h0)); if (dth < 0.05) continue;
        const R = Math.max(T ? Math.max(3, 0.35 * T.span) : 4, (d + h1) / dth);
        // (round 5, V3) behind a gently profiled target (TAXI_LAT_G / TAXI_W_G corners) the body takes the corners at the same limits, braking at
        // TAXI_DEC_G before them: lagging and catching up, it reached case S's first FBO corner faster than its target, turned at its 25-deg/s limit
        // and braked at 3.0 m/s2 for the misalignment
        // (round 6, H1: and no faster than the nose can turn - 0.9 x wGround x R: in a 4-m corner at 5.5 kt the path turned at 40 deg/s, the nose at 25)
        const vA = o.gentle ? Math.min(Math.sqrt(TAXI_LAT_G * R), TAXI_W_G * D2R * R) : Math.min(Math.sqrt(LIM.latGround * R), T && T.cls !== 'heli' ? 0.9 * LIM.wGround * D2R * R : 1e9); vDes = Math.min(vDes, Math.sqrt(vA * vA + 2 * (o.gentle ? Math.min(aDec, TAXI_DEC_G) : aDec) * Math.max(0, d - h1)));
      }
    }
    // (round 5 iteration 3, G2) and it anticipates its target's stops and abrupt slow-downs (groundAhead)
    if (vA < vDes) { vDes = vA; this.counters.groundAnticip = (this.counters.groundAnticip || 0) + 1; }
    // turn first: the nose toward the path direction at the body (at rest: the rest pose heading)
    let dirT = this.trailHdg(Tr, c.s, h1); if (dirT == null) dirT = c.psi;
    let want = dirT;
    // (round 4, E6: arrived and slow, the nose stays where it is - no pivot toward the rest pose's heading; only an observed true
    // heading turns it, c.pivotObs)
    // (a line-up: over the last LINEUP_M before the wait the nose blends onto the runway heading)
    // (the BODY's distance to the line-up point: a body still 27 m behind its target swung its nose toward the runway heading)
    const dLU = o.hdNext != null ? Math.hypot(o.wx - c.x, o.wz - c.z) : Infinity;
    if (dLU < LINEUP_M && gap < LINEUP_M + 2) { want = wrapPi(dirT + wrapPi(o.hdNext - dirT) * clamp(1 - dLU / LINEUP_M, 0, 1));
      // (round 4 iteration 2, F2) within LINEUP_M the nose never turns AWAY from the runway heading (back toward the trail's) - it
      // holds where it is until the blend has caught up with it
      if (Math.abs(wrapPi(o.hdNext - c.psi)) < Math.abs(wrapPi(o.hdNext - want))) want = c.psi; }
    if (c.pivotObs) want = o.hd; else if (gap < 0.5 && c.v < 0.3 && o.hdNext == null) want = c.psi;
    // (round 4 iteration 3, F1) on a runway roll (> ROLLSM_V) whose path runs along the runway - within 15 deg of its axis - the nose holds
    // the runway heading: below 8 deg off the axis it IS the axis, between 8 and 15 deg it blends to the path's direction (no step), above
    // that it follows the path (a turn-off; planned ones are driven at <= ROLL_YAW_V there, profiled()). The trail's wiggles where a route /
    // plan / fix-following target joins the axis yawed rolling bodies 3-14 deg/s at 30-55 kt (a route landing roll 299.9 -> 303.7 -> 299.9
    // deg in 0.3 s at 32 kt joining the axis from 0.2 m beside it; a fix-to-fix Hermite between two runway fixes swinging 1.8 m sideways,
    // 299.9 -> 305.9 -> 298.2 deg at 39 kt); the position still follows the trail (a crab of <= 3-4 deg for a second or two) [inf: 8 / 15 deg]
    if (roll && c.v > ROLLSM_V && !c.pivotObs) { const U = this.runwayAt(c.x, c.z, 3);
      if (U) { const hR = bearR(U.r.dir[0], U.r.dir[1]), hA = Math.cos(dirT - hR) >= 0 ? hR : wrapPi(hR + Math.PI), d = wrapPi(dirT - hA), ad = Math.abs(d) / D2R;
        if (ad < 15) { want = wrapPi(hA + d * clamp((ad - 8) / 7, 0, 1)); if (ad > 0.05) this.counters.rollAxisHold = (this.counters.rollAxisHold || 0) + 1; } } }
    // (round 8, item 2: below 5 kt a body whose very next metre of trail leads more than 40 deg off its nose turns toward THAT first, held back by the misalignment rule below until it is within 20 deg:
    // the mean direction over +-h1 still holds the old leg just after a sharp corner, and a body starting round one crept 60 deg sideways at 2-3 kt; slower than 2 kt, with less than 1.5 m to go, it turns as before)
    let misN = 0; if (c.v < 2.5 && T && T.cls !== 'heli' && !tr.vehicle && !c.pivotObs && (!o.stop || (gap > 1.5 && !o.planWait)) && !(dLU < LINEUP_M) && (c.cf || Math.max(c.v, o.gs || 0) > 0.95 || gap > 1.5)) {
      if (sEnd - c.s > 0.25) { const q0 = this.trailAt(Tr, c.s), q1 = this.trailAt(Tr, Math.min(sEnd, c.s + 1)); if (Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) > 0.2) c.cfH = bearR(q1[0] - q0[0], q1[1] - q0[1]); } else if (!c.cf) c.cfH = null;
      const e = c.cfH != null ? Math.abs(wrapPi(c.cfH - c.psi)) / D2R : 0; c.cf = e > (c.cf ? 20 : 40); if (c.cf) { misN = e; want = c.cfH; this.counters.cornerFirst = (this.counters.cornerFirst || 0) + 1; } } else { c.cf = false; c.cfH = null; }
    // turn rate: <= wGround and <= latGround / v (>= 5 deg/s on a runway roll); pivot on a braked wheel at rest [inf]
    const hT = Math.max(0.6, ((T && T.track) || 2.4) / 2), wP0 = Math.min(LIM.wPivot * D2R, PIVOT_V / hT);
    // (round 7 iteration 2, Q1: at rest, toward a reported heading or a planned start: slowly - tug or tow bar)
    const wTug = c.pivotObs && T && T.cls !== 'heli' && !tr.vehicle ? (o.pivW || (o.planWait ? null : TUG_W)) : null, tug = wTug != null && wTug < 1.5 * TUG_W, wPiv = wTug != null ? Math.min(wP0, wTug * D2R) : wP0;
    // (round 8, item 2: in a rounded corner as fast as its way turns)
    const wMax = c.v > 0.3 ? Math.min((o.cornerW ? CS_WB : LIM.wGround) * D2R, Math.max((o.cornerW ? Math.max(LIM.latGround, CS_LATX * 1.15) : LIM.latGround) / c.v, roll ? 5 * D2R : 0, wPiv)) : wPiv;
    let w = clamp(wrapPi(want - c.psi), -wMax * dt, wMax * dt);
    // (round 4 iteration 3) a pivot at walking speed starts and stops smoothly: the turn rate changes by <= PIV_ACC deg/s2 and is
    // <= sqrt(2 x PIV_ACC x the angle left) - the pivot about the inner wheel started at its full rate and the reference point jumped
    // 0 -> 0.5 m/s in one frame (5.1 m/s2 at case S's hold, 3.6 m/s2 at case P's) [inf: 40 deg/s2]
    if (Math.abs(c.v) < 0.5) { const aP = (tug ? TUG_ACC : PIV_ACC) * D2R, wl = Math.min(Math.abs(c.w || 0) + aP * dt, Math.max(Math.sqrt(2 * aP * Math.abs(wrapPi(want - c.psi))), 0.5 * aP * dt)); w = clamp(w, -wl * dt, wl * dt); }
    // (round 6, H7) a turn at walking speed or at rest (a pivot - an observed true heading at a hold, a planned pivot) that would swing a main
    // wheel off the pavement where it is now on it waits instead: a business jet holding short pivoted 108 deg and back at the hold with one
    // main wheel over the taxiway edge for ~3 s (off_pavement_moving) [counters.pivotEdgeHold]
    // (only a pivot toward a resting target's heading - c.pivotObs or a stop: a slow turn along a route still turns - and only in place: within
    // 1 m of the trail's end and of the target. A business jet stopped 5.6 m short of its resting target could never pivot toward it, stood
    // there for minutes and slid 9 m sideways at 0 kt of drawn speed when the target moved off - ground_pos_step_frames) [inf: 1 m]
    if ((c.pivotObs || o.stop) && Math.abs(c.v) < 0.5 && Math.abs(w) > 1e-4 && gap < 1 && Math.hypot(o.x - c.x, o.z - c.z) < 1 && T && T.track && T.cls !== 'heli' && !tr.vehicle) {
      const offAt = (psi) => samples(T, c.x, c.z, toDeg(psi)).gear.some(g => !this.paved(g[0], g[1]));
      if (offAt(c.psi + w) && !offAt(c.psi)) { w = 0; this.counters.pivotEdgeHold = (this.counters.pivotEdgeHold || 0) + 1; } }
    if (tug && Math.abs(w) > D2R * dt) tr._tugT = this._stepT;
    c.psi = wrapPi(c.psi + w); c.w = w / dt;
    // a GA aircraft moves along its nose: the speed is held down while the nose and the path disagree (15-60 deg ramp), so
    // a path that turns sharply or doubles back makes it stop and pivot instead of sliding sideways or backwards [inf]
    // (review round 3: not on a fast roll - a body that had just touched down 3 m beside its target braked from 58 to 48 kt
    // for the 'misalignment' and then raced to catch up; at roll speed it steers instead)
    const mis = Math.max(Math.abs(wrapPi(dirT - c.psi)) / D2R, misN), fac = (gap < 0.3 && !c.cf) || (roll && c.v > 8 && mis < 45) || (T && T.cls === 'heli') ? 1 : clamp((60 - mis) / 45, 0, 1);
    if (this.debugCtl === tr.key && (this._dbgN = (this._dbgN || 0) + 1) % 5 === 0) console.log('ctl', this._dbgT, (c.s).toFixed(1), sEnd.toFixed(1), 'dirT', (dirT / D2R).toFixed(0), 'psi', (c.psi / D2R).toFixed(0), 'mis', mis.toFixed(0), 'v', c.v.toFixed(2), 'vDes', vDes.toFixed(2), 'trailN', Tr.x.length, 's0', Tr.s[0].toFixed(1));
    if (fac < 1) vDes = Math.min(vDes, fac * Math.max(c.v, 1.5));
    // (review round 3: on a roll never harder than LIM.rollDec - 1.5 x gave a 5.1 m/s2 jolt right after a touchdown)
    const vPrev = c.v; c.v += clamp(vDes - c.v, -aDec * (roll ? 1 : 1.5) * dt, aAcc * dt); if (c.v < 0) c.v = 0;
    // and it never slides: at walking speed the advance along the path fades out between 20 and 60 deg of misalignment (it
    // waits, braked, while the nose comes round); faster, it brakes at the limit above (never an instant stop: fix round 1)
    // (round 6, H1: a helicopter's skids follow its track, not its nose - it slides to a stop sideways)
    const adv = mis < 20 || (gap < 0.3 && !c.cf) || (T && T.cls === 'heli') ? 1 : clamp((60 - mis) / 40, 0, 1);
    // (review round 3: braked at the taxi limit, not to zero in one step - a -8 m/s2 spike at walking speed)
    // (the limit counts from the speed before this step's braking above: both used to apply, -6 m/s2 at a taxi start)
    if (adv < 1 && c.v < 1.5) c.v = Math.min(c.v, Math.max(adv * c.v, vPrev - aDec * 1.5 * dt, 0));
    // (round 4: a body that reaches a resting target's position reports the speed it really moves at - it used to read 4.5 -> 1 kt
    // for a second while standing still at a line-up point)
    // (only at a stop: trailPush skips points closer than its spacing, so a moving body's trail end does not grow every frame)
    // (round 4 iteration 3, F1: and on a roll - the shown speed is the speed the body moves at; a body that caught up with its trail end
    // was held there while it still showed its speed: 23 kt drawn against 32 kt shown on a planned landing roll)
    // (round 5 iteration 2, G5) a body that would stop at its trail end harder than G_DEC because its moving target fell back to it, or a new
    // target mode starts where the body already is (a planned landing roll's 'behind' hold released with the target 0.3 m ahead: 32.6 -> 6.4
    // kt in one frame), does not stop dead: the body runs on past the trail end along its last direction (trailAt ext; c.s beyond
    // the end) and closes on the target at the usual braking limits - the target's next points extend the trail ahead of it again. A target
    // that STANDS keeps the clamp below (a smoothed taxi run at 13 kt handing over to a route that starts with a stop: 12.4 -> 5.4 -> 0 kt is
    // still a jolt; a run-out past a standing target, along a trail extension of the braking distance at G_DEC, was tried
    // in this iteration and dropped: it doubled taxi_speed_mismatch_frames and added wing-in-building frames for ~5 fewer ground_decel frames
    // in the weekend window) [inf: G_DEC 3 m/s2]
    let over = false, stopT_ = false;
    { const vCl = Math.max(0, (sEnd - c.s) / dt), stopT = o.stop || (o.gs || 0) < 0.5 || (c.v < 0.7 && o.vPos != null && o.vPos < 0.3);
      // (round 8, item 4: a target whose place stands still stands, whatever its speed field reads. A single that crept to its stop behind a Hermite of 0.9 m/s that went nowhere lost less than
      // G_DEC in the last frame at 10 frames/s and stopped; at 30 frames/s it ran on 2.9 m past the end of its trail, turned back for its target and stood 46 deg off)
      // (round 5 iteration 3, G2: from 0.3 m/s while the target moves (> 0.5 m/s) - a body 0.1 m ahead of a fix-following target at 2 kt stopped
      // dead from 2.1 kt and started again; a target that stands keeps the 1-m/s threshold)
      // (round 6, H1: helicopters too)
      if (c.v - vCl > G_DEC * dt + 1e-3 && c.v > 0.3 && T && !tr.vehicle) {
        // (only where the body can brake to the target's speed within max(3 m, 0.6 s of travel) past the trail end; a larger mismatch is in the
        // data or the plan - a landing roll reported at 36 kt whose next fixes cover ~11 kt, a route that starts by turning round - and, like a
        // standing target, still stops the body there: residual, counted as groundJoltKept)
        // (an overrun needs a direction to run on: a trail of >= 0.5 m, or of >= 0.1 m pointing within 20 deg of the body's nose - the fresh
        // trail of a 'behind' hold released with the target 0.3 m ahead; on a one-point trail, a body created moving, trailAt has none and the
        // body stood still while its place on the trail ran on)
        // (round 6, H1: against a MOVING target the run past the end is what the body gains on it while it brakes to its speed, (v - vt)^2 / 2a - it was
        // the whole braking distance; past a STANDING one the body brakes to a stop within REST_LOCK_M, where it then rests: a helicopter's
        // 3.5-kt run-on landing stopped within 0.3 s)
        const stR = stopT ? c.v * c.v / (2 * G_DEC) : 0, dV = Math.max(0, c.v - ((o.vx || 0) * Math.sin(c.psi) - (o.vz || 0) * Math.cos(c.psi))), dNeed = stopT ? stR : dV * dV / (2 * G_DEC) + c.v * dt, past = Math.max(0, c.s - sEnd);
        const nT = Tr.s.length, lT = Tr.s[nT - 1] - Tr.s[0], fN = T.cls === 'heli' && Math.hypot(c.vx, c.vz) > 0.3 ? [c.vx / Math.hypot(c.vx, c.vz), c.vz / Math.hypot(c.vx, c.vz)] : hvR(c.psi);
        const dirOk = lT >= 0.5 || (nT > 1 && lT >= 0.1 && ((Tr.x[nT - 1] - Tr.x[0]) * fN[0] + (Tr.z[nT - 1] - Tr.z[0]) * fN[1]) / Math.max(1e-6, Math.hypot(Tr.x[nT - 1] - Tr.x[0], Tr.z[nT - 1] - Tr.z[0])) > Math.cos(20 * D2R));
        // (round 6, H1: and past a moving target as far as it needs where the pavement goes on - never clamped to the trail end)
        const okRun = stopT ? past > 0.05 || dNeed <= 0.8 * REST_LOCK_M : dNeed + past <= Math.max(3, 0.6 * c.v) || (dNeed + past < 40 && [0.5, 1].every(k => this.paved(c.x + fN[0] * dNeed * k, c.z + fN[1] * dNeed * k)));
        if (!okRun || !dirOk) this.counters.groundJoltKept = (this.counters.groundJoltKept || 0) + 1;
        else { over = true; stopT_ = stopT; this.counters.groundOverrun = (this.counters.groundOverrun || 0) + 1; } } }
    { if (stopT_) c.v = Math.max(0, Math.min(c.v, vPrev - G_DEC * dt)); const sN = c.s + c.v * dt; if (over) { }
      else if (o.stop && sN > sEnd) c.v = Math.max(0, (sEnd - c.s) / dt);
      else if (roll && c.v > 5 && sN > sEnd + 0.05) { c.v = Math.max(0, (sEnd - c.s) / dt); this.counters.rollTrailEnd = (this.counters.rollTrailEnd || 0) + 1; }
      // (round 5, V3: and taxiing - a body that caught up with its trail end showed its speed while it stood there: 1.7 kt drawn against 5.5 kt
      // shown on a planned taxi)
      else if (!roll && c.v > 0.5 && sN > sEnd + 0.05) { c.v = Math.max(0, (sEnd - c.s) / dt); this.counters.taxiTrailEnd = (this.counters.taxiTrailEnd || 0) + 1; }
      c.s = over ? sN : Math.min(Math.max(sEnd, c.s), sN); }
    // position: the trail box-filtered over +-h1 (rounds the corners of routed polylines, so the velocity turns
    // continuously; the deviation is <= h1 / 4 at a 90-deg corner)
    // (round 4, E6: the window grows only as fast as the body moves - it used to grow at once when the trail was extended ahead of a
    // body standing still, and the averaged position jumped: 0.07-0.17-m hops of bodies at rest / arriving at a hold)
    // (round 5 iteration 2, G5: past the trail end - an overrun, trailAt extrapolates - the window shrinks at the body's speed, not at once: the
    // box-filtered corner cut would vanish in one frame)
    const hwT = Math.max(0, Math.min(h1, sEnd - c.s, c.s - Tr.s[0])), hw = c.hw = Math.max(Math.min(hwT, (c.hw ?? hwT) + Math.abs(c.v) * dt), c.s > sEnd ? Math.max(0, Math.min((c.hw ?? 0) - Math.abs(c.v) * dt, c.s - Tr.s[0])) : 0);   // symmetric window: never reaches past the trail end
    let px = 0, pz = 0; const boxAt = (s) => { px = pz = 0; for (const k of [-1, -0.5, 0, 0.5, 1]) { const q = this.trailAt(Tr, s + k * hw, true); px += q[0]; pz += q[1]; } };
    boxAt(c.s);
    // (round 6, H1) in a tight corner the averaged point moves slower than the body's place on the trail (the corner is cut) or, where the window
    // shrinks, by a step: the drawn aircraft slowed by 4-5 m/s2 at walking pace - or stood still - while its shown speed did not. The place on
    // the trail moves on (or waits) by up to 0.6 of the step so that the drawn point moves at the shown speed
    if (!over && c.pf && c.pf[2] === Tr && c.v > 0.3 && T && !tr.vehicle) { const wantD = c.v * dt, s1 = c.s;
      for (let it = 0; it < 2; it++) { const e = wantD - Math.hypot(px / 5 - c.pf[0], pz / 5 - c.pf[1]); if (Math.abs(e) < 0.02 * wantD) break;
        const sn = clamp(c.s + e, Math.max(s1 - 0.6 * wantD, 0), Math.min(Math.max(sEnd, s1), s1 + 0.6 * wantD)); if (sn === c.s) break; c.s = sn; boxAt(c.s); this.counters.cornerPace = (this.counters.cornerPace || 0) + 1; } }
    c.pf = [px / 5, pz / 5, Tr];
    // (F3) the turn about the inner main wheel: what the body's speed does not cover of the arc track / 2 x turn moves the reference point
    // along the mid-step heading (an offset on the trail position); the offset fades as the body advances along its trail
    c.pv = 0;
    if (!(T && T.cls === 'heli') && !tr.vehicle) { const ext = Math.max(0, Math.abs(w) * hT - Math.abs(c.v) * dt); c.pv = ext / dt;
      // (a wheel that the move would put off the pavement - a pivot at a hold line on the pavement edge - keeps the old in-place turn for
      // that frame: counters.pivotInPlace)
      if (ext > 1e-5) { const f = hvR(c.psi - w / 2), qx = px / 5 + c.po[0] + f[0] * ext, qz = pz / 5 + c.po[1] + f[1] * ext;
        const offP = T && T.track && samples(T, qx, qz, toDeg(c.psi)).gear.some(g => !this.paved(g[0], g[1])) && !samples(T, c.x, c.z, toDeg(c.psi - w)).gear.some(g => !this.paved(g[0], g[1]));
        if (offP) { c.pv = 0; this.counters.pivotInPlace = (this.counters.pivotInPlace || 0) + 1; }
        else { c.po[0] += f[0] * ext; c.po[1] += f[1] * ext; c.poFade = null; this.counters.pivotWheel = (this.counters.pivotWheel || 0) + 1; } }
      const adv1 = Math.abs(c.v) * dt; if (adv1 > 0 && (c.po[0] || c.po[1])) { const k = Math.exp(-adv1 / (c.poFade || PO_FADE_M)); c.po[0] *= k; c.po[1] *= k; if (Math.abs(c.po[0]) + Math.abs(c.po[1]) < 1e-3) { c.po = [0, 0]; c.poFade = null; } } }
    const p = [px / 5 + c.po[0], pz / 5 + c.po[1]]; const ox = c.x, oz = c.z; c.x = p[0]; c.z = p[1];
    const f2 = hvR(c.psi); c.vx = (c.x - ox) / dt; c.vz = (c.z - oz) / dt; if (!(Math.abs(c.vx) + Math.abs(c.vz) > 0)) { c.vx = f2[0] * c.v; c.vz = f2[1] * c.v; }
    c.y = this.groundY(c.x, c.z);
  }
  ctlAir(tr, T, c, o, dt, landing) {
    if (c.ground) { c.ground = false; c.trail = null; const f = hvR(c.psi); c.vx = f[0] * c.v; c.vz = f[1] * c.v; }
    const om = 0.7, ze = 1.0; const gy0 = this.groundY(c.x, c.z);
    // feed-forward of the target's own acceleration (fix round 1): without it the follower lags a turning target by
    // 2 zeta / om x speed - 130 m at 45 m/s - and a pattern turn ended in a re-placement
    let fx = 0, fz = 0; if (tr._ov && !landing) { fx = (o.vx - tr._ov[0]) / dt; fz = (o.vz - tr._ov[1]) / dt; const fm = Math.hypot(fx, fz), fl = Math.max(LIM.airAcc, Math.min(LIM.airAccMax, 1.15 * (tr._aT || 0))); if (fm > fl) { fx *= fl / fm; fz *= fl / fm; } }
    // (fix round 2) the target's own acceleration, smoothed over ~1 s: where the data path itself turns harder than the 31-deg
    // default (a 180-deg base turn flown in a 47-s hole), the body may bank up to 45 deg to stay on it instead of swinging wide
    // and being re-placed [inf: GA aerobatic / steep-turn limit]
    if (tr._ov && !landing) { const aT = Math.hypot(o.vx - tr._ov[0], o.vz - tr._ov[1]) / dt; tr._aT = (tr._aT ?? aT) + (Math.min(aT, 60) - (tr._aT ?? aT)) * Math.min(1, dt / 1.0); }
    tr._ov = [o.vx, o.vz];
    const ex = o.x - c.x, ez = o.z - c.z;
    let ax = fx + om * om * ex + 2 * ze * om * (o.vx - c.vx), az = fz + om * om * ez + 2 * ze * om * (o.vz - c.vz);
    // (fix round 2) a body that is turning at its limit does not speed up to close a gap: a faster body turns wider, falls
    // further outside a turning target and was re-placed after a 360 / a tight base turn [inf]
    { const sp0 = Math.hypot(c.vx, c.vz), aLimT = clamp(1.15 * (tr._aT || 0), T && T.cls === 'heli' ? LIM.airAcc : LIM.airAccGA, LIM.airAccMax);
      if (sp0 > 5 && !landing) { const ux = c.vx / sp0, uz = c.vz / sp0; let at = ax * ux + az * uz; const an = -ax * uz + az * ux;
        if (Math.abs(an) > 0.8 * aLimT && at > 0 && sp0 >= Math.max(Math.hypot(o.vx, o.vz), o.vRep || 0)) { at = 0; ax = -an * uz; az = an * ux; } } }
    // (fix round 2: jets too get the 6 m/s2 / 31-deg-bank turn - at 4.5 a bizjet climbing out in a 160-deg turn at 250 kt swung
    // ~700 m wide of its data path and was re-placed) [inf]
    // (round 5 iteration 3, G3) behind a reconstructed plan (x/plan modes: smooth paths designed within the limits) the limit keeps the LATERAL
    // part first (the bank, which follows the path) and gives the along-track part (thrust / drag) what is left: scaled as one vector, a large
    // along-track position error starved the turn - a forced climb-out 55-100 m behind its target (it may not close the gap faster, TO_OVER_V)
    // got 0.6-0.9 m/s2 of its 3.3 m/s2 turn, then the 'turning at its limit' rule above gave it the full 6 m/s2 for a frame, and its turn rate
    // alternated 0.6-0.9 <-> 5.5-6.0 deg/s frame by frame. Not for fix-following targets: there it followed the scatter of the reported
    // track angles more tightly (pat bank_rock_episodes 6 -> 10)
    const am = Math.hypot(ax, az), aMax = clamp(1.15 * (tr._aT || 0), T && T.cls === 'heli' ? LIM.airAcc : LIM.airAccGA, LIM.airAccMax);
    if (am > aMax) { const sp0 = Math.hypot(c.vx, c.vz);
      if (sp0 > 5 && o.recon && /^x?plan:/.test(o.mode || '')) { const ux = c.vx / sp0, uz = c.vz / sp0, at = ax * ux + az * uz, an = clamp(-ax * uz + az * ux, -aMax, aMax), atL = Math.sqrt(Math.max(0, aMax * aMax - an * an)), at2 = clamp(at, -atL, atL);
        ax = at2 * ux - an * uz; az = at2 * uz + an * ux; this.counters.airLatFirst = (this.counters.airLatFirst || 0) + 1; }
      else { ax *= aMax / am; az *= aMax / am; } }
    c._aMax = aMax;
    // (review round 3) the speed itself changes by at most LIM.airAcc: the bank limits above are for turning - a mode handover
    // (plan -> fix-to-fix) gave a -5.1 m/s2 speed step in the air
    // (round 4, E1: a fixed-wing body gains speed no faster than AIR_ACC_K x its type's take-off acceleration and loses it no faster than
    // max(AIR_DEC_MIN, that) - the class limit; it used to be 4.5 m/s2 for every class, and an unseen touch-and-go's climb-out
    // accelerated a single-engine piston at 3.1-4.5 m/s2 [inf])
    // (as fast as its target does, + 0.05 m/s2: a target that changes speed that fast is the data - a jet slowing at 1.7 m/s2
    // on its arrival - or a plan, which is itself limited)
    { const og = o.gs || 0, ta = tr._ogs != null ? (og - tr._ogs) / dt : 0; tr._ogs = og; tr._oacc = (tr._oacc ?? ta) + (clamp(ta, -4, 4) - (tr._oacc ?? ta)) * Math.min(1, dt / 0.5); }
    const fwA = T && T.cls !== 'heli' && !tr.vehicle, SPa = fwA ? this.spd(tr) : null, oa = tr._oacc || 0;
    const aUpL = fwA ? Math.max(0.95, AIR_ACC_K * SPa.accTO, oa + 0.05) : LIM.airAcc, co = !landing && tr._loT != null && this._stepT >= tr._loT && this._stepT - tr._loT < 30000 && (o.vy || 0) > 0,
      // (round 10: in the first 30 s of a climb-out no faster than CLIMB_DEC, or as fast as its target does)
      aDnL = fwA ? Math.min(LIM.airAcc, Math.max(co ? CLIMB_DEC : Math.max(AIR_DEC_MIN, AIR_ACC_K * SPa.accTO), -oa + 0.05)) : LIM.airAcc;
    // (round 6, H1: a body that has just lifted off AHEAD of its planned target does not slow down to fall back to it - 50 -> 47 kt at 3 ft)
    const upNo = !landing && fwA && o.recon && /^x?plan:takeoff[^:]*:air/.test(o.mode || '');
    { const sp0 = Math.hypot(c.vx, c.vz); if (sp0 > 5) { const ux = c.vx / sp0, uz = c.vz / sp0, at = ax * ux + az * uz; let atC = clamp(at, -aDnL, aUpL); if (upNo && atC < 0 && sp0 < (o.gs || 0)) atC = 0; if (atC !== at) { ax += (atC - at) * ux; az += (atC - at) * uz; } } }
    c.vx += ax * dt; c.vz += az * dt;
    // a fixed-wing aircraft cannot slow below its minimum flying speed: it turns instead (the follower keeps the speed and
    // only the direction changes) [inf: speedsOf vmin]
    // (iteration 3: in the flare - below 15 ft over the runway, the target slowing to its touchdown speed - down to that speed)
    if (T && T.cls !== 'heli' && !tr.vehicle) { const vm = Math.min(this.spd(tr).vmin, c.y - gy0 < 15 * FT && o.gs > 5 && this.onRunway(c.x, c.z, 0) ? 0.98 * o.gs : 1e9), sp0 = Math.hypot(c.vx, c.vz); if (sp0 < vm) { if (sp0 > 0.1) { c.vx *= vm / sp0; c.vz *= vm / sp0; } else { const f = hvR(c.psi); c.vx = f[0] * vm; c.vz = f[1] * vm; } } }
    // and it does not race to close a gap: at most AIR_CATCH (1.15 x the target's speed + 3 m/s) [inf]
    // (fix round 2: from the reported speeds as well, and braking at no more than LIM.airAcc - the cap must not stop a body
    // that a jittering short-hole target speed briefly undercuts)
    { const vmax = Math.max(1.15 * Math.max(Math.hypot(o.vx, o.vz), o.vRep || 0) + 3, T && T.cls !== 'heli' ? this.spd(tr).vmin : 0), sp1 = Math.hypot(c.vx, c.vz);
      if (sp1 > vmax && sp1 > 0) { const v2 = Math.max(vmax, Math.min(sp1, (c._vPrev ?? sp1)) - aDnL * dt); if (v2 < sp1) { c.vx *= v2 / sp1; c.vz *= v2 / sp1; } } }
    // (round 5, V6) behind a planned climb-out (xplan / plan take-off air segment) the body flies no more than TO_OVER_V faster than its
    // target: it leaves the take-off roll 1-6 kt / a few metres behind its accelerating target (the roll limits), and closing that gap
    // made it fly 2.4-11 kt faster than the target when the plan's speed ramp ended, then slow back (a forced homebuilt 64 -> 61.5 kt at
    // 80 ft). The gap that is left is taken out by the hand-over blend, which starts from the BODY's state (target()) [inf: 0.25 m/s]
    if (!landing && o.recon && /^x?plan:takeoff[^:]*:air/.test(o.mode || '')) { const vT = Math.hypot(o.vx, o.vz), sp1 = Math.hypot(c.vx, c.vz);
      if (vT > 5 && sp1 > vT + TO_OVER_V) { c.vx *= (vT + TO_OVER_V) / sp1; c.vz *= (vT + TO_OVER_V) / sp1; this.counters.toOverCap = (this.counters.toOverCap || 0) + 1; } }
    c._vPrev = Math.hypot(c.vx, c.vz);
    const gy = this.groundY(c.x, c.z);
    const ty = landing ? gy : o.y;
    let ay = om * om * (ty - c.y) + 2 * ze * om * ((landing ? Math.min(o.vy, -0.5) : o.vy) - c.vy);
    // (round 6 iteration 2, K4) the target's own vertical acceleration as feed-forward (<= 1.5 m/s2): without it the body lags a change of climb rate by
    // 1.4 / 0.49 x the change and then overshoots it. Not on the frame of a mode change
    if (!landing && T && T.cls !== 'heli' && !tr.vehicle) { if (tr._ovy != null && dt > 0 && tr._ovyM === (o.mode || '').slice(0, 5)) ay += clamp((o.vy - tr._ovy) / dt, -1.5, 1.5); tr._ovy = o.vy; tr._ovyM = (o.mode || '').slice(0, 5); } else tr._ovy = null;
    ay = clamp(ay, -LIM.airVAcc, LIM.airVAcc);
    const vsMax = LIM.airVs[T && T.cls] || LIM.airVs.default, vyP = c.vy;
    c.vy = clamp(c.vy + ay * dt, -vsMax, vsMax);
    if (T && T.cls !== 'heli' && !tr.vehicle && c.vy < 0) { const h = Math.max(0, c.y - gy);
      // (its target already on the ground: it goes on down at about the sink rate it had, never dives after it)
      if (landing) { if (!c._ld) c._ld = Math.max(3.0, -1.15 * vyP); c.vy = Math.max(c.vy, -Math.max(c._ld, h / 3.5)); }
      const s = FLARE_V + h / FLARE_T; if (c.vy < -s) c.vy = Math.min(-s, vyP + FLARE_A * dt); }
    if (!landing) c._ld = null;
    // (K4) within 30 s of a lift-off, following the reports, it climbs no faster than LO_VS_K x the type's climb or LO_VS_D above the reports' own rate: the first
    // airborne report, 1.5 s after a ground one, is often 70-90 ft up already, and a light single climbed after it at 1,300-1,950 ft/min for 3-5 s
    if (!landing && T && T.cls !== 'heli' && !tr.vehicle && tr._loT != null && this._stepT - tr._loT < 30000 && !/plan/.test(o.mode || '')) c.vy = Math.min(c.vy, Math.max(LO_VS_K * this.spd(tr).climb, /^aa/.test(o.mode || '') ? (o.vy || 0) + LO_VS_D : 0));
    // (round 6, H7) above 200 ft within a minute of a take-off a dip of the target of at most CO_DIP_FT below the body - the 25-ft steps of the altitude reports - is not
    // flown as a descent: the body sinks at <= 200 ft/min until the target is higher again (a 0.3-s dip of -320 ft/min flashed 'Arriving') [inf]
    if (!landing && c.vy < -CO_DIP_VS && tr._toT != null && this._stepT - tr._toT < 60000 && T && T.cls !== 'heli' && c.y - gy > 200 * FT && c.y - o.y < CO_DIP_FT * FT) c.vy = -CO_DIP_VS;
    c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
    const sp = Math.hypot(c.vx, c.vz); c.v = sp;
    const heli = T && T.cls === 'heli';
    let want = sp > (heli ? 5 : 2) ? bearR(c.vx, c.vz) : (o.hd != null ? o.hd : c.psi);
    if (!heli && (landing || c.y - gy0 < 15) && o.gs > 5) want = bearR(o.vx, o.vz);   // de-crab / align before the wheels touch
    if (heli && o.hd != null && sp < 15) want = o.hd;
    // heading rate: a fixed-wing turns its nose with its track (coordinated flight): <= LIM.airAcc / speed, >= 3 deg/s
    const wMax = heli ? 30 * D2R : Math.max(3 * D2R, Math.min(20 * D2R, Math.max(LIM.airAcc, c._aMax || 0) / Math.max(sp, 1)));
    let w = clamp(wrapPi(want - c.psi), -wMax * dt, wMax * dt);
    // (round 4 iteration 3) a pivot at walking speed starts and stops smoothly: the turn rate changes by <= PIV_ACC deg/s2 and is
    // <= sqrt(2 x PIV_ACC x the angle left) - the pivot about the inner wheel started at its full rate and the reference point jumped
    // 0 -> 0.5 m/s in one frame (5.1 m/s2 at case S's hold, 3.6 m/s2 at case P's) [inf: 40 deg/s2]
    if (Math.abs(c.v) < 0.5) { const aP = PIV_ACC * D2R, wl = Math.min(Math.abs(c.w || 0) + aP * dt, Math.max(Math.sqrt(2 * aP * Math.abs(wrapPi(want - c.psi))), 0.5 * aP * dt)); w = clamp(w, -wl * dt, wl * dt); }
    c.psi = wrapPi(c.psi + w); c.w = w / dt;
    if (c.y <= gy + 0.05 && (landing || o.ground)) { c.y = gy; c.vy = 0; c.ground = true; c.td = true; }
    if (c.y < gy) c.y = gy;
  }
  // (round 4, E7) the drawn attitude - what the drawable shows (js/live/aircraft.js: pitch / roll about the main-gear contact, radians):
  //  - in the air: pitch = flight-path angle + an attitude term (ATT.app + 3 deg) x (vapp / v)^2 (lift ~ angle of attack x v^2 at
  //    1 g: on a 3-deg approach at the approach speed the nose is ATT.app up; slower it rises, faster it falls); during the initial
  //    climb (< 400 ft AGL, climbing, <= 30 s after the lift-off) at least the lift-off attitude ATT.rot; in the flare (descending,
  //    < 30 ft AGL over or near a runway) rising to ATT.flare by the touchdown; never above ATT.climbMax or below -10 deg;
  //  - on the ground: level, except the take-off rotation: over the last ROT_S before the TARGET leaves the ground (sampled ahead,
  //    without side effects) the nose rises to ATT.rot, so the wheels leave at the lift-off attitude; after a touchdown the nose is
  //    lowered at the pitch-rate limit (the de-rotation);
  //  - pitch changes at <= PITCH_RATE and with a 0.3-s lag; roll is the coordinated bank atan(v x omega / g) of the body's own turn
  //    rate (<= LIM.bankMax), 0.5-s lag, <= ROLL_RATE; both snap to the target while the body is invisible (created / re-placed).
  // It used to be atan(vy / v) + 2 deg in the air with a 0.8-s lag and 0 on the ground: case S lifted off at 0.0-0.9 deg and case P
  // touched down at <= 0.3 deg (docs/phase3_video.md section 11). Table and rates: docs/phase2_traffic.md section 4 [inf]
  // (round 5 iteration 2, G3) the turn rate (rad/s) whose coordinated bank the drawn bank follows, for an airborne fixed-wing body. It was the
  // body's own heading rate, which follows the fix-following target's acceleration, and that is not smooth: a Hermite between 1-s fixes
  // interpolates the REPORTED velocities linearly, so its turn rate steps at every fix with the scatter of the reported track angles
  // (+-1-3 deg), and the air curve of a hole drawn as a polyline (a Dubins arc in <= 5-deg steps) stepped its direction at every vertex
  // (now continuous: motion.js polyAtSmooth). The body's heading rate pulsed at each fix / vertex and the bank followed each pulse: the wings
  // rocked by 8-10 deg every 0.7-1.4 s in steady turns. Now: the Hann-weighted mean of the TARGET's turn rate over +-BANK_W s around now (round 6,
  // H2; it was an even mean over +-1 s, and inside a plan the body's own turn, 0.5 s behind) - centred, so the bank neither rocks with the fixes nor
  // lags the turn. The headings ahead are sampled without side effects, once per 0.1 s, into a buffer (tr._bkF) that becomes the history as time
  // passes, so the cost is one target sample per step. A buffer that no longer agrees with the target (> 1 deg: a plan was built, a hand-over
  // blend started) is sampled again. The window ends where there is nothing to sample (the next interval is a take-off / landing hole without a
  // plan yet, the newest fix). Where the body is not on its target (> 60 m, or heading > 20 deg off - a catch-up, a re-placement) or the
  // window is shorter than 0.6 s, the body's own heading rate, smoothed over BANK_H s, is used [inf: 2.5 s, 1 s]
  turnRateS(tr, c, o, tDisp, dt = 0.1) {
    const sp = Math.hypot(o.vx || 0, o.vz || 0), H = tr._bkH || (tr._bkH = []), W = BANK_W * 1000;
    c.wLP = (c.wLP ?? (c.w || 0)) + ((c.w || 0) - (c.wLP ?? (c.w || 0))) * Math.min(1, dt / BANK_H);
    if (o.ground || sp < 5) { H.length = 0; tr._bkF = null; return c.wLP; }
    if (H.length && tDisp <= H[H.length - 1][0]) { H.length = 0; tr._bkF = null; }
    // (the history keeps the heading unwrapped)
    const hB = bearR(o.vx, o.vz), hN = H.length ? H[H.length - 1][1] + wrapPi(hB - H[H.length - 1][1]) : hB, prev = H[H.length - 1];
    H.push([tDisp, hN]); while (H.length > 2 && H[1][0] <= tDisp - W) H.shift();
    if (Math.hypot(o.x - c.x, o.z - c.z) > 60 || Math.abs(wrapPi(c.psi - hN)) > 20 * D2R) { tr._bkF = null; return c.wLP; }
    let A = tr._bkF || (tr._bkF = []), last = prev || null;
    while (A.length && A[0][0] <= tDisp) last = A.shift();
    if (last && A.length) { const hP = last[1] + (A[0][1] - last[1]) * clamp((tDisp - last[0]) / Math.max(1, A[0][0] - last[0]), 0, 1); if (Math.abs(wrapPi(hP - hN)) > 1 * D2R) A.length = 0; }
    const tE = tDisp + W; let tL = A.length ? A[A.length - 1][0] : tDisp, hL = A.length ? A[A.length - 1][1] : hN;
    while (tL + 99 < tE) { const tq = Math.min(tE, tL + (tE - tL > 500 ? 250 : 100)), h = this.bankAhead(tr, tDisp, tq); if (h == null) break; hL += wrapPi(h - hL); A.push([tq, hL]); tL = tq; }
    // the weighted mean rate over the pairs of samples
    let S = 0, Wt = 0, pT = H[0][0], pH = H[0][1]; const add = (t, h) => { const m = ((pT + t) / 2 - tDisp) / W, d = (t - pT) / 1000; if (m > -1 && m < 1 && d > 0) { const w = 1 + Math.cos(Math.PI * m); S += w * (h - pH); Wt += w * d; } pT = t; pH = h; };
    for (let k = 1; k < H.length; k++) add(H[k][0], H[k][1]); for (const q of A) add(q[0], q[1]);
    return tL - H[0][0] < 600 || !(Wt > 0) ? c.wLP : S / Wt;
  }
  // the target's track angle at tq (> tDisp) for turnRateS, sampled without side effects, or null: beyond the newest fix, on the ground, or where the
  // interval is not between two airborne fixes and no plan built already covers it
  bankAhead(tr, tDisp, tq) {
    const F = tr.fx, n = F ? F.length : 0, X = tr.xplan; if (n < 2 || tq >= F[n - 1].t) return null;
    const inX = X && tq >= X.t0 && tq <= X.t1;
    if (!inX) { let i = n - 1; while (i > 0 && F[i - 1].t > tq) i--; if (i < 1 || F[i].ground || F[i - 1].ground) return null; }
    const q = this._tgtBk || (this._tgtBk = {}); q.peek = true; const r = this.target(tr, tq, q);
    return !r.ground && Math.hypot(r.vx, r.vz) > 5 && /^(aa|extrap|x?plan:[^:]+:air)/.test(r.mode || '') ? bearR(r.vx, r.vz) : null;
  }
  attitude(tr, T, c, o, dt, tDisp = 0) {
    const D = tr.disp; const heli = T && T.cls === 'heli', fw = T && !heli && !tr.vehicle;
    const gy = this.groundY(c.x, c.z), hAgl = (c.y - gy) / FT;
    if (fw && D.valid && D.ground && !c.ground) { tr._loT = tDisp; tr._loPk = null; }
    if (fw && D.valid && !D.ground && tr._loT != null && tDisp - tr._loT < LO_PEAK_S * 1000) tr._loPk = Math.max(tr._loPk ?? -90, (D.pitch || 0) / D2R);
    if (fw && D.valid && !D.ground && c.ground) tr._tdT = tDisp;
    let rollT = 0, pitchT = 0;
    if (heli) { if (!c.ground) { rollT = clamp(Math.atan(c.v * (c.w || 0) / GRAV), -LIM.bankMax * D2R, LIM.bankMax * D2R); pitchT = clamp(-(c.v - 10) * 0.004, -0.1, 0.06); } }
    else if (fw) {
      const A = attOf(T), SP = this.spd(tr);
      if (!c.ground) {
        rollT = clamp(Math.atan(c.v * this.turnRateS(tr, c, o, tDisp, dt) / GRAV), -LIM.bankMax * D2R, LIM.bankMax * D2R);
        // (... within BANK_BAND of the coordinated bank of the body's own turn, smoothed over 0.4 s: where the body does not follow its target's
        // turn - a catch-up, a turn tighter than the body may fly - the drawn bank stays with the body)
        // (on a reconstructed plan - xplan / plan modes, whose paths are smooth curves designed against the low-height bank rules at their own
        // points - the bank is the coordinated bank of the body's own turn, smoothed over 0.4 s, as before: the windowed bank lagged a planned
        // final's roll-out below 200 ft)
        { c.wB = (c.wB ?? (c.w || 0)) + ((c.w || 0) - (c.wB ?? (c.w || 0))) * Math.min(1, dt / 0.4); const rB = clamp(Math.atan(c.v * c.wB / GRAV), -LIM.bankMax * D2R, LIM.bankMax * D2R);
          // (round 6, H2: on a take-off plan below 300 ft never more than it - the body flies the plan's turn a little wider than the target,
          // and the low-height bank rule is the drawn bank's; at the target's own rate a climbing turn at 195-207 ft was drawn 26.6 deg against 25)
          const tight = hAgl < 300 && /^x?plan:takeoff/.test(o.mode || ''), up = (rB > 0 && tight ? 0 : BANK_BAND) * D2R, dn = (rB < 0 && tight ? 0 : BANK_BAND) * D2R;
          rollT = clamp(rollT, Math.max(-LIM.bankMax * D2R, rB - dn), Math.min(LIM.bankMax * D2R, rB + up)); }
        // (round 6, H5 / K5) the wings stay near level right after a lift-off (liftBankMax) - a data-following lift-off whose first chord points
        // 2-3 deg off the runway axis banked 10 deg at 2-4 ft [inf: 30 s]
        if (tr._loT != null && tDisp - tr._loT < 30000 && hAgl < LIFT_BANK_FT) { const m = liftBankMax(hAgl) * D2R; rollT = clamp(rollT, -m, m); }
        const v = Math.max(c.v, 0.5 * SP.vapp), gam = Math.atan2(c.vy || 0, Math.max(c.v, 10)) / D2R;
        let th = gam + clamp((A.app + 3) * (SP.vapp / v) ** 2, -1, A.rot + 4);
        if (tr._loT != null && tDisp - tr._loT < 30000 && hAgl < 400 && (c.vy || 0) > 0.3) th = Math.max(th, A.rot);
        // (round 4 iteration 3, F5) right after a lift-off the nose stays at the lift-off attitude while the climb builds up: for the first
        // LO_HOLD_S whenever the body is not descending, then blending (over LO_HOLD_S more) to the climb attitude of the rule above - it
        // needed vy > 0.3 m/s, which a planned climb-out starting level at the wheels reaches ~1 s after the lift-off: case S's nose dropped
        // 8.2 -> 5.4 deg at 0-1 ft over the runway, then pitched up again [inf: 4 s]
        else if (tr._loT != null && hAgl < 400 && (c.vy || 0) > -0.3) { const sLO = (tDisp - tr._loT) / 1000; if (sLO < 2 * LO_HOLD_S) th = Math.max(th, A.rot * clamp(2 - sLO / LO_HOLD_S, 0, 1) + th * clamp(sLO / LO_HOLD_S - 1, 0, 1)); }
        // (round 4 iteration 3, F5) and for the first LO_PEAK_S after a lift-off the attitude reached is held within 1 deg while the body does
        // not descend - the pilot holds the attitude, the climb rate varies: data-following lift-offs (aa:herm) dropped 10.7 -> 9 deg in 1-2 s
        // at 18-32 ft as the fixes' climb rate eased [inf: 3 s, 1 deg]
        if (tr._loT != null && tDisp - tr._loT < LO_PEAK_S * 1000 && (c.vy || 0) > -0.3 && tr._loPk != null) th = Math.max(th, tr._loPk - 1.0);
        if ((c.vy || 0) < 0.5 && hAgl < 30 && this.onRunway(c.x, c.z, 20)) th = Math.max(th, A.flare * clamp((30 - hAgl) / 25, 0, 1));
        // (round 6 iteration 2, K4: at most FLARE_PITCH nose up in the last 15 ft of a landing, however slow the longer flare gets)
        if ((c.vy || 0) < 0 && hAgl < 15 && this.onRunway(c.x, c.z, 20) && !(tr._loT != null && tDisp - tr._loT < 10000)) th = Math.min(th, FLARE_PITCH);
        // (no more than PITCH_DN nose down below 1,500 ft: a steep data descent on final - 1,650 ft/min - is flown with flaps, not
        // diving at -10 deg) [inf]
        pitchT = clamp(th, hAgl < 1500 ? -PITCH_DN : -10, A.climbMax) * D2R;
      } else if (c.v > 0.6 * SP.vr && this.onRunway(c.x, c.z, 5)) {
        // the take-off rotation: when does the target leave the ground? (0.25-s steps up to ROT_S + 0.5 s ahead)
        const q = this._tgtRot || (this._tgtRot = { peek: true }); let tLO = null;
        for (let k = 1; k <= Math.ceil((ROT_S + 0.5) / 0.25); k++) { const qq = this.target(tr, tDisp + k * 250, q); if (!qq.ground) { tLO = k * 0.25; break; } }
        if (tLO != null) pitchT = A.rot * clamp(1 - (tLO - 0.25) / ROT_S, 0, 1) * D2R;
      }
    }
    if (!(D.alpha > 0.01)) { D.pitch = pitchT; D.roll = rollT; }
    else {
      const kp = 1 - Math.exp(-dt / 0.3), kr = 1 - Math.exp(-dt / (fw && !c.ground ? BANK_LAG_S : 0.5));
      D.pitch += clamp((pitchT - D.pitch) * kp, -PITCH_RATE * D2R * dt, PITCH_RATE * D2R * dt);
      // (round 8, item 3) the nose no higher than the tail allows with the wheels at this height (only for a model whose tail point is known)
      if (fw) { const lim = tailLimit(T, c.y - this.groundY(c.x, c.z)); if (lim != null && D.pitch > lim) { D.pitch = lim; this.counters.tailLimit = (this.counters.tailLimit || 0) + 1; } }
      // (round 5, V2) below 200 ft AGL the roll rate is at most ROLL_RATE_LO (rising to ROLL_RATE at 400 ft): the SF50 of video S rolled
      // -6 -> +5.5 deg at 15 deg/s at 52-69 ft over the hand-over to its first fix; within LOWJ_R of the ARP. (A matching limit on the follower's
    // lateral jerk was tried and dropped: it made the low follower oscillate - touchdowns and low flight off the runways in every window) [inf]
      const rrL = fw && !c.ground && Math.hypot(c.x, c.z) < LOWJ_R ? ROLL_RATE_LO + (ROLL_RATE - ROLL_RATE_LO) * clamp((hAgl - 200) / 50, 0, 1) : ROLL_RATE;
      // (round 5) ... but the bank never lags the coordinated bank of the body's own turn by more than ROLL_LAG_MAX: where the drawn path
      // itself turns hard below 200 ft (a fix-following S-turn on a short final at 7-13 deg/s), the low rate left the wings level or
      // banked the other way through the whole turn (roll_turn_samples 1 -> 16 in the weekend window); there the bank follows at up to
      // ROLL_RATE, just enough to stay within ROLL_LAG_MAX of the turn [inf: 8 deg]
      const step = clamp((rollT - D.roll) * kr, -rrL * D2R * dt, rrL * D2R * dt), lagX = Math.abs(rollT - (D.roll + step)) - ROLL_LAG_MAX * D2R;
      D.rollCatch = lagX > 0 && rrL < ROLL_RATE;   // (read by tools/traffic: a roll faster than ROLL_RATE_LO that the turn forces)
      D.roll += D.rollCatch ? Math.sign(rollT - D.roll) * Math.min(Math.abs(rollT - D.roll), Math.abs(step) + Math.min(lagX, (ROLL_RATE - rrL) * D2R * dt)) : step;
    }
    const up = T && T.retract && !c.ground && hAgl > 300 ? 0 : 1;
    D.gear += clamp(up - D.gear, -dt / 6, dt / 6);
    D.flaps = !c.ground && hAgl < 1000 && (tr.phase === 'final' || tr.phase === 'base') ? 1 : 0;
    // (round 4) a continuous flap fraction for a drawable that animates the flaps (0 up, FLAPS_TO take-off, 1 landing), moving at
    // 1/6 per s: take-off flaps on a take-off roll and in the initial climb below 400 ft, landing flaps on final / base below
    // 1,000 ft and on the landing roll until taxi speed [inf: the schedule; no type's flap settings were read]
    // (round 4 iteration 3, F4) the take-off setting from a hold / run-up / line-up stays set through the taxi onto the runway (latch
    // tr._toFl, cleared by a landing roll, parking, a hangar, no signal or the air) - as js/live/aircraft.js flapRule
    const ph = tr.phase;
    // (round 5, V1) the take-off setting is set only BEFORE a departure. After a landing roll the aircraft is arriving (tr._postLand) until
    // it is airborne again, parked / in a hangar, or shows a departure: lined up, a take-off / touch-and-go / stop-and-go roll, a run-up, or
    // a take-off plan as its target. While arriving: the landing setting stays on the landing roll and on the runway (runway taxi), the
    // flaps go up once it has left the runway (the after-landing check: the exit / taxi-in, timing [inf]) and stay up to the parking
    // position - a hold-short on the taxi-in (a crossing of 28R after a 28L landing) gets no take-off flaps. The F4 latch of iteration 3 set
    // them at every hold-short: video P's PC-12 extended 15 deg at its post-landing hold and taxied in with them to its parking position
    if (fw) {
      if (!c.ground) tr._postLand = false;
      else if (ph === 'landing_roll') tr._postLand = true;
      else if (['line_up', 'takeoff_roll', 'runup', 'touch_and_go', 'stop_and_go', 'parked', 'hangared'].includes(ph) || /^x?plan:takeoff/.test(o.mode || '')
        || (tr._stillSince != null && tDisp - tr._stillSince > 300000)) tr._postLand = false;   // (or standing still for 5 min: a new start [inf])
    }
    const post = fw && c.ground && !!tr._postLand;
    if (fw && c.ground && !post && ['hold_short', 'runup', 'line_up', 'takeoff_roll'].includes(ph)) tr._toFl = true; else if (!c.ground || post || ['landing_roll', 'parked', 'hangared', 'no_signal'].includes(ph)) tr._toFl = false;
    // (round 5 iteration 2, G8) on the runway while arriving the setting is KEPT (the views' rule, js/live/aircraft.js flapRuleOf): the landing
    // setting from the landing roll through the runway taxi, but 0 once the flaps went up off the runway - a landed aircraft crossing 28R on
    // its taxi-in got the landing setting again (414 frames in the night window) while the views kept 0
    const fT = !fw ? 0 : (post && ph === 'runway_taxi') ? (D.flapsT ?? 1) : (!c.ground && hAgl < 1000 && (ph === 'final' || ph === 'base' || ph === 'go_around' || ph === 'low_pass')) || (c.ground && ph === 'landing_roll' && (post || c.v > TAXI_V)) ? 1
      : (c.ground && !post && (ph === 'takeoff_roll' || ph === 'line_up' || ph === 'hold_short' || ph === 'runup' || ph === 'touch_and_go' || ph === 'stop_and_go' || (tr._toFl && (ph === 'taxi' || ph === 'runway_taxi')))) || (!c.ground && hAgl < 400 && tr._loT != null && tDisp - tr._loT < 60000) ? FLAPS_TO : 0;
    // (round 4 iteration 2, F8: after a take-off roll the flaps never go on to the landing setting while the body climbs out - 0.4 -> 1.0
    // at 50 ft right after a weekday take-off)
    const fT2 = fw && !c.ground && tr._toT != null && tDisp - tr._toT < TO_KEEP_S * 1000 && (c.vy || 0) > -1.5 ? Math.min(fT, FLAPS_TO) : fT;
    D.flapsF = (D.flapsF ?? fT2) + clamp(fT2 - (D.flapsF ?? fT2), -dt / 6, dt / 6); D.flapsT = fT2;
  }
  displayPhase(tr, t) {
    const F = tr.fx; let i = F.length - 1; while (i > 0 && F[i].t > t) i--;
    let f = F[i];
    let ph = tr.vehicle ? 'vehicle' : (f && f.ph) || 'unknown', pi = (f && f.pi) || {};
    if (tr.stale && tr.park) { ph = tr.park.inside ? 'hangared' : 'parked'; pi = { src: tr.park.inside ? 'inf' : 'obs', rule: tr.park.inside ? 'signal ended at a hangar' : 'parked, no signal' }; }
    else if (tr.stale) {
      // (iteration 2 of review round 3, F6: a silent aircraft whose take-off / roll-out is being continued (runwayCont) is not
      // 'No signal - last position': it is labelled by the drawn motion, inferred)
      const c = tr.ctl, mv = !!c && (Math.abs(c.v) > 1 || !c.ground);
      if (mv) { ph = tr._planPh || (c.ground ? (this.runwayStrict(c.x, c.z) ? 'runway_taxi' : 'taxi') : 'initial_climb'); pi = { src: 'inf', rule: 'signal ended; the motion is continued (reconstructed)', provisional: true }; }
      else { ph = 'no_signal'; pi = { src: 'inf', rule: 'signal ended here; drawn at its last position (' + ((tr.stalePose && tr.stalePose.rule) || 'newest fix') + ')' }; }
    }
    // (round 6: not while the drawn body is still taxiing up behind its target - 'In hangar' at 7 kt)
    else if (tr.inHangarRest && !(tr.ctl && Math.abs(tr.ctl.v) > 1.5)) { ph = 'hangared'; pi = { src: 'inf', rule: 'standing inside ' + tr.inHangarRest }; }
    else if (!tr.vehicle && tr.ctl) { const r = this.drawnPhase(tr, ph, pi); if (r) { ph = r[0]; pi = r[1]; } }
    if (!tr.vehicle && tr.ctl && !tr.inHangarRest) { const r = this.labelPost(tr, ph, pi, t); ph = r[0]; pi = r[1]; }
    // (round 5 iteration 3, G8) the roll of a RECONSTRUCTED landing (an x/plan landing roll) is labelled in order, never backwards: when the fixes
    // after it take off again (an airborne fix, or one labelled take-off roll / touch-and-go, before it slows to taxi speed) the whole roll is
    // the touch-and-go - 'Touch-and-go' from the touchdown to the lift-off (the classifier's own label for the episode; a take-off plan that
    // joins it may slow down and speed up again on the runway, and 'Take-off roll' on it would go back or read 'Take-off roll' at 22 kt and
    // braking); otherwise a landing roll, and once 'Take-off roll' has been shown it stays. The fix labels and the plan phase alternated:
    // 'Take-off roll' at a 61-kt touchdown, 'Landing roll' 2.5 s later, then 'Take-off roll' again (weekend, pat, weekday). The episode ends in
    // the air or below taxi speed (7.7 m/s)
    { const c1 = tr.ctl, fw1 = c1 && tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle;
      if (!fw1 || !c1.ground || Math.abs(c1.v) < 7.7) tr._tgo = null;
      else if (ph === 'landing_roll' || ph === 'takeoff_roll' || ph === 'touch_and_go') {
        if (!tr._tgo && /^x?plan:landing[^:]*:roll/.test(tr._tgtMode || '')) { let tg = false;
          for (let k = i + 1; k < F.length && F[k].t - t < 90000; k++) { const g = F[k]; if (!g.ground || ['takeoff_roll', 'touch_and_go', 'stop_and_go'].includes(g.ph)) { tg = true; break; } if ((g.gsm || 0) < 7.7) break; }
          tr._tgo = { tg, to: false }; this.counters.tgoEpisodes = (this.counters.tgoEpisodes || 0) + 1; }
        const E = tr._tgo;
        if (E) { const was = ph;
          if (E.tg) ph = 'touch_and_go';
          else if (ph === 'takeoff_roll') E.to = true; else if (E.to && ph === 'landing_roll') ph = 'takeoff_roll';
          if (ph !== was) pi = { ...pi, src: 'inf', rule: ph === 'touch_and_go' ? 'reconstructed touch-and-go: the fixes after it take off again' : 'reconstructed roll: a take-off roll does not become a landing roll again', provisional: true }; } } }
    if (tr.scope === 'overflight' && PHASES[ph] && PHASES[ph].airborne && !['heli_hover_taxi', 'heli_hover'].includes(ph)) ph = 'overflight';
    // (iteration 3 of review round 3, F4) a change between two runway labels on the ground (lined up / runway taxi / take-off or
    // landing roll / touch-and-go) is shown only once it has held for 2 s - a 1-s 'Landing roll (provisional)' flickered inside
    // a take-off roll [inf: 2 s]
    const c0 = tr.ctl;
    // (only a change INTO a landing roll / touch-and-go, or into a take-off roll from taxiing / lined up, is held back; a landing roll
    // that speeds up again becomes a take-off roll at once)
    // (never when the label held would itself contradict the body: 'lined up' faster than 12 kt, 'runway taxi' faster than 30 kt)
    const stale0 = c0 && ((tr.phase === 'line_up' && Math.abs(c0.v) > 6) || (tr.phase === 'runway_taxi' && Math.abs(c0.v) > 15.4));
    // (a landing roll that becomes a touch-and-go is one episode: not held)
    // (round 4, E5: a take-off roll that is accelerating - > 0.5 m/s in 1 s - is shown at once: 'Lined up' stayed for the first 2 s of
    // case S's roll; a reconstructed touch-and-go / stop-and-go roll is not held either - the plan says what it is)
    const accT = (() => { const H2 = tr._vh2; if (!H2 || !c0 || H2.length < 2) return 0; for (let k = H2.length - 1; k >= 0; k--) if (t - H2[k][0] >= 999) return Math.abs(c0.v) - H2[k][1]; return 0; })();
    const planTG = tr._planPh === 'touch_and_go' || tr._planPh === 'stop_and_go';
    // (round 4 iteration 2: nor a PLANNED take-off roll - a rolling start out of the line-up kept 'Lined up' for its first second at 6-9 kt)
    const hold = !stale0 && !planTG && ((ph === 'landing_roll' && tr.phase !== 'touch_and_go') || (ph === 'touch_and_go' && tr.phase !== 'landing_roll') || (ph === 'takeoff_roll' && (tr.phase === 'runway_taxi' || tr.phase === 'line_up') && !(accT > 0.5) && tr._planPh !== 'takeoff_roll'));
    if (ph !== tr.phase && hold && RWY_LABELS.includes(tr.phase) && c0 && c0.ground) {
      const Q = tr._phPend; if (!Q || Q.ph !== ph) tr._phPend = { ph, t };
      if (!Q || Q.ph !== ph || t - Q.t < 2000) { ph = tr.phase; pi = tr._piLast || pi; }
    } else tr._phPend = null;
    // (and a roll label, once shown, stays >= 2 s unless the body speeds up into a take-off roll or leaves the ground)
    // (a landing roll that speeds up again - > 1 m/s over its slowest - is let go at once: a landing roll does not speed up)
    if (c0 && ROLL_LABELS.includes(tr.phase)) tr._holdVmin = Math.min(tr._holdVmin ?? 1e9, Math.abs(c0.v)); else tr._holdVmin = null;
    if (ph !== tr.phase && ROLL_LABELS.includes(tr.phase) && RWY_LABELS.includes(ph) && ph !== 'takeoff_roll' && c0 && c0.ground && tr._phShownT != null && t - tr._phShownT < 2000
      && !(tr.phase === 'landing_roll' && Math.abs(c0.v) > (tr._holdVmin ?? 1e9) + 1.0)) { ph = tr.phase; pi = tr._piLast || pi; }
    // (round 4 iteration 2, F7) 'Parked' never becomes 'Stopped' / 'Taxiing' while the body has not moved since it was shown parked (the
    // parked SF50 of the case S pack flipped 'Parked' <-> 'Stopped (provisional)' three times while still)
    if (tr.phase === 'parked' && (ph === 'taxi' || ph === 'no_signal') && c0 && c0.ground && Math.abs(c0.v) < 0.5 && (tr._movedT == null || tr._movedT <= (tr._phShownT ?? 0))) { ph = 'parked'; pi = tr._piLast || pi; }
    // (F7) two short flips held back (the others contradict the drawn body, which the label gates check): a step BACK in the pattern-leg
    // order in the air ('Climbing out' -> 'Crosswind' 5.7 s -> 'Climbing out') is shown once it has held for LEG_BACK_S; and a lined-up
    // body on the runway that is about to roll ('Lined up' -> 'Stopped' / 'Taxiing on the runway' for 0.2-0.7 s -> 'Take-off roll') keeps
    // 'Lined up' for up to LABEL_HOLD_S while it is aligned and slower than 6 m/s
    if (ph !== tr.phase && tr.phase && c0) {
      // (only crosswind / downwind -> climbing out / upwind: a 'base' or 'final' that climbs is a crosswind / go-around at once -
      // label_vertical_sense)
      const back = !c0.ground && (tr.phase === 'crosswind' || tr.phase === 'downwind') && (ph === 'initial_climb' || ph === 'upwind');
      // (not while it speeds up: a rolling start without a slow line-up showed 'Lined up' at 9 kt, accelerating)
      const luHold = c0.ground && tr.phase === 'line_up' && (ph === 'taxi' || ph === 'runway_taxi') && Math.abs(c0.v) < 6 && !(accT > 0.3) && this.runwayStrict(c0.x, c0.z, 0)
        && (() => { const U = this.runwayAt(c0.x, c0.z, 0); if (!U) return false; const hR = bearR(U.r.dir[0], U.r.dir[1]); return Math.min(Math.abs(wrapPi(c0.psi - hR)), Math.abs(wrapPi(c0.psi - hR - Math.PI))) < 10 * D2R; })();
      // (and between two 'calm' ground labels at walking speed - parked / taxi / holding short / run-up - for CALM_HOLD_S: 0.1-0.2-s flips
      // 'Parked' -> 'Stopped' -> 'Taxiing', 'Taxiing' -> 'Parked' -> 'Taxiing' as a body starts or stops)
      // (round 7: below 2.3 m/s, was 1.5 - the run-up / hold label ends at 3 kt, the speed of a turn at the nose wheel's radius, and it flipped there every 0.1 s)
      const calm = c0.ground && Math.abs(c0.v) < 2.3 && CALM_LABELS.includes(ph) && CALM_LABELS.includes(tr.phase);
      // (round 7 iteration 2: a body driving along a runway's edge flipped between 'Taxiing' and 'Taxiing on the runway' up to 5 times in 2 s)
      // (back onto the runway within 3 s of leaving it reads 'Taxiing' until those 3 s are over; a body that has left it never reads 'on the runway')
      // (round 8: nor when its way leaves the runway again within RW_SOON_MS: a taxi path that clips the runway's edge read 'Taxiing on the runway' for 0.4-0.8 s)
      const rwT = c0.ground && ph === 'runway_taxi' && tr.phase === 'taxi' && ((tr._rwFl != null && t >= tr._rwFl && t - tr._rwFl < 3000) || this.offRwySoon(tr, t));
      if (rwT) { ph = tr.phase; pi = tr._piLast || pi; }
      else if (back || luHold || calm) { const Q = tr._lblPend; if (!Q || Q.ph !== ph) tr._lblPend = { ph, t };
        // (round 5, V5: and a hold / run-up label stays while the body has not started to move - 'Engine run-up' -> 'Stopped' 0.4 s -> 'Taxiing'
        // as case W1's planned taxi began from rest; up to the 0.5 m/s at which 'standing still' ends - at 0.36 m/s it read 'Stopped' for 0.2 s)
        if (t - tr._lblPend.t < (back ? LEG_BACK_S : calm && !luHold ? CALM_HOLD_S : LABEL_HOLD_S) * 1000 || (calm && ph === 'taxi' && (tr.phase === 'runup' || tr.phase === 'hold_short') && Math.abs(c0.v) <= 0.5)) { ph = tr.phase; pi = tr._piLast || pi; } }
      else tr._lblPend = null;
    } else tr._lblPend = null;
    tr._piLast = pi;
    if (ph !== tr.phase) { if ((ph === 'taxi' || ph === 'runway_taxi') && (tr.phase === 'taxi' || tr.phase === 'runway_taxi')) tr._rwFl = t; tr.phase = ph; tr._since = f ? f.t : t; tr._phShownT = t; }
    // (and the runway a taxi label names: '10L/28R' <-> '28R' as the body turns across the axis)
    let rwS = pi.rwy || null; if ((ph === 'taxi' || ph === 'runway_taxi') && tr._rwPh === ph && rwS !== tr._rwS) { if (!tr._rwP || tr._rwP.r !== rwS || t < tr._rwP.t) tr._rwP = { r: rwS, t }; if ((t - tr._rwP.t < CALM_HOLD_S * 1000 && c0 && Math.abs(c0.v) < 5) || (ph === 'runway_taxi' && tr._rwS && this.offRwySoon(tr, t))) rwS = tr._rwS; } else tr._rwP = null; tr._rwPh = ph; tr._rwS = rwS;
    tr.phaseInfo = { label: (PHASES[ph] || PHASES.unknown).label, rwy: rwS, leg: pi.leg || null, src: pi.src || null, rule: pi.rule || null, since: tr._since || t,
      provisional: !!pi.provisional, tower: towerStatus(t) };
    // (iteration 3, F4) 'Taxiing' on a body that has stood still for more than 10 s is 'Stopped' (on the runway: 'Stopped on the
    // runway'): case P stood at its parking position for 55 s labelled 'Taxiing' [inf: 10 s, 0.3 m/s]
    // (hysteresis: still below 0.3 m/s, moving again above 0.5 m/s)
    // (round 7, N3: a body that turns about one wheel - c.pv, the speed of its reference point - is taxiing, not standing: a business jet turning at 15 deg/s read 'Stopped')
    const vS = c0 ? Math.max(Math.abs(c0.v), c0.ground ? c0.pv || 0 : 0) : 0;
    if (c0 && c0.ground && vS < 0.3) { if (tr._stillSince == null) tr._stillSince = t; } else if (!c0 || !c0.ground || vS > 0.5) tr._stillSince = null;
    if (c0 && Math.abs(c0.v) > 0.5) tr._movedT = t;   // (not a pivot at a parking place: it stays 'Parked' until it leaves)
    // (round 4, E7: after STOP_LABEL_S still - or at once when the body has not moved since it was drawn - and 'Parked' when the rest
    // pose is a parking pose: case S was 'Taxiing' at its FBO spot before it moved, case P 'Taxiing' at 0 kt in its parking spot)
    // (round 10: not for the first time when its target drives off already: two singles read 'Stopped' for half a second as they set off, after a stop of 3 s)
    if (c0 && c0.ground && vS < 0.3 && Math.abs(c0.w || 0) < D2R) { if (tr._stN == null) tr._stN = t; } else tr._stN = null;
    const tvP = tr._tgtVp; tr._tgtVp = tr._tgtV || 0; const goes = tr._tgtVp >= 0.3 && tr._tgtVp > (tvP ?? 0) && (tr._stN == null || t - tr._stN < 3000), stS = tr._stS; tr._stS = false;
    if ((ph === 'taxi' || ph === 'runway_taxi') && tr._stillSince != null && (stS || !goes) && (t - tr._stillSince > STOP_LABEL_S * 1000 || tr._movedT == null || (t - tr._stillSince > STOP_SURE_S * 1000 && this.staysPut(tr, t)))) {
      tr._stS = true; const RP = tr.restPose, parkP = ph === 'taxi' && RP && (RP.isPark || RP.spot) && !this.runwayStrict(c0.x, c0.z, 0);
      tr.phaseInfo.label = parkP ? 'Parked' : ph === 'taxi' ? 'Stopped' : 'Stopped on the runway'; tr.phaseInfo.src = 'inf'; tr.phaseInfo.rule = 'drawn state: standing still' + (tr._movedT == null ? ' (has not moved)' : ' for ' + Math.round((t - tr._stillSince) / 1000) + ' s') + (parkP ? ' at a parking position' : ''); tr.phaseInfo.provisional = true; }
    // (round 7 iteration 2, Q1) a label that says the aircraft stands does not stay on a body that turns: more than 10 deg off the heading it stood at, and still turning, it is 'Taxiing'
    // (iteration 3: 'Taxiing on the runway' where its label is one of a runway: it read 'Taxiing 28R' between 'Taxiing on the runway 28R' and 'Lined up 28R')
    if (c0 && c0.ground && tr.dims && tr.dims.cls !== 'heli' && !tr.vehicle) { const wA = Math.abs(c0.w || 0) / D2R;
      // (the heading counts from where the label began, or where it last stood still; the label holds for TURN_HOLD_S after the turn, so it does not flicker)
      const stL = /^(Parked|Stopped|Holding short|Engine run-up|Lined up)/.test(tr.phaseInfo.label), held = tr._stT != null && t >= tr._stT && t - tr._stT < TURN_HOLD_S * 1000;
      if (stL && !tr._stL) tr._stH = c0.psi; tr._stL = stL;
      if (wA < 0.5 && vS < 0.3 && !held && !(goes && tr._stT != null)) { tr._stH = c0.psi; tr._stT = null; }
      else { if (wA > 1 && tr._stH != null && Math.abs(wrapPi(c0.psi - tr._stH)) > 10 * D2R) tr._stT = t;
        // (round 10: and until it stands again: the hold ran out on a single that had turned at its run-up place and was driving off at 3 kt, and it read 'Engine run-up' again for half a second)
        if (tr._stT != null && (t - tr._stT < TURN_HOLD_S * 1000 || vS >= 0.3 || goes) && t >= tr._stT && stL) { tr.phaseInfo.label = PHASES[RWY_LABELS.includes(ph) ? 'runway_taxi' : 'taxi'].label; tr.phaseInfo.src = 'inf'; tr.phaseInfo.rule = 'drawn state: turning'; tr.phaseInfo.provisional = true; } } }
    // (round 7 iteration 2, Q1) a body being turned at rest: 'Being repositioned' at a parking place, else 'Taxiing'
    if (c0 && c0.ground && tr._tugT != null && t - tr._tugT >= 0 && t - tr._tugT < TURN_HOLD_S * 1000) { const pkL = ph === 'parked' || /^Parked/.test(tr.phaseInfo.label); if (pkL || /^(Stopped|Holding|Engine run-up|Taxiing)/.test(tr.phaseInfo.label)) {
      tr.phaseInfo.label = pkL && Math.abs(c0.v) < 0.5 ? 'Being repositioned' : PHASES[RWY_LABELS.includes(ph) ? 'runway_taxi' : 'taxi'].label; tr.phaseInfo.src = 'inf'; tr.phaseInfo.rule = 'drawn state: turned at rest toward ' + (tr.restPose && tr.restPose.hdgReal ? 'its reported heading' : 'its way out'); tr.phaseInfo.provisional = true; } }
    // (round 4 iteration 2, F7) a body standing still whose signal ends keeps what it was doing, with the signal state: 'Stopped · no signal'
    // (the PC-12 of the case P pack alternated 'Stopped (provisional)' <-> 'No signal · last position' at its parking position as its
    // signal came and went)
    if (!tr.stale && c0 && c0.ground && Math.abs(c0.v) < 0.3) tr._stillLabel = { label: tr.phaseInfo.label, t };
    else if (!tr.stale) tr._stillLabel = null;
    if (ph === 'no_signal' && tr._stillLabel && (tr._movedT == null || tr._movedT <= tr._stillLabel.t) && /^(Stopped|Parked|Holding short|Engine run-up)/.test(tr._stillLabel.label)) {
      tr.phaseInfo.label = tr._stillLabel.label.replace(/ · no signal$/, '') + ' · no signal'; }
    if (tr.hand) Object.assign(tr.phaseInfo, { label: 'Being repositioned', src: 'inf', rule: tr.stalePose.rule, provisional: true });
  }
  // (iteration 3 of review round 3, F3 / F4) the label of a fixed-wing body against its drawn state, after drawnPhase: a runway label
  // (roll, runway taxi, lined up, touch-and-go) on an AIRBORNE body is its flight phase (the plan's, or by its vertical sense:
  // climbing out / final / low pass); 'final' climbing > 300 ft/min above 50 ft is a go-around, 'base' climbing a crosswind leg,
  // 'climbing out' descending > 300 ft/min a final (lined up) or an arrival; 'base' lined up with a runway's final - within 15 deg
  // and 100 m of the extended centreline, 0-4 km before its threshold - is 'final'; on the ground a 'take-off roll' slower than
  // half of VR that is not speeding up is runway taxi [inf: every threshold]
  labelPost(tr, ph, pi, t) {
    const c = tr.ctl; if (!c || !tr.dims || tr.dims.cls === 'heli') return [ph, pi];
    const mk = (p, why, ex = null) => [p, { ...pi, src: 'inf', rule: 'drawn state: ' + why, provisional: true, ...(ex || {}) }];
    const hAgl = (c.y - this.groundY(c.x, c.z)) / FT, vsf = (c.vy || 0) / FT * 60, v = Math.abs(c.v);
    // (round 4) the body's speed 1 s ago (0.2-s samples, 2.5 s kept)
    const H = tr._vh2 || (tr._vh2 = []); if (!H.length || t - H[H.length - 1][0] >= 200 || t < H[H.length - 1][0]) { if (H.length && t < H[H.length - 1][0]) H.length = 0; H.push([t, v]); while (H.length && t - H[0][0] > 2500) H.shift(); }
    const vAgo = (s) => { for (let k = H.length - 1; k >= 0; k--) if (t - H[k][0] >= s * 1000 - 1) return H[k][1]; return null; };
    const v1 = vAgo(1.0), acc1 = v1 != null ? v - v1 : 0;
    // (round 4 iteration 2, F8) a lift-off from a take-off roll / touch-and-go starts a climb-out that lasts until the next runway event:
    // within TO_KEEP_S of it, below 1,500 ft and not descending, a 'low pass' / 'final' / 'go-around' / 'arriving' label of the fixes is the
    // climb-out (the leg rule below may still make it crosswind / departing) - a weekday single was labelled 'Low pass (touch-and-go or low
    // approach)' at 44-52 ft right after its take-off, and its flaps went to the landing setting [inf: 90 s, -300 ft/min]
    // (round 4 iteration 3, F6) the lift-off latch is set on the first airborne frame of a body that was rolling (>= 0.6 VR), whatever
    // label it had on that frame - a fix-following lift-off ('ga:lin') carried the fix's 'runway_taxi' / 'taxi' label and the latch was
    // not set: 'Low pass' 0.3 s at the lift-off and 2.2 s at 46-50 ft six seconds later (weekday 'case A')
    if (tr._lpG && !c.ground && ((tr._lpV ?? 0) >= 0.6 * this.spd(tr).vr || ['takeoff_roll', 'touch_and_go', 'stop_and_go', 'line_up', 'runway_taxi'].includes(tr.phase))) tr._toT = t;
    tr._lpV = c.ground ? v : null;
    if (c.ground && v < 0.75 * this.spd(tr).vr) tr._toT = null;
    tr._lpG = !!c.ground;
    if (!c.ground) return this.senseLabel(tr, c, t, this.lineLabel(tr, c, this.airLabel(tr, c, ph, pi, t, mk, hAgl, vsf, v), hAgl, vsf), vsf);
    tr._sense = tr._climbT = tr._outT = tr._inT = tr._dnT = tr._awayT = null;
    // ---- on the ground (round 4, E5 / E6)
    const U = this.runwayAt(c.x, c.z, 3);
    // the runway end of a runway label is the one the body moves along (at rest: the one its nose points to) - a 28R landing was
    // labelled 'Landing roll 10L'; a body crossing the runway (> 60 deg off its axis) is labelled with the runway, not an end
    // (round 4 iteration 2, F7: a body turning off the runway keeps the end it was moving along - 'Taxiing on the runway 28L' -> '10R/28L'
    // for 1.5 s -> 'Taxiing')
    // (only while it still moves within 90 deg of that end's direction: a body crossing the runway, or moving back against the end, is
    // labelled with the runway - 'Taxiing on the runway 28L' 90-106 deg off the axis was kept for a whole crossing)
    // (round 5, V5) inside a take-off plan the runway end is the plan's (one format through the whole line-up: case W1 read 'Taxiing on the
    // runway 10L/28R' -> 'Taxiing' -> 'Taxiing on the runway 28R' while it turned onto 28R)
    const endOfBody = () => { if (!U) return null; const hR = bearR(U.r.dir[0], U.r.dir[1]), h = v > 2.5 ? bearR(c.vx, c.vz) : c.psi, [e1, e2] = U.r.id.split('/'), cs = Math.cos(h - hR), pr = tr.phaseInfo && tr.phaseInfo.rwy;
      // (the plan's end only while the body moves less than 90 deg away from it - a taxi across the runway to its line-up point reads the runway)
      if (tr._planEnd && (tr._planEnd === e1 ? cs > 0.02 : tr._planEnd === e2 ? cs < -0.02 : false)) return tr._planEnd;
      if (Math.abs(cs) < 0.5 && ((pr === e1 && cs > 0.02) || (pr === e2 && cs < -0.02))) return pr; return Math.abs(cs) < 0.5 ? U.r.id : cs >= 0 ? e1 : e2; };
    let r = [ph, pi];
    if (ph === 'line_up' && !U) r = mk('taxi', 'not on a runway');
    else if (ph === 'line_up') {
      const hR = bearR(U.r.dir[0], U.r.dir[1]), mis = Math.min(Math.abs(wrapPi(c.psi - hR)), Math.abs(wrapPi(c.psi - hR - Math.PI))) / D2R;
      // (round 4 iteration 2, F1: at any speed - 'Lined up' was shown at 10.5 kt 90 deg off the axis; and accelerating is a take-off roll
      // only when aligned (< 10 deg) and not inside a planned taxi onto the runway - 'Take-off roll 28R' at 6-8 kt while still turning on)
      if (mis > 30) r = this.runwayStrict(c.x, c.z, 0) ? mk('runway_taxi', 'on the runway, not lined up (' + Math.round(mis) + ' deg off its axis)') : mk('taxi', 'crossing the runway edge, not lined up');
      // (round 4 iteration 3, F8) still turning onto the axis while it rolls (> 10 deg off, > 0.5 m/s) is runway taxi: case W1 was 'Lined up 28R'
      // for 10 s at 2 kt and 18 deg off the runway heading
      else if (v > 0.5 && mis > 10 && this.runwayStrict(c.x, c.z, 0)) r = mk('runway_taxi', 'turning onto the runway (' + Math.round(mis) + ' deg off its axis)');
      else if (v > 2.5 && acc1 > 0.5 && mis < 10 && !['line_up', 'taxi', 'runway_taxi'].includes(tr._planPh)) r = mk('takeoff_roll', 'accelerating along the runway');
      // (round 4 iteration 2) speeding up inside the planned taxi onto the runway is runway taxi, not 'Lined up' (the last line-up rung
      // has no slow section: the od3s single sped up 4 -> 9 kt on the runway, then slowed to the 5.8-kt rolling start)
      else if (v > 2.5 && acc1 > 0.4) r = mk(this.runwayStrict(c.x, c.z, 0) ? 'runway_taxi' : 'taxi', 'speeding up on the runway, not lined up yet');
      // (round 5 iteration 2, G4) and still moving faster than a walk onto the line-up point is runway taxi: a planned line-up read 'Lined up
      // 28L (provisional)' ~4 s before the body stopped, while it still rolled at 7 kt (weekend case J)
      // (and a rolling start that never stops reads Taxiing -> Taxiing on the runway -> Take-off roll: case S read 'Lined up 28L' at 7.3 kt
      // through its whole turn onto 28L)
      else if (v > 2.5) r = mk(this.runwayStrict(c.x, c.z, 0) ? 'runway_taxi' : 'taxi', 'moving onto the line-up point (' + (v / KT).toFixed(0) + ' kt)');
    } else if (ph === 'hold_short' && this.runwayStrict(c.x, c.z, 0)) r = mk('runway_taxi', 'standing on runway pavement');
    else if (ph === 'takeoff_roll' && v < 0.5 * this.spd(tr).vr) {
      // (a slow 'take-off roll' that is not speeding up - a back-taxi at 20 kt - or that moves against its runway end is runway taxi; at
      // once, it used to take a 3-s history)
      const e = endOfBody(), back = e && pi.rwy && /^\d+[LRC]?$/.test(pi.rwy) && /^\d+[LRC]?$/.test(e) && e !== pi.rwy;
      // (round 7 iteration 2: nor a body that still turns onto the axis below 20 kt - 'Take-off roll' at 4 to 15 kt and up to 20 deg off the runway, following its reports)
      // (iteration 3: and above 20 kt one that is more than 8 deg off it: 'Take-off roll 10L/28R' for 0.5 s on a single taxiing across 28R at 20 kt)
      const hRt = U && tr.phase !== 'takeoff_roll' ? bearR(U.r.dir[0], U.r.dir[1]) : null, off = hRt != null && Math.min(Math.abs(wrapPi(c.psi - hRt)), Math.abs(wrapPi(c.psi - hRt - Math.PI))) > (v < 10 ? 2 : 8) * D2R;
      if (off && !back) r = mk(this.runwayStrict(c.x, c.z, 0) ? 'runway_taxi' : 'taxi', 'turning onto the runway');
      // (round 10: nor one that is only as fast as it was 2 s before: a rolling start whose taxi onto the runway ended 1 m/s faster than the roll begins)
      else if (back || (v1 != null && acc1 < 0.3) || (tr.phase !== 'takeoff_roll' && tr.phase !== 'line_up' && vAgo(2.0) != null && v - vAgo(2.0) < 0.5) || (v1 == null && !(tr._planPh === 'takeoff_roll'))) r = mk(this.runwayStrict(c.x, c.z) ? 'runway_taxi' : 'taxi', back ? 'moving against the runway direction' : 'rolling slowly, not accelerating');
    }
    // (round 4 iteration 3, F6) a body accelerating (> 0.3 m/s over 1 s) with its nose up (> 2 deg, the rotation) is taking off, never
    // 'Landing roll' (0.1 s at 59 kt and 7.2 deg on weekday 'case A')
    if (r[0] === 'landing_roll' && acc1 > 0.3 && (tr.disp.pitch || 0) > 2 * D2R && !(tr.xplan && tr.xplan.kind === 'landing' && t >= tr.xplan.t0 && t <= tr.xplan.t1)) r = mk('takeoff_roll', 'accelerating with the nose up');
    if (RWY_LABELS.includes(r[0]) && U) { const e = endOfBody(); if (e && r[1].rwy !== e) r = [r[0], { ...r[1], rwy: e }]; }
    // (and off the runway inside a plan: its runway end, as in the air above)
    else if (r[1] && r[1].rwy && r[1].rwy.includes('/') && tr._planEnd && r[1].rwy.split('/').includes(tr._planEnd)) r = [r[0], { ...r[1], rwy: tr._planEnd }];
    // (round 9, T-175) no label of a flight on a body that is on the ground, at any speed: 'Arriving' stood on one that had stopped
    if (PHASES[r[0]] && PHASES[r[0]].airborne) r = mk(U && this.runwayStrict(c.x, c.z, 0) ? 'runway_taxi' : 'taxi', 'on the ground', { rwy: U ? endOfBody() : null, leg: null });
    return r;
  }
  // (round 9, T-175 and T-181) the sense of an airborne label against the drawn flight. The classifier's 'Arriving' only means closer to the field than three reports before, and it stands until the next report: it
  // stood on jets climbing at 1,400 to 2,500 ft/min after their take-off, and for up to a minute on aircraft that had crossed the field and flew away from it; 'Departing' stood on others that flew in
  // to land. The drawn body decides: for SENSE_S it climbs by more than 500 ft/min, or flies away from the field without descending by more than 300 ft/min -> 'Departing'; it flies toward it without
  // climbing by more than 300 ft/min -> 'Arriving' (not in the first TO_DEP_S after a take-off above the traffic pattern and without a descent since: a departure that turns back over the field).
  // (round 10, T-190) A climb toward the field is a departure only of an aircraft that belongs to it, took off here in view or flew away before. One that is first seen climbing in from outside is on its way across:
  // it read 'Departing' for 13 s, and 'Arriving' would be as wrong (T-175) -> 'Overflight', provisional, until the classifier has its own answer or the body does something else.
  // The last answer stands while the body does neither; a descent of SENSE_S ends 'Departing'. Where the label before was another one (a leg, a climb-out) there is nothing to wait for. And a base leg
  // flies toward the runway's line: a body that has flown away from it for AWAY_S (one crossed both runways at 430 ft and read 'Base') is on none [inf: every threshold]
  senseLabel(tr, c, t, r, vsf) {
    const rr = (c.x * c.vx + c.z * c.vz) / Math.max(1, Math.hypot(c.x, c.z)), away = rr > SENSE_V && vsf > -300, on = (k, q) => { tr[k] = q ? tr[k] ?? t : null; return tr[k] != null && t - tr[k] >= SENSE_S * 1000; };
    if (tr._toT !== tr._toS) { tr._toS = tr._toT; tr._toDn = false; } if (vsf < -300) tr._toDn = true;
    const dep = tr._toT != null && t - tr._toT < TO_DEP_S * 1000 && !tr._toDn && c.y - this.groundY(c.x, c.z) > 1500 * FT, toward = rr < -SENSE_V && vsf < 300 && !dep;
    const cin = vsf > 500 && rr < -SENSE_V && tr._toT == null && tr.scope !== 'hwd' && tr._sense !== 'departing', up = on('_climbT', vsf > 500 && !cin), over = on('_overT', cin), out = on('_outT', away), into = on('_inT', toward), down = on('_dnT', vsf < -300);
    // (not in the last SENSE_NX before a report that brings a label of its own: 'Arriving' showed for 0.4 s between 'Departing' and 'Downwind')
    const S0 = tr._sense; if (up || out || dep) tr._sense = 'departing'; else if (over) tr._sense = 'overflight'; else if (into) tr._sense = 'arriving'; else if (down && S0 === 'departing') tr._sense = null;
    if (S0 != null && tr._sense !== S0) { const q = tr.fx.find(f => f.t > t); if (q && q.t - t < SENSE_NX && q.ph && q.ph !== 'arriving' && q.ph !== 'departing') tr._sense = S0; }
    const as = (p, why) => [p, { ...r[1], src: 'inf', rule: 'drawn state: ' + why, provisional: true, rwy: null, leg: null }], now = () => { if (away || toward) tr._sense = away ? 'departing' : 'arriving'; return tr._sense; };
    if (r[0] === 'arriving' || r[0] === 'departing') { if (tr.phase !== 'arriving' && tr.phase !== 'departing' && tr._sense !== 'overflight' && !up && !dep) now(); if (r[0] === 'departing' && tr._sense === 'arriving' && vsf < -150) { const e = this.onFinalEnd(c, 5000); if (e) return ['final', { ...as('final', 'lined up with the runway, descending')[1], rwy: e, leg: 'final' }]; }
      return tr._sense && tr._sense !== r[0] ? as(tr._sense, tr._sense === 'departing' ? 'climbing or flying away from the field' : tr._sense === 'overflight' ? 'climbing toward the field, no take-off seen here' : 'flying toward the field') : r; }
    const E = r[0] === 'base' && r[1] ? this.endAxis(r[1].rwy) : null; if (!E) { tr._awayT = null; tr._awayOn = false; return r; }
    const X = E.r, ac = (c.x - X.origin[0]) * X.right[0] + (c.z - X.origin[1]) * X.right[1], side = Math.sign(ac) * (c.vx * X.right[0] + c.vz * X.right[1]);
    tr._awayT = side > 10 || (tr._awayOn && side > -10) ? tr._awayT ?? t : null; tr._awayOn = tr._awayT != null && t - tr._awayT >= AWAY_S * 1000; if (!tr._awayOn) return r;   // (once away, a base leg again only when it flies toward the line: 'Base' showed for 0.3 s before 'Final')
    return as((tr.phase === 'base' ? now() : tr._sense) || (rr > 0 && vsf > -150 ? 'departing' : 'arriving'), 'flying away from the runway line');
  }
  // the label of an airborne fixed-wing body (labelPost's first half, to round 7)
  airLabel(tr, c, ph, pi, t, mk, hAgl, vsf, v) {
    let r = [ph, pi];
    if (tr._toT != null && t - tr._toT < TO_KEEP_S * 1000 && hAgl < 1500 && vsf > -300 && ['low_pass', 'final', 'go_around', 'arriving', 'base'].includes(ph) && !(this.onFinal(c) && vsf < -150 && t - tr._toT > 30000)) {
      r = mk('initial_climb', 'climbing out after its take-off roll'); ph = r[0]; pi = r[1]; }
    // (round 5, V4: within 30 s of the lift-off a final descending at 150-300 ft/min is a climb-out over a dip of the fixes' heights - 'Final
    // 28L' at 80-125 ft 9-11 s after a take-off roll [inf: 30 s])
    if (RWY_LABELS.includes(ph) || ((PHASES[ph] || {}).group === 'ground' && hAgl > 3)) { const pp = tr._planPh && (PHASES[tr._planPh] || {}).airborne ? tr._planPh : null;
      // (round 4, E2: above 200 ft a runway label on an airborne body is its pattern leg, else departing / arriving - 'Low pass' at 463 ft
      // on the crosswind leg of a silent touch-and-go joined to its next fix)
      // (round 4 iteration 3, F6: inside the lift-off latch, not descending, it is the climb-out)
      const toAct = tr._toT != null && t - tr._toT < TO_KEEP_S * 1000 && hAgl < 1500 && vsf > -300;
      // (round 5, V4) inside the lift-off latch the climb-out wins over the plan phase too: a fix-to-fix low-pass curve (aa:low, planPh
      // 'low_pass') between the climbing fixes after a touch-and-go labelled the body 'Low pass' for 2.4-4.5 s at 4-50 ft while it climbed
      // at 430-910 ft/min
      let p0 = toAct && (!pp || ['low_pass', 'final', 'go_around', 'arriving', 'base'].includes(pp)) ? 'initial_climb' : pp || (vsf > 150 ? 'initial_climb' : vsf < -150 || (tr.phase === 'final' && hAgl < 50 && ph !== 'takeoff_roll' && ph !== 'line_up') ? 'final' : 'low_pass');   // (round 10: a body that holds off over the runway on its final, its wheels a few feet up while the reports roll already, is still on its final: 'Low pass' stood there for 0.1 to 0.6 s in front of 'Landing roll')
      if (!pp && hAgl > 200 && v > 10) { const Lg = this.classifier.legOf(c.x, c.z, hAgl, toDeg(bearR(c.vx, c.vz)));
        p0 = Lg && !((Lg.ph === 'base' || Lg.ph === 'final') && vsf > 300) && !(Lg.ph === 'initial_climb' && vsf < -300) ? Lg.ph : (c.x * c.vx + c.z * c.vz > 0 ? 'departing' : 'arriving');
        if (Lg && p0 === Lg.ph) return [p0, { ...pi, src: 'inf', rule: 'drawn state: pattern leg of the drawn position and track', provisional: true, rwy: Lg.end, leg: Lg.ph }]; }
      r = mk(p0, 'airborne'); }
    else if (hAgl > 50 && vsf > 300 && ph === 'final') return mk('go_around', 'climbing on final');
    else if (hAgl > 50 && vsf > 300 && ph === 'base') r = mk('crosswind', 'climbing');
    else if (hAgl > 50 && vsf < -300 && ph === 'initial_climb') return mk(this.onFinal(c) ? 'final' : 'arriving', 'descending');
    else if (ph === 'base' && this.onFinal(c)) return mk('final', 'lined up with the runway');
    // (round 4 iteration 2, F6) an arrival lined up with a final, descending, below 2,000 ft, is on final at any height (case P was
    // 'Arriving' within 16 m of the 28L centreline from 3.1 km out, 1,078 -> 507 ft)
    else if (ph === 'arriving' && vsf < -150 && hAgl < 2000) { const e = this.onFinalEnd(c, 5000); if (e) return mk('final', 'lined up with the runway, descending', { rwy: e }); }
    // (round 4, E2 / E5 c) a climb-out / pattern label is the LEG the drawn body flies (its position and track against the runway in
    // use: classifier.legOf, the fixes' own rule) - 'Climbing out 28L' was kept through crosswind and downwind, up to 165 deg off the
    // runway heading and > 1 km beside its axis, and on a silent continuation re-joined over the downwind leg; off every leg a
    // climb-out is departing
    if (['initial_climb', 'upwind', 'crosswind', 'downwind'].includes(r[0]) && v > 10) {
      const trk = toDeg(bearR(c.vx, c.vz)), Lg = this.classifier.legOf(c.x, c.z, hAgl, trk);
      // (never a leg the vertical motion contradicts: 'base' climbing, a climb-out descending - label_vertical_sense)
      const vOk = Lg && !((Lg.ph === 'base' && vsf > 300) || (Lg.ph === 'initial_climb' && vsf < -300));
      if (Lg && vOk && Lg.ph !== r[0] && Lg.ph !== 'final') return [Lg.ph, { ...r[1], src: 'inf', rule: 'drawn state: pattern leg of the drawn position and track', provisional: true, rwy: Lg.end, leg: Lg.ph }];
      if (!Lg && (r[0] === 'initial_climb' || r[0] === 'upwind')) {
        const E = this.endAxis(r[1].rwy), off = E ? this.offAxis(E, c.x, c.z, trk) : null;
        if (!E || off.dpsi > 60 || off.ac > 800) return [this.classifier.flow && Math.hypot(c.x, c.z) > 2500 ? 'departing' : 'departing', { ...r[1], src: 'inf', rule: 'drawn state: off the climb-out and the pattern legs', provisional: true }];
      }
    }
    // (round 5, V5) a plan's climb-out reads its runway END: 'Climbing out 10L/28R' (the plan's runway id) until the hand-over, then
    // 'Climbing out 28R'
    if (r[1] && r[1].rwy && r[1].rwy.includes('/') && tr._planEnd && r[1].rwy.split('/').includes(tr._planEnd)) r = [r[0], { ...r[1], rwy: tr._planEnd }];
    // (and a planned climb-out with no runway in its label reads the plan's: 'Climbing out' -> 'Climbing out 28L' at case S's hand-over)
    else if (r[1] && !r[1].rwy && tr._planEnd && r[0] === 'initial_climb' && tr._tgtMode && /^x?plan:takeoff/.test(tr._tgtMode)) r = [r[0], { ...r[1], rwy: tr._planEnd }];
    return r;
  }
  // (round 8, item 1) the runway line a body flies along, by where it IS and where it MOVES: within 15 deg and 100 m of a runway's axis, from 4 km before the threshold to 1.5 km
  // past the far end; the nearest of the two parallel runways -> { end, ac m, before m (to the threshold), past (over or beyond the middle of the runway) } [inf: the limits]
  lineEnd(c) {
    const h = bearR(c.vx, c.vz); let B = null;
    for (const r of (this.site && this.site.runways) || []) for (const sg of [1, -1]) {
      const px = c.x - r.origin[0], pz = c.z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = Math.abs(px * r.right[0] + pz * r.right[1]), before = ((sg > 0 ? 0 : r.length) - al) * sg;
      if (before > 4000 || before < -r.length - 1500 || ac > 100 || Math.abs(wrapPi(h - bearR(r.dir[0] * sg, r.dir[1] * sg))) > 15 * D2R) continue;
      if (!B || ac < B.ac) B = { end: r.id.split('/')[sg > 0 ? 0 : 1], ac, before, past: before < -r.length / 2 };
    }
    return B;
  }
  // (round 8, item 1) the label of a body that a report hole leaves with an old leg, or with the wrong end of its runway. The fixes' labels stand until the next fix, 46 s on: a single read
  // 'Downwind 28R' down to 35 ft on the final, then 'Final 10L' while it flew the direction of 28R (the classifier had taken the runway end from the downwind fix before the hole); a touch-and-go
  // read 'Low pass 28L' through its crosswind leg. On a runway line the end is the one the body flies toward, and the label is one of that line (final, climbing out); off it, a label whose direction
  // the body has left (downwind flown within 60 deg of the landing direction; a final, low pass or go-around more than 45 deg off it) is the leg flown (classifier.legOf)
  lineLabel(tr, c, r, hAgl, vsf) {
    const ph = r[0]; if (!LINE_LABELS.includes(ph) && !LEG_LABELS.includes(ph) || Math.hypot(c.vx, c.vz) < 10) return r;
    const as = (p, end, why) => [p, { ...r[1], src: 'inf', rule: 'drawn state: ' + why, provisional: true, rwy: end, leg: LEG_LABELS.includes(p) || p === 'final' ? p : null }];
    const E = r[1] ? this.endAxis(r[1].rwy) : null, trk = toDeg(bearR(c.vx, c.vz)), off = E ? this.offAxis(E, c.x, c.z, trk).dpsi : null, L = this.lineEnd(c);
    if (L) {
      if (LEG_LABELS.includes(ph)) return L.past ? as(vsf < -150 ? 'final' : 'initial_climb', L.end, 'along the runway line') : as(vsf > 300 ? 'go_around' : 'final', L.end, 'lined up with the runway');
      // (or that of the parallel runway: within 40 m of one centreline and more than 100 m from the one it names - a single-engine turboprop on the line of 28L read 'Final 28R' from 500 ft down to 75 ft)
      return off != null && (off > 90 || (L.ac <= 40 && r[1].rwy !== L.end && this.offAxis(E, c.x, c.z, trk).ac > 100)) ? as(ph, L.end, off > 90 ? 'flying toward the other end of the runway' : 'on the line of the parallel runway') : r;
    }
    const short = E ? ((E.sgn > 0 ? 0 : E.r.length) - (c.x - E.r.origin[0]) * E.r.dir[0] - (c.z - E.r.origin[1]) * E.r.dir[1]) * E.sgn > 0 : false;   // before the threshold of the end it names
    if (off == null || (ph === 'downwind' ? off >= 60 : ph === 'upwind' ? !short : ph === 'base' ? off <= 150 : ['final', 'go_around', 'low_pass', 'touch_and_go', 'stop_and_go'].includes(ph) ? off <= 45 : true)) return r;
    const G = this.classifier.legOf(c.x, c.z, hAgl, trk), down = vsf < -150;
    if (G && G.ph === 'final') return vsf > 300 ? as('go_around', G.end, 'climbing toward the runway') : as('final', G.end, 'turning onto the final');
    // (an 'upwind' leg before the threshold is the end of a base leg: still converging, not lined up)
    const X = E && E.r, conv = !!X && ((c.x - X.origin[0]) * X.right[0] + (c.z - X.origin[1]) * X.right[1]) * (c.vx * X.right[0] + c.vz * X.right[1]) < 0;   // moving toward the runway's line
    if (short && ((G && G.ph === 'upwind') || (!G && conv && ph === 'downwind'))) return vsf > 300 ? as('arriving', null, 'toward the field') : as('base', G ? G.end : r[1].rwy, 'turning toward the final');
    if (G && !(G.ph === 'base' && vsf > 300) && !(G.ph === 'initial_climb' && vsf < -300)) return as(G.ph, G.end, 'pattern leg of the drawn position and track');
    // (between two legs the one shown last stays: 'Crosswind' - 'Departing' for 0.9 s - 'Base')
    if (ph !== 'downwind' && LEG_LABELS.includes(tr.phase) && tr._piLast && tr._piLast.rwy) return [tr.phase, tr._piLast];
    return as(c.x * c.vx + c.z * c.vz > 0 && !down ? 'departing' : 'arriving', null, 'off the pattern legs');
  }
  endAxis(end) { if (!end) return null; for (const r of (this.site && this.site.runways) || []) { const [e1, e2] = r.id.split('/'); if (end === e1) return { r, sgn: 1 }; if (end === e2) return { r, sgn: -1 }; } return null; }
  offAxis(E, x, z, trkDeg) { const r = E.r, px = x - r.origin[0], pz = z - r.origin[1], ac = Math.abs(px * r.right[0] + pz * r.right[1]), hR = toDeg(bearR(r.dir[0] * E.sgn, r.dir[1] * E.sgn)); return { ac, dpsi: Math.abs(((trkDeg - hR) % 360 + 540) % 360 - 180) }; }
  // a body on a final: within 15 deg and 100 m of a runway's extended centreline, 0-4 km before its threshold (or over the runway), heading to it
  onFinal(c) { return !!this.onFinalEnd(c); }
  // (round 4 iteration 2: the end whose extended centreline is NEAREST - the first match named '28R' for 6.5 s on a 28L final)
  onFinalEnd(c, maxM = 4000) {
    let best = null;
    for (const r of (this.site && this.site.runways) || []) for (const sg of [1, -1]) {
      const px = c.x - r.origin[0], pz = c.z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1], before = ((sg > 0 ? 0 : r.length) - al) * sg;
      // (round 4, E5 a: over the runway itself too - short final down to the flare; 'Base 28L' was shown over the runway at 58-7 ft)
      if (before < -r.length || before > maxM || Math.abs(ac) > 100) continue;
      if (Math.abs(wrapPi(c.psi - bearR(r.dir[0] * sg, r.dir[1] * sg))) <= 15 * D2R && (!best || Math.abs(ac) < best.ac)) best = { ac: Math.abs(ac), end: r.id.split('/')[sg > 0 ? 0 : 1] };
    }
    return best ? best.end : null;
  }

  // does an aircraft that rolls on the ground now take off before it is back at taxi speed? By the reports after the display time: true = the next change is a report in the air, false = one on the ground
  // slower than 7.7 m/s (where a landing roll ends, below) or standing, null = the reports end before either
  fliesOn(tr) { for (const f of tr.fx) { if (f.t <= this._stepT) continue; if (!f.ground) return true; if (f.stillRun || (f.gsm || 0) < 7.7) return false; } return null; }
  // the label of the fix the display is at, checked against the DRAWN body (fix round 1): a label that contradicts it (an
  // airborne leg for a body rolling on the runway, 'taxi' for a body 60 ft up, 'parked' for a body moving at 4 m/s) is
  // replaced by the phase the body shows, marked provisional and inferred - the fix label catches up when the classifier
  // decides the episode
  drawnPhase(tr, ph, pi) {
    let r = this.drawnPhase0(tr, ph, pi); const c = tr.ctl;
    // (review round 3) a landing roll does not speed up: a body shown as 'landing_roll' that rolls more than 1 m/s faster than
    // the slowest it has been in this roll is re-accelerating (a touch-and-go, or a fast taxi along the runway) - neither the
    // label of the fix before it (shown until the next fix) nor a landing plan's roll-out describes that
    let out = r ? r[0] : ph;
    // (round 7 iteration 3) nor does a roll-out become a take-off roll before the body speeds up again: a single that braked from 39 to 27 kt and turned off read 'Take-off roll' for 31 s,
    // the classifier's label of its reports. It stays 'Landing roll' until it is 1 m/s over its slowest [inf]
    // (round 10, T-186) and to the end where the reports after it slow down to taxi speed before any of them is in the air (fliesOn): it never took off. The scatter of the reports alone makes a roll-out dip and
    // recover by about 1 m/s: 0.4 on the old ground, 1.1 on the measured one, and the second read 'Take-off roll' for 26 s, down to 15 kt
    if (c && c.ground && !(tr.dims && tr.dims.cls === 'heli') && Math.abs(c.v) >= 0.3) { const v = Math.abs(c.v);
      if (tr.phase === 'landing_roll' || tr._ldV != null) tr._ldV = Math.min(tr._ldV ?? 1e9, v);
      if (out === 'takeoff_roll' && tr._ldV != null && (v < tr._ldV + 1.0 || this.fliesOn(tr) === false)) { out = 'landing_roll'; r = [out, { ...(r ? r[1] : pi), src: 'inf', rule: 'drawn state: a roll-out that has not sped up again', provisional: true }]; }
    } else tr._ldV = null;
    // (iteration 2 of review round 3, F6) the label follows the drawn motion: a fixed-wing body holding short / running up / in a
    // hangar that moves faster than 3 kt is taxiing; 'lined up' faster than 15 kt is running along the runway; 'runway taxi' off
    // the runway pavement is taxiing [inf: 3 / 15 kt]
    if (c && c.ground && !(tr.dims && tr.dims.cls === 'heli')) {
      const kt = Math.abs(c.v) / KT, rwS = this.runwayStrict(c.x, c.z, tr._planEnd ? 0 : 2), mk2 = (p2, why) => [p2, { ...(r ? r[1] : pi), src: 'inf', rule: 'drawn state: ' + why, provisional: true }];
      if (['hold_short', 'runup', 'hangared'].includes(out) && kt > 3) return mk2(rwS ? 'runway_taxi' : 'taxi', 'moving at ' + kt.toFixed(0) + ' kt');
      if (out === 'line_up' && kt > 15) return mk2(rwS ? 'runway_taxi' : 'taxi', 'moving at ' + kt.toFixed(0) + ' kt');
      if (out === 'runway_taxi' && !rwS) return mk2('taxi', 'off the runway');
    }
    // (a 'landing roll' that has turned off the runway, or rolls on at taxi speed, is taxiing)
    // (round 6, H1) a landing roll that has slowed to taxi speed stays 'Taxiing on the runway' when it runs on faster - a planned back-taxi at 15-20 kt read
    // 'Landing roll 28L' again; the latch ends in the air, at a stop, off the runway, or above 30 kt
    if (c && (!c.ground || Math.abs(c.v) < 0.3 || Math.abs(c.v) > 15.4 || !this.onRunway(c.x, c.z, 0))) tr._lrDone = false;
    // (... and once it has turned off the runway's heading below 25 kt: a jet swinging to the runway edge at 15-21 kt for its back-taxi turn read 'Landing roll')
    const offAxis = (() => { if (!c || !c.ground || Math.abs(c.v) > 12.9) return false; const U = this.runwayAt(c.x, c.z, 0); if (!U) return false; const f = hvR(c.psi); return Math.abs(f[0] * U.r.dir[0] + f[1] * U.r.dir[1]) < Math.cos(8 * D2R); })();
    if (c && c.ground && out === 'landing_roll' && (Math.abs(c.v) < 7.7 || offAxis || tr._lrDone || !this.onRunway(c.x, c.z, 0)) && !(tr.dims && tr.dims.cls === 'heli')) { tr._lr = null; if (this.onRunway(c.x, c.z, 0)) tr._lrDone = true; return [this.runwayStrict(c.x, c.z) ? 'runway_taxi' : 'taxi', { ...(r ? r[1] : pi), src: 'inf', rule: 'drawn state: the landing roll has slowed to taxi speed / left the runway', provisional: true }]; }
    if (c && c.ground && out === 'landing_roll' && !(tr.dims && tr.dims.cls === 'heli')) {
      const v = Math.abs(c.v), kt = v / KT, q = tr._lr || (tr._lr = { vmin: v }); q.vmin = Math.min(q.vmin, v);
      if (v > q.vmin + 2.0) { const rw = this.onRunway(c.x, c.z); return [rw && v > 0.75 * this.spd(tr).vr ? 'takeoff_roll' : this.runwayStrict(c.x, c.z) ? 'runway_taxi' : 'taxi', { ...(r ? r[1] : pi), src: 'inf', rule: 'drawn state: rolling faster again after the landing roll', provisional: true }]; }
    } else tr._lr = null;
    return r;
  }
  drawnPhase0(tr, ph, pi) {
    const c = tr.ctl, P = PHASES[ph] || PHASES.unknown, heli = tr.dims && tr.dims.cls === 'heli';
    const hAgl = (c.y - this.groundY(c.x, c.z)) / FT, v = Math.abs(c.v), kt = v / KT;
    const mk = (p, why) => [p, { ...pi, src: 'inf', rule: 'drawn state: ' + why, provisional: true }];

    // inside a take-off / landing plan the plan says what the body is doing; the fix labels of the two fixes around the hole
    // (hold short ... climbing out) say nothing about the 46 s between them - unless the classifier already revised them to
    // the episode (touch-and-go, stop-and-go, take-off / landing roll)
    // (round 4, E1) the roll of a reconstructed touch-and-go / stop-and-go is labelled so, whatever the fixes around the hole say (a
    // landing roll / take-off roll label of the classifier's episode was shown on it)
    if (c.ground && (tr._planPh === 'touch_and_go' || tr._planPh === 'stop_and_go') && ph !== tr._planPh) return mk(tr._planPh, 'reconstructed ' + (tr._planPh === 'touch_and_go' ? 'touch-and-go' : 'stop-and-go') + ' inside a polling hole');
    if (tr._planPh && tr._planPh !== ph && !['touch_and_go', 'stop_and_go', 'takeoff_roll', 'landing_roll', 'go_around', 'low_pass'].includes(ph)) {
      const pp = tr._planPh; const ok = c.ground ? !(PHASES[pp] || {}).airborne : (PHASES[pp] || {}).airborne; if (ok) return mk(pp, 'take-off / landing inside a polling hole');
      // (review round 3) the body is still in the air over a planned roll (touching down) or still on the ground under a
      // planned climb (lifting off): final / take-off roll, not the label of the fix before the hole
      if (!c.ground && (pp === 'landing_roll' || pp === 'taxi')) return mk('final', 'touching down (reconstructed)');
      if (c.ground && pp === 'initial_climb') return mk('takeoff_roll', 'lifting off (reconstructed)');
    }
    if (heli) {
      // (round 7 iteration 2, Q9: higher than 50 ft or faster than 25 kt it is in flight, whatever the report before said: 'Hover-taxi' at 555 ft and 59 kt) [inf: 50 ft, 25 kt]
      if (['heli_ground', 'heli_hover', 'heli_hover_taxi'].includes(ph) && !c.ground && (hAgl > 50 || kt > 25)) return mk(tr.scope === 'overflight' ? 'overflight' : 'heli_air', 'at ' + Math.round(hAgl) + ' ft, ' + kt.toFixed(0) + ' kt');
      if (ph === 'heli_ground' && !c.ground && hAgl > 10) return mk(kt > 5 ? 'heli_hover_taxi' : 'heli_hover', 'off the ground');
      if ((ph === 'heli_hover' || ph === 'heli_hover_taxi' || ph === 'heli_air') && c.ground && v < 0.5) return mk('heli_ground', 'on the ground');
      return null;
    }
    // (review round 3, m5) a body labelled taxiing / holding / running up at more than 35 kt is rolling for take-off or landing
    if (c.ground && kt > 35 && ['taxi', 'hold_short', 'runup', 'line_up', 'parked', 'runway_taxi'].includes(ph)) {
      const rw = this.onRunway(c.x, c.z), prev = tr._vPrev ?? v; tr._vPrev = v;
      return mk(rw ? (v >= prev - 0.02 ? (v > 0.75 * this.spd(tr).vr ? 'takeoff_roll' : this.runwayStrict(c.x, c.z) ? 'runway_taxi' : 'taxi') : 'landing_roll') : 'taxi', 'rolling at ' + kt.toFixed(0) + ' kt');
    }
    if (c.ground) {
      if (P.airborne && kt > 5) {
        const rw = this.onRunway(c.x, c.z);
        if (!rw) return mk('taxi', 'on the ground, off the runway');
        const prev = tr._vPrev ?? v; tr._vPrev = v;
        return mk(ph === 'initial_climb' || ph === 'upwind' || ph === 'departing' ? 'takeoff_roll' : v >= prev - 0.02 && kt > 30 && !['final', 'base', 'arriving', 'downwind', 'go_around', 'low_pass'].includes(ph) ? 'takeoff_roll' : 'landing_roll', 'rolling on the runway');
      }
      // (fix round 2: > 0.5 m/s, ~1 kt - a body leaving its spot at 2-3 kt along a route stayed 'parked' 90 m from the spot)
      if (ph === 'parked' && v > 0.5) return mk('taxi', 'moving');
      return null;
    }
    if (P.group === 'ground' || P.group === 'runway') {
      if (hAgl > 50) return mk(c.vy > 0.5 ? 'initial_climb' : c.vy < -0.5 ? 'final' : 'low_pass', 'airborne');
    }
    return null;
  }
  // ---------------------------------------------------------------- persistence (live mode, this browser only)
  // What is stored (localStorage STORE_KEY, record format v 2, never sent anywhere): per parked aircraft its track key (the
  // ICAO address for an unmasked aircraft), ICAO type, emitter category, park pose (spot id / zone / pose only) and its newest
  // fix / receive times, for up to PARK_KEEP_MS after the newest receive. No registration, callsign, operator or N-number.
  // D1-masked tracks are NOT stored: their keys are salted per relay process (hwd_live_server.py D1), so a remembered key
  // never matches the same aircraft after a relay restart and would leave a ghost beside it (fix round 1).
  // D1 (fix round 3, m6: a key used to be stored whatever happened after, and restored WITH an N-number derived from it):
  //  - save: a key is written only while its aircraft is unflagged as far as this page knows - its identity came unmasked
  //    from the relay (no mask / maskWhy, no late-flag forget, not withheld after a forget horizon) - and the key is a plain
  //    address (6 hex, or '~' + 6 hex). A restored record the relay has not re-published yet is carried forward as it was;
  //  - load: only v 2 records (v 1 was written before these rules: purged), received within PARK_KEEP_MS, plain keys. The
  //    restored aircraft shows its TYPE ONLY, with no N-number derived from the stored key, until the relay re-publishes
  //    that key unmasked (setInfo then builds the identity from the relay's own record; a flagged aircraft is published only
  //    under its masked key, so it never re-validates a stored one). Storage is rewritten at once (purges everything else);
  //  - forgetHorizon (relay 'forget_horizon', js/live/feed.js): every record is purged; only re-validated aircraft return.
  saveParkedSoon() { if (!this.persist) return; clearTimeout(this._saveT); this._saveT = setTimeout(() => this.saveParked(), 2000); }
  saveParked() {
    if (!this.persist || typeof localStorage === 'undefined') return;
    try {
      const out = [];
      for (const tr of this.tracks.values()) {
        if (!(tr.park && tr.park.pose && (tr.stale || tr.phase === 'parked')) || !PERSIST_KEY.test(String(tr.key)) || tr.d1Late) continue;
        const I = tr.info || {}, D = tr.ident || {};
        if (I.masked || I.maskWhy || D.masked || (D.withheld && D.withheld !== 'restored')) continue;
        const P = tr.park, pose = P.pose;
        out.push({ k: tr.key, t: I.icao || null, c: I.category || null, f: tr.lastFixT, r: tr.lastRecv,
          p: { spotId: P.spotId ?? null, kind: P.kind ?? null, zone: P.zone ?? null, src: P.src ?? null, inside: !!P.inside, hangar: P.hangar ?? null,
               pose: { x: pose.x, z: pose.z, hdg: pose.hdg ?? null }, headed: !!P.headed, hdgSrc: P.hdgSrc ?? null, t0: P.t0 ?? null } });
      }
      localStorage.setItem(STORE_KEY, JSON.stringify({ v: 2, saved: Date.now(), parked: out }));
    } catch (e) { }
  }
  loadParked() {
    if (typeof localStorage === 'undefined') return;
    let raw = null, j = null;
    try { raw = localStorage.getItem(STORE_KEY); j = JSON.parse(raw || 'null'); } catch (e) { j = null; }
    const now = Date.now(); let kept = 0, dropped = 0;
    try {
      if (j && j.v === 2) for (const q of Array.isArray(j.parked) ? j.parked : []) {
        const P = q && q.p, pose = P && P.pose;
        if (!q || typeof q.k !== 'string' || !PERSIST_KEY.test(q.k) || !(now - q.r <= PARK_KEEP_MS) || this.tracks.has(q.k) || !pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.z)) { dropped++; continue; }
        const icao = typeof q.t === 'string' && /^[A-Z0-9]{2,4}$/.test(q.t) ? q.t : null, cat = typeof q.c === 'string' && /^[A-D][0-7]$/.test(q.c) ? q.c : null;
        const tr = new Track(q.k); tr.info = { icao, category: cat, masked: false }; tr.ident = withheldIdent(tr.info, 'restored'); tr.dims = modelDims(icao, cat);
        tr.stale = true; tr.park = P; tr.hidden = !!P.inside; tr.lastFixT = q.f; tr.lastRecv = q.r; tr.firstSeen = q.r; tr.restPose = pose; tr.stalePose = pose; tr.restored = true; this.restoredN = (this.restoredN || 0) + 1;
        tr.fx.push({ t: q.f, x: pose.x, z: pose.z, px: pose.x, pz: pose.z, y: this.groundY(pose.x, pose.z), ground: true, g: true, gs: 0, gsm: 0, vx: 0, vz: 0, dir: 0, hd: (pose.hdg || 0) * D2R, hdReal: false, ph: 'parked', pi: { src: 'obs', rule: 'remembered (this browser)' } });
        tr.scope = 'hwd'; this.tracks.set(q.k, tr); kept++;
        if (this.parking && P.spotId) { const s = this.parking.byId.get(P.spotId); if (s) this.parking.occupy(q.k, s); }
      } else if (j && Array.isArray(j.parked)) dropped += j.parked.length;
    } catch (e) { }
    this.counters.persistRestored = kept; this.counters.persistDropped = dropped;
    if (raw != null && this.persist) this.saveParked();   // rewrite now: only the records restored above stay stored
  }
  // the relay's 'forget_horizon' (fix round 3, m6; js/live/feed.js StreamFeed onHorizon): late-flag forgets this page should
  // have had may be lost (it was away longer than the relay keeps them, or the relay restarted). No identity is trusted that
  // the relay does not publish in its current snapshot (`present`): every other track keeps its body but shows its type only
  // (not claimed LADD / PIA) until the relay re-publishes its key unmasked, and the persisted records are purged - only
  // re-validated parked aircraft are written back. -> the number of tracks whose identity was withheld.
  forgetHorizon({ present = [] } = {}) {
    const P = new Set(present); let n = 0;
    for (const tr of this.tracks.values()) {
      if (P.has(tr.key) || (tr.ident && tr.ident.masked)) continue;
      const I = tr.info || (tr.info = {});
      Object.assign(I, { flight: null, reg: null, ownOp: null, squawk: null, mx: I.mx ? { r: null, t: I.mx.t || null, d: I.mx.d || null, op: null } : null });
      tr.ident = withheldIdent(I, 'horizon'); n++;
    }
    this.counters.d1Horizon = (this.counters.d1Horizon || 0) + 1; this.counters.d1HorizonTracks = (this.counters.d1HorizonTracks || 0) + n;
    if (this.persist && typeof localStorage !== 'undefined') { try { localStorage.removeItem(STORE_KEY); } catch (e) { } this.saveParked(); }
    return n;
  }
}

// (fix round 3, m6) persisted keys: a plain ICAO address or a '~' (non-ICAO) address - never a D1-masked 'x' key or a split
// '~…@fi' key
const PERSIST_KEY = /^~?[0-9a-f]{6}$/;
// (round 8, item 1) labels of the runway line, and of the other pattern legs, of an airborne body
const LINE_LABELS = ['final', 'initial_climb', 'upwind', 'touch_and_go', 'stop_and_go', 'go_around', 'low_pass'], LEG_LABELS = ['downwind', 'crosswind', 'base'];
const RWY_LABELS = ['line_up', 'runway_taxi', 'takeoff_roll', 'landing_roll', 'touch_and_go', 'stop_and_go'], ROLL_LABELS = ['takeoff_roll', 'landing_roll', 'touch_and_go'];
// (round 4 iteration 2, F7) label holds [inf]: s 'Lined up' is kept at a roll start; s a step back in the pattern-leg order must hold
const LABEL_HOLD_S = 1.5, LEG_BACK_S = 5, TURN_HOLD_S = 2;
const CALM_HOLD_S = 1.0, CALM_LABELS = ['parked', 'taxi', 'hold_short', 'runup'];
const TO_KEEP_S = 90;   // (F8) s after a lift-off from a roll during which the climb-out label and the take-off flaps are kept [inf]
// a type-only identity that is NOT a D1 mask: the aircraft is not known to be flagged, but its identity has not been
// re-validated by the relay (restored from this browser's storage, or held over a forget horizon). The key is not passed
// (''), so no N-number is derived from it; setInfo replaces this identity when the relay re-publishes the key.
function withheldIdent(info, why) {
  const mx = info.mx ? { r: null, t: info.mx.t || null, d: info.mx.d || null, op: null } : null;
  return Object.assign(identity({ icao: info.icao || null, desc: info.desc || null, category: info.category || null, mx }, '', null), { withheld: why });
}

// ---------------------------------------------------------------- labels for the UI (P4)
// The engine calls every stop at a recorded hold point 'Holding short' (classifier.js label: by the place alone). An aircraft that stands there with its tail to that runway has just crossed or left it and holds short of
// nothing: it is shown as 'Stopped', without the runway. Only what is shown changes, not the phase
const TAIL_TO_RWY = -0.2;   // cosine between the nose and the way to the runway's centre line [inf]
const leftRunway = (tr) => {
  const P = tr.phaseInfo || {}, D = tr.disp, r = tr.phase === 'hold_short' && P.rwy ? String(P.rwy).split('/')[0] : null; if (!r || !RWY_ENDS[r] || !D || D.hdg == null) return false;
  const E = RWY_ENDS[r], [ex, , ez] = wgs84ToWorld(E.lat, E.lon), b = E.brg * D2R, d = (D.x - ex) * Math.cos(b) + (D.z - ez) * Math.sin(b), h = D.hdg * D2R;   // (d: to the right of the line, seen along E.brg)
  return -Math.sign(d) * (Math.sin(h) * Math.cos(b) - Math.cos(h) * Math.sin(b)) < TAIL_TO_RWY;
};
export const shownRunway = (tr) => (tr.phaseInfo && !leftRunway(tr) ? tr.phaseInfo.rwy || null : null);
export function phaseLabel(tr, now = Date.now()) {
  const P = tr.phaseInfo || {}; let s = P.label || 'Unknown'; if (s === PHASES.hold_short.label && leftRunway(tr)) s = 'Stopped';
  if (P.rwy && /^(final|base|downwind|crosswind|upwind|initial_climb|takeoff_roll|landing_roll|touch_and_go|stop_and_go|go_around|low_pass|line_up|runway_taxi)$/.test(tr.phase)) s += ' ' + P.rwy;
  if ((tr.phase === 'parked' || tr.phase === 'hangared') && tr.park && tr.park.zone) s += ' · ' + tr.park.zone;
  if (P.provisional) s += ' (provisional)';
  if (P.tower === 'closed' && tr.scope === 'hwd' && PHASES[tr.phase] && PHASES[tr.phase].group !== 'ground') s += ' · tower closed (CTAF)';
  return s;
}
export function category(tr) {
  if (tr.vehicle) return 'vehicle';
  if (tr.dims && tr.dims.cls === 'heli') return tr.scope === 'overflight' ? 'overflight' : 'heli';
  if (tr.scope === 'overflight') return 'overflight';
  if (tr.scope === 'hwd') return tr.disp && tr.disp.ground ? 'hwd_ground' : 'hwd_air';
  return 'unknown';
}
// (round 6 iteration 2, K6) a track the flight list, the search and the phase counts include: drawn now (aircraft.js: alpha > 0.02, not hidden) or
// within the last 2 s (a re-placement fade), in a hangar (not drawn, its doors are not modelled) or silent and parked. A track whose first report the
// display has not reached yet is not listed: with the 120-s lookahead of a recorded pack it stood in the list for up to 4 min with a frozen
// height and speed, and selecting it showed an empty sky [inf: 2 s]
export function listed(tr) {
  const D = tr.disp; if (tr.stale && tr.park) return true;
  if (!D || !D.valid || !tr.inView) return false;
  return (!tr.hidden && D.alpha > 0.02) || !!tr.inHangarRest || !!(tr.hidden && tr.park) || (tr._visT != null && tr._viewT - tr._visT < 2000);
}
export { PHASES };
