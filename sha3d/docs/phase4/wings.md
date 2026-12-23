# Wings of the other aircraft: tips, flaps, stretched types (Phase 4)

The 777-300ER has its own wing (`moving_parts.md`). This page is about all the others. Everything is inferred (`inf`) unless a source is named; photographs were looked at and measured, never copied.

## Wing tips

`js/aircraft/model.js` `tipDeviceData`, shapes in `TIP_SHAPES`; `js/live/models.js` `wingTip` measures the wing's own section one metre inside its tip, and the device grows out of that section: a sleeve round
the last metre of the wing, a bend, a blade, a rounded tip. The law of the path is forked from hwd3d (`winglet()`).

| Type | Device | Span drawn / published | Basis |
|---|---|---|---|
| A320neo, A321neo | sharklet, 2.4 m | 35.8 / 35.80 m | photographs of Air China, China Southern, China Eastern, Shenzhen |
| A321, A320 (older) | sharklet on 72 % and 50 % of the airframes, else fence | 35.8 / 35.80, 34.0 - 34.15 / 34.10 m | counted on photographs: 5 of 7 and 3 of 6 airframes. Few; correct them in `js/live/aircraft.js` `TIP_KIND` |
| A319 | fence | 34.15 / 34.10 m | one airframe |
| C919 (drawn with the A320 model) | low tip that curves up, 1.0 m | 35.75 / 35.8 m | four photographs, China Eastern and Air China; no drawing |
| 737 MAX | split tip, 2.1 m up and 0.9 m down | 36.0 / 35.92 m | one photograph, Shandong |

- Which A320 or A321 has sharklets follows from its number in the simulation, so an airframe keeps its tips. The simulator still reckons with 34.1 m for all of them: up to 0.85 m per side more is drawn.
- Colours: the wing's own below the bend, the airline's (`colors.tip` of `data/liveries/brands.js`) above it. China Eastern has its swallow there (`TIP_MARKS`, drawn by eye).
- One draw call per near aircraft for the older A320 family and the C919, not on the low tier (phones); 2,800 triangles (split tip 5,600, fence 480), on the lower tiers a tenth.

## Flaps, slats, spoilers

The models are one piece. `js/aircraft/highlift.js` (San Francisco's, unchanged) cuts the wing into inner and outer flap, flaperon (787), slats, spoilers and the tails of the flap fairings, and gives each its hinge and travel;
`highlift_table.js` says where and how far. The cut takes 1 to 3 s of processor time per model, so it is made once:

```bash
node tools/aircraft/build_highlift.mjs            # data/highlift/<file>.bin, 2.1 MB for a319 a320 a321 b738 a333 a359 b788 and 2.2 MB for their newer files, a319-r2 .. (docs/phase4/neighbours.md; --check: compares only)
```

Run it after a change of `highlift.js`, `highlift_table.js`, `highlift_pack.js`, `repairNormals` or a model. In the app (`liftOf` in `js/live/models.js`, `liftShow` in `js/live/aircraft.js`):

- only on the high and ultra tiers (`LIFT.minBudget`), only within the distance where parts move at all (`RIG.partPx`), and the file is fetched when the first aircraft of a type is seen with flaps or spoilers out;
- the cut wing is a second mesh of the same model with the same materials. With everything in, the plain model is drawn, so parked aircraft cost nothing;
- `flaps` and `spoilers` are the simulator's (0.35 take-off, 1 landing). `rigPose` moves the surfaces with the part numbers 11 to 24, which belong to the 777's own flaps, slats and spoilers and are free on every other model;
- when the file cannot be had, the wing stays clean. `SHA.moving.lift.on = false` before the models load, or `window.SHA_HIGHLIFT = ''`, switches it off;
- the copy for Claude (`tools/live/build_artifact.mjs`) sets that switch: the seven files are not in it, and nothing asks for them.

The slot ahead of the 737's flap showed the head of the main leg, and the end of the side brace stuck out of the skin of the wing root (without flaps too): both had been pushed up with the oleos (`gearUp`).
`LEGS_737` in `js/aircraft/stretch.js` keeps them under the skin on every 737 of ours. No other model has a part of its main gear above the wing (looked for on A319 to A350).

| | Triangles, clean / flaps out | Graphics memory more |
|---|---|---|
| A320 family | 17,000 - 19,000 / 36,000 - 39,000 | 4 MB |
| 737-800 | 27,000 / 50,000 | 7 MB |
| A330, A350 | 18,000, 44,000 / 41,000, 72,000 | 3, 6 MB |
| 787 | 15,000 / 64,000 | 4 MB |

Full flaps: A319 40, A320 35, A321 25 deg (forum post, airliners.net topic 746819; no manual read), 737-800 32, A330 32, A350 36, 787 32 deg (San Francisco's estimates). Lines of the cut: estimates, see the table's header.

## Lengthened types

A fuselage plug behind the wing must not pull the swept outer wing aft. `js/aircraft/stretch.js` does this for the 737 and 787 families by `wingOut` of `fit.js`; for every other type it now takes the border from the fuselage's own radius
(idea: sfo3d@956bbe31). It repairs the A350-1000, 777-200LR / F, 777-300 and 777-9; the types of our stored days keep every number.

## The 777's slot

The inboard flap and the flaperon used to hang 0.3 - 0.4 m below the wing. They now leave 0.11 - 0.14 m (`FLAPS` in `rig.js`), a narrow dark line as on a photograph of a landing at Hongqiao.

## Tests

```bash
node tools/aircraft/test_tips.mjs                 # span, height, nothing of the old tip stands out
node tools/aircraft/test_wing_stretch.mjs         # 18 stretched types; --old must fail; --newer: on the newer files
node tools/aircraft/test_flaps.mjs                # 178 checks (the newer model files; the stored cut of both): San Francisco's on our seven models, the stored files, the joined mesh of 14 types, eight recorded movements (--all: their 21 models; --fast)
```
