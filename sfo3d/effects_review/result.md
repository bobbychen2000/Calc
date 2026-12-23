# Lane "effects": bridge landings, road traffic, tyre smoke (22 Dec 2026)

## Note to the main session (23 Dec 2026, 03:30Z): for `OPEN_ITEMS.md`, which has no section for this lane yet
| Item | Seen in | Owner, as far as known here |
|---|---|---|
| Small white notch in the dark fuselage line of the 787, at the fairing of the tailplane | arrival film, `touch` and `open` (`after_touch_0114.jpg`, `after_open_0150.jpg`); seen before the merge on `wf/scene`, not looked at again since | 787 livery; look at it after the repaint |
| `traffic.bin` belongs to the road points of `roads.bin`. Heights and flags alone may change: the vehicles take their height from the drawn road. Points added or removed: the app draws **no vehicle at all** (one line in the console, no page breaks). Points shifted sideways with the same number and the same last point: not noticed by the app. After any change of `roads.bin`: `build_traffic.py`, then `test_traffic.mjs`; in a merge take both files from the same build | all pictures with roads | `wf/small-terrain`, then the merge |
| Look of the tyre smoke never compared side by side with photographs or films of real landings | arrival film, `touch` | open; for the review |
| The other points under "Not done" and "Doubts" below | see there | closing list |

Branch `wf/scene-effects`. The arrival view `last` contains no road of the road data (checked by projection): there both pictures are equal. Pictures: `before_*.jpg` = the state this branch started from (4a84109), `after_*.jpg` = this branch; the arrival film's own cameras, 2560 x 1440, real film tool. `after_us101_close.jpg` (14 m above US-101) and `after_airport_roads_close.jpg`
(13 m above the airport's roads) are two extra cameras, 1920 x 1080, to show the vehicles near by.

## Done
**San Mateo-Hayward Bridge.** Both landings reach the ground and the roads go on behind them: CA-92 through Foster City with US-101 and the 92 / 101 interchange in the west, CA-92 past the
toll plaza in the east. No deck ends in the air, the street bridges over the new roads and the Foster City lagoon included (36 open ends closed
with a 10 m slope into the ground, inferred). Deck heights at the landings and behind them are measured (lidar), the profile between the landings is the published clearance and grade.

**Road traffic.** Moving vehicles on the bridge, US-101, I-380, I-280, CA-92, their ramps and the airport's own roads.
- Right-hand traffic in the lanes of the road data. A repeating timetable (1,024 s) gives every vehicle a slot no other vehicle uses, so the picture depends on the time only.
- Cars, SUVs, pickups, vans, box trucks, tractor-trailers and buses at real sizes, plain colours; wheels on the drawn road surface, with its cross slope; between the parapets on the airport's decks; a small soft shadow each, which ends at the edge or barrier of a deck; smaller than
  about a pixel they fade out.
- Files: `js/anim/roadtraffic.js` (where), `js/three/roadtraffic.js` (drawing), `tools/terrain/build_traffic.py` -> `data/terrain/traffic.bin` (291 kB). `?roadtraffic=0` switches it off.

**Tyre smoke.** One puff per main-gear bogie, at the moment the drawn wheels meet the runway, for every landing the app itself has detected (its touchdown event).
- UAL900 in the film: right bogie at T 985.480, left at 985.863 (film event `touchdown`: 985.492); the departing UAL857 makes none. The puff is dragged along at first, drifts with the reported wind and the air under the wing, grows, and is gone 3.0 s after its contact.
- A small ray-marched volume: soft at the ground and at the wheels, lit by the Sun through the smoke, in the shadow of body and wing while the aircraft is above it, with its own soft shadow.
- Files: `js/anim/tyresmoke.js` (when, where), `js/three/tyresmoke.js` (drawing). `?tyresmoke=0` switches it off.

**Wing tips (added after the owner's remark on them).** The tips of UAL900 were drawn as three pieces with kinks. Cause: the 787-9 is the 787-8 model with two fuselage sections put in, and
the aft one moved everything behind station 38.0 m, the last 1.9 m of the swept wing tips included (3.05 m aft). Now the wing outboard of the fuselage hangs on the wing box and takes no part in the
aft section.
- Same fault, same cure: 787-10 (5.49 m), 777-300 (4.79), A350-1000 (2.55), 777-9 (1.76); pressed together instead of pulled: 777-200LR (4.80), 737-700 (2.59: its winglets were slivers), 737-600 (2.47), 737 MAX 7 (1.53).
- Files: `js/aircraft/fit.js` (`WING_AFT`), `js/aircraft/stretch.js` (`wingAft`), the Python port in `tools/liveries/common.py`. Pictures: `wingtips.jpg`.
- **`wf/hero-787` is merged here** (up to e542166, asked for by the owner): its rebuilt 787 has a clean paint edge between white wing and blue tip; engines, pylons, fairings, livery and landing gear
  are its work too. One conflict, the source table in `docs/ATTRIBUTION.md`: rows of both sides kept. `data/models/dock_foot.js` (where the jet bridges meet the fuselage) was made again from the new
  model: only the 787s change, by up to 0.17 m. The `after_*` stills show the merged state, so they differ from `before_*` in the aircraft as well.
- Seen on the merged 787, not touched here (its livery belongs to the 787 lane): a small white notch in the dark fuselage line where it passes the fairing of the tailplane (`after_touch_0114.jpg`, `after_open_0150.jpg`).

- For the merge: `wf/app-fixes` already has the wing rule (3d35452 = 956bbe3 here) and the rebuilt 787, but not the follow-up in ade2cdf (`js/aircraft/fit.js`, `pose(.., true)`): without it the winglet
  tops of the 737-700 stand 5 cm above the published height. `fit.js` merges by itself and keeps it; `data/models/dock_foot.js` conflicts and is simply made again with `node tools/models/dock_foot.mjs`.

## Measured
| | |
|---|---|
| Vehicles | 20,900 in the timetable, about 7,000 on the roads at once; 437 in view from 160 m above the airport towards US-101 |
| Cost of the vehicles | 160 m above the airport: 4 draw calls, 28,000 triangles (of 2,365 and 7.9 million), 0.30 ms of processor time per frame. 14 m above US-101, 33 of 567 vehicles in full detail: 14 draw calls, 50,000 triangles (of 2,057 and 6.3 million), 0.51 ms |
| Cost of the smoke | 3 draw calls while a puff is in the air, none otherwise; 0.004 ms of processor time per frame |
| Whole frame, on against off | no difference above the spread of the runs (1280 x 720, software renderer: 2.46-2.70 s with, 2.54-2.63 s without vehicles; 1.53-1.65 s with, 1.63-1.69 s without smoke). A real graphics card was not available here |
| Start of the app | 343 kB more to load (timetable 291 kB, roads behind the landings 52 kB); the timetable is unpacked in 0.12-0.16 s |
| Traffic flow against the counts | through lanes 12 % below the counts on average; bridge about 6,440 vehicles an hour both ways (count x 6 %: 6,240) |
| Drawn road minus wheel | -0.009 to +0.005 m for 98 % of the vehicles; single worst values -0.37 and +0.86 m |

## Checks
| Check | Result |
|---|---|
| `node --no-warnings tools/terrain/test_traffic.mjs` (new) | passed: 539 moments over the whole timetable, no vehicle through another; none on the wrong side; same time, same picture; on decks no shadow ends beside the road (without the limit 15 of 3,136 did) |
| `node --no-warnings tools/live/test_tyresmoke.mjs` (new; runs the app's traffic engine on the recording) | passed: 9 landings in 16 minutes, all 9 with smoke, none without a landing; UAL900 right first, left 0.26 s later; gone after 3 s |
| `node --no-warnings tools/models/test_wing_stretch.mjs` (new) | passed: on all 18 stretched and shortened types the aft section changes no wing edge and moves the tail by its full length; with `--old` (the rule as it was) 9 of the 18 fail |
| `python3 tools/models/check_dims.py` | 0 unexplained deviations; against the state before, one row differs: winglet bottom of the 737-700, 0.05 instead of 0.08 m from the published height |
| `tools/env/run_gates.sh` | exit 0, same output as before this branch |
| `node tools/models/test_gear_rig.mjs` | passed |
| `node tools/build3/build.mjs --app` | builds; `vendor/three/three.module.js` unchanged byte for byte |

## Sources
Rows in `docs/ATTRIBUTION.md`. Bridge: OpenStreetMap (ODbL), USGS 3DEP lidar and elevation models (public domain), NOAA chart clearance. Traffic: Caltrans Traffic Census 2023 (AADT, truck AADT,
ramp volumes). Wind: the METAR the app uses. **Inferred, not observed:** the 6 % of a day's traffic in one Sunday early-afternoon hour, speeds, exit shares, vehicle mix and colours, every single
vehicle; size, time course and opacity of the smoke.

## Changes outside new files
`js/live/app.js` (one import, one line), `js/three/renderer3.js` (creation, per-frame update, debug numbers), `js/world/terrain_data.js` (loads `traffic.bin`), `js/world/terrain_roads.js` (hands on
the road strips it has built). For the wing tips: `js/aircraft/fit.js`, `js/aircraft/stretch.js`, `tools/liveries/common.py`. None of them is on another lane's
list in brief 60.

## Not done
- The toll plaza's canopy and booths at the eastern landing; the traffic passes there without stopping.
- City streets have no traffic, and nobody changes lanes.
- On the airport's roads no vehicle is shown under the International Terminal (vehicles start and end at the building's edge), nor on short stretches where the modelled deck stops for a few metres.
- The look of the smoke was not compared side by side with photographs or films of real landings.

## Doubts
- Two freeway ramps end 1.7 and 1.8 m above the coarse terrain near Holly Street, about 10 km from the airport (seen from behind only). Around the terminals 21 ends of older strips (car park and
  terminal decks among them) end 1.2 m or more above the terrain mesh, as before this branch; whether a building meets each of them was not checked.
- The strips of the two directions of US-101 overlap at the median in the road data; vehicles in the innermost lanes were moved apart and stand up to 1.8 m beside the drawn lane there.
- The smoke follows the drawn wheels. For the nine landings of the test they meet the runway 0.2 to 0.8 s after the traffic engine's own touchdown moment (UAL900 in the film: 0.01 s before the
  event of the film's list).
- The eastern shore's terrain ends in a straight cut near x = 19,250 m, as before; the road itself goes on to x = 22,000 m.
- Milliseconds were taken with a software renderer; they show that nothing gets clearly slower, not what a real graphics card needs.
