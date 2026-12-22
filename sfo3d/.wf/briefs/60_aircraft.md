# Aircraft close-up pass (22 Dec 2026)

Why: the films put the two star aircraft at close range in 2560x1440 (777-300ER N2639U in the UAL857 take-off, 787-9 N71112 in the UAL900 arrival). The first
1440p stills show model faults. Fix them now, before the final render. This is one bounded pass: do the listed items, prove them on pictures, stop.

Look first at these stills (real film cameras, present state):
- 787: `/tmp/claude-0/s/335132543821/scratchpad/prog/arr1/*.jpg` (2560x1440; 03_gear, 12_touch, 18_engine, 19_hold_*, 22_lineup_*, 24_tail_*, 25_dock) and the crop `.../prog/arr_close.png`.
- 777: `/home/user/wt/takeoff/sfo3d/refs/cache/film/ual857/still_*_2560x1440.png` (k1_gear, u2_liftoff, g1_fan, r4_nosegear, k2_belly, c3_back), the 1280x720 stills there, and `.../prog/tko_2k.png`.

**Owner, 22 Dec 2026 16:54Z, about this pass: "Be meticulous."** For the merge-and-check agent this means: go through every numbered item of all three lanes one by one, on a
2560x1440 picture you opened yourself at full size (100 % crops of the engine, wing tip, flap edge, gear and fuselage line, both sides of the aircraft, from in front and from behind);
compare shape, proportion and count (blades, wheels, fairings, flap panels) with a named source; report each item as pass / fail with the picture, never "looks fine" for the group. A failed item is fixed or listed.

## Lanes (read `00_rules.md` too: same rules, but your worktree / branch are the ones below, all made from `wf/app-fixes` 250e650b)
| lane | worktree | branch | owns |
|---|---|---|---|
| flaps | /home/user/wt/flaps | wf/flaps | js/live/models.js, js/three/aircraft.js, js/live/aircraft.js, js/shaders/aircraft_real.js, js/live/traffic.js (configuration block only), a new js/anim/ or js/aircraft/ module, a small data table, tools/models/test_flaps.mjs |
| 787 | /home/user/wt/b787 | wf/hero-787 | data/models/b788.sfom, a new tools/models/hero_787.py, the 787 livery textures (tools/liveries output for this model), js/aircraft/model.js (landing gear drawn for models without their own gear: 787 only) |
| 777 | /home/user/wt/b777 | wf/hero-777 | data/models/b77w.sfom (and b772.sfom only if the same tool improves it for free), a new tools/models/hero_777.py, the 777 livery textures, js/anim/wheelspin.js only if its fan detection must learn the new fan |
Need a change in a file you do not own? Do not make it: say so in your result.

### flaps
The app already computes a setting per aircraft (`D.flaps` 0..1 in js/live/traffic.js ~3150-3162, copied to `ac.flaps`; film log column `flaps`), but the imported
airliner models ignore it: they take off, land and taxi clean. Make trailing-edge flaps (inboard + outboard, both sides), leading-edge slats and ground spoilers
(`ac.spoilers`) visible on the imported models. Any design that looks right close up is fine, for example: cut the wing's trailing edge at load time along the flap
span (corners of its own, as `splitGearRoles` does for the gear) and move it aft and down in the vertex shader; or fixed trailing edge plus a panel that slides out below it.
No holes, no spikes, no gap through which the sky shows where a real wing has a cove, both faces lit properly, correct shadows, correct velocity / previous-position output if the shader writes one,
flap-track fairings stay attached (their aft cones may droop). Retracted = pixel-identical wing outline to today.
Best on b77w and b788 (787-9 stretch); then the other types from a table of flap spans (fractions of the semi-span / chord from the ACAP drawings, else measured on the model; mark
`obs` / `inf`); a type whose wing cannot be cut cleanly stays clean and is listed.
Settings by phase of flight (say which are observed: none are in ADS-B; use typical figures from public sources, `inf`): 777-300ER take-off flaps 5-20 from engine start / taxi-out
until about 1000 ft or more after take-off with the slats at take-off setting; 787-9 landing: slats / flaps 1-5 on the intermediate approach, 20 with the gear, 25 or 30 for landing; retracted after leaving the runway;
ground spoilers up at main-gear touchdown, down as the taxi begins. Real travel times (flaps take tens of seconds). Check against the films' own times: UAL857 pushes at 246.988 s, roll 1808.621, rotate
1840.776, lift-off 1846.159, gear up 1856.753; UAL900 gear out 791.023, down 797.953, touchdown 985.492, park 1721.113 (s after each film's F0; the film logs step the app's own traffic code, so changes in traffic.js reach the films).
Determinism matters: same state for the same time whatever the frame step.

### 787 (model b788, drawn as 787-8 / -9 / -10 by stretch)
Rebuild as clean, finer geometry, keeping the fuselage, the wing's flap region and all overall dimensions (span, length, height, seat, light anchors) as they are:
1. Engine nacelles: smooth round barrel and lip (at least 96 segments), inlet, closed trailing edge with regular shallow chevrons (fan nozzle), core cowl, core nozzle, plug, nothing torn or open;
   fan with curved wide-chord blades and spinner (Trent 1000: 20 blades, GEnx-1B: 18. United's 787s have GEnx-1B: verify), found by the fan detector in js/anim/wheelspin.js.
2. Pylon: smooth fairing from nacelle to wing, no shards.
3. Raked wing tip: a smooth curved sweep-back with one clean blue / white paint edge (no jagged step), same span.
4. Flap-track fairings: closed, rounded canoe bodies in their present places (they are flat shards now).
5. Dark line along the fuselage: smooth and sharp at close range (now stair-stepped); "UNITED", registration and flag as crisp as practical (a larger texture for this model is fine: keep .sfom <= 1.5 MB and the United 787 livery <= 1.5 MB).
6. Main and nose gear of this type: round tyres and wheels (>= 48 segments), a bogie beam, torque links / drag brace, gear door panels with the real outline instead of a floating square.
Source rule: Boeing 787 ACAP drawings, public photographs as a visual reference only; what you read from a drawing is `obs`, the rest `inf`.

### 777 (model b77w)
1. GE90-115B nacelle: round lip and barrel (>= 96 segments), plain round fan nozzle (this engine has NO chevrons: the black spikes near the exhaust are a fault), core nozzle and plug, nothing interpenetrating.
2. Fan: 22 swept, curved wide-chord blades with real twist and thickness, dark composite with a metal leading edge, spinner with its white spiral; found by the fan detector; good at the closest camera (g1_fan).
3. The step in the dark fuselage line near the tail and any stair-stepping; titles and registration crisp.
4. Visible slivers / spikes at the wing root and gear bay (k1_gear); wheel wells dark inside, not see-through.
5. Anything else ugly at the film cameras that is quick to fix; list the rest.

## Rendering without the whole airport
Use Blender (`tools/liveries/render_blender.py`, `/opt/sfo-venv/bin/python`, bpy) or a small page with one aircraft in the app's own shader for iteration: never more than one such job at a time,
under `flock -o /tmp/claude-0/s/335132543821/scratchpad/light.lock`, at most 2 threads and 3 GB, and only while `MemAvailable` > 3500 MB. The film preview renders on this machine at the same time and has priority.
Full-scene renders only through `/tmp/claude-0/s/335132543821/scratchpad/wf/clouds/memlock.sh`, few of them, at the end (film stills: `tools/trailer/takeoff/film.mjs still`; the take-off list is in /home/user/wt/takeoff, the arrival list on branch wf/arrival).
Before / after at the same camera, looked at full size. Existing checks stay green: tools/models/test_gear_rig.mjs, qa_stance, skin_check (no row worse), tools/env/run_gates.sh, `node tools/build3/build.mjs --app`.

## Extra items for the merge-and-check agent (from the arrival film's report, 22 Dec 2026 16:58Z)
1. `RegAtlas` in js/three/aircraft.js has 32 registration slots given to whoever asks first: with a long lens 50-80 aircraft ask and the star aircraft's own registration goes missing (seen in the arrival shots `touch` and `tower`).
   Give the slots to the aircraft that are largest on the screen (selected / followed aircraft always), stable from frame to frame (no flicker), and more slots if memory allows. Prove it on `touch` 96 and `tower` 70.
2. The lower beacon of the 787 hangs just clear of the belly: seat it on the skin (check the 777, 737, A320 too).
3. The 787's wheels do not turn (js/anim/wheelspin.js only knows models with their own gear): make the drawn gear's wheels roll with the ground speed and spin up at touchdown, as the 777's do.
4. Seams through two cabin windows of the 787; stepped edge of the "U" of UNITED at close range (if the 787 lane has not solved them).
5. **Wing tips of the lengthened types (found by the arrival session, confirmed here by measurement, 22 Dec 2026 19:45Z; the owner had noticed it).** `js/aircraft/stretch.js` moves everything
   aft of `cut2` back by `d2`, and the swept tips of the 787-9 / -10 (also A350-1000, 777-300, 777-200LR, 777-9, 737-600 / -700 / MAX 7) reach behind that cut. On `wf/hero-787` at 16123e81 the 787-9's trailing edge
   still jumps from 40.7 to 44.1 m between |z| 27.5 and 28.0, and the tip ends at 45.98 m from the nose; Boeing D6-58333 Rev Q p. 2-6: 43.36 m. The 787 lane's new tip is right for the 787-8 only.
   Tested fix: `sfo3d/arrival_review/fix_wingtips.patch` on `origin/wf/arrival` (af362703). Take its CODE parts by hand: `js/aircraft/fit.js` (wingZ, wingX), `js/aircraft/stretch.js`, `tools/liveries/common.py` (the Python twin).
   Do not take its livery pictures or manifests: they were painted on the old model; regenerate the liveries that change after everything is merged.
   The flap lane's moving parts and the hinge / wheel anchors must use the same stretched positions as the skin (no gap at the flap ends of a lengthened type).
   Prove it: `node SCRATCH/prog/tipx.mjs /home/user/wt/v6/sfo3d` (SCRATCH = /tmp/claude-0/s/335132543821/scratchpad) prints leading and trailing edge by span station: no jump for b789 and b78x, tip end 42.9-43.4 m for the b789;
   `check_dims.py`, `test_gear_rig`, `dock_check`, `skin_check`, `qa_stance` before and after; a picture from above of the 787-9, -10, 777-300ER and 737-700.
6. **Colour of the 787's tips.** Item 3 of the 787 list above ("one clean blue / white paint edge") was wrong. The arrival session saw three photographs of United 787-9s with tips in the wing's own colour. Paint them unpainted
   (`bare_tips` in `tools/liveries/{paint,liveries}.py` of the same patch), United's 787s only, and correct the note in `docs/research/liveries.md` (line 166-177). 777-300ER: see the note below, if there is one; without one, leave it as it is.
7. **N2639U wears the older Globe livery** (photograph of 24 May 2026; `75_globe_livery.md`). A separate session paints it on branch `wf/ua-globe` (based on `wf/hero-777`). Do not do it yourself and do not merge that branch: the main session merges it after you.
   So leave the 777-300ER's blue tips of the 2019 livery as they are; for the film's aircraft the question is settled (light grey tips).
8. The tail globe of United's liveries, the 787's "DREAMLINER" marks and registration size are being corrected against a photograph on `wf/ua-globe` (painter code: `tools/liveries/art.py`, `liveries.py`). Do not work on them here; the main session merges that branch last and rebuilds the United textures.
   Confirmed on the same photograph (N22995 at SFO, 24 Oct 2026): the 787-9's wing tips are unpainted (item 6 stands).
9. **Gear and doors in the right order** (idea taken from Hayward's `gearSequence`, `git show origin/claude/hwd-live-3d:hwd3d/js/aircraft/kinematics.js`; the take-off film has a shot of its own for this, `k1_gear`). In `js/three/aircraft.js` (and the old shader
   `js/shaders/aircraft_real.js`, and the formulas copied in `tools/models/test_gear_rig.mjs`) the legs turn by `uGearT` while the belly doors are still opening (0 - 0.2) and closing (0.8 - 1). On the aircraft the doors open, the legs move, the doors close.
   Let the legs and braces use `smoothstep(0.15, 0.85, uGearT)` and keep the doors as they are; extension is the same backwards. No tyre may pass through a door or the belly at any moment: add that to the gear test (20 moments, every type with its own gear),
   and look at `k1_gear` at 5 moments and at the arrival film's gear-down shot.
