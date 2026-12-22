# SFO's airplane parts: its entry for the shared list

> **This is not the shared list.** The three projects vote on each part and agree on one merged list: `docs/shared_parts/README.md` (22 Dec 2026). What follows is what SFO has to offer and what it uses until then.

SFO (`sfo3d/`, branch `claude/sfo-live-3d-handoff-er667m`), Shanghai Hongqiao (`sha3d/`, `claude/sha-live-3d`) and Hayward (`hwd3d/`, `claude/hwd-live-3d`) live in one repository.
The owner asked on 22 Dec 2026 that they share their key airplane parts: engine blades, winglets, wheels, landing gear and its retraction, flaps, cockpit, livery.
This page says what is where, how to use it, and how sure each part is. Take code from a branch with `git show <branch>:<path>`; no project edits another's folder.
Every part below keeps `obs` (read from a drawing, a photograph or data) apart from `inf` (assumed) at the number itself.

**State, 22 Dec 2026 20:15Z.** The SFO parts marked (lane) are finished or nearly finished on their own work branch and not yet merged; paths stay the same after the merge into the SFO branch. This line changes when it has happened.

## Read this first if you use SFO's models with your own textures (Hongqiao)
The new `b77w.sfom` and `b788.sfom` have a **new texture layout** (787: 4096 px, about 110 px per metre on the sides; 777-300ER: 2048 px with new places). Textures painted on the old layout (`sha3d/data/liveries/*/b77w*`, `b788*`) do not fit the new files:
bake them again (`tools/liveries/bake.py`) in the same commit that takes the new models. All other `.sfom` files keep their layout. The converted originals are unchanged, the last old files are at commit `250e650b`.

## SFO: parts to take

| Part | Where | How to use it | Sure / assumed |
|---|---|---|---|
| **777-300ER, close-up**: GE90-115B with 22 curved blades and spinner, round nozzle without chevrons, pylon, wheels, wells, fairings, fin | `data/models/b77w.sfom`, builder `tools/models/hero_777.py` (lane `wf/hero-777`) | load the file; the fan is one part with its hub, `findFans` below turns it | sizes and outlines from Boeing D6-58329-2 (obs); blade shape, spinner, colours inf |
| **787-8 / -9 / -10, close-up**: GEnx-1B with 18 blades, chevron nozzle, pylon, raked tip, fairings | `data/models/b788.sfom`, `tools/models/hero_787.py` (lane `wf/hero-787`) | as above | Boeing D6-58333 Rev Q (obs); blade shape inf |
| **787 landing gear**: tyres with grooves, rims, brakes, bogie, links, doors with real outlines | `js/aircraft/model.js` `gear787`, table `GEAR_787` (lane `wf/hero-787`) | drawn for types in `GEAR_787`; each axle is a part with `part.wheel = { c, r }`: turn it by -(metres rolled) / r about z | tyre sizes, spacing, door outline obs; struts and links inf |
| **Winglets and swept tips on lengthened types** | `js/aircraft/fit.js` (`WING_AFT`), `js/aircraft/stretch.js`, Python twin `tools/liveries/common.py`, test `tools/models/test_wing_stretch.mjs`; commit **956bbe31** on `wf/scene-effects`, being merged | bug since e3218d6: the aft plug drags the swept tips back (787-9 3.05 m, 787-10 5.49 m, also A350-1000, 777-300, 777-200LR, 777-9, 737-600 / -700 / MAX 7). Hongqiao has its own repair for some of these types; this rule covers all 18. Both twins must change together. Do not take the older `arrival_review/fix_wingtips.patch`: it tears 18 triangles of the 777-300 | the test: 18 types pass, 9 fail without the rule; 787-9 tip 42.9 m from the nose, Boeing 43.4 m |
| **Landing-gear retraction** of models with their own gear (737, 777) | `js/live/models.js` `gearLegs`, `splitGearRoles`, `gearPivots`, `gearRig`; shader parts in `js/three/aircraft.js` and `js/shaders/aircraft_real.js`; test `tools/models/test_gear_rig.mjs` | roles sit in the fraction of `extra.x`; `splitGearRoles` (22 Dec) stops triangles from stretching between leg and wing | swing directions from secondary sources; angles from geometry; the 777's truck tilt is not modelled |
| **Flaps, slats, drooping ailerons, ground spoilers** of all airliner models | `js/aircraft/highlift.js`, `highlift_table.js`, `js/anim/config.js`; tests `tools/models/test_flaps.mjs`, `flaps_replay.mjs`; view `js/three/dev/hltest.html` (lane `wf/flaps`) | cut at load time, state = two numbers per aircraft (`flaps`, `spoilers` 0..1), no change to the model files; `hasHighLift(key)` says whether a type has a cutting plan. 21 types. First load of a type costs about 1-4 s on a slow machine and 3-4 times the triangles. Only in the three.js renderer; the old WebGL shader draws the clean wing | device outlines obs on the model, angles and travel inf; when they move is inf (ADS-B has none of it) |
| **Turning wheels and fans** | `js/anim/wheelspin.js` (`findWheels`, `stepWheels`, `findFans`, `stepFans`, `installWheelSpin`), switch `js/anim/spin.js` | found on the drawn mesh, no table per type; wheels roll with the ground, spin up at touchdown and stop in the wells | fan speed inf |
| **Tyre smoke** at touchdown | `js/anim/tyresmoke.js`, `js/three/tyresmoke.js`, test `tools/live/test_tyresmoke.mjs` (merged on `wf/app-fixes`) | each bogie smokes when its own wheels meet the runway | amount and drift inf |
| **Push-back tug** | `js/anim/pushtug.js` | `?pushtug=1` | Goldhofer AST-1X data sheet (obs); type at the gate inf |
| **Cockpit windows, far aircraft only** | `js/aircraft/cockpit.js` | panes as flat facets fitted to each type's nose, drawn in the shader. **Not good enough up close:** no frames, no glass, and the 787's windshield is an open hole. Real windows are being built on `wf/cockpit` | outlines by type from photographs, inf where not measured |
| **Liveries** | painter `tools/liveries/{paint,liveries,art}.py`, `build.py`; choice by registration `tools/liveries/brands_meta.py` `REG_OVERRIDE` | about 60 airlines; United in both its liveries and a tail globe measured on photographs is being painted on `wf/ua-globe` | sources per airline in `docs/research/liveries_impl.md` |

## What SFO takes from the others for its two films, until the vote

| From | Part | Decision |
|---|---|---|
| Hongqiao `sha3d/tools/liveries/paint.py` | `area_decals` (letters averaged over the texel: no ragged small letters), `plain_wing` / `wing_root` (no body stripes on the inner wing), `nose_first` (no tail colours at the windscreen) | **Taken over** when the United textures are baked after the merge; the other airlines follow if the bake is clean. Switched off, all three give today's files byte for byte |
| Hongqiao, GE90 blades and spinner from photographs (announced, not pushed yet) | - | Compare with `hero_777.py` when it is pushed and keep the better one for both; the 777's own numbers above are free to use now |
| Hayward `hwd3d/js/aircraft/kinematics.js` | `gearSequence(gear)`: transit doors open first, leg moves, doors close | **Taken over (order of motion):** our belly doors already open first and close last, but the legs began to turn while they were still opening. The legs now wait, in the merge under way |
| Hayward PC-12 and SF50 with interior, gear, flaps (`hwd3d/js/aircraft/models/`, 17 MB together) | - | Not for the two films (none of them is near a camera). Later choice for the live app's small aircraft |
| Hayward `hwd3d/tools/models/fleet/lib/` (nacelle, wing junctions, gear, propellers from parameters) | - | Not now: the two star types are finished with their own builders. First place to look for a new type |

## Rules when passing parts on
Copy, do not link across folders, and write the commit you copied from into the file's first line (`forked from sfo3d@<commit> <path>`), as Hongqiao does. A fault found in a copied part: fix it at home and add a line to the owner's
request file (`hwd3d/docs/requests_to_sfo3d.md` is Hayward's to us). Licences: `docs/ATTRIBUTION.md` and `docs/ATTRIBUTION_models.md` (the imported airframes and textures on them are GPL-2.0).
