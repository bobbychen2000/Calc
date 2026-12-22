# Aircraft parts of the three airport projects, compared by Hongqiao

> This is Hongqiao's comparison, the evidence behind its votes. **The shared list that all three sign is `LIST.md` in this folder.** Files marked **(new)** are finished on a work copy and are pushed when their tests have passed; `js/aircraft/rig.js` and `js/live/touchdown_fx.js` are on the branch since 6d564738.
> For lengthened types SFO names commit 956bbe31 on `wf/scene-effects` as its newest version, with a test; take that one, not the older 7631d753.

One place that says which project has the best version of an aircraft part, where it is, and how to take it over.
State: 22 December 2026. The parts were compared with pictures from the same camera, with counts, and with the tests of each project.

The three projects live in one repository, each on its own branch.

| Project | Folder | Branch (without its prefix) | Work on aircraft parts that is not merged yet |
|---|---|---|---|
| San Francisco | `sfo3d/` | `sfo-live-3d-handoff-er667m` | `wf/hero-777`, `wf/hero-787`, `wf/flaps`, `wf/arrival`, `wf/app-fixes` |
| Hongqiao | `sha3d/` | `sha-live-3d` | none, but files marked **(new)** below come with the next commit |
| Hayward | `hwd3d/`, and the PC-12 project in `pc12/` | `hwd-live-3d` | none |

**The rule.** Whoever changes a shared part adds or corrects its line in this file, in the same commit. The line names the file, the function, the test and what got better.
A part that another project has taken over is changed first where it lives. The copy says in its first line: `// taken from <project>@<commit> <path>`.

**Model files belong to their textures and their code.** A new `.sfom` under an old name breaks the project that did not ask for it: its liveries no longer fit the atlas, and code that looks for parts finds none.
Hongqiao reads its models from `sfo3d/data/models/`. San Francisco's new files on the `wf/hero-` branches have the old names `b77w.sfom` and `b788.sfom`. So before those branches reach a folder that Hongqiao reads, either Hongqiao keeps its own copies, or the new files get new names.

| File | Size, bytes | MD5 | Used by |
|---|---|---|---|
| `b77w.sfom`, old | 833,340 | `5b7ed81e...` | Hongqiao, San Francisco main |
| `b77w.sfom`, `wf/hero-777` | 1,407,144 | `28c32920...` | San Francisco |
| `b788.sfom`, old | 413,137 | `ca1fe8d4...` | Hongqiao, San Francisco main |
| `b788.sfom`, `wf/hero-787` | 1,087,756 | `59f8cefc...` | San Francisco |

## Overview

| Part | Best version | Where | Older versions in | Size of the job to take it | Licence |
|---|---|---|---|---|---|
| Fan of the 777 (GE90-115B) | Hongqiao | `js/aircraft/fan_ge90.js`, `fan_ge90_glsl.js` **(new)** | San Francisco (`wf/hero-777`) | small | own |
| Fan and nacelle of the 787 | San Francisco | `tools/models/hero_787.py` on `wf/hero-787` | Hongqiao, San Francisco main | medium | code: own; result: GPL-2.0 |
| Exhaust, pylon of the 777 | Hongqiao | `js/aircraft/detail_engine.js` **(new)** | San Francisco | medium | own |
| Size and place of the 777 nacelle | San Francisco | `tools/models/hero_777.py` `cowl_r`, `lip_profile`, `nacelle` on `wf/hero-777` | Hongqiao | medium | code: own; result: GPL-2.0 |
| Wing tips (sharklet, fence, split tip) | Hayward (method only) | `tools/models/fleet/lib/wing.py` `winglet()` | San Francisco, Hongqiao: `js/aircraft/model.js` `tipDeviceData` | small | own |
| Wing tip in one piece on lengthened types | San Francisco | `wf/arrival`, commit `7631d753`, `js/aircraft/stretch.js` | Hongqiao (right for all types it flies) | small | own |
| Flaps, slats, spoilers, all airliners | San Francisco | `js/aircraft/highlift.js`, `highlift_table.js` on `wf/flaps` | Hongqiao (777-300ER only) | medium | code: own; result: GPL-2.0 |
| Flaps, slats, spoilers, 777 close up | Hongqiao | `js/aircraft/detail_wing.js` **(new)**, `rig.js` `rigPose` | San Francisco | medium | own |
| Wheels that turn, with exact blur | Hongqiao | `js/aircraft/rig.js` `rotorMesh`, `rolled`; `detail_rotor.js` **(new)** | San Francisco `js/anim/wheelspin.js` | medium | own |
| Finding wheels in a model | San Francisco | `js/anim/wheelspin.js` `findWheels` | Hongqiao `rig.js` `findParts` | small | own |
| Landing gear, 777 close up | Hongqiao | `js/aircraft/detail_gear.js` **(new)** | San Francisco | medium | own |
| Landing gear, 787 and other types without one | San Francisco | `js/aircraft/model.js` `GEAR_787`, `gear787()` on `wf/hero-787` | Hongqiao, San Francisco main | medium | own |
| Gear without spikes while it moves | San Francisco | `js/live/models.js` `splitGearRoles` on `wf/app-fixes`, commit `c65b9ac0` | Hongqiao | small | own |
| Order of doors and legs, folding braces | Hayward | `js/aircraft/kinematics.js` `gearSequence`, `solveKnee` | San Francisco | small | own |
| Belly doors of the 777, hinged at the keel | Hongqiao (planned repair) | `js/live/models.js` `gearPivots`, `js/shaders/aircraft_real.js` | San Francisco | small | own |
| Door outlines in the paint | San Francisco | `hero_777.py` `door_lines`, `hero_787.py` `_doors` | Hongqiao | small | code: own; result: GPL-2.0 |
| Tyre smoke | Hongqiao | `js/live/touchdown_fx.js` `puffs()` | San Francisco `js/shots.js` `smokeFor` (fixed film shots only); Hayward has only the shader | small | own |
| Cockpit windows, airliners | Hongqiao | `js/shaders/aircraft_real.js` `shadeSkin`, `skPit` **(new)** | San Francisco | medium | own |
| Cockpit and cabin with real geometry | Hayward | `js/aircraft/detailed.js`, `tools/models/fleet/lib/{glazing,interior}.py`, `pc12/model/` | - | large | own |
| Livery painter and drawings | Hongqiao | `tools/liveries/` | San Francisco `tools/liveries/` | medium | code: own; result: GPL-2.0 |
| Packing of the livery atlas | San Francisco | `hero_777.py` `patch_atlas`, `skyline` | Hongqiao | medium | code: own; result: GPL-2.0 |
| Close-range skin (distance fields) | Hongqiao | `tools/liveries/skin.py`, `js/live/skin.js` **(new)** | - | large | own |
| Paint as curves and bands | Hayward | `tools/models/fleet/lib/livery.py`, `js/aircraft/livery_tables.js` | - | small (tables), large (shader) | own |
| Lamps: which burn when, how bright | San Francisco | `js/env/aircraft_lights.js` | Hongqiao, Hayward (forks, nearly equal) | small | own |
| Lamps hidden by the own aircraft | Hayward | `js/aircraft/glb.js` `lampTables`, `lampVisState` | San Francisco, Hongqiao | medium | own |
| Pictures of a model without a browser | Hongqiao | `tools/aircraft/{sfom,pose,raster}.mjs` | - | small | own |

"Own" means the owner's own code and shapes. "GPL-2.0" means that what comes out contains parts of a FlightGear model (see Licence below).

## Axes and units

Most errors in taking a part over come from this table. Every rotation is right-handed in the axes named here.

| | San Francisco | Hongqiao | Hayward | PC-12 project |
|---|---|---|---|---|
| World | x east, y up, z south, metres | the same | the same | - |
| Heading | **radians** (`js/live/traffic.js` `hdgVec`) | **degrees** true (`js/geo.js` `hdgVec`) | degrees true (`js/geo.js` `hdgVec`) | - |
| Aircraft in the app | x forward, y up, z starboard, metres; origin on the ground between the main wheels | the same | the same | - |
| Model file | `.sfom`: x forward, **nose at 0, aft negative**, y up, z starboard | the same files | glTF: X starboard, Y up, **Z aft** (station), metres, ground at Y = 0 | Python: x = station aft of the datum, y starboard, z up |
| Unit of a model file | about 1 m, not exactly | the same | 1 m | 1 m |
| From model to metres | times `T.L / dims.L` (`T.fit.s`), after the stretch | the same | none | none |
| 777-300ER | 1.00689 model units = 1 m of the real aircraft | the same | - | - |
| From model to app | `LiveAircraft.placement()` | the same | `local = (-Z, Y, X)` (`glb.js`) | `X = y, Y = z, Z = x` (`cad/glb.py`) |
| Part number of a vertex | fraction of `extra.x`: class x 0.05 + number x 0.0005 | `extra.x` = 16 x part + zone + leg x 0.05 | glTF node with `extras.pivot` | the same as Hayward |
| Zones | 0 body and wing, 1 fin, 2 engine, 3 gear, 4 gear door, 5 glass, 6 light, 7 pylon, 8 inside | the same | material number | node names |
| Gear | 1 down, 0 up | the same | the same | `retract` in degrees |
| Flaps | 0 to 1, share of the lever way; 0.35 = take-off | the same | degrees | degrees |

- **Stretched types.** One model serves several types. Always call `applyStretch` (`js/aircraft/stretch.js`) before you measure on the drawn aircraft. Look for parts on the mesh **before** the stretch, and compute hinges and axles after it.
- **Stored days (Hongqiao).** The files in `data/sha_sim_days/` are valid only for the exact text of `js/aircraft/fit.js`, `types.js`, `js/geo.js` and the simulator. A change of one character there makes the app refuse them.
  Put changes of the shape into `stretch.js`, `rig.js` or `models.js`, or build the days anew.
- **Colours** are linear in shaders and tables, sRGB in textures.

## Licence

- The aircraft models (`.sfom`) are converted FlightGear models, **GPL-2.0** or later. Everything cut out of them, and every texture painted on their surface detail, is GPL-2.0 too. That covers the new 777 and 787 of San Francisco, the cut flaps, and all livery textures.
- Code and geometry made only in code (fan, close-up detail, drawn gear, smoke, painter, Hayward's fleet and the PC-12) are the owner's own work. Names and signs of airlines are trademarks and stand only for recognition.
- Photographs were used for looking and measuring. None is in the repository.

---

## 1. Engine and fan blades

**777: fan.** Hongqiao, `js/aircraft/fan_ge90.js` (form) and `fan_ge90_glsl.js` (look). 22 blades, hub, spinner with its white comma, casing. It started from the blade of San Francisco's `hero_777.py`.
- *Needs:* nothing. No import, no WebGL. Metres of the real engine, origin on the axis in the inlet plane, x forward, y up, z starboard. Fan radius 1.6256 m, tip 1.24 m behind the inlet plane. The GLSL chunk needs a function `fgSky(direction, lod)` and the sun in engine axes.
- *Take it over:*
  1. Copy both files.
  2. For plain triangles call `fanMesh()`, `hubMesh()` and `caseMesh()`; place them at the axis of your engine and scale by your model units per metre.
  3. Turn the fan by the angle a: (y, z) = r (cos a, sin a), + is counter-clockwise seen from the front.
  4. For a fan at speed, draw `shellMesh()` with the chunk `FAN_GLSL` and the table `fanForm()` as a float texture. `js/aircraft/detail_fan.js` shows it.
- *Tests:* `tools/aircraft/check_glsl.mjs`. A test of the form alone is still missing.
- *Limits:* shapes read off photographs, about 1 cm. In Hongqiao's present, slightly narrow nacelle it is drawn at 0.97 of its size.

**777: exhaust, pylon, strake.** Hongqiao, `js/aircraft/detail_engine.js` `engine(K, E, wing)`: duct with depth, light core cowl with hatches, titanium nozzle, vented plug, heat shield. Better than San Francisco's dark core.
E = { x0 lip of the fan nozzle, y, z axis, r } in model units.

**777: nacelle.** San Francisco has the right size: 3.96 m wide, about 5.15 m long, axis 9.61 m from the middle. The old model, which Hongqiao still uses, is 3.71 m wide and 5.7 m long. Two side photographs give a ratio of length to width of 1.30 and 1.33; the old model has 1.5.
- *Take it over without a new file:* move the vertices of zone 2 when the model is loaded, with the profile `cowl_r` of `hero_777.py`. The fan, the skin's cowl chart and `detail_engine.js` must change in the same step.
- *Limits of San Francisco's version:* the joint of the fan cowl sits at 2.60 m; photographs put it at 63 % of the length, about 3.26 m.

**787: whole engine.** San Francisco, `tools/models/hero_787.py` on `wf/hero-787`: round lip, 20 chevrons, fan of 18 blades, lofted pylon.
- *Take it over:* run the tool with `NSEG = 80` instead of 200: 80,000 triangles and 860 kB instead of 107,000 and 1.09 MB, and no difference seen at 15 m. The atlas is new, so every 787 livery must be baked again in the same commit.
- *Limits:* no far version of the mesh. The tools stop with NumPy 2 (`ndarray.ptp` twice and a two-dimensional `np.cross` in `tools/liveries/atlas.py`).

## 2. Wing tips and winglets

**Method:** Hayward, `tools/models/fleet/lib/wing.py` `winglet()`. The tip grows out of the last wing section: a sleeve, a bend, a straight blade, and the section turns along the path. So it has a real thickness and no kink.
- *Needs:* leading edge, chord, height, sweep, dihedral and thickness of the wing about 1 m inside the tip. Metres.
- *Take it over for airliners:* write the path law as a JavaScript function that returns `{ pos, nrm, uv, col, ext, idx }` like `tipDeviceData` in `js/aircraft/model.js`. A trial at Hongqiao gave a sharklet of 1,400 triangles per side and a span of 35.87 m (published: 35.8).
- *Tests:* `tools/sim/test_day.mjs` calls `tipDeviceData` without a wing section, so keep a fallback.
- *Older version:* San Francisco and Hongqiao share the present `tipDeviceData`. Its sharklet has no thickness in the upper part and a kink at the wing.
- *Known faults of the models:* the A319, A320 and A321 have **no** tip fence, although notes in both projects say so. The 777-300ER has a small fence that the real aircraft does not have; Hongqiao hides it close up.

**Lengthened types:** the plug in the aft body must not move the outer wing. San Francisco's rule (`wf/arrival`, commit `7631d753`) is right for all types: outboard of 1.25 body radii and ahead of the tailplane nothing moves. Put it into `stretch.js` only, not into `fit.js`.
*Test:* displaced wing vertices must be 0 for every type.

## 3. Flaps, slats, spoilers

**All airliner models:** San Francisco, `wf/flaps`, `js/aircraft/highlift.js` with `highlift_table.js`. It cuts 5 to 9 surfaces per side out of the wing and makes the noses, coves and end faces that were hidden. The height of each flap is solved so that the slot stays 3.5 % of the flap chord.
- *Needs:* the mesh **before** the stretch, x forward, model units. Pure arithmetic.
- *Take it over:*
  1. Copy both files unchanged.
  2. `cut = cutHighLift(key, mesh)`; then stretch the enlarged mesh; then `rigHighLift(cut, pos, key)`.
  3. Hongqiao: give every surface one of the part numbers of `rig.js` and write the angle and the shift from their table with 17 settings into `rigPose`. No shader change.
  4. Do the cut offline and store the result. In the page it costs 1.0 to 2.8 s of processor time per model.
- *Tests:* `tools/models/test_flaps.mjs` (73 of 73 passed on ten models).
- *Limits:* every angle is marked as an estimate. The A321 has 33 degrees at full flaps in the table; 25 is probably right and must be looked up. Spoilers are one plate per bay. About twice the triangles while the flaps are out.

**777-300ER close up:** Hongqiao, `js/aircraft/detail_wing.js` with `rig.js` `FLAPS`, `SLATS`, `FAIRS`. Double-slotted inboard flap, flaperon, aileron, seven spoiler panels with ribs, slats with a hollow back, long fairings.
- *Take it over:* `buildDetail(M)` and `join(M, D)` (`detail_77w.js`); `rigPose(rig, state)` gives a 3 x 4 matrix per part.
- *Tests:* `tools/aircraft/test_rig.mjs`.
- *Limits:* only for the old `b77w.sfom`, because the parts are found by their triangle counts. The slot above the inboard flap was 0.40 m wide; the values `main.y [0, 0.10, 0.06]` and `flaperon.y [0, 0.03, 0.05]` close it to 0.11 m.

## 4. Wheels

**Turning and blur:** Hongqiao, `js/aircraft/rig.js` (`rotorMesh`, `motionOf`, `rolled`) and `detail_rotor.js`. The angle follows from the distance rolled, so the same instant always gives the same picture. The blur is a closed formula (`marks()` in the shader). Tyres flatten under load.
- *Needs:* `rig.wheels = [{ c, r, w, group, face }]` in model units, and a speed for each group.
- *Take it over:* `rotorMesh(rig)` gives plain arrays. Copy `marks()` into your own shader. Write a small function that returns the distance rolled at an instant.
- *Tests:* `tools/aircraft/test_rig.mjs`.
- *Limits:* the shader uses Hongqiao's includes for shadow, fog and lamps. San Francisco's three.js version needs it as nodes. `rolled()` reads the trajectories of Hongqiao's simulator.

**Finding the wheels:** San Francisco, `js/anim/wheelspin.js` `findWheels`. It goes by shape and finds 14 of 14 on both 777 models. On the 737 it also counts four hubs; keep the hub rule of `rig.js` `findParts` after it.
Its `stepWheels` adds up angles from frame to frame. Do not take it for films.

## 5. Landing gear and its retraction

**777-300ER close up:** Hongqiao, `js/aircraft/detail_gear.js`: legs with chromed pistons, brakes, hoses, folding braces, trucks, framed bays. 19,000 triangles per main leg with truck. Joints come from the model (`gearPivots`).

**Types without a gear of their own (787, and A320 / A330 / A350 with other numbers):** San Francisco, `wf/hero-787`, `js/aircraft/model.js` `gear787(D, T, X, hi)`.
- *Needs:* `Geo` and `earcut` of `js/geom.js`. Metres, ground at y = 0, x forward. About ten numbers per type (tyre, axles, rim, the same for the nose).
- *Take it over:* move the function and its table into a file of its own. Call it in `buildAircraft` for the types in the table. Make a light version for traffic: the full one has 73,512 triangles, the present simple gear 3,516.
- *Limits:* the braces are rigid. No bays. Only the 787's numbers are read from the maker's manual.

**No spikes:** San Francisco, `wf/app-fixes`, commit `c65b9ac0`, `splitGearRoles`. It gives a triangle that joins two moving parts corners of its own. Without it lines of up to 37 m show on the distant 777 and up to 20 m on every 737 while the gear moves.
- *Take it over:* call it in `decodeModel` after the roles are known. At Hongqiao first take the part number (16 x n) off `extra.x`, and copy the index array before you change it.
- *Test:* `tools/models/test_gear_rig.mjs`.

**Order of the cycle:** Hayward, `js/aircraft/kinematics.js` `gearSequence`: doors open, legs travel, doors close. For the 777 at Hongqiao, with u = 1 - gear: leg = ease((u - 0.12) / 0.76), door = ease(u / 0.2) x (1 - ease((u - 0.8) / 0.2)).

**Braces with links of unequal length:** Hayward, `solveKnee(A, B, L1, L2, axis, bendRef)`. The solution in `rig.js` `rigPose` is only for equal links.

## 6. Doors and bays

**Belly doors of the 777.** They hinge at the **keel**, not at their outer edge. The FlightGear source has the hinge 0.31 m from the middle and 70 degrees of opening. San Francisco and Hongqiao both inherited the wrong hinge; the legs then pass through the doors.
- *Repair:* in `gearPivots` take the smallest |z| of the door vertices and the lowest y there. In the shader turn the other way, 70 degrees (1.222 rad). At Hongqiao this gives y -3.429, z 0.297.
- *Test:* no triangle of a leg may cut a triangle of a door at 19 positions of the gear. Before: up to 1,156 of 19,326 at one position. After: 0.

**Bays and nose doors of the 777:** Hongqiao, `detail_gear.js` `mainBay`, `doorBack`, `noseBay`.

**Doors of cabin and hold in the paint:** San Francisco, `hero_777.py` `door_lines` with `MAIN` and `CARGO`, `hero_787.py` `_doors` with `DOOR_ST` and `DOOR_FORM`, all from the makers' manuals. One thin rounded outline per door, darkness 0.38.
Other textures show broken pieces of doors from the source model. Set `detail0` to 1 around a door before you draw it. The best doors close up are in Hongqiao's skin (section 9).

## 7. Tyre smoke

Hongqiao, `js/live/touchdown_fx.js` `puffs(L, dt, wind, n, seed)`. Returns points with size and opacity, always the same for the same instant.
- *Needs:* `L = { p, f, v, track, arm, heavy }`: place, direction, m/s, metres between the legs, half length of a truck, size 0 to 1. Metres in the world.
- *Take it over:* copy `SMOKE`, `hash` and `puffs`. Push a function that returns the points into `scene.smokeFns`. All three projects have that hook and the smoke shader (`js/shaders/sprites.js`).
- *Older version:* San Francisco's `smokeFor` in `js/shots.js` works only for its two fixed landings; its live traffic has no smoke.
- *Limits:* sizes and times are estimates after videos. The function shares its file with the registration of the wheel shader; it should get a file of its own.

## 8. Cockpit and windows

**Airliners:** Hongqiao, `js/shaders/aircraft_real.js`: `shadeSkin` kind 1 (seal, post, reflection) and `skPit` (the room behind the panes, computed per pixel, no triangles). Cabin windows with reveal and blinds in `skBody` / `shadeSkin`.
- *Needs:* for every pane the distances to its sides (`js/live/skin.js` `skinAttribute`), the sky, the sun in model axes.
- *Limits:* one airline and type so far. Body height and place of the glass are fixed numbers.
- *Known faults of the models:* the 777's cockpit lining stands out through the skin near the panes (remove it, or move it 2 cm inwards as `hero_777.py` `process()` does). The A330's panes come as white paint; Hongqiao's loader turns them into glass (`js/live/models.js`, texture 11). The 737 and 787 have holes instead of panes.

**Real interiors:** Hayward, `js/aircraft/detailed.js` (`GLASS_FS`, `ACOBJ_FS`) and `tools/models/fleet/lib/{glazing,interior}.py`; PC-12: `pc12/model/{cockpit_glazing,interior}.py`. The most convincing cockpit from 5 to 15 m.
- *Costs:* 17,846 triangles for a flight deck and 6,300 per seat, programs of its own, blended draws. Right for one aircraft beside the camera, not for an airport.

## 9. Livery painter and textures

**Painter and drawings:** Hongqiao, `tools/liveries/{paint,windows,kit,bake,merge,check}.py` and `brands/*.py`: 25 airlines, 62 textures, every colour with its evidence. It is a wider version of San Francisco's painter: with three switches off it writes the same bytes (`check_fork.py`). It ran unchanged on both new models of San Francisco.
- *Needs:* Python 3 with NumPy and Pillow; a `.sfom` with its atlas; fonts.
- *Take a drawing over:* `kit.py`, `bake.py` and the file of the airline; `python3 tools/liveries/bake.py CODE --types TYPE --draft`.
- *Tests:* `check.py`, `test_liveries.mjs`.
- *Limits:* folders are fixed in `common.py`. Three drawings are tied to one type: one stops on the 777, two place the tail symbol in metres of the A330.

**Packing of the atlas:** San Francisco, `hero_777.py` `patch_atlas()` and `skyline()`. More texels for the sides and the fin, fewer for hidden parts. Tried by Hongqiao on five more models: 1.5 to 1.75 times as sharp at the same size.
A model and **all** its textures must change in one commit.

**Two sizes per aircraft with a memory budget:** Hongqiao, `js/aircraft/liveries.js` `liverySteps()`, `js/live/models.js` `sharpLivery()`.

**Close-range skin:** Hongqiao, `tools/liveries/skin.py`, `skins/CES_b77w.py`, `js/live/skin.js`. One picture of distances: joints, doors, windows, titles at 110 texels per metre, stains. Sharp at 2 m. 0.7 MB to load, 45 MB of graphics memory while worn.
- *Take it over:* write a file in `skins/` with the places of doors, windows and joints; bake it; add it to `SKINS`.
- *Limits:* the shape of the 777 (edges of wing, fin and tailplane, axis of the body, cowl) stands as numbers in three files. They must lie on the drawn model. `tools/aircraft/test_skin_shape.mjs` (planned) cuts the mesh and compares. An example of what goes wrong: until 22 December the leading edge of the fin stood 2 m too far forward, so the tail symbol sat 0.9 m too far forward and the bare metal edge was missing. Right: 61.20 + 0.907 (y - 3.0) in model units.

## 10. Paint shader

**Imported models:** `js/shaders/aircraft_real.js`, zones by vertex and a livery atlas. San Francisco and Hongqiao share it; Hongqiao's has moving parts and the skin in addition.

**Curves and bands:** Hayward, `tools/models/fleet/lib/livery.py` `band()` and `js/aircraft/livery_tables.js` (palettes, layouts). Stripes and two-tone schemes from a few hundred bytes, filtered by their exact share of the pixel. Good for business jets and light aircraft. It cannot draw letters.
- *Limits:* the shader is a design only (`hwd3d/docs/phase3_fleet_design.md`, section 3). The tables and the band formula can be used now.

## 11. Lamps on the aircraft

**Which lamps burn, colours, sectors, flashes:** San Francisco, `js/env/aircraft_lights.js`, after 14 CFR 25.1385 to 25.1401. Hongqiao and Hayward have forks of it; only the air model and one constant differ.
- *Needs:* the places of the lamps in metres of the aircraft: `lightAnchors` in `js/live/models.js`, or fixed ones. No WebGL.

**Lamps hidden by wing, body, flaps or gear:** Hayward, `js/aircraft/glb.js` `lampTables(model)` and `lampVisState`. A small table of directions per lamp, made once per model. *Limits:* made for its glTF models; for `.sfom` it needs the triangles as a list.

**Lamps as things to look at (777):** Hongqiao, `js/aircraft/detail_small.js` `rootLamps`, `tipLamp`, `aerials`.

---

## What has to change so that a part can be taken without the app

- Everything in `js/aircraft/` should stay free of WebGL, `window` and settings objects. Places that still break this: `RIG` and `DETAIL` in `rig.js` (settings that the app changes), `rounder.cut` in `detail_77w.js` (a list kept on a function), the import of `fit.js` in `stretch.js`.
- A shared file starts with: what it is, axes, units, what goes in, what comes out, sources, and which numbers are estimates.
- Every shared part has a test that runs with `node <file>` and needs no recorded day, no browser and no other project.
- Parts of a model are found by place and shape, not by triangle counts.
- Folders are arguments (`--models`, `--out`), not constants.
