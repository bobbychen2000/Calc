# Lane A: small faults in the picture (23 Dec 2026)

Branch `wf/small-visual`, from a098033. Every pair shows the same camera of the arrival or take-off film before and after.
Photograph = USDA NAIP 2024 (public domain, 20 May 2024, 0.6 m).

**Not finished yet:** the ground map and the pictures of the final state are being made; the pairs linked below follow.

## 1. Red runway-number boxes and black taxiway boxes on the pavement
Pairs: [l1_lineup](l1_lineup.jpg) (before, a box ran over the edge line onto the green), [close-up, taxiway K](box_close.jpg), [taxi_lapse](taxi_lapse.jpg), [h1_hold](h1_hold.jpg) (seen from across the runway the boxes do not show; the lines are the same)

- **What:** each box now has its own place, width and depth: `data/sfo_holdsigns.*`, drawn by `js/live/signs.js` and `js/three/signs.js`.
- **How measured:** `tools/markings/hold_signs.py` cuts the photograph out square to every hold line and fits a box model to it.
  140 boxes fitted, 4 read by hand, 8 laid by the rule (`inf`: the holds of taxiway W, which was built after the picture).

| | brief | fitted (median) | drawn before |
|---|---|---|---|
| near edge to the hold line | 3.3 m (middle) | 1.4 m, so the middle is at 3.4 m | 6.3 m (middle) |
| inner edge to the centre line | middle at 3.8 m | 1.4 m, middle of a two-number box at 4.4 m | middle at 12.2 m |
| width of the red part | 6-7 m | 2.5 / 4.8 / 5.9 m by the length of the text | 12.6 m |

- The black box beside it (yellow letter, yellow border) belongs to it and was missing. No box reaches the edge line.
- Hold lines known only from `data/sfo_markings.json`, the one at (-859, -372) included, have their boxes. No box where the photograph shows none: holds 0, 1, 12, 50 and 71.

## 2. Joints between the concrete slabs
Pairs: [turnin](turnin.jpg) (joints at the gates, none on the asphalt), [tower](tower.jpg), [sister](sister.jpg)

- **What:** `tools/markings/apron_slabs.py` holds the outlines of 24 slab areas, read on the photograph and fitted to it (sides moved by 0.6 m in the median, 90 % by less than 1.5 m).
  `tools/markings/build_surface.py` draws concrete with joints inside them and aged asphalt without joints on the rest of the aprons.
- **Concrete:** the stands of Boarding Areas A to G, the pads between G and A, the cargo and remote stands, the aprons of the north field, three pads of the Coast Guard.
- **Asphalt:** the taxilanes and the strip between the taxiways and the stands, also the large pale area in front of `sister` and `round_g`: no joints there.
- **Joints at a distance:** they were faded out between 60 and 220 m, so aprons further away never showed any. Now they are filtered over the pixel in each direction separately and stay
  drawn up to 500 m, fading out until 900 m. **From the height of `tower` or `sister` they are faint, and that is right:** a joint is as wide and as dark as before (2.5 cm, 30 %, the same
  as 7.5 mm of black). On the cleanest slab field of the photograph (south of A) a joint can be
  no stronger than 3 to 5 mm of black (`apron_slabs.py --joints`; the seams of plain asphalt give up to 6). On the other fields stains and repairs hide them.

## 3. Dark service road and smears (`round_g`)
Pair: [round_g](round_g.jpg)

- **Cause:** the roads came from OpenStreetMap: beside the gates with a width measured stretch by stretch (3.75 to 17 m, in turn), further out 4 m wide and filled with the
  photograph itself. The wavy road at the lower right of `round_g` is one of these: it runs round the remote stands south-west of Boarding Area A. The smears are others, broken off where they left the apron.
- **What:** `tools/markings/apron_roads.py` traces twelve service roads: round A, G, F, E and D, across the taxilanes, and round the remote stands south-west of A. Strips of even width
  (6 to 9 m) between their painted lines, with those lines: white edges and dashes, "zipper" edges across the taxilanes, the yellow boundary of the movement area. The remote stands
  inside the ring have the same dark asphalt as the road, as in the photograph. `data/sfo_aproads.*`, 14 km of line.
  Two patches of asphalt where baggage carts stood on the day of the picture are drawn as asphalt now, no longer as flat pictures of carts.
- **How measured:** every edge is fitted to its painted line, which is visible on 54 to 100 % of its length; where there is only a fence nothing is painted. The west edge beside G is straight to 0.7 cm in the ground map.

## 4. Push-back tug
Pairs: [p1_tug](p1_tug.jpg)

- 64-sided tyres with treads, dished rims with hubs and bolts, smooth thick arches, doors, hinges, handles, steps, handrails, lamps, mirrors, wipers, warning stripes (`js/anim/pushtug_geo.js`).
- 27,620 triangles, 24,364 more than before (limit 25,000). Proportions by eye from the maker's brochure, sizes from its data sheet; no name, no logo. The motion is unchanged.

## 5. Thin lines and soil borders seen from a low camera
Pairs: [t2_taxi](t2_taxi.jpg) (yellow lines, enlarged), [j1_cross](j1_cross.jpg) (soil border)

- **Lines** (`js/three/markings.js`): the paint is smoothed over 1 px to either side of the line, before it was a hard ribbon of 1.2 px. Lines that stopped halfway or fell into pieces run through now.
  The peak brightness along three thin lines varies by 0.076, 0.062 and 0.14 of its mean, before 0.10, 0.09 and 0.40. The pale stretches between the thick dashes of the enhanced centre lines are right: only the thin line runs there.
- **Soil borders** (`js/three/ground.js`): crumbs and ragged edge are averaged where they are smaller than a pixel covers on the ground. The teeth on the pavement are gone; close to the camera a ragged edge of up to 0.2 m stays, on purpose.
- **Calmer from one film frame to the next?** Yes, so it stays. What is left of the difference between two neighbouring frames once the camera's motion is taken out (grey levels, blocks of 48 x 24 px on the ground):

| | before | after | blocks calmer / wilder |
|---|---|---|---|
| `t2_taxi` 70-71 | 1.26 | 1.08 | 132 / 12 |
| `j1_cross` 48-49, foreground | 0.37 | 0.33 | 61 / 0 |

## Checks
- `tools/env/run_gates.sh`: all pass. `tools/trailer/takeoff/test/tug.mjs`: 7 of 7.
- `tools/imagery/check_markings.py`: centre lines 0.15 m off the photograph in the median, hold lines 0.10 m, none over 0.8 m.
- `tools/build3/rwy_markings_test.mjs`: five views of the runway paint, before and after identical in every pixel.
- `tools/build3/build.mjs --app`: builds (run in a copy of the folder; the vendored three.js comes out the same).
- Full scene of both films: still to come.

## Left, and what the main session should know
- `film.mjs` compares the scene with its probe: the ground and the boxes changed, so the probes of both films have to be made again (I used `--any-scene`).
- Slab joints lie on one grid of 7.62 m along the runways everywhere. The photograph shows 6.1 m on some aprons, and slabs laid diagonally at the cargo stands north-west, the cargo pad west of A and part of the remote stands.
- Not traced yet: the other ramp roads (between E and D, east of F, west of E, around B and C). They look as before.
- The asphalt of the aprons has the tone of the shoulders. Against the concrete it is as bright as in the photograph (0.82, measured 0.81), but a little too warm:
  measured there red 0.76, green 0.81, blue 0.88 of the concrete, drawn 0.80, 0.81, 0.81. A cooler `aged` in `js/three/ground.js` would change every shoulder of the field, so I left it.
- `data/sfo_details.json` still says that the service roads are not traced (`roadsNote`); the file belongs to its own build script.
- Taxiway W is newer than the photograph: its boxes follow the rule and are marked `inf`.
- The raised signs at the runway ends (holds 26, 48, 49, 89) show both runway numbers; the paint there shows only one. Worth a look at the signs, not changed.
- `build_surface.py` run again without any change differs from the committed file in 0.02 % of the texels, all along borders (the photograph was downloaded again).
