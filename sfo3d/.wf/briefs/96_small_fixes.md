# Small fixes with a measured cause, before the review (23 Dec 2026)

They touch no file that the running merge job (`wf/scene`: United paint, models) is working on, so they need not wait for it. Everything else that was seen stays in `95_fix_round.md`. Read `00_rules.md` and `render.md` first. High tier only. Two lanes, two branches, no shared file.
Nobody renders a film. Pictures only to prove a change: same camera before and after, light ones where they do.

## Lane A: what the film cameras see (cloud session, branch `wf/small-visual`)
Start: `git fetch origin wf/scene wf/takeoff-v2 wf/arrival`, branch from `origin/wf/scene`, then merge `origin/wf/takeoff-v2` into it. One conflict is known, `js/anim/pushtug.js`: keep both sides, the film lane's path fitting (`?pathfit`) and what the merged scene added; run `tools/trailer/takeoff/test/tug.mjs`.
Leave `wf/arrival` unmerged; take the arrival shot list with `git show origin/wf/arrival:sfo3d/tools/trailer/takeoff/arrival/shotlist.json` into a scratch folder.

1. **Red runway-number boxes on the pavement** (`js/live/signs.js`, about line 186). Measured on 126 boxes in the aerial photograph (NAIP 2024): middle 3.8 m from the taxiway centre line, 6-7 m wide, middle 3.3 m from the hold bar. Drawn: 12.2 m out, 12.6 m wide, 6.3 m from the bar, so they lie across the taxiway's edge lines. Starting point of the cure:
   `s * (across / 2 + 0.5)` instead of `s * (h.w / 4)`, `1.5 + Lr / 2` instead of `4.5 + Lr / 2`, text about 6.5 m wide in two lines where the painted ones have two (FAA AC 150/5340-1, surface painted holding position signs: check the wording and proportions there). A box never reaches the edge line. Hold lines that exist only in `data/sfo_markings.json`
   (one at (-859,-372)) get their boxes too, unless the photograph shows none. Cameras: arrival `tower`, `taxi_lapse`; take-off `h1_hold`, `l1_lineup`.
2. **Joints between the concrete slabs** are gone on the aprons in arrival `sister` and `round_g` since the ground kinds come from `data/terrain/surface.webp` (`js/three/ground.js`, about lines 184-188 and 532-537); they are still drawn at the gates (`turnin`). Decide from the photograph which of these areas are concrete slabs (the public USDA NAIP picture
   can be fetched with `tools/terrain/fetch_naip.py`; attribution exists) and draw the joints there. No joints on asphalt.
3. **The dark service road beside Boarding Area G** (`round_g`) has wavy edges and faint smears: straight, calm edges as in the photograph.
4. **The push-back tug fills the picture in take-off `p1_tug`** (`js/anim/pushtug.js`): its tyres are polygons of about 16 sides, the wheel arches faceted, the discs plain. Round tyres with a flat contact patch or none visible, a rim with a rolled edge, hub and studs, tread blocks or grooves, round arches with an edge of real thickness, a few details at the size the shot
   shows (cab door outline, handrail, steps, lamps, warning stripes) from published photographs of the same tractor type (the file's header names it and its dimensions; photographs are reference only, never copied or committed). No maker's logo. At most + 25,000 triangles. The tug's motion stays as it is.
5. If time is left: thin yellow lines get fainter for a short stretch where they change pixel rows from a low camera, and the soil borders show fine teeth in the foreground (take-off `t2_taxi`, `j1_cross`; `js/three/markings.js`, `js/three/ground.js`). Only if two neighbouring film frames get calmer by it.

Checks: `sh tools/env/run_gates.sh`, `node tools/build3/build.mjs --app`, `tools/imagery/check_markings.py`, `tools/build3/rwy_markings_test.mjs` (runway paint unchanged), `tug.mjs`. One full-scene load at the end without page errors, stills of `tower`, `taxi_lapse`, `sister`, `round_g`, `h1_hold`, `p1_tug` before and after.
Finish: `sfo3d/small_review/result.md` (short: what, how measured, what is left) with the pairs as JPEG under 400 kB each. Time box: four hours. Push after each numbered item. Then stop.

## Lane B: roads behind the San Mateo-Hayward Bridge (local agent, branch `wf/small-terrain`)
`tools/terrain/verify_terrain.py` passes 42 of 44. Both failures came with d80767ad and 439cb462 (`tools/terrain/build_approaches.py`), all at least 7.8 km from the field.
- **388 road stations are lifted by more than 1 m** by `js/world/terrain_roads.js:39` (limit 10). Two causes, measured station by station (`/tmp/claude-0/s/335132543821/scratchpad/prog/lift/an.mjs`, output `high.json` beside it):
  1. The open ends of the street bridges at Foster City are closed with a slope that goes about 6 m into the ground on purpose; the page then lifts these stations by up to 4 m. They need a mark in the data (flag 128 of `sb[i * 4 + 2]` is free), are not lifted, and the check does not count them. Nothing of the slope may show above the ground.
  2. At US-101 / CA-92 (x 6,900-9,400, z 7,200-10,300) the ground was never seated under the roads, because `build_height.py` `carve` covers only the NEAR window: the 10 m field stands up to 1.4 m above the measured road, the drawn mesh 1-2.8 m. Seat the MID ring under these roads in the same way (cut, blend, soffit rule under decks) and let `build_lod.py` split the
     mesh beside them where the error against the road calls for it. Cost: at most + 40,000 triangles and + 1 MB.
- **2 barriers stand inside a carriageway**: find them, cure the cause.
Do not loosen a limit of the check. Every other line of `verify_terrain.py`, `test_runtime.mjs` and `test_traffic.mjs` stays green; vehicles stay on the road (`tools/terrain/build_traffic.py` again if heights change); the heights inside the NEAR window stay byte for byte the same.
Sources: `/home/user/wt/terrain/sfo3d/refs/cache` (link, do not copy). Pictures: the arrival film's `bridge` camera before and after, and one closer camera over the interchange, through the light lock.
