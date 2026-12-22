# The neighbours' engines: round cowls and real fans on the airliners around ours (22 Dec 2026 22:03Z)

Our 777-300ER and 787-9 are close-up models now. The aircraft next to them at the gates are not: their cowls are polygons with visible corners and their fans are flat pictures or a few crude blades. In both films some of them stand close. **Optional lane: the films do not wait for it.** Time box: four hours from the start of the session;
what is finished and tested by then is merged, the rest is listed. Branch `wf/neighbours`, made from `wf/app-fixes` (c1238f18 or later). Read `00_rules.md` first.

## Which ones, by size in the pictures (longest side in a 2560 px frame)
N799UA 777-200 (3225 px, take-off `p1_tug`), 777-200s of the arrival (`last`, `dock`: 1176, 723, 697 px), N54561 A321neo (776), 757-200 (661), 757-300 (644), 737 MAX 9 (579), 737 MAX 8 (401), 737-800; then the A320 family, A350, A330, E175, CRJ. 787s share the close-up model already.

## Wanted
1. **Round cowls and inlet lips without a new texture layout.** 62 airlines are painted on these layouts, so do not move a texture coordinate and do not repack: split the triangles of zone 2 (engine) round the axis, put the new vertices on the true curve through the old ones (circle, or the flattened circle of a 737) and take their texture coordinates by the same share along
   the old edge. The same for the polished lip. Normals smooth, joints of the cowl stay sharp. Nothing may open: old border vertices to pylon and wing stay where they are.
2. **Real fans** where the model has a flat picture or crude blades: Hayward's generator (`git fetch origin claude/hwd-live-3d`; `hwd3d/docs/shared_aircraft_parts.md`, `export.py fan`, `parts/fan.py`), number of blades, diameter, spinner and **direction of rotation** (`turn`: + 1 clockwise seen from behind) from sources: type-certificate data sheets
   (EASA, FAA), accident reports, dated photographs. Known: GE90 + 1, CFM56-7B + 1, Trent 700 / 800 / 900 / 1000 / XWB - 1. United's 777-200s have the PW4077 / PW4090, its 757s the PW2037 / PW2040 or RB211-535E4, the A321neo the PW1133G (check). Unknown stays + 1 `inf`. Dark duct behind the fan, so that nobody sees through the engine.
   They must turn with the app's own fan motion (`js/anim/wheelspin.js` `findFans`, `stepFans`): extend `findFans` or give it a table, so that both fans are found on every model you change.
3. **As a step that can be run again:** `tools/models/round_engines.py` works on the finished `data/models/<key>.sfom` (it recognises a file it has already done) and is called by `tools/liveries/atlas.py` at the end, like `light_fans.py`. The main session merges other changes of the same files and runs it again.
4. **Cost:** a far aircraft may not get more expensive than needed: at most + 15,000 triangles per model with both fans, `.sfom` at most + 250 kB.
5. **The wing root of the 777-300** (Hayward's finding): 956bbe31 still pulls 18 small triangles there by up to 4.79 m; move this type's aft plug (`cut2`) 0.35 m further aft and let `tools/models/test_wing_stretch.mjs` look from the body radius outward instead of from 0.4 outside it. The Python twin `tools/liveries/common.py` changes with it. The table
   `WING_AFT` moves from `fit.js` to `stretch.js` (a wish of Hongqiao, no change of behaviour).
6. **737-800 cockpit:** done on `wf/cockpit`, not here.

Tests: `test_wing_stretch`, `test_flaps`, `test_gear_rig`, `skin_check.mjs --baseline`, `tools/env/run_gates.sh`, `build.mjs --app`; a new `tools/models/test_round_engines.mjs`: radius of the cowl round to 2 mm at each station, texture coordinates of old vertices unchanged, no new open edge, both fans found, blades count, direction.
Pictures: light ones first (`tools/models/shot_flaps.mjs` with `js/three/dev/hltest.html`; it can show the airline's paint), each type before and after from 15 m in front of the engine; then the film cameras `p1_tug` (take-off, `sfo3d/tools/trailer/takeoff/shotlist.json` on `wf/takeoff-v2`) and `last`, `dock` (arrival, `sfo3d/tools/trailer/takeoff/arrival/shotlist.json` on
`wf/arrival`), copied outside the tree.
Do not touch: `b77w` and `b788` (branches `wf/engines`, `wf/gear`), `js/aircraft/flightdeck*`, `cockpit.js`, gear, flaps, livery designs.
Finish: `sfo3d/neighbour_review/result.md` with pictures (JPEG, under 300 kB each), the table of engines with sources (`obs` / `inf`), what is left. Push. Stop.
