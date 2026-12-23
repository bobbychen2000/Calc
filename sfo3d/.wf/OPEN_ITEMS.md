# Every open item of the two films (kept by the main session, gone through every hour)

States: **done** (with proof) · **running** (a job has it) · **next** (a later step has it in writing) · **fix round** · **left out** (with the reason) . Nothing stays without an owner. Started 23 Dec 2026 03:20Z with the leftovers of the three helpers whose sessions were closed then; the full list from all reports, briefs, job logs
and promises is being put together and replaces the short state notes here. The helpers' reports stay on their branches (`wf/neighbours`, `wf/gear`, `wf/ua-globe`: do not delete these branches).

**The long list** of all 574 items with owner and proof is `ALL_ITEMS.md`; nothing in it is without an owner.

**Gate:** no final film before `python3 tools/trailer/check_merged.py` says "ready to film" on the frozen scene (built into `farm.mjs pack`). At 23 Dec 05:32Z: 24 of 24, `wf/join` 5cbb9038.

## From the neighbours' engines (`wf/neighbours` f34322ed, `neighbour_review/result.md`)
| Item | State | Who, where, why |
|---|---|---|
| Black blotch on the nose of the 777-200 N799UA, seen in `p1_tug` after 3.5 s | next | repainted on the merged models; `p1_tug` after 3.5 s in the preview `film-t1p` must show it gone |
| Core cowl and nozzle of the 737 and 777-200 blue instead of bare metal | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Inside edge of the inlet lip blue on the 757, 737, A320 family | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Blue and white wedges inside the lips (737, 757, A320 family), toothed colour edge in the nozzles (777, 737, A350), speckles in the lip of the E190 and on the pylon of the A350 | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| `round_engines.py` and `test_round_engines.mjs` once more after the last merge | done | passes on `wf/join` for all 14 models (23 Dec 05:35Z) |
| A321neo wears the smaller engine housing of the older A321 (inlet 1.74 m instead of 81 in) | left out | needs a new housing and a new paint layout for one parked airplane (776 px at most); closing list |
| One engine type per model file: every A319 / A320 the V2500, every 777-200 the PW4077 (N79011 has the GE90), every 757 the RB211 | left out | same number of blades and same direction on N79011, not visible at its size; closing list |
| All fans turn at one speed | fix round | small change in `stepFans` (`js/anim/wheelspin.js`): decide there; not visible in a still, hardly in the films |
| CRJ200 fan about 7 % too small | left out | the model's duct is that narrow; parked far away |
| Fan directions and some blade counts inferred | left out | no source found, photographs refused; marked `inf` in the engine table |

## From the landing gear (`wf/gear` 91ddf676, `gear_review/result.md`)
| Item | State | Who, where, why |
|---|---|---|
| A camera fixed to the aircraft below 130 m has to add `D.lift` (`k2_belly`), and bank with the aircraft | done | eac0e176: film cameras follow the body on its legs; the bank there is 1-2 deg, left out |
| Framing of the shots near lift-off and touchdown, the body sits up to 0.98 m higher (`u1_rotate`, `u2_liftoff`, `u3_heli`, `k1_gear`, `flyby`, `fence`, `touch`) | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Ragged pale edge at the outboard end of the 777's inboard flap in `u2_liftoff` | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| 787 rear nose doors are flat plates below the belly | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| A321 flaps 33 deg, sources say 36 and 25 | left out | waits for a second source; in no close shot |
| No aft flap on 747, 757, 767 | left out | parked aircraft with flaps up |
| Flap-track fairings do not tip down with the flaps | fix round | decide there: visible on the 777 in `u2_liftoff`, `u3_heli`, on the 787 in `wing`, `touch` |
| Main gear bays without pipes or structure, belly doors like thin bent sheets | left out | owner, 23 Dec 03:43Z: "No need to flesh out the pipes under the gear bay when it's open. Good enough." The corrected motion (`wf/gear`) is in the scene and stays as it is |
| Rigid legs in the air on all other types | left out | no other airplane is close while in the air; closing list |
| Standing 777's front tyres 8.8 mm deep in the ground | left out | below what a picture shows |

**Paint, owner 23 Dec 03:41Z: "ok as long as there's not huge issues".** Paint items below that are not done when the running bake ends count as left out, unless a fault jumps out in a film picture at normal size.

## From the United paint (`wf/ua-globe` 759ba15e, `globe_review/result.md`)
| Item | State | Who, where, why |
|---|---|---|
| Paint all United textures again on the merged models | done | merged, `test_tips.py` passes on `wf/join` |
| `g2_reg` aims at the old place of the registration: ac -57.2, 5.1, 2.8 is right, fleet number at -60.8, 7.9 | done | fbb0d187; still `g2_reg` 42 of 23 Dec shows N2639U in the middle |
| N2639U in the older Globe paint on 8 Nov 2026: seen on 24 May 2026, later inferred | left out | no later photograph, no report of a repaint; said openly in the closing list |
| N794UA (777-200, arrival `last`) may wear the Star Alliance paint; N61115, N71112, N54561, N67481 not in the list used; N77539, N67134 may still wear the old paint | left out | no dated photograph could be got; drawn in the 2019 paint, marked `inf`; closing list |
| Dark blue in full shade goes nearly black (fin in `r7_north`: rgb 4 13 32) | fix round | cause is in the app's shading of dark paint, not in the paint: decide there |
| Fin of the 777-300ER 0.5-0.9 m too long in chord at the front | done | new fin of `wf/engines` 533a782a, 18.55 m high, checked by `test_engines` |
| `qa_stance` fails for a 737-700 and a 737-9 | done | both were in the air or in the flare; the test on the merged scene has 16 aircraft on the ground within 11 mm |
| White wedges at the foot of the E175's fin | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Slogan below the star, white outlines round the windows in the title, a small mark aft of door 1 | left out | smaller than a texel or not readable |
| Gold line and grey of the Globe paint +-6 of 255 | left out | one photograph in one light |
| Light streaks on the 737-9 winglet in the second renderer | left out | not used for the films |

## From the take-off film (`wf/takeoff-v2` 596215c5, finished 23 Dec 03:17Z)
| Item | State | Who, where, why |
|---|---|---|
| Merge the branch into the scene (known conflict: `js/anim/pushtug.js`; `wf/small-visual` already holds it up to dc6c5be5, the last commit 596215c5 is still missing there) | done | in `wf/join`, `check_merged.py`: 24 of 24 |
| Both renderer repairs must reach the arrival film too: 0880b98e (no black pictures when memory runs out), 596215c5 (a drawn frame no longer moves the jet bridges the simulation reads) | done | one tool for both films in `wf/join` |
| Arrival time-lapses (`taxi_lapse`, `round_g`, `turnin`, `lineup`, `tail`): compare the drawn with the recorded heading; if the nose swings, `pathfit=a9825a` (needs `pushtug=1`) | done | `pathfit` for a9825a and a7f50e; nose changes side 2 times at the runway exit, 4 times in the taxi (17 before), at most 8.8 deg off the reported heading in the taxi and 10.5 deg at the gate |
| Repeat the probe, camera gate, plan and exposure on the merged scene | next | both probed on the joined scene (33 and 26 shots, 0 broken); arrival exposures being measured; everything once more after the round of repairs |
| 1440p stills again: `k1_gear` 60 and 110, `p1_tug` 88, and all shots whose framing hangs on new geometry: `t1_tower`, `r8_tower` (glass joints of the tower cab), low infield cameras `j1 t2 h1 h2 r0 r2 r6 r7 r10 u1 u2`, aircraft cameras `r4_nosegear k2_belly r9_fin`, `k1_gear` with the new door order and its labels at 108.939 s and 115.869 s, `g1_fan e1_start r1_fan g2_reg h1_hold c2_air`, `g3_title p2_push` | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Kinks in the 777's cheat line near the aft doors and under the wing | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Brown smudge of the aerial picture on the G apron at world (-1682, 5), about 20 x 12 m (`g3_title`, `p2_push`) | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Landing lights drawn as flat white discs | fix round | decide there: `h2_landing`, `r10_front`, `u1_rotate`, `k2_belly`, arrival `gear`, `flyby` |
| Far-side wheels slightly sunk into the runway at lift-off | done | landing gear lane: wheels within 5 mm at every moment (`test_gear_motion`); to be seen again in the new stills |
| Shadow repair in a zoom never shown in a picture (before / after) | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| 10,452 copies, 5 % above the guide | left out | kept on purpose: crash zooms, details and the gear shot stay |
| The live page still steers push-back and line-up with a swinging tail (the cure works in the film only) | fix round | decide there whether it goes into `js/live/traffic.js` |
| Closing notes of the film name the aircraft's largest distances from the recording (51 m, 28 m) | done | measured again: 39 m on the roll, 41 m at the start of the push-back; text corrected |

## Taken over from the two jobs stopped on 23 Dec 03:59Z (flap pictures, cockpit pictures)
| Item | State | Who, where, why |
|---|---|---|
| 787-9: dark four-cornered patch on the upper wing skin near the root with the flaps down | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Ragged pale edge of the 777's inboard flap | done | 6dad84e5 in `wf/scene`, with a new check in `test_flaps` |
| Noses and cockpits in the full airport under the film's sky | next | all paint and models joined (`wf/join`); to be seen in the stills and previews of 23 Dec, looked at shot by shot before the review |
| Flaps down on the types that have no close shot | left out | parked with flaps up in both films |

## Joining and film lists, 23 Dec 04:10Z (main session, `wf/join`)
| Item | State | Proof or next step |
|---|---|---|
| Far roads, effects notes, tug, take-off film with 596215c5, arrival folder joined | done | `check_merged.py origin/wf/join`: 23 of 24, only `wf/last-models` missing |
| Film cameras follow the body on its legs (`lift` in the position table) | done | eac0e176; `selftest.mjs` passes; an old table is refused |
| Camera roll for `k2_belly` | left out | bank there is +1.0 to -1.8 deg for 2.5 s; not worth new camera code |
| Take-off list: event times | done | new table: roll 1808.621, lift-off 1846.159, gear 1849.823 and 1856.753, the same as in the list (1808.1 was the table without `pathfit`) |
| Take-off list: registration shot, closing notes (pace, estimated traffic, Landsat, Caltrans), music at 174 s | done | fbb0d187; -15.7 LUFS, peak -1.0 dBFS |
| Arrival list: closing notes, GPL model named, no "~0 ft" in the landing shot, music at 192 s | done | fbb0d187; -15.3 LUFS, peak -1.0 dBFS |
| Camera check of both lists on the joined scene | done | 33 and 26 shots, 0 broken, 1 waived (wheels stand still in the air) |
| UAL900's nose swings in the taxi (17 changes of side in 63 s, up to 19.5 deg/s; shown 9 times faster) | done | see above; its path at the runway exit also repaired (76f69bcf: 14-43 m beside the record, now 2 m in the median) |
| 787 paint done twice (`wf/last-models` 85b4e358 and the end of the `wf/scene` job) | done | files of `wf/last-models` kept |
| Note in the film that a camera rule is waived | left out | the rule is about wheels that stand still in the air, which is right in reality too |

