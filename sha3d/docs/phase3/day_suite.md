# Phase 3 P3-C2: the day suite

Package P3-C2 of `docs/phase3/design.md` (§5, §7.2). It runs whole days, looks at what `stateAt`, `events`, `runway` and the
trajectories really show, and applies the rules of §5 with its own geometry. All traffic is inferred (`src: 'inf'`); nothing here names a flight.

`tools/sim/`: `test_day.mjs` (checks, planted faults, driver), `fixture_sim.mjs` (days, test weather, hand-made movements), `pave.mjs` (the drawn pavement as a
point test, its known gaps), `day_report.mjs` (tables, findings, plots).

```bash
node tools/sim/test_day.mjs                      # all days, two workers
node tools/sim/test_day.mjs 2026-11-20           # planted faults and one day;  quick <day>: without second run and 0.1 s part;  planted;  cost
node tools/sim/test_day.mjs [...] --root=/path/to/other/checkout    # judges that checkout's js, data and models (or SIM_ROOT=...)
node tools/sim/test_day.mjs 2026-11-13:intowind  # a snapshot day with the other runway rule (7 switches)
node tools/sim/day_report.mjs [findings | plots] # every row by day, changed targets, night list; every example of a failed row; the plots
SOFTGL=1 node livetest.mjs tools/sim/pave.mjs    # pave.mjs against SHA.qa.pavedVec in the page (8 s, no render)
```

## 0. Current state

Run of 22 December 2026, working copy after 2eb9e15 (`movement.md` round 7: landing roll, climb-out, business jets): **532 pass, 34 fail, 20 known fail, 46 info** on
nine days (57-60 rows a day), 95 planted-fault and control rows and three cost rows. The tenth day, 12 Nov with the local overlay, was skipped: its tables are not in
this checkout. The same nine days before the round: 492 / 34 / 20 / 46. The same rows fail on the same days; the 40 more that pass are four new rows on nine days and
their planted faults: `rollUp` (the speed after touchdown never rises before taxi speed), `climb` (different heights, no level flight), `approach` (nose up) and `pitchRate`.
Run against the code before the round, the first three fail (20 Nov: 357 of 399 landings speed up again, by up to 6.4 m/s; every departure level at 917 m; 10 approaches with the nose down).

Time: 358 s with two workers beside other jobs (448 s of CPU); target 4 min, reached on a quieter machine (260 s).

The failures are four rows; a fifth, `taxisep`, only shows on the skipped day:

| Row | Days | What | For |
|---|---|---|---|
| `taxisep` | the local 12 Nov, one case | an aircraft has just stopped on 235 when the one on 236 begins its push: 5.16 m, the distance of the two stands as they are built (run of 21 December). 0 on the nine public days | stand data |
| `wing` | all | 5-17 passes a day closer than 4.5 / 7.5 m to a parked aircraft outside the 25 stand pairs built closer (§3.3) | stand data |
| `pavement` | all | 23-41 wheel samples a day off the pavement at six places outside the known gaps, at most 2.04 m (§3.4) | pavement data, movement |
| `rot`, `rotNarrow` | all; 7 | 60-81 % of all landings, 78-90 % of the narrow-bodies clear 18L/36R within 50 s when most land on 36R (93-99 % with much south flow); longest 65 s, 76 s in `closure` and `fog` | movement |

The scheduler asks for 11.2 m between the outlines of two moving aircraft where the rule is 10 m, because the drawn models stand out of the outlines of `types.js` by up to
1.2 m (sharklets, wing position).

Known and accepted: commit time and memory (schedule.md §5), night-stoppers per side (plan.md D2), the three gaps in the pavement data (§3.4).
Every other judged row passes on every day.

**Three targets are not those of the design** (lead decisions 2026-12-21); test and report say "changed from the design" with each:

| Row | Design §5 / §4.6 | Used |
|---|---|---|
| `standGap` | 10 min between two aircraft at a stand, holds included | 10 min in the plan; as flown never both, and at least 2 min; gaps under 10 min are counted |
| `hours95` | flown movements per hour within max(2, 10 %) of the profile with its delays | 95 % of 400 draws of the plan's own delays (the median draw has 13 of 48 hours outside), for the hours outside and the largest difference; information on the fog day |
| `wakeHeavy` | 120 s behind any heavy | information (7-15 a day under 120 s, from 75 s, never closer than 8.1 km once both fly); lighter aircraft keep 120 s. CCAR-93TM-R5 art. 248 has no time minimum for the pair, art. 254 asks for 7.4 km by radar (read by the scheduler package, `schedule.md` §9; not here) |

## 1. Days

| Name | Day |
|---|---|
| `2026-11-10`, `-12`, `-13`, `-14`, `-20` | public plans, weather observed (`data/sha_snapshot.js` `days[]`) |
| `south` | plan of 15 Jul 2026, south flow all day, **test weather** |
| `switch` | plan of 18 Nov 2026, switches at 09:48 and 20:48, **test weather** |
| `closure` | plan of 17 Nov 2026 with departures and late arrivals moved into the F4551 / F4552 window, **test weather** |
| `fog` | plan of 16 Nov 2026, RVR 300-450 m in 07:00-08:59 and 13:00-13:29, **test weather** |
| `oe:2026-11-12` | 12 Nov with the local overlay: counts only, nothing per flight is printed or stored; skipped without the local tables |

Test weather is scripted (`RMK TEST`): the archive the design names is not reachable from this sandbox.

## 2. How it measures

- **Aircraft** are the outlines of the drawn models: cuts through the `.sfom` meshes plus the sharklets and split tips the page adds. Row `outline`: span
  within 0.1 m of what the page draws (every vertex; measured 0.00 m), and that within 0.1 m of `types.js` or the 0.5 % that the page's own fit
  leaves (A332 / A333 +0.20 m, A359 −0.22 m, A321 −0.13 m). Not in the outline: parts up to 1 m behind the trailing edge in the middle of the wing.
- **Contacts**: a 1 s grid with a margin that cannot miss a pair, then 0.1 s, then 10 ms; plan view only.
- **What is drawn**: `stateAt` every 1.9 s of the whole day: who, as which type, at the pose of the trajectory or the stand. A fault of 2 s is seen.
- **Motion** (0.1 s; pushes and standing aircraft 0.5 s): second difference of the reference point and main gear (`leap`, limit 0.2 m; a jump of J m
  shows as J) and of the drawn nose gear (`noseLeap`); change of the yaw rate; steering rate of the nose wheel.
- **`bodySwing`**: between two turning points of the heading the path has to turn the same way by as much (limit: 2° less), in the same order, within 3 wheelbases
  + 10 m; one turn of the path explains one turn of the body. Only a turn that begins or ends with the push needs half of it, because there the
  body stands off the path by the steering angle. Where the path itself wiggles, a swing shows less by that amount.
- **Limits of the motion rows are inferred**: steering 30°/s (no published rate found; full lock in 2.5 s), yaw rate step 2°/s per 0.1 s (what 30°/s gives
  an A320 at 7 m/s), swing 2° (about 1 m at the tail of an A321). An aircraft steered at 6°/s through two turns gives 0.24°/s, 6°/s and 0°.
- **Night** (01:00-05:59): each movement must have been scheduled earlier; the plan's delay must be one of the inputs' bands; more than 5 min on top needs a cause.
- **Lost landings**: `drawn` = diverted by the simulator: 0, but in `closure` and `fog`, where the suite must see the closed runway or the low visibility
  itself. `leftOut` = by the plan: found by building the same day without the runway closures; each must be a landing delayed into the closure of 18L/36R
  (design §2.5), and the plan's counts and the day total must agree.
- **Neighbours**: the 136 pairs within 80 m that either stand names in the stand data. **Bridges**: every on-block at a bridge stand must be docked 20 s later.
- **Pavement**: three places where the OSM polygons stop short even of the taxi centreline are counted apart (`paveGaps`); anywhere else the target is 0.
- Every result file holds the hashes of all modules, data files and models it depends on; a change during a run is reported.
- **Not covered**: node against Chromium (`jobs/traffic.mjs`); JavaScriptCore is untested.

### Planted faults

Every judged row has a fault that it must find (80 faults), and 14 controls without a fault must pass; `planted:every` checks that no row is left out. Only the
four timing rows have none (`stateCost`, `costPlan`, `costCommit`, `heap`). For the gaps the reviews found:

| | Gap | Now fires |
|---|---|---|
| V1 | a night movement before its schedule, or without a cause | departure of 06:09 rolling at 05:57; one of 00:30 flying at 02:00; one scheduled at 02:00 |
| V2 | jumps sideways or backwards | 0.3 m sideways, 0.3 and 3 m backwards at 10 m/s; 0.3 m while standing and on a push |
| V3 | lost landings | a landing diverted on a clear day; on the fog day in clear weather; 5 landings missing in the plan; 60 "diverted" by the plan's count |
| V4 | outlines too narrow | without the added tips (1.0 m); every type 0.15 m too narrow (16 of 16) |
| V5 | pavement row with counts only | a wheel 4.5 m off in mid-taxiway: instant, movement and place printed |
| V6 | softer targets, not shown | gap of 90 s at a stand; stand entered 30 s too early; three hours of traffic an hour late |
| V7 | jerky turns, swings | line and arc without transition (8.8°/s step, 228°/s steering); nose gear off its path at 3 m/s; body 4° the wrong way before a turn; 8° either way between two opposite turns, on a hand-made path and on 8 real ones |
| V8 | wrong for seconds only | for 2 s: a taxiing aircraft hidden, a parked one hidden at 04:18, one drawn 200 m off, one drawn as another type |
| V9 | capacity row allowed one aircraft too many | 50 aircraft on the 49 stands of T1 |
| - | 5 of 136 neighbour pairs unchecked; a bridge that never docks | two pushes 20 s apart at each of the 136 pairs; one dock event missing, and all |

## 3. What fails

Every case with instant, movement and place: `day_report.mjs findings`. Ids are those of the public plans.

### 3.1 Fixed in the second round
A departure entered 18L/36R at H4 1.6-2 s before the tail of a landing that leaves at A2 had passed; 8 finals began after a fog report; three departures planned after
06:00 rolled before it; pairs followed each other at 42.5 m (16.7 m on `2026-11-13:intowind`); one aircraft stood 1,008 s on the taxiways; the body turned in steps
(up to 23°/s within 0.1 s, nose wheel 922°/s) and swung 12-16° after pushes from 313 and 606. Causes and fixes: `schedule.md` §8, `movement.md` round 6. Now: 0 cases; largest
change of the yaw rate 1.4°/s per 0.1 s, nose wheel 25°/s, swing 1.2°, no departure stops longer than 360 s on its way.

### 3.2 Landings that do not come
Diverted by the simulator: 2 landings in fog and the 2 departures of their aircraft; in `closure` 12 landings planned
for 01:00-01:19. The plan leaves out 1 landing on 12, 13 and 14 Nov and `fog`, 2 on 20 Nov and `closure`, 3 on `switch`: scheduled 23:20-00:53, delayed
to 01:00-02:07. The suite sees a cause for all 27.

### 3.3 Stands: wing tips and neighbours
102 passes on the nine public days: 268 / 267 (38, wide-bodies, from 5.3 m), **224 beside 225** (34, from 2.69 m: the lead-in of 224 passes the wing of 225),
227 / 228 (20, from 4.25 m), 235 / 236 (6, from 4.42 m, mostly as close as they stand), 280 beside 281 (4, 4.45 m). All five are pairs of neighbours whose
positions and headings come from OpenStreetMap; no other route or push can widen them (`movement.md` §7).

**Nine corner pairs are missing in the neighbour lists** of the stand data, with 26-54 m between their stop nodes: 111/112, 112/113, 218/219, 231/232,
235/236, 236/237, 261/262, 265/266, 285/286. So the scheduler lets two aircraft move there at once, 1-8 times a day (38 on the nine public days). Row
`adjacent` counts these and does not judge them (lead decision: the AIP rule is about adjacent stands, and these meet only at a corner).

### 3.4 Pavement
| At a known gap (centreline off the polygons too) | samples a day | farthest | Elsewhere | passes in nine days | farthest |
|---|---|---|---|---|---|
| (277, −391), nodes 662 / 473 | 0-526 | 7.8 m | (−290, −2263) | 70 | 0.20 m |
| (245, −794), nodes 603 / 464 | 83-180 | 2.2 m | (−554, 2052) | 98 | 0.33 m |
| (241, −981), node 544 | 17-32 | 16.5 m | (−408, 2251) | 52 | 0.22 m |
| | | | (−578, 1625), stands 605-608 | 27 | 2.04 m |
| | | | (−278, −2009); (174, −1492) | 2; 6 | 0.00; 0.04 m |

`pave.mjs` = the page's `pavedVec` on 10,000 points (6,000 of them within 3 m of an edge): 0 differences (run of 2026-12-21, test unchanged).

### 3.5 Main gear on pushes
Information without a target (`mainSlip`): 84-125 movements a day have a main gear that moves more than 5°, up to 20°, sideways against the body axis, nearly all
near the stand (235, 232, 264), where `movement.md` §1.2 blends it from the painted lead-in onto its track.

### 3.6 Night movements and waits
On the public days one: `south` m:0782, landing scheduled 00:12:41, planned and flown 01:38:39 (the plan's own delay, 86 min). In `closure` 46
movements fly at night because the test plan puts them there; none lands while F4551 is in force.

Waits (table by day: `day_report.mjs`): at the stand beyond the plan p50 33-77 s, p90 428-824 s, longest 1,730 s (`closure`); landings later than planned p50
30-57 s, p90 163-388 s, longest 605 s (2,850 s in fog); stops on the way out p90 130-177 s, longest 360 s (the scheduler's cap); on the way in p90 8-26 s,
longest 486 s (`switch`, m:0398 at the hold of 18R/36L). Most of the delay of departures is the queue for 18R/36L (the separation rules applied again at every 5 s of a wait).

(The two plots are of the run before this round; they were not made again.)

![Movements per hour](day_suite_hours.svg)
![Delay of departures by cause](day_suite_waits.svg)

## 4. Requests to other packages

- **Stand data**: §3.3, positions and headings of the five pairs from a better source than OSM; the nine missing neighbour pairs.
- **Pavement data**: the three gaps of §3.4; when they are filled, `pave.mjs` says so and the entries in `KNOWN_GAPS` must go. Then the outer wheels at (−579, 1624).
- **Types table** (`js/aircraft/types.js`): wing roots that differ from the models by up to 2.9 m (`movement.md` §7).
