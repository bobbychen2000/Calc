# The one fix round after the review: things already seen by the main session

The independent review adds to this list. The rows on the tug, the red boxes, the slab joints and the service road are being cured now (`96_small_fixes.md`); the fix round only looks at them again. Nothing here starts before the review is in; one round, one owner per part.

| Seen in | What | Where to look |
|---|---|---|
| `p1_tug` (take-off film) | the tug fills the picture: its tyres are polygons of about 16 sides, wheel arches faceted, wheel discs plain | `js/anim/pushtug.js` |
| `r1_fan`, `e1_start`, `k1_gear` | fine parallel lines inside the blur of the fan | `tools/trailer/takeoff/cam.mjs` (copies per blade pitch), see `90_merge.md` |
| `gear` (arrival film) | 787 rear nose doors are flat plates below the belly, if the merge has not done it | `90_merge.md`, gear lane |
| `tower`, `taxi_lapse` (arrival film) | the red runway-number boxes on the pavement lie across the taxiway's edge lines. Measured on 126 boxes in NAIP: middle 3.8 m from the centre line, 6-7 m wide, middle 3.3 m from the hold bar; drawn 12.2 m out, 12.6 m wide, 6.3 m from the bar | `js/live/signs.js:186`: `s * (across / 2 + 0.5)` instead of `s * (h.w / 4)`, `1.5 + Lr / 2` instead of `4.5 + Lr / 2`, text in two lines about 6.5 m wide; the hold line added at (-859,-372) has no boxes, because signs.js reads only `data/sfo_details.json` |
| `sister`, `round_g` (arrival film) | the joints between the concrete slabs of the apron are gone where the old picture had them (they are still there in `turnin`) | `js/three/ground.js` around lines 187 and 532: ground kinds "light" and "concrete" of `surface.webp`; look at NAIP which of the two these aprons are |
| taxi shots | nose wheel 2-5 m off the line in turns; UAL857 zigzags near (-1270,-492) at T 853-880, UAL900 wanders near (-1534,-273) and (-1222,-580). `?pathfit` of `wf/takeoff-v2` covers push-back and line-up: does it cover these too? | `js/live/traffic.js`, `wf/takeoff-v2` |
| `round_g` | wavy edges and faint smears of the dark service road beside Boarding Area G | `tools/markings/build_surface.py` |
