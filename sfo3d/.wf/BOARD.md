# Who does what (kept by the main session; newest state 23 Dec 2026 02:57Z)

The owner's words, 22:23Z and 22:24Z: "There are so many SFO jobs right now. Please keep an eye on them on a regular basis and make sure they coordinate, talk to each other, and do not do wasted work." and "Do durable work and final rendering once all fixes are in".

**Rules that follow**
1. **No full film render anywhere** until all lanes are merged, reviewed and the scene is frozen. The main session starts both renders (take-off, then arrival) with `farm.mjs`; no lane starts one.
2. A lane makes only the pictures that prove its own change. No picture of a scene that is about to change, unless the picture decides something.
3. A model file (`b77w.sfom`, `b788.sfom`) and the United textures are built once more, after the merge, from the merged Python. A lane does not rebuild textures because another lane moved something.
4. Each part has one owner (table). Found a fault in another lane's part? One line in your result.md, no fix of your own.
5. Work ends up in the repository as code, table, test or note. Nothing that matters stays only in a scratch folder.

| Lane | Branch | Owns | State |
|---|---|---|---|
| Airplanes joined | `wf/app-fixes` | wing cut for flaps, wing tips, registrations, beacons, test page | last pictures from the film cameras |
| Wing tips | `wf/scene-effects` (rule for stretched types, 737-700 height: ade2cdf4), `wf/app-fixes` (787 and 777 tips, bare metal), Hongqiao (A320 family sharklets, 737 MAX split tips with thickness) | see left | first two finished and tested on 18 types; Hongqiao's are taken over when pushed, not built here |
| Engines | `wf/engines` | engines of 777 and 787, the 777's fin, fairings under the wing, wing root's front | finished (55 of 55 checks); last film pictures being added |
| Landing gear | `wf/gear` | legs, trucks, doors, wells, belly; **also the flap angles from the NASA report** (done, 51e61c5b) | finished (`gear_review/result.md`) |
| Cockpits | `wf/cockpit` | noses, glass, flight decks of 787, 777; open windows of the 737-800 | checks |
| Neighbours' engines | `wf/neighbours` | cowls and fans of all other airliners; 777-300 wing root (done) | finished (`neighbour_review/result.md`) |
| Ground markings | `wf/ground-fixes` | taxiway lines, pavement edges, stand lines | finished and checked, in `wf/scene`; leftovers in `95_fix_round.md` |
| Take-off film | `wf/takeoff-v2` | renderer, shot list, music, titles | last piece of the preview, then waits |
| United paint | `wf/ua-globe` | Globe livery of N2639U, tail globe, small marks | finished |
| Bridge, traffic, smoke | `wf/scene-effects` | those three | finished; the 787 merged there is already in `wf/app-fixes` |
| Arrival film | `wf/arrival` | shot list, music, titles | finished, waits; its render is started by the main session |
| Merge | `wf/scene` | joins every lane, builds the models and the United textures once | running since 23:33Z, joined and checked for lost work, now paint and pictures; later small commits of the lanes are added at the end |
| Small visible fixes | `wf/small-visual` | red boxes at the hold lines, slab joints, service road, push-back tug (`96_small_fixes.md`, lane A) | running in the cloud since 23 Dec 02:57Z |
| Far roads | `wf/small-terrain` | the two failing terrain checks (`96_small_fixes.md`, lane B) | running since 23 Dec 02:57Z |
| Review, renders | session branch | everything after the merge | waits |

**Shared with Hongqiao and Hayward:** list agreed (`docs/shared_parts/`). Their engine generator, tips and wheels are taken as they are, not built again here.
