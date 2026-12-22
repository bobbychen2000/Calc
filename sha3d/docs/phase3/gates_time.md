# Phase 3, package E: gate and time adapter, harness

State 2026-12-22: done and in use by the app (`js/live/traffic.js`). A jump is prepared in slices of a few ms while the old picture
stays, and a moving bridge costs 0.05-0.15 ms a frame. Without traffic the page is the Phase 2 page.

Everything in this package is **inferred** (`src: 'inf'`): the jet-bridge make at Hongqiao is unknown (the rates are one
manufacturer's sell sheet), and no source describes ground handling there. The timing rules are design assumptions.

## What exists

| File | Role |
|---|---|
| `js/live/gate_sync.js` | the adapter: simulator events and stand states -> gate engine calls |
| `js/live/gate_system.js` (block "Phase 3 package E", `GeoBuf`, `LiveMesh`) | time source, `dockAt` / `undockAt` / `pushAt`, `setService`, `advance`, `resetTo` and `jump` (the same in slices), the build per stand, the ground equipment (GSE) |
| `js/live/gates.js` | `gateTimes()` (measures the table), `gateWorld()` exported, DEBUG park refused while traffic runs, `SHA.qa.pavedVec` |
| `js/scene.js` | the gate engine is stepped with `gateSys.now()` |
| `data/sha_gate_times.json` / `.js` | the timing table (`window.SHA_GATE_TIMES`) |
| `tools/sim/build_gate_times.mjs`, `gl_stub.mjs` | build the table in node (the gate engine runs on a WebGL stub) |
| `tools/sim/test_gate_sync.mjs`, `jobs/gate_sync.mjs` | tests in node and in the page |
| `livetest.mjs` | harness switches for traffic, identity, synthetic overlay, METAR list |

```bash
node tools/sim/build_gate_times.mjs [--check]          # ~5 s; after any change to a file listed in the table's "inputs"
node tools/sim/test_gate_sync.mjs                      # ~1-2 min
SOFTGL=1 node livetest.mjs jobs/gate_sync.mjs          # ~3 min; RENDERS=0: checks only
HARNESS=1 RELAY=http://127.0.0.1:8792 node livetest.mjs jobs/gate_sync.mjs     # the harness gates only, in front of a running relay
SOFTGL=1 TRAFFIC=1 TASKS=1 W=640 H=400 node livetest.mjs jobs/gate_sync.mjs    # what the engine takes from the page's thread; THROTTLE=4
SOFTGL=1 TRAFFIC=1 LOOKS=1 PREFIX=a node livetest.mjs jobs/gate_sync.mjs       # one stand at six instants, for before / after pictures
```

## The table (for the scheduler, C1, and the plan, A)

`stands[<stand>][<typeKey>] = [dock_s, undock_s, hurry_s, pushClear_s]`, each rounded up to 0.1 s, each stand x type measured
alone with every other stand empty. `typeKey` is a key of `js/aircraft/types.js TYPES`.

| Column | Meaning | Class reference types: p50 / p90 / max (s) |
|---|---|---|
| `dock_s` | dock call -> docked, including a 12 s delay before the bridge moves | 59.2 / 80.5 / 132.1 |
| `undock_s` | undock call -> every bridge at rest, normal rates | 40.4 / 50.6 / 84.7 |
| `hurry_s` | the same at the maximum rates | 30.6 / 40.9 / 75.0 |
| `pushClear_s` | until every bridge is clear of a straight push-back, maximum rates | 1.0 / 1.5 / 1.5 |

- 58 stands (56 with bridges, plus 238A and 259A, which use the bridges of 238 and 259: field `alt`), 1,662 entries, 8 to 45
  types per stand: every type the engine accepts there plus the drawn models of the stand-in types.
- `rules`: dock call at on-block + `dockAfterOnblockS` 20 s; undock call at off-block - max(`undockLeadMinS` 150 s,
  `undock_s` + `undockLeadMarginS` 15 s). With today's table the 150 s always wins.
- `dockN` = bridges that dock the type. It is 0 for 93 entries (stand 111 all 45; 235 all 24; 238A 18; 240 and 266 3 each):
  no bridge fits, and the entry holds the engine's stand-in times (34 s / 16 s).
- `inputs_sha256_16` covers the files listed in `inputs`; the node test fails when it is stale. The table is part of what the day files
  were built for, so a new table, even with equal numbers, needs `node tools/sim/build_days.mjs` after it.

## How the app uses the adapter

```js
const gs = createGateSync(app.scene.gateSys, null, { gateTimes: SHA_GATE_TIMES, firstBuildMs: 6 });  // createSim({..., standPose: gs.standPose})
const r = gs.attach(() => tShown);                  // {ok, check} or {ok: false, why} while a DEBUG ?park= aircraft is parked
const J = gs.resetStart(t, sim.stateAt(t).stands);  // at start, on every backward jump and every forward jump > 120 s ...
if (J.step(6)) J.commit();                          // ... 6 ms per frame until it is ready; move the aircraft in the frame of the commit
gs.apply(sim.events(tPrev, t), t);                  // otherwise, once per frame, before the scene is drawn
gs.resetTo(t, sim.stateAt(t).stands);               // the same reset in one call (tests, tools)
gs.info(); gs.detach();                             // counters; back to Date.now() and the Phase 2 build
```

- **Time source.** While attached, `gateSys.now()` is the sim time in whole ms, and `js/scene.js` steps the engine with it. It must be the
  instant the stands were last set to, not the clock: after a seek the clock is already elsewhere, and the engine would play the
  old stands on to it (the app did that before: for a few frames bridges moved without their aircraft).
  Detached, it is `Date.now()`. The first `attach` re-measures 5 stands x 2 types and warns on the console if they differ from
  the table (a few ms per entry). That is display only: the simulator always keeps the table.
- **Events** (`{t, kind, stand, mv, data: {typeKey, icao, freighter, pose, mode}}`). `dock` docks a contact stand; `onblock`
  occupies a remote stand (stairs, bus, equipment) and does nothing at a contact stand; `undock` retracts the bridges while the
  aircraft stays; `pushstart` releases the stand; `service` with `data.mode` sets `'turn'` or `'cold'`. Other kinds only count.
  **Only `pushstart` releases a stand**, so a departure without a push needs that event too. Events of one frame are applied in
  time order, and the engine's own timers are retired at their due times, so the frame rate does not change the result.
- **`resetTo`** takes the simulator's StandStates (Map, array or object). Exact with `tDock`, `tUndock`, `tPush` and `prev` (the
  last departed occupant; its hold on the neighbours' bridges can still run); without them it derives them from `since` and the
  table. Calls older than 20 min are applied without animation.
- **`resetStart`** gives the same state and picture as `resetTo`. Until `commit()` the engine keeps showing the stands as they were; a new
  `resetStart` or `resetTo` drops an unfinished one, events that come earlier finish it first. The app holds its clock meanwhile and
  gives it 6 ms a frame, or 30 % of a frame where frames are slow, but never more than 50 ms.
- **Instants asked for while a jump is being prepared.** The app finishes the jump it has begun, shows it, and then jumps to the latest instant
  asked for. Dropping it each time would show nothing at all while an arrow key is held on the time slider (a new instant every 33 ms).
  A day change does drop it.
- **`setService(g, 'cold')`** removes the equipment, stairs and bus; the aircraft and docked bridges stay.
- 238A and 238 (likewise 259A and 259) share one set of bridges. If both are occupied the aircraft docked later gets them;
  `resetTo` counts it in `info().counts.conflicts`. If both are empty the departure with the later push counts. At the same ms the stand
  name decides, never the order of the entries. The plan keeps such pairs apart.

## How the engine stays out of the way

- **Moving bridges.** A bridge is two parts: what never moves (walkway, columns, drum, sign) is written once per stand; what follows the
  joints (corridor, tunnels, drive column, cab, closure, stair) is written each frame straight into typed arrays that are kept
  (`GeoBuf`), and only positions and normals are sent. All moving bridges are one mesh. Rigid parts drawn with matrices were the other
  way (not built, so not measured). They would need about ten draws per bridge in up to four passes, a second shader (the glazing's
  pattern is in world coordinates), and extra code for the corridor and the closure, which change their shape. A driving bridge has
  950 moving vertices, one with its closure out 2,600.
- **Standing bridges** are written into one kept mesh per eight stands; a change rewrites the group from the first stand that differs. A
  jump makes new meshes for the groups it changes in its slices, and the commit puts them in the place of the old ones, which are freed.
- **Docking plans.** A box that cannot reach any part of the aircraft is no longer sampled point by point. This is most of the gain
  of the reset, and the table is built in 4 s instead of 20.
- **Ground equipment.** Whether a vehicle touches the aircraft it serves is worked out once per type and place, not per stand. The
  equipment is placed for 4 ms a frame; an aircraft that stays keeps its old equipment until the new places are found.
- **Graphics memory.** The buffers hold what is on the screen and an eighth of room: 10-13 MB for the stands, about as much as a freshly built
  mesh (9-12 MB before this round), twice that for the moment in which a jump is ready and not yet shown. The arrays that are kept take 13 MB of
  main memory; before there were none. Neither grows with the number of jumps (T10).
- **First build.** Its time is the geometry of all 164 stands, which used to be made of one small array per vertex: 180-260 ms before, 95-130
  ms now in node, and 95-120 / 25-35 ms once the program is compiled. It is sliced too. Finding the places of signs and posts takes
  another 200 ms, but the page has done that while loading.

![One turnaround at stand 233](gates_time_dock.png)
![Backward scrub and cold service](gates_time_scrub.png)

## Harness switches (`livetest.mjs`)

- Traffic is off unless `TRAFFIC=1` (`window.SHA_TRAFFIC_DEFAULT = false`), so the Phase 2 jobs run unedited.
- `/api/observed_elsewhere` answers "not available" unless `IDENTITY=1`, also in front of a real relay (`RELAY=`), and the
  relay's list of identity days is emptied. The gates look at the request's path decoded once and normalised, so
  `/api/observed_els%65where` or `%72efs/` get the same answer. Only plain names (`/api/` and small letters) are handed on: with an encoded
  `?` or `#`, or with a `;`, in the name the answer is 404, because a relay would cut the name there and serve the table.
- `IDENTITY=1` stops with exit code 2 unless `OUT` is under `sha3d/out/` or `sha3d/refs/cache/`, and always under a `docs/` directory;
  `shot()` applies the same rule to each file. `refs/` is never served, and a refused run creates no directory.
- `MOCK_RELAY=1 MOCK_OVERLAY=1`: 8 fabricated, obviously fake identity records; refused for output under `docs/`.
- `MOCK_RELAY=1 MOCK_METAR_HOURS=26`: 52 half-hourly reports with receipt times; `MOCK_METAR_SHIFT=<ISO>:<wind>` turns the wind
  from then on.

## Measured (2026-12-22, this container: 4 CPUs shared with other jobs, load 6-20, no GPU)

**Time on the page's thread, before and after this round.** Other work on the CPUs makes every number here two to three times larger than
on an idle machine, before and after alike. A phone and a laptop with a GPU were not measured; the 4x slower CPU is Chromium's
throttle on this machine.

| | Before | Now |
|---|---|---|
| Node, 15 jumps on a full apron (about 140 aircraft): longest single task, reset and build | 319 ms | 16 ms |
| ... CPU time of one jump, all of it (median) | 404 ms | 100 ms, in slices of 4 ms |
| Node, first jump after the start: longest task | 557 ms | 19 ms |
| Node, first build with the places of signs and posts: longest task / sum | 512 / 512 ms | 27 / 463 ms |
| Node, placing the equipment after a jump: longest task | 135 ms | 21 ms |
| Page, from the start to the end of the first jump: longest tasks, two runs | 378 / 386 ms | 48 / 68 ms |
| Page, 8 later jumps: longest task, two runs | 372 / 343 ms | 49 / 47 ms |
| Page on a 4x slower CPU, from the start to the end of the first jump, two runs | 1,010 / 1,556 ms | 122 / 254 ms |
| ... 8 later jumps, two runs | 1,080 / 2,110 ms | 83 / 112 ms |
| ... the engine's work per jump, all of it | 1.9-10.8 s | 0.2-1.7 s |
| ... until everything is there (aircraft models and sky take their share) | 4.1-18.7 s | 1.9-8.5 s |
| Page, left arrow held on the time slider for 90 steps: new pictures per second, two runs (4x slower CPU) | 1.9 / 1.0 (0.5 / 0.5) | 2.3 / 1.1 (0.5 / 0.3) |
| Page, playing beside a moving bridge, 3 moving: engine per frame, mean, two runs | 2.2 / 5.9 ms | 0.7 / 2.7 ms |
| Node, one moving bridge, a frame | 0.69 ms, on its last metre 1.17 ms | 0.06-0.10 ms, on its last metre 0.15-0.36 ms |
| Node, ten moving bridges, a frame | 10.8 ms | 0.8 ms |

The target of 30 ms per task is met in node (`test_gate_sync.mjs` T9: longest of 170-450 tasks 12-23 ms in the best run; runs disturbed by
other jobs have one or two tasks up to 37 ms). **In the page it is missed**: up to 68 ms here and up to 254 ms on the 4x slower CPU, both at the
start or at the first jump. A slice is made longer where the frames themselves are slow, 24 ms at most, 50 ms where a frame takes more than
150 ms, and it ends only with the step it is in. While the programs are not compiled yet and other jobs compete for the CPUs, a single
step took up to 130 ms on the 4x slower CPU. Until the limit of 50 ms was added a slice could be 30 % of any frame, and the first ones
took the loading of the page for a frame: 90 ms at the start, and on the 4x slower CPU 510 ms at the start, 310 ms at the first jump and 191 ms
later (one run each, in a busier container).

| Criterion | Result |
|---|---|
| `test_gate_sync.mjs` | 34 of 34 with a table built for the present code; without that, the check of the table's hash fails |
| The sliced reset = the single call | 200 of 200 random instants on a full apron, slices of random size, a third of the jumps after one that was dropped half way: equal engine state, equal contents of every graphics buffer; the old picture untouched meanwhile, 200 of 200 |
| Stands and aircraft change in the same frame | 8 of 8 jumps in the page |
| An arrow key held on the time slider | 17-40 new pictures for 90 steps, at the end the stands are those of the clock; if each step dropped the jump before it, 1 |
| Graphics memory | 10.4 MB for 8.8 MB of stands after 12 jumps and after 36, with as many dropped ones between them; 24 MB at most, when a jump is ready |
| The same state and picture as before | the last round's engine beside this one: 180 instants with 83 running animations and 52 settling bridges, equal; every bridge at 9 types and 8 instants of its path, posts and signs: 7.7 million vertices equal to 0.0 mm; equipment at 4,280 occupied stands (42,308 vehicles) equal. After the last change of the meshes again, on the simulated day of 20 Nov: 40 jumps in slices and 240 frames of forward play, every triangle, sign and vehicle equal. Renders of stand 233 at rest, moving, at the door, docked, retracting and at night: no pixel differs by more than 4 of 255 but for the glow around the beacon of a moving bridge, which flashes on frame time |
| Two stands on one bridge set | 12 of 12 combinations equal in both entry orders |
| Table deterministic, 56 bridge stands x fitting types | equal numbers from the present code and the last round's; 0 stands off |
| Undocked and clear before the push, every stand x type | 1,662 of 1,662; docked and retracted within 0.1 s of the table |
| `resetTo` = forward play at the same instant | 90 of 90 instants in a scripted 6 h day (109 turnarounds, 43 backward jumps); 24 of 24 with parked-bridge moves; irregular frames 90 of 90; no future timer |
| The comparison can fail | a reset without animation differs at 53 of 56 mid-animation instants |
| Boot check in the page | 24 of 24 sampled entries equal |
| `items()` on sim time; DEBUG park on `Date.now()`, refused with traffic | pass, node and page |
| `'cold'` removes equipment, stairs, bus | pass, node and page |
| Rebuild after one event, 130 occupied stands, equipment cache emptied | node: p50 2.6-4.7 ms, p90 6-16 ms, longest of the best run 9-20 ms. Page: p50 6-8 ms, p90 12-14 ms, longest 14-17 ms in the best runs; 1 of 36 over 30 ms (74 ms) in another |
| Requests of the harness | `HARNESS=1` in front of the real relay with one fabricated record: 27 spellings of the identity table, the list of its days and `refs/` (encoded, `..%2f`, upper case, encoded `?` and `#`, `;` in the name), none open; a refused run creates nothing |
| Phase 2 | `gates` fix3 met, 57 masts from the stored file, clean console; 7 views (`jobs/views.mjs`: overview, T2, pier, stands 113, 233, 404, bridge 230, ten parked aircraft) equal `docs/phase2/view_*.png` in every pixel |
| The app | `jobs/traffic.mjs`: checks 19 of 19; days, gone and off pass. `jumps`, four runs now, three before: after a jump one long task of 0.4-1.6 s is left, the sky's light (app.md); the second longest is 72-204 ms, before 267-725 ms. Longest task of the start: 0.8-1.0 s, before 0.9-2.9 s |

## Limits

- **The first jump after the start** takes 25-60 slices instead of 5-20, because the programs are not compiled yet and every plan is new.
- On a slow CPU a jump still takes seconds until everything is there; stands and aircraft come first.
- When a neighbour arrives, equipment that has to give way to it stays for the few frames until its new place is found.
- At the 93 stand x type entries without a fitting bridge the aircraft gets neither bridge nor stairs.
- Equipment keeps clear of the aircraft at the stands, not of taxiing ones. Stairs and bus stay until the push starts.
- The amber beacon of a moving bridge flashes on frame time, not sim time.
- `resetTo` settles bridges that must park clear of a neighbour in one pass. With aircraft on their stop marks no bridge
  parked aside in 22 fillings of the apron (155 stands; largest, smallest and random types), so three test aircraft shifted
  off their marks are the only case checked.
- The identity gate guards against mistakes in a job, not against a hostile one.
