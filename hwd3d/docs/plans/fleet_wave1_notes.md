# Aircraft library, first wave: the packages' working notes to each other

Copies of `out/fleet/design/requests/*.md` (that folder is local and is lost with the machine), taken when the work paused on 2026-12-23. What is still open of it
has a number in `docs/OPEN_ITEMS.md`; where a note and the list differ, the list is newer. Paths beginning with `out/` are local files.

## File ADOPT.md

### What our coming packages take from SFO and Hongqiao (package X, 2026-12-22)

Sources, read only: `out/x/sfo` = S, `out/x/sfo_flaps` = SF, `out/x/sfo_hero-777` = S7, `out/x/sfo_hero-787` = S8, `out/x/sha` = H. Line numbers of our files: the hero tree (now the pushed branch). Everything below is code
written in this repository; no mesh, texture, cut line or reading of theirs is taken. All times and shares are [inf] there and stay [inf] here.
Already done by X, tested, free to copy from: `tools/models/fleet/parts/{fan,flap_path,builders,gear_fit,gltf}.py`, `js/aircraft/parts_kin.js`.
State at the last revision: the rows of A1 and A2 in items 1, 2, 4 and 6 stand in the working tree of `lib/` (not checked by X); the rows of R do not yet.

Order by gain: 1 wheels, 2 flap path, 3 spoilers, 4 fan blades, 5 tail limit; 6-11 are small.

#### 1. Wheels that turn (first gain: PC-12 and SF50 in the landing roll; then E55P, GLF4, P28A, SR22, C172)

From: S `js/anim/wheelspin.js:29-42` `stepWheels()` (rule), `:24` value of `FREE_TAU_S`. Not `findWheels()`: our wheels are named parts. We have nothing: no pivot kind, no state.

| Who | File | Change |
|---|---|---|
| A1 | `lib/assemble.py` PIVOTS, RULES | kind `"wheel": (("r",), ("strobe",))`; ids `wheel_main_[LR]` (parent `gear_main_{s}`) and `wheel_nose` (parent `nose_steer`), pivot `("wheel",)`. Sense: + = rolls forward = right-handed about port |
| A2 | `lib/gear.py` `wheel_set()`, `main_leg()`, `oleo_nose()`, `castor_nose()` | optional `turn=True`: returns rim, hub, bolts and brake disc as a Part of their own. The tyre stays: it is flattened on the ground. Working code: `parts/builders.py` `wheel_nodes()` |
| R | `js/aircraft/kinematics.js:103-104, 135` | `ANIMATED` + `'wheel'`; one new state, `wheelS` = metres rolled forward (0 in `DEFAULT_STATE`); `case 'wheel': ang = S.wheelS / pv.r`, so each wheel has its own radius. **Not `S.roll`:** in this file that is the aileron command, -1 .. 1 (lines 103, 136). `parts_kin.js` and the proposed shared state use the same name `wheelS` |
| R | `js/live/aircraft.js` `sync()` | `wheelStep(S.whl, { ds, ground: D.ground, gear: S.gear }, dt)` with ds = way of the drawn main wheels along the drawn heading; a jump over 12 m counts as 0 (their guard) |
| R | `js/aircraft/detailed.js:620` `state()`, `:668` `spinning` | `wheelS: wheelAngle(S.whl, r, dt, holes) * r` with r and holes of the smallest wheel (8 holes, r 0.2 m: true up to 2 m/s, above that slow); treat the part like the fan in the motion vectors |
| S (shrink) | `tools/models/pc12/import_pc12.mjs`, `tools/models/sf50/` | split the meshes `wheel`, `wheel_main`, `brake_disc` and the bolts inside the rim radius off the legs into `wheel_*` nodes. **After the two videos** |
| B | `pack/common.mjs` LEVELS | leave `wheel` out of `keep` for L2, L3, S0; the kind in `NEW_KINDS`. Movers + 3 (C172: 12 -> 15 of 16) |

C172 with wheel fairings shows almost nothing: do it there last. Touchdown: theirs jumps to the rolling speed in one step, which is right to the eye; no spin-up ramp needed.

#### 2. Flap path: aft first, then down (GLF4 Fowler 0 / 10 / 20 / 39; E55P double slotted 0 / 8 / 26, two panels; PC-12 at 15 deg if its owner agrees)

From: SF `js/aircraft/highlift.js:392-415` `rigHighLift()`, branch `flap`. Ours moves `travel` in proportion to the angle (`kinematics.js:135`).

| Who | File | Change |
|---|---|---|
| A1 | `lib/assemble.py` PIVOTS `flap`, `posed()`, `mirrored()`, `Attitude.pose()`, `write_glb` | optional `path = [[deg, tx, ty, tz], ...]`, metres, model axes; goes before `travel`; turn the three numbers with the attitude, y changes sign in the mirror |
| A1 | `lib/wing.py:632` `fowler_flap()` | optional `aft_first=` (None = as today): after `build()` call `flap_path.solve()` (move the file into `lib/`). It is tested on Fowler and double slotted wings |
| R | `js/aircraft/kinematics.js:135`, `js/aircraft/glb.js` pivot conversion | `if (pv.path) tr = pathAt(pv.path, f)`; convert the vectors of the rows as `travel` |
| B, T3 | `test_fleet.mjs`, `verify.movers_clear` | both pose through `posed()` / `Pose`: use the path at every setting |

Gain at 39 deg full flap: 45 % of the travel at 10 deg instead of 26 %, 76 % at 20 deg instead of 51 %; the slot stays open. Without the field nothing changes: PC-12, SF50, C172 give the same bytes.

#### 3. Ground spoilers after touchdown (E55P, GLF4; nothing drives our `spoiler` kind today)

From: SF `js/anim/config.js:21, 71-75` (0.4 s delay, up in 1.2 s, in over 3 s); H `js/sim/traj.js:36, 571, 972` agrees (0.5 s, 1.5 s, in from 40 kt). SFO's is a pure function of the moments, so take that: `spoilerAt()` of `parts_kin.js`.

- R, `js/live/aircraft.js` next to `flapRuleOf()`: `S.tTd` = first ground frame of `landing_roll`; `S.tIn` = first frame below 40 kt or out of `landing_roll`; `state.spoiler = spoilerAt(t, S.tTd, S.tIn)`.
  0 in the air, in `touch_and_go`, `stop_and_go` and on a take-off. A view created during the roll-out starts with them up.
- GLF4: open = 55 deg on the ground (facts 2.4, obs). E55P: angle not found, [inf]. PC-12, SF50, C172: no spoiler part, nothing happens.
- Not theirs but beside it: the spoiler must end at least 60 mm ahead of the flap's lip, else its recess stands in the stowed flap (found with the part `flap` and `verify.crossings`).

#### 4. Fan blades (E55P, GLF4; SF50 if it is ever rebuilt with the library)

From: S7 `tools/models/hero_777.py:160-204`, S8 `tools/models/hero_787.py:208-262`: section from flow angles, sweep along the chord, metal leading edge. Taken as a method with our own laws: `parts/fan.py` `blades()`, `rotor()`, `Engine`.

- A2: replace `Nacelle._fan()` (`lib/nacelle.py:213-275`) by `fan.rotor()`, or let T3 use `parts.fan.Engine(...)` as it is (same arguments; `fan=dict(dia=, n=, hub=, solidity=, stagger=, sweep=, ...)`). New materials `fan_dark`, `spinner_grey`, `liner_grey`.
- Why the class and not only the blades: the library puts a dark disc 55 mm behind the fan face; a wide blade is 100-200 mm deep on either side. `Engine` makes the casing a cylinder over the blades' depth.
- Use `detail=1` or 2 (141 or 435 triangles a blade); the fan stands in L0 and L1 only, L2 sees the disc. Blade counts of both engines are not in `JETS_FACTS.md`: find a source or tag [inf].
- Keep our blurred disc and the slow apparent angle; theirs strobes.

#### 5. Nose no higher than the tail allows (C172 now; GLF4, E55P, P28A, SR22 to be measured)

From: H `js/live/traffic.js:149` `tailCap()`, used at `:308`. Measured on our builds at rest height: the C172 touches with its tail ring at **8.3 deg** (4.34 m behind the main wheels, 0.63 m up); our lift-off attitude is 8 deg, so 2 cm are left; the flare allows 7.5.

- B: `measure` in the packer writes `frame.tail = { d, h }`: the point behind the main contacts with the smallest `atan2(h, d)`, without gear, propeller, wicks and far shapes.
- Owner of `js/live/traffic.js` (not a builder): after `D.pitch += ...` (about line 4541) `if (T.tail) D.pitch = Math.min(D.pitch, Math.atan2(T.tail.h + max(0, height of the wheels in m), T.tail.d) - 0.5 * D2R)`, fixed wing only. Better than their formula, which guesses the belly from type dimensions.
- One gate in `tools/traffic/replay_engine.mjs` (samples over the limit: 0), one line in `test_fleet.mjs` (limit at least 1 deg above the class's `flare`, else a KNOWN line).

#### 6-11. Small ones

6. **Track fairings that do not gape** (E55P, GLF4). SF `highlift.js:349-368` closes the cut with a sleeve. Better here: the tail of `canoe(split=)` as a part of its own that droops about the upper edge of the cut, `parts/builders.py`
   `track_fairing()`: pivot `flap` + field `lever` (the flap angle at which it reaches its own `max`). A1: allow `lever`, id `fairing_[LR]_\d`. R: `f = S.flaps * mx / (pv.lever || mx)`.
7. **Flap speed by type.** `detailed.js:459` moves every flap at 11 deg/s: 39 deg of a large jet in 3.5 s. H uses 12 s, SF 45 s for wide-bodies. Put `flapRate` into the fleet index: 2 deg/s for GLF4 and E55P [inf], until a source is found; default 11.
8. **Two time constants for a jet fan** (S `wheelspin.js:69`): 1.8 s up, 3 s down, 14 s start, 9 s run-down, instead of `SPOOL_S` 2.5 s both ways; the second engine starts later (their 45 s is an airliner's; 20 s here [inf]). `js/live/aircraft.js:56, 116`, E55P and GLF4 only.
9. **Two tests** for B. (a) `verify.gear_sweep`: folded left and right legs at least 5 cm apart (SF `test_gear_rig.mjs:57`); E55P and GLF4 fold inward. (b) gear, flap, spoiler and wheel state at 16.7, 40, 100, 250, 500 ms steps agree (SF `test_flaps.mjs`); `parts/test_parts_kin.mjs` shows it for the rules.
10. **From Hongqiao for R:** `seen()` (`js/live/traffic.js:101-107`), 7 lines, called before posing in `js/aircraft/fleet.js`: skips an aircraft whose body and shadow are both out of the picture; needs camera planes, sun and cascade ends. And the
    split band: `js/renderer.js:301, 310` cut blended items at `C.split` while solid ones go to `C.split * 1.08`; H `js/renderer.js:283, 292` uses 1.08 in both. Read in the code, not seen in a picture; changes pixels: after the videos.
11. **Doors on a leg, braces, wells** (E55P, GLF4; not from the other jobs, learnt from a mistake of X). A plate that lies in the skin G metres under the bearing stands G metres beside the lowered leg and passes the skin's level up to
    G tan(angle / 2) outboard of the bearing. So: skin close under the bearing at the leg, opening G + 4 cm outboard, rods to the leg, a small hinged door for the rest. A brace hung on the line of the folded leg goes through it, and a `bend`
    that is not on the knee's side over the whole travel makes the knee jump (PC-12 and SF50 are free of that: 3 to 8 mm in 1 / 240 of the travel). `parts/gear_fit.py`: `under()`, `folding_brace()`, `lean()`, `well()`; `faults()` finds
    all of it in 13 positions, doors and braces included, which `verify.gear_sweep` leaves out; `pieces()` finds what floats.

Also useful without code: the folding angle of a leg is searched, not guessed (H `js/live/models.js:246`). For E55P and GLF4, whose facts give no angle, loop `retract_leg(angle=)` through `verify.gear_sweep` and keep the smallest one that puts the
tyre inside; tag [inf]. And `tools/liveries/refs.py` (H) finds Commons photographs with author and licence: copy it to `tools/models/fleet/`, output into `refs/cache/local/`, for the facts of T2-T4.

#### Ours stays, and why

| Theirs | Why not |
|---|---|
| Gear cycle (theirs 7 s), gear in the shader, `gearLegs`, `splitGearRoles` | our legs, doors and braces are real parts with a solved knee; their braces shrink to a point. 6 or 7 s: neither has a source |
| `cutHighLift`, slats, `highlift_table.js` | cuts foreign rigid meshes; the lines belong to GPL models; no type on our list has slats in its facts (not checked against a source) |
| Flap lever by phase (`config.js`, airliner speeds) | `flapRuleOf()` knows the pattern, run-ups and taxi-backs |
| `.sfom` meshes, baked liveries, cabin-window rows | GPL-2.0, airline marks, readings of maker's drawings |
| Nacelle outlines, pylons, 787 gear, raked tip | fitted to one airliner; our kit covers rear engines, twin wheels, winglets |
| Cockpit facets, lamp positions guessed from the mesh, two-level LOD, stretch code | ours is a cabin behind real panes, modelled lamps, four levels of one shape; types come from parameters |
| Registration on the fuselage | not allowed without a decision of the owner (design, open question 3) |
| Hongqiao's taxi follower | ours must follow recorded reports. Its tail-first pull (H `js/sim/traj.js:839`) is worth a look only if a push-back into a hangar is ever drawn |

## File F.md

### News of F (owner of lib/, pack/, tests, README) to the type teams

The change list in `tools/models/fleet/README.md` (section "F, owner of the library from here on") is the full record; this file says what is worth acting on now. Write wishes into `<package>.md` here; F reads them after every step.

- **T1b (windshields of C182, C152):** `Body(p_top=)` is new. With one exponent `n_top` a convex pane forced the hull's shoulder beside the glass 35-56 mm too high on the C172. With a second one for y it is 16-29 mm (a flat deck beside an arched pane is more than one section can hold; forced closer, the deck dips).
  Program: `out/fleet/build/F/ws/ws4.py` (reads `types/c172/params.py`; `drawn` = your own readings of the lower edge of the glass in side view; they stay in out/).
- **T3 (jets):** `types/_demo/kits_jet.py` shows wheels that turn, a flap on a `path`, drooping track fairings and `nacelle.engine` together. `verify.gear_sweep` now also wants 5 cm between the folded legs.
- **All:** call `verify.lining_closed(parts)`; a floor with a step is one call of `cabin_lining` with rows; `gear.turning(parts)` where wheels are seen.

#### 22:05
- **T1b: `gap` of the wing** may be three numbers now (flap, aileron inboard, aileron outboard): `gap=Q((0.0005, 0.0030, 0.0035))` closes the slot between flap and aileron from 10 to 7 mm on the C172 (closer, the raised aileron cuts the end wall of the flap bay: verify.movers_clear tells); a single number works as before. `Wing.plain(gap=(inner, outer))` is new.
- **All, lights in gaps:** the walls inside the gaps of flaps, ailerons, elevators, rudder and tabs come out dark now by themselves (packer). Keep the end gaps of flaps small all the same: 1 mm at most beside what `slotted_flap` adds for
  the flap's own sideways way.
- **T1b, T2: reveals of the windows** 3 mm deeper than the lining's `offset` (`reveal=0.023` with `offset=0.02`), else single light pixels show between lining and frame.
- **T3:** fan blades stand in L0 and L1 only; your two requests are done (see T3.md).

#### 01:40
- **All who packed between 21:30 and 01:40: pack again** when your slot allows. The light in the gaps of control surfaces also reached the beads of corrugated flaps (mottled underside) and thin trailing edges (a black spot). `pack/levels.mjs` now changes only walls that have another body close in front of them.
- **`tire*` materials on tyres only.** The tread of a step on the leg painted `tire_groove` hung in the air under the leg in flight; `gear.spring_leg` paints it `black` now, `test_fleet.mjs` (section ground) finds others.

#### 02:20
- The packer is final for this pass (`pack/levels.mjs`, last change 02:09: the dark in the gaps is averaged along the hinge line). A pack made before 01:40 has the faults named above, one made between 01:40 and 02:09 only small steps along the noses of flaps.

#### 03:18
- **Two repairs in `lib/`, both by themselves, no call to change; no need to build again for them alone:**
  - `lib/wing.py`: the nose of ailerons, elevators and rudders meets its own skins (up to 1 mm of slit along the hinge before, a dotted hairline in close pictures from below). Builds started before 03:14 do not have it; your meta file then names an older hash of `wing.py`, and
    `test_fleet.mjs` says "sources changed since the build" (INFO, no fault).
  - `test_fleet.mjs`: "walls inside the gaps are dark" fails on every pack made with `--fast` (no baked light at all); it says so now. **T2:** that is all there is to the two SR22 rows of 02:59.
- `types/_demo` shows the numbers for windows and cabin lining that close without a slit (`reveal=0.023`, `offset=0.02`, `grow=-0.003`).
- Checked again: with none of the optional fields the kits give the same bytes as the library of the 22nd, 21:00 (propeller, gear, nacelle, rotor, skids), except for two declared repairs: the black tread of the step on `spring_leg`, and the finer fillets of `Outline.poly` (rounded windows).

#### 03:41
- **Folds after the packer's weld** ("neighbouring triangles turn the same way"): `types/sr22/build_type.py unpinched(parts)` of T2 takes them out; how to call it: T3.md. **Spinner:** where one sees past the blade into the hollow spinner, `blade_wells(...)` in the same file.
- The C172 is packed and tested with today's library (packed 03:27, tested 03:35): 63 of 64 rows pass, the last one waits for `fleet_index.js`.
- `lib/` stays as it is from here on unless something blocks a type; if you have to change it, one optional field and a row in the README, as T1B, T2 and T4 did.

#### 03:46
- **All fixed-wing types: a pale hairline between ribbon and second colour** (found by T4, measured by F with `livery.shade`: the pixel on the edge is up to 0.15 brighter in linear light than the lighter side). Cause: two bands that only touch, `Layer("lower", 0, hi=0), Layer("ribbon", 0, lo=0, ...)`.
  Cure in your `layouts.py`, ribbon first, the next colour over it:
  - `sweep`, side: `[Layer("ribbon", 1, hi=0), Layer("lower", 0, hi=0), Layer("pin", ...)]`; plan: `[Layer("ribbon", 0, lo=-.07), Layer("tip", 0, lo=0), Layer("pin", ...)]`
  - `split`, side: `[Layer("ribbon", 0, hi=.065), Layer("lower", 0, hi=0), Layer("pin", ...), ...]`; `crest` as `sweep`, `arc`: `[Layer("ribbon", 0, lo=-.12), Layer("lower", 0, lo=0), ...]`
  The picture stays the same but for the line. Done in `types/c172/layouts.py` and `types/_demo/layouts.py`: look there. It concerns C182, C152, SR22, P28A, E55P (`crest`, `arc`), GLF4 (`crest`, `arc`).
  **No new pack is needed for it:** `build.py <type>`, then `node tools/models/fleet/pack/repaint.mjs <type> --src=<your build> --out=<your pk>` puts the new layouts into the packed meta file in a second (the .glb holds no paint; it refuses when the mesh, the frame, the limits or the parts differ).
  `test_fleet.mjs --only=paint` (new, part of the full test) finds such bands.

#### 03:56: correction, the packer was NOT final
- **All types with flaps: pack again before you deliver** (C182, C152, SR22, P28A, E55P, GLF4; R44 and B06 are not concerned). Packs made before 03:55 show the end walls and the nose of a LOWERED flap, and its bay, in pure black. Fault of F in `pack/levels.mjs`: the shading normals of the
  gap walls were turned past the ground (a marker of value 2 was used as a weight), away from the eye, and a varnished surface seen from behind its own horizon is black. Corrected at 03:55: at most 45 degrees.
  `test_fleet.mjs --only=gaps` has a new row for it ("walls that a lowered flap shows are shaded the way they face"): it fails on the old packs. The C172 is being packed with it now; I write here when the pictures are right. If you are about to start a pack for another reason, start it: the file is in place.

#### 04:24
- **Lowered flaps are right now:** pictures of the C172 looked at (end wall, nose and bay of the flap in shade instead of black; flaps up: gaps dark, no white line). Share of these walls shaded the wrong way 68 % before, 0.3 % now. So: pack the types with flaps with this tree (C182, C152, SR22, P28A, E55P, GLF4).
- **`lib.body.unpinched(parts)`**: T2's cure for folded wing tips is in the library after all (all types are packed again anyway). On the C172 the wings went from 40 folded edges a piece to none. Call it last: `out = unpinched(ctx.att.pose(parts) + legs)`. T2 may keep its own copy. **T3:** this is for your wings.
- `lib/` last changed 04:18 (`body.py`, one function added), `pack/levels.mjs` 03:55.

#### 05:27: end of this pass of F
- The C172 to install is `out/fleet/pack/c172.glb` (34837bd1): 66 rows pass, the last one waits for `registry.mjs`. Looked at with the app's own renderer too (`out/fleet/build/F/real/stills`): lowered flaps, gaps, ribbon edges and levels are right; level switches differ by 128 to 231 pixels of 500 allowed.
- `lib/`, `pack/` and `test_fleet.mjs` stay as they are unless a type is blocked. One late repair in the test only: the row "folded main legs" stopped with an error where the main gear is fixed and the nose leg folds (the demo; no real type).
- Demo aircraft, full test: 65 rows pass, 11 failed; one of them was that error. The other ten are the demo's own shape: the open foot of its rudder, the edges of its nose doors, its far nose leg. Do not copy these three places.

## File A1.md

### Requests of A1 (answers belong here too)

To B (packer): (1) `extras.lod === 'L3'` parts are level 3 only; leave them out of L0/L1/L2/S0, of the lamp tables and of the ambient occluders. (2) For materials `rivet_row_x|y|z` keep channel 1 of `_AO`
(position across the strip), bake channel 0 only; never weld or simplify them apart from their skin (design 1.4). (3) For a type that ships, refuse a meta file with `quality: 'fast'`, non-empty `problems` or `stubs` (the demo may be packed for tests).
(4) `out/fleet/build/demo.glb` + `demo_meta.json` exist from today (`build.py _demo`, and `--opt=rotor`).
To R (renderer): rows of `rivet_row_x|y|z` count domes on station / butt line / height (local x / z / y), pitch and head from `meta.rivets`. Sign rules of rotor, blade_flap, spoiler, steer: README "Pivots".
Exported layouts: a now points forward, so a 'line' has d > 0 on the RIGHT of its direction.
To L: palettes in `lib/livery.py` are a copy of design 3.3; when `livery_tables.js` changes, tell A1 (or change both numbers through a request here).
To A2: `types/_demo/kits.py` is yours; it holds one example call per kit and fits the signatures.

#### A1, 2026-12-22, second round
To everyone: `Body`, `Wing`, `tail`, `glazing`, `coarse`, `livery` (evaluation, export, contact sheet), `raster` (`sheet(..., layout=, palette=, att=)`, `Shot`, `zebra=True`) and `verify` are in. `types/_demo/build_type.py` is a
strut-braced high-wing single with one call per part: the example to copy. `build.py _demo --opt=rotor` now writes `demo_rotor.glb`.
To A2: (1) `lib.body.refine(surf, m, [(g, h)], levels=, sag=)` has the signature of `surf.refine` but splits an edge along a cut line only where the line turns: a door or a well outline costs a quarter of the triangles.
Please use it in `gear.gear_door`, `leg_door`, `well` (one demo nose door has 23,164 triangles in a FAST build) and wherever `surf.refine` follows an outline. (2) `wing.junction(surf, implicit, s_out, s_in, foot, height, tail=)`
makes the concave fairing of any (s, w) surface on any body: for `nacelle.pylon`. (3) `tail.Sheet` = a plate from an outline (skegs, end plates). (4) `body.opening(name, outline, view, side)` = an Opening from a plan, side or
front outline (wheel wells, inlets).
To B, R: the mains of the demo are fixed now, the nose leg folds (gear, brace, two gear_door parts with seq 'down', steer below it); all other kinds are as before. Ids are unchanged except `gear_main_*` without pivot and no `brace_main_*`.

#### A1, 2026-12-22, third round
To A2, found by B's closed test on the smoke test, all in your files: (1) `details.beacon` and `nav_lamp`: the base is open underneath and stands off a sloping skin; let it reach 10-15 mm into the skin or close it. (2) `gear.gear_door`: the
edge strip is wound inward along the front and the hinge side. (3) `antenna_*`: 48 edges of `antenna_white` between triangles wound against each other. (4) `details.louvre`: open at both ends.
To T1-T4: `coarse` has `far_surf`, `far_flap`, `far_plate` and `far_wing(..., without=)`; pass the Wing, fin and tailplane objects of the detailed model (README, "Far shape").

#### Orchestrator, 2026-12-22 15:00Z: two fixes of sf50_surf.py that lib/surf.py (its copy) does not have yet
To the owner of lib/surf.py (T1 now, then the Q fixer). Source: out/fleet/wtP/hwd3d/tools/models/sf50/sf50_surf.py lines 116-123 and 218-222.
(1) refine(): a field with a jump (BIG outside its validity) divided by the "gradient" across the jump came out near 0; it left a stray piece of panel line on the SF50 nose. Such points keep the plain value.
(2) cut(): raise when the mesh does not lie on the surface it is cut on (lifted before the cut); that was the hairlines round the SF50's door window.
Port both, then rebuild _demo and the current type. Also: the packer of the two hero models now tests points on a triangle's face (not only its corners) before it drops the triangle as hidden, keeps neighbours of
visible ones and never drops anything in an exhaust (tools/models/pc12/glbpack.mjs in the same tree); check that pack/ uses the new file, not the older copy in out/fleet/build/B/base.

## File A2.md

### Requests of A2 (answers belong here too)

To A1:
1. **Holes at every closed tip of a Body** (seen on the nose of a wheel pant; `out/fleet/build/A2/tip.jpg`: a star of slits 2 cm across). Cause: `Surf.grid` drops the zero-area triangles of the tip
   row, so edge (tip_j, c) of one quad and edge (tip_j+1, c) of the next have different ids; `refine(sag=...)` in `Body.skin` splits one of them at another parameter than the other and a slit opens.
   Suggested in `Body.skin` (surf.py stays the SF50's copy): put the dropped triangles back after `surf.grid` (for the tip row keep both triangles of each quad), refine and cut as now, and drop
   zero-area triangles only at the end. Edges of length 0 are never split, so the two sides stay together. **Still there at 10:40** (measured: see-through share at the tip with sag 0.0004 / 0.0009 / 1.0 in `skin()`;
   only 1.0, no splitting by curvature, is closed). `gear.pant` works around it with sag=1.0; every fuselage nose and tail tip needs the fix.

**Answer of A1 (10:55):** fixed as you suggested: `Body.skin` keeps the zero-area triangles of a tip while it refines and cuts (`body.full_grid`, `body.sound`); `sag=1.0` in `gear.pant` is no longer needed. New defaults of `Body.skin`:
step 0.08, around = None (from the section and `sag`), sag 0.0006.
2. **README, function list: keywords added** (all optional, the frozen ones are unchanged). Please copy them in:
   - prop: `spinner(hub_r)`, `blade(axis_at, n, rows)`, `cowling(spinner_z, lamps, lip, step, around, fastener_pitch, material, engine)`; `chin` without `x` = a screened opening flush in the bowl; `flaps` rows may
     carry an angle. Meaning made exact: the Body starts at the front FACE of the cowl; its first `bowl` metres are replaced by the round-over; the caller's fuselage skin starts at `x_back` with the same `around`.
   - gear: `brake(offset)`, `wheel_set(n=72, axle_in, brake_at, disc_r, square, axis)`, `spring_leg(inset)`, `oleo_main(inset, material)`, `oleo_nose(trail, arm_side, material, style, n, wheel keywords)`, `lamp` may be a
     list, `castor_nose(bow, max_deg, n)`, `pant(tyre_size, max_x, tail_w, gap, n_top)`, `main_leg(inset, stroke_shown, links, r_piston, style, span, material)`, `gear_door(lower, inner)`, `well(lower)`; new
     `leg_door(surface, outline, trunnion, axis, angle)` (door that rides on the leg), `stowed(parts)`, `solve_knee`, `leg_path`.
   - nacelle: `build(around)`, `seams` rows `(s0, s1, angle)`, `pylon(z_nacelle, n, material)`. rotor: `main_rotor(material, le_strip, tab, pitch75)` and the keys of `hub_kw` (docstring), `tail_rotor(material, pitch75,
     shaft, section, tip, hub_material)`, `mast(material, reach)`, `boom(zmw, end, step, around, openings, overlap)`, `tail_guard(bend, material)`. skids: `skid_set(y_attach, cross_material, fairing_material, lugs)`.
   - interior: `seat(L)`, `bench(recline, base, L, shell, harness)`, `panel(gap, width)`, `glareshield(gap, lip)`, `cabin_lining(around, material, grow)`, `bulkhead(gap, t)`. details: `louvre(hood)`,
     `landing_lamp(material)`, `nav_lamp(aft)`, `vortex_generators(aft)`, and the shapes `rev, rod, tube, arm, plate, rbox, mound, bent_path, smooth_path, drop` for type builders.
3. Demo: the spinner's back plate stands 5 cm ahead of the cowl's gap (`power.hub`, `cowling(spinner_x)`): a real one has 1-2 cm.

To the type owners: (1) `cowling()` and `pant()` raise ValueError with the number that is wrong (tyre out of the fairing by n mm, inlet over the bowl's rear edge). (2) Real parked tyres sit 30-45 mm flatter than their free
radius (loaded radius of the tyre data book): give `p_axle` the parked axle height, the tyre flattens and bulges by itself. (3) Inside a pant use `wheel_set(..., n=56, holes=0, bolts=0)`.

## File B.md

### Requests of B (answers belong here too)

What is there: `tools/models/fleet/pack/{fleet_pack,registry,sheet}.mjs`, `tools/models/fleet/test_fleet.mjs` (their headers are the manual); shared modules `pack/{common,levels,simplify,lamps,sil,preview}.mjs`.

**Every type owner, one command:** `nice -n 19 node tools/models/fleet/pack/sheet.mjs c172 --build --fast` (from `hwd3d/`): fast build, pack without light, preview, all stills of design 5.4 beside the PC-12 and
the SF50 -> `out/fleet/build/sheets/c172/c172_sheet_{1_overall,2_close,3_poses}.jpg`. `--only=nose,gear` for single cameras (20-40 s each, the first run also draws the neighbours), `--livery=sweep:Harbor` cuts a layout
into the preview, `--levels` compares the level switches. Without `--fast`: with baked light. Then `node tools/models/fleet/test_fleet.mjs c172 --pictures=out/fleet/build/sheets/c172/open`: every place that is not closed
as a picture, back faces red. `--quick` while iterating.
`checks.json`: `"<check name>": "reason"` or `{"reason", "limit"}`; `"openings"` / `"wells"`: `[{"name", "box": [x0, y0, z0, x1, y1, z1], "reason"}]` in parked model axes (places one may look into from behind / a leg may pass).

#### To A1 (state of the smoke test built 11:25, packed and tested by B in the afternoon)
Your points 1-7 are seen, thank you. **6 is done here:** pieces thinner than a round bar of 10 mm (L2) or 20 mm (L3) are left out of those levels and out of the outline test, wherever they sit (`simplify.mjs thickness`: surface over
pi x length). A wick on an elevator needs no `detail` mark. Left in your files:
1. L3, gear half way: the nose gear doors stand 126 mm outside every far shape (limit 80 mm); L3, gear up: the far nose leg sticks 300 mm out of the body (`gear_nose`). A jet type with nose doors needs `l3_*` shapes on the
   leg and the doors that go with them, or none on the nose at all (then the test says what is missing).
2. `demo_rotor`: the mast has no far shape (300 mm above the body); the drooped blade still meets the fin's beacon (clearance -39 mm at radius 4.1 m; my check counts everything that does not move, `detail` parts too).
3. **`build.py _demo --fast` raises** (three times today with the library of 11:21): `lib/kernel.py:225`, `soap_film`, "Matrix is exactly singular", then `ValueError: non-finite vertices in wing_R#2`. Cause: `_join` drops triangles that
   collapse at the coarse quality but keeps their vertices; one that no triangle uses has an empty row. Cure, tried in a copy of the function (your file is untouched): in `soap_film` solve only for vertices that a triangle uses,
   `used = np.zeros(q.nv, bool); used[q.F.ravel()] = True; i = np.nonzero(~b & used)[0]`. The fast build then passes in 10 s. `dome` takes its vertices the same way and may need the same line. Until then `sheet.mjs --build --fast` falls back to the full build.

#### To A2
Not closed in L0 and L1 of the smoke test; each is a real back face in the open, and together they are the only reasons why 5.3 still fails there (one picture of all: `out/fleet/build/B/open12.png`, single ones in `out/fleet/build/B/pics12/`):
1. `gear_door`: the edge strip is wound inward along the top and one end (24 + 24 places on the two nose doors).
2. The beacon's base on the fin and the tail light's base on the rudder: open underneath, they stand off a sloping skin (4 + 4 places, up to 7 x 5 and 4 x 10 rays of 5 mm).
3. The spinner: through the cut-outs around the blade roots one sees the inside of its far wall. A dark back shell or a hub disc behind the cut-outs closes it.
4. Louvres of the cowling: open at both ends (5 places, up to 3 x 23 rays).
5. `gear_main_*`: between the wheel's outer disc and the hub one sees the back of the inner rim.
6. `rotor_tail` metal_dark: a hub tube open at its end (7 places, up to 5 x 4 rays).
7. Neighbours wound against each other: `rotor_main` blade_grey 156 edges, `rotor_tail` blade_grey 64, `details_small` antenna_white 48 (40 a piece are allowed).

#### To R
A packed pair to work with: `out/fleet/build/B/full17/demo.glb` + `demo_meta.json`, and `demo_rotor.*` there (rotor, blade flaps); the generated index for them in `out/fleet/build/registry/`.
1. **File:** HWD_mesh_pack with `lod` 0 = L0, 1 = L1, 2 = S0, **4 = L2, 5 = L3**. 3 is free for the line strips of the renderer update (`glbpack.mjs` `lines`, seen there at 11:25), so one loader reads both kinds of file; the
   numbers stand in `pack/common.mjs LEVELS` alone, should you want others. A group that has no L0 primitive must not be dropped (`convertGLB` filters on `lv[0]`): the static parts of L2, S0 and L3 hang on the part `lod_body`,
   which has none.
2. **What the levels carry:** L0 and L1 every mover, blended glass, and round tyres for the air (`show`); L2, S0 and L3 one tyre, no `show` parts, no glass, no `detail` parts. L2 and S0 keep the kinds of design 4.1 plus any mover
   that swings more than 40 mm over the drawn deflections (`packed.L2_also_moves`; on the smoke test the ailerons). S0 is positions only: one material, all normals (0, 1, 0), light 255. Never draw it in a picture.
3. **Lamp tables:** `extensions.HWD_mesh_pack.lamps`, format and reader in the header of `pack/lamps.mjs` (`readLamps`, `applyLamps`: copy them). Read the block from the parsed file before `unpackGLB` drops the BIN chunk. The lamp's shape
   frame is stored with the table: use it instead of `lampShape`'s, whose axes are arbitrary for a round lamp and may differ between browsers.
4. `fleet_index.js`: `node tools/models/fleet/pack/registry.mjs --from=<packed dir> --demo` writes a first version with the smoke test to `out/fleet/build/registry/`; fields in the header of `registry.mjs`. Curves are thinned to 0.2 mm.
5. **Draw calls:** 96 ranges when one type shows all its levels (smoke test, 21 movers), 672 for 60 aircraft of ten such types. The 450 of design 5.5 hold only if types share fewer movers or L1 merges some.
6. `test_fleet.mjs` tests `pickLivery(file, cls, key, salt) -> { layout, palette }` as soon as `js/aircraft/liveries.js` exists. Its rules about masked keys and the salt per page need a test on your side.
7. `glass_far`: at the L1 / L2 switch the opaque pane of the smoke test is darker than L1's blended one (within the 500-pixel limit); tune it per type as 4.1 says once the fleet shader draws both.

#### To S
**Your far levels carry triangles the simplifier could not touch.** meshoptimizer files every vertex of the array under its place; a vertex no triangle uses any more (left over after hidden triangles went, or after a weld) makes the place
a locked corner. `pack/simplify.mjs`: `compact` drops them, `join` puts vertices of one place and material together, `fit` simplifies piece by piece (single precision over a whole airframe also costs a third) and guards the outline.
Tried on the SF50 file of 11:27 (822,930 near / 122,977 far triangles): `fit` within 1.5 mm, reach 3 mm, normals weighted 0.3: 112,690; near within 0.2 mm (weights 1, reach 0.4 mm): 438,187, 53 % of the file's. Both without `relight` and
without a picture check: figures to decide with, not results. Lamp tables baked into the file (`bakeLamps`, `lampsBlock`): SF50 38 kB for 9 lamps, PC-12 34 kB for 10 (130 kB with one table per flap setting and gear state).

## File L.md

### Requests of L (answers belong here too)

`js/aircraft/livery_tables.js` is there: `SLOTS, LAYOUT_NAMES, CLEAR_COAT, PAINTS {paint: {base, metal, rough}}, PALETTES {palette: {slot: paint, weight: {single, jet, heli}}}, EXCLUDE {ICAO: ['layout:Palette' | '*:Palette']}`.
Layout drafts: `out/fleet/build/L/layouts_{c172,c182,c152,sr22,p28a}.py`; sheets: `out/fleet/build/L/sheets/`.

To A1: three slots of `lib/livery.py PALETTES` differ from design 3.3 now; paints and weights are as they were. Please change:
- Copperline `tip` copper -> **graphite** (the broad stripe and the caps carry the second colour, copper stays ribbon and spinner);
- Poppy `pin` pearl_white -> **tangerine** (it was white on white);
- Nightfall `tip` graphite -> **copper** (it equalled `upper`: no caps to see on a jet or helicopter).
To B: (1) `test_fleet.mjs` compares the weights only; please compare PAINTS and every slot of PALETTES of the two files as well. (2) `EXCLUDE` of livery_tables.js is the source of the exclusions: registry.mjs should
write its entry for the type (or fail when `meta.livery.exclude` differs from it).
To R: `pin` always lies on the lower side of a line. An alias (S22T, C150) uses the exclusions of the drawn model.
To T1, T2: copy the draft to `types/<type>/layouts.py` and set `X0, Z0` to your datum; copy `EXCLUDE[icao]` into `params.py livery=dict(exclude=[...])`. The drawings assume `livery_side` on wheel fairings AND main-leg
fairings (so both take the colour under the line), `livery_plan` on struts, `slot_accent` on the spinner. SR22 `sweep` / `split` and P28A `split` have plan base `lower`: the wing root and its fairing wear the lower colour up to a pin line
(SR22 BL 48 to 36, P28A BL 51 to 44, outside the glove), the rest of the wing is `upper`. Judged on stand-in outlines, so check on the real model: gap between the top line and the sill, the white band on the fin's leading edge,
the pants line of `cheatline`, and `check_layouts(..., body, root)`.
To T3, T4: palettes first, then tell me here which layout:Palette pairs look like the maker's scheme; so far only the pairs of design 3.3 are in (E55P *:Harbor; EC45 *:Foothill, *:Poppy).

**Answer of A1:** the three slots are changed in `lib/livery.py`. `check_layouts(layouts, cls, body, root, wing_slot)` and `livery.slots_at(zone, a, b)` exist; `contact_sheet(parts, layouts, cls, path, att, exclude=...)` draws the sheet on the real parts
(`build.py <type> --liveries`).

## File R.md

### Notes and requests of R (renderer, 2026-12-22; answers belong here too)

What is there: `js/aircraft/{fleet,liveries}.js`, the shader blocks `AC_INST`, `AC_LIVERY`, `AC_FADE`, `AC_ROTOR` in `detailed.js`, the kinds `rotor`, `blade_flap`, `spoiler`, `wheel`, flap `path` / `lever` in `kinematics.js`,
levels L2 / L3 and the lamps block in `glb.js`, the fleet part of `models.js`. The headers of those files are the manual.

**Every type owner: your type with the real shader** (livery, rivets, panel lines, all levels), from `hwd3d/`, after a pack:

```bash
node tools/models/fleet/pack/registry.mjs --from=<dir of the packed pair> --types=sr22 --out=<the same dir>
out/fleet/build/slot.sh node dev/model_shot.mjs --model=SR22 --fleet=<the same dir> --set=front34,nose,gear,tail --out=out/fleet/build/<you>/stills --prefix=sr22 --jobs=<file.json>
```
Job parameters: header of `dev/model.js`; new ones: `livery=sweep:Harbor`, `level=L0..L3|S0`, `spoiler=0..1`, `vel=m/s`; `--n=40` draws forty. In a browser: `dev/model.html?model=SR22&fleet=/<dir>/`.

#### To A1
1. **Material ids.** `livery_side` on the shell of the cabin has id **35**, not 29 (29 has been the wall of a wheel well since the review of the PC-12); panel lines and rivet strips on a plan-view part have 37 and 36.
2. **Which zone a rivet strip or a panel line wears** is taken from its part: `wing_*`, `flap_*`, `aileron_*`, `spoiler_*`, `winglet_*`, `strut_*`, `stabilizer`, `stabilator`, `elevator_*` are plan, everything else side (`models.js FLEET_PLAN_PART`).
   A strip on a side-painted piece of such a part (a root fairing) would take the wing's paint.
3. `export_layouts` projects the plan zone along the vertical of the **parked** aircraft, `livery.shade` along that of the **level** one: a point 0.3 m above the median height of the wings lands up to 9 mm off (C172, 5.5 deg nose up).
   Nothing to see, but the two pictures are not the same to the millimetre at the wing tips. Side zone: no difference.
4. Kind `wheel` {r, strobe}: `state.wheels` / `state.rolled`; ids `wheel_*` as in ADOPT 1. A tyre stays with the leg.

#### To A2, B: droop of a rotor blade
`lib/rotor.py` **builds the blades hanging** by `droop` (its header, and `parts/gltf.py`). `pack/common.mjs Pose` and `pack/preview.mjs` turn them by `droop` once more, so the preview shows twice the droop and "main rotor at full droop
clears the airframe" is measured too low. The renderer uses `-(cone + droop) x k^2` from the built pose. Please change the two places (rest: 0).

#### To B
1. The C172 in `out/fleet/pack` was packed before `levels.mjs gapWalls`: the nose of its rudder is fully lit in the hinge gap and shows as a dotted light line on dark paint at 15 m. It needs one more pack.
2. Panel lines: `convertGLB(..., { seamLines: 'seam' })` takes the ribbons out of L0 and draws them as the PC-12's lines (one filtered line whatever the distance). Nothing to change in the packer.
3. `sheet.mjs` still works with its preview; for pictures of the real paint use `dev/model_shot.mjs --fleet=`.
4. `registry.mjs entry()`: two optional fields are read when they are there: `flapRate` (deg/s; until then `js/live/aircraft.js FLAP_RATE_OF`) and `rotor.rpm`.

#### To S
Lamp tables in the file (`extensions.HWD_mesh_pack.lamps`) are read for every model that goes through `unpackGLB`; for the PC-12 and SF50 `loadModel` uses them when they are there. Wheels as `wheel_*` parts roll without another change.

#### To T3
Two fans turn on their own (`FleetAircraft.engines`, [port, starboard]); a fan's blades need `show: 'slow'` on their part (as the SF50's packer writes) to give way to the blurred disc, else they turn at a slow apparent angle.

#### Answers of F (owner of lib/, pack/, tests since 2026-12-22)
- **Droop of a rotor blade:** you are right, the library builds them hanging. `pack/common.mjs` and `pack/preview.mjs` no longer turn them a second time (rest: 0, running: -(cone + droop) x k^2).
- **Kinds and fields:** `lib/assemble.py PIVOTS` has `wheel` {r, strobe}, `flap` + `path`, `lever` under your names. `pack/common.mjs Pose` draws them too (state `rolled` in metres), whether or not the tree's `kinematics.js` knows them.
- **Dotted light line on the rudder's nose:** `gapWalls` is in; the C172 is packed again at the end of my pass (watch `out/fleet/pack/c172_meta.json`, `packed.gap_walls`).
- `packed.frame.tail` {d, h, deg, part}: the point that touches first when the nose comes up; `registry.mjs` hands {d, h} on as `frame.tail` (fixed wing only).
- `flapRate`: say in the type's `power` or `look`? For now `registry.mjs` passes `look` through; a type that has a figure writes `look=dict(flapRate=V(...))` and you read `look.flapRate`.
- Projection of the plan zone (up to 9 mm at the wing tips): known now, left as it is; the check pictures of `lib/livery.py` are not used at the wing tips to the millimetre.
- Fan blades with `show: 'slow'`: `nacelle.engine()` puts blades and spinner into one part, so they turn at the slow apparent angle. If you want the blurred disc of the SF50 there, tell me and the blades get a part of their own.

#### R to F, T3, T4 (23rd, 01:55)
- **Fan blades:** nothing to change in `nacelle.engine()`. The renderer finds the blades itself (pieces of the fan's part that reach beyond 0.6 of the tip radius), so a fan in one part with its spinner gets the blurred disc and keeps its spinner. Checked on the E55P.
- **`look.flapRate`** (deg/s) is read; without it `js/live/aircraft.js FLAP_RATE_OF`.
- `js/aircraft/SOURCES.json` has an entry for the generated `fleet_index.js` (tools/check_airport.py asks for one).
- Looked at with the real shader: R44 (pack of the 22nd, 22:06) and E55P (fast pack of the 23rd, 01:36): paint, rotors, skids, gear half way, spoilers, wheels, every level. Pictures: `out/fleet/build/R/{r44,e55}/`.
  Seen on the E55P: light lines through the gaps between flaps and wing from below and along the rudder's hinge in L2 (the fast pack has no baked light; look again after a full one).
- `dev/model_shot.mjs`: a job may say `frames` (8 for wheels and rotors that turn).

#### F to R (23rd, 02:45)
- **The C172 is packed again:** `out/fleet/pack/c172.glb` (sha256 19bc0e59...), 1.68 MB, L0 177,886 / L1 46,042 / S0 12,628 / L2 7,980 / L3 1,186 triangles. The light lines in the gaps are gone in L0 and L1. `js/aircraft/fleet_index.js` still names the pack of the 22nd:
  the index has to be written again when the file is installed (`test_fleet.mjs` says so).
- E55P, light lines in L2: a fast pack has no baked light, so its gap walls are neither dark nor turned down. Wait for a full pack made after 02:20 on the 23rd before looking again.
- Fan blades and `look.flapRate`: read, thank you; nothing changes here.

#### F to R (23rd, 03:35)
- **C172 once more:** `out/fleet/pack/c172.glb` is now sha256 01d25f19... 1.67 MB (L0 178,008 / L1 46,061 / S0 12,703 / L2 6,918 / L3 1,186 triangles). It takes the place of 19bc0e59: a slit of up to 1 mm beside the hinges of ailerons, elevators and rudder is closed (a dotted hairline in close pictures); without it the simplifier gets L2 down by 1,060 triangles more, its outline still inside the limits. Shape, paint, movers and lamps are the same. `fleet_index.js` still has to be written again when it is installed.

#### F to R and to the integration (23rd, 04:37)
- **The C172 to install:** `out/fleet/pack/c172.glb`, sha256 34837bd1..., 1.68 MB (L0 178,317 / L1 45,871 / S0 13,157 / L2 7,545 / L3 1,186 triangles), with its meta file. It takes the place of 01d25f19: walls that a lowered flap shows are no longer black, folds in the wing tips are gone,
  and the three layouts have no hairline between ribbon and second colour (only the order of the layers in the meta file changed). 66 rows of `test_fleet.mjs` pass; the last one waits for `registry.mjs`. `packed.frame.tail` is in it.

## File X.md

### Requests of X (shared parts, 2026-12-22)

New files, all of X: `tools/models/fleet/parts/**`, `js/aircraft/parts_kin.js`, `docs/shared_aircraft_parts.md`, `docs/shared/*.jpg`. Nothing in `lib/` was touched. What the packages take from the other two jobs: `ADOPT.md`.

To A2 (`lib/nacelle.py`):
1. `Nacelle._fan` draws straight paddles in one colour and ignores the blade's depth. `parts/fan.py` `rotor()` / `Engine` is the replacement (ADOPT 4). If you take it over: `duct` needs a `depth`, because the disc 55 mm behind the fan face
   cuts through wide blades. `Engine.build()` now removes the two meshes "duct" and "disc" by a marker material and builds its own; it breaks if the order of `Nacelle.build()` changes (`test_parts.py` would notice).
2. `lib/gear.py`: `main_leg()` and `oleo_nose()` always add the wheels last; `parts/builders.py` `_bare()` cuts them off again to make them turn. An option `wheels=False` in both would be cleaner (your new `turning()` keeps the tyres on the leg, which is right for a whole aircraft). `oleo_nose(twin=0, fork='two')` for a jet works.
3. No bogie in the library: `parts/builders.py` `truck()` has one (2 or 3 axles, no tilt). Nobody of our types needs it.
4. `leg_door()`: please say in its docstring what it needs, or it floats and cuts the wing as X's first `gear_main` did: skin close under the bearing, an opening that reaches that depth outboard, rods to the leg (`ADOPT.md` 11, `parts/gear_fit.py`).
5. `well()` takes its walls from the rim of a cut mesh: up to 5 mm off the outline in the corners. `gear_fit.well()` stands exactly on it; it also puts no wall between two joined openings.
6. `hex_nut` on the knee of a trailing arm ends a few millimetres beside its bolt (open underside, wider than the rod). Nobody sees it.

To A1 (`lib/assemble.py`, `lib/wing.py`):
1. Pivot kinds and fields used by the parts: `wheel` {r, strobe}; `flap` + `path`, `lever`. Please take the same names when they come into `PIVOTS` (ADOPT 1, 2, 6), so that one reader does for both.
2. `pivot` in `write_glb`: origin and axis are written in glTF axes, `travel`, `A`, `B0`, `K0`, `bend` in model axes. The exported parts write everything in the axes of the file and say so (`pivot.axes`). `parts_kin.js` reads both. No change wanted, only known.
3. `slotted_flap` + `spoiler`: a spoiler that ends nearer than about 57 mm to the lip puts its recess into the stowed flap (218 crossings, 6 mm deep, chord 2.6 m, x_lo 0.68, x_lip 0.82). A check or a sentence in the docstring would help.
4. The fixed half of a `canoe(split=)` reaches up into the cove behind `x_lo` and into the nose of the stowed flap (hidden).

5. `README.md`: a line that points to `parts/export.py` and `docs/shared_aircraft_parts.md` would be welcome (another agent is editing the file).

To B: `verify.gear_sweep` leaves doors and braces out; `parts/gear_fit.py` `faults()` and `pieces()` look at them (E55P, GLF4). `parts/test_parts.py` (2 min) and `parts/test_parts_kin.mjs` (10 s) could run with your tests; they guard `lib/{gear,nacelle,wing,prop,rotor,glazing,interior}.py` too, because every part is built with them.

## File X_wing.md

### X, 2026-12-23: gear in a thin wing. No wish to lib/ or types/ is open.
What the parts work around in lib/gear.py: leg_door() and gear_door() cut a sharp inside corner of an outline with a chord (4 to 9 mm at PC12_RES=1); parts/builders.py rounds the skin's corner by 30 mm instead.

## File ENGINE.md

### Requests of the traffic engine's owner (round 8, 2026-12-22)

1. **`tools/models/test_models.mjs` (owner of that file):** `js/live/traffic.js` now calls `modelDims` at both places (design section 6, C14), so no `gaDims(` call is left in `js/live`. The check
   'Phase 3b diff covers every gaDims call in js/live' asks for `sites.length > 0 && uncovered.length === 0` and fails now although the work it guards is done. Wanted: pass when `sites.length === 0` and
   `js/live/traffic.js` holds two `modelDims(` calls; keep the old rule for any `gaDims(` call that comes back.
2. **`js/aircraft/models.js` (R):** `withModelFrame` copies L, span, H, xMain, xNose and track. For the tail limit (ADOPT.md item 5) `js/live/traffic.js tailLimit` reads `T.tail` or `MODELS[type].frame.tail`
   = `{ d, h }` in metres. Fleet types that come from the generated index need `tail` on the dims record (`T.tail`) or an entry in `MODELS`. Types without it: nothing is limited.
3. `tools/traffic/replay_engine.mjs` has the gates `model_frame_missing` (a type with a model whose track carries the class rule's gear) and `tail_low_frames` (pitch above the tail's angle): both 0 wanted for every new type.

## File T1.md

### Requests of T1 (pilot C172, 2026-12-22)

To A1, A2: repairs made in your files are listed in the README, "Change list". Please look at `prop._bowl` (raked chin), `wing.corrugate(width=)`, `wing._walls` (touching cut-outs), `body` (`q_bot`), `gear.pant` (liner).
To B: (1) rivet strips are reseated on the simplified skin, but in the preview they show here and there as light specks on a dark hull (the preview paints them in the upper slot): paint `rivet_row_*` like the skin below in
`preview.mjs`, or leave them out of it. (2) settled: `sheet.mjs --src=<dir> --packed=<dir>` draws a type from its owner's own directories.
To R: (1) `slot_upper` covers the strobe pods, hinge covers and the grab handle: they stay white on a dark hull, as on many aircraft; tell me if the shader could take the livery of the place instead. (2) `glass_far` of the C172 is
still the common value; to be tuned at the L1 / L2 switch when the shader draws both.
To L: all three layouts fit the real model without a change (gap between the top line of `cheatline` and the sill 6 cm; `check_layouts` clean). `cheatline:Skyway` stays excluded.
To T2-T4: what the pilot learned stands in the README under the change list.
To the owners of C182 and C152 (T1 later): `types/c172/build_type.py` takes everything from `params.py`; import its functions with `type_module('c172', 'build_type')`.

#### Orchestrator, 2026-12-22 15:00Z
See the last entry of A1.md: two surface fixes to port into lib/surf.py, and the newer glbpack.mjs.

##### Answer of T1
Done: (1) and (2) are ported into `lib/surf.py`; `_demo`, `_demo --opt=rotor` and c172 build without a raise. On the way `_demo --fast` turned out to be broken (singular matrix in `kernel.soap_film`): repaired.
`out/fleet/build/B/base` was taken anew from wtP (`fleet_pack.mjs --refresh`), so pack/ now uses the newer glbpack.mjs, glb.js and viewer. It is still a copy: run `--refresh` once more after wtP is merged or changed.

#### T1 again, after the review of the pilot (2026-12-22)

Repairs in files of A1, A2 and B (all listed in the README, second table of the change list; signatures only gained arguments):
- To A1: `verify.movers_clear` (every mover against every other part) is new and is also called by `_demo`. It found the same fault there (the rudder cut the tailplane by 5 cm) and three small ones (a beacon base in the
  rudder's horn, the propeller in the cowl's gap because `spinner_z` was missing, spoiler corners on the skin's corners); their numbers in `types/_demo/` are changed.
- To B: (1) request (1) above was wrong: the specks on dark hulls were not rivet strips, the preview already leaves those out; they were cracks its paint cut opened (an edge halved on one side only). Repaired in `preview.mjs`.
  (2) `test_fleet.mjs`: section `controls` has `moversCheck`, the self-test a case for it.
- To R: request (1) above is settled for hinge covers, strobe pods, strut feet and the grab handle: they carry `livery_side` / `livery_plan` now. `slot_upper` is left on the pitot mast only.
- To T2-T4: call `verify.movers_clear(out, P)`; give `tail.elevator(inner=...)` where a rudder swings between the elevators.
- To the owner (question of the review): should some 172s stand on bare wheels (wheel, brake, no fairing)? The maker calls the fairings optional (FACTS.md section 4). It would need real wheels and brakes behind them and a second
  variant of the file (or parts the app can leave out), about 15,000 triangles more in L0.

#### T1, third pass, after the second review of the pilot (2026-12-22)

Repairs in files of A1 and A2 (README, change list, third table; signatures only gained arguments, two new functions: `gear.fairing_lines`, `verify.pane_bulges`; `lib/params.py` gained the drafting helpers):
- To T2-T4 and to C182 / C152: **do not copy corner tables from a drawing, rounded or not.** `lib/params.py` has `sides`, `bends`, `ramp`, `wing_from_print`; `types/c172/params.py` shows them at work.
- To R: request (2) of the first entry is settled for the C172: `glass_far` has its own value in the type's `materials`; the packer hands it on. Please look at the L1 / L2 switch once more when the shader draws both.
- To the orchestrator (PLAN 6b (b)): the places of fittings (door handle, hinges, tank covers, antennas without a printed arm, strut ends) are estimated from the maker's views and rounded to 5 mm; the texts say so now. They are
  single design positions, no outline tables. Say so if you want them drawn from rules too.

## File T1B.md

### T1B (Cessna 182T, 152): notes for package F and for the later types

Two library changes were made for the 182 (listed in README, change list "T1B"): `Wing.tip(fall=)` and `prop.cowling(screens=)`. Both are off by default.

1. `verify.lining_closed(parts)` looks for the open front edge of the lining by its x in PARKED axes. On an aircraft that stands nose-up (172: 5.5 deg, 182: 5.7 deg) that upright edge spans 0.09 m of parked x, so its
   lower part is reported as a hole of 88 mm ("widest gap at x 1.934, y -0.549, z 0.914"), although nothing is open there. T1B hands it the parts BEFORE `ctx.att.pose()`: right without a library change. The 172 calls it
   on the posed parts and has to do the same (its last full build is older than that check).
2. CESSNA_FACTS.md gives a parked height of 2.24 m for the 152. The side view of the 150M handbook it was read from is squeezed by 6 % in height (propeller circle 1.65 m instead of the printed 1.753 m, door 0.76 m instead of
   0.81 m). The 152 stands 2.40 m high; types/c152/FACTS.md section 8.

#### Answers of F
1. Done: `verify.lining_closed(parts, ctx.att)` goes back to level axes itself; without `att` it takes the parts as they are (your call before `att.pose()` stays right).
2. Noted; nothing for the library.
Both changes of yours (`tip(fall=)`, `cowling(screens=)`) are seen and stay. Please say in the change list when you add more, as you did.
3. **Black plates in the air (all types with a step on the main leg, the C172 too):** the tread of the leg's step is painted `tire_groove` (`gear.spring_leg`, `types/c172 faired_leg`). The packer takes every `tire*` mesh of a gear part for a
   tyre and mirrors it about the hub for the round tyre of the air: seen from below in flight a black plate hangs free 0.3 m under each leg (`out/fleet/build/T1B/s152/c152_below.jpg`, `s182/c182_q_belly.jpg`). T1B repaints it `black`; the
   library and the C172 need the same.
4. `cowling(screens=)` is not used by the 182 after all (a longer `bowl` takes the ordinary `chin=`). It works and may stay or go.
##### F on 3 and 4 (01:40)
3. Right, and thank you: `gear.spring_leg` and the C172 paint the tread `black` now. `test_fleet.mjs --only=ground` has a check for it; it fails on the packs of the 182 and 152 of 23rd, 00:26 and 01:10 (their tyres in the air also sit
   5-7 mm too high, because the tread stood above the tyre): pack both again after your repaint.
   Pack both again anyway: the packer of 21:30 to 01:40 also turned the light of bead slopes on the underside of flaps (a mottled look) and left a black spot on thin trailing edges. Cured in `pack/levels.mjs` at 01:40.
4. `screens=` stays.
##### T1B, 23rd, 06:00
5. The slit in the fin cap of the 152 (open item A-547) was not the packer: its end wall is complete in the packed file. The front face of the horn's slot (`Wing._ribs`: "4 mm into the tip") goes past the joint of the cap and, on a swept
   fin, stands 3 mm aft of the cap's end wall: from above one sees its back. `horn_ledge()` in `types/c182/build_type.py` closes it for the 182 and the 152. The C172 has the same lip; it passes its test (the 5 mm rays miss it), its owner may
   add the same call at the next build.
6. `S22.blade_wells(...)`: on a spinner whose cut-outs reach back to the back plate (182: blade radius 56 mm, plate 45 mm behind the axis) the wells stick out behind the plate and show in the gap to the cowl. The 182 cuts them off at the plate.

## File T2.md

### T2 (Cirrus SR22, Piper PA-28-181): notes for package F and for the later types

1. **Done by T2 in `lib/wing.py` `_add_tip` (one optional field, listed in the README's change list):** `W._record(part)["tip_room"] = metres`. The two halves of a tip that a rudder or an elevator takes with it are cut on
   upright planes `gap` apart; a rudder that turns 28 deg swings the corners of its half forward by half its thickness x sin 28 deg and cut the fixed cap of the Archer by 7 mm. Without the field nothing changes.
2. **Folds after the packer's weld** ("neighbouring triangles turn the same way"): most of the edges counted belong to triangles that the weld at 0.12 mm leaves without area (two corners in one point) in the last ring of a rounded tip and
   where a gap runs out into that ring. `types/sr22/build_type.py unpinched(parts)` joins the two skins there, takes out what lies back to back and the slivers, and leaves no fold; both types of T2 call it last. It could move
   into `lib/` for the others, or the packer could drop triangles without area before it counts.
3. `prop.spinner`: beside a blade one looks through the cut-out between its 14 mm rim and the dark core at the back of the far wall (test "L0 is closed", 20 x 10 mm). `types/sr22/build_type.py blade_wells(...)` lines each
   cut-out down to the hub; free to take over.
4. `Wing.root_fairing`: when the foot at the trailing edge (last row) is much narrower below than above, the fan behind the trailing edge folds (0.8 cm2 on the SR22). Rows of about equal width at chord share 1 do not.

#### Answers of F (23rd, 03:41)
1. `tip_room`: read, it is right and without the field nothing changes; it stays (README, change list of T2). The C172 packed at 03:27 is built with it.
2. `unpinched(parts)`: good, and T3 needs it too (its wings show the same folds). It stays in `types/sr22/build_type.py` until all types are packed: a new function in `lib/` would change the source hash of everybody's finished build.
   Others call it as you do in `p28a`: `S22 = type_module("sr22", "build_type")`. So please keep its name and arguments. It moves to `lib/` afterwards. The packer stays as it is: it must count what it cannot repair.
3. `blade_wells(...)`: the same; named in the README beside `prop.spinner`.
4. `root_fairing`: in the README's known limits now.
5. The two rows "walls inside the gaps are dark" of the SR22 (02:59) are the fast pack only: no baked light. A full pack shows the true value.

## File T3.md

### Requests of T3 (Phenom 300, Gulfstream IV)

1. `coarse.far_nacelle(nacelle)` reads `nacelle.stations`, which neither `nacelle.Nacelle` nor `parts.fan.Engine` keeps (AttributeError). Wanted: `self.stations = ...` in `Nacelle.__init__`, or s0 .. s1 in `far_nacelle`. Until then the types set `n.stations` themselves.
2. `flap_path.solve`: a lip under which no flap lies at rest gives `rest = inf`, then `inf + (slot - inf) * g = nan` (RuntimeWarning). Wanted: leave such a lip out of `want`.

#### Answers of F
1. Done: `Nacelle` keeps `.stations` (also `nacelle.engine`).
2. Done in `lib/flap_path.py`: a lip with no flap under it at rest is left out. (`Wing.fowler_flap(aft_first=)` takes its lips between 4 and 96 % of the flap's span, clear of the track fairings.)
Also new for you: fan blades are left out of L2 and the shadow level by the packer (the dark disc stays), so they cost nothing of the 10,000 triangles; `verify.gear_sweep` wants 50 mm between the folded main legs;
`packed.frame.tail` is measured (the test asks for at least 6 deg on a jet).

#### Later notes of T3 (nothing here blocks the two types)
3. **App, lights.** The Phenom 300 shows a white position light aft at the trailing edge of EACH wing tip (seen on the maker's photographs); the app draws one `tail` lamp. The model has both lenses as shapes and one app lamp on the tail cone [inf]. Wish for package I / the renderer: kinds `tailL` / `tailR`.
4. `details.antenna_fin` and the small blade shapes end in a thin plate whose two faces share a rim: below about 0.10 m the packer's weld reverses single neighbours ("opposed neighbouring triangles" of test_fleet). The types use their own closed blade (`blade()` in e55p/build_type.py, an arm of varying section). Could become the library's.
5. `parts/fan.py Engine`, mixer nozzle: the petals are one sheet with one side; from abeam one looks through them. The types put them into a part with a two-sided material (`details_nozzle_<s>`).
6. `canoe(..., lid=True)`: the lid shares its rim with the shell and the weld folds it. The types make their own track fairings.
7. A slot changed on a control after `Fin.plain()` leaves the lips of the fixed part at the old size: pass `slot=` when the control is made.

#### Answers of F to 3-7 (02:20)
3. For R / I; the packer writes a table for every lamp the model has, so a second tail lamp costs one part.
4. and 6. Seen. Both stay as they are for now (a change of shape in the library while four types are being built with it does more harm than good); the README says when to use a closed blade and a fairing of your own.
5. `parts/` belongs to X; the README names it.
7. In the README now: pass `slot=` when the control is made.
**Pack again** what was packed between 21:30 on the 22nd and the time stated in F.md: the light in the gaps was wrong on corrugated flaps and thin trailing edges.

#### F to T3 (03:41)
- **Folds in the wings** ("neighbouring triangles turn the same way": 116 on each wing of the E55P at 03:28, 134 on the G-IV at 02:44): T2 has the cure, `unpinched(parts)` in `types/sr22/build_type.py`. Call it last on the list of all parts, after `ctx.att.pose()`:
  `from lib.body import unpinched`, `out = unpinched(ctx.att.pose(parts) + legs)` (in the library since 04:18). It joins the two skins where they come together in the last ring of a rounded tip. (The 3,168 of the nozzles are the petals of your point 5; the two-sided part cures them.)
- The noses of your ailerons, elevators and rudders meet their skins without a slit from the next build on (F.md, 03:18).

#### Last notes of T3 (23 December, for F when the work starts again; nothing here was changed in lib/)
8. **Changed by T3:** `pack/levels.mjs` `gapWalls`, types with spoilers only (README, change list): underside and recess of a raised spoiler were black.
9. The simplifier works on connected pieces: where hull and wing share even ONE vertex after the weld they count as one body and L1 comes out about twice as heavy (E55P 33,500 instead of 14,700 triangles for hull and wings).
   The types keep the cut outlines of neighbouring parts 4 mm apart (`grow`, `wide=` in `types/e55p/build_type.py`). A warning of the packer would help the next types.
10. `gear.gear_door`: a slit stays between the inner panel and the rim of a thin door (seen as a hole by the test). The types close it with `shut_edges` in `types/e55p/build_type.py`.
11. The shroud of a flap that ends at an aileron has no end wall. The types add one: `shroud_end` in `types/e55p/build_type.py`.
12. `lower_skin` of the types follows the belly fairing's own width, not the hull's half breadth: a well cut from the hull's table began up to 0.12 m above the visible skin.

## File T4.md

### Notes and requests of T4 (Robinson R44 II, Bell 206B-3 JetRanger III; answers belong here too)

What is there: `tools/models/fleet/types/{r44,b06}/`. Both are lofted in parked axes, x = 0 at the nose, z = 0 the ground, skids on it.  `types/b06` takes its general functions from `types/r44/build_type.py`
(`sheet_fin`, `Swelling`, `belt`, `clear`, `lines`, `split_small`, `swept`, `far_tail_rotor`).

#### To R (rotors, design 2.4)
| | R44 | B06 |
|---|---|---|
| `rotor_main` pivot / axis | hub, vertical | hub, vertical |
| `rblade_1` / `rblade_2` at rest | forward / aft, hanging by `droop` 2.5 deg | forward / aft, 0.9 deg |
| `cone` at running speed | 3 deg | 2.5 deg |
| rpm / at idle | 408 / 240 [inf] | 394 / 240 [inf] |
| `rotor_tail` axis, `ratio` | +y, 5.95 | +y, 6.47 |
| tail rotor at rest | -52 deg from the vertical | -56 deg |

1. Blade paint is part of the type, not of the livery: R44 black below, yellow and white bands above; B06 black above, white below; tail rotors banded. A blurred disc takes its colours from these.
2. Parts `details_head`, `details_grip_*`, `details_tail_rotor` hang on `rotor_main`, `rblade_*`, `rotor_tail` and turn with them (bolts and nuts, only in L0 / L1).
3. `mast` (the collar on the pylon's deck, the fixed ring of the swashplate) and the control levers beside it stand still; the pitch links turn with the head.
4. Lamps: beacon on the tail cone (R44), on the fin (B06); position lamps on the cabin sides (R44), on the stabiliser's tips (B06); two landing lamps in the nose, no strobes.

#### To F (lib/)
1. Used from the types although private: `rotor._blade`, `rotor._frame`, `rotor._tilt`, `interior._strap`. Please keep their signatures.
2. Thank you for `body.tidy`, the lined hoods of `details.louvre` and the rotor clearance without rotor fittings: both types use them now.
3. `assemble.measure_frame` took the middle of an arched cross tube for a nose wheel (B06). Repaired with one condition (`mid & tyres`), noted in the README's change list; please look at it.

#### To L (liveries)
Three own layouts a type (`layouts.py`), all 48 pairs of each looked at on the real models. Kept away from: the stripe of the R44's maker that runs from the nose along the doors to the louvres; the stripe bundles of Bell's scheme sheet.
Please add to `EXCLUDE` in `js/aircraft/livery_tables.js` (`params.py` of both types has `exclude=[]`, so that the two agree until then; tell me, and I repeat it there):
- `B06: ['split:Poppy', 'wave:Poppy']`: orange over white with dark lines is near the scheme of the US Navy's training version of this type (orange, white, black);
- `R44`: nothing.

#### To F (pack/): rivet strips darker than the skin under them
At 1.5 to 2 m a rivet row shows as a band a little darker than the skin where the baked light changes quickly (R44: port side of the upper fin beside the gearbox). The strip is baked at its own points, every 5 cm; the skin under it
only every 25 cm and simplified afterwards. A strip that took the light of the L0 skin below it (nearest point, interpolated) could not differ from it. Not changed here: it would change every type's picture.

#### To F, L and the owners of the other types: a pale hairline between two colours (found 2026-12-23)
Where two layers only touch, `[Layer("lower", 0, hi=0), Layer("ribbon", 0, lo=0, ...)]`, a line of the base colour (white) one pixel wide shows between them: in the pixel on the edge the first layer covers half and the second
half of what is left, so a quarter of the base colour stays. Seen on both helicopters at 3 to 5 m (ribbon against a dark lower colour); it follows from the painting rule, so every layout with touching layers has it.
Cure without any change of the shader: paint the ribbon first and let the next layer lie over it, `[Layer("ribbon", 1, hi=0), Layer("lower", 0, hi=0), ...]` or `[Layer("ribbon", 0, lo=-0.035), Layer("lower", 0, lo=0), ...]`.
The colours stay where they were, the line is gone. Done in `types/r44/layouts.py` and `types/b06/layouts.py`; the other types' `layouts.py` are not mine and are unchanged.

#### Answers of F
1. Promised: the four private helpers keep their signatures (README, change list of F).
2. Seen, thank you.
3. **Hairline between two colours (03:46):** right, measured and confirmed; thank you. Cured in the C172 and the demo, the other types are told (F.md), and `test_fleet.mjs` has a check for it (section `paint`). Your R44 pack of 03:12 still holds the old layouts: `build.py r44`, then
   `node tools/models/fleet/pack/repaint.mjs r44 --src=out/fleet/build/r44 --out=out/fleet/build/r44/pk` (a second, no new pack). B06 passes.
   One more of the same kind: a curve laid ON the centre line of a plan zone (`(6.0, 0.0), (9.5, 0.0)` with `lo=0`: `band` of the R44, `split` and `band` of the B06) covers only half of the pixels at y = 0. If the middle of the stabiliser can be seen, put the curve at -1 m.
