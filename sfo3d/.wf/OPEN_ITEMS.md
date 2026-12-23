# Every open item of the two films (kept by the main session, gone through every hour)

States: **done** (with proof) · **running** (a job has it) · **next** (a later step has it in writing) · **fix round** · **left out** (with the reason) . Nothing stays without an owner. Started 23 Dec 2026 03:20Z with the leftovers of the three helpers whose sessions were closed then; the full list from all reports, briefs, job logs
and promises is being put together and replaces the short state notes here. The helpers' reports stay on their branches (`wf/neighbours`, `wf/gear`, `wf/ua-globe`: do not delete these branches).

**The long list** of all 574 items with owner and proof is `ALL_ITEMS.md`; nothing in it is without an owner.

**Gate:** no final film before `python3 tools/trailer/check_merged.py` says "ready to film" on the frozen scene (built into `farm.mjs pack`). At 23 Dec 05:32Z: 24 of 24, `wf/join` 5cbb9038.


**The one list to start from after the limit resets (25 Dec 2026, 11:00Z): `docs/KNOWN_FLAWS.md`.** It holds every flaw, untested
point and open licence point of the closing result; the tables below keep the reasons. Nothing is being repaired now.

## From the neighbours' engines (`wf/neighbours` f34322ed, `neighbour_review/result.md`)
| Item | State | Who, where, why |
|---|---|---|
| Black blotch on the nose of the 777-200 N799UA, seen in `p1_tug` after 3.5 s | done | seen in the full-size stills and the preview of the take-off film, 23 Dec 07:10Z: neighbour behind the tug at 15-18 s, nose clean |
| Core cowl and nozzle of the 737 and 777-200 blue instead of bare metal | done | looked at in the full-size stills and both previews, 23 Dec: nothing wrong seen |
| Inside edge of the inlet lip blue on the 757, 737, A320 family | done | looked at in the full-size stills and both previews, 23 Dec: nothing wrong seen |
| Blue and white wedges inside the lips (737, 757, A320 family), toothed colour edge in the nozzles (777, 737, A350), speckles in the lip of the E190 and on the pylon of the A350 | done | never near a camera in the two films; nothing wrong seen in stills and previews, 23 Dec |
| `round_engines.py` and `test_round_engines.mjs` once more after the last merge | done | passes on `wf/join` for all 14 models (23 Dec 05:35Z) |
| A321neo wears the smaller engine housing of the older A321 (inlet 1.74 m instead of 81 in) | left out | needs a new housing and a new paint layout for one parked airplane (776 px at most); closing list |
| One engine type per model file: every A319 / A320 the V2500, every 777-200 the PW4077 (N79011 has the GE90), every 757 the RB211 | left out | same number of blades and same direction on N79011, not visible at its size; closing list |
| All fans turn at one speed | left out | not visible: at these speeds every fan is a blurred disc |
| CRJ200 fan about 7 % too small | left out | the model's duct is that narrow; parked far away |
| Fan directions and some blade counts inferred | left out | no source found, photographs refused; marked `inf` in the engine table |

## From the landing gear (`wf/gear` 91ddf676, `gear_review/result.md`)
| Item | State | Who, where, why |
|---|---|---|
| A camera fixed to the aircraft below 130 m has to add `D.lift` (`k2_belly`), and bank with the aircraft | done | eac0e176: film cameras follow the body on its legs; the bank there is 1-2 deg, left out |
| Framing of the shots near lift-off and touchdown, the body sits up to 0.98 m higher (`u1_rotate`, `u2_liftoff`, `u3_heli`, `k1_gear`, `flyby`, `fence`, `touch`) | done | looked at in the full-size stills and both previews, 23 Dec: nothing wrong seen |
| Ragged pale edge at the outboard end of the 777's inboard flap in `u2_liftoff` | done | seen in the full-size stills and the preview of the take-off film, 23 Dec 07:10Z: clean edge in `u2_liftoff` |
| 787 rear nose doors are flat plates below the belly | done | looked at in the full-size stills and both previews, 23 Dec: nothing wrong seen |
| A321 flaps 33 deg, sources say 36 and 25 | left out | waits for a second source; in no close shot |
| No aft flap on 747, 757, 767 | left out | parked aircraft with flaps up |
| Flap-track fairings do not tip down with the flaps | left out | the review looked at the shots named here and did not raise it |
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
| Dark blue in full shade goes nearly black (fin in `r7_north`: rgb 4 13 32) | left out | the review did not raise it; the shading of dark paint is in every shot |
| Fin of the 777-300ER 0.5-0.9 m too long in chord at the front | done | new fin of `wf/engines` 533a782a, 18.55 m high, checked by `test_engines` |
| `qa_stance` fails for a 737-700 and a 737-9 | done | both were in the air or in the flare; the test on the merged scene has 16 aircraft on the ground within 11 mm |
| White wedges at the foot of the E175's fin | left out | seen in the full-size stills and the preview of the take-off film, 23 Dec 07:10Z: no E175 close enough to see it |
| Slogan below the star, white outlines round the windows in the title, a small mark aft of door 1 | left out | smaller than a texel or not readable |
| Gold line and grey of the Globe paint +-6 of 255 | left out | one photograph in one light |
| Light streaks on the 737-9 winglet in the second renderer | left out | not used for the films |

## From the take-off film (`wf/takeoff-v2` 596215c5, finished 23 Dec 03:17Z)
| Item | State | Who, where, why |
|---|---|---|
| Merge the branch into the scene (known conflict: `js/anim/pushtug.js`; `wf/small-visual` already holds it up to dc6c5be5, the last commit 596215c5 is still missing there) | done | in `wf/join`, `check_merged.py`: 24 of 24 |
| Both renderer repairs must reach the arrival film too: 0880b98e (no black pictures when memory runs out), 596215c5 (a drawn frame no longer moves the jet bridges the simulation reads) | done | one tool for both films in `wf/join` |
| Arrival time-lapses (`taxi_lapse`, `round_g`, `turnin`, `lineup`, `tail`): compare the drawn with the recorded heading; if the nose swings, `pathfit=a9825a` (needs `pushtug=1`) | done | `pathfit` for a9825a and a7f50e; nose changes side 2 times at the runway exit, 4 times in the taxi (17 before), at most 8.8 deg off the reported heading in the taxi and 10.5 deg at the gate |
| Repeat the probe, camera gate, plan and exposure on the merged scene | done | both simulated once more after the round of repairs; camera gate: take-off 33 shots, arrival 26 shots, 0 broken; final renders queued 23 Dec 12:23Z |
| 1440p stills again: `k1_gear` 60 and 110, `p1_tug` 88, and all shots whose framing hangs on new geometry: `t1_tower`, `r8_tower` (glass joints of the tower cab), low infield cameras `j1 t2 h1 h2 r0 r2 r6 r7 r10 u1 u2`, aircraft cameras `r4_nosegear k2_belly r9_fin`, `k1_gear` with the new door order and its labels at 108.939 s and 115.869 s, `g1_fan e1_start r1_fan g2_reg h1_hold c2_air`, `g3_title p2_push` | done | 33 stills of all shots, looked at one by one; `k1_gear` and `p1_tug` later moments in the preview |
| Kinks in the 777's cheat line near the aft doors and under the wing | done | seen in the full-size stills and the preview of the take-off film, 23 Dec 07:10Z: line runs smooth in `r2_brakes`, `r6_wheels`, `u2_liftoff` |
| Brown smudge of the aerial picture on the G apron at world (-1682, 5), about 20 x 12 m (`g3_title`, `p2_push`) | done | seen in the full-size stills and the preview of the take-off film, 23 Dec 07:10Z: gone from the G apron |
| Landing lights drawn as flat white discs | left out | the review looked at the shots named here and did not raise it |
| Far-side wheels slightly sunk into the runway at lift-off | done | landing gear lane: wheels within 5 mm at every moment (`test_gear_motion`); to be seen again in the new stills |
| Shadow repair in a zoom never shown in a picture (before / after) | done | seen in the full-size stills and the preview of the take-off film, 23 Dec 07:10Z: shadows whole in `u3_heli` and `r3_pace` |
| 10,452 copies, 5 % above the guide | left out | kept on purpose: crash zooms, details and the gear shot stay |
| The live page still steers push-back and line-up with a swinging tail (the cure works in the film only) | left out | out of the films; a change of the live steering needs its own round of tests |
| Closing notes of the film name the aircraft's largest distances from the recording (51 m, 28 m) | done | the 39 and 41 m of 22 Dec were wrong (`test/dist.mjs` misread the pack, which stores only what changed); script repaired, now 51 m on the roll and 31 m at the start of the push-back, checked by two separate scripts; both notes corrected |

## Taken over from the two jobs stopped on 23 Dec 03:59Z (flap pictures, cockpit pictures)
| Item | State | Who, where, why |
|---|---|---|
| 787-9: dark four-cornered patch on the upper wing skin near the root with the flaps down | done | not seen in the wing shot (still and preview, 23 Dec) |
| Ragged pale edge of the 777's inboard flap | done | 6dad84e5 in `wf/scene`, with a new check in `test_flaps` |
| Noses and cockpits in the full airport under the film's sky | done | looked at in the full-size stills and both previews, 23 Dec: nothing wrong seen |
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

## The one review, first half: take-off film (23 Dec 07:22Z; four reviewers and a sceptic, 33 stills and the whole preview)
Nothing in the pictures has to be repaired. Event order, runways, flight numbers, local times, weather, gear order, tail colour (hue 211-221, saturation 0.65 and more), hills and sky are right.
| Item | State | Proof or next step |
|---|---|---|
| Speed counter stands still at 106 kt and falls back in mid-roll (`r7_north`, film second 80-82) | done | 89a4579c: the counter follows the reports, smoothed over a second; no fall between second 64 and 106 |
| Counter up to 19 kt above the reports on the roll | done | same repair |
| Closing note: 39 m and 41 m instead of 51 m and 31 m | done | 89a4579c |
| Closing notes break "8 November 2026" and "Not affiliated" over two lines | done | 89a4579c, both films; look at one frame of each note after assembling |
| China Airlines 777 freighter plain white, 150-500 m from ours (`t1_tower`, `l1_lineup`, `r2_brakes`, `r10_front`) | left out | reads as a white freighter; owner: paint is good enough |
| Fin of the Japan Airlines 777 has nearly the tone of the sky for 1.5 s (`j1_cross`) | left out | shaded white before bright haze; a change would touch every shot |
| End wall of the United hangar block without joints (`t1_tower`) | left out | no photograph of that wall |
| Ragged light strip beside the runway (`l1_lineup`), dark patches on a ramp (`c1_climb`) | left out | small; only if `surface.webp` is opened for something else |
| Fire boathouse stands in the lagoon without its pier (`c1_climb`, `c3_back`) | left out | the building is real and in its right place, the pier is not in the map data |
| The 777 rocks its wings by 5-7 degrees in the climb (`c3_back`) | done | same cure as for the 787 below (`rollsmooth`), 23 Dec |

## The round of repairs (23 Dec 2026, 11:20-, main session)
From the one independent review (first half: take-off film, second half: arrival film, every finding checked by a second reader) and the two points the owner asked for on 23 Dec. All on `wf/join` 63f91968; a full-size still of every shot was made there and looked at (12:47Z): all repairs marked "done" are visible, nothing new wrong.
| Item | State | Who, where, why |
|---|---|---|
| Smoother engine fans (owner, 23 Dec) | done | main session: the sub-frames of a picture now share the gap between two blades evenly (`page.js` fanBlur), 8-12 of them instead of 4-5; stills of `e1_start`, `r1_fan`, `k1_gear` at 2560x1440 before and after |
| The full page opens at its phone setting (owner, 23 Dec) | done | main session: iPhone size, setting forced and chosen by itself, ready after 4-5 s, 45 airplanes, no script error; once more on the final scene before the page is updated |
| UAL900 rolls 21 degrees while the gear comes down, on a straight approach | done | `rollsmooth` (js/live/traffic.js, film only, 8 s): 5 degrees left, at most 3 to one side; UAL857 the same with 4 s |
| Airplanes that cross a still camera without blur: United 8172 in `crossing`, two small ones in `dock` and `p2_push` | done | on the track list of their shots; all 59 shots searched for others |
| Three outlines instead of a blur on the registration (`tail`) | done | blur step 15 -> 6 px |
| Long dark stripes on the ramp like shadows of masts (`turnin`, `last`) | done | wear of the stands drawn 25 m past the stand (js/live/airport.js): ends behind the main gear now |
| Caption "United 901 leaves for London" stands under United 900; speed strip without a name | done | texts in arrival/shotlist.json |
| Sun glare on the word UNITED (`shore`), title touches the wing tip (`open`) | done | starts 2 s later; airplane a little further right |
| 787: closed main gear door paler than the belly (`shore`) | left out | paint; needs a new bake of the 787 textures |
| A vehicle road ends on open pavement (`taxi_lapse`, 2.5 s in a time-lapse) | left out | 50-60 m of the real road are not traced; would change the ground of every shot |
| Height on short final about 30 ft lower than reported | left out | marked "~" and explained in the closing note; a change would move flare and touchdown |

## After the films
| Item | State | Who, where, why |
|---|---|---|
| Shanghai's note on the 777's belly doors and fan (`sha3d/docs/shared_parts/VOTES.md`, 23 Dec 03:39Z and 14:45Z), compared with our 777 at the owner's wish (23 Dec 14:37Z: no need to wait for Shanghai) | done: ours are right, no film picture changes | **Doors:** hinge 0.30-0.31 m from the centreline beside the keel (theirs 0.30), outer edge at 3.08 m (3.06) swings down to 62 degrees below the horizontal (two photographs: 55-65), 0 triangles of a leg cross a door in 21 steps (`test_gear_rig.mjs b77w`, on the scene of the films); seen in `k1_gear`. The 787 of the arrival film has the same hinge (0.29 m). **Fan:** 22 blades, turning counter-clockwise from the front, tip radius 1.61 m (theirs 1.63) in both. Their blade is 5-12 % narrower outboard and less twisted near the hub; both are read off photographs (inf). Size of the real blade in the Museum of Modern Art (moma.org/collection/works/93637, 48 x 23 x 17 in as a search result gives it, axes not named): ours fits 23 x 17 in within 8 mm, theirs within 38 mm. Ours stays |
| Other remarks on our 777 in the same note: tailplane 0.5-0.8 m too far forward (Boeing D6-58329-2, 2.2.2); inboard slat 0.18-0.27 m too high with the gear up; fin fillet too large (4.3 x 1.5 m against 1.4 x 0.6 m) | written down, not checked | owner, 23 Dec 14:12Z: "Watch out for scope creep". Goes into the closing list; in the 61 stills none of it was noticed |
| Live program's requests to outside flight data services: (1) a neutral name instead of the GitHub project's web address (it holds the account name); (2) stay under the free limit of 500 requests a day at the service that has one | done 23 Dec 18:02Z, 0d96ccbc: neutral name; everything sent to adsb.lol counted together, at most 480 in 24 h; adsb.fi is the source; 24 tests pass; first 45 s after the restart: 0 position requests to adsb.lol | main session; owner's request, 23 Dec 14:56Z. Only these two points, nothing beyond |

## Closed (23 Dec 2026, 18:05Z)
Both films are delivered, the scene is merged, the page carries it. Every item above is done or left out with its reason. The list of known remaining flaws went to the owner with the second film. New ideas start a new list.
