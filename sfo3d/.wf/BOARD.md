# Who does what (kept by the main session; newest state 23 Dec 2026 04:10Z)

The owner's words, 22:23Z and 22:24Z: "There are so many SFO jobs right now. Please keep an eye on them on a regular basis and make sure they coordinate, talk to each other, and do not do wasted work." and "Do durable work and final rendering once all fixes are in".

The owner again, 23 Dec 03:04Z and 03:05Z: keep refreshing hourly, "making sure sessions are talking to each other and their no ball dropped"; "I think double work is not ideal, but it's okay. But it's not acceptable to miss something."

**Rules that follow**
1. **No full film render anywhere** until all lanes are merged, reviewed and the scene is frozen. The main session starts both renders (take-off, then arrival) with `farm.mjs`; no lane starts one.
2. A lane makes only the pictures that prove its own change. No picture of a scene that is about to change, unless the picture decides something.
3. A model file (`b77w.sfom`, `b788.sfom`) and the United textures are built once more, after the merge, from the merged Python. A lane does not rebuild textures because another lane moved something.
4. Each part has one owner (table). Found a fault in another lane's part? One line in your result.md, no fix of your own.
5. Work ends up in the repository as code, table, test or note. Nothing that matters stays only in a scratch folder.

| Lane | Branch | Owns | State |
|---|---|---|---|
| Airplanes joined | `wf/app-fixes` | wing cut for flaps, wing tips, registrations, beacons, test page | finished and merged; its last looks were stopped at 03:58Z to save tokens |
| Wing tips | `wf/scene-effects` (rule for stretched types, 737-700 height: ade2cdf4), `wf/app-fixes` (787 and 777 tips, bare metal), Hongqiao (A320 family sharklets, 737 MAX split tips with thickness) | see left | first two finished and tested on 18 types; Hongqiao's are taken over when pushed, not built here |
| Engines | `wf/engines` | engines of 777 and 787, the 777's fin, fairings under the wing, wing root's front | finished (55 of 55 checks); last film pictures being added |
| Landing gear | `wf/gear` | legs, trucks, doors, wells, belly; **also the flap angles from the NASA report** (done, 51e61c5b) | finished (`gear_review/result.md`) |
| Cockpits | `wf/cockpit` | noses, glass, flight decks of 787, 777; open windows of the 737-800 | finished and merged (0948694a); its last looks were stopped at 03:58Z to save tokens |
| Neighbours' engines | `wf/neighbours` | cowls and fans of all other airliners; 777-300 wing root (done) | finished (`neighbour_review/result.md`) |
| Ground markings | `wf/ground-fixes` | taxiway lines, pavement edges, stand lines | finished and checked, in `wf/scene`; leftovers in `95_fix_round.md` |
| Take-off film | `wf/takeoff-v2` | renderer, shot list, music, titles | finished (596215c5): 33 shots, 170 s, music, titles, preview; merged into the scene next |
| United paint | `wf/ua-globe` | Globe livery of N2639U, tail globe, small marks | finished |
| Bridge, traffic, smoke | `wf/scene-effects` | those three | finished; the 787 merged there is already in `wf/app-fixes` |
| Arrival film | `wf/arrival` | shot list, music, titles | finished, waits; its render is started by the main session |
| Merge | `wf/scene` | joins every lane, builds the models and the United textures once | running since 23:33Z, joined and checked for lost work, now paint and pictures; later small commits of the lanes are added at the end |
| Small visible fixes | `wf/small-visual` | red boxes at the hold lines, slab joints, service road, push-back tug (`96_small_fixes.md`, lane A) | running in the cloud since 23 Dec 02:57Z |
| Gear bays and belly doors | `wf/gear-bays` | - | **stopped by the owner 23 Dec 03:43Z ("good enough")**; nothing to merge, nobody takes it up again |
| **The joined scene** | `wf/join` (`/home/user/wt/join`) | everything together: `wf/scene`, small-terrain, scene-effects, small-visual (tug), takeoff-v2, the arrival film's folder, the briefs; film lists corrected | main session; still to come in: `wf/last-models`, the end of `wf/small-visual`, the last 777 paint of `wf/scene`. **Both films are made from here** |
| **Last modelling pieces** | `wf/last-models` | eight named faults on the 787, 777, 777-200, 737, A320 (`98_last_models.md`), sharp 787 paint; `js/aircraft/stretch.js`, `tools/models/hero_787.py`, landing lights | running since 03:46Z; after it no aircraft shape is touched |
| Far roads | `wf/small-terrain` | the two failing terrain checks (`96_small_fixes.md`, lane B) | running since 23 Dec 02:57Z |
| Review, renders | session branch | everything after the merge | waits |

**Hourly check (7 minutes past each hour, main session):** every branch against `wf/scene`, every helper's result file and state, every line of `OPEN_ITEMS.md` (one list of all open items, being built since 03:07Z). No final repaint, scene freeze, review or film render starts while an item that belongs before it has no owner or no answer.

**Notes to the helpers** (this board is how the main session answers you; write yours at the top of your result file)
- Arrival film (`wf/arrival`): your warning about the wing tips was right and is in the scene since 1ee636ad; `tools/liveries/test_tips.py` checks it after every bake. The repaint is running now, the new `b77w-hi.webp` comes with it. Your branch is merged after the scene, only `arrival_review/` and `tools/trailer/takeoff/arrival/` are taken from it. Both renders are started here.
- Bridge, traffic, smoke (`wf/scene-effects`): all of it is in `wf/scene` and was compared line by line. It reaches the main branch together with everything else, when `wf/scene` is merged there after the repaint; that is on purpose. Your list of things not done goes into the closing list.
- Not in `wf/scene` yet at 03:06Z: `wf/cockpit` 6e30eea0 (chin of the 777, side panes; more may follow), `wf/takeoff-v2` (whole branch, next merge), `wf/arrival` (as above), `wf/small-visual`, `wf/small-terrain` (both running).

**Shared with Hongqiao and Hayward:** list agreed (`docs/shared_parts/`). Their engine generator, tips and wheels are taken as they are, not built again here.

## Where the films stand (23 Dec 2026, 05:16Z)
- **The scene is joined:** all 24 work branches are in `wf/join` 5ac9041c and in the main working branch; `check_merged.py` says "ready to film". Tests passed: 11 aircraft tests, dimensions, skins, jet-bridge doors, terrain, colour and light, film tool, tug.
- **Render machines:** ten cloud sessions "SFO films: render machine 1-10" run `tools/trailer/takeoff/farm_queue.sh`; their jobs are the lines of `jobs.txt` on the branch `wf/film-queue`. `pause` or `stop` as its last line ends everything within a minute.
- **Order now:** 1. a full-size still of every shot, 2. previews 960x540 of both films with sound, 3. the one review (`briefs/100_review.md`), 4. one round of repairs, 5. probes again, final render of both films.
- **05:31Z:** all 24 branches final, `wf/join` 5cbb9038 (thin lines stay; helper archived). The arrival's path at the runway exit was 14-43 m beside its record (the feed repeated one heading for 12 s): repaired in `js/anim/pushtug.js`, now 2 m in the median. Stills and preview of the take-off run on the machines (`film-t1`, `film-t1p`, made with 5ac9041c); the arrival follows as `film-a1`, `film-a1p` when its exposures are measured. Both probes must be made again after the round of repairs.
- **11:40Z:** both previews made and looked through, both sent to the owner. The one review is done; its findings, the smoother fans and the test of the page's phone setting are the round of repairs (`OPEN_ITEMS.md`, last table), on `wf/join`. The film tool ran out of memory in wide shots because of two leaks, both closed (9821e4cb). Next: both simulated again, camera gate, a still of every changed shot, merge, then the final renders (about 45 machine-hours, 5 hours on ten machines).
- **12:47Z:** every shot looked at as a full-size still from the frozen scene (33 of the take-off, 28 of the arrival film): nothing wrong. Both final renders queued 12:23Z: `wf/film-t2f` (63f91968, 3,456 frames; 620 in), then `wf/film-a2f` (c968ee2e = same scene, only the airplane's place under the opening title). The SFO Live 3D page carries the new scene (301 files, tested as phone and as desktop; it replays the films' own 48 minutes of 8 Nov with the 67 parked airplanes). Build: `REPLAY=<pack> PARKED=<list> sh tools/build3/phone_artifact.sh HEAD`, served as index.html. After the freeze only the page wrapper and one phone-only cloud rule (3a10a45b) went into the main branch; the films do not use either.
- **14:15Z:** take-off film 2,646 of 3,456 frames, no machine reports an error; the arrival film follows by itself. Owner, 14:12Z: "Watch out for scope creep": from here on only the two films, the closing list and what already stands on the lists; anything new is written down, not done.
- **15:25Z:** the take-off film is finished and sent to the owner (2:54, 2560x1440, music only, 28.8 MB; full check 0 failures, 64 borders between pieces without a jump, looked through twice a second from start to end). Arrival film 1,731 of 3,888 frames
- **15:27Z, hourly check:** all 24 branches are in the scene of both films (`check_merged.py origin/wf/join`; `origin/wf/scene`, named by the hourly task, is an old branch and gives a false "NOT ready"). Recorder and watchdog run, limit status "allowed", no machine reports an error. Next: arrival film, closing list, then the two points on requests to flight data services
- **18:05Z, finished:** the arrival film is sent to the owner too (3:12, 2560x1440, music only, 28.8 MB; check 0 broken rules, 66 borders without a jump, looked through twice a second). After it the requests to flight data services: neutral name, adsb.lol at most 480 requests in 24 h (0d96ccbc; recorder restarted with it). Render queue on `stop`, the ten render machines and the two last helpers archived, hourly check removed. The full-quality pieces of both films stay on `wf/film-t2f-w1`..`-w10` and `wf/film-a2f-w1`..`-w10`; no branch was deleted. What is left is in the closing list, `OPEN_ITEMS.md`. Nothing runs any more except the recorder.

## The pause (owner, 23 Dec 2026 03:56Z)
"Keep an eye on that. When it's 90%, pause the work since I'd still need the rest." Meant is the shared weekly Claude limit; it resets 25 Dec 11:00Z. Until then the work goes on, but sparingly: no polishing, no second look where a test already answers, no new helper unless a step of `99_done.md` needs one.
**Every helper:** commit and push after each step, so that a stop at any moment loses nothing.
**When 90% is reached** (message, the owner's word, or a limit status other than "allowed"), the main session, in this order: 1. commit and push every worktree; 2. stop its workflows and agents; 3. interrupt its cloud helpers (their pushed branches stay); 4. switch off the hourly check (`enabled: false`) and any render worker; 5. write here where things stand and the
next step; 6. set one reminder for 25 Dec 11:10Z, after the reset; 7. tell the owner in two sentences. Nothing new starts before the reset or the owner's word. A final render is only started if it can finish before that point, or if its finished pieces are pushed so that it can go on later.
