# The big merge: one scene for both films (written 22 Dec 2026 22:21Z by the main session; keep it current)

Goal: one commit on `claude/sfo-live-3d-handoff-er667m` that holds every finished lane, passes every check and is then merged into `wf/takeoff-v2` and `wf/arrival`. From then on js/, data/, vendor three and live3.html do not change until both films are rendered (`scene()` in browser.mjs hashes them).

## What goes in, in this order
1. `wf/app-fixes` (flaps, hero 787 and 777, wing repair, registrations, beacons).
2. `wf/scene-effects`: only what is not yet in it (traffic, contact shadows; not `effects_review/`).
3. `wf/ground-fixes`.
4. `wf/ua-globe` (not `globe_review/`; its result.md lists what is left).
5. `wf/engines` (not `engine_review/`, not `.wf/inputs`).
6. `wf/gear` (not `gear_review/`).
7. `wf/cockpit`.
8. `wf/neighbours` (not `neighbour_review/`), **only if finished**; its small first commits (777-300 wing root, `WING_AFT` in `stretch.js`) in any case.
9. `wf/arrival`, `wf/takeoff-v2`: tools and shot lists (not `arrival_review/`). For the 777's wing use 956bbe31, not 7631d753.

## Known conflicts and how to settle them
- **`data/models/b77w.sfom` and `b788.sfom` are built, never merged.** engines, gear, cockpit and ua-globe each edit `tools/models/hero_777.py` / `hero_787.py`; merge the Python by function (ask of each hunk which lane owns that part of the aircraft), then build both files again from `refs/cache/models_orig/*.sfom` and run every lane's own test on the result. File size over 1.5 MB is a warning, not a stop.
- `data/models/manifest.json`, `data/liveries/manifest.js`, `data/brands.js`: generated; run the generator.
- `docs/ATTRIBUTION.md`: rows are only added; keep both sides.
- `js/world/terrain_data.js`: keep both (`traffic`, `surface`, ground's `loadSurface`).
- `js/three/aircraft.js`, `js/live/aircraft.js`, `js/live/models.js`, `js/shaders/aircraft_real.js`: touched by five lanes; read each lane's reason in its commit message before choosing.
- Wing shape near the root: engines (round leading edge, landing light, ram-air inlet) and gear (wells) touch the same area; look at it from below after the build.

- Counted at 22:26Z with `git merge-tree` (files in conflict, `docs/ATTRIBUTION.md` and livery manifests left out): app-fixes + scene-effects: `data/models/dock_foot.js`, `tools/models/test_wing_stretch.mjs`, `effects_review/*` (drop the folder); app-fixes + ua-globe: `js/three/aircraft.js`, `tools/liveries/liveries.py`; engines + ua-globe: these two and `hero_777.py`; engines + gear: `js/three/aircraft.js`, `dev/hltest.html`; gear + cockpit: `js/live/models.js`; ground + the others: `terrain_data.js`; app-fixes + arrival: `fit.js`, `stretch.js`, `common.py`, `liveries.py`, United textures (take app-fixes); app-fixes + takeoff-v2 and + neighbours: none.
- `wf/hero-787` is already inside `wf/app-fixes`; its second merge into `wf/scene-effects` (58501842) brings nothing new.

## After the merge
- **FIRST, before any bake: the next bake would paint the 777-300ER's wing tips blue again** (found by the arrival lane, 498e341b; checked by the main session at 01:16Z: a bake of 4bbc2d22 gives 100 % blue tips, the shipped texture has plain ones; a photograph of N2749U in this paint shows plain tips). The rule from `wf/arrival` 0566fd01 never reached the merged code. In `_united`, `tools/liveries/liveries.py`:

      if b787 or c.key in ('b772', 'b77w') or c.type == 'b764': c.bare_tips()

  Take the comment above it from 0566fd01 too (787-9 and 777-300ER seen on photographs; 777-200 and 767-400ER `inf`). Tried in a copy: right on all nine textures. The 777-200 and 767-400ER are blue on `wf/scene` today, the bake with this line corrects them. After every bake: `python3 tools/liveries/test_tips.py` (new: merge `claude/sfo-live-3d-handoff-er667m` again to get it) must say "all right"; add it to the list of checks in `tools/models/BUILD.md`.
- **United textures again**, on the final models: `python3 tools/liveries/build.py UAL UAL-X UAL-G` (b788 was not rebuilt on wf/ua-globe). Then look at N2639U and N71112 from both sides, at the tail, at the engines and at the registration.
- **Fin of the 777** (seen on `wf/engines` with the old texture: the lines of the globe bend in waves at the foot of the fin, the lowest metre; they must be straight arcs after the rebuild) moved 0.5-0.7 m aft and 0.5 m up on wf/engines; the globe on it was fitted on photographs before that: compare again with the measured points in `tools/liveries/united_globe.py`.
- **`g2_reg`** (take-off film): aim at ac -57.2, 5.1, 2.8 (fleet number at -60.8, 7.9). Check `g2` title and `r9_fin` as well, because of the moved fin.
- **N794UA** (777-200, arrival film, 1176 px in `last`): flight trackers name it a Star Alliance aircraft; a photograph uploaded in March 2020 shows it so; no dated picture of 2026 could be read. `inf`: still in that paint. Optional: if nothing else is open, draw it (white, the alliance's title, black fin with the star) as a per-registration paint like N2639U's; otherwise it stays blue and goes on the list of flaws.
- **N2639U** in the Globe paint on 8 Nov 2026: photograph of 24 May 2026, plus a forum post of February 2026 that the 777-300ERs are not due for repainting. Stays `inf`.
- Arrival film, closing notes: the sentence about flaps and spoilers.
- `docs/AIRCRAFT_COMPONENTS.md`: state line, "(lane)" marks. `docs/shared_parts/README.md`: state.
- 787, leading edge at the wing root: a black polygon with corners (seen from the front quarter, before and after wf/engines). Landing light behind glass? Compare with a photograph and draw it so.
- 737-800: open cockpit windows closed? (wf/cockpit)

## From the engine lane (finished, `engine_review/result.md`, 23:31Z)
- Texture layout unchanged. Build with `python3 tools/models/hero_777.py` and `python3 tools/models/hero_787.py --model`; the second also rewrites `tools/models/hero_787_line.npz`: keep the committed file.
- `r9_fin`: the fin's tip is 0.52 m higher, raise this camera by about 0.5 m. **OUT OF DATE (23 Dec): do not raise it, the fin is 18.55 m again; only look at the framing.**
- 777: 4 kB below 1.5 MB before cockpit and gear come in: the limit in `test_engines.mjs` has to follow (2.2 MB is fine for the hero aircraft), not the geometry.
- Fans in the film: inside the blur band of a blade one still sees fine parallel lines (`r1_fan`, `e1_start` at 100 %). `cam.mjs` spreads 9 copies over a blade pitch; try an odd number that spreads the last copies evenly (11, 13) or a small random angle per copy, on one still each, and take the cheapest that is smooth.

## From the gear lane (finished, `gear_review/result.md`, 91ddf676)
- 787, rear nose doors: still two flat plates of the old procedural gear, hanging 5-10 cm below the belly and narrower than the opening (pictures with `hltest.html`, `"model":"b788"`, gear 0.25 and 1). Cut them from the skin like the 777's. Seen in the arrival film's `gear` shot. Small job, do it after the merge.
- 777, outboard end of the inboard flap: ragged pale edge with flaps down (`u2_liftoff`, picture `film_takeoff.jpg`, row 2). It sits in the flap cut (wing lane). Find the triangles, make the end clean.
- Film cameras: the drawn body sits up to 0.98 m above the track height from lift-off to 130 m. `k2_belly` is fixed to the aircraft and has to add `D.lift`; it also keeps the horizon level while the aircraft banks from 4 deg right to 2 deg left: let that camera bank with the aircraft. Other shots near lift-off and touchdown aim up to 1 m low: look at each framing again. (Film lanes, after the merge.)
- Known remaining flaws for the closing list: flap-track fairings do not tip down with the flaps; main gear bays without pipes; other types keep rigid legs in the air; no aft flap on 747, 757, 767; A321 flap angle has two sources (36 and 25 deg), ours is 33.

## From the neighbour lane (finished, `neighbour_review/result.md`, f34322ed)
- After the last merge of engines and gear: `python3 tools/models/round_engines.py`, then `test_round_engines.mjs`.
- **Paint to put right BEFORE the United textures are baked (one bake only):**
  1. 777-200 (N799UA): a large black blotch on the nose, where the black cheat line spreads over the tip. Seen in the take-off film's `p1_tug` after 3.5 s, right of the bridge column. Must be gone.
  2. 737 and 777-200: core cowl and nozzle are in the engine's blue; bare metal is right (arrival film, `last`, from behind). Check with a dated photograph of a United aircraft in this paint, then change it for every airline that has the same rule.
  3. 757, 737, A320 family: the inside edge of the inlet lip is blue (a ring round the inlet in `last`); it belongs to the bare metal lip.
- Known remaining flaws for the closing list: the A321neo still has the smaller nacelle of the older A321; one engine type per model file (N79011 has the PW4077's fan instead of the GE90's); all fans turn at the same speed; fan of the CRJ200 7 % too small; several fan directions inferred.

## Checks (run in parallel where they do not need the render lock; all must pass or be listed with a reason)
gates (`tools/env/run_gates.sh`), `test_gear_rig`, `test_flaps`, `test_flightdeck`, `test_flightdeck_inside`, `test_engines`, `test_wing_stretch`, traffic, smoke, `check_dims`, `skin_check --baseline`, `qa_stance`, `dock_check`, `build.mjs --app`, the full app loads without errors, `check_cameras.mjs` for both shot lists, and the list of item 1 in `99_done.md` on pictures from the films' cameras.
Known and allowed: `qa_stance` fails for a615d0 (737-700) and aa7ec2 (737-9), nose tyre up, as before this work.

## From the ground lane (finished 23 Dec, `wf/ground-fixes` 0f41439b, already in `wf/scene`)

- When any line or ground kind is built again, keep the order `tools/markings/build_markings.py`, `mend.py`, `build_surface.py`, `tools/live/build_taxigraph.py`. Another order loses the 41 hand-checked corrections.
- The taxi graph changed: aircraft stand up to 17.5 m (UAL857) and 5.7 m (UAL900) elsewhere at a few moments. Both films must be probed again before any still or render (the film tool wants poses within 1 mm).
- What is left for the fix round is in `95_fix_round.md`.

## Newest word of the owner on paint (23 Dec 2026, 03:41Z)
"I am ok you don't spend too much time on paint. These things are ok as long as there's not huge issues." So: finish the bake that is running, commit it, take the pictures that are already set up, and stop. No further polishing of paint, no further measuring of positions. Only a fault that jumps out in a film picture at normal size is still
worth a repair; everything smaller is written into the result as it is.
