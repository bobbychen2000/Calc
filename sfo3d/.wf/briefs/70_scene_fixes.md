# Scene fixes before the review (22 Dec 2026)

Found on the first 1440p stills of both films. Fix them before the one independent review. Bounded pass: the listed items, proven on pictures, then stop. Owner on this work: "Be meticulous."
Read `00_rules.md` and `render.md` first (same rules; your worktree / branch are the ones below). Do not touch the files of `60_aircraft.md` (aircraft models, js/three/aircraft.js, js/live/models.js,
js/live/aircraft.js, js/shaders/aircraft_real.js, the configuration block of js/live/traffic.js): other agents are changing them now. Need a change there? Say so in your result.

## Lane "markings" (local, worktree /home/user/wt/ground, branch wf/ground-fixes from wf/app-fixes)
Seen in stills `15_tower_0070`, `17_taxi_lapse_0070`, `20_sister_0110`, `23_turnin_0120` (`/tmp/claude-0/s/335132543821/scratchpad/prog/arr1/`, crop `.../prog/arr_scene.png`) and in the take-off stills
(`/home/user/wt/takeoff/sfo3d/refs/cache/film/ual857/still_*`):
1. Taxiway centre lines are polygons with corners of 20-60 degrees; some end in nothing. Make them smooth curves (tangent-continuous, radii as painted) that join their neighbours, in every place a film camera sees: at least
   the taxi routes of UAL857 (G13 to runway 28R) and UAL900 (28R to G7), all taxiways crossing 28L / 28R / 1L / 1R, the ramps round Boarding Areas E, F and G.
2. Taxiway edge lines (double yellow) zigzag (near taxiway E between 28L and 28R) and do not follow the pavement edge. Make them follow it smoothly.
3. Pavement edges and the green / dirt infill look smeared and blurred next to sharp paint (soft green halo, streaks). Sharper edges and believable shoulders at taxi height; runway shoulders likewise.
4. Hold lines, runway-designator boxes on the pavement and lead-on lines stay where they are correct; check that they sit across the smoothed centre line at the right angle.
Truth: USDA NAIP 2024 (public domain; `/home/user/Calc/sfo3d/refs/cache/naip/naip_2024_sfo_utm10n.tif` and the 0.5 m world crop beside it) and the FAA airport diagram / FAA airport data in the repo. Measure your lines against the NAIP picture
(median and worst offset over the film routes) before and after; `obs` where the picture shows the line, `inf` elsewhere. Aircraft must still taxi ON the centre line (nose wheel): check UAL857 and UAL900 tracks against the new lines.
Files: the ground / markings data and their build tools, js/three/ground.js, js/three/markings.js.

## Lane "effects" (cloud session, branch wf/scene-effects from wf/app-fixes; shot list and stills of the arrival film on origin/wf/arrival)
1. San Mateo-Hayward Bridge: its western landing (Foster City side) and eastern landing must reach the ground: no deck ending in the air (`tools/terrain/build_roads.py` or where it is right). Check both ends and the high-rise part against public sources.
2. Road traffic: moving cars on the San Mateo-Hayward Bridge and on US-101, I-380, I-280 and the airport roads near the cameras, light enough for the live app. A pure function of the app's time (the same time gives the same picture, whatever the frame step;
   the film averages up to 24 copies per frame for motion blur). Direction of travel on the right-hand side, lanes from the road data, speeds and density from public Caltrans counts (Sunday early afternoon), marked `inf`; cars and trucks in plain
   colours, correct size, on the road surface and following it, small shadows, fading out by distance. No cars where the road is under a building or closed; no car through another.
3. Tyre smoke at touchdown: a short puff from each main-gear bogie as it touches (UAL900: right main first, then left; from the app's own touchdown event, for every landing aircraft), carried by the recorded wind (030-060 at 3-5 kt) and the wake, grown and gone within about 3 s,
   lit by the Sun and shadowed softly, soft where it meets the ground, blue-grey, believable at the closest camera (shot `touch`, half speed). Again a pure function of time.
Then render before / after stills with the real film tool at 2560x1440 (arrival shots `bridge` 90, `open` 150, `crossing` 86, `touch` at 3 moments after the touchdown, `last` 200, `wing` 70), look at each at full size, and push them as JPG
(quality 90, plain names, at most 25 MB in all) with a short `result.md` (facts: done, measured, sources, not done, doubts) into `sfo3d/effects_review/`. That folder is removed before the merge.
Files: new modules under js/three/ and js/anim/, their data and build tools, small hooks in js/live/app.js and js/three/renderer3.js. Not js/three/ground.js or js/three/markings.js (lane markings).
