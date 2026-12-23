**STOPPED by the owner, 23 Dec 2026 03:45Z: the gear bays are good enough as they are. Do not work on this.**

# Gear bays and belly doors of the 777-300ER, then the 787-9 (23 Dec 2026)

The owner looked at the take-off preview: "Are you sure the gear bay fix is in your preview? They look terribly wrong when the gears are being retracted on this 777-300er united". The preview was made on `wf/takeoff-v2`, which does not have `wf/gear` (doors first, folding braces, tilting trucks); the merged scene
has it. The motion is right there. What the camera then looks into is not good enough for a close-up, and that is this job. It is the most important open item of the aircraft. Branch `wf/gear-bays` from `origin/wf/scene`. Read `00_rules.md`, `render.md`, `85_gear.md` and `gear_review/result.md` (`git show origin/wf/gear:...`).

**What is wrong now** (pictures: `git show origin/wf/gear:sfo3d/gear_review/film_gear_up.jpg`, `film_gear_up_2.jpg`, `order_b77w_front.jpg`)
1. The open main bay is an empty black hole: flat dark sheets, no roof structure, no pipes, no keel beam to be seen. `js/aircraft/gearwell.js` builds it for the 787; look up where the 777's comes from (`tools/models/hero_777.py`, `model_features.py`).
2. The belly doors are thin bent sheets: same smooth paint inside and outside, no thickness, no inner frame or ribs, no hinge arms, no door actuator, no rubber seal at the edge. Check their outline, their size and how far the lower edge bends against dated photographs of a retracting 777-300ER: if the shape is wrong, correct the shape first.
3. The edge of the opening in the belly has no thickness: skin like paper.
4. The leg: where it meets the wing there is no bay either (the slot in the wing's underside for the leg, the leg-mounted door). Look from the film's camera and from behind.
5. The nose bay is a dark patch on the skin (`gearwell.js`). In `k1_gear` the nose leg leaves the picture early; in the arrival's `gear` shot it is large. Decide from the pictures of both films whether the patch is enough.

**Wanted**
- From the cameras of `k1_gear`, `k2_belly`, `u2_liftoff`, `u3_heli` (take-off) and `gear`, `flyby`, `open` (arrival) the bays and doors read as the real thing at 2560 x 1440: depth, frames across the roof, stringers, the keel beam between the two bays, bundles of pipes, a few boxes and actuators, the up-lock; doors with real thickness, a frame and ribs inside, hinge arms and one actuator each,
  a seal line. Colours from photographs (bays and door insides of the 777 and 787: look, do not guess), darker with depth: the app casts no shadow or sky occlusion inside the bay, so bake it into the colours of the vertices.
- The door's outside keeps the paint and its texture coordinates. Nothing in `tools/liveries/**` changes, no texture is painted again.
- Everything moves right: doors, hinge arms and actuators with the door; no wheel, leg or brace through a door, the bay's structure or the skin at any of 21 steps of the travel (`test_gear_motion.mjs`, `test_gear_rig.mjs`: extend them to the new parts). The wheels fit into the bay when up.
- With the gear up and the doors shut nothing of it shows and no gap opens. On the ground with the doors shut nothing sticks out.
- At most 40,000 triangles per type, only in the high tier if the format allows. Other 777s use the same model: nothing breaks there.
- Shape and layout: `obs` from dated photographs with title and date, everything else `inf`. Photographs are reference only: never committed, traced or used as a texture. No automated reading of sites that refuse it.
- Take what the sister projects already have: `git fetch origin claude/sha-live-3d claude/hwd-live-3d`, look into `sha3d/js/aircraft/detail_gear.js`, `rig.js` and `hwd3d/js/aircraft`. Name the commit. Change nothing in their folders.

**Order:** 777 main bays and doors, a push; 777 seen in motion, a push; 787 the same way, a push; nose bays if needed. Time box three hours; what is not done then is written down, not hurried.
Pictures: light ones of the single airplane (`tools/models/shot_flaps.mjs`, `js/three/dev/hltest.html`; livery `UAL-G`, reg `N2639U`; 787-9: type `b789`, model `b788`, livery `UAL`, reg `N71112`), from the directions of the film's cameras. Then stills of `k1_gear` at 6 moments and `k2_belly` at 3 with the film tool.
**One short clip** of the whole retraction (24 pictures per second, 1280 x 720, about 8 s, camera like `k1_gear`), watched frame by frame before it is delivered. Do not touch: `js/anim/pushtug.js`, `js/live/signs.js`, `js/three/ground.js`, `js/three/markings.js`, `js/aircraft/flightdeck*`, the engines, the terrain.
Checks: all aircraft tests, `tools/models/skin_check.mjs --baseline`, `sh tools/env/run_gates.sh`, `node tools/build3/build.mjs --app`. Finish: `sfo3d/gear_review/bays.md` with pairs (JPEG under 400 kB each) and the clip (under 4 MB). Push. Stop.
