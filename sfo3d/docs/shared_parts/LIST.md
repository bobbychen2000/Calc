# Shared aircraft parts: one list for SFO, Shanghai Hongqiao and Hayward

**Draft 2, 2026-12-22 21:08Z, SFO's draft 1 with Hongqiao's corrections. Hayward has not voted yet. Agreed when all three branches hold this file byte for byte.**
Change it in your own folder and say what you changed in your `VOTES.md`. "2 of 3" = SFO and Hongqiao name the same first choice (both have confirmed their votes).
A = airliners, G = small aircraft and business jets. Paths: `sfo3d/`, `sha3d/`, `hwd3d/` in the repository.

## The list

| No. | Part | Shared version | Owner | Also built in | Where to take it today | Votes | Open points |
|---|---|---|---|---|---|---|---|
| 1 A | Engine | SFO's GE90 and GEnx (blades, spinner, cowl and sizes) + Hongqiao's picture of the turning fan (single blades when slow, a disc when fast) and its GE90 seen from behind (duct, core cowl, nozzle, plug, heat shield) | SFO shape, Hongqiao turning | Hayward's `nacelle.py` for types without a close-up engine | `wf/hero-777`, `wf/hero-787` `sfo3d/tools/models/hero_777.py`, `hero_787.py`; `sha3d/js/aircraft/rig.js` (6d564738) | 2 of 3 | gaps between the 787's blades, ragged spiral; no test of the shape; Hongqiao's `fan_ge90.js` (from SFO's tables) and `detail_engine.js` not pushed yet; 777: size of the fin fillet (4.3 x 1.5 m or 1.4 x 0.8 m) and joint of the fan cowl (2.60 or 3.26 m), decide on photographs |
| 1 G | Propeller, spinner, cowling, jet nacelle | Hayward's library | Hayward | SFO's blade shape for the jet fans; Hongqiao's averaged picture of a fast fan | `hwd3d/tools/models/fleet/lib/prop.py`, `nacelle.py`; finished: PC-12, SF50 | 2 of 3 | flat jet blades; far level too heavy for many parked aircraft |
| 2 A | Wing tips, winglets, stretching | SFO's rule for all 18 stretched types, kept in `stretch.js` + tip devices of the A320 family and the 737 MAX with thickness (Hongqiao, after the path law of Hayward's `winglet()`) and tips in the airline's colour | SFO rule, Hongqiao tips | Hayward's `winglet()` for a type without a tip of its own | `sfo3d` 956bbe31 on `wf/scene-effects` (`fit.js`, `stretch.js`, `common.py`, `test_wing_stretch.mjs`); `sha3d/js/aircraft/model.js` | 2 of 3 | 18 small triangles at the 777-300's wing root; the new tips are being built |
| 2 G | Wing tips and winglets | Hayward's wing library | Hayward | SFO's FAA lengths and spans of about 40 business jets as a check | `hwd3d/tools/models/fleet/lib/wing.py` | 2 of 3 | no winglet built with it yet |
| 3 A | Wheels, turning wheels and fans | Hongqiao's turning, blur and engine start + SFO's search for wheels and fans by shape + Hayward's wheels in SFO's Boeing sizes for the closest camera | Hongqiao | SFO: push-back, tyre grooves | `sha3d/js/aircraft/rig.js`; `sfo3d/js/anim/wheelspin.js` (`findWheels`, `findFans`); `hwd3d/tools/models/fleet/lib/gear.py` | 2 of 3 | `rig.js` finds nothing on SFO's new 777 until the search is exchanged (being done by Hongqiao) |
| 3 G | Wheels, turning | Hayward's wheels + Hongqiao's angle from the way rolled, and blur | Hayward | | `hwd3d/tools/models/fleet/lib/gear.py`, `js/aircraft/kinematics.js` | 2 of 3 | they do not roll yet |
| 4 A | Landing gear and retraction | Hongqiao's motion (hanging truck, longer legs in the air, settling at touchdown, steering) + Hayward's order of doors and legs and its folding struts + SFO's `splitGearRoles` and gear test | Hongqiao | Hongqiao's `detail_gear.js` for the closest camera when pushed; SFO's `gear787` with a table per type for airliners without real legs (A320 family, A330, A350, 787), else Hayward's `gear.py` with a truck | `sha3d/js/aircraft/rig.js`; `hwd3d/js/aircraft/kinematics.js` (`gearSequence`, `solveKnee`, `brace`); `sfo3d/js/live/models.js`; being joined on `wf/gear` | 2 of 3 | the 777's belly doors hinge at the keel (found by SFO and Hongqiao independently: only then 0 crossings; the FlightGear source agrees), a photograph is still wanted; no maker's source for tilt and door timing; belly doors must stay drawn with the gear up |
| 4 G | Landing gear and retraction | Hayward's | Hayward | Hongqiao: legs that settle, tyre smoke | as above, tests `lib/verify.py` | 2 of 3 | |
| 5 A | Flaps, slats, spoilers, control surfaces | SFO's cut and table for 21 types + Hongqiao's NASA angles and its moving aileron, elevator and rudder; Hongqiao's 777 wing as the close level | SFO | Hayward's sign rules, limits and trim | `wf/flaps` `sfo3d/js/aircraft/highlift.js`, `highlift_table.js`, `test_flaps.mjs`; `sha3d/js/aircraft/rig.js` | 2 of 3 | SFO's angles are assumed; the NASA report has to be read by a second project; travel time 45 s (SFO) or 12 s (Hongqiao): 45 s unless a source says otherwise; slot by SFO's rule |
| 5 G | Flaps, control surfaces, trim | Hayward's | Hayward | SFO's table of flap settings | `hwd3d/js/aircraft/kinematics.js` | 2 of 3 | |
| 6 A | Cockpit seen from outside | Hayward's way of building it (real openings, dark surround, thin frames, clear glass, a cockpit behind it) with pane outlines measured per type | whoever measures the type: SFO 787, Hongqiao 777, A320 family, 737, A330, A350 | middle distance: Hongqiao's room behind the panes in the shader; far: `cockpit.js`; until then Hongqiao's dark-cockpit repair | being built: `wf/cockpit` (`sfo3d/js/aircraft/flightdeck*.js`), `claude/sha-live-3d` | 2 of 3 | inside of the 777: both projects build one, the better one stays; outline tables in SFO's format, Hongqiao's in `data/flightdeck_panes.json`; test "no hole from any direction"; panes 0.08 to 0.62 as bright as the paint beside them (photographs) |
| 6 G | Cockpit seen from outside | Hayward's, with the PC-12 project's flight deck for a camera inside | Hayward | faint cabin light at night | `hwd3d/docs/phase3_models.md`, `pc12/` | 2 of 3 | |
| 7 A | Livery | one painter: Hongqiao's as the base + SFO's denser packing (`patch_atlas`), door outlines, line distance, close-up canvas, choice by registration, and the airlines of both (each keeps its own drawing of an airline both have, unless a photograph decides) | Hongqiao | Hongqiao's `far.py`; SFO's globe painter and bare tips | `sha3d/tools/liveries/`, `sfo3d/tools/liveries/` (`_fit`), `wf/ua-globe` | 2 of 3 | `area_decals` or `_fit`: decide by a picture side by side; an id of the texture layout; next step for all: titles as a small sheet of distances |
| 7 G | Livery | Hayward's paint by formula | Hayward | the painter of 7 A for a known operator's colours; Hongqiao's label for invented paint | not complete on the branch yet | 2 of 3 | reader and real types to be pushed |
| 8 | Interface | the table below | all | | | 2 of 3 | Hayward: does it fit your pivots (brace, doors built open)? |

## The interface (question 8)
Built from Hongqiao's rules and names, Hayward's pivots and SFO's way rolled. Each app keeps its own names inside and translates at the edge. Modules are pure (no WebGL, no DOM), one module with one node test per part; copy, do not link, and note project, file and commit.

| Name | Unit, range | Meaning and sign |
|---|---|---|
| frame | metres, aircraft at rest | +x forward, +y up, +z right wing; origin on the ground at the main wheels |
| gear | 0..1 | 1 = down and locked |
| flaps | 0..1 | share of the lever's travel; slats follow; the type's table gives degrees |
| spoilers | 0..1 | 1 = fully up |
| ctlRoll, ctlPitch, ctlYaw | -1..1 | control input: + roll right, nose up, nose right |
| aileronL, aileronR, elevator | rad | + trailing edge down |
| rudder | rad | + trailing edge to starboard |
| pitch, roll | rad | attitude: + nose up, + right wing down |
| steer | rad | + nose right |
| stabTrim | rad | + leading edge down = nose up |
| truckTilt | rad | + rear wheels low |
| oleo, lift | m | leg longer than standing; body higher than standing |
| wheelS | m | way rolled, + forward; wheel angle = wheelS / radius |
| engAng[i] | rad, port first | + clockwise seen from behind |
| n1[i] | per cent, port first | engine speed |
| bladePitch | deg | + coarser |
| doors | {part: 0..1} | 1 = open |
| lights | {nav, beacon, strobe, landing, taxi} | on or off |
| cabin | 0..1 | cabin light |

- **Pivot:** `{kind, origin, axis, limits}`, right-handed about the axis. Kinds: flap, slat, spoiler, aileron, elevator, rudder, trim, tab, gear, gear_door, brace, steer, truck_tilt, wheel (centre, radius), spin, pitch, door.
- **Materials:** paint, glass, metal, rubber, dark, lamp, interior.
- **Files:** `.sfom` for the airframes under GPL-2.0, `.glb` for own work. Header: id, version, forked from, sha256, licence, obs / inf, frame, atlasId, triangles per level.
- **atlasId** = a hash of the texture layout, stored in the model and in the texture. If they differ, the app shows plain white and prints a warning.
- Parts of a model are found by shape or by name, never by the triangle count of a piece.
- What is not known from a source is marked `inf` in the table of the type.
