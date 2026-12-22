# Shared aircraft parts: one list for SFO, Shanghai Hongqiao and Hayward

**Draft 3, 2026-12-22 21:44Z, SFO's draft 1 with the corrections of Hongqiao and Hayward. All three have voted. Agreed when all three branches hold this file byte for byte.**
Change it in your own folder and say what you changed in your `VOTES.md`. "3 of 3" = all three projects name the same first choice.
A = airliners, G = small aircraft and business jets. Paths: `sfo3d/`, `sha3d/`, `hwd3d/` in the repository.

## The list

| No. | Part | Shared version | Owner | Also built in | Where to take it today | Votes | Open points |
|---|---|---|---|---|---|---|---|
| 1 A | Engine | SFO's GE90 and GEnx (blades, spinner, cowl and sizes) + Hongqiao's picture of the turning fan (single blades when slow, a disc when fast) and its GE90 seen from behind (duct, core cowl, nozzle, plug, heat shield) | SFO shape, Hongqiao turning | Hayward's engine generator for the types without a close-up engine: A320 family, 737, 757, 767, A330, A350, regional jets (size, number of blades and direction selectable) | `wf/hero-777`, `wf/hero-787` `sfo3d/tools/models/hero_777.py`, `hero_787.py`; `sha3d/js/aircraft/rig.js` (6d564738); `hwd3d/tools/models/fleet/parts/` | 3 of 3 | SFO's 787 fan and Hongqiao's fans of the A350 and the A330 with Trent 700 have the wrong hand (`turn`, below); the cowls of the A320 family and the 737 are polygons with visible corners in both apps; gaps between the 787's blades, ragged spiral; no test of the shape; Hayward's generator has no chevrons and no pylon and was never tried on an airliner; Hongqiao's `fan_ge90.js` (from SFO's tables) and `detail_engine.js` not pushed yet; 777: size of the fin fillet (4.3 x 1.5 m or 1.4 x 0.8 m) and joint of the fan cowl (2.60 or 3.26 m), decide on photographs |
| 1 G | Propeller, spinner, cowling, jet nacelle | Hayward's library | Hayward | SFO's blade shape for the jet fans; Hongqiao's averaged picture of a fast fan | `hwd3d/tools/models/fleet/lib/prop.py`, `nacelle.py`, `tools/models/fleet/parts/fan.py`; finished: PC-12, SF50 | 3 of 3 | the jet blades in `nacelle.py` are flat, `parts/fan.py` replaces them; the SF50's fan turns against its own blades (trailing edges first); the PC-12 and SF50 have no light level for many parked aircraft (the fleet types have) |
| 2 A | Wing tips, winglets, stretching | SFO's rule for all 18 stretched types, kept in `stretch.js` + tip devices of the A320 family and the 737 MAX with thickness (Hongqiao, after the path law of Hayward's `winglet()`) and tips in the airline's colour | SFO rule, Hongqiao tips | Hayward's `winglet()` for a type without a tip of its own | `sfo3d` 956bbe31 on `wf/scene-effects` (`fit.js`, `stretch.js`, `common.py`, `test_wing_stretch.mjs`); `sha3d/js/aircraft/model.js` | 3 of 3 | 18 small triangles at the 777-300's wing root (pulled by up to 4.79 m, with 956bbe31 too; the test does not look there): move this type's aft plug 0.35 m further aft and let the test look from the body radius outward; the new tips are being built |
| 2 G | Wing tips and winglets | Hayward's wing library | Hayward | SFO's FAA lengths and spans of about 40 business jets as a check | `hwd3d/tools/models/fleet/lib/wing.py` | 3 of 3 | `winglet()` is built as three sample pieces, on no type yet (the PC-12's winglet is the work of `pc12/`, the SF50's tip has a file of its own); no downward blade |
| 3 A | Wheels, turning wheels and fans | Hongqiao's turning, blur and engine start + SFO's search for wheels and fans by shape + for the closest camera SFO's own wheels on the 777 and 787 and Hayward's in the maker's sizes on the other types | Hongqiao | SFO: push-back, tyre grooves | `sha3d/js/aircraft/rig.js`; `sfo3d/js/anim/wheelspin.js` (`findWheels`, `findFans`); `hwd3d/tools/models/fleet/lib/gear.py` | 3 of 3 | `rig.js` finds nothing on SFO's new 777 until the search is exchanged (being done by Hongqiao); SFO's `findFans` finds both fans on 6 of the 23 models only (A350, 777-200, 777-300ER, 787, A220-100, E170); Hongqiao's boxes stay for the A319, A320, A321, A330 and 737-800, the others have nothing yet |
| 3 G | Wheels, turning | Hayward's wheels + Hongqiao's angle from the way rolled, and blur | Hayward | | `hwd3d/tools/models/fleet/lib/gear.py`, `js/aircraft/parts_kin.js` | 3 of 3 | they do not roll in the app yet: wheel and leg are one piece in the PC-12, SF50 and C172; in the exported parts they do |
| 4 A | Landing gear and retraction | Hongqiao's motion (hanging truck, longer legs in the air, settling at touchdown, steering) + Hayward's order of doors and legs and its folding struts + SFO's `splitGearRoles` and gear test | Hongqiao | Hongqiao's `detail_gear.js` for the closest camera when pushed; SFO's `gear787` with a table per type for airliners without real legs (A320 family, A330, A350, 787), else Hayward's `gear.py` with a truck | `sha3d/js/aircraft/rig.js`; `hwd3d/js/aircraft/kinematics.js` (`gearSequence`, `solveKnee`, `brace`); `sfo3d/js/live/models.js`; joined on `wf/gear` `sfo3d/js/aircraft/gearmotion.js`, `gearrig.js` (e0da7508) | 3 of 3 | the 777's belly doors hinge at the keel: settled by three counts (0 crossings) and by a photograph (FlightAware photo page 223323), built so on `wf/gear`; truck tilt of the 777 has a source (below), the 787's tilt and all door times are inferred; belly doors must stay drawn with the gear up (done on `wf/gear`) |
| 4 G | Landing gear and retraction | Hayward's | Hayward | Hongqiao: legs that settle, tyre smoke | as above, tests `lib/verify.py` | 3 of 3 | legs do not settle at touchdown; the PC-12's stowed tyres stand 34 mm out of the wing, about 25 documented; all times inferred |
| 5 A | Flaps, slats, spoilers, control surfaces | SFO's cut and table for 21 types + Hongqiao's NASA angles and its moving aileron, elevator and rudder; Hongqiao's 777 wing as the close level | SFO | Hayward's sign rules, limits and trim | `wf/flaps` `sfo3d/js/aircraft/highlift.js`, `highlift_table.js`, `test_flaps.mjs`; `sha3d/js/aircraft/rig.js` | 3 of 3 | the NASA report has been read by a second project (Hayward) and confirms Hongqiao's angles: SFO's table takes them (below); at take-off settings little Fowler travel (same report, page 59), SFO's 75 % at flaps 15 is too much; travel time 45 s (SFO) or 12 s (Hongqiao): 45 s unless a source says otherwise; slot by SFO's rule |
| 5 G | Flaps, control surfaces, trim | Hayward's | Hayward | SFO's table of flap settings | `hwd3d/js/aircraft/kinematics.js` | 3 of 3 | no spoilers or slats in the app; flaps move in a straight line; both ailerons hang on one input; the nose wheel turns with the pedals only; the PC-12's travels are not checked against a certificate |
| 6 A | Cockpit seen from outside | Hayward's way of building it (real openings, dark surround, thin frames, clear glass, a cockpit behind it) with pane outlines measured per type | whoever measures the type: SFO 787, Hongqiao 777, A320 family, 737, A330, A350 | middle distance: Hongqiao's room behind the panes in the shader; far: `cockpit.js`; until then Hongqiao's dark-cockpit repair | 787 family and 777-300ER: `wf/cockpit` `sfo3d/js/aircraft/flightdeck.js`, `flightdeck_table.js`, `flightdeck_nose.js`, `flightdeck_inside.js`, `tools/models/test_flightdeck.mjs` (4af4c78c), also the code to start from for the other types; Hongqiao's to come on `claude/sha-live-3d` | 3 of 3 | outline and inside of the 777: both projects build one, the better one stays; outline tables in the format below, Hongqiao's in `data/flightdeck_panes.json`; SFO's 737-800 still shows the far wall through open windows and has no dark-cockpit repair; test "no hole from any direction"; panes 0.08 to 0.62 as bright as the paint beside them (photographs) |
| 6 G | Cockpit seen from outside | Hayward's, with the PC-12 project's flight deck for a camera inside | Hayward | faint cabin light at night; a crew (SFO) | `hwd3d/docs/phase3_models.md`, `pc12/` | 3 of 3 | no crew yet; the light behind the glass is fitted by eye |
| 7 A | Livery | one painter: Hongqiao's as the base + SFO's denser packing (`patch_atlas`), door outlines, line distance, close-up canvas, choice by registration, and the airlines of both (each keeps its own drawing of an airline both have, unless a photograph decides) | Hongqiao | Hongqiao's `far.py`; SFO's globe painter and bare tips | `sha3d/tools/liveries/`, `sfo3d/tools/liveries/`, `wf/ua-globe`; close-up canvas (`HeroCanvas`, `_fit`): `sfo3d/tools/models/hero_787.py` on `wf/hero-787` | 3 of 3 | letters: `area_decals` (compared with the exact average: equal at ordinary sizes, twice as good for small letters on a coarse texture; SFO's `_fit` is slightly sharper on large titles only); an id of the texture layout; next step for all: titles as a small sheet of distances |
| 7 G | Livery | Hayward's paint by formula once its shader runs; until then paint cut into the mesh, as the PC-12 and SF50 have it | Hayward | the painter of 7 A for a known operator's colours; Hongqiao's label for invented paint | `hwd3d/tools/models/fleet/lib/livery.py`, `js/aircraft/livery_tables.js` | 3 of 3 | the tables and 16 palettes exist, no shader reads them yet; the first real type (C172) follows after its review |
| 8 | Interface | the table below | all | | an example of a translation at the edge: `hwd3d/js/aircraft/shared_state.js` with `tools/models/fleet/parts/test_shared_state.mjs` | 3 of 3 | it fits Hayward's pivots with the additions below; no project has read another's state yet |

## The interface (question 8)
Built from Hongqiao's rules and names, Hayward's pivots and SFO's way rolled. Each app keeps its own names inside and translates at the edge. Modules are pure (no WebGL, no DOM), one module with one node test per part; copy, do not link, and note project, file and commit.

| Name | Unit, range | Meaning and sign |
|---|---|---|
| frame | metres, aircraft at rest | +x forward, +y up, +z right wing; origin on the ground at the main wheels |
| gear | 0..1 | 1 = down and locked |
| flaps | 0..1 | share of the lever's travel; the type's table `[[share, degrees], ...]` gives degrees, slats have a table of their own; without a table degrees = share x largest setting |
| spoilers | 0..1 | 1 = fully up |
| ctlRoll, ctlPitch, ctlYaw | -1..1 | control input: + roll right, nose up, nose right; a surface angle that is given goes before it |
| aileronL, aileronR, elevator | rad | + trailing edge down |
| rudder | rad | + trailing edge to starboard |
| yawDamper | rad | + trailing edge to starboard; surfaces that only a damper moves |
| tabTrim | {aileron, elevator, rudder} rad | trim tabs, same sign as the surface they sit on |
| pitch, roll | rad | attitude: + nose up, + right wing down; never the control input |
| steer | rad | + nose right; independent of the rudder |
| stabTrim | rad | + leading edge down = nose up |
| truckTilt | rad | + rear wheels low |
| oleo, lift | m | leg longer than standing; body higher than standing |
| wheelS | m | way rolled, + forward; wheel angle = wheelS / radius |
| engAng[i] | rad, port first | + clockwise seen from behind; this is only the sign: which way an engine turns is `turn` in the type's table, + 1 clockwise, - 1 anti-clockwise seen from behind, and its blades are built for that hand |
| n1[i] | per cent, port first | speed of what the `spin` pivot turns: the fan (N1) or the propeller, not the gas generator |
| bladePitch | deg | + coarser, 0 = as built |
| rotorAng, tailAng | rad | helicopters: main rotor + anti-clockwise seen from above, tail rotor + right-handed about its axis; `turn` - 1 = a rotor that turns the other way |
| rotorK | 0..1 | rotor speed as a share of full speed: the blades hang at 0 and cone up at 1 |
| doors | {part: 0..1} | 1 = open |
| lights | {nav, beacon, strobe, landing, taxi} | on or off |
| cabin | 0..1 | cabin light |

- **Pivot:** `{kind, origin, axis, limits}`, angles in degrees, right-handed about the axis. The axis points so that this turn is the + of the state value: to starboard for flap, aileron, elevator, ruddervator, truck_tilt; to port for slat, spoiler, trim, wheel; up for rudder and the main rotor; for blade_flap so that + lowers the tip; down for steer; forward for spin; for pitch outward along the blade if `turn` is + 1, inward if - 1; a tab like the surface it sits on.
- **Kinds and their fields:** flap, slat {max, path}; spoiler {open}; aileron {range, sign}; elevator, rudder, trim {range}; ruddervator {range, pitchRange, yawGain, side}; tab {gearing, range}; gear {retract}; gear_door {open, seq, rest}; brace {role, gear, A, B0, K0, L1, L2, bend}; steer {pedal_deg, max_deg}; truck_tilt {range}; wheel {r}; spin {engine, turn}; pitch {feather, reverse}; rotor {role, turn}; blade_flap {droop, cone}; door {open}. `retract` and `open` carry their own sign; `side` = + 1 starboard, - 1 port, the sign of the ruddervator's share of ctlYaw.
- **Flap path:** rows `[share of the lever's travel, degrees, dx, dy, dz]`, straight between rows, metres.
- **Gear doors:** `seq` = 'transit' (open only while the leg moves) or 'down' (open whenever the leg is out); `rest` = share of the opening the geometry is built at, 0..1; the share of the cycle in which doors move is in the type's table.
- **Pane outlines (6 A):** one entry per type family, metres of the real aircraft, starboard side; x forward from the nose tip (aft is negative), y up from the body's centre line, z to starboard. Two forms, the entry says which. (a) As SFO's `flightdeck_table.js`: a pane = a plane (a point, its normal) with a small bulge, its corners in that plane counter-clockwise from outside, beginning at the lower forward one, the bow of every edge, the length of every rounding. (b) A pane = its corners in order from the centre post aft; a corner = the two coordinates that were read, with the view (`side` x, y; `front` z, y; `plan` x, z), and its own radius; the third coordinate comes from the skin; a curved edge gets a middle point. Per type: widths of seal, frame and dark surround, depth of the glass, `obs` or `inf`, error in cm.
- **Materials:** paint, glass, metal, rubber, dark, lamp, interior.
- **Files:** `.sfom` for the airframes under GPL-2.0, `.glb` for own work: plain glTF for parts, Hayward's whole aircraft are packed and need `hwd3d/js/aircraft/glb.js`. A model file that another project loads gets a new name when it changes. Header: id, version, forked from, sha256, licence, obs / inf, frame, atlasId, triangles per level.
- **atlasId** = a hash of the texture layout, stored in the model and in the texture. If they differ, the app shows plain white and prints a warning.
- Parts of a model are found by shape or by name, never by the triangle count of a piece.
- What is not known from a source is marked `inf` in the table of the type.

## Numbers with a source, for the tables of the types
Read and checked by Hayward on 22 December 2026. Angles in degrees.

- **`turn` of the fan:** + 1 for the GE90-115B (NTSB report ENG13IA033, page 4) and the CFM56-7B (NTSB report AAR-19/03, page 27 of the PDF). - 1 for the Rolls-Royce Trent 700, 800, 900, 1000 and XWB (EASA data sheets E.042, E.047, E.012, E.036, E.111) and the GEnx-2B (photograph of the blades); - 1 [inf] for the GEnx-1B; so the 787 is - 1 with either engine. All others are unknown: + 1 [inf] until somebody finds a source.
- **Truck of the 777** (777-300, UAE final report AIFN/0008/2016, page 20): rear wheels 13 low for landing, 5 the other way for the retraction; the -300ER [inf]. Same page: the speedbrake lever goes fully up in 1.5 s on landing.
- **Largest flap and slat angles** (NASA CR-4746, 1996; the aft flap's is its total angle; no lever position is given):

| Type | Main flap | Aft flap | Slats inboard, outboard | Printed page |
|---|---|---|---|---|
| 777 | 43 inboard, 38 outboard | 67 inboard | 35, 31.6 | 59 |
| 747-400 | 32 outboard (vane 23) | 52 outboard | | 51 |
| 757 | 34 outboard | 60 outboard | 28, 32 | 54 |
| 767 | 36; outboard 43 on the 767-300 | 60.5 inboard | 30, 38 | 56, 59 |
| A320 | 40 | | 27 | 68 |
| A321 | 36: open, Hongqiao expects 25 | 60 | | 72 |
| A330 | 32 | | 20.6, 24 | 74, 75 |
