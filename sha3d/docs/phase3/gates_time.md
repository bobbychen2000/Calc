# Phase 3, package E: gate and time adapter, harness

State 2026-12-21: done, every acceptance criterion of design §7.2 (P3-E) measured. Nothing here runs in the app yet: the
traffic extension (package D) has to create and attach the adapter. Without it the page is the Phase 2 page.

Everything in this package is **inferred** (`src: 'inf'`): the jet-bridge make at Hongqiao is unknown (the rates are one
manufacturer's sell sheet), and no source describes ground handling there. The timing rules are design assumptions.

## What exists

| File | Role |
|---|---|
| `js/live/gate_sync.js` | the adapter: simulator events and stand states -> gate engine calls |
| `js/live/gate_system.js` (additive block "Phase 3 package E") | time source, `dockAt` / `undockAt` / `pushAt`, `setService`, `advance`, `resetTo`, the per-stand build with a ground-equipment (GSE) cache |
| `js/live/gates.js` | `gateTimes()` (measures the table), `gateWorld()` exported, DEBUG park refused while traffic runs, `SHA.qa.pavedVec` |
| `js/scene.js` | the gate engine is stepped with `gateSys.now()` |
| `data/sha_gate_times.json` / `.js` | the timing table (`window.SHA_GATE_TIMES`) |
| `tools/sim/build_gate_times.mjs`, `gl_stub.mjs` | build the table in node (the gate engine runs on a WebGL stub) |
| `tools/sim/test_gate_sync.mjs`, `jobs/gate_sync.mjs` | tests in node and in the page |
| `livetest.mjs` | harness switches for traffic, identity, synthetic overlay, METAR list |

```bash
node tools/sim/build_gate_times.mjs [--check]          # ~20 s; after any change to a file listed in the table's "inputs"
node tools/sim/test_gate_sync.mjs                      # ~1-2 min
SOFTGL=1 node livetest.mjs jobs/gate_sync.mjs          # ~3 min; RENDERS=0: checks only; HARNESS=1: the harness gates only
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
- `inputs_sha256_16` covers the files listed in `inputs`; the node test fails when it is stale.

## How the app uses the adapter (for D)

```js
const gs = createGateSync(app.scene.gateSys, null, { gateTimes: SHA_GATE_TIMES });  // createSim({..., standPose: gs.standPose})
const r = gs.attach(() => clock.now(Date.now()));   // {ok, check} or {ok: false, why} while a DEBUG ?park= aircraft is parked
gs.resetTo(t, sim.stateAt(t).stands);               // at start, on every backward jump and every forward jump > 120 s
gs.apply(sim.events(tPrev, t), t);                  // otherwise, once per frame, before the scene is drawn
gs.info(); gs.detach();                             // counters; back to Date.now() and the Phase 2 build
```

- **Time source.** While attached, `gateSys.now()` is the sim time in whole ms, and `js/scene.js` steps the engine with it.
  Detached, it is `Date.now()`. The first `attach` re-measures 5 stands x 2 types and warns on the console if they differ from
  the table (about 10 ms per entry). That is display only: the simulator always keeps the table.
- **Events** (`{t, kind, stand, mv, data: {typeKey, icao, freighter, pose, mode}}`). `dock` docks a contact stand; `onblock`
  occupies a remote stand (stairs, bus, equipment) and does nothing at a contact stand; `undock` retracts the bridges while the
  aircraft stays; `pushstart` releases the stand; `service` with `data.mode` sets `'turn'` or `'cold'`. Other kinds only count.
  **Only `pushstart` releases a stand**, so a departure without a push needs that event too. Events of one frame are applied in
  time order, and the engine's own timers are retired at their due times, so the frame rate does not change the result.
- **`resetTo`** takes the simulator's StandStates (Map, array or object). Exact with `tDock`, `tUndock`, `tPush` and `prev` (the
  last departed occupant; its hold on the neighbours' bridges can still run); without them it derives them from `since` and the
  table. Calls older than 20 min are applied without animation.
- **`setService(g, 'cold')`** removes the equipment, stairs and bus; the aircraft and docked bridges stay.
- 238A and 238 (likewise 259A and 259) share one set of bridges. If both are occupied the later aircraft gets them;
  `resetTo` counts it in `info().counts.conflicts`. The plan keeps such pairs apart.

![One turnaround at stand 233](gates_time_dock.png)
![Backward scrub and cold service](gates_time_scrub.png)

## Harness switches (`livetest.mjs`)

- Traffic is off unless `TRAFFIC=1` (`window.SHA_TRAFFIC_DEFAULT = false`), so the Phase 2 jobs run unedited.
- `/api/observed_elsewhere` answers "not available" unless `IDENTITY=1`, also in front of a real relay (`RELAY=`), and the
  relay's list of identity days is emptied. `IDENTITY=1` stops with exit code 2 unless `OUT` is under `sha3d/out/` or
  `sha3d/refs/cache/`, and always under a `docs/` directory; `shot()` applies the same rule to each file. `refs/` is never served
  (tested on the decoded path), and a refused run creates no directory.
- `MOCK_RELAY=1 MOCK_OVERLAY=1`: 8 fabricated, obviously fake identity records; refused for output under `docs/`.
- `MOCK_RELAY=1 MOCK_METAR_HOURS=26`: 52 half-hourly reports with receipt times; `MOCK_METAR_SHIFT=<ISO>:<wind>` turns the wind
  from then on.

## Measured (this container, 4 CPUs shared with other jobs, no GPU)

| Criterion (design §7.2) | Result |
|---|---|
| `test_gate_sync.mjs` passes | 26 / 26 |
| Table deterministic, 56 bridge stands x fitting types | two builds and `--check` byte-identical; 0 stands off |
| Undocked and clear before the push, every stand x type | 1,662 of 1,662; docked and retracted within 0.1 s of the table |
| `resetTo` = forward play at the same instant | 90 of 90 instants in a scripted 6 h day (109 turnarounds, 43 backward jumps); 24 of 24 with parked-bridge moves; irregular frames 90 of 90; no future timer |
| The comparison can fail | a reset without animation differs at 53 of 56 mid-animation instants |
| Boot check in the page | 24 of 24 sampled entries equal |
| `items()` on sim time; DEBUG park on `Date.now()`, refused with traffic | pass, node and page |
| `'cold'` removes equipment, stairs, bus | pass, node and page |
| Rebuild <= 30 ms per event, 130 occupied stands | **met typically, not by every build**: page p50 7-11 ms, p90 12-13 ms, 1-10 % of the builds of a run over 30 ms (worst 67 ms; the verifier's three runs: 1 of 83 builds each, worst 49 ms); node p50 5.6 ms, the best run max 21.2 ms, other runs up to 45 ms. CPUs shared with other agents |
| `SHA.qa.pavedVec` | exported; true on a stand node, false 3 km away |
| Harness gates | 13 cases as described above |
| Phase 2 jobs unchanged, clean console | `views` (13 renders: day, night, phone): no pixel differs by more than 24 of 255 from `docs/phase2/view_*.png`, mean <= 0.0013; `gates` fix3 and fix3low met, 57 masts from the stored file (not stale); `integration` snapshot, live, park clean; `markings`, `buildings`, `ui` smoke runs clean |

The rebuild test empties the equipment cache before every event, so each rebuild does the full work. It repeats an identical run
until one stays under 30 ms, because other processes only add time. The per-stand build draws the same picture as the
Phase 2 full build (0 pixels differ, stands 233 and 404). A laptop with a GPU and a phone were **not** measured.

A trial with the scheduler while it was still in progress (public plan of 12 Nov, 3 h, 682 events) gave the same engine state
from `apply` and `resetTo` at 18 of 18 instants, apart from leftover fields of departed aircraft, which draw nothing.

## Limits

- **A long jump is not free.** At 130 occupied stands in the page: `resetTo` 105-200 ms, first build 200-330 ms, then about 90
  frames in which the equipment appears stand by stand. A time slider should call `resetTo` when the drag pauses, not on
  every movement.
- At the 93 stand x type entries without a fitting bridge the aircraft gets neither bridge nor stairs.
- Equipment keeps clear of the aircraft at the stands, not of taxiing ones. Stairs and bus stay until the push starts.
- The amber beacon of a moving bridge flashes on frame time, not sim time.
- `resetTo` settles bridges that must park clear of a neighbour in one pass. With aircraft on their stop marks no bridge
  parked aside in 22 fillings of the apron (155 stands; largest, smallest and random types), so three test aircraft shifted
  off their marks are the only case checked.
- The identity gate compares exact request paths; it guards against mistakes in a job, not against a hostile one.
