# Engines and fin against photographs: 777-300ER and 787 (22 Dec 2026 21:10Z)

Both films show the engines from close by (take-off: `g1_fan`, `e1_start`, `r1_fan`, `r9_fin`, `c3_back`; arrival: the engine and reverse shots). Another project (Shanghai Hongqiao, `git show origin/claude/sha-live-3d:sha3d/docs/shared_parts/VOTES.md`, reply of 21:08Z) compared our 777 with photographs and found three faults; our own check found three on the 787.
Branch `wf/engines` (made from `wf/app-fixes`, f8ec36ed or later). Read `00_rules.md` first.

## 777-300ER (`tools/models/hero_777.py`)
1. **Dorsal fillet at the foot of the fin:** ours is 4.3 x 1.5 m, on three photographs about 1.4 x 0.8 m (Hongqiao). Our value came from the outline in Boeing's planning drawing. Measure on at least three dated photographs of 777-300ERs, seen from the side, scaled by the fuselage (door spacing, fin height), and decide. Say how large the error of the measurement is.
2. **Joint between fan cowl and reverser cowl:** ours at 2.60 m behind the inlet, on photographs at 63 % of the cowl, about 3.26 m (Hongqiao). Measure again; the pylon's front and the latches underneath belong to it.
3. **Back of the engine:** light core cowl with hatches, the nozzle's metal ring, the vented plug, the heat shield under the pylon, depth of the fan duct. Hongqiao's `sha3d/js/aircraft/detail_engine.js` may be on its branch by now (`git fetch origin claude/sha-live-3d`, at the start and once an hour): if it is and it is right against the photographs, take its shapes and note the commit. Otherwise build
   what the photographs show.
4. **Fan seen in the film:** the blade faces are almost black in the film picture, so only the metal edges show. Look at photographs of a GE90-115B fan in daylight (black composite blades with a sheen, visible twist and curve): adjust tone, sheen and the light in the duct so that the blades can be read, without making them grey plastic.

## 787-9 (`tools/models/hero_787.py`)
5. **A blue inner cowl shows between the fan blades** in the film renderer: dark duct behind the fan, guide vanes if the photographs show them.
6. **The spiral on the spinner is ragged:** a smooth one with the right shape for this engine (United's 787-9 have GEnx-1B; check the photographs of N71112 or of its sisters).
7. **No seams on the cowl:** fan-cowl and reverser joints, the inlet lip's ring, latches, the airline's and maker's small markings only where a photograph shows them.
8. The blades look nearly flat from the front with gaps between them: compare with photographs, adjust chord, twist and overlap.

## How
- Evidence first: a folder outside the tree with the photographs (Wikimedia Commons HTML pages, one image per 75 s, wait 75 s after an HTTP 429; never committed) and a table: what, which photograph with date and registration, measured value with error, our value today, decision. Commit the table as text in `docs/research/aircraft_dimensions.md` or a new `docs/research/engines_777_787.md`, `obs` / `inf` kept apart.
- Inputs of the two tools that are not in the repository: `sfo3d/.wf/inputs/models_orig/b77w.sfom` and `b788.sfom` on this branch: copy them to `sfo3d/refs/cache/models_orig/` before you run anything, and remove the folder `.wf/inputs` with your last commit.
- **Do not change the texture layout** unless the fin's shape forces it: two other lanes paint on it (`wf/ua-globe`: N2639U and the globe on the tail; it also edits `hero_777.py` in the livery part, so keep out of that part). If the layout has to change, say so at the top of result.md; the main session bakes the liveries again after the merge anyway.
- Triangles: at most + 15 % per model; `.sfom` at most 1.5 MB each.
- Tests: a small new one, `tools/models/test_engines.mjs`: number of blades, fan radius, no blade through the cowl, joint and fillet at the measured places, nothing open from the front or from behind (no view through the engine). All other aircraft tests still pass (`test_flaps`, `test_gear_rig`, `test_wing_stretch`), the gates, `build.mjs --app`.
- Pictures: light ones first (`tools/models/shot_flaps.mjs` with `js/three/dev/hltest.html`, 10 s each), then the film cameras named above with the film tool, before and after with the same frame, at full size beside a photograph. Shot lists: `sfo3d/tools/trailer/takeoff/shotlist.json` on `wf/takeoff-v2`, `sfo3d/tools/trailer/takeoff/arrival/shotlist.json` on `wf/arrival` (copy outside the tree).
- Do not touch: cockpit (`js/aircraft/flightdeck*`, `cockpit.js`), gear, flaps, liveries, `fit.js`, `stretch.js`.
Finish: `sfo3d/engine_review/result.md` with pictures (JPEG, under 300 kB each), measured table, what is left. Push. Stop.

## Added 21:35Z: a second, independent measurement of the fin
The paint lane (`git show origin/wf/ua-globe:sfo3d/globe_review/result.md`) fitted a camera to the photograph of N2639U of 24 May 2026 (Wikimedia Commons, "N2639U NRT 2026-05-24.jpg") and found the fin of our 777-300ER 0.5 to 0.9 m longer in chord at the FRONT than the real one. That fits Hongqiao's smaller fillet. Its camera fit and points are in
`sfo3d/tools/liveries/` and `docs/research/liveries.md` on that branch: use them for item 1. The globe is painted by share of the chord, so correct the fin's front edge in the mesh and keep the texture coordinates of each row at the same share of the chord; then the paint stays right without a new layout.
Also look at the front lower corner of the wing-body fairing in `g1_fan` (picture `globe_review/09_title_film_g1.jpg` on that branch, about x 940, y 937 of 2560 x 1440): a black wedge, and flat facets on the wing's leading edge at the root. If the wedge stands for the ram-air inlet, give it the inlet's real outline from a photograph; smooth the facets.
- **Flap-track fairings of the 777:** beside the photograph of N2639U ours look like short round pods; the real ones are long, slim canoes that start under the wing and run out behind the trailing edge. Measure length, width and depth on the photographs and correct them in `hero_777.py` (`fairings`). They are cut and carried by `js/aircraft/highlift.js`: run `test_flaps.mjs`
  afterwards and look at them with the flaps at take-off and at landing.

## Added 21:49Z: the 787's fan turns the other way (found by Hayward, `git show origin/claude/hwd-live-3d:hwd3d/docs/shared_parts/VOTES.md`, 21:44Z)
- **GE90-115B: clockwise seen from behind** (NTSB ENG13IA033, page 4): our 777 fan is right.
- **GEnx: anti-clockwise seen from behind.** For the GEnx-2B a photograph of the blades shows it; for the GEnx-1B of United's 787s Hayward has second-hand statements only. Our `hero_787.py` (line 210) builds and turns it clockwise. Look at photographs of a 787-9 of United (or any 787 with GEnx-1B) from the front: at the bottom of the fan, on which side of each blade is the metal leading edge? Look for a data sheet or manual too
  (EASA IM.E.102 / FAA E00078NE). If it is confirmed: mirror the blades, the spinner's spiral as the photographs show it, and give the type `turn` = -1 so that `stepFans` (`js/anim/wheelspin.js`) turns it the other way; the 777 keeps + 1.
- Cheap test, for `test_engines.mjs`: the forward edge of a blade is its leading edge; its slope tells which way it must turn (`bladeSense()` in Hayward's `hwd3d/tools/models/fleet/parts/test_shared_state.mjs`, if pushed). Both fans of an aircraft turn the same way.
