# Phase 3 P3-C2: the day suite

Package P3-C2 of `docs/phase3/design.md` (§5, §7.2). It judges the whole simulator: it runs days, looks at what `stateAt`, `events`,
`runway` and the trajectories really show, and applies the rules of §5 with its own geometry. All results are inferred traffic
(`src: 'inf'`); nothing here names a flight.

| File (sha3d/) | What |
|---|---|
| `tools/sim/test_day.mjs` | the checks and the driver |
| `tools/sim/fixture_sim.mjs` | the days, the test weather, the planted faults |
| `tools/sim/pave.mjs` | the drawn pavement as a point test, and its comparison with the page |
| `tools/sim/day_report.mjs` | tables, findings and the two plots from the results |

```bash
node tools/sim/test_day.mjs                      # all days, two workers: 2 min 40 s to 4 min here, by the load
node tools/sim/test_day.mjs 2026-11-20           # one day: 30-45 s;  quick 2026-11-20: 20 s;  planted | cost: that part only
node tools/sim/test_day.mjs 2026-11-13:intowind  # a snapshot day with the other runway rule (7 switches)
node tools/sim/day_report.mjs [findings | plots] # tables; every example of a failed row; the plots
SOFTGL=1 node livetest.mjs tools/sim/pave.mjs    # pave.mjs against SHA.qa.pavedVec in the page (8 s, no render)
```

---

## 0. Current state

Final run 2026-12-21 22:56-22:59Z, after `js/sim` had not changed for 21 min, 159 s: **362 pass, 58 fail, 12 known fail** on ten days
(41-45 rows a day). Tested `js/sim` (sha256): alloc 87547f8880c2, bodies 24339ddf43b1, notam 9fad74eebc38, path 8ce5db486129, perf
9e60f52cd0bc, plan 8b95f5261019, resv 16bf8dee50d4, router 166b34e05ca5, runway 0eaf1aa2e304, sched 81ff25eb0956, sim 54614bc9ccc1,
traj bc86842abecb.

The 58 fails are eight rows, most of them on every day:

| Row | Days | What | For |
|---|---|---|---|
| `crossing` | 3 of 10, one case each | a departure enters 18L/36R at H4 1.6-2 s before the tail of a landing that leaves at A2 has passed it | C1 (§3.1) |
| `follow` | 8 of 10 | 1-3 pairs a day follow closer than 60 m (smallest 42.5 m, at 4-8 m/s, for 1-6 s) | C1 or the target (§3.2) |
| `lowvis` | fog test day | 8 finals begin after the fog report has arrived; all were decided before it | C1 (§3.3) |
| `wing` | all | 5-22 passes a day closer than 4.5 / 7.5 m to a parked aircraft outside the 25 stand pairs built closer; smallest 2.75 m at 224 beside 225 | stands / B (§3.4) |
| `pavement` | all | 0.02-0.05 % of the wheel samples off the drawn pavement, at three places of the east apron | pavement data (§3.5) |
| `rot`, `rotNarrow` | all; 8 of 10 | 71-87 % of the narrow-bodies clear 18L/36R within 50 s when most landings are on 36R (99 % on 18L) | B (§3.6) |
| `hours` | 8 of 8 | 5-12 of 48 hourly counts outside ±10 % | the target cannot be met (§3.7) |

Everything else of §5 passes on every day, among it: **no contact between two aircraft down to 0.1 s, no two moving aircraft closer
than 10 m**, no runway incursion, no opposite take-offs or corridor conflicts at a switch, no jump at any phase change, 0 double
occupied stands, same hashes on a second run.

## 1. Days

| Name | Day |
|---|---|
| `2026-11-10`, `-12`, `-13`, `-14`, `-20` | public plans, weather observed (`data/sha_snapshot.js` `days[]`) |
| `south` | plan of 15 Jul 2026, south flow all day, **test weather** |
| `switch` | plan of 18 Nov 2026, switches at 09:48 and 20:48, **test weather** |
| `closure` | plan of 17 Nov 2026 with 40-odd departures moved into 04:00-06:00 and 01:00-03:30 and late arrivals moved to 00:20-01:20: 52 movements start inside the F4551 / F4552 window; **test weather** |
| `fog` | plan of 16 Nov 2026, RVR 300-450 m in 07:00-08:59 and 13:00-13:29, **test weather** |
| `oe:2026-11-12` | 12 Nov with the local overlay: counts only, nothing per flight is printed or stored; skipped with a line without the local tables |

**Test weather is scripted, not observed** (reports end in `RMK TEST`): the Iowa archive the design names is not reachable from this
sandbox, so its real summer day and real switch day could not be used. Not in the suite, run once: 13 Nov with the other runway
rule (7 switches), the same rows pass and fail as on 13 Nov.

## 2. How it measures

- **Aircraft** are the outlines of the drawn models: cuts through the `.sfom` meshes (fuselage, wing, tailplane, engines), not the
  planform of `js/sim/bodies.js`. That table has the A330 wing tip 4.6 m, the A350 3.4 m and the A320 1.6 m too far aft (§4).
- **Contacts**: a 1 s grid with a margin that cannot miss a pair (path of the outermost point of both), then 0.1 s, then 10 ms. Checked
  against a plain search of `stateAt` at 0.25 s over two hours: 43 pairs under 10 m, none missed.
- **The state**: about 19,000 `stateAt` calls a day against the trajectories (0 differences), 5,200-5,350 phase changes found to 1 ms.
- **Runways**: axes, thresholds and the 90 m holding lines from `sha_airport.json`; times from the poses (nose tip, tail), not from the
  scheduler. Tolerance 0.5 s where nose tip and nose gear differ.
- **The checks are tested**: 18 planted faults (wing tips that touch for 0.2 s, jumps of 0.4-0.6 m and 2°, a roll 25 s after another,
  a landing against a climb-out, ...) must each be found, and a clean morning must give none. Tried once by hand with altered inputs:
  the stand, bridge, state, night and closure rows also fire (23 movements on closed lanes when the NOTAM is withheld).
- **Not covered**: node against Chromium (package D, `jobs/traffic.mjs`); JavaScriptCore is untested. No planted fault exists for the
  block, neighbour-stand and speed rows. The winglets and the fuselage taper are approximate (about 0.2 m).

## 3. Results

All rows: `node tools/sim/day_report.mjs`. **Target** as in design §5.

| Check | Target | Measured (ten days) | |
|---|---|---|---|
| Every plan movement drawn | dropped 0, unplaced 0 | 0; diverted 0, but 12 in `closure` and 4 in `fog` | pass |
| Scheduled counts | max(2, 10 %) an hour, ±2 % a day | 0 of 48 outside; 783-803 a day | pass |
| Simulated counts | same, delays convolved | 5-12 of 48 outside, by up to 6.9 | **fail** §3.7 |
| Night | only delayed movements; no landing under F4551 | 0-2 a night, all delayed; 0 landings | pass |
| Stands | 0 double, exclusive, closed, misfit | 0; the plan keeps its 10 min buffer, as flown 76-107 gaps a day are shorter (smallest 136 s) | pass |
| Night-stoppers ≤ 0.85 × usable | T1 41, T2 73 | T1 44-48, T2 80-86 | known: plan.md D2 |
| Neighbouring stands, bridges | 0 together; undock lead kept | 0; 0 | pass |
| Contacts | 0 | 0 moving / moving, 0 moving / parked | pass |
| Pairs under 3 m; under 10 m | report | 0 moving / moving; 0-3 and 383-432 moving / parked | - |
| Two moving aircraft | ≥ 10 m | none closer | pass |
| Following gap above 2 m/s | ≥ 60 m | 0-3 of 6-14 pairs closer, smallest 42.5 m | **fail** §3.2 |
| Blocks, boxes, lanes; two-way lanes | 0 shared | 0 of about 108,000 windows a day | pass |
| Moving against parked | 4.5 / 7.5 m but 25 pairs | 5-22 closer elsewhere, smallest 2.75 m | **fail** §3.4 |
| Runway strip | 0 incursions | 0 in 7,975 movements and 1,790 crossings | pass |
| Crossing times | 10 s before, passed after | 3 cases | **fail** §3.1 |
| Roll against the parallel landing | −40 / +10 s | 0 | pass |
| Threshold spacing, wake; in trail | 5 km / 4-5 NM; 2.5 NM | 100 %; smallest 4,983 m (30 m tolerance), 4,631 m | pass |
| Take-off spacing | 60 s; 120 s behind a heavy | smallest 62 s; lighter behind heavy always ≥ 120 s; **heavy behind heavy 7-15 a day under 120 s (from 75 s)** | pass (§3.8) |
| Opposite take-offs, corridors | 0 | 0; at 7 switches the second enters the strip 107-191 s after the first has passed over it; corridor gap ≥ 120 s | pass |
| End-around | rule of schedule.md §3 | 0 of about 220 passes a day | pass |
| ROT | ≤ 50 s for 90 %, ≤ 70 s for all | 55-81 % within 50 s; longest 66 s, 77 s in `closure` and `fog` (B77W to the far end) | **fail** §3.6 |
| Crossing wait | p90 ≤ 5 min | p90 0-93 s, longest 339 s | pass |
| Runway ends follow R(t) | up to 20 min after a switch | 0 others; largest tail wind 4 m/s, in `switch` 6.9 m/s (15 movements on the old end above 10 kt while the scripted wind turns) | pass |
| F4551 / F4552 window | 0 on closed lanes or runway | 0 of 52 movements; crossings only at H4 / H7 | pass |
| Pavement, wheels | 0 off | 208-605 of 1.17-1.21 million samples a day | **fail** §3.5 |
| Pavement, option A pushes | whole outline on | 0 of 37-50 pushes a day (5 cm tolerance) | pass |
| Kinematics | speed, acceleration, radius, steps | 0 over; phase changes ≤ 0.01 m and 0.02° | pass |
| Yaw | ≤ 20°/s | largest 13.5°/s; 370-430 movements a day above 12°/s | pass |
| Determinism | same hashes, 50 states | second run in three jumps, then backwards: equal (12, 20 Nov, south, switch) | pass |
| `stateAt`; plan build | 2 ms; 200 ms | 0.2-0.5 ms; 56 ms | pass |
| Commit; memory | 300 ms; 40 MB | 5.1 s in a new process; 55 MB | known: schedule.md §5 |

### 3.1 Crossing at H4 behind a landing (C1)
10 Nov 10:56:07 m:0159 behind m:0158; `closure` 17:14:04 m:0487 behind m:0477; `fog` 09:56:44 m:0106 behind m:0081. The landing leaves
36R at A2 (route start 1,801 m); H4 lies at 1,804 m. For a station beyond the route start `passRel` in `sched.js` `itinArr` returns the
start of the taxi-in instead of the time the tail is there, so the crossing is released 2 s (with the 30 m margin about 3.5 s) early.

### 3.2 Following gap (C1, or lead decision)
The rule by blocks (free 5 s after the tail is 20 m past the end) allows 40-60 m at 5-8 m/s. Closest: 20 Nov 19:18:40, m:0589 behind
m:0582, 42.5 m. With the other runway rule on 13 Nov the arrival for stand 262 closes to 16.7 m behind the departure that has just left
it (08:29:02, m:0040 behind m:0045), both moving. The distance between outlines stays above 10 m.

### 3.3 Fog (C1)
A landing is decided 20 min ahead and never again. When a report below 550 m arrives, the landings already decided still begin their
finals: 8, up to 18 min after it. No November day has such a report.

### 3.4 Wing tips against parked aircraft (stand data, or B's lead-ins)
87 passes outside the 25 pairs of stands.md §3 on the nine public days: **224 beside 225** (34, from 2.75 m: the lead-in of 224 passes the
wing of 225, although the two stand 6-14 m apart), 268 / 267 (40, wide-bodies, from 5.3 m), 227 / 228 (6, from 4.26 m), 235 / 236 (4, 4.46 m, as
close as they stand), 280 / 281 (2, 4.45 m), and one push from 607 that ends 2.83 m from an A332 on 606 (20 Nov 20:16, m:0635).

### 3.5 Pavement (Phase 1 data)
Three places hold 94 % of the samples: near (280, −400) up to 7.8 m, (240, −800) up to 2.1 m, (240, −1000) up to 16.8 m: the junctions that
movement.md §7 names (nodes 662, 473, 603, 464, 544), where the OSM polygons stop short. `pave.mjs` = the page's `pavedVec` on 10,000
points (6,000 of them within 3 m of an edge): 0 differences.

### 3.6 Runway occupancy (B)
movement.md gives 95 % within 50 s for narrow-bodies over all stands. In the days the exits 36R:B2 / A1 and the ±60 m touchdown spread weigh
more: p50 45, p90 51-52, longest 58 s on 36R. The days with south flow pass (92-99 %). Wide-bodies: p50 58-61, p90 63-64 s.

### 3.7 Hourly counts (design target)
The band is narrower than the scatter of the plan's own random delays. Drawing the delays again 400 times without any runway or taxiway
leaves 10 hours outside in the median day (95 %: 15). The simulated days have 5-12, so the scheduler adds nothing visible
(row `hours95` passes). Suggested target: that 95 % value.

![Movements per hour](day_suite_hours.svg)

### 3.8 Heavy behind heavy (lead)
Design §4.6 says 120 s behind a heavy. The scheduler applies it to lighter aircraft only, as ICAO Doc 4444 does (from memory, unverified).

### 3.9 Waits and their causes

p50 / p90 / longest, seconds:

| | 10 Nov | 12 Nov | 13 Nov | 14 Nov | 20 Nov | south | switch | closure | fog |
|---|---|---|---|---|---|---|---|---|---|
| At the stand beyond the plan | 44 / 455 / 1458 | 54 / 557 / 1516 | 64 / 561 / 1267 | 46 / 480 / 1618 | 35 / 555 / 1160 | 45 / 419 / 907 | 56 / 496 / 1236 | 68 / 808 / 1844 | 76 / 575 / 2164 |
| Landing later than the plan | 39 / 211 / 402 | 38 / 235 / 639 | 38 / 195 / 410 | 40 / 215 / 522 | 35 / 186 / 490 | 29 / 174 / 534 | 40 / 257 / 603 | 35 / 161 / 465 | 55 / 300 / 3611 |
| All stops, taxi-out | 0 / 139 / 339 | 0 / 160 / 356 | 0 / 151 / 442 | 0 / 167 / 346 | 0 / 150 / 312 | 0 / 151 / 341 | 0 / 157 / 356 | 0 / 188 / 1008 | 0 / 144 / 316 |
| All stops, taxi-in | 0 / 14 / 289 | 0 / 28 / 241 | 0 / 7 / 209 | 0 / 22 / 237 | 0 / 8 / 220 | 0 / 26 / 281 | 0 / 27 / 487 | 0 / 11 / 157 | 0 / 16 / 254 |

![Delay of departures by cause](day_suite_waits.svg)

The causes come from applying the separation rules again at every 5 s of a wait. 78-87 % of the delay of departures is the queue for
18R/36L (other take-offs), 7-10 % the ground, 4-8 % landings on the parallel. 18-33 departures a day (65 in `closure`) leave the stand more than
10 min late; on the November days the runway queue is the first cause of every one (one runway for up to 35 take-offs an hour). The longest: 14 Nov 16:22 m:0447 stand 269, 1,618 s (take-offs 75 %,
parallel landings 12 %, ground 11 %). Two to look at in C1: `closure` 05:45 m:0058 stands 1,008 s on the taxiways, far over the scheduler's own
6 min cap; 13 Nov 16:16 m:0442 442 s.

### 3.10 Pushes
3-13 pushes a day turn more than 150° in all: from 262 (156-171°, back and forth, net about 60°), from 101 (164-171°, net 1°) and one from 607
(180°). Smallest main-gear radius 12.9 m, longest push 213 m, 68-76 a day over 150 m. No speed or radius limit is broken.

## 4. Requests to other packages

- **C1**: §3.1; §3.3 (decide open finals again when a report below the minimum arrives); the 6 min taxi cap in §3.9; §3.2 if the lead keeps 60 m.
- **B**: `bodies.js` measures the wing's leading edge from the aircraft's axis, `types.js` gives `rootLE` at the fuselage side. Tests with it
  see the A330 wing tip 4.6 m, the A350 3.4 m, the B787-9 2.0 m and the A320 1.6 m behind the drawn one.
- **Stand data / B**: §3.4. **Pavement data**: §3.5. **Lead**: §3.2, §3.7, §3.8.
