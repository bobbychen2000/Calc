# Landing gear in motion: 777-300ER and 787-9 (22 Dec 2026)

The owner asked for the gear retraction as its own clear shot (`k1_gear` in the take-off film) and, today, that the three airport projects pool their best parts ("the landing gear and retractable landing gear animations"). This lane makes our gear move like the real one,
taking what Hongqiao and Hayward already have. Branch `wf/gear`. Read `00_rules.md` first, `60_aircraft.md` for background, `docs/shared_parts/VOTES.md` and `docs/AIRCRAFT_COMPONENTS.md`.

**Today:** `js/live/models.js` (`gearLegs`, `splitGearRoles`, `gearPivots`), shader parts in `js/three/aircraft.js` (`uGearT`), the 787's legs in `js/aircraft/model.js` (`gear787`), flight phases in `js/live/traffic.js`. Faults:
1. The legs start to turn while the belly doors are still opening (doors 0 - 0.2 and 0.8 - 1 of the travel, legs 0 - 1).
2. Side and drag braces vanish the moment the swing begins.
3. The trucks do not tilt and the legs do not get longer when the weight is off them.

**Wanted**
1. Order: doors open, legs move, doors close (Hayward's `gearSequence`: `git show origin/claude/hwd-live-3d:hwd3d/js/aircraft/kinematics.js`). The start and end of the travel stay at the times the films use (gear moves 1849.823 - 1856.753 on UAL857, down 791.023 - 797.953 on UAL900).
2. Braces fold as two-link struts during the swing (Hayward's `solveKnee` in the same file; Hongqiao has folding braces for the same `b77w.sfom` in `sha3d/js/aircraft/detail_gear.js`, announced and perhaps pushed by the time you read this: `git fetch origin claude/sha-live-3d` at the start, once an hour, and before you finish). If a brace of the model cannot be split
   cleanly, build it new from two bars at its real ends.
3. In the air the truck hangs tilted and the leg is extended; after touchdown the truck levels and the leg takes the load; at rotation the truck stays on the runway while the body lifts, then tilts. Hongqiao: `sha3d/js/aircraft/rig.js` (`GEAR`: tilt 13 deg with the rear wheels low, 0.42 m extension, nose 0.28 m; `motionOf`, `rigGeom`, `findParts`) and
   `sha3d/docs/phase4/moving_parts.md`. Which way and how far the trucks of the 777 and of the 787 hang: from dated photographs (Wikimedia Commons pages, one image per 75 s, never committed), not from memory; say obs or inf.
   Before the doors close the truck must be level for the well.
4. **The track rules.** Touchdown and lift-off moments come from the ADS-B track and are used by the film, the tyre smoke (`js/anim/tyresmoke.js`, when the DRAWN wheels meet the runway) and the titles: right bogie 985.480 s, left 985.863 s, lift-off 1846.159 s. A longer, tilted leg may not shift them by more than 0.05 s, may not sink a wheel
   into the runway or leave one in the air on the ground (5 mm), and may not make the body jump: let the body ride on its legs as Hongqiao does (`lift`), and show the height curve before and after. If the smoke needs the rear wheels, change it with its test.
5. The 777's flap angles: Hongqiao cites NASA CR-4746 (P. Rudolph, High-Lift Systems on Commercial Subsonic Airliners, 1996) section 2.1.7: landing 43 deg main and 67 deg aft inboard, 38 deg outboard, little Fowler travel at take-off settings. Read the report itself (ntrs.nasa.gov); if it says so, put it into
   `js/aircraft/highlift_table.js` as obs with page number, take-off setting (lever share 0.55 = flaps 15) consistent with it, and check that no gap or overlap appears (`tools/models/test_flaps.mjs`).
6. Tests: `tools/models/test_gear_rig.mjs` extended: 20 moments of the travel, both types and every other type with its own gear: no tyre or strut through a door, the belly skin or the wing's upper skin beyond what the model already forces (state the number), braces keep their length to 1 cm, nothing tears, the wheel ends in the same place as before.
   All other aircraft tests still pass (`test_flaps`, `test_tyresmoke`, `test_traffic`, the gates, `build.mjs --app`).
7. Pictures from the film cameras: `k1_gear` at 6 moments, `u2_liftoff`, `u1_rotate`; arrival: the gear-down shot, `touch` before / at / 0.3 s after. Same frames before and after, looked at at full size beside a photograph. Shot lists: `sfo3d/tools/trailer/takeoff/shotlist.json` on `wf/takeoff-v2`,
   `sfo3d/tools/trailer/takeoff/arrival/shotlist.json` on `wf/arrival` (copy the files outside the tree; do not merge those branches).

Keep the module boundaries: what others can use goes into a pure module (`js/aircraft/gearmotion.js`: time and state in, angles and lengths out), so that it can go on the shared list. Do not touch: liveries, `tools/liveries/**`, `js/aircraft/flightdeck*`, `cockpit.js`, `fit.js`, `stretch.js`, the engines.
Other lanes edit the glass and paint part of `js/three/aircraft.js` at the same time: keep your changes to the vertex part, small and in one place.
Finish: `sfo3d/gear_review/result.md` with pictures (JPEG, under 300 kB each), what was taken from whom (commit), obs / inf, what is left. Push. Stop.

## Added 22 Dec 20:50Z, from the comparison of the three projects' gear (measured, not opinion)

- **The 777's belly doors hinge on the wrong edge.** With our order of motion the trucks cross the belly doors 7,520 times (triangle crossings summed over 21 steps of the travel); with Hayward's order alone 5,454 are left; with the doors hinged at their INBOARD edge (next to the keel) and Hayward's order: 0. `js/live/models.js:155` says
  "open about their outboard hinge". Check on dated photographs of a 777 with its gear moving where the opened doors hang (near the centre line, or out at the side), note obs or inf, and correct the hinge.
- **Holes in the belly with the gear up.** The belly doors are not drawn once the gear is retracted: 34.8 m2 are open on the 787 (new model too), 34.5 on the A330, 13.7 on the 747-400, 6.7 on the A320. Keep them drawn, closed, with the gear up; test: no open area in the belly at gear 0 and at gear 1. The arrival film looks at the 787 with its gear up before
  791 s, the take-off film at the 777 after 1857 s (`c0_over`, `c3_back`, `c4_bay`).
- **787:** the braces swing as stiff bars and end up to 1.28 m above the wing; the nose leg crosses its own doors (they must wait for the leg). Split the braces off the leg.
- Hongqiao's `rig.js` finds parts by the triangle count of their pieces; on the new `b77w.sfom` it finds 0 wheels and 0 fans. Take its motion, not its search; ours is `findWheels` / `findFans` in `js/anim/wheelspin.js`.
- The measuring scripts of the comparison were throwaway ones; write the crossing count and the open-area count into `tools/models/test_gear_rig.mjs`.

## Added 21:49Z: Hayward's vote (`git show origin/claude/hwd-live-3d:hwd3d/docs/shared_parts/VOTES.md`, 21:44Z) has sources for three open points; read the documents yourself before you mark them obs
- **Truck of the 777-300:** UAE final report AIFN/0008/2016 (skybrary.aero bookshelf 3632.pdf), page 20: for landing the rear wheels hang 13 degrees low; **for the retraction the truck tilts 5 degrees the other way.** So: 13 degrees after lift-off, then to 5 degrees nose down before the legs swing (if the model's well does not take it, level, and say so).
- **Belly doors:** hinge at the inboard edge, confirmed by a photograph of a 777-200 (FlightAware photo page 223323: both doors hang beside the keel). Your e0da7508 was counted again by Hayward: 0 crossings, belly of the 787 shut. Well done; nothing to change there.
- **Speedbrake lever** on landing: 1.5 s to fully up (same page of the report); ours is 1.2 s.
- **Flap angles:** NASA CR-4746, printed page 59: 777 main 43 inboard and 38 outboard, aft flap 67 total; slats 35 inboard, 31.6 outboard; "very little Fowler motion at typical takeoff flap angles of 5 to 15 degrees": our 75 % of the travel at flaps 15 is too much. The table for six more types (747-400, 757, 767, A320, A321, A330) is at the end of
  `docs/shared_parts/LIST.md` (draft 3). Hayward put the angles into a copy of our table: 10 of 10 checks passed. A321 doubtful (36 or 25): leave ours and mark it open.
