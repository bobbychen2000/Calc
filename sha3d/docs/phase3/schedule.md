# Phase 3 P3-C1: the scheduler

Package P3-C1 of `docs/phase3/design.md` (§1.4, §1.5, §2.5, §4.3, §4.5, §4.6, §7.1). It turns the day plan (package A) into
movements with exact times and stops, using the routes and trajectories of package B and the gate-time table of package E.
Built 2026-12-21, changed 2026-12-22 (§8). Everything it decides is **inferred** (`src: 'inf'`): order, times, stops, exits, runway
direction. No flight identity is read or stored.

| File (sha3d/) | What |
|---|---|
| `js/sim/runway.js` | runway in use R(t): report latency, start anchor, rule, closures, low visibility |
| `js/sim/notam.js` | NOTAM effect records as closed runways, router variants, closed stands |
| `js/sim/resv.js` | reservation tables: ground resources (`Resv`), runway / corridor rules (`RunwayOps`), aircraft outlines (`OUTLINE`) |
| `js/sim/sched.js` | commit order, search for a way through the gaps, stands, direction switch (`SCHED` = all parameters) |
| `js/sim/sim.js` | the `Sim` interface of design §7.1 and `buildSim(...)`, which builds plan, routers and sim from the data files |
| `tools/sim/test_sched.mjs` | the tests |

```bash
node tools/sim/test_sched.mjs                   # everything, two processes at a time, about 4 min (15 on a loaded machine)
node tools/sim/test_sched.mjs scripted          # one part: scripted | day:<date>[:intowind] | switch:<1-4> | same:<date> | gates:<date> | cost
node tools/sim/test_sched.mjs wide:1            # 18 more days without the distances, in three parts (not in 'everything')
```

---

## 0. Current state

Public plans, 22 December 2026, working copy after 2eb9e15 (movement package round 7: landing roll, business jets), node 22 on the shared sandbox.
`test_sched.mjs`: **216 pass, 0 fail, 3 known fail** (the cost and memory targets, §5). Day suite (`day_suite.md`): no row of this package fails. Days: 10, 12, 13, 14 and 20 Nov with their own weather, and four days with a direction switch.

| Acceptance | Measured | Status |
|---|---|---|
| Scripted cases of design §7.2: queue at a hold, crossing batch, handover with a held departure, direction switch at a peak, F4551 window, end-box hold | all pass; also fog, fog that comes back, reports about the past, parked aircraft in the way, interface shapes, runway timeline against `runwayMode` | pass |
| 0 reservation violations | 0 on all days (109,000 to 114,000 reservations each; also 0 head-on on two-way links) | pass |
| Two moving aircraft at least 10 m apart (design §5), outlines refined to 0.1 s | 0 pairs closer on the five days; smallest 11.5 / 12.0 / 11.9 / 11.6 / 11.9 m (12 / 13 / 14 / 20 / 10 Nov) | pass |
| Taxiing in trail ≥ 60 m, nose to tail, both above 2 m/s (design §5) | 0 pairs closer on the nine days of the day suite; smallest on the five days 62.4 m | pass |
| No departure stands on the taxiways for more than 6 min in all | 0 on the ten days of this test and the day suite, longest 360 s (before round 7 also 0 on 18 more) | pass |
| Departures scheduled from 06:00 on do not roll before 06:00 | 0; 12 and 14 Nov and the south day: one each at 06:00:00, no stop on the way | pass |
| No final begins in fog, also when the report comes after the decision; two waits for the next report at most, then diverted | 0; nobody waits a third time (day suite `fog`; three scripted cases) | pass |
| A report that changes the past (late, or corrected) gives the day of the new list | same commit hash; start, end or length of a fog and a direction change commit the day again, other values do not | pass |
| No contact with a parked aircraft; 4.5 m (code C) / 7.5 m (wide-bodies) away from the own stand | 0 contacts, 0 closer on the five days; at the own stand 2.4 m or more (stand layout, 224 beside 225). Other days pass 109, 288 or 330-332 closer, 0-6 times a day (§1 no. 6, `parkedTight`) | pass |
| 0 planform overlaps with `bodies.js`, any two aircraft at 5 s | 0 / 0 in 17,280 samples a day | pass |
| 0 double-occupied stands | 0; exclusive pairs 0; neighbouring stands moving together 0 | pass |
| Dropped 0 | 0 on every day; diverted 0; every plan movement is drawn | pass |
| Sliced = unsliced, two runs identical | same commit hash and same 50 state hashes: 0.3 ms slices, a second router, any scrub order, reports fed one by one | pass |
| `stateAt` a pure function of t | the same while later commits are open or half made (441 instants, also inside a switch or a fog event), and every minute from 6 min before to 20 min after 11 switches | pass |
| No jump at a phase change (1 ms before and after) | 5,500 changes a day: at most 27 mm, 0.02 deg heading, 0.01 deg pitch | pass |
| No sin / cos / atan2 / hypot / exp / pow / random inside a commit | 0 calls in a whole day (counted) | pass |
| `Sim` interface as §7.1 | every name present, tested on a scripted turnaround | pass |
| Crossing wait p90 ≤ 5 min (design §5) | 0 to 82 s on the five days | pass |
| Commit ≤ 300 ms per day (design §5) | scheduling part 1.6 s, whole day 5.7 s beside other jobs | **fail**, §5 |
| Memory ≤ 40 MB (design §5; package C2 measures) | 41-44 MB for a committed day | **fail**, §5 |

The runway rules of §3 and the distances are read again from the display trajectories with code of their own: 0 violations. A wider
run without the distance test, made before round 7 of the movement package and not repeated (`wide`: every third day from 3 Nov to 24 Dec, moved weather, both runway rules, 14,416 movements): 0 dropped,
1 diverted, 0 violations, every movement placed with 10 m and 60 m in trail; one route touches parked aircraft (§5), as before.

## 1. How a movement is placed

1. **Order.** Departures are decided 5 min before their planned off-block, arrivals 20 min before their planned touchdown,
   in (time, id) order. A stand's departure is always decided before the next arrival there, an airframe's arrival before its
   departure; the earlier one is pulled forward (D1).
2. **Route.** Runway end from R(t) at the decision; exit and touchdown spread seeded; code C departures use H2 / H6 with
   p = 0.3. In the F4552 window a second router with the closed links is used.
3. **Stations.** A route has stations where the aircraft may stop: the holding positions (nose tip behind the line), and block
   ends outside every no-stop zone and at least 60 m before a junction. Between stations it runs on package B's speed profile.
4. **Search.** Every earlier movement is fixed. The search looks for the cheapest combination of start time and stops that
   leaves every reserved interval untouched, also while the aircraft stands. Waiting is cheapest at the runway hold, dearer at the
   crossing hold and in the queue behind it (so aircraft cross in the first gap and move up), dearest elsewhere. A departure that
   would wait more than 6 min on the taxiways waits at its stand: until 4 min are left when that costs its take-off less than 3 min, else
   just long enough for 6 min, else as long as the way needs, also when the take-off is then later (1-2 departures on every second day; 13 Nov m:0442 by 11.5 min).
5. **Outlines and trail.** Blocks do not know wing tips and tails. So the found solution is compared with every decided movement: the outlines
   of the drawn types on the displayed poses (package B's gear followers), the push and the start-up included. Two aircraft closer
   than 10 m, or one less than 60 m behind another in line with it while both move, give forbidden boxes (stretch of the route x time) and
   the search runs again (13-47 clashes a day, 0-3 of them for the 60 m). If no way keeps this, 50 m in trail, none, then 5 m and 2 m
   between outlines are tried (`OUTLINE.levels`; never needed so far).
6. **Parked aircraft** are such boxes from the start, from on-block to off-block. When a parked aircraft whose departure is not yet decided
   stands in the way, the route is made again without those links (0-22 a day; the push must stay the same); else its departure is
   decided first, if it is planned within the hour (0-2 a day); else the route is used as long as it clears the aircraft by 1 m. When its departure is
   decided, a movement waits for it for up to 2 min; if it would lose more, it passes as well, when that is at least 40 s earlier. Both ways together 0-6 a
   day, none on the days of the suite: mostly wide-bodies from and to 101 and 102 past 109, with 3.5 m or more on the five days measured. An arrival that stands at its stand is a parked aircraft
   too: a push from the next stand that was decided before it has to keep 1 m from it, not the 10 m between moving aircraft.
7. **Second way.** A movement that the ground (not the runway) holds for more than 2 min tries the parallel taxiway: the route
   without C, or without D, whichever it follows longer. About 90-110 tries a day, 30-48 taken.
8. **Write.** Blocks, boxes, lanes, runway use and stand are reserved; the record keeps only times and stops. Trajectories for
   display are rebuilt from it (64 kept).

`stateAt(t)` evaluates the records at t. It never shows anything that only a later decision knows. A later decision that is half made (time
slices) stays open; while a switch or a fog event decides movements again, the records it has taken back are still read for instants before it.

## 2. Runway in use, NOTAMs

- **R(t)** (§1.4 of the design): a report counts from its receipt time + 12 min, else observation + 20 min; reports from 2 h
  before 04:00 on; the rule (`tailwind`, or `intowind`) steps through them from the "into the wind" direction of the first
  report that has a usable wind. Trigonometry runs only when this timeline is built, not in a commit.
- **Direction switch.** At the switch, departures not yet pushed whose take-off is more than 8 min away and arrivals that land
  more than 8 min later are decided again for the new ends. The rest keep the old end; the flow corridor keeps the two
  directions apart. 12 Nov 16:20: the last old-direction movement at 16:28, the first landing the other way at 16:37.
  When a departure cannot leave from the new end before an arrival needs its stand, the arrival lands as planned and waits on the
  taxiways (or takes another stand if its final has not begun). If that fails too, the departure keeps its old plan unchanged, and the
  others are decided around it. So no aircraft takes off from the old end after the first take-off from the new one (2 kept the old
  end on 15 Nov with moved weather, none in the other runs of `test_sched.mjs`).
- **NOTAMs.** F4551 (18L/36R closed 01:00-06:00 local): no landing; a landing that would need more than 30 min to the next
  open runway is diverted (0 on the test days). F4552: closed links. F4313: stand 267 closed. F4301 is in the exit table. No
  effect: F4275, F4276. A movement that started before a closure finishes on its route [inf].
- **Low visibility.** Below 550 m (RVR of the landing end, else visibility) an arrival waits for the next report, twice at most in the whole day
  (also when the fog lifts in between and comes back), then is diverted with its departure [inf; AIP (mirror) AD 2.14: CAT I only]. The report is an event like a switch (`runwayTimeline().lows`): landings already
  decided whose drawn final (12 km) has not begun are taken back, with the decided departures of these aircraft, and wait in the same way.
  Test day `fog`: 8 landings taken back, 0 finals begin in the fog (8 before), diverted 4 as before.
- **Reports about the past.** `setReports` compares every change of direction and every begin and end of low visibility up to the last decision
  (`runwayTimeline().past`). When one differs (a report came late or was corrected), the day is committed again and becomes the day of the new list.
- **06:00.** A departure scheduled at or after 06:00 local does not begin its roll before 06:00 (lead decision, inferred; the plan's delays may
  put its off-block before its scheduled time, by 20 min on 12 Nov, `plan.md`). It leaves its stand so that it reaches the runway then, and stops for 1 min at
  most on the way. Departures scheduled before 06:00 are not touched.

## 3. Rules and parameters

All `src: 'inf'`; the basis column says where a value comes from. Code: `RWY` in `resv.js`, `SCHED` in `sched.js`.

| Rule | Value | Basis |
|---|---|---|
| Block, junction box, lane | exclusive; from the nose entering to 5 s after the tail is 20 m past the end | design §4.5; 20 m: ≥ 14 m between two stopped aircraft |
| Two-way link of several blocks | exclusive as a whole against the other direction | design §4.5 |
| Push | all `push.resources` until the taxi starts | movement.md §8 |
| Outlines of two moving aircraft | ≥ 10 m; else 5 m, else 2 m | design §5 |
| Taxiing in trail (nose to tail, both above 2 m/s) | ≥ 60 m | design §5. The rule is 50 m: CCAR-93TM-R5 art. 299 (3), read (§9) |
| Taxi waits of a departure | ≤ 6 min in all | this package |
| Roll start of a departure scheduled from 06:00 on | ≥ 06:00 local | lead decision |
| Outline to a parked aircraft | ≥ 4.5 m (code C), ≥ 7.5 m (wide-bodies); on the push, at start-up, on the last 80 m to the stand, and when waiting for it costs more than 2 min ≥ 1 m | design §5: MH 5001-2021 table 4.9.5; stands.md §3 (25 stand pairs are closer by layout) |
| Arrival spacing | ≥ 5 km, wake minimum, 2.5 NM in trail on the drawn final; the previous arrival's own tail-clear time + 10 s before the threshold | AIP (mirror) AD 2.22 4.1; wake: CCAR-93TM-R5 art. 254, read (§9). **The 5 km hold only when the leader vacates within 50 s on a dry runway; the simulator does not check these two conditions** (count below §4) |
| Departure spacing | 60 s; 120 s for a lighter aircraft behind a Heavy, none between two Heavies; the next aircraft enters the strip after the leader's liftoff | design §4.6; wake: CCAR-93TM-R5 art. 248, read (§9) |
| Take-offs from opposite ends | the second enters the strip ≥ 120 s after the first one's liftoff, or when it has left the drawn climb-out | this package |
| Departure and parallel landing | no roll start from 40 s before to 10 s after a touchdown | design §4.6 |
| Crossing 18L/36R | complete 10 s before the next threshold time; behind a landing once its tail is 30 m past the crossing, also while it is already turning off (≥ 12 s after its threshold), or 20 s after the threshold beyond its exit | design §4.6 |
| Crossing 18R/36L | not while a departure is on the strip; behind a take-off ≥ 40 s after roll start; a strip is entered by the nose tip | design §4.6, blast (this package) |
| End-around behind / beyond 18R/36L | the 150 m under the extended centreline are free from 5 s before to 30 s after a roll start, and for 30 s after a liftoff over them | design §4.5, changed (D3) |
| Flow corridors north / south | opposite directions ≥ 120 s apart, 12 km final to 15 km climb-out | design §4.5 |
| Stand | next entry ≥ 60 s after the previous push has ended; free > 5 min late: another stand by the plan's order | design §4.5; AIP (mirror) AD 2.20 3.2.2.1 for neighbours (within 80 m) |
| Minimum turn | 35 / 60 min on the ground (narrow / wide) | plan inputs |
| Bridges | dock 20 s after on-block, undock max(150 s, undock time + 15 s) before off-block | design §1.5, gate-time table |
| Service | turn / cold windows on the expected off-block | design §4.3 |

Lead decisions used: ROT target 50 s for narrow-bodies on 18L/36R, wide-bodies as computed; each landing spaced with its own
ROT; no go-arounds; `stretchForCrossers` off (not implemented).

## 4. Results

Seconds, p50 / p90 / max. "Stand" = off-block later than planned.

State: 22 December 2026, working copy after 2eb9e15.

| | 12 Nov | 13 Nov | 20 Nov |
|---|---|---|---|
| Movements (landings + take-offs) | 400 + 401 | 400 + 401 | 399 + 401 |
| Direction switches (daytime) | 1 | 2 | 0 |
| Wait at the runway hold | 0 / 143 / 359 | 0 / 133 / 336 | 0 / 140 / 328 |
| Wait at the crossing hold, departures over 18L/36R | 0 / 0 / 309 | 0 / 0 / 213 | 0 / 82 / 258 |
| Wait at the crossing hold, arrivals over 18R/36L | 0 / 54 / 145 | 0 / 71 / 238 | 0 / 48 / 99 |
| Wait at the end-around hold | 0 / 27 / 227 | 0 / 8 / 209 | 0 / 8 / 110 |
| Whole taxi-out / taxi-in wait | 0 / 177 / 359, 0 / 26 / 227 | 0 / 139 / 342, 0 / 8 / 238 | 0 / 145 / 347, 0 / 8 / 220 |
| Stand | 49 / 565 / 1,221 | 56 / 572 / 1,269 | 32 / 528 / 1,289 |
| Landing against the plan | +39 / 217 / 475 | +37 / 197 / 433 | +35 / 187 / 489 |
| Take-off against the plan | −109 / 341 / 1,084 | −108 / 317 / 1,105 | −163 / 307 / 962 |
| Largest hourly difference to the plan | 3 | 5 | 4 |

**The 5 km rule and its conditions.** Consecutive landings on one runway end that follow each other closer than 6 km (measured at touchdown with the follower's approach speed), and how
often a condition of the rule is missing. Precipitation: the newest report before the leader's landing names rain or drizzle; whether the runway was wet is not known.

| | 10 Nov | 12 Nov | 13 Nov | 14 Nov | 20 Nov |
|---|---|---|---|---|---|
| Pairs of landings | 400 | 398 | 397 | 398 | 398 |
| closer than 6 km | 154 | 145 | 157 | 155 | 166 |
| of them: the leader needs more than 50 s | 20 | 11 | 13 | 16 | 22 |
| of them: precipitation reported | 0 | 40 | 63 | 84 | 0 |
| of them: one or both | 20 | 43 | 69 | 92 | 22 |

- **Where aircraft stand.** At the runway hold, the crossing holds, the end-around hold and the push end (start-up). A departure also
  stops at a place further back: `queue` within 800 m of the hold, `block` before that. Stops of more than 1 min there: 0-4 departures and
  1-6 arrivals a day (longest 343 s; counted before round 7). They stand at the last place before a stretch that aircraft decided earlier use in that time.
- **Crossing holds.** 3-7 departures a day wait more than 2 min, some of them although the way beyond is free: they wait for their take-off slot
  on the far side of 18L/36R.
- **End-around holds** of more than 1 min (longest 276 s, 10 Nov): the arrival's own stand is still occupied, or a take-off is due.
- ROT touchdown to tail clear: narrow-bodies p50 45-46, p90 50, max 55 s; within 50 s 86 / 92 / 90 / 90 / 89 % (10 / 12 / 13 / 14 / 20 Nov;
  10 and 20 Nov are nearly all 36R); wide-bodies p50 55-56, max 62 s, within 50 s 0-7 %. The 90 % target of movement.md is on its nominal cases, without the ±60 m spread.
- Up to 13-14 aircraft move on the ground at once.
- The busy hour 21:00-22:00 of 20 Nov was plotted and looked at (scratch): every stop has one of the reasons above.
- Gate engine: the events of 06:00-13:00 on 20 Nov play on the real engine (node) without a conflict; 0 of 171 pushes start with
  a bridge still extended; `resetTo(stateAt(t).stands)` gives the same stands.

## 5. Not met, and limits

- **Cost.** Day of 20 Nov, node, first run in a new process, on the shared machine (`cost`, 22 December 2026, working copy after 2eb9e15; other jobs ran beside it; the
  day suite measured 3.8 s for the whole day in a quieter minute):

  | | Total | Route building | Trajectories | Scheduling | Rest |
  |---|---|---|---|---|---|
  | 04:00 to a 21:00 start | 5.2 s | 2.2 s | 1.2 s | 1.5 s | 0.2 s |
  | whole day | 5.7 s | 2.5 s | 1.3 s | 1.6 s (stations and resources 0.4, search 0.5, outlines 0.75) | 0.25 s |

  The 300 ms target is missed also for the scheduling part alone. Route building is package B's code (assembly, exit choice). The five recorded days are
  not decided in the page at all: it reads them from their day files (`faststart.md`). Older measurements, before the second round of the movement package:
  not dearer than before the changes of §8: the sum of all steps, each the fastest of four runs taken in turn, is 3.90 s
  (4.53 before) on 20 Nov and 3.60 s (4.34) on 12 Nov; an earlier pair of runs gave 4.20 (4.21) and 3.95 (4.33). The changes after the review cost nothing on the suite's days: the same searches
  and trajectories on nine of ten. What would help: the commit in a Worker (package D), cheaper routes (package B, next point). A phone was not measured.
- **Steps.** `commitUntil(t, budgetMs)` can pause after every step, about 11,000 a day (3,500 before). With slices of 6 ms p99 is 19 ms and 8 of 545 slices are longer
  than 16 ms. Longest step, the fastest of four runs, measured twice: 53-60 ms on 20 Nov (53-77 before) and 38-45 ms on 12 Nov (43-63); so this package alone has
  hardly shortened it. In one run on the shared machine up to 180 ms (240). All steps over 20 ms are single calls of `router.js`: the search of a second way (`depSeq`, 40-60 ms) and a router
  for other closed links (`makeRouter`, 20-30 ms). Package B changed both on the same day; with its working copy the longest step of 20 Nov is 4-13 ms (fastest of
  three runs, measured twice) and the sum of all steps 2.0-3.0 s. After the merge, one run at load 11: 735 slices of 6 ms to a start at 21:00, p99 19 ms, 22 over 16 ms, 2
  over 25 ms, the longest 156 ms (a single run on a busy machine).
- **Steps now.** 492 slices of 6 ms to a 21:00 start, p99 11 ms, one longer than 16 ms (76 ms, on the busy machine).
- **Memory.** 44 MB (41 MB in the day suite; 59 MB in the run before round 6 of the movement package): routes with their gear followers (120 kept per router), the routers themselves (6-7 MB each: the base one, one
  without C, one without D, F4552 when needed) and 7 MB of reservations.
- **Moving departures at a switch are not re-routed** (D2): 0-1 per switch still taxi to the old end with more than 8 min to go.
- **Outlines are those of the drawn types** (`js/aircraft/types.js`), not of the 3-D models; types without a model use their stand-in,
  stretched to the published length and span. `bodies.js` measures with boxes around the points and gives smaller figures (7.5-9.7 m).
- **Turn-off.** An arrival's taxi route starts up to 6 cm beside the runway axis (package B): a sideways step nobody sees at 25 m/s.
- **Queues are short**: a longer wait is taken at the stand (6 min cap, held on every day looked at). Before 2026-12-22 the cap gave way when keeping it made the
  take-off more than 3 min later: 8 of the 18 `wide` days, up to 17 min on `closure`.
- **Arrivals have no cap.** On the nine days of the suite the longest stands 486 s (`switch` 15:52 m:0398, at the crossing hold of 18R/36L). On 50 other day and
  weather combinations 9 arrivals stand longer than 6 min, the longest 576 s (24 Nov, m:0064, end-around hold): departures decided before it use the junctions
  ahead. Before the last change it was 1,200 s, behind a parked aircraft that left later (§8).
- **A parked aircraft in the way** (`parkedKept`): on 9 Dec with moved weather an A332 from 237 to 18R, and on 8 Dec with a constant south wind one from 246, touch the aircraft
  on 234 and 232; the graph has no other way for them (request to package B in §7). None on the days of the suite.
- **Take-offs are about 2 min earlier than planned** in the median, because the plan's taxi-out estimate includes 3 min of queue.
- Untested: JavaScriptCore; a day with an overlay (no local tables in this checkout); a day with F4548-F4550.

## 6. Deviations from the design

- **D1 Order.** Design §1.4 moves an arrival's decision after its stand's departure. With the plan's 10 min between occupants 21-26
  arrivals a day would then be decided when their drawn final has already begun. The departure is pulled forward instead
  (144-173 a day, by up to 18 min).
- **D2 Switch.** Departures on the move keep the old end (the design re-routes them). Arrivals more than 8 min out are re-planned
  too (the design keeps them, up to 20 min after the switch). The first landing the other way came 14-18 min after the switch.
- **D3 End box.** The design closes the whole box from line-up − 10 s to roll + 40 s. The box is 1.5 km of taxiway (about 145 s)
  and departures at a peak are 105 s apart, so nobody would get through. Only the part under the extended centreline counts,
  for 35 s around the roll start. HP1-HP4 are not in the data.
- **D4 Strip.** The next departure enters the strip only after the leader's liftoff (stricter than 60 s alone).
- **D5 Alternatives.** Second way over C / D, outlines and parked aircraft (§1): not in the design, needed for its 10 m and to avoid
  long head-on waits.
- **D6 Aircraft whose stand must be free for an arrival** may keep the old end at a switch (§2; 0 on the public days with their own
  weather, 2 on 15 Nov with moved weather, none after the first take-off from the new end).
- **D7 Opposite take-offs** wait 120 s after the liftoff (§3). The design has no rule for them.

## 7. Notes for the other packages

- **D (app).** Build with `buildSim({day, inputs, stands, taxigraph, routes, gateTimes, reports, overlay, rule, standPose})`, or
  `createSim({plan, router, perf, gateTimes, wx: {reports}, notams, params})` with `SHA_STANDS`, `SHA_ROUTES` and
  `SHA_TAXIGRAPH` on the window. Per frame call `commitUntil(t + lookahead, 4..6)`; call `stateAt(t)` / `events(a, b)` when `pendingAt(t)`
  (the decisions still missing for the state at t; the last instant asked for) is 0, which is what `ready(t)` says. Else both finish what is missing,
  without a budget. A later decision that is half made does not count and is left open. Show "Preparing the day" until then; the modules are pure, so a
  Worker is possible and recommended (§5). The imported Sim (`daypack.js`) has the same calls. `sim.warm()` builds one second router per call (about 10 ms) and returns how many are left: call it in idle
  time before the first commit. New METARs: `sim.setReports(list)`; `{reset: true}` means the past changed (a switch, or the begin or end of a fog, up to the last decision) and the day is committed again.
  Pass `standPose: gateSync.standPose` so that the parked nose tip is the drawn model's. Aircraft without a runway movement have
  phase `gate` or `parked`. The pose of package B is passed through unchanged. `info().log` lists re-allocations, diversions,
  switches and ways that pass a parked aircraft closer than the rule (`parkedTight`; `parkedKept` = contact, target 0).
- **`StandState`** also carries `tDock`, `tUndock`, `tPush` (null while in the future), `prev` (20 min), `mv`, `onBlock`, `parked`:
  what `gate_sync.resetTo` needs. From on-block to on-block + 20 s the state is `empty` with an `af` (the bridge is not called yet).
- **B (router.js).** The commit asks a router without a table in steps of its own: `optionA(stand)`, `_search.depSeq(stand, end, entry)`, then `departure(...)`;
  `_search.arrSeqs(exitId, clsOf(span))`, then `arrival(...)`. They must keep what they find, or the work is done twice (the result is the same without them).
- **B (routes).** Ways that this package finds again and again because a stand on them is occupied; in the route table they would cost nothing:
  wide-bodies to 18R past 232-235 (links 1434, 1793-1802; the way over M3 and D is 20 m longer), 603 / 606 past 288, 101 / 102 past 109 and
  328-332, the start-up pose of 607 in front of a wide-body on 606; and the second ways without C and without D.
- **C2 (day suite).** Heavy behind heavy needs no time minimum (§9); the distance rule of 7.4 km holds. Contacts between outlines last 0.3-0.5 s: refine
  close pairs to 0.1 s (`checkClearance` in `test_sched.mjs`). Two crossing aircraft may be on one strip (a batch). Use the end-around rule of §3. `sim.records()` gives the
  times and stops, `sim.trajs(id)` the three trajectories, `sim.stats()` the aggregates. Draw planforms with the type of
  `typeForIcao` (business jets are smaller than package B's generic one).
- **Integrator.** `plan.hash` and `hashes().commit` identify a day; the commit hash changes when the plan inputs, the route table,
  the gate times, the type outlines or `SCHED` / `RWY` / `OUTLINE` change.

## 8. Changes of 2026-12-22

| | Before | Now |
|---|---|---|
| Crossing at H4 behind a landing that leaves at A2 | enters 1.6-2.0 s before the tail has passed (3 cases) | 1.5-1.6 s after it (the 30 m margin); the time comes from the run of the taxi-in (`exitMarks`) |
| Finals that begin after the fog report (`fog`) | 8 | 0 |
| Departures over the 6 min cap | 13 Nov 442 s; `closure` 1,008 and 578 s | none. m:0442 leaves its stand 16:35 (16:16) and rolls 16:44:07 (16:32:35); m:0058 06:06 (05:46), rolls 06:11:57 (06:09:00); m:0151 10:35 (10:31), same roll |
| Take-offs before 06:00 of departures scheduled later | 05:56:58 (12 Nov), 05:54:07 (14 Nov), 05:49:10 (south) | 06:00:00, off-block 05:52:40 / 05:52:50 / 05:52:44 |
| Pairs in trail closer than 60 m | 0-3 a day, smallest 42.5 m; 16.7 m on 13 Nov `intowind` | 0; that pair 75 m |
| Five November days, taxi-out stops p50 / p90, stand waits p50 / p90 | without the 60 m rule: 0 / 152 s, 43 / 528 s | 0 / 152 s, 44 / 528 s (50 m: the same); mean + 0.1 s |
| `stateAt(t)` in a frame while a later decision is open | finishes it | leaves it open |

Found in the review and changed after that (a scripted case for each of the four causes fails with the code before; the two rows on parked aircraft in the way are one cause):

| | Before | Now |
|---|---|---|
| A late or corrected report that moves the END of a fog in the past | no restart, `{reset: false}`: a page that got it 23 min late had 39 landings at other times than one that had it in time (16 Nov) | restart, same hash |
| Fog that lifts and comes back (19 Nov, three fogs) | the count of waits began again: 17 arrivals waited four times, `lowVisHeld` 101 for 76 arrivals, 4 diverted | two waits at most, 82 for 82, 40 diverted |
| Arrival behind a parked aircraft whose departure is decided (2 Dec, south wind, 102 past 109) | stands 1,200 s, the one behind it 841 s; also in 827a9e0 | passes at 5.8 m, no arrival stands longer than 221 s that day |
| Departure behind one (8 Dec, north wind, 101 past 109) | waits 34 min at its stand | leaves on time |
| Arrival whose neighbour is pushed back later, but was decided earlier (evening fog and switch, 235 beside 236) | stands 1,665 s before the lead-in; on `fog` an A333 for 268 lands 13 min later | goes in; the push passes it at the distance of the stand layout |

Commit hashes (plan hashes unchanged): 827a9e0, then this package alone, then with the movement package (its steering, routes and pushes, and the wing of the
outlines from 0.88 R, `resv.js` `bodyShape`; 11.2 m asked for between two moving outlines where 10 m is the rule, because the drawn models stand out of the
outlines of `types.js` by up to 1.2 m).

| 10 Nov | 12 Nov | 13 Nov | 14 Nov | 20 Nov | south | switch | closure | fog | 13 Nov intowind |
|---|---|---|---|---|---|---|---|---|---|
| 527d4a09 | 2c009a83 | e7373cd4 | bdb7f787 | f001d46a | fb9d2a7a | de148929 | 0963935c | ad6c6c85 | b00af000 |
| dada2d90 | 8bde2aca | 3ce648b3 | 9fd3f43a | 68f9e54f | b8d04601 | 389999b1 | f2266b1d | 9a53a056 | 4cdfd266 |
| fff4797a | 2c2d3974 | f31f6dd9 | 1f2f5a2a | 9e19f47d | dbf1631d | cd31ecdd | a0ef0497 | 8606c905 | 5f14101b |

## 9. Sources read for the separation rules

*Rules for civil aviation air traffic management* (民用航空空中交通管理规则, CCAR-93TM-R5), Ministry of Transport order 2017 no. 30, in force since
1 May 2018; text of the ministry's site (xxgk.mot.gov.cn, file of August 2025), articles read 2026-12-22. A later revision was searched for and not found.

- **Art. 299 (3), taxiing in trail:** the distance between two aircraft that taxi one behind the other must not be less than **50 m**, and the one behind does not
  overtake. No word on where it is measured. The 60 m here is design §5 and stricter.
- **Art. 248, departures on one runway:** 2 min between heavy and medium, heavy and light, medium and light; A380 3 min (2 min before another heavy). **No time
  between two heavies.** So the rule stays: 60 s and the leader airborne before the next one enters the strip.
- **Art. 254, radar wake minima:** heavy behind heavy 7.4 km, medium behind heavy 9.3 km, light behind medium 9.3 km. The pairs of heavies that start less
  than 120 s apart (6-15 a day, from 75 s) are 8.05 km apart or more once the second is airborne.
- **Art. 302, take-off:** the roll may begin when the aircraft ahead is past the end of the runway or has begun its turn. Not a rule of the scheduler; the
  records meet it by 2-4 s, but for one pair on `fog` (1.4 s short).
- ICAO Doc 4444 and Doc 9157 could not be opened (icao.int refuses this sandbox); nothing here rests on them. China's own wake categories (RECAT-CN) are said to be on
  trial at Hongqiao since the end of 2020 (search excerpt of an ICAO paper, not read): with them the minima between heavies may differ.
