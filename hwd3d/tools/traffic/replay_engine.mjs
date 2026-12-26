// Offline harness of the HWD traffic engine (hwd3d Phase 2, P3). Runs js/live/{traffic,classifier,parking,ground}.js
// headless in Node over a P1 replay pack (out/replay/pack_<name>.json.gz, hwd-pack/1) exactly as the in-page replay shim
// feeds the app (the first lookahead_s of the window at once, then each payload at its time, display lookahead_s behind),
// and reports:
//   - event counts vs the offline classifier (out/traffic/ref_<name>.json from tools/traffic/ref_window.py, which filters
//     the Phase 1 per-event rows to the window) and the sequence sanity pairs (TT / LL, hwd_events.json quality);
//   - ground-on-pavement violations (every wheel of every drawn ground aircraft tested against site.paved; airframe in a
//     building), overlaps of drawn ground aircraft (planforms, margin 0), jumps;
//   - motion plausibility: longitudinal / lateral acceleration, turn rate, vertical speed of the DRAWN bodies (p50 / p99 /
//     max, exceedance frames) on the ground and in the air;
//   - parking: parked tracks matched to spots by kind, unspotted parked, hangared; route use across ground holes;
//   - D6: tracks by scope, overflight types / categories, airliner categories never 'hwd', no runway event for overflights;
//   - D1: masked tracks show type only; no identity string of a LADD/PIA aircraft (out/traffic/leak_<name>.json, local
//     only) anywhere in the engine output; no key used as a label; a synthetic unmasked LADD record is masked.
// usage: node tools/traffic/replay_engine.mjs <name> [--hz 10] [--pack PATH] [--minutes M] [--json out/traffic/run_<name>.json]
//        [--open app|tstart] [--lookahead S] [--strict] [--log]
//   --open app (default, round 3 iteration 3, F2): the opening burst is ingested as js/live/app.js ingests it - every history
//          payload (older than 3 s at the start) at its OWN send time, the freshest at the start time - so a track first heard
//          in the burst keeps its older fixes (traffic.js drops a new track's fix older than 45 s at its receive time). The
//          harness of round 3 ingested the whole first batch at the start time (--open tstart): every gate was blind to what
//          the app reconstructs from the burst's older fixes
//   --lookahead S: display S s behind the stream head instead of the pack's lookahead_s (what a pack built with
//          build_replay.py --lookahead S would do; the same payloads)
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { buildSite } from '../../js/world/site.js';
import { HWD_AIRPORT } from '../../data/hwd_airport.js';
import { TAXIGRAPH } from '../../data/hwd_taxigraph.js';
import { parsePayload, normalizeAircraft } from '../../js/live/feed.js';
import * as TRAFFIC from '../../js/live/traffic.js';
const { Traffic, phaseLabel, category } = TRAFFIC;
// (round 5 iteration 2: rollLimOf - an engine without it, the 'before' of section 14, is gated on its class limit)
const rollLimOf = TRAFFIC.rollLimOf || ((T) => ({ single_hw: 2.5, single_lw: 2.5, twin: 3.0, turboprop: 3.5, jet: 4.5 })[T && T.cls] || 2.5);
import { ParkingModel } from '../../js/live/parking.js';
import { GroundPhysics, samples, bodyOf, overlaps, pavedWith } from '../../js/live/ground.js';
import { PHASES } from '../../js/live/classifier.js';
import { identity } from '../../js/live/lookup.js';
import { flapRuleOf } from '../../js/live/aircraft.js';
// (round 8: the registry of the detailed models - which types have one, and the tail point where a model gives it)
const REG = await import('../../js/aircraft/models.js').catch(() => null);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2); const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const name = args.find(a => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--')) || 'weekend';
const HZ = +opt('hz', 10), DT = 1 / HZ;
const packPath = opt('pack', path.join(ROOT, 'out', 'replay', `pack_${name}.json.gz`));
const pack = JSON.parse(zlib.gunzipSync(fs.readFileSync(packPath)).toString());
const L = +opt('lookahead', pack.lookahead_s || 60), OPEN = opt('open', 'app');
const refPath = path.join(ROOT, 'out', 'traffic', `ref_${name}.json`), leakPath = path.join(ROOT, 'out', 'traffic', `leak_${name}.json`);
const REF = fs.existsSync(refPath) ? JSON.parse(fs.readFileSync(refPath)) : null;
const LEAK = fs.existsSync(leakPath) ? JSON.parse(fs.readFileSync(leakPath)).ids : [];
const t0w = Date.now();

const site = buildSite(HWD_AIRPORT);
const parking = new ParkingModel({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site });
const traffic = new Traffic({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site, parking, persist: false });
traffic.setLookahead(L);
const physics = new GroundPhysics({ site, net: traffic.net, parking });

// ---- payload expansion (replay_shim.js expand: v2 field deltas; absent = gone, state kept)
const st = {};
function expand(p) { const ac = p.d.map(r => { const a = st[r[0]] || (st[r[0]] = { hex: r[0] }); for (const k in r[1]) a[k] = r[1][k]; if (r[2]) for (const k of r[2]) delete a[k]; return { ...a }; }); return { now: p.now, dataNow: p.dataNow, seq: p.seq, _source: p._source, ac }; }

// ---- metrics
const DUMP = args.includes('--dump') ? new Map() : null;
// (round 7 iteration 2: and the asphalt gaps the scene paints since then, js/live/paving.js - an older engine tree without the file is judged by the scene it drew)
const GAPS = await import('../../js/live/paving.js').catch(() => null), PAV0 = pavedWith(site), PAV = (x, z) => PAV0(x, z) || !!(GAPS && GAPS.gapAt(x, z));
const M = { bldCells: new Map(), inBldDoor: 0, frames: 0, visFrames: 0, groundFrames: 0, heliGroundFrames: 0, heliUnpaved: 0, offSite: 0, airFrames: 0, offPave: 0, offPaveMoving: 0, offPaveRoute: 0, inBld: 0, ovl: { parked: 0, mixed: 0, moving: 0 }, jumps: 0,
  offPaveCells: new Map(), ovlPairs: new Set(), offPaveTracks: new Set(), provisionalFrames: 0, phaseFrames: {}, scopeFrames: {}, updMs: [] };
const DIST = { g_along: [], g_lat: [], g_w: [], a_lat: [], a_w: [], a_vs: [], a_along: [], g_plat: [], a_plat: [], g_crab: [] };
const EXC = { g_along3: 0, g_lat3: 0, g_w30: 0, a_lat6: 0, a_w25: 0, a_vs_lim: 0, roll_along6: 0, g_plat3: 0, a_plat6: 0, g_crab10: 0 };
const prev = new Map();
// ---- plausibility checks added in fix round 1 (docs/phase2_run.md section 6): each one would have caught a review finding
//   teleports      (fix round 2: ANY absence, whatever its length) a drawn aircraft (as AircraftViews draws it: valid, in the
//                  D6 window, not hidden, alpha > 0.02) that disappears - fade cut, fade-out and removal, hideSeg, air hide,
//                  hangar - and reappears > 1.5 x speed x absence + 10 m (and > 10 m) from where it vanished. Absences that
//                  were only outside the D6 window / simulation range are window re-entries, not teleports. Each teleport
//                  is split by the signal: 'engine' (the fixes around the absence are no further apart than a polling hole
//                  plus latency, SIGNAL_LOSS_S) or 'signal' (the aircraft was not heard for longer: it moved unseen).
//                  Fix round 1 counted only absences < 5 s - finding 1 of round 2
//   ghost_parked   drawn 'parked' > 50 m from its newest fix at the display time (a stale park pose) - finding 2
//   slow_liftoff   a fixed-wing drawn leaving the ground below 0.65 x its ACD approach speed - finding 3
//   hard_stops     on the ground from > 40 kt to < 8 kt within 3 s - finding 3
//   grass_route    a drawn route / plan sample of a fixed-wing with a wheel off pavement - finding 4 (subset of off_pavement)
//   hops           a fixed-wing airborne episode < 150 s that starts and ends on the ground within 200 m - finding 5
//   air_hover      a fixed-wing drawn airborne below 0.5 x its approach speed - finding 6
//   heli_in_bldg   a helicopter drawn with any part inside a building footprint - finding 7
//   label_*        phase label contradicting the drawn state (airborne label rolling > 5 kt; ground label > 50 ft up;
//                  'parked' moving > 2 m/s; 'Helicopter on the ground' > 10 ft up) - finding 9
const SIGNAL_LOSS_S = 90;   // s: longer than any recorder hole (<= 52.4 s) + report latency (seen_pos) [inf]
const PL = { teleports: 0, teleports_hwd: 0, teleports_engine: 0, teleports_signal: 0, window_reentries: 0, teleLog: [], misaligned: 0, alignLog: [], ghost_parked_frames: 0, ghostLog: [], slow_liftoff: 0, liftLog: [], hard_stops: 0, hops: 0, hopLog: [], grass_route_frames: 0, air_hover_frames: 0, heli_in_bldg_frames: 0,
  label_air_on_ground: 0, label_ground_in_air: 0, label_parked_moving: 0, label_heli_ground_up: 0,
  // review round 3 (recheck of fix round 2): M1 silent aircraft on runways / overlapped by other traffic; M2 fast ground motion
  // off the runways and landing rolls that speed up; M3 lift-offs / touchdowns off the runway and ground -> air re-appearances
  // (a hidden take-off faded in); m4 every ground planform overlap and fixed-wing building intrusion; m5 taxi labels at speed
  stale_on_runway_frames: 0, stale_overlap_frames: 0, fast_off_runway_frames: 0, landing_roll_speed_rise: 0, liftoff_off_runway: 0, touchdown_off_runway: 0,
  ground_air_reappear: 0, taxi_label_fast_frames: 0, newLog: [],
  // review round 3, iteration 2 (recheck of fix round 3): F1 the drawn body far from its own reports / faster than them /
  // climbing faster than the type and the data; F2 low flight off the runways; F3 air pairs too close; F6 more label
  // contradictions; M3 hidden take-offs (the owner's fallback) declared by the engine and checked separately
  off_reports_samples: 0, air_overspeed_samples: 0, air_climb_samples: 0, low_air_off_runway_frames: 0, air_pair_close_frames: 0, air_pair_close_reported: 0,
  label_hold_moving: 0, label_lineup_fast: 0, label_runway_taxi_off: 0, label_no_signal_moving: 0, label_runway_in_air: 0,
  m3_hidden_takeoffs: 0, m3Log: [], xLog: [],
  // review round 3, iteration 3: F1 floating over the runway / reconstruction targets and drawn speeds below the stall speed;
  // F3 / F4 labels against the drawn vertical sense, a base leg flown on final, 'Taxiing' while stopped, roll-label flicker, a
  // touch-and-go drawn without ground contact; F6 M3 hidden take-offs although a runway is consistent
  air_float_runway_frames: 0, air_float_runway_reported: 0, recon_substall_samples: 0, air_substall_samples: 0, air_substall_reported: 0,
  label_vertical_sense: 0, label_vertical_info: 0, label_base_aligned: 0, label_taxi_stopped: 0, label_taxi_stopped_tracks: 0, label_roll_flicker: 0, tg_no_contact: 0, tg_checked: 0,
  m3_hidden_runway_consistent: 0,
  // round 4 (E1-E8, docs/phase2_run.md section 10): see r4Frame / r4End
  teleports_attitude: 0, air_accel_samples: 0, air_accel_reported: 0, ground_fast_roll_frames: 0, ground_fast_roll_reported: 0, tg_label_frames: 0,
  fast_ground_fixes: 0, liftoff_plateau_frames: 0, liftoff_plateau_reported: 0, label_takeoff_slow: 0, label_climbout_leg: 0, label_runway_end: 0,
  label_lineup_rolling: 0, rest_pose_change_frames: 0, label_lineup_misaligned: 0, label_hold_on_runway: 0, liftoff_pitch_low: 0, liftoffs_checked: 0,
  touchdown_pitch_bad: 0, touchdowns_checked: 0, pitch_rate_frames: 0, pitch_phase_samples: 0, roll_turn_samples: 0, ground_stall_frames: 0,
  roll_start_yaw_frames: 0, taxi_hole_stop_frames: 0, label_overflight_hwd: 0, label_taxi_still: 0, snapshot_drift: 0, r4Log: [],
  // round 4 iteration 2: see r4i2Frame
  low_bank_frames: 0, pivot_in_place: 0, ground_slow_fast_roll: 0, label_flicker: 0, label_final_arriving: 0,
  // round 4 iteration 3: see r4i3All / r4i3Frame
  roll_yaw_rate_frames: 0, roll_speed_mismatch_frames: 0, hard_stops_fade: 0, hidden_rolling: 0, liftoff_pitch_dip: 0, label_landing_roll_rotating: 0,
  off_pavement_moving_frames: 0, low_bank_landing_frames: 0, r4i3Log: [],
  // round 5 (docs/phase2_run.md section 13): see r5Frame
  postland_toflaps_frames: 0, postland_toflaps_view_frames: 0, low_roll_rate_frames: 0, low_roll_rate_turn_frames: 0, taxi_speed_mismatch_frames: 0, label_lowpass_after_liftoff: 0,
  forced_low_bank_frames: 0, forced_speed_drop_frames: 0, handover_rate_frames: 0, handover_rate_raw_frames: 0, r5Log: [],
  // round 5 iteration 2: see r5i2Frame
  bank_rock_episodes: 0, forced_roll_acc_frames: 0, ground_decel_frames: 0, ground_decel_plan_frames: 0, r5i2Log: [],
  // round 5 iteration 3: see r5i3Frame
  label_roll_backward: 0, route_runway_stop_frames: 0, r5i3Log: [],
  // round 6: see r6Frame
  ground_pos_step_frames: 0, heli_ground_decel_frames: 0, bank_reversal_episodes: 0, landing_roll_rise_any: 0, landing_roll_rise_reported: 0, r6Log: [],
  // round 6 iteration 2: see r6i2Frame
  vs_reversal_episodes: 0, touchdown_sink_episodes: 0, r6i2_touchdowns: 0, handover_vs_episodes: 0, r6i2_handovers: 0, liftoff_bank_episodes: 0, r6i2_liftoffs: 0, r6i2Log: [],
  // round 7: see r7Frame (vs_reversal_far_episodes: r6i2Frame)
  ground_wag_episodes: 0, ground_wag_inferred: 0, ground_wag_reported: 0, pirouette_episodes: 0, vs_reversal_far_episodes: 0,
  // round 7 iteration 2: see r7i2Frame
  spot_turn_episodes: 0, spot_turn_slow: 0, standing_turn_episodes: 0, heli_hover_label_frames: 0,
  // round 7 iteration 3: see r7i3Frame
  doubleback_episodes: 0, doubleback_reported: 0, stop_surge_episodes: 0, r7Log: [],
  // round 8: see r8Frame
  label_wrong_end_episodes: 0, label_downwind_final_episodes: 0, label_leg_direction_episodes: 0, label_parallel_episodes: 0, side_slip_episodes: 0, tail_low_frames: 0, model_frame_missing: 0, r8Log: [],
  // round 9: see r9All / r9Frame
  parked_driven_through: 0, parked_driven_through_reported: 0, line_swing_frames: 0, line_low_bank_max: 0, line_low_pairs: 0, line_landing_bank_max: 0, line_landings: 0, label_arriving_climb_frames: 0, label_arriving_away_frames: 0, label_departing_in_frames: 0, label_departing_in_takeoff: 0, label_base_away_frames: 0, label_flight_on_ground_frames: 0, heli_overrun_episodes: 0, r9Log: [],
  // round 10: see r10Frame
  label_takeoff_rollout_frames: 0, rollouts_checked: 0, pushed_back_faults: 0, pushed_back: 0, silent_on_lane: 0, silent_on_lane_s: 0, r10Log: [] };
// runway rectangle test (site.runways axes; m = extra half-width) - the pavement a take-off / landing roll uses
const onRwy = (x, z, m = 3) => (site.runways || []).some(r => { const px = x - r.origin[0], pz = z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1]; return al >= 0 && al <= r.length && Math.abs(ac) <= r.halfWidth + m; });
const newLog = (...a) => { if (PL.newLog.length < 400) PL.newLog.push(a); };
const LR = new Map();
const PRES = new Map(), SER = new Map();
// presence of every key as AircraftViews draws it; why it is absent (per frame)
function absentWhy(tr) {
  const D = tr.disp; if (!D.valid) return tr._far ? 'far' : 'invalid';
  if (!tr.inView) return 'window'; if (tr.hidden) return 'hidden'; if (tr.fadeOut) return 'fadeOut'; if (tr.cutting) return 'cut';
  if (tr.inHangarRest) return 'inHangar'; if (tr.airHidden) return 'airHidden'; if (tr._hideSeg) return 'hideSeg'; return 'other';
}
// the longest gap between consecutive fixes of the track inside [t0 - 60 s, t1] (display times, ms)
function fixGap(tr, t0, t1) { const F = tr.fx; let g = 0; for (let k = 1; k < F.length; k++) { if (F[k].t < t0 - 60000 || F[k - 1].t > t1) continue; g = Math.max(g, F[k].t - F[k - 1].t); } return g / 1000; }
// one re-appearance after an absence (also run on the planted cases at the end):
//  last = the drawn state before the absence {t, x, y, z, gs, ground, cls}, D = the drawn state now, td = display time (ms),
//  why = Set of absence reasons, m3 = the engine's declared hidden take-offs of this track (tr.m3Log: [{t1, x, y, z}])
//  -> { gAir, d, g, allow, jump, m3 }
// (review round 3, M3: a ground -> air re-appearance - a take-off hidden in the absence - is allowed only what the speed
// BEFORE the vanish covers; max(gs) let a hidden take-off fade in 1 km away at climb-out speed unflagged. Iteration 2 (F4):
// the state before the vanish now carries its ground flag - the test read a field that was never stored and could not fire)
// An M3 hidden take-off is the owner's fallback for a take-off no runway plan can time (traffic.js transitionFor): hidden
// from its last ground position until its first airborne fix, it appears THERE at its reported height. It is counted as
// m3_hidden_takeoffs (listed), not as a teleport, only when the body appears within 60 m (+ what it flew since) of that fix
// within 8 s of its time; any other ground -> air re-appearance is a failure.
// (round 4, E2) an AIR -> AIR re-appearance is also a teleport when the body comes back at another height or heading than the one it
// left with: more than 100 ft (+ 1 m/s x the absence) off the height its vertical speed carried it to, or more than 45 deg (+ a
// standard-rate 3 deg/s x the absence) off its heading - a silent climb-out continuation vanished over its crosswind leg and
// popped in elsewhere at another height, heading and speed, 82 m away (within the distance rule) [inf: 100 ft, 45 deg, the rates]
function reappear(last, D, td, why, m3) {
  const g = (td - last.t) / 1000, d = Math.hypot(D.x - last.x, D.z - last.z, D.y - last.y);
  const gAir = !!last.ground && !D.ground && last.cls !== 'heli', allow = 1.5 * (gAir ? last.gs : Math.max(D.gs, last.gs)) * g + 10;
  const M = gAir && why.has('hideSeg') && (m3 || []).find(m => td >= m.t1 - 2000 && td <= m.t1 + 8000 && Math.hypot(D.x - m.x, D.z - m.z, D.y - m.y) < 60 + D.gs * Math.max(0, (td - m.t1) / 1000));
  let dh = 0, dpsi = 0, att = false;
  if (!last.ground && !D.ground && last.cls !== 'heli' && last.hdg != null) {
    dh = Math.abs(D.y - (last.y + (last.vs || 0) * g)) / 0.3048; dpsi = Math.abs(((D.hdg - last.hdg) % 360 + 540) % 360 - 180);
    // (round 4 iteration 2, F12: not for a track that was removed or out of the simulation range - an overflight re-entering after 526-1,000 s
    // is a new appearance, not a continuation)
    att = (dh > 100 + 3.28 * g || dpsi > 45 + 3 * g) && !why.has('removed') && !why.has('far');
  }
  return { gAir, d, g, allow, jump: (d > allow && d > 10) || att, att, dh, dpsi, m3: !!M };
}
function presence(now) {
  const td = traffic.displayTime(now);
  for (const [k, V] of PRES) if (!traffic.tracks.has(k) && V.last) { if (!V.absent) V.absent = { t: td, why: new Set() }; V.absent.why.add('removed'); }
  for (const tr of traffic.tracks.values()) {
    // (iteration 3, F1: a re-placement fade - tr.cutting - is an absence too: the body fades to ~0.25 and is drawn again
    // elsewhere; with alpha > 0.02 alone a long re-placement within 0.4 s was never tested by the teleport rule)
    const D = tr.disp, present = !!(D.valid && tr.inView && !tr.hidden && D.alpha > 0.02 && tr.dims && !tr.cutting);
    let V = PRES.get(tr.key); if (!V) PRES.set(tr.key, V = { last: null, absent: null });
    if (present) {
      if (V.absent && V.last) {
        const Rr = reappear(V.last, D, td, V.absent.why, tr.m3Log), g = Rr.g, d = Rr.d, gAir = Rr.gAir;
        if (Rr.m3) { PL.m3_hidden_takeoffs++; if (PL.m3Log.length < 40) PL.m3Log.push([Math.round(td / 1000 - pack.from), tr.info.icao || '?', +d.toFixed(0), +g.toFixed(1), +((D.y - site.groundY(D.x, D.z)) / 0.3048).toFixed(0), (tr.m3Log[tr.m3Log.length - 1] || {}).why || '']); }
        else if (gAir && tr.dims && !tr.vehicle && Math.hypot(D.x, D.z) < 3000) { PL.ground_air_reappear++; newLog('ground_air_reappear', Math.round(td / 1000 - pack.from), tr.info.icao || '?', +d.toFixed(0), +g.toFixed(1), +((D.y - site.groundY(D.x, D.z)) / 0.3048).toFixed(0), site.surface(D.x, D.z)); }
        if (Rr.jump && !Rr.m3) {
          const why = [...V.absent.why], onlyWin = why.every(w => w === 'window' || w === 'far');
          if (onlyWin) PL.window_reentries++;
          else {
            // (a track removed and created again holds only its new fixes: the silence between the old track's newest fix and
            // the new one's first counts too)
            const f1 = tr.fx.find(f => f.t > (V.lastFixT || 0)), gap = Math.max(fixGap(tr, V.last.t, td), f1 && V.lastFixT ? (f1.t - V.lastFixT) / 1000 : 0), kind = gap > SIGNAL_LOSS_S ? 'signal' : 'engine';
            PL.teleports++; PL['teleports_' + kind]++; if (tr.scope === 'hwd') PL.teleports_hwd++;
            if (Rr.att) PL.teleports_attitude++; if (PL.teleLog.length < 60) PL.teleLog.push([Math.round(td / 1000 - pack.from), tr.info.icao || '?', tr.scope, tr.phase, +d.toFixed(0), +g.toFixed(1), why.join('+'), kind, +gap.toFixed(0), Rr.att ? 'att dh ' + Rr.dh.toFixed(0) + ' ft dpsi ' + Rr.dpsi.toFixed(0) : '']);
          }
        }
      }
      V.absent = null; V.last = { t: td, x: D.x, y: D.y, z: D.z, gs: D.gs, vs: D.vs || 0, hdg: D.hdg, ground: !!D.ground, cls: tr.dims ? tr.dims.cls : null }; V.lastFixT = tr.last ? tr.last.t : V.lastFixT;
    } else if (V.last) { if (!V.absent) V.absent = { t: td, why: new Set() }; V.absent.why.add(absentWhy(tr)); }
  }
}
// every track object of the run (the engine drops lost tracks): D1 and D6 are checked over all of them, and the identity
// / phase-label strings each one showed are collected for the leak search
const EVER = new Map(), SHOWN = new Map();
function noteShown(tr) { let S = SHOWN.get(tr.key); if (!S) SHOWN.set(tr.key, S = new Set());
  S.add(JSON.stringify(tr.ident || null)); S.add(phaseLabel(tr)); S.add(JSON.stringify(tr.phaseInfo || null)); S.add(JSON.stringify(tr.park || null)); S.add(category(tr)); }
const LIMS = 'ground: |a_long| > 3 m/s2 (taxi) or > 6 m/s2 (runway roll), |a_lat| > 3 m/s2, |turn| > 30 deg/s; air: |a_lat| > 6 m/s2 (~31 deg bank), |turn| > 25 deg/s, |vs| > 2,500 ft/min (jets 6,000) [inf limits for GA]';
function sampleFrame(now) {
  M.frames++;
  presence(now);
  const ground = [];
  for (const tr of traffic.tracks.values()) {
    EVER.set(tr.key, tr); if (M.frames % HZ === 0) noteShown(tr);
    const D = tr.disp; if (!D.valid || !(D.alpha > 0.5) || !tr.inView || tr.hidden) { prev.delete(tr.key); continue; }
    { const T0 = tr.dims, fw = T0 && T0.cls !== 'heli' && !tr.vehicle, va = ((T0 && T0.vapp_kt) || 62) * 0.514444, gy0 = site.groundY(D.x, D.z), agl = (D.y - gy0) / 0.3048;
      if (tr.phase === 'parked') { const F = tr.fx, td = traffic.displayTime(now); let k = F.length - 1; while (k > 0 && F[k].t > td) k--; if (F[k] && Math.hypot(F[k].x - D.x, F[k].z - D.z) > 50) { PL.ghost_parked_frames++; if (PL.ghostLog.length < 20) PL.ghostLog.push([Math.round(now / 1000 - pack.from - L), tr.info.icao || '?', Math.round(Math.hypot(F[k].x - D.x, F[k].z - D.z))]); } }
      if (fw && !D.ground && D.gs < 0.5 * va) PL.air_hover_frames++;
      if (fw && D.ground && D.route && samples(T0, D.x, D.z, D.hdg).gear.some(g => !PAV(g[0], g[1]))) PL.grass_route_frames++;
      if (T0 && T0.cls === 'heli' && D.ground) { const S0 = samples(T0, D.x, D.z, D.hdg); if (S0.fus.concat(S0.outline).some(p => site.building(p[0], p[1]))) PL.heli_in_bldg_frames++; }
      const ph = PHASES[tr.phase] || PHASES.unknown;
      if (fw && D.ground && ph.airborne && D.gs > 5 * 0.514444) PL.label_air_on_ground++;
      if (!D.ground && agl > 50 && ['parked', 'hangared', 'taxi', 'runup', 'hold_short'].includes(tr.phase)) PL.label_ground_in_air++;
      if (tr.phase === 'parked' && D.gs > 2) PL.label_parked_moving++;
      if (T0 && T0.cls === 'heli' && tr.phase === 'heli_ground' && agl > 10) PL.label_heli_ground_up++;
      // (review round 3) M1 / M2 / m5 per-frame checks
      if (fw && D.ground && tr.stale && samples(T0, D.x, D.z, D.hdg).gear.some(g => onRwy(g[0], g[1], 0))) { if (!tr._lgSR) newLog('stale_on_runway', Math.round(traffic.displayTime(now) / 1000 - pack.from), tr.info.icao || '?', Math.round(D.x), Math.round(D.z)); tr._lgSR = 1; PL.stale_on_runway_frames++; }
      if (fw && D.ground && D.gs > 30 * 0.514444 && !onRwy(D.x, D.z, 3)) { PL.fast_off_runway_frames++; if (M.frames % HZ === 0) newLog('fast_off_runway', Math.round(traffic.displayTime(now) / 1000 - pack.from), tr.info.icao || '?', +(D.gs / 0.514444).toFixed(0), tr.phase, Math.round(D.x), Math.round(D.z), site.surface(D.x, D.z)); }
      if (fw && ['taxi', 'hold_short', 'runup'].includes(tr.phase) && D.gs > 35 * 0.514444) { PL.taxi_label_fast_frames++; if (M.frames % HZ === 0) newLog('taxi_label_fast', Math.round(traffic.displayTime(now) / 1000 - pack.from), tr.info.icao || '?', +(D.gs / 0.514444).toFixed(0), tr.phase, site.surface(D.x, D.z)); }
      if (fw && D.ground && tr.phase === 'landing_roll') { let q = LR.get(tr.key); if (!q) LR.set(tr.key, q = { vmin: D.gs, n: 0 }); q.vmin = Math.min(q.vmin, D.gs);
        if (D.gs > q.vmin + 2) { PL.landing_roll_speed_rise++; if (!q.n++) newLog('landing_roll_speed_rise', Math.round(traffic.displayTime(now) / 1000 - pack.from), tr.info.icao || '?', +(q.vmin / 0.514444).toFixed(0), +(D.gs / 0.514444).toFixed(0), site.surface(D.x, D.z)); } }
      else LR.delete(tr.key);
      { const p0 = prev.get(tr.key); if (fw && p0 && p0.alpha > 0.5 && p0.ground !== D.ground && Math.hypot(D.x, D.z) < 2500) { const lo = p0.ground, px = lo ? p0.x : D.x, pz = lo ? p0.z : D.z;
        if (!onRwy(px, pz, 3)) { PL[lo ? 'liftoff_off_runway' : 'touchdown_off_runway']++; newLog(lo ? 'liftoff_off_runway' : 'touchdown_off_runway', Math.round(traffic.displayTime(now) / 1000 - pack.from), tr.info.icao || '?', Math.round(px), Math.round(pz), site.surface(px, pz), +(D.gs / 0.514444).toFixed(0)); } } }
      if (fw && M.frames % HZ === 0) { let S = SER.get(tr.key); if (!S) SER.set(tr.key, S = { type: tr.info.icao || '?', va, s: [] }); S.s.push([now / 1000, D.x, D.z, D.ground ? 1 : 0, D.gs, agl]); } }
    M.visFrames++; M.phaseFrames[tr.phase] = (M.phaseFrames[tr.phase] || 0) + 1; M.scopeFrames[tr.scope] = (M.scopeFrames[tr.scope] || 0) + 1;
    if (tr.phaseInfo.provisional) M.provisionalFrames++;
    const T = tr.dims;
    let offNow = 0;
    if (D.ground && T && !tr.vehicle && T.cls !== 'heli') { const S0 = samples(T, D.x, D.z, D.hdg); offNow = S0.gear.some(g => !PAV(g[0], g[1])) ? 1 : 0; }
    if (DUMP && (M.frames % HZ === 0 || offNow)) { let d = DUMP.get(tr.key); if (!d) DUMP.set(tr.key, d = { type: tr.info.icao, cls: T && T.cls, p: [] }); d.p.push([+(now / 1000).toFixed(1), +D.x.toFixed(1), +D.z.toFixed(1), D.ground ? 1 : 0, D.route ? 1 : 0, tr.phase, +D.gs.toFixed(1), +D.hdg.toFixed(0), +(D.y).toFixed(1), offNow]); }
    if (D.ground && T && !tr.vehicle && T.cls === 'heli') { M.heliGroundFrames++; const S = samples(T, D.x, D.z, D.hdg); if (S.gear.some(g => !PAV(g[0], g[1]))) M.heliUnpaved++; const B = bodyOf(T, D.x, D.z, D.hdg); B.tr = tr; ground.push(B); }
    else if (D.ground && T && !tr.vehicle) {
      M.groundFrames++;
      const S = samples(T, D.x, D.z, D.hdg);
      if (S.gear.some(g => !site.paved(g[0], g[1]))) M.offSite++;
      const off = S.gear.filter(g => !PAV(g[0], g[1])).length;
      if (off) { if (M.frames % HZ === 0) newLog('off_pavement', Math.round(traffic.displayTime(now) / 1000 - pack.from), tr.info.icao || '?', tr.phase, Math.round(D.x), Math.round(D.z), +(D.gs / 0.514444).toFixed(0), D.route ? 'route' : '', tr.stale ? 'stale' : '');
        M.offPave++; if (D.gs > 0.5) M.offPaveMoving++; if (D.route) M.offPaveRoute++; M.offPaveTracks.add(tr.key); const c = Math.round(D.x / 50) * 50 + ',' + Math.round(D.z / 50) * 50; M.offPaveCells.set(c, (M.offPaveCells.get(c) || 0) + 1); }
      const doorSpot = tr.park && tr.park.spotId && (parking.byId.get(tr.park.spotId) || {}).door;
      // (iteration 2, F4: the fuselage AND the planform outline - wing tips, tail - are tested; the fuselage alone let a wing
      // inside a hangar pass. A parked aircraft nose-in at a hangar-door spot is reported apart, not gated)
      const inB = S.fus.some(p => site.building(p[0], p[1])) || S.outline.some(p => site.building(p[0], p[1]));
      if (inB && doorSpot) M.inBldDoor++;
      else if (inB) { M.inBld++; if (M.frames % HZ === 0) newLog('fw_in_building', Math.round(traffic.displayTime(now) / 1000 - pack.from), tr.info.icao || '?', tr.phase, Math.round(D.x), Math.round(D.z), +(D.gs / 0.514444).toFixed(0), tr.stale ? 'stale' : ''); const kb = tr.phase + '@' + Math.round(D.x / 20) * 20 + ',' + Math.round(D.z / 20) * 20 + (tr.park && tr.park.spotId ? ':' + tr.park.kind : ''); M.bldCells.set(kb, (M.bldCells.get(kb) || 0) + 1); }
      const B = bodyOf(T, D.x, D.z, D.hdg); B.tr = tr; ground.push(B);
    } else if (!D.ground) M.airFrames++;
    // kinematics of the drawn body
    const p = prev.get(tr.key);
    if (p && p.alpha > 0.99 && D.alpha > 0.99 && p.ground === D.ground) {
      const dxy = Math.hypot(D.x - p.x, D.z - p.z), v = D.gs, aL = (D.gs - p.gs) / DT;
      let dh = ((D.hdg - p.hdg + 540) % 360) - 180; const w = dh / DT; const aLat = v * w * Math.PI / 180;
      if (dxy > Math.max(v, p.gs) * DT * 1.5 + 2) M.jumps++;
      // path-based: velocity from the drawn positions, its change = the true acceleration of the drawn body; crab = angle
      // between the nose and the direction of motion (sideways sliding)
      const vx1 = (D.x - p.x) / DT, vz1 = (D.z - p.z) / DT, sp1 = Math.hypot(vx1, vz1);
      if (p.vx != null && sp1 > 1 && Math.hypot(p.vx, p.vz) > 1) { const ax = (vx1 - p.vx) / DT, az = (vz1 - p.vz) / DT; const pl = Math.abs(ax * vz1 - az * vx1) / sp1;
        (D.ground ? DIST.g_plat : DIST.a_plat).push(pl); if (D.ground && pl > 3) EXC.g_plat3++; if (!D.ground && pl > 6) EXC.a_plat6++;
        if (D.ground) { const crab = Math.abs(((Math.atan2(vx1, -vz1) * 180 / Math.PI - D.hdg) % 360 + 540) % 360 - 180); DIST.g_crab.push(crab); if (crab > 10 && sp1 > 2) EXC.g_crab10++; } }
      if (D.ground) { if (v > 0.5 || p.gs > 0.5) { DIST.g_along.push(Math.abs(aL)); DIST.g_lat.push(Math.abs(aLat)); DIST.g_w.push(Math.abs(w)); }
        const rollNow = Math.max(v, p.gs) > 10; if (!rollNow && Math.abs(aL) > 3) EXC.g_along3++; if (rollNow && Math.abs(aL) > 6) EXC.roll_along6++; if (Math.abs(aLat) > 3) EXC.g_lat3++; if (Math.abs(w) > 30) EXC.g_w30++; }
      else { DIST.a_lat.push(Math.abs(aLat)); DIST.a_w.push(Math.abs(w)); DIST.a_along.push(Math.abs(aL)); const vs = D.vs / 0.3048 * 60; DIST.a_vs.push(Math.abs(vs));
        if (Math.abs(aLat) > 6) EXC.a_lat6++; if (Math.abs(w) > 25) EXC.a_w25++; if (Math.abs(vs) > (T && T.cls === 'jet' ? 6000 : 2500)) EXC.a_vs_lim++; }
    }
    { const q = prev.get(tr.key); prev.set(tr.key, { x: D.x, z: D.z, hdg: D.hdg, gs: D.gs, ground: D.ground, alpha: D.alpha, vx: q ? (D.x - q.x) / DT : null, vz: q ? (D.z - q.z) / DT : null }); }
  }
  for (let i = 0; i < ground.length; i++) for (let j = i + 1; j < ground.length; j++) {
    const A = ground[i], B = ground[j]; if (!overlaps(A, B, 0)) continue;
    const pa = A.tr.disp.gs < 0.3, pb = B.tr.disp.gs < 0.3; const k = pa && pb ? 'parked' : pa || pb ? 'mixed' : 'moving'; M.ovl[k]++;
    if (A.tr.stale || B.tr.stale) PL.stale_overlap_frames++;
    if (M.frames % 5 === 0) newLog('overlap', Math.round(traffic.displayTime(now) / 1000 - pack.from), A.tr.info.icao || '?', B.tr.info.icao || '?', k, A.tr.stale ? 'staleA' : '', B.tr.stale ? 'staleB' : '', A.tr.phase, B.tr.phase, Math.round(A.x), Math.round(A.z));
    M.ovlPairs.add([A.tr.key, B.tr.key].sort().join('|') + ':' + k);
  }
}
// ---- iteration 2 of review round 3 (F1, F2, F3, F6): measured on what AircraftViews draws (valid, in view, not hidden,
// alpha > 0.02), fixed-wing unless stated:
//   off_reports_samples      1 Hz, every aircraft: the body more than 150 m (horizontally) from the position interpolated
//                            between its two reports around the display time when those are at most 5 s apart (the late
//                            join drew aircraft minutes behind and kilometres away from their reports)
//   air_overspeed_samples    1 Hz, airborne between two airborne reports: drawn speed > 1.15 x the faster of the two
//   air_climb_samples        1 Hz, airborne: drawn climb > 1.25 x the type's take-off climb rate (traffic.spd) AND > 1 m/s
//                            more than the data supports (the reported vertical rates of the two reports, their height chord)
//   low_air_off_runway_frames airborne below 35 ft AGL within 2.5 km of the ARP and more than 30 m beside or 300 m beyond
//                            every runway (a low pass / touch-and-go drawn over the infield grass)
//   air_pair_close_frames    two airborne aircraft (helicopters too) drawn closer than 30 m (3-D) while their reports -
//                            interpolated at the display time - are 60 m or more apart (a drawn mid-air); pairs whose
//                            reports are that close are air_pair_close_reported (INFO: formation, or an unresolved echo)
//   label_*                  hold short / run-up / in hangar moving > 5 kt; lined up > 15 kt; 'runway taxi' off the runway;
//                            'No signal' moving > 2 kt; take-off / landing roll / runway taxi labels > 50 ft up
// The limits are design values [inf]; tools/traffic reports what the drawn motion does.
const inRwyBox = (x, z, lat, lon) => (site.runways || []).some(r => { const px = x - r.origin[0], pz = z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1]; return al >= -lon && al <= r.length + lon && Math.abs(ac) <= r.halfWidth + lat; });
const xLog = (...a) => { if (PL.xLog.length < 600) PL.xLog.push(a); };
function repAt(tr, td) {   // the reported (raw) position interpolated at td, and the bracketing fixes
  const F = tr.fx; if (!F.length) return null; let i = F.length - 1; while (i > 0 && F[i - 1].t > td) i--;
  const b = F[i], a = i > 0 ? F[i - 1] : null;
  if (!a || td >= b.t) return { x: b.x, z: b.z, y: b.y, a: b, b, gap: Infinity };
  const u = clamp01((td - a.t) / Math.max(1, b.t - a.t)); return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, y: a.y + (b.y - a.y) * u, a, b, gap: b.t - a.t };
}
function clamp01(u) { return Math.max(0, Math.min(1, u)); }
function extraFrame(now) {
  const td = traffic.displayTime(now), t = Math.round(td / 1000 - pack.from), s1 = M.frames % HZ === 0, air = [];
  for (const tr of traffic.tracks.values()) {
    const D = tr.disp, T = tr.dims; if (!D.valid || !tr.inView || tr.hidden || !(D.alpha > 0.02) || !T || tr.vehicle) continue;
    const fw = T.cls !== 'heli', agl = (D.y - site.groundY(D.x, D.z)) / 0.3048, kt = D.gs / 0.514444, lab = tr.info.icao || '?';
    if (!D.ground) air.push(tr);
    if (s1) {
      const R = repAt(tr, td);
      if (R && R.gap <= 5000 && td >= R.a.t) { const d = Math.hypot(D.x - R.x, D.z - R.z); if (d > 150) { PL.off_reports_samples++; xLog('off_reports', t, lab, Math.round(d), tr.phase, +kt.toFixed(0)); } }
      if (fw && !D.ground && R && R.a !== R.b && !R.a.ground && !R.b.ground && R.a.gs != null && R.b.gs != null) {
        const vmax = Math.max(R.a.gs, R.b.gs) * 0.514444; if (D.gs > 1.15 * vmax) { PL.air_overspeed_samples++; xLog('air_overspeed', t, lab, +kt.toFixed(0), +(vmax / 0.514444).toFixed(0), tr.phase); }
        const cl = traffic.spd(tr).climb, dt = Math.max(1, (R.b.t - R.a.t) / 1000), chord = (R.b.y - R.a.y) / dt, vrep = Math.max(R.a.vsm ?? -1e9, R.b.vsm ?? -1e9, chord);
        if (D.vs > 1.25 * cl && D.vs > vrep + 1.0) { PL.air_climb_samples++; xLog('air_climb', t, lab, Math.round(D.vs / 0.3048 * 60), Math.round(cl / 0.3048 * 60), Math.round(vrep / 0.3048 * 60), tr.phase); }
      }
      if (fw) {
        if (['hold_short', 'runup', 'hangared'].includes(tr.phase) && kt > 5) { PL.label_hold_moving++; xLog('label_hold_moving', t, lab, tr.phase, +kt.toFixed(0)); }
        if (tr.phase === 'line_up' && kt > 15) { PL.label_lineup_fast++; xLog('label_lineup_fast', t, lab, +kt.toFixed(0)); }
        if (tr.phase === 'runway_taxi' && D.ground && !onRwy(D.x, D.z, 0)) { PL.label_runway_taxi_off++; xLog('label_runway_taxi_off', t, lab, site.surface(D.x, D.z)); }
        if (tr.phase === 'no_signal' && kt > 2) { PL.label_no_signal_moving++; xLog('label_no_signal_moving', t, lab, +kt.toFixed(0), D.ground ? 'G' : Math.round(agl) + 'ft'); }
        // (iteration 3, F4: > 15 ft, was 50 ft - 'Landing roll' was shown on bodies 34-50 ft up; line-up too)
        if (!D.ground && agl > 15 && ['takeoff_roll', 'landing_roll', 'runway_taxi', 'line_up'].includes(tr.phase)) { PL.label_runway_in_air++; xLog('label_runway_in_air', t, lab, tr.phase, Math.round(agl)); }
      }
    }
    if (fw && !D.ground && Math.hypot(D.x, D.z) < 2500 && agl < 35 && !inRwyBox(D.x, D.z, 30, 300)) { PL.low_air_off_runway_frames++; if (s1) xLog('low_air_off_runway', t, lab, Math.round(agl), Math.round(D.x), Math.round(D.z), +kt.toFixed(0), tr.phase, site.surface(D.x, D.z)); }
    if (fw) iter3Frame(tr, D, td, t, s1, agl, kt, lab);
    if (fw) r4Frame(tr, D, td, t, s1, agl, kt, lab);
    if (fw) { landFrame(tr, D, td, t, agl, lab); climbInFrame(tr, D, td, t, lab); }
    if (fw) r4i3Frame(tr, D, td, t, s1, agl, kt, lab);
    if (fw) r5Frame(tr, D, td, t, s1, agl, kt, lab);
    if (fw) r5i2Frame(tr, D, td, t, s1, agl, kt, lab);
    if (fw) r5i3Frame(tr, D, td, t, s1, agl, kt, lab);
    r6Frame(tr, D, td, t, s1, agl, kt, lab, fw);
    r9Frame(tr, D, td, t, s1, agl, lab, fw); if (fw) { r10Frame(tr, D, td, t, lab); pushFrame(tr, D, td, t, lab); }
    if (fw) r6i2Frame(tr, D, td, t, agl, lab);
    if (fw) { r7Frame(tr, D, td, t, lab); r7i2Frame(tr, D, td, t, lab, (tr.phaseInfo && tr.phaseInfo.label) || ''); r7i3Frame(tr, D, td, t, lab); r8Frame(tr, D, td, t, agl, lab); }
    // (round 7 iteration 2, Q9) a helicopter above 100 ft and 40 kt labelled hovering or hover-taxiing
    else if (T.cls === 'heli' && !D.ground && agl > 100 && kt > 40 && /^Hover/.test((tr.phaseInfo && tr.phaseInfo.label) || '')) PL.heli_hover_label_frames++;
  }
  for (let i = 0; i < air.length; i++) for (let j = i + 1; j < air.length; j++) {
    const A = air[i].disp, B = air[j].disp, d = Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z); if (d >= 30) continue;
    const ra = repAt(air[i], td), rb = repAt(air[j], td), dr = ra && rb ? Math.hypot(ra.x - rb.x, ra.y - rb.y, ra.z - rb.z) : 0;
    if (dr < 60) PL.air_pair_close_reported++; else { PL.air_pair_close_frames++; if (s1) xLog('air_pair_close', t, air[i].info.icao || '?', air[j].info.icao || '?', Math.round(d), Math.round(A.y - B.y), Math.round(dr)); }
  }
}
// ---- iteration 3 of review round 3 (F1, F3, F4, F6), fixed-wing, drawn (alpha > 0.02) unless stated:
//   air_float_runway_frames  airborne below 15 ft AGL over a runway (its rectangle + 3 m) for more than 6 s, the drawn speed
//                            varying by < 2 kt over the last 6 s (a body held at its floor speed low over the runway); frames whose two
//                            bracketing reports are themselves airborne below 25 ft over the runway are INFO (_reported)
//   recon_substall_samples   1 Hz: a reconstructed (plan / xplan) airborne TARGET slower than the type's stall speed
//                            spd(tr).vapp / 1.3 (the ACD approach speed is 1.3 x the landing-configuration stall speed [recalled,
//                            verify]; spd() already scales it to an aircraft observed flying slower) and slower than 0.95 x the
//                            slower airborne report around the display time (a groundspeed that slow is in the data)
//   air_substall_samples     1 Hz: the drawn airborne body below that stall speed and below 0.95 x that report; data-supported
//                            samples are INFO (_reported)
//   label_vertical_sense     1 Hz, > 50 ft AGL: 'final' / 'base' climbing > 300 ft/min; 'initial_climb' descending > 300 ft/min
//                            (F3: a silent touch-and-go drawn climbing out labelled 'Final'); upwind / crosswind / departing legs
//                            flown descending are INFO (label_vertical_info)
//   label_base_aligned       1 Hz: 'base' within 15 deg of a runway heading and 100 m of its extended centreline, 0-4 km before
//                            its threshold (a final)
//   label_taxi_stopped       1 Hz: 'Taxiing' / 'Taxiing on the runway' on a body that has stood still > 30 s (every frame below
//                            0.5 m/s since it fell below 0.3 m/s)
//   label_roll_flicker       a take-off / landing roll / touch-and-go label shown < 2 s between two spells of one other label
//   tg_no_contact            (end) a touch-and-go event at HWD drawn (present at its time) without ground contact on a runway
//                            within 30 s of it (pat 'case E': 'Touch-and-go 28L' on a body never below 11 ft)
//   m3_hidden_runway_consistent  an M3 hidden take-off (owner's fallback) although a departure runway WAS consistent with the
//                            first airborne fix (the owner's rule allows hiding only when none is): tr.m3Log 'why' other than
//                            'plan fail 1' (no runway)
// The limits are design values [inf].
const FL = new Map(), STILL = new Map(), PHH = new Map(), CONTACT = new Map(), DRAWN = new Map();
const aglOf = (f) => (f.y - site.groundY(f.x, f.z)) / 0.3048;
const ROLL_PH = ['takeoff_roll', 'landing_roll', 'touch_and_go'];
function iter3Frame(tr, D, td, t, s1, agl, kt, lab) {
  const vstall = traffic.spd(tr).vapp / 1.3;
  // float over a runway
  if (!D.ground && agl < 15 && onRwy(D.x, D.z, 3)) {
    let q = FL.get(tr.key); if (!q || q.tLast < td - 250) FL.set(tr.key, q = { t0: td, s: [] });
    q.tLast = td; q.s.push([td, kt]); while (q.s.length && q.s[0][0] < td - 6000) q.s.shift();
    if (td - q.t0 > 6000) { let lo = 1e9, hi = -1e9; for (const z of q.s) { lo = Math.min(lo, z[1]); hi = Math.max(hi, z[1]); }
      if (hi - lo < 2) { const R = repAt(tr, td), rep = !!R && R.a !== R.b && !R.a.ground && !R.b.ground && aglOf(R.a) < 25 && aglOf(R.b) < 25 && onRwy(R.a.x, R.a.z, 3) && onRwy(R.b.x, R.b.z, 3);
        if (rep) PL.air_float_runway_reported++; else { PL.air_float_runway_frames++; if (s1 || !q.lg) { q.lg = 1; xLog('air_float_runway', t, lab, Math.round(agl), +kt.toFixed(1), tr.phase, tr._tgtMode || ''); } } } }
  } else FL.delete(tr.key);
  // stillness, per frame: still below 0.3 m/s, moving again above 0.5 m/s (a start of taxi that the 1-Hz samples miss - a
  // 0.5-m/s creep and pivot between two samples - ends the stop)
  // (round 7 iteration 2: a body that turns at > 1 deg/s is not standing still - a slow turn at rest is labelled 'Taxiing' / 'Being repositioned')
  { const q = STILL.get(tr.key) || { t0: null }, turning = q.h != null && angDiff(D.hdg, q.h) * HZ > 1; if (D.ground && D.gs < 0.3 && !turning) { if (q.t0 == null) q.t0 = td; } else if (!D.ground || D.gs > 0.5 || turning) q.t0 = null; q.h = D.hdg; STILL.set(tr.key, q); }
  // roll-label flicker (every frame)
  { let h = PHH.get(tr.key); if (!h) PHH.set(tr.key, h = { cur: tr.phase, t0: td, prev: null });
    if (tr.phase !== h.cur) { if (ROLL_PH.includes(h.cur) && td - h.t0 < 2000 && h.prev === tr.phase) { PL.label_roll_flicker++; xLog('label_roll_flicker', t, lab, h.cur, +((td - h.t0) / 1000).toFixed(1), tr.phase); }
      h.prev = h.cur; h.cur = tr.phase; h.t0 = td; } }
  if (!s1) return;
  const sec = Math.round(td / 1000);
  { let S = DRAWN.get(tr.key); if (!S) DRAWN.set(tr.key, S = new Set()); S.add(sec); }
  if (D.ground && onRwy(D.x, D.z, 3)) { let S = CONTACT.get(tr.key); if (!S) CONTACT.set(tr.key, S = new Set()); S.add(sec); }
  // (the slower AIRBORNE report around the display time - an aircraft reported slower than the table stall speed, a
  // groundspeed into a headwind, supports a drawn speed down to 0.95 x that report)
  const R0 = repAt(tr, td), vRepAir = R0 ? Math.min(...[R0.a, R0.b].filter(f => f && !f.ground && f.gs != null).map(f => f.gs * 0.514444), 1e9) : 1e9;
  if (tr._recon && tr._tgtAir && tr._tgtV < vstall && tr._tgtV < 0.95 * vRepAir) { PL.recon_substall_samples++; xLog('recon_substall', t, lab, +(tr._tgtV / 0.514444).toFixed(0), +(vstall / 0.514444).toFixed(0), tr._tgtMode || '', +(Math.min(vRepAir, 999) / 0.514444).toFixed(0)); }
  if (!D.ground && D.gs < vstall) { const slowRep = D.gs >= 0.95 * vRepAir;
    if (slowRep) PL.air_substall_reported++; else { PL.air_substall_samples++; xLog('air_substall', t, lab, +kt.toFixed(0), +(vstall / 0.514444).toFixed(0), Math.round(agl), tr.phase, tr._tgtMode || ''); } }
  if (!D.ground && agl > 50) { const vsf = D.vs / 0.3048 * 60;
    if ((tr.phase === 'final' || tr.phase === 'base') && vsf > 300) { PL.label_vertical_sense++; xLog('label_vertical_sense', t, lab, tr.phase, Math.round(agl), Math.round(vsf), tr.stale ? 'stale' : ''); }
    if (tr.phase === 'initial_climb' && vsf < -300) { PL.label_vertical_sense++; xLog('label_vertical_sense', t, lab, tr.phase, Math.round(agl), Math.round(vsf), tr.stale ? 'stale' : ''); }
    // (INFO: a departure / pattern leg flown descending - upwind, crosswind, departing - is not a contradiction of the leg itself)
    if (['upwind', 'crosswind', 'departing'].includes(tr.phase) && vsf < -300) PL.label_vertical_info++; }
  if (!D.ground && tr.phase === 'base') for (const r of site.runways || []) for (const sg of [1, -1]) {
    const px = D.x - r.origin[0], pz = D.z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1], thr = sg > 0 ? 0 : r.length, before = (thr - al) * sg;
    const hR = Math.atan2(r.dir[0] * sg, -r.dir[1] * sg) * 180 / Math.PI, dh = Math.abs(((D.hdg - hR) % 360 + 540) % 360 - 180);
    if (before >= 0 && before <= 4000 && Math.abs(ac) <= 100 && dh <= 15) { PL.label_base_aligned++; xLog('label_base_aligned', t, lab, Math.round(before), Math.round(ac), Math.round(dh), Math.round(agl)); }
  }
  { const L0 = tr.phaseInfo && tr.phaseInfo.label, taxiL = L0 === PHASES.taxi.label || L0 === PHASES.runway_taxi.label;
    const q = STILL.get(tr.key), n = q && q.t0 != null ? Math.round((td - q.t0) / 1000) : 0;
    if (n > 30 && taxiL) { PL.label_taxi_stopped++; if (!tr._lgTS) { PL.label_taxi_stopped_tracks++; tr._lgTS = 1; xLog('label_taxi_stopped', t, lab, n, tr.phase); } } }
}
// (end of run) touch-and-go events drawn without ground contact; M3 hides with a consistent runway
function iter3End() {
  for (const e of traffic.events) {
    if (e.kind !== 'touch_and_go' || e.t < pack.from * 1000 || e.t > pack.until * 1000) continue;
    const tr = EVER.get(e.key); if (!tr || !tr.dims || tr.dims.cls === 'heli' || tr.vehicle) continue;
    const sec = Math.round(e.t / 1000), Dn = DRAWN.get(e.key); if (!Dn || !Dn.has(sec)) continue;
    PL.tg_checked++; const C = CONTACT.get(e.key); let ok = false; if (C) for (let k = -30; k <= 30 && !ok; k++) if (C.has(sec + k)) ok = true;
    if (!ok) { PL.tg_no_contact++; xLog('tg_no_contact', Math.round(e.t / 1000 - pack.from), tr.info.icao || '?', e.rwy || ''); }
  }
  for (const tr of EVER.values()) for (const m of tr.m3Log || []) if (m.t1 >= pack.from * 1000 && m.t1 <= (pack.until + 60) * 1000 && m.why !== 'plan fail 1') { PL.m3_hidden_runway_consistent++; xLog('m3_hidden_runway_consistent', Math.round(m.t1 / 1000 - pack.from), tr.info.icao || '?', m.why || ''); }
}
// ---- round 4 (docs/phase2_run.md section 10; E1-E8), fixed-wing, drawn (alpha > 0.02, in view) unless stated. 10-Hz frames
// unless 'samples' (1 Hz). Limits are design values [inf]; '_reported' variants are INFO (the reports themselves show it).
//   air_accel_samples       E1: airborne for the whole last 1 s and dV/dt over it > the type's take-off acceleration x 1.25
//                           (traffic.spd accTO = VR^2 / 2 x ground roll; C172 1.27 m/s2; >= 1.0), or < -max(1.6, that) (a
//                           deceleration: idle power and drag), on RECONSTRUCTED motion (plan / continuation / low-pass targets,
//                           or <= 20 s after a drawn lift-off; fix-to-fix data: INFO air_accel_data) - reported when the two bracketing
//                           airborne reports change speed that fast themselves
//   ground_fast_roll_frames E1: on the ground at >= 0.9 VR for more than 8 s in a row (the unseen touch-and-go rolled 20-34 s at
//                           44-59 kt); reported when both bracketing reports are ground fixes at >= 0.9 VR
//   tg_label_frames         E1: a reconstructed touch-and-go roll (plan:touchgo) drawn on the ground not labelled 'Touch-and-go'
//   teleports_attitude      E2: air -> air re-appearances with a height / heading jump (reappear(); counted in the teleports)
//   fast_ground_fixes       E4: distinct fixes the engine keeps on the ground at >= 1.1 VR (within 3 km of the ARP) that accelerate
//                           (faster than the ground fix before them) or are at >= 1.3 VR - a take-off roll, not a landing roll
//   liftoff_plateau_frames  E4: within 25 s after a drawn lift-off, below 200 ft AGL, climbing < 100 ft/min for more than 3 s
//                           (a level segment after lift-off); reported when both bracketing reports are airborne < 100 ft and level,
//                           or descending (the data go down again: another touch-and-go / low pass)
//   label_base_aligned      E5 (a): extended to the runway itself (was: 0-4 km before the threshold only)
//   label_takeoff_slow      E5 (b): 'Take-off roll' on a body slower than 0.5 VR that has not gained 0.5 m/s in 2 s (0.5 s grace)
//   label_climbout_leg      E5 (c), samples: 'Climbing out' / 'Upwind' more than 60 deg off its runway end's heading or more
//                           than 800 m beside its extended centreline (a crosswind / downwind leg)
//   label_runway_end        E5, samples: a roll / runway label on a body moving > 10 kt whose runway end points > 90 deg away
//                           from the motion, or whose runway is not the one under the body
//   label_lineup_rolling    E5: 'Lined up' while accelerating along the runway (> 5 kt, + 0.5 m/s in 1 s)
//   rest_pose_change_frames E6: the engine target rests (a rest pose) in this and the previous frame, the rest pose has moved
//                           < 3 m (no fix moved the aircraft beyond its position error), the body is below 0.3 m/s in both, and
//                           the drawn pose changed (> 0.02 m or > 0.3 deg in one frame): pivots and hops at rest (a pivot toward
//                           an OBSERVED true heading of the rest pose, a body still closing on its target from > 0.15 m, and a body whose target
//                           rests > 3 m away - a fix moved it beyond its position error: it turns and drives there - are INFO;
//                           so is a pivot toward the heading of a PLANNED wait, the plan's own turn: rest_turn_planned)
//   label_lineup_misaligned E6, samples: 'Lined up' with the nose > 30 deg off the runway axis (round 4 iteration 2, F1: at any speed; was < 5 kt)
//   label_hold_on_runway    E6, samples: 'Holding short' drawn with its main-gear origin on runway pavement
//   liftoff_pitch_low       E7: a drawn lift-off at HWD with the pitch below 5 deg (no rotation); liftoffs_checked counts them
//   touchdown_pitch_bad     E7: a drawn touchdown at HWD with the pitch outside 2-8 deg (no flare / no landing attitude)
//   pitch_rate_frames       E7: the drawn pitch changing by more than 0.6 deg in one 0.1-s frame (6 deg/s)
//   pitch_phase_samples     E7, samples: 'Climbing out' climbing > 300 ft/min below 1,500 ft AGL with the pitch < 4 deg; 'Final'
//                           descending > 300 ft/min below 1,000 ft AGL with the pitch outside -5.5..+6 deg
//   roll_turn_samples       E7, samples: airborne in a steady turn (> 2 deg/s over the last 1 s, within 2 deg/s of the second before)
//                           and the bank more than 10 deg off the coordinated bank atan(v x omega / g)
//   ground_stall_frames     E7: on the ground, moving > 10 m/s in the frame before, the body advanced < 20 % of v x dt in this
//                           frame (the one-frame stall at touchdown: 0.000 m against 1.38 m/frame)
//   roll_start_yaw_frames   E7: a take-off roll (label or a reconstructed roll) on a runway centreline (< 3 m), aligned (< 20 deg),
//                           3-40 kt and accelerating (> 0.2 m/s in 1 s):
//                           the nose more than 2 deg off the runway axis (OD3 case S yawed 299.2 -> 294.4 -> 299.7 deg)
//   taxi_hole_stop_frames   E7: a ground hole (> 8 s) whose two reports both move >= 4 kt and are far enough apart for a continuous
//                           taxi (chord / hole >= 2 m/s), the engine target stopped in it for more than 3 s (a stop in the middle of
//                           a moving hole); a shorter chord - the aircraft stopped or wandered - is INFO (taxi_hole_stop_short)
//   label_overflight_hwd    E7, samples: 'Overflight (not HWD traffic)' shown within 300 s (round 4 iteration 2, F6: was 120 s) before the track reaches an HWD runway
//                           (its first fix in runway / ground contact on the field, or in the approach corridor <= 300 ft): its
//                           track leads to an HWD runway
//   label_taxi_still        E7, samples: 'Taxiing' / 'Taxiing on the runway' on a body standing still for more than 3 s
//   snapshot_drift          E8 (end): the drawn state of any track changing while the engine clock stands still (30 updates at
//                           the same time = snapshot mode's frozen clock)
const R4 = new Map(), OVF = new Map(), RWYT = new Map();
const D2Rh = Math.PI / 180, angDiff = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
const r4Log = (...a) => { if (PL.r4Log.length < 900) PL.r4Log.push(a); };
const rwyEnd = (end) => { for (const r of site.runways || []) { const [e1, e2] = r.id.split('/'); if (end === e1) return { r, sgn: 1 }; if (end === e2) return { r, sgn: -1 }; } return null; };
const rwyUnder = (x, z, m = 0) => (site.runways || []).find(r => { const px = x - r.origin[0], pz = z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1]; return al >= 0 && al <= r.length && Math.abs(ac) <= r.halfWidth + m; }) || null;
const axOf = (r, x, z) => { const px = x - r.origin[0], pz = z - r.origin[1]; return [px * r.dir[0] + pz * r.dir[1], px * r.right[0] + pz * r.right[1]]; };
const hdgOf = (r, sgn) => (Math.atan2(r.dir[0] * sgn, -r.dir[1] * sgn) * 180 / Math.PI + 360) % 360;
const FASTFIX = new Set();
// (a fast ground fix that is accelerating - faster than the ground fix before it, <= 30 s - or at >= 1.3 VR: a take-off roll; a
// decelerating one at 1.1-1.3 VR is a landing roll at its touchdown speed)
const fastAccel = (tr, f, VR) => { if ((f.gsm || 0) >= 1.3 * VR) return true; const i = tr.fx.indexOf(f), L = i > 0 ? tr.fx[i - 1] : null; return !!(L && L.ground && f.t - L.t < 30000 && (f.gsm || 0) > (L.gsm || 0) + 0.5); };
function r4Frame(tr, D, td, t, s1, agl, kt, lab) {
  const SP = traffic.spd(tr), VR = SP.vr, P = R4.get(tr.key) || { h: [] }; R4.set(tr.key, P);
  const H = P.h; H.push([td, D.gs, D.ground, D.hdg, D.x, D.z, D.y]); while (H.length && H[0][0] < td - 2100) H.shift();
  const at = (dtS) => { for (let k = H.length - 1; k >= 0; k--) if (H[k][0] <= td - dtS * 1000 + 1) return H[k]; return null; };
  const near = Math.hypot(D.x, D.z) < 3000, R0 = repAt(tr, td), pitchD = (D.pitch || 0) / D2Rh, rollD = (D.roll || 0) / D2Rh;
  const pv = P.prev, ok1 = pv && td - pv.t < 150 && pv.alpha > 0.99 && D.alpha > 0.99;
  // E1 air acceleration over 1 s
  if (s1 && !D.ground) { const q = at(1.0); if (q && H.every(z => z[0] < q[0] || !z[2])) { const a = (D.gs - q[1]) / Math.max(0.5, (td - q[0]) / 1000), lim = a >= 0 ? Math.max(1.0, 1.25 * SP.accTO) : Math.max(1.6, 1.25 * SP.accTO);
    if (Math.abs(a) > lim) { const rep = R0 && R0.a !== R0.b && !R0.a.ground && !R0.b.ground && R0.a.gs != null && R0.b.gs != null && Math.abs(R0.b.gs - R0.a.gs) * 0.514444 / Math.max(1, (R0.b.t - R0.a.t) / 1000) >= 0.8 * lim;
      // (the gate is the RECONSTRUCTED motion - a plan / continuation / low pass target, or the first 20 s after a drawn lift-off; a body
      // following fix-to-fix data that change speed that fast is INFO, air_accel_data)
      const recon = !!tr._recon || /^(plan|xplan|cont):/.test(tr._tgtMode || '') || (P.lot != null && td - P.lot < 20000);
      if (rep) PL.air_accel_reported++; else if (!recon) PL.air_accel_data = (PL.air_accel_data || 0) + 1; else { PL.air_accel_samples++; r4Log('air_accel', t, lab, +a.toFixed(2), +lim.toFixed(2), Math.round(kt), Math.round(agl), tr.phase, tr._tgtMode || ''); } } } }
  // E1 long fast ground roll
  if (D.ground && D.gs >= 0.9 * VR) { if (P.fr0 == null) P.fr0 = td; if (td - P.fr0 > 8000) { const rep = R0 && R0.a !== R0.b && R0.a.ground && R0.b.ground && (R0.a.gsm || 0) >= 0.9 * VR && (R0.b.gsm || 0) >= 0.9 * VR;
    if (rep) PL.ground_fast_roll_reported++; else { PL.ground_fast_roll_frames++; if (s1) r4Log('ground_fast_roll', t, lab, Math.round(kt), +((td - P.fr0) / 1000).toFixed(0), tr.phase, tr._tgtMode || ''); } } } else P.fr0 = null;
  if (D.ground && /^plan:touchgo:roll/.test(tr._tgtMode || '') && tr.phase !== 'touch_and_go') { PL.tg_label_frames++; if (s1) r4Log('tg_label', t, lab, tr.phase, Math.round(kt)); }
  // E4 fast ground fixes, level plateau after lift-off
  if (s1 && near && R0) for (const f of [R0.a, R0.b]) if (f && f.ground && (f.gsm || 0) >= 1.1 * VR && !FASTFIX.has(f) && fastAccel(tr, f, VR)) { FASTFIX.add(f); PL.fast_ground_fixes++; r4Log('fast_ground_fix', Math.round(f.t / 1000 - pack.from), lab, +((f.gsm || 0) / 0.514444).toFixed(0), +(VR / 0.514444).toFixed(0)); }
  if (pv && pv.ground && !D.ground && near) P.lo = P.lot = td;
  if (D.ground) { P.lo = null; P.pl = 0; }
  if (P.lo != null && !D.ground && td - P.lo < 25000 && agl < 200) { if (D.vs / 0.3048 * 60 < 100) { P.pl = (P.pl || 0) + 1 / HZ; if (P.pl > 3) { const rep = R0 && R0.a !== R0.b && !R0.a.ground && !R0.b.ground && ((aglOf(R0.a) < 100 && aglOf(R0.b) < 100 && Math.abs(R0.b.y - R0.a.y) < 6) || R0.b.y < R0.a.y - 3);
    if (rep) PL.liftoff_plateau_reported++; else { PL.liftoff_plateau_frames++; if (s1) r4Log('liftoff_plateau', t, lab, Math.round(agl), Math.round(D.vs / 0.3048 * 60), tr.phase, tr._tgtMode || ''); } } } }
  // E5 labels
  { const q = at(2.0); if (tr.phase === 'takeoff_roll' && D.ground && D.gs < 0.5 * VR && q && D.gs - q[1] < 0.5) { P.ts = (P.ts || 0) + 1 / HZ; if (P.ts > 0.5) { PL.label_takeoff_slow++; if (s1) r4Log('label_takeoff_slow', t, lab, Math.round(kt), tr._tgtMode || ''); } } else P.ts = 0; }
  { const q = at(1.0); if (tr.phase === 'line_up' && D.ground && kt > 5 && q && D.gs - q[1] > 0.5) { PL.label_lineup_rolling++; if (s1) r4Log('label_lineup_rolling', t, lab, Math.round(kt), tr._tgtMode || ''); } }
  const rwyL = tr.phaseInfo && tr.phaseInfo.rwy, E = rwyL ? rwyEnd(rwyL) : null;
  if (s1 && !D.ground && E && ['initial_climb', 'upwind'].includes(tr.phase)) { const [, ac] = axOf(E.r, D.x, D.z), dp = angDiff(D.hdg, hdgOf(E.r, E.sgn));
    if (dp > 60 || Math.abs(ac) > 800) { PL.label_climbout_leg++; r4Log('label_climbout_leg', t, lab, tr.phase, rwyL, Math.round(dp), Math.round(ac), Math.round(agl)); } }
  if (s1 && D.ground && kt > 10 && E && ['takeoff_roll', 'landing_roll', 'touch_and_go', 'stop_and_go', 'runway_taxi', 'line_up'].includes(tr.phase)) { const dp = angDiff(D.hdg, hdgOf(E.r, E.sgn)), U = rwyUnder(D.x, D.z, 3);
    if (dp > 90 || (U && U !== E.r)) { PL.label_runway_end++; r4Log('label_runway_end', t, lab, tr.phase, rwyL, Math.round(dp), U ? U.id : '-'); } }
  // E6 rest
  if (ok1 && D.ground && pv.ground && tr.restPose && pv.rest && D.gs < 0.3 && pv.gs < 0.3 && Math.hypot(tr.restPose.x - pv.rest[0], tr.restPose.z - pv.rest[1]) < 3) {
    const dp = Math.hypot(D.x - pv.x, D.z - pv.z), dh = angDiff(D.hdg, pv.hdg);
    // (a pivot TOWARD an observed true heading of the rest pose, without moving, is the data turning it: INFO)
    // (and a body still on its way to the target - > 0.5 m from it, the target moved by a fix beyond the position error - arriving)
    // (round 4 iteration 2, F3: the pivot turns about a braked main wheel, so the reference point moves track / 2 x the turn per frame)
    const dpPiv = 0.02 + ((tr.dims && tr.dims.track) || 2.4) / 2 * dh * D2Rh;
    const obsTurn = tr.restPose.hdgReal && tr.restPose.hdg != null && dp <= Math.max(0.05, dpPiv) && angDiff(D.hdg, tr.restPose.hdg) < angDiff(pv.hdg, tr.restPose.hdg);
    const tx = tr.restPose.x + (tr.physOff ? tr.physOff[0] : 0), tz = tr.restPose.z + (tr.physOff ? tr.physOff[1] : 0), dNow = Math.hypot(tx - D.x, tz - D.z), arriving = dNow > 3 || (dNow > 0.15 && dNow < (P.rd ?? 1e9) - 0.005); P.rd = dNow;
    // (and a pivot toward the heading of a PLANNED wait - the turn a take-off plan schedules before it taxis off or at its line-up -
    // is the plan's manoeuvre: INFO rest_turn_planned)
    // (round 4 iteration 3, F10: and the planned pivot dwell of a taxi profile - its start pivot or a turn-around, mode route / chord)
    // (round 7 iteration 2: and the slow turn before it moves off, ctl.preT)
    const planTurn = (tr.ctl && tr.ctl.preT && dp <= Math.max(0.05, dpPiv)) || tr.restPose.planned && tr.restPose.hdg != null && /:wait$|^(route|chord|late|gg:creep)$|:prof$/.test(tr._tgtMode || '') && dp <= Math.max(0.05, dpPiv) && angDiff(D.hdg, tr.restPose.hdg) < angDiff(pv.hdg, tr.restPose.hdg);
    if (obsTurn && dh > 0.3) PL.rest_turn_observed = (PL.rest_turn_observed || 0) + 1;
    else if (planTurn && dh > 0.3) PL.rest_turn_planned = (PL.rest_turn_planned || 0) + 1;
    else if (arriving) PL.rest_arriving = (PL.rest_arriving || 0) + 1;
    else if (dp > 0.02 || dh > 0.3) { PL.rest_pose_change_frames++; if (!P.rlg || td - P.rlg > 1000) { P.rlg = td; r4Log('rest_pose_change', t, lab, tr.phase, +dp.toFixed(3), +dh.toFixed(2), tr._tgtMode || ''); } } }
  // (round 4 iteration 2, F1: at any speed - 'Lined up 10L/28R' was shown at 10.5 kt 90 deg off the runway)
  if (s1 && tr.phase === 'line_up' && D.ground) { const U = rwyUnder(D.x, D.z, 3) || (site.runways || [])[0]; const d0 = Math.min(angDiff(D.hdg, hdgOf(U, 1)), angDiff(D.hdg, hdgOf(U, -1)));
    if (d0 > 30) { PL.label_lineup_misaligned++; r4Log('label_lineup_misaligned', t, lab, Math.round(d0)); } }
  if (s1 && tr.phase === 'hold_short' && D.ground && rwyUnder(D.x, D.z, 0)) { PL.label_hold_on_runway++; r4Log('label_hold_on_runway', t, lab, Math.round(D.x), Math.round(D.z)); }
  // E7 attitude
  if (ok1 && near && pv.ground && !D.ground) { PL.liftoffs_checked++; if (pitchD < 5) { PL.liftoff_pitch_low++; r4Log('liftoff_pitch_low', t, lab, +pitchD.toFixed(1), Math.round(kt), tr._tgtMode || ''); } }
  if (ok1 && near && !pv.ground && D.ground) { PL.touchdowns_checked++; if (pitchD < 2 || pitchD > 8) { PL.touchdown_pitch_bad++; r4Log('touchdown_pitch_bad', t, lab, +pitchD.toFixed(1), Math.round(kt), tr._tgtMode || ''); } }
  if (ok1 && Math.abs(pitchD - pv.pitch) > 0.6) { PL.pitch_rate_frames++; if (!P.prl || td - P.prl > 1000) { P.prl = td; r4Log('pitch_rate', t, lab, +pv.pitch.toFixed(1), +pitchD.toFixed(1), D.ground ? 'G' : 'A', tr._tgtMode || ''); } }
  if (s1 && !D.ground) { const vsf = D.vs / 0.3048 * 60;
    if (tr.phase === 'initial_climb' && vsf > 300 && agl < 1500 && pitchD < 4) { PL.pitch_phase_samples++; r4Log('pitch_phase', t, lab, tr.phase, +pitchD.toFixed(1), Math.round(vsf)); }
    if (tr.phase === 'final' && vsf < -300 && agl < 1000 && (pitchD < -5.5 || pitchD > 6)) { PL.pitch_phase_samples++; r4Log('pitch_phase', t, lab, tr.phase, +pitchD.toFixed(1), Math.round(vsf)); }
    const q = at(1.0), q2 = at(2.0); if (q && q2 && !q[2] && !q2[2]) { const w = (((D.hdg - q[3]) % 360 + 540) % 360 - 180) / Math.max(0.5, (td - q[0]) / 1000), w2 = (((q[3] - q2[3]) % 360 + 540) % 360 - 180) / Math.max(0.5, (q[0] - q2[0]) / 1000);
      if (Math.abs(w) > 2 && Math.abs(w - w2) < 2) { const bank = Math.atan(D.gs * w * D2Rh / 9.81) / D2Rh; if (Math.abs(bank - rollD) > 10 && Math.abs(rollD) < 34.5) { PL.roll_turn_samples++; r4Log('roll_turn', t, lab, +w.toFixed(1), +bank.toFixed(0), +rollD.toFixed(0)); } } } }
  if (ok1 && D.ground && pv.ground && pv.gs > 10 && pv.adv != null && pv.adv > 0.8 * pv.gs / HZ) { const adv = Math.hypot(D.x - pv.x, D.z - pv.z); if (adv < 0.2 * pv.gs / HZ) { PL.ground_stall_frames++; r4Log('ground_stall', t, lab, +adv.toFixed(3), +(pv.gs / HZ).toFixed(2), tr._tgtMode || ''); } }
  if (D.ground && kt >= 3 && kt <= 40) { const U = rwyUnder(D.x, D.z, 0); if (U) { const [, ac] = axOf(U, D.x, D.z), d1 = angDiff(D.hdg, hdgOf(U, 1)), d2 = angDiff(D.hdg, hdgOf(U, -1)), dd = Math.min(d1, d2), q = at(1.0);
    if (Math.abs(ac) < 3 && dd < 20 && q && D.gs - q[1] > 0.2 && dd > 2 && (tr.phase === 'takeoff_roll' || /rollR$/.test(tr._tgtMode || ''))) { PL.roll_start_yaw_frames++; if (!P.yl || td - P.yl > 1000) { P.yl = td; r4Log('roll_start_yaw', t, lab, +dd.toFixed(1), Math.round(kt), tr._tgtMode || ''); } } } }
  if (D.ground && /^(route|chord)$/.test(tr._tgtMode || '') && (tr._tgtV || 0) < 0.05 && R0 && R0.a !== R0.b && R0.a.ground && R0.b.ground && R0.gap > 8000 && (R0.a.gs || 0) >= 4 && (R0.b.gs || 0) >= 4) {
    P.hs = (P.hs || 0) + 1 / HZ; const chV = Math.hypot(R0.b.px - R0.a.px, R0.b.pz - R0.a.pz) / (R0.gap / 1000);
    if (P.hs > 3 && chV < 2.0) PL.taxi_hole_stop_short = (PL.taxi_hole_stop_short || 0) + 1;
    else if (P.hs > 3) { PL.taxi_hole_stop_frames++; if (s1) r4Log('taxi_hole_stop', t, lab, +P.hs.toFixed(0), +(R0.a.gs).toFixed(0), +(R0.b.gs).toFixed(0)); } } else P.hs = 0;
  if (s1 && tr.phase === 'overflight') { let a = OVF.get(tr.key); if (!a) OVF.set(tr.key, a = []); a.push(td); }
  if (s1 && R0) for (const f of [R0.a, R0.b]) if (f && (((f.st === 'R' || f.st === 'G') && f.r <= 1500) || (f.st === 'L' && f.h != null && f.h <= 300))) { const q = RWYT.get(tr.key); if (q == null || f.t < q) RWYT.set(tr.key, f.t); }
  if (s1 && D.ground) { const L0 = tr.phaseInfo && tr.phaseInfo.label, q = STILL.get(tr.key); if ((L0 === PHASES.taxi.label || L0 === PHASES.runway_taxi.label) && q && q.t0 != null && td - q.t0 > 3000) { PL.label_taxi_still++; if (!tr._lgT3) { tr._lgT3 = 1; r4Log('label_taxi_still', t, lab, Math.round((td - q.t0) / 1000)); } } }
  r4i2Frame(tr, D, td, t, s1, agl, kt, lab, P, R0, VR, near, rollD);
  P.prev = { t: td, x: D.x, z: D.z, hdg: D.hdg, gs: D.gs, ground: D.ground, alpha: D.alpha, pitch: pitchD, rest: tr.restPose ? [tr.restPose.x, tr.restPose.z] : null, adv: pv && td - pv.t < 150 ? Math.hypot(D.x - pv.x, D.z - pv.z) : null };
}
// ---- round 4 iteration 2 (docs/phase2_run.md section 11; findings F1-F12 of the recheck), fixed-wing, drawn, 10-Hz frames unless 'samples'
//   low_bank_frames        F1: airborne within 3 km of the ARP below 300 ft AGL, banked more than max(25 deg, 15 deg at 100 ft rising linearly to
//                          35 deg at 300 ft) (+ 0.5 deg), on PLANNED motion (take-off / landing / touch-and-go plans and continuations; a 35-deg turn through
//                          180 deg at 29-49 ft over the grass) - the engine's climb-out rule (traffic.js bankLimAt); curves between two reported
//                          fixes (aa:geo, the low-pass retiming aa:low): INFO low_bank_data_frames; INFO low_bank_400_frames: planned, > 15.5
//                          deg below 400 ft (the recheck's suggested limit, which also rejects ordinary 20-30-deg crosswind turns at 300 ft)
//   pivot_in_place         F3, events: the body turns by more than 30 deg on the ground while its reference point moves less than min(0.5 m,
//                          0.2 x its main-gear track) - an aircraft turns about a braked main wheel, never about its own centre (bodies turned
//                          90-174 deg with 0.00 m of movement); helicopters excluded
//   ground_slow_fast_roll  F5: on the ground at >= 0.75 VR for more than 12 s in a row on PLANNED motion (a reconstructed touch-and-go rolled
//                          22 s at a constant 0.88 VR, just under the 0.9-VR gate); reported (INFO) when both bracketing reports are ground
//                          fixes at >= 0.75 VR or the body follows ground fixes (gg:*)
//   label_flicker          F7: a label (any, the runway events take-off / landing roll, touch-and-go excluded) shown for less than 1 s between
//                          two others; and 'Parked' -> 'Stopped' / 'Taxiing' without the body moving (> 0.3 m)
//   label_final_arriving   F6, samples: 'Arriving' / 'Overflight' on a body lined up with an HWD runway's final (<= 15 deg, <= 100 m beside
//                          the extended centreline, 0.5-5 km before the threshold), descending, below 2,000 ft AGL - it is 'Final'
const PIV = new Map(), LBL = new Map();
function r4i2Frame(tr, D, td, t, s1, agl, kt, lab, P, R0, VR, near, rollD) {
  const SP = traffic.spd(tr);
  if (!D.ground && near && agl < 300) { const lim = Math.max(25, 15 + 20 * Math.min(1, Math.max(0, (agl - 100) / 200))), recon = /^(plan|xplan|cont):/.test(tr._tgtMode || '');
    // (round 4 iteration 3: a FORCED take-off plan - an aircraft already rolling on a runway, drawn with the least implausible climb-out
    // instead of being hidden, F2 - is INFO low_bank_forced_frames: its excess over the limits is the plan's design, logged as low_bank_forced)
    if (Math.abs(rollD) > lim + 0.5) { if (recon && tr._tgtForced) { PL.low_bank_forced_frames = (PL.low_bank_forced_frames || 0) + 1; if (s1) r4Log('low_bank_forced', t, lab, Math.round(agl), Math.round(rollD), tr.phase, tr._tgtMode || ''); }
      else if (recon) { PL.low_bank_frames++; if (s1) r4Log('low_bank', t, lab, Math.round(agl), Math.round(rollD), tr.phase, tr._tgtMode || ''); } else PL.low_bank_data_frames = (PL.low_bank_data_frames || 0) + 1; }
    if (recon && agl < 400 && Math.abs(rollD) > 15.5) PL.low_bank_400_frames = (PL.low_bank_400_frames || 0) + 1; }
  // pivots: an anchor pose and the unwrapped heading turned since; the anchor moves on once the body has moved more than the limit
  { let q = PIV.get(tr.key); const lim = Math.min(0.5, 0.2 * ((tr.dims && tr.dims.track) || 2.4));
    if (!D.ground || !(D.alpha > 0.99) || tr.inHangarRest) { PIV.delete(tr.key); }
    else { if (!q) PIV.set(tr.key, q = { x: D.x, z: D.z, h: D.hdg, turn: 0, t0: td });
      else { const dh = ((D.hdg - q.h) % 360 + 540) % 360 - 180; q.turn += dh; q.h = D.hdg;
        if (Math.hypot(D.x - q.x, D.z - q.z) > lim) { q.x = D.x; q.z = D.z; q.turn = 0; q.t0 = td; }
        else if (Math.abs(q.turn) > 30) { PL.pivot_in_place++; r4Log('pivot_in_place', t, lab, Math.round(q.turn), +((td - q.t0) / 1000).toFixed(1), +Math.hypot(D.x - q.x, D.z - q.z).toFixed(2), tr.phase, tr._tgtMode || ''); q.x = D.x; q.z = D.z; q.turn = 0; q.t0 = td; } } } }
  // long roll above 0.75 VR
  // (a body following ground fixes - gg:* fix-to-fix, the data's own roll-out - is INFO with the reported ones)
  // (round 4 iteration 3: the 12 s count the PLANNED frames of the run only - a run of 6 s of observed roll fixes at 47-48 kt between a planned
  // re-acceleration and a planned lift-off was counted as 16 s of planned motion)
  if (D.ground && D.gs >= 0.75 * VR) { if (P.fr75 == null) { P.fr75 = td; P.fr75p = 0; } const rep = (R0 && R0.a !== R0.b && R0.a.ground && R0.b.ground && (R0.a.gsm || 0) >= 0.75 * VR && (R0.b.gsm || 0) >= 0.75 * VR) || !/^(plan|xplan|cont):/.test(tr._tgtMode || '');
    if (!rep) P.fr75p += DT * 1000;
    if (td - P.fr75 > 12000) { if (rep || P.fr75p <= 12000) PL.ground_slow_fast_roll_reported = (PL.ground_slow_fast_roll_reported || 0) + 1; else { PL.ground_slow_fast_roll++; if (s1) r4Log('ground_slow_fast_roll', t, lab, Math.round(kt), +((td - P.fr75) / 1000).toFixed(0), tr.phase, tr._tgtMode || ''); } } } else P.fr75 = null;
  // label runs (the label text the UI shows)
  { const L0 = phaseLabel(tr, td); let q = LBL.get(tr.key); if (!q) LBL.set(tr.key, q = { cur: L0, t0: td, prev: null, x: D.x, z: D.z, ph: tr.phase });
    if (L0 !== q.cur) { const dur = td - q.t0, ev = /^(Take-off roll|Landing roll|Touch-and-go|Stop-and-go)/.test(q.cur), base = (x) => x.replace(/ \(provisional\)/, '');
      // (a change of the '(provisional)' mark alone - the drawn state's label handing over to the fix label - is INFO label_provisional_flips)
      if (q.prev != null && dur < 1000 && !ev) { if (base(q.prev) === base(q.cur) || base(q.cur) === base(L0)) PL.label_provisional_flips = (PL.label_provisional_flips || 0) + 1; else { PL.label_flicker++; r4Log('label_flicker', t, lab, q.prev, q.cur, +(dur / 1000).toFixed(1), L0); } }
      if (q.ph === 'parked' && (tr.phase === 'taxi' || tr.phase === 'runway_taxi') && Math.hypot(D.x - q.x, D.z - q.z) < 0.3 && !tr.stale) { PL.label_flicker++; r4Log('label_parked_stopped', t, lab, q.cur, L0); }
      q.prev = q.cur; q.cur = L0; q.t0 = td; q.x = D.x; q.z = D.z; q.ph = tr.phase; } }
  if (s1 && !D.ground && (tr.phase === 'arriving' || tr.phase === 'overflight') && agl < 2000 && D.vs < -0.5) for (const r of site.runways || []) for (const sg of [1, -1]) {
    const px = D.x - r.origin[0], pz = D.z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1], before = ((sg > 0 ? 0 : r.length) - al) * sg;
    if (before >= 500 && before <= 5000 && Math.abs(ac) <= 100 && angDiff(D.hdg, hdgOf(r, sg)) <= 15) { PL.label_final_arriving++; r4Log('label_final_arriving', t, lab, tr.phase, Math.round(before), Math.round(ac), Math.round(agl)); }
  }
}
// ---- round 4 iteration 3 (docs/phase2_run.md section 12; recheck findings F1-F10), fixed-wing, 10-Hz frames:
//   roll_yaw_rate_frames        F1: on the ground on a runway (its rectangle + 3 m), faster than 30 kt in both frames, the drawn heading
//                               turning faster than 3 deg/s over the last 0.3 s (case P's landing roll yawed 301.3 -> 298.3 -> 302.2 deg
//                               at 50 kt, up to 12.6 deg/s)
//   roll_speed_mismatch_frames  F1: the same bodies, the drawn position's speed over the last 0.3 s differing from the shown speed (disp.gs,
//                               mean of the two frames) by more than 3 kt (case P: the body moved at 37-52 kt while showing 50-51 kt)
//   hard_stops_fade             F2: a body drawn (alpha > 0.5) on the ground faster than 20 kt whose drawn speed falls below 2 kt within 2 s
//                               whatever its alpha (the hidden take-off fallback 'wait' stopped a rolling single from 47 to 0 kt in 0.2 s
//                               while it faded out); counted with hard_stops in the gate
//   hidden_rolling              F2: a body drawn on the ground faster than 20 kt that is faded out (alpha 1 -> 0) by a HIDDEN target (a hidden
//                               plan / segment - not a re-placement, a hangar or the end of the view): an aircraft rolling on a runway
//                               vanished mid-runway for 47 s
//   liftoff_pitch_dip           F5: within 3 s after a drawn lift-off at HWD, the pitch more than 1.5 deg below its highest value since the
//                               lift-off (case S: 8.2 -> 5.4 deg at 0-1 ft)
//   label_landing_roll_rotating F6: 'Landing roll' shown on a body on the ground that is accelerating (> 0.3 m/s over 1 s) with the nose up
//                               (> 2 deg): a rotation for a take-off
//   off_pavement_moving_frames  F8: a moving (> 0.5 m/s) fixed-wing ground body with a wheel off pavement, in ANY target mode (grass_route_frames
//                               counts only route mode; a planned taxi out of a run-up area crossed grass at 9 kt); the target mode is logged
//   low_bank_landing_frames     F9: a PLANNED landing / approach body (xplan / plan landing or touch-and-go approach) below 200 ft AGL banked
//                               more than 15 deg (+ 0.5): a reconstructed final at 26 deg bank at 73 ft
// The limits are design values [inf].
// ---- round 5 (docs/phase2_run.md section 13; the recheck's open findings R1-R10, items V1-V7), fixed-wing, drawn, 10-Hz frames:
//   postland_toflaps_frames      V1: on the ground after a drawn landing roll with no departure since (no line-up, take-off / touch-and-go /
//                                stop-and-go roll, run-up, take-off plan target, flight, parking or hangar), the engine's flap target
//                                (disp.flapsT) at the take-off setting; postland_toflaps_view_frames: the same for the detailed models' rule
//                                (js/live/aircraft.js flapRuleOf, run here per track with its drive latch) giving the take-off setting
//   low_roll_rate_frames         V2: airborne within 3 km of the ARP below 200 ft AGL, the drawn bank changing faster than 5 deg/s over 0.3 s
//                                (wing rock: an unforced roll). INFO low_roll_rate_turn_frames: the same where the engine's bank was catching
//                                up with the coordinated bank of the body's own turn (disp.rollCatch: the drawn path turns harder than a
//                                5-deg/s roll can follow, and the bank may not lag it by more than 8 deg - roll_turn_samples)
//   taxi_speed_mismatch_frames   V3: on the ground within 3 km, shown speed 2-30 kt in both frames 0.3 s apart, the drawn position's speed
//                                differing from the mean shown speed by more than 1.5 kt (fix-following taxi stutter)
//   label_lowpass_after_liftoff  V4: 'Low pass' or 'Final' within 30 s after a drawn lift-off from a roll (>= 0.6 VR) while the body climbs or
//                                descends slower than 300 ft/min
//   forced_low_bank_frames       V6: a FORCED take-off plan (o.forced) airborne below 300 ft banked more than 20 deg (+ 0.5)
//   forced_speed_drop_frames     V6: a forced plan's airborne speed falling by > 0.5 kt over 1 s before its join (the speed only rises)
//   handover_rate_frames         V2 / V6: in the first 6 s after a take-off plan hands over to fix-following in the air, the drawn speed
//                                changing faster than 1.2 m/s2 or the vertical speed faster than 1.5 m/s2 (over 1 s) AND more than 0.3 m/s2
//                                faster than the unblended fix-following target over the same second (handover_rate_raw_frames, printed
//                                with the round-5 log, counts the drawn rate alone: a climb whose reports change faster is the data)
// The limits are design values [inf].
const R5 = new Map(), FLAPSET = { PC12: [0, 15, 30, 40], SF50: [0, 15, 39] };
const r5Log = (...a) => { if (PL.r5Log.length < 900) PL.r5Log.push(a); };
function r5Frame(tr, D, td, t, s1, agl, kt, lab) {
  const P = R5.get(tr.key) || { h: [], S: {}, prev: null }; R5.set(tr.key, P);
  const H = P.h; H.push([td, D.gs, D.ground, D.x, D.z, D.alpha, (D.roll || 0) * 180 / Math.PI, D.vs || 0, tr._tgtMode || '', !!D.rollCatch]); while (H.length && H[0][0] < td - 6100) H.shift();
  const at = (s) => { for (let k = H.length - 1; k >= 0; k--) if (H[k][0] <= td - s * 1000 + 1) return H[k]; return null; };
  const near = Math.hypot(D.x, D.z) < 3000, mode = tr._tgtMode || '', ph = tr.phase;
  // V1 (the state of the previous frame: the engine sets its flap target before the frame's label; a landing roll / touch-and-go roll keeps
  // whatever configuration the approach had - on a 3-setting type the approach setting is the take-off one - so those two labels and runway
  // taxi are not counted for the view rule, whose arrival branch keeps the previous setting there)
  const post0 = !!P.post;
  if (D.ground && ph === 'landing_roll') P.post = true;
  // (round 7: or it has stood still for 5 min, less 2 s for the two speeds' thresholds - the engine's own rule for a new start, traffic.js _postLand; an aircraft that holds short after its landing now does stand still)
  if (D.gs < 0.3) { if (P.stT == null) P.stT = td; if (td - P.stT > 298000) P.post = false; } else P.stT = null;
  if (!D.ground || ['line_up', 'takeoff_roll', 'runup', 'touch_and_go', 'stop_and_go', 'parked', 'hangared'].includes(ph) || /^x?plan:takeoff/.test(mode)) P.post = false;
  const set = FLAPSET[tr.dims && tr.dims.type] || FLAPSET[tr.info.icao] || [0, 15, 30];
  const fv = flapRuleOf(set, P.prev, D, D.ground ? 0 : agl * 0.3048, ph, P.S, tr); P.prev = fv;
  if (post0 && P.post && D.ground && D.alpha > 0.02) {
    if (Math.abs((D.flapsT ?? -1) - 0.4) < 1e-6) { PL.postland_toflaps_frames++; if (s1) r5Log('postland_toflaps', t, lab, ph, mode); }
    if (Math.abs(fv - set[1]) < 1e-6 && ph !== 'landing_roll' && ph !== 'runway_taxi') { PL.postland_toflaps_view_frames++; if (s1) r5Log('postland_toflaps_view', t, lab, ph, mode); } }
  const q3 = at(0.3);
  if (q3 && td - q3[0] < 400 && q3[5] > 0.99 && D.alpha > 0.99) { const dt = (td - q3[0]) / 1000;
    // V2
    if (!D.ground && !q3[2] && near && agl < 200) { const rr = Math.abs((D.roll || 0) * 180 / Math.PI - q3[6]) / dt; if (rr > 5.05) { const forced = H.some(q => q[0] >= q3[0] && q[9]);
        if (forced) PL.low_roll_rate_turn_frames++;
        else { PL.low_roll_rate_frames++; if (!P.rr || td - P.rr > 1000) { P.rr = td; r5Log('low_roll_rate', t, lab, +rr.toFixed(1), Math.round(agl), mode); } } } }
    // V3
    if (D.ground && q3[2] && near && kt > 2 && kt < 30 && q3[1] > 2 * 0.514444 && q3[1] < 30 * 0.514444) { const vp = Math.hypot(D.x - q3[3], D.z - q3[4]) / dt, vs = 0.5 * (D.gs + q3[1]);
      if (Math.abs(vp - vs) > 1.5 * 0.514444) { PL.taxi_speed_mismatch_frames++; if (!P.tm || td - P.tm > 1000) { P.tm = td; r5Log('taxi_speed_mismatch', t, lab, +(vp / 0.514444).toFixed(1), +(vs / 0.514444).toFixed(1), ph, mode); } } } }
  // V4
  const pv = H.length > 1 ? H[H.length - 2] : null;
  if (pv && pv[2] && !D.ground && near && pv[1] >= 0.6 * traffic.spd(tr).vr) P.lo = td;
  if (D.ground) P.lo = P.lo != null && td - P.lo < 1000 ? P.lo : null;
  if (P.lo != null && !D.ground && td - P.lo <= 30000 && (D.vs || 0) > -300 * 0.3048 / 60 && (ph === 'low_pass' || ph === 'final')) { PL.label_lowpass_after_liftoff++; if (s1) r5Log('label_lowpass_after_liftoff', t, lab, ph, +((td - P.lo) / 1000).toFixed(1), Math.round((D.vs || 0) / 0.3048 * 60), mode); }
  // V6
  if (tr._tgtForced && !D.ground && D.alpha > 0.5) {
    if (agl < 300 && Math.abs((D.roll || 0) * 180 / Math.PI) > 20.5) { PL.forced_low_bank_frames++; if (s1) r5Log('forced_low_bank', t, lab, +((D.roll || 0) * 180 / Math.PI).toFixed(0), Math.round(agl), mode); }
    const q1 = at(1.0); if (q1 && !q1[2] && /^x?plan:takeoff/.test(q1[8]) && D.gs < q1[1] - 0.5 * 0.514444) { PL.forced_speed_drop_frames++; if (s1) r5Log('forced_speed_drop', t, lab, +(q1[1] / 0.514444).toFixed(1), +kt.toFixed(1), Math.round(agl), mode); } }
  // V2 / V6 hand-over
  if (pv && !D.ground && !pv[2] && /^x?plan:takeoff[^:]*:air/.test(pv[8]) && !/^x?plan:/.test(mode)) P.ho = td;
  if (P.ho != null && (D.ground || td - P.ho > 6000)) P.ho = null;
  if (P.ho != null && D.alpha > 0.99) { const q1 = at(1.0); if (q1 && !q1[2] && q1[5] > 0.99) { const dv = Math.abs(D.gs - q1[1]), dvs = Math.abs((D.vs || 0) - q1[7]);
      if (dv > 1.2 || dvs > 1.5) { PL.handover_rate_raw_frames++;
        // the fix-following target's OWN rates over the same second (no plan, no blend): a climb whose reports change speed / vertical
        // speed faster than the limit is the data, not the hand-over; counted only where the drawn rate exceeds the data's by > 0.3
        // (from the target's POSITIONS, differenced over 0.2 s: the vertical Hermite's vy field is the linear blend of its end slopes, not its
        // derivative - an altitude step in the fixes moved the target 100 ft in 1.4 s at a vy of 4.9 m/s, and the gate blamed the hand-over)
        // (target0: the target without the hand-over blend; an engine without it - the iteration-3 one, measured as the 'before' - has target)
        const tg = (tq) => (traffic.target0 || traffic.target).call(traffic, tr, tq, tq <= P.ho ? { peek: true } : { peek: true, noX: true });
        const vel = (tq) => { const A1 = tg(tq), A0 = tg(tq - 200), Ax = { x: A1.x, z: A1.z, y: A1.y }; return [Math.hypot(Ax.x - A0.x, Ax.z - A0.z) / 0.2, (Ax.y - A0.y) / 0.2]; };
        const VA = vel(td), VB = vel(td - 1000);
        const rv = Math.abs(VA[0] - VB[0]), rvs = Math.abs(VA[1] - VB[1]);
        if ((dv > 1.2 && dv > rv + 0.3) || (dvs > 1.5 && dvs > rvs + 0.3)) { PL.handover_rate_frames++; if (s1) r5Log('handover_rate', t, lab, +dv.toFixed(2), +rv.toFixed(2), +dvs.toFixed(2), +rvs.toFixed(2), Math.round(agl), mode); } } } }
}
// ---- round 5 iteration 2 (docs/phase2_run.md section 14; the recheck's findings G3-G5), fixed-wing, drawn (alpha > 0.99), 10-Hz frames:
//   bank_rock_episodes      G3: airborne within 4.5 km of the ARP, at any height: the drawn bank swinging >= 4 deg one way and >= 4 deg back,
//                           each swing within 1.5 s (three consecutive extrema of the bank, 1-deg hysteresis) - wing rock; a roll into or out of
//                           a turn, however fast, is one swing and is not counted
//   forced_roll_acc_frames  G4: a FORCED take-off plan (o.forced) on the ground faster than 30 kt, the drawn speed rising faster over 1 s than the
//                           type's roll limit (traffic.js rollLimOf: the class limit capped by the FAA ACD MTOW) + 0.1 m/s2
//   ground_decel_frames     G5: on the ground within 4.5 km (both frames), the drawn speed (or the speed of the drawn position along the
//                           heading, where the shown speed is >= 1 m/s) falling by more than 3.5 m/s2 (+ 0.1) over 0.3 s - a jolt at a mode
//                           hand-over (plan -> fixes, landing roll -> runway taxi, fix-following -> route) or a dead stop - unless the target
//                           itself brakes as hard and smoothly, within the engine's own roll braking limit (<= LIM.rollDec 3.5 + 0.1 m/s2;
//                           round 5 iteration 3, G2: it was <= 6 m/s2, which excused bodies copying a target that brakes harder than the
//                           engine allows): INFO ground_decel_plan_frames (a planned roll-out's or the data's own braking, not a hand-over)
// The limits are design values [inf].
const R5I2 = new Map();
const r5i2Log = (...a) => { if (PL.r5i2Log.length < 900) PL.r5i2Log.push(a); };
function r5i2Frame(tr, D, td, t, s1, agl, kt, lab) {
  const P = R5I2.get(tr.key) || { h: [], ext: [], dir: 0, cand: null }; R5I2.set(tr.key, P);
  const ok = D.alpha > 0.99 && Math.hypot(D.x, D.z) < 4500, rollD = (D.roll || 0) * 180 / Math.PI;
  const H = P.h; if (H.length && (td - H[H.length - 1][0] > 250 || !ok)) H.length = 0;
  if (ok) H.push([td, D.gs, D.ground, D.x, D.z, D.hdg, tr._tgtMode || '', !!tr._tgtForced, tr._tgtV || 0]); while (H.length && H[0][0] < td - 1100) H.shift();
  const at = (sec) => { for (let k = H.length - 1; k >= 0; k--) if (H[k][0] <= td - sec * 1000 + 1) return H[k]; return null; };
  // G3: bank extrema (reset on the ground / hidden)
  if (!ok || D.ground) { P.ext = []; P.dir = 0; P.cand = null; }
  else { const c = P.cand; let conf = false;
    // (the running extreme in the current direction; a move of >= 1 deg back from it confirms it as an extremum - from the start, the first
    // move of >= 1 deg sets the direction and confirms the start)
    if (!c) P.cand = [td, rollD];
    else if (P.dir === 0) { if (Math.abs(rollD - c[1]) >= 1.0) { P.dir = rollD > c[1] ? 1 : -1; conf = true; } }
    else if (P.dir > 0) { if (rollD > c[1]) P.cand = [td, rollD]; else if (c[1] - rollD >= 1.0) { P.dir = -1; conf = true; } }
    else { if (rollD < c[1]) P.cand = [td, rollD]; else if (rollD - c[1] >= 1.0) { P.dir = 1; conf = true; } }
    if (conf) { P.ext.push(c); P.cand = [td, rollD]; if (P.ext.length > 3) P.ext.shift();
      const E = P.ext; if (E.length === 3 && Math.abs(E[1][1] - E[0][1]) >= 4 && Math.abs(E[2][1] - E[1][1]) >= 4 && E[1][0] - E[0][0] <= 1500 && E[2][0] - E[1][0] <= 1500) {
        PL.bank_rock_episodes++; r5i2Log('bank_rock', t, lab, +E[0][1].toFixed(1), +E[1][1].toFixed(1), +E[2][1].toFixed(1), Math.round(agl), tr._tgtMode || ''); P.ext = [E[2]]; } } }
  if (!ok) return;
  // G4
  if (D.ground && tr._tgtForced && kt > 30) { const q = at(1.0); if (q && q[2] && td - q[0] < 1200) { const acc = (D.gs - q[1]) / ((td - q[0]) / 1000), lim = rollLimOf(tr.dims);
      if (acc > lim + 0.1) { PL.forced_roll_acc_frames++; if (!P.fr || td - P.fr > 1000) { P.fr = td; r5i2Log('forced_roll_acc', t, lab, +acc.toFixed(2), +lim.toFixed(2), +kt.toFixed(0), tr._tgtMode || ''); } } } }
  // G5
  const q3 = at(0.3), q6 = at(0.6);
  if (D.ground && q3 && q3[2] && td - q3[0] < 400) { const dt = (td - q3[0]) / 1000, dv = (q3[1] - D.gs) / dt;
    // (the position's speed along the heading only while the shown speed is >= 1 m/s in both frames: a wheel pivot at walking speed moves the
    // reference point and is not a speed)
    let dp = 0; if (q6 && q6[2] && q3[0] - q6[0] < 400 && q3[0] > q6[0] && q3[1] >= 1 && q6[1] >= 1) { const h = D.hdg * Math.PI / 180, ux = Math.sin(h), uz = -Math.cos(h);
      const v1 = ((q3[3] - q6[3]) * ux + (q3[4] - q6[4]) * uz) / ((q3[0] - q6[0]) / 1000), v2 = ((D.x - q3[3]) * ux + (D.z - q3[4]) * uz) / dt; if (v1 > 0.5) dp = (v1 - Math.max(0, v2)) / dt; }
    // (3.5 + 0.1: LIM.rollDec is 3.5 and a body braking at it reads 3.5x over 0.3 s; the target's own braking - a planned roll-out or the
    // data, <= 3.6 m/s2 (round 5 iteration 3, G2: was 6) and as hard as the body's - is INFO ground_decel_plan_frames; harder than the target,
    // harder than 3.6, or a target that steps, counts)
    const bd = Math.max(dv, dp);
    if (bd > 3.6) { const tdec = (q3[8] - (tr._tgtV || 0)) / dt;
      if (tdec >= bd - 0.5 && tdec <= 3.6) PL.ground_decel_plan_frames++;
      else { PL.ground_decel_frames++; if (!P.gd || td - P.gd > 1000) { P.gd = td; r5i2Log('ground_decel', t, lab, +dv.toFixed(1), +dp.toFixed(1), +tdec.toFixed(1), +(q3[1] / 0.514444).toFixed(1), +kt.toFixed(1), q3[6], tr._tgtMode || '', tr.phase); } } } }
}
// ---- round 5 iteration 3 (docs/phase2_run.md section 15; the recheck's findings G7 / G8), fixed-wing, drawn (alpha > 0.99), 10-Hz frames:
//   label_roll_backward       G8: a ground roll from a drawn touchdown (airborne the frame before) until the body is airborne again or slower than
//                             7.7 m/s: once 'Take-off roll' has been shown, 'Landing roll' or 'Touch-and-go' again (the label going backwards) -
//                             episodes; a reconstructed touch-and-go read 'Take-off roll' at its 61-kt touchdown, 'Landing roll' 2.5 s later, then
//                             'Take-off roll' again
//   route_runway_stop_frames  G7: on the ground within 4.5 km, the target a taxi route ('route' mode), the drawn speed below 0.5 m/s, the body's
//                             centre inside a runway's protected zone (nearer the centreline than the runway's holding position, taxigraph hold
//                             bars, TaxiNet.holdDist; along it +-30 m past its ends) - a route that stops or nearly stops on or just beside a runway
// The limits are design values [inf].
const R5I3 = new Map();
const r5i3Log = (...a) => { if (PL.r5i3Log.length < 900) PL.r5i3Log.push(a); };
function r5i3Frame(tr, D, td, t, s1, agl, kt, lab) {
  const P = R5I3.get(tr.key) || { air: null, ep: null }; R5I3.set(tr.key, P);
  const ok = D.alpha > 0.99 && Math.hypot(D.x, D.z) < 4500;
  if (!ok) { P.air = null; P.ep = null; return; }
  // G8
  if (D.ground && P.air === true) P.ep = { to: false, n: 0 };
  if (!D.ground || D.gs < 7.7) P.ep = null;
  if (P.ep) { const ph = tr.phase;
    if (ph === 'takeoff_roll') P.ep.to = true;
    else if (P.ep.to && (ph === 'landing_roll' || ph === 'touch_and_go')) { PL.label_roll_backward++; r5i3Log('label_roll_backward', t, lab, ph, +kt.toFixed(1), tr._tgtMode || ''); P.ep.to = false; } }
  P.air = !D.ground;
  // G7
  if (D.ground && (tr._tgtMode || '') === 'route' && D.gs < 0.5) {
    for (const r of site.runways || []) { const px = D.x - r.origin[0], pz = D.z - r.origin[1], al = px * r.dir[0] + pz * r.dir[1], ac = px * r.right[0] + pz * r.right[1];
      if (al >= -30 && al <= r.length + 30 && Math.abs(ac) < traffic.net.holdDist(r)) { PL.route_runway_stop_frames++; if (!P.rs || td - P.rs > 1000) { P.rs = td; r5i3Log('route_runway_stop', t, lab, +kt.toFixed(1), Math.round(Math.abs(ac)), r.id); } break; } } }
}
// ---- round 6 (docs/phase2_run.md section 16; the recheck's findings R0, R1, R4, R6), drawn (alpha > 0.99), within 4.5 km, 10-Hz frames:
//   ground_pos_step_frames  H1 (fixed-wing and helicopters): on the ground in both frames, the drawn position's step over the frame more than
//                           0.15 m off the step at the shown speed (the mean of both frames' D.gs x dt) - a body whose drawn position stops,
//                           jumps or crawls while its speed reads otherwise (a dead stop at a touchdown-hold release: 14.3 kt shown, 0 m moved;
//                           a fix-following taxi -> roll hand-over: 18 kt shown, 0.03-0.2 m moved per frame)
//   heli_ground_decel_frames H1: a helicopter on the ground in both frames, its drawn speed falling by more than 3.6 m/s2 over 0.3 s (the
//                           fixed-wing ground_decel_frames rule without its plan exemption: a hover-taxi at 18 kt stopping dead at a fix)
//   bank_reversal_episodes  H3 (fixed-wing): airborne, the drawn bank changing sign by >= 15 deg in total within 4 s - from a bank of >= 3 deg
//                           one way to >= 3 deg the other (video S's climbing-turn exit: -22 -> +21 -> 0 deg); one episode, then the window restarts
//   landing_roll_rise_any   H4 (fixed-wing): after a drawn touchdown (airborne the frame before), on the ground until airborne again or below
//                           7.7 m/s (or turned > 8 deg off the touchdown heading below 25 kt: it is leaving the roll), frames whose drawn speed is > 2 m/s above the roll's lowest so far, in any phase label - counted when the roll
//                           does NOT lift off again (a touch-and-go accelerates by design); added to landing_roll_speed_rise (which counts the
//                           'Landing roll' label only) for the frames that gate did not count
// The limits are design values [inf].
const R6 = new Map();
const r6Log = (...a) => { if (PL.r6Log.length < 900) PL.r6Log.push(a); };
function r6Frame(tr, D, td, t, s1, agl, kt, lab, fw) {
  const P = R6.get(tr.key) || { pv: null, h: [], bk: [], ep: null }; R6.set(tr.key, P);
  const ok = D.alpha > 0.99 && Math.hypot(D.x, D.z) < 4500, pv = P.pv;
  P.pv = ok ? { td, x: D.x, z: D.z, gs: D.gs, ground: D.ground } : null;
  if (!ok) { P.h.length = 0; P.bk.length = 0; P.ep = null; return; }
  // H1: position step against the shown speed
  if (pv && pv.ground && D.ground && td - pv.td > 50 && td - pv.td < 150) { const dtq = (td - pv.td) / 1000, step = Math.hypot(D.x - pv.x, D.z - pv.z), exp = 0.5 * (D.gs + pv.gs) * dtq;
    if (Math.abs(step - exp) > 0.15) { PL.ground_pos_step_frames++; if (!P.ps || td - P.ps > 1000) { P.ps = td; r6Log('ground_pos_step', t, lab, fw ? 'fw' : 'heli', +step.toFixed(2), +exp.toFixed(2), +kt.toFixed(1), tr._tgtMode || '', tr.phase); } } }
  // H1: helicopter ground deceleration
  const H = P.h; if (H.length && td - H[H.length - 1][0] > 250) H.length = 0;
  H.push([td, D.gs, D.ground]); while (H.length && H[0][0] < td - 400) H.shift();
  if (!fw && D.ground) { let q = null; for (let k = H.length - 1; k >= 0; k--) if (H[k][0] <= td - 299) { q = H[k]; break; }
    if (q && q[2] && td - q[0] < 400) { const dv = (q[1] - D.gs) / ((td - q[0]) / 1000); if (dv > 3.6) { PL.heli_ground_decel_frames++; if (!P.hd || td - P.hd > 1000) { P.hd = td; r6Log('heli_ground_decel', t, lab, +dv.toFixed(1), +(q[1] / 0.514444).toFixed(1), +kt.toFixed(1), tr._tgtMode || '', tr.phase); } } } }
  if (!fw) return;
  // H3: bank reversal
  const B = P.bk, rollD = (D.roll || 0) * 180 / Math.PI;
  if (D.ground) B.length = 0;
  else { if (B.length && td - B[B.length - 1][0] > 250) B.length = 0; B.push([td, rollD]); while (B.length && B[0][0] < td - 4000) B.shift();
    if (Math.abs(rollD) >= 3) for (const q of B) if (q[1] * rollD < 0 && Math.abs(q[1]) >= 3 && Math.abs(q[1] - rollD) >= 15) {
      PL.bank_reversal_episodes++; r6Log('bank_reversal', t, lab, +q[1].toFixed(1), +rollD.toFixed(1), +((td - q[0]) / 1000).toFixed(1), Math.round(agl), tr._tgtMode || ''); B.length = 0; B.push([td, rollD]); break; } }
  // H4: a speed rise after a drawn touchdown, any phase
  if (D.ground && pv && !pv.ground) P.ep = { vmin: D.gs, h0: D.hdg, n: 0, nLab: 0, t, mode: tr._tgtMode || '' };
  if (P.ep && !D.ground) P.ep = null;   // airborne again: a touch-and-go, the rise was its take-off roll
  if (P.ep && (D.gs < 7.7 || (D.gs < 12.9 && Math.abs(((D.hdg - P.ep.h0) % 360 + 540) % 360 - 180) > 8))) { if (P.ep.n > P.ep.nLab) { PL.landing_roll_rise_any += P.ep.n - P.ep.nLab; r6Log('landing_roll_rise', P.ep.t, lab, +(P.ep.vmin / 0.514444).toFixed(1), +(P.ep.vmax / 0.514444).toFixed(1), P.ep.n, P.ep.mode); } P.ep = null; }
  // (a rise the reports make themselves - one of the two fixes around the frame reports more than 2 m/s over the lowest and at least the drawn speed
  // - 1 m/s: a landed aircraft reported at 18 kt and 7 s later at 32-35 kt along the runway - is INFO landing_roll_rise_reported)
  if (P.ep) { P.ep.vmin = Math.min(P.ep.vmin, D.gs); const Rp = D.gs > P.ep.vmin + 2 ? repAt(tr, td) : null, vR = Rp ? Math.max((Rp.a && Rp.a.ground ? Rp.a.gs : 0) || 0, (Rp.b && Rp.b.ground ? Rp.b.gs : 0) || 0) * 0.514444 : 0;
    if (Rp && vR > P.ep.vmin + 2 && vR >= D.gs - 1) PL.landing_roll_rise_reported++;
    else if (D.gs > P.ep.vmin + 2) { P.ep.n++; P.ep.vmax = Math.max(P.ep.vmax || 0, D.gs); if (tr.phase === 'landing_roll') P.ep.nLab++; } }
}
// ---- round 6 iteration 2 (docs/phase2_run.md 16.9; the recheck's findings K3-K5), fixed-wing, drawn (alpha > 0.99), within 4.5 km, 10-Hz frames:
//   vs_reversal_episodes    K4: airborne, the drawn vertical speed going through zero from >= 300 ft/min one way to >= 300 ft/min the other, >= 1,300 ft/min
//                           in total, within 6 s - an aircraft that porpoises behind stepped altitude reports; one episode, then the window restarts
//   touchdown_sink_episodes K4: a drawn touchdown (airborne the frame before) whose greatest sink rate in the last 0.4 s was over 360 ft/min (6 ft/s) -
//                           a landing without a flare
//   handover_vs_episodes    K3: from 2 s before to 12 s after a take-off plan hands over to the fixes in the air, the drawn vertical speed spanning
//                           >= 1,000 ft/min - the climb-out's surplus climb rate carried on, then a dive back to the reports
//   liftoff_bank_episodes   K5: a drawn lift-off with more than 5 deg (+ 0.5) of bank below 60 ft within 30 s
// The limits are design values [inf].
const R6I2 = new Map();
const r6i2Log = (...a) => { if (PL.r6i2Log.length < 900) PL.r6i2Log.push(a); };
function r6i2Frame(tr, D, td, t, agl, lab) {
  const P = R6I2.get(tr.key) || { h: [], pg: null, ho: null, lo: null }; R6I2.set(tr.key, P); const FM = 60 / 0.3048;
  // (round 7, N4) beyond 4.5 km, as far as the app draws and lists aircraft, the vertical-speed reversals alone, counted apart (vs_reversal_far_episodes): one faulty ground report
  // 9 km out was planned as a landing there - a dive at -2,360 ft/min and a climb away again that no gate read
  if (!D.ground && D.alpha > 0.99 && tr.inView && Math.hypot(D.x, D.z) >= 4500) { const F = P.far || (P.far = []), v = (D.vs || 0) * FM; if (F.length && td - F[F.length - 1][0] > 250) F.length = 0; F.push([td, v]); while (F[0][0] < td - 6000) F.shift();
    if (Math.abs(v) >= 300) for (const q of F) if (q[1] * v < 0 && Math.abs(q[1]) >= 300 && Math.abs(q[1] - v) >= 1300) { PL.vs_reversal_far_episodes++; r7Log('vs_reversal_far', t, lab, Math.round(q[1]), Math.round(v), +((td - q[0]) / 1000).toFixed(1), Math.round(agl), tr._tgtMode || ''); F.length = 0; F.push([td, v]); break; } }
  const ok = D.alpha > 0.99 && Math.hypot(D.x, D.z) < 4500, mode = tr._tgtMode || '', H = P.h;
  if (H.length && (!ok || td - H[H.length - 1][0] > 250)) { H.length = 0; P.pg = null; P.ho = null; P.lo = null; }
  if (!ok) { P.pg = null; return; }
  const vs = (D.vs || 0) * FM;
  if (P.pg === false && D.ground) { PL.r6i2_touchdowns++; let mn = 0; for (const q of H) if (q[0] >= td - 450) mn = Math.min(mn, q[1]); if (mn < -360) { PL.touchdown_sink_episodes++; r6i2Log('touchdown_sink', t, lab, Math.round(mn), +((D.pitch || 0) * 180 / Math.PI).toFixed(1), mode); } }
  if (P.pg === true && !D.ground) { P.lo = { t: td, max: 0, at: 0 }; PL.r6i2_liftoffs++; }
  if (P.lo && (D.ground || agl >= 60 || td - P.lo.t > 30000)) { if (P.lo.max > 5.5) { PL.liftoff_bank_episodes++; r6i2Log('liftoff_bank', t, lab, +P.lo.max.toFixed(1), Math.round(P.lo.at), mode); } P.lo = null; }
  if (P.lo) { const b = Math.abs((D.roll || 0) * 180 / Math.PI); if (b > P.lo.max) { P.lo.max = b; P.lo.at = agl; } }
  if (D.ground) { H.length = 0; P.ho = null; }
  else {
    if (H.length && /^x?plan:takeoff[^:]*:air/.test(P.m || '') && !/^x?plan:/.test(mode)) { PL.r6i2_handovers++; let lo = vs, hi = vs; for (const q of H) if (q[0] >= td - 2000) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } P.ho = { t: td, lo, hi, n: 0 }; }
    H.push([td, vs]); while (H.length && H[0][0] < td - 6000) H.shift();
    if (P.ho) { P.ho.lo = Math.min(P.ho.lo, vs); P.ho.hi = Math.max(P.ho.hi, vs); if (P.ho.hi - P.ho.lo >= 1000 && !P.ho.n++) { PL.handover_vs_episodes++; r6i2Log('handover_vs', t, lab, Math.round(P.ho.lo), Math.round(P.ho.hi), Math.round(agl), mode); } if (td - P.ho.t > 12000) P.ho = null; }
    if (Math.abs(vs) >= 300) for (const q of H) if (q[1] * vs < 0 && Math.abs(q[1]) >= 300 && Math.abs(q[1] - vs) >= 1300) { PL.vs_reversal_episodes++; r6i2Log('vs_reversal', t, lab, Math.round(q[1]), Math.round(vs), +((td - q[0]) / 1000).toFixed(1), Math.round(agl), mode); H.length = 0; H.push([td, vs]); break; } }
  P.pg = D.ground; P.m = mode;
}
// ---- round 7 (docs/phase2_run.md section 17; findings N1-N3), fixed-wing, on the ground, drawn (alpha > 0.9), within 2.5 km, 10-Hz frames:
//   ground_wag_episodes     N1: the drawn nose swings >= 10 deg one way and >= 10 deg back, each within 4 s of the turn between them (extremes from 2 deg on count as turns of
//                           the swing). ground_wag_inferred / _reported (INFO): the target there is a reconstructed path (route, chord, plan) / follows the fixes
//   pirouette_episodes      N3: the drawn heading changes, summed, by >= 200 deg within 40 s inside a patch 15 m across - turning on the spot, also at a creep that
//                           pivot_in_place does not see; one episode per 40 s
// The limits are design values [inf].
const R7 = new Map(), wrapD = (d) => ((d % 360) + 540) % 360 - 180;
const r7Log = (...a) => { if (PL.r7Log.length < 900) PL.r7Log.push(a); };
function r7Frame(tr, D, td, t, lab) {
  const P = R7.get(tr.key) || { h: [], acc: 0, dir: 0, c: null, ext: [], pLast: -1e12 }; R7.set(tr.key, P); const H = P.h, mode = tr._tgtMode || '';
  if (!D.ground || !(D.alpha > 0.9) || Math.hypot(D.x, D.z) > 2500 || (H.length && td - H[H.length - 1].td > 250)) { H.length = 0; P.acc = 0; P.dir = 0; P.c = null; P.ext.length = 0; if (!D.ground || !(D.alpha > 0.9) || Math.hypot(D.x, D.z) > 2500) return; }
  if (H.length) P.acc += wrapD(D.hdg - H[H.length - 1].hdg);
  const q = { td, t, hdg: D.hdg, a: P.acc, x: D.x, z: D.z, gs: D.gs, mode, lab }; H.push(q); while (H[0].td < td - 40000) H.shift();
  // the turning points of the heading, 2 deg of hysteresis
  if (!P.c) P.c = q; else { const s = q.a - P.c.a; let e = null;
    if (!P.dir) { if (Math.abs(s) >= 2) { P.dir = Math.sign(s); P.ext.push(P.c); P.c = q; } }
    else if (s * P.dir >= 0) P.c = q; else if (Math.abs(s) >= 2) { e = P.c; P.dir = -P.dir; P.c = q; }
    if (e) { P.ext.push(e); if (P.ext.length > 6) P.ext.shift(); P.pend = { e, i: P.ext.length - 1 }; } }
  // a swing is judged 4 s after its turning point
  if (P.ext.length) { const e = P.ext.find(x => !x.done && td - x.td >= 4000); if (e) { e.done = true; let m1 = 0, m2 = 0, s1 = 0, s2 = 0;
      for (const r of H) { if (r.td < e.td - 4000 || r.td > e.td + 4000) continue; const d = r.a - e.a; if (r.td < e.td) { if (Math.abs(d) > m1) { m1 = Math.abs(d); s1 = Math.sign(d); } } else if (Math.abs(d) > m2) { m2 = Math.abs(d); s2 = Math.sign(d); } }
      if (Math.min(m1, m2) >= 10 && s1 === s2) { const inf = /^(route|chord|x?plan|cont|hold)/.test(e.mode); PL.ground_wag_episodes++; PL[inf ? 'ground_wag_inferred' : 'ground_wag_reported']++; r7Log('ground_wag', e.t, e.lab, Math.round(m1 * -s1), Math.round(m2 * s2), +(e.gs / 0.514444).toFixed(1), e.mode); } } }
  if (td - P.pLast > 40000) { let s = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = H.length - 1; k > 0; k--) { const r = H[k]; x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x); z0 = Math.min(z0, r.z); z1 = Math.max(z1, r.z); if (Math.hypot(x1 - x0, z1 - z0) > 15) break; s += Math.abs(wrapD(r.hdg - H[k - 1].hdg));
      if (s >= 200) { P.pLast = td; PL.pirouette_episodes++; r7Log('pirouette', t, lab, Math.round(s), +((td - H[k - 1].td) / 1000).toFixed(0), +Math.hypot(x1 - x0, z1 - z0).toFixed(0), mode); break; } } }
}
// ---- round 7 iteration 2 (docs/phase2_run.md 17.6; findings Q1, Q9), as r7Frame:
//   spot_turn_episodes      Q1: the drawn heading turns by >= 60 deg net in one go (>= 1.5 deg/s, pauses <= 1 s) while the reference point stays inside 5 m of where the turn began -
//                           unless it is turned slowly like by a tug or tow bar, <= 5.5 deg/s on average, which is INFO spot_turn_slow and must read so (next gate)
//   standing_turn_episodes  Q1: the drawn heading turns by >= 15 deg net in one go under a label that says the aircraft stands (Parked, Stopped, Holding short, Engine run-up, Lined up)
//   heli_hover_label_frames Q9: a helicopter above 100 ft AGL and 40 kt that reads 'Hover...'
const R72 = new Map(), STANDING = /^(Parked|Stopped|Holding short|Engine run-up|Lined up)/;
function r7i2Frame(tr, D, td, t, lab, label) {
  const P = R72.get(tr.key) || {}; R72.set(tr.key, P); const on = D.ground && D.alpha > 0.9 && Math.hypot(D.x, D.z) <= 2500, d = P.td != null && td - P.td <= 250 ? wrapD(D.hdg - P.hdg) : null, w = d != null ? Math.abs(d) / Math.max(0.01, (td - P.td) / 1000) : 0;
  const end = () => { const E = P.E; P.E = null; if (!E || Math.abs(E.net) < 60) return; const dt = Math.max(0.1, (E.last - E.t0) / 1000), r = Math.abs(E.net) / dt;
    if (r <= 5.5) PL.spot_turn_slow++; else { PL.spot_turn_episodes++; r7Log('spot_turn', E.t, E.lab, E.label, Math.round(E.net), +dt.toFixed(1), +E.far.toFixed(1), E.mode); } };
  if (P.E && (!on || d == null || td - P.E.last > 1000 || Math.hypot(D.x - P.E.x, D.z - P.E.z) >= 5)) end();
  if (on && d != null && w >= 1.5 && !P.E) P.E = { t, t0: P.td, last: td, net: 0, x: P.x, z: P.z, lab, label, mode: tr._tgtMode || '', far: 0 };
  if (P.E && d != null) { P.E.net += d; if (w >= 1.5) P.E.last = td; P.E.far = Math.max(P.E.far, Math.hypot(D.x - P.E.x, D.z - P.E.z)); }
  const st = on && STANDING.test(label); if (P.S && (!st || d == null || td - P.S.last > 1000)) P.S = null;
  if (st && d != null && w >= 1.5 && !P.S) P.S = { last: td, net: 0, n: 0 };
  if (P.S && d != null) { P.S.net += d; if (w >= 1.5) P.S.last = td; if (Math.abs(P.S.net) >= 15 && !P.S.n++) { PL.standing_turn_episodes++; r7Log('standing_turn', t, lab, label, Math.round(P.S.net), +(D.gs / 0.514444).toFixed(1), tr._tgtMode || ''); } }
  Object.assign(P, { td, hdg: D.hdg, x: D.x, z: D.z });
}
// ---- round 7 iteration 3 (docs/phase2_run.md 17.7; findings Q1, Q5), fixed-wing, on the ground, within 2.5 km:
//   doubleback_episodes     Q1: a body taxiing at >= 7 kt ends up >= 15 m behind the farthest point it reached along that direction (and within 35 m beside that line) within 60 s,
//                           although its next report does not lie >= 8 m behind that point: it stopped and drove back on its own. doubleback_reported (INFO): its next report does
//   stop_surge_episodes     Q5: over the last 10 m before a stop the shown speed rises by >= 1 kt from its lowest value there (from below 6 kt; the way to the stop, not a new start)
// The limits are design values [inf].
const R73 = new Map(), KN = 0.514444;
function r7i3Frame(tr, D, td, t, lab) {
  const P = R73.get(tr.key) || { S: [], L: [], last: -1e12, tS: -1e12 }; R73.set(tr.key, P);
  if (!D.ground || !(D.alpha > 0.9) || Math.hypot(D.x, D.z) > 2500 || (P.td != null && td - P.td > 250)) { P.S.length = 0; P.L.length = 0; P.td = td; P.still = false; if (!D.ground || !(D.alpha > 0.9) || Math.hypot(D.x, D.z) > 2500) return; }
  P.td = td;
  for (const q of P.S) { const dx = D.x - q.x, dz = D.z - q.z, al = dx * q.ux + dz * q.uz; if (al > q.mx) q.mx = al;
    if (q.mx - al < 15 || Math.abs(-dx * q.uz + dz * q.ux) > 35 || td - P.last < 60000) continue;
    P.last = td; const f = tr.fx.find(r => r.t > td && !r.synthetic), af = f && f.ground ? (f.x - q.x) * q.ux + (f.z - q.z) * q.uz : null;
    if (af != null && af <= q.mx - 8) PL.doubleback_reported++; else { PL.doubleback_episodes++; r7Log('doubleback', t, lab, +(q.gs / KN).toFixed(1), Math.round(q.mx), af == null ? null : Math.round(af), +((td - q.td) / 1000).toFixed(0), tr._tgtMode || ''); }
    P.S.length = 0; break; }
  while (P.S.length && td - P.S[0].td > 60000) P.S.shift();
  if (D.gs >= 7 * KN && td - P.tS >= 500) { P.tS = td; const h = D.hdg * Math.PI / 180; P.S.push({ td, x: D.x, z: D.z, ux: Math.sin(h), uz: -Math.cos(h), mx: 0, gs: D.gs }); }
  // the way to a stop: the last 10 m driven, their speeds
  const L = P.L, q = L[L.length - 1], ds = q ? Math.hypot(D.x - q.x, D.z - q.z) : 0; L.push({ x: D.x, z: D.z, v: D.gs, s: (q ? q.s : 0) + ds }); while (L.length > 2 && L[L.length - 1].s - L[1].s > 10) L.shift(); if (L.length > 1200) L.shift();
  const still = D.gs < 0.15; if (still && !P.still && q && D.gs < q.v + 1e-9) { let lo = 1e9, up = 0; for (const r of L) { if (r.v < lo) lo = r.v; else if (lo < 6 * KN) up = Math.max(up, r.v - lo); }
    if (up >= KN && L[L.length - 1].s - L[0].s > 1) { PL.stop_surge_episodes++; r7Log('stop_surge', t, lab, +(up / KN).toFixed(1), +(lo / KN).toFixed(1), tr._tgtMode || ''); } }
  if (still) { P.still = true; L.length = 0; } else if (D.gs > 0.3) P.still = false;
}
// ---- round 8 (docs/phase2_run.md section 18), fixed-wing, drawn (alpha > 0.5), 10-Hz frames. dir = the direction the body moves (from its positions, +-0.1 s; the nose where it is slower than 2 kt):
//   label_wrong_end_episodes        airborne within 6 km of the ARP, a label of the runway line that names one runway end (final, climbing out, upwind, low pass, go-around, touch-and-go, a roll) while the
//                                   body moves more than 90 deg away from that end's direction, for >= 1 s ('Final 10L' on a landing on 28R; 'Low pass 28L' through its crosswind leg)
//   label_downwind_final_episodes   'Downwind' flown within 30 deg of the landing direction of the end it names, or below 300 ft on a runway's line (15 deg, 100 m beside, 4 km before it), for >= 1 s
//   label_leg_direction_episodes    the other contradictions between a pattern label and the way flown, for >= 1 s: downwind 30-60 deg off the landing direction, crosswind within 25 deg of it or of its reverse,
//                                   base more than 155 deg off it, a label of the runway line 60-90 deg off its end
//   label_parallel_episodes         below 500 ft within 40 m of one runway's extended centreline (15 deg, 3 km before it or over it) and more than 100 m from the one the label names, for >= 1 s
//   side_slip_episodes              on the ground within 2.5 km: the body moves (over 0.3 s, >= 2 kt) >= 25 deg off its nose for >= 0.5 s - a body on wheels moves along its nose
//   tail_low_frames                 the drawn pitch above the angle at which the model's tail touches the ground at that height (dims.tail / the registry's frame.tail; types without one are not checked)
//   model_frame_missing             (end) drawn types that have a detailed model but whose track carries the class rule's gear (js/aircraft/models.js modelDims)
const R8 = new Map(), r8Log = (...a) => { if (PL.r8Log.length < 900) PL.r8Log.push(a); };
const LINE_RE = /^(Final|Climbing out|Upwind|Low pass|Low approach|Touch-and-go|Stop-and-go|Landing roll|Take-off roll)/;
// (pure, so that the planted cases below can test it) label text, runway end, deg between dir and the end's direction, ft AGL, on a runway's line -> 'end' | 'downwind' | 'leg' | null
function labelFault(label, off, agl, onLine) {
  if (LINE_RE.test(label)) return off > 90 ? 'end' : off > 60 ? 'leg' : null;
  if (/^Downwind/.test(label)) return off < 30 || (onLine && agl < 300) ? 'downwind' : off < 60 ? 'leg' : null;
  if (/^Crosswind/.test(label)) return off < 25 || off > 155 ? 'leg' : null;
  if (/^Base/.test(label)) return off > 155 ? 'leg' : null;
  return null;
}
const onLine4 = (x, z, dir) => (site.runways || []).some(r => [1, -1].some(sg => { const [al, ac] = axOf(r, x, z), before = ((sg > 0 ? 0 : r.length) - al) * sg; return before < 4000 && before > -r.length && Math.abs(ac) <= 100 && angDiff(dir, hdgOf(r, sg)) <= 15; }));
const parallelOf = (x, z, dir, E) => Math.abs(axOf(E.r, x, z)[1]) > 100 && (site.runways || []).some(r => r !== E.r && [1, -1].some(sg => { const [al, ac] = axOf(r, x, z), before = ((sg > 0 ? 0 : r.length) - al) * sg; return before < 3000 && before > -r.length && Math.abs(ac) <= 40 && angDiff(dir, hdgOf(r, sg)) <= 15; }));
const slipOf = (dx, dz, hdg) => angDiff(Math.atan2(dx, -dz) * 180 / Math.PI, hdg);
const TAIL_OF = (T) => { const e = T && T.type && REG && ((REG.MODELS && REG.MODELS[T.type]) || (REG.fleetEntry && REG.fleetEntry(T.type))); return (T && T.tail) || (e && e.frame && e.frame.tail) || null; };
function r8Frame(tr, D, td, t, agl, lab) {
  const P = R8.get(tr.key) || { H: [], L: null, s: null }; R8.set(tr.key, P); const H = P.H;
  if (H.length && td - H[H.length - 1].t > 250) { H.length = 0; P.L = P.s = null; }
  H.push({ t: td, x: D.x, z: D.z, hdg: D.hdg, g: !!D.ground, a: D.alpha }); while (H.length > 4) H.shift();
  const I = tr.phaseInfo || {}, text = phaseLabel(tr, td), E = I.rwy && !String(I.rwy).includes('/') ? rwyEnd(I.rwy) : null; let f = null;
  if (!D.ground && D.alpha > 0.5 && E && Math.hypot(D.x, D.z) < 6000 && H.length > 2) { const a = H[H.length - 3], v = Math.hypot(D.x - a.x, D.z - a.z) / 0.2, dir = v > 1 ? (Math.atan2(D.x - a.x, -(D.z - a.z)) * 180 / Math.PI + 360) % 360 : D.hdg;
    f = labelFault(text, angDiff(dir, hdgOf(E.r, E.sgn)), agl, onLine4(D.x, D.z, dir)) || (LINE_RE.test(text) && agl < 500 && parallelOf(D.x, D.z, dir, E) ? 'parallel' : null); }
  if (!f) P.L = null; else { if (!P.L || P.L.f !== f || P.L.text !== text) P.L = { f, text, t0: td, n: false };
    if (!P.L.n && td - P.L.t0 >= 1000) { P.L.n = true; PL[f === 'end' ? 'label_wrong_end_episodes' : f === 'downwind' ? 'label_downwind_final_episodes' : f === 'parallel' ? 'label_parallel_episodes' : 'label_leg_direction_episodes']++; r8Log('label_' + f, t, lab, text, Math.round(D.hdg), Math.round(agl)); } }
  // side slip: the displacement of three frames against the nose in the middle
  let slip = 0, kn = 0; if (H.length === 4 && H.every(q => q.g && q.a > 0.5) && Math.hypot(D.x, D.z) < 2500) { const a = H[0], b = H[3], dt = (b.t - a.t) / 1000; kn = Math.hypot(b.x - a.x, b.z - a.z) / Math.max(0.1, dt) / KN; if (kn >= 2) slip = slipOf(b.x - a.x, b.z - a.z, H[1].hdg); }
  if (!(slip >= 25)) P.s = null; else { if (!P.s) P.s = { t0: td, n: false, mx: 0, kn: 0 }; P.s.mx = Math.max(P.s.mx, slip); P.s.kn = Math.max(P.s.kn, kn);
    if (!P.s.n && td - P.s.t0 >= 399) { P.s.n = true; PL.side_slip_episodes++; r8Log('side_slip', t, lab, Math.round(P.s.mx), +P.s.kn.toFixed(1), tr._tgtMode || ''); } }
  const W = TAIL_OF(tr.dims); if (W) { const lim = Math.atan2(W.h + Math.max(0, D.y - site.groundY(D.x, D.z)), W.d); PL.tail_checked = (PL.tail_checked || 0) + 1; if ((D.pitch || 0) > lim + 1e-6) { PL.tail_low_frames++; if (!P.tl || td - P.tl > 1000) { P.tl = td; r8Log('tail_low', t, lab, +((D.pitch || 0) * 180 / Math.PI).toFixed(1), +(lim * 180 / Math.PI).toFixed(1)); } } }
}
// ---- round 9 (docs/phase2_run.md section 20), 10-Hz frames; every frame-to-frame figure comes from the drawn positions, not from the engine's own speeds:
//   parked_driven_through           T-173: an aircraft drawn standing (>= 5 s on one place, alpha > 0.5, outside of hangars) fades or vanishes from it, and another drawn aircraft drives through that place
//                                   within 30 s before it is drawn there again. Counted once a case. Where a report of the one that drives lies in the place, or its two reports there are <= 10 s apart (its
//                                   way is then reported, not chosen), the reports themselves say that the standing one has left unheard: INFO parked_driven_through_reported
//   line_swing_frames               T-174: airborne between two reports more than 8 s apart (a recorder hole: closer reports are followed as they come) that both lie below 500 ft on one runway's line (<= 60 m beside its centreline, moving within 20 deg of its
//                                   direction, the later one farther along), on a fix-to-fix path (aa:*): a drawn bank of more than LINE_BANK deg - what a plan may bank close to the ground -, or a place
//                                   more than LINE_OFF m farther beside the line than both reports. Such a line needs no turn. And (T-182), drawn below 500 ft, on the approach of a planned landing (plan:landing,
//                                   plan:landingF) whose report in the air lies on that line, at any height: the other end is the touchdown. Not counted there: the first 2.5 s after the report, as long as the wings only come level from the bank of the
//                                   turn that the reports before it flew (the drawn bank is a mean over 2.5 s on both sides)
//   label_arriving_climb_frames     T-175: 'Arriving' on a fixed-wing body whose height has grown by more than 500 ft/min in each of the last 4 seconds
//   label_arriving_away_frames      T-181: 'Arriving' on a fixed-wing body more than 1 km out that has flown away from the field by more than 10 m/s, sinking by less than 300 ft/min, in each of the last 5 s
//   label_departing_in_frames       T-181: 'Departing' on one that has flown toward it by more than 10 m/s, climbing by less than 300 ft/min, in each of the last 5 s. INFO label_departing_in_takeoff: within
//                                   3 minutes after its drawn lift-off, more than 1,500 ft up and without a descent since - a departure that turns back over the field, above the traffic pattern
//   label_base_away_frames          T-175: 'Base' on a fixed-wing body that has moved away from the line of the runway it names by more than 10 m/s in each of the last 3 seconds
//   label_flight_on_ground_frames   T-175: the label of a flight on a fixed-wing body on the ground, at any speed (label_air_on_ground sees only > 5 kt)
//   heli_overrun_episodes           T-176: a helicopter on the ground whose resting target is left behind: the drawn place moves more than 3 m farther from it than it has been
// (5, 4 and 3 s: the engine lets a label stand for 3 and 1.5 s before it calls it wrong, so that it does not flicker at every gust; what lasts a second longer is a fault) [inf: every limit]
const LINE_BANK = 15, LINE_OFF = 40, R9 = new Map(), STAND = new Map(), LEFT = [];
const r9Log = (...a) => { if (PL.r9Log.length < 300) PL.r9Log.push(a); };
const inPlace = (T, x, z, hdg, S) => Math.hypot(x - S.x, z - S.z) < 60 && overlaps(bodyOf(T, x, z, hdg), bodyOf(S.T, S.x, S.z, S.hdg), 0);
const climbing = (ys, fpm) => ys.length > 1 && ys.every((y, i) => !i || y - ys[i - 1] > fpm * 0.3048 / 60);   // heights one second apart
const leaving = (acs, v) => acs.length > 1 && acs.every((a, i) => !i || (Math.abs(a) - Math.abs(acs[i - 1]) > v && a * acs[i - 1] > 0));   // distances beside a runway's line one second apart
const steady = (rs, ys, dir, fpm) => rs.length > 1 && rs.every((r, i) => !i || ((r - rs[i - 1]) * dir > 10 && (ys[i] - ys[i - 1]) * dir > -fpm * 0.3048 / 60));   // distances from the field and heights one second apart: away (dir 1) without sinking, or toward it (-1) without climbing
const onLine = (f) => (site.runways || []).find(r => { const [al, ac] = axOf(r, f.x, f.z), h = Math.atan2(f.vx, -f.vz) * 180 / Math.PI; return Math.abs(ac) <= 60 && [1, -1].some(sg => angDiff(h, hdgOf(r, sg)) <= 20 && ((sg > 0 ? 0 : r.length) - al) * sg > -r.length); });   // a report on a runway's line, not past its far end
const linePair = (a, b) => (site.runways || []).find(r => { const [la, ca] = axOf(r, a.x, a.z), [lb, cb] = axOf(r, b.x, b.z), sg = Math.sign(lb - la) || 1, h = hdgOf(r, sg), dir = (f) => Math.atan2(f.vx, -f.vz) * 180 / Math.PI;
  return Math.abs(ca) <= 60 && Math.abs(cb) <= 60 && Math.abs(lb - la) > 50 && angDiff(dir(a), h) <= 20 && angDiff(dir(b), h) <= 20 && Math.max(aglOf(a), aglOf(b)) < 500; });
// every track every frame: who stands, who has faded from his place, who drives through it
function r9All(now) {
  const td = traffic.displayTime(now), t = Math.round(td / 1000 - pack.from), drawn = (tr) => !!tr && tr.disp.valid && tr.inView && !tr.hidden && tr.dims && !tr.vehicle && tr.disp.alpha > 0.5;
  for (const [k, S] of STAND) { const tr = traffic.tracks.get(k); if (drawn(tr)) continue; STAND.delete(k);
    if (td - S.t0 >= 5000 && !(tr && (tr.inHangarRest || (tr.park && tr.park.inside)))) LEFT.push({ ...S, k, t: td }); }
  for (const tr of traffic.tracks.values()) { if (!drawn(tr)) continue; const D = tr.disp, S = STAND.get(tr.key);
    if (!D.ground || D.gs > 0.3 || tr.inHangarRest) { STAND.delete(tr.key); continue; }
    if (!S || Math.hypot(D.x - S.x, D.z - S.z) > 1) STAND.set(tr.key, { x: D.x, z: D.z, hdg: D.hdg, T: tr.dims, t0: td, lab: tr.info.icao || '?' }); else S.hdg = D.hdg; }
  for (let i = LEFT.length - 1; i >= 0; i--) { const S = LEFT[i], own = traffic.tracks.get(S.k); if (td - S.t > 30000 || drawn(own)) { LEFT.splice(i, 1); continue; }
    for (const tr of traffic.tracks.values()) { const D = tr.disp; if (tr.key === S.k || !drawn(tr) || !D.ground || D.gs < 0.3 || !inPlace(tr.dims, D.x, D.z, D.hdg, S)) continue;
      const Rp = repAt(tr, td), rep = (Rp && Rp.gap <= 10000) || tr.fx.some(f => f.ground && Math.abs(f.t - td) < 120000 && inPlace(tr.dims, f.x, f.z, D.hdg, S)); PL[rep ? 'parked_driven_through_reported' : 'parked_driven_through']++; r9Log(rep ? 'parked_driven_through_reported' : 'parked_driven_through', t, S.lab, tr.info.icao || '?', tr._tgtMode || '', +((td - S.t) / 1000).toFixed(1)); LEFT.splice(i, 1); break; } }
}
function r9Frame(tr, D, td, t, s1, agl, lab, fw) {
  let P = R9.get(tr.key); if (!P || td - P.t > 250) R9.set(tr.key, P = { H: [] }); P.t = td; const H = P.H; H.push([td, D.x, D.y, D.z, !!D.ground]); while (H.length && H[0][0] < td - 5100) H.shift();
  if (D.ground) P.lo = null; else if (H.length > 1 && H[H.length - 2][4]) P.lo = { t: td, dn: false };
  const at = (s) => { for (let k = H.length - 1; k >= 0; k--) if (H[k][0] <= td - s * 1000 + 1) return td - H[k][0] < s * 1000 + 150 ? H[k] : null; return null; };
  const note = (k, ...a) => { PL[k]++; if (!P[k] || td - P[k] > 1000) r9Log(k, t, lab, ...a); P[k] = td; };
  if (!fw) { const g = D.ground && tr._raw && (tr._tgtV || 0) < 0.05 && !tr._tgtAir && D.alpha > 0.5; if (!g) { P.o = null; return; } const d = Math.hypot(D.x - tr._raw[0], D.z - tr._raw[1]);
    if (!P.o || Math.hypot(P.o.x - tr._raw[0], P.o.z - tr._raw[1]) > 1) P.o = { x: tr._raw[0], z: tr._raw[1], lo: d, n: false }; P.o.lo = Math.min(P.o.lo, d); if (d > P.o.lo + 3 && !P.o.n) { P.o.n = true; PL.heli_overrun_episodes++; r9Log('heli_overrun', t, lab, +d.toFixed(1)); } return; }
  if (!(D.alpha > 0.5)) return; const text = phaseLabel(tr, td);
  if (D.ground) { if ((PHASES[tr.phase] || {}).airborne) note('label_flight_on_ground_frames', text, +(D.gs / KN).toFixed(1)); return; }
  if (/^x?plan:landing[^:]*:air/.test(tr._tgtMode || '') && agl < 500) { const R = repAt(tr, td); if (R && R.a !== R.b && !R.a.ground && R.gap > 8000) { if (P.la !== R.a.t) { P.la = R.a.t; P.ln = onLine(R.a); if (P.ln) { PL.line_landings++; P.ac = Math.abs(axOf(P.ln, R.a.x, R.a.z)[1]); } }
    if (P.ln) { const b = Math.abs(D.roll || 0) * 180 / Math.PI, off = Math.abs(axOf(P.ln, D.x, D.z)[1]) - P.ac; PL.line_landing_bank_max = Math.max(PL.line_landing_bank_max, +b.toFixed(1)); if (P.la !== P.lb) { P.lb = P.la; P.b0 = b; } if ((b > LINE_BANK && !(td - R.a.t < 2500 && b <= P.b0 + 0.5)) || off > LINE_OFF) note('line_swing_frames', Math.round(b), Math.round(off), Math.round(agl), tr._tgtMode); } } }
  if (/^aa:/.test(tr._tgtMode || '') && agl < 500) { const R = repAt(tr, td); if (R && R.a !== R.b && !R.a.ground && !R.b.ground && R.gap > 8000) { if (P.pa !== R.a.t) { P.pa = R.a.t; P.on = linePair(R.a, R.b); if (P.on) { PL.line_low_pairs++; P.ac = Math.max(...[R.a, R.b].map(f => Math.abs(axOf(P.on, f.x, f.z)[1]))); } }
    if (P.on) { const b = Math.abs(D.roll || 0) * 180 / Math.PI, off = Math.abs(axOf(P.on, D.x, D.z)[1]) - P.ac; PL.line_low_bank_max = Math.max(PL.line_low_bank_max, +b.toFixed(1)); if (b > LINE_BANK || off > LINE_OFF) note('line_swing_frames', Math.round(b), Math.round(off), Math.round(agl), tr._tgtMode); } } }
  if (/^Arriving/.test(text)) { const q = [4, 3, 2, 1, 0].map(at); if (q.every(e => e && !e[4]) && climbing(q.map(e => e[2]), 500)) note('label_arriving_climb_frames', Math.round(agl)); }
  if (/^(Arriving|Departing)/.test(text)) { const q = [5, 4, 3, 2, 1, 0].map(at), arr = /^Arr/.test(text); if (Math.hypot(D.x, D.z) > 1000 && q.every(e => e && !e[4]) && steady(q.map(e => Math.hypot(e[1], e[3])), q.map(e => e[2]), arr ? 1 : -1, 300)) {
    if (arr) note('label_arriving_away_frames', Math.round(agl)); else if (P.lo && !P.lo.dn && td - P.lo.t < 180000 && agl > 1500) PL.label_departing_in_takeoff++; else note('label_departing_in_frames', Math.round(agl)); } }
  if (P.lo && (D.vs || 0) < -300 * 0.3048 / 60) P.lo.dn = true;
  const E = /^Base/.test(text) && tr.phaseInfo && tr.phaseInfo.rwy ? rwyEnd(tr.phaseInfo.rwy) : null;
  if (E) { const q = [3, 2, 1, 0].map(at); if (q.every(e => e && !e[4]) && leaving(q.map(e => axOf(E.r, e[1], e[3])[1]), 10)) note('label_base_away_frames', text, Math.round(agl)); }
}
// ---- round 10 (docs/phase2_run.md section 21), fixed-wing, 10-Hz frames:
//   label_takeoff_rollout_frames    T-186: 'Take-off roll' shown on a body that came down from the air and then stood (below 0.3 m/s) or left the runway without having left the ground again. It counted down to taxi speed
//                                   (7.7 m/s) only at first and missed 2 s of the label on a single that slowed to 14 kt and rolled up to the 18 kt of its next report.
//                                   label_takeoff_slow sees such a label only below half the lift-off speed; 23 s of 26 s of it were faster
const R10 = new Map(), r10Log = (...a) => { if (PL.r10Log.length < 300) PL.r10Log.push(a); };
// one frame of a roll-out: S {n: frames with the label} | null; on: over the runway -> [the roll-out as it goes on | null, frames counted at its end]
const rollout = (S, was, ground, v, label, on) => { if (!ground) return [null, 0]; const Q = was === false ? { n: 0 } : S; if (!Q) return [null, 0]; if (label === 'takeoff_roll') Q.n++; return v < 0.3 || !on ? [null, Q.n] : [Q, 0]; };
function r10Frame(tr, D, td, t, lab) {
  let P = R10.get(tr.key); if (!P || td - P.t > 250 || !(D.alpha > 0.5)) R10.set(tr.key, P = { S: null, g: null }); P.t = td;
  const S0 = P.S || P.g === false, [S, n] = rollout(P.S, P.g, !!D.ground, D.gs, tr.phase, onRwy(D.x, D.z)); if (S0 && !S && D.ground) { PL.rollouts_checked++; if (n) { PL.label_takeoff_rollout_frames += n; r10Log('label_takeoff_rollout', t, lab, n); } } P.S = S; P.g = !!D.ground;
}
//   pushed_back_faults              a silent fixed-wing aircraft that is moved from where its signal ended (js/live/traffic.js handBack), one count for each kind of fault: 'early' (less than 10 minutes after its last report), 'label'
//                                   (does not read 'Being repositioned'), 'fast' (more than 0.6 m/s), 'side' (over 1 s of straight movement more than a tenth of it across its own axis), 'wheel' (off the pavement), 'body' (into another
//                                   aircraft), 'place' (does not end on a free tie-down, in its direction)
//   silent_on_lane                  INFO: fixed-wing aircraft that stand on the line of a taxi lane or taxiway (their antenna within 3 m) more than 12 minutes after their last report, and the seconds of it
const PB = new Map(), LANE = TAXIGRAPH.edges.filter(e => /^taxi(lane|way)$/.test((TAXIGRAPH.ways[e[4]] || {}).kind)), PLACE = new Map(HWD_AIRPORT.parking.map(s => [s.id, s]));
const onLane = (x, z) => LANE.some(([x0, z0, x1, z1]) => { const dx = x1 - x0, dz = z1 - z0, u = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - x0 - u * dx, z - z0 - u * dz) <= 3; });
// (pure, so that the planted case can test it) the faults of a movement: q = [[ms, x, z, heading in degrees]] over 1 s
function pushFaults(q) { const [a, b] = [q[0], q[q.length - 1]], dt = (b[0] - a[0]) / 1000, dx = b[1] - a[1], dz = b[2] - a[2], d = Math.hypot(dx, dz), h = (a[3] + wrapD(b[3] - a[3]) / 2) * Math.PI / 180, out = []; if (!(dt > 0.5)) return out;
  if (d / dt > 0.6) out.push('fast'); if (d > 0.2 && Math.abs(wrapD(b[3] - a[3])) < 4 * dt && Math.abs(dx * Math.cos(h) + dz * Math.sin(h)) > 0.1 * d) out.push('side'); return out; }
function pushFrame(tr, D, td, t, lab) {
  let P = PB.get(tr.key); if (!tr.stale || !D.ground || !(D.alpha > 0.9) || !tr.dims || tr.dims.cls === 'heli' || !tr.last) { PB.delete(tr.key); return; } if (!P || td - P.t > 250) PB.set(tr.key, P = { t: td, q: [], bad: new Set(), on: false, s: 0 });
  const h = D.hdg, mv = P.q.length && (Math.hypot(D.x - P.q[P.q.length - 1][1], D.z - P.q[P.q.length - 1][2]) > 1e-4 || Math.abs(wrapD(h - P.q[P.q.length - 1][3])) > 1e-3), F = (k) => { if (!P.bad.has(k)) { P.bad.add(k); PL.pushed_back_faults++; r10Log('pushed_back', t, lab, k); } }; P.t = td; P.q.push([td, D.x, D.z, h]); while (td - P.q[0][0] > 1000) P.q.shift();
  if (mv && td - tr.last.t > 90000) { if (!P.on) { P.on = true; PL.pushed_back++; r10Log('push', t, lab, Math.round((td - tr.last.t) / 1000)); if (td - tr.last.t < 600000) F('early'); }
    if (!/^Being repositioned/.test(phaseLabel(tr, td)) && !(tr.park && tr.park.spotId)) F('label'); for (const k of pushFaults(P.q)) F(k); P.end = td;
    const B = bodyOf(tr.dims, D.x, D.z, h); if (!samples(tr.dims, D.x, D.z, h).gear.every(g => PAV(g[0], g[1]))) F('wheel');
    for (const o of traffic.tracks.values()) if (o !== tr && o.dims && o.disp.valid && o.disp.ground && o.disp.alpha > 0.5 && !o.hidden && Math.hypot(o.disp.x - D.x, o.disp.z - D.z) < 40 && overlaps(B, bodyOf(o.dims, o.disp.x, o.disp.z, o.disp.hdg), 0)) F('body'); }
  else if (P.on && !P.chk && td - P.end > 8000) { P.chk = true; const s = tr.park && PLACE.get(tr.park.spotId), p = s && s.kind === 'tiedown' ? parking.parkPose(parking.byId.get(s.id), tr.dims, { x: D.x, z: D.z, hdg: null }) : null; if (!p || Math.hypot(p.x - D.x, p.z - D.z) > 0.1 || Math.abs(wrapD(p.hdg - h)) > 1 || [...traffic.tracks.values()].some(o => o !== tr && o.park && o.park.spotId === s.id)) F('place'); }
  if (td - tr.last.t > 720000 && !mv) { const f = h * Math.PI / 180, a = tr.dims.xMain - tr.dims.ant; if (P.lane == null || P.on) P.lane = onLane(D.x + Math.sin(f) * a, D.z - Math.cos(f) * a); if (P.lane) { if (!P.s) PL.silent_on_lane++; P.s += 1 / HZ; PL.silent_on_lane_s += 1 / HZ; } }
}
// ---- round 10 (T-189): the last approach before a planned touchdown of a fixed-wing aircraft (plan:landing, plan:landingF, plan:touchgo in the air), from the drawn places alone, 10-Hz frames:
//   landing_speed_jumps             landings whose drawn speed (places 0.6 s apart) changes by more than LJ_KT kt within LJ_S s in the air below 100 ft, up or down. An approach at idle that rounds out loses about 1 kt a second, 6 kt in
//                                   6 s, and gains nothing; 2 kt more are left for the scatter of the reports the approach begins with. Whatever changes faster was put there by the plan, not by an aircraft [inf: 8 kt, 6 s].
//                                   Where the 6 s begin before the last report in the air, the change that the reports themselves give between the two is taken off; a landing that passes only by that is INFO landing_speed_jumps_reported
const LJ_KT = 8, LJ_S = 6, LAND = new Map(); Object.assign(PL, { landing_speed_jumps: 0, landing_speed_jumps_reported: 0, landing_approaches: 0, landing_speed_jump_max: 0, landJumpLog: [] });
// (pure, so that the planted case can test it) the largest change (kt, signed) within LJ_S s of the speed along places [ms, x, z, , reported speed in m/s | null]; a shorter way: over all of it -> [as drawn, less what the reports give]
function landJump(q) { const v = [], m = [0, 0]; for (let i = 3; i + 3 < q.length; i++) v.push([q[i][0], Math.hypot(q[i + 3][1] - q[i - 3][1], q[i + 3][2] - q[i - 3][2]) / Math.max(0.1, (q[i + 3][0] - q[i - 3][0]) / 1000) / KN, q[i][4] ?? null]);
  for (let i = 0, j = 0; i < v.length; i++) { while (j + 1 < v.length && v[j + 1][0] - v[i][0] <= LJ_S * 1000 + 1) j++; const d = v[j][1] - v[i][1]; let k = j; while (k > i && v[k][2] == null) k--;
    const r = v[i][2] != null && k > i ? (v[k][2] - v[i][2]) / KN : 0, e = r * d > 0 ? Math.sign(d) * Math.max(0, Math.abs(d) - Math.abs(r)) : d; if (Math.abs(d) > Math.abs(m[0])) m[0] = d; if (Math.abs(e) > Math.abs(m[1])) m[1] = e; } return m; }
function landFrame(tr, D, td, t, agl, lab) {
  let P = LAND.get(tr.key); if (!P || td - P.t > 250) LAND.set(tr.key, P = { q: [], pl: -1e9 }); P.t = td;
  if (D.ground) { if (P.q.length > 6 && td - P.pl < 1000 && Math.hypot(D.x, D.z) < 4000) { const [d, e] = landJump(P.q); PL.landing_approaches++; PL.landing_speed_jump_max = Math.max(PL.landing_speed_jump_max, +Math.abs(e).toFixed(1));
      if (Math.abs(d) > LJ_KT) { const k = Math.abs(e) > LJ_KT ? 'landing_speed_jumps' : 'landing_speed_jumps_reported'; PL[k]++; if (PL.landJumpLog.length < 60) PL.landJumpLog.push([k, t, lab, +d.toFixed(1), +e.toFixed(1), Math.round(P.q[0][3])]); } } P.q = []; return; }
  if (/^x?plan:(landing|touchgo)[^:]*:air/.test(tr._tgtMode || '')) P.pl = td;
  if (agl < 100 && D.alpha > 0.5) { const R = repAt(tr, td), u = R && R.a !== R.b && !R.a.ground && !R.b.ground && R.gap <= 10000 ? (td - R.a.t) / R.gap : null; P.q.push([td, D.x, D.z, agl, u == null ? null : R.a.gsm + (R.b.gsm - R.a.gsm) * u]); while (td - P.q[0][0] > 30000) P.q.shift(); } else P.q = [];
}
//   label_departing_unseen_frames   T-190: 'Departing' on a fixed-wing body more than 1 km out that has flown toward the field by more than 10 m/s in each of the last 5 s, however it climbs, and has neither been drawn on the ground nor
//                                   flown away from the field (30 m in 3 s) since it was first drawn
const CIN = new Map(); PL.label_departing_unseen_frames = 0;
function climbInFrame(tr, D, td, t, lab) {
  let P = CIN.get(tr.key); if (!P) CIN.set(tr.key, P = { H: [], out: false }); if (P.H.length && td - P.H[P.H.length - 1][0] > 250) P.H = []; if (D.ground) P.out = true; if (P.out) return;
  P.H.push([td, Math.hypot(D.x, D.z)]); while (P.H[0][0] < td - 5100) P.H.shift(); const at = (s) => { const q = P.H.find(h => h[0] >= td - s * 1000 - 1); return q && q[0] <= td - s * 1000 + 150 ? q[1] : null; };
  const r3 = at(3), r0 = Math.hypot(D.x, D.z); if (r3 != null && r0 - r3 > 30) { P.out = true; return; }
  const q = [5, 4, 3, 2, 1, 0].map(at); if (D.alpha > 0.5 && r0 > 1000 && q.every(v => v != null) && steady(q, q.map(() => 0), -1, 300) && /^Departing/.test(phaseLabel(tr, td))) { PL.label_departing_unseen_frames++; if (!P.n) { P.n = true; r9Log('label_departing_unseen', t, lab, Math.round(r0)); } }
}
function r8End() { const seen = new Set(); for (const tr of EVER.values()) { const T = tr.dims; if (!T || !REG || !REG.hasModel || !REG.hasModel(T.type) || seen.has(T.type)) continue; seen.add(T.type); if (T.frameSrc !== 'model') { PL.model_frame_missing++; r8Log('model_frame_missing', 0, T.type); } } PL.model_types = seen.size; }
const R43 = new Map();
const r43Log = (...a) => { if (PL.r4i3Log.length < 900) PL.r4i3Log.push(a); };
function r4i3Frame(tr, D, td, t, s1, agl, kt, lab) {
  const P = R43.get(tr.key) || { h: [] }; R43.set(tr.key, P);
  const H = P.h; H.push([td, D.gs, D.ground, D.hdg, D.x, D.z, D.alpha, (D.pitch || 0) * 180 / Math.PI]); while (H.length && H[0][0] < td - 3100) H.shift();
  const at = (s) => { for (let k = H.length - 1; k >= 0; k--) if (H[k][0] <= td - s * 1000 + 1) return H[k]; return null; };
  const near = Math.hypot(D.x, D.z) < 3000, mode = tr._tgtMode || '';
  // F1
  if (D.ground && near && onRwy(D.x, D.z, 3)) { const q = at(0.3);
    if (q && q[2] && td - q[0] < 400 && q[1] > 30 * 0.514444 && D.gs > 30 * 0.514444 && q[6] > 0.99 && D.alpha > 0.99) { const dtq = (td - q[0]) / 1000;
      const w = angDiff(D.hdg, q[3]) / dtq; if (w > 3) { PL.roll_yaw_rate_frames++; if (!P.yw || td - P.yw > 1000) { P.yw = td; r43Log('roll_yaw_rate', t, lab, +w.toFixed(1), Math.round(kt), tr.phase, mode); } }
      const vp = Math.hypot(D.x - q[4], D.z - q[5]) / dtq, vs = 0.5 * (D.gs + q[1]);
      if (Math.abs(vp - vs) > 3 * 0.514444) { PL.roll_speed_mismatch_frames++; if (!P.sm || td - P.sm > 1000) { P.sm = td; r43Log('roll_speed_mismatch', t, lab, +(vp / 0.514444).toFixed(1), +(vs / 0.514444).toFixed(1), tr.phase, mode); } } } }
  // F5
  if (P.pv && P.pv.ground && !D.ground && near && P.pv.alpha > 0.99) P.lo = { t: td, max: P.pv.pitch };
  if (D.ground) P.lo = null;
  if (P.lo && !D.ground && td - P.lo.t <= 3000) { const pd = (D.pitch || 0) * 180 / Math.PI; P.lo.max = Math.max(P.lo.max, pd);
    if (P.lo.max - pd > 1.5) { PL.liftoff_pitch_dip++; if (!P.lo.lg) { P.lo.lg = 1; r43Log('liftoff_pitch_dip', t, lab, +P.lo.max.toFixed(1), +pd.toFixed(1), Math.round(agl), mode); } } }
  // F6
  if (D.ground && tr.phase === 'landing_roll') { const q = at(1.0), pd = (D.pitch || 0) * 180 / Math.PI; if (q && q[2] && D.gs - q[1] > 0.3 && pd > 2) { PL.label_landing_roll_rotating++; r43Log('label_landing_roll_rotating', t, lab, Math.round(kt), +pd.toFixed(1), mode); } }
  // F8
  if (D.ground && D.gs > 0.5 && tr.dims && !tr.inHangarRest && samples(tr.dims, D.x, D.z, D.hdg).gear.some(g => !PAV(g[0], g[1]))) { PL.off_pavement_moving_frames++;
    const m0 = mode.split(':').slice(0, 2).join(':'); PL.off_pave_moving_by_mode = PL.off_pave_moving_by_mode || {}; PL.off_pave_moving_by_mode[m0] = (PL.off_pave_moving_by_mode[m0] || 0) + 1;
    if (!P.op || td - P.op > 1000) { P.op = td; r43Log('off_pavement_moving', t, lab, Math.round(kt), tr.phase, mode, site.surface(D.x, D.z)); } }
  // F9
  if (!D.ground && near && agl < 200 && /^x?plan:(landing|touchgo)/.test(mode) && (D.vs || 0) < -0.5 && Math.abs((D.roll || 0) * 180 / Math.PI) > 15.5) {
    PL.low_bank_landing_frames++; if (s1) r43Log('low_bank_landing', t, lab, Math.round(agl), +((D.roll || 0) * 180 / Math.PI).toFixed(0), tr.phase, mode); }
  P.pv = { t: td, ground: D.ground, alpha: D.alpha, pitch: (D.pitch || 0) * 180 / Math.PI };
}
// every track every frame, whatever its alpha (F2: a stop or a hide during a fade-out)
const R43A = new Map();
function r4i3All(now) {
  const td = traffic.displayTime(now), t = Math.round(td / 1000 - pack.from);
  for (const tr of traffic.tracks.values()) {
    const D = tr.disp, T = tr.dims; if (!T || tr.vehicle || T.cls === 'heli' || !D.valid || !tr.inView) { R43A.delete(tr.key); continue; }
    let q = R43A.get(tr.key); if (!q) R43A.set(tr.key, q = { arm: null, hid: null });
    const lab = tr.info.icao || '?';
    // arm on a drawn fast ground frame; fire when the speed has fallen below 2 kt within 2 s (any alpha > 0 or the frame it vanished)
    if (D.ground && D.alpha > 0.5 && D.gs > 20 * 0.514444) q.arm = { t: td, v: D.gs };
    else if (q.arm && td - q.arm.t <= 2000 && D.ground && D.gs < 2 * 0.514444) { PL.hard_stops_fade++; r43Log('hard_stop_fade', t, lab, +(q.arm.v / 0.514444).toFixed(0), +(D.gs / 0.514444).toFixed(1), +D.alpha.toFixed(2), tr._tgtMode || ''); q.arm = null; }
    else if (q.arm && td - q.arm.t > 2000) q.arm = null;
    // hidden while rolling
    if (D.ground && D.alpha > 0.99 && D.gs > 20 * 0.514444) q.hid = { t: td, v: D.gs };
    else if (q.hid && td - q.hid.t <= 2000 && D.alpha <= 0.02 && tr._hideSeg && !tr.cutting && !tr.inHangarRest) { PL.hidden_rolling++; r43Log('hidden_rolling', t, lab, +(q.hid.v / 0.514444).toFixed(0), +(D.gs / 0.514444).toFixed(1), tr._tgtMode || '', D.ground ? 'G' : 'A'); q.hid = null; }
    else if (q.hid && td - q.hid.t > 2000) q.hid = null;
  }
}
function r4End(lastNow) {
  for (const [k, a] of OVF) { const tr = EVER.get(k), T1 = RWYT.get(k); if (!tr || T1 == null) continue; for (const td of a) if (td <= T1 && T1 - td <= 300000) { PL.label_overflight_hwd++; if (PL.label_overflight_hwd <= 20) r4Log('label_overflight_hwd', Math.round(td / 1000 - pack.from), tr.info.icao || '?', Math.round((T1 - td) / 1000)); } }
  // E8: snapshot mode as js/live/app.js runs it - a fresh engine, the PRE_S (600) s before the instant S on the pack's own payloads
  // at 0.2-s steps, the clock frozen at S + lookahead - at 25 / 50 / 75 % of the window; then 30 frames of 0.1 s at the frozen
  // clock: nothing drawn may move (position, heading, speed, pitch, roll, alpha) and no label may change
  PL.snapshot_drift_worst = [];
  for (const fr of [0.25, 0.5, 0.75]) {
    const S = pack.from + Math.max(Math.min(600, (pack.until - pack.from) / 3), (pack.until - pack.from) * fr), t1 = S + L, t0 = Math.max(pack.from, S - 600);
    const tq = new Traffic({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site, parking: new ParkingModel({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site }), persist: false }); tq.setLookahead(L);
    const ph = new GroundPhysics({ site, net: tq.net, parking: tq.parking }), st2 = {}; let i = 0;
    const ex2 = (p) => ({ now: p.now, dataNow: p.dataNow, _source: p._source, msg: p.msg, ac: p.d.map(r => { const a = st2[r[0]] || (st2[r[0]] = { hex: r[0] }); for (const k in r[1]) a[k] = r[1][k]; if (r[2]) for (const k of r[2]) delete a[k]; return { ...a }; }) });
    const fr2 = []; for (const e of pack.events) { if (e.T > t1) break; const pj = ex2(e.p); if (e.T >= t0) fr2.push({ T: e.T, j: pj }); }
    for (let t = t0; t <= t1 + 1e-6; t += 0.2) { while (i < fr2.length && fr2[i].T <= t) { const f = fr2[i++]; tq.ingest(parsePayload(f.j, f.T * 1000), f.T * 1000); } tq.update(t * 1000, 0.2); ph.resolve(tq, 0.2); }
    const snap = (q) => ({ x: q.disp.x, y: q.disp.y, z: q.disp.z, hdg: q.disp.hdg, gs: q.disp.gs, pitch: q.disp.pitch || 0, roll: q.disp.roll || 0, alpha: q.disp.alpha || 0, lab: phaseLabel(q, t1 * 1000) });
    tq.update(t1 * 1000, 0.1); ph.resolve(tq, 0.1);   // the app's first frame: the clock reaches S + lookahead exactly (the pre-roll's last step is up to 0.2 s short)
    const S0 = new Map(); for (const q of tq.tracks.values()) if (q.disp.valid && q.inView && q.disp.alpha > 0.02) S0.set(q.key, snap(q));
    for (let k = 0; k < 30; k++) { tq.update(t1 * 1000, 0.1); ph.resolve(tq, 0.1); }
    let worst = 0, who = null, nAir = 0; for (const q of tq.tracks.values()) { const A = S0.get(q.key); if (!A) continue; const B = snap(q); if (!q.disp.ground) nAir++;
      const d = Math.max(Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z), angDiff(B.hdg, A.hdg) * 0.1, Math.abs(B.gs - A.gs), Math.abs(B.pitch - A.pitch) * 10, Math.abs(B.roll - A.roll) * 10, Math.abs(B.alpha - A.alpha), A.lab !== B.lab ? 1 : 0);
      if (d > worst) { worst = d; who = (q.info.icao || '?') + (q.disp.ground ? ' G' : ' A'); } }
    if (worst > 1e-6) PL.snapshot_drift++; PL.snapshot_drift_worst.push([fr, S0.size, nAir, +worst.toFixed(3), who]);
  }
}
const pct = (a, q) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(2); };

// ---- run: wall clock = data clock (the shim's offset is 0 here)
const evs = pack.events; let ei = 0;
const tStart = pack.from + L, tEnd = Math.min(pack.until + L + 20, opt('minutes') ? pack.from + L + 60 * +opt('minutes') : 1e12);
let firstBatch = true, lastNowMs = tStart * 1000;
// (iteration 3, F2) the opening burst as app.js onData ingests it: a payload older than 3 s at its arrival is history and is
// ingested at its own send time (p.now); the rest at the arrival time. --open tstart: the round-3 harness (all at tStart)
const recvOf = (p, T, first) => first ? (OPEN !== 'tstart' && p.now != null && p.now < tStart * 1000 - 3000 ? p.now : tStart * 1000) : T * 1000;
for (let t = tStart; t <= tEnd; t += DT) {
  while (ei < evs.length && evs[ei].T <= t) {
    const p = expand(evs[ei].p); const recv = recvOf(p, evs[ei].T, firstBatch);
    traffic.ingest(parsePayload(p, recv), recv); ei++;
  }
  firstBatch = false;
  const a = performance.now();
  traffic.update(t * 1000, DT); physics.resolve(traffic, DT); lastNowMs = t * 1000;
  M.updMs.push(performance.now() - a);
  sampleFrame(t * 1000); extraFrame(t * 1000); r4i3All(t * 1000); r9All(t * 1000);
}
iter3End(); r8End();
r4End(lastNowMs);
// plausibility from the 1-Hz series of the drawn fixed-wing bodies
for (const S of SER.values()) {
  const a = S.s;
  for (let k = 1; k < a.length; k++) { if (a[k][0] - a[k - 1][0] > 1.5) continue;
    if (a[k - 1][3] === 1 && a[k][3] === 0 && Math.max(a[k - 1][4], a[k][4]) < 0.65 * S.va) { PL.slow_liftoff++; if (PL.liftLog.length < 20) PL.liftLog.push([Math.round(a[k][0] - pack.from - L), S.type, +(Math.max(a[k - 1][4], a[k][4]) / 0.514444).toFixed(0)]); } }
  for (let k = 3; k < a.length; k++) if (a[k][3] === 1 && a[k - 3][3] === 1 && a[k - 3][4] > 40 * 0.514444 && a[k][4] < 8 * 0.514444 && a[k][0] - a[k - 3][0] < 3.5) { PL.hard_stops++; (PL.hardLog || (PL.hardLog = [])).length < 10 && PL.hardLog.push([Math.round(a[k][0] - pack.from - L), S.type, +(a[k - 3][4] / 0.514444).toFixed(0), +(a[k][4] / 0.514444).toFixed(0)]); }
  // (fix round 2: a hop stays near and low - < 600 m from the lift-off point and < 300 ft AGL; a 140-s touch-and-go circuit
  // of an aerobatic single that lands within 200 m of where it lifted off is not one)
  for (let k = 1; k < a.length; k++) if (a[k - 1][3] === 1 && a[k][3] === 0) { let j = k, far = 0, hi = 0; while (j < a.length && a[j][3] === 0 && a[j][0] - a[j - 1][0] < 3) { far = Math.max(far, Math.hypot(a[j][1] - a[k - 1][1], a[j][2] - a[k - 1][2])); hi = Math.max(hi, a[j][5] || 0); j++; }
    if (j < a.length && a[j][3] === 1 && a[j][0] - a[k - 1][0] < 150 && Math.hypot(a[j][1] - a[k - 1][1], a[j][2] - a[k - 1][2]) < 200 && far < 600 && hi < 300) { PL.hops++; if (PL.hopLog.length < 10) PL.hopLog.push([Math.round(a[k - 1][0] - pack.from - L), S.type, Math.round(far), Math.round(hi)]); } }
}
// touch-downs / lift-offs on the HWD site whose drawn track over the last / first 2-12 s is more than 15 deg off the runway
// axis (a straight 'ag:lin' chord from a base-leg fix to the runway: review round 2, finding 5) [inf limit]
{ const RH = (site.runways || []).map(r => Math.atan2(r.dir[0], -r.dir[1]) * 180 / Math.PI);
  const off = (t) => Math.min(...RH.map(h => Math.min(Math.abs(((t - h) % 360 + 540) % 360 - 180), Math.abs(((t - h + 180) % 360 + 540) % 360 - 180))));
  for (const S of SER.values()) { const a = S.s;
    for (let k = 1; k < a.length; k++) { if (a[k][0] - a[k - 1][0] > 1.5 || Math.abs(a[k][1]) > 2500 || Math.abs(a[k][2]) > 2500 || a[k - 1][3] === a[k][3]) continue;
      const td = a[k][3] === 1, P = a.filter(q => td ? (q[0] >= a[k][0] - 12 && q[0] <= a[k][0] - 2) : (q[0] >= a[k][0] + 2 && q[0] <= a[k][0] + 12));
      if (P.length < 5) continue;
      const dx = P[P.length - 1][1] - P[0][1], dz = P[P.length - 1][2] - P[0][2]; if (Math.hypot(dx, dz) < 30) continue;
      const m = off(Math.atan2(dx, -dz) * 180 / Math.PI);
      if (m > 15) { PL.misaligned++; if (PL.alignLog.length < 20) PL.alignLog.push([Math.round(a[k][0] - pack.from - L), S.type, td ? 'touchdown' : 'lift-off', +m.toFixed(0)]); } } } }
PL.label_contradictions = PL.label_air_on_ground + PL.label_ground_in_air + PL.label_parked_moving + PL.label_heli_ground_up
  + PL.label_hold_moving + PL.label_lineup_fast + PL.label_runway_taxi_off + PL.label_no_signal_moving + PL.label_runway_in_air;   // (iteration 2, F6: the last five)
// pass / fail (fix round 2: every limit is zero - the 6-per-hour allowance of fix round 1 for re-placements is gone; the
// teleports of the gate are those the ENGINE caused with the signal continuous; a re-placement after a real signal loss
// (the aircraft moved unseen for > SIGNAL_LOSS_S) is reported as teleports_signal, also gated at 0 for HWD traffic)
const hrs = Math.max(1 / 60, (tEnd - tStart) / 3600);
const sigHwd = PL.teleLog.filter(r => r[7] === 'signal' && r[2] === 'hwd').length;
const CHECKS = { teleports_engine: [PL.teleports_engine, 0], teleports_signal_hwd: [sigHwd, 0], ghost_parked_frames: [PL.ghost_parked_frames, 0], slow_liftoff: [PL.slow_liftoff, 0], hard_stops: [PL.hard_stops, 0], hops: [PL.hops, 0],
  air_hover_frames: [PL.air_hover_frames, 0], heli_in_bldg_frames: [PL.heli_in_bldg_frames, 0], label_contradictions: [PL.label_contradictions, 0], grass_route_frames: [PL.grass_route_frames, 0],
  misaligned_transitions: [PL.misaligned, 0],
  // review round 3: M1 (silent aircraft on a runway / in an overlap), M2 (ground > 30 kt off a runway, landing roll speeding up),
  // M3 (lift-off / touchdown off the runway, ground -> air re-appearance), m4 (any ground overlap, fixed-wing in a building), m5
  stale_on_runway_frames: [PL.stale_on_runway_frames, 0], stale_overlap_frames: [PL.stale_overlap_frames, 0], fast_off_runway_frames: [PL.fast_off_runway_frames, 0],
  landing_roll_speed_rise: [PL.landing_roll_speed_rise + PL.landing_roll_rise_any, 0], liftoff_off_runway: [PL.liftoff_off_runway, 0], touchdown_off_runway: [PL.touchdown_off_runway, 0], ground_air_reappear: [PL.ground_air_reappear, 0],
  ground_overlap_frames: [M.ovl.parked + M.ovl.mixed + M.ovl.moving, 0], fw_in_building_frames: [M.inBld, 0], taxi_label_fast_frames: [PL.taxi_label_fast_frames, 0],
  // review round 3, iteration 2: F1 / F2 / F3 (see extraFrame)
  off_reports_samples: [PL.off_reports_samples, 0], air_overspeed_samples: [PL.air_overspeed_samples, 0], air_climb_samples: [PL.air_climb_samples, 0], low_air_off_runway_frames: [PL.low_air_off_runway_frames, 0], air_pair_close_frames: [PL.air_pair_close_frames, 0],
  // review round 3, iteration 3 (see iter3Frame / iter3End)
  air_float_runway_frames: [PL.air_float_runway_frames, 0], recon_substall_samples: [PL.recon_substall_samples, 0], air_substall_samples: [PL.air_substall_samples, 0],
  label_vertical_sense: [PL.label_vertical_sense, 0], label_base_aligned: [PL.label_base_aligned, 0], label_taxi_stopped: [PL.label_taxi_stopped, 0], label_roll_flicker: [PL.label_roll_flicker, 0],
  tg_no_contact: [PL.tg_no_contact, 0], m3_hidden_runway_consistent: [PL.m3_hidden_runway_consistent, 0],
  // round 4 (E1-E8; r4Frame / r4End)
  air_accel_samples: [PL.air_accel_samples, 0], ground_fast_roll_frames: [PL.ground_fast_roll_frames, 0], tg_label_frames: [PL.tg_label_frames, 0], teleports_attitude: [PL.teleports_attitude, 0],
  fast_ground_fixes: [PL.fast_ground_fixes, 0], liftoff_plateau_frames: [PL.liftoff_plateau_frames, 0], label_takeoff_slow: [PL.label_takeoff_slow, 0], label_climbout_leg: [PL.label_climbout_leg, 0],
  label_runway_end: [PL.label_runway_end, 0], label_lineup_rolling: [PL.label_lineup_rolling, 0], rest_pose_change_frames: [PL.rest_pose_change_frames, 0], label_lineup_misaligned: [PL.label_lineup_misaligned, 0],
  label_hold_on_runway: [PL.label_hold_on_runway, 0], liftoff_pitch_low: [PL.liftoff_pitch_low, 0], touchdown_pitch_bad: [PL.touchdown_pitch_bad, 0], pitch_rate_frames: [PL.pitch_rate_frames, 0],
  pitch_phase_samples: [PL.pitch_phase_samples, 0], roll_turn_samples: [PL.roll_turn_samples, 0], ground_stall_frames: [PL.ground_stall_frames, 0], roll_start_yaw_frames: [PL.roll_start_yaw_frames, 0],
  taxi_hole_stop_frames: [PL.taxi_hole_stop_frames, 0], label_overflight_hwd: [PL.label_overflight_hwd, 0], label_taxi_still: [PL.label_taxi_still, 0], snapshot_drift: [PL.snapshot_drift, 0],
  low_bank_frames: [PL.low_bank_frames, 0], pivot_in_place: [PL.pivot_in_place, 0], ground_slow_fast_roll: [PL.ground_slow_fast_roll, 0], label_flicker: [PL.label_flicker, 0], label_final_arriving: [PL.label_final_arriving, 0],
  roll_yaw_rate_frames: [PL.roll_yaw_rate_frames, 0], roll_speed_mismatch_frames: [PL.roll_speed_mismatch_frames, 0], hard_stops_fade: [PL.hard_stops_fade, 0], hidden_rolling: [PL.hidden_rolling, 0], liftoff_pitch_dip: [PL.liftoff_pitch_dip, 0],
  label_landing_roll_rotating: [PL.label_landing_roll_rotating, 0], off_pavement_moving_frames: [PL.off_pavement_moving_frames, 0], low_bank_landing_frames: [PL.low_bank_landing_frames, 0],
  // round 5 (r5Frame)
  postland_toflaps_frames: [PL.postland_toflaps_frames, 0], postland_toflaps_view_frames: [PL.postland_toflaps_view_frames, 0], low_roll_rate_frames: [PL.low_roll_rate_frames, 0], taxi_speed_mismatch_frames: [PL.taxi_speed_mismatch_frames, 0],
  label_lowpass_after_liftoff: [PL.label_lowpass_after_liftoff, 0], forced_low_bank_frames: [PL.forced_low_bank_frames, 0], forced_speed_drop_frames: [PL.forced_speed_drop_frames, 0], handover_rate_frames: [PL.handover_rate_frames, 0],
  // round 5 iteration 2 (r5i2Frame)
  bank_rock_episodes: [PL.bank_rock_episodes, 0], forced_roll_acc_frames: [PL.forced_roll_acc_frames, 0], ground_decel_frames: [PL.ground_decel_frames, 0],
  // round 5 iteration 3 (r5i3Frame)
  label_roll_backward: [PL.label_roll_backward, 0], route_runway_stop_frames: [PL.route_runway_stop_frames, 0],
  // round 6 (r6Frame; landing_roll_speed_rise above also takes landing_roll_rise_any, H4)
  ground_pos_step_frames: [PL.ground_pos_step_frames, 0], heli_ground_decel_frames: [PL.heli_ground_decel_frames, 0], bank_reversal_episodes: [PL.bank_reversal_episodes, 0],
  // round 6 iteration 2 (r6i2Frame)
  vs_reversal_episodes: [PL.vs_reversal_episodes, 0], touchdown_sink_episodes: [PL.touchdown_sink_episodes, 0], handover_vs_episodes: [PL.handover_vs_episodes, 0], liftoff_bank_episodes: [PL.liftoff_bank_episodes, 0],
  // round 7 (r7Frame; r6i2Frame beyond 4.5 km)
  ground_wag_episodes: [PL.ground_wag_episodes, 0], pirouette_episodes: [PL.pirouette_episodes, 0], vs_reversal_far_episodes: [PL.vs_reversal_far_episodes, 0],
  // round 7 iteration 2 (r7i2Frame)
  spot_turn_episodes: [PL.spot_turn_episodes, 0], standing_turn_episodes: [PL.standing_turn_episodes, 0], heli_hover_label_frames: [PL.heli_hover_label_frames, 0],
  // round 7 iteration 3 (r7i3Frame)
  doubleback_episodes: [PL.doubleback_episodes, 0], stop_surge_episodes: [PL.stop_surge_episodes, 0],
  // round 8 (r8Frame)
  label_wrong_end_episodes: [PL.label_wrong_end_episodes, 0], label_downwind_final_episodes: [PL.label_downwind_final_episodes, 0], label_leg_direction_episodes: [PL.label_leg_direction_episodes, 0], label_parallel_episodes: [PL.label_parallel_episodes, 0],
  side_slip_episodes: [PL.side_slip_episodes, 0], tail_low_frames: [PL.tail_low_frames, 0], model_frame_missing: [PL.model_frame_missing, 0],
  // round 9 (r9All / r9Frame)
  parked_driven_through: [PL.parked_driven_through, 0], line_swing_frames: [PL.line_swing_frames, 0], label_arriving_climb_frames: [PL.label_arriving_climb_frames, 0], label_arriving_away_frames: [PL.label_arriving_away_frames, 0], label_departing_in_frames: [PL.label_departing_in_frames, 0], label_base_away_frames: [PL.label_base_away_frames, 0],
  label_flight_on_ground_frames: [PL.label_flight_on_ground_frames, 0], heli_overrun_episodes: [PL.heli_overrun_episodes, 0],
  // round 10 (r10Frame)
  label_takeoff_rollout_frames: [PL.label_takeoff_rollout_frames, 0], pushed_back_faults: [PL.pushed_back_faults, 0] };
// (round 8) planted: the label rule fires on 'Downwind 28R' flown at 271 deg on a final, on 'Final 10L' and 'Low pass 28L' the wrong way, below 300 ft on the line; not on the same labels flown rightly
{ const F = labelFault, ok = F('Downwind 28R', 29, 900, false) === 'downwind' && F('Downwind 28R', 45, 200, true) === 'downwind' && F('Final 10L (provisional)', 180, 40, true) === 'end' && F('Low pass (touch-and-go or low approach) 28L', 92, 600, false) === 'end'
    && F('Downwind 28R', 175, 800, false) === null && F('Final 28R', 3, 40, true) === null && F('Base 28R', 90, 500, false) === null && F('Crosswind 28L', 88, 500, false) === null && F('Taxiing', 180, 0, true) === null
    && slipOf(0, -1, 30) > 25 && slipOf(1, 0, 88) < 25
    && (() => { const Rn = rwyEnd('28R'), Rs = rwyEnd('28L'), at = (R, b) => { const q = R.sgn > 0 ? -b : R.r.length + b; return [R.r.origin[0] + R.r.dir[0] * q, R.r.origin[1] + R.r.dir[1] * q, hdgOf(R.r, R.sgn)]; }; return parallelOf(...at(Rs, 800), Rn) && !parallelOf(...at(Rs, 800), Rs) && !parallelOf(...at(Rn, 800), Rn); })();
  // and the tail limit: a tail 4.34 m behind the wheels and 0.63 m up allows 7.76 deg on the ground, more with the wheels up, and nothing is limited where no tail point is known
  const TL = TRAFFIC.tailLimit, okT = !TL || (Math.abs(TL({ tail: { d: 4.34, h: 0.63 } }) * 180 / Math.PI - 7.76) < 0.02 && TL({ tail: { d: 4.34, h: 0.63 } }, 1) > TL({ tail: { d: 4.34, h: 0.63 } }) && TL({ type: 'ZZZZ' }) === null);
  CHECKS.planted_round8 = [ok && okT ? 0 : 1, 0]; }
// (round 9) planted: each rule fires on a planted fault and stays quiet on a sound case
{ const S = { x: 0, z: 0, hdg: 90, T: { L: 8, span: 11, R: 0.6, xMain: 2.7, xNose: 1, track: 2.5 } }, r = site.runways[0], u = r.dir, n = r.right, P0 = (al, ac, v = [u[0] * 40, u[1] * 40], up = 60) => { const x = r.origin[0] + u[0] * al + n[0] * ac, z = r.origin[1] + u[1] * al + n[1] * ac; return { x, z, y: site.groundY(x, z) + up, vx: v[0], vz: v[1] }; };
  const ok = inPlace(S.T, 3, 1, 0, S) && !inPlace(S.T, 0, 25, 90, S) && climbing([0, 3, 6, 9, 12], 500) && !climbing([0, 3, 6, 6.5, 9], 500) && leaving([100, 115, 130, 145], 10) && leaving([-100, -115, -130, -145], 10) && !leaving([100, 85, 70, 55], 10) && !leaving([-20, 5, 30, 55], 10)
    && linePair(P0(-800, 5), P0(200, -20)) && !linePair(P0(-800, 5), P0(200, 200)) && !linePair(P0(-800, 5), P0(200, 5, [n[0] * 40, n[1] * 40])) && !linePair(P0(-800, 5, undefined, 250), P0(200, 5))
    && steady([2000, 2015, 2030, 2045], [100, 100, 99, 98], 1, 300) && !steady([2000, 2015, 2030, 2045], [100, 97, 94, 91], 1, 300) && !steady([2000, 1985, 1970, 1955], [100, 100, 100, 100], 1, 300) && steady([2000, 1985, 1970, 1955], [100, 100, 101, 102], -1, 300) && !steady([2000, 1985, 1970, 1955], [100, 103, 106, 109], -1, 300)
    && onLine(P0(-800, 20)) && !onLine(P0(-800, 76)) && !onLine(P0(-800, -100)) && !onLine(P0(-800, 20, [n[0] * 40, n[1] * 40])) && !onLine(P0(r.length + 800, 20));
  CHECKS.planted_round9 = [ok ? 0 : 1, 0]; }
// (round 10) planted: the label on a roll-out that ends at taxi speed counts, on a touch-and-go and on a take-off from the ground it does not
{ const run = (F) => { let S = null, g = null, n = 0; for (const [gr, v, l, on = true] of F) { const r = rollout(S, g, gr, v, l, on); S = r[0]; n += r[1]; g = gr; } return n; }, A = [false, 30, 'final'], L = [true, 25, 'landing_roll'], T = [true, 15, 'takeoff_roll'], X = [true, 7, 'runway_taxi'], O = [true, 7, 'taxi', false], Z = [true, 0, 'runway_taxi'];
  CHECKS.planted_round10 = [run([A, L, T, T, O]) === 2 && run([A, L, X, T, X, Z]) === 1 && run([A, L, L, O]) === 0 && run([A, L, T, T, A]) === 0 && run([A, L, X, Z, T, T, O]) === 0 && run([[true, 0, 'line_up'], T, T, O]) === 0
    && !pushFaults([[0, 0, 0, 90], [1000, -0.45, 0, 91]]).length && pushFaults([[0, 0, 0, 90], [1000, 0, 0.45, 90]]).join() === 'side' && pushFaults([[0, 0, 0, 90], [1000, -0.9, 0, 90]]).join() === 'fast' ? 0 : 1, 0]; }
// (round 10) planted: 15 kt gained in the last 6 s, 12 kt lost, and 9 kt lost on a way of 4 s fire; 60 -> 54 kt in 6 s and a steady change of 1 kt/s over 20 s do not; 12 kt lost of which the reports give 5 is named, of which they give 3 is counted
{ const way = (vs) => { const q = []; let x = 0; vs.forEach((v, i) => { q.push([i * 100, x, 0]); x += v * KN * 0.1; }); return q; }, run = (n, f) => way(Array.from({ length: n }, (_, i) => f(i / 10))), J = (n, f) => Math.abs(landJump(run(n, f))[1]) > LJ_KT, K = (r) => { const q = run(60, (s) => 78 - Math.min(s, 5.2) * 2.4); q.forEach((p, i) => p[4] = i < 30 ? (78 - r * i / 26) * KN : null); return landJump(q).map(d => Math.abs(d) > LJ_KT); };
  const ok = J(200, (s) => 51 + Math.max(0, s - 14) * 2.5) && J(200, (s) => 78 - Math.max(0, s - 14) * 2) && J(40, (s) => 66 - 2.6 * s) && !J(200, (s) => 60 - Math.max(0, s - 14)) && !J(200, (s) => 78 - s) && !J(200, () => 60) && K(5)[0] && !K(5)[1] && K(3)[1];
  CHECKS.landing_speed_jumps = [PL.landing_speed_jumps, 0]; CHECKS.label_departing_unseen_frames = [PL.label_departing_unseen_frames, 0]; CHECKS.planted_landing_jump = [ok ? 0 : 1, 0]; }
// (iteration 2, F4) planted cases: each gate below must FIRE on its planted input and must NOT fire on its planted
// exception - a gate that cannot fire is dead code (ground_air_reappear read a field that was never stored)
{ const last = { t: 0, x: 0, y: 12, z: 0, gs: 0, ground: true, cls: 'single_hw' }, Dp = { x: -800, y: 45, z: -400, gs: 36, ground: false };
  const why = new Set(['hideSeg']), r1 = reappear(last, Dp, 48000, why, null), r2 = reappear(last, Dp, 48000, why, [{ t1: 47500, x: -790, y: 44, z: -405 }]);
  const r3 = reappear({ ...last, ground: false, gs: 36 }, { ...Dp, x: 40, z: -20 }, 1000, new Set(['cut']), null);
  // (round 4, E2) an air -> air re-appearance 2 s later 164 ft higher, or 70 deg off its heading, is a jump; one level and on
  // heading is not
  const La = { t: 0, x: 0, y: 100, z: 0, gs: 40, vs: 0, hdg: 270, ground: false, cls: 'single_hw' };
  const r4 = reappear(La, { x: -80, y: 150, z: 0, gs: 40, hdg: 270, ground: false }, 2000, new Set(['cut']), null), r5 = reappear(La, { x: -80, y: 100, z: 0, gs: 40, hdg: 200, ground: false }, 2000, new Set(['cut']), null),
    r6 = reappear(La, { x: -80, y: 101, z: 0, gs: 40, hdg: 272, ground: false }, 2000, new Set(['cut']), null);
  const ok = r1.gAir && r1.jump && !r1.m3 && r2.m3 && !r3.jump && r4.jump && r5.jump && !r6.jump;
  CHECKS.planted_reappear = [ok ? 0 : 1, 0]; }
{ const okLow = !inRwyBox(0, -700, 30, 300) && inRwyBox(site.runways[0].origin[0], site.runways[0].origin[1], 30, 300);
  CHECKS.planted_low_air_box = [okLow ? 0 : 1, 0]; }
// (iteration 3, F2) planted opening burst: a track first heard in the history burst - fixes 58 s, 50 s and 0 s old at the start
// - keeps all three when the burst is ingested as app.js does (recvOf, --open app); ingested at the start time (--open tstart)
// the two old ones are dropped (traffic.js: a new track's fix older than 45 s at its receive time). Must hold for the gate to see
// what the app draws in the first minute
{ const T0 = 1.8e12, fixesWith = (mode) => { const t3 = new Traffic({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site, parking: null, persist: false }); t3.setLookahead(60);
    const pay = (tt, lon) => ({ now: tt, ac: [{ hex: 'b0f001', t: 'C172', category: 'A1', lat: 37.662, lon, alt_baro: 1500, gs: 90, track: 270, _pt: tt / 1000 }] });
    for (const p of [pay(T0 - 58000, -122.110), pay(T0 - 50000, -122.1142), pay(T0, -122.1405)]) { const recv = mode === 'app' && p.now < T0 - 3000 ? p.now : T0; t3.ingest(parsePayload(p, recv), recv); }
    const tr = t3.tracks.get('b0f001'); return tr ? tr.fx.length : 0; };
  const nApp = fixesWith('app'), nOld = fixesWith('tstart'), okB = nApp === 3 && nOld === 1;
  CHECKS.planted_open_burst = [okB ? 0 : 1, 0]; PL.planted_open_burst = [nApp, nOld]; }
// reported, not gated: transitions without a take-off / landing plan (the straight fallback chord) - review round 2, finding 5
const INFO = { open: OPEN, lookahead_s: L, pushed_back: PL.pushed_back, silent_on_lane: PL.silent_on_lane, silent_on_lane_s: Math.round(PL.silent_on_lane_s), label_vertical_info: PL.label_vertical_info, air_float_runway_reported: PL.air_float_runway_reported, air_substall_reported: PL.air_substall_reported, label_taxi_stopped_tracks: PL.label_taxi_stopped_tracks, tg_checked: PL.tg_checked, m3_hidden_takeoffs: PL.m3_hidden_takeoffs, air_pair_close_reported: PL.air_pair_close_reported, transition_linear: traffic.counters.transitionLinear || 0, transition_plans: traffic.counters.transitionPlans || 0, transition_fallback: traffic.counters.transitionFallback || 0, teleports_per_h: +(PL.teleports / hrs).toFixed(1), window_reentries: PL.window_reentries, low_roll_rate_turn_frames: PL.low_roll_rate_turn_frames, handover_rate_raw_frames: PL.handover_rate_raw_frames, ground_decel_plan_frames: PL.ground_decel_plan_frames };
const FAILED = Object.entries(CHECKS).filter(([k, [v, lim]]) => v > lim).map(([k]) => k);
// end of the window: decide what is still open (contexts that would time out after it)
for (const tr of traffic.tracks.values()) for (const e of traffic.classifier.flush(tr, tEnd * 1000 + 3600e3)) traffic.event(e);

// ---- events vs the offline reference
const OFF = ['touch_and_go', 'full_stop_landing', 'takeoff', 'low_pass_unresolved', 'lift_off', 'touch_down', 'hover_taxi', 'runway_ground_move', 'landing_unresolved', 'low_transit', 'stop_and_go', 'low_approach_go_around'];
const inWin = traffic.events.filter(e => e.t >= pack.from * 1000 && e.t <= pack.until * 1000);
const cnt = {}; for (const e of inWin) { const r = cnt[e.type] || (cnt[e.type] = { total: 0, by_src: {}, by_end: {} }); r.total++; r.by_src[e.src] = (r.by_src[e.src] || 0) + 1; const k = e.rwy || '-'; r.by_end[k] = (r.by_end[k] || 0) + 1; }
const cmp = OFF.map(k => ({ type: k, live: cnt[k] ? cnt[k].total : 0, offline: REF && REF.counts[k] ? REF.counts[k].total : 0, live_src: cnt[k] ? cnt[k].by_src : {}, offline_src: REF && REF.counts[k] ? REF.counts[k].by_src : {} }));
// sequence sanity (hwd_events.json quality codes)
const code = { takeoff: 'T', full_stop_landing: 'L', touch_and_go: 'G', stop_and_go: 'S', low_approach_go_around: 'P', low_pass_unresolved: 'U', landing_unresolved: 'l' };
const byKey = new Map(); for (const e of traffic.events) if (code[e.type]) { if (!byKey.has(e.key)) byKey.set(e.key, []); byKey.get(e.key).push(e); }
const pairs = {}; for (const E of byKey.values()) { E.sort((p, q) => p.t - q.t); for (let i = 1; i < E.length; i++) if (E[i].t - E[i - 1].t < 3600e3) { const k = code[E[i - 1].type] + code[E[i].type]; pairs[k] = (pairs[k] || 0) + 1; } }
const kinds = {}; for (const e of inWin) kinds[e.kind] = (kinds[e.kind] || 0) + 1;

// ---- parking / scope / D1 at the end + over the run
const allTracks = [...traffic.tracks.values()];
const parkedNow = allTracks.filter(tr => tr.park);
const park = { parked_tracks_end: parkedNow.length, by_kind: {}, unspotted: 0, hangared: 0, park_events: inWin.filter(e => e.kind === 'park').length, unpark_events: inWin.filter(e => e.kind === 'unpark').length,
  hangar_in: inWin.filter(e => e.kind === 'hangar_in').length, hangar_out: inWin.filter(e => e.kind === 'hangar_out').length, spots_occupied: parking.occupancy().size };
for (const tr of parkedNow) { if (tr.park.inside) park.hangared++; else if (tr.park.spotId) park.by_kind[tr.park.kind] = (park.by_kind[tr.park.kind] || 0) + 1; else park.unspotted++; }
const parkEv = inWin.filter(e => e.kind === 'park'); park.park_events_matched = parkEv.filter(e => e.spot).length;
const kIdx = new Map(); park.park_event_list = parkEv.map(e => { const tr = EVER.get(e.key); if (!kIdx.has(e.key)) kIdx.set(e.key, kIdx.size + 1); return [kIdx.get(e.key), Math.round(e.t / 1000 - pack.from), (tr && tr.info.icao) || '?', e.spot || null, e.rule || null, (tr && tr.dims && +tr.dims.span.toFixed(1)) || null]; });
const scope = { end: {}, overflight_types: {}, overflight_categories: {}, hwd_types: {}, airliner_hwd: 0, overflight_with_runway_events: 0 };
const evByKey = new Map(); for (const e of traffic.events) { if (!evByKey.has(e.key)) evByKey.set(e.key, []); evByKey.get(e.key).push(e); }
const seenKeys = new Set(traffic.events.map(e => e.key));
for (const tr of allTracks) scope.end[tr.scope] = (scope.end[tr.scope] || 0) + 1;
scope.run = {}; scope.tracks_run = EVER.size;
for (const tr of EVER.values()) {
  scope.run[tr.scope] = (scope.run[tr.scope] || 0) + 1;
  if (false) scope.end[tr.scope] = (scope.end[tr.scope] || 0) + 1;
  if (tr.scope === 'overflight') { scope.overflight_types[tr.info.icao || '?'] = (scope.overflight_types[tr.info.icao || '?'] || 0) + 1; scope.overflight_categories[tr.info.category || '?'] = (scope.overflight_categories[tr.info.category || '?'] || 0) + 1;
    if ((evByKey.get(tr.key) || []).some(e => ['takeoff', 'landing', 'touch_and_go', 'stop_and_go', 'runway_taxi', 'lift_off', 'touch_down'].includes(e.kind))) scope.overflight_with_runway_events++; }
  if (tr.scope === 'hwd') scope.hwd_types[tr.info.icao || '?'] = (scope.hwd_types[tr.info.icao || '?'] || 0) + 1;
  if (tr.scope === 'hwd' && ['A3', 'A4', 'A5'].includes(tr.info.category)) { scope.airliner_hwd++; (scope.airliner_hwd_types = scope.airliner_hwd_types || []).push(`${tr.info.icao || '?'} ${tr.info.category}: ${(evByKey.get(tr.key) || []).map(e => e.kind).join(',')}`); }
}
scope.overflight_then_hwd = [...EVER.values()].filter(tr => tr.scope === 'hwd' && (evByKey.get(tr.key) || []).some(e => e.type === 'overflight')).length;
scope.overflight_tag_extra = [...evByKey.values()].reduce((n, E) => n + Math.max(0, E.filter(e => e.type === 'overflight').length - 1), 0);
scope.overflight_events = inWin.filter(e => e.kind === 'overflight').length; scope.scope_hwd_events = inWin.filter(e => e.kind === 'scope_hwd').length;
// D1
const d1 = { tracks_seen: seenKeys.size, tracks_end: allTracks.length, tracks: EVER.size, unmasked_with_identity: 0, masked: 0, masked_with_identity: 0, label_is_key: 0, leak_strings: LEAK.length, leaks_found: 0, synthetic_ladd_masked: null };
const outStrings = [];
for (const tr of allTracks) noteShown(tr);
for (const S of SHOWN.values()) for (const x of S) outStrings.push(x);
for (const tr of EVER.values()) {
  const I = tr.ident || {};
  if (I.masked) { d1.masked++; if (I.reg || I.callsign || I.operator || (I.label && I.label !== (I.icaoType || 'Aircraft'))) d1.masked_with_identity++; }
  if (I.label && I.label.toLowerCase() === String(tr.key).toLowerCase()) d1.label_is_key++;
  if (!I.masked && (I.reg || I.callsign)) d1.unmasked_with_identity++;
}
for (const e of traffic.events) outStrings.push(JSON.stringify({ ...e, key: undefined }));
const blob = outStrings.join('\n').toUpperCase();
for (const s of LEAK) if (blob.includes(s.toUpperCase())) d1.leaks_found++;
{ // a relay that did NOT mask: dbFlags 8 with registration and callsign must still come out type-only
  const a = normalizeAircraft({ hex: 'a12345', r: 'N12345', flight: 'N12345', t: 'C172', category: 'A1', dbFlags: 8, lat: 37.66, lon: -122.12, alt_baro: 'ground', _pt: 1 }, 1000);
  const I = identity({ ...a, reg: a.reg, flight: a.flight, icao: a.icao }, a.hex, null);
  d1.synthetic_ladd_masked = I.masked && !I.reg && !I.callsign && I.label === 'C172';
}
{ // review round 2, finding 7: a late D1 flag ('forget' from the relay, SSE or poll) leaves a type-only card that says LADD /
  // PIA (maskWhy 'd1'), no registration / callsign, and the track is not persisted
  const t2 = new Traffic({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site, parking: null, persist: false }); const nowS = 1.8e9;
  t2.ingest(parsePayload({ now: nowS * 1000, ac: [{ hex: 'a12345', r: 'N12345', flight: 'N12345', t: 'C172', category: 'A1', lat: 37.66, lon: -122.12, alt_baro: 'ground', _pt: nowS }] }, nowS * 1000), nowS * 1000);
  const before = t2.tracks.get('a12345'); const hadReg = !!(before && before.ident && before.ident.reg);
  t2.forget(['a12345']); const I2 = before && before.ident;
  d1.late_flag_forget_ok = hadReg && !!I2 && I2.masked && I2.maskWhy === 'd1' && !I2.reg && !I2.callsign && I2.label === 'C172' && !!before.fadeOut === !!before.disp.valid;
  CHECKS.d1_late_flag_forget = [d1.late_flag_forget_ok ? 0 : 1, 0]; if (!d1.late_flag_forget_ok) FAILED.push('d1_late_flag_forget');
}

const out = {
  name, pack: path.relative(ROOT, packPath), window: { from: new Date(pack.from * 1000).toISOString(), until: new Date(pack.until * 1000).toISOString() }, lookahead_s: L, hz: HZ,
  run: { wall_s: +((Date.now() - t0w) / 1000).toFixed(1), frames: M.frames, update_ms_p50: pct(M.updMs, 0.5), update_ms_p99: pct(M.updMs, 0.99), tracks_seen: seenKeys.size, tracks_end: allTracks.length, counters: traffic.counters, net: { routes: traffic.net.routes, routeFails: traffic.net.routeFails }, classifier: traffic.classifier.counters, flow: traffic.classifier.flow },
  events_vs_offline: cmp, events_by_kind: kinds, sequence_pairs: pairs,
  visible: { aircraft_frames: M.visFrames, ground: M.groundFrames, air: M.airFrames, provisional_frames: M.provisionalFrames, phases: M.phaseFrames, scope: M.scopeFrames },
  pavement: { fixed_wing_ground_frames: M.groundFrames, heli_ground_frames: M.heliGroundFrames, heli_unpaved_frames: M.heliUnpaved, off_site_osm_pavement_frames: M.offSite, off_pavement_frames: M.offPave, off_pavement_moving: M.offPaveMoving, off_pavement_on_route: M.offPaveRoute, off_pavement_aircraft: M.offPaveTracks.size, frac: M.groundFrames ? +(M.offPave / M.groundFrames).toFixed(4) : null,
    worst_cells_50m: [...M.offPaveCells.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8), in_building_frames: M.inBld, door_spot_nose_in_hangar_frames: M.inBldDoor, in_building_where: [...M.bldCells.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6) },
  overlaps: { frames: M.ovl, pairs: M.ovlPairs.size, pair_kinds: [...M.ovlPairs].reduce((o, k) => { const t = k.split(':')[1]; o[t] = (o[t] || 0) + 1; return o; }, {}) },
  motion: { limits: LIMS, jumps: M.jumps, exceed_frames: EXC,
    path_lateral: { ground: { p50: pct(DIST.g_plat, .5), p99: pct(DIST.g_plat, .99), max: pct(DIST.g_plat, 1), n: DIST.g_plat.length }, air: { p50: pct(DIST.a_plat, .5), p99: pct(DIST.a_plat, .99), max: pct(DIST.a_plat, 1), n: DIST.a_plat.length } },
    ground_crab_deg: { p50: pct(DIST.g_crab, .5), p99: pct(DIST.g_crab, .99), max: pct(DIST.g_crab, 1) },
    ground: { along: { p50: pct(DIST.g_along, .5), p99: pct(DIST.g_along, .99), max: pct(DIST.g_along, 1) }, lat: { p50: pct(DIST.g_lat, .5), p99: pct(DIST.g_lat, .99), max: pct(DIST.g_lat, 1) }, turn_dps: { p50: pct(DIST.g_w, .5), p99: pct(DIST.g_w, .99), max: pct(DIST.g_w, 1) }, n: DIST.g_along.length },
    air: { along: { p50: pct(DIST.a_along, .5), p99: pct(DIST.a_along, .99), max: pct(DIST.a_along, 1) }, lat: { p50: pct(DIST.a_lat, .5), p99: pct(DIST.a_lat, .99), max: pct(DIST.a_lat, 1) }, turn_dps: { p50: pct(DIST.a_w, .5), p99: pct(DIST.a_w, .99), max: pct(DIST.a_w, 1) }, vs_fpm: { p50: pct(DIST.a_vs, .5), p99: pct(DIST.a_vs, .99), max: pct(DIST.a_vs, 1) }, n: DIST.a_lat.length } },
  parking: park, scope, d1, physics: physics.stats, plausibility: PL, checks: CHECKS, checks_failed: FAILED, info: INFO,
};
if (DUMP) { for (const tr of traffic.tracks.values()) { const d = DUMP.get(tr.key); if (d) d.fx = tr.fx.map(f => [+(f.t / 1000).toFixed(1), +f.x.toFixed(1), +f.z.toFixed(1), f.g ? 1 : 0, f.ground ? 1 : 0, f.ph, f.gs]); }
  for (const [k, d] of DUMP) if (!d.fx) d.fx = [];
  fs.writeFileSync(path.join(ROOT, 'out', 'traffic', `dump_${name}${opt('tag', '')}.json`), JSON.stringify(Object.fromEntries(DUMP))); }
const TAG = opt('tag', '');
const jp = opt('json', path.join(ROOT, 'out', 'traffic', `run_${name}${TAG}.json`)); fs.mkdirSync(path.dirname(jp), { recursive: true }); fs.writeFileSync(jp, JSON.stringify(out, null, 1));
// ---- print
console.log(`== ${name} ${out.window.from} .. ${out.window.until}  (${out.run.wall_s} s wall, ${M.frames} frames, update p50 ${out.run.update_ms_p50} ms p99 ${out.run.update_ms_p99} ms)`);
console.log('events (window)        live  offline   live src / offline src');
for (const r of cmp) console.log(`  ${r.type.padEnd(24)} ${String(r.live).padStart(3)}  ${String(r.offline).padStart(4)}    ${JSON.stringify(r.live_src)} / ${JSON.stringify(r.offline_src)}`);
console.log('kinds', JSON.stringify(kinds)); console.log('pairs', JSON.stringify(pairs));
console.log('pavement', JSON.stringify(out.pavement)); console.log('overlaps', JSON.stringify(out.overlaps));
console.log('motion', JSON.stringify(out.motion)); console.log('parking', JSON.stringify(park)); console.log('scope', JSON.stringify(scope)); console.log('d1', JSON.stringify(d1));
console.log('counters', JSON.stringify(traffic.counters), 'net', JSON.stringify(out.run.net), 'flow', JSON.stringify(out.run.flow));
console.log('visible phases', JSON.stringify(M.phaseFrames));
console.log('plausibility', JSON.stringify({ ...PL, r4Log: undefined, r4i3Log: undefined, r5Log: undefined, r5i2Log: undefined, r5i3Log: undefined, r6Log: undefined, r6i2Log: undefined, r7Log: undefined, r8Log: undefined, r9Log: undefined, r10Log: undefined, teleLog: undefined, ghostLog: undefined, liftLog: undefined, hopLog: undefined, alignLog: undefined, newLog: undefined, m3Log: undefined, xLog: undefined }));
if (PL.m3Log.length) console.log('m3 hidden take-offs [t s, type, m from the last drawn ground pose, absent s, ft AGL at the fix, why]', JSON.stringify(PL.m3Log));
if (PL.teleLog.length) console.log('teleports [t s, type, scope, phase, m, absent s, why, engine|signal, longest fix gap s]', JSON.stringify(PL.teleLog));
if (PL.alignLog.length) console.log('misaligned [t s, type, kind, deg off the runway]', JSON.stringify(PL.alignLog));
if (PL.hopLog.length) console.log('hops [t s, type, max m from lift-off, max ft AGL]', JSON.stringify(PL.hopLog));
if (PL.newLog.length && args.includes('--log')) for (const r of PL.newLog) console.log('log', JSON.stringify(r));
if (PL.xLog.length && args.includes('--log')) for (const r of PL.xLog) console.log('xlog', JSON.stringify(r));
if (PL.r4Log.length && args.includes('--log')) for (const r of PL.r4Log) console.log('r4log', JSON.stringify(r));
if (PL.r4i3Log.length && args.includes('--log')) for (const r of PL.r4i3Log) console.log('r43log', JSON.stringify(r));
if (PL.r5Log.length && args.includes('--log')) for (const r of PL.r5Log) console.log('r5log', JSON.stringify(r));
if (PL.r5i2Log.length && args.includes('--log')) for (const r of PL.r5i2Log) console.log('r5i2log', JSON.stringify(r));
if (PL.r5i3Log.length && args.includes('--log')) for (const r of PL.r5i3Log) console.log('r5i3log', JSON.stringify(r));
if (PL.r6Log.length && args.includes('--log')) for (const r of PL.r6Log) console.log('r6log', JSON.stringify(r));
if (PL.r6i2Log.length && args.includes('--log')) for (const r of PL.r6i2Log) console.log('r6i2log', JSON.stringify(r));
if (PL.r7Log.length && args.includes('--log')) for (const r of PL.r7Log) console.log('r7log', JSON.stringify(r));
if (args.includes('--log')) for (const r of PL.landJumpLog) console.log('landlog', JSON.stringify(r));
if (PL.r8Log.length && args.includes('--log')) for (const r of PL.r8Log) console.log('r8log', JSON.stringify(r));
if (PL.r9Log.length && args.includes('--log')) for (const r of PL.r9Log) console.log('r9log', JSON.stringify(r));
if (PL.r10Log.length && args.includes('--log')) for (const r of PL.r10Log) console.log('r10log', JSON.stringify(r));
console.log('INFO', JSON.stringify(INFO));
console.log('CHECKS', Object.entries(CHECKS).map(([k, [v, lim]]) => `${k} ${v} (<= ${lim}) ${v > lim ? 'FAIL' : 'ok'}`).join(' | '));
console.log(FAILED.length ? 'RESULT: FAILED ' + FAILED.join(', ') : 'RESULT: ALL PLAUSIBILITY CHECKS PASSED');
if (args.includes('--strict') && FAILED.length) process.exitCode = 1;
