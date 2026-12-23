# Last modelling pieces (23 Dec 2026)

After this job no aircraft shape is touched any more. The owner wants no polishing ("good enough", "ok as long as there's not huge issues"): do these eight, prove each with one pair of pictures, stop. Nothing else, even if you see it: write it down in one line.
Worktree `/home/user/wt/last`, branch `wf/last-models` from `origin/wf/scene`. Read `00_rules.md` and `render.md`. Copies from the Shanghai project (`origin/claude/sha-live-3d`, commit f2bb14d0 or newer): header line `forked from Hongqiao@<commit> <path>`, nothing changed in their folder.

1. **787 paint back to full sharpness.** c52ed560 replaced United's 4096 px files (`b788-hi`, `b788@b789-hi`, `b788@b78x-hi`) by 2048 px ones. `python3 tools/models/hero_787.py --liveries UAL` makes them (cairosvg: `PYTHONPATH=/tmp/claude-0/s/335132543821/scratchpad/wf/scene/py2`; fonts: `/home/user/wt/v6/sfo3d/refs/cache/fonts`; see `/tmp/claude-0/s/335132543821/scratchpad/wf/scene/env.sh`).
   Then `tools/liveries/test_tips.py`, size 4096, one look from both sides. Put the step into `tools/models/BUILD.md` behind the normal bake, so that it cannot be forgotten again.
2. **777-200: the inner slat stands 23 cm too high.** 20 slat triangles (x -25.6 to -22.2, z 4.0 to 8.5) are counted as landing gear and lifted by `gearUp` (`js/aircraft/stretch.js:151-155`).
3. **737 family: the top of the main leg's side brace comes 8 to 12 cm through the skin of the wing root** (same cause). The Shanghai project cured it with `LEGS_737` in its `stretch.js`.
4. **787-9: the dark line under the rear body is frayed for about a metre** ahead of the aft cargo door, where the 3.05 m section is inserted (station 38 m). The texture is clean, so it is the way the section is drawn.
5. **A320 family sharklets and 737 MAX tips are flat sheets.** Take the Shanghai project's tips with thickness (`tipDeviceData` in `sha3d/js/aircraft/model.js`, test `tools/aircraft/test_tips.mjs`), if they fit without a new texture.
6. **Landing lights are flat white discs** (take-off `h2_landing`, `r10_front`, `u1_rotate`, `k2_belly`; arrival `gear`, `flyby`). The Shanghai project draws a small core with a glare that falls with the angle (`sha3d/js/shaders/sprites.js`, `js/env/lighting/lamp_glare.js`). Same idea in our renderer; same instant, same picture.
7. **777: the front of the wing-to-body fairing is a hard edge**, seen in the opening shot `g1_fan`: let it run out into the body.
8. **787: the front of the belly fairing is coarse and crumpled**, the join at the wing root runs in straight pieces: smooth normals and a finer edge, no new shape.

Not here: the 777's inner flap edge (merge job), `facingNormalView` in `js/three/tsl/common.js` (the version in `wf/scene` stays; the other one in `/home/user/wt/v6` is dropped), gear bays (stopped by the owner), all other paint.
Checks: every aircraft test, `skin_check.mjs --baseline`, `run_gates.sh`, `build.mjs --app`. Pictures under `light.lock` with `tools/models/shot_flaps.mjs`, from the directions of the film shots, looked at at full size. Push after every item. Time box two hours; what is not done then goes into the closing list.
