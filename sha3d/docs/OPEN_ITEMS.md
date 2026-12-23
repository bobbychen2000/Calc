# Every open item

Kept by the lead: every review finding, promise, check and unmerged piece stands here with an owner and a state; it is looked through once an hour while work goes on, before each new version, and before phase 6 ends.

State of 23 Dec 2026, 04:23 UTC. 12 for the owner, 171 before the film, 112 with the next page, 184 later, 71 left out, 59 groups of done items. Joined from 1127 notes of six readers, then gone through once more by a second look ("hunt" in the last column). The most important item stands first in each table; rows added or moved by the second look stand at the end.
"Being worked on" means: not finished and not forgotten. If it has to wait, the next step says for what. The work teams named in the next steps (gear, engine, wing and belly, paint, ground, terminals and city, apron, neighbour aircraft, film tools) belong to the lead.
Names such as a01 or b06_engine are shots of the film. In the last column the words name the report, the numbers in brackets the reader and the note (film 2 = second note of the film reader).

## Decisions for the owner

None of these stops the work. Until there is an answer, everything stays as it is now.

| No. | What | What we need from you | Source |
|---|---|---|---|
| O01 | San Francisco sends the address of your repository to outside services | Say whether that is all right for you. If not, that project must use a neutral name. Still so in its code tonight; not ours to change | requests_to_sfo3d.md (docs 87, talk 157) |
| O02 | San Francisco asks its flight data source far more often than allowed | 500 requests a day are allowed without a key; the code still asks every 1 to 1.5 seconds. Choose: a key, another source, or fewer requests. Not ours to change | requests_to_sfo3d.md (docs 86, talk 156) |
| O03 | May the reviews of phase 6 be scored? | The plan says: ask the owner first. Until then reviews stay without scores | PLAN.md; talk with the owner (talk 135) |
| O04 | A public address for airlines or makers who want something taken down | Name an address, or say that there shall be none. Until then the page has no contact | law.md; PLAN.md (talk 138) |
| O05 | Which licence shall our own code have? | There is no licence file. Only the owner can choose one | source lists (docs 270) |
| O06 | Land cover and an invented city are shown beyond the 23.5 square kilometres of the plan | Confirm or object. Nothing out there stands for a real building. It stays until you object | buildings.md (docs 219) |
| O07 | Legal advice before a trip to China or a public launch | The legal report is no legal advice. Low risk for a private project abroad, higher for a trip after publishing | law.md; PLAN.md (talk 140) |
| O08 | May the small map coordinate tool be published? | It stays on this machine only until you decide | CLAUDE.md (docs 276) |
| O09 | Questions of the first phase that run on our defaults | All defaults can be turned back. Useful from you: own photographs of the towers and of the paint on the airfield | PLAN.md (talk 137) |

Only the owner can try these:

| No. | What | What we need from you | Source |
|---|---|---|---|
| O10 | Open the page on your own phone and laptop | Tell us: does it open, does it stutter, is it hot or gone after some minutes, does the camera follow an aircraft smoothly. All our numbers come from a computer without a graphics chip, never from a phone or Safari | all jobs of phase 3; talk with the owner; integration.md; app.md (phase3 11, talk 63, docs 94, docs 95, docs 112, docs 178, docs 258, hayward 54, hayward 122, docs 102) |
| O11 | Listen to the music and the aircraft sounds | Nobody here can listen; both were only measured. Comes with the film. The aircraft sounds can be left out | film build job; talk with the owner (film 24, talk 19) |
| O12 | Does the Share and Comment row cover the clock of the page in Claude? | One look at the real page. If yes, the lead builds it again with 48 pixels of free space at the top | gate and page job; artifact.md (phase3 12, docs 113) |

## Before the film is rendered

| No. | What | Owner | State | Next step | Source |
|---|---|---|---|---|---|
| F01 | Join cockpit, tail, shadows and all repairs, then run every test | lead | being worked on | Waits for the teams. Then the tests of the merge recipe with the two cockpit tests, and the page checks | talk with the owner; merge recipe (talk 28, film 220, docs 281) |
| F02 | Draw all 35 shots again on the joined state and judge each one | review | being worked on | Waits for the join. First, middle and last moment of each shot at full size; a director and two critics; one round of repairs. Look at the belly in d02 and c08 too | merge recipe; film build job; talk with the owner; fan job (film 17, talk 3, film 254, film 190) |
| F03 | Hold the stills against real photographs | review | being worked on | Waits for the join. Repair first what gives the picture away: light, shadows, ground, paint | judge's notes; lead's notes; talk with the owner (film 18, talk 2) |
| F04 | Faults of the first draft: confirm on new stills that they are gone | review | being worked on | Repaired in the parts: facets on the cowl, missing nose gear doors, blank belly plates, loose rods. Look at a01, a06, b06, b07, c06, c13 and d02 | talk with the owner; judge's notes (talk 166) |
| F05 | Nobody has watched the film moving at 24 pictures a second | review | being worked on | Waits for the join. Short clips of the fast and the sunset shots: shake, whip pans, flicker, shimmer, grain | film build job; judge's notes; realism job; lamps and dots job (film 16, talk 11) |
| F06 | Final render of 2,400 pictures, titles, music and assembly | lead | being worked on | Waits for the reviews. Several hours; nothing may change the scene meanwhile | talk with the owner; film build job; merge recipe; film guide (talk 1, film 20, talk 163) |
| F07 | Cockpit of the 777 seen from outside: windows, glass, flight deck, two pilots | cockpit team | being worked on | Last repair round ended on 23 Dec 03:55; its result is saved in wip. Merge it with the replacements of F13, then use Hayward's nine points on cockpit glass as a check list | cockpit job; merge recipe; judge's notes; talk with the owner (film 200, talk 26, docs 54, hayward 91, hayward 33) |
| F08 | Moved tail of the 777 is not published and not seen in the film | tail team | done | Joined on 23 Dec 04:30: fin, rudder, tailplane and fillet on the true outline (within 0.07 m), mark on the fin in its measured place, flaps at take-off after the NASA report; seen in b08_fin. Left: aim of b08_fin 0.7 m further aft (F163 to F171 have the rest) | merge recipe; stretch.js (sfo 12, docs 304) |
| F09 | Evening shadows: last repair of ripples and saw teeth on the aircraft | ripples team | being worked on | Second repair joined on 23 Dec 04:30 (speckles on the tractor); its team still draws its last check pictures. After the pause: draw c03, b05, b08 and d02 | light.md; talk with the owner; merge recipe; ripples job (docs 1, talk 27, film 224, hayward 24) |
| F10 | Drop or reframe a shot that still looks computer-made | review | being worked on | Decide on the new pictures. First candidates: a02_airport and c02_brakes | talk with the owner; judge's notes (talk 4) |
| F11 | 777 nose: chin 5 to 8 cm too deep and too wide against the maker's outline | cockpit team | being worked on | Take San Francisco's nose outline on top of ours, then run its outline test | San Francisco; flightdeck_shape.js (sfo 1) |
| F12 | Later cockpit repairs of San Francisco are not compared with ours | cockpit team | being worked on | Go through them one by one before the merge. Four commits are named in the votes of 23 Dec | San Francisco; first list (sfo 3, lead 3) |
| F13 | Cockpit shader still reads the old shadow maps | cockpit team | being worked on | Must be changed at the merge in all four places, or the glass and the deck get wrong shadows | ripples job (film 201) |
| F14 | Cockpit window frame too pale, bolts too small, one row missing | cockpit team | being worked on | Repaired in the work copy of the cockpit on 23 Dec 03:55, saved in wip. Look again after the merge in b03_bridge; see also F159 | cockpit job (film 203) |
| F15 | Cream case behind the rear side window shines like a lamp | cockpit team | being worked on | Repaired in the work copy of the cockpit on 23 Dec 03:55, saved in wip. Look again after the merge in b05_push | cockpit job (film 205) |
| F16 | A sunlit windscreen goes dark when the camera zooms out | cockpit team | being worked on | Repaired in the work copy of the cockpit on 23 Dec 03:55, saved in wip. Look again after the merge. The cause was another one: false sunlight inside | cockpit job (film 204) |
| F17 | Pale rectangle breaks the rear door outline, patches on the tail cone | lead | being worked on | With the paint team. Fill the field with the paint around it, draw the door frame over it, look at b08_fin | ripples job (film 66) |
| F18 | 777 lift-off: the body hops, stops and rises again | lead | being worked on | With the gear team. Spread the stretching of the legs over 3 to 4 seconds and add a test that limits the jump. Slow motion shows it in c12 and c13 | San Francisco; gearmotion.js; result.md; test_gear_motion.mjs (sfo 5, sfo 46) |
| F19 | Lift-off camera sinks from 40 to 12 cm above the runway | lead | being worked on | With the film tools team. Set the camera heights of c13_liftoff for the present climb, after the hop is repaired; check the sun in the gap | own check; judge's notes (film 5) |
| F20 | 777 with gear up: dark gaps beside the doors on the legs | lead | being worked on | With the gear team. Close the gap of about 1 x 0.4 m; look at d02, d01 and d03 | San Francisco; 85_gear.md; gearwell.js (sfo 9) |
| F21 | 777 trucks must tilt 5 degrees nose down before they fold | lead | being worked on | With the gear team. Promised to Hayward. Build it and test that nothing touches the doors; look at d02_gear | gearmotion.js; shared votes; shared list (sfo 4, hayward 79) |
| F22 | 777 slats turn 27 degrees on landing, a NASA report gives 35 and 31.6 | lead | being worked on | With the gear team. Take the numbers of the report, look at a01, a03 and a07 | highlift_table.js; shared list (sfo 10, hayward 85) |
| F23 | 777 flap fairings begin and end at the wrong places | lead | being worked on | With the wing and belly team. Take the stations of the maker's plan; seen from below in a03, a04, d01, d02 | San Francisco; hero_777.py; engines_777_787.md (sfo 7) |
| F24 | 777 air inlets under the wing root are black wedges | lead | being worked on | With the wing and belly team. Build the flush recess with a bright lower wall; a03, a04, c08, d02 | San Francisco; engines_777_787.md (sfo 8) |
| F25 | Belly fairing ahead of the wing root is a lump with flat faces | lead | being worked on | With the wing and belly team. Round it; close in view in b06_engine and c03_fan | airframe job (film 81) |
| F26 | The 777 lands without opening its thrust reversers | lead | being worked on | With the engine team. Let the engine sleeves move back after touchdown; a07, a08 and a09 look straight at them | moving_parts.md; film build job (docs 39, film 102) |
| F27 | Fan shots were approved with one sub-frame instead of eight | lead | being worked on | With the engine team. Draw b06_engine and c03_fan again with eight real sub-frames, look at blades, lip and outline | fan job; lamps and dots job (film 2) |
| F28 | Fast shots were judged with one sub-frame and fell apart into separate edges | review | being worked on | The number is right now. Look at a04, a09, b01, c06, c08, c09 and d04 at full size | lamps and dots job; judge's notes; talk with the owner (film 3, talk 167) |
| F29 | Engine start was only checked picture by picture | review | being worked on | Clip of b06_engine and c03_fan at 24 pictures a second: no backward turning, no pulsing, blades melt into the disc softly (parts of it are with the engine team) | talk with the owner; fan job (talk 10, film 52) |
| F30 | Dotted bright rim on cowl and pylon against the sun | lead | being worked on | With the engine team and the paint team. Try: no clear coat on bare metal, sun highlight fades at a flat view. On stills of b07_sunwheels and c06_edge first | judge's notes; realism job; merge recipe; talk with the owner (film 54, talk 29) |
| F31 | Main wheels have hardly any dark foot on the runway | lead | being worked on | With the apron team. Darken the ground at the tyres; c03_fan and c05_belly | ripples job (film 69) |
| F32 | 787-9 beside the film aircraft has the old crude engine | lead | being worked on | With the neighbour aircraft team. The new model and five painted liveries are saved in the repository, the code is in wip. Join it under a neutral name; that also cures the coloured line round the body. b04, c06, c07, c09 | San Francisco; hero_787.py; AIRCRAFT_COMPONENTS.md; parts comparison (sfo 16, hayward 63, hayward 99) |
| F33 | Engine cowls of the neighbours at the gate are polygons | lead | being worked on | With the neighbour aircraft team. The six models with round cowls and their flap files are saved in the repository, the code is in wip. Join, then look at b02, a05 and b07 | San Francisco; round_engines.py; engines_neighbours.md; Hayward (sfo 15, hayward 61, sfo 18) |
| F34 | New shadows were never seen on the new airframe | review | being worked on | Draw c03, b06, b08 and d02 on the joined state | ripples job (film 71) |
| F35 | Speckles on the tow tractor in b05_push | ripples team | being worked on | Written on 23 Dec 04:07, not saved and not judged yet (F155). Draw b05_push again | ripples job (film 67) |
| F36 | The ending in which the sun burns out must be tried with the new light | lead | being worked on | With the film tools team. Its brightness steps were set for the old sky; draw d05_sun | judge's notes; realism job (film 11) |
| F37 | Yellow taxi lines break up when seen from a low camera | lead | being worked on | With the ground team. Take the width across the line's own picture, as San Francisco does now | San Francisco; markings.js (sfo 17) |
| F38 | Large lawns and repeated city blocks give a02 and d03 away | lead | being worked on | With the ground team. Break them up, or shorten the shots | realism job; judge's notes (film 166) |
| F39 | Sun must still clear the new houses in four shots | lead | being worked on | With the film tools team. b07, c12, c13, d05. The computed camera places are right (see the done table); add a line that keeps houses low where needed | realism job; talk with the owner; judge's notes (film 8, talk 15) |
| F40 | Four shots were judged with older cameras | review | being worked on | Draw a01, b05, c07 and d05 again: first, middle and last moment | own check (film 10) |
| F41 | End card does not name all data sources of the picture | lead | being worked on | With the film tools team. Add ESA WorldCover (CC BY 4.0) and modified Copernicus Sentinel data, and the source of the building heights | judge's notes; source lists; talk with the owner; Hayward (film 22, talk 14, docs 269, hayward 17) |
| F42 | End card has 49 words for 5 seconds | lead | being worked on | With the film tools team. Fewer words or 8 to 10 seconds; the film must stay a whole number of bars | film build job; judge's notes; Hayward; phase3_video.md (film 23, hayward 16) |
| F43 | Picture size 2560 x 1440 is chosen and was told to the owner on 23 Dec | lead | being worked on | Only the measured render time (F44) may still change it; then tell the owner. The film guide still gives 1920 x 1080 as its example | talk with the owner (talk 6) |
| F44 | Render time must be measured again with the true sub-frames | lead | being worked on | Measure one picture of each kind with the full number, then set size and sub-frames. Nine shots now cost 6 to 8 times as much | lamps and dots job; fan job; film guide; moving_parts.md (film 21, docs 285) |
| F45 | Freeze a copy of the app before the long render | lead | being worked on | Run the freeze script after the last repair, draw only from that copy | film build job; film guide (film 19) |
| F46 | One written list of every open item, looked through every hour | lead | being worked on | This list replaces the first version. The hourly look is switched off during the pause; start it again with the work. Always look before a version and before phase 6 ends | talk with the owner (talk 59, talk 60) |
| F47 | Look at the two sister projects once an hour and take their repairs over | lead | being worked on | Standing order of the owner, paused with everything else. First thing when the work goes on, and once more right before the film is rendered | San Francisco; BOARD.md; shared votes; talk with the owner (sfo 59, hayward 112, talk 53) |
| F48 | Anything that needs a decision goes to the top of the next report | lead | being worked on | Standing order of the owner; use the first table of this list | talk with the owner (talk 61) |
| F49 | 777 chin: 5 to 9 cm too thin between keel and side | cockpit team | being worked on | Take the fuller sections of San Francisco's table | San Francisco; flightdeck_table.js; flightdeck.md (sfo 2) |
| F50 | Edges of the cockpit windows show steps, dotted line at the second window | cockpit team | being worked on | The dotted line is gone in the work copy. Still to do in the shot list: eight sub-frames for b05_push and c11_face, then look again | cockpit job (film 206) |
| F51 | New nose was never judged in the opening shot | review | being worked on | Waits for the merge of the cockpit; look at a01_lights | cockpit job (film 213) |
| F52 | Thin white line at the outer end of both closed leg doors | lead | being worked on | New. Not yet with a team. Close the slit or darken its rim, look at the last pictures of d02_gear | Hayward; phase3_models.md; own check (hayward 2) |
| F53 | Main legs of the 777 stop at 80 instead of 88 degrees | lead | being worked on | With the gear team. Let the leg lie flat in its bay; seen for a moment in d02_gear | airframe job (film 78) |
| F54 | Lip, inlet ring and spinner bolts were repaired but not judged again | review | being worked on | The critics look at b06_engine and c03_fan (parts of it are with the engine team) | talk with the owner (talk 162) |
| F55 | Bright specks on the lower engine lip | lead | being worked on | With the engine team. See whether eight real sub-frames cure them; if not, find the cause. c03, b05, b06 | ripples job; airframe job; realism job (film 53) |
| F56 | White paint and the fin may burn out to pure white against low sun | lead | being worked on | With the paint team. Same change as the dotted rim; look at b08, d01 and c12 | 20_env.md; merge recipe (sfo 43) |
| F57 | Small yellow blocks on the engine lip beside the sun | lead | being worked on | With the engine team. Try eight sub-frames for b07_sunwheels; look also at d02 and c08 | ripples job (film 55) |
| F58 | Spinner of the fan is an even black | lead | being worked on | With the engine team. Add the broad soft sheen of the photographs; b06_engine | fan job (film 57) |
| F59 | 777 main wheels slide sideways during the push-back | lead | being worked on | With the gear team. About 2 m fall into b06_engine. Look at the shot, then accept it or lengthen the blend | end-to-end review; simulator job (phase3 1) |
| F60 | Gear legs and tyres are too clean | lead | being worked on | With the gear team. Add grease, dust, labels and small pipes; a06, b02, c10, c13, d02 | realism job (film 85) |
| F61 | Paint of the 777 is too smooth, rivets only on the engine lip | lead | being worked on | With the paint team. Faint rivet rows and joints on top of the body; b05, b06, b08, c03, c11 | realism job; skin.md (film 89, docs 53) |
| F62 | Pylons and flap fairings of the 777 have no panel joints | lead | being worked on | With the wing and belly team. Draw the joints; c03, d01, d02, d04, a04 | skin.md; realism job (docs 55, film 87) |
| F63 | Sunlit fuselage is too evenly lit at low sun | lead | being worked on | With the paint team. Work on the paint shader; b05_push and long views along the body | realism job (film 92) |
| F64 | A thin line of glints along the belly at sunset | lead | being worked on | With the paint team. Look at d01 and d03 on the present state; it was weaker, not gone | film build job; moving_parts.md (film 107, docs 46) |
| F65 | Belly is smooth and nearly one tone in c05_belly | lead | being worked on | With the paint team. Seams and streaks came later; judge it again | realism job (film 246) |
| F66 | Outlet of the tail engine is a hard dark dot | lead | being worked on | With the wing and belly team. Give it a rim and a soft inside; a05 and d01 | realism job (film 84) |
| F67 | A crack in the skin beside the root of the 777's fin? | lead | being worked on | New. Not yet with a team. The fin has moved since; look at c04_chase once | parts comparison (hayward 89) |
| F68 | Window rows of the 777 change when it is far away | lead | being worked on | With the paint team. The far picture has one full row. Paint the airline's own groups there too; zooms in a09, c07, d05 | realism job; skin.md (film 95, docs 57) |
| F69 | White discs at the wing tips of the 777 seen from far | lead | being worked on | With the wing and belly team. Remove the eight triangles when the model is loaded; other 777s stand in the picture | San Francisco; light_fans.py; parts comparison; parts list (sfo 13, hayward 70) |
| F70 | Tail logo lights are not drawn | lead | being worked on | With the wing and belly team. Decide with photographs of a departure at sunset; the models have no places for the lamps yet | aircraft_lights.js; lamps and dots job (docs 303, film 131) |
| F71 | Wing lamps look lit while the aircraft only taxies | lead | being worked on | With the gear team. Separate value for nose and wing lenses; b01 and b07 | lamps and dots job; merge recipe (film 126, talk 35) |
| F72 | Newer Airbus and Boeing engines show the blade number of the old ones | lead | being worked on | With the neighbour aircraft team. 18 to 20 blades by engine type; a C919 stands 77 m from the camera in b02_stop | San Francisco; engines_neighbours.md; round_engines.py (sfo 21) |
| F73 | Upper red lamp of the 737 sits inside the belly | lead | being worked on | With the neighbour aircraft team. Measure each lamp on the skin; also A330-200, 787 and the far 777 | San Francisco; models.js (sfo 14) |
| F74 | Other traffic can cover the aircraft in tower and gate shots | lead | being worked on | With the film tools team. Look at a09, b04, c04, c06 and c07 on the present day | film build job (film 36) |
| F75 | Landing light of another arrival may stand as a white dot in the sky | review | being worked on | New. Look for such dots in a01 to a05 | Hayward; phase3_video.md (hayward 26) |
| F76 | Saw teeth of shadow on the belly fairing beside the wing root | lead | being worked on | With the wing and belly team. Gone on the old aircraft; look at b06 and c03 with the new one | airframe job; fan job (film 82) |
| F77 | Shadow of the aircraft may flicker just before touchdown | review | being worked on | New. Hayward had it. Look at a02, a05 and a08 as clips | Hayward; phase3_video.md (hayward 25) |
| F78 | Decide how strong the landing lamps are in the opening shot | lead | being worked on | With the film tools team. a01_lights still has the old flare value of 0.9. Decide on a clip | lamps and dots job; merge recipe (film 125, talk 18) |
| F79 | Most shots were not drawn with the new aircraft lamps | review | being worked on | Part of the review; look first at a05, a06, a09, b05, b07, c07 and d02 | lamps and dots job (film 127) |
| F80 | Glow lies like milk over dark cockpit glass | lead | being worked on | With the film tools team. Promised to Hayward: weak light must add nothing to the glow. In the film stage and in the page | shared votes; 80_cockpit.md; Hayward; renderer.js (sfo 39, hayward 32) |
| F81 | Top of the fuselage nearly burns out in a07_spoilers | lead | being worked on | With the film tools team. Lower the brightness of the shot a little; its value is still 0 | realism job (film 91) |
| F82 | Brightness jumps by two stops at three cuts | lead | being worked on | With the film tools team. At 42.5, 61.25 and 73.75 s. Measure again with the new light and match the neighbours | judge's notes; film build job; talk with the owner (film 33, talk 16) |
| F83 | Tower shot: the 777 is pale and small against the glow | lead | being worked on | With the film tools team. Draw c07_tower with the final camera; keep the glow, keep the black | judge's notes; film build job (film 187) |
| F84 | Glow in b07 spreads far over the fuselage | lead | being worked on | With the film tools team. Lower the glow of the shot and compare | realism job (film 188) |
| F85 | Concrete and paint are very clean | lead | being worked on | With the ground team. Add oil, tyre marks and patches; b02, b05 and d01 | realism job (film 147) |
| F86 | Taxi and stand lines have no wear close by | lead | being worked on | With the ground team. Give the lines the grain of the ground; b02, b05, b06 | film build job; ground_close.md (film 148, docs 32) |
| F87 | Service roads on the apron are not drawn | lead | being worked on | With the ground team. Dark road with white edges along the fronts, after photographs; b03 and b04 | markings.md; review_visual_fix1.md (docs 229) |
| F88 | Apron details are missing: pit rings, chock boxes, vehicle stalls, stop bars | lead | being worked on | With the ground team. Draw them after the photographs, marked as assumed | markings.md; standards_refs.md (docs 230, talk 173) |
| F89 | Turf is too dark against the pavement at dusk | lead | being worked on | With the ground team. c04, d02 and d03; partly the colour grade | realism job (film 170) |
| F90 | Ground in c04_chase is flat and blue-grey | lead | being worked on | With the ground team. The runway lies in full shade there; look at grade and light | realism job (film 189) |
| F91 | Dark blue band on the horizon in a02_airport | lead | being worked on | With the ground team. Look again; the light has changed since | realism job (film 169) |
| F92 | Turf flickers when the camera moves low over it | lead | being worked on | With the ground team. Look at clips of a05, b07 and c06 | ground_close.md (docs 37) |
| F93 | Two rows of approach lamps stand on a road | lead | being worked on | With the ground team. The real road is raised there; move or raise it. Seen in a02_airport | film build job; lights.md (film 178, docs 24) |
| F94 | Central hall of Terminal 1 has the wrong shape | lead | being worked on | With the terminals and city team. Flat-topped hall with sloping white ends instead of a dome | review_visual.md; review_visual_fix3.md (docs 213) |
| F95 | Terminal 1 across the field is flat, other buildings plain | lead | being worked on | With the terminals and city team. Depth in the glass as at Terminal 2; b03, b04, a05, c07 | realism job (film 153) |
| F96 | Terminal roofs, canopies and sloping ends are simplified | lead | being worked on | With the terminals and city team. Add the canopies and the sloping ends | buildings.md (docs 215) |
| F97 | Empty concrete and a smooth pier roof in the tower shot | lead | being worked on | With the terminals and city team. More detail on concrete and roof; first pictures of a09_tower | realism job (film 154) |
| F98 | Red warning lamps on the tower and high buildings are not drawn | lead | being worked on | With the terminals and city team. They would be lit at sunset: a09, c07, d03 | state.js (docs 264) |
| F99 | Houses are cleaner and more alike than real ones | lead | being worked on | With the terminals and city team. Cranes, building sites, signs, more contrast; a02, a09, d03 | realism job (film 167) |
| F100 | Trees are flat pictures and even in height | lead | being worked on | With the terminals and city team. Stay 60 m away or build a few real ones; a03_under | surroundings.md; realism job (docs 14, film 171) |
| F101 | Cars in the city may leave ghosts during the fast gate shot | lead | being worked on | With the terminals and city team. Same rule as for walkers; b04_hours | film build job; lamps and dots job (film 139) |
| F102 | Ground crew and tractor driver look coarse from close by | lead | being worked on | With the apron team. Faces and better cab front, or keep 8 to 10 m away; b02, b05, b06 | gates.md; realism job (docs 66, film 146) |
| F103 | Containers, dollies and cars are identical and spotless | lead | being worked on | With the apron team. Add dents, labels and small differences; b04_hours | realism job (film 152) |
| F104 | Back of the docking display stands as a grey slab in b03 | lead | being worked on | With the film tools team. Move the start of the camera about 1 m to the right | realism job (film 149) |
| F105 | Tool that computes the shot list lies only in an ignored folder | lead | being worked on | With the film tools team. A copy is saved in wip/tools now. Move it to the film tools and bring it up to date, or it undoes the newest cameras | film build job; judge's notes (film 6) |
| F106 | Camera fixed to the aircraft ignores the settling body in a07 | lead | being worked on | With the film tools team. Add the lift of the body to the camera, or look at the shot and accept it | San Francisco; result.md; 90_merge.md; OPEN_ITEMS.md (sfo 6) |
| F107 | A few faint bright dots remain, and flap gaps were not checked in motion | lead | being worked on | With the film tools team. The filter for single bright dots is in the film stage. Look at b04, c06, a05 and c04 to c13 as clips | lamps and dots job; shared votes; post.js (film 135, sfo 38) |
| F108 | Music may sound dull on a phone | lead | being worked on | With the film tools team. Lift the tones round 4 kHz in the quiet parts | film build job (film 25) |
| F109 | Film has quiet aircraft sounds although the owner once chose music only | lead | being worked on | Send a version with music only as well and say so | talk with the owner (talk 20) |
| F110 | Recorder must refuse an empty black picture | lead | being worked on | Take the test from San Francisco after the film tools team has finished | first list (lead 1) |
| F111 | Phone version of the film: make it, check small texts and softness | lead | being worked on | With the film tools team. Waits for the final pictures; at most 28 MB, more bits if fast shots look soft | talk with the owner; film build job (talk 22, film 31) |
| F112 | Watch every picture of the finished film with fresh eyes | review | being worked on | Waits for the final render. Two reviewers, every cut; Hayward found seven faults that way | Hayward; phase3_video.md (hayward 22) |
| F113 | Dashed joint line above the windscreen in b05_push | cockpit team | being worked on | Joints were made paler; look again on the new still | cockpit job (film 212) |
| F114 | No test compares the 777's nose with the drawing | cockpit team | being worked on | Add the outline rows of San Francisco's test | San Francisco; test_flightdeck.mjs (sfo 44) |
| F115 | Compare the 777 cockpit once with San Francisco's, with the same two cameras | lead | being worked on | Waits for ours to be finished; both projects agreed on it | first list (lead 2) |
| F116 | Belly doors of the 777 may open by themselves after lift-off | lead | being worked on | With the gear team. Only forum posts say so, no manual was read. Decide with a source or leave it out | moving_parts.md; airframe job (docs 40, film 79) |
| F117 | Gaps between the fan blades are darker than on photographs | lead | being worked on | With the engine team. Decide after comparing with the four photographs; b06_engine | moving_parts.md (docs 41) |
| F118 | Fine hatching on the spinner edge, stairs on bright edges | lead | being worked on | With the engine team. See whether eight real sub-frames cure it; b06_engine | fan job (film 58) |
| F119 | Hatch outlines under the wing are too regular and too dark | lead | being worked on | With the paint team. Change the skin picture; d02_gear | realism job (film 90) |
| F120 | Ribs under the open spoilers look too regular | lead | being worked on | With the wing and belly team. Vary them a little; look at a07_spoilers on a big screen | realism job (film 86) |
| F121 | Loose white box under the left air inlet was removed unseen | lead | being worked on | With the engine team. One look at that place | airframe job (film 121) |
| F122 | Strobes and tail light are weak in d01_gold | lead | being worked on | With the wing and belly team. The shot has no flare; set a small value and look | lamps and dots job (film 129) |
| F123 | Faint bluish smudge on the nose in b05_push | ripples team | being worked on | Comes milder with the repair of the speckles; more samples if it stays | ripples job (film 68) |
| F124 | Speckles of the shadow filter on the nose strut | ripples team | being worked on | Look at c10_nosewheel after the last shadow repair | realism job (film 245) |
| F125 | Shadows on the shaded edge of round bodies start 60 cm late | ripples team | being worked on | Named limit of the shadow filter; try a smaller distance | light.md (docs 283) |
| F126 | Hidden shadow casters have no soft edge of their own | ripples team | being worked on | Named limit; decide whether it shows in a shot | light.md (docs 5) |
| F127 | Cables and rods throw broken shadows or none | ripples team | being worked on | Thinner than one step of the shadow map; decide whether it shows in b04_hours | light.md; ripples job (docs 6, film 72) |
| F128 | Shade under aircraft treats the wing as flat and level | ripples team | being worked on | Small effect; look at c05_belly and d02_gear | light.md; realism job (docs 4, film 244) |
| F129 | Terminals and piers do not shade the apron from the sky | lead | being worked on | With the terminals and city team. Ground beside a pier is a little too bright; b03 and b04 | light.md (docs 3) |
| F130 | Lamp glare may come one picture late at cuts and fast passes | lead | being worked on | With the film tools team. Step through c06, c08 and c09 picture by picture | lamps and dots job (film 128) |
| F131 | Bright blue may drift towards cyan in the film's colours | lead | being worked on | With the film tools team. Measure the blue of the emblem before and after the film stage | San Francisco (sfo 37) |
| F132 | Shots towards and away from the sun differ in brightness | lead | being worked on | With the film tools team. Check the row of cuts from b05 to d05 in a rough cut | film build job; realism job (film 34) |
| F133 | Air shimmer in long shots beside sharp close-ups | lead | being worked on | With the film tools team. Look at the cuts round c07 and d05 in motion | realism job (film 243) |
| F134 | Sun and moon positions were never checked against a second source | lead | being worked on | With the film tools team. Compare the sun height of the film day with a published table | core.md (docs 188) |
| F135 | Climb angles and approach attitude are written from memory | lead | being worked on | With the gear team. Find a source or keep them marked as assumed; d01, d03 and a03 show them | movement.md (docs 160) |
| F136 | Canals look like roads from above | lead | being worked on | With the ground team. Give water its own tone; a02_airport | review_visual_fix1.md; review_visual_fix3.md (docs 220) |
| F137 | Concrete close by is lighter than measured from space | lead | being worked on | With the ground team. Decide between the measured value and the look; table in the ground document | ground_close.md (docs 36) |
| F138 | Approach lamps look weak by day from above or behind | lead | being worked on | With the ground team. Try more strength in a02 and a04 | film build job (film 181) |
| F139 | Airfield lamps do not light aircraft or objects | lead | being worked on | With the ground team. Decide whether a shot needs it; only pools on the ground are drawn | lights.md (docs 27) |
| F140 | Screens behind the runway ends are not drawn | lead | being worked on | With the ground team. 388 m beyond each end of the outer runway; c01, d03, a02 | design.md (docs 167) |
| F141 | Runway sharpness was never compared in very low views | lead | being worked on | With the film tools team. Compare two settings of the texture filter in c02, c08 or c09 | film build job (film 40) |
| F142 | Simple houses near the river in the window shot | lead | being worked on | With the terminals and city team. Give the houses more detail; d04_window | realism job (film 168) |
| F143 | Cars in a02_airport show small teeth | lead | being worked on | With the terminals and city team. Look again with the new place table; eight sub-frames if needed | realism job (film 140) |
| F144 | Long board of the jet bridge is a plain panel | lead | being worked on | With the apron team. Give it joints and frames; b03_bridge | realism job (film 151) |
| F145 | Hardly anybody stands at the aircraft at the end of b04 | lead | being worked on | With the apron team. Keep a few people, or stop the clock of the shot earlier | realism job (film 156) |
| F146 | Container trains are not tested against the next stand's vehicles | lead | being worked on | With the apron team. Write the test; then look at b04_hours | gates.md; realism job (docs 67, film 157) |
| F147 | Warning light of a moving bridge ignores the film's clock | lead | being worked on | With the apron team. Tie it to the simulated time; b03_bridge | gates_time.md (docs 130) |
| F148 | Mark the push-back tractor with its own flag | lead | being worked on | With the gear team. One word in the traffic file; without it a later change could bring the yellow box back | realism job; merge recipe; talk with the owner (film 144, talk 33) |
| F149 | b06 and c03 frame the longer engine very tightly at the start | lead | being worked on | With the film tools team. Judge with the moved cameras; go back 0.6 to 1 m if the lip is cut. The airframe team saw c03_fan cut at the left and the bottom at 0.3 s | airframe job (film 15) |
| F150 | Shade behind the title lies as a grey veil on the bright sky | lead | being worked on | With the film tools team. Compare with Hayward's small dark plates on a01_lights and take the better one | film build job; Hayward; phase3_video.md; assemble.py (film 27, hayward 15) |
| F151 | Title word "Flagship" was a free choice of the sound builder | lead | being worked on | The lead keeps or changes it and names it when the film is sent | film build job (film 26) |
| F152 | Prove that the same picture comes out twice | lead | being worked on | New. Draw five pictures of three shots twice from the frozen copy and compare them | Hayward; phase3_video.md (hayward 21) |
| F153 | Faults after video compression were not checked | review | being worked on | Look at dots, thin lines and grain in the finished file | lamps and dots job (film 32) |
| F154 | Flicker of thin joints and window edges was not judged | lead | being worked on | With the paint team. Waits for a clip of a01, a08, b03, b07 and c03 | realism job (film 94) |
| F155 | Second shadow repair exists only on this machine | lead | done | Joined and pushed on 23 Dec 04:30 | own check: file times and comparison with commit 87044a96 (hunt 1) |
| F156 | Work is paused by order of the owner since 23 Dec, 04:05 UTC | lead | being worked on | Go on only when the owner says so. Until then: let running teams finish, save their last changes again, switch off the hourly look. Then join the saved pieces in the folder wip: repair round, cockpit, tail, shadows. Not started: the film tools team and every row that says "not yet with a team" | message of the owner of 23 Dec 04:05; wip/README.md (hunt 2) |
| F157 | A new machine lacks things that the film needs | lead | being worked on | Fonts for the titles (without them the Chinese line is left out), the sound and picture packages, the shader checker, reference photographs, the scripts of the independent traffic checks. Write one set-up list and try it before the final render | film build job; own check; wip/README.md (film 45, talk 118, hunt 3) |
| F158 | Renderer of the final pictures is fixed nowhere | lead | being worked on | Was in the done table. The measured choice is SwiftShader, but guide, recorder and test program say Mesa; only a setting of this machine picks the right one. Name it in the recorder, stop when the page reports another one, correct the guide | talk with the owner (talk 23); tools/film/README.md, record.mjs line 45 |
| F159 | Last repair of the cockpit was not judged by fresh eyes | review | being worked on | A critic looks at b03_bridge, b05_push, c11_face and a08_brakes after the merge. Named as left by the team: the frame shines too much in b03_bridge (0.75 of the paint, photographs 0.46 to 0.62) and is too dark at the start of b05_push | cockpit job, report of 23 Dec 03:55 (hunt 4) |
| F160 | Does the film aircraft show thin lines at the joints of its paint picture? | lead | being worked on | Not yet with a team. The other 777s do (P51). Look at a02, a07, a09, c07 and d05, near and far picture | livery job; liveries_EAST.md (phase3 37, docs 78) |
| F161 | New 787 beside the film aircraft: painted pylon between its fan blades? | lead | being worked on | The check that said no was made on the old file. San Francisco had this fault in exactly the new one. Run its engine test on our new file, then look at b04, c06, c07 and c09 | San Francisco; OPEN_ITEMS.md (sfo 85) |
| F162 | Eight reasons in the table of left-out items come from a reader only | lead | being worked on | Nobody decided them: X15, X19, X21, X23, X24, X25, X46, X69. The lead confirms each one or takes the item back in. For X15 look once at the shadow of the wing in a02_airport | own check of the notes (hunt 5) |
| F163 | Inner side of the engine lip keeps a faint light band | lead | being worked on | Not yet with a team. Compare once more with a photograph; seen in b06_engine and c03_fan | fan job (film 56) |
| F164 | Touchdown zone shows hardly any tyre marks, d01_gold a clean runway | lead | being worked on | Not yet with a team. Add marks of other landings and patches; look at d01, d03 and a04 | film build job; realism job (film 183, film 247) |
| F165 | Bright sliver at the foot of the fin | lead | being worked on | Not yet with a team. Look again after the move of the tail; b08_fin | airframe job (film 83) |
| F166 | Small print on the doors is only strokes | lead | being worked on | Not yet with a team. Shows when it is large in the picture: b05_push. Real words at large size, or accept it | realism job (film 93) |
| F167 | A few taxiway lamps look like clean dots against the light | lead | being worked on | Not yet with a team. Look again in b07_sunwheels | realism job (film 182) |
| F168 | Cockpit glass mirrors only the sky | cockpit team | being worked on | Named as left by the team. Decide on b03_bridge and b05_push whether terminal and bridge must show in the mirror image | cockpit job (film 209) |
| F169 | 787 beside the film aircraft: black patch at the front edge of the wing root | lead | being worked on | Not yet with a team. San Francisco saw it on the same model. Look at b04 and c06, compare with a photograph | San Francisco; 90_merge.md (sfo 36) |
| F170 | Cameras and heat do not count the lift of the body above its gear | lead | being worked on | Not yet with a team. The warm air behind the engines may sit up to 1 m too low in d01 to d03; the cameras are right by eye. Add the lift | film build job (film 42) |
| F171 | Close ground takes most of the drawing time of the film | lead | being worked on | Not yet with a team. Only useful before the final render: decide with the measured render time (F44), then do it or leave it out | film build job; film guide (film 41) |

## With the next version of the page

All of these wait until the film is rendered, unless the next step names something else.

| No. | What | Owner | State | Next step | Source |
|---|---|---|---|---|---|
| P01 | Page in Claude still shows the state before moving parts and runway lights | lead | being worked on | Waits for the joined state. Build, test on both screen sizes, publish as one big update | end-to-end review; gate and page job; talk with the owner; artifact.md (phase3 4, talk 62, docs 109, film 221) |
| P02 | The page in Claude now needs two uploads instead of one | lead | being worked on | 289 files, 255 fit in one upload. The builder splits them already; correct the publishing steps and the document | gate and page job; end-to-end review; artifact.md (phase3 5, docs 111) |
| P03 | Privacy check of the next page in Claude, with a look at the files it cannot read | lead | being worked on | Run it on the real build. A trial build gave 49 hits, all in old inherited files | end-to-end review; app job; gate and page job; artifact.md (phase3 7, docs 110, docs 288) |
| P04 | Page checks must run on the joined state before it is published | lead | being worked on | The traffic checks passed on 23 Dec (24 of 24). Still to run: bridges, whole page, page in Claude, live weather, speed, jumps, follow, and the day with the local flight tables | merge recipe; CLAUDE.md; end-to-end review; faststart.md (docs 279, phase3 10, docs 108) |
| P05 | Phase 6 is not finished: last physics check, visual review, delivery | lead | being worked on | Waits for the film. Go through this list again before the phase is called finished | PLAN.md; talk with the owner (talk 136) |
| P06 | Privacy check is not installed as an automatic step before each commit | lead | being worked on | Install it once in this copy; the local tables it needs are here | traffic base job; plan.md; talk with the owner (phase3 98, docs 148, talk 122) |
| P07 | We load ten aircraft models from San Francisco's folder | lead | being worked on | Keep our own copies with a test of their check sums. New files there under old names would scramble our 777 and all its liveries; model and size tables belong together | parts comparison; shared votes; San Francisco; AIRCRAFT_COMPONENTS.md (hayward 107, sfo 60) |
| P08 | Sources and licence of the new data files are not written down | lead | being worked on | Flap files (GPL-2.0, cut from the aircraft models), the 777 skin and the window outlines need an entry and a line in About | airframe job; talk with the owner (film 116, talk 133) |
| P09 | Old photo captions that no program reads are still in two data files | lead | being worked on | Take them out with the tested rule; that removes 40 of the 49 hits of the privacy check | gate and page job (phase3 8) |
| P10 | Page in Claude has no moving flaps and no sharp 777 skin | lead | being worked on | Decide: 2.1 MB more for the flaps. The owner was promised the finer aircraft there | airframe job; skin.md; wings.md (film 115, docs 60) |
| P11 | Page in Claude loads 9.3 MB before the first picture | lead | being worked on | Load close-up parts later. Slow phones need 40 to 60 s to the first aircraft | gate and page job; artifact.md (phase3 6, docs 114) |
| P12 | Frame time and pauses must be measured again after the merge | lead | being worked on | The old cause of the long pause, reading back the sky, is gone; nobody has measured since. Run the speed and jump tests | app job; gate and page job; end-to-end review; talk with the owner (phase3 9, talk 65) |
| P13 | New parts were never timed on a graphics chip or phone | lead | being worked on | City, lamps, close ground, aircraft detail, apron. No such device here; waits for the owner's try (O10), then set the quality steps | realism job; airframe job; fan job; lamps and dots job (film 123, docs 21, docs 30, docs 34, docs 43, docs 68, film 236) |
| P14 | Aircraft models are never freed from memory | lead | being worked on | 383 MB on a phone when every type has been seen, more with the new parts. Drop a model that has not been drawn for some time | end-to-end review; talk with the owner; integration.md (phase3 22, talk 76, docs 91) |
| P15 | After a lost graphics connection the page does not start again | lead | being worked on | It shows a message only, and this was never tested. Start again at the same view and time, as Hayward does | Hayward; phase6_page.md; gate and page job (hayward 49, phase3 32) |
| P16 | Folded main-gear braces of the 777 stick up through the wing roots | lead | being worked on | New. Fold them under the skin and add a test; not visible in the film | Hayward; phase3_video.md (hayward 1) |
| P17 | Airbus and 787 in flight: belly doors vanish, one looks into the hull | lead | being worked on | Keep the doors drawn on models without their own gear; one condition | San Francisco (sfo 23) |
| P18 | Gear of A320, A330, A350, C919 and 787 swings through closed doors | lead | being worked on | Build one gear file with a table per type, doors first, from San Francisco's 787 gear | San Francisco; gearmotion.js; parts comparison; shared list (sfo 24, hayward 73) |
| P19 | Wheels of the Airbus types and the 787 do not turn or steer | lead | being worked on | Comes with the new gear file | San Francisco; parts comparison; film build job; moving_parts.md (sfo 25, hayward 72, film 104, docs 44) |
| P20 | Fans of the 787, 747 and 767 do not turn | lead | being worked on | Switch on the prepared line for the 787, with the right direction | San Francisco; wheelspin.js; parts comparison; film build job (sfo 20, hayward 64, film 105) |
| P21 | Fans of the A350 and of A330s with Trent engines turn the wrong way | lead | being worked on | Mirrored blades and the other direction. Read the data sheet of the A350 engine first | shared votes; shared list; Hayward; talk with the owner (sfo 19, hayward 59, talk 50, talk 51) |
| P22 | Cockpit windows of the 737 and 787 are dark holes without glass | lead | being worked on | Take San Francisco's dark panes for the 737; switch on the 787 windows that are ready in our table. Belongs to the cockpits of P112, which were begun and stopped | San Francisco; flightdeck_close.js; flightdeck.md; parts comparison (sfo 26, sfo 27, hayward 94) |
| P23 | Black splinters round the cockpit windows of 777s of other airlines | cockpit team | being worked on | Waits for the merge of the new cockpit, which removes them | parts comparison (hayward 34) |
| P24 | At night on a lit stand the cockpit windows are black | cockpit team | being worked on | Repaired in the work copy of the cockpit on 23 Dec 03:55, saved in wip. Look again after the merge at a lit gate | cockpit job (film 202) |
| P25 | Measured window outlines of six types are promised but not published | lead | being worked on | The outlines are saved in wip/cockpit_study. Write data/flightdeck_panes.json and tell both sister projects how far our 777 windows differ from San Francisco's (5 to 8 cm) | cockpit job; shared votes; shared list (film 217, sfo 51, hayward 92, sfo 52) |
| P26 | Small bright dots along the belly of the A321 at night | lead | being worked on | Look again with the new shading; else limit the window light to the height of the windows | end-to-end review; talk with the owner; integration.md (phase3 13, talk 73, docs 88) |
| P27 | At night aircraft and bridges throw no shadow in the floodlight | lead | being worked on | Give each aircraft at least a soft contact shadow; look first whether the new shading helps | talk with the owner; app.md; markings.md; app job (talk 70, docs 97, docs 228, phase3 40) |
| P28 | Phones and medium quality still show a yellow box as push-back tractor | lead | being worked on | Round wheels and a better body for the simple one | realism job; talk with the owner (film 145, talk 34) |
| P29 | Stands 111 and 235 get neither bridge nor stairs | lead | being worked on | Treat such a stop as remote with stairs and bus, or correct the place of the bridge. About ten arrivals a day | end-to-end review; traffic base job; gates_time.md; gates.md (phase3 14, docs 127, docs 244) |
| P30 | Waiting aircraft: the card says only "Holding", without a reason | lead | being worked on | Say for example "Holding, no. 3 for departure" | end-to-end review; integration.md (phase3 15, docs 89) |
| P31 | A model and its paint carry no common layout number | lead | being worked on | Add one; if they differ, show plain white and a warning | shared list (hayward 106) |
| P32 | New light and shadows make the high quality step slower | lead | being worked on | 8 % on average, a third at Terminal 2, in software. Measure on a laptop, then decide | light.md; ripples job; realism job (docs 10, film 198) |
| P33 | New shadow maps were never seen on a phone, Safari or Firefox | lead | being worked on | Waits for the owner's try (O10) | ripples job (film 199) |
| P34 | Same day, same result was never proved in Safari | lead | being worked on | Build a short self-check into the page that compares the day; the owner's phone shows the answer | talk with the owner; app.md; design_review.md; design.md (talk 64, docs 177) |
| P35 | Building the city takes up to two minutes and can block the page for 0.7 s | lead | being worked on | Cut the work into smaller slices | realism job; surroundings.md (film 175, docs 22) |
| P36 | A page left in the background for a long time was never tested | lead | being worked on | Test clock and worker after a long pause | faststart.md (docs 107) |
| P37 | On a slow phone a tap may not select an aircraft | lead | being worked on | Use the time of the touch itself, not the time when the page gets round to it | Hayward; phase6_page.md (hayward 48) |
| P38 | Pinching on an iPhone may zoom the whole page | lead | being worked on | Stop Safari's own gesture on panels and labels | Hayward; phase6_page.md (hayward 47) |
| P39 | The page follows the window, not its own picture area | lead | being worked on | Watch the picture area itself and wait until its size is still | Hayward; phase6_page.md (hayward 50) |
| P40 | A followed aircraft can hide behind the card on a phone | lead | being worked on | Look whether it does; if so, aim lower by the covered part | Hayward; phase6_page.md (hayward 51) |
| P41 | Limit for single bright dots in the page | lead | being worked on | Promised to Hayward on 23 Dec. The film has one; in the page it costs time on phones, so try it on the higher quality steps first | Hayward; post.js; lamps and dots job (hayward 5, film 136) |
| P42 | Pilots look like shop dummies from 12 m | cockpit team | being worked on | Repaired in the work copy of the cockpit on 23 Dec 03:55, saved in wip. Look again after the merge from 12 m; closer than 8 m they still look like models | cockpit job (film 207) |
| P43 | Dusk and night of the cockpit were not drawn again | cockpit team | being worked on | After the merge: draw one lit gate at dusk and at night | cockpit job (film 210) |
| P44 | Low and medium quality keep the old cockpit windows | cockpit team | being worked on | Decide after the merge; up to 8 cm off the new outline | cockpit job (film 214) |
| P45 | Paint of other airlines is ragged at the tip of the new nose | cockpit team | being worked on | Draw the new nose joint for all airlines | cockpit job (film 215) |
| P46 | A350 lacks its black mask round the cockpit windows | lead | being worked on | Widen the outline by 10 cm and paint four airlines again | parts comparison (hayward 95) |
| P47 | Door outlines are broken on every aircraft but the China Eastern 777 | lead | being worked on | Draw whole outlines after the makers' sizes, then paint all textures again | parts comparison (hayward 97) |
| P48 | Titles on smaller jets are soft; livery pictures waste most of their space | lead | being worked on | Pack the pictures more tightly: 1.5 to 1.75 times as sharp at the same size. The memory limit stays | parts comparison; shared votes; talk with the owner; shared list (hayward 98, talk 85, docs 80, phase3 80) |
| P49 | Painted colours were tuned for the old daylight | lead | being worked on | Compare a few airlines with photographs in the new light | livery job; liveries_NORTH.md (phase3 138, docs 81) |
| P50 | Dark paint in full shade may turn nearly black | lead | being worked on | Look at a blue tail in the shade at noon and in the evening | San Francisco; result.md; OPEN_ITEMS.md (sfo 33) |
| P51 | Thin lines round the body at joints of the textures | lead | being worked on | 737, 787, A350 and the 777s of other airlines. Paint across the joint. The film aircraft has its own row (F160) | livery job; liveries_EAST.md (phase3 37, docs 78) |
| P52 | Faint pink tint beside the A320 and A350 windscreen with red tails | lead | being worked on | Nose and tail share texture pixels; change the painter | livery job; liveries.md (phase3 36, docs 82) |
| P53 | Most airlines have no mark on their wing tips | lead | being worked on | Only China Eastern has its swallow. Add Air China, Shenzhen, Spring, Juneyao, Korean, Asiana; the swallow is missing on the 737-700 | airframe job; liveries_NORTH.md; livery job; liveries_EAST.md (film 112, docs 76, phase3 78, docs 77) |
| P54 | 737 with gear up: dark hole and rows of white dots | lead | being worked on | Cause of the dots unknown; look at one wing from close by | airframe job (film 108) |
| P55 | Black spikes round the engine cone on the far 777 and on phones | lead | being worked on | Take the old core out of the far model too | airframe job; film build job (film 99) |
| P56 | Full flaps of the A320 family: our sources disagree | lead | being worked on | 35 or 40 degrees for the A320; 25, 33 or 36 for the A321. Find a maker's figure, then build the flap files again | highlift_table.js; shared list; Hayward; result.md (sfo 28, hayward 86, sfo 30, docs 63) |
| P57 | Slat angles of the A330 are not taken from the report | lead | being worked on | 20.6 and 24 degrees; change the table and build the file again | San Francisco; highlift_table.js (sfo 29) |
| P58 | No test for lamps off the skin, belly holes, fairings and tip discs | lead | being worked on | Turn tonight's four scripts into one test | San Francisco; test_engines.mjs (sfo 45) |
| P59 | Business jets are plain white copies | lead | being worked on | Give them palettes by lot, as Hayward does, and say so on the card | Hayward; parts comparison; liveries.js; liveries.md (hayward 102, docs 72) |
| P60 | One business jet carries a military type name | lead | being worked on | Change it to "Challenger 604" | end-to-end review (phase3 28) |
| P61 | Lamps of floodlight masts and bridges vanish at a distance | lead | being worked on | Draw them in both distance ranges, as the airfield lamps are | Hayward; phase3_video.md (hayward 9) |
| P62 | Page looks dull blue-grey around sunset in haze | lead | being worked on | Work on the haze value; strong yellow glow round 16:30 too | realism job (film 192) |
| P63 | Shaded concrete is still clearly blue by day | lead | being worked on | Work on the colour stage of the page | realism job (film 193) |
| P64 | New light was never looked at on low, medium and ultra quality | lead | being worked on | Pictures by day, at sunset and at night on each step; phones use low | end-to-end review; realism job (phase3 29, film 194) |
| P65 | Close apron is unseen at night and on lower quality | lead | being worked on | Run the scenes of the bridge test | realism job (film 162) |
| P66 | Baggage trains near a wide-body can vanish | lead | being worked on | Hide only the aircraft's own tractor | realism job (film 158) |
| P67 | Ground equipment appears and vanishes at once | lead | being worked on | Let it drive in and out | realism job (film 159) |
| P68 | No whole-day search for vehicles standing inside aircraft or bridges | lead | being worked on | Write the test on the new vehicles | end-to-end review (phase3 39) |
| P69 | Beyond 10 km the ground is plain and the city ends visibly from high up | lead | being worked on | Soft end or coarse houses farther out | realism job; surroundings.md (film 174, docs 18) |
| P70 | Masts stand beside the aircraft in several stand views | lead | being worked on | About 20 stands, and one mast across the wing at stand 230. Change the camera of those stands | review_visual_fix4.md; talk with the owner (docs 223, talk 151, docs 222) |
| P71 | Stored mast places must fit the changed stands and code | lead | being worked on | Check once after the merge; the page warns otherwise | gates.md (docs 256) |
| P72 | Pavement stops short of the taxi line at three places on the east apron | lead | being worked on | Up to 16.5 m; add the missing pavement to the airport data | simulator job; app job; traffic base job (phase3 44) |
| P73 | Snapshot button and key L jump back with no way to return | lead | being worked on | Remember the day and time and offer the way back | end-to-end review (phase3 20) |
| P74 | Tab "All" is cut off on a phone with doubled text | lead | being worked on | Small change of the layout | end-to-end review; integration.md; talk with the owner (phase3 23, talk 77, docs 92) |
| P75 | The list cannot be folded away on a tablet | lead | being worked on | Add a button | end-to-end review (phase3 24) |
| P76 | No way to type a time or step by minutes | lead | being worked on | Add a field, or buttons for 5 minutes | end-to-end review (phase3 25) |
| P77 | With the traffic switched off the page forgets the chosen time | lead | being worked on | Keep the time, or correct the text under the switch | end-to-end review (phase3 26) |
| P78 | Status text is cut on very narrow phones | lead | being worked on | Shorter text at 320 and 360 pixels | end-to-end review; app.md (phase3 27, docs 100) |
| P79 | Fonts are loaded from Google, which may fail in China or offline | lead | being worked on | Put the two free fonts into the project | core.md; relay_ui.md; arch.md; PLAN.md (docs 187, talk 78) |
| P80 | Assumed things are not marked in the 3-D picture itself | lead | being worked on | Proposal: a view that tints them. Legend and cards tell it today | relay_ui.md (docs 190) |
| P81 | Page in Claude was not walked through on a tablet, laptop or with keys only | lead | being worked on | Add these to the automatic check | end-to-end review (phase3 33) |
| P82 | Page in Claude waits up to 60 s for a day file that hangs | lead | being worked on | Take the stopgap out of the builder; the limit is then 8 s | gate and page job (phase3 144) |
| P83 | Project notes: lines for the cockpit and the shading file are missing | lead | being worked on | The rest was added on 23 Dec. Add the cockpit after its merge | CLAUDE.md; merge recipe; realism job; airframe job (docs 278, film 225) |
| P84 | App document says there are no runway lights and no moving flaps | lead | being worked on | Correct two paragraphs; the project notes still name the C919 as the next step | app job; app.md; CLAUDE.md (phase3 101, talk 71) |
| P85 | Pictures in the app document and two plots show older states | lead | being worked on | Make them again from the final scene | end-to-end review; integration.md; talk with the owner (phase3 102, docs 93, talk 72) |
| P86 | PLAN.md still says there is no app | lead | being worked on | Put today's state on top | PLAN.md (talk 144) |
| P87 | Comparison of the shared aircraft parts is out of date | lead | being worked on | Our parts are published now. Name file, commit and use of each, with the numbers of fan, tips and gear | parts comparison; parts list; San Francisco; talk with the owner (hayward 109, sfo 50, talk 52, film 234) |
| P88 | Tell San Francisco about cracks, ridge and dent of its cockpit nose | lead | being worked on | Write it in the votes: 12 open edges at the border of the cut, ridge and dent, and sunlight that falls through the skin into the cockpit (shadow step of 60 cm). Our copy has the cure | San Francisco; cockpit job (sfo 55, film 233) |
| P89 | Three model faults reported to San Francisco are still open there | lead | being worked on | Repeat it in the votes they read: white cockpit panes of the A330, open 737 windows, stripes on the inner wing | requests_to_sfo3d.md; San Francisco (docs 85, talk 158, sfo 56) |
| P90 | A pinch turns the view by accident | lead | being worked on | Count a twist only after 7 degrees | Hayward; phase6_page.md (hayward 52) |
| P91 | Limit of a cockpit check was raised to make it pass | cockpit team | being worked on | Done in the work copy: the limit is 2 % now. Close this row after the merge | cockpit job (film 219) |
| P92 | Coloured wedges inside the engine lips of several types | lead | being worked on | Look at airlines with coloured engines | San Francisco; result.md; OPEN_ITEMS.md (sfo 34) |
| P93 | Light streaks on the outer face of the 737 winglets | lead | being worked on | Look at the 737-700 and -800 | San Francisco; result.md; OPEN_ITEMS.md (sfo 35) |
| P95 | Red lamp shines through the 737 cockpit window | lead | being worked on | The lamps were rewritten since; one picture shows whether it is gone | livery job (phase3 35) |
| P96 | Walls in the elevator slit shine white on other airlines | lead | being worked on | A dark material in the model cures all | realism job (film 96) |
| P97 | Intake of the A330 shows light and dark triangles | lead | being worked on | Comes from the model; the new model with round cowls may cure it (F33) | film build job (film 106) |
| P98 | Light triangle on the outer wing of the A320 family | lead | being worked on | Belongs to the texture of the model; paint over it | airframe job (film 114) |
| P99 | Change from the coarse to the fine fan was never watched | lead | being worked on | Fly up to an engine in the page | fan job (film 60) |
| P100 | Close-up detail on other airlines' 777s and medium quality is unseen | lead | being worked on | Look at one of each | realism job (film 241) |
| P101 | Far 777 with the new order of the gear doors was not looked at | lead | being worked on | One picture from the page | airframe job (film 242) |
| P102 | Paired nose and wing lamps use the spacing of the 777 on all types | lead | being worked on | Spacing by type | lamps and dots job (film 130) |
| P103 | Tyre smoke is drawn only near the camera | lead | being worked on | Draw it in both distance ranges; look at a landing with a long lens | Hayward; phase3_video.md (hayward 10) |
| P104 | Taxiways at night may look too bright | lead | being worked on | Lower the stand-in glow, real lamps exist now | review_visual_fix4.md; markings.md (docs 227) |
| P105 | Aircraft lamps in mist, rain and on a phone are unseen | lead | being worked on | Draw three pictures | lamps and dots job (film 132) |
| P106 | Snow weather and flying through a low cloud were never looked at | lead | being worked on | Draw both once | end-to-end review (phase3 30) |
| P107 | Button hint still says "Back to the recorded instant" | lead | being worked on | New text is ready | end-to-end review (phase3 21) |
| P108 | Six old files still lie in the page in Claude | lead | being worked on | Remove them with the next update | talk with the owner (talk 168) |
| P109 | Tell the owner that our aircraft parts are ready for the other projects | lead | being worked on | Published on 23 Dec (commit f2bb14d0). Say it in the next report; the cockpit follows | talk with the owner (talk 54) |
| P110 | Six findings of the end-to-end review were left open | lead | being worked on | Each has its own row here: P26, P30, P14, P74, P85, L09. Close this row with the last of them | integration.md (docs 96) |
| P111 | Tell San Francisco: 737 main wheels vanish with the gear up | lead | being worked on | Write it in the votes. The other faults of this note were told on 23 Dec | airframe job (film 232) |
| P112 | Real cockpits for the A320 family, 737, A330 and A350 | cockpit team | being worked on | Begun on 23 Dec at 03:56, stopped by the pause ten minutes later. Outlines and tools are saved in wip/cockpit_study. Each type needs its own numbers for the far windows; our A330 nose is up to 26 cm too wide at the side windows | talk with the owner; shared list; cockpit job; shared votes (talk 55, film 216, hayward 93) |
| P113 | Limit for sharp paint was never reached in a test | lead | being worked on | Many airlines close together on a phone: look whether sharp pictures come and go or flash | end-to-end review (hunt 6) |

## Later

All of these wait for the next version of the page; some also for the next rebuild of the stored traffic days.

| No. | What | Owner | State | Next step | Source |
|---|---|---|---|---|---|
| L01 | C919 and C909 have no model of their own | lead | being worked on | About 6 % of the traffic flies as an A320 in disguise, all of it C919; no C909 is in the stored days. Build own models from public sizes; titles and wheelbase follow | livery job; traffic base job; CLAUDE.md; talk with the owner (phase3 3, talk 86, docs 70, docs 162) |
| L03 | A320neo and A321neo wear the smaller engine housing of the older type | lead | being worked on | Build a new housing and give it a place in the textures; a fifth of all movements | San Francisco; result.md; OPEN_ITEMS.md (sfo 22) |
| L04 | Wing and engine places in the type table differ from the models | lead | being worked on | Up to 2.9 m, the 787 engine 1 m too far in. A change makes all stored days invalid, so it waits for the next rebuild of the days | simulator job; end-to-end review; day_suite.md; movement.md (phase3 72, docs 123, docs 157, film 100, hayward 65) |
| L05 | Flaps travel in 12 seconds, the shared list says 45 | lead | being worked on | Waits for the next rebuild of the stored days | shared list; shared votes (sfo 31, hayward 82) |
| L06 | Only China Eastern's 777 has the sharp close-range paint | lead | being worked on | Choose the next types after the denser packing | realism job; skin.md; parts comparison (film 97, docs 56, hayward 117) |
| L07 | A380 textures may be under a non-commercial licence | lead | being worked on | Check that the file is not in our pages, ask San Francisco; no A380 flies here | source lists (docs 273) |
| L08 | Departures that arrive first at the runway are overtaken | lead | being worked on | About one in eight waits 3 to 6 minutes. Change the order in the scheduler, then build the days again | end-to-end review; talk with the owner; integration.md (phase3 16, talk 74) |
| L09 | Every departure of a type takes off with the same roll and speed | lead | being worked on | Small spread by weight; needs new day files | end-to-end review; talk with the owner; integration.md (phase3 17, talk 75, docs 90) |
| L10 | Parked aircraft change all at once at 04:00 | lead | being worked on | The plan can take over the evening before; the page does not use it yet | app job; app.md; design.md; talk with the owner (phase3 18, docs 98, docs 169, talk 96) |
| L11 | Today's live traffic takes 3 to 7 seconds to appear | lead | being worked on | Up to 19 s on a slow processor. Idea: prepared files for coming days; the lead decides | fast start job; faststart.md (phase3 19, docs 103, docs 104) |
| L12 | Arriving aircraft may stand up to ten minutes on a taxiway | lead | being worked on | Give arrivals a limit as departures have | simulator job; schedule.md (phase3 47, docs 139) |
| L13 | Wide-bodies of some stands taxi too close past parked aircraft | lead | being worked on | Let them take the known other way, 20 m longer. No contact on the recorded days | simulator job; scheduler job; schedule.md; movement.md (phase3 46, docs 136, docs 137, docs 138, talk 169) |
| L14 | Five pairs of neighbouring stands are too close in the map data | lead | being worked on | Worst 2.7 m at 224 and 225. Needs better stand positions than the map gives | simulator job; day_suite.md; talk with the owner (phase3 42, docs 117, talk 90) |
| L15 | Nine corner pairs of stands are missing in the neighbour lists | lead | being worked on | The tests count them only, by decision of the lead. Adding them to the stand data is still asked for | simulator job; day_suite.md; talk with the owner (phase3 43, docs 118, talk 92) |
| L16 | Night parking: four combined stands are missing, too many aircraft stay | lead | being worked on | Place 216E, 220E, 281E and 413E in the stand data; one to four flights are lost on some days | traffic base job; talk with the owner; plan.md (phase3 41, talk 87, docs 144, docs 145) |
| L17 | Outer wheels leave the drawn pavement at some junctions | lead | being worked on | At most 2 m at six places; fit the outlines again | simulator job; end-to-end review; day_suite.md; talk with the owner (phase3 45, docs 119, talk 91, docs 154) |
| L18 | Airport notices after 2 November are not known | lead | being worked on | The December summary should be public now; fetch it monthly or say it on live days | sources_sim.md; PLAN.md; source lists; plan.md (talk 97, docs 152) |
| L19 | Ground vehicles do not give way to taxiing aircraft | lead | being worked on | Let them wait for a passing aircraft. Stairs and bus should also leave before the push begins | traffic base job; gates_time.md (phase3 38, docs 128, docs 131) |
| L20 | Rain, snow and thunderstorms are not drawn | lead | being worked on | A package of its own with wet concrete. The page says so | end-to-end review; app.md; core.md (phase3 31, docs 99, docs 198) |
| L21 | Ten-day test always ends red: 34 known failures in four rows | lead | being worked on | Move the agreed ones to the known list with their numbers, so that a new fault is seen | simulator job; end-to-end review; day_suite.md; airframe job (phase3 61, docs 116, film 223) |
| L22 | Filter for sensitive map features has no automatic test | lead | being worked on | Write one; new data came in: city, lamps, ground | law.md (talk 123) |
| L23 | Several data files name no licence | lead | being worked on | Write the licence in. Mast places and bridge times come from OpenStreetMap | end-to-end review; source lists (phase3 143, docs 271) |
| L24 | Licence terms of the sources must be read again before a release | lead | being worked on | Read them once more; last read in November, several providers changed theirs | law.md; adsb.md; PLAN.md (talk 141) |
| L25 | Published files were never searched for personal names as a whole | lead | being worked on | One systematic search; photo credits stay | end-to-end review (phase3 141) |
| L26 | Inputs of the day plan cannot be rebuilt from scratch any more | lead | being worked on | One schedule file is gone; the rows are saved and pinned. Before a plan number changes, build a way to carry them over | traffic base job; plan.md; talk with the owner (phase3 93, docs 146, talk 119) |
| L27 | Local reference downloads were lost with the old machine | lead | being worked on | Fetch radar, photographs and standards again before an airport tool is run | talk with the owner (talk 118) |
| L28 | Quotes from the airport document cover most of one section | lead | being worked on | Shorten them to our own words | verify_research.md; sources_sim.md (talk 142) |
| L29 | Winglet tops of the 737-700 are 5 cm too high | lead | being worked on | Waits for the next rebuild of the stored days | San Francisco; fit.js (sfo 32) |
| L30 | Livery painter does not know the new rules for wings and engines | lead | being worked on | Add them before a lengthened type is painted; none is painted today | airframe job; parts comparison (film 117, hayward 69) |
| L31 | A321neo wears the doors of the older A321 | lead | being worked on | New door places in model and paint; titles cross a door today | livery job; liveries_NORTH.md (phase3 79, docs 79) |
| L32 | EVA Air 787-10 has no painted livery | lead | being worked on | Two movements in five days. Paint it with the new 787 | livery job; liveries.md; parts comparison; talk with the owner (phase3 81, docs 71, hayward 104, talk 84) |
| L33 | Six liveries were transferred from another type without a photograph | lead | being worked on | Look again for photographs; the card says so | livery job; end-to-end review; liveries.md; talk with the owner (phase3 82, docs 73, talk 83) |
| L34 | One side of several liveries was never seen on a photograph | lead | being worked on | Look again for photographs | livery job; liveries_EAST.md (phase3 83, docs 74) |
| L35 | Air Macau colours are only approximate | lead | being worked on | The newest usable photograph is from 2023; look for a better one | livery job; liveries_SOUTH.md (phase3 140, docs 75) |
| L36 | Korean Air A321neo may still fly in the older scheme | lead | being worked on | Count photographs | livery job (phase3 84) |
| L37 | Evidence for Shanghai Airlines Airbuses in China Eastern colours is thin | lead | being worked on | Look for a second source; the card says so | livery job (phase3 139) |
| L38 | All Juneyao 787-9s wear the same picture on the rear body | lead | being worked on | Paint the most frequent ones; the real pictures differ from aircraft to aircraft | livery job (phase3 85) |
| L39 | Small known differences remain in many liveries | lead | being worked on | Repair them with the next painting: title places, alliance marks, type names; the list is in the livery documents | liveries_EAST.md (docs 286) |
| L40 | Air China A350: wing root lighter than the belly from below | lead | being worked on | Match the two colours | livery job (phase3 87) |
| L41 | Far tail fins of a few airlines look too pale or too violet | lead | being worked on | Correct the mean colour of four airlines | end-to-end review (phase3 88) |
| L42 | Stripes on noses widen because only height is measured | lead | being worked on | Measure along the skin, as San Francisco does | parts comparison (hayward 100) |
| L43 | Titles of all airlines as one small sheet of distances | lead | being worked on | Next step of the shared list; after the denser packing | parts comparison; shared list (hayward 101) |
| L44 | One painter for both airliner projects | lead | being worked on | Our painter is the base; folders and switches in one settings file | parts comparison; shared list (hayward 105) |
| L45 | Share of older A320 and A321 with sharklets is a guess | lead | being worked on | Count more photographs per airline | airframe job; wings.md; parts comparison (film 110, docs 61, hayward 67) |
| L46 | Simulator reckons with narrower wings than are drawn | lead | being worked on | Up to 0.85 m a side on older A320s. Run the distance tests with the wider wing | airframe job; wings.md (film 111, docs 62) |
| L47 | Wing tips of the C919 and 737 MAX rest on few photographs | lead | being worked on | Look for drawings or more photographs | wings.md (docs 64) |
| L48 | Flaps and slats of other types are plain shells | lead | being worked on | Add tracks and gaps between the panels; repair the light strip on the A330 and A350 | airframe job (film 113) |
| L49 | Flaps of the 777-200 and some rarer types do not move | lead | being worked on | Cut the wings of the types that fly most; few or none of them fly here | moving_parts.md; parts comparison (docs 45, hayward 84) |
| L50 | Slot of the 777 wing after landing was not measured again | lead | being worked on | Run the measurement once | airframe job (film 122) |
| L51 | 777s of other airlines lost the line of the rear cowl joint | lead | being worked on | Draw the joint in the plain paint too | airframe job (film 98) |
| L52 | Cowl joints of the GE90: our reading and San Francisco's differ | lead | being worked on | Lay both readings on one photograph and take one pair | engines_777_787.md; shared list (sfo 40) |
| L54 | Single pixels of the inside shine through the nose skin | cockpit team | being worked on | 9 pixels in nine views; look on a real graphics chip | cockpit job (film 211) |
| L55 | Strobes stay off while an aircraft taxies across a runway | lead | being worked on | Read the Chinese rule first | Hayward; phase3_video.md (hayward 31) |
| L56 | Other types keep their tail clear by type sizes, not by the model | lead | being worked on | Measure the lowest tail point of each model | Hayward; phase2_run.md; shared_aircraft_parts.md (hayward 41) |
| L57 | Simulator tilts five wide-body types too far at take-off | lead | being worked on | Page and film limit the angle; correct the simulator with the next rebuild of the days | app job (phase3 56) |
| L58 | Business jets are a scaled regional jet | lead | being worked on | Take Hayward's models when they are reviewed | Hayward; phase3_fleet_design.md; parts comparison (hayward 103) |
| L59 | No measured numbers for the gear legs of the A320 family, A330 and A350 | lead | being worked on | Look for sourced sizes; needed for moving legs. Also unknown: whether the trucks of the A330, A350 and 787 hang nose up or down, and where the doors of the A320 hinge | San Francisco; result.md; gearmotion.js (sfo 42) |
| L60 | Agree with San Francisco on one shared file for the drawn gear | lead | being worked on | Ask when our gear file is started | parts comparison; shared list (hayward 74) |
| L61 | Turning direction of the other fans must be marked as assumed | lead | being worked on | Add a column with the source | shared list (hayward 60) |
| L62 | Translation between our names and the shared state of an aircraft | lead | being worked on | New small file with a test, after Hayward's example | Hayward; shared list (hayward 108) |
| L63 | Split the file of moving parts into finding, motion and wheels | lead | being worked on | Do it when a sister project takes the file over | parts comparison (hayward 113) |
| L64 | Switches per group in the 777's close-up detail | lead | being worked on | Find pieces by shape, not by counts of triangles | parts comparison; shared list (hayward 114) |
| L65 | Tyre smoke as a file of its own | lead | being worked on | Move it, with a test that the same instant gives the same smoke | parts comparison (hayward 115) |
| L66 | Shape of the 777's skin stands as numbers in three files | lead | being worked on | Write it once; needed before a second skin | parts comparison (hayward 116) |
| L67 | Pure functions of the model loader sit in a browser file | lead | being worked on | Move them into a file of their own | parts comparison (hayward 118) |
| L68 | Folder of the models as an argument in our tools | lead | being worked on | Small change, so that the sisters can draw their models | parts comparison (hayward 120) |
| L69 | Take-offs come about two minutes earlier than planned | lead | being worked on | Change one number in the plan; needs new day files | scheduler job; schedule.md (phase3 48, docs 140) |
| L70 | Tight double bends make wide-bodies almost stop | lead | being worked on | Draw a wider line for long aircraft near one junction | simulator job; movement.md (phase3 50, docs 291) |
| L71 | Taxi routes swing left and right at some places | lead | being worked on | New. 43 times in three hours; compare with the painted line first | Hayward; phase2_run.md (hayward 43) |
| L72 | Named holding points for push-backs are missing in the taxi map | lead | being worked on | Add them to the taxi map | traffic base job; movement.md (phase3 52, docs 155) |
| L73 | Chinese wake classes may apply at Hongqiao; rules were not read in the original | lead | being worked on | Find the documents and compare; two are blocked from here | simulator job; schedule.md; movement.md (phase3 55, docs 142, docs 143) |
| L74 | Steering rate, turn rate and climb angles have no source | lead | being worked on | Look for a manual or a paper | simulator job; end-to-end review; day_suite.md; movement.md (phase3 71, docs 125, docs 163) |
| L75 | Airport document update of 26 November was never looked at | lead | being worked on | Read it once; it moved the wind indicators | PLAN.md; aip.md (talk 98) |
| L76 | Map data are of 14 November and the airport is still being edited | lead | being worked on | One look before the end of phase 6 | geo.md; PLAN.md (talk 174) |
| L77 | Landing limit in fog rests on an assumption | lead | being worked on | Read the approach charts or keep it marked | sources_sim.md (talk 102) |
| L78 | A few real identities may belong to Pudong flights | lead | being worked on | Say so in the local version; the public page shows none | observed_elsewhere.md (talk 104) |
| L79 | Path for real flight reports was never tried with a real answer | lead | being worked on | One single test request, on purpose | relay_ui.md (docs 193) |
| L80 | Thresholds for switching lights are still American values | lead | being worked on | Find Chinese values; today they are marked as placeholders | core.md; state.js (docs 185) |
| L81 | Rules for the red runway status lights are simplified | lead | being worked on | Look for the real rules | lights.md (docs 29) |
| L82 | A background worker that falls silent is not tried again | lead | being worked on | Noticed after 20 s only; start it again | fast start job; faststart.md (phase3 73, docs 106) |
| L83 | Building the taxi router is the longest single task at the start | lead | being worked on | Do it in steps | fast start job; faststart.md (phase3 74, docs 105) |
| L84 | Gate engine can hold single pictures for up to 68 ms | lead | being worked on | Goal was 30 ms. The lead accepted it on fast machines; on a slow processor it is up to 254 ms, so measure on a phone | gate and page job; gates_time.md; talk with the owner (phase3 75, docs 126, talk 67) |
| L85 | Equipment overlaps for a few pictures when a neighbour arrives | lead | being worked on | Hide it until its new place is found | gates_time.md (docs 129) |
| L86 | Bridges that must move aside are settled in one pass only | lead | being worked on | Test more than three cases | gates_time.md (docs 297) |
| L87 | People move in ten fixed steps and a few poses | lead | being worked on | More steps for close views | realism job (film 155) |
| L88 | Docking displays and lamp masts keep simple shapes | lead | being worked on | Build better shapes. Make and place at Hongqiao are unknown; a mast head near the camera is black at night | realism job; gates.md (film 150, docs 247, docs 255) |
| L89 | Service level under the Terminal 2 glass is a flat wall | lead | being worked on | Draw dark openings with vehicles, as on photographs | realism job (film 160) |
| L90 | No vehicles drive on the service road at the terminal | lead | being worked on | After the road itself is drawn (F87) | realism job (film 161) |
| L91 | Baggage tractor and carts are missing at wide-body stands | lead | being worked on | Find a free place for them | gates.md (docs 69) |
| L92 | Stairs, bus and service vehicles have no sourced sizes | lead | being worked on | Look for makers' data | gates.md (docs 260) |
| L93 | Make of the jet bridges at Hongqiao is unknown | lead | being worked on | Look for a tender or a photograph of the plate | gates_time.md; gate_system.js (docs 132) |
| L94 | Two bridge pivots are moved by the program instead of the data | lead | being worked on | Confirm or correct them in the stand data | gates.md (docs 245) |
| L95 | Rules for second bridges use an old cabin place | lead | being worked on | Run them again; stand 250 may get its second bridge | gates.md (docs 251) |
| L96 | Heights of the departure level are guesses | lead | being worked on | Look for a section drawing; today they come from one photograph | gates.md (docs 246) |
| L97 | Fixed links at Terminal 2 have one level instead of two | lead | being worked on | Build the second level | gates.md (docs 249) |
| L98 | Terminal 1 ends about 70 m too early in the south | lead | being worked on | Trace it again on the radar picture | buildings.md (docs 214) |
| L99 | Control tower head is one block instead of two levels | lead | being worked on | Build it after the one photograph | review_visual.md; buildings.md (docs 216) |
| L100 | Most building heights are rules or rest on one measurement | lead | being worked on | Look for a better source | buildings.md; standards_refs.md; airport.md (docs 218, talk 106) |
| L101 | Two tools for wall heights still use a wrong radar offset | lead | being worked on | Correct it, run them again and compare; five of 25 walls may change | qa_data.md; standards_refs.md (talk 105) |
| L102 | Six stands of the airport document are missing in the scene | lead | being worked on | Look for their places; one line without a number is a candidate | stands.md (talk 108) |
| L103 | Size classes of 16 stands may be wrong | lead | being worked on | Look at more satellite dates | stands.md; reverify_data.md (talk 109) |
| L104 | No marking at Hongqiao was ever checked on a photograph | lead | being worked on | Own photographs of the owner would help (O09) | standards_refs.md; markings.md (talk 111, docs 232) |
| L105 | Holding points have no names from a source | lead | being worked on | Find a chart whose values may be used | airport.md (talk 112) |
| L106 | Several kinds of airfield signs are not drawn | lead | being worked on | Add them by the standard; 85 signs found no clear place | markings.md (docs 231) |
| L107 | Thirteen stands have no painted number on the ground | lead | being worked on | Find a free place | markings.md (docs 293) |
| L108 | No wind socks on the airfield | lead | being worked on | Draw them at assumed places | aip.md; sources_sim.md (talk 99) |
| L109 | Glide-path and localizer antennas are missing | lead | being worked on | Draw them; four places are in the data | airport.md; sha_airport.js (talk 100) |
| L110 | Sideways place of the approach slope lights is a guess | lead | being worked on | Look for a source | build_airport.py; overlay.py (docs 267) |
| L111 | Lamp strengths and beam widths were written from memory | lead | being worked on | Check them against the standard | film build job; source lists (film 180, docs 23) |
| L112 | Works area north of the inner runway is known but not drawn | lead | being worked on | Draw barriers and marks; the notices end in January | sources_sim.md (talk 172) |
| L113 | Seven stands at Terminal 1 and the business apron have no floodlight mast near them | lead | being worked on | The price of the clear tower view, for four of them. The lead chooses: a small mast, lights on the front, or as it is; and corrects the reason in the project notes | talk with the owner; review_visual_fix4.md; gates.md; integration.md (talk 149, docs 225, docs 254, docs 226) |
| L114 | Four numberless positions on the apron are never used | lead | being worked on | Give them a route or take them out | traffic base job (phase3 92) |
| L115 | Concrete aprons and slab sizes are a rule, not a fact | lead | being worked on | Compare with photographs | core.md (docs 182) |
| L116 | The whole airport is flat | lead | being worked on | Build a ground with heights; the runway really varies by 0.7 m | core.md (docs 179) |
| L118 | Tyre sizes and gear widths of the rubber marks come from memory | lead | being worked on | Check against the makers' manuals | film build job; ground_close.md (film 239, docs 35) |
| L119 | City cars cross through each other and vanish at road ends | lead | being worked on | Stop at lights; let them leave in side roads | realism job; surroundings.md (film 173, docs 16) |
| L120 | Street lamps have light but no posts | lead | being worked on | Draw simple posts | surroundings.md (docs 17) |
| L121 | Houses and terminals do not shade each other exactly | lead | being worked on | Better rule or real shadows on the higher quality steps | realism job; surroundings.md (film 176, docs 15) |
| L122 | Wet ground does not mirror lamps, aircraft or buildings | lead | being worked on | Do it with the rain package (L20) | lights.md; ground_close.md (docs 28, docs 299) |
| L123 | Hot air shimmer is drawn in films only | lead | being worked on | Try it on the high quality step of the page | light.md (docs 8) |
| L124 | Old sky model and old far haze are still in the code | lead | being worked on | Move the small parts still used, remove the rest | realism job; light.md (film 195, docs 9) |
| L125 | Glass rooms still mix the old sky colours | lead | being worked on | Change two shaders to the new sky light | realism job (film 163) |
| L126 | Second weather decoder is not checked against the archive | lead | being worked on | Compare it with the 69,000 stored reports, or use one decoder | relay_ui.md (docs 189) |
| L129 | Ground texture is made in the first seconds: small hitch possible | lead | being worked on | Measure on a phone | film build job (film 238) |
| L130 | No test for the six-minute limit on taxi stops | lead | being worked on | Add the row | simulator job (phase3 63) |
| L131 | Test outlines miss up to 1 m behind the wing | lead | being worked on | Correct the outline | simulator job (phase3 65) |
| L132 | Days with other taxiway closures were never tested | lead | being worked on | Write one scripted day | scheduler job; schedule.md (phase3 59, docs 141) |
| L133 | No observed summer day or day with a direction change at a busy hour | lead | being worked on | Find a weather archive that can be reached from here | app job (phase3 58) |
| L134 | Picture tests may start before all ground equipment is drawn | lead | being worked on | Wait for it, as the film recorder does | gate and page job (phase3 76) |
| L135 | Traffic check can fail by chance on a busy machine | lead | being worked on | Use the time of the drawn picture | film build job (film 222) |
| L136 | Shot checker knows no vehicles, bridges, trees or houses | lead | being worked on | Teach it these things; today a still is the only proof | film build job (film 37) |
| L137 | No check counts bank, yaw and speed faults of the film aircraft | lead | being worked on | Add four counts; zero faults today | Hayward; render.mjs (hayward 44) |
| L138 | Screen readers, contrast and touch sizes were never measured | lead | being worked on | Measure once on all sizes | end-to-end review (phase3 34) |
| L139 | Chart values and standard clauses were not compared with the originals | lead | being worked on | Compare them where the original can be opened; some need a login | end-to-end review (phase3 142) |
| L140 | Eleven older documents make the whole-folder privacy check fail | lead | being worked on | Give the tool a fixed list of these files | traffic base job (phase3 97) |
| L141 | Weather snapshot must not be rebuilt: its source is lost | lead | being worked on | Put a guard into the tool | traffic base job; plan.md (phase3 94, docs 147) |
| L142 | American brand table is still loaded | lead | being worked on | Take it out; saves download size and privacy hits | core.md (docs 186) |
| L143 | Skin picture needs the same tool versions to be made again | lead | being worked on | Write the versions down and run the check once | realism job; skin.md (film 248, docs 58) |
| L144 | Film guide misses the light stage, shot options and needs of the title tools | lead | being worked on | Sub-frames and fast clocks were added on 23 Dec; the rest is still missing | realism job; lamps and dots job; merge recipe; film build job (film 44, film 45) |
| L145 | Plots of plan, movement and day test are older than the code | lead | being worked on | Draw them again; the script of the three plan plots is lost and must be written anew | traffic base job; simulator job; end-to-end review; plan.md (phase3 103, docs 150, docs 161) |
| L146 | Wing fences of Shenzhen's older A320: are they red? | lead | being worked on | One look | liveries_NORTH.md (docs 287) |
| L147 | Photo tool asks for picture sizes that small originals do not have | lead | being worked on | Ask for 960 pixels when the original is narrower | livery job (phase3 89) |
| L151 | The 777-9 wears the engine of the 777-300ER | lead | being worked on | Give it its own engine size; the type does not fly on our days | airframe job (film 101) |
| L152 | Longer 777 types with the new engine were never looked at | lead | being worked on | One picture each; none flies on our days | parts comparison (hayward 90) |
| L153 | Aircraft doors that open at the bridge | lead | being worked on | Idea only; no project has it | parts comparison (hayward 123) |
| L154 | Wheels in the maker's sizes for the closest camera | lead | being worked on | Only useful after the new gear file | shared list; shared_aircraft_parts.md (hayward 75) |
| L155 | Notes still call the truck tilt a number without a source | lead | being worked on | The accident report is known now; write it beside the number | shared list (hayward 80) |
| L156 | One small function pulls in all aircraft types | lead | being worked on | Wait for the next rebuild of the days, then move it | parts comparison (hayward 119) |
| L157 | Tell San Francisco about bright dots along edges in the older page | lead | being worked on | One line in the votes | San Francisco; moving_parts.md (sfo 57) |
| L158 | Nose wheel stands 3.8 degrees off at stand 313 | lead | being worked on | Correct the painted line or the stand direction; they differ there | simulator job (phase3 51) |
| L159 | Rule that the runway end must be passed before the next roll is missing | lead | being worked on | Add the rule to the scheduler; one test pair misses it by 1.4 s today | simulator job (phase3 54) |
| L160 | Parked position takes its height from the nose | lead | being worked on | Change it only if a sloping ground is ever used | traffic base job (phase3 57) |
| L161 | Wing tips pass over grass on push-backs at 21 stands | lead | being worked on | Real pushes may do this too; compare with photographs | movement.md (docs 156) |
| L162 | Painted letters use a system font | lead | being worked on | Draw the letter shapes of the standard | markings.md (docs 233) |
| L163 | Edge lines follow simple taxiway widths | lead | being worked on | Use the real rounded corners | markings.md (docs 234) |
| L164 | A strip north of Terminal 2 stays grass although it is paved | lead | being worked on | Add it to the paved area | buildings.md (docs 238) |
| L165 | Rear of stand 101 lies partly on unpaved ground | lead | being worked on | Extend the concrete | buildings.md (docs 239) |
| L166 | Wall height of Terminal 2 in the gate code does not match | lead | being worked on | Correct the number; no effect today | integration.md; buildings.md (docs 257) |
| L167 | Bank edges were not matched to the new water colour | lead | being worked on | Match the colour; cosmetic only | integration.md (docs 259) |
| L168 | Workaround for the edge of the satellite picture is still in use | lead | being worked on | Fade the picture itself at its edge | buildings.md (docs 242) |
| L170 | High and small low clouds as San Francisco draws them | lead | being worked on | Decide whether it is worth a rewrite for our renderer | San Francisco; cirrus.js (sfo 41) |
| L171 | Body-swing test can hide a swing at some turns | lead | being worked on | Named limit; tighten when that code changes | simulator job (phase3 145) |
| L172 | Ten-day test takes longer than its four minutes on a busy machine | lead | being worked on | Time it once on a free machine | simulator job; end-to-end review (phase3 66) |
| L173 | Test of 18 more days was not repeated after the last change | lead | being worked on | Run it once | schedule.md (docs 290) |
| L174 | Last-resort rule for passing distances was never exercised | lead | being worked on | Write one scripted case | scheduler job (phase3 60) |
| L175 | One block of the route statistics has no tool that makes it | lead | being worked on | Write the tool or mark the block | traffic base job (phase3 95) |
| L176 | Research note points to a lost file of hand checks | lead | being worked on | Correct three lines | traffic base job (phase3 96) |
| L177 | Three measurement files do not name the tool that made them | lead | being worked on | Add the note or measure again | source lists (docs 272) |
| L178 | Reference point in the flight data tool waits for the official value | lead | being worked on | Replace it | globe_scan.py (docs 268) |
| L179 | Cathay Pacific news page was cited but not opened again | lead | being worked on | Open it once | source lists (docs 274) |
| L180 | PLAN.md names the stands that are missing in the airport document | lead | being worked on | Replace the names by a count | qa_data.md; reverify_data.md (talk 143) |
| L181 | Rule "no data collection inside China" is not written down for helpers | lead | being worked on | Short file with the rule | law.md; PLAN.md (talk 139) |
| L182 | Core document: old exposure numbers need a pointer to the new ones | lead | being worked on | One line; it also still says that runway lights are missing | realism job (film 228) |
| L183 | Lamp document does not know the new brightness law | lead | being worked on | Add the paragraph | realism job (film 229) |
| L184 | Design document: an option that was never built, missing position fields | lead | being worked on | Correct four lines and one table | gate and page job; traffic base job; simulator job (phase3 99, phase3 100) |
| L185 | Buildings document says that roads run under water | lead | being worked on | Correct the text; bridges are raised now, except on phones | end-to-end review (phase3 104) |
| L186 | 25 named pictures of Phase 2 are older than the scene | lead | being worked on | Make them again from the final scene | integration.md (docs 263) |
| L187 | Pictures and numbers of the moving-parts and skin documents show an older 777 | lead | being worked on | New pictures; correct the places of the cowl joints | moving_parts.md; skin.md (docs 49, docs 301, docs 302) |
| L188 | Two notes in the light code say that slope lights are not drawn | lead | being worked on | Correct the notes, remove the unused controller | state.js; controller.js (docs 265) |
| L189 | Notes in the flap code name a file that does not exist | lead | being worked on | Correct the header | highlift.js (talk 180) |
| L190 | Long titles are cut off on the photograph sheet | lead | being worked on | Break the long titles into two lines; cosmetic only | reverify_research.md; qa_data.md (talk 114) |
| L191 | Holding an arrow key to move through time gives only 1 or 2 pictures a second | lead | being worked on | Measured in software. Try it on a real device (O10), then decide | gate and page job (hunt 7) |
| L192 | On phones and medium quality shadows start 0.6 to 1.35 m behind the thing that throws them | lead | being worked on | Wheels in their bays, probes and wipers throw no shadow on what is close behind. Cured on the high steps. Try a smaller distance there too | cockpit job, report of 23 Dec 03:55; light.md (hunt 8) |
| L193 | Check display still says that the runway mode is not modelled | lead | being worked on | Correct three texts; seen only with the display for testers | own check (hunt 9) |

## Left out, with the reason

State of all: left out. Owner of all: lead, who can take any of them back in.

| No. | What | Reason | Source |
|---|---|---|---|
| X01 | The film aircraft carries no registration and no flight number | Rule of the project: no real identity in public files; the flight is simulated. The owner was not asked in so many words: say it when the film is sent | skin.md; talk with the owner (docs 59, talk 164) |
| X02 | Numbers of the 777 that were read off photographs: fan, pylon, bays, doors, gear times, flight deck | No maker's drawing or manual is public; all are marked as assumed | fan job; airframe job; film build job; cockpit job (film 59, film 80, film 103, film 218, film 252, film 253, docs 42) |
| X03 | Haze of the film day is an estimate at the clean end | Nobody measured that day; the reasons are written down | realism job; light.md (film 191, docs 7) |
| X04 | Straw-coloured grass may be too dry for 10 November | No picture of the day exists; it follows the satellite picture of October | realism job (film 172) |
| X05 | No lighter wheel tracks on the runway | The satellite shows a dark middle | film build job (film 186) |
| X06 | Runway shoulders end in soil without drains | No source shows drains | film build job; ground_close.md (film 237, docs 33) |
| X07 | Film shows one jet bridge at stand 267, not two | The gate data give a 777 one bridge there; no label claims two | film build job (film 240) |
| X08 | Eight black pictures at the end of the film | Wanted: the sun goes out before the end card | film build job (film 35) |
| X09 | Fades between shots were never looked at | No shot of the film uses them | film build job (film 30) |
| X10 | Grade "dusk" and upright picture sizes were never drawn | No shot of the film uses them | film build job (film 39) |
| X11 | A changed app does not make the recorder draw a shot again | Known limit; the final render uses a frozen copy | film build job (film 38) |
| X12 | Camera fixed to the belly must bank with the aircraft | Our flight has no bank in these shots | San Francisco; OPEN_ITEMS.md (sfo 103) |
| X13 | Change captions without drawing the film again | Not needed: our pictures carry no words, titles are laid over them afterwards | Hayward; phase3_video.md (hayward 19) |
| X14 | Learn from the music of Hayward's films | They have none | Hayward; phase3_video.md (hayward 39) |
| X15 | Light falls through slots into the shadow of the wing | Our slots are real openings; the only shot with the whole shadow is more than 400 m away (reason of a reader, see F162) | Hayward; phase3_models.md (hayward 37) |
| X16 | Room drawn in the shader behind the 777's windows | Replaced by the built flight deck | parts comparison (hayward 96) |
| X17 | San Francisco's 777 file is not taken over | Our gear, bays, flaps and exhaust are better close by, and our detail is written for the old file | parts comparison; airframe job (hayward 124, film 235) |
| X18 | Fuel mast, spinner spiral and window seams of the 787 | Come along by themselves with the new model (F32) | San Francisco (sfo 115) |
| X19 | 777-300 and 777-200: pulled triangles, flaps, trucks, fin edge | These types are not in our traffic (reason of a reader, see F162) | San Francisco (sfo 100, sfo 101) |
| X21 | Round engines for 757, 767, 747 and regional jets | No 757, 767 or 747 is in our stored days. The regional jet does show: 20 movements of business jets in five days wear its shape; they wait for Hayward's models (L58) (reason of a reader, see F162) | San Francisco (sfo 102) |
| X22 | Older design stays on three aircraft types of All Nippon | The 787-8, 787-9 and 777 of that airline are in none of the day plans | livery job (phase3 91) |
| X23 | 777 body wider than the drawing behind the nose | Door and jet bridges are fitted to that width; San Francisco leaves it for the same reason (reason of a reader, see F162) | San Francisco; flightdeck.md (sfo 104) |
| X24 | Rear axle of the 777's main gear does not steer | Real, but hardly visible in any view (reason of a reader, see F162) | parts comparison (hayward 127) |
| X25 | Parked aircraft let their elevators hang | Made for light aircraft with cables (reason of a reader, see F162) | Hayward; phase3_models.md (hayward 38) |
| X26 | Hayward's real interiors for all airliners | 30,000 triangles for each aircraft; only the hero gets a built flight deck | parts comparison (hayward 125) |
| X27 | Livery textures of 4096 pixels | 89 MB of graphics memory each; a sheet of distances is sharper and smaller | parts comparison (hayward 126) |
| X28 | Second forms and old schemes of some airlines are not painted | The painters chose the more frequent or current scheme | liveries_EAST.md (docs 83) |
| X29 | Chinese brush titles are only near to the real handwriting | No free font comes nearer | liveries.md; livery job (docs 84, phase3 86) |
| X30 | Runway-time goal of 50 s is missed by many landings | The lead reports it and does not tune it: harder braking would be an assumption without evidence | traffic base job; end-to-end review; simulator job; talk with the owner (phase3 62, talk 89, docs 120, docs 153) |
| X31 | Sideways slip of main wheels on push-backs has no goal in the tests | Accepted limit, described in the day test; the film shot has its own row (F59) | end-to-end review; simulator job; day_suite.md (phase3 64, docs 121) |
| X32 | 5 km between landings is used without checking its two conditions | A larger distance needs a source and new timetables; the document says it plainly | end-to-end review; schedule.md (phase3 68, docs 134) |
| X33 | Departures already taxiing at a direction change keep the old end | Accepted: at most one a change, and the last old take-off comes before the first new one | scheduler job; schedule.md; talk with the owner (phase3 69, docs 135, talk 170) |
| X34 | Turn times of the local 12 November are too long | The shape of that day's data; a wider tolerance cost more elsewhere | traffic base job; talk with the owner; plan.md (phase3 70, talk 88) |
| X35 | Deciding a whole day takes 4 to 6 s instead of 0.3 s | Solved another way: stored days and a background worker. The wait on live days has its own row (L11) | simulator job; scheduler job; talk with the owner; schedule.md (phase3 67, talk 68, docs 133) |
| X36 | Tiny steps in the motion that nobody can see | Not visible: centimetres | traffic base job; scheduler job (phase3 146) |
| X37 | Aircraft on stands 235 and 236 can come within 5.2 m | It is the distance of the stands as drawn; only on the local 12 November | talk with the owner; day_suite.md (talk 171, docs 122) |
| X38 | No turns after take-off and no broken-off landings | No published direction; the lead decided against go-arounds | traffic base job; end-to-end review; movement.md (phase3 53, docs 158) |
| X39 | Towing of aircraft between stands | Long stays use remote stands instead | design.md (docs 168) |
| X40 | Push-backs to named holding points | Only short facts may be taken from the airport document | gates.md (docs 248) |
| X41 | Three goals of the day test were changed from the design | Decisions of the lead of 21 December, named in the test | day_suite.md (docs 289) |
| X42 | Weather of four test days is invented | The archive cannot be reached from here; marked as test | day_suite.md (docs 124) |
| X43 | Runway direction may flip differently from reality in light wind | No open record of the runway in use exists; both rules are built in | sources_sim.md; verify_research.md (talk 101) |
| X44 | Collect real identities or traffic for more days | Default told to the owner: no daily scan of 3.5 GB. Can be turned back | design.md; observed_elsewhere.md; sources_sim.md (docs 166, talk 103) |
| X45 | Flight numbers on days when a flight was not observed stay off | Default told to the owner; the switch exists | plan.md; talk with the owner (docs 151, talk 147) |
| X46 | Result of the 28-hour live recording of November | The data were lost with the old machine; the scan of three days shows the same: no coverage (reason of a reader, see F162). Still to be written into PLAN.md (P86) | PLAN.md (talk 121) |
| X47 | Paid live feed or another airport for observed traffic | The owner chose the simulated Hongqiao | PLAN.md; adsb.md (talk 148) |
| X48 | No radio and no voice in the app | Owner: real audio only, and no lawful source exists | PLAN.md; law.md; talk with the owner (talk 129) |
| X49 | Everything on the page in English only | Default since 14 November; a Chinese page would bring the map rules of China closer | PLAN.md (talk 146) |
| X50 | Whole lists of the airport document stay in the history of the repository | Owner decision: no rewriting of the history | PLAN.md (talk 145) |
| X51 | Airport document values come from an unofficial copy | Owner decision: short facts only, labelled | source lists (docs 275) |
| X52 | Privacy check: accepted hits in old inherited files | Public since the fork: captions, type names, fleet lists. New text is checked alone each time | talk with the owner; CLAUDE.md; plan.md (talk 179, docs 277, docs 149) |
| X53 | Privacy check has known blind spots | Text in pictures and split values; the tool was closed by decision | plan.md (docs 296) |
| X54 | Phones show no city and no raised road bridges | Decided to save time and memory on phones; water covers some roads there | surroundings.md; core.md; end-to-end review (docs 284, docs 181, docs 240) |
| X55 | Land cover is of 2021 and the ground picture is one day | No newer free source at this sharpness | surroundings.md (docs 20) |
| X56 | Heights of road decks, fence and most houses are assumed | No source shows them; marked as assumed | realism job; surroundings.md (film 177, docs 19) |
| X57 | No lamp of the airfield is surveyed, some kinds are left out | No public source; pattern by rule, marked as assumed | film build job; lights.md (film 179, docs 26, docs 25) |
| X58 | Most jet bridge positions are assumed | No open picture is sharp enough; 12 are seen on radar, the legend says so | stands.md (talk 110) |
| X59 | Four taxiway lines may be 5 to 13 m off the pavement | Not measurable on the open pictures; kept with a flag | geo.md; airport.md (talk 113) |
| X60 | Orange and white tower and the role of two south-west towers | Its place is unknown; seen on two photographs only | standards_refs.md; PLAN.md; buildings.md (talk 107, docs 217) |
| X61 | Number posts of remote stands stand on grass | Allowed by the standard; two other variants were worse | integration.md (docs 252) |
| X62 | Push-back tractor and lit cabin windows are our own inventions | No source for Hongqiao; labelled | app.md; gates.md (docs 300) |
| X63 | A mast enters the tower view on very wide screens | Judged minor by the lead; from 3.4 : 1 on | talk with the owner; review_visual_fix4.md (talk 150, docs 224) |
| X64 | Paint at the edge of grass is not cut off | Not needed any more: no equipment area lies off the pavement | review_visual_fix1.md; buildings.md (docs 235) |
| X65 | Relay cannot replay recordings and has no route lookup | The simulator uses stored days instead | relay_ui.md (docs 194) |
| X66 | Weather text is hidden in the clock on mid-size screens | Nothing is lost, the panel repeats it | relay_ui.md (docs 195) |
| X67 | The published page does not update itself | Property of the host | artifact.md (docs 115) |
| X68 | Comparing two devices needs the same amount of decided traffic | Named limit; the count stands beside the code | app.md (docs 292) |
| X69 | Labels that name the wrong runway end | Ours come from the simulator itself, nothing is guessed (reason of a reader, see F162) | Hayward; phase2_run.md (hayward 45) |
| X70 | San Francisco's own ground: terrain, roads, bridge, lines, number boxes, road traffic | Measured for another airport; ours follows the Chinese standard and has its own cars | San Francisco; 95_fix_round.md (sfo 109, sfo 110, sfo 111) |
| X71 | San Francisco's own light, smoke, film renderer and lens repairs | Ours are built differently and do not have these faults | San Francisco; result.md (sfo 105, sfo 106, sfo 107, sfo 108, sfo 112, sfo 114) |
| X72 | Paint of an American airline | Not flown here | San Francisco; result.md (sfo 113) |

## Done

State of all: done. "Where" says where it can be seen.

| No. | What | Where | Source |
|---|---|---|---|
| D01 | Shots with their own number of sub-frames get it; every sub-frame has its own place in the pixel | js/film/film.js, commit 163b2770. The shots still have to be looked at (F28, F27) | lamps and dots job; merge recipe; talk with the owner (film 1, film 4, talk 12, talk 13) |
| D02 | Work of the night is saved in the public repository | Commits f2bb14d0, 163b2770, 9ef871fb, 9e90cff4 on the branch; our commit is named in the shared votes. Cockpit, tail and last shadow repair follow | talk with the owner; realism job; merge recipe; integration.md (talk 25, film 46, docs 2, docs 282, sfo 99, hayward 57, sfo 49) |
| D03 | Fin, rudder and tailplane of the 777 moved to the maker's outline; three dischargers on its edge | Joined copy, js/aircraft/stretch.js TAIL_77W; its test passes at 03:50 UTC, fin within 7 cm. To be published: F08 | talk with the owner; fin.mjs; San Francisco; own check (talk 48, sfo 62, sfo 63, sfo 11) |
| D04 | Dark slit under the 787's flap closed | js/aircraft/highlift.js, commit f2bb14d0; flap test 122 of 122 | San Francisco; talk with the owner (sfo 61, talk 49) |
| D05 | New engine fan of the 777: blades, spinner, comma, casing, true size | js/aircraft/fan_ge90.js, detail_fan.js, commit f2bb14d0; test_rig.mjs | judge's notes; airframe job; fan job; talk with the owner (film 50, film 51, talk 8, sfo 81, sfo 82, hayward 56, hayward 121, film 231, docs 52) |
| D06 | Before and after picture of the engine blades sent to the owner | Talk of 23 Dec 00:01 | judge's notes; lead's notes; talk with the owner (film 255, talk 9) |
| D07 | Engine housing of the 777: true size and place, round lip, closed joint, clean pylon line | js/aircraft/detail_engine.js, stretch.js, commit f2bb14d0; test_rig.mjs | judge's notes; film build job; fan job; airframe job (film 49, film 61, film 62, sfo 80, hayward 58) |
| D08 | Cameras of the two engine shots follow the engine to its new place | tools/film/shots.json, commit f2bb14d0. Framing: F149 | merge recipe; airframe job; fan job; talk with the owner (film 14, talk 17, docs 48) |
| D09 | Landing gear of the 777: doors in the right order, hinge at the keel, folding braces, bays with frames, no spikes | js/aircraft/rig.js, detail_gear.js; test_rig.mjs: no leg touches a door at 19 positions. Rest: F20, F21, F53, P16 | judge's notes; talk with the owner; San Francisco; 85_gear.md (film 73, film 74, film 75, talk 58, sfo 64, sfo 65, sfo 66, sfo 67, sfo 70, sfo 71, hayward 76, hayward 77) |
| D10 | Trucks hang 13 degrees and get level at touchdown, the body settles on its legs, tyres on the ground | js/aircraft/rig.js; test_rig.mjs. The tail stays 0.74 m or more above the runway | San Francisco; result.md; Hayward; phase2_run.md (sfo 68, sfo 69, sfo 97, hayward 40) |
| D11 | Ground spoilers up in 1.5 seconds | js/sim/traj.js | shared votes (sfo 75, hayward 81) |
| D12 | Flaps, slats and support fairings of the 777 move, flaps with the right angles and a narrow slot | js/aircraft/rig.js, detail_wing.js; test_rig.mjs. Not right yet: angle of the slats (F22), places of the fairings (F23) | moving_parts.md; San Francisco; OPEN_ITEMS.md; parts comparison (docs 50, sfo 72, sfo 73, sfo 74, hayward 87, film 77) |
| D13 | Flaps, slats and spoilers of seven other airliner models move | js/aircraft/highlift*.js, data/highlift, docs/phase4/wings.md; test_flaps.mjs | airframe job; merge recipe; talk with the owner; app.md (film 76, talk 56, docs 51, phase3 135, sfo 76, hayward 83) |
| D14 | Wing tips with real thickness for the A320 family, C919 and 737 MAX; sharklets on many older A320s | js/aircraft/model.js; test_tips.mjs | talk with the owner; liveries_EAST.md; livery job; San Francisco (talk 57, docs 65, phase3 77, sfo 79, hayward 66) |
| D15 | Wings of lengthened types stay in one piece | js/aircraft/stretch.js; test_wing_stretch.mjs, 18 types, run again on 23 Dec 04:07. Also the four long types that were in the left-out table (X20) | San Francisco; Hayward; shared list; parts comparison (sfo 77, hayward 68, phase3 130, phase3 90) |
| D16 | 737: no leg through the wing, wheels and doors right in flight | js/aircraft/stretch.js, rig.js; test_rig.mjs | airframe job; parts comparison (film 109, hayward 78) |
| D17 | Leading edge at the wing root of the 777 is round, lamps in it | js/aircraft/detail_wing.js | realism job; San Francisco (film 88, sfo 83) |
| D18 | Small parts of the 777: dischargers, fillet at the fin, red lamps on the skin | js/aircraft/detail_small.js | airframe job; parts comparison; shared list; San Francisco (film 63, hayward 88, sfo 86) |
| D19 | Close paint of the China Eastern 777: doors, joints, vents, whole emblem, no dark arrows on the belly | js/live/skin.js, docs/phase4/skin.md; test_skin.mjs and test_skin_shape.mjs pass with the limit 4.6 on the belly | airframe job; realism job; merge recipe; talk with the owner (film 64, film 65, talk 42, talk 30, film 120, talk 31, hayward 36) |
| D20 | Faults of the 777 airframe found in the comparison of the three projects | js/aircraft/detail_*.js, commit f2bb14d0; all aircraft tests pass | talk with the owner (talk 46) |
| D21 | Ridge, dent and radome of the new 777 nose repaired | Cockpit work copy, second critic; comes with F07 | cockpit job (film 208) |
| D22 | No coloured wing tips on 787 and 777, no stripes on the inner wing, dark noses of 737 and 787 | tools/liveries, js/shaders/aircraft_real.js | San Francisco; AIRCRAFT_COMPONENTS.md; shared votes (sfo 78, sfo 84, sfo 87) |
| D23 | Old 787: no painted pylon between the fan blades; fans turn at the speed of their engine | Measured on the old 787 file; js/aircraft/rig.js. The new file must be tested again (F161) | San Francisco; OPEN_ITEMS.md (sfo 85, sfo 98) |
| D24 | Wheels and fans are found by their shape | js/aircraft/rig.js | shared list; parts comparison; shared votes (hayward 71) |
| D25 | No light dots at the wing roots, no dark patches of closed doors | Measured on the near 777 and seen in d02_gear | Hayward; phase3_video.md; phase3_models.md (hayward 3, hayward 35) |
| D26 | Aircraft lamps: small core and falling glow instead of white discs, seen from far, nose lamps with the landing lamps | js/env/lighting/lamp_glare.js, js/shaders/sprites.js, commit f2bb14d0 | lamps and dots job; realism job; talk with the owner; San Francisco (film 124, talk 41, sfo 96, hayward 28, hayward 29, hayward 11, hayward 30, film 250) |
| D27 | First repair of the shadow ripples on fuselage and wing | js/shaders/occlusion.js, js/renderer.js, commit f2bb14d0; last repair: F09 | ripples job; realism job (film 70, film 251) |
| D28 | New sky, haze, shadows and brightness from one model of the air | js/atmosphere.js, docs/phase5/light.md | talk with the owner; film build job; realism job; ground_close.md (talk 44, film 185, docs 12, docs 13, docs 221, docs 241, hayward 23) |
| D29 | Reading back the light of the sky no longer stops the page | js/atmosphere.js, light.md section 3. Pauses to be measured again: P12 | app.md; gates_time.md; gate and page job; app job (docs 101, phase3 137) |
| D30 | Shadows and sky belong to the picture that is drawn, not to the one before | js/renderer.js, light.md section 3 | San Francisco; engine.js (sfo 89, sfo 90) |
| D31 | White dots on bright edges, walking ghosts and short car motion in the film | js/film/post.js, js/world/gse_turn.js, js/live/surroundings.js. Rest: F107, F101 | lamps and dots job; realism job; talk with the owner; Hayward (film 134, talk 39, hayward 4, film 137, talk 40, film 138, talk 36) |
| D32 | Runway, approach and taxiway lights: 6,620 lamps | js/live/airfield_lights.js, docs/phase5/lights.md | PLAN.md; talk with the owner; app.md; core.md (talk 153, docs 31, docs 184, docs 236, phase3 134, hayward 6, hayward 8, film 230) |
| D33 | Houses, trees, streets and cars round the airport, raised road bridges | js/world/surroundings*.js, docs/phase5/surroundings.md; marked as assumed | talk with the owner; judge's notes; film build job; core.md (talk 45, film 164, film 165, docs 180, docs 183, docs 237, phase3 136, talk 178) |
| D34 | New push-back tractor, crew, vehicles and bridge heads from close by | js/world/gse_*.js, docs/phase2/gates.md | judge's notes; film build job; talk with the owner; gates.md (film 143, talk 43, docs 250, docs 261, sfo 95) |
| D35 | Ground from close by, rubber drawn once, sharp runway paint | js/shaders/ground_close.js, js/live/markings.js, docs/phase5/ground_close.md | film build job; ground_close.md; core.md; review_visual.md (film 184, docs 38, docs 196, docs 199, sfo 88, hayward 27) |
| D36 | Shot list: final cameras joined, sun lines fit the day, own brightness and options for a shot | tools/film/shots.json, js/film/film.js; own calculation of the reader, 1 cm | film build job; judge's notes; own check; fan job (film 7, film 9, film 12, film 13) |
| D37 | Film wishes of the owner: bold angles and zooms, gear seen folding, real weather and sun, no voice | tools/film/shots.json: 35 shots in 100 s, d02_gear 5 s long | talk with the owner (talk 5, talk 7, talk 165, talk 21) |
| D38 | Recorder and assembly: true time in every sub-frame, no leftovers at cuts, same picture each time, checks for black and missing pictures, first picture right | js/film/film.js, js/scene.js, tools/film/assemble.py, README. Still to add: F110, F152 | film build job; realism job; lamps and dots job; merge recipe (film 43, film 142, film 141, hayward 7, hayward 12, hayward 13, hayward 20, sfo 91, sfo 92, sfo 93) |
| D39 | Titles are readable, every sentence of the end card is true, hits of the music fall on touchdown and lift-off | tools/film/assemble.py, cues.json, shots.json. Rest: F41, F42, F150 | film build job; Hayward; phase3_video.md (film 29, hayward 14, hayward 18, film 28) |
| D41 | Film aircraft and traffic: no side slip while taxiing, no turning on the spot, no jerks before a stop | Measured on the film day; js/sim/traj.js, test_day.mjs. The push-back still slides (F59) | Hayward; phase2_run.md; render.mjs; San Francisco (hayward 42, sfo 94, phase3 115, talk 94, phase3 116, phase3 114, hayward 46) |
| D42 | Repairs of the end-to-end review are in the scene and in the page | Commit a629fb17, docs/phase3/integration.md; page in Claude version 3 | talk with the owner; end-to-end review (talk 24, phase3 129) |
| D43 | Node tests and 24 of 24 traffic page checks pass on the joined state (the day test has known failures) | check_glsl.mjs also covers lamps and soft shadows; message of commit f2bb14d0. Day test: L21 | merge recipe; lamps and dots job; ripples job; traffic base job (docs 280, docs 266, talk 32, film 118, phase3 108) |
| D44 | Dead shader code, unused values and old arguments removed | Commit 163b2770 | realism job; merge recipe; moving_parts.md; lamps and dots job (film 119, docs 47, talk 37, film 133, film 196, film 197) |
| D45 | Notes on the new film parts, the lamps and the free texture unit | CLAUDE.md, docs/phase5/light.md, tools/film/README.md, commit 163b2770. Rest: P83, L144 | merge recipe; light.md; talk with the owner; ripples job (docs 11, talk 38, film 226, film 227) |
| D46 | Privacy checks: this commit, liveries, flap files, research report, no foreign photographs, no program packages | tools/sim/audit_identity.py; messages of the commits. Runs again before each commit | film build job; airframe job; traffic base job; livery job (film 47, phase3 2, phase3 133, talk 116, film 249, film 48, talk 161, docs 173, docs 174) |
| D47 | Backup of the local flight data sent to the owner | Talk of 21 Dec 22:31 | traffic base job; talk with the owner (phase3 109, talk 120) |
| D48 | Answers and faults told to the sister projects; shared list signed by all three | docs/shared_parts/VOTES.md of 23 Dec 03:39 and 03:45; LIST.md is the same file on all three branches | talk with the owner; shared list; parts comparison; Hayward (talk 47, hayward 110, hayward 111, hayward 62, sfo 47, sfo 48, sfo 53, sfo 54, sfo 58, talk 159) |
| D49 | App with moving traffic, cards, time bar, own weather relay, and the version in Claude | js/live, sha_live_server.py, commit 4c56c64e; test_relay.py | talk with the owner; relay_ui.md; arch.md; adsb.md (talk 79, talk 80, talk 81, docs 192, docs 295, talk 160) |
| D50 | 25 airlines painted after photographs, right fallback colours | data/liveries, docs/phase4/liveries.md | talk with the owner; livery job (talk 82, phase3 131, phase3 132, phase3 124) |
| D51 | Stands, bridges, markings, signs, buildings and masts | js/live/gate_system.js, caac_*.js, data/sha_*.json, reviews of phase 2 | talk with the owner; review_visual.md; review_visual_fix1.md; review_visual_fix2.md (talk 154, talk 155, docs 200, docs 202, docs 204, docs 205, docs 206, docs 208, docs 210, docs 211, docs 262, docs 253, talk 95) |
| D52 | Apron, glass, aircraft and surroundings at night | js/shaders/objects.js, ground.js; reviews of phase 2 | review_visual.md; review_visual_fix1.md; review_visual_fix2.md; review_visual_fix3.md (docs 201, docs 203, docs 207, docs 209, talk 152) |
| D53 | No aircraft taxies over drawn water at the north end | js/world/ground.js, commit a629fb17; test_buildings3d | talk with the owner; end-to-end review (talk 175, docs 298) |
| D54 | Page on phones: jumps without freeze, tapping a stand, panels, tower view, notes that contradicted themselves, start texts | js/live, live.css, docs/phase3/app.md and artifact.md | talk with the owner; relay_ui.md; review_visual.md; buildings.md (talk 66, talk 69, talk 176, talk 177, docs 191, docs 212, docs 243, phase3 121, phase3 122, phase3 123, phase3 127, phase3 128, phase3 110, hayward 53, hayward 55) |
| D55 | Simulator: rules, night closure, fog, crossings, steering, waiting behind the line | js/sim, docs/phase3/schedule.md and day_suite.md. The scheduler stops an aircraft with the nose tip behind the line (sched.js line 330) | talk with the owner; traffic base job; movement.md; simulator job (talk 93, phase3 49, docs 159, phase3 111, phase3 112, phase3 113, docs 170, docs 171, docs 172, docs 175, docs 176, docs 197) |
| D56 | Stored days, gate times and plan inputs are current | build_days.mjs --check, build_gate_times.mjs --check | traffic base job; gate and page job; simulator job; end-to-end review (phase3 105, phase3 106, phase3 107) |
| D57 | Data of the first phases repaired; weather reports read correctly | docs/phase1/qa_data.md, js/env/wx/metar_zsss.js | arch.md; sources_sim.md; qa_data.md; core.md (talk 115, talk 117, docs 294) |
| D58 | Documents of the traffic phase brought up to date | docs/phase3/design.md, app.md, CLAUDE.md | simulator job; end-to-end review; gate and page job; traffic base job (phase3 119, phase3 120, phase3 125, phase3 126) |
| D59 | Decisions of the lead that are in force and were told to the owner | Own simulator; real published numbers of Hong Kong and Taipei flights on their own date; three test goals. All can be turned back | scheduler job; app job; design.md (phase3 117, phase3 118, docs 164, docs 165) |
| D60 | Decisions of the owner that are in force | docs/PLAN.md section 6a, CLAUDE.md: simulated Hongqiao, origin, open data only, no account, identities stay local, other projects untouched, sources named | PLAN.md; talk with the owner (talk 124, talk 125, talk 126, talk 127, talk 128, talk 130, talk 131, talk 132, talk 134) |
