# Every item found in all reports, briefs, job logs and promises (23 Dec 2026)

915 raw points read, joined to 574 items, each checked against the code by one reader and once more by a second. State at 03:46Z. The hourly check goes through `OPEN_ITEMS.md` (the short list); this file is the long one behind it.

**Closed 23 Dec 18:05Z:** both films are delivered. The states below are those of 03:46Z, before the join, the repairs and the renders; how each open group ended stands in `OPEN_ITEMS.md` and `BOARD.md`.

Count: left out 226, done 155, next 141, running 45, fix round 7. No item is without an owner.

## aircraft: running
| Item | Owner or reason | Proof |
|---|---|---|
| United's 787 textures are only half as sharp as before: the close-up bake (hero_787.py --liveries UAL, 4096 px) is written in nobody's job | `98_last_models.md`, `wf/last-models` | CORRECTION: worse than listed. The half-sharp files are now committed and pushed as the finished paint: wf/scene c52ed560 (03:39Z) holds UAL/b788-hi, b788@b789-hi, b788@b78x-hi at 2048 px; b588b1a3 be |
| United 777-300ER textures must be made again at 4096 px with hero_777.py --livery after the normal bake | wf/scene, repaint job | UAL/b77w-hi and UAL-G/b77w-hi are 4096 px in the working tree since 03:16Z, not committed yet |
| All United textures (UAL, UAL-X, UAL-G) baked again on the final models | wf/scene, repaint job | 24 textures baked 03:06Z, uncommitted; models are being rebuilt after that (787 landing-light covers), so the 787 needs its close-up bake afterwards |
| 777-300ER, 777-200 and 767-400ER must get plain wing tips, not blue ones | wf/scene, repaint job | CORRECTION: 777-200 and 767-400ER are committed (c52ed560). The 777-300ER is only in the working tree. I ran test_tips.py at 03:43Z: 9 of 9 right |
| Blue ring inside the inlet lip of 757, 737 and A320 family instead of bare metal | wf/scene, repaint job | uncommitted change in models.js / paint.py; lips metal in the previews I saw |
| Old texture patches: colour wedges in the lips of 737/757/A320, toothed colour edge in the nozzles of 777, 737, A350 | wf/scene, repaint job (metal rule covers them), not named there one by one | no picture after the bake seen yet; look at it with the engine pictures of 737, 777-200 and A321 |
| 13 other airlines' 777-300ER textures were painted on an older layout and must be baked again | wf/scene, repaint job | CORRECTION: the bake was started again at 03:31Z with the rudder gap line straight at the foot. All 13 airlines were through at 03:42Z; the neutral long-body variants were still running. Nothing commi |
| Globe on the 777's fin: lines must be straight to the foot and match the points measured on photographs | wf/scene, repaint job | in its task with error in cm; new UAL-G preview shows an even globe; picture of r9_fin still to come |
| After the bake look at N2639U and N71112 from both sides: tail, engines, registration | wf/scene, repaint job | 'before' pictures taken 02:31-02:34Z (pairs/before), 'after' pictures not yet; N71112 readable in 787_gear, 787_touch, 787_tower stills, N2639U in film_takeoff.jpg |
| New United painter never looked at on every United type it paints | wf/scene, repaint job | previews of all 24 textures written to scratchpad wf/scene/pv3; five looked at by me, no fault seen |
| 787 marks of the 2019 livery (DREAMLINER mark, flag, registration, small fleet number, star behind the cockpit) | wf/scene, repaint job | painted by wf/ua-globe code, seen on the new UAL b788@b789 preview; needs the 4096 px bake to be crisp |
| 777: small notch and tick in the dark line at the tail, slightly jagged title letters, step near the tail | wf/scene, repaint job | line law rewritten and hero_777.py --livery baked again 03:16Z; no close-up picture yet |
| Owner asked: A320-family sharklets and 737 MAX split tips are flat like paper | `98_last_models.md`, `wf/last-models` | CORRECTION: the board's condition 'taken over when the Shanghai project pushes them' is met. f2bb14d0 (23 Dec 03:28Z) has them with real thickness: tipDeviceData in sha3d/js/aircraft/model.js, test to |
| Wing roots changed by both engine and gear work: look from below after the build | wf/scene, repaint job (gear pictures) | skin_check: 5 rows over 0.5 m at the 787's wing root, reasons in the baseline's header; pairs/before/789_gear.png looks closed |
| 787: front of the belly fairing coarse and crumpled, wing-root join in straight segments | `98_last_models.md`, `wf/last-models` | only in the hero-787 report; angular fairing visible in 787_hold_after.jpg |
| 777: front of the wing-to-body fairing is a hard edge | `98_last_models.md`, `wf/last-models` | CORRECTION: the reason 'not in the brief' is weak. It is visible in the opening shot g1_fan, frame 84 (engine_review/2_777_side.jpg), and on no list anyone works from |
| 777: ragged pale edge at the outer end of the inner flap when it is down | merge job (`wf/scene`), one owner now | CORRECTION: both jobs work on the same edge in js/aircraft/highlift.js; the main session must name one. The fault is also visible in k1_gear (777_gear_up_late_after.jpg), not only in 777_liftoff_after |
| Flaps down looked at on only 10 of 19 other aircraft types | wf/app-fixes, flap picture job | CORRECTION: after the restart the 757 still was finished and the A320 and 737 stills were being taken again (film.mjs still, flaps3.json). The remaining types still have nobody |
| Two 737s (a615d0, aa7ec2) fail the standing test with the nose tyre up; the changed test was not run again | wf/scene, repaint job | CORRECTION: since 6b03eea5 the test leaves flying aircraft out, so the exception in 90_merge.md line 65 is no longer needed and must be struck: a failure there would now be a real one. Run still owed |
| All aircraft checks must run again on the final models after the repaint | wf/scene, repaint job; list in BUILD.md and 90_merge.md line 64 | in its task; not run yet at 03:18Z, and again needed after the last cockpit merge |
| Owner: 'Be meticulous': every aircraft fix checked one by one on full-size pictures, both sides; result never reported | wf/app-fixes, flap film pictures (BOARD row 14) | 787_*_after.jpg and 777_*_after.jpg exist at 1280 px, last three stills failed for missing exposure; no written item list found yet |
| Push-back tug: angular tyres and wheel arches in the close-up | wf/small-visual a0980334 | 96_small_fixes.md item 4; 95_fix_round.md looks at it again |
| Two versions of pushtug.js must be joined, and the tug must not ride along on the take-off roll | wf/small-visual a0980334 | branch merges takeoff-v2 and keeps both sides; tug.mjs is its test; not merged into wf/scene |
| Dot weave on the pilots' shirts; never checked on a film frame with its copies | wf/cockpit 6e30eea0, waits for the merge | shadow look-up changed; the film-frame check has no named owner |
| 787 side panes look pink-brown in the sun; compare with the photograph of N22995 (1.03) | wf/cockpit 6e30eea0, waits for the merge | rose tint weakened; the merge report's word 'intended' is out of date; comparison picture pair_787 just made |
| 787: seal round the panes looks like a drawn white outline | cure merged in wf/scene; picture still to be judged by the repaint or cockpit job | CORRECTION: feee45ba (merged f5c57a2f) makes the inner line dimmer; it reflected 34 %. I have seen no picture after it. The cockpit job was also checking a brownish, milky windshield from ahead at 03: |
| No picture yet of the new noses in real United paint | wf/cockpit, final picture set | final/now/pair_777.png and pair_787.png written at 03:16Z |

## aircraft: next
| Item | Owner or reason | Proof |
|---|---|---|
| N794UA (777-200, large in the arrival shot 'last') is probably a Star Alliance aircraft but drawn blue | 90_merge.md line 36: optional paint, otherwise flaw list | no dated 2026 picture; flight trackers and a photograph uploaded March 2020 only |
| N2639U in the older Globe paint on 8 Nov 2026 is very likely, not proven; owner was offered the blue look back and has not answered | 90_merge.md line 37, flaw list | REG_OVERRIDE in tools/liveries/brands_meta.py, one line switches it; photograph of 24 May 2026 |
| Dark blue paint in full shade is nearly black (too little light from the ground), for every dark livery | main session decides on the stills of the merged scene, once, before the freeze | rgb 0 4 19 against 69 84 127 on a photograph; cause is the app's shading; neither 90_merge.md nor 95_fix_round.md nor 99_done.md names it |
| Shaded white surfaces lean a little too blue | main session decides on the stills of the merged scene, once, before the freeze | told to the owner as on the fix list; 20_env.md item 9; no result found in environment_impl.md or reports |
| 777 fin must read dark blue from behind; to be measured again on the repainted fin in the film's own frames | 99_done.md item 1 | hue 205-230, saturation above 0.3; earlier findings: medium blue (hue 207), once cream (0.04) in the film frame |
| 787: dark line under the nose had corners; line, titles and flag crisp at close range | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | CORRECTION: only the shape under the nose is done. Crispness was lost with the 2048 px files in c52ed560, and the line is drawn frayed under the rear body (see the new item on the 787-9) |
| A321neo still has the smaller engine pod of the older A321 | 90_merge.md line 61, closing list | needs a new nacelle and texture layout |
| One engine type per model file: N79011 shows the wrong fan (PW4077 instead of GE90) | 90_merge.md line 61, closing list | neighbour_review/result.md |
| All fans turn at the same speed | 90_merge.md line 61, closing list | stepFans 2,355 rpm for every type |
| Fan of the CRJ200 is 7 % too small | 90_merge.md line 61, closing list | the model's duct is that narrow |
| Turning direction of several fans is inferred, the 787's too | 90_merge.md line 61, closing list | no dated photographs |
| Note to raise the r9_fin camera by 0.5 m is out of date: the fin had been stretched twice and is now 18.55 m | main session: film lists after the merge, with the new probe and stills | merge report (features.json, fin height); decide on a new picture of r9_fin |
| 787: main-gear leg doors read as a plain square plate | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | outline comes from a sourced table (GEAR_787), but 787_hold_after.jpg and film_gear_down.jpg still show a bare plate, in 'hold' near the middle; compare with a photograph |
| Arrival film's closing note still says flaps and spoilers do not move | 90_merge.md line 38, arrival result.md | note to be corrected by the film lane |
| Flap-track fairings do not tip down with the flaps | 90_merge.md line 53, closing list | gear_review/result.md |
| All types other than the 777 and 787 (737 partly) keep rigid legs in the air | 90_merge.md line 53, closing list | AIRCRAFT_COMPONENTS.md landing gear row |
| 747, 757 and 767 have no aft flap | 90_merge.md line 53, closing list | gear_review/result.md |
| A321 landing flap angle has two sources (36 and 25 deg), ours is 33 | 90_merge.md line 53, closing list | commit 51e61c5b |
| Recorded-flight part of the flap test was skipped on the merged scene | main session: last tests on the frozen scene | in its task; result not yet written |
| Look once at the inner flap ends of the merged 777 and 787 | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | asked for in the wf/flaps report only; flap job's stills show the 777 edge fault |
| 777: coarse shapes left at wing-root edge, cockpit brow, tail keel; anything else ugly at the film cameras fixed or listed | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | hero-777 report; root edge, brow, doors, hoses partly mended since by engine, cockpit and gear lanes; tail keel corner visible in film_takeoff.jpg |
| Cockpit glass never judged in the full airport scene: flat grey windshields, 44 of 74 panes in range, star streaks, haze, shadows, clouds, copies (h1_hold, g3_title, t2_taxi, flyby, terminals) | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | flightdeck.md: 'pane brightness must be judged again in the full airport scene'; so far only the test page with a made-up sky |
| Look at a run of consecutive film frames of the noses for flashing single frames | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | wf/cockpit looked at 24 frames of 4 shots before the last changes |
| Notch in the dark line on the port side and fine ripples on sunlit white skin | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | CORRECTION: the ripples have a type and a place now: 787, faint rings beside the aft door in arrival shot tail (787_tail_after.jpg) |
| Compare the Shanghai project's 777 fan blades made from photographs with ours | done 23 Dec 14:40Z: ours stays (OPEN_ITEMS.md, "After the films") | CORRECTION: they are pushed now (fan_ge90.js, fan_ge90_glsl.js in f2bb14d0). The main session told the owner on 22 Dec 20:05Z it would compare and keep the better. The blades come from one shader form |

## aircraft: fix round
| Item | Owner or reason | Proof |
|---|---|---|
| Fine parallel lines inside the blur of the turning fan | 95_fix_round.md, cam.mjs | r1_fan, e1_start, k1_gear named there |

## aircraft: left out
| Item | Owner or reason | Proof |
|---|---|---|
| Plain tips on United's 777-200 and 767-400ER were a guess | closing list | CORRECTION: the 777-200 is no guess any more (N778UA, 17 Jan 2025, named in test_tips.py and liveries.py). Only the 767-400ER is still inferred |
| Bare tips on a 787 delivered in 2026 (N71112) not proven by a photograph | flaw list, not yet written there | no photograph could be got; painted like N22995 (24 Oct 2026) |
| Speckles in the inlet lip of the E190 and on the pylon of the A350 | closing list: not seen in a film shot, or not known to be | CORRECTION: still there after the new metal rule. The repaint job's own pictures of 03:19Z (pairs/o2/e190_f.png, a359_f.png) show toothed black patches in the E190's lip and white teeth at the A350's  |
| Port side and mirrored globe of N2639U, and the middle arm of the E, are read or guessed, not seen | documented by wf/ua-globe | no photograph; marked inf in globe_review/result.md |
| Marks of 787-8/-10 and other 737s, the 2019 fin on other types, and fleet-number digits are inferred | documented by wf/ua-globe | no photographs; marked inf |
| Globe colours come from one photograph (gold and grey +-6 of 255) | documented by wf/ua-globe | no second photograph in other light |
| Blue paint of N71112 and of the neighbours N61115, N54561, N67481 is an assumption; the promised check of the nearest neighbours was never reported to the owner | nobody has it on a written closing list | no 2026 photograph of any large neighbour could be got (globe_review stage 2); tell the owner in the closing message |
| N77539 (737-800) and N67134 (757-200) are probably still in the old Globe paint but drawn blue | nobody has it on a written closing list | fleet list of December 2025 only; both about 200 px long |
| Not painted: the slogan below the star | documented by wf/ua-globe | letters 6 cm, one texel is 2-3 cm |
| Not painted: thin white outlines round the windows inside the UNITED title | documented by wf/ua-globe | globe_review.md 'Not done' |
| Not painted: small blue mark aft of door 1 of N2639U | documented by wf/ua-globe | could not be read on the photograph |
| Southwest's tail is too pale where the sun hits it | closing list: not seen in a film shot, or not known to be | told to the owner 21 Dec 23:53Z; environment_impl.md:1282 cures only 4 deg from the Sun, not the tail in plain sun; no later picture |
| 777 fin glares white when it mirrors the sky beside the Sun (turn onto the runway) | on purpose; not yet on a written closing list | told to the owner 22 Dec 02:49Z; environment job 'not done': camera advice only |
| Light streaks on the 737-9 winglet in the old WebGL2 renderer | documented by wf/ua-globe | older than this work; the films use the other renderer |
| 787: small white notch in the dark line at the fairing of the tailplane | OPEN_ITEMS.md, owner's word on paint | CORRECTION: the owner said on 23 Dec 03:41Z 'ok as long as there's not huge issues'. Paint items not done when the running bake ends count as left out unless they jump out in a film picture at normal  |
| 787-8: faint dotted hairline through the U of UNITED | closing list: not seen in a film shot, or not known to be | only in the hero-787 report; UAL900 is a 787-9 |
| KLM 787: blue rectangle on the belly fairing | closing list: not seen in a film shot, or not known to be | only in the hero-787 report, older than this work |
| 15 of 19 repainted 787 airlines never looked at one by one | closing list: not seen in a film shot, or not known to be | seen so far: ANA, KLM, Aeromexico, neutral |
| 777-9: two blurred windows on each side of the added body section | closing list: not seen in a film shot, or not known to be | only in the hero-777 report |
| Sharper 787 paint needs about 67 MB more graphics memory per type, calculated only | closing list: not seen in a film shot, or not known to be | never measured in the full scene |
| 787-9 wing tip lies 42.9 m from the nose, Boeing says 43.4 m | written in AIRCRAFT_COMPONENTS.md | inside the accepted range 42.9-43.4 m of 60_aircraft.md |
| Engine review pictures 3, 4 and 7 were made before the last small corrections | nobody needs to: new film pictures replace them | engine_review/result.md says the change cannot be seen there |
| Two limits of the engine test were loosened to the present values (blade cover 80 %, see-through 1.2 m) | written in engine_review/result.md | tools/models/test_engines.mjs lines 13 and 43 |
| No photograph of the two film aircraft's own engines; engine maker of N71112 not confirmed from a source | documented | photo sites refused this machine; GEnx-1B assumed for N71112 |
| 787 engine: blade lean, latches, hatch places inferred; cowl joint only +-0.3 m | docs/research/engines_777_787.md | marked inf |
| 777 engine: latches, hatches, fairing width, brakes, door windows inferred; some places only +-0.3 m | docs/research/engines_777_787.md | marked inf |
| No small markings on the 777 and 787 cowls | engine_review/result.md | no photograph clear enough to read |
| 777: vents of the exhaust plug left out | engine_review/result.md; not in 90_merge.md's closing list | no picture of them found |
| 777: small fourth flap-track fairing at the inner flap left out | engine_review/result.md only | not in 90_merge.md's closing list |
| 777: outer slats are flat facets | engine_review/result.md only | not in 90_merge.md's closing list |
| 757 fans turn anti-clockwise by inference only | neighbour_review/result.md source [4] | one value turn=1 for b752 undoes it |
| Blade counts of the A319/A320 and regional-jet engines, and blade shapes, are a best guess | neighbour_review/result.md; promised for the flaw list, not in 90_merge.md | marked inf in ENGINES |
| A321's round cowl 2.1 mm off the arc, some outlines uneven up to 7.1 mm | neighbour_review/result.md | old corners had to stay |
| Take-off README still says the 787's fan does not fill the inlet and to keep cameras out | closing list: not seen in a film shot, or not known to be | tools/trailer/takeoff/README.md line 159; the fan was rebuilt since, test_engines passes |
| Landing gear of all types: doors open, legs move, doors close; folding braces, tilting trucks, no wheel through a door, film moments unchanged, wells dark | owner 23 Dec 03:43Z: good enough; the corrected motion is in the scene | CORRECTION: only the motion is done. In gear_review/film_gear_up.jpg (origin/wf/gear) the open main bay is an empty black hole and the belly doors are thin bent sheets without frame, ribs or hinges. T |
| 787: thin seams through some cabin windows | closing list: not seen in a film shot, or not known to be | no report says mended; not visible in the 1280 px stills of engine and hold, needs one look at full size |
| 787 thrust reversers do not open after landing | arrival closing note says so | no reverser in the model |
| Main gear bays have no pipes or fittings inside | owner 23 Dec 03:43Z: good enough; the corrected motion is in the scene | CORRECTION: no longer a closing-list item. The owner raised it on 23 Dec 03:40Z ('they look terribly wrong'); own job since 03:41Z (BOARD.md, OPEN_ITEMS.md, edf5db0c). It must be in the scene before t |
| Real gear legs carry far more hoses, links and brakes than ours | gear_review/result.md only, not on the closing list | seen against photographs at full size |
| Parked, the 777's front tyres sit 9 mm deep in the ground | told to the owner | the model as it was; outside the 5 mm rule |
| 787 legs grow 0.50 m in the air, photographs give 0.74 m | gear_review/result.md | limit of the torque links |
| Gear angles, door times, wheel speed, smoke amount and tug type at the gate are partly assumed | documented as inf | gear_review/result.md, AIRCRAFT_COMPONENTS.md, LIST.md 4 A |
| Flap travel, the 45 s travel time and the 1.5 s spoiler time for all types are assumed; makers' drawings not read | documented as inf | highlift_table.js, AIRCRAFT_COMPONENTS.md |
| No moving leading edge on 747 and CRJ200, no Krueger flaps on 747 and 737, no inner slat on the A380 | wf/flaps report; not on the closing list of 90_merge.md | planned only for the talk's closing list |
| A220-100 and A220-300 have no moving flaps; types without them must be listed | closing list: not seen in a film shot, or not known to be | hasHighLift is false for bcs1 and bcs3 only, true for the other 21 model files (checked on wf/scene) |
| Main-gear leg comes up through the inner flap on E170/E190/E175; leg top above the wing on CRJ700/900 and 747 | closing list: not seen in a film shot, or not known to be | wf/flaps report only |
| 787 with spoilers up: small bits of fairing in the slot | closing list: not seen in a film shot, or not known to be | wf/flaps report only; spoilers are up after touchdown in the arrival film |
| 777 with spoilers up: white lines and a small gap in the inner spoiler bay | closing list: not seen in a film shot, or not known to be | wf/flaps report only; the take-off film does not raise its own 777's spoilers |
| 777: slot ahead of the aft flap nearly closed, 2 px dark slits at its end wall | closing list: not seen in a film shot, or not known to be | wf/flaps report only |
| With flaps up a few places lie more than 3 cm deeper than the model (777-200, 747-8, 757, 777-300ER) | closing list: not seen in a film shot, or not known to be | measured before db885284; not measured again |
| Old WebGL renderer draws the wing without moving flaps | AIRCRAFT_COMPONENTS.md | films and app use the three.js renderer |
| Cutting flaps costs 1-4 s once per type at load and 3-4 times the triangles | AIRCRAFT_COMPONENTS.md | accepted; matters for the live app only |
| 777: speckle and jagged panel lines on the underside of the wing | closing list: not seen in a film shot, or not known to be | in the source texture, hero-777 report only; k1_gear and k2_belly look at it from below |
| 777-200 got none of the close-up work of the 777-300ER | hero-777 report | it has round engines, flaps, gear and new nose; body as before |
| Small aircraft in the climb view at 1,500 ft looked odd or incomplete | closing list: not seen in a film shot, or not known to be | announced 22 Dec 11:47Z, no result in the talk; look in c1_climb / c2_air |
| Smoothed track keeps the arriving aircraft within 0.6 m of the runway for 2.6 s before touchdown | arrival result.md, doubts | follows the recorded data |
| 777 body behind the flight deck is 4-13 cm a side too wide, slight wave in outline and reflections | docs/research/flightdeck.md on wf/cockpit | on purpose: door 1 and jet bridges are fitted to that width |
| 787 nose is 5.7 cm too deep and up to 3.9 cm too wide at the tip | docs/research/flightdeck.md on wf/cockpit, not on the closing list | in the model file, not corrected |
| 777: knee in the outline before the windshield a little hard; extra kink on the 777-200ER | closing list: not seen in a film shot, or not known to be | glass step 'not done'; nose rebuilt since, look once on the final picture |
| 787: fine joint round the window panel and small corner marks round the probes missing | docs/research/flightdeck.md on wf/cockpit | left out on purpose |
| 787: faint '7'-shaped line above the cockpit | closing list: not seen in a film shot, or not known to be | critic only; older than the cockpit work |
| Night look of the flight decks is a guess | cockpit reports | no night photograph; both films are by day |
| 787: tablet arm covers part of the first officer's shoulder | cockpit report, inside step | mirrored guess |
| 787: crew place not compared again with the photograph after they were moved | cockpit report, inside step | LOT photograph shows its pilot further back |
| Flight decks of the 787-8 and 787-10 never seen in pictures | cockpit report | geometry test passes; UAL900 is a 787-9 |
| 777-200ER: dark offset joint piece and blue sliver beside the windshield plate | closing list: not seen in a film shot, or not known to be | inside step 'not done'; table changed since in eb6d8297, look once |
| 777: short dark dashes on the upper edge of the windshield plate | closing list: not seen in a film shot, or not known to be | put down to the test page; check once in the scene |
| 787: small step in the top edge of the windshield frame | closing list: not seen in a film shot, or not known to be | inside step 'not done' |
| 737-800: only dark panes, no frames or crew, angular nose | cockpit report | dark repair was the agreed minimum |
| A330 model has no glass at all at the cockpit | cockpit report; nobody has it on the closing list | skin is closed |
| Cockpit windows of all other types have no frames or glass; outlines for A320, 737, A330, A350 come from the Shanghai project | AIRCRAFT_COMPONENTS.md; VOTES.md line 8 | taken when pushed, nothing pushed |
| E170 model has see-through gaps behind the cockpit | closing list: not seen in a film shot, or not known to be | seen in a ray check only |
| Colour of the 777's window frames on United's own aircraft is not proven | docs/research/flightdeck.md, marked inf | frame measured on an American aircraft |
| Glass depth, seats from outside, round disc on the 777's nose and similar not verified | cockpit evidence, marked | no photographs |
| Graphics time of the new glass not measured; load time up 0.2-0.5 s per type | closing list: not seen in a film shot, or not known to be | cockpit reports only; matters for the live app |
| Some 'before' pictures of the cockpit work exist only unsmoothed | cockpit report | no effect on the films |
| Critic did not take the 787 with the sun behind it, nor its own 787 night picture | cockpit report | sun-behind view is covered only if the full-scene glass look is done |
| Two projects each build a 777 cockpit; no final choice recorded | VOTES.md line 7-8 | Shanghai has pushed none, ours stays; compare on the same two cameras if theirs comes |
| Show the turning fan as single blades when slow and a disc when fast | LIST.md 1 A, after the films | agreed for later |
| Move the app to the shared parts: common painter with layout id, common state names | LIST.md 7 A and 8, after the films | not built in any project |
| Wheels in the makers' sizes and rolling motion for types other than 777 and 787 | LIST.md 3 A, after the films | waits for the other projects |
| No aileron, elevator or rudder moves; finer 777 flap detail from the Shanghai project | LIST.md 5 A, after the films | not on the closing list of 90_merge.md although an airliner without moving controls may be noticed |
| Missing in all three projects: spoilers in turns, 747 leading-edge flaps, Airbus lever steps | VOTES.md line 79 | no project has them |
| Wingtip fences and airline tip colours from the Shanghai project | LIST.md 2 A, after the films | CORRECTION: the fences are pushed now (f2bb14d0, same tipDeviceData as the sharklets). If the sharklets are taken over, the fences come with them |
| Hayward's PC-12, SF50, part builders and A320/737 cowls not taken for the films | AIRCRAFT_COMPONENTS.md; VOTES.md line 17 | none is near a film camera; nothing waits for them |
| The Shanghai project must bake its own 777 and 787 textures again when it takes the new models | out of scope; note stands in AIRCRAFT_COMPONENTS.md | other project's work |

## aircraft: done
| Item | Owner or reason | Proof |
|---|---|---|
| test_tips.py belongs in the list of permanent checks | wf/scene | named in the committed tools/models/BUILD.md |
| 787 wing tips are bare, not blue (one report said a blue tip is right) | wf/scene | 92fb3ad0, test_tips.py right for 787-8/-9/-10; stills 787_hold_after.jpg and 787_touch_after.jpg show plain tips |
| Never run atlas.py for b77w/b788 or build.py --models b788 alone: they bring back the coarse models or paint | BUILD.md | written in tools/models/BUILD.md |
| Black blotch on the nose of United's 777-200 (N799UA) | wf/scene, repaint job | CORRECTION: committed in c52ed560. In the preview UAL_b772.png the nose is white and the line closes under the chin. Film frame p1_tug still to be looked at in the review |
| Core cowl and nozzle of 737 and 777-200 are engine blue instead of bare metal | wf/scene, repaint job | CORRECTION: committed in c52ed560 (painter and js/live/models.js). Seen on the 777-200 preview; the 737 not looked at by me |
| Three paint fixes from the Shanghai project promised to the owner: clean small letters, no body stripes on the inner wing, no tail colours at the windscreen | wf/scene, repaint job | CORRECTION: area_decals, plain_wing / wing_root and nose_first are committed in c52ed560 for the United types except the 777-300ER; that one is baked but not committed. Other airlines only get them at |
| Rudder line on the 777-300ER's fin was about half a metre too far forward | wf/scene | 7a9c38a0; look at it once on the baked fin |
| 777-300ER: static wicks buried in the fin, rudder fairings too far forward | wf/scene | 7a9c38a0, model rebuilt |
| 777 fin was too far forward, too low and had too long a chord | wf/engines, merged in wf/scene | 533a782a, test_engines.mjs line 58 checks the fin edges; 60 of 60 |
| White wedges at the foot of the E175's fin | wf/scene, repaint job | CORRECTION: committed in c52ed560 ('E175: no grey wedges at the foot of the fin'). The job reports it looked at the preview; I did not |
| 787: stepped edge of the U of UNITED close up | wf/hero-787, merged | 60b4573e, smooth in 787_engine_after.jpg made with the 4096 px texture; comes back if the 787 stays at 2048 px |
| Notes to bring up to date: 787 tip colour in liveries.md, parts page, shared list state, sources of the photographs | wf/scene, repaint job | CORRECTION: AIRCRAFT_COMPONENTS.md, ATTRIBUTION.md and liveries.md are in c52ed560. The job checked docs/shared_parts/README.md and found it needs no change |
| Wing tips and wing roots of all lengthened types (787-9/-10, 777-300, A350-1000, 737s and others) must not be torn; the right one of three repairs must be used | wf/scene | WING_AFT with root box in js/aircraft/stretch.js:66 and common.py:252; test_wing_stretch 18 of 18, JS and Python agree; old patch not taken |
| 737-700 winglets 5 cm too high without the follow-up ade2cdf | wf/scene | pose(.., true) in js/aircraft/fit.js:512, ade2cdf4 |
| Table where the jet bridges meet the fuselage must be made again from the merged models | wf/scene | dock_foot --check: 0 stale (merge report); once more after the rebuild running now, it is part of BUILD.md |
| Wing root of the 777-200LR | wf/scene | root rule covers it, type passes test_wing_stretch; no picture taken |
| Both hero models built again from the merged Python, layout and line files kept, generated lists from their generators, reasons of five lanes read | wf/scene | merge reports: b77w 1.4956 MB, hero_787_line.npz byte-identical, manifests from generators; one more rebuild running since 03:12Z (787 landing light) |
| 777 file close to its 1.5 MB size limit | wf/scene | 1,495,620 bytes with everything in, test_engines.mjs line 51 passes; nothing was cut |
| Registrations vanished with long lenses because slots went to whoever asked first | wf/scene | 92fb3ad0 and 1f18dd0c, js/three/aircraft.js:369-403 gives slots to the largest on screen; N71112 readable in the stills |
| 787: dark polygon with corners at the leading edge of the wing root (landing light) | wf/scene, repaint job | CORRECTION: covers removed in hero_787.py and b788.sfom, committed in c52ed560. The lamps are visible in pairs/r2/root_quarter.png |
| Both fans of every type must turn, each in its own direction; 787 the other way | wf/scene | FAN_TURN in js/anim/wheelspin.js and head.fans; test_engines 60/60, test_round_engines all pass |
| Round cowls, dark inlets and real fans on 14 neighbour types, kept when a model is written new, run again after the merge | wf/scene | round_engines.py called by atlas.py; run after the merge on 14 models, test passes |
| 777 engine: joint, back of the engine, blades, spiral, plain nozzle, fairings and dorsal fillet after photographs | wf/engines, merged | test_engines 60/60 on wf/scene; pictures 77w_engine.png, film_takeoff.jpg |
| 787 engine: 18 broad blades, dark duct, smooth spiral, cowl seams, chevrons, pylon, closed flap-track fairings | wf/engines and wf/hero-787, merged | test_engines 60/60; 787_engine_after.jpg |
| Engine lane still owed its last film pictures | wf/engines 12ad26f0 | engine_review/ complete on the branch; BOARD row 16 closed |
| Live app: triangles between fixed and moving gear stretched to the nose | wf/gear, merged | every gear part moves on its own (e0da7508), test_gear_rig 37 types |
| 787: rear nose-gear doors are flat plates hanging below the belly | wf/scene, repaint job | CORRECTION: cured in c52ed560 (gearwell.js, model.js, gearmotion.js, gearcheck.mjs): doors cut from the skin, the two plates gone. I saw the job's picture of 03:34Z. Strike it from 95_fix_round.md, wh |
| 787: open wheel bays without doors with the gear up | wf/gear, merged | c6a35059, gearwell.js main: true for b788, dark bay and belly doors |
| 787: lower beacon hung clear of the belly | wf/scene | f8ec36ed; zoomed 787_gear_after.jpg and 787_engine_after.jpg: lamp meets the skin |
| 787: flaps, spoilers, turning wheels and tyre smoke must work in the arrival film | wf/scene | js/three/aircraft.js:635; flaps down in 787_touch_after.jpg, wheels blurred in 787_hold_after.jpg; test_tyresmoke |
| 777 flap angles from NASA, less aft travel at take-off, spoiler lever 1.5 s | wf/gear, merged | 51e61c5b, 91848725; test_flaps 171 of 171 |
| Black slit or groove under the 787's outer flap and slat backs in the skin with flaps up | wf/app-fixes db885284, merged as 4b62ccc1 | test_flaps 171/171; picture 787_flap_slit_after.jpg |
| Flaps, slats, spoilers cut into the wings and driven by the phase of flight | wf/scene | test_flaps 171/171; stills 787_touch_after.jpg, 777_liftoff_after.jpg |
| Gear motion test failed on the scene because its data came from the old taxi graph | wf/scene | recorded anew in 7a9c38a0 |
| The standing test never had a 777-300ER in it | wf/gear | tyre heights measured in test_gear_motion instead (5 mm rule) |
| Skin check: 10 rows worse than the old baseline | wf/scene | reasons in the new baseline's header, 0 worse now; the script always ends without an error, so its rows must be read |
| Size table of the 777 did not fit the new engine pod | wf/scene | data/models/features.json 11.67 / -4.809 |
| Aircraft test page failed for the 787-9 | wf/scene | f8ec36ed, js/three/dev/hltest.html |
| Dimension check failed with 12 unexplained deviations on wf/cockpit | wf/scene | check_dims: 35 flagged, 35 explained, 0 unexplained |
| Old finding: zigzag in the belly line and saw-toothed wing root in the first frame | wf/hero-777, merged | ba5fef28, 83bfd909; clean in film_takeoff.jpg |
| White lens-shaped plate on the 777's outer wing in h2_landing | wf/scene f8ec36ed (light_fans.py) | a disc of 16 triangles is in wf/cockpit's b77w.sfom, 0 in wf/scene's; the picture tko_h2_landing.png shows that disc. Look once in the final film frame |
| Latest cockpit work (6e30eea0, 32de959e) is not in the scene yet | wf/scene, repaint job | CORRECTION: merged and pushed as f5c57a2f at 03:40Z, together with a third commit feee45ba. origin/wf/cockpit had nothing newer at 03:43Z. Cockpit tests on the merged scene: result not seen |
| 777: nose outline under the chin (10-14 cm too deep, corner), also on the 777-200ER, and the notch and bulge below the windshield | wf/cockpit; first part merged eb6d8297, chin waits in 6e30eea0 | docs/research/flightdeck.md on wf/cockpit: keel 0.1 cm (777-300ER), 1.0 cm (777-200ER) off; look again in the scene after the merge |
| Thin black slivers along the outline of round bodies, on all aircraft | wf/scene (from wf/cockpit) | CORRECTION: in the scene since f5c57a2f (facingNormalView in js/three/tsl/common.js). It can be lost again: wf/app-fixes holds a different, uncommitted version of the same function (see the item on th |
| Pilots' faces nearly black beside bright shirts | wf/scene (from wf/cockpit) | CORRECTION: merged with f5c57a2f at 03:40Z; the picture in the full airport is still owed (separate item) |
| 787 at night: screw heads round the panes glowed | wf/scene (from wf/cockpit) | CORRECTION: merged with f5c57a2f at 03:40Z |
| Radome joint line missing on both types | wf/scene (from wf/cockpit) | CORRECTION: merged with f5c57a2f at 03:40Z; the look in a film frame belongs to the review |
| 777: joint between side panes 2 and 3 in the wrong place | wf/scene eb6d8297 | split .045 in js/aircraft/flightdeck_table.js |
| 777: window plate without clear edge or screws, thick wiper ends, lights shining through the rear wall | wf/scene eb6d8297 | plates with joints and screws, slimmer wipers, 'keys, unlit' in the code; pictures of the final set still to be looked at |
| 777: top outline dips where the new nose meets the old body | wf/scene eb6d8297 | correction now fades between 7 and 9.5 m; look again in the scene |
| 737-800s had open holes for cockpit windows; owner not told the result | wf/scene f3545678, 7f4537dc | test_flightdeck 58 checks; repaint job takes a picture of the nose (738_nose) |
| Real flight decks for 777 and 787: openings with frames, clear glass, wipers, panel, seats, two pilots; no mirrored letters, dark glass in the old renderer | wf/scene, wf/cockpit | js/aircraft/flightdeck*.js; test_flightdeck 58, test_flightdeck_inside pass on wf/scene |
| 737 missing in the model list of the old renderer's test page | wf/scene | 0c105e68 merged as b6026afa |

## scene: running
| Item | Owner or reason | Proof |
|---|---|---|
| Red runway-number boxes lie across the taxiway edge lines | wf/small-visual (96_small_fixes.md, lane A item 1) | signs.js:188-189 in wf/scene still has the old formula; seen in after_tower_70 and taxi_lapse_70; no fix commit on the branch at 03:18Z |
| Hold lines that exist only in sfo_markings.json, e.g. (-859,-372), have no red boxes | wf/small-visual (lane A item 1) | signs.js:8 reads only sfo_details.js |
| No slab joints on the concrete aprons at sister, round_g and also p2_push | wf/small-visual (lane A item 2) | ground.js:532-537 draws them only where the concrete mask is above 0.5; missing in after_sister_110, after_round_g_60, after_p2_push_60, present in turnin_120. 96 does not name p2_push |
| Service road beside Boarding Area G is wavy and smeared, one stretch broken off | wf/small-visual (lane A item 3) | after_round_g_60 looked at |
| Push-back tug has polygon tyres and plain discs as wheels | wf/small-visual (lane A item 4) | js/anim/pushtug.js; no commit yet |
| Thin yellow lines fade where they change pixel rows; soil borders show fine teeth | wf/small-visual (lane A item 5, only if time is left; otherwise closing list) | 96_small_fixes.md item 5; 0f41439b only made it calmer |
| Before/after pictures, checks and result file of the small visible fixes | wf/small-visual | 96 lines 20-21; small_review/result.md does not exist yet |
| traffic.bin must be rebuilt after the new roads.bin, or the app draws no vehicles at all; then all terrain, runtime and traffic checks and the bridge camera again | wf/small-terrain | CORRECTION: traffic.bin was rebuilt at 03:27Z and is byte-identical, so the old one fits; terrain checks 46 of 46. The traffic test result and the bridge pictures are not seen yet |

## scene: next
| Item | Owner or reason | Proof |
|---|---|---|
| Far road stations lifted more than 1 m above the ground (395, largest 4 m); terrain check fails | merge into wf/scene | CORRECTION: cured in wf/small-terrain f4e0441d (pushed 03:28Z): 3 of 47,579 stations left, largest 1.5 m; verify1.txt 46 of 46 |
| Cause 1: open ends of Foster City street bridges slope 6 m into the ground and are lifted; mark needed, nothing may show | merge into wf/scene | CORRECTION: cured in f4e0441d: ends marked with flag 128, the highest lies 0.094 m below the ground |
| Cause 2: ground never seated under US-101 / CA-92 (x 6,900-9,400, z 7,200-10,300) | merge into wf/scene | CORRECTION: cured in f4e0441d with a new 5 m height field there; the job still checks small water patches it saw beside US-101 |
| Two barriers stand inside a carriageway (rest of the old 2,788 m finding is cured) | merge into wf/scene | CORRECTION: cured in f4e0441d: 0 of 22,474 |
| wf/small-visual and wf/small-terrain must be merged into wf/scene before the freeze | merge job wf/scene (BOARD: not in wf/scene yet; not in the order list of 90_merge.md) | git: neither is an ancestor of b588b1a3; small-visual carries takeoff-v2 only up to dc6c5be5, 596215c5 is newer |
| Repeat gates, traffic, smoke, app build and full app load on the final merged scene | 90_merge.md Checks; 99_done.md item 1 | last gates 01:19Z all pass; last full load at 4bbc2d22 with 0 errors, before 0f41439b, no aircraft close in its pictures |
| End condition 1 judged on renders from the film cameras: hills, sky, 777 fin, AirTrain end, hangar doors, United base, garages, terrain check, app loads | 99_done.md item 1; 90_merge.md | stills c1-c4 and r7 (22 Dec) already show hills, sky, hangar doors, garages; terrain check still 42/44; AirTrain end and fin not judged by me |
| Close pictures of the merged scene still owed: taxi lines, touchdown smoke, US-101, bridge | arrival result.md step 6 (stills of every shot) and 90_merge Checks; the US-101 close view is named by nobody | cameras ready in scratchpad wf/scene/check_se_gf (cams_head.json, shot2.mjs) |
| Build order of the ground files: build_markings, mend, build_surface, build_taxigraph | 90_merge.md, From the ground lane | standing rule, written there |
| Run the cloud gate A-SCR again when a film camera or path changes (no low cloud in the flight paths) | 90_merge.md Checks (gates) | gates3.log: sky gates 212/212 on the scene with the new taxi graph |
| Exposure of the merged film stills to be checked after the change of the light target | arrival result.md step 3 (meter); 90_merge.md | renderer3.js:269 now uses the cloud model's light |
| Apron looks pale, soft and blotchy from the air and from low cameras (p2_push, c3_back, 03_port, last) | main session decides on the stills of the merged scene, once, before the freeze | after_p2_push_60, after_last_0200 looked at; talk.txt L1314 |
| Airfield ground is baked about twice as bright and warmer than the measured reflectance | main session decides on the stills of the merged scene, once, before the freeze | load3.log: bake 0.239/0.223/0.190 against 0.132/0.122/0.091 used for the light |
| Foster City in the wing shot: near ground soft, only large buildings, no houses and trees | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | after_wing_0070 looked at; terrain.md: footprints under 500 m2 are left out outside the near window |
| Tyre and oil streaks on the stands follow the straight axis, not the curved lead-in line (G6-G8) | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | after_turnin_120 looked at |
| Old film page index.html has no verdict after the ground changes (load ran into the 540 s limit) | main session: render and delivery (`99_done.md`) | a still worked in the terrain job; nothing since |
| High clouds never compared with real photographs, judged by eye only | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | not_done list of the cloud job |
| City colours lean grey and the 500 ft climb is a bit dark; to be judged on film stills | main session decides on the stills of the merged scene, once, before the freeze | stills c2_air_0140 and c4_bay_0040 still greyish; terrain.md already adds 22 % colour |
| Four look settings left open for the owner and never asked: white balance 0.4, blue step 0.4, paint shine 0.10, low-Sun pull 0.7 | main session decides on the stills of the merged scene, once, before the freeze | environment_impl.md 9.10; renderer3.js:267 (white balance is about 0.30 on the film day) |
| Landside views yard, yard_near, climb, sb_roll, b15 and rcc never rendered in the app | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | still c4_bay shows the area only from afar |
| Landside pictures of b15 and rcc from an older build, ltp and sb_ese one build before the last; no before/after for the 747 hangar base and vault hangars | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | landside report |
| Shimmer in motion of terrain and city, and at 1440p, never assessed | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | only a ground pair of taxi_lapse exists |
| Lower quality tiers and live.html must load without errors on the merged scene | main session: render and delivery (`99_done.md`) | last loaded on wf/ground-fixes with 0 errors, not on the merged scene |
| check_stands.py cannot run (aerial array cannot be memory-mapped) | main session: last tests on the frozen scene | stands_new.log ValueError; stand data unchanged since c1238f18 |
| All apron light masts are 27 m high; the FAA file gives 19-48 m for 28 of 70 | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | js/live/items.js:11 |

## scene: fix round
| Item | Owner or reason | Proof |
|---|---|---|
| Nose wheel leaves the taxi line in turns (typically 2-5 m, worst 14-15 m) | 95_fix_round.md (taxi shots) | tx_head logs; its question whether ?pathfit covers this is unanswered: pathfit covers push-back and line-up only |
| UAL857 zigzags near (-1270,-492) at T 853-880 | 95_fix_round.md | no take-off shot shows T 853-880 (e1_start 420, t1_tower 1104) |
| UAL900 wanders near (-1534,-273) and (-1222,-580) | 95_fix_round.md | the camera of the hold shot stands at (-1552,-326), beside the first place |
| UAL900 is no closer to the line on straights than before (median 0.70 m, whole taxi 1.06-1.23 m) | 95_fix_round.md (same row, not named by itself) | logs of the ground and merge lanes |

## scene: left out
| Item | Owner or reason | Proof |
|---|---|---|
| Flat shapes of aircraft from the 2024 photograph lay on the pavement beside the vault hangars in c1_climb | closing list: not seen in a film shot, or not known to be | still_c1_climb_0050 of 22 Dec, before the ground lane. In the merged surface.webp that ramp is kind 4, drawn as asphalt and not from the photograph (ground.js:196-198), and not cured: seen again by the review at film second 122-124 in c1_climb. The patches are real (dark asphalt beside a pale pad, dark square with a pale rim), only the pad around them is not drawn; small, closing list |
| Cars and long shadows of the photograph lie flat in the ground pictures elsewhere | closing list (99_done.md item 5) | known limit in terrain.md |
| Painted at the airport but not drawn: non-movement boundary, yellow direction boxes, stand lines west of G and at B and D, line (-1765,-1853), triangle (-265,90) | closing list: not seen in a film shot, or not known to be | listed by the ground lane as left, not in 95 or 96 |
| Hold line of taxiway K at (-907.9,-400.9) is crossed by no centre line, unexplained | closing list: not seen in a film shot, or not known to be | measure.log: 90 of 92 hold lines crossed; the other one is a secondary line at (-420,-403) |
| Loose ends of painted lines: ramps B and D, near E3, (-612,1117), (-373,-202), (211,291), (733,153), edge (-876,-263) | closing list: not seen in a film shot, or not known to be | measure.log lists the ends where paint goes on |
| Two edge lines cross a centre line at (-338,277) and (-353,269) | closing list: not seen in a film shot, or not known to be | about 640 m from both flights; not named again in the second report |
| Jagged corner of an edge line at (-636,-164) | closing list: not seen in a film shot, or not known to be | measure.log keeps 29 edge corners above 20 degrees; this one not named again |
| Faded green paint beside 1R not green; basin (-315,1475) and mud flat (-255,1405) drawn as asphalt | closing list: not seen in a film shot, or not known to be | ground lane's list of things left |
| The marking tool was never run once from start to end after the smoothing | closing list: not seen in a film shot, or not known to be | taxigraph and surface rebuilt identically by the merge job, build_markings not |
| Weather, light and night presets not rendered in the airport scene with the new clouds | closing list: not seen in a film shot, or not known to be | compared on the isolated sky page only, most night presets black there |
| Low clouds at 800-1,200 ft and the app's default weather seen only on the test page; default look changed to grey bases and the owner was not told | closing list: not seen in a film shot, or not known to be | cloud report, notes_for_next |
| One-line change in js/three/dev/skytest.html never run | closing list: not seen in a film shot, or not known to be | not_done list of the cloud job |
| Rail bridges of BART and Caltrain missing; owner was told they go to the flaw list unless a film shot shows them, nobody checked the shots | closing list: not seen in a film shot, or not known to be | terrain.md known limits; talk.txt L504 |
| Roads cross much too low over each other: Foster City (7702,8256) 3.34 m and (7709,8261) 3.48 m, John Daly Blvd over CA-1 (-8422,-9595) 4.71 m surface to surface | closing list: not seen in a film shot, or not known to be | CORRECTION: the two Foster City crossings are gone from the list of lowest crossings after f4e0441d. John Daly Blvd stays at 4.712 m, about 3 m too low against the lidar |
| 21 ends of old road strips stand 1.2 m or more above the ground round the terminals; whether a building meets each was not checked | closing list: not seen in a film shot, or not known to be | doubt written in the effects review |
| Broken dark dashes on the AirTrain trough at Long-Term Parking, cause not traced | closing list: not seen in a film shot, or not known to be | landside report; talk.txt |
| Checkerboard pattern on a terminal at dusk, announced as to be checked, never reported on | closing list: not seen in a film shot, or not known to be | talk.txt L727; both films are in daylight |
| Three live-app fixes never seen in a picture: gear slivers, shadows in a zoom, sky light after a time jump | closing list: not seen in a film shot, or not known to be | code is in the scene (c65b9ac0, 250e650b) |
| In a normal page the detailed hangars and garages load last, plain boxes stand there meanwhile | closing list: not seen in a film shot, or not known to be | 40_takeoff.md; the film tool waits for them, the live page does not |
| Dark smear at the lead-in of stand B27 | closing list: not seen in a film shot, or not known to be | engine_impl.md section 6 (wear map) |
| Obstruction lights not drawn; the tower's red light has no day/night change and no flash | closing list: not seen in a film shot, or not known to be | environment_impl.md 3 |
| Stopping bed at 19L reaches 37 m past the land outline; approach-light pier of 19L missing | closing list: not seen in a film shot, or not known to be | environment_impl.md 2.7 |
| Five red runway-entrance lights at R stand outside the pavement; crossing W unverified | closing list: not seen in a film shot, or not known to be | environment_impl.md 1.5 |
| No Dawn entry in the light menu | closing list: not seen in a film shot, or not known to be | environment_impl.md 1.5 |
| The Sign Hill height check measures another spot (88 m, the hill is 177 m) | closing list: not seen in a film shot, or not known to be | verify_terrain.py:52, log 88.1 m |
| Three relay tests are skipped | closing list: not seen in a film shot, or not known to be | merge report |
| Parked aircraft without a signal: that they stay on their stand is inferred | closing list (99_done.md item 5) | no data for them; stated in the arrival review |
| Toll plaza has no canopy and no booths | closing list | documented limit, terrain.md |
| No traffic on city streets, no lane changes, none under the International Terminal or on short deck gaps | closing list | documented limit, terrain.md |
| Tyre smoke not compared with real footage, its size is inferred | closing list | no footage at hand; after_touch_0114 looks believable to me |
| Two ramps end 1.7 and 1.8 m above the ground near Holly Street | closing list | effects review, far from the cameras |
| US-101 median overlap: vehicles up to 1.8 m beside their lane | closing list | documented limit, terrain.md |
| Smoke starts 0.2-0.8 s after the recorded touchdown moment because it follows the drawn wheels (UAL900 0.01 s) | closing list | on purpose; smoke_head.log passes |
| Terrain ends at the eastern shore, cut at x = 19,250 | closing list | documented limit in the effects review |
| Speed on a real graphics card never measured for traffic, smoke, light and land | closing list | no GPU in this environment |
| Single vehicles up to -0.37 / +0.86 m off the road surface, 98 % within 1 cm | closing list | traffic_head.log |
| Traffic amounts, vehicle mix and speeds are inferred, 12 % low | closing list | terrain.md |
| Lines through the works area are inferred: (-604.7,-280.1), (-600.8,-275.3), (-698,-330), patches at (-640,-170) | closing list | paint not visible in the photograph |
| Edge line at (-940,-416) stops 25 m short, paint too faint in the photograph | closing list | ground report |
| Lead-in lines hidden under parked aircraft are inferred: A10, B4, D11, (-1520,-115) | closing list | ground report |
| Borders of grass and pavement slightly wavy, taken from the photograph | closing list | ground report |
| Large dense patches of the high cloud are an even white | closing list | the light calculation gives nearly constant light there; environment_impl.md 10.6; seen in m1_thr28r and m1_towersw |
| Faint combs close to or inside low clouds; close-up views xs_edge and xs_above not rendered again | closing list | no film camera comes nearer than about 3 km |
| Flying through 800 ft cloud costs 5.3 instead of 3.6 s per frame | closing list | neither film does it |
| Thunderstorm clouds are flat sheets | closing list | sky_model.js:310; need a model of their own |
| A film of another day needs its own low-wind entry | closing list | LOW_AIR in data/sfo_upper_air.js covers 20:00-21:55Z of 8 Nov only |
| High cloud limits: one layer, no halo, no contrails, no veil, a little grain seen end-on | closing list | environment_impl.md 10 |
| Low cloud limits: light steps every 2 degrees of Sun, clouds do not shade each other | closing list | environment_impl.md 10 |
| Places, density and default wind of the low clouds are inferred | closing list | environment_impl.md 10 |
| Cloud light looking into the Sun off by up to 2.6 times at medium thickness | closing list | measured against Monte Carlo, 16 % r.m.s. overall |
| Cost of the clouds in the full scene only roughly confirmed (about +0.35 CPU s per picture) | closing list | cloud review finding 6, no code change needed |
| Motorways outside the near window are painted on the ground only | closing list | terrain.md |
| Bridge columns inferred; I-280 over San Mateo Creek simplified | closing list | terrain.md |
| Airfield plane lies 1.4 m above the measured ground, decks up to 1.5 m too high | closing list | terrain.md |
| Deck levels of the airport roadways inferred, extremes -8.3 / +11.5 m (way 186398850) | closing list | terrain.md |
| Mount Tamalpais 18 m too low at its coordinate | closing list | terrain.md |
| Streets stop at bridge approaches, 10 m inferred slope | closing list | terrain.md; wf/small-terrain is changing how the open ends are handled |
| I-380 interchange looks like one wide pale slab with smooth merges | closing list | the photograph looks similar; seen in m1_climb500 |
| San Mateo Bridge: height profile between the landings and girder depth inferred, spans from secondary sources | closing list | terrain.md |
| Trees flat outside the climb corridor, land only painted outside 27 x 27 km | closing list | terrain.md |
| Look of the land inferred: brightness, season, +22 % colour, walls, windows, 2,809 building heights | closing list | terrain.md |
| Dam view not rendered again, land-cover blocks pixelated there | closing list | terrain report; no film camera there |
| 19 roofs less than 1 m above ground, 765 footprints left out | closing list | terrain.md; the check passes |
| floorAt gives the highest deck even below a bridge | closing list | js/world/terrain.js:115 |
| Some limits of the terrain check were set after the results, from the same data | closing list | terrain report |
| Trees are plain blobs and warehouse walls mostly blank from close by | closing list | seen in after_t1_tower_90 and m1_climb500 |
| Light code not rendered again on every view after its last change | closing list | environment report; film stills cover the film cameras |
| live.html keeps the old sky and the old city | closing list | environment_impl.md line 1316 |
| Night is black outside the lit areas | closing list | environment_impl.md |
| Sky near the Sun turns pure white at dusk and at 11 degrees Sun | closing list | film Sun is 32-34 degrees high |
| Lit windows stand out in dark glass at dawn and dusk | closing list | environment_impl.md |
| Clear-day haze is a monthly median, not a value of that day | closing list | environment_impl.md 9.3 |
| Central Garage roof 14 m too high | nobody has it on the written closing list | CORRECTION: 23.6 m in the model against 9.5 m in the lidar (docs/research/buildings3d.md:569). Real reason: the AirTrain ring, roadways and bridges were fitted to the wrong roof. It is the largest kno |
| Garages A and G are 1.8 and 3.7 m too low | closing list | buildings3d.md known differences |
| Hangar doors, cladding and colour bands inferred; side walls of the United hangars plain | closing list | buildings3d.md |
| Not modelled: detail of West Field cargo and offices, door tracks, inside of garages | closing list | buildings3d.md |
| Far building models drop roof equipment; four buildings are 2.4-3.6 m lower far away | closing list | buildings3d.md |
| Seven overlaps left in the building integration, all roadways | closing list | data/buildings3d/integration.json plausibility |
| Rule for a rebuild of the AirTrain: build_landside, build_roadways, delete lsu_*, b3d_integrate | documentation (buildings3d.md); no rebuild planned | rule only, nothing to do now |
| 26 road pieces under the domestic loop with 3.53 m clearance, waiting for a photo from the owner | closing list | buildings3d.md |
| International Terminal deck 3.88 m over the lower road, interchange_2_2 4.597 m | closing list | buildings3d.md |
| Airport roadways: 882 m open edge, 54 m parapet in a lane, 326 m step faces, grades to 13.4 % | closing list | buildings3d.md |
| Outer strip at the International Terminal narrow, passages through buildings not drawn | closing list | buildings3d.md |
| Garages are dark at night | closing list | buildings3d.md |
| Night glow of the buildings inferred | closing list | buildings3d.md |
| BART approach, rental-car cabins and stairs, parking links not modelled or inferred | closing list | buildings3d.md; the Hyatt bridge stub has been built since |
| Grand Hyatt height of 44 m inferred | closing list | buildings3d.md |
| See-through slivers at the Hyatt, the rental-car trough and Garage A | closing list | buildings3d.md: 837 left in the nearest model |
| Landside drawing sheets lack the later buildings | closing list | buildings3d.md |
| Some landside dimensions have no source | closing list | buildings_landside.md |
| Control tower: height family 64.0 or 67.36 m, position, glazing and light are the owner's choice | closing list (question to the owner) | buildings3d.md, buildings_tower.md |
| Boarding Area A: placeholder glazing, core 17.9 m, new solar roof missing | closing list | buildings3d.md |
| Domestic terminals are placeholders in detail; roof edge at F 1.83 m outside | closing list | buildings3d.md |
| Domestic terminals: 1,155 places where a back face can be seen | closing list | buildings3d.md |
| Dashes on the curb deck wash out | closing list | buildings3d.md |
| Compression of the 3D models not done | closing list | engine_impl.md, buildings3d.md |
| No light bounced from the ground a second time under aircraft | closing list | engine_impl.md |
| Floodlight shadows from two masts only | closing list | engine_impl.md |
| Windsocks, rotating beacon and stars not drawn, no source | closing list | environment_impl.md, environment_spec.md |
| Environment render tests never run, unit gates pass | closing list | environment_impl.md; gates3.log all pass |
| Hole round a lamp in fog, side beams missing | closing list | environment_impl.md |
| Dusk sky has little blue, a reference photo is wanted | closing list | environment_impl.md |
| Rain and wetness inferred; wet aircraft and buildings not modelled | closing list | environment_impl.md, environment_spec.md |
| Several constants of the light are inferred | closing list | environment_spec.md 12.1 |
| Open questions to the owner on airfield lighting (Q2-Q7, Q10, Q11, Q13, Q14) | closing list (question to the owner) | environment_spec.md |
| Open questions to the owner on weather sources (Q8, Q9, Q15-Q17) | closing list (question to the owner) | environment_spec.md |
| Facts on the aerial images unverified: datums, plate motion, roll offset | closing list | imagery.md |
| Stands B1, B3, C1, A1 and picture 03dcd4ae doubtful in the first layout, rebuilt later, not verified again | closing list | imagery.md |
| 14 stop points more than 1.5 m off, bridge at A10 grazes, stands G13R and G14T missing | closing list | stands_rebuild.md |
| Names of remote and cargo stands and lead-ins with suffixes unverified | closing list | stands_xcheck.md |
| Salt ponds and Hayward marsh are flat | closing list | old terrain review |
| World ends in a wall of fog from 11 km altitude | closing list | no film camera there |
| Dumbarton Bridge not built | closing list | old terrain review |
| Lite and phone version with all its speed questions | nobody, out of scope | out of scope by the owner's word |

## scene: done
| Item | Owner or reason | Proof |
|---|---|---|
| San Mateo Bridge ended in the air; now both landings and the high part at 41.1 m | wf/scene-effects 5f8dea1f, in wf/scene | after_crossing_0086 looked at; verify_terrain.log 41.10 m |
| Road traffic on the bridge and the motorways | wf/scene-effects | after_bridge_0090 looked at; traffic_head.log passes |
| Tyre smoke at touchdown, one puff per truck | wf/scene-effects | after_touch_0114 looked at; smoke_head.log passes |
| Hooks for traffic and smoke, and terrain_data.js with both sides, kept in the merge | wf/scene | app.js:333, renderer3.js:450-452, terrain_data.js:59 |
| Taxi lines with kinks and coarse curves, unsharp pavement edges, old taxiway J, broken lines from low cameras | wf/ground-fixes 0f41439b, in wf/scene | measure.log: median 0.042 m off, no centre corner above 10 degrees; ground lane pictures looked at |
| Oblique hold lines looked wrong; they are painted that way | wf/ground-fixes | checked by the ground lane against the photograph |
| Yellow paint more than 1.5 m away from a drawn line: all runs of 8 m and more looked at | wf/ground-fixes | ground report; what is left is listed above by itself |
| New clouds seen in the full scene from the climb, bay, runway and tower cameras | main session, 22 Dec | m1_climb500, m1_climb1500, m1_bay, m1_thr28r, m1_towersw and stills c1, c3, c4 looked at. The view into the Sun is only noted in 40_takeoff.md |
| Low clouds jumped about 750 m at a new weather report | wf/clouds-v2 91acde8a | one stored wind for both films (sfo_upper_air.js:9); gate A-SCR; no film shot at T 541-571 |
| Dark spots in the high cloud and flat low clouds | wf/clouds-v2 abda0b78 | no dark spots in the m1 pictures; sky gates 212/212 |
| Rebuilt clouds merged | wf/clouds-v2, in wf/scene | git ancestor check |
| White balance used the old Sun share | wf/scene | renderer3.js:267 takes the cloud model's share |
| Exposure target used the old light estimate | wf/scene | renderer3.js:269 |
| Jump between concrete and asphalt on I-380 | wf/terrain-v2 | none noticed in still c4_bay, small picture only |
| Runway, tower, climb, bay, I-380 and bridge views owed with the final land | main session and take-off lane | m1 pictures and film stills of the merged land |
| Terrain and detailed buildings never seen together | wf/scene | still c4_bay looked at |
| Conflict in ground.js between land lines and runway numbers | wf/scene | ground.js:509-518 has both |
| Doubled buildings and trees through the long-term parking garages | wf/scene | verify_terrain.log: 0 drawn twice; c4_bay |
| Real hills, land, buildings and trees; lakes, dams, field edge, garages not buried | wf/terrain-v2, in wf/scene | verify_terrain.log PASS on these; m1 pictures |
| 41 pits in motorway decks and a 1.6 m shift of the lidar | wf/terrain-v2 | verify_terrain.log: missing []; terrain.md |
| Far hills of the East Bay and sky brightness after the merge | wf/scene | after_last_0200 and still c3_back looked at |
| Reflection probe must be refreshed when the land arrives | wf/scene | renderer3.js:415-424 |
| Sky rework: blue sky, no olive band, haze, glare, presets | wf/env-v2, in wf/scene | gates3.log 56/56 and 212/212; stills |
| One 404 at page load | wf/ground-fixes | it is favicon.ico only |
| Landside merged: AirTrain terminus and yard spur, long-term parking garages, hangars, United base | wf/landside-v2, in wf/scene | git; buildings3d.md 520-575 (370 checks, 0 failed) |
| West wall of Terminal 2 | buildings lane | buildings3d.md:750, 1195 |
| 0.24 m slit between two building parts | buildings lane | buildings3d.md:730 |
| Walkways of gates G1-G10 | gates.js | js/live/gates.js:238-245; buildings3d.md:209 |
| Round building part at E9 | buildings lane | buildings3d.md:734 |
| Light metering under a marine layer held at +1.0 stop; a scored review is out of scope | wf/env-v2 | 99_done.md |
| Shadow detail follows the lens | c65b9ac0, in wf/scene | engine.js: cascade key includes the field of view |
| Sky light belonged to the previous picture after a jump | 250e650b, in wf/scene | code present |
| Infield plain sand and blotchy, West Field without paving | wf/ground-fixes and wf/terrain-v2 | after_tower_70, arrival stills 11 and 14, c4_bay looked at |
| Bare ground round the gate in the push-back | wf/ground-fixes | after_p2_push_60; the softness is the open apron item above |
| Aircraft or cars below the ground or a deck | wf/terrain-v2 | verify_terrain.log floors PASS; live.html loaded with 0 errors on the ground branch |
| City as a grid lattice, unreadable motorway merges | wf/terrain-v2 | 272 painted merge areas; m1_climb500, m1_climb1500 |
| verify_landside.py failed without its output folder | wf/landside-v2 | tools/blender/verify_landside.py:875 |
| Sky gates did not cover the film day | wf/env-v2 | test_light.mjs:27-61, test_sky.mjs:231, 276 |
| Shader change of a lost branch in the old renderer | none needed | not in the repository; last commit of that file is 16d11b99 |
| White hangar boxes, hills like dunes, specks in the high cloud | wf/landside-v2, wf/terrain-v2, wf/clouds-v2 | no longer seen in the stills and m1 pictures; simple terminal shapes remain, to be looked at in the review |
| index.html did not draw the road decks | wf/terrain-v2 | js/world/world.js:44 |
| Area check of the cemeteries counted holes | wf/terrain-v2 | verify_terrain.py:152 |
| Lake water leaked at the dams | wf/terrain-v2 | verify_terrain.log: dams closed; an overhang of 0-7 m has no check of its own |
| Colour variation constant of the old land cover | wf/terrain-v2 | LC_VAR no longer exists, land comes from the aerial images |
| Shaders tested in both renderers | wf/ground-fixes | ground report; not run by me |
| Terrain check without its cache must say so | wf/terrain-v2 | verify_terrain.py:5, 19 prints SKIP |
| docs/research/terrain.md out of date | wf/terrain-v2 | rewritten, read by me |
| Forests, parks and cemeteries without texture or green | wf/terrain-v2 | verify_terrain.log green ratio 1.09 or more; m1_climb1500 |
| Ridges without gullies | wf/terrain-v2 | stills c2_air and r7_north looked at |
| Parking lots at the north field without cars | wf/terrain-v2 | still c4_bay looked at |
| Haze too strong | wf/env-v2 | reduced to the clear-day range; stills |

## film: running
| Item | Owner or reason | Proof |
|---|---|---|
| js/anim/pushtug.js conflict between film and scene: keep both sides and run tools/trailer/takeoff/test/tug.mjs | wf/small-visual (96_small_fixes.md:7) | both sides joined in a0980334; no result of tug.mjs seen |
| Push-back tug fills p1_tug: faceted tyres and arches, plain wheel discs | wf/small-visual (96_small_fixes.md lane A) | branch a0980334, no tug commit yet |
| Landing lights are flat white discs (h2_landing, r10_front, u1_rotate, k2_belly; arrival gear, flyby) | `98_last_models.md`, `wf/last-models` | CORRECTION: a ready cure is offered. The Shanghai project draws a small core with a glare that falls with the square of the angle (sha3d/js/shaders/sprites.js, js/env/lighting/lamp_glare.js, message i |
| One list of all open items and an hourly check, sessions informed through the board; nothing starts while an item before it has no owner | main session (BOARD.md 'Hourly check', OPEN_ITEMS.md) | 1611b4dc, 4122891a (03:24Z) |

## film: next
| Item | Owner or reason | Proof |
|---|---|---|
| Join wf/takeoff-v2 (24 commits: renderer repairs, shot list, music, titles, assembler) with the scene; the scene's own hull.mjs (findFans, fansOf) has to survive the merge | main session after the paint job (OPEN_ITEMS.md take-off table, 90_merge.md:14) | git rev-list origin/wf/scene..origin/wf/takeoff-v2 = 24, head 596215c5; scene's hull.mjs is newer than the film lane's |
| Take from wf/arrival only the shot list, music and titles (tools/trailer/takeoff/arrival); not its wing and painter commits and not arrival_review | main session, arrival merge (90_merge.md:14, OPEN_ITEMS.md) | 42 commits missing in the scene. Contradiction: BOARD.md note to the arrival helper says arrival_review/ IS taken, 90_merge.md:14 says it is not |
| wf/small-visual holds the take-off branch only up to dc6c5be5; the last renderer repair 596215c5 must be merged too | main session (OPEN_ITEMS.md take-off table) | origin/wf/small-visual a0980334 = merge of dc6c5be5; 596215c5 is 23 Dec 03:06Z |
| Results of the two small jobs (red boxes, slab joints, service road, tug; far highway roads) must be merged before freeze and review; the far-roads work is not on GitHub yet | merge job wf/scene | CORRECTION: the far roads are on GitHub (f4e0441d) and merge into wf/scene without conflict (git merge-tree against b588b1a3). Three later files (ATTRIBUTION.md, terrain.md, build_approaches.py) are u |
| Bring wf/scene to the main SFO branch and from there to wf/takeoff-v2 and wf/arrival, then freeze js/, data/, vendor three and live3.html until both films are rendered | main session (90_merge.md Goal) | origin/claude/sfo-live-3d-handoff-er667m does not hold wf/scene yet |
| All tests, build.mjs --app, the full app load and the lost-work check once more after the last merge; the old run covers an older state | main session (90_merge.md:64) | last runs at f3063474 and 4bbc2d22; cockpit, app-fixes and others came in since |
| test_flaps never ran with the recorded flights (package @napi-rs/canvas missing) and check_stands was not run to the end | main session: last tests on the frozen scene | 150/150 without the recorded flights; not named in 90_merge.md or OPEN_ITEMS.md. build.mjs --app, the other check that lacked a package, passed on the merged scene |
| Probe both films again on the final scene: taxi lines moved aircraft up to 17.5 m (UAL857) and 5.7 m (UAL900), and old recordings, exposures and stills no longer count | main session (90_merge.md:70, OPEN_ITEMS.md take-off table) | pose tables in wt/takeoff are of the old app version; the film tool wants 1 mm |
| Take-off shot list has fixed event times (roll start 1808.621, lift-off 1846.159, gear 1849.823); roll start is now 1808.1, so the times must be set from the new probe and shotlist.json, labels and music marks made again | main session: film lists after the merge, with the new probe and stills | origin/wf/takeoff-v2 make_ual857.mjs:9; OPEN_ITEMS.md says 'probe again' but not this step; verify.mjs would stop the film at 1 frame, 0.5 s is 12 frames |
| Camera check for both shot lists on the final scene, without --any-scene | main session (90_merge.md:64, OPEN_ITEMS.md) | last run needed --any-scene: 26 arrival shots, 0 broken, 1 waived; 33 take-off shots pass on the old scene |
| Arrival film after the merge, in this order: probe, check_cameras, city_check, meter, plan; the old ev.json does not carry over | main session (arrival_review/result.md no. 1-6) | arrival_review/result.md on origin/wf/arrival, 'What this film needs after the merge' |
| The meter step runs out of memory after 14 shots: run it with 5 to 8 shots each and join the results | arrival_review/result.md Problems no. 6 | written there as the working way; the tool itself is not changed |
| Take-off exposures were set by hand from a measurement on the old airplanes and paint; the 'exposure again' step has to change the numbers in make_ual857.mjs too | main session (OPEN_ITEMS.md take-off table 'probe, camera gate, plan and exposure') | make_ual857.mjs:62-64 (EV 14.5-15.25), measured 22 Dec 13:40Z |
| The camera check does not know city buildings and trees; city_check.mjs was only ever run for the arrival list, never for the take-off list | main session: film lists after the merge, with the new probe and stills | city_check.mjs takes any list (S=, O=); no mention of it on origin/wf/takeoff-v2. Low risk: take-off cameras stand on the field |
| Waived camera rule in arrival shot gear (wheel hubs, wheels stand still before touchdown): look again after the merge | arrival_review/result.md no. 5 | arrival shotlist.json waives 'wheels' in gear |
| The take-off README asks that a waived camera rule is named in the film's closing notes; the arrival notes do not name it | main session: film lists after the merge, with the new probe and stills | arrival shotlist.json 'Modelled' note has no word on it |
| Shot g2_reg must aim at the new place of the registration (-57.2, 5.1, 2.8); fleet number at -60.8, 7.9 | main session (90_merge.md:35, OPEN_ITEMS.md) | make_ual857.mjs:22 still aims at [-58.3, 7.2, 2.6]; old still g2_reg:30 seen |
| Look at the title shot (g2/g3_title) again because the fin moved | 90_merge.md:35, OPEN_ITEMS.md stills list | no picture with the new fin yet |
| The merge plan still orders the r9_fin camera 0.5 m higher; that is wrong now, the fin is back to 18.55 m. Strike the line, only look at the framing | main session: film lists after the merge, with the new probe and stills | 6e6911db repaired the double stretch, test_engines checks 18.55 m; old still r9_fin:40 seen |
| k2_belly camera has to follow the drawn lift of the body (D.lift) and bank with the aircraft | main session (90_merge.md:52, OPEN_ITEMS.md) | make_ual857.mjs:56 eye ac(-15, 1.3, 0.2); bank runs +1.0 to -1.8 deg in the shot (pose table), the pavement stays level in still k2_belly:20 |
| The film tool cannot do that yet: cameras have no roll angle and the pose table has no lift value; cam.mjs, the probe and page.js must learn both first | main session: film lists after the merge, with the new probe and stills | cam.mjs returns pos, dir, fov only; probe columns x y z hdg pitch roll gs gear alpha ground vs flaps spoilers, no lift |
| Other shots near lift-off and touchdown aim up to 1 m low, because the body rides higher on its legs: look at each framing (u1, u2, u3, k1, c0; flyby, fence, touch, terminals) | 90_merge.md:52, OPEN_ITEMS.md (stills before the review) | 787 touch and flyby with the new model look well framed (scratch wf/aircraft/merge); take-off side not seen yet |
| Fine parallel lines inside the blur of the turning fans (r1_fan, e1_start, k1_gear): smoother copies, promised to the owner before the final render | 90_merge.md:47, 95_fix_round.md:8 | done 23 Dec: OPEN_ITEMS.md, round of repairs |
| Every time-lapse of a turn needs drawn and recorded heading compared; the arrival list does not use pathfit yet (taxi_lapse, round_g, turnin, lineup, tail) | main session (OPEN_ITEMS.md take-off table) | arrival shotlist.json params have no pathfit; take-off list has it |
| r8_tower has a dull grey background (the Bay behind a long lens) | main session: film lists after the merge, with the new probe and stills | still r8_tower:29 at 1440p looked at: plain grey over half the picture; same in the preview at 85.5-87.5 s |
| Another United airplane (UAL755, 757-300) is pushed back without a tug beside ours; it is in the picture, small, in the first second of p2_push | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | others.json: 'pushback' from T 238.8; projects to x 630 of 2560 at p2_push frame 0, 533 m away, half behind our fin |
| China Airlines CAL5346 (777, B-18777) is drawn plain white: China Airlines paint exists only for the A359 | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | tools/liveries/liveries.py:973; in the background of p1_tug (up to about 147 px), g1_fan, c1_climb, c3_back, c4_bay, 1.3-2.2 km away; and 150-500 m from ours in t1_tower, l1_lineup, r2_brakes, r10_front (review of 23 Dec, positions from others.json): there it reads as a white freighter. Closing list |
| Tower taxi shot t1_tower: our airplane is small and pale for the first 2 s while dark roofs with blue United tails fill the lower left | main session: film lists after the merge, with the new probe and stills | preview frames 27.5-29.5 s looked at; then the zoom brings it up. Old finding m4 only partly cured |
| Six arrival shots were built around faults of the old 787 (gear, engine, hold, lineup, touch, tower): look at them again with the new model | arrival_review/result.md no. 5 | new pictures exist for gear, engine, hold, touch, tower (scratch wf/aircraft/merge); touch and tower looked at, good; lineup missing |
| Look for the registration also in crossing, engine and last on the merged scene | arrival_review/result.md (stills of every shot) | not seen in a picture yet |
| Arrival shore: the near engine covers part of the logo at frame 100 | main session: film lists after the merge, with the new probe and stills | arrival_review picture 07_shore_0100; no later change of the shot |
| Stills of every arrival shot on the merged scene, lineup among them (three tries were killed) | main session (arrival_review/result.md no. 6) | no lineup picture in scratch wf/aircraft/merge or the arrival cache |
| Neighbours in arrival last and dock were judged with a fixed exposure and before the last inlet colours: look again with metered exposure | stills of every shot (arrival_review/result.md no. 6) | neighbour_review pictures lines 21-23; 787_dock_after.jpg exists since |
| Take-off stills with the final 777 on the merged scene (g1_fan, k1_gear 60 and 110, p1_tug, u2_liftoff, k2_belly, c3_back, tower, low infield and cockpit-side shots) | main session (OPEN_ITEMS.md take-off table) | 777_*_after.jpg shows some shots with the new model; all film stills in wt/takeoff are of 22 Dec with the old model |
| The review needs a take-off preview of the merged scene; the finished one shows the old airplanes, old paint and, in p1_tug and p2_push, no detailed buildings | main session (OPEN_ITEMS.md) | CORRECTION: the owner has already judged the old preview and disliked the gear in it. OPEN_ITEMS.md (edf5db0c) now says the gear bays must be in the scene 'before the preview is made again'; no step o |
| Three ground proof pictures are from before the last ground commits (tower_70, taxi_lapse_70, p2_push_60) | wf/small-visual (tower, taxi_lapse), OPEN_ITEMS.md stills list (p2_push) | 96_small_fixes.md lane A names tower and taxi_lapse, OPEN_ITEMS.md names p2_push |
| Brown smudge of the aerial picture on the apron at (-1682, 5), about 20 x 12 m, in g3_title and p2_push | OPEN_ITEMS.md take-off table | seen in still p2_push:60 and in the preview; ground built again since |
| Short run of full-size consecutive frames was never made: ticks on the nose glass, shimmer of ground lines, fans, flicker and stutter cannot be seen on stills | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | no 2560x1440 clip of more than single frames with the merged scene; shimmer check covered two ground-only frame pairs |
| Look at ground lines with airplanes in the picture in the first full frames, most proof pictures show the ground alone | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | named only in the ground lane's report |
| Double edges in the motion blur: copies still lie up to 16-20 px apart in r8_tower, u2_liftoff, k1_gear, k2_belly, c2_air (goal 6-10) | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | counted from the shot list (r8 16.3, u2 19.9, k1 16.9 px); 94cba7cf set 17-20 on purpose; in the 1440p still r8_tower:29 a faint dotted repeat is visible on the ground markings, r4_nosegear:36 is smoo |
| Cockpits were never judged in the full airport, under the film's sky or in a real film frame; swap from clear to dark far glass not compared, flicker on 24 frames only | main session: a run of 24 neighbouring full-size frames of three shots, and a still of every shot, before the review | scratch wf/cockpit/joined holds test-page pictures; no film frame |
| Large dense cirrus can look like an even white sky; prefer framings with streaks or blue | the one review (99_done.md item 2) | preview shows streaks or blue in the sky shots; u1, r10 and tower shots are rather even grey-blue |
| Dark blue fin and titles were washed out to white in the old film | 99_done.md item 1 (fin hue 205-230) on film-camera renders | fin reads as blue in all shots of the preview; to be measured after the repaint |
| Low infield shots gave 35-45 % of the picture to plain ground (goal about 30 %) | main session: film lists after the merge, with the new probe and stills | preview: h1_hold 40-41 s and t2_taxi 35.5-37.5 s are near 30-35 %, others below |
| Shadow repair for long lenses was never shown as a before/after picture | OPEN_ITEMS.md take-off table (u3_heli, r3_pace) | rests on reading page.js:137 and cam.mjs:101-105 |
| Real render time and disk need on the final scene, told to the owner before the start (promised); old figures: take-off about 33 machine-hours, arrival 13-22 h | main session: render and delivery (`99_done.md`) | estimate.mjs works per shot, but only on the old scene; climb 10.4-11.5 s per frame, first frame of a session 40-97 s, clouds' share not measured |
| Doubt: arrival shot pilots left only 4.7 GB free, no whole 1440p piece of the arrival film was ever made | main session: render and delivery (`99_done.md`) | the merged airplanes and cockpits are heavier; one trial piece on a farm machine would settle it |
| The take-off lane was asked to name commit, shot list and --budget of the final render; the final commit will be a new one after the merge | main session: film lists after the merge, with the new probe and stills | no result file on origin/wf/takeoff-v2; default budget is 170 |
| Both film renders are started by the main session alone, only after merge, review and freeze, with farm.mjs, take-off first | main session (BOARD.md rule 1) | no film render has started |
| Check after the render on the complete films: events, labels, cuts within one frame; it only ever ran on partial or draft clips | main session (99_done.md items 3 and 4) | verify.mjs passed the arrival draft at 640x360 (8 marks, 0 failures); no complete film exists |
| Arrival closing note 'Modelled' says flaps, spoilers and reversers are not shown; wrong for flaps and spoilers now. Say that the settings are assumed typical values (promised) | main session (90_merge.md:38, arrival_review no. 4) | origin/wf/arrival arrival/shotlist.json still has the sentence |
| Arrival closing notes cannot be read in time: 38, 44 and 44 words in 5.8, 5.8 and 5.6 s (6.6-7.9 words a second, goal about 4) | main session: film lists after the merge, with the new probe and stills | counted in arrival/shotlist.json; the take-off notes have 4.7-5.6 words a second; the longer notes need longer music |
| Take-off closing notes are slightly fast (4.7-5.6 words a second against the goal of 4) | main session: film lists after the merge, with the new probe and stills | 33 words in 7 s, 43 in 9 s, 50 in 9 s (make_ual857.mjs); text is large enough (48 px at 1080) |
| Take-off closing notes name the largest distances from the recording (51 m, 28 m): measure again after the new probe | main session: film lists after the merge, with the new probe and stills | numbers are from the old taxi lines |
| Road traffic was promised to be labelled as estimated; neither film's closing notes mention it | main session: film lists after the merge, with the new probe and stills | no word on cars or roads in either shot list; ATTRIBUTION.md:96 calls the timetable inferred |
| Source notes are incomplete: Landsat (both films), Caltrans traffic counts (both), FlightGear 787 model under GPL (arrival) | main session: film lists after the merge, with the new probe and stills | take-off notes have OSM, adsb.lol, FAA, NAIP, 3DEP, NLCD, WorldCover, NOAA, AERONET, FlightGear 777; ATTRIBUTION.md:29 (Landsat), :96 (Caltrans), ATTRIBUTION_models.md:37 (b788) |
| Arrival touch says '~0 ft' for 2.6 s before the wheels touch | main session: film lists after the merge, with the new probe and stills | 787_touch_after.jpg shows wheels just above the runway; track is within 0.6 m (2 ft), so '~0' is true to 10 ft rounding, but looks early |
| Music of both films was judged only by numbers, never by ear | main session: render and delivery (`99_done.md`) | arrival 180 s, -15.6 LUFS, -1.0 dBFS; take-off lane reports numbers only. Nobody here can hear it, so tell the owner or send it with the rough preview |
| How strongly the picture is white-balanced (0.4 of the way to daylight) is a look decision without a source; put it to the owner or into the shot list | main session decides on the stills of the merged scene, once, before the freeze | written down as a choice (I) in js/env/white_balance.js:9-16 and environment_impl.md 9.4; not in a shot list, not told to the owner |
| One independent review of the merged scene and the film previews, then one round of fixes | main session (99_done.md item 2) | done 23 Dec: review 07:22Z, one round of repairs, probes again before the final renders |
| Take-off film UAL857: 2560x1440, about 2:45, music only, gear shot, checked, watched in full, sent inline in parts under 30 MB | main session (99_done.md item 3) | 33 shots, 144 s + 26 s notes = 170 s; assemble.py makes MP4 yuv420p faststart and chapters under 29 MB |
| Arrival film UAL900: rendered on the same scene with the same tool, music only, watched in full, sent inline | main session (99_done.md item 4) | 26 shots, 3,888 frames, 162 s + 18 s notes; nothing rendered yet |
| Rough previews of both films were promised to the owner on 22 Dec; only stills were sent | main session: render and delivery (`99_done.md`) | CORRECTION: the take-off preview went to the owner at 03:19Z. The arrival preview was never sent and its clips are not in the repository |
| Main session has to watch the finished take-off preview itself | main session (99_done.md item 3) | CORRECTION: at 03:19Z it looked at one picture every 3 s and told the owner it had not watched it from start to end. The owner then found the gear bays himself. The next preview must be watched in ful |
| Pictures owed to the owner: repainted 777 and 787; the complete merged airplanes from the film cameras, before and after; the finished cockpits after their check | main session: render and delivery (`99_done.md`) | before/after pairs of the old paint exist in scratch wf/aircraft/merge; repaint still running |
| Pictures as they are ready and a progress bar; a real percentage from finished frames once rendering starts | main session: render and delivery (`99_done.md`) | farm.mjs status counts finished chunks; no written step |
| Publish the new scene to the full SFO Live 3D page, if it is a plain re-publish | main session (99_done.md item 5) | not done |
| The page package must carry the new terrain files (land_0..5.webp, land.json, city.bin, also surface.webp and traffic.bin) | main session: render and delivery (`99_done.md`) | files are in data/terrain; no packaging script in tools/build3 names them |
| Short closing list of known remaining flaws for the owner, with the effects lane's 'Not done' list in it | main session (99_done.md item 5, BOARD.md note) | OPEN_ITEMS.md marks such rows 'closing list' |
| Repository clean and pushed, all work branches joined | main session (99_done.md item 5) | done 23 Dec 18:05Z: 24 of 24 branches in the scene (`check_merged.py origin/wf/join`), everything pushed |
| Delete the hourly check once both films are delivered and the list is closed | main session: housekeeping | not in 99_done.md |
| Delete wf/render-pilot and the branches with film pieces, archive finished helper sessions; keep wf/neighbours, wf/gear, wf/ua-globe (their reports) | main session: housekeeping | origin/wf/render-pilot 04a552d9 still there; its result.md is not in the scene |
| Aerial-picture pixels (USDA NAIP, public domain) are now in the public repository, earlier notes said none are: tell the owner | main session: after the films, told to the owner in the closing list | data/terrain/land_0..5.webp in the scene; not in any brief or list |
| Owner's decision: AERONET asks to inform the site's investigators; nobody was contacted | main session: after the films, told to the owner in the closing list | ATTRIBUTION.md:82 quotes the rule and thanks them; the question is not listed under 'Open owner decisions' |
| Owner's decision: data/snapshot.js holds adsb.fi data against its terms; SFO stand names from flysfo.com have no licence basis | main session: after the films, told to the owner in the closing list | docs/ATTRIBUTION.md 'Open owner decisions'; the films use adsb.lol only |
| Flight recordings since 22 Dec 11Z exist only on this machine; back them up to GitHub | main session: housekeeping | CORRECTION: still true at 03:43Z, with a gap from 03:29Z to 03:38Z after the machine restart |
| Recorder and render watchdog must be started by hand after every machine restart | done 23 Dec 05:52Z: `docs/HANDOFF.md`, `tools/trailer/watchdog.py`, `tools/models/BUILD.md` | CORRECTION: it happened today. The machine restarted at 03:29Z and both were down until someone started them at 03:38Z (ps). About 9 minutes of flights are missing. Still not written in HANDOFF.md or  |
| Work tools still only in the scratch folder although briefs name them: prog/tipx.mjs, the lift analysis with its list of stations, prog/render_views.mjs | main session: housekeeping | 60_aircraft.md:73, 96_small_fixes.md:25, 25_clouds.md:37 point there; only tools/terrain/render_views.mjs is in the repository |
| Bring the state lines of docs/AIRCRAFT_COMPONENTS.md and docs/shared_parts/README.md up to date after the merge | 90_merge.md:39 | AIRCRAFT_COMPONENTS.md updated in 8143b550; README still at 22 Dec 22:23Z |
| Weekly limit or a new machine: go on from GitHub and tell the owner | main session (99_done.md 'Pause') | small-terrain's uncommitted files and the scratch preview would be lost today |
| The phone setting of the full app only has to open without errors | main session (99_done.md item 1, 90_merge.md:64 'full app loads without errors') | done 23 Dec: OPEN_ITEMS.md, round of repairs; repeated on the final scene |

## film: fix round
| Item | Owner or reason | Proof |
|---|---|---|
| Nose wheel 2-5 m off the line in turns; UAL900 wanders near (-1534,-273) and (-1222,-580), UAL857 zigzags near (-1270,-492). Does pathfit cover these? | 95_fix_round.md:12 | UAL857's place (T 853-880) is in no take-off shot (t1_tower starts at T 1104); UAL900's places are in taxi_lapse and round_g |

## film: left out
| Item | Owner or reason | Proof |
|---|---|---|
| The copy planner overstates movement in shots flown beside the aircraft | arrival shot list | larger blur step set by hand in those shots, costs only render time |
| Cockpit glass never seen with rain | nobody needed | both films are dry: METAR FEW008 BKN200, 10SM |
| Thin dark outline on hard paint edges, perhaps from sharpening: no later word | closing list: not seen in a film shot, or not known to be | not visible in the 1440p stills r4_nosegear:36 and u2_liftoff:98 I looked at; not checked on runway numbers |
| Gear bay read as a white box; it now has wells but no pipes or structure | owner 23 Dec 03:43Z: good enough; the corrected motion is in the scene | wf/gear rebuilt the wells (91ddf676), 'main gear bays without pipes' decided in the fix round |
| A piece resumed in the middle of a shot is not pixel-identical (48.9 dB at its first frame, was 36) | takeoff README 'Determinism' | 0.057 % of pixels along edges, gone in a few frames; avoid joints in long still shots |
| The repeatability test clips still show the old tug fault | takeoff README | test clips only, not film material |
| Climb-out terrain costs 10-11.5 s a frame and could be made cheaper | nobody | levers are road_poke and tol_per_m in tools/terrain/build_lod.py; time only, no picture gain |
| Take-off film has 10,452 copies, guide was about 10,000 | OPEN_ITEMS.md take-off table | counted again from the shot list: 10,452; arrival 8,788 pictures (guide 9,000) |
| No check guards that: test_light.mjs looks only at the two older scripts, and a neutral grey patch was never sent through the final encoding | closing list: not seen in a film shot, or not known to be | tools/env/test_light.mjs:104 lists assemble_long.py and assemble_track.py only |
| Known faults named in the talk but missing from the fix lists: corners in the 787's nose line, bluish shaded white, Southwest's tail, dusk checkerboard, spoiler-bay blemishes | closing list: not seen in a film shot, or not known to be | grep in 90_merge.md, 95_fix_round.md, 96_small_fixes.md, OPEN_ITEMS.md: none of them there (r8_tower background has its own item) |
| A fault found in a part copied from another project must also go into that project's request file; SFO votes again on parts pushed later | closing list: not seen in a film shot, or not known to be | no SFO request file to Hayward or Hongqiao found |
| Hongqiao's engine detail file was not on its branch, nothing taken from it | wf/engines | CORRECTION: the evidence is out of date. The head is 9ef871fb, and f2bb14d0 holds the detail_*.js files and cowl numbers (ENG_77W in stretch.js). Reason to leave it out still holds: our engines pass 6 |
| The cache list tool sync.py was not run by the lanes | main session at close-out (00_rules.md:18) | rule: only the main session runs it; no step names it for the end |
| Gear lane's commits carry another session link; two scratch dumps (4 MB) remain in the wf/flaps history | nobody | would need rewriting pushed history; files are out of the tree since d7dbfebd |
| js/env/reservoirs_data.js is no longer used and can be removed | closing list: not seen in a film shot, or not known to be | no importer in wt/scene, only tools/env/build_reservoirs.py writes it; removing it changes the app hash, so before the freeze or never |
| tools/build3/grade_hdr.py lacks the blue step of the app's colours; tools/sat/check.py crashes without a link and leaves a broken cache | closing list: not seen in a film shot, or not known to be | neither tool is used for the films |
| Raw lidar (about 660 MB) and aerial downloads are only in worktree caches | nobody | sources, addresses and SHA-256 are in ATTRIBUTION.md and SOURCES.json; fetch scripts are committed |
| Browsers killed for lack of memory on 22 Dec, one 'Target crashed' never explained | nobody | test runs only; film pieces are made again and empty pictures stop the render |
| Rendering at higher resolution and shrinking (supersampling) works but is not used | nobody | blur copies already smooth the edges; not possible at 1440p on the virtual screen |
| Out of scope by the owner's word: Lite and phone version, air traffic control audio, voice-over, work on Hayward and Hongqiao; also scored picture-check loops | 99_done.md:14 | owner, 21 Dec 2026 |

## film: done
| Item | Owner or reason | Proof |
|---|---|---|
| Seven lanes and the session branch joined in one scene, nothing lost or doubled, conflicts settled, review folders left out | wf/scene | f3063474, later 4b62ccc1, b6026afa, b588b1a3; git rev-list: 0 commits of app-fixes, scene-effects, ground-fixes, ua-globe, engines, gear, neighbours, flaps, hero-777, hero-787 missing; no *_review fol |
| Rows of docs/ATTRIBUTION.md from both sides kept in every merge | wf/scene | docs/ATTRIBUTION.md in wt/scene has the rows of effects, landside, terrain, engines, gear, neighbours, paint and film pack (lines 77-112); lost-work check in wf_605dfc8b-f54 |
| Two late cockpit commits (chin and side panes of the 777, kinks in the radome joint) are not in wf/scene yet; more may follow | wf/scene, repaint job | CORRECTION: all three (6e30eea0, 32de959e, feee45ba) are in wf/scene since f5c57a2f, 03:40Z |
| After build.mjs --app put vendor/three/VERSION.json and three.debug.js back, so the frozen scene does not change | standing rule (25_clouds.md:40) | git status in wt/scene shows only livery files changed; must be kept at the last build too |
| Use one --out folder for each film; a probe overwrites the one already there | take-off README, 'Order of work' | wt/takeoff uses refs/cache/film/ual857; the farm keeps one input per film |
| k1_gear frame 60 shows the aircraft about 130 px lower than the old still | wf/takeoff-v2 | the still is of 22 Dec 15:38Z, ca185f56 'gear shot framed lower' of 15:42Z |
| Take-off preview: push-back, tug and line-up shots rendered again with one steady turn | wf/takeoff-v2 | ani13.log 'complete' 03:16Z; animatic_640.mp4 made 03:17Z; p2_push frames looked at: steady turn, tug at the nose |
| Push-back tug stood at the nose at 156 kt in the roll | session branch | js/anim/pushtug.js _tugDone, test/selftest.mjs; no tug in the roll shots of the new preview |
| UAL900's registration N71112 was missing in stills of touch and tower (more than 32 aircraft ask for a place) | wf/app-fixes | rule changed in 92fb3ad0, 1f18dd0c; N71112 readable in 787_touch_after.jpg and 787_tower_after.jpg |
| Six arrival shots use shorter lenses only to work around missing registrations | wf/arrival | shot list passes; could be tightened again, not needed |
| Arrival stills with the new 787 and moving flaps: terminals, wing, hold, engine, tail, touch, gear, tower, flyby, dock | wf/app-fixes | scratch wf/aircraft/merge/787_*_after.jpg, 22 Dec 23:01Z to 23 Dec 02:40Z; terminals shows the landing flaps, wing the cured fuel mast. Made before the repaint and not on wf/scene |
| Shots with a single copy strobed (24-77 px a frame) | wf/takeoff-v2 | plan now gives one copy only in l1_lineup, 11.4 px |
| Shadows on the film day are deeper since the clouds: exposure and grading of every shot must fit | wf/takeoff-v2, wf/arrival | clouds merged 7902b0b2 (10:55Z), both lists metered later, one exposure per sun in 11e54289; metered again after the merge anyway |
| View towards the Sun in the full scene was never confirmed (test picture ran out of memory) | wf/arrival | arrival still 04_glitter looks towards the Sun over the Bay in the full scene |
| Main wheels stood still at 180 kt, fan faces motionless at take-off thrust | wf/takeoff-v2 | wheelspin and fanspin in the shot list, copies per wheel and fan; wheels blurred in still u2_liftoff:98 |
| White truck in front of the title, bridges not reading as docked | wf/takeoff-v2 | bridges away and vehicles gone by g1-g3 (make_ual857.mjs:20); g3_title frames of the preview are clear |
| Zoom-out that cancels the approach makes the airplane look static | wf/takeoff-v2 | approach shots push in or hold; r10_front still widens 6.8 to 9 m but the airplane grows clearly in the preview (91.5-95.5 s) |
| Gear pulling up has its own clear shot, label not before the gear moves, 'Gear retracting' until it is up | wf/takeoff-v2 (k1_gear) | preview 108.9-115.9 s: 'Gear retracting', then 'Gear up'; the new door order still has to be checked against the labels (OPEN_ITEMS.md) |
| Four roll shots in a row with the same composition, a jump cut, too many zoom-outs | wf/takeoff-v2 | 11 roll shots from 10 different places in shotlist.json; seen in the preview |
| Exposure jumped between quick cuts under the same Sun | wf/takeoff-v2 | 11e54289; EV 14.8-15.1 over the roll (r4_nosegear 14.5 under the belly) |
| Titles illegible over the white fuselage, small source lines, hard-edged plates, minimap labels | wf/takeoff-v2 | 02c06347, fa765c94: soft lower third, smallest text 38 px at 1080, no minimap; read in the preview |
| Airplane turned about 180 deg on screen in the overflight | wf/takeoff-v2 | c0_over in the preview (116.5-120.5 s) keeps its direction |
| Signs, logo or name cropped at a cut | wf/takeoff-v2 | d2ffd258, 31476a08, 0c3921ff, d0f981cb, 8b38d28e |
| Low cameras with a far target cut the ground away near the lens and showed the Bay through it | wf/takeoff-v2, wf/arrival | cam.mjs: near plane is 0.4 % of the distance, never above 4 m; no hole in the 33 preview shots |
| Hangar and other detailed buildings must be loaded before a frame counts (plain boxes otherwise) | wf/takeoff-v2 page.js F.detail | page.js:229-240 waits and stops the render if one is missing; still r9_fin:40 shows the hangar's doors and roof, t2_taxi:40 its glazing |
| Ghosts of the old picture for some frames after a cut | wf/takeoff-v2 page.js | new history and 12 pre-roll pictures at every cut (preroll_ms in the chunk logs) |
| Lost graphics context left black pictures that counted as done | wf/takeoff-v2 | 0880b98e: the session stops, chunk is made again; reaches the arrival film with the merge |
| A drawn frame moved the jet bridges the simulation reads, so two sessions disagreed | wf/takeoff-v2 | 596215c5, p1_tug and p2_push rendered through afterwards (ani13.log) |
| One render session needs 7-11 GB: one session per machine, 100-170 copies each, memory floor 3200 MB, repeats after a crash | farm.mjs, film.mjs | MEM_FLOOR_MB 3200 in farm.mjs, --budget 170, exit 4 = go on in a new session, three empty sessions = stop |
| Lasting place for the finished clips (3-4 GB per film) | farm.mjs | every session pushes its clips to branches film/x-w1..N |
| Render machines must use the committed tools, not scratch copies | farm.mjs | each machine checks out the named commit; scene hash in every chunk |
| Disk was below the session's own floor; exit code read from an older log; too few settling pictures counted | film.mjs, farm.mjs | DISK_FLOOR_GB 8 (farm 5), log per run, PREROLL 12 counted in sessions() |
| Camera check could be bypassed (unknown platforms, drones in the safety area, no line of sight); airframe size differed from the model | check_cameras.mjs, hull.mjs | adversarial.json: 22 cameras that must fail; airframe read from the model; verify.mjs runs the rules again on the logs |
| Speeds shown were the drawn ones without saying so; time-lapse and slow motion must be labelled | both shot lists | '~' before every speed and height; 'time-lapse 8x', 'slow motion down to 1/4 speed' in the preview |
| BSD licence text of the sky code restored | wf/scene | docs/licences/BSD-3-Clause_Bruneton2017.txt, checked by test_light.mjs; a film does not have to show it |
| In dock and at the start of last, jet bridges and vehicles follow the model's rules, not a recording | wf/arrival | said in the closing note 'Modelled' |
| Old music was a 32 s loop that ignored the cuts | wf/takeoff-v2 music.py | 833bf606: score with build, drop and peak, cuts on beats and bars |
| Old card code (cards.py) looked for a cirrus line; sky wording came from a text search | wf/takeoff-v2 assemble.py | texts come only from the shot list; no cards.py |
| The saturation filter that tinted greys green must stay out of the video step | wf/takeoff-v2 assemble.py | no eq filter in assemble.py; old scripts have only contrast |
| Promised length 2:45 against 2:24 of shots | wf/takeoff-v2 | with closing notes 170 s = 2:50 (make_ual857.mjs NOTES = 26) |
| Fancy angle switches, zooms and details in both films, as the owner asked | wf/takeoff-v2, wf/arrival | 33 and 26 shots with crash zooms and close shots, seen in the take-off preview; the render is its own item |
| The arrival helper wakes on 23 Dec 10:22Z and may ask the owner whether to render: the answer is no, the main session does it | main session (BOARD.md note to the arrival film) | note on the board; owner was told on 22 Dec 22:25Z |
| What the arrival lane found wrong in shared tools, js or data has to be picked up | main session | wing-tip rule 1ee636ad, black pictures 0880b98e, registrations 92fb3ad0; the rest are items of this list |
| Arrival texts and music in the shared format, 1440p stills of every kind of shot looked at | wf/arrival | arrival/shotlist.json carries texts and music; stills in arrival_review |
| Shared list of airplane parts agreed by the three projects | session branch | LIST.md draft 3, blob 9e703685 on all three branches; cc2447b7, faedb3ef |
| The 777 cockpit was offered to Hongqiao: no separate answer | docs/shared_parts | Hongqiao voted on the cockpit from outside (e1184e47) and signed the list (cc2447b7) |
| Committed replay pack with source, weather from an archive, stored routes | wf/takeoff-v2 pack/ | pack/*.provenance.json, metar_ksfo_20261108.json, routes_20261108.json; ATTRIBUTION.md:85-90 |
| Renderer repeatable, resumable, logs every frame; estimate per shot | wf/takeoff-v2 | README 'Determinism', chunk .json and .jsonl logs, estimate.mjs |
| Weather stays as observed (few low clouds, thin high cloud, light north-east wind) | both shot lists | METAR 081955Z in the chunk info: 06005KT 10SM FEW008 BKN200 |
| Everything on Opus 5.6 with extra-high effort; tokens may be used freely | main session | confirmed 21 Dec 20:20Z; stands for new helpers and render workers too |

## found by the second check: running
| Item | Owner or reason | Proof |
|---|---|---|
| 777-200: the inner slat on the front of the wing stands 23 cm too high, because the model file counts it as landing gear | `98_last_models.md`, `wf/last-models` | js/aircraft/stretch.js:151-155 lifts all gear corners by gearUp (0.231 m on b772). I measured it: 20 slat triangles, 9.8 m2, x -25.6 to -22.2, z 4.0 to 8.5, are still drawn as gear after the flap cut. |
| 737 family: the end of the main leg's side brace comes 8 to 12 cm up through the skin of the wing root | `98_last_models.md`, `wf/last-models` | I measured it on the drawn models: 737-700 0.120 m, 737-800 0.109 m, 737-900 0.102 m, MAX 8 0.082 m, MAX 9 0.105 m, at z 1.87. Same cause as the 777-200 slat (gearUp lifts it). The Shanghai project cu |
| 787-9: the dark line is frayed and broken for about a metre under the rear body, ahead of the aft cargo door | `98_last_models.md`, `wf/last-models` | Seen in after_touch_0114.jpg, 787_touch_after.jpg (about x 1290-1330, y 1040) and pairs/before/789_tail.png. The painted texture is clean there, old and new, so another bake will not cure it. Suspect: |
| 787: dark patch on the upper wing skin near the root with the flaps down, dark facets at the 777's wing root | wf/app-fixes, flap picture job | Seen in scratch wf/aircraft/merge/dev3/slat_b789_full.png and slat_b772_full.png. The job traced it to mirrored corner normals; its cure is not committed |
| The 777-300ER repaint of the film's own aircraft exists only on this machine | wf/scene, repaint job | At 03:42Z not committed in /home/user/wt/scene: UAL/b77w-hi and UAL-G/b77w-hi (4096 px), 13 other airlines' b77w and the texture manifest. The machine already restarted once tonight, at 03:29Z |
| Small water patches in the housing beside US-101 with the new ground | wf/small-terrain | Seen by the job itself in its before/after pictures; the new height field takes 24.5 ha out of the water and puts 12.4 ha in. It must be settled before that branch is merged |

## found by the second check: next
| Item | Owner or reason | Proof |
|---|---|---|
| The Shanghai project's message to SFO of 23 Dec 03:39Z has no answer and is on no list | main session: after the films, told to the owner in the closing list | sha3d/docs/shared_parts/VOTES.md, last paragraph: five likely faults in our shared model files and five ready parts. Besides the slat, the 737 brace, tips, fan and lamps: hinge the 777's belly doors a |
| Look again at the parts both sister projects pushed tonight (Hongqiao f2bb14d0, Hayward 8818b758) | main session: after the films, told to the owner in the closing list | BOARD.md still describes them as not pushed. The owner's standing request of 22 Dec is that the three projects share parts and avoid double work. Only the gear-bays brief sends anyone to look |
| The flap job's branch wf/app-fixes gets new commits after its merge and must be merged into wf/scene once more | main session; `check_merged.py` refuses the film otherwise | origin/wf/app-fixes is still db885284, already merged; /home/user/wt/v6 has an uncommitted change in common.js and stills are being taken |
| The paint bake needs a program part (cairosvg) and fonts that are neither in the repository nor named in BUILD.md | done 23 Dec 05:52Z: `docs/HANDOFF.md`, `tools/trailer/watchdog.py`, `tools/models/BUILD.md` | tools/liveries/art.py:97, paint.py:673; cairosvg is installed only in scratch wf/scene/py2, the fonts in refs/cache/fonts are not tracked. On a new machine nobody can bake the paint again |
| Hayward's six requests to SFO were never answered or listed | main session: after the films, told to the owner in the closing list | hwd3d/docs/requests_to_sfo3d.md on origin/claude/hwd-live-3d, R1 to R6, among them: the recording sees only about 14 s of each minute, contributor names in the map extracts, a missing licence text. No |
| Names and account numbers of map contributors stand in the public repository (OpenStreetMap extracts) | main session: after the films, told to the owner in the closing list | I counted 1,118 user ids in overpass_ksfo_aeroway_at_20261104T180000Z.json, which is committed. Raised by Hayward as R5 |
| The licence notice of the polygon code (earcut, ISC) is missing | main session: after the films, told to the owner in the closing list | js/live/earcut.js has no notice and docs/licences holds only the BSD file. Raised by Hayward as R6 |
| The A380 textures may be under a licence that forbids commercial use | main session: after the films, told to the owner in the closing list | docs/ATTRIBUTION_models.md:48 leaves it open. Matters if an A380 is in a film that is published |
| Hayward's ten-point check list for the cockpit glass has no written result; the glow (bloom) over dark panes was never checked | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | 80_cockpit.md takes the list over; no cockpit report answers it point by point, and the word bloom does not occur in them. The Shanghai project lists the same risk: bloom lies as milk over dark panes |
| The effects job's own list of open points (23 Dec 03:28Z) is not in OPEN_ITEMS.md | main session: looked at in the still of its shot on the merged scene; repaired in the fix round only if it jumps out, else closing list | origin/wf/scene-effects c60fce79, effects_review/result.md: tail notch of the 787, roads.bin and traffic.bin must come from one build, tyre smoke never compared with a photograph. Its two last commits |

## found by the second check: fix round
| Item | Owner or reason | Proof |
|---|---|---|
| The live page still swings the tail in push-back and line-up; the cure works only in the film | 95_fix_round / OPEN_ITEMS.md take-off table | sfo3d/.wf/OPEN_ITEMS.md line 63 in 4122891a: decide in the fix round whether it goes into js/live/traffic.js |

## found by the second check: left out
| Item | Owner or reason | Proof |
|---|---|---|
| 787-9: faint pale streak between the T and the E of UNITED, where the front section is inserted | owner's word on paint, 23 Dec 03:41Z | Seen only in the close test picture pairs/r2/root_quarter.png. It counts as left out unless it jumps out in a film picture at normal size; compare in shots dock and hold |
| Other airlines' textures keep the engine core in the airline's engine colour until their next bake | owner's word on paint, 23 Dec 03:41Z | Named in the repaint job's own summary. Only United was painted with the bare-metal rule. Put it on the closing list |
| 767, 747-400, 747-8, A380, A220 and MD-11 keep the old engines: flat fan discs, toothed blue wedges in the 767's inlet, whitish 747-400 inlet | closing list: not seen in a film shot, or not known to be | Pictures pairs/o2/b763_f.png and b744_f.png; tools/models/round_engines.py covers 14 other models. I could not check whether one of them is large in a film shot |
| The globe on N2639U's fin sits about 30 cm further aft than on the photograph and is stretched 4.9 % along the body | wf/scene, repaint job (deliberate) | Compromise between Boeing's drawing and the photographs of the fin (engines_777_787.md). Relative to the fin's edges the rings are right within 1.0 cm rms, 8.8 cm at most. Name it in the closing list |
| Old open points of the paint and model notes are on no list: MAX tail cone and engine chevrons, 747-400F upper deck, approximate airline colours, A220 doors, winglet kits of 757 and 767 | closing list still to be written | docs/research/liveries_impl.md sections 7, 8.7, 9.5; aircraft_models_check.md line 52. Not looked at in film pictures by anyone |
| Question lists of the older research notes (traffic, weather, lighting, night, terminals, landside) are on no list | nobody | traffic_audit 7, weather 7, sun_night 9, airfield_lighting 14, buildings_domestic 8, buildings_itb 7, buildings_landside 12, realtime_impl 'Open points'. They concern the live app; I found no film sho |

## found by the second check: done
| Item | Owner or reason | Proof |
|---|---|---|
| Two jobs changed the same shader function for all aircraft (facingNormalView) in different ways | decided 23 Dec 03:46Z: the version in `wf/scene` stays | js/three/tsl/common.js:68. The cockpit's version is in wf/scene since f5c57a2f; the flap picture job has another one uncommitted in /home/user/wt/v6 since 03:35Z. They will conflict. The wrong choice  |
