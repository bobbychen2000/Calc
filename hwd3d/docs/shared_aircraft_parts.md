# Aircraft parts shared by the three airport simulators

For whoever works on aircraft in `sfo3d` (San Francisco), `sha3d` (Shanghai Hongqiao) or `hwd3d` (Hayward). What exists, who has the best version, how to take it. Pictures: `docs/shared/aircraft_parts_1.jpg`
(engines, propeller, rotor, flight deck, winglets) and `aircraft_parts_2.jpg` (wheels, gear cycle, flap travel; its main legs still show the older brace that folds above the leg, to be redrawn), both drawn by the command below with invented numbers.

## 1. One of ours in three commands

```bash
git fetch origin claude/hwd-live-3d
git archive origin/claude/hwd-live-3d hwd3d/tools/models/fleet/parts hwd3d/tools/models/fleet/lib hwd3d/tools/models/kernel hwd3d/js/aircraft/parts_kin.js | tar -x -C /tmp
python3 -B /tmp/hwd3d/tools/models/fleet/parts/export.py nacelle blades=20 dia=2.4 --axes=xfwd --out=. --sheet      # nacelle.glb + nacelle.json + nacelle.jpg
```

These four paths are all it needs (900 kB; Python 3.10+, numpy, scipy; Pillow for pictures). Nothing enters your branch. To keep the source in your branch use `git checkout origin/claude/hwd-live-3d -- <the same four paths>`.
Elsewhere on disk: `FLEET_DIR=<folder with lib/>`; the kernel must stay at `lib/../../kernel`.

- `export.py --list`, `export.py <part> --help`: parts and parameters. `key=value` sets one. `--side=L` port twin, `--fast` half the grid, `--name=`.
- The `.glb` is core glTF 2.0: one node a part, float32 positions and normals, plain materials, no extension, no texture (Khronos validator: no error, no warning on all twelve).
- `--axes=xfwd`: x forward, y up, z starboard, the aircraft frame of all three simulators. Default: glTF axes, X starboard, Y up, Z aft.
- The `.json` holds size, axes, origin, triangles, pivots, materials, parameters, licence. For a leg also `fit`: the outline of the opening on your lower skin, with a point every
  8 cm where that skin is not level; how high the skin must lie; what the well needs above the bearing, over the leg (`slot_needs`) and over the wheels (`bay_needs`, from `bay_from` inboard of the leg).
- It holds `warnings` when your numbers give a flap that cuts the wing, or a leg, wheel, brace or door that goes through the lower skin, the walls or roof of the well, or each other. Nine positions of the travel are
  looked at, with the skin going on 1.3 m outboard of the opening. No text there = nothing was found. The upper skin is looked at when you say where it is (`wing_top` or `skin_file`); `fit.upper_skin` says whether it was.
- Defaults are a generic part. No number stands for a named aircraft or engine: put in your own and note their source.

| Part | What you get | Triangles, default (`--fast`, fewer details) | Nodes that move |
|---|---|---|---|
| `fan` | swept, twisted, cambered blades with thickness, metal leading edge, spinner (cone, coniptical, ellipse), spiral; 18-22 wide-chord or 30-44 narrow blades with a part-span ring | 12,200; 435 a blade (`detail=1`: 6,300; `detail=3`: 27,600) | `spin` |
| `nacelle` | lip, cowl, inlet barrel, fan, nozzle `separate` or `mixed` with lobes, plug; `flat=` underside | 35,800 (11,700) | `spin` |
| `propeller` | spinner, blades with twist and thickness law, tip bands | 13,300 | `spin`, `pitch` |
| `rotor`, `tail_rotor` | teetering, articulated or bearingless head, links, mast; open or shrouded tail rotor | 9,900 / 2,200 | `rotor`, `blade_flap` |
| `wheel`, `nose_wheel` | tyre flattened where it stands, real holes, brake; single or twin; `rolling=1` round tyre | 15,100 / 21,100 (4,900) | `wheel` |
| `gear_main` | oleo or trailing arm, `axles=1..3` (bogie), side brace that folds flat beside the leg, three doors (on the leg with its rods, hinged at the outer edge, under the wheels), a well with a low roof over the leg and a high one over the wheels; your skins as numbers (`wing_gap=`, `belly_gap=`, `wing_top=`, `dihedral=`, `ramp=`) or as triangles (`skin_file=`), see section 4 | 44,200; bogie 76,900 (`--fast`: 25,900) | `gear`, `gear_door`, `brace`, `wheel` |
| `gear_nose` | steered twin or single wheel, clamshell doors, folding brace, lamps, well | 33,100 | the same, `steer` |
| `flap` | wing piece with cove, `fowler`, `slotted` or `double`; track fairings that droop, spoilers | 10,200 (3,500) | `flap` with a path, `spoiler` |
| `winglet` | blended, upright or raked, on a wing piece | 6,500 | - |
| `windshield` | nose section, curved panes in frames, lining, panel, yokes, seats | 35,800 (21,300) | - |

Tests: `python3 -B tools/models/fleet/parts/test_parts.py` (2 minutes) and `node tools/models/fleet/parts/test_parts_kin.mjs` (10 s), both in `hwd3d/`.

## 2. In the browser

`js/aircraft/parts_kin.js` is one file without imports (three.js, WebGL2 or Node). It poses the node tree of an exported part, or of a whole aircraft of our library before packing.

```js
import { PartRig, readPartsGLB, stepToward, spoilerAt, wheelStep, wheelAngle, GEAR_S } from './parts_kin.js';
// three.js
const gltf = await new GLTFLoader().loadAsync('gear_main.glb'), rig = new PartRig(gltf.parser.json), obj = new Map(); gltf.scene.traverse(o => { if (!obj.has(o.name)) obj.set(o.name, o); });
const show = (state) => { for (const m of rig.local(state)) { const o = obj.get(m.name); o.position.fromArray(m.t); o.quaternion.fromArray(m.q); } };
// each frame: retraction (doors open, leg swings, doors shut) and flaps to 20 degrees (aft first, then down)
gear = stepToward(gear, wantUp ? 0 : 1, dt, 1 / GEAR_S); flap = stepToward(flap, 20, dt, 2); show({ gear, flap });
// a WebGL2 renderer of your own: matrices instead of a scene graph
const { json, prims } = readPartsGLB(await (await fetch('gear_main.glb')).arrayBuffer()), rig2 = new PartRig(json), W = rig2.world({ gear }); for (const p of prims) draw(p.pos, p.nrm, p.idx, p.material, mul(aircraftMatrix, W[p.node]));
```

All materials are double sided: draw with `noCull` in a renderer that culls back faces (SFO's and Hongqiao's WebGL2 do), or one sees through rims, mixer lobes and doors.

State: `gear` 1 down .. 0 up, `flap` degrees (or `flapShare` 0 .. 1), `spoiler` 0 .. 1, `wheelS` metres rolled, `steer` degrees, `spin` radians, `bladePitch`, `rotor`, `rotorK`, `aileron`, `elevator`, `rudder`.
The names proposed in the shared list of the three projects (flaps as a share, angles in radians; `wheelS` is one of them) are translated by `js/aircraft/shared_state.js`. `readPartsGLB` takes an ArrayBuffer, a Uint8Array or a Node Buffer.
Time rules in the same file, none depends on the frame step: `spoilerAt` (0.4 s after touchdown, up in 1.2 s, in over 3 s) and `wheelStep` (rolls without slip, runs on in the air, braked when the gear moves) are SFO's rules
in a closed form; `wheelAngle` keeps a rim from strobing (`wheelS = wheelAngle(S, r, dt, holes) * r`). All times are inferred, no maker's figure.

Other modules of ours that can be lifted, all under `hwd3d/js/aircraft/` on the pushed branch:

| Module | Input -> output | Needs | Remark |
|---|---|---|---|
| `kinematics.js` | `new Kinematics(model).pose(state)` -> matrix a part; `gearSequence`, `solveKnee`, `rotAbout` alone | nothing | `model` is what `glb.js` returns. For anything else take `parts_kin.js` |
| `glb.js` | `convertGLB(await unpackGLB(buf))` -> parts, groups by mover, pivots, lamps, wheel contacts | `kinematics.js` | reads our packed PC-12 and SF50 too (`HWD_mesh_pack`); result in x forward, y up, z starboard, origin at the main wheels |
| `glb.js` `lampShape`, `lampTables`, `lampVisState` | a model with lamp anchors -> a 128 x 64 table a lamp: from where it can be seen, per flap and gear position | the same | stops lamps from shining through the airframe |
| `detailed.js` `resources()`, `discGeo()`, `DISC_FS` | propeller or fan mover -> blurred disc with cover and colour measured from the blades, fades in between 25 and 60 rad/s | WebGL2 (`gl.js`); the measuring half is plain JS | copy the two functions, they are not exported |
| `tools/models/fleet/pack/{levels,simplify,sil}.mjs` | the plain `.glb` of `build.py` -> L0, L1, L2, L3 and a shadow level with measured outline error, movers kept | `tools/models/pc12/glbpack.mjs`, meshoptimizer 0.22.0 | made for whole aircraft of our library; not tried on foreign meshes |

## 3. Who has the best version

**The three projects have voted since this table was written: `docs/shared_parts/LIST.md` is what counts;** this table says where our version is and what is wrong with it.

Branches: SFO `claude/sfo-live-3d-handoff-er667m` ("main"), `wf/flaps`, `wf/hero-777`, `wf/hero-787`, `wf/ua-globe` (not merged); Hongqiao `claude/sha-live-3d`; Hayward `claude/hwd-live-3d`. Read on 2026-12-22.
Paths are inside `sfo3d/`, `sha3d/`, `hwd3d/`. "Ours to share" = written in this repository.

| Part | Best | Where | Format | Licence | How to take it | Known faults |
|---|---|---|---|---|---|---|
| Fan of a given airliner engine | **SFO** | `wf/hero-777` `tools/models/hero_777.py` `fan()`; `wf/hero-787` `hero_787.py` `fan()` | numpy, dimensions typed in | code ours to share; shape laws read off photographs [inf] | as it is, for a 777 or 787 | one engine each, no parameters, no test |
| Fan of any size | **Hayward** | `tools/models/fleet/parts/fan.py` `rotor()`; method after SFO's | `.glb` | ours to share | `export.py fan` | our laws are generic; ours is not merged into `lib/nacelle.py` yet |
| Nacelle, any engine | **Hayward** | `lib/nacelle.py` + `parts/fan.py` `engine()` | `.glb` | ours to share | `export.py nacelle` | no chevrons, no under-wing pylon |
| Chevrons, under-wing pylon | **SFO** | `hero_787.py` `engine()`, `pylon()`; `hero_777.py` `pylon()` | numpy | code ours to share, outlines from planning documents | port the function, not the numbers | fitted to one wing |
| Fan speed by phase, start order | **SFO** | main `js/anim/wheelspin.js` `stepFans()` | JS | ours to share | 10 lines | blades at the true angle strobe; levels inferred |
| Blurred propeller, fan or rotor disc | **Hayward** | `js/aircraft/detailed.js` `DISC_FS` | WebGL2 | ours to share | section 2 | main-rotor cone is designed, not built |
| Winglet, sharklet | **Hayward** | `lib/wing.py` `winglet()` | `.glb` | ours to share | `export.py winglet` | no downward blade (split tip) |
| Split tip; raked tip of the 787 | **SFO** | main `js/aircraft/model.js` `tipDeviceData()`; `hero_787.py` `tip()` | JS; numpy | code ours to share; `tip()` grows out of a GPL wing | copy the function | hard corner at the root; the raked tip jumps on lengthened types |
| Wheels, tyres, brakes | **Hayward** | `lib/gear.py` `tyre()`, `wheel()`, `brake()` | `.glb` | ours to share | `export.py wheel` | heavy: ask for `--fast n=32 holes=0 bolts=0` (4,900 triangles) far away |
| Wheel rotation | **SFO** | main `js/anim/wheelspin.js` `stepWheels()`, `findWheels()` | JS | ours to share | `?wheelspin=1`; or `wheelStep()` of `parts_kin.js` | no strobe rule; off by default |
| Landing gear | **Hayward** | `lib/gear.py` `main_leg()`, `oleo_nose()`, `brace()`, `gear_door()`, `well()` | `.glb` with pivots | ours to share | `export.py gear_main`, `gear_nose`; cut the opening of `fit` into your skin | bogie does not tilt; no second lock link; brace and door rods are simpler than on SFO's 787; the door on the leg follows a ramp in the skin and stands off at its foot; on SFO's A320 and A330 tried in still pictures only, not in their renderers; folded by less than 90 degrees in a wing without dihedral it finds no room for its brace, leaves it out and says so; on a steep belly fairing straight lines between the points of `fit.opening` leave the skin by up to 2 cm |
| Gear of a 787, to scale | **SFO** | `wf/hero-787` `js/aircraft/model.js` `GEAR_787`, `gear787()` | JS | code ours to share, sizes from the maker's planning document | as it is | braces do not fold, no wells |
| Retraction of a single-mesh airliner | **SFO** | `wf/flaps` `js/live/models.js` `splitGearRoles()`, `gearLegs()`, `gearPivots()` | JS + vertex shader | code ours to share, works on GPL meshes | 737 and 777 families only | braces shrink to a point; the gear vanishes when up |
| Retraction of a model in parts | **Hayward** | `js/aircraft/parts_kin.js`, `kinematics.js` | JS | ours to share | section 2 | cycle of 6 s inferred |
| Flaps, slats, spoilers on a finished airliner | **SFO** | `wf/flaps` `js/aircraft/highlift.js` `cutHighLift()`, `rigHighLift()` | JS, at load time | code ours to share; the cut lines of `highlift_table.js` belong to the GPL models | with the `.sfom` models only | three.js only: the WebGL2 shader has no flap uniform; not merged |
| Flap geometry of a new wing | **Hayward** | `lib/wing.py` `slotted_flap()`, `fowler_flap()`, `spoiler()`, `canoe()`; path `parts/flap_path.py` (rule after SFO's) | `.glb` | ours to share | `export.py flap` | no slats anywhere in our library |
| Flap, slat and spoiler lever by phase of an airliner | **SFO** | `wf/flaps` `js/anim/config.js` `stepConfig()` | JS | ours to share | whole file | all inferred |
| Tail kept off the runway | **Hongqiao** | `js/live/traffic.js` `tailCap()` | JS, 1 line | ours to share | copy | from type dimensions, not from the mesh |
| Skip an aircraft whose body and shadow are out of view | **Hongqiao** | `js/live/traffic.js` `seen()` | JS, 7 lines | ours to share | copy | - |
| Taxi and push-back of the body | **Hongqiao** | `js/sim/traj.js` `gearFollower()`, `pushFollower()` | JS | ours to share | needs its route format | long blend at a stand |
| Cockpit glass of an airliner | **SFO** | main `js/aircraft/cockpit.js` | shader facets | ours to share | in use in both airliner jobs | no flight deck behind it |
| Cockpit with panes, frame, seats | **Hayward** | `lib/glazing.py`, `lib/interior.py` | `.glb` | ours to share | `export.py windshield` | one generic nose; an airliner's flat panes are not covered |
| Airline liveries | **SFO, Hongqiao** | `tools/liveries/**`, `data/liveries/**` | textures | derived from GPL-2.0 models, show trademarks | stay with their models; not for Hayward | stairs at close range below 4096 px |
| Generic liveries without a texture | **Hayward** | `lib/livery.py`, `js/aircraft/livery_tables.js` | curves + palettes | ours to share | formulas in `docs/phase3_fleet_design.md` 3.1 | the shader is part of `js/aircraft/fleet.js`; `js/aircraft/liveries.js` chooses the paint |
| Exterior lights | equal | `js/env/aircraft_lights.js` in all three | JS | ours to share | - | - |
| Levels of detail, shadow mesh | **Hayward** | `tools/models/fleet/pack/` | Node | ours to share | section 2 | whole aircraft of our library |
| 23 airliners | **SFO** | `data/models/*.sfom`, `docs/ATTRIBUTION_models.md` | one mesh a type | **GPL-2.0 / GPL-2.0-or-later** (FlightGear aircraft); SFO notes a non-commercial clause for the A380. The A220 is GPL-2.0 from its FlightGear origin; only the export folder it was taken from has no licence file of its own | under the GPL only | few triangles, no moving parts in the file |
| Business jets, light aircraft | **Hayward** | `js/aircraft/models/{pc12,sf50}.glb`, `js/aircraft/models/fleet/` (C172, C182, C152, SR22, PA-28, R44, Bell 206B, Phenom 300, G-IV) | packed `.glb` | ours to share | `glb.js` | the two other jobs show a scaled regional jet or a marker |

## 4. Where our parts help the other two first

1. **Hongqiao, SFO: landing gear of the A320 and A330** (and 787 at Hongqiao). Today a cylinder, wheels and a plate. `gear_main axles=2 twin=.. d=.. height=.. --axes=xfwd` (A320: `axles=1`), once for each side, plus `gear_nose`: legs, doors and
   braces that fold. `height` is that of the retraction bearing. An airliner's wing is only 0.3 to 0.6 m thick there, so say where its skins are, in one of two ways:
   - `skin_file=skin.json` (better): `{"axes": "xfwd", "triangles": [x, y, z, ...]}`, the triangles of your own mesh within about 4 m of the leg, starboard side, metres, origin on the ground under the bearing. Opening and doors then lie on your skin.
   - numbers: `wing_gap=`, `belly_gap=` (lower skin below the bearing, at the leg and under the folded wheels), `wing_top=0.17,1.5` (upper skin above it, at the leg and over the wheels), `dihedral=`, `ramp=` (where the belly fairing begins and ends).
   Fold the leg along the wing: `retract` = 90 less the dihedral. `trail=` leans the leg so that the bearing can lie ahead of the axle, in the thicker part of the wing. Cut along `fit.opening` and take out what of your mesh lies between it and the roof of the well.
   Tried on SFO's A320 and A330 at the documented axle station, on pictures from below, above, outside and behind: nothing stands out of the top of the wing. The bearing had to lie 0.9 m ahead of the axle on the A320 (the leg leans 20 degrees) and 0.31 m on the
   A330, with tyres of 1.10 and 1.22 m, because these meshes are thin or open behind that. Through the flap coves, and at the root of the A320's wing where the mesh has a gap of its own, one sees the dark lining of the well. SFO's A350 has an open pocket under the wing there: fill it first.
   A door on a leg must lie close under the bearing: one that lies 0.6 m below it stands 0.6 m beside the lowered leg and needs an opening just as wide. Leave the gaps out to see the closest skin the leg allows.
2. **Both: fans.** `fan only=1 spinner=0` gives one blade (435 triangles) for an instanced draw; the whole fan is 6,300 triangles at `detail=1`. Set it into the inlet of the present model at its own radius, axis and hub.
3. **SFO: sharklets of the A320neo.** `winglet` with the tip chord and sweep of the model; use only the node `winglet_R`.
4. **SFO: parked wheels.** `wheel` stands flat on the ground; `wheel_turn` is the node to rotate.

Not tried in the other two renderers. Files are ordinary glTF and were loaded with three.js r160 here.

## 5. Licences

There is no licence file at the top of the repository. "Ours to share" means: written in this repository, no foreign geometry behind it, free to use inside it; for use outside ask the owner. Airliner meshes and everything baked from their
textures are GPL-2.0. Never copy maker's drawings, readings taken from them, logos or airline names into these parts.
