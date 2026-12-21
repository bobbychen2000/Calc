# Phase 3 P3-C1: the scheduler

Package P3-C1 of `docs/phase3/design.md` (§1.4, §1.5, §2.5, §4.3, §4.5, §4.6, §7.1). It turns the day plan (package A) into
movements with exact times and stops, using the routes and trajectories of package B and the gate-time table of package E.
Built 2026-12-21. Everything it decides is **inferred** (`src: 'inf'`): order, times, stops, exits, runway direction. No
flight identity is read or stored.

| File (sha3d/) | What |
|---|---|
| `js/sim/runway.js` | runway in use R(t): report latency, start anchor, rule, closures, low visibility |
| `js/sim/notam.js` | NOTAM effect records as closed runways, router variants, closed stands |
| `js/sim/resv.js` | reservation tables: ground resources (`Resv`), runway / corridor rules (`RunwayOps`), aircraft outlines (`OUTLINE`) |
| `js/sim/sched.js` | commit order, search for a way through the gaps, stands, direction switch (`SCHED` = all parameters) |
| `js/sim/sim.js` | the `Sim` interface of design §7.1 and `buildSim(...)`, which builds plan, routers and sim from the data files |
| `tools/sim/test_sched.mjs` | the tests |

```bash
node tools/sim/test_sched.mjs                   # everything, two processes at a time, about 3 min
node tools/sim/test_sched.mjs scripted          # one part: scripted | day:<date>[:intowind] | switch:<1-4> | same:<date> | gates:<date> | cost
```

---

## 0. Current state

Public plans, 2026-12-21, node 22 on the shared sandbox. `test_sched.mjs`: **172 pass, 0 fail, 3 known fail** (the cost and
memory targets, §5). Days: 10, 12, 13, 14 and 20 Nov with their own weather, and four days with a direction switch.

| Acceptance | Measured | Status |
|---|---|---|
| Scripted cases of design §7.2: queue at a hold, crossing batch, handover with a held departure, direction switch at a peak, F4551 window, end-box hold | all pass; also fog, interface shapes, runway timeline against `runwayMode` | pass |
| 0 reservation violations | 0 on all nine days (about 110,000 reservations each; also 0 head-on on two-way links) | pass |
| Two moving aircraft at least 10 m apart (design §5), outlines refined to 0.1 s | 0 pairs closer on the five days; smallest 10.8 / 10.9 / 10.9 / 10.6 / 10.9 m (12 / 13 / 14 / 20 / 10 Nov) | pass |
| No contact with a parked aircraft; 4.5 m (code C) / 7.5 m (wide-bodies) away from the own stand | 0 contacts, 0 closer; at the own stand 2.5 m or more (stand layout, 224 beside 225) | pass |
| 0 planform overlaps with `bodies.js`, any two aircraft at 5 s | 0 / 0 in 17,280 samples a day | pass |
| 0 double-occupied stands | 0; exclusive pairs 0; neighbouring stands moving together 0 | pass |
| Dropped 0 | 0 on every day; diverted 0; every plan movement is drawn | pass |
| Sliced = unsliced, two runs identical | same commit hash and same 50 state hashes: 0.3 ms slices, a second router, any scrub order, reports fed one by one | pass |
| `stateAt` a pure function of t | the same while later commits are open: 50 of 50, and every minute from 6 min before to 20 min after 11 switches | pass |
| No jump at a phase change (1 ms before and after) | 5,500 changes a day: at most 28 mm, 0.02 deg heading, 0.01 deg pitch | pass |
| No sin / cos / atan2 / hypot / exp / pow / random inside a commit | 0 calls in a whole day (counted) | pass |
| `Sim` interface as §7.1 | every name present, tested on a scripted turnaround | pass |
| Crossing wait p90 ≤ 5 min (design §5) | 0 to 93 s on the five days | pass |
| Commit ≤ 300 ms per day (design §5) | scheduling part 0.9-1.1 s, whole day 4.5-5.9 s | **fail**, §5 |
| Memory ≤ 40 MB (design §5; package C2 measures) | 59 MB for a committed day | **fail**, §5 |

The runway rules of §3 and the distances are read again from the display trajectories with code of their own: 0 violations. A wider
run without the distance test (18 days from 3 Nov to 24 Dec, moved weather, both runway rules, about 14,400 movements): 0 dropped,
1 diverted, 0 violations, every movement placed with the 10 m rule.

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
   would wait more than 6 min on the taxiways waits at its stand until 4 min are left.
5. **Outlines.** Blocks do not know wing tips and tails. So the found solution is compared with every decided movement: the outlines
   of the drawn types on the displayed poses (package B's gear followers), the push and the start-up included. Two aircraft closer
   than 10 m give forbidden boxes (stretch of the route x time) and the search runs again (22-37 clashes a day). If no
   way keeps 10 m, 5 m and then 2 m are tried (never needed so far; the code path was forced once and ran).
6. **Parked aircraft** are such boxes from the start, from on-block to off-block. When a parked aircraft whose departure is not yet decided
   stands in the way, the route is made again without those links (0-22 a day; the push must stay the same); else its departure is
   decided first, if it is planned within the hour (0-2 a day); else the route is used as long as it clears the aircraft by 1 m (0-3 a day,
   A332 / A333 from 101 and 102 past 109).
7. **Second way.** A movement that the ground (not the runway) holds for more than 2 min tries the parallel taxiway: the route
   without C, or without D, whichever it follows longer. About 90-110 tries a day, 30-48 taken.
8. **Write.** Blocks, boxes, lanes, runway use and stand are reserved; the record keeps only times and stops. Trajectories for
   display are rebuilt from it (64 kept).

`stateAt(t)` evaluates the records at t. It never shows anything that only a later decision knows.

## 2. Runway in use, NOTAMs

- **R(t)** (§1.4 of the design): a report counts from its receipt time + 12 min, else observation + 20 min; reports from 2 h
  before 04:00 on; the rule (`tailwind`, or `intowind`) steps through them from the "into the wind" direction of the first
  report that has a usable wind. Trigonometry runs only when this timeline is built, not in a commit.
- **Direction switch.** At the switch, departures not yet pushed whose take-off is more than 8 min away and arrivals that land
  more than 8 min later are decided again for the new ends. The rest keep the old end; the flow corridor keeps the two
  directions apart. 12 Nov 16:20: the last old-direction movement at 16:28, the first landing the other way at 16:37.
  When a departure cannot leave from the new end before an arrival needs its stand, the arrival lands as planned and waits on the
  taxiways (or takes another stand if its final has not begun). If that fails too, the departure keeps its old plan unchanged, and the
  others are decided around it. So no aircraft takes off from the old end after the first take-off from the new one (18 days: 3 kept the
  old end, 0 of them late).
- **NOTAMs.** F4551 (18L/36R closed 01:00-06:00 local): no landing; a landing that would need more than 30 min to the next
  open runway is diverted (0 on the test days). F4552: closed links. F4313: stand 267 closed. F4301 is in the exit table. No
  effect: F4275, F4276. A movement that started before a closure finishes on its route [inf].
- **Low visibility.** Below 550 m (RVR of the landing end, else visibility) an arrival waits for the next report, twice at most,
  then is diverted [inf; AIP (mirror) AD 2.14: CAT I only].

## 3. Rules and parameters

All `src: 'inf'`; the basis column says where a value comes from. Code: `RWY` in `resv.js`, `SCHED` in `sched.js`.

| Rule | Value | Basis |
|---|---|---|
| Block, junction box, lane | exclusive; from the nose entering to 5 s after the tail is 20 m past the end | design §4.5; 20 m: ≥ 14 m between two stopped aircraft |
| Two-way link of several blocks | exclusive as a whole against the other direction | design §4.5 |
| Push | all `push.resources` until the taxi starts | movement.md §8 |
| Outlines of two moving aircraft | ≥ 10 m; else 5 m, else 2 m | design §5 |
| Outline to a parked aircraft | ≥ 4.5 m (code C), ≥ 7.5 m (wide-bodies); on the push, at start-up and on the last 80 m to the stand ≥ 1 m | design §5: MH 5001-2021 table 4.9.5; stands.md §3 (25 stand pairs are closer by layout) |
| Arrival spacing | ≥ 5 km, wake minimum, 2.5 NM in trail on the drawn final; the previous arrival's own tail-clear time + 10 s before the threshold | AIP (mirror) AD 2.22 4.1; Doc 4444 from memory (unverified) |
| Departure spacing | 60 s, 120 s behind a Heavy; the next aircraft enters the strip after the leader's liftoff | design §4.6 |
| Take-offs from opposite ends | the second enters the strip ≥ 120 s after the first one's liftoff, or when it has left the drawn climb-out | this package |
| Departure and parallel landing | no roll start from 40 s before to 10 s after a touchdown | design §4.6 |
| Crossing 18L/36R | complete 10 s before the next threshold time; behind a landing once it has passed the crossing (≥ 12 s after its threshold), or 20 s after the threshold beyond its exit | design §4.6 |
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

| | 12 Nov | 13 Nov | 20 Nov |
|---|---|---|---|
| Movements (landings + take-offs) | 400 + 401 | 400 + 401 | 399 + 401 |
| Direction switches (daytime) | 1 | 2 | 0 |
| Wait at the runway hold | 0 / 133 / 356 | 0 / 125 / 357 | 0 / 139 / 312 |
| Wait at the crossing hold, departures over 18L/36R | 0 / 0 / 293 | 0 / 0 / 311 | 0 / 60 / 258 |
| Wait at the crossing hold, arrivals over 18R/36L | 0 / 54 / 140 | 0 / 56 / 137 | 0 / 47 / 97 |
| Wait at the end-around hold | 0 / 28 / 241 | 0 / 5 / 209 | 0 / 10 / 109 |
| Whole taxi-out / taxi-in wait | 0 / 160 / 356, 0 / 28 / 241 | 0 / 151 / 442, 0 / 7 / 209 | 0 / 150 / 312, 0 / 8 / 220 |
| Stand | 52 / 557 / 1,516 | 56 / 555 / 1,267 | 34 / 555 / 1,160 |
| Landing against the plan | +38 / 235 / 639 | +38 / 195 / 410 | +35 / 186 / 490 |
| Take-off against the plan | −114 / 341 / 1,372 | −108 / 316 / 968 | −159 / 344 / 991 |
| Largest hourly difference to the plan | 3 | 4 | 5 |

- **Where aircraft stand.** At the runway hold, the crossing holds, the end-around hold and the push end (start-up). A departure also
  stops at a place further back: `queue` within 800 m of the hold, `block` before that. Stops of more than 1 min there: 0-5 departures and
  1-6 arrivals a day (longest 442 s, 13 Nov, B738 from 601). Reason in the five cases looked at: aircraft decided
  earlier use the way in front of the hold during that time (in four cases its last 90 m, in one 1.4 km of it), and the stop is at the last place
  before that, 0.9 to 1.8 km from the hold. On 12, 13, 14 and 20 Nov 5 of them could have moved up more than
  1 min earlier (17 before the last fix round).
- **Crossing holds.** 5-8 departures a day wait more than 2 min. On the same four days 6 of 22 did so although the way beyond was free for more
  than 90 s (61 of 93 before): they wait for their take-off slot on the far side of 18L/36R.
- **End-around holds** of more than 1 min (4-10 a day, longest 259 s): the arrival's own stand is still occupied, or a take-off is due.
- ROT touchdown to tail clear: narrow-bodies p50 45, p90 51, max 57 s; within 50 s 89 / 86 / 77 % (12 / 13 / 20 Nov;
  20 Nov is all 36R); wide-bodies p50 55-56, max 63 s. The 90 % target of movement.md is on its nominal cases, without the ±60 m spread.
- Up to 13-14 aircraft move on the ground at once.
- The busy hour 21:00-22:00 of 20 Nov was plotted and looked at (scratch): every stop has one of the reasons above.
- Gate engine: the events of 06:00-13:00 on 20 Nov play on the real engine (node) without a conflict; 0 of 171 pushes start with
  a bridge still extended; `resetTo(stateAt(t).stands)` gives the same stands.

## 5. Not met, and limits

- **Cost.** Day of 20 Nov, node, first run in a new process, on the shared machine (load average 2 to 6). The fastest of four
  runs; the others took 5.2 to 5.9 s:

  | | Total | Route building | Trajectories | Scheduling | Rest |
  |---|---|---|---|---|---|
  | 04:00 to a 21:00 start | 4.1 s | 2.4 s | 0.75 s | 0.8 s | 0.2 s |
  | whole day | 4.5 s | 2.6 s | 0.8 s | 0.9 s (stations and resources 0.2, search 0.25, outlines 0.45) | 0.2 s |

  The 300 ms target is missed also for the scheduling part alone. Route building is package B's code (assembly, exit choice,
  about 100 live second ways). `commitUntil(t, budgetMs)` cuts the work: with 6 ms slices p99 is 21-34 ms, 5-11 of about 400 slices are longer than
  16 ms, the longest 60-155 ms. What would help: the commit in a Worker (package D), the second ways and the ways round the
  occupied stands of §7 in the route table (package B). A phone was not measured.
- **Memory.** 59 MB: routes with their gear followers (120 kept per router), the routers themselves (6-7 MB each: the base one, one
  without C, one without D, F4552 when needed) and 7 MB of reservations.
- **Moving departures at a switch are not re-routed** (D2): 0-1 per switch still taxi to the old end with more than 8 min to go.
- **Outlines are those of the drawn types** (`js/aircraft/types.js`), not of the 3-D models; types without a model use their stand-in,
  stretched to the published length and span. `bodies.js` measures with boxes around the points and gives smaller figures (7.5-9.7 m).
- **Turn-off.** An arrival's taxi route starts up to 6 cm beside the runway axis (package B): a sideways step nobody sees at 25 m/s.
- **Queues are short**: a longer wait is taken at the stand (6 min cap; when that does
  not help the departure waits at the hold: more than 6 min on 8 of the 18 days, at most 11 min).
- **Take-offs are about 2 min earlier than planned** in the median, because the plan's taxi-out estimate includes 3 min of queue.
- Untested: JavaScriptCore; a day with an overlay (no local tables in this container); a day with F4548-F4550.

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
  weather, 1 on 6 Nov and 2 on 15 Nov with moved weather, none after the first take-off from the new end).
- **D7 Opposite take-offs** wait 120 s after the liftoff (§3). The design has no rule for them.

## 7. Notes for the other packages

- **D (app).** Build with `buildSim({day, inputs, stands, taxigraph, routes, gateTimes, reports, overlay, rule, standPose})`, or
  `createSim({plan, router, perf, gateTimes, wx: {reports}, notams, params})` with `SHA_STANDS`, `SHA_ROUTES` and
  `SHA_TAXIGRAPH` on the window. Per frame call `commitUntil(t + lookahead, 4..6)`; call `stateAt(t)` / `events(a, b)` only when
  `done` (both finish the commits themselves, without a budget). Show "Preparing the day" until then; the modules are pure, so a
  Worker is possible and recommended (§5). `sim.warm()` builds one second router per call (about 10 ms) and returns how many are left: call it in idle
  time before the first commit. New METARs: `sim.setReports(list)`; `{reset: true}` means the past changed and the day is committed again.
  Pass `standPose: gateSync.standPose` so that the parked nose tip is the drawn model's. Aircraft without a runway movement have
  phase `gate` or `parked`. The pose of package B is passed through unchanged. `info().log` lists re-allocations, diversions,
  switches and ways that pass a parked aircraft closer than the rule (`parkedTight`; `parkedKept` = contact, target 0).
- **`StandState`** also carries `tDock`, `tUndock`, `tPush` (null while in the future), `prev` (20 min), `mv`, `onBlock`, `parked`:
  what `gate_sync.resetTo` needs. From on-block to on-block + 20 s the state is `empty` with an `af` (the bridge is not called yet).
- **B (routes).** Ways that this package finds again and again because a stand on them is occupied; in the route table they would cost nothing:
  wide-bodies to 18R past 232-235 (links 1434, 1793-1802; the way over M3 and D is 20 m longer), 603 / 606 past 288, 101 / 102 past 109 and
  328-332, the start-up pose of 607 in front of a wide-body on 606; and the second ways without C and without D.
- **C2 (day suite).** Contacts between outlines last 0.3-0.5 s: refine close pairs to 0.1 s (`checkClearance` in `test_sched.mjs`). Two crossing aircraft may be on one strip (a batch). Use the end-around rule of §3. `sim.records()` gives the
  times and stops, `sim.trajs(id)` the three trajectories, `sim.stats()` the aggregates. Draw planforms with the type of
  `typeForIcao` (business jets are smaller than package B's generic one).
- **Integrator.** `plan.hash` and `hashes().commit` identify a day; the commit hash changes when the plan inputs, the route table,
  the gate times, the type outlines or `SCHED` / `RWY` / `OUTLINE` change.
