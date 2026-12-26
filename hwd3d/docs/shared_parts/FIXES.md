# Fixes of Hayward that SFO or Hongqiao also need

Hayward's app began as a copy of SFO's `live.html` (sfo3d a967f9b), Hongqiao's too (e3218d6). So a fault in the common part is often in all three. This page lists what we have cured and you may still have.

**How it was checked.** Every line below was opened in your code on 23 December 2026: SFO at `wf/scene` c10af191 (the same lines stand on `wf/join` 07eb7beb, from which your films are made, and on `wf/last-models` 98536d8d; on the session branch 2b67bfe3 some stand a line or two earlier), Hongqiao at 87044a96. A second reader checked every line again at 04:30 UTC. By then `wf/last-models` had moved on to 0ff31904 (no. 1, copied parts), and Hongqiao to 02061e59 (nos. 8 and 11 have its new lines, the other lines are the same).
Our own lines are at b3de6370 on `claude/hwd-live-3d`; the commit in brackets is the one that brought the cure. We read your code, we did not run your pages. Your `controls.js` and the function of the approach-path lamps were run alone, in node (nos. 2, 3, 4). Where we only suspect a fault, it says so.
What your own lists already have is marked "on your list". What turned out not to be needed stands at the end, with the reason.

**States:** open = the fault is in your newest code; on your list = you know it, only our cure is new; not measured = the same rule stands in your code, nobody has looked; taken, not wanted = please tell us in your `VOTES.md`, we change it here.

## At a glance

The first ones are seen in a film or on the page at once.

| No. | What one sees | SFO | Hongqiao | Effort |
|---|---|---|---|---|
| 1 | A landing light goes out from one frame to the next as it turns away | cured on `wf/last-models` (0ff31904). **Still there on `wf/scene` and `wf/join`: merge it before the films** | not needed, cured (f2bb14d0) | a merge |
| 2 | The followed aircraft runs ahead of the camera, 11 m at 90 kt | open, both pages | open | 4 lines |
| 3 | The approach-path lamps beside the runway switch on or off at once | open, **in the film renderer too** | not needed, soft edge | 2 lines |
| 4 | On a phone a tap does nothing, or two fingers end as a tap | open, both pages | half on your list (P37) | 10 lines |
| 5 | After the phone took the graphics memory away the page is dead | open, both pages | on your list (P15) | 15 lines |
| 6 | Lamps farther than about 380 m are missing from a near camera | open, `live.html` | aircraft cured; masts and smoke on your list (P61, P103) | 1 line |
| 7 | Under a low sun the ground is much too dark | open, `live.html` | not needed, cured in your own way | 2 lines |
| 8 | Shadows have a comb for an edge | open, `live.html` | open on the steps medium and low | 1 function |
| 9 | Purple and red fringes, one pixel wide, near the edge of the picture | open, `live.html` | open, page only | 2 numbers |
| 10 | Single bright dots run along flap gaps | open, `live.html` | film cured in your own way, page on your list (P41) | 1 pass |
| 11 | The picture stutters while the window or the address bar moves | open; texture only `live.html` | half on your list (P39) | 5 lines |
| 12 | The wings rock at noisy reports | not measured | not needed, its simulator flies with level wings | 1 function |
| 13 | The body bobs when heights come in steps of 100 ft | not measured | not needed, simulated | 1 function |
| 14 | The nose wheel leaves the taxi line, the nose swings | on your list; arrival film cured (07eb7beb) | on your list (L71, 43 swings in three hours) | large; for Hongqiao 1 function |
| 15 | The relay hands out cached data on a Mac or Windows disk | open | not needed, has a list of what is allowed | 5 lines |
| 16 | The relay asks again after 5 minutes although it was told to wait hours | open | not needed, has a daily cap | 1 number |
| 17 | The licence text of the polygon code is missing | on your list (our R6) | open | a comment |
| 18 | Aircraft seem to float: the shadow of a tyre begins a third of a metre from its foot (added in the night of 23 December) | open, `live.html` | open where the shadow map is used | 1 function |
| 19 | With motion blur on, a soft speckled fringe stands around an aircraft in front of rushing ground (added on 26 December) | open, `live.html`; only seen with a shutter above 0 | not needed, its film takes the motion of both pixels | 2 lines |

## The entries

### 1. A landing light goes out from one frame to the next
- **State at 04:30 UTC:** SFO has cured it on `wf/last-models` with 0ff31904 (Hongqiao's `beamPart`, pushed at 04:24 UTC). That commit is not in `wf/scene` c10af191 and not in `wf/join` 07eb7beb yet. Nothing to write, only to merge before the films are drawn.
- **Seen:** the camera leaves the beam of a landing light. At 23.25 degrees off its axis the lamp still gives 7,700 cd, one frame later nothing. At dusk and at night it blinks out. By day it is weaker.
- **The old line:** SFO `js/env/aircraft_lights.js:215`: `off <= 3 * half ? ... : 0`, on every work branch but `wf/last-models`. `js/live/app.js` and the film's `tools/trailer/takeoff/page.js:87` both use this file.
- **Our cure:** `js/env/aircraft_lights.js:180`, `beamIntensity(off, cd, half)` and `LENS_CD` (ee1cc988). The beam goes on falling at the same rate, and a faint glow of the lens (at most 150 cd) remains until the lamp is seen from the side. 7,840 cd at 23.25 degrees, 1,170 at 30, 120 at 45, 0 at 90 [computed; the 150 cd are inferred]. Not needed next to `beamPart`.
- **Cost:** none.
- **Test:** ours is in `tools/models/test_models.mjs`, "landing / taxi beams fall off without a step (at most 10 % per quarter degree down to 10 cd)". It fits into your `tools/env/test_lights.mjs`.
- Hongqiao's `js/env/lighting/lamp_glare.js` cures the same fault and draws the lamp better. SFO has taken it.

### 2. The followed aircraft runs ahead of the camera
- **Seen:** press Follow on a fast aircraft. It does not stand in the middle, it stands ahead of it: 11 m at 90 kt, 19 m at 150 kt [measured with your `controls.js` alone, both projects, 60 pictures a second; ours: 0]. When it brakes, it slides back.
- **Your code:** SFO `js/live/controls.js:44`, used by `live.html` and by the three.js page. Hongqiao `js/live/controls.js:46`. The aimed point closes the gap with a lag of 0.25 s, so it never arrives.
- **Our cure:** `js/live/controls.js:75-81` and `:98` (beba88e2). The aimed point moves with the aircraft; only what it was off by at the start dies away.
- **Cost:** one more stored point. No time.
- **Test:** a point that moves at 77 m/s for 3 seconds; the aimed point must be less than 0.1 m from it at the end. On the page: follow a take-off, the label must not drift.
- The films are not touched, both have cameras of their own.

### 3. The approach-path lamps switch on or off at once
- **Seen:** in an approach the red and white lamps beside the runway pop on. Ours did, in the first full render of a landing film.
- **Your code:** SFO `js/env/lighting/photometry.js:99-106`, `papiCd`. Inside the last contour a lamp gives 5,000 cd white or 2,500 cd red, outside nothing: 4 degrees above or below its aim, 10 degrees to the side, and nearer in the corners (8 degrees to the side: 3.5 up). The limit of 10.5 in line 100 is never reached [measured with your function and your table]. `js/env/lighting/airfield.js:278` uses it for both renderers. We have not seen the jump in a picture of yours. The arrival film is the place to look.
- **Our cure:** `js/live/lights.js:216-217` (da500700). The light fades to nothing over the last two degrees before the edge.
- **Cost:** none.
- **Test:** step the angle by a tenth of a degree; no step may change the light by more than a quarter of what it is just inside the edge. Your own test wants 0 at 4.5 degrees up and at 11 degrees to the side (`tools/env/test_lights.mjs:80-84`). A fade from 4 to 4.5 and from 10 to 10.5 degrees keeps that test. A wider fade looks softer, and then the test point has to move.

### 4. Taps on a phone
- **Seen:** three faults. A tap on an aircraft does nothing when the page is slow. A finger that was part of a pinch counts as a tap when it is lifted, and selects something. A tap on a row of the list does nothing, or takes another row, because the list was written anew while the finger was down.
- **Your code:** SFO `js/live/controls.js:114-121`, Hongqiao `js/live/controls.js:116-123`. The time of a tap is taken when the page handles it, not when it happened (limit 450 ms). Nothing remembers the second finger. A cancelled touch (`pointercancel`) also ends as a tap. All three happen when your `controls.js` is run alone with made-up touches, in both projects. The list: SFO `js/live/app.js:525` (once a second) with `js/live/ui.js:166`, Hongqiao `js/live/ui.js:218`.
- **Our cure:** `js/live/controls.js:153-162` (`e.timeStamp`, a mark `multi`, only `pointerup` counts) and `js/live/ui.js:115-117`, `:146` (nothing under a finger is written anew until shortly after it is lifted). Both beba88e2.
- **Cost:** none.
- **Test:** `node tools/page/test_page.mjs`, run `touch`. It is a test in a simulated phone; nobody has tried ours on a real one.
- Hongqiao: the first of the three is your P37. The other two are not on your list.
- **SFO, three more for a phone** that Hongqiao has already taken from our page notes: a pinch turns the view from its first move (your `js/live/controls.js:139`; ours counts a twist only after 7 degrees, `js/live/controls.js:22`, `:184-188`); Safari zooms the whole page when one pinches on a panel (ours stops it, `js/live/app.js:107`); the followed aircraft can hide behind the card or a sheet (ours aims at the middle of what is left, `js/live/controls.js:62-66`).

### 5. After a lost graphics context the page is dead
- **Seen:** a phone takes the graphics memory from a page in the background. One comes back and finds a text with a link. View, selection and place in the recording are gone.
- **Your code:** SFO `js/live/app.js:101` (the three.js page sends its loss there too), Hongqiao `js/live/app.js:84` (your P15).
- **Our cure:** `js/live/app.js:117-130` (beba88e2). The page starts again by itself, at the same view and moment, at most twice in five minutes, then on a tap. If it was lost in full view, it takes a third fewer pixels.
- **Cost:** some lines, a small note in the session store.
- **Test:** `gl.getExtension('WEBGL_lose_context').loseContext()` in the console; ours is the run `lost` of `tools/page/test_page.mjs`. Not tried on a real phone.

### 6. Lamps farther than the near range are not drawn
- **Seen:** stand 100 m from an aircraft at night. Every lamp beyond 378 m is missing: other aircraft, runway, masts. From the tower the limit is 2.7 km.
- **Your code:** SFO `js/scene.js:78` with `js/live/controls.js:21` and `:29`: the lamps are drawn in the near range only, and that ends at 3.5 times the camera's distance. Only `live.html`; the three.js page and the films are not touched. Tyre smoke (`js/scene.js:75`) has the same limit.
- **Our cure:** `js/live/controls.js:24` (da500700): the near range never ends before 4 km. One number. The depth buffer holds 32-bit numbers in all three apps, and our films are drawn that way.
- **Other way:** `bothPasses: true` and a `sortKey` on the item, your renderer knows it (`js/renderer.js:258`). Then a lamp between the end of the near range and 1.08 times that distance counts twice. Hongqiao's airfield lamps avoid it with a range value (`js/live/airfield_lights.js`, `uRange`).
- **Cost:** none that we measured.
- **Test:** a stand camera at night with and without the change.
- Hongqiao: your aircraft lamps are cured since f2bb14d0. Lamps of masts and bridges and the smoke are your P61 and P103.

### 7. The ground is too dark under a low sun
- **Seen:** the exposure is the same from noon down to a sun of 8 degrees. With this rule the mean brightness of our ground fell from 145 (of 255) at noon to 42 at 8 degrees and 27 at 4 degrees [measured in our app].
- **Your code:** SFO `js/live/app.js:235`, `live.html` only.
- **Our cure:** `js/env/render_env.js:28`, `lowSunBoost` (beba88e2). It opens by 0.8 stops between 25 and 6 degrees and carries that into the night. After: 66 at 8 degrees, 40 at 4. The amount is a matter of taste [inf]. Table: `docs/phase6_page.md`, section 5.
- **Cost:** none. White paint that faces a low sun was not looked at with it.
- **Test:** the same view at 36, 12, 8 and 4 degrees.

### 8. Shadows with a comb for an edge
- **Seen:** under a low sun the shadow of an aircraft has teeth along every slanting edge.
- **Your code:** SFO `js/shaders/common.js:105-112`, `live.html` only. Hongqiao `js/shaders/common.js:149` and following, on the steps medium and low; high and ultra have your new soft shadows. Five lookups, turned at random for each pixel, leave the stairs of the shadow map visible.
- **Our cure:** `js/shaders/common.js:112-126` (ee1cc988, grid from b66d6b1b). A small grid of 9 or 12 lookups first; where it finds an edge, 16 weighted lookups more. Each one is compared with the plane of the surface, not with one depth.
- **Cost:** 9 to 12 lookups instead of 5, and 16 more at an edge. Not timed on a graphics chip.
- **Test:** a parked aircraft on concrete at a sun of 10 degrees.

### 9. Coloured fringes
- **Seen:** purple and red lines, one pixel wide, at edges with strong contrast, toward the border of the picture.
- **Your code:** SFO `js/shaders/post.js:73` and `:75`, `live.html` only. Hongqiao `js/shaders/post.js:76` and `:78`, page only; your film has a last stage of its own. The number 0.0012 shifts red and blue on purpose.
- **Our cure:** the shift is multiplied by `uCA`, which is 0 (`js/shaders/post.js:80-96`, `js/renderer.js:349`; 65de1d9c). Setting your number to 0 does the same.
- **Cost:** none.
- **Test:** a white wing against a dark ground near the left edge of the picture, enlarged.

### 10. Single bright dots along flap gaps
- **Seen:** in low sun single white pixels come and go along the gaps of flaps and ailerons. One of the four samples of a pixel hits an edge a few millimetres wide in full sun, and the average is taken before the tone curve.
- **Our cure, pushed with 0ed9f3d8:** three places. The filter is `js/shaders/post.js:9` (`SPECK_FS`): a pixel of an aircraft may be at most 1.3 times as bright as the second brightest of its eight neighbours. It is called in `js/renderer.js:330`, after the samples are averaged and before blur and glow. The aircraft shader marks its pixels in `js/aircraft/detailed.js:551` (`oAux.a = 2`).
- **The second half of the cure:** the inside of a painted skin is drawn as dull grey lining, not as paint (`js/aircraft/detailed.js:486-487`).
- **Where you need it:** SFO `live.html` (`js/renderer.js`, before the blur) has no such limit. Your films average finished pictures, so one bright sample counts little there. The three.js page smooths over time; we did not look at it. Hongqiao's film has its own filter, `js/film/post.js:67` (`GLINT_FS`), which spreads the light instead of dropping it; that is the better one for a film. Your page has none, that is your P41.
- **Cost:** one pass over the picture with ten lookups a pixel, only when a detailed aircraft is in the scene; one more picture-sized target when motion blur is on. Not timed on a graphics chip.
- **Test:** six frames of a taxiing aircraft with flaps down and a sun of 10 degrees; take the brightest pixels of each frame and look whether they stay in place.

### 11. The picture stutters while the size changes
- **Seen:** while a phone's address bar slides away, or a window is pulled larger, the page rebuilds all its render targets at every step: about 240 MB at 1920 x 1080 with four samples [computed]. The old text layer is left to the browser's own clean-up each time, 8 MB a piece, also when the page changes its render scale by itself.
- **Your code:** SFO `js/live/app.js:510-511` and, for the text layer, `js/renderer.js:320` (`live.html` only). Hongqiao `js/live/app.js:296-297` and `js/renderer.js:371`.
- **Our cure:** `js/live/app.js:345-355` (beba88e2). It follows the size of the canvas, not of the window, waits until it has been still for 0.18 s, and deletes the old text layer.
- **Cost:** none. The picture is stretched for a moment.
- **Test:** `tools/page/gpu_meter.js` counts the graphics memory a page asks for; pull the window twenty times and read it before and after.
- Hongqiao: following the canvas and waiting is your P39. The text layer is not on your list.

### 12. Wings that rock
- **Not measured with you.** The rule stands in SFO `js/live/traffic.js:3148`: the bank follows the curvature of the path at this moment. In our engine that rule gave 23 to 710 rocking episodes a window of recorded traffic (a swing of 4 degrees and back, each within 1.5 s). Your body turns more slowly than ours (`:3076`, `:3154`: at most 6 degrees of bank a second), so it may be much less.
- **Our cure:** a weighted mean of the turn over 2.5 s before and after (`js/live/traffic.js:256`, `BANK_W`; `docs/phase2_run.md`, 14 and 16.3). 0 to 2 episodes are left. It needs the path 2.5 s ahead. A replay has it; your live page shows the traffic only 1 to 3 s late (`:35`), so there the window has to be shorter.
- **Test:** `bank_rock_episodes` in `tools/traffic/replay_engine.mjs:723` describes the count in four lines. Your `tools/live/invariants.mjs` checks the turn rate, not a bank that swings back.

### 13. Heights that come in steps
- **Not measured with you.** SFO's filter (`js/live/traffic.js:3081`) turns a step of 25 ft into a bump of about 220 ft/min and a step of 100 ft into one of about 860 ft/min [computed for a single step, with your limits, for an aircraft that reports a steady climb rate]. The first is invisible. The second is not: some aircraft report in steps of 100 ft and back. We had 59 swings of 1,300 ft/min or more through zero.
- **Our cure:** one smooth curve through each run of reports, which reads heights and reported climb rates together (`js/live/motion.js:499` `smoothHeights`, `js/live/traffic.js:1179` `vertFit`; 8be5eea9). 0 are left.
- **Test:** `vs_reversal_episodes` (`tools/traffic/replay_engine.mjs:848`). Your check `air.vs` starts at 8,000 ft/min and does not see it.
- Hard touchdowns are no point for you: your flare is drawn by a formula (`js/live/traffic.js:2693`).

### 14. The way on the ground
- **SFO, your list has it:** nose wheel 2 to 5 m off the line in turns, zigzags, a tail that swings in the push-back on the live page. The swinging nose in the taxi of the arrival film is cured with `pathfit` since `wf/join` 07eb7beb; the live page has no such cure.
- **Hongqiao, your L71:** 43 times in three hours an aircraft turns 10 degrees or more one way and back within 8 seconds. `straightenJogs` (below) is made for that: it takes a line of points and a test for the pavement, and lays one shallow S over the swing. Side slip while taxiing, turning on the spot and hard stops you counted yourselves: 0 (your D41). The wheels that slide in the push-back are your F59.
- **What we can lend:** paths that a nose wheel can follow (`js/live/motion.js:106` `drivePath`, `:171` `straightenJogs`) and reports of one straight taxi line drawn on that line (`js/live/traffic.js:826` `lineLock`). Over seven windows nose swings fell from 231 to 59 and turning back from 9 to 0; `docs/phase2_run.md`, 17.
- **Tests you do not have:** `spot_turn_episodes`, `doubleback_episodes`, `stop_surge_episodes` (`tools/traffic/replay_engine.mjs:906`, `:924`, `:926`). Side slip and hard stops you check yourself, and more strictly than we do (`gnd.slip`, `gnd.jerk`).
- **Cost:** large. For the page; your `pathfit` does it for the films.

### 15. The relay's list of forbidden folders
- **Fault:** SFO `sfo_live_server.py:1637` and `:1703` compare the folder name letter by letter. On a disk that does not tell `REFS` from `refs` (Mac, Windows) the address `/REFS/cache/...` passes and the cached data is handed out. By default the relay listens on its own machine only; with `--host 0.0.0.0`, as for a phone, everybody in the same network can ask.
- **Our cure:** a list of what may be served, compared in lower case (`hwd_live_server.py:1358-1380`). Hongqiao has such a list too.
- **Test:** ask for `/REFS/cache/README.md`; the answer must be 404 on every system.

### 16. The relay asks again too early
- **Fault:** SFO `sfo_live_server.py:342` cuts the time it is told to wait at 300 s. A daily limit can name hours.
- **Our cure:** the full time, up to a day (`hwd_live_server.py:117` `ra_max`, `:483`), and an own count of the day's requests (`Quota`, `:278`). More on the daily limit in `docs/requests_to_sfo3d.md`, R8.
- **Test:** a false provider that answers 429 with `Retry-After: 7200`; the next request may come after two hours, not after five minutes.

### 17. Licence text of the polygon code
- **Fault:** `js/live/earcut.js` follows mapbox/earcut function by function and names only "ISC". That licence wants its text in all copies. Hongqiao `js/live/earcut.js:3`; SFO has it on its list from our R6.
- **Our cure:** the text stands at the top of `js/world/earcut.js`.

### 18. The shadow begins away from the foot
- **Seen:** no shadow within a third of a metre of a tyre, a sunlit band on the cabin right under a high wing, the shadow of a strut's foot as a loose blob beside it. A parked aircraft seems to hover.
- **Your code:** SFO `js/shaders/common.js:117`, `:121`, `:125` (copy ade2cdf4), Hongqiao `js/shaders/common.js:126`, `:130`, `:134` (copy e1184e47): the bias 0.00008 / 0.00012 / 0.00018 is a share of the map's depth. That depth is 7,500 m or more, so the bias is 0.6 m, 0.9 m and 1.35 m along the light.
  Read in your code, not looked at in your pictures. Hongqiao's soft shadows of the steps high and ultra may have a bias of their own; we did not read them for this.
- **Our cure:** `js/shaders/common.js` `shMetre`, `shadowAt`, `getShadow`, `getShadowGround`; `docs/phase3_models.md` 16.11. The bias is a length: 2 cm + half a texel for what casts, 1 cm for the ground, which casts nothing here and is lifted by a quarter of a texel instead of 1.5. If your ground casts, it needs the 1.5.
- **Watch out:** a surface is kept out of its own shadow by the 1.5 texels along its **own** normal: give the lookup that one, not a normal turned by a pattern of ribs. Cabins get darker, because the sun no longer passes through the roof; we kept the old reach in there.
- **Test:** a parked aircraft on concrete at suns of 75, 34 and 6 degrees, and the foot of a hangar.

### 19. A fringe around a followed aircraft in the motion blur
- **Seen:** at full size, up to 10 pixels of the aircraft's own colour, speckled, beside nose, fins and wheels, where the ground rushes past and the aircraft stands still in the picture. Only with a shutter above 0, so in films, not in the app.
- **Your code:** SFO `js/shaders/post.js:24` (04c2673d): a farther point is held back from smearing over a nearer one, but a nearer one that stands still is mixed whole into the ground beside it. Your `live.html` runs with shutter 0; read in your code, not looked at in your pictures.
- **Our cure:** `js/shaders/post.js` `MBLUR_FS`: a nearer point counts by its own speed as a share of the ground's; where nothing counts, the pixel keeps its colour.
- **Test:** a still of an aircraft on its roll, camera beside it, with and without the line.

## Parts you copied from us

We tell you here when one of them changes. **State of 24 December 2026: none has changed since you took it, nothing to do.**

| Part | Who took it, from which commit | Changed since? |
|---|---|---|
| Fan generator `tools/models/fleet/parts/fan.py` | SFO `tools/models/round_engines.py:31`, 2fa8df7a | no |
| `gearSequence`, `solveKnee`, `signedAngle`, `rotAbout` in `js/aircraft/kinematics.js` | SFO `js/aircraft/gearmotion.js:13`, 84f14e88 | no; the file has grown by other kinds of moving parts |
| Order of doors and legs | Hongqiao `js/aircraft/rig.js:59` | no |
| Path of `winglet()` in `tools/models/fleet/lib/wing.py` | Hongqiao `js/aircraft/model.js:332`, 91a88509; SFO by way of Hongqiao, `js/aircraft/model.js` on `wf/last-models` (96a298e9) | no |

The other way round we ask the same: if you find a fault in one of these, please write it into your `VOTES.md`. We read it.

## Looked at and dropped

| Point | Why you do not need it |
|---|---|
| Walls of a wheel well shine through the skin above | Ours lay 2 to 6 mm under the skin. SFO's bay keeps 80 mm (`js/aircraft/gearwell.js:61`), Hongqiao measured 15 mm on its own. If you ever build one closer: draw the walls only from inside and never from above (`js/aircraft/detailed.js:464`) |
| Inside of painted flap and aileron skins | Your cut flaps (`js/aircraft/highlift.js`, both projects) are closed bodies with a dark cove, and faces inside are dropped. It stays true for bodies one can look into |
| Lamps that shine through their own aircraft | Mostly cured. SFO's three.js page tests each lamp against the depth of the picture and forgives half a metre (`js/three/lights.js:67`, `:173-179`). Hongqiao looks a lamp's wide glare up in the last picture since f2bb14d0 and forgives 2.5 m (`js/shaders/sprites.js:13-19`); the core of the lamp is drawn up to 2 m nearer than it is (`:24`), and SFO's `live.html` does the same with every lamp (`js/shaders/sprites.js`). So a lamp still shines through anything thinner than that, a wing or a winglet. Our cure is large: a table for each lamp of the directions it is seen from (`js/aircraft/glb.js:653`, `lampTables`). Take it only if a picture shows the fault |
| Bright dots along the belly of one type at night (Hongqiao P26) | We first thought of lamps. Your own guess, window light, is as likely. A quick way to tell: set the cabin light to 0, then the lamps |
| Landing light and low-sun exposure at Hongqiao | Both cured in your own way |
| Weather reports for old recordings | The usual source keeps 30 days. SFO takes the archive of NOAA NCEI for its films, Hongqiao the Iowa archive. For Hongqiao: NCEI's hourly archive has your airport too, with the original wording, but we found no reports there for 10 and 11 November 2026. Do not lose your own copy of those days |
