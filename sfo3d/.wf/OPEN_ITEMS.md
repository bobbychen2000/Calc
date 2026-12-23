# Every open item of the two films (kept by the main session, gone through every hour)

States: **done** (with proof) · **running** (a job has it) · **next** (a later step has it in writing) · **fix round** · **left out** (with the reason) . Nothing stays without an owner. Started 23 Dec 2026 03:20Z with the leftovers of the three helpers whose sessions were closed then; the full list from all reports, briefs, job logs
and promises is being put together and replaces the short state notes here. The helpers' reports stay on their branches (`wf/neighbours`, `wf/gear`, `wf/ua-globe`: do not delete these branches).

## From the neighbours' engines (`wf/neighbours` f34322ed, `neighbour_review/result.md`)
| Item | State | Who, where, why |
|---|---|---|
| Black blotch on the nose of the 777-200 N799UA, seen in `p1_tug` after 3.5 s | running | United paint job on `wf/scene` (`90_merge.md`); to be proven on a picture before the repaint counts as final |
| Core cowl and nozzle of the 737 and 777-200 blue instead of bare metal | running | same |
| Inside edge of the inlet lip blue on the 757, 737, A320 family | running | same |
| Blue and white wedges inside the lips (737, 757, A320 family), toothed colour edge in the nozzles (777, 737, A350), speckles in the lip of the E190 and on the pylon of the A350 | running | same job looks at them; what stays goes to the fix round if a film shows it, else to the closing list |
| `round_engines.py` and `test_round_engines.mjs` once more after the last merge | next | main session, after the last model merge (`90_merge.md`); passed on `wf/scene` at 02:23Z |
| A321neo wears the smaller engine housing of the older A321 (inlet 1.74 m instead of 81 in) | left out | needs a new housing and a new paint layout for one parked airplane (776 px at most); closing list |
| One engine type per model file: every A319 / A320 the V2500, every 777-200 the PW4077 (N79011 has the GE90), every 757 the RB211 | left out | same number of blades and same direction on N79011, not visible at its size; closing list |
| All fans turn at one speed | fix round | small change in `stepFans` (`js/anim/wheelspin.js`): decide there; not visible in a still, hardly in the films |
| CRJ200 fan about 7 % too small | left out | the model's duct is that narrow; parked far away |
| Fan directions and some blade counts inferred | left out | no source found, photographs refused; marked `inf` in the engine table |

## From the landing gear (`wf/gear` 91ddf676, `gear_review/result.md`)
| Item | State | Who, where, why |
|---|---|---|
| A camera fixed to the aircraft below 130 m has to add `D.lift` (`k2_belly`), and bank with the aircraft | next | take-off film, right after its merge into the scene, before the new probe (`90_merge.md`) |
| Framing of the shots near lift-off and touchdown, the body sits up to 0.98 m higher (`u1_rotate`, `u2_liftoff`, `u3_heli`, `k1_gear`, `flyby`, `fence`, `touch`) | next | stills of every shot on the merged scene, before the review (`99_done.md`) |
| Ragged pale edge at the outboard end of the 777's inboard flap in `u2_liftoff` | next | `90_merge.md`, small jobs after the merge; if the paint job does not get to it: fix round |
| 787 rear nose doors are flat plates below the belly | next | same |
| A321 flaps 33 deg, sources say 36 and 25 | left out | waits for a second source; in no close shot |
| No aft flap on 747, 757, 767 | left out | parked aircraft with flaps up |
| Flap-track fairings do not tip down with the flaps | fix round | decide there: visible on the 777 in `u2_liftoff`, `u3_heli`, on the 787 in `wing`, `touch` |
| Main gear bays without pipes or structure | fix round | decide there: `k1_gear`, `k2_belly`, `gear` |
| Rigid legs in the air on all other types | left out | no other airplane is close while in the air; closing list |
| Standing 777's front tyres 8.8 mm deep in the ground | left out | below what a picture shows |

## From the United paint (`wf/ua-globe` 759ba15e, `globe_review/result.md`)
| Item | State | Who, where, why |
|---|---|---|
| Paint all United textures again on the merged models | running | `wf/scene`; then `test_tips.py` and pictures |
| `g2_reg` aims at the old place of the registration: ac -57.2, 5.1, 2.8 is right, fleet number at -60.8, 7.9 | next | take-off film, with `k2_belly` (`90_merge.md`) |
| N2639U in the older Globe paint on 8 Nov 2026: seen on 24 May 2026, later inferred | left out | no later photograph, no report of a repaint; said openly in the closing list |
| N794UA (777-200, arrival `last`) may wear the Star Alliance paint; N61115, N71112, N54561, N67481 not in the list used; N77539, N67134 may still wear the old paint | left out | no dated photograph could be got; drawn in the 2019 paint, marked `inf`; closing list |
| Dark blue in full shade goes nearly black (fin in `r7_north`: rgb 4 13 32) | fix round | cause is in the app's shading of dark paint, not in the paint: decide there |
| Fin of the 777-300ER 0.5-0.9 m too long in chord at the front | done | new fin of `wf/engines` 533a782a, 18.55 m high, checked by `test_engines` |
| `qa_stance` fails for a 737-700 and a 737-9 | done | both were in the air or in the flare; the test on the merged scene has 16 aircraft on the ground within 11 mm |
| White wedges at the foot of the E175's fin | running | the paint job reports it cured at 02:53Z; to be seen on its pictures |
| Slogan below the star, white outlines round the windows in the title, a small mark aft of door 1 | left out | smaller than a texel or not readable |
| Gold line and grey of the Globe paint +-6 of 255 | left out | one photograph in one light |
| Light streaks on the 737-9 winglet in the second renderer | left out | not used for the films |
