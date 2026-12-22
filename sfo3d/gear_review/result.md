# Landing gear of the 777-300ER and 787-9: result (branch `wf/gear`, 22 Dec 2026)

Doors open, legs swing, doors close. Braces fold instead of vanishing. In the air the trucks hang tilted and the legs are longer; on
the runway the body rides on them. The moments of the films have not moved. Flap angles and the speedbrake have sources.

## The rules of the brief, measured

| rule | result |
|---|---|
| travel starts and ends at the film times | UAL857 up 1849.823-1856.753 s, UAL900 down 791.023-797.953 s: unchanged |
| touchdown, drawn wheels, at most 0.05 s off | right bogie 985.470 s (985.480), left 985.830 s (985.863) |
| lift-off, at most 0.05 s off | film's definition 1846.159 s, unchanged; the last wheels leave at 1845.98 s (left) and 1846.42 s (right), middle 1846.200 s: the track banks the aircraft 2-3 deg |
| no wheel in the runway or above it, 5 mm | landing -3.1 to +1.0 mm, take-off -3.4 to +1.9 mm. Standing, the 777 model's front tyres are 8.8 mm deep; that is the model as it was |
| the body does not jump | largest change of its vertical speed in 0.1 s: landing 0.11 m/s (before 1.04), take-off 0.24 m/s (before 0.20) |
| gear through belly doors | 0 crossings over 21 steps of the travel, all 37 types |
| folding braces | links keep their length; joints open by 4.1 mm at most (777-300ER), 0.0 mm (787) |

![height of the body before and after](height_curve.png)

`D.y`, the track height, is what it was: smoke, events, titles and film cameras read it. Only the drawn body is `D.lift` higher: up to
0.98 m (777) and 0.77 m (787) in the air, fading out between 60 and 130 m above the ground. While the 777's gear goes up it does not change
at all (0 mm, tested), so the body does not slide past the belly camera (`k2_belly`).

## Pictures

Same camera, before and after. Test page, old livery on purpose (it shows the belly best):
[777 from ahead](order_b77w_front.jpg), [777 from behind](order_b77w_rear.jpg), [787 from ahead](order_b789_front.jpg),
[787 from behind](order_b789_rear.jpg), [777 flaps](flaps_777.jpg).

From the films' own cameras, same frames, left before, right after:

| picture | what to look at |
|---|---|
| [film_takeoff.jpg](film_takeoff.jpg) | `u2_liftoff`, `k1_gear`: the body rises while the wheels are still on the runway; at lift-off the rear wheels leave last; the nose leg stands between open doors instead of in a closed belly |
| [film_gear_up.jpg](film_gear_up.jpg) | `k1_gear`: belly doors open first, braces fold at the knee, then the trucks pass the doors; before, the doors moved with the legs |
| [film_gear_up_2.jpg](film_gear_up_2.jpg) | `k1_gear`, `k2_belly`: wheels in the bays, the doors shut last |
| [film_gear_down.jpg](film_gear_down.jpg) | arrival, `gear`: before, the legs of the 787 came through the closed belly |
| [film_touchdown.jpg](film_touchdown.jpg) | arrival, `touch`: rear wheels first, then the truck comes down flat and the body settles |

Compared at full size with dated photographs (titles and licences: `docs/ATTRIBUTION.md`; none is in the repository): a 777-200ER
from behind with the legs a third of the way up (door hinge, hang of the doors, truck), a 787-9 with its doors just open, 777-300ERs and 787-9s on
short final (truck angle, length of the leg, aft flap almost upright). Order and angles agree. The real legs carry far more hoses, links and brakes than ours.

## Observed and inferred

| what | value | |
|---|---|---|
| 777 truck in the air | 13 deg, rear wheels low | obs for the 777-300: UAE final report AIFN/0008/2016, p. 20. That the 777-300ER is the same: inf; four photographs measured give 10.5 +- 1.5 deg |
| 777 truck when it folds | 5 deg, front wheels low | obs for the 777-300: same page; the 777-300ER: inf. The model's well takes it |
| 787 truck in the air | 13 deg | obs: photograph, 13.5 +- 2.3 deg |
| 787 truck when it folds | square to the leg | obs: photograph, 20 Nov 2016 |
| legs longer in the air | 0.50 m | photographs: 777 0.40-0.74 m, 787 0.74 +- 0.10 m. 0.50 m is what the torque links reach: inf |
| belly doors hinge next to the keel, hang 55-65 deg | 62 deg | obs: two photographs |
| 777 rear nose doors stay open with the leg down | | obs: three photographs. That a front pair shuts again: inf |
| share of the travel for the doors | 16 % at each end | inf: no timetable found |
| settling after touchdown 2.3 s, rising before lift-off 3.6 s | | inf |
| upper joint and knee of the 777's side brace | 0.31 m higher, 0.40 m further in, knee at 0.655 | inf: the only place where the links reach and stay inside the wing |
| largest flap and slat angles: 777, 747-400, 757, 767-300, A320, A330 | `full:` in `highlift_table.js` | obs: NASA CR-4746, page beside each |
| flap angles between the settings, share of the aft travel | | inf. Take-off flaps 15 = 15 deg as before; 30 % of the travel there instead of 75 % |
| speedbrake lever fully up in 1.5 s (was 1.2) | | obs: UAE report, p. 20 (777-300); used for all types |

## Taken over, with thanks

- **Hayward**, `claude/hwd-live-3d`, `hwd3d/js/aircraft/kinematics.js` (read at 84f14e8): order of doors and legs, knee of a two-link strut. From the
  votes (0df8485): the way to the UAE report and the NASA pages. Both were read again here before anything was marked obs.
- **Hongqiao**, `claude/sha-live-3d`, `sha3d/js/aircraft/rig.js` (6d56473): tilting truck, longer leg, body that rides on its legs.
- The list all three projects agreed on (`shared_parts/LIST.md` at cc2447b) uses the same signs and the same truck and flap angles.
- Both rewritten for this renderer. The shareable part is `js/aircraft/gearmotion.js`: no imports, no renderer, no app state.

## Tests

New `tools/models/test_gear_motion.mjs`; `test_gear_rig.mjs` extended (37 types).
Run on the final code: every test passes. `test_gear_motion` (also with `--replay`), `test_gear_rig` 37 types, `test_flaps` 159 of 159
checks over 21 types, `test_tyresmoke`, `test_traffic`, the step-2 light gates 74 of 74, `build.mjs --app`.

The older WebGL2 page (`live.html`) was looked at with the gear half way up: 777 and 787 move as they should.

## Left open

- **A321 flaps**: the report says 36 deg (p. 72), another project uses 25. Ours stays at 33 until there is a second source.
- **747, 757, 767** have no aft flap in our models; only the main flap has the report's angle.
- **Flap-track fairings** do not tip down with the flaps, as they do on the real 777 (photograph of A7-BEP).
- **Main gear bays** are dark walls without pipes or structure.
- **Seen, not mine** (wing lane): the outboard end of the 777's inboard flap has a ragged pale edge in `u2_liftoff`; it was there before.
- **Seen, not mine** (film cameras): `k2_belly` keeps the horizon level while the aircraft banks from 4 deg right to 2 deg left, so the body tilts in that picture.
- **Other types** keep rigid legs in the air: each needs a row in `LEGS` (`gearmotion.js`) and joints in `gearrig.js`, with a source for its truck.
- The film's cameras aim at the track height. The body now sits up to 0.98 m higher in the shots around the lift-off and the touchdown; framing was checked in the pictures above. A camera
  fixed to the aircraft between lift-off and 130 m would have to add `D.lift`; today `k2_belly` is the only one there.
- The commits carry this session's link in their trailer, not the one written in `00_rules.md`.
