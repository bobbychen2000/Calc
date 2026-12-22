# Engines of the 777-300ER and the 787, the 777's fin and wing root: result (22 Dec 2026)

**Texture layout: unchanged.** The committed liveries fit without a new bake. On the 777 all charts keep their places; the new fin, fairings and
pylon use the texture places of the old shapes at the same share of the chord. Two things for the bake after the merge:
- The globe's lines at the foot of the fin were painted for the old long fillet, so they are pulled along with the new shape there. A bake with the merged
  `hero_777.py` should cure it [inf: **not tried here**, the textures belong to another lane].
- Rebuild both models from the merged Python (`python3 tools/models/hero_777.py`, `python3 tools/models/hero_787.py --model`; the inputs go to
  `refs/cache/models_orig/`). The second command also rewrites `tools/models/hero_787_line.npz`; I kept the committed file.

**`js/anim/wheelspin.js` changed:** the 787's fans now turn the other way (`FAN_TURN`), the 777's as before.

Evidence, sources and errors of every number: `docs/research/engines_777_787.md` (no photograph is in the repository; licences in `docs/ATTRIBUTION.md`).

## Before and after, the film's own cameras

Same frame, light and exposure; left the models before this work, right now. Film renderer at 2560 x 1440, reduced for this page.
Pictures 3, 4 and 7 were made before the last small corrections (ram-air inlet of the 777, fairing in the 787's duct); neither can be seen in them. All others show the final models.

**777-300ER, `g1_fan`, frame 24.** Blades with faces, twist and metal edges, ring with bolts, rub strip; spiral; two joints and hatches; round slat and wing root with the landing light; flush ram-air inlet.
![777 fan](1_777_fan.jpg)

**`g1_fan`, frame 84**
![777 from the side](2_777_side.jpg)

**`e1_start`, frame 72**, fan running up; the pylon's crest is one line now, the heat shield shows under the pylon.
![777 engine start](3_777_start.jpg)

**`r1_fan`, frame 48**
![777 from the front](4_777_front.jpg)

**`r9_fin`, frame 24** (crop). The canoes now reach behind the flaps. The fin's tip is 0.52 m higher than before and the camera sits just above it, so the fin
fills more of the picture: **the film lane may want to raise this camera by about half a metre.**
![777 fin](5_777_fin.jpg)

**`c3_back`, frame 190** (crop). The dark triangle behind each engine is the heat shield under the pylon.
![777 climbing](6_777_climb.jpg)

**787-9 N71112, arrival, `engine`, frame 12** (crop). Joints, sleeve ring, hatches, seams on the core cowl, black duct.
![787 engine](7_787_engine.jpg)

**787-9, the same moment from the front.** Not a camera of the film: the film shows this engine only from behind. The old model shows no blue at this angle either; that no paint can be seen between the blades from 0 to 45 degrees off the axis is checked by `test_engines.mjs` (the old model fails that).
![787 fan](8_787_fan.jpg)

## What was measured and what was built

| | Before | Now | Evidence |
|---|---|---|---|
| **777-300ER** | | | |
| Fillet in front of the fin | 4.3 x 1.5 m (length x height) | about 0.9 x 0.4 m: 0.33 m ahead of the straight edge 0.1 m above the crown, 0.20 m at 0.2 m, 0.08 m at 0.4 m | five photographs, scatter 0.04 to 0.11 m |
| Fin, leading / trailing edge 12 m above the axis | 69.42 / 72.41 m | 70.10 / 72.85 m | Boeing's side view and two photographs, +- 0.15 / 0.3 m |
| Fin's tip above the axis | 12.28 m | 12.80 m | two readings from Boeing's document, two photographs: 12.7 to 12.9 |
| Joints inlet / fan cowl / reverser | one, at 2.60 m | 1.10 and 3.08 m, keel split with latches, hatches | two photographs of the -115B; 3.08 +- 0.12 m; number of latches inf |
| Pylon's front | began at 2.46 m | ridge from 1.85 m, 0.29 m high, one line up to the wing | three photographs |
| Back of the engine | plain, dark | light core cowl with door lines and hatches, nozzle ring, dark plug, heat shield, deeper dark duct | two photographs; hatch places inf |
| Fan | nearly black | broad metal leading edges, sheen on the outer half, black case ring with bolts, rub strip | three photographs |
| Flap-track fairings (inner / middle / outer) | ended 1.8 to 2.8 m ahead of the wing's trailing edge | 36.30-40.75, 37.30-42.00, 39.90-43.80 m | Boeing's plan view and N2749U, +- 0.3 m; width inf |
| Wing's root, inner slat | flat facets | round, with the landing light | N577NA |
| Ram-air inlet | black wedge | flush recess 2.0 x 0.40 m: shadow under the upper edge, bright lower wall, dark mouth over the last 0.4 m | N577NA, place +- 0.3 m |
| **787** | | | |
| Fan's direction | like the GE90 | counter-clockwise seen from behind; blades of the other hand | EASA IM.E.102, three photographs |
| Blades | 27 to 62 deg stagger, narrow sheath | nearly axial root, width from the front 7.5 to 20 deg, sheath 18 % of the chord | front photograph |
| Gaps between the blades | 787 blades overlap only beyond 86 % of the radius: gaps nearer the hub are **real** | same as the photograph | front photograph |
| Behind the fan | one dark disc at 1.85 m; past it one could see the painted front of the pylon at the top: probably the "blue" of the brief [inf] | dark duct, splitter lip, booster vanes, dark fairing round the pylon's front | front photograph; oblique rays |
| Spinner | ragged thin ribbon | cap and band spiral, 380 deg, square end, length 1.58 base radii | two photographs unrolled, within 0.02 |
| Cowl | no joints, lip metal to 0.55 m | joints 1.20 and 3.08 m, sleeve ring 4.72 m, lip metal to 0.75 m, latches, hatches | two photographs; 3.08 is the mean of 2.80 and 3.35, so +- 0.3 m |

## Checks

| Check | Result |
|---|---|
| `tools/models/test_engines.mjs` (new) | 59 of 59; the models before this work fail 27 of them |
| `test_flaps.mjs` | 150 of 150; 153 of 153 with the recorded flights (needs `@napi-rs/canvas`, run in a scratch copy) |
| `test_gear_rig.mjs`, `test_wing_stretch.mjs` | pass |
| `tools/env/run_gates.sh` | all pass |
| `node tools/build3/build.mjs --app` | builds (in a scratch copy: this checkout has no `esbuild`) |
| Size | 777: 164,988 triangles (limit 178,199), 1.496 MB; 787: 119,607 (limit 123,775), 1.20 MB |

The new test's limits for the 787 follow the photograph, not the 777: its blades need to cover only 80 % of the outer half seen along the axis (they cover 83 %).
A ray counts as "through" when it runs on more than 1.2 m behind the blades, because the dark end of the duct lies about 1.1 m behind them.
Both limits were tighter at first (90 % and 0.9 m) and I set them to the present values when the 787's blades and duct were rebuilt after the photograph.

## What is left

- **No photograph of N2639U's or N71112's engines** could be downloaded here (Wikimedia Commons and Flickr refuse this machine). Several close-ups are undated press pictures.
- 777: the plug's vents are on no picture I could get, so they are left out. A small fourth fairing at the inner flap's inboard end is left out. The outer slats are still flat facets.
- 777: the size is 4 kB below the limit of 1.5 MB: whoever adds geometry has to take some away.
- 777: the front end of the wing-to-body fairing is still a hard edge, as before; it was not in the brief.
- 787: chord, camber and lean of the blades, the number of latches and the places of the hatches are inferred.
- Small markings on the cowls: none added, no photograph showed one clearly enough to read.
- Not this lane's: `tools/models/qa_stance.mjs` fails for a 737-700 and a 737-9, before and after this work.
- The sister project had no `detail_engine.js` on its branch when last looked at (23:53Z, commit cc2447b7); nothing was taken from it.
