# Requests from the real-time workflow — close-out of the 4 Nov 2026 review

From: owner of `sfo_live_server.py`, `tools/live/**`, `js/live/{feed,traffic,ground,app,ui,entry,about,atc,stats}.js`,
`live.html`, `live.css`, `livetest.mjs`, `jobs/**` (except `jobs/extract2d.mjs`), `docs/research/realtime_impl.md`.
Evidence: `tools/live/invariants.mjs` at 10 Hz on the relay-merge replay of the new recording (`refs/cache/rec`, 4 Nov
17:43–18:33Z, checked 17:48:04–18:33:28Z), positions in the world frame (`wgs84ToWorld`). What changed on my side:
`docs/research/realtime_impl.md`, "Step 6". "Observed" = measured on that replay; "inferred" = reasoning.

## 1. Static workflow (`js/live/airport.js` mask, `data/sfo_pavement.*`, `data/sfo_taxigraph.js`)

Still open from `realtime_round2.md` §2a/§2b, restated with this recording (observed, review 4 Nov + my re-run):

- `offpave.mask` 24,512 frames, 27 aircraft (gear point off the rendered mask but on OSM); `offpave.union` 412 frames,
  15 aircraft (off both).
- **FBO / GA ramp**: LXJ392 E55P N392FX parked 25 min at world (−667, −962) = 37.62747, −122.38300 — on the OSM apron,
  off the rendered mask.
- **Taxi routes off the mask** (on OSM): (−902, 1197), (−905, 1100), (−1116, 902), (−1149, 1070) — AAL1732, UAL2322 and
  others taxiing out on the A / B / M area south of the B pier.
- **1L/1R crossing (taxiway W)**: cell (−350, 275) = 37.61633, −122.37940, off the mask AND the OSM net: 275 frames, all
  moving, 8 aircraft (SWA160, SKW5510, ACA739, UAL2177, JBU15, DAL361, DAL2078, SWA191) — the same corridor as §2a
  (FAA diagram AL-375 shows W crossing both runways; its exact position is the question asked there).
- Smaller cells off both: (−650, −175) and (−625, −275) (JAL2, UAL876), (−1300, −150) (UAL643), (−1500, −125) (SIA31).

Please add the FBO/GA ramp and the taxiway pieces above to the mask, and taxiway W across 1L/1R to the mask and the
taxi graph once its position is settled.

## 2. Bridges workflow (`js/live/gates.js`)

### 2a. `hurryUndock` no longer honours the requested duration (bridge.orphan)

`hurryUndock(g, s)` now runs `max(s, T)` with `T` = the path time at the datasheet's maximum rates. The traffic engine
learns of a departure only when its push-back is already under way (the real bridge was retracted BEFORE the push; the
data cannot show that), so it asks for `FAST_UNDOCK_S` = 5 s and holds the body at most `HOLD_CAP_MS` = 6 s
(`realtime_round2.md` §1a: holding it for the full retraction drew every push-back 1–2 min behind the data).

Observed, same traffic code, only gates.js differing: with the gates.js the 4 Nov reviewer ran (18:34Z) `bridge.orphan`
0 frames; with the working-tree gates.js (modified 20:06Z) **874–890 frames, 13 stands** — a bridge still > 50 %
extended with no aircraft within 10 m of its door target: E13/1 18 s (k 0.64, no aircraft near), G13/1 + G13/2 10 s
(door 23 m away), E12/1 9 s, D1/1 7 s, G9/1 + G9/2 7 s (SIA31's push from G9, 17:50:13Z), F21/1, E11/1, E6/1, B9/1, D10/1.

Inferred: on the screen these bridges hang extended toward an aircraft that is already pushing back. Please either
honour `s` for a departure's undock (the request is only made for departures and removals: `opt.fast`), or tell me the
duration you will use and I will hold the body until the cab is off the door (the trade-off is a lag of `T − 6 s`
behind the data on every push-back; the review asked for neither the lag nor the orphan).

### 2b. G8 bridge 1 rest cab vs a B77W at the stop (information)

With UAL1180 B77W at G8 the rest cab of bridge 1 is 2.1 m (0.9 R fuselage samples) from the fuselage at the B777
family stop and 0.9 m at 1.2 m past it (`tools/live/invariants.mjs` counted 4 fuselage points of its rectangular
fuselage inside the cab at 1.2 m past, 368 frames). The engine no longer lets a body run past its stop point (see
realtime_impl.md Step 6), so nothing is needed; noted because the raw reports of this aircraft at G8 lie ~9 m further
in than the B777 stop (median z 67 vs 76.6 m): either the B777 stop or the app's antenna offset for the 777
(0.2 L = 14.7 m, `traffic.js antOf`) is off for this airframe — see §3.

## 3. Aircraft / static workflows: antenna reference of the B777 (question)

`static_fixup.md` §1.6 measured the per-family ADS-B reference (A32x 1.8 m behind the nose, B737 9.4, E-Jets 13.4, A220
5.7 m). The B777 is not in that list. UAL1180 N2352U (B77W) parked at G8 on 4 Nov 17:51–17:52Z reported a median position
~9.6 m further along the stand axis than the app's B777 stop + 0.2 L antenna offset would put it. Please add the B777
(and B787 / A350) family references when you next run the per-family medians, so `antOf` can use them.

---------------------------------------------------------------------------------------------------------------------

# Round 2 (fix round of the close-out review, 2026-11-05): what changed, numbers, requests

Evidence: `tools/live/invariants.mjs` at 10 Hz on the relay-merge replay of **every recorded hour** (`refs/cache/rec`,
4 Nov 17:43:04 – 5 Nov 02:29:58Z, checked 17:48:04Z on: 8.70 h, 313,148 frames; 257 push-backs from contact stands), fed
with `gates_full` (the `/api/gates` payloads the browser gets; invariants.mjs now reads them lazily — a full day is ~1 MB of
JSON per minute — and keeps every engine event, `--events`). "Before" = the code at the start of this round (frozen copy:
js/live, js/aircraft, js/world, data, tools/live of 5 Nov 02:27Z, today's gates.js); "after" = the working tree. The
reviewer's 45-min window (17:48–18:33Z) was re-run traced for the cases named in the findings. Scratch scripts and outputs:
`scratchpad/r2/` (dep_signals.mjs, dep_join.py, cmp.py, run_inv.sh, run_trace.sh). One flysfo snapshot was fetched with
`tools/live/gatecheck.py fetch` (05 Nov 02:49:44Z, cached in `refs/cache/gate_truth/`, gitignored, listed by sync.py as
before) to measure SFO's actual off-block times. No browser renders.

## Departure timing measured on the recording (realtime-v6, bridges-v1)

For each of the 257 push-backs from contact stands, the raw reports of that aircraft at its stand before the push
(observed; `dep_signals.mjs` + `dep_join.py`, push = first raw motion > 2 m, else the engine's off-block):

| Signal | n | lead before the push, s (p10 / p25 / p50 / p75 / p90) | note |
|---|---|---|---|
| transponder on again at the stand (first report after > 10 min silence) | 223 of 257 (87 %) | 9 / 44 / 138 / 369 / 1,173 | 26 > 15 min, 9 > 30 min, 0 > 60 min |
| first report at the stand with the departure callsign | 257 | 3 / 40 / 148 / 516 / 1,701 | appears with the transponder |
| first report with the departure squawk | 245 | 8 / 47 / 152 / 516 / 1,408 | idem |
| the 28 that kept transmitting since arrival: callsign change / squawk change | 18 / 25 | 18–115 min / 5–38 min before the push | too early to time a retraction |
| SFO scheduled off-block (as of the 18:01Z snapshot) | 100 | push − sched: −1,794 / −265 / 96 / 754 / 5,261 | within 5 min for 38 of 100 |
| SFO actual off-block (02:49Z snapshot) | 62 | push − actual: 12 / 54 / 153 / 324 / 837 | published only after the event |

Inferred: the only usable early signal in the data is the transponder coming on at the stand. traffic.js
`departureSignal()` = that (`xpdrOnAt`: a parked aircraft heard again where it is parked after ≥ 10 min of silence, or a
track first heard parked ≥ 10 min after the feed started). On it, `earlyUndock()` → `onGateChange(g, null, {early})` →
gates.js `undockEarly()` (sheet rates; the aircraft stays drawn on its stand). An aircraft already signalled when it settles
is not docked at all. A signal with no push within `EARLY_MAX_MS` = 30 min (4 % of the leads), or the aircraft falling
silent again at its stand, is taken back (`cancelEarly` → syncBridge re-docks → gates.js `redock`). On the replay (after):
203 signals (120 retractions of a docked bridge, 83 no-dock), 175 (86 %) followed by the push within 30 min (lead p10 / p50
/ p90 39 / 170 / 873 s), 28 not; 42 taken back (36 silent again, 6 no push in 30 min).

The fallback hold (ctlGround): `pushClearEta(G) > 0` **or** `extension(G) > 0.5` (the owner's rule: a departure never
leaves its bridge > 50 % extended), ≤ `HOLD_MAX_MS` 60 s (never reached on the replay), with the retraction hurried
(gates.js `hurryUndock`) as soon as the body is held while its target moves; the body then catches up at ≤ 1 m/s over the
push speed. A re-placement (fade) of a body whose bridge is still out waits the same way (`cutHeldForBridge`). The squeeze
fallback (`a.dur = s * 1000 * k`) is gone from app.js and invariants.mjs.

## Dispositions (numbers: all hours before → after unless "window")

| Finding | Disposition | Root cause / change | Evidence |
|---|---|---|---|
| realtime-v1 (major) JAL2 wrong-way swing into A1 | fixed | `dockPath()` replaces the Bezier: the body's own unicycle drive from its pose and heading, single turn when it fits, R 12–60 m, aligned ≥ max(8 m, 0.25 L) before the stop; else a straight drive (stop ≤ 30° off the nose) or no silent dock. Target heading = the drive's heading; steering aims at the drive's main-gear track 0.5 R + 4 m ahead (`o.look`) — with the old 5 m look-ahead the B77W turned at its 8 m steering limit and snaked ±10°. | window trace 868056: body heading 28.1 → 22 → 14.8 → −1.1 → −14.8 → −22.0 → −20.3, one left turn at ≤ 3.3°/s, body ≤ 3 m from its target (before: 29.7 → 54.6 → −68.0 → −19, 13.8°/s, 24.5 m); raw 28.1 → 343.1 single left turn. 4 other silent docks unchanged (SKW6276, AAL76, AAL1849; SKW5970 is now data-driven). All hours: silent docks 58 → 49, 12 straight, 84 refused (no drive fits) |
| realtime-v2 (major) pavement | rejected here (static data) | the remaining cells are off the rendered mask AND the OSM net; the drawn positions follow the data (the gear points are the reported tracks). | all hours: offpave.mask 567,115 → 566,714 frames (263 aircraft), offpave.union 147,399 → 147,147 (158). Cells for the static track below (§R2.3) |
| realtime-v3 (minor) push recognised late | fixed | a track never seen moving forward (`fwdSeen`: a chord within 60° of the nose, or > 10 kt; kept in the turn memo) is a push-back on its first chord against the nose; a candidate report moves along its chord (no forward dead reckoning); a push stand found on a later report is written into the off-block event. | window off-blocks: UAL2322 B2 18:18:33.4 → 18:18:26.8, SKW5510 F5 18:04:22.0 → 18:04:16.0 (stand F5 kept), UAL2177 E7 18:12:29.5 → 18:12:26.4; UAL875 B11S 18:29:40.8 unchanged (its first chords were < 3 m). gnd.spin window 15 → 14. All hours: pushFirstSeen 150, pushCand 225 → 65 |
| realtime-v4 (minor) overshoot + reverse | fixed | the silent-dock speed profile stays under √(2·0.5·remaining); dead reckoning into a stop mark brakes at 0.5 m/s²; a body at rest up to 12 m in front of the data's parked pose is accepted while it is not > 2 m past the type's stop mark and not in a rest bridge. | window: SKW5970 F5 overshoot 2.8 → ~1 m past the mark, reversal 2.6 m (before) / 9 m (intermediate) → 0; AAL1849 B20 reversal 0.6 m → 0 (0.8 m past, accepted). All hours gnd.reverse 196 frames / 13 aircraft → 260 / 4 (EIN961 83 frames at a 22:54:53Z data glitch that re-placed 5 aircraft at once) |
| realtime-v5 (minor) fade re-placements | partly fixed | push ends: tow pivot about the main gear (≤ 1.5°/s, then the < 8 m residual is accepted); stands: residual up to 4 m / 15° accepted outside rest bridges, ×1.5 lock heading tolerance while docked, lock kept once the departure is signalled; heading-less parked bodies keep their drawn heading. **Rejected** for VJT720 / EJM750: their 90° / 93° change is the first true_heading report (VJT720 298.1° after 239 s of heading-less reports, EJM750 300.9° after 111 s) — the guess is corrected, not kept. | window cut.gnd_sfo 8 → 2 (only those two). All hours cut.gnd_sfo 208 events / 133 aircraft → 141 / 92; cut_repark 184 → 117 |
| realtime-v6 (minor) bridge > 50 % extended after the push | fixed (12 ghost cases left) | see "Departure timing" above: early undock on the transponder signal, hold until pushClearEta 0 and extension ≤ 0.5, hurried retraction, re-placements held. Remaining: 12 bridges (G7, G13, G1, E8 ...) docked to a SILENT aircraft that a live arrival drives into (GroundPhysics ghost → removed at once, k 0.99, 17–24 s of hurried retraction); the early removal I added (arrival heading into that stand) did not catch them — those ghosts were not the stand's occupant of record. | all hours bridge.orphan 14,395 frames / 88 stands → 1,824 / 12; bridge.attached.moving 0 → 0; window 973 → 0. Cost: lag.gnd_30m 19,848 → 24,811 frames (97 → 116 aircraft; e.g. UAL543 / AAL491 / UAL1046 pushes held 30–60 s), bridgeHoldMoving 1,146 s over 279 off-blocks; holdCapped 0 |
| realtime-v7 (minor) card shows the later departure | fixed | `planFor`: for a same-number turn, the record of the stand the aircraft is at; off a stand, the arrival while its block-in is pending (< 10 min ago or ahead). | card replay ab3a0c (UAL743): 'SFO → MCO' 1,513 rows → 'GEG → SFO · per SFO', 'Gate E6 · per SFO ✓ (arrival gate)'; the VRS note that remains is genuine (VRS says BOI → SFO) |
| realtime-v8 (minor) line-up / roll start | partly fixed | 'Lined up' only once the drawn body is within 15° of the runway heading (displayPhase); a rolling target while the label still says lined up counts as roll lag in the checker. The ramp of the back-dated start was tried and **reverted**: it made lag.roll 507 → 557 and lag.air 0 → 202 frames (window) — the body accelerates less toward a ramped target. The fixer's "~4 s late" claim is **refuted**: AAL1732's rolling report (17:58:35.66Z) was sent by the relay at 36.83 (1.2 s); the lag comes from the 8.6 s report gap in which the roll began. | all hours rwy.lineup_hdg 224 frames / 41 aircraft → 0; lag.roll_100m 2,242 → 2,242; gnd.acc.runway 15,289 → 15,289 |
| orch-2 (major) F19 / F20 1.9 m on SFO's path | fixed | `standFits` applies `types_ok` on SFO's path where `types_ok_all_paths` (F19, F20); `blocked()` honours `excl_types` both ways (`exclTypeHits`; `'@N:T'` entries; a silent neighbour is replaced like `excl`); `docking()` skips blocked stands. The checker's APP model (tools/stands/geom.py `accepted_types(app_rule=True)`) now models the same rule — a one-line change in the static track's file, see §R2.3. | `python3 tools/sat/check.py`: APP ISSUES 1 → 0, ISSUES 0 → 0. Unit test (scratch t_excl.mjs): 10/10 (F19 B772 blocks F18 / F20 and back; C9 B763 ↔ C11; C8 B752 ↔ C10; a silent neighbour does not block SFO's path) |

## Found on the all-hours replay and fixed (not in the findings)

| Class | Before → after (all hours) | Root cause / change |
|---|---|---|
| bridge.hit.fus / hit_at_rest | 52,379 / 51,856 frames (11 aircraft) → 310 / 322 (6) | (1) `gateByName` matched SFO's **C9V** (the MARS position for a 767) to **C9** (C9 is C9V's base and comes first): DAL672 B763 was parked 11.6 m beside C9's lead-in with C9 L1's rest cab in its fuselage for 68 min. Exact name first now. (2) UAL878 B77W came to rest 1.1 m past G8's stop with G8 L1's drive column / stair in its fuselage for 18 min: a rest pose past the stop is accepted only outside the rest bridges (`fusInRestBridge`). |
| building | 486 → 0 | (same; AAR212 / DLH455 A359) |
| overlap.gnd | 1,646 frames (30 pairs) → 660 (24) | a body driving into its stand (data already stopped there, body not yet at the pose) was checked by GroundPhysics at its stand pose; now it is a moving body, so a silent aircraft in its way is removed before the contact (EVA028 through EVA018 at A1, 1,283 m², gone). Left: N7378S / VJT720 (both parked, 1 m², free parking), AAL2651 / AAL2846, JAL2 / KLM373 ... |
| phase.gate_far_from_stand | 520 → 213 | (the C9V and silent-dock fixes) |
| clear.taxi | 265 → 169 | |

## Unchanged, with the reason

- `lag.gnd_30m.other_airfield`, `cut.*_other`, `vert.float.other_airfield`, `air.*`, `rwy.roll_hdg`, `gnd.acc.runway`:
  untouched code paths (other airfields, air, runway rolls); identical counts.
- `clear.stand` 90,121 → 91,127: JTL904 / LXJ511 business jets 2.98 m apart for 97 min (free parking at the FBO ramp,
  below the 3 m code A/B clearance; GroundPhysics keeps them non-overlapping only), UAL2416 / UAL638 at D7 / D6 3.86 m
  (surveyed stands, static data).
- Runway truth: landings 273, take-offs 284 — 0 missed, 0 wrong runway, both runs.

## R2.1 Bridges track (`js/live/gates.js`)

1. The Round 2 API is used as specified: `undockEarly` on traffic.js `earlyUndock` (`opt.early`), `redock` via the same-type
   `setOccupant`, `hurryUndock` on `opt.fast`, `pushClearEta` / `undockEta` / `extension` as `traffic.pushClearEta` /
   `undockEta` / `bridgeK`. bridge.orphan 14,395 → 1,824 frames; 0 in the review window.
2. Rest bridges touched by aircraft on the replay (after; each `k` 0 = at rest): D5 L1 tunnel by UAL626 A319 taxiing past at
   2.6 m/s (21:51:50Z, 149 frames, world (−490, 234)); G5 L1 cab by DLH454 A359 creeping in (20:38:45Z, 46); A2 L2 tunnel by
   KLM373 B772 at the gate (20:23:27Z, 38); E9 L1 cab by UAL2262 (00:24:01Z, 33); G1 L2 tunnel by UAL59's wing (00:19:56Z,
   35). Please check whether these rest poses clear the stands' lead-ins / neighbouring taxilanes; I will trace the bodies.
3. G8 L1 at rest is ~2 m from a B777 at its stop (drive column, stair): any overshoot meets it (UAL878, 4 Nov 02:12Z).

## R2.2 Aircraft / static: B777 antenna (unchanged request §3)

## R2.3 Static track (`tools/stands/*`, `data/sfo_pavement.*`, the mask)

1. **tools/stands/geom.py** `accepted_types(app_rule=True)`: one line changed by me so that the APP view models the new
   standFits (types_ok on SFO's path where `types_ok_all_paths`); please keep it and update the docstrings of geom.py /
   check_stands.py (lines 7–11: "no types_ok on SFO's path" is no longer true for F19 / F20). `excl_types` needs nothing in
   the checker (the APP pairs are ≥ 3 m now).
2. Off both the mask and the OSM net, all hours (after; cells of 25 m, frames / aircraft): (−550, −350) 37.62196,
   −122.38167 553 / 30 (FFT1229, DAL977, ASA613 ... all moving); (−550, −375) 315 / 29; (−525, −375) 263 / 24;
   (−650, −175) 155 / 15; (−350, 300) 153 / 14 (taxiway W across 1L/1R); (−1450, −175) 37.62038, −122.39186 870 / 12
   (UAL1175, UAL369, ANA7 — G/F apron edge); (−1050, 1025) 633 / 7 (south of pier B); (−1400, −50) 252 / 7; (−600, −250)
   115 / 7; (−800, −925) FBO ramp. Please add them, or tell me which are not pavement.

---------------------------------------------------------------------------------------------------------------------

# Round 2 of closeout2 (5 Nov 2026): fixes for the verifier findings v1–v10 of wf_14fa97a9

What changed is in `docs/research/realtime_impl.md`, "Step 8". The numbers come from `tools/live/invariants.mjs`, run at
10 Hz on the relay-merge replay of the recording, with `gates_full`:
- Stream: `tools/live/build_stream.py --gates-full` over `refs/cache/rec`, built at the start of this round.
- Span: 4 Nov 17:43:04Z to 5 Nov 08:59:58Z, checked from 17:48:04Z: **15.20 h, 547,145 frames**, 415 landings and 429
  take-offs.
- The verifier's run was 8.7 h. The hours recorded after 09:00Z on 5 Nov are NOT in this replay: "before" and "after"
  must run on the same stream, and one pair of 24-h runs takes about 5 h on the shared 4 CPUs. Anyone can rebuild it
  with `build_stream.py`.
- "Before" = a frozen copy of the tree at the start of this round: traffic.js `c4e94ad2…`, which is the code the verifier
  ran.
- "After" = a frozen copy of the final code: traffic.js `4ff3753c…`, ground.js `0a5d8f0b…`.
- Both use the same gates.js (`6a0aef2d…`) and the same data. Both use this round's invariants.mjs, so every class
  compares one to one.
- Targeted window traces were run for the named cases (scratch `r3/t_*`).
- `python3 tools/sat/check.py`: APP ISSUES 0, ISSUES 0, WARNINGS 17. Unit test of the stand rules (scratch
  `r3/scripts/t_excl3.mjs`, which calls `blocked` / `matchGate` / `occupy` directly): 8/8.
- No browser renders.

## New checker classes (tools/live/invariants.mjs)

They read the engine's own flags, so they do not depend on the code root.

| Class | Meaning |
|---|---|
| `bridge.dock_flap` (+ `meta.flap`) | A dock within 30 s of the previous undock at the same stand, one count per event. `meta.flap` also holds docks / undocks / locks / unlocks per track. |
| `bridge.parked_undocked` | At rest at a contact stand for > 180 s with bridges < 50 % extended, not signalled / leaving / pushing. The engine never asked for its bridge. |
| `bridge.refused` | The same, but the engine asked and gates.js docks none of the stand's bridges at the drawn pose. |
| `rwy.lineup_hdg` | Now reads the ENGINE's phase at display time (v7). The old label-based count is `rwy.lineup_hdg.label`. |
| `--allkeys cls,…` | Lists every key of those classes in the report (`all`), not only the top 12. |

## Classes and counters (all hours, before → after)

| Class | before frames / keys | after frames / keys |
|---|---|---|
| `bridge.orphan` | 4,672 / 23 | 5,323 / 31 |
| `bridge.hit.fus` | 2,036 / 12 | 1,717 / 7 |
| `bridge.hit_at_rest` | 1,296 / 11 | 873 / 7 |
| `bridge.hit.wing` | 297 / 3 | 35 / 1 |
| `bridge.hit.tail` | 386 / 2 | 383 / 1 |
| `bridge.dock_flap` | 31,177 / 7 | 0 / 0 |
| `bridge.parked_undocked` | 48,967 / 5 | 1 / 1 |
| `bridge.refused` | 6,987,287 / 101 | 1,079,108 / 19 |
| `building` | 803 / 1 | 803 / 1 |
| `overlap.gnd` | 1,471 / 50 | 948 / 35 |
| `clear.stand` | 300,555 / 18 | 414,634 / 12 |
| `clear.taxi` | 322 / 51 | 209 / 36 |
| `cut.gnd_sfo` | 261 / 163 | 280 / 173 |
| `gnd.reverse` | 260 / 4 | 10 / 3 |
| `gnd.spin` | 235 / 53 | 256 / 52 |
| `gnd.acc.taxi` | 506 / 115 | 497 / 114 |
| `lag.gnd_30m` | 45,191 / 173 | 40,953 / 170 |
| `phase.gate_far_from_stand` | 334 / 8 | 368 / 8 |
| `phase.flicker` | 395 / 127 | 384 / 124 |
| `rwy.lineup_hdg` | 337 / 59 | 337 / 59 |
| `rwy.lineup_hdg.label` | 0 / 0 | 0 / 0 |
| `rwy.roll_hdg` | 557 / 16 | 557 / 16 |
| `lag.roll_100m` | 3,305 / 23 | 3,305 / 23 |
| `offpave.mask` | 1,375,355 / 377 | 1,375,584 / 377 |
| `offpave.union` | 471,050 / 236 | 471,479 / 237 |

Unchanged (identical counts): `air.acc`, `air.lat`, `air.turn`, `air.vacc`, `cut.air_other`, `cut.air_sfo`, `cut.gnd_other`, `gnd.jerk`, `gnd.speed.taxi`, `lag.air_150m`, `phase.gndphase_in_air`, `phase.pushback_forward`, `rwy.change.final`, `rwy.truth.landing_extra`, `rwy.truth.landing_missed`, `rwy.truth.takeoff_extra`, `vert.float.other_airfield`.
Other changed: `gnd.acc.runway` 22,834 / 222 → 22,799 / 222; `lag.gnd_30m.other_airfield` 316,884 / 254 → 317,219 / 255.

| Engine counter | before | after |
|---|---|---|
| meta.flap docks | 31,628 | 445 |
| meta.flap undocks | 31,585 | 402 |
| meta.flap locks | 40,161 | 2,063 |
| meta.flap unlocks | 40,091 | 1,992 |
| meta.flap dockFlaps | 31,177 | 0 |
| meta.flap lockFlaps | 38,190 | 102 |
| silentDocks | 64 | 73 |
| silentDockHere | - | 13 |
| silentDockStraight | 17 | 18 |
| silentDockBehind | 151 | 96 |
| silentDockConflict | - | 12 |
| silentDockHolds | - | - |
| movingLost | 1,002 | 995 |
| ghostAhead | 21 | 18 |
| ghostAheadKept | - | 511 |
| aheadSkipPlan | - | 30 |
| bridgeAhead | - | 49 |
| drop_ghost | 46 | 32 |
| drop_replaced | 33 | 27 |
| dropWaitCut | - | 11 |
| earlyUndocks | 186 | 212 |
| earlyNoDock | 119 | 97 |
| earlyCancelled | 68 | 57 |
| restAccepted | 140 | 87 |
| restAcceptedPast | 304 | 338 |
| restNoBridge | - | 11 |
| restInBridgeOff | - | 1 |
| unlockReach | - | - |
| parkAtStopReach | - | 150 |
| intoTerminal | - | 56 |
| drOvershoot | - | 78 |
| firstAtStand | - | 3 |
| inBlockStale | - | 20 |
| towPivotS | 2,342 | 1,962 |
| cutHeldForBridge | 26 | 29 |
| cut_repark | 204 | 189 |
| inBlockDup | 4 | 2 |
| exclTypeConflict | - | 2 |
| sfoStandRefused | - | 1 |

## Dispositions (v1–v10 of the wf_14fa97a9 verifier; numbers are all hours, before → after, unless "window")

| Finding | Disposition | Root cause / change | Evidence |
|---|---|---|---|
| v1 (major) ghost-ahead removals of aircraft that were really parked | fixed | **Root cause:** the round-2 rule removed a silent occupant whenever an arrival 300–400 m away headed roughly toward its stand. It used the callsign `planStand` and needed only ≥ 2 min of silence, and silence proves nothing at a stand.<br>**Now** an occupant is removed ahead of an arrival only when both hold:<br>(1) Geometry: the arrival's own report is on that stand's lead-in, ≤ max(60 m, 1.5 L) short of the stop, lateral ≤ 4 m + 8 %, within 20° of the stand heading (`onLeadInClose`).<br>(2) SFO's evidence that the occupant left (`stalePlanGone`): its departure's actual block-out is past, or all its stand windows there have ended, or SFO allocates the stand to the arrival's own ARRIVAL record now and lists no window of the occupant there.<br>The arrival's stand comes from its arrival record (`arrStand`), never from `planStand`. Without evidence the occupant stays drawn and at most its bridge starts back (v10). | 'ahead' removals 21 → 18, each with evidence (evidence: window 12, alloc 5, blockout 1).<br>Removed occupants heard again later at the same stand: 13 aircraft / 801 aircraft-min → 0 / 0. The verifier counted 10 / 506 on 8.7 h.<br>exclType removals 3 → 0.<br>The duplicate / repeated in-blocks are gone: UAL194 G6, UAL2610 E12, UAL300 F19, ASA595 B13, UAL2225 F21, UAL2262 E9, UAL755 F17, UAL1777 E2, UAL1149 D15, UAL2400 D12, UAL796 F21, SKW250X B24.<br>UAL2262 no longer enters E9 L1's rest cab. |
| v2 (major) rest acceptance vs lock tolerance: dock / undock flapping | fixed | **One tolerance.** The lock keeps the parked-pose estimate it was accepted against (`lock.ref`). It is released only when the estimate has moved by more than LOCK_M / LOCK_DEG since then AND lies outside them from the lock.<br>**Bridge reach** is part of the acceptance:<br>- A rest pose with a residual at a contact stand is kept only where the stand's L1 bridge docks it, or where the bridge cannot dock the parked pose either (`restDockOk`). `traffic.canDock` = gates.js `makePlan` on that pose, hooked in app.js and invariants.mjs.<br>- A lock the bridge cannot reach is released when the parked pose is reachable (`lockOutOfReach`).<br>- Reports up to 15 m short of the stop are parked at the stop when only the stop is in reach (`updatePark`, inferred).<br>**Checker:** new classes `bridge.dock_flap`, `bridge.parked_undocked` and `bridge.refused`, plus `meta.flap`. | docks / undocks / locks / unlocks: 31,628 / 31,585 / 40,161 / 40,091 → 445 / 402 / 2,063 / 1,992 (meta.flap).<br>bridge.dock_flap 31,177 → 0. DAL2267 C5 (18,089 pairs) and SKW5970 F5 (13,086) → 0.<br>bridge.parked_undocked 48,967 frames / 5 → 1 frame / 1.<br>bridge.refused 6.99 M frames / 101 aircraft → 1.08 M frames / 19 aircraft. What is left is listed in R3.2. |
| v3 (major) silent docks lost at / just past the stop | fixed | (1) **'here'**: a silent arrival already at the stop (−3 m ≤ along < 3 m, lateral < 3 m, < 15° off) is docked where it is (`path.here`).<br>(2) **Dead reckoning** of an arrival stops at the stop mark of the contact stand whose lead-in its last report is on (`drStand`: ≤ 150 m out, lateral ≤ 8 m + 10 %, ≤ 35°, SFO's stand preferred). This holds with or without a dock or a matched stand.<br>(3) An arrival matched to its stand only after it went silent now logs its in-block (`silent: 'stale'`). | In-blocked again: DAL1920 C11 19:08:18Z, UAL1905 D7 19:29:28Z, SWA2766 D6 21:35:41Z, AAL3176 B27 21:50:26Z.<br>UAL1372 D8 19:14:49Z: it stopped 3.8 m short of D8's stop and 3.4 m beside its lead-in (raw reports), so neither 'here' nor a straight drive applies. It is placed at D8 when it goes stale, and its in-block is now logged (window `t_ual1372_a5b`; R3.1 asks about D8's lead-in).<br>silentDocks 64 → 73 (here 13); movingLost 1,002 → 995; stale in-blocks 20: 19 arrivals with no in-block at all before, plus UAL1914 D15, now logged at its arrival (00:56Z) instead of 01:58Z after a false removal. 16 of them later push from that same stand. |
| v4 (major) long silent drives through other aircraft | fixed | The drive is checked against every aircraft drawn on the ground: planforms every 3 m along the path, no margin (`driveConflict`).<br>- A conflict refuses the docking.<br>- One that appears during the drive holds it (`silentHold`: the next 20 m checked every 0.5 s, the drive clock frozen).<br>A silent docking waits DOCK_WAIT_MS before its bridge moves, like a reported arrival. That wait is the window in which resuming data can still move the aircraft. A silent aircraft cannot confirm its stop any other way. | UAL2225 A319 no longer drives through UAL1554 (that overlap, 77 frames → 0). It is re-placed 72.7 m back when the data resumes; that jump is in the data itself.<br>silentDockConflict refusals 12; silentDockHolds 0. |
| v5 (major) orch-2 stand rules contradicted by the recording | fixed (data questions → static track, R3.1) | `excl_types` no longer block (`blocked()`) and no longer remove a silent neighbour (`occupy()`). A conflict is logged (`excl-type-conflict`) and only steers a silent docking's geometric candidates.<br>`types_ok` on SFO's path also accepts a smaller member of a listed type's stop-point family (`typesOkHas`: same `familyOf`, span and length ≤ a listed type; B38M under B39M at F19).<br>Refused SFO allocations are logged (`sfo-stand-refused`). | UAL626 B38M F19 in-block 19:02:44Z (src sfo) is back. UAL2467 F20 20:47:56Z is back.<br>exclType removals → 0: UAL2358 stays at F19 from 20:16Z; DAL363 stays at C8 23:21–00:31Z; UAL574 stays at F20.<br>excl-type-conflict 2: UAL2467 F20 vs F19 B772, ACA566 C10 vs C8 B752. sfo-stand-refused 1: UAL649 D5, 'class'.<br>`check.py`: APP ISSUES 0, ISSUES 0. `t_excl3.mjs` 8/8. `TR.__standFits` never existed; the test now goes through `matchGate` / `blocked` / `occupy`. |
| v6 (minor) 'silent' early cancel plus a 30-min block | fixed (retraction delay deferred) | A 'silent' cancel now needs XPDR_OFF_MS (10 min) without a report at the stand (before: `tr.stale`, 75 s). It uses up the signal (`xpdrOnAt` cleared) without blocking the next one. Only 'no push' blocks. | Cancels: silent 60 → 20, no push 8 → 17. Cancel followed by the push within 30 min: 40 → 13.<br>**Deferred:** moving the retraction start toward the measured lead.<br>- The only usable early signal is the transponder coming on at the stand: lead p10 / p50 / p90 33 / 169 / 982 s before the push.<br>- SFO's scheduled off-block is too noisy (push − sched: p10 −30 min, p90 +88 min; Round 2 table).<br>Delaying the start would leave the bridge > 50 % out at more pushes. |
| v7 (minor) `rwy.lineup_hdg` drop came from relabelling | metric fixed; steering change rejected (evidence) | `rwy.lineup_hdg` now reads the engine's phase at display time (`tr.phaseAt`), not the label. The label count is kept as `rwy.lineup_hdg.label`. | Engine-phase count: 337 frames / 59 aircraft in both runs, max 10 frames (1.0 s) per episode. Each is the last second of the turn onto the runway at < 0.5 m/s (SKW5937, SKW6440, UAL901: 10 frames each). The body does reach the runway heading, so the steering is not changed.<br>rwy.lineup_hdg.label 0. rwy.roll_hdg and lag.roll_100m unchanged. |
| v8 (minor) first report rolls the body forward | fixed | The first reports of a slow ground track (< 8 kt) carry no velocity until one gives a chord (`dirUnknown`). A first moving report without a heading at a contact stand takes the stand's heading (nose in) and may be a push (`firstAtStand`, `pushOk`). | Window on the final code (`t_v8_a6`): UAL2322 at B2 stays at (−997.4, 588.6) until its push starts at 18:18:29.5Z, so 0 m of forward roll (was 3.3 m). Off-block 18:18:26.8Z.<br>Off-block events 431 → 430; pushFirstSeen 190 → 189. |
| v9 (minor) tow pivot; re-placement held for the bridge | fixed | (1) The tow pivot runs only while the machine phase is push-back, or ≤ TOW_MS (90 s) after it (`towOn`).<br>(2) A re-placement waits for the bridge only while the data is within CUT_HOLD_M (100 m). Otherwise the bridge is hurried and the body fades at once. | towPivotS 2,342 → 1,962 s. cutHeldForBridge 26 → 29.<br>UAL2480 B752 at F22, 22:43:36Z: the body fades at once (its 156-frame lag.gnd_30m episode is gone). The cost is that its bridge retracts behind it: bridge.orphan F22 153 frames. |
| v10 (minor) dispositions that hold; v6 orphans still open | partly | v2 (pavement, static data) and the VJT720 / EJM750 rejections stand: offpave.mask 1,375,355 → 1,375,584 frames, offpave.union 471,050 → 471,479, untouched code.<br>**v6 remainder (orphans).** A ghost a live arrival drives into is no longer removed early without evidence (v1). Instead:<br>(a) Its bridge retracts as soon as the arrival is on that stand's lead-in. This covers the lead-in it docks to, SFO's stand for its arrival record, and the occupied stand whose lead-in its report is on (`leadInOccupied`: ≤ 90 m, ≤ 4 m + 6 %, ≤ 20°, < 10 kt). The retraction runs at the sheet's maximum rates (`retractAhead`, event `bridge-ahead`) and is skipped when SFO's plan contradicts it on both counts: the arrival is put at another stand AND the occupant is listed there now (`planAt`). The bridge docks again 90 s after the arrival was last seen there.<br>(b) A removed ghost that still waits for its bridge fades at once when the arrival reaches it (ground.js `dropWaitCut`), so it is never driven through. | bridge.orphan 4,672 frames / 23 keys → 5,323 frames / 31 keys (after4, before the contact fade: 3,753 / 22). The verifier's 1,824 / 12 was on 8.7 h.<br>bridge-ahead retractions 49: the arrival took that stand 30 times, another stand 17, none 2; 20 re-docked after "arrival gone".<br>overlap.gnd 1,471 / 50 → 948 / 35.<br>Left: ghosts with no forewarning. Example: G7 at 20:39:40Z, where UAL900 turned off the apron lane straight into G7, whose lead-in is short and perpendicular to the lane. The bridge then retracts from an empty stand in 10–26 s. |

## Found on the all-hours replay and fixed (not in the findings)

| Case | Root cause | Change |
|---|---|---|
| Bridges that cannot reach the drawn pose (`bridge.refused`: 101 aircraft, 6.99 M frames before) | The rest and lock acceptance took poses a few metres off the stop without asking the bridge. | `restDockOk`, `lockOutOfReach`, `updatePark` stop-in-reach (v2 row). |
| SWA375 B38M at D3, 04:33Z: fuselage in D3 L1's rest cab for 75 s (`bridge.hit.fus` 753 frames) | It came to rest 2.4 m / 11° short of its parked pose before the stand was matched. The off-stand "it is there" rest rule did not look at rest bridges; the at-stand rule has done so since round 1. | `restBridgeMove`: off a stand, a body whose fuselage is in a rest bridge while the reported pose is clear creeps on or is re-placed. |
| ANZ8 / UAL900 at G7, 20:40Z: the replaced occupant was driven through for 35 s (`overlap.gnd` 348 frames, intermediate run) | A removed body waits until its bridge is ≤ 30 % extended, and GroundPhysics ignored bodies being removed. | ground.js: such a body fades at once when a live aircraft drives into it (`dropWaitCut`). |
| Bridge-ahead retractions for arrivals that went elsewhere: 26 of 57 on an intermediate run, among them UAL1114 at E3 three times in 35 min (E3's lead-in lies along the E-pier alley) | Geometry alone (on the lead-in, ≤ 90 m, ≤ 20°) cannot tell E3's lead-in from the alley. | Skipped when SFO's plan contradicts the retraction on both counts: it puts the arrival at another stand AND lists the occupant at that stand now (`planAt`). Result: 19 of 49, UAL1114 / E3 gone. Either signal alone dropped 9 needed retractions (all-hours bridge.orphan 5,965). |
| Found on intermediate runs of this round and fixed before the final run: SWR39 A333 first heard pushing out of G5 with no heading (driven nose-first into the pier with the guessed 0°); UAL888 B772 at G3, a GNSS jump of 11 m along the nose drew it into the terminal for 16 s; EVA018 B77W into A1, the 1 m drive margin refused the silent docking and the dead-reckoned body swung into the B pier when the data came back behind it | — | `firstAtStand` / `pushNoseGuess`; `intoTerminal`; no drive margin plus `drOvershoot` (a dead-reckoned body that the next report puts ≥ 25 m behind or beside is re-placed with a fade, not driven back). |

## Trade-offs left, with the reason

- **`bridge.orphan` 5,323 frames / 31 keys (after4, before the contact fade: 3,753 / 22).** Each case is a ghost: a silent occupant that left unseen and is removed when a live arrival
  drives in. A bridge then retracts at the sheet's maximum rates from an empty stand for 10–26 s.
  - Holding the ghost until its bridge is clear (intermediate run) cost a 35-s overlap with the arrival
    (`overlap.gnd` 1,471 → 2,421). A collision is worse than a bridge retracting late, so the ghost now fades at contact.
  - Removing the ghost earlier needs evidence that it left, and v1 forbids removing on silence alone.
  - Retracting at the end of SFO's stand window would leave many really parked aircraft without a bridge: push minus
    scheduled off-block reaches p90 +88 min, and 87 % of departures are silent at the stand.
  - By stand: A1 530 (2 bridges), G7 500 (2), G9 420 (2), G13 392 (2), A2 364 (2), G5 238, B10 227, E12 201, E3 180, G1 176 (2), B8 156, F22 153, E5 122, B11S 116, F19 113, B12 104, B5 98, F7 72, F16 66, B26 54, B27 52, B19 48, F20 48, B24 45, E6 16.
- **`clear.stand` 300,555 / 18 → 414,634 / 12.** The new case is F7 / F8 E75L at their type stops, 4.38 m apart (code C needs 4.5 m): SKW5440 and
  SKW5631 from 03:30Z. Before, both were parked short of the stop, where their bridges did not reach (`bridge.refused`:
  SKW5440 F8 227,596 frames, SKW5631 F7 196,121). This is the static question in R3.1 item 3.
- **`cut.gnd_sfo` 261 / 163 → 280 / 173.** These are the `drOvershoot` fades (78). Before, the body was driven back in a U-turn, which put
  EVA018 into the B pier.
- **Bridge-ahead retractions that re-dock** (20 of 49). The bridge moves out and back at an aircraft that stays parked. That
  is harmless, but it is not what a real bridge does.
- **`bridge.hit.fus` 2,036 / 12 → 1,717 / 7 (hit_at_rest 1,296 / 11 → 873 / 7).** Left:
  - UAL29D B789 at G13 (04:18Z, cab at k 0.68, also in "before": a docking cab into the fuselage);
  - DAL545 B739 taxiing past C4 L1's rest tunnel (07:09Z, 2 m/s);
  - UAL917 B772 pushing past G4 L2's rest cab (06:54Z);
  - KLM373 B772 at A2 against L2's rest tunnel (20:23Z);
  - DAL672 C9 (15 frames);
  - SWA375 D3 (30 frames, the last second of its taxi-in; the 75-s rest in the cab is fixed);
  - UAL1336 E9 (12 frames).

  These are rest-pose or docking-path questions for the bridges track. The rest poses were sent to them in Round 2 §R2.1
  item 2.

## R3.1 Static track (`data/sfo_stands.*`, `tools/stands/*`)

1. **excl_types contradicted by the recording (obs).** SFO parked, and the ADS-B reports place, these pairs together:
   F19 B772 (UAL2358 / UAL300, 20:16–21:55Z) beside F20 B752 (UAL2467 until 20:51Z; UAL574 / UAL1808 21:03–22:44Z), and
   C8 B752 (DAL363, 23:21–00:31Z) beside C10 BCS3 (ACA566, 00:05–00:53Z). traffic.js no longer enforces `excl_types`; it
   logs each case (`excl-type-conflict`: UAL2467 F20 vs F19 B772, ACA566 C10 vs C8 B752 on this replay). Please re-check the
   F19 / F20 and C8 / C10 geometry (stop points, lead-in headings) against these observed pairs: either the drawn poses are
   too close or the exclusions are not SFO's rule.
2. **types_ok family.** F19 lists B39M but not B38M; SFO planned UAL626 B38M at F19 (18:49–20:08Z) and it parked there.
   traffic.js now accepts a shorter member of a listed type's stop-point family (B38M under B39M; `typesOkHas`). I have NOT
   changed `tools/stands/geom.py accepted_types(app_rule=True)`; check.py gives APP ISSUES 0 either way (B38M at F19 is
   4.31 m from F20, 5.44 m from F18). Please either add B38M to F19's `types_ok` (and to any other stand that lists a MAX 9
   but not the MAX 8) or model the dominance there, so that the APP view stays one-to-one with traffic.js.
3. **E-Jet antenna reference (static_fixup.md §1.6, unchanged).** traffic.js uses `ANT = 0.2 L` (6.3 m on an E75L); your
   per-stand median is 13.4 m. The E-Jets parked at F5 / F7 / F8 / F9 sat 6.7–12 m short of the type stop, where their
   bridges do not reach them; traffic.js now parks them at the stop when only the stop is in reach (`updatePark`, inferred).
   At their stops F7 and F8 E75L are 4.38 m apart (`clear.stand`, need 4.5 m for code C; SKW5440 / SKW5631 03:30Z). Please
   confirm which of the two (the `type_stops` E-Jet stop points or the antenna offset) should carry the 7 m difference, and
   the F7 / F8 E-Jet stop clearance.
4. **D5 class.** SFO allocated D5 to UAL649 (06:55:09Z) and standFits refused it on the stand class (`sfo-stand-refused`,
   'class'). Please check D5's class / types against that allocation.
5. **D8 lead-in (obs).** UAL1372 A320 (a5a2cc), allocated D8 by SFO, crept in at 0.5 kt on track 281°. Its last report
   (19:14:50Z) was at 37.617525, −122.380471. That is 3.8 m short of the app's A320 stop for D8 and **3.4 m beside the
   stand line** (D8 hdg −79.5° in the world frame). Its departure report at 20:22:40Z was 3.5 m beside the line too. Please
   check D8's stand line against these reports.

## R3.2 Bridges track (`js/live/gates.js`)

1. **The stand's L1 bridge refuses the type at its STOP pose.** `makePlan` was run on the type's stop pose (scratch
   `r3/scripts/refstop.mjs`) for every (stand, type) left in `bridge.refused` after this round:
   F5 E75L (L1 slope 1:1.9, limit 1:4; SKW5929 131,267 frames, SKW5572, SKW5970), F5 B38M (1:2.4; UAL1274), G7 B738 (1:4.0; UAL1931), G8 B738 (1:3.7; UAL1243).
   If those slopes are the sheet's limits, these types should not be docked there, and the static track's `types_ok`
   should say so. Otherwise please widen the plan.
2. **The stop pose docks, the drawn pose does not** (the aircraft rests a few metres off its stop):
   G6 B38M / B39M (UAL1272, UAL469), G8 B38M (UAL2313), F19 B772 (UAL2358), G5 B753 (UAL373), F13 B739 (UAL2117), D11 CRJ7 (JZA840), D14 A320 (UAL677) at the stand pose; A13 B39M (UAL1118), B20 A321 (AAL2651), D7 A320 (UAL2416), F9 E170 (SKW5899), A9 B789 (EVA007) at their own reported pose.
   The engine side is mine (`updatePark` / `restDockOk` do not catch these yet). Please tell me if a pose tolerance in
   `makePlan` is the better place.
3. **API use.** As in Round 2; `undockEarly` now also takes `{ early: true, why: 'ahead' }` — a silent occupant's bridge
   retracting ahead of a live arrival on its lead-in (`retractAhead`), followed by `hurryUndock` (`fast`) — and `redock`
   (same-type `setOccupant`) when the arrival goes elsewhere (90 s after it was last seen on that lead-in).

## R3.3 Aircraft / static: antenna references

The B777 antenna question (§3) is still open; the E-Jet one is R3.1 item 3.

---------------------------------------------------------------------------------------------------------------------

# Round 3 (close-out round 3, fix round 1, 7 Nov 2026): findings realtime-1 … realtime-17

What changed is in `docs/research/realtime_impl.md`, "Step 9" (items 1–21); every change carries a "close-out round 3,
realtime-N" comment. Evidence:
- **Harness** (realtime-12): `tools/live/invariants.mjs` at 10 Hz, with the app's building grid (`buildingGrid(AIRPORT, 2,
  B3D_INTEGRATION.physics)`: the 3-D assets' footprints) and the bridges' own aircraft solid (gates.js `acHit`: tapered
  nose, wings, engines, swept tailplane; new class `bridge.hit.eng`). The same harness and data run before and after, so
  every class compares one to one.
- **Streams** (realtime-12): every recorded hour, `tools/live/build_stream.py --gates-full`. Segment A: 4 Nov 17:43Z – 6 Nov
  06:32Z, checked from 17:48:04Z, 1,322,125 frames. Segment B: 7 Nov 01:33 – 07:00Z, checked
  from 01:38:30Z, 192,885 frames. The gap between them is the machine's restart. SFO's plan
  (flysfo) exists in the cache only up to the 5 Nov 02:49Z snapshot. Later hours replay without it, as the app does when
  flysfo is unavailable, and every rule that needs SFO's evidence (block-out, windows, arrival record) is silent there.
- **Before** = a frozen copy of the tree at the start of this round: traffic.js `4ff3753c`, ground.js `0a5d8f0b`, app.js
  `39c5bc16`, the old taxi graph (`a093a28e`).
- **After** = the final code: traffic.js `80c8334c`, ground.js `9c33d2ff`, app.js `f3556b24`, the rebuilt
  `data/sfo_taxigraph.js` (`20d25128`).
- Both runs use gates.js `a93cce58`, invariants.mjs `cf6b186a` and the building footprints of
  `data/buildings3d/integration.js` `c869b8f3` (the integration track has changed that file since; the harness keeps the copy
  frozen with the roots). Roots and md5s: scratch `c3/realtime/root_before`, `root_after8` (`md5.txt`).
- The container restarted at 12:41Z, 14:41Z and 18:41Z on 7 Nov and at 02:42Z on 8 Nov, and each restart killed the replays that were running. The all-hours
  run on `root_after6` (18:46–21:21Z) found one new regression (item 20 below), and the run on `root_after7` (21:40Z – 00:11Z) one more
  (item 21). The final after runs ran on `root_after8`: segment A 00:11–02:30Z on 8 Nov, segment B 02:45–03:07Z (re-run after the
  02:42Z restart; its classes, events and counters equal the `root_after7` run of segment B).
- Window traces (`--trace hex`) for every named case. Scratch `c3/realtime/w/*`: one directory per window, `out.txt` and
  `trace.err`.
- No browser renders: nothing visual changed except the error overlay and the vehicle label.

## Dispositions

| Finding | Status | Root cause → change | Numbers (all hours, before → after; A = 4–6 Nov, B = 7 Nov) |
|---|---|---|---|
| realtime-1 (major) lock without an absolute bound | fixed | syncBridge kept a lock while the parked pose stayed within 6 m of the lock's REFERENCE, so the body could sit residual + 6 m off. Now a lock is released when it is further from the CURRENT parked pose than max(LOCK_M, residual accepted at lock time + 2 m) or max(LOCK_DEG, residual + 3°); lock.ref still damps the flapping. The accepted residual counts up to `LOCK_R0_MAX` (12 m, the largest rest residual the controller accepts): uncapped, a lock taken 60.7 m from its reference after a silent docking (EIN961 A333 at B5S) was kept for 99 min. | parked samples with the lock > 6 m from the parked pose: A 1,032 min > 6 m (97 > 8 m), max 60.69 m → 444 min > 6 m (311 > 8 m), max 60.69 m; B 265 min > 6 m (19 > 8 m), max 11.58 m → 10 min > 6 m (10 > 8 m), max 8.69 m. SWR35G (G5) is no longer removed. The re-locks left at 7–12 m (EVA008 G13, ACA743 D11) are bodies at the type's stop mark with the parked ESTIMATE short of it: the round-2 acceptance rule (body ≤ 2 m past the stop) |
| realtime-2 (major) removal on silence alone | fixed | Four paths removed aircraft that were still there: `silentDock` free(), `stationary()`, the ground ghost and the 8-h expiry. (a) A silent occupant now goes only on SFO's evidence (`stalePlanGone`). That evidence is a departure's actual block-out from THIS stand, every SFO window at the stand ended (ended means window end ≤ the plan's `fetched_at`), or the stand allocated to the arrival. None of it counts once the transponder was heard after that time. (b) `occupy()` logs `stale-replaced`. (c) No 8-h expiry at a contact stand. (d) ground.js at a stand removes a ghost only for a fuselage overlap (≥ 6 samples), never while SFO lists it there (`planHere`). A dead-reckoned body stops 3 m short of a parked aircraft that must stay (`drHold`). (e) Physical exclusivity still counts as evidence: a silent occupant of a mutually exclusive stand last heard before an aircraft whose own newer reports put it on the other stand no longer blocks it, and `occupy()` replaces it (Step 9 item 20). | parked aircraft removed and heard parked at that stand again: A 40 aircraft / 3,230 aircraft-min → 1 aircraft / 76 aircraft-min; B 1 aircraft / 18 aircraft-min → 0 aircraft / 0 aircraft-min |
| realtime-3 (major) ghost drawn on a newly parked aircraft | fixed | A replaced occupant now fades at once when its replacement is heard parked at the stand (`dropNow`). ground.js tests waiting ghosts against fixed and free bodies (`dropWaitFixed`). syncBridge undocks a stand's bridges from the previous aircraft before it docks a different one (`undockOther`). An arrival whose approach already retracted the ghost's bridge removes it at first contact (Step 9 item 16). | `overlap.gnd` A 14,366 / 103 → 5,400 / 93; B 415 / 22 → 98 / 22. G13 UAL1227 / UAL29D and G10 ANA108 / ANZ7 are no longer in the keys |
| realtime-4 (major) parked where the bridge cannot reach | fixed | updatePark: any pose the L1 bridge cannot dock (short by any distance, or its own heading / offset) is replaced by the type's stop pose when that pose docks (`parkAtStopReach`). The ≤ 15 m and stand-mode preconditions are gone. A lock refused after the dock is released. | `bridge.refused` A 2,313,837 / 41 → 903,402 / 13; B 609,822 / 10 → 189,381 / 2. Left (C3.2 item 1): stands where the STOP pose is refused too, which is the bridges' own geometry: F5 E75L (slope), F15 B39M ("L1 neck x walkway") |
| realtime-5 (major) aircraft in the terminal | fixed | The 803-frame key was UAL917 B772 (aa6b7e) pushing from G4, not UAL1180. `docking()` had given it G4's lead-in on its first motion report and kept it through the push. `target()`'s lead-in pull (no lateral cap) then dragged the push target 150 m into the G pier. Now a push-back or departure gets no lead-in, and the pull applies only inside the lead-in corridor. | `building` A 1,080 / 4 → 113 / 1; B 519 / 2 → 519 / 2. UAL917 is gone; window 5 Nov 06:30–07:30Z: building 797 → 0, G4 cab / G7 walkway hits 1,294 + 401 → 0. Left (not a push): A, UAL1757 B789 taxiing (one wing sample, 113 frames, as before); B, SWA1083 dead reckoning (Step 9 item 18) and AMX664 (1 wing point while moving, C3.5) |
| realtime-6 bridge-ahead at occupants that stay | fixed | The bridge retracts ahead only on positive evidence: SFO's arrival record for that stand, the arrival close on its lead-in (`onLeadInClose`), or SFO's evidence that the occupant left. Without it the bridge stays docked and the contact fade handles a real arrival. This round's realtime-10 rewrite had dropped the gate again; it is restored (Step 9 item 17). | A 106 bridge-ahead, 40 re-docked ('arrival gone') → 100 bridge-ahead, 29 re-docked ('arrival gone'); B 26 bridge-ahead, 8 re-docked ('arrival gone') → 20 bridge-ahead, 0 re-docked ('arrival gone') |
| realtime-7 'no push' cancels | fixed | EARLY_MAX_MS is now 60 min (the measured tail: signal → push up to 56 min). 'No push' fires only when the transponder has not reported at the stand for XPDR_LIVE_MS (2 min) AND SFO lists no off-block ahead. `_earlyBlock` is removed. | A 48 'no push' cancels, 32 followed by the push within 30 min → 7 'no push' cancels, 2 followed by the push within 30 min; B 8 'no push' cancels, 4 followed by the push within 30 min → 3 'no push' cancels, 0 followed by the push within 30 min |
| realtime-8 silent docks | fixed | The invented drive is capped at max(60 m, 1.5 L), or 150 m into SFO's own arrival stand. A newer stationary report away from the stand undoes the silent dock: no lock, no in-block (`silentDockContradicted`). | A 149 silent docks, drive p50 25.4 / p90 92.4 / max 202.2 m; in-block then 'stand-left' within 5 min 5 → 149 silent docks, drive p50 19.3 / p90 81.5 / max 141.9 m; in-block then 'stand-left' within 5 min 0; B 25 silent docks, drive p50 19.4 / p90 72 / max 100.6 m; in-block then 'stand-left' within 5 min 0 → 26 silent docks, drive p50 19.4 / p90 65.3 / max 77.9 m; in-block then 'stand-left' within 5 min 0 |
| realtime-9 drOvershoot scope | fixed | drOvershoot now applies only to a body that is dead-reckoning (`disp.extrap > 0`): not in push-back, not still, not locked, no bridge on. | A 161 drOvershoot (41 in push-back, 31 at a stand / locked) → 69 drOvershoot (0 in push-back, 1 at a stand / locked); B 26 drOvershoot (4 in push-back, 4 at a stand / locked) → 11 drOvershoot (0 in push-back, 0 at a stand / locked) |
| realtime-10 bridge.orphan at ghost removal | partly | With SFO's evidence the silent occupant goes before the contact. SFO's actual block-out removes it at once (`stale-blockout`), and the bridge-ahead starts 400 m out on SFO's arrival record or block-out (AHEAD_EV_M). Without SFO's plan (segment B and after 5 Nov 02:49Z in A) the only evidence is the arrival close on the lead-in, so the bridge retracts later and an empty stand still shows it retracting for some seconds. No overlap stays the hard rule. | `bridge.orphan` A 16,241 / 65 → 15,754 / 76; B 2,618 / 18 → 2,960 / 19 |
| realtime-11 bodies touching rest bridges | partly | Every named key was traced. UAL917 (G4 cab, G7 walkway) is realtime-5. At UAL59 G1, two multipath fixes 28 m out were taken as motion; the first motion candidate must now be reachable from rest. At N14541 D7, a garbage parked heading released the stand; now the position alone decides 'stand-left' at a contact stand. DAL545 and KLM373 are gone with the lock bound and the push fixes. On the new all-hours harness: AAL1430 at B26 (one stray fix released the stand: `reacqOutlier`, Step 9 item 15) and AAL2436 at B24 (a false push from GNSS wander: push-undo, item 19). | `bridge.hit.fus` A 1,923 / 13 → 762 / 10; B 182 / 3 → 138 / 3; `hit.wing` A 5,986 / 3 → 0; B 73 / 2 → 0; `hit.eng` A 28 / 2 → 0; B 28,742 / 2 → 0; `hit.tail` A 382 / 1 → 0; B 0 → 0; `hit_at_rest` A 7,100 / 14 → 501 / 8; B 14,742 / 4 → 138 / 3. Left: see "Trade-offs left" |
| realtime-12 harness | fixed | invariants.mjs now uses the app's building grid with the 3-D assets' footprints, and tests bridge solids against gates.js `acHit` (new `bridge.hit.eng`). The planform has a tapered nose, the tailplane at 0.35 R and engines. The streams cover every recorded hour (A + B). The misdock branch's crash (`doorOf` without nose / f) is fixed. | the harness for every number here |
| realtime-13 retired pavement / relocated W | fixed | `build_taxigraph.py` applies the static track's OSM decision list (`osmBase.updates`): 19 ways added, including relocated W 1562117372 and J 1562117374; 5 retired ways dropped. It also exports the retired pavement rings. `TaxiNet.paved` and `prepPolys` leave the retired pavement out. | taxi graph 262 ways / 4,060 segments (`data/sfo_taxigraph.js` rebuilt) |
| realtime-14 API hooks | fixed | parseCallsign(flight, {vehicle, category, icao}), re-parsed when tr.vehicle flips. The ui headline shows `tr.cs.label`. liveryForAirline(al, reg, hex, icao). modelNote: generic airframe label and the three-engine note. b772 / b77w are in MODEL_KEYS. setOccupant gets {freighter}. gatecheck.py takes bizjet length / span from fit.js BIZ. | node check (scratch `c3/realtime/scripts/hooks_check.mjs`): OPS12 / N312QX → vehicle, label "Airfield vehicle"; isFreighter FDX B763 true, UAL B763 false; gatecheck types table regenerated |
| realtime-15 marker / onFatal | fixed | markerSprites records carry `marker: true`. `R.onFatal = (html) => ui.fail(html)`. ui.fail shows a #fatal overlay after load (live.css). | grep of js/live/app.js, ui.js, live.css |
| realtime-16 extract2d stale | fixed | dispBar is [0, 3.05] and the shader's paintCheck string `band(xt, 0.0, 3.05` is used. Bridges come from gateSys.bridgesOf(g), the three upper-deck A380 bridges included, with per-pose `solids()`. Each bridge exports rotR / Hr / Hb / HrPinned / ownClip. Retired taxiway polygons are left out (`taxiwaysRetired`), and stands carry their typeStops. | SOFTGL=1 livetest run of jobs/extract2d.mjs, exit 0 in 250 s: out/draw/scene2d.json 9.4 MB, 110 stands, 131 bridges (3 upper), 524 poses all with solids, paintCheck all true |
| realtime-17 snapshot licence (owner decided 2026-11-08: keep as is) | closed (owner) | Documented default kept [inf]: data/snapshot.js unchanged (LICENCE CONFLICT row, docs/ATTRIBUTION.md). The new `tools/live/build_snapshot.py` writes an adsb.lol-only candidate (ODbL, provider on every record, METARs) to out/live/. | `--at 2026-11-04T19:30:00Z`: 115 aircraft, 3 METARs; owner question in C3.6 |

## Classes (all hours, before → after; frames / keys)

| Class | A before | A after | B before | B after |
|---|---|---|---|---|
| `bridge.dock_flap` | 10 / 2 | 2 / 2 | 0 | 0 |
| `bridge.hit.eng` | 28 / 2 | 0 | 28,742 / 2 | 0 |
| `bridge.hit.fus` | 1,923 / 13 | 762 / 10 | 182 / 3 | 138 / 3 |
| `bridge.hit.tail` | 382 / 1 | 0 | 0 | 0 |
| `bridge.hit.wing` | 5,986 / 3 | 0 | 73 / 2 | 0 |
| `bridge.hit_at_rest` | 7,100 / 14 | 501 / 8 | 14,742 / 4 | 138 / 3 |
| `bridge.misdock` | 0 | 0 | 32,408 / 1 | 26,405 / 1 |
| `bridge.orphan` | 16,241 / 65 | 15,754 / 76 | 2,618 / 18 | 2,960 / 19 |
| `bridge.parked_undocked` | 1 / 1 | 1 / 1 | 2 / 1 | 0 |
| `bridge.refused` | 2,313,837 / 41 | 903,402 / 13 | 609,822 / 10 | 189,381 / 2 |
| `building` | 1,080 / 4 | 113 / 1 | 519 / 2 | 519 / 2 |
| `clear.stand` | 996,145 / 41 | 1,166,171 / 45 | 51,886 / 5 | 34,302 / 4 |
| `clear.taxi` | 632 / 101 | 638 / 96 | 107 / 24 | 150 / 25 |
| `cut.gnd_sfo` | 605 / 332 | 577 / 328 | 93 / 67 | 88 / 68 |
| `gnd.acc.runway` | 54,366 / 439 | 54,367 / 439 | 9,202 / 90 | 9,202 / 90 |
| `gnd.acc.taxi` | 1,017 / 235 | 1,055 / 241 | 145 / 36 | 153 / 38 |
| `gnd.jerk` | 108 / 63 | 113 / 65 | 18 / 14 | 19 / 14 |
| `gnd.reverse` | 78 / 9 | 274 / 10 | 2 / 1 | 2 / 1 |
| `gnd.spin` | 566 / 110 | 541 / 112 | 48 / 15 | 43 / 13 |
| `lag.gnd_30m` | 81,475 / 326 | 83,673 / 323 | 7,457 / 55 | 8,451 / 55 |
| `lag.gnd_30m.other_airfield` | 765,698 / 453 | 765,687 / 453 | 42,527 / 57 | 42,527 / 57 |
| `offpave.mask` | 906,931 / 577 | 517,661 / 578 | 104,072 / 146 | 35,442 / 146 |
| `offpave.union` | 14,139 / 297 | 14,321 / 299 | 1,261 / 53 | 1,274 / 53 |
| `overlap.gnd` | 14,366 / 103 | 5,400 / 93 | 415 / 22 | 98 / 22 |
| `phase.flicker` | 827 / 253 | 836 / 254 | 138 / 52 | 142 / 54 |
| `phase.gate_far_from_stand` | 1,518 / 14 | 279 / 12 | 3 / 1 | 3 / 1 |

Per-finding metrics (scratch `c3/realtime/scripts/an_c3.py`, `tab_c3.py`):

```
## segment A: 2026-11-04T17:48:04.000Z .. 2026-11-06T06:31:36.530Z, frames 1,322,125 / 1,322,125
- removed_heard_back: {"n": 40, "aircraft_min": 3230} -> {"n": 1, "aircraft_min": 76}
- fade_why: {"ghost": 95, "replaced": 42, "expired": 59} -> {"ghost": 88, "replaced": 37, "expired": 25}
- locks_at_stand: {"n": 1208, "gt6m": 7, "max": 60.69} -> {"n": 1157, "gt6m": 10, "max": 60.69}
- parked_lock_vs_park: {"samples_min": 117978, "gt6m_min": 1032, "gt8m_min": 97, "max": 60.69} -> {"samples_min": 123353, "gt6m_min": 444, "gt8m_min": 311, "max": 60.69}
- early_cancel: {"silent": 54, "no push": 48, "arrival gone": 40} -> {"silent": 67, "arrival gone": 29, "no push": 7}
- no_push_followed_by_push_30min: {"n": 32, "of": 48} -> {"n": 2, "of": 7}
- bridge_ahead: {"n": 106, "arrival_gone_redock": 40} -> {"n": 100, "arrival_gone_redock": 29}
- early_lead_s: {"n": 492, "p50": 213, "p90": 1729, "gt10min": 132} -> {"n": 525, "p50": 204, "p90": 1752, "gt10min": 139}
- silent_docks: {"n": 149, "here": 26, "p50": 25.4, "p90": 92.4, "max": 202.2} -> {"n": 149, "here": 27, "p50": 19.3, "p90": 81.5, "max": 141.9}
- silent_inblock_then_left_5min: {"n": 5, "of": 140} -> {"n": 0, "of": 113}
- drOvershoot: {"n": 161, "push": 41, "at_stand_or_locked": 31} -> {"n": 69, "push": 0, "at_stand_or_locked": 1}
- flap: {"docks": 1030, "undocks": 964, "locks": 4736, "unlocks": 4614, "dockFlaps": 10, "lockFlaps": 254} -> {"docks": 966, "undocks": 898, "locks": 4695, "unlocks": 4583, "dockFlaps": 2, "lockFlaps": 248}
- counters changed: aheadNoEvidence None -> 181, aheadSkipPlan 30 -> None, bridgeAhead 106 -> 100, bridgeHoldMoving 4078.399999997386 -> 3625.399999997798, bridgeHoldS 4078.699999997386 -> 3625.699999997798, bridgeHurried 306 -> 281, buildingVeto 1072 -> 444, callsignChanges 753 -> 796, creeps 295 -> 157, cutHeldForBridge 43 -> 40, cut_err 3992 -> 3988, cut_gap 6058 -> 6040, cut_repark 422 -> 414, docks 1042 -> 978, drHold None -> 10, drOvershoot 151 -> 66, dropWaitCut 12 -> 4, dropWaitFixed None -> 1, drop_expired 59 -> 25, drop_ghost 95 -> 88, drop_replaced 42 -> 37, earlyCancelled 142 -> 103, earlyHurried 54 -> 57, earlyNoDock 215 -> 188, earlyUndocks 498 -> 531, early_xpdr 498 -> 531, expireKeptAtStand None -> 3926, fadeOuts 11281 -> 11234, fastUndocks 265 -> 171, firstAtStand 8 -> 7, ghostAhead 19 -> 12, ghostAheadKept 767 -> 2343, inBlockDup 3 -> 5, inBlockStale 31 -> 37, intoTerminal 153 -> 158, locks 15596 -> 6207, motionHeld 8378 -> 8576, motionUnreachable None -> 21, movingLost 2444 -> 2443, parkAtStopReach 349 -> 360, parkFrozen 142641 -> 142795, physMaskUnlocks None -> 13, physUnlocks 10733 -> 1442, pushCand 172 -> 174, pushChordRejected 134 -> 133, pushEarly 684 -> 686, pushFirstSeen 459 -> 453, pushHintFalse 58 -> 40, pushHints 182 -> 140, pushStandInferred 94 -> 93, pushUndone None -> 1, reacqOutConfirmed None -> 29, reacqOutHeld None -> 38, reacqParked 1650 -> 1692, reacquire 430 -> 429, rejects 1908 -> 1905, restAccepted 189 -> 180, restAcceptedPast 776 -> 780, restNoBridge 36 -> 22, silentDockBehind 100 -> 91, silentDockConflict 12 -> 9, silentDockCont 62 -> 24, silentDockContradicted None -> 40, silentDockFar None -> 18, silentDockHere 26 -> 27, silentDockHolding 520 -> 401, silentDockOccupied None -> 37594, silentDockStraight 36 -> 41, silentDockUndone 55 -> 51, staleKeptAtStand None -> 410, standLeftSlow 11 -> 4, towPivotS 4396.799999998464 -> 4408.699999998507, turnMemo 306 -> 303, undocks 362 -> 269, unlocks 105 -> 119
## segment B: 2026-11-07T01:38:30.000Z .. 2026-11-07T06:59:58.582Z, frames 192,885 / 192,885
- removed_heard_back: {"n": 1, "aircraft_min": 18} -> {"n": 0, "aircraft_min": 0}
- fade_why: {"ghost": 27, "replaced": 2} -> {"ghost": 22, "replaced": 1}
- locks_at_stand: {"n": 256, "gt6m": 0, "max": 5.25} -> {"n": 251, "gt6m": 1, "max": 6.62}
- parked_lock_vs_park: {"samples_min": 17809, "gt6m_min": 265, "gt8m_min": 19, "max": 11.58} -> {"samples_min": 17918, "gt6m_min": 10, "gt8m_min": 10, "max": 8.69}
- early_cancel: {"arrival gone": 8, "no push": 8, "silent": 13} -> {"silent": 17, "no push": 3}
- no_push_followed_by_push_30min: {"n": 4, "of": 8} -> {"n": 0, "of": 3}
- bridge_ahead: {"n": 26, "arrival_gone_redock": 8} -> {"n": 20, "arrival_gone_redock": 0}
- early_lead_s: {"n": 80, "p50": 234, "p90": 1678, "gt10min": 22} -> {"n": 83, "p50": 226, "p90": 1678, "gt10min": 23}
- silent_docks: {"n": 25, "here": 5, "p50": 19.4, "p90": 72, "max": 100.6} -> {"n": 26, "here": 6, "p50": 19.4, "p90": 65.3, "max": 77.9}
- silent_inblock_then_left_5min: {"n": 0, "of": 25} -> {"n": 0, "of": 19}
- drOvershoot: {"n": 26, "push": 4, "at_stand_or_locked": 4} -> {"n": 11, "push": 0, "at_stand_or_locked": 0}
- flap: {"docks": 210, "undocks": 152, "locks": 897, "unlocks": 835, "dockFlaps": 0, "lockFlaps": 44} -> {"docks": 198, "undocks": 139, "locks": 896, "unlocks": 836, "dockFlaps": 0, "lockFlaps": 44}
- counters changed: aheadNoEvidence None -> 68, bridgeAhead 26 -> 20, bridgeHoldMoving 547.700000000056 -> 467.9000000000379, bridgeHoldS 547.700000000056 -> 467.9000000000379, bridgeHurried 41 -> 32, callsignChanges 109 -> 110, creeps 68 -> 41, cutHeldForBridge 5 -> 4, cut_gap 459 -> 452, cut_repark 70 -> 72, docks 219 -> 206, drHold None -> 2, drOvershoot 17 -> 11, drop_ghost 27 -> 22, drop_replaced 2 -> 1, earlyCancelled 29 -> 20, earlyHurried 11 -> 8, earlyNoDock 46 -> 47, earlyUndocks 88 -> 91, early_xpdr 88 -> 91, fadeOuts 1124 -> 1121, fastUndocks 32 -> 24, ghostAheadKept 148 -> 91, inBlockDup None -> 1, inBlockStale 4 -> 5, intoTerminal 11 -> 13, locks 952 -> 1011, motionHeld 1347 -> 1336, motionUnreachable None -> 3, parkFrozen 21728 -> 21735, physMaskUnlocks None -> 6, physUnlocks None -> 66, pushEarly 120 -> 119, pushHintFalse 11 -> 8, pushHints 25 -> 20, pushUndone None -> 1, reacqOutConfirmed None -> 1, reacqOutHeld None -> 4, reacqParked 328 -> 331, restAccepted 55 -> 41, restAcceptedPast 153 -> 162, restNoBridge 9 -> 10, silentDockCont 15 -> 8, silentDockContradicted None -> 8, silentDockHere 5 -> 6, silentDockOccupied None -> 7526, silentDockUndone 5 -> 4, silentDocks 25 -> 26, staleKeptAtStand None -> 1, standLeftSlow 1 -> None, towPivotS 781.5000000001091 -> 776.500000000108, turnMemo 59 -> 54, undocks 40 -> 30, unlocks 16 -> 14
```

## Found in this round and fixed (not in the findings)

- **realtime-6's evidence gate was lost again within this round.** Rewriting the retraction line for realtime-10 (AHEAD_EV_M)
  dropped the gate. Without SFO's plan (segment B), bridge-ahead fired on geometry alone, and 8 of 28 retractions re-docked:
  B3 three times, for ASA arrivals continuing to B6 along B3's lead-in. The gate is restored, and `aheadNoEvidence` counts
  the skips.
- **One stray fix released a stand** (AAL1430 B26, Step 9 item 15): `reacqOutlier`, counters `reacqOutHeld` A 38 / B 4,
  `reacqOutConfirmed` A 29 / B 1.
- **A false push from GNSS wander kept an aircraft off its stand for 10 min** (AAL2436 B24, item 19): push-undo, counter
  `pushUndone` A 1 / B 1.
- **SFO's evidence, checked against the data** (item 14): `stalePlanGone` had taken a linked departure's block-out from
  another stand (AA2651 B20 / AA1930 B25) and stand-window ends that SFO had not yet seen end. The cache's last flysfo
  snapshot is 12–13 h old, and these expired UAL2123 E12, UAL1800 F17 and UAL1609 E9 while they were parked.
- **The ghost rules at a stand** (items 14, 16): a fuselage overlap is required, never while SFO lists the aircraft there. A
  dead-reckoned body holds 3 m short of an aircraft that must stay. An arrival driving in removes a ghost at first contact.
- **A silent aircraft on a mutually exclusive stand blocked a newer one** (item 20; found on the all-hours run of `root_after6`,
  where `overlap.gnd` in segment A rose to 38,225 frames, 33,556 of them one key). UAL2 B789 was last heard at B5S on 5 Nov
  16:56Z; ASA331 B738 was heard parked at B4 (MARS-exclusive with B5S) at 22:20Z and silent there until its push [obs]. Without
  SFO's plan the silent B789 blocked B4, so ASA331 never got the stand and the B789 was drawn through it for 56 min. A silent
  occupant of an exclusive stand last heard before the other aircraft's own newest fix no longer blocks it. Window 5 Nov
  16:50–23:30Z: `overlap.gnd` 34,565 → 1,745 frames (that key 33,553 → 733: the 73 s until ASA331's in-block),
  `bridge.orphan` 3,133 → 3,238 (B5S's bridge retracting after the B789 fades), every other class unchanged.
- **An aircraft towed while silent waited 20 s at its raw pose** (item 21; found on the run of `root_after7`). UAL2615 B738
  was kept at D15 from 5 Nov 05:31Z (realtime-2). Its transponder came on at E7 at 14:05:56Z (UAL2042, towed while silent
  [obs]), and as a track once seen moving it waited for 20 s of stationary reports before its stand was matched: drawn with the
  fuselage in the E-pier footprint for 16 s. A track heard again stationary elsewhere after its transponder was off now counts
  as heard there for the first time. Window 5 Nov 05:25–14:10Z: `building` 164 → 0 frames (in-block at E7 20 s earlier),
  every other class unchanged within 2 frames. All hours (segment A, `root_after7` → `root_after8`): `building` 365 / 3 →
  113 / 1 (UAL2042 E7 164 and SKW6001 F9 88 frames gone). The cost is a label lag: four tracks heard again elsewhere
  (UAL2042, SKW6001, UAL2480, ASA619) keep their old stand's `gate` label for 2 frames (0.2 s) at the re-acquisition
  (`phase.gate_far_from_stand` 271 / 8 → 279 / 12, the same 2-frame lag N535UW already showed), and SKW6001 has one
  `bridge.dock_flap` frame at F9 (1 / 1 → 2 / 2). The bodies are drawn at their reports in those frames.
- **The stray-fix rule's first form held a real fix** (EIN961 A333, B5S, 4 Nov 22:54Z; found on the partial after-run). After
  a silent docking whose data pose lay 60 m back on the lead-in, `reacqOutlier` held EIN961's first fix AT the B5S stop, and
  the body backed up 60 m. The rule now applies only to an aircraft parked on its OWN data, and never to a fix inside the
  stand's own limits. With the `LOCK_R0_MAX` cap above, the 60.7 m lock lasts one sample.
- **invariants.mjs**: the misdock branch crashed on 7 Nov 06:0xZ (`doorOf` without nose / f).

## Trade-offs left, with the reason

- **`bridge.orphan` without SFO's plan.** Bridge-ahead needs positive evidence (realtime-6). Without SFO's plan, that
  evidence is only the arrival close on the lead-in (≤ 60 m / 1.5 L). The bridge of a ghost therefore retracts late, and
  the stand shows it retracting after the contact fade for a few seconds. With SFO's evidence it starts 400 m out.
- **`lag.gnd_30m`** (A 81,475 / 326 → 83,673 / 323; B 7,457 / 55 → 8,451 / 55). In segment B most of the change is one push-back: JBU134 A321 from B20
  (7 Nov 06:29Z), first heard 43 m out at 3.2 kt. It is now drawn at push speed, 39 m behind its reports for 113 s, where
  drOvershoot used to re-place it with a fade; realtime-9 keeps push-backs out of drOvershoot.
- **`building`: SWA1083 B737** (7 Nov 04:09:32Z, last report at 9 kt west of the C pier, then silent until its departure).
  It was dead-reckoned 113 m straight on for 24 s and stopped by the building veto with its wing in the C-pier footprint
  for 18 s, before the lost-track fade. The veto samples the wing leading edge only; denser samples did not catch it
  (window 182 → 182). The fix is a dead reckoning that follows the taxi graph or brakes ahead of a building, next round.
- **A silent occupant at the newcomer's own stand fades only at its in-block.** Realtime-2 retired the removal of a silent
  occupant on an arrival's mere motion (it removed aircraft that were still parked). Where the arrival stops on the stand and
  goes quiet within 20 s (G6 UAL1272 / UAL927, E8 UAL1363 / UAL1385, 5 Nov 01:47Z and 04:54Z), the stand is matched only when
  it goes stale (~75 s), and the two are drawn overlapped until then: G6 1,131 frames, E8 968, F16 389, and the 734 left of ASA331 / UAL2 at B4 / B5S (segment A after). Next round: an aircraft whose own fixes
  stop inside a silent occupant's stand limits takes the stand at once.
- **A false push minutes after an in-block** (UAL2282 E6, 7 Nov 02:31:24Z, 12 s after its in-block; GNSS wander). Push-undo
  restores the stand after 74 s, but the wandering body touched E6 L1's rest tunnel for 80 frames meanwhile. Next round: a
  push within minutes of the in-block should count only once it leaves the parking by more than 0.6 L.
- **`bridge.misdock` UAL8217 B738 F16** (7 Nov 06:15Z, 26,405 frames, err 1.7 m against the 1.5 m threshold). The drawn
  body is 1.5 m from its parked pose and the bridge is docked at the parked pose: inside the lock bound of realtime-1.
- **`bridge.refused` / `clear.stand`**: the bridges' and stands' geometry, see C3.1 / C3.2.

## Requests (Round 3)

### C3.1 Static track (`data/sfo_stands.*`, `tools/stands/*`)

1. **F5 E-Jets** (`bridge.refused`, SKW5631 / SKW5572 / SKW5929 / SKW5970). F5's L1 bridge refuses the E75L at its STOP
   pose: slope 1:2.5 against the 1:4 limit (scratch `r3/scripts/refstop.mjs`). If that is the sheet's limit, F5's `types_ok`
   should leave out the E-Jets. SFO parks them there, and the app then draws them without a bridge, which is what
   `bridge.refused` counts.
2. **F19 / F20 clearance** (`clear.stand` 33,793 frames in B). UAL2171 B772 at F19 and UAL2364 B752 at F20 (7 Nov 06:03Z)
   are both at their stop poses and 5.0 m apart, where code E needs 7.5 m. SFO parked them together, the same pattern as
   R3.1 item 1 of Round 2. Please re-check the F19 / F20 stops and lead-in headings against these observed pairs.
3. **Neighbour pairs parked together, sub-metre short of the clearance** (`clear.stand`, segment A). These aircraft are each
   heard at their own stand at arrival and departure [obs], and are drawn at their stand poses: F7 / F8 E75L + E75L, wingtip gap
   4.38 m against 4.5 m (SKW5631 / SKW5440, 5 Nov 03:30Z, 409,524 frames); A5 / A9 A359 + B77W 6.94 m against 7.5 m (AAR212 /
   CAL004, 146,779 frames); A9 / A10 A359 + A359 7.12 m (SIA34 / AAR212); F20 / F21 B752 + B752 7.10 m (UAL548 / UAL574, 4 Nov
   21:07Z). The class grew (996,145 → 1,166,171 frames) only because such pairs are no longer expired after 8 h of silence
   (realtime-2). Please check those stops, lead-in headings and lateral offsets: SFO parks these pairs together, so the drawn
   poses should clear.
4. **C5 / C7 with an A333 at C5.** DAL1412 A333 (a3c51a) reported parked 11 m from C5's nose (5 Nov 20:46–22:09Z, at
   −646.5, 367.7 in the world frame) [obs]. C5 is class CL, so the engine leaves it unassigned and draws it where its reports
   put it. The B739 / B738 at C7 (DAL940, DAL1060; 21:30Z, 21:54Z) [obs] has its nose 44.4 m from it, and the half spans add up
   to 48.0 m. Before, the wings were drawn overlapped (`overlap.gnd` 9,136 + 757 frames, the largest key of segment A). Now
   they are drawn clear, but only 0.35 m apart against 7.5 m (`clear.stand` 26,589 frames). Please check C5's class, whether
   C5 / C7 have a wide-body combination, and their nose points / headings against this pair (window scratch
   `c3/realtime/w/t_dal1412`).
5. **Antenna references in motion.** `antenna_ref.families` is measured at the stop. Please check the large ones (B757
   17.1 m n 7, EJET 13.6 m n 19) on moving traffic before they are used for every body. A 17.1 m B757 reference put a
   holding B752 onto an A359 parked at G5 (4 Nov 20:41Z); traffic.js uses the references for parked noses only (`antPark`).
6. **R4.1 of static_closeout answered**: R4.1.1 (`antPark`, parked only, as above), R4.1.2 (`typesOkHas` refuses
   `typesOkUnsafe`), R4.1.3 (`excl-type-conflict` logged only), R4.1.5 (N199TH: mask-first placement, not in
   `offpave.mask` any more), R3.2.1 / R4.4 (retired pavement subtracted in `TaxiNet.paved` and the taxiway polygons).

### C3.2 Bridges track (`js/live/gates.js`)

1. **The stand's L1 bridge refuses the type at its STOP pose**: F15 B39M "L1 neck x walkway (fixed bridge parts)", L2 "no
   second-bridge door" (UAL1363, 7 Nov 01:47–04:27Z, 93,722 frames); F5 E75L slope 1:2.5 (C3.1 item 1). If the B39M is
   SFO's type at F15, the plan should find a neck angle that clears the walkway.
2. **R3.3 of bridges answered**: the engine undocks a stand's bridges from the previous aircraft before it docks a
   DIFFERENT one (`undockOther`).
3. **Marginal rest-pose contacts left** (window traces): DAL672 B763 at C9 against C9 L1's rest cab (2 sample points, 31
   frames, the aircraft at its own reported pose), SWA375 B38M at D3 against D3 L1's rest cab (1 point, 12 frames).

### C3.3 Aircraft track

The API hooks of aircraft_closeout.md §2 are wired (realtime-14): `parseCallsign(flight, {vehicle, category, icao})`,
`liveryForAirline(al, reg, hex, icao)`, the generic airframe label and the three-engine note, b772 / b77w in MODEL_KEYS,
`setOccupant(…, {freighter})`.

### C3.4 Engine / environment

`markerSprites` records carry `marker: true`. `R.onFatal = (html) => ui.fail(html)`, and `ui.fail` shows an overlay after
load (realtime-15).

### C3.5 Integration track (`data/buildings3d/integration.js` physics footprints)

`building` in segment B: AMX664 B39M taxiing at (−1328, 535) in the world frame (7 Nov 03:48:51Z, 337 frames), with ONE wing
sample in a footprint while it follows its reports on the taxilane west of the A pier. Please check whether a 3-D asset's
footprint reaches over that taxilane there (the harness uses the `c869b8f3` copy of integration.js).

### C3.6 Owner (realtime-17, needs_owner)

`data/snapshot.js` mixes adsb.fi and adsb.lol records without a per-record provider, and adsb.fi's terms forbid licensing
its data. The file is unchanged: the documented default is to keep it, with the LICENCE CONFLICT row in
docs/ATTRIBUTION.md [inf]. A candidate is ready: `python3 tools/live/build_snapshot.py --at <UTC>` writes an adsb.lol-only
snapshot to `out/live/snapshot_adsblol.js`, with ODbL, the provider on every record, attribution and the KSFO METARs of
that time. For example, `--at 2026-11-04T19:30:00Z` gives 115 aircraft within 60 km and 3 METARs. **Question:** keep the
file, replace it with an adsb.lol-only candidate (which hour?), or remove it from the public repository?
**Owner decision (2026-11-08): keep as is.** data/snapshot.js stays unchanged; the candidate builder stays available.
**Replaced 23 Dec 2026** (owner: "I'll defer to your judgement"): rebuilt for the same moment from adsb.lol's public
archive only (`build_snapshot.py --globe`); the old file stays in the git history.

### C3.7 Lead

Please commit:
- `tools/live/build_snapshot.py` (new);
- `tools/live/build_taxigraph.py` and the rebuilt `data/sfo_taxigraph.js` (262 ways; 19 come from the OSM update extract,
  ODbL as before);
- js/live/traffic.js, ground.js, app.js, ui.js, entry.js, live.css, jobs/extract2d.mjs, tools/live/invariants.mjs and
  tools/live/gatecheck.py;
- `docs/research/realtime_impl.md` Step 9.


# Round 3, fix round 2 (close-out round 3, 8 Nov 2026): verifier findings v1 … v11

The round-1 independent verifier re-ran every class on the current repo and an out-of-sample segment and found three
regressions or half-fixes in the realtime track (v1 the early retraction left out for hours, v2 bridge-ahead still firing on
stale SFO allocations, v3 a retracting cab through a newcomer) plus residuals. This section answers each one. What changed is
in `docs/research/realtime_impl.md`, "Step 10" (items 1–15); every change carries a "fix round 2" comment naming the finding.

**Evidence.** The same harness and data as the verifier's runs (`tools/live/invariants.mjs` through the round-3 hook
`hook_c3.mjs`, 10 Hz, every drawn frame):
- *before* = the repo's code at the start of this round (traffic.js `80c8334c`, ground.js `9c33d2ff`, invariants.mjs
  `cf6b186a`) on the verifier's frozen tree `root_ver`: segment A = `fx2/baseA` (run this round), segment B = the verifier's
  `verB`, segment C = the verifier's `verC`. The fixer's `afterA8` is not used as the A before: it ran on an older tree. A
  window bisect (5 Nov 00:12–00:22Z after 2.5 h of warm-up) puts the difference that matters on `js/aircraft/types.js` alone:
  the aircraft track's corrected 737 tailplane (fix round 2) lengthens one existing overlap, UAL1243 B738 driving into G8
  through the silent UAL2313 B38M, from 191 frames (root_after8's types.js on `root_ver`) to 978 (`root_ver`'s own); nothing
  else in that window changes. Not a fault of that change; the realtime cause is fixed here (item 13, row 'G8' below).
- *after* = the same tree with this round's traffic.js / ground.js / invariants.mjs (`fx2/root_f3`, md5 in its `md5.txt`;
  app.js gets the same `liveBridgeAt` hook the harness sets).
- Both use the stands / pavement / paint of the verifier's frozen copy `root_ver` (03:46Z, 8 Nov). The static track has since
  changed `data/sfo_stands.js`, `sfo_pavement.js`, `sfo_paint.js` and `js/live/airport.js` in the repo; those are not in
  this comparison.
- Segment A: 4 Nov 17:48Z – 6 Nov 06:31Z (1,322,125 frames; SFO's plan snapshots 4 Nov 18:01Z and 5 Nov 02:49Z). Segment
  B: 7 Nov 01:38 – 07:00Z (no plan). Segment C (out of sample): 7 Nov 15:00 – 21:00Z (no plan).
- The harness change of this round (v9: `{freighter}` to `setOccupant`; v4: `traffic.liveBridgeAt` as app.js) is in *after*
  only.

## Per finding (before → after; A / B / C as above)

| id | finding | disposition | evidence (before → after) |
|---|---|---|---|
| v1 | early retraction never re-docked while the transponder reports (regression of realtime-7) | fixed | longest signalled retraction A 404.0 → 60.0 min (> 60 min: 12 → none longer than 60.0 min, 12 ended by the 60-min bound; > 75 min: 7 → 0), B 87.5 → 60.0, C 47.8 → 47.8; DAL2635 C10 404.0 min (off-block) → 60.0 min (early-cancel/no push); 'no push' cancels followed by a push within 30 min A 2/7 → 2/14 (the bound cancels more often now; a departure that comes later pushes from a docked stand, below); new class `bridge.signalled_long` (> 76 min) A 0/0, B 0/0, C 0/0 |
| v2 | bridge-ahead on stale SFO allocations | fixed | verifier's window (4 Nov 19:15–21:12Z, hook_ahead.mjs): 7 retractions → 1 (the one left, ANZ8 G7 for UAL900, is the geometric 'close' case at an occupant that had left); segment A bridge-ahead 100 → 74, re-docked 'arrival gone' 29 → 3 |
| v3 | ghost's bridge retracting through the newcomer | fixed | window 5 Nov 04:12–04:22Z after 4.6 h of warm-up from 4 Nov 23:37Z (so UAL1227's 23:58Z in-block at G13 is replayed): `bridge.hit.fus` (UAL29D, G13 cab) 262 → 0, `bridge.orphan` 62 → 0 (`hideForBridge` 1, no cap); segment A `bridge.hit.fus` 762/10 → 487/8 (what is left is `bridge.hit_at_rest`, 487/8: rest cabs at stand poses, not a retraction) |
| v4 | parked GNSS wander driven forward into a docked tunnel | fixed | at a contact stand, wander that is not backward is held until it leaves the parking by 0.6 L (`fwdWanderHeld` A 66, B 23, C 27); and the geometric guard the verifier asked for: no moving body enters another stand's docked or moving bridge (current `gates.js solids`, `bridgeVeto` A 0, B 0, C 15) and no off-stand parking pose is accepted in one (`GroundPhysics.liveHit`). `bridge.hit.wing` C 1,067/2 → 29/1, A 0/0 → 0/0, B 0/0 → 0/0; window 7 Nov 18:54–19:01Z: UAL875 1,136 → 0 frames |
| v5 | stale-blockout never fires; orphans | partly | blockout branch documented as dead in practice (0 events A, B, C); evidence before contact = 'alloc' from a plan newer than the occupant (v2) and, after 8 h, `standRealloc` (v11); `bridge.orphan` A 15,752/76 → 16,460/67, B 2,960/19 → 2,930/18, C 1,102/12 → 1,102/12 — the contact-removal trade-off stays (item 13 trades overlaps for a few orphan seconds, below) |
| v6 | lock up to 14 m from the parked pose | fixed | a lock taken at the type's stop moves the parked pose there (`lockAtStop` A 28, B 7, C 9): lock-park > 6 m A 444 → 17 sample-min, > 8 m 311 → 16, max 60.69 → 14.67 m; C > 6 m 340 → 0 (max 7.51 → 5.67); B 10 → 10 min, max 8.69 → 8.69 m (a3c3e6 at F17, not a lock at the stop); EVA008 G13 11.57 → 1.29 m (window) |
| v7 | arrival bodies reversing after a silent docking at B5S | fixed | root cause: B5S has no bridge record of its own, so a silent docking's parked pose was the last report 60 m back and the drive ran its last segment back to it; A `gnd.reverse` 274/10 → 84/8 (EIN961 91 → 0, UAL892 99 → 0); windows: EIN961 92 → 0, UAL892 99 → 0 |
| v8 | building residuals | partly | the veto samples the fuselage sides every ≤ 3 m and the engine inlets; a body dead-reckoned > 5 s past its newest report brakes for a footprint within its stopping distance (`drBrake` A 396, B 195, C 416). `building` A 113/1 → 113/1, B 519/2 → 337/1, C 208/1 → 0/0 (SWA496 208 → 0 in its window) |
| v9 | harness passes no {freighter} | fixed | invariants.mjs `applyGate` passes lookup.js `isFreighter` as app.js does |
| v10 | renderer3.fatal() never calls onFatal | deferred | engine-owned file; request C3F2.1. app side unchanged and in place |
| v11 | ghosts kept forever at contact stands | fixed (as the finding's fix: 24-h cap or SFO reallocation) | `PARK_KEEP_STAND_MS` 24 h, and after 8 h `standRealloc` (SFO puts a later flight's window on the stand, from a plan fetched after the ghost was last heard). The replay cannot show it: ghost-hours past the old 8-h limit with the aircraft heard next elsewhere A 9.6 (+1.0 never heard again) → 9.6 (+1.0 never heard again) aircraft-h (verifier's falsekeep.py, same cases), because no silence that began parked at a contact stand in the recording reaches 24 h (longest 23.8 h, raw reports; `fx2/silentmax.py`) and both plan snapshots of A are older than every one of these silences (live the plan is ≤ 10 min old). Removed-then-heard-back A 1/76 → 1/76 (n / aircraft-min), B 0/0 → 0/0, C 1/66 → 1/66 |
| G8 | (bisect asked by the lead) +788 `overlap.gnd` frames between the fixer's and the verifier's A runs | fixed (realtime side) | window bisect: `js/aircraft/types.js` alone (191 ↔ 978 frames). The realtime cause: an arrival driving into a stand did not remove the silent occupant while SFO's 6-h-old plan still listed it there (`keeps`); now the arrival whose approach retracted that occupant's bridge removes it at first contact (item 13). Window: `overlap.gnd` 1,367/2 → 3/1, `bridge.orphan` 178/2 → 295/4; segment A `overlap.gnd` 6,211/95 → 2,800/100 |

## Classes (frames / keys, before → after)

| class | A before | A after | B before | B after | C before | C after |
|---|---|---|---|---|---|---|
| `overlap.gnd` | 6,211/95 | 2,800/100 | 98/22 | 98/22 | 51/7 | 51/7 |
| `clear.stand` | 1,165,392/44 | 1,164,853/43 | 34,302/4 | 34,302/4 | 221,733/9 | 221,812/9 |
| `clear.taxi` | 705/101 | 732/108 | 152/25 | 152/25 | 59/10 | 46/9 |
| `building` | 113/1 | 113/1 | 519/2 | 337/1 | 208/1 | 0/0 |
| `bridge.hit.fus` | 762/10 | 487/8 | 138/3 | 138/3 | 54/3 | 36/2 |
| `bridge.hit.wing` | 0/0 | 0/0 | 0/0 | 0/0 | 1,067/2 | 29/1 |
| `bridge.hit.eng` | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| `bridge.hit.tail` | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| `bridge.hit_at_rest` | 501/8 | 487/8 | 138/3 | 138/3 | 44/2 | 26/1 |
| `bridge.orphan` | 15,752/76 | 16,460/67 | 2,960/19 | 2,930/18 | 1,102/12 | 1,102/12 |
| `bridge.refused` | 903,402/13 | 903,402/13 | 189,381/2 | 189,381/2 | 90,324/2 | 90,324/2 |
| `bridge.parked_undocked` | 1/1 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| `bridge.signalled_long` | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| `bridge.dock_flap` | 2/2 | 2/2 | 0/0 | 0/0 | 2/2 | 2/2 |
| `bridge.misdock` | 0/0 | 0/0 | 26,405/1 | 26,405/1 | 0/0 | 0/0 |
| `cut.gnd_sfo` | 577/328 | 577/329 | 88/68 | 88/68 | 120/79 | 116/78 |
| `lag.gnd_30m` | 83,675/323 | 84,337/323 | 8,451/55 | 8,451/55 | 12,239/70 | 12,307/70 |
| `offpave.mask` | 517,661/578 | 517,662/578 | 35,442/146 | 35,442/146 | 33,165/155 | 33,165/155 |
| `gnd.reverse` | 274/10 | 84/8 | 2/1 | 3/1 | 21/4 | 21/4 |
| `gnd.spin` | 541/112 | 541/112 | 43/13 | 43/13 | 109/27 | 108/27 |
| `phase.gate_far_from_stand` | 279/12 | 203/11 | 3/1 | 3/1 | 7/2 | 7/2 |
| `phase.flicker` | 836/254 | 835/254 | 142/54 | 141/54 | 200/76 | 192/75 |
| `pop.remove` | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |
| `teleport` | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 |

## Trade-offs and residuals

- **v1**: a departure whose transponder came on > 60 min before its push (4 % of the measured signals were > 30 min) now pushes
  from a docked stand: the hurried retraction (gates.js `hurryUndock`, sheet maximum rates) and the hold until `pushClearEta` = 0
  apply, p50 1 s from docked.
- **v2**: with the replay's hours-old plan snapshots, 'alloc' and SFO's arrival stand rarely count now; live, the relay fetches
  flysfo every ≤ 10 min and they count once the occupant has been silent ~1–11 min.
- **v3**: the newcomer appears up to 90 s late (here: once G13's bridge was back at rest). A parked aircraft being shown late is
  the cheaper error than a cab through its fuselage; nothing about its position is delayed.
- **v4**: a body stopped at a bridge waits there while its data runs on; the lag rules re-place it (40 m fade). `lag.gnd_30m`
  A 83,675/323 → 84,337/323, B 8,451/55 → 8,451/55, C 12,239/70 → 12,307/70.
- **item 13**: removing the silent occupant at first contact leaves its bridge retracting at an empty stand for a few seconds
  (`bridge.orphan` above) instead of two aircraft drawn in one place.
- **v4 residual**: C keeps 29 frames of UAL1881's OWN E8 bridge (k 0.48) in its wing, 18:56:54Z, at a re-in-block (the drawn body
  re-parked while its bridge was moving) — the verifier's new verC key; not a body entering another stand's bridge. A and B had
  no `bridge.hit.wing` before and have none after (`bridgeVeto` 0 there; C 15).
- **v6 residual**: B keeps a3c3e6 at F17, lock 8.69 m from the parked pose for 10 min (unchanged; not a lock at the stop, so
  `lockAtStop` does not apply); A keeps 17 sample-min over 6 m (4 aircraft), max 14.67 m.
- **v8 residuals**: two taxiing wings that follow their data with a wing over a footprint edge between the veto's samples —
  A UAL1757 B789, 3 wing samples at (−1421, 239), 113 frames; B AMX664 B39M, 1 wing sample at (−1328, 535), 337 frames (both
  unchanged). The dead-reckoned cases are gone (SWA496 C, SWA1083 B).
- **v5**: the SFO block-out path stays dead in practice; orphaned bridges after a contact removal remain the trade-off.
- **item 13 side effects (A)**: `overlap.gnd` keys 95 → 100 — five new 3–8-frame contacts between an arrival and a silent
  occupant that is now removed at that first contact (the fade); `clear.taxi` +27 frames / +7 keys from the same contacts;
  `gnd.acc.taxi` +23 frames and `gnd.jerk` +8 (bodies braking for a footprint: `drBrake` 396, building veto 444 → 108).

## Requests (Round 3, fix round 2)

### C3F2.1 Engine track (`js/three/renderer3.js`) — verifier v10 (realtime-15, engine side)

`renderer3.fatal()` writes its message into `#loading` and its own `#r3fatal` overlay but never calls `this.onFatal`. app.js
assigns `R.onFatal = (html) => ui.fail(html)` (the app's own fatal panel, which works after load since realtime-15), so today
the hook is dead code: `grep -rn onFatal js` finds only app.js. Please call `this.onFatal?.(html)` from `fatal()` (before or
instead of the own overlay — the app's panel carries the reload / snapshot-mode links). app.js needs no change.

### (no request) Aircraft track — the G8 overlap

For the record: the +788 `overlap.gnd` frames between the fixer's and the verifier's A runs come from `js/aircraft/types.js`
(the 737 tailplane of the aircraft track's fix round 2, which matches the ACAP plan view). A larger, correct tailplane made an
existing realtime overlap last longer; the realtime cause is fixed (item 13). Nothing to change on the aircraft side.

### C3F2.3 Lead

Please commit js/live/traffic.js, js/live/ground.js, js/live/app.js, tools/live/invariants.mjs and docs/research/
realtime_impl.md Step 10 (fix round 2 changes). The earlier draft request C3F2.2 (a bridge query from the bridges track) is
withdrawn: gates.js already exports what was needed (`solids`, `extension`, `boxHitsAc`).


# Round 5 (residuals): close-out round 5, fix round 1 (8–9 Nov 2026)

## What this round fixed

The second round-3 verifier (`c3_verify2_realtime`: 2 majors and 6 minors) showed that two fix-round-2 changes had only
looked fixed in the replay: v2, the bridge-ahead gate, and v11, the ghost expiry by `standRealloc`. Both rested on
`planKnows`, which asks whether SFO's plan was fetched after the occupant was last heard. The replay's plan snapshots were
hours old, so that almost never held there. The live relay re-fetches flysfo every 10 min, so live it holds 1–11 min after
an occupant falls silent.

This round:
1. made the harness run the plan-gated rules as the live app does;
2. fixed both rules at their root;
3. fixed the minors.

Every change in `js/live/traffic.js`, `js/live/ground.js`, `tools/live/invariants.mjs` and `sfo_live_server.py` carries a
"close-out round 5" comment. `js/live/app.js` is unchanged.

**Evidence rule.** Every number in this section comes from one harness copy, and before and after ran on that same copy.
- Harness: `tools/live/invariants.mjs` **`e52f3dfd`** (round 5; it was `2f6c5d9b`), run with `--plan-cadence live`. A frozen
  copy is in `SP/c5/realtime/h5/`.
- `tools/live/build_stream.py` **`93da6fe0`** (unchanged): the streams are the earlier ones.
- *before* = `SP/c5/realtime/root_b`: the repo at the start of this round, which is the verifier's `root_now`. traffic.js
  `42937590`, ground.js `cd2b4965`.
- *after* = `SP/c5/realtime/root_a6`: the final code. traffic.js **`51bc9e1f`**, ground.js **`d3353067`**. These two code files
  equal the repo's (WIP commit `2b323d9`); the roots' data files do not (round-6 correction, see Round 6 below).
- Shared by both roots: app.js `89696504`, gates.js `a93cce58`, sfo_stands.js `3614cdb9`, integration.js `d0a3ac6f`,
  types.js `d03d7ef4`, sfo_taxigraph.js `20d25128`. Each root has a `md5.txt`.
- Runner `SP/c5/realtime/scripts/run5.sh`, through the hook `scripts/hook5.mjs`, which logs the evidence behind every fresh
  retraction. Summaries come from `scripts/cmp5.py`.

**Streams:**
- **D**: out of sample, 8 Nov 00:30–08:30Z, 287,985 checked frames, `SP/c3/realtime_ver2/allD`. It has a real flysfo
  snapshot fetched 04:24:42Z.
- **A-w**: the verifier's segment-A window, 5 Nov 03:00–13:45Z, 387,000 frames. The plan is the 02:49Z snapshot.
- **G6**: the verifier's window, 4 Nov 19:15–21:12Z, 70,200 frames. The plan is the 18:01Z snapshot.

Each run took ≤ 1.5 GB, ran under `nice` without the lock, and took 800–2,819 s of wall time.

## Per finding

| # | finding | disposition | evidence (before → after; harness `e52f3dfd` live) |
|---|---|---|---|
| 3 (harness) | the replay runs the plan-gated rules in a state the live app never has | fixed | `invariants.mjs --plan-cadence live` (default) / `replay`: each 60-s plan poll carries `fetched_at` = max(the snapshot's fetch, the last 10-min tick), as `sfo_live_server.py` `Gates` serves it. `planKnows` was true on 7,741 of 7,902 calls on D and 5,176 of 5,387 on A-w (before arm, live cadence). Smoke test, D 05:00Z: `fetched_at` 05:00:00Z against the recorded 04:24:42Z. The opt-in relay recording flag is in C5.2 |
| v2 (major) | false 400-m bridge-ahead retractions return with the live plan cadence | fixed | far retraction (`AHEAD_EV_M`) only on SFO's actual block-out ('blockout'); 'alloc', aEv and 'window' only once the arrival is close on that stand's lead-in; plus the round-3 two-signal veto for the geometric retraction. 'arrival gone' re-docks: D **7 → 0**, A-w **8 → 0**, G6 **4 → 0**. Of these, re-docks at occupants that stay (heard parked there again later): D 2 → 0 (ASA1838 B13, UAL2400 F14), A-w 4 → 0 (ASA41 B7, UAL2038 E10, AAL1430 B27, SKW3493 C1), G6 4 → 0 (UAL34 G6 ×2, UAL2855 F17 ×2). bridge-ahead D 33 → 9, A-w 19 → 3, G6 5 → 0; every one left was followed by the arrival driving in |
| v11 (major) | `standRealloc` removes aircraft still at their stand | fixed | only ANOTHER aircraft's ARRIVAL with an ACTUAL block-in at that stand, more than `REALLOC_MARGIN_MS` (10 min) after the occupant was last heard. In the engine, A-w 'realloc' expiries **4 → 0**: AAL1175 B25, AAL3246 B24, UAL2038 E10 and ASA1438 B13, all heard there again 7–98 min later. Removals heard back at the same stand: A-w 4 → 0, D 0 → 0, G6 0 → 0. Offline over all of segment A (`scripts/realloc5.py`, served plans + raw reports): old rule 9 heard back at the same stand / 23 correct; new rule **1 / 10**. The 1 is aa7f27 UAL1385 at E8: a5cf82 UAL1363 drove onto E8 at 01:47Z and SFO has its actual in-block at E8 at 01:48Z, so aa7f27 had been towed off. The 1-min and 10-min margins give the same result. The rest wait for an aircraft to take the stand or for `PARK_KEEP_STAND_MS` (24 h) |
| v8 (minor) | two taxiing-wing building residuals | deferred → request C5.1 | not reproduced on the current data: `building` D 0 → 0, G6 0 → 0, A-w 0 → 5/1. The A-w frames are CFJNX A321, a repositioned parking (below), next to the same footprint as UAL1757. Provenance: UAL1757's wing was over `integration.js` `physics.rings[82]`; AMX664's was over the SFO Museum 'Garage A' outline. No engine change for a body that follows its data |
| v10 (minor) | renderer3 `fatal()` never calls `onFatal` | deferred | handed to the runtime-minors track this round (C3F2.1); not touched here |
| v1 side effect (minor) | after a 'no push' cancel, the push waits for a hurried retraction | fixed | one re-signal per cancel when the aircraft's own squawk or callsign changes at the same stand. A-w: 4 re-signals (squawk 2, callsign 2). B21 and AAL446 B16 pushed 40 and 43 min later; 2 came at the end of the window. AAL402 B16 `lag.gnd_30m` **424 → 199** frames. No new early-cancel. SFO's off-block estimate is deliberately not used |
| GroundPhysics lock churn (minor) | LXJ569 locked and unlocked every frame for 8 h | fixed | an invalid lock is released only when that moves something: a placement exists and this lock pose was not released before. Otherwise it is kept and logged once (event `phys-conflict`). D: `physUnlocks` **278,960 → 7**, engine locks 279,772 → 828, LXJ569 a748ec locks 278,875 → 4; A-w `physUnlocks` 43 → 2. 7 `phys-conflict` events on D, one per lock pose: LXJ569 'aircraft' with a57dc2 N453FD (nose to nose 23 m), 6 'other' (none of the logged tests names a blocker); A-w 2 (LXJ614 'aircraft' with XLJ411, DLH458 'other'). `clear.stand` 633,600/9 = (the real 0.46-m pair stays, now logged) |
| 2-2A (minor) | silent dock at the remote stand 2-2A drawn 37 m short | fixed (root cause differs) | not a silent dock. SWA2974 stopped on its own data at 0 kt, 34 m from the stop node and **33 m beside** the stand's axis, and was put at 2-2A by the remote-stand 40-m disc. Remote stands now also need the contact-stand lateral limit. D `phase.gate_far_from_stand` **127,643/2 → 28/1**. ac4b95 and ad4afb, which really parked at 2-2A within 1 m of the axis, still match. Not claiming the stand exposed a second defect, fixed with it: a silent aircraft that had pushed was dropped (next row) |

**Found and fixed: repositioned aircraft dropped while still parked.** A pushed aircraft that went silent while stopped off
the taxiways was dropped 75 s after its last report.
- On A-w, before: 22 such drops, of which **18 were heard again at the same place** 0–434 min later. Examples: SWA2974
  ac4843 +434 min, ACA761 +429, CFJNX +223, DAL2197 +120, AAL2651 +83.
- On D, SWA2974 would have vanished at 03:42Z, and the aircraft was next heard 49 m away 260 min later.
- Now: a pushed aircraft that moved more than `REPOS_M` (200 m) from its off-block point and stopped off the taxiways and
  runways stays parked where it stopped. Its departure state is cleared, as by an in-block, and an event `repos-parked` is
  logged.
- Counts: D 8, A-w 12, G6 4.
- The first version kept `tr.pushed`. SWA2974, heard again at 08:02Z, then went silent short of D6. It was not docked and
  was dead-reckoned into D6's rest tunnel: `bridge.hit.wing` 267 frames. Clearing the departure state fixed that (D
  `bridge.hit.wing` 216/2 = before).

## Classes (frames / keys, before → after)

| class | D before | D after | A-w before | A-w after | G6 before | G6 after |
|---|---|---|---|---|---|---|
| `overlap.gnd` | 236/13 | 251/16 | 117/7 | 117/7 | 15,446/3 | 15,446/3 |
| `clear.stand` | 633,600/9 | 633,600/9 | 369,630/3 | 369,644/4 | 57,271/8 | 57,271/8 |
| `clear.taxi` | 116/18 | 164/24 | 28/6 | 38/9 | 59/5 | 59/5 |
| `building` | 0/0 | 0/0 | 0/0 | 5/1 | 0/0 | 0/0 |
| `bridge.hit.fus` | 61/1 | 61/1 | 13/1 | 13/1 | 0/0 | 0/0 |
| `bridge.hit.wing` | 216/2 | 216/2 | 0/0 | 0/0 | 0/0 | 0/0 |
| `bridge.hit_at_rest` | 277/3 | 277/3 | 13/1 | 13/1 | 0/0 | 0/0 |
| `bridge.orphan` | 2,622/16 | 3,955/29 | 1,582/11 | 2,225/14 | 906/4 | 906/4 |
| `bridge.refused` | 84,318/2 | 84,318/2 | 316,448/2 | 316,448/2 | 64,851/1 | 64,851/1 |
| `cut.gnd_sfo` | 100/67 | 101/67 | 126/69 | 133/69 | 39/28 | 39/28 |
| `lag.gnd_30m` | 14,120/63 | 14,120/63 | 19,938/60 | 19,791/61 | 2,886/24 | 2,886/24 |
| `offpave.mask` | 34,303/149 | 34,303/149 | 144,258/132 | 431,976/132 | 7,909/73 | 7,909/73 |
| `gnd.reverse` | 2/2 | 2/2 | 4/1 | 4/1 | 4/1 | 4/1 |
| `gnd.spin` | 72/17 | 72/17 | 73/12 | 73/12 | 35/10 | 35/10 |
| `phase.gate_far_from_stand` | 127,643/2 | 28/1 | 87/3 | 87/3 | 30/1 | 30/1 |
| `phase.flicker` | 172/64 | 171/64 | 167/46 | 167/46 | 82/26 | 82/26 |

## Trade-offs and residuals

- **bridge.orphan**: D +1,333 frames / +13 keys (133 s in 8 h); A-w +643 / +3. These are the arrivals that did drive in:
  without far evidence, the ghost's bridge now starts back only when the arrival is close on the lead-in, so it is still
  out for ~5–20 s when the ghost is removed at contact.
  - Before this round, those early retractions came from 'alloc' (D 5 of 11 right, A-w 6 of 12) and from 'window' (D 12 of
    13). The same evidence produced the false ones: D 6 + 1, A-w 6 + 1, G6 2 + 2.
  - A real gate change and a real stand assignment look the same in SFO's plan for the arrival. Whether SFO extends a late
    departure's window cannot be checked on 3 snapshots (UAL2855 F17 stayed past its window). Neither is assumed.
  - With fresh snapshots recorded (C5.2), the 'window' signal can be validated and re-admitted. On the old plan cadence it
    held for 12 of 13 on D.
- **overlap.gnd** D +15 frames / +3 keys, **clear.taxi** D +48 / +6, A-w +10 / +3: first contacts between an arrival and a
  ghost whose bridge was not retracted early (the ghost is removed at that contact).
- **offpave.mask** A-w +287,718 frames net, all from one aircraft (ASA503 1,280 → 289,121 frames): ASA503 B39M, now kept parked where it stopped on 5 Nov 05:22Z (37.6250
  N, −122.3991 W, the west maintenance area). Before, it was dropped after 75 s, and it was next heard 661 min later. The
  rendered pavement mask does not cover that spot: it was off the mask while it still reported, 1,280 frames before. A
  static-data gap: request C5.3.
- **building** A-w +5 frames: CFJNX A321, kept parked by repos, at (−1611.6, 324.2) next to `physics.rings[82]`, the
  footprint of the UAL1757 residual. Added to request C5.1.
- **clear.stand** LXJ569~N453FD (0.46 m) is unchanged: a real stand-clearance conflict between two parked aircraft that
  the placement cannot resolve within 15 m. Now logged once instead of churning.
- **phase.gate_far_from_stand** D 28/1 (UAL1274 E12) is pre-existing and unchanged.
- **Harness limitation**: the live cadence keeps the recorded plan content. For the plan-gated rules it is a pessimistic
  proxy that assumes SFO's plan did not change after that snapshot. That is why C5.2 is worth the owner's decision.

## Requests (Round 5)

### C5.1 Buildings / integration track: provenance of the footprints under taxiing / parked wings (verifier v8 residuals)

Aircraft that follow their own data put a wing over a footprint of the building grid. The realtime track does not move a
body off its reported path for this. Either the footprint or the data is wrong, and only the footprint's owner can tell
which.
- **`data/buildings3d/integration.js` (`d0a3ac6f`) `physics.rings[82]`** (ring 57 in `c869b8f3`; 18 vertices; bbox x
  −1594.7…−1323.0, z 243.8…356.1):
  - UAL1757 B789 (a31a57), taxiing on 5 Nov 04:10:56Z, reference point (−1421.5, 239.2): 3 wing samples, 113 frames
    (fix-round-2 run). The ring's south edge lies 31 m from the reference point; the half span is 30 m.
  - CFJNX A321 (c0192e), 5 Nov 09:44:26Z, holding at (−1611.6, 324.2) by its west edge: 5 frames (A-w after).
  - Please name the asset unit this ring comes from and the source of its edges. Please also say whether it should block an
    airliner wing (about 4–6 m above the apron). If the part under the wing is lower, or is a canopy or soffit above wing
    height, the physics ring set needs that height band.
- **SFO Museum 'Garage A' outline** (`data/sfo_airport.js` structures, kind garage; in the building grid). AMX664 B39M
  (ad928d), 7 Nov 03:48:51Z, reference point (−1328, 535): 1 wing sample, 337 frames. No `integration.js` ring lies within
  35 m.
  - Does the outline really reach to within ~18 m of that taxi path? If not, should the landside 3-D asset's footprint
    replace it in the grid?

### C5.2 Lead / owner: the relay's opt-in `--record-sfo-gates` (needs_owner; flag not enabled — relay since restarted without it, see Round 6)

`sfo_live_server.py` has a new flag, `--record-sfo-gates`, OFF by default. With `--record`, it also calls `Gates.want()`
every `MIN_INTERVAL` + 5 s. This is the same path a client's `/api/gates` poll takes: at least 10 min between fetches
(shared with `gatecheck.py`), a conditional GET, gzip and the identifying User-Agent. The snapshots land in
`refs/cache/gate_truth/`.

Why it would help: in 4 days of recording, the relay fetched only 3 flysfo snapshots, because no client asked. Without
fresh snapshots, no replay can show how the plan-gated rules behave live, for example:
- SFO's actual in-blocks for `standRealloc`;
- the window ends behind 'window';
- the gate changes behind 'alloc'.

Terms (`docs/research/gate_truth.md` §7): flysfo publishes no terms of use, and robots.txt does not exclude the path.
Whether SFO permits a continuous relay is **not verified**, and the document says to ask SFO before building a live
dependency. The flag fetches at the same rate as an open app, but it does so all day. Enabling it is the owner's decision.
When this was written the running relay had not been restarted. (Round-6 correction: it was restarted on 9 Nov at 04:35:53Z,
pid 6641, `--port 8000 --host 0.0.0.0 --record refs/cache/rec --quiet`. So it runs the round-5 relay code `d741a25f` with the
flag OFF; `/api/ping` answers. The flag takes effect only if the owner enables it at a restart.)

### C5.3 Static track: pavement at the west maintenance area

ASA503 B39M (ad3c1f) taxied to (−2090.5, −687.3) on 5 Nov at 05:22Z (37.6250 N, −122.3991 W), stopped and went silent. It
was next heard 661 min later, 1.9 km away. It was off the rendered pavement mask while it still reported (1,280 frames),
and parked there it is off the mask for 8 h: `offpave.mask` 289,121 frames, A-w after.
- Please check, against the NAIP imagery, the paved area around that point (apron or hangar floor).

### C5.4 Lead

The final code files are already in the lead's WIP commit `2b323d9` (9 Nov 01:59Z; the code files equal the repo's, not the
replay roots' data files): `js/live/traffic.js` (`51bc9e1f`),
`js/live/ground.js` (`d3353067`), `tools/live/invariants.mjs` (`e52f3dfd`) and `sfo_live_server.py` (`d741a25f`: the opt-in
flag only). Please commit this section.
- The relay change takes effect only on a restart.
- `--plan-cadence live` is the harness default now. Older numbers in this document come from the replay cadence and are not
  comparable with this section's numbers.

# Round 6 (close-out round 6, 9 Nov 2026): round-5 verifier residuals + the F16 overlap regression

Inputs: the round-5 realtime verifier (6 minors, `SP/c5_r5verify1_realtime.json`) and finding 6 of the round-5 static verifier
(`SP/c5_r5verify1_static.json`: a stale-parked B39M overlapping another at F16). Work log: `SP/c6/realtime/NOTES.md`.

## Harness, roots, runs

- Harness **H6** = `SP/c6/realtime/h6/`: `tools/live/invariants.mjs` **`e52f3dfd`** (= the round-5 H5, unchanged this round),
  `tools/live/build_stream.py` **`93da6fe0`**, `--plan-cadence live`. Runner `SP/c6/realtime/scripts/run6.sh` with the round-5 hooks
  (`hook5.mjs` `62521f06`, `hook_c3.mjs` `2f430f0e`); summaries `scripts/cmp6.py` (classes / counters) and `scripts/an6.py` (events).
- *before*: the code at the start of the round = the repo HEAD `714401a` (traffic.js `51bc9e1f`, ground.js `d3353067`, gates.js
  `11af0f1d`). For A-w and D the before arms are the round-5 verifier's `Acur` / `Dcur` runs, made on the same harness md5, runner
  and hooks, on `SP/c5/realtime_ver1/root_cur`; the after root `SP/c6/realtime/root_newv` is a copy of that root with only
  traffic.js / ground.js replaced, so both arms read the same data (stands `50bf3003`, pavement `bf561974`, integration `0847e940`).
- *after* (final): traffic.js **`15c462a2`**, ground.js **`58a0ed55`**; app.js, gates.js, harness and data unchanged.
- *47af104*: `SP/c6/realtime/root_b47` = root_cur with the 47af104 traffic.js `42937590` / ground.js `cd2b4965` / gates.js `a93cce58`
  (the code of the static verifier's 550-frame arm), for the F16 bisect.
- Streams: **F16** = the static verifier's `SP/r3/all` (`f6ff7ceb`), window 5 Nov 00:05–00:20Z, warm 8,400 s (UAL1835's 22:12Z
  arrival is inside the warm-up); **A-w** 5 Nov 03:00–13:45Z (387,000 frames) and **D** 8 Nov 00:30–08:30Z (287,985 frames) as in
  Round 5; **Dw** = D 00:50–01:00Z, warm 1,500 s.

## Per finding

| # | finding | status | what changed, and the evidence |
|---|---|---|---|
| S6 | F16 overlap (static verifier finding 6) | fixed | **Root cause** (bisect on the F16 window): with the 47af104 code the arrival UAL1811 (a12a7f) retracted the bridge of the silent UAL1835 (a12ac5) on geometry at 00:15:38Z (on F16's lead-in, 41.8 m from the stop) and so removed it at first contact 0.6 s later (`into`). Round 5 re-applied the round-3 two-signal veto to that geometric retraction, and here SFO's plan was wrong on both counts: it had UAL1811 at E6 and still listed UAL1835 at F16 (it had pushed unseen; heard taxiing as UAL765 at 00:16:56Z, raw reports). No retraction, so no `into`; and `keeps` (SFO lists the ghost there) blocked the contact removal, so the ghost stayed until UAL1811's in-block replaced it. gates.js / ground.js round-5 changes are not involved. **Fix** (ground.js): an arrival whose own newest report is on the ghost's stand lead-in, close and heading in (`traffic.onLeadInClose`, the retraction's own test) counts as driving into it (`intoLead`), whatever the plan says; and for an `into` arrival the ghost goes when its newest report lies on the ghost (as off the stands), before the drawn contact. The veto still holds the bridge for an arrival that may turn off. F16 window overlap.gnd: 47af104 **3** / round-5 code **389 frames (488 m²)** / after **0** (F1b / F1c / F1f; F1m with the intermediate traffic.js is identical). |
| 1 | repos-parked clears departures that only paused | fixed | traffic.js: a repositioned aircraft (pushed, > `REPOS_M` from its off-block, off the taxiways) stays drawn where it stopped with its departure state (`tr.reposHold`); the state is cleared, as by an in-block, only after `REPOS_HOLD_MS` = 20 min of silence there (design value: > 2× the longest departure pause the verifier found, 9 min; < ½ the shortest genuine reposition silence, 48 min). Heard again first, it keeps `pushed` / `offBlock` and taxis on without a second off-block. A-w: repos-parked **12 → 9** (CAL003, EVA629, AAL2569 now resume as departures); EVA629's second off-block gone (off-block events 168 → 167; aircraft with > 1 off-block 8 → 7). D: 8 → 7 (the one gone resumed). The 9 / 7 left were silent ≥ 20 min where they stopped (SWA2974's D6 rest-tunnel case: bridge.hit.wing on D 216/2 before and after, unchanged). |
| 2 | re-signal after 'no push' far ahead of the push | fixed | traffic.js `departureSignal`: the squawk / callsign re-signal also needs SFO's own off-block (estimated / scheduled, no actual yet) within `OFFBLK_NEAR_MS` (15 min); the syncBridge nodock branch now marks `noPush.used` too. A-w re-signals **4 → 2**, leads to the push **39.7 / 43.4 min → 6.0 min (JBU134 B21) / 10.4 min (AAL402 B16)**, inside the transponder-on p90 (19.2 min); the two at the window end (DAL2721, FFT1230) no longer fire. lag.gnd_30m on A-w is unchanged (19,791 / 61 frames / keys) (AAL402 stays low). Unit check `scripts/unit6.mjs`: the AAL402 case re-signals 43.4 min ahead / with no plan before, not after; at 13.4 min ahead it does. |
| 3 | orphan bridges / ghost contacts without the far retraction | partly | Accepted trade-off of round 5, unchanged in principle. The S6 fix removes ghosts earlier for arrivals on the lead-in (D 'stale-replaced' via `lead` 9 of 34), which also cuts contacts with waiting ghosts: D overlap.gnd 251/16 → 239/12 and clear.taxi 164/24 → 146/19; bridge.orphan 3,955/29 → 4,056/29 / A-w 2,225/14 → 2,264/14 (the ghost's bridge now retracts from an empty stand instead). Re-admitting 'alloc' / 'window' within AHEAD_M needs fresh SFO snapshots (C5.2) to validate — deferred. |
| 4 | data gaps (ASA503 off the mask, CFJNX near ring 82) | needs other tracks | No realtime change: C5.3 (static) and C5.1 (buildings) are still open; A-w offpave.mask 431,976 → 431,923 frames (ASA503 still parked off the rendered mask, C5.3), building 5/1 → 5/1 (CFJNX, C5.1). |
| 5 | logConflict without 'mask'; the released lock never reaches its placement | fixed | ground.js: `logConflict` reports `why: 'mask'` for the pavement-mask release. Root cause of the kept lock: after the release the controller's 8-m off-stand rest acceptance (report scatter) left the body where it stood, so `syncBridge` locked it again in place. Now the release sets `tr.physMove` (≤ 2 per aircraft): the controller re-places the body with a fade onto the data pose + `tr.physOff` (never a creep — an intermediate build that crept drove LXJ614 through XLJ411 for 139 frames on A-w, replaced), and syncBridge locks it only there (0.6 m). LXJ569 ~ N453FD clearance **0.46 → 1.46 m** (Dw window, same harness); lock-kept frames D 278,953 → 0; phys-conflict events D 7 → 0, A-w 2 → 0 (all placements reached); offpave.mask D 34,303 → 24,406 frames (the static R4.1.5 mask releases now reach their placement; Dw window 2,964 → 475). |
| 6 | closeout text (C5.2, 'repo files') | fixed | Round 5 text corrected in place: root_a6's **code** files equal the repo, its data files do not; C5.2: the relay was restarted on 9 Nov 04:35:53Z (pid 6641, `--record refs/cache/rec --quiet`, no `--record-sfo-gates`) and runs the round-5 relay code `d741a25f` (checked with `ps` and `/api/ping`, 10:12Z). |
| v11 | realloc trade-off | deferred | No change (needs C5.2 snapshots). |

## Classes (frames / keys, before → after)

Same harness, same data, before = the code at the round start, after = the final code. A-w and D: verifier `Acur` / `Dcur` → `Anew2` / `Dnew2`.
F16: `F1c` → `F1f` (the 47af104 code, `F1b`, in brackets). Classes not listed are identical in both arms.

| class | F16 window (9,000 frames) | A-w (387,000) | D (287,985) |
|---|---|---|---|
| overlap.gnd | 389/1 → **0** (3/1) | 117/7 → **95/5** | 251/16 → **239/12** |
| clear.taxi | 9/3 → 4/1 | 38/9 → 28/7 | 164/24 → 146/19 |
| clear.stand | = | 369,644/4 → 369,661/5 ¹ | 633,600/9 → 633,598/9 ² |
| bridge.orphan | 191/3 → 327/4 (295/4) | 2,225/14 → 2,264/14 | 3,955/29 → 4,056/29 |
| offpave.mask | = | 431,976/132 → 431,923/132 | 34,303/149 → 24,406/149 |
| cut.gnd_sfo | = | 133/69 → 135/70 | 101/67 → 107/72 ³ |
| lag.gnd_30m | = | = | 14,120/63 → 14,126/63 |
| gnd.acc.taxi | 15/2 → 17/3 | = | = |
| bridge.hit.wing / building | = | = (building 5/1, CFJNX) | = (216/2) |

¹ LXJ614 ~ XLJ411 (XLJ411 taxiing past): 39 frames of overlap → 20 frames of overlap then 17 frames at 1.41 m.
² LXJ569 ~ N453FD: 0.46 m → 1.46 m after its placement move at 00:45:15Z (`Dw_b` → `Dw_a`, 00:50–01:00Z); the pair stays in
clear.stand because ICAO code-B stands ask 3 m. ³ The 7 placement moves are fades (cut 'repark').

Counters / events (before → after): A-w repos-parked 12 → 9 (held 16, resumed 7), off-block events 168 → 167, squawk / callsign
re-signals 4 → 2, phys-conflict 2 → 0, physLockKept frames 41 → 0; D repos-parked 8 → 7 (held 9, resumed 2), phys-conflict 7 → 0,
physLockKept 278,953 → 0, 'stale-replaced' through `lead` 9 of 34. Intermediate build (creeping placement moves, traffic.js
`25f7cd36`): A-w overlap.gnd 214/5 (LXJ614 ~ XLJ411 139 frames) — the reason the move is now always a fade.

Runs (all exit 0, ≤ 1.5 GB each, `nice`, at most 2 at a time): F1b / F1c / F1m / F1f (≈ 11 min each), Anew2 (48 min), Dnew2 (39 min),
Dw_b / Dw_a (2 min each); the intermediate Anew / Dnew and the killed `*_killed` runs are kept under `SP/c6/realtime/runs/`.

## Requests (Round 6)

- C5.1 (buildings: ring 82 provenance) and C5.3 (static: pavement at the west maintenance area) stay open; C5.2 stays with the owner.
- C6.1 Lead: please commit `js/live/traffic.js` (`15c462a2`), `js/live/ground.js` (`58a0ed55`) and this document. No relay or
  harness change this round (`sfo_live_server.py` `d741a25f`, `invariants.mjs` `e52f3dfd`); the running relay needs no restart for it.

# Round 7 (close-out round 7, 9 Nov 2026): the round-6 verifier's five residuals

Inputs: `SP/c6_r6verify_realtime.json` (5 minors), the round-6 fixer's report and `SP/c6/realtime/NOTES.md`. Work log:
`SP/c7/realtime/NOTES.md`. Final code: traffic.js **`cd924c19`**, ground.js **`b053a72e`**. The lead's WIP commit `eab2b71`
already contains both files. app.js, `invariants.mjs` and `build_stream.py` are unchanged.

## Harness, roots, runs

- Harness **h7** = `SP/c7/realtime/h7/`, a frozen copy of the round-6 verifier's `hv`: invariants.mjs `e52f3dfd` (= H6),
  build_stream.py `93da6fe0`, hooks hook5 `62521f06`, hook_c3 `2f430f0e`, hook_st `ca7b29b5` (logs the state of the STHEX hexes
  every 60 s). `--plan-cadence live`. Runner `scripts/run7.sh`, comparison `scripts/cmp7.py`. Each root's `md5.txt` lists every
  input.
- **before** = `root_b`, a hard-link copy of the verifier's `root_r6`: the repo code at the start of the round (traffic
  `15c462a2`, ground `58a0ed55`, gates `21557c7d`, fit `65e8ffe8`) with that root's data (stands `50bf3003`, pavement `bf561974`,
  integration `cc520dc0`).
- **after** = `root_a3`: root_b with only traffic.js / ground.js replaced by the final files. An intermediate `root_a` (ground
  `c287930e`) was run on the same windows (Fa / Da); its numbers appear below where they explain a change.
- Streams:
  - **D** = `SP/c3/realtime_ver2/allD` (`0a3b478f`), 8 Nov 00:30–08:30Z, warm 300 s, 287,985 frames (covers a11b00, LXJ569 and
    the three waiting-ghost keys).
  - **F16** = `SP/r3/all` (`f6ff7ceb`), 5 Nov 00:05–00:20Z, warm 8,400 s, 9,000 frames (the vetoed retraction).
- Runs, all exit 0: Db / Da3 (D, ≈ 19–37 min) and Fb / Fa3 (F16, ≈ 10 min). Intermediates: Fa, Da, Fa2, and Da2 (killed by me,
  `runs/Da2_killed`). That is 8 replays against a budget of ~4. The extra ones were needed to measure the follow-up code, and they
  cost little.
- Db reproduces the round-6 fixer's Dnew2 in every class. A-w was not replayed. For item 1 the three A-w departures were checked
  on the raw reports instead (below).

## Per finding

| # | finding | status | what changed, and the evidence (before → after, same harness / root) |
|---|---|---|---|
| 1 | reposition hold dropped when heard again standing still; the 20-min clock only ran while silent | fixed | **Root cause:** the reacquire branch cleared `tr.reposHold` on any new report, and `update()` parked only stale tracks (`now − lastRecv`). **Now:** the hold stays while the reports stay within `REACQ_PARK_M` (15 m) of where the aircraft stopped and below 3 kt on the ground. It is dropped (`reposResumed`) only on a report that moves away, is at taxi speed, or is airborne. Parking is due `REPOS_HOLD_MS` after the stop (`H.t`), silent or heard. A hold already running keeps its start when the aircraft goes silent again. **a11b00** (AAL2294 → tow out of B23, squawk 1200): before, the hold was set 07:25:25Z and dropped at the 07:34Z re-hear, so the aircraft kept `pushed` and its B23 off-block to the window end. After, the hold is kept through the re-hear and the aircraft is `repos-parked` 07:45:25Z (`held 20, heard 1`), with `pushed` false and no off-block from 07:46Z. D: reposParked 7 → 8, reposResumed 2 → 1, off-block events 180 = 180. The A-w departures that must still resume move more than 15 m long before 20 min (raw reports, `SP/c3/realtime/allA`): CAL003 creeps away from 07:44Z and taxis 07:54Z; EVA629 stops 12:37:04Z and moves 12:43:30Z; AAL2569 stops 02:33Z and moves 02:38:26Z. Not re-replayed. Scope: a tow that never goes silent is still never held, as in rounds 5 and 6. |
| 2 | veto + 'lead' removal leaves the bridge retracting from an empty stand | partly | **Two changes:** (a) traffic.js: the plan veto is lifted for an arrival committed to the stand — close on the lead-in, heading in, nose within `AHEAD_COMMIT_M` (20 m) of the occupant's tail (dS − L). Its bridge then retracts ahead (`bridge-ahead commit:1`, counter `aheadVetoCommit`). DAL545's vetoed C1 case had a 25–30 m gap, so it stays vetoed. (b) ground.js: at a stand, when an `into` arrival's newest report lies on the ghost but its drawn body is still more than the lead margin (item 5) away, the ghost is removed **waiting** for its bridge (`ghostWait`). It stays drawn at the door and fades at ≤ 30 % extension, or when the drawn arrival comes within the margin. The label `into` is now 'ahead' when a retraction ahead was running, and 'lead' only without one. **Evidence:** F16 window: the commit fires for UAL1811 → UAL1835 at 00:15:38.05Z, but only 0.6 s before the removal, because UAL1811 turned onto F16's lead-in at the ghost. No earlier evidence exists in that geometry. Orphan F16/1 116 → 110 frames (the wait); G1 99 → 97 ×2; G8/1 13 → 24 (UAL2313 now goes ~1 s earlier by the margin, which removes its 4 `clear.taxi` frames with UAL1243). Total 327/4 → 328/4, overlap.gnd 0 = 0. **D:** the veto never fired in either arm (`aheadVetoSFO` 0). All 9 'lead' removals had a non-vetoed geometric retraction 1–7 s before. So the round-6 D orphan rise was the earlier removal, not the veto. The verifier's reading of 'lead' as 'vetoed' came from the old label. The ghost wait cuts D9 66 → 55, E13 77 → 73, E3 117 → 105, F21 72 → 46 and E7 54 → 53. The item-5 early drops add 5–8 frames at B24, B3, D6, E10, E11 and F19. bridge.orphan D **4,056 → 4,048**. **Residual:** a hurried retraction needs 16–91 s (½ to pass 50 %). The evidence rules (round 5) start it only 1–7 s before contact, so most orphan frames at removed ghosts remain. Only an earlier retraction on weaker evidence would cut them, and that is the round-5 trade-off: deferred with C5.2. |
| 3 | overdue departure (SFO's estimate passed, no block-out) never re-signals | fixed | traffic.js `offBlockNear`: the one 'no push' re-signal now also accepts SFO's estimated / scheduled off-block up to `OFFBLK_LATE_MS` (= EARLY_MAX_MS, 60 min; design value) **past**, with no actual block-out. The round-6 gate (≤ 15 min ahead) is unchanged. `cancelEarly` still uses `offBlockAhead`. Unit check `scripts/unit7.mjs` (the verifier's unit6v plus 3 cases), root_b → repo: far ahead (43 min) null → null; near (13 min) 'callsign' → 'callsign'; no plan null → null; 5 min overdue null → **'callsign'**; 50 min overdue null → **'callsign'**; 70 min overdue null → null; actual block-out published null → null; used null → null. No such case occurs in A-w or D (inferred, as the verifier noted). |
| 4 | LXJ569 1.46 m from N453FD: below the code-B stand clearance | partly | ground.js: off-stand placements first look for a pose with the ICAO stand clearance of the larger code of each pair (wingspan < 24 m → 3 m, < 36 m → 4.5 m, else 7.5 m; ICAO Annex 14 Vol I 3.13.6, as in `clear.stand`), plus `ICAO_SAFE_M` 0.25 m for the sampled test. The search covers 6 m on the mask, then 6 m on the union, and only then falls back to the old 1-m chain. A NEW lock pose valid at 1 m but not at the ICAO clearance is released once (within `PHYS_MOVES_MAX`, counter `physIcaoUnlocks`) when the placement has an ICAO pose ≥ 0.6 m away. D clear.stand **633,598/9 → 610,024/9**: EJA374 ~ EJA422 (E55P, 2.52 m) 21,363 → 12 frames; UAL2397 ~ UAL2478 139 → 0; EJA745 ~ EJA754 (2.34 m) 172,969 → 14, but EJA745 now stands at 3.00 m (to 2 decimals) from EJA527 for 170,871 frames. That is the 0.6-m lock tolerance at the placement, below the 3.0 test by < 0.01 m. physMoves 7 → 9 (two fades, cut.gnd_sfo 107/72 → 111/75). **LXJ569 ~ N453FD stays at 278,905 frames:** the placement found no pose with 3 m within the 6-m scatter, so it fell back to the 1-m pose (inferred from the code path; the pair's frames are unchanged). Moving a parked aircraft further than the report scatter is not done. |
| 5 | 1–3-frame overlaps of waiting ghosts with the arriving body | fixed | ground.js: a moving body drops a waiting ghost with a lead margin of 0.5 m + `WAIT_LEAD_S` (0.5 s) of its own travel, not at the drawn contact. The fade passes 50 % only 0.2 s plus one step after the drop. The same margin also removes `into` stand ghosts (`near`). D: UAL1272 ~ UAL705 2 → **0**, UAL1320 ~ UAL1971 1 → **0**, AAL1430 ~ AAL2234 3 → **0**; also ASA1386 ~ ASA788 3 → 0 and UAL2364 ~ UAL650 3 → 0. overlap.gnd **239/12 → 227/7**, clear.taxi 146/19 → 129/14. Cost: 5–8 more bridge.orphan frames at each of those stands (in the item-2 total above). |

## Classes (frames / keys, before → after; Db → Da3, Fb → Fa3; classes not listed are identical)

| class | D (287,985 frames) | F16 window (9,000) |
|---|---|---|
| overlap.gnd | 239/12 → **227/7** | 0 → 0 |
| clear.taxi | 146/19 → 129/14 | 4/1 → 0 |
| clear.stand | 633,598/9 → 610,024/9 | = |
| bridge.orphan | 4,056/29 → 4,048/29 | 327/4 → 328/4 |
| cut.gnd_sfo | 107/72 → 111/75 | = |
| offpave.mask, lag.gnd_30m, bridge.hit.*, building, gnd.* | = | = |

Counters, D: repos-parked 7 → 8 (heard 1: a11b00), reposResumed 2 → 1, physMoves 7 → 9, physIcaoUnlocks 0 → 2, drop_ghostWait 0 → 5,
dropWaitCut 16 → 21, aheadVetoCommit 0 → 0. F16: aheadVetoCommit 0 → 1 (aheadVetoSFO 1 → 0), drop_ghostWait 0 → 3.

## Requests (Round 7)

- C7.1 Lead: please commit the closeout doc. traffic.js `cd924c19` and ground.js `b053a72e` are already in `eab2b71`. No relay or
  harness change: `sfo_live_server.py` is not touched. The relay I found stopped after the ~16:38Z machine restart is running
  again (pid 8012 since 18:17Z, not restarted by me).
- C7.2 Next realtime round, optional: raise `ICAO_SAFE_M` to cover the 0.6-m lock tolerance, or lock at the placement pose, so that
  ICAO placements measure ≥ 3.0 m (EJA527 ~ EJA745). This needs one D replay to verify; it was not done this round because of the
  usage limit.
- C5.1, C5.2 and C5.3 stay open as before.
