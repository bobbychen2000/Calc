# Phase 3 P3-B: routing and kinematics

Package P3-B of `docs/phase3/design.md` (§4.1-§4.6, §5, §7.1, §7.2): taxi routes and the motion of every simulated aircraft.
Built 2026-11-27; seven fix rounds since (short summaries at the end; the full texts of rounds 1-3 are in git at commit
10616cf, and the scratch evidence they cite under `out/` was not kept). Sections 0-8 describe the **current state**
(round 7, 2026-12-22). Everything here is **inferred** (`src: 'inf'`) except the taxi graph, the stands and the runway data
it reads, which keep their own labels; airfield rules come from "AIP (mirror)" short facts carried in
`data/sha_taxigraph.json` `rules.facts` / `routing.turns` and `data/sha_airport.json` `aip_facts`. No per-flight data is used
or stored. No FAA constants and no SFO airfield values; aircraft-type priors taken from sfo3d are cited and labelled inf.

| File (sha3d/) | What |
|---|---|
| `js/sim/router.js` | edge-based taxi router, lane rules, pushes (option A included), end-arounds, exits, holds, blocks, table variants (F4552, without C, without D), route assembly |
| `js/sim/path.js` | integer fillet geometry (route-level fillets, bounded corner merging, vertex stations by projection, turn profile), deterministic arctangent, display evaluation |
| `js/sim/perf.js` | performance table per ICAO type (integers) |
| `js/sim/traj.js` | push, taxi, approach, landing roll, line-up, take-off, climb-out trajectories; exit model; poses (one rigid body: main gear on an averaged centreline, no slip, nose gear ahead of it on its axis); speed caps for lateral acceleration, yaw and nose-wheel rate from the deterministic gear follower |
| `js/sim/bodies.js` | aircraft planforms as bodies (forked from sfo3d@e3218d6 `js/live/ground.js`, degrees, no `antOf`; since round 6 the wing starts at the fuselage side, as the model draws it) |
| `tools/sim/build_routes.mjs` | builds `data/sha_routes.json` / `.js` and `data/SOURCES_routes.json` |
| `tools/sim/test_router.mjs`, `tools/sim/test_traj.mjs` | the acceptance tests (63 and 44 checks; both run in worker threads, at most 3 heavy processes) |
| `data/sha_routes.json` / `.js` (`window.SHA_ROUTES`), `data/SOURCES_routes.json` | the route table (500.7 KiB) and its sources |
| `docs/phase3/movement_{routes,rot,profiles}.png` | three aggregate figures (`movement_rot.png` re-made in fix round 2; `movement_routes.png` and `movement_profiles.png` from the round-3 code; not re-made since: round 6 changes the departures of 11 stands, and the speeds in turns) |

```bash
node tools/sim/build_routes.mjs            # -> data/sha_routes.json/.js + data/SOURCES_routes.json (about 15 s)
node tools/sim/test_router.mjs [--quick]   # 63 checks, 3-6 min (--quick skips the all-route pavement scan)
node tools/sim/test_traj.mjs               # 44 checks, 25-110 s (every published pose point on a 0.1 s grid)
```
`build_routes.mjs` keeps the committed `local_check` of `SOURCES_routes.json` when the local NOTAM extraction is absent.

---

## 0. Result in brief

| Acceptance (design §7.2, P3-B; re-measured after round 6) | Measured | Status |
|---|---|---|
| 164 / 164 × 4 departure and arrival ends; option A for the 14 by rule, same runs as `optA_push.mjs` or shorter | departures 656 / 656, arrivals 656 / 656 (an exit on the stand side); option A: the 14 one-way stands found by rule, 14 same runs, 0 shorter, 0 other | pass |
| 0 runway-link use outside line-up; 0 off-list crossings; 0 foreign lead-ins; 0 turns > 100° | 0 / 0 / 0 / 0 over 6,740 routes (306,751 graph transitions; max 100.0°, p99 41.3°). **Driven path** (fix round 1, V3): 0 arcs > 100° and 0 heading changes > 100° within 40 m over every served route (2,996 checked in `test_router`). **Driven push path** (fix round 2, M2): 0 of 984 pushes (max arc 97.9°, max 40 m window 98.3°) | pass |
| Option A pushes: swept planform and every gear point on pavement, class reference | 14 stands × 4 ends: 0 of 37,416 gear samples, 0 of 162,136 outline samples off | pass |
| End-around ≥ 90 % of span < 36 m west-side arrivals; never ≥ 65 m; 36-65 m via H2 / H6 | 372 / 372 = 100 %; 0 / 20; 352 / 352 via H2 / H6 | pass |
| Route table deterministic (md5 twice), ≤ 0.6 MB, with the F4552 variant | md5 `6348b5fdc2bd2659f7da121b640d85da` twice; 512,752 B = 500.7 KiB; F4552 variant 828 routes, 0 using a closed link | pass |
| Second ways without taxiway C / D from the table (round 6) = live routing with those links closed | C and D each: 0 of 3,152 link sequences differ (every stand, the ends, entries and exits of the table), 0 of 384 whole routes, 0 using a closed link | pass |
| Start-up pose clear of aircraft parked on other stands (round 6; class reference aircraft, every stand × end) | fuselage axes ≥ 14 m: 0 of 656 closer, smallest 18.8 m; drawn outlines ≥ 4.5 m, wide-bodies 7.5 m: 0 of 656 closer (pairs of stands built closer excepted) | pass |
| Baked integer geometry = float path length within 1 cm per piece | 0 of 736,287 pieces > 1 cm (max 0.500 cm); integer geometry rebuilt at run time from the stored link sequences (§6, D1); vertex stations, blocks, boxes, holds and push end where the path is (round 1); every metre of every route inside some block, resources from the geometry (round 2) | pass (with deviation D1) |
| No planned stop with the tail inside a runway's far holding position (V3-1) | 0 of 8,628 runway no-stop blocks / end boxes on 7,700 routes (all variants and span classes) whose first plannable stop leaves the tail of the class's longest type inside the far end (tail-clear markers, D20); no hold inside a runway block or marker; queue room behind every such hold ≥ the class's longest type | pass |
| `test_traj`: trajectories within the §4.4 limits | 0 violations of accelerations, speeds (piece caps, turn zones, main-gear zones), R ≥ R_min, push limits; every published pose point against its own speed (`ref` at `gs`, x / z at `noseGs`, `main` at `mainGs`): 0 steps > v dt + 0.1 m in 5.0 M windows of 1 s and of 0.5 s each, and with the window's end speeds only for `ref`; displayed main-gear lateral acceleration ≤ the piece's a_lat + 1 % (max 1.005 × a_lat; 1.0 m/s², 1.5 on rapid exits); yaw ≤ 13.3°/s; joins ≤ 0.09 m / 0.3°, height, attitude and configuration equal (round 5); line-up ≤ 60 s (max 31 s) | pass |
| Steering without steps (round 6), push and taxi at 0.1 s, 164 stands × 4 ends each way | yaw rate changes by at most 0.85°/s from one 0.1 s to the next (limit 1.5); nose wheel over 20°/s in 40 of 4.37 M steps, max 23.2°/s (limit 25; 99.99 % ≤ 20); its angle differs by ≤ 0.8° at every join, the start of the taxi included; averaged track over 0.5 m from the track without the average in 5 of 1.61 M samples, max 0.61 m | pass |
| Pose is one rigid body (round 4): x, z, hdg, main, tip agree to 1 cm in every phase | 0 of 5.52 M poses off (push 1.29 M, taxi 3.72 M, runway and air 0.51 M; largest error below 1 nm) | pass |
| Heights and attitude (round 5): wheels on the drawn ground; sfo3d's attitude rates; stand poses = the parked pose | 0 of 5.11 M ground poses off the ground (max 0 mm); pitch ≤ 3.0°/s, gear 7 s, flaps 12 s, spoilers 1.5 s, vertical acceleration ≤ 3.1 m/s² outside the touchdown in 76 type × end movements each way; first push and last arrival pose within 1 mm of the parked pose (nose, main gear, tail) at 164 stands × 4 ends | pass |
| Take-off roll ≤ TORA − 400 m | 0 of 98 type × end × entry cases; smallest margin beyond the 400 m: 294 m; a wide-body is never lined up at H2 / H6 (C4) | pass |
| ROT (round 3, D24: lead decision, inf, reversible by the owner): touchdown → tail clear ≤ 50 s (AIP (mirror) AD 2.20 2.1.4.2) for ≥ 90 % of the nominal **narrow-body** type × chosen-exit cases on **18L/36R** | **92.5 %** of 80 (p50 48.5 s, p90 49.6, max 56.3) (round 7) | pass |
| Speed after touchdown never rises by more than 0.5 m/s before taxi speed (12 m/s) (round 7) | 0 of 656 landings (164 stands × 4 ends), largest rise 0.10 m/s; with the caps of round 6 276 of them rise, by up to 8.7 m/s (the planted fault) | pass |
| Climb-out and approach (round 7) | the climb angle changes no time, station or speed (57 of 57 cases); no level flight before the fade; 1.8-3.4° nose up on the glide path | pass |
| ROT report rows (not tuned): narrow-bodies on 18R/36L; wide-bodies; the design §5 "≤ 70 s for all" | 18R/36L narrow-bodies 91.7 % of 48 (max 68.5 s); wide-bodies 18L/36R 12.1 % of 33 (max 76.0 s), 18R/36L 0 % of 28 (max 75.8 s); all cases with the ±60 m spread: max 76.9 s, 60 of 564 over 70 s (east runway 4 of 335) | report |
| Glide path 3.0° ± 0.1° | 3.000° (6,392 samples, 12 km to the flare) | pass |
| No transcendental call on the commit path | 0 calls in 96 table route builds + 4 stands of live routing, every trajectory builder (the gear follower and its main-gear caps included), the exit model, `timeAtS` / `sAt`; 0 `**` operators | pass |

The design's ROT rows are replaced by the narrow-body target and report rows (D24, §7). Everything else passes.
Cost: §7.

---

## 1. What was built

### 1.1 Interfaces (design §7.1: all frozen names kept, fields added)

```js
import { makeRouter, closedLinksFor, END_IDS } from './js/sim/router.js';
import { perfOf } from './js/sim/perf.js';
import * as TJ from './js/sim/traj.js';

TJ.initTraj(SHA_ROUTES);                                   // runway-end geometry (integer cm) from the route table
const router = makeRouter(SHA_TAXIGRAPH, { table: SHA_ROUTES, stands: SHA_STANDS, closedLinks: null, crossOnly: null });
const P = perfOf('A320');

// departure: push (tail first) + 90 s start-up, taxi from the push end to the line-up point, take-off roll and climb-out
const dep = router.departure('233', '36L', { entry: 'full' /* or 'H6' / 'H2' */, spanCm: P.spanCm });
const push = TJ.pushTraj(dep, P, tOffBlock);               // marks.pushEndMs; ends after the start-up hold
const taxi = TJ.groundTraj(dep, P, push.t1, { stops: [{ sCm, untilMs }] });   // stops = block waits from C1
const to   = TJ.takeoffTraj('36L', dep.lineup, P, tRoll);  // marks.liftoffMs, rollCm, extentMs, fadeMs, rollOk

// arrival: exit choice (seeded u), approach, landing roll, taxi-in
const ch = TJ.chooseExit(router, '36R', '233', P, u, { tdOffsetCm });          // {exit, why, route, rotMs, ...}
const app = TJ.approachTraj('36R', P, tTd, { tdOffsetCm });                   // marks.thresholdMs, tdSCm, extentMs
const land = TJ.landingTraj('36R', P, tTd, { route: ch.route, tdSCm: app.marks.tdSCm });
const tin = TJ.groundTraj(ch.route, P, land.t1, { vStart: land.marks.vExitCms });
const rot = TJ.rotMs(land, tin);                           // touchdown -> tail clear of the runway-holding position
const pose = TJ.evalTraj(tin, t, {});                      // display only (floats): draw the body at x, z (nose-gear contact) and hdg
```

- `makeRouter(G, {table, closedLinks, stands, crossOnly, live, slim, runwayEnds})` -> `{departure(stand, end, {entry, spanCm, geom}),
  arrival(exitId, stand, {spanCm, geom}), arrivalWay(exitId, stand, {spanCm, geom}), exits(end, all), optionA(stand), standSide, westOfWest, clsOf, info(),
  clearCache()}`. Always pass `stands`: they give the stand headings of the parked pose (`route.standDir`,
  round 5), and live departures need them to keep the push clear of aircraft parked on other stands (`ROUTER.pushClearCm`, §2.2). A live router without
  `stands` answers 30 of 656 departures (stands 305, 310, 329, 331, 332, 334, 336, 337 and 607) with pushes that end on or beside a parked aircraft; the
  table has the rule built in. `live: true` ignores the table.
  `exits(end)` returns the ranked rapid exits (rank 1-2 per side), `exits(end, true)` adds rank 3 and the far-end
  connectors (`kind: 'end'`, rank 9). `info()` says whether the table or live routing is in use (+ `turnRule`: routes
  checked / re-routed / kept by the path-level turn rule; since round 2 also `pushBanned` / `pushKept`). `slim: true` (for C1)
  drops the assembly inputs (`verts`, `vS`, the paths' vertex stations) from served routes. Round 2: `runwayEnds` (traj.js
  `runwayGeom(airport)`) gives `lineup.toraCm` / `toraLeftCm` with `live: true` (C2); `departure(..., {entry: 'H2' | 'H6',
  spanCm >= 3600})` is served at full length with `route.entryAsked` and `route.entryNote` (C4). Round 3: `departure(...)` /
  `arrival(...)` take `opts.tailCm` (a type's own nose-gear -> tail distance for the tail-clear markers; default the span
  class's largest, `ROUTER.foot.tailCm`). Round 6: `arrivalWay(...)` -> `{kind, stand, end, exitId, lenCm, path, zones, standDir}`, the way
  without blocks and holds (what `chooseExit` needs to compare exits; the full route is built from it when it is asked for). Routers on
  one graph object share everything that does not depend on their closures, so a second router costs nothing until it is asked for a
  route. A closure set equal to a table variant's (`F4552`, `C`, `D`) is served from the table, with `route.variant` = its name;
  `closedLinks` of `C` / `D` are the graph's links with that `ref`.
- **Route** (frozen fields + additions): `kind, stand, end, exitId, links: [[linkId, fromNode]], lenCm, pieces: [{kind:
  'line' | 'arc', lenCm, rCm, vmaxCms, linkId, + s0Cm, turn, tag, g}], blocks: [{id, s0Cm, s1Cm, noStop, + kind, node |
  link, dir, twoWay, start, crossing, landing, end}], push: {lenCm, optionA: {run, node, swing, turnDeg, record} | null, +
  pieces, path, verts, nLinks, node, swing, swingVirtual, tailHdg, run, fallback, resources}, holds: [{sCm, node, kind:
  'rwyhold' | 'lineup' | 'leadin' | 'endbox', + runway, ref, dwellMs, end, src}], crossings: [{runway, node, sCm, nearEnd,
  + ref, alongCm, sInCm, sOutCm, holdSrc}], lineup: {node, sCm, + rwySCm, entrySCm, holdSCm, toraCm, toraLeftCm}`; added
  `entry, cls, geom, path, vS, verts, zones, exit, vacate, endAround, src, variant`; fix round 1 added `route.turn = {maxArcDeg,
  maxWinDeg, ok, winS0Cm}` (the driven path's largest arc and 40 m heading change), link blocks of the swing branch
  (`swing: true`), lane blocks from the pieces, and a non-enumerable `route.lineup.route` back-reference (no JSON cycle).
  Fix round 2 added: `route.gapFill` (stretches filled by a geometric block, 0 everywhere), `route.geoBoxes` (junction
  boxes of nodes beside the path that are not route vertices, `geo: true`); block flags `behind` (a
  block from s = 0 under the start-up fuselage, to the end of the taxi's near stretch, often `[0, 0]`: held from the taxi
  start until the tail has passed that station),
  `geo` (gap fill), `geoOnly` (a lane block found by geometry only), `held` (a lane the push held, continued from s = 0);
  `push.chain` ([[linkId, fromNode]]: X and its straight-ahead continuations, real link ids), `push.onGraph`, `push.turn =
  {maxArcDeg, maxWinDeg, ok}` (the driven push path), `push.startFoot = {blocks, boxes, lanes, tailCm}` (the start-up
  fuselage's footprint); arrivals `exit.oppositeSide`, `exit.reCross` (`{node, ref, sCm, vacateFrom}` when the route
  re-crosses the runway it landed on).
  Fix round 3 (V3-1) added: block kind `clear`, the **tail-clear marker** `{id: 'clr:<runway>:<crossing node>' |
  'clr:<runway>:vacate' | 'clr:endbox:<end>', kind: 'clear', of: <the runway block / end box id>, s0Cm: its start, s1Cm: its far
  end + tailCm, noStop: true, tailClear: true, res: false, tailCm}` - a no-stop stretch, **not a resource** (C1 reserves
  nothing for it); on every runway no-stop block (`crossing`, `landing`) and end box `tailClearCm` (the nose station from which
  a stop may be planned) and `tailCm`; on crossing blocks `node`; `route.tailCm`; `route.vacate.tailClearCm`; pieces
  `aLatCms2` (the a_lat of the piece: 100, or 150 on rapid exits and the runway lead; 125 before round 7).
  Round 5 added `route.standDir` = [x, z], the unit vector of the stand heading (null when `makeRouter` got no `stands`: the
  aircraft then parks along its lead-in instead).
- **Traj** = `{t0, t1, segs: [{t0, t1, s0Cm, v0Cms, aCms2, kind, + s1Cm, v1Cms}], route, phases: [[t, phase]], + kind,
  role, dir, perf, path | rwy, marks, warn}` (`route` is present on every kind since fix round 1: the route, or null for
  an approach / landing / take-off built without one; pass `opts.route`). **pose** = `{x, y, z, hdg, pitch, roll, gs, vs,
  ground, gear, flaps, spoilers, phase, + nose, ref, main, tip, noseGs, mainGs, mainChord, steerDeg, steer, t}`.
- **What the pose means (fix round 4, lead decision; the design's frozen triple).** `x, z, hdg` are **one rigid body, the
  displayed aircraft**: x, z = the displayed nose-gear contact (`nose` = [x, z]), `hdg` = its body axis, `main` = the main-gear
  centre exactly one wheelbase behind on that axis, `tip` = the nose tip ahead on it - in every phase, push, runway and air
  included. `ref` = [x, z] of the centreline reference point, the nose-gear station s of the commit path; it equals [x, z]
  except in and near taxi corners, where the displayed nose gear is steered up to 10 m outward. Speeds: `gs` = the speed of `ref` and
  the label speed; `noseGs` / `mainGs` = the speeds of the displayed nose and main gear (up to 1.57 / 1.09 × gs in tight
  corners). `y` = height of the main-gear contact: on the ground `geo.js` `groundY` at the main gear in every
  phase (round 5), in the air the vertical path above it; `pitch` / `roll` turn the body about the main gear (x, z, main and tip
  are the level body's). Attitude and configuration: §3.3. `steer` = nose-wheel angle against the body axis, + to the right, and `steerDeg` its size.
  `mainChord` = round 0's chord model (comparison only). (Rounds 2-3 had
  the centreline point or a mix in x / z; round 3's `nosePath` is now `ref`.)
- Extra exports: `router.js` `ROUTER, END_IDS, runwayOfEnd, graphFingerprint, closedLinksFor, simplify`; `path.js` `PATH,
  atanDet, atan2Det, angleDet, hdgDet, buildPath, projectOnPieces, turnProfile, pieceAt, pointAt, floatLen`; `perf.js`
  `PERF, WAKE, NM_CM, kt2cms`; `traj.js` `TRAJ, FOLLOW, runwayGeom, initTraj, isqrt, arrivalEntryCms, pushTraj, landingTraj,
  flareOverrunCm, wheelAimSCm, touchdownSCm, sAt, timeAtS, vAt, phaseAt, chooseExit, rotMs, gearFollower (`opts.model`
  'over' | 'raw' = without the average | 'tractrix'), pushFollower, followAt, noseAt, bodyAt (round 6), turnZones (round 2), mainGearZones,
  followRatio (round 3), _internal`
  (tests only); `path.js` also `arcPointDet` (round 2), `sinCosDet, pointAtDet` (round 3: deterministic sine / cosine and
  point evaluation for the gear follower on the commit path); `bodies.js`
  `samples, inside, bodyOf,
  bodyFromNoseGear, overlaps, fusIn, clearance, gearOf, sweptSamples`.

All modules are pure ES modules (node 22 and the browser): no DOM, no module-scope `window.*`; the data are passed in.
Headings at the interfaces are degrees true (`js/geo.js` `hdgVec`).

### 1.2 Reference point and conventions

- `s` is the **nose-gear station** along the filleted centreline (the stand stop node is the nose-wheel stop, CLAUDE.md
  "Conventions"). A departure route starts at the push end (s = 0) and ends at the line-up point; the push has its own
  path (`route.push.path`, s = 0 at the stand node, tail first). An arrival route starts on the runway centreline 50 m
  before the exit node and ends at the stand node.
- **Gear model.** The main gear cannot slip sideways: it always moves along the aircraft's axis.
  - *Taxi*: judgemental oversteering. The displayed nose gear is steered outward in corners so that the main gear follows the
    centreline: with O = main gear + wb x its direction of motion, N(s) = P(s) + w (O(s) - P(s)) (P = centreline point, wb =
    wheelbase; w = 1: the main gear is exactly on its line). w < 1 only where the nose would be more than 10 m off the
    centreline, on fillets below 20 m (0 below 10 m), over a departure's first wheelbase + 50 m (the main gear is where the push
    left it) and in the arrival's stand zone; there the main gear is the tractrix of N.
  - *Smooth steering (round 6)*: the line the main gear follows is not the centreline itself (straight lines and arcs without
    transition curves: at every arc end the yaw rate and the nose wheel would jump) but its **moving average over ±L**, the exact
    integral over the pieces. The body axis is the direction of that line, so there is still no slip. L is half the wheelbase
    (5.5-15.6 m), less where the line would lie more than 40 cm from the centreline (tight arcs), changes by at most 0.15 m per metre and
    does not reach past a departure's line-up point. L and w are cubic B-splines along the route (control values every 10 m / 5 m), so the
    curvature of the main gear's way and the nose-wheel angle are continuous. On straights longer than 2 L nothing changes.
  - *Push*: the time reverse. The nose gear (the tug) is on the push path; the main gear follows it backwards from the push end. There the aircraft
    stands straight in the direction of the push path (round 6), which is the pose the router checks, and the taxi begins in that direction. Before, the main
    gear stood on the push path one wheelbase further on: where the lane bends there, the body was turned off it (over 5° on 54 of 656 departures, 50°
    for a B77W from 313) and swung back as the taxi began.
  - *Stand*: over the last / first 2.5 wheelbases + 10 m the main gear is blended onto the lead-in, which is turned onto the stand
    heading (`route.standDir`), so the pose at the stand is the gate engine's parked pose: nose gear on the node, stand heading (D11). *Take-off roll*: the main gear closes in on the centreline from the line-up pose.
- **The follower** (`gearFollower(route, wb)`, cached per route and wheelbase) computes the taxi's main gear; `bodyAt(f, s)` gives the
  whole body at a station: `{x, z}` main gear (cm), `{fx, fz}` axis, `{nx, nz}` nose gear, `r` / `rn` speed of main / nose gear per speed
  of s, `k` tangent of the nose-wheel angle (one reused object). It is deterministic (+ - x / sqrt and the sine / cosine of `path.js`)
  because `groundTraj` and the scheduler's outlines use it. `followAt` / `noseAt` read the same body: **what the scheduler checks is what is
  drawn** (D25). Where w = 1 the body is evaluated in closed form; elsewhere the tractrix is solved in steps of 0.5 m and read through a
  quadratic B-spline (against steps of 6 cm: 2.4 mm). `f.AI[i]` = 1: over interval i the body only moves along its axis on the
  centreline; `f.padCm` = the largest L.
  `{model: 'raw'}` = the same law without the average, `{model: 'tractrix'}` = round 1's model (nose gear on the centreline), for comparison.
- Runway trajectories use the runway axis: s = cm from the physical runway end of that direction (negative on final),
  the **nose-gear** station like everything else; the glide path, flare and touchdown are defined for the **main gear**
  (`approachTraj` segments = main-gear stations + wheelbase; `marks.tdSCm` = main-gear touchdown station; V9).
- Segment boundaries are integers (ms, cm, cm/s). Inside a segment the position is the quadratic through (t0, s0) and
  (t1, s1) with the start speed v0; since fix round 1 its end speed is v1Cms within 1 cm/s and `aCms2` its acceleration
  within 0.5 cm/s² (V7); accelerating legs are cut into ≤ 4 s and cruises into ≤ 10 s segments, so integrating the
  frozen fields (t0, s0Cm, v0Cms, aCms2) ends within 14 cm of s1Cm. `sAt` / `timeAtS` / `vAt` remain the exact evaluation.

### 1.3 Route table (`data/sha_routes.json`, `window.SHA_ROUTES`)

`{v, what, licence, attribution, generator, src, src_note, inputs_sha256_16, graph_fp, params, stands, exits, optionA,
runwayEnds, variants, groups, counts, format}`:
- `groups["dep|<end>|<entry>|<variant>"]` and `groups["arr|<end>:<exit>|<n|w|x>|<variant>"]` = `{rev, t: [linkId,
  parent, ...], leaf: [per stand: trie node | -1 not stored (use the base / class n entry) | -2 no route], lenN, lenW,
  (dep) pn, sw, td}`: the link sequences as a trie (departures stored reversed so that routes to one end share their
  runway-side tails), the route lengths of the narrow and the wide geometry (verification; not in the `C` / `D` groups), and per departure the
  pushed links (push link + tail-first run), the swing link and the push-turn angle.
- Span classes for arrivals: `n` < 36 m, `w` 36-65 m, `x` ≥ 65 m; `w` / `x` entries are stored only where they differ
  from `n` and the stand's `span_max` admits them.
- `runwayEnds`: per end the integer geometry (end point, unit direction, length, threshold and PAPI aim stations,
  TORA / TODA / ASDA / LDA, intersection entries, profile, extent distances). `exits`: the ranked exit list. `optionA`:
  the 14 option A records. `variants.F4552`: the closed link ids, window, `crossOnly` and the target record (§2.6).
- **Second ways (round 6).** `variants.C` / `variants.D` = `{closedLinks: the links of taxiway C / D, exact: true, note}` with groups for
  every departure end and entry and for the arrivals of the rank 1-2 exits (classes n and w): what the router answers with those links
  closed. A leaf of -1 = the same as the base route, -2 = no way, -3 = not stored (routed live, the same answer). A router whose
  closure set is exactly one of these takes its answers from the table; `exact` means that every answer equals live routing, not only
  the ones that differ from the base.
- 130 groups (62 + 68 of the second ways), 36,993 trie nodes (22,299 + 14,694); 984 departures (164 × 4 full length + 164 × 2 intersection
  entries), 2,756 arrivals and 2,844 second ways; 0 null routes in the base variant. 512,752 B; 339,518 B before the second ways (+51 %).
- `graph_fp` is an FNV-1a fingerprint of the routable part of the taxi graph; the router uses the table only when the
  graph's fingerprint matches and the closure set is the base or a known variant, otherwise it routes live with the same
  code (3-4 ms per route in a warm process; round 5: 20-27 ms).

---

## 2. Routing (`router.js`)

### 2.1 Search
Dijkstra over states (link, exit node), integer cm costs, a binary heap with a deterministic tie-break on the state key.
Transitions only from the committed `turns` table (≤ 90° + 10°, one-way, crossings on the list). Use rules: runway links
never (the line-up and the arrival's runway lead are runway-centreline pieces added by assembly, not taxi links);
`status: construction` skipped; a stand's own lead-in only for that stand; push links only as the first leg;
arrival-only (Y1-Y3) / departure-only (M1-M6, L11-L17) per role; `span_max` per link (arrivals only: one search per stand serves every departing type). One search per stand serves all
four take-off ends (multi-goal); arrivals one search per exit × span class.

Costs: length; + 5 km per 18R/36L crossing for arrivals from the east runway with span < 36 m (end-around preference);
+ 10 km for an end-around at 36-65 m ("limited"); wide-bodies (≥ 36 m) cross 18R/36L free only at H2 (landing 18L) /
H6 (landing 36R); a pushed metre costs 3 taxied metres. Departures cross 18L/36R at H1 / H4 / H7 only (taxigraph list):
142 of 328 departures to 18R/36L cross it, all at one crossing.

### 2.2 Pushes and option A
Design §4.3 pushed along the reversed lead-in and then "turned the tail onto the lane". At the OSM lead-in forks that
produced impossible starts (the forward taxi beginning in the push direction; the first version had virtual swings on
532 of 656 departures, `out/phase3/B/push_ends.png`). So **every** push now has the option A structure: the push link,
then a tail-first run over 0-2 two-way apron lanes (≤ 60 m, motion turns ≤ 100°; a retry with up to 4 links / 150 m for
the few ends the short runs cannot reach), a push-turn (≤ 100°) that swings the tail into a branch X at the junction K,
and a forward start through K (≤ 100°). The push ends ≥ 2 m past the push-turn arc and far enough into X for a 20 m
fillet of the forward turn, and (fix round 1, V2) with no bend of the push path within one wheelbase past it, so both
gears are aligned when the taxi starts; 40 m of push path stay beyond the push end for the main gear.
- **Fix round 2 (H1): the push stays on the graph.** Beyond X's far node the push path follows the straight-ahead chain
  (`push.chain`: at each far node the link deflecting ≤ 45°, an apron lane or taxiway, never a lead-in, runway or
  arrival-only lane) up to 90 m from K, with the real link ids; a virtual straight only where the graph ends, and a push end
  on it (`push.onGraph` false) makes the router search another K / X (0 left). The alignment window is the class's largest
  wheelbase (n 19 m, w 33 m, x 32 m), bends under 10° do not count, it moves the push end at most 20 m, and a push end inside
  a gentle arc stays on the arc (round 1 moved it past every 0.2° digitising kink and to the end of any arc: on the real
  chain that made pushes up to 98 m past K).
- **Fix round 2 (M2): the driven push path keeps the turn rule.** Push paths merge two corners only into one < 100°
  (`pushMergeMaxCos`; a merged corner over a 29 m run lane had made 102-131° arcs), and a push whose driven path (stand ->
  push end) has an arc > 100° or turns > 100° within 40 m bans its candidate (run + swing) and the search is repeated
  (`depTurnFix`): base 80 candidates banned with the rule below (round 6), 0 kept; F4552 51 / 0. Push fillets ≥ 10.8 m (p01 14.4 m).
- **Clear of parked aircraft (round 6).** An aircraft stands at its push end for the 90 s of the start-up. So a push may not end where its
  fuselage axis would be within 14 m of the axis of a class reference aircraft parked on another stand (`pushClearCm`; exclusive stands
  excepted): such a candidate (run + swing) is banned and the search repeated; it is kept when nothing else is left (0 cases). Three pushes go 8 m
  further along the same way (`pushMoreCm`: 110, 323, 329; 303 stops 1 m earlier), because there no other candidate helps. This changes the departures of 9 stands to
  another push (305 and 310 to 18L / 18R; 329, 331, 332, 334, 336, 337 to all ends; 607 to 36R / 36L) and lengthens those of 110 and 323. Before,
  those pushes ended on or close to a parked aircraft:
  | push end, class reference aircraft | gap at the push end, before → now | push length |
  |---|---|---|
  | 607 beside 606 (A321 / A333), to 36R / 36L | 0 → 46.6 m (on the way ≥ 9.8 m) | 163 → 173 m |
  | 310 beside 312 (AJ27 / AJ27), to 18L / 18R | 1.8 → 5.1 m (nearest now 303) | 85 → 73 m, taxi + 106 m |
  | 329 beside 334, now 335 (A321 / AJ27) | 0 → 8.3 m | 87 → 98 m |
  | 323 beside 324 (AJ27 / AJ27) | 3.9 → 5.8 m | 61 → 69 m |
  | 110 beside 109 (B77W / B77W) | 4.2 → 9.0 m | 134 → 142 m |
  | 313 beside 305 (B77W / AJ27), to 36R / 36L | 4.6 → 23.3 m | 127 m; the body stands straight now (§1.2) |

  Every start-up pose keeps 4.5 m, wide-bodies 7.5 m, from class reference aircraft on the other stands (drawn outlines, tested; pairs of stands built
  closer excepted).
- **The taxi begins along the aircraft (round 6).** Where a push ends on an arc, the taxi path starts to the corner of that arc's two tangents. Before, it
  started along the chord, up to 25° off the aircraft's axis: the nose wheel had to turn that far on the spot (172 of 1,464 departures by more than 5°).
- Over all 656 departures (fix round 2; before the rule above): run 0 lanes 84, 1 lane 508, 2 lanes 52, 3-4 lanes 12 (the long retry); push
  length p10 / p50 / p90 / max 84 / 131 / 158 / 213 m (74 above 150 m; round 1: 84 / 137 / 174 / 238); push end past K
  p50 11.7 m, p90 25.4, max 46.0 (148 beyond X's far node, on the chain); chain 1-8 links; push-turn max 97°; motion turns in
  the run max 52.7°; 0 graph fallbacks.
- **Option A** (the 14 stands whose push end reaches no take-off end: 271 279 280 272 278 227 219 226 240A 240 225 218
  239 238A) is found by rule: the shortest run that reaches all four ends. Same runs as `optA_push.mjs` for 14 / 14, runs
  7.2-59.4 m, push-turns 3-67°, push lengths 116-194 m (median 158; the scratch: 134-191 m, median 149, with a 20 m
  push-turn radius; here 25 m, and the push end is placed for the forward fillet). `route.push.optionA` carries `{run,
  node, swing, turnDeg, record}` for those 14 only.
- `route.push.resources` (fix round 2, H1: from the geometry under the aircraft), for C1 to reserve for the push and the
  90 s start-up: the blocks of the push link and the run, the junction boxes along the run and at K, the chain's blocks up
  to the push end + tail, and every block (link within 4.5 m of the centreline), junction box (node within 15.5 m) and
  one-at-a-time lane (`lane:<ref>`, within 6.5 m) under the push sweep - the push path from the stand to the push end +
  the tail (the largest nose-gear -> tail distance of the class: n 40, w 71, x 69 m) - and under the straight start-up pose
  (nose gear -> tail along the push direction). p50 19, max 53 ids per departure; 230 of 656 departures hold a lane.
  `push.startFoot` lists the start-up pose's blocks, boxes and lanes; they are also route blocks from s = 0 (§2.5).

### 2.3 End-arounds and wide-body crossings
Arrivals from 18L/36R to stands west of 18R/36L: span < 36 m 372 / 372 on ROUTE-NORTH / ROUTE-SOUTH (south flow N 23,
S 163; north flow N 138, S 48: the shortest stays, as the design kept it); 36-65 m 352 / 352 cross at H2 / H6; ≥ 65 m 0 /
20 end-arounds. Every end-around carries an `endbox:<18R|36L>` block (noStop; 30-800 m beyond the 18R/36L end, ≤ 300 m
laterally) and an `endbox` hold 30 m before it (HP1-HP4 are not in the data: inferred holds). The box is 1,543 m of route: from
the hold to the tail clear of it 146-151 s without a stop, 152-157 s from a stop at the hold (A320 / A321 / AJ27, 1,116 routes),
longer than the gap between two departures at peak. A scheduler should therefore reserve only the part under the flight path (C1
does: within 75 m of the extended centreline).

### 2.4 Exits and entries
- Exits per landing end (m from the physical end; e/w = side, number = rank): 18L B4/w1 1,978, A3/e1 2,073, B5/w2
  2,337, A4/e2 2,407, B6/w3 2,737; 36R A2/e1 1,851, B3/w1 2,069, A1/e2 2,274, B2/w2 2,409, B1/w3 2,826; 18R B8/e1 1,942,
  C3/w1 1,942, C4/w2 2,296; 36L B7/e1 1,972, C2/w1 1,972, C1/w2 2,315; plus a far-end connector per side (rank 9, kind
  `end`, 3,079-3,338 m) as the last resort. The unnamed rapid links before the F4301 first exits are excluded (review
  L1). F4301 first exits vs the graph: +28, +83, +36, +19 m.
- Arrival route: 50 m runway lead before the exit node (room for the exit fillet), exit fillet with a_lat 1.5 m/s² (round 7),
  vacate = the first runway hold of the landing runway after the exit node (OSM [obs] or `hold_inf` 90 m), a 5 s stop
  before turning onto the lead-in (AIP (mirror) AD 2.20 3.2.2.2; at the junction box start when the box is no-stop), the
  last 15 m at ≤ 1 m/s.
- Departures: `entry` `'full'` (the full-length connector) or the intersection H2 (18R) / H6 (36L) (AIP (mirror) AD 2.20
  2.1.7; TORA 2,988 m measured from the intersection). Line-up = the arc onto the centreline + 35 m (≥ wheelbase + 2 m of
  every type); `lineup.toraLeftCm` = TORA left from the line-up point. Since round 2 the router serves span ≥ 36 m at full
  length even when an intersection is asked (`entryAsked`, `entryNote`; design §4.2: code C may use H2 / H6) (C4).
- Fix round 2 (L1): an arrival on an exit opposite the stand (`exit.oppositeSide`: only the exit model's last resort, e.g.
  18R/36L under F4552) that re-crosses the runway it landed on without reaching a holding position of that runway in
  between never leaves its strip: the vacate point is the far side of the re-crossing, the landing block runs to it, and no
  hold is placed on the strip (`exit.reCross`; 142 of 4,920 served arrival routes).

### 2.5 Assembly: pieces, blocks, holds
- Pieces from `path.js` (§3.1). Blocks: per link blocks of ≥ 60 m (`b:<link>:<k from a>`, `dir`, `twoWay`; the window
  comes from the stations of the link's own vertices, which since fix round 1 are where the path passes them, V1), the
  swing chain's blocks from the push end back to K on a departure (`swing: true`; round 2: every chain link with its real
  id, and the junction boxes at the chain's own nodes), junction boxes `j:<node>` = fillet region + 15 m (`noStop` when a
  taxiway touches the node; `start` for the box the route starts in), one-at-a-time lanes `lane:<ref>` (Y1-Y3, M1-M6,
  L15-L17), runway strips `rwy:<runway>` (crossings and the landing roll noStop; the line-up block not), `endbox:<end>`;
  since round 3 a tail-clear marker `clr:*` per runway no-stop block and end box (no-stop from the block's start to its far
  end + the class's nose-gear → tail distance; `res: false`, not a resource; D20). About 100 blocks per route. Block windows
  (nose in to tail out + 5 s) are C1's.
- **Lanes by geometry (fix round 2, H1).** A lane block covers the pieces whose in- or out-link carries the ref (V4) and
  every stretch where the nose gear comes within 3 m (+0.5 m chord tolerance) of the lane's centreline in any direction,
  when the stretch contains a sample within 37° of the lane's direction (entering and leaving at an angle included); a bare
  crossing of a lane's mouth (never along it) is not a lane block - it lies in the junction box (tested). A lane the push
  held continues from s = 0 when the taxi reaches it within 60 m (`held`).
- **Behind blocks (fix round 2, H1).** At the taxi start the fuselage lies behind s = 0 on the chain. Every block, box and
  lane of `push.startFoot` that the route does not already hold from s = 0 is a block from s = 0 (`behind: true`) to the
  end of the taxi's first stretch whose nose gear is still within the footprint tolerance of it (4.5 m of the link part,
  15.5 m of the node), `[0, 0]` when the taxi moves straight away from it: C1's window "nose in to tail out" makes it last
  from the taxi start until the tail has passed that station. (The first version had `[0, 0]` for all; the verifier's
  box check flagged 278 boxes whose node lies beside the taxi start, e.g. 275 → 18L `j:632` 4.3 m from s = 2 m; now
  `[0, 15.8 m]`.) 13,793 over the 1,640 departures of all variants and classes (p50 8 per base departure).
- **Junction boxes by geometry (fix round 2, H1, after the verifier re-run).** A junction node within 15.5 m of the nose
  path that is not one of the route's own vertices (a node of an adjacent or crossing link; an OSM junction the route's
  link passes without sharing it, e.g. 271 → 18L passes node 525 of the rapid exit B7 at 1.8 m) gets a box over each pass
  within 15.5 m (`geo: true`, `noStop` by the same taxiway rule), unless a box of that node already covers the pass or the
  pass is inside a runway block. Before this, 2,545 of 29,598 such passes on the base departures (622 within 4 m) had no
  box of their node; after it 0 of 97,896 passes within 15 m on departures and rank-1/2 arrivals.
- **Every metre inside some block (fix round 2, H1).** After assembly any stretch of [0, lenCm] outside every block of
  positive length would get the block of the nearest link (`geo: true`, `route.gapFill`); 0 stretches on 6,740 routes.
- Holds: `rwyhold` before every crossing (`sCm` = strip entry), `lineup` (departures, at the runway-holding position),
  `leadin` (arrivals, `dwellMs` 5000), `endbox`. A hold's `sCm` is the **nose gear** on the holding position: the nose tip of a
  stopped aircraft is 2-8 m past the line (`perf.noseGearCm`); a caller that wants the tip behind it stops at `sCm - noseGearCm`.
  A hold is a mandatory stop and overrides the no-stop flag of a junction box it lies in (§8). Crossings: `{runway, node,
  ref, sCm, sInCm, sOutCm, nearEnd, alongCm}`.

### 2.6 F4552 / F4551 variant
`tools/sim/build_routes.mjs` embeds a derived effect record of F4552/26 (window 2026-11-10T17:00Z to 2026-11-29T22:00Z,
daily 17:00-22:00Z; targets as taxiway names and "between" spans, no NOTAM text; short facts (OD3) from the eAIP NOTAM
Summary in force 2026-11-02 07:06Z, sources_sim.md §4.2) and the F4551 crossing restriction (18L/36R only via H4 / H7).
`closedLinksFor(G, targets)` maps it to 103 links (a "between" chain whose end refs share no node uses the nearest chain
node within 150 m). The variant is stored for the 18R / 36L ends only, for the routes that use a closed link or an
off-list crossing: 828 routes, 0 using a closed link; every departure to 18R / 36L keeps a route. 552 variant arrivals
have no route (leaving 18R/36L to the east means taxiway B, closed); there are no landings in the F4551 window anyway
(design §5 night row). The local `refs/cache` NOTAM extraction is only compared by taxiway names (counts in the log).

---

## 3. Kinematics (`path.js`, `perf.js`, `traj.js`)

### 3.1 Integer geometry
- Link interiors are simplified (Douglas-Peucker, 1 m) and the route's vertex chain is filleted **per route**: R =
  min(room, max(R_nom, R_tol)) with R_nom 45 m (narrow) / 55 m (wide geometry), R_tol the radius that cuts 1 m off the
  vertex, the room on each leg shared max-min fairly between neighbouring corners; corners whose room would leave less
  than 15 m are merged with their neighbour (kinks < 30° of either sign absorbed, combined deflection < 150°) - since fix
  round 1 only while every absorbed input vertex stays within 8 m of the merged corner's legs (cascaded merges had moved
  corners 60-140 m off the links, V1 / V3). Every input vertex gets the station of its own place on the path (`vS`: the
  arc midpoint, or its projection onto the pieces when merged, V1).
- Path-level turn rule (fix round 1, V3; router `ROUTER.pathTurn`): a route whose driven path has an arc of more than
  100° or turns more than 100° within any 40 m is searched again with the transitions in that stretch banned (a
  departure's forward start at K by its swing / first-link pair, since round 2 also the push candidate when the push path
  fails, M2), up to 8 times. Base table: 4,968 route checks, 162 re-routed (push rules of §2.2 included), 0 kept (F4552: 1,772 / 90 / 0); `route.turn`
  reports the measures, `route.push.turn` the push path's.
- All in integer cm with `+ − × ÷` and `Math.sqrt` only: tan(θ/2) = |u × v| / (|u||v| + u·v), arc angle from `atanDet`
  (argument reduction + Horner polynomial; correctly rounded basic operations give identical results in every engine),
  pieces `{kind, s0Cm, lenCm, rCm, turn, vmaxCms}`. `pointAt` (display) evaluates the same pieces with floats.
- Fillet radii over all routes: min 6.0 m, p01 18.2, p10 29.4 m; 163 arcs below the B77W fillet floor (13.5 m; 106 in
  round 1), 49 below the A321 floor (7.3 m; 0 in round 1): since round 2 a departure's first metres follow the push path's
  real chain back to K, whose piece starts are more and closer vertices; for the type that uses a route, 0 arcs below R_min
  and 18 between R_min and 1.6 R_min (`test_traj`), all at taxi starts (speed caps √(a_lat R) apply).

### 3.2 Speed profile
Forward / backward passes on integer speeds over the piece caps (link kind, √(a_lat R), zones, stops; since round 2 the
**turn zones**: an arc's cap holds until the main gear has left it, [s0, s0 + len + wheelbase], `turnZones`), legs with
ceil distances, a peak search per leg; legs shorter than 500 ms merged into a neighbour without raising any speed (two
legs merge only when the second accelerates no harder than the first - round 2: a short braking leg merged into a gentler
one had lifted 6.76 m/s over a 6.54 m/s cap - else the first leg's acceleration is carried over the short one; a cruise in
a speed valley is split between its neighbours at the lowered valley speed); each leg chained from the actual end speed of
the previous one, its duration the whole ms (within 3 of the exact one) that ends at the target speed within the caps
+ 2 % (V7); segments `{t0, t1, s0Cm, s1Cm, v0Cms, v1Cms, aCms2, kind}` with integer ms boundaries;
`timeAtS` uses τ = 2d / (b + √(b² + 4Ad)) (no cancellation). Stops `{sCm, dwellMs | untilMs}` are C1's block waits.
Arrival taxi starts at `arrivalEntryCms` (the highest speed from which the caps ahead can be met at −1.5 m/s², ≤ 25 m/s).
Fix round 3 (V3-2), round 6: the caps include the **main-gear zones** (`mainGearZones`: v ≤ √(a_lat / QW), v ≤ 20°/s / YW and v ≤ 18°/s /
nose-wheel turn per metre, per 1 m interval where that is below the piece / turn-zone cap; zones merged while their caps stay within 5 %), every speed
maximum of the plan is **held ≥ 1 s** (`holdPeaks`, `TRAJ.peakHoldMs`: a triangular peak puts up to 0.3 m more into a 1 s
step than its larger end speed × 1 s; the peak is lowered to the highest speed whose stretch is ≥ 1 s long, speeds only
lowered; in the built segments 29 % of the maxima are flat for less than 1 s because the whole-ms durations turn a planned
plateau into a drift of 1-2 cm/s - the 1 s step then exceeds its larger end speed × 1 s by at most 7 cm, limit 10 cm),
alternating with the short-leg merge until stable; in the chaining a planned plateau before a braking leg that is
entered below its speed stays at the actual speed, and when no whole-ms duration meets both the end speed and the
acceleration caps the caps win (the end speed then misses the target by at most one ms of quantization).

### 3.3 Push, approach, landing, take-off
- `pushTraj`: tail first at ≤ 1.2 m/s, ±0.3 m/s², then the 90 s start-up hold (`marks.pushEndMs`).
- `approachTraj`: straight-in from 12 km on the 3° PAPI path. The PAPI path is the **pilot's eye** path through the PAPI
  abeam point (`papi.inward_of_dthr_m`); the wheels fly `eyeToWheelCm` lower (door-1 sill + 0.9 m + main-gear-to-cockpit
  × sin 2.5°: 3.2-7.4 m), flare from 12 m to a 1 m/s sink. Nominal touchdown −9 to +69 m from the PAPI abeam point over
  the types; wheel height over the threshold 13.2-21.6 m (eye 24.8 / 20.6 m). Since fix round 1 (V9) these are the
  **displayed main gear's** values (the segments carry the nose station = main + wheelbase): measured from the poses,
  main-gear touchdown −8.9 to +69.4 m, main gear over the DTHR 13.0-21.6 m, no flare starting before the DTHR. The caller
  adds its seeded ±60 m (`tdOffsetCm`). Glide path measured 3.000°.
- `landingTraj` (two-phase): roll-out at 0.5 m/s² (idle reverse + drag), then braking at a_dec (2.0 narrow / 1.7 wide)
  timed to reach the turn-off speed (25 m/s, or the route's lower entry speed) at the route start 50 m before the exit
  node; null when the exit is too close for the type.
- `chooseExit(router, end, stand, perf, u, {tdOffsetCm})`: the stand's side; the first exit the deceleration reaches with
  the route's entry speed, else the second, seeded 70 / 30 by `u` when both are reachable (with u < 0.7 the second is not
  looked at: `why` = 'first (drawn, 70 %)', round 6); the second pick is replaced
  by the first when the second gives ROT > 50 s and the first ≤ 50 s (AIP (mirror) AD 2.20 2.1.4.2); fallbacks: a later
  rapid exit, then the far-end connector. Returns `{exit, why, needSCm, side, rotMs, route}`.
- `takeoffTraj(end, lineup, perf, tRoll)`: constant a_to to Vlof, rotate 3°/s to 8°, liftoff, climb at the angle of the
  type (§4.3) ±0.6° per movement (`opts.climbCdeg`, `climbCdegOf`), with +0.6 m/s² to 250 kt, straight on the runway heading; `marks.extentMs` at the extent edge, `fadeMs` 15 km beyond
  the far end. The climb angle builds up over 5 s (a parabola) and stays to the fade (round 7; before, everybody climbed at 7° and flew level
  at 3,000 ft). A320 on 36L: liftoff 38.6 s / 1,489 m; extent edge after 77 s at 516 m AGL; fade after 186 s at 2,624 m.
- `evalTraj(traj, t, out)` (display): the pose of §1.1 (one rigid body at x, z, hdg; `ref` the centreline point), y, pitch, roll 0,
  speeds (m/s), ground, gear, flaps, spoilers. Every value is a function of the trajectory and t, so scrubbing works in any order.
- **Heights** (round 5): the drawn ground is flat (`geo.js` `GROUND_Y` 2.5 m), so every phase stands on `groundY`; the AIP runway
  profile (2.0-2.7 m) stays in the table's `runwayEnds` but is not used for poses. If the scene ever gets a ground model
  (`setGroundModel`), taxi and runway poses follow it together.
- **Attitude and configuration** (round 5): sfo3d's `attitude()` rule (traffic.js:3129-3152) with its rates, as closed-form ramps of t
  [inf]. Approach: the attitude of the type (§4.3: 1.8-3.4° nose up; round 7), raised to 4.5° over the flare; gear down from 600 m over
  7 s; flaps by speed. Landing: pitch to 0 at 1.5°/s, spoilers out from 0.5 s to 2 s after touchdown; they go in over 1.5 s from
  40 kt or the vacate point on the taxi-in (never before the turn-off), the flaps over 12 s from the vacate point. Departure: flaps
  out from the taxi start at the 12 s rate; rotation at 3°/s to 8° at lift-off and on to 5° above the climb angle; gear in from 4 s after lift-off over
  7 s; flaps in from 205 kt.
- `noseAt(gearFollower(route, wb), route.path, s)` and `followAt(gearFollower(route, wb), s)` give the displayed nose and main gear
  without a trajectory (C2).
- `groundTraj` edge cases (fix round 4): a run of no length (`sEnd <= sStart`) is one 0 ms hold segment, so poses and marks work; a
  stop at `sStart` is held before moving off (it was ignored); a start inside a piece keeps that piece's speed cap (it was lost up
  to the next boundary); stops at or beyond `sEnd` are ignored. A move of less than 3 m from rest to rest (round 5) keeps its short
  legs: 10 cm take 1.5 s, 1 m 2.1 s (merged into one leg they had crept at 1 cm/s: 50 cm took 100 s).

---

## 4. Parameters (all `src: 'inf'` unless noted)

### 4.1 Router (`ROUTER`)
| Parameter | Value | Basis |
|---|---|---|
| `fullLengthCm` | 120 m | an entry within 120 m of the end counts as full length (H1, H7, T6, end connectors) |
| `intersection` | 18R: H2, 36L: H6 | AIP (mirror) AD 2.20 2.1.7 |
| `optA` | run ≤ 60 m, ≤ 2 lanes, turns ≤ 100°; retry ≤ 150 m / 4 links | design §4.1 (retry: this package) |
| `xPenCm`, `eaLimitedPenCm` | 5 km per 18R/36L crossing; 10 km for a 36-65 m end-around | design §4.1; AIP (mirror) AD 2.20 2.3.3 |
| `wideCrossFree` | 18L: H2, 36R: H6 | AIP (mirror) AD 2.20 2.3.3 ("mainly cross 18R (36L) via H2 (H6)") |
| `spanNarrowCm`, `spanEaMaxCm` | 36 m, 65 m | AIP (mirror) AD 2.20 2.3.3 |
| `exclusiveLanes` | Y1-Y3, M1-M6, L15-L17 | AIP (mirror) AD 2.20 3.1.5 (taxigraph rules.facts) |
| `endExitWithinCm` | 600 m | a far-end connector within 600 m of the end is the last-resort exit |
| `rollLeadCm` | 50 m | arrival route starts 50 m before the exit node (exit fillet room) |
| `lineupLeadCm`, `lineupAlignCm` | 150 m, 35 m | a centreline vertex 150 m down the runway for the line-up fillet; the route ends 35 m past the arc (≥ wheelbase + 2 m of every type) |
| `lineupTurnCos` | 45° | a line-up node's runway link must point within 45° of the take-off heading |
| `holdLatCm`, `holdSearchCm`, `holdSnapCm` | 90 m, 300 m, 15 m | taxigraph `hold_inf` rule; search window |
| `boxPadCm`, `blockMinCm` | 15 m, 60 m | design §4.5 |
| `endBox` | 30-800 m beyond the end, ≤ 300 m lateral, hold 30 m before | design §4.1 / §4.5 (box extent: this package) |
| `simplifyCm` | 1 m | OSM digitising jitter would cap turn speeds |
| `swingExtCm`, `pushTailRoomCm` | 90 m, 40 m | push path into the swing branch; main gear room beyond the push end |
| `pushWeight` | 3 | a pushed metre costs 3 taxied metres (1.2 against 7-12 m/s) |
| `pushEndPastArcCm`, `fwdTurnRCm` | 2 m, 20 m | push end past the push-turn arc; room for a 20 m forward fillet (≥ 1.6 R_min of every type) |
| `caps` (m/s) | taxiway 12 / wide 10, taxilane 7, lead-in 3, rapid exit 25, line-up 5, push 1.2; last 15 m ≤ 1 | design §4.4 |
| `leadinStopMs` | 5 s | AIP (mirror) AD 2.20 3.2.2.2 (`aip_facts.stop_before_leadin`); 5 s inf |
| `pushClearCm` (round 6) | 14 m between fuselage axes | inf: two half fuselages (A330 2.8 m, CRJ 1.4 m) + 4.5 m + the rest for wings and tailplanes; 10 m left 310 at 1.8 m from 312; up to 16 m nothing else changes. Only the start-up pose is judged; the scheduler checks the outlines on the way |
| `pushMoreCm` (round 6) | stands 110, 323, 329: + 8 m; 303: − 1 m | inf: measured, 4-6 m already give the class limit there; 303 stood 4.49 m from the aircraft on 301, now 4.85 m |
| `xPenWideCm` (fix round 1) | 20 km per 18R/36L crossing other than H2 (landing 18L) / H6 (landing 36R) for spans ≥ 36 m | AIP (mirror) AD 2.20 2.3.3; more than any detour along B (V10) |
| `pathTurn` (fix round 1) | arc and 40 m window ≤ 100°, ≤ 8 re-searches, ± 10 m around the stretch | AIP (mirror) AD 2.20 2.3.1 (90°) + the turns table's 10° digitising tolerance (V3) |
| `pushAlignCm` (fix round 1) | 33 m straight past the push end | the largest wheelbase (A35K 32.5 m): both gears aligned when the taxi starts (V2) |
| `pushResCm` (fix round 1) | 90 m | `push.resources` holds the swing branch's blocks within 90 m of K (V4); since round 2 superseded by the footprint below |
| `pushAlignCm` (fix round 2) | n 19 m, w 33 m, x 32 m | the class's largest wheelbase (js/aircraft/types.js): both gears aligned past the push end (was 33 m for all) |
| `pushAlignTh`, `pushAlignExtraCm` (fix round 2) | 10°, 20 m | bends below 10° (digitising curvature, gentle lane bends) do not break the alignment; the alignment moves the push end at most 20 m |
| `chainCos` (fix round 2) | 45° | the straight-ahead continuation of the swing chain beyond X's far node (an apron lane or taxiway; never a lead-in, runway or arrival-only lane) (H1) |
| `foot` (fix round 2) | links 4.5 m, lanes 6.5 m, junction nodes 15.5 m, 1 m samples, tail n 40 / w 71 / x 69 m | the footprint of the push sweep and the start-up pose: 4 / 6 / 15 m + 0.5 m chord tolerance; tail = largest nose-gear -> tail distance of the class (types.js); the 15.5 m node radius also places the geometric junction boxes along every route (H1) |
| `laneTolCm`, `laneCos`, `laneGapCm`, `laneHoldCm` (fix round 2) | 3.5 m, 37°, 3 m, 60 m | lanes by geometry on the route path; a pushed lane continues from s = 0 when reached within 60 m (H1) |
| `pushTurn`, `pushMergeMaxCos` (fix round 2) | 100° (arc, 40 m window); merges < 100° | the driven push path keeps the turn rule (M2) |
| `wideFullLength` (fix round 2) | true | span ≥ 36 m always lines up at full length (design §4.2) (C4) |
| `tailClear` (fix round 3) | kinds crossing, landing, endbox; tail = `foot.tailCm` (n 40 / w 71 / x 69 m, ≥ every perf.js type of the class: 39.7 / 70.8 / 68.5 m) or `opts.tailCm`, both rounded up to a whole metre (0-1 m of margin behind the line) | design §4.5 no-stop zones ("crossing hold → first block beyond the runway"); the holding position protects the strip only when the tail is past it (V3-1) |

### 4.2 Geometry (`PATH`)
| Parameter | Value | Basis |
|---|---|---|
| `rNomCm` | 45 m narrow / 55 m wide geometry | design §4.4 |
| `rPushCm` | 25 m (nose gear) | inf (`optA_push.mjs` used 20 m) |
| `rFloorCm` | 15 m | merge below; above the largest fillet floor 1.6 × 0.27 × wheelbase (B77W 13.5 m) |
| `cutTolCm` | 1 m | a small deflection may take the radius that cuts 1 m off the vertex |
| `mergeMaxCos`, `mergeKinkTan` | 150°, 30° | merged corners < 150°; neighbour kinks < 30° absorbed |
| `mergeDevCm` (fix round 1) | 8 m | a merge keeps every absorbed vertex within 8 m of the merged legs (4 m left 169 arcs < 15 m, 8 m 39; unbounded: 258 route nodes > 20 m off the path) |
| `aLatCms2`, `aLatRapidCms2` | 1.0, 1.5 m/s² | design §4.4; the RET design, 93 km/h on a 550 m radius, asks for 1.2 m/s² (ICAO, from memory, unverified), but the drawn exit arcs are tighter: 1.5 = 0.15 g keeps the 50 s target now that nobody speeds up behind the arc (D8, inf); since round 3 every piece carries its own `aLatCms2` (the main-gear caps use the piece under the main gear) |

### 4.3 Performance (`PERF`, `perfOf`)
| Parameter | Value | Basis |
|---|---|---|
| `aToCms2`, `aDecCms2` | 2.0 narrow-body / 1.7 wide-body (wake H / J) m/s² | design §4.2 / §4.4 |
| `taxiMaxCms` | 12 / 10 m/s (span < / ≥ 36 m) | design §4.4 |
| `taxiAccCms2`, `taxiDecCms2` | +1.0 / −1.5 m/s² | design §4.4, under sfo3d `ctlGround` caps (traffic.js:2795) |
| `pushCms`, `pushAccCms2`, `startupMs` | 1.2 m/s, 0.3 m/s², 90 s | design §4.3 |
| `vExitCms`, `rapidMaxCms` | 25 m/s | design §4.4 rapid-exit entry bound (§4.2 said 20: D4) |
| `climbAccCms2`, `vClimbCms` | 0.6 m/s², 250 kt | inf |
| `steerFactor`, `filletFactor` | R_min = 0.27 × wheelbase; fillet ≥ 1.6 R_min | sfo3d traffic.js:2782, :457 |
| geometry | span, length, nose / main gear stations, track, sill | `js/aircraft/types.js` SPEC; C919 (A320 stand-in scaled to 35.8 / 38.9 m [sec]) and AJ27 (CRJ900 stand-in, 27.3 / 33.5 m, `class_ref.B`); business jets (round 7): size and gear stations of the drawn body (`js/aircraft/fit.js` BIZ, FAA table; the CRJ200 shape scaled), generic 28 / 30 m only for a designator that table lacks |
| Vlof | sfo3d `LIFTOFF_KT` (traffic.js:154, observed at SFO: an aircraft-type prior, inf here), else 125 / 150 / 165 kt by length | design §4.4 |
| Vapp | Vref + 5 kt per type, 125-160 kt | from memory, unverified |
| wake | H ≥ 136 t MTOW, J = A388 | ICAO Doc 4444 from memory, unverified (`WAKE` pair minima likewise) |
| `climbCdeg` (round 7) | 8.2-10° narrow-bodies, 6.5-8° wide-bodies | by type or family, from memory, unverified; heights and pitch only |
| `appPitchCdeg` (round 7) | 2.5° B77W, B78X, 737; 2.7-3.2° A320 family; 3.1-3.4° A330, A350-900, 787-9; 1.8-2.2° CRJ, C909, business jets | by type or family, from memory, unverified; display only |
| `eyeToWheelCm` | sill + 0.9 m + (x_main − 2.5 m) × 0.0436 | inf (seated eye height; sin 2.5° approach pitch) |

### 4.4 Trajectories (`TRAJ`)
| Parameter | Value | Basis |
|---|---|---|
| `glideDeg` / `tanGlide` | 3° (literal tangent) | AIP (mirror) PAPI 3° (`aip_facts.ends.*.papi.angle_deg`) |
| `approachCm` | 12 km before the threshold | design §4.4 |
| `flareFromCm`, `tdSinkCms` | 12 m, 1 m/s | sfo3d attitude rule (traffic.js:3135); design §4.4 |
| `climbInMs` (rounds 5, 7) | 5 s × Vlof | inf: length of the parabola into the climb (≤ 0.3 g) |
| `climbSpreadCdeg`, `climbPitchDeg` (round 7) | ±0.6°, 5° | inf: spread between flights of one type, drawn from the movement id (`rng.js`); body angle above the climb path |
| `gearMs`, `flapsMs`, `spoilersMs`, `flapsUpCms`, `spoilersDownCms` (round 5) | 7 s, 12 s, 1.5 s, 205 kt, 40 kt | sfo3d attitude (traffic.js:3149-3152) |
| `SHORT_MOVE_CM` (round 5) | 3 m | inf: longer moves reach ≥ 1 m/s, so no leg from or to rest is shorter than 0.5 s |
| `fadeBeyondEndCm` | 15 km | design §4.4 |
| `rotateDegS`, `rotatePitchDeg` | 3°/s to 8° | sfo3d attitude (traffic.js:3138) |
| `LEG_MIN_MS`, `SEG_MAX_MS`, `CRUISE_MAX_MS` (fix round 1) | 0.5 s, 4 s, 10 s | shorter legs merged; segments cut so the frozen integer fields integrate to within 14 cm (V7) |
| `FOLLOW` | taxi: 1 m intervals, 2 tractrix steps each (`SUB`, round 6); push and take-off roll: 10 cm steps, 1 m samples; stand alignment over 2.5 wheelbases + 10 m | no-slip main gear (V5) |
| `FOLLOW.smooth` (round 6) | average over ±0.5 wheelbase; ≤ 40 cm from the centreline mid-arc; L changes ≤ 0.15 m per m; control values every 10 m | inf: 40 cm keeps the main gear within 0.5 m of the track without the average; so chosen |
| `FOLLOW.steerRateDegS` (round 6) | 18°/s nose-wheel rate as a speed cap | inf. No airliner's nose-wheel rate is known to us. Read: a paper on an electric nose-wheel steering takes 20°/s as its design index (Trans. NUAA 35(1) 2018, s. 1.2). "17°/s" in a second paper (Int. J. Aerospace Eng. 2016, 1626015) was seen in a search result only: unverified |
| `FOLLOW.kinRCm` (round 6) | 250 m | arcs above this radius cannot need a cap below the piece's own |
| `FOLLOW.oversteer` (fix round 2) | nose ≤ 10 m off the centreline; none on fillets ≤ 10 m, partial to 20 m; ramps ≥ 10 m and ≥ 5 × the offset change, weight on 5 m control values (round 6); none over a departure's first wheelbase + 50 m; faded to 0 in the arrival's stand zone | judgemental oversteering, main gear on the centreline (M1); 10 m: measured best of 6 / 8 / 10 / 15 m (§5) |
| turn zones (fix round 2) | an arc's cap held over [s0, s0 + len + wheelbase] | the main gear (and the yaw) is on the arc one wheelbase after the nose station (M1; `turnZones`) |
| `FOLLOW.yawMaxDegS`, `capJoin` (fix round 3) | 20°/s; main-gear zones merged while within 5 % | the yaw guard is test_traj's bound since round 1 (V2); main-gear a_lat ≤ the piece's a_lat (design §4.4, D8) (V3-2) |
| `FOLLOW.snapCm` (fix round 3) | 0.5 mm | a main gear this close to the averaged centreline where the oversteer weight is 1 stays on it exactly (V3-2) |
| `TRAJ.peakHoldMs` (fix round 3) | 1 s | a speed maximum holds ≥ 1 s: no 1 s step of the reference point exceeds its larger end speed × 1 s + 0.1 m (design §5 kinematics row) (V3-2) |
| `rotMaxMs` | 50 s | AIP (mirror) AD 2.20 2.1.4.2 |
| `rolloutDecCms2` | 0.5 m/s² before braking | inf (idle reverse + drag) |

---

## 5. Test results (aggregates)

Re-measured after round 6 (both tests complete, in this sandbox, which several agents shared).

`tools/sim/test_router.mjs`: **63 / 63 pass** (3-13 min here with other work running). Four rows are new in round 6: the second ways
without C and without D, and the start-up pose clear of parked aircraft (axes; drawn outlines).
- Table: two builds give the same md5 (`8a4167fd035baabb725b0cd2004af7d2`); the committed file is up to date; `.js` wraps
  the same JSON; 500.7 KiB (.js 501.0 KiB); the router recognises the base and the F4552 closure set; table link sequences
  = live routing (base and F4552: 0 mismatches; without C and without D: 0 of 3,152 sequences and 0 of 384 whole routes each); stored route lengths = run-time rebuild (0 mismatches).
- Rules over 6,740 routes (departures and arrivals, both variants, all span classes; 306,751 taxi transitions, 736,287
  pieces): every taxi transition is in the committed `turns` table (option A geometric starts excluded); one-way 0, use
  0; 0 runway links, 0 off-list crossings, 0 foreign lead-ins, 0 transitions > 100° (max 100.0°, p99 41.3°); integer
  pieces = float length (max 0.500 cm); holds present; blocks inside the route. Pushes: 1,430 runs of 1-2 lanes, 210
  swings at the lead-in fork, 0 graph fallbacks; run motion turns max 52.7°, push-turns max 92.0°. Start-up pose (round 6): the
  fuselage axis ≥ 14 m from that of a class reference aircraft parked on any other stand: 0 of 656 closer, smallest 18.8 m (310 > 18L
  beside 303); no drawn outline closer than 4.5 m (wide-bodies 7.5 m).
- Fix round 1 rows (2,996 base routes of span class n, independent float geometry): vertex stations ≤ 0.05 m off
  (142,363 node vertices); 0 of 174,440 link blocks misplaced (214 block parts that a fillet cuts off a short link);
  0.17 % of 7,766 km on a route link outside a block of that link; 0 of 139,501 junction boxes without their node's
  nearest path point (behind and geometric boxes included since round 2); 0 of 1,738 holds and 0 of 2,012 vacate points
  off; 0 of 984 pushes ending before K; driven path 0 of 2,996 routes over 100° (arc or 40 m window); 0 of 299,517 lane
  metres outside a lane block; 186 / 186 push resource sets with their lane; V10 776 / 776 wide-body arrivals over every
  exit cross at H2 / H6.
- Fix round 2 rows (all 6,740 routes; geometry at 1 m): **H1** 0 m outside every block (gap fills 0; 13,927 behind
  blocks); start-up fuselage 0 of 11,808 link blocks and 0 junction boxes missing from `push.resources` / the s = 0
  blocks (1,640 departures); push sweep 0 of 21,668 links missing; lanes under push / start-up 0 of 575 missing; route
  stretches along a lane 0 of 2,984 outside a lane block; junction passes within 15 m 0 of 232,060 outside a box of their
  node (base routes; 27,804 geometric boxes); bare lane-mouth crossings 4,901 (29.6 km), 0 outside a box. **M2** 0 of
  984 driven push paths over 100° (max arc 97.9°, 40 m window 98.3°). **L1** every served arrival (all exits, every
  stand, both variants: 4,920 routes, 2,350 opposite-side, 142 re-crossing): holds 0 of 3,344 and vacate points 0 of 4,920
  off. **C4** B77W asked H2 → full, A320 keeps H2. **C2** live router with `runwayEnds`: 36L full TORA 3,150 m, 3,077.66 m
  left, H6 2,988 m.
- **M1 pavement** (all base routes, class reference type, 2 m steps, 3,661,243 samples of 1 nose + 2 main wheels; off
  drawn incl. shoulders / load-bearing / the 11.5 m half-width corridor): displayed nose 2,179 / 2,681 / 0 (round 5: 2,233 / 2,717 / 0),
  main wheels 4,814 / 7,233 / 391 (round 5: 4,903 / 7,248 / 348; 0.099 % off load-bearing, 783 routes); round-1 tractrix main
  wheels 5,206 / 46,539 / 39,667 (0.636 %); chord main wheels 4,715 / 6,739 / 275. Junction list for the taxi-graph
  owner: §7, §8.
- Fix round 3 rows (V3-1; 7,700 routes: `allRoutes` + the departures of span classes w / x, both variants): 8,628 runway
  no-stop blocks and end boxes (crossing 2,784, landing 5,100, end box 744), each with a tail-clear marker; first plannable
  stop (a block boundary outside the open interior of every no-stop block, no chaining) minus the tail of the class's longest
  perf.js type (n 39.7 / w 70.8 / x 68.5 m) behind the far end: 0 of 8,628; holds inside a runway block or marker 0 of
  11,228 (INFO: 4,848 inside a no-stop junction box, round 0 on, §8); queue room behind a runway / line-up / end-box hold that
  follows a tail-clear stretch: 3,528 holds, min 59 m, p10 117, p50 685 m (without the tail clear 99 / 756 m), 0 shorter than
  the longest type of the class.
- Route lengths: departures median 2,285 m, p90 3,183, max 3,919; arrivals median 2,485 m, p90 4,978, max 5,883 (the
  end-arounds). Option A pushes: 0 of 37,416 gear and 0 of 162,136 outline samples off. Other pushes (INFO): gear 0 of
  351,144 samples off; wing tips and tails over verges on 21 stands (outline 8,632 of 1,521,624 samples; round 5: 17 stands, 6,948).
  Fillets over all routes: min 6.0 m, p01 18.2 m, p10 29.4 m.

`tools/sim/test_traj.mjs`: **44 / 44 pass** (25-110 s). 3,936 trajectories (push + taxi-out + take-off for 164 × 4,
approach + landing + taxi-in for 164 × 4 with the exit model, the stand's class reference type), 198,897 segments; push and
taxi posed on a 0.1 s grid, runway and air on 0.5 s.
- **Rigid pose** (round 4): 0 of 5,524,409 poses with x / z, main and tip more than 1 cm off one body on hdg (push 1,292,740,
  taxi 3,724,265, take-off and climb 242,717, approach 227,486, landing 37,201). On the runway and in the air every published point
  moves at its own speed ± 0.1 m per 0.5 s step: 0 of 505,436 steps.
- **Speeds and accelerations**: accelerations, speeds (piece caps, turn and main-gear zones), radius (0 below R_min; 18 arcs
  between R_min and 1.6 R_min): 0 violations. Every published point against its own speed (`ref` at gs, x / z at noseGs,
  `main` at mainGs): 0 of 4,997,325 1 s windows and 0 of 5,007,165 0.5 s windows with a step > (the largest published speed in the
  window) × dt + 0.1 m; for `ref` also with the window's end speeds only: 0. Speeds not inflated (0.5 s path length ≥ 0.97 ×
  the smallest speed × dt − 0.1 m): 0. mainGs / gs up to 1.089, noseGs / gs up to 1.573.
- **Main gear**: lateral acceleration (main speed × yaw rate over ≥ 1 m or 0.5 s windows) ≤ the piece's a_lat + 1 %: 0 of
  4,350,011 windows over (7 above a_lat itself, by ≤ 0.5 %; round 5: 12,480), max 1.500 m/s² on a rapid exit; yaw rate max
  13.3°/s (limit 20); slip outside the stand zones p99 2.52°, max 3.29° (0.5 s chords; the push), inside them p99 16.5°, max 21.4° at
  ≤ 4.8 m/s (D11); nose-wheel angle p99 41.4°, max 65.8° (≤ 75°).
- **Steering** (round 6; push and taxi at 0.1 s): the yaw rate changes by at most 0.85°/s from one step to the next (0 of 5,013,101 over
  1.5); the nose wheel turns faster than 20°/s in 40 of 4,374,104 steps, at most 23.2°/s (p99 14, p99.9 18; the cap is an average over
  0.5-2 m, so single steps exceed 18). The averaged track against the same law without the average: over 0.5 m in 5 of 1,610,266
  samples (1 m), max 0.61 m.
- **Published nose-wheel angle** (round 6, `steer` / `steerDeg`): no jump at the joins of push, taxi, take-off, landing and taxi-in (at most 0.8°; before,
  172 of 1,464 departures jumped by more than 5° as the taxi began, 25° for an AJ27 from 311: the taxi path left the push end along a chord, §2.2); at most 23.4°/s from one 0.1 s to the next (0 of 5,013,101 steps over 25), and within 0.6° of the way of the drawn nose gear, sign
  included. At the stand itself the angle is under 1° in 1,304 of 1,312 first and last poses; at 313 it is 3.8°, where the lead-in and the stand
  heading differ (the parked pose has 0).
- **Joins**: push → taxi 0.004 m, taxi → take-off ≤ 0.082 m, approach → landing 0.000 m, landing → taxi-in ≤ 0.065 m; height,
  pitch, gear, flaps and spoilers equal on both sides (round 5; before: up to 0.46 m of height, flaps 0 → 0.35 in a frame).
- **Ground and stands** (round 5): main wheels on `groundY` in 5,112,578 of 5,112,578 ground poses. First push pose and last arrival
  pose against the parked pose: nose, main gear and tail within 0.01 mm over 1,312 poses, level, clean, gear down (before: up to
  4.5 m at the tail; the lead-ins end up to 5.29° off the stand heading).
- **Attitude** (round 5, 19 types × 4 ends, whole departures and arrivals, 20 ms on the runway and in the air, joins included,
  10.4 M steps): pitch rate ≤ 3.00°/s, gear, flap and spoiler rates never above sfo3d's, vertical acceleration ≤ 2.98 m/s² outside
  the touchdown (sink 1 m/s to 0): 0 over. The same rows fail on the round-4 code (1,076 steps over).
- Segments (V7): 0 of 225,555 over (end speed ≤ 0.999 cm/s off v1Cms); the frozen fields
  integrate to within 14.0 cm of s1Cm. Traj.route on every kind. Edge cases of `groundTraj` (§3.3): pass; 972 short
  moves from rest to rest (5 cm to 10 m) take at most 1.9 s more than full acceleration and braking.
- Push 0 / start-up 0 violations; line-up from the hold p50 24 s, max 31 s; taxi-out p50 265 s (p90 347), taxi-in
  (18L / 36R) p50 384 s (p90 569): the nose-wheel cap costs about 1 s.
- Take-off: 0 of 98 cases over TORA − 400 m, smallest margin beyond it 294 m (18R / 36L full length, the heavies).
- ROT (D24, §7): narrow-bodies on 18L/36R 92.5 % of 80 nominal cases ≤ 50 s (pass); report rows in §7. Glide path
  3.000°; main gear touchdown −8.9 .. +69.4 m from the PAPI abeam point, over the DTHR at 13.0-21.6 m. Determinism
  16 / 16. Bodies: degrees and nose-tip placement verified. No transcendental call on the commit path (96 builds incl. live
  routing; the gear follower included since round 3); 0 `**` lines.
- Cost: §7.

**Whole days** (round 6; simulated with `test_day.mjs` and the scratch tools of this package, before = round 5):

| 0.1 s steps, push and taxi | 12 Nov | 13 Nov | 20 Nov | south (test weather) |
|---|---|---|---|---|
| yaw rate changes by > 8°/s in one step | 3,987 → 0 | 4,038 → 0 | 4,042 → 0 | 3,865 → 0 |
| nose wheel jumps by > 30° in one step | 1,857 → 0 | 1,999 → 0 | 2,014 → 0 | 1,765 → 0 |
| largest yaw acceleration, °/s² | 217 → 9.3 | 230 → 9.3 | 230 → 9.7 | 195 → 9.1 |
| nose-wheel rate p99 / p99.9, °/s | 60 / 268 → 12.3 / 17.4 | 62 / 270 → 12.3 / 17.3 | 64 / 270 → 12.4 / 17.3 | 58 / 265 → 12.4 / 17.5 |
| nose-wheel rate max, °/s | 843 → 20.9 | 874 → 23.4 | 874 → 23.4 | 848 → 21.3 |
| steps over 20°/s (of 3.2 M) | 51,414 → 23 | 52,049 → 31 | 52,856 → 12 | 48,781 → 29 |

- Slip outside the stand zones at 0.1 s: at most 1.17° (pushes) before and after.
- Main-gear track against round 5's on the routes of the day (1 m): narrow-bodies ≤ 0.44 m, wide-bodies ≤ 0.57 m on 20 Nov (0.45 / 0.51 m on the south day; one
  sample over 0.5 m each), but for the first 125 m of 83 departures of 20 Nov: those begin straight behind the push end now (§1.2), by up to 3.5 m (narrow-bodies),
  6.3 m (606) and 26 m (B77W from 313, turned by 50° before). Pose at the line-up point within 13 mm, at the stand 0.3 mm.
- Wheels off the drawn pavement, by the way driven (1 m steps, the same routes): 20 Nov 2,771 → 2,810 of 7.34 M, south 1,060 → 1,029 of
  7.42 M. By time (day suite, 1 s; ten days): 4,546 → 4,850 samples of 11.8 M; more than 2 m off 2,394 → 2,417. Most of the increase is at
  240, −800 (nodes 464 / 603), where the S of the centreline makes narrow-bodies and wide-bodies slower than before: the same wheels are off over nearly the same
  metres (229 → 243 m on 20 Nov), but for longer. Samples there on 20 Nov: narrow-bodies 52 → 64, wide-bodies 21 → 40 (of 511 → 548 in all); on a
  south-flow day of 5 Aug 125 → 133 and 27 → 39 (of 211 → 232), and −560, 2040 adds 10 → 14.
- Day suite, ten days before and after (10, 12, 13, 14, 20 Nov, south, switch, closure, fog, 13 Nov into the wind): contacts 0 / 0, no pair
  under 10 m, blocks and runways clean both times. `wing`: 607 beside 606 is gone, 224 beside 225 stays (§7). Two rows changed sides on single days with
  the changed times: `crossing` 3 → 5 cases (14 Nov 0 → 1, fog 1 → 2: a crossing starts 0.1-2 s before the landing's tail has passed), `follow`
  (60 m in trail) 16 of 95 → 18 of 94 pairs (south 0 → 1, fog 1 → 0). Both are rules the scheduler of round 5 did not check exactly; with
  the scheduler of round 6 (its working state of 22 Dec) both rows pass on 14 Nov, 20 Nov, south, fog, closure and switch. The day suite's new row for swings of the
  body that the path does not ask for (`bodySwing`) found 1-3 pushes a day from 606 and 313 with 12-15° on the first version of round 6; with the straight push end
  (§1.2) it finds none on these six days (largest 1.2°, limit 2°).


![Route table usage](movement_routes.png)

*Stored routes per taxi-graph link (984 departures: 4 ends at full length + the H2 / H6 entries; 1,170 arrivals: the
first / second exits of the stand side; span class n); the 14 option A tail-first runs in orange; runway links are never
taxi links (thin gray). Re-made from the round-3 code.*

![ROT by type and exit](movement_rot.png)

*ROT from touchdown to the tail clearing the runway-holding position, 18L / 36R, nominal touchdown (re-made in fix round
1). Narrow-bodies meet 50 s at the first exit and mostly at the second; wide-bodies (shaded) do not.*

![Speed and height profiles](movement_profiles.png)

*Re-made from the round-3 code. Top: the first 400 m of the taxi-out A321 288 -> 18L (the verifier's V3-2 example) against
the piece caps, the turn zones and the main-gear caps (orange: where the displayed main gear, still where the push
left it and cutting inside the first fillets, would exceed a_lat 1.0 m/s²; without round 6's nose-wheel cap); the speed maxima are held ≥ 1 s. Middle:
landing roll and exit, A320 on 18L to stand 233 (18L:B4, ROT 42 s). Bottom: the approach on the 3° path (main-gear wheels;
the PAPI eye path dashed).*

---

## 6. Deviations from the design (with reasons)

- **D1 Baked geometry -> stored link sequences + deterministic rebuild.** The design (§4.1) baked per-transition fillet
  trims. Fillets here are route-level (the room on a leg is shared with the next corner, corners are merged, 1 m
  simplification), so a transition alone does not determine its fillet. The table stores the link sequences (tries) and
  both route lengths; the browser rebuilds the integer pieces with the same integer pipeline (no trigonometry), and the
  test proves table == run-time rebuild (0 mismatches) and integer == float within 1 cm (max 0.5 cm). The file is 500.7
  KiB (with the second ways) instead of the ~2 MB of a fully baked table.
- **D2 Graph identity** by an FNV-1a fingerprint of the routable graph (`graph_fp`) instead of the file's sha256 at run
  time (sha256 needs the asynchronous `crypto.subtle` in the browser); `inputs_sha256_16` stays in the table and in
  `SOURCES_routes.json` for the tools.
- **D3 Pushes generalised** (§2.2): every push is tail-first run + swing + forward start, not the reversed lead-in plus a
  virtual tail turn. Option A records are kept for the 14 stands as the design names them.
- **D4 Turn-off speed 25 m/s** (the §4.4 rapid-exit bound) instead of §4.2's 20 m/s. Measured with the same cases: at
  20 m/s only 27.4 % of type × exit cases meet 50 s (narrow-bodies 43.6 %); at 25 m/s 64.7 % (narrow-bodies 93.7 %).
- **D5 Two-phase landing roll** (roll-out at 0.5 m/s², braking timed to the exit) instead of braking from touchdown:
  braking from touchdown reaches the turn-off speed well before the exit and covers the rest at 25 m/s (a modelling
  argument; the two variants were not compared separately).
- **D6 Touchdown** from the eye path: the PAPI path is flown by the eye, the wheels touch down earlier, the flare floats
  them later; nominal −9 to +69 m from the PAPI abeam point (design: the abeam point ± 60 m); the seeded ±60 m is added
  by the caller.
- **D7 Exit model additions**: rank-3 exits and far-end connectors as fallbacks (without them B744 had no reachable exit
  on some sides); reach is computed with the route's entry speed; the 70 / 30 second pick yields to the first exit when
  only the first meets 50 s.
- **D8 Rapid exits a_lat 1.5 m/s²** (turns elsewhere 1.0; 1.25 before round 7); the arrival route starts 50 m before the exit node. Measured after the
  speed was kept from rising behind the exit arc: at 1.25 62.9 % of the narrow-body cases meet the 50 s, at 1.5 92.5 %.
- **D9 Rolls by body, taxi by span**: take-off / braking accelerations by wake H / J (B753, span 41 m, rolls as a
  narrow-body), taxi speed and fillet radii by span ≥ 36 m.
- **D10 Interface additions** (§1.1): fields added only. `makeRouter` takes `stands` (always pass them, §1.1), `crossOnly`, `live`;
  `groundTraj` opts add `leadinStop, sStart, sEnd, phase`; new functions `pushTraj, landingTraj, chooseExit, rotMs, sAt,
  timeAtS, vAt, phaseAt`. `initTraj(SHA_ROUTES)` must be called once (runway geometry), or `opts.rwy` passed.
- **D11 Stand alignment of the main gear (fix round 1).** The displayed main gear is the no-slip tractrix (design §4.4
  "the test samples the actual gear points"), but at the stand it is blended over 2.5 wheelbases + 10 m onto the lead-in,
  turned onto the stand heading (round 5), so that the first push pose / last arrival pose equals the gate engine's parked pose
  (OSM lead-ins are often too short for the tractrix to align, up to 14° off without the blend, and end up to 5.3° off the stand
  heading). Inside these zones the main gear slips sideways; the measured values are in §5 "Main gear".
- **D12 Path-level turn rule (fix round 1).** The design checks turns at the graph level (transitions ≤ 90° + 10°). The
  router also enforces it on the driven path (arc and 40 m window ≤ 100°) by re-routing; 95 base and 68 variant routes
  changed, none had to be kept (round 6, with the push clearance: 162 and 90 checks).
- **D13 Segment quantization (fix round 1).** Segment accelerations stay within the caps + 2 % + 1 cm/s² and end speeds
  within 2 cm/s above a leg target (the 1 ms quantization of short legs), so that the end speed equals v1Cms within 1 cm/s.
- **D14 Pushes on the real swing chain (fix round 2, H1).** Round 1 ended most pushes on a straight virtual extension of
  the swing link. The push now follows the real straight-ahead links beyond X (≤ 45° per node, apron lane or taxiway, never
  arrival-only, ≤ 90 m from K) and ends where the class wheelbase window fits (bends < 10° ignored, ≤ 20 m extension);
  a candidate whose push leaves the graph or breaks the push turn rule is banned and the search repeated (§2.2). Push
  lengths p50 131 m, p90 158, max 213 (round 1: 137 / 174 / 238).
- **D15 Displayed gear: oversteered nose gear (fix round 2, M1).** The design's display has the nose gear on the
  centreline. For forward taxi the displayed nose gear now runs up to 10 m outside it in turns so that the no-slip main
  gear tracks the centreline (§1.2; since round 6 its average, D25); s, segments and blocks stay on the centreline, `pose.ref` is the
  centreline point, and the displayed nose moves at v / cos δ in turns. Pushes keep the tug on the push path.
- **D16 Turn zones, concave merging (fix round 2, M1).** An arc's speed cap holds until the main gear has left the arc
  (arc end + wheelbase), and short legs merge only into a concave neighbour. Slightly slower out of turns: taxi-out p50
  253 → 264 s, taxi-in 375 → 383 s, ROT max 75.9 → 77.5 s.
- **D17 Blocks and resources by geometry (fix round 2, H1).** Beyond the design's blocks from the route's own links:
  `push.resources` from the geometry under the push sweep and the start-up pose; `behind` blocks from s = 0 for what the
  start-up pose covers; geometric junction boxes for nodes within 15.5 m of the path that are not route vertices; lane
  blocks from geometric lane runs (`geoOnly`) and held across push → taxi (`held`); gap-fill blocks (`geo`, none needed).
  A bare crossing of a lane's mouth is held by its junction box, not by a lane block.
- **D18 Re-crossing merged into the landing (fix round 2, L1).** An opposite-side exit that re-crosses the landing runway
  without reaching a holding position of it in between vacates on the far side of the re-crossing (no hold on the strip).
- **D19 Wide-bodies at full length in the router (fix round 2, C4).** Design §4.2 lets code C use H2 / H6; the router
  now serves span ≥ 36 m at full length even when an intersection is asked (`entryAsked`, `entryNote`).
- **D20 Tail-clear markers (fix round 3, V3-1).** Design §4.5's no-stop sequence "crossing hold → first block beyond the
  runway" ended at the far holding position's nose station, so the first plannable stop could leave the tail inside the 90 m
  line. Every runway no-stop block and end box now has a no-stop marker to its far end + the class's nose-gear → tail
  distance (`kind: 'clear'`, `res: false`: not a resource, it only extends the no-stop sequence).
- **D21 Pose (rounds 3-4).** The design's consumer draws the aircraft at `x, z` with `hdg`, and its label speed is `gs`. With the
  oversteered nose these are two points: `x, z, hdg` are the displayed body (nose-gear contact and axis, round 4) and `gs`
  belongs to the added field `ref`, the centreline point of the commit path; `noseGs` / `mainGs` are the displayed gears' speeds.
- **D22 Main-gear speed caps on the commit path (fix round 3, V3-2).** The design caps turns on the centreline radius. The
  displayed main gear (tractrix of the oversteered nose) cuts inside where the oversteer is limited and turns harder in
  transients, so `groundTraj` also caps the speed from the gear follower, which is therefore deterministic and part of the
  commit path (a trajectory depends on `FOLLOW`). Cost: §7.
- **D23 Speed maxima held ≥ 1 s (fix round 3, V3-2).** A triangular speed peak (accelerate, brake at once) is lowered to a
  1 s plateau; taxi times change by < 1 s (taxi-out p50 264 s, taxi-in p50 383 s).
- **D24 ROT acceptance as a narrow-body target (fix round 3; lead decision, inf, reversible by the owner).** Design §7.2
  "ROT ≤ 50 s for ≥ 90 % of type × exit cases" and §5 "≤ 70 s for all" are replaced by: the AIP (mirror) AD 2.20 2.1.4.2 50 s
  is the target for ≥ 90 % of the nominal narrow-body type × chosen-exit cases on the landing runway of the segregated mode
  (18L/36R); 18R/36L and the wide-bodies are reported, not tuned (no ZSSS ROT evidence); C1 spaces each arrival with its own
  computed ROT (`chooseExit(...).rotMs`). Braking and turn-off speeds are unchanged (§7).
- **D25 Averaged main-gear line, on the commit path (round 6).** The design's paths have no transition curves. Smoothing the heading only
  when the pose is drawn would have been the smaller change, but the drawn aircraft would then not be the one whose outlines the scheduler
  checks, the wheels would slip, and the nose-wheel rate could not be held by the speed. So the main gear's line itself is averaged, in the
  follower that the scheduler's outlines and the speed caps already use. The price: commit hashes change once.
- **D26 Pushes end clear of parked aircraft (round 6).** The design's push rule looks at pavement and turns only. The router now also bans a
  push whose start-up pose stands beside or on an aircraft parked on another stand, and three pushes go 8 m further for the same reason (§2.2).

---

## 7. What does not meet the acceptance, and limits

- **ROT (fix round 3: the narrow-body target, D24).** On 18L/36R **92.5 %** of the 80 nominal narrow-body type × chosen-exit
  cases vacate within 50 s (p50 48.5 s, p90 49.6, max 56.3) - **pass** (round 7). Reported, not tuned: narrow-bodies on 18R/36L 91.7 % of 48
  (max 68.5 s; landings there only when 18L/36R is unavailable, AD 2.20 2.1.1); wide-bodies 12.1 % of 33 on 18L/36R (p50 55.6 s, max 76.0) and
  0 % of 28 on 18R/36L (p50 73.6 s); all nominal cases 64.6 % of 189. With the seeded ±60 m touchdown spread: p50 48.9 s, p90 72.4, max
  76.9; 60 of 564 cases over 70 s (east runway 4 of 335, B744 / B77W). These cases take one stand per runway side; over **all
  stands** a type fits (round 4) narrow-bodies on 18L/36R reach 97.0 % of 5,208, on 18R/36L 91.9 % of 3,241, wide-bodies 15.1 % of
  484 and 1.9 % of 414. On the five recorded days 86-92 % of the narrow-bodies clear the runway within 50 s (the way out after the hold, and so the tail-clear time, differs between stands by up to 11.5 s).
  Wide-bodies brake at 1.7 m/s² from 140-155 kt, are longer (the tail must clear the hold) and on 18R/36L often reach no
  rapid exit of the stand's side. Raising a_dec or the
  25 m/s turn-off speed would pass by assumption, not evidence (no ZSSS ROT data here): not done. The 1.5 m/s² on the exit arcs (D8) is such an
  assumption too: it was taken so that the speed need not rise again behind the arc, which is worse to look at. The scheduler spaces each
  arrival with its own `rotMs` (C1, §8).
- **Pavement: data gaps at a few junctions** (INFO, C2's acceptance; M1). At 3.66 M sampled poses the displayed main wheels are
  7,233 times off the load-bearing pavement (0.099 % of the wheel samples, 783 routes) and 391 times outside the half-width
  corridor: wheels on or beside the centreline where the OSM pavement polygons stop short. Most of them at node 662 (276, −392),
  544 (225, −981), 473 (266, −391), 603 (247, −793), 464 (242, −794) (`test_router` writes the full list to
  `out/phase3/B/pavement_junctions.json`). Other pushes (not option A): gear 0 of 351,144 samples, wing tips and tails over verges on
  21 stands (outline 8,632 of 1,521,624 samples).
- **Fillets**: over all routes the smallest arc is 6.0 m (p01 18.2 m); 163 arcs are below 13.5 m (the B77W fillet floor)
  and 49 below the A321 floor; for the class reference type of each route no arc is below R_min, 18 between R_min and
  1.6 R_min (taxi starts; `test_traj`). A larger type on a narrow-class route is the scheduler's stand / class rule.
- **Cost of the commit path** (round 6; node, shared sandbox under load; ratios of versions run in turn, the milliseconds are the
  smallest of 4 runs, 20 Nov):
  | | round 5 | round 6 | ratio |
  |---|---|---|---|
  | a day's commit, all of it (CPU) | 6,992 ms | 4,536 ms | 0.65 |
  | - counter "route" (routes, exit choice with its ROT run and the followers built for it) | 3,400 ms | 1,535 ms | 0.45 |
  | - counter "traj" | 946 ms | 1,035 ms | 1.09 |
  | a second router (a closure set) | 20-60 ms | 0-3 ms | |
  | a route of a router for one other closure, warm process | 20-27 ms | 3-4 ms | |
  | first taxi-out / taxi-in trajectory of a (route, wheelbase) | | | 0.80-0.99 / 0.97 |
  | `groundTraj` again on the same route, narrow / wide | | | 0.99 / 1.35 (0.06 ms) |
  | pose on the ground (`evalTraj`), narrow / wide | 1.7-2.6 µs | 1.7-2.0 µs | 0.95 / 0.78 |

  Measured again with the final code of round 6 (other load; smallest of 3-4 runs): 20 Nov all 0.70, route 0.44, traj 1.09; south-flow day 0.73, 0.55, 1.25.

  The goal of round 6 for the routes of a day, 0.8 s where round 5 took 2.6 s (ratio 0.31), is **not met**: 0.44-0.55 is about 1.1-1.4 s there. What
  is left is spread over the assembly of about 440 departures and 450 arrivals (blocks, junction boxes and lanes by geometry, 1-1.5 ms
  each), and a fifth of the counter is the gear follower of the taxi-ins. The design's "full-day commit ≤ 300 ms" is not met either.
- **Memory**: a whole day's commit holds 43 MB of heap after garbage collection (round 5: 58 MB) and 9 MB of typed arrays (20 Nov).
- **Speed tolerance**: lateral acceleration up to 0.7 % above a_lat and speeds up to 2 cm/s above a cap (whole-ms legs, D13); not
  visible, left as is.
- **Nose-wheel rate** (round 6): the cap of 18°/s is inferred (§4.4) and holds as an average over 0.5-2 m; single 0.1 s steps reach
  21-23°/s (12-31 of 3.2 M steps a day are over 20). At a tight S of the centreline a wide-body slows down more than before (B787-10 at node 603: 1.9 m/s
  instead of 4.2 m/s for a moment); a line drawn for that aircraft would be wider.
- **Real S-bends of the centreline stay.** The A333 of m:0385 (20 Nov, about 15:35): the taxi-graph line under its main gear turns left from 357° to 270° and
  then right again to 357°. The body follows it with one long left turn of 79° and one long right turn of 79°, without turning back in between (before
  round 6: 88° and 88°). Against a turn that goes one way only no body turns back by more than 2.1°.
- **Clearances that the stand data do not allow** (round 6; class limits 4.5 m / 7.5 m of MH 5001-2021 table 4.9.5 as in `test_day`). These
  passes are on the last straight of the lead-in, 5-11 m before the stop, where only the stand's position and heading (OSM) decide:
  | moving, parked | smallest gap (parked) | why |
  |---|---|---|
  | 224 past 225 (B738 / B738; A321 / A321) | 2.56 m on the ideal line, 2.75 m as driven (9.8 m); 4.48 m | headings differ by 6.5°; 4.5 m needs the line about 2 m further west 11 m before the stop: an S-turn of 17 m radius and 36° within 11 m |
  | 268 past 267, 267 past 268 (A333 / B77W) | 5.31 m (9.92 m) | parallel lead-ins 67.85 m apart, half spans 62.55 m; 7.5 m needs 70.05 m |
  | 229 past 230 (A333 / B77W) | 6.26 m (9.22 m) | as above |
  | 227 past 228, 280 and 282 past 281 (narrow-bodies) | 4.28-4.45 m (280 / 281: 9.7 m) | as 224 / 225 |
- **Ways that pass parked aircraft closer than the class limit** (whole ways, 1 m steps, class reference aircraft on every stand; pairs of stands built
  closer left out). All ends, both entries, the first exit of every landing end: **150** pairs of a way and a parked aircraft, 81 taxi-outs, 61 taxi-ins
  and 8 pushes; 50 of them under 0.5 m, 41 overlap. (With landings on 36R only: 117 = 72 / 37 / 8. An earlier count of 77 had looked only at the first 300 m
  of a taxi-out and the last 200 m of a taxi-in.) Under 0.5 m:
  | way | past aircraft parked on | links there | without these links |
  |---|---|---|---|
  | taxi-out 237, 246, 248 (wide-bodies) to 18L / 18R | 232, 233, 234, 235 | 1794 1796 1797 1800 1802 | + 20 m, clear of everything |
  | taxi-out 240A (B763) to 18L / 18R | 233, 234 | the same five | + 20 m, clear of everything |
  | taxi-in 101 (B77W) from 36R | 333-337 | 894 896 897 898 900 902 | + 27 m, 3.5 m from 109 |
  | taxi-out 102 (B77W) to 36R / 36L | 333-337 | 893-902 | + 339 m and an overlap with 325: no better way |
  | taxi-out 318-321 to 36R / 36L | 323, 324 | 932 | + 21 m, clear |
  | taxi-in 319-322 from 18L | 323, 324 | 934 | − 4 m, 3.5 m from 323 |
  | taxi-out 316 to 36R / 36L | 323 | 1808 | + 18 m, clear (317: no better way) |
  | 324-327 both directions | 323 (0.36 m) | 932-935 | + 20 to + 110 m, clear for most |

  The router does not know who is parked. The scheduler's outline check waits, or asks a router without the links in question; the day suite finds no contact.
  On the south-flow test day that happens 14 times for 237, 246 and 248 (with the scheduler as of 22 Dec).
  Possible later: keep the departures of 237, 240A, 246 and 248 off those five links always (a rule in the router; `span_max` in the taxi graph acts on arrivals only,
  because one search serves every type that departs from a stand).
- **Wing data of `js/aircraft/types.js`**: `bodies.js` now starts the wing at the fuselage side, 0.88 R from the axis, as the model does (its leading edge lay
  0.8-1.8 m too far aft). What remains against the drawn mesh at 0.9 half-span (`bodies.js` / drawn, m aft of the nose tip): A330 40.2 / 37.3, A350-900 42.7 / 41.2,
  787-9 39.3 / 38.3 and A320 19.8 / 19.2 too far aft (2.9, 1.5, 1.0, 0.6 m), 777-300ER 43.2 / 44.4, A321 23.1 / 24.2 and 737-800 21.3 / 22.9 too far
  forward (1.2, 1.1, 1.6 m): the wing numbers of the types table (another package's file).
- **Very short moves**: 1-4 cm from rest to rest take 2-5 s (legs are whole centimetres). The router's own holds are ≥ 30 m apart.
- **Lane block start**: a departure that reaches a
  one-at-a-time lane after the taxi start gets the lane block where the nose reaches the lane (nose-in), not from s = 0,
  unless the push sweep held the lane (then from s = 0, `held`). This is the block semantics, not a gap: 0 of 1,555
  along-lane stretches uncovered by our own geometry.
- Climb-out is straight on the runway heading (the SID turn has no published direction here); go-arounds are not modelled.

---

## 8. Notes for the other packages

- **C1 (scheduler)**: call `initTraj(SHA_ROUTES)` once (or pass `opts.rwy`) **before any approach, landing or take-off
  trajectory** (runway geometry; C3). Build departures with `pushTraj` -> `groundTraj` (stops from block waits) ->
  `takeoffTraj`; arrivals with `chooseExit` (seeded `u`, `tdOffsetCm`) -> `approachTraj` -> `landingTraj` ->
  `groundTraj`. Reserve `route.push.resources` for push + start-up (since round 2 from the geometry under the push sweep
  and the start-up pose, lanes included); then `route.blocks`: noStop sequences must be traversed whole; `behind` blocks
  start at s = 0 (the start-up fuselage) and end with the tail passing their `s1Cm`; `geo` boxes are junctions beside
  the path; `lane:*` are the one-at-a-time lanes (`held`: continued from the push); `rwy:*` with `crossing` / `landing` /
  `lineup`; `endbox:*` on end-around arrivals (the departures' end-box windows are C1's, from `takeoffTraj` marks).
  **Fix round 3 (V3-1): a no-stop sequence is the union of no-stop blocks that overlap or touch, and a stop may be planned
  only at a block boundary outside the open interior of every no-stop block.** The tail-clear markers (`kind: 'clear'`,
  `res: false`) run from each runway no-stop block's start (and each end box's) to its far end + the tail, so the first
  plannable stop after a crossing or a vacate leaves the whole aircraft behind the far holding position; **reserve nothing
  for a `res: false` block** (it is not a resource; the link blocks and boxes under it are). `tailClearCm` on the runway
  block / end box is the same station. Holds are mandatory stops and **override the no-stop flag of a junction box** they
  lie in (round 0 on: 4,848 of 11,228 holds on the 7,700 test routes lie inside a no-stop junction box - line-up 1,576,
  end box 744, runway 901, lead-in 1,627: the 15 m pad reaches the hold line; the holding aircraft keeps that box reserved);
  no hold lies inside a runway block or a tail-clear marker (tested). The queue
  room between a tail-clear end and the next runway / line-up hold is ≥ 59 m (p10 117 m) and longer than the longest type of
  the class at every such hold. Arrivals: space each landing with its own computed ROT (`chooseExit(...).rotMs`, touchdown
  → tail clear of the vacate point; D24).
  A hold's `sCm` is the nose gear on the line (tip `perf.noseGearCm` past it, §2.5). The end box is long (146-157 s to clear):
  reserve only its part under the flight path (§2.3). Holds: `rwyhold` (crossing), `lineup`, `leadin` (dwell 5 s, applied by
  `groundTraj` unless `leadinStop: false`),
  `endbox`. In the F4552 window pass `SHA_ROUTES.variants.F4552.closedLinks` and `.crossOnly` to `makeRouter` (a second
  router instance): the router recognises the stored variant; another closure set (e.g. `closedLinksFor(G,
  targets).ids` for a new NOTAM) routes live with the same code.
- **C1 (round 6)**: the ways that overlap or nearly touch a parked class reference aircraft, with the links to avoid, are listed in §7. No start-up pose is
  within the class limit of a parked aircraft any more (§2.2).
- **C1 (round 6)**: a second router (without C, without D, a NOTAM's set) may be made whenever it is needed; the closure sets of
  `variants.C` / `.D` are answered from the table. In `resv.js` `Way.prototype.lines` the straight runs start where the main gear is
  past the average's reach: `Math.ceil((p.s0Cm + wb + f.padCm) / G)`; without `padCm` the results are the same, only fewer runs are used.
- **C1**: build routes with `makeRouter(..., {stands, slim: true})` (without `stands` the aircraft parks along its lead-in, not on the
  stand heading), lazily and cached by (stand, end, entry, span class), and keep the route
  objects: the first `groundTraj` of a (route, wheelbase) builds the gear follower and its speed caps and caches them on the
  route's path (cost: §7). Pass `{route}` to `approachTraj` / `landingTraj` (Traj.route) and `tdSCm:
  approach.marks.tdSCm` (the main-gear touchdown station) to `landingTraj`; `takeoffTraj` finds the route through
  `lineup.route`. Departure block windows start at the push end inside the swing chain (`swing: true` blocks). Wide-bodies
  are lined up at full length by the router (`entryAsked`, `entryNote`; C4): no need to enforce it.
- **C2 (day suite)**: pose sampling via `evalTraj`; the body (pavement, separation, planform checks) is `pose.x / z` (nose-gear
  contact) with `pose.hdg`, its main gear `pose.main`, its nose tip `pose.tip`; the §5 kinematics row is `pose.ref` at `gs`, and
  x / z at `noseGs`, `main` at `mainGs`. `pose.steer` is the nose-wheel angle (+ to the right), `pose.steerDeg` its size, `pose.mainChord` round 0's chord model.
  `noseAt(follower, path, s)` gives the displayed nose without a trajectory. Measure the pavement on
  three surfaces (drawn incl. shoulders, load-bearing, the 11.5 m half-width corridor) with these poses: a tractrix of the
  centreline (as the verifier's `check_routes2` gear rows) is round 1's model, not the display. The swept planform via
  `bodies.js` `sweptSamples(T, x, z, hdg)`. For a live router without the table pass `runwayEnds` (C2 finding) to get
  `lineup.toraCm`. Memory: §7, to be measured against the 40 MB budget. The ROT and pavement
  items above will show in the day test.
- **D (app)**: `evalTraj` is display evaluation (floats); **draw the aircraft with its nose-gear contact at `pose.x / z`, axis
  `pose.hdg`, main wheels at height `pose.y`, pitched about the main gear**, in every phase; pitch, gear, flaps and spoilers are
  already rate-limited (§3.3): apply them as they are. The label speed is `gs`;
  `phase` names: pushback, holding (start-up and stops), taxi,
  lineup, takeoff, departure (after liftoff), approach, final, landing (until the tail clears the vacate point).
  `SHA_ROUTES` is 500.7 KiB.
- **Data owners (taxi graph / airport)**: the taxi graph lacks L11, L12, L14 (push holding points of AIP 232-235 / 262-265
  / 286-290 / 401-416) and the end-around holding points HP1-HP4: the AIP push-to-holding-point instructions of those
  stands are not modelled (the generalised push of §2.2 applies), and the end-box holds are inferred. The pavement
  polygons stop short of the centreline geometry at these junctions (nodes 662, 544, 473, 603, 464,
  334, 898, 64, 345, 376, 149, 159, 374, 527, 468; the full list: `test_router`, `out/phase3/B/pavement_junctions.json`): a refit of those
  junctions' pavement (or of the taxi-graph fillets there) would remove most remaining off-pavement wheel samples.
- **Stand data owner**: 224 | 225, 267 | 268, 229 | 230, 227 | 228, 280 | 281 and 281 | 282 are closer than the class limit on entry by their
  own positions and headings (§7).
- No sfo3d file was changed; nothing was committed (sub-agent rule).

---

## Fix rounds in short

Each round answered an adversarial verification. What the rounds decided is part of sections 0-8; this is what was wrong and what
changed. The full texts of rounds 1-3 are in git (`git show 10616cf:sha3d/docs/phase3/movement.md`); the scratch files they cite
under `out/phase3/B/` were not kept, so their numbers from the verifiers' own scripts cannot be re-run. The committed tests
re-measure everything in §0 and §5.

### Round 1 (2026-11-27; V1-V17)
- **V1 stations**: vertices merged into another corner got wrong stations and cascaded merges moved corners 60-140 m off the links;
  now every vertex has the station of its own place on the path (≤ 0.05 m) and a merge keeps within 8 m of the links.
- **V2 / V5 gear**: the displayed main gear became a no-slip model (chord model before: up to 48.7° of side slip); push, taxi and
  take-off join without jumps.
- **V3 turns**: the rule "no turn over 100°" applies to the driven path, not only to the graph; offending routes are searched again.
- **V4 lanes**: one-at-a-time lane blocks follow the pieces, fillets and swing included; `push.resources` holds the lanes.
- **V6-V9**: no `**` on the commit path; segments consistent to 1 cm/s; `Traj.route` on every kind; glide path, flare and
  touchdown defined for the main gear.
- **V10**: wide-bodies cross 18R/36L only at H2 / H6, on every exit. **V12, V15, V17**: file size, pavement set, slim routes.

### Round 2 (2026-11-27; H1, M1, M2, L1, C1-C5)
- **H1 resources**: pushes stay on the real links beyond the swing; links, junction boxes and lanes under the push sweep and the
  start-up pose are found by geometry; every metre of every route lies in a block; boxes also for junctions beside the path.
- **M1 pavement**: the nose gear is steered outward in corners (up to 10 m) so that the main gear follows the centreline: main
  wheels off the load-bearing pavement 0.64 % → 0.10 %; a turn's speed cap holds until the main gear has left it.
- **M2**: driven push paths keep the 100° rule. **L1**: an arrival that re-crosses its landing runway vacates on the far side.
- **C2-C4**: declared distances in live mode; `initTraj` first; wide-bodies always line up at full length.

### Round 3 (2026-11-27; V3-1, V3-2)
- **V3-1 tail clear**: the first stop that may be planned after a crossing, a vacate or an end box leaves the tail behind the line
  (`clr:*` markers, D20); before, up to 66 m of the aircraft could stand inside.
- **V3-2 kinematics**: speeds are capped where the displayed main gear would exceed its lateral acceleration or 20°/s of yaw, so the
  gear follower became deterministic and part of the commit path; speed maxima are held about 1 s; each displayed gear publishes its
  own speed.
- **ROT** (lead decision D24): 50 s is the target of narrow-bodies on 18L/36R; the rest is reported.

### Round 4 (2026-12-21)
- **Pose** (medium; lead decision): `x, z, hdg` were two different points' data in corners (centreline point and displayed axis, up to
  10 m apart). They are now one rigid body, the displayed nose-gear contact and its axis, in every phase; the centreline point is
  `ref` (`gs` is its speed); `nosePath` is gone (= `ref`). Tests: rigid to 1 cm over 5.51 M poses, each point at its own speed, now
  also on the runway and in the air.
- **Cost**: the follower skips the stretches where the main gear is on the centreline and takes four exact tractrix steps per metre
  elsewhere (§1.2); the exit model looks only at the first 300 m of a route it may not use; the router's footprint and box
  searches use per-cell lists (15,876 routes identical to round 3's, field by field). First builds: departure 12 → 1.8 ms,
  arrival 15 → 2.3 ms, 800 movements 14 → 1.3 s (§7). Against round 3 the displayed main gear moves by at most 50 mm (outside the
  stand zones), closer to the exact curve, and taxi times by at most 0.7 s (p99 0.25 s, ≤ 0.35 %); no exit choice changes (round 5:
  17,672 stand × end × type routes gave 40 mm and 0.6 s, the verifier's other sample 50 mm and 0.7 s).
- **Route table**: unchanged (md5 `cb02dcb49de845a2bc8a1e7f30b1afdd`, built twice), so are the figures. `build_routes.mjs` no longer
  overwrites the committed NOTAM cross-check when the local extraction is absent.
- **Smaller points**: zero-length ground runs, stops at the start station and starts inside a piece (§3.3; the last one was asked for
  by package C1); `opts.tailCm` rounded up to a whole metre (§4.1); measured and documented: lateral tolerance and memory (§7),
  speed maxima (§3.2), hold line = nose gear and end-box times (§2.3, §2.5), ROT over all stands (§7).
- **Tests**: both run in worker threads (at most 3 heavy processes) with the same checks: `test_router` 58 → 59 rows,
  `test_traj` 28 → 32.
- **Limits left**: the first builds of a day still cost about 1-2 s here against the design's 300 ms (§7); ROT meets its target
  without margin in the nominal cases (90.0 %; 95.2 % over all stands); the nose tip of an aircraft stopped at a hold is 2-8 m past
  the line.

### Round 5 (2026-12-21; BV-1 to BV-7)
All of it is display except the short-move rule; the commit path is unchanged: 0 of 2,520 compared movements differ, and two whole
days of the scheduler give the same commit hashes.
- **BV-1 heights**: runway and air poses stood on the AIP runway profile, taxi poses on the flat drawn ground: steps of up to 0.46 m at
  the runway joins and wheels up to 0.5 m under the drawn runway. Every phase now uses `groundY`.
- **BV-2 attitude**: evalTraj returned sfo3d's target values without its rates (pitch 8° → 12° in one frame at lift-off, up to 5° at
  the flare, gear, flaps and spoilers at once, climb at the full 7° at once). They are now ramps of t, and the climb starts and ends
  with a parabola (§3.3).
- **BV-3 stand heading**: the pose at the stand followed the lead-in, up to 5.3° off the parked pose (4.5 m at the tail of a B77W at
  stand 313). The stand alignment now ends on the stand heading (`route.standDir`); slip in the stand zones stays the same (max 21.4°).
- **BV-5 short moves**: most moves of under 0.9 m from rest to rest crept at 1 cm/s; now 10 cm to 1 m take 1.5-2.1 s (§3.3).
- **BV-4, BV-6, BV-7**: wider comparison figures (round 4 above), the missing transition curves listed as a limit (§7), stale numbers
  in D1, D11 and §8 corrected.
- **Tests**: `test_traj` 32 → 37 rows. Six rows are new (joins in height, attitude and configuration; wheels on the ground; the
  rates; the configuration at the marks; the parked pose, which replaces the lead-in chord row; short moves). Run against the
  round-4 code, all six fail and the others pass.

### Round 6 (2026-12-22): smooth steering, second ways, clearances
- **Steering**: at the ends of the arcs the yaw rate jumped by up to 23°/s and the nose wheel by up to 87° within 0.1 s. The main gear now
  follows the centreline averaged over ±half a wheelbase (§1.2, D25), the speed also keeps the nose wheel at 18°/s. The track stays within
  0.5 m of round 5's (0.57 m in one of 0.54 M wide-body samples of 20 Nov); the poses at the stand and at the line-up point stay
  within 13 mm; the push end changes on purpose (below). Whole days before and after: §5. Commit hashes change.
- **Second ways** without taxiway C and without D are in the table (§1.3) and equal live routing; routers on one graph share their data (§1.1); the
  exit model no longer looks at the second exit when the first is drawn. Results of the last two points: identical routes, identical commit hashes.
- **Push end and taxi start**: the aircraft stands straight at the push end, and the taxi begins in that direction (§1.2, §2.2). Before, both could be off by
  up to 50° and 25° where a push ends in a bend: the drawn start-up pose was not the one the router had checked, the nose wheel jumped, and the body swung
  back as the taxi began (606 and 313 by 12-16°).
- **Pushes** end clear of parked aircraft (§2.2, D26): no start-up pose is within the class limit of a parked aircraft
  any more. 224 / 225 and 267 / 268 cannot be helped by routing (§7).
- **`bodies.js`**: the wing starts at the fuselage side (§7).
- **Tests**: `test_router` 59 → 63 rows, `test_traj` 37 → 41.

### Round 7 (2026-12-22): review of the landing roll, the climb-out and the business jets
- **Speeding up after the landing (D8).** The cap of the exit arc (about 18.5 m/s) was followed by the 25 m/s of the rapid-exit links, so three of four aircraft became faster again
  behind the arc, by up to 6.4 m/s on 20 Nov (357 of 399 landings by more than 0.5 m/s). `landingCaps` in `groundTraj`: on the way off the runway a cap never lies above the ones
  before it until they are down to 12 m/s. The time this costs comes back with a_lat 1.5 instead of 1.25 m/s² on the rapid exits [inf]. Now: 0 landings on the nine days of the
  suite rise by more than 0.5 m/s (row `rollUp`). Narrow-bodies within 50 s: 86 / 92 / 90 / 90 / 89 % on 10 / 12 / 13 / 14 / 20 Nov (76 / 89 / 86 / 78 / 77 % before).
- **Climb-out.** Everybody climbed at 7° and flew level at 3,000 ft for over a minute: 100 s after lift-off all 401 departures of 20 Nov stood at 917 m. Now the angle depends on the type
  (§4.3) with ±0.6° per movement and is kept to the fade: 55 different heights, 1,279-1,840 m (row `climb`). Only heights and pitch: the commit does not read them.
- **Approach attitude.** One step at Vapp 75 m/s gave 1.5° or −0.5°, so the 777 flew with its nose down. Now by type, 1.8-3.4° nose up (row `approach`); the flare still
  rises to 4.5° without a step (row `pitchRate`).
- **Business jets** moved on the gear of a generic 30 m jet, the G280 on that of an A320. Their size and gear stations are now those of the drawn body: wheelbase 8.67 m for the G280 (12.64 before), 8.88 m
  for the CL60 (12.78). `test_plan.mjs` compares every type of the five plans with the drawn body (0.1 m). C919 and C909 are left out: their own wheelbase is not known here.
- **Route table**: the links are the same; only the recorded parameter `aLatRapidCms2` changed, and with it the md5. Commit hashes change once.
- **Tests**: `test_traj` 41 → 44 rows, `test_day` four rows more, each with a planted fault.
